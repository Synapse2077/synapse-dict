#!/usr/bin/env python3
"""P2-it：把 it 的固定表达灌进 `phrase` 表（2026-12-11，照 de/pt/fr 模板）。

════ 用户 2026-12-11 定的口径 ════
1. kind 值域 5 个；展示分 3 组（固定表达 / 谚语 / 搭配）。
2. LLM 行**全下线**（hidden=1）。
3. B 信号**先不翻中文**。
4. C 信号复制词条中文进 `phrase_gloss`。
5. B 的碎片先入库（hidden=1）。

════ 与 pt/fr 的不同（2026-12-11 实测）════
· it 的 A 是**句子/习语混合**（`Speriamo bene!`、`Ma ci sei o ci fai?` 都是真习语），
  不能按 fr 那样「有问号感叹号就丢」；只按长度上限 120 与首尾标点收边。
  A 仍按 `splitColloc()` 拆分（3 条 `;`、2 条 `,`）。
· it 的 B 是 `proverbs`（5,008 条 / 13,214 items；混装，全标 expression），**104 条带维基标记**
  （`fare la guerra [a qualcuno]`、`[err.] il troppo stroppia`）⇒ 入表前剥掉方括号段。
· it 的表里**已有 376 条 `kaikki:pseudo-sense` 与 303 条 `kaikki:subentry`**（都有中文），
  不是 LLM；只把 `llm:doubao` 下线（B41）。

用法（在 it/ 目录下）：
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
from build import unaccent     # noqa: E402
sys.path.insert(0, str(ROOT.parent / "scripts"))
from phrase_variant import variant_rows as variant_rows_impl   # noqa: E402

opener = lambda p: (gzip.open(p, "rt", encoding="utf-8")
                    if str(p).endswith(".gz") else open(p, encoding="utf-8"))

f = lambda n: format(n, ",")

# 🔴 用户 2026-12-11 定：it 的 `proverbs` 字段实际是「固定表达/习语/谚语」混装
#    （同一字段里有 `da vicino`，也有 `Alla casa dà valore il suo vicino`），
#    **全部标 expression**，页面进「固定表达」组；真谚语由 C 的 167 条 `prov` 词条兜底。
#    这是按字段**实际内容**映射，不是按字段名 —— 按名字会得到 8,341 条「谚语」假货。
FIELDS = {"proverbs": "expression"}
SRC_B = {"expression": "kaikki:proverbs"}
SRC_C = "dict:phrase-entry"
# C 类词条词性（变体继承要求本体也在这一集合里）。
C_POS = ('phr', 'prov')
SRC_A = {"collocation": "example:collocation", "proverb": "example:proverb",
         "idiom": "example:idiom", "saying": "example:saying",
         "expression": "example:expression", "phrase": "example:phrase"}
FUNCTION = {"art", "pron", "prep", "conj", "det", "part", "contr", "intj",
            "num", "punct", "interfix", "sym"}

# 法语功能词：短语里它们不是「实词」，不连到它们的词条页。
# 判据按**含义**（冠词/代词/介词/连词/否定/助动词/系动词），词表兜住高频形。
STOP = set("""
il lo la i gli le l un uno una dei delle del della dello degli dell
di da in con su per tra fra dentro fuori sopra sotto verso contro senza
al allo alla ai agli alle nel nella nello nei nelle sul sulla sullo sui sulle
e ed o od ma però che chi cui non né se come quando dove
mi ti ci vi si lui lei noi voi loro io tu esso essa
mio mia miei mie tuo tua tuoi tue suo sua suoi sue nostro nostra nostri nostre
vostro vostra vostri vostre questo questa questi queste quello quella quelli quelle ciò
essere sono sei è siamo siete era erano ero stato stata stati state essendo
avere ho hai ha abbiamo avete hanno avevo aveva avevano avuto avendo
""".split())
PUNCT = ".,;:!?()[]{}«»\"'’‘“”–—…"

# B 的独立期望（干跑测得，写死在 apply 里）。
EXPECT_B = 8_341
EXPECT_C = 1_647
EXPECT_A = 197
EXPECT_GLOSS = 1_980
# A 行全部有中文（it 的例句译文齐全），这条是独立期望：
EXPECT_A_NOZH = 0


def word_map(con):
    by_word, by_lower, by_norm = {}, {}, {}
    for i, w, p in con.execute("SELECT id, word, pos FROM dict"):
        by_word.setdefault(w, (i, p))
        by_lower.setdefault(w.lower(), (i, p))
    for i, w, p, n in con.execute("SELECT id, word, pos, word_norm FROM dict"):
        by_norm.setdefault(n, (i, p))
    return by_word, by_lower, by_norm


# ══ A 的拆分：逐字复刻 apps/web/src/App.tsx 的 `splitColloc()` ══
# `;` 是强分隔符；`,` 只有「平行列表」才拆，且句末是 .!? 的一律不拆；
# 中文按 `；，、` 拆，段数对得上才配对（对不上整条保留）。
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


A_TAIL = re.compile(r"[.!?。！？]+$")
A_PAREN = re.compile(r"\s*[(（][^()（）]*[)）]\s*$")
A_MAX_LEN = 120


def clean_a_text(t):
    t = " ".join((t or "").split()).strip()
    t = t.lstrip(",，;；:： ")
    return A_TAIL.sub("", t).strip()


def a_is_phrase(t):
    if not t or " " not in t:
        return False
    # it 的 `Speriamo bene!` / `Ma ci sei o ci fai?` 是真习语，不能按标点丢；
    # 只按长度上限收边（117 字符的圣烛节谚语要留住）。
    return len(t) <= A_MAX_LEN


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


B_BRACKET = re.compile(r"\[[^\]]*\]")


def clean_b_text(t):
    """B 的方括号段是可选成分/元标记（`[a qualcuno]`、`[err.]`）⇒ 剥掉。
    剥完还残留 `[]{}|<>` 的说明不是那两种写法，整条跳过（不猜）。"""
    t = " ".join((t or "").split())
    t = B_BRACKET.sub(" ", t)
    t = " ".join(t.split()).strip(" ,;:")
    return t


def scan_b(con, by_word):
    rows, seen, stat = [], {}, Counter()
    path = paths.EDITION
    with opener(path) as fh:
        for line in fh:
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != "it":
                continue
            w = (e.get("word") or "").strip()
            hit = by_word.get(w)
            if not hit:
                # 只数**真的有 B 字段**的词条：统计不是「所有没进库的条目」。
                if any(e.get(fld) for fld in FIELDS):
                    stat["词条不在库里（跳过）"] += 1
                continue
            wid = hit[0]
            for fld, kind in FIELDS.items():
                for x in e.get(fld) or []:
                    raw = (x.get("word") or "").strip()
                    text = clean_b_text(raw)
                    if not text:
                        stat["空目标（跳过）"] += 1
                        continue
                    if text != raw:
                        stat["剥掉方括号标记"] += 1
                    if re.search(r"[\[\]{}|<>]", text):
                        stat["仍有标记残渣（跳过）"] += 1
                        continue
                    norm = unaccent(text)
                    frag = (" " not in text) or any(
                        (t or "").strip() == "" for t in (x.get("raw_tags") or []))
                    key = (wid, kind, norm)
                    if key in seen:
                        stat["同 (词,kind,目标) 重复（合并）"] += 1
                        if not frag:
                            seen[key]["hidden"] = 0
                        continue
                    row = {"word_id": wid, "kind": kind, "text": text, "norm": norm,
                           "sense_id": None, "hidden": 1 if frag else 0,
                           "src": SRC_B[kind], "note": "fragment" if frag else "",
                           "zh": None}
                    seen[key] = row
                    stat["碎片（hidden=1）"] += 1 if frag else 0
                    stat["正常"] += 0 if frag else 1
    return list(seen.values()), stat


META_GLOSS = re.compile(r"^.+的(异体形式|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法)$")
META_GLOSS_ALT = re.compile(r"^同[“\"']")
HAN = re.compile(r"[一-鿿]")


def gloss_from_text(zh):
    out = []
    for seg in re.split(r"[；;]", zh or ""):
        seg = seg.strip()
        if not seg or META_GLOSS.match(seg) or META_GLOSS_ALT.match(seg) or not HAN.search(seg):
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
    q = """
      SELECT d.id, d.word, d.pos,
             (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT g.text AS t
                  FROM sense s JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'zh'
                 WHERE s.word_id = d.id AND g.text <> '')) AS zh
        FROM dict d WHERE d.pos IN ('phr','prov') ORDER BY d.id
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
    print("\n■ A（例句标签，按 splitColloc 拆分后）")
    for k, v in astat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 候选 %s 行（带中文 %s）"
          % (f"{len(a_rows):,}", f"{sum(1 for r in a_rows if r['zh']):,}"))

    b_rows, bstat = scan_b(con, by_word)
    print("\n■ B（proverbs）")
    for k, v in bstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（hidden=1 的碎片 %s）"
          % (f"{len(b_rows):,}", f"{sum(1 for r in b_rows if r['hidden']):,}"))

    # ⚠️ C 的去重必须看到**同一轮刚算出的 A/B 行** —— fr 实测有一条 A/C
    #    (`plus fait douceur que violence`) 同键，第一版漏了 A，C 又插了一行，
    #    中文还被挂到 C 行上（`fixes` 已合并，见 G96）。
    existing_c = dict(existing)
    for r in a_rows:
        existing_c.setdefault((r["word_id"], r["kind"], r["norm"]), None)
    for r in b_rows:
        existing_c.setdefault((r["word_id"], r["kind"], r["norm"]), None)
    c_rows, c_gloss, cstat = scan_c(con, by_word, by_lower, by_norm, existing_c)
    print("\n■ C（词典里的短语词条 → 组成词）")
    for k, v in cstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（带中文 %s）" % (f"{len(c_rows):,}", f"{len(c_gloss):,}"))

    # 2026-12-14：元描述变体继承本体中文后再入表（scripts/phrase_variant.py）。
    taken_pairs = {(w, n) for (w, _k, n) in existing}
    for r in c_rows:
        taken_pairs.add((r["word_id"], r["norm"]))
    v_rows, v_gloss, vstat = variant_rows_impl(
        con, by_word=by_word, by_lower=by_lower, by_norm=by_norm,
        existing=existing, taken_pairs=taken_pairs, pos_set=C_POS,
        norm=unaccent, gloss_fn=gloss_from_text, tokens_fn=tokens_of,
        is_func_fn=is_function_word)
    print("\n■ C-变体（元描述 → 本体中文）")
    for k, v in vstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（全部带继承中文）" % f"{len(v_rows):,}")
    c_rows += v_rows
    c_gloss += v_gloss
    print("   C 合计 %s 行（带中文 %s）" % (f"{len(c_rows):,}", f"{len(c_gloss):,}"))

    a_new, a_up = [], []
    for r in a_rows:
        key = (r["word_id"], r["kind"], r["norm"])
        if key in existing:
            if src_of.get(existing[key], "").startswith("llm:"):
                a_up.append(r)
        else:
            a_new.append(r)
    print("\n■ A 去重后：新插 %s，升级现有 LLM 行 %s，与已入表重复 %s"
          % (f"{len(a_new):,}", f"{len(a_up):,}", f"{len(a_rows) - len(a_new) - len(a_up):,}"))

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
    if None in (EXPECT_B, EXPECT_C, EXPECT_A, EXPECT_GLOSS):
        print("🔴 期望还没量（EXPECT_B/C/A/GLOSS 是 None）—— 先干跑，把数字填回来。",
              file=sys.stderr)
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

    with dbtool.session("fr-phrase-ingest",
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
        for r in a_up:
            pid = existing[(r["word_id"], r["kind"], r["norm"])]
            s.execute("UPDATE phrase SET src=?, hidden=?, sense_id=? WHERE id=?",
                      (r["src"], r["hidden"], r["sense_id"], pid))
            ids[(r["word_id"], r["kind"], r["norm"])] = pid
        for g in c_gloss:
            cid = ids.get(g["key"]) or existing.get(g["key"])
            if not cid:
                continue
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", (cid, g["zh"], g.get("src", SRC_C)))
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
    check("A 行没有中文的行（源例句本身没中文，独立期望）",
          con.execute("""SELECT COUNT(*) FROM phrase c WHERE c.src LIKE 'example:%'
             AND NOT EXISTS(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')"""
                      ).fetchone()[0], EXPECT_A_NOZH)
    check("(word_id, rank) 重复（唯一约束应已拦住）",
          con.execute("SELECT COUNT(*) FROM (SELECT word_id, rank FROM phrase "
                      "GROUP BY 1,2 HAVING COUNT(*)>1)").fetchone()[0], 0)
    print("\n   抽样（A/B/C）：")
    for r in con.execute("""SELECT d.word, c.kind, c.src, c.text,
               (SELECT text FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')
          FROM phrase c JOIN dict d ON d.id=c.word_id
         WHERE c.src <> 'llm:doubao' AND c.hidden=0
         ORDER BY RANDOM() LIMIT 12"""):
        print("     %-14s %-11s %-20s %-34s %s" % (r[0], r[1], r[2], r[3][:34], (r[4] or "")[:28]))
    print("\n%s" % ("✓ 全过" if ok else "🔴 有核对未通过"))
    return ok


if __name__ == "__main__":
    sys.exit(main())
