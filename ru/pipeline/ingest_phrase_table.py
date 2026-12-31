#!/usr/bin/env python3
"""ru 多词表达层：`phrase` / `phrase_gloss`（2026-12-31 五类补齐，照 de/es/ko/vi 模板）。

═══ 数据来源（零 LLM，每条都有源头出处）═══
    A  例句标签 collocation / proverb / saying / idiom（example.tags）：
       带中文 example_gloss 的一并复制进 phrase_gloss。
    R  `sense_relation.kind='proverb'`（旧表已入，保留）：
       词条级谚语，已有中文的继续保留。
    B  本地版 `proverbs` 字段（ru-edition dump，1,132 词条 / 6,056 项 / 6,017 distinct）：
       kind='proverb'，src='kaikki:proverbs'；碎片（单 token / raw_tags 空串）hidden=1。
    C  `dict` 里 pos 含 phrase/proverb 的短语词条：
       按「精确词形 → 小写归一词形 → 屈折表唯一解」连到组成实词（n/v/adj/adv/num/name），
       kind='expression'（含 proverb 则 proverb），src='dict:phrase-entry'；
       中文取该短语词条自己的义项（可见），清洗元描述后写入 phrase_gloss。

五类 kind 值域：collocation / expression / idiom / proverb / saying。
已有行（relation:proverb 8103、example:collocation 862）不重复插入；
新行与已有行同键时，如果已有行缺中文且新来源有中文，补 phrase_gloss。

用法（仓库根）：
    python3 -u ru/pipeline/ingest_phrase_table.py            # 干跑
    python3 -u ru/pipeline/ingest_phrase_table.py --apply
    python3 -u ru/pipeline/ingest_phrase_table.py --verify
"""
import argparse
import collections
import gzip
import json
import re
import sqlite3
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "pipeline"))

import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402
from dbtool import norm_ru                                      # noqa: E402

f = lambda n: format(n, ",")

KINDS = ("collocation", "expression", "idiom", "proverb", "saying")
SRC_A = {"collocation": "example:collocation", "proverb": "example:proverb",
         "idiom": "example:idiom", "saying": "example:saying",
         "expression": "example:expression", "phrase": "example:phrase"}
SRC_B = "kaikki:proverbs"
SRC_C = "dict:phrase-entry"
CONTENT = {"noun", "name", "verb", "adj", "adv", "num"}
META_GLOSS = re.compile(
    r"^.+的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法|"
    r"标准拼写|拼写|另一种拼写|复数|过去式|过去分词|现在分词|比较级|最高级|"
    r"别称|全称|阴性形式|阳性形式|指小形式|表爱形式)$")
META_ALT = re.compile(r"^同[「“\"']")
HAN = re.compile(r"[\u4e00-\u9fff]")
TOK = re.compile(r"[А-Яа-яЁёA-Za-z0-9][А-Яа-яЁёA-Za-z0-9\-]*")

# 独立期望（干跑后填；数据变了先重新量）。
# 2026-12-31 实测：入表后立刻跑 `fixes/dedupe_phrase_cross_kind.py`（删 1,105 跨 kind 重复行），
# 下面 TOTAL 是**去重后的最终态**，NEW 是首次 --apply 的增量（重跑不会再新增）。
EXPECT_NEW_PHRASE = 38624
EXPECT_NEW_GLOSS = 38632
EXPECT_TOTAL_PHRASE = 46484
EXPECT_TOTAL_GLOSS = 46482
EXPECT_TOTAL_BY_KIND = {"collocation": 726, "expression": 36700, "idiom": 14,
                        "proverb": 9030, "saying": 14}
EXPECT_A_NOZH = 0


def clean_text(s):
    return " ".join((s or "").split()).strip()


def gloss_from_text(zh):
    out = []
    for seg in re.split(r"[；;]", zh or ""):
        seg = seg.strip()
        if not seg or META_GLOSS.match(seg) or META_ALT.match(seg) or not HAN.search(seg):
            continue
        if seg not in out:
            out.append(seg)
    return "；".join(out)


