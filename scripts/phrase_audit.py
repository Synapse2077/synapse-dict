#!/usr/bin/env python3
"""P0 审计：十门「源头明示的固定表达」清单与落点评估。2026-12-11。

只读，不写任何库。产出 `data/work/phrase_audit/<lang>.json` 与终端汇总。

═══ 为什么要这份审计 ═══
用户 2026-12-11 定：把固定搭配/固定表达/习语/谚语统一进 `collocation` 表，
写入时带 `kind`，展示直接查表、不再在渲染时剥离。开工前必须先回答：
每一门**源头明示**的候选各有多少、有没有中文、能不能挂义项、与现有表重合多少。

═══ 三个信号（只认源头明示，**不用模型判断**）═══
A. 例句标签：`example.tags` 里以 collocation/proverb/idiom/saying/expression/phrase
   开头的行（`|` 后的语域标签归到同一句）。
B. 条目级字段：本地版 dump 的 `expressions` / `proverbs` / `idioms` / `phrases` /
   `collocations` 字段（英文版 kaikki 切片**没有**这些字段，实测 4,000 条 0 命中）。
C. 词典里现成的固定表达条目：`dict.pos` 为 phrase/proverb 一类的**词头**，
   已有中文释义；它们不是「挂在某个词下」的短语，需要另外决定怎么连到组成词。

用法（仓库根目录）：
    python3 -u scripts/phrase_audit.py            # 全量，约 8–12 分钟
    python3 -u scripts/phrase_audit.py --lang de  # 单门
"""
import argparse
import gzip
import json
import os
import re
import sqlite3
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DUMPS = ROOT / "data" / "dumps"
DB = ROOT / "data" / "db"
OUT = ROOT / "data" / "work" / "phrase_audit"

# 本地版（源头字段所在）与英文版切片（建库基准，实测没有这些字段）
LOCAL = {
    "es": ("eswiktionary.jsonl.gz", "es"),
    "it": ("itwiktionary.jsonl.gz", "it"),
    "fr": ("frwiktionary.jsonl.gz", "fr"),
    "pt": ("ptwiktionary.jsonl.gz", "pt"),
    "de": ("dewiktionary.jsonl.gz", "de"),
    "ja": ("kaikki.org-jawiktionary-Japanese.jsonl", "ja"),
    "ko": ("kaikki.org-kowiktionary-Korean.jsonl", "ko"),
    "vi": ("kaikki.org-viwiktionary-Vietnamese.jsonl.gz", "vi"),
    "ru": ("kaikki.org-ruwiktionary-Russian.jsonl.gz", "ru"),
}
FIELDS = ("expressions", "proverbs", "idioms", "phrases", "collocations")
PHRASE_TAG = re.compile(r"^(collocation|proverb|idiom|saying|expression|phrase)", re.I)
# C 信号：词典里作为词头收录的固定表达。各门 pos 码不同（实测）。
PHRASE_POS = {
    "en": ("phrase", "prep_phrase", "adv_phrase"),
    "es": ("phr", "prov", "loc"),
    "it": ("phr", "prov"),
    "fr": ("phr", "prov"),
    "pt": ("phr", "prov"),
    "de": ("phr", "prov"),
    "ja": ("phrase", "prov", "exp"),
    "ko": ("phrase", "proverb", "idiom"),
    "vi": ("phrase", "proverb"),
    "ru": ("phrase", "prov"),
}


def opener(p):
    return gzip.open(p, "rt", encoding="utf-8") if str(p).endswith(".gz") else open(p, encoding="utf-8")


def norm(s):
    return (s or "").strip().lower()


