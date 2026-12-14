#!/usr/bin/env python3
"""把五门的 `collocation` / `phrase_gloss` 改名为 `phrase` / `phrase_gloss`。
2026-12-11（用户定：推广前先把表名改对）。

═══ 为什么 ═══
de 试点后这张表装的是 collocation + expression + proverb 三类，
`collocation` 已经名不副实（`docs/SCHEMA.md` §7.0.1）。用户 2026-12-11：
「改表名，把这个做完再推广」；范围定 **es/it/fr/pt/de 五门一起**。

═══ 做法 ═══
`ALTER TABLE ... RENAME TO ...` + 索引重建（SQLite 不支持改索引名）。
每门走各自 `dbtool.session`（写前整库备份；tag 带 `keep` 不被保留策略清掉），
`expect` 显式声明新表的行数 —— 改名前 `phrase` 不存在（快照 0），改名后为 N。

用法（在仓库根目录）：
    python3 -u scripts/rename_phrase_tables.py --lang de          # 干跑
    python3 -u scripts/rename_phrase_tables.py --lang de --apply
    python3 -u scripts/rename_phrase_tables.py --all --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANGS = ["es", "it", "fr", "pt", "de", "en", "ja", "ko"]
OLD_IDX = ["idx_col_word", "idx_col_sense", "idx_colg_lang",
           "idx_col_text_nocase", "idx_col_norm_nocase",
           "idx_col_text_bin", "idx_col_norm_bin", "idx_col_word_kind"]


def new_indexes(has_kind):
    out = [
        "CREATE INDEX IF NOT EXISTS idx_phrase_word ON phrase(word_id)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_sense ON phrase(sense_id)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_gloss_lang ON phrase_gloss(lang)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_text_nocase ON phrase(text COLLATE NOCASE)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_norm_nocase ON phrase(text_norm COLLATE NOCASE)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_text_bin ON phrase(text)",
        "CREATE INDEX IF NOT EXISTS idx_phrase_norm_bin ON phrase(text_norm)",
    ]
    if has_kind:
        out.append("CREATE INDEX IF NOT EXISTS idx_phrase_word_kind ON phrase(word_id, kind)")
    return out


def tables(con):
    return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def run(lang, apply):
    sys.path.insert(0, str(ROOT / lang))
    for m in ("paths", "dbtool", "intake_layers", "small_undo"):
        sys.modules.pop(m, None)
    import paths   # noqa: E402
    import dbtool  # noqa: E402
    assert str(paths.DB).endswith(f"synapse-dict-{lang}.sqlite"), (lang, paths.DB)

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    have = tables(con)
    print(f"\n== {lang}  {paths.DB}")
    if "phrase" in have and "collocation" not in have:
        print("   ✅ 已经是 phrase（跳过）")
        con.close()
        return True
    if "collocation" not in have:
        print("   ⚠️ 没有 collocation 表（跳过）")
        con.close()
        return True
    n = con.execute("SELECT COUNT(*) FROM collocation").fetchone()[0]
    m = con.execute("SELECT COUNT(*) FROM collocation_gloss").fetchone()[0]
    cols = [r[1] for r in con.execute("PRAGMA table_info(collocation)")]
    idx = [r[0] for r in con.execute("PRAGMA index_list(collocation)")]
    print(f"   collocation {n:,} 行 / gloss {m:,} 行；kind={'kind' in cols}；索引 {idx}")
    con.close()
    if not apply:
        print("   (未加 --apply，不写库)")
        return True

    with dbtool.session("keep-v3-rename-phrase-%s" % lang,
                        expect={"#phrase": n, "#phrase_gloss": m}) as s:
        s.execute("ALTER TABLE collocation RENAME TO phrase")
        s.execute("ALTER TABLE collocation_gloss RENAME TO phrase_gloss")
        for x in OLD_IDX:
            s.execute("DROP INDEX IF EXISTS %s" % x)
        for sql in new_indexes("kind" in cols):
            s.execute(sql)

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    have = tables(con)
    ok = ("phrase" in have and "phrase_gloss" in have and "collocation" not in have)
    n2 = con.execute("SELECT COUNT(*) FROM phrase").fetchone()[0] if ok else -1
    m2 = con.execute("SELECT COUNT(*) FROM phrase_gloss").fetchone()[0] if ok else -1
    idx2 = [r[0] for r in con.execute("PRAGMA index_list(phrase)")] if ok else []
    con.close()
    print("   %s phrase %s / phrase_gloss %s ｜ 索引 %s"
          % ("✓" if ok and n2 == n and m2 == m else "🔴", f"{n2:,}", f"{m2:,}", idx2))
    return ok and n2 == n and m2 == m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", choices=LANGS)
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    langs = LANGS if a.all else ([a.lang] if a.lang else [])
    if not langs:
        ap.error("要么 --lang，要么 --all")
    ok = True
    for l in langs:
        ok &= run(l, a.apply)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
