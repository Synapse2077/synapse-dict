import { REL_TAG_LABELS } from './common.js';

// ============================================================================
// 俄语专属映射表。2026-10-25（ru 阶段 9a）。
//
// ═══ ⚠️ 覆盖层只放**确实不一样的**（`[[dict-labels-package]]`）═══
// 实测 ru 的 32 个 `entry.pos` 里全局 `POS_LABELS` 已给对 26 个，缺 6 个；关系 16 种里缺 6 种。
//
// ═══ 🔴🔴 键是展示层**真的 SELECT 的那一列** ═══
// 词性键是 `entry.pos`（不是 `dict.pos` —— 那是词形级的斜杠合并串，ko 栽过：双方一致报全绿而徽标全空）；
// 变位表键是 `inflection.tags` 拆开后的单个标签；义项标签键是 `sense_tag.value`（按 `kind` 分五桶）。
// ============================================================================

/** 词性覆盖层：查不到就落回全局 POS_LABELS。 */
export const RU_POS_LABELS: Record<string, string> = {
  // 全局表没有的 6 个
  proverb: '谚语', onomatopoeia: '拟声词', combining_form: '构词成分',
  adv_phrase: '副词短语', adj_phrase: '形容词短语',
  // `gerund` 53 条：俄语的 деепричастие（副动词），不是英语的动名词
  gerund: '副动词',
  // 🔴 全局写「小品词」（意语 sì/no 那个意思）。俄语的 частица（же／ли／бы／не）汉语语法书通称「语气词」
  particle: '语气词',
};

/** 关系种类：全局 REL_LABELS 没有的 6 种。 */
export const RU_RELATION_LABELS: Record<string, string> = {
  // 2026-12-30 美化：标准 §7.1 组名统一带「词」（全局 REL_LABELS 是「近义/反义…」旧短名）
  synonym: '近义词', antonym: '反义词', hypernym: '上位词', hyponym: '下位词',
  holonym: '整体词', meronym: '部分词', coordinate: '同类词', related: '相关词', derived: '派生词',
  // 🔴 ru 版 «Родственные слова» —— 同根词族，**不是**「派生词」也不是「相关词」（RU_PLAN §5.3）
  word_family: '同根词',
  // 🔴 体对：外审两家一致指出 zh-t 那 4,093 条里混着方式体（поработать），源头没标 ⇒ 标题不写「完成体伙伴」
  aspect_pair: '体的对应词',
  abbreviation: '缩写', paronym: '形近词', descendant: '后代词', troponym: '方式下位词',
  proverb: '谚语',
};

/** 体对的 subkind（源头标签，不猜）。 */
export const RU_ASPECT_SUBKIND_LABELS: Record<string, string> = {
  semelfactive: '一次体', suppletive: '异根', emphatic: '强调',
};

/** 构词词族的词性分组（criteria.FAMILY_POS 的值域）。 */
export const RU_FAMILY_POS_LABELS: Record<string, string> = {
  noun: '名词', adjective: '形容词', verb: '动词', adverb: '副词', numeral: '数词', particle: '语气词',
  conjunction: '连词', pronoun: '代词', interjection: '感叹词', preposition: '前置词',
  parenthetical: '插入语', 'proper-noun': '专名', participle: '形动词', adverbial: '副词性',
  'adverbial-participle': '副动词', predicative: '谓语副词',
};

/** 构词词族的构词分组（criteria.FAMILY_FORM_KEYS 的值域；form_group 用 + 连多个）。 */
export const RU_FAMILY_FORM_LABELS: Record<string, string> = {
  closest: '最近亲属', diminutive: '指小表爱', pejorative: '指小表蔑', augmentative: '指大',
  intensive: '加强', colloquial: '口语形式', surname: '姓氏', 'patronymic-f': '父称（女）',
  'patronymic-m': '父称（男）', ethnonym: '族名', 'quasi-toponym': '戏称地名', toponym: '地名',
  'selected-examples': '选例', 'derived-words': '派生词', superlative: '最高级',
};

/** 体（entry.aspect，已归一：ru 版 perfect → perfective）。 */
export const RU_ASPECT_LABELS: Record<string, string> = {
  imperfective: '未完成体', perfective: '完成体', biaspectual: '两体',
};

