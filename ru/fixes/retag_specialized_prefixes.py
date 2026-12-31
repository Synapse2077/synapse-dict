#!/usr/bin/env python3
"""第 3 步：把 `specialized` 里**按源头前缀能确定领域**的 zh-gloss-tag 标签改回对应领域。2026-12-31。

背景：5b 把不少俄语释义开头的领域缩写压成了泛称 `〈专〉`（`topic/specialized`）。
只处理 **source 里没有 `спец.`**（即不是源头自己说的泛称）且开头缩写能识别的那批；
前缀映射用 `prompt` 已有的缩写表 + 本轮确认的补充项；`сокр.` 是固定句式不是标签（只删
误挂的 specialized）。没有前缀的 503 条与认不出的前缀保持不动。

    python3 -u ru/fixes/retag_specialized_prefixes.py          # 干跑
    python3 -u ru/fixes/retag_specialized_prefixes.py --apply  # 写库（small undo）
"""
import argparse
import collections
import re
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import dbtool                                                   # noqa: E402
import paths                                                    # noqa: E402
from pipeline import criteria                                   # noqa: E402

PREFIX = {
    'техн.': [('topic', 'engineering')],
    'проф.': [('register', 'professional')],
    'текст.': [('topic', 'textiles')],
    'металл.': [('topic', 'metallurgy')],
    'трансп.': [('topic', 'transport')],
    'полигр.': [('topic', 'printing')],
    'швейн.': [('topic', 'sewing')],
    'устар.': [('register', 'dated')],
    'неисч.': [('grammar', 'uncountable')],
    'офиц.': [('register', 'formal')],
    'адъектив.': [('grammar', 'adjective')],
    'микробиол.': [('topic', 'microbiology')],
    'собир.': [('grammar', 'collective')],
    'истор.': [('register', 'historical')],
    'научн.': [('topic', 'scientific')],
    'жарг.': [('register', 'jargon')],
    'фарм.': [('topic', 'pharmacy')],
    'столярн.': [('topic', 'carpentry')],
    'разг.': [('register', 'colloquial')],
    'рег.': [('register', 'dialectal')],
    'хим.': [('topic', 'chemistry')],
    'комп.': [('topic', 'computing')],
    'стекловарн.': [('topic', 'glassmaking')],
    'конев.': [('topic', 'equestrianism')],
    'автомоб.': [('topic', 'automotive')],
    'цирк.': [('topic', 'circus')],
    'худ.': [('topic', 'art')],
    'неодуш.': [('grammar', 'inanimate')],
    'плотн.': [('topic', 'carpentry')],
    'деревообр.': [('topic', 'carpentry')],
    'опт.': [('topic', 'optics')],
    'оккульт.': [('topic', 'occult')],
    'хореогр.': [('topic', 'dance')],
    'скорн.': [('topic', 'leatherworking')],
    'этнолог.': [('topic', 'ethnology')],
    'искусств.': [('topic', 'art')],
    'мед.': [('topic', 'medicine')],
    'нумизм.': [('topic', 'numismatics')],
    'мн.': [('grammar', 'plural')],
    'тур.': [('topic', 'tourism')],
    'морск.': [('topic', 'nautical')],
    'телеком.': [('topic', 'telecommunications')],
    'спелеол.': [('topic', 'speleology')],
    'геол.': [('topic', 'geology')],
    'канц.': [('register', 'bureaucratese')],
    'гидрол.': [('topic', 'hydrology')],
    'охотн.': [('topic', 'hunting')],
    'воен.': [('topic', 'military')],
    'радио.': [('topic', 'radio')],
    'ед.': [('grammar', 'singular')],
    'архит.': [('topic', 'architecture')],
    'кулин.': [('topic', 'cooking')],
    'космет.': [('topic', 'cosmetics')],
    'биол.': [('topic', 'biology')],
    'муз.': [('topic', 'music')],
    'книжн.': [('register', 'literary')],
    'тж.': [('usage', 'also')],
    'прогр.': [('topic', 'programming')],
    'с.-х.': [('topic', 'agriculture')],
    'физ.': [('topic', 'physics')],
    'гастрон.': [('topic', 'gastronomy')],
}
IGNORE = {'сокр.', 'пр.', 'ч.', 'преимущ.'}
TOK = re.compile(r'^(?:[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\-]*\.)'
                 r'(?:\s*,?\s*[А-Яа-яЁёA-Za-z][А-Яа-яЁёA-Za-z\-]*\.)*')
