#!/usr/bin/env python3
"""清洗词条级关系 target 的源头残渣（2026-12-01，用户定的第一、二项）。

═══ 查出来的三族（词条级 209 行，全部来自 kaikki `en-edition`）═══
  ① **标注/表格残渣**：`wild . See also Thesaurus:evil`、
     `See also :Category:English superlative adjectives`、
     `government minister [⇒ thesaurus]}`、`apple [⇒hyponyms]`、
     `Non-specific period; specific reference:`
  ② **一条 target 里塞了多个词**：`triumvirate` 的 `duumvirate · quattuorvirate · …`
     （9 行）；`soft drink` 的 109 行近义词用 `偃` 拼接
     （`fizzy drink偃Scotlandfizzy juice偃`，区域词表被压成一行）。
  ③ 清洗后与已有 target 重复 / 等于词头自身的行。

═══ 怎么处理 ═══
· 能洗出真词的 → UPDATE target（如 `wild . See also…` → `wild`）；
· 纯标注 / 洗不干净 → `hidden=1`（**藏不删**）；
· 多词拼接 → 拆成多行（INSERT），原行 hidden=1；
  `偃` 那 109 行只保留**本身是词典词**的块（救回 13 个：coke/soda/pop/…），
  区域前缀（`Scotlandfizzy juice`）无法无损拆开，随原行藏起来。
· 清洗后小写形式是词典词的，统一取小写（`Blot` → `blot`），否则点进去是空页。

⚠️ 判据宁可窄：只动词条级（`sense_id IS NULL`）里命中这几种形状的行；
   `book → thesaurus`、`tl;dr` 这种**正常目标不碰**。
⚠️ `soft drink` 的区域词表是源头的一次表格压平，区域信息已经丢了；
   这次只救回能无损识别的词，**不猜区域**（`[[criteria-from-meaning-not-form]]`）。

用法：
    cd en && python3 -u fixes/clean_relation_targets.py          # 干跑，打印全部动作
    cd en && python3 -u fixes/clean_relation_targets.py --run    # 写库（small 模式）
"""
import re
import sys as _sys

_sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent))

import sqlite3

import dbtool
import paths

ENTRY = "r.sense_id IS NULL AND r.hidden=0"
# 命中形状（不含裸 `thesaurus` —— `book → thesaurus` 是正常目标）
COND = ("(target LIKE '%偃%' OR target LIKE '% · %' OR target LIKE '%Thesaurus:%' "
        "OR target LIKE '%See also%' OR target LIKE '%⇒%' OR target LIKE '%=>%' "
        "OR target LIKE '%[%' OR target LIKE '%{%' OR target LIKE '%}%' "
        "OR target LIKE '%;%' OR target LIKE '%|%' OR target LIKE '%Category:%')")
# 规则洗不干净、人工判过的两条
MANUAL_DROP = {
    1541456,   # muscle: "Types of muscles: see also Category:en:Muscles" —— 无真 target
    1652116,   # solve:  "Any from Thesaurus:untangle" —— 无真 target
}
SOFT_DRINK_VIEW_MAP = 1886547   # "soft drinkview map"（表头残渣，不命中上面的形状）


def load(con):
    return con.execute(
        "SELECT r.id, d.id, d.word, r.kind, r.target, r.tags, r.src, r.src_ref "
        "FROM sense_relation r JOIN dict d ON d.id=r.word_id "
        "WHERE " + ENTRY + " AND " + COND + " ORDER BY d.word, r.kind, r.id").fetchall()


def all_visible(con):
    return con.execute(
        "SELECT r.id, r.word_id, r.kind, r.target FROM sense_relation r "
        "WHERE r.sense_id IS NULL AND r.hidden=0").fetchall()


