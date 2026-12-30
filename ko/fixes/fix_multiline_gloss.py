#!/usr/bin/env python3
"""修 ko 多行 glosses：475 个已发布义项只显示首行/末行（B54，2026-12-29）。

═══ 缺陷 ═══
`build_sense_layer.py` 把同一源 sense 的多行 `glosses` 存成多条 `sense_gloss(seq=0,1,…)`，
而 `packages/dict-core/src/korean.ts` 的 senses 查询只取 `ORDER BY seq LIMIT 1`
⇒ `乫` 只显示「Only used in native place names.」，第二行地名整条丢掉；
`하다` 只显示上位义，具体义项（to prepare…）看不到。
全量实测（只读）：475 个可见义项（166 个词形）有 ≥2 条 en definition 行
（952 行 → 合并后 475 行），其中 2 条有 3 行；`sense_src.text` 475 条全等于末行。
另有 5,385 条 `pos=syllable`（汉字音，不进出版层）与 6 条指针义项的
多行只留证据层，按落库口径仍取 `glosses[-1]`，本脚本不动。

═══ 修法（与 vi/es/it/fr/pt/de 同一规则）═══
· en：同一 sense 的多个 seq 行按 `gloss_join.join_glosses` 合成一条
  （seq=0 的 rowid 改写为合并文本，删除 seq>0 的 477 行）；
· `sense_src.text` 同行更新为合并文本（与出版层同口径）；
· zh：现有 475 条中文是按**首行或末行单独翻的**（2026-09-24 首轮按 seq=0 /
  2026-12-18 G136 按 `MIN(text)` 挑到的某一行），合并后两层都不一定全
  ⇒ 用 `translate_multigloss_zh.py` 对合并后的完整文本重译 475 条再写回。

跑（在仓库根）：
    python3 -u ko/fixes/fix_multiline_gloss.py               # 干跑
    python3 -u ko/fixes/fix_multiline_gloss.py --pool        # 写待翻池
    python3 -u ko/fixes/fix_multiline_gloss.py --apply --zh data/work/ko/multigloss_zh.jsonl
"""
import argparse
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "pipeline"))

import dbtool          # noqa: E402
import paths           # noqa: E402
from gloss_join import join_glosses   # noqa: E402
from translate_glosses import normalize_zh  # noqa: E402

POOL = paths.WORK / "multigloss_pool.jsonl"


def plan(con):
    """→ 含多行 en definition 的义项列表（每个 sense 一条）。"""
    rows = con.execute(
        "SELECT s.id, d.word, s.pos, d.id FROM sense s JOIN dict d ON d.id=s.word_id "
        "WHERE (SELECT COUNT(*) FROM sense_gloss g WHERE g.sense_id=s.id "
        "       AND g.lang='en' AND g.kind='definition') > 1 ORDER BY s.id").fetchall()
    out = []
    for sid, word, pos, wid in rows:
        gs = con.execute(
            "SELECT rowid, seq, text FROM sense_gloss WHERE sense_id=? AND lang='en' "
            "AND kind='definition' ORDER BY seq", (sid,)).fetchall()
        texts = [r[2] for r in gs]
        joined = join_glosses(texts)
        zh = con.execute(
            "SELECT rowid, text, src FROM sense_gloss WHERE sense_id=? AND lang='zh'",
            (sid,)).fetchall()
        srcs = con.execute(
            "SELECT id, text FROM sense_src WHERE sense_id=? AND src='en-edition'",
            (sid,)).fetchall()
        out.append(dict(id=sid, word=word, pos=pos, wid=wid, rows=gs,
                        texts=texts, src=joined, zh=list(zh), srcs=list(srcs)))
    return out


def plan_singles(con):
    """单行 en gloss 但字符串里带换行的出版义项（허 2 条）：join_glosses 会把换行折成空格，
    与落库侧口径一致（de/pt 的拼接前 norm 同效）。"""
    rows = con.execute(
        "SELECT g.sense_id, g.rowid, g.text FROM sense_gloss g "
        "WHERE g.lang='en' AND g.kind='definition' AND g.text LIKE '%'||char(10)||'%' "
        "AND (SELECT COUNT(*) FROM sense_gloss e WHERE e.sense_id=g.sense_id "
        "     AND e.lang='en' AND e.kind='definition')=1").fetchall()
    out = []
    for sid, rowid, text in rows:
        new = join_glosses([text])
        if new != text:
            out.append(dict(id=sid, rowid=rowid, old=text, new=new))
    return out


def write_pool(items):
    POOL.parent.mkdir(parents=True, exist_ok=True)
    with POOL.open("w", encoding="utf-8") as fh:
        for it in items:
            fh.write(json.dumps({"id": it["id"], "word": it["word"],
                                 "pos": it["pos"] or "?", "src": it["src"],
                                 "zh_old": it["zh"][0][1] if it["zh"] else None},
                                ensure_ascii=False) + "\n")
    print("■ 待翻池 %s 条 → %s" % (format(len(items), ","), POOL))


def load_zh(path):
    zh = {}
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            try:
                o = json.loads(line)
            except ValueError:
                continue
            if isinstance(o.get("id"), int) and (o.get("zh") or "").strip():
                zh[o["id"]] = normalize_zh(o["zh"])
    return zh


