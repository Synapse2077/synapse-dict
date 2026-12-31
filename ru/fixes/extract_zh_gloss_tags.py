#!/usr/bin/env python3
"""把 ru 中文释义里的 `〈…〉` 受控标签抽进 `sense_tag`，并从出版正文剥掉。2026-12-31。

    python3 -u ru/fixes/extract_zh_gloss_tags.py --scope model          # 干跑（5b/5c 模型中文）
    python3 -u ru/fixes/extract_zh_gloss_tags.py --scope model --apply
    python3 -u ru/fixes/extract_zh_gloss_tags.py --verify

    python3 -u ru/fixes/extract_zh_gloss_tags.py --scope source --apply  # zh 源版（需 criteria 同步）

口径：
  · 只认 `ru/pipeline/zh_gloss_tags.TAG_MAP` 里能**完整识别**的 `〈…〉`
    （单标签或 `，,、/或` 分开的复合标签）；认不出的标记原样留在正文里。
  · 剥完若整条没有汉字（`〈旧〉выметание`、只剩标记）⇒ 整行跳过，不动正文也不加标签。
  · 新标签写入 `sense_tag(sense_id, kind, value, src='zh-gloss-tag')`；
    已有同 `(sense_id, kind, value)` 的跳过（不重复）。
  · 模型中文行（`src LIKE 'model:%'`）的 `text` 就是出版正文（`text_pub` 为 NULL / 简体列），
    直接改 `text` 并按 E15 重算 `text_pub`（非空差异才写，否则 NULL）。
  · zh 源版行（`zh-edition-*`）的 `text` 是 R3 出版文本 = `criteria.zh_publish_text(raw, src)`：
    本脚本按同一函数改 `text`，`criteria.zh_publish_text` 已同步调用 `parse_markers`。
  · 写库走 `dbtool.session(..., small=250000)`：每条 UPDATE 记前像，INSERT 记 max(rowid)，
    可用 `scripts/small_undo.py <文件> --apply` 整体回滚。
"""
import argparse
import collections
import json
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402
from pipeline import criteria                                   # noqa: E402
from pipeline.zh_gloss_tags import TAG_MAP, TAG_SRC, parse_markers  # noqa: E402

F = lambda n: format(n, ",")                                     # noqa: E731
STATS = paths.WORK / "zh_gloss_tags_stats.json"


def _has_cjk(s):
    return any("\u4e00" <= ch <= "\u9fff" for ch in s or "")


def _src_scope(src, scope):
    is_model = src.startswith("model:")
    if scope == "model":
        return is_model
    if scope == "source":
        return not is_model
    return True


def plan(con, scope):
    rows = con.execute(
        "SELECT id, sense_id, text, src, text_pub FROM sense_gloss "
        "WHERE lang = 'zh' AND (text LIKE '%〈%' OR text LIKE '%〉%') ORDER BY id").fetchall()
    existing = set(con.execute("SELECT sense_id, kind, value FROM sense_tag"))
    updates, inserts = [], []
    seen_new = set(existing)
    st = collections.Counter()
    for gid, sid, text, src, pub in rows:
        if not _src_scope(src, scope):
            continue
        st["扫描行"] += 1
        new_text, tags = parse_markers(text)
        if new_text == text and not tags:
            st["无可识别标记（保留原文）"] += 1
            continue
        if not _has_cjk(new_text):
            st["转换后无汉字（跳过整行）"] += 1
            continue
        z = criteria.zh_simp(new_text, src)
        new_pub = z if z != new_text else None
        if new_text != text or new_pub != pub:
            updates.append((new_text, new_pub, gid))
            if tags:
                st["正文剥标签"] += 1
            else:
                st["未知标记转括号"] += 1
        else:
            st["正文已一致（理论上不该有）"] += 1
        for kind, value in tags:
            key = (sid, kind, value)
            if key in seen_new:
                st["已有同标签（去重）"] += 1
            else:
                seen_new.add(key)
                inserts.append((sid, kind, value, TAG_SRC))
    return updates, inserts, st


def report(updates, inserts, st, scope):
    print("\n■ 范围：%s" % scope)
    for k, v in st.most_common():
        print("   %-34s %9s" % (k, F(v)))
    print("   → 更新 sense_gloss.text：%s，新增 sense_tag：%s" % (F(len(updates)), F(len(inserts))))
    print("   新标签按桶：", dict(collections.Counter(r[1] for r in inserts)))
    print("   新标签按 source 桶：", dict(collections.Counter(r[3] for r in inserts)))


