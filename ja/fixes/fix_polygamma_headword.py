#!/usr/bin/env python3
"""`ポリГ関数` 的西里尔 Г → 希腊 Γ（G176，2026-12-22）。零模型调用。

中文版页标题把希腊大写 Гamma 写成了西里尔 `Г`（U+0413），日文词头与 zh 释义
`多Г函数。` 都带错字。证据层 `sense_src` 的 `text`/`src_ref` 原样保留（源头原文），
只改出版层：`dict.word`/`word_norm`、`entry.word_src`、`sense_gloss.text`。
"""
import sys as _sys
import pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import sqlite3

import dbtool
import paths
from pipeline.build import norm_ja

OLD = "ポリГ関数"
NEW = "ポリΓ関数"
OLD_G = "多Г函数。"
NEW_G = "多Γ函数。"


def main():
    assert paths.DB.name == "synapse-dict-ja.sqlite"
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    d = con.execute("SELECT id, word FROM dict WHERE word=?", (OLD,)).fetchall()
    assert len(d) == 1, "🔴 找到 %d 条 %r" % (len(d), OLD)
    assert not con.execute("SELECT 1 FROM dict WHERE word=?", (NEW,)).fetchone()
    eid = con.execute("SELECT id FROM entry WHERE word_src=? AND src='zh-edition'", (OLD,)).fetchone()
    assert eid, "🔴 找不到 zh-edition entry"
    g = con.execute("SELECT rowid FROM sense_gloss WHERE text=? AND src='zh-edition'",
                    (OLD_G,)).fetchall()
    assert g, "🔴 找不到 gloss"
    con.close()
    print("   dict #%d %r → %r ｜ entry #%d word_src ｜ sense_gloss %d 条"
          % (d[0][0], OLD, NEW, eid[0], len(g)))
    if not a.apply:
        print("(干跑。确认后 --apply)")
        return
    with dbtool.session("ja-polygamma-gamma", expect={}, small=20) as s:
        s.execute("UPDATE dict SET word=?, word_norm=? WHERE id=?",
                  (NEW, norm_ja(NEW), d[0][0]))
        s.execute("UPDATE entry SET word_src=? WHERE id=?", (NEW, eid[0]))
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?",
                      [(NEW_G, r[0]) for r in g])
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    ok = (con.execute("SELECT COUNT(*) FROM dict WHERE word=?", (NEW,)).fetchone()[0] == 1
          and con.execute("SELECT COUNT(*) FROM dict WHERE word=?", (OLD,)).fetchone()[0] == 0
          and con.execute("SELECT text FROM sense_gloss WHERE rowid=?", (g[0][0],)).fetchone()[0] == NEW_G
          and con.execute("SELECT word_src FROM entry WHERE id=?", (eid[0],)).fetchone()[0] == NEW)
    con.close()
    print("   %s 回核" % ("✅" if ok else "🔴"))
    assert ok


if __name__ == "__main__":
    main()
