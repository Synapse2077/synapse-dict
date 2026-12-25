#!/usr/bin/env python3
"""阶段 1d（ko）：建 `sense_tag` —— 把义项标签归桶（照 ja）。2026-12-25。

═══ 为什么现在才做 ═══
`sense_tag` 表从建库起就有（schema 同 ja：sense_id / kind / value），但 ko 一直 0 行；
`korean.ts` 不读它、`KoreanEntryView` 也不渲染标签片。用户看到 `네코` 的释义
`（历史）埃及第26王朝的法老` 问「为什么不是历史标签」——查下来两层来源都没接：
  · `sense_src.raw_tags`：可见义项 9,862 条带标签（如 `historical` 509、`figuratively` 453）
  · `ko-edition` 释义开头的括注：908 条（`(역사)` 39、`(비유)` 43、`(축구)` 28…）

═══ 判据（与 ja `build_sense_tags.py` 同形）═══
1. 只看可见义项（`sense.hidden=0`）；`sense_src` 只认已认领到 `sense_id` 的行。
2. `raw_tags` 过显式允许表归五桶：register / region / usage / grammar / topic。
   **桶外不兜底**，逐条落 `data/work/ko/sense_tags_dropped.tsv`（带原因）。
3. `ko-edition` 开头的括注解析成同样的桶（`(역사)`→register/historical、
   `(축구)`→topic/soccer）。复合括注按逗号拆开各自映射。
   规则/脚本标签（hangeul / hanja / Yale / error-*）、元话语（usually…）丢弃。
4. 同一个 (sense_id, kind, value) 去重；不制造重复。
5. 值用规范键（raw_tags 原词；paren 过显式映射），展示层只维护中文映射表。
   ⚠️ `Sino-Korean` / `traditional` / 城市名等判不准的标签**不硬猜**，进 ledger。

跑（在仓库根）：
    python3 -u ko/pipeline/build_sense_tags.py
    python3 -u ko/pipeline/build_sense_tags.py --apply
"""
import argparse
import collections
import json
import pathlib as _pl
import re
import sqlite3
import sys

_sys = sys
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent.parent))

import dbtool
import paths

LEDGER = paths.WORK / "sense_tags_dropped.tsv"

# ── 归桶表 ────────────────────────────────────────────────────────────────
REGISTER = {
    'historical', 'dated', 'slang', 'derogatory', 'colloquial', 'Internet',
    'literary', 'rare', 'formal', 'neologism', 'vulgar', 'archaic', 'uncommon',
    'obsolete', 'informal', 'humorous', 'offensive', 'euphemistic', 'childish',
    'poetic', 'proscribed', 'slur', 'humble', 'honorific', 'polite', 'endearing',
    'nonstandard', 'common', 'standard', 'familiar', 'impolite', 'sarcastic',
    'ironic', 'excessive', 'jargon', 'Leet', 'bureaucratese', 'modern', 'ethnic',
    'misspelling', 'pejorative', 'rhetoric',
}
REGION = {
    'North-Korea', 'South-Korea', 'South-Korean', 'dialectal', 'Gyeongsang',
    'Jeolla', 'Yukjin', 'Yanbian', 'Hamgyong', 'Gangwon', 'Seoul', 'Northern',
    'Southern', 'Southwestern', 'Eastern', 'Southeastern', 'South', 'North',
    'Busan', 'China', 'Russia', 'Japan', 'Koryo-mar', 'Harbin', 'Dandong',
    'Shenyang', 'Taiwan', 'Canada', 'Ontario', 'Yukon', 'US', 'UK', 'Jeju',
    'Chungcheong', 'Ulsan',
}
TOPIC = {
    'Chinese', 'Greek', 'Judaism', 'Roman', 'Hinduism', 'Norse', 'Egyptian',
    'Nazism', 'Biblical', 'Marxism', 'anatomy', 'rhetoric', 'Buddhism',
    'Christianity', 'Islam', 'Shinto', 'Confucianism', 'Tao',
}
GRAMMAR = {
    'transitive', 'intransitive', 'morpheme', 'irregular', 'attributive',
    'dependent', 'contraction', 'in-compounds', 'auxiliary', 'numeral',
    'frequentative', 'ergative', 'defective', 'positive', 'perfect', 'past',
    'future', 'causative', 'demonstrative', 'pronoun', 'adverbial', 'plural',
    'noun', 'verb', 'particle', 'accusative', 'adnominal', 'imperative',
    'suffix', 'adjectival', 'infinitive', 'with-negation', 'comparative',
    'gender-neutral', 'participle', 'present', 'passive', 'reflexive',
    'continuative', 'copulative', 'adjective', 'interjection', 'article',
    'definite', 'nominative', 'potential', 'gerund', 'active', 'phrasal',
    'adverb', 'superlative', 'imperfect', 'dative', 'ablative', 'ordinal',
    'counter', 'in-plural', 'letter', 'place', 'term-of-address', 'initialism',
    'abbreviation', 'surname', 'interjection', 'acronym', 'clipping',
    'negative', 'interrogative', 'feminine', 'masculine', 'collective',
    'diminutive', 'first-person', 'second-person', 'third-person', 'singular',
    'determiner', 'ambitransitive', 'affirmative', 'proper-noun',
}
USAGE = {
    'figuratively', 'broadly', 'literally', 'idiomatic', 'onomatopoeic',
    'ideophonic', 'metonymically', 'metaphoric', 'emphatic', 'specific',
}
BUCKETS = [(REGISTER, 'register'), (REGION, 'region'), (TOPIC, 'topic'),
           (GRAMMAR, 'grammar'), (USAGE, 'usage')]

