#!/usr/bin/env python3
"""清洗**义项级**关系 target 的源头残渣（2026-12-01，用户定）。

词条级（`sense_id IS NULL`）已在 `clean_relation_targets.py` 清过 209 行；
这一轮是挂在单条义项下的同一类病（页面渲染在义项行里的 `近义词 …`）。

═══ 只动这五族（判据宁窄，见下）═══
  A. `Thesaurus:` / `⇒` / `=>` / `See also` / `Category:` 标注（277 行）
  B. `械` 拼接的区域词表（51 行，全在 `pencil crayon`；
     与词条级的 `偃` 是同一种表格压平残渣）
  C. ` · ` / ` - ` 拼接列表（29 行，如 `A-shaped - B-shaped - …`）
  D. 年份括号：`[from 1954]` / `[1606–1775]`（28 行，`Ukrainian SSR` 的旧地名）
  E. `[Term?]` 占位（3 行）

**有意不动**：
· 化学式里的方括号：`6-dimethyl-3-azabicyclo[3.1.0]hexane…`、`[5]circulene` ——
  方括号是名字的一部分，不是注记（判据只认注记形状，不认「有没有括号」）。
· `[the] type`（括号里是实词，不是注记）、超长多词短语、`a.m.` 这类缩写。
· 长列表/正文：先不碰，等单独一轮。

处理方式：能洗出真词 → UPDATE；纯标注 → `hidden=1`；拼接 → 拆成多行 INSERT，原行藏起来。
`械` 按 (词,义项,类型) 去重，只救回**本身是词典词**的块（`colored pencil` 等 4 个）。

用法：
    cd en && python3 -u fixes/clean_sense_relation_targets.py
    cd en && python3 -u fixes/clean_sense_relation_targets.py --run
"""
import collections
import re
import sys as _sys

_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))

import sqlite3

import dbtool
import paths

W = "r.sense_id IS NOT NULL AND r.hidden=0 AND r.kind<>'alt_of'"
YEAR = re.compile(r'\[(?:from\s+\d{3,4}|ca?\.\s*\d{3,4}|\d{4}[–-]\d{4})\]')
ANN = re.compile(r'(?i)⇒|=>|thesaurus|hyponym|number|Term\?|^\d|^from\b|^ca\.|^circa|'
                 r'^c\.|^until|^before|^after|^since|,')
JUNK = re.compile(r'(?i)^(?:for more|compare also|any of|any from|more at|entries in|'
                  r'others in|for the numerous|for hyponyms|more|also)\b')
JUNK_WORDS = {'more', 'for more', 'also', 'all', 'at', 'etc'}


def clean(t, dictw):
    s = re.sub(r'"[^"]*"', ' ', t)
    s = re.split(r'(?i)\s*(?:\.\s*)?(?:see also|see:|see\b|note:|synonyms?(?:\s*at|\s*:))', s)[0]
    s = re.split(r'(?i)\s*(?:and|or|also)?\s*(?:thesaurus|category)\s*:', s)[0]
    s = re.split(r'§', s)[0]

    def br(m):
        c = m.group(1).strip()
        # 注记括号：⇒/thesaurus/编号/Term?/年份/from/ca./逗号列表 → 丢
        if not c or ANN.search(c):
            return ' '
        return ' ' + c + ' '

    s = re.sub(r'\[([^\]]*)\]', br, s)
    s = s.replace('{', ' ').replace('}', ' ')
    s = re.sub(r'\([^)]*\)?', ' ', s)
    s = re.sub(r'^[a-z][a-z ]{0,20}:\s*(?=\S)', '', s)
    s = re.sub(r'(?i)\b(?:and|or|also)\b\s*$', '', s)
    s = re.sub(r'\s+', ' ', s).strip(' \t.;,:§!&')
    # `mountain [⇒ thesaurus]s`：方括号后面粘着的复数后缀要接回去
    if re.search(r'\]s\b', t):
        s = re.sub(r'(\w) s\b', r'\1s', s)
    if s and s not in dictw and s.lower() in dictw:
        s = s.lower()
    return s


def junk(t):
    if not t:
        return True
    if t.lower() in JUNK_WORDS:
        return True
    if JUNK.match(t):
        return True
    if not re.search(r'[A-Za-z0-9]', t):
        return True
    # `] or [ or )` / `— or –`：只剩标点和连接词，不是词
    if re.fullmatch(r'[\W_]*or[\W_]*', t):
        return True
    if len(t.split()) > 6:
        return True
    return False


