#!/usr/bin/env python3
"""9 条「不是意大利语例句」的行：`hidden=1`，不翻译。2026-12-04。

═══ 怎么发现的 ═══
it 美化收尾时清点「例句没有中文」的 9 条，本来准备翻译；逐条读原文发现
**没有一条是意大利语例句**：

    标签        `(di clima)` / `(derogatory)` / `(now more common)` / `(di clima)`
    书目        `Beni. Ori. 3. 6. 26. Dizionario della lingua italiana, Volum…`
    人名说明    `Grazia Deledda (1871–1936), Italian writer`
                `Giuseppe De Nittis, Italian painter`
    外语引文    `andere aber […] subjectiv für die Befugniß erweiternd […]`（德语）
                `فاإِسْكِرَطَ إِمِزِيدِمَ …`（阿拉伯语）
    短信碎片    `nn so cm`

翻成中文等于把标签/书目/外语引文冒充成例句（`[[aim-for-perfect-not-cheap]]`：
错比缺更伤权威）。`ingest_examples.is_not_an_example` 的判据抓不到这几族
—— 它们是**用法注记**与**引文**，形状各异，写不成一条通用正则。

═══ 为什么是 hidden 不是 DELETE ═══
`example` 有 `hidden` 列（`drop_non_examples.py` 那 59 条是删的，因为当时还没有
译文、也不考虑重放）。藏行的好处：
  · 可逆（`UPDATE example SET hidden=0` 就回来）；
  · 重放 `ingest_examples.py` 的 `INSERT OR IGNORE` **不会覆盖 hidden**
    （`[[replay-scripts-undo-fixes]]` 记的正是重放把修复撤销）。
前端 `exampleQuery` 已经 `WHERE COALESCE(e.hidden,0)=0`。

用法（在 it/ 目录下）：
    python3 fixes/hide_non_examples_residue.py            # 干跑
    python3 fixes/hide_non_examples_residue.py --apply
    python3 fixes/hide_non_examples_residue.py --verify
"""
import argparse
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import dbtool   # noqa: E402
import paths    # noqa: E402

f = lambda n: format(n, ",")

# id → (所属词, 原文前缀, 为什么不是例句)。原文前缀是**运行时断言**：
# 表变了（id 复用/文本改动）就报错，不许默默藏错行。
HIDE_NONEXAMPLES = {
    38955: ("cm", "nn so cm", "短信碎片"),
    41887: ("in persona", "Beni. Ori. 3. 6. 26.", "书目引用"),
    44577: ("coatto", "(now more common)", "英文用法注记"),
    45684: ("Deledda", "Grazia Deledda (1871–1936)", "人名说明"),
    46084: ("De Nittis", "Giuseppe De Nittis", "人名说明"),
    46469: ("lavoretto sporco", "(derogatory)", "语域标签"),
    48676: ("il giorno del mai", "andere aber", "德语引文"),
    48782: ("mezzedima", "فاإِسْكِرَطَ", "阿拉伯语引文"),
    63726: ("imbronciato", "(di clima)", "用法注记"),
}


def scan(con):
    out = []
    for eid, (word, prefix, why) in HIDE_NONEXAMPLES.items():
        row = con.execute(
            "SELECT e.word, e.text, COALESCE(e.hidden,0) FROM example e WHERE e.id=?",
            (eid,)).fetchone()
        if not row:
            raise SystemExit("🔴 example id=%d 不存在 —— 数据变了，先重新核对" % eid)
        w, t, hidden = row
        if w != word or not (t or "").startswith(prefix):
            raise SystemExit("🔴 example id=%d 的内容对不上：%r / %r" % (eid, w, t))
        if not hidden:
            out.append((eid, word, t, why))
    return out


def gate(con):
    visible = [eid for eid in HIDE_NONEXAMPLES
               if not con.execute("SELECT COALESCE(hidden,0) FROM example WHERE id=?",
                                  (eid,)).fetchone()[0]]
    print("■ 这 9 条里仍可见的：%d" % len(visible))
    return not visible


def main():
    ap = argparse.ArgumentParser()
    for x in ("apply", "verify"):
        ap.add_argument("--" + x, action="store_true")
    a = ap.parse_args()
    ro = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    if a.verify:
        ok = gate(ro)
        ro.close()
        return 0 if ok else 1
    rows = scan(ro)
    ro.close()
    print("■ 要藏 %s 条" % f(len(rows)))
    for eid, w, t, why in rows:
        print("     %-16s %-46s [%s]" % (w[:16], t[:46], why))
    if not a.apply or not rows:
        print("\n(未加 --apply，不写库)" if not a.apply else "")
        return 0
    with dbtool.session("hide-nonexamples-residue",
                        expect={"__rows__": 0}, small=len(rows) + 5) as s:
        s.execute("UPDATE example SET hidden=1 WHERE id IN (%s)"
                  % ",".join(str(r[0]) for r in rows))
        s.written = len(rows)
    print("\n■ 已藏 %s 条" % f(len(rows)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
