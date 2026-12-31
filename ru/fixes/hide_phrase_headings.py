#!/usr/bin/env python3
"""隐藏源 `proverbs` 列表里混进来的小标题（Русские / Английские / Немецкие / Приметы / Загадки …）。2026-12-31。

    python3 -u ru/fixes/hide_phrase_headings.py
    python3 -u ru/fixes/hide_phrase_headings.py --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402

HEADS = ("русские", "английские", "немецкие", "карельские", "бенгальские",
         "украинские", "армянские", "приметы", "загадки")


def plan(con):
    q = "SELECT id, text FROM phrase WHERE hidden=0 AND text_norm IN (%s)" % ",".join("?" * len(HEADS))
    return con.execute(q, HEADS).fetchall()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = plan(con)
    con.close()
    print("■ 小标题伪谚语 %d 行：%s" % (len(rows), [(i, t) for i, t in rows]))
    if not a.apply:
        print("(未加 --apply，不写库)")
        return 0
    with dbtool.session("ru-phrase-hide-headings", expect={"#phrase": 0},
                        small=len(rows) + 10, invalidates=[]) as s:
        s.executemany("UPDATE phrase SET hidden=1 WHERE id=?", [(i,) for i, _ in rows])
    print("✓ 已隐藏 %d 行" % len(rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
