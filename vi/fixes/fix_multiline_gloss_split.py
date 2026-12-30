#!/usr/bin/env python3
"""修复：源头同一条 sense 的多行 `glosses` 被拆成多条独立义项（2026-12-28）。

症状：`Trần Hưng Đạo` 的「越南的一个坊，属于：」与「平定省归仁市」被拆成两条义项；
源头它们属于同一条 sense 的 `glosses` 两行。`build_sense_layer.py` 已改为按源 sense
合并（`criteria.join_glosses`）；本脚本把已落库的旧行原地修好。

做法（全可逆）：
  · 对每个多行源 sense 组，选一条可见 sense 作 canonical；
  · 把该组所有行（含已隐藏行）的各语言 gloss 按 `join_glosses` 合并到 canonical；
  · 其余本组可见 sense 置 `hidden=1, hidden_why='multiline-gloss-joined', merged_into=canonical`；
  · 再由例句/关系收割器 `--sync` 过 `merged_sense_map()` 重挂到 canonical；zh_pub 重算出版正文。

用法：
    python3 -u vi/fixes/fix_multiline_gloss_split.py
    python3 -u vi/fixes/fix_multiline_gloss_split.py --apply
"""
import argparse
import collections
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import dbtool
import paths
from criteria import join_glosses, MULTILINE_GLOSS_WHY, INCOMPLETE_PARENT_WHY

LANGS = ("en", "vi", "zh")


