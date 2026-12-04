// ============================================================================
// 英语标签映射 —— **映射表唯一的家**（`[[dict-labels-package]]`：`App.tsx` 里不许新增）。
// 2026-09-08 阶段 8 新建。取值全部**从库里量出来**（按出现量排），不是凭空想的。
//
// 🔴 **查不到就原样透出**，绝不回退成泛泛的词。
//    `[[it-display-layer-stage8]]`：`|| g.kind` 那种兜底把「缺失的中文名」
//    伪装成了英文内容 —— **兜底越体面，缺陷越难发现**。
//    ⇒ 本文件的 `enLabel()` 查不到时返回原值，调用方能一眼看出哪些没映射。
//
// ═══ 2026-09-15：覆盖口径改成**按建库脚本的桶集合**，不按「库里现在有什么」═══
// 之前三张表是照库里出现量前 N 名写的，于是 register/region/grammar 各留了
// 20/74/42 种裸英文（3.1 万条会直接印到读者眼前）。根子和 `sym`、`lowercase`
// 两次一样：**只补闸报出来的那一个，不去看它的兄弟项**。
// ⇒ 现在三张表逐条对着 `en/pipeline/build_sense_tags.py` 的 GRAMMAR / REGION /
//   REGISTER / USAGE 四个集合写全 —— 集合是**入库的上界**，照它写完，
//   将来重跑建库也不会再冒出没映射的值。
//
// ═══ 两套来源、一套中文 ═══
// 同一个概念在库里有两种写法，因为有两个源（`field_src` 量过，泾渭分明）：
//     kaikki(`en-edition`)  US 14,667 ｜ slang 27,189 ｜ Internet 4,644
//     ECDICT(`ecdict`)      美国 3,039 ｜ 俚 3,784   ｜ 网络 35,546
// 数据层照实各记各的（源头说什么就是什么），**统一在展示层做**：
// 两边都映到同一个中文，读者看到的是一个概念一个徽标。
// ⚠️ 这要求调用方**按映射后的文字去重**（见 `App.tsx` 的 chips）——
//    不然 `US` + `美国` 会印成「美 美」。
// ============================================================================

import { TOPIC_LABELS } from './common.js';
import { mostSpecificTopics } from './topic-tree.js';

/** 考纲标签 —— **五门里只有 en 有**（ECDICT 资产，`EN_PLAN` §2.3）。按覆盖量排 */
export const EN_EXAM_LABELS: Record<string, string> = {
  zk: '中考', gk: '高考', cet4: '四级', cet6: '六级',
  ky: '考研', toefl: '托福', ielts: '雅思', gre: 'GRE',
};

/** 读音/录音地区。`pronunciation.region` 是 `uk`/`us`，`audio.region` 是 `en-GB`/`en-US` */
export const EN_REGION_LABELS: Record<string, string> = {
  // 2026-12-03（用户定）：音标前的地区名用**全称**，不再用「英 / 美 / 澳 / 加」这类简写。
  uk: '英国', us: '美国', au: '澳大利亚', ca: '加拿大', nz: '新西兰',
  ie: '爱尔兰', in: '印度', za: '南非', 'gb-sct': '苏格兰', 'gb-wls': '威尔士',
  'en-GB': '英国', 'en-US': '美国', 'en-AU': '澳大利亚', 'en-CA': '加拿大', 'en-NZ': '新西兰',
  'en-IE': '爱尔兰', 'en-IN': '印度', 'en-ZA': '南非',
};

/**
 * 读音 `tags` 里的**地区/方言**标签 → 中文名。2026-11-30。
 *
 * 起因：`pronunciation.region` 只收 10 个国家/大区码（uk/us/au/…），而 kaikki 的
 * `sounds[].tags` 里有很多**次国家级地区**（`Northumbria`、`Southern-US`、
 * `New-York-City`）和**跨国大区**（`South-Asia`、`Caribbean`）。这些词的读音因此
 * 全部落到「未标注」—— **「我们没抽」被说成了「源头没写」**。
 * ⇒ 服务层从 `tags` 里识别出地区，作为派生字段 `regionLabel` 返回（**不加库列**：
 *    信息本来就在 `tags` 里，加列是冗余，见 11-30 的评估）。
 *
 * ⚠️ 只收**明确是地区/方言**的值。`obsolete` / `dialectal` / `cot-caught-merger` /
 *    `plural` 这些是语域、音变、语法标签，一个都不许进来 —— 放进来的后果是把
 *    「这条读音很罕见」印成「这条读音来自某地」。
 * ⚠️ 模糊值不收：`Southern` / `Western` / `Northern` / `Eastern` / `Central` /
 *    `English` / `Commonwealth` —— 不知道指的是哪里，就不猜。
 */
