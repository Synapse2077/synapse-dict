#!/usr/bin/env python3
"""es P2 入表后修正：**跨 kind 的同一条短语只留一行**（2026-12-11）。

═══ 病灶 ═══
B（`kaikki:proverbs`，全标 expression）与 C（`dict:phrase-entry`，proverb）
在同一个词下可能给出同一句：`non c'è due senza tre` 同时是
`expression` 与 `proverb` ⇒ 页面上「固定表达」和「谚语」各印一遍。
A（例句标签）与 B 也会撞：`acqua distillata`。

═══ 判据 ═══
只处理**可见行**里 `(word_id, text_norm)` 相同、kind 不同的组，
且**不碰** （it 有 `kaikki:pseudo-sense` / `kaikki:subentry` 两批，es 没有；判据保留为通用）
显式条目，288 组同文本重复是历史已接受状态，不在本轮范围）。

保留顺序：kind 更具体的赢（proverb > idiom > expression > collocation）；
同 kind 比「有没有中文」与出处优先级。输家若有中文而赢家没有，先把中文挪过去再删行。

用法（在 es/ 目录下）：
    python3 -u fixes/dedupe_phrase_cross_kind.py
    python3 -u fixes/dedupe_phrase_cross_kind.py --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import dbtool   # noqa: E402
import paths    # noqa: E402

f = lambda n: format(n, ",")
PRIO = {"proverb": 5, "saying": 4, "idiom": 4, "expression": 3, "collocation": 2}
SRC_PRIO = {"dict:phrase-entry": 4, "example": 3, "kaikki": 2, "llm": 1}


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

    losers, moves = [], []
    for key, g in groups.items():
        kinds = {r[3] for r in g}
        if len(g) < 2 or len(kinds) < 2:
            continue
        if any((r[4] or "").startswith(("kaikki:pseudo-sense", "kaikki:subentry")) for r in g):
            continue
        g2 = sorted(g, key=lambda r: (PRIO.get(r[3], 0), r[5], src_rank(r[4])), reverse=True)
        keep = g2[0]
        for lose in g2[1:]:
            if lose[5] and not keep[5]:
                moves.append((keep[0], lose[0]))
                keep = (keep[0], keep[1], keep[2], keep[3], keep[4], 1)
            losers.append(lose)
    print("■ 跨 kind 重复组：%s；要删的行：%s；要挪中文：%s"
          % (f(sum(1 for g in groups.values() if len({r[3] for r in g}) > 1
                   and len(g) > 1
                   and not any((r[4] or "").startswith(("kaikki:pseudo-sense", "kaikki:subentry")) for r in g))),
             f(len(losers)), f(len(moves))))
    for k, v in moves[:8]:
        print("   中文挪到 #%s ← #%s" % (k, v))
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    con.close()
    with dbtool.session("es-phrase-cross-kind-dedupe",
                        # 中文是 UPDATE 搬行（不增行）⇒ gloss 行数变化必须是 0。
                        expect={"#phrase": -len(losers),
                                "#phrase_gloss": 0},
                        small=len(losers) + len(moves) + 10) as s:
        for keep, lose in moves:
            # 用 UPDATE 搬行，不用 INSERT OR REPLACE（small_undo 会拒绝：
            # REPLACE 静默删冲突行，撤不干净）。赢家本来就没有 zh，不会撞主键。
            s.execute("UPDATE phrase_gloss SET phrase_id=? "
                      "WHERE phrase_id=? AND lang='zh'", (keep, lose))
        for r in losers:
            s.execute("DELETE FROM phrase WHERE id=?", (r[0],))
    print("✓ 删除 %s 行，挪中文 %s 条" % (f(len(losers)), f(len(moves))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
