#!/usr/bin/env python3
"""G263（2026-12-30）：ko / zh-edition 双语格切出韩语半边（3 条）。

源头中文版把「韩语例句 + 全角空格 + 中文译文」挤在 `example.text` 一格；
旧 `split_text` 的 `is_zh` 要求右段无谚文，漏掉右段带 `［구어］` 用法标注的 3 条。
判据改在 `ko/pipeline/harvest_examples.py::split_text`（外锚闸重跑同一份）。

用法：
    python3 -u ko/fixes/fix_zh_edition_bilingual.py          # 干跑
    python3 -u ko/fixes/fix_zh_edition_bilingual.py --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import dbtool                                                    # noqa: E402
import paths                                                     # noqa: E402
from harvest_examples import split_text                          # noqa: E402

TAG = "fix-zh-edition-bilingual-ko"


def plan(con):
    rows = con.execute(
        "SELECT id, word, text, src, hidden FROM example "
        "WHERE src LIKE 'zh-%' AND instr(text, char(12288))>0 ORDER BY id").fetchall()
    upd, dels = [], []
    for eid, w, t, src, hid in rows:
        body, _zh, _drop = split_text(src, t)
        if body == t:
            continue
        hit = con.execute(
            "SELECT id FROM example WHERE word=? AND text=? AND id<>?",
            (w, body, eid)).fetchone()
        if hit:
            dels.append((eid, w, t, body, hit[0], hid))
        else:
            upd.append((eid, w, t, body, hid))
    return upd, dels


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    upd, dels = plan(con)
    ngl = sum(con.execute("SELECT COUNT(*) FROM example_gloss WHERE example_id=?",
                          (d[0],)).fetchone()[0] for d in dels)
    con.close()
    print("■ ko zh-edition 双语格：UPDATE %d 条，去重删除 %d 条（连带 example_gloss %d 条）"
          % (len(upd), len(dels), ngl))
    for x in upd:
        print("   U %6d %-16s %r → %r" % (x[0], x[1][:16], x[2][:50], x[3][:30]))
    for x in dels:
        print("   D %6d %-16s → 保留 #%s" % (x[0], x[1][:16], x[4]))
    if not a.apply:
        print("(干跑；加 --apply 写库)")
        return
    if not (upd or dels):
        print("(无差异)")
        return
    with dbtool.session(TAG, expect={"#example": -len(dels), "#example_gloss": -ngl},
                        small=len(upd) + 2 * len(dels) + 20) as s:
        if dels:
            ids = [d[0] for d in dels]
            q = ",".join("?" * len(ids))
            s.execute("DELETE FROM example_gloss WHERE example_id IN (%s)" % q, ids)
            s.execute("DELETE FROM example WHERE id IN (%s)" % q, ids)
        s.executemany("UPDATE example SET text=? WHERE id=?", [(x[3], x[0]) for x in upd])
    print("✓ 写库完成")


if __name__ == "__main__":
    main()
