#!/usr/bin/env python3
"""修复「义项归属拆分后，关系与 sense_src 没跟着走」的三类错位。2026-12-02。

═══ 病因 ═══
`es/pipeline/split_case_homographs.py`（2026-08-07）只改 `sense.word_id`，
把头文件里那句「`sense_src` / `sense_relation` 全部通过 `sense_id` 挂靠，不受影响」
当成了事实。但：

  · `sense_relation` 虽然按 `sense_id` 挂义项，服务层却是**按 `word_id` 取关系**
    ⇒ 义项划到另一个词条后，关系留在了原词条，`sense_id` 指向的义项已不属于它。
    实测 **1,008 行 / 196 个词条**，`San` 的 669 条派生词全在这里面（页面 0 条）。
  · `sense_src` 自己也有 `word_id` 列，拆分时没同步 —— **873 行 / 690 个词条**
    `sense_src.word_id != sense.word_id`。

═══ 三类修复（全部是定点 UPDATE，可逆）═══
A. 跨词条关系按 `src_ref` 的源 gloss 重指回**同一个 word_id 下的义项**。
   判据与 `build_relation_layer.collect()` 相同：`sense_src.lang='en'` 且
   gloss 前缀匹配。候选去重后**恰好 1 个**才改；多候选/找不到的原样保留并打印。
B. `sense_src.word_id` 同步成 `sense.word_id`（以展示层权威的 sense 归属为准）。
C. 同词条下**内容重复**的义项：一条来自 `sense_add`、另一条 `sense_src` 明确属于
   另一个词条（`dict:845#3:en` 这种），且该义项上没有任何关系/例句挂载
   ⇒ 归回 `sense_src.word_id`。`San` 的两条「圣（头衔）」就是这一种。

🔴 **不能重跑 `build_relation_layer.py`**：它 DROP 整表，而表里有 1,148 行
`hidden=1` 的定点隐藏修复会一起丢（`[[replay-scripts-undo-fixes]]`）。

用法（在仓库根）：
    python3 es/fixes/repair_cross_word_senses.py            # 干跑
    python3 es/fixes/repair_cross_word_senses.py --apply    # 写库（small 撤销模式）
"""
import sys as _sys, pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import collections
import re
import sqlite3

import dbtool
import paths

TAG = "repair-cross-word-senses"
# C（把重复义项移回小写词条）默认**关闭**：2026-12-02 实测回归闸 C5/C10，
# 这 764 条的归属是 `sense_owner 裁决 > entry.spelling` 的正确结果，移回是错的。
# 重复义项另案做「合并同义项」，见 BACKLOG。
WITH_MOVE = False


def _src_index(ref):
    """`dict:4#0:en` → 0（英文版原词条里的义项序号）。没有序号返回 None。"""
    m = re.search(r"#(\d+):", ref or "")
    return int(m.group(1)) if m else None


def _rank_for(conn, word_id, my_idx):
    """归回时插到哪一号：按源词条 `src_ref` 的原始序号排序，找不到就追加末尾。

    🔴 不能直接沿用原来的 `rank`：`sense` 有 `UNIQUE(word_id, rank)`，
    源词条那个号已经有人了（第一次写库就是撞在这里）。
    """
    rows = conn.execute("""
        SELECT s.rank, sr.src_ref FROM sense s
        LEFT JOIN sense_src sr ON sr.sense_id = s.id AND sr.lang = 'en'
        WHERE s.word_id = ? ORDER BY s.rank
    """, (word_id,)).fetchall()
    if my_idx is not None:
        for rank, ref in rows:
            i = _src_index(ref)
            if i is not None and i > my_idx:
                return rank
    return (max([r[0] for r in rows], default=0) + 1)


def gloss_of(ref):
    return ref.split("#sense:", 1)[1] if ref and "#sense:" in ref else None


