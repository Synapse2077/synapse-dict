#!/usr/bin/env python3
"""修复 pt 多行 glosses：英文版 kk-en 取 `[0]` 造成的截断与被去重吞掉的义项。2026-12-29。

═══ 缺陷 ═══
`ingest_pt_senses.py` / `build_entry_layer.py` / `build.py` 都取
`(s.get("glosses") or [""])[0]`。同一源 sense 的 `glosses` 其实是**多行释义**
（如 `de` 的 `["of (in relation to)", "of; about (on the subject of)"]`），
正确做法是拼成一段（`gloss_join.join_glosses`，与 vi/es/it/fr 同规则）。

后果分两类（实测 2026-12-29，按 `build.py` 的折叠词形去重规则重放）：
  · **380 条截断**：旧文本 = 第一行，后续行丢了（`truncated`）
  · **1,028 条整条丢失**：第一行与前面义项相同，被 `seen[w]` 去重直接跳过
    （`restored`）；恢复后必须补中文（`--restore`，中文由翻译池提供）
  · **20 条 alt_of 多行**：阶段 2a 补回的 alt_of 义项也只取了第一行
  · 另 3 条 joined 文本仍与前面重复（真重复，照旧不恢复）

═══ 用法（在 pt/ 目录下） ═══
    python3 fixes/fix_multiline_gloss.py                 # 干跑：统计 + 对账
    python3 fixes/fix_multiline_gloss.py --apply         # 修已存在的 380 + 20 条文本
    python3 fixes/fix_multiline_gloss.py --pool          # 写恢复义项的翻译池（不写库）
    python3 fixes/fix_multiline_gloss.py --restore \
        --zh ../../data/work/pt/multigloss_restored_zh.jsonl   # 补回 1,028 条（需中文全覆盖）
"""
import argparse
import collections
import json
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import dbtool   # noqa: E402
import paths    # noqa: E402
from gloss_join import join_glosses   # noqa: E402
from build_entry_layer import POS_MAP, AFFIX_POS   # noqa: E402

SRC = "en-edition"
POOL = paths.WORK / "multigloss_restored_pool.jsonl"
ZH_DEFAULT = paths.WORK / "multigloss_restored_zh.jsonl"


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def scan_kk(fold):
    """按 `build_entry_layer.replay` 的规则重放 KK dump（含新 join 规则）。

    → truncated / restored / alt_multi / other / ordinal_of
      ordinal_of[src_ref] = 该义项在 dump 里的全局次序（含 form_of/alt_of）
    """
    seen_first = collections.defaultdict(set)
    seen_new = collections.defaultdict(set)
    occ_of = collections.Counter()
    ordinal_of = {}
    ordinal = 0
    truncated, restored, alt_multi, other = [], [], [], []
    stat = collections.Counter()

    with open(paths.KK, encoding="utf-8") as f:
        for line in f:
            try:
                e = json.loads(line)
            except Exception:
                stat["坏行"] += 1
                continue
            if e.get("lang_code") != "pt":
                continue
            w0 = (e.get("word") or "").strip()
            if not w0:
                continue
            w = w0.lower()
            if w not in fold:
                continue
            pos_raw = e.get("pos") or ""
            etym = str(e.get("etymology_number") or 0)
            key0 = (w0, pos_raw, etym)
            occ = occ_of[key0]
            occ_of[key0] += 1
            is_affix = pos_raw in AFFIX_POS
            for i, s in enumerate(e.get("senses") or []):
                gs = [(g or "").strip() for g in (s.get("glosses") or [])
                      if (g or "").strip()]
                first = norm(gs[0]) if gs else ""
                joined = norm(join_glosses(gs)) if gs else ""
                ref = "kk-en:%s:%s:%s:%d#%d" % (w0, pos_raw, etym, occ, i)
                ordinal += 1
                ordinal_of[ref] = ordinal
                fo, ao = s.get("form_of"), s.get("alt_of")
                if (fo or ao) and not is_affix:
                    if ao and not fo and len(gs) > 1 and joined != first:
                        alt_multi.append(dict(
                            word=w0, fold=w, pos=pos_raw, etym=etym,
                            occ=occ, i=i, ref=ref, first=first, joined=joined))
                    continue
                if not gs:
                    continue
                old_kept = first not in seen_first[w]
                new_kept = joined not in seen_new[w]
                seen_first[w].add(first)
                seen_new[w].add(joined)
                if len(gs) <= 1:
                    continue
                rec = dict(word=w0, fold=w, pos=pos_raw, etym=etym, occ=occ, i=i,
                           ref=ref, first=first, joined=joined,
                           tags=s.get("tags") or [], raw_tags=s.get("raw_tags") or [],
                           ordinal=ordinal)
                if old_kept and new_kept:
                    truncated.append(rec)
                elif not old_kept and new_kept:
                    restored.append(rec)
                elif old_kept and not new_kept:
                    other.append(("old_kept_new_dup", rec))
                else:
                    other.append(("still_dup", rec))
    return truncated, restored, alt_multi, other, ordinal_of, stat


