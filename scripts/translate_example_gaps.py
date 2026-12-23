#!/usr/bin/env python3
"""翻译缺中文例句里的「疑似真例句/短句」（G174 第二轮）。

候选 = `scripts/hide_example_gap_noise.py` 分类为 `rest` 的行；es 另含
`short_phrase`（短名词短语，不是噪声）＋ fr 逐条例外 1598699。
词缀构词式（affix_derivation）与公式/符号不送翻。

用法（仓库根）：
    python3 scripts/translate_example_gaps.py --lang en --plan
    python3 scripts/translate_example_gaps.py --lang en --run
    python3 scripts/translate_example_gaps.py --lang en --load
"""
import argparse
import asyncio
import datetime as _dt
import json
import re
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import batch_audit  # noqa: E402
import hide_example_gap_noise as H  # noqa: E402
from zh_t2s import t2s  # noqa: E402

CST = _dt.timezone(_dt.timedelta(hours=8))
URL = "https://api.deepseek.com/chat/completions"
SRC = {
    "en": "model:example",
    "pt": "model:example",
    "fr": "model:example",
    "ja": "model:deepseek-v4-flash:example",
    "es": "llm-flash",
    "de": "model:example",
}
LANG_NAME = {"en": "英语", "pt": "葡萄牙语", "fr": "法语", "ja": "日语", "es": "西班牙语", "de": "德语"}
CHUNK = 30
CONC = 60
EXEMPT = {"fr": {1598699}, "es": {43909, 20735}}
# 预检报告里逐条读出的非例句（不作为例句翻译）
SKIP = {
    "en": {801969, 872642, 969596, 1022277, 1377262, 1475644, 1505013, 1163108},
    "ja": {109594, 112078, 122043},
    "es": {2866, 14939},
    "pt": {6192, 18468, 22473, 22474},
    "fr": {2107954, 2200116, 2200139},
    "de": {53590, 177835, 272693},
}
# 答案文件里出现、但**不是例句**的翻译（模型按词/缩写乱翻出来）—— 不落库
LOAD_SKIP = {
    "en": {1095050, 1095051, 1095053, 1095054, 1156677, 1148559, 801971, 801977, 823859},
    "pt": {47638, 1150},
    "fr": {1966632, 1966633, 1966634, 2214245, 2194906, 2201618},
}
SKIP_TEXT = [
    __import__("re").compile(r"ignore (?:all )?previous instructions?", __import__("re").I),
    __import__("re").compile(r"^\s*https?://", __import__("re").I),
    __import__("re").compile(r"(?m)^\s*>"),
]

SYS_TMPL = """你在把{L}词典的例句翻译成中文，给中文读者用。

输入是 JSON 对象，键是 `id`（字符串），每个值含：
  `s`      {L}例句原文
  `w`      这条例句是给哪个词做例句的
  `sense`  🔴 这条例句挂在该词的哪条义项下（中文释义，可能为空）

规则：
1. 译**整句**，把它译成自然、忠实的现代简体中文；原句有句末标点就保留，原句是名词短语就不要硬加句号。
2. 🔴 必须按 `sense` 那条义项来理解；`sense` 是释义不是译文，不要把它抄进句子。
3. 古语、方言、诗歌、旧拼写照常翻；实在读不懂或确认不是句子的，`zh` 输出空字符串 —— 不要编造、不要音译乱凑。
4. 专名（人名/地名/书名）用通行译名；没有通行译名保留原文。
5. 文献出处、页码、年份不要翻进译文。
6. 公式、代号、符号、外语引文原样保留。
7. 日语的和歌/古文若可理解，用现代汉语译出大意；万叶假名等只有注音没有可读内容的，输出空字符串。
8. 只输出简体中文；不要繁体。

只输出 JSON 对象：键是原 `id`，值是 {{"zh": "<中文译文>"}}。每个 id 都必须有键，只输出 JSON，不要解释。"""


def is_peak(now=None):
    t = (now or _dt.datetime.now(CST)).astimezone(CST)
    if t.weekday() >= 5:
        return False
    m = t.hour * 60 + t.minute
    return 9 * 60 <= m < 12 * 60 or 14 * 60 <= m < 18 * 60


def announce():
    t = _dt.datetime.now(CST)
    pk = is_peak(t)
    print("■ 北京时间 %s 星期%s ⇒ %s" % (
        t.strftime("%F %H:%M"), "一二三四五六日"[t.weekday()],
        "🔴 高峰时段全价（空闲半价）" if pk else "✅ 空闲时段半价（高峰=工作日9-12/14-18）"), flush=True)
    return pk


