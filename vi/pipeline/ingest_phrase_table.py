#!/usr/bin/env python3
"""P2-vi（2026-12-26）：把越南语的多词表达灌进 `phrase` 表（照 ja/ko/de 模板）。

════ 与其它门的差异 ════
· vi 原来**没有** `collocation`/`collocation_gloss` 表（阶段 0 的 NOT_BUILT 写明
  「搭配层五门 99.3% 是模型凭记忆写的、无外部出处，vi 不从这条路起步」）。
  本次建的是 `phrase` / `phrase_gloss`，**每一行都有出处**：
    A  例句标签：collocation 316 + proverb 9 + saying 2 + idiom 2 + folk-verse 4 = 333
       全部已有 6e 买来的中文译文（零翻译成本）。
    B  本地越南文版的 `proverbs` / `idioms` 字段——**这个 dump 没有这些字段**
       （2026-12-26 实查顶层字段表），所以 B 为 0。**不是漏抽**：字段不在。
    C  `dict.pos IN ('phrase','proverb')` 且可见中文的词条（1,023 条），
       把短语挂到它的**组成实词**上。越南语没有分词器，但 `dict.word` 本身就带空格
       （`sinh viên` 一条），所以按「空格切词 + 最长连续音节匹配」连到组成词；
       词性只认实词（noun/verb/adj/adv/name），**宁可少连不误连**。
· 合法 kind 值域沿用共用 `PhraseSection` 的 `PHRASE_GROUPS`：
  expression / proverb / collocation / idiom / saying / folk-verse（本轮加进分组）。
  `folk-verse` 是越南语 `ca dao`（民间歌谣），与谚语并列的体裁，不硬塞进 proverb。

用法（在仓库根）：
    python3 -u vi/pipeline/ingest_phrase_table.py            # 干跑
    python3 -u vi/pipeline/ingest_phrase_table.py --apply
    python3 -u vi/pipeline/ingest_phrase_table.py --verify
"""
import argparse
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
from criteria import norm_vi  # noqa: E402

f = lambda n: format(n, ",")

SRC_C = "dict:phrase-entry"
SRC_A = {
    "collocation": "example:collocation",
    "proverb": "example:proverb",
    "saying": "example:saying",
    "idiom": "example:idiom",
    "folk-verse": "example:folk-verse",
}
KINDS = tuple(SRC_A)
CONTENT_POS = {"noun", "verb", "adj", "adv", "name"}

# 独立期望（干跑测得，写死在 apply 里；数据变了先重新量）。
EXPECT_A = 332
EXPECT_C = 3570
EXPECT_GLOSS = 3902
EXPECT_A_NOZH = 0

EDGE = re.compile(r"^[\s\"“”‘’'()\[\]{}<>.,;:!?…]+|[\s\"“”‘’'()\[\]{}<>.,;:!?…]+$")
META_GLOSS = re.compile(
    r"^.+的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|标准拼写|拼写|另一种拼写|旧写法|另一种写法)$")
LATIN = re.compile(r"[A-Za-zÀ-ỹ]")


def clean_text(s):
    s = (s or "").strip()
    s = s.strip("\"'“”‘’")
    s = " ".join(s.split("\n"))
    s = " ".join(s.split())
    s = re.sub(r"[.。]+$", "", s).strip() if not s.endswith(("(tục ngữ)", "(ca dao)")) else s.strip()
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
    return (not text) or len(text) <= 1 or not LATIN.search(text) \
        or bool(re.search(r"[\[\]{}<>|^]", text))


def word_map(con):
    by_norm = {}
    rows = list(con.execute("SELECT id, word, pos, word_norm FROM dict"))
    for i, w, p, n in rows:
        by_norm.setdefault(n, (i, p))
    return rows, by_norm


# ── A：例句标签 ──
def scan_a(con):
    rows, seen, stat = [], set(), Counter()
    q = """SELECT d.id, x.sense_id, x.text_pub, x.tags,
                  (SELECT g.text_pub FROM example_gloss g
                    WHERE g.example_id=x.id AND g.lang='zh') AS zh
             FROM example x JOIN dict d ON d.id = x.word_id
            WHERE x.hidden = 0 AND x.tags IN (?,?,?,?,?)"""
    for wid, sid, text, tags, zh in con.execute(q, KINDS):
        t = clean_text(" ".join((text or "").split("\n")))
        if not t:
            stat["空例句（跳过）"] += 1
            continue
        if is_fragment(t):
            stat["碎片（跳过）"] += 1
            continue
        tag = (tags or "").split("|")[0]
        kind = tag if tag in KINDS else None
        if not kind:
            stat["未知标签（跳过）"] += 1
            continue
        norm = norm_vi(t)
        key = (wid, kind, norm)
        if key in seen:
            stat["同 (词,kind,目标) 重复（合并）"] += 1
            continue
        seen.add(key)
        rows.append({"word_id": wid, "kind": kind, "text": t, "norm": norm,
                     "sense_id": sid, "hidden": 0, "src": SRC_A[tag],
                     "zh": (zh or "").strip() or None})
        stat["入表"] += 1
    return rows, stat


