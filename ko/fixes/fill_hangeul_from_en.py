#!/usr/bin/env python3
"""回填英文版未打 tag 的发音形谚文（`pronunciation.hangeul_phonetic`）。2026-12-23。

═══ 缺陷 ═══
页面看 `읽다` 的第二条读音 `[iɭt͈a̠]` 没有发音形谚文、也没有 🔊。回源头：
`kaikki.org-dictionary-Korean.jsonl`（英文版）的 `sounds` 里写的是

    [{"ipa": "[ik̚t͈a̠]"}, {"hangeul": "익따"}, {"other": "[익따]"},
     {"ipa": "[iɭt͈a̠]"}, {"hangeul": "일따"}, {"other": "[일따]"}]

`hangeul` 条目**不带 `tags:["phonetic"]`**（韩文版 / 中文版带）。`build_pronunciation.py`
第一版只认带 tag 的 ⇒ 英文版的发音形整批被当成 0 条，23,827 行该有发音形的读音一直 NULL。
（生成侧已改成按字段认：`build_pronunciation.hangeul_entries`。）

═══ 实测判据（全量扫描，2026-12-23）═══
  · 英文版含 hangeul 记录 40,031；ipa 与 hangeul 个数相等可按序配对 39,119 条（47,100 对）
  · 与库里已有发音形逐字比：**18,204 对一致、0 处不同**（配对判据的独立验证）
  · 长音符 `ː` 一致性：47,100 对全部一致、0 冲突
  · 同 (词形, IPA) 多个候选：0 组冲突
  · 库里可回填：**23,827 行**（`hangeul_phonetic IS NULL` 且 (word, ipa) 在英文版配对表里）
  · 配不上的跳过（`count_mismatch` 912 条记录不硬配）

═══ 判据来源 ═══
配对与字段判据 **import `build_pronunciation.hangeul_entries` / `norm_ipa`**，不在这里重写。
回归闸 `test_no_regression` 的 R37/R38 import 本脚本的 `gap()`。

跑（在仓库根）：
    python3 -u ko/fixes/fill_hangeul_from_en.py            # 干跑
    python3 -u ko/fixes/fill_hangeul_from_en.py --apply
"""
import sys as _sys
import pathlib as _pl

_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent / "pipeline"))

import argparse
import json
import sqlite3

import dbtool
import paths
from build_pronunciation import norm_ipa, op as dump_open, hangeul_entries

f = lambda n: format(n, ",")


def load_en_pairs():
    """英文版 dump → ({(词形, 裸 IPA): 发音形谚文}, 冲突键集合)。

    只取 ipa 个数与 hangeul 个数相等的记录、按顺序配对（与生成侧同一条判据；
    长音符信号见 `bad_length_marks`）。"""
    pairs = {}
    conflicts = set()
    with dump_open(paths.KK) as fh:
        for line in fh:
            if '"hangeul"' not in line:
                continue
            try:
                d = json.loads(line)
            except ValueError:
                continue
            w = d.get("word")
            if not w:
                continue
            ss = d.get("sounds") or []
            ipas = [s for s in ss if s.get("ipa")]
            hs = hangeul_entries(ss)
            if not hs or len(ipas) != len(hs):
                continue
            for a, b in zip(ipas, hs):
                ipa, _notation = norm_ipa(a["ipa"])
                if not ipa:
                    continue
                h = (b.get("hangeul") or "").strip()
                if not h:
                    continue
                k = (w, ipa)
                if k in pairs and pairs[k] != h:
                    conflicts.add(k)
                else:
                    pairs.setdefault(k, h)
    for k in conflicts:
        pairs.pop(k, None)
    return pairs, conflicts


def bad_length_marks(pairs):
    """长音符 `ː` 两边必须一致（生成侧写明的那条独立信号）。返回不一致的键。"""
    return [k for k, h in pairs.items() if ("ː" in k[1]) != ("ː" in h)]


def plan(con):
    """→ (upd [(hangeul, id)], agree, disagree, conflicts, pairs)。只读。"""
    pairs, conflicts = load_en_pairs()
    upd, disagree = [], []
    agree = 0
    for pid, w, ipa, h in con.execute(
            "SELECT p.id, d.word, p.ipa, p.hangeul_phonetic FROM pronunciation p"
            " JOIN dict d ON d.id = p.word_id"):
        cand = pairs.get((w, ipa))
        if not cand:
            continue
        if h and h.strip():
            if h == cand:
                agree += 1
            else:
                disagree.append((w, ipa, h, cand))
        else:
            upd.append((cand, pid))
    return upd, agree, disagree, conflicts, pairs


