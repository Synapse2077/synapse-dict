#!/usr/bin/env python3
"""合并「同一义项被两套来源各建了一条」的重复 sense。2026-12-02。

═══ 病因 ═══
`split_case_homographs.py` 拆大小写同形词之后，大写词条下会出现两条**同一义项**：
  · 一条是 `sense_add` 补充层建的（无 `entry_id`，中文由模型补）；
  · 一条是从英文版小写词条拆过来的（有 `entry_id`，与 `entry.spelling` 权威一致）。
实测 **772 组**，`pos` 全同、英文 gloss 全同；中文 114 组完全相同、658 组详略不同。
页面于是把同一意思印两遍（`San`「圣（头衔）」×2、`A`「字母」×2）。

═══ 为什么不是「把义项移回小写词条」═══
2026-12-02 第一版这么做了 764 条，回归闸 C5/C10 当场红：
这些归属是 `sense_owner 裁决 > entry.spelling` 的**正确结果**（`fix_case_fold_residue`）。
移回去等于撤销既有裁决。⇒ 正确做法是**合并**：保留有 `entry_id` 的义项，
把补充条的中文/标签/关系/例句/证据并过去，再删补充条。

═══ 可逆 ═══
`dbtool.session(..., small=...)`：删除行存前像、插入行记 `MAX(rowid)`，
撤销文件可逐行还原。行数变化在 `expect` 里逐表声明。

用法（在仓库根）：
    python3 es/fixes/merge_duplicate_senses.py            # 干跑
    python3 es/fixes/merge_duplicate_senses.py --apply
"""
import sys as _sys, pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import collections
import sqlite3

import dbtool
import paths

TAG = "merge-duplicate-senses"