# ── C：dict 里的短语/谚语词条 → 组成实词 ──
def is_content(pos):
    return any(p in CONTENT_POS for p in (pos or "").split("/"))


def vi_links(phrase, self_id, by_norm):
    """按空格切词 + 最长连续音节匹配（1..4 个音节）落到组成实词。

    ⚠️ 越南语空格是**音节分隔符**不是词边界，所以不能「按空格取词」——
    一个词可能占 2–3 个音节（`sinh viên`）。这里用最长匹配先吃掉整个词；
    词性只认实词（虚词如 `của`/`và`/`là` 不进关联），宁可少连不误连。"""
    out, seen = [], set()
    toks = [EDGE.sub("", t) for t in (phrase or "").split()]
    toks = [t for t in toks if t]
    i = 0
    while i < len(toks):
        hit = False
        for L in range(min(4, len(toks) - i), 0, -1):
            cand = norm_vi(" ".join(toks[i:i + L]))
            h = by_norm.get(cand)
            if h and h[0] != self_id and is_content(h[1]):
                if h[0] not in seen:
                    seen.add(h[0])
                    out.append(h[0])
                i += L
                hit = True
                break
        if not hit:
            i += 1
    return out


def scan_c(con, by_norm, existing):
    rows, glosses, stat = [], [], Counter()
    q = """
      SELECT d.id, d.word, d.pos,
             (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT g.text_pub AS t
                  FROM sense s JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
                 WHERE s.word_id=d.id AND s.hidden=0 AND g.text_pub<>'')) AS zh
        FROM dict d WHERE d.pos IN ('phrase','proverb') ORDER BY d.id
    """
    for pid, word, pos, zh in con.execute(q):
        if not zh:
            stat["无中文（跳过）"] += 1
            continue
        zh = gloss_from_text(" ".join(zh.split()))
        if not zh or len(zh) > 80 or "\n" in zh:
            stat["只有元描述或过长（跳过）"] += 1
            continue
        kind = "proverb" if pos == "proverb" else "expression"
        text = clean_text(word)
        if is_fragment(text):
            stat["碎片（跳过）"] += 1
            continue
        norm = norm_vi(text)
        linked = vi_links(text, pid, by_norm)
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
                         "sense_id": None, "hidden": 0, "src": SRC_C, "zh": zh})
            glosses.append({"key": key, "zh": zh, "src": SRC_C})
            stat["入表"] += 1
    return rows, glosses, stat


