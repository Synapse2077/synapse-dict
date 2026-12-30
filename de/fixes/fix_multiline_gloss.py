#!/usr/bin/env python3
"""修复 de 多行 glosses：英文版 kk-en 取 `[0]` 截断/被去重吞掉 + 自版 de-edition 首行。2026-12-29。

═══ 缺陷 ═══
`build.py:468`、`build_entry_layer.py:214/223`、`ingest_de_senses.py`、
`backfill_de_glosses.py`、`adjudicate_de_glosses.py` 都取 `glosses[0]`。
de 与 pt 不同：**不折叠大小写**（按原始 `word`）、**同词形跨全部词性共用去重**。
实测（按 `build.py` 规则重放）：
  · kk-en 多行非变形 1,600 = 556 截断 + 1,042 整条丢失 + 2 真重复；另 34 条 alt_of 多行
    - 截断：553 有现有证据行（548 条 sense 已挂；5 条上游改写过、未挂），3 条上游漂移无证据
    - 丢失：1,038 条已有未挂 sense 的 `dup` 证据行（`sense_id IS NULL`），4 条上游漂移
  · de-edition 自版多行 768 条 / 321 词：145 条（74 词）落在 `de-edition` 已挂 sense；
    backfill 0；623 条落在判官池，其中 210 条现有 `de-edition-adjudicated` 释义仍停在首行
    （仅当该词多行源里首行→joined 唯一时做确定性更新，有歧义的跳过并报数）

═══ 用法（在 de/ 目录下） ═══
    python3 -u fixes/fix_multiline_gloss.py                  # 干跑
    python3 -u fixes/fix_multiline_gloss.py --apply          # 修已存在文本（truncated + alt + 自版）
    python3 -u fixes/fix_multiline_gloss.py --pool           # 写补回义项的翻译池
    python3 -u fixes/fix_multiline_gloss.py --restore --zh data/work/de/multigloss_restored_zh.jsonl
"""
import argparse
import collections
import gzip
import json
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "pipeline"))

import dbtool   # noqa: E402
import paths    # noqa: E402
from gloss_join import join_glosses   # noqa: E402
from pipeline.build import POS_MAP     # noqa: E402

SRC = "en-edition"
AFFIX = {"suffix", "prefix", "infix", "interfix"}
POOL = paths.WORK / "multigloss_restored_pool.jsonl"
ZH_DEFAULT = paths.WORK / "multigloss_restored_zh.jsonl"


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def scan_kk(words):
    """重放 KK dump → truncated / restored / alt_multi / other（含源文本）。"""
    seen_f = collections.defaultdict(set)
    seen_n = collections.defaultdict(set)
    truncated, restored, alt_multi, other = [], [], [], []
    with open(paths.KK, encoding="utf-8") as f:
        for line in f:
            if '"lang_code": "de"' not in line:
                continue
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != "de":
                continue
            w = (e.get("word") or "").strip()
            if not w or w not in words:
                continue
            pos_raw = e.get("pos") or ""
            etym = str(e.get("etymology_number") or 0)
            is_affix = pos_raw in AFFIX
            for i, s in enumerate(e.get("senses") or []):
                gs = [(g or "").strip() for g in (s.get("glosses") or [])
                      if (g or "").strip()]
                first = norm(gs[0]) if gs else ""
                joined = norm(join_glosses(gs)) if gs else ""
                fo, ao = s.get("form_of"), s.get("alt_of")
                if (fo or ao) and not is_affix:
                    if ao and not fo and len(gs) > 1 and joined != first:
                        alt_multi.append(dict(
                            word=w, pos=pos_raw, etym=etym, i=i,
                            first=first, joined=joined))
                    continue
                if not gs:
                    continue
                old_kept = first not in seen_f[w]
                new_kept = joined not in seen_n[w]
                seen_f[w].add(first)
                seen_n[w].add(joined)
                if len(gs) <= 1:
                    continue
                rec = dict(word=w, pos=pos_raw, etym=etym, i=i,
                           first=first, joined=joined)
                if old_kept and new_kept:
                    truncated.append(rec)
                elif not old_kept and new_kept:
                    restored.append(rec)
                else:
                    other.append(rec)
    return truncated, restored, alt_multi, other


def parse_ref(ref):
    """kk-en:<word>:<pos>:<etym>:<seq>#<i> → (word,pos,etym,i,base,i_ord)"""
    base, i = ref.rsplit("#", 1)
    left, pos, etym, seq = base.rsplit(":", 3)
    if not left.startswith("kk-en:"):
        return None
    return left[6:], pos, etym, i, base, int(i)


