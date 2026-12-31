#!/usr/bin/env python3
"""先用免费来源给 ru 短语补中文（2026-12-31，照 de/es 的 fill_phrase_zh_free 模板）。

来源（只认源头已有中文，不调模型）：
1. dict 短语词条（pos 含 phrase/proverb）自己的可见中文；
2. zhwiktionary dump 的 ru 条目；
3. example_gloss 正文与短语逐字/归一相同的已有中文。

质量闸：有汉字、不是元描述、不带句末标点、标记残渣剔除、长度 ≤ max(40, 短语长度×2)。
不够的留给模型（另行报价/拍板）。

用法（仓库根）：
    python3 -u ru/fixes/fill_phrase_zh_free.py
    python3 -u ru/fixes/fill_phrase_zh_free.py --apply
"""
import argparse
import gzip
import json
import re
import sqlite3
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402
from dbtool import norm_ru                                      # noqa: E402
from pipeline import criteria                                   # noqa: E402
from pipeline.ingest_phrase_table import gloss_from_text        # noqa: E402

f = lambda n: format(n, ",")
HAS_HAN = re.compile(r"[\u4e00-\u9fff]")
TAIL = re.compile(r"[。．.!！?？;；、,，:：]$")
META = re.compile(r"^.+的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法|"
                  r"标准拼写|拼写|另一种拼写|复数|过去式|过去分词|现在分词|比较级|最高级|"
                  r"别称|全称|阴性形式|阳性形式|指小形式|表爱形式)$")
META_ALT = re.compile(r"^同[「“\"']")
META_FLEX = re.compile(r"(的屈折|的(主格|属格|与格|宾格|工具格|前置格|方位格|呼格|复数|单数|阴性|阳性))")
FLEX_ONLY = re.compile(r"^(?:(?:主格|属格|与格|宾格|工具格|前置格|方位格|呼格|复数|单数|阴性|阳性|中性|短尾|比较级|最高级)[/、，；\s]*)+$")
META_TRANSLIT = re.compile(r"^\S+\s*\([^)]*\)\s*的")
SRC_PHRASE = "dict:phrase-entry"
SRC_ZHWIKI = "zhwiktionary"
SRC_EXAMPLE = "example:gloss"
SRC_SAME = "phrase:same-text"


def clean(z, phrase=""):
    z = " ".join((z or "").split()).strip()
    z = z.lstrip("*•-– ").strip()
    z = re.sub(r"^(名词|动词|形容词|副词|介词|连词|数词|短语|习语|谚语)[:：]\s*", "", z)
    z = criteria.zh_simp(z)
    z = re.sub(r"^〈[^〉]{1,12}〉\s*", "", z)
    z = TAIL.sub("", z).strip()
    if not z or not HAS_HAN.search(z):
        return None
    if META.search(z) or META_ALT.match(z) or META_FLEX.search(z) or FLEX_ONLY.match(z) or META_TRANSLIT.match(z):
        return None
    if re.search(r"[*\[\]{}<>|=]", z):
        return None
    if phrase and z.lower() == phrase.lower():
        return None
    cap = max(40, len(phrase) * 2)
    segs = []
    for seg in re.split(r"[；;]", z):
        seg = seg.strip().strip("、，,")
        if not seg or META.match(seg) or META_ALT.match(seg) or len(seg) > cap:
            continue
        if seg not in segs:
            segs.append(seg)
    return segs[0] if segs else None


def pool(con):
    return con.execute("""
      SELECT p.id, p.word_id, p.kind, p.text, p.text_norm
        FROM phrase p
       WHERE p.hidden = 0
         AND NOT EXISTS (SELECT 1 FROM phrase_gloss g
                          WHERE g.phrase_id = p.id AND g.lang = 'zh')
       ORDER BY p.id""").fetchall()


