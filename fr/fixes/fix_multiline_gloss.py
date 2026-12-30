#!/usr/bin/env python3
"""修复 fr 多行 glosses：自版 fr-edition 丢后续行 + 英文版 kk-en 取 [0]（2026-12-28）。"""
import argparse, collections, json, re, sqlite3, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "pipeline"))
import dbtool, paths
from gloss_join import join_glosses
from gloss_clean import clean as clean_fr
APOS = {"’": "'", "ʼ": "'", "‘": "'"}
def norm_apos(s):
    for a, b in APOS.items(): s = s.replace(a, b)
    return s
def norm(s): return re.sub(r"\s+", " ", s or "").strip()

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--apply", action="store_true"); a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    words = {w: i for w, i in con.execute("SELECT word, id FROM dict")}
    # ---- 自版 ----
    own_src, own_gl, own_unlinked, sense_upd = [], [], [], collections.defaultdict(list)
    for r in map(json.loads, open('data/work/fr/multigloss_edition.jsonl', encoding='utf-8')):
        word = r['word'].strip(); w = norm_apos(word)
        old = norm(r['glosses'][0]); new = norm(join_glosses(r['glosses']))
        if not old or new == old: continue
        ref = 'kk-fr:%s:%s#%d.%d' % (w, r['pos'], r['occ'], r['i'])
        ss = con.execute("SELECT id, sense_id FROM sense_src WHERE src='fr-edition' AND src_ref=?", (ref,)).fetchone()
        if not ss: continue
        own_src.append((new, ss[0]))
        if ss[1] is not None:
            sense_upd[ss[1]].append(new)
        else:
            own_unlinked.append((word, ref, new[:50]))
    for sid, vals in sense_upd.items():
        # 同一 sense 多行合并时取最长的那条（保留信息最多）
        new = max(vals, key=len)
        pub = clean_fr(new) or new
        sg = con.execute("SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='fr' AND kind='definition'", (sid,)).fetchone()
        if sg: own_gl.append((pub, sg[0]))
    # ---- 英文版 kk-en ----
    multi = collections.defaultdict(list); seen = collections.defaultdict(set)
    for r in map(json.loads, open('data/work/fr/multigloss_kk.jsonl', encoding='utf-8')):
        if r['form_of'] or r['alt_of']: continue
        w = r['word'].strip(); wl = w.lower()
        if wl not in words: continue
        gl = [(g or '').strip() for g in r['glosses'] if (g or '').strip()]
        if len(gl) <= 1: continue
        first = norm(gl[0])
        if first in seen[wl]: continue
        seen[wl].add(first); multi[wl].append((first, norm(join_glosses(gl))))
    kk_def, kk_gl, kk_src, miss = [], [], [], []
    ss_by_word = collections.defaultdict(list)
    for ssid, wid, sid, text in con.execute("SELECT id, word_id, sense_id, text FROM sense_src WHERE src='en-edition'"):
        ss_by_word[wid].append((ssid, sid, (text or '').strip()))
    for wl, items in multi.items():
        did = words.get(wl)
        if did is None: continue
        row = con.execute("SELECT definition FROM dict WHERE id=?", (did,)).fetchone()
        defi = row[0] if row else None
        if not defi: continue
        lines = defi.split('\n'); used = set()
        sidmap = {rank: sid for sid, rank in con.execute("SELECT id, rank FROM sense WHERE word_id=?", (did,))}
        ss_rows = list(ss_by_word.get(did, []))
        for first, joined in items:
            try: i = next(j for j, x in enumerate(lines) if x.strip() == first and j not in used)
            except StopIteration: miss.append((wl, first[:30])); continue
            used.add(i); lines[i] = joined
            kk_def.append((did, '\n'.join(lines)))
            sid = sidmap.get(i + 1)
            if sid is not None:
                sg = con.execute("SELECT rowid FROM sense_gloss WHERE sense_id=? AND lang='en' AND kind='equivalent' AND seq=0", (sid,)).fetchone()
                if sg: kk_gl.append((joined, sg[0]))
            hit = next((x for x in ss_rows if x[2] == first), None)
            if hit:
                ss_rows.remove(hit); kk_src.append((joined, hit[0]))
    dmap = {d: v for d, v in kk_def}; kk_def = list(dmap.items())
    print('own: src %d / gl %d / unlinked %d %s' % (len(own_src), len(own_gl), len(own_unlinked), own_unlinked[:5]))
    print('KK: words %d / def %d / gl %d / src %d / miss %d %s' % (len(multi), len(kk_def), len(kk_gl), len(kk_src), len(miss), miss[:5]))
    con.close()
    if not a.apply:
        print('(dry)'); return
    with dbtool.session('fr-fix-multiline-gloss', expect={'__rows__': 0}) as s:
        s.executemany("UPDATE sense_src SET text=? WHERE id=?", own_src)
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", own_gl)
        s.executemany("UPDATE dict SET definition=? WHERE id=?", [(v, k) for k, v in kk_def])
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", kk_gl)
        s.executemany("UPDATE sense_src SET text=? WHERE id=?", kk_src)
    print('applied')

if __name__ == '__main__':
    main()