def read_db():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    words = {w for (w,) in con.execute("SELECT word FROM dict")}
    ent_id = {ref: i for i, ref in con.execute("SELECT id, src_ref FROM entry")}
    idx = collections.defaultdict(list)
    for ref, id_, sid, txt, wid, raw in con.execute(
            "SELECT src_ref, id, sense_id, text, word_id, raw_tags FROM sense_src "
            "WHERE src=?", (SRC,)):
        p = parse_ref(ref)
        if not p:
            continue
        w, pos, etym, i, base, i_ord = p
        idx[(w, pos, etym, i)].append(
            dict(id=id_, sense_id=sid, text=txt, wid=wid, raw=raw,
                 ref=ref, base=base, i=i_ord, ent=ent_id.get(base)))
    return con, words, idx


def scan_de_edition(words):
    """自版 de-edition 多行真释义（按 ingest_de_senses.scan 的 seq 规则）。"""
    from intake_edition_words import EDITIONS, clean_head
    path, need_filter = EDITIONS["de"]
    seq_of = collections.Counter()
    rows, seen = [], collections.defaultdict(set)
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            if need_filter and '"lang_code"' in line and '"de"' not in line:
                continue
            try:
                e = json.loads(line)
            except Exception:
                continue
            if e.get("lang_code") != "de":
                continue
            w = e.get("word") or ""
            if w not in words:
                w = clean_head(w)
                if w not in words:
                    continue
            pos_raw = e.get("pos") or "unknown"
            k = (w, pos_raw)
            seq = seq_of[k]
            seq_of[k] += 1
            for i, s in enumerate(e.get("senses") or []):
                if s.get("form_of") or s.get("alt_of") or "form-of" in (s.get("tags") or []):
                    continue
                gs = [(g or "").strip() for g in (s.get("glosses") or [])
                      if (g or "").strip()]
                if len(gs) <= 1:
                    continue
                first = norm(gs[0])
                joined = norm(join_glosses(gs))
                if joined == first:
                    continue
                ref = "kk-de:%s:%s:%d#%d" % (w, pos_raw, seq, i)
                rows.append(dict(word=w, pos=pos_raw, seq=seq, i=i, ref=ref,
                                 first=first, joined=joined))
    return rows


def build_updates(con, idx, truncated, alt_multi, own_rows):
    src_upd, gl_upd, misses = [], [], []
    st = collections.Counter()
    # KK truncated / alt_multi
    for kind, rows in (("truncated", truncated), ("alt", alt_multi)):
        for r in rows:
            hits = idx.get((r["word"], r["pos"], r["etym"], str(r["i"])), [])
            h = [x for x in hits if x["text"] == r["first"]]
            if len(h) != 1:
                st[kind + "_drift"] += 1
                continue
            h = h[0]
            if h["sense_id"] is None:
                if kind == "truncated":
                    st["truncated_unlinked"] += 1
                    continue
                # alt_of 未挂 sense：仅更新证据文本
                src_upd.append((r["joined"], h["id"]))
                st["alt_evidence_only"] += 1
                continue
            ssid, sid = h["id"], h["sense_id"]
            g = con.execute(
                "SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='en' "
                "AND kind='equivalent' AND seq=0", (sid,)).fetchone()
            if not g or g[1] != r["first"]:
                misses.append((kind, r["word"], r["ref"], g))
                continue
            src_upd.append((r["joined"], ssid))
            gl_upd.append((r["joined"], g[0]))
            st[kind + "_updated"] += 1
    # 自版 de-edition：145 条已挂 sense 的
    for r in own_rows:
        row = con.execute(
            "SELECT id, sense_id, text, src FROM sense_src WHERE src_ref=?",
            (r["ref"],)).fetchone()
        if not row:
            continue
        ssid, sid, txt, src = row
        if src != "de-edition" or sid is None or txt != r["first"]:
            st["own_other"] += 1
            continue
        g = con.execute(
            "SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='de' "
            "AND kind='definition' AND seq=0", (sid,)).fetchone()
        if not g or g[1] != r["first"]:
            misses.append(("de-edition", r["word"], r["ref"], g))
            continue
        src_upd.append((r["joined"], ssid))
        gl_upd.append((r["joined"], g[0]))
        st["de_edition_updated"] += 1
    # 自版 adjudicated：已有释义文本等于某多行首行且候选 joined 唯一才更新
    own_by_word = collections.defaultdict(list)
    for r in own_rows:
        own_by_word[r["word"]].append(r)
    adj_updates, ambig = [], 0
    for w, rs in own_by_word.items():
        wid = con.execute("SELECT id FROM dict WHERE word=?", (w,)).fetchone()
        if not wid:
            continue
        rows = con.execute(
            "SELECT x.id, x.sense_id, x.text FROM sense_src x "
            "JOIN dict d ON d.id=x.word_id WHERE d.word=? AND x.src=?",
            (w, "de-edition-adjudicated")).fetchall()
        for ssid, sid, txt in rows:
            cand = [r for r in rs if r["first"] == txt]
            if not cand:
                continue
            joins = {r["joined"] for r in cand}
            if len(joins) != 1:
                ambig += 1
                continue
            joined = cand[0]["joined"]
            if sid is None or joined == txt:
                continue
            g = con.execute(
                "SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='de' "
                "AND text=? AND src='de-edition-adjudicated'", (sid, txt)).fetchone()
            if not g:
                ambig += 1
                continue
            adj_updates.append((joined, ssid, g[0]))
    for joined, ssid, grid in adj_updates:
        src_upd.append((joined, ssid))
        gl_upd.append((joined, grid))
    st["adjudicated_updated"] = len(adj_updates)
    st["adjudicated_ambig"] = ambig
    return src_upd, gl_upd, misses, st


