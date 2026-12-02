#!/usr/bin/env python3
"""义项级关系剩余的标注族（2026-12-01，用户定「做完再开下一个任务」）。

上一轮 `clean_sense_relation_targets.py` 清了五族（Thesaurus/械/列表/年份/[Term?]）。
验证页面时又看到同一类源头注记，这一轮收掉：

· `more at X` / `see more at X` → 目标就是 X（`more at bullshit` → `bullshit`）；
  `§ …` 之后是栏目名，去掉；`Wiktionary:`/`Appendix:`/`Category:` 命名空间 → 藏。
· `Appendix:Colors` / `Wikipedia:Wordy` / `see others in Wikipedia …` → 藏；
  `thank you and Appendix:Deep gratitude` → `thank you`（注记前面有真目标）。
· `list of other …` / `more at list of …` / `see list of …` → 藏；
  `yestereve and list of other synonyms there` → `yestereve`。
· `sexual activity#Hyponyms` / `anxiety#Synonyms` / `obovate#English` → 去掉 `#锚点`。
· `Regional synonyms of pencil crayonview map`（表格标题）→ 藏。

🔴 判据宁窄：
· 只认 `Appendix:`（带冒号）—— 合法的 `appendix`（书后附录）一行不碰；
· `J#`/`C#`/`M#`/`Visual J#`/`#`（No.）是语言/符号名，不动；
· `any monthly list of saints' days…` 是释义正文，不动。

用法：
    cd en && python3 -u fixes/clean_relation_annotation_rest.py
    cd en && python3 -u fixes/clean_relation_annotation_rest.py --run
"""
import re
import sys as _sys

_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))

import sqlite3

import dbtool
import paths

W = "r.sense_id IS NOT NULL AND r.hidden=0 AND r.kind<>'alt_of'"
NS = re.compile(r'(?i)^(?:Wiktionary|Appendix|Category|Wikipedia)\s*:')
ANCHOR = re.compile(r'^([A-Za-z][A-Za-z ]*)#(?:Hyponyms|Synonyms|English|Antonyms)$')


def decide(t):
    """→ ('SET', 新目标) / ('HIDE', None) / None（不动）"""
    if 'view map' in t:
        return 'HIDE', None
    if re.match(r'(?i)^(?:see more at|more at)\s+', t):
        s = re.sub(r'(?i)^(?:see more at|more at)\s+', '', t)
        s = re.split(r'\s*§', s)[0].strip()
        if not s or NS.match(s) or re.match(r'(?i)^(?:a |the )?list of\b', s):
            return 'HIDE', None
        if len(s.split()) > 5:
            return 'HIDE', None
        return 'SET', s
    if 'Appendix:' in t:
        m = re.match(r'(?i)^(.*?)\s+(?:and|&)\s+Appendix:.*$', t)
        if m and m.group(1).strip():
            return 'SET', m.group(1).strip()
        return 'HIDE', None
    if 'Wikipedia' in t:
        return 'HIDE', None
    if 'list of' in t:
        m = re.match(r'(?i)^(.*?)\s+and\s+list of .*$', t)
        if m and m.group(1).strip():
            return 'SET', m.group(1).strip()
        if re.match(r'(?i)^(?:the |a |any )?list of\b', t):
            return 'HIDE', None
        if re.match(r'(?i)^(?:more at (?:a )?list of|see list of|For a comprehensive list of)\b', t):
            return 'HIDE', None
        return None
    if 'see there for' in t:
        return 'HIDE', None
    m = ANCHOR.match(t)
    if m:
        return 'SET', m.group(1).strip()
    return None


def main(run=False):
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    rows = con.execute(
        "SELECT r.id, d.id, d.word, r.kind, r.sense_id, r.target FROM sense_relation r "
        "JOIN dict d ON d.id=r.word_id WHERE " + W).fetchall()
    # 🔴 去重必须把 **hidden=1 的行也算进来** —— 表的
    #    `UNIQUE(word_id, sense_id, kind, target)` 不看 hidden；
    #    只看可见行会把「更新成一条已被藏起来的同键目标」也放过去（2026-12-01 踩到）。
    used = set(con.execute(
        "SELECT word_id, sense_id, kind, target FROM sense_relation "
        "WHERE sense_id IS NOT NULL").fetchall())
    updates, drops = {}, []
    for rid, wid, w, kind, sid, t in rows:
        d = decide(t)
        if not d:
            continue
        act, val = d
        if act == 'SET':
            key = (wid, sid, kind, val)
            if val == w or key in used:
                drops.append(rid)       # 洗成词头自身 / 同键已存在 → 藏
            else:
                updates[rid] = val
                used.add(key)
        else:
            drops.append(rid)
    print('═══ 义项级关系剩余标注族 ═══')
    print('  UPDATE %d ｜ 藏 %d ｜ 共 %d 行' % (len(updates), len(drops), len(updates) + len(drops)))
    for rid, c in sorted(updates.items()):
        print('    %-9d → %s' % (rid, c))
    before = {'rel': con.execute('SELECT COUNT(*) FROM sense_relation').fetchone()[0]}
    con.close()
    if not run:
        print('\n(干跑。加 --run 才写库)')
        return 0

    with dbtool.session('clean-relation-annotation-rest', expect={},
                        small=200, rerun=[]) as s:
        for rid, c in updates.items():
            s.execute('UPDATE sense_relation SET target=? WHERE id=?', (c, rid))
        for rid in drops:
            s.execute('UPDATE sense_relation SET hidden=1 WHERE id=?', (rid,))

    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    q = lambda s: con.execute(s).fetchone()[0]
    checks = [
        ('more at 残留 0', q("SELECT COUNT(*) FROM sense_relation r WHERE " + W +
                            " AND r.target LIKE 'more at %'"), 0),
        ('Appendix: 残留 0', q("SELECT COUNT(*) FROM sense_relation r WHERE " + W +
                              " AND r.target LIKE '%Appendix:%'"), 0),
        ('Wikipedia 残留 0', q("SELECT COUNT(*) FROM sense_relation r WHERE " + W +
                              " AND r.target LIKE '%Wikipedia%'"), 0),
        ('view map 残留 0', q("SELECT COUNT(*) FROM sense_relation r WHERE " + W +
                            " AND r.target LIKE '%view map%'"), 0),
        ('#锚点残留 0', q("SELECT COUNT(*) FROM sense_relation r WHERE " + W +
                         " AND (r.target LIKE '%#Hyponyms' OR r.target LIKE '%#Synonyms' "
                         "OR r.target LIKE '%#English')"), 0),
        # 负控
        ('负控 合法的 appendix 未动',
         q("SELECT COUNT(*) FROM sense_relation r WHERE r.id IN (1134997,1135078,1778241,2030763)"), 4),
        ('负控 J#/C# 未动',
         q("SELECT COUNT(*) FROM sense_relation r WHERE r.id IN (1545663,2167980)"), 2),
        ('负控 真释义未动',
         q("SELECT COUNT(*) FROM sense_relation r WHERE r.id=2896872"), 1),
        ('总行数没变',
         q('SELECT COUNT(*) FROM sense_relation'), before['rel']),
    ]
    bad = 0
    print('\n═══ 写后闸 ═══')
    for name, got, want in checks:
        ok = got == want
        bad += not ok
        print('   %s %-30s %s / %s' % ('✅' if ok else '🔴', name, format(got, ','), format(want, ',')))
    con.close()
    return 1 if bad else 0


if __name__ == '__main__':
    _sys.exit(main(run='--run' in _sys.argv))