def plan(con):
    # ── C 先行：找出「同词条内 gloss 相同 + 源头属于另一词条 + 无挂载」的义项 ──
    # 先找 sense_src.word_id 与 sense.word_id 不一致、且该 sense 上无关系/例句的行。
    cand = con.execute("""
        SELECT s.id, s.word_id, sr.word_id AS src_word_id, d2.word AS src_word,
               (SELECT COUNT(*) FROM sense_relation r WHERE r.sense_id = s.id) AS nrel,
               (SELECT COUNT(*) FROM example e WHERE e.sense_id = s.id) AS nex
        FROM sense s
        JOIN sense_src sr ON sr.sense_id = s.id AND sr.lang = 'en'
        JOIN dict d2 ON d2.id = sr.word_id
        WHERE sr.word_id <> s.word_id
    """).fetchall()

    move = []          # (sense_id, to_word_id, 说明)
    seen_sense = set()
    for sid, wid, swid, sword, nrel, nex in cand:
        if sid in seen_sense or nrel or nex:
            continue
        # 同词条下是否有一模一样的 en gloss（由另一条来源提供）
        glosses = {r[0] for r in con.execute(
            "SELECT text FROM sense_gloss WHERE sense_id = ? AND lang = 'en'", (sid,))}
        if not glosses:
            continue
        dup = con.execute("""
            SELECT s2.id, sr2.src_ref FROM sense s2
            JOIN sense_gloss g ON g.sense_id = s2.id
            LEFT JOIN sense_src sr2 ON sr2.sense_id = s2.id AND sr2.lang = 'en'
            WHERE s2.word_id = ? AND s2.id <> ? AND g.lang = 'en'
              AND g.text IN (%s) LIMIT 1
        """ % ",".join("?" * len(glosses)), (wid, sid, *glosses)).fetchone()
        if not dup:
            continue
        # 🔴 判据必须窄：**只有 `sense_add` 补充出来的那条才算重复副本**。
        #    第一版只问「同 gloss 重复」⇒ 命中 764 行，绝大多数是**正确的**
        #    大小写拆分（大写 `A`/`F` 的字母义、`Fiscal` 姓氏义只是与源词条同形），
        #    照做会把拆对的义项又拉回小写词条（「少数派可能是对的那个」的反面）。
        dup_sid, dup_ref = dup
        if not (dup_ref or "").startswith("sense_add:"):
            continue
        # 源词条下是否**已经没有**这条 gloss —— 有的话说明拆分双方各留一份，归回是制造重复。
        exists_in_src = any(con.execute("""
            SELECT 1 FROM sense_src sr JOIN sense s ON s.id = sr.sense_id
            WHERE sr.word_id = ? AND s.word_id = ? AND sr.lang = 'en' AND sr.text = ? LIMIT 1
        """, (swid, swid, g)).fetchone() for g in glosses)
        if exists_in_src:
            continue
        seen_sense.add(sid)
        move.append((sid, swid, f"{sword} 的义项被拆到了另一个词条（同 gloss 重复）"))

    # ── A：跨词条关系重指 ──
    rows = con.execute("""
        SELECT r.id, r.word_id, r.sense_id, r.src_ref, d.word
        FROM sense_relation r
        JOIN sense s ON s.id = r.sense_id
        JOIN dict d ON d.id = r.word_id
        WHERE r.sense_id IS NOT NULL AND s.word_id <> r.word_id
    """).fetchall()
    rel, amb, none = [], [], []
    zh_ok = 0
    for rid, wid, sid, ref, w in rows:
        g = gloss_of(ref)
        if not g:
            none.append((rid, w, None)); continue
        cands = {x[0] for x in con.execute("""
            SELECT sr.sense_id FROM sense_src sr JOIN sense s ON s.id = sr.sense_id
            WHERE sr.word_id = ? AND s.word_id = ? AND sr.lang = 'en'
              AND substr(sr.text, 1, length(?)) = ?
        """, (wid, wid, g, g))}
        if len(cands) == 1:
            new_sid = cands.pop()
            rel.append((rid, wid, sid, new_sid, w))
            if con.execute("SELECT 1 FROM sense_gloss WHERE sense_id=? AND lang='zh' LIMIT 1",
                           (new_sid,)).fetchone():
                zh_ok += 1
        elif len(cands) > 1:
            amb.append((rid, w, g, sorted(cands)))
        else:
            none.append((rid, w, g))

    # ── B：sense_src.word_id 同步 ──
    # 以 `sense.word_id` 为权威（C10 判据：sense_owner 裁决 > entry.spelling，
    # 而 sense.word_id 已经是裁决后的结果）。C 若执行，先改 sense 再跟着同步；
    # 默认不执行 C（重复义项另案合并，不能移归属 —— 回归闸 C10 会当场红）。
    moved = {sid: swid for sid, swid, _ in move} if WITH_MOVE else {}
    srcsync = []
    for sr_id, sr_wid, s_id, s_wid in con.execute("""
        SELECT sr.id, sr.word_id, s.id, s.word_id
        FROM sense_src sr JOIN sense s ON s.id = sr.sense_id
    """):
        target = moved.get(s_id, s_wid)
        if sr_wid != target:
            srcsync.append((sr_id, sr_wid, target))

    return move, rel, amb, none, srcsync, zh_ok