# 元话语 / 源头报错 / 表记系统：不是义项怎么用
DROP = {
    'usually': '元话语', 'especially': '元话语', 'often': '元话语', 'also': '元话语',
    'sometimes': '元话语', 'specifically': '元话语', 'possibly': '元话语',
    'including': '元话语', 'mainly': '元话语', 'mildly': '元话语',
    'historic': '判不准', 'traditional': '判不准', 'Sino-Korean': '构词来源',
    'hangeul': '表记系统', 'hanja': '表记系统', 'eumhun': '表记系统',
    'Yale': '表记系统', 'revised-jeon': '表记系统', 'revised': '表记系统',
    'ateji': '表记系统', 'hiragana': '表记系统', 'character': '表记系统',
    'SK-Standard': '判不准', '-i': '判不准', '-na': '判不准',
    'material': '判不准', 'physical': '判不准',
    'general': '判不准', 'subjective': '判不准', 'objective': '判不准',
    'indeterminate': '判不准', 'indirect': '判不准', 'discourse': '判不准',
    'in-certain-phrases': '判不准',
}

# ── ko-edition 释义开头的括注 → 规范 (kind, value) ────────────────────────
# 只收**真的类别词**；描述性括注（`일부 명사에 붙어` 等）不再当标签，落 ledger。
PAREN_MAP = {
    '역사': [('register', 'historical')],
    '비유': [('usage', 'figuratively')],
    '비유적': [('usage', 'figuratively')],
    '비유적으로': [('usage', 'figuratively')],
    '속어': [('register', 'slang')], '속되게': [('register', 'slang')],
    '은어': [('register', 'slang')], '여성속어': [('register', 'slang')],
    '건설현장속어': [('register', 'slang')],
    '북한말': [('region', 'North-Korea')], '북한어': [('region', 'North-Korea')],
    '문화어': [('region', 'North-Korea')], '조선어': [('region', 'North-Korea')],
    '북한 속담': [('region', 'North-Korea')],
    '중국 조선말': [('region', 'China')],
    '비표준어': [('register', 'nonstandard')], '비규범 표기': [('register', 'nonstandard')],
    '고어': [('register', 'archaic')], '옛말': [('register', 'archaic')],
    '예스러운 표현으로': [('register', 'archaic')],
    '폐어': [('register', 'obsolete')], '신조어': [('register', 'neologism')],
    '문어체': [('register', 'literary')], '구식': [('register', 'dated')],
    '완곡': [('register', 'euphemistic')], '완곡적으로': [('register', 'euphemistic')],
    '비하': [('register', 'derogatory')], '못마땅': [('register', 'derogatory')],
    '반어법': [('register', 'ironic')], '격식': [('register', 'formal')],
    '비격식': [('register', 'informal')],
    '사자성어': [('usage', 'four-character-idiom')],
    '한자성어': [('usage', 'four-character-idiom')],
    '고사성어': [('usage', 'four-character-idiom')],
    '제주 방언': [('region', 'Jeju')], '제주': [('region', 'Jeju')],
    '경상도 사투리': [('region', 'Gyeongsang')],
    '전라 방언': [('region', 'Jeolla')], '전라도': [('region', 'Jeolla')],
    '전라': [('region', 'Jeolla')],
    '충청도 방언': [('region', 'Chungcheong')],
    '동남 방언': [('region', 'Gyeongsang')],
    '경남 방언': [('region', 'Gyeongsang')],
    '울산 사투리': [('region', 'Ulsan')], '부산': [('region', 'Busan')],
    '북쪽에서': [('region', 'Northern')], '남쪽에서': [('region', 'Southern')],
    '중앙아시아': [('region', 'Koryo-mar')],
    '언어': [('topic', 'language')], '문법': [('topic', 'grammar')],
    '언어학': [('topic', 'linguistics')], '의미론': [('topic', 'semantics')],
    '수학': [('topic', 'mathematics')], '축구': [('topic', 'soccer')],
    '권투': [('topic', 'boxing')], '배구': [('topic', 'volleyball')],
    '육상': [('topic', 'athletics')], '수영': [('topic', 'swimming')],
    '음악': [('topic', 'music')], '체조': [('topic', 'gymnastics')],
    '의학': [('topic', 'medicine')], '법률': [('topic', 'law')],
    '농구': [('topic', 'basketball')], '씨름': [('topic', 'wrestling')],
    '음식': [('topic', 'food')], '운동': [('topic', 'sports')],
    '당구': [('topic', 'billiards')], '정치': [('topic', 'politics')],
    '레슬링': [('topic', 'wrestling')], '군사': [('topic', 'military')],
    '지리': [('topic', 'geography')], '식물': [('topic', 'botany')],
    '물리': [('topic', 'physics')], '종교': [('topic', 'religion')],
    '문학': [('topic', 'literature')], '기독교': [('topic', 'Christianity')],
    '건축': [('topic', 'architecture')], '역도': [('topic', 'weightlifting')],
    '탁구': [('topic', 'table-tennis')], '경제': [('topic', 'economics')],
    '철학': [('topic', 'philosophy')], '기상학': [('topic', 'meteorology')],
    '기상': [('topic', 'meteorology')], '법': [('topic', 'law')],
    '성리학': [('topic', 'Neo-Confucianism')],
    '가톨릭': [('topic', 'Catholicism')], '카톨릭': [('topic', 'Catholicism')],
    '경제학': [('topic', 'economics')], '컴퓨터': [('topic', 'computer')],
    '야구': [('topic', 'baseball')], '선박': [('topic', 'shipping')],
    '테니스': [('topic', 'tennis')], '궁도': [('topic', 'archery')],
    '구기': [('topic', 'sports')], '핸드볼': [('topic', 'handball')],
    '사격': [('topic', 'shooting')], '기계체조': [('topic', 'gymnastics')],
    '필드하키': [('topic', 'field-hockey')], '농업': [('topic', 'agriculture')],
    '한의학': [('topic', 'Korean-medicine')], '생물': [('topic', 'biology')],
    '화학': [('topic', 'chemistry')], '교통': [('topic', 'transport')],
    '요리': [('topic', 'cooking')], '전기': [('topic', 'electricity')],
    '동물': [('topic', 'animals')], '국제법': [('topic', 'international-law')],
    '경영': [('topic', 'management')], '생물학': [('topic', 'biology')],
    '교육': [('topic', 'education')], '심리': [('topic', 'psychology')],
    '미술': [('topic', 'art')], '한의': [('topic', 'Korean-medicine')],
    '천문': [('topic', 'astronomy')], '양궁': [('topic', 'archery')],
    '리듬체조': [('topic', 'gymnastics')], '스키': [('topic', 'skiing')],
    '카누': [('topic', 'canoeing')], '클라이밍': [('topic', 'climbing')],
    '원예': [('topic', 'gardening')], '등산': [('topic', 'mountaineering')],
    '태권도': [('topic', 'taekwondo')], '격투기': [('topic', 'martial-arts')],
    '빙상': [('topic', 'skating')], '인터넷 밈': [('topic', 'internet-meme')],
    '바둑': [('topic', 'go')], '회계': [('topic', 'accounting')],
    '지구': [('topic', 'earth-science')], '약학': [('topic', 'pharmacy')],
    '물리학': [('topic', 'physics')], '사회': [('topic', 'society')],
    '논리': [('topic', 'logic')], '기계': [('topic', 'machinery')],
    '연극': [('topic', 'theatre')], '영화': [('topic', 'film')],
    '방송': [('topic', 'broadcasting')], '통계': [('topic', 'statistics')],
    '건설': [('topic', 'construction')], '침구': [('topic', 'acupuncture')],
    '토목': [('topic', 'civil-engineering')], '기하학': [('topic', 'geometry')],
    '생태학': [('topic', 'ecology')], '스포츠': [('topic', 'sports')],
    '세무': [('topic', 'taxation')], '자동차': [('topic', 'automobile')],
    '금융': [('topic', 'finance')], 'BDSM': [('topic', 'BDSM')],
    '트위터': [('topic', 'Twitter')], '레즈비언': [('topic', 'lesbian')],
    '매춘': [('topic', 'prostitution')], '요리': [('topic', 'cooking')],
    '불교': [('topic', 'Buddhism')], '로마 신화': [('topic', 'Roman')],
    '인터넷': [('register', 'Internet')], '인터넷 밈': [('topic', 'internet-meme')],
    '인명': [('topic', 'personal-name')], '명사': [('grammar', 'noun')],
    '럭비': [('topic', 'rugby')], '궁술': [('topic', 'archery')],
    '배드민턴': [('topic', 'badminton')], '크리켓': [('topic', 'cricket')],
    '승마': [('topic', 'equestrianism')], '무용': [('topic', 'dance')],
    '바둑 용어': [('topic', 'go')], '기하학에서': [('topic', 'geometry')],
    '고유 명사': [('grammar', 'proper-noun')],
    '드물게': [('register', 'rare')],
    '주로 존대의 의미로': [('register', 'honorific')],
    '타이완': [('region', 'Taiwan')],
}


