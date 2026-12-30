#!/usr/bin/env python3
"""修正例句 391 的中文误译：`bay 3 triệu` → `损失了三百万盾`（G262，2026-12-30）。

原模型译文 `飞了三百万` 把 `bay` 按「飞」硬译；这条义项是 en-edition 的 `to lose`（失去），
源头英文译文写的是 `lose 3 million dong`（钱「飞走」= 损失）。
- DB：`example_gloss` zh（id=14810）的 `text` / `text_pub` 一起改；
- 答案文件 `data/work/vi/example_zh/all.jsonl` 的 id=391 同步改（否则 `--redo` 会把旧译文写回）。
"""
import argparse
import json
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import dbtool   # noqa: E402
import paths    # noqa: E402

OLD = "飞了三百万"
NEW = "损失了三百万盾"
ANS = paths.WORK / "example_zh" / "all.jsonl"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    row = con.execute(
        "SELECT g.id, g.text, g.text_pub, g.src, x.text, d.word "
        "  FROM example_gloss g JOIN example x ON x.id=g.example_id "
        "  JOIN dict d ON d.id=x.word_id "
        " WHERE x.id=391 AND g.lang='zh'").fetchone()
    con.close()
    if not row:
        raise SystemExit("🔴 找不到 example 391 的 zh 例句译文")
    gid, gtxt, gpub, gsrc, xt, w = row
    if gtxt != OLD and gtxt != NEW:
        raise SystemExit("🔴 库里原文对不上：%r" % (gtxt,))
    print("■ example 391 %r zh=%r（src=%s）→ %r" % (xt, gtxt, gsrc, NEW))
    lines = ANS.read_text(encoding="utf-8").splitlines()
    hit = [i for i, l in enumerate(lines) if '"id": 391' in l]
    print("■ 答案文件 %s：命中 %d 行" % (ANS.name, len(hit)))
    for i in hit:
        print("   ", lines[i])
    if not a.apply:
        print("(干跑。加 --apply 才写库)")
        return 0
    with dbtool.session("vi-fix-example-zh-391", expect={"__rows__": 0},
                        small=8, rerun=[], invalidates=[]) as s:
        s.execute("UPDATE example_gloss SET text=?, text_pub=? WHERE id=?",
                  (NEW, NEW, gid))
    # 同步答案文件（按 id 定位那一行，只改 zh）
    out = []
    for l in lines:
        if '"id": 391' in l:
            o = json.loads(l)
            if o.get("id") == 391:
                o["zh"] = NEW
                l = json.dumps(o, ensure_ascii=False)
        out.append(l)
    ANS.write_text("\n".join(out) + "\n", encoding="utf-8")
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    got = con.execute("SELECT text, text_pub FROM example_gloss WHERE id=?", (gid,)).fetchone()
    con.close()
    print("✓ 写后回核：%r" % (got,))
    return 0 if got == (NEW, NEW) else 1


if __name__ == "__main__":
    sys.exit(main())