export const EN_PRON_TAG_REGION_LABELS: Record<string, string> = {
  // ── 英国与爱尔兰 ──
  Northumbria: '诺森布里亚', Yorkshire: '约克郡', Cumbria: '坎布里亚',
  Cornwall: '康沃尔', Norfolk: '诺福克', Essex: '埃塞克斯',
  Midlands: '米德兰兹', 'West-Midlands': '西米德兰兹', 'East-Anglia': '东盎格利亚',
  'West-Country': '英格兰西南部', Wearside: '威尔赛德', Geordie: '纽卡斯尔',
  Cockney: '伦敦土话', 'Estuary-English': '泰晤士河口英语',
  'Multicultural-London-English': '多元伦敦英语', London: '伦敦',
  'Northern-English': '英格兰北部', 'South-Wales': '南威尔士',
  'Welsh-English': '威尔士英语', Ulster: '阿尔斯特',
  'Northern-Ireland': '北爱尔兰', Cork: '科克', Munster: '芒斯特',
  'Hiberno-English': '爱尔兰英语', Orkney: '奥克尼',
  // ── 美国 ──
  'Southern-US': '美国南部', 'Northern-US': '美国北部',
  'Midwestern-US': '美国中西部', 'Inland-Northern-American': '内陆北部美式',
  'Eastern-New-England': '新英格兰东部', 'New-England': '新英格兰',
  'New-York-City': '纽约市', 'New-York': '纽约', Philadelphia: '费城',
  Boston: '波士顿', California: '加利福尼亚', Pennsylvania: '宾夕法尼亚',
  Texas: '得克萨斯', Louisiana: '路易斯安那', Appalachia: '阿巴拉契亚',
  Hawaii: '夏威夷', 'Mid-Atlantic': '中大西洋', 'East-Coast': '东海岸',
  'African-American-Vernacular-English': '非裔美国人英语',
  // ── 加拿大 / 澳新 ──
  Ontario: '安大略', Quebec: '魁北克', 'Atlantic-Canada': '大西洋加拿大',
  Canadian: '加拿大', Tasmania: '塔斯马尼亚', Tasmanian: '塔斯马尼亚',
  Australian: '澳大利亚',
  // ── 亚洲 ──
  'South-Asia': '南亚', Philippines: '菲律宾', Philippine: '菲律宾',
  Singapore: '新加坡', 'Singapore-English': '新加坡英语',
  Malaysia: '马来西亚', Brunei: '文莱', 'Hong-Kong': '香港',
  China: '中国', Guangdong: '广东', Guangzhou: '广州', Taiwan: '台湾',
  Japan: '日本', Pakistan: '巴基斯坦', Bangladesh: '孟加拉国', Iran: '伊朗',
  // ── 非洲 ──
  Nigeria: '尼日利亚', Kenya: '肯尼亚', 'General-South-African': '南非通用英语',
  // ── 加勒比 / 欧洲 ──
  Caribbean: '加勒比', Jamaica: '牙买加', 'Puerto-Rico': '波多黎各',
  Germany: '德国', Spain: '西班牙',
};

/** 语义关系。`derived`/`related`/`abbreviation` 在库里是 hidden=1，此处仍给名字备用 */
/**
 * ECDICT 的「暂无…释义」占位符 —— **它不是释义**。2026-12-01（用户定）。
 *
 * 源头对查不到的词会写 `暂无对应参考释义` / `暂无明确公开释义` / `暂无权威收录释义`…
 * 我们入库后把它当成义项中文，页面于是显示「释义（共 1 条）」+ 一句「暂无对应参考释义」，
 * 读起来像这个词有一条意思是「暂无释义」。实测 10 个词条（`paternate` 等）只有这一句，
 * 没有英文定义、没有例句、没有关系。
 * ⇒ 展示层与服务层摘要一律当作「没有中文」；只剩占位符的义项不算可读义项。
 */