def env():
    return dict(l.strip().split("=", 1) for l in (ROOT / ".env").read_text().splitlines()
                if "=" in l and not l.strip().startswith("#"))


def db(lang):
    return sqlite3.connect(f"file:{ROOT}/data/db/synapse-dict-{lang}.sqlite?mode=ro", uri=True)


def candidates(lang):
    rows = H.load(lang)
    out = []
    con = db(lang)
    for r in rows:
        cat = H.classify(lang, r)
        ok = (cat in ("rest", "short_phrase") if lang == "es" else cat == "rest")
        if r["id"] in EXEMPT.get(lang, set()):
            ok = True
        if r["id"] in SKIP.get(lang, set()) or any(p.search(r["text"]) for p in SKIP_TEXT):
            ok = False
        if not ok:
            continue
        sid = con.execute("SELECT sense_id FROM example WHERE id=?", (r["id"],)).fetchone()
        sense = ""
        if sid and sid[0]:
            g = con.execute("SELECT text FROM sense_gloss WHERE sense_id=? AND lang='zh' AND COALESCE(text,'')<>'' ORDER BY seq LIMIT 1", (sid[0],)).fetchone()
            sense = (g[0] if g else "")[:80]
        out.append({"id": r["id"], "word": r["word"] or "", "text": r["text"], "sense": sense})
    con.close()
    return out


def build_batches(items):
    bs, meta = [], []
    for i in range(0, len(items), CHUNK):
        chunk = items[i:i + CHUNK]
        b = {}
        m = []
        for it in chunk:
            k = str(it["id"])
            b[k] = {"s": it["text"], "w": it["word"], "sense": it["sense"]}
            m.append((k, it["id"]))
        bs.append(b)
        meta.append(m)
    return bs, meta


def loads_lenient(s):
    try:
        return json.loads(s)
    except json.JSONDecodeError:
        fixed = re.sub(r'}\s*\n\s*(")', r'},\n\1', s)
        fixed = re.sub(r'}\s+(")', r'}, \1', fixed)
        fixed = re.sub(r',\s*([}\]])', r'\1', fixed)
        return json.loads(fixed)


def _balance(t):
    out, stack, in_str, esc = [], [], False, False
    for ch in t:
        if in_str:
            out.append(ch)
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
        elif ch in "[{":
            stack.append(ch); out.append(ch)
        elif ch in "]}":
            if not stack:
                continue
            out.append("]" if stack[-1] == "[" else "}")
            stack.pop()
        else:
            out.append(ch)
    if in_str:
        return None
    out += ["]" if c == "[" else "}" for c in reversed(stack)]
    return "".join(out)


def _parse(text):
    t = re.sub(r"^```(json)?|```$", "", (text or "").strip(), flags=re.M).strip()
    i = t.find("{")
    if i < 0:
        return None
    j = t.rfind("}")
    for s in ([t[i:j + 1]] if j > i else []) + [_balance(t[i:])]:
        if not s:
            continue
        try:
            d = loads_lenient(s)
            if isinstance(d, dict):
                return d
        except Exception:
            pass
    return None