def scan_local(lang, path, code):
    """扫本地版：字段 → 条目/条数/去重/异常/样本。"""
    stat = {f: Counter() for f in FIELDS}
    distinct = {f: set() for f in FIELDS}
    samples = {f: [] for f in FIELDS}
    n = 0
    t0 = time.time()
    with opener(path) as fh:
        for line in fh:
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != code:
                continue
            n += 1
            for fld in FIELDS:
                arr = e.get(fld) or []
                if not arr:
                    continue
                stat[fld]["entries"] += 1
                for x in arr:
                    if isinstance(x, str):
                        t, si, tags, raw = x, None, [], []
                    else:
                        t = x.get("word") or ""
                        si = x.get("sense_index")
                        tags = x.get("tags") or []
                        raw = x.get("raw_tags") or []
                    t = t.strip()
                    stat[fld]["items"] += 1
                    if not t:
                        stat[fld]["empty"] += 1
                        continue
                    key = norm(t)
                    distinct[fld].add(key)
                    if not si:
                        stat[fld]["no_sense_index"] += 1
                    # ⚠️ 「单字符/无空格」不是通用判据：日语韩语短语可以没有空格。
                    #    这里只对**用空格分词的语言**记录，报告里注明。
                    if " " not in t:
                        stat[fld]["no_space"] += 1
                    if any((z or "").strip() == "" for z in raw):
                        stat[fld]["empty_raw_tag"] += 1
                    if any(c in t for c in "[]{}<>|"):
                        stat[fld]["markup"] += 1
                    if len(samples[fld]) < 8:
                        samples[fld].append(t[:120])
    print(f"   {lang}: {n:,} 条目标语言条目，{time.time()-t0:.1f}s")
    return {
        "entries": n,
        "fields": {
            f: {**dict(stat[f]), "distinct": len(distinct[f]), "samples": samples[f]}
            for f in FIELDS if stat[f]["items"]
        },
        "_distinct": distinct,
    }


def db_audit(lang):
    """库侧：例句标签、现有 collocation 表、词头级固定表达条目。"""
    p = DB / f"synapse-dict-{lang}.sqlite"
    if not p.exists():
        return None
    c = sqlite3.connect(f"file:{p}?mode=ro", uri=True)
    out = {}
    # A. 例句标签
    agg = {}
    try:
        rows = c.execute("select tags, count(*) from example where tags is not null and tags<>'' "
                         "group by tags").fetchall()
    except Exception:
        rows = []
    for tag, n in rows:
        first = tag.split("|")[0]
        if not PHRASE_TAG.match(first):
            continue
        k = first.lower()
        a = agg.setdefault(k, {"examples": 0, "zh": 0, "sense": 0})
        a["examples"] += n
    for k in agg:
        agg[k]["zh"] = c.execute(
            "select count(*) from example e where e.tags like ? and exists("
            " select 1 from example_gloss g where g.example_id=e.id and g.lang='zh')",
            (k + "%",)).fetchone()[0]
        agg[k]["sense"] = c.execute(
            "select count(*) from example where tags like ? and sense_id is not null",
            (k + "%",)).fetchone()[0]
    out["example_tags"] = agg
    # 现有 collocation 表
    try:
        cols = [r[1] for r in c.execute("pragma table_info(collocation)")]
        n = c.execute("select count(*) from collocation").fetchone()[0]
        srcs = dict(c.execute("select src, count(*) from collocation group by src").fetchall()) \
            if "src" in cols else {}
        texts = {norm(t) for (t,) in c.execute("select text from collocation")}
        out["table"] = {"rows": n, "cols": cols, "src": srcs, "distinct_text": len(texts)}
    except Exception as e:
        out["table"] = {"error": str(e)}
        texts = set()
    # C. 词头级固定表达条目（有中文的）
    poss = PHRASE_POS.get(lang, ())
    if poss:
        q = ",".join("?" * len(poss))
        out["phrase_pos"] = {
            "entries": c.execute(f"select count(*) from dict where pos in ({q})", poss).fetchone()[0],
            "with_zh": c.execute(
                f"""select count(*) from dict d where d.pos in ({q}) and exists(
                    select 1 from sense s join sense_gloss g on g.sense_id=s.id and g.lang='zh'
                     where s.word_id=d.id)""", poss).fetchone()[0],
            # ru/vi 没有 collocation 表 ⇒ 返回 None，不许让整门审计崩掉。
            "in_table": _try_count(
                c,
                f"""select count(*) from dict d where d.pos in ({q}) and exists(
                    select 1 from collocation c where c.text=d.word)""", poss),
        }
        out["phrase_pos_words"] = {norm(w) for (w,) in
                                   c.execute(f"select word from dict where pos in ({q})", poss)}
    else:
        out["phrase_pos_words"] = set()
    c.close()
    return out


