// 西班牙语专属展示映射。
import { REL_TAG_LABELS } from './common.js';

// 地区标签 → 中文（对应 build.py REGIONS）。映射不到回退原文。
//
// 🔴 2026-08-12 合并：`App.tsx` 里原本有**两张**西语地区表 —— 义项胶囊用
//    `REGION_LABELS`(71 项)、录音地区用 `REGION_ZH`(10 项)。后者 9 项与前者完全重复，
//    第 10 项 `'Costa Rica'`（空格）只是 `'Costa-Rica'`（连字符）的另一种拼写。
//    译文当时尚未分叉纯属运气 —— 这正是把映射表抽成独立包的直接起因。
//    ⇒ 合并为一张，两种拼写都保留成键。
export const ES_REGION_LABELS: Record<string, string> = {
  'Costa Rica': '哥斯达黎加',   // ← 原 REGION_ZH 的空格拼写，录音表用的是这一版
  Spain: '西班牙', 'Canary-Islands': '加那利群岛', Andalusia: '安达卢西亚',
  // 2026-12-03（用户定）：地区名用全称，不再用「拉美」这种简称。
  'Latin-America': '拉丁美洲', Mexico: '墨西哥', Chile: '智利', Colombia: '哥伦比亚',
  Peru: '秘鲁', Venezuela: '委内瑞拉', Cuba: '古巴', Bolivia: '玻利维亚',
  Ecuador: '厄瓜多尔', Guatemala: '危地马拉', Honduras: '洪都拉斯', Nicaragua: '尼加拉瓜',
  'Costa-Rica': '哥斯达黎加', Paraguay: '巴拉圭', Uruguay: '乌拉圭',
  'Dominican-Republic': '多米尼加', 'Puerto-Rico': '波多黎各', Caribbean: '加勒比',
  Rioplatense: '拉普拉塔河地区', Argentina: '阿根廷', Panama: '巴拿马',
  'El-Salvador': '萨尔瓦多', 'Central-America': '中美洲', 'South-America': '南美洲',
  'North-America': '北美洲', Philippines: '菲律宾', US: '美国', UK: '英国',
  Canada: '加拿大', Australia: '澳大利亚', Louisiana: '路易斯安那', Texas: '得州',
  California: '加州', 'New-York-City': '纽约市', Aragon: '阿拉贡', Asturias: '阿斯图里亚斯',
  Galicia: '加利西亚', Navarre: '纳瓦拉', Tenerife: '特内里费', Seville: '塞维利亚',
  Valencia: '巴伦西亚', Catalonia: '加泰罗尼亚', Mallorca: '马略卡', Belize: '伯利兹',
  Antilles: '安的列斯', Guerrero: '格雷罗', Puebla: '普埃布拉', Bogota: '波哥大',
  Manila: '马尼拉', Llanos: '亚诺斯平原', Morocco: '摩洛哥', Angola: '安哥拉',
  'Equatorial-Guinea': '赤道几内亚', Iberian: '伊比利亚', European: '欧洲',
  'European-Union': '欧盟', EU: '欧盟', Lunfardo: '隆法多黑话', 'Southern-Spain': '西班牙南部',
  Northern: '北部', Southern: '南部', Eastern: '东部', Western: '西部',
  Northeastern: '东北部', Northwestern: '西北部', Southeastern: '东南部',
  Southwestern: '西南部', Central: '中部',
  // 🔴 2026-09-13 补：es 解开真人录音展示后，把 `audio.region` 的全部取值与这张表对了一遍，
  //    只有 `Chiloé` 没有中文（1 条录音，`ig̲ey`，来源是 es 版自己标的 tag）。
  //    映射不到就把西/英文原名印在中文词典上 —— 这一条现在由闸 `🔴 录音地区必须有中文标签` 盯着。
  'Chiloé': '奇洛埃岛',
  // ── 🔴 2026-09-15：六门标签覆盖率一次量全，es 的 region 还漏 58 种 / 1,114 条 ──
  //    全是**西班牙的省**与**墨西哥/南美的州**，源头（西语版 kaikki）标得很细。
  // 西班牙的省 / 自治区
  Salamanca: '萨拉曼卡', 'León': '莱昂', Murcia: '穆尔西亚', Cantabria: '坎塔布里亚',
  Navarra: '纳瓦拉', 'Ribera-Navarra': '纳瓦拉河谷', 'Álava': '阿拉瓦',
  Extremadura: '埃斯特雷马杜拉', 'Basque-Country': '巴斯克地区', Vizcaya: '比斯开',
  Castile: '卡斯蒂利亚', Zamora: '萨莫拉', Burgos: '布尔戈斯', Palencia: '帕伦西亚',
  Soria: '索里亚', 'La-Rioja': '拉里奥哈', Rioja: '里奥哈',
  'Cádiz': '加的斯', 'Córdoba': '科尔多瓦', Huelva: '韦尔瓦', 'Almería': '阿尔梅里亚',
  Ceuta: '休达', 'Balearic-Islands': '巴利阿里群岛',
  // 🔴 源头写的是 `Grenada`（加勒比国家格林纳达的拼法），但样本全是
  //    `mala follá`（格拉纳达人自嘲的招牌说法）、且与 `Almería` 同现
  //    ⇒ 指的是**西班牙的格拉纳达省**。按它实际指的地方给中文，不按拼写。
  Grenada: '格拉纳达',
  Guadalajara: '瓜达拉哈拉',
  // 墨西哥的州
  'Yucatán': '尤卡坦', Hidalgo: '伊达尔戈', 'Mexico-City': '墨西哥城',
  'Michoacán': '米却肯', Chiapas: '恰帕斯', Veracruz: '韦拉克鲁斯',
  Campeche: '坎佩切', Sinaloa: '锡那罗亚', Chihuahua: '奇瓦瓦',
  'Nuevo-León': '新莱昂', Oaxaca: '瓦哈卡', 'San-Luis-Potosí': '圣路易斯波托西',
  Guanajuato: '瓜纳华托', Jalisco: '哈利斯科', Sonora: '索诺拉',
  'Querétaro': '克雷塔罗', Tlaxcala: '特拉斯卡拉', Zacatecas: '萨卡特卡斯',
  'Lower-California': '下加利福尼亚', 'Central-Mexico': '墨西哥中部',
  'New-Mexico': '新墨西哥',
  // 南美 / 其他
  'South-Cone': '南锥体', 'Southern-Chile': '智利南部', 'Northern-Chile': '智利北部',
  'Central-Chile': '智利中部', 'Northern-Argentina': '阿根廷北部',
  'La-Rioja-Argentina': '阿根廷拉里奥哈', Chubut: '丘布特',
  Antioquia: '安蒂奥基亚', Zulia: '苏利亚',
  Brazil: '巴西', Portugal: '葡萄牙', Europe: '欧洲',
  // 🔴 2026-12-02：关系条目上的地区标签走同一个 `esRelTagLabel()`，值域是
  //    `sense_relation.tags` 里出现、但义项地区表原先没有的九种（关系标签
  //    `Río-de-la-Plata` 159 条排第一）。它们和义项地区是同一个概念，故并进这张表。
  'Río-de-la-Plata': '拉普拉塔河地区', 'Northwestern-Argentina': '阿根廷西北部',
  Yorkshire: '约克郡', North: '北部', South: '南部', West: '西部',
  'East-Midlands': '东米德兰兹', 'New-Zealand': '新西兰', Belgium: '比利时',
  'Aragón': '阿拉贡',
};

