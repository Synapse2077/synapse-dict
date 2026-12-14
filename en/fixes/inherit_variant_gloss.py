#!/usr/bin/env python3
"""一次性存量修复：元描述变体继承本体中文后入表（2026-12-14，en）。

════ 病灶 ════
`dict` 里有一批短语词条的中文只有元描述：`no free lunch 的缩写`、
`free alongside ships 的异体`。它们进不了表（`gloss_from_text` 把元描述丢掉），
而源头关系边里明明有这些变体。

════ 判据 ════
本体（元描述里「的」前面那段）必须：
  · 是 `dict` 里的词条；
  · 词性在 C 类集合（phrase/prep_phrase/proverb/idiom）；
  · 自己有可用的非元描述中文。
不递归、不继承普通单词的释义。行仍按 C 的规则连到每个组成实词；
`phrase_gloss.src = dict:variant-base` 可审计。

用法（在 en/ 目录下）：
    python3 -u fixes/inherit_variant_gloss.py            # 干跑
    python3 -u fixes/inherit_variant_gloss.py --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "pipeline"))
sys.path.insert(0, str(ROOT.parent / "scripts"))

import dbtool   # noqa: E402
import paths    # noqa: E402
from ingest_phrase_table import (               # noqa: E402
    C_POS, existing_state, gloss_from_text, is_function_word, tokens_of,
    unaccent, word_map,
)
from phrase_variant import variant_rows          # noqa: E402

f = lambda n: format(n, ",")
EXPECT_ROWS = 2_762


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    by_word, by_lower, by_norm = word_map(con)
    existing, _src_of, maxrank, _cols = existing_state(con)
    taken = {(w, n) for (w, _k, n) in existing}
    rows, glosses, stat = variant_rows(
        con, by_word=by_word, by_lower=by_lower, by_norm=by_norm,
        existing=existing, taken_pairs=taken, pos_set=C_POS, norm=unaccent,
        gloss_fn=gloss_from_text, tokens_fn=tokens_of, is_func_fn=is_function_word)
    print("■ 元描述变体继承：")
    for k, v in stat.most_common():
        print("   %-40s %8s" % (k, f"{v:,}"))
    print("   → 可入表 %s 行（继承中文 %s 条）" % (f(len(rows)), f(len(glosses))))
    if len(rows) != EXPECT_ROWS:
        print("🔴 实测 %s 与独立期望 %s 不符 —— 数据变了，先重新量。"
              % (f(len(rows)), f(EXPECT_ROWS)), file=sys.stderr)
        return 1
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    con.close()

    next_rank = dict(maxrank)
    for r in rows:
        w = r["word_id"]
        r["rank"] = next_rank.get(w, 0) + 1
        next_rank[w] = r["rank"]

    with dbtool.session("en-phrase-variant-base",
                        expect={"#phrase": len(rows), "#phrase_gloss": len(glosses)},
                        small=len(rows) + len(glosses) + 10) as s:
        ids = {}
        for r in rows:
            cur = s.execute(
                "INSERT INTO phrase (word_id, sense_id, text, rank, src, text_norm, kind, hidden) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (r["word_id"], r["sense_id"], r["text"], r["rank"], r["src"], r["norm"],
                 r["kind"], r["hidden"]))
            ids[(r["word_id"], r["kind"], r["norm"])] = cur.lastrowid
        for g in glosses:
            cid = ids.get(g["key"])
            if not cid:
                continue
            s.execute("INSERT OR IGNORE INTO phrase_gloss (phrase_id, lang, text, src) "
                      "VALUES (?, 'zh', ?, ?)", (cid, g["zh"], g["src"]))
    print("✓ 写入完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
