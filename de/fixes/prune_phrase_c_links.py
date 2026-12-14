#!/usr/bin/env python3
"""删掉 C 信号里连到**功能词**的行（2026-12-11，P1-de 的数据修正）。

═══ 缺陷 ═══
入表脚本第一版用「dict.pos 里任一部分是实词就连」的判断，于是：
`an = adj/adv/prep`、`in = adj/contr/prep` 这类**有实词同形**的功能词被连上了，
页面上会出现 `an` 页挂着 80 条短语、`nicht` 141 条、`ist` 154 条 —— 是噪声。

═══ 判据 ═══
`ingest_phrase_table.is_function_word()`（只许一份）：
· 词在德语功能词表（冠词/代词/介词/连词/否定/助动词）里 → 功能词；
· 否则 dict.pos 的**所有**部分都落在功能词类 → 功能词；
· `Tag = intj/n` 这类有真名词义的**保留**（不在词表、且有实词词性）。

实测（2026-12-11）：C 行 13,041 → 需删 **2,520**，保留 10,521。每条 C 行恰好一条中文。

用法（在 de/ 目录下）：
    python3 -u fixes/prune_phrase_c_links.py            # 干跑
    python3 -u fixes/prune_phrase_c_links.py --apply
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
from ingest_phrase_table import is_function_word   # noqa: E402

f = lambda n: format(n, ",")
EXPECT = 2_520   # 独立期望：2026-12-11 全库实测


def find(con):
    rows = con.execute("""SELECT c.id, d.word, d.pos, c.text FROM phrase c
        JOIN dict d ON d.id=c.word_id WHERE c.src='dict:phrase-entry'""").fetchall()
    return [r for r in rows if is_function_word(r[1], r[2])]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    bad = find(con)
    n_c = con.execute("SELECT COUNT(*) FROM phrase WHERE src='dict:phrase-entry'").fetchone()[0]
    n_g = con.execute("SELECT COUNT(*) FROM phrase_gloss WHERE src='dict:phrase-entry'").fetchone()[0]
    print("■ C 行 %s ／ C 中文 %s ／ 需删 %s（独立期望 %s）"
          % (f(n_c), f(n_g), f(len(bad)), f(EXPECT)))
    from collections import Counter
    print("   按词：", Counter(r[1] for r in bad).most_common(12))
    print("   样本：", bad[:6])
    if len(bad) != EXPECT:
        print("🔴 实测与独立期望不符 —— 数据变了，先重新量。", file=sys.stderr)
        con.close()
        return 1
    # 每条被删的 C 行都应该有且只有一条中文
    ids = [r[0] for r in bad]
    q = ",".join("?" * len(ids))
    need_g = con.execute("SELECT COUNT(*) FROM phrase_gloss WHERE phrase_id IN (%s)" % q,
                         ids).fetchone()[0]
    print("   这些行当前的中文条数：%s（应等于 %s）" % (f(need_g), f(len(ids))))
    con.close()
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    if need_g != len(ids):
        print("🔴 中文条数与行数对不上，先查清楚。", file=sys.stderr)
        return 1

    ids_sql = ",".join(str(i) for i in ids)
    with dbtool.session("de-phrase-prune-c-func",
                        expect={"#phrase": -len(ids), "#phrase_gloss": -len(ids)},
                        small=len(ids) * 2 + 10) as s:
        s.execute("DELETE FROM phrase_gloss WHERE phrase_id IN (%s)" % ids_sql)
        s.execute("DELETE FROM phrase WHERE id IN (%s)" % ids_sql)

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    left = find(con)
    print("\n═══ 写后核对 ═══")
    ok = True
    for name, got, want in [
        ("仍连到功能词的 C 行", len(left), 0),
        ("C 行", con.execute("SELECT COUNT(*) FROM phrase WHERE src='dict:phrase-entry'").fetchone()[0],
         n_c - len(ids)),
        ("C 中文", con.execute("SELECT COUNT(*) FROM phrase_gloss WHERE src='dict:phrase-entry'").fetchone()[0],
         n_g - len(ids)),
    ]:
        good = got == want
        ok &= good
        print("   %s %-30s %10s  期望 %s" % ("✓" if good else "🔴", name, f(got), f(want)))
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
