#!/usr/bin/env python3
"""P2-en：把 en 的固定表达灌进 `phrase` 表（2026-12-11，照五门模板）。

════ en 的现场（2026-12-11 实测）════
· `collocation` / `collocation_gloss` 是**空表**（0 行），从来没被读过。
· A 例句标签 **7,332 行**，7,316 有中文；按展示层 `splitColloc()` 拆分后入表。
· B **没有**：英文版 kaikki 切片里没有 expressions/proverbs（十门里唯一没有 B 的）。
· C 词头级短语词条 **7,679 条**（`pos='phrase'` 4,741 + `prep_phrase` 2,938），
  **7,675 有中文**（99.95%）⇒ 入表后基本不需要翻译。

════ A 的清洗（en 比 fr 脏）════
en 的 `collocation` 标签把**整句例句**也标进来了：
`The police took his fingerprints.`、`You can take the boy out of the country…`
⇒ 入表前过滤（判据写在 `a_is_phrase`，样本可复核）：
  · 不问号/感叹号；· 长度 ≤60；· 不含句内句号（`. `）；
  · 首词大写且是句子开头词（the/a/an/you/i/they/…）⇒ 丢。
拆句规则逐字复刻 `splitColloc()`，`/` 归一成 ` / `（`normCollocSlash`）。

用法（在 en/ 目录下；先跑 `scripts/rename_phrase_tables.py --lang en`）：
    python3 -u pipeline/ingest_phrase_table.py            # 干跑
    python3 -u pipeline/ingest_phrase_table.py --apply
    python3 -u pipeline/ingest_phrase_table.py --verify
"""
import argparse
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

import dbtool   # noqa: E402
import paths    # noqa: E402
from word_norm import norm_en as unaccent      # noqa: E402（en 的归一口径）
sys.path.insert(0, str(ROOT.parent / "scripts"))
from phrase_variant import variant_rows as variant_rows_impl   # noqa: E402

opener = lambda p: (gzip.open(p, "rt", encoding="utf-8")
                    if str(p).endswith(".gz") else open(p, encoding="utf-8"))

f = lambda n: format(n, ",")

SRC_C = "dict:phrase-entry"
SRC_A = {"collocation": "example:collocation", "proverb": "example:proverb",
         "idiom": "example:idiom", "saying": "example:saying",
         "expression": "example:expression", "phrase": "example:phrase"}

FUNCTION = {"art", "article", "pron", "pronoun", "prep", "preposition",
            "conj", "conjunction", "det", "determiner", "part", "particle",
            "intj", "interjection", "num", "numeral", "punct", "symbol",
            "prefix", "suffix", "interfix", "adposition", "contraction"}
# 英语功能词：短语里不连到它们的词条页。
# 判据按含义（冠词/代词/介词/连词/否定/助动词/系动词/小品词），词表兜住高频形。
STOP = set("""
a an the this that these those
i me my mine myself you your yours yourself he him his himself
she her hers herself it its itself we us our ours ourselves
they them their theirs themselves one someone anyone everyone nobody
of to in on at by for with from into onto upon within without about across
after against along among around before behind below beneath beside between
beyond during except inside near off out outside over past since through
toward towards under until up via
and or but nor so yet as than then because if while when where why how
who whom whose which what whether
not no never
is are was were be been being am
do does did done doing
have has had having
will would can could shall should may might must
there here also just only very too more most less least
all any some each every both either neither another such own same
one's don't doesn't didn't isn't aren't wasn't weren't can't cannot
won't wouldn't shouldn't couldn't mustn't i'm i've i'll i'd
you're you've you'll you'd he's she's it's we're they're that's
there's who's what's
""".split())
PUNCT = ".,;:!?()[]{}\"'’‘“”–—…"

# C 的词条词性集合（normal / variant 共用；变体继承也要求本体在这一集合里）。
C_POS = ('phrase', 'prep_phrase', 'proverb', 'idiom')

# B 的独立期望（en 没有 B，留 0 让闸能红）。
EXPECT_B = 0
EXPECT_C = 15_187
EXPECT_A = 7_538
EXPECT_GLOSS = 22_712
# A 行里 13 条源例句本身没有中文（独立期望；可翻译，也可以留空）。
EXPECT_A_NOZH = 13