def parts_of(pos):
    return set((pos or "").split("/"))


def is_content(pos):
    return bool(parts_of(pos) & CONTENT)


def scan_a(con, existing_info, fill_existing):
    rows, seen, stat = [], set(), Counter()
    q = """SELECT d.id, x.sense_id, COALESCE(x.text_pub, x.text) AS text, x.tags,
                  (SELECT COALESCE(g.text_pub, g.text) FROM example_gloss g
                    WHERE g.example_id = x.id AND g.lang = 'zh') AS zh
             FROM example x JOIN dict d ON d.id = x.word_id
            WHERE x.hidden = 0
              AND (x.tags LIKE '%collocation%' OR x.tags LIKE '%proverb%'
                OR x.tags LIKE '%idiom%' OR x.tags LIKE '%saying%'
                OR x.tags LIKE '%expression%' OR x.tags LIKE '%phrase%')
            ORDER BY x.word_id, x.id"""
    for wid, sid, text, tags, zh in con.execute(q):
        parts = (tags or "").split("|")
        tag = next((p for p in parts if p in SRC_A), None)
        if not tag:
            continue
        kind = "expression" if tag == "phrase" else tag
        t = clean_text(text)
        n = norm_ru(t)
        if not t or not n:
            stat["空例句（跳过）"] += 1
            continue
        key = (wid, kind, n)
        if key in seen:
            stat["同 (词,kind,文本) 重复（合并）"] += 1
            continue
        seen.add(key)
        z = clean_text(zh) or None
        if key in existing_info:
            pid, has_zh = existing_info[key]
            if z and not has_zh:
                fill_existing.append((pid, z, SRC_A[tag]))
                existing_info[key] = (pid, True)
            stat["已在表中（不插）"] += 1
            continue
        rows.append({"word_id": wid, "kind": kind, "text": t, "norm": n,
                     "sense_id": sid, "hidden": 0, "src": SRC_A[tag], "zh": z})
        stat["入表"] += 1
        if z:
            stat["带中文"] += 1
    return rows, stat


def scan_b(con, by_word, existing_info, seen_keys):
    rows, seen, stat = [], {}, Counter()
    rel = {}
    for wid, target, sid in con.execute(
            "SELECT word_id, target, sense_id FROM sense_relation "
            "WHERE kind='proverb' AND sense_id IS NOT NULL"):
        rel.setdefault((wid, norm_ru(target)), sid)
    path = paths.EDITION
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            if '"proverbs"' not in line:
                continue
            try:
                e = json.loads(line)
            except Exception:                              # noqa: BLE001
                continue
            if e.get("lang_code") != "ru":
                continue
            w = (e.get("word") or "").strip()
            hit = by_word.get(w)
            if not hit:
                if e.get("proverbs"):
                    stat["词条不在库里（跳过）"] += len(e.get("proverbs") or [])
                continue
            wid = hit[0]
            for x in e.get("proverbs") or []:
                text = clean_text(x.get("word") or "")
                if not text:
                    stat["空目标（跳过）"] += 1
                    continue
                n = norm_ru(text)
                if not n:
                    stat["空归一（跳过）"] += 1
                    continue
                frag = (" " not in text) or any(
                    not (t or "").strip() for t in (x.get("raw_tags") or []))
                key = (wid, "proverb", n)
                if key in seen:
                    stat["同 (词,kind,目标) 重复（合并）"] += 1
                    if not frag:
                        seen[key]["hidden"] = 0
                    continue
                if key in existing_info or key in seen_keys:
                    stat["已在表中（不插）"] += 1
                    continue
                row = {"word_id": wid, "kind": "proverb", "text": text, "norm": n,
                       "sense_id": rel.get((wid, n)), "hidden": 1 if frag else 0,
                       "src": SRC_B, "zh": None}
                seen[key] = row
                stat["碎片（hidden=1）"] += 1 if frag else 0
                stat["正常"] += 0 if frag else 1
    rows = [r for r in seen.values() if r["hidden"] == 0] + \
           [r for r in seen.values() if r["hidden"] == 1]
    return rows, stat


