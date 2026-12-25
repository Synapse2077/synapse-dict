#!/usr/bin/env python3
"""把 ko 的多词表达（`kaikki:proverbs` / `kaikki:idioms`）译成中文 → `phrase_gloss(lang='zh')`。
2026-12-24，P2-ko（照 ja/pipeline/translate_phrases.py）。

池子：可见、还没有中文的 `phrase` 行（当前 608 条：proverb 315 / idiom 293）。
成本纪律：DeepSeek flash、关思考、并发 60、按 `phrase.id` 落盘、逐批核对。

用法（在 ko/ 目录下）：
    python3 -u pipeline/translate_phrases.py            # 翻译（不写库）
    python3 -u pipeline/translate_phrases.py --read 30  # 打样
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
HAS_HAN = re.compile(r"[一-鿿]")
HANGUL = re.compile(r"[가-힣ㄱ-ㅎㅏ-ㅣ]")
has_han = lambda z: bool(HAS_HAN.search(z or ""))

slot_translate.CHUNK = 100
slot_translate.CONC = 60

SYS = """你在给韩语词典的「固定表达/谚语」板块补中文释义。
输入是 JSON 数组，每项：
  `id`     标识号，**不是序号**，原样回传
  `word`   这个表达挂在哪个韩语词下（消歧用，不要写进译文）
  `kind`   expression / idiom（固定表达/惯用语）或 proverb（谚语）
  `text`   韩语表达原文

规则
1. 给**简洁的词典式中文释义**：固定表达/惯用语按中文里对应的说法或意思给，不要逐字硬译。
2. 🔴 谚语（kind=proverb）中文里有对应俗语的给对应俗语；没有就给一句简短意译，不要硬套。
3. 🔴 不要输出元描述：像「…的异体形式」「…的活用形」「参见…」
   这类说的是语法/变体关系，不是意思 ⇒ `zh` 给空字符串。
4. 🔴 不要把韩语原文原样抄回来；不要夹带韩文；专名除外。
5. 不加句末标点；不写「指」「表示」「意思是」这类引导语。
6. **拿不准就给空字符串**，不要猜；宁可没有中文也不要编。
7. 粗俗/侮辱性表达照实给中文的对应说法，不要回避、不要加注。

输出 JSON 数组：[{"id": <标识号>, "zh": "<中文释义>"}]
只输出 JSON，不要解释。"""

META = re.compile(r"的(异体形式|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法|复数|过去式|分词|活用形)$")
TAIL = re.compile(r"[。．.!！?？；;]$")


def pool(con, include_hidden=False):
    hid = "" if include_hidden else " AND c.hidden=0"
    rows = con.execute("""
      SELECT c.id, d.word, c.kind, c.text, c.hidden
        FROM phrase c JOIN dict d ON d.id=c.word_id
       WHERE NOT EXISTS (SELECT 1 FROM phrase_gloss g
                          WHERE g.phrase_id=c.id AND g.lang='zh'
                            AND trim(g.text)<>'')""" + hid + """
       ORDER BY c.id""").fetchall()
    return [{"id": str(i), "word": w, "kind": k, "text": t,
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
        ja = it["text"]
        if not z:
            hit("留空（模型判定给不出）", ja[:40], "")
            continue
        if not has_han(z):
            hit("🔴 一个汉字都没有", ja[:40], z)
        if HANGUL.search(z):
            hit("🔴 译文里还有韩文", ja[:40], z)
        if META.search(z):
            hit("🔴 元描述当释义", ja[:40], z)
        if TAIL.search(z):
            hit("🔴 带句末标点", ja[:40], z)
        if len(z) > max(40, len(ja) * 2):
            hit("比原文还长", ja[:40], z[:40])
        seen[z].add(ja)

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
    ap.add_argument("--read", type=int, default=0)
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    items = pool(con)
    con.close()
    got = slot_translate.done_keys(OUT, land="id")
    print("■ 待译表达 %s ｜ 已译 %s ｜ 还差 %s"
          % (format(len(items), ","), format(len(got), ","),
             format(sum(1 for i in items if i["id"] not in got), ",")))

    want = (random.Random(1).sample(items, min(a.slice, len(items)))
            if a.slice else items)
    if not a.apply:
        todo = [i for i in want if i["id"] not in got]
        if todo:
            fields = ("id", "word", "kind", "text")
            slot_translate.translate(todo, SYS, OUT,
                                     fields=fields,
                                     keep=fields,
                                     key_field="id", land="id")
            got = slot_translate.done_keys(OUT, land="id")

    ok = controls(want, got, "控制判据（ko 多词表达专用）")
    if a.read:
        xs = [i for i in random.Random(3).sample(want, min(a.read * 3, len(want)))
              if i["id"] in got][:a.read]
        print("\n══ 打样 %d 条 ══" % len(xs))
        for i in xs:
            print("   %-34s [%s] %s" % (i["text"][:34], i["kind"], i["word"]))
            print("   %-34s      → %s\n" % ("", (got[i["id"]].get("zh") or "（留空）")[:56]))
    if not a.apply:
        print("\n(未加 --apply，未写库)")
        return 0
    if not ok:
        print("\n🔴 硬闸未过，**不写库**")
        return 1

    def clean_zh(z):
        z = " ".join((z or "").split()).strip()
        z = TAIL.sub("", z).strip()
        return z if z and has_han(z) and not HANGUL.search(z) else None

    rows = [(int(i["id"]), clean_zh(got[i["id"]].get("zh")))
            for i in items if i["id"] in got]
    rows = [(i, z) for i, z in rows if z]
    print("\n■ 可落库 %s 行" % format(len(rows), ","))
    if not rows:
        return 0
    with dbtool.session("ko-phrase-zh",
                        expect={"#phrase_gloss": len(rows)}, small=len(rows) + 10) as s:
        s.executemany("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", [(i, z, SRC) for i, z in rows])
    print("✓ 写入完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