def word_map(con):
    by_word, by_lower, by_norm = {}, {}, {}
    for i, w, p in con.execute("SELECT id, word, pos FROM dict"):
        by_word.setdefault(w, (i, p))
        by_lower.setdefault(w.lower(), (i, p))
    for i, w, p, n in con.execute("SELECT id, word, pos, word_norm FROM dict"):
        by_norm.setdefault(n, (i, p))
    return by_word, by_lower, by_norm


# ══ A 的拆分：逐字复刻 apps/web/src/App.tsx 的 `splitColloc()` ══
EN_COLLOC_FUNCTION_WORDS = set(
    "a an the of to in on at by for with from and or but as that this these those "
    "i you he she it we they me him her us them my your his its our their "
    "is are was were be been being am do does did have has had "
    "will would can could shall should may might must not no so yet than then "
    "there here who whom whose which what when where why how".split())


def colloc_norm(w):
    return re.sub(r"[^a-z0-9]", "", w.lower())


def parallel_list(segs):
    words = [s.split() for s in segs]
    if segs and all(len(w) == 1 for w in words):
        return True
    for pos in range(max(map(len, words)) if words else 0):
        tok = words[0][pos] if pos < len(words[0]) else None
        if not tok or colloc_norm(tok) in EN_COLLOC_FUNCTION_WORDS:
            continue
        if all(pos < len(w) and colloc_norm(w[pos]) == colloc_norm(tok) for w in words):
            return True
    return False


def split_colloc(text, zh):
    text = " ".join((text or "").split())
    ts = [t.strip() for t in re.split(r"\s*[;；]\s*", text) if t.strip()]
    if len(ts) <= 1:
        cs = [t.strip() for t in re.split(r"\s*[,，]\s*", text) if t.strip()]
        ts = cs if (len(cs) > 1 and not re.search(r"[.!?]\s*$", text)
                    and parallel_list(cs)) else []
    if len(ts) <= 1:
        return [(text, zh)]
    zs = [t.strip() for t in re.split(r"\s*[；;，、]\s*", zh or "") if t.strip()]
    if len(zs) != len(ts):
        return [(text, zh)]
    return list(zip(ts, zs))


# `normCollocSlash`：`/` 前后各一个空格（展示层 2026-12-03 定的归一化）。
SLASH = re.compile(r"\s*/\s*")
A_TAIL = re.compile(r"[.!?。！？]+$")
A_OPENERS = {"the", "a", "an", "you", "i", "he", "she", "it", "we", "they",
             "this", "that", "these", "those", "my", "your", "his", "her",
             "our", "their", "there", "here", "what", "how", "why", "when",
             "where", "who", "chat"}
A_MAX_LEN = 60


def clean_a_text(t):
    t = " ".join((t or "").split()).strip()
    t = SLASH.sub(" / ", t)
    return A_TAIL.sub("", t).strip()


def a_is_phrase(t):
    if not t or " " not in t:
        return False
    if re.search(r"[?!]", t):
        return False
    if ". " in t:
        return False
    if len(t) > A_MAX_LEN:
        return False
    first = t.split()[0]
    if first[:1].isupper() and first.lower().strip(".,;:") in A_OPENERS:
        return False
    return True


def scan_a(con, by_word):
    rows, seen, stat = [], set(), Counter()
    q = """SELECT e.word, e.sense_id, e.text, e.tags,
                  (SELECT text FROM example_gloss g
                    WHERE g.example_id=e.id AND g.lang='zh') AS zh
             FROM example e
            WHERE e.tags LIKE 'collocation%' OR e.tags LIKE 'proverb%'
               OR e.tags LIKE 'idiom%' OR e.tags LIKE 'saying%'
               OR e.tags LIKE 'expression%' OR e.tags LIKE 'phrase%'"""
    for word, sid, text, tags, zh in con.execute(q):
        hit = by_word.get(word)
        if not hit:
            stat["例句词头不在库里（跳过）"] += 1
            continue
        wid = hit[0]
        tag = (tags or "").split("|")[0]
        kind = {"phrase": "expression"}.get(tag, tag)
        for piece, z in split_colloc(text, zh):
            t = clean_a_text(piece)
            if not t:
                stat["空例句（跳过）"] += 1
                continue
            if not a_is_phrase(t):
                stat["整句/残渣（跳过）"] += 1
                continue
            norm = unaccent(t)
            key = (wid, kind, norm)
            if key in seen:
                stat["同 (词,kind,目标) 重复（合并）"] += 1
                continue
            seen.add(key)
            rows.append({"word_id": wid, "kind": kind, "text": t, "norm": norm,
                         "sense_id": sid, "hidden": 0,
                         "src": SRC_A.get(tag, "example:" + tag), "note": "",
                         "zh": (z or "").strip() or None})
            stat["入表"] += 1
    return rows, stat


