#!/bin/bash
# 2026-12-11：改名后的变异欠账，晚上无人值守跑。
# 用 caffeinate -i 防止跑批期间系统空闲睡眠；日志在 data/work/mutation_debt/。
set -u
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
cd /Users/fangyi/demo/synapse-dict || exit 1
mkdir -p data/work/mutation_debt
LOG=data/work/mutation_debt/run-$(date +%Y%m%d-%H%M%S).log
{
  echo "=== start $(date '+%F %T') ==="
  echo "host=$(hostname) pwd=$(pwd)"
  caffeinate -i python3 -u scripts/mutation_stamp.py --run-owed
  echo "=== exit $? $(date '+%F %T') ==="
} >> "$LOG" 2>&1
