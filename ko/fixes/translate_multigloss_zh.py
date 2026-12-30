#!/usr/bin/env python3
"""重译 ko 多行 glosses 合并后的 475 条中文（DeepSeek flash，关思考）。2026-12-29。

输入 `ko/fixes/fix_multiline_gloss.py --pool` 的池
（`data/work/ko/multigloss_pool.jsonl`，`id` = sense.id，`src` = 合并后的完整英文释义），
输出 `data/work/ko/multigloss_zh.jsonl`，再由
`ko/fixes/fix_multiline_gloss.py --apply --zh …` 与 en 合并一起写库。
提示词复用 `ko/pipeline/translate_glosses.SYS`（判据只许一份）与同一套控制组定题 PROBE。
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "pipeline"))

import paths      # noqa: E402
import ds_batch   # noqa: E402
from translate_glosses import SYS, PROBE, PER_BATCH  # noqa: E402

POOL = paths.WORK / "multigloss_pool.jsonl"
OUT = paths.WORK / "multigloss_zh.jsonl"
CONC = 60


def build(items):
    batches, meta = [], []
    for i in range(0, len(items), PER_BATCH):
        chunk = items[i:i + PER_BATCH]
        pay = {str(x["id"]): {"w": x["word"], "p": x["pos"], "g": x["src"]}
               for x in chunk}
        m = [(str(x["id"]), x["id"]) for x in chunk]
        ck = list(PROBE)[i // PER_BATCH % len(PROBE)]
        pay[ck] = {x: PROBE[ck][x] for x in ("w", "p", "g")}
        m.append((ck, ck))
        batches.append(pay)
        meta.append(m)
    return batches, meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", action="store_true")
    a = ap.parse_args()
    items = [json.loads(line) for line in POOL.open(encoding="utf-8")]
    batches, meta = build(items)
    est = sum(len(json.dumps(b, ensure_ascii=False)) for b in batches) / 2.5
    print("■ 待译 %s 条 / %s 批（PER_BATCH=%d）／估输入 %.0f token"
          % (f"{len(items):,}", f"{len(batches):,}", PER_BATCH, est), flush=True)
    if not a.run:
        print("(干跑，加 --run 才调用模型)")
        return 0
    tok = asyncio.run(ds_batch.run(SYS, batches, meta, OUT, mode="flash",
                                   conc=CONC, every=5, thinking="disabled"))
    print("■ 实跑 token %s" % f"{tok:,}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
