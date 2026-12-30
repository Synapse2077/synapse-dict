#!/usr/bin/env python3
"""G263（2026-12-30）：es / zh-edition 双语例句切出西语半边。

源头中文版把「西语例句 + 全角空格 + 中文译文」挤在 `example.text` 一格，
页面会重复显示原句与中文。判据在 `es/pipeline/ingest_examples.py` 的
`split_zh_bilingual`（收割器与外锚闸共用同一份）。

- 切出的左半边若与同一词的已有例句（优先级更高的 en-edition 等）相同 ⇒ 这行
  本来就是重复行，删掉它和它的 `example_gloss`（重建时 `(word,text)` 去重也会跳过）。
- 否则原地 UPDATE `text` 为左半边（`id` 不动，已有 `example_gloss` 保留）。

用法：
    python3 -u es/fixes/fix_zh_edition_bilingual.py          # 干跑
    python3 -u es/fixes/fix_zh_edition_bilingual.py --apply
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
from ingest_examples import split_zh_bilingual                   # noqa: E402

TAG = "fix-zh-edition-bilingual-es"  # dbtool session tag


def plan(con):
    rows = con.execute(
        "SELECT id, word, text, hidden FROM example "
        "WHERE src='zh-edition' AND instr(text, char(12288))>0 ORDER BY id").fetchall()
    upd, dels = [], []
    for eid, w, t, hid in rows:
        left = split_zh_bilingual("zh-edition", t)
        if left == t:
            continue
        hit = con.execute(
            "SELECT id, hidden FROM example WHERE word=? AND text=? AND id<>?",
            (w, left, eid)).fetchone()
        if hit:
            dels.append((eid, w, t, left, hit[0], hit[1], hid))
        else:
            upd.append((eid, w, t, left, hid))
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
    print("■ es zh-edition 双语格：UPDATE %d 条，去重删除 %d 条（连带 example_gloss %d 条）"
          % (len(upd), len(dels), ngl))
    for x in upd[:6]:
        print("   U %6d %-16s %r → %r" % (x[0], x[1][:16], x[2][:40], x[3][:40]))
    for x in dels[:6]:
        print("   D %6d %-16s %r → 保留 #%d（hidden=%s）" % (x[0], x[1][:16], x[2][:40], x[4], x[5]))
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
