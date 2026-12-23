#!/usr/bin/env python3
"""补全/校正英文版词条的假名读音（G176，2026-12-22）。零模型调用。

═══ 两类错 ═══
① `ruby` 兜底把整词读音写成了「只拼汉字读音」：`気にする` → `き`（丢 `にする`）、
   `愛してる` → `あい`、`頭に来る` → `あたまく`。全库 `kana_src='ruby'` 8,494 条，
   其中 **4,267** 条被截短（4,266 条改走 head_templates 更好，1 条走修好的 ruby）。
② `head_templates` 读音参数里的边界符（`.`/空格/`-`/`^`/`・`/标点）让旧判据把
   **首读音**跳过：`体育` 取了 `たいく`（第二读音）而非 `たいいく`、`C++` 取了
   `シープラ` 而非 `シープラスプラス`（45 条）；另有 64 条带中黑点/标点的词
   旧判据完全没取到读音（`kana IS NULL`）。

生成侧 `build_entry_layer.reading_of` / `kana_from_ruby` 已改；这里补已落库的行。
判据只 import 生成侧那一份。

跑（在仓库根）：
    python3 -u ja/fixes/fix_kana_readings.py
    python3 -u ja/fixes/fix_kana_readings.py --apply
"""
import sys as _sys
import pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent / "pipeline"))

import argparse
import collections
import sqlite3

import dbtool
import paths
from pipeline.build_entry_layer import iter_kk, reading_of


def _assert_ja():
    assert paths.DB.name == "synapse-dict-ja.sqlite", "🔴 paths 不是 ja 的"
    assert not hasattr(dbtool, "has_han"), "🔴 dbtool 不是 ja 的"


def plan():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute(
        "SELECT e.id, e.src_ref, e.kana, e.kana_src FROM entry e"
        " WHERE e.src='en-edition'").fetchall()
    cur = {ref: (eid, kana, ksrc) for eid, ref, kana, ksrc in rows}
    changes, fill = [], 0
    for o, w, praw, etym, seq, ref in iter_kk():
        if ref not in cur:
            continue
        eid, kana, ksrc = cur[ref]
        new, nksrc = reading_of(o)
        if new is None:
            continue                      # 原来源也没有读音（如汉字 character）
        new = new.replace("%", "")
        if new == (kana or "") and nksrc == ksrc:
            continue
        if ksrc in ("ja-edition", "zh-gloss-head"):
            # 这两类是由别的版补进来的；当前源判不出新值（安全起见不覆盖）
            continue
        changes.append((eid, ref, kana or "", ksrc, new, nksrc))
        if kana is None:
            fill += 1
    con.close()
    return changes, fill


def main():
    _assert_ja()
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    changes, fill = plan()
    by = collections.Counter((x[3], x[5], x[2] == x[4]) for x in changes)
    print("   要改读音/来源 %s 条（其中原先空读音补上 %d 条）" % (format(len(changes), ","), fill))
    print("   分类（旧src,新src,读音不变）：%s" % dict(by))
    for eid, ref, old, ksrc, new, nksrc in changes[:10]:
        print("      %s %r (%s→%s) → %r" % (ref, old, ksrc, nksrc, new))
    if not changes:
        print("   ✅ 无需修")
        return
    if not a.apply:
        print("\n(干跑。确认后 --apply)")
        return

    with dbtool.session("ja-kana-readings",
                        expect={"entry.kana": fill, "entry.kana_src": fill},
                        small=10000) as s:
        s.executemany("UPDATE entry SET kana=?, kana_src=? WHERE id=?",
                      [(new, nksrc, eid) for eid, _r, _o, _ks, new, nksrc in changes])

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql, args=(): con.execute(sql, args).fetchone()[0]
    bad = 0
    for eid, _r, _o, _ks, new, nksrc in changes:
        got = con.execute("SELECT kana, kana_src FROM entry WHERE id=?", (eid,)).fetchone()
        bad += (got != (new, nksrc))

    def kana_of(w):
        return q("SELECT e.kana FROM entry e JOIN dict d ON d.id=e.word_id"
                 " WHERE d.word=? AND e.src='en-edition' LIMIT 1", (w,))
    checks = [
        ("改过的行读回全部等于新值", bad == 0),
        ("気にする = きにする", kana_of("気にする") == "きにする"),
        ("愛してる = あいしてる", kana_of("愛してる") == "あいしてる"),
        ("頭に来る = あたまにくる", kana_of("頭に来る") == "あたまにくる"),
        ("体育 = たいいく", kana_of("体育") == "たいいく"),
        ("C++ = シープラスプラス", kana_of("C++") == "シープラスプラス"),
    ]
    con.close()
    for name, ok in checks:
        print("   %s %s" % ("✅" if ok else "🔴", name))
    assert all(ok for _, ok in checks), "🔴 回核不过"


if __name__ == "__main__":
    main()