def phrase_map(con, norms):
    out = {}
    for w, zh in con.execute("""
        SELECT d.word, (SELECT group_concat(t, '；') FROM (
                 SELECT DISTINCT COALESCE(g.text_pub, g.text) AS t
                   FROM sense s JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'zh'
                  WHERE s.word_id = d.id AND s.hidden = 0
                    AND TRIM(COALESCE(g.text_pub, g.text)) <> ''))
          FROM dict d
         WHERE d.pos LIKE '%phrase%' OR d.pos LIKE '%proverb%'"""):
        if not w or not zh:
            continue
        k = norm_ru(w)
        if k in norms and k not in out:
            c = clean(gloss_from_text(zh), w)
            if c:
                out[k] = (c, SRC_PHRASE)
    return out


def example_map(con, norms):
    out = {}
    for t, zh in con.execute("""
        SELECT COALESCE(x.text_pub, x.text), COALESCE(g.text_pub, g.text)
          FROM example x JOIN example_gloss g ON g.example_id = x.id AND g.lang = 'zh'
         WHERE x.hidden = 0"""):
        if not t or not zh:
            continue
        k = norm_ru(t)
        if k in norms and k not in out:
            c = clean(zh, t)
            if c:
                out[k] = (c, SRC_EXAMPLE)
    return out


def zhwiki_map(norms):
    out = {}
    p = paths.DUMPS / "zhwiktionary.jsonl.gz"
    if not p.exists():
        return out
    with gzip.open(p, "rt", encoding="utf-8") as fh:
        for line in fh:
            if '"lang_code": "ru"' not in line and '"lang_code":"ru"' not in line:
                continue
            try:
                e = json.loads(line)
            except Exception:                              # noqa: BLE001
                continue
            if e.get("lang_code") != "ru":
                continue
            w = (e.get("word") or "").strip()
            k = norm_ru(w)
            if not k or k not in norms or k in out:
                continue
            zh = []
            for s in e.get("senses") or []:
                for g in s.get("glosses") or []:
                    c = clean(g, w)
                    if c and c not in zh:
                        zh.append(c)
            if zh:
                out[k] = ("；".join(zh[:2]), SRC_ZHWIKI)
    return out


def same_text_map(con, norms):
    out = {}
    for norm, zh in con.execute("""
        SELECT p.text_norm, g.text FROM phrase p
          JOIN phrase_gloss g ON g.phrase_id = p.id AND g.lang = 'zh'
         WHERE p.hidden = 0"""):
        if norm in norms and norm not in out:
            c = clean(zh)
            if c:
                out[norm] = (c, SRC_SAME)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = pool(con)
    norms = {r[4] for r in rows}
    print("■ 可见且无中文的 phrase：%s 行 / %s 个 distinct"
          % (f(len(rows)), f(len(norms))))
    maps = {"dict 短语词条": phrase_map(con, norms),
            "同文本译文": same_text_map(con, norms),
            "例句译文": example_map(con, norms),
            "中文维基": zhwiki_map(norms)}
    for name, m in maps.items():
        print("   %-8s 覆盖 %s 个 distinct" % (name, f(len(m))))
        for k, v in list(m.items())[:5]:
            print("        %-36s → %s [%s]" % (k[:36], v[0][:30], v[1]))
    picked = {}
    for name in ("dict 短语词条", "同文本译文", "中文维基", "例句译文"):
        for k, v in maps[name].items():
            picked.setdefault(k, v)
    fills = [(pid, picked[t_norm][0], picked[t_norm][1])
             for pid, wid, kind, text, t_norm in rows if t_norm in picked]
    print("\n■ 可免费补中文：%s 行；按来源 %s"
          % (f(len(fills)), dict(Counter(src for _, _, src in fills))))
    for pid, wid, kind, text, t_norm in [r for r in rows if r[4] in picked][:8]:
        zh, src = picked[t_norm]
        print("   %-36s → %-24s [%s]" % (text[:36], zh[:24], src))
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    con.close()
    with dbtool.session("ru-phrase-free-zh",
                        expect={"#phrase_gloss": len(fills)},
                        small=len(fills) + 10) as s:
        s.executemany("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", fills)
    print("✓ 写入 %s 条" % f(len(fills)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