export function enIsPlaceholderGloss(text: string | null | undefined): boolean {
  // 源头给占位符加了词性/语域/「未知」前缀：`[俚] 暂无…`、`n. 暂无…`、`未知. 暂无…`
  //   ⇒ 先剥前缀再判。**必须从「暂无」开头**：`n. 专有名词，暂无详细释义` 这种带一点
  //   真信息的兜底不在此列（`Keangsoo`）。
  const t = (text ?? '').trim()
    .replace(/^(?:\[[^\]]{1,6}\]\s*|[a-z]{1,5}\.\s*|未知\.\s*|\.\s*)+/i, '')
    .trim();
  return /^暂无.{0,40}(?:释义|收录)/.test(t);
}

/**
 * 这条义项是否「可读」—— 展示层的计数、分组、渲染与契约闸共用这一份。
 * 只有 ECDICT 占位符（或什么都空）的义项不算：`paternate` 那 10 个词条只有占位符。
 */
export function enSenseIsReadable(s: {
  en?: string | null; zh?: string | null;
  examples?: unknown[]; relations?: unknown[]; altOf?: unknown[];
}): boolean {
  return !!s.en || (!!s.zh && !enIsPlaceholderGloss(s.zh))
    || (s.examples?.length ?? 0) > 0
    || (s.relations?.length ?? 0) > 0
    || (s.altOf?.length ?? 0) > 0;
}

/**
 * 旧词典层（ECDICT `legacy_gloss`）行首的词性缩写 → 中文。2026-12-02（用户定 B）。
 *
 * 那 2,523 个「中文释义」词条里 49% 的行以 `n.` 开头，另外还有 `pref.`/`suf.`/
 * `comb.`/`abbr.` 等；读者不该在页面上读英文缩写。
 * 🔴 **只收含义确定的缩写**：`na.`（33 条）/`un.`（5 条）/`pf.`/`sf.`/`prop.` 这类
 *    不是通用词性、或一个缩写可能有多种含义，**一律不收** —— 调用方遇到未知前缀原样保留。
 *    `[[criteria-narrower-than-you-think]]`：标签表宁可窄，错标比不标更伤权威。
 */
export const EN_LEGACY_POS_LABELS: Record<string, string> = {
  'n.': '名词',
  'v.': '动词',
  'vt.': '及物动词',
  'vi.': '不及物动词',
  'adj.': '形容词',
  'a.': '形容词',
  'adv.': '副词',
  'ad.': '副词',
  'prep.': '介词',
  'conj.': '连词',
  'pron.': '代词',
  'num.': '数词',
  'art.': '冠词',
  'int.': '感叹词',
  'interj.': '感叹词',
  'aux.': '助动词',
  'abbr.': '缩写',
  'abbrev.': '缩写',
  'pref.': '前缀',
  'prefix.': '前缀',
  'suf.': '后缀',
  'suff.': '后缀',
  'suffix.': '后缀',
  'comb.': '构词成分',
  'phr.': '短语',
  'phrase.': '短语',
  'idiom.': '习语',
  'pl.': '复数',
  'poss.': '所有格',
};

/**
 * 拆出旧词典层一行开头的词性缩写。
 * 只认上表；认不出的（`na.` 等）**原样返回整行**，不做任何猜测。
 */
export function splitEnLegacyPos(line: string): { pos: string | null; rest: string } {
  const m = /^([A-Za-z]{1,8}\.)\s*/.exec(line);
  if (!m) return { pos: null, rest: line };
  const label = EN_LEGACY_POS_LABELS[m[1].toLowerCase()];
  if (!label) return { pos: null, rest: line };
  return { pos: label, rest: line.slice(m[0].length) };
}

/**
 * 关系组的展示顺序（2026-12-01 用户定）。
 *
 * 服务层按源头顺序返回，`prostitute` 页会是「反义词 → 同位词 → 整体词 → 上位词 →
 * 下位词 → 近义词」—— 读者最常找的近义词排在最后。⇒ 展示层固定成：
 * 近义 → 反义 → 上位 → 下位 → 整体 → 部分 → 同位 → 方式。
 * ⚠️ 只作用于 en；别的语种服务层有自己的顺序，不跟着改。
 */
export const EN_RELATION_ORDER: Record<string, number> = {
  synonym: 0, antonym: 1, hypernym: 2, hyponym: 3,
  holonym: 4, meronym: 5, coordinate: 6, troponym: 7,
};
export function enRelationRank(kind: string): number {
  return EN_RELATION_ORDER[kind] ?? 99;
}

