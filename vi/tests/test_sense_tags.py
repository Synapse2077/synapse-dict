#!/usr/bin/env python3
"""义项标签层闸（2026-12-26）。盯 `sense_tag` 表的不变量。

由 `vi/pipeline/build_sense_tags.py` 写入（源：`sense_src.text` 开头括注）。
这个文件此前一直 0 行并挂在 `vi/gates.py` 的 UNCLAIMED（带锁的豁免）；
落第一行之后豁免失效，V9 逼着登记了本闸。
"""
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import paths                                                      # noqa: E402

EXPECT_ROWS = 1380
EXPECT_SENSES = 1195
BUCKETS = {'topic', 'register', 'region', 'grammar', 'usage'}


def main():
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    bad = []

    def check(name, cond, detail=''):
        print('   %s %-46s %s' % ('✅' if cond else '🔴', name, detail))
        if not cond:
            bad.append(name)

    n = con.execute('SELECT COUNT(*) FROM sense_tag').fetchone()[0]
    check('sense_tag 行数', n == EXPECT_ROWS, '实测 %s，期望 %s' % (n, EXPECT_ROWS))
    ns = con.execute('SELECT COUNT(DISTINCT sense_id) FROM sense_tag').fetchone()[0]
    check('覆盖义项数', ns == EXPECT_SENSES, '实测 %s，期望 %s' % (ns, EXPECT_SENSES))
    buckets = {r[0] for r in con.execute('SELECT DISTINCT bucket FROM sense_tag')}
    check('bucket 值域', buckets <= BUCKETS, '多出：%s' % sorted(buckets - BUCKETS))
    check('value 无空串', con.execute(
        "SELECT COUNT(*) FROM sense_tag WHERE value IS NULL OR TRIM(value)=''").fetchone()[0] == 0)
    check('src 无空串', con.execute(
        "SELECT COUNT(*) FROM sense_tag WHERE src IS NULL OR TRIM(src)=''").fetchone()[0] == 0)
    check('没有指向隐藏义项的标签', con.execute(
        'SELECT COUNT(*) FROM sense_tag t LEFT JOIN sense s ON s.id=t.sense_id'
        ' WHERE s.id IS NULL OR s.hidden<>0').fetchone()[0] == 0)
    con.close()
    print('\n%s' % ('■ ✅ 全绿' if not bad else '■ 🔴 红 %d 条' % len(bad)))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
