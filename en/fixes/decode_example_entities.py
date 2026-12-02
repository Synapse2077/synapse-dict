#!/usr/bin/env python3
"""修例句正文/译文里的两类转义残渣（2026-12-01，用户定的「一个一个来」第一项）。

═══ 查出来的两族（全库可见例句）═══
  ① `&#NN;` 被剥掉 `&` 后留下的 `#92;` / `#123;` / `#125;` / `#95;` …
     例：`The expression #123;#125;#95;nC#95;r`（LaTeX 集合/下标）
         `#92;boldsymbol#92;pi`（LaTeX 命令）
     正文 975 条、译文 160 条。**还原成字符**（`#92;`→`\\`、`#123;`→`{`）。
  ② `{{sic}}` / `{{sup|…}}` 模板留下的 `^(` 标记：
         `an^([sic])`、`these^([intersegmental])`、`^([29])`
     正文与译文共 5,801 处。**只去掉 `^`、保留括号内容**
     （`^([sic])` → `([sic])`），不删注记。

═══ 🔴 判据刻意收窄（[[criteria-narrower-than-you-think]]）═══
· 数字实体只认**观测到的 16 个码点**（33/35/37/42/43/47/58/59/61/91/92/93/95/123/124/125）。
  `House Rule #1;` 里的 `#1;` 是**正文**，不在名单里 ⇒ 不会被解码成控制字符。
· `^(` 只在后面紧跟 `[` 或 `{` 时才当模板 —— 例子：
  `2^(1/602)`（指数）、`JAK2^(V617F)`（突变记号）、`e^(-pi/2)` 是**真写法**，一个都不动。
  实测像数学指数的 6 处全部保留。
· **裸 LaTeX 命令（`\\pi`/`\\key`/`\\cite`）不在本脚本范围**：回源看过，
  多是 Windows 路径、IPA、LilyPond 乐谱，不是残渣；等用户单独定。

用法：
    cd en && python3 -u fixes/decode_example_entities.py          # 干跑
    cd en && python3 -u fixes/decode_example_entities.py --run    # 写库（small 模式）
"""
import re
import sys as _sys

_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))

import sqlite3

import dbtool
import paths

# 只认观测到的码点 —— `#1;`（正文里的合法编号）等多一个都不碰
ENT = {33: '!', 35: '#', 37: '%', 42: '*', 43: '+', 47: '/', 58: ':', 59: ';',
       61: '=', 91: '[', 92: '\\', 93: ']', 95: '_',
       123: '{', 124: '|', 125: '}'}
ENT_RE = re.compile(r'#(%s);' % '|'.join(str(k) for k in sorted(ENT)))
TPL_RE = re.compile(r'\^\((?=[\[{])')


def fix(t):
    if not t:
        return t
    t = ENT_RE.sub(lambda m: ENT[int(m.group(1))], t)
    t = TPL_RE.sub('(', t)
    return t


def plan(con):
    ex = [(i, t) for i, t in con.execute('SELECT id, text FROM example') if t and fix(t) != t]
    gl = [(i, t) for i, t in con.execute('SELECT rowid, text FROM example_gloss') if t and fix(t) != t]
    return ex, gl


def report(ex, gl):
    print('═══ 例句转义残渣 ═══')
    print('  example       %6d 行要改' % len(ex))
    print('  example_gloss %6d 行要改' % len(gl))
    print('\n  样例（前 8 条）：')
    for i, t in ex[:8]:
        print('    %-8d %s' % (i, fix(t)[:100]))


def gates(con, before):
    q = lambda s: con.execute(s).fetchone()[0]
    # ⚠️ 不能用 `GLOB '*#[0-9]*;*'` —— 它会把合法的 `Rule #1;` 也算成残渣。
    #    判据必须与写入规则同一份（ENT_RE / TPL_RE）。
    ent_left = sum(1 for (t,) in con.execute('SELECT text FROM example')
                   if t and ENT_RE.search(t))
    tpl_left = sum(1 for (t,) in con.execute('SELECT text FROM example')
                   if t and TPL_RE.search(t))
    gl_ent = sum(1 for (t,) in con.execute('SELECT text FROM example_gloss')
                 if t and ENT_RE.search(t))
    gl_tpl = sum(1 for (t,) in con.execute('SELECT text FROM example_gloss')
                 if t and TPL_RE.search(t))
    checks = [
        ("正文数字实体 0 条", ent_left, 0),
        ("正文模板标记 0 条", tpl_left, 0),
        ("译文数字实体 0 条", gl_ent, 0),
        ("译文模板标记 0 条", gl_tpl, 0),
        ("总行数没变（example）", q("SELECT COUNT(*) FROM example"), before["ex"]),
        ("总行数没变（example_gloss）", q("SELECT COUNT(*) FROM example_gloss"), before["gl"]),
        # 负控①：`Rule #1;` 是正文，不在码点名单里，必须原样
        ("负控 正文 #1; 没被解码成控制字符",
         q("SELECT COUNT(*) FROM example WHERE text LIKE '%Rule #1;%'"), before["rule1"]),
        # 负控②：真指数 / 突变记号不碰
        ("负控 2^(1/602) 没被去掉 ^",
         q("SELECT COUNT(*) FROM example WHERE text LIKE '%2^(1/602)%'"), before["pow1"]),
        ("负控 JAK2^(V617F) 没被去掉 ^",
         q("SELECT COUNT(*) FROM example WHERE text LIKE '%JAK2^(V617F)%'"), before["jak2"]),
    ]
    bad = 0
    for name, got, want in checks:
        ok = got == want
        bad += not ok
        print('   %s %-36s %s / %s' % ('✅' if ok else '🔴', name, format(got, ','), format(want, ',')))
    return bad


def main(run=False):
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    ex, gl = plan(con)
    report(ex, gl)
    before = {
        'ex': con.execute('SELECT COUNT(*) FROM example').fetchone()[0],
        'gl': con.execute('SELECT COUNT(*) FROM example_gloss').fetchone()[0],
        'rule1': con.execute("SELECT COUNT(*) FROM example WHERE text LIKE '%Rule #1;%'").fetchone()[0],
        'pow1': con.execute("SELECT COUNT(*) FROM example WHERE text LIKE '%2^(1/602)%'").fetchone()[0],
        'jak2': con.execute("SELECT COUNT(*) FROM example WHERE text LIKE '%JAK2^(V617F)%'").fetchone()[0],
    }
    con.close()
    if not ex and not gl:
        print('\n没有可改的行。')
        return 0
    if not run:
        print('\n(干跑。加 --run 才写库)')
        return 0

    with dbtool.session('decode-example-entities', expect={}, small=7000, rerun=[]) as s:
        for i, t in ex:
            s.execute('UPDATE example SET text=? WHERE id=?', (fix(t), i))
        for i, t in gl:
            s.execute('UPDATE example_gloss SET text=? WHERE rowid=?', (fix(t), i))

    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    print('\n═══ 写后闸 ═══')
    n = gates(con, before)
    con.close()
    return 1 if n else 0


if __name__ == '__main__':
    _sys.exit(main(run='--run' in _sys.argv))
