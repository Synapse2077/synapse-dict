#!/usr/bin/env python3
"""搭配区的 15 条空档：藏掉 12 条非搭配，给 3 条真搭配补中文。2026-12-01。

═══ 怎么发现的 ═══
用户看 `a-` 等词条页时问「15 条搭配没有中文」。逐条回源（`en-edition` = kaikki）：

  · **垃圾 2 条**：`V` 的 `289-2V`、`hr` 的 `<hr/>`
    —— 标记/编码被源头标成了 `collocation`。
  · **前缀词条的用法例 10 条**：`a-` 下的 `abide, amaze` 这种词表。
    前缀本身没有搭配；它们被源头标成了 `collocation`，于是渲染在「搭配」区。
  · **真搭配 3 条**：`in a huff` / `adhesionally active` / `four-roomer`
    —— 确实是搭配，只是源头没给中文。

用户 2026-12-01 定：前 12 条直接过滤，3 条真搭配直接翻译。

═══ 怎么做 ═══
· 12 条 `hidden=1`（**不删**，与 `hide_non_examples.py` 同一个机制）：
  行与 `sense_id` 都留着，将来若要把前缀词条的用法例提升成别的层，源数据没丢。
  ⚠️ 2026-09-08 的 `hide_non_examples.py` 曾特意**不藏** `a-` 下的词表
     （理由：前缀词条下举派生词是正经用法）。这次理由不同：它们现在被标成
     `collocation`、渲染在「搭配」区，而前缀没有搭配。**只动这 10 条无中文的**；
     同形状另有 4 条带中文的（`arise, await` 等）这批不动 —— 另案。
· 3 条 `example_gloss(lang='zh', src='manual:colloc')`。`src` 如实写 manual，
  不冒充 `model:example`（那是 `translate_examples.py` 的产物）。

用法：
    cd en && python3 -u fixes/filter_colloc_gaps.py          # 干跑
    cd en && python3 -u fixes/filter_colloc_gaps.py --run    # 写库（small 模式，仅前像）
"""
import sys as _sys

_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))

import sqlite3

import dbtool
import paths

# (example.id, 期望的英文原文) —— 先核对原文再动，防止 id 漂移把中文贴到别处
#   （[[model-answer-files-key-by-id]]：一律用数据库主键；但主键也要核对内容）。
HIDE = [
    # a- 前缀词条的用法例（10 条，原本没有中文）
    (759425, "abide, amaze"),
    (759426, "aglow, apace, afire, aboil, a-bling, abluster"),
    (759427, "asunder"),
    (759428, "astern, abeam"),
    (759430, "hits a-poppin"),
    (759431, "doins a-transpirin"),
    (759445, "ascend, aspire, amass, abandon, avenue"),
    (759446, "avert, aperient, abridge, assoil, assoilzie"),
    (759447, "anew, afresh, athirst"),
    (759449, "a-be, a-going"),
    # 垃圾（2 条）
    (950742, "289-2V"),
    (957891, "<hr/>"),
]

# (example.id, 英文原文, 中文) —— 3 条真搭配
GLOSS = [
    (1004094, "in a huff", "怒气冲冲；怏怏不乐"),
    (1433785, "adhesionally active", "具有黏附活性的"),
    (1043110, "four-roomer", "四居室住所"),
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
        "d1": d1(con),
        "d2": d2(con),
    }


def verify(con):
    """写前核对：每条的原文与当前状态都对得上，否则拒绝。"""
    bad = []
    for eid, text in HIDE:
        row = con.execute("SELECT e.text, e.hidden FROM example e WHERE e.id=?", (eid,)).fetchone()
        if row is None:
            bad.append("id %d 不存在" % eid)
        elif row[0] != text:
            bad.append("id %d 原文变了：%r != %r" % (eid, row[0], text))
        elif row[1] != 0:
            bad.append("id %d 已经是 hidden=1" % eid)
    for eid, text, _zh in GLOSS:
        row = con.execute("SELECT e.text FROM example e WHERE e.id=?", (eid,)).fetchone()
        if row is None:
            bad.append("id %d 不存在" % eid)
        elif row[0] != text:
            bad.append("id %d 原文变了：%r != %r" % (eid, row[0], text))
        elif con.execute("SELECT COUNT(*) FROM example_gloss WHERE example_id=?", (eid,)).fetchone()[0]:
            bad.append("id %d 已经有译文，别覆盖" % eid)
    return bad


