#!/usr/bin/env python3
"""修 `inflection.base_id` 的大小写折叠错位（pt 版）。2026-12-10。

═══ 现象 ═══
小写词条的「变化形式」里混进大写专名的形式：`dom` 页出现 `Dom` / `Dona`。
`Dom`（神父/阁下）与 `dom`（感叹词/名词）是两个词条；`inflection.base` 写着
`Dom`，`base_id` 却指向小写 `dom`。与 fr G65 同一形状、同一份生成代码
（`pt/pipeline/build_inflection_layer.py:230/258` 的 `words.get(base.lower())`）。

═══ 判据 ═══
只改同时满足三条的行：
  ① `i.base <> d.word`（`d` 是 base_id 指向的词，大小写不同）；
  ② 库里存在**精确大小写**的 `x.word = i.base`；
  ③ `x.word_norm = d.word_norm`（同一个折叠词形）。
全库实测 **102 行**，全部 `en-edition`。修法：`base_id` 改指 `x.id`；其它列不动。

用法（在 pt/ 目录下）：
    python3 fixes/fix_inflection_base_case.py           # 干跑
    python3 fixes/fix_inflection_base_case.py --apply
"""
import argparse
import sqlite3
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import dbtool   # noqa: E402
import paths    # noqa: E402

# 独立声明的期望（2026-12-10 全库实测）；数据变了就红，逼人重新量。
EXPECTED = 102

PLAN_SQL = """
SELECT i.id, i.word_id, i.base, d.word AS wrong_word, x.id AS right_id,
       x.word AS right_word, i.src, i.src_ref
  FROM inflection i
  JOIN dict d ON d.id = i.base_id
  JOIN dict x ON x.word = i.base
 WHERE i.base <> d.word
   AND x.word_norm = d.word_norm
 ORDER BY i.id
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute(PLAN_SQL).fetchall()
    print("■ 计划：%s 行（独立期望 %s）" % (f"{len(rows):,}", f"{EXPECTED:,}"))
    if len(rows) != EXPECTED:
        print("🔴 实测与独立期望不符 —— 数据变了，先重新量再改。", file=sys.stderr)
        return 1

    by_src = Counter(r[6] for r in rows)
    print("   src：", "、".join("%s %s" % (k, f"{v:,}") for k, v in by_src.most_common()))
    print("   原形词 %s 个 / 词形页 %s 个"
          % (f"{len({r[2] for r in rows}):,}", f"{len({r[1] for r in rows}):,}"))
    print("\n── 前 10 个错位示例（base → 现在指向 / 应指向）──")
    for _, _, base, wrong, _rid, right_word, src, _ in rows[:10]:
        print("   %-16s → %-16s / %-16s [%s]" % (base, wrong, right_word, src))

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0

    before = {}
    for r in rows:
        before[r[0]] = con.execute("SELECT * FROM inflection WHERE id=?", (r[0],)).fetchone()
    cols = [d[1] for d in con.execute("PRAGMA table_info(inflection)")]
    bi = cols.index("base_id")
    n_before = con.execute("SELECT COUNT(*) FROM inflection").fetchone()[0]
    con.close()

    updates = [(r[4], r[0]) for r in rows]        # (new base_id, inflection.id)
    with dbtool.session("fix-infl-base-case", expect={}, small=200) as s:
        s.executemany("UPDATE inflection SET base_id=? WHERE id=?", updates)

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok &= good
        print("   %s %-52s %8s  期望 %s"
              % ("✓" if good else "🔴", name, f"{got:,}", f"{want:,}"))

    print("\n═══ 写后核对 ═══")
    check("仍存在大小写错位的 base_id 行",
          con.execute("SELECT COUNT(*) FROM inflection i JOIN dict d ON d.id=i.base_id "
                      "JOIN dict x ON x.word=i.base "
                      "WHERE i.base<>d.word AND x.word_norm=d.word_norm").fetchone()[0], 0)
    check("inflection 总行数", con.execute("SELECT COUNT(*) FROM inflection").fetchone()[0],
          n_before)

    bad = 0
    for new_id, rid in updates:
        row = con.execute("SELECT * FROM inflection WHERE id=?", (rid,)).fetchone()
        if row is None or row[bi] != new_id:
            bad += 1
            continue
        old = before[rid]
        if row[:bi] + row[bi + 1:] != old[:bi] + old[bi + 1:]:
            bad += 1
    check("目标行 base_id 与其它列完全正确", bad, 0)

    def forms_of(word):
        wid = con.execute("SELECT id FROM dict WHERE word=?", (word,)).fetchone()
        if not wid:
            return []
        return [x[0] for x in con.execute(
            "SELECT DISTINCT d.word FROM inflection i JOIN dict d ON d.id=i.word_id "
            "WHERE i.base_id=?", (wid[0],))]

    dom, Dom = forms_of("dom"), forms_of("Dom")
    check("dom 不再带 Dom/Dona", len([x for x in dom if x in ("Dom", "Dona")]), 0)
    check("Dom 带 Dons/Dona", len([x for x in Dom if x in ("Dons", "Dona")]), 2)

    print("\n   dom  变化形式：", "、".join(sorted(dom)[:12]))
    print("   Dom  变化形式：", "、".join(sorted(Dom)[:12]))
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