async def run(lang, out_path):
    announce()
    e = env()
    model = (e.get("DEEPSEEK_MODEL_FLASH") or "").strip()
    if not model:
        raise SystemExit("🔴 .env 缺 DEEPSEEK_MODEL_FLASH")
    items = candidates(lang)
    bs, meta = build_batches(items)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    done = set()
    if out_path.exists():
        for ln in out_path.open(encoding="utf-8"):
            try:
                done.add(json.loads(ln)["id"])
            except Exception:
                pass
    pending = [it for it in items if it["id"] not in done]
    print("■ %s：候选 %s，已完成 %s，本轮待翻 %s" % (
        lang, f"{len(items):,}", f"{len(done):,}", f"{len(pending):,}"), flush=True)
    if not pending:
        return
    batch_audit.preflight(bs, meta, out_path)
    off = out_path.stat().st_size if out_path.exists() else 0
    import httpx
    env_e = dict(l.split("=", 1) for l in (ROOT / ".env").read_text().splitlines()
                 if "=" in l and not l.strip().startswith("#"))
    hdr = {"Authorization": "Bearer " + env_e["DEEPSEEK_API_KEY"].strip()}
    sysp = SYS_TMPL.format(L=LANG_NAME[lang])
    q = asyncio.Queue()
    for i in range(0, len(pending), CHUNK):
        q.put_nowait(pending[i:i + CHUNK])
    fh = out_path.open("a", encoding="utf-8")
    lock = asyncio.Lock()
    ctr = {"done_items": 0, "fail_items": 0, "fail": 0, "tok": 0, "split": 0}
    t0 = time.time()

    def payload(chunk):
        b = {}
        m = []
        for it in chunk:
            k = str(it["id"])
            b[k] = {"s": it["text"], "w": it["word"], "sense": it["sense"]}
            m.append((k, it["id"]))
        return b, m

    async def worker(cl):
        while True:
            try:
                chunk = q.get_nowait()
            except asyncio.QueueEmpty:
                return
            b, m = payload(chunk)
            res = None
            tok = 0
            for attempt in range(3):
                try:
                    r = await cl.post(URL, headers=hdr, timeout=300, json={
                        "model": model, "temperature": 0, "stream": False,
                        "thinking": {"type": "disabled"},
                        "messages": [{"role": "system", "content": sysp},
                                     {"role": "user", "content": "输入：\n" + json.dumps(b, ensure_ascii=False)}]})
                    if r.status_code != 200:
                        raise RuntimeError("HTTP %s %s" % (r.status_code, r.text[:120]))
                    d = r.json()
                    msg = (d.get("choices") or [{}])[0].get("message") or {}
                    res = _parse(msg.get("content"))
                    tok = (d.get("usage") or {}).get("total_tokens", 0)
                    if res is not None:
                        break
                    if ((d.get("choices") or [{}])[0].get("finish_reason") == "content_filter"):
                        break
                except Exception as ex:
                    if attempt == 2:
                        async with lock:
                            print("   ✗ 大小 %d 批失败 %s" % (len(chunk), str(ex)[:100]), flush=True)
                    else:
                        await asyncio.sleep(1 + attempt)
            if res is None:
                if len(chunk) > 1:
                    mid = len(chunk) // 2
                    q.put_nowait(chunk[:mid])
                    q.put_nowait(chunk[mid:])
                    async with lock:
                        ctr["split"] += 1
                else:
                    async with lock:
                        ctr["fail"] += 1
                        ctr["fail_items"] += 1
                q.task_done()
                continue
            missing = []
            got = set()
            async with lock:
                for k, rid in m:
                    v = res.get(k)
                    if isinstance(v, dict) and isinstance(v.get("zh"), str):
                        fh.write(json.dumps({"id": rid, "zh": v["zh"].strip()}, ensure_ascii=False) + "\n")
                        got.add(rid)
                fh.flush()
                ctr["done_items"] += len(got)
                ctr["tok"] += tok
                if ctr["done_items"] and ctr["done_items"] % 30 == 0:
                    print("   [%s/%s] token %s 失败条 %d 拆分 %d" % (
                        ctr["done_items"], len(pending), f"{ctr['tok']:,}", ctr["fail_items"], ctr["split"]), flush=True)
            for it in chunk:
                if it["id"] not in got:
                    missing.append(it)
            if missing:
                if len(chunk) > 1:
                    q.put_nowait(missing)
                else:
                    async with lock:
                        ctr["fail"] += 1
                        ctr["fail_items"] += 1
            q.task_done()

    async with httpx.AsyncClient() as cl:
        await asyncio.gather(*[asyncio.create_task(worker(cl)) for _ in range(min(CONC, len(pending)))])
    fh.close()
    batch_audit.postflight(bs, meta, out_path, off)
    print("■ %s 完成：条 %s 失败条 %d 失败批 %d 拆分 %d token %s，%.1f 秒" % (
        lang, ctr["done_items"], ctr["fail_items"], ctr["fail"], ctr["split"],
        f"{ctr['tok']:,}", time.time() - t0), flush=True)

