#!/usr/bin/env python3
"""词头残片清理（G175，2026-12-22）。零模型调用。

═══ 扫的是源头带进词头的四类残片 ═══
① `～なら（ば）` 4,149 条（全部非词元、全部 en-edition 条件形）：
   括号里的可选「ば」进了 `dict.word`。4,149 条全部有 `～なら` 平行形，
   1,820 条还有同形的 `～ならば`。
   ⇒ 规范化成 `～ならば`：无碰撞的 2,329 条直接改名；1,820 条撞上已有
     `～ならば` 的，把活用行改挂到已有词形再删重复的 dict 行（照
     `fix_inflection_form_romaji.py` 的合并做法，证据行一条不丢）。
② `%` 占位符进假名词头 22 条：全是 `純情` 的活用形（`じゅん%じょうだ`…），
   `entry.kana` 本身是干净的 `じゅんじょう`；去掉 `%` 后正是缺失的假名活用形。
③ 汉字 + 小写罗马字、无假名的坏活用形 16 条：`冷kkoi` / `冷kkoi desu`…，
   源头同一张表里已有正规的 `冷っこい` 及其 16 条活用，这批是同义重复的坏形。
   ⇒ 连活用行一起删除；不需要改挂（终止形/连体形就是原形本身）。
④ 括号残片：
   · `すぎゆい(古` / `たちゆい(古` / `ゆい(古` 3 条缺右括号 ⇒ 补成 `(古)`，
     与同表的 `…いた(古)` 一致；
   · 中文版坏页标题 `総)` 1 条（孤右括号、`総` 已有正式条目）⇒ 整条删除
     （entry 1 / sense 3 / sense_gloss 3 / sense_src 3 / dict 1）。
     这是**有意丢弃的坏源条目**：内容是「総」的重复义项，留着就多一个假词头；
     若以后中文版修正页标题、出现真正的 `総` 独立义项，可重跑 `intake_edition_words.py` 回来。

生成侧同步改：`pipeline/build_inflection_layer.py` 的 `normalize_form` /
`is_broken_romaji_form`（①–④ 前三种）与 `pipeline/intake_edition_words.py`
（`総)`）。不改的话下次重跑原样长回来 —— `[[replay-scripts-undo-fixes]]`。

跑（在仓库根）：
    python3 -u ja/fixes/fix_headword_artifacts.py
    python3 -u ja/fixes/fix_headword_artifacts.py --apply
"""
import sys as _sys
import pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import collections
import sqlite3

import dbtool
import paths
from pipeline.build import norm_ja
from pipeline.build_inflection_layer import (
    is_broken_romaji_form,
    normalize_form,
)


def _assert_ja():
    assert paths.DB.name == "synapse-dict-ja.sqlite", "🔴 paths 不是 ja 的：%s" % paths.DB
    assert not hasattr(dbtool, "has_han"), "🔴 dbtool 不是 ja 的"


def _tables(con):
    return [r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    )]


def _refs_to_dict(con, ids):
    """除 `dict` 自身外，所有引用这些 word_id 的行数（只认 word_id 列）。"""
    out = {}
    if not ids:
        return out
    ph = ",".join("?" * len(ids))
    for t in _tables(con):
        cols = [c[1] for c in con.execute("PRAGMA table_info(%s)" % t)]
        if t != "dict" and "word_id" in cols:
            n = con.execute("SELECT COUNT(*) FROM %s WHERE word_id IN (%s)" % (t, ph),
                            ids).fetchone()[0]
            if n:
                out[t] = n
    return out


