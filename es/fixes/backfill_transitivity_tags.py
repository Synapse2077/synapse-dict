#!/usr/bin/env python3
"""把西语版义项上被丢弃的 `transitive` / `intransitive` 补进 `sense_tag`。2026-12-04。

═══ 缺口 ═══
`build_sense_layer.py` 的 `tag_kind()` 把 `transitive` 归进 `ES_GRAM`，注释写
「语法标签，有自己的列，不进 sense_tag」—— 那个「专列」是**词条级**的
`dict.transitivity`（15,060 个词条），表达不了「义项 A 及物、义项 B 不及物」。

西语版源头逐义项标了 transitive（约 301 条）/ intransitive（约 6 条），
`sense_src.raw_tags` 里原样留着。本脚本把它们补进 `sense_tag(kind='grammar')`，
展示层就能像 en 一样逐义项标。

⚠️ **不重跑 `build_sense_layer.py`**：它是 DROP 重建，会撤销 2026-12-02 的义项合并
   （[[replay-scripts-undo-fixes]]）。这里只增量插标签。

用法（仓库根）：
    python3 es/fixes/backfill_transitivity_tags.py            # 干跑
    python3 es/fixes/backfill_transitivity_tags.py --apply    # 写库（dbtool 闸门）
"""
import sys as _sys, pathlib as _pl

_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import collections
import json
import sqlite3

import dbtool
import paths

TAG = "backfill-transitivity-tags"
KEEP = {"transitive", "intransitive"}


def main() -> None:
    apply = "--apply" in _sys.argv
    conn = sqlite3.connect(f"file:{paths.DB}?mode=ro", uri=True)
    # 两个来源都读：西语版义项 284 条 `transitive`；英文版的对应义项另有 6 条
    # `intransitive`（`transitive` 是 `intransitive` 的子串，LIKE 会同时命中）。
    rows = conn.execute(
        """SELECT sense_id, raw_tags FROM sense_src
           WHERE raw_tags LIKE '%transitive%' OR raw_tags LIKE '%intransitive%'"""
    ).fetchall()
    sense_ok = {r[0] for r in conn.execute("SELECT id FROM sense")}
    existing = {
        (r[0], r[1]) for r in conn.execute(
            "SELECT sense_id, value FROM sense_tag WHERE kind='grammar'")
    }
    conn.close()

    plan: set[tuple[int, str]] = set()
    bad = 0
    for sid, raw in rows:
        try:
            tags = json.loads(raw) if raw else []
        except Exception:
            bad += 1
            continue
        if sid not in sense_ok:
            continue
        for t in tags:
            if t in KEEP:
                plan.add((sid, t))

    todo = sorted(plan - existing)
    print(f"源行 {len(rows)} → 去重 {len(plan)} 对；待补 {len(todo)} 对（JSON 解析失败 {bad} 行）")
    print("按标签：", dict(collections.Counter(v for _, v in todo)))

    if not apply:
        print("\n未加 --apply，不写库。")
        return

    with dbtool.session(TAG, expect={"#sense_tag": len(todo)}, small=2_000) as s:
        for sid, value in todo:
            s.execute(
                "INSERT INTO sense_tag (sense_id, kind, value) VALUES (?, 'grammar', ?)",
                (sid, value),
            )

    print(f"\n✅ 已写 {len(todo)} 条")


if __name__ == "__main__":
    main()