def _try_count(con, sql, args=()):
    try:
        return con.execute(sql, args).fetchone()[0]
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", choices=sorted(LOCAL) + ["en"], help="只跑一门")
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    langs = [a.lang] if a.lang else ["en"] + sorted(LOCAL)

    print("═══ P0：固定表达候选审计（只读）═══")
    for lang in langs:
        print(f"\n■ {lang}")
        entry = {"lang": lang}
        if lang in LOCAL:
            fn, code = LOCAL[lang]
            path = DUMPS / fn
            if path.exists():
                res = scan_local(lang, path, code)
                entry["source"] = {"file": fn, "entries": res["entries"], "fields": res["fields"]}
                entry["_distinct"] = res["_distinct"]
            else:
                print("   🔴 dump 不在：", fn)
        db = db_audit(lang)
        if db:
            # 重合度（只在内存里算，不落盘大集合）
            field_texts = set()
            for f in entry.get("_distinct", {}).values():
                field_texts |= f
            ex_texts = set()
            table_texts = set()
            p = DB / f"synapse-dict-{lang}.sqlite"
            c = sqlite3.connect(f"file:{p}?mode=ro", uri=True)
            try:
                for (t,) in c.execute("select text from example where tags is not null and tags<>''"):
                    if PHRASE_TAG.match((t or "").split("|")[0]):
                        ex_texts.add(norm(t))
            except Exception:
                pass
            try:
                table_texts = {norm(t) for (t,) in c.execute("select text from collocation")}
            except Exception:
                pass
            c.close()
            db["overlap"] = {
                "field_vs_table": len(field_texts & table_texts),
                "field_vs_example": len(field_texts & ex_texts),
                "example_vs_table": len(ex_texts & table_texts),
                "field_distinct": len(field_texts),
                "example_distinct": len(ex_texts),
                "table_distinct": len(table_texts),
            }
            entry["db"] = db
        entry.pop("_distinct", None)
        # JSON 落盘（集合不落盘）
        (OUT / f"{lang}.json").write_text(
            json.dumps(entry, ensure_ascii=False, indent=1, default=list), encoding="utf-8")

        # 终端汇总
        for f, s in (entry.get("source", {}).get("fields") or {}).items():
            print(f"   B.{f:12s} items={s['items']:7,} distinct={s['distinct']:7,} "
                  f"no_sense={s['no_sense_index']:7,} no_space={s.get('no_space',0):6,} "
                  f"markup={s.get('markup',0):4,}")
        for k, v in (entry["db"].get("example_tags") or {}).items():
            print(f"   A.{k:12s} examples={v['examples']:6,} zh={v['zh']:6,} sense={v['sense']:6,}")
        pp = entry["db"].get("phrase_pos")
        if pp:
            it = pp["in_table"]
            print(f"   C. 词头级固定表达 {pp['entries']:7,}  有中文 {pp['with_zh']:7,}  "
                  f"已在表里 {it if it is not None else '-':>6}")
        t = entry["db"].get("table") or {}
        if "rows" in t:
            print(f"   = 现有 collocation 表 {t['rows']:,} 行  src={t['src']}")
        ov = entry["db"].get("overlap")
        if ov:
            print(f"   ≈ 重合：字段∩表 {ov['field_vs_table']:,} ／ 字段∩例句 {ov['field_vs_example']:,} "
                  f"／ 例句∩表 {ov['example_vs_table']:,}")
    print(f"\n已写 {OUT}/<lang>.json")


if __name__ == "__main__":
    main()