def scan_b(con, by_word):
    """en 没有 B 字段（本地版与英文版切片都没有）。"""
    return [], Counter()


META_GLOSS = re.compile(r"^.+的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法|标准拼写|拼写|另一种拼写|复数|过去式|过去分词|现在分词|比较级|最高级|别称|全称)$")
META_GLOSS_ALT = re.compile(r"^同[“\"']")
HAN = re.compile(r"[一-鿿]")


def gloss_from_text(zh):
    out = []
    for seg in re.split(r"[；;]", zh or ""):
        seg = seg.strip()
        if not seg or META_GLOSS.match(seg) or META_GLOSS_ALT.match(seg) or not HAN.search(seg):
            continue
        # 英文释义当中文用的残渣：拉丁字母多而汉字极少（`close only counts … 的异体` 那种）。
        if len(re.findall(r"[A-Za-z]", seg)) > 10 and len(re.findall(r"[\u4e00-\u9fff]", seg)) < 3:
            continue
        if seg not in out:
            out.append(seg)
    return "；".join(out)


def is_function_word(word, pos):
    if (word or "").lower() in STOP:
        return True
    parts = [p for p in (pos or "").split("/") if p]
    if not parts:
        return True
    return all(p in FUNCTION for p in parts)


def tokens_of(text):
    out = []
    for t in text.split():
        t = t.strip(PUNCT)
        if t:
            out.append(t)
    return out


def scan_c(con, by_word, by_lower, by_norm, existing):
    rows, glosses, stat = [], [], Counter()
    q = f"""
      SELECT d.id, d.word, d.pos,
             (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT g.text AS t
                  FROM sense s JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'zh'
                 WHERE s.word_id = d.id AND g.text <> '')) AS zh
        FROM dict d WHERE d.pos IN {C_POS} ORDER BY d.id
    """
    for pid, word, pos, zh in con.execute(q):
        if not zh:
            stat["无中文（跳过）"] += 1
            continue
        zh = gloss_from_text(" ".join(zh.split()))
        if not zh:
            stat["只有元描述（跳过）"] += 1
            continue
        kind = "proverb" if pos == "proverb" else "expression"
        norm = unaccent(word)
        toks = tokens_of(word)
        if len(toks) < 2:
            stat["单 token 短语（不连）"] += 1
            continue
        linked = set()
        for t in toks:
            hit = by_word.get(t) or by_lower.get(t.lower()) or by_norm.get(unaccent(t))
            if not hit:
                stat["token 不在库里"] += 1
                continue
            tid, tpos = hit
            if tid == pid:
                continue
            if is_function_word(t, tpos):
                stat["功能词（不连）"] += 1
                continue
            linked.add(tid)
        for tid in linked:
            rows.append({"word_id": tid, "kind": kind, "text": word, "norm": norm,
                         "sense_id": None, "hidden": 0, "src": SRC_C, "note": "",
                         "zh": zh})
            glosses.append({"key": (tid, kind, norm), "zh": zh})
    out = []
    seen = set()
    for r in rows:
        key = (r["word_id"], r["kind"], r["norm"])
        if key in existing or key in seen:
            stat["与现有行重复（跳过插入）"] += 1
            continue
        seen.add(key)
        out.append(r)
    uniq, gk = [], set()
    for g in glosses:
        if g["key"] in gk:
            continue
        gk.add(g["key"])
        uniq.append(g)
    return out, uniq, stat


def migrate(s):
    cols = {r[1] for r in s.conn.execute("PRAGMA table_info(phrase)")}
    added = []
    if "kind" not in cols:
        s.execute("ALTER TABLE phrase ADD COLUMN kind TEXT NOT NULL DEFAULT 'collocation'")
        added.append("kind")
    if "hidden" not in cols:
        s.execute("ALTER TABLE phrase ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0")
        added.append("hidden")
    s.execute("UPDATE phrase SET hidden=1 WHERE src='llm:doubao'")
    s.execute("CREATE INDEX IF NOT EXISTS idx_phrase_word_kind ON phrase(word_id, kind)")
    return added