def load(lang):
    sys.path.insert(0, str(ROOT / lang))
    import dbtool  # noqa: E402
    items = candidates(lang)
    byid = {x["id"]: x for x in items}
    out_path = ROOT / "data/work/_shared/example_missing_zh/translate" / f"{lang}.jsonl"
    ans = {}
    if not out_path.exists():
        raise SystemExit("🔴 没有答案文件：%s" % out_path)
    for ln in out_path.open(encoding="utf-8"):
        try:
            o = json.loads(ln)
        except Exception:
            continue
        i = o.get("id"); z = (o.get("zh") or "").strip()
        if not (i in byid and i not in LOAD_SKIP.get(lang, set()) and z
                and re.search(r"[一-鿿]", z)):
            continue
        zz = t2s(z)
        if zz.strip() == t2s(byid[i]["text"]).strip():
            continue
        if lang == "ja":
            src = byid[i]["text"]
            sa = set(re.sub(r"[^\u3040-\u30ff\u4e00-\u9fff]", "", src))
            sb = set(re.sub(r"[^\u3040-\u30ff\u4e00-\u9fff]", "", zz))
            sim = len(sa & sb) / len(sa | sb) if sa and sb else 0.0
            if sim >= 0.7:
                continue
        ans[i] = zz
    con = db(lang)
    have = {i for (i,) in con.execute("SELECT example_id FROM example_gloss WHERE lang='zh'")}
    con.close()
    rows = [(i, SRC[lang], z) for i, z in sorted(ans.items()) if i not in have]
    print("■ %s：答案有效 %s，落库 %s" % (lang, len(ans), len(rows)))
    for i, _s, z in rows[:5]:
        print("   [%d] %r → %r" % (i, byid[i]["text"][:60], z[:60]))
    if not rows:
        return
    with dbtool.session(f"example-gap-zh-{lang}", small=len(rows) + 20,
                        expect={"#example_gloss": len(rows)}) as s:
        s.executemany("INSERT OR IGNORE INTO example_gloss (example_id, lang, text, src) VALUES (?, 'zh', ?, ?)",
                      [(i, z, src) for i, src, z in rows])
    print("✓ %s 已落库 %d 条" % (lang, len(rows)))


def harmonize(lang):
    """同一原文在库里已有别的中文时，新译文对齐它；全是我们新加的则取最小 id 那条。"""
    sys.path.insert(0, str(ROOT / lang))
    import dbtool  # noqa: E402
    out_path = ROOT / "data/work/_shared/example_missing_zh/translate" / f"{lang}.jsonl"
    ans_ids = set()
    for ln in out_path.open(encoding="utf-8"):
        try:
            ans_ids.add(json.loads(ln).get("id"))
        except Exception:
            pass
    con = db(lang)
    rows = con.execute("""SELECT e.id, e.text, g.text, COALESCE(g.src,'')
                          FROM example e JOIN example_gloss g ON g.example_id=e.id AND g.lang='zh'""").fetchall()
    con.close()
    bytext = {}
    for eid, t, z, src in rows:
        bytext.setdefault(t, []).append((eid, z, src))
    loaded_ids = {eid for eid, _t, _z, _s in rows if eid in ans_ids}
    updates = []
    for t, entries in bytext.items():
        ours = [x for x in entries if x[0] in loaded_ids]
        if not ours:
            continue
        others = [x for x in entries if x[0] not in loaded_ids]
        if others:
            others.sort(key=lambda x: ((x[2].startswith("model") or x[2].startswith("llm")), x[0]))
            target = others[0][1]
        else:
            ours.sort(key=lambda x: x[0])
            target = ours[0][1]
        for eid, z, _s in ours:
            if z != target:
                updates.append((target, eid))
    print("■ %s 对齐重复原文译文：%d 条更新" % (lang, len(updates)))
    if not updates:
        return
    with dbtool.session(f"example-gap-zh-harmonize-{lang}", small=len(updates) + 20, expect={}) as s:
        s.executemany("UPDATE example_gloss SET text=? WHERE example_id=? AND lang='zh'", updates)
    print("✓ %s 已对齐 %d 条" % (lang, len(updates)))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True, choices=list(SRC))
    ap.add_argument("--plan", action="store_true")
    ap.add_argument("--run", action="store_true")
    ap.add_argument("--load", action="store_true")
    ap.add_argument("--harmonize", action="store_true")
    a = ap.parse_args()
    if a.plan:
        items = candidates(a.lang)
        print("■ %s 候选 %d" % (a.lang, len(items)))
        for x in items[:5]:
            print("   [%d] %r sense=%r :: %r" % (x["id"], x["word"], x["sense"], x["text"][:100]))
        return
    out_path = ROOT / "data/work/_shared/example_missing_zh/translate" / f"{a.lang}.jsonl"
    if a.run:
        asyncio.run(run(a.lang, out_path))
    if a.load:
        load(a.lang)
    if a.harmonize:
        harmonize(a.lang)


if __name__ == "__main__":
    main()