def apply(pool_items, zh_path):
    zh = load_zh(zh_path)
    pool_ids = {it["id"] for it in pool_items}
    missing = sorted(pool_ids - set(zh))
    if missing:
        print("🔴 缺中文 %d 条，前 5：%s —— 不写库" % (len(missing), missing[:5]))
        return 1
    bad_shape = [i for i in pool_ids if not zh.get(i) or len(zh[i]) > 400]
    if bad_shape:
        print("🔴 译文形状异常 %d 条：%s —— 不写库" % (len(bad_shape), bad_shape[:5]))
        return 1

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    en_upd, en_del, zh_upd, src_upd = [], [], [], []
    for it in pool_items:
        sid, joined = it["id"], it["src"]
        gs = con.execute(
            "SELECT rowid, seq, text FROM sense_gloss WHERE sense_id=? AND lang='en' "
            "AND kind='definition' ORDER BY seq", (sid,)).fetchall()
        if not gs:
            print("🔴 sense %s 没有 en definition 行" % sid)
            return 1
        if len(gs) > 1:
            en_upd.append((joined, gs[0][0]))
            en_del.extend((r[0],) for r in gs[1:])
        elif gs[0][2] != joined:
            print("🔴 sense %s 只有一行 en 但文本与池不符（%r）" % (sid, gs[0][2][:40]))
            return 1
        srcs = con.execute(
            "SELECT id, text FROM sense_src WHERE sense_id=? AND src='en-edition'",
            (sid,)).fetchall()
        if len(srcs) != 1:
            print("🔴 sense %s 的 en-edition sense_src 不是 1 行：%s" % (sid, srcs))
            return 1
        if srcs[0][1] != joined:
            src_upd.append((joined, srcs[0][0]))
        zhrows = con.execute(
            "SELECT rowid, text FROM sense_gloss WHERE sense_id=? AND lang='zh'",
            (sid,)).fetchall()
        if len(zhrows) != 1:
            print("🔴 sense %s 的 zh 行不是 1 行：%d" % (sid, len(zhrows)))
            return 1
        if zhrows[0][1] != zh[sid]:
            zh_upd.append((zh[sid], zhrows[0][0]))
    con.close()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    singles = plan_singles(con)
    con.close()
    for it in singles:
        en_upd.append((it["new"], it["rowid"]))
    if singles:
        con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
        for it in singles:
            for rid, txt in con.execute(
                    "SELECT id, text FROM sense_src WHERE sense_id=? AND src='en-edition'",
                    (it["id"],)):
                if txt != it["new"]:
                    src_upd.append((it["new"], rid))
        con.close()

    print("■ 待写：en 改 %s / 删 %s / zh 改 %s / sense_src 改 %s（含单行换行 %s）"
          % (format(len(en_upd), ","), format(len(en_del), ","),
             format(len(zh_upd), ","), format(len(src_upd), ","),
             format(len(singles), ",")))
    if not (en_upd or en_del or zh_upd or src_upd):
        print("（已合并过，无需再写）")
        return 0
    with dbtool.session(
            "ko-fix-multiline-gloss",
            expect={"__rows__": 0, "#sense_gloss": -len(en_del)},
            small=len(en_upd) + len(en_del) + len(zh_upd) + len(src_upd) + 20,
            rerun=[]) as s:
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", en_upd)
        s.executemany("DELETE FROM sense_gloss WHERE rowid=?", en_del)
        s.executemany("UPDATE sense_gloss SET text=? WHERE rowid=?", zh_upd)
        s.executemany("UPDATE sense_src SET text=? WHERE id=?", src_upd)
    print("✓ 已合并 %s 个义项；en 改 %s 删 %s；zh 改 %s；sense_src 改 %s（单行换行 %s）"
          % (format(len(pool_items), ","), format(len(en_upd), ","),
             format(len(en_del), ","), format(len(zh_upd), ","),
             format(len(src_upd), ","), format(len(singles), ",")))
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pool", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--zh", default=str(paths.WORK / "multigloss_zh.jsonl"))
    a = ap.parse_args()

    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    items = plan(con)
    con.close()
    if not items:
        if a.apply and POOL.exists():
            pool_items = [json.loads(l) for l in POOL.open(encoding="utf-8")]
            return apply(pool_items, a.zh)
        print("■ 库里没有多行 en gloss 的义项（已合并）。")
        return 0

    print("■ 多行 en definition 的义项 %s 个 / %s 个词形；en 行 %s → %s；"
          "sense_src.text=末行 %s/%s"
          % (format(len(items), ","), format(len({it["word"] for it in items}), ","),
             format(sum(len(it["rows"]) for it in items), ","),
             format(len(items), ","),
             format(sum(1 for it in items if it["srcs"]
                        and it["srcs"][0][1] == it["texts"][-1]), ","),
             format(len(items), ",")))
    for it in items[:4]:
        print("   %-10s %s" % (it["word"], it["src"][:90]))
    con2 = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    singles = plan_singles(con2)
    con2.close()
    print("   另有单行 en gloss 含换行（join 折空格）%d 条：%s"
          % (len(singles), [it["id"] for it in singles[:5]]))
    if a.pool:
        write_pool(items)
        return 0
    if a.apply:
        return apply(items, a.zh)
    print("\n(干跑：加 --pool 写待翻池；翻译后 --apply --zh 路径 写库)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
