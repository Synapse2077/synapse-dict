#!/usr/bin/env python3
"""搭配区收尾：`a-` 剩下的 4 条词表也藏掉。2026-12-01。

═══ 为什么有第二批 ═══
`filter_colloc_gaps.py` 只处理了「没有中文」的 15 条。清完用户看 `a-` 页，
发现同形状还剩 4 条 —— 它们有中文，所以第一轮没被筛出来：

    759424  arise, await                                    起来，等待
    759438  aware, alike                                    aware, alike
    759441  abash                                            abash
    759442  amoral, asymmetry, atheism, asexual, …           amoral, asymmetry, …

**后 3 条的中文其实是英文原文回显**（模型把输入原样返回），不是翻译。
它们和上一批的 10 条同属「`a-` 前缀词条的用法词表」，不是搭配。
用户 2026-12-01 定：一并过滤。

═══ 怎么处理 ═══
· 4 条 `hidden=1`（藏不删）；
· **同时删掉这 4 条译文** —— 闸里有条常驻不变量：藏起来的例句不许留着中文
  （`hide_non_examples.py` 的 D2，理由：读者看不见、统计还会把它算成「已翻」）。
· D1（可见例句没有中文）**不变**：这 4 条原本都带译文，本来就不在 D1 里。

用法：
    cd en && python3 -u fixes/filter_colloc_gaps_rest.py          # 干跑
    cd en && python3 -u fixes/filter_colloc_gaps_rest.py --run
"""
import sys as _sys

_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))

import sqlite3

import dbtool
import paths

# (example.id, 英文原文, 期望的现有中文) —— 三个都对上才动
HIDE = [
    (759424, "arise, await", "起来，等待"),
    (759438, "aware, alike", "aware, alike"),
    (759441, "abash", "abash"),
    (759442, "amoral, asymmetry, atheism, asexual, acyclic, atypical",
     "amoral, asymmetry, atheism, asexual, acyclic, atypical"),
]


def d1(con):
    return con.execute(
        "SELECT COUNT(*) FROM example e WHERE e.hidden=0 AND NOT EXISTS("
        "SELECT 1 FROM example_gloss g WHERE g.example_id=e.id)").fetchone()[0]


def d2(con):
    return con.execute(
        "SELECT COUNT(*) FROM example e JOIN example_gloss g ON g.example_id=e.id "
        "WHERE e.hidden=1").fetchone()[0]


def snapshot(con):
    return {
        "tot": con.execute("SELECT COUNT(*) FROM example").fetchone()[0],
        "hidden": con.execute("SELECT COUNT(*) FROM example WHERE hidden=1").fetchone()[0],
        "gloss": con.execute("SELECT COUNT(*) FROM example_gloss").fetchone()[0],
        "d1": d1(con),
        "d2": d2(con),
    }


def verify(con):
    bad = []
    for eid, text, zh in HIDE:
        row = con.execute("SELECT e.text, e.hidden FROM example e WHERE e.id=?", (eid,)).fetchone()
        if row is None:
            bad.append("id %d 不存在" % eid)
        elif row[0] != text:
            bad.append("id %d 原文变了：%r != %r" % (eid, row[0], text))
        elif row[1] != 0:
            bad.append("id %d 已经是 hidden=1" % eid)
        g = con.execute("SELECT text FROM example_gloss WHERE example_id=? AND lang='zh'",
                        (eid,)).fetchall()
        if len(g) != 1 or g[0][0] != zh:
            bad.append("id %d 译文变了：%r != %r" % (eid, g, zh))
    return bad


def gates(con, before):
    q = lambda s: con.execute(s).fetchone()[0]
    checks = [
        ("总行数没变（藏不删）",
         q("SELECT COUNT(*) FROM example"), before["tot"]),
        ("藏起来的 +4",
         q("SELECT COUNT(*) FROM example WHERE hidden=1"), before["hidden"] + len(HIDE)),
        ("译文 −4",
         q("SELECT COUNT(*) FROM example_gloss"), before["gloss"] - len(HIDE)),
        ("D1 不变（这些行本来就不在 D1 里）",
         d1(con), before["d1"]),
        ("🔴 藏起来的没有留下中文（D2）", d2(con), 0),
        ("这 4 条确实藏了且没有译文",
         q("SELECT COUNT(*) FROM example e WHERE e.hidden=1 AND e.id IN (%s) AND NOT EXISTS("
           "SELECT 1 FROM example_gloss g WHERE g.example_id=e.id)"
           % ",".join(str(e) for e, _, _ in HIDE)),
         len(HIDE)),
    ]
    bad = 0
    for name, got, want in checks:
        ok = got == want
        bad += not ok
        print("   %s %-40s %s / %s" % ("✅" if ok else "🔴", name, format(got, ","), format(want, ",")))
    return bad


def main(run=False):
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    print("═══ a- 剩余 4 条词表 ═══")
    for eid, text, zh in HIDE:
        print("    %-56s %-56s %s" % (text[:54], zh[:54], eid))
    bad = verify(con)
    if bad:
        print("\n🔴 写前核对失败，库不动：")
        for x in bad:
            print("   " + x)
        return 1
    before = snapshot(con)
    print("\n  写前：总行 %s ／ hidden %s ／ 译文 %s ／ D1 %s ／ D2 %s"
          % tuple(format(before[k], ",") for k in ("tot", "hidden", "gloss", "d1", "d2")))
    con.close()
    if not run:
        print("\n(干跑。加 --run 才写库)")
        return 0

    with dbtool.session("filter-colloc-gaps-rest",
                        expect={"#example_gloss": -len(HIDE)},
                        small=50, rerun=[]) as s:
        for eid, _text, _zh in HIDE:
            s.execute("UPDATE example SET hidden=1 WHERE id=?", (eid,))
            # 正文藏了，译文跟着走（D2 常驻不变量）
            s.execute("DELETE FROM example_gloss WHERE example_id=?", (eid,))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    print("\n═══ 写后闸 ═══")
    n = gates(con, before)
    print("\n  写后：总行 %s ／ hidden %s ／ 译文 %s ／ D1 %s ／ D2 %s"
          % tuple(format(con.execute(s).fetchone()[0], ",") for s in (
              "SELECT COUNT(*) FROM example",
              "SELECT COUNT(*) FROM example WHERE hidden=1",
              "SELECT COUNT(*) FROM example_gloss",
              "SELECT COUNT(*) FROM example e WHERE e.hidden=0 AND NOT EXISTS("
              "SELECT 1 FROM example_gloss g WHERE g.example_id=e.id)",
              "SELECT COUNT(*) FROM example e JOIN example_gloss g ON g.example_id=e.id WHERE e.hidden=1")))
    con.close()
    return 1 if n else 0


if __name__ == "__main__":
    _sys.exit(main(run="--run" in _sys.argv))