def existing_state(con):
    cols = {r[1] for r in con.execute("PRAGMA table_info(phrase)")}
    if "kind" in cols:
        rows = con.execute("SELECT id, word_id, kind, text_norm, src FROM phrase").fetchall()
    else:
        rows = [(i, w, "collocation", n, s) for i, w, n, s in
                con.execute("SELECT id, word_id, text_norm, src FROM phrase")]
    existing = {(w, k, n): i for i, w, k, n, _ in rows}
    src_of = {i: (s or "") for i, _, _, _, s in rows}
    maxrank = dict(con.execute("SELECT word_id, MAX(rank) FROM phrase GROUP BY word_id"))
    return existing, src_of, maxrank, cols


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--verify", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    if a.verify:
        return verify(con)

    by_word, by_lower, by_norm = word_map(con)
    existing, src_of, maxrank, cols = existing_state(con)
    print("■ 现有 phrase：%s 行；已有列 %s" % (f"{len(existing):,}", ",".join(sorted(cols))))

    a_rows, astat = scan_a(con, by_word)
    print("\n■ A（例句标签，按 splitColloc 拆分 + 整句过滤）")
    for k, v in astat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 候选 %s 行（带中文 %s）"
          % (f"{len(a_rows):,}", f"{sum(1 for r in a_rows if r['zh']):,}"))

    b_rows, bstat = scan_b(con, by_word)
    print("\n■ B：en 没有 B 字段 → 0 行")

    existing_c = dict(existing)
    for r in a_rows:
        existing_c.setdefault((r["word_id"], r["kind"], r["norm"]), None)
    for r in b_rows:
        existing_c.setdefault((r["word_id"], r["kind"], r["norm"]), None)
    c_rows, c_gloss, cstat = scan_c(con, by_word, by_lower, by_norm, existing_c)
    print("\n■ C（词典里的短语词条 → 组成词）")
    for k, v in cstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))

    # 2026-12-14：元描述变体（`… 的异体/缩写`）继承本体中文后再入表。
    taken_pairs = {(w, n) for (w, _k, n) in existing}
    for r in c_rows:
        taken_pairs.add((r["word_id"], r["norm"]))
    v_rows, v_gloss, vstat = variant_rows_impl(
        con, by_word=by_word, by_lower=by_lower, by_norm=by_norm,
        existing=existing, taken_pairs=taken_pairs, pos_set=C_POS,
        norm=unaccent, gloss_fn=gloss_from_text,
        tokens_fn=tokens_of, is_func_fn=is_function_word)
    print("\n■ C-变体（元描述 → 本体中文）")
    for k, v in vstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（全部带继承中文）" % f"{len(v_rows):,}")
    c_rows += v_rows
    c_gloss += v_gloss
    print("   C 合计 %s 行（带中文 %s）" % (f"{len(c_rows):,}", f"{len(c_gloss):,}"))

    a_new = []
    for r in a_rows:
        key = (r["word_id"], r["kind"], r["norm"])
        if key in existing:
            continue
        a_new.append(r)

    all_rows = a_new + b_rows + c_rows
    next_rank = dict(maxrank)
    for r in all_rows:
        w = r["word_id"]
        r["rank"] = next_rank.get(w, 0) + 1
        next_rank[w] = r["rank"]
    n_gloss = len(c_gloss) + sum(1 for r in a_new if r["zh"])
    print("\n■ 合计：新行 %s（A %s / B %s / C %s），gloss 写入候选 %s"
          % (f"{len(all_rows):,}", f"{len(a_new):,}", f"{len(b_rows):,}",
             f"{len(c_rows):,}", f"{n_gloss:,}"))
    print("   kind 分布：", dict(Counter(r["kind"] for r in all_rows)))
    print("   src 分布：", dict(Counter(r["src"] for r in all_rows)))

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    if None in (EXPECT_B, EXPECT_C, EXPECT_A, EXPECT_GLOSS, EXPECT_A_NOZH):
        print("🔴 期望还没量 —— 先干跑，把数字填回来。", file=sys.stderr)
        con.close()
        return 1
    if (len(b_rows), len(c_rows), len(a_new), n_gloss) != (EXPECT_B, EXPECT_C, EXPECT_A, EXPECT_GLOSS):
        print("🔴 实测（B %s / C %s / A %s / gloss %s）与独立期望（%s / %s / %s / %s）不符"
              " —— 数据变了，先重新量。"
              % (len(b_rows), len(c_rows), len(a_new), n_gloss,
                 EXPECT_B, EXPECT_C, EXPECT_A, EXPECT_GLOSS), file=sys.stderr)
        con.close()
        return 1
    con.close()

    with dbtool.session("en-phrase-ingest",
                        expect={"#phrase": len(all_rows),
                                "#phrase_gloss": n_gloss}) as s:
        added = migrate(s)
        print("■ 加列：", added or "（已存在）")
        ids = {}
        for r in all_rows:
            cur = s.execute(
                "INSERT INTO phrase (word_id, sense_id, text, rank, src, text_norm, kind, hidden) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (r["word_id"], r["sense_id"], r["text"], r["rank"], r["src"], r["norm"],
                 r["kind"], r["hidden"]))
            ids[(r["word_id"], r["kind"], r["norm"])] = cur.lastrowid
        for g in c_gloss:
            cid = ids.get(g["key"]) or existing.get(g["key"])
            if not cid:
                continue
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)",
                      (cid, g["zh"], g.get("src", SRC_C)))
        for r in a_rows:
            if not r["zh"]:
                continue
            cid = ids.get((r["word_id"], r["kind"], r["norm"]))
            if not cid:
                continue
            s.execute("INSERT OR REPLACE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", (cid, r["zh"], r["src"]))

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    ok = verify(con)
    con.close()
    return 0 if ok else 1