def gap(con):
    """回归闸用：库里还空缺、而英文版给得出的行数（含冲突/长音符不一致时返回非 0：那不是 0 缺口）。"""
    upd, agree, disagree, conflicts, pairs = plan(con)
    return len(upd) + len(disagree) + len(conflicts) + len(bad_length_marks(pairs))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    upd, agree, disagree, conflicts, pairs = plan(con)
    bad_len = bad_length_marks(pairs)
    null0 = con.execute(
        "SELECT COUNT(*) FROM pronunciation WHERE hangeul_phonetic IS NULL"
        " OR TRIM(hangeul_phonetic)=''").fetchone()[0]
    total0 = con.execute("SELECT COUNT(*) FROM pronunciation").fetchone()[0]
    print("■ 英文版配对表：%s 对（英文版 39,119 条可配对记录）" % f(len(pairs)))
    print("■ 与库里已有发音形逐字一致：%s 对；不一致：%s；同键多候选冲突：%s；长音符不一致：%s"
          % (f(agree), f(len(disagree)), f(len(conflicts)), f(len(bad_len))))
    if disagree or conflicts or bad_len:
        for x in disagree[:10]:
            print("   🔴 不一致：%s" % (x,))
        raise SystemExit("🔴 配对判据与现存数据/长音符信号不一致 —— 不写库")
    for cand, pid in upd[:8]:
        row = con.execute(
            "SELECT d.word, p.ipa FROM pronunciation p JOIN dict d ON d.id=p.word_id WHERE p.id=?",
            (pid,)).fetchone()
        print("   %s  %-14s → %s" % (row[0], row[1], cand))
    row = con.execute(
        "SELECT hangeul_phonetic FROM pronunciation p JOIN dict d ON d.id=p.word_id"
        " WHERE d.word='읽다' AND p.ipa='iɭt͈a̠'").fetchone()
    print("   示例 읽다 [iɭt͈a̠]：现在 = %r" % (row[0] if row else None,))
    print("■ 可回填：%s 行（当前 hangeul_phonetic 为空 %s 行 / 总 %s 行）"
          % (f(len(upd)), f(null0), f(total0)))
    con.close()
    if not a.apply:
        print("\n（干跑。确认后 --apply）")
        return
    if not upd:
        print("■ 没有要写的")
        return

    with dbtool.session("ko-fill-hangeul-from-en",
                        expect={"pronunciation.hangeul_phonetic": len(upd)},
                        small=len(upd) + 50) as s:
        s.executemany("UPDATE pronunciation SET hangeul_phonetic=? WHERE id=?", upd)

    print("\n═══ 写后回核（从库里重算）═══")
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    upd2, agree2, disagree2, conflicts2, pairs2 = plan(con)
    null1 = con.execute(
        "SELECT COUNT(*) FROM pronunciation WHERE hangeul_phonetic IS NULL"
        " OR TRIM(hangeul_phonetic)=''").fetchone()[0]
    total1 = con.execute("SELECT COUNT(*) FROM pronunciation").fetchone()[0]
    read = con.execute(
        "SELECT hangeul_phonetic FROM pronunciation p JOIN dict d ON d.id=p.word_id"
        " WHERE d.word='읽다' AND p.ipa='iɭt͈a̠'").fetchone()[0]
    checks = [
        ("总行数不变", total1, total0),
        ("还剩可回填", len(upd2), 0),
        ("hangeul_phonetic 已填", total1 - null1 - (total1 - null0), len(upd)),
        ("null 行数", null1, null0 - len(upd)),
        ("읽다 [iɭt͈a̠] = 일따", read, "일따"),
        ("新引入的不一致", len(disagree2) + len(conflicts2), 0),
    ]
    red = 0
    for name, got, want in checks:
        good = got == want
        red += not good
        print("   %s %-22s %s（期望 %s）" % ("✅" if good else "🔴", name, got, want))
    con.close()
    if red:
        raise SystemExit("🔴 回核红")


if __name__ == "__main__":
    main()
