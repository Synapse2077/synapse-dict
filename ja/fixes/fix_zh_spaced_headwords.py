#!/usr/bin/env python3
"""中文版坏页标题（G176，2026-12-22）。零模型调用。

中文版 `lang_code=ja` 里有 5 个带空格/编号的坏词头：
  · `インター フェースロジック` → `インターフェースロジック`
  · `セ フ` → `セフ`
  · `鉄心チョーク コイル` → `鉄心チョークコイル`（并修释义抬头 → `铁心扼流圈。`）
  · `単純 GO TO` → `単純GO TO`（去掉日文后的分隔空格），并修释义抬头 → `无条件转向(语句)。`
  · `足 1` 是中文版把《足》页切成 `足 1`/`足 2` 的残片，与已有 `足` 重复
    ⇒ 整条删除（1 dict / 1 entry / 16 sense / 16 gloss / 16 sense_src）。
生成侧 `intake_edition_words.py` 有同名映射，重跑不会长回来。
"""
import sys as _sys
import pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import sqlite3

import dbtool
import paths
from pipeline.build import norm_ja

RENAMES = {
    "インター フェースロジック": "インターフェースロジック",
    "セ フ": "セフ",
    "単純 GO TO": "単純GO TO",
    "鉄心チョーク コイル": "鉄心チョークコイル",
}
GLOSS_FIX = {
    "単純 GO TO": ("単纯 GO TO【たんじゅん ?? e?】", "无条件转向(语句)。"),
    "鉄心チョーク コイル": ("鉄心チョーク コイル【てっしん choke coil】", "铁心扼流圈。"),
}
DROP = "足 1"


def main():
    assert paths.DB.name == "synapse-dict-ja.sqlite"
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql, args=(): con.execute(sql, args).fetchall()
    # 改名
    ren = []
    for old, new in RENAMES.items():
        d = q("SELECT id,word FROM dict WHERE word=?", (old,))
        assert len(d) == 1, "🔴 %r 找到 %d 条" % (old, len(d))
        assert not q("SELECT 1 FROM dict WHERE word=?", (new,)), "🔴 目标已存在 %r" % new
        e = q("SELECT id FROM entry WHERE word_id=? AND word_src=?", (d[0][0], old))
        assert len(e) == 1, "🔴 %r entry %d" % (old, len(e))
        ren.append((d[0][0], old, new, e[0][0]))
    # 释义修
    gloss = []
    for old, (gt, newt) in GLOSS_FIX.items():
        row = q("SELECT rowid FROM sense_gloss WHERE text=?", (gt,))
        assert len(row) >= 1, "🔴 %r 找不到旧释义 %r" % (old, gt)
        gloss.extend((r[0], gt, newt) for r in row)
        assert len(row) == 1, "🔴 %r 旧释义命中 %d 行" % (old, len(row))
    # 删除 足 1
    dd = q("SELECT id FROM dict WHERE word=?", (DROP,))
    assert len(dd) == 1, "🔴 %r 找到 %d 条" % (DROP, len(dd))
    wid = dd[0][0]
    senses = [r[0] for r in q("SELECT id FROM sense WHERE word_id=?", (wid,))]
    entries = [r[0] for r in q("SELECT id FROM entry WHERE word_id=?", (wid,))]
    ssrc = [r[0] for r in q("SELECT id FROM sense_src WHERE word_id=?", (wid,))]
    sgl = [r[0] for r in q("SELECT rowid FROM sense_gloss WHERE sense_id IN (%s)"
                           % ",".join("?" * len(senses)), senses)]
    assert len(senses) == 16 and len(entries) == 1 and len(ssrc) == 16 and len(sgl) == 16
    for t in ("sense_tag", "example", "sense_relation", "inflection", "phrase",
              "pronunciation", "kanji_reading", "etymology", "search_prefix", "audio"):
        cols = [c[1] for c in con.execute("PRAGMA table_info(%s)" % t)]
        if "word_id" in cols:
            assert not q("SELECT 1 FROM %s WHERE word_id=?" % t, (wid,)), "🔴 %s 还引用" % t
    for t in ("example", "audio"):
        assert not q("SELECT 1 FROM %s WHERE word=?" % t, (DROP,)), "🔴 %s 还引用" % t
    # tracked deltas of the deleted 足 1
    expect = {"__rows__": -1, "#entry": -1, "#sense": -len(senses),
              "#sense_gloss": -len(sgl), "#sense_src": -len(ssrc),
              "sense_src.sense_id": -len([s for s in ssrc if s]),
              "pos": -1}
    con.close()

    print("   改名 %d 条：%s" % (len(ren), [(o, n) for _i, o, n, _e in ren]))
    print("   改释义 %d 条：%s" % (len(gloss), [(g[1][:16], g[2][:18]) for g in gloss]))
    print("   删除 %r：dict 1 / entry 1 / sense %d / gloss %d / sense_src %d"
          % (DROP, len(senses), len(sgl), len(ssrc)))
    print("   expect：%s" % expect)
    if not a.apply:
        print("\n(干跑。确认后 --apply)")
        return

    with dbtool.session("ja-zh-spaced-headwords", expect=expect, small=100) as s:
        s.executemany("UPDATE dict SET word=?, word_norm=? WHERE id=?",
                      [(n, norm_ja(n), i) for i, _o, n, _e in ren])
        s.executemany("UPDATE entry SET word_src=? WHERE id=?",
                      [(n, e) for _i, _o, n, e in ren])
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?",
                      [(newt, rid) for rid, _old, newt in gloss])
        s.executemany("DELETE FROM sense_gloss WHERE rowid=?", [(r,) for r in sgl])
        s.executemany("DELETE FROM sense WHERE id=?", [(r,) for r in senses])
        s.executemany("DELETE FROM sense_src WHERE id=?", [(r,) for r in ssrc])
        s.executemany("DELETE FROM entry WHERE id=?", [(r,) for r in entries])
        s.execute("DELETE FROM dict WHERE id=?", (wid,))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql, args=(): con.execute(sql, args).fetchone()[0]
    checks = [
        ("改名都到位", all(q("SELECT COUNT(*) FROM dict WHERE word=?", (n,)) == 1
                          and q("SELECT COUNT(*) FROM dict WHERE word=?", (o,)) == 0
                          for _i, o, n, _e in ren)),
        ("释义抬头已换成真正释义", all(q("SELECT text FROM sense_gloss WHERE rowid=?", (rid,)) == newt
                               for rid, _o, newt in gloss)),
        ("足 1 已删", q("SELECT COUNT(*) FROM dict WHERE word=?", (DROP,)) == 0),
        ("足 1 的 sense/entry 无残留",
         q("SELECT COUNT(*) FROM entry WHERE word_id=?", (wid,)) == 0
         and q("SELECT COUNT(*) FROM sense WHERE word_id=?", (wid,)) == 0),
        ("词头里不再有这几个带空白坏形",
         q("SELECT COUNT(*) FROM dict WHERE word IN"
           " ('インター フェースロジック','セ フ','鉄心チョーク コイル','足 1')") == 0),
    ]
    con.close()
    for name, ok in checks:
        print("   %s %s" % ("✅" if ok else "🔴", name))
    assert all(ok for _, ok in checks), "🔴 回核不过"


if __name__ == "__main__":
    main()