/** 性（entry.gender）。 */
export const RU_GENDER_LABELS: Record<string, string> = {
  masculine: '阳性', feminine: '阴性', neuter: '中性', common: '通性',
};

/** 变位表单个标签 → 中文。展示层拼表头用。 */
export const RU_INFL_TAG_LABELS: Record<string, string> = {
  nominative: '主格', genitive: '属格', dative: '与格', accusative: '宾格', instrumental: '工具格',
  prepositional: '前置格', locative: '方位格', vocative: '呼格', partitive: '部分格', 'count-form': '计数形式',
  singular: '单数', plural: '复数', masculine: '阳性', feminine: '阴性', neuter: '中性',
  animate: '动物', inanimate: '非动物',
  'first-person': '第一人称', 'second-person': '第二人称', 'third-person': '第三人称',
  present: '现在时', past: '过去时', future: '将来时', infinitive: '不定式', imperative: '命令式',
  participle: '形动词', adverbial: '副动词', active: '主动', passive: '被动',
  'short-form': '短尾', comparative: '比较级', superlative: '最高级',
  perfective: '完成体', imperfective: '未完成体',
  diminutive: '指小', augmentative: '指大', pejorative: '指小表蔑', adjective: '形容词', adverb: '副词',
  'abstract-noun': '抽象名词', possessive: '物主', relational: '关系形容词', 'noun-from-verb': '动名词',
  collective: '集合', singulative: '单个', demonym: '居民名', alternative: '异体',
  dated: '过时', obsolete: '已废', archaic: '古旧', rare: '罕用', colloquial: '口语', dialectal: '方言',
  poetic: '诗', proscribed: '不规范', nonstandard: '不规范', irregular: '不规则',
  // ── 2026-10-25 补：契约闸「全值域覆盖」逼出来的（抽样页只逮到 emphatic 一个） ──
  emphatic: '强调',
  clipping: '截短',
  uncommon: '少用',
  abbreviation: '缩写',
  Internet: '网络',
  uppercase: '大写',
  lowercase: '小写',
  common: '通性',
  derogatory: '贬',
  slang: '俚',
  'pronunciation-spelling': '按读音拼写',
  semelfactive: '一次体',
  humorous: '谑',
  regional: '地区',
  initialism: '首字母缩写',
  informal: '非正式',
  endearing: '爱称',
  misspelling: '误拼',
  suppletive: '异根',
  literary: '书面',
  modern: '现代',
  Ukraine: '乌克兰',
  paucal: '少数形式',
  usually: '通常',
  sometimes: '有时',
  Pskov: '普斯科夫',
  contraction: '缩约',
  attributive: '定语',
  euphemistic: '婉',
  standard: '标准',
  Russia: '俄罗斯',
  Southern: '南部',
  also: '也作',
  'before-vowel': '元音前',
  Judaism: '犹太教',
  vulgar: '粗',
  especially: '尤指',
  mixed: '混合',
  often: '常',
  variant: '变体',
  deliberate: '故意',
  unstressed: '非重读',
  noun: '名词',
  Arkhangelsk: '阿尔汉格尔斯克',
  'plural-of': '复数',
  neologism: '新词',
  Cyrillic: '西里尔',
  Armenia: '亚美尼亚',
  ellipsis: '省略',
  Middle: '中古',
  Russian: '俄语',
  European: '欧洲',
  'plural-normally': '通常复数',
  soft: '软',
  Standard: '标准',
  capitalized: '首字母大写',
  invariable: '不变',
  phonetic: '按读音',
  familiar: '通俗',
  // ── 2026-11-05 R32 收尾：指针说明人工裁决标签（`criteria.POINTER_TAGS_ADJUDICATED`）用到、变格表里没有的 ──
  reflexive: '自反',
  aorist: '不定过去时',
};

