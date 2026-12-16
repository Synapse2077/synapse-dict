#!/usr/bin/env python3
"""P2-ja：把 ja 的固定表达灌进 `phrase` 表（照 de/pt/fr/it/es 模板）。

════ 与其它门的差异 ════
· ja 的旧 `collocation` 表是空的、表名还是 `collocation`/`collocation_gloss`，
  列也缺 `text_norm` / `kind` / `hidden`。本脚本一并做改名 + 加列（整库备份）。
· B 字段只收 **`phrases`**（成句），不收 `proverbs`（日语版的 `proverbs` 是熟语/
  复合词，已在 `sense_relation` 里归到 `derived`），也不收 `collocations`
  （那个字段装的是搭配词/人名/碎片，不是成形的短语）。
  `phrases` 里 66 条带 `^(（あ）)` / `（かばね）` 注音，入表前清洗；
  长度 ≤2 的 72 条碎片先入库标 `hidden=1`，不删。
· C 信号是 `dict.pos='prov'` 的 311 条短语词条（298 条有中文）；日语没有空格，
  连接组成词用 MeCab + ipadic 分词（只取名词/动词/形容词/副词，排除助词、助动词、
  形式名词、数词、接尾等），再按词形/词元查 `dict`。
  （MeCab 与 ipadic 由 wordfreq 的日语分词依赖提供；缺了就直接报错，不静默退化。）
· A 信号是例句标签：26 条 collocation + 1 条 proverb，全部有中文。
· 免费中文：B 行文本（清洗后）与 `dict` 里某个词头完全相同、该词头有中文义项时，
  直接复制进 `phrase_gloss`（不改写；元描述由 `gloss_from_text` 丢掉）。

════ 表结构（只动 ja）════
`collocation` → `phrase`、`collocation_gloss` → `phrase_gloss`（列 `collocation_id`
→ `phrase_id`）；加 `text_norm` / `kind` / `hidden` 三列；`UNIQUE(word_id, rank)` 不动。
索引按 `scripts/rename_phrase_tables.py` 重建为 `idx_phrase_*`。

用法（在 ja/ 目录下）：
    python3 -u pipeline/ingest_phrase_table.py            # 干跑
    python3 -u pipeline/ingest_phrase_table.py --apply
    python3 -u pipeline/ingest_phrase_table.py --verify
"""
import argparse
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
from build import norm_ja      # noqa: E402

try:
    import MeCab
    import ipadic
except ImportError as e:  # noqa: BLE001
    raise SystemExit("🔴 缺 MeCab/ipadic（wordfreq 的日语分词依赖）：%s" % e)

def opener(p):
    return open(p, encoding="utf-8")

f = lambda n: format(n, ",")

# B：只认 phrases。proverbs（熟語）与 collocations（搭配词混装）有意不收。
FIELDS = {"phrases": "expression"}
SRC_B = {"expression": "kaikki:phrases"}
SRC_C = "dict:phrase-entry"
SRC_A = {"collocation": "example:collocation", "proverb": "example:proverb",
         "idiom": "example:idiom", "saying": "example:saying",
         "expression": "example:expression", "phrase": "example:phrase"}
C_POS = ("phrase", "prov", "exp")

# 独立期望（干跑测得，写死在 apply 里；数据变了先重新量）。
EXPECT_B = 2_748      # 含 hidden 碎片 73
EXPECT_C = 891
EXPECT_A = 27
EXPECT_GLOSS = 2_023  # A 27 + B 免费 1,105 + C 891
EXPECT_A_NOZH = 0

CARET = re.compile(r"\^\(（[^）]*）\)")
RUBY_FW = re.compile(r"([一-鿿々〆ヶ])（([ぁ-ゖァ-ヺー]+)）")
RUBY_HW = re.compile(r"([一-鿿々〆ヶ])\(([ぁ-ゖァ-ヺー]+)\)")
JA_CHAR = re.compile(r"[ぁ-ゖァ-ヺ一-鿿々〆ヶー]")
META_GLOSS = re.compile(
    r"^.+的(异体形式|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法)$")