def report(con):
    print("═══ 搭配区的 15 条空档 ═══")
    print("  藏掉（非搭配）：")
    for eid, text in HIDE:
        w = con.execute("SELECT d.word FROM example e JOIN dict d ON d.word=e.word WHERE e.id=?",
                        (eid,)).fetchone()[0]
        print("    %-11s %-58s %s" % (w, text[:56], eid))
    print("  补中文（真搭配）：")
    for eid, text, zh in GLOSS:
        print("    %-58s → %s" % (text, zh))


def gates(con, before):
    q = lambda s: con.execute(s).fetchone()[0]
    checks = [
        ("总行数没变（藏不删）",
         q("SELECT COUNT(*) FROM example"), before["tot"]),
        ("藏起来的正好 +12",
         q("SELECT COUNT(*) FROM example WHERE hidden=1"), before["hidden"] + len(HIDE)),
        ("D1 可见例句没有中文 −15",
         d1(con), before["d1"] - len(HIDE) - len(GLOSS)),
        ("🔴 藏起来的没有留下中文（D2）", d2(con), 0),
        ("3 条真搭配都有非空中文",
         q("SELECT COUNT(*) FROM example_gloss WHERE example_id IN (%s) "
           "AND lang='zh' AND TRIM(text)<>''" % ",".join(str(e) for e, _, _ in GLOSS)),
         len(GLOSS)),
        ("补的中文与原文一一对应",
         sum(1 for eid, text, zh in GLOSS
             if con.execute(
                 "SELECT 1 FROM example_gloss g JOIN example e ON e.id=g.example_id "
                 "WHERE g.example_id=? AND g.lang='zh' AND g.text=? AND e.text=?",
                 (eid, zh, text)).fetchone()),
         len(GLOSS)),
    ]
    bad = 0
    for name, got, want in checks:
        ok = got == want
        bad += not ok
        print("   %s %-40s %s / %s" % ("✅" if ok else "🔴", name, format(got, ","), format(want, ",")))
    return bad


def main(run=False):
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    report(con)
    bad = verify(con)
    if bad:
        print("\n🔴 写前核对失败，库不动：")
        for x in bad:
            print("   " + x)
        return 1
    before = snapshot(con)
    print("\n  写前：总行 %s ／ hidden %s ／ D1 %s ／ D2 %s"
          % tuple(format(before[k], ",") for k in ("tot", "hidden", "d1", "d2")))
    con.close()
    if not run:
        print("\n(干跑。加 --run 才写库)")
        return 0

    # `rerun=[]` 是**显式**声明：这批只补了 3 条例句译文、藏了 12 条例句，
    #   没有新增词形，变形/读音/关系/搜索前缀那些按词元算的层一层都不受影响。
    # ⚠️ `__rows__` 是 **`dict` 的总行数**（不收词就是 0），不是"所有表加起来"。
    #    这里只插 3 行 `example_gloss` ⇒ 只声明 `#example_gloss`。
    with dbtool.session("filter-colloc-gaps",
                        expect={"#example_gloss": +len(GLOSS)},
                        small=50, rerun=[]) as s:
        for eid, _text in HIDE:
            s.execute("UPDATE example SET hidden=1 WHERE id=?", (eid,))
        for eid, _text, zh in GLOSS:
            s.execute("INSERT INTO example_gloss(example_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, 'manual:colloc')", (eid, zh))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    print("\n═══ 写后闸 ═══")
    n = gates(con, before)
    print("\n  写后：总行 %s ／ hidden %s ／ D1 %s ／ D2 %s"
          % tuple(format(con.execute(s).fetchone()[0], ",") for s in (
              "SELECT COUNT(*) FROM example",
              "SELECT COUNT(*) FROM example WHERE hidden=1",
              "SELECT COUNT(*) FROM example e WHERE e.hidden=0 AND NOT EXISTS("
              "SELECT 1 FROM example_gloss g WHERE g.example_id=e.id)",
              "SELECT COUNT(*) FROM example e JOIN example_gloss g ON g.example_id=e.id WHERE e.hidden=1")))
    con.close()
    return 1 if n else 0


if __name__ == "__main__":
    _sys.exit(main(run="--run" in _sys.argv))