def plan(con):
    # 同一源 sense 的 evidence 行 key = 去掉末尾 `:<gi>`（绝不能按冒号切词形！）
    rows = con.execute(
        "SELECT id, word_id, lang, text, src, src_ref, sense_id FROM sense_src "
        "WHERE src_ref LIKE 'sense:%' ORDER BY id").fetchall()
    groups = collections.defaultdict(list)
    for r in rows:
        try:
            base, si, gi = r[5].rsplit(":", 2)
            gi_i = int(gi)
        except Exception:
            continue
        groups[base + ":" + si].append((gi_i, r))
    multi = [(k, sorted(v, key=lambda x: (x[0], x[1][0])))
             for k, v in groups.items() if len({x[0] for x in v}) > 1]

    state = {i: (h, m) for i, h, m in con.execute(
        "SELECT id, hidden, merged_into FROM sense")}
    gloss = collections.defaultdict(lambda: collections.defaultdict(list))  # sid -> lang -> [(id,text,src,text_pub)]
    for sid, lang, text, src, tp, gid in con.execute(
            "SELECT sense_id, lang, text, src, text_pub, id FROM sense_gloss ORDER BY sense_id, id"):
        gloss[sid][lang].append((gid, text, src, tp))

    updates = []      # (gid, text, text_pub)
    inserts = []      # (canonical, lang, text, src, text_pub)
    hides = []        # (canonical, sid)
    skip = collections.Counter()
    stat = collections.Counter()
    samples = []

    for key, items in multi:
        # 该组所有 sense（按 gi 顺序、去重；跳过 sense_id=NULL 的指针/伪行）
        ordered = []
        seen_s = set()
        for gi, r in items:
            sid = r[6]
            if sid is None or sid in seen_s:
                continue
            seen_s.add(sid)
            ordered.append((gi, sid))
        if not ordered:
            skip["无 sense_id（指针/隐藏）"] += 1
            continue
        visible = [sid for _gi, sid in ordered
                   if state.get(sid) == (0, None)]
        if not visible:
            skip["组内无可见义项（已被其它判据隐藏）"] += 1
            continue
        canonical = visible[0]
        # 各语言文本，按 gi 顺序取
        by_lang = collections.defaultdict(list)
        for gi, sid in ordered:
            for lang in LANGS:
                for gid, text, src, tp in gloss.get(sid, {}).get(lang, []):
                    t = (text or "").strip()
                    if t:
                        by_lang[lang].append((gi, t, src))
                        break
        changed = False
        vals = []
        for lang in LANGS:
            vals = []
            seen_t = set()
            for gi, t, src in sorted(by_lang.get(lang, [])):
                if t in seen_t:
                    continue
                seen_t.add(t)
                vals.append(t)
            # 幂等：若某一条已经包含另一条（上次已合并的 canonical 包含旧子行）⇒ 只保留最长那条
            vals = [t for t in vals if not any(t != u and t in u for u in vals)]
            if not vals:
                continue
            joined = join_glosses(vals)
            cur = gloss.get(canonical, {}).get(lang, [])
            if cur:
                gid, old, src, _tp = cur[0]
                if old != joined:
                    updates.append((gid, joined, joined))
                    changed = True
                    stat["更新 %s 释义" % lang] += 1
            else:
                src = next((s for _g, _t, s in sorted(by_lang.get(lang, []))), "merged:multiline")
                inserts.append((canonical, lang, joined, src, joined))
                changed = True
                stat["补 %s 释义" % lang] += 1
        for _gi, sid in ordered:
            if sid == canonical:
                continue
            if state.get(sid) == (0, None):
                hides.append((canonical, sid))
                state[sid] = (1, canonical)
                changed = True
                stat["隐藏被拆出的义项"] += 1
        if changed:
            stat["涉及源 sense 组"] += 1
            if len(samples) < 12:
                w = con.execute("SELECT word FROM dict WHERE id=(SELECT word_id FROM sense WHERE id=?)",
                                (canonical,)).fetchone()[0]
                samples.append((w, key, canonical, [s for _g, s in ordered], vals))
    # 第二类同源残渣：源头把父级标题单独建成一条义项（`Một phường Việt Nam thuộc:`），
    # 而同词另有以它为前缀的完整义项；它独立展示只剩「……属于：」。隐藏（可逆）。
    parent_hides = []
    by_word = collections.defaultdict(list)
    for sid, wid_, lang, text in con.execute(
            "SELECT s.id, s.word_id, sg.lang, sg.text FROM sense s "
            "JOIN sense_gloss sg ON sg.sense_id=s.id "
            "WHERE s.hidden=0 AND s.merged_into IS NULL AND sg.lang='vi'"):
        by_word[wid_].append((sid, (text or "").strip()))
    for wid_, items in by_word.items():
        for sid, txt in items:
            if not (txt.endswith(":") or txt.endswith("：")):
                continue
            if any(sid2 != sid and t2.startswith(txt) and len(t2) > len(txt)
                   for sid2, t2 in items):
                parent_hides.append((sid, INCOMPLETE_PARENT_WHY))
                stat["隐藏父级标题残渣"] += 1
    return dict(updates=updates, inserts=inserts, hides=hides, parent_hides=parent_hides,
                stat=stat, skip=skip, samples=samples, multi=len(multi))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    p = plan(con)
    con.close()
    for k, v in p["stat"].most_common():
        print("   %-32s %6d" % (k, v))
    for k, v in p["skip"].most_common():
        print("   跳过·%-29s %6d" % (k, v))
    print("■ 多行源 sense 组 %d ／ 更新释义 %d 行 ／ 补释义 %d 行 ／ 隐藏义项 %d 条 ／ 父级标题残渣 %d 条"
          % (p["multi"], len(p["updates"]), len(p["inserts"]), len(p["hides"]), len(p["parent_hides"])))
    for w, key, can, sids, vals in p["samples"]:
        print("   %-14s %s  canonical #%s ← %s | zh=%s" % (w, key, can, sids, (vals or ["—"])[0][:30]))
    if not a.apply:
        print("\n(只报不写。加 --apply)")
        return
    with dbtool.session(
            "vi-fix-multiline-gloss-split",
            expect={"__rows__": 0, "#sense_gloss": len(p["inserts"])},
            invalidates=["义项层多行 gloss 合并：例句/关系层需 --sync 重挂；zh_pub 重算出版正文"]) as s:
        s.executemany("UPDATE sense_gloss SET text=?, text_pub=? WHERE id=?",
                      [(joined, joined, gid) for gid, joined, _tp in p["updates"]])
        s.executemany("INSERT INTO sense_gloss (sense_id, lang, text, src, text_pub) "
                      "VALUES (?,?,?,?,?)", p["inserts"])
        s.executemany("UPDATE sense SET hidden=1, hidden_why=?, merged_into=? WHERE id=?",
                      [(MULTILINE_GLOSS_WHY, can, sid) for can, sid in p["hides"]])
        s.executemany("UPDATE sense SET hidden=1, hidden_why=? WHERE id=?",
                      [(why, sid) for sid, why in p["parent_hides"]])


if __name__ == "__main__":
    main()