def clean_ja_phrase(raw):
    """入表前展示清洗：去 `^(（…）)` 标记、去汉字后的全/半角假名注音。
    只改展示文本，不改源头 dump；`夜の帳(帷)`（括号内是汉字异写）保留原样。"""
    s = (raw or "").strip()
    s = CARET.sub("", s)
    prev = None
    while prev != s:
        prev = s
        s = RUBY_FW.sub(r"\1", s)
        s = RUBY_HW.sub(r"\1", s)
    return s.strip()


def is_fragment(text):
    return (not text) or len(text) <= 2 or not JA_CHAR.search(text) \
        or bool(re.search(r"[\[\]{}<>|^]", text)) or "\n" in text


def gloss_from_text(zh):
    out = []
    for seg in re.split(r"[；;]", zh or ""):
        seg = seg.strip()
        if not seg or META_GLOSS.match(seg):
            continue
        if seg not in out:
            out.append(seg)
    return "；".join(out)


def word_map(con):
    by_word, by_norm = {}, {}
    for i, w, p, n in con.execute("SELECT id, word, pos, word_norm FROM dict"):
        by_word.setdefault(w, (i, p))
        by_norm.setdefault(n, (i, p))
    return by_word, by_norm


def dict_zh_map(con):
    """dict 词头 → 可用的中文释义（精确文本匹配用，免费来源）。"""
    raw = {}
    for w, text in con.execute("""
        SELECT d.word, g.text
          FROM dict d JOIN sense s ON s.word_id=d.id
          JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
         WHERE g.text IS NOT NULL AND TRIM(g.text)<>''"""):
        raw.setdefault(w, []).append(text)
    out = {}
    for w, xs in raw.items():
        zh = gloss_from_text("；".join(xs))
        if not zh or dbtool.has_kana(zh) or not dbtool.has_han_char(zh):
            continue
        if len(zh) > 80 or "\n" in zh:
            continue
        out[w] = zh
    return out


# ── A：例句标签 ──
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
        t = " ".join((text or "").split()).strip()
        if not t:
            stat["空例句（跳过）"] += 1
            continue
        tag = (tags or "").split("|")[0]
        kind = {"phrase": "expression"}.get(tag, tag)
        norm = norm_ja(t)
        key = (wid, kind, norm)
        if key in seen:
            stat["同 (词,kind,目标) 重复（合并）"] += 1
            continue
        seen.add(key)
        rows.append({"word_id": wid, "kind": kind, "text": t, "norm": norm,
                     "sense_id": sid, "hidden": 0,
                     "src": SRC_A.get(tag, "example:" + tag),
                     "note": "", "zh": (zh or "").strip() or None})
        stat["入表"] += 1
    return rows, stat


# ── B：本地版 `phrases` ──
def scan_b(con, by_word, zh_map):
    rows, seen = [], {}
    stat = Counter()
    with opener(paths.EDITION) as fh:
        for line in fh:
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != "ja":
                continue
            w = (e.get("word") or "").strip()
            hit = by_word.get(w)
            if not hit:
                if any(e.get(fld) for fld in FIELDS):
                    stat["词条不在库里（跳过）"] += 1
                continue
            # 只读 phrases；proverbs/collocations 有意不收（见文件头）
            for fld in ("proverbs", "collocations"):
                if e.get(fld):
                    stat["忽略·%s（不是短语字段）" % fld] += len(e.get(fld) or [])
            wid = hit[0]
            for fld, kind in FIELDS.items():
                for x in e.get(fld) or []:
                    raw = (x.get("word") if isinstance(x, dict) else x) or ""
                    raw = raw.strip()
                    if not raw:
                        stat["空目标（跳过）"] += 1
                        continue
                    text = clean_ja_phrase(raw)
                    if text != raw:
                        stat["清洗注音/标记"] += 1
                    if not text:
                        stat["清洗后为空（跳过）"] += 1
                        continue
                    norm = norm_ja(text)
                    frag = is_fragment(text)
                    key = (wid, kind, norm)
                    if key in seen:
                        stat["同 (词,kind,目标) 重复（合并）"] += 1
                        if not frag:
                            seen[key]["hidden"] = 0
                        continue
                    row = {"word_id": wid, "kind": kind, "text": text, "norm": norm,
                           "sense_id": None, "hidden": 1 if frag else 0,
                           "src": SRC_B[kind], "note": "fragment" if frag else "",
                           "zh": zh_map.get(text) if not frag else None}
                    seen[key] = row
                    stat["碎片（hidden=1）"] += 1 if frag else 0
                    stat["正常"] += 0 if frag else 1
    return list(seen.values()), stat


