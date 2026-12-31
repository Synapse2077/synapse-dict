#!/usr/bin/env python3
"""给 `sense_relation` 加 `tags` 列并回填源头的 `it['tags']`（2026-12-31）。

其他门都有 `sense_relation.tags`；ru 的关系抽取漏了这列，导致源头的用法/语域注记
（synonym 上的 colloquial、obsolete 等）全丢。词族（word_family）的 raw_tags 已进
rel_group/form_group，不重复存。

    python3 -u ru/fixes/add_relation_tags.py
    python3 -u ru/fixes/add_relation_tags.py --apply
"""
import argparse
import json
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402
from pipeline import relation_layer as RL                       # noqa: E402

F = lambda n: format(n, ",")                                    # noqa: E731


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    cols = {r[1] for r in con.execute("PRAGMA table_info(sense_relation)")}
    print("■ 当前 sense_relation 有 tags 列：%s" % ("tags" in cols))
    if "tags" not in cols and not a.apply:
        print("(需要先 --apply 加列；dry 结束)")
        con.close()
        return 0
    if "tags" not in cols:
        con.close()
        with dbtool.session("ru-relation-add-tags-col", expect={}, invalidates=[]) as s:
            s.execute("ALTER TABLE sense_relation ADD COLUMN tags TEXT")
        con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    print("■ 重放 relation_layer.collect 取 tags ……")
    rows, _st = RL.collect(con, verbose=False)
    existing = {r[0]: r[1] for r in con.execute("SELECT src_ref, tags FROM sense_relation")}
    con.close()
    want = {r[11]: r[12] for r in rows if r[12]}
    missing_ref = [k for k in want if k not in existing]
    updates = [(v, k) for k, v in want.items() if existing.get(k) != v]
    print("■ 源里有关系 tags 的行 %s；库里不存在的 src_ref %s；需更新 %s"
          % (F(len(want)), F(len(missing_ref)), F(len(updates))))
    if missing_ref:
        print("  🔴 有 src_ref 对不上，先查清：", missing_ref[:5])
        return 1
    if not a.apply:
        print("(未加 --apply，不写库)")
        return 0
    with dbtool.session("ru-relation-backfill-tags",
                        expect={"#sense_relation": 0},
                        small=len(updates) + 50, invalidates=[]) as s:
        s.executemany("UPDATE sense_relation SET tags=? WHERE src_ref=?", updates)
    print("✓ 已更新 %s 行 tags" % F(len(updates)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
