#!/usr/bin/env python3
"""补葡萄牙语缺口义项的中文释义（2026-12-21）。

背景：全库有 5,771 条义项有 pt/en 源文但没有中文（pt 原文 5,726 + 只有英文 45）。
旧 `translate_defs.py` 规则 4 允许元描述留空，导致一批普通释义/说明没有中文；
按用户最新口径，义项位置的内容都应输出中文。

用法：
    python3 -u pt/fixes/fill_gap_zh.py --run
    python3 -u pt/fixes/fill_gap_zh.py --load
"""
import argparse
import asyncio
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import dbtool      # noqa: E402
import paths       # noqa: E402
import ds_batch    # noqa: E402

OUT = paths.WORK / "defs" / "gap_zh.jsonl"
CHUNK = 60
CONC = 60
SRC = "model:def"

SYS = """你在把葡萄牙语/英语词典释义翻译成中文，用于一部给中文读者的葡萄牙语词典。

输入是 JSON 对象，键是 `id`（字符串），每个值有：
  `id`       标识号，原样回传
  `word`     被解释的葡萄牙语词
  `pos`      词性（n 名词／v 动词／adj 形容词／adv 副词／name 专名／phr 短语…）
  `src`      该义项的原文释义（葡萄牙语或英语，见 `src_lang`）
  `src_lang` 原文语言（pt 或 en）

规则：
1. 输出中文释义，不是逐字翻译；能用一个常用汉语词对应就给那个词，否则给简短中文解释。
2. 词性要对上 `pos`：v 给动词说法，n 给名词说法，adj 给形容词说法。
3. 义项位置的任何内容都必须翻译成中文，包括元描述、语法说明、缩写/参见、专名说明
   （如「参见：…」「in + den 的缩略」「…的复数形式」）；不要给空字符串。
4. 不要把词头本身原样抄回来当释义；原文若只是重复词头，也要给出可读的中文说明
   （如「该词本身」）而不是照抄葡语/英语。
5. 专名（`pos=name`）：有通用中文译名的用通用译名；没有通用译名的保留原文，不要音译生造。
6. 学名、化学式、度量单位原样保留。
7. 不加句末标点，不写「指」「表示」这类引导语，不加括号解释除非原文就有。
8. 输出简体中文；不要无必要地保留葡语/英语短语。

输出 JSON 对象，键是 `id` 字符串，值是 {"zh": "<中文释义>"}；每个 id 都必须有键，只输出 JSON，不要解释。"""


def pool():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute("""
        SELECT s.id, d.word, COALESCE(s.pos,''),
               (SELECT g.text FROM sense_gloss g WHERE g.sense_id=s.id
                  AND g.lang='pt' AND COALESCE(g.text,'')<>'' LIMIT 1),
               (SELECT g.text FROM sense_gloss g WHERE g.sense_id=s.id
                  AND g.lang='en' AND COALESCE(g.text,'')<>'' LIMIT 1)
          FROM sense s JOIN dict d ON d.id=s.word_id
         WHERE NOT EXISTS(SELECT 1 FROM sense_gloss z
                            WHERE z.sense_id=s.id AND z.lang='zh' AND COALESCE(z.text,'')<>'')
         ORDER BY s.id
    """).fetchall()
    con.close()
    items = []
    for sid, word, pos, pt, en in rows:
        src = pt or en
        if not src:
            continue
        items.append({"id": str(sid), "word": word, "pos": pos,
                      "src": src, "src_lang": "pt" if pt else "en"})
    return items


def run():
    items = pool()
    batches, meta = [], []
    for i in range(0, len(items), CHUNK):
        chunk = items[i:i + CHUNK]
        batches.append({x["id"]: x for x in chunk})
        meta.append([(x["id"], x["id"]) for x in chunk])
    est = sum(len(json.dumps(b, ensure_ascii=False)) for b in batches) / 2.5
    print("■ 待译 %s 条 / %s 批（CHUNK=%d）／估输入 %.0f token"
          % (format(len(items), ","), format(len(batches), ","), CHUNK, est), flush=True)
    tok = asyncio.run(ds_batch.run(SYS, batches, meta, OUT, mode="flash",
                                   conc=CONC, every=10, thinking="disabled"))
    print("■ 实跑 token %s" % format(tok, ","))


def load():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    have = {r[0] for r in con.execute("SELECT sense_id FROM sense_gloss WHERE lang='zh'")}
    alive = {r[0] for r in con.execute("SELECT id FROM sense")}
    con.close()
    answers, dup, orphan = [], 0, 0
    seen = set()
    for line in OUT.open(encoding="utf-8"):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        sid_raw, zh = r.get("id"), (r.get("zh") or "").strip()
        try:
            sid = int(sid_raw)
        except (TypeError, ValueError):
            continue
        if sid not in alive:
            orphan += 1
            continue
        if sid in have or sid in seen:
            dup += 1
            continue
        if not zh:
            continue
        seen.add(sid)
        answers.append((sid, zh))
    print("■ 可落 %s 条" % format(len(answers), ","))
    if not answers:
        return
    with dbtool.session("pt-fill-gap-zh",
                        expect={"#sense_gloss": len(answers), "__rows__": 0},
                        small=len(answers) + 10, rerun=[]) as s:
        s.executemany(
            "INSERT INTO sense_gloss (sense_id,lang,kind,seq,text,src)"
            " VALUES (?,'zh','definition',0,?,?)",
            [(sid, zh, SRC) for sid, zh in answers])
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda x: con.execute(x).fetchone()[0]
    left = q("SELECT COUNT(*) FROM sense s WHERE NOT EXISTS("
             "SELECT 1 FROM sense_gloss g WHERE g.sense_id=s.id AND g.lang='zh')")
    print("■ 残余无中文义项 %s" % format(left, ","))
    con.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", action="store_true")
    ap.add_argument("--load", action="store_true")
    a = ap.parse_args()
    if a.run:
        run()
    if a.load:
        load()
    if not a.run and not a.load:
        print("items", len(pool()))
        print("use --run / --load")


if __name__ == "__main__":
    main()