def load(con):
    return con.execute(
        "SELECT r.id, d.id, d.word, r.kind, r.sense_id, r.target, r.tags, r.src, r.src_ref "
        "FROM sense_relation r JOIN dict d ON d.id=r.word_id WHERE " + W +
        " ORDER BY d.word, r.kind, r.id").fetchall()


def plan(con):
    dictw = {w for (w,) in con.execute('SELECT word FROM dict')}
    rows = load(con)
    fam = {
        'A': [r for r in rows if re.search(r'Thesaurus:|⇒|=>|See also|Category:', r[5])],
        'B': [r for r in rows if '械' in r[5]],
        'C': [r for r in rows if ' · ' in r[5] or r[5].count(' - ') >= 3],
        'D': [r for r in rows if YEAR.search(r[5])],
        'E': [r for r in rows if r[5].strip() in ('[Term?]', '[term?]')],
    }
    exist = collections.defaultdict(set)
    for wid, sid, kind, t in con.execute(
            "SELECT word_id, sense_id, kind, target FROM sense_relation "
            "WHERE sense_id IS NOT NULL AND hidden=0 AND kind<>'alt_of'"):
        exist[(wid, sid, kind)].add(t)

    updates, drops, splits, inserts = {}, [], {}, []

    # A
    for rid, wid, w, kind, sid, t, tags, src, ref in fam['A']:
        c = clean(t, dictw)
        if junk(c) or c == w or c in exist[(wid, sid, kind)]:
            drops.append(rid)
        elif c != t:
            updates[rid] = c
            exist[(wid, sid, kind)].add(c)

    # B：按 (词,义项,类型) 去重，只救回词典词
    per = collections.defaultdict(list)
    for r in fam['B']:
        per[(r[1], r[4], r[3])].append(r)
    for (wid, sid, kind), rs in per.items():
        salv = set()
        for r in rs:
            for c in r[5].split('械'):
                c = c.strip()
                if c and c != r[2] and c in dictw and c not in exist[(wid, sid, kind)]:
                    salv.add(c)
        for r in rs:
            if salv:
                c = sorted(salv)[0]
                updates[r[0]] = c
                exist[(wid, sid, kind)].add(c)
                salv.discard(c)
            else:
                drops.append(r[0])

    # C：拆列表
    for rid, wid, w, kind, sid, t, tags, src, ref in fam['C']:
        parts = [clean(p, dictw) for p in re.split(r'\s*·\s*|\s+-\s+', t)]
        parts = [p for p in dict.fromkeys(parts) if p and not junk(p) and p != w]
        splits[rid] = parts
        for p in parts:
            if p in exist[(wid, sid, kind)]:
                continue
            exist[(wid, sid, kind)].add(p)
            inserts.append((wid, sid, kind, p, tags, src or 'en-edition', ref))

    # D：年份括号
    for rid, wid, w, kind, sid, t, tags, src, ref in fam['D']:
        c = YEAR.sub('', t).strip()
        if c and c != w and c not in exist[(wid, sid, kind)]:
            updates[rid] = c
            exist[(wid, sid, kind)].add(c)
        else:
            drops.append(rid)

    # E
    drops.extend(r[0] for r in fam['E'])
    return rows, fam, updates, drops, splits, inserts


def report(p):
    rows, fam, updates, drops, splits, inserts = p
    print('═══ 义项级关系 target 清洗 ═══')
    print('  A 标注 %d ｜ B 械 %d ｜ C 列表 %d ｜ D 年份括号 %d ｜ E Term? %d'
          % tuple(len(fam[k]) for k in 'ABCDE'))
    print('  UPDATE %d ｜ 藏 %d ｜ 拆 %d 行 → 新增 %d 行'
          % (len(updates), len(drops), len(splits), len(inserts)))
    print('\n  UPDATE（唯一目标）：')
    seen = set()
    for rid, c in sorted(updates.items()):
        if c in seen:
            continue
        seen.add(c)
        print('    %-9d → %s' % (rid, c))
    print('\n  拆分（只列前 6 行）：')
    for rid, ps in list(sorted(splits.items()))[:6]:
        print('    %-9d → %s%s' % (rid, ' · '.join(ps[:8]), ' …' if len(ps) > 8 else ''))


