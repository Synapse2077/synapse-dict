#!/usr/bin/env python3
"""删掉**可见行**上的元描述中文（2026-12-14）。

`phrase_gloss` 里有一批 `… 的异体形式 / … 的缩写`：它们不是释义，是变体关系说明。
入表脚本的 `gloss_from_text` 会拦，但历史批次（B 行借 C 的中文、it 的 pseudo-sense）
漏进来 15 条（de 12 / fr 2 / it 1）。隐藏行不动 —— 用户看不见。

用法：
    python3 scripts/clean_visible_meta_gloss.py --lang de            # 干跑
    python3 scripts/clean_visible_meta_gloss.py --lang de --apply
"""
import argparse
import re
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
META = re.compile(r"的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|"
                  r"标准拼写|拼写|另一种拼写|旧写法|另一种写法)$")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True)
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    sys.path.insert(0, str(ROOT / a.lang))
    for m in ("paths", "dbtool", "intake_layers", "small_undo"):
        sys.modules.pop(m, None)
    import paths    # noqa: E402
    import dbtool   # noqa: E402

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = [(pid, src, text) for pid, src, text in con.execute("""
        SELECT c.id, c.src, g.text FROM phrase c
          JOIN phrase_gloss g ON g.phrase_id = c.id AND g.lang = 'zh'
         WHERE COALESCE(c.hidden, 0) = 0""") if META.search(text)]
    print(f"■ {a.lang}: 可见元描述中文 {len(rows)} 条")
    for r in rows[:5]:
        print("   ", r[1], "|", r[2])
    if not a.apply:
        print("(未加 --apply，不写库)")
        return 0
    con.close()
    with dbtool.session(f"{a.lang}-drop-visible-meta-gloss",
                        expect={"#phrase_gloss": -len(rows)},
                        small=len(rows) + 10) as s:
        for pid, _src, text in rows:
            s.execute("DELETE FROM phrase_gloss WHERE phrase_id=? AND lang='zh' AND text=?",
                      (pid, text))
    print("✓ 完成")
    return 0


if __name__ == "__main__":
    sys.exit(main())
