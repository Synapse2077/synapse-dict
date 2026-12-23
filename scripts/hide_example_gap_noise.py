#!/usr/bin/env python3
"""缺中文例句审计的第一步：把明确不是例句的可见行 `hidden=1`（可逆）。

只处理「可见（hidden=0）且没有中文译文」的行；不动 affix 构词式
（现行方针是不翻译它们，见 en/fixes/hide_non_examples.py 与
ru/pipeline/criteria.py:example_needs_translation）。不动 rest/short_fragment
（可能是真例句，留给下一步核对/翻译）。es 的 example 表没有 hidden 列，
本脚本跳过 es。

用法（仓库根）：
    python3 scripts/hide_example_gap_noise.py --lang fr --apply
    for L in en pt fr ja de vi; do python3 scripts/hide_example_gap_noise.py --lang $L --apply; done
"""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import re

GREEK = re.compile(r"[Ͱ-Ͽἀ-῿]")
URL_ONLY = re.compile(r"^\s*https?://\S+\s*$", re.I)
REL_RE = re.compile(r"(?i)^\s*(?:"
    r"(?:near-)?synonyms?\s*:|antonyms?\s*:|coordinat(?:e|ing) terms?\s*:|"
    r"hypernyms?\s*:|hyponyms?\s*:|meronyms?\s*:|holonyms?\s*:|related terms?\s*:|"
    r"see also\s*:|s[ií]mbolo\s*:|pitch contour\s*:|for quotations using this term, see citations|"
    r"alternative forms?\s*:|former spelling\s*:|obs\.\s*:|nota\s*:|note\s*:|voir la note|"
    r"απογονοι|≈\s*συνώνυμα|≠\s*αντώνυμα|→\s*(?:δείτε|voir))")
MAINT_RE = re.compile(r"(?i)^\s*(?:"
    r"see citations?:|"
    r"\[(?:see title|title|in title|see the title already|see chapter title|"
    r"headword only present in title|see title\.?|pornographic picture omitted|"
    r"joe bartolozzi reaction image|see the title)\]\s*(?:\[…\])?|"
    r"\[from late \d+(?:st|nd|rd|th) c\.?\]|"
    r"\((?:see title\.?|please add [^)]*)\)|"
    r"\[(?:please add|see citation|see citations)[^\]]*\]|"
    r"see .* for (?:examples|more details?|details?)\.?$|"
    r"for quotations using this term, see citations)")
PAREN_NOTE = re.compile(r"^\s*\(.*\)\s*$", re.S)
WIKI_RE = re.compile(r"\{\{|\}\}|\[\[|\]\]|^\s*template:|\\\\(?:key|drums|clef|tempo|begin|override|repeat)|\{\|\s*class=", re.I)
YEAR_RE = re.compile(r"^\s*(?:c\.\s*)?(1[4-9]\d\d|20[0-2]\d)\b")
ENG_NOTE = re.compile(r"^(?:This|Used|Often|Generally|More|As an example|Examples?|About|The|A|In|Note|See|Depending|Literally|from|by|When|If|Only|Usually|Mostly|Chiefly|Specifically|Originally|Sometimes|Now|Also|Including|Can|May|It|They|There|Compare|Otherwise|Commonly|Formerly|No longer|Mainly|Especially|Primarily|Rarely|Occasionally|Old|Modern|Currently|Among|Such|One|Both|Not|Since|Although|While|Unlike|Like|Through|After|Before|During|Without|With|For|On|At|To|Of|You|We|These|Those|It�s)\b")


def has_kana(t):
    return bool(re.search(r"[ぁ-ゖァ-ヺ]", t))


def has_han(t):
    return bool(re.search(r"[一-鿿㐀-䶿]", t))


def nonlatin_dominant(t):
    latin = len(re.findall(r"[A-Za-zÀ-ÿ]", t))
    other = len(re.findall(r"[^\W\d_A-Za-zÀ-ÿ]", t, re.UNICODE))
    return other >= 3 and other > latin


def load(lang):
    db = sqlite3.connect(f"data/db/synapse-dict-{lang}.sqlite")
    db.row_factory = sqlite3.Row
    cols = [r[1] for r in db.execute("PRAGMA table_info(example)")]
    if "word_id" in cols:
        w, join = "d.word", "JOIN dict d ON d.id=e.word_id"
    else:
        w, join = "e.word", ""
    tx = "COALESCE(e.text_pub,e.text)" if "text_pub" in cols else "e.text"
    hid = "AND e.hidden=0" if "hidden" in cols else ""
    gcols = [r[1] for r in db.execute("PRAGMA table_info(example_gloss)")]
    gt = "COALESCE(g.text_pub,g.text)" if "text_pub" in gcols else "g.text"
    q = f"""SELECT e.id, {w} word, {tx} text, e.ref, e.src
    FROM example e {join} WHERE 1=1 {hid}
    AND NOT EXISTS (SELECT 1 FROM example_gloss g WHERE g.example_id=e.id
                    AND g.lang='zh' AND trim(coalesce({gt},''))<>'') ORDER BY e.id"""
    return [dict(r) for r in db.execute(q)]


