#!/usr/bin/env python3
"""把 es 的多词表达（A 例句标签 + B kaikki idioms/proverbs）译成中文
→ `phrase_gloss(lang='zh')`。2026-12-11，P2-es（照 de/pt/fr/it 模板）。

═══ 池子（判据只写在这一处）═══
`phrase.src LIKE 'kaikki:%' OR 'example:%'`、`hidden=0`、**没有中文**。
免费来源（短语词条 / 中文维基 / 例句）已经在
`fixes/fill_phrase_zh_free.py` 补过 1,035 行；这里只处理剩下的 28,677 条。

═══ 为什么按 `phrase.id` 存答案 ═══
`[[model-answer-files-key-by-id]]`：同一句表达可能挂在多个词下，按原串存会合并、
续跑时也分不清谁答过。`id` 是数据库主键。

═══ 成本纪律 ═══
· DeepSeek flash、`think=False` 硬默认（`[[batch-never-enables-thinking]]`）；
· `slot_translate.announce_window()` 在发第一个请求前播报高峰/空闲；
· 先 `--slice 200` 实测单价与质量，再全量（同一批答案文件续跑）。

用法（在 es/ 目录下）：
    python3 -u pipeline/translate_phrases.py --slice 200
    python3 -u pipeline/translate_phrases.py --read 20
    python3 -u pipeline/translate_phrases.py            # 全量续跑
    python3 -u pipeline/translate_phrases.py --apply    # 写 phrase_gloss
"""
import argparse
import random
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import dbtool            # noqa: E402
import paths             # noqa: E402
import slot_translate    # noqa: E402

SRC = "model:deepseek-v4-flash"
OUT = paths.WORK / "phrases" / "phrase_zh.jsonl"
OUT_RETRY = paths.WORK / "phrases" / "phrase_zh_retry.jsonl"
HAS_HAN = re.compile(r"[\u4e00-\u9fff]")
has_han = lambda z: bool(HAS_HAN.search(z or ""))

slot_translate.CHUNK = 100
slot_translate.CONC = 60

SYS = """你在把西班牙语词典里的**固定表达**（习语/固定短语/谚语）译成中文，
用于一部给中文读者的西班牙语词典。

输入是 JSON 数组，每项有：
  `id`    标识号，**不是序号**，原样回传
  `word`  这个表达挂在哪个葡语词下（消歧用，不要写进译文）
  `kind`  expression（固定表达/习语）或 proverb（谚语）
  `es`    西语表达原文

规则
1. 给**简洁的词典式中文释义**：能对应一个常用汉语词就给那个词；
   习语按**中文里对应的说法**给，不要逐字直译。
     `meter la pata` → 「捅娄子，说错话」
     `estar con la mosca detrás de la oreja` → 「起疑心」
2. 🔴 **谚语（kind=proverb）**：中文里有对应俗语的给对应俗语
   （`quien no arriesga, no gana` → 「不入虎穴，焉得虎子」）；
   没有对应说法的给一句简短意译，不要硬套。
3. 🔴 **不要输出元描述**：像「…的异体形式」「…的复数」「参见…」
   这类说的是语法/变体关系，不是意思 ⇒ `zh` 给空字符串。
4. 🔴 **不要把西语原文抄回来**，也不要夹带西语（专名除外）。
5. 不加句末标点，不加「指」「表示」「意思是」这类引导语。
6. **拿不准就给空字符串**，不要猜；宁可没有中文也不要编。
7. 粗俗/侮辱性表达照实给中文的对应说法，不要回避、不要加注。

输出 JSON 数组：[{"id": <标识号>, "zh": "<中文释义>"}]
只输出 JSON，不要解释。"""

RETRY_SYS = """你在给西班牙语词典里的**难译/残缺表达**补中文。输入是 JSON 数组：
  `id`    标识号，原样回传
  `word`  这个表达挂在哪个西语词下（消歧用）
  `kind`  expression / proverb
  `frag`  yes = 这是从更长表达里拆出来的**单词或残片**；no = 完整表达
  `es`    西语原文

规则
1. `frag=yes`：按**这个西语词/片段本身**给中文意思；没有独立含义才留空。
   🔴 **`word` 只是它被拆出来的条目，不要用 `word` 的意思**。
2. `frag=no`：仍按固定表达的常见说法给简洁中文；如果原文残缺、看不出是哪个表达，
   **不要猜**，给空字符串。
3. 不加句末标点；不抄原文；不夹带西语；不写元描述（「…的异体形式」等）。
4. 拿不准就留空。宁可没有中文也不要编。

输出 JSON 数组：[{"id": <标识号>, "zh": "<中文>"}]，只输出 JSON。"""

META = re.compile(r"的(异体形式|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法|复数|过去式|分词)$")
TAIL = re.compile(r"[。．.!！?？；;]$")
LATIN = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ]{3,}")


