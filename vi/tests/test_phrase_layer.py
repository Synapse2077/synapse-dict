#!/usr/bin/env python3
"""多词表达层闸（P2-vi，2026-12-26）。

盯 `phrase` / `phrase_gloss` 两张新表的不变量 —— 由 `vi/pipeline/ingest_phrase_table.py`
写入。判据都在**读取路径**上（页面哪几行会看到），不是只看行数。
"""
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import paths                                                      # noqa: E402
from criteria import norm_vi                                      # noqa: E402

EXPECT_PHRASE = 3902
EXPECT_GLOSS = 3902
KINDS = {'collocation', 'expression', 'idiom', 'proverb', 'saying', 'folk-verse'}


def main():
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    bad = []

    def check(name, cond, detail=''):
        print('   %s %-46s %s' % ('✅' if cond else '🔴', name, detail))
        if not cond:
            bad.append(name)

    n = con.execute('SELECT COUNT(*) FROM phrase').fetchone()[0]
    check('phrase 行数', n == EXPECT_PHRASE, '实测 %s，期望 %s' % (n, EXPECT_PHRASE))
    g = con.execute('SELECT COUNT(*) FROM phrase_gloss').fetchone()[0]
    check('phrase_gloss 行数', g == EXPECT_GLOSS, '实测 %s，期望 %s' % (g, EXPECT_GLOSS))

    kinds = {r[0] for r in con.execute('SELECT DISTINCT kind FROM phrase')}
    check('kind 全部在共用分组值域内', kinds <= KINDS, '多出：%s' % sorted(kinds - KINDS))
    check('kind 值域无空值', con.execute(
        "SELECT COUNT(*) FROM phrase WHERE kind IS NULL OR kind=''").fetchone()[0] == 0)
    check('没有可见的机器生成行', con.execute(
        "SELECT COUNT(*) FROM phrase WHERE src LIKE 'llm:%'").fetchone()[0] == 0)
    check('src 全部非空', con.execute(
        "SELECT COUNT(*) FROM phrase WHERE src IS NULL OR src=''").fetchone()[0] == 0)
    bad_norm = [(t, n2) for t, n2 in con.execute('SELECT text, text_norm FROM phrase')
                if norm_vi(t) != n2]
    check('text_norm 与 norm_vi 一致', not bad_norm,
          '不一致 %d 条%s' % (len(bad_norm), '' if not bad_norm else '：%r' % (bad_norm[0],)))
    check('text 无空串', con.execute(
        "SELECT COUNT(*) FROM phrase WHERE TRIM(text)=''").fetchone()[0] == 0)
    check('word_id 全在 dict', con.execute(
        'SELECT COUNT(*) FROM phrase p LEFT JOIN dict d ON d.id=p.word_id'
        ' WHERE d.id IS NULL').fetchone()[0] == 0)
    check('没有没有中文的可见行', con.execute(
        'SELECT COUNT(*) FROM phrase p WHERE p.hidden=0 AND NOT EXISTS'
        " (SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=p.id AND g.lang='zh'"
        "  AND TRIM(g.text)<>'')").fetchone()[0] == 0)
    check('phrase_gloss 的 phrase_id 全在 phrase', con.execute(
        'SELECT COUNT(*) FROM phrase_gloss g LEFT JOIN phrase p ON p.id=g.phrase_id'
        ' WHERE p.id IS NULL').fetchone()[0] == 0)
    n_a = con.execute("SELECT COUNT(*) FROM phrase WHERE src LIKE 'example:%'").fetchone()[0]
    check('A 行数（例句标签）', n_a == 332, '实测 %s，期望 332' % n_a)
    n_c = con.execute("SELECT COUNT(*) FROM phrase WHERE src='dict:phrase-entry'").fetchone()[0]
    check('C 行数（词条组成词）', n_c == 3570, '实测 %s，期望 3570' % n_c)
    con.close()
    print('\n%s' % ('■ ✅ 全绿' if not bad else '■ 🔴 红 %d 条' % len(bad)))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