def scan_c(con, existing_info, fill_existing, seen_keys):
    rows, glosses, stat = [], [], Counter()
    by_exact, by_norm = collections.defaultdict(list), collections.defaultdict(list)
    by_id = {}
    for wid, w, pos, norm in con.execute("SELECT id, word, pos, word_norm FROM dict"):
        by_id[wid] = (w, pos)
        by_exact[w].append((wid, pos))
        by_norm[norm].append((wid, pos))
    q = """
      SELECT d.id, d.word, d.pos,
             (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT COALESCE(g.text_pub, g.text) AS t
                  FROM sense s JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'zh'
                 WHERE s.word_id = d.id AND s.hidden = 0
                   AND TRIM(COALESCE(g.text_pub, g.text)) <> '')) AS zh
        FROM dict d
       WHERE d.pos LIKE '%phrase%' OR d.pos LIKE '%proverb%'
       ORDER BY d.id
    """
    ents = []
    for pid, word, pos, zh in con.execute(q):
        if not (parts_of(pos) & {"phrase", "proverb"}):
            continue
        zh = gloss_from_text(" ".join((zh or "").split()))
        if not zh:
            stat["无中文/只有元描述（跳过）"] += 1
            continue
        ents.append((pid, word, pos, zh))
    tokset = set()
    for _pid, w, _pos, _zh in ents:
        for tok in TOK.findall(w or ""):
            tokset.add(norm_ru(tok))
    emap = {eid: wid for eid, wid in con.execute("SELECT id, word_id FROM entry")}
    formmap = collections.defaultdict(set)
    for form, eid in con.execute("SELECT form, entry_id FROM inflection"):
        nf = norm_ru(form or "")
        if nf in tokset:
            wid = emap.get(eid)
            if wid is not None:
                formmap[nf].add(wid)
    for pid, word, pos, zh in ents:
        linked = []
        for tok in TOK.findall(word or ""):
            tn = norm_ru(tok)
            if not tn:
                continue
            cand = {wid for wid, p2 in by_exact.get(tok, [])
                    if wid != pid and is_content(p2)}
            how = "精确词形"
            if len(cand) > 1:
                stat["精确词形多义（跳过）"] += 1
                continue
            if not cand:
                cand = {wid for wid, p2 in by_norm.get(tn, [])
                        if wid != pid and is_content(p2)}
                how = "归一词形"
                if len(cand) > 1:
                    stat["归一词形多义（跳过）"] += 1
                    continue
            if not cand:
                cand = {wid for wid in formmap.get(tn, set())
                        if wid != pid and is_content(by_id.get(wid, ("", ""))[1])}
                how = "屈折唯一"
                if len(cand) > 1:
                    stat["屈折多义（跳过）"] += 1
                    continue
            if len(cand) == 1:
                wid = next(iter(cand))
                if wid not in linked:
                    linked.append(wid)
                stat[how] += 1
        if not linked:
            stat["没有实词落点（跳过）"] += 1
            continue
        kind = "proverb" if "proverb" in parts_of(pos) else "expression"
        norm = norm_ru(word)
        for wid in linked:
            key = (wid, kind, norm)
            if key in existing_info:
                pid0, has_zh = existing_info[key]
                if zh and not has_zh:
                    fill_existing.append((pid0, zh, SRC_C))
                    existing_info[key] = (pid0, True)
                stat["与已有行重复（补 gloss）"] += 1
                continue
            if key in seen_keys:
                stat["与新行重复（跳过插入）"] += 1
                continue
            seen_keys.add(key)
            rows.append({"word_id": wid, "kind": kind, "text": clean_text(word),
                         "norm": norm, "sense_id": None, "hidden": 0,
                         "src": SRC_C, "zh": zh})
            glosses.append(key)
            stat["入表"] += 1
    return rows, glosses, stat


