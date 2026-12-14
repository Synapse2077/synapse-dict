#!/usr/bin/env python3
"""先用**免费来源**给 pt 的 B 行补中文（2026-12-11，P2-pt，照 de G92 第一步）。

用户 2026-12-11 对 de 定的口径，pt 照用：
「免费的部分先检查；质量不够也可以直接走 flash」。

═══ 两个免费来源（都只认**源头已有的中文**，不调模型）═══
1. **短语词条**：`dict.word = 表达` 且 `pos ∈ (phr,prov)` 有中文义项。
2. **中文维基**：`zhwiktionary` 里 `lang_code=pt` 的条目有中文释义。
（de 还有第三个「例句」来源，实测只有 5 条且「整句意译当短语」质量不够 ⇒ pt 不接。）

═══ 质量闸（不够就留给 flash）═══
· 有汉字；· 不是元描述（「X 的异体形式/变体/缩写/同“…”」）；
· 不带句末标点；· 不是把葡语原文抄回来；· 长度 ≤ max(24, 短语长度×2)。

用法（在 pt/ 目录下）：
    python3 -u fixes/fill_phrase_zh_free.py            # 干跑 + 质量样本
    python3 -u fixes/fill_phrase_zh_free.py --apply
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
sys.path.insert(0, str(ROOT.parent / "scripts"))

import dbtool   # noqa: E402
import paths    # noqa: E402
from ingest_phrase_table import gloss_from_text   # noqa: E402
from zh_t2s import t2s                            # noqa: E402

f = lambda n: format(n, ",")
HAS_HAN = re.compile(r"[一-鿿]")
TAIL = re.compile(r"[。．.!！?？;；、,，]$")
META = re.compile(r"的(异体形式|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法)$")
META_ALT = re.compile(r"^同[“\"']")

SRC_PHRASE = "dict:phrase-entry"
SRC_ZHWIKI = "zhwiktionary"
SRC_EXAMPLE = "example:gloss"


def clean(z, phrase=""):
    """一条候选中文 → 可用的简洁释义，或 None（不合格就留给 flash）。"""
    z = " ".join((z or "").split()).strip()
    z = z.lstrip("*•-– ").strip()
    z = re.sub(r"^(名词|动词|形容词|副词|介词|连词|数词|短语|习语|谚语)[:：]\s*", "", z)
    z = t2s(z)
    z = TAIL.sub("", z).strip()
    if not z or not HAS_HAN.search(z):
        return None
    if META.search(z) or META_ALT.match(z):
        return None
    if re.search(r"[*\[\]{}<>|=]", z):     # 标记/模板残渣
        return None
    cap = max(24, len(phrase) * 2)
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
      SELECT c.id, c.word_id, c.kind, c.text
        FROM phrase c
       WHERE c.src LIKE 'kaikki:%' AND c.hidden=0
         AND NOT EXISTS (SELECT 1 FROM phrase_gloss g
                          WHERE g.phrase_id=c.id AND g.lang='zh')
       ORDER BY c.id""").fetchall()


def phrase_map(con, texts):
    """短语词条自己的中文（多条用 `；`）。"""
    out = {}
    for w, zh in con.execute("""
        SELECT d.word, (SELECT group_concat(t, '；') FROM (
                 SELECT DISTINCT g.text AS t FROM sense s
                   JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
                  WHERE s.word_id=d.id AND g.text<>''))
          FROM dict d WHERE d.pos IN ('phr','prov')"""):
        if w in texts and zh:
            c = clean(zh)
            if c:
                out[w] = (c, SRC_PHRASE)
    return out


def example_map(con, texts):
    """例句正文与表达**逐字相同**、且有中文译文（pt 实测 35 条，质量好）。
    de 那轮这个来源只有 5 条且是「整句意译」，所以没接；pt 的 35 条是等价短语
    （`ponto de ônibus` 公交车站），逐字对得上才收。"""
    out = {}
    for t, zh in con.execute("""
        SELECT e.text, g.text FROM example e
          JOIN example_gloss g ON g.example_id=e.id AND g.lang='zh'"""):
        if t in texts and t not in out and zh:
            c = clean(zh)
            if c:
                out[t] = (c, SRC_EXAMPLE)
    return out


def zhwiki_map(texts):
    out = {}
    with gzip.open(paths.DUMPS / "zhwiktionary.jsonl.gz", "rt", encoding="utf-8") as fh:
        for line in fh:
            if '"lang_code"' not in line:
                continue
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != "pt":
                continue
            w = (e.get("word") or "").strip()
            if w not in texts or w in out:
                continue
            zh = []
            for s in (e.get("senses") or []):
                for g in (s.get("glosses") or []):
                    c = clean(g)
                    if c and c not in zh:
                        zh.append(c)
            if zh:
                out[w] = ("；".join(zh[:2]), SRC_ZHWIKI)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = pool(con)
    texts = {r[3] for r in rows}
    print("■ B 可见且无中文：%s 行 / %s 个 distinct" % (f(len(rows)), f(len(texts))))

    maps = {}
    for name, m in [("短语词条", phrase_map(con, texts)),
                    ("例句译文", example_map(con, texts)),
                    ("中文维基", zhwiki_map(texts))]:
        print("   %-8s 覆盖 %s 个 distinct" % (name, f(len(m))))
        for k, v in list(m.items())[:6]:
            print("        %-36s → %s" % (k[:36], v[0][:36]))
        maps[name] = m

    picked = {}
    for name in ("短语词条", "例句译文", "中文维基"):
        for k, v in maps[name].items():
            picked.setdefault(k, v)

    fills = [(cid, picked[t][0], picked[t][1]) for cid, wid, kind, t in rows if t in picked]
    stat = Counter(src for _, _, src in fills)
    print("\n■ 可免费补中文：%s 行（%s 个 distinct）"
          % (f(len(fills)), f(len({t for _cid, _wid, _kind, t in rows if t in picked}))))
    print("   按来源：", dict(stat))
    print("   样本：")
    by_id = {r[0]: r for r in rows}
    for cid, zh, src in fills[:12]:
        print("     %-36s → %-24s [%s]" % (by_id[cid][3][:36], zh[:24], src))

    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    con.close()
    with dbtool.session("pt-phrase-free-zh",
                        expect={"#phrase_gloss": len(fills)}, small=len(fills) + 10) as s:
        s.executemany("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", fills)
    print("✓ 写入 %s 条" % f(len(fills)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
