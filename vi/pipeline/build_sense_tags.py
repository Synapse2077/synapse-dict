#!/usr/bin/env python3
"""义项标签层（vi，2026-12-26，照 ja/ko `build_sense_tags.py`）。

═══ 为什么现在才做 ═══
`sense_tag` 表从阶段 0 就建了，但一直 0 行 —— `vietnamese.ts` 不读、视图不渲染。
vi 的 `sense_src` **没有 `raw_tags` 列**（ko 的主源是它），所以这里换一个源头：
判定层各版释义**开头的括注**（`sense_src.text` 以 `(`/`（` 开头的行，2,198 条可见），
其中 1,880 条来自越南文版、219 条中文版、99 条英文版。

═══ 判据（与 ko/ja 同形）═══
1. 只看可见义项（`sense.hidden=0`）；`sense_src` 只认 `sense_id IS NOT NULL` 的行。
2. 只解析开头的第一个括注，按 `,`/`，` 拆成多个标签。
3. 标签过显式映射表归五桶：register / region / usage / grammar / topic。
   **桶外不兜底**，逐条落 `data/work/vi/sense_tags_dropped.tsv`（带原因）。
4. 同一个 (sense_id, bucket, value) 去重。
5. 值统一用英文规范键（与 ja/ko/全局标签表同一套），展示层只维护中文映射表。

用法（在仓库根）：
    python3 -u vi/pipeline/build_sense_tags.py
    python3 -u vi/pipeline/build_sense_tags.py --apply
"""
import argparse
import collections
import re
import sqlite3
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import dbtool   # noqa: E402
import paths    # noqa: E402

LEDGER = paths.WORK / "sense_tags_dropped.tsv"

