#!/usr/bin/env python3
"""修复 es 英文版（en-edition）多行 glosses 只取第一行的截断（2026-12-28）。"""
import argparse, collections, json, re, sqlite3, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "pipeline"))
import dbtool, paths
from gloss_join import join_glosses
import build as B

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--apply", action="store_true"); a = ap.parse_args()
    # 扫 KK：只收集多行且 build.py 会当 definition 的 sense
    multi = collections.defaultdict(list)  # word -> [(first, joined)]
    seen = collections.defaultdict(set)
    nline = 0
    with open(paths.KK, encoding="utf-8") as f:
        for line in f:
            nline += 1
            if '"glosses": [' not in line: continue
            e = json.loads(line)
            if e.get("lang_code") != "es": continue
            w = (e.get("word") or "").strip()
            if not w: continue
            pos = e.get("pos", "")
            is_affix = pos in ("suffix", "prefix", "infix", "interfix")
            for s in e.get("senses", []):
                gl = [(g or "").strip() for g in (s.get("glosses") or []) if (g or "").strip()]
                if len(gl) <= 1: continue
                tags = s.get("tags", [])
                is_abbr = bool(set(tags) & B.ABBR_TAGS)
                base = (B.base_of(s) if (not is_affix and not is_abbr and B.is_infl_sense(s)) else None)
                if base: continue
                first = re.sub(r"\s+", " ", gl[0]).strip()
                if first in seen[w]: continue
                seen[w].add(first)
                multi[w].append((first, re.sub(r"\s+", " ", join_glosses(gl)).strip()))
    print("扫 %d 行；受影响词 %d；多行真义 %d" % (nline, len(multi), sum(len(v) for v in multi.values())))
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    upd_def, upd_gl, miss = [], [], []
    for w, items in multi.items():
        row = con.execute("SELECT id, definition FROM dict WHERE word=?", (w,)).fetchone()
        if not row:
            miss.append((w, "no dict")); continue
        did, defi = row
        if not defi: continue
        lines = defi.split("\n")
        used = set()
        for first, joined in items:
            try:
                i = next(j for j, x in enumerate(lines) if x.strip() == first and j not in used)
            except StopIteration:
                miss.append((w, first[:30])); continue
            used.add(i); lines[i] = joined
            upd_def.append((did, "\n".join(lines)))
            # 找对应 sense_src -> sense_gloss
            ref = "dict:%d#%d:en" % (did, i)
            ss = con.execute("SELECT sense_id, text FROM sense_src WHERE src_ref=?", (ref,)).fetchone()
            if ss and ss[0] is not None:
                sg = con.execute("SELECT rowid FROM sense_gloss WHERE sense_id=? AND lang='en' AND kind='equivalent' AND seq=0", (ss[0],)).fetchone()
                if sg:
                    upd_gl.append((joined, sg[0]))
    # 每个 (did) 只保留最后一条更新（同一词多行会覆盖前面）
    dmap = {d: defi for d, defi in upd_def}
    upd_def = list(dmap.items())
    print("待更新 dict.definition:", len(upd_def), " sense_gloss(en):", len(upd_gl), " miss:", len(miss), miss[:8])
    con.close()
    if not a.apply:
        print("(dry)"); return
    with dbtool.session("es-fix-kk-multiline-gloss",
                        expect={"__rows__": 0}) as s:
        s.executemany("UPDATE dict SET definition=? WHERE id=?", [(v, k) for k, v in upd_def])
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", upd_gl)

if __name__ == "__main__":
    main()
