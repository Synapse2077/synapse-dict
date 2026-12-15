#!/usr/bin/env python3
"""Restore hidden=1 on the 13 en phrase rows that were already judged junk.

2026-12-01 `filter_colloc_gaps.py` + `filter_colloc_gaps_rest.py` hid these
example-collocation rows.  The P2 en `phrase` table rebuild (2026-12-11)
re-ingested `example:collocation` rows without the old hidden flag, so they
reappeared as visible phrases without Chinese.  They are not translations:
they are `a-` prefix word lists / a literal `<hr />` artefact.

用法（在 en/ 目录下）：
    python3 -u fixes/rehide_phrase_junk.py          # 干跑
    python3 -u fixes/rehide_phrase_junk.py --run    # 写库
"""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import dbtool  # noqa: E402
import paths   # noqa: E402

HIDE = [
    (34, "arise, await"),
    (35, "abide, amaze"),
    (36, "aglow, apace, afire, aboil, a-bling, abluster"),
    (37, "astern, abeam"),
    (38, "hits a-poppin"),
    (39, "doins a-transpirin"),
    (40, "aware, alike"),
    (41, "amoral, asymmetry, atheism, asexual, acyclic, atypical"),
    (42, "ascend, aspire, amass, abandon, avenue"),
    (43, "avert, aperient, abridge, assoil, assoilzie"),
    (44, "anew, afresh, athirst"),
    (45, "a-be, a-going"),
    (3925, "<hr / >"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    bad = []
    for pid, text in HIDE:
        row = con.execute("SELECT text, hidden FROM phrase WHERE id=?", (pid,)).fetchone()
        if row is None:
            bad.append(f"id {pid} 不存在")
        elif row[0] != text:
            bad.append(f"id {pid} 原文变了：{row[0]!r} != {text!r}")
        elif row[1] != 0:
            bad.append(f"id {pid} 已是 hidden=1")
    con.close()
    print(f"■ 待藏 {len(HIDE)} 条 en phrase 垃圾行")
    for pid, text in HIDE:
        print(f"   {pid:5d}  {text}")
    if bad:
        print("🔴 写前核对失败，库不动：")
        for x in bad:
            print("   " + x)
        return 1
    if not a.run:
        print("\n(干跑。加 --run 才写库)")
        return 0
    with dbtool.session("en-rehide-phrase-junk", expect={}, small=50, rerun=[]) as s:
        for pid, _text in HIDE:
            s.execute("UPDATE phrase SET hidden=1 WHERE id=?", (pid,))
    print("✓ 写入完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
