#!/usr/bin/env python3
"""把 ru 的 sense_tag 桶结构对齐其余八门（2026-12-31）。

    python3 -u ru/fixes/migrate_sense_tag_kinds.py            # 干跑（只统计，不写库）
    python3 -u ru/fixes/migrate_sense_tag_kinds.py --apply    # 写库（dbtool.session，整库备份）

旧：列 `bucket`，值域 label / topic / grammar / raw（label 混了语域、用法、地区、语法、领域）
新：列 `kind`，值域 register / usage / region / topic / grammar（其余八门同一套五桶）
  · label 按 `criteria.tag_kind`（与 sense_tags 共用一份判据）拆进五桶；
  · raw 10,446 行不展示，也不在其余八门里 —— 先落 TSV 留档，再从表里删除；
  · 映射后同一 (sense_id, kind, value) 只留最小 id（模拟实测仅 1 行冲突）；
  · 保留 `id` 与 `src` 两列（ru 的审计/外锚闸需要出处，其余八门无此列；删了会丢溯源）。
"""
import argparse
import collections
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402
from pipeline import criteria                                   # noqa: E402

F = lambda n: format(n, ",")                                    # noqa: E731
LEDGER = paths.WORK / "sense_tag_raw_dropped.tsv"


def plan(con):
    rows = con.execute(
        "SELECT id, sense_id, bucket, value, src FROM sense_tag ORDER BY id").fetchall()
    kept, raw_rows, del_ids = {}, [], []
    for rid, sid, bucket, value, src in rows:
        if bucket == "raw":
            raw_rows.append((sid, value, src, rid))
            continue
        if bucket in ("topic", "grammar"):
            kind = bucket
        elif bucket == "label":
            kind = criteria.tag_kind(value)
        else:
            raise SystemExit("未知旧桶：%r（id=%s value=%r）" % (bucket, rid, value))
        key = (sid, kind, value)
        if key in kept:
            del_ids.append(rid)
            continue
        kept[key] = (rid, sid, kind, value, src)
    del_ids.extend(r[3] for r in raw_rows)
    # 旧 label 值 → 新 kind（按 value 聚合，更新时 `WHERE kind='label' AND value=?`）
    label_vals = con.execute(
        "SELECT DISTINCT value FROM sense_tag WHERE bucket='label'").fetchall()
    upd = {}
    for (v,) in label_vals:
        k = criteria.tag_kind(v)
        if k != "label":
            upd[v] = k
    return rows, kept, raw_rows, del_ids, upd


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows, kept, raw_rows, del_ids, upd = plan(con)
    con.close()
    kinds = collections.Counter(v[2] for v in kept.values())
    print("■ sense_tag 迁移计划")
    print("   现有行 %s → 保留 %s（删除 raw %s ＋ 去重 %s）"
          % (F(len(rows)), F(len(kept)), F(len(raw_rows)), F(len(del_ids) - len(raw_rows))))
    print("   五种 kind：%s" % dict(kinds))
    print("   需改 kind 的旧 label 值：%d 个" % len(upd))
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    with LEDGER.open("w", encoding="utf-8") as f:
        f.write("sense_id\tvalue\tsrc\tid\n")
        for sid, value, src, rid in raw_rows:
            f.write("%d\t%s\t%s\t%d\n" % (sid, value.replace("\t", " ").replace("\n", " "), src, rid))
    print("   raw 留档 → %s（%s 行）" % (LEDGER, F(len(raw_rows))))
    expect = {"#sense_tag": len(kept) - len(rows)}
    with dbtool.session("keep-sense-tag-kind-align", expect=expect) as s:
        s.executemany("DELETE FROM sense_tag WHERE id=?", [(i,) for i in del_ids])
        s.execute("ALTER TABLE sense_tag RENAME COLUMN bucket TO kind")
        s.executemany("UPDATE sense_tag SET kind=? WHERE kind='label' AND value=?",
                      [(k, v) for v, k in upd.items()])
    print("\n■ 已写库：kind 分布 %s" % dict(kinds))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
