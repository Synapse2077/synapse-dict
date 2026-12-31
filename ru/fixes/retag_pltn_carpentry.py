#!/usr/bin/env python3
"""把源头 `плотн.`（木工）被 5b 模型压成 `〈专〉specialized` 的标签改回 `carpentry`。2026-12-31。

    python3 -u ru/fixes/retag_pltn_carpentry.py          # 干跑
    python3 -u ru/fixes/retag_pltn_carpentry.py --apply  # 写库（small undo）

只动 `sense_tag(src='zh-gloss-tag')` 里 `kind='topic' value='specialized'` 且其 source
`sense_src.text` 以 `плотн.` 开头的行；不动源头标签、不动正文。
"""
import argparse
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402


def plan(con):
    return con.execute("""
        SELECT t.id, t.sense_id, d.word, x.text
          FROM sense_tag t
          JOIN sense_src x ON x.sense_id = t.sense_id
          JOIN sense s ON s.id = t.sense_id
          JOIN dict d ON d.id = s.word_id
         WHERE t.kind = 'topic' AND t.value = 'specialized' AND t.src = 'zh-gloss-tag'
           AND x.text LIKE 'плотн.%'
         ORDER BY t.id
    """).fetchall()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = plan(con)
    clash = con.execute("""
        SELECT COUNT(*) FROM sense_tag t
         WHERE t.kind = 'topic' AND t.value = 'carpentry'
           AND t.sense_id IN (
             SELECT t2.sense_id FROM sense_tag t2 JOIN sense_src x ON x.sense_id=t2.sense_id
              WHERE t2.kind='topic' AND t2.value='specialized' AND t2.src='zh-gloss-tag'
                AND x.text LIKE 'плотн.%')
    """).fetchone()[0]
    con.close()
    print("■ 源 prefix `плотн.` 且当前 specialized 的标签：%d 行；同名 carpentry 冲突：%d" % (len(rows), clash))
    for rid, sid, w, txt in rows:
        print("   #%d  sense %d  %s" % (rid, sid, w))
    if not a.apply:
        print("(未加 --apply，不写库)")
        return 0
    if clash:
        raise SystemExit("有 %d 个 sense 已有 carpentry，先逐条裁决再改" % clash)
    ids = [(r[0],) for r in rows]
    with dbtool.session("ru-fix-pltn-carpentry", expect={"#sense_tag": 0},
                        invalidates=["sense"], small=len(ids) + 10) as s:
        s.executemany("UPDATE sense_tag SET value='carpentry' WHERE id=?", ids)
    print("■ 已改 %d 行：specialized → carpentry" % len(ids))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