def clean(t, dictw):
    s = t
    s = re.sub(r'"[^"]*"', ' ', s)
    # 标注起点：See also / See: / See … / Note: / Synonyms: / synonyms at
    s = re.split(r'(?i)\s*(?:\.\s*)?(?:see also|see:|see\b|note:|synonyms?(?:\s*at|\s*:))', s)[0]
    # Thesaurus: / Category: 引用（连同前面的 and/or/also）
    s = re.split(r'(?i)\s*(?:and|or|also)?\s*(?:thesaurus|category)\s*:', s)[0]
    s = re.split(r'§', s)[0]
    # 方括号：⇒/thesaurus/hyponym/number/Term?/数字开头 → 丢；[with]/[on] 这种 → 当词
    def br(m):
        c = m.group(1).strip()
        if not c or re.search(r'(?i)⇒|=>|thesaurus|hyponym|number|Term\?|^\d', c):
            return ' '
        return ' ' + c + ' '
    s = re.sub(r'\[([^\]]*)\]', br, s)
    s = s.replace('{', ' ').replace('}', ' ')
    # 圆括号注记（含不闭合的尾巴）
    s = re.sub(r'\([^)]*\)?', ' ', s)
    # 小写标签前缀：`telecommunications: affirmative` / `fall: autumnal`
    s = re.sub(r'^[a-z][a-z ]{0,20}:\s*(?=\S)', '', s)
    s = re.sub(r'(?i)\b(?:and|or|also)\b\s*$', '', s)
    s = re.sub(r'\s+', ' ', s).strip(' \t.;,:§!&')
    # 归一大小写：清洗后小写是词典词、原样不是 ⇒ 取小写（Blot → blot）
    if s and s not in dictw and s.lower() in dictw:
        s = s.lower()
    return s


def is_clean_relation_target(t):
    """这个 target 是否「干净到不该被藏」—— B6 闸 import 这一份，不重写判据。

    2026-12-01：本脚本藏了 156 条（标注残渣 / `偃` 区域词表 / 拼接原行），
    B6 原来只认「方括号不配对」一族 ⇒ 当场报 156 条「误藏」。判据要把
    **有意藏掉的坏数据**与**误藏的干净关系**分开（`clean_wiki_artifacts` 那次同形）。
    """
    t = t or ''
    if '[' in t or ']' in t:
        # 方括号不配对 ＝ 原来的 wiki 残渣族；配对的注记（`[number]`/`[Term?]`/`[6]`）
        # 同样是坏数据。**配对且内容是实词的方括号仍按「干净」处理**，
        # 否则 B6 会把一条真被误藏的干净关系放过去。
        if t.count('[') != t.count(']'):
            return False
        if re.search(r'\[\s*(?:\d|Term\?|number|⇒|=>)', t, re.I):
            return False
        return True
    for s in ('偃', '械', ' · ', 'Thesaurus:', 'See also', 'see also', '⇒', '=>',
              'Category:', '{', '}', '|', ';', 'view map',
              # 2026-12-01 第二批标注族（义项级剩余）
              'more at', 'Wikipedia', 'Appendix:', 'see there for',
              'list of other', 'see list of', 'For a comprehensive list of', 'list of auto parts',
              '#Hyponyms', '#Synonyms', '#English'):
        if s in t:
            return False
    # `A-shaped - B-shaped - …` 这类拼接列表（义项级清洗藏掉的原行）
    if t.count(' - ') >= 3:
        return False
    return True


def is_junk(t):
    if not t:
        return True
    if re.match(r'(?i)^(also|and|or|see|further|note|synonyms?|any from|more at)$', t):
        return True
    if ';' in t and t.lower() != 'tl;dr':
        return True
    if len(t.split()) > 6:          # 整句解释，不是关系词
        return True
    return False


