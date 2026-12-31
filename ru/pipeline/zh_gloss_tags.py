#!/usr/bin/env python3
"""中文释义里的 `〈…〉` 受控标签 ↔ `sense_tag` 的映射与解析。ru，2026-12-31。

背景：5b/5c 的中文翻译提示词（`translate_glosses.py` 规则 4）把俄语释义里的
语体/领域缩写译成中文标签，写在 zh 释义开头、用 `〈〉` 括起来。于是 17 万条
`sense_gloss(lang='zh')` 的正文带着 `〈旧〉〈口〉〈医〉…`；其他九门把标签放在
`sense_tag` 表里显示成 chip。本模块把这张受控表转成 `(kind, value)`：

  · 标签按其余八门同名的五桶 `kind` 分类：register / usage / region / topic / grammar
    （2026-12-31 对齐；`label` / `raw` 桶已退役）
  · 领域      → kind `topic`
  · 语法      → kind `grammar`（value 必须在 `criteria.GRAMMAR_TAGS` 里，
                 否则义项闸 E8 会红；这里只用那里已有的键）

值用其他门同一套 key（如 `口语→colloquial`、`旧→dated`、`医→medicine`），
展示名由 `packages/dict-labels/src/{ru,common}.ts` 决定；只给现有表没有的补新 key。
"""
import re

TAG_SRC = "zh-gloss-tag"