def plan():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute(
        "SELECT id, word, is_lemma FROM dict ORDER BY id").fetchall()
    byword = {w: i for i, w, _l in rows}
    rename_all, skip_literal = [], []
    for i, w, _l in rows:
        new = normalize_form(w)
        if new == w:
            continue
        if w == "%":
            skip_literal.append(w)          # 独立符号 `%`（alt_of パーセント）不动
            continue
        rename_all.append((i, w, new))

    # 目标不可重复；撞上已有词形（且那一行自己不是被改名的行）⇒ 合并
    rename, merge = [], []
    seen_targets = {}
    for i, w, new in rename_all:
        assert new not in seen_targets, "🔴 两条改到同一个词头：%r ← %r / %r" % (
            new, seen_targets.get(new), w)
        seen_targets[new] = w
        if new in byword and byword[new] != i:
            assert byword[new] not in {x[0] for x in rename_all}, \
                "🔴 合并目标自己也在被改名：%r" % new
            merge.append((i, byword[new], w, new))
        else:
            rename.append((i, w, new))
    # 合并行的引用只许是 inflection（其他表有引用就不敢删）
    for i, _j, w, _new in merge:
        refs = _refs_to_dict(con, [i])
        assert set(refs) <= {"inflection"}, "🔴 合并行 %r 还被别的表引用：%s" % (w, refs)

    broken = [(i, w) for i, w, lem in rows
              if not lem and is_broken_romaji_form(w)]
    assert broken, "🔴 没找到汉字+罗马字坏活用形 —— 数据已经变了？"
    cold_ids = [i for i, _w in broken]
    cold_infl = con.execute(
        "SELECT id FROM inflection WHERE word_id IN (%s)"
        % ",".join("?" * len(cold_ids)), cold_ids).fetchall()
    cold_infl_ids = [r[0] for r in cold_infl]
    refs = _refs_to_dict(con, cold_ids)
    assert set(refs) <= {"inflection"}, "🔴 坏活用形还被别的表引用：%s" % refs
    # 每个坏活用形都应当有同一原形/同标签的正规活用，或者就是原形自身
    bases = {r[0] for r in con.execute(
        "SELECT DISTINCT base FROM inflection WHERE word_id IN (%s)"
        % ",".join("?" * len(cold_ids)), cold_ids)}
    assert bases == {"冷っこい"}, "🔴 坏活用形的原形不止 冷っこい：%s" % sorted(bases)

    bogus = [(i, w) for i, w, lem in rows
             if len(w) > 1 and lem and w.endswith(")")
             and w[:-1] in byword]
    assert [(i, w) for i, w in bogus] == [(656351, "総)")], \
        "🔴 孤右括号词头不止 総)：%s" % bogus
    bogus_ids = [i for i, _w in bogus]
    bogus_senses = [r[0] for r in con.execute(
        "SELECT id FROM sense WHERE word_id IN (%s)" % ",".join("?" * len(bogus_ids)),
        bogus_ids).fetchall()]
    assert len(bogus_senses) == 3, bogus_senses
    # 其他引用表
    for t, col, keys in (
        ("example", "word", [w for _i, w in bogus]),
        ("audio", "word", [w for _i, w in bogus]),
    ):
        n = con.execute("SELECT COUNT(*) FROM %s WHERE %s IN (%s)"
                        % (t, col, ",".join("?" * len(keys))), keys).fetchone()[0]
        assert n == 0, "🔴 坏词头 %s 还有 %d 行" % (t, n)
    bogus_entries = [r[0] for r in con.execute(
        "SELECT id FROM entry WHERE word_id IN (%s)" % ",".join("?" * len(bogus_ids)),
        bogus_ids).fetchall()]
    bogus_gloss_rids = [r[0] for r in con.execute(
        "SELECT rowid FROM sense_gloss WHERE sense_id IN (%s)"
        % ",".join("?" * len(bogus_senses)), bogus_senses).fetchall()]
    bogus_ssrc = [r[0] for r in con.execute(
        "SELECT id FROM sense_src WHERE word_id IN (%s)"
        % ",".join("?" * len(bogus_ids)), bogus_ids).fetchall()]

    # 被删行在各 TRACK 列上的非空计数（dbtool 只认「显式声明」的列变化）
    deleted = {
        "dict": [i for i, _j, _w, _n in merge] + cold_ids + bogus_ids,
        "inflection": cold_infl_ids,
        "entry": bogus_entries,
        "sense": bogus_senses,
        "sense_gloss": bogus_gloss_rids,
        "sense_src": bogus_ssrc,
    }
    keycol = {"dict": "id", "inflection": "id", "entry": "id",
              "sense": "id", "sense_gloss": "rowid", "sense_src": "id"}
    expect = {"__rows__": -len(deleted["dict"])}
    for t, ids in deleted.items():
        if ids and t in dbtool.TRACK_TABLES:
            expect["#" + t] = -len(ids)
    for c in dbtool.TRACK:
        tbl, col = c.split(".", 1) if "." in c else ("dict", c)
        ids = deleted.get(tbl)
        if not ids:
            continue
        n = con.execute(
            "SELECT COUNT(*) FROM %s WHERE %s IN (%s) AND TRIM(COALESCE(%s,''))<>''"
            % (tbl, keycol[tbl], ",".join("?" * len(ids)), col), ids).fetchone()[0]
        if n:
            expect[c] = -n
    con.close()
    return {
        "rename": rename, "merge": merge, "broken": broken,
        "cold_infl_ids": cold_infl_ids, "bogus": bogus,
        "bogus_senses": bogus_senses, "bogus_entries": bogus_entries,
        "bogus_gloss_rids": bogus_gloss_rids, "bogus_ssrc": bogus_ssrc,
        "skip_literal": skip_literal, "expect": expect,
    }


