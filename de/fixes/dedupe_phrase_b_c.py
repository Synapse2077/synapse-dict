#!/usr/bin/env python3
"""合并 B/C 同键重复行（2026-12-11，P1-de 的数据修正）。

═══ 缺陷 ═══
`ingest_phrase_table.py` 的 C 去重只查了**写库前**的 `existing`，
没把同一次运行里刚算出的 B 行算进去 ⇒ 同一 `(word_id, kind, text_norm)`
既有 B 行（kaikki，无中文）又有 C 行（短语词条，有中文），页面会印两遍。
实测 **2,132 对**。

═══ 修法 ═══
保留 B 行（出处 + sense_id），把 C 行的中文挪到 B 行，删 C 行与其 gloss。
gloss 总量不变（一进一出）。

用法（在 de/ 目录下）：
    python3 -u fixes/dedupe_phrase_b_c.py            # 干跑
    python3 -u fixes/dedupe_phrase_b_c.py --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "pipeline"))

import dbtool   # noqa: E402
import paths    # noqa: E402

f = lambda n: format(n, ",")
EXPECT = 2_132   # 2026-12-11 全库实测

FIND = """
SELECT c.id AS cid, b.id AS bid
  FROM phrase c
  JOIN phrase b
    ON b.word_id = c.word_id AND b.kind = c.kind AND b.text_norm = c.text_norm
   AND b.src LIKE 'kaikki:%'
 WHERE c.src = 'dict:phrase-entry'
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    pairs = con.execute(FIND).fetchall()
    n_c = con.execute("SELECT COUNT(*) FROM phrase WHERE src='dict:phrase-entry'").fetchone()[0]
    n_g = con.execute("SELECT COUNT(*) FROM phrase_gloss").fetchone()[0]
    print("■ B/C 同键重复 %s 对（独立期望 %s）；C 行 %s" % (f(len(pairs)), f(EXPECT), f(n_c)))
    for cid, bid in pairs[:6]:
        row = con.execute("""SELECT d.word, c.kind, c.text,
                   (SELECT text FROM phrase_gloss WHERE phrase_id=? AND lang='zh')
              FROM phrase c JOIN dict d ON d.id=c.word_id WHERE c.id=?""", (cid, cid)).fetchone()
        print("   %-14s %-10s %-38s %s" % (row[0], row[1], row[2][:38], (row[3] or "")[:20]))
    if len(pairs) != EXPECT:
        print("🔴 实测与独立期望不符 —— 数据变了，先重新量。", file=sys.stderr)
        con.close()
        return 1
    # 每对 B 行当前都不该有中文（否则挪过去会撞 PK）
    bids = [b for _, b in pairs]
    q = ",".join("?" * len(bids))
    withzh = con.execute("SELECT COUNT(*) FROM phrase_gloss WHERE phrase_id IN (%s) AND lang='zh'" % q,
                         bids).fetchone()[0]
    print("   这些 B 行已有中文的：%s（应为 0）" % f(withzh))
    con.close()
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    if withzh != 0:
        print("🔴 B 行已有中文 —— 直接删 C 行会丢中文，先查清楚。", file=sys.stderr)
        return 1

    with dbtool.session("de-phrase-dedupe-bc",
                        expect={"#phrase": -len(pairs), "#phrase_gloss": 0},
                        small=len(pairs) * 3 + 10) as s:
        for cid, bid in pairs:
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "SELECT ?, lang, text, src FROM phrase_gloss "
                      "WHERE phrase_id=? AND lang='zh'", (bid, cid))
            s.execute("DELETE FROM phrase_gloss WHERE phrase_id=?", (cid,))
            s.execute("DELETE FROM phrase WHERE id=?", (cid,))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    left = con.execute(FIND).fetchall()
    print("\n═══ 写后核对 ═══")
    checks = [
        ("B/C 同键重复", len(left), 0),
        ("C 行", con.execute("SELECT COUNT(*) FROM phrase WHERE src='dict:phrase-entry'").fetchone()[0],
         n_c - len(pairs)),
        ("gloss 总量", con.execute("SELECT COUNT(*) FROM phrase_gloss").fetchone()[0], n_g),
        ("有中文的 B 行", con.execute(
            "SELECT COUNT(*) FROM phrase c WHERE c.src LIKE 'kaikki:%' AND EXISTS("
            "SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')"
        ).fetchone()[0], len(pairs)),
    ]
    ok = True
    for name, got, want in checks:
        good = got == want
        ok &= good
        print("   %s %-24s %10s  期望 %s" % ("✓" if good else "🔴", name, f(got), f(want)))
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