# 中文标签 → (kind, value)。覆盖 5b 提示词的全部 71 个受控标签，并补了
# 库内高频（>10 次）的 zh 版纸质词典标记；长尾未知标记原样留在正文里。
TAG_MAP: dict[str, tuple[str, str]] = {
    # ── 语体 / 用法（kind=register / usage / region / topic）──
    "口": ("register", "colloquial"),
    "旧": ("register", "dated"),
    "转": ("usage", "figuratively"),
    "俗": ("register", "vernacular"),
    "行话": ("register", "jargon"),
    "史": ("register", "historical"),
    "方": ("register", "dialectal"),
    "书": ("register", "literary"),
    "粗": ("register", "vulgar"),
    "贬": ("register", "derogatory"),
    "诗": ("register", "poetic"),
    "新": ("register", "neologism"),
    "谑": ("register", "humorous"),
    "讽": ("register", "ironic"),
    "罕": ("register", "rare"),
    "婉": ("register", "euphemistic"),
    "爱": ("register", "endearing"),
    "蔑": ("register", "slur"),
    "骂": ("register", "offensive"),
    "俚": ("register", "slang"),
    "俚语": ("register", "slang"),
    "古": ("register", "archaic"),
    "雅": ("register", "elevated"),
    "公文": ("register", "bureaucratese"),
    "行业": ("register", "professional"),
    "青年": ("register", "youth"),
    "苏": ("register", "soviet"),
    "表情": ("usage", "emphatic"),
    "名词化": ("grammar", "nominalized"),
    "正式": ("register", "formal"),
    "圣经": ("topic", "Biblical"),
    "儿": ("register", "childish"),
    "不赞": ("register", "disapproving"),
    "亲昵": ("register", "endearing"),
    "昵": ("register", "endearing"),
    "亲": ("register", "endearing"),
    "转喻": ("usage", "metonymically"),
    "修辞": ("topic", "rhetoric"),
    "字面": ("usage", "literally"),
    "褒": ("register", "meliorative"),
    "强调": ("usage", "emphatic"),
    "禁忌": ("register", "taboo"),
    "民族": ("register", "ethnic"),
    "外来": ("register", "foreign"),
    "俗语": ("usage", "proverbial"),
    "网": ("register", "Internet"),
    "解剖": ("topic", "anatomy"),
    "缩": ("grammar", "abbreviation"),
    "形": ("grammar", "adjective"),
    "副": ("grammar", "adverb"),
    "传统诗": ("register", "poetic"),
    "藐": ("register", "slur"),
    # ── 领域（kind=topic）──
    "医": ("topic", "medicine"),
    "矿": ("topic", "mineralogy"),
    "植": ("topic", "botany"),
    "动": ("topic", "zoology"),
    "生": ("topic", "biology"),
    "地理": ("topic", "geography"),
    "地质": ("topic", "geology"),
    "化": ("topic", "chemistry"),
    "生理": ("topic", "physiology"),
    "生化": ("topic", "biochemistry"),
    "物": ("topic", "physics"),
    "数": ("topic", "mathematics"),
    "天文": ("topic", "astronomy"),
    "军": ("topic", "military"),
    "海": ("topic", "nautical"),
    "政": ("topic", "politics"),
    "政论": ("topic", "publicistic"),
    "经": ("topic", "economics"),
    "金融": ("topic", "finance"),
    "法": ("topic", "law"),
    "犯罪": ("topic", "criminology"),
    "宗": ("topic", "religion"),
    "神话": ("topic", "mythology"),
    "哲": ("topic", "philosophy"),
    "心理": ("topic", "psychology"),
    "精神病": ("topic", "psychiatry"),
    "乐": ("topic", "music"),
    "体": ("topic", "sports"),
    "烹": ("topic", "cooking"),
    "牌戏": ("topic", "card-games"),
    "技": ("topic", "engineering"),
    "计": ("topic", "computing"),
    "专": ("topic", "specialized"),
    "语": ("topic", "linguistics"),
    "语文": ("topic", "philology"),
    "农": ("topic", "agriculture"),
    "建": ("topic", "architecture"),
    "建筑": ("topic", "architecture"),
    "几何": ("topic", "geometry"),
    "航空": ("topic", "aviation"),
    "汽车": ("topic", "automotive"),
    "印": ("topic", "printing"),
    "印刷": ("topic", "printing"),
    "艺": ("topic", "art"),
    "艺术": ("topic", "art"),
    "药": ("topic", "pharmacology"),
    "游戏": ("topic", "games"),
    "遗传": ("topic", "genetics"),
    "铁路": ("topic", "railway"),
    "古生物": ("topic", "paleontology"),
    "摄": ("topic", "photography"),
    "摄影": ("topic", "photography"),
    "电影": ("topic", "cinema"),
    "剧": ("topic", "theater"),
    "戏剧": ("topic", "theater"),
    "鱼": ("topic", "fish"),
    "鱼类": ("topic", "fish"),
    "鸟": ("topic", "birds"),
    "商": ("topic", "business"),
    "昆虫": ("topic", "insects"),
    "性学": ("topic", "sexology"),
    "气象": ("topic", "meteorology"),
    "微生物": ("topic", "microbiology"),
    "科学": ("topic", "science"),
    "渔": ("topic", "fishing"),
    "纺": ("topic", "textiles"),
    "纺织": ("topic", "textiles"),
    "学校": ("topic", "education"),
    "教育": ("topic", "education"),
    "校": ("topic", "education"),
    "棋": ("topic", "chess"),
    "水文": ("topic", "hydrology"),
    "语法": ("topic", "grammar"),
    "科幻": ("topic", "science-fiction"),
    "缝": ("topic", "sewing"),
    "缝纫": ("topic", "sewing"),
    "真菌": ("topic", "mycology"),
    "会计": ("topic", "accounting"),
    "语言": ("topic", "linguistics"),
    "冶": ("topic", "metallurgy"),
    "冶金": ("topic", "metallurgy"),
    "金属": ("topic", "metallurgy"),
    "细胞": ("topic", "cytology"),
    "社会学": ("topic", "sociology"),
    "社会": ("topic", "sociology"),
    "航天": ("topic", "spaceflight"),
    "考古": ("topic", "archaeology"),
    "电": ("topic", "electricity"),
    "运动": ("topic", "sports"),
    "钱币": ("topic", "numismatics"),
    "生物": ("topic", "biology"),
    "幻想": ("topic", "fantasy"),
    "电工": ("topic", "electrotechnology"),
    "文学": ("topic", "literature"),
    "广告": ("topic", "advertising"),
    "兽医": ("topic", "veterinary"),
    "毒": ("topic", "toxicology"),
    "美食": ("topic", "cooking"),
    "生态": ("topic", "ecology"),
    "舞蹈": ("topic", "dance"),
    "林": ("topic", "forestry"),
    "逻": ("topic", "logic"),
    "逻辑": ("topic", "logic"),
    "马戏": ("topic", "circus"),
    "测": ("topic", "surveying"),
    "编程": ("topic", "computing"),
    "人类学": ("topic", "anthropology"),
    "占星": ("topic", "astrology"),
    "无线电": ("topic", "radio"),
    "珠宝": ("topic", "jewelry"),
    "木工": ("topic", "carpentry"),
    "美容": ("topic", "cosmetics"),
    "水利": ("topic", "hydraulic-engineering"),
    "电信": ("topic", "telecommunications"),
    "理发": ("topic", "barbering"),
    "交通": ("topic", "transport"),
    "油气": ("topic", "petroleum"),
    "石油": ("topic", "petroleum"),
    "神秘学": ("topic", "occult"),
    "园艺": ("topic", "gardening"),
    "地球物理": ("topic", "geophysics"),
    "纹章": ("topic", "heraldry"),
    "交易所": ("topic", "stock-exchange"),
    "犬": ("topic", "cynology"),
    "女权": ("topic", "feminism"),
    "新闻": ("topic", "journalism"),
    "旅游": ("topic", "tourism"),
    "统计": ("topic", "statistics"),
    "概率论": ("topic", "probability-theory"),
    "图论": ("topic", "graph-theory"),
    "光学": ("topic", "optics"),
    "病理组织": ("topic", "pathology"),
    "军史": ("topic", "military-history"),
    "乐史": ("topic", "music-history"),
    "印刷史": ("topic", "printing-history"),
    # ── 语法（kind=grammar；value 必须在 criteria.GRAMMAR_TAGS 里）──
    "一次体": ("grammar", "semelefactive"),
    "复": ("grammar", "plural"),
    "复数": ("grammar", "plural"),
    "单": ("grammar", "singular"),
    "单数": ("grammar", "singular"),
    "集合": ("grammar", "collective"),
    "无人称": ("grammar", "impersonal"),
    "不及物": ("grammar", "intransitive"),
    "及物": ("grammar", "transitive"),
    "不可数": ("grammar", "uncountable"),
    "可数": ("grammar", "countable"),
    "非动物": ("grammar", "inanimate"),
    "有生": ("grammar", "animate"),
    "动物": ("grammar", "animate"),
    "谓": ("grammar", "predicative"),
    "谓语": ("grammar", "predicative"),
}