# ── C：dict 里的短语词条 → 组成词（MeCab） ──
_MC = None
AUX = {"する", "ある", "いる", "なる", "れる", "られる", "せる", "させる",
       "ない", "たい", "だ", "です", "ます", "できる", "いく", "くる", "おる"}
KANA2 = re.compile(r"^[ぁ-ゖァ-ヺー]{1,2}$")


def tagger():
    global _MC
    if _MC is None:
        _MC = MeCab.Tagger(ipadic.MECAB_ARGS)
    return _MC


def content_tok(feat):
    parts = feat.split(",")
    major = parts[0]
    sub = parts[1] if len(parts) > 1 else ""
    if major == "名詞":
        return sub not in ("数", "接尾", "非自立", "代名詞", "接続詞的", "特殊")
    if major == "動詞":
        return sub != "非自立"
    return major in ("形容詞", "副詞")


def usable(cand):
    return bool(cand) and not KANA2.match(cand)


def tokens_of(phrase):
    out = []
    node = tagger().parseToNode(phrase)
    while node:
        if node.surface:
            feat = node.feature
            parts = feat.split(",")
            lemma = parts[6] if len(parts) > 6 and parts[6] != "*" else node.surface
            out.append((node.surface, feat, lemma))
        node = node.next
    return out


def ja_links(phrase, self_id, by_word, by_norm):
    out, seen = [], set()

    def take(cand):
        c = cand.strip() if cand else ""
        if not usable(c):
            return False
        hit = by_word.get(c) or by_norm.get(norm_ja(c))
        if not hit or hit[0] == self_id:
            return False
        if (hit[0],) not in seen:
            seen.add((hit[0],))
            out.append(hit[0])
        return True

    for surf, feat, lemma in tokens_of(phrase):
        if not content_tok(feat) or lemma in AUX:
            continue
        if take(lemma):
            continue
        take(surf)
    if not out:
        # 整个词条在 MeCab 里合成一个 token（四字熟語等）时，按 dict 词做最长匹配
        pos = 0
        while pos < len(phrase):
            best = None
            for L in range(len(phrase) - pos, 0, -1):
                cand = phrase[pos:pos + L]
                if not usable(cand):
                    continue
                hit = by_word.get(cand) or by_norm.get(norm_ja(cand))
                if hit and hit[0] != self_id:
                    parts = [x for x in (hit[1] or "").split("/") if x]
                    if any(x in {"n", "v", "adj", "adv", "name"} for x in parts):
                        best = (hit[0], L)
                        break
            if best:
                if (best[0],) not in seen:
                    seen.add((best[0],))
                    out.append(best[0])
                pos += best[1]
            else:
                pos += 1
    return out


def scan_c(con, by_word, by_norm, existing):
    rows, glosses, stat = [], [], Counter()
    q = """
      SELECT d.id, d.word, d.pos,
             (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT g.text AS t
                  FROM sense s JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
                 WHERE s.word_id=d.id AND g.text<>'')) AS zh
        FROM dict d WHERE d.pos IN ('phrase','prov','exp') ORDER BY d.id
    """
    for pid, word, pos, zh in con.execute(q):
        if not zh:
            stat["无中文（跳过）"] += 1
            continue
        zh = gloss_from_text(" ".join(zh.split()))
        if not zh:
            stat["只有元描述（跳过）"] += 1
            continue
        kind = "proverb" if pos == "prov" else "expression"
        norm = norm_ja(word)
        linked = ja_links(word, pid, by_word, by_norm)
        if not linked:
            stat["没有实词落点（跳过）"] += 1
            continue
        for tid in linked:
            key = (tid, kind, norm)
            if key in existing:
                stat["与现有行重复（跳过插入）"] += 1
                continue
            existing[key] = None
            rows.append({"word_id": tid, "kind": kind, "text": word, "norm": norm,
                         "sense_id": None, "hidden": 0, "src": SRC_C,
                         "note": "", "zh": zh})
            glosses.append({"key": key, "zh": zh, "src": SRC_C})
            stat["入表"] += 1
    return rows, glosses, stat