# ── 显式映射：源标签（lower + NFC）→ [(bucket, value)] ────────────────────
MAP = {
    # ── register（语域 / 年代 / 态度）──
    'thông tục': [('register', 'colloquial')],
    'khẩu ngữ': [('register', 'colloquial')],
    'lóng': [('register', 'slang')],
    'lón': [('register', 'slang')],
    'từ lóng': [('register', 'slang')],
    'từ lóng internet': [('register', 'Internet')],
    'tiếng lóng': [('register', 'slang')],
    'lỗi thời': [('register', 'dated')],
    'từ cũ': [('register', 'dated')],
    'cũ': [('register', 'dated')],
    'từ cổ': [('register', 'archaic')],
    'cổ': [('register', 'archaic')],
    'cổ xưa': [('register', 'archaic')],
    'không còn dùng': [('register', 'obsolete')],
    'hiếm': [('register', 'rare')],
    'ít dùng': [('register', 'rare')],
    'không phổ biến': [('register', 'uncommon')],
    'phương ngữ': [('register', 'dialectal')],
    'địa phương': [('register', 'dialectal')],
    'từ địa phương': [('register', 'dialectal')],
    'văn chương': [('register', 'literary')],
    'từ ngữ lịch sử': [('register', 'historical')],
    'trang trọng': [('register', 'formal')],
    'không trang trọng': [('register', 'informal')],
    'hài hước': [('register', 'humorous')],
    'từ mới': [('register', 'neologism')],
    'nghĩa xấu': [('register', 'derogatory')],
    'xúc phạm': [('register', 'offensive')],
    'thô tục': [('register', 'vulgar')],
    'tục tĩu': [('register', 'vulgar')],
    'tục': [('register', 'vulgar')],
    'uyển ngữ': [('register', 'euphemistic')],
    'mỉa mai': [('register', 'ironic')],
    'thân mật': [('register', 'familiar')],
    'kính ngữ': [('register', 'honorific')],
    'hiện đại': [('register', 'modern')],
    'trẻ con': [('register', 'childish')],
    'dùng trong giới trẻ': [('register', 'slang')],
    # ── usage（用法 / 语义引申）──
    'nghĩa bóng': [('usage', 'figuratively')],
    'bóng': [('usage', 'figuratively')],
    'nghĩa đen': [('usage', 'literally')],
    'đen': [('usage', 'literally')],
    'nghĩa mở rộng': [('usage', 'by-extension')],
    'nghĩa lóng': [('register', 'slang')],
    'thành ngữ tính': [('usage', 'idiomatic')],
    'kết hợp hạn chế': [('usage', 'restricted')],
    'thường viết hoa': [('usage', 'usually-capitalized')],
    # ── grammar（语法 / 词类）──
    'nội động từ': [('grammar', 'intransitive')],
    'ngoại động từ': [('grammar', 'transitive')],
    'từ láy': [('grammar', 'reduplicative')],
    # ── region（地区 / 方言点）──
    'nam bộ': [('region', 'Southern')],
    'nam việt nam': [('region', 'Southern')],
    'miền nam': [('region', 'Southern')],
    'miền nam việt nam': [('region', 'Southern')],
    'phương ngữ nam bộ': [('region', 'Southern')],
    'trung bộ': [('region', 'Central')],
    'miền trung': [('region', 'Central')],
    'bắc trung bộ': [('region', 'North-Central')],
    'phương ngữ nam trung bộ': [('region', 'Southern-Central')],
    'chủ yếu là nam việt nam': [('region', 'Southern')],
    'quảng nam': [('region', 'Quang-Nam')],
    'nghệ an': [('region', 'Nghe-An')],
    'mường': [('region', 'Muong')],
    'northern vietnam': [('region', 'Northern')],
    'central vietnam': [('region', 'Central')],
    'southern vietnam': [('region', 'Southern')],
    # ── topic（领域）──
    'phật giáo': [('topic', 'Buddhism')],
    'ngôn ngữ học': [('topic', 'linguistics')],
    'toán học': [('topic', 'mathematics')],
    'toán': [('topic', 'mathematics')],
    'quân sự': [('topic', 'military')],
    'hóa học': [('topic', 'chemistry')],
    'sinh học': [('topic', 'biology')],
    'xã hội học': [('topic', 'sociology')],
    'vật lý học': [('topic', 'physics')],
    'vật lý': [('topic', 'physics')],
    'địa lý học': [('topic', 'geography')],
    'y học': [('topic', 'medicine')],
    'thực vật học': [('topic', 'botany')],
    'động vật học': [('topic', 'zoology')],
    'động vật': [('topic', 'animals')],
    'giáo dục': [('topic', 'education')],
    'kỹ thuật': [('topic', 'engineering')],
    'nghệ thuật': [('topic', 'art')],
    'chính trị': [('topic', 'politics')],
    'máy tính': [('topic', 'computing')],
    'tin học': [('topic', 'computing')],
    'âm vị học': [('topic', 'phonology')],
    'lập trình': [('topic', 'programming')],
    'võ thuật': [('topic', 'martial-arts')],
    'giải phẫu học': [('topic', 'anatomy')],
    'ung thư học': [('topic', 'oncology')],
    'miễn dịch học': [('topic', 'immunology')],
    'nấu ăn': [('topic', 'cooking')],
    'trò chơi': [('topic', 'games')],
    'trò chơi bằng tay': [('topic', 'games')],
    'trò chơi bài': [('topic', 'card-games')],
    'trò chơi với bàn cờ': [('topic', 'board-games')],
    'cây cối': [('topic', 'plants')],
    'tình dục': [('topic', 'sex')],
    # ── 英文版括注（99 条）──
    'pathology': [('topic', 'pathology')],
    'historical': [('register', 'historical')],
    'biblical': [('topic', 'Biblical')],
    'anatomy': [('topic', 'anatomy')],
    'cardiology': [('topic', 'cardiology')],
    'literary': [('register', 'literary')],
    'taxonomy': [('topic', 'taxonomy')],
    'transitive': [('grammar', 'transitive')],
    'inorganic chemistry': [('topic', 'inorganic-chemistry')],
    'computer science': [('topic', 'computing')],
    'colloquial': [('register', 'colloquial')],
    'dated': [('register', 'dated')],
    'uncommon': [('register', 'uncommon')],
    'idiomatic': [('usage', 'idiomatic')],
    'non-standard': [('register', 'nonstandard')],
    'viral': [('topic', 'virology')],
    'socialism': [('topic', 'socialism')],
    # ── 中文版括注（219 条）──
    '俗': [('register', 'colloquial')],
    '量词': [('grammar', 'counter')],
    '语气词': [('grammar', 'particle')],
    '感叹词': [('grammar', 'interjection')],
    '方': [('register', 'dialectal')],
    '旧': [('register', 'dated')],
    '旧称': [('register', 'dated')],
    '贬': [('register', 'derogatory')],
    '亲昵': [('register', 'endearing')],
    '医': [('topic', 'medicine')],
    '非正式': [('register', 'informal')],
    '正式': [('register', 'formal')],
    '动物': [('topic', 'animals')],
    '食物': [('topic', 'food')],
    '食品': [('topic', 'food')],
    '字母': [('grammar', 'letter')],
    '军事': [('topic', 'military')],
    '植物': [('topic', 'botany')],
    '植': [('topic', 'botany')],
    '電腦': [('topic', 'computing')],
    '南部語': [('region', 'Southern')],
    '中部语': [('region', 'Central')],
    '人': [('grammar', 'person')],
}