ALIAS = {
    'regional': ('region', 'dialectal'),
    'historic': ('register', 'historical'),
}


def canon_tag(tag):
    """raw_tag → (kind, value) 或 None（落 ledger）。"""
    t = (tag or '').strip()
    if not t:
        return None
    if t in ALIAS:
        return ALIAS[t]
    if t in DROP or t.startswith('error-'):
        return None
    for bag, kind in BUCKETS:
        if t in bag:
            return (kind, t)
    return None


def parse_paren(text):
    """ko-edition 释义开头的 `(...)` → (原始括注串, [tags])。"""
    m = re.match(r'^\s*[\(（]([^\)）]{1,40})[\)）]', text or '')
    if not m:
        return None, []
    raw = m.group(1).strip()
    tags, unknown = [], []
    for part in re.split(r'\s*[,，]\s*', raw):
        part = part.strip()
        if not part:
            continue
        mapped = PAREN_MAP.get(part)
        if mapped:
            tags.extend(mapped)
        else:
            unknown.append(part)
    return raw, (tags, unknown)


SOURCE_LANG = {'Japanese', 'Russian', 'Tibetan', 'Min'}
PLACE_TAG = {
    'Iran', 'Oryol', 'Aruba', 'Baku', 'Bangkok', 'Beijing', 'Bogota', 'Bulgaria',
    'Changchun', 'Hanoi', 'India', 'Indonesia', 'Jinan', 'Kabul', 'Kenya',
    'Kunming', 'Nanchang', 'Nanjing', 'Nanning', 'Nepal', 'Ningbo', 'Panama',
    'Peru', 'Sandu', 'Santiago', 'Surinam', 'Taipei', 'Uganda', 'Yemen',
    'Siba', 'Western', 'Central', 'Middle',
}


