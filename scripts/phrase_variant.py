"""元描述变体 → 继承本体中文（2026-12-14，六门共用）。

═══ 病灶 ═══
词典里有一批短语词条，中文只有元描述：`no free lunch 的缩写`、
`free alongside ships 的异体`。按「元描述不是释义」的规则它们进不了 `phrase` 表，
可它们其实是某条真短语的等价写法。元描述本身就点出了本体。

═══ 判据 ═══
本体（`… 的` 前面那段）必须：
  · 是 `dict` 里的词条；
  · 词性在该门 C 类集合里（en: phrase/prep_phrase/proverb/idiom；其余: phr/prov）；
  · 自己有可用的非元描述中文（由各门 `gloss_from_text` 判定）。
不递归、不继承普通单词的释义。行按 C 的规则连到每个组成实词；
`phrase_gloss.src = dict:variant-base`，可审计。

⚠️ 同一个 `(word_id, text_norm)` 只留一行，**跨 kind 也算重复** ——
   否则同一条短语会在「固定表达」和「谚语」各印一遍（it/es 入表时踩过）。
"""
import re
from collections import Counter

META_BASE = re.compile(
    r"^(.*?)\s*的\s*(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|"
    r"标准拼写|拼写|另一种拼写|旧写法|另一种写法)$")
SRC_VARIANT = "dict:variant-base"


def variant_gloss(con, rawzh, by_word, by_lower, by_norm, pos_set, norm, gloss_fn):
    """元描述 → (中文, 本体词)；不合格返回 (None, None)。"""
    m = META_BASE.match(" ".join((rawzh or "").split()))
    if not m:
        return None, None
    base = m.group(1).strip()
    hit = by_word.get(base) or by_lower.get(base.lower()) or by_norm.get(norm(base))
    if not hit:
        return None, None
    tid, tpos = hit
    if tpos not in pos_set:
        return None, None
    bzh = con.execute("""
        SELECT group_concat(t, '；') FROM (
          SELECT DISTINCT g.text AS t FROM sense s
            JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'zh'
           WHERE s.word_id = ? AND g.text <> '')""", (tid,)).fetchone()[0]
    g = gloss_fn(bzh or "")
    return (g, base) if g else (None, None)


def variant_rows(con, *, by_word, by_lower, by_norm, existing, taken_pairs,
                 pos_set, norm, gloss_fn, tokens_fn, is_func_fn):
    """→ (rows, glosses, stat)。rows/glosses 形状与该门 C 行一致。"""
    rows, glosses, stat = [], [], Counter()
    q = f"""
      SELECT d.id, d.word, d.pos,
             (SELECT group_concat(t, '；') FROM (
                SELECT DISTINCT g.text AS t
                  FROM sense s JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'zh'
                 WHERE s.word_id = d.id AND g.text <> '')) AS zh
        FROM dict d WHERE d.pos IN {pos_set} ORDER BY d.id
    """
    for pid, word, pos, zh in con.execute(q):
        if not zh or gloss_fn(zh):
            continue
        g, base = variant_gloss(con, zh, by_word, by_lower, by_norm, pos_set, norm, gloss_fn)
        if not g:
            stat["变体无可继承中文（跳过）"] += 1
            continue
        stat["可继承"] += 1
        kind = "proverb" if pos in ("prov", "proverb") else "expression"
        nm = norm(word)
        toks = tokens_fn(word)
        if len(toks) < 2:
            stat["单 token（不连）"] += 1
            continue
        linked = set()
        for t in toks:
            h = by_word.get(t) or by_lower.get(t.lower()) or by_norm.get(norm(t))
            if not h:
                continue
            tid, tpos = h
            if tid == pid or is_func_fn(t, tpos):
                continue
            linked.add(tid)
        for tid in linked:
            key = (tid, kind, nm)
            if key in existing or (tid, nm) in taken_pairs:
                stat["与现有行重复（跳过）"] += 1
                continue
            rows.append({"word_id": tid, "kind": kind, "text": word, "norm": nm,
                         "sense_id": None, "hidden": 0, "src": "dict:phrase-entry",
                         "note": "", "zh": g, "base": base})
            glosses.append({"key": key, "zh": g, "src": SRC_VARIANT})
            taken_pairs.add((tid, nm))
    return rows, glosses, stat