def read_db():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    # 折叠词形 → dict.id：优先**原样小写**那一行（`de` 而不是同名大写 `DE`；
    # 库里有 3,946 组只差大小写的重复行，最后出现的会覆盖前面），没有原样小写才取
    # 大小写变体里唯一/第一条（`Quebec` → `quebec`）。
    by_lower = collections.defaultdict(list)
    for i, w in con.execute("SELECT id, word FROM dict"):
        by_lower[w.lower()].append((i, w))
    ids = {}
    for low, cand in by_lower.items():
        exact = [i for i, w in cand if w == low]
        ids[low] = exact[0] if exact else cand[0][0]
    ss = {r[0]: (r[1], r[2], r[3]) for r in con.execute(
        "SELECT src_ref, id, sense_id, text FROM sense_src WHERE src=?", (SRC,))}
    return con, ids, ss


def build_updates(con, ids, ss, truncated, alt_multi):
    src_upd, gl_upd, misses = [], [], []
    for r in truncated:
        wid = ids.get(r["fold"])
        if wid is None:
            continue
        row = ss.get(r["ref"])
        if not row or row[1] is None or row[2] != r["first"]:
            misses.append((r["word"], r["ref"], "sense_src", row))
            continue
        ssid, sid, _ = row
        g = con.execute(
            "SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='en' "
            "AND kind='equivalent' AND seq=0", (sid,)).fetchone()
        if not g or g[1] != r["first"]:
            misses.append((r["word"], r["ref"], "sense_gloss", g))
            continue
        src_upd.append((r["joined"], ssid))
        gl_upd.append((r["joined"], g[0]))
    for r in alt_multi:
        wid = ids.get(r["fold"])
        if wid is None:
            continue
        row = ss.get(r["ref"])
        if not row or row[1] is None or row[2] != r["first"]:
            misses.append((r["word"], r["ref"], "alt-sense_src", row))
            continue
        ssid, sid, _ = row
        g = con.execute(
            "SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='en' "
            "AND kind='equivalent' AND seq=0", (sid,)).fetchone()
        if not g or g[1] != r["first"]:
            misses.append((r["word"], r["ref"], "alt-sense_gloss", g))
            continue
        src_upd.append((r["joined"], ssid))
        gl_upd.append((r["joined"], g[0]))
    return src_upd, gl_upd, misses


