#!/usr/bin/env python3
"""把 `phrase_gloss.phrase_id` 改名为 `phrase_id`（2026-12-11）。

表已经改名为 `phrase`，外键列还叫 `phrase_id` 就是半改。
SQLite 3.25+ 支持 `ALTER TABLE ... RENAME COLUMN`，行数不变、PK/索引自动跟。

用法：
    python3 -u scripts/rename_phrase_column.py --all          # 干跑
    python3 -u scripts/rename_phrase_column.py --all --apply
"""
import argparse
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANGS = ["es", "it", "fr", "pt", "de"]


def run(lang, apply):
    sys.path.insert(0, str(ROOT / lang))
    for m in ("paths", "dbtool", "intake_layers", "small_undo"):
        sys.modules.pop(m, None)
    import paths   # noqa: E402
    import dbtool  # noqa: E402
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    cols = [r[1] for r in con.execute("PRAGMA table_info(phrase_gloss)")]
    n = con.execute("SELECT COUNT(*) FROM phrase_gloss").fetchone()[0]
    print("\n== %s  phrase_gloss %s 行  cols=%s" % (lang, format(n, ","), cols))
    con.close()
    if "phrase_id" in cols:
        print("   ✅ 已经是 phrase_id（跳过）")
        return True
    if "collocation_id" not in cols:
        print("   ⚠️ 没有 collocation_id（跳过）")
        return True
    if not apply:
        print("   (未加 --apply，不写库)")
        return True
    with dbtool.session("keep-v3-rename-phrase-col-%s" % lang, expect={}) as s:
        s.execute("ALTER TABLE phrase_gloss RENAME COLUMN collocation_id TO phrase_id")
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    cols2 = [r[1] for r in con.execute("PRAGMA table_info(phrase_gloss)")]
    n2 = con.execute("SELECT COUNT(*) FROM phrase_gloss").fetchone()[0]
    con.close()
    ok = "phrase_id" in cols2 and n2 == n
    print("   %s cols=%s 行=%s" % ("✓" if ok else "🔴", cols2, format(n2, ",")))
    return ok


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