def pool(con, include_hidden=False):
    """B 行、还没有中文。`include_hidden` 是第二轮用的：
    「藏归藏，翻译归翻译」⇒ hidden=1 的碎片也要翻。"""
    hid = "" if include_hidden else " AND c.hidden=0"
    rows = con.execute("""
      SELECT c.id, d.word, c.kind, c.text, c.hidden
        FROM phrase c JOIN dict d ON d.id=c.word_id
       WHERE (c.src LIKE 'kaikki:%' OR c.src LIKE 'example:%')
         AND NOT EXISTS (SELECT 1 FROM phrase_gloss g
                          WHERE g.phrase_id=c.id AND g.lang='zh')""" + hid + """
       ORDER BY c.id""").fetchall()
    return [{"id": str(i), "word": w, "kind": k, "es": t,
             "frag": "yes" if h else "no"} for i, w, k, t, h in rows]


def controls(items, got, title):
    c, ex = Counter(), {}
    seen = defaultdict(set)

    def hit(k, a, b):
        c[k] += 1
        ex.setdefault(k, (a, b))

    n = 0
    for it in items:
        rec = got.get(it["id"])
        if not rec:
            continue
        n += 1
        z = (rec.get("zh") or "").strip()
        esv = it["es"]
        if not z:
            hit("留空（模型判定给不出）", esv[:40], "")
            continue
        if not has_han(z):
            hit("🔴 一个汉字都没有", esv[:40], z)
        if z.strip().lower() == esv.strip().lower():
            hit("🔴 把原文抄回来了", esv[:40], z)
        if META.search(z):
            hit("🔴 元描述当释义", esv[:40], z)
        if TAIL.search(z):
            hit("🔴 带句末标点", esv[:40], z)
        if len(LATIN.findall(z)) >= 2 and has_han(z):
            hit("残留西语（≥2 个拉丁词）", esv[:40], z)
        if len(z) > max(30, len(esv) * 2):
            hit("比原文还长", esv[:40], z[:40])
        seen[z].add(esv)

    dup = sum(len(v) for v in seen.values() if len(v) > 3)
    n = max(n, 1)
    print("\n══ %s（%s 条）══" % (title, format(n, ",")))
    for k, v in c.most_common():
        print("  %-40s %7s  %5.2f%%" % (k, format(v, ","), 100.0 * v / n))
        a, b = ex[k]
        print("        %-40s → %s" % (str(a)[:40], str(b)[:40]))
    print("  %-40s %7s  %5.2f%%" % ("一个中文对 >3 条不同原文（疑似泛化）",
                                    format(dup, ","), 100.0 * dup / n))
    hard = [k for k in c if k.startswith("🔴") and c[k] > 0.02 * n]
    print("  %s" % ("🔴 硬闸红了（>2%）：" + "；".join(hard) if hard
                    else "✅ 硬闸过（每条 🔴 都 ≤2%）"))
    return not hard


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--slice", type=int, default=0)
    ap.add_argument("--retry", action="store_true",
                    help="第二轮：所有还没有中文的 B 行（含 hidden 碎片），新答案文件")
    ap.add_argument("--read", type=int, default=0)
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    items = pool(con, include_hidden=a.retry)
    con.close()
    OUT_USE = OUT_RETRY if a.retry else OUT
    SYS_USE = RETRY_SYS if a.retry else SYS
    got = slot_translate.done_keys(OUT_USE, land="id")
    print("■ 待译表达 %s ｜ 已译 %s ｜ 还差 %s"
          % (format(len(items), ","), format(len(got), ","),
             format(sum(1 for i in items if i["id"] not in got), ",")))

    want = (random.Random(1).sample(items, min(a.slice, len(items)))
            if a.slice else items)
    if not a.apply:
        todo = [i for i in want if i["id"] not in got]
        if todo:
            fields = ("id", "word", "kind", "es") + (("frag",) if a.retry else ())
            slot_translate.translate(todo, SYS_USE, OUT_USE,
                                     fields=fields,
                                     keep=fields,
                                     key_field="id", land="id")
            got = slot_translate.done_keys(OUT_USE, land="id")

    ok = controls(want, got, "控制判据（固定表达专用）")
    if a.read:
        xs = [i for i in random.Random(3).sample(want, min(a.read * 3, len(want)))
              if i["id"] in got][:a.read]
        print("\n══ 打样 %d 条 ══" % len(xs))
        for i in xs:
            print("   %-32s [%s] %s" % (i["es"][:32], i["kind"], i["word"]))
            print("   %-32s      → %s\n" % ("", (got[i["id"]].get("zh") or "（留空）")[:56]))
    if not a.apply:
        print("\n(未加 --apply，未写库)")
        return 0
    if not ok:
        print("\n🔴 硬闸未过，**不写库**")
        return 1

    def clean_zh(z):
        z = " ".join((z or "").split()).strip()
        z = TAIL.sub("", z).strip()
        return z if z and has_han(z) else None

    rows = [(int(i["id"]), clean_zh(got[i["id"]].get("zh")))
            for i in items if i["id"] in got]
    rows = [(i, z) for i, z in rows if z]
    print("\n■ 可落库 %s 行" % format(len(rows), ","))
    if not rows:
        return 0
    with dbtool.session("es-phrase-zh",
                        expect={"#phrase_gloss": len(rows)}, small=len(rows) + 10) as s:
        s.executemany("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", [(i, z, SRC) for i, z in rows])
    print("✓ 写入完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