# ── 第二轮：把剩余语体/领域/语法标记补齐（中文词典缩写）──
TAG_MAP.update({
    # 语体 / 用法
    "旧": ("register", "dated"), "舊": ("register", "dated"),
    "口语": ("register", "colloquial"), "书面": ("register", "literary"),
    "书面语": ("register", "literary"), "方言": ("register", "dialectal"),
    "地区": ("register", "regional"), "网络": ("register", "Internet"),
    "网络语": ("register", "Internet"), "外来语": ("register", "foreign"),
    "谚": ("usage", "proverbial"), "谚语": ("usage", "proverbial"),
    "俗语": ("usage", "proverbial"), "熟语": ("usage", "proverbial"),
    "民谚": ("usage", "proverbial"), "褒义": ("register", "meliorative"),
    "贬义": ("register", "derogatory"), "常贬": ("register", "derogatory"),
    "多贬": ("register", "derogatory"), "不赞": ("register", "disapproving"),
    "非赞": ("register", "disapproving"), "婉": ("register", "euphemistic"),
    "书面语": ("register", "literary"), "俚语": ("register", "slang"),
    "敬": ("register", "honorific"), "敬语": ("register", "honorific"),
    "谦": ("register", "humble"), "谦语": ("register", "humble"),
    "指小表爱": ("grammar", "diminutive-affectionate"),
    "指小": ("grammar", "diminutive"), "指大": ("grammar", "augmentative"),
    "非正式": ("register", "informal"), "非标准": ("register", "nonstandard"),
    "非规范": ("register", "proscribed"), "不正确": ("register", "nonstandard"),
    "不正确的": ("register", "nonstandard"), "误": ("register", "nonstandard"),
    "禁用": ("register", "taboo"), "禁忌": ("register", "taboo"),
    "禁忌语": ("register", "taboo"), "儿语": ("register", "childish"),
    "儿童": ("register", "childish"), "儿": ("register", "childish"),
    "爱称": ("register", "endearing"), "昵称": ("register", "endearing"),
    "亲昵": ("register", "endearing"), "昵": ("register", "endearing"),
    "亲": ("register", "endearing"), "亲切": ("register", "endearing"),
    "职业": ("register", "professional"), "行业": ("register", "professional"),
    "行业用语": ("register", "professional"), "专业": ("register", "technical"),
    "专业用语": ("register", "technical"), "正式用语": ("register", "formal"),
    "正式": ("register", "formal"), "俗口": ("register", "colloquial"),
    "口俗": ("register", "colloquial"), "加强": ("usage", "emphatic"),
    "强调": ("usage", "emphatic"), "直": ("usage", "literally"),
    "直译": ("usage", "literally"), "同义": ("usage", "broadly"),
    "泛指": ("usage", "general"), "通常": ("usage", "usually"),
    "常": ("usage", "often"), "有时": ("usage", "sometimes"),
    "旧拼": ("register", "archaic"), "古旧": ("register", "archaic"),
    "已废": ("register", "obsolete"), "过时": ("register", "dated"),
    "俚": ("register", "slang"), "俗": ("register", "vernacular"),
    "口": ("register", "colloquial"), "转": ("usage", "figuratively"),
    "书": ("register", "literary"), "史": ("register", "historical"),
    "诗": ("register", "poetic"), "新": ("register", "neologism"),
    "罕": ("register", "rare"), "谑": ("register", "humorous"),
    "讽": ("register", "ironic"), "粗": ("register", "vulgar"),
    "贬": ("register", "derogatory"), "方": ("register", "dialectal"),
    "古": ("register", "archaic"), "废": ("register", "obsolete"),
    "雅": ("register", "elevated"), "公文": ("register", "bureaucratese"),
    "公文腔": ("register", "bureaucratese"), "表情": ("usage", "emphatic"),
    "褒": ("register", "meliorative"), "赞": ("register", "meliorative"),
    "骂": ("register", "offensive"), "蔑": ("register", "slur"),
    "藐": ("register", "slur"), "爱": ("register", "endearing"),
    "行话": ("register", "jargon"), "青年": ("register", "youth"),
    "青年用语": ("register", "youth"), "青年行话": ("register", "youth-jargon"),
    "学生": ("register", "student-usage"), "学生用语": ("register", "student-usage"),
    "学生行话": ("register", "student-slang"), "大学生行话": ("register", "student-slang"),
    "学校行话": ("register", "student-slang"), "汽车行话": ("register", "automotive-jargon"),
    "电影行话": ("register", "film-jargon"), "犯罪行话": ("register", "criminal-jargon"),
    "犯罪俚语": ("register", "criminal-slang"), "民警行话": ("register", "police-jargon"),
    "警察行话": ("register", "police-jargon"), "行业行话": ("register", "professional-jargon"),
    "政治行话": ("register", "political-jargon"), "技行话": ("register", "technical-jargon"),
    "金融行话": ("register", "financial-jargon"), "登山行话": ("register", "climbing-jargon"),
    "政论行话": ("register", "political-jargon"), "铁路行话": ("register", "railway-jargon"),
    "维基": ("register", "Wikipedia"), "苏联": ("register", "soviet"),
    "苏": ("register", "soviet"), "外来": ("register", "foreign"),
    "名词化": ("grammar", "nominalized"), "状态": ("grammar", "stative"),
    "拟声": ("usage", "onomatopoeic"), "非计数": ("grammar", "uncountable"),
    "不计数": ("grammar", "uncountable"), "常用复": ("grammar", "plural-normally"),
    "常用复数": ("grammar", "plural-normally"), "仅单": ("grammar", "singular-only"),
    "只用复数": ("grammar", "plural-only"), "复数": ("grammar", "plural"),
    "单数": ("grammar", "singular"), "单": ("grammar", "singular"),
    "谓": ("grammar", "predicative"), "谓语": ("grammar", "predicative"),
    "谓词": ("grammar", "predicative"), "作谓语": ("grammar", "predicative"),
    "用作谓语": ("grammar", "predicative"), "状态词": ("grammar", "predicative"),
    "阴": ("grammar", "feminine"), "陰": ("grammar", "feminine"),
    "阴性": ("grammar", "feminine"), "阳": ("grammar", "masculine"),
    "中": ("grammar", "neuter"), "非动": ("grammar", "inanimate"),
    "无生": ("grammar", "inanimate"), "有生": ("grammar", "animate"),
    "活物": ("grammar", "animate"), "活": ("grammar", "animate"),
    "多次": ("grammar", "iterative"), "名词化体": ("grammar", "nominalized"),
    # 领域
    "民诗": ("topic", "folk-poetry"), "民间诗歌": ("topic", "folk-poetry"),
    "猎": ("topic", "hunting"), "狩猎": ("topic", "hunting"),
    "外交": ("topic", "diplomacy"), "绘": ("topic", "painting"),
    "绘画": ("topic", "painting"), "空": ("topic", "aviation"),
    "航空": ("topic", "aviation"), "蜂": ("topic", "beekeeping"),
    "文化学": ("topic", "cultural-studies"), "文化": ("topic", "culture"),
    "瑜伽": ("topic", "yoga"), "财": ("topic", "finance"),
    "天": ("topic", "astronomy"), "幻": ("topic", "fantasy"),
    "奇幻": ("topic", "fantasy"), "光": ("topic", "optics"),
    "运输": ("topic", "transport"), "酿酒": ("topic", "oenology"),
    "口腔": ("topic", "dentistry"), "牙科": ("topic", "dentistry"),
    "人类": ("topic", "anthropology"), "人类学": ("topic", "anthropology"),
    "马术": ("topic", "equestrianism"), "养马": ("topic", "equestrianism"),
    "马具": ("topic", "equestrianism"), "马": ("topic", "equestrianism"),
    "民族学": ("topic", "ethnology"), "民族志": ("topic", "ethnography"),
    "民族志学": ("topic", "ethnography"), "犬学": ("topic", "cynology"),
    "犬业": ("topic", "cynology"), "犬训": ("topic", "cynology"),
    "训犬": ("topic", "cynology"), "犬猎": ("topic", "cynology"),
    "犬": ("topic", "cynology"), "细胞学": ("topic", "cytology"),
    "细胞": ("topic", "cytology"), "民俗": ("topic", "folklore"),
    "民间": ("topic", "folklore"), "民间文学": ("topic", "folklore"),
    "传统-民间": ("topic", "folklore"), "传统民间": ("topic", "folklore"),
    "传统-民": ("topic", "folklore"), "管理": ("topic", "management"),
    "园": ("topic", "gardening"), "园艺": ("topic", "gardening"),
    "鸟类": ("topic", "birds"), "鸟": ("topic", "birds"),
    "鸟类学": ("topic", "ornithology"), "登山": ("topic", "mountaineering"),
    "湖沼": ("topic", "limnology"), "程序": ("topic", "programming"),
    "戏": ("topic", "theater"), "戏剧": ("topic", "theater"),
    "信息": ("topic", "information"), "美术": ("topic", "art"),
    "电影": ("topic", "cinema"), "农业": ("topic", "agriculture"),
    "农": ("topic", "agriculture"), "电力": ("topic", "electricity"),
    "电": ("topic", "electricity"), "陶瓷": ("topic", "ceramics"),
    "石油天然气": ("topic", "petroleum"), "石油": ("topic", "petroleum"),
    "油气": ("topic", "petroleum"), "宗教": ("topic", "religion"),
    "海洋": ("topic", "oceanography"), "海": ("topic", "nautical"),
    "统": ("topic", "statistics"), "烹调": ("topic", "cooking"),
    "烹饪": ("topic", "cooking"), "烹": ("topic", "cooking"),
    "渔业": ("topic", "fishing"), "渔": ("topic", "fishing"),
    "水利工程": ("topic", "hydraulic-engineering"), "水工": ("topic", "hydraulic-engineering"),
    "水利": ("topic", "hydraulic-engineering"), "畜牧": ("topic", "animal-husbandry"),
    "林业": ("topic", "forestry"), "林": ("topic", "forestry"),
    "测地": ("topic", "geodesy"), "大地测量": ("topic", "geodesy"),
    "测": ("topic", "surveying"), "天体物理": ("topic", "astrophysics"),
    "文艺": ("topic", "literature"), "电视": ("topic", "television"),
    "广播": ("topic", "radio"), "武器": ("topic", "military"),
    "炮": ("topic", "military"), "制革": ("topic", "leatherworking"),
    "皮革": ("topic", "leatherworking"), "演讲": ("topic", "rhetoric"),
    "演说": ("topic", "rhetoric"), "寄生": ("topic", "parasitology"),
    "冰川": ("topic", "glaciology"), "迷信": ("topic", "superstition"),
    "吸毒": ("topic", "narcotics"), "毒品": ("topic", "narcotics"),
    "集邮": ("topic", "philately"), "伊斯兰": ("topic", "Islam"),
    "中国哲学": ("topic", "chinese-philosophy"), "神学": ("topic", "theology"),
    "圣像画": ("topic", "iconography"), "马戏": ("topic", "circus"),
    "马戏史": ("topic", "circus-history"), "金相": ("topic", "metallography"),
    "金工": ("topic", "metalworking"), "金": ("topic", "metallurgy"),
    "构词": ("grammar", "word-formation"), "前缀": ("grammar", "prefix-usage"),
    "感叹": ("grammar", "interjection"), "叹": ("grammar", "interjection"),
    "感": ("grammar", "interjection"), "代副词": ("grammar", "pronominal-adverb"),
    "声音": ("topic", "sound"), "颜色": ("topic", "color"),
    "国际": ("topic", "international"), "符号": ("topic", "symbol"),
    "版画": ("topic", "printmaking"), "木刻": ("topic", "woodcut"),
    "绘画": ("topic", "painting"), "漫画": ("topic", "comics"),
    "动画": ("topic", "animation"), "动漫": ("topic", "animation"),
    "时尚": ("topic", "fashion"), "宗教史": ("topic", "religious-history"),
    "宗史": ("topic", "religious-history"), "乐史": ("topic", "music-history"),
    "军史": ("topic", "military-history"), "印刷史": ("topic", "printing-history"),
    "印刷": ("topic", "printing"), "印": ("topic", "printing"),
    "雕塑": ("topic", "sculpture"), "天气": ("topic", "weather"),
    "旗": ("topic", "vexillology"), "跳棋": ("topic", "checkers"),
    "工艺": ("topic", "crafts"), "旅游": ("topic", "tourism"),
    "神话": ("topic", "mythology"), "神话学": ("topic", "mythology"),
    "生物": ("topic", "biology"), "生化": ("topic", "biochemistry"),
    "生理": ("topic", "physiology"), "药物": ("topic", "pharmacology"),
    "药理": ("topic", "pharmacology"), "解剖": ("topic", "anatomy"),
    "解": ("topic", "anatomy"), "植": ("topic", "botany"),
    "植物": ("topic", "botany"), "矿物": ("topic", "mineralogy"),
    "矿": ("topic", "mineralogy"), "军": ("topic", "military"),
    "军事": ("topic", "military"), "政": ("topic", "politics"),
    "政治": ("topic", "politics"), "经": ("topic", "economics"),
    "经济": ("topic", "economics"), "法": ("topic", "law"),
    "法律": ("topic", "law"), "犯罪": ("topic", "criminology"),
    "心理": ("topic", "psychology"), "精神病": ("topic", "psychiatry"),
    "精神病学": ("topic", "psychiatry"), "哲": ("topic", "philosophy"),
    "哲学": ("topic", "philosophy"), "神话": ("topic", "mythology"),
    "数": ("topic", "mathematics"), "数学": ("topic", "mathematics"),
    "物": ("topic", "physics"), "物理": ("topic", "physics"),
    "化": ("topic", "chemistry"), "化学": ("topic", "chemistry"),
    "生": ("topic", "biology"), "地理": ("topic", "geography"),
    "地质": ("topic", "geology"), "技术": ("topic", "engineering"),
    "工程": ("topic", "engineering"), "技": ("topic", "engineering"),
    "计算机": ("topic", "computing"), "电脑": ("topic", "computing"),
    "电信": ("topic", "telecommunications"), "无线电": ("topic", "radio"),
    "纺织": ("topic", "textiles"), "纺": ("topic", "textiles"),
    "缝纫": ("topic", "sewing"), "缝": ("topic", "sewing"),
    "木工": ("topic", "carpentry"), "美容": ("topic", "cosmetics"),
    "理发": ("topic", "barbering"), "珠宝": ("topic", "jewelry"),
    "会计": ("topic", "accounting"), "金融": ("topic", "finance"),
    "商业": ("topic", "business"), "商": ("topic", "business"),
    "会计学": ("topic", "accounting"), "社会工作": ("topic", "social-work"),
    "社会学": ("topic", "sociology"), "组织学": ("topic", "histology"),
    "遗传": ("topic", "genetics"), "遗传学": ("topic", "genetics"),
    "生态": ("topic", "ecology"), "生态学": ("topic", "ecology"),
    "地质学": ("topic", "geology"), "地理学": ("topic", "geography"),
    "天文学": ("topic", "astronomy"), "生物学": ("topic", "biology"),
    "动物学": ("topic", "zoology"), "植物学": ("topic", "botany"),
    "医学": ("topic", "medicine"), "医学学": ("topic", "medicine"),
    "动漫游戏": ("topic", "games"), "游戏": ("topic", "games"),
    "棋": ("topic", "chess"), "牌戏": ("topic", "card-games"),
    "运动": ("topic", "sports"), "体育": ("topic", "sports"),
    "舞蹈": ("topic", "dance"), "音乐": ("topic", "music"),
    "乐": ("topic", "music"), "文学": ("topic", "literature"),
    "语言": ("topic", "linguistics"), "语言学": ("topic", "linguistics"),
    "语文": ("topic", "philology"), "语法": ("topic", "grammar"),
    "修辞": ("topic", "rhetoric"), "逻辑": ("topic", "logic"),
    "逻辑学": ("topic", "logic"), "哲理": ("topic", "philosophy"),
    "政治学": ("topic", "politics"), "经济学": ("topic", "economics"),
    "历史学": ("topic", "history"), "历史": ("topic", "history"),
    "地理学": ("topic", "geography"), "地质学": ("topic", "geology"),
    "人类": ("topic", "anthropology"), "考古": ("topic", "archaeology"),
    "考古学": ("topic", "archaeology"), "民族": ("register", "ethnic"),
    "神话": ("topic", "mythology"), "宗教": ("topic", "religion"),
    # 2026-12-31 step3：俄语领域缩写补表（与 RU_TOPIC_LABELS/TOPIC_LABELS 的展示键对齐）
    "科技用语": ("topic", "scientific"), "药学": ("topic", "pharmacy"),
    "玻璃制造": ("topic", "glassmaking"), "洞穴学": ("topic", "speleology"),
    "美食学": ("topic", "gastronomy"), "也": ("usage", "also"),
})
# 没有分隔符的复合标记 → 直接给多条标签
MULTI_MAP = {
    "口俗": [("register", "colloquial"), ("register", "vernacular")],
    "谑讽": [("register", "humorous"), ("register", "ironic")],
    "讽谑": [("register", "ironic"), ("register", "humorous")],
    "口-俗": [("register", "colloquial"), ("register", "vernacular")],
    "军海": [("topic", "military"), ("topic", "nautical")],
    "军-海": [("topic", "military"), ("topic", "nautical")],
    "物技": [("topic", "physics"), ("topic", "engineering")],
    "电技": [("topic", "electrotechnology")],
    "电-技": [("topic", "electrotechnology")],
    "传统民间": [("topic", "folklore")],
    "传统-民间": [("topic", "folklore")],
    "传统-民": [("topic", "folklore")],
    "旧或民诗": [("register", "dated"), ("topic", "folk-poetry")],
    "民诗或俗": [("topic", "folk-poetry"), ("register", "vernacular")],
}

