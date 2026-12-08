#!/usr/bin/env python3
"""关系目标里的标点残渣：分号/句号/冒号/引号、断掉的 wiki 链接、纯括号限定。2026-12-04。

═══ 怎么发现的 ═══
it 美化到释义板块时，渲染 `braccio` 的关系区，看到一条目标是 `; settore …`；
查库发现 `sense_relation.target` 里 1,333 条可见行带分号。继续按形状扫全库：

    无字母目标      2,065 行（`;` 1,105 / `.` 623 / `:` 84 / 引号 119 / `*` 19 …）
    首尾标点粘着      792 行（`; realtà oggettiva` / `peso gallo.` / `smilzo,` / `interiezione:`）
    断掉的 wiki 链接   约 130 行（`[maestro]]` / `[[funzionale` / `[[dubbiose[[`）
    纯括号限定          11 行（`(obsoleto)` / `(colloquiale)`）
    含义不明            10 行（成对括号，如 `avere una simpatia [per qualcuno]`）

**33 个真符号必须保留**：行星 `♃ ♀ ☿ ♄ ☽`、牌面 `🂾 🃏`、货币 `€ £ ₤`、
音乐记号 `𝄹 𝄸`。所以判据不是「没有字母就藏」，而是「没有字母、且不是 Unicode
`Sc`/`So` 符号」。

═══ 根因 ═══
全部来自 `it-edition`（意大利语维基的 kaikki 切片）：它把同义词/反义词列表里的
分隔符与括号说明原样塞进了 `word` 字段——

    {"word": ";"}                                  （列表分隔符被当成一项）
    {"word": "; legna da ardere."}
    {"word": "pubblici poteri; potere esecutivo; consiglio dei ministri"}
    {"word": "[maestro]]"}                          （断掉的 wiki 链接）

收录脚本 `it/pipeline/ingest_relations.py` 的 `targets_of` **只 strip 空白**，
于是原样落库。本脚本止血，同时把清理判据接进 `targets_of`，重放不再灌回来。

═══ 为什么不做的事 ═══
· **内部分号列表不拆**：`elaborazione; opera d'arte` 拆出来的 35 行里，
  `di calore` / `lasci solo` / `ma usato` 是切碎的片段，不是同义词
  （en 搭配那次逗号教训：只验「拆得出来」不够，要验「拆得对不对」）。
  原样保留——它在页面上读得通，只是没拆。
· **成对括号不动**：`avere una simpatia [per qualcuno]` 的方括号是可选补语；
  化学名 `(RS)-4-[2-(…)]…` 的括号是结构的一部分。只在括号**不成对**时剥 `[]`。
· **缩写不剥句号**：`ago.` / `apr.` / `Dott.` / `S.p.A.` / `a.C.` 的句点是词的一部分。
· 藏不删：`hidden=1`，与 `sense`/`example` 一致；重放不会覆盖 hidden。

用法（在 it/ 目录下）：
    python3 fixes/clean_relation_targets.py            # 干跑
    python3 fixes/clean_relation_targets.py --apply
    python3 fixes/clean_relation_targets.py --verify
"""
import argparse
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import dbtool   # noqa: E402
import paths    # noqa: E402

f = lambda n: format(n, ",")

# 首尾要剥掉的纯标点。`-` / `'` / `"` 有意不在里面：
#   `-etto`（后缀关系）、`'ndrangheta`（省音词）都是真词形。
LEAD_PUNCT = set(':.;|*')
TRAIL_PUNCT = set(';,|*:')

# 尾部冒号 + 单词语法标签 = 源代码里的词性标注，不是关系目标。
POS_LABELS = {
    'interiezione', 'sostantivo', 'aggettivo', 'avverbio', 'verbo',
    'pronome', 'preposizione', 'congiunzione', 'articolo', 'nome',
}

PLAUSIBLE = re.compile(r"^[\w(][\w'’.\- ,()]*$", re.UNICODE)


def has_letter(s: str) -> bool:
    return any(ch.isalpha() for ch in s)


def keep_symbol(s: str) -> bool:
    """无字母但全是 Unicode 货币/其它符号（Sc/So）⇒ 这是真目标（行星、牌面、货币）。"""
    if has_letter(s):
        return False
    cats = {unicodedata.category(ch) for ch in s if not ch.isspace()}
    return bool(cats) and cats <= {'Sc', 'So'}


def _abbrev_last(last: str) -> bool:
    """句号前的最后一个词是不是缩写。

    `ago.` `apr.` 月份、`Dott.` `Sig.` 头衔、`a.C.` `S.p.A.` 内部还有句点、
    `e.` `etc.` 这类短词 —— 句点是词的一部分，不能剥。
    """
    if len(last) <= 1:
        return True
    if '.' in last[:-1]:
        return True
    if last[0].isupper():
        return True
    core = last[:-1]
    return core.isalpha() and len(core) <= 4


def clean_target(target: str) -> str:
    """剥掉首尾标点、断链接的边括号。返回清洗后的字符串（可能为空）。"""
    s = (target or '').strip()
    # 断掉的 wiki 链接：括号不成对才剥 `[]`。成对的保留（可选补语/化学结构）。
    if s.count('[') != s.count(']'):
        s = s.replace('[', '').replace(']', '')
    while s.endswith('|'):
        s = s[:-1]
    s = s.strip()
    while s and s[0] in LEAD_PUNCT:
        s = s[1:].lstrip()
    changed = True
    while changed and s:
        changed = False
        last = s[-1]
        if last in TRAIL_PUNCT:
            s, changed = s[:-1].rstrip(), True
        elif last == '.' and not s.endswith('..') and '...' not in s:
            toks = s.split()
            if toks and not _abbrev_last(toks[-1]):
                s, changed = s[:-1].rstrip(), True
    return s