/** 义项语法标签（sense_tag kind=grammar）。 */
export const RU_GRAMMAR_LABELS: Record<string, string> = {
  transitive: '及物', intransitive: '不及物', reflexive: '反身', pronominal: '代词性', passive: '被动',
  inanimate: '非动物', animate: '动物', relational: '关系', masculine: '阳性', feminine: '阴性', neuter: '中性',
  uncountable: '不可数', countable: '可数', indeclinable: '不变格', plural: '复数', singular: '单数',
  'plural-only': '只用复数', 'singular-only': '只用单数', 'plural-normally': '通常复数', 'in-plural': '复数时',
  comparative: '比较级', superlative: '最高级', 'no-comparative': '无比较级', impersonal: '无人称',
  imperfective: '未完成体', perfective: '完成体', semelefactive: '一次体', iterative: '多次体',
  participle: '形动词', predicative: '谓语', collective: '集合', demonstrative: '指示',
  'noun-from-verb': '动名词', possessive: '物主', indefinite: '不定', interrogative: '疑问',
  common: '通性', attributive: '定语', past: '过去时',
  // ── 2026-10-25 补：契约闸「全值域覆盖」逼出来的（抽样页只逮到 emphatic 一个） ──
  'abstract-noun': '抽象名词',
  accusative: '宾格',
  active: '主动',
  adverbial: '副动词',
  biaspectual: '两体',
  dative: '与格',
  'declension-1': '第一变格',
  'declension-2': '第二变格',
  'declension-3': '第三变格',
  ditransitive: '双及物',
  dual: '双数',
  'first-person': '第一人称',
  future: '将来时',
  genitive: '属格',
  imperative: '命令式',
  indicative: '陈述式',
  infinitive: '不定式',
  instrumental: '工具格',
  locative: '方位格',
  nominative: '主格',
  partitive: '部分格',
  prepositional: '前置格',
  present: '现在时',
  'second-person': '第二人称',
  'short-form': '短尾',
  subjunctive: '假定式',
  'third-person': '第三人称',
};

/** 义项语体/用法/地区标签（sense_tag kind=register/usage/region）—— 五桶结构对齐后
 *  非 topic/grammar 的标签共用这张中文表（值域由 C11 全值域守）。 */
/** 例句标签（R25／B31，2026-11-05）：`example.tags` 的受控值域（`ru/pipeline/criteria.EXAMPLE_TAG_ORDER`）。
 *  ⚠️ 不借 `RU_INFL_TAG_LABELS`：那张里 `pejorative`＝「指小表蔑」（构词后缀义），印在例句上是错的。 */
export const RU_EXAMPLE_TAG_LABELS: Record<string, string> = {
  collocation: '搭配', proverb: '谚语', saying: '俗语', idiom: '习语',
  colloquial: '口语', informal: '非正式', formal: '正式', literary: '书面', poetic: '诗歌',
  dated: '过时', obsolete: '已废', vulgar: '粗俗', derogatory: '贬义', euphemistic: '委婉', ironic: '讽刺', figurative: '转义',
};

