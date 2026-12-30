#!/usr/bin/env python3
"""同一源 sense 的多行 `glosses` → 一段出版文本（es，2026-12-28）。

与 vi `criteria.join_glosses` 同一规则：全角标点后不补空格，其余用空格。
`ingest_es_senses.py` 与 `fixes/fix_multiline_gloss_split.py` 共用这一份。
"""

def join_glosses(glosses):
    parts = [(g or "").strip() for g in (glosses or []) if (g or "").strip()]
    if not parts:
        return ""
    out = parts[0]
    for g in parts[1:]:
        if out.endswith(("：", "，", "、", "；", "。", "！", "？")):
            out += g
        else:
            out += " " + g
    return out