def classify(lang, r):
    w = (r["word"] or "").strip()
    t = (r["text"] or "").strip()
    src = r["src"] or ""
    ref = r["ref"] or ""
    if not t:
        return "empty"
    if w.startswith("-") or w.endswith("-"):
        return "affix_derivation"
    if URL_ONLY.match(t) or not any(ch.isalnum() for ch in t):
        return "noise_meta"
    if WIKI_RE.search(t) or MAINT_RE.match(t) or REL_RE.match(t) or PAREN_NOTE.match(t):
        return "noise_meta"
    if lang == "fr":
        if src == "el-edition" and GREEK.search(t):
            return "foreign_or_zh"
        if GREEK.search(t) and not re.search(r"[A-Za-zÀ-ÿ]", t):
            return "foreign_or_zh"
    if lang == "ja":
        if src == "zh-edition" and has_han(t) and not has_kana(t):
            if re.search(r"[这的一不了是么吗呢吧啊他我你您们个说为还把被着得地]", t) or re.search(r"粘合|内聚|日語|種植|順序|如下", t):
                return "foreign_or_zh"
        if not (has_kana(t) or has_han(t)):
            return "foreign_or_zh"
        if ENG_NOTE.match(t) and re.search(r"[A-Za-z]{3,}", t) and not any(
                len(re.findall(r"[ぁ-ゖァ-ヺ一-鿿㐀-䶿]", ln)) >= 6 for ln in t.splitlines()):
            return "noise_meta"
        if "http" not in t and re.match(r'^[A-Za-z"“]', t) and len(re.findall(r"[A-Za-z]{2,}", t)) >= 3 and re.search(
                r"\b(?:the|is|are|was|were|used|meaning|from|sense|term|word|usually|often|also|not|when|that|this|with|for|in|of|and|to|as|by|or|see)\b", t) and not any(
                len(re.findall(r"[ぁ-ゖァ-ヺ一-鿿㐀-䶿]", ln)) >= 6 for ln in t.splitlines()):
            return "noise_meta"
    if lang == "ru" and not re.search(r"[А-Яа-яЁё]", t):
        return "foreign_or_zh"
    if lang in ("en", "pt", "de", "es", "vi"):
        if GREEK.search(t) and not re.search(r"[A-Za-zÀ-ÿ]", t):
            return "foreign_or_zh"
        if nonlatin_dominant(t):
            return "foreign_or_zh"
    if lang == "es" and has_han(t):
        return "foreign_or_zh"
    if lang == "en" and not re.search(r"[A-Za-z]", t) and re.search(r"[؀-ۿ぀-ヿ一-鿿]", t):
        return "foreign_or_zh"
    if lang == "fr" and src == "zh-edition" and has_han(t) and not re.search(r"[A-Za-zÀ-ÿ]", t):
        return "foreign_or_zh"
    if re.match(r"^\s*(?:#F0C300|#DFA003)", t):
        return "noise_meta"
    if re.match(r"^\s*(?:Obs\.:|Nota:|Voir la note|→ δείτε|≠|≈|\*)", t, re.I):
        return "noise_meta"
    if re.match(r"^\s*(?:bildhaft:|jugendsprachl\.|finanzmath\.|ostdt\.|westdt\.|winzerspr\.)", t):
        return "noise_meta"
    if re.match(r"^\s*(?:Duden online|Digitales Wörterbuch|Wikipedia-Artikel|Uni Leipzig|Fehlender Parameter|Jacob Grimm, Wilhelm Grimm)", t):
        return "citation_biblio"
    if lang == "de" and re.search(r"\b(?:ISBN|ISSN)\b", t) and re.search(r"\b(?:Auflage|Verlag|Dudenverlag|Seite \d|Wörterbuch|Lexikon)\b", t):
        return "citation_biblio"
    if lang == "pt" and (ref.startswith(",") or "página" in ref.lower()):
        return "citation_biblio"
    if lang == "pt" and re.match(r"^\s*(?:revista\s|jornal\s)", t, re.I) and re.search(r"\b(?:ISSN|Nº|n\.|de \d{4})\b", t):
        return "citation_biblio"
    if re.match(r"^\s*(?:\[?\d{1,2}:\d|\(?\d{4}\)\s+[A-Z][a-z]+)", t):
        return "citation_biblio"
    if re.search(r"\b(?:ISBN|ISSN|Abgerufen|Seite \d|S\. \d|Hrsg\.|Herausgeber|Verlag)\b", t) and not re.search(r'[„"]', t):
        return "citation_biblio"
    if YEAR_RE.match(t):
        if lang == "fr":
            return "rest" if "\n" in t else "citation_biblio"
        if lang == "ja":
            return "rest"
        return "citation_biblio"
    if re.search(r"[=→⇒≅]|\\|\b\d+\.\s*[A-Za-z]?\d*\.?[a-h]\d", t) and (len(t) < 160 or re.search(r"[∑∫]|\\|[a-zA-Z]\d", t)):
        if not re.search(r"[.!?…]", t) or len(t) < 80:
            return "formula_symbol"
    if lang != "ja" and not re.search(r"[.!?…]", t) and len(t.split()) <= 4:
        if lang == "es":
            if re.match(r"^[\(\[«—\-]", t) or re.fullmatch(r"[\d\W]+", t):
                return "noise_meta"
            return "short_phrase"
        return "short_fragment"
    return "rest"