def existing_state(con):
    rows = con.execute(
        "SELECT p.id, p.word_id, p.kind, p.text_norm, "
        "EXISTS(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=p.id AND g.lang='zh') "
        "FROM phrase p").fetchall()
    info = {(w, k, n): (pid, bool(has)) for pid, w, k, n, has in rows}
    maxrank = dict(con.execute("SELECT word_id, MAX(rank) FROM phrase GROUP BY word_id"))
    return info, maxrank


def verify(con):
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok &= good
        fmt = lambda x: f"{x:,}" if isinstance(x, int) else str(x)
        print("   %s %-52s %9s  期望 %s"
              % ("✓" if good else "🔴", name, fmt(got), fmt(want)))

    print("\n═══ 写后核对 ═══")
    tabs = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not {"phrase", "phrase_gloss"} <= tabs:
        print("   🔴 没有 phrase / phrase_gloss 表")
        return False
    n_phrase = con.execute("SELECT COUNT(*) FROM phrase").fetchone()[0]
    n_gloss = con.execute("SELECT COUNT(*) FROM phrase_gloss").fetchone()[0]
    check("phrase 总行数", n_phrase, EXPECT_TOTAL_PHRASE or 0)
    check("phrase_gloss 总行数", n_gloss, EXPECT_TOTAL_GLOSS or 0)
    kinds = dict(con.execute("SELECT kind, COUNT(*) FROM phrase GROUP BY kind"))
    print("   kind 分布：", kinds)
    print("   src 分布：", dict(con.execute("SELECT src, COUNT(*) FROM phrase GROUP BY src")))
    check("kind 值域外的行",
          con.execute("SELECT COUNT(*) FROM phrase WHERE kind NOT IN (%s)"
                      % ",".join("?" * len(KINDS)), KINDS).fetchone()[0], 0)
    check("text_norm 为空的行",
          con.execute("SELECT COUNT(*) FROM phrase WHERE text_norm IS NULL OR text_norm=''"
                      ).fetchone()[0], 0)
    bad = [(t, n) for t, n in con.execute("SELECT text, text_norm FROM phrase")
           if norm_ru(t) != n]
    check("text_norm 与 norm_ru 不一致", len(bad), 0)
    check("phrase_gloss 孤儿行",
          con.execute("SELECT COUNT(*) FROM phrase_gloss g LEFT JOIN phrase p ON p.id=g.phrase_id "
                      "WHERE p.id IS NULL").fetchone()[0], 0)
    check("A 行没有中文的行",
          con.execute("SELECT COUNT(*) FROM phrase p WHERE p.src LIKE 'example:%' AND NOT EXISTS "
                      "(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=p.id AND g.lang='zh')"
                      ).fetchone()[0], EXPECT_A_NOZH if EXPECT_A_NOZH is not None else -1)
    check("C 行没有中文的行",
          con.execute("SELECT COUNT(*) FROM phrase p WHERE p.src='%s' AND NOT EXISTS "
                      "(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=p.id AND g.lang='zh')"
                      % SRC_C).fetchone()[0], 0)
    if EXPECT_TOTAL_BY_KIND is not None:
        check("kind 分布", tuple(sorted(kinds.items())),
              tuple(sorted(EXPECT_TOTAL_BY_KIND.items())))
    if bad:
        print("       例：", bad[:3])
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--verify", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    if a.verify:
        return 0 if verify(con) else 1

    existing_info, maxrank = existing_state(con)
    print("■ 现有 phrase：%s 行；已有 gloss：%s"
          % (f(len(existing_info)),
             f(con.execute("SELECT COUNT(*) FROM phrase_gloss WHERE lang='zh'").fetchone()[0])))
    by_word = {}
    for i, w, p in con.execute("SELECT id, word, pos FROM dict"):
        by_word.setdefault(w, (i, p))

    fill_existing = []
    a_rows, astat = scan_a(con, existing_info, fill_existing)
    seen_keys = {(w, k, n) for w, k, n in existing_info}
    seen_keys.update((r["word_id"], r["kind"], r["norm"]) for r in a_rows)
    c_rows, c_gloss_keys, cstat = scan_c(con, existing_info, fill_existing, seen_keys)
    b_rows, bstat = scan_b(con, by_word, existing_info, seen_keys)
    all_rows = a_rows + c_rows + b_rows

    print("\n■ A（例句标签）")
    for k, v in astat.most_common():
        print("   %-40s %8s" % (k, f(v)))
    print("   → 新增 %s 行（带中文 %s）"
          % (f(len(a_rows)), f(sum(1 for r in a_rows if r["zh"]))))

    print("\n■ C（dict 短语词条 → 组成实词）")
    for k, v in cstat.most_common():
        print("   %-40s %8s" % (k, f(v)))
    print("   → 新增 %s 行（带中文 %s）" % (f(len(c_rows)), f(len(c_gloss_keys))))

    print("\n■ B（本地版 proverbs 字段）")
    for k, v in bstat.most_common():
        print("   %-40s %8s" % (k, f(v)))
    print("   → 新增 %s 行（hidden %s）"
          % (f(len(b_rows)), f(sum(1 for r in b_rows if r["hidden"]))))

    next_rank = dict(maxrank)
    for r in all_rows:
        w = r["word_id"]
        r["rank"] = next_rank.get(w, 0) + 1
        next_rank[w] = r["rank"]
    gloss_new = []
    for r in a_rows:
        if r["zh"]:
            gloss_new.append((r["word_id"], r["kind"], r["norm"], r["zh"], r["src"]))
    for r in c_rows:
        if r["zh"]:
            gloss_new.append((r["word_id"], r["kind"], r["norm"], r["zh"], r["src"]))
    print("\n■ 合计：新增 phrase %s 行（A %s / C %s / B %s）；新增 gloss %s 行（新行 %s ＋ 补已有 %s）"
          % (f(len(all_rows)), f(len(a_rows)), f(len(c_rows)), f(len(b_rows)),
             f(len(gloss_new) + len(fill_existing)), f(len(gloss_new)), f(len(fill_existing))))
    print("   kind 分布（新）：", dict(Counter(r["kind"] for r in all_rows)))
    print("   src 分布（新）：", dict(Counter(r["src"] for r in all_rows)))

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    if None in (EXPECT_NEW_PHRASE, EXPECT_NEW_GLOSS, EXPECT_TOTAL_PHRASE, EXPECT_TOTAL_GLOSS):
        print("🔴 期望还没量 —— 先干跑再填。", file=sys.stderr)
        con.close()
        return 1
    if (len(all_rows), len(gloss_new) + len(fill_existing)) != (EXPECT_NEW_PHRASE, EXPECT_NEW_GLOSS):
        print("🔴 实测新增（phrase %s / gloss %s）与期望（%s/%s）不符"
              % (len(all_rows), len(gloss_new) + len(fill_existing),
                 EXPECT_NEW_PHRASE, EXPECT_NEW_GLOSS), file=sys.stderr)
        con.close()
        return 1
    con.close()

    with dbtool.session("ru-phrase-ingest-v2",
                        expect={"#phrase": len(all_rows),
                                "#phrase_gloss": len(gloss_new) + len(fill_existing)},
                        small=len(all_rows) + 2 * (len(gloss_new) + len(fill_existing)) + 500,
                        invalidates=[]) as s:
        for (pid, zh, src) in fill_existing:
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", (pid, zh, src))
        ids = {}
        for r in all_rows:
            cur = s.execute(
                "INSERT INTO phrase (word_id, sense_id, text, rank, src, text_norm, kind, hidden) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (r["word_id"], r["sense_id"], r["text"], r["rank"], r["src"], r["norm"],
                 r["kind"], r["hidden"]))
            ids[(r["word_id"], r["kind"], r["norm"])] = cur.lastrowid
        for wid, kind, norm, zh, src in gloss_new:
            pid = ids.get((wid, kind, norm))
            if not pid:
                continue
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", (pid, zh, src))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    ok = verify(con)
    con.close()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