/**
 * 方位标签（2026-12-03，与 en 同规则）。
 *
 * `Northern`/`Southern` 单独印时读者不知道是哪里（`Mexico`+`Northern` 原来印成
 * 「墨西哥 北部」）。义项里**恰好只有一个具体地区**时，展示层（`App.tsx` 的
 * `SenseChips`）把它拼成「墨西哥北部」并吸收掉那个地区徽标；地区不止一个时不猜，
 * 保持「北部」。复合地区名（`Southern-Spain`→「西班牙南部」）不当前缀。
 * ⚠️ es 的 `sense_tag.kind='region'` 130 个值里，非地点的只有这 9 个方位词。
 */
export const ES_COMPASS_TAGS: ReadonlySet<string> = new Set([
  'Northern', 'Southern', 'Eastern', 'Western',
  'Northeastern', 'Northwestern', 'Southeastern', 'Southwestern', 'Central',
]);

// 西语定冠词（按性别；共性 mf 两冠词）
export const ES_ARTICLE: Record<string, string> = { m: 'el', f: 'la', mf: 'el/la', n: 'lo' };

// 西语三变位类
export const ES_CONJ_LABELS: Record<string, string> = {
  '1': '第一变位 -ar', '2': '第二变位 -er', '3': '第三变位 -ir',
};

/** 例句标签（B31，2026-11-07）：`example.tags` 的受控值域（`es/pipeline/example_tags.EXAMPLE_TAG_ORDER`）。
 *  用字随 B32（两字），与 ru／fr／en 同键同名。⚠️ 键没映射就不印 —— 契约闸按库里全值域查漏。 */
export const ES_EXAMPLE_TAG_LABELS: Record<string, string> = {
  collocation: '搭配', proverb: '谚语',
  colloquial: '口语', informal: '非正式', formal: '正式', vulgar: '粗俗',
  figurative: '转义',
};

