#!/usr/bin/env python3
"""删掉源头没有缩写依据的模型自推 `zh-gloss-tag` 标签（1,041 行）。2026-12-31。

规则：`src='zh-gloss-tag'` 且 sense_src 是 ru-edition、源头释义开头**没有**缩写
（`разг.` 这种），前 120 字符里也没有 `abbr.` 形式 → 这个标签是 5b/5c 模型从内容猜的，
不是源头标记。按「错比缺更伤权威」删掉，保留证据 TSV 到
`data/work/ru/ungrounded_zh_tags_dropped.tsv`。

    python3 -u ru/fixes/drop_ungrounded_zh_tags.py
    python3 -u ru/fixes/drop_ungrounded_zh_tags.py --apply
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

F = lambda n: format(n, ",")                                    # noqa: E731
TSV = paths.WORK / "ungrounded_zh_tags_dropped.tsv"
TOK = re.compile(r'^(?:[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\-]*\.)'
                 r'(?:\s*,?\s*[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\-]*\.)*')
ABBR = re.compile(r'(^|[\s,(])[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\-]*\.')


def plan(con):
    rows = con.execute("""
        SELECT t.id, t.sense_id, t.kind, t.value, d.word, x.text
          FROM sense_tag t JOIN sense_src x ON x.sense_id = t.sense_id
          JOIN sense s ON s.id = t.sense_id JOIN dict d ON d.id = s.word_id
         WHERE t.src = 'zh-gloss-tag' AND x.src = 'ru-edition'
         ORDER BY t.id""").fetchall()
    return [r for r in rows
            if not TOK.match((r[5] or '').lstrip(' ('))
            and not ABBR.search((r[5] or '')[:120])]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = plan(con)
    con.close()
    dist = collections.Counter((r[2], r[3]) for r in rows)
    print("■ 无源头缩写依据的 zh-gloss-tag：%s 行；值分布前 10：%s"
          % (F(len(rows)), dist.most_common(10)))
    if not a.apply:
        print("(未加 --apply，不写库)")
        return 0
    TSV.parent.mkdir(parents=True, exist_ok=True)
    with TSV.open("w", encoding="utf-8") as fh:
        fh.write("id\tsense_id\tkind\tvalue\tword\trus\n")
        for rid, sid, k, v, w, txt in rows:
            fh.write("%d\t%d\t%s\t%s\t%s\t%s\n"
                     % (rid, sid, k, v, w, " ".join((txt or "").split())))
    print("   留档 → %s" % TSV)
    ids = [(r[0],) for r in rows]
    with dbtool.session("ru-drop-ungrounded-zh-tags",
                        expect={"#sense_tag": -len(ids)}, invalidates=["sense"],
                        small=len(ids) + 10) as s:
        s.executemany("DELETE FROM sense_tag WHERE id=?", ids)
    print("✓ 已删 %s 行" % F(len(ids)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
