#!/usr/bin/env python3
"""删掉「完成时助动词」被当成词形的那批行。2026-12-10（de 展示层美化，第 0 步）。

═══ 缺陷 ═══
kaikki 的变位表里有一格是**这个动词的完成时助动词**（haben / sein），带着
`auxiliary` 标签。2b/2c 把这一格当成了「词形」，于是库里写着：

    haben  ← laufen   过去分词（Partizip II）      ← 其实是「laufen 的完成时用 haben」
    haben  ← -el      过去分词（Partizip II）
    sein   ← laufen   过去分词（Partizip II）

全库 **28,938 行**（haben 24,353 / sein 4,585）。读者侧后果：
`haben` 页的「所属词条」要列 **15,349 个原形**，服务层 `LIMIT 60` 静默截断；
`laufen` 的「变化形式」里也混着一条 `haben（变形）`。

═══ 判据（独立声明，全库实测 2026-12-10）═══
`dict.word IN ('haben','sein')` **且** `inflection.tags` 含 `auxiliary`。
判据只许一份：`infl_compose.is_aux_form()` —— 生成侧（2b/2c）、本脚本、
回归闸 B9 共用。**生成侧已经同步修掉**，重跑 2b/2c 不会让它回来。

🔴 **为什么不能按 `auxiliary` 标签一刀切**：普通形式也带这个标签
   （`cod ← coden 命令式`，因为 coden 的完成时用 haben）。实测那样会删掉
   **6 个词的唯一变形链接**，把它们变成空白页。所以判据必须同时要求
   「词形本身就是助动词」。
🔴 **为什么不能按 `word IN ('haben','sein')` 一刀切**：`sein` 还挂着 9 条
   真形式（`sein ← er 古·属格`、`sein ← Ihr 第三人称` 等），它们没有 `auxiliary` 标签，
   不在删除范围。

═══ 可逆 ═══
`dbtool.session(small=…)` 会把每一行的前像写进撤销文件（`data/backups/*.undo-*.json`），
删除可逐行恢复；同时整库备份策略不变。

用法（在 de/ 目录下）：
    python3 -u fixes/drop_aux_form_rows.py            # 干跑
    python3 -u fixes/drop_aux_form_rows.py --apply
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
from infl_compose import AUX_FORM_WORDS, is_aux_form   # noqa: E402

f = lambda n: format(n, ",")

# 独立期望：2026-12-10 全库实测，**不拿查询结果当期望**。
EXPECT = 28_938
# 清理前 `word IN ('haben','sein')` 但没有 auxiliary 标签的行数（必须一条不少）。
EXPECT_KEEP = 9

_WORDS_SQL = ",".join("'%s'" % w for w in sorted(AUX_FORM_WORDS))
WHERE = ("tags LIKE '%auxiliary%' AND word_id IN "
         "(SELECT id FROM dict WHERE word IN (" + _WORDS_SQL + "))")

FIND = ("SELECT i.id, d.word, i.base, i.label_zh, i.tags, i.src "
        "  FROM inflection i JOIN dict d ON d.id = i.word_id "
        " WHERE " + WHERE + " ORDER BY i.id")

KEEP = ("SELECT i.id, d.word, i.base, i.label_zh FROM inflection i "
        "  JOIN dict d ON d.id = i.word_id "
        " WHERE d.word IN ('haben','sein') AND (i.tags IS NULL OR i.tags NOT LIKE '%auxiliary%')"
        " ORDER BY i.id")


def blank_pages(con):
    return con.execute("""
      SELECT count(*) FROM dict d
       WHERE NOT EXISTS(SELECT 1 FROM sense s WHERE s.word_id=d.id)
         AND NOT EXISTS(SELECT 1 FROM inflection i WHERE i.word_id=d.id)
         AND NOT EXISTS(SELECT 1 FROM sense_relation r WHERE r.word_id=d.id)""").fetchone()[0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute(FIND).fetchall()
    keep = con.execute(KEEP).fetchall()
    n_before = con.execute("SELECT COUNT(*) FROM inflection").fetchone()[0]
    blank_before = blank_pages(con)
    print("■ 待删（完成时助动词被当成词形）：%s 行（独立期望 %s）"
          % (f(len(rows)), f(EXPECT)))
    for r in rows[:6]:
        print("     %-8s ← %-18s %-14s %s" % (r[1], r[2], r[3], r[5]))
    print("■ 同词保留（真形式，没有 auxiliary 标签）：%s 行（独立期望 %s）"
          % (f(len(keep)), f(EXPECT_KEEP)))
    for r in keep:
        print("     %-8s ← %-18s %s" % (r[1], r[2], r[3]))
    print("■ 空白页 %s ／ inflection 总行数 %s" % (f(blank_before), f(n_before)))

    # 判据自证：命中的每一行都必须过 `is_aux_form()`（SQL 只是它的等价前置筛）
    import json
    bad = [r for r in rows if not is_aux_form(r[1], json.loads(r[4] or "[]"))]
    print("   %s 命中行全部满足 is_aux_form()（%s 条例外）"
          % ("✓" if not bad else "🔴", len(bad)))
    if len(rows) != EXPECT or len(keep) != EXPECT_KEEP:
        print("🔴 实测与独立期望不符 —— 数据变了，先重新量再改。", file=sys.stderr)
        con.close()
        return 1
    if bad:
        con.close()
        return 1
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    con.close()

    with dbtool.session("drop-aux-form-rows",
                        expect={"#inflection": -EXPECT}, small=EXPECT) as s:
        s.execute("DELETE FROM inflection WHERE " + WHERE)

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok &= good
        print("   %s %-52s %10s  期望 %s"
              % ("✓" if good else "🔴", name, f(got), f(want)))

    print("\n═══ 写后核对 ═══")
    check("仍存在的助动词伪形式", len(con.execute(FIND).fetchall()), 0)
    check("inflection 总行数", con.execute("SELECT COUNT(*) FROM inflection").fetchone()[0],
          n_before - EXPECT)
    check("同词保留的真形式", len(con.execute(KEEP).fetchall()), EXPECT_KEEP)
    check("空白页（删除不该制造新的）", blank_pages(con), blank_before)
    check("haben/sein 页的「所属词条」剩多少",
          con.execute("SELECT COUNT(*) FROM inflection i JOIN dict d ON d.id=i.word_id "
                      "WHERE d.word IN ('haben','sein')").fetchone()[0], EXPECT_KEEP)
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
