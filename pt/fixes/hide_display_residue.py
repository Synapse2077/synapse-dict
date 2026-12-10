#!/usr/bin/env python3
"""隐藏 pt 展示层残渣（关系目标 1 条 + 非例句 42 条）。2026-12-10。

═══ 判据（独立声明，全库实测）═══
A. 关系目标：源头 wikitext 解析残渣（含 `{{` / `[[` / `}}` / `]]`）——
   全库只有 1 条：`videira` 的 synonym `vide[synecdoche]]>`。
   不猜正确目标（源头本身坏了），直接 `hidden=1`。
B. 例句：读者可见（`hidden=0`）、没有中文译文，且满足「明显不是例句」之一：
   · 长度 ≤ 3；· 不含任何字母（`?`、`"`、`a`）；· 纯出处（4 位年份开头 / 含 página / 含 Editora）。
   全库 42 条。

数据一个字不删：只把 `hidden` 置 1（可逆，撤销文件会保存前像）。

用法（pt/ 目录）：
    python3 fixes/hide_display_residue.py            # 干跑
    python3 fixes/hide_display_residue.py --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import dbtool   # noqa: E402
import paths    # noqa: E402

EXPECT_REL = 1
EXPECT_EX = 42

REL_SQL = """
SELECT r.id, d.word, r.kind, r.target, r.src_ref
  FROM sense_relation r JOIN dict d ON d.id = r.word_id
 WHERE r.kind <> 'alt_of' AND COALESCE(r.hidden, 0) = 0
   AND (instr(r.target, '{{') > 0 OR instr(r.target, '[[') > 0
     OR instr(r.target, '}}') > 0 OR instr(r.target, ']]') > 0)
 ORDER BY r.id
"""

EX_SQL = """
SELECT e.id, e.word, length(e.text), substr(e.text, 1, 70)
  FROM example e
 WHERE COALESCE(e.hidden, 0) = 0
   AND NOT EXISTS (SELECT 1 FROM example_gloss g
                    WHERE g.example_id = e.id AND g.lang = 'zh')
   AND (length(e.text) <= 3
        OR e.text NOT GLOB '*[A-Za-zÀ-ÿ]*'
        OR e.text GLOB '[0-9][0-9][0-9][0-9],*'
        OR e.text GLOB '*página*'
        OR e.text GLOB '*Editora*')
 ORDER BY e.id
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rel = con.execute(REL_SQL).fetchall()
    ex = con.execute(EX_SQL).fetchall()
    print("■ 关系残渣：%s 条（独立期望 %s）" % (f"{len(rel):,}", f"{EXPECT_REL:,}"))
    for r in rel:
        print("   %-12s %-9s %s" % (r[1], r[2], r[3]))
    print("■ 非例句：%s 条（独立期望 %s）" % (f"{len(ex):,}", f"{EXPECT_EX:,}"))
    for r in ex[:12]:
        print("   %-16s len=%-3s %s" % (r[1], r[2], r[3].replace("\n", " ")))
    if len(rel) != EXPECT_REL or len(ex) != EXPECT_EX:
        print("🔴 实测与独立期望不符 —— 数据变了，先重新量再改。", file=sys.stderr)
        return 1
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0

    # 前像：除 hidden 外的列都要逐字节不变
    def preimage(table, ids):
        out = {}
        cols = [d[1] for d in con.execute("PRAGMA table_info(%s)" % table)]
        hi = cols.index("hidden")
        for rid in ids:
            out[rid] = (con.execute("SELECT * FROM %s WHERE id=?" % table, (rid,)).fetchone(), hi)
        return out

    rel_before = preimage("sense_relation", [r[0] for r in rel])
    ex_before = preimage("example", [r[0] for r in ex])
    n_rel = con.execute("SELECT COUNT(*) FROM sense_relation").fetchone()[0]
    n_ex = con.execute("SELECT COUNT(*) FROM example").fetchone()[0]
    con.close()

    with dbtool.session("hide-display-residue", expect={}, small=100) as s:
        s.executemany("UPDATE sense_relation SET hidden=1 WHERE id=?",
                      [(r[0],) for r in rel])
        s.executemany("UPDATE example SET hidden=1 WHERE id=?",
                      [(r[0],) for r in ex])

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok &= good
        print("   %s %-52s %8s  期望 %s"
              % ("✓" if good else "🔴", name, f"{got:,}", f"{want:,}"))

    print("\n═══ 写后核对 ═══")
    check("仍可见的关系残渣", len(con.execute(REL_SQL).fetchall()), 0)
    check("仍可见的非例句", len(con.execute(EX_SQL).fetchall()), 0)
    check("sense_relation 总行数", con.execute("SELECT COUNT(*) FROM sense_relation").fetchone()[0], n_rel)
    check("example 总行数", con.execute("SELECT COUNT(*) FROM example").fetchone()[0], n_ex)
    check("已隐藏关系残渣", con.execute(
        "SELECT COUNT(*) FROM sense_relation WHERE id IN (%s) AND hidden=1"
        % ",".join(str(r[0]) for r in rel)).fetchone()[0], EXPECT_REL)
    check("已隐藏非例句", con.execute(
        "SELECT COUNT(*) FROM example WHERE id IN (%s) AND hidden=1"
        % ",".join(str(r[0]) for r in ex)).fetchone()[0], EXPECT_EX)

    bad = 0
    for table, before, ids in (("sense_relation", rel_before, rel), ("example", ex_before, ex)):
        for rid, (old, hi) in before.items():
            row = con.execute("SELECT * FROM %s WHERE id=?" % table, (rid,)).fetchone()
            if row is None or row[:hi] + row[hi + 1:] != old[:hi] + old[hi + 1:]:
                bad += 1
    check("目标行除 hidden 外完全不变", bad, 0)
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
