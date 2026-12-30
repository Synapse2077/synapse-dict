#!/usr/bin/env python3
"""zh-edition 的「越南语 + 全角空格 + 中文」双语例句被当成整句（G261，2026-12-30）。

═══ 缺陷 ═══
zh-edition-trad / -simp 的 172 条例句 text 是 `越南语　中文`（全角空格分隔的双语对），
例如 `bay` 的 `máy bay　飞机`：
  · 以前 `EDITION_GLOSS_SEP` 没登记 zh-edition ⇒ `text_pub` 仍是整格；
  · 6e 翻译按整格买了一次 ⇒ 模型给出 `飞机　飞机`，页面出现三个「飞机」。
修法（与 W16 同一条路，判据只住在 `stage6_sources.split_edition_gloss`）：
  · `stage6_sources` 给 zh-edition 两片登记全角空格分隔符 + 结构判据；
  · `example.text_pub` ← 切出的越文半边（`máy bay`）；
  · `example_gloss`（zh，原模型译文）← 源头自带的中文半边（`飞机`），`src` 改成
    该版名、`text` 改成半边原文；`text_pub` 由 `zh_pub.py --apply` 统一转简体。
  · `text` 一个字节不动（证据层，外锚闸逐字比）。

跑：
    python3 -u vi/fixes/fix_zh_edition_examples.py            # 干跑
    python3 -u vi/fixes/fix_zh_edition_examples.py --apply
    python3 -u vi/pipeline/zh_pub.py --apply                  # 重算 zh 出版正文
"""
import argparse
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import dbtool          # noqa: E402
import paths           # noqa: E402
import stage6_sources as S6  # noqa: E402


def plan(con):
    syl = S6.vi_syllables(con)
    rows = con.execute(
        "SELECT x.id, x.src, d.word, x.text, x.text_pub, "
        "       g.id, g.text, g.src "
        "  FROM example x JOIN dict d ON d.id=x.word_id "
        "  JOIN example_gloss g ON g.example_id=x.id AND g.lang='zh' "
        " WHERE x.src LIKE 'zh-edition%' "
        "   AND (x.text LIKE '%'||char(12288)||'%' OR x.text_pub LIKE '%'||char(12288)||'%') "
        " ORDER BY x.id").fetchall()
    out, bad = [], []
    for eid, src, w, text, pub, gid, gtxt, gsrc in rows:
        head, tail, lang = S6.split_edition_gloss(text, w, src, syl)
        if tail is None or lang != "zh":
            bad.append((eid, w, text[:60]))
            continue
        out.append(dict(eid=eid, src=src, word=w, head=head, tail=tail,
                        gid=gid, gtext=gtxt, gsrc=gsrc, pub=pub))
    return out, bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows, bad = plan(con)
    con.close()
    print("■ 要修 %d 条（切不开 %d）" % (len(rows), len(bad)))
    if bad:
        for x in bad[:10]:
            print("   🔴", x)
        return 1
    for r in rows[:8]:
        print("   %-12s %r → text_pub=%r / zh=%r（原 %r src=%s）"
              % (r["word"], r["pub"][:34], r["head"][:34], r["tail"][:28],
                 r["gtext"][:28], r["gsrc"]))
    print("   原 model 译文 %d 条会被源头半边替换"
          % sum(1 for r in rows if (r["gsrc"] or "").startswith("model")))
    if not a.apply:
        print("\n(干跑。加 --apply 才写库)")
        return 0
    with dbtool.session(
            "vi-fix-zh-edition-examples",
            expect={"__rows__": 0}, small=len(rows) * 2 + 20,
            rerun=[], invalidates=[]) as s:
        s.executemany("UPDATE example SET text_pub=? WHERE id=?",
                      [(r["head"], r["eid"]) for r in rows])
        s.executemany(
            "UPDATE example_gloss SET text=?, src=? WHERE id=? AND lang='zh'",
            [(r["tail"], r["src"], r["gid"]) for r in rows])
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    left = con.execute(
        "SELECT COUNT(*) FROM example x JOIN dict d ON d.id=x.word_id "
        "WHERE x.src LIKE 'zh-edition%' AND x.text LIKE '%'||char(12288)||'%' "
        "AND x.text_pub LIKE '%'||char(12288)||'%'").fetchone()[0]
    con.close()
    print("✓ 写后回核：text_pub 仍含全角空格 %d（期望 0）" % left)
    return 0 if left == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
