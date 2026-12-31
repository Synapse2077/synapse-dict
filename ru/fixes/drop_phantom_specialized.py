#!/usr/bin/env python3
"""清掉 5b/5c 模型在源头没有缩写时自己加的 `〈专〉`（`topic/specialized`）标签。2026-12-31。

审计 503 条「无开头缩写」的 specialized：
  · 442 条来自 zh-edition-simp 源文本本身带 `〈专〉`/`〈…专…〉`（源头的真标签，保留）；
  · 1 条 ru-edition 源文本句中确有 `спец.`（保留）；
  · 58 条 ru-edition + 3 条 fr-edition 的模型译文没有源头依据（60 条，删除）。

    python3 -u ru/fixes/drop_phantom_specialized.py          # 干跑
    python3 -u ru/fixes/drop_phantom_specialized.py --apply  # 写库（small undo）
"""
import argparse
import collections
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402

TOK = re.compile(r'^(?:[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\-]*\.)'
                 r'(?:\s*,?\s*[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\-]*\.)*')
SPEC = re.compile(r'(^|[\s,(])спец\.')


def plan(con):
    rows = con.execute("""
        SELECT t.id, t.sense_id, d.word, x.text, x.src
          FROM sense_tag t
          JOIN sense_src x ON x.sense_id = t.sense_id
          JOIN sense s ON s.id = t.sense_id
          JOIN dict d ON d.id = s.word_id
         WHERE t.kind = 'topic' AND t.value = 'specialized' AND t.src = 'zh-gloss-tag'
         ORDER BY t.id
    """).fetchall()
    out = []
    for rid, sid, w, txt, src in rows:
        t = txt or ''
        if src.startswith('zh-edition'):
            continue                      # 源头中文版文本自带〈专〉，是真标签
        if SPEC.search(t[:120]) or TOK.match(t.lstrip(' (')):
            continue                      # 源头有开头缩写
        if 'спец.' in t:
            continue                      # 句中确有 спец.（如 мелкий）
        out.append((rid, sid, w, src, t))
    return rows, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows, todo = plan(con)
    other = collections.Counter()
    for rid, sid, w, src, t in todo[:20]:
        pass
    print("■ specialized 共 %d → 待删模型无依据 %d（按源 %s）"
          % (len(rows), len(todo), dict(collections.Counter(r[3] for r in todo))))
    for rid, sid, w, src, t in todo[:20]:
        print("   #%d %s [%s] %s" % (rid, w, src, t[:50]))
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    ids = [(r[0],) for r in todo]
    with dbtool.session("ru-drop-phantom-specialized",
                        expect={"#sense_tag": -len(ids)}, invalidates=["sense"],
                        small=len(ids) + 10) as s:
        s.executemany("DELETE FROM sense_tag WHERE id=?", ids)
    print("■ 已删 %d 行" % len(ids))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