HIDE_CATS = {"noise_meta", "foreign_or_zh", "citation_biblio", "short_fragment"}
# 逐条例外：正文前是德/法真短语、后面粘着书目；不当作纯书目隐掉
EXEMPT = {"fr": {1598699}}
# vi：9 条逐条读过，全部不是越南语例句（见 docs/BACKLOG.md G174）
VI_NON_EXAMPLES = {
    137: "构词/缩略示意：lương → lg",
    5478: "英文释义而非例句：in case",
    7022: "英文引文（非越南语例句）",
    8701: "人名，不是例句",
    25951: "词表：Ú, liu, cống, xê, xang, xừ.",
    50298: "产品名碎片：Win XP",
    50299: "产品名碎片：Win 10",
    63353: "叠词形式，不是句子：Lôm lốp",
    73731: "词义注记而非例句：'tỉnh, province",
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True)
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    L = a.lang
    if L == "es":
        raise SystemExit("🔴 es 没有 hidden 列，不在这里处理")
    sys.path.insert(0, str(ROOT / L))
    import dbtool
    rows = load(L)
    targets = [r for r in rows if classify(L, r) in HIDE_CATS and r["id"] not in EXEMPT.get(L, set())]
    if L == "vi":
        targets = [r for r in rows if r["id"] in VI_NON_EXAMPLES]
        if len(targets) != 9:
            raise SystemExit("🔴 vi 缺中文例句不是预期的 9 条：%d" % len(targets))
    print(f"■ {L}: 缺中文例句 {len(rows)}，本次隐藏 {len(targets)}")
    for r in targets[:10]:
        print(f"   [{r['id']}] {r['word']!r} :: {r['text'][:100]!r}")
    if not a.apply:
        print("(dry-run；加 --apply 写库)")
        return
    con = sqlite3.connect(f"file:data/db/synapse-dict-{L}.sqlite?mode=ro", uri=True)
    before_rows = con.execute("SELECT COUNT(*) FROM example").fetchone()[0]
    before_gl = con.execute("SELECT COUNT(*) FROM example_gloss").fetchone()[0]
    has_why = "hidden_why" in [r[1] for r in con.execute("PRAGMA table_info(example)")]
    con.close()
    ids = [r["id"] for r in targets]
    with dbtool.session(f"example-gap-noise-{L}", small=len(ids) + 20) as s:
        if has_why:
            for r in targets:
                why = VI_NON_EXAMPLES.get(r["id"]) if L == "vi" else ("缺中文例句审计：非例句/" + classify(L, r))
                s.execute("UPDATE example SET hidden=1, hidden_why=? WHERE id=? AND hidden=0", (why, r["id"]))
        else:
            s.executemany("UPDATE example SET hidden=1 WHERE id=? AND hidden=0", [(i,) for i in ids])
    con = sqlite3.connect(f"file:data/db/synapse-dict-{L}.sqlite?mode=ro", uri=True)
    after_rows = con.execute("SELECT COUNT(*) FROM example").fetchone()[0]
    after_gl = con.execute("SELECT COUNT(*) FROM example_gloss").fetchone()[0]
    hidden = con.execute("SELECT COUNT(*) FROM example WHERE id IN (%s) AND hidden=1" % ",".join("?" * len(ids)) if ids else "SELECT 0", ids).fetchone()[0]
    bad = con.execute("SELECT COUNT(*) FROM example e JOIN example_gloss g ON g.example_id=e.id WHERE e.hidden=1 AND g.lang='zh' AND e.id IN (%s)" % ",".join("?" * len(ids)) if ids else "SELECT 0", ids).fetchone()[0]
    print(f"✓ 写后：example {before_rows}→{after_rows}，gloss {before_gl}→{after_gl}，目标已隐藏 {hidden}/{len(ids)}，带中文残留 {bad}")
    con.close()


if __name__ == "__main__":
    main()
