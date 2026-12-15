#!/usr/bin/env python3
"""Translate the remaining phrase rows that have no Chinese gloss.

Scope (2026-12-15, user approved):
  · only visible phrase rows without a `phrase_gloss(lang='zh')`;
  · pass 1 uses source `sense` / `note` / `glosses` and English gloss when
    available; when no context exists the model may only give a Chinese gloss
    if it is certain the expression has an established meaning, otherwise "";
  · pass 2 is an independent review prompt; only surviving non-empty answers
    are written; anything uncertain stays blank (user: 能翻多少就多少).

Usage:
    python3 -u scripts/translate_phrase_gaps.py --lang es --stage translate --limit 200
    python3 -u scripts/translate_phrase_gaps.py --lang es --stage translate
    python3 -u scripts/translate_phrase_gaps.py --lang es --stage verify
    python3 -u scripts/translate_phrase_gaps.py --lang es --stage apply
    python3 -u scripts/translate_phrase_gaps.py --lang all --stage verify   # etc.
"""
import argparse
import importlib.util
import json
import random
import re
import sqlite3
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

LANG_NAMES = {
    "es": "西班牙语", "it": "意大利语", "pt": "葡萄牙语",
    "de": "德语", "fr": "法语",
}
SRC = "model:deepseek-v4-flash"
# Reviewed 2026-12-15 from the 94 no-source translations; these two read as
# literal renderings rather than an established Chinese equivalent -> blank.
REJECT = {
    ("de", "21979"): "wo gehobelt wird, fallen Späne: 有得必有失 不是确切对应",
    ("fr", "18548"): "les mouches ont changé d’âne: 苍蝇换了驴 是字面直译，未给惯用义",
}
HAN = re.compile(r"[一-鿿]")
META = re.compile(r"的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|"
                  r"标准拼写|拼写|另一种拼写|旧写法|另一种写法)$")
TAIL = re.compile(r"[。．.!！?？；;]$")
LATIN = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ]{3,}")
EN_META_ZH = re.compile(r"^(另一种|异体|变体|别名|缩写|复数|过去式|分词|参见)")


def load_slot(lang):
    p = ROOT / lang / "pipeline" / "slot_translate.py"
    spec = importlib.util.spec_from_file_location(f"slot_translate_{lang}", p)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.CHUNK = 100
    mod.CONC = 60
    return mod


def read_jsonl(p):
    if not Path(p).exists():
        return []
    out = []
    for ln in open(p, encoding="utf-8"):
        try:
            out.append(json.loads(ln))
        except Exception:
            pass
    return out


def context_items(lang):
    p = ROOT / f"data/work/{lang}/phrases/gap_context.jsonl"
    items = []
    for r in read_jsonl(p):
        it = {
            "id": r["id"], "word": r["word"], "kind": r["kind"],
            "text": r["text"], "sense": r.get("sense", ""),
            "en": r.get("en_gloss", ""),
        }
        items.append(it)
    return items


def sys_prompt(lang):
    ln = LANG_NAMES[lang]
    return f"""你在给一部{ln}词典的「短语与习语」板块补中文释义。

输入是 JSON 数组，每项：
  `id`     标识号，原样回传（不是序号）
  `word`   这个表达挂在哪个词条下（只用于消歧，不要写进译文）
  `kind`   expression / proverb / collocation
  `text`   {ln}短语原文
  `sense`  源头给出的{ln}释义或注释（可能为空）
  `en`     英文释义（可能为空）

规则
1. 如果 `sense` 或 `en` 非空：以它为准，翻成简洁的中文词典释义（说的是这个表达的意思，
   不要只按 `text` 字面硬译）。
2. 如果 `sense` 和 `en` 都为空：只有当 `text` 确实是固定的习语/谚语/惯用表达、
   而且你确信它有公认含义时，才给简洁的中文对应说法；只要有一点拿不准，就给空字符串。
   绝对不要猜、不要按字面硬译。
3. 如果 `text` 只是专名、地名、动植物学名、普通词、片段或无法确定含义：给空字符串。
4. 不要输出元描述（如「…的异体形式」「…的缩写」「…的复数」「参见…」）。
5. 不要把原文抄回来；不要夹带{ln}单词（专名除外）；不加句末标点；
   不写「指」「表示」「意思是」这类引导语。
6. 简洁：一般不超过 20 个汉字；有 `sense`/`en` 且内容较多时可放宽到 40 字以内。
7. 粗俗/侮辱性表达照实给中文对应说法，不要回避、不要加注。

输出 JSON 数组：[{{"id": "标识号", "zh": "中文释义"}}]
只输出 JSON，不要解释。"""


