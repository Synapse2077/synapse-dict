#!/usr/bin/env python3
"""修复 es 西语自版 `sense_es` 多行 glosses 被拆成多条义项（2026-12-28）。"""
import argparse, collections, gzip, json, sqlite3, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "pipeline"))
import dbtool, paths
from gloss_join import join_glosses

def plan(con):
    # 源：eswiktionary 多行 sense
    multi = []
    with gzip.open(paths.EDITION, "rt", encoding="utf-8") as f:
        for line in f:
            if '"es"' not in line: continue
            o = json.loads(line)
            if o.get("lang_code") != "es": continue
            for si, s in enumerate(o.get("senses") or []):
                gl = [(g or "").strip() for g in (s.get("glosses") or []) if (g or "").strip()]
                if len(gl) > 1: multi.append((o.get("word"), si, gl))
    rows = con.execute("SELECT id, word, idx, gloss, zh, en_i, zh_src FROM sense_es").fetchall()
    byword = collections.defaultdict(list)
    for r in rows: byword[r[1]].append(r)
    for v in byword.values(): v.sort(key=lambda r: r[2])
    ssmap = {ref: sid for ref, sid in con.execute(
        "SELECT src_ref, sense_id FROM sense_src WHERE src_ref LIKE 'sense_es:%'")}
    groups = []
    for w, si, gl in multi:
        rs = byword.get(w, []); used = set(); matched = []
        for g in gl:
            for r in rs:
                if r[0] in used: continue
                if (r[3] or "").strip() == g:
                    used.add(r[0]); matched.append(r); break
        if len(matched) >= 2: groups.append((w, si, matched))
    return groups, ssmap

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--apply", action="store_true"); a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    groups, ssmap = plan(con)
    gl_by = collections.defaultdict(list)
    for row in con.execute("SELECT rowid, sense_id, lang, kind, seq, text, src FROM sense_gloss"):
        gl_by[row[1]].append(row)
    upd_es_rows, del_es_rows, upd_gl, ins_gl, del_gl, del_senses, del_src = [], [], [], [], [], [], []
    print("groups", len(groups))
    for w, si, m in groups:
        ids = [r[0] for r in m]
        target = ssmap.get("sense_es:%d" % ids[0])
        if target is None:
            print("SKIP no target", w, ids); continue
        g_es = join_glosses([r[3] for r in m])
        g_zh = join_glosses([r[4] for r in m if (r[4] or "").strip()])
        upd_es_rows.append((g_es, g_zh or None, m[0][0]))
        for r in m[1:]:
            del_es_rows.append(r[0])
            extra = ssmap.get("sense_es:%d" % r[0])
            old_es = (r[3] or "").strip(); old_zh = (r[4] or "").strip()
            if extra is not None:
                for g in list(gl_by.get(extra, [])):
                    rowid, sid, lang, kind, seq, text, src = g
                    if (lang == "es" and kind == "definition" and (text or "").strip() == old_es) or \
                       (lang == "zh" and kind == "definition" and old_zh and (text or "").strip() == old_zh):
                        del_gl.append(rowid)
                del_src.append("sense_es:%d" % r[0])
        # target 的 es/zh definition 行更新为合并文本
        tgs = gl_by.get(target, [])
        first = m[0]
        for rowid, sid, lang, kind, seq, text, src in tgs:
            if lang == "es" and kind == "definition" and (text or "").strip() == (first[3] or "").strip():
                upd_gl.append((g_es, rowid))
            if lang == "zh" and kind == "definition" and (text or "").strip() == (first[4] or "").strip():
                if g_zh: upd_gl.append((g_zh, rowid))
        if g_zh and not any(x[2] == "zh" and x[3] == "definition" and (x[5] or "").strip() == (first[4] or "").strip() for x in tgs):
            ins_gl.append((target, "zh", "definition", 0, g_zh, first[6] or "es-edition"))
        # 检查 extra 是否为空壳（删其 es/zh definition 后无 gloss）
        for r in m[1:]:
            extra = ssmap.get("sense_es:%d" % r[0])
            if extra is None or extra == target: continue
            old_es = (r[3] or "").strip(); old_zh = (r[4] or "").strip()
            rem = [g for g in gl_by.get(extra, [])
                   if not ((g[2] == "es" and g[3] == "definition" and (g[5] or "").strip() == old_es)
                           or (g[2] == "zh" and g[3] == "definition" and old_zh and (g[5] or "").strip() == old_zh))
                   and g[0] not in del_gl]
            if not rem:
                del_senses.append(extra)
        print("  %-16s target #%s rows %s -> joined es=%d zh=%d" % (w, target, ids, len(g_es), len(g_zh)))
    # 去掉会被删除 sense 的 sense_src / 检查引用
    print("updates es_rows", len(upd_es_rows), "del sense_es", len(del_es_rows), "upd gloss", len(upd_gl), "ins gloss", len(ins_gl), "del gloss", len(del_gl), "del sense", len(del_senses), "del src", len(del_src))
    print("del sense ids", del_senses[:10])
    con.close()
    if not a.apply:
        print("(dry)"); return
    with dbtool.session(
            "es-fix-multiline-gloss-split",
            expect={"__rows__": 0,
                    "#sense_es": -len(del_es_rows),
                    "#sense": -len(del_senses),
                    "#sense_gloss": -len(del_gl),
                    "#sense_src": -len(del_src),
                    "#sense_tag": 0}) as s:
        s.executemany("UPDATE sense_es SET gloss=?, zh=? WHERE id=?", upd_es_rows)
        s.executemany("DELETE FROM sense_es WHERE id=?", [(x,) for x in del_es_rows])
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", upd_gl)
        s.executemany("INSERT INTO sense_gloss (sense_id,lang,kind,seq,text,src) VALUES (?,?,?,?,?,?)", ins_gl)
        s.executemany("DELETE FROM sense_gloss WHERE rowid=?", [(x,) for x in del_gl])
        s.executemany("DELETE FROM sense_src WHERE src_ref=?", [(x,) for x in del_src])
        s.executemany("DELETE FROM sense_tag WHERE sense_id=?", [(x,) for x in del_senses])
        s.executemany("DELETE FROM sense WHERE id=?", [(x,) for x in del_senses])

if __name__ == "__main__":
    main()
