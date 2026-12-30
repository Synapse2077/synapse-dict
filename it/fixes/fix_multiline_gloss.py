#!/usr/bin/env python3
"""修复 it 多行 glosses：自版 it-edition 丢弃后续行 / 英文版 kk-en 只取第一行（2026-12-28）。"""
import argparse, collections, gzip, json, re, sqlite3, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "pipeline"))
import dbtool, paths
from gloss_join import join_glosses

def norm(s): return re.sub(r"\s+", " ", s or "").strip()

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--apply", action="store_true"); a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    words = {w: i for w, i in con.execute("SELECT word, id FROM dict")}
    # ---- 自版 it-edition ----
    own_upd_src, own_upd_gl, own_unlinked = [], [], []
    occ_of = collections.Counter()
    with gzip.open(paths.EDITION, "rt", encoding="utf-8") as f:
        for line in f:
            e = json.loads(line)
            if e.get("lang_code") != "it": continue
            w0 = (e.get("word") or "").strip(); pos = e.get("pos") or ""
            key = (w0, pos); occ = occ_of[key]; occ_of[key] += 1
            affix = pos in ("prefix","suffix","infix","interfix","circumfix","combining_form")
            for i, s in enumerate(e.get("senses") or []):
                gl = s.get("glosses") or []
                if len(gl) <= 1: continue
                old = norm(gl[0]); new = norm(join_glosses(gl))
                if not old or new == old: continue
                if (s.get("form_of") or s.get("alt_of")) and not affix: continue
                wid = words.get(w0) or words.get(w0.lower())
                if wid is None: continue
                ref = "kk-it:%s:%s#%d.%d" % (w0, pos, occ, i)
                ss = con.execute("SELECT id, sense_id FROM sense_src WHERE src='it-edition' AND src_ref=?", (ref,)).fetchone()
                if not ss: continue
                own_upd_src.append((new, ss[0]))
                if ss[1] is not None:
                    sg = con.execute("SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='it' AND kind='definition'", (ss[1],)).fetchone()
                    if sg: own_upd_gl.append((new, sg[0]))
                    else: own_unlinked.append((w0, ref, new[:60]))
                else:
                    own_unlinked.append((w0, ref, new[:60]))
    # ---- 英文版 kk-en ----
    multi = collections.defaultdict(list); seen = collections.defaultdict(set); nline = 0
    with open(paths.KK, encoding="utf-8") as f:
        for line in f:
            nline += 1
            if '"glosses": [' not in line: continue
            e = json.loads(line)
            w = (e.get("word") or "").strip()
            wl = w.lower()
            if wl not in words: continue
            pos = e.get("pos") or ""
            affix = pos in ("prefix","suffix","infix","interfix","circumfix","combining_form")
            for s in e.get("senses", []):
                gl = [(g or "").strip() for g in (s.get("glosses") or []) if (g or "").strip()]
                if len(gl) <= 1: continue
                if (s.get("form_of") or s.get("alt_of")) and not affix: continue
                first = norm(gl[0])
                if first in seen[wl]: continue
                seen[wl].add(first); multi[wl].append((first, norm(join_glosses(gl))))
    kk_upd_gl, kk_upd_src, miss = [], [], []
    ss_by_word = collections.defaultdict(list)
    for ssid, wid, sid, text in con.execute(
            "SELECT id, word_id, sense_id, text FROM sense_src WHERE src='en-edition'"):
        ss_by_word[wid].append((ssid, sid, (text or "").strip()))
    for wl, items in multi.items():
        did = words.get(wl)
        if did is None: continue
        rows = list(ss_by_word.get(did, []))
        for first, joined in items:
            hit = next((x for x in rows if x[2] == first), None)
            if hit is None:
                miss.append((wl, first[:30])); continue
            rows.remove(hit)
            kk_upd_src.append((joined, hit[0]))
            if hit[1] is not None:
                sg = con.execute("SELECT rowid FROM sense_gloss WHERE sense_id=? AND lang='en' AND kind='equivalent' AND seq=0", (hit[1],)).fetchone()
                if sg: kk_upd_gl.append((joined, sg[0]))
    print("自版: upd src %d / upd gloss %d / unlinked %d %s" % (len(own_upd_src), len(own_upd_gl), len(own_unlinked), own_unlinked[:5]))
    print("KK: 扫 %d 行 / 词 %d / 多行真义 %d / upd gloss %d / upd src %d / miss %d %s" % (
        nline, len(multi), sum(len(v) for v in multi.values()), len(kk_upd_gl), len(kk_upd_src), len(miss), miss[:5]))
    con.close()
    if not a.apply:
        print("(dry)"); return
    with dbtool.session("it-fix-multiline-gloss", expect={"__rows__": 0}) as s:
        s.executemany("UPDATE sense_src SET text=? WHERE id=?", own_upd_src)
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", own_upd_gl)
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", kk_upd_gl)
        s.executemany("UPDATE sense_src SET text=? WHERE id=?", kk_upd_src)
        # 重复的 tuple 按 id 去重
    print("applied")

if __name__ == "__main__":
    main()