def classify_target(target: str) -> tuple[str, str | None]:
    """→ (action, new_target)。action ∈ keep / update / hide / residue。

    `residue` = 这一轮**有意不动**（内部分号列表、成对括号、破得判不了的形状）。
    判据只有这一份：修复脚本、收录脚本、回归闸都 import 它。
    """
    t = target or ''
    if keep_symbol(t):
        return 'keep', t
    if not has_letter(t):
        return 'hide', None
    c = clean_target(t)
    if not c or not has_letter(c):
        return 'hide', None
    # 整条就是一个括号限定（`(obsoleto)` / `(colloquiale)`）—— 不是目标词。
    if re.fullmatch(r'\([^()]*\)', c):
        return 'hide', None
    # 源头把例句塞进同义词槽（`: es. quartiere popolare`）—— 不是关系。
    if re.match(r'^(es\.|e\.g\.|per es\.|ad es\.)', c):
        return 'hide', None
    if t.strip().endswith(':') and c in POS_LABELS:
        return 'hide', None
    if c == t.strip():
        return 'keep', t
    if re.search(r'[\[\]{}|;]', c) or not PLAUSIBLE.match(c):
        return 'residue', t
    return 'update', c


def scan(con):
    """→ (hides, updates, stats)。hides/updates 是 [(id, word, kind, old, new)]。

    ⚠️ 去重集合必须包含 **hidden=1** 的行：UNIQUE 对 sense_id=NULL 不生效
      （SQLite 把 NULL 当互不相同），更新成一条已隐藏的同键目标会造成页面上
      看不见的重复，也会让收录脚本的「不许重复」闸报红。
    """
    rows = con.execute(
        "SELECT r.id, r.word_id, r.sense_id, r.kind, r.target, d.word "
        "FROM sense_relation r JOIN dict d ON d.id=r.word_id "
        "WHERE COALESCE(r.hidden,0)=0").fetchall()
    key = lambda wid, kind, t, sid: (wid, kind, t, -1 if sid is None else sid)
    index = {}
    for rid, wid, sid, kind, t, _w in con.execute(
            "SELECT id, word_id, sense_id, kind, target, '' FROM sense_relation"):
        index.setdefault(key(wid, kind, t, sid), []).append(rid)
    hides, updates, claim = [], [], {}
    stats = {'keep-symbol': 0, 'keep': 0, 'hide': 0, 'update': 0, 'residue': 0,
             'hide-dup': 0}
    for rid, wid, sid, kind, t, word in rows:
        action, new = classify_target(t)
        if action == 'keep':
            stats['keep-symbol' if keep_symbol(t) else 'keep'] += 1
            continue
        if action == 'residue':
            stats['residue'] += 1
            continue
        if action == 'hide':
            hides.append((rid, word, kind, t, None))
            stats['hide'] += 1
            continue
        k = key(wid, kind, new, sid)
        others = [i for i in index.get(k, []) if i != rid]
        if others or k in claim:
            # 清洗后与已有关系重复（例：`; forte` 旁边已经有 `forte`）⇒ 藏脏行，不造重复。
            hides.append((rid, word, kind, t, None))
            stats['hide-dup'] += 1
            continue
        claim[k] = rid
        updates.append((rid, word, kind, t, new))
        stats['update'] += 1
    return hides, updates, stats


def gate(con):
    """--verify：读取路径上不该再有任何可清洗的残渣。"""
    left = [(w, k, t) for w, k, t in con.execute(
        "SELECT d.word, r.kind, r.target FROM sense_relation r "
        "JOIN dict d ON d.id=r.word_id WHERE COALESCE(r.hidden,0)=0")
        if classify_target(t)[0] in ('hide', 'update')]
    print("■ 读取路径上剩余可清洗残渣：%s 条" % f(len(left)))
    for x in left[:10]:
        print("     ", x)
    return not left


def main():
    ap = argparse.ArgumentParser()
    for x in ('apply', 'verify'):
        ap.add_argument('--' + x, action='store_true')
    a = ap.parse_args()
    ro = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    if a.verify:
        ok = gate(ro)
        ro.close()
        return 0 if ok else 1
    hides, updates, stats = scan(ro)
    ro.close()
    print("■ 扫描结果：藏 %s 条 / 改 %s 条 / %s" % (
        f(len(hides)), f(len(updates)), " / ".join("%s %s" % (k, f(v)) for k, v in stats.items())))
    for rid, w, k, t, new in updates[:10]:
        print("     改  %-14s %-9s %r → %r" % (w[:14], k, t, new))
    for rid, w, k, t, _ in hides[:10]:
        print("     藏  %-14s %-9s %r" % (w[:14], k, t))
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    total = len(hides) + len(updates)
    with dbtool.session("clean-relation-targets-it",
                        expect={"__rows__": 0}, small=total + 10) as s:
        for rid, _w, _k, _t, new in updates:
            s.execute("UPDATE sense_relation SET target=? WHERE id=?", (new, rid))
        if hides:
            s.execute("UPDATE sense_relation SET hidden=1 WHERE id IN (%s)"
                      % ",".join(str(r[0]) for r in hides))
        s.written = total
    print("\n■ 已改 %s 条、藏 %s 条" % (f(len(updates)), f(len(hides))))
    return 0


if __name__ == '__main__':
    sys.exit(main())
