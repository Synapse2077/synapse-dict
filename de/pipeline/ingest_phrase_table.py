#!/usr/bin/env python3
"""P1-de：把 de 的固定表达灌进 `collocation` 表（2026-12-11）。

════ 用户 2026-12-11 定的口径 ════
1. kind 值域 5 个：collocation / expression / idiom / proverb / saying；展示分 3 组。
2. LLM 行**全下线**（hidden=1，词条/详情/搜索都不显示）。
3. B 信号（expressions/proverbs）**试点先不翻中文**。
4. C 信号（词典里现成的短语词条）**复制词条中文**进 `phrase_gloss`，并连到每个实词。
5. B 的碎片**先入库**（hidden=1），展示层再决定是否放出来。

════ 三个来源 ════
B. `dewiktionary` 的 `expressions` / `proverbs` 字段（条目级，65.8% 无 sense_index）：
   → kind expression / proverb；src `kaikki:expressions` / `kaikki:proverbs`。
   · sense_id 从已有的 `sense_relation`（kind expression/proverb）按 (词, kind, 目标) 取；
   · 碎片判据（单 token 或 raw_tags 含空串）→ hidden=1，**不删**。
C. `dict` 里 pos=phr/prov 的**词条本身**（5,369 条，94% 有中文）：
   → 按空格分词，连到每个**实词**（n/v/adj/adv/name/num）的词条；
   kind expression（phr）/ proverb（prov）；src `dict:phrase-entry`；
   中文把短语词条自己的义项合并（`；`）写进 `phrase_gloss`。
A. de 没有 collocation 标签的例句（实测 0），本脚本不涉及。

════ 表结构（只动 de）════
`collocation` 加 `kind`、`hidden` 两列；**不改 UNIQUE(word_id, rank)** ——
rank 继续是「该词内的全局顺序」，新行接在 max(rank) 之后。这样不用重建 3.2GB 的表。
索引：`(word_id, kind)`。

用法（在 de/ 目录下）：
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
from build import norm_de      # noqa: E402
sys.path.insert(0, str(ROOT.parent / "scripts"))
from phrase_variant import variant_rows as variant_rows_impl   # noqa: E402
from intake_edition_words import opener        # noqa: E402

f = lambda n: format(n, ",")

FIELDS = {"expressions": "expression", "proverbs": "proverb"}
SRC_B = {"expression": "kaikki:expressions", "proverb": "kaikki:proverbs"}
SRC_C = "dict:phrase-entry"
# C 类词条词性（变体继承要求本体也在这一集合里）。
C_POS = ('phr', 'prov')
CONTENT = {"n", "name", "v", "adj", "adv", "num"}
FUNCTION = {"art", "pron", "prep", "conj", "det", "part", "contr", "intj"}
# 德语功能词：短语里它们不是「实词」，不连到它们的词条页。
# 🔴 判据按**含义**：冠词/代词/介词/连词/否定/助动词。只靠 dict.pos 不够 ——
#    `an = adj/adv/prep`、`in = adj/contr/prep` 都有实词同形，必须用词表兜住；
#    反过来 `Tag = intj/n` 是真名词，不在词表里，保留。
STOP = set("""
der die das den dem des ein eine einen einem einer eines keiner keine keinen keinem keines
ich du er sie es wir ihr mich dich sich uns euch mir dir ihm ihn ihnen man wer was welcher welche welches
an in auf aus bei mit nach von zu im am um über unter vor für durch gegen ohne seit während wegen trotz
hinter neben zwischen entlang wider samt laut gemäß zufolge binnen statt anstatt außer bis ab gegenüber
und oder aber denn sondern weil dass ob obwohl damit sodass bevor nachdem sobald falls entweder
nicht kein keine keinen keinem keiner keines doch ja mal schon noch nur auch sehr so ganz eben halt
haben sein werden ist sind war waren bin bist sei seid hat habe hatte hattest hatten wird werden wurde wurden worden
dies diese dieser dieses diesem diesen jener jene jener jenes
""".split())
PUNCT = ".,;:!?()[]{}„“”\"'’‘‚–—…«»‹›"

# B 的独立期望（干跑测得，写死在 apply 里；数据变了就重新量）。
# ⚠️ 先留 None：第一轮干跑后把数字填回来（`--apply` 时若为 None 就报错）。
# 干跑 2026-12-11 实测（B 正常 13,792 + 碎片 489 合并后 14,281）。
EXPECT_B = 14_281
EXPECT_C = 8_331
# 2026-12-11 实测（含 B/C 去重、元描述过滤、功能词剔除）：
# C 行 8,238；gloss 10,370 = C 8,238（每条一行）+ 2,132 条 B 行拿到 C 的中文。
EXPECT_GLOSS = 10_463


def word_map(con):
    by_word, by_lower, by_norm = {}, {}, {}
    for i, w, p in con.execute("SELECT id, word, pos FROM dict"):
        by_word.setdefault(w, (i, p))
        by_lower.setdefault(w.lower(), (i, p))
    for i, w, p, n in con.execute("SELECT id, word, pos, word_norm FROM dict"):
        by_norm.setdefault(n, (i, p))
    return by_word, by_lower, by_norm


def relation_sense(con):
    """(word_id, kind, 目标) → sense_id；只认挂着义项的行（4,555 条）。"""
    m = {}
    for wid, kind, target, sid in con.execute(
            "SELECT word_id, kind, target, sense_id FROM sense_relation "
            "WHERE kind IN ('expression','proverb') AND sense_id IS NOT NULL"):
        m.setdefault((wid, kind, target), sid)
        m.setdefault((wid, kind, norm_de(target)), sid)
    return m


def scan_b(con, by_word, relsense):
    """→ rows [(word_id, kind, text, norm, sense_id, hidden, src, note)]"""
    rows, seen = [], {}
    stat = Counter()
    path = paths.EDITION
    with opener(path) as fh:
        for line in fh:
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != "de":
                continue
            w = (e.get("word") or "").strip()
            hit = by_word.get(w)
            if not hit:
                stat["词条不在库里（跳过）"] += 1
                continue
            wid = hit[0]
            for fld, kind in FIELDS.items():
                for x in e.get(fld) or []:
                    text = (x.get("word") or "").strip()
                    if not text:
                        stat["空目标（跳过）"] += 1
                        continue
                    norm = norm_de(text)
                    frag = (" " not in text) or any(
                        (t or "").strip() == "" for t in (x.get("raw_tags") or []))
                    key = (wid, kind, norm)
                    sid = relsense.get((wid, kind, text)) or relsense.get((wid, kind, norm))
                    if key in seen:
                        stat["同 (词,kind,目标) 重复（合并）"] += 1
                        if not frag:
                            seen[key]["hidden"] = 0
                        if sid and not seen[key]["sense_id"]:
                            seen[key]["sense_id"] = sid
                        continue
                    row = {"word_id": wid, "kind": kind, "text": text, "norm": norm,
                           "sense_id": sid, "hidden": 1 if frag else 0,
                           "src": SRC_B[kind], "note": "fragment" if frag else ""}
                    seen[key] = row
                    if frag:
                        stat["碎片（hidden=1）"] += 1
                    else:
                        stat["正常"] += 1
    return list(seen.values()), stat


# C 的中文来自短语词条自己的义项；其中有一批是**元描述**（"X 的异体形式"），
# 不是释义，不能当 gloss。2026-12-11 全库实测：134 段「异体形式」+2 首字母缩写+2 同义变体。
META_GLOSS = re.compile(r"^.+的(异体形式|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法)$")


def gloss_from_text(zh):
    """把短语词条的中文义项拼成 gloss：**丢掉元描述段**，去重，`；` 连接。"""
    out = []
    for seg in re.split(r"[；;]", zh or ""):
        seg = seg.strip()
        if not seg or META_GLOSS.match(seg):
            continue
        if seg not in out:
            out.append(seg)
    return "；".join(out)


def is_function_word(word, pos):
    """短语里的这个 token 是不是功能词（不连）。"""
    if (word or "").lower() in STOP:
        return True
    parts = [p for p in (pos or "").split("/") if p]
    if not parts:
        return True
    return all(p in FUNCTION or p == "num" for p in parts)


def tokens_of(text):
    out = []
    for t in text.split():
        t = t.strip(PUNCT)
        if t:
            out.append(t)
    return out


def scan_c(con, by_word, by_lower, by_norm, existing):
    """→ (rows, glosses, stat)。`existing` = {(word_id,kind,norm): phrase_id}"""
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
        norm = norm_de(word)
        toks = tokens_of(word)
        if len(toks) < 2:
            stat["单 token 短语（不连）"] += 1
            continue
        linked = set()
        for t in toks:
            hit = by_word.get(t) or by_lower.get(t.lower()) or by_norm.get(norm_de(t))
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
                         "sense_id": None, "hidden": 0, "src": SRC_C, "note": ""})
            glosses.append({"key": (tid, kind, norm), "zh": zh})
    # 去重：表里已经有的行不再插；C 自己的重复也只留一条
    out = []
    seen = set()
    for r in rows:
        key = (r["word_id"], r["kind"], r["norm"])
        if key in existing or key in seen:
            stat["与现有行重复（跳过插入）"] += 1
            continue
        seen.add(key)
        out.append(r)
    return out, glosses, stat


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
        rows = con.execute("SELECT id, word_id, kind, text_norm FROM phrase").fetchall()
    else:
        rows = [(i, w, "collocation", n) for i, w, n in
                con.execute("SELECT id, word_id, text_norm FROM phrase")]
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

    by_word, by_lower, by_norm = word_map(con)
    relsense = relation_sense(con)
    existing, maxrank, cols = existing_state(con)
    print("■ 现有 collocation：%s 行；已有列 %s" % (f"{len(existing):,}", ",".join(sorted(cols))))

    b_rows, bstat = scan_b(con, by_word, relsense)
    print("\n■ B（expressions/proverbs）")
    for k, v in bstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（hidden=1 的碎片 %s）"
          % (f"{len(b_rows):,}", f"{sum(1 for r in b_rows if r['hidden']):,}"))

    # ⚠️ C 的去重必须看到**同一轮刚算出的 B 行** —— 第一版只查写库前的 existing，
    #    于是 2,132 条 B/C 同键重复被插了两遍（`fixes/dedupe_phrase_b_c.py` 已合并）。
    existing_c = dict(existing)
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
        norm=norm_de, gloss_fn=gloss_from_text, tokens_fn=tokens_of,
        is_func_fn=is_function_word)
    print("\n■ C-变体（元描述 → 本体中文）")
    for k, v in vstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（全部带继承中文）" % f"{len(v_rows):,}")
    c_rows += v_rows
    c_gloss += v_gloss
    print("   C 合计 %s 行（带中文 %s）" % (f"{len(c_rows):,}", f"{len(c_gloss):,}"))

    # 合并 + 排 rank
    all_rows = b_rows + c_rows
    next_rank = dict(maxrank)
    for r in all_rows:
        w = r["word_id"]
        r["rank"] = next_rank.get(w, 0) + 1
        next_rank[w] = r["rank"]
    n_gloss = len(c_gloss)
    print("\n■ 合计：新行 %s（B %s / C %s），新 gloss %s"
          % (f"{len(all_rows):,}", f"{len(b_rows):,}", f"{len(c_rows):,}", f"{n_gloss:,}"))
    print("   kind 分布：", dict(Counter(r["kind"] for r in all_rows)))
    print("   src 分布：", dict(Counter(r["src"] for r in all_rows)))

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    if EXPECT_B is not None and (len(b_rows), len(c_rows), n_gloss) != (EXPECT_B, EXPECT_C, EXPECT_GLOSS):
        print("🔴 实测（B %s / C %s / gloss %s）与独立期望（%s / %s / %s）不符 —— 数据变了，先重新量。"
              % (len(b_rows), len(c_rows), n_gloss, EXPECT_B, EXPECT_C, EXPECT_GLOSS), file=sys.stderr)
        con.close()
        return 1
    con.close()

    with dbtool.session("de-phrase-ingest",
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
        # C 的中文：新行 + 已存在但没中文的行
        for g in c_gloss:
            cid = ids.get(g["key"]) or existing.get(g["key"])
            if not cid:
                continue
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", (cid, g["zh"], g.get("src", SRC_C)))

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
           if norm_de(t) != n]
    check("text_norm 与 norm_de 不一致", len(bad), 0)
    check("C 行没有中文的行",
          con.execute("""SELECT COUNT(*) FROM phrase c WHERE c.src='dict:phrase-entry'
             AND NOT EXISTS(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')"""
                      ).fetchone()[0], 0)
    check("(word_id, rank) 重复（唯一约束应已拦住）",
          con.execute("SELECT COUNT(*) FROM (SELECT word_id, rank FROM phrase "
                      "GROUP BY 1,2 HAVING COUNT(*)>1)").fetchone()[0], 0)
    # 抽样
    print("\n   抽样（C）：")
    for r in con.execute("""SELECT d.word, c.kind, c.text,
               (SELECT text FROM phrase_gloss g WHERE g.phrase_id=c.id AND g.lang='zh')
          FROM phrase c JOIN dict d ON d.id=c.word_id
         WHERE c.src='dict:phrase-entry' LIMIT 8"""):
        print("     %-14s %-10s %-40s %s" % (r[0], r[1], r[2][:40], (r[3] or "")[:30]))
    print("\n%s" % ("✓ 全过" if ok else "🔴 有核对未通过"))
    return ok


if __name__ == "__main__":
    sys.exit(main())