def migrate(s):
    tabs = {r[0] for r in s.conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table'")}
    if "collocation" in tabs:
        s.execute("ALTER TABLE collocation RENAME TO phrase")
        s.execute("ALTER TABLE collocation_gloss RENAME TO phrase_gloss")
    gcols = {r[1] for r in s.conn.execute("PRAGMA table_info(phrase_gloss)")}
    if "collocation_id" in gcols:
        s.execute("ALTER TABLE phrase_gloss RENAME COLUMN collocation_id TO phrase_id")
    cols = {r[1] for r in s.conn.execute("PRAGMA table_info(phrase)")}
    added = []
    if "text_norm" not in cols:
        s.execute("ALTER TABLE phrase ADD COLUMN text_norm TEXT")
        added.append("text_norm")
    if "kind" not in cols:
        s.execute("ALTER TABLE phrase ADD COLUMN kind TEXT NOT NULL DEFAULT 'collocation'")
        added.append("kind")
    if "hidden" not in cols:
        s.execute("ALTER TABLE phrase ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0")
        added.append("hidden")
    for old in ("idx_col_word", "idx_col_sense", "idx_colg_lang",
                "idx_col_text_nocase", "idx_col_norm_nocase",
                "idx_col_text_bin", "idx_col_norm_bin", "idx_col_word_kind"):
        s.execute("DROP INDEX IF EXISTS " + old)
    for sql in (
        "CREATE INDEX IF NOT EXISTS idx_phrase_word ON phrase(word_id)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_sense ON phrase(sense_id)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_gloss_lang ON phrase_gloss(lang)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_text_nocase ON phrase(text COLLATE NOCASE)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_norm_nocase ON phrase(text_norm COLLATE NOCASE)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_text_bin ON phrase(text)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_norm_bin ON phrase(text_norm)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_word_kind ON phrase(word_id, kind)",
    ):
        s.execute(sql)
    s.execute("UPDATE phrase SET hidden=1 WHERE src='llm:doubao'")
    return added


def existing_state(con):
    cols = {r[1] for r in con.execute("PRAGMA table_info(phrase)")}
    if not cols:
        return {}, {}, cols
    if "kind" in cols:
        rows = con.execute("SELECT id, word_id, kind, text_norm FROM phrase").fetchall()
    else:
        rows = [(i, w, "collocation", None) for i, w in
                con.execute("SELECT id, word_id FROM phrase")]
    existing = {(w, k, n): i for i, w, k, n in rows}
    maxrank = dict(con.execute("SELECT word_id, MAX(rank) FROM phrase GROUP BY word_id"))
    return existing, maxrank, cols


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--verify", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    if a.verify:
        return verify(con)

    by_word, by_norm = word_map(con)
    zh_map = dict_zh_map(con)
    existing, maxrank, cols = existing_state(con)
    print("■ 现有 %s：%s 行；已有列 %s"
          % ("phrase" if "phrase" in {r[0] for r in con.execute(
              "SELECT name FROM sqlite_master WHERE type='table'")} else "collocation",
             f"{len(existing):,}", ",".join(sorted(cols))))

    a_rows, astat = scan_a(con, by_word)
    print("\n■ A（例句标签）")
    for k, v in astat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 候选 %s 行（带中文 %s）"
          % (f"{len(a_rows):,}", f"{sum(1 for r in a_rows if r['zh']):,}"))

    b_rows, bstat = scan_b(con, by_word, zh_map)
    print("\n■ B（phrases；proverbs/collocations 不收）")
    for k, v in bstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（hidden=1 的碎片 %s，免费中文 %s）"
          % (f"{len(b_rows):,}", f"{sum(1 for r in b_rows if r['hidden']):,}",
             f"{sum(1 for r in b_rows if r['zh']):,}"))

    existing_c = dict(existing)
    for r in a_rows:
        existing_c.setdefault((r["word_id"], r["kind"], r["norm"]), None)
    for r in b_rows:
        existing_c.setdefault((r["word_id"], r["kind"], r["norm"]), None)
    c_rows, c_gloss, cstat = scan_c(con, by_word, by_norm, existing_c)
    print("\n■ C（prov 词条 → 组成词，MeCab）")
    for k, v in cstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（带中文 gloss %s 条）"
          % (f"{len(c_rows):,}", f"{len(c_gloss):,}"))

    all_rows = a_rows + b_rows + c_rows
    next_rank = dict(maxrank)
    for r in all_rows:
        w = r["word_id"]
        r["rank"] = next_rank.get(w, 0) + 1
        next_rank[w] = r["rank"]

    a_gloss, b_gloss = [], []
    for r in a_rows:
        if r["zh"]:
            z = gloss_from_text(r["zh"])
            if z:
                a_gloss.append({"key": (r["word_id"], r["kind"], r["norm"]),
                                "zh": z, "src": r["src"]})
    for r in b_rows:
        if r["zh"]:
            b_gloss.append({"key": (r["word_id"], r["kind"], r["norm"]),
                            "zh": r["zh"], "src": SRC_C})
    n_gloss = len(a_gloss) + len(b_gloss) + len(c_gloss)
    a_nozh = sum(1 for r in a_rows if not r["zh"])
    print("\n■ 合计：新行 %s（A %s / B %s / C %s），gloss 候选 %s（A %s / B %s / C %s）"
          % (f"{len(all_rows):,}", f"{len(a_rows):,}", f"{len(b_rows):,}",
             f"{len(c_rows):,}", f"{n_gloss:,}", f"{len(a_gloss):,}",
             f"{len(b_gloss):,}", f"{len(c_gloss):,}"))
    print("   kind 分布：", dict(Counter(r["kind"] for r in all_rows)))
    print("   src 分布：", dict(Counter(r["src"] for r in all_rows)))
    print("   A 无中文：", a_nozh)

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    if None in (EXPECT_B, EXPECT_C, EXPECT_A, EXPECT_GLOSS, EXPECT_A_NOZH):
        print("🔴 期望还没量（EXPECT_B/C/A/GLOSS/A_NOZH 是 None）—— 先干跑再填。",
              file=sys.stderr)
        con.close()
        return 1
    if (len(b_rows), len(c_rows), len(a_rows), n_gloss, a_nozh) != (
            EXPECT_B, EXPECT_C, EXPECT_A, EXPECT_GLOSS, EXPECT_A_NOZH):
        print("🔴 实测（B %s / C %s / A %s / gloss %s / A无中文 %s）与独立期望（%s/%s/%s/%s/%s）不符"
              % (len(b_rows), len(c_rows), len(a_rows), n_gloss, a_nozh,
                 EXPECT_B, EXPECT_C, EXPECT_A, EXPECT_GLOSS, EXPECT_A_NOZH),
              file=sys.stderr)
        con.close()
        return 1
    con.close()

    with dbtool.session("ja-phrase-ingest",
                        expect={"#phrase": len(all_rows),
                                "#phrase_gloss": n_gloss},
                        rerun=[]) as s:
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
        for g in a_gloss + b_gloss + c_gloss:
            pid = ids.get(g["key"])
            if not pid:
                continue
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", (pid, g["zh"], g["src"]))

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
        print("   %s %-52s %9s  期望 %s"
              % ("✓" if good else "🔴", name, f"{got:,}", f"{want:,}"))

    print("\n═══ 写后核对 ═══")
    tabs = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "phrase" not in tabs or "phrase_gloss" not in tabs:
        print("   🔴 没有 phrase / phrase_gloss 表")
        return False
    cols = {r[1] for r in con.execute("PRAGMA table_info(phrase)")}
    for c in ("text_norm", "kind", "hidden"):
        if c not in cols:
            print("   🔴 缺列 %s" % c)
            return False
    gcols = {r[1] for r in con.execute("PRAGMA table_info(phrase_gloss)")}
    check("phrase_gloss 外键列已改名 phrase_id", int("phrase_id" in gcols), 1)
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
           if norm_ja(t) != n]
    check("text_norm 与 norm_ja 不一致", len(bad), 0)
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
    check("phrase 指向不存在的 word_id",
          con.execute("SELECT COUNT(*) FROM phrase c LEFT JOIN dict d ON d.id=c.word_id "
                      "WHERE d.id IS NULL").fetchone()[0], 0)
    return ok


if __name__ == "__main__":
    sys.exit(main())