export const EN_RELATION_LABELS: Record<string, string> = {
  synonym: '近义词', antonym: '反义词',
  hypernym: '上位词', hyponym: '下位词',
  holonym: '整体词', meronym: '部分词',
  coordinate: '同位词', troponym: '方式词',
  alt_of: '异体', derived: '派生与词组', related: '相关词', abbreviation: '缩写',
};

/**
 * 语法标签（`sense_tag.kind='grammar'`）。
 * 逐条对着 `build_sense_tags.py` 的 `GRAMMAR` 集合写全（69 个值）。
 * 🔴 `particle` 留在这里，但库里只剩 **2 条**（`venitive`、`-ahh`）——
 *    另 225 条带 `topic=physics`（`blue`「夸克的蓝色荷」、`positron`），
 *    说的是**粒子**不是**小品词**，已在数据层改判到 `topic`
 *    （`scripts/fix_en_particle_bucket.py`）。不在展示层糊一层中文盖过去。
 */
export const EN_GRAMMAR_LABELS: Record<string, string> = {
  // ── 可数性 / 数 / 比较级 ──
  countable: '可数', uncountable: '不可数', 'usually-uncountable': '多作不可数',
  comparable: '有比较级', 'not-comparable': '无比较级', uncomparable: '无比较级',
  'comparative-only': '仅比较级',
  'plural-only': '仅复数', 'singular-only': '仅单数', 'no-plural': '无复数形式',
  'in-plural': '用于复数', 'plural-normally': '通常用复数',
  plural: '复数', singular: '单数', invariable: '单复同形',
  // ── 及物性与配价 ──
  transitive: '及物', intransitive: '不及物', ambitransitive: '及物/不及物两可',
  ditransitive: '双宾', ergative: '作格', reflexive: '反身',
  impersonal: '无人称', copulative: '系动词', stative: '静态',
  auxiliary: '助动词', modal: '情态',
  // ── 分布与句法位置 ──
  attributive: '定语用法', predicative: '表语用法', postpositional: '后置',
  'in-compounds': '用于复合词', relational: '关系形容词',
  'with-definite-article': '带定冠词',
  collective: '集合用法', imperative: '祈使',
  personal: '人称', 'third-person': '第三人称',
  'second-person': '第二人称', 'first-person': '第一人称',
  // ── 词类 ──
  particle: '小品词', pronoun: '代词', letter: '字母', morpheme: '词素',
  onomatopoeic: '拟声', diminutive: '指小', agent: '施事',
  // 🔴 三个缩略是**三回事**，不许合并成一个「缩写」：
  //    contraction  don't / can't —— 音节缩合，仍是一个词
  //    initialism   FBI —— 逐字母念
  //    acronym      NASA —— 当成一个词拼读
  contraction: '缩合', initialism: '首字母缩写', acronym: '首字母拼读词',
  // 2026-09-09 补：老词典层的 `abbr.` 判不准词性，照 v3 自己的做法当语法标签。
  //   没有这一条，`mri` 的页面会给中文读者原样印出英文 `abbreviation`。
  abbreviation: '缩写',
  // ── 格 / 语态 / 缺陷范式 ──
  interrogative: '疑问', nominative: '主格', objective: '宾格',
  conjunctive: '连接用法', passive: '被动', defective: '缺陷动词',
  'no-past-participle': '无过去分词', 'no-present-participle': '无现在分词',
  // ── 介词搭配（源头是 `with-<prep>` 一族，照族写全，别只补见过的那个）──
  'with-on': '接 on', 'with-of': '接 of', 'with-in': '接 in',
  'with-to': '接 to', 'with-for': '接 for',
  // ── 出现在真义项上的这三个不是指针标记（指针义项整条已在建库时跳过）──
  participle: '分词', past: '过去式', gerund: '动名词',
};

/**
 * 语域（`register`）—— 读者最需要的一档：告诉他这个词能不能用。
 * 上半段对着 `build_sense_tags.py` 的 `REGISTER` 集合（kaikki 侧），
 * 下半段是 ECDICT 的方括号短码（`build_legacy_sense.py` 的 `MARK_REGISTER`），
 * **两边映到同一个中文**。
 */