def verify_prompt(lang):
    ln = LANG_NAMES[lang]
    return f"""你是{ln}词典的审校。输入是 JSON 数组，每项：
  `id`     标识号，原样回传
  `text`   {ln}短语原文
  `sense`  源头{ln}释义或注释（可能为空）
  `en`     英文释义（可能为空）
  `cand`   候选中文释义

请逐条审校 `cand`：
1. 如果 `sense` 或 `en` 非空：检查候选中文是否忠实表达该释义；语义错、明显漏义、
   照字面硬译、或夹带原文/元描述 ⇒ 改成准确简洁的中文。
2. 如果 `sense` 和 `en` 都为空：只有当候选中文确实是该固定表达的公认准确说法时才保留；
   否则改成空字符串。不能确认就留空，禁止猜测。
3. 专名、地名、动植物学名、普通词、片段、无法确定含义 ⇒ 空字符串。
4. 不要输出元描述；不要抄原文；不要夹带{ln}；不加句末标点；
   不写「指」「表示」「意思是」。
5. 简洁：一般不超过 20 个汉字；有 `sense`/`en` 时可放宽到 40 字以内。

输出 JSON 数组：[{{"id": "标识号", "zh": "审校后的中文或空字符串"}}]
只输出 JSON，不要解释。"""


def clean_zh(z):
    z = " ".join((z or "").split()).strip()
    z = TAIL.sub("", z).strip()
    if not z or not HAN.search(z):
        return None
    if META.search(z) or EN_META_ZH.search(z):
        return None
    if len(z) > 60:
        return None
    return z


def controls(items, got, title):
    c, ex = Counter(), {}
    seen = {}
    by_id = {i["id"]: i for i in items}
    for i in items:
        rec = got.get(i["id"])
        if not rec:
            continue
        z = (rec.get("zh") or "").strip()
        text = i["text"]
        if not z:
            c["留空"] += 1
            continue
        if not HAN.search(z):
            c["🔴 没有汉字"] += 1; ex.setdefault("🔴 没有汉字", (text, z))
        if z.lower() == text.strip().lower():
            c["🔴 抄原文"] += 1; ex.setdefault("🔴 抄原文", (text, z))
        if META.search(z) or EN_META_ZH.search(z):
            c["🔴 元描述"] += 1; ex.setdefault("🔴 元描述", (text, z))
        if TAIL.search(z):
            c["🔴 句末标点"] += 1; ex.setdefault("🔴 句末标点", (text, z))
        if len(LATIN.findall(z)) >= 2:
            c["🔴 夹带拉丁词"] += 1; ex.setdefault("🔴 夹带拉丁词", (text, z))
        if len(z) > max(40, len(text) * 2):
            c["🔴 过长"] += 1; ex.setdefault("🔴 过长", (text, z))
        seen.setdefault(z, set()).add(text)
    dup = sum(len(v) for v in seen.values() if len(v) > 3)
    n = max(len(items), 1)
    print(f"\n═══ {title}（{len(items)} 条，已有答复 {len(got)}）═══")
    for k, v in c.most_common():
        print(f"   {k:24s} {v:6d}  {100*v/n:5.1f}%")
        if k in ex:
            print(f"      例：{ex[k][0][:40]} → {ex[k][1][:40]}")
    print(f"   {'同一中文对应 >3 条原文':24s} {dup:6d}")
    hard = [k for k in c if k.startswith("🔴") and c[k] > 0.02 * n]
    print("   " + ("🔴 硬闸红：" + "；".join(hard) if hard else "✅ 自动硬闸过"))
    return not hard


