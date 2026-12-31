#!/usr/bin/env python3
"""ru-crit-29 同步：`sense_tag` 的 entry 级行标签只保留词级来源，去掉并各义项 tags 的复制。2026-12-31。

    python3 -u ru/fixes/sync_entry_grammar_rows.py            # 干跑（重放 sense_layer.collect）
    python3 -u ru/fixes/sync_entry_grammar_rows.py --apply    # 写库（small undo）

只动 `src <> 'zh-gloss-tag'` 的行；模型中文转出的标签保留不动。
同时更新 `data/work/ru/stage5a_sense_stats.json` 的 r11_landed / r11_skipped / rule_ver。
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
from pipeline import sense_layer as SL                          # noqa: E402

TAG_SRC = "zh-gloss-tag"
STATS = paths.WORK / "stage5a_sense_stats.json"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    ev, senses, glosses, tags, st = SL.collect(con, verbose=False)
    want = {(sid, k, v): src for sid, k, v, src in tags}
    have = {}
    for rid, sid, k, v, src in con.execute(
            "SELECT id, sense_id, kind, value, src FROM sense_tag WHERE src<>?", (TAG_SRC,)):
        key = (sid, k, v)
        if key in have:
            raise SystemExit("重复 key %r" % (key,))
        have[key] = (rid, src)
    con.close()
    upd = [(want[k], have[k][0]) for k in want if k in have and have[k][1] != want[k]]
    dele = [have[k][0] for k in have if k not in want]
    ins = [(k[0], k[1], k[2], src) for k, src in want.items() if k not in have]
    print("■ 源行现在 %s / 想要 %s；改 src %s ／ 删 %s ／ 插 %s"
          % (len(have), len(want), len(upd), len(dele), len(ins)))
    print("   删掉的按原 src 前 10：%s" % collections.Counter(
        s for k, (rid, s) in have.items() if k not in want).most_common(10))
    print("   改 src 的类型前 10：%s" % collections.Counter(
        "%s→%s" % (have[k][1], want[k]) for k in want if k in have and have[k][1] != want[k]).most_common(10))
    if not a.apply:
        print("(未加 --apply，不写库)")
        return 0
    delta = len(ins) - len(dele)
    with dbtool.session("ru-sync-entry-grammar-rows",
                        expect={"#sense_tag": delta}, invalidates=["sense"],
                        small=max(len(upd) + len(dele), 1000)) as s:
        s.executemany("UPDATE sense_tag SET src=? WHERE id=?", upd)
        s.executemany("DELETE FROM sense_tag WHERE id=?", [(i,) for i in dele])
        s.executemany("INSERT INTO sense_tag(sense_id,kind,value,src) VALUES (?,?,?,?)", ins)
    old = json.loads(STATS.read_text("utf-8"))
    old["r11_landed"] = dict(st["r11_landed"])
    old["r11_skipped"] = dict(st["r11_skipped"])
    old["rule_ver"] = "ru-crit-29"
    STATS.write_text(json.dumps(old, ensure_ascii=False, indent=1), encoding="utf-8")
    print("■ 已同步；stats 更新 r11 计数")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