def existing_state(con):
    rows = con.execute("SELECT id, word_id, kind, text_norm FROM phrase").fetchall()
    existing = {(w, k, n): i for i, w, k, n in rows}
    maxrank = dict(con.execute("SELECT word_id, MAX(rank) FROM phrase GROUP BY word_id"))
    return existing, maxrank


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
    n_phrase = con.execute("SELECT COUNT(*) FROM phrase").fetchone()[0]
    n_gloss = con.execute("SELECT COUNT(*) FROM phrase_gloss").fetchone()[0]
    check("phrase 总行数", n_phrase, EXPECT_A + (EXPECT_C or 0))
    check("phrase_gloss 总行数", n_gloss, EXPECT_GLOSS or 0)
    print("   kind 分布：", dict(con.execute("SELECT kind, COUNT(*) FROM phrase GROUP BY kind")))
    print("   src 分布：", dict(con.execute("SELECT src, COUNT(*) FROM phrase GROUP BY src")))
    check("可见的 LLM 行（必须 0）",
          con.execute("SELECT COUNT(*) FROM phrase WHERE src LIKE 'llm:%' AND hidden=0").fetchone()[0], 0)
    check("kind 值域外的行",
          con.execute("SELECT COUNT(*) FROM phrase WHERE kind NOT IN "
                      "('collocation','expression','idiom','proverb','saying','folk-verse')").fetchone()[0], 0)
    check("text_norm 为空的行",
          con.execute("SELECT COUNT(*) FROM phrase WHERE text_norm IS NULL OR text_norm=''").fetchone()[0], 0)
    bad = [(t, n) for t, n in con.execute("SELECT text, text_norm FROM phrase")
           if norm_vi(t) != n]
    check("text_norm 与 norm_vi 不一致", len(bad), 0)
    check("C 行没有中文的行",
          con.execute("SELECT COUNT(*) FROM phrase p WHERE p.src='%s' AND NOT EXISTS "
                      "(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=p.id AND g.lang='zh')"
                      % SRC_C).fetchone()[0], 0)
    check("A 行没有中文的行",
          con.execute("SELECT COUNT(*) FROM phrase p WHERE p.src LIKE 'example:%' AND NOT EXISTS "
                      "(SELECT 1 FROM phrase_gloss g WHERE g.phrase_id=p.id AND g.lang='zh')").fetchone()[0], 0)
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

    _rows, by_norm = word_map(con)
    existing, maxrank = existing_state(con)
    print("■ 现有 phrase：%s 行" % f"{len(existing):,}")

    def key_of(r):
        return (r["word_id"], r["kind"], r["norm"])

    a_all, astat = scan_a(con)
    seen_keys = set(existing)
    a_rows = [r for r in a_all if key_of(r) not in seen_keys]
    seen_keys.update(key_of(r) for r in a_rows)
    print("\n■ A（例句标签）")
    for k, v in astat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 候选 %s 行（带中文 %s）"
          % (f"{len(a_rows):,}", f"{sum(1 for r in a_rows if r['zh']):,}"))

    existing_c = {k: None for k in seen_keys}
    c_rows, c_gloss, cstat = scan_c(con, by_norm, existing_c)
    print("\n■ C（phrase/proverb 词条 → 组成词）")
    for k, v in cstat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 入表 %s 行（带中文 gloss %s 条）"
          % (f"{len(c_rows):,}", f"{len(c_gloss):,}"))
    print("   C 样例：")
    for r in c_rows[:12]:
        print("     %s/%s ← %s" % (r["text"], r["kind"], r["zh"][:28]))

    all_rows = a_rows + c_rows
    next_rank = dict(maxrank)
    for r in all_rows:
        w = r["word_id"]
        r["rank"] = next_rank.get(w, 0) + 1
        next_rank[w] = r["rank"]

    a_gloss = []
    for r in a_rows:
        if r["zh"]:
            z = gloss_from_text(r["zh"])
            if z:
                a_gloss.append({"key": (r["word_id"], r["kind"], r["norm"]),
                                "zh": z, "src": r["src"]})
    n_gloss = len(a_gloss) + len(c_gloss)
    a_nozh = sum(1 for r in a_rows if not r["zh"])
    print("\n■ 合计：新行 %s（A %s / C %s），gloss 候选 %s（A %s / C %s）"
          % (f"{len(all_rows):,}", f"{len(a_rows):,}", f"{len(c_rows):,}",
             f"{n_gloss:,}", f"{len(a_gloss):,}", f"{len(c_gloss):,}"))
    print("   kind 分布：", dict(Counter(r["kind"] for r in all_rows)))
    print("   src 分布：", dict(Counter(r["src"] for r in all_rows)))
    print("   A 无中文：", a_nozh)

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    if None in (EXPECT_C, EXPECT_GLOSS):
        print("🔴 期望还没量（EXPECT_C / EXPECT_GLOSS 是 None）—— 先干跑再填。",
              file=sys.stderr)
        con.close()
        return 1
    if (len(c_rows), len(a_rows), n_gloss, a_nozh) != (
            EXPECT_C, EXPECT_A, EXPECT_GLOSS, EXPECT_A_NOZH):
        print("🔴 实测（C %s / A %s / gloss %s / A无中文 %s）与独立期望（%s/%s/%s/%s）不符"
              % (len(c_rows), len(a_rows), n_gloss, a_nozh,
                 EXPECT_C, EXPECT_A, EXPECT_GLOSS, EXPECT_A_NOZH),
              file=sys.stderr)
        con.close()
        return 1
    con.close()

    with dbtool.session("vi-phrase-ingest",
                        expect={"#phrase": len(all_rows),
                                "#phrase_gloss": n_gloss},
                        rerun=[]) as s:
        ids = {}
        for r in all_rows:
            cur = s.execute(
                "INSERT INTO phrase (word_id, sense_id, text, rank, src, text_norm, kind, hidden) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (r["word_id"], r["sense_id"], r["text"], r["rank"], r["src"], r["norm"],
                 r["kind"], r["hidden"]))
            ids[(r["word_id"], r["kind"], r["norm"])] = cur.lastrowid
        for g in a_gloss + c_gloss:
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
