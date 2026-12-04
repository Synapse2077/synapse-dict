#!/usr/bin/env python3
"""补齐代动词不定式缺失的变位类（`conjugation`）。2026-12-03。

═══ 缺口 ═══
`reflexive=1` 且词典形是代动词不定式（`-arse` / `-erse` / `-irse`）的有 7,579 个，
其中 **1,863 个 `conjugation` 为空** —— 页面只显示「代动词」，没有「第几变位」。

代动词不是独立变位类：它就是第一/二/三变位动词加 `-se`
（`llamarse` = `llamar` + se）。词尾是确定性的，不涉及歧义。

═══ 不补什么 ═══
`reflexive=1` 还标在**命令式变位形**（`dense`、`váyase`）和自反代词（`te`、`me`）上，
它们不是动词原形，没有「第几变位」可言 ⇒ 本脚本只处理三种不定式词尾。
另外要排除 `pos` 不含 `v` 的条目：`-izarse` / `-erse` 是**后缀**条目，
不是动词原形（第一版没排，误补了 2 行，已还原）。

用法（仓库根）：
    python3 es/fixes/fix_reflexive_conjugation.py            # 干跑
    python3 es/fixes/fix_reflexive_conjugation.py --apply    # 写库（dbtool 闸门）
"""
import sys as _sys, pathlib as _pl

_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import argparse
import collections
import sqlite3

import dbtool
import paths

TAG = "fix-reflexive-conjugation"


def suffix_conj(word: str) -> str | None:
    """代动词不定式词尾 → 变位类（1=-ar / 2=-er / 3=-ir）。"""
    for suf, conj in (("arse", "1"), ("erse", "2"), ("irse", "3")):
        if word.endswith(suf):
            return conj
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    conn = sqlite3.connect(f"file:{paths.DB}?mode=ro", uri=True)
    rows = conn.execute(
        """SELECT id, word FROM dict
           WHERE reflexive=1 AND COALESCE(conjugation,'')=''
             AND pos LIKE '%v%'
             AND (word LIKE '%arse' OR word LIKE '%erse' OR word LIKE '%irse')
           ORDER BY id"""
    ).fetchall()
    conn.close()

    todo: list[tuple[int, str, str]] = []
    unknown: list[str] = []
    for rid, word in rows:
        conj = suffix_conj(word)
        if conj:
            todo.append((rid, word, conj))
        else:
            unknown.append(word)

    print(f"待补 {len(todo):,} 条；无法按词尾判断 {len(unknown)} 条")
    print("按变位类：", dict(collections.Counter(c for _, _, c in todo)))
    if unknown:
        print("无法判断（前 20）：", unknown[:20])

    # 判据必须覆盖全部候选：漏掉一类就是静默少补。
    if len(todo) + len(unknown) != len(rows):
        raise SystemExit("🔴 候选分类不闭合")

    if not args.apply:
        print("\n未加 --apply，不写库。")
        return

    with dbtool.session(TAG, expect={"conjugation": len(todo)}, small=5_000) as s:
        for rid, _word, conj in todo:
            s.execute("UPDATE dict SET conjugation=? WHERE id=?", (conj, rid))

    print(f"\n✅ 已写 {len(todo):,} 行")


if __name__ == "__main__":
    main()