def validate(p):
    rows, fam, updates, drops, splits, inserts = p
    bad = []
    expect = {'A': 277, 'B': 51, 'C': 29, 'D': 28, 'E': 3}
    for k, n in expect.items():
        if len(fam[k]) != n:
            bad.append('族 %s 行数变了：%d（计划 %d）' % (k, len(fam[k]), n))
    if len(rows) != 790539:
        bad.append('义项级可见关系总数变了：%d（计划 790,539）' % len(rows))
    for rid, c in updates.items():
        if not c.strip() or junk(c):
            bad.append('坏目标：%d → %r' % (rid, c))
    return bad


def gates(con, before, inserts):
    q = lambda s: con.execute(s).fetchone()[0]
    rows = load(con)
    fam = {
        'A': sum(1 for r in rows if re.search(r'Thesaurus:|⇒|=>|See also|Category:', r[5])),
        'B': sum(1 for r in rows if '械' in r[5]),
        'C': sum(1 for r in rows if ' · ' in r[5] or r[5].count(' - ') >= 3),
        'D': sum(1 for r in rows if YEAR.search(r[5])),
        'E': sum(1 for r in rows if r[5].strip() in ('[Term?]', '[term?]')),
    }
    dups = q("SELECT COUNT(*) FROM (SELECT 1 FROM sense_relation "
             "WHERE sense_id IS NOT NULL AND hidden=0 AND kind<>'alt_of' "
             "GROUP BY word_id, sense_id, kind, target HAVING COUNT(*)>1)")
    selfref = q("SELECT COUNT(*) FROM sense_relation r JOIN dict d ON d.id=r.word_id "
                "WHERE r.sense_id IS NOT NULL AND r.hidden=0 AND r.target=d.word")
    checks = [
        ('A 标注 0 条', fam['A'], 0),
        ('B 械 0 条', fam['B'], 0),
        ('C 拼接列表 0 条', fam['C'], 0),
        ('D 年份括号 0 条', fam['D'], 0),
        ('E [Term?] 0 条', fam['E'], 0),
        ('同键无重复 target', dups, 0),
        ('无自指', selfref, 0),
        ('总行数 +%d' % len(inserts),
         q('SELECT COUNT(*) FROM sense_relation'), before['rel'] + len(inserts)),
        # 负控：化学式与「括号里是实词」的行一个都不许动
        ('负控 化学式未动',
         q("SELECT COUNT(*) FROM sense_relation WHERE id IN (2850771,2496506,2509110,2847774)"), 4),
        ('负控 [the] type 未动',
         q("SELECT COUNT(*) FROM sense_relation WHERE id=1098544 AND target='[the] type'"), 1),
    ]
    bad = 0
    for name, got, want in checks:
        ok = got == want
        bad += not ok
        print('   %s %-30s %s / %s' % ('✅' if ok else '🔴', name, format(got, ','), format(want, ',')))
    return bad


def main(run=False):
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    p = plan(con)
    report(p)
    bad = validate(p)
    if bad:
        print('\n🔴 计划核对失败，库不动：')
        for x in bad:
            print('   ' + x)
        return 1
    before = {'rel': con.execute('SELECT COUNT(*) FROM sense_relation').fetchone()[0]}
    con.close()
    if not run:
        print('\n(干跑。加 --run 才写库)')
        return 0

    rows, fam, updates, drops, splits, inserts = p
    with dbtool.session('clean-sense-relation-targets',
                        expect={'#sense_relation': +len(inserts)},
                        small=2500, rerun=[]) as s:
        for rid, c in updates.items():
            s.execute('UPDATE sense_relation SET target=? WHERE id=?', (c, rid))
        for rid in drops:
            s.execute('UPDATE sense_relation SET hidden=1 WHERE id=?', (rid,))
        for rid in splits:
            s.execute('UPDATE sense_relation SET hidden=1 WHERE id=?', (rid,))
        for wid, sid, kind, t, tags, src, ref in inserts:
            s.execute('INSERT INTO sense_relation(word_id, sense_id, kind, target, tags, '
                      'hidden, src, src_ref) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
                      (wid, sid, kind, t, tags, src, ref))

    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    print('\n═══ 写后闸 ═══')
    n = gates(con, before, inserts)
    con.close()
    return 1 if n else 0


if __name__ == '__main__':
    _sys.exit(main(run='--run' in _sys.argv))
