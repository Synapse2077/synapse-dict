#!/usr/bin/env python3
"""ru P1 入表后修正：**跨 kind 的同一条短语只留一行**（2026-12-31，照 es 模板）。

C（dict:phrase-entry，expression）与已有 R（relation:proverb，proverb）在同一个词下
可能给出同一句：`вес` 的 `на вес золота` 同时是 expression 与 proverb ⇒ 页面上两组各印一遍。
判据：只处理可见行中 (word_id, text_norm) 相同、kind 不同的组；
保留顺序 kind 更具体者赢（proverb > saying/idiom > expression > collocation），同 kind 比
「有没有中文」与出处优先级；赢家没中文而输家有中文，先把中文挪过去再删行。
输家的 phrase_gloss 全部删除（不丢赢家已有中文）。

用法（仓库根）：
    python3 -u ru/fixes/dedupe_phrase_cross_kind.py
    python3 -u ru/fixes/dedupe_phrase_cross_kind.py --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402

f = lambda n: format(n, ",")
PRIO = {"proverb": 5, "saying": 4, "idiom": 4, "expression": 3, "collocation": 2}
SRC_PRIO = {"dict:phrase-entry": 4, "example": 3, "kaikki": 2, "relation": 2}


def src_rank(src):
    for k, v in SRC_PRIO.items():
        if (src or "").startswith(k):
            return v
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = con.execute("""
        SELECT c.id, c.word_id, c.text_norm, c.kind, c.src,
               EXISTS(SELECT 1 FROM phrase_gloss g
                       WHERE g.phrase_id=c.id AND g.lang='zh') AS zh
          FROM phrase c WHERE c.hidden=0
         ORDER BY c.id""").fetchall()
    groups = {}
    for r in rows:
        groups.setdefault((r[1], r[2]), []).append(r)
    losers, moves, groups_n = [], [], 0
    for key, g in groups.items():
        kinds = {r[3] for r in g}
        if len(g) < 2 or len(kinds) < 2:
            continue
        groups_n += 1
        g2 = sorted(g, key=lambda r: (PRIO.get(r[3], 0), r[5], src_rank(r[4])), reverse=True)
        keep = g2[0]
        for lose in g2[1:]:
            if lose[5] and not keep[5]:
                moves.append((keep[0], lose[0]))
                keep = (keep[0], keep[1], keep[2], keep[3], keep[4], 1)
            losers.append(lose)
    # 删除前统计 loser 里除 moved 外还带 gloss 的行（这些 gloss 一并删除）
    loser_ids = [r[0] for r in losers]
    moved_losers = {lose for _keep, lose in moves}
    extra_gloss = 0
    if loser_ids:
        q = ",".join("?" * len(loser_ids))
        for pid, lang in con.execute(
                "SELECT phrase_id, lang FROM phrase_gloss WHERE phrase_id IN (%s)" % q,
                loser_ids):
            if not (lang == "zh" and pid in moved_losers):
                extra_gloss += 1
    print("■ 跨 kind 重复组：%s；要删的行：%s；要挪中文：%s；顺带删 gloss：%s"
          % (f(groups_n), f(len(losers)), f(len(moves)), f(extra_gloss)))
    con.close()
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    exp_gloss = -extra_gloss
    with dbtool.session("ru-phrase-cross-kind-dedupe",
                        expect={"#phrase": -len(losers), "#phrase_gloss": exp_gloss},
                        small=len(losers) + len(moves) + extra_gloss + 10) as s:
        for keep, lose in moves:
            s.execute("UPDATE phrase_gloss SET phrase_id=? "
                      "WHERE phrase_id=? AND lang='zh'", (keep, lose))
        for r in losers:
            s.execute("DELETE FROM phrase_gloss WHERE phrase_id=?", (r[0],))
            s.execute("DELETE FROM phrase WHERE id=?", (r[0],))
    print("✓ 删除 %s 行，挪中文 %s 条" % (f(len(losers)), f(len(moves))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