def plan(con):
    dictw = {w for (w,) in con.execute('SELECT word FROM dict')}
    rows = load(con)
    allrows = all_visible(con)
    updates, drops, splits, inserts = {}, [], {}, []
    for rid, wid, w, kind, t, tags, src, src_ref in rows:
        if w == 'soft drink':
            continue                    # 单独处理
        others = {(x[1], x[2], x[3]) for x in allrows if x[0] != rid}
        if rid in MANUAL_DROP:
            drops.append(rid)
            continue
        if ' · ' in t or '|' in t:
            parts = []
            for p in re.split(r'\s*[·|]\s*', t):
                c = clean(p, dictw)
                if not c or is_junk(c) or c == w or c in parts:
                    continue
                parts.append(c)
            splits[rid] = parts
            for c in parts:
                if (wid, kind, c) in others:
                    continue
                others.add((wid, kind, c))
                inserts.append((wid, kind, c, tags, src, src_ref))
            continue
        c = clean(t, dictw)
        if is_junk(c) or c == w or (wid, kind, c) in others:
            drops.append(rid)
        elif c != t:
            updates[rid] = c
            others.add((wid, kind, c))

    # ── soft drink：`偃` 拼接的区域词表 ──
    sd = [r for r in rows if r[2] == 'soft drink' and r[3] == 'synonym']
    salv = set()
    for _rid, _wid, _w, _kind, t, *_ in sd:
        if '偃' not in t:
            continue
        for c in t.split('偃'):
            c = c.strip()
            if c and c != 'soft drink' and c in dictw:
                salv.add(c)
    sd_update = {}
    for word in sorted(salv):
        pick = next(r[0] for r in sd
                    if '偃' in r[4] and word in [x.strip() for x in r[4].split('偃')])
        sd_update[pick] = word
    used = set(sd_update)
    sd_hide = [r[0] for r in sd if r[0] not in used] + [SOFT_DRINK_VIEW_MAP]
    return rows, updates, drops, splits, inserts, sd_update, sd_hide, salv


def report(plan_):
    rows, updates, drops, splits, inserts, sd_update, sd_hide, salv = plan_
    print("═══ 关系 target 清洗计划（词条级）═══")
    print("  命中形状 %d 行 ｜ UPDATE %d ｜ 藏 %d ｜ 拆 %d 行 → 新增 %d 行"
          % (len(rows), len(updates) + len(sd_update), len(drops) + len(sd_hide),
             len(splits), len(inserts)))
    print("\n  UPDATE：")
    for rid, c in sorted(updates.items()):
        print("    %-9d → %s" % (rid, c))
    print("  soft drink 救回 %d 个：" % len(salv), "、".join(sorted(salv)))
    print("  soft drink UPDATE：")
    for rid, c in sorted(sd_update.items()):
        print("    %-9d → %s" % (rid, c))
    print("\n  拆分：")
    for rid, parts in sorted(splits.items()):
        print("    %-9d → %s" % (rid, " · ".join(parts)))
    print("\n  藏起来：%s" % sorted(drops + sd_hide))


def validate(plan_):
    rows, updates, drops, splits, inserts, sd_update, sd_hide, salv = plan_
    bad = []
    if len(rows) != 209:
        bad.append("命中行数变了：%d（计划时 209）" % len(rows))
    if len(updates) != 40 or len(drops) != 49 or len(splits) != 10 or len(inserts) != 66:
        bad.append("普通行的 UPDATE/藏/拆/插变了：%d/%d/%d/%d（计划 40/49/10/66）"
                   % (len(updates), len(drops), len(splits), len(inserts)))
    if len(salv) != 13 or len(sd_update) != 13 or len(sd_hide) != 97:
        bad.append("soft drink 变了：救回 %d / UPDATE %d / 藏 %d（计划 13/13/97）"
                   % (len(salv), len(sd_update), len(sd_hide)))
    for rid, c in list(updates.items()) + list(sd_update.items()):
        if not c.strip():
            bad.append("空 target：%d" % rid)
    return bad


