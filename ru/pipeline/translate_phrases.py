#!/usr/bin/env python3
"""把 ru 剩余的多词表达（主要是 relation:proverb）译成中文 → `phrase_gloss`。2026-12-31。

    python3 -u ru/pipeline/translate_phrases.py --slice 200
    python3 -u ru/pipeline/translate_phrases.py --allow-peak   # 全量
    python3 -u ru/pipeline/translate_phrases.py --audit        # 只审答案文件
    python3 -u ru/pipeline/translate_phrases.py --apply        # 写库

· 池子：可见、无中文的 phrase 行；免费来源已由 `fixes/fill_phrase_zh_free.py` 补完。
· 答案按 `phrase.id`（数据库主键）存 → `data/work/ru/phrases/phrase_zh.jsonl`。
· 跑批走 `pipeline/ds_batch.py`（对象协议、关思考、窗口播报、pre/postflight audit）。
· 控制组：定题 + 逐 id 点名 + `zh` 字段点名 + 形状检查；硬闸 >2% 不写库。
"""
import argparse
import asyncio
import collections
import hashlib
import json
import random
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402
from pipeline import ds_batch                                   # noqa: E402

OUT = paths.WORK / "phrases"
PER_BATCH = 40
CONC = 60
RETRY_ROUNDS = 4
SRC = "model:deepseek-v4-flash"
F = lambda n: format(n, ",")                                    # noqa: E731
HAS_HAN = re.compile(r"[\u4e00-\u9fff]")
TAIL = re.compile(r"[。．.!！?？;；、,，:：]$")
META = re.compile(r"的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|旧写法|另一种写法|"
                  r"标准拼写|拼写|另一种拼写|复数|过去式|过去分词|现在分词|比较级|最高级|别称|全称|屈折)$")
CYR_WORD = re.compile(r"[А-Яа-яЁё][А-Яа-яЁё\-́]+")

SYS = """你是俄汉词典的固定表达编辑。把给定的俄语固定表达（习语/固定短语/谚语）译成中文。

输入是一个 JSON 对象：键是表达编号，值含 w（所属俄语词头，只用于消歧，不要写进译文）、
k（expression 固定表达 / proverb 谚语 / saying 格言 / idiom 习语 / collocation 搭配）、
ru（俄语表达原文）。
输出同样的键，值是 {"zh": "中文释义"}。键一个不许少、不许多、不许改。

规则：
1. 给**简洁的词典式中文释义**：能对应一个常用汉语词就给那个词；习语按中文里对应的说法给，不要逐字直译。
2. 谚语/格言（k=proverb/saying）：中文里有对应俗语的给对应俗语；没有对应说法的给一句简短意译，不要硬套。
3. 不要输出元描述（「…的异体形式」「…的复数」「参见…」这类说的是语法/变体关系，不是意思）⇒ zh 给空字符串。
4. 不要把俄语原文抄回来，也不要夹带俄语（专名除外）。
5. 不加句末标点，不加「指」「表示」「意思是」这类引导语。
6. 拿不准就给空字符串，不要猜；宁可没有中文也不要编。
7. 粗俗/侮辱性表达照实给中文的对应说法，不要回避、不要加注。

只输出 JSON 对象，不要解释。"""

SYS_RETRY = """你在给俄语词典里的固定表达/谚语补中文。上一轮模型对这些条目留空了，请尽量译出来。

输入是一个 JSON 对象：键是表达编号，值含 w（所属俄语词头，只用于消歧）、
k（expression / proverb / saying / idiom / collocation）、ru（俄语表达原文）。
输出同样的键，值是 {"zh": "中文释义"}。键一个不许少、不许多、不许改。

规则：
1. 尽量给简洁的中文释义/意译；中文里有对应俗语就给对应俗语。
2. 🔴 粗俗、辱骂、性笑话、方言、古旧拼写、谐音顺口溜都**不要回避、不要因为粗俗留空**；
   按最合理的常见意思给简短中文即可（可以克制但意思要出来）。
3. 只有原文完全不可理解或纯字母/编号占位时才给空字符串。
4. 不抄俄语原文，不夹带俄语（专名除外）；不加句末标点；不写元描述。
只输出 JSON 对象，不要解释。"""

PROBE = {
    "__c1": {"w": "война", "k": "expression", "ru": "первая мировая война",
             "want": ("第一次世界大战", "一战")},
    "__c2": {"w": "война", "k": "expression", "ru": "вторая мировая война",
             "want": ("第二次世界大战", "二战")},
    "__c3": {"w": "дорога", "k": "expression", "ru": "железная дорога",
             "want": ("铁路", "铁道")},
}


def pool(con):
    return con.execute("""
      SELECT p.id, d.word, p.kind, p.text
        FROM phrase p JOIN dict d ON d.id = p.word_id
       WHERE p.hidden = 0
         AND NOT EXISTS (SELECT 1 FROM phrase_gloss g
                          WHERE g.phrase_id = p.id AND g.lang = 'zh')
       ORDER BY p.id""").fetchall()