export const EN_REGISTER_LABELS: Record<string, string> = {
  // ── 时代层 ──
  obsolete: '已废', archaic: '古旧', dated: '过时', historical: '历史',
  // 🔴 `Early` / `Modern` 是源头把「Early Modern English」拆成的**两个 tag**
  //    （`aback` 的 tags 是 `['Early','Modern','obsolete']`），不是两个独立语域。
  //    ⇒ 拆开的两个徽标连读仍是「早期 现代英语」，照源头的拆法印，不硬拼。
  //    ⚠️ 同族的 `Late`（源头有，`ablatitious` 是 Late Modern）**建库时没收**，
  //       落在 `tag_dropped.tsv` 里（10 条）。这里先给名字，
  //       下次重跑 `build_sense_tags.py` 时把 `Late`/`Middle` 补进 REGISTER。
  Early: '早期', Late: '晚期', Modern: '现代英语',
  // ── 常用度 ──
  rare: '罕用', uncommon: '少见', neologism: '新词', 'nonce-word': '临时造词',
  // ── 正式度 ──
  slang: '俚语', informal: '非正式', colloquial: '口语', formal: '正式',
  literary: '书面', poetic: '诗歌', jargon: '行话', technical: '专业',
  standard: '标准语', nonstandard: '非标准', proscribed: '不规范',
  dialectal: '方言',
  // ── 冒犯度 ──
  // `ethnic` 790 条**全部**同时带 `slur` —— 源头把「ethnic slur」拆成了两个 tag，
  // 连读即「族群 蔑称」。`mildly` 327 条里 219 条带 `vulgar`（mildly vulgar）。
  vulgar: '粗俗', derogatory: '贬义', offensive: '冒犯',
  slur: '蔑称', ethnic: '族群', mildly: '轻度',
  // ── 语气 / 人群 ──
  humorous: '诙谐', euphemistic: '委婉', sarcastic: '讥讽', ironic: '反讽',
  emphatic: '强调', excessive: '夸张', endearing: '昵爱', familiar: '通俗',
  childish: '童语',
  // ── 社群变体 ──
  Internet: '网络', Leet: '黑客体', Polari: '波拉里黑话',
  // ── ECDICT 方括号短码 → 与上面同一套中文 ──
  俚: '俚语', 口语: '口语', 网络: '网络', 古: '古旧', 废: '已废',
  方: '方言', 谑: '诙谐', 贬: '贬义', 褒: '褒义', 讳: '委婉',
  书: '书面', 俗: '俗语', 粗: '粗俗', 婉: '委婉',
};

/**
 * 用法（`usage`）—— 修饰这条义项**怎么用**，不是它是什么。
 * 对着 `build_sense_tags.py` 的 `USAGE` 集合（18 个值）写全。
 */
export const EN_USAGE_LABELS: Record<string, string> = {
  figuratively: '转义', literally: '字面', idiomatic: '习语',
  usually: '通常', often: '常', sometimes: '有时', especially: '尤指',
  broadly: '广义', narrowly: '狭义', also: '亦作', chiefly: '主要',
  physical: '具体', 'by-extension': '引申', generally: '泛指',
  capitalized: '首字母大写',
  // 2026-09-15 补齐 usage 桶剩下的 6 种 —— 用户在 `h` 的页面上看见英文 `lowercase`。
  //   逐条回库看过实际内容再定词：
  //     lowercase/uppercase 全是字母条目（`f` 小写第六个字母 / `A` 大写第一个）
  //     metonymically 是转喻（`pound`→收容所的工作人员、`raven`→维京军事力量）
  //     specifically 是**特指**，与已有的 `especially`「尤指」不是一回事
  //     possibly 给义项加不确定（`man`→鼓起勇气），用「或指」不用「可能」——
  //       徽标位置上「可能」会被读成在修饰词义本身
  //     gender-neutral 写「不分性别」不写「中性」：后者会和语法性别的
  //       `GENDER_LABELS.n`（中）撞车，而这里说的是用法不是语法性
  lowercase: '小写', uppercase: '大写', metonymically: '转喻',
  specifically: '特指', possibly: '或指', 'gender-neutral': '不分性别',
};

/**
 * 地区标签（`sense_tag.kind='region'`）与读音地区**不是一套取值**，分开映射。
 * 对着 `build_sense_tags.py` 的 `REGION` 集合 + ECDICT 的 `MARK_REGION` 写全。
 * 🔴 同一地区的多种写法（`US`/`American`/`美国`/`美`）**全部收敛到一个中文**，
 *    读者看到的是一个徽标；靠调用方按映射后的文字去重。
 */