def plan_sync_source(con):
    """zh 源版：sense_gloss.text 必须等于 criteria.zh_publish_text(raw, src)（E18 不动点）。"""
    q = con.execute(
        "SELECT g.id, g.sense_id, g.text, g.src, g.text_pub, x.text, x.src "
        "FROM sense_gloss g JOIN sense_src x ON x.sense_id = g.sense_id "
        "WHERE g.lang='zh' AND g.src IN ('zh-edition-simp','zh-edition-trad') "
        "ORDER BY g.id").fetchall()
    seen = set()
    up = []
    for gid, sid, text, src, pub, raw, xsrc in q:
        if gid in seen:
            continue
        seen.add(gid)
        nt = criteria.zh_publish_text(raw, xsrc)
        z = criteria.zh_simp(nt, src)
        np = z if z != nt else None
        if nt != text or np != pub:
            up.append((nt, np, gid))
    return up


def verify(con):
    bad = []
    n_left = con.execute(
        "SELECT COUNT(*) FROM sense_gloss WHERE lang='zh' AND (text LIKE '%〈%' OR text LIKE '%〉%')").fetchone()[0]
    print("   仍带 `〈`/`〉` 标记的 zh 释义行：%s" % F(n_left))
    if n_left:
        bad.append("还有 %d 行带 `〈`/`〉` 标记" % n_left)
    n_tag = con.execute("SELECT COUNT(*) FROM sense_tag WHERE src=?", (TAG_SRC,)).fetchone()[0]
    print("   sense_tag(src=%s)：%s" % (TAG_SRC, F(n_tag)))
    if not n_tag:
        bad.append("没有 %s 标签" % TAG_SRC)
    return bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scope", choices=("model", "source", "all"), default="model")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--verify", action="store_true")
    ap.add_argument("--sync-source", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    if a.sync_source:
        up = plan_sync_source(con)
        print("■ 源版与 criteria.zh_publish_text 不一致：%s 行" % F(len(up)))
        for x in up[:3]:
            print("   ", x[2], repr(x[0][:50]))
        if not a.apply:
            print("(未加 --apply，不写库)")
            con.close()
            return 0
        old_pub = sum(1 for _, _, gid in up if con.execute(
            "SELECT text_pub IS NOT NULL FROM sense_gloss WHERE id=?", (gid,)).fetchone()[0])
        new_pub = sum(1 for _, np, _ in up if np)
        con.close()
        with dbtool.session("zh-gloss-tags-sync-source",
                            expect={"sense_gloss.text_pub": new_pub - old_pub},
                            invalidates=["sense"], small=5000) as s:
            s.executemany("UPDATE sense_gloss SET text = ?, text_pub = ? WHERE id = ?", up)
        print("■ 已同步 %s 行" % F(len(up)))
        return 0
    if a.verify:
        bad = verify(con)
        print("\n■ 验证：" + ("全绿 ✓" if not bad else "🔴 " + "；".join(bad)))
        con.close()
        return 1 if bad else 0
    updates, inserts, st = plan(con, a.scope)
    report(updates, inserts, st, a.scope)
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        con.close()
        return 0
    if not updates and not inserts:
        print("\n(没有要写的东西)")
        con.close()
        return 0
    # text_pub 非空行数的增量（TRACK 追踪）
    old_pub = sum(1 for _, _, gid in updates if con.execute(
        "SELECT text_pub IS NOT NULL FROM sense_gloss WHERE id=?", (gid,)).fetchone()[0])
    new_pub = sum(1 for _, np, _ in updates if np)
    con.close()
    exp = {"#sense_tag": len(inserts), "sense_gloss.text_pub": new_pub - old_pub}
    with dbtool.session("zh-gloss-tags-%s" % a.scope, expect=exp,
                        invalidates=["sense"], small=250000) as s:
        s.executemany("UPDATE sense_gloss SET text = ?, text_pub = ? WHERE id = ?", updates)
        s.executemany("INSERT INTO sense_tag(sense_id, kind, value, src) VALUES (?,?,?,?)", inserts)
    out = {"scope": a.scope, "updates": len(updates), "inserts": len(inserts),
           "stats": dict(st), "mapping_size": len(TAG_MAP), "rule_ver": criteria.RULE_VER}
    STATS.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\n■ 已写库：正文 %s 行，标签 %s 行" % (F(len(updates)), F(len(inserts))))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
