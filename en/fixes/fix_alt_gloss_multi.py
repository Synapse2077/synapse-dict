#!/usr/bin/env python3
"""修：多个 `alt_of` 目标时中文只取了第一个（2026-12-14，en）。

═══ 现场 ═══
`BOGO` 页显示「buy one 的缩写」，而源头是：
    alt_of: ["buy one", "get one"]（extra = free）
英文释义写着 `Acronym of buy one, get one (free).`
根因：`pipeline/fill_pointer_gloss.py` 第一版 `alt.setdefault(sid, t)`，
一个义项有多个目标时**只留第一条**。全库 3,070 条受影响。

═══ 判据 ═══
按 `sense_relation` 的行顺序取**全部**目标、去重，用「、」连接，模板词不变
（缩写/异体/误拼…仍由 `raw_tags` 决定）。不改行数，只改 `sense_gloss.text`。

用法（在 en/ 目录下）：
    python3 -u fixes/fix_alt_gloss_multi.py            # 干跑
    python3 -u fixes/fix_alt_gloss_multi.py --apply
"""
import argparse
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "pipeline"))

import dbtool   # noqa: E402
import paths    # noqa: E402
from fill_pointer_gloss import ALT_DEFAULT, ALT_TEMPLATE, SRC, alt_text   # noqa: E402

EXPECT = 3_070


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = con.execute
    targets = {}
    for sid, t in q("SELECT sense_id, target FROM sense_relation "
                    "WHERE kind='alt_of' AND sense_id IS NOT NULL ORDER BY id"):
        targets.setdefault(sid, []).append(t)
    tags = {}
    for sid, rt in q("SELECT sense_id, raw_tags FROM sense_src WHERE sense_id IS NOT NULL"):
        if sid not in tags and rt and '"alt-of"' in rt:
            try:
                tags[sid] = (json.loads(rt) or {}).get("tags") or []
            except Exception:
                tags[sid] = []

    updates = []
    for sid, text in q("SELECT sense_id, text FROM sense_gloss "
                       "WHERE src='%s' AND lang='zh'" % SRC):
        ts = targets.get(sid) or []
        if len(ts) < 2:
            continue
        uniq = list(dict.fromkeys(ts))
        tset = set(tags.get(sid) or [])
        word = next((zh for keys, zh in ALT_TEMPLATE if tset & set(keys)), ALT_DEFAULT)
        new = alt_text(con, sid, uniq, word)
        if new != text:
            updates.append((sid, text, new))
    print("■ 多目标异体中文：应改 %s 条" % format(len(updates), ","))
    for sid, old, new in updates[:5]:
        print("   #%-7s %s → %s" % (sid, old, new))
    if len(updates) != EXPECT:
        print("🔴 实测 %s 与独立期望 %s 不符 —— 先重新量。"
              % (format(len(updates), ","), format(EXPECT, ",")), file=sys.stderr)
        return 1
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    con.close()
    with dbtool.session("en-fix-alt-gloss-multi", expect={},
                        small=len(updates) + 20) as s:
        for sid, _old, new in updates:
            s.execute("UPDATE sense_gloss SET text=? WHERE sense_id=? "
                      "AND lang='zh' AND src=?", (new, sid, SRC))
    print("✓ 更新完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