export const EN_SENSE_REGION_LABELS: Record<string, string> = {
  // 2026-12-03（用户定）：义项地区徽标与音标地区一致，国籍一律用**全称**
  //（不再印「美 / 英 / 澳 / 加」）。
  // ── 国家 / 大区 ──
  US: '美国', American: '美国', UK: '英国', British: '英国', Britain: '英国',
  Australia: '澳大利亚', Australian: '澳大利亚', Canada: '加拿大', Canadian: '加拿大',
  Ireland: '爱尔兰', Irish: '爱尔兰', India: '印度', 'New-Zealand': '新西兰',
  'South-Africa': '南非', Singapore: '新加坡', Philippines: '菲律宾',
  Philippine: '菲律宾', Malaysia: '马来西亚', 'Hong-Kong': '香港',
  Jamaica: '牙买加', Nigeria: '尼日利亚', Pakistan: '巴基斯坦',
  Bangladesh: '孟加拉国', Indonesia: '印度尼西亚', Myanmar: '缅甸',
  Kenya: '肯尼亚', Zimbabwe: '津巴布韦', Guyana: '圭亚那', Botswana: '博茨瓦纳',
  'Trinidad-and-Tobago': '特立尼达和多巴哥', China: '中国', Japan: '日本',
  Russia: '俄罗斯', Europe: '欧洲', Africa: '非洲', Caribbean: '加勒比',
  'South-Asia': '南亚', Commonwealth: '英联邦',
  // ── 不列颠诸岛 ──
  England: '英格兰', Scotland: '苏格兰', Scottish: '苏格兰',
  Wales: '威尔士', Welsh: '威尔士',
  'Northern-Ireland': '北爱尔兰', Ulster: '阿尔斯特',
  'Northern-England': '英格兰北部', 'Southern-England': '英格兰南部',
  Midlands: '英格兰中部', 'West-Midlands': '西米德兰兹',
  'East-Anglia': '东盎格利亚', 'West-Country': '英格兰西南部',
  Yorkshire: '约克郡', Cornwall: '康沃尔', Devon: '德文郡',
  Cumbria: '坎布里亚', Northumbria: '诺森布里亚',
  Shetland: '设得兰', Orkney: '奥克尼', London: '伦敦',
  // ── 北美地方 ──
  'Southern-US': '美国南部', 'Northern-US': '美国北部',
  'Midwestern-US': '美国中西部', 'New-England': '新英格兰',
  Appalachia: '阿巴拉契亚', California: '加利福尼亚', Texas: '得克萨斯',
  Louisiana: '路易斯安那', Pennsylvania: '宾夕法尼亚', Maine: '缅因州',
  'New-York': '纽约州', 'New-York-City': '纽约市',
  Hawaii: '夏威夷', Quebec: '魁北克', Newfoundland: '纽芬兰',
  // ── 方言/口音的专名 ──
  Geordie: '泰恩赛德方言', Cockney: '伦敦东区腔',
  'Multicultural-London-English': '伦敦多元文化英语',
  Singlish: '新加坡式英语', Manglish: '马来西亚式英语',
  // B1（2026-10-31）：源头把「Middle East」拆成 `Middle`＋`East` 两个 tag，建标签层时合并回这一个值
  'Middle-East': '中东',
  // ── 泛指方位（源头就这么泛，照实印）──
  North: '北部', South: '南部', East: '东部', West: '西部',
  Northeastern: '东北部', Southwestern: '西南部',
  Southern: '南部', Western: '西部',
  regional: '地方', dialectal: '方言',
  // ── ECDICT 方括号标记 → 与上面同一套中文 ──
  美国: '美国', 美: '美国', 英国: '英国', 英: '英国', 英格兰: '英格兰',
  加拿大: '加拿大', 澳: '澳大利亚', 澳大利亚: '澳大利亚', 苏格兰: '苏格兰', 威尔士: '威尔士',
  爱尔兰: '爱尔兰', 新西兰: '新西兰', 印度: '印度', 南非: '南非',
  // 🔴「主英国英语」不能并进「英国」：源头明说的是 chiefly，丢了就是改了源头的话。
  主美国英语: '主美国', 主英国英语: '主英国',
};

/**
 * 方位标签（2026-12-03，用户定）。
 *
 * 起因：`pie` 的义项同时带 `Northeastern` + `US`，页面上印成「可数 不可数 东北部 美国」——
 * 读者不知道「东北部」是哪里。义项里**恰好只有一个具体地区**时，展示层
 * （`App.tsx` en 徽标）把它拼成「美国东北部」并吸收掉那个地区徽标。
 * 义项没有地区、或地区不止一个（`UK`+`US` 同时标）时**不猜**，保持「东北部」。
 *
 * ⚠️ 只收映射表里给了中文的方位值；`Central` 等 en 义项值域里没有的不放。
 */