def gates(con, before):
    q = lambda s: con.execute(s).fetchone()[0]
    resid = q("SELECT COUNT(*) FROM sense_relation r WHERE " + ENTRY + " AND "
              "(target LIKE '%偃%' OR target LIKE '% · %' OR target LIKE '%Thesaurus:%' "
              "OR target LIKE '%See also%' OR target LIKE '%⇒%' OR target LIKE '%=>%' "
              "OR target LIKE '%[%' OR target LIKE '%{%' OR target LIKE '%}%' "
              "OR target LIKE '%|%' OR target LIKE '%Category:%')")
    dups = q("SELECT COUNT(*) FROM (SELECT word_id, kind, target FROM sense_relation r "
             "WHERE r.sense_id IS NULL AND r.hidden=0 GROUP BY word_id, kind, target "
             "HAVING COUNT(*)>1)")
    selfref = q("SELECT COUNT(*) FROM sense_relation r JOIN dict d ON d.id=r.word_id "
                "WHERE r.sense_id IS NULL AND r.hidden=0 AND r.target=d.word")
    sd = q("SELECT COUNT(*) FROM sense_relation r JOIN dict d ON d.id=r.word_id "
           "WHERE d.word='soft drink' AND r.sense_id IS NULL AND r.hidden=0 "
           "AND r.kind='synonym' AND r.target NOT LIKE '%偃%'")
    time_n = q("SELECT COUNT(*) FROM sense_relation r JOIN dict d ON d.id=r.word_id "
               "WHERE d.word='time' AND r.sense_id IS NULL AND r.hidden=0")
    checks = [
        ("残渣一条不剩", resid, 0),
        ("同词同类无重复 target", dups, 0),
        ("无自指", selfref, 0),
        ("soft drink 剩 13 条干净近义词", sd, 13),
        ("time 的关系条数没被误伤", time_n, before["time"]),
        ("总行数 +66（拆出来的新行）",
         q("SELECT COUNT(*) FROM sense_relation"), before["rel"] + 66),
    ]
    bad = 0
    for name, got, want in checks:
        ok = got == want
        bad += not ok
        print("   %s %-32s %s / %s" % ("✅" if ok else "🔴", name, format(got, ","), format(want, ",")))
    return bad


def main(run=False):
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    p = plan(con)
    report(p)
    bad = validate(p)
    if bad:
        print("\n🔴 计划核对失败，库不动：")
        for x in bad:
            print("   " + x)
        return 1
    before = {
        "rel": con.execute("SELECT COUNT(*) FROM sense_relation").fetchone()[0],
        "time": con.execute(
            "SELECT COUNT(*) FROM sense_relation r JOIN dict d ON d.id=r.word_id "
            "WHERE d.word='time' AND r.sense_id IS NULL AND r.hidden=0").fetchone()[0],
    }
    con.close()
    if not run:
        print("\n(干跑。加 --run 才写库)")
        return 0

    rows, updates, drops, splits, inserts, sd_update, sd_hide, _ = p
    with dbtool.session("clean-relation-targets",
                        expect={"#sense_relation": +len(inserts)},
                        small=400, rerun=[]) as s:
        for rid, c in list(updates.items()) + list(sd_update.items()):
            s.execute("UPDATE sense_relation SET target=? WHERE id=?", (c, rid))
        for rid in drops + sd_hide:
            s.execute("UPDATE sense_relation SET hidden=1 WHERE id=?", (rid,))
        for wid, kind, c, tags, src, src_ref in inserts:
            s.execute("INSERT INTO sense_relation(word_id, sense_id, kind, target, tags, "
                      "hidden, src, src_ref) VALUES (?, NULL, ?, ?, ?, 0, ?, ?)",
                      (wid, kind, c, tags, src or 'en-edition', src_ref))
        # 拆过的原行藏起来（已在 drops? 不在 —— 这里补上）
        for rid in splits:
            s.execute("UPDATE sense_relation SET hidden=1 WHERE id=?", (rid,))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    print("\n═══ 写后闸 ═══")
    n = gates(con, before)
    con.close()
    return 1 if n else 0


if __name__ == "__main__":
    _sys.exit(main(run="--run" in _sys.argv))
