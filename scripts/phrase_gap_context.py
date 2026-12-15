#!/usr/bin/env python3
"""Build free context for visible phrases that still have no Chinese gloss.

Output: data/work/<lang>/phrases/gap_context.jsonl

For each phrase row (hidden=0, no zh in phrase_gloss), collect:
  · source-language definition / note from the local edition dump
    (es/it: `sense`; pt: nested `senses[].glosses`; de: `note`;
     fr: `sense` / `raw_tags`)
  · English gloss from the English-edition kaikki slice when the phrase
    itself has a top-level entry there (meta "alternative form of ..." is
    deliberately dropped).

Usage:
    python3 scripts/phrase_gap_context.py --lang es
    python3 scripts/phrase_gap_context.py --lang all
"""
import argparse
import gzip
import json
import re
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

LANGS = {
    "es": {
        "dump": ROOT / "data/dumps/eswiktionary.jsonl.gz",
        "kaikki": ROOT / "data/dumps/kaikki.org-dictionary-Spanish.jsonl",
        "fields": {"expression": "idioms", "proverb": "proverbs"},
        "def_fn": "es_it",
    },
    "it": {
        "dump": ROOT / "data/dumps/itwiktionary.jsonl.gz",
        "kaikki": ROOT / "data/dumps/kaikki.org-dictionary-Italian.jsonl",
        "fields": {"expression": "proverbs"},
        "def_fn": "es_it",
    },
    "pt": {
        "dump": ROOT / "data/dumps/ptwiktionary.jsonl.gz",
        "kaikki": ROOT / "data/dumps/kaikki.org-dictionary-Portuguese.jsonl",
        "fields": {"expression": "expressions"},
        "def_fn": "pt",
    },
    "de": {
        "dump": ROOT / "data/dumps/dewiktionary.jsonl.gz",
        "kaikki": ROOT / "data/dumps/kaikki.org-dictionary-German.jsonl",
        "fields": {"expression": "expressions", "proverb": "proverbs"},
        "def_fn": "de",
    },
    "fr": {
        "dump": ROOT / "data/dumps/frwiktionary.jsonl.gz",
        "kaikki": ROOT / "data/dumps/kaikki.org-dictionary-French.jsonl",
        "fields": {"proverb": "proverbs"},
        "def_fn": "fr",
    },
}

EN_META = re.compile(
    r"^(alternative|obsolete|archaic|dated|nonstandard|misspelling|plural|singular|"
    r"feminine|masculine|inflection|form|variant|synonym|diminutive|augmentative|"
    r"abbreviation|initialism|acronym|past|present|comparative|superlative|"
    r"third-person|first-person|second-person)\b", re.I)


def source_def(lang, x):
    """Extract a definition-like string from one source `expressions` item."""
    kind = LANGS[lang]["def_fn"]
    if kind == "es_it":
        v = x.get("sense")
        return str(v).strip() if v else ""
    if kind == "pt":
        parts = []
        for s in x.get("senses") or []:
            if not isinstance(s, dict):
                continue
            for g in s.get("glosses") or []:
                g = str(g).strip()
                if g:
                    parts.append(g)
        return "; ".join(dict.fromkeys(parts))
    if kind == "de":
        v = x.get("note")
        return str(v).strip() if v else ""
    if kind == "fr":
        parts = []
        if x.get("sense"):
            parts.append(str(x["sense"]).strip())
        for t in x.get("raw_tags") or []:
            t = str(t).strip()
            if t:
                parts.append(t)
        return "; ".join(dict.fromkeys(parts))
    return ""


WORD_RE = re.compile(rb'"word": ("(?:[^"\\]|\\.)*")')


def english_glosses(path, targets):
    """Return {phrase: english gloss} for top-level entries in kaikki slice.

    macOS grep -F -f with thousands of patterns is pathologically slow (tens
    of minutes).  Scan the JSONL once with a cheap regex, and json-parse only
    the few lines whose `"word"` value is in the target set.  The matched word
    is decoded and compared against the top-level `word` key to avoid nested
    relation entries (a nested `"word": "pie"` must not count as entry "pie").
    """
    if not targets or not Path(path).exists():
        return {}
    tbytes = {json.dumps(t, ensure_ascii=False).encode(): t for t in targets}
    out = {}
    with open(path, "rb") as fh:
        for line in fh:
            hit = False
            for m in WORD_RE.finditer(line):
                if m.group(1) in tbytes:
                    hit = True
                    break
            if not hit:
                continue
            try:
                d = json.loads(line)
            except Exception:
                continue
            w = d.get("word")
            if w not in targets:
                continue
            glosses = []
            for s in d.get("senses") or []:
                for g in s.get("glosses") or []:
                    g = str(g).strip()
                    if not g or EN_META.match(g):
                        continue
                    if g not in glosses:
                        glosses.append(g)
            if glosses:
                out[w] = "; ".join(glosses[:3])
    return out


def build(lang):
    cfg = LANGS[lang]
    db = ROOT / f"data/db/synapse-dict-{lang}.sqlite"
    out = ROOT / f"data/work/{lang}/phrases/gap_context.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect("file:%s?mode=ro" % db, uri=True)
    rows = con.execute("""
        SELECT p.id, d.word, p.kind, p.text, p.src
          FROM phrase p JOIN dict d ON d.id = p.word_id
         WHERE p.hidden = 0
           AND NOT EXISTS (SELECT 1 FROM phrase_gloss g
                            WHERE g.phrase_id = p.id AND g.lang = 'zh'
                              AND trim(g.text) <> '')
         ORDER BY p.id""").fetchall()
    con.close()
    fields = cfg["fields"]
    by_key = {}
    for pid, w, k, text, src in rows:
        fld = fields.get(k)
        if not fld:
            continue
        by_key.setdefault((w, fld, text.strip()), []).append(pid)
    words = {w for w, _f, _t in by_key}
    defs = {}
    with gzip.open(cfg["dump"], "rb") as fh:
        for line in fh:
            # cheap prefilter before full json parse
            if b'"expressions"' not in line and b'"proverbs"' not in line \
                    and b'"idioms"' not in line:
                continue
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != lang:
                continue
            w = e.get("word")
            if w not in words:
                continue
            for fld in set(fields.values()):
                for x in e.get(fld) or []:
                    if not isinstance(x, dict):
                        continue
                    text = (x.get("word") or "").strip()
                    pids = by_key.get((w, fld, text))
                    if not pids:
                        continue
                    d = source_def(lang, x)
                    if d:
                        for pid in pids:
                            if pid not in defs or len(d) > len(defs[pid]):
                                defs[pid] = d
    texts = {r[3].strip() for r in rows}
    eng = english_glosses(cfg["kaikki"], texts)
    n_def = n_en = 0
    with out.open("w", encoding="utf-8") as fh:
        for pid, w, k, text, src in rows:
            d = defs.get(pid, "")
            e = eng.get(text.strip(), "")
            if d:
                n_def += 1
            if e:
                n_en += 1
            rec = {"id": str(pid), "word": w, "kind": k, "text": text,
                   "src": src or "", "sense": d, "en_gloss": e}
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(f"{lang}: rows {len(rows)} | source def {n_def} | en gloss {n_en} "
          f"| any context {sum(1 for r in rows if defs.get(r[0]) or eng.get(r[3].strip()))}")
    print("  ->", out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True, help="es/it/pt/de/fr or all")
    a = ap.parse_args()
    langs = list(LANGS) if a.lang == "all" else [a.lang]
    for l in langs:
        build(l)


if __name__ == "__main__":
    main()