export const RU_USAGE_LABELS: Record<string, string> = {
  colloquial: '口语', figuratively: '转义', slang: '俚语', dated: '过时', historical: '历史', derogatory: '贬义',
  vulgar: '粗俗', literary: '书面', archaic: '古旧', obsolete: '已废', dialectal: '方言', poetic: '诗歌', rare: '罕用',
  Internet: '网络', neologism: '新词', humorous: '诙谐', informal: '非正式', idiomatic: '习语', regional: '地区性',
  offensive: '冒犯', slur: '蔑称', ironic: '反讽', euphemistic: '委婉', vernacular: '本土说法', formal: '正式',
  uncommon: '少见', abbreviation: '缩写', morpheme: '语素', letter: '字母',
  // ── 2026-10-25 补：契约闸「全值域覆盖」逼出来的（抽样页只逮到 emphatic 一个） ──
  adverb: '副词用法',
  adjective: '形容词用法',
  broadly: '广义',
  ethnic: '族群',
  anatomy: '解剖',
  Greek: '希腊',
  nonstandard: '非标准',
  childish: '童语',
  'by-personal-gender': '按人的性别',
  proscribed: '非规范',
  disapproving: '不赞成',
  sarcastic: '讽刺',
  Roman: '古罗马',
  specifically: '特指',
  pronoun: '代词用法',
  person: '指人',
  metonymically: '转喻',
  Northern: '北部',
  taboo: '禁忌语',
  literally: '字面义',
  'no-genitive': '无属格',
  Biblical: '圣经',
  'Central-Asia': '中亚',
  rhetoric: '修辞',
  bureaucratese: '官腔',
  mildly: '轻度',
  English: '英语',
  onomatopoeic: '拟声',
  subjective: '主观',
  negative: '否定',
  'Saint-Petersburg': '圣彼得堡',
  Germany: '德国',
  numeral: '数词用法',
  general: '泛指',
  // 🔴 这 15 个第一版漏了：去重判据查的是**整个文件**（变位表里已有同名键）而不是本表 —— 判据比目的宽
  also: '也',
  usually: '通常',
  often: '常',
  Ukraine: '乌克兰',
  Russia: '俄罗斯',
  lowercase: '小写',
  uppercase: '大写',
  familiar: '通俗',
  sometimes: '有时',
  Southern: '南部',
  endearing: '亲昵',
  Judaism: '犹太教',
  diminutive: '指小',
  invariable: '不变',
  especially: '尤指',
  Pskov: '普斯科夫',
  // 2026-12-31：zh 释义里 `〈…〉` 标签转 sense_tag 时补的语体/用法键（C11 全值域守）
  jargon: '行话', professional: '行业用语', youth: '青年用语', soviet: '苏联时期',
  nominalized: '名词化', foreign: '外来语',
  // 2026-12-31 第二轮：把残余 zh 词典缩写转标签时补的键
  Wikipedia: '维基百科', augmentative: '指大', 'automotive-jargon': '汽车行话',
  'climbing-jargon': '登山行话', 'criminal-jargon': '犯罪行话', 'criminal-slang': '犯罪俚语',
  'diminutive-affectionate': '指小表爱', 'film-jargon': '电影行话', 'financial-jargon': '金融行话',
  honorific: '敬称', humble: '谦让', interjection: '感叹词', 'police-jargon': '警察行话',
  'political-jargon': '政治行话', 'prefix-usage': '前缀', 'professional-jargon': '行业行话',
  'pronominal-adverb': '代副词', 'railway-jargon': '铁路行话', stative: '状态',
  'student-slang': '学生行话', 'student-usage': '学生用语', technical: '专业',
  'technical-jargon': '技术行话', 'word-formation': '构词', 'youth-jargon': '青年行话',
  // 2026-12-31：对齐全局 REGISTER_LABELS 的标准文案
  emphatic: '强调',
  elevated: '高雅',
  meliorative: '褒义',
  approving: '褒义',
  proverbial: '谚语',
};

/** 义项领域标签（sense_tag kind=topic）覆盖层：全局 TOPIC_LABELS 已覆盖
 *  ru 的 377 个值里的 369 个；这里只补缺失的 8 个（2026-12-30 美化补齐，C11 全值域守）。 */
export const RU_TOPIC_LABELS: Record<string, string> = {
  'English': '英语',
  'gastronomy': '美食学',
  'speleology': '洞穴学',
  'polygraphy': '印刷业',
  'musical-note': '音符',
  'telegram': '电报',
  'regionalism': '方言',
  'internet': '互联网',
  'electrotechnology': '电工技术',
  'cutting': '切削',
  'cranes': '起重机',
  'barbering': '理发',
  'birds': '鸟类',
  'cinema': '电影',
  'geophysics': '地球物理学',
  'hydraulic-engineering': '水利工程',
  'military-history': '军事史',
  'music-history': '音乐史',
  'philology': '语文学',
  'printing-history': '印刷史',
  'publicistic': '政论',
  'railway': '铁路',
  'spaceflight': '航天',
  'specialized': '专业用语',
  // 2026-12-31 第二轮残余领域缩写
  'animation': '动画', 'chinese-philosophy': '中国哲学', 'circus-history': '马戏史',
  'cultural-studies': '文化学', 'culture': '文化', 'folk-poetry': '民间诗歌',
  'geodesy': '大地测量', 'international': '国际', 'leatherworking': '制革',
  'metallography': '金相学', 'narcotics': '毒品', 'printmaking': '版画',
  'religious-history': '宗教史', 'social-work': '社会工作', 'sound': '声音',
  'superstition': '迷信', 'symbol': '符号', 'woodcut': '木刻', 'yoga': '瑜伽',
};