def write_pool(restored, idx):
    items = []
    for r in restored:
        hits = idx.get((r["word"], r["pos"], r["etym"], str(r["i"])), [])
        h = [x for x in hits if x["text"] == r["first"]]
        if len(h) != 1 or h[0]["sense_id"] is not None:
            continue
        items.append(dict(id=h[0]["ref"], word=r["word"], pos=r["pos"],
                          src=r["joined"], src_lang="en"))
    batches = [dict((x["id"], x) for x in items[i:i + 60])
               for i in range(0, len(items), 60)]
    est = sum(len(json.dumps(b, ensure_ascii=False)) for b in batches) / 2.5
    POOL.parent.mkdir(parents=True, exist_ok=True)
    with POOL.open("w", encoding="utf-8") as f:
        for x in items:
            f.write(json.dumps(x, ensure_ascii=False) + "\n")
    print("■ 翻译池 %s 条（%s 批）→ %s"
          % (f"{len(items):,}", f"{len(batches):,}", POOL))
    print("  源文总字符 %s ／估输入 %.0f token"
          % (f"{sum(len(x['src']) for x in items):,}", est))
    return items


def load_zh(path):
    zh = {}
    if not Path(path).exists():
        return zh
    with open(path, encoding="utf-8") as f:
        for line in f:
            try:
                r = json.loads(line)
            except ValueError:
                continue
            ref, val = r.get("id"), (r.get("zh") or "").strip()
            if ref and val:
                zh[ref] = val
    return zh