# 元话语 / 判不准 / 句法描述：不是义项怎么用
DROP_REASONS = {
    'xem từ nguyên 1': '交叉引用（非标签）',
    'xem từ nguyên 2': '交叉引用（非标签）',
    'phường ~': '词形注记（非标签）',
    'xã ～': '词形注记（非标签）',
    'quận ～': '词形注记（非标签）',
    'huyện ～': '词形注记（非标签）',
    'bệnh ~': '词形注记（非标签）',
    'chim ~': '词形注记（非标签）',
    'cá ~': '词形注记（非标签）',
    'văn hoá ～': '词形注记（非标签）',
    'doing something': '句法描述（非标签）',
    'by extension': '用法描述（非标签）',
    'of a ball': '句法描述（非标签）',
    'of fire': '句法描述（非标签）',
    'before verb': '句法描述（非标签）',
    'of a month': '句法描述（非标签）',
    'you': '句法描述（非标签）',
    'not': '句法描述（非标签）',
    'thuộc': '用法标记（非标签）',
    'phái sinh': '判不准',
}

PAREN_RE = re.compile(r'^\s*[\(（]([^\)）]{1,120})[\)）]')
DROP_ALWAYS = {'xem từ nguyên 1', 'xem từ nguyên 2'}


def norm_tag(t):
    return unicodedata.normalize('NFC', t).strip().lower()


def parse_paren(text):
    m = PAREN_RE.match(text or '')
    if not m:
        return None, []
    raw = m.group(1).strip()
    parts = [p.strip() for p in re.split(r'\s*[,，]\s*', raw) if p.strip()]
    return raw, parts


def collect(con):
    rows = set()
    ledger = collections.Counter()
    q = """SELECT ss.sense_id, ss.src, ss.text
             FROM sense_src ss JOIN sense s ON s.id = ss.sense_id
            WHERE s.hidden = 0 AND ss.sense_id IS NOT NULL
              AND (substr(ss.text,1,1)='(' OR substr(ss.text,1,1)='（')"""
    for sense_id, src, text in con.execute(q):
        raw, parts = parse_paren(text)
        if not raw:
            continue
        for p in parts:
            key = norm_tag(p)
            mapped = MAP.get(key)
            if mapped:
                for bucket, value in mapped:
                    rows.add((sense_id, bucket, value, 'paren:' + src))
            else:
                reason = DROP_REASONS.get(key)
                if reason is None:
                    if key in DROP_ALWAYS:
                        reason = DROP_REASONS.get(key, '交叉引用（非标签）')
                    elif re.search(r'\d', key) and len(key) <= 12:
                        reason = '数字/年份（非标签）'
                    else:
                        reason = '判不准'
                ledger[(src, p, reason)] += 1
    return sorted(rows), ledger


def write_ledger(ledger):
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    with open(LEDGER, 'w', encoding='utf-8') as f:
        f.write('src\ttag\treason\tcount\n')
        for (src, tag, reason), n in sorted(ledger.items(), key=lambda x: (-x[1], x[0])):
            f.write(f'{src}\t{tag}\t{reason}\t{n}\n')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    a = ap.parse_args()
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    rows, ledger = collect(con)
    before = con.execute('SELECT COUNT(*) FROM sense_tag').fetchone()[0]
    by_bucket = collections.Counter(b for _, b, _, _ in rows)
    by_val = collections.Counter((b, v) for _, b, v, _ in rows)
    n_sense = len({sid for sid, _, _, _ in rows})
    print('■ sense_tag 现有 %s 行；本次生成 %s 行（%s 个义项）'
          % (format(before, ','), format(len(rows), ','), format(n_sense, ',')))
    print('   按桶：%s' % dict(by_bucket))
    print('   按值（%d 种）：%s'
          % (len(by_val), ', '.join('%s/%s=%d' % (b, v, n)
                                    for (b, v), n in by_val.most_common(30))))
    print('   ledger：%s 条（%s 个不同 raw）→ %s'
          % (sum(ledger.values()), len(ledger), LEDGER))
    for (src, tag, reason), n in ledger.most_common(20):
        print('      %5d  [%s] %s  (%s)' % (n, src, tag, reason))
    if not a.apply:
        print('\n(未加 --apply，不写库)')
        con.close()
        return
    con.close()
    write_ledger(ledger)
    with dbtool.session('vi-build-sense-tags',
                        expect={'#sense_tag': len(rows) - before}) as s:
        s.execute('DELETE FROM sense_tag')
        s.executemany(
            'INSERT OR IGNORE INTO sense_tag(sense_id, bucket, value, src) '
            'VALUES(?,?,?,?)', rows)
    print('\n■ 已写入 %s 行' % format(len(rows), ','))


if __name__ == '__main__':
    main()