/** 版名（来源标注；同一个词三版各说一遍时读者要分得出）。 */
export const RU_EDITION_LABELS: Record<string, string> = {
  // 🔴 2026-11-03：写全「维基词典」—— 原来只写「英文维基」，读者问「中文维基、英文维基是什么」（会读成维基百科）。
  //    与 ko/vi 的同名映射表同一种叫法（三门原来三种叫法）；契约闸 ru C24／ko／vi 各锁一条。
  'en-edition': '英文维基词典', 'ru-edition': '俄文维基词典', 'zh-edition-simp': '中文维基词典（简）',
  'zh-edition-trad': '中文维基词典（繁）', 'fr-edition': '法文维基词典', 'vi-edition': '越南文维基词典', 'pl-edition': '波兰文维基词典',
};

/** 读音的地域（pronunciation.dialect）。`unknown` ＝ 源头没标，**不印**。 */
export const RU_DIALECT_LABELS: Record<string, string> = {
  Moscow: '莫斯科', 'Saint-Petersburg': '圣彼得堡', Southern: '南部', Northern: '北部',
  Ukraine: '乌克兰', Belarus: '白俄罗斯', unknown: '',
};

/** 词源类型（etymology.etym_type，只来自 en 版模板）。 */
export const RU_ETYM_TYPE_LABELS: Record<string, string> = {
  inherited: '继承', borrowed: '借词', calque: '仿译', formation: '构词', onomatopoeic: '拟声',
  abbreviation: '缩略', unknown: '来源不明',
};

/** 义项标签里**有意不印**的长尾（原只在 label 桶，2026-12-31 五桶拆分后跨 register/usage/region/grammar/topic）（2026-10-25 值域快照：出现 <10 次的 149 个、合计 355 行）。
 *  地名（`Kaluga`）、模板错误（`error-lua-exec`）、英文限定语（`with-negation`）—— 印英文原词对中文读者是噪声，逐个译不值。
 *  🔴 **这是带锁的冻结名单**：契约闸 C11 断言库里每个值要么在 RU_USAGE_LABELS、要么在这里 ——
 *  源头加一个新值就红，不会像第一版那样 `?? null` **静默丢掉**。 */
export const RU_USAGE_UNPRINTED: ReadonlySet<string> = new Set([
  'Amur',
  'Ancient-Rome',
  'Arabic',
  'Aragón',
  'Arkhangelsk',
  'Armenia',
  'Armenian',
  'Australia',
  'Austria',
  'Azerbaijani',
  'Bern',
  'Brest',
  'British',
  'Canada',
  'Canadian-English',
  'Catholic',
  'China',
  'Chinese',
  'Crimea',
  'Czech-Republic',
  'East',
  'Eastern',
  'Egyptian',
  'Georgia',
  'Gothic',
  'Hinduism',
  'India',
  'Iran',
  'Iranian',
  'Ireland',
  'Israel',
  'Italy',
  'Jainism',
  'Japan',
  'Japanese',
  'Jewish',
  'Jáva',
  'Kaluga',
  'Kent',
  'Kursk',
  'Latin',
  'London',
  'Marxism',
  'Middle',
  'Min',
  'Mormonism',
  'Moscow',
  'Nazism',
  'New-Zealand',
  'Nizhegorod',
  'Norse',
  'North',
  'Northwestern',
  'Novgorod',
  'Oryol',
  'Perm',
  'Peru',
  'Protestant',
  'Riau',
  'Russian',
  'SP',
  'Smolensk',
  'Switzerland',
  'TV',
  'Thailand',
  'UK',
  'UPA',
  'US',
  'Western',
  'abessive',
  'ablative',
  'absolute',
  'absolutive',
  'addressee-masculine',
  'adessive',
  'adjectival',
  'affirmative',
  'agent',
  'allative',
  'ambitransitive',
  'approving',
  'article',
  'baby-talk',
  'calque',
  'capitalized',
  'causative',
  'common-gender',
  'completive',
  'concessive',
  'concrete',
  'definite',
  'definitive',
  'demonym',
  'diacritic',
  'distal',
  'ellipsis',
  'emphatic',
  'ergative',
  'error-lua-exec',
  'error-unknown-tag',
  'excessive',
  'expletive',
  'frequentative',
  'gender-neutral',
  'gerund',
  'habitual',
  'hard',
  'honorific',
  'imperative-only',
  'imperfect',
  'in-compounds',
  'including',
  'inclusive',
  'intensifier',
  'jargon',
  'material',
  'mnemonic',
  'name',
  'no-perfect',
  'no-plural',
  'nominal',
  'noun',
  'ordinal',
  'parenthetic',
  'particle',
  'paucal',
  'perfect',
  'physical',
  'polite',
  'positive',
  'possibly',
  'postpositional',
  'potential',
  'prospective',
  'reduced',
  'relative',
  'semelfactive',
  'soft',
  'special',
  'standard',
  'stressed',
  'stressed-preposition',
  'symbol',
  'term-of-address',
  'traditional',
  'unstressed',
  'verb',
  'with-negation',
  'without-noun',
]);