def restore(restored, idx, zh_path):
    con, words, _ = read_db()
    items = []
    for r in restored:
        hits = idx.get((r["word"], r["pos"], r["etym"], str(r["i"])), [])
        h = [x for x in hits if x["text"] == r["first"]]
        if len(h) != 1 or h[0]["sense_id"] is not None:
            continue
        items.append((r, h[0]))
    zh = load_zh(zh_path)
    missing = [h["ref"] for _, h in items if h["ref"] not in zh]
    print("■ 待补回 %d 条（%d 词形）；中文 %d/%d"
          % (len(items), len({r["word"] for r, _ in items}),
             len(items) - len(missing), len(items)))
    if missing:
        print("🔴 缺中文 %d 条，前 5：%s —— 不写库" % (len(missing), missing[:5]))
        return 1

    # 现有 sense 的 dump 次序：entry.id + sense_i（entry 按 dump 顺序建行）
    ent_id = {ref: i for i, ref in con.execute("SELECT id, src_ref FROM entry")}
    existing = collections.defaultdict(dict)
    for sid, wid, ref in con.execute(
            "SELECT s.id, s.word_id, x.src_ref FROM sense s "
            "LEFT JOIN sense_src x ON x.sense_id=s.id AND x.src=?", (SRC,)):
        if sid in existing[wid]:
            continue
        p = parse_ref(ref) if ref else None
        eid = ent_id.get(p[4]) if p else None
        key = (eid, p[5]) if (p and eid is not None) else (10 ** 12, sid)
        existing[wid][sid] = key
    max_sid = con.execute("SELECT max(id) FROM sense").fetchone()[0]
    con.close()

    next_id = max_sid + 1
    new_sense, new_gloss, src_link = [], [], []
    word_new = collections.defaultdict(list)
    for (r, h) in items:
        sid = next_id
        next_id += 1
        wid = h["wid"]
        pos = POS_MAP.get(r["pos"], r["pos"])
        temp_rank = -(10 ** 7 + sid)
        new_sense.append((sid, wid, temp_rank, pos))
        new_gloss.append((sid, "en", "equivalent", 0, r["joined"], SRC))
        new_gloss.append((sid, "zh", "equivalent", 0, zh[h["ref"]], "model:def"))
        src_link.append((r["joined"], sid, h["id"]))
        eid = ent_id.get(h["base"])
        key = (eid, h["i"]) if eid is not None else (10 ** 12, sid)
        word_new[wid].append((key[0], key[1], sid))

    ranks = []
    for wid in word_new:
        seq = [(k[0], k[1], sid) for sid, k in existing.get(wid, {}).items()]
        seq += list(word_new[wid])
        seq.sort(key=lambda x: (x[0], x[1], x[2]))
        for n, (_, _, sid) in enumerate(seq, 1):
            ranks.append((n, sid))

    with dbtool.session(
            "de-restore-multigloss",
            expect={"#sense": len(new_sense),
                    "#sense_gloss": len(new_gloss),
                    "#sense_src": 0}) as s:
        old_ids = [sid for wid in word_new for sid in existing.get(wid, {})]
        s.executemany("UPDATE sense SET rank=-rank WHERE id=?", [(x,) for x in old_ids])
        s.executemany(
            "INSERT INTO sense (id,word_id,rank,pos,gender) VALUES (?,?,?,?,NULL)",
            new_sense)
        s.executemany(
            "INSERT INTO sense_gloss (sense_id,lang,kind,seq,text,src) "
            "VALUES (?,?,?,?,?,?)", new_gloss)
        s.executemany("UPDATE sense_src SET text=?, sense_id=? WHERE id=?",
                      src_link)
        s.executemany("UPDATE sense SET rank=? WHERE id=?", ranks)

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda x: con.execute(x).fetchone()[0]
    checks = [
        ("rank 不从 1 连续的词形",
         q("SELECT COUNT(*) FROM (SELECT word_id FROM sense GROUP BY word_id "
           "HAVING max(rank)<>count(*) OR min(rank)<>1)"), 0),
        ("src_ref 重复", q("SELECT COUNT(*) FROM (SELECT src_ref FROM sense_src "
                          "GROUP BY src_ref HAVING COUNT(*)>1)"), 0),
        ("无 gloss 的 sense",
         q("SELECT COUNT(*) FROM sense s LEFT JOIN sense_gloss g ON g.sense_id=s.id "
           "WHERE g.sense_id IS NULL"), 0),
    ]
    ok = True
    for name, got, want in checks:
        good = got == want
        ok &= good
        print("   %s %-34s %10s（期望 %s）" % ("✓" if good else "🔴", name,
                                              f"{got:,}", f"{want:,}"))
    no_zh = sum(1 for x in new_sense if not con.execute(
        "SELECT 1 FROM sense_gloss WHERE sense_id=? AND lang='zh'", (x[0],)).fetchone())
    ok &= no_zh == 0
    print("   %s 补回义项无中文 %s" % ("✓" if no_zh == 0 else "🔴", f"{no_zh:,}"))
    con.close()
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--pool", action="store_true")
    ap.add_argument("--restore", action="store_true")
    ap.add_argument("--zh", default=str(ZH_DEFAULT))
    a = ap.parse_args()

    con, words, idx = read_db()
    truncated, restored, alt_multi, other = scan_kk(words)
    own_rows = scan_de_edition(words)
    src_upd, gl_upd, misses, st = build_updates(
        con, idx, truncated, alt_multi, own_rows)
    con.close()

    print("■ KK 多行（非变形）%d：截断 %d / 丢失 %d / 其他 %d；alt_of 多行 %d"
          % (len(truncated) + len(restored) + len(other),
             len(truncated), len(restored), len(other), len(alt_multi)))
    print("■ 自版 de-edition 多行 %d" % len(own_rows))
    print("   " + " / ".join("%s %d" % (k, v) for k, v in sorted(st.items())))
    print("   更新 src %d / gloss %d / 漏配 %d" % (len(src_upd), len(gl_upd), len(misses)))
    print("   恢复候选 %d 条 / %d 词形"
          % (len([r for r in restored if any(
              x["text"] == r["first"] and x["sense_id"] is None
              for x in idx.get((r["word"], r["pos"], r["etym"], str(r["i"])), []))]),
             len(restored)))

    if misses:
        print("\n🔴 有 %d 条对不上，前 5：%s" % (len(misses), misses[:5]))
        if a.apply or a.restore:
            return 1

    if a.pool:
        write_pool(restored, idx)
        return 0
    if a.restore:
        return restore(restored, idx, a.zh)
    if not a.apply:
        print("\n(干跑，加 --apply 修已存在文本；加 --pool/--restore 处理丢失义项)")
        return 0
    with dbtool.session(
            "de-fix-multiline-gloss",
            expect={"__rows__": 0},
            small=len(src_upd) + len(gl_upd) + 20, rerun=[]) as s:
        s.executemany("UPDATE sense_src SET text=? WHERE id=?", src_upd)
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", gl_upd)
    print("✓ 已更新 sense_src %d 行 / sense_gloss %d 行"
          % (len(src_upd), len(gl_upd)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
