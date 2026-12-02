#!/usr/bin/env python3
"""其他例句里 8 条无中文：藏 1 条碎片、补 7 条真句子（2026-12-01，用户定）。

═══ 查出来的 ═══
· `paternate females` —— 不是句子，是用法片段 ⇒ `hidden=1`。
· `ol` ×4（配位化学）、`performator` ×3（医学/计算机/语言学）——
  都是完整句子，只是源头没译文 ⇒ 人工补中文（`src='manual:loose'`）。
· `ol` 是化学术语（不是 `ol'` 的异体义项）、`performator` 在第二、三句里是术语，
  **保留原词**，不硬译成「穿孔器/表演者」（那两句的语境对不上义项里的中文）。

⚠️ 判据：`paternate` 那条藏掉后不许留译文（D2 常驻不变量）；
   D1（可见例句没有中文）会从 2,071 降到 2,063，基线同步收紧。

用法：
    cd en && python3 -u fixes/fill_loose_example_zh.py          # 干跑
    cd en && python3 -u fixes/fill_loose_example_zh.py --run
"""
import sys as _sys

_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))

import sqlite3

import dbtool
import paths

HIDE = [
    (1499240, 'paternate', 'paternate females'),
]

GLOSS = [
    (810175, 'ol',
     '作者们大胆猜测，ol 配合物的羟氧基化会导致本文所述与中性盐的反应丧失。'),
    (810176, 'ol',
     '配合物中的 OH 基团并非 ol 基团，而是羟基；羟基能加合氢离子，随即转变为水合基。'),
    (810177, 'ol',
     '这种带有羟桥或 ol 桥的物种，在加入碱时可发生如下反应：[…]'),
    (810178, 'ol',
     '在强酸性介质中，随着 ol 基团缩合并形成氧基聚合物，凝胶着色的效果应当消失。'),
    (1488110, 'performator',
     '骨性物质如此坚硬，以致无法用任何安全的力量将穿孔器（performator）导入。'),
    (1488111, 'performator',
     '通过这种方式，装有传感器的 performator 可以方便地捕捉他/她的动作。'),
    (1488112, 'performator',
     '按照 Gethmann（1979, 85）的用法，我们将这些符号称为 performator，'
     '并把它们加在相应句子的前面。'),
]


def d1(con):
    return con.execute(
        "SELECT COUNT(*) FROM example e WHERE e.hidden=0 AND NOT EXISTS("
        "SELECT 1 FROM example_gloss g WHERE g.example_id=e.id)").fetchone()[0]


def d2(con):
    return con.execute(
        "SELECT COUNT(*) FROM example e JOIN example_gloss g ON g.example_id=e.id "
        "WHERE e.hidden=1").fetchone()[0]


def verify(con):
    bad = []
    for eid, word, text in HIDE:
        r = con.execute('SELECT word, text, hidden FROM example WHERE id=?', (eid,)).fetchone()
        if not r or r[0] != word or r[1] != text or r[2] != 0:
            bad.append('藏行对不上：%d %r' % (eid, r))
        if con.execute('SELECT COUNT(*) FROM example_gloss WHERE example_id=?', (eid,)).fetchone()[0]:
            bad.append('藏行已有译文：%d' % eid)
    for eid, word, zh in GLOSS:
        r = con.execute('SELECT word, hidden FROM example WHERE id=?', (eid,)).fetchone()
        if not r or r[0] != word or r[1] != 0:
            bad.append('补译文行对不上：%d %r' % (eid, r))
        if con.execute('SELECT COUNT(*) FROM example_gloss WHERE example_id=?', (eid,)).fetchone()[0]:
            bad.append('补译文行已有译文：%d' % eid)
        if not zh.strip():
            bad.append('空译文：%d' % eid)
    return bad


def main(run=False):
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    for eid, word, text in HIDE:
        print('藏　%s %d：%s' % (word, eid, text))
    for eid, word, zh in GLOSS:
        print('补　%s %d：%s' % (word, eid, zh))
    bad = verify(con)
    if bad:
        print('\n🔴 写前核对失败，库不动：')
        for x in bad:
            print('   ' + x)
        return 1
    before = {'d1': d1(con), 'd2': d2(con),
              'ex': con.execute('SELECT COUNT(*) FROM example').fetchone()[0],
              'gl': con.execute('SELECT COUNT(*) FROM example_gloss').fetchone()[0]}
    print('\n  写前：D1 %d ／ D2 %d ／ example %d ／ example_gloss %d'
          % (before['d1'], before['d2'], before['ex'], before['gl']))
    con.close()
    if not run:
        print('\n(干跑。加 --run 才写库)')
        return 0

    with dbtool.session('fill-loose-example-zh',
                        expect={'#example_gloss': +len(GLOSS)}, small=20, rerun=[]) as s:
        for eid, _w, _t in HIDE:
            s.execute('UPDATE example SET hidden=1 WHERE id=?', (eid,))
        for eid, _w, zh in GLOSS:
            s.execute("INSERT INTO example_gloss(example_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, 'manual:loose')", (eid, zh))

    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    checks = [
        ('D1 降 8（藏 1 + 补 7）', d1(con), before['d1'] - len(HIDE) - len(GLOSS)),
        ('🔴 藏起来的没留中文（D2）', d2(con), 0),
        ('example 行数没变', con.execute('SELECT COUNT(*) FROM example').fetchone()[0], before['ex']),
        ('example_gloss +7', con.execute('SELECT COUNT(*) FROM example_gloss').fetchone()[0],
         before['gl'] + len(GLOSS)),
        ('7 条译文非空且与原文一一对应',
         sum(1 for eid, _w, _z in GLOSS
             if con.execute("SELECT 1 FROM example_gloss WHERE example_id=? AND lang='zh' "
                            "AND TRIM(text)<>''", (eid,)).fetchone()), len(GLOSS)),
        ('藏行确实没有译文',
         con.execute('SELECT COUNT(*) FROM example_gloss WHERE example_id IN (%s)'
                     % ','.join(str(e) for e, _, _ in HIDE)).fetchone()[0], 0),
    ]
    print('\n═══ 写后闸 ═══')
    bad = 0
    for name, got, want in checks:
        ok = got == want
        bad += not ok
        print('   %s %-30s %s / %s' % ('✅' if ok else '🔴', name, format(got, ','), format(want, ',')))
    con.close()
    return 1 if bad else 0


if __name__ == '__main__':
    _sys.exit(main(run='--run' in _sys.argv))