// ── 关系项标签（sense_relation.tags，2026-12-31 补）──
// 其他门都有这一列并在页面印中文徽标；ru 关系抽取原先没存。覆盖层只放
// common REL_TAG_LABELS / RU_GRAMMAR_LABELS / RU_USAGE_LABELS 没有的 68 个值。
export const RU_RELATION_TAG_LABELS: Record<string, string> = {
  deliberate: '故意', 'addressee-masculine': '男性受话者', 'addressee-feminine': '女性受话者',
  'addressee-singular': '单数受话者', 'gender-neutral': '中性',
  Belarusian: '白俄罗斯语', Kazakh: '哈萨克语', Azerbaijani: '阿塞拜疆语',
  Moldavian: '摩尔多瓦语', Kyrgyz: '吉尔吉斯语', Tajik: '塔吉克语', Turkmen: '土库曼语',
  Russian: '俄语', Greek: '希腊语', Norse: '古诺斯', Muslim: '穆斯林', Jewish: '犹太',
  Catholic: '天主教', Hinduism: '印度教', katakana: '片假名',
  Limburg: '林堡', Bern: '伯尔尼', Georgia: '格鲁吉亚', 'Saint-Petersburg': '圣彼得堡',
  Ukraine: '乌克兰', Russia: '俄罗斯', China: '中国', India: '印度', Peru: '秘鲁',
  Kursk: '库尔斯克', Pskov: '普斯科夫', Southern: '南部', 'Central-Asia': '中亚',
  'Middle-Ages': '中世纪', Ancient: '古代',
  relative: '关系', compound: '复合', patronymic: '父称', intimate: '亲昵',
  calque: '仿译', abstract: '抽象', concrete: '具体', variant: '变体',
  ellipsis: '省略', privative: '残缺', clipping: '截短词', '-i': '-i',
  continuative: '继续体', simplified: '简体', traditional: '繁体',
  toponymic: '地名', comeronym: '并列部分词', substantive: '名词性',
  contemplative: '静观体', reduced: '简略', expressively: '表情', irregular: '不规则',
  superior: '上位', demonym: '居民名', euphemism: '委婉语', scornfully: '轻蔑',
  'word-forming': '构词', officially: '正式', ordinal: '序数', neutral: '中性',
  elevatedly: '高雅', commonly: '常用', periphrastic: '迂说',
  'no-singulative': '无单数', cardinal: '基数', uninflected: '不变格',
  contemporary: '当代', possibly: '可能', initialism: '首字母缩写',
  prefix: '前缀', suffix: '后缀', phrase: '短语', surname: '姓氏', semelfactive: '一次体',
  name: '专名', 'proper-noun': '专名', particle: '语气词', symbol: '符号',
  // 关系类型自身的冗余标签不显示（与 common REL_TAG_LABELS 的 synonym/antonym 同规则）
  derived: '', 'alt-of': '', definition: '',
};

/** 关系项 tag → 中文；null = 未登记的未知值（契约闸 C11 会报）。已知但有意不印 (空串) 返回 ''。 */
export function ruRelTagLabel(tag: string): string | null {
  if (!tag) return null;
  if (Object.prototype.hasOwnProperty.call(REL_TAG_LABELS, tag)) return REL_TAG_LABELS[tag];
  if (Object.prototype.hasOwnProperty.call(RU_RELATION_TAG_LABELS, tag)) return RU_RELATION_TAG_LABELS[tag];
  if (Object.prototype.hasOwnProperty.call(RU_GRAMMAR_LABELS, tag)) return RU_GRAMMAR_LABELS[tag];
  if (Object.prototype.hasOwnProperty.call(RU_USAGE_LABELS, tag)) return RU_USAGE_LABELS[tag];
  return null;
}
