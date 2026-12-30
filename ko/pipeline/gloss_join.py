#!/usr/bin/env python3
"""同一源 sense 的多行 `glosses` → 一段完整释义（ko，2026-12-29）。

与 vi/es/it/fr/pt/de 的 `join_glosses` 同一规则（B54）：
非空行 strip 后拼接；行尾为全角标点 `：，、；。！？` 时不加空格，否则加一个空格。

ko 数据里多一层坑（2026-12-29 全量 475 条实测）：
`glosses[0]` 里**自带换行**的 10 条，后一行是它里面已经出现过的一整行
（`丹` 的 `Historical readings\\n* Recorded…` ＋ `* Recorded…`、`辱`、`바지`、
`체크` 的 `check` ×2、`하다` 的 `to say (that):` ＋ `to say (that)`）。
照字面拼会重复印一遍 ⇒ 这里跳过「整行已出现过」的后续行。
⚠️ 只按**整行**判（先把每行 strip 再比），不是子串判据 ——
`잘라내다` 的 `to cut out` ＋ `to cut` 是两条不同释义，拿子串判会吞掉 `to cut`。
"""
import re

SENT_END = ("：", "，", "、", "；", "。", "！", "？")


def _key(s):
    return re.sub(r"\s+", " ", s).strip().rstrip(":：").strip()


def join_glosses(glosses):
    parts = [(g or "").strip() for g in (glosses or []) if (g or "").strip()]
    if not parts:
        return ""
    seen = set()
    outs = []
    for p in parts:
        lines = [l.strip() for l in p.split("\n") if l.strip()]
        if outs and all(_key(l) in seen for l in lines):
            continue
        outs.append(" ".join(lines))
        for l in lines:
            seen.add(_key(l))
    out = outs[0]
    for g in outs[1:]:
        out += g if out.endswith(SENT_END) else " " + g
    return out