def main():
    _assert_ja()
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    p = plan()
    print("   改名 %d（其中 なら（ば）→ ならば + %% 去掉 + (古 补括号）" % len(p["rename"]))
    print("   合并删除 %d（～なら（ば）撞已有 ～ならば）" % len(p["merge"]))
    print("   汉字+罗马字坏活用形删除 %d 词形 / %d 活用行"
          % (len(p["broken"]), len(p["cold_infl_ids"])))
    print("   孤右括号词头删除 %s（sense %d，gloss %d，sense_src %d）"
          % ([w for _i, w in p["bogus"]], len(p["bogus_senses"]),
             len(p["bogus_gloss_rids"]), len(p["bogus_ssrc"])))
    by = collections.Counter()
    for _i, w, nw in p["rename"]:
        if "%" in w:
            by["%"] += 1
        elif w.endswith("なら（ば）"):
            by["なら（ば）"] += 1
        elif w.endswith("(古"):
            by["(古"] += 1
    print("   改名分类：%s" % dict(by))
    print("   expect：%s" % p["expect"])
    sample = [(str(i), w, nw) for i, w, nw in (p["rename"][:3] + p["rename"][-3:])]
    dbtool.sample_check(sample, 6, ("dict.id", "改前", "改后"))
    for x in p["broken"][:4]:
        print("      删坏形 %r" % (x[1],))
    for x in p["merge"][:2]:
        print("      合并 %r → %r" % (x[2], x[3]))

    if not a.apply:
        print("\n(干跑。确认后 --apply)")
        return

    with dbtool.session("ja-headword-artifacts", expect=p["expect"], small=25000) as s:
        # ① ② ③：先改挂活用行，再删重复 dict 行；无碰撞的直接改名
        s.executemany("UPDATE inflection SET word_id=? WHERE word_id=?",
                      [(j, i) for i, j, _w, _n in p["merge"]])
        s.executemany("DELETE FROM dict WHERE id=?",
                      [(i,) for i, _j, _w, _n in p["merge"]])
        s.executemany("UPDATE dict SET word=?, word_norm=? WHERE id=?",
                      [(nw, norm_ja(nw), i) for i, _w, nw in p["rename"]])
        # ④ 冷kkoi 坏活用形：连活用行一起删
        s.executemany("DELETE FROM inflection WHERE id=?",
                      [(i,) for i in p["cold_infl_ids"]])
        s.executemany("DELETE FROM dict WHERE id=?",
                      [(i,) for i, _w in p["broken"]])
        # ④ 総)：gloss → sense → ssrc/entry → dict
        s.executemany("DELETE FROM sense_gloss WHERE rowid=?",
                      [(i,) for i in p["bogus_gloss_rids"]])
        s.executemany("DELETE FROM sense WHERE id=?",
                      [(i,) for i in p["bogus_senses"]])
        s.executemany("DELETE FROM sense_src WHERE id=?",
                      [(i,) for i in p["bogus_ssrc"]])
        s.executemany("DELETE FROM entry WHERE id=?",
                      [(i,) for i in p["bogus_entries"]])
        s.executemany("DELETE FROM dict WHERE id=?",
                      [(i,) for i, _w in p["bogus"]])

    # ── 回核（读取路径也查一遍）──
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql, args=(): con.execute(sql, args).fetchone()[0]
    n_norm = sum(1 for (w,) in con.execute("SELECT word FROM dict")
                 if normalize_form(w) != w)
    checks = [
        ("词头不再有 normalize_form 会改的残片", n_norm == 0),
        ("非词元里不再有汉字+罗马字坏形",
         q("SELECT COUNT(*) FROM dict WHERE is_lemma=0 AND word LIKE '冷k%'") == 0),
        ("孤右括号重复词头 総) 已删",
         q("SELECT COUNT(*) FROM dict WHERE word='総)'") == 0),
        ("じゅんじょうだ 假名活用形回来了",
         q("SELECT COUNT(*) FROM dict WHERE word='じゅんじょうだ'") == 1),
        ("COOLならば 回来了（条件形仍挂 COOL）",
         q("SELECT COUNT(*) FROM inflection i JOIN dict d ON d.id=i.word_id"
           " WHERE d.word='COOLならば' AND i.base='COOL' AND i.label_zh='条件形'") == 1),
        ("合并后的 クールならば 保留了两版活用标签",
         q("SELECT COUNT(DISTINCT label_zh) FROM inflection i JOIN dict d ON d.id=i.word_id"
           " WHERE d.word='クールならば'") >= 2),
        ("すぎゆい(古) 括号补齐",
         q("SELECT COUNT(*) FROM dict WHERE word='すぎゆい(古)'") == 1),
        ("改名词形的 word_norm 同步",
         all(n == norm_ja(w) for w, n in con.execute(
             "SELECT word, word_norm FROM dict WHERE word IN (%s)"
             % ",".join("?" * len([x[2] for x in p["rename"][:200]])),
             [x[2] for x in p["rename"][:200]]))),
        ("inflection 没有悬空 word_id",
         q("SELECT COUNT(*) FROM inflection i LEFT JOIN dict d ON d.id=i.word_id"
           " WHERE d.id IS NULL") == 0),
    ]
    con.close()
    for name, ok in checks:
        print("   %s %s" % ("✅" if ok else "🔴", name))
    assert all(ok for _, ok in checks), "🔴 回核不过"


if __name__ == "__main__":
    main()
