#!/usr/bin/env python3
"""P2-ko：把 ko 的固定表达灌进 `phrase` 表（照 ja/de/pt/fr/it/es/en 模板）。

════ 与其它门的差异 ════
· ko 的旧 `collocation` 表是空的、表名还是 `collocation`/`collocation_gloss`，
  列缺 `text_norm` / `kind` / `hidden`。本脚本一并做改名 + 加列。
· B 字段只认本地韩文版的 `proverbs`（→ proverb）与 `idioms`（→ idiom）——
  ko 的 dump 没有 `phrases` / `expressions` / `collocations` 字段。
  ⚠️ `idioms` 与 `proverbs` 都有多行残渣（`관용구\\n:*…` / `속담: …`）；
  按换行拆、剥 `:*` / `속담:` / `관용구:` 前缀、把 `표현: 설명` 的说明与
  `표현 - 설명` 拆开；只把 **표현** 入 `phrase.text`（说明不进表，翻译上下文另用）。
· C 信号是 `dict.pos IN ('phrase','proverb')` 的 405 条已有中文词条；
  한국어没有可用的本地分词器（kiwipiepy/KoNLPy 都没装），连接组成词用
  **空格切词 + 常见助词/词尾剥离 + 词头最长前缀**（宁可少连不误连；
  内容词只认 noun/verb/adj/adv/name/root，排除 particle/suffix/character 等）。
· A 信号是例句标签：collocation 199 + idiom 3 + proverb 11 = 213，全部有中文。
· 免费中文：B 行文本与 `dict` 某词头完全同形且有中文义项时直接复制进
  `phrase_gloss`（不改写）。

用法（在 ko/ 目录下）：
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
from criteria import norm_ko  # noqa: E402

f = lambda n: format(n, ",")

FIELDS = {"proverbs": "proverb", "idioms": "idiom"}
SRC_B = {"proverb": "kaikki:proverbs", "idiom": "kaikki:idioms"}
SRC_C = "dict:phrase-entry"
SRC_A = {"collocation": "example:collocation", "proverb": "example:proverb",
         "idiom": "example:idiom", "saying": "example:saying",
         "expression": "example:expression", "phrase": "example:phrase"}
C_POS = ("phrase", "proverb")

# 独立期望（干跑测得，写死在 apply 里；数据变了先重新量）。
EXPECT_B = 707
EXPECT_C = 973
EXPECT_A = 213
EXPECT_GLOSS = 1284
EXPECT_A_NOZH = 0

HANGUL = re.compile(r"[가-힣]")
KOREAN_OR_HAN = re.compile(r"[가-힣一-鿿]")
EDGE = re.compile(r"^[\s\"“”‘’'()\[\]{}<>.,;:!?…]+|[\s\"“”‘’'()\[\]{}<>.,;:!?…]+$")
META_GLOSS = re.compile(
    r"^.+的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|标准拼写|拼写|另一种拼写|旧写法|另一种写法)$")
LABELS = {"속담": "proverb", "관용구": "idiom", "유의관용구": "idiom"}


def clean_text(s):
    s = (s or "").strip()
    s = s.strip("\"'“”‘’")
    s = " ".join(s.split())
    s = re.sub(r"[.。]+$", "", s).strip()
    return s


def gloss_from_text(zh):
    out = []
    for seg in re.split(r"[；;]", zh or ""):
        seg = seg.strip()
        if not seg or META_GLOSS.match(seg):
            continue
        if seg not in out:
            out.append(seg)
    return "；".join(out)


def is_fragment(text):
    return (not text) or len(text) <= 1 or not KOREAN_OR_HAN.search(text) \
        or bool(re.search(r"[\[\]{}<>|^]", text)) or "\n" in text


def split_expr_sense(s):
    """`표현: 설명` / `표현 - 설명` / `표현. 설명` → (표현, 설명)。只切第一个分隔符。"""
    m = re.search(r"\s*(?::\*|:\s*|：\s*|;\s*|\|\s*|\s+-\s+|\.\s+)\s*", s)
    if not m:
        return s, ""
    return s[:m.start()], s[m.end():]


def parse_item(raw, sense, default_kind):
    out = []

    def emit(kind, s, extra_sense=""):
        s = (s or "").strip()
        if not s or s.startswith("::"):
            return
        s = re.sub(r"^(?::\*\s*|:\s*|\*\s*)", "", s)
        if s in ("속담", "관용구", "유의 관용구"):
            return
        m = re.match(r"^(속담|관용구|유의\s*관용구)\s*[:：]\s*(.*)$", s)
        if m:
            k = LABELS.get(re.sub(r"\s+", "", m.group(1)), kind)
            kind = k
            s = m.group(2)
        expr, tail = split_expr_sense(s)
        if extra_sense and not tail:
            tail = extra_sense
        text = clean_text(expr)
        if text:
            out.append((kind, text, clean_text(tail)))

    raw = (raw or "").strip()
    sense = (sense or "").strip()
    if raw in ("속담", "관용구", "유의 관용구"):
        if sense:
            # word 只有标签、真正的表达在 sense 里（如 `그저 그만이다 - …:* …`）
            for ln in sense.splitlines():
                emit(LABELS[re.sub(r"\s+", "", raw)], ln, "")
        return out
    for ln in raw.splitlines():
        l = ln.strip()
        if not l:
            continue
        if l in ("속담", "관용구", "유의 관용구"):
            default_kind = LABELS[re.sub(r"\s+", "", l)]
            continue
        emit(default_kind, l, sense)
    return out


def word_map(con):
    by_word, by_norm = {}, {}
    for i, w, p, n in con.execute("SELECT id, word, pos, word_norm FROM dict"):
        by_word.setdefault(w, (i, p))
        by_norm.setdefault(n, (i, p))
    return by_word, by_norm


def dict_zh_map(con):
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
        if not zh or not dbtool.has_han_char(zh) or len(zh) > 80 or "\n" in zh:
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
        t = clean_text(" ".join((text or "").split()))
        if not t:
            stat["空例句（跳过）"] += 1
            continue
        tag = (tags or "").split("|")[0]
        kind = {"phrase": "expression"}.get(tag, tag)
        norm = norm_ko(t)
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


# ── B：本地版 proverbs / idioms ──
def scan_b(con, by_word, zh_map):
    rows, seen = {}, {}
    stat = Counter()
    with open(paths.EDITION, encoding="utf-8") as fh:
        for line in fh:
            try:
                e = json.loads(line)
            except Exception:
                continue
            w = (e.get("word") or "").strip()
            hit = by_word.get(w)
            for fld, kind_default in FIELDS.items():
                items = e.get(fld) or []
                if not items:
                    continue
                if not hit:
                    stat["词条不在库里（跳过）"] += len(items)
                    continue
                wid = hit[0]
                for it in items:
                    if isinstance(it, dict):
                        raw = it.get("word") or ""
                        sense = it.get("sense") or ""
                    else:
                        raw, sense = str(it), ""
                    for kind, text, _sense in parse_item(raw, sense, kind_default):
                        norm = norm_ko(text)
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
                        if frag:
                            stat["碎片（hidden=1）"] += 1
                        else:
                            stat["入表"] += 1
    return list(seen.values()), stat


# ── C：dict 里的短语词条 → 组成词（空格 + 词尾剥离 + 最长前缀） ──
CONTENT_POS = {"noun", "verb", "adj", "adv", "name", "root"}
SUFFIXES = sorted({
    "에서는", "에서도", "으로는", "으로", "에게", "한테", "처럼", "같이", "보다",
    "까지", "부터", "마다", "밖에", "이나", "라도", "이라", "이면", "이라면",
    "지만", "면서", "는데", "니까", "도록", "려고", "은", "는", "이", "가",
    "을", "를", "에", "의", "로", "와", "과", "도", "만", "야", "다", "고",
    "지", "게", "면", "자", "라", "나", "된", "할", "한", "인", "스런",
}, key=len, reverse=True)
# 动词/形容词词尾 → 词干+다（`대어`→`대다`、`길고`→`길다`）；没有分词器时的近似还原。
VERB_SUFFIXES = sorted({
    "어야", "아야", "여야", "어서", "아서", "여서", "어도", "아도", "여도",
    "으면", "면서", "지만", "는데", "니까", "도록", "려고", "으며",
    "어라", "아라", "여라", "어", "아", "여", "고", "지", "게", "면",
    "자", "라", "야", "니", "며", "은", "는", "을", "ㄹ", "다", "요",
    "기", "러",
}, key=len, reverse=True)


def ko_links(phrase, self_id, by_word, by_norm):
    out, seen = [], set()

    def content(hit):
        pos = hit[1] or ""
        return any(p in CONTENT_POS for p in pos.split("/"))

    def take(c):
        c = c.strip()
        if not c:
            return False
        hit = by_word.get(c) or by_norm.get(norm_ko(c))
        if not hit or hit[0] == self_id or not content(hit):
            return False
        if hit[0] not in seen:
            seen.add(hit[0])
            out.append(hit[0])
        return True

    for tok in re.split(r"\s+", phrase.strip()):
        t = EDGE.sub("", tok)
        if not t:
            continue
        if take(t):
            continue
        done = False
        for suf in SUFFIXES:
            if len(t) > len(suf) and t.endswith(suf) and take(t[:-len(suf)]):
                done = True
                break
        if done:
            continue
        for suf in VERB_SUFFIXES:
            if len(t) > len(suf) and t.endswith(suf) and take(t[:-len(suf)] + "다"):
                done = True
                break
        if done:
            continue
        for L in range(len(t), 1, -1):
            if take(t[:L]):
                break
    return out


def scan_c(con, by_word, by_norm, existing):
    rows, glosses, stat = [], [], Counter()
    q = """
      SELECT d.id, d.word, d.pos,
             (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT g.text AS t
                  FROM sense s JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
                 WHERE s.word_id=d.id AND g.text<>'')) AS zh
        FROM dict d WHERE d.pos IN ('phrase','proverb') ORDER BY d.id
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
        text = clean_text(word)
        norm = norm_ko(text)
        linked = ko_links(text, pid, by_word, by_norm)
        if not linked:
            stat["没有实词落点（跳过）"] += 1
            continue
        for tid in linked:
            key = (tid, kind, norm)
            if key in existing:
                stat["与现有行重复（跳过插入）"] += 1
                continue
            existing[key] = None
            rows.append({"word_id": tid, "kind": kind, "text": text, "norm": norm,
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
    return added


def existing_state(con):
    tabs = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    tbl = "phrase" if "phrase" in tabs else ("collocation" if "collocation" in tabs else None)
    if not tbl:
        return {}, {}, set()
    cols = {r[1] for r in con.execute("PRAGMA table_info(%s)" % tbl)}
    if "kind" in cols:
        rows = con.execute("SELECT id, word_id, kind, text_norm FROM %s" % tbl).fetchall()
    else:
        rows = [(i, w, "collocation", None) for i, w in
                con.execute("SELECT id, word_id FROM %s" % tbl)]
    existing = {(w, k, n): i for i, w, k, n in rows}
    maxrank = dict(con.execute("SELECT word_id, MAX(rank) FROM %s GROUP BY word_id" % tbl))
    return existing, maxrank, cols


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
           if norm_ko(t) != n]
    check("text_norm 与 norm_ko 不一致", len(bad), 0)
    check("C 行没有中文的行",
          con.execute("SELECT COUNT(*) FROM phrase p WHERE p.src='%s' AND NOT EXISTS "
                      "(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=p.id AND g.lang='zh')"
                      % SRC_C).fetchone()[0], 0)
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
        return verify(con)

    by_word, by_norm = word_map(con)
    zh_map = dict_zh_map(con)
    existing, maxrank, cols = existing_state(con)
    print("■ 现有 phrase/collocation：%s 行；已有列 %s"
          % (f"{len(existing):,}", ",".join(sorted(cols))))

    def key_of(r):
        return (r["word_id"], r["kind"], r["norm"])

    a_all, astat = scan_a(con, by_word)
    seen_keys = set(existing)
    a_rows = [r for r in a_all if key_of(r) not in seen_keys]
    seen_keys.update(key_of(r) for r in a_rows)
    print("\n■ A（例句标签）")
    for k, v in astat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 候选 %s 行（带中文 %s）"
          % (f"{len(a_rows):,}", f"{sum(1 for r in a_rows if r['zh']):,}"))

    b_all, bstat = scan_b(con, by_word, zh_map)
    b_rows = [r for r in b_all if key_of(r) not in seen_keys]
    seen_keys.update(key_of(r) for r in b_rows)
    print("\n■ B（proverbs / idioms）")
    for k, v in bstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（hidden=1 的碎片 %s，免费中文 %s）"
          % (f"{len(b_rows):,}", f"{sum(1 for r in b_rows if r['hidden']):,}",
             f"{sum(1 for r in b_rows if r['zh']):,}"))

    existing_c = {k: None for k in seen_keys}
    c_rows, c_gloss, cstat = scan_c(con, by_word, by_norm, existing_c)
    print("\n■ C（phrase/proverb 词条 → 组成词）")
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

    with dbtool.session("ko-phrase-ingest",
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


if __name__ == "__main__":
    sys.exit(main())