def collect(con):
    """→ (rows [(sense_id, kind, value)], ledger Counter[(src, raw, reason)])."""
    rows = set()
    ledger = collections.Counter()
    # 1) raw_tags（已认领到可见 sense 的 sense_src）
    for sense_id, raw, src in con.execute(
            "SELECT s.id, ss.raw_tags, ss.src FROM sense_src ss"
            " JOIN sense s ON s.id = ss.sense_id"
            " WHERE s.hidden = 0 AND ss.raw_tags IS NOT NULL AND ss.raw_tags != ''"):
        try:
            tags = json.loads(raw)
        except ValueError:
            continue
        for t in tags:
            res = canon_tag(t)
            if res:
                rows.add((sense_id, res[0], res[1]))
            else:
                reason = DROP.get(t, 'error-tag' if str(t).startswith('error-') else '桶外')
                if reason == '桶外':
                    if t in SOURCE_LANG:
                        reason = '来源语言（非标签）'
                    elif t in PLACE_TAG:
                        reason = '词义所指地名（非使用地区）'
                    else:
                        reason = '判不准'
                ledger[(src, t, reason)] += 1
    # 2) ko-edition 释义开头括注（只认可见 sense）
    for sense_id, text in con.execute(
            "SELECT ss.sense_id, ss.text FROM sense_src ss"
            " JOIN sense s ON s.id = ss.sense_id"
            " WHERE s.hidden = 0 AND ss.src = 'ko-edition'"
            " AND (substr(ss.text,1,1)='(' OR substr(ss.text,1,1)='（')"):
        raw, res = parse_paren(text)
        if not raw:
            continue
        tags, unknown = res
        for kind, value in tags:
            rows.add((sense_id, kind, value))
        for u in unknown:
            if u.startswith('학명'):
                reason = '学名（非标签）'
            elif any(k in u for k in ('붙어', '붙여', '쓰여', '쓰이는', '뒤에', '앞에',
                                       '따위', '꼴로', '구성', '때는', '에서',
                                       '으로', '관계', '기준', '사람', '물건',
                                       '동물', '식물', '상황', '표정', '재산',
                                       '어떤', '일부', '몇몇', '주로', '흔히',
                                       '모양', '정도', '동작', '상태', '수량')):
                reason = '句法/用法描述（非标签）'
            elif u in ('뜻',):
                reason = '释义补充（非标签）'
            else:
                reason = '括注未映射'
            ledger[('ko-edition:paren', u, reason)] += 1
    return sorted(rows), ledger


