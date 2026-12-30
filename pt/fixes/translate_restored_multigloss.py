#!/usr/bin/env python3
"""翻译 pt 多行 glosses 被去重吞掉的 1,028 条恢复义项（DeepSeek flash，关思考）。2026-12-29。

输入是 `pt/fixes/fix_multiline_gloss.py --pool` 产出的池
（`data/work/pt/multigloss_restored_pool.jsonl`，键 `id` = 源 sense 的 `src_ref`），
输出 `data/work/pt/multigloss_restored_zh.jsonl`，每行 `{"id": "<ref>", "zh": "..."}`，
再由 `fix_multiline_gloss.py --restore` 一次写库（与 sense_gloss(zh) 同批）。

提示词复用 `fill_gap_zh.SYS`（判据只许一份）。
用法（在 pt/ 目录下，需用户批准花费后）：
    python3 -u fixes/translate_restored_multigloss.py --run
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))
sys.path.insert(0, str(HERE))

import paths   # noqa: E402
import ds_batch   # noqa: E402
from fill_gap_zh import SYS, CHUNK, CONC   # noqa: E402

POOL = paths.WORK / "multigloss_restored_pool.jsonl"
OUT = paths.WORK / "multigloss_restored_zh.jsonl"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", action="store_true")
    a = ap.parse_args()
    items = [json.loads(line) for line in POOL.open(encoding="utf-8")]
    batches, meta = [], []
    for i in range(0, len(items), CHUNK):
        chunk = items[i:i + CHUNK]
        batches.append({x["id"]: x for x in chunk})
        meta.append([(x["id"], x["id"]) for x in chunk])
    est = sum(len(json.dumps(b, ensure_ascii=False)) for b in batches) / 2.5
    print("■ 待译 %s 条 / %s 批（CHUNK=%d）／估输入 %.0f token"
          % (f"{len(items):,}", f"{len(batches):,}", CHUNK, est), flush=True)
    if not a.run:
        print("(干跑，加 --run 才调用模型)")
        return 0
    tok = asyncio.run(ds_batch.run(SYS, batches, meta, OUT, mode="flash",
                                   conc=CONC, every=5, thinking="disabled"))
    print("■ 实跑 token %s" % f"{tok:,}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
