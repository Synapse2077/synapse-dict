#!/usr/bin/env python3
"""修 C 行的中文：丢掉「X 的异体形式」这类**元描述**（2026-12-11）。

═══ 缺陷 ═══
C 信号把短语词条自己的中文义项拼成 gloss，其中一批是**指针型元描述**
（`im Namen 的异体形式`、`'n Appel und 'n Ei 的异体形式`），不是这条表达的释义。
全库实测：134 段「异体形式」＋2「首字母缩写」＋2「同义变体」。

═══ 修法 ═══
对每条 C 行，按它的短语词条重算 gloss（`ingest_phrase_table.gloss_from_text`，
判据只许一份）：
· 重算后还有释义 → UPDATE gloss；
· 重算后为空（整个短语只有元描述） → **删掉这条 C 行及其 gloss**，
  否则 A2b「该有中文的搭配没有中文」会红。
B/C 同键重复已在 `dedupe_phrase_b_c.py` 合并过；这里只动 C 行。

用法（在 de/ 目录下）：
    python3 -u fixes/fix_phrase_c_meta_gloss.py            # 干跑
    python3 -u fixes/fix_phrase_c_meta_gloss.py --apply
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
from ingest_phrase_table import gloss_from_text   # noqa: E402

f = lambda n: format(n, ",")
# 2026-12-11 干跑实测：1 条更新（多段里混了元描述）、151 条整条只有元描述。
EXPECT_UPDATE = 1
EXPECT_DELETE = 151


def phrase_zh(con, text):
    rows = con.execute("""
      SELECT (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT g.text AS t FROM sense s
                  JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
                 WHERE s.word_id=d.id AND g.text<>''))
        FROM dict d WHERE d.word=? AND d.pos IN ('phr','prov')""", (text,)).fetchall()
    return " ".join((r[0] or "") for r in rows if r[0])


def plan(con):
    updates, deletes = [], []
    for cid, text, cur in con.execute("""
        SELECT c.id, c.text,
               (SELECT text FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')
          FROM phrase c WHERE c.src='dict:phrase-entry'"""):
        new = gloss_from_text(phrase_zh(con, text))
        if new == (cur or ""):
            continue
        if not new:
            deletes.append(cid)
        else:
            updates.append((new, cid))
    return updates, deletes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    updates, deletes = plan(con)
    print("■ 需要更新的 gloss：%s ／ 需要删除的 C 行：%s"
          % (f(len(updates)), f(len(deletes))))
    print("   更新样本：", updates[:5])
    print("   删除样本：", deletes[:5])
    print("   其中仍含元描述的行：", con.execute(
        "SELECT COUNT(*) FROM phrase_gloss g JOIN phrase c ON c.id=g.phrase_id "
        "WHERE c.src='dict:phrase-entry' AND (g.text LIKE '%的异体形式%' OR g.text LIKE '%的首字母缩写%' "
        "OR g.text LIKE '%的同义变体%')").fetchone()[0])
    con.close()
    if EXPECT_UPDATE is not None and (len(updates), len(deletes)) != (EXPECT_UPDATE, EXPECT_DELETE):
        print("🔴 与独立期望不符 —— 数据变了，先重新量。", file=sys.stderr)
        return 1
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    ids = ",".join(str(i) for i in deletes) or "-1"
    with dbtool.session("de-phrase-fix-c-meta",
                        expect={"#phrase": -len(deletes), "#phrase_gloss": -len(deletes)},
                        small=len(updates) + len(deletes) * 3 + 10) as s:
        for new, cid in updates:
            s.execute("UPDATE phrase_gloss SET text=? WHERE phrase_id=? AND lang='zh'",
                      (new, cid))
        s.execute("DELETE FROM phrase_gloss WHERE phrase_id IN (%s)" % ids)
        s.execute("DELETE FROM phrase WHERE id IN (%s)" % ids)
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    u2, d2 = plan(con)
    left = con.execute(
        "SELECT COUNT(*) FROM phrase_gloss g JOIN phrase c ON c.id=g.phrase_id "
        "WHERE c.src='dict:phrase-entry' AND (g.text LIKE '%的异体形式%' OR g.text LIKE '%的首字母缩写%' "
        "OR g.text LIKE '%的同义变体%')").fetchone()[0]
    print("\n═══ 写后核对 ═══")
    ok = (not u2 and not d2 and left == 0)
    print("   %s 仍待更新 %s ／ 仍待删除 %s ／ 仍含元描述 %s"
          % ("✓" if ok else "🔴", f(len(u2)), f(len(d2)), f(left)))
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