def write_ledger(ledger):
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    with open(LEDGER, 'w', encoding='utf-8') as f:
        f.write('src\ttag\treason\tcount\n')
        for (src, tag, reason), n in sorted(ledger.items(), key=lambda x: (-x[1], x[0])):
            f.write(f'{src}\t{tag}\t{reason}\t{n}\n')


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--apply', action='store_true')
    args = a.parse_args()
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    rows, ledger = collect(con)
    before = con.execute('SELECT COUNT(*) FROM sense_tag').fetchone()[0]
    n_by_kind = collections.Counter(k for _, k, _ in rows)
    n_by_value = collections.Counter((k, v) for _, k, v in rows)
    n_sense = len({sid for sid, _, _ in rows})
    print('■ sense_tag 现有 %s 行；本次生成 %s 行（%s 个义项）'
          % (format(before, ','), format(len(rows), ','), format(n_sense, ',')))
    print('   按桶：%s' % dict(n_by_kind))
    print('   Top 值：%s'
          % ', '.join('%s/%s=%d' % (k, v, n) for (k, v), n in n_by_value.most_common(15)))
    print('   ledger：%s 条（%s 个不同 raw）→ %s'
          % (sum(ledger.values()), len(ledger), LEDGER))
    print('   Top 桶外：')
    for (src, tag, reason), n in ledger.most_common(20):
        print('     %-22s %-28s %-10s %d' % (src, tag, reason, n))
    con.close()
    if not args.apply:
        write_ledger(ledger)
        print('\n（干跑；ledger 已写。确认后 --apply）')
        return
    if len(rows) == 0:
        print('■ 没有可写的行')
        return
    with dbtool.session('ko-sense-tags', expect={'#sense_tag': len(rows) - before},
                        small=len(rows) + 200) as s:
        s.execute('DELETE FROM sense_tag WHERE sense_id IS NOT NULL')
        s.executemany('INSERT INTO sense_tag (sense_id, kind, value) VALUES (?,?,?)',
                      rows)
    write_ledger(ledger)

    print('\n═══ 写后回核（从库里重算）═══')
    con = sqlite3.connect('file:%s?mode=ro' % paths.DB, uri=True)
    q = lambda sql: con.execute(sql).fetchone()[0]
    checks = [
        ('sense_tag 总行数', q('SELECT COUNT(*) FROM sense_tag'), len(rows)),
        ('悬空 sense_id', q('SELECT COUNT(*) FROM sense_tag t LEFT JOIN sense s ON s.id=t.sense_id WHERE s.id IS NULL'), 0),
        ('可见义项外', q('SELECT COUNT(*) FROM sense_tag t JOIN sense s ON s.id=t.sense_id WHERE s.hidden!=0'), 0),
        ('kind 五桶内', q("SELECT COUNT(*) FROM sense_tag WHERE kind NOT IN ('topic','register','region','grammar','usage')"), 0),
        ('历史标签可见 count', q("SELECT COUNT(*) FROM sense_tag WHERE kind='register' AND value='historical'"), sum(1 for _, k, v in rows if (k, v) == ('register', 'historical'))),
        ('네코 历史标签', q("SELECT COUNT(*) FROM sense_tag t JOIN sense s ON s.id=t.sense_id JOIN dict d ON d.id=s.word_id WHERE d.word='네코' AND t.kind='register' AND t.value='historical'"), 1),
        ('佛教 标签', q("SELECT COUNT(*) FROM sense_tag WHERE kind='topic' AND value='Buddhism'"), sum(1 for _, k, v in rows if (k, v) == ('topic', 'Buddhism'))),
    ]
    ok = True
    for name, got, want in checks:
        good = got == want
        ok &= good
        print('   %s %-26s %s（期望 %s）'
              % ('✅' if good else '🔴', name, got, want))
    con.close()
    if not ok:
        raise SystemExit('🔴 回核对不上')


if __name__ == '__main__':
    main()
