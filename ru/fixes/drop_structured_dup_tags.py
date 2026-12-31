#!/usr/bin/env python3
"""删掉 sense_tag 里与结构化字段重复的性别/有生性标签（2026-12-31，ru-crit-30）。

`masculine/feminine/neuter/common` 已在 `entry.gender`、`animate/inanimate` 已在
`entry.animacy`；其他语言的 sense_tag 不放这类值，ru 却在义项上再挂一遍（且多值
时有 animate+inanimate 同义项）。按结构化字段口径清掉；明细留档 TSV。
同时更新 `stage1_grammar_rows.json` 与 `stage5a_sense_stats.json` 的 r11 计数。

    python3 -u ru/fixes/drop_structured_dup_tags.py
    python3 -u ru/fixes/drop_structured_dup_tags.py --apply
"""
import argparse
import collections
import json
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402

F = lambda n: format(n, ",")                                    # noqa: E731
VALS = ("masculine", "feminine", "neuter", "common", "animate", "inanimate")
TSV = paths.WORK / "structured_dup_tags_dropped.tsv"
ARCH = paths.WORK / "stage1_grammar_rows.json"
STATS = paths.WORK / "stage5a_sense_stats.json"


def plan(con):
    q = ("SELECT t.id,t.sense_id,t.kind,t.value,t.src,d.word FROM sense_tag t "
         "JOIN sense s ON s.id=t.sense_id JOIN dict d ON d.id=s.word_id "
         "WHERE t.kind='grammar' AND t.value IN (%s) ORDER BY t.id"
         % ",".join("?" * len(VALS)))
    return con.execute(q, VALS).fetchall()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = plan(con)
    con.close()
    print("■ 结构化重复性别/有生性标签：%s 行；%s"
          % (F(len(rows)), dict(collections.Counter(r[3] for r in rows))))
    if not a.apply:
        print("(未加 --apply，不写库)")
        return 0
    TSV.parent.mkdir(parents=True, exist_ok=True)
    with TSV.open("w", encoding="utf-8") as fh:
        fh.write("id\tsense_id\tkind\tvalue\tsrc\tword\n")
        for r in rows:
            fh.write("%d\t%d\t%s\t%s\t%s\t%s\n" % r)
    print("   留档 → %s" % TSV)
    ids = [(r[0],) for r in rows]
    with dbtool.session("ru-drop-structured-dup-tags",
                        expect={"#sense_tag": -len(ids)}, invalidates=["sense"],
                        small=len(ids) + 10) as s:
        s.executemany("DELETE FROM sense_tag WHERE id=?", ids)
    arch = json.loads(ARCH.read_text("utf-8"))
    for v in VALS:
        arch["tags"].pop(v, None)
    ARCH.write_text(json.dumps(arch, ensure_ascii=False, indent=1), encoding="utf-8")
    st = json.loads(STATS.read_text("utf-8"))
    for k in ("r11_landed", "r11_skipped"):
        for v in VALS:
            st[k].pop(v, None)
    STATS.write_text(json.dumps(st, ensure_ascii=False, indent=1), encoding="utf-8")
    print("✓ 已删 %s 行，archive/stats 已去掉对应键" % F(len(ids)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
