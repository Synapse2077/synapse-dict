#!/usr/bin/env python3
"""`来る` / `頭に来る` 的坏活用形（G176，2026-12-22）。零模型调用。

英文版 `ja-conj-ex` 表把词干 `来` 当普通一段动词，每格多插了一个假名：

    来きて  来こない  来くるな  来くれば
    （应为 来て / 来ない / 来るな / 来れば）

两个原形共 **115** 个坏词形（`来る` 65 个、`頭に来る` 50 个；另有 4 个本来就对：
`来なければ` / `来なかったら` / `頭に来なければ` / `頭に来なかったら`）。
同页源头扁平路径已有正确形；`en-edition:ptr:`（指针正文）也有不少。
⇒ 按 `build_inflection_layer.normalize_form` 唯一判据规范化：
   - 目标词形已存在 ⇒ 把活用行改挂已有词形、删掉坏 dict 行；
   - 目标词形不存在 ⇒ 改名 `dict.word` / `word_norm`。
生成侧 `normalize_form` 同步加这条规则，下次重跑不会长回来。

跑（在仓库根）：
    python3 -u ja/fixes/fix_kuru_forms.py
    python3 -u ja/fixes/fix_kuru_forms.py --apply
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


def _assert_ja():
    assert paths.DB.name == "synapse-dict-ja.sqlite", "🔴 paths 不是 ja 的"
    assert not hasattr(dbtool, "has_han"), "🔴 dbtool 不是 ja 的"


def plan():
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute("SELECT id, word, is_lemma FROM dict ORDER BY id").fetchall()
    byword = {w: i for i, w, _l in rows}
    rename, merge = [], []
    seen = {}
    for i, w, lem in rows:
        nw = normalize_form(w)
        if nw == w:
            continue
        assert not lem, "🔴 坏活用形居然是词元：%r" % w
        assert nw not in seen, "🔴 两条改到同一个词形：%r" % nw
        seen[nw] = w
        if nw in byword and byword[nw] != i:
            merge.append((i, byword[nw], w, nw))
        else:
            rename.append((i, w, nw))
    # 引用只许是 inflection
    for i, w in [(i, w) for i, w, _nw in rename] + [(i, w) for i, _j, w, _nw in merge]:
        for t in ("entry", "sense", "sense_src", "sense_relation", "pronunciation",
                  "phrase", "kanji_reading", "etymology", "search_prefix"):
            n = con.execute("SELECT COUNT(*) FROM %s WHERE word_id=?" % t, (i,)).fetchone()[0]
            assert n == 0, "🔴 %r 还被 %s 引用 %d 行" % (w, t, n)
    # 每个坏词形须来自 来る / 頭に来る 的 ja-conj-ex
    ids = tuple(i for i, _w, _n in rename + [(i, w, nw) for i, _j, w, nw in merge])
    ph = ",".join("?" * len(ids))
    bases = {r[0] for r in con.execute(
        "SELECT DISTINCT base FROM inflection WHERE word_id IN (%s)" % ph, ids)}
    assert bases <= {"来る", "頭に来る"}, "🔴 坏形原形不止 来る/頭に来る：%s" % sorted(bases)
    infl_n = con.execute("SELECT COUNT(*) FROM inflection WHERE word_id IN (%s)" % ph,
                         ids).fetchone()[0]
    con.close()
    return rename, merge, infl_n


def main():
    _assert_ja()
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    rename, merge, infl_n = plan()
    print("   要规范化 %d 个坏形：改名 %d ／合并到已有正确形 %d ／牵连活用行 %d"
          % (len(rename) + len(merge), len(rename), len(merge), infl_n))
    if not rename and not merge:
        print("   ✅ 已经干净")
        return
    shown = [(str(i), w, nw) for i, w, nw in rename[:5]]
    shown += [("%d→%d" % (i, j), w, nw) for i, j, w, nw in merge[:5]]
    dbtool.sample_check(shown, 10, ("dict.id", "坏形", "改后"))
    if not a.apply:
        print("\n(干跑。确认后 --apply)")
        return
    with dbtool.session("ja-kuru-forms", expect={"__rows__": -len(merge)}, small=3000) as s:
        s.executemany("UPDATE inflection SET word_id=? WHERE word_id=?",
                      [(j, i) for i, j, _w, _n in merge])
        s.executemany("DELETE FROM dict WHERE id=?",
                      [(i,) for i, _j, _w, _n in merge])
        s.executemany("UPDATE dict SET word=?, word_norm=? WHERE id=?",
                      [(nw, norm_ja(nw), i) for i, _w, nw in rename])

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql: con.execute(sql).fetchone()[0]
    checks = [
        ("词头里不再有 normalize_form 会改的坏形",
         sum(1 for (w,) in con.execute("SELECT word FROM dict")
             if normalize_form(w) != w) == 0),
        ("来て / 来ない / 来るな 等正确形都在",
         all(q("SELECT COUNT(*) FROM dict WHERE word=%r" % w) == 1
             for w in ("来て", "来ない", "来るな", "来れば", "来ました"))),
        ("坏形 来きて / 来こない / 頭に来こられる 都已消失",
         q("SELECT COUNT(*) FROM dict WHERE word IN"
           " ('来きて','来こない','頭に来こられる','来きました')") == 0),
        ("inflection 没有悬空 word_id",
         q("SELECT COUNT(*) FROM inflection i LEFT JOIN dict d ON d.id=i.word_id"
           " WHERE d.id IS NULL") == 0),
    ]
    con.close()
    for name, ok in checks:
        print("   %s %s" % ("✅" if ok else "🔴", name))
    assert all(ok for _, ok in checks), "🔴 回核不过"


if __name__ == "__main__":
    main()
