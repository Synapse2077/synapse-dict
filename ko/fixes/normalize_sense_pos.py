#!/usr/bin/env python3
"""把 `sense.pos` 的两个源头长码规范化成全局短码（2026-12-25）。

═══ 缺陷 ═══
韩语词条页的 `sense.pos = 'proverb'` / `'contraction'` 直接落回英文原码：
`posLabel('proverb','ko')` 在 `KO_POS_LABELS` / `POS_LABELS` 里都查不到，页面显示
`proverb` 而不是「谚语」。同一条数据的 `entry.pos` 已经是规范短码 `prov` / `contr`。

实测（全库可见 sense）：
  · proverb 49 条（`entry.pos='prov'`）
  · contraction 36 条（`entry.pos='contr'`；34 条韩语盲文缩略符号 + 2 条 `임마`）
  · 其余 34 种 `sense.pos` 值域都已有中文映射；日语库的 `sense.pos` 全部是短码。

⇒ 按「跟日语统一」的结论归一化这 85 行：`proverb→prov`、`contraction→contr`，
  展示层继续只维护规范短码，不新增韩语别名。

跑（在仓库根）：
    python3 -u ko/fixes/normalize_sense_pos.py            # 干跑
    python3 -u ko/fixes/normalize_sense_pos.py --apply
"""
import argparse
import pathlib as _pl
import sqlite3
import sys

_sys = sys
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import dbtool
import paths

LONG_TO_SHORT = {"proverb": "prov", "contraction": "contr"}


def plan(con):
    rows = con.execute(
        "SELECT s.id, s.pos, e.pos FROM sense s LEFT JOIN entry e ON e.id = s.entry_id"
        " WHERE s.pos IN ('proverb', 'contraction') ORDER BY s.id").fetchall()
    bad = [(sid, sp, ep) for sid, sp, ep in rows if ep != LONG_TO_SHORT[sp]]
    upd = [(LONG_TO_SHORT[sp], sid, sp) for sid, sp, _ep in rows]
    return upd, bad


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--apply", action="store_true")
    args = a.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    upd, bad = plan(con)
    total0 = con.execute("SELECT COUNT(*) FROM sense").fetchone()[0]
    by_pos = con.execute(
        "SELECT pos, COUNT(*) FROM sense WHERE pos IN ('proverb','contraction')"
        " GROUP BY pos ORDER BY pos").fetchall()
    print("■ sense 总行数：%s" % format(total0, ","))
    print("■ 待归一化：%s 行 %s" % (len(upd), by_pos))
    print("■ 与 entry.pos 不一致的异常：%s" % len(bad))
    if bad:
        print(bad[:10])
        con.close()
        raise SystemExit("🔴 entry.pos 不是对应短码，停下来人工看")
    con.close()
    if not args.apply:
        print("\n（干跑。确认后 --apply）")
        return
    if not upd:
        print("■ 没有要写的")
        return

    with dbtool.session("ko-normalize-sense-pos", expect={},
                        small=len(upd) + 50) as s:
        s.executemany("UPDATE sense SET pos=? WHERE id=? AND pos=?", upd)

    print("\n═══ 写后回核（从库里重算）═══")
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql: con.execute(sql).fetchone()[0]
    checks = [
        ("总行数不变", q("SELECT COUNT(*) FROM sense"), total0),
        ("proverb/contraction 一条不剩",
         q("SELECT COUNT(*) FROM sense WHERE pos IN ('proverb','contraction')"), 0),
        ("prov 可见行 = 192 + 49",
         q("SELECT COUNT(*) FROM sense WHERE pos='prov' AND hidden=0"), 192 + 49),
        ("contr 可见行 = 36",
         q("SELECT COUNT(*) FROM sense WHERE pos='contr' AND hidden=0"), 36),
        ("样例页仍取到 short code",
         q("SELECT s.pos FROM sense s JOIN dict d ON d.id=s.word_id"
           " WHERE d.word='한국말은 끝까지 들어봐야 한다' AND s.hidden=0 LIMIT 1"), "prov"),
    ]
    ok = True
    for name, got, want in checks:
        good = got == want
        ok &= good
        fm = format if isinstance(got, int) else str
        print("   %s %-28s %s（期望 %s）"
              % ("✅" if good else "🔴", name,
                 fm(got, ",") if isinstance(got, int) else got,
                 fm(want, ",") if isinstance(want, int) else want))
    con.close()
    if not ok:
        raise SystemExit("🔴 回核对不上")


if __name__ == "__main__":
    main()