export const EN_COMPASS_TAGS: ReadonlySet<string> = new Set([
  'North', 'South', 'East', 'West', 'Northeastern', 'Southwestern', 'Southern', 'Western',
]);

/**
 * `sense_tag.kind='region'` 里**不是地点**的值（语域 / 方言专名）。
 * 不能拿来当前缀：拼成「泰恩赛德方言北部」比「北部」更糟。
 */
export const EN_REGION_NON_PLACE: ReadonlySet<string> = new Set([
  'regional', 'dialectal', 'Commonwealth',
  'Geordie', 'Cockney', 'Multicultural-London-English', 'Singlish', 'Manglish',
]);

/**
 * `topic` 桶里**不是学科**的那些 —— 不出版。
 *
 * 🔴 `heading` 301 条：kaikki 拿它标「这条 gloss 是个**总述义项**（下面还有子义项）」，
 *    `fall`「To be moved downwards」、`and`「Expressing a condition」都带着它。
 *    那是结构元信息，不是领域。印成学科徽标，读者会以为词义与之有关。
 * ⚠️ 与 fr 的 `FR_TAG_SKIP` 同一条纪律：**结构标记明确不出版**。
 *    数据层照实留着（源头确实这么说的，`[[dont-say-source-lacks-what-we-skipped]]`），
 *    只是不往页面上放。
 */
export const EN_TOPIC_SKIP: ReadonlySet<string> = new Set(['heading']);

const BY_KIND: Record<string, Record<string, string>> = {
  grammar: EN_GRAMMAR_LABELS,
  register: EN_REGISTER_LABELS,
  usage: EN_USAGE_LABELS,
  region: EN_SENSE_REGION_LABELS,
};

/**
 * 义项标签取中文。
 * 🔴 **查不到原样返回**，不回退成 kind 也不返回空 —— 见文件头。
 * ⚠️ `topic` 走共享的 `TOPIC_LABELS`（值域是六门共用的 kaikki slug，
 *    没必要在 en 再立一张）；折层级与过滤结构标记由 `enSenseTopics()` 负责。
 */
export function enLabel(kind: string, value: string): string {
  if (kind === 'topic') return TOPIC_LABELS[value] ?? value;
  return BY_KIND[kind]?.[value] ?? value;
}

/**
 * 一条义项的 topic → 该印出来的中文（按顺序，已去重）。
 *
 * 三步，缺一不可：
 *   ① 丢掉结构标记（`EN_TOPIC_SKIP`）；
 *   ② **只留最具体的**（`mostSpecificTopics`）—— kaikki 的 topic 是一条链，
 *      `google` 的板球义项挂着 ball-games/cricket/games/hobbies/lifestyle/sports 六个，
 *      原样印读者要从六个里自己挑一个。折完之后 76% 的义项只剩 1 个、21% 剩 2 个；
 *   ③ 查不到中文的**不印**。
 *      🔴 这一条与本文件开头「查不到就原样透出」是**两回事**：
 *         语域/地区/语法是封闭集合，漏一个就是我的活儿没干完，必须让它露出来刺眼；
 *         而 topic 是**开放集**（源头随时会加新领域），印一个 `phytopathology`
 *         给中文读者，比不印更坏。⇒ 缺的靠 `npm run gate:tags` 盯，不靠读者发现。
 */
export function enSenseTopics(values: string[]): string[] {
  const kept = mostSpecificTopics(values.filter((v) => !EN_TOPIC_SKIP.has(v)));
  const out: string[] = [];
  for (const v of kept) {
    const zh = TOPIC_LABELS[v];
    if (zh && !out.includes(zh)) out.push(zh);
  }
  return out;
}

/** 考纲标签串（`dict.exam_tag` 是空格分隔的多个）→ 中文数组 */
export function enExamLabels(tag: string | null): string[] {
  if (!tag) return [];
  return tag.split(/\s+/).filter(Boolean).map((t) => EN_EXAM_LABELS[t] ?? t);
}