def verify(con):
    ok = True

    def check(name, got, want):
        nonlocal ok
        good = got == want
        ok &= good
        print("   %s %-56s %10s  期望 %s" % ("✓" if good else "🔴", name, f"{got:,}", f"{want:,}"))

    print("\n═══ 写后核对 ═══")
    cols = {r[1] for r in con.execute("PRAGMA table_info(phrase)")}
    if "kind" not in cols:
        print("   🔴 表里没有 kind 列")
        return False
    print("   kind 分布：", dict(con.execute("SELECT kind, COUNT(*) FROM phrase GROUP BY kind")))
    print("   src 分布：", dict(con.execute("SELECT src, COUNT(*) FROM phrase GROUP BY src")))
    check("可见的 LLM 行（必须 0）",
          con.execute("SELECT COUNT(*) FROM phrase WHERE src='llm:doubao' AND hidden=0").fetchone()[0], 0)
    check("kind 值域外的行",
          con.execute("SELECT COUNT(*) FROM phrase WHERE kind NOT IN "
                      "('collocation','expression','idiom','proverb','saying')").fetchone()[0], 0)
    check("text_norm 为空的行",
          con.execute("SELECT COUNT(*) FROM phrase WHERE text_norm IS NULL OR text_norm=''").fetchone()[0], 0)
    bad = [(t, n) for t, n in con.execute("SELECT text, text_norm FROM phrase")
           if unaccent(t) != n]
    check("text_norm 与 unaccent 不一致", len(bad), 0)
    check("C 行没有中文的行",
          con.execute("""SELECT COUNT(*) FROM phrase c WHERE c.src='dict:phrase-entry'
             AND NOT EXISTS(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')"""
                      ).fetchone()[0], 0)
    check("A 行没有中文的行（独立期望）",
          con.execute("""SELECT COUNT(*) FROM phrase c WHERE c.src LIKE 'example:%'
             AND NOT EXISTS(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')"""
                      ).fetchone()[0], EXPECT_A_NOZH)
    check("(word_id, rank) 重复（唯一约束应已拦住）",
          con.execute("SELECT COUNT(*) FROM (SELECT word_id, rank FROM phrase "
                      "GROUP BY 1,2 HAVING COUNT(*)>1)").fetchone()[0], 0)
    print("\n   抽样（A/C）：")
    for r in con.execute("""SELECT d.word, c.kind, c.src, c.text,
               (SELECT text FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')
          FROM phrase c JOIN dict d ON d.id=c.word_id
         WHERE c.hidden=0 ORDER BY RANDOM() LIMIT 12"""):
        print("     %-14s %-11s %-20s %-38s %s" % (r[0], r[1], r[2], r[3][:38], (r[4] or "")[:26]))
    print("\n%s" % ("✓ 全过" if ok else "🔴 有核对未通过"))
    return ok


if __name__ == "__main__":
    sys.exit(main())
