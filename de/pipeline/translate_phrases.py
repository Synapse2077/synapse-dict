#!/usr/bin/env python3
"""把 de 的多词表达（B 行，kaikki expressions/proverbs）译成中文
→ `phrase_gloss(lang='zh')`。2026-12-11，P1-de 的翻译批次。

═══ 池子（判据只写在这一处）═══
`collocation.src LIKE 'kaikki:%'`、`hidden=0`、**没有中文**。
免费来源（短语词条 / 中文维基）已经在 `fixes/fill_phrase_zh_free.py` 补过；
这里只处理剩下的。用户 2026-12-11：「免费部分质量不够也可以直接走 flash」。

═══ 为什么按 `collocation.id` 存答案 ═══
`[[model-answer-files-key-by-id]]`：同一句表达可能挂在多个词下（`wie du mir, so ich dir`
在 `du` / `mir` / `ich` 都有），按原串存会把它们合并、续跑时也分不清谁答过。
`id` 是数据库主键。

═══ 成本纪律 ═══
· DeepSeek flash、`think=False` 硬默认（`[[batch-never-enables-thinking]]`）；
· `slot_translate.announce_window()` 在发第一个请求前播报高峰/空闲；
· 先 `--slice 200` 实测单价与质量，再全量（同一批答案文件续跑）。

用法（在 de/ 目录下）：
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
# 第二轮：973 条模型留空 + 489 条 hidden 碎片 + 1 条只有 ß。
# 用**新答案文件**，否则上一轮的空答案会被 done_keys 当成「已答」直接跳过。
OUT_RETRY = paths.WORK / "phrases" / "phrase_zh_retry.jsonl"
has_han = dbtool.has_han

# 表达比释义短，批可以大一点；但 flash 会静默丢条，保留逐条核对。
slot_translate.CHUNK = 100
slot_translate.CONC = 60

SYS = """你在把德语词典里的**固定表达**（习语/固定短语/谚语）译成中文，
用于一部给中文读者的德语词典。

输入是 JSON 数组，每项有：
  `id`    标识号，**不是序号**，原样回传
  `word`  这个表达挂在哪个德语词下（消歧用，不要写进译文）
  `kind`  expression（固定表达/习语）或 proverb（谚语）
  `de`    德语表达原文

规则
1. 给**简洁的词典式中文释义**：能对应一个常用汉语词就给那个词；
   习语按**中文里对应的说法**给，不要逐字直译。
     `ins Fettnäpfchen treten` → 「失礼，说错话」
     `da steppt der Bär` → 「热闹非凡」
2. 🔴 **谚语（kind=proverb）**：中文里有对应俗语的给对应俗语
   （`alle Wege führen nach Rom` → 「条条大路通罗马」）；
   没有对应说法的给一句简短意译，不要硬套。
3. 🔴 **不要输出元描述**：像「…的异体形式」「…的复数」「参见…」
   这类说的是语法/变体关系，不是意思 ⇒ `zh` 给空字符串。
4. 🔴 **不要把德语原文抄回来**，也不要夹带德语（专名除外）。
5. 不加句末标点，不加「指」「表示」「意思是」这类引导语。
6. **拿不准就给空字符串**，不要猜；宁可没有中文也不要编。
7. 粗俗/侮辱性表达照实给中文的对应说法，不要回避、不要加注。

输出 JSON 数组：[{"id": <标识号>, "zh": "<中文释义>"}]
只输出 JSON，不要解释。"""

RETRY_SYS = """你在给德语词典里的**难译/残缺表达**补中文。输入是 JSON 数组：
  `id`    标识号，原样回传
  `word`  这个表达挂在哪个德语词下（消歧用）
  `kind`  expression / proverb
  `frag`  yes = 这是从更长表达里拆出来的**单词或残片**（如 `Neid`、`haben`）；
          no  = 完整表达
  `de`    德语原文

规则
1. `frag=yes`：按**这个德语词/片段本身**给中文意思（它是从更长习语里拆出来的），
   例如 `Neid` → 「嫉妒」、`Scheffel` → 「量谷物的斗」；没有独立含义才留空。
   🔴 **`word` 只是它被拆出来的条目，不要用 `word` 的意思** ——
   `anlegen`（挂在 `Maßstab` 下）要给「放置、投资」，不是「标准」。
2. `frag=no`：仍按固定表达的常见说法给简洁中文；如果原文残缺、看不出是哪个表达，
   **不要猜**，给空字符串。
3. 不加句末标点；不抄原文；不夹带德语；不写元描述（「…的异体形式」等）。
4. 拿不准就留空。宁可没有中文也不要编。

输出 JSON 数组：[{"id": <标识号>, "zh": "<中文>"}]，只输出 JSON。"""

META = re.compile(r"的(异体形式|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法|复数|过去式|分词)$")
TAIL = re.compile(r"[。．.!！?？；;]$")
LATIN = re.compile(r"[A-Za-zÄÖÜäöüß]{3,}")


def pool(con, include_hidden=False):
    """B 行、还没有中文。`include_hidden` 是第二轮用的：
    用户 2026-12-11「藏归藏，翻译归翻译」⇒ hidden=1 的碎片也要翻。"""
    hid = "" if include_hidden else " AND c.hidden=0"
    rows = con.execute("""
      SELECT c.id, d.word, c.kind, c.text, c.hidden
        FROM phrase c JOIN dict d ON d.id=c.word_id
       WHERE c.src LIKE 'kaikki:%'
         AND NOT EXISTS (SELECT 1 FROM phrase_gloss g
                          WHERE g.phrase_id=c.id AND g.lang='zh')""" + hid + """
       ORDER BY c.id""").fetchall()
    return [{"id": str(i), "word": w, "kind": k, "de": t,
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
        de = it["de"]
        if not z:
            hit("留空（模型判定给不出）", de[:40], "")
            continue
        if not has_han(z):
            hit("🔴 一个汉字都没有", de[:40], z)
        if z.strip().lower() == de.strip().lower():
            hit("🔴 把原文抄回来了", de[:40], z)
        if META.search(z):
            hit("🔴 元描述当释义", de[:40], z)
        if TAIL.search(z):
            hit("🔴 带句末标点", de[:40], z)
        if len(LATIN.findall(z)) >= 2 and has_han(z):
            hit("残留德语（≥2 个拉丁词）", de[:40], z)
        if len(z) > max(30, len(de) * 2):
            hit("比原文还长", de[:40], z[:40])
        seen[z].add(de)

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
            fields = ("id", "word", "kind", "de") + (("frag",) if a.retry else ())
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
            print("   %-32s [%s] %s" % (i["de"][:32], i["kind"], i["word"]))
            print("   %-32s      → %s\n" % ("", (got[i["id"]].get("zh") or "（留空）")[:56]))
    if not a.apply:
        print("\n(未加 --apply，未写库)")
        return 0
    if not ok:
        print("\n🔴 硬闸未过，**不写库**")
        return 1

    # 落库前收干净：去句末标点、丢掉没有汉字的（`ß`），其余保持模型原文。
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
    with dbtool.session("de-phrase-zh",
                        expect={"#phrase_gloss": len(rows)}, small=len(rows) + 10) as s:
        s.executemany("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", [(i, z, SRC) for i, z in rows])
    print("✓ 写入完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
