#!/usr/bin/env python3
"""给日语「假名日语音节」条目补中文释义（确定性模板 + 少数人工核对）。

背景（2026-12-21 用户定）：
- `translate_defs.py` 的规则 4 把「假名字形/音节说明」当元描述，模型 `zh` 返回空；
- 但 `pos` 含 `kana` 的条目本身就是假名字符，这条音节说明就是它的唯一含义，
  不应当留空；因此单独补译，并补上此前真漏掉的 35 个缺失条目里的普通词义。
- 本脚本零模型调用：405 条按固定英文模板逐段转中文，15 条特殊格式与 34 条
  历史漏翻逐条给出人工译文（`267983` 是「掛け替える 的未完成体」元描述，仍留空）。

用法：
    python3 ja/fixes/fill_kana_gloss_zh.py            # 干跑预览
    python3 ja/fixes/fill_kana_gloss_zh.py --apply    # 写库（小改动前像撤销）
"""
import argparse
import re
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import dbtool  # noqa: E402
import paths    # noqa: E402

SRC_KANA = "template:kana-zh"
SRC_MANUAL = "manual:gap-zh"

ORD = {
    "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5,
    "sixth": 6, "seventh": 7, "eighth": 8, "ninth": 9, "tenth": 10,
    "eleventh": 11, "twelfth": 12, "thirteenth": 13, "fourteenth": 14,
    "fifteenth": 15, "sixteenth": 16, "seventeenth": 17, "eighteenth": 18,
    "nineteenth": 19, "twentieth": 20, "twenty-first": 21,
    "twenty-second": 22, "twenty-third": 23, "twenty-fourth": 24,
    "twenty-fifth": 25, "twenty-sixth": 26, "twenty-seventh": 27,
    "twenty-eighth": 28, "twenty-ninth": 29, "thirtieth": 30,
    "thirty-first": 31, "thirty-second": 32, "thirty-third": 33,
    "thirty-fourth": 34, "thirty-fifth": 35, "thirty-sixth": 36,
    "thirty-seventh": 37, "thirty-eighth": 38, "thirty-ninth": 39,
    "fortieth": 40, "forty-first": 41, "forty-second": 42,
    "forty-third": 43, "forty-fourth": 44, "forty-fifth": 45,
    "forty-sixth": 46, "forty-seventh": 47, "forty-eighth": 48,
}
CN_NUM = {
    1: "一", 2: "二", 3: "三", 4: "四", 5: "五", 6: "六", 7: "七", 8: "八",
    9: "九", 10: "十", 11: "十一", 12: "十二", 13: "十三", 14: "十四",
    15: "十五", 16: "十六", 17: "十七", 18: "十八", 19: "十九", 20: "二十",
    21: "二十一", 22: "二十二", 23: "二十三", 24: "二十四", 25: "二十五",
    26: "二十六", 27: "二十七", 28: "二十八", 29: "二十九", 30: "三十",
    31: "三十一", 32: "三十二", 33: "三十三", 34: "三十四", 35: "三十五",
    36: "三十六", 37: "三十七", 38: "三十八", 39: "三十九", 40: "四十",
    41: "四十一", 42: "四十二", 43: "四十三", 44: "四十四", 45: "四十五",
    46: "四十六", 47: "四十七", 48: "四十八",
}
KZH = {"hiragana": "平假名", "katakana": "片假名"}

TEMPLATE = re.compile(
    r"^The (hiragana|katakana) syllable (.+?) \((.+?)\)\."
    r"(?: Its equivalent in (hiragana|katakana) is (.+?) \((.+?)\)\.)?"
    r"(?: It is the (.+?) syllable in the gojūon order"
    r"(?:; its position is (.+?) \((.+?), “(.+?)”\))?\.?)?$"
)
BRAILLE = re.compile(
    r"^The (hiragana|katakana) syllable (.+?) \((.+?)\) or "
    r"the (hiragana|katakana) syllable (.+?) \((.+?)\) in Japanese braille\.$"
)
SEMAPHORE = re.compile(
    r"^Flag semaphore for (.+?) \((.+?)\) or (.+?) \((.+?)\)\.$"
)

SPECIAL = {
    146596: "片假名音节 ネ（ne）的变体",
    244279: "片假名音节「e」的特殊形式，用于与上代日语的「ye」相区分",
    244280: "变体假名音节 ye 或 e",
    244335: "变体假名音节 yi 或 i",
    282820: "音节 ヰ゚（fi）",
}

# 此前 35 条「答案文件里根本没有记录」的漏翻项；267983 是元描述仍留空。
MANUAL_GAP = {
    144382: "册（书籍的量词）",
    148346: "恐惧",
    149834: "木工",
    155681: "菟丝子",
    157495: "幽灵汉字（实际未使用的汉字）",
    157707: "送；寄",
    158030: "醋",
    159458: "康熙部首第184部：食（吃、食物）",
    159890: "牛眼鲷（Scombrops boops）",
    160002: "日本叉牙鱼（Arctoscopus japonicus）",
    160045: "雁",
    160073: "鸻",
    160074: "朱鹮",
    221053: "康熙部首第184部：食（吃、食物）",
    233965: "康吉鳗",
    247358: "纪念品",
    267980: "广将棋棋子，可升变为军师",
    267981: "替换；代替",
    267982: "备用品；替代品",
    267984: "更换；替换",
    267985: "转送；转交；转寄",
    267986: "赤渕（日本岐阜县关市地区）",
    267987: "赤渕（姓氏）",
    267988: "赤渕（日本岩手县岩手郡雫石町御明神地区的铁路车站）",
    267989: "广将棋棋子",
    267990: "广将棋棋子，可升变为天网",
    267991: "广将棋棋子，可升变为地网",
    267992: "广将棋棋子",
    267993: "广将棋棋子",
    267994: "广将棋棋子",
    267995: "广将棋棋子",
    267996: "广将棋棋子",
    267997: "广将棋棋子",
    267999: "广将棋棋子",
}
SKIPPED_GAP = {267983: "掛け替える 的未完成体/词干（连用形）形式（元描述，按规则仍留空）"}


