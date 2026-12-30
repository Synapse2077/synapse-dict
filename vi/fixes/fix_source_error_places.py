#!/usr/bin/env python3
"""源头现实地名不存在：只隐藏出版层，原文/证据层一字不动。2026-12-29（G260）。

用户看 `Tân Thành` 的三条「中国区」义项问到现实是否存在：呼和浩特市新城区／
西安市新城区真实存在；第三条「thành phố Tân Châu, tỉnh Sơn Đông（新洲市，山东省）」
现实中不存在（山东只有新泰市且无新城区建制，新洲区在湖北武汉）——源头写错。
处理：`hidden=1, hidden_why=source-error-place`（可逆、不删 `sense_gloss`/`sense_src`）。
⚠️ 不猜「本来想写哪个城市」替它改 `text_pub`：两条都对不上 `Tân Thành（新城）`。
跑：python3 -u vi/fixes/fix_source_error_places.py [--apply]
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
from criteria import SOURCE_ERROR_WHY   # noqa: E402

# (sense_id, 词, 期望 vi 文本片段, 原因)
ROWS = [
    (58756, "Tân Thành", "thành phố Tân Châu, tỉnh Sơn Đông",
     "山东省无「新洲市」；新洲区在湖北武汉，山东有县级市新泰市（无新城区建制）"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    todo = []
    for sid, word, frag, why in ROWS:
        r = con.execute(
            "SELECT s.hidden, s.hidden_why, d.word, g.text FROM sense s "
            "JOIN dict d ON d.id=s.word_id JOIN sense_gloss g ON g.sense_id=s.id "
            "AND g.lang='vi' WHERE s.id=?", (sid,)).fetchone()
        if not r:
            raise SystemExit("🔴 sense %d 不存在" % sid)
        hid, hw, w, txt = r
        if w != word or frag not in (txt or ""):
            raise SystemExit("🔴 sense %d 原文对不上：word=%s text=%r" % (sid, w, (txt or "")[:80]))
        if hid == 1 and hw == SOURCE_ERROR_WHY:
            continue
        todo.append((sid, why))
    con.close()
    print("■ 要隐藏 %d 条：" % len(todo), todo)
    if not a.apply or not todo:
        print("（干跑；加 --apply 才写库）" if not a.apply else "（无改动）")
        return 0
    with dbtool.session("vi-hide-source-error-place",
                        expect={"__rows__": 0}, small=len(todo) + 5,
                        rerun=[], invalidates=[]) as s:
        s.executemany("UPDATE sense SET hidden=1, hidden_why=? WHERE id=?",
                      [(SOURCE_ERROR_WHY, sid) for sid, _ in todo])
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    left = sum(1 for sid, _w, _f, _why in ROWS
               if con.execute("SELECT 1 FROM sense WHERE id=? AND hidden=1 AND hidden_why=?",
                              (sid, SOURCE_ERROR_WHY)).fetchone() is None)
    con.close()
    print("✓ 写后回核：仍未隐藏 %d（期望 0）" % left)
    return 0 if left == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