def stage_translate(lang, limit):
    items = context_items(lang)
    if limit:
        # deterministic stratified sample: half with context, half without
        withc = [i for i in items if i["sense"] or i["en"]]
        without = [i for i in items if not i["sense"] and not i["en"]]
        rng = random.Random(20261215)
        n1 = min(len(withc), limit // 2)
        n2 = min(len(without), limit - n1)
        items = rng.sample(withc, n1) + rng.sample(without, n2)
        rng.shuffle(items)
    out = ROOT / f"data/work/{lang}/phrases/gap_zh.jsonl"
    slot = load_slot(lang)
    fields = ("id", "word", "kind", "text", "sense", "en")
    slot.translate(items, sys_prompt(lang), out,
                   fields=fields, keep=fields,
                   key_field="id", answer_field="zh", land="id")
    got = {r["id"]: r for r in read_jsonl(out)}
    controls(items, got, f"{lang} 翻译第一遍")
    # report non-empty count in this item set
    ne = sum(1 for i in items if (got.get(i["id"], {}).get("zh") or "").strip())
    print(f"■ {lang}: 非空 {ne} / {len(items)}（{100*ne/max(1,len(items)):.1f}%）")
    if limit:
        print("\n═══ 小样（每条最多 5 个，交替显示）═══")
        rng = random.Random(3)
        shown = 0
        for i in rng.sample(items, min(len(items), 40)):
            z = (got.get(i["id"], {}).get("zh") or "").strip()
            flag = "有源" if (i["sense"] or i["en"]) else "无源"
            print(f"  [{flag}] {i['text'][:48]:48s} → {z or '（空）'}")
            shown += 1
            if shown >= 40:
                break


def stage_verify(lang):
    items = context_items(lang)
    pass1 = {r["id"]: r for r in read_jsonl(
        ROOT / f"data/work/{lang}/phrases/gap_zh.jsonl")}
    cand = []
    for i in items:
        z = (pass1.get(i["id"], {}).get("zh") or "").strip()
        if not z:
            continue
        cand.append({"id": i["id"], "text": i["text"], "sense": i["sense"],
                     "en": i["en"], "cand": z})
    out = ROOT / f"data/work/{lang}/phrases/gap_zh_verify.jsonl"
    slot = load_slot(lang)
    fields = ("id", "text", "sense", "en", "cand")
    slot.translate(cand, verify_prompt(lang), out,
                   fields=fields, keep=fields,
                   key_field="id", answer_field="zh", land="id")
    got = {r["id"]: r for r in read_jsonl(out)}
    # Check verify output against pass1
    keep = drop = 0
    diffs = []
    for c in cand:
        v = (got.get(c["id"], {}).get("zh") or "").strip()
        if v:
            keep += 1
            if v != c["cand"]:
                diffs.append((c["text"], c["cand"], v))
        else:
            drop += 1
    print(f"■ {lang}: 候选 {len(cand)} ｜ 审校保留 {keep} ｜ 审校留空 {drop} ｜ 修正 {len(diffs)}")
    for text, a, b in diffs[:15]:
        print(f"   修正：{text[:40]}  {a} → {b}")
    controls(cand, got, f"{lang} 审校（以审校输出计）")


def stage_apply(lang):
    items = {i["id"]: i for i in context_items(lang)}
    pass1 = {r["id"]: r for r in read_jsonl(
        ROOT / f"data/work/{lang}/phrases/gap_zh.jsonl")}
    ver = {r["id"]: r for r in read_jsonl(
        ROOT / f"data/work/{lang}/phrases/gap_zh_verify.jsonl")}
    con = sqlite3.connect(f"file:data/db/synapse-dict-{lang}.sqlite?mode=ro", uri=True)
    current = {str(r[0]) for r in con.execute(
        """SELECT p.id FROM phrase p WHERE p.hidden=0
           AND NOT EXISTS (SELECT 1 FROM phrase_gloss g
                           WHERE g.phrase_id=p.id AND g.lang='zh'
                             AND trim(g.text)<>'')""").fetchall()}
    con.close()
    rows = []
    for pid, ctx in items.items():
        if pid not in current:
            continue
        if (lang, pid) in REJECT:
            continue
        v = (ver.get(pid, {}).get("zh") or "").strip()
        if not v:
            continue
        z = clean_zh(v)
        if not z:
            continue
        rows.append((int(pid), z))
    print(f"■ {lang}: 可写 {len(rows)} 行（候选 {sum(1 for r in ver.values() if (r.get('zh') or '').strip())}）")
    if not rows:
        return
    sys.path.insert(0, str(ROOT / lang))
    sys.path.insert(0, str(ROOT / lang / "pipeline"))
    for m in ("paths", "dbtool", "intake_layers", "small_undo"):
        sys.modules.pop(m, None)
    import dbtool  # noqa: E402
    with dbtool.session(f"{lang}-phrase-gap-zh",
                        expect={"#phrase_gloss": len(rows)},
                        small=len(rows) + 10) as s:
        s.executemany(
            "INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
            "VALUES (?, 'zh', ?, ?)", [(pid, z, SRC) for pid, z in rows])
    print("✓ 写入完成")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True)
    ap.add_argument("--stage", required=True,
                    choices=["translate", "verify", "apply"])
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    langs = ["es", "it", "pt", "de", "fr"] if a.lang == "all" else [a.lang]
    for l in langs:
        if a.stage == "translate":
            stage_translate(l, a.limit)
        elif a.stage == "verify":
            stage_verify(l)
        else:
            stage_apply(l)


if __name__ == "__main__":
    main()