def find_pairs(con):
    """→ [(keep_sid, drop_sid)]；keep 有 entry_id，drop 是无 entry 的补充条。

    三类判据（任一成立）：
      ① 英文 gloss 集合相同（`sense_add` 与英文版同一条）；
      ② 西语 gloss 集合相同（西语版与英文版同一条，`A` 的「字母」就是这样）；
      ③ 中文标题（最短中文）相同，且无 entry 那条**没有英文**或英文相同。
         ⚠️ ③ 必须带后半个条件：实测 37 组「仅标题同」里 36 组无英文，
         `小房子` 一组两条英文分别是 `diminutive of casa` / `house` —— 不同义项，
         只按中文标题合并会合错。
    """
    by = collections.defaultdict(list)
    for sid, wid, pos, eid in con.execute("SELECT id, word_id, pos, entry_id FROM sense"):
        def gloss(lang):
            return tuple(sorted(r[0] for r in con.execute(
                "SELECT text FROM sense_gloss WHERE sense_id=? AND lang=?", (sid, lang))))
        by[(wid, pos)].append((sid, eid, gloss('zh'), gloss('en'), gloss('es')))
    pairs = []
    for _key, items in by.items():
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                a, b = items[i], items[j]
                if bool(a[1]) == bool(b[1]):
                    continue
                keep, drop = (a, b) if a[1] else (b, a)
                same_en = bool(keep[3]) and keep[3] == drop[3]
                same_es = bool(keep[4]) and keep[4] == drop[4]
                ta = min(keep[2], key=len) if keep[2] else None
                tb = min(drop[2], key=len) if drop[2] else None
                same_title = bool(ta and ta == tb)
                en_ok = (not drop[3]) or keep[3] == drop[3]
                if same_en or same_es or (same_title and en_ok):
                    pairs.append((keep[0], drop[0]))
    # 一对一；同一 drop/keep 出现多次说明判据碰到了多对多，宁可报错也**不猜**
    drops = collections.Counter(d for _, d in pairs)
    keeps = collections.Counter(k for k, _ in pairs)
    bad = [x for x, n in drops.items() if n > 1] + [x for x, n in keeps.items() if n > 1]
    if bad:
        raise SystemExit(f"🔴 多对多，拒绝执行：{bad[:10]}")
    return pairs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    con = sqlite3.connect(f"file:{paths.DB}?mode=ro", uri=True)
    pairs = find_pairs(con)

    # 逐表统计（expect 要精确到行）
    n_gloss_del = n_zh_ins = n_tag_move = n_tag_del = 0
    n_rel = n_ex = n_src = 0
    for keep, drop in pairs:
        n_gloss_del += con.execute("SELECT COUNT(*) FROM sense_gloss WHERE sense_id=?",
                                   (drop,)).fetchone()[0]
        n_tag_del += sum(
            1 for kind, val in con.execute(
                "SELECT kind, value FROM sense_tag WHERE sense_id=?", (drop,))
            if con.execute("SELECT 1 FROM sense_tag WHERE sense_id=? AND kind=? AND value=?",
                           (keep, kind, val)).fetchone())
        zh_keep = {r[0] for r in con.execute(
            "SELECT text FROM sense_gloss WHERE sense_id=? AND lang='zh'", (keep,))}
        for (txt,) in con.execute(
                "SELECT text FROM sense_gloss WHERE sense_id=? AND lang='zh'", (drop,)):
            if txt in zh_keep:
                continue
            n_zh_ins += 1
            zh_keep.add(txt)      # 与写库循环同一判据（drop 内部也去重）
        n_rel += con.execute("SELECT COUNT(*) FROM sense_relation WHERE sense_id=?", (drop,)).fetchone()[0]
        n_ex += con.execute("SELECT COUNT(*) FROM example WHERE sense_id=?", (drop,)).fetchone()[0]
        n_src += con.execute("SELECT COUNT(*) FROM sense_src WHERE sense_id=?", (drop,)).fetchone()[0]
    # tag 搬走数 = 总数 - 冲突删除数
    n_tag_total = sum(con.execute("SELECT COUNT(*) FROM sense_tag WHERE sense_id=?", (d,)).fetchone()[0]
                      for _, d in pairs)
    n_tag_move = n_tag_total - n_tag_del
    con.close()

    print("═══ 合并计划（干跑，不写库）═══")
    print(f"  组数                    {len(pairs):>6,}")
    print(f"  删除 sense              {len(pairs):>6,}")
    print(f"  删除 sense_gloss        {n_gloss_del:>6,}（另插入中文 {n_zh_ins:,}）")
    print(f"  sense_tag 搬走/删除     {n_tag_move:>6,} / {n_tag_del:,}")
    print(f"  搬关系 / 例句 / 证据     {n_rel:,} / {n_ex:,} / {n_src:,}")

    if not args.apply:
        print("\n未加 --apply，不写库。")
        return

    expect = {
        "#sense": -len(pairs),
        "#sense_gloss": -n_gloss_del + n_zh_ins,
        "#sense_tag": -n_tag_del,
        "__rows__": 0,
    }
    print("\n  expect:", expect)
    total = len(pairs) + n_gloss_del + n_tag_del + n_tag_move + n_rel + n_ex + n_src + n_zh_ins
    with dbtool.session(TAG, expect=expect, small=total + 500) as s:
        for keep, drop in pairs:
            # 1) 关系 / 例句 / 证据跟着义项走
            s.execute("UPDATE sense_relation SET sense_id=? WHERE sense_id=?", (keep, drop))
            s.execute("UPDATE example SET sense_id=? WHERE sense_id=?", (keep, drop))
            s.execute("UPDATE sense_src SET sense_id=? WHERE sense_id=?", (keep, drop))
            # 2) 标签：keep 已有的删掉重复，其余搬过去
            for kind, val in s.conn.execute(
                    "SELECT kind, value FROM sense_tag WHERE sense_id=?", (drop,)).fetchall():
                if s.conn.execute("SELECT 1 FROM sense_tag WHERE sense_id=? AND kind=? AND value=?",
                                  (keep, kind, val)).fetchone():
                    s.execute("DELETE FROM sense_tag WHERE sense_id=? AND kind=? AND value=?",
                              (drop, kind, val))
                else:
                    s.execute("UPDATE sense_tag SET sense_id=? WHERE sense_id=? AND kind=? AND value=?",
                              (keep, drop, kind, val))
            # 3) 中文：drop 里 keep 没有的补进去（seq 取同 kind 下一个空位）
            zh_keep = {r[0] for r in s.conn.execute(
                "SELECT text FROM sense_gloss WHERE sense_id=? AND lang='zh'", (keep,))}
            for lang, kind, _seq, text, src in s.conn.execute(
                    "SELECT lang, kind, seq, text, src FROM sense_gloss WHERE sense_id=? AND lang='zh'",
                    (drop,)).fetchall():
                if text in zh_keep:
                    continue
                seq = s.conn.execute(
                    "SELECT COALESCE(MAX(seq), -1) + 1 FROM sense_gloss "
                    "WHERE sense_id=? AND lang='zh' AND kind=?", (keep, kind)).fetchone()[0]
                s.execute("INSERT INTO sense_gloss (sense_id, lang, kind, seq, text, src) "
                          "VALUES (?,?,?,?,?,?)", (keep, lang, kind, seq, text, src))
                zh_keep.add(text)
            # 4) 删补充条（证据/关系/例句/标签已搬走）
            s.execute("DELETE FROM sense_gloss WHERE sense_id=?", (drop,))
            s.execute("DELETE FROM sense WHERE id=?", (drop,))

    print(f"\n✅ 已合并 {len(pairs):,} 组")


if __name__ == "__main__":
    main()