def main():
    global WITH_MOVE
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--with-move", action="store_true",
                    help="同时执行 C（移回重复义项）。⚠️ 会触发回归闸 C5/C10，默认关闭")
    args = ap.parse_args()
    WITH_MOVE = args.with_move

    con = sqlite3.connect(f"file:{paths.DB}?mode=ro", uri=True)
    move, rel, amb, none, srcsync, zh_ok = plan(con)
    con.close()

    print("═══ 修复计划（干跑，不写库）═══")
    print(f"  A 跨词条关系重指         {len(rel):>6,} 行"
          f"（目标义项有中文 {zh_ok:,} / {len(rel):,}）")
    print(f"  B sense_src.word_id 同步 {len(srcsync):>6,} 行")
    print(f"  C 重复义项归回           {len(move):>6,} 行")
    print(f"  A 多候选（保留原状）     {len(amb):>6} 行")
    print(f"  A 找不到（保留原状）     {len(none):>6} 行")
    for sid, to, why in move:
        print(f"    C sense {sid} → word {to}：{why}")
    for rid, w, g, ids in amb[:10]:
        print(f"    A 多候选 rel {rid} {w} gloss={g!r} → {ids}")
    for rid, w, g in none[:10]:
        print(f"    A 找不到 rel {rid} {w} gloss={g!r}")

    if not args.apply:
        print("\n未加 --apply，不写库。")
        return

    total = len(rel) + len(srcsync) + (len(move) if WITH_MOVE else 0)
    if not WITH_MOVE:
        print("\n⚠️ C 未执行（764 组重复义项的归属受 sense_owner/entry.spelling 裁决保护）。")
        move = []
    # 🔴 交叉检查：A 的重指目标不能恰好是 C 要移走的义项 —— 否则先挂关系、
    #    再把义项移走，关系又变成跨词条（这正是本脚本要消灭的形状）。
    move_sids = {sid for sid, _to, _why in move}
    clash = [(rid, new) for rid, _w, _o, new, _ww in rel if new in move_sids]
    if clash:
        raise SystemExit(f"🔴 A/C 冲突 {len(clash)} 条（关系目标在 C 的移走名单里）：{clash[:5]}")
    # C 还要给归回的义项让出 rank：每条最多顺延该词条尾部的义项。
    # 上限给足（764 条 × 平均十几条尾项）；dbtool 的超限会拒绝并回滚。
    with dbtool.session(TAG, expect={}, small=20_000) as s:
        # C：义项归属。先算插入号、从高到低顺延，避免 UNIQUE(word_id, rank)。
        for sid, to, _why in move:
            ref = s.conn.execute(
                "SELECT src_ref FROM sense_src WHERE sense_id=? AND lang='en' LIMIT 1", (sid,)
            ).fetchone()
            newrank = _rank_for(s.conn, to, _src_index(ref[0] if ref else None))
            tail = s.conn.execute(
                "SELECT id FROM sense WHERE word_id=? AND rank>=? ORDER BY rank DESC",
                (to, newrank)).fetchall()
            for (rid,) in tail:
                s.execute("UPDATE sense SET rank=rank+1 WHERE id=?", (rid,))
            s.execute("UPDATE sense SET word_id=?, rank=? WHERE id=?", (to, newrank, sid))
        # A：关系重指
        for rid, _wid, _old, new_sid, _w in rel:
            s.execute("UPDATE sense_relation SET sense_id=? WHERE id=?", (new_sid, rid))
        # B：sense_src 同步
        for sr_id, _old, target in srcsync:
            s.execute("UPDATE sense_src SET word_id=? WHERE id=?", (target, sr_id))

    print(f"\n✅ 已写：A {len(rel):,} / B {len(srcsync):,} / C {len(move):,}，共 {total:,} 行")


if __name__ == "__main__":
    main()