/**
 * 搭配拆分用：英语功能词（虚词）集合 —— 判「平行列表」时**不能**拿它当共同项。
 *
 * 为什么需要：`inflection` 之外，搭配的 `text` 也有「一条记录列多个短语」的形态，
 * 用 `;` 或 `,` 分隔。`;` 是强分隔符；`,` 却同时用来分隔句子分句和介词宾语列表：
 *     `as you sow, so shall you reap`            → 谚语，不是两个搭配
 *     `abdication of the throne, government, …`  → 介词宾语列表，拆开就丢了「abdication of」
 * 2026-12-01 实测：纯逗号行 215 条里 **25 条**会被拆成残片。
 * ⚠️ `it's not cheap, it's good value` 这类两个分句共用 `it's` —— 只共享虚词不算平行列表。
 */
const EN_COLLOC_FUNCTION_WORDS: ReadonlySet<string> = new Set(
  ('a an the of to in on at by for with from and or but as that this these those ' +
   'i you he she it we they me him her us them my your his its our their ' +
   'is are was were be been being am do does did have has had ' +
   'will would can could shall should may might must not no so yet than then ' +
   'there here who whom whose which what when where why how').split(' '),
);

const collocWordNorm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * 一段用逗号分隔的英语文本，是不是**平行短语列表**（可以安全拆成多条搭配）。
 *
 * 判据：所有段在**同一位置**上共用一个实词，或所有段都是单词。
 *   `dead wrong, dead set, dead drunk`          → 位置 0 共用 `dead`
 *   `wind turbine flutter, propellor flutter`   → 位置 2 共用 `flutter`
 *   `godparent, godmother, godfather`           → 全是单词
 * 反例（不拆）：
 *   `as you sow, so shall you reap`             → 只有虚词/无共同实词
 *   `it's not cheap, it's good value`           → 共用的是 `it's`（虚词）
 *   `abdication of the throne, government, …`   → 无共同位置词
 * 句末 `. ! ?` 的整句一律不拆（由调用方判）。
 */
export function enCollocIsParallelList(segs: string[]): boolean {
  if (segs.length < 2) return false;
  const words = segs.map((s) => s.split(/\s+/).filter(Boolean));
  if (words.every((w) => w.length === 1)) return true;
  const maxLen = Math.max(...words.map((w) => w.length));
  for (let pos = 0; pos < maxLen; pos++) {
    const tok = words[0][pos];
    if (!tok || EN_COLLOC_FUNCTION_WORDS.has(collocWordNorm(tok))) continue;
    if (words.every((w) => w[pos] && collocWordNorm(w[pos]) === collocWordNorm(tok))) return true;
  }
  return false;
}

/**
 * 词形标签里表示「降格/历史/方言」的限定词（2026-12-01 用户定）。
 *
 * `inflection.label_zh` 是**组合标签**（`古体非标准罕用方言过去分词` 整个是一个值），
 * 同一个词形还常挂多条：`be` 的 `is` 同时是「第三人称单数现在时」和「方言现在时」。
 * 展示层把它们合并成一个词形时，带这些限定词的标签排在后面、整行也排到后面 ——
 * 否则读者第一眼看到的是 `is 方言现在时`，`am/is/are/was/were/been/being` 被埋住。
 *
 * ⚠️ **只用于排序，不用于隐藏** —— 带标记的照样印出来（用户定的「不擅自折叠信息」）。
 * ⚠️ `英式/美式/澳式/加式` **不算**：它们是标准变体（`learnt 英式过去分词`），不是降格。
 */
const EN_FORM_LABEL_MARKED_RE = /古体|废弃|罕用|非标准|方言|旧时|少见|非正式|受非议/;
export function enFormLabelMarked(label: string): boolean {
  return EN_FORM_LABEL_MARKED_RE.test(label);
}

/** 例句标签（B31，2026-11-07）：`example.tags` 的受控值域（`en/pipeline/example_tags.EXAMPLE_TAG_ORDER`）。
 *  用字随 B32（两字）与 `EN_REGISTER_LABELS` 同键同名（`proscribed`＝不规范）；`ironic` 含源头 `sarcastic`。
 *  ⚠️ 键没映射就不印（不拿英文键兜底）—— 契约闸按库里全值域查漏。 */
export const EN_EXAMPLE_TAG_LABELS: Record<string, string> = {
  collocation: '搭配',
  informal: '非正式', nonstandard: '非标准', proscribed: '不规范',
  dated: '过时', archaic: '古旧',
  humorous: '诙谐', ironic: '讽刺',
};