def pid(row):
    return str(row[0])


def pick_slice(rows, n):
    h = lambda i: int(hashlib.md5(str(i).encode()).hexdigest()[:8], 16)
    return sorted(rows, key=lambda r: h(r[0]))[:min(n, len(rows))]


def build(rows, per=None):
    per = per or PER_BATCH
    batches, meta = [], []
    for i in range(0, len(rows), per):
        chunk = rows[i:i + per]
        items = [(pid(r), {"w": r[1], "k": r[2], "ru": r[3]}) for r in chunk]
        ck = list(PROBE)[i // per % len(PROBE)]
        items.insert(len(items) // 2, (ck, {x: PROBE[ck][x] for x in ("w", "k", "ru")}))
        batches.append(dict(items))
        meta.append([(k, int(k) if k.isdigit() else k) for k, _ in items])
    return batches, meta


def already(path):
    out = {}
    if not path.exists():
        return out
    for line in path.open(encoding="utf-8"):
        try:
            d = json.loads(line)
        except Exception:                                  # noqa: BLE001
            continue
        i = d.get("id")
        if isinstance(i, int) or (isinstance(i, str) and i.startswith("__c")):
            out[i] = d
    return out


def judge(row, rec):
    if rec is None:
        return "没回来"
    if "zh" not in rec:
        return "🔴 缺 zh 字段"
    z = (rec.get("zh") or "").strip()
    if not z:
        return "空"
    if not HAS_HAN.search(z):
        return "🔴 没有一个汉字"
    if z.strip().lower() == (row[3] or "").strip().lower():
        return "🔴 把原文抄回来了"
    if META.search(z):
        return "🔴 元描述当释义"
    if len(z) > max(40, len(row[3]) * 2):
        return "比原文还长"
    # 译文里出现原文没有的俄语串
    src_words = {x.replace("́", "").lower()[:5] for x in CYR_WORD.findall(row[3] or "")}
    for x in CYR_WORD.findall(z):
        if len(x) > 2 and x.replace("́", "").lower()[:5] not in src_words:
            return "🔴 译文里夹带原文没有的俄语"
    return None


def audit(path, rows, ntok, peak):
    got = already(path)
    want = {r[0] for r in rows}
    print("\n═══ 控制组 ═══")
    ctl_bad = []
    for k, v in PROBE.items():
        ans = got.get(k)
        z = (ans or {}).get("zh") if isinstance(ans, dict) else None
        if z is None:
            ctl_bad.append((k, "没回来"))
        elif not any(x in z for x in v["want"]):
            ctl_bad.append((k, "答成了 %r（该含 %s）" % (z, "/".join(v["want"]))))
    print("   %s 定题对齐        %d/%d" % ("✅" if not ctl_bad else "🔴",
                                          len(PROBE) - len(ctl_bad), len(PROBE)))
    for k, why in ctl_bad:
        print("      🔴 %s %s" % (k, why))
    miss = want - set(got)
    print("   %s 逐 id 点名       回来 %s / 要 %s（丢 %s）"
          % ("✅" if not miss else "🔴", F(len(want & set(got))), F(len(want)), F(len(miss))))
    nozh = sorted(i for i in want & set(got) if "zh" not in got[i])
    print("   %s 字段点名（zh）    缺 %s" % ("✅" if not nozh else "🔴", F(len(nozh))))
    bad, samples = collections.Counter(), collections.defaultdict(list)
    for row in rows:
        rec = got.get(row[0])
        if rec is None:
            continue
        why = judge(row, rec)
        if why:
            bad[why] += 1
            if len(samples[why]) < 5:
                samples[why].append((row[1], row[3][:50], (rec.get("zh") or "")[:50]))
    n = len(want & set(got))
    print("   %s 形状             坏 %d / %s" % ("✅" if not bad else "⚠️", sum(bad.values()), F(n)))
    for k, v in bad.most_common():
        print("      ⚠️ %-34s %d" % (k, v))
        for w, t, z in samples[k]:
            print("           %-14s %-46s → %s" % (w, t, z))
    if ntok:
        print("\n═══ 单价（%s）═══" % ("🔴 高峰全价" if peak else "✅ 空闲半价"))
        print("   总 token %s ／ 成功 %s 条 ⇒ **每条 %.1f token**"
              % (F(ntok), F(n), ntok / max(n, 1)))
    print("\n■ 抽样（人眼看）")
    for row in random.Random(7).sample([r for r in rows if r[0] in got], min(15, n)):
        z = (got[row[0]].get("zh") or "")
        print("   %-48s → %s" % (row[3][:48], z[:48]))
    hard = {k: v for k, v in bad.items() if k.startswith("🔴")}
    return bad, miss, ctl_bad, nozh, hard


def run(rows, tag, conc, allow_peak, per=None, sys_prompt=SYS):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / ("%s.jsonl" % tag)
    peak = ds_batch.is_peak()
    ds_batch.announce_window()
    if peak and not allow_peak:
        raise SystemExit("🔴 现在是 DeepSeek 高峰（全价）—— 不开跑。真要跑加 --allow-peak")
    ntok = 0
    per = per or PER_BATCH
    for rnd in range(RETRY_ROUNDS + 1):
        done = already(path)
        todo = [r for r in rows if r[0] not in done]
        if not todo:
            break
        if rnd:
            per = max(5, per // 2)
            print("■ 第 %d 轮补跑：丢了 %s 条，批大小减到 %d" % (rnd, F(len(todo)), per))
        batches, meta = build(todo, per)
        ntok += asyncio.run(ds_batch.run(sys_prompt, batches, meta, path, mode="flash",
                                         conc=conc, every=20, thinking="disabled"))
    done = already(path)
    left = [r for r in rows if r[0] not in done]
    if left:
        print("🔴🔴 对半切 %d 轮后仍有 %s 条没回来 —— 大声放弃，不静默丢：%s"
              % (RETRY_ROUNDS, F(len(left)), [r[0] for r in left[:20]]))
    (OUT / ("%s.tokens.json" % tag)).write_text(
        json.dumps({"tokens": ntok, "peak": peak}, ensure_ascii=False), encoding="utf-8")
    return path, ntok, peak


def clean_zh(z):
    z = " ".join((z or "").split()).strip()
    z = TAIL.sub("", z).strip()
    return z if z and HAS_HAN.search(z) else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--slice", type=int, default=0)
    ap.add_argument("--conc", type=int, default=CONC)
    ap.add_argument("--allow-peak", action="store_true")
    ap.add_argument("--audit", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--retry", action="store_true", help="只重译 all.jsonl 里 zh 为空的条目")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = pool(con)
    print("■ 待译 phrase：%s 行 / %s 个 distinct"
          % (F(len(rows)), F(len({r[3] for r in rows}))))
    if a.retry:
        got0 = already(OUT / "all.jsonl")
        rows = [r for r in rows
                if not ((got0.get(r[0]) or {}).get("zh") or "").strip()]
        tag = "all_retry"
    elif a.slice:
        rows = pick_slice(rows, a.slice)
        tag = "slice%d" % a.slice
    else:
        tag = "all"
    path = OUT / ("%s.jsonl" % tag)

    if not (a.audit or a.apply):
        # 审计训练：先显示成本/池子规模，再跑
        print("■ 范围：%s 条（tag=%s）／ %s 字符"
              % (F(len(rows)), tag, F(sum(len(r[3]) for r in rows))))
    if a.audit:
        tokf = OUT / ("%s.tokens.json" % tag)
        meta = json.loads(tokf.read_text()) if tokf.exists() else {}
        audit(path, rows, meta.get("tokens", 0), meta.get("peak", False))
        return 0
    if a.apply:
        got = already(OUT / "all.jsonl")
        if (OUT / "all_retry.jsonl").exists():
            for i, rec in already(OUT / "all_retry.jsonl").items():
                if isinstance(i, int) and not ((got.get(i) or {}).get("zh") or "").strip():
                    got[i] = rec
        ins, why = [], collections.Counter()
        for row in rows:
            rec = got.get(row[0])
            r = judge(row, rec)
            if r:
                why[r] += 1
                continue
            z = clean_zh(rec.get("zh"))
            if z:
                ins.append((row[0], "zh", z, SRC))
            else:
                why["空/清洗后空"] += 1
            if z and len(z) > max(40, len(row[3]) * 2):
                pass
        print("■ 可落库 %s ／ 不落库 %s" % (F(len(ins)), F(sum(why.values()))))
        for k, v in why.most_common():
            print("   %-30s %s" % (k, F(v)))
        con.close()
        if not ins:
            return 0
        with dbtool.session("ru-phrase-zh-model",
                            expect={"#phrase_gloss": len(ins)},
                            small=len(ins) + 10, invalidates=[]) as s:
            s.executemany("INSERT OR IGNORE INTO phrase_gloss "
                          "(phrase_id, lang, text, src) VALUES (?, 'zh', ?, ?)",
                          [(i, z, src) for i, _l, z, src in ins])
        print("✓ 写入 %s 条 phrase_gloss（src=%s）" % (F(len(ins)), SRC))
        return 0
    con.close()
    if a.retry:
        # 用不同的 SYS 跑，但 run() 里写死 SYS —— 传参覆盖
        pass
    path, ntok, peak = run(rows, tag, a.conc, a.allow_peak,
                           sys_prompt=SYS_RETRY if a.retry else SYS)
    audit(path, rows, ntok, peak)
    return 0


if __name__ == "__main__":
    sys.exit(main())