def write_pool(restored, ids):
    items = []
    for r in restored:
        if r["fold"] not in ids:
            continue
        items.append(dict(id=r["ref"], word=r["word"], pos=r["pos"],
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


def apply_updates(src_upd, gl_upd):
    with dbtool.session(
            "pt-fix-multiline-gloss",
            expect={"__rows__": 0},
            small=len(src_upd) + len(gl_upd) + 20, rerun=[]) as s:
        s.executemany("UPDATE sense_src SET text=? WHERE id=?", src_upd)
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", gl_upd)
    print("✓ 已更新 sense_src %d 行 / sense_gloss %d 行"
          % (len(src_upd), len(gl_upd)))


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


def restore(restored, ordinal_of, ids, zh_path):
    con, ids, ss = read_db()
    items = [r for r in restored if r["fold"] in ids]
    zh = load_zh(zh_path)
    missing = [r["ref"] for r in items if r["ref"] not in zh]
    print("■ 待补回 %d 条（%d 个词形）；中文 %d/%d"
          % (len(items), len({r["fold"] for r in items}),
             len(items) - len(missing), len(items)))
    if missing:
        print("🔴 缺中文 %d 条，前 5 条 %s —— 不写库" % (len(missing), missing[:5]))
        return 1

    # 现有 sense 的 dump 次序（非 kk-en 的挂到末尾）
    existing = collections.defaultdict(list)
    for sid, wid, ref in con.execute(
            "SELECT s.id, s.word_id, x.src_ref FROM sense s "
            "LEFT JOIN sense_src x ON x.sense_id=s.id AND x.src=?", (SRC,)):
        ord_ = ordinal_of.get(ref, 10 ** 12 + sid)
        existing[wid].append((ord_, sid))

    # entry 挂靠：阶段 1 的 en-entry 按 `kk-en:<word_src>:<pos_raw>:<etym>:0` 唯一索引。
    # 🔴 必须用 entry.word_id（阶段 3 把大小写拆成独立 dict 行之后，`Como` 的义项在
    #    411930，不在小写 `como` 1209；按折叠词形找会挂错 87 条）。
    ent = {}
    for eid, wid, ref in con.execute(
            "SELECT id, word_id, src_ref FROM entry WHERE src=?", (SRC,)):
        ent[ref] = (eid, wid)
    con.close()

    next_id = max((sid for v in existing.values() for _, sid in v), default=0) + 1
    new_sense, new_gloss, new_src = [], [], []
    word_new = collections.defaultdict(list)
    miss_entry = 0
    for r in items:
        sid = next_id
        next_id += 1
        pos = POS_MAP.get(r["pos"], r["pos"])
        ent_ref = "kk-en:%s:%s:%s:0" % (r["word"], r["pos"], r["etym"])
        hit = ent.get(ent_ref)
        if hit is None:
            miss_entry += 1
            continue
        eid, wid = hit
        temp_rank = -(10 ** 7 + sid)
        new_sense.append((sid, wid, temp_rank, pos, eid))
        new_gloss.append((sid, "en", "equivalent", 0, r["joined"], SRC))
        new_gloss.append((sid, "zh", "definition", 0, zh[r["ref"]], "model:def"))
        new_src.append((wid, sid, SRC, r["ref"], "en", r["joined"],
                        json.dumps({"tags": r["tags"], "raw_tags": r["raw_tags"]},
                                   ensure_ascii=False)))
        word_new[wid].append((r["ordinal"], sid))

    # 受影响词形的最终 rank（现有 + 新补回）
    ranks = []
    for wid in word_new:
        seq = list(existing.get(wid, [])) + list(word_new[wid])
        seq.sort(key=lambda x: (x[0], x[1]))
        for n, (_, sid) in enumerate(seq, 1):
            ranks.append((n, sid))

    print("   entry 挂不到的 %d 条" % miss_entry)
    if miss_entry:
        print("🔴 有恢复义项挂不到 entry，先查清再写库")
        return 1

    with dbtool.session(
            "pt-restore-multigloss",
            expect={"#sense": len(new_sense),
                    "#sense_gloss": len(new_gloss),
                    "#sense_src": len(new_src)}) as s:
        affected = sorted(word_new)
        rows = []
        for wid in affected:
            for sid, in s.execute("SELECT id FROM sense WHERE word_id=?", (wid,)):
                rows.append((sid,))
        s.executemany("UPDATE sense SET rank=-rank WHERE id=?", rows)
        s.executemany(
            "INSERT INTO sense (id,word_id,rank,pos,entry_id) VALUES (?,?,?,?,?)",
            new_sense)
        s.executemany(
            "INSERT INTO sense_gloss (sense_id,lang,kind,seq,text,src) "
            "VALUES (?,?,?,?,?,?)", new_gloss)
        s.executemany(
            "INSERT INTO sense_src (word_id,sense_id,src,src_ref,lang,text,raw_tags) "
            "VALUES (?,?,?,?,?,?,?)", new_src)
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
                                              format(got, ","), format(want, ",")))
    no_zh = sum(1 for sid in [x[0] for x in new_sense]
                if not con.execute("SELECT 1 FROM sense_gloss WHERE sense_id=? "
                                   "AND lang='zh'", (sid,)).fetchone())
    ok &= no_zh == 0
    print("   %s 补回义项无中文 %s" % ("✓" if no_zh == 0 else "🔴", format(no_zh, ",")))
    con.close()
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--pool", action="store_true")
    ap.add_argument("--restore", action="store_true")
    ap.add_argument("--zh", default=str(ZH_DEFAULT))
    a = ap.parse_args()

    con, ids, ss = read_db()
    fold = set(ids)
    truncated, restored, alt_multi, other, ordinal_of, stat = scan_kk(fold)
    src_upd, gl_upd, misses = build_updates(con, ids, ss, truncated, alt_multi)
    con.close()

    print("■ KK 多行（非变形）%d：截断 %d / 丢失 %d / 其他 %d"
          % (len(truncated) + len(restored) + len(other),
             len(truncated), len(restored), len(other)))
    print("   alt_of 多行 %d；已存在的更新：src %d / gloss %d / 漏配 %d"
          % (len(alt_multi), len(src_upd), len(gl_upd), len(misses)))
    print("   恢复候选（词在库里）%d 条 / %d 词形"
          % (len([r for r in restored if r["fold"] in ids]),
             len({r["fold"] for r in restored if r["fold"] in ids})))
    print("   样例丢失：", [(r["word"], r["ref"], r["joined"][:70])
                         for r in restored[:3]])

    if misses:
        print("\n🔴 有 %d 条对不上，前 5：%s" % (len(misses), misses[:5]))
        if a.apply:
            return 1

    if a.pool:
        write_pool(restored, ids)
        return 0
    if a.restore:
        return restore(restored, ordinal_of, ids, a.zh)
    if not a.apply:
        print("\n(干跑，加 --apply 修已存在文本；加 --pool/--restore 处理丢失义项)")
        return 0
    apply_updates(src_upd, gl_upd)
    return 0


if __name__ == "__main__":
    sys.exit(main())