/**
 * 关系条目上的标签 → 中文（2026-12-02）。
 *
 * 🔴 起因：`agua` 页的「相关」把原始英文标签印了出来（`acuario ~relational`）。
 *    实测 es 库 `sense_relation.tags` 有 **153 个唯一值，其中 60 个没有中文**；
 *    `relTagLabel()` 查不到就回退原串（那是为了不吞掉没见过的标签，不是让它当英文词典）。
 *
 * 值域分三层查（`esRelTagLabel()`）：common 的 `REL_TAG_LABELS` →
 * 义项地区表 `ES_REGION_LABELS` → 这张表。放 es 专属而不是 common：
 * 这些是**西语版源头**的构词/语言/地区注记，别的门值域不同；只有
 * `relational` 一门以上共用（en/ru 已有同名中文），这里保持同一措辞。
 *
 * ⚠️ 键没映射就不该出现在页面上 —— 契约闸「关系标签键必须有中文名」按库里全值域查漏。
 */
export const ES_RELATION_TAG_LABELS: Record<string, string> = {
  // 语法 / 用法 / 构词
  relational: '关系形容词', 'by-personal-gender': '随人性别', general: '一般',
  capitalized: '首字母大写', usually: '通常', variant: '变体', name: '专名',
  attributive: '定语用法', interjection: '感叹词', superlative: '最高级',
  phrase: '短语', clipping: '截短词', irregular: '不规则', abbreviation: '缩写',
  place: '地名', neuter: '中性', extinct: '已灭绝', reflexive: '反身',
  initialism: '首字母缩写', comparative: '比较级', countable: '可数',
  suffix: '后缀', person: '人', possibly: '可能', intensifier: '强调词', strong: '强',
  demonym: '居民称谓',
  // 文字 / 语言 / 希腊语分期与方言（源头按词源把「某语言的词」标在关系目标上）
  character: '字符', 'letter-name': '字母名', Latin: '拉丁语',
  Greek: '希腊语', English: '英语', French: '法语', Romanian: '罗马尼亚语',
  Babylonian: '巴比伦语', 'Old-Persian': '古波斯语', 'Ancient-Roman': '古罗马',
  Aeolic: '伊奥利亚方言', Attic: '阿提卡方言', Doric: '多立克方言',
  Ionic: '爱奥尼亚方言', Koine: '通用希腊语', Modern: '现代',
  Mycenaean: '迈锡尼希腊语', 'Medieval-Greek': '中世纪希腊语',
  Arcadocypriot: '阿卡迪亚-塞浦路斯方言',
  // 地区用法注记（源头给的是整句，这里压成短语）
  'not Mexico': '墨西哥以外', 'used in El Salvador': '萨尔瓦多用',
  'used more in Venezuela than in Spain': '委内瑞拉比西班牙常用',
  'used throughout most Mexican regions': '墨西哥大部分地区用',
};

/**
 * 关系组的显示顺序（2026-12-02，照 en 的 `enRelationRank`）。
 *
 * 🔴 原来 es 按**源头出现顺序**排：`prostitute` 的近义可能排在「派生」后面，
 *    读者找近义/反义得先扫过几十个派生词。顺序只影响展示，不丢任何关系。
 *    取值与 `REL_LABELS`（common）的键一致；没列的 kind 排最后。
 */
export const ES_RELATION_ORDER: Record<string, number> = {
  synonym: 0, antonym: 1,
  hypernym: 2, hyponym: 3,
  meronym: 4, holonym: 5, coordinate: 6,
  derived: 7, related: 8,
};

export function esRelationRank(kind: string): number {
  return ES_RELATION_ORDER[kind] ?? 99;
}

/**
 * 关系组名（2026-12-02，用户定：统一带「词」）。
 *
 * en 的义项与词汇关系都用「近义词 / 反义词 / 上位词…」，而 es 走共用
 * `REL_LABELS` 时是「近义 / 反义 / 上位…」。用户要求两门统一为「近义词」，
 * 且 es 的**词汇关系里每一类都加「词」**。
 * ⚠️ 只覆盖 es 实际出现的 9 种 kind；未知 kind 由调用点回退 `REL_LABELS`/原串。
 * `expression`/`proverb`（习语/谚语）不是「词」，不在这张表里。
 */
export const ES_RELATION_LABELS: Record<string, string> = {
  synonym: '近义词', antonym: '反义词',
  hypernym: '上位词', hyponym: '下位词',
  holonym: '整体词', meronym: '部分词',
  coordinate: '同类词', related: '相关词', derived: '派生词',
};

/**
 * 关系标签 → 中文。**查不到仍回退原串**（不静默丢数据），但调用点
 * `RelationRow` 印出来的是 `esRelTagLabel()` 的结果；未映射的值由契约闸兜住。
 */
export function esRelTagLabel(tag: string): string {
  const common = REL_TAG_LABELS[tag];
  if (common !== undefined) return common;
  const region = ES_REGION_LABELS[tag];
  if (region !== undefined) return region;
  return ES_RELATION_TAG_LABELS[tag] ?? tag;
}