def translate_kana(sid: int, text: str) -> str:
    if sid in SPECIAL:
        return SPECIAL[sid]
    m = BRAILLE.match(text)
    if m:
        hk, hs, hr, kk, ks, kr = m.groups()
        return "日语盲文中的%s音节 %s（%s）或%s音节 %s（%s）" % (
            KZH[hk], hs, hr, KZH[kk], ks, kr)
    m = SEMAPHORE.match(text)
    if m:
        h, hr, k, kr = m.groups()
        return "用于 %s（%s）或 %s（%s）的旗语" % (h, hr, k, kr)
    m = TEMPLATE.match(text)
    if not m:
        raise ValueError("无法解析 kana gloss: %s | %s" % (sid, text))
    kind, sym, rom, ekind, esym, erom, ordw, posjp, posrom, _posen = m.groups()
    out = "%s音节 %s（%s）" % (KZH[kind], sym, rom)
    if ekind:
        out += "。对应%s为 %s（%s）" % (KZH[ekind], esym, erom)
    if ordw:
        n = ORD.get(ordw)
        if not n:
            raise ValueError("未知序数: %s" % ordw)
        out += "。在五十音图中是第%s个音节" % CN_NUM[n]
        if posjp:
            out += "，位于 %s（%s）" % (posjp, posrom)
    out += "。"
    return out


def plan(con):
    rows = con.execute("""
        SELECT s.id, d.word, s.pos, g.text
        FROM sense s JOIN dict d ON d.id = s.word_id
        JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'en'
        WHERE COALESCE(g.text, '') <> ''
          AND NOT EXISTS (SELECT 1 FROM sense_gloss z
                          WHERE z.sense_id = s.id AND z.lang = 'zh')
          AND s.pos LIKE '%kana%'
        ORDER BY s.id
    """).fetchall()
    out = []
    for sid, word, pos, text in rows:
        out.append((sid, word, translate_kana(sid, text), SRC_KANA))
    seen = {r[0] for r in out}
    for sid, zh in MANUAL_GAP.items():
        if sid in seen:
            raise ValueError("重复 id %s" % sid)
        en = con.execute(
            "SELECT text FROM sense_gloss WHERE sense_id=? AND lang='en' LIMIT 1",
            (sid,)).fetchone()
        zh_has = con.execute(
            "SELECT 1 FROM sense_gloss WHERE sense_id=? AND lang='zh' LIMIT 1",
            (sid,)).fetchone()
        if not en or zh_has:
            raise ValueError("人工目标 %s 状态不对（en=%s zh=%s）" % (sid, bool(en), bool(zh_has)))
        out.append((sid, "", zh, SRC_MANUAL))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    rows = plan(con)
    con.close()
    print("■ 待补中文释义 %d 条（模板 %d / 人工 %d）" % (
        len(rows),
        sum(1 for r in rows if r[3] == SRC_KANA),
        sum(1 for r in rows if r[3] == SRC_MANUAL)))
    for sid, word, zh, src in rows[:8]:
        print("   %s %s → %s" % (sid, word, zh))
    for sid in (250384, 142277):
        hit = [r for r in rows if r[0] == sid]
        if hit:
            print("   [样例] %s → %s" % (hit[0][0], hit[0][2]))
    if not a.apply:
        print("\n（干跑；加 --apply 写库）")
        return
    ins = [(sid, "zh", "equivalent", 0, zh, src) for sid, _w, zh, src in rows]
    with dbtool.session("ja-fill-kana-zh", expect={
            "#sense_gloss": len(ins),
            "#sense": 0, "#sense_src": 0, "#dict": 0, "#entry": 0,
            "#example": 0, "#example_gloss": 0, "#sense_relation": 0},
            small=len(ins) + 10, rerun=[]) as s:
        s.executemany(
            "INSERT INTO sense_gloss (sense_id, lang, kind, seq, text, src)"
            " VALUES (?,?,?,?,?,?)", ins)
    con = sqlite3.connect("file:%s?mode=ro" % paths.DB, uri=True)
    q = lambda sql: con.execute(sql).fetchone()[0]
    print("\n■ 回核：")
    print("   sense_gloss 空中文：", q("SELECT COUNT(*) FROM sense_gloss WHERE lang='zh' AND TRIM(text)=''"))
    print("   残余无中文义项：", q("SELECT COUNT(*) FROM sense s WHERE NOT EXISTS(SELECT 1 FROM sense_gloss g WHERE g.sense_id=s.id AND g.lang='zh')"))
    print("   本次写入：", q("SELECT COUNT(*) FROM sense_gloss WHERE src IN ('%s','%s')" % (SRC_KANA, SRC_MANUAL)))
    con.close()


if __name__ == "__main__":
    main()