SPEC = re.compile(r'(^|[\s,(])спец\.')


def lead_tokens(txt):
    t = (txt or '').lstrip(' (')
    m = TOK.match(t)
    if not m:
        return []
    return [x for x in re.split(r'[\s,]+', m.group(0)) if x]


def plan(con):
    rows = con.execute("""
        SELECT t.id, t.sense_id, d.word, x.text
          FROM sense_tag t
          JOIN sense_src x ON x.sense_id = t.sense_id
          JOIN sense s ON s.id = t.sense_id
          JOIN dict d ON d.id = s.word_id
         WHERE t.kind = 'topic' AND t.value = 'specialized' AND t.src = 'zh-gloss-tag'
         ORDER BY t.id
    """).fetchall()
    tags_by = collections.defaultdict(set)
    for sid, k, v in con.execute("SELECT sense_id, kind, value FROM sense_tag"):
        tags_by[sid].add((k, v))
    upd, ins, dele, left = [], [], [], collections.Counter()
    unknown = collections.Counter()
    for rid, sid, w, txt in rows:
        t = txt or ''
        if SPEC.search(t[:120]):
            left['源头含 спец.'] += 1
            continue
        toks = lead_tokens(txt)
        if not toks:
            left['无开头缩写'] += 1
            continue
        desired = []
        known_any = False
        for tok in toks:
            if tok in PREFIX:
                known_any = True
                for x in PREFIX[tok]:
                    if x not in desired:
                        desired.append(x)
            elif tok in IGNORE or tok == 'сокр.':
                known_any = True
            else:
                unknown[tok] += 1
        if not known_any:
            left['前缀认不出'] += 1
            continue
        ex = set(tags_by[sid])
        ex.discard(('topic', 'specialized'))
        missing = [x for x in desired if x not in ex]
        if missing:
            upd.append((missing[0][0], missing[0][1], rid))
            for k, v in missing[1:]:
                ins.append((sid, k, v, 'zh-gloss-tag'))
        else:
            dele.append((rid,))
    return rows, upd, ins, dele, left, unknown


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows, upd, ins, dele, left, unknown = plan(con)
    con.close()
    print("■ specialized 共 %d 行" % len(rows))
    print("   → 改 kind/value %d 行；追加插入 %d 行；删掉误挂 %d 行；不动：%s"
          % (len(upd), len(ins), len(dele), dict(left)))
    print("   不动里出现的未识别前缀：%s" % dict(unknown))
    print("   新 kind/value 分布：%s"
          % dict(collections.Counter((k, v) for k, v, _ in upd)))
    if not a.apply:
        print("\n(未加 --apply，不写库)")
        return 0
    exp = {"#sense_tag": len(ins) - len(dele)}
    with dbtool.session("ru-retag-specialized-prefix", expect=exp,
                        invalidates=["sense"], small=500) as s:
        s.executemany("UPDATE sense_tag SET kind=?, value=? WHERE id=?", upd)
        s.executemany("INSERT INTO sense_tag(sense_id,kind,value,src) VALUES (?,?,?,?)", ins)
        s.executemany("DELETE FROM sense_tag WHERE id=?", dele)
    print("■ 已写库：改 %d ／ 插 %d ／ 删 %d" % (len(upd), len(ins), len(dele)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
