#!/usr/bin/env python3
"""阶段 9（ko，照 ja）：预计算慢前缀的搜索结果。零模型调用。2026-12-25。

═══ 为什么做 ═══
前 7 门（en/es/it/fr/pt/de/ja）都有 `search_prefix` / `search_prefix_meta`，
ko 还没有；搜索下拉每敲一个字符直接跑 `korean.ts` 的 `search`。实测（全库）：
`가` 19,700 候选 → 直接查询（含 roman/brief/pos 子查询）约 5–6 ms；
`우` 14,431 → 约 3 ms；`오지` 1,212 → 0.5 ms。慢的是排序（`length(word)` 不可索引）。
以候选数 ≥ 1,500 为阈值（与 ja 同口径），共 220 个前缀；预计算后这些前缀走
`search_prefix` 按 rank 直接取，其余未命中回退实时查询（结果一致）。

═══ 排序必须与 `packages/dict-core/src/korean.ts` 的 `search` 逐字相同 ═══
ko 没有 `freq_zipf` 层，所以当前排序是：
    d.is_lemma DESC, LENGTH(d.word), d.word
文件末尾做**可逆性回核（100%，非抽样）**：每个预计算前缀重跑 LIVE，id 序列逐位比。
指纹哈 `id, word, word_norm, is_lemma`（LIVE 用到的列）。

用法（在仓库根）：
    python3 -u ko/pipeline/build_search_prefix.py
    python3 -u ko/pipeline/build_search_prefix.py --apply
    python3 -u ko/pipeline/build_search_prefix.py --verify
"""
import sys as _sys
import pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import hashlib
import sqlite3

import dbtool
import paths

f = lambda n: format(n, ",")
TOPN = 30
MIN_CAND = 1500
MAXLEN = 3

DDL = """CREATE TABLE IF NOT EXISTS search_prefix (
           prefix  TEXT    NOT NULL,
           rank    INTEGER NOT NULL,
           word_id INTEGER NOT NULL,
           PRIMARY KEY (prefix, rank)
         ) WITHOUT ROWID"""
DDL_META = """CREATE TABLE IF NOT EXISTS search_prefix_meta (
                k TEXT PRIMARY KEY, v TEXT NOT NULL)"""

# 🔴 与 `korean.ts` 的 search 逐字相同（ko 无 freq_zipf）。
LIVE = """
  SELECT d.id FROM dict d
  WHERE d.word_norm >= ? AND d.word_norm < ?
  ORDER BY d.is_lemma DESC, LENGTH(d.word), d.word
  LIMIT ?
"""


def hot_prefixes(con):
    parts = " UNION ALL ".join(
        "SELECT substr(word_norm,1,%d) k, COUNT(*) n FROM dict"
        " WHERE length(word_norm)>=%d GROUP BY 1" % (i, i)
        for i in range(1, MAXLEN + 1))
    return [(r[0], r[1]) for r in con.execute(
        "WITH p AS (%s) SELECT k, n FROM p WHERE n >= ? ORDER BY n DESC"
        % parts, (MIN_CAND,)) if r[0]]


def fingerprint(con):
    h = hashlib.sha256()
    for row in con.execute(
            "SELECT id, word, word_norm, is_lemma FROM dict ORDER BY id"):
        h.update(repr(row).encode())
    return h.hexdigest()


def verify(con, verbose=True):
    rows = {}
    for pre, rank, wid in con.execute(
            "SELECT prefix, rank, word_id FROM search_prefix ORDER BY prefix, rank"):
        rows.setdefault(pre, []).append(wid)
    bad = []
    for pre, ids in rows.items():
        live = [r[0] for r in con.execute(LIVE, (pre, pre + "￿", TOPN))]
        if live != ids:
            bad.append(pre)
    fp = fingerprint(con)
    saved = con.execute(
        "SELECT v FROM search_prefix_meta WHERE k='dict_fingerprint'").fetchone()
    stale = (saved is None) or (saved[0] != fp)
    if verbose:
        print("   %s 可逆性回核：%s 个前缀逐位一致%s"
              % ("🔴" if bad else "✅", f(len(rows)),
                 ("，**%d 个对不上**：%s" % (len(bad), "、".join(bad[:5]))) if bad else ""))
        print("   %s 指纹：%s" % ("🔴" if stale else "✅",
                                "上游已变，预计算表**陈旧**，重跑本步" if stale else "与 dict 一致"))
    return bad, stale


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--verify", action="store_true")
    a = ap.parse_args()

    if a.verify:
        con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
        bad, stale = verify(con)
        con.close()
        _sys.exit(1 if (bad or stale) else 0)

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    hot = hot_prefixes(con)
    print("■ 候选数 ≥ %s 的前缀：%s 个（候选合计 %s）"
          % (f(MIN_CAND), f(len(hot)), f(sum(n for _k, n in hot))))
    for k, n in hot[:8]:
        print("   %-6s %s" % (k, f(n)))
    rows = []
    for pre, _n in hot:
        for rank, r in enumerate(con.execute(LIVE, (pre, pre + "￿", TOPN))):
            rows.append((pre, rank, r[0]))
    fp = fingerprint(con)
    con.close()
    print("■ 预计算行数 %s" % f(len(rows)))
    if not a.apply:
        print("\n（dry-run，加 --apply 写库）")
        return

    with dbtool.session("ko-build-search-prefix", expect={
            "__rows__": 0, "#entry": 0, "#sense": 0, "#example": 0,
            "#sense_relation": 0,
            "#search_prefix": None, "#search_prefix_meta": None}) as con:
        con.execute(DDL)
        con.execute(DDL_META)
        con.execute("DELETE FROM search_prefix")
        con.executemany(
            "INSERT INTO search_prefix(prefix, rank, word_id) VALUES(?,?,?)", rows)
        con.execute("INSERT OR REPLACE INTO search_prefix_meta(k, v) VALUES"
                    "('dict_fingerprint', ?)", (fp,))
        con.execute("INSERT OR REPLACE INTO search_prefix_meta(k, v) VALUES"
                    "('min_candidates', ?)", (str(MIN_CAND),))
        con.execute("INSERT OR REPLACE INTO search_prefix_meta(k, v) VALUES"
                    "('topn', ?)", (str(TOPN),))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    print()
    bad, stale = verify(con)
    con.close()
    if bad or stale:
        _sys.exit(1)


if __name__ == "__main__":
    main()