_MARKER = re.compile(r"〈([^〈〉\n]{1,60})〉")
_SPLIT = re.compile(r"[，,、/或\-]")


def _resolve(content: str) -> list[tuple[str, str]] | None:
    content = content.strip()
    if content in MULTI_MAP:
        return list(MULTI_MAP[content])
    if content in TAG_MAP:
        return [TAG_MAP[content]]
    parts = [p.strip() for p in _SPLIT.split(content) if p.strip()]
    if parts:
        out = []
        for p in parts:
            if p in MULTI_MAP:
                out.extend(MULTI_MAP[p])
            elif p in TAG_MAP:
                out.append(TAG_MAP[p])
            else:
                return None
        if out:
            return out
    return None


def _dedupe_lines(text: str) -> str:
    lines = text.split("\n")
    if len(set(lines)) == len(lines):
        return text
    seen, keep = set(), []
    for ln in lines:
        if ln in seen:
            continue
        seen.add(ln)
        keep.append(ln)
    return "\n".join(keep)


_TAG_KEYS = sorted(set(TAG_MAP) | set(MULTI_MAP), key=len, reverse=True)


def parse_markers(text: str, *, parens_unknown: bool = True) -> tuple[str, list[tuple[str, str]]]:
    """把能识别的 `〈…〉` 换成 `(kind, value)` 并返回剥掉后的正文。

    · 认得出的标记（含 `，,、/或-` 复合与 `MULTI_MAP`）→ 剥掉并给标签；
    · `parens_unknown=True` 时，认不出的标记改成中文括号 `（…）` 保留原意（不再留 `〈〉`）；
    · 剥完正文没有汉字（`〈旧〉выметание`）⇒ 回退：所有标记都改 `（…）`（保住 E14 的「模型中文有汉字」）；
    · 源头偶有漏左括号/右括号的标记（`(口，讽〉…`、`谓〉…`、`…〈转`），能认出的也当标签处理。
    """
    tags: list[tuple[str, str]] = []

    def add_tags(res):
        for t in res:
            if t not in tags:
                tags.append(t)

    def repl(m: re.Match) -> str:
        res = _resolve(m.group(1))
        if res is None:
            return f"（{m.group(1).strip()}）" if parens_unknown else m.group(0)
        add_tags(res)
        return ""

    def orphan_head(m: re.Match) -> str:
        content = m.group(2).strip()
        res = _resolve(content)
        if res is None:
            return m.group(0)
        add_tags(res)
        return ""

    def orphan_any(m: re.Match) -> str:
        content = m.group(1).strip()
        res = _resolve(content)
        if res is None:
            return m.group(0)
        add_tags(res)
        return ""

    src_text = text or ""
    # 末尾未闭合的 `〈转` → 仅当内容能解析成标签时补 `〉` 走正常标记解析；
    # 像 `〈生本地种…` 这种丢了 `〉` 的整句标记不能乱补（会吞掉整条释义）
    def _close_tail(m: re.Match) -> str:
        return f"〈{m.group(1)}〉" if _resolve(m.group(1)) is not None else m.group(0)

    src_text = re.sub(r"〈([^〈〉\n]{1,60})$", _close_tail, src_text)
    # 孤立右括号（漏了左括号）：仅处理开头（可带一个左括号）与前面不是〈／括号的
    src_text = re.sub(r"^([（(]?)([^〈〉（()\n]{1,15})〉", orphan_head, src_text)
    src_text = re.sub(r"(?<!〈)(?<!（)(?<!\()([^〈〉（()\n]{1,15})〉", orphan_any, src_text)
    out = _MARKER.sub(repl, src_text)

    def clean_unclosed(txt: str) -> str:
        if "〈" not in txt and "〉" not in txt:
            return txt
        buf, i = [], 0
        while True:
            j = txt.find("〈", i)
            if j < 0:
                buf.append(txt[i:])
                break
            buf.append(txt[i:j])
            rest = txt[j + 1:]
            hit = next((k for k in _TAG_KEYS if rest.startswith(k)), None)
            if hit:
                res = MULTI_MAP.get(hit) or [TAG_MAP[hit]]
                add_tags(res)
                i = j + 1 + len(hit)
            else:
                buf.append("（")
                i = j + 1
        return "".join(buf).replace("〉", "）")

    out = clean_unclosed(out)
    if out == text and not tags:
        return text, []
    out = re.sub(r"[ \t]{2,}", " ", out).strip()
    if tags and not any("\u4e00" <= ch <= "\u9fff" for ch in out or ""):
        # 剥完没有汉字 ⇒ 保留标记为括号（里面往往有汉字，E14 需要）；标签仍收集
        out = _MARKER.sub(lambda m: f"（{m.group(1).strip()}）", src_text)
        out = clean_unclosed(out)
        out = re.sub(r"[ \t]{2,}", " ", out).strip()
    out = _dedupe_lines(out)
    return out, tags
