#!/usr/bin/env python3
"""去掉 `頭に来る` 假名活用形里的词间空格（G176，2026-12-22）。零模型调用。

源头把 `あたま に くる` 按词加空格（15 个活用形）。词形不是句子：
去掉空格；`あたま に くる` 与已有 `あたまにくる`（alt_of → 頭に来る）合并。
判据 import `build_inflection_layer.normalize_form`（已含这条规则）。
"""
import sys as _sys
import pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import sqlite3

import dbtool
import paths
from pipeline.build import norm_ja
from pipeline.build_inflection_layer import normalize_form


def main():
    assert paths.DB.name == "synapse-dict-ja.sqlite"
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute("SELECT id, word, is_lemma FROM dict WHERE instr(word,' ')>0").fetchall()
    byword = {w: i for i, w, _l in con.execute("SELECT id, word, is_lemma FROM dict")}
    rename, merge = [], []
    for i, w, lem in rows:
        nw = normalize_form(w)
        if nw == w:
            continue
        if nw in byword:
            assert byword[nw] != i
            merge.append((i, byword[nw], w, nw))
        else:
            rename.append((i, w, nw))
    assert len(rename) + len(merge) == 16, "🔴 查到 %d 条（期望 16）" % (len(rename) + len(merge))
    assert all(w.startswith("あたま ") for _i, w, _n in rename)
    rel_drop, rel_repoint = [], []
    for i, j, w, nw in merge:
        # 除 inflection / sense_relation 外不许有别的引用
        for t in ("entry", "sense", "sense_src", "pronunciation", "phrase",
                  "kanji_reading", "etymology", "search_prefix"):
            assert con.execute("SELECT COUNT(*) FROM %s WHERE word_id=?" % t, (i,)).fetchone()[0] == 0
        # 关系行：目标已有同一 (kind,target,hidden) 就删源行（重复的 alt_of 指针），否则改挂
        for rid, kind, target, hidden in con.execute(
                "SELECT id,kind,target,hidden FROM sense_relation WHERE word_id=?",
                (i,)).fetchall():
            dup = con.execute(
                "SELECT 1 FROM sense_relation WHERE word_id=? AND kind=? AND target=?"
                " AND COALESCE(hidden,0)=COALESCE(?,0)",
                (j, kind, target, hidden)).fetchone()
            if dup:
                rel_drop.append(rid)
            else:
                rel_repoint.append((j, rid))
    con.close()
    print("   去空格 16 条：改名 %d ／合并到已有词形 %d %s ｜关系行删重复 %d 改挂 %d"
          % (len(rename), len(merge), [(w, n) for _i, _j, w, n in merge],
             len(rel_drop), len(rel_repoint)))
    if not a.apply:
        print("(干跑。确认后 --apply)")
        return
    exp = {"__rows__": -len(merge)}
    if rel_drop:
        exp["#sense_relation"] = -len(rel_drop)
        exp["sense_relation.target"] = -len(rel_drop)
    with dbtool.session("ja-kana-space-forms", expect=exp, small=100) as s:
        s.executemany("UPDATE inflection SET word_id=? WHERE word_id=?",
                      [(j, i) for i, j, _w, _n in merge])
        s.executemany("UPDATE sense_relation SET word_id=? WHERE id=?", rel_repoint)
        s.executemany("DELETE FROM sense_relation WHERE id=?", [(r,) for r in rel_drop])
        s.executemany("DELETE FROM dict WHERE id=?",
                      [(i,) for i, _j, _w, _n in merge])
        s.executemany("UPDATE dict SET word=?, word_norm=? WHERE id=?",
                      [(nw, norm_ja(nw), i) for i, _w, nw in rename])
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql, args=(): con.execute(sql, args).fetchone()[0]
    ok = (q("SELECT COUNT(*) FROM dict WHERE word LIKE 'あたま %'") == 0
          and q("SELECT COUNT(*) FROM dict WHERE word='あたまにくる'") == 1
          and q("SELECT COUNT(*) FROM dict WHERE word='あたまにき'") == 1
          and q("SELECT COUNT(*) FROM inflection i LEFT JOIN dict d ON d.id=i.word_id"
                " WHERE d.id IS NULL") == 0)
    con.close()
    print("   %s 回核" % ("✅" if ok else "🔴"))
    assert ok


if __name__ == "__main__":
    main()
