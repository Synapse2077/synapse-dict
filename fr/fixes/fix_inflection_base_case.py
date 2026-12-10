#!/usr/bin/env python3
"""修 `inflection.base_id` 的大小写折叠错位。2026-12-10。

═══ 现象 ═══
`blanc` 页的「变化形式」里出现了 `Blancs` / `Blanches`：

    blanc  (id 3095, adj/n, 白色)
    Blanc  (id 385470, n/name, 白人 / 布朗)

`Blancs` / `Blanches` 是 `Blanc` 的形式，但 `inflection.base` 写着 `Blanc`、
`base_id` 却指向 3095（小写 `blanc`）。建库时解析 `base_id` 用了**大小写折叠后**
的词形（`word_norm`），把大写专名的变位挂到了小写词条下。

═══ 判据（不是猜）═══
只改同时满足三条的行：
  ① `i.base <> d.word`（`d` 是 base_id 指向的词，大小写不同）；
  ② 库里存在**精确大小写**的 `x.word = i.base`；
  ③ `x.word_norm = d.word_norm`（同一个折叠词形，排除重音/拼写不同的情况）。
全库实测 **1,662 行 / 1,036 个原形词 / 1,661 个词形页**，全部 `en-edition`。
`fr-edition` 的同类行本来就指向精确大小写词条，不在计划里。

修法：把 `base_id` 改成 `x.id`（精确大小写词条的 id）；其它列一个字节不动。
这是**平级改指**：`inflection` 行数不变、`base` 文本不变。

用法（在 fr/ 目录下）：
    python3 fixes/fix_inflection_base_case.py           # 干跑，列出计划与规模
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

# 🔴 独立声明的期望（不是从现状推的）：2026-12-10 全库实测。
#    数据再变（新收词/重跑 inflection）时这里会红，逼人重新量，而不是静默扩大/缩小。
EXPECTED = 1662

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


def plan(con):
    return con.execute(PLAN_SQL).fetchall()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = plan(con)
    print("■ 计划：%s 行（独立期望 %s）" % (f"{len(rows):,}", f"{EXPECTED:,}"))
    if len(rows) != EXPECTED:
        print("🔴 实测与独立期望不符 —— 数据变了，先重新量再改。", file=sys.stderr)
        return 1

    by_src = Counter(r[6] for r in rows)
    by_pair = Counter((r[2], r[4], r[5]) for r in rows)
    print("   src：", "、".join("%s %s" % (k, f"{v:,}") for k, v in by_src.most_common()))
    print("   原形词 %s 个 / 词形页 %s 个"
          % (f"{len({r[2] for r in rows}):,}", f"{len({r[1] for r in rows}):,}"))
    print("\n── 前 12 个错位示例（base → 现在指向 / 应指向）──")
    for _, _, base, wrong, right_id, right_word, src, _ in rows[:12]:
        same = "" if base == right_word else "（⚠️ base 与目标词形不同）"
        print("   %-24s → %-24s / %-24s %s [%s]" % (base, wrong, right_word, same, src))

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0

    # 写前完整前像：除 base_id 外的每一列都要在写后逐字节相同
    before = {}
    for r in rows:
        rid = r[0]
        before[rid] = con.execute("SELECT * FROM inflection WHERE id=?", (rid,)).fetchone()
    cols = [d[1] for d in con.execute("PRAGMA table_info(inflection)")]
    bi = cols.index("base_id")
    n_before = con.execute("SELECT COUNT(*) FROM inflection").fetchone()[0]
    con.close()

    updates = [(r[4], r[0]) for r in rows]
    with dbtool.session("fix-infl-base-case", expect={}, small=2000) as s:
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
    check("改动行数", len(updates), EXPECTED)

    changed = 0
    bad_rows = 0
    for new_id, rid in updates:
        row = con.execute("SELECT * FROM inflection WHERE id=?", (rid,)).fetchone()
        if row is None:
            bad_rows += 1
            continue
        if row[bi] != new_id:
            bad_rows += 1
        # 除 base_id 外所有列必须与写前完全相同
        old = before[rid]
        if row[:bi] + row[bi + 1:] != old[:bi] + old[bi + 1:]:
            bad_rows += 1
        changed += 1
    check("目标行 base_id 与其它列完全正确", bad_rows, 0)

    # 读者口径：三个页面各自的变化形式
    def forms_of(word):
        wid = con.execute("SELECT id FROM dict WHERE word=?", (word,)).fetchone()
        if not wid:
            return None
        return [x[0] for x in con.execute(
            "SELECT DISTINCT d.word FROM inflection i JOIN dict d ON d.id=i.word_id "
            "WHERE i.base_id=?", (wid[0],))]

    blanc = forms_of("blanc") or []
    blanc_cap = forms_of("Blanc") or []
    blanche_cap = forms_of("Blanche") or []
    check("blanc 不再带 Blancs/Blanches",
          len([x for x in blanc if x in ("Blancs", "Blanches")]), 0)
    check("Blanc 带 Blancs", 1 if "Blancs" in blanc_cap else 0, 1)
    check("Blanche 带 Blanches", 1 if "Blanches" in blanche_cap else 0, 1)

    print("\n   blanc      变化形式：", "、".join(sorted(blanc)[:12]))
    print("   Blanc      变化形式：", "、".join(sorted(blanc_cap)[:12]))
    print("   Blanche    变化形式：", "、".join(sorted(blanche_cap)[:12]))
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
