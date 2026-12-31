import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  GENDER_LABELS, POS_LABELS, REGISTER_LABELS, NUMBER_LABELS, TOPIC_LABELS,
  REL_LABELS, EXCHANGE_LABELS, TRANS_LABELS,
  ES_REGION_LABELS, ES_COMPASS_TAGS, ES_CONJ_LABELS, ES_EXAMPLE_TAG_LABELS, ES_RELATION_LABELS, esRelTagLabel, esRelationRank,
  IT_REGION_LABELS, IT_GRAMMAR_LABELS, IT_AUX_LABELS, IT_CONJ_LABELS, IT_NUMBER_NOTE_LABELS, IT_EXAMPLE_TAG_LABELS,
  IT_RELATION_LABELS, itRelationRank,
  itAudioRegion,
  FR_AUX_LABELS, FR_VGROUP_LABELS, FR_REGION_LABELS,
  FR_REGION_CODE_LABELS, FR_PRON_CONTEXT_LABELS, FR_EXAMPLE_TAG_LABELS,
  FR_RELATION_LABELS, frRelationRank,
  PT_VCONJ_LABELS, PT_REGION_LABELS, PT_EXAMPLE_TAG_LABELS, PT_RELATION_LABELS, ptRelationRank,
  DE_ARTICLE, DE_AUX_LABELS, DE_VCLASS_BASE, DE_REGION_LABELS, relTagLabel, DE_EXAMPLE_TAG_LABELS,
  DE_GENDER_LABELS, deGenderKey, DE_RELATION_LABELS, deRelationRank, DE_IDIOM_RELATION_KINDS,
  EN_REGION_LABELS, EN_PRON_TAG_REGION_LABELS, EN_RELATION_LABELS, EN_GRAMMAR_LABELS, enLabel, enSenseTopics, EN_EXAMPLE_TAG_LABELS,
  EN_COMPASS_TAGS, EN_REGION_NON_PLACE,
  enFormLabelMarked, enCollocIsParallelList, enRelationRank, enIsPlaceholderGloss,
  enSenseIsReadable, splitEnLegacyPos,
  etymologyDisplay, etymologyFull, audioChipLabels,
  JA_POS_LABELS, JA_KANJI_GRADE_LABELS, JA_RELATION_LABELS, JA_RELATION_SECTION, jaRelationRank, jaPitchType, JA_EXAMPLE_TAG_LABELS,
  JA_KANJI_READING_KIND, JA_KANJI_READING_SUBKIND, JA_KANJI_READING_ORDER,
  JA_REGISTER_LABELS, JA_REGION_LABELS, JA_GRAMMAR_LABELS, JA_USAGE_LABELS,
  jaVclassLabel, mostSpecificTopics, JA_INFL_GROUP_ORDER, jaInflGroup, jaInflLabelDisplay,
  KO_POS_LABELS, KO_RELATION_LABELS, koRelationRank, KO_ANNOTATION_KINDS, koRelationTagLabels, KO_EXAMPLE_TAG_LABELS,
  KO_CONJ_CLASS_LABELS, KO_CONJ_RULE_NOTES, koIpaWrap,
  KO_REGISTER_LABELS, KO_TOPIC_LABELS, KO_REGION_LABELS, KO_GRAMMAR_LABELS, KO_USAGE_LABELS,
  koHanjaIsMixed,
  koInflParts, koInflSortKey, koEumhunHun,
  VI_POS_LABELS, VI_RELATION_LABELS, viRelationRank, VI_DIALECT_LABELS, VI_ETYM_TYPE_LABELS,
  VI_SPELLING_RULE, VI_EDITION_LABELS, viEditionRank, VI_EXAMPLE_TAG_LABELS,
  VI_REGISTER_LABELS, VI_TOPIC_LABELS, VI_REGION_LABELS, VI_GRAMMAR_LABELS, VI_USAGE_LABELS,
  RU_POS_LABELS, RU_RELATION_LABELS, RU_ASPECT_SUBKIND_LABELS, RU_FAMILY_POS_LABELS, RU_FAMILY_FORM_LABELS,
  RU_ASPECT_LABELS, RU_GENDER_LABELS, RU_INFL_TAG_LABELS, RU_GRAMMAR_LABELS, RU_USAGE_LABELS, RU_USAGE_UNPRINTED,
  RU_EXAMPLE_TAG_LABELS, RU_EDITION_LABELS, RU_DIALECT_LABELS, RU_ETYM_TYPE_LABELS, RU_TOPIC_LABELS, ruRelTagLabel,
} from '@synapse-dict/dict-labels';
import { sensesByEtymFirstSeen, filterOrphanEtymKeys } from './sense-order';

// ---- Shared types ----

type LanguageMeta = { code: string; label: string; name: string; speak: string };

type SearchItem = {
  id: number;
  word: string;
  brief: string | null;
  pos: string | null;
  // 2026-09-12：有值 ＝ 这条不是词头本身，是从**搭配**反查到的。
  // `word` 是那条搭配的字面，`via.word` 才是能 `getEntry` 的词头 —— 点击落到后者。
  via?: { word: string; kind: 'collocation'; src: string | null } | null;
};

// English entry (legacy stardict schema)
// ⭐ 阶段 8（2026-09-08）：从**老扁平版**换成 v3 多表版。
//    老版读 `definition`/`translation`/`phonetic` 那几列 —— 阶段 0 把老表改名成
//    `legacy_dict` 之后它们整个不存在了。字段与 `dict-core/src/english.ts` 一一对应。
type EnForm = { form: string; label: string | null; kind: string };
type EnFormOf = { base: string; label: string | null; kind: string; clickable: boolean };
/** 徽标类名：5 类 5 色（2026-11-30）。用字面量而不是模板串拼接 ——
 *  `css-audit` 扫的是 TSX 里的类名字面量，`${kind}` 拼出来的它看不见。 */
/** 2026-12-03（用户定）：大小写同形词的**呈现规则**还没定（B37）——
 *  先不做 es 的「同形词」并列块，与 en 对齐；数据拆分与服务层 `homographs`
 *  保留，规则定了一起启用。 */
const SHOW_CASE_HOMOGRAPHS = false;

const EN_TAG_CLASS: Record<string, string> = {
  topic: 'badge tag topic',
  grammar: 'badge tag grammar',
  register: 'badge tag register',
  region: 'badge tag region',
  usage: 'badge tag usage',
};

type EnReading = { ipa: string; notation: string; region: string | null; regionLabel: string | null; src: string };
type EnAudio = { file: string; url: string | null; region: string | null;
                 regionSrc: string | null; speaker: string | null };
type EnExample = { senseId: number | null; text: string; zh: string | null; ref: string | null; modern: string | null;
  tags: string | null };   // B31：源头例句标签（搭配…），`|` 分隔
type EnSense = {
  id: number; rank: number; pos: string | null; en: string | null; zh: string | null;
  /** 义项中文的来源：model:def ／ template:form_of ／ ecdict-core ／ ecdict */
  src: string | null;
  /** 词源键（**不透明**，形如 `en-edition:1`）。老词典层那 276 万条没有 ⇒ null。
   *  页面上的序号由 `etymOrder()` 按出场顺序重排，不回显源头编号。 */
  etymKey?: string | null;
  tags: { kind: string; value: string }[];
  relations: { kind: string; targets: { word: string; clickable: boolean }[] }[];
  altOf: { target: string; clickable: boolean }[];
  examples: EnExample[];
};
type EnEntry = {
  lang: 'en';
  id: number; word: string; pos: string | null; isLemma: boolean;
  rulers: { examTag: string | null;
            bnc: number | null; freqRank: number | null; freqZipf: number | null };
  readings: EnReading[];
  audio: EnAudio[];
  senses: EnSense[];
  /** 2026-12-01：词条级例句（`sense_id IS NULL`，131 条 / 82 词） */
  looseExamples: EnExample[];
  /** 2026-12-11 P2：多词表达（`phrase` 表，hidden=0）。 */
  collocations: { text: string; zh: string | null; src: string | null;
    kind?: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
    senseId?: number | null }[];
  forms: EnForm[];
  formOf: EnFormOf[];
  relations: { kind: string; targets: { word: string; clickable: boolean }[] }[];
  /** 🔴 **六成的词只有这个**（`legacy_gloss`）—— senses 空而本字段非空是正常形态 */
  legacy: { text: string; qual: string } | null;
  /**
   * 词源正文（2026-09-14）。键是 `EnSense.etymKey` 那把**不透明键**，值是**源头全文**。
   * ⚠️ 服务层端的是全文，页面只印 `etymologyDisplay()` 压过的第一句 ——
   *    全文永远在库里（用户 2026-09-14：线上只放 sqlite，要能看全部信息）。
   * ⚠️ 可选：老词典层那批词一条词源都没有，这个字段会是空对象。
   */
  etymologyTexts?: Record<string, string>;
  /** 我们抽过哪些维基版的词源正文。没抽过的版，组件必须闭嘴（见 `EtymologyNote`）。 */
  etymologyEditions?: string[];
};

// Spanish entry (西语专属；数据源自 kaikki，经 es/build.py 产出扁平 dict 表)
type SpanishSense = {
  en: string | null;   // 英文版的英文 gloss
  es: string | null;   // 西语版的西语单语定义；与 en 互斥互补，同一行呈现
  zh: string | null;
  pos: string | null;
  gender: string | null;
  regions: string[];
  registers: string[];
  numbers: string[];
};
type SpanishPhrase = { text: string; zh: string | null;
  /** 出处：`llm:doubao`（模型生成，无外部来源）/ `kaikki:*`（词典收录）。
   *  由 `PhraseSection` 翻成人话。**别在这里判断可信不可信** ——
   *  那张表只有一份，在 `dict-labels/src/common.ts` 的 `SRC_LABELS`。 */
  src: string | null;
  /** 2026-12-11 P2：固定表达类型，页面按它分三组。 */
  kind?: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  senseId?: number | null;
  /** 本语言的原文定义。**只有 it 从 kaikki 子条目搬来的 303 条有**；
   *  其余四门恒为 undefined。 */
  srcText?: string | null };
type SpanishAudio = {
  file: string; url: string | null; ipa: string | null;
  speaker: string | null; region: string | null;
  regionSrc: string | null; kind: string;
};
// 工具合成音（Piper）。方针④三级兜底的中间那级：真人 > 工具生成 > 浏览器 TTS。
// 服务端已经 stat 过文件，出现在这个数组里就是**确实有**，前端不必再探 404。
type SpanishTts = { accent: 'spain' | 'latam'; url: string; voice: string };
// 西语版自有义项。与 SpanishSense.es 不同：那是按行号对齐的同一条义项的西语说法，
// 这是西语版自己的一套编号（hacer 我们 15 条、它 59 条），独立成块展示。
type SpanishEsSense = {
  idx: number; gloss: string; posTitle: string | null; tags: string[];
  zh: string | null;
  enI: number | null;   // 对应上面第几条义项；null = 英文版没有这个义项
};
type SpanishBase = {
  word: string;
  pos: string | null;
  phonetic: string | null;
  senses: SpanishSense[];
};
type SpanishEntry = {
  /** 词源正文（2026-09-14）。键是义项的 `etymKey`，值是**源头原文全文**；
   *  页面只印 `etymologyDisplay()`：第一句压到 ≤220 字（长的可展开全文）。**没抽过的版查不到 ⇒ 不许说「源头未给出」**。 */
  etymologyTexts?: Record<string, string>;
  /** 我们抽过哪些维基版的词源正文。没抽过的版，组件必须闭嘴（见 `EtymologyNote`）。 */
  etymologyEditions?: string[];
  lang: string;
  id: number;
  word: string;
  phonetic: string | null;       // España 半岛（含 θ）
  phoneticLatam: string | null;  // América seseo（θ→s 派生）
  /** 主音在源头标的地区（`es-ES` / `es-419` / null）；单音时用来给胶囊贴地区标签。 */
  phoneticRegion: string | null;
  /** 源头是否有拉美音位行（2026-12-03）。用来区分「只有半岛」和「拉美音与半岛相同」。 */
  phoneticHasLatam: boolean;
  /** 主音对应的窄式（同一组读音的 `[...]`）；没有就 null。2026-12-02。 */
  phoneticNarrow: string | null;
  phoneticLatamNarrow: string | null;
  /** 其余读音**按组**（音位 + 窄式配对）。主音组不在这里。默认折叠为「更多读音」。 */
  readings: { phon: string | null; narrow: string | null; region: string | null }[];
  pos: string | null;
  isLemma: boolean;
  reflexive: boolean;
  gender: string | null;         // m / f / mf（el/la）
  plural: string | null;         // 不规则复数
  feminine: string | null;       // 阴性形（actor→actriz / rojo→roja）
  conjugation: string | null;    // 1 / 2 / 3（-ar/-er/-ir）
  stemChange: string | null;     // 词干变化 e→ie / o→ue / e→i / u→ue
  pp: string | null;             // 过去分词（不规则）
  transitivity: string | null;   // t / i / ti
  comparative: string | null;    // 不规则比较级
  level: string | null;          // CEFR
  senses: SpanishSense[];
  collocations: SpanishPhrase[];
  examples: SpanishExample[];
  relations: SpanishRelation[];
  audios: SpanishAudio[];
  esSenses: SpanishEsSense[];
  unifiedSenses: SpanishUnifiedSense[];
  tts: SpanishTts[];
  baseForms: string[];
  bases: SpanishBase[];
  inflNotes: string[];
  /** 结构化说明（2026-12-03）：原形 + 标签，原形在页面上可点击。 */
  inflItems: Array<{ base: string | null; label: string }>;
  // 反查：以本词为原形的词形变化（2026-08-20）。只在**补收的无释义词头**上有值 ——
  // 见 SpanishEntryView 里那段注释。服务端已按 60 条封顶。
  forms: { word: string; label: string }[];
  homographs: SpanishHomograph[];
  flag: string | null;
};

// 统一义项层（`sense`/`sense_gloss`/`sense_tag` 三张表）。2026-08-07。
// 取代 `senses` + `esSenses` 两块：那两块是**同一个词的两套义项并列**
// （`banco` 显示 4+7=11 条，「银行」出现两次），新的是归并后的一套（7 条，一条不丢）。
// `title` 是最短的那条中文、`detail` 是明显更长的那条，服务端已挑好，前端不再判断。
// 例句与词汇关系。2026-08-07 接入 —— 库里躺了很久、界面一条没显示过。
// 两者都带 `senseId`，所以挂在**对应的义项下面**，不是笼统堆在词条末尾。
type SpanishExample = {
  id: number; senseId: number | null; text: string; zh: string | null; ref: string | null;
  tags: string | null;           // B31：源头例句标签（搭配…），`|` 分隔
};
type SpanishRelation = {
  senseId: number | null; kind: string; target: string; tags: string[]; linkable: boolean;
};

// 同形词：拼写只差大小写的另一个词条。同页并列显示（像纸质词典的 virgo¹ / Virgo²）。
// 🔴 西语用大小写承载词汇区别，而查询是 NOCASE —— 用户输 `sandwich` 得看得到
//    `Sandwich`（地名），否则那个词条对他不存在。
type SpanishHomograph = {
  id: number; word: string; pos: string | null; phonetic: string | null;
  senses: SpanishUnifiedSense[];
};

type SpanishUnifiedSense = {
  /** 词源键（**不透明**，形如 `en-edition:1`）。没有就 null。
   *  ⭐ 分组据此断开：**词性相同且词源相同**才合并；页面序号由 `etymOrder()` 重排。 */
  etymKey?: string | null;
  id: number;
  rank: number;
  pos: string | null;
  gender: string | null;
  title: string;
  detail: string | null;
  en: string | null;
  es: string | null;
  topics: string[];
  regions: string[];
  registers: string[];
  numbers: string[];
  /** 2026-12-04：逐义项语法标签（`transitive` / `intransitive`）。 */
  grammar: string[];
};

// Italian entry (意语专属 schema：本质字段 aux/conj/gender/plural 为一等公民)
type ItExample = { text: string; zh: string | null; en: string | null; ref: string | null;
  tags: string | null };   // B31：源头例句标签（搭配…），`|` 分隔
type ItSense = {
  /** 义项主键（搭配→义项跳转用）。 */
  id: number;
  /** 这条义项自己的语义关系（2026-09-12 补）。词条级那一份只留没有义项归属的。 */
  relations: ItRelationGroup[];
  /** 词源键（**不透明**，形如 `en-edition:1`）。没有就 null。
   *  ⭐ 分组据此断开：**词性相同且词源相同**才合并；页面序号由 `etymOrder()` 重排。 */
  etymKey?: string | null;
  en: string | null;
  zh: string | null;
  it: string | null;       // 意语版原文释义（`sense_gloss.lang='it'`，89,531 条）
  pos: string | null;
  gender: string | null;   // 逐义项性别 m/f（双性名词 il radio 半径 vs la radio 收音机）
  regions: string[];
  registers: string[];
  /** 逐义项语法标签（及物/不及物/自反…），**只在动词词条上有值**。
   *  🔴 2026-09-15 补进这个类型 —— 服务层 `ItalianSense.grammar` 一直在算、
   *     API 一直在发，而 web 侧的这份镜像类型里**压根没这个字段**，
   *     于是 18,818 条及物性标签没有任何一处能读到它。
   *     `[[it-display-layer-stage8]]`：三层数据全绿，接上展示层才看得见。 */
  grammar: string[];
  /** 这条义项自己的异体指针（`sense_relation.kind='alt_of'`，全库 7,995 条）。
   *  🔴 2026-12-04：服务层 `ItalianSense.altOf` 一直在返回，而 web 侧这份镜像
   *    类型**压根没这个字段**、组件也没渲染 —— 7,995 条异体从建库起一个用户没看见。
   *    与 2026-09-15 的 `grammar` 同形状：「三层数据全绿，展示层没接」
   *    （`[[it-display-layer-stage8]]`）。 */
  altOf: { target: string; zh: string | null }[];
  examples: ItExample[];   // 挂在这条义项上的例句（阶段 8 接上）
  entryId: number | null;  // 这条义项属于哪个词条（同词形多词条时用来分组）
};
type ItReading = {
  ipa: string; notation: string; src: string; isPrimary: boolean;
  entryIds: number[];       // 属于哪几个词条；空 = 各词条共用（见 dict-core 的注释）
};
type ItAudio = {
  file: string; url: string; ogg: string | null;
  speaker: string | null; region: string | null;   // region 是法语原值，展示前过 itAudioRegion
};
type ItPlural = { form: string; gender: string | null };
type ItRelationGroup = {
  kind: string; targets: { word: string; linkable: boolean }[];
};
type ItPhrase = { text: string; zh: string | null;
  /** 出处：`llm:doubao`（模型生成，无外部来源）/ `kaikki:*`（词典收录）。
   *  由 `PhraseSection` 翻成人话。**别在这里判断可信不可信** ——
   *  那张表只有一份，在 `dict-labels/src/common.ts` 的 `SRC_LABELS`。 */
  src: string | null;
  /** 2026-12-11 P2：固定表达类型，页面按它分三组。 */
  kind?: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  senseId?: number | null;
  /** 本语言的原文定义。**只有 it 从 kaikki 子条目搬来的 303 条有**；
   *  其余四门恒为 undefined。 */
  srcText?: string | null };
type ItBase = {
  word: string;
  pos: string | null;
  ipa: string | null;
  aux: string | null;
  gender: string | null;
  senses: ItSense[];
};
type ItEntry = {
  /** 词源正文（2026-09-14）。键是义项的 `etymKey`，值是**源头原文全文**；
   *  页面只印 `etymologyDisplay()`：第一句压到 ≤220 字（长的可展开全文）。**没抽过的版查不到 ⇒ 不许说「源头未给出」**。 */
  etymologyTexts?: Record<string, string>;
  /** 我们抽过哪些维基版的词源正文。没抽过的版，组件必须闭嘴（见 `EtymologyNote`）。 */
  etymologyEditions?: string[];
  lang: 'it';
  id: number;
  word: string;
  ipa: string | null;
  pos: string | null;
  isLemma: boolean;
  aux: string | null;
  conj: string | null;
  transitivity: string | null;
  pronominal: boolean;
  gender: string | null;
  plural: string | null;
  pluralGender: string | null;
  plurals: ItPlural[];          // 全部复数形（双复数 braccia/bracci）
  numberNote: string | null;
  level: string | null;
  senses: ItSense[];
  collocations: ItPhrase[];
  baseForms: string[];
  bases: ItBase[];
  // —— 阶段 8 接上展示层的四样（数据分别在阶段 4/5/6a 就落库了，界面一条没显示过）——
  readings: ItReading[];        // 全部读音；`ipa` 是其中 isPrimary 那条
  audios: ItAudio[];            // 真人录音（方针④第一级）
  examples: ItExample[];        // 挂不上具体义项的例句
  relations: ItRelationGroup[]; // 近义/反义/上下位…
  inflNotes: string[];
  /** 2026-12-04（it 美化）：变位说明的结构化形态（原形 + 标签），原形可点。 */
  inflItems: Array<{ base: string | null; label: string }>;
  // 🔴 2026-08-28 阶段 9 补：这两个字段 `italian.ts` 早就在返回、组件也早就在用
  //    （1778 行的词头徽标归属、1951 行的反身指针），**只有这份类型声明漏了**
  //    ⇒ `npm run typecheck` 一直红三条，而 `npm run build` 依赖 typecheck ⇒ 打不出包。
  //    这正是本文件 226 行那条记账说的「契约的第二份抄写，编译器不会提醒跨包漂移」。
  //    ⚠️ 这是 **it 侧**的遗留，不是 fr 的。只补类型声明，行为一个字节没改。
  posWithSenses: string[];      // 有可见义项的词性（词头徽标据此判归属）
  reflexiveOf: string[];        // 反身式指回的原形
};

// —— 法语（fr）：法语专属 shape，与 es/it 解耦 ——
type FrSense = {
  /** 这条义项自己的语义关系（2026-09-12 补）。词条级那一份只留没有义项归属的。 */
  relations: FrRelationGroup[];
  /** 词源键（**不透明**，形如 `en-edition:1`）。没有就 null。
   *  ⭐ 分组据此断开：**词性相同且词源相同**才合并；页面序号由 `etymOrder()` 重排。 */
  etymKey?: string | null;
  en: string | null;
  zh: string | null;
  pos: string | null;
  gender: string | null;
  regions: string[];
  registers: string[];
  id: number;               // 阶段 8：例句按 senseId 归到义项下要用
  fr: string | null;        // 法语原文定义（阶段 1.5 裁决收回来的，96.0% 覆盖）

  topics: string[];        // 领域标签（族 C，2026-08-27）
  /** 2026-12-09：这条义项自己的 alt_of（异体/省略形式）。 */
  altOf: FrAltOf[];
};
type FrPhrase = { text: string; zh: string | null;
  /** 出处：`llm:doubao`（模型生成，无外部来源）/ `kaikki:*`（词典收录）。
   *  由 `PhraseSection` 翻成人话。**别在这里判断可信不可信** ——
   *  那张表只有一份，在 `dict-labels/src/common.ts` 的 `SRC_LABELS`。 */
  src: string | null;
  /** 2026-12-11 P2：固定表达类型，页面按它分三组。 */
  kind?: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  senseId?: number | null;
  /** 本语言的原文定义。**只有 it 从 kaikki 子条目搬来的 303 条有**；
   *  其余四门恒为 undefined。 */
  srcText?: string | null };
// 🔴 阶段 8 新增。⚠️ 这几个类型是 `packages/dict-core/src/french.ts` 契约的**第二份抄写**
//    （六个语种都这样）—— 改服务端类型必须同步改这里，编译器不会提醒跨包漂移。
//    📋 记账：契约该只有一份，六份类型声明合并是独立一件事，不在阶段 8 做。
type FrReading = {
  ipa: string; notation: string | null; region: string | null;
  src: string | null; isPrimary: boolean;
  pos: string | null;            // 这条读音属于哪个词性的词条；null = 无词性坐标
  context: string | null;        // 语境变体，目前只有 'liaison'（连诵形）
};
type FrExample = {
  senseId: number | null; text: string; zh: string | null;
  en: string | null; ref: string | null; bold: Array<[number, number]>;
  tags: string | null;           // B31：源头例句标签（搭配／谚语／转义…），`|` 分隔
};
type FrRelationGroup = {
  kind: string;
  targets: Array<{ word: string; clickable: boolean }>;
};
type FrAltOf = { target: string; zh: string | null; clickable: boolean };
type FrForm = { form: string; label: string | null };
type FrBase = {
  word: string;
  pos: string | null;
  ipa: string | null;
  aux: string | null;
  gender: string | null;
  senses: FrSense[];
};
type FrEntry = {
  /** 词源正文（2026-09-14）。键是义项的 `etymKey`，值是**源头原文全文**；
   *  页面只印 `etymologyDisplay()`：第一句压到 ≤220 字（长的可展开全文）。**没抽过的版查不到 ⇒ 不许说「源头未给出」**。 */
  etymologyTexts?: Record<string, string>;
  /** 我们抽过哪些维基版的词源正文。没抽过的版，组件必须闭嘴（见 `EtymologyNote`）。 */
  etymologyEditions?: string[];
  lang: 'fr';
  id: number;
  word: string;
  ipa: string | null;
  pos: string | null;
  isLemma: boolean;
  aux: string | null;
  vgroup: string | null;
  transitivity: string | null;
  pronominal: boolean;
  pp: string | null;
  gender: string | null;
  plural: string | null;
  feminine: string | null;
  invariable: boolean;
  adjPos: string | null;
  government: string | null;
  comparative: string | null;
  level: string | null;
  senses: FrSense[];
  readings: FrReading[];
  examples: FrExample[];
  collocations: FrPhrase[];
  forms: FrForm[];
  altOf: FrAltOf[];
  relations: FrRelationGroup[];   // 近义/反义/上下位…（阶段 5 补做 2026-08-27）
  baseForms: string[];
  bases: FrBase[];
  // 🔴 2026-08-31：后端一直在返回 `inflections`（**带原形**），前端这份副本只抄了
  //    `inflNotes`（只有标签）。后果在 `été` 上一眼可见：它同时是 `être` 和 `aller`
  //    的过去分词，页面印出「过去分词 / 过去分词」两条一模一样的标签，再另起一块列两个原形
  //    —— **读者无法把标签和原形对上**。3,402 个词形是这个形状。
  //    pt 那边一直是配对写法（`bancar 的陈述式现在时第一人称单数`）。
  inflections: { base: string; label: string | null; clickable: boolean }[];
  inflNotes: string[];
  // 🔴🔴 2026-08-31：库里 392,013 条真人录音，服务层与展示层**都没接**（收尾单 C28）。
  //    用户 2026-08-29 定「归六语种统一做那轮」、08-31 确认「统一做」⇒ 本次接上，
  //    与 es/it/pt 共用 `HumanAudioRow`（内联小按钮、带地区来源、死链回退 TTS）。
  audio: { file: string; url: string | null; ipa: string | null;
           speaker: string | null; region: string | null; regionSrc: string | null }[];
  flag: string | null;
};

// —— 葡萄牙语（pt）：双读音(巴西 pt-BR + 葡萄牙 pt-PT)，与 es/it/fr 解耦 ——
// ⚠️ 这一份是 `packages/dict-core/src/portuguese.ts` 那些类型的**前端副本**
//    （六个语种都是这么写的）。2026-08-30 阶段 8 把服务改成 v3 多表版，
//    这里必须跟着改 —— 不改的话新字段在编译期就报「不存在」，改漏了则渲染不出来。
type PtSense = {
  /** 词源键（**不透明**，形如 `en-edition:1`）。没有就 null。
   *  ⭐ 分组据此断开：**词性相同且词源相同**才合并；页面序号由 `etymOrder()` 重排。 */
  etymKey?: string | null;
  id: number;
  en: string | null;
  zh: string | null;
  pt: string | null;          // 葡语原文定义（阶段 1.5a）
  pos: string | null;
  gender: string | null;
  regions: string[];
  registers: string[];
  topics: string[];
  // 🔴 **逐义项的语义关系**（2026-08-31 接）。es 早就是这么渲染的，it/fr/pt 一直拍平在词条级 ——
  //    `pinta` 8 个义项，查「痣」的读者会看到另外两个粗俗义项的 110 个近义词混在一起。
  relations: PtRelationGroup[];
  altOf: PtAltOf[];          // 这条义项自己的异体指针（价值是让目标可点 + 带上它的中文）
};
type PtReading = {
  ipa: string; notation: string | null; region: string | null;
  pos: string | null; src: string | null;
};
type PtExample = {
  senseId: number | null; text: string; zh: string | null;
  en: string | null; ref: string | null; bold: Array<[number, number]>;
  tags: string | null;           // B31：源头例句标签（搭配／谚语），`|` 分隔
};
type PtInflection = { base: string; label: string | null; clickable: boolean };
type PtForm = { form: string; label: string | null };
type PtAltOf = { target: string; zh: string | null; clickable: boolean };
type PtRelationTarget = { word: string; clickable: boolean };
type PtRelationGroup = { kind: string; targets: PtRelationTarget[] };

// 搭配详情页的载荷（2026-09-14）。
// ⚠️ 这是 `packages/dict-core/src/phrase.ts` 里 `PhraseDetail` 的**前端副本** ——
//    `dict-core` 依赖 `node:sqlite`，浏览器端引不进来，所以本文件里所有跨端类型
//    都是抄一份（见 FrEntry / PtEntry 那两处同样的说明）。改一边记得改另一边；
//    契约闸 `contract-check-phrase.tsx` 直接拿服务层的真数据喂这个组件，抄漂了当场就红。
type PhraseDetail = {
  lang: string;
  text: string;
  headword: string | null;
  zh: string | null;
  srcText: string | null;
  owners: string[];
  parts: { word: string; clickable: boolean }[];
};
type PtAudio = {
  url: string; region: string | null; regionSrc: string | null; speaker: string | null;
};
type PtPhrase = { text: string; zh: string | null;
  /** 出处：`llm:doubao`（模型生成，无外部来源）/ `kaikki:*`（词典收录）。
   *  由 `PhraseSection` 翻成人话。**别在这里判断可信不可信** ——
   *  那张表只有一份，在 `dict-labels/src/common.ts` 的 `SRC_LABELS`。 */
  src: string | null;
  /** 2026-12-11 P2：固定表达类型，页面按它分三组。 */
  kind?: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  senseId?: number | null;
  /** 本语言的原文定义。**只有 it 从 kaikki 子条目搬来的 303 条有**；
   *  其余四门恒为 undefined。 */
  srcText?: string | null };
type PtBase = {
  word: string;
  pos: string | null;
  ipaBr: string | null;
  ipaPt: string | null;
  gender: string | null;
  senses: PtSense[];
};
type PtEntry = {
  /** 词源正文（2026-09-14）。键是义项的 `etymKey`，值是**源头原文全文**；
   *  页面只印 `etymologyDisplay()`：第一句压到 ≤220 字（长的可展开全文）。**没抽过的版查不到 ⇒ 不许说「源头未给出」**。 */
  etymologyTexts?: Record<string, string>;
  /** 我们抽过哪些维基版的词源正文。没抽过的版，组件必须闭嘴（见 `EtymologyNote`）。 */
  etymologyEditions?: string[];
  lang: 'pt';
  id: number;
  word: string;
  ipaBr: string | null;
  ipaPt: string | null;
  pos: string | null;
  isLemma: boolean;
  vconj: string | null;
  transitivity: string | null;
  pronominal: boolean;
  pp: string | null;
  ppShort: string | null;
  gender: string | null;
  plural: string | null;
  feminine: string | null;
  comparative: string | null;
  adjPos: string | null;
  government: string | null;
  level: string | null;
  freqZipf: number | null;
  senses: PtSense[];
  readings: PtReading[];
  examples: PtExample[];
  collocations: PtPhrase[];
  inflections: PtInflection[];
  forms: PtForm[];
  relations: PtRelationGroup[];
  altOf: PtAltOf[];
  audio: PtAudio[];
  baseForms: string[];
  bases: PtBase[];
  flag: string | null;
};

// 🔴 2026-09-04 阶段 8：跟着 `german.ts` 的 v3 重写一起改。
//    类型漂开的代价是编译期就能看见的（这次 20 个 TS2339），
//    比"接口返回了但页面不显示"那种沉默缺陷便宜得多。
type DeRelTarget = { word: string; clickable: boolean };
type DeRelGroup = { kind: string; targets: DeRelTarget[] };
type DeAltOf = { target: string; zh: string | null; clickable: boolean };
type DeSense = {
  /** 词源键（**不透明**，形如 `en-edition:1`）。没有就 null。
   *  ⭐ 分组据此断开：**词性相同且词源相同**才合并；页面序号由 `etymOrder()` 重排。 */
  etymKey?: string | null;
  id: number;
  en: string | null;
  zh: string | null;
  de: string | null;          // 德语原文释义（三语方针的「本语言」那一支，171,313 条）
  pos: string | null;
  gender: string | null;
  regions: string[];
  registers: string[];
  relations: DeRelGroup[];
  altOf: DeAltOf[];
};
type DeReading = {
  ipa: string; notation: string | null; region: string | null;
  pos: string | null; primary: boolean; src: string | null;
};
type DeExample = { senseId: number | null; text: string; zh: string | null; ref: string | null;
  tags: string | null };   // B31：源头例句标签（转义），`|` 分隔
type DeInflection = { base: string; label: string | null; clickable: boolean };
type DeForm = { form: string; label: string | null };
type DeAudio = { url: string; region: string | null; regionSrc: string | null; speaker: string | null };
type DePhrase = { text: string; zh: string | null;
  /** 出处：`llm:doubao` / `kaikki:expressions` / `kaikki:proverbs` / `dict:phrase-entry`。
   *  由 `PhraseSection` 翻成人话。**别在这里判断可信不可信** ——
   *  那张表只有一份，在 `dict-labels/src/common.ts` 的 `SRC_LABELS`。 */
  src: string | null;
  /** 2026-12-11 P1：多词表达类型，决定页面分组（见 `DePhraseSection`）。 */
  kind: string;
  /** 挂到哪条义项（B 的 sense_index 能挂上时才有；C 为 null）。 */
  senseId: number | null;
  /** 本语言的原文定义。**只有 it 从 kaikki 子条目搬来的 303 条有**；
   *  其余四门恒为 undefined。 */
  srcText?: string | null };
type DeBase = {
  word: string;
  pos: string | null;
  ipa: string | null;
  gender: string | null;
  senses: DeSense[];
};
type DeEntry = {
  /** 词源正文（2026-09-14）。键是义项的 `etymKey`，值是**源头原文全文**；
   *  页面只印 `etymologyDisplay()`：第一句压到 ≤220 字（长的可展开全文）。**没抽过的版查不到 ⇒ 不许说「源头未给出」**。 */
  etymologyTexts?: Record<string, string>;
  /** 我们抽过哪些维基版的词源正文。没抽过的版，组件必须闭嘴（见 `EtymologyNote`）。 */
  etymologyEditions?: string[];
  lang: 'de';
  id: number;
  word: string;
  ipa: string | null;
  pos: string | null;
  isLemma: boolean;
  gender: string | null;        // m / f / n / mf（der/die/das；单性别词主性别）
  genitive: string | null;      // 属格单数
  plural: string | null;        // 复数
  nounVariants: { g: string; gen: string | null; pl: string | null }[]; // 多性别名词逐性别范式束
  aux: string | null;           // haben / sein / both
  praeteritum: string | null;   // 过去式
  partizip2: string | null;     // 过去分词
  vclass: string | null;        // weak / strong / mixed（可带 ablaut 类号）
  separable: boolean;           // 可分动词
  sepPrefix: string | null;     // 可分前缀
  reflexive: boolean;           // 反身 sich
  comparative: string | null;
  superlative: string | null;
  government: string | null;    // 支配 Rektion（helfen +Dat、warten auf +Akk）
  level: string | null;
  senses: DeSense[];
  collocations: DePhrase[];
  bases: DeBase[];
  // —— v3 多表（阶段 8 接上）——
  readings: DeReading[];
  examples: DeExample[];
  inflections: DeInflection[];   // 这个词是谁的变形
  derivations: DeInflection[];   // 构词，**单独一区**（收尾单 C13）
  forms: DeForm[];               // 词元页反过来看：它有哪些形式
  derivedForms: DeForm[];        // 词元页反过来看：**它派生出了谁**（C38，与变形分区）
  relations: DeRelGroup[];       // 词条级
  audio: DeAudio[];
  freqZipf: number | null;
};

// ── 日语（2026-09-16，阶段 8）──
// 🔴 这是**第一门形态与前六门不同构**的语言，三个字段是别处没有的：
//    `readings[].kana/romaji/pitchPos` —— 假名读音、罗马字、重音核位置
//    `kanjiGrade`                       —— 常用/教育/人名用/表外（单字条目才有）
//    `seeAlso`                          —— 🔴 **与 `altOf` 分开**：同音索引页
//       （`いぬ → 犬 狗 戌 率寝 寝ぬ 去ぬ`）在数据层被有意降级成「同音词」，
//       就是为了不断言它们是异体字。印成「异体」以外的断言词(=「同音词的异体」)不行；
//       2026-12-18 用户定：标签统一用「异体」（与其余语言一致）。
type JaReading = {
  kana: string | null; kanaHist: string | null; romaji: string | null;
  ipa: string | null; notation: string | null;
  pitchMark: string | null; pitchPos: number | null; mora: number | null;
  pos: string | null; src: string | null;
};
type JaSense = {
  // ⚠️ 这里是 `packages/dict-core/src/japanese.ts` 的 `JapaneseSense` 的**手抄副本**。
  //    加字段时两处都要改 —— `kana` 这次就是只加了那边、这边 `tsc` 当场报了
  //    `Property 'kana' does not exist`。**手抄的类型没有闸，靠 tsc 兜住。**
  id: number; etymKey: string | null; kana: string | null; umbrella: string | null;
  zh: string | null; ja: string | null; en: string | null; pos: string | null;
  // 义项标签（阶段 1d）。五个桶分开，各有各的画法。
  topics: string[]; registers: string[]; regions: string[];
  grammar: string[]; usage: string[];
  relations: Array<{ kind: string; targets: Array<{ word: string; clickable: boolean }> }>;
};
type JaExample = {
  senseId: number | null; text: string; zh: string | null; en: string | null;
  roman: string | null; ruby: Array<[string, string]>;
  ref: string | null; bold: Array<[number, number]>;
  tags: string | null;           // B31：源头例句标签（搭配／谚语…），`|` 分隔
};
// 汉字音訓読み（阶段 4c）。⚠️ 同样是 `japanese.ts` 的**手抄副本**，见 `JaSense` 那条注释。
type JaKanjiReading = {
  kana: string; kanaStem: string; okurigana: string | null;
  kind: string; subkind: string | null; isJoyo: boolean;
};
type JaPointer = { target: string; zh: string | null; clickable: boolean };
type JaPhrase = {
  text: string; zh: string | null; src: string | null; srcText: string | null;
  kind: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  senseId: number | null;
};
type JaEntry = {
  lang: 'ja'; id: number; word: string; pos: string | null;
  kanjiGrade: string | null; vclass: string | null;
  freqZipf: number | null; isLemma: boolean;
  /** 词源正文全文，键＝`${edition}:${etym_no}`；页面只印 `etymologyDisplay()` 压过的第一句。 */
  etymologyTexts?: Record<string, string>;
  /** 我们抽过哪些维基版的词源正文。没抽过的版，组件必须闭嘴（见 `EtymologyNote`）。 */
  etymologyEditions?: string[];
  readings: JaReading[];
  kanjiReadings: JaKanjiReading[];
  senses: JaSense[];
  examples: JaExample[];
  inflections: Array<{ base: string; label: string | null; clickable: boolean }>;
  relations: Array<{ kind: string; targets: Array<{ word: string; clickable: boolean }> }>;
  altOf: JaPointer[];
  seeAlso: JaPointer[];
  audio: Array<{ url: string; file: string; speaker: string | null; kind: string }>;
  /** 多词表达（固定表达 / 谚语 / 搭配），服务层已过滤 hidden=0。 */
  collocations: JaPhrase[];
  // ⚠️ `labels` 是**复数**：`食べられます` 对 `食べる` 同时是被动敬体和可能敬体。
  //    服务层原来 `MIN(label_zh)` 只留一个，9.0% 的组合被静默压掉了。
  bases: Array<{ word: string; labels: string[]; romaji: string | null; clickable: boolean }>;
};

// 🔴 加新语种时**这一行必须跟着改**。忘了改的症状不是编译失败，而是
//    `entry as JaEntry` 报「两个类型没有足够重叠」—— 这次 tsc 逮到了；
//    但如果新类型恰好与某个旧类型形状接近，它会**静默通过**并在运行时读到 undefined。
//    ⇒ `scripts/contract/service_api.ts` 那道闸盯的是服务层，这里盯的是展示层。
type AnyEntry = EnEntry | SpanishEntry | ItEntry | FrEntry | PtEntry | DeEntry | JaEntry
  | KoEntry | ViEntry;

// 'rate' = throttled by the API (429/503); 'network' = anything else went wrong.
type FetchError = 'rate' | 'network';

/**
 * 欢迎页的「试试这些词」。**每门已注册的语言都必须在这里有一行。**
 *
 * 🔴 2026-09-17：日语上线之后这张表没跟着加，欢迎页照旧列着
 *    serene / ephemeral / resilience —— 六个英文词摆在日语词典的首页上，
 *    是用户截图问出来的。缺陷本身一行就能补，问题在于**它凭什么能活到用户手上**：
 *    取用处写的是 `EXAMPLES[lang] || EXAMPLES.en`，缺一门语言不报错、不空白，
 *    而是体面地端出另一门语言的词 —— 与 `[[it-display-layer-stage8]]` 里
 *    `|| g.kind` 把缺失的中文名伪装成英文内容**是同一个形状**：
 *    **兜底越体面，缺陷越难发现。**
 *
 * ⇒ 两处一起改：取用处不再回退到英语（见下方 `EXAMPLES[lang] ?? []`），
 *   并且 `contract-check.tsx` 的 `examplesGuard()` 盯死两件事 ——
 *   ① `LANGUAGES` 里每个码都有自己的一行；
 *   ② 这一行里的词**在该语种库里真查得到**（判据是「点进去有东西」，
 *      不是「字符串非空」，`[[criteria-from-meaning-not-form]]`）。
 *
 * 挑词的口径：能代表这门语言、且**词条页确实有料**。
 * 日语那六个各带一类本语种特有字段 ——
 *   猫（录音 2 条 / 声调 néꜜkò）、桜（さくら・おう 两读）、食べる（一段活用 70 形）、
 *   痛い（形容词活用 36 形 + 振假名例句）、勉強（サ変 `vclass`）、時間（15 条带振假名例句）。
 */
export const EXAMPLES: Record<string, string[]> = {
  en: ['serene', 'ephemeral', 'resilience', 'curious', 'nuance', 'vivid'],
  es: ['hola', 'escalera', 'hablar', 'corazón', 'mariposa', 'rápido'],
  it: ['ciao', 'mangiare', 'braccio', 'bello', 'andare', 'città'],
  fr: ['bonjour', 'manger', 'journal', 'beau', 'aller', 'heureux'],
  pt: ['olá', 'falar', 'livro', 'bonito', 'pão', 'saudade'],
  de: ['Haus', 'gehen', 'ankommen', 'gut', 'Frau', 'schön'],
  ja: ['猫', '桜', '食べる', '痛い', '勉強', '時間'],
  // 🔴 六个各带一类 vi 特有现场（逐个回库验过「点进去真有料」，
  //    那正是 `examplesGuard()` 的判据）：
  //    ăn    录音 2 条 ＋ 义项 44 ＋ `codepoint-v1` 表记（**W6 现场**）
  //    nhà   表记 6 条（含按码位推定的）＋ 关系 114 ＋ 量词 4
  //    con   词条 4 个 ＋ 义项 33 ＋ 例句 82 ＋ 录音 2（同形异源的典型）
  //    hóa   拼出来的音标 6 条（**W7 现场**）＋ 例句 13
  //    công nhân  中文释义＝汉字表记（W13；折叠已 2026-12-26 撤销，仍作样本词）
  //    mai   同形词（`Mai` 姓氏）＋ paronym 18 条（**「不打符号会撞上」现场**）
  //    thối  🔴🔴 **多行例句 6 条带中文译文**（阶段 6e 现场）——
  //          2026-10-03 加的，而加它的原因是一条**本来空过的**契约检查：
  //          「多行例句的译文行数与原文一致」挂在 `mai` 上，而**上面六个词
  //          一条多行例句都没有** ⇒ `bad.length === 0` 是白捡的，它永远绿。
  //          `[[permanently-red-gate-masks-real-reds]]` 的镜像：恒绿的检查信号量是零。
  //          ⇒ 样本词表不只是「好看的词」，它**决定哪些代码路径被走到**。
  vi: ['ăn', 'nhà', 'con', 'hóa', 'công nhân', 'mai', 'thối'],
  // 韩语六个，各带一类**本语种特有**的字段（照 ja 那行的口径挑，逐个回库验过）：
  //   사랑  跨三版背书的读音 sʰa̠ɾa̠ŋ、12 条例句、两个词条（第二个汉字表记 舍廊）
  //   읽다  **发音形谚文** `익따`（读作"익따"不读"읽다"）—— 拉丁七门全无这一层
  //   걷다  ㄷ불규칙 ＋ **169 个活用形**（全库最多的那一档），也是 K17 同形异义的样本
  //   아름답다 ㅂ불규칙形容词，活用表来自**规则生成**（`src='rule'`），页面要标出来
  //   한국  `entry.hanja` 韓國 ＋ RR 带隔音符 `han'guk`
  //   꽃    `counter → 송이`（配用量词，ko 特有的关系类）＋ 34 条 derived
  ko: ['사랑', '읽다', '걷다', '아름답다', '한국', '꽃'],
  // 俄语六个（2026-10-27 回库验过）。🔴 阶段 9 上线时**这一行漏了**，欢迎页空着两天，是用户在页面上看见的 ——
  //   `examplesGuard()` 早就会红，但它在 `contract-check.tsx`，ru 的闸只跑 `contract-check-ru.tsx`
  //   ⇒ 已在 ru 契约闸里补 C18（「闸存在」≠「这门语言的闸真跑它」）。
  //   привет   问候语（与各门首词同口径）、录音 2 条、例句 10
  //   вода     **重音移动** вода́／во́да ＋ 义项 25（5c 补的中文现场）＋ 录音 5
  //   замок    **同形异重音** за́мок（城堡）／замо́к（锁）分两组（9a 修的并组现场）
  //   читать   **体对**（未完成体 ↔ прочитать）＋ 变位 83 形
  //   хороший  形容词变格 109 形 ＋ 例句 40
  //   всё      **ё** —— 页面印「ё/е 写法不同的词」все（R30 现场）
  ru: ['привет', 'вода', 'замок', 'читать', 'хороший', 'всё'],
};

// --- English parsing helpers ---

function parseTranslation(raw: string | null): { pos: string; text: string }[] {
  if (!raw) return [];
  return raw.split(/\\n|\r?\n/).filter((l) => l.trim()).map((line) => {
    const match = line.match(/^([a-z]+\.)\s*(.+)$/);
    if (match) return { pos: match[1], text: match[2] };
    return { pos: '', text: line };
  });
}

function parseDefinition(raw: string | null): { pos: string; text: string }[] {
  if (!raw) return [];
  return raw.split(/\\n|\r?\n/).filter((l) => l.trim()).map((line) => {
    const match = line.match(/^([a-z]+\.)\s*(.+)$/);
    if (match) return { pos: match[1], text: match[2] };
    const match2 = line.match(/^([a-z])\s+(.+)$/);
    if (match2) return { pos: match2[1] + '.', text: match2[2] };
    return { pos: '', text: line };
  });
}

const EXCHANGE_SKIP_KEYS = new Set(['1']);

function parseExchange(raw: string | null): { label: string; words: string[] }[] {
  if (!raw) return [];
  return raw.split('/').filter(Boolean)
    .filter((part) => !EXCHANGE_SKIP_KEYS.has(part.split(':')[0]))
    .map((part) => {
      const [key, ...rest] = part.split(':');
      const words = rest.join(':').split(',').filter(Boolean);
      return { label: EXCHANGE_LABELS[key] || key, words };
    })
    .filter((item) => item.words.length > 0);
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  const TAG_NAMES: Record<string, string> = {
    zk: '中考', gk: '高考', ky: '考研', cet4: '四级', cet6: '六级',
    ielts: '雅思', toefl: '托福', gre: 'GRE',
  };
  return raw.split(/\s+/).filter(Boolean).map((t) => TAG_NAMES[t] || t);
}

// --- Spanish display helpers ---

// 词性短码 → 中文（支持 "n/v" 这种聚合，逐段映射后再拼）。
//
// 🔴 **2026-09-16 加 `lang` 参数。** 在此之前全站共用一张 `POS_LABELS`，
//    对拉丁六门够用（词性体系彼此接近），**日语一接上就不够了**：
//      · `kanji`/`kana`/`romaji` 三个词类六门全无，查不到 ⇒ 直接印英文码
//      · `part` 在全局表是「小品词」（意语的 sì/no），而日语的 `particle` 是
//        **助词**（は/が/を/に）—— **同一个码，两门语言不是一个东西**。
//        改全局表会把意语一起改坏 ⇒ 必须是**按语种的覆盖层**，不是往全局表加。
// ⚠️ `lang` 省略时行为与从前**完全一致**（只查全局表），所以六门的调用点不用动。
// 🔴 `over?.[p] || …` 用的是 `||` 不是 `??`，**这是有意的**：ko 把 `unknown`
//    覆盖成 `''`（57% 的词条源头没给词性，印「未标注」徽标只剩噪声），
//    而 `''` 要继续往下落到全局表的「未标注」会毁掉那个决定。
//    ⇒ 下面对 ko 单独处理：本层给出 `''` 就是**有意不印**，直接返回空。
function posLabel(raw: string | null, lang?: string): string {
  if (!raw) return '';
  const over = lang === 'ja' ? JA_POS_LABELS : lang === 'ko' ? KO_POS_LABELS : null;
  return raw.split('/').map((p) => {
    const o = over?.[p];
    if (o !== undefined) return o;      // '' ＝ 有意不印，不再往下落
    return POS_LABELS[p] || p;
  }).join('/');
}

// 真人录音。音频托管在 Wikimedia Commons，我们只存 URL、在线播，**不下载字节**。
// 🔴 dump 里的 URL 实测约 **10% 已失效**（404/302），所以播放失败必须有兜底：
//    自动降到浏览器 TTS，并把这条标灰，不能让用户点了没反应。
//
// 🔴🔴 **2026-09-13：`SHOW_HUMAN_AUDIO` 开关已删除，六门语言一律展示真人录音。**
//    用户问「是不是只有 es 的真人发音没展示出来」——**是**。en/fr/it/pt/de 五门都在
//    音标下面无条件渲染 `HumanAudioRow`，只有 es 被这个开关挡着（2026-08-11 定的），
//    而 es 库里躺着 11,203 条录音 / 9,709 个词形，一条都没人看见。⇒ 用户定：统一都挂上。
//
//    ⚠️ **当初关掉它的三条理由，没有一条在说「真人录音不该展示」**，三条都在说
//       「**落盘**不划算」：①合成音已铺了 20 倍词形（196,122 vs 9,709）；
//       ②字节落盘要 276 MB / 6–9 小时，且 `upload.wikimedia.org` 是面向读者的媒体 CDN、
//       **有意限流**（8 并发只涨到 0.6 条/秒，换来 220 次重试 + 25 条 429，没有整包可下）。
//       前两条针对的是**下载**，而这个组件从头到尾走远程 URL、一个字节都不落；
//       ③「死链降级是静默的」已经由组件自己修掉了（标灰 + title 写明「已改用合成音」）。
//       ⇒ 拿一个「要不要落盘」的结论去挡「要不要展示」，就是
//       `[[criteria-narrower-than-you-think]]` 的反面：**判据比它要描述的东西宽**。
//    ⚠️ 那笔「Piper 喂的是词形拼写不是核过的 IPA」的挂账**还挂着**，但它是**合成音**
//       那一排的账（`gen_tts.py` 的 `speech_text(word)`，违反 2026-08-01 的 TTS 硬条件①），
//       与真人录音这一排无关 —— 真人录音恰恰是它念错时的对照物。

/**
 * 🔴🔴 **2026-11-26：真人录音默认不展示（`HUMAN_AUDIO_ENABLED = false`）。**
 *
 * 九门的真人录音全是 `upload.wikimedia.org`（Wikimedia Commons 的媒体 CDN）直链，
 * 前端 `new Audio(url)` 直接拉。**这个域名在中国大陆整体不可达** —— 不是慢，是断。
 * 国内读者的实际体验是：点一下 → 等十几秒 → `onerror` → 降级浏览器 TTS →
 * 按钮标灰并提示「该录音链接已失效」。**一个 100% 打不开的按钮比没有按钮更坏**
 * （`[[dict-framework-doc]]`：错比缺更伤权威）。
 *
 * ⚠️ 藏的是**这一行真人录音**，不是发音功能：
 *   · 音标旁的 🔊 走浏览器 TTS，照旧；
 *   · es 的本地合成音（`/api/audio/es/`，2.2 GB 在我们自己机器上）照旧。
 * ⚠️ 不是删代码：将来后端若能代理+落盘（拉一次存本地、前端走自家域名），
 *   把这里改成 `true` 即可 —— 七道契约闸 import 的是这个常量，会跟着翻面，
 *   不需要回去改渲染逻辑；改闸时也不会漏掉一门。
 * ⚠️ 闸不许在开关关着时「跳过音频断言」：跳过就是永远绿的假闸
 *   （`[[permanently-red-gate-masks-real-reds]]`）。关着时要断言「不得出现 audio-chip」。
 */
export const HUMAN_AUDIO_ENABLED = false;

// 真人录音行。**语种无关**：只认「能播的一条录音」这个结构，地区文案由调用方给函数。
// 🔴 2026-08-18 从"只吃 SpanishAudio"改成结构化类型 —— 意语要用同一个组件，
//    而两边只差一个地区映射（es 是 `Bolivia` 这类标准码，it 是法语版写的 `Monopoli (Italie)`）。
//    照抄一份 it 版会让「播放/死链兜底/正在播」三段逻辑各有两个副本
//    （`refactor-mindset-code-quality`：塞第二份同类东西前先看已有那份能不能复用）。
type PlayableAudio = {
  file: string;
  url: string | null;
  speaker?: string | null;
  region?: string | null;
  regionSrc?: string | null;
  ipa?: string | null;
};

// ⭐ **限量规则只有这一份**，契约闸 `import` 它来算期望值。
//    两边各写一版 ⇒ 闸迟早与实现漂开，那正是 `[[fix-regression-and-gate]]` 的第三种机制。
/**
 * 词形 → URL 片段（`#` 后面那一段）。**八门共用，只有这一份。**
 *
 * 🔴 起因：用户 2026-09-25 复制页面上的关系词，粘出来是
 *    `#%EA%B1%B8%EC%9D%8C` 而不是 `걸음` ——
 *    **「复制内容的时候，不是复制内容本身，反而复制了其跳转链接」**。
 *    根子是全站 30 多处都写着 `encodeURIComponent(word)`：它把**所有非 ASCII**
 *    百分号编码，于是谚文/假名/汉字的深链一律变成一串不可读的 `%XX`。
 *
 * ⭐ RFC 3986 之后的 URL（IRI）**允许片段里直接放 UTF-8**，浏览器认。
 *   ⇒ 非 ASCII 原样保留，只编码**必须编码的 ASCII**。
 *
 * 🔴 实现方式是**先 `encodeURIComponent` 再只把非 ASCII 还原** —— 不是自己写一张
 *   「哪些要编码」的表。理由：`encodeURIComponent` 的编码集是对的，而我手写的表
 *   永远会缺一个（本项目手抄字符范围已经翻过车）。这样写，**原来的所有保证一条没丢**：
 *   ⚠️ 尤其是 `/` 仍然被编成 `%2F` —— 搭配页的前缀 `c/` 靠「裸斜杠只可能是
 *     我们自己写的分隔符」来区分（见 `applyHash` 上面那段注释）。还原非 ASCII
 *     不会碰到它，因为 `/` 是 ASCII。
 * ⚠️ 逐**字符**判断，不逐段：`%20%EA%B1%B8` 这种混合串里，空格要留着编码、
 *   谚文要还原，整段一起判会把空格也放出来。
 *
 * ⭐ 读取侧 `applyHash` 用的是 `decodeURIComponent`，它对原样的谚文是**空操作**
 *   ⇒ 新旧两种片段都认，老书签不会坏。
 */
export function hashFor(word: string): string {
  return encodeURIComponent(word).replace(/(?:%[0-9A-Fa-f]{2})+/g, (m) => {
    let out = '';
    for (const ch of decodeURIComponent(m)) {
      out += (ch.codePointAt(0) ?? 0) < 128 ? encodeURIComponent(ch) : ch;
    }
    return out;
  });
}

export function capAudios<T extends { url: string | null; region?: string | null }>(
  audios: T[],
): T[] {
  const PER_REGION = 2;
  const TOTAL = 6;
  const seen = new Map<string, number>();
  return audios.filter((a) => {
    if (!a.url) return false;
    const k = a.region ?? '?';
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n <= PER_REGION;
  }).slice(0, TOTAL);
}

// ══ 搭配 / 固定短语 —— 五门共用同一个组件 ════════════════════════════════════
//
// 🔴 **共用不是为了少写代码，是为了「样式统一」这条不会再走样。**
//    用户 2026-09-11：「内容安排可以不一样，但是字体样式应该要统一」。
//    原来五个视图各抄一份一模一样的 JSX，任何一门改一点就分叉 ——
//    de 那 16 个孤儿类名就是这么长出来的（`[[dict-labels-package]]` 同源教训）。
//
// ══ 出处：**存在数据里，不印在页面上** —— 这是一次有理由的反悔，记在这里 ══
//
// 2026-09-12 上午：用户问「habitante quiteño 为什么直接查却没有结果」，查出五门的
// 搭配层**整层是豆包凭记忆写的**、没有任何外部出处。用户当时定「既然已经有了，
// 标记为参考」，于是这里渲染了「机器生成」「词典收录」两种小标。
//
// 2026-09-12 下午：用户看了实际效果后推翻：
//     「机器生成，这些标识还是不要了，用户看了只会产生不信任。
//       要么整个搭配不展示，要么就糊弄一下用户，而且也没说一定就是错的」
//
// 🔴 **他这句「也没说一定就是错的」用的正是我自己纠正过的口径**：
//    我先前报的 74.2% 是「在我们自己语料里查不到佐证」，**不是错误率**
//    —— 例句语料本来就小，`uñas postizas 假指甲` 查不到但完全正常。
//    真实错误率至今没量过。**拿一个没量过的数给每一条挂警示牌，是把不确定
//    转嫁给读者**，而世上没有哪本词典给每个词条标注来源。
//
// ⇒ 决定：**留着搭配、去掉标识。**（另一个选项"整段不展示"代价太大：
//   85% 是正常词组合，为一个没量过的错误率砍掉 9.9 万条可用内容不划算。）
// ⚠️ **数据一个字节不动**：`collocation.src` 那 98,968 行照常写、照常查
//   （`scripts/mark_phrase_src.py`），要重新标是改这一个组件的事。
//   `[[record-the-negative-decision]]`：「决定不做」也是结论，不落账下次分不清
//   是"没想到"还是"想过了不做"。
// 🔴 契约闸里那几条「必须出现来源标记」的断言已**反向**改成「不许出现」
//   —— `[[fix-regression-and-gate]]`：判据过期就改判据，留着恒红或删掉都是错的。
// 🔴🔴 **2026-09-14：短语从死文字变成可点的入口。**
//    用户：「搭配我希望也有详情页，请按照现有格式配置」。
//    ⚠️ `onPhrase` 是**可选**的：契约闸会单独渲染这些视图，不给这个回调；
//       没给就退回原来的纯文字，而不是渲染一个点了会炸的按钮。
//    ⚠️ 用 `<a href>` 而不是 `<button>`：与关系词/异体/变形形那些跳转保持同一种可点物，
//       读者能中键新开、能看见地址。`.rel-link` 那条 CSS 是给 `<a>` 写的，
//       套到 `<button>` 上会露出浏览器默认按钮外壳（2026-09-10 en 栽过，5 处）。
/** 2026-12-09：搭配 → 义项的跳转，en/es/it/fr 共用一份。 */
function useSenseJump(
  groups: { senses: { id: number | null }[] }[],
  setOpen: (updater: (prev: Record<number, boolean>) => Record<number, boolean>) => void,
) {
  const flashHandlerRef = useRef<(() => void) | null>(null);
  const clearFlash = () => {
    document.querySelectorAll('.sense-flash').forEach((x) => x.classList.remove('sense-flash'));
  };
  return (id: number) => {
    const scroll = () => {
      const el = document.getElementById(`sense-${id}`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (flashHandlerRef.current) {
        document.removeEventListener('click', flashHandlerRef.current);
        flashHandlerRef.current = null;
      }
      clearFlash();
      el.classList.add('sense-flash');
      const handler = () => {
        clearFlash();
        document.removeEventListener('click', handler);
        flashHandlerRef.current = null;
      };
      flashHandlerRef.current = handler;
      window.setTimeout(() => document.addEventListener('click', handler), 0);
    };
    if (document.getElementById(`sense-${id}`)) { scroll(); return; }
    // 目标义项可能在默认折叠的组里：先展开它所在的词性组，等渲染完再滚。
    const gi = groups.findIndex((g) => g.senses.some((s) => s.id === id));
    if (gi < 0) return;
    setOpen((prev) => ({ ...prev, [gi]: true }));
    window.setTimeout(scroll, 0);
  };
}

type PhraseItemView = {
  text: string; zh: string | null; src: string | null;
  srcText?: string | null; senseId?: number | null; kind?: string;
};

/**
 * 一条多词表达的渲染（2026-12-11 用户定）：
 *   · 文字 → 详情页（有 `src` 时）
 *   · 行尾「↗」→ 本页对应义项（有 `senseId` 时）
 * 两个落点分开，点击语义不歧义；`PhraseSection` 与 `DePhraseSection` 共用这一份。
 */
function PhraseRow({ c, onPhrase, onJumpSense, withSrcText, lang }: {
  c: PhraseItemView;
  onPhrase?: (text: string) => void;
  onJumpSense?: (id: number) => void;
  withSrcText: boolean;
  lang: string;
}) {
  return (
    <li className="phrase-item">
      {c.src != null && onPhrase
        ? (
          <a
            className="phrase-text phrase-link"
            href={`#c/${hashFor(c.text)}`}
            onClick={(ev) => { ev.preventDefault(); onPhrase(c.text); }}
          >{c.text}</a>
        )
        : c.senseId != null && onJumpSense
          ? (
            <button className="phrase-text phrase-jumpable" type="button"
                    title="跳到对应义项"
                    onClick={() => onJumpSense(c.senseId as number)}>{c.text}</button>
          )
          : <span className="phrase-text">{c.text}</span>}
      {c.zh && <span className="phrase-zh">{c.zh}</span>}
      {/* 2026-12-11：文字已经去详情页的，行尾补一个「↗」回本页义项。
          `src == null` 的行文字本身就是跳义项，不再重复给箭头。 */}
      {c.senseId != null && onJumpSense && c.src != null && (
        <button className="phrase-sense-jump" type="button"
                title="跳到对应义项"
                onClick={() => onJumpSense(c.senseId as number)}>↑</button>
      )}
      {withSrcText && c.srcText && (
        <div className="sense-src" lang={lang}>
          <span className="sense-src-lang">{lang.toUpperCase()}</span>{c.srcText}
        </div>
      )}
    </li>
  );
}

/** 用户 2026-12-14 定：每组默认 5 条，展开规则照例句
 *  （「再显示 N 条（剩 M）」+「收起」，`expandAll()` 下全量给闸）。 */
const PHRASE_PREVIEW = 5;
const PHRASE_STEP = 10;

function PhraseGroup({ label, rows, lang, onPhrase, onJumpSense }: {
  label: string; rows: PhraseItemView[]; lang: string;
  onPhrase?: (text: string) => void;
  onJumpSense?: (id: number) => void;
}) {
  const { limit, rest, more, less } = usePaged(rows.length, PHRASE_PREVIEW, PHRASE_STEP);
  return (
    <div className="phrase-group">
      <div className="phrase-group-label">{label}</div>
      <ul className="phrase-list phrase-flow">
        {rows.slice(0, limit).map((c, i) => (
          <PhraseRow key={`${c.text}-${i}`} c={c} onPhrase={onPhrase}
            onJumpSense={onJumpSense} withSrcText lang={lang} />
        ))}
        {(rest > 0 || (!expandAll() && limit > PHRASE_PREVIEW)) && (
          <li className="sense-more-row">
            {rest > 0 && (
              <button className="rel-more" type="button" onClick={more}>
                再显示 {Math.min(PHRASE_STEP, rest)} 条（剩 {rest}）
              </button>
            )}
            {!expandAll() && limit > PHRASE_PREVIEW && (
              <button className="rel-more" type="button" onClick={less}>收起</button>
            )}
          </li>
        )}
      </ul>
    </div>
  );
}

/** 板块标题 +（有义项跳转时）符号图例。用户 2026-12-14 定：第三列回到符号，
 *  并在标题旁说明「↑ 跳到对应义项」。 */
function PhraseHead({ showLegend }: { showLegend: boolean }) {
  return (
    <div className="phrase-head">
      <h3>{PHRASE_SECTION_TITLE}</h3>
      {showLegend && (
        <span className="phrase-legend">
          <span className="phrase-legend-glyph">↑</span> 跳到对应义项
        </span>
      )}
    </div>
  );
}

function PhraseSection({ items, lang, onPhrase, onJumpSense, className = '' }: {
  items: PhraseItemView[];
  lang: string;
  onPhrase?: (text: string) => void;
  /** 2026-12-01：搭配挂在具体义项上时，给一个「↗」跳回那条义项。
   *  2026-12-10：en/es/it/fr/pt 都接了。 */
  onJumpSense?: (id: number) => void;
  /** 2026-12-02：en 的「仅释义」模式要整块藏起来，挂在 section 上才好选。 */
  className?: string;
}) {
  if (items.length === 0) return null;
  const row = (c: PhraseItemView, i: number) => (
    <PhraseRow key={`${c.text}-${i}`} c={c} onPhrase={onPhrase}
      onJumpSense={onJumpSense} withSrcText lang={lang} />
  );
  // 2026-12-11（P2-pt）：`kind` 在场就按「固定表达 / 谚语 / 搭配」分组 ——
  //   与 de 的多词表达板块同一套分组和顺序（用户定：习语/固定表达比搭配重要）。
  if (items.some((x) => x.kind)) {
    return (
      <section className={`entry-section phrase-groups${className ? ` ${className}` : ''}`}>
        <PhraseHead showLegend={!!onJumpSense && items.some((x) => x.senseId != null && x.src != null)} />
        {PHRASE_GROUPS.map(([label, kinds]) => {
          const rows = items.filter((x) => x.kind && kinds.includes(x.kind));
          if (rows.length === 0) return null;
          return (
            <PhraseGroup key={label} label={label} rows={rows} lang={lang}
              onPhrase={onPhrase} onJumpSense={onJumpSense} />
          );
        })}
      </section>
    );
  }
  return (
    <section className={`entry-section${className ? ` ${className}` : ''}`}>
      {/* ⚠️ 标题后面原来跟着一个条数（`.section-count`）。用户 2026-09-12：
          「搭配 / 固定短语1，后面的数字去掉不显示」——「1」对读者没有信息量，
          下面一行就是那一条，数它做什么。⇒ 去掉。
          ⚠️ de 的「词形变化」「构词」两处仍然带条数：那两块**会被截断**
          （`LIMIT 200`／`LIMIT 60`），数字回答的是「还有多少没显示」，不是噪声。
          用户点的是搭配这一处，**不擅自推广到那两处**。 */}
      {/* 2026-12-01（用户定）：标题只写「搭配」，不再带「/ 固定短语」。 */}
      <h3>搭配</h3>
      {/* 2026-12-01（用户定）：**en 的搭配走文本流** —— 中文紧跟英文，放不下自然折行。
          2026-12-03（用户定）：es 跟上，文字样式与 en 一致。
          2026-12-04（用户定）：it 也走文本流；其余门保持整块换行。 */}
      {/* 2026-12-08（fr 美化，照 it G38）：中文紧跟原文、自然折行。 */}
      <ul className={`phrase-list${['en', 'es', 'it', 'fr', 'pt'].includes(lang) ? ' phrase-flow' : ''}`}>
        {items.map(row)}
      </ul>
    </section>
  );
}

// ══ 搭配详情页 —— 五门共用同一个组件（en 没有搭配数据）════════════════════
//
// 用户 2026-09-14：「搭配我希望也有详情页，请按照现有格式配置」。
// 在此之前搭配是词条页上一行死文字：2026-09-12 补了反查**搜得到**，
// 但搜索结果那一行点下去跳的是**所属词条**，短语自己没有落点。
//
// ⚠️ **能放的只有这些，没有更多了** —— 这一层是模型写的，没有音标、没有义项、
//    没有例句、没有词源。硬造一个"像词条页"的壳去填空位，就是拿排版冒充内容
//    （`[[dict-framework-doc]]`：错比缺更伤权威）。⇒ 四块，缺的不占位。
// ⚠️ 类名**全部复用现有的**（`entry-detail` / `entry-section` / `sense-zh` /
//    `sense-src` / `rel-row` / `rel-item` / `rel-link`）——
//    用户 2026-09-11：「内容安排可以不一样，但是字体样式应该要统一」；
//    另起一套类名就是 de 那 16 个孤儿类名的长法。
// ⚠️ **短语本身就是词头时根本走不到这里**：`App` 拿到 `headword` 直接改跳真词条页
//    （用户 2026-09-14 定）。真词条有音标/义项/例句/关系，这一页在那种情况下没有价值。
export function PhraseView({ detail, onWord }: {
  detail: PhraseDetail; onWord: (w: string) => void;
}) {
  const link = (w: string) => (
    <a
      className="rel-link"
      href={`#${hashFor(w)}`}
      onClick={(ev) => { ev.preventDefault(); onWord(w); }}
    >{w}</a>
  );
  return (
    <article className="entry-detail">
      <header className="entry-header">
        <h2 className="entry-word" lang={detail.lang}>{detail.text}</h2>
      </header>

      {/* 释义。中文五门 100% 有；原文释义只有 it 那 303 条有，缺就不占位。 */}
      {(detail.zh || detail.srcText) && (
        <section className="entry-section">
          <h3>释义</h3>
          {detail.zh && <div className="sense-zh">{detail.zh}</div>}
          {detail.srcText && (
            <div className="sense-src" lang={detail.lang}>
              <span className="sense-src-lang">{detail.lang.toUpperCase()}</span>
              {detail.srcText}
            </div>
          )}
        </section>
      )}

      {/* 🔴 `owners` 是数组不是单值：同一条短语可能挂在多个词条下（五门共 1,506 条）。
          取第一条会让读者以为这个短语只跟一个词有关。 */}
      {detail.owners.length > 0 && (
        <section className="entry-section">
          <h3>出现在这些词条的搭配中</h3>
          <div className="rel-row">
            {detail.owners.map((w) => (
              <span className="rel-item" key={w}>{link(w)}</span>
            ))}
          </div>
        </section>
      )}

      {/* 组成词。⚠️ 只有一个词的短语不渲染这一块 —— 那时它就是词头本身重印一遍
          （de 有 `preisverhandelbar` 这种单词条目）。 */}
      {detail.parts.length > 1 && (
        <section className="entry-section">
          <h3>组成词</h3>
          <div className="rel-row">
            {detail.parts.map((p) => (
              <span className="rel-item" key={p.word}>
                {p.clickable ? link(p.word) : <span className="rel-plain">{p.word}</span>}
              </span>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

/**
 * 真人音频的播放状态与行为 —— **十个视图共用这一份**。
 *
 * 🔴 2026-11-24：原来这段逻辑只活在 `HumanAudioRow` 里，而 ru/vi 两门用的是
 *    浏览器原生 `<audio controls>`。八门早就是小胶囊按钮，这两门是漏抄。
 *    抽成 hook 之后，vi 的「方言行内联播放器」也能复用同一套行为
 *    —— 死链回退 TTS、播放态、失效标记都只有一份实现。
 *    这正是 PITFALLS 51「统一样式的修法是挂别名，不是各写一份」的同一形状。
 */
function useAudioPlayback(fallback: () => void) {
  const [playing, setPlaying] = useState<string | null>(null);
  const [dead, setDead] = useState<Record<string, true>>({});
  const play = (a: PlayableAudio) => {
    if (!a.url || dead[a.file]) return;
    const el = new Audio(a.url);
    setPlaying(a.file);
    const giveUp = () => {
      setPlaying(null);
      setDead((d) => ({ ...d, [a.file]: true }));
      fallback();                       // 死链 → 立刻用 TTS 补上，别静默失败
    };
    el.onended = () => setPlaying(null);
    el.onerror = giveUp;
    el.play().catch(giveUp);
  };
  return { playing, dead, play };
}

/**
 * 例句总开关（2026-11-26，用户定 A 方案）。**十门共用这一份。**
 *
 * 场景：有些读者只想快速扫一遍所有释义，不想看例句 —— 义项多的词（`bank` 二十几个义项）
 * 即使每义项只默认 2 条，例句仍占掉大半版面。
 *
 * 做法是**视觉开关**，不是渲染层不渲染：给 `<body>` 加 `hide-examples`，
 * CSS 隐藏所有例句容器与例句的「再显示」按钮；状态存 `localStorage`，跨词条保持。
 * ⚠️ 为什么选 A 不选「不渲染」：诉求是「不想看」不是「不要这些数据」；十门例句渲染点
 *    各有形态，CSS 一处可回退，且不影响契约闸（闸渲染完整 DOM，例句仍在）。
 * ⚠️ 代价：例句仍在 DOM 里，**复制整页文字时仍会带上**。这已知，用户接受。
 * ⚠️ 开关必须在 `<article>` 里、释义区顶部 —— 挂在每屏只有一个实例，
 *    所以直接改 `document.body` 的类即可，不需要 context。
 */
function ExamplesToggle({ disabled = false }: { disabled?: boolean } = {}) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem('dict-hide-examples') === '1'; } catch { return false; }
  });
  useEffect(() => {
    document.body.classList.toggle('hide-examples', hidden);
    try { localStorage.setItem('dict-hide-examples', hidden ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => document.body.classList.remove('hide-examples');
  }, [hidden]);
  return (
    <button className="examples-toggle" type="button" aria-pressed={hidden}
            disabled={disabled}
            title={disabled ? '「仅显示释义」模式下不显示例句' : undefined}
            onClick={() => setHidden((v) => !v)}>
      {hidden ? '显示例句' : '隐藏例句'}
    </button>
  );
}

/**
 * 长义项解释的「默认 3 行 + 展开全文」（2026-12-02，用户定，en/es 共用）。
 *
 * 成因：义项下的中文副行（`sense-detail`）与源语言定义（`sense-src` 的 EN/ES）
 * 是百科式长句。实测 es 的西语定义 >100 字符 **31,266 条**（最长 1,603），
 * en 的英文定义 >100 字符 **146,967 条**（最长 1,030）—— 页面上会铺 4–8 行。
 *
 * 判据不是字符数：同样字符数在中文/西文里行数不同。组件挂载后测
 * `scrollHeight > clientHeight`，真的超过 3 行才给按钮；短文本 `line-clamp`
 * 本来就不改变外观，所以**初始一律 clamp**，不会出现布局跳动。
 * 🔴 DOM 里保留全文（视觉隐藏）—— 复制整页仍拿到完整文字，契约闸也读得到。
 */
function ClampText({ className, lang, toggleClass = '', children }: {
  className: string; lang?: string; toggleClass?: string; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;                    // 展开时不重测，否则按钮会自己消失
    const check = () => setLong(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, children]);
  return (
    <>
      <div ref={ref} className={`${className}${expanded ? '' : ' is-clamped'}`} lang={lang}>
        {children}
      </div>
      {long && (
        <button className={`rel-more clamp-toggle${toggleClass ? ` ${toggleClass}` : ''}`}
                type="button" onClick={() => setExpanded((v) => !v)}>
          {expanded ? '收起' : '全文'}
        </button>
      )}
    </>
  );
}

/** 一个真人录音按钮。`data-audio-file` 给契约闸认「这一条录音有没有被渲染」。 */
function AudioChipButton({ a, label, word, playing, dead, onPlay }: {
  a: PlayableAudio; label: string | null; word?: string; playing: string | null;
  dead: Record<string, true>; onPlay: (a: PlayableAudio) => void;
}) {
  const hint = [
    a.speaker ? `录音人 ${a.speaker}` : null,
    a.regionSrc === 'speaker' ? '地区按录音人推定' :
      a.regionSrc === 'tag' ? '地区为原始标注' :
      a.regionSrc === 'filename' ? '地区取自文件名' : null,
    a.ipa ? `对应读音 ${a.ipa}` : null,
    dead[a.file] ? '⚠️ 该录音链接已失效，已改用合成音' : null,
  ].filter(Boolean).join(' · ');
  return (
    <button
      className={'audio-chip' + (playing === a.file ? ' playing' : '') + (dead[a.file] ? ' dead' : '')}
      data-audio-file={a.file}
      onClick={() => onPlay(a)}
      title={hint || word}
      type="button"
    >
      <SpeakerIcon />
      {label ? <span className="audio-region">{label}</span> : null}
      {/* 🔴 2026-09-10：原来是一个光秃秃的 `~`，用户问「真人发音有个 ~ 是什么意思？」——
          **只有 title 提示的符号，等于没说**（en 有 32,049/102,751 = 31.2% 是这样）。
          它说的是：这条录音的**地区是从录音人名字推出来的，不是源头标的**，
          所以可能不准。⇒ 换成自解释的「推定」，与项目其余标签一致（中文短码、不用符号）。
          `[[it-display-layer-stage8]]`：**兜底越体面缺陷越难发现**，
          这里是它的近亲 —— **标记越含蓄，读者越不知道自己在看什么**。 */}
      {a.regionSrc === 'speaker'
        && <span className="audio-inferred" title="地区按录音人推定，非源头标注">推定</span>}
    </button>
  );
}

function HumanAudioRow({ audios, word, fallback, regionLabel, label = '真人发音' }: {
  audios: PlayableAudio[]; word: string; fallback: () => void;
  regionLabel: (raw: string) => string; label?: string | null;
}) {
  // 🔴 **2026-08-31：每个地区最多留 2 条，总数封顶 6。**
  //    起因是 fr 接上录音后 `chien` 排出**八个按钮、全写着「法国」**，只是录音人不同 ——
  //    读者要的是「不同口音」，不是同一口音的八个人。
  //    ⚠️ 规则放在**这个共用组件**里，不放进各语种的 SQL —— 四门语言同一条规则才叫统一，
  //    而且 pt 的 `a`（四个「巴西」）也是同一个毛病，一起治。
  //    ⚠️ 留 2 条不留 1 条：第一条是死链时还有个**真人**备份（组件的兜底是 TTS，差一档）。
  //    各语种的服务层已按「本土音优先 / 地区来源可信优先」排过序，这里取前面的即可。
  const { playing, dead, play } = useAudioPlayback(fallback);   // hook 不能放在早退之后
  if (!HUMAN_AUDIO_ENABLED) return null;                        // 见常量上的长注释
  const usable = capAudios(audios);
  if (usable.length === 0) return null;

  // 🔴🔴 **2026-09-26（K23）标签逻辑整段搬进 `dict-labels/audio.ts`。**
  //    这里原来是三行内联：base = 地区 ?? 录音人 ?? 未标注；重复时带上录音人。
  //    它在 ko `한국` 上失效 —— **地区和录音人都是空的，没东西可带** ⇒ 又是两个「未标注」。
  //    全量实测这不是 ko 一门的事：**八门全中，3,563 个词**（见 audio.ts 文件头）。
  //    ⇒ 换成一条**不变式**：同一个词的所有标签两两不同（`contract-check-audio.tsx` 盯着）。
  const labels = audioChipLabels(usable, regionLabel);

  return (
    <div className="audio-row">
      {label ? <span className="audio-row-label">{label}</span> : null}
      {usable.map((a, i) => (
        <AudioChipButton key={a.file} a={a} label={labels[i]} word={word}
          playing={playing} dead={dead} onPlay={play} />
      ))}
    </div>
  );
}

// 关系组：同一 kind 的目标词并成一行，可点的给锚点链接。
function RelationRow({ rels, onWord, allowAll = false }: {
  rels: SpanishRelation[]; onWord: (w: string) => void;
  /** 2026-12-02（照 en）：词条级长列表给一个「全部 N」的逃生口；
   *  义项级不传，保持「⋯ 每次 +16」。 */
  allowAll?: boolean;
}) {
  // 2026-11-17：长关系组默认 20 个，其余可展开。hook 必须在早退之前。
  // 2026-11-23：每次 +100，不再一次全展开。
  const [shownCounts, setShownCounts] = useState<Record<string, number>>({});
  if (rels.length === 0) return null;
  const byKind = new Map<string, SpanishRelation[]>();
  for (const r of rels) {
    const a = byKind.get(r.kind);
    if (a) a.push(r); else byKind.set(r.kind, [r]);
  }
  return (
    <div className="rel-groups">
      {/* 2026-12-02（照 en）：关系组固定顺序 —— 近义/反义在前，不再按源头出现顺序。 */}
      {[...byKind].sort((a, b) => esRelationRank(a[0]) - esRelationRank(b[0])).map(([kind, list]) => {
        const limit = expandAll() ? list.length : Math.max(REL_PREVIEW, shownCounts[kind] ?? 0);
        const shown = list.slice(0, limit);
        const rest = list.length - limit;
        return (
          <div className="rel-group es-rel-row" key={kind}>
            <span className="rel-kind">{ES_RELATION_LABELS[kind] ?? REL_LABELS[kind] ?? kind}</span>
            {/* 2026-12-02（照 en）：目标词单独一列 —— 换行后对齐第一个词，
                分隔点跟在词后（行末），不再出现在行首。见 `styles.css` `.es-rel-row`。 */}
            <span className="es-rel-targets">
              {shown.map((r, i) => (
                <span key={i} className="rel-item">
                  {r.linkable
                    ? <a className="rel-link" href={`#${hashFor(r.target)}`}
                         onClick={(ev) => { ev.preventDefault(); onWord(r.target); }}>{r.target}</a>
                    : <span className="rel-plain">{r.target}</span>}
                  {(() => {
                    // 2026-12-02：es 有 153 个关系标签值、60 个原先没有中文，页面印出
                    // `acuario ~relational` 这种英文原串。改用 es 的三层查表（common →
                    // 地区 → es 专属），未映射值由契约闸按全值域兜住。
                    const zh = r.tags.map(esRelTagLabel).filter(Boolean);
                    return zh.length > 0 && <span className="rel-tag">{zh.join('·')}</span>;
                  })()}
                </span>
              ))}
              {rest > 0 && (
                <>
                  <button className="rel-more rel-more-sym" type="button" title={`展开（还有 ${rest} 个）`}
                          onClick={() => setShownCounts((v) => ({
                            ...v, [kind]: Math.min((v[kind] ?? REL_PREVIEW) + REL_STEP, list.length),
                          }))}>
                    ⋯
                  </button>
                  {/* 2026-12-02（照 en）：剩余超过两次点击的量才给「全部」——
                      少的时候「⋯」就够了。只给词条级（`allowAll`）。 */}
                  {allowAll && rest > REL_STEP * 2 && (
                    <button className="rel-more rel-all" type="button" title={`一次显示剩余 ${rest} 个`}
                            onClick={() => setShownCounts((v) => ({ ...v, [kind]: list.length }))}>
                      全部 {rest}
                    </button>
                  )}
                </>
              )}
              {!expandAll() && limit > REL_PREVIEW && (
                <button className="rel-more rel-more-sym" type="button" title="收起"
                        onClick={() => setShownCounts((v) => ({ ...v, [kind]: 0 }))}>⌃</button>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// 统一义项按相邻相同词性分组。**相邻聚合而非按 pos 归类** ——
// 义项顺序本身有意义（`rank`），按 pos 重排会打乱它。
// 🔴 2026-09-12：分组键加上**词源** —— 用户看 en 的 `gore` 问「为什么有两轮名词/动词」，
//    那是三个同形异源的词，而只按词性合组会把两个不同源的同词性块并成一个。
//    详见 `groupEnSenses` 的长注释与 `etymOrder()`（键是不透明的，序号由展示层重排）。
function groupUnifiedByPos(
  senses: SpanishUnifiedSense[],
): { pos: string | null; etym: string | null; senses: SpanishUnifiedSense[] }[] {
  const out: { pos: string | null; etym: string | null;
    senses: SpanishUnifiedSense[] }[] = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = out[out.length - 1];
    // 组的 `etym` 取**第一个已知的**：未知的义项并进来时不该把它抹成 null。
    if (last && last.pos === s.pos && sameEtymGroup(last.etym, etym)) {
      last.senses.push(s);
      if (last.etym === null) last.etym = etym;
      continue;
    }
    out.push({ pos: s.pos, etym, senses: [s] });
  }
  return out;
}

// 语音列表是异步加载的，首帧 getVoices() 常为空 → 缓存 + onvoiceschanged 兜底。
let voiceCache: SpeechSynthesisVoice[] = [];
function refreshVoices() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  const v = window.speechSynthesis.getVoices();
  if (v.length) voiceCache = v;
}
// 🔴 **这个监听器必须在模块被热替换时摘掉。** 2026-09-25 查「页面闪动」时发现：
//    它挂在**模块顶层**，而 Vite 每次热更新都会重新求值整个模块 ⇒ 每改一次
//    `App.tsx` 就多挂一个 `voiceschanged` 监听。开发服务器连着跑几天、改几十次之后，
//    浏览器里躺着几十份同一个回调。**生产环境模块只求值一次，所以线上看不出来** ——
//    这类只在开发期累积的泄漏，靠读代码是看不见的，得在"为什么闪"这种问题上撞见。
//    ⚠️ 不要改成「在组件里 useEffect 挂」：`voiceCache` 是模块级的，
//      监听器的生命周期就该跟模块走，跟组件走反而会在多实例时重复挂。
if (typeof window !== 'undefined' && window.speechSynthesis) {
  refreshVoices();
  window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
    });
  }
}

// 🔴 macOS 附带一批**搞笑音**（Ventura 起还给它们配了各语言版本）。实测这台机器上
// 西语语音共 18 个，其中 16 个是 Eddy / Flo / Grandma / Grandpa / Reed / Rocko /
// Sandy / Shelley（每个 ×es_ES/es_MX），**真发音人只有 Mónica 和 Paulina 两个**。
// 原来的 `find(第一个语言匹配)` 按字母序会先撞上 Eddy ⇒ 用户听到的是滑稽音，
// 还会以为"这词典发音真难听"。词典的发音是**权威性的一部分**，不能交给运气。
const NOVELTY_VOICES = new Set([
  'eddy', 'flo', 'grandma', 'grandpa', 'reed', 'rocko', 'sandy', 'shelley',
  'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos',
  'deranged', 'good news', 'hysterical', 'jester', 'junior', 'kathy', 'organ',
  'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox', 'bruce', 'fred',
  'ralph', 'agnes', 'princess', 'victoria', 'zuzana',
]);

// 搞笑音的名字形如 `Eddy (西班牙语（西班牙）)` —— 取括号前那截来判定。
function isNovelty(v: SpeechSynthesisVoice): boolean {
  const base = v.name.split(/[(（]/)[0].trim().toLowerCase();
  return NOVELTY_VOICES.has(base);
}

// 按 locale 找语音：先剔搞笑音，再精确匹配（es-ES），再退到同语言（任意 es-*）。
// 全被剔光时才回到未过滤的列表 —— 宁可用搞笑音，也好过完全没声音。
function findVoice(locale: string): SpeechSynthesisVoice | null {
  if (voiceCache.length === 0) refreshVoices();
  const lc = locale.toLowerCase();
  const base = lc.split('-')[0];
  const pick = (pool: SpeechSynthesisVoice[]) =>
    pool.find((v) => v.lang.toLowerCase() === lc) ||
    pool.find((v) => v.lang.toLowerCase().replace('_', '-') === lc) ||
    pool.find((v) => v.lang.toLowerCase().startsWith(base)) ||
    null;
  const real = voiceCache.filter((v) => !isNovelty(v));
  return pick(real) || pick(voiceCache);
}

// 读词。挑到匹配语音就用它并返回 true；一个都没有 → 返回 false（调用方给提示，
// 不 return 前的 speak 仍会执行：浏览器可能用默认音兜底，但那多半读不准）。
// 2026-12-08（用户报 Chrome 法语无声）：Chrome 会在 utterance 被 GC 后
// 静默取消朗读。控制台里变量常驻所以能响，词典里局部变量刚 speak 完就没人引用。
// 用一个模块级引用把它钉到下一次朗读。
let lastUtterance: SpeechSynthesisUtterance | null = null;

function speak(word: string, locale: string): boolean {
  if (typeof window === 'undefined' || !window.speechSynthesis) return false;
  const ss = window.speechSynthesis;
  // 2026-12-08（用户报 Chrome 法语无声、其他语言正常）：语音列表可能在页面
  // 加载之后才到；模块级 `voiceCache` 只在空的时候刷新，过时的缓存会让
  // `findVoice` 选不到当前语言。这里每次取一次（getVoices 很轻）。
  refreshVoices();
  const voice = findVoice(locale);
  if (import.meta.env.DEV) {
    // 2026-12-08 临时诊断：Chrome 法语无声时看这一行选了谁。
    console.log('[speak]', { word, locale, voice: voice?.name ?? null,
      lang: voice?.lang ?? null, total: voiceCache.length,
      speaking: ss.speaking, pending: ss.pending });
  }
  const utterance = new SpeechSynthesisUtterance(word);
  if (voice) utterance.voice = voice;
  utterance.lang = locale;
  utterance.rate = 0.9;
  // ⚠️ 必须在**同一个用户手势调用栈里** speak，且**不要 cancel**：
  //   Chrome 的 `pending` 在空闲时也可能恒为 true（已知 bug），一旦走
  //   `cancel()` → 同 tick `speak()` 就会被静默丢弃。手动控制台直接
  //   `speak()` 能出声、词典里不能，差别就在这一行。
  //   连续点击时浏览器会自己排队；对单词发音可以接受。
  lastUtterance = utterance;
  ss.speak(utterance);
  return !!voice;
}

/**
 * 当前浏览器**真正有语音**的 locale 集合（小写、连字符分隔）。
 * 返回 `null` ＝ 语音列表还没到（SSR / 首帧）—— 调用方必须按「有」处理，
 * 否则服务端渲染（契约闸看到的 HTML）与浏览器会不一致。
 */
function useVoiceLocales(): Set<string> | null {
  const [langs, setLangs] = useState<Set<string> | null>(null);
  useEffect(() => {
    const ss = typeof window === 'undefined' ? null : window.speechSynthesis;
    if (!ss) return;
    const upd = () => {
      const v = ss.getVoices();
      if (!v.length) return;
      setLangs(new Set(v.map((x) => x.lang.toLowerCase().replace('_', '-'))));
    };
    upd();
    ss.addEventListener('voiceschanged', upd);
    return () => ss.removeEventListener('voiceschanged', upd);
  }, []);
  return langs;
}

/**
 * 英语读音地区 → 浏览器语音 locale。**只收「地区自己有语音」的那些。**
 * 2026-11-30 补全；`gb-sct` / `gb-wls` **有意不收** —— 浏览器/系统没有苏格兰或
 * 威尔士英语语音，映射到 `en-GB` 就等于让按钮写着「苏格兰」却读标准英音
 * （用户实测「苏格兰和威尔士跟英感觉一样」）。没有自己的语音就不给按钮。
 * 同理 `ca` / `nz` 在本机也没有语音包，`useVoiceLocales` 会判成静态。
 */
export const EN_REGION_LOCALE: Record<string, string> = {
  uk: 'en-GB', us: 'en-US', au: 'en-AU', ca: 'en-CA', nz: 'en-NZ',
  in: 'en-IN', ie: 'en-IE', za: 'en-ZA',
};

function classifyResponse(res: Response) {
  if (res.status === 429 || res.status === 503) {
    const err = new Error('rate') as Error & { kind: FetchError };
    err.kind = 'rate';
    throw err;
  }
  if (!res.ok) {
    const err = new Error('network') as Error & { kind: FetchError };
    err.kind = 'network';
    throw err;
  }
}

function errorKind(e: unknown): FetchError {
  return (e as { kind?: FetchError })?.kind === 'rate' ? 'rate' : 'network';
}

// --- Theme ---

type Theme = 'light' | 'dark';

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem('dict-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // localStorage may be unavailable (private mode) — fall through
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// 用上次缓存的语言列表初始化，让语言栏首帧就在位、不再加载后弹入（避免布局跳动）。
function getInitialLanguages(): LanguageMeta[] {
  try {
    const saved = localStorage.getItem('dict-langs');
    if (saved) return JSON.parse(saved) as LanguageMeta[];
  } catch {
    // ignore
  }
  return [];
}

// 存下来的语种码在这里就核一次，别等 /api/langs 回来。
//
// 🔴 `/api/langs` 回来之后确实会核对（见下面那个 effect 里的 setLang），但那是
//    **一个网络往返之后**的事。在那之前，首帧和首批 /api/search 用的都是这个值 ——
//    存了个已下线/拼错的码（改过 localStorage、或某个语种下线了），就会先打出一批
//    落到后端回退分支的请求。后端那条回退是对的（响应里如实标 lang），
//    但那意味着**用户看到的是另一门语言的结果，而语言栏高亮的是他选的那个**。
//
// 判据用的就是上一次缓存下来的语言表 —— 同步可读、零成本、不多发一个请求。
// 缓存为空（首次访问/清过缓存）时不拦：那时没有可信的判据，拦了等于永远回退到 en。
export function getInitialLang(): string {
  try {
    const saved = localStorage.getItem('dict-lang');
    if (!saved) return 'en';
    const known = getInitialLanguages();
    if (known.length === 0 || known.some((l) => l.code === saved)) return saved;
  } catch {
    // ignore
  }
  return 'en';
}

const SpeakerIcon = () => (
  <svg className="phonetic-speaker" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
    <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
  </svg>
);


/** 2026-12-24（用户定）：搜索结果里把查询词命中的那段标出来。
 *  NFC 归一（macOS 输入法产出 NFD 谚文）+ 大小写不敏感；多次出现全部标。 */
function highlightSearchText(text: string, query: string): ReactNode {
  const q = query.trim().normalize('NFC');
  if (!q) return text;
  const t = text.normalize('NFC');
  const lower = t.toLowerCase();
  const ql = q.toLowerCase();
  if (!ql) return text;
  const out: ReactNode[] = [];
  let from = 0;
  let k = 0;
  while (from < t.length) {
    const i = lower.indexOf(ql, from);
    if (i < 0) {
      out.push(t.slice(from));
      break;
    }
    if (i > from) out.push(t.slice(from, i));
    out.push(<mark className="result-match" key={k++}>{t.slice(i, i + ql.length)}</mark>);
    from = i + ql.length;
  }
  return out.length ? <>{out}</> : text;
}

// --- App ---

export default function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [languages, setLanguages] = useState<LanguageMeta[]>(getInitialLanguages);
  const [lang, setLang] = useState<string>(getInitialLang);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [searchError, setSearchError] = useState<FetchError | null>(null);
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [entry, setEntry] = useState<AnyEntry | null>(null);
  const [entryError, setEntryError] = useState<FetchError | null>(null);
  const [entryNotFound, setEntryNotFound] = useState(false);
  // 搭配详情页（2026-09-14）。与 `selectedWord` **互斥**：右栏同时只显示一样东西。
  const [selectedColloc, setSelectedColloc] = useState<string | null>(null);
  const [colloc, setColloc] = useState<PhraseDetail | null>(null);
  const [collocNotFound, setCollocNotFound] = useState(false);
  const [loading, setLoading] = useState(false);
  const [entryLoading, setEntryLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  // B33②：数据来源与许可页（页脚「数据来源与许可」和顶栏「关于」都开它）。
  const [aboutOpen, setAboutOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  // 🔴 2026-11-24 手机端：选词后把结果栏收起来，给一个「← 结果列表」的浮动按钮。
  //    起因：≤820px 时结果栏固定占 42vh，选完词详情在它下面 —— 看完想换词
  //    得先往回滚过整张结果表，而搜索框在顶上、列表又在页面中间，读者很容易迷路。
  //    ⚠️ 只在 CSS 的 ≤820px 里生效；桌面端这个状态不改变任何布局。
  //    ⚠️ **只在「用户明确选了一个词」时收起**（点击 / Enter / 点例句 / 点词条内链接），
  //      不放在 `selectWord` / `applyHash` 里 —— 边输入边自动选中也会走那两条路，
  //      放进去会让结果表在打字时自己消失（本文件里「闪一下」的记录已经够多了）。
  const [mobileResultsHidden, setMobileResultsHidden] = useState(false);

  // 语言下拉：点外面关掉（mousedown，避免点菜单项时先触发关闭）
  useEffect(() => {
    if (!langOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.lang-picker')) setLangOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [langOpen]);
  const [toast, setToast] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultListRef = useRef<HTMLDivElement>(null);
  const langInitDone = useRef(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const activeLang = languages.find((l) => l.code === lang);
  const speakLocale = activeLang?.speak || 'en-US';

  // 读词入口：设备缺该语言语音时弹一条非阻塞提示（浏览器会用默认音兜底，多半读不准）。
  const speakWord = useCallback((word: string, locale: string) => {
    if (speak(word, locale)) return;
    const base = locale.split('-')[0];
    const label = languages.find((l) => l.speak.split('-')[0] === base)?.name || '该语言';
    setToast(`当前设备未安装${label}语音，发音可能不准确`);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, [languages]);

  // Apply + persist theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('dict-theme', theme);
    } catch {
      // ignore persistence failures
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const retry = useCallback(() => setReloadKey((k) => k + 1), []);

  // Load available languages once; reconcile the persisted choice.
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/langs');
        const data = await res.json();
        const langs = (data.languages || []) as LanguageMeta[];
        setLanguages(langs);
        try { localStorage.setItem('dict-langs', JSON.stringify(langs)); } catch { /* ignore */ }
        setLang((cur) => (langs.some((l) => l.code === cur) ? cur : data.default || langs[0]?.code || 'en'));
      } catch {
        // API down — leave selector empty, English default still works
      }
    })();
  }, []);

  // Persist language + reset the view when it actually changes (skip first settle).
  useEffect(() => {
    try {
      localStorage.setItem('dict-lang', lang);
    } catch {
      // ignore
    }
    if (!langInitDone.current) {
      langInitDone.current = true;
      return;
    }
    // 切换语言不清空详情：由 search 效应重新选词，旧词条保留到新词条就绪，
    // 避免详情区先回弹欢迎页再显示新词（那个来回就是偶发的“闪一下”）。
    setEntryError(null);
  }, [lang]);

  // Hash routing: read word from URL on mount
  //
  // 🔴 2026-09-14 加了第二种落点（搭配详情页），所以 hash 现在有两种形状：
  //        #<词形>        —— 词条页（老形状，一个字没变）
  //        #c/<短语>      —— 搭配详情页
  //    ⚠️ 前缀用 `c/` 而不是 `c:`：`encodeURIComponent` 会把词形里的 `/` 编成 `%2F`，
  //       所以裸斜杠**只可能**是我们自己写的分隔符，不会跟任何词形撞车；
  //       而 `:` 不在编码表里，`#c:` 会跟真有冒号的词形（库里确实有）分不开。
  const applyHash = useCallback((h: string) => {
    if (!h) return;
    if (h.startsWith('c/')) {
      const text = decodeURIComponent(h.slice(2));
      setSelectedColloc(text);
      setSelectedWord(null);
      // 2026-12-11：后退/前进时搜索框跟着走 —— 否则从搭配页返回词条后，
      //   搜索框还停在那条搭配上，读者会以为页面没退。
      setQuery(text);
    } else {
      const word = decodeURIComponent(h);
      setSelectedWord(word);
      setSelectedColloc(null);
      setQuery(word);
    }
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hash) {
      applyHash(hash);
      // 直接打开带词形的链接（分享/刷新）：手机上直接看词条，不先给一屏结果表。
      setMobileResultsHidden(true);
      // 搜索框里放**读者能看懂的那一串**：词条页放词形，搭配页放短语。
      setQuery(decodeURIComponent(hash.startsWith('c/') ? hash.slice(2) : hash));
    }
    const onHashChange = () => applyHash(window.location.hash.slice(1));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [applyHash]);

  // ⚠️ 两个 select 都要把**对方**清掉：右栏同时只显示一样东西，
  //    漏清的话会出现「点了搭配、右边还挂着上一个词条」这种两个都在的状态。
  const selectWord = useCallback((word: string) => {
    setSelectedWord(word);
    setSelectedColloc(null);
    window.location.hash = hashFor(word);
  }, []);

  const selectColloc = useCallback((text: string) => {
    setSelectedColloc(text);
    setSelectedWord(null);
    window.location.hash = `c/${hashFor(text)}`;
  }, []);

  // 🔴🔴 **一条搜索结果的「落点」和它的「字面」是两回事，只许有一个地方说这件事。**
  //
  //    搭配反查出来的行（2026-09-12）里 `word` 是**短语**（`habitante quiteño`），
  //    而短语不是词头 —— 拿它去 `getEntry` 必然是 null，右边详情整个空白。
  //    真正能打开的是 `via.word`（拥有这条搭配的词头 `quiteño`）。
  //
  //    ⚠️ 我第一版只在**鼠标点击**那一处写了 `item.via?.word ?? item.word`，
  //      漏掉了另外 4 个调用点：输入 200ms 后的**自动选中**、↑、↓、Enter。
  //      而自动选中那一条根本轮不到用户点 —— **右边一开始就是空的**，
  //      用户报的正是这个：「这些短语好像没有右边详情，只有左侧搜索栏有数据」。
  //
  //    ⇒ 抽成一个函数，5 个调用点全走它。同一个教训今天已经记过一次
  //      （`docs/PITFALLS.md` 54：上一次记的教训要 grep 同一个写法的**所有实例**）——
  //      **这次是我自己新写的代码，当天就复现了。**
  //      契约闸 `contract-check-phrase.tsx` 逮不到它：那道闸验的是
  //      `svc.search()` 与 `svc.getEntry(via.word)`，**服务层全对，组件没读**
  //      （`[[it-display-layer-stage8]]` 的又一例）。
  const targetOf = useCallback(
    (item: SearchItem) => item.via?.word ?? item.word, []);

  // 🔴🔴 **2026-09-14：搭配反查出来的行，落点改成搭配详情页本身。**
  //    2026-09-12 那版让它跳**所属词条**（`targetOf`），因为短语不是词头、
  //    `getEntry` 必然是 null —— 那是当时唯一能给的落点，但读者搜的是这条短语，
  //    却被扔到另一个词的页面上，还得自己在搭配表里把它找回来。
  //    现在短语有自己的页，直接去它自己那儿；「出现在 X 的搭配中」由那一页负责回答。
  //    ⚠️ **5 个调用点全走这一个函数**（点击 / 输入 200ms 后自动选中 / ↑ / ↓ / Enter）——
  //       `targetOf` 那次就是只改了点击那一处，而自动选中那条根本轮不到用户点，
  //       右栏一开始就是空的（`docs/PITFALLS.md` 54）。
  const openItem = useCallback((item: SearchItem) => {
    if (item.via?.kind === 'collocation') selectColloc(item.word);
    else selectWord(targetOf(item));
  }, [selectColloc, selectWord, targetOf]);

  const pickExample = useCallback((word: string) => {
    setQuery(word);
    selectWord(word);
    setMobileResultsHidden(true);
    inputRef.current?.focus();
  }, [selectWord]);

  // Search
  useEffect(() => {
    const keyword = query.trim();
    if (!keyword) {
      setResults([]);
      setSearchError(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setLoading(true);
        setSearchError(null);
        const response = await fetch(`/api/search?q=${encodeURIComponent(keyword)}&limit=20&lang=${lang}`);
        classifyResponse(response);
        const data = await response.json();
        const items = (data.items || []) as SearchItem[];
        setResults(items);
        // 🔴 2026-08-12 修闪动：这里原本无条件 `selectWord(items[0].word)`，
        //    会把**用户已经点中的词**在 200ms 后踢掉换成搜索首条 ——
        //    点词条内链接走 `goToWord`，它同时 setQuery(触发本效应) 和 selectWord(立即加载)，
        //    本效应回来后就覆盖了后者。实测 200 个高频词有 19 个(9.5%)会自己变：
        //    `a`→`A`、`como`→`Como`、`ser`→`SER`、`vida`→`Vida`（小写词被大写专名顶掉，
        //    根因是 /api/search 没把精确大小写当第一排序键）。用户体感即"页面无端闪一下"。
        // ⇒ 查询词精确出现在结果里就选它；只有前缀搜索（`cas` 尚未匹配到词）才退回首条，
        //    这样"边搜边预览"的行为不变。同时让高亮跟着实际选中的那条走。
        if (items.length > 0) {
          // ⚠️ "查询词精确出现在结果里"这条判据比的是**字面**，对搭配行仍然成立
          //    （`habitante quiteño` 的 `word` 就是它自己），落点由 `targetOf` 给。
          const exactIndex = items.findIndex((i) => i.word === keyword);
          const pick = exactIndex >= 0 ? exactIndex : 0;
          setActiveIndex(pick);
          openItem(items[pick]);
        } else {
          setActiveIndex(0);
        }
      } catch (e) {
        setResults([]);
        setSearchError(errorKind(e));
      } finally {
        setLoading(false);
      }
    }, 200);

    return () => window.clearTimeout(timer);
  }, [query, lang, openItem, reloadKey]);

  // Load entry
  useEffect(() => {
    if (!selectedWord) {
      setEntry(null);
      setEntryError(null);
      setEntryNotFound(false);
      // 🔴 2026-09-12 加 `setEntryLoading(false)`：**这一支原来漏了它。**
      //    以前 `!selectedWord` 只在首次挂载时成立，那时 `entryLoading` 本来就是 false，
      //    所以漏了也看不出来。加了「点 logo 回首页」之后就能**在加载途中**进入这一支：
      //      清理函数把 `cancelled` 置真 ⇒ 上一次请求的 `finally` 里那句
      //      `if (!cancelled) setEntryLoading(false)` 不执行 ⇒ `entryLoading` 永远是 true
      //      ⇒ 右栏卡在「加载中…」，首页**永远出不来**。
      //    ⚠️ 修在**效应里**而不是 `goHome()` 里：「没选中词 ⇒ 没有东西在加载」是这个
      //      效应负责的不变量，写进 goHome 就只对"点 logo"这一条路成立，
      //      别的清空路径（将来加的）照样漏（`[[lesson-must-become-mechanism]]`）。
      setEntryLoading(false);
      return;
    }

    let cancelled = false;
    async function loadEntry() {
      try {
        setEntryLoading(true);
        setEntryError(null);
        const response = await fetch(`/api/entries/${encodeURIComponent(selectedWord!)}?lang=${lang}`);
        // 404 = 词典里没这个词（正常情形，非故障）→ 标记查无此词，别当网络错误报错。
        // 不清旧 entry：沿用 SWR，保住上一个词条不闪；查无此词只在无词条可显时才露出，
        // 这样切语言/失效链接触发的瞬时 404 不会把当前词条闪没。
        if (response.status === 404) {
          if (!cancelled) setEntryNotFound(true);
          return;
        }
        classifyResponse(response);
        if (!cancelled) { setEntry(await response.json()); setEntryNotFound(false); }
      } catch (e) {
        if (!cancelled) setEntryError(errorKind(e));  // 保留旧词条，不闪空
      } finally {
        if (!cancelled) setEntryLoading(false);
      }
    }
    void loadEntry();
    return () => { cancelled = true; };
  }, [selectedWord, lang, reloadKey]);

  // Load collocation（2026-09-14）
  //
  // 🔴 **短语本身就是词头时，这里直接改跳真词条页**（用户 2026-09-14 定）：
  //    五门共 13,385 个短语是这样（fr 3,746 / it 3,179 / es 2,518 …）。
  //    真词条有音标、义项、例句、关系；搭配页只有中文一行 —— 停在搭配页是**降级**。
  //    ⚠️ 判断放在**服务端**（`headword` 字段），不在点击处：搜索结果、词条页里的
  //       搭配、地址栏直接敲 `#c/…` 是三条路，写在点击处只能覆盖其中一条
  //       （`[[lesson-must-become-mechanism]]`；`targetOf` 那次就是漏了 4 个调用点）。
  useEffect(() => {
    if (!selectedColloc) {
      setColloc(null);
      setCollocNotFound(false);
      return undefined;
    }
    let cancelled = false;
    async function loadColloc() {
      try {
        setEntryLoading(true);
        setEntryError(null);
        const response = await fetch(
          `/api/collocations/${encodeURIComponent(selectedColloc!)}?lang=${lang}`);
        if (response.status === 404) {
          if (!cancelled) { setColloc(null); setCollocNotFound(true); }
          return;
        }
        classifyResponse(response);
        const data = await response.json() as PhraseDetail;
        if (cancelled) return;
        // 🔴 2026-12-11：短语本身是词头时改跳真词条 —— **必须用 replace，不能用 push**。
        //    en 的 C 行全部是「短语词条」⇒ 每次点搭配都会走到这里；用 `selectWord`
        //    会再压一条 `#词头` 历史。按后退：回到 `#c/…` → 本效应又redirect一次 →
        //    又回到 `#词头`，**后退键被钉死在原地**。replace 把 `#c/…` 这一格换成
        //    词头，后退直接回到上一个词条页。
        if (data.headword) {
          setSelectedWord(data.headword);
          setSelectedColloc(null);
          history.replaceState(null, '', `#${hashFor(data.headword)}`);
          return;
        }
        setColloc(data);
        setCollocNotFound(false);
      } catch (e) {
        if (!cancelled) setEntryError(errorKind(e));
      } finally {
        if (!cancelled) setEntryLoading(false);
      }
    }
    void loadColloc();
    return () => { cancelled = true; };
  }, [selectedColloc, lang, reloadKey, selectWord]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.min(activeIndex + 1, results.length - 1);
      setActiveIndex(next);
      if (results[next]) openItem(results[next]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = Math.max(activeIndex - 1, 0);
      setActiveIndex(prev);
      if (results[prev]) openItem(results[prev]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[activeIndex]) {
        openItem(results[activeIndex]);
        setMobileResultsHidden(true);
      }
    }
  };

  useEffect(() => {
    const container = resultListRef.current;
    if (!container) return;
    const active = container.querySelector('.result-item.active');
    if (active) active.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const goToWord = useCallback((word: string) => {
    setQuery(word);
    selectWord(word);
    setMobileResultsHidden(true);       // 已经在一个词条里了，点链接不该把结果栏弹回来
  }, [selectWord]);

  // 点词条页里的搭配。与 `goToWord` 一样也写搜索框 —— 读者得能看出自己在看什么，
  // 而且左栏会立刻列出这条短语（2026-09-12 的反查），上下文不断。
  const goToColloc = useCallback((text: string) => {
    setQuery(text);
    selectColloc(text);
    setMobileResultsHidden(true);
  }, [selectColloc]);

  // 回到首页（点 logo）。2026-09-12。
  //
  // 「首页」在这个应用里不是一个路由，是**一个状态**：`selectedWord` 为空时
  // 右栏渲染 `.empty-state`（欢迎语 + 「试试这些词」）。所以回首页 ＝ 把状态清干净。
  //
  // 🔴 **hash 必须一起清。** `selectWord()` 会往 `location.hash` 写当前词，
  //    只清 React 状态的话地址栏还挂着 `#quiteño` —— 刷新或按后退又跳回那个词，
  //    用户会觉得"点了没用"。
  // ⚠️ 用 `history.replaceState` 而不是 `location.hash = ''`：后者会在 URL 末尾
  //    留一个光秃秃的 `#`，而且会触发 `hashchange`（那个监听器对空 hash 不做事，
  //    于是什么都不会发生，但白跑一轮）。
  // ⚠️ 不动 `lang` —— 语言是用户的偏好（还写在 localStorage 里），
  //    回首页不该把它一起重置。
  const goHome = useCallback(() => {
    setQuery('');
    setSelectedWord(null);   // ← 「载入词条」那个效应据此清空右栏
    setSelectedColloc(null); // ← 同上，搭配那个效应据此清空（漏了它点 logo 回不了首页）
    setActiveIndex(0);
    setSearchError(null);
    setMobileResultsHidden(false);
    if (window.location.hash) {
      window.history.replaceState(
        null, '', window.location.pathname + window.location.search);
    }
    inputRef.current?.focus();
  }, []);

  // 空壳词条（2026-11-17 用户定）：搜索保留、页面明说，不给说不清原因的空白页。
  // 判据在服务层 `dict-core/src/blank.ts`，与 `scripts/test_empty_entry_gate.py` 同一口径。
  const blankEntry = !!(entry as { blank?: boolean } | null)?.blank;

  return (
    <div className="dict-app">
      {/* 2026-11-17 界面骨架：顶栏（品牌／语言／搜索／操作）+ 左结果栏 + 右详情。
          语言从 11 个 pill 改成下拉 —— pill 占三行，语言越多越挤。 */}
      <header className="top-bar">
        {/* 2026-11-24：品牌与语言合成左组。顶栏改成三列 grid
            （左组 / 搜索 / 操作），搜索因此在**视口正中**，
            不再被左右两组宽度差推着走。 */}
        <div className="top-left">
          <button className="brand" onClick={goHome} type="button"
                  title="回到首页" aria-label="回到首页">
            <span className="brand-mark">突</span>
            <span className="brand-text">
              <span className="brand-name">突触词典</span>
              <span className="brand-sub">Synapse Dict</span>
            </span>
          </button>

          {languages.length > 1 && (
            <div className="lang-picker">
              <button
                className="lang-picker-btn"
                onClick={() => setLangOpen((v) => !v)}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                title={activeLang
                  ? `当前：${activeLang.name}${languages.length > 1 ? ` · 共 ${languages.length} 种词典语言` : ''}`
                  : '选择词典语言'}
              >
                <span className="lang-mark" aria-hidden="true">{(activeLang?.code ?? '—').toUpperCase()}</span>
                <span className="lang-picker-name">{activeLang?.name ?? '语言'}</span>
                <span className="lang-picker-caret">▾</span>
              </button>
              {langOpen && (
                <div className="lang-menu" role="listbox" aria-label="词典语言">
                  {languages.map((l) => (
                    <button
                      key={l.code}
                      className={l.code === lang ? 'lang-option active' : 'lang-option'}
                      onClick={() => { setLang(l.code); setLangOpen(false); }}
                      type="button"
                      role="option"
                      aria-selected={l.code === lang}
                    >
                      {l.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="brand-actions">
          <button
            className="about-toggle"
            onClick={() => setAboutOpen(true)}
            title="关于本词典 · 数据来源与许可"
            aria-label="关于本词典 · 数据来源与许可"
            type="button"
          >
            关于
          </button>
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            title={theme === 'dark' ? '切换到浅色' : '切换到深色'}
            aria-label="切换主题"
            type="button"
          >
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.79 1.42-1.41zM4 10.5H1v2h3v-2zm9-9.95h-2V3.5h2V.55zm7.45 3.91l-1.41-1.41-1.79 1.79 1.41 1.41 1.79-1.79zm-3.21 13.7l1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 10.5v2h3v-2h-3zm-8-5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm-1 16.95h2V19.5h-2v2.95zm-7.45-3.91l1.41 1.41 1.79-1.8-1.41-1.41-1.79 1.8z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z" /></svg>
            )}
          </button>
        </div>
      </header>

      <aside className={'search-column' + (mobileResultsHidden ? ' results-hidden' : '')}>
        {/* 2026-11-25（用户定）：**搜索框回到左栏，跟在结果列表上面。**
            放在顶栏时，结果列表从顶栏下面突然开始，读起来是两截；
            输入和它的结果放在同一栏里，关系才成立。
            手机端选词后 `results-hidden` 只收起结果列表，**搜索框留着** ——
            否则换词要先点「结果列表」才能输入。 */}
        <div className="search-input-wrap">
          <svg className="search-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
          <input
            ref={inputRef}
            className="search-input"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setMobileResultsHidden(false); }}
            onKeyDown={handleKeyDown}
            placeholder={activeLang ? `查询${activeLang.name}…` : '输入单词查询…'}
            autoFocus
          />
          {loading && <span className="search-spinner" />}
        </div>
        <div className="result-list" ref={resultListRef}>
          {results.map((item, i) => (
            <button
              className={i === activeIndex ? 'result-item active' : 'result-item'}
              // 🔴 key 不能只用 `item.id`：搭配反查出来的行**落点是拥有它的词条**，
              //    同一个词头下的多条搭配会共用同一个 id ⇒ React 键重复。
              key={`${item.id}-${item.word}`}
              // 🔴 落点是 `via.word`（词头），不是 `item.word`（短语本身）——
              //    短语不是词头，拿它去 getEntry 一定查不到，点了就是一片空白。
              onClick={() => { setActiveIndex(i); openItem(item); setMobileResultsHidden(true); }}
              type="button"
            >
              <span className="result-word">{highlightSearchText(item.word, query)}</span>
              <span className="result-brief">{item.brief || ''}</span>
              {item.via && (
                // 读者得知道**为什么点它会跳到别的词**。
                // ⚠️ 这里原来还带着出处（「机器生成 · 出现在 X 的搭配中」），
                //    2026-09-12 与搭配区的标识一并去掉，理由见 `PhraseSection` 抬头。
                <span className="result-via">{`出现在 ${item.via.word} 的搭配中`}</span>
              )}
            </button>
          ))}

          {!loading && searchError === 'rate' && (
            <div className="list-hint error">
              查询过于频繁，请稍后再试
              <br />
              <button className="retry-btn" onClick={retry} type="button">重新查询</button>
            </div>
          )}
          {!loading && searchError === 'network' && (
            <div className="list-hint error">
              查询未能完成，请检查网络后重试
              <br />
              <button className="retry-btn" onClick={retry} type="button">重新查询</button>
            </div>
          )}
          {!loading && !searchError && query.trim() && results.length === 0 && (
            <div className="list-hint">没有找到匹配词条</div>
          )}
          {/* 2026-11-24：空搜索时左边**什么都不显示**。原来是一个 ⌨️ emoji
             加「输入单词开始查询」—— 右边欢迎页已经说了这句话，左边再摆一遍
              既重复又像半成品（用户：「这些不要，美感太差了」）。 */}
        </div>
      </aside>

      <div className="detail-column">
        {/* SWR：有词条就一直显示（含切换/加载中），避免闪空或回弹欢迎页 */}
        {/* 2026-12-01（用户定）：空壳词条以前只把语言视图藏掉，**后面什么都没有** ——
            2026-11-17 定的「页面上明说『暂无可发布的释义』」一直没落地。这里补上。 */}
        {entry && blankEntry && !colloc && (
          <article className="entry-detail">
            <header className="entry-header">
              <h2 className="entry-word">{(entry as { word?: string }).word}</h2>
            </header>
            <p className="detail-blank">暂无可发布的释义</p>
          </article>
        )}

        {/* 2026-12-16（用户报「본지 词源为什么先是『收起』、内容很短却处于展开态」）：
            视图以前没有 key，React 在同语种词条之间**复用同一个组件实例** ⇒
            `EtymologyNote.openFull`、`ClampText.expanded`、折叠组等局部 state
            会从上一个词条带过来（点过一次「全文」再看下一个短词条就成了「收起」）。
            ⇒ 十门都按 `entry.lang:entry.word` 加 key，切词条即 remount、状态归零。 */}
        {entry && !blankEntry && entry.lang === 'en' && (
          <EnglishEntryView key={`${entry.lang}:${entry.word}`} entry={entry as EnEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}

        {entry && !blankEntry && entry.lang === 'it' && (
          <ItalianEntryView key={`${entry.lang}:${entry.word}`} entry={entry as ItEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}

        {entry && !blankEntry && entry.lang === 'fr' && (
          <FrenchEntryView key={`${entry.lang}:${entry.word}`} entry={entry as FrEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}

        {entry && !blankEntry && entry.lang === 'pt' && (
          <PortugueseEntryView key={`${entry.lang}:${entry.word}`} entry={entry as PtEntry} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}

        {entry && !blankEntry && entry.lang === 'de' && (
          <GermanEntryView key={`${entry.lang}:${entry.word}`} entry={entry as DeEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}

        {entry && !blankEntry && entry.lang === 'ja' && (
          <JapaneseEntryView key={`${entry.lang}:${entry.word}`} entry={entry as JaEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}

        {entry && !blankEntry && entry.lang === 'vi' && (
          <VietnameseEntryView key={`${entry.lang}:${entry.word}`} entry={entry as ViEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}
        {entry && !blankEntry && entry.lang === 'ko' && (
          <KoreanEntryView key={`${entry.lang}:${entry.word}`} entry={entry as KoEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}
        {entry && !blankEntry && entry.lang === 'ru' && (
          <RussianEntryView key={`${entry.lang}:${entry.word}`} entry={entry as unknown as RuEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
        )}

        {/* 🔴 **兜底只给 es，不再是「其余全部」。**
            2026-09-16 之前这一行写的是 `lang !== 'en' && !== 'it' && …` ——
            **任何未接线的新语种都会落进西语视图**，而且看上去还能用：
            词头、义项、例句都是共有字段，渲染得出来，
            日语特有的假名/声调/字种等级则**静默消失**。
            `[[it-display-layer-stage8]]`：**兜底越体面，缺陷越难发现**。
            ⇒ 改成白名单：认识的走自己的视图，不认识的**明说没接**。 */}
        {/* 🔴🔴 2026-10-06 补 `vi`。漏登记的后果是**兜底与真视图同时渲染** ——
            页面上既有越南语词条、又跟着一行「展示层还没接上」。
            ⚠️ 这张白名单与上面那串 `entry.lang === 'xx'` 分发块是**两份名单**，
              而在此之前**没有任何东西对账** ⇒ 已做成闸 `dispatch-audit.ts`。 */}
        {entry && !blankEntry && !['en', 'it', 'fr', 'pt', 'de', 'ja', 'ko', 'vi', 'ru'].includes(entry.lang) && (
          entry.lang === 'es'
            ? <SpanishEntryView key={`${entry.lang}:${entry.word}`} entry={entry as SpanishEntry} speakLocale={speakLocale} onWord={goToWord} speak={speakWord} onPhrase={goToColloc} />
            : (
              <div className="detail-error">
                <p>「{entry.lang}」的展示层还没接上 —— 数据可能在库里，但这一版读不出来。</p>
              </div>
            )
        )}

        {colloc && <PhraseView detail={colloc} onWord={goToWord} />}

        {!entry && !colloc && entryLoading && <div className="detail-loading">加载中…</div>}

        {!entry && !colloc && !entryLoading && entryError && (
          <div className="detail-error">
            <p>{entryError === 'rate' ? '请求过于频繁，请稍后再试' : '词条加载失败，请稍后重试'}</p>
            <button className="retry-btn" onClick={retry} type="button">重试</button>
          </div>
        )}

        {!colloc && !entryLoading && !entryError && collocNotFound && selectedColloc && (
          <div className="detail-error">
            <p>{`没有收录搭配「${selectedColloc}」`}</p>
          </div>
        )}

        {!entry && !entryLoading && !entryError && entryNotFound && selectedWord && (
          <div className="detail-error">
            <p>词典中没有「{selectedWord}」这个词条</p>
          </div>
        )}

        {/* 🔴🔴 **「首页」的判据是「什么都没选中」，不是「没选中词」。**
            2026-09-14 搭配详情页上线当天就露馅：点开 `serenar los ánimos`，
            搭配详情下面又挂了一整块欢迎页（用户：「这个样式乱了」）——
            因为这条判据只问了 `selectedWord`，而右栏的落点已经有两种了。
            ⚠️ `!colloc` 与 `!selectedColloc` 两个都要：前者挡"已经拿到数据"，
               后者挡"正在加载"那一瞬 —— 少任何一个都会闪一下欢迎页。
            ⚠️ 再加第三种落点时**必须回来加一条**。契约闸
               `contract-check-phrase.tsx` 的 `checkEmptyStateGuard()` 会盯着这一行：
               它把所有 `selected*` 状态从源码里读出来，逐个要求出现在这个判据里，
               所以漏加会当场报红，而不是等用户截图
               （`[[lesson-must-become-mechanism]]`）。 */}
        {!entry && !colloc && !entryLoading && !entryError
          && !selectedWord && !selectedColloc && (
          <div className="empty-state">
            <div className="empty-logo">突</div>
            <h1 className="empty-title">突触词典</h1>
            <p className="empty-desc">
              {activeLang ? `${activeLang.name}词典` : '多语言词典'}
              ，含释义、音标、发音与词形变化。<br />
              在左侧输入即可查询{languages.length > 1 ? '；词典语言可在下方切换' : ''}。
            </p>
            {/* 🔴 2026-11-25（产品层）：**把「还有别的语言」从下拉菜单里搬出来。**
                默认英语 + 一个低权重文字按钮「英语 ▾」，读者不会知道这里共有十种语言。
                欢迎页是唯一一屏可以大方展示全量的地方：11 张卡，端onym 大写、
                中文名在下；点一下直接换语言，下面的「试试这些词」跟着换。 */}
            {languages.length > 1 && (
              <>
                <div className="example-label welcome-lang-label">词典语言 · {languages.length} 种</div>
                <div className="lang-gallery">
                  {languages.map((l) => (
                    <button key={l.code} type="button"
                      className={'lang-card' + (l.code === lang ? ' active' : '')}
                      onClick={() => setLang(l.code)}
                      aria-pressed={l.code === lang}
                      title={`切换到${l.name}词典`}>
                      <span className="lang-mark" aria-hidden="true">{l.code.toUpperCase()}</span>
                      <span className="lang-card-text">
                        <span className="lang-card-endonym" lang={l.code}>{l.label}</span>
                        <span className="lang-card-name">{l.name}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="example-label">试试这些词</div>
            <div className="example-chips">
              {/* 🔴 不回退到别的语种：缺了就什么都不显示，让缺陷看得见。见 EXAMPLES 的注释。 */}
              {(EXAMPLES[lang] ?? []).map((w) => (
                <button className="example-chip" key={w} onClick={() => pickExample(w)} type="button">
                  {w}
                </button>
              ))}
            </div>
          </div>
        )}
        {/* B33①（2026-11-17 用户定）：词条页**不放**逐条来源行。
            维基媒体使用条款的署名方式二选一 —— 链接到被复用的文章，**或**
            链接到稳定的在线副本（Wiktionary 项目主页即符合）⇒ 署名统一放
            「关于」页即可，词条页回到干净版式。
            数据层的 `sources`（每个词条真实用到哪些语言版）保留，只是不渲染。 */}
      </div>

      {/* 手机端浮动「回结果列表」。桌面端由 CSS 藏起来，状态对布局无影响。
          位置固定在左下角：页面顶部有吸顶的词头，结果栏收起后它才是唯一的返回入口。 */}
      {mobileResultsHidden && (selectedWord || selectedColloc) && (
        <button type="button" className="mobile-results-back"
          onClick={() => setMobileResultsHidden(false)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          结果列表
        </button>
      )}

      {toast && <div className="speak-toast" role="status">{toast}</div>}
      {aboutOpen && <AboutPanel onClose={() => setAboutOpen(false)} />}
    </div>
  );
}

// --- English entry detail (unchanged layout) ---

/**
 * 相邻同词性的义项并成一组 —— 与 `groupUnifiedByPos`(es)/`groupItSenses`/
 * `groupFrSenses`/`groupPtSenses`/`groupDeSenses` **同一个形状**。
 * 🔴 是「相邻合并」不是「按词性重排」：kaikki 的义项顺序是词典自己的编排，
 *    重排会把 `butterfly` 的名词义与动词义交叉次序打乱。
 *
 * ═══ 🔴🔴 2026-09-12：合并**不许跨词源** ═══
 * 用户看 `gore` 问「为什么有两轮名词/动词」。答案是它有**三个不同词源**
 * （①血、污物 ②用角刺戳 ③三角形地块），kaikki 按词源分块、每块各有名动：
 *
 *     词源①  n 1–5   凝血／大屠杀／污物
 *            v 6     使沾满血，涂血于       ┐ 旧写法把这两块并成**一个**「动词」组
 *     词源②  v 7–9   （用角）刺，戳         ┘ ⇒ 读者看不出它们根本不是同一个词
 *     词源③  n 10–18 三角形地带／布片／纹章
 *            v 19–20 裁成三角形
 *
 * 实测 en **9,375 个词**被跨词源合组，其中 freq_rank<20000 的常用词 **1,196 个**
 * （`and` `have` `he` `do` `say` `get` `make` `know` `year` `see` 都在里面）。
 * ⇒ 断组判据加上词源：**词性相同且词源相同**才合并。
 * ⚠️ 老词典层那 276 万条 `etymNo` 是 null，`null === null` 成立 ⇒ 它们照常合并，
 *    行为一个字都没变（这也是这条改动**只影响 1.2% 的词**的原因）。
 */
function groupEnSenses(senses: EnSense[]): {
  pos: string | null; etym: string | null; senses: EnSense[];
}[] {
  const out: { pos: string | null; etym: string | null; senses: EnSense[] }[] = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = out[out.length - 1];
    // 组的 `etym` 取**第一个已知的**：未知的义项并进来时不该把它抹成 null。
    if (last && last.pos === s.pos && sameEtymGroup(last.etym, etym)) {
      last.senses.push(s);
      if (last.etym === null) last.etym = etym;
      continue;
    }
    out.push({ pos: s.pos, etym, senses: [s] });
  }
  return out;
}

// ══ 词源分块的两个共用件（六门共用）════════════════════════════════════════
//
// 🔴🔴 **服务层给的 `etymKey` 是不透明的**（形如 `en-edition:1` / `it-edition:0`）——
//    因为**两个来源的词源编号不是同一个命名空间**：`che`（it）同时有
//    `kk-en:che:pron:1`（英文版 Etymology 1）与 `kk-it:che:adj:0`（意语版 Etymology 0），
//    拿裸数字当键会把两个不同的词并成一个。`fr de`/`fr à` 也是这个形状。
//    ⇒ 展示层**按出场顺序重新编号**，不回显源头的编号。
//    ⚠️ 代价：页面上的「词源 ②」不等于维基词典的 "Etymology 2"。
//      可接受 —— 我们既不展示词源正文，也不链回维基词典，那个数字对读者没有意义；
//      而「这两块是不同的词」有意义。
/**
 * 这条义项能不能并进上一组？**六门共用这一条判据。**
 *
 * 🔴🔴 **「不知道」不等于「不一样」。** 第一版写的是「词性相同且词源相同才合并」，
 *    于是 `etym` 为 `null`（＝**我们没有这条义项的词源信息**）会与任何已知词源不等 ⇒ 断组。
 *    es 的 `sense.entry_id` 只填了 54.7%，`pasar` 因此被断成**两个「动词」组**：
 *      义项 1–21  entry_id=10505（词源已知）
 *      义项 22–44 entry_id=NULL（词源未知）
 *    而两组都印「动词」、中间没有任何标题解释 —— 用户当场问
 *    「有两套动词，有什么含义吗？如果都是动词为什么不能合在一起」。**没有含义，是我造的。**
 *    实测受影响 es 17,477 个词（9.82%）、de 35、it 1、其余 0。
 *    ⇒ `[[dont-gate-facts-on-my-uncertainty]]`：写 `if <不确定性判据>` 之前先问
 *      「这一行要表达的是源头给的事实，还是我不知道」。**不知道就别在页面上画线。**
 *
 * ⇒ 判据：**两边都有已知词源、且不同**，才算不同组。一边未知就跟着上一组走。
 * ⚠️ 未知的义项因此会**挂在它前面那一组**上 —— 那也是个假设，但比凭空多切一刀轻：
 *    多切一刀是**看得见的假信息**（读者会去找两组的区别），挂上去只是没多说话。
 */
function sameEtymGroup(prev: string | null, cur: string | null): boolean {
  // 2026-12-04（用户定）：未知词源不再「跟着上一组走」，而是独立成一支
  // （页面显示「词源 ③ · 未标注词源」）—— 65% 的义项没有词源编号，跟着上一组
  // 会把它们混进一个已知词源，数字和视觉都对不上。
  // 只有两边都未知、或都已知且相同，才算同一组。
  return prev === cur;
}

function etymOrder(groups: { etym: string | null }[]): Map<string, number> {
  const order = new Map<string, number>();
  for (const g of groups) {
    if (g.etym !== null && !order.has(g.etym)) order.set(g.etym, order.size + 1);
  }
  return order;
}

/** 序号 → 圈号。10 以上退回「词源 10」，不硬凑。 */
const ETYM_MARK = ['', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
function etymLabel(n: number): string {
  return n >= 1 && n < ETYM_MARK.length ? `词源 ${ETYM_MARK[n]}` : `词源 ${n}`;
}

/**
 * 该不该印词源标题、以及这一组印几号。六门共用，保证判据只有一份。
 * → `null` 表示不印。
 *
 * 🔴 **只有真的多词源时才印**：98.8% 的词只有一个词源（或压根没有词源号），
 *    给它们统一印「词源 ①」是加噪声不是加信息 —— 与「唯一一组时不印词性标题」同一条判据。
 * 🔴 **只在词源**变化**时印**：同一个词源下的名词组、动词组不重复印。
 */
/**
 * 词源标题下面那一句正文。**六门共用**（en 2026-09-14 先接，其余五门随后）。
 *
 * 🔴 印的是 `etymologyDisplay()`：`etymologyBrief` 的**第一句 ＝ 派生链本身**，
 *    再压到 ≤220 字（2026-11-26）。用户 2026-09-14 定「长出来的从来不是链，
 *    是链后面跟着的同源词表与考据讨论」（`cat` 3,167 字里 2,850 字讲猫怎么随农业传开）。
 *    ⚠️ 2026-11-26 补：第一句本身有时切不开 —— 整条派生链套在括号里一路逗号
 *    （`termagant` 1,503 字），或 `derived from:` 下面 `* from …` 列表没有句号
 *    （`economic` 1,094 字）。这批占 1.59%，所以有了 220 字上限。
 * 🔴 **全文在库里，页面上可展开**：`entry.etymologyTexts` 端的就是原文，
 *    默认段被压掉的部分与后面的考据/同源词表都放进了下方「全文」`<details>`。
 *    ⚠️ 它和默认段用同一个 `etymologyFull()`，剥残渣规则一致。
 * ⚠️ **源头没给正文的要照实说出来，不许留白。** 实测 20% 的词源块是这样
 *    （`bat` 九支里源头只写了五支）。留白读者会以为页面坏了；
 *    而让模型补一句「源自古英语」是造假（`[[dict-framework-doc]]`：错比缺更伤权威）。
 */
function EtymologyNote({ etymKey, texts, editions, title, quietIfNone, count }: {
  etymKey: string | null; texts?: Record<string, string>; editions?: string[];
  /** 这一支词源下有多少条义项（2026-11-30，用户定：把统计给读者看）。 */
  count?: number;
  /** 单词源时印的不带序号的「词源」（B18）。只跟正文一起出现 —— 不会留下一个空标题。 */
  title?: string;
  /** 单词源且源头没写时**一个字都不说**（B18）：en-edition 没有词源号的义项键都是
   *  `en-edition:0`，照多词源的口径说「源头未给出」会给几百万个页面加一行噪声。 */
  quietIfNone?: boolean;
}) {
  // 2026-11-30（用户定）：全文展开用按钮（不再是 `<details>`）—— 展开后正文在上、
  //   「收起」在最下面，与音标「更多」同一种行为。
  const [openFull, setOpenFull] = useState(false);
  const text = etymKey ? texts?.[etymKey] : undefined;
  // 🔴 2026-11-26：默认印 `etymologyDisplay`（第一句，压到 ≤220 字），
  //    被压掉的部分与第一句后面的考据/同源词表，由下面「全文」展开 —— 全文一个字不丢。
  const brief = etymologyDisplay(text);
  const full = etymologyFull(text);
  // 全文明显更长才给入口（>300 字），或默认段本身就是截断的 —— 否则每页多一个链接是噪声。
  // ⚠️ 展开区放**全文**而不是「剩余部分」：截断点可能落在括号/从句中间，
  //    从半句开始展开读者接不上（`(“(noun) household management; …`）。重复第一句可接受。
  const hasMore = full.length > brief.length && (brief.endsWith('…') || full.length > 300);
  const head = title
    ? <div className="etym-title">{title}{count != null && <span className="etym-count"> · {count} 条</span>}</div>
    : null;
  if (!brief) {
    if (quietIfNone) return null;
    // 🔴🔴 **「源头没写」和「我们没抽」是两件事，绝不能说成同一件。**
    //    it/fr/pt 的义项来自 2–4 个维基版（en/it/fr/pt/el/tr/zh-edition），
    //    每版各有一套词源编号，而我们目前只抽了英文版那一支。
    //    对没抽过的版说「源头未给出」＝ 把「我们没做」说成「源头没有」，
    //    那是造假（`[[dict-framework-doc]]`：错比缺更伤权威）。
    //    ⇒ 判据：这一支所属的**版**在不在「已抽过」名单里。
    //      在 ⇒ 源头确实没写，照实说；不在 ⇒ **一个字都不说**。
    const edition = etymKey ? etymKey.slice(0, etymKey.lastIndexOf(':')) : '';
    if (!edition || !(editions ?? []).includes(edition)) return null;
    return <>{head}<div className="etym-text etym-text-none">暂无该支词源说明</div></>;
  }
  // 🔴 2026-10-27：徽标与 `lang` 原来写死 `EN` —— 十门的词源以前全是英文版，于是一直对；
  //    ko 收了中文版词源（K36①）之后，`박질하다` 的中文词源前面印着「EN」。⇒ 从键里的版本取语种。
  const ed = etymKey ? etymKey.slice(0, etymKey.lastIndexOf(':')) : '';
  const lang = /^[a-z]{2}-edition/.test(ed) ? ed.slice(0, 2) : 'en';
  return (
    <>
      {head}
      <div className="etym-text" lang={lang}>
        <span className="sense-src-lang">{lang.toUpperCase()}</span>
        {/* 2026-12-01（用户定）：展开是**替换**默认段，不是追加 ——
            原来「默认段 + 全文」另起一段，且全文包含第一句，重复又断行。 */}
        {openFull ? (
          <span className="etym-more-body" lang={lang}>{full}{' '}
            <button className="etym-more-btn" type="button" onClick={() => setOpenFull(false)}>收起</button>
          </span>
        ) : (
          <>{brief}{' '}
            {hasMore && (
              <button className="etym-more-btn" type="button" onClick={() => setOpenFull(true)}>全文</button>
            )}
          </>
        )}
      </div>
    </>
  );
}

/**
 * 🔴🔴 B18（2026-10-27）：六门原来把 `<EtymologyNote>` 套在 `etymHeadOf(…) &&` 里，
 *    而它单词源时返回 null ⇒ **1,064,186 个词形**的词源正文一个字都到不了读者。
 *    ⇒ 每支词源的第一组都过这里：多词源印「词源 ①」＋正文（源头没写照实说），
 *      单词源有正文才印不带序号的「词源」＋正文（ko 的 `etym-title` 做法）。
 *    ⚠️ 别只把组件移出 `&&`：单词源时正文会成为夹在「释义」和词性之间的**无主段落**
 *      （ko 改之前就是那样，用户因此看不懂 `아름답다`）。
 */
function EtymBlock({ groups, i, order, texts, editions, countByEtym, forceHead = false,
  quietSingle = false }: {
  groups: { etym: string | null }[]; i: number; order: Map<string, number>;
  texts?: Record<string, string>; editions?: string[];
  /** 词源键 → 该词源下的义项总数（en 2026-11-30 起给；其余门不传则不显示）。 */
  countByEtym?: Map<string, number>;
  /** 存在「未标注词源」支时，单词源也印编号（否则页面上只有词源 ②、没有 ①）。 */
  forceHead?: boolean;
  /** 单词源且这一支无正文时是否沉默。2026-12-29 用户定统一为 false：版抽过就印
   *  「暂无该支词源说明」（九门一致；版没抽过仍由 `EtymologyNote` 的 editions 判据沉默）。 */
  quietSingle?: boolean;
}) {
  const g = groups[i];
  if (g.etym === null || (i > 0 && groups[i - 1].etym === g.etym)) return null;
  const head = etymHeadOf(groups, i, order, forceHead);
  const count = g.etym ? countByEtym?.get(g.etym) : undefined;
  return (
    <>
      {head && <div className="etym-label">{head}{count != null && <span className="etym-count"> · {count} 条</span>}</div>}
      <EtymologyNote etymKey={g.etym} texts={texts} editions={editions}
          title={head ? undefined : '词源'} quietIfNone={quietSingle ? !head : false} count={count} />
    </>
  );
}

/** 无词源占位（2026-12-17，用户定）：有义项但整页没有词源时也画 `└ 词源` 分支，统一缩进。 */
function NoEtymologyBranch() {
  return (
    <>
      <div className="etym-title">词源</div>
      <div className="etym-text etym-text-none">该词条暂无词源</div>
    </>
  );
}

/**
 * B4（2026-11-01）：**配不上任何义项分组的词源正文，单独印一块。**
 * 页面原来只在义项分组下面印词源（`EtymBlock`／ja 每组一段），按「版:词源号」配对 ——
 * 而源头有正文、对应词条却**没有义项**的那批（ja 825 页整页没有义项、it 的构词说明挂在变形页上）
 * 配不上任何分组，**数据在库里、一个字都到不了读者**。这里把 `etymologyTexts` 里没被分组用掉的键补印出来。
 * 判据交给 `contract-check-etym.tsx`：这个词的每段词源正文，页面上都必须找得到。
 */
function OrphanEtym({ used, texts, editions }: {
  used: (string | null | undefined)[]; texts?: Record<string, string>; editions?: string[];
}) {
  const seen = new Set(used.filter((k): k is string => !!k));
  const keys = Object.keys(texts ?? {}).filter((k) => !seen.has(k)).sort();
  if (keys.length === 0) return null;
  return (
    <section className="entry-section etym-orphan">
      {/* 2026-12-08（用户定 A）：词源的地位低于释义 —— 这一块不再用与「释义」
          同级的 `<h3>`，降为小字标题，并收进释义 section 内部。数据一个字不丢。 */}
      <div className="etym-title">其他词源说明</div>
      {keys.map((k) => (
        <EtymologyNote key={k} etymKey={k} texts={texts} editions={editions} quietIfNone />
      ))}
    </section>
  );
}

function etymHeadOf(
  groups: { etym: string | null }[], i: number, order: Map<string, number>,
  force = false,
): string | null {
  // 2026-12-04：单词源但存在「未标注词源」支时也要印编号 —— 否则页面上只有
  // 「词源 ②」、没有 ①（`haber`：9 条 `en-edition:0` + 5 条无词源）。
  if (order.size <= 1 && !force) return null;
  const g = groups[i];
  if (g.etym === null) return null;
  if (i > 0 && groups[i - 1].etym === g.etym) return null;
  return etymLabel(order.get(g.etym)!);
}

/** 词源键里的来源版前缀（`en-edition:0` → `en-edition`）。 */
function etymEditionOf(key: string): string {
  const i = key.lastIndexOf(':');
  return i > 0 ? key.slice(0, i) : '';
}

/**
 * 这一支词源**会不会渲染出标题/正文/占位**（2026-12-29，用户定「有分支就渲染」）。
 *
 * 判据与 `EtymologyNote` 逐条一致：
 *   · 有可印的词源正文（`etymologyDisplay` 非空）⇒ 渲染；
 *   · 没有正文但这一支的来源版在 `etymologyEditions`（抽过）里 ⇒ 印「暂无该支词源说明」；
 *   · 版没抽过 ⇒ 沉默（不把「我们没做」冒充「源头没写」）。
 * 🔴 分支符（`etym-group-labeled`）只跟着这个答案走 —— 判据只写这一份，
 *    九门不许再各抄一遍（2026-12-29 之前六份各写一份，单支缺正文时 ko 画了标题却没画 `└`）。
 */
function etymBranchRenders(entry: {
  etymologyTexts?: Record<string, string>; etymologyEditions?: string[];
}, key: string | null): boolean {
  if (!key) return false;
  if (etymologyDisplay(entry.etymologyTexts?.[key])) return true;
  const ed = etymEditionOf(key);
  return !!ed && (entry.etymologyEditions ?? []).includes(ed);
}

/** 分支符判据：未标注支「词源 ？」只在页面有别的已知词源支时才渲染（`hasKnownKeys`）。 */
function etymBranchHasHead(entry: {
  etymologyTexts?: Record<string, string>; etymologyEditions?: string[];
}, key: string | null, hasKnownKeys: boolean): boolean {
  if (key === null) return hasKnownKeys;
  return etymBranchRenders(entry, key);
}

/** 词源分组的 className（含 ├/└ 分支符）：哪一支渲染、哪一支是最后一条，只由这一份判据决定。 */
function etymGroupClass(
  entry: { etymologyTexts?: Record<string, string>; etymologyEditions?: string[] },
  runs: { key: string | null }[], idx: number, hasKnownKeys: boolean, noEtym: boolean,
): string {
  const shown = runs
    .map((r, i) => ((noEtym ? i === 0 : etymBranchHasHead(entry, r.key, hasKnownKeys)) ? i : -1))
    .filter((i) => i >= 0);
  if (!shown.includes(idx)) return 'etym-group';
  const last = Math.max(...shown);
  return `etym-group etym-group-labeled${idx === last ? ' etym-group-end' : ' etym-group-mid'}`;
}

/**
 * 统一的「词形」板块 —— 2026-11-25（用户定：变形层单独一块，十门统一）。
 *
 * 两个槽：
 *   · `base`  = 逆向：这个词形属于谁（英文 `formOf`、es/it/fr/pt `baseForms`…）
 *   · `forms` = 正向：这个词作为原形有哪些形式（`forms` / 活用表 / 变格表…）
 *
 * 🔴 **外壳统一，内容各门自己给。** 表格语言（ja/ko/ru/de）把原表格整个塞进
 *    `forms` 槽，不拍平成一行 —— 拍平会丢形式并破坏分页。
 * 🔴 标签不写死：es 的 `baseForms` 有一部分是**拼写变体**（`aqui`→`aquí`），
 *    不是屈折；那批的 label 叫「参见」，不能冒充「所属词条」。
 */
function WordFormsSection({ base, baseLabel = '所属词条', forms, formsLabel = '变化形式' }: {
  base?: ReactNode; baseLabel?: string; forms?: ReactNode; formsLabel?: string;
}) {
  if (!base && !forms) return null;
  return (
    <section className="entry-section entry-forms">
      <h3>词形</h3>
      {base && (
        <div className="form-row">
          <span className="form-row-label">{baseLabel}</span>
          <div className="form-row-body">{base}</div>
        </div>
      )}
      {forms && (
        <div className="form-row">
          <span className="form-row-label">{formsLabel}</span>
          <div className="form-row-body">{forms}</div>
        </div>
      )}
    </section>
  );
}

/**
 * 一条 collocation 记录 → 页面上的一条或多条搭配（2026-11-30 用户定，2026-12-01 修）。
 *
 * 源头一条记录可能列了多个短语，用 `;` 或 `,` 分隔。
 *   `;` 是**强分隔符**：`leaf flutter; feather flutter`（256 行里 249 行拆开，5 条
 *   「可疑」其实全是合法多项）⇒ 见到就拆。
 *   `,` 同时用来分隔**句子分句**和**介词宾语列表**：
 *       `as you sow, so shall you reap`（谚语）
 *       `abdication of the throne, government, power, authority`（拆开就丢了「abdication of」）
 *   2026-12-01 实测纯逗号行 215 条里有 25 条会被拆成残片 ⇒ 只有
 *   `enCollocIsParallelList()` 认定的**平行列表**才拆，句末是 `. ! ?` 的一律不拆。
 *
 * 中文按 `；，、` 拆，**段数对得上才配对**；对不上就整条保留原样，不硬配（免得张冠李戴）。
 * ⚠️ 导出是给展示闸 F6 用的：闸拿同一个函数算「页面应该出现哪几条」，对不上就红。
 */
/**
 * 2026-12-03（用户定）：搭配里的 `/` 统一成**前后各一个空格** ——
 * 源头有的写 `take cover/shelter/refuge`、有的写 `take her pulse / temperature`，
 * 同页两条挨着显示，斜杠距离不一致。只改展示，不动数据；中文侧不处理。
 * 🔴 2026-12-07：提到模块级并导出 —— F6 闸必须用**同一个归一化**算期望值，
 * 否则页面按 ` / ` 印、闸按原文比，三条真数据被报成「拆分对不上」。
 */
export const normCollocSlash = (s: string) => s.replace(/\s*\/\s*/g, ' / ');

export function splitColloc(text: string, zh: string | null): { text: string; zh: string | null }[] {
  let ts = text.split(/\s*[;；]\s*/).map((t) => t.trim()).filter(Boolean);
  if (ts.length <= 1) {
    const cs = text.split(/\s*[,，]\s*/).map((t) => t.trim()).filter(Boolean);
    ts = cs.length > 1 && !/[.!?]\s*$/.test(text) && enCollocIsParallelList(cs) ? cs : [];
  }
  if (ts.length <= 1) return [{ text, zh }];
  const zs = (zh ?? '').split(/\s*[；;，、]\s*/).map((t) => t.trim()).filter(Boolean);
  if (zs.length !== ts.length) return [{ text, zh }];
  return ts.map((t, i) => ({ text: t, zh: zs[i] ?? null }));
}

export function EnglishEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: EnEntry; speakLocale: string; onWord: (w: string) => void;
  speak: (word: string, locale: string) => void;
  onPhrase?: (text: string) => void;
}) {
  const r = entry.rulers;
  // 2026-12-01（用户定）：ECDICT 的「暂无…释义」不是释义。`paternate` 只有这一句，
  //   却被印成「释义（共 1 条）」+ 那句占位符，读起来像它有一条意思是「暂无释义」。
  //   ⇒ 占位符不当中文；只剩占位符（没有英文定义/例句/关系/异体）的义项不算可读义项，
  //     计数、分组、渲染一律用 `readableSenses`（全库 10 个词条）。
  //   ⚠️ 判据在 `dict-labels` 的 `enSenseIsReadable()`，契约闸 A1/A2/A5 共用同一份。
  const readableSenses = entry.senses.filter(enSenseIsReadable);
  // 2026-12-02（用户定）：**「仅显示释义 / 全部信息」** 主开关（只做 en）。
  //   仅释义时藏：英文释义、义项关系、异体、例句、搭配、词形、词源、词条级关系；
  //   保留：词头、音标、词性分组、中文释义、徽标、义项序号/条数。
  //   「隐藏例句」降为它的子开关：仅释义时置灰，切回全部信息恢复原来的例句状态。
  //   ⚠️ 与例句开关同一套机制：body 类 + localStorage，视觉开关不重渲染。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-en-minimal') === '1'; } catch { return false; }
  });
  // ⚠️ 没有可读义项时**不挂类**：那时「释义」区不渲染，开关也不存在，
  //    挂了类会把这个页面的词形/关系藏掉却没有恢复入口（208,181 个空页面）。
  const applyMinimal = minimal && readableSenses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('en-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-en-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => { document.body.classList.remove('en-minimal'); document.body.classList.remove('lang-minimal'); };
  }, [applyMinimal, minimal]);
  // 2026-12-02（用户定）：**有 kaikki 数据就不用 ECDICT**。
  //   用户原话：「只有当这个单词没有任何来自 kaikki 的数据时，我才会采用 ECDICT 的数据」。
  //   ⇒ 判据：只要有任何一条义项带英文定义（`en-edition` 是英文 gloss 的唯一来源），
  //     旧词典层整块不显示 —— 中文由 `model:def`（翻译批次）或指针模板提供。
  //   实测：en 有 1,956 个词条既有 kaikki 义项又有已发布的 ECDICT；
  //         只有 390 个词条完全没有 kaikki（连词源/音标都没有），那批继续用 ECDICT。
  const legacyText = entry.legacy?.text ?? '';
  const legacyHasZh = readableSenses.some((s) => s.zh && !enIsPlaceholderGloss(s.zh));
  const hasKaikki = entry.senses.some((s) => !!s.en);
  const showLegacyBoard = !!entry.legacy && !enIsPlaceholderGloss(legacyText)
    && !legacyHasZh && !hasKaikki;
  // 2026-12-02（用户定）：词头吸顶但**实测高度 ≥140px 就不吸顶**。
  //   长词头（126 字符手机 292px）与音标行太多都会触发；桌面 46 字符只有 73px，
  //   照常吸顶。判据用**渲染出来的高度**，不用词长代理 —— 同样的词长在不同
  //   视口下占的屏不一样（46 字符：桌面 73px / 手机 140px）。
  const headerRef = useRef<HTMLElement | null>(null);
  const [tallHeader, setTallHeader] = useState(false);
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => setTallHeader(el.getBoundingClientRect().height >= 140);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 🔴 B33（2026-11-17 用户定）：考纲标签（中考/高考/四级/六级/考研/托福/雅思/GRE）
  //    **整类不上页面** —— 与柯林斯星级／Oxford 3000 同一个理由：经 ECDICT 转手，
  //    且只有英语有。数据留在库里与接口上当内部尺子，这里只是不渲染。
  //    契约闸 C1 已翻面锁「页面不许出现考纲标签」。
  // ⚠️ **类名一律用共用的那一套**（`.sense-*` / `.rel-*` / `.example-*` / `.exchange-*`）。
  //    我第一版发明了 13 个 `en-*` 类名 —— **`styles.css` 里一条都没有**，
  //    页面能渲染但完全没有样式；而且 `layout-probe` 数的是 `class="rel-row"`，
  //    自造类名让它把 `cat` 的关系数成 **0 行**。
  //    `[[dict-labels-package]]` 那条的同源教训：**共用件已经有的，别另起炉灶。**
  // 🔴 读音按地区分组：`uk`/`us` 是读者要的两档，其余（au/ca/nz/…）并成一档，
  //    **判不出地区的（region=null）单列**，不塞进英式或美式 —— 那是造事实。
  // 🔴 2026-11-30：**地区有时只写在源头 tags 里**（`Philippines` / `Northumbria` …），
  //    服务层把它算成 `regionLabel`。分组键：国家码优先，其次 `tag:地区标签`，
  //    两者都没有才是「未标注」—— 原来这批全被印成「未标注」。
  const keyOf = (r: EnReading) => r.region ?? (r.regionLabel ? `tag:${r.regionLabel}` : '');
  const byRegion = new Map<string, EnReading[]>();
  for (const rd of entry.readings) {
    const k = keyOf(rd);
    const a = byRegion.get(k) ?? []; a.push(rd); byRegion.set(k, a);
  }
  const order = ['uk', 'us', 'au', 'ca', 'nz', 'ie', 'in', 'gb-sct', 'gb-wls', 'za', ''];
  // 标签地区（`tag:` 前缀）排在已知国家码之后、「未标注」之前。
  const regionRank = (k: string) => {
    const i = order.indexOf(k);
    return i >= 0 ? i : order.length - 1.5;
  };
  const regions = [...byRegion.keys()].sort((a, b) => regionRank(a) - regionRank(b));
  /** 主读音行只放「有地区」的组；「其他地区」整组收进下面的「更多读音」。 */
  const mainRegions = regions.filter((k) => k !== '');
  const regionLabelOf = (k: string) =>
    k === '' ? '其他地区' : k.startsWith('tag:')
      ? (EN_PRON_TAG_REGION_LABELS[k.slice(4)] ?? k.slice(4))
      : (EN_REGION_LABELS[k] ?? k);
  // 🔴 2026-11-30（用户定）：**只给「语音包真的支持」的地区出按钮。**
  //    不支持的地区（本机 ca / nz）、没有独立语音的地区（gb-sct / gb-wls）、
  //    以及「未标注」，一律只显示音标、不给 🔊 —— 原来它们全部落到默认音（美音），
  //    按钮写着「苏格兰」却读标准英音，是「错比缺更伤权威」的同一形状。
  //    `voiceLangs === null`（SSR/首帧）时按「有」处理，避免与 hydration 打架；
  //    「未标注」无论如何都不出按钮（它没有可对应的语音）。
  const ownLocaleOf = (reg: string) => (reg ? EN_REGION_LOCALE[reg] : undefined);
  const voiceLangs = useVoiceLocales();
  // 🔴 2026-11-30（用户定）：**本机读不出来的地区也整组进「更多」** ——
  //    主行只留能播的地区（英/美/澳/印/爱/南非…），新西兰、苏格兰、威尔士、
  //    菲律宾、诺森布里亚这些「有音标但没有语音包」的，不该和能播的挤在一排。
  const isSpeakable = (k: string) => {
    const own = ownLocaleOf(k);
    return !!own && (!voiceLangs || voiceLangs.has(own.toLowerCase()));
  };
  const speakableRegions = mainRegions.filter(isSpeakable);
  const quietRegions = mainRegions.filter((k) => !isSpeakable(k));
  // 2026-11-25：**同一地区、同一记法（notation）下只差音节分隔点 `.` 的行是同一条读音。**
  // 主读音用服务层排在第一的那条；另一条（自产 `en-selfgen`）不再算「另一种记法」。
  // `meaning` 的英式 `/ˈmiː.nɪŋ/`（源头）与 `/ˈmiːnɪŋ/`（自产）只差点，读者看到
  // 「另有 1 种记法」点开却是一条同样的音 —— 那不是信息，是形式差异。
  // ⚠️ **只折点，不折重音/长短/元音**：不同记法（phonemic / narrow）或真的不同音素仍分开。
  const distinctReadings = (reg: string) => {
    const seen = new Set<string>();
    const out: EnReading[] = [];
    for (const r of byRegion.get(reg) ?? []) {
      const k = `${r.notation}\u0000${r.ipa.replace(/\./g, '')}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r);
    }
    return out;
  };
  // 定界符按 notation：窄式 [...], 音位 /.../, 裸串不加。
  const enIpa = (r: EnReading) =>
    r.notation === 'narrow' ? `[${r.ipa}]` : r.notation === 'phonemic' ? `/${r.ipa}/` : r.ipa;
  // 2026-11-30（用户定）：「更多 N」放在音标行末尾、跟「近义词」一样行内；
  //   计数＝无语音地区整组 + 可播地区第 4 条起 + 其他地区。
  const unlabeledReadings = byRegion.get('') ? distinctReadings('') : [];
  const hiddenPronCount =
    quietRegions.reduce((n, k) => n + distinctReadings(k).length, 0)
    + speakableRegions.reduce((n, k) => n + Math.max(0, distinctReadings(k).length - 3), 0)
    + unlabeledReadings.length;
  // 分组结果要在两处用到（组标题、以及"是不是唯一一组"），先算一次。
  // 2026-12-08（用户定 B）：先把同一词源的义项聚拢，再按相邻分组 ——
  //   否则词源 ① 被别的词源隔开时会切成两个块、各印一次该支总数（en `netty`）。
  const senseGroups = groupEnSenses(sensesByEtymFirstSeen(readableSenses));
  // 2026-12-02（用户定 B）：多词源词条（全库 11,085 个）按**词源**把相邻的词性组
  //   包成一块，左侧一根 1px 淡竖线 —— 让「词源 ①」和它下面的名词/动词义项在视觉上
  //   连起来。单源词条不进这个类，页面一个像素都不变。
  const etymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof senseGroups)[number]; gi: number }[];
  }[] = [];
  senseGroups.forEach((grp, gi) => {
    const last = etymRuns[etymRuns.length - 1];
    if (!last || last.key !== grp.etym) etymRuns.push({ start: gi, key: grp.etym, groups: [] });
    etymRuns[etymRuns.length - 1].groups.push({ grp, gi });
  });
  // 2026-12-01（用户定）：搭配的「↗」跳到它所属的那条义项。义项 `<li>` 上有
  //   `id="sense-<id>"`，只加属性、不加任何视觉元素；滚到中间并短暂高亮。
  // 2026-12-09：跳转逻辑抽到 `useSenseJump`（en/es/it/fr 共用）。
  // 2026-11-30（用户定）：带 `collocation` 标签的例句不进普通例句区。
  // 2026-12-11（P2）：多词表达**直接读 `phrase` 表**（A 已按 splitColloc 拆分、
  //   `/` 已归一后入表；C 把 7,679 条短语词条连到组成词）。
  const isColloc = (x: EnExample) => (x.tags ?? '').split('|').includes('collocation');
  const phraseItems = entry.collocations;
  // 词源编号：**按出场顺序重排**，理由见 `etymOrder()`（两个来源的编号不同源）。
  const enEtymOrder = etymOrder(senseGroups);
  // 2026-11-30（用户定）：每个词源分支下有多少条义项 —— 给词源标题用。
  const senseCountByEtym = new Map<string, number>();
  for (const g of senseGroups) {
    if (!g.etym) continue;
    senseCountByEtym.set(g.etym, (senseCountByEtym.get(g.etym) ?? 0) + g.senses.length);
  }
  // 2026-12-09（fr 同款）：有正文、无义项的词源也参与编号（「词源 ② · 0 条」）。
  const enOrphanEtymKeys = filterOrphanEtymKeys(
    Object.keys(entry.etymologyTexts ?? {})
      .filter((k) => !senseCountByEtym.has(k)
        && !!etymologyDisplay(entry.etymologyTexts?.[k])).sort(), enEtymOrder);
  for (const k of enOrphanEtymKeys) senseCountByEtym.set(k, 0);
  const enEtymOrderAll = new Map(enEtymOrder);
  for (const k of enOrphanEtymKeys) enEtymOrderAll.set(k, enEtymOrderAll.size + 1);
  // 2026-12-09（fr 同款）：无义词源 runs + 渲染顺序 = 有义项 → 无义项(0 条) → 词源 #。
  const enOrphanRuns: typeof etymRuns = enOrphanEtymKeys.map((k, i) => ({
    start: senseGroups.length + i, key: k, groups: [],
  }));
  const enEtymRunsAll = [
    ...etymRuns.filter((r) => r.key !== null),
    ...enOrphanRuns,
    ...etymRuns.filter((r) => r.key === null),
  ];
  // 2026-11-30（用户定）：释义标题的汇总 —— 总数 + 各词源分支的条数。
  //   ≤3 支逐个列（`a` 这种 11 支的词会列出十一段，比正文还长 ⇒ 只报支数）。
  // 2026-12-04（与 es 同规则）：ECDICT 义项没有词源键，按「下一支词源」编号。
  const enUnlabeled = readableSenses.filter((s) => !s.etymKey).length;
  const enNoEtym = readableSenses.length > 0
    && new Set(readableSenses.map((s) => s.etymKey ?? null)).size <= 1
    && !Object.values(entry.etymologyTexts ?? {}).some((t) => !!etymologyDisplay(t));
  const enHasUnlabeled = enUnlabeled > 0 && enUnlabeled < readableSenses.length;
  const etymologySummary = (() => {
    const n = readableSenses.length;
    const parts = [...senseCountByEtym.entries()]
      .sort((a, b) => (enEtymOrder.get(a[0]) ?? 99) - (enEtymOrder.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    const tail = (enUnlabeled > 0 && senseCountByEtym.size > 0)
      ? <> · 词源 {hash} {enUnlabeled}</> : null;
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(enEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  // 🔴 2026-11-25（用户两次指正）：**`formOf` 是变形层的指针，和义项层的
  //   `template:form_of` 说明是同一个事实。** `meaning` 的「mean 的现在分词」在词源 ②
  //   已经是义项；`cats` 的「cat 的复数 / 第三人称单数」也已经是两条义项。
  //   ⇒ 顶层不再重复「的{label}」，只保留**跳转用**的「所属词条」链接；
  //     只有变形层有、义项层没有这条说明时，才补上 label（否则信息丢失）。
  const hasFormOfSense = readableSenses.some((s) => s.src === 'template:form_of');
  const formBases = !entry.isLemma
    ? [...new Map(entry.formOf.map((f) => [f.base, f])).values()]
    : [];
  // 2026-12-01（用户定）：**同一词形只印一次**，多个语法标签并成一条。
  //   `inflection` 是按「词形 × 语法标签」存行的，同一个词形会重复：
  //     `be`    38 条 → 20 个不同词形（`are` 5 条、`was` 5 条、`were` 3 条）
  //     `measle` 3 条 → 全是 `measles`
  //   原来逐行渲染，读者看到的是「is 第三人称单数现在时 is 方言现在时」，
  //   看不出它们是同一个词形的两种说法（2.7% 的词条有同形重复，且集中在前 1000 高频词）。
  //   排序两处，都只排不藏：
  //     ① 词形内：不带「古体/废弃/罕用/非标准/方言…」限定词的标签在前；
  //     ② 词形间：只要有一个标准标签就算标准词形，排在只有非标准标签的词形前面 ——
  //        否则 `am/is/are/was/were/been/being` 会被一串方言形式挤到后面。
  const formRows = (() => {
    const byForm = new Map<string, { label: string; marked: boolean; i: number }[]>();
    entry.forms.forEach((f, i) => {
      const arr = byForm.get(f.form) ?? [];
      if (f.label && !arr.some((x) => x.label === f.label)) {
        arr.push({ label: f.label, marked: enFormLabelMarked(f.label), i });
      }
      byForm.set(f.form, arr);
    });
    return [...byForm.entries()]
      .map(([form, labels], row) => ({
        form,
        row,
        marked: labels.length > 0 && labels.every((x) => x.marked),
        labels: labels
          .sort((a, b) => Number(a.marked) - Number(b.marked) || a.i - b.i)
          .map((x) => x.label),
      }))
      .sort((a, b) => Number(a.marked) - Number(b.marked) || a.row - b.row);
  })();
  // 2026-11-17：长义项组默认只露前 SENSE_PREVIEW 条，其余可展开（不是死胡同）。
  const [openSenseGroups, setOpenSenseGroups] = useState<Record<number, boolean>>({});
  const jumpToSense = useSenseJump(senseGroups, setOpenSenseGroups);
  const [openMorePron, setOpenMorePron] = useState(false);
  const moreShown = openMorePron || expandAll();
  const [openExamples, setOpenExamples] = useState<Record<string, boolean>>({});

  return (
    <article className="entry-detail">
      <header ref={headerRef} className={`entry-header${tallHeader ? ' entry-header-tall' : ''}`}>
        <h2 className="entry-word">{entry.word}</h2>
        {/* 🔴 B33（2026-11-13 用户定）：柯林斯星级／Oxford 3000 **不上页面**。两样都经 ECDICT
            转手、源自柯林斯与牛津的专有词表，名字本身是商标；ECDICT 的 MIT 管不到上游。
            数据留在库里当内部尺子（同 ja `core_level`），接口也不返回 —— 契约闸 C2 锁。
            🔴 B33（2026-11-17 用户定）：考纲标签（托福/雅思/GRE/考研…）同样整类不上页面，
            理由与上一行相同 —— 来自 ECDICT，且只有英语有。契约闸 C1 已翻面。
            🔴 2026-11-26（用户问「cats 页这里为什么还有『变形』两个字」）：
            `!isLemma` 的「变形」徽标已删。它是个**空标签** —— 不说是谁的变形、也不说是什么
            形式，而具体归属已由下方「词形」板块的「所属词条 cat」承担。
            更要紧的是它在 **94,760 个没有 `inflection` 记录的非词元页**（15.8%）上印出的是
            错信息：`'re`、`-ceive`、`"R" slurs` 这类被 ECDICT 标成 `is_lemma=0` 的条目
            也会挂一个「变形」。**错比缺更伤权威**（`dict-framework-doc`）。 */}
      </header>

      {/* 2026-12-01（用户定）：只剩 ECDICT 占位符的词条（`paternate` 等 10 个）——
          以前会印「释义（共 1 条）」+「暂无对应参考释义」。现在占位符不算义项，
          这一行把 2026-11-17 定的「页面上明说」真正落下来，而不是留一片空白。 */}
      {readableSenses.length === 0 && enOrphanEtymKeys.length === 0
        && (!entry.legacy || enIsPlaceholderGloss(entry.legacy.text)) && (
        <p className="detail-blank">暂无可发布的释义</p>
      )}

      {/* 🔴🔴 **2026-09-10：不折叠，一个地区有几种读法就印几种。**
          原来每个地区只印第一条，其余压成一个 `+N` 徽标 —— 用户看 `curious` 页问
          「音标里的 +2、+3 是什么意思？」。三个问题叠在一起：
            ① `+N` 是个**死胡同**：既说不清是什么，也没有任何办法看到它折起来的东西。
            ② **印出来的那一条是任意的**：`readings` 的排序是
               `ORDER BY (region IS NULL), region, notation, ipa` ＝ **按 IPA 字符串字母序**，
               而 `pronunciation.is_primary` 全库 498,477 行**都是 0**（阶段 4 建了列没填，
               记在账上的未修项）。`curious` 英式三条里印出来的 `/ˈkjɵːɹɪjəs/` 是个边缘转写，
               最常见的 `/ˈkjʊəriəs/` 反而被折进了 `+2`。
               ⇒ **在没有"主读音"这个事实之前，把其中一条摆成唯一的那条就是造事实。**
               ✅ 2026-11-02（§16.7①）`is_primary` 已填（源头列在第一位的那条），服务层改按「主读音在前、其余源头顺序」排 ——
                  每个地区第一条可点的现在是源头的首选读音（`curious` 英式 → `/ˈkjʊə.ɹi.əs/`）。仍然**全部印出**，不折叠。
            ③ 用户 2026-09-10 定的规矩：「**不要擅自折叠信息**，只有展示了全部信息，
               我才能从全貌判断思考如何优化」。
          实测代价可接受：（词形×地区）分组里 **78.60% 只有 1 条**、16.95% 有 2 条，
          3 条以上只占 **4.45%**。
          ⚠️ 按 `ipa` 去重再印 —— 同一个音因 `notation` 不同存了两行时，
             印两遍 `/x/ /x/` 是噪声（de 的读音区刚犯过同一个错）。
          ⚠️ 第一条可点（朗读），其余是 `.phonetic-alt` 静态展示，与 it/es 同一个类名。 */}
      {regions.length > 0 && (
        <>
          {/* 2026-11-25（产品层）：**主读音一行，其他记法另起一行。**
              原来每个地区的主读音后面紧跟着它的「+N 种记法」和展开后的备选，
              一行里交替出现「英 /a/ 美 /b/ 澳 /c/ +1 种记法 /d/ +7 种记法」——
              读者分不清哪些是地区主读、哪些是备选。现在主读永远是一行，
              备选按地区另起一行，带「英另有 N 种」的上下文。 */}
          <div className="phonetic-row">
            {speakableRegions.map((reg) => {
              // 地区为空的读音（源头没标地区）在主读行里**必须有自己的名字**——
              // 一排「英／美／澳／（空白）」里那个空白胶囊，读者不知道它是什么。
              const label = reg ? regionLabelOf(reg) : '未标注';
              const readings = distinctReadings(reg);
              // 2026-11-25（用户定）：**同一地区的几种记法放进同一个按钮里**。
              // 按钮的动作是「播放这个地区的发音」，几种记法只是它的写法；
              // 拆成「主读音按钮 + 另有 N 种记法」会让读者以为它们是分开的音频。
              // ⚠️ 超过 3 种才退回「按钮只放主读音 + 下面展开」——
              //   否则一个地区 7 种记法会把按钮撑成一块多行砖。
              // 2026-11-30（用户定）：每组**最多 3 种**进按钮；第 4 种起与「其他地区」
              // 全部收进下方的「更多读音」，点开才展示。
              const inButton = readings.slice(0, 3);
              // 只有「这个地区自己有语音」才给按钮（见 `EN_REGION_LOCALE` 的注释）。
              const ownLocale = ownLocaleOf(reg);
              const canSpeak = !!ownLocale && (!voiceLangs || voiceLangs.has(ownLocale.toLowerCase()));
              const body = (
                <>
                  <span className="phonetic-label">{label}</span>
                  <span className="phonetic-value">
                    {inButton.map((r, i) => (
                      <Fragment key={`${reg}|${r.notation}|${r.ipa}`}>
                        {i > 0 && <span className="phonetic-sep">·</span>}
                        {enIpa(r)}
                      </Fragment>
                    ))}
                  </span>
                </>
              );
              if (!canSpeak) {
                return (
                  <span className="phonetic-btn is-static" key={reg || '_'}
                        title={reg
                          ? '暂无音源'
                          : '暂无音源'}>
                    {body}
                  </span>
                );
              }
              return (
                <button className="phonetic-btn" type="button" key={reg || '_'}
                        onClick={() => speak(entry.word, ownLocale!)}
                        title="播放语音">
                  {body}
                  <SpeakerIcon />
                </button>
              );
            })}
            {/* 兜底：主行里一条能播的都没有时（只有「其他地区」，或只有无语音包的地区），
                静态印出第一条 —— 否则音标区只剩一个「更多」链接。 */}
            {speakableRegions.length === 0 && (() => {
              const k = mainRegions[0] ?? '';
              const rd = distinctReadings(k)[0];
              if (!rd) return null;
              return (
                <span className="phonetic-btn is-static" key="_first-quiet"
                      title="暂无音源">
                  <span className="phonetic-label">{regionLabelOf(k)}</span>
                  <span className="phonetic-value">{enIpa(rd)}</span>
                </span>
              );
            })()}
            {/* 🔴 2026-11-30（用户定）：展开的记法**直接追加在音标行里**，
                与释义里近义词的「再显示 N 个」是同一种行为 —— 原位追加、自然换行，
                不是另起一块。 */}
            {hiddenPronCount > 0 && moreShown && (
              <>
                {quietRegions.map((k) => {
                  const all = distinctReadings(k);
                  if (!all.length) return null;
                  return (
                    <span className="phonetic-more-row" key={k}>
                      <span className="phonetic-more-label">{regionLabelOf(k)}</span>
                      <span className="phonetic-more-values">
                        {all.map((r, i) => (
                          <Fragment key={`${k}|${r.notation}|${r.ipa}`}>
                            {/* 点由 CSS `::after` 生成（见 `.phonetic-more-values`），不占独立元素。 */}
                            <span className="phonetic-value">{enIpa(r)}</span>
                          </Fragment>
                        ))}
                      </span>
                    </span>
                  );
                })}
                {speakableRegions.map((k) => {
                  const rest = distinctReadings(k).slice(3);
                  if (!rest.length) return null;
                  return (
                    <span className="phonetic-more-row" key={k}>
                      <span className="phonetic-more-label">{regionLabelOf(k)}</span>
                      <span className="phonetic-more-values">
                        {rest.map((r, i) => (
                          <Fragment key={`${k}|${r.notation}|${r.ipa}`}>
                            {/* 点由 CSS `::after` 生成（见 `.phonetic-more-values`），不占独立元素。 */}
                            <span className="phonetic-value">{enIpa(r)}</span>
                          </Fragment>
                        ))}
                      </span>
                    </span>
                  );
                })}
                {unlabeledReadings.length > 0 && (
                  <span className="phonetic-more-row">
                    <span className="phonetic-more-label">其他地区</span>
                    <span className="phonetic-more-values">
                      {unlabeledReadings.map((r, i) => (
                        <Fragment key={`u|${r.notation}|${r.ipa}`}>
                          {/* 点由 CSS `::after` 生成（见 `.phonetic-more-values`），不占独立元素。 */}
                          <span className="phonetic-value">{enIpa(r)}</span>
                        </Fragment>
                      ))}
                    </span>
                  </span>
                )}
              </>
            )}
            {/* 「更多 N / 收起」是纯文字，放在所有音标数据之后（与「再显示 N 个」同一档次）。 */}
            {hiddenPronCount > 0 && !expandAll() && (
              <button className="phonetic-more-btn" type="button"
                      onClick={() => setOpenMorePron((v) => !v)}>
                {moreShown ? '收起' : `更多 (${hiddenPronCount})`}
              </button>
            )}
          </div>
        </>
      )}

      {/* 🔴🔴 **2026-09-10 从页尾挪上来，并换成共用的 `HumanAudioRow`。**
          pt **2026-08-31 就修过这一条**（用户当时问「真人发音怎么跑到下面去了？」），
          注释原话：「发音是读音的一部分，该紧跟音标 —— 原来它排在『搭配 / 固定短语』后面」。
          es/it/fr/pt 四门早就用 `HumanAudioRow`，**en 和 de 一直停在 pt 修之前那个样子**：
          页尾一个 `<h3>真人发音</h3>` + 一排裸 `<audio controls>`。
          ⭐ 换过来白拿三样：内联小按钮／带录音人与地区来源／**死链自动回退 TTS**
             —— 裸 `<audio>` 碰上死链是**静默变哑**，而 dump 里的音频 URL 约 10% 是死链。
          ⭐ 限量规则（每地区最多 2 条、总数封顶 6）由 `capAudios` 一处说了算，闸 import 它。
          🔴 这是同一处「漏抄共用件」的第五次（es/it → fr → pt → en/de），
             `[[fix-regression-and-gate]]`：修复只落在发现它的那一门语言里，等于没做成机制。 */}
      <HumanAudioRow
        audios={entry.audio}
        word={entry.word}
        fallback={() => speak(entry.word, speakLocale)}
        regionLabel={(r) => EN_REGION_LABELS[r] ?? r}
      />
      {readableSenses.length > 0 && (
        <section className={`entry-section entry-senses en-senses${etymRuns.length > 1 ? ' multi-etym en-multi-etym' : ''}`}>
          <h3>释义<span className="section-count">（{etymologySummary}）</span>
            <button className="examples-toggle" type="button"
                    aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
              {minimal ? '全部信息' : '仅显示释义'}
            </button>
            <ExamplesToggle disabled={minimal} />
          </h3>
          {/* 🔴🔴 **2026-09-09 改：按词性分组，与另外五门统一。**
              用户点出「es 的释义先按名词/动词分类，英语不是这样，德语好像也不一样」。
              en 原来把词性当成**逐条的行内徽标**，`butterfly` 于是连印 8 个 `n`：
                 改前                       改后
                 n                          名词
                 蝴蝶                        1. 蝴蝶
                 n 定语用法                   2. [医] 蝶形胶布
                 [医]蝶形胶布                 3. [泳] 蝶泳
                 n                           …
                 [泳]蝶泳
              两处不一致，都是**漏抄共用件**，不是 en 有意从简：
                ① 没分组     —— es/it/fr/pt/de 五门全有 `pos-group` + `pos-group-label`
                ② 印的是原码 —— 直接印 `s.pos` 的 `n`/`name`，而共用的 `posLabel()`
                                （`dict-labels` 的 `POS_LABELS`）**26 种取值一个不缺**，
                                我核过：en 的 27 种 pos 里除 null 外全部命中。
              `[[dict-labels-package]]`／`[[refactor-mindset-code-quality]]`：
              **共用件已经有的，别另起炉灶，也别不抄。** */}
          {enEtymRunsAll.map((run, runIdx) => (
          <div className={etymGroupClass(entry, enEtymRunsAll, runIdx, senseCountByEtym.size > 0, enNoEtym)} key={run.start}>
            {run.groups.length === 0 ? (
              <>
                {/* 无义词源：正常一支编号（「词源 ② · 0 条」）+ 正文 +「暂无对应义项」。 */}
                <EtymBlock groups={[{ etym: run.key }]} i={0} order={enEtymOrderAll}
                    texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                    countByEtym={senseCountByEtym}
                    forceHead={!(enEtymOrder.size === 0 && enOrphanEtymKeys.length === 1)} />
                <div className="etym-orphan-note">暂无对应义项</div>
              </>
            ) : (
              <>
            {/* 🔴 词源分隔（2026-09-12）。用户看 `gore` 问「为什么有两轮名词/动词」——
                数据没错，`gore` 是**三个不同词源的同形词**（血/污物、用角刺戳、三角形
                地块），kaikki 按词源分块。**缺的是页面从来没说过这件事**：
                读者看到「名词…动词…名词…动词」只会以为是 bug。
                2026-09-14 接上正文（`en/pipeline/ingest_etymology.py` 493,490 条）；
                2026-10-27 B18：单词源的词以前一个字都不印，见 `EtymBlock`。
                2026-12-02（用户定 B）：多词源时按词源把相邻词性组包成 `.etym-group`，
                左侧一根 1px 淡竖线（见 `.en-multi-etym`）；单源词条不加类、不变化。 */}
            {enNoEtym
              ? runIdx === 0 && <NoEtymologyBranch />
              : <EtymBlock groups={senseGroups} i={run.start} order={enEtymOrderAll}
                  texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                  countByEtym={senseCountByEtym} forceHead={enHasUnlabeled} />}
            {/* 2026-12-04（与 es 同规则）：无词源义项编成「词源 N」并加说明。 */}
            {run.key === null && senseCountByEtym.size > 0 && (() => {
              const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
              return (
                <>
                  <div className="etym-label etym-unlabeled">
                    词源 <span className="etym-hash">？</span>
                    <span className="etym-count"> · {n} 条</span>
                  </div>
                  <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                </>
              );
            })()}
            {run.groups.map(({ grp, gi }) => (
          <div className="pos-group" key={gi}>
            {/* 🔴 **无词性的组，只要它不是唯一的一组，就必须自己说出来。**
                en 有 **223 万条**义项 `pos` 为空（老词典层只有 14.95% 带词性），
                其中 **34,762 个词**是「有的有、有的没有」（0.91%）。这些词里，
                无标题的组紧跟在有标题的组后面，读者会顺着上一个标题读下去：
                  giffen   专名 ─ 吉芬
                           （无标题）─ 低质商品   ← 那是经济学的吉芬商品，不是人名
                ⚠️ 这正是我刚在**数据层**修掉的「专名标记传播」（见 EN_PLAN §15.3），
                   展示层不说话就会把它**原样重造一遍**。
                ⚠️ 唯一一组时不加标题 —— 老词典层绝大多数词是这样，
                   给两百多万条统一印「未标注词性」是加噪声不是加信息。
                （es 73 个词、it 1,455 个词也是这个形状，同一处待办。） */}
            {grp.pos
              ? <div className="pos-group-label">{posLabel(grp.pos)}</div>
              : senseGroups.length > 1
                && <div className="pos-group-label pos-group-unset">未标注词性</div>}
          <ol className="sense-list en-sense-list">
            {(openSenseGroups[gi] || expandAll() ? grp.senses : grp.senses.slice(0, SENSE_PREVIEW)).map((s) => {
              /* ⚠️ topic 桶**按来源分**（2026-09-09 改）：
                   · kaikki 的 topic 是上千种英文 slug（`natural-sciences`），
                     没有映射表 ⇒ 有意不显示（见 dict-labels/src/en.ts）；
                   · 老词典层的是中文短码（`计`／`医`／`化`），**自解释、读者要的**
                     —— 藏掉它等于把 68 万条已经有的学科信息扔了。
                 🔴 判据用**来源**不用「是不是中文」：后者是形式代理，
                   源头哪天给了中文 slug 就会误判。 */
              /* 🔴 **按映射后的文字去重**，不按 (kind,value) 去重。
                   同一个概念在库里有两种写法（kaikki 的 `US` / ECDICT 的 `美国`，
                   kaikki 自己也会同时给 `UK`+`British`+`Britain`），
                   `en.ts` 2026-09-15 把它们全收敛到同一个中文 ——
                   不在这里去重，读者就会看见「美国 美国」「英国 英国 英国」。
                   ⚠️ 去重的对象是**印出来的字**：`Early`+`Modern` 映成两个不同的
                      词（早期/现代英语），该留两个就留两个。 */
              const topicVals = s.tags.filter((t) => t.kind === 'topic').map((t) => t.value);
              const topics = s.src === 'ecdict'
                ? topicVals                       // ECDICT 的是中文短码（计/医/化），单层，自解释
                : enSenseTopics(topicVals);       // kaikki 的是英文 slug 链：折祖先 + 查中文
              // 2026-11-30（用户定）：徽标按 **kind 分色** —— 5 类 5 色。
              //   原来只有「学科」一个布尔，其余全灰 ⇒ 「可数」「正式」「美」长得一样。
              // 2026-12-03（用户定）：方位徽标带上**同义项里唯一的地区名** ——
              //   `US`+`Northeastern` 印成「美国东北部」，不再并排「美国 东北部」。
              //   地区不唯一（`UK`+`US` 同时标）或没有时不猜，保持「东北部」；
              //   复合地区名（`Southern-US`→「美国南部」）不当前缀 —— 免得出「美国南部南部」。
              const regionTags = s.tags.filter((t) => t.kind === 'region');
              const placeZh = [...new Set(regionTags
                .filter((t) => !EN_COMPASS_TAGS.has(t.value) && !EN_REGION_NON_PLACE.has(t.value))
                .map((t) => enLabel('region', t.value)))];
              const placePrefix = placeZh.length === 1 && !/部$/.test(placeZh[0]) ? placeZh[0] : null;
              const byText = new Map<string, string>();   // 印出来的字 → kind
              for (const t of topics) if (!byText.has(t)) byText.set(t, 'topic');
              for (const t of s.tags) {
                if (t.kind === 'topic') continue;
                const zh = enLabel(t.kind, t.value);
                if (placePrefix && t.kind === 'region') {
                  if (EN_COMPASS_TAGS.has(t.value)) {
                    const merged = placePrefix + zh;
                    if (!byText.has(merged)) byText.set(merged, 'region');
                    continue;
                  }
                  // 被方位吸收的地区徽标不再单独印一次。
                  if (!EN_REGION_NON_PLACE.has(t.value) && zh === placePrefix) continue;
                }
                if (!byText.has(zh)) byText.set(zh, t.kind);
              }
              const chips = [...byText].map(([text, kind]) => ({ text, kind }));
              // 2026-11-26（用户定 B）：每义项默认 **2** 条例句，其余可展开（3 条时引文已占不少版面）。
              const exKey = `${gi}-${s.id}`;
              const exOpen = !!openExamples[exKey];
              // 搭配类（`collocation`）不在这里 —— 它们进页面级的「搭配」区块。
              const exAll = s.examples.filter((x) => !(x.tags ?? '').split('|').includes('collocation'));
              const exShown = (exOpen || expandAll()) ? exAll : exAll.slice(0, 2);
              return (
              <li className="sense-item" id={`sense-${s.id}`} key={s.id}>
                {/* 🔴 徽标**跟在中文后面同一行**，与 es/it/fr/pt/de 一致
                    （`<div class="sense-zh">{中文}<SenseChips/></div>`）。
                    原来 en 把它单独放在中文**上面**的一个块级 div 里，于是
                      计
                      传真系统
                    印成两行，读者读不出这个「计」是在修饰下面那条。
                    ⚠️ 词性徽标已上移到分组标题，这里只剩逐条不同的语域/地区/学科标记。
                    ⚠️ `zh` 为空时（指针义项，3,360 条）也要把徽标印出来 ——
                       条件问的是「这一行有没有东西可印」，不是「有没有中文」。 */}
                {((s.zh && !enIsPlaceholderGloss(s.zh)) || chips.length > 0) && (
                  <div className="sense-zh">
                    {s.zh && !enIsPlaceholderGloss(s.zh) ? s.zh : null}
                    {chips.length > 0 && (
                      <span className="sense-chips">
                        {chips.map((c, i) => (
                          <span className={EN_TAG_CLASS[c.kind] ?? 'badge tag'} key={i}>{c.text}</span>
                        ))}
                      </span>
                    )}
                  </div>
                )}
                {/* 🔴 源语言行要带**认得出的语种徽标**（`.sense-src` + `.sense-src-lang`）。
                    这是 fr 2026-08-29 已经修过的同一个缺陷 —— 当时的注释写着
                    「es/it 早就有分色徽标，fr 是**漏抄**」，而 en 和 de 一直没跟上，
                    中文行与英文行同字号同颜色堆在一起，读者扫一眼分不清哪行是哪种语言。
                    ⇒ 这是**第三次**同形状。`[[fix-regression-and-gate]]`：
                       修复只落在发现它的那一门语言里，等于没做成机制。 */}
                {s.en && (
                  <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
                    <span className="sense-src-lang">EN</span><WikiText text={s.en} />
                  </ClampText>
                )}
                {s.altOf.length > 0 && (
                  <div className="sense-altof">
                    {/* 🔴 同上：**3,132 条义项有 ≥2 个异体目标**。 */}
                    异体：{s.altOf.map((a, i) => (
                      <span className="rel-item" key={i}>{i > 0 && '、'}{a.clickable
                          ? <a className="rel-link" href={`#${hashFor(a.target)}`}
                              onClick={(ev) => { ev.preventDefault(); onWord(a.target); }}>{a.target}</a>
                          : a.target}
                      </span>
                    ))}
                  </div>
                )}
                {/* 🔴🔴 **2026-09-10：不折叠。**原来是 `slice(0, 12)` 且**没有任何提示** ——
                    实测 8,989 组超限，**静默丢掉 323,151 个关系目标**。
                    比 `+N` 更坏：`+N` 至少说了"还有"，这里读者根本不知道自己没看全。
                    用户 2026-09-10：「不要擅自折叠信息，只有展示了全部信息，
                    我才能从全貌判断思考如何优化」。 */}
                {/* 2026-12-01（用户定）：关系组固定顺序 —— 近义/反义在前，
                    不再按源头出现顺序（`prostitute` 原来近义词排在最后）。 */}
                {[...s.relations].sort((a, b) => enRelationRank(a.kind) - enRelationRank(b.kind)).map((g) => (
                  <div className="rel-row en-rel-row" key={g.kind}>
                    <span className="rel-kind">{EN_RELATION_LABELS[g.kind] ?? g.kind}</span>
                    {/* 2026-12-02（用户定）：换行后的关系词**对齐第一个词**，不是对齐标签；
                        分隔点跟在词后（行末），不再出现在行首。见 `styles.css` `.en-rel-row`。 */}
                    <span className="en-rel-targets">
                      <RelationTargets targets={g.targets} onWord={onWord} />
                    </span>
                  </div>
                ))}
                {s.examples.length > 0 && (
                  <ul className="sense-example-list">
                    {/* 🔴 不折叠（同上）。原来 `slice(0, 4)`：21,314 条义项超限，
                        **静默折掉 51,402 句**，同样没有任何提示。 */}
                    {exShown.map((x, i) => (
                      <li className="sense-example" key={i} style={EXAMPLE_LINE_STYLE}>
                        {/* 🔴🔴 **出处在前、引文在后**（2026-09-09 外审改）。
                            原来的顺序是 引文→中文→出处，出处落在译文之后 ——
                            外审**三次独立读错**，都判成「出处混在例句前/顺序混乱/
                            张冠李戴」，因为读者无从判断那行出处属于上一条还是下一条。
                            维基词典自己的体例也是出处引出引文。
                            ⭐ 这条是**只有渲染成品才发现得了**的缺陷：
                            数据完全正确，`ref` 挂在对的那条例句上，闸永远绿。 */}
                        {/* 🔴🔴 **2026-09-10：类名全换。**用户：「例句的样式太丑了，
                            远不如 es 的样子」。原来用的是 `.example-chip` / `.example-label`
                            —— 那**根本不是例句样式**，是首页空状态「试试这些词」那排
                            药丸按钮和它的小标题：
                              .example-chip  药丸形 + 边框 + 阴影 + **hover 上浮**
                                             + `cursor: pointer` + **居中**
                              .example-label 12px **全大写 + 字距 0.06em**
                            于是 17 世纪的书证被渲染成一排可点的药丸，中文译文被渲染成小标题。
                            🔴 这比 PITFALLS I3「自造类名 = 页面没样式」**更坏**：
                               样式存在、页面不报错，只是语义完全对不上，
                               而任何「有没有渲染出来」的闸都是绿的。
                            ⇒ 改用 es/it/fr/pt 早就在用的 `.sense-example`
                               （左侧竖线 + 缩进）+ `.ex-en` / `.ex-zh` / `.ex-ref`。
                            ⚠️ `.ex-en` 是新加的，`styles.css` 里那条选择器要一起加 ——
                               fr/pt 的 `.ex-fr`/`.ex-pt` 就是「类名加了、样式没跟上」，
                               用户当时的原话是「这个页面排版很奇怪」。 */}
                        {/* 2026-11-30（用户定）：出处前用**破折号**引出（不用 from、不用中文
                            「出处」）。著作名不单独解析：`ref` 的著录格式有五种以上，强拆会标错。 */}
                        {/* B31：源头例句标签（搭配…）。键没映射就不印 —— 不拿英文键兜底（契约闸全值域查漏） */}
                        <div className="ex-en" lang="en"><WikiText text={x.text} />{x.tags ? x.tags.split('|').filter((t) => EN_EXAMPLE_TAG_LABELS[t]).map((t) => (
                          <span key={t} className="ex-chip">{EN_EXAMPLE_TAG_LABELS[t]}</span>)) : null}</div>
                        {/* 🔴 阶段 5e 之前 zh 一律为 null —— **例句照样显示**，不靠中文过滤 */}
                        {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                        {x.modern && <div className="ex-zh">今：{x.modern}</div>}
                        {/* 2026-11-30（用户定）：出处放在**最下面**，前面一个长破折号引出。
                            著作名不单独解析：`ref` 的著录格式有五种以上，强拆会标错。 */}
                        {enRefText(x.ref) && <div className="ex-ref"><span className="ex-ref-from">——</span> {enRefText(x.ref)}</div>}
                      </li>
                    ))}
                    {/* 🔴 2026-11-26：判据从 `> 3` 改 `> 2` —— 默认条数改成 2 之后，
                        恰好 3 条例句的义项会让第 3 条**永远看不到**（按钮不出现）。
                        改常量必须连相邻的判据一起查（`[[criteria-narrower-than-you-think]]`）。 */}
                    {exAll.length > 2 && (
                      <li className="sense-example">
                        <button className="rel-more ex-more" type="button"
                                onClick={() => setOpenExamples((v) => ({ ...v, [exKey]: !v[exKey] }))}>
                          {exOpen ? '收起' : `展开其余 ${exAll.length - 2} 条`}
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </li>
              );
            })}
            {grp.senses.length > SENSE_PREVIEW && (
              <li className="sense-more-row">
                {/* 2026-11-30（用户定）：编号 7 是**纯文本**（不链接），与上面义项的
                    编号同一列；只有「…展开剩余 N 条义项」是可点的链接。 */}
                {!openSenseGroups[gi] && (
                  <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                )}
                <button className="rel-more sense-more-btn" type="button"
                        onClick={() => setOpenSenseGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                  {openSenseGroups[gi]
                    ? '收起'
                    : `…展开剩余 ${grp.senses.length - SENSE_PREVIEW} 条义项`}
                </button>
              </li>
            )}
          </ol>
          </div>
          ))}
              </>
            )}
          </div>
          ))}
        </section>
      )}
      {/* 整页没有义项时，词源正文也按「词源 N · 0 条」显示，不再走独立 OrphanEtym。 */}
      {readableSenses.length === 0 && enOrphanEtymKeys.length > 0 && (
        <section className="entry-section entry-senses en-senses">
          <h3>释义<span className="section-count">（{etymologySummary}）</span></h3>
          {enOrphanEtymKeys.map((k, i) => (
            <div className={etymGroupClass(entry, enOrphanEtymKeys.map((key) => ({ key })), i, false, false)} key={k}>
              <EtymBlock groups={[{ etym: k }]} i={0} order={enEtymOrderAll}
                  texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                  countByEtym={senseCountByEtym}
                  forceHead={!(enEtymOrder.size === 0 && enOrphanEtymKeys.length === 1)} />
              <div className="etym-orphan-note">暂无对应义项</div>
            </div>
          ))}
        </section>
      )}

      {/* 🔴🔴 **六成的词只有这个**（`legacy_gloss`，2,419,312 个词形）。
          `senses` 空而这里非空是**正常形态**，不是缺陷 —— 不显示它就是六成的空白页。

          🔴🔴 **2026-09-09 修**：条件原本是 `entry.senses.length === 0` ——
          问的是「**有没有义项**」，而这一块要解决的是「**读者有没有中文可看**」。
          `oneself`（freq_rank 7,598）有 1 条义项，是**没有中文的指针义项**
          （`A person's self: general form of himself…`）⇒ 走不进这个分支，
          而 ECDICT 的「pron. 自己, 亲自」我已经在库里放行了，页面上仍然是空的。
          ⚠️ **数据修好不等于到达读者** —— 库里 `published=1` 查得到、闸 F1 报 0，
          真渲染出来才看见（`[[it-display-layer-stage8]]`、PITFALLS §I）。
          ⇒ 判据换成「**没有任何一条义项带中文**」。 */}
      {showLegacyBoard && entry.legacy && (
        <section className="entry-section">
          {/* 🔴 标题要分得清：`senses` 空时它**就是**释义区（六成的词是这样）；
              而当上面已经印了一块英文义项时，再来一个同名「释义」会被读成重复。
              ⇒ 有义项时叫「中文释义」，说清这一块补的是什么。 */}
          <h3>{readableSenses.length === 0 ? '释义' : '中文释义'}</h3>
          {/* 2026-12-02（用户定 B）：旧词典层中文不再是一坨 13.5px 次级灰裸文本。
              · 行首确定的词性缩写（`n.`/`pref.`/`suf.`…）转中文小标签；
                认不出的（`na.` 等）原样保留 —— 标签表在 `dict-labels` 里，宁窄勿宽。
              · 它没有结构化义项时**就是主释义**，字号按主文本（16px）；
                作为补充块时 15px。 */}
          <div className={`sense-detail en-legacy-gloss${readableSenses.length === 0 ? ' en-legacy-gloss-main' : ''}`}>
            {entry.legacy.text.split('\n').map((line, i) => {
              const { pos, rest } = splitEnLegacyPos(line);
              return (
                <div key={i}>
                  {pos && <span className="en-legacy-pos">{pos}</span>}{rest}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 🔴 2026-11-25（用户定）：**变形层单独一块，两个方向放在一起。**
          「所属词条」＝这个词形属于谁（变形页）；「变化形式」＝这个词作为原形有哪些形式。
          原来一个在词头、一个在页尾，读者看不出它们是同一层。 */}
      <WordFormsSection
        base={formBases.length > 0 ? (
          // 2026-12-03（用户定）：所属词条可能不止一个（1,659 个词形有 2 个、
          //   68 个有 3 个以上，极端的有 8 个长词）。每个**独占一行**，
          //   不再用 `.rel-item` 加「·」挤成一行。
          <div className="en-form-bases">
            {formBases.map((f) => (
              <div key={f.base}>
                {f.clickable
                  ? <a className="rel-link" href={`#${hashFor(f.base)}`}
                       onClick={(ev) => { ev.preventDefault(); onWord(f.base); }}>{f.base}</a>
                  : <span>{f.base}</span>}
                {!hasFormOfSense && <span className="exchange-label"> 的{f.label}</span>}
              </div>
            ))}
          </div>
        ) : undefined}
        forms={formRows.length > 0 ? (
          <div className="exchange-list">
            {formRows.map((f) => (
              <span className="exchange-item" key={f.form}>
                <a className="rel-link" href={`#${hashFor(f.form)}`}
                   onClick={(ev) => { ev.preventDefault(); onWord(f.form); }}>{f.form}</a>
                {f.labels.length > 0 && (
                  <span className="exchange-label">（{f.labels.join('、')}）</span>
                )}
              </span>
            ))}
          </div>
        ) : undefined}
      />

      {/* 2026-11-30（用户定）：搭配独立成区块（源头标 `collocation` 的短语用法）。 */}
      <PhraseSection items={phraseItems} lang="en" onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {/* 2026-12-01：词条级例句（没挂到任何义项的那些，131 条 / 82 词）。
          原来服务层的 `JOIN sense` 把它们全滤掉了，一条到不了读者。 */}
      {entry.looseExamples.some((x) => !isColloc(x)) && (
        <section className="entry-section examples-section">
          <h3>其他例句</h3>
          <ul className="sense-example-list">
            <CollapsibleExamples inList items={entry.looseExamples.filter((x) => !isColloc(x))} limit={2} render={(x, i) => (
              <li className="sense-example" key={i} style={EXAMPLE_LINE_STYLE}>
                <div className="ex-en" lang="en"><WikiText text={x.text} /></div>
                {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                {enRefText(x.ref) && <div className="ex-ref"><span className="ex-ref-from">——</span> {enRefText(x.ref)}</div>}
              </li>
            )} />
          </ul>
        </section>
      )}

      {/* 🔴 词条级关系：12.1% 的可见关系挂在这里，不渲染就一条到不了读者 */}
      {entry.relations.length > 0 && (
        <section className="entry-section en-entry-relations">
          <h3>词汇关系</h3>
          {/* 2026-12-01（用户定）：固定顺序（近义/反义在前）；
              长列表除「⋯ 每次 +16」外再给一个「全部 N」—— `time` 的下位词 647 条，
              靠 +16 要看全得点 40 次。`allowAll` 只给词条级。 */}
          {[...entry.relations].sort((a, b) => enRelationRank(a.kind) - enRelationRank(b.kind)).map((g) => (
            <div className="rel-row en-rel-row" key={g.kind}>
              <span className="rel-kind">{EN_RELATION_LABELS[g.kind] ?? g.kind}</span>
              {/* 🔴 不折叠（同义项级那条）。原来 `slice(0, 20)` + `+N`：
                  848 组超限、24,525 个目标。`+N` 比静默丢好，但仍是**看不到内容的死胡同**。 */}
              <span className="en-rel-targets">
                <RelationTargets targets={g.targets} onWord={onWord} allowAll />
              </span>
            </div>
          ))}
        </section>
      )}

    </article>
  );
}

/**
 * 徽标去重 —— **按印出来的字去重，不按源标签去重**。
 *
 * 🔴 2026-09-15：给五门补全 region/register 映射时，源头对同一个地方的多种写法
 *    被收敛到了同一个中文（de `Southern-Germany`/`southern-Germany`/`southern` → 德国南部，
 *    pt `Northeast-Brazil`/`Northeastern-Brazil` → 巴西东北，es `Rioja`/`La-Rioja` 相邻）。
 *    不去重，读者就会看见「德国南部 德国南部」。
 * ⚠️ 判重发生在**投影之后**（读者看到的那一串），不在键上 —— 这与读音行按音标串
 *    判重是同一个形状（`french.ts` 里那段注释）。
 *
 * 这段逻辑 2026-08-27 就在 `FrSenseChips` 里写过一遍（法文版的 `pejorative` 与
 * 英语版的 `derogatory` 同为「贬义」，`cervelle` 印出「…贬义 转喻 贬义」）。
 * 另五门一直没跟上 —— `[[decision-not-propagated-across-editions]]`：
 * **一门做对了其余照旧错着，而每门自己的闸全绿**。⇒ 抽成一份，五门共用。
 */
function dedupeChips<T extends { cls: string; text: string }>(chips: T[]): T[] {
  const seen = new Set<string>();
  return chips.filter((c) => {
    if (seen.has(c.text)) return false;
    seen.add(c.text);
    return true;
  });
}

function SenseChips({ sense }: { sense: SpanishSense | SpanishUnifiedSense }) {
  const chips: { cls: string; text: string }[] = [];
  if (sense.gender) chips.push({ cls: `g g-${sense.gender}`, text: GENDER_LABELS[sense.gender] || sense.gender });
  for (const t of mostSpecificTopics('topics' in sense ? sense.topics : [])) chips.push({ cls: 'top', text: TOPIC_LABELS[t] || t });
  // 2026-12-03（与 en 同规则）：方位徽标带上**同义项里唯一的地区名** ——
  //   `Mexico`+`Northern` 印成「墨西哥北部」，不再并排「墨西哥 北部」。
  //   地区不唯一或没有时不猜，保持「北部」；复合地区名（`Southern-Spain`→
  //   「西班牙南部」）不当前缀，免得出「西班牙南部北部」。
  const regionZh = [...new Set(sense.regions
    .filter((r) => !ES_COMPASS_TAGS.has(r))
    .map((r) => ES_REGION_LABELS[r] || r))];
  const placePrefix = regionZh.length === 1 && !/部$/.test(regionZh[0]) ? regionZh[0] : null;
  for (const r of sense.regions) {
    const zh = ES_REGION_LABELS[r] || r;
    if (placePrefix) {
      if (ES_COMPASS_TAGS.has(r)) { chips.push({ cls: 'reg', text: placePrefix + zh }); continue; }
      // 被方位吸收的地区徽标不再单独印一次。
      if (zh === placePrefix) continue;
    }
    chips.push({ cls: 'reg', text: zh });
  }
  // 2026-12-04：逐义项及物性（`transitive` / `intransitive`）—— 与 en 同轴。
  //   同时带两者时收缩成一个胶囊「及物/不及物」，不再并排两颗。
  const gram = 'grammar' in sense ? sense.grammar : [];
  if (gram.includes('transitive') && gram.includes('intransitive')) {
    chips.push({ cls: 'gram', text: '及物/不及物' });
  } else {
    for (const g of gram) chips.push({ cls: 'gram', text: EN_GRAMMAR_LABELS[g] || g });
  }
  for (const r of sense.registers) chips.push({ cls: 'lex', text: REGISTER_LABELS[r] || r });
  for (const n of sense.numbers) chips.push({ cls: 'num', text: NUMBER_LABELS[n] || n });
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

// ⚠️ **义项折叠已去掉**（用户 2026-09-12：「es 的义项折叠也去掉」、
//    「先全部展示，不做 limit，我看了过后才好做判断」）。
//    原来是 `SENSE_FOLD_AT_ES = 8` + 一个「展开其余 N 条」按钮 ——
//    理由是 `mano` 有 26 条义项、冷僻义会把「手」淹掉。那个理由仍然成立，
//    所以这是**观察态不是终态**：看完之后要重新定折叠规则。
//    🔴 折叠规则一旦加回来，`contract-check-es.tsx` 里那两处
//      「只断言首屏那一段」也要跟着改回去 —— 它们现在断言的是**全部义项**。


export function SpanishEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: SpanishEntry; speakLocale: string; onWord: (w: string) => void;
  onPhrase?: (text: string) => void;
  speak: (word: string, locale: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  // 2026-12-02（用户定，照 en）：**「仅显示释义 / 全部信息」**主开关。
  //   仅释义时藏：英文/西语定义、义项关系、义项例句；
  //   保留：词头、音标、词性分组、中文释义、徽标、词源、序号/条数，
  //   以及词形/搭配/其他例句/词条级关系这些**并列板块**（按钮挂在「释义」标题上，
  //   就不该去管别的板块 —— 用户对 en 的原话）。
  //   ⚠️ 与例句开关同一套机制：body 类 + localStorage，视觉开关不重渲染。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-es-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.unifiedSenses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('es-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-es-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => { document.body.classList.remove('es-minimal'); document.body.classList.remove('lang-minimal'); };
  }, [applyMinimal, minimal]);
  // 2026-12-02（用户定，照 en）：词头吸顶，但**实测高度 ≥140px 就不吸顶**。
  //   判据用**渲染出来的高度**，不用词长代理 —— 同样的词长在不同视口下占的屏不一样。
  const headerRef = useRef<HTMLElement | null>(null);
  const [tallHeader, setTallHeader] = useState(false);
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => setTallHeader(el.getBoundingClientRect().height >= 140);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 义项折叠（2026-08-11）。产品是**划词弹窗**，"字段轻快够用"是既定范围，
  // 而 `mano` 有 26 条义项、一屏铺不下，冷僻义（一令纸的二十分之一 / 狩猎围猎的每一次）
  // 会把「手」淹掉。
  // ⚠️ 只折叠**显示**，不删数据 —— 冷僻义仍然可检索、展开即见。
  // 🔴 阈值取固定条数而不是「只展开两版都收录的那些」：后者虽然更"聪明"
  //    （`mano` 恰好在第 8 条断开：1–8 两版都有，9–26 只有西语版），
  //    但对用户是**不可预测**的 —— 这个词展开 3 条、那个展开 12 条，说不出理由。
  //    固定条数至少是可解释的。
  // 分组结果在两处用到（渲染、以及算词源序号），先算一次。**不再切片。**
  // 2026-12-08（用户定 B）：先按词源聚拢（es 46 个词形受影响，如 `mula`）。
  const esGroups = groupUnifiedByPos(sensesByEtymFirstSeen(entry.unifiedSenses));
  // 2026-11-17：长义项组默认 6 条，其余可展开。
  const [openEsGroups, setOpenEsGroups] = useState<Record<number, boolean>>({});
  const jumpToSense = useSenseJump(esGroups, setOpenEsGroups);
  // 2026-12-02：主音行之外还有读音（全库 33,517 个词条）—— 默认折叠，可展开到全部。
  const [openMorePron, setOpenMorePron] = useState(false);
  // 2026-12-02（照 en）：义项例句默认 2 条，其余**一次展开**（「展开其余 N 条」）。
  const [openExamples, setOpenExamples] = useState<Record<string, boolean>>({});
  const esEtymOrder = etymOrder(esGroups);
  // 2026-12-02（出处闸逮到）：1,767 条例句挂在**统一义项层里没有中文的义项**上
  //   （`buildUnified` 会跳过没有 zh 的 sense）⇒ 义项层渲染不到，而原来的
  //   「其他例句」只收 `senseId == null` 的，于是这批在页面上彻底消失。
  //   ⇒ 「其他例句」的判据改成**所有没落到可见义项的例句**，一条都不丢。
  const esVisibleSenseIds = new Set(entry.unifiedSenses.map((s) => s.id));
  // 2026-12-09（B42 的 es 先行）：例句标签里的 `collocation` 不进普通例句区。
  // 2026-12-11（P2）：多词表达**直接读 `phrase` 表**（A 已按 splitColloc 拆分入表）。
  const isCollocEs = (x: (typeof entry.examples)[number]) =>
    (x.tags ?? '').split('|').includes('collocation');
  const esPhraseItems = entry.collocations;
  const esLooseExamples = entry.examples.filter(
    (x) => (x.senseId == null || !esVisibleSenseIds.has(x.senseId)) && !isCollocEs(x));
  // 2026-12-02（用户定，照 en 的释义板块）：
  //   ① 标题报「共 N 条 · 词源 ① N」——65 条义项的 `hacer` 原来只写「释义」；
  //   ② 多词源把相邻词性组包成 `.etym-group`，左侧画 ├/└ 分支符（780 个多词源词条）。
  const esSenseCountByEtym = new Map<string, number>();
  for (const g of esGroups) {
    if (g.etym) esSenseCountByEtym.set(g.etym, (esSenseCountByEtym.get(g.etym) ?? 0) + g.senses.length);
  }
  // 2026-12-09（fr/en 同款）：有正文、无义项的词源也参与编号（「词源 ② · 0 条」）。
  const esOrphanEtymKeys = filterOrphanEtymKeys(
    Object.keys(entry.etymologyTexts ?? {})
      .filter((k) => !esSenseCountByEtym.has(k)
        && !!etymologyDisplay(entry.etymologyTexts?.[k])).sort(), esEtymOrder);
  for (const k of esOrphanEtymKeys) esSenseCountByEtym.set(k, 0);
  const esEtymOrderAll = new Map(esEtymOrder);
  for (const k of esOrphanEtymKeys) esEtymOrderAll.set(k, esEtymOrderAll.size + 1);
  // 2026-12-04（用户报）：`sense.entry_id` 只填了 54.7%，没填的义项 etymKey 为 null，
  //   不属于任何词源分支 —— 摘要只列有词源的那几支，5+1 对不上 14。
  //   ⇒ 补一支「未标注词源」，让数字能对上。
  const esUnlabeled = entry.unifiedSenses.filter((s) => !s.etymKey).length;
  const esNoEtym = entry.unifiedSenses.length > 0
    && new Set(entry.unifiedSenses.map((s) => s.etymKey ?? null)).size <= 1
    && !Object.values(entry.etymologyTexts ?? {}).some((t) => !!etymologyDisplay(t));
  const esHasUnlabeled = esUnlabeled > 0 && esUnlabeled < entry.unifiedSenses.length;
  const esEtymologySummary = (() => {
    const n = entry.unifiedSenses.length;
    const parts = [...esSenseCountByEtym.entries()]
      .sort((a, b) => (esEtymOrderAll.get(a[0]) ?? 99) - (esEtymOrderAll.get(b[0]) ?? 99));
    // 未标注支用圈起来的 `#`（2026-12-04 用户定），不占用数字编号。
    const hash = <span className="etym-hash">？</span>;
    const tail = (esUnlabeled > 0 && esSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {esUnlabeled}</> : null;
    // 🔴 有未标注支时**不能**再省略单支：`haber` 会只剩「词源 ② 5」、没有 ①。
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(esEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  const esEtymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof esGroups)[number]; gi: number }[];
  }[] = [];
  esGroups.forEach((grp, gi) => {
    const last = esEtymRuns[esEtymRuns.length - 1];
    if (!last || last.key !== grp.etym) esEtymRuns.push({ start: gi, key: grp.etym, groups: [] });
    esEtymRuns[esEtymRuns.length - 1].groups.push({ grp, gi });
  });

  // 2026-12-09（fr/en 同款）：无义词源 runs + 渲染顺序 = 有义项 → 无义项(0 条) → 词源 #。
  const esOrphanRuns: typeof esEtymRuns = esOrphanEtymKeys.map((k, i) => ({
    start: esGroups.length + i, key: k, groups: [],
  }));
  const esEtymRunsAll = [
    ...esEtymRuns.filter((r) => r.key !== null),
    ...esOrphanRuns,
    ...esEtymRuns.filter((r) => r.key === null),
  ];
  // 主音行之外读音的展开块（上面两个音标分支共用）。
  // 每一组（音位 + 窄式）一颗胶囊；落单的（只有一种记法）也单独一颗。
  // 与 en 的「每组一颗」同一形状；es 这批非主读音没有地区，所以标签统一「未标注」。
  // 读音胶囊的地区标签（2026-12-02，只针对 es）：用全称；没有地区返回 null，
  // 调用点不渲染标签（只显示音标）。en 仍用它自己的「英 / 美」简称，不受影响。
  const pronRegionLabel = (r: string | null) =>
    r === 'es-ES' ? '西班牙' : r === 'es-419' ? '拉丁美洲'
      : r ? (ES_REGION_LABELS[r] ?? r) : null;
  const morePronShown = openMorePron || expandAll();
  const morePronBlock = entry.readings.length > 0 && (
    <>
      {morePronShown && entry.readings.map((g, i) => (
        <span className="phonetic-more-row" key={i}>
          {/* 2026-12-02（用户定，照 en）：有地区的读音带地区标签；
              没有地区（源头没标）的只印音标，不猜。 */}
          {g.region && <span className="phonetic-more-label">{pronRegionLabel(g.region)}</span>}
          <span className="phonetic-more-values">
            {g.phon && <span className="phonetic-value">/{g.phon}/</span>}
            {/* 点由 CSS `::after` 生成。 */}
            {g.narrow && <span className="phonetic-value">[{g.narrow}]</span>}
          </span>
        </span>
      ))}
      {!expandAll() && (
        <button className="phonetic-more-btn" type="button"
                onClick={() => setOpenMorePron((v) => !v)}>
          {morePronShown ? '收起' : `更多 (${entry.readings.length})`}
        </button>
      )}
    </>
  );

  // 方针④三级兜底在音标行上的落法：有成品合成音就播文件，没有才降到浏览器 TTS。
  // 🔴 **不能拿拉美那份去顶半岛按钮**：用户看着 /θeɾˈbeθa/ 却听到 serˈbesa，
  //    比听浏览器音更糟——错的音比没有音更伤。缺哪个口音就用哪个 locale 交给浏览器。
  const ttsOf = (accent: 'spain' | 'latam') =>
    entry.tts.find((t) => t.accent === accent) || null;

  // 🔴 2026-11-30（用户定）：本地合成音**不受语音包影响**（是真实音频文件）；
  //    只有退到浏览器 TTS 时才看本机有没有那个 locale 的语音。
  const canPlayAccent = (accent: 'spain' | 'latam', locale: string) =>
    !!ttsOf(accent) || !voiceLangs || voiceLangs.has(locale.toLowerCase());

  const playAccent = (accent: 'spain' | 'latam', locale: string) => {
    const t = ttsOf(accent);
    if (!t) { speak(entry.word, locale); return; }
    const el = new Audio(t.url);
    // 文件可能被挪走/清掉（音频不进 git，换台机器就没有）⇒ 播不出照样要有声音
    el.onerror = () => speak(entry.word, locale);
    el.play().catch(() => speak(entry.word, locale));
  };

  // 2026-12-03（用户定）：单胶囊的喇叭按**主音自己的地区**选口音 ——
  //   `es-ES` 走半岛音源，其余（无地区 / 拉美）走拉美音源。
  //   原来写死拉美：全库 16 个「只有半岛音」的词（`accento`、`tablazón`…）
  //   页面写着「西班牙」，点下去却播拉美音。
  const singleAccent: 'spain' | 'latam' =
    entry.phoneticRegion === 'es-ES' && !entry.phoneticHasLatam ? 'spain' : 'latam';
  const singleLocale = singleAccent === 'spain' ? 'es-ES' : 'es-MX';
  // 2026-12-03（用户定）：**无释义的词条不再标词性徽标** —— 补收词头的 `adj`
  // 是从变形形反推的结构信息，但没有释义撑着，读者只会困惑「形容词什么？」。
  const showStubPos = entry.unifiedSenses.length > 0
    && entry.isLemma && !!entry.pos && !entry.senses.some((s) => s.pos);
  // 2026-12-03（用户定）：短变化（复数/阴性形/比较级/不规则过去分词）从词头徽标
  //   移到「词形 → 变化形式」槽 —— 它们本质是词形变化，不是词的属性。
  const shortForms: Array<[string, string]> = [];
  if (entry.plural) shortForms.push(['复数', entry.plural]);
  if (entry.feminine) shortForms.push(['阴性形', entry.feminine]);
  if (entry.comparative) shortForms.push(['比较级', entry.comparative]);
  if (entry.pp) shortForms.push(['过去分词', entry.pp]);
  const posParts = entry.pos ? entry.pos.split('/') : [];

  // 🔴 2026-08-11 用户实测 `mano` 逮到的两个标注错误，根因是同一个：
  //    词头徽标读的是 `dict` 上的**跨义项折叠列**（v1 遗留），而逐义项的真值就在
  //    `unifiedSenses` 里躺着没被用。
  //
  //    ① 及物/不及物：`mano` 的 `pos` 是 `n/v` —— 因为它同时是 `manar` 的
  //       第一人称变位（“我流出”）。及物性来自那个**动词读法**，却显示在名词义项旁边。
  //       kaikki 里 mano 的 verb 块只有一条 `form-of`，没有任何及物性语义。
  //       同病 **3,670 个词形**：peso(pesar)、amigo(amigar)、llama(llamar)…
  //       ⇒ 判据换成「**有没有 pos='v' 的义项**」，光靠词形能当动词读不算。
  //
  //    ② 性别 el/la：`mano` 25 条义项是阴性，只有第 8 条（墨西哥俚语「兄弟」）是阳性
  //       —— 那在 kaikki 里是**另一个词条** `mano m`（DRAE 记作 mano²）。
  //       ⚠️ 这里原本的结论是「词头只显示主义项性别」，**2026-08-12 已被推翻**，
  //       改为词头做粗分、义项做细分 —— 见下面 `headGender` 处的判据。
  //
  //    ⚠️ 都要保留回退：词形变化、无义项的词条在 `unifiedSenses` 里是空的，
  //       那时仍用词级列，否则这些词的徽标会整片消失。
  const senseHasPos = entry.unifiedSenses.some((s) => !!s.pos);
  const isVerb = senseHasPos
    ? entry.unifiedSenses.some((s) => s.pos === 'v')
    : posParts.includes('v');
  const isNoun = senseHasPos
    ? entry.unifiedSenses.some((s) => s.pos === 'n' || s.pos === 'name')
    : posParts.some((p) => p === 'n' || p === 'name');
  const isAdj = senseHasPos
    ? entry.unifiedSenses.some((s) => s.pos === 'adj' || s.pos === 'adv')
    : posParts.some((p) => p === 'adj' || p === 'adv');

  // 🔴 2026-08-21 词头徽标的**归属守卫**（与 it 的 A97 同一条判据，见 it-CONVENTIONS）。
  //    `isNoun` 只问「有没有一条名词义项」——`la` 有名词义（音名「拉」）就为真，
  //    于是词头给阴性定冠词标上了 `el · 阳`。全库 **64,393 个词形**这样。
  //    ⇒ 性/复数/阴性形只在**有义项的词性全是名词性**（n/name/adj，它们共享性数系统）
  //      时才显示；变位类/词干变化/过去分词/及物性只可能属于动词，有动词义项就显示。
  //    ⚠️ 变量名特意与意语段不同：App.tsx 五个语种共用一个文件，同名的话
  //      批量替换串到别的语种会**静默生效**（2026-08-21 已经这样搞崩过 es 一次）。
  //    ⚠️ 判据第一版写成「义项词性全是名词性才显示」，被外审逮到误伤：`banco` 有
  //       6 条名词义项 + 1 条**感叹词**义项（`¡banco!` 表强烈赞同），于是明确的
  //       `el · 阳` 被藏掉了。真正会冲突的不是「任何非名词词性」，而是**另一种也带性的
  //       词类** —— 冠词/代词/限定词有性且可能与名词的性相反（`la` ＝ art 阴 + n 阳）；
  //       感叹词/介词/动词/副词根本没有性，不影响名词那一支。
  const ES_NOMINAL = new Set(['n', 'name', 'adj']);
  const ES_GENDERED = new Set(['art', 'pron', 'det', 'contr']);   // 这些也带性 ⇒ 会打架
  const esPosScope = [...new Set(entry.unifiedSenses.map((s) => s.pos).filter(Boolean))];
  const esNounBadge = esPosScope.length === 0
    ? isNoun
    : esPosScope.some((p) => ES_NOMINAL.has(p!)) && !esPosScope.some((p) => ES_GENDERED.has(p!));
  const esVerbBadge = esPosScope.length === 0 ? isVerb : esPosScope.includes('v');

  // 词头性别 = **粗分**：这个词会不会碰到两种性别。细分（每条义项到底是哪个性别）
  // 由义项自己的小圆片承担，词头不重复也不替它回答。
  //
  // 🔴 2026-08-12 定的判据：只要该词的义项**合起来**同时涉及阴与阳，词头就标双性 ——
  //    不区分这两性来自不同义项（`radio`：la radio 收音机 / el radio 半径）还是
  //    来自同一义项内部（`fiscal` 第 5 义 `mf`：el/la fiscal，跟着人的性别走）。
  //    两者对读者的意思是同一句话：「这个词你会遇到两种冠词，往下看哪条是哪个」。
  //
  //    ⚠️ 这条**取代**了上面第②条「词头只显示主义项性别」的旧决定。旧决定是为了避免
  //    `mano` 词头印出 `el` 而被读成「手也能说 el mano」，代价是词头多了一个
  //    `*` 号 / 「另有阳性义项」这类要额外解释的符号 —— 用户实测两者都看不懂。
  //    现在把这份精度交还给义项圆片，词头只做粗分。
  //
  // `mf` 展开成阴阳两支再取并集：它自己就已经把两性都说了。
  const senseGenders = entry.unifiedSenses.map((s) => s.gender).filter(Boolean) as string[];
  const expandG = (g: string) => (g === 'mf' ? ['m', 'f'] : [g]);
  const genderSet = new Set(
    (senseGenders.length ? senseGenders : (entry.gender ? [entry.gender] : []))
      .flatMap(expandG),
  );
  const headGender = genderSet.has('m') && genderSet.has('f')
    ? 'mf'
    : (senseGenders[0] || entry.gender);
  const g0 = headGender ? headGender.split('/')[0] : null;
  const esHeadArticle = headGender === 'mf' ? 'el/la'
    : headGender === 'm' ? 'el' : headGender === 'f' ? 'la' : null;
  return (
    <article className="entry-detail">
      <header ref={headerRef}
              className={`entry-header${tallHeader ? ' entry-header-tall' : ''}`}>
        <h2 className="entry-word">{entry.word}</h2>
      </header>

      {/* 双音：ES 半岛(distinción θ) / LA 拉美(seseo s)，格式同英语 UK/US——字母标签+音标同在一标签内。
          分两个按钮的前提就是这个词含 θ、两地读法不同，所以两边各取各的音色。 */}
      {entry.phonetic && entry.phoneticLatam ? (
        <div className="phonetic-row">
          <button
            className="phonetic-btn"
            onClick={() => playAccent('spain', 'es-ES')}
            disabled={!canPlayAccent('spain', 'es-ES')}
            title={canPlayAccent('spain', 'es-ES') ? '播放语音' : '暂无音源'} type="button"
          >
            <span className="phonetic-label">西班牙</span>
            <span className="phonetic-value">
              /{entry.phonetic}/
              {entry.phoneticNarrow && (
                <>
                  <span className="phonetic-sep">·</span>[{entry.phoneticNarrow}]
                </>
              )}
            </span>
            <SpeakerIcon />
          </button>
          <button
            className="phonetic-btn"
            onClick={() => playAccent('latam', 'es-MX')}
            disabled={!canPlayAccent('latam', 'es-MX')}
            title={canPlayAccent('latam', 'es-MX') ? '播放语音' : '暂无音源'} type="button"
          >
            <span className="phonetic-label">拉丁美洲</span>
            <span className="phonetic-value">
              /{entry.phoneticLatam}/
              {entry.phoneticLatamNarrow && (
                <>
                  <span className="phonetic-sep">·</span>[{entry.phoneticLatamNarrow}]
                </>
              )}
            </span>
            <SpeakerIcon />
          </button>
          {morePronBlock}
        </div>
      ) : entry.phonetic ? (
        /* 单按钮：主音没有拉美对照（两地读法相同，或本来就只有一种地区）。
           口音按 `singleAccent` 走 —— 半岛音标用半岛音源，其余用拉美音源。 */
        <div className="phonetic-row">
          <button
            className="phonetic-btn"
            onClick={() => playAccent(singleAccent, singleLocale)}
            disabled={!canPlayAccent(singleAccent, singleLocale)}
            title={canPlayAccent(singleAccent, singleLocale)
              ? '播放语音'
              : '暂无音源'} type="button"
          >
            {entry.phoneticRegion && (
              <span className="phonetic-label">{pronRegionLabel(entry.phoneticRegion)}</span>
            )}
            <span className="phonetic-value">
              /{entry.phonetic}/
              {entry.phoneticNarrow && (
                <>
                  <span className="phonetic-sep">·</span>[{entry.phoneticNarrow}]
                </>
              )}
            </span>
            <SpeakerIcon />
          </button>
          {morePronBlock}
        </div>
      ) : null}

      {/* 上面那排是合成音（TTS），这一排是真人录音 —— 位置与 en/fr/it/pt/de 一致：紧跟音标。
          2026-09-13 删掉 `SHOW_HUMAN_AUDIO` 之前，六门里只有 es 看不到这一排。 */}
      <HumanAudioRow
        audios={entry.audios}
        word={entry.word}
        fallback={() => speak(entry.word, speakLocale)}
        regionLabel={(r) => ES_REGION_LABELS[r] || r}
      />


      {/* 西语本质徽标：CEFR 贯穿；名词性别 el/la，动词变位类·词干/及物性 */}
      <div className="entry-meta-row entry-badges">
        {entry.level && (
          <span className={`badge cefr cefr-${entry.level[0]}`}>CEFR {entry.level}</span>
        )}
        {esNounBadge && headGender && (
          <span className={`badge g g-${g0}`}>
            {GENDER_LABELS[headGender] || headGender}性{esHeadArticle ? ` · ${esHeadArticle}` : ''}
          </span>
        )}
        {esVerbBadge && entry.conjugation && (
          <span className="badge conj">{ES_CONJ_LABELS[entry.conjugation] || entry.conjugation}</span>
        )}
        {esVerbBadge && entry.stemChange && (
          <span className="badge stem">词干 {entry.stemChange}</span>
        )}
        {esVerbBadge && entry.transitivity && (
          <span className="badge tag trans">{TRANS_LABELS[entry.transitivity] || entry.transitivity}</span>
        )}
        {entry.reflexive && <span className="badge tag refl">代动词</span>}
        {showStubPos && <span className="badge pos">{posLabel(entry.pos)}</span>}
      </div>
      {/* 释义。数据来自统一义项层（`sense`/`sense_gloss`/`sense_tag`）。
          🔴 2026-08-07 之前这里是**两个并列区块**：上面「释义」读 `dict` 的行号对齐列，
             下面「西语版释义」读 `sense_es` 表 —— 同一个词的两套义项摆在一起，
             `banco` 显示 4+7=11 条、「银行」出现两次。现在按 `en_i` 对齐结果归并成一套
             （`banco` 7 条、`ojo` 29→25），一条不丢，每条自带主键。
          标题行取最短的那条中文、副行取明显更长的那条 —— 服务端已挑好（见
          `spanish.ts` 的 `buildUnified`），前端不再判断。 */}
      {/* 2026-12-03（用户定）：无释义的词条，提示放在**释义模块** ——
          原来那句提示挤在词形区块里，读者找不到释义区。
          文案与主视图 blank 分支、en 视图统一：「暂无可发布的释义」。 */}
      {entry.unifiedSenses.length === 0 && esOrphanEtymKeys.length === 0 && (
        <section className="entry-section entry-senses es-senses">
          <h3>释义<span className="section-count">（{esEtymologySummary}）</span></h3>
          <p className="detail-blank">暂无可发布的释义</p>
        </section>
      )}
      {entry.unifiedSenses.length > 0 && (
        <section className={`entry-section entry-senses es-senses${esEtymRuns.length > 1 ? ' multi-etym es-multi-etym' : ''}`}>
          {/* 2026-12-02（用户定，照 en）：标题报条数汇总；多词源按词源把相邻
              词性组包成一块，左侧画 ├/└ 分支符（见 styles.css 的 `.es-senses`）。 */}
          <h3>释义<span className="section-count">（{esEtymologySummary}）</span>
            {/* 2026-12-02（用户定，照 en）：主开关在左、例句开关在右；仅释义时
                例句开关降为子开关并置灰（状态保留）。 */}
            <button className="examples-toggle" type="button"
                    aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
              {minimal ? '全部信息' : '仅显示释义'}
            </button>
            <ExamplesToggle disabled={minimal} />
          </h3>
          {esEtymRunsAll.map((run, runIdx) => (
            <div className={etymGroupClass(entry, esEtymRunsAll, runIdx, esSenseCountByEtym.size > 0, esNoEtym)} key={run.start}>
              {run.groups.length === 0 ? (
                <>
                  {/* 无义词源：正常一支编号（「词源 ② · 0 条」）+ 正文 +「暂无对应义项」。 */}
                  <EtymBlock groups={[{ etym: run.key }]} i={0} order={esEtymOrderAll}
                      texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                      countByEtym={esSenseCountByEtym}
                      forceHead={!(esEtymOrder.size === 0 && esOrphanEtymKeys.length === 1)} />
                  <div className="etym-orphan-note">暂无对应义项</div>
                </>
              ) : (
                <>
              {/* 词源分块（2026-09-12）。只在**真有多个词源**时出现；序号按出场顺序，
                  不回显源头编号（两个来源的编号不是同一个命名空间，见 etymOrder）。
                  词源（2026-09-14 接上正文；2026-10-27 B18 单词源也印，见 `EtymBlock`）。 */}
              {esNoEtym
                ? runIdx === 0 && <NoEtymologyBranch />
                : <EtymBlock groups={esGroups} i={run.start} order={esEtymOrderAll}
                    texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                    countByEtym={esSenseCountByEtym} forceHead={esHasUnlabeled} />}
              {/* 2026-12-04（用户定）：无词源的义项也给它一个与「词源 ①」同格式的标题，
                  视觉统一；只有当词条**确实有**别的词源分支时才加，免得每个普通词条
                  页顶一个「未标注来源」。 */}
              {run.key === null && esSenseCountByEtym.size > 0 && (() => {
                const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
                // 2026-12-04（用户定）：无词源义项按「下一支词源」编号 —— 词源 ③，
                //   与词源 ①/② 同一个 `.etym-label` 样式，不再叫「未标注来源」。
                return (
                  <>
                    <div className="etym-label etym-unlabeled">
                      词源 <span className="etym-hash">？</span>
                      <span className="etym-count"> · {n} 条</span>
                    </div>
                    {/* 措辞只说到「未标注」为止：这些义项的 `entry_id` 没填上，
                        是我们建库时的关联缺口，不是源头明说过「没有词源」。 */}
                    <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                  </>
                );
              })()}
              {run.groups.map(({ grp, gi }) => (
            <div className="pos-group" key={gi}>
              {grp.pos && (
                <div className="pos-group-label">{posLabel(grp.pos)}</div>
              )}
              <ol className="sense-list">
                {(openEsGroups[gi] || expandAll() ? grp.senses : grp.senses.slice(0, SENSE_PREVIEW)).map((s) => (
                  <li className="sense-item" id={`sense-${s.id}`} key={s.id}>
                    <div className="sense-zh">
                      {s.title}
                      <SenseChips sense={s} />
                    </div>
                    {/* ══ 六门统一的义项内顺序（2026-09-12，用户点出来的）══
                        中文(+标签) → 中文副行 → 原文定义 → 异体 → 关系 → 例句
                        用户原话：「释义部分，en/es 什么的和近义/反义的展示顺序好像不一样」。
                        实测六个视图**六种顺序**：es 把原文定义排到了例句后面，
                        pt 把关系排到了例句后面，en/de 才是上面这个。
                        ⇒ 以 en/de 为准对齐。理由不是"多数服从少数"，是**读的顺序**：
                          先说是什么（中文）→ 限定（标签）→ 精确定义（原文）→
                          这是谁的另一种写法（异体）→ 相关的词（关系）→ 怎么用（例句）。
                          例句最长、放最后；关系是"别的词"，不该插在例句之间。
                        ⚠️ 内容可以不一样（it/fr 暂无义项级关系块），**顺序必须一样**
                          —— 用户 2026-09-11：「内容安排可以不一样，但是字体样式应该要统一」。 */}
                    {s.detail && <ClampText className="sense-detail">{s.detail}</ClampText>}
                    {/* 源语言锚点：英文对应词与西语单语定义。归并之后**同一条义项
                        可能两者都有**（旧结构下它们分属两条），所以不再是二选一。 */}
                    {s.en && (
                      <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
                        <span className="sense-src-lang">EN</span><WikiText text={s.en} />
                      </ClampText>
                    )}
                    {s.es && (
                      <ClampText className="sense-src" lang="es" toggleClass="clamp-toggle-src">
                        <span className="sense-src-lang">ES</span><WikiText text={s.es} />
                      </ClampText>
                    )}
                    <RelationRow rels={entry.relations.filter((r) => r.senseId === s.id)}
                                 onWord={onWord} />
                    {/* 2026-12-02：「仅显示释义」按这个容器藏义项内例句；
                        外层段落是「并列板块」的，不受影响。
                        2026-12-02（照 en）：义项例句**一次展开全部**，文案「展开其余 N 条」。
                        原来用共用的 `CollapsibleExamples`（每次 +10，按钮「再显示 N 条（剩 M）」），
                        与 en 的义项例句两种说法。 */}
                    <div className="es-sense-examples">
                      {(() => {
                        const exKey = `${gi}-${s.id}`;
                        const exOpen = !!openExamples[exKey];
                        const exAll = entry.examples.filter((x) => x.senseId === s.id && !isCollocEs(x));
                        const exShown = (exOpen || expandAll()) ? exAll : exAll.slice(0, 2);
                        return (
                          <>
                            {exShown.map((x, i) => (
                              <div className="sense-example" key={x.id} style={EXAMPLE_LINE_STYLE}>
                                <div className="ex-es" lang="es"><WikiText text={x.text} /><EsExTags tags={x.tags} /></div>
                                {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                                {/* 2026-12-02（照 en）：出处放最下面、破折号引出。
                                    es 库 `example.ref` 非空 31,589 条（62%），之前一条都没印。 */}
                                {esRefText(x.ref) && <div className="ex-ref"><span className="ex-ref-from">——</span> {esRefText(x.ref)}</div>}
                              </div>
                            ))}
                            {exAll.length > 2 && (
                              <div className="sense-example">
                                <button className="rel-more ex-more" type="button"
                                        onClick={() => setOpenExamples((v) => ({ ...v, [exKey]: !v[exKey] }))}>
                                  {exOpen ? '收起' : `展开其余 ${exAll.length - 2} 条`}
                                </button>
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </li>
                ))}
                {grp.senses.length > SENSE_PREVIEW && (
                  <li className="sense-more-row">
                    {!openEsGroups[gi] && (
                      <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                    )}
                    <button className="rel-more sense-more-btn" type="button"
                            onClick={() => setOpenEsGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                      {openEsGroups[gi] ? '收起' : `…展开剩余 ${grp.senses.length - SENSE_PREVIEW} 条义项`}
                    </button>
                  </li>
                )}
              </ol>
            </div>
              ))}
                </>
              )}
            </div>
          ))}
        </section>
      )}
      {/* 整页没有义项时，词源正文也按「词源 N · 0 条」显示，不再走独立 OrphanEtym。 */}
      {entry.unifiedSenses.length === 0 && esOrphanEtymKeys.length > 0 && (
        <section className="entry-section entry-senses es-senses">
          <h3>释义<span className="section-count">（{esEtymologySummary}）</span></h3>
          {esOrphanEtymKeys.map((k, i) => (
            <div className={etymGroupClass(entry, esOrphanEtymKeys.map((key) => ({ key })), i, false, false)} key={k}>
              <EtymBlock groups={[{ etym: k }]} i={0} order={esEtymOrderAll}
                  texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                  countByEtym={esSenseCountByEtym}
                  forceHead={!(esEtymOrder.size === 0 && esOrphanEtymKeys.length === 1)} />
              <div className="etym-orphan-note">暂无对应义项</div>
            </div>
          ))}
        </section>
      )}

      {/* 同形词：拼写只差大小写的另一个词条，同页并列。
          放在本词条释义之后、其余区块之前 —— 它是"另一个词"，不是本词的补充。 */}
      {SHOW_CASE_HOMOGRAPHS && entry.homographs.map((h) => (
        <section className="entry-section homograph" key={h.id}>
          <div className="homograph-head">
            <span className="homograph-word">{h.word}</span>
            {h.pos && <span className="badge pos">{posLabel(h.pos)}</span>}
            {h.phonetic && <span className="homograph-ipa">/{h.phonetic}/</span>}
          </div>
          {h.senses.length > 0 ? (
            <ol className="sense-list">
              {h.senses.map((s) => (
                <li className="sense-item" id={`sense-${s.id}`} key={s.id}>
                  <div className="sense-zh">
                    {s.title}
                    <SenseChips sense={s} />
                  </div>
                  {s.detail && <ClampText className="sense-detail">{s.detail}</ClampText>}
                </li>
              ))}
            </ol>
          ) : <div className="sense-missing">（无释义）</div>}
        </section>
      ))}

      {/* 2026-12-02（用户定，照 en 十门统一）：**变形层单独一块，两个方向放在一起。**
          「所属词条 / 变位形式」= 这个词形属于谁（逆向）；「词形变化」= 这个词作为原形
          有哪些形式（正向）。原来一个在页面上方、一个在页面上方（两块独立 section）。

          🔴 标题按**数据**分，不写死（2026-08-20）：3,881 个词形有 `baseForms`
             但没有任何 `inflNotes` —— 它们是**拼写变体**不是变位形式
             （`aqui`→`aquí` 常见误拼、`sólo`→`solo` 旧拼写、`EEUU`→`EE. UU.` 缩写形）。
             判据是确定性的：有语法说明才是变位，没有就只是指向另一个拼写。

          🔴 条件是 `baseForms || inflNotes`，**不是只看 baseForms**
             （2026-08-20 契约闸第一次跑就逮到）：`exchange` 为空、变位说明非空的词形
             有 **10,894 个** —— 头两个是 `lo`(zipf 6.89) 和 `te`(6.52)。
             原条件把整块（含语法说明）一起跳过，数据里写着「él 的 宾格」，
             页面上一个字都没有。

          🔴 正向块（`entry.forms`）只在本词**无义项**时显示：`acoparse` 有 58 个变位形，
             挂在正常词条页上只会挤掉真正要看的东西。 */}
      <WordFormsSection
        base={(entry.inflNotes.length > 0 || entry.baseForms.length > 0) ? (
          <>
            {entry.baseForms.length > 0 && (
              // 2026-12-03（语言/展示层决策）：**原形置顶、单独一行、加粗**。
              //   原形是词形层的根，读者查变位形先要知道「来自哪个词、什么意思」；
              //   格式与其他词形相同（内联「词形（标签）」），只把分量提一档。
              <div className="exchange-list es-base-form form-base-list">
                {entry.baseForms.map((bw) => {
                  const base = entry.bases.find((b) => b.word === bw);
                  return (
                    <span className="rel-item" key={bw}>
                      {/* 2026-12-03（用户定）：`piar（**原形**，[释义]）` ——
                          词形本身不加粗，突出「原形」二字；释义用方括号包起来。 */}
                      <a className="rel-link" href={`#${hashFor(bw)}`}
                        onClick={(e) => { e.preventDefault(); onWord(bw); }}>
                        {bw}
                      </a>
                      <span className="exchange-label">
                        （<strong className="es-base-tag">原形</strong>
                        {base && base.senses.length > 0 && (() => {
                          const zhs = base.senses.map((s) => s.zh).filter(Boolean) as string[];
                          const CAP = 4;
                          const shown = zhs.slice(0, CAP).join('；');
                          const more = zhs.length > CAP;
                          return (
                            <>
                              ，[{shown}
                              {/* 2026-12-04（用户定）：原形本身就是链接，
                                  「点词查看」冗余 —— 只留「共 N 义」提示还有更多。 */}
                              {more && <span className="base-more">… 共 {zhs.length} 义</span>}]
                            </>
                          );
                        })()}
                        ）
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
            {entry.inflItems.length > 0 && (
              // 2026-12-03（用户定）：每条说明都带原形，且原形**可点击跳转** ——
              //   `piar（陈述式、简单过去时、第一人称、单数）`，与上面的原形行一样。
              //   `<ul>` 的默认圆点漏在页面上 ⇒ 改 div，`.es-infl-notes` 去掉列表缩进。
              <div className="infl-notes es-infl-notes">
                {entry.inflItems.map((n, i) => (
                  <div key={i}>
                    {n.base ? (
                      <>
                        <a className="rel-link" href={`#${hashFor(n.base)}`}
                          onClick={(e) => { e.preventDefault(); onWord(n.base!); }}>{n.base}</a>
                        （{n.label}）
                      </>
                    ) : n.label}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : undefined}
        baseLabel={entry.inflNotes.length > 0 ? '所属词条' : '参见'}
        forms={
          entry.unifiedSenses.length > 0
            ? (shortForms.length > 0 ? (
              <div className="exchange-list">
                {shortForms.map(([label, val]) => (
                  <span className="exchange-item" key={label}>
                    <a className="rel-link" href={`#${hashFor(val)}`}
                      onClick={(e) => { e.preventDefault(); onWord(val); }}>{val}</a>
                    （{label}）
                  </span>
                ))}
              </div>
            ) : undefined)
            : (entry.forms.length > 0 ? (
              <ul className="infl-notes es-infl-notes es-form-list">
                {/* 2026-12-03（用户定）：变位表默认只露 10 行，其余点开 ——
                    24 行仍嫌长（`acoparse` 58 条），撑版面的担忧没必要留着。 */}
                <CollapsibleSenses senses={entry.forms} limit={10} render={(f: any) => (
                  <li key={`${f.word}-${f.label}`}>
                    <a className="rel-link" href={`#${hashFor(f.word)}`}
                      onClick={(e) => { e.preventDefault(); onWord(f.word); }}>{f.word}</a>
                    {/* 2026-12-03（用户定）：与 en 的「词形（标签）」同形，不再用破折号。 */}
                    {'（'}{f.label}{'）'}
                  </li>
                )} />
              </ul>
            ) : undefined)
        }
        formsLabel={entry.unifiedSenses.length > 0 ? '变化形式' : '词形变化'}
      />

      {/* 2026-12-09（B42 es 先行）：只显示有出处的例句搭配；LLM 表先不显示。 */}
      <PhraseSection items={esPhraseItems} lang="es" onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {/* 没落到可见义项的例句（`src_gloss` 匹配不上，或义项本身没有中文）：
          仍要显示，只是归不到某条义项下。判据见 `esLooseExamples`。 */}
      {esLooseExamples.length > 0 && (
        <section className="entry-section examples-section">
          {/* 2026-11-26（用户定）：有义项时叫「其他例句」—— 上面的义项里已经有例句，
              这一块只是没挂到义项的。无义项的变形页/补收词头没有「其他」可言，仍叫「例句」。 */}
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          <CollapsibleExamples
            items={esLooseExamples}
            limit={2}
            render={(x, i) => (
              <div className="sense-example" key={x.id} style={EXAMPLE_LINE_STYLE}>
                <div className="ex-es" lang="es"><WikiText text={x.text} /><EsExTags tags={x.tags} /></div>
                {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                {esRefText(x.ref) && <div className="ex-ref"><span className="ex-ref-from">——</span> {esRefText(x.ref)}</div>}
              </div>
            )} />
        </section>
      )}

      {/* 词级关系：`derived`（派生词/习语）没有义项归属，单独成块。
          义项级的已经跟着各自的义项显示了。 */}
      {entry.relations.some((r) => !r.senseId) && (
        <section className="entry-section es-entry-relations">
          {/* 2026-12-02（用户定，照 en）：与 en 同名「词汇关系」；标签到内容的
              距离像词形板块一样放到 10px（义项内保持 6px）。 */}
          <h3>词汇关系</h3>
          <RelationRow rels={entry.relations.filter((r) => !r.senseId)} onWord={onWord} allowAll />
        </section>
      )}


    </article>
  );
}

// ============================================================================
// 意大利语词条视图 —— 意语专属，把本质特征做成一等展示：
// 助动词 essere/avere 徽标、变位类、异性复数（braccio→braccia 阴）、gemination 已在 IPA 内。
// 自包含，不复用西语的 SpanishEntryView。
// ============================================================================

function ItSenseChips({ sense, entryGender, entryTrans, entryPronominal }: {
  sense: ItSense; entryGender?: string | null;
  entryTrans?: string | null; entryPronominal?: boolean;
}) {
  const chips: { cls: string; text: string }[] = [];
  // 2026-12-07（用户定：「只要不影响意思，可以统一，样式也统一」）：
  //   义项自己的性别在三种情况下都要显示：词头是双性（`mf`）、词头没有性别、
  //   或义项性别与词头不同。单性与词头相同则略（重复）。样式与 es 一致：只用
  //   `阳/阴`，不带冠词（`IT_ARTICLE` 那半截去掉）—— 性别本身已隐含常规冠词。
  if (sense.gender && (entryGender == null
      || entryGender === 'mf' || sense.gender !== entryGender)) {
    chips.push({ cls: `g g-${sense.gender}`, text: GENDER_LABELS[sense.gender] || sense.gender });
  }
  /* 🔴 2026-09-15 把 `sense.grammar` 接上页面 —— 18,818 条及物性标签收了一个月
       没渲染过（`[[it-display-layer-stage8]]`：数据层全绿不等于读者看得见）。
     ⚠️ 与词头徽标**互补而不重复**：
       · `transitive`/`intransitive`：词头已经说死是 t 或 i 的词，逐条再印一遍是噪声；
         只在词头说「及物/不及物」（ti，1,508 个词）或压根没说（transitivity 为空）
         时才印 —— 那正是读者分不出哪条是哪条的情形。
       · `pronominal`：词头已有「代动词」徽标的词同理略过。
       · 其余五种（双宾/自反/无人称/系动词/ambitransitive）词头从来不说，一律印。 */
  const headSaysTrans = entryTrans === 't' || entryTrans === 'i';
  for (const g of sense.grammar) {
    if (headSaysTrans && (g === 'transitive' || g === 'intransitive')) continue;
    if (entryPronominal && g === 'pronominal') continue;
    chips.push({ cls: 'gram', text: IT_GRAMMAR_LABELS[g] || g });
  }
  for (const r of sense.regions) chips.push({ cls: 'reg', text: IT_REGION_LABELS[r] || r });
  for (const r of sense.registers) chips.push({ cls: 'lex', text: REGISTER_LABELS[r] || r });
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

/**
 * 义项分组。**相邻聚合**（不是按 pos 归类）—— 义项顺序本身有意义（`sense.rank`），重排会打乱它。
 *
 * 🔴 2026-08-19：分组键从「词性」改成「**词条 + 词性**」。同一个词形常常是好几个词条：
 *    `ancora` = 副词「还」/ 名词「锚」/ 动词，`subito` = 副词「立刻」/ 动词「遭受了」。
 *    只按词性分，两个**同词性不同词源**的词条会被并成一组（`pesca` 的两个名词：
 *    桃子 etym1 / 捕鱼 etym2），而它们的读音是不同的 —— 分不开就没法把读音挂对地方。
 */
/**
 * 这条读音该不该标在这一组义项的组头上。
 *
 * 🔴 判据是「**专属**」不是「属于」：一条读音若挂在这个词形的**每一个**词条上，
 *    它就是共用读音 —— 词头那行已经显示过，再往每个组头铺一遍只是把同一个东西印 N 遍。
 *    回答的是「这一组有没有自己的读音」，不是「这一组该读什么」。
 *
 * 🔴 导出是为了**一处实现**：组件渲染和 `contract-check` 都调它。
 *    `it-display-layer-stage8` 的教训：第一版我在闸里自己按义项的 entryId 算了一遍，
 *    报了 67 条假红 —— 判据分两份写，迟早漂。
 *
 * ⚠️ 它住在 App.tsx 而不是 dict-core：dict-core 依赖 `node:sqlite`，浏览器端引不了
 *    （`dict-labels` 存在的理由就是这个）。而这条判据不是"映射表"，也不该塞进 dict-labels。
 */
export function readingBelongsTo(
  r: ItReading, entryId: number | null, allEntryIds: (number | null)[],
): boolean {
  if (entryId === null || r.entryIds.length === 0) return false;
  if (!r.entryIds.includes(entryId)) return false;
  const known = allEntryIds.filter((x): x is number => x !== null);
  return !(known.length > 1 && known.every((x) => r.entryIds.includes(x)));
}

// ⭐ it **早就**按 `entryId` 断组了 —— `entry` 是 (词性, 词源, seq) 三元组，
//    所以跨词源的合并在 it 上本来就不会发生。2026-09-12 只是把 `etym` 一起带出来，
//    好让视图印出「词源 ①②③」**说明为什么分成了这几块**。
// ⚠️ 我最初按"数据形状"量出 it 有 1,005 个词中招，那是错的：
//    **量的是数据，不是这个组件真正的分组键**（`[[measure-landing-not-source]]`）。
export function groupItSenses(senses: ItSense[]): {
  pos: string | null; entryId: number | null; etym: string | null; senses: ItSense[];
}[] {
  const groups: { pos: string | null; entryId: number | null;
    etym: string | null; senses: ItSense[] }[] = [];
  for (const s of senses) {
    const last = groups[groups.length - 1];
    // ⚠️ `entryId` 为空 ＝ **我们没有这条义项的词条归属**，不是「归属不同」。
    //    与 `sameEtymGroup` 同一条道理：不知道就别在页面上画线
    //    （es 的 `pasar` 就是这么被断成两个「动词」组的）。it 的 `entry_id`
    //    填了 99.5%，所以这一条今天几乎不触发 —— **照样写，判据是结构性的**。
    const sameEntry = last === undefined || last.entryId === null || s.entryId === null
      ? true : last.entryId === s.entryId;
    if (last && last.pos === s.pos && sameEntry && sameEtymGroup(last.etym, s.etymKey ?? null)) {
      last.senses.push(s);
      if (last.entryId === null) last.entryId = s.entryId;
      if (last.etym === null) last.etym = s.etymKey ?? null;
      continue;
    }
    groups.push({ pos: s.pos, entryId: s.entryId, etym: s.etymKey ?? null, senses: [s] });
  }
  return groups;
}

// 🔴 导出供 `contract-check.tsx` 用：那道闸把真实数据喂进这个组件、渲染成 HTML 再断言。
//    2026-08-16 之前我所有的闸都在数据库里自查，而用户从界面上挑出三个我完全看不见的缺陷
//    （词性标题显示成英文原始串 / 专名被归到「短语」/ 有义项却整块不渲染）——
//    那三个的共同点是**只在渲染之后才存在**，查库和查接口都查不到。
// 一条例句。原文 + 中文 + 出处，三层都可能缺（出处只有 6.7% 有）。
function ItExampleView({ ex, index }: { ex: ItExample; index: number }) {
  return (
    <div className="sense-example" style={EXAMPLE_LINE_STYLE}>
      {/* B31：源头例句标签（搭配…）。键没映射就不印 —— 不拿英文键兜底（契约闸全值域查漏） */}
      <div className="ex-it" lang="it"><WikiText text={ex.text} />{ex.tags ? ex.tags.split('|').filter((t) => IT_EXAMPLE_TAG_LABELS[t]).map((t) => (
        <span key={t} className="ex-chip">{IT_EXAMPLE_TAG_LABELS[t]}</span>)) : null}</div>
      {ex.zh && <div className="ex-zh"><WikiText text={ex.zh} /></div>}
      {/* 2026-12-04（it 美化，照 es/en）：出处排在最下面、破折号引出 —— 与两门同形。
          it 库 `example.ref` 非空 5,876 条（15.4%），以前只印一个裸字符串。 */}
      {itRefText(ex.ref) && <div className="ex-ref"><span className="ex-ref-from">——</span> {itRefText(ex.ref)}</div>}
    </div>
  );
}

// 关系分组的**纯展示**组件。语言无关：只认 {kind, targets:[{word, 可点}]}。
// 🔴🔴 **2026-09-13 取消截断**（原来服务层每类只给前 12 个，这里补一句「共 N 个」）。
//    用户看 `branca` 问「近义 …共 13 个，没有全部展开？」——**没有**，第 13 个
//    `specializzazione` 藏着，而那句「共 13 个」既不可点也不说少了哪个。
//    ⭐ **en 早就把这条路走完了**（见 en 词条级关系那段注释）：原来 `slice(0,20)` + `+N`，
//      结论是「`+N` 比静默丢好，但仍是**看不到内容的死胡同**」⇒ 不折叠。
//      那个结论当时只落在 en 一门，it/fr/pt 三门照旧截着 ——
//      藏起来的量：it 131,888 个目标（21.5%）/ fr 22,264（7.0%）/ pt 15,546（10.9%）。
//    ⚠️ 用户 2026-09-10 已经定过同一条：「你不要擅自折叠信息」。
// 🔴 2026-08-27 从 `ItRelationGroups` 抽出来，因为 fr 阶段 5 补做关系层之后要渲染
//    同一个形状。抄第二份就是 `[[refactor-mindset-code-quality]]` 里用户点名的那件事
//    （同一文件内 REGION_LABELS 与 REGION_ZH 两张西语地区表已经重复过一次）。
// ⚠️ 两个语种的服务端字段名不同（it 叫 `linkable`、fr 叫 `clickable`），
//    这里**两个都认** —— 与其改动已经跑绿的服务端契约，不如在展示层容纳差异。
// 2026-11-17 界面改版：长列表默认收起。
// 🔴 用户 2026-09-10 定过「不要擅自折叠信息」—— 那条针对的是**静默丢弃**
//    （`slice(0,12)` 且一个字都不说，读者不知道自己没看全）。
//    这里：默认收起 + 明确的「展开其余 N 个」+ 能再收起，信息一个不少、随时可以看全，
//    与 `docs/DISPLAY_EXTREMES.md` §四「折叠可以，死胡同不行」一致。
// 契约闸用：渲染前置 `globalThis.__EXPAND_ALL__ = true` ⇒ 所有折叠默认展开，
// 断言仍能验证完整内容。浏览器里没人设置它，恒为 false。
const expandAll = () => !!(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__;

// 2026-11-30（用户定）：关系每类**默认只露一行**（8 个）——20 个会在 920px 里
// 排成两三行，把义项淹没。超出的仍可「再显示」。
const REL_PREVIEW = 8;
const SENSE_PREVIEW = 6;
/** 点一次「展开其余」追加多少项。2026-11-23：从「一次全展开」改成分页。 */
const REL_PAGE = 100;
/** 2026-11-30（用户定）：关系每点一次「⋯」**最多多加两行**（约 16 个词）。 */
const REL_STEP = 16;

/** 例句左竖线：**每条竖线自身从浅到深**的纵向渐变（顶部 --ex-line-1 → 底部 --ex-line-4）。
 *  2026-12-17 用户定：不是逐条换色（一条浅一条深），而是每条都走同一段 4 档渐变。
 *  用 2px x 100% 背景画在透明的 2px border-left 区域上，不改变原有缩进/宽度；
 *  ⚠️ 只给真实例句传；`CollapsibleExamples` 的「再显示/展开其余」按钮行不传，
 *  保持 `.sense-example` 默认的 `--border`，不参与渐变。 */
const EXAMPLE_LINE_STYLE: CSSProperties = {
  borderLeftColor: 'transparent',
  backgroundImage: 'linear-gradient(to bottom, var(--ex-line-1), var(--ex-line-2), var(--ex-line-3), var(--ex-line-4))',
  backgroundRepeat: 'no-repeat',
  backgroundSize: '2px 100%',
  backgroundPosition: 'left top',
  backgroundOrigin: 'border-box',
};

/** 单组长尾的分页展开。`expandAll()`（渲染闸）下直接全量，闸才能验完整内容。 */
function usePaged(total: number, initial: number, step = REL_PAGE) {
  const [shown, setShown] = useState(initial);
  const limit = expandAll() ? total : Math.min(shown, total);
  return {
    limit,
    rest: total - limit,
    more: () => setShown((n) => Math.min(n + step, total)),
    less: () => setShown(initial),
    /** 2026-12-01：一次全展开（`time` 647 条靠 +16 要点 40 次）。 */
    all: () => setShown(total),
  };
}

/** 例句长尾的分页展开。`step` 默认 10 —— 例句比关系词重，一次 100 条引文太长。 */
function CollapsibleExamples<T>({ items, limit, render, step = 10, inList = false }: {
  items: T[]; limit: number; step?: number;
  /** 渲染在 `<ul>` 里时按钮必须包成 `<li>`，否则是非法 HTML。 */
  inList?: boolean;
  render: (x: T, i: number) => ReactNode;
}) {
  const { limit: n, rest, more, less } = usePaged(items.length, limit, step);
  const More = inList ? 'li' : 'span';
  const showMore = rest > 0;
  const showLess = !expandAll() && n > limit;
  return (
    <>
      {items.slice(0, n).map(render)}
      {/* 2026-12-14：展开与收起合并到**同一个容器**（原来各占一个 li，会排成两行）。 */}
      {(showMore || showLess) && (
        <More className={inList ? 'sense-more-row' : 'ex-more-row'}>
          {showMore && (
            <button className="rel-more ex-more" type="button" onClick={more}>
              再显示 {Math.min(step, rest)} 条（剩 {rest}）
            </button>
          )}
          {showLess && (
            <button className="rel-more ex-more" type="button" onClick={less}>收起</button>
          )}
        </More>
      )}
    </>
  );
}

function CollapsibleSenses({ senses, render, limit = SENSE_PREVIEW, itemTag = 'li' }: {
  senses: unknown[];
  render: (s: any) => ReactNode;
  limit?: number;
  /** 放在 `<ol>/<ul>` 里用 `li`，放在普通容器里用 `div`（de 的变形网格）。 */
  itemTag?: 'li' | 'div';
}) {
  const [open, setOpen] = useState(false);
  const shown = (open || expandAll()) ? senses : senses.slice(0, limit);
  const More = itemTag;
  return (
    <>
      {shown.map(render)}
      {senses.length > limit && (
        <More className="sense-more-row">
          <button className="rel-more" type="button" onClick={() => setOpen((v) => !v)}>
            {open ? '收起' : `展开其余 ${senses.length - limit} 条`}
          </button>
        </More>
      )}
    </>
  );
}

function RelationTargets({ targets, onWord, allowAll = false }: {
  targets: Array<{ word: string; clickable?: boolean; linkable?: boolean }>;
  onWord: (w: string) => void;
  /** 2026-12-01（用户定）：词条级长列表给一个「全部 N」的逃生口。
   *  义项级/别的语种不传，保持原来的「⋯ 每次 +16」。 */
  allowAll?: boolean;
}) {
  // 2026-11-23：一次全展开改成**每次 +100**（2,000 项一次进 DOM 没有意义）。
  const { limit, rest, more, less, all } = usePaged(targets.length, REL_PREVIEW, REL_STEP);
  const shown = targets.slice(0, limit);
  return (
    <>
      {shown.map((t, i) => (
        <span className="rel-item" key={`${t.word}-${i}`}>
          {(t.clickable ?? t.linkable)
            ? <a className="rel-link" href={`#${hashFor(t.word)}`}
                 onClick={(ev) => { ev.preventDefault(); onWord(t.word); }}>{t.word}</a>
            : <span className="rel-plain">{t.word}</span>}
        </span>
      ))}
      {rest > 0 && (
        <>
          <button className="rel-more rel-more-sym" type="button" onClick={more}
                  title={`展开（还有 ${rest} 个）`}>⋯</button>
          {/* 剩余超过两次点击的量才给「全部」—— 少的时候「⋯」就够了。 */}
          {allowAll && rest > REL_STEP * 2 && (
            <button className="rel-more rel-all" type="button" onClick={all}
                    title={`一次显示剩余 ${rest} 个`}>全部 {rest}</button>
          )}
        </>
      )}
      {!expandAll() && limit > REL_PREVIEW && (
        <button className="rel-more rel-more-sym" type="button" onClick={less} title="收起">⌃</button>
      )}
    </>
  );
}

function RelationGroups({ groups, onWord }: {
  groups: Array<{
    kind: string;
    targets: Array<{ word: string; linkable?: boolean; clickable?: boolean }>;
  }>;
  onWord: (w: string) => void;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="rel-groups">
      {groups.map((g) => (
        <div className="rel-group" key={g.kind}>
          <span className="rel-kind">{REL_LABELS[g.kind] || g.kind}</span>
          <RelationTargets targets={g.targets} onWord={onWord} />
        </div>
      ))}
    </div>
  );
}

/**
 * 意语关系分组（2026-12-04 美化）。
 *
 * 与 en/es 的关系行同构：组顺序固定（近义→反义→上位→下位→整体→部分→同类→异体），
 * 标签到目标两列 grid —— 换行后对齐第一个关系词、分隔点跟在词后而不是行首。
 * 🔴 不改共用 `RelationGroups`：fr/pt/de/ja/ko/vi/ru 仍在用它，本轮只动 it
 *    （「只动当前语言」）。
 * 🔴 `alt_of` 在共用 `REL_LABELS` 里没有名字（en/ja/ko 有专属表，it/fr/pt/de 没有）
 *    ⇒ 之前 it 页面上直接印英文 `alt_of`（7,995 条）。这里走 `IT_RELATION_LABELS`。
 */
function ItRelationGroups({ groups, onWord, allowAll = false }: {
  groups: ItRelationGroup[]; onWord: (w: string) => void; allowAll?: boolean;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="rel-groups">
      {[...groups].sort((a, b) => itRelationRank(a.kind) - itRelationRank(b.kind)).map((g) => (
        <div className="rel-group it-rel-row" key={g.kind}>
          <span className="rel-kind">{IT_RELATION_LABELS[g.kind] ?? REL_LABELS[g.kind] ?? g.kind}</span>
          <span className="it-rel-targets">
            <RelationTargets targets={g.targets} onWord={onWord} allowAll={allowAll} />
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * 法语关系分组（2026-12-10 对齐 en/es/it）。
 *
 * 与 en/es/it 同构：组顺序固定（近义→反义→上位→下位→整体→部分→同类），
 * 标签到目标两列 grid（换行后对齐第一个关系词、分隔点跟在词后），
 * 词条级传 `allowAll` 给长列表一个「全部 N」的出口。
 * 🔴 共用 `RelationGroups` 不能改：pt/de/ja/ko/vi/ru 仍在用它，本轮只动 fr。
 * 🔴 关系名走 `FR_RELATION_LABELS`：共用 `REL_LABELS` 是「近义」不是「近义词」，
 *    与 en/es/it 的统一用词差一个「词」字（`[[dict-labels-package]]`）。
 */
function FrRelationGroups({ groups, onWord, allowAll = false }: {
  groups: FrRelationGroup[]; onWord: (w: string) => void; allowAll?: boolean;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="rel-groups">
      {[...groups].sort((a, b) => frRelationRank(a.kind) - frRelationRank(b.kind)).map((g) => (
        <div className="rel-group fr-rel-row" key={g.kind}>
          <span className="rel-kind">{FR_RELATION_LABELS[g.kind] ?? REL_LABELS[g.kind] ?? g.kind}</span>
          <span className="fr-rel-targets">
            <RelationTargets targets={g.targets} onWord={onWord} allowAll={allowAll} />
          </span>
        </div>
      ))}
    </div>
  );
}

export function ItalianEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: ItEntry; speakLocale: string; onWord: (w: string) => void;
  onPhrase?: (text: string) => void;
  speak: (word: string, locale: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  const [openItGroups, setOpenItGroups] = useState<Record<number, boolean>>({});
  // 2026-12-04（it 美化，照 es）：**「仅显示释义 / 全部信息」**主开关。
  //   仅释义时藏：英文/意语定义、义项关系、义项例句；
  //   保留：词头、音标、词性分组、中文释义、徽标、词源、条数，
  //   以及词形/搭配/其他例句/词条级关系这些**并列板块**。
  //   ⚠️ 与例句开关同一套机制：body 类 + localStorage，视觉开关不重渲染。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-it-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('it-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-it-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => { document.body.classList.remove('it-minimal'); document.body.classList.remove('lang-minimal'); };
  }, [applyMinimal, minimal]);
  // 2026-12-04（it 美化，照 es/en）：词头吸顶，但**实测高度 ≥140px 就不吸顶**。
  //   判据用渲染出来的高度，不用词长代理 —— 同样的词长在不同视口下占的屏不一样。
  const headerRef = useRef<HTMLElement | null>(null);
  const [tallHeader, setTallHeader] = useState(false);
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => setTallHeader(el.getBoundingClientRect().height >= 140);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 2026-12-04（it 美化）：义项例句默认 2 条，其余**一次展开**（与 es/en 一致；
  //   原来用共享的 `CollapsibleExamples` 每次 +10，四门两种说法）。
  const [openItExamples, setOpenItExamples] = useState<Record<string, boolean>>({});
  // 2026-12-04（it 美化，照 en/es）：主行最多 3 种读音（主音 + 2 条「另一读音」），
  //   第 4 种起收进「更多 (N)」。原来固定只印 2 条 alt —— 3,358 个词形的
  //   第 3 条起**页面上看不到**（最多 10 种）。it 库 `pronunciation.region` 全空，
  //   所以没有地区标签可印（不是没抽，是这一列 120 万行都没有值）。
  const [openMorePron, setOpenMorePron] = useState(false);
  // 分组结果在两处用到（渲染、以及算词源序号），先算一次。
  // 2026-12-08（用户定 B）：先按词源聚拢（it 385 个词形受影响，如 `cocco`）。
  // 2026-12-09（B42 的 it 先行）：例句标签里的 `collocation` 不进普通例句区。
  // 2026-12-11（P2）：多词表达**直接读 `phrase` 表**（A 已入表）。
  const isCollocIt = (x: { tags?: string | null }) =>
    (x.tags ?? '').split('|').includes('collocation');
  const itPhraseItems = entry.collocations;
  const itLooseExamples = entry.examples.filter((x) => !isCollocIt(x));
  const itGroups = groupItSenses(sensesByEtymFirstSeen(entry.senses));
  const jumpToSense = useSenseJump(itGroups, setOpenItGroups);
  const itEtymOrder = etymOrder(itGroups);
  // 2026-12-04（it 美化，照 es）：标题报「共 N 条 · 词源 ① N」；
  //   无词源的义项单独成「词源 #」一支（`sameEtymGroup` 已按「未知独立成组」）。
  const itSenseCountByEtym = new Map<string, number>();
  for (const g of itGroups) {
    if (g.etym) itSenseCountByEtym.set(g.etym, (itSenseCountByEtym.get(g.etym) ?? 0) + g.senses.length);
  }
  // 2026-12-09（fr/en/es 同款）：有正文、无义项的词源也参与编号（「词源 ② · 0 条」）。
  const itOrphanEtymKeys = filterOrphanEtymKeys(
    Object.keys(entry.etymologyTexts ?? {})
      .filter((k) => !itSenseCountByEtym.has(k)
        && !!etymologyDisplay(entry.etymologyTexts?.[k])).sort(), itEtymOrder);
  for (const k of itOrphanEtymKeys) itSenseCountByEtym.set(k, 0);
  const itEtymOrderAll = new Map(itEtymOrder);
  for (const k of itOrphanEtymKeys) itEtymOrderAll.set(k, itEtymOrderAll.size + 1);
  const itUnlabeled = entry.senses.filter((s) => !s.etymKey).length;
  const itNoEtym = entry.senses.length > 0
    && new Set(entry.senses.map((s) => s.etymKey ?? null)).size <= 1
    && !Object.values(entry.etymologyTexts ?? {}).some((t) => !!etymologyDisplay(t));
  const itHasUnlabeled = itUnlabeled > 0 && itUnlabeled < entry.senses.length;
  const itEtymologySummary = (() => {
    const n = entry.senses.length;
    const parts = [...itSenseCountByEtym.entries()]
      .sort((a, b) => (itEtymOrderAll.get(a[0]) ?? 99) - (itEtymOrderAll.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    const tail = (itUnlabeled > 0 && itSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {itUnlabeled}</> : null;
    // 有未标注支时不能再省略单支：否则页面上只有「词源 ② 5」、没有 ①。
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(itEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  const itEtymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof itGroups)[number]; gi: number }[];
  }[] = [];
  itGroups.forEach((grp, gi) => {
    const last = itEtymRuns[itEtymRuns.length - 1];
    if (!last || last.key !== grp.etym) itEtymRuns.push({ start: gi, key: grp.etym, groups: [] });
    itEtymRuns[itEtymRuns.length - 1].groups.push({ grp, gi });
  });

  // 2026-12-09（fr/en/es 同款）：无义词源 runs + 渲染顺序 = 有义项 → 无义项(0 条) → 词源 #。
  const itOrphanRuns: typeof itEtymRuns = itOrphanEtymKeys.map((k, i) => ({
    start: itGroups.length + i, key: k, groups: [],
  }));
  const itEtymRunsAll = [
    ...itEtymRuns.filter((r) => r.key !== null),
    ...itOrphanRuns,
    ...itEtymRuns.filter((r) => r.key === null),
  ];
  // 组头读音归属判据（`readingBelongsTo`）用的「本页全部词条 id」——算一次，别在 map 里重算。
  const itAllEntryIds = itGroups.map((g) => g.entryId);
  // 2026-12-07：复数移进词形区时，**单复同形**的词（复数 = 词头本身）不再重复列一行 ——
  // 它会变成一个指向自己的链接，且 `numberNote` 已经把这个事实说出来了。
  const itPluralForms = entry.plurals.filter((p) => p.form !== entry.word);
  const isVerb = !!entry.pos && entry.pos.split('/').includes('v');
  const isNoun = !!entry.pos && entry.pos.split('/').some((p) => p === 'n' || p === 'name');
  // 2026-12-04（it 美化，照 es 2026-12-03）：**无释义的词条不再标词性徽标** ——
  // 补收词头的 `adj` 是从变形形反推的结构信息，没有释义撑着只会让读者困惑
  // （`piante` 等）。有义项才显示。
  const showStubPos = entry.senses.length > 0
    && entry.isLemma && !!entry.pos && !entry.senses.some((s) => s.pos);
  // 🔴 2026-08-21 词头徽标的**归属守卫**。
  //    `isNoun`/`isVerb` 读的是 `dict.pos`（`contr/n/v` 这样的**词形级**斜杠串），
  //    只要这个拼写有一种名词用法就为真；而 `entry.gender`/`plural`/`aux` 同样是
  //    词形级汇总 —— 两个词形级的东西凑在一起，就把只对某一个词条成立的属性
  //    顶到了整词头上：`la` 显示「阳性」（那是名词「音名拉」的性，冠词/代词是阴性）、
  //    `di` 显示「阴性 单复同形」、`anche`（也）显示「阴性」、`fare` 显示「复数 fari」
  //    （`fari` 是 `faro` 灯塔的复数）。全库 7,527 个词形，**几乎全是最高频词**。
  //    ⇒ 归属不明就不显示。错比缺更伤权威。
  //    ⚠️ 判据用 `posWithSenses`（**有可见义项**的词条词性），不是 `dict.pos`：
  //       `acqua` 的 `pos='n/v'` 里那个 v 是 `acquare` 的变位形、一条义项都没有，
  //       它的「阴性 复数 acque」完全正确，不能跟着一起藏。
  //    ⏳ 这是止血。把徽标下沉到各个词性分组是正解，要先给 entry 层补性/复数，已记账。
  //    ⚠️ 判据第一版写成「≥2 种词性就算归属不明」，被契约闸逮到造成 92 处回归：
  //       `cecchino`(noun+name 姓氏)、`sagro`(adj+noun)、`100enne`(adj) 的复数形全没了。
  //       意语里**名词/专名/形容词共享性数系统**（`sagri` 对形容词和名词都适用），
  //       它们之间根本不冲突 —— 冲突只发生在**混进了没有性数的词类**时（冠词/代词/介词/动词）。
  //    ⚠️ 助动词/变位类/及物性更简单：它们**只可能属于动词**，不存在归属歧义 ⇒
  //       有动词义项就显示（`fare` 的 aux=avere 是对的；`acqua` 没有动词义项，
  //       它那个 aux 来自同形的 `acquare`，所以不显示）。
  const NOMINAL = new Set(['noun', 'name', 'adj']);
  const posScope = entry.posWithSenses ?? [];
  // posScope 为空 = 该词形没有自己的义项（纯变形形如 `piante`）⇒ 没有证据说明有冲突，
  // 保持原行为，别把「不知道」当成「有歧义」。
  const nounBadge = posScope.length === 0 ? isNoun : posScope.every((p) => NOMINAL.has(p));
  const verbBadge = posScope.length === 0 ? isVerb : posScope.includes('verb');
  // 2026-12-10（用户定）：与 es/fr/pt 统一读义项层；义项 m/f 冲突时不印「阴阳性」。
  const headGender = headGenderOf(entry.gender, entry.senses.map((s) => s.gender));
  return (
    <article className="entry-detail">
      <header ref={headerRef}
              className={`entry-header${tallHeader ? ' entry-header-tall' : ''}`}>
        <h2 className="entry-word">{entry.word}</h2>
      </header>

      {/* 音标行。🔴 2026-08-18 阶段 8：`entry.ipa` 现在来自 `pronunciation` 表
          （原来是 `dict.ipa` 列）—— 513,775 个词形因此**第一次有音标可显示**。
          多读音的词（99,048 个）把其余读音并排列出：`ancora` 名词「锚」ˈaŋkora
          与副词「还」aŋˈkora 是真的两个读音，只显示一个等于告诉用户另一个是错的。
          ⚠️ 严式转写用方括号，音位式用斜杠 —— 定界符的差别本身是信息（六语种存裸约定）。*/}
      {entry.ipa && (() => {
        // 2026-12-04（it 美化，照 en/es）：主行最多 3 种，其余「更多」。
        //   主音的定界符跟着它自己的记法：85 条主音是窄式（`[...]`），
        //   原来一律包 `/.../` —— 把窄式标成音位式，是**说错**不是排版。
        const main = entry.readings.find((r) => r.isPrimary) ?? null;
        const alts = entry.readings.filter((r) => !r.isPrimary);
        const inline = alts.slice(0, 2);
        const rest = alts.slice(2);
        const moreOpen = openMorePron || expandAll();
        const delim = (notation: string, ipa: string) =>
          notation === 'narrow' ? `[${ipa}]` : `/${ipa}/`;
        return (
          <div className="phonetic-row">
            <button className="phonetic-btn" onClick={() => speak(entry.word, speakLocale)}
                  disabled={!canSpeak} title={canSpeak ? '播放语音' : '暂无音源'} type="button">
              <span className="phonetic-value">{delim(main?.notation ?? 'phonemic', entry.ipa)}</span>
              <SpeakerIcon />
            </button>
            {/* 2026-12-07（用户定）：与 en/es 一致 —— 行内每条读音都保留胶囊外壳；
                没有独立播放的用 `is-static`（不可点、无喇叭），不再用 `.phonetic-alt`
                画成纯文本（那是 2026-11-25 的旧决定，跨门不一致）。 */}
            {inline.map((r) => (
              <span className="phonetic-btn is-static" key={r.ipa}
                    title="暂无音源">
                <span className="phonetic-value">{delim(r.notation, r.ipa)}</span>
              </span>
            ))}
            {moreOpen && rest.map((r) => (
              <span className="phonetic-more-row" key={r.ipa}>
                <span className="phonetic-more-values">
                  <span className="phonetic-value">{delim(r.notation, r.ipa)}</span>
                </span>
              </span>
            ))}
            {rest.length > 0 && !expandAll() && (
              <button className="phonetic-more-btn" type="button"
                      onClick={() => setOpenMorePron((v) => !v)}>
                {moreOpen ? '收起' : `更多 (${rest.length})`}
              </button>
            )}
          </div>
        );
      })()}

      {/* 真人录音（阶段 6a 收的 12,188 条 URL）。放在合成音之前 ——
          方针④的三级兜底是「真人 > 工具生成 > 浏览器 TTS」，顺序就是权威顺序。 */}
      <HumanAudioRow
        audios={entry.audios}
        word={entry.word}
        fallback={() => speak(entry.word, speakLocale)}
        regionLabel={itAudioRegion as (r: string) => string}
      />

      {/* 意语本质徽标：动词看助动词/变位类/及物性，名词看性别/复数；CEFR 难度贯穿所有词性 */}
      <div className="entry-meta-row entry-badges">
        {/* 2026-12-04（it 美化，照 es 2026-12-03）：CEFR 加前缀 —— 读者不知道 `A1` 是什么。 */}
        {entry.level && <span className={`badge cefr cefr-${entry.level[0]}`}>CEFR {entry.level}</span>}
        {nounBadge && headGender && (
          <span className={`badge g g-${headGender}`}>
            {GENDER_LABELS[headGender] || headGender}性
          </span>
        )}
        {verbBadge && entry.aux && (
          <span className={`badge aux aux-${entry.aux}`}>{IT_AUX_LABELS[entry.aux]}</span>
        )}
        {verbBadge && entry.conj && (
          <span className="badge conj">{IT_CONJ_LABELS[entry.conj] || entry.conj}</span>
        )}
        {/* 2026-12-04（it 美化，照 es G32）：及物性/代动词用语义色（玫红/紫），
            与 es 同一套 —— 原来只是灰底 tag，和「地区/语域」混在一起看不出来。 */}
        {verbBadge && entry.transitivity && (
          <span className="badge tag trans">{TRANS_LABELS[entry.transitivity] || entry.transitivity}</span>
        )}
        {entry.pronominal && <span className="badge tag refl">代动词</span>}
        {showStubPos && <span className="badge pos">{posLabel(entry.pos)}</span>}
      </div>
      {/* 🔴 2026-08-16 去掉 `entry.isLemma &&`（用户查 `TVTB` 时发现的）。
          `is_lemma` 是七月压平结构时打的标，那会儿还没有 entry/sense 分层，
          它被当成了「值不值得显示释义」的代理 —— 而**「不是变形」和「是词元」不是一回事**：
          `TVTB`（缩写）、`e pur si muove`（伽利略名言）、`colibri`（蜂鸟）都被标 0，
          于是有义项也整块不渲染。实测 **8,552 个词形**（有义项词形的 2.5%）中招。
          现在判据就是事实本身：有可见义项就显示。es 早已是这个写法（它做过义项分层重构）；
          fr/pt/de 三个渲染器仍留着老条件，记在 `it-CONVENTIONS` 待办，本轮不越界。 */}
      {/* 2026-12-04（it 美化，照 es）：无释义的词条把提示放进释义模块，
          不再让读者看到一个没有释义的页面、也不知道是坏事还是没发布。 */}
      {entry.senses.length === 0 && itOrphanEtymKeys.length === 0 && (
        <section className="entry-section entry-senses it-senses">
          <h3>释义<span className="section-count">（{itEtymologySummary}）</span></h3>
          <p className="detail-blank">暂无可发布的释义</p>
        </section>
      )}
      {entry.senses.length > 0 && (
        <section className={`entry-section entry-senses it-senses${itEtymRuns.length > 1 ? ' multi-etym it-multi-etym' : ''}`}>
          {/* 2026-12-04（it 美化，照 es）：标题报「共 N 条 · 词源 ① N」；
              多词源把相邻词性组包成一块、左侧画 ├/└ 分支符。 */}
          <h3>释义<span className="section-count">（{itEtymologySummary}）</span>
            <button className="examples-toggle" type="button"
                    aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
              {minimal ? '全部信息' : '仅显示释义'}
            </button>
            <ExamplesToggle disabled={minimal} />
          </h3>
          {itEtymRunsAll.map((run, runIdx) => (
            <div className={etymGroupClass(entry, itEtymRunsAll, runIdx, itSenseCountByEtym.size > 0, itNoEtym)} key={run.start}>
              {run.groups.length === 0 ? (
                <>
                  {/* 无义词源：正常一支编号（「词源 ② · 0 条」）+ 正文 +「暂无对应义项」。 */}
                  <EtymBlock groups={[{ etym: run.key }]} i={0} order={itEtymOrderAll}
                      texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                      countByEtym={itSenseCountByEtym}
                      forceHead={!(itEtymOrder.size === 0 && itOrphanEtymKeys.length === 1)} />
                  <div className="etym-orphan-note">暂无对应义项</div>
                </>
              ) : (
                <>
              {/* 词源分块（2026-09-12）。只在**真有多个词源**时出现；序号按出场顺序，
                  不回显源头编号（两个来源的编号不是同一个命名空间，见 etymOrder）。
                  词源（2026-09-14 接上正文；2026-10-27 B18 单词源也印，见 `EtymBlock`）。 */}
              {itNoEtym
                ? runIdx === 0 && <NoEtymologyBranch />
                : <EtymBlock groups={itGroups} i={run.start} order={itEtymOrderAll}
                    texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                    countByEtym={itSenseCountByEtym} forceHead={itHasUnlabeled} />}
              {/* 2026-12-04（it 美化，照 es）：无词源的义项也给它一个与「词源 ①」
                  同格式的标题（`entry_id` 有 2,288 条没填上），视觉统一 ——
                  只有词条确实有别的词源分支时才加，免得普通词条页顶一个「未标注」。 */}
              {run.key === null && itSenseCountByEtym.size > 0 && (() => {
                const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
                return (
                  <>
                    <div className="etym-label etym-unlabeled">
                      词源 <span className="etym-hash">？</span>
                      <span className="etym-count"> · {n} 条</span>
                    </div>
                    {/* 措辞只说到「未标注」为止：是我们建库时的关联缺口，不是源头明说过「没有词源」。 */}
                    <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                  </>
                );
              })()}
              {run.groups.map(({ grp, gi }) => (
                <div className="pos-group" key={gi}>
                  {grp.pos && (
                    <div className="pos-group-label">
                      {posLabel(grp.pos)}
                      {/* 🔴 2026-08-19：把**这一组专属的读音**标在组头上。
                          `ancora` 名词「锚」是 ˈankora、副词「还」是 anˈkora —— 以前两条读音
                          并排堆在词头，用户没法知道哪条配哪组义项（1,944 个同形异读词形）。
                          ⚠️ 判据是「这条读音**专属**于本词条」——共用读音已经在词头那行
                          显示过，再铺一遍只是重复。这里回答的是「这一组有没有自己的读音」，
                          与「这一组该读什么」是两个问题。
                          🔴 2026-08-19：判据搬进 `readingBelongsTo`（dict-core），
                          组件与契约闸**共用同一份实现** —— 判据分两份写就会像上次那样
                          在闸里报 67 条假红。 */}
                      {/* ⚠️ 只在**分了多组**时标：单组页面上，词头那行已经把读音显示过了，
                          再在组头重复一遍是噪声（`braccio` 只有一个名词组）。 */}
                      {(itGroups.length > 1 ? entry.readings.filter(
                        (r) => readingBelongsTo(r, grp.entryId, itAllEntryIds)) : [])
                        .slice(0, 1).map((r) => (
                          <span className="pos-group-ipa" key={r.ipa}>
                            {r.notation === 'narrow' ? `[${r.ipa}]` : `/${r.ipa}/`}
                          </span>
                        ))}
                    </div>
                  )}
                  <ol className="sense-list">
                    {(openItGroups[gi] || expandAll() ? grp.senses : grp.senses.slice(0, SENSE_PREVIEW)).map((s, si) => (
                      <li className="sense-item" id={`sense-${s.id}`} key={si}>
                        <div className="sense-zh">
                          {s.zh || <span className="sense-missing">（待补）</span>}
                          <ItSenseChips
                            sense={s}
                            entryGender={entry.gender}
                            entryTrans={entry.transitivity}
                            entryPronominal={entry.pronominal}
                          />
                        </div>
                        {/* 🔴 2026-08-16 补上 `s.it`（用户问「怎么没见过 en 和 it 同时出现」时发现的）。
                            阶段 1.5–3 往库里导了 89,531 条**意语原文释义**，接口也一直在返回，
                            但这里只渲染了 `s.en` —— 于是那批全部看不见。
                            实测 52,909 条义项 en+it 都有、36,245 条**只有 it**（英文版没收的义项）。
                            样式复用 es 那套 `.sense-src`，EN / IT 两个语言标记并排。
                            2026-12-04（it 美化，照 es）：默认压 3 行 + 「全文」，DOM 仍是全文
                            —— 读取路径（复制/闸）不受影响。 */}
                        {s.en && (
                          <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
                            <span className="sense-src-lang">EN</span><WikiText text={s.en} />
                          </ClampText>
                        )}
                        {s.it && (
                          <ClampText className="sense-src" lang="it" toggleClass="clamp-toggle-src">
                            <span className="sense-src-lang">IT</span><WikiText text={s.it} />
                          </ClampText>
                        )}
                        {/* 2026-12-04：异体指针（7,995 条）——服务层一直在返回，
                            展示层从来没见过（见 `ItSense.altOf` 的注释）。
                            位置照 en：原文定义之后、关系之前。 */}
                        {s.altOf.length > 0 && (
                          <div className="sense-altof">
                            异体：{s.altOf.map((a, i) => (
                              <span className="rel-item" key={i} title={a.zh ?? undefined}>{i > 0 && '、'}{a.target}</span>
                            ))}
                          </div>
                        )}
                        {/* 🔴 这条义项自己的语义关系（2026-09-12 补）。
                            起因：用户问块序时我才发现 it/fr 的义项里**根本没有关系块** ——
                            而库里 it 有 27,993 条、fr 有 31,136 条可见关系是挂在义项上的，
                            一直被当成词条级渲染 ⇒ **归属丢了**，读者看不出「近义 X」
                            属于第 1 条义项还是第 5 条。受影响的多义项词 it 4,721 / fr 4,946。
                            与 de 例句那次同一个形状：数据全对、接口有字段、**组件没读**
                            （`[[it-display-layer-stage8]]`）。
                            ⚠️ 位置按六门规范序列：原文定义之后、例句之前
                            （`contract-check-layout.tsx`）。
                            ⚠️ 词条级那一份现在只留 `sense_id` 为空的 + 挂在隐藏义项上的，
                            并去掉了与义项级重复的 (类型, 目标) —— 否则同一条印两遍
                            （it 9,173 组 / fr 7,153 组，见 `relations.ts`）。 */}
                        {s.relations.length > 0 && (
                          <div className="sense-rels">
                            <ItRelationGroups groups={s.relations} onWord={onWord} />
                          </div>
                        )}
                        {/* 挂在这条义项上的例句。中文 100%（阶段 5 全量翻译），
                            所以这里不做「有没有中文」的分支 —— 有就一定有。
                            2026-12-04（it 美化，照 es）：默认 2 条，其余**一次展开**
                            （原来用共享组件每次 +10，两门两种说法）。 */}
                        <div className="it-sense-examples">
                          {(() => {
                            const exKey = `${gi}-${si}`;
                            const exOpen = !!openItExamples[exKey];
                            const exAll = s.examples.filter((x) => !isCollocIt(x));
                            const exShown = (exOpen || expandAll()) ? exAll : exAll.slice(0, 2);
                            return (
                              <>
                                {exShown.map((x, xi) => <ItExampleView ex={x} index={xi} key={xi} />)}
                                {exAll.length > 2 && (
                                  <div className="sense-example">
                                    <button className="rel-more ex-more" type="button"
                                            onClick={() => setOpenItExamples((v) => ({ ...v, [exKey]: !v[exKey] }))}>
                                      {exOpen ? '收起' : `展开其余 ${exAll.length - 2} 条`}
                                    </button>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </li>
                    ))}
                    {grp.senses.length > SENSE_PREVIEW && (
                      <li className="sense-more-row">
                        {!openItGroups[gi] && (
                          <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                        )}
                        <button className="rel-more sense-more-btn" type="button"
                                onClick={() => setOpenItGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                          {openItGroups[gi] ? '收起' : `…展开剩余 ${grp.senses.length - SENSE_PREVIEW} 条义项`}
                        </button>
                      </li>
                    )}
                  </ol>
                </div>
              ))}
                </>
              )}
            </div>
          ))}
        </section>
      )}
      {/* 整页没有义项时，词源正文也按「词源 N · 0 条」显示，不再走独立 OrphanEtym。 */}
      {entry.senses.length === 0 && itOrphanEtymKeys.length > 0 && (
        <section className="entry-section entry-senses it-senses">
          <h3>释义<span className="section-count">（{itEtymologySummary}）</span></h3>
          {itOrphanEtymKeys.map((k, i) => (
            <div className={etymGroupClass(entry, itOrphanEtymKeys.map((key) => ({ key })), i, false, false)} key={k}>
              <EtymBlock groups={[{ etym: k }]} i={0} order={itEtymOrderAll}
                  texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                  countByEtym={itSenseCountByEtym}
                  forceHead={!(itEtymOrder.size === 0 && itOrphanEtymKeys.length === 1)} />
              <div className="etym-orphan-note">暂无对应义项</div>
            </div>
          ))}
        </section>
      )}

      {/* 词形（2026-12-04，it 美化，照 es/en）：统一外壳「词形」+ 两个槽。
          逆向「变位形式/参见」= 这个词形属于谁；正向形式意语暂不提供（没有 `forms`）。
          原来是一个独立的「变位形式」区块，说明行是拼好的字符串（`braccio 的 阳性复数`）、
          原形不可点。现在服务层同时给结构化的 `inflItems`，这里渲染成 `原形（标签）`。 */}
      <WordFormsSection
        base={(entry.inflItems.length > 0 || entry.baseForms.length > 0) ? (
          <>
            {entry.baseForms.length > 0 && (
              <div className="exchange-list form-base-list">
                {entry.baseForms.map((bw) => {
                  const base = entry.bases.find((b) => b.word === bw);
                  const zhs = (base?.senses ?? []).map((s) => s.zh).filter(Boolean) as string[];
                  const CAP = 4;
                  const shown = zhs.slice(0, CAP).join('；');
                  return (
                    <span className="rel-item" key={bw}>
                      <a className="rel-link" href={`#${hashFor(bw)}`}
                        onClick={(e) => { e.preventDefault(); onWord(bw); }}>{bw}</a>
                      <span className="exchange-label">
                        （<strong className="form-base-tag">原形</strong>
                        {base?.pos && <>，{posLabel(base.pos)}</>}
                        {base?.aux && <>，{IT_AUX_LABELS[base.aux]}</>}
                        {base?.gender && <>，{GENDER_LABELS[base.gender]}性</>}
                        {zhs.length > 0 && (
                          <>，[{shown}
                            {zhs.length > CAP && <span className="base-more">… 共 {zhs.length} 义</span>}]
                          </>
                        )}
                        ）
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
            {entry.inflItems.length > 0 && (
              <div className="infl-notes it-infl-notes">
                {entry.inflItems.map((n, i) => (
                  <div key={i}>
                    {n.base ? (
                      <>
                        <a className="rel-link" href={`#${hashFor(n.base)}`}
                          onClick={(e) => { e.preventDefault(); onWord(n.base!); }}>{n.base}</a>
                        （{n.label}）
                      </>
                    ) : n.label}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : undefined}
        forms={nounBadge && (itPluralForms.length > 0 || entry.numberNote) ? (
          <>
            {/* 2026-12-07（用户定）：复数与「数」的信息从词头移到词形区。
                🔴 意语的双复数装不进单列 —— `braccio` 有 braccia（阴，人的手臂）
                与 bracci（阳，器物的臂）两个，全库约 2,000 个词这样；只显示一个
                等于告诉用户另一个不存在。 */}
            {itPluralForms.length > 0 && (
              <div className="exchange-list">
                {itPluralForms.map((p) => (
                  <span className="exchange-item" key={p.form}>
                    <a className="rel-link" href={`#${hashFor(p.form)}`}
                       onClick={(e) => { e.preventDefault(); onWord(p.form); }}>{p.form}</a>
                    （{p.gender
                      ? `${GENDER_LABELS[p.gender]}性复数`
                      : entry.plurals.some((x) => x.gender) && entry.gender
                        ? `${GENDER_LABELS[entry.gender]}性复数`
                        : '复数'}）
                  </span>
                ))}
              </div>
            )}
            {entry.numberNote && (
              <div className="exchange-list">
                <span className="exchange-item">
                  （{IT_NUMBER_NOTE_LABELS[entry.numberNote] || entry.numberNote}）
                </span>
              </div>
            )}
            {entry.plurals.some((p) => p.gender) && (() => {
              const shifted = entry.plurals.find((p) => p.gender)!;
              const others = entry.plurals.filter((p) => p !== shifted);
              return (
                <div className="it-note">
                  异性复数：单数 <b>{entry.word}</b>（{GENDER_LABELS[entry.gender || 'm']}）→ 复数{' '}
                  <b>{shifted.form}</b>（{GENDER_LABELS[shifted.gender!]}）
                  {others.length > 0 && (
                    <>；另有 <b>{others.map((p) => p.form).join('、')}</b>
                    （{GENDER_LABELS[entry.gender || 'm']}）</>
                  )}
                </div>
              );
            })()}
          </>
        ) : undefined}
        formsLabel="变化形式"
        baseLabel={entry.inflNotes.length > 0 ? '所属词条' : '参见'}
      />

      {/* 2026-12-09（B42 it 先行）：只显示有出处的例句搭配；LLM/kaikki 表先不显示。 */}
      <PhraseSection items={itPhraseItems} lang="it" onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {/* 挂不上具体义项的例句（39.0% 挂上了，其余在这里成块）。
          🔴 不硬塞进第一条义项 —— 那等于替源头做了一个它没做的判断，
          而例句挂错义项正是「用户会看到错的内容」那一类。 */}
      {itLooseExamples.length > 0 && (
        <section className="entry-section examples-section">
          {/* 2026-11-26（用户定）：有义项时叫「其他例句」—— 上面的义项里已经有例句，
              这一块只是没挂到义项的。无义项的变形页/补收词头没有「其他」可言，仍叫「例句」。 */}
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          <CollapsibleExamples items={itLooseExamples} limit={2}
            render={(x, i) => <ItExampleView ex={x} index={i} key={i} />} />
        </section>
      )}

      {entry.relations.length > 0 && (
        <section className="entry-section it-entry-relations">
          {/* 2026-12-04（it 美化，照 en/es）：与两门同名「词汇关系」；
              长列表给「全部 N」的逃生口（`allowAll`）。 */}
          <h3>词汇关系</h3>
          <ItRelationGroups groups={entry.relations} onWord={onWord} allowAll />
        </section>
      )}
    </article>
  );
}

// ============================================================================
// 法语词条视图 —— 法语专属，把本质特征做成一等展示：
// 助动词 avoir/être 徽标、动词三组、过去分词、形容词阴性形、名词不规则复数、不变形。
// 自包含，不复用 es/it 的视图。
// ============================================================================

function FrSenseChips({ sense, entryGender }: { sense: FrSense; entryGender?: string | null }) {
  const chips: { cls: string; text: string }[] = [];
  // 2026-12-10（对齐 es/it G48）：义项自己的性别在三种情况下显示 ——
  //   词头是双性（`mf`）、词头没有性别、义项性别与词头不同。单性且与词头相同
  //   则略（重复）。样式与 es/it 一致：只写「阳/阴」，不带冠词（`le/la` 已在
  //   「阳/阴」里隐含；FR_ARTICLE 那半截 2026-12-10 去掉）。
  if (sense.gender && (entryGender == null
      || entryGender === 'mf' || sense.gender !== entryGender)) {
    chips.push({ cls: `g g-${sense.gender}`, text: GENDER_LABELS[sense.gender] || sense.gender });
  }
  // 🔴 族 C（2026-08-27）：领域标签排在地区/语域**前面** —— 「植物学」这类
  //    回答的是「这条义项在说哪一行的事」，比「在哪儿说」「多正式」更先要知道。
  //    ⚠️ class 用 `top` 不是 `topic` —— `styles.css` 里已经有 `.sense-chip.top`
  //    （2026-08-12 专门改成描边绿，因为它原来的蓝和阳性 chip 只差 4% 浓度，
  //     用户实测「阳」和「化学」分不出来）。新造一个类名 = 那次调色白做。
  for (const t of mostSpecificTopics(sense.topics)) chips.push({ cls: 'top', text: TOPIC_LABELS[t] || t });
  for (const r of sense.regions) chips.push({ cls: 'reg', text: FR_REGION_LABELS[r] || r });
  for (const r of sense.registers) chips.push({ cls: 'lex', text: REGISTER_LABELS[r] || r });
  // 🔴 按**渲染出来的中文**判重（原因见 `dedupeChips`，这里是它的出处）。
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

/**
 * 这条读音该显示在哪儿：**返回 null = 词头那行**；返回词性 = 该词性的组头。
 *
 * 🔴 族 D「读音归属」（2026-08-27）。法文版每个词条各写各的音标，我们以前
 *    全堆在词头 —— `taper` 页头是 `/ta.pe/ /te.pœʁ/`，后者是**名词**（光纤锥，
 *    念英式）；`en` 的 A1 介词旁边摆着名词义的 /ɑ̃.ky.le/；`bon` 旁边是
 *    /ba.ta.jɔ̃/（bataillon 的缩写）。3,674 个词形跨词性读音不同。
 *
 * 🔴 **一个函数决定全部去向，每条读音恰好落一处。** 写成两个（"词头显示哪些"
 *    和"组头显示哪些"）就会出现漏显示或重复显示，而两边都自认为正确 ——
 *    `readingBelongsTo` 那条注释里记的 67 条假红就是判据分两份写出来的。
 *    契约闸 `contract-check-fr.tsx` 直接调本函数断言「恰好一处」。
 *
 * 判据（顺序即优先级）：
 *   ① 页面上只有一个词性组 ⇒ 词头那行已经把读音显示全了，组头再铺一遍是噪声
 *   ② 读音没有词性坐标（`legacy` 那 9,295 行）⇒ 判不了，放词头
 *   ③ 该词性我们一条义项都没有（`au` 的 symbol 之类）⇒ 没有组可挂，放词头
 *   ④ 该词性就是**主词性**（第一组，即 rank 1 那条义项的词性）⇒ 词头
 *   ⑤ 其余 ⇒ 归它自己的组头
 */
// 词头该印哪个性别徽标（收尾单 A2，2026-08-27）。**判据只许一份**：组件与契约闸共用。
//
// 🔴 起因：`mari` 词头印「阴阳性」。查下来 `dict.gender='mf'` **不是错值** ——
//    它是把两条义项的性**压平到词形上**的产物（r1 丈夫 m ／ r2 大麻 f），
//    与族 B 的徽标串味、`[[case-folding-contaminates-columns]]` 完全同源。
//    ⚠️ `entry` 层声明了 `gender` 列但**从没填过**（0/2,543,172），只能靠义项层。
//
// 🔴 我的记账把规模写成 7,460（＝全部 `mf` 词头）。实测分四个桶：
//      A 真通性  3,274  义项自己就说 mf（`dilettante`/`boss`，法语里真的通性）⇒ **印**
//      B 压平      265  义项分别是 m 和 f（`mari`/`livre`/`geste`）        ⇒ **不印**
//      C 单一性别  116  义项只说 m 或只说 f，而词头说 mf                    ⇒ **印义项那个**
//      D 无信息  3,805  义项层没有性别，词头是唯一来源                      ⇒ **印**（删了就什么都没有）
//    真缺陷 ＝ B + C ＝ **381**，不是 7,460。
//
// ⚠️ B 桶不印**不丢信息**：`FrSenseChips` 已经逐义项印性别（`entryGender` 那条线），
//    读者在义项行上看到「丈夫 阳」「大麻 阴」—— 比在词头印一个两边都不准的「阴阳性」好。
export function headGenderOf(
  wordGender: string | null, senseGenders: Array<string | null>,
): string | null {
  const gs = [...new Set(senseGenders.filter((g): g is string => !!g))];
  if (gs.length === 0) return wordGender;                  // D：义项没信息 ⇒ 词形级兜底
  if (gs.length === 1) return gs[0];                       // A（['mf']）与 C（['m']）
  if (gs.includes('m') && gs.includes('f')) return null;    // B：压平的 ⇒ 不印
  return wordGender;
}

/** @deprecated 用 `headGenderOf`；保留别名给既有闸。 */
export function frHeadGender(
  wordGender: string | null, senseGenders: Array<string | null>,
): string | null {
  return headGenderOf(wordGender, senseGenders);
}

export function frReadingSlot(
  r: { pos: string | null }, groupPoses: (string | null)[],
): string | null {
  const distinct = Array.from(new Set(groupPoses.filter((x): x is string => !!x)));
  if (distinct.length < 2) return null;            // ①
  if (!r.pos) return null;                         // ②
  if (!distinct.includes(r.pos)) return null;      // ③
  if (r.pos === distinct[0]) return null;          // ④
  return r.pos;                                    // ⑤
}

// 🔴 2026-09-12：分组键加上**词源** —— 用户看 en 的 `gore` 问「为什么有两轮名词/动词」，
//    那是三个同形异源的词，而只按词性合组会把两个不同源的同词性块并成一个。
//    详见 `groupEnSenses` 的长注释与 `etymOrder()`（键是不透明的，序号由展示层重排）。
export function groupFrSenses(senses: FrSense[]): {
  pos: string | null; etym: string | null; senses: FrSense[];
}[] {
  const groups: { pos: string | null; etym: string | null; senses: FrSense[] }[] = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = groups[groups.length - 1];
    // 组的 `etym` 取**第一个已知的**：未知的义项并进来时不该把它抹成 null。
    if (last && last.pos === s.pos && sameEtymGroup(last.etym, etym)) {
      last.senses.push(s);
      if (last.etym === null) last.etym = etym;
      continue;
    }
    groups.push({ pos: s.pos, etym, senses: [s] });
  }
  return groups;
}

// kaikki 用 `^([X])` 表示**上标**（编者注 / 脚注号）。例句原文按设计**逐字不改**
// （`bold` 偏移量钉着它，收词闸就是靠偏移量证明没改过），所以解释这个记法是**展示层的事**
// —— 这不是「用展示层补丁代替修数据」，是 markup 该在哪一层解释的问题。
// 全库 example.text 1,802 行、example_gloss 274 行带这个记法。
// 内容有实义的居多：`^([sic])`（原文如此）、`^([note: Le cabernet franc])`（编者注）。
// ⚠️ 将来若要渲染 `bold` 高亮，**偏移量是针对原始串的**，必须在拆分之前算好。
// 🔴 两种形式都要认（全量扫出来的，不是猜的）：
//    `^([sic])` `^([note: …])`  编者注   1,802 条
//    `^(ème)`  `^(ère)`         序数上标   238 条（`1ʳᵉ classe`、`107ᵉ anniversaire`）
//    第一版只写了带方括号那种，序数那批原样露成 `^(ème)` 给用户看。
// 🔴 **方括号是源头自带的，不能由渲染补**：`^([sic])` 的括号本来就在，
//    而 `^(ème)` 没有 —— 第一版无条件补，把 `1ʳᵉ classe` 渲染成了 `1 [ère] classe`。
const SUP = /\^\((\[[^\])]*\]|[^\])]*)\)/g;
// 源头的维基链接 `[[w:URL|显示文字]]`：只留显示文字。
const WLINK = /\[\[w:[^|\]]*\|([^\]]*)\]\]/g;
// 2026-12-17（跨语言规则检查）：广义维基链接 `[[目标|显示文字]]` / `[[词条]]` → 显示文字/词条。
//   只看得到 `[[…]]` 的模板/错链不会全命中，但正常链接都能清掉；与 SUP 一起走同一个 WikiText。
const WIKILINK = /\[\[(?:[^\[\]|]*\|)?([^\[\]]*)\]\]/g;
/** 统一的维基文本清洗（2026-12-17）：正常链接 → 显示文字；另收三族源头坏链接残渣
 *  （`[[qualities],]`、`[[studio]`、`regolar[[e` / 末尾裸 `[[`）—— 只认字母/汉字开头的，
 *  不碰化学式里的 `[[(`、`[[1-` 这类合法双方括号）。 */
function cleanWikiLinks(raw: string): string {
  return raw
    .replace(WIKILINK, '$1')
    .replace(/\[\[([^\[\]|]*)\],\]/g, '$1,')
    .replace(/\[\[([A-Za-z\u4e00-\u9fff][^\[\]]*)\]/g, '$1')
    .replace(/\[\[(?=[A-Za-z\u4e00-\u9fff])/g, '')
    .replace(/\[\[\s*$/g, '');
}
/** 文本版（给不能放 JSX 的位置，如 ja `JaRuby` 的逐字扫描）：去掉链接语法与 `^()` 外壳。 */
export function wikiPlainText(raw: string): string {
  return cleanWikiLinks(raw).replace(SUP, '$1');
}
// 整行就是一条「维基百科条目」参见（16 条）—— 那不是例句，不渲染。
const WIKI_ONLY = /^\s*\[\[w:[^\]]*\]\]\s*sur l[’']encyclopédie/i;
/** B31：例句前的源头标签（搭配／谚语／转义…）。键没映射就不印 —— 不拿英文键兜底（契约闸全值域查漏）。 */
function FrExTags({ tags }: { tags: string | null }) {
  if (!tags) return null;
  return <>{tags.split('|').filter((t) => FR_EXAMPLE_TAG_LABELS[t]).map((t) => (
    <span key={t} className="ex-chip">{FR_EXAMPLE_TAG_LABELS[t]}</span>))}</>;
}

/** 2026-12-17（跨语言规则检查）：en/es/it 的例句出处也要清洗维基标记。
 *  与 de/ja/ko 同一口径：`cleanRefText` + 清洗后不足 2 字符（只剩标点）不展示。 */
export function enRefText(raw: string | null): string | null {
  if (!raw) return null;
  const s = cleanRefText(raw);
  return s.length >= 2 ? s : null;
}
export function esRefText(raw: string | null): string | null {
  if (!raw) return null;
  const s = cleanRefText(raw);
  return s.length >= 2 ? s : null;
}
export function itRefText(raw: string | null): string | null {
  if (!raw) return null;
  const s = cleanRefText(raw);
  return s.length >= 2 ? s : null;
}
export function ruRefText(raw: string | null): string | null {
  if (!raw) return null;
  const s = cleanRefText(raw);
  return s.length >= 2 ? s : null;
}

/**
 * 例句出处的展示清洗（2026-12-10，出处首次上页面）。
 *
 * 全库 229 条 `ref` 带维基标记：`[[w:URL|显示文字]]` 32 条、`^([sic])` 122 条、
 * `{{{3}}}` 这类模板占位 30 条、`[http://… 文字]` 50 条（有重叠）。
 * 数据一个字不动，只在渲染前变成读者能读的文字：
 *   · `[[w:URL|文字]]` → 文字；`^([注])` → 注（FrText 会做成上标）；
 *   · `{{{3}}}` / `{{…}}` → 去掉（那是维基模板没填的占位）；
 *   · `[http://… 文字]` → 文字；
 *   · 清完后把 `dans ,`、`, ,` 这类断裂的标点收干净。
 * ⚠️ 判据（`contract-check-fr.tsx` 的「例句有出处就必须渲染」）调这个函数，
 *    不另写一份 —— 组件与闸各写一套清洗，迟早会分叉。
 */
export function cleanRefText(raw: string): string {
  return raw
    .replace(WLINK, '$1')
    // 其他跨维基链接：`[[s:URL|p. 263]]` → `p. 263`
    .replace(/\[\[[a-z]+:[^|\]]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(SUP, '$1')
    .replace(/\[https?:\/\/[^\s\]]+\s+([^\]]*)\]/g, '$1')
    // 单层方括号（引用来源的括注）：只去括号、留文字。
    .replace(/\[([^\]]*)\]/g, '$1')
    .replace(/\{\{\{[^}]*\}\}\}/g, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\s*,\s*,/g, ',')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim();
}

export function frRefText(raw: string): string {
  // 法语版特有的一族：`dans {{{3}}}`（模板没填的占位）整个去掉，
  // 通用清洗只去 `{{{3}}}` 会留下一个孤零零的 `dans`。
  return cleanRefText(raw.replace(/\s*,?\s*dans\s*\{\{\{[^}]*\}\}\}/g, ''));
}

/** de 的出处清洗：通用规则即可（全库只有 6 条 `[[…]]`、4 条 `{{…}}`、1 条 `^([…])`）。 */
export function deRefText(raw: string | null): string | null {
  if (!raw) return null;
  const s = cleanRefText(raw);
  return s.length >= 2 ? s : null;   // 只剩标点的不展示（pt/fr 同一条）
}

/** ja 的出处清洗：通用规则即可（全库 21,236 条 ref，3 条维基链接、49 条上标、3,800 条方括号注）。 */
export function jaRefText(raw: string | null): string | null {
  if (!raw) return null;
  const s = cleanRefText(raw);
  return s.length >= 2 ? s : null;   // 只剩标点的不展示（de/pt/fr 同一条）
}

function WikiText({ text: raw }: { text: string }) {
  const text = cleanWikiLinks(raw);
  const parts: Array<string | { sup: string }> = [];
  let last = 0;
  for (const m of text.matchAll(SUP)) {
    if (m.index! > last) parts.push(text.slice(last, m.index));
    parts.push({ sup: m[1] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  if (parts.length <= 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string'
        ? <span key={i}>{p}</span>
        : <sup className="ex-sup" key={i} title={p.sup}>{p.sup}</sup>))}
    </>
  );
}

export function FrenchEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: FrEntry; speakLocale: string; onWord: (w: string) => void;
  onPhrase?: (text: string) => void;
  speak: (word: string, locale: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  const [openFrGroups, setOpenFrGroups] = useState<Record<number, boolean>>({});
  // 2026-12-08（fr 美化，照 it）：主音之后的读音默认露出 2 条，其余「更多 (N)」。
  const [openMorePron, setOpenMorePron] = useState(false);
  const mainReading = entry.readings.find((r) => r.isPrimary) ?? null;
  const delim = (notation: string | null | undefined, ipa: string) =>
    notation === 'narrow' ? `[${ipa}]` : `/${ipa}/`;
  const posParts = entry.pos ? entry.pos.split('/') : [];
  // 🔴 族 D：读音归属要知道**这一页有哪些词性组**。算一次，词头行与组头共用同一份 ——
  //    两处各算一次就会在「组的边界」上悄悄分叉。
  // 2026-12-08（fr 美化，照 es/it）：仅显示释义。只作用于「释义」板块。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-fr-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('fr-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-fr-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => { document.body.classList.remove('fr-minimal'); document.body.classList.remove('lang-minimal'); };
  }, [applyMinimal, minimal]);
  // 2026-12-08（用户定 B）：分组前按词源聚拢，同一支词源不再被别的词源切成两块。
  // 2026-12-09（B42 的 fr 先行）：源头标 `collocation` 的例句不进普通例句区。
  // 2026-12-11（P2）：多词表达**直接读 `phrase` 表**（A 信号已按 splitColloc 拆分入表）。
  const isCollocFr = (x: FrExample) => (x.tags ?? '').split('|').includes('collocation');
  const frPhraseItems = entry.collocations;
  const frGroups = groupFrSenses(sensesByEtymFirstSeen(entry.senses));
  const jumpToSense = useSenseJump(frGroups, setOpenFrGroups);
  const frEtymOrder = etymOrder(frGroups);
  const frGroupPoses = frGroups.map((g) => g.pos);
  // 2026-12-08（fr 美化，照 es/it）：标题报「共 N 条 · 词源 ① N」；
  //   无词源的义项单独成「词源 #」一支。
  const frSenseCountByEtym = new Map<string, number>();
  for (const g of frGroups) {
    if (g.etym) frSenseCountByEtym.set(g.etym, (frSenseCountByEtym.get(g.etym) ?? 0) + g.senses.length);
  }
  // 2026-12-08（用户定）：**没有义项的词源正文也参与词源编号** ——
  //   显示成「词源 ② · 0 条」+ 正文 +「暂无对应义项」，不再单独成
  //   「其他词源说明」块（`manger` 的 fr-edition 词源就是这种）。
  const frOrphanEtymKeys = filterOrphanEtymKeys(
    Object.keys(entry.etymologyTexts ?? {})
      .filter((k) => !frSenseCountByEtym.has(k)
        && !!etymologyDisplay(entry.etymologyTexts?.[k])).sort(), frEtymOrder);
  for (const k of frOrphanEtymKeys) frSenseCountByEtym.set(k, 0);
  const frEtymOrderAll = new Map(frEtymOrder);
  for (const k of frOrphanEtymKeys) frEtymOrderAll.set(k, frEtymOrderAll.size + 1);
  const frUnlabeled = entry.senses.filter((s) => !s.etymKey).length;
  const frNoEtym = entry.senses.length > 0
    && new Set(entry.senses.map((s) => s.etymKey ?? null)).size <= 1
    && !Object.values(entry.etymologyTexts ?? {}).some((t) => !!etymologyDisplay(t));
  const frHasUnlabeled = frUnlabeled > 0 && frUnlabeled < entry.senses.length;
  const frEtymologySummary = (() => {
    const n = entry.senses.length;
    const parts = [...frSenseCountByEtym.entries()]
      .sort((a, b) => (frEtymOrderAll.get(a[0]) ?? 99) - (frEtymOrderAll.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    // 只要还有未标注义项、且存在非 null 的词源键，就报「词源 #」——
    // 不能再用 `frUnlabeled < senses.length`：`ore` 全部义项都无词源、
    // 但有两条无义项词源正文时，页面印了「词源 #」而摘要漏了它。
    const tail = (frUnlabeled > 0 && frSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {frUnlabeled}</> : null;
    // 有未标注支时不能再省略单支：否则页面上只有「词源 ② 5」、没有 ①。
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(frEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  const frEtymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof frGroups)[number]; gi: number }[];
  }[] = [];
  frGroups.forEach((grp, gi) => {
    const last = frEtymRuns[frEtymRuns.length - 1];
    if (!last || last.key !== grp.etym) frEtymRuns.push({ start: gi, key: grp.etym, groups: [] });
    frEtymRuns[frEtymRuns.length - 1].groups.push({ grp, gi });
  });
  // 只有真会渲染出词源块的分支才画符号（单词源且源头没正文时 `EtymologyNote`
  // 返回 null，凭空画一个 `└` 是造假）。
  // 2026-12-09（用户定）：无义词源也参与分支符 —— 有义项的最后一块变成 ├，
  //   最后一个无义词源块用 └。`frOrphanStarts` 的伪 start 接在 group 索引之后。
  const frOrphanStarts = frOrphanEtymKeys.map((_, i) => frGroups.length + i);
  const frAllRunCount = frEtymRuns.length + frOrphanEtymKeys.length;
  // 2026-12-29：分支符判据统一走 `etymBranchHasHead`（有分支就渲染，含孤儿支）。
  const frAllRuns = [
    ...frEtymRuns,
    ...frOrphanEtymKeys.map((key, i) => ({ start: frGroups.length + i, key, groups: [] })),
  ];
  const frConnectorStarts = new Set(frAllRuns
    .filter((r) => etymBranchHasHead(entry, r.key, frSenseCountByEtym.size > 0))
    .map((r) => r.start));
  const frLastConnectorStart = frConnectorStarts.size ? Math.max(...frConnectorStarts) : -1;
  // 无义词的词源：作为正常的一支参与编号（「词源 ② · 0 条」），下面写「暂无对应义项」。
  const frOrphanBlocks = frOrphanEtymKeys.map((k, i) => {
    const start = frGroups.length + i;
    return (
      <div className={`etym-group${frConnectorStarts.has(start)
        ? ` etym-group-labeled${start === frLastConnectorStart ? ' etym-group-end' : ' etym-group-mid'}`
        : ''}`} key={k}>
        {/* 整页没有义项、又只有这一支词源时，不印「词源 ①」序号 —— 与 B18
            「单词源不印序号」同一条；标题由 `EtymologyNote` 印成小字「词源」。 */}
        <EtymBlock groups={[{ etym: k }]} i={0} order={frEtymOrderAll}
            texts={entry.etymologyTexts} editions={entry.etymologyEditions}
            countByEtym={frSenseCountByEtym}
            forceHead={!(frEtymOrder.size === 0 && frOrphanEtymKeys.length === 1)} />
        <div className="etym-orphan-note">暂无对应义项</div>
      </div>
    );
  });
  // 2026-12-09（用户定）：渲染顺序 = 有义项词源 → 无义项词源（0 条）→ 词源 #（最末）。
  const frOrphanRuns: typeof frEtymRuns = frOrphanEtymKeys.map((k, i) => ({
    start: frGroups.length + i, key: k, groups: [],
  }));
  const frEtymRunsAll = [
    ...frEtymRuns.filter((r) => r.key !== null),
    ...frOrphanRuns,
    ...frEtymRuns.filter((r) => r.key === null),
  ];
  // 🔴 族 B「词形级字段串味」（2026-08-27，两家外审都挑出来了）。
  //    `entry.pos` 是**词形级**的合并串（`livre` = `n/v`，因为 `livre` 同时是
  //    动词 `livrer` 的变位形），拿它算徽标 ⇒ `livre` 的名词页头显示
  //    「助动词 avoir 第三组（不规则）」——那是 `livrer` 的属性。
  //    `verront` 显示「voir **副词**/动词」同理（`dict.pos='adv/v'`）。
  //    全库 `pos` 带 `/` 的 **28,822** 个词形，其中带 aux/vgroup 的 **2,165**。
  //
  //    ⇒ 判据换成**义项层的词性**（`sense.pos` 是逐义项的真值），
  //      词形级只在「一条义项都没有」时兜底 —— 变形形、无义项的词条靠它，
  //      去掉兜底那些词的徽标会整片消失。
  //    ⭐ 这与西语视图 2026-08-11 那次（`mano` 的及物性显示在名词义项旁边，
  //      3,670 个词形）**是同一个形状、同一条判据**，那边叫 `senseHasPos`。
  const frSensePos = [...new Set(entry.senses.map((s) => s.pos).filter(Boolean))];
  const frHasSensePos = frSensePos.length > 0;
  //    ⚠️ 性/复数只在**没有别的带性词类**时显示：法语的冠词/限定词/代词也带性，
  //      且可能与名词的性相反（`le` = 阳性限定词 + 名词「勒（音名）」）。
  //      感叹词/动词/副词没有性，不影响名词那一支 —— 这条护栏是西语
  //      `banco`（6 条名词义 + 1 条感叹词义，性别徽标被误藏）换来的。
  const FR_NOMINAL = new Set(['n', 'name', 'adj']);
  const FR_GENDERED = new Set(['art', 'det', 'pron', 'contr']);
  const isVerb = frHasSensePos ? frSensePos.includes('v') : posParts.includes('v');
  const isNoun = frHasSensePos
    ? frSensePos.some((p) => FR_NOMINAL.has(p!)) && !frSensePos.some((p) => FR_GENDERED.has(p!))
    : posParts.some((p) => p === 'n' || p === 'name');
  const isAdj = frHasSensePos ? frSensePos.includes('adj') : posParts.includes('adj');
  // 2026-12-08（fr 美化，照 it）：**无释义的词条不再标词性徽标** ——
  //   从变形形反推的结构信息没有释义撑着，只会让读者困惑。
  const showStubPos = entry.senses.length > 0
    && entry.isLemma && !!entry.pos && !entry.senses.some((s) => s.pos);
  const headGender = frHeadGender(entry.gender, entry.senses.map((s) => s.gender));
  return (
    <article className="entry-detail">
      <header className="entry-header">
        <h2 className="entry-word">{entry.word}</h2>
      </header>

      {/* 音标行。🔴 2026-08-26 阶段 8：`entry.ipa` 现在来自 `pronunciation` 表
          （原来是 `dict.ipa` 列）—— **1,423,034 个词形因此第一次有音标可显示**。
          其余读音并排列出：`chat` 有 12 条（含 fr-CA/fr-BE 地区变体，
          以及借自英语的 /tʃat/「网络聊天」义），只显示一个等于告诉用户别的是错的。
          ⚠️ 音值式用方括号、音位式用斜杠 —— 定界符的差别本身是信息（六语种存裸约定）。*/}
      {entry.ipa && (() => {
        // 2026-12-08（fr 美化，照 it）：主音之后默认 2 条，其余「更多 (N)」——
        //   全库 3,862 个词形读音 >3（`arbre` 31、`être` 25），原来第 4 条起直接丢。
        const alts = entry.readings.filter(
          (r) => !r.isPrimary && frReadingSlot(r, frGroupPoses) === null);
        const inline = alts.slice(0, 2);
        const rest = alts.slice(2);
        const moreOpen = openMorePron || expandAll();
        return (
          <div className="phonetic-row">
            <button className="phonetic-btn" onClick={() => speak(entry.word, speakLocale)}
                  disabled={!canSpeak} title={canSpeak ? '播放语音' : '暂无音源'} type="button">
              {/* 2026-12-08（fr 美化，照 it）：主音的定界符跟着它自己的记法 ——
                  285 条主音是窄式，一律套 `/.../` 是记法错误。 */}
              <span className="phonetic-value">{delim(mainReading?.notation, entry.ipa)}</span>
              <SpeakerIcon />
            </button>
            {/* 🔴 词头行也要标语境（收尾单 A1）。契约闸第一次跑就逮到我漏了这条路径：
                `-(s)` 只有连诵形这一条读音、它就是主读音，页头把 /z‿/ 光秃秃摆着。
                主读音走 `entry.ipa` 这条**单独的**渲染路径，与下面的备用读音、
                词性组头是三条路 —— 补了两条不等于补完了。 */}
            {(() => {
              const pr = entry.readings.find((r) => r.isPrimary && r.context);
              return pr ? <span className="phonetic-context">{FR_PRON_CONTEXT_LABELS[pr.context!] || pr.context}</span> : null;
            })()}
            {/* 🔴 族 D：只显示 `frReadingSlot` 判为**词头**的那些。属于某个词性
                专有的读音移到那一组的组头 —— 否则 `taper` 页头会摆着名词的
                /te.pœʁ/、`en` 的 A1 介词旁边摆着 /ɑ̃.ky.le/。 */}
            {/* 2026-12-08（用户报）：与前 3 门一致 —— 行内每条读音都保留胶囊；
                没有独立播放的用 `is-static`（不可点、无喇叭），不再画成纯文本。 */}
            {inline.map((r) => (
              <span className="phonetic-btn is-static" key={`${r.ipa}-${r.region ?? ''}`}
                    title="暂无音源">
                <span className="phonetic-value">{delim(r.notation, r.ipa)}</span>
                {/* 🔴 连诵形必须标出来（收尾单 A1）：`les` 的 /le.z‿/ 是它在元音前的
                       读法，不是 `les` 本身。不标就是把语境变体当成另一个读音摆着。 */}
                {r.context && <span className="phonetic-context">{FR_PRON_CONTEXT_LABELS[r.context] || r.context}</span>}
                {r.region && <span className="phonetic-region">{FR_REGION_CODE_LABELS[r.region] || r.region}</span>}
              </span>
            ))}
            {moreOpen && rest.map((r) => (
              <span className="phonetic-more-row" key={`${r.ipa}-${r.region ?? ''}`}>
                <span className="phonetic-more-values">
                  <span className="phonetic-value">{delim(r.notation, r.ipa)}</span>
                </span>
                {r.context && <span className="phonetic-context">{FR_PRON_CONTEXT_LABELS[r.context] || r.context}</span>}
                {r.region && <span className="phonetic-region">{FR_REGION_CODE_LABELS[r.region] || r.region}</span>}
              </span>
            ))}
            {rest.length > 0 && !expandAll() && (
              <button className="phonetic-more-btn" type="button"
                      onClick={() => setOpenMorePron((v) => !v)}>
                {moreOpen ? '收起' : `更多 (${rest.length})`}
              </button>
            )}
          </div>
        );
      })()}

      {/* 真人发音：紧跟音标（与 es/it/pt 同一位置、同一个组件）。
          ⚠️ fr 的录音量是别的语种的 32 倍（39.2 万 vs 1 万），
          服务层已按「法国音优先 / 地区来源可信优先」排序并 LIMIT 8。 */}
      <HumanAudioRow
        audios={entry.audio}
        word={entry.word}
        fallback={() => speak(entry.word, speakLocale)}
        regionLabel={(r) => FR_REGION_CODE_LABELS[r] || r}
      />

      {/* 2026-12-09（用户定）：异体/省略形式不再堆在词头 —— 挂到它自己的义项上
          （`appareil → appareil photo`）。`entry.altOf` 仍由服务层返回，词头不渲染。 */}

      {/* 法语本质徽标：动词看助动词/组/过去分词/及物性，名词看性别/复数，形容词看阴性形；CEFR 贯穿 */}
      <div className="entry-meta-row entry-badges">
        {/* 2026-12-08（fr 美化，照 es/it）：CEFR 加前缀 —— 读者不知道 `A1` 是什么。 */}
        {entry.level && <span className={`badge cefr cefr-${entry.level[0]}`}>CEFR {entry.level}</span>}
        {/* 🔴 性别徽标读 `frHeadGender` 不读 `entry.gender`（收尾单 A2）——
            后者是**词形级**的压平值，`mari` 的「阴阳性」就是两条义项的性合并出来的。 */}
        {isNoun && headGender && (
          <span className={`badge g g-${headGender}`}>
            {GENDER_LABELS[headGender] || headGender}性
          </span>
        )}
        {/* 2026-12-08（fr 美化，照 es/it）：复数/阴性形/不变形/比较级/过去分词
            移进「词形 → 变化形式」，词头只留对整词成立的属性。 */}
        {/* 2026-12-09（B48）：`adjPos`/`government` 是豆包值、无 kaikki 出处，
            先不展示；后续回源重抽再评估。 */}
        {isVerb && entry.aux && (
          <span className={`badge aux aux-${entry.aux}`}>{FR_AUX_LABELS[entry.aux]}</span>
        )}
        {isVerb && entry.vgroup && (
          <span className="badge conj">{FR_VGROUP_LABELS[entry.vgroup] || entry.vgroup}</span>
        )}
        {/* 2026-12-09（B48）：`government` 是豆包独有、无 kaikki 出处，先不展示。 */}
        {/* 2026-12-08（fr 美化，照 es/it）：及物性/代动用语义色（玫红/紫），
            原来只是灰底 tag，和「地区/语域」混在一起看不出来。 */}
        {isVerb && entry.transitivity && (
          <span className="badge tag trans">{TRANS_LABELS[entry.transitivity] || entry.transitivity}</span>
        )}
        {entry.pronominal && <span className="badge tag refl">代动词</span>}
        {showStubPos && <span className="badge pos">{posLabel(entry.pos)}</span>}
      </div>
      {/* 🔴 2026-08-26 去掉 `entry.isLemma &&`。**这一条挡住 21,833 个词形（4.0%）**
          —— 它们有可见义项，整块释义却不渲染。
          与 it 那次 `TVTB` 一模一样的形状（那次 8,552 个）：接口返回完全正确，
          缺陷只在组件这一行，查库查接口都看不见，是**渲染后断言**逮到的
          （`contract-check-fr.tsx` 第一条）。
          `is_lemma` 是「是不是词元」，不是「有没有内容」—— 拿它当渲染开关，
          就把「`'tain` 是 putain 的口语异体」这种**有释义的非词元**整页清空了。
          📋 记账：pt / de 两个视图**同一行同一个 bug**，按纪律本轮不动。 */}
      {entry.senses.length > 0 && (
        <section className={`entry-section entry-senses fr-senses${frEtymRuns.length > 1 ? ' multi-etym fr-multi-etym' : ''}`}>
          <h3>释义<span className="section-count">（{frEtymologySummary}）</span>
            <button className="examples-toggle" type="button"
                    aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
              {minimal ? '全部信息' : '仅显示释义'}
            </button>
            <ExamplesToggle />
          </h3>
          {frEtymRunsAll.map((run, runIdx) => (
            <div className={etymGroupClass(entry, frEtymRunsAll, runIdx, frSenseCountByEtym.size > 0, frNoEtym)} key={run.start}>
              {run.groups.length === 0 ? (
                <>
                  {/* 无义词源：作为正常一支编号（「词源 ② · 0 条」），下面写「暂无对应义项」。 */}
                  <EtymBlock groups={[{ etym: run.key }]} i={0} order={frEtymOrderAll}
                      texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                      countByEtym={frSenseCountByEtym}
                      forceHead={!(frEtymOrder.size === 0 && frOrphanEtymKeys.length === 1)} />
                  <div className="etym-orphan-note">暂无对应义项</div>
                </>
              ) : (
                <>
              {/* order 用含无义词源的完整编号 —— 否则只有 1 支时 `etymHeadOf`
                  不会印序号，而摘要里已经写了「词源 ①」。 */}
              {frNoEtym
                ? runIdx === 0 && <NoEtymologyBranch />
                : <EtymBlock groups={frGroups} i={run.start} order={frEtymOrderAll}
                    texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                    countByEtym={frSenseCountByEtym} forceHead={frHasUnlabeled} />}
              {run.key === null && frSenseCountByEtym.size > 0 && (() => {
                const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
                return (
                  <>
                    <div className="etym-label etym-unlabeled">
                      词源 <span className="etym-hash">？</span>
                      <span className="etym-count"> · {n} 条</span>
                    </div>
                    <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                  </>
                );
              })()}
              {run.groups.map(({ grp, gi }) => (
                <div className="pos-group" key={gi}>
              {grp.pos && (
                <div className="pos-group-label">
                  {posLabel(grp.pos)}
                  {/* 🔴 族 D：这一组专属的读音标在组头上。判据与词头行**同一个函数**。 */}
                  {entry.readings
                    .filter((r) => frReadingSlot(r, frGroupPoses) === grp.pos)
                    .slice(0, 2).map((r) => (
                      <span className="pos-group-ipa" key={`${r.ipa}-${r.region ?? ''}`}>
                        {r.notation === 'narrow' ? `[${r.ipa}]` : `/${r.ipa}/`}
                        {r.context && <span className="phonetic-context">{FR_PRON_CONTEXT_LABELS[r.context] || r.context}</span>}
                      </span>
                    ))}
                </div>
              )}
              <ol className="sense-list">
                {(openFrGroups[gi] || expandAll() ? grp.senses : grp.senses.slice(0, SENSE_PREVIEW)).map((s, i) => (
                  <li className="sense-item" id={s.id != null ? `sense-${s.id}` : undefined} key={s.id ?? i}>
                    <div className="sense-zh">
                      {s.zh || <span className="sense-missing">（待补）</span>}
                      <FrSenseChips sense={s} entryGender={entry.gender} />
                    </div>
                    {/* 法语原文定义 —— 阶段 1.5 裁决收回来的，96.0% 的可见义项有。
                        放在中文之下、英文之上：它是**这门语言自己的说法**，权威性高于英文对应词。 */}
                    {/* 🔴🔴 **2026-08-31 补做**。`FR_PLAN` 收尾单 C29 写着「fr 今天已修
                        （复用 es/it 的 `.sense-src`）」—— **没修**：`styles.css:763` 的
                        `.sense-src[lang='fr'] .sense-src-lang` 规则确实写好了，而组件这两行
                        从来没切过去，法语原文一直是**无徽标、且 `.sense-fr` 连样式都没有**的裸行。
                        ⇒ 做了一半就记了账。用户看 fr 的 `banco` 逮到：
                        「这个法语解释，好像没有标明义项是 fr 还是 en」。
                        账会说谎这件事已做成闸（`test_plan_ledger.py` P3）。 */}
                    {/* 2026-12-08（fr 美化，照 es/it）：原文默认压 3 行 +「全文」。
                        DOM 仍是全文 —— 读取路径（复制/闸）不受影响。 */}
                    {s.fr && (
                      <ClampText className="sense-src" lang="fr" toggleClass="clamp-toggle-src">
                        <span className="sense-src-lang">FR</span><WikiText text={s.fr} />
                      </ClampText>
                    )}
                    {s.en && (
                      <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
                        <span className="sense-src-lang">EN</span><WikiText text={s.en} />
                      </ClampText>
                    )}
                    {/* 2026-12-09（用户定）：异体/省略形式挂到它自己的义项上。 */}
                    {s.altOf.length > 0 && (
                      <div className="sense-altof">
                        异体：{s.altOf.map((a, ai) => (
                          <span className="rel-item" key={ai} title={a.zh ?? undefined}>{ai > 0 && '、'}{a.clickable
                              ? <a className="rel-link" href={`#${hashFor(a.target)}`}
                                   onClick={(e) => { e.preventDefault(); onWord(a.target); }}>{a.target}</a>
                              : a.target}
                          </span>
                        ))}
                      </div>
                    )}
                    {/* 🔴 这条义项自己的语义关系（2026-09-12 补）。
                        起因：用户问块序时我才发现 it/fr 的义项里**根本没有关系块** ——
                        而库里 it 有 27,993 条、fr 有 31,136 条可见关系是挂在义项上的，
                        一直被当成词条级渲染 ⇒ **归属丢了**，读者看不出「近义 X」
                        属于第 1 条义项还是第 5 条。受影响的多义项词 it 4,721 / fr 4,946。
                        与 de 例句那次同一个形状：数据全对、接口有字段、**组件没读**
                        （`[[it-display-layer-stage8]]`）。
                        ⚠️ 位置按六门规范序列：原文定义之后、例句之前
                        （`contract-check-layout.tsx`）。
                        ⚠️ 词条级那一份现在只留 `sense_id` 为空的 + 挂在隐藏义项上的，
                        并去掉了与义项级重复的 (类型, 目标) —— 否则同一条印两遍
                        （it 9,173 组 / fr 7,153 组，见 `relations.ts`）。 */}
                    {s.relations.length > 0 && (
                      <div className="sense-rels">
                        <FrRelationGroups groups={s.relations} onWord={onWord} />
                      </div>
                    )}
                    {/* 这条义项下的例句（阶段 5，中文 99.9%）。
                        🔴 默认 2 条：`passer` 有 138 条例句，全铺出来会把释义挤没
                           —— es 展示层已知的三条线索之一就是「超长内容撑版面」。
                        2026-12-10（用户定）：与「其他例句」保持一致 ——
                        共用 `CollapsibleExamples`：默认 2 条，点一次「再显示 10 条
                        （剩 M）」追加 10 条，可一路展开；不再用一次展开的
                        「展开其余 N 条」。出处放最下面、破折号引出。 */}
                    <CollapsibleExamples
                      items={entry.examples.filter((x) => x.senseId === s.id
                        && !WIKI_ONLY.test(x.text) && !isCollocFr(x))}
                      limit={2}
                      render={(x, xi) => (
                        <div className="sense-example" key={xi} style={EXAMPLE_LINE_STYLE}>
                          <div className="ex-fr" lang="fr"><WikiText text={x.text} /><FrExTags tags={x.tags} /></div>
                          {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                          {x.ref && <div className="ex-ref"><span className="ex-ref-from">——</span> <WikiText text={frRefText(x.ref)} /></div>}
                        </div>
                      )} />
                  </li>
                ))}
                {grp.senses.length > SENSE_PREVIEW && (
                  <li className="sense-more-row">
                    {/* 2026-12-10（用户定）：对齐 en/es/it —— 续接编号退到 <ol>
                        marker 那一列，文案「…展开剩余 N 条义项」，链接用 15px 的
                        `.sense-more-btn`（不是关系词那套 12.5px 的 `.rel-more`）。 */}
                    {!openFrGroups[gi] && (
                      <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                    )}
                    <button className="rel-more sense-more-btn" type="button"
                            onClick={() => setOpenFrGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                      {openFrGroups[gi] ? '收起' : `…展开剩余 ${grp.senses.length - SENSE_PREVIEW} 条义项`}
                    </button>
                  </li>
                )}
                  </ol>
                </div>
              ))}
                </>
              )}
            </div>
          ))}
        </section>
      )}
      {/* 整页没有义项时（B4），无义词的词源仍要看得见 —— 同一套「词源 N · 0 条」。 */}
      {entry.senses.length === 0 && frOrphanBlocks.length > 0 && (
        <section className="entry-section entry-senses fr-senses">
          <h3>释义<span className="section-count">（{frEtymologySummary}）</span></h3>
          {frOrphanBlocks}
        </section>
      )}

      {/* 2026-12-08（fr 美化，照 es/it）：统一「词形」板块 —— 逆向（所属词条）
          与正向（变化形式）两个槽。原来分散在「变位形式」和「词形变化」两块。 */}
      <WordFormsSection
        base={(entry.inflections.length > 0 || entry.baseForms.length > 0) ? (
          <>
            {entry.baseForms.length > 0 && (
              <div className="exchange-list form-base-list">
                {entry.baseForms.map((bw) => {
                  const base = entry.bases.find((b) => b.word === bw);
                  const zhs = (base?.senses ?? []).map((s) => s.zh).filter(Boolean) as string[];
                  const CAP = 4;
                  const shown = zhs.slice(0, CAP).join('；');
                  return (
                    <span className="rel-item" key={bw}>
                      <a className="rel-link" href={`#${hashFor(bw)}`}
                        onClick={(e) => { e.preventDefault(); onWord(bw); }}>{bw}</a>
                      <span className="exchange-label">
                        （<strong className="form-base-tag">原形</strong>
                        {/* 族 B：原形的 `pos` 是**词形级**合并串，判不出该取哪一支时不印。
                            2026-12-10（用户定）：aux 与性别也**不进词形区** ——
                            ① 它们不是词形，是词条属性，位置该在词头；
                            ② `dict.aux` 是豆包词形级值，12,969 条里只有 688 条
                               能唯一归属到一个动词词条（B49）；
                            ③ `manger` 的 `dict.gender='m'` 来自名词义，却在
                               `mangé` 的动词原形行印「阳性」—— 词形级字段串味。
                            判不出唯一词条时，aux/性别一律不印。 */}
                        {base?.pos && !base.pos.includes('/') && <>，{posLabel(base.pos)}</>}
                        {zhs.length > 0 && (
                          <>，[{shown}
                            {zhs.length > CAP && <span className="base-more">… 共 {zhs.length} 义</span>}]
                          </>
                        )}
                        ）
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
            {entry.inflections.length > 0 && (
              <div className="infl-notes fr-infl-notes">
                {[...new Map(entry.inflections
                  .filter((x) => x.label)
                  .map((x) => [`${x.base}\u0000${x.label}`, x])).values()]
                  .map((x, k) => (
                    <div key={k}>
                      {x.clickable
                        ? <a className="rel-link" href={`#${hashFor(x.base)}`}
                             onClick={(e) => { e.preventDefault(); onWord(x.base); }}>{x.base}</a>
                        : x.base}
                      （{x.label}）
                    </div>
                  ))}
              </div>
            )}
          </>
        ) : undefined}
        forms={(() => {
          // 有释义的词只列**短形式**（复数/性数/比较级/过去分词）；完整变位表
          // 留给无释义的变形页 —— 与旧视图同一条判断（`passer` 69 种形式
          // 挂在正常词条页只会挤掉释义）。
          const dedupe = (xs: { form: string; label: string | null }[]) => {
            const by = new Map<string, string[]>();
            for (const x of xs) {
              const labels = by.get(x.form) ?? [];
              if (x.label && !labels.includes(x.label)) labels.push(x.label);
              by.set(x.form, labels);
            }
            return [...by.entries()];
          };
          if (entry.senses.length === 0 && entry.forms.length > 0) {
            return (
              <ul className="form-list">
                <CollapsibleSenses
                  senses={dedupe(entry.forms).map(([form, labels]) => ({ form, label: labels.join('、') }))}
                  limit={40} render={(f: { form: string; label: string }) => (
                    <li className="form-item" key={`${f.form}-${f.label}`}>
                      <a className="rel-link" href={`#${hashFor(f.form)}`}
                         onClick={(e) => { e.preventDefault(); onWord(f.form); }}>{f.form}</a>
                      {f.label && <span className="form-label">{f.label}</span>}
                    </li>
                  )} />
              </ul>
            );
          }
          // ⚠️ 不收「变位形式」：这个标签不特异（`avoir` 的 `aie` 也被标成它），
          //   比较级由 `dict.comparative` 兜底；否则正常动词页会混进一条变位。
          const SHORT = new Set(['复数', '阳性复数', '阴性单数', '阴性复数',
            '过去分词', '比较级']);
          const rows = dedupe(entry.forms.filter((f) => f.label && SHORT.has(f.label)));
          // dict 列兜底：inflection 表缺的，用词头列补；同一形式不重复。
          const seen = new Set(rows.map(([f]) => f));
          const add = (form: string | null, label: string) => {
            if (form && !seen.has(form)) { seen.add(form); rows.push([form, [label]]); }
          };
          add(entry.plural, '复数');
          add(entry.feminine, '阴性形');
          add(entry.comparative, '比较级');
          add(entry.pp, '过去分词');
          if (rows.length === 0 && !entry.invariable) return undefined;
          return (
            <div className="exchange-list">
              {rows.map(([form, labels]) => (
                <span className="exchange-item" key={form}>
                  <a className="rel-link" href={`#${hashFor(form)}`}
                    onClick={(e) => { e.preventDefault(); onWord(form); }}>{form}</a>
                  （{labels.join('、')}）
                </span>
              ))}
              {/* 只在**没有任何形式**时才写「不变形」——`marron` 这类词
                  `invariable=1` 却仍有复数/阴性形（不同义项/不同用法），
                  两者并排会自相矛盾。 */}
              {rows.length === 0 && entry.invariable && <span className="exchange-item">（不变形）</span>}
            </div>
          );
        })()}
        formsLabel={entry.senses.length > 0 ? '变化形式' : '词形变化'}
        baseLabel={entry.inflections.length > 0 ? '所属词条' : '参见'}
      />

      {/* 2026-12-09（B42 fr 先行）：只显示**有出处**的例句搭配；LLM 生成的
          `entry.collocations` 暂不显示（B41 的方向，其余门后续统一）。 */}
      <PhraseSection items={frPhraseItems} lang="fr" onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {/* 没挂上义项的例句（22.6%，见 docs/FR_PLAN.md 阶段 5 补记）。
          🔴 仍要显示，只是归不到某条义项下 —— 它们挂不上是**我们挂载失败或义项缺口**，
             不是句子不好；对无义项的变形页更是这一页唯一的内容。 */}
      {entry.examples.some((x) => x.senseId === null) && (
        <section className="entry-section examples-section">
          {/* 2026-11-26（用户定）：有义项时叫「其他例句」—— 上面的义项里已经有例句，
              这一块只是没挂到义项的。无义项的变形页/补收词头没有「其他」可言，仍叫「例句」。 */}
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          <CollapsibleExamples
            items={entry.examples.filter((x) => x.senseId === null
              && !WIKI_ONLY.test(x.text) && !isCollocFr(x))}
            limit={2}
            render={(x, i) => (
              <div className="sense-example" key={i} style={EXAMPLE_LINE_STYLE}>
                <div className="ex-fr" lang="fr"><WikiText text={x.text} /><FrExTags tags={x.tags} /></div>
                {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                {x.ref && <div className="ex-ref"><span className="ex-ref-from">——</span> <WikiText text={frRefText(x.ref)} /></div>}
              </div>
            )} />
        </section>
      )}

      {/* 词汇关系（阶段 5 补做，2026-08-27：+300,611 行）。
          🔴 数据层建完不接这里 = 白做 —— `[[it-display-layer-stage8]]` 那轮
             「关系例句录音三张表从没人看」就是这么发生的。
          2026-12-10（对齐 en/es/it）：标题「相关词」→「词汇关系」；
          组顺序固定、关系名带「词」、两列 grid、词条级长列表给「全部 N」。 */}
      {entry.relations.length > 0 && (
        <section className="entry-section fr-entry-relations">
          <h3>词汇关系</h3>
          <FrRelationGroups groups={entry.relations} onWord={onWord} allowAll />
        </section>
      )}

    </article>
  );
}

// ============================================================================
// 葡萄牙语词条视图 —— 葡语专属，把本质特征做成一等展示：
// 双读音 🇧🇷 巴西 pt-BR / 🇵🇹 葡萄牙 pt-PT（各自可发音）、变位类、过去分词、性别、复数、阴性形。
// 自包含，不复用 es/it/fr 的视图。
// ============================================================================

function PtSenseChips({ sense, entryGender }: { sense: PtSense; entryGender?: string | null }) {
  const chips: { cls: string; text: string }[] = [];
  // 2026-12-10（对齐 es/it/fr G48）：词头无性别 / mf / 与词头不同 → 显示；
  // 只用「阳/阴」，不带冠词（`o/a` 不单独印 —— 性别本身已隐含常规冠词）。
  if (sense.gender && (entryGender == null
      || entryGender === 'mf' || sense.gender !== entryGender)) {
    chips.push({ cls: `g g-${sense.gender}`, text: GENDER_LABELS[sense.gender] || sense.gender });
  }
  for (const r of sense.regions) chips.push({ cls: 'reg', text: PT_REGION_LABELS[r] || r });
  for (const r of sense.registers) chips.push({ cls: 'lex', text: REGISTER_LABELS[r] || r });
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

// 🔴 2026-09-12：分组键加上**词源** —— 用户看 en 的 `gore` 问「为什么有两轮名词/动词」，
//    那是三个同形异源的词，而只按词性合组会把两个不同源的同词性块并成一个。
//    详见 `groupEnSenses` 的长注释与 `etymOrder()`（键是不透明的，序号由展示层重排）。
function groupPtSenses(senses: PtSense[]): {
  pos: string | null; etym: string | null; senses: PtSense[];
}[] {
  const groups: { pos: string | null; etym: string | null; senses: PtSense[] }[] = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = groups[groups.length - 1];
    // 组的 `etym` 取**第一个已知的**：未知的义项并进来时不该把它抹成 null。
    if (last && last.pos === s.pos && sameEtymGroup(last.etym, etym)) {
      last.senses.push(s);
      if (last.etym === null) last.etym = etym;
      continue;
    }
    groups.push({ pos: s.pos, etym, senses: [s] });
  }
  return groups;
}

// 双读音行：区旗 + 音标 + 发音按钮（巴西 pt-BR / 葡萄牙 pt-PT 各一套 locale）。
function PtPhonetics({ word, ipaBr, ipaPt, speak }: {
  word: string; ipaBr: string | null; ipaPt: string | null;
  speak: (word: string, locale: string) => void;
}) {
  if (!ipaBr && !ipaPt) return null;
  // 2026-11-30：本机没有那个地区的语音时，按钮置为不可用（`null` = 首帧，按有处理）。
  const langs = useVoiceLocales();
  const same = ipaBr && ipaPt && ipaBr === ipaPt;
  // 2026-12-10（用户定）：地区名**显示全称**，与 es 的「西班牙 / 拉丁美洲」一致；
  // 原来写「巴 / 葡」，同一排里只有这一门是缩写。两地同音时不带标签只显示一个音标。
  const rows: { label: string; name: string; ipa: string; locale: string }[] = [];
  if (same) {
    rows.push({ label: '', name: '', ipa: ipaBr as string, locale: 'pt-BR' });
  } else {
    if (ipaBr) rows.push({ label: '巴西', name: '巴西', ipa: ipaBr, locale: 'pt-BR' });
    if (ipaPt) rows.push({ label: '葡萄牙', name: '葡萄牙', ipa: ipaPt, locale: 'pt-PT' });
  }
  return (
    <div className="phonetic-row">
      {rows.map((r, i) => (
        <button className="phonetic-btn" key={i} onClick={() => speak(word, r.locale)}
                disabled={!!langs && !langs.has(r.locale.toLowerCase())}
                title={!langs || langs.has(r.locale.toLowerCase())
                  ? '播放语音'
                  : '暂无音源'} type="button">
          {r.label && <span className="phonetic-label">{r.label}</span>}
          <span className="phonetic-value">/{r.ipa}/</span>
          <SpeakerIcon />
        </button>
      ))}
    </div>
  );
}

/**
 * 例句出处的展示层清洗。**不动数据** —— 坏的是源头的著录字段，不是我们的库。
 *
 * 阶段 8 用 `render-dump` 按用户真正看到的样子导出时逮到两族（2026-08-30）：
 *   · `ref` 是**纯标点**        200 条 → 页面上一个孤零零的「.」
 *   · `ref` 含**空字段**        812 条 → `, Olgário Paulo Vogt, , EDUNISC, página: 25`
 *
 * ⚠️ 判据只做两件事：把连续逗号压成一个、去掉首尾的孤立标点。
 *    **不猜内容、不重排字段** —— 那是源头的著录格式，我们没有权威改它。
 */
// 🔴 2026-08-31 渲染评审读出来的：`Acre` 的出处栏印着
//    `Rio Acre sur l’encyclopédie Wikipédia (en portugais)` —— 那是**法语版的「参见」链接**，
//    不是这条例句的出处。29 条。
// ⚠️ 判据只认这一个形状，**不放宽到「出处里含 Wikipédia」** ——
//    那样会误伤 247 条正经书目（`1933, Graciliano Ramos, … Cahetés^(pt.wikisource.org)`）。
const REF_SEE_ALSO = /\bsur l[’']encyclop[ée]die\b/i;

function ptCleanRef(raw: string | null): string | null {
  if (!raw) return null;
  if (REF_SEE_ALSO.test(raw)) return null;
  // 2026-12-17（跨语言规则检查）：先走共用 cleanRefText 剥维基标记（[[…]]、^(…)、{{…}}、[http…]），
  //   再做 pt 特有的连续逗号/首尾标点清理；旧版漏了第一步，222 条带标记的出处原样上页面。
  const s = cleanRefText(raw)
    .replace(/\s*,\s*(?=,)/g, '')      // 连续逗号（空字段留下的）
    .replace(/^[\s,.:;-]+/, '')
    .replace(/[\s,.:;-]+$/, '')
    .trim();
  return s.length >= 2 ? s : null;     // 剩不到两个字符的（`.`、`,`）不展示
}

export function PortugueseEntryView({ entry, onWord, speak, onPhrase }: {
  onPhrase?: (text: string) => void;
  entry: PtEntry; onWord: (w: string) => void;
  speak: (word: string, locale: string) => void;
}) {
  const [openPtGroups, setOpenPtGroups] = useState<Record<number, boolean>>({});
  // 2026-12-10（pt 美化，照 es/it/fr）：仅显示释义。只作用于释义板块。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-pt-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('pt-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-pt-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => { document.body.classList.remove('pt-minimal'); document.body.classList.remove('lang-minimal'); };
  }, [applyMinimal, minimal]);
  // 2026-12-10（用户定 B）：分组前按词源首次出现聚拢，同一支词源不再被别的词源切成两块。
  const ptGroups = groupPtSenses(sensesByEtymFirstSeen(entry.senses));
  const ptEtymOrder = etymOrder(ptGroups);
  // 2026-12-10（B42 pt 先行）：源头标 `collocation` 的例句不进普通例句区。
  // 2026-12-11（P2）：多词表达改成**直接读 `phrase` 表**（与 de 同一条路），
  //   A 信号那 118 条已入表；不再在渲染时从例句里剥离。
  const isCollocPt = (x: PtExample) => (x.tags ?? '').split('|').includes('collocation');
  const ptPhraseItems = entry.collocations;
  const jumpToSense = useSenseJump(ptGroups, setOpenPtGroups);
  const posParts = entry.pos ? entry.pos.split('/') : [];
  // 🔴 2026-11-26：例句不再限量（见 `deShownExamples` 注释）—— 全部进
  //    `CollapsibleExamples`，默认 2 条，其余「再显示 N 条」可展开。
  const isVerb = posParts.includes('v');
  const isNoun = posParts.some((p) => p === 'n' || p === 'name');
  const isAdj = posParts.includes('adj');
  // 2026-12-10（对齐 es/it/fr）：词头性别读义项层；m/f 两边都有时不印「阴阳性」。
  const headGender = headGenderOf(entry.gender, entry.senses.map((s) => s.gender));
  const showStubPos = entry.isLemma && !!entry.pos && !entry.senses.some((s) => s.pos);
  // 2026-12-10（pt 美化，照 es/it/fr）：标题报「共 N 条 · 词源 ① N」；
  //   无词源的义项单独成「词源 ？」一支。
  const ptSenseCountByEtym = new Map<string, number>();
  for (const g of ptGroups) {
    if (g.etym) ptSenseCountByEtym.set(g.etym, (ptSenseCountByEtym.get(g.etym) ?? 0) + g.senses.length);
  }
  const ptOrphanEtymKeys = filterOrphanEtymKeys(
    Object.keys(entry.etymologyTexts ?? {})
      .filter((k) => !ptSenseCountByEtym.has(k)
        && !!etymologyDisplay(entry.etymologyTexts?.[k])).sort(), ptEtymOrder);
  for (const k of ptOrphanEtymKeys) ptSenseCountByEtym.set(k, 0);
  const ptEtymOrderAll = new Map(ptEtymOrder);
  for (const k of ptOrphanEtymKeys) ptEtymOrderAll.set(k, ptEtymOrderAll.size + 1);
  const ptUnlabeled = entry.senses.filter((s) => !s.etymKey).length;
  const ptNoEtym = entry.senses.length > 0
    && new Set(entry.senses.map((s) => s.etymKey ?? null)).size <= 1
    && !Object.values(entry.etymologyTexts ?? {}).some((t) => !!etymologyDisplay(t));
  const ptHasUnlabeled = ptUnlabeled > 0 && ptUnlabeled < entry.senses.length;
  const ptEtymologySummary = (() => {
    const n = entry.senses.length;
    const parts = [...ptSenseCountByEtym.entries()]
      .sort((a, b) => (ptEtymOrderAll.get(a[0]) ?? 99) - (ptEtymOrderAll.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    const tail = (ptUnlabeled > 0 && ptSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {ptUnlabeled}</> : null;
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(ptEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  const ptEtymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof ptGroups)[number]; gi: number }[];
  }[] = [];
  ptGroups.forEach((grp, gi) => {
    const last = ptEtymRuns[ptEtymRuns.length - 1];
    if (!last || last.key !== grp.etym) ptEtymRuns.push({ start: gi, key: grp.etym, groups: [] });
    ptEtymRuns[ptEtymRuns.length - 1].groups.push({ grp, gi });
  });
  const ptOrphanStarts = ptOrphanEtymKeys.map((_, i) => ptGroups.length + i);
  const ptAllRunCount = ptEtymRuns.length + ptOrphanEtymKeys.length;
  // 2026-12-29：分支符判据统一走 `etymBranchHasHead`（有分支就渲染，含孤儿支）。
  const ptAllRuns = [
    ...ptEtymRuns,
    ...ptOrphanEtymKeys.map((key, i) => ({ start: ptGroups.length + i, key, groups: [] })),
  ];
  const ptConnectorStarts = new Set(ptAllRuns
    .filter((r) => etymBranchHasHead(entry, r.key, ptSenseCountByEtym.size > 0))
    .map((r) => r.start));
  const ptLastConnectorStart = ptConnectorStarts.size ? Math.max(...ptConnectorStarts) : -1;
  const ptOrphanBlocks = ptOrphanEtymKeys.map((k, i) => {
    const start = ptGroups.length + i;
    return (
      <div className={`etym-group${ptConnectorStarts.has(start)
        ? ` etym-group-labeled${start === ptLastConnectorStart ? ' etym-group-end' : ' etym-group-mid'}`
        : ''}`} key={k}>
        <EtymBlock groups={[{ etym: k }]} i={0} order={ptEtymOrderAll}
            texts={entry.etymologyTexts} editions={entry.etymologyEditions}
            countByEtym={ptSenseCountByEtym}
            forceHead={!(ptEtymOrder.size === 0 && ptOrphanEtymKeys.length === 1)} />
        <div className="etym-orphan-note">暂无对应义项</div>
      </div>
    );
  });
  const ptOrphanRuns: typeof ptEtymRuns = ptOrphanEtymKeys.map((k, i) => ({
    start: ptGroups.length + i, key: k, groups: [],
  }));
  const ptEtymRunsAll = [
    ...ptEtymRuns.filter((r) => r.key !== null),
    ...ptOrphanRuns,
    ...ptEtymRuns.filter((r) => r.key === null),
  ];
  return (
    <article className="entry-detail">
      <header className="entry-header">
        <h2 className="entry-word">{entry.word}</h2>
      </header>

      <PtPhonetics word={entry.word} ipaBr={entry.ipaBr} ipaPt={entry.ipaPt} speak={speak} />

      {/* 🔴 **2026-08-31 从页尾挪上来**（用户：「真人发音怎么跑到下面去了？」）。
          发音是读音的一部分，该紧跟音标 —— 原来它排在「搭配 / 固定短语」后面。
          ⭐ 同时换成 es/it 早就在用的 `HumanAudioRow`：内联小按钮、带录音人与地区来源、
          **死链自动回退 TTS**；pt 原来是页尾一排裸 `<audio controls>`，链接失效就静默变哑。
          ⚠️ `PtAudio` 没有 `file` 字段（`HumanAudioRow` 拿它当 key 与死链标记），
          用 URL 末段补上 —— 那正是 Commons 的文件名。 */}
      <HumanAudioRow
        audios={entry.audio.map((a) => ({
          file: decodeURIComponent(a.url.split('/').pop() ?? a.url),
          url: a.url, speaker: a.speaker, region: a.region, regionSrc: a.regionSrc,
        }))}
        word={entry.word}
        fallback={() => speak(entry.word, entry.ipaBr ? 'pt-BR' : 'pt-PT')}
        regionLabel={(r) => (r === 'pt-BR' ? '巴西' : r === 'pt-PT' ? '葡萄牙' : r)}
      />

      {/* 🔴🔴 **2026-08-31 补**：`dict-core` 的 `altOf` 一直在返回，**这一行漏了写** ——
          库里 7,947 条 `alt_of` 一个用户都看不见。和 it 那次一模一样（意语原文导了
          89,531 条、接口一直在返回、组件那一行漏了写，用户问了才发现）。
          fr 的组件里有这一块，pt 照抄过来 —— 只给裸指针没用，
          查 `Affonso` 的读者要的是 `Afonso` 的意思，所以把目标词的中文跟着显示。
          判据由契约闸守（`altOf` 非空就必须出现 `.alt-of`）。 */}
      {entry.altOf.length > 0 && (
        <div className="alt-of-row">
          {/* 2026-12-10（用户定）：与义项级、与 fr/es/it 统一写「异体：」，
              不再用「异体 →」/裸箭头两种写法混用。 */}
          <span className="alt-of">异体：</span>
          {entry.altOf.map((a) => (
            <span className="alt-of" key={a.target}>
              {a.clickable
                ? <a className="rel-link" href={`#${hashFor(a.target)}`}
                     onClick={(e) => { e.preventDefault(); onWord(a.target); }}>{a.target}</a>
                : <span className="alt-of-plain">{a.target}</span>}
              {a.zh && <span className="alt-of-zh">{a.zh}</span>}
            </span>
          ))}
        </div>
      )}

      {/* 葡语本质徽标：动词看变位类/过去分词/及物性，名词看性别/复数，形容词看阴性形；CEFR 贯穿 */}
      <div className="entry-meta-row entry-badges">
        {entry.level && <span className={`badge cefr cefr-${entry.level[0]}`}>CEFR {entry.level}</span>}
        {isNoun && headGender && (
          <span className={`badge g g-${headGender}`}>
            {GENDER_LABELS[headGender] || headGender}性
          </span>
        )}
        {isVerb && entry.vconj && (
          <span className="badge conj">{PT_VCONJ_LABELS[entry.vconj] || entry.vconj}</span>
        )}
        {isVerb && entry.transitivity && (
          <span className="badge tag trans">{TRANS_LABELS[entry.transitivity] || entry.transitivity}</span>
        )}
        {entry.pronominal && <span className="badge tag refl">代动词</span>}
        {showStubPos && <span className="badge pos">{posLabel(entry.pos)}</span>}
      </div>
      {/* 🔴🔴 **不许加 `entry.isLemma &&`** —— `it` 的 `TVTB` 就是死在这一行：
          一个 `entry.isLemma &&` 挡住 8,552 个词形的整块释义，而接口返回完全正确，
          查库、查接口都看不见。pt 上同一行挡住 **6,520 个词形**
          （`no`／`thesaurus`／`frei`／`abada` 都有自己的义项却不是词元）。
          ⇒ 判据只问「**有没有义项**」，不问「是不是词元」。
          契约闸 `contract-check-pt.tsx` 第一条守着它，改回去会立刻红。 */}
      {entry.senses.length > 0 && (
        <section className={`entry-section entry-senses pt-senses${ptEtymRuns.length > 1 ? ' multi-etym pt-multi-etym' : ''}`}>
          <h3>释义<span className="section-count">（{ptEtymologySummary}）</span>
            <button className="examples-toggle" type="button"
                    aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
              {minimal ? '全部信息' : '仅显示释义'}
            </button>
            <ExamplesToggle />
          </h3>
          {ptEtymRunsAll.map((run, runIdx) => (
            <div className={etymGroupClass(entry, ptEtymRunsAll, runIdx, ptSenseCountByEtym.size > 0, ptNoEtym)} key={run.start}>
              {run.groups.length === 0 ? (
                <>
                  {/* 无义词源：作为正常一支编号（「词源 ② · 0 条」），下面写「暂无对应义项」。 */}
                  <EtymBlock groups={[{ etym: run.key }]} i={0} order={ptEtymOrderAll}
                      texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                      countByEtym={ptSenseCountByEtym}
                      forceHead={!(ptEtymOrder.size === 0 && ptOrphanEtymKeys.length === 1)} />
                  <div className="etym-orphan-note">暂无对应义项</div>
                </>
              ) : (
                <>
              {ptNoEtym
                ? runIdx === 0 && <NoEtymologyBranch />
                : <EtymBlock groups={ptGroups} i={run.start} order={ptEtymOrderAll}
                    texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                    countByEtym={ptSenseCountByEtym} forceHead={ptHasUnlabeled} />}
              {run.key === null && ptSenseCountByEtym.size > 0 && (() => {
                const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
                return (
                  <>
                    <div className="etym-label etym-unlabeled">
                      词源 <span className="etym-hash">？</span>
                      <span className="etym-count"> · {n} 条</span>
                    </div>
                    <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                  </>
                );
              })()}
              {run.groups.map(({ grp, gi }) => (
                <div className="pos-group" key={gi}>
              {grp.pos && <div className="pos-group-label">{posLabel(grp.pos)}</div>}
              <ol className="sense-list">
                {(openPtGroups[gi] || expandAll() ? grp.senses : grp.senses.slice(0, SENSE_PREVIEW)).map((s, i) => (
                  <li className="sense-item" id={s.id != null ? `sense-${s.id}` : undefined} key={s.id ?? i}>
                    <div className="sense-zh">
                      {s.zh || <span className="sense-missing">（待补）</span>}
                      <PtSenseChips sense={s} entryGender={entry.gender} />
                    </div>
                    {/* 🔴 源语言行必须带认得出的语种标签 —— fr 收尾单 C29 记的就是
                        「pt/de 的源语言行没有标记」。这里一次做对，判据由契约闸守。
                        2026-12-10（pt 美化）：原文默认压 3 行 +「全文」。 */}
                    {s.pt && (
                      <ClampText className="sense-src" lang="pt" toggleClass="clamp-toggle-src">
                        <span className="sense-src-lang">PT</span><WikiText text={s.pt} />
                      </ClampText>
                    )}
                    {s.en && (
                      <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
                        <span className="sense-src-lang">EN</span><WikiText text={s.en} />
                      </ClampText>
                    )}
                    {s.altOf.length > 0 && (
                      <div className="sense-altof">
                        {/* 2026-12-10（用户定）：与词条级、与 fr/es/it 统一「异体：」，不用裸箭头。 */}
                        异体：{s.altOf.map((a, i) => (
                          <span className="alt-of" key={a.target}>{i > 0 && '、'}{a.clickable
                              ? <a className="rel-link" href={`#${hashFor(a.target)}`}
                                   onClick={(e) => { e.preventDefault(); onWord(a.target); }}>{a.target}</a>
                              : <span className="alt-of-plain">{a.target}</span>}
                            {a.zh && <span className="alt-of-zh">{a.zh}</span>}
                          </span>
                        ))}
                      </div>
                    )}
                    {s.relations.length > 0 && (
                      <div className="sense-rels">
                        <PtRelationGroups groups={s.relations} onWord={onWord} />
                      </div>
                    )}
                    <CollapsibleExamples
                      items={entry.examples.filter((x) => x.senseId === s.id && !isCollocPt(x))}
                      limit={2}
                      render={(x, xi) => (
                        <div className="sense-example" key={xi} style={EXAMPLE_LINE_STYLE}>
                          <div className="ex-pt" lang="pt"><WikiText text={x.text} /><PtExTags tags={x.tags} /></div>
                          {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                          {!x.zh && x.en && <div className="ex-zh"><WikiText text={x.en} /></div>}
                          {ptCleanRef(x.ref) && <div className="ex-ref"><span className="ex-ref-from">——</span> {ptCleanRef(x.ref)}</div>}
                        </div>
                      )} />
                  </li>
                ))}
                {grp.senses.length > SENSE_PREVIEW && (
                  <li className="sense-more-row">
                    {!openPtGroups[gi] && (
                      <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                    )}
                    <button className="rel-more sense-more-btn" type="button"
                            onClick={() => setOpenPtGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                      {openPtGroups[gi] ? '收起' : `…展开剩余 ${grp.senses.length - SENSE_PREVIEW} 条义项`}
                    </button>
                  </li>
                )}
              </ol>
                </div>
              ))}
                </>
              )}
            </div>
          ))}
        </section>
      )}
      {entry.senses.length === 0 && ptOrphanBlocks.length > 0 && (
        <section className={`entry-section entry-senses pt-senses${ptOrphanEtymKeys.length > 1 ? ' multi-etym pt-multi-etym' : ''}`}>
          {/* 2026-12-10（用户报 `vimos`）：无义词源块也是「释义」板块的一部分，
              不能只剩「词源 ① · 0 条」而没有板块标题；条数也要报。 */}
          <h3>释义<span className="section-count">（{ptEtymologySummary}）</span></h3>
          {ptOrphanBlocks}
        </section>
      )}

      {/* 2026-12-10（pt 美化，照 es/it/fr）：统一「词形」板块 —— 逆向（所属词条）
          与正向（变化形式）两个槽。复数/阴性形/比较级/过去分词/短分词从词头移到这里。 */}
      <WordFormsSection
        base={(entry.inflections.length > 0 || entry.baseForms.length > 0) ? (
          <>
            {entry.baseForms.length > 0 && (
              <div className="exchange-list form-base-list">
                {entry.baseForms.map((bw) => {
                  const base = entry.bases.find((b) => b.word === bw);
                  const zhs = (base?.senses ?? []).map((s) => s.zh).filter(Boolean) as string[];
                  const CAP = 4;
                  const shown = zhs.slice(0, CAP).join('；');
                  return (
                    <span className="rel-item" key={bw}>
                      <a className="rel-link" href={`#${hashFor(bw)}`}
                        onClick={(e) => { e.preventDefault(); onWord(bw); }}>{bw}</a>
                      <span className="exchange-label">
                        （<strong className="form-base-tag">原形</strong>
                        {/* 族 B：原形的 `pos` 是词形级合并串，判不出该取哪一支时不印。
                            2026-12-10（B49）：性别/助动词不进词形区。 */}
                        {base?.pos && !base.pos.includes('/') && <>，{posLabel(base.pos)}</>}
                        {zhs.length > 0 && (
                          <>，[{shown}
                            {zhs.length > CAP && <span className="base-more">… 共 {zhs.length} 义</span>}]
                          </>
                        )}
                        ）
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
            {entry.inflections.length > 0 && (
              <div className="infl-notes pt-infl-notes">
                {[...new Map(entry.inflections
                  .filter((x) => x.label)
                  .map((x) => [`${x.base}\u0000${x.label}`, x])).values()]
                  .map((x, k) => (
                    <div key={k}>
                      {x.clickable
                        ? <a className="rel-link" href={`#${hashFor(x.base)}`}
                             onClick={(e) => { e.preventDefault(); onWord(x.base); }}>{x.base}</a>
                        : x.base}
                      （{x.label}）
                    </div>
                  ))}
              </div>
            )}
          </>
        ) : undefined}
        forms={(() => {
          // 有释义的词只列**短形式**（复数/性数/比较级/过去分词/短分词）；完整变位表
          // 留给无释义的变形页。
          const dedupe = (xs: { form: string; label: string | null }[]) => {
            const by = new Map<string, string[]>();
            for (const x of xs) {
              const labels = by.get(x.form) ?? [];
              if (x.label && !labels.includes(x.label)) labels.push(x.label);
              by.set(x.form, labels);
            }
            return [...by.entries()];
          };
          if (entry.senses.length === 0 && entry.forms.length > 0) {
            return (
              <ul className="form-list">
                <CollapsibleSenses
                  senses={dedupe(entry.forms).map(([form, labels]) => ({ form, label: labels.join('、') }))}
                  limit={40} render={(f: { form: string; label: string }) => (
                    <li className="form-item" key={`${f.form}-${f.label}`}>
                      <a className="rel-link" href={`#${hashFor(f.form)}`}
                         onClick={(e) => { e.preventDefault(); onWord(f.form); }}>{f.form}</a>
                      {f.label && <span className="form-label">{f.label}</span>}
                    </li>
                  )} />
              </ul>
            );
          }
          const SHORT = new Set(['复数', '阳性复数', '阴性单数', '阴性复数', '过去分词', '分词']);
          const rows = dedupe(entry.forms.filter((f) => f.label && SHORT.has(f.label)));
          const seen = new Set(rows.map(([f]) => f));
          const add = (form: string | null, label: string) => {
            if (form && !seen.has(form)) { seen.add(form); rows.push([form, [label]]); }
          };
          add(entry.plural, '复数');
          add(entry.feminine, '阴性形');
          add(entry.comparative, '比较级');
          add(entry.pp, '过去分词');
          add(entry.ppShort, '短分词');
          if (rows.length === 0) return undefined;
          return (
            <div className="exchange-list">
              {rows.map(([form, labels]) => (
                <span className="exchange-item" key={form}>
                  <a className="rel-link" href={`#${hashFor(form)}`}
                    onClick={(e) => { e.preventDefault(); onWord(form); }}>{form}</a>
                  （{labels.join('、')}）
                </span>
              ))}
            </div>
          );
        })()}
        formsLabel={entry.senses.length > 0 ? '变化形式' : '词形变化'}
        baseLabel={entry.inflections.length > 0 ? '所属词条' : '参见'}
      />

      <PhraseSection items={ptPhraseItems} lang="pt" onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {/* 🔴 真人录音。fr 那轮的头号事故就在这里：库里 39 万条 URL，
          而 `french.ts` 里 `FROM audio` 出现 **0 次** —— 一个用户都看不见。
          pt 的地区标记是**有出处的**（`region_src` = tag / filename / speaker），
          说不出出处的一律不标，不猜。 */}
      {entry.examples.some((x) => x.senseId === null) && (
        <section className="entry-section examples-section">
          {/* 2026-11-26（用户定）：有义项时叫「其他例句」—— 上面的义项里已经有例句，
              这一块只是没挂到义项的。无义项的变形页/补收词头没有「其他」可言，仍叫「例句」。 */}
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          {/* ⚠️ 只留**没有义项归属**的（40,438 条）；有归属的 10,581 条已经画在
              各自义项下面了，两边都印＝读者同一页看见两遍。
              🔴 **2026-08-31 换成五门通用的标记**（用户：「pt 的这部分和其他语言不一致，样式上」）：
              这块原来用的是 `.example-list`/`.example-item`/`.example-text`——**全项目独一份**，
              而 es/it/fr **以及 pt 自己的义项内例句**用的都是 `.sense-example`/`.ex-*`。
              后果是同一页上两种例句样式并存。 */}
          <CollapsibleExamples items={entry.examples.filter((x) => x.senseId === null && !isCollocPt(x))} limit={2}
            render={(x, i) => (
              <div className="sense-example" key={i} style={EXAMPLE_LINE_STYLE}>
                <div className="ex-pt" lang="pt"><WikiText text={x.text} /><PtExTags tags={x.tags} /></div>
                {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                {!x.zh && x.en && <div className="ex-zh"><WikiText text={x.en} /></div>}
                {ptCleanRef(x.ref) && <div className="ex-ref"><span className="ex-ref-from">——</span> {ptCleanRef(x.ref)}</div>}
              </div>
            )} />
        </section>
      )}

      {entry.relations.length > 0 && (
        <section className="entry-section pt-entry-relations">
          {/* 2026-12-10（对齐 en/es/it/fr）：与 en 同名「词汇关系」；这里只放
              **没有义项归属**的那一批，有归属的已画在各自义项下面。 */}
          <h3>词汇关系</h3>
          <PtRelationGroups groups={entry.relations} onWord={onWord} allowAll />
        </section>
      )}
    </article>
  );
}

// 关系组的渲染只有这一份，词条级与义项级共用（两处各抄一遍＝迟早分叉）。
// 2026-12-10（对齐 en/es/it/fr）：固定顺序、关系名带「词」、两列 grid、
// 词条级长列表给「全部 N」。
function PtRelationGroups({ groups, onWord, allowAll = false }: {
  groups: PtRelationGroup[]; onWord: (w: string) => void; allowAll?: boolean;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="rel-groups">
      {[...groups].sort((a, b) => ptRelationRank(a.kind) - ptRelationRank(b.kind)).map((g) => (
        <div className="rel-group pt-rel-row" key={g.kind}>
          <span className="rel-kind">{PT_RELATION_LABELS[g.kind] ?? REL_LABELS[g.kind] ?? g.kind}</span>
          <span className="pt-rel-targets">
            <RelationTargets targets={g.targets} onWord={onWord} allowAll={allowAll} />
          </span>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// 德语词条视图 —— 德语专属，把本质特征做成一等展示：
// 名词 der/die/das 冠词 + 属格/复数著录；动词三基本形式（Infinitiv–Präteritum–
// Partizip II）+ 完成时助动词 haben/sein + 强弱/可分；形容词比较级/最高级。
// 自包含，不复用 es/it/fr/pt 的视图。
// ============================================================================

function deVclassLabel(v: string): string {
  const [base, cls] = v.split('-');
  const b = DE_VCLASS_BASE[base] || base;
  return cls ? `${b}·第${cls}类` : b;
}

function isNounPos(pos: string | null): boolean {
  if (!pos) return false;
  return pos.split('/').some((p) => p === 'n' || p === 'name');
}

function DeSenseChips({ sense, entryGender }: { sense: DeSense; entryGender?: string | null }) {
  const chips: { cls: string; text: string }[] = [];
  // 2026-12-10（de 对齐 en/es/it/fr/pt G48）：词头无性别 / mf / 与词头不同 → 显示；
  // 只用「阳/阴」，不带冠词（`der/die` 不单独印 —— 性别本身已隐含常规冠词）。
  // ⚠️ de 的 `sense.gender` **目前全库 0 行**（实测 2026-12-10）。判据仍按标准写：
  //    数据将来补上就自动生效；契约闸用同一判据算期望值，现在期望值恒为 0。
  if (sense.gender && (entryGender == null || entryGender === 'mf' || sense.gender !== entryGender)) {
    const k = deGenderKey(sense.gender) || sense.gender;
    chips.push({ cls: `g g-${k}`, text: DE_GENDER_LABELS[k] || k });
  }
  for (const r of sense.regions) chips.push({ cls: 'reg', text: DE_REGION_LABELS[r] || r });
  for (const r of sense.registers) chips.push({ cls: 'lex', text: REGISTER_LABELS[r] || r });
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

/** 关系组渲染（词条级与义项级共用这一份）。2026-12-10 对齐 en/es/it/fr/pt：
 *  固定顺序、关系名带「词」、两列 grid、词条级长列表给「全部 N」。 */
function DeRelationGroups({ groups, onWord, allowAll = false }: {
  groups: DeRelGroup[]; onWord: (w: string) => void; allowAll?: boolean;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="rel-groups">
      {[...groups].sort((a, b) => deRelationRank(a.kind) - deRelationRank(b.kind)).map((g) => (
        <div className="rel-group de-rel-row" key={g.kind}>
          <span className="rel-kind">{DE_RELATION_LABELS[g.kind] ?? REL_LABELS[g.kind] ?? g.kind}</span>
          <span className="de-rel-targets">
            <RelationTargets targets={g.targets} onWord={onWord} allowAll={allowAll} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** 读音的定界符跟它自己的记法：音位式 `/…/`、窄式 `[…]`（与其余九门同一条）。 */
const deDelim = (notation: string | null | undefined, ipa: string) =>
  notation === 'narrow' ? `[${ipa}]` : `/${ipa}/`;

/** 读音去重：同一个 IPA（同地区）只算一条。2026-09-10 实测 12,872 个词按词性
 *  拆出多行读音，其中读音真的不同的只有 1,215 个 —— 另外 11,657 个把这一个音重复印 2–3 遍。
 *  ⚠️ **组件与契约闸共用这一份**：闸自己再写一遍去重规则，两边会漂开。 */
export function deDistinctReadings<T extends { ipa: string; region: string | null }>(readings: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of readings) {
    const k = `${r.ipa}|${r.region ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

/**
 * de 的例句分两处渲染，**这份规则只许有一份**，契约闸 `import` 它来算期望值。
 * 🔴 两边各写一版必然漂开 —— 2026-09-10 例句改成按义项归位时，
 *    闸里那条 `slice(0, 12)` 当场报 66 条假红（同一天 `capAudios` 已经踩过一次）。
 *   · 挂在义项上的：嵌在该义项下，**默认 2 句、其余可展开**（与其余九门同一规则）
 *   · `senseId` 为空的：另起一个词条级「例句」区，**最多 12 句**
 */
/** B31：pt 例句前的源头标签（同 DeExTags）。 */
function PtExTags({ tags }: { tags: string | null }) {
  if (!tags) return null;
  return <>{tags.split('|').filter((t) => PT_EXAMPLE_TAG_LABELS[t]).map((t) => (
    <span key={t} className="ex-chip">{PT_EXAMPLE_TAG_LABELS[t]}</span>))}</>;
}

/** B31：vi 例句前的源头标签（同 DeExTags）。 */
function ViExTags({ tags }: { tags: string | null }) {
  if (!tags) return null;
  return <>{tags.split('|').filter((t) => VI_EXAMPLE_TAG_LABELS[t]).map((t) => (
    <span key={t} className="ex-chip">{VI_EXAMPLE_TAG_LABELS[t]}</span>))}</>;
}

/** B31：es 例句前的源头标签（同 DeExTags）。 */
function EsExTags({ tags }: { tags: string | null }) {
  if (!tags) return null;
  return <>{tags.split('|').filter((t) => ES_EXAMPLE_TAG_LABELS[t]).map((t) => (
    <span key={t} className="ex-chip">{ES_EXAMPLE_TAG_LABELS[t]}</span>))}</>;
}

/** B31：例句前的源头标签。键没映射就不印 —— 不拿英文键兜底（契约闸全值域查漏）。 */
function DeExTags({ tags }: { tags: string | null }) {
  if (!tags) return null;
  return <>{tags.split('|').filter((t) => DE_EXAMPLE_TAG_LABELS[t]).map((t) => (
    <span key={t} className="ex-chip">{DE_EXAMPLE_TAG_LABELS[t]}</span>))}</>;
}

/**
 * 哪些例句该出现在页面上。**2026-11-26 起不再限量 —— 返回全部。**
 *
 * 原来这里是「每义项 ≤3 条 + 词条级 ≤12 条」，第 4 条起**既不显示、也没有任何展开入口**
 * —— 那是把库里的例句藏起来（用户 2026-09-10：「不要擅自折叠信息，只有展示了全部信息，
 * 我才好判断」）。现在全部进 `CollapsibleExamples`：默认 2 条，其余「再显示 N 条」。
 *
 * ⚠️ 函数保留（不再删）：组件与契约闸必须走**同一处**判据，否则两边各写一份迟早漂开
 *    （`[[fix-regression-and-gate]]` 的第三种机制；`capAudios` 那轮已经踩过）。
 */
export function deShownExamples(
  _senses: { id: number }[],
  examples: { senseId: number | null }[],
): Set<{ senseId: number | null }> {
  return new Set(examples);
}

// 🔴 2026-09-12：分组键加上**词源** —— 用户看 en 的 `gore` 问「为什么有两轮名词/动词」，
//    那是三个同形异源的词，而只按词性合组会把两个不同源的同词性块并成一个。
//    详见 `groupEnSenses` 的长注释与 `etymOrder()`（键是不透明的，序号由展示层重排）。
function groupDeSenses(senses: DeSense[]): {
  pos: string | null; etym: string | null; senses: DeSense[];
}[] {
  const groups: { pos: string | null; etym: string | null; senses: DeSense[] }[] = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = groups[groups.length - 1];
    // 组的 `etym` 取**第一个已知的**：未知的义项并进来时不该把它抹成 null。
    if (last && last.pos === s.pos && sameEtymGroup(last.etym, etym)) {
      last.senses.push(s);
      if (last.etym === null) last.etym = etym;
      continue;
    }
    groups.push({ pos: s.pos, etym, senses: [s] });
  }
  return groups;
}

/** 多词表达：按 kind 分三组渲染（2026-12-11 P1-de）。
 *  数据来自 `collocation` 表（服务层已按 `hidden=0` 过滤），不再在渲染时剥离例句。
 *  ⚠️ 组序按用户 2026-12-11 的决定：固定表达 / 谚语 在「搭配」之前。 */
// 用户 2026-12-11 定：不用「多词表达」（MWE 直译、偏术语），改用「短语与习语」。
const PHRASE_SECTION_TITLE = '短语与习语';

// 2026-12-14 用户定：**不做映射**，5 个 kind 各自成组，让读者自己判断。
//   每个词条只显示实际有数据的组（多数词只有 1～2 组）。
const PHRASE_GROUPS: Array<[string, string[]]> = [
  ['固定表达', ['expression']],
  ['谚语', ['proverb']],
  ['搭配', ['collocation']],
  ['习语', ['idiom']],
  ['格言', ['saying']],
  // 2026-12-26（vi P2）：越南语 `ca dao`（民间歌谣）与谚语并列的体裁，不硬塞进 proverb。
  ['歌谣', ['folk-verse']],
];

function DePhraseSection({ items, onPhrase, onJumpSense }: {
  items: DePhrase[];
  onPhrase?: (text: string) => void;
  onJumpSense?: (id: number) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className="entry-section de-phrases">
      <PhraseHead showLegend={!!onJumpSense && items.some((x) => x.senseId != null && x.src != null)} />
      {PHRASE_GROUPS.map(([label, kinds]) => {
        const rows = items.filter((x) => kinds.includes(x.kind));
        if (rows.length === 0) return null;
        return (
          <PhraseGroup key={label} label={label} rows={rows} lang="de"
            onPhrase={onPhrase} onJumpSense={onJumpSense} />
        );
      })}
    </section>
  );
}

export function GermanEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: DeEntry; speakLocale: string; onWord: (w: string) => void;
  onPhrase?: (text: string) => void;
  speak: (word: string, locale: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  const [openDeGroups, setOpenDeGroups] = useState<Record<number, boolean>>({});
  const [openMorePron, setOpenMorePron] = useState(false);
  // 2026-12-10（de 美化，照 es/it/fr/pt）：仅显示释义。只作用于释义板块。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-de-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('de-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-de-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => { document.body.classList.remove('de-minimal'); document.body.classList.remove('lang-minimal'); };
  }, [applyMinimal, minimal]);

  // 2026-12-10（用户定 B，照其余六门）：分组前按词源首次出现聚拢 —— 同一支词源
  // 被别的词源切成两块时，页面上会出现两个「词源 ①」（de 实测 2,131 个多词源词）。
  const deGroups = groupDeSenses(sensesByEtymFirstSeen(entry.senses));
  const deEtymOrder = etymOrder(deGroups);
  // B42：源头标 `collocation` 的例句是真搭配。de 实测 **0 条**（例句标签只有 190 条
  // `figurative`）。规则先接上：将来某版补了标签，这一处不用再改一遍。
  const isCollocDe = (x: DeExample) => (x.tags ?? '').split('|').includes('collocation');
  const jumpToSense = useSenseJump(deGroups, setOpenDeGroups);
  const posParts = entry.pos ? entry.pos.split('/') : [];
  const isVerb = posParts.includes('v');
  const isNoun = posParts.some((p) => p === 'n' || p === 'name');
  const isAdj = posParts.includes('adj');
  // 2026-12-10（对齐 es/it/fr/pt）：词头性别读义项层；`f/m`、`m/n` 这类组合码先归一 ——
  // 否则页面上印的是原码「f/m性」（全库 1,879 个词条、38 种写法）。
  const headGender = headGenderOf(entry.gender, entry.senses.map((s) => s.gender));
  const headKey = deGenderKey(headGender);
  const headLabel = headKey ? (DE_GENDER_LABELS[headKey] || headKey) : null;
  const showStubPos = entry.isLemma && !!entry.pos && !entry.senses.some((s) => s.pos);
  // 多性别名词（Band der/die/das 各自变格）：词头不塞单一冠词，改「词形」区逐性别范式束。
  const multiGender = isNoun && entry.nounVariants.length > 1;

  // ── 释义标题统计（DISPLAY_STANDARD §3.1，与 en/es/it/fr/pt 同一口径）──
  const deSenseCountByEtym = new Map<string, number>();
  for (const g of deGroups) {
    if (g.etym) deSenseCountByEtym.set(g.etym, (deSenseCountByEtym.get(g.etym) ?? 0) + g.senses.length);
  }
  const deOrphanEtymKeys = filterOrphanEtymKeys(
    Object.keys(entry.etymologyTexts ?? {})
      .filter((k) => !deSenseCountByEtym.has(k)
        && !!etymologyDisplay(entry.etymologyTexts?.[k])).sort(), deEtymOrder);
  for (const k of deOrphanEtymKeys) deSenseCountByEtym.set(k, 0);
  const deEtymOrderAll = new Map(deEtymOrder);
  for (const k of deOrphanEtymKeys) deEtymOrderAll.set(k, deEtymOrderAll.size + 1);
  const deUnlabeled = entry.senses.filter((s) => !s.etymKey).length;
  const deNoEtym = entry.senses.length > 0
    && new Set(entry.senses.map((s) => s.etymKey ?? null)).size <= 1
    && !Object.values(entry.etymologyTexts ?? {}).some((t) => !!etymologyDisplay(t));
  const deHasUnlabeled = deUnlabeled > 0 && deUnlabeled < entry.senses.length;
  const deEtymologySummary = (() => {
    const n = entry.senses.length;
    const parts = [...deSenseCountByEtym.entries()]
      .sort((a, b) => (deEtymOrderAll.get(a[0]) ?? 99) - (deEtymOrderAll.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    const tail = (deUnlabeled > 0 && deSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {deUnlabeled}</> : null;
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(deEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  // 词源分组（runs）：同一支词源的相邻词性组合成一块，块头只印一次。
  const deEtymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof deGroups)[number]; gi: number }[];
  }[] = [];
  deGroups.forEach((grp, gi) => {
    const last = deEtymRuns[deEtymRuns.length - 1];
    if (!last || last.key !== grp.etym) deEtymRuns.push({ start: gi, key: grp.etym, groups: [] });
    deEtymRuns[deEtymRuns.length - 1].groups.push({ grp, gi });
  });
  const deOrphanStarts = deOrphanEtymKeys.map((_, i) => deGroups.length + i);
  // 渲染顺序：有义项 → 无义词源（0 条）→ 未标注词源支（DISPLAY_STANDARD §3.2）。
  const deEtymRunsAll = [
    ...deEtymRuns.filter((r) => r.key !== null),
    ...deOrphanEtymKeys.map((k, i) => ({ start: deGroups.length + i, key: k, groups: [] })),
    ...deEtymRuns.filter((r) => r.key === null),
  ];
  const deAllRunCount = deEtymRuns.length + deOrphanEtymKeys.length;
  // 2026-12-29：分支符判据统一走 `etymBranchHasHead`。
  const deConnectorStarts = new Set(deEtymRunsAll
    .filter((r) => etymBranchHasHead(entry, r.key, deSenseCountByEtym.size > 0))
    .map((r) => r.start));
  const deLastConnectorStart = deConnectorStarts.size ? Math.max(...deConnectorStarts) : -1;

  // 音标行：**同一 IPA 只印一遍**（规则见 `deDistinctReadings`，契约闸共用同一份）。
  // 定界符跟记法；主音在前、之后 2 条、其余「更多」。
  const uniqReadings = deDistinctReadings(entry.readings);
  const mainReading = uniqReadings[0] ?? null;
  const altReadings = uniqReadings.slice(1, 3);
  const restReadings = uniqReadings.slice(3);
  const morePron = openMorePron || expandAll();

  // 「所属词条」：这个词形是谁的变形。2026-12-10 起服务层不再 LIMIT 60（见 german.ts），
  // 单页最大 370 条，分页给全 —— 有截断就必须能一路看到底。
  const baseInfl = [...new Map(entry.inflections.filter((x) => x.label)
    .map((x) => [`${x.base}\u0000${x.label}`, x] as const)).values()];
  const basePaged = usePaged(baseInfl.length, 24, 24);
  const derivPaged = usePaged(entry.derivedForms.length, 24, 24);
  const deWordRelations = entry.relations.filter((g) => !DE_IDIOM_RELATION_KINDS.has(g.kind));

  return (
    <article className="entry-detail">
      <header className="entry-header">
        <h2 className="entry-word">{entry.word}</h2>
      </header>

      {entry.ipa && mainReading && (
        <div className="phonetic-row">
          <button className="phonetic-btn" onClick={() => speak(entry.word, speakLocale)}
                disabled={!canSpeak} title={canSpeak ? '播放语音' : '暂无音源'} type="button">
            {mainReading.region && (
              <span className="phonetic-label">{DE_REGION_LABELS[mainReading.region] || mainReading.region}</span>
            )}
            <span className="phonetic-value">{deDelim(mainReading.notation, mainReading.ipa)}</span>
            <SpeakerIcon />
          </button>
          {/* 没有独立音源的读音仍是胶囊（`is-static`，无喇叭），不画成纯文本。 */}
          {altReadings.map((r) => (
            <span className="phonetic-btn is-static" key={`${r.ipa}-${r.region ?? ''}`} title="暂无音源">
              {r.region && <span className="phonetic-label">{DE_REGION_LABELS[r.region] || r.region}</span>}
              <span className="phonetic-value">{deDelim(r.notation, r.ipa)}</span>
            </span>
          ))}
          {morePron && restReadings.map((r) => (
            <span className="phonetic-more-row" key={`${r.ipa}-${r.region ?? ''}`}>
              <span className="phonetic-more-values">
                <span className="phonetic-value">{deDelim(r.notation, r.ipa)}</span>
              </span>
              {r.region && <span className="phonetic-region">{DE_REGION_LABELS[r.region] || r.region}</span>}
            </span>
          ))}
          {restReadings.length > 0 && !expandAll() && (
            <button className="phonetic-more-btn" type="button"
                    onClick={() => setOpenMorePron((v) => !v)}>
              {morePron ? '收起' : `更多 (${restReadings.length})`}
            </button>
          )}
        </div>
      )}

      {/* 真人发音：紧跟音标（与 en/es/it/fr/pt 同一位置、同一个组件）。
          ⚠️ `GermanAudio` 没有 `file` 字段（`HumanAudioRow` 拿它当 key 与死链标记），
             用 URL 末段补上 —— 那正是 Commons 的文件名。 */}
      <HumanAudioRow
        audios={entry.audio.map((a) => ({
          file: decodeURIComponent(a.url.split('/').pop() ?? a.url),
          url: a.url, speaker: a.speaker, region: a.region, regionSrc: a.regionSrc,
        }))}
        word={entry.word}
        fallback={() => speak(entry.word, speakLocale)}
        regionLabel={(r) => DE_REGION_LABELS[r] || r}
      />

      {/* 德语本质徽标：名词看性别、动词看助动词/变类/可分/反身，CEFR 贯穿。
          🔴 `government`（支配 Rektion）按 B48 隐藏：豆包值、无 kaikki 出处。
          ⚠️ 性别徽标读义项层（`headGenderOf`），组合码由 `deGenderKey` 归一后取名字。 */}
      <div className="entry-meta-row entry-badges">
        {entry.level && <span className={`badge cefr cefr-${entry.level[0]}`}>CEFR {entry.level}</span>}
        {isNoun && headKey && headLabel && (
          <span className={`badge g g-${headKey}`}>
            {headLabel}性 · {DE_ARTICLE[headKey] || headKey}
          </span>
        )}
        {isVerb && entry.aux && (
          <span className={`badge aux aux-${entry.aux === 'sein' ? 'être' : 'avoir'}`}>{DE_AUX_LABELS[entry.aux]}</span>
        )}
        {isVerb && entry.vclass && (
          <span className="badge conj">{deVclassLabel(entry.vclass)}</span>
        )}
        {isVerb && entry.separable && (
          <span className="badge sep">可分 · {entry.sepPrefix}-</span>
        )}
        {isVerb && entry.reflexive && <span className="badge tag">反身 sich</span>}
        {showStubPos && <span className="badge pos">{posLabel(entry.pos)}</span>}
      </div>
      {/* 🔴🔴 判据只问「有没有义项」，**不许加 `entry.isLemma &&`** —— 它挡住 124,291
          个有义项的词形（`'Ndrangheta`、`'n Abend`），接口返回完全正确、页面一个字不显示。 */}
      {entry.senses.length > 0 && (
        <section className={`entry-section entry-senses de-senses${deEtymRunsAll.length > 1 ? ' multi-etym de-multi-etym' : ''}`}>
          <h3>释义<span className="section-count">（{deEtymologySummary}）</span>
            <button className="examples-toggle" type="button"
                    aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
              {minimal ? '全部信息' : '仅显示释义'}
            </button>
            <ExamplesToggle />
          </h3>
          {deEtymRunsAll.map((run, runIdx) => (
            <div className={etymGroupClass(entry, deEtymRunsAll, runIdx, deSenseCountByEtym.size > 0, deNoEtym)} key={run.start}>
              {run.groups.length === 0 ? (
                <>
                  {/* 无义词源（0 条）：作为正常一支编号，下面写「暂无对应义项」。
                      de 实测孤立词源 0（2026-12-10，全库 153,616 个有词源正文的词），
                      这一段是标准的兜底形状，不是当前数据的样子。 */}
                  <EtymBlock groups={[{ etym: run.key }]} i={0} order={deEtymOrderAll}
                      texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                      countByEtym={deSenseCountByEtym}
                      forceHead={!(deEtymOrder.size === 0 && deOrphanEtymKeys.length === 1)} />
                  <div className="etym-orphan-note">暂无对应义项</div>
                </>
              ) : (
                <>
                  {deNoEtym
                    ? runIdx === 0 && <NoEtymologyBranch />
                    : <EtymBlock groups={deGroups} i={run.start} order={deEtymOrderAll}
                        texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                        countByEtym={deSenseCountByEtym} forceHead={deHasUnlabeled} />}
                  {run.key === null && deSenseCountByEtym.size > 0 && (() => {
                    const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
                    return (
                      <>
                        <div className="etym-label etym-unlabeled">
                          词源 <span className="etym-hash">？</span>
                          <span className="etym-count"> · {n} 条</span>
                        </div>
                        <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                      </>
                    );
                  })()}
                  {run.groups.map(({ grp, gi }) => (
                    <div className="pos-group" key={gi}>
                      {grp.pos && <div className="pos-group-label">{posLabel(grp.pos)}</div>}
                      <ol className="sense-list">
                        {(openDeGroups[gi] || expandAll() ? grp.senses : grp.senses.slice(0, SENSE_PREVIEW)).map((s, i) => (
                          <li className="sense-item" id={s.id != null ? `sense-${s.id}` : undefined} key={s.id ?? i}>
                            <div className="sense-zh">
                              {s.zh || <span className="sense-missing">（待补）</span>}
                              <DeSenseChips sense={s} entryGender={entry.gender} />
                            </div>
                            {/* 顺序固定（DISPLAY_STANDARD §3.4）：本语言原文 → 英文 → 异体 → 关系 → 例句。
                                2026-12-10 之前 de 是 EN 在前 —— de 的读者先要的是德语原文。 */}
                            {s.de && (
                              <ClampText className="sense-src" lang="de" toggleClass="clamp-toggle-src">
                                {s.de.split('\n').map((line, di) => (
                                  <Fragment key={di}>
                                    {di > 0 && <br />}
                                    {di === 0 && <span className="sense-src-lang">DE</span>}
                                    <WikiText text={line} />
                                  </Fragment>
                                ))}
                              </ClampText>
                            )}
                            {s.en && (
                              <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
                                <span className="sense-src-lang">EN</span><WikiText text={s.en} />
                              </ClampText>
                            )}
                            {s.altOf.length > 0 && (
                              <div className="sense-altof">
                                异体：{s.altOf.map((a, i) => (
                                  <span className="alt-of" key={a.target}>{i > 0 && '、'}{a.clickable
                                      ? <a className="rel-link" href={`#${hashFor(a.target)}`}
                                           onClick={(e) => { e.preventDefault(); onWord(a.target); }}>{a.target}</a>
                                      : <span className="alt-of-plain">{a.target}</span>}
                                    {a.zh && <span className="alt-of-zh">{a.zh}</span>}
                                  </span>
                                ))}
                              </div>
                            )}
                            {/* 2026-12-11 P1：习语/谚语已进 `collocation` 表、在「多词表达」区渲染；
                                关系边里的同类不再画第二遍（数据仍在，只是不展示）。 */}
                            {s.relations.some((g) => !DE_IDIOM_RELATION_KINDS.has(g.kind)) && (
                              <div className="sense-rels">
                                <DeRelationGroups
                                  groups={s.relations.filter((g) => !DE_IDIOM_RELATION_KINDS.has(g.kind))}
                                  onWord={onWord} />
                              </div>
                            )}
                            <CollapsibleExamples
                              items={entry.examples.filter((x) => x.senseId === s.id && !isCollocDe(x))}
                              limit={2}
                              render={(x, xi) => (
                                <div className="sense-example" key={xi} style={EXAMPLE_LINE_STYLE}>
                                  <div className="ex-de" lang="de"><WikiText text={x.text} /><DeExTags tags={x.tags} /></div>
                                  {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                                  {deRefText(x.ref) && (
                                    <div className="ex-ref"><span className="ex-ref-from">——</span> {deRefText(x.ref)}</div>
                                  )}
                                </div>
                              )} />
                          </li>
                        ))}
                        {grp.senses.length > SENSE_PREVIEW && (
                          <li className="sense-more-row">
                            {!openDeGroups[gi] && (
                              <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                            )}
                            <button className="rel-more sense-more-btn" type="button"
                                    onClick={() => setOpenDeGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                              {openDeGroups[gi] ? '收起' : `…展开剩余 ${grp.senses.length - SENSE_PREVIEW} 条义项`}
                            </button>
                          </li>
                        )}
                      </ol>
                    </div>
                  ))}
                </>
              )}
            </div>
          ))}
        </section>
      )}

      {/* 无义词条：0 条词源块也挂在「释义」板块标题下（DISPLAY_STANDARD §3.1）。
          de 实测孤立词源 0，这个分支当前不会出现 —— 形状按标准留好。 */}
      {entry.senses.length === 0 && deOrphanEtymKeys.length > 0 && (
        <section className={`entry-section entry-senses de-senses${deOrphanEtymKeys.length > 1 ? ' multi-etym de-multi-etym' : ''}`}>
          <h3>释义<span className="section-count">（{deEtymologySummary}）</span></h3>
          {deEtymRunsAll.filter((run) => run.groups.length === 0).map((run) => (
            <div className={`etym-group${deConnectorStarts.has(run.start)
              ? ` etym-group-labeled${run.start === deLastConnectorStart ? ' etym-group-end' : ' etym-group-mid'}`
              : ''}`} key={run.start}>
              <EtymBlock groups={[{ etym: run.key }]} i={0} order={deEtymOrderAll}
                  texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                  countByEtym={deSenseCountByEtym}
                  forceHead={!(deEtymOrder.size === 0 && deOrphanEtymKeys.length === 1)} />
              <div className="etym-orphan-note">暂无对应义项</div>
            </div>
          ))}
        </section>
      )}

      {/* 2026-12-10（de 美化，照 es/it/fr/pt）：统一「词形」板块 —— 逆向（所属词条）
          与正向（变化形式）两个槽。属格/复数/过去式/过去分词/比较级从词头下方的
          `de-forms` 盒子移到这里；多性别名词的范式束也进「变化形式」（不拍平）。 */}
      <WordFormsSection
        base={(baseInfl.length > 0 || entry.bases.length > 0) ? (
          <>
            {baseInfl.length > 0 && (
              <div className="infl-notes de-infl-notes">
                {baseInfl.slice(0, basePaged.limit).map((x, k) => (
                  <div key={k}>
                    {x.clickable
                      ? <a className="rel-link" href={`#${hashFor(x.base)}`}
                           onClick={(e) => { e.preventDefault(); onWord(x.base); }}>{x.base}</a>
                      : x.base}
                    （{x.label}）
                  </div>
                ))}
                {basePaged.rest > 0 && (
                  <button className="rel-more" type="button" onClick={basePaged.more}>
                    再显示 {Math.min(24, basePaged.rest)} 个（剩 {basePaged.rest}）
                  </button>
                )}
                {!expandAll() && basePaged.limit > 24 && (
                  <button className="rel-more" type="button" onClick={basePaged.less}>收起</button>
                )}
              </div>
            )}
            {/* 变形页：把原形内联进来（服务层只在「这一页没有自己的义项」时填 `bases`）。
                按 B49：原形行只留「原形 + 唯一词性 + [释义]」，**不印性别/助动词**。 */}
            {entry.bases.length > 0 && (
              <div className="exchange-list form-base-list">
                {entry.bases.map((base) => {
                  const zhs = base.senses.map((s) => s.zh).filter(Boolean) as string[];
                  const CAP = 4;
                  const shown = zhs.slice(0, CAP).join('；');
                  return (
                    <span className="rel-item" key={base.word}>
                      <a className="rel-link" href={`#${hashFor(base.word)}`}
                        onClick={(e) => { e.preventDefault(); onWord(base.word); }}>{base.word}</a>
                      <span className="exchange-label">
                        （<strong className="form-base-tag">原形</strong>
                        {base.pos && !base.pos.includes('/') && <>，{posLabel(base.pos)}</>}
                        {zhs.length > 0 && (
                          <>，[{shown}
                            {zhs.length > CAP && <span className="base-more">… 共 {zhs.length} 义</span>}]
                          </>
                        )}
                        ）
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </>
        ) : undefined}
        forms={(() => {
          // 无释义的变形页保留**完整** forms（分页 40）。
          if (entry.senses.length === 0) {
            const by = new Map<string, string[]>();
            for (const f of entry.forms) {
              const labels = by.get(f.form) ?? [];
              if (f.label && !labels.includes(f.label)) labels.push(f.label);
              by.set(f.form, labels);
            }
            if (by.size === 0) return undefined;
            return (
              <ul className="form-list">
                <CollapsibleSenses
                  senses={[...by.entries()].map(([form, labels]) => ({ form, label: labels.join('、') }))}
                  limit={40} render={(f: { form: string; label: string }) => (
                    <li className="form-item" key={`${f.form}-${f.label}`}>
                      <a className="rel-link" href={`#${hashFor(f.form)}`}
                         onClick={(e) => { e.preventDefault(); onWord(f.form); }}>{f.form}</a>
                      {f.label && <span className="form-label">{f.label}</span>}
                    </li>
                  )} />
              </ul>
            );
          }
          // 有释义的词只列**短形式**。de 的三类原形各取自己的核心形式：
          //   名词 复数/属格 ｜ 动词 过去式/过去分词 ｜ 形容词 比较级/最高级。
          // ⚠️ 过去分词**不带 haben/sein 前缀** —— 助动词是词条属性不是词形（B49）。
          const rows: [string, string][] = [];
          const seen = new Set<string>();
          const add = (form: string | null, label: string) => {
            if (form && !seen.has(form)) { seen.add(form); rows.push([form, label]); }
          };
          if (isNoun) { add(entry.plural, '复数'); add(entry.genitive, '属格'); }
          if (isVerb) { add(entry.praeteritum, '过去式'); add(entry.partizip2, '过去分词'); }
          if (isAdj && !isVerb) { add(entry.comparative, '比较级'); add(entry.superlative, '最高级'); }
          if (rows.length === 0 && !multiGender) return undefined;
          return (
            <>
              {rows.length > 0 && (
                <div className="exchange-list">
                  {rows.map(([form, label]) => (
                    <span className="exchange-item" key={form}>
                      <a className="rel-link" href={`#${hashFor(form)}`}
                        onClick={(e) => { e.preventDefault(); onWord(form); }}>{form}</a>
                      （{label}）
                    </span>
                  ))}
                </div>
              )}
              {multiGender && (
                <div className="de-noun-variants">
                  {entry.nounVariants.map((v) => (
                    <div className="de-nv-row" key={v.g}>
                      <span className={`de-article g-${v.g}`}>{DE_ARTICLE[v.g] || ''}</span>{' '}
                      <span className="de-nv-word">{entry.word}</span>
                      <span className="de-nv-forms">
                        {v.gen && <>{' '}<span className="de-form-k">属格</span> {v.gen}</>}
                        {v.pl && <>{' '}<span className="de-form-k">复数</span> {v.pl}</>}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
        formsLabel={entry.senses.length > 0 ? '变化形式' : '词形变化'}
        baseLabel={baseInfl.length > 0 ? '所属词条' : '参见'}
      />

      {/* ③ 构词与变形**分区**（收尾单 C13，外审两家一致）：
          `Häuslein ← Haus 指小词` 与 `Häuser ← Haus 复数` 并排会被当成格形式。
          2026-12-10：两个方向原来都叫「构词」，读者分不清谁派生谁 —— 标题分开写。 */}
      {entry.derivations.length > 0 && (
        <section className="entry-section">
          <h3>构词来源</h3>
          <div className="de-infl-list">
            {entry.derivations.map((d, i) => (
              <span className="de-infl" key={i}>
                {d.clickable
                  ? <a className="rel-link" href={`#${hashFor(d.base)}`}
                      onClick={(e) => { e.preventDefault(); onWord(d.base); }}>{d.base}</a>
                  : d.base}
                {d.label && <span className="de-infl-label">{d.label}</span>}
              </span>
            ))}
          </div>
        </section>
      )}

      {entry.derivedForms.length > 0 && (
        <section className="entry-section">
          {/* 标题不叫「派生词」—— 词汇关系里 `derived` 那一组就叫「派生词」，
              两个块同名会让读者以为重复。C13 的术语是「构词」。 */}
          <h3>构词</h3>
          <div className="de-form-grid">
            {entry.derivedForms.slice(0, derivPaged.limit).map((fm, i) => (
              <span className="de-form-cell" key={i}>
                <a className="rel-link" href={`#${hashFor(fm.form)}`}
                  onClick={(e) => { e.preventDefault(); onWord(fm.form); }}>{fm.form}</a>
                {fm.label && <span className="de-form-label">{fm.label}</span>}
              </span>
            ))}
            {derivPaged.rest > 0 && (
              <button className="rel-more" type="button" onClick={derivPaged.more}>
                再显示 {Math.min(24, derivPaged.rest)} 个（剩 {derivPaged.rest}）
              </button>
            )}
            {!expandAll() && derivPaged.limit > 24 && (
              <button className="rel-more" type="button" onClick={derivPaged.less}>收起</button>
            )}
          </div>
        </section>
      )}

      {/* 2026-12-11（P1）：多词表达统一从 `collocation` 表读，不再从关系边/例句现剥离。
          并列三组：固定表达（expression+idiom）/ 谚语（proverb+saying）/ 搭配（collocation）。
          用户定：习语/谚语比搭配重要 ⇒ 这两组排在搭配之前。
          LLM 行 hidden=1、服务层已经过滤 ⇒ 这里只会有 B/C 行。 */}
      <DePhraseSection items={entry.collocations} onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {entry.examples.some((x) => x.senseId === null && !isCollocDe(x)) && (
        <section className="entry-section examples-section">
          {/* 有义项时叫「其他例句」；无义项页叫「例句」。 */}
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          <CollapsibleExamples
            items={entry.examples.filter((x) => x.senseId === null && !isCollocDe(x))}
            limit={2}
            render={(x, i) => (
              <div className="sense-example" key={i} style={EXAMPLE_LINE_STYLE}>
                <div className="ex-de" lang="de"><WikiText text={x.text} /><DeExTags tags={x.tags} /></div>
                {x.zh && <div className="ex-zh"><WikiText text={x.zh} /></div>}
                {deRefText(x.ref) && (
                  <div className="ex-ref"><span className="ex-ref-from">——</span> {deRefText(x.ref)}</div>
                )}
              </div>
            )} />
        </section>
      )}

      {deWordRelations.length > 0 && (
        <section className="entry-section de-entry-relations">
          <h3>词汇关系</h3>
          <DeRelationGroups groups={deWordRelations} onWord={onWord} allowAll />
        </section>
      )}
    </article>
  );
}

// ============================================================================
// 日语词条视图。2026-09-16（阶段 8）。
//
// 🔴 这一门要展示的东西与前六门差别最大，四处**别处没有**：
//   ① **假名读音**是一等公民（同形异读靠它分：`辛い` からい/つらい）
//   ② **声调**：存的是「重音核位置」，型（平板/头高/中高/尾高）由它 + 拍数算出来
//      —— 库里**不存型**，存一个可推导的列就是留一个会和核位置打架的冗余列
//   ③ **字种等级**（常用/教育/人名用/表外）—— 单字条目才有
//   ④ **振假名**：例句里 `ruby` 是 [[汉字, 读音], …]，用 <ruby> 标签渲染
//
// ⚠️ **「异体」和「同音词」必须分开印。** 见 `JaEntry` 类型上的注释。
// ============================================================================

/** 把例句正文按 `ruby` 渲染成带振假名的 <ruby>。
 *
 * 🔴 `ruby` 给的是「哪个汉字读什么」，**不保证按出现顺序、也不保证只出现一次**
 *    （`日本語` 那条 14 组里 `語` 出现三次）。⇒ 逐字扫，用过的读音按顺序消费，
 *    对不上就原样印 —— **宁可少一个振假名，也不许把读音贴到别的字上。**
 */
function JaRuby({ text: rawText, ruby }: { text: string; ruby: Array<[string, string]> }) {
  // 2026-12-17（跨语言规则检查）：例句正文的 `[[…]]` / `^(…)` 维基标记在进逐字扫描前
  //   先转成纯文本（`wikiPlainText` 保留内容、去掉语法外壳）；否则 `^()` 会原样上页面。
  const text = wikiPlainText(rawText);
  if (!ruby.length) return <>{text}</>;
  const queue = new Map<string, string[]>();
  for (const [k, r] of ruby) {
    const a = queue.get(k);
    if (a) a.push(r); else queue.set(k, [r]);
  }
  const out: React.ReactNode[] = [];
  let buf = '';
  [...text].forEach((ch, i) => {
    const q = queue.get(ch);
    if (q && q.length) {
      if (buf) { out.push(buf); buf = ''; }
      out.push(<ruby key={i}>{ch}<rt>{q.shift()}</rt></ruby>);
    } else {
      buf += ch;
    }
  });
  if (buf) out.push(buf);
  return <>{out}</>;
}

/** 义项标签片（`sense_tag`，阶段 1d）。五个桶走五种颜色，与 it/de 同一套
 * `.sense-chip` 画法。
 *
 * 🔴 **与词头徽标互补，不重复** —— 判据是量出来的，不是照 it 那门抄的：
 *    · `suru`「する动词」：379 条里 **295 条（77.8%）**词头已经印了サ変活用类，
 *      那两处说的是同一件事 ⇒ 词头说了就不再印。
 *    · `transitive`/`intransitive`：703 条里 389 条词头有 `vclass`，但 **`vclass`
 *      说的是「怎么活用」（五段/一段），不说「带不带宾语」** —— 两件事 ⇒ 一律印。
 *      ⚠️ 这一条与 it 那门相反（意语词头直接标 t/i），照抄会把日语最有用的
 *         及物性标签整批吞掉。
 * 🔴 `topic` 要先过 `mostSpecificTopics()`：kaikki 的 topic 是一条链
 *    （`将棋` 挂着 board-games/games/hobbies/lifestyle 四层），只印最具体的那个。
 *    查不到中文名的**不印**（印 `phytopathology` 比不印更坏）——实测静默吞掉 0 条。
 */
function JaSenseChips({ s, vclass }: { s: JaSense; vclass: string | null }) {
  const chips: Array<{ cls: string; text: string }> = [];
  const headSaysSuru = !!vclass && vclass.startsWith('sa-');
  for (const t of mostSpecificTopics(s.topics)) {
    const zh = TOPIC_LABELS[t];
    if (zh) chips.push({ cls: 'top', text: zh });
  }
  for (const g of s.grammar) {
    if (headSaysSuru && g === 'suru') continue;
    chips.push({ cls: 'gram', text: JA_GRAMMAR_LABELS[g] || g });
  }
  for (const r of s.regions) chips.push({ cls: 'reg', text: JA_REGION_LABELS[r] || r });
  for (const r of s.registers) {
    chips.push({ cls: 'lex', text: JA_REGISTER_LABELS[r] || REGISTER_LABELS[r] || r });
  }
  for (const u of s.usage) chips.push({ cls: 'use', text: JA_USAGE_LABELS[u] || u });
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

/** 汉字的音訓読み区（阶段 4c）。只有汉字条目有。
 *
 * 🔴 **分区按 `kind` 做，不按 `subkind` 摊平。** 读者第一眼要的是「音读还是训读」
 *    这个二分；呉音/漢音/唐音是第二眼的事，做成每条后面的小标注。摊成七八个
 *    并列的筐，等于把主次颠倒过来。
 * 🔴 **送假名用 `-` 后半段、印成浅色**：`あお-い` 里只有 `あお` 是这个字的读音。
 *    一律同色印出来读者分不出哪段属于这个字 —— 而那正是这一层要回答的问题。
 * ⚠️ 朗读按钮读的是 `kanaStem`（字音）不是整串：`い-きる` 读 `い`。
 *    读整串等于把送假名也念成字音的一部分。
 */
function JaKanjiReadings({ items, speak, canSpeak }: {
  items: JaKanjiReading[]; speak: (w: string) => void; canSpeak: boolean;
}) {
  if (items.length === 0) return null;
  const groups = JA_KANJI_READING_ORDER
    .map((k) => [k, items.filter((r) => r.kind === k)] as const)
    .filter(([, rows]) => rows.length > 0);
  // 🔴 值域之外的 kind 不许静默消失 —— 数据层将来多一档，这里要看得见它漏了。
  //    （`[[it-display-layer-stage8]]`：兜底越体面缺陷越难发现。）
  const extra = items.filter((r) => !JA_KANJI_READING_ORDER.includes(r.kind));
  if (extra.length > 0) groups.push(['?', extra] as const);
  return (
    <section className="ja-kanji-readings">
      <h3 title="这个汉字怎么念 —— 与上面的词条读音是两件事">汉字读音</h3>
      {groups.map(([kind, rows]) => (
        <div className="ja-kr-group" key={kind}>
          <span className="ja-kr-kind">{JA_KANJI_READING_KIND[kind] ?? kind}</span>
          <div className="ja-kr-items">
            {rows.map((r, i) => (
              <button className="ja-kr" key={`${r.kana}-${i}`} type="button"
                title={canSpeak ? '播放语音' : '暂无音源'} disabled={!canSpeak}
                aria-label={`播放合成发音 ${r.kanaStem}`}
                onClick={() => speak(r.kanaStem)}>
                <span className="ja-kr-stem">{r.kanaStem}</span>
                {r.okurigana && <span className="ja-kr-okuri">{r.okurigana}</span>}
                {r.subkind && (
                  <span className="ja-kr-sub">
                    {JA_KANJI_READING_SUBKIND[r.subkind] ?? r.subkind}
                  </span>
                )}
                {r.isJoyo && <span className="ja-kr-joyo" title="常用汉字表内的读音">常</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/** 一行读音：朗读 · 假名 · 罗马字 · 声调 · IPA。
 *
 * 🔴 **读的是这一行的假名，不是词头。** 多读音的词（`猫`＝ねこ/ねこま）上，
 *    拿词头去合成永远只能得到一个读音；拿假名去合成，两行按出各自的音。
 * ⚠️ 归不了位的声调行 `kana` 是 null（见 `japanese.ts` 里的归属规则）——
 *    那种行**不给按钮**，因为不知道该读什么。宁可少一个按钮，也不读错。
 */
/**
 * 同一串假名＋罗马字被源头排成两行时只留一行，保留信息多的那条。
 *
 * 🔴 2026-11-24：`上下` 顶部排出 **14 行读音**，其中 `かみしも kamishimo`
 *    出现两次 —— 一行有 `[ka̠mʲiɕimo̞]`，一行没有。两行来自两条 entry，
 *    服务层按 `(假名, IPA, 声调)` 去重，IPA 一空一有就都留下了。
 *    全库实测 5,081 组这样的重复（4,819 个词，5,763 行）。
 *
 * ⚠️ **只在「安全的组」里合并**：同一串假名如果有两个以上**不同的非空 IPA**，
 *    那是读音本身的差异（或两版转写不同），不合并、原样两行都印
 *    （`[[dont-recast-deliverables-as-junk]]`：不替源头抹平差异）。
 *    这类 1,176 组原样保留。
 */
function dedupeJaReadings(readings: JaReading[]): JaReading[] {
  const keyOf = (r: JaReading) =>
    `${r.kana}\u0000${r.romaji ?? ''}\u0000${r.kanaHist ?? ''}`;
  const groups = new Map<string, JaReading[]>();
  for (const r of readings) {
    // 没有假名的行是「只能挂在词上」的声调/IPA 行，服务层已经归过位，不参与合并。
    if (!r.kana) continue;
    const key = keyOf(r);
    const g = groups.get(key);
    if (g) g.push(r); else groups.set(key, [r]);
  }
  const out: JaReading[] = [];
  const done = new Set<string>();
  for (const r of readings) {
    if (!r.kana) { out.push(r); continue; }
    const key = keyOf(r);
    const g = groups.get(key)!;
    if (g.length > 1 && new Set(g.map((x) => x.ipa).filter(Boolean)).size > 1) {
      out.push(r);                       // 不安全组（真有两种读音）：一行不少
      continue;
    }
    if (done.has(key)) continue;         // 安全组：只印合并后的那一条
    done.add(key);
    // 保留第一条的位置，缺的字段用同组后续行补齐
    let merged = g[0];
    for (const x of g.slice(1)) {
      merged = {
        ...merged,
        ipa: merged.ipa ?? x.ipa,
        notation: merged.notation ?? x.notation,
        pitchMark: merged.pitchMark ?? x.pitchMark,
        pitchPos: merged.pitchPos ?? x.pitchPos,
      };
    }
    out.push(merged);
  }
  return out;
}

function JaReadingRow({ r, speak, canSpeak, fallbackKana }: {
  r: JaReading; speak: (w: string) => void; canSpeak: boolean;
  /** 整页没有带假名的读音行时，特殊假名词条的词形本身就是可读文本（2026-12-21）。 */
  fallbackKana?: string | null;
}) {
  const type = jaPitchType(r.pitchPos, r.mora ?? 0);
  const spoken = r.kana ?? fallbackKana ?? null;
  return (
    <div className="ja-reading">
      {/* 🔴 这个按钮**永远是浏览器合成音**（真人录音在下面单独一行，带「真人发音」标签）。
          2026-12-03（用户定）：悬停提示统一「播放语音」，不再写合成音档次；
          这个按钮具体读哪个字音，写在 `aria-label` 里（闸据此验证读的是字音）。 */}
      {spoken && (
        <button className="ja-speak" type="button"
          title={canSpeak ? '播放语音' : '暂无音源'} disabled={!canSpeak}
          aria-label={`播放合成发音 ${spoken}`} onClick={() => speak(spoken)}>
          <SpeakerIcon />
        </button>
      )}
      {/* 四个部分都用 `data-tip` 做即时悬浮提示（CSS 伪元素，不用原生 title —— 太慢）。 */}
      {r.kana && <span className="ja-kana ja-tip" data-tip="假名读音">{r.kana}</span>}
      {r.romaji && (
        <span className="ja-romaji ja-tip" data-tip="罗马音">{r.romaji}</span>
      )}
      {r.kanaHist && (
        <span className="ja-kana-hist" title="历史假名遣">（旧 {r.kanaHist}）</span>
      )}
      {r.pitchMark && (
        <span className="ja-pitch ja-tip"
          data-tip={`${type || '重音标记'}（重音核位置 ${r.pitchPos ?? '未定'}）`}>
          {r.pitchMark}
          {/* ⚠️ 推不准时 `pitchPos` 是 null ⇒ **只印标记不印型**。
              印一个猜出来的型比不印更坏：读者没法分辨哪个是源头说的。
              2026-12-23（用户定）：声调型旁边也印重音核编号（0=平板、1=头高、2=中高…）。 */}
          {type && (
            <>
              <em className="ja-pitch-type">{type}</em>
              {r.pitchPos !== null && (
                <em className="ja-pitch-num">{r.pitchPos}</em>
              )}
            </>
          )}
        </span>
      )}
      {/* 🔴 定界符由 `notation` 决定，不许写死：日语 99.98% 是窄式，
             给窄式套音位斜杠 `/…/` 是记法错误（另外四门视图早就这么判了）。 */}
      {r.ipa && (
        <span className="ipa ja-tip"
          data-tip="国际音标">
          {r.notation === 'narrow' ? `[${r.ipa}]` : `/${r.ipa}/`}
        </span>
      )}
    </div>
  );
}

function JaPointerList({ title, items, hint, onWord }: {
  title: string; items: JaPointer[]; hint?: string; onWord: (w: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="ja-pointers">
      <span className="ja-pointer-title" title={hint}>{title}</span>
      {items.map((p) => (
        <span key={p.target} className="ja-pointer">
          {p.clickable
            ? <a className="rel-link" href={`#${hashFor(p.target)}`}
                        onClick={(e) => { e.preventDefault(); onWord(p.target); }}>{p.target}</a>
            : <span className="rel-plain">{p.target}</span>}
        </span>
      ))}
    </div>
  );
}

/**
 * 把活用表压紧。2026-09-17。
 *
 * 🔴 `食べる` 的活用表有 **70 行**，平铺出来比整页释义还长 —— 用户说"乱糟糟"时
 *    页面上最长的一坨就是它。但**一条都不能删**（活用表是日语词典的核心资产），
 *    所以压的是**重复**，不是内容：
 *
 *    ① 同形同标签的完全重复行去掉（`食べます 敬体` 源头给了两遍）
 *    ② 同一个标签下的**汉字形与假名形并成一行**：`食べ／たべ 未然形`
 *       —— 文语活用每个形都给两种写法，占掉整张表的一半行数
 *
 * ⚠️ 判据是「**相邻**且标签相同」，不是「标签相同」：源头按活用表的行序给，
 *    相邻即同一格；跨行合并会把 `可能过去 食べられた` 和 `使役过去 食べさせた` 这种
 *    不同格的形并到一起。
 * 🔴 **不按语法把口语/文语分区** —— 那需要判断每个标签属于哪一档，而 `tags`
 *    里没有这个信息（`["stem","irrealis"]` 文语口语都用）。编一个分法出来
 *    等于在页面上做一个数据层没有的断言（`[[dont-gate-facts-on-my-uncertainty]]`）。
 *    已记账。
 */
export function packJaInflections(xs: Array<{ base: string; label: string | null; clickable: boolean }>) {
  const out: Array<{ forms: Array<{ word: string; clickable: boolean }>; label: string | null }> = [];
  const seen = new Set<string>();
  for (const x of xs) {
    const key = `${x.base}\u0000${x.label ?? ''}`;
    if (seen.has(key)) continue;       // ① 完全重复
    seen.add(key);
    const last = out[out.length - 1];
    if (last && last.label === x.label) last.forms.push({ word: x.base, clickable: x.clickable });
    else out.push({ forms: [{ word: x.base, clickable: x.clickable }], label: x.label });
  }
  return out;
}


/** 日语活用形按六个展示组重排（组内保持源头顺序）。2026-12-18。 */
export function groupJaInflections(rows: Array<{
  forms: Array<{ word: string; clickable: boolean }>; label: string | null;
}>) {
  const by = new Map<string, typeof rows>();
  for (const r of rows) {
    const g = jaInflGroup(r.label);
    const a = by.get(g);
    if (a) a.push(r); else by.set(g, [r]);
  }
  return JA_INFL_GROUP_ORDER
    .map((g) => ({ group: g as string, rows: by.get(g) ?? [] }))
    .filter((g) => g.rows.length > 0);
}
/**
 * 把一组义项按**伞形标题**再分一层。2026-09-17。
 *
 * 🔴 kaikki 的 glosses 是层级数组，第 0 层是伞形、最后一层才是这条义项说的话。
 *    建库时只收了第 0 层（见 `ja/fixes/fix_hierarchical_gloss.py`），于是
 *    `長谷川` 的 40 条不同河流全变成 40 行「长谷川」。数据修好之后页面要把它们
 *    收回一个小标题下 —— 否则 40 行具体释义平铺，读者照样看不出它们是兄弟。
 *
 * ⚠️ 判据是「**相邻**且伞形相同」，不是「伞形相同」：义项顺序是源头的编排，
 *    跨行合并会把中间隔着别的义项的两条拉到一起，改变阅读顺序。
 * ⚠️ 没有伞形的义项各自成组（`umbrella: null`）—— 绝大多数义项属于这一类。
 */
export function groupJaByUmbrella(senses: JaSense[]) {
  const out: Array<{ umbrella: string | null; senses: JaSense[] }> = [];
  for (const s of senses) {
    const last = out[out.length - 1];
    if (last && last.umbrella && last.umbrella === s.umbrella) last.senses.push(s);
    else out.push({ umbrella: s.umbrella, senses: [s] });
  }
  return out;
}

/**
 * 把义项级关系与词条级关系**按分区**汇到一起。2026-09-17。
 *
 * 🔴 改这件事的起因：`猫` 页上「派生词」那一坨出现了**三次** —— 三条义项各带一份，
 *    内容九成重复。前六门的版面语言里关系是**页尾一个区**（it 的「相关词」、
 *    de 的「语义关系」＋「构词」），日语这门是唯一把它印在每条义项里面的。
 *
 * ⇒ 构词类（`derived`）一律上浮到词条级的「构词」区；语义类留在义项里
 *   （源头把它挂在义项下是有信息的：`痛い` 第 2 义的近义词是 `痛々しい`，
 *   第 3 义是 `素晴らしい`，合并就丢了这个区分），同时在页尾汇总一份。
 * ⚠️ 汇总时**按目标去重**：同一个词在多条义项下重复出现只算一次。
 */
export function collectJaRelations(
  entryLevel: Array<{ kind: string; targets: Array<{ word: string; clickable: boolean }> }>,
  senseLevel: Array<{ kind: string; targets: Array<{ word: string; clickable: boolean }> }>,
  section: 'word-formation' | 'semantic',
) {
  const by = new Map<string, Map<string, { word: string; clickable: boolean }>>();
  for (const g of [...senseLevel, ...entryLevel]) {
    if (JA_RELATION_SECTION[g.kind] !== section) continue;
    let m = by.get(g.kind);
    if (!m) { m = new Map(); by.set(g.kind, m); }
    for (const t of g.targets) if (!m.has(t.word)) m.set(t.word, t);
  }
  return [...by.entries()].map(([kind, m]) => ({ kind, targets: [...m.values()] }));
}

/** 关系组渲染（义项级与词条级共用）。2026-12-15 对齐 en/es/it/fr/pt/de：
 *  固定顺序、关系名带「词」、两列 grid、词条级长列表给「全部 N」。 */
function JaRelationGroups({ groups, onWord, allowAll = false }: {
  groups: Array<{ kind: string; targets: Array<{ word: string; clickable: boolean }> }>;
  onWord: (w: string) => void;
  allowAll?: boolean;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="rel-groups">
      {[...groups].sort((a, b) => jaRelationRank(a.kind) - jaRelationRank(b.kind)).map((g) => (
        <div className="rel-group ja-rel-row" key={g.kind}>
          <span className="rel-kind">
            {JA_RELATION_LABELS[g.kind] ?? relTagLabel(g.kind)}
          </span>
          <span className="ja-rel-targets">
            <RelationTargets targets={g.targets} onWord={onWord} allowAll={allowAll} />
          </span>
        </div>
      ))}
    </div>
  );
}

export function JapaneseEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: JaEntry; speakLocale: string; onWord: (w: string) => void;
  speak: (word: string, locale: string) => void;
  onPhrase?: (text: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  const [openJaGroups, setOpenJaGroups] = useState<Record<number, boolean>>({});
  const [openMoreReadings, setOpenMoreReadings] = useState(false);
  // 2026-12-15（ja 美化，照 de/es/it/fr/pt）：仅显示释义，只作用于释义板块。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-ja-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('ja-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-ja-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => { document.body.classList.remove('ja-minimal'); document.body.classList.remove('lang-minimal'); };
  }, [applyMinimal, minimal]);
  // 按「词性 + 词源号」断组 —— 与前六门同一条规矩：
  // 词性相同**且**词源相同才合并，否则同形异源会被并进一组。
  const groups: Array<{ key: string; pos: string | null; kana: string | null;
    etymKey: string | null; senses: JaSense[] }> = [];
  for (const s of sensesByEtymFirstSeen(entry.senses)) {
    const key = `${s.pos ?? ''}|${s.etymKey ?? ''}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.senses.push(s);
    else groups.push({ key, pos: s.pos, kana: s.kana, etymKey: s.etymKey ?? null, senses: [s] });
  }
  // 🔴 **一个词形有多个读音时，每组要标出它是哪个读音。**
  //    `猫` 有三组（汉字 ／ 名词 ねこ ／ 名词 ねこま），三组的中英文释义几乎一样
  //    —— 不标读音，页面上就是「名词 猫 a cat」印三遍，读者只能当成重复。
  //    `馬` 更狠：うま/むま/んま/ば 四个读音，四组都写着「马 horse」。
  // ⚠️ **只在真有 ≥2 个不同读音时才标** —— 单读音词（`痛い`）标上去是噪音，
  //    而且会让读者以为这里在做什么区分。判据是事实（有几个读音），不是"保险起见都标"。
  const groupKana = new Set(groups.map((g) => g.kana).filter(Boolean));
  const showKana = groupKana.size >= 2;
  // 词源分组与统计（2026-12-15 ja 美化，照 de/es/it/fr/pt）：多词源按词源
  // 包成 `.etym-group`，标题 `.etym-label` + 分支符（公共类 `.etym-group-labeled`）。
  const etymOrder = new Map<string, number>();
  for (const g of groups) {
    if (g.etymKey && !etymOrder.has(g.etymKey)) etymOrder.set(g.etymKey, etymOrder.size + 1);
  }
  const jaSenseCountByEtym = new Map<string, number>();
  for (const g of groups) {
    if (g.etymKey) jaSenseCountByEtym.set(g.etymKey, (jaSenseCountByEtym.get(g.etymKey) ?? 0) + g.senses.length);
  }
  const jaOrphanEtymKeys = filterOrphanEtymKeys(
    Object.keys(entry.etymologyTexts ?? {})
      .filter((k) => !jaSenseCountByEtym.has(k)
        && !!etymologyDisplay(entry.etymologyTexts?.[k])).sort(), etymOrder);
  for (const k of jaOrphanEtymKeys) jaSenseCountByEtym.set(k, 0);
  const jaEtymOrderAll = new Map(etymOrder);
  for (const k of jaOrphanEtymKeys) jaEtymOrderAll.set(k, jaEtymOrderAll.size + 1);
  const jaUnlabeled = entry.senses.filter((s) => !s.etymKey).length;
  const jaNoEtym = entry.senses.length > 0
    && new Set(entry.senses.map((s) => s.etymKey ?? null)).size <= 1
    && !Object.values(entry.etymologyTexts ?? {}).some((t) => !!etymologyDisplay(t));
  const jaHasUnlabeled = jaUnlabeled > 0 && jaUnlabeled < entry.senses.length;
  const jaEtymologySummary = (() => {
    const n = entry.senses.length;
    const parts = [...jaSenseCountByEtym.entries()]
      .sort((a, b) => (jaEtymOrderAll.get(a[0]) ?? 99) - (jaEtymOrderAll.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    const tail = (jaUnlabeled > 0 && jaSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {jaUnlabeled}</> : null;
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(jaEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  const jaEtymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof groups)[number]; gi: number }[];
  }[] = [];
  groups.forEach((grp, gi) => {
    const last = jaEtymRuns[jaEtymRuns.length - 1];
    if (!last || last.key !== grp.etymKey) jaEtymRuns.push({ start: gi, key: grp.etymKey, groups: [] });
    jaEtymRuns[jaEtymRuns.length - 1].groups.push({ grp, gi });
  });
  const jaOrphanStarts = jaOrphanEtymKeys.map((_, i) => groups.length + i);
  const jaEtymRunsAll = [
    ...jaEtymRuns.filter((r) => r.key !== null),
    ...jaOrphanEtymKeys.map((k, i) => ({ start: groups.length + i, key: k, groups: [] })),
    ...jaEtymRuns.filter((r) => r.key === null),
  ];
  const jaEtymGroupsProp = groups.map((g) => ({ etym: g.etymKey }));
  const jaOrphanEtymSummary = jaOrphanEtymKeys.length > 0;
  const uniqReadings = dedupeJaReadings(entry.readings);
  const hasKanaReading = uniqReadings.some((r) => !!r.kana);
  const shownReadings = openMoreReadings || expandAll() ? uniqReadings : uniqReadings.slice(0, 3);
  const showStubPos = entry.senses.length > 0 && entry.isLemma && !!entry.pos
    && !entry.senses.some((s) => s.pos);
  const bySense = new Map<number, JaExample[]>();
  const entryLevel: JaExample[] = [];
  // 2026-12-15（P2-ja，照其余六门 B42）：标了 `collocation` 的例句已入 `phrase` 表、
  // 由「短语与习语」区渲染，不再在例句区重复一遍。`proverb` 标签的例句仍留在例句区
  // （与 fr/pt 同一条：B42 只把 collocation 拆出例句）。
  const isCollocJa = (x: JaExample) => (x.tags ?? '').split('|').includes('collocation');
  for (const x of entry.examples) {
    if (isCollocJa(x)) continue;
    if (x.senseId === null) entryLevel.push(x);
    else {
      const a = bySense.get(x.senseId);
      if (a) a.push(x); else bySense.set(x.senseId, [x]);
    }
  }

  const playable: PlayableAudio[] = entry.audio.map((a) => ({
    file: a.file, url: a.url, speaker: a.speaker, region: null, regionSrc: null,
  }));

  // 关系分两区汇总（义项级的构词类上浮、按目标去重），活用表压紧。
  const senseRels = entry.senses.flatMap((x) => x.relations);
  // 🔴 **同一页里同一个 (类别, 目标) 只印一次。** `contract-check-layout.tsx` 的
  //    「没有一个目标被印两遍」是另外六门早已满足的契约，日语接进去当场红三个词：
  //    `猫` 的「相关词 猫も杓子も…」印两遍、`桜` 的「近义词 桜木」两遍、`山` 三条。
  //    根子是那几条义项本身是跨版重复的（`猫` 有三条 "a cat"，见 JA_PLAN 欠账），
  //    但**在数据修好之前，页面上不该把同一件事说两遍**。
  // ⚠️ 只在**渲染**时去重，留在第一次出现的那条义项下 —— 不动数据，
  //    因为「哪条义项有这个近义词」是源头给的事实（`痛い` 各义项的近义词确实不同）。
  const shownRel = new Set<string>();
  const dedupeRels = (gs: typeof senseRels) => gs
    .map((g) => ({
      kind: g.kind,
      targets: g.targets.filter((t) => {
        const k = `${g.kind}\u0000${t.word}`;
        if (shownRel.has(k)) return false;
        shownRel.add(k);
        return true;
      }),
    }))
    .filter((g) => g.targets.length > 0);
  // 🔴 **语义区只收词条级，不把义项级的再汇一遍。** 第一版汇了，结果 `猫` 的
  //    「相关词」在页面上出现两次（义项里一次、页尾一次，内容一字不差）——
  //    我为了"不遗漏"而汇总，做出来的是重复。义项级的语义关系已经印在它该在的地方了。
  //    构词类相反：它**必须**汇（义项里已经不印了，见下面的 filter）。
  // 2026-12-18（用户定）：同音词（see_also）归进「词汇关系」区，作为「同音词」一组。
  // 读路径把 see_also 与 alt_of 分开存（`entry.seeAlso`，不进 `entry.relations`），
  // 所以这里单独注进语义组；只列词头、**不带中文小释义**（用户：同音词没必要留），
  // 长列表走关系区同一套折叠。
  const semantic = collectJaRelations(entry.relations, [], 'semantic');
  if (entry.seeAlso.length > 0) {
    semantic.push({
      kind: 'see_also',
      targets: entry.seeAlso.map((p) => ({ word: p.target, clickable: p.clickable })),
    });
  }
  const wordFormation = collectJaRelations(entry.relations, senseRels, 'word-formation');
  const inflRows = packJaInflections(entry.inflections);
  // 2026-12-25（用户定，照 ko）：日语活用表也用 <details> 折叠，≤24 个形式默认展开、>24 收起。
  const nJaForms = inflRows.reduce((a, r) => a + r.forms.length, 0);
  const jumpToSense = useSenseJump(groups, setOpenJaGroups);

  const renderSense = (s: JaSense, no?: number) => (
              <li key={s.id} className="sense-item" id={`sense-${s.id}`} value={no}>
                {/* 三语：中文 → 英文 → 日语原文。`[[gloss-three-languages]]`
                    🔴 2026-09-17 两处对齐另外六门（用户：「前面是否和其他语言一样加一个 en 标识」）：
                    ① **英文行补上 `EN` 标识**。原来日语原文那行挂着 `JA` 徽标、英文行却是个
                       裸的 `.sense-en` —— 同一个角色两种画法，而 it/de 的两行都走
                       `.sense-src` + `.sense-src-lang`。不标的代价不只是不统一：
                       中文和英文都是一句话时，读者看不出第二行是原文还是补充说明。
                    ② **顺序改成 EN 在 JA 之前**，与 it/de 一致（它们是 中文 → EN → 本语言）。
                       ⚠️ 这个顺序只对 **19,352 条（6.5%）两者都有的义项**可见，其余看不出差别。
                    ⚠️ **没有中文时英文仍旧顶上来当主释义**（1,830 条 / 0.6%）——
                       那一行要 16px 主色，不能缩成带徽标的补充行，否则这批义项整个"没有释义"。
                    2026-12-15（ja 美化）：徽标移到中文/主释义同一行（与其余六门一致）；
                       EN/JA 原文走 ClampText（默认 3 行 + 「全文」）。 */}
                {(s.zh || s.en) ? (
                  <div className="sense-zh">{s.zh || s.en}<JaSenseChips s={s} vclass={entry.vclass} /></div>
                ) : <JaSenseChips s={s} vclass={entry.vclass} />}
                {s.en && s.zh && (
                  <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
                    <span className="sense-src-lang">EN</span><WikiText text={s.en} />
                  </ClampText>
                )}
                {s.ja && (
                  <ClampText className="sense-src" lang="ja" toggleClass="clamp-toggle-src">
                    <span className="sense-src-lang">JA</span><WikiText text={s.ja} />
                  </ClampText>
                )}
                {/* 🔴 义项里**只留语义关系**。构词类（派生词）上浮到页尾的「构词」区 ——
                    `猫` 的三条义项原来各带一份几乎相同的派生词表，一页印三遍。
                    语义关系不上浮，因为"哪条义项的近义词"本身是信息：
                    `痛い` 第 2 义近义 `痛々しい`、第 3 义近义 `素晴らしい`。 */}
                {(() => {
                  const rels = dedupeRels(s.relations.filter(
                    (r) => JA_RELATION_SECTION[r.kind] === 'semantic'));
                  return rels.length > 0 ? (
                    <div className="sense-rels">
                      <JaRelationGroups groups={rels} onWord={onWord} />
                    </div>
                  ) : null;
                })()}
                {bySense.has(s.id) && renderExamples(bySense.get(s.id)!)}
              </li>
  );

  // 2026-11-23：原来**全量渲染**（`ある` 一页 105 条）；改为首屏 `limit` 条、每次 +10。
  const renderExamples = (xs: JaExample[], limit = 2) => (
    <ul className="example-list">
      <CollapsibleExamples inList items={xs} limit={limit} render={(x, i) => {
        const ref = jaRefText(x.ref);
        return (
        // 🔴 2026-09-17：原来是个**没有 class 的裸 `<li>`**，于是例句块没有左竖线、
        //    没有缩进、没有上下留白 —— 释义和例句的五行齐刷刷贴在一起，
        //    读者分不出哪行是释义、哪行是例句（用户原话：「这四行应该怎样展示合理呢」）。
        //    `.example-item` 是共用角色表里「单条例句」那一份声明（`.sense-example`
        //    的别名），it/de/pt 的例句一直挂着它，只有日语漏了。
        // ⚠️ `css-audit` 抓不到这一类：它查的是「用了的 class 有没有规则」，
        //    **一个 class 都不写反而在它的视野外** —— 与「空标签」同族的盲区。
        //    ⇒ 契约闸补了一条盯它。
        // 2026-12-15（ja 美化，照 de）：例句类名统一到共用 `.ex-ja / .ex-zh / .ex-ref`；
        //    出处改「—— ref」并只在展示层清洗维基标记；带振假名的例句用 `has-ruby`
        //    留足行高（普通体仍走共用 1.5）。
        <li className="example-item" key={i} style={EXAMPLE_LINE_STYLE}>
          {/* B31：源头例句标签（搭配…）。键没映射就不印 —— 不拿英文键兜底（契约闸全值域查漏） */}
          <div className={`ex-ja${x.ruby && x.ruby.length ? ' has-ruby' : ''}`} lang="ja"><JaRuby text={x.text} ruby={x.ruby} />{x.tags ? x.tags.split('|').filter((t) => JA_EXAMPLE_TAG_LABELS[t]).map((t) => (
            <span key={t} className="ex-chip">{JA_EXAMPLE_TAG_LABELS[t]}</span>)) : null}</div>
          {x.roman && <div className="example-roman">{x.roman}</div>}
          {/* 🔴 中文优先、英文兜底 —— 但**两个都印不出来时不印空行**。
              中文版白送了 8,586 条译文，英文版 20,632 条。 */}
          {(x.zh || x.en) && <div className="ex-zh"><WikiText text={x.zh ?? x.en ?? ''} /></div>}
          {ref && <div className="ex-ref"><span className="ex-ref-from">——</span> {ref}</div>}
        </li>
        );
      }} />
    </ul>
  );

  // 🔴 **义项区先渲染成变量再放进 return。** `dedupeRels` 是有状态的：
  //    它把印过的 (类别,目标) 记进 `shownRel`，后面两个词条级分区靠它跳过重复。
  //    留在 JSX 里就等于依赖「表达式按源码顺序求值」这条**看不见的约束** ——
  //    成立归成立，但挪一行就静默出错。提成语句之后，顺序是语句顺序，明明白白。
  const senseSections = (groups.length > 0 || jaOrphanEtymSummary) ? (
        <section className={`entry-section entry-senses ja-senses${jaEtymRunsAll.length > 1 ? ' multi-etym ja-multi-etym' : ''}`}>
          <h3>释义<span className="section-count">（{jaEtymologySummary}）</span>
            {groups.length > 0 && (
              <>
                <button className="examples-toggle" type="button"
                        aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
                  {minimal ? '全部信息' : '仅显示释义'}
                </button>
                <ExamplesToggle disabled={minimal} />
              </>
            )}
          </h3>
          {jaEtymRunsAll.map((run, runIdx) => (
            <div className={etymGroupClass(entry, jaEtymRunsAll, runIdx, jaSenseCountByEtym.size > 0, jaNoEtym)} key={run.start}>
              {run.groups.length === 0 ? (
                <>
                  <EtymBlock groups={[{ etym: run.key }]} i={0} order={jaEtymOrderAll}
                      texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                      countByEtym={jaSenseCountByEtym}
                      forceHead={!(etymOrder.size === 0 && jaOrphanEtymKeys.length === 1)} />
                  <div className="etym-orphan-note">暂无对应义项</div>
                </>
              ) : (
                <>
                  {jaNoEtym
                    ? runIdx === 0 && <NoEtymologyBranch />
                    : <EtymBlock groups={jaEtymGroupsProp} i={run.start} order={jaEtymOrderAll}
                        texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                        countByEtym={jaSenseCountByEtym} forceHead={jaHasUnlabeled} />}
                  {run.key === null && jaSenseCountByEtym.size > 0 && (() => {
                    const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
                    return (
                      <>
                        <div className="etym-label etym-unlabeled">
                          词源 <span className="etym-hash">？</span>
                          <span className="etym-count"> · {n} 条</span>
                        </div>
                        <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                      </>
                    );
                  })()}
                  {run.groups.map(({ grp: g, gi }) => (
                    <div key={gi} className="pos-group">
                      {(g.pos || (showKana && g.kana)) && (
                        <div className="pos-group-label">
                          {g.pos && posLabel(g.pos, 'ja')}
                          {showKana && g.kana && (
                            <span className="pos-group-kana" title="这一组义项属于这个读音">{g.kana}</span>
                          )}
                        </div>
                      )}
                      <ol className="sense-list">
                        {(() => {
                          const limit = expandAll() || openJaGroups[gi] ? g.senses.length : SENSE_PREVIEW;
                          const shown = g.senses.slice(0, limit);
                          /* 2026-12-17（用户报 `上下` 序号错乱）：伞形标题不是一条义项、不占序号；
                             伞形子项与外层普通义项共用一套连续编号。外层隐藏 marker 的伞形 `<li>`
                             仍占原生 `<ol>` 一项，所以普通义项显式 `value={n}`、伞形子 `<ol start={n}>`，
                             不再依赖外层自动计数（否则伞形子项从 1 重数、后面的普通义项又从 2/3/4 重号）。 */
                          let nextNo = 1;
                          return groupJaByUmbrella(shown).map((grp, ui) => {
                            if (grp.umbrella) {
                              const start = nextNo;
                              nextNo += grp.senses.length;
                              return (
                                /* 伞形组：小标题 ＋ 底下的兄弟义项。`長谷川` 的 40 条河流走这条分支。
                                   2026-12-17（用户定）：标题写成「伞形标题【概括义】」，
                                   下面用浅虚线树形连接（非末条 ├、末条 └）。 */
                                <li key={`u${ui}`} className="sense-item ja-umbrella-group" value={start}>
                                  <div className="ja-umbrella">
                                    <span className="ja-umbrella-text">{grp.umbrella}</span>
                                    <span className="ja-umbrella-tag">【概括义】</span>
                                  </div>
                                  <ol className="sense-list ja-umbrella-children" start={start}>
                                    {grp.senses.map((s) => renderSense(s))}
                                  </ol>
                                </li>
                              );
                            }
                            return grp.senses.map((s) => renderSense(s, nextNo++));
                          });
                        })()}
                        {g.senses.length > SENSE_PREVIEW && (
                          <li className="sense-more-row">
                            {!expandAll() && !openJaGroups[gi] && (
                              <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                            )}
                            <button className="rel-more sense-more-btn" type="button"
                                    onClick={() => setOpenJaGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                              {!expandAll() && openJaGroups[gi] ? '收起' : `…展开剩余 ${g.senses.length - SENSE_PREVIEW} 条义项`}
                            </button>
                          </li>
                        )}
                      </ol>
                    </div>
                  ))}
                </>
              )}
            </div>
          ))}
        </section>
  ) : null;
  const semanticShown = dedupeRels(semantic);
  // 活用形页的转写。源头（英文版活用表）把它和词形写在同一个单元格里，
  // 阶段 2 拆开存进 `inflection.romaji` ⇒ 这里是它唯一的展示落点。
  const formRomaji = entry.bases.map((b) => b.romaji).find(Boolean) ?? null;
  const formationShown = dedupeRels(wordFormation);
  return (
    <article className="entry-detail ja-entry">
      <header className="entry-header">
        {/* 🔴 2026-09-17：朗读按钮**从词头旁边挪走**。
            另外六门没有一门把它贴在词头右边 —— 它们一律挂在**读音**上
            （`.phonetic-row` 里那个 `/ipa/ 🔈` 药丸）。词头是"这个词长什么样"，
            发音是"它怎么念"，是两件事。
            ⭐ 日语挪过去还多拿一样东西：**一个词形可能有多个读音**
            （`猫`＝ねこ/ねこま、`桜`＝さくら/おう），挂在词头上时只能读词形、
            TTS 永远给第一个读音；挂到读音行上就能**逐行读那一行的假名**。
            2026-12-15（ja 美化）：照标准 §2，header 只留词形，徽标统一移到
            `.entry-meta-row.entry-badges`（与其余六门同一套 11.5px 描边样式）。 */}
        <h2 className="entry-word">{entry.word}</h2>
      </header>

      {entry.readings.length > 0 ? (
        <section className="ja-readings">
          {/* 2026-12-16（用户定 1）：**删掉「读音」标题** —— 与其余九门一致，词头下
              直接排读音行；普通词只有几条读音，这两字没有额外信息量。
              2026-12-21（用户定）：当同一页有「汉字读音」区时（单字条目），给词条
              读音加标题，与下面的「汉字读音」成对，避免两组读音混淆。 */}
          {entry.kanjiReadings.length > 0 && (
            <h3 title="这个单词怎么念 —— 与下面的汉字读音是两件事">词条读音</h3>
          )}
          {/* 2026-12-15（ja 美化，照标准 §2）：主音在前，之后默认 2 条（共 3 条），
              其余「更多 (N)」可展开 —— `上下` 有 13 条读音，不折叠会把页面撑爆；
              折叠是可展开的，不是死胡同。 */}
          {shownReadings.map((r, i) => (
            <JaReadingRow key={i} r={r} speak={(w) => speak(w, speakLocale)} canSpeak={canSpeak}
              fallbackKana={hasKanaReading ? null : entry.word} />
          ))}
          {uniqReadings.length > 3 && !expandAll() && (
            <button className="phonetic-more-btn" type="button"
                    onClick={() => setOpenMoreReadings((v) => !v)}>
              {openMoreReadings ? '收起' : `更多 (${uniqReadings.length - 3})`}
            </button>
          )}
        </section>
      ) : (
        /* 🔴 没有任何读音行时**仍要有一个朗读入口** —— 18.5% 的词元没有假名，
           把按钮整个挂到读音行上就等于这些页面再也读不出声。
           2026-12-18（用户定）：日语读音区统一成「独立朗读按钮 + 内容行」，
           不再套其他语言的 `.phonetic-btn` 胶囊（那会把词头印进胶囊里，
           `厚賞する` 与正上方词头一模一样）。无假名时只保留独立 `.ja-speak`
           按钮；活用形页有 `inflection.romaji` 才在行内显示罗马音。 */
        <section className="ja-readings">
          <div className="ja-reading">
            <button className="ja-speak" type="button"
              title={canSpeak ? '播放语音' : '暂无音源'}
              disabled={!canSpeak}
              aria-label={`播放合成发音 ${entry.word}`}
              onClick={() => speak(entry.word, speakLocale)}>
              <SpeakerIcon />
            </button>
            {formRomaji && <span className="ja-romaji">{formRomaji}</span>}
          </div>
        </section>
      )}

      {playable.length > 0 && (
        <HumanAudioRow audios={playable} word={entry.word}
          fallback={() => speak(entry.word, speakLocale)} regionLabel={(x) => x} />
      )}

      {/* 2026-12-15（ja 美化，照标准 §2）：徽标统一到词头徽标行 ——
          汉字等级、活用类、无释义词条的 stub 词性；有义项的词性由词性分组标题承担，
          不再和分组标题重复印一遍。 */}
      {(entry.kanjiGrade || entry.vclass || showStubPos) && (
        <div className="entry-meta-row entry-badges">
          {entry.kanjiGrade && (
            <span className="badge grade">
              {JA_KANJI_GRADE_LABELS[entry.kanjiGrade] ?? entry.kanjiGrade}
            </span>
          )}
          {entry.vclass && (
            <span className="badge vclass">{jaVclassLabel(entry.vclass)}</span>
          )}
          {showStubPos && <span className="badge pos">{posLabel(entry.pos, 'ja')}</span>}
        </div>
      )}

      {/* 🔴 位置在读音区**之后**：读音行回答「这个**词**怎么念」，
          字音区回答「这个**字**怎么念」。放到词头旁边会和词性/字种等级挤成一排，
          而它有 4–27 条，不是一个徽标的量。 */}
      <JaKanjiReadings items={entry.kanjiReadings}
        speak={(w) => speak(w, speakLocale)} canSpeak={canSpeak} />

      {/* 🔴 指针块措辞跟着判据走。同音词（see_also）2026-12-18 起归页尾「词汇关系」区，
          词头下只留「异体」（与其余语言的「异体：」同一个词，不写「异体写法」）。 */}
      <JaPointerList title="异体" items={entry.altOf} onWord={onWord}
        hint="同一个词的不同写法" />

      {/* 🔴 2026-09-17：加 `<h3>释义</h3>` 这道分区标题。
          日语这门原来是七门里**唯一**没有它的 —— 词性分组直接顶着读音行铺下来，
          读者分不出"这是释义区"还是"上面那些行的延续"。
          前六门的版面语言是：释义 / 例句 / 语义关系 / 构词 / 变位形式，
          每一区一个 `<h3>`。日语照这个骨架对齐。 */}
      {senseSections}

      {/* 2026-12-15（ja 美化，照 DISPLAY_STANDARD §4）：词形/活用统一进共用
          `WordFormsSection`，排在释义之后；原形进「所属词条/参见」槽，
          活用表进「变化形式/词形变化」槽（保留汉字形／假名形并排与原有分组）。 */}
      <WordFormsSection
        base={entry.bases.length > 0 ? (
          <div className="ja-bases">
            {entry.bases.map((b) => (
              <span key={b.word} className="ja-base">
                {b.clickable
                  ? <a className="rel-link" href={`#${hashFor(b.word)}`}
                          onClick={(e) => { e.preventDefault(); onWord(b.word); }}>{b.word}</a>
                  : <span className="rel-plain">{b.word}</span>}
                {b.labels.map((l) => (
                  <span key={l} className="ja-base-label">{l}</span>
                ))}
              </span>
            ))}
          </div>
        ) : undefined}
        baseLabel={entry.bases.some((b) => b.labels.length > 0) ? '所属词条' : '参见'}
        forms={inflRows.length > 0 ? (
          <div className="ja-inflections">
            <details open={nJaForms <= 24}>
              <summary className="ja-infl-summary">
                <span className="ja-infl-title">活用</span>
                <span className="ja-infl-count">共 {nJaForms} 个形式</span>
              </summary>
              <div className="ja-infl-table-wrap">
                <table className="ja-infl-table">
                  <thead>
                    <tr>
                      <th scope="col">类别</th>
                      <th scope="col">活用形</th>
                      <th scope="col">词形</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupJaInflections(inflRows).map((g) =>
                      g.rows.map((row, i) => (
                        <tr key={`${g.group}-${i}`}>
                          {i === 0 && (
                            <th scope="rowgroup" rowSpan={g.rows.length} className="ja-infl-cat">
                              {g.group}
                            </th>
                          )}
                          <td className="ja-infl-label">{jaInflLabelDisplay(row.label)}</td>
                          <td className="ja-infl-forms">
                            {row.forms.map((fm, fi) => (
                              <span className="infl-form" key={fm.word}>
                                {fi > 0 && <span className="infl-sep">／</span>}
                                {fm.clickable
                                  ? <a className="rel-link" href={`#${hashFor(fm.word)}`}
                                    onClick={(e) => { e.preventDefault(); onWord(fm.word); }}>{fm.word}</a>
                                  : <span className="rel-plain">{fm.word}</span>}
                              </span>
                            ))}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        ) : undefined}
        formsLabel={entry.senses.length > 0 ? '变化形式' : '词形变化'}
      />

      {/* 2026-12-15（P2-ja）：多词表达独立板块，位置照 DISPLAY_STANDARD §1：
          词形 → 搭配 → 其他例句 → 词汇关系。数据直接查 `phrase` 表（hidden=0）。 */}
      <PhraseSection items={entry.collocations ?? []} lang="ja"
        onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {entryLevel.length > 0 && (
        <section className="entry-section examples-section">
          {/* 2026-11-26（用户定）：有义项时叫「其他例句」—— 上面的义项里已经有例句，
              这一块只是没挂到义项的。无义项的变形页/补收词头没有「其他」可言，仍叫「例句」。 */}
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          {renderExamples(entryLevel, 2)}
        </section>
      )}

      {/* 语义关系与构词**分两区**，照 de 那轮外审两家一致的结论（`DE_PLAN` 收尾单 C13）。
          日语上差距更大：`桜` 有 160 个派生词、8 个近义词、1 个上位词 ——
          混在一区里，读者要的那 9 条直接被 160 条淹掉。 */}
      {/* ⚠️ 词条级两区也过同一个去重器：义项里已经印过的目标不再重复印。 */}
      {semanticShown.length > 0 && (
        <section className="entry-section ja-entry-relations">
          <h3>词汇关系</h3>
          <JaRelationGroups groups={semanticShown} onWord={onWord} allowAll />
        </section>
      )}

      {formationShown.length > 0 && (
        <section className="entry-section ja-formation">
          <h3>构词</h3>
          <JaRelationGroups groups={formationShown} onWord={onWord} allowAll />
        </section>
      )}
    </article>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 韩语展示层。2026-09-25（阶段 9b）。
//
// ⚠️ 下面这组类型是 `packages/dict-core/src/korean.ts` 的**手抄副本** ——
//    与 `JaSense` 那条注释同一笔债。加字段时两处都要改；
//    **手抄的类型没有闸，靠 tsc 兜住**。
//
// ═══ 🔴 韩语与前七门不一样、照抄会出错的五处 ═══
// ① **关系有两个字段**：`target` 是源头原文（`경마(競馬)`、`^팔도`），照原样显示；
//    `targetNorm` 才是链接落点。拿 `target` 当链接实测 **34.6% 点下去是空白页**。
// ② **`hanja_spelling` / `alt_hanja` 印文本不印链接** —— 目标是 `換面相訟` 这种
//    多字汉字串，我们没有这种词头。那不是缺陷，**汉字表记是注不是词**。
//    判据只有一份，在 `KO_ANNOTATION_KINDS`（`[[dict-labels-package]]`）。
// ③ **音标要按 `notation` 加定界符**：韩语 98.6% 是**窄式**（带音变的实际音值），
//    一律印 `/…/` 是错的；`bare` ＝源头没说记法，**不许替源头猜**，裸印。
// ④ **发音形谚文是 ko 独有的一层**（`읽다` 实际读作 `익따`）——
//    比 IPA 对中文读者直观得多，不能因为「七门都没有」就不印。
// ⑤ **活用表不截断**。`걷다` 有 169 个形、5,932 个词元有 100 个以上（近一半）——
//    这是 `DISPLAY_EXTREMES` §2.4 说的「不是长尾，是常态」。
//    ⇒ 用 `<details>` 收起来并**写明共多少个**，不 `slice`：
//      用户 2026-09-10 定过「不要擅自折叠信息」，§四.1 的原话是
//      **「折叠可以，死胡同不行」**；`<details>` 能展开，`slice` 是死胡同。
// ════════════════════════════════════════════════════════════════════════════
type KoRelation = {
  kind: string;
  /** 源头原文，**显示用**（含汉字括号注）。不要拿它当链接。 */
  target: string;
  /** 链接落点（解析后的词头），查不到是 null ⇒ 印成纯文本。 */
  targetNorm: string | null;
  /** K20：边指向的那个词条（认不准是 null）及其词头。有它 ⇒ 链接落到那个词、高亮那个词条。 */
  targetEntryId: number | null;
  targetEntryWord: string | null;
  zh: string | null;
  /**
   * 源头给的标签数组（JSON 字符串）。`koRelationTagLabels()` 只取认得出的那些，
   * 认不出的丢掉（别把英文原码漏到页面上）。南北变体就靠这一格说清。
   */
  tags: string | null;
};
type KoRelationGroup = { kind: string; items: KoRelation[] };
type KoSense = {
  // 🔴 `etymKey`（`<版>:<etym_no>`）是共用组件 `<EtymologyNote>` 的键。
  //    K26 之前这一行不存在 ⇒ 38,796 条词源正文到不了读者面前。
  id: number; etymNo: string | null; etymKey: string | null; pos: string | null;
  /** 所属词条的汉字表记（entry 级，不是词级）。 */
  hanja: string | null;
  /** K20：义项属于哪个词条（关系链接带锚跳过来时按它高亮）。 */
  entryId: number | null;
  zh: string | null; en: string | null; ko: string | null;
  zhFromModel: boolean;
  /** 义项标签（sense_tag，2026-12-25 照 ja）。 */
  topics?: string[]; registers?: string[]; regions?: string[];
  grammar?: string[]; usage?: string[];
  relations: KoRelationGroup[];
};
type KoExample = {
  senseId: number | null; text: string;
  zh: string | null; en: string | null; ref: string | null; roman: string | null;
  tags: string | null;           // B31：源头例句标签（搭配／谚语／敬语…），`|` 分隔
};
type KoEntryRow = {
  id: number;
  hanja: string | null; pos: string | null; etymNo: string | null;
  roman: string | null; conjClass: string | null; conjClassSrc: string | null;
};
type KoPhrase = {
  text: string; zh: string | null; src: string | null; srcText?: string | null;
  kind?: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  senseId?: number | null;
};
type KoEntry = {
  lang: 'ko'; id: number; word: string; isLemma: boolean; roman: string | null;
  entries: KoEntryRow[];
  pronunciations: Array<{
    ipa: string; notation: 'narrow' | 'phonemic' | 'bare';
    hangeul: string | null; region: string | null; src: string; endorsed: boolean;
  }>;
  senses: KoSense[];
  /** 词源正文，键＝`<版>:<etym_no>`；`editions` 区分「源头没写」与「我们没抽」。 */
  etymologyTexts?: Record<string, string>;
  etymologyEditions?: string[];
  relations: KoRelationGroup[];
  examples: KoExample[];
  inflections: Array<{ label: string; forms: string[]; generated: boolean }>;
  baseOf: Array<{ base: string; labels: string[]; ok: boolean }>;
  hanjaReadings: Array<{ hanja: string; eumhun: string | null; glossEn: string | null }>;
  characterReadings: Array<{ reading: string; eumhun: string | null; glossEn: string | null }>;
  collocations?: KoPhrase[];
  etymology: Array<{ edition: string; etymNo: string | null; entryId: number | null; text: string; lang: string }>;
  audio: Array<{ file: string; url: string | null; kind: string;
    region: string | null; speaker: string | null }>;
};

/**
 * 一排关系目标。🔴 **可点与不可点的判据有两条，缺一条都会造出空白页或假链接：**
 *   ① `KO_ANNOTATION_KINDS`：汉字表记那一族是**注**，从来不是链接；
 *   ② `targetNorm == null`：解析不到词头（源头引用了我们没收的词）⇒ 纯文本。
 * ⚠️ 显示的始终是 `target` 原文 —— `부인(婦人)` 与 `부인(否認)` 是两个词，
 *    把括号里的汉字抹掉读者就分不清源头指的是哪一个（K20）。
 */
function KoRelationRow({ group, onWord, hideKind, allowAll = false }: {
  group: KoRelationGroup; onWord: (w: string) => void; hideKind?: boolean;
  /** 2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §7.4）：只有词条级关系给「全部 N」。 */
  allowAll?: boolean;
}) {
  const annotation = KO_ANNOTATION_KINDS.has(group.kind);
  // 2026-11-17：长关系组默认 20 个，其余可展开。2026-11-23：每次 +100。
  const { limit, rest, more, less, all } = usePaged(group.items.length, REL_PREVIEW, REL_STEP);
  const shown = group.items.slice(0, limit);
  return (
    <div className={hideKind ? 'rel-row' : 'rel-row ko-rel-row'}>
      {!hideKind && (
        <span className="rel-kind">
          {KO_RELATION_LABELS[group.kind] ?? relTagLabel(group.kind)}
        </span>
      )}
      <span className="ko-rel-targets">
        {shown.map((t, i) => (
          <span key={`${t.target}-${i}`} className="rel-item">
            {!annotation && (t.targetEntryWord ?? t.targetNorm) ? (
              <a className="rel-link" href={`#${hashFor((t.targetEntryWord ?? t.targetNorm)!)}`}
                title={t.zh ?? undefined}
                onClick={(e) => {
                  e.preventDefault();
                  pendingKoEntry = t.targetEntryId;
                  onWord((t.targetEntryWord ?? t.targetNorm)!);
                }}>{t.target}</a>
            ) : (
              <span className="rel-plain" title={t.zh ?? undefined}>{t.target}</span>
            )}
            {koRelationTagLabels(t.tags).map((lb) => (
              <span key={lb} className="badge rel-tag">{lb}</span>
            ))}
          </span>
        ))}
        {rest > 0 && (
          <button className="rel-more rel-more-sym" type="button" onClick={more}
                  title={`展开（还有 ${rest} 个）`}>⋯</button>
        )}
        {allowAll && rest > REL_STEP * 2 && (
          <button className="rel-more rel-all" type="button" onClick={all}
                  title={`一次显示剩余 ${rest} 个`}>全部 {rest}</button>
        )}
        {!expandAll() && limit > REL_PREVIEW && (
          <button className="rel-more rel-more-sym" type="button" onClick={less} title="收起">⌃</button>
        )}
      </span>
    </div>
  );
}

/** 一行读音（2026-12-23 用户定：照 ja 的读音行展现方式）。
 *  左侧独立圆形朗读按钮（`.ko-speak`，读的是**发音形谚文**而非词头 —— `읽다` 读 `익따`）；
 *  右侧内容行：发音形谚文（第一信息，对应 ja 的假名）+ 国际音标（`.ipa`，辅助）+ g2p 来源徽标。
 *  🔴 没有发音形谚文的读音**没有可读文本**（读词头会念错）⇒ 不画按钮、不留禁用按钮；
 *     行首补 30px（22px 按钮 + 8px 间距）保持各行左对齐（`.ko-reading-nospeak`）。
 *  ⚠️ 2026-12-24（用户定）：罗马音从「词头下单独一行 badges」挪到每条读音行的
 *     **谚文后面**（与 ja 的假名 → 罗马音的次序一致）；有几个读音就每行都印一个
 *     （RR 是词形象属性的转写，同词各读音相同 —— 看悬浮提示）。ko 没有假名/声调。
 *  ⚠️ 地区徽标（首尔标准音 / 朝鲜）与「多版一致」已于 2026-12-23 按用户判断撤掉（G183/G184）。 */
/** 词头里有没有谚文（含谚文音节/字母）。无读音行的 fallback 行要判断词头是不是谚文：
 *  汉字条目（`猫`）的「词头」不是谚文，不能套 `.ko-hangeul-phonetic` / 提示「词头谚文」。 */
const KO_HANGUL_RE = /\p{Script=Hangul}/u;

function KoReadingRow({ p, roman, speak, canSpeak }: {
  p: KoEntry['pronunciations'][number];
  /** 词形罗马音（RR，属于词条/词形，不逐读音变化；同词多条读音共用同一个值）。 */
  roman: string | null;
  speak: (w: string) => void;
  /** 本机有没有该语言的语音 —— 由 `KoreanEntryView` 用 `useVoiceLocales` 算好传进来。 */
  canSpeak: boolean;
}) {
  const spoken = p.hangeul ?? null;
  return (
    <div className={`phonetic-row ko-reading${spoken ? '' : ' ko-reading-nospeak'}`}>
      {spoken && (
        <button className="ko-speak" type="button"
          title={canSpeak ? '播放语音' : '暂无音源'} disabled={!canSpeak}
          aria-label={`播放合成发音 ${spoken}`} onClick={() => speak(spoken)}>
          <SpeakerIcon />
        </button>
      )}
      <span className="ko-reading-content">
        {spoken && (
          <span className="ko-hangeul-phonetic ko-tip"
                data-tip="发音形谚文">{spoken}</span>
        )}
        {roman && (
          <span className="ko-roman ko-tip"
                data-tip="罗马音">{roman}</span>
        )}
        <span className="ipa phonetic-value ko-tip" data-tip="国际音标">{koIpaWrap(p.ipa, p.notation)}</span>
        {/* 2026-12-25（用户定 A）：读音是否规则生成（`src='g2p'`）是内部来源口径，
            不常驻展示给读者（`KO_PRON_SRC_NOTE` / 数据字段保留，账本与闸仍可追溯）。 */}
      </span>
    </div>
  );
}

/** 词条分支上的汉字表记（2026-12-25 用户定：全部下沉到各词源/词性分支，
 *  不再以徽标形式挂在词头）。普通文本、衬线体、强调色；混写形照旧说明「汉字混写」。 */
function KoHanjaBranch({ hanja }: { hanja: string }) {
  const mixed = koHanjaIsMixed(hanja);
  return (
    <span className={`ko-hanja-branch ko-tip${mixed ? ' ko-hanja-mixed' : ''}`}
      data-tip="汉字表记"
      lang="ko">
      {hanja}{mixed && <small>（汉字混写）</small>}
    </span>
  );
}

/** 义项标签片（`sense_tag`，2026-12-25 照 ja `.sense-chip`，五桶五种颜色）。 */
function KoSenseChips({ s }: { s: KoSense }) {
  const chips: Array<{ cls: string; text: string }> = [];
  for (const t of mostSpecificTopics(s.topics ?? [])) {
    const zh = KO_TOPIC_LABELS[t] ?? TOPIC_LABELS[t];
    if (zh) chips.push({ cls: 'top', text: zh });
  }
  for (const g of s.grammar ?? []) {
    const zh = KO_GRAMMAR_LABELS[g];
    if (zh) chips.push({ cls: 'gram', text: zh });
  }
  for (const r of s.regions ?? []) {
    const zh = KO_REGION_LABELS[r];
    if (zh) chips.push({ cls: 'reg', text: zh });
  }
  for (const r of s.registers ?? []) {
    const zh = KO_REGISTER_LABELS[r] ?? REGISTER_LABELS[r];
    if (zh) chips.push({ cls: 'lex', text: zh });
  }
  for (const u of s.usage ?? []) {
    const zh = KO_USAGE_LABELS[u];
    if (zh) chips.push({ cls: 'use', text: zh });
  }
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

/** 若义项已有标签、且中文释义开头括号里的词就是某个标签名（`（历史）…`），
 *  展示时去掉这层括号，避免标签和正文重复；数据里的文本不动。 */
function koStripLeadTagParen(s: KoSense): KoSense {
  const labels = new Set<string>();
  for (const t of mostSpecificTopics(s.topics ?? [])) { const z = KO_TOPIC_LABELS[t] ?? TOPIC_LABELS[t]; if (z) labels.add(z); }
  for (const g of s.grammar ?? []) { const z = KO_GRAMMAR_LABELS[g]; if (z) labels.add(z); }
  for (const r of s.regions ?? []) { const z = KO_REGION_LABELS[r]; if (z) labels.add(z); }
  for (const r of s.registers ?? []) { const z = KO_REGISTER_LABELS[r] ?? REGISTER_LABELS[r]; if (z) labels.add(z); }
  for (const u of s.usage ?? []) { const z = KO_USAGE_LABELS[u]; if (z) labels.add(z); }
  const zh = s.zh ?? '';
  const m = zh.match(/^\s*[（(]([^)）]{1,20})[)）]\s*/);
  if (!m || !labels.has(m[1].trim())) return s;
  const cut = (text: string | null) => text
    ? text.replace(/^\s*[（(][^)）]{1,20}[)）]\s*/, '')
    : text;
  return { ...s, zh: cut(s.zh), en: cut(s.en), ko: cut(s.ko) };
}

// K20：关系链接点下去时要高亮的词条。模块级而不是进 hash —— hash 的格式十门共用，牵扯历史记录与回退。
//   只在本页渲染后被消费一次（找不到那个词条的义项也清掉，免得挂到之后别的页上）。
let pendingKoEntry: number | null = null;

/** ko 的出处清洗（2026-12-16，照 ja/de/fr/pt 统一规则）：剥维基标记只在展示层。 */
export function koRefText(raw: string | null): string | null {
  if (!raw) return null;
  const s = cleanRefText(raw);
  return s.length >= 2 ? s : null;
}

export function KoreanEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: KoEntry; speakLocale: string; onWord: (w: string) => void;
  speak: (word: string, locale: string) => void;
  onPhrase?: (text: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  const [hitEntry, setHitEntry] = useState<number | null>(null);
  useEffect(() => {
    const id = pendingKoEntry;
    pendingKoEntry = null;
    if (id == null || !entry.senses.some((s) => s.entryId === id)) { setHitEntry(null); return; }
    setHitEntry(id);
    const el = document.querySelector(`[data-ko-entry="${id}"]`);
    if (el) el.scrollIntoView({ block: 'center' });
  }, [entry]);
  // 2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §3.2）：先按词源首次出现聚拢，
  // 再按「词性 ＋ 词源键」断组 —— 同形异源不许并进一组，同一支词源也不许被切成两块。
  // 2026-12-25（用户定）：汉字表记是**词条级**（每个 etym/pos 分支一个），
  // 全部下沉到分支里，不再放词头。分组键把 hanja 也算进去 —— 同词同词性同词源下
  // 可能有两个不同汉字词条（공사: 公私/公使），必须分开展示各自的汉字。
  const groups: Array<{ key: string; pos: string | null; etymKey: string | null;
    hanja: string | null; senses: KoSense[] }> = [];
  for (const s of sensesByEtymFirstSeen(entry.senses)) {
    const key = `${s.pos ?? ''}|${s.etymKey ?? ''}|${s.hanja ?? ''}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.senses.push(s);
    else groups.push({ key, pos: s.pos, etymKey: s.etymKey ?? null,
      hanja: s.hanja ?? null, senses: [s] });
  }
  // 没有任何可见义项的词条（K10 空壳、或源头只有词条骨架）不生成 sense 分支，
  // 但它们身上的汉字表记仍要展示 —— 与有释义的分支同样按词条列表呈现，不去词头挤徽标。
  const visibleEntryIds = new Set(entry.senses
    .map((s) => s.entryId).filter((x): x is number => x != null));
  const branchHanja = new Set(groups.map((g) => g.hanja).filter((x): x is string => !!x));
  const noSenseHanjaEntries: KoEntryRow[] = [];
  const seenNoSenseHanja = new Set<string>();
  for (const e of entry.entries) {
    if (visibleEntryIds.has(e.id) || !e.hanja || branchHanja.has(e.hanja)
        || seenNoSenseHanja.has(e.hanja)) continue;
    seenNoSenseHanja.add(e.hanja);
    noSenseHanjaEntries.push(e);
  }
  const koEtymGroupsProp = groups.map((g) => ({ etym: g.etymKey }));
  const koEtymOrder = etymOrder(koEtymGroupsProp);
  const koSenseCountByEtym = new Map<string, number>();
  for (const g of groups) {
    if (g.etymKey) {
      koSenseCountByEtym.set(g.etymKey, (koSenseCountByEtym.get(g.etymKey) ?? 0) + g.senses.length);
    }
  }
  const koUnlabeled = entry.senses.filter((s) => !s.etymKey).length;
  const koHasUnlabeled = koUnlabeled > 0 && koUnlabeled < entry.senses.length;
  const koNoEtym = entry.senses.length > 0
    && new Set(entry.senses.map((s) => s.etymKey ?? null)).size <= 1
    && !entry.etymology.some((y) => !!etymologyDisplay(y.text));
  const koEtymologySummary = (() => {
    const n = entry.senses.length;
    const parts = [...koSenseCountByEtym.entries()]
      .sort((a, b) => (koEtymOrder.get(a[0]) ?? 99) - (koEtymOrder.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    const tail = (koUnlabeled > 0 && koSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {koUnlabeled}</> : null;
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(koEtymOrder.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  // 词源分组（runs）：同一支词源的相邻词性组合成一块，块头只印一次（G109 公共分支符）。
  const koEtymRuns: {
    start: number; key: string | null;
    groups: { grp: (typeof groups)[number]; gi: number }[];
  }[] = [];
  groups.forEach((grp, gi) => {
    const last = koEtymRuns[koEtymRuns.length - 1];
    if (!last || last.key !== grp.etymKey) koEtymRuns.push({ start: gi, key: grp.etymKey, groups: [] });
    koEtymRuns[koEtymRuns.length - 1].groups.push({ grp, gi });
  });
  const koEtymOrderAll = new Map(koEtymOrder);
  const koAllRunCount = koEtymRuns.length;

  // 2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §3.1）：仅显示释义开关只作用于释义板块。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-ko-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('ko-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-ko-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => {
      document.body.classList.remove('ko-minimal');
      document.body.classList.remove('lang-minimal');
    };
  }, [applyMinimal, minimal]);
  const [openKoGroups, setOpenKoGroups] = useState<Record<number, boolean>>({});
  const jumpToSense = useSenseJump(groups, setOpenKoGroups);
  const [openMorePron, setOpenMorePron] = useState(false);

  const bySense = new Map<number, KoExample[]>();
  const entryLevel: KoExample[] = [];
  // 2026-12-24（P2-ko，照 ja/其余六门 B42）：标了 `collocation` 的例句已入 `phrase` 表、
  // 由「多词表达」区渲染，不再在例句区重复一遍；`proverb` 标签的例句仍留在例句区。
  const isCollocKo = (x: KoExample) => (x.tags ?? '').split('|').includes('collocation');
  for (const x of entry.examples) {
    if (isCollocKo(x)) continue;
    if (x.senseId === null) entryLevel.push(x);
    else {
      const a = bySense.get(x.senseId);
      if (a) a.push(x); else bySense.set(x.senseId, [x]);
    }
  }

  // 🔴 同一页里同一个 (类别, 目标) 只印一次 —— `contract-check-layout` 的
  //    「没有一个目标被印两遍」是七门都满足的契约。ko 上尤其要：
  //    词级关系占 86%（`sense_id IS NULL`），与义项级的很容易重。
  // ⚠️ 只在**渲染**时去重，不动数据：「哪条义项有这个近义词」是源头给的事实。
  const shown = new Set<string>();
  const dedupe = (gs: KoRelationGroup[]) => gs
    .map((g) => ({
      kind: g.kind,
      items: g.items.filter((t) => {
        // 🔴 去重键用 **`targetNorm` 优先**，不是 `target`。
        //    `한국` 上第一版就撞到了：义项级印 `^북한`、词级印 `북한(北韓)`，
        //    两个字符串不同 ⇒ 去重器放行 ⇒ **同一个词在一页上印了两遍**。
        //    `targetNorm` 才是「这两条指的是不是同一个词」的答案。
        const k = `${g.kind} | ${t.targetNorm ?? t.target}`;
        if (shown.has(k)) return false;
        shown.add(k);
        return true;
      }),
    }))
    .filter((g) => g.items.length > 0);

  // 2026-11-23：原来**全量渲染**（`대다` 一页 125 条）；改为首屏 `limit` 条、每次 +10。
  // 2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §5）：正文/译文/出处走共用 `.ex-ko`
  //   `.ex-zh` `.ex-ref`，出处「—— ref」只在展示层清洗（与 en/de/ja 同一套）。
  const renderExamples = (xs: KoExample[], limit = 2) => (
    <ul className="example-list">
      <CollapsibleExamples inList items={xs} limit={limit} render={(x, i) => {
        const ref = koRefText(x.ref);
        return (
          <li className="example-item" key={i} style={EXAMPLE_LINE_STYLE}>
            <div className="ex-ko" lang="ko"><WikiText text={x.text} />{x.tags ? x.tags.split('|').filter((t) => KO_EXAMPLE_TAG_LABELS[t]).map((t) => (
              <span key={t} className="ex-chip">{KO_EXAMPLE_TAG_LABELS[t]}</span>)) : null}</div>
            {x.roman && <div className="example-roman">{x.roman}</div>}
            {(x.zh || x.en) && <div className="ex-zh"><WikiText text={x.zh ?? x.en ?? ''} /></div>}
            {ref && <div className="ex-ref"><span className="ex-ref-from">——</span> {ref}</div>}
          </li>
        );
      }} />
    </ul>
  );

  const renderSense = (rawSense: KoSense) => {
    const s = koStripLeadTagParen(rawSense);
    const rels = dedupe(s.relations).sort((a, b) => koRelationRank(a.kind) - koRelationRank(b.kind));
    return (
    <li key={s.id}
      className={s.entryId != null && s.entryId === hitEntry ? 'sense-item ko-entry-hit' : 'sense-item'}
      id={s.id != null ? `sense-${s.id}` : undefined}
      data-ko-entry={s.entryId ?? undefined}>
      {/* 三语：中文 → 英文 → 韩语原文（`[[gloss-three-languages]]`）。
          ⚠️ 没有中文时英文顶上来当主释义，不缩成带徽标的补充行 ——
          否则这批义项在页面上整个「没有释义」。
          2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §3.4）：原文定义走共用 ClampText（3 行 + 全文）。 */}
      {s.zh && <div className="sense-zh">{s.zh}<KoSenseChips s={s} /></div>}
      {s.en && (s.zh ? (
        <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
          <span className="sense-src-lang">EN</span><WikiText text={s.en} />
        </ClampText>
      ) : <div className="sense-zh"><WikiText text={s.en} /><KoSenseChips s={s} /></div>)}
      {s.ko && (
        <ClampText className="sense-src" lang="ko" toggleClass="clamp-toggle-src">
          <span className="sense-src-lang">KO</span><WikiText text={s.ko} />
        </ClampText>
      )}
      {rels.length > 0 && (
        <div className="sense-rels">
          {rels.map((r) => <KoRelationRow key={r.kind} group={r} onWord={onWord} />)}
        </div>
      )}
      {bySense.has(s.id) && renderExamples(bySense.get(s.id)!)}
    </li>
    );
  };

  // 🔴 义项区先渲染成变量再放进 return —— `dedupe` 是有状态的（见 ja 那段注释）：
  //    留在 JSX 里就等于依赖「表达式按源码顺序求值」这条看不见的约束。
  // 2026-12-24（用户定）：ko 的「其余词源」（词级/未挂词条的多版本词源）隐去不展示；
  // 数据仍在库里（`entry.etymology`），后续若要按其他语言统一再恢复。

  const senseSections = groups.length > 0 ? (
    <section className={`entry-section entry-senses ko-senses${koEtymRuns.length > 1 ? ' multi-etym ko-multi-etym' : ''}`}>
      <h3>释义<span className="section-count">（{koEtymologySummary}）</span>
        <button className="examples-toggle" type="button"
                aria-pressed={minimal} onClick={() => setMinimal((v) => !v)}>
          {minimal ? '全部信息' : '仅显示释义'}
        </button>
        <ExamplesToggle disabled={minimal} />
      </h3>
      {koEtymRuns.map((run, runIdx) => (
        <div className={etymGroupClass(entry, koEtymRuns, runIdx, koSenseCountByEtym.size > 0, koNoEtym)} key={run.start}>
          {/* 2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §3/§8）：改走共用 `EtymBlock` ——
              单词源印不带序号的「词源」标题，多词源印 `词源 ①` + `├/└` 分支符。 */}
          {koNoEtym
            ? runIdx === 0 && <NoEtymologyBranch />
            : <EtymBlock groups={koEtymGroupsProp} i={run.start} order={koEtymOrderAll}
                texts={entry.etymologyTexts} editions={entry.etymologyEditions}
                countByEtym={koSenseCountByEtym} forceHead={koHasUnlabeled} quietSingle={false} />}
          {run.key === null && koSenseCountByEtym.size > 0 && (() => {
            const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
            return (
              <>
                <div className="etym-label etym-unlabeled">
                  词源 <span className="etym-hash">？</span>
                  <span className="etym-count"> · {n} 条</span>
                </div>
                <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
              </>
            );
          })()}
          {run.groups.map(({ grp: g, gi }) => (
            <div key={gi} className="pos-group">
              {/* `posLabel` 对 ko 的 `unknown` 返回 `''` —— 有意不印（57% 的词条
                  源头没给词性）。所以这里判的是**标签非空或汉字表记非空**。
                  2026-12-25（用户定）：汉字表记随各自词条分支印在这里，不再挂在词头。 */}
              {(posLabel(g.pos, 'ko') || g.hanja) && (
                <div className="pos-group-label">
                  {posLabel(g.pos, 'ko')}
                  {g.hanja && <KoHanjaBranch hanja={g.hanja} />}
                </div>
              )}
              <ol className="sense-list">
                {(openKoGroups[gi] || expandAll() ? g.senses : g.senses.slice(0, SENSE_PREVIEW)).map(renderSense)}
                {g.senses.length > SENSE_PREVIEW && (
                  <li className="sense-more-row">
                    {!expandAll() && !openKoGroups[gi] && (
                      <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                    )}
                    <button className="rel-more sense-more-btn" type="button"
                            onClick={() => setOpenKoGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                      {!expandAll() && openKoGroups[gi] ? '收起' : `…展开剩余 ${g.senses.length - SENSE_PREVIEW} 条义项`}
                    </button>
                  </li>
                )}
              </ol>
            </div>
          ))}
        </div>
      ))}
    </section>
  ) : null;

  // 🔴🔴 **汉字表记要从「语义关系」里拿出来单开一区。** 2026-09-25，用户看 `사가` 说
  //    「有很多没有释义」那一轮。
  //    `사가` 页上唯一的内容是 12 条 `hanja_spelling`，而它们印在「语义关系」标题下面 ——
  //    读者看到的是「这个词的近义/反义之类是 史家 私家 …」，而真相是
  //    **那 12 个汉字就是这个词的全部已知含义**（사가 是 12 个同音词共用的拼写）。
  //    ⇒ 汉字表记是**注**不是关系（判据已有：`KO_ANNOTATION_KINDS`），单开一区、
  //      并且写明它是什么。实测 **195,016 个词元（72.9%）** 没有释义但有汉字表记 ——
  //      对中文读者，这一区才是他们真正读得懂的那一格。
  const annotationRels = dedupe(entry.relations.filter(
    (g) => KO_ANNOTATION_KINDS.has(g.kind)));
  // 2026-12-25（用户定）：无可见义项的词条（K10 空壳 / 源头只有骨架）与
  // `hanja_spelling`/`alt_hanja` 关系同属「汉字表记」注，合并到一个「汉字表记」区；
  // 所有汉字都用分支里的蓝色衬线样式。关系里已有的同一汉字不重复。
  const relationHanjaTargets = new Set(annotationRels.flatMap((g) => g.items.map((t) => t.target)));
  const noSenseHanjaShown = noSenseHanjaEntries.filter((e) => !relationHanjaTargets.has(e.hanja!));
  // 2026-12-28（用户定）：有可见义项的汉字表记除了挂在词性标题旁，也在独立
  //   「汉字表记」区再列一遍（按首次出现顺序、去重；已出现在 hanja_spelling
  //   关系里的不重复列）。
  const visibleHanjaShown = [...new Set(groups
    .map((g) => g.hanja)
    .filter((x): x is string => !!x))]
    .filter((h) => !relationHanjaTargets.has(h));
  // 2026-12-24（P2-ko，照 ja）：`proverb` 关系已进 `phrase` 表由多词表达区展示，
  // 不再在「词汇关系」区重复（数据保留；§7.1 谚语不是「词」）。
  const wordRels = dedupe(entry.relations.filter(
    (g) => !KO_ANNOTATION_KINDS.has(g.kind) && g.kind !== 'proverb'))
    .sort((a, b) => koRelationRank(a.kind) - koRelationRank(b.kind));

  // 🔴 `speaker` 要传下去 —— 见 `korean.ts` 的 audio 查询注释：
  //    1,606 行里 1,482 行没有 region，不给 speaker 就是一排「未标注」。
  const playable: PlayableAudio[] = entry.audio.map((a) => ({
    file: a.file, url: a.url, speaker: a.speaker, region: a.region, regionSrc: null,
  }));
  const nForms = entry.inflections.reduce((a, r) => a + r.forms.length, 0);
  const anyGenerated = entry.inflections.some((r) => r.generated);
  // 2026-12-23（ko 美化 C）：活用表按语体分组、按「式 → 时制」排序（见 `koInflParts`）。
  const koInflRows = entry.inflections
    .map((row) => ({ row, parts: koInflParts(row.label) }))
    .sort((a, b) => {
      const ka = koInflSortKey(a.row.label);
      const kb = koInflSortKey(b.row.label);
      if (ka[0] !== kb[0]) return ka[0] - kb[0];
      if (ka[1] !== kb[1]) return ka[1] - kb[1];
      if (ka[2] !== kb[2]) return ka[2] - kb[2];
      return ka[3] < kb[3] ? -1 : ka[3] > kb[3] ? 1 : 0;
    });
  // 2026-12-24（用户定，照 ja）：汉字条目的反挂读音把「音」和「训」分开展示。
  const charReadings = [...new Set(entry.characterReadings.map((r) => r.reading))];
  const charHuns = [...new Set(entry.characterReadings
    .map((r) => koEumhunHun(r.eumhun))
    .filter((x): x is string => !!x))];
  const koInflGroups: Array<{ style: string; rows: typeof koInflRows }> = [];
  for (const r of koInflRows) {
    const last = koInflGroups[koInflGroups.length - 1];
    if (last && last.style === r.parts.style) last.rows.push(r);
    else koInflGroups.push({ style: r.parts.style, rows: [r] });
  }
  // 词条级的活用类：取第一个有值的。汉字表记已下沉到各自词源/词性分支，不再在词头取第一个。
  const conj = entry.entries.find((e) => e.conjClass);
  // 2026-12-24（用户定，A）：`규칙`（规则活用）是默认状态，不印徽标；只显示不规则/脱落类。
  const shownConj = conj?.conjClass && conj.conjClass !== '규칙' ? conj : null;
  // 2026-12-25（用户定）：没有发音形谚文（没有朗读按钮）的读音行隐藏 —— 如 걷다 的
  // `geotda /ˈkɘːt̚t͈a̠/`（日文版音位式）。只显示能朗读的发音形读音；一条都没有时走无读音 fallback。
  const koProns = entry.pronunciations.filter((p) => !!(p.hangeul && p.hangeul.trim()));

  return (
    <article className="entry-detail ko-entry">
      <header className="entry-header">
        <h2 className="entry-word" lang="ko">{entry.word}</h2>
      </header>

      {koProns.length > 0 ? (
        <section className="ko-readings">
          {/* 2026-12-23（ko 美化 E，照 ja G155/G156）：有「汉字音」区时给词条读音加标题配对，
              免得读者把两组读音当成一回事（词怎么念 vs 这个字对应哪些汉字）。
              普通词仍不加标题。 */}
          {entry.hanjaReadings.length > 0 && (
            <h3 title="这个词怎么念 —— 与下面的汉字音是两件事">词条读音</h3>
          )}
          {(openMorePron || expandAll() ? koProns : koProns.slice(0, 3)).map((p, i) => (
            <KoReadingRow key={i} p={p} roman={entry.roman} canSpeak={canSpeak}
              speak={(w) => speak(w, speakLocale)} />
          ))}
          {koProns.length > 3 && !expandAll() && (
            <button className="phonetic-more-btn" type="button"
                    onClick={() => setOpenMorePron((v) => !v)}>
              {openMorePron ? '收起' : `更多 (${koProns.length - 3})`}
            </button>
          )}
        </section>
      ) : (
        /* 没有读音行时仍要有朗读入口，否则这些页面再也读不出声（照 ja 的处置）。 */
        <section className="ko-readings">
          {entry.hanjaReadings.length > 0 && (
            <h3 title="这个词怎么念 —— 与下面的汉字音是两件事">词条读音</h3>
          )}
          <div className="phonetic-row ko-reading">
            <button className="ko-speak" type="button"
              title={canSpeak ? '播放语音' : '暂无音源'}
              disabled={!canSpeak}
              aria-label={`播放合成发音 ${entry.word}`}
              onClick={() => speak(entry.word, speakLocale)}>
              <SpeakerIcon />
            </button>
            {(KO_HANGUL_RE.test(entry.word) || entry.roman) && (
              <span className="ko-reading-content">
                {KO_HANGUL_RE.test(entry.word) && (
                  <span className="ko-hangeul-phonetic ko-tip"
                        data-tip="词头谚文">{entry.word}</span>
                )}
                {entry.roman && (
                  <span className="ko-roman ko-tip"
                        data-tip="罗马音">{entry.roman}</span>
                )}
              </span>
            )}
          </div>
        </section>
      )}

      {playable.length > 0 && (
        <HumanAudioRow audios={playable} word={entry.word}
          fallback={() => speak(entry.word, speakLocale)} regionLabel={(x) => x} />
      )}

      {/* 2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §2 / ja G115）：词头只留 h2；
          汉字表记、活用类徽标统一进 `.entry-meta-row.entry-badges`（11.5px 描边样式）。
          2026-12-24（用户定）：罗马音不再单独占这一行，挪到上面每条读音行的谚文后面。 */}
      {shownConj?.conjClass && (
        <div className="entry-meta-row entry-badges">
          {/* 🔴 活用类印在**词头旁边**，不印在每一行变形上 —— 它是词元的属性。
              `conjClassSrc` 如实说明它是推定的：源头没有「活用类」这个字段，
              我们是按活用形反推 / 按构词后缀推的（K8）。 */}
          {/* 2026-12-25（用户定）：标签只写类别本身；悬停提示用与罗马音相同的
              `.ko-tip` 即时提示（`data-tip`），不是浏览器原生的 title 问号提示。 */}
          <span className="badge vclass ko-tip"
            data-tip={KO_CONJ_RULE_NOTES[shownConj.conjClass] ?? undefined}>
            {KO_CONJ_CLASS_LABELS[shownConj.conjClass] ?? shownConj.conjClass}
          </span>
        </div>
      )}

      {/* 谚文音节 → 它对应的汉字音训（`주` → 主/住/注…）。ko 独有的一层，
          377 个音节条目与汉字条目靠它。放在读音区之后：
          读音回答「这个**词**怎么念」，这里回答「这个**字**是哪些汉字」。 */}
      {entry.hanjaReadings.length > 0 && (
        /* 2026-12-25（用户定）：汉字音与汉字音训同属字头信息，不再套 `.entry-section`
           ⇒ 去掉顶部横线，归到词头部分；表格仍保留三列。 */
        <section className="ko-hanja-readings">
          <h3>汉字音</h3>
          {/* 2026-12-23（ko 美化 E）：13px 平铺列表在 `사`（180 条）上挤成一堵字墙
              （条目之间分不出边界、38% 只有汉字一个字的条目混在句子中间）；
              改成三列表格（汉字 / 音训 / 英文释义），并按条数折叠。
              2026-12-25（用户定）：**默认全部折叠，不管有几个字**。 */}
          <details>
            <summary className="ko-hanja-summary">
              <span className="ko-infl-count">共 {entry.hanjaReadings.length} 字</span>
            </summary>
            <div className="ko-hanja-table-wrap">
              <table className="ko-hanja-table">
                <thead>
                  <tr>
                    <th scope="col">汉字</th>
                    <th scope="col">音训</th>
                    <th scope="col">英文释义</th>
                  </tr>
                </thead>
                <tbody>
                  {entry.hanjaReadings.map((h, i) => (
                    <tr key={i}>
                      <td className="ko-hanja">{h.hanja}</td>
                      <td className="ko-eumhun">{h.eumhun || '—'}</td>
                      <td className="ko-hanja-gloss" lang={h.glossEn ? 'en' : undefined}>{h.glossEn || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}

      {/* 2026-12-24（用户定）：汉字字符条目反挂读音（`猫` → 묘 / 고양이 묘）。
          `hanja_reading` 表按「谚文音节 → 汉字」建；这里是**反向读**，只印查得到的
          （6,188/9,162），查不到不强行；多读音（687 个）如实逐行列出。
          2026-12-24 用户定：样式统一成 ja 的「汉字读音」（kind 标签 + 读音胶囊按钮），
          不做表格；谚文读音可点朗读（读的是该读音，不是词头）。 */}
      {entry.characterReadings.length > 0 && (
        <section className="ko-char-readings">
          <h3 title="这个汉字的音与训 —— 与上面的词条读音是两件事">汉字音训</h3>
          {/* 2026-12-24（用户定）：按韩语自己的定义展示，不照搬日语的音读/训读 ——
              韩国汉字字典把音训写作 `训 + 音`（`고양이 묘`）：
              训 = 字义（固有词 고양이），音 = 读音（묘）。
              `고양이 묘` 不再整串印成一个胶囊（那会把读音 묘 印两遍）；
              同一训对应多个音时去重（`不`：부/불 → 训都是 아닐）。 */}
          <div className="ko-kr-group">
            <span className="ko-kr-kind">音</span>
            <div className="ko-kr-items">
              {charReadings.map((reading, i) => (
                <button className="ko-kr" key={i} type="button"
                  title={canSpeak ? '播放语音' : '暂无音源'} disabled={!canSpeak}
                  aria-label={`播放合成发音 ${reading}`}
                  onClick={() => speak(reading, speakLocale)}>
                  <span className="ko-kr-stem" lang="ko">{reading}</span>
                </button>
              ))}
            </div>
          </div>
          {charHuns.length > 0 && (
            <div className="ko-kr-group">
              <span className="ko-kr-kind">训</span>
              <div className="ko-kr-items">
                {charHuns.map((hun, i) => (
                  <button className="ko-kr" key={i} type="button"
                    title={canSpeak ? '播放语音' : '暂无音源'} disabled={!canSpeak}
                    aria-label={`播放合成发音 ${hun}`}
                    onClick={() => speak(hun, speakLocale)}>
                    <span className="ko-kr-stem" lang="ko">{hun}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
      {senseSections}

      {/* 🔴 **没有释义时不印任何"说明文字"。** 2026-09-25 用户看了第一版说
          「这段根本没必要展示，直接展示汉字表记就行，你展示这个让用户很迷惑」——
          我原来在这儿印了一段「维基词典的五个版本都没有给出这个词的释义…」。
          三个毛病：①「释义」这个标题底下写着「没有释义」，自相矛盾；
          ②读者要的是词义，不是**我们的收录状况** —— 那是账本该记的，不是页面该说的；
          ③一整段话压在真正有用的汉字表记上面。
          ⭐ **诚实是结构性的，不是靠一段道歉换来的**：没有「释义」区
            本身就说明了没有释义，而汉字表记区自带一句话说清它是什么。
          ⚠️ 与 `[[dont-recast-deliverables-as-junk]]` 不冲突 —— 那条禁止的是
            **把缺口伪装成内容**（`|| g.kind` 把缺失的中文名印成英文原码），
            不是要求把缺口写成一段说明。 */}

      {/* 汉字表记独立成区（见上面 `annotationRels` 的注释）。
          2026-12-25（用户定）：无可见义项的词条 hanja 与 `hanja_spelling`/`alt_hanja`
          关系合并到这一区，统一标题「汉字表记」、统一蓝色衬线样式。
          ⚠️ 这一区**不做链接**：目标是 `換面相訟` 这种多字汉字串，我们没有这种词头。 */}
      {(visibleHanjaShown.length > 0 || noSenseHanjaShown.length > 0 || annotationRels.length > 0) && (
        <section className="entry-section ko-hanja-spellings">
          <h3>汉字表记</h3>
          {/* 2026-12-25（用户定 A）：说明句统一显示（单条/多条都有）。 */}
          <p className="section-note">同一个谚文拼写对应的汉字词，可能有多条。</p>
          {(visibleHanjaShown.length > 0 || noSenseHanjaShown.length > 0) && (
            <ul className="ko-hanja-entry-list">
              {visibleHanjaShown.map((h) => (
                <li key={`branch-${h}`} className="ko-hanja-entry">
                  <KoHanjaBranch hanja={h} />
                </li>
              ))}
              {noSenseHanjaShown.map((e) => (
                <li key={e.id} className="ko-hanja-entry">
                  <KoHanjaBranch hanja={e.hanja!} />
                </li>
              ))}
            </ul>
          )}
          {/* ⚠️ `hanja_spelling` 不再印类别名 —— 区标题已经是「汉字表记」，
              印两遍是噪声。`alt_hanja`（另一种汉字写法）意思不同，仍要印。 */}
          {annotationRels.map((r) => (
            <KoRelationRow key={r.kind} group={r} onWord={onWord}
              hideKind={r.kind === 'hanja_spelling'} />
          ))}
        </section>
      )}

      {/* 2026-12-16（ko 统一美化，照 DISPLAY_STANDARD §4 / ja G111）：原形与活用表
          合并进共用 `WordFormsSection`，移到「释义」之后。
          逆向槽 =「所属词条」（本页是活用形时指回原形）；正向槽 =「变化形式」。
          活用表仍用 `<details>` 收起长表（K 文件头⑤：折叠可以，死胡同不行），
          并保留「含规则生成 / 规则」的出处标记与「共 N 个形式」计数。 */}
      <WordFormsSection
        base={entry.baseOf.length > 0 ? (
          <div className="ja-bases">
            {entry.baseOf.map((b) => (
              <span key={b.base} className="ja-base">
                {b.ok
                  ? <a className="rel-link" href={`#${hashFor(b.base)}`}
                      onClick={(e) => { e.preventDefault(); onWord(b.base); }}>{b.base}</a>
                  : <span className="rel-plain">{b.base}</span>}
                {b.labels.map((l) => <span key={l} className="ja-base-label">{l}</span>)}
              </span>
            ))}
          </div>
        ) : undefined}
        baseLabel="所属词条"
        forms={entry.inflections.length > 0 ? (
          <div className="ko-inflections">
            <details open={nForms <= 24}>
              <summary className="ko-infl-summary">
                <span className="ko-infl-title">活用</span>
                <span className="ko-infl-count">共 {nForms} 个形式</span>
                {/* 🔴 **读者有权知道哪一格是源头给的、哪一格是我们算的。**
                    745,037 行是按规则生成的（K8/K18，实测残差 0.043%）。
                    把两者印成一样就是拿生成物冒充源头。 */}
                {anyGenerated && (
                  <span className="badge generated"
                    title="源头没有给出完整活用表，这些形式是按韩语活用规则生成的">
                    含规则生成
                  </span>
                )}
              </summary>
              <div className="ko-infl-table-wrap">
                <table className="ko-infl-table">
                  <thead>
                    <tr>
                      <th scope="col">类别</th>
                      <th scope="col">活用形</th>
                      <th scope="col">词形</th>
                    </tr>
                  </thead>
                  <tbody>
                    {koInflGroups.map((g) => g.rows.map(({ row, parts }, i) => (
                      <tr key={row.label}>
                        {i === 0 && (
                          <th scope="rowgroup" rowSpan={g.rows.length}
                              className="ko-infl-cat" title="语体 / 尊敬">{g.style}</th>
                        )}
                        <td className="ko-infl-label">{parts.display}</td>
                        <td className="ko-infl-forms">
                          {row.forms.map((fm, fi) => (
                            <span className="infl-form" key={fm}>
                              {fi > 0 && <span className="infl-sep">／</span>}
                              <a className="rel-link" href={`#${hashFor(fm)}`}
                                onClick={(e) => { e.preventDefault(); onWord(fm); }}>{fm}</a>
                            </span>
                          ))}
                          {row.generated && (
                            <span className="infl-generated" title="按规则生成">规则</span>
                          )}
                        </td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        ) : undefined}
        formsLabel={entry.senses.length > 0 ? '变化形式' : '词形变化'}
      />

      {/* 2026-12-24（P2-ko）：多词表达独立板块，位置照 DISPLAY_STANDARD §1：
          词形 → 多词表达 → 其他例句 → 词汇关系。数据直接查 `phrase` 表（hidden=0）。 */}
      <PhraseSection items={entry.collocations ?? []} lang="ko"
        onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {entryLevel.length > 0 && (
        <section className="entry-section examples-section">
          {/* 2026-11-26（用户定）：有义项时叫「其他例句」—— 上面的义项里已经有例句，
              这一块只是没挂到义项的。无义项的变形页/补收词头没有「其他」可言，仍叫「例句」。 */}
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          {renderExamples(entryLevel, 2)}
        </section>
      )}

      {wordRels.length > 0 && (
        <section className="entry-section ko-entry-relations">
          <h3>词汇关系</h3>
          <div className="rel-groups">
            {wordRels.map((r) => <KoRelationRow key={r.kind} group={r} onWord={onWord} allowAll />)}
          </div>
        </section>
      )}
    </article>
  );
}

// ============================================================================
// 越南语词条页。2026-10-03（阶段 9）。
//
// 🔴🔴 **这个视图是五条欠账的落点，不是"把字段摆上去"**：
//    W6  `codepoint-v1` 的表记（14,327 行，实测只有 70.8% 对）**不许印成「汉越字」**
//    W7  `compose:` 的音标（96,267 行，我们按音节拼的）必须带标注
//    W10 `example.ref` 是**出处**不是译文，不许排在译文位置
//    W13 中文释义与同页汉字表记逐字相同的 1,183 条，**折叠不隐藏**
//    W15 **16,305 个词形唯一的"释义"是一条指针**（`UBND` = Ủy ban Nhân dân）
//        —— 源头给了而出版层没有，没有可出版义项时必须印它
// ============================================================================
type ViPointer = { lang: string; text: string; src: string;
  // 源头 `form_of`/`alt_of` 的目标词形 ＋ 它在 `dict` 里的 id（不在就是 null）
  target: string | null; targetId: number | null };
type ViSpelling = { text: string; script: 'han' | 'nom'; ruleVer: string; trusted: boolean };
/** 汉字表记每行内容默认显示的条数（2026-12-28：每行独立「更多/收起」）。 */
const VI_SPELL_PREVIEW = 8;
type ViPron = { ipa: string; dialect: string; src: string; composed: boolean };
type ViRelation = {
  senseId: number | null; kind: string; target: string;
  targetId: number | null; zh: string | null;
};
type ViSense = {
  // 🔴 W27（2026-10-06）：`rank` **从服务层去掉了** —— 全库 102,673 条都是 0，
  //    四处 `ORDER BY …, s.rank, s.id` 一个义项都没排过。
  //    ⚠️ 这份类型是**手抄的镜像**（分发闸那一跤的根子），所以它必须跟着改：
  //    留着一个服务层已经不端出来的字段，正是「镜像与真实形状没有对账」的那个洞。
  id: number; etymNo: number | null; pos: string | null;
  zh: string | null; zhSrc: string | null; en: string | null; vi: string | null;
  // 2026-12-26：义项标签（`sense_tag`，五桶，照 ja/ko）
  topics: string[]; registers: string[]; regions: string[]; grammar: string[]; usage: string[];
};
type ViExample = {
  senseId: number | null; text: string; ref: string | null;
  zh: string | null; en: string | null;
  tags: string | null;           // B31：源头例句标签（搭配／谚语／歌谣…），`|` 分隔
};
type ViEntry = {
  lang: 'vi';
  id: number; word: string; isLemma: boolean; syllables: number;
  entries: Array<{ pos: string | null; etymNo: number | null; etymType: string | null; src: string }>;
  senses: ViSense[];
  pronunciations: ViPron[];
  spellings: ViSpelling[];
  classifiers: Array<{ classifier: string; classifierId: number | null; note: string | null }>;
  senseRelations: ViRelation[];
  entryRelations: ViRelation[];
  examples: ViExample[];
  etymologies: Array<{ etymNo: number; text: string; src: string }>;
  audios: Array<{ url: string; dialect: string; commonsKey: string }>;
  pointers: ViPointer[];
  homographs: Array<{ id: number; word: string }>;
  // 2026-12-26（P2-vi）：多词表达（`phrase` 表）
  collocations: Array<{ text: string; zh: string | null; src: string | null;
    srcText?: string | null; kind: string; senseId: number | null }>;
};

/** 词性徽标。🔴 覆盖层返回 `''` ＝**有意不印**，与 undefined 要分开。 */
function viPosLabel(pos: string | null): string | null {
  if (!pos) return null;                      // null ＝ 这条义项挂不上 entry（8.9%）
  const over = VI_POS_LABELS[pos];
  if (over !== undefined) return over || null; // `''` ⇒ 有意不印
  return POS_LABELS[pos] ?? null;              // 🔴 查不到就**不印**，不落回英文原码
}

function viRelLabel(kind: string): string | null {
  return VI_RELATION_LABELS[kind] ?? REL_LABELS[kind] ?? null;
}

/** 2026-12-26（vi 美化）：义项标签片（`sense_tag`，照 ja/ko `.sense-chip`，五桶五种颜色）。 */
function ViSenseChips({ s }: { s: ViSense }) {
  const chips: Array<{ cls: string; text: string }> = [];
  for (const t of mostSpecificTopics(s.topics ?? [])) {
    const zh = VI_TOPIC_LABELS[t] ?? TOPIC_LABELS[t];
    if (zh) chips.push({ cls: 'top', text: zh });
  }
  for (const g of s.grammar ?? []) {
    const zh = VI_GRAMMAR_LABELS[g];
    if (zh) chips.push({ cls: 'gram', text: zh });
  }
  for (const r of s.regions ?? []) {
    const zh = VI_REGION_LABELS[r];
    if (zh) chips.push({ cls: 'reg', text: zh });
  }
  for (const r of s.registers ?? []) {
    const zh = VI_REGISTER_LABELS[r] ?? REGISTER_LABELS[r];
    if (zh) chips.push({ cls: 'lex', text: zh });
  }
  for (const u of s.usage ?? []) {
    const zh = VI_USAGE_LABELS[u];
    if (zh) chips.push({ cls: 'use', text: zh });
  }
  const shown = dedupeChips(chips);
  if (shown.length === 0) return null;
  return (
    <span className="sense-chips">
      {shown.map((c, i) => <span className={`sense-chip ${c.cls}`} key={i}>{c.text}</span>)}
    </span>
  );
}

/**
 * 一段词源正文（2026-12-26 vi 美化）：2026-12-28 起每个词源号只显示一个来源版
 * （有 en 用 en，没有则按中文版 → 越南文版兜底；见 `viEditionRank`），仍标来源徽标，
 * 默认只印 `etymologyDisplay` 压过的第一句，长的可展开「全文」。
 */
function ViEtymParagraph({ src, text }: { src: string; text: string }) {
  const [openFull, setOpenFull] = useState(false);
  const brief = etymologyDisplay(text);
  const full = etymologyFull(text);
  const hasMore = full.length > brief.length && (brief.endsWith('…') || full.length > 300);
  const lang = /^zh-/.test(src) ? 'zh' : /^en-/.test(src) ? 'en' : 'vi';
  return (
    <p className="etym-text vi-etym-text" lang={lang}>
      {/* 2026-12-26（用户定「跟其他门语言对齐」）：来源版改用共用 `.etym-text` 的
          `.sense-src-lang` 徽标（EN/ZH/VI，与 EtymologyNote 逐字同构）；全称放进 title
          悬浮说明（保留 VI_EDITION_LABELS 的全称与 W2 语义）。 */}
      <span className="sense-src-lang" title={VI_EDITION_LABELS[src] ?? src}>{lang.toUpperCase()}</span>
      {openFull ? (
        <>{full}{' '}
          <button className="etym-more-btn" type="button" onClick={() => setOpenFull(false)}>收起</button>
        </>
      ) : (
        <>{brief}{hasMore && (
          <>{' '}<button className="etym-more-btn" type="button" onClick={() => setOpenFull(true)}>全文</button></>
        )}</>
      )}
    </p>
  );
}

type ViRelGroup = { kind: string; items: ViRelation[] };

/** 关系行（2026-12-26 vi 美化，照 ko/ja 两列 grid、首屏 8 + `⋯` +16、词条级「全部 N」）。 */
function ViRelationRow({ group, onWord, allowAll = false }: {
  group: ViRelGroup; onWord: (w: string) => void; allowAll?: boolean;
}) {
  const { limit, rest, more, less, all } = usePaged(group.items.length, REL_PREVIEW, REL_STEP);
  const shown = group.items.slice(0, limit);
  return (
    <div className="rel-row vi-rel-row">
      <span className="rel-kind">{viRelLabel(group.kind) ?? ''}</span>
      <span className="vi-rel-targets">
        {shown.map((r, i) => (
          <span key={`${r.target}-${i}`} className="rel-item">
            {r.targetId
              ? <a className="rel-link" href={`#${hashFor(r.target)}`} title={r.zh ?? undefined}
                  onClick={(e) => { e.preventDefault(); onWord(r.target); }}>{r.target}</a>
              : <span className="rel-plain" title={r.zh ?? undefined}>{r.target}</span>}
          </span>
        ))}
        {rest > 0 && (
          <button className="rel-more rel-more-sym" type="button" onClick={more}
                  title={`展开（还有 ${rest} 个）`}>⋯</button>
        )}
        {allowAll && rest > REL_STEP * 2 && (
          <button className="rel-more rel-all" type="button" onClick={all}
                  title={`一次显示剩余 ${rest} 个`}>全部 {rest}</button>
        )}
        {!expandAll() && limit > REL_PREVIEW && (
          <button className="rel-more rel-more-sym" type="button" onClick={less} title="收起">⌃</button>
        )}
      </span>
    </div>
  );
}

/**
 * 🔴 **按方言归组**的音标行。W7 的标注在这里。
 *
 * ═══ 为什么不是一行一条（第一版就是，渲染出来才看见）═══
 * `ăn` 排出 **11 个播放按钮**，其中 `/ʔan˧˧/ 河内音` 出现两次、`/an˧˧/ 河内音` 一次
 * —— 读者分不清该点哪个。实测 319,818 个 (词形, 方言) 组里：
 *     **11,215 组（3.5%）同一个 IPA 存了多行**     ← 不同语言版给了一样的转写，纯重复
 *     **42,510 组（13.3%）IPA 不同**               ← 阶段 3b 量过的「三版转写约定不同」
 *                                                   （词首 ʔ：英 18.7%／越 0.0%／中 19.5%）
 * ⇒ 按方言归一行、组内按 IPA 去重。
 * ⚠️ **不许只留一条**：转写不同不等于读音不同，但也不等于我们有资格裁决哪个对
 *   —— 留着两种写法是诚实的（`[[dont-recast-deliverables-as-junk]]`：
 *   别把源头的差异替它抹平）。
 * ⚠️ 2026-12-28（用户定）：不再印「按音节拼写」标注（W7 展示要求撤销）；
 *   `composed` 只剩服务层字段，页面只按方言归组、组内去重。
 */
/**
 * 一个方言一行。2026-10-06 改。
 *
 * 🔴🔴 **原先每一行都有一个 `▶`，而那 5 个按钮行为完全一样** ——
 *    全是 `speak(entry.word, speakLocale)`，而 `speakLocale` 是整页一个值（`vi-VN`）。
 *    越南语的 Web Speech 只有一个 `vi-VN` 声音，**做不出方言差异**
 *    ⇒ 5 个按钮摆在 5 个方言旁边、读出来是同一个声音。
 *    用户 2026-10-06：「为什么音标有这么多方框」—— 指的就是这 5 个带边框的按钮。
 * ⭐ `[[dict-framework-doc]]`：**错比缺更伤权威**。一个承诺「听这个方言」而
 *   播放通用 TTS 的按钮，比没有按钮更坏 —— 读者会以为自己听到的是河静音。
 * ⇒ 去掉按方言的 TTS。整页只留词头旁边那一个 🔊（它读的就是这个词，名副其实）。
 *
 * ✅ 而**真人录音是带方言的**：`audio` 表的方言值是 ha-noi 1,859／sai-gon 555／
 *   south-central-coast 3（外加 686 条 `unknown`），与音标方言**对得上的有 4,177 组**。
 *   ⇒ 该方言真有录音时，把播放器放在**那一行**上 —— 这时按钮才名副其实。
 *   ⚠️ 只有 **2,839 / 66,502（4.27%）** 的词形有任何录音 ⇒ 95.7% 的行**不该有按钮**，
 *     这不是「功能缺失」而是如实：我们没有那个方言的录音。
 */
/**
 * 越南语真人录音胶囊。**2026-11-24 从浏览器原生 `<audio controls>` 换过来。**
 *
 * vi 与其余九门不同的地方是：录音要挂在**它真正对应的方言行**上（4,177 组对得上），
 * 所以不能整页塞一个 `HumanAudioRow`。这里复用同一套 `useAudioPlayback` /
 * `AudioChipButton`，只把「哪一行」交给调用方。
 *
 * ⚠️ `capAudios` 的「地区」这里用**方言**：同一个方言最多 2 条。与其余九门
 *   「同一口音不排一长串」是同一条规则；vi 没有地区列，方言就是它区分口音的方式。
 * ⚠️ 标签只在**同一行有两条以上**时才编号 —— 方言由所在行说明，
 *   每条都写一遍「河内音」是噪声（与 ko 那个重复标签同一形状）。
 */
function ViAudioChips({ audios, fallback, inline }: {
  audios: ViEntry['audios']; fallback: () => void; inline?: boolean;
}) {
  const { playing, dead, play } = useAudioPlayback(fallback);
  if (!HUMAN_AUDIO_ENABLED) return null;                        // 见 HUMAN_AUDIO_ENABLED
  const usable = capAudios(audios.map((a) => ({
    file: a.commonsKey, url: a.url, speaker: null, region: a.dialect, regionSrc: null,
  })));
  if (usable.length === 0) return null;
  return (
    <span className={'vi-audio-chips' + (inline ? ' vi-audio-inline' : '')}>
      {usable.map((a, i) => (
        <AudioChipButton key={a.file} a={a}
          label={usable.length > 1 ? `录音 ${i + 1}` : null}
          playing={playing} dead={dead} onPlay={play} />
      ))}
    </span>
  );
}

export function VietnameseEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: ViEntry; speakLocale: string; onWord: (w: string) => void;
  speak: (word: string, locale: string) => void;
  onPhrase?: (text: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  const [openSpellCols, setOpenSpellCols] = useState<Record<string, boolean>>({});

  // 2026-12-26（vi 统一美化，照 DISPLAY_STANDARD §3.2）：先按词源首次出现聚拢，
  // 再按「词性 ＋ 词源键」断组 —— 同一支词源不许被切成两块。vi 的词源键是词源号
  // （同一词源号下的中/英/越多版是**同一支词源的不同语言版本**，不是三支）。
  const keyedSenses = entry.senses.map((s) => ({
    ...s, etymKey: s.etymNo == null ? null : String(s.etymNo),
  }));
  const orderedSenses = sensesByEtymFirstSeen(keyedSenses);
  type ViGroup = { key: string; pos: string | null; etymKey: string | null; senses: typeof orderedSenses };
  const groups: ViGroup[] = [];
  for (const s of orderedSenses) {
    const key = `${s.pos ?? ''}|${s.etymKey ?? ''}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.senses.push(s);
    else groups.push({ key, pos: s.pos, etymKey: s.etymKey, senses: [s] });
  }

  // 词源：按词源号归组，2026-12-28 用户定「有 en 用 en，没有用其他兜底，始终用一个词源」：
  //   每个词源号只选一段（en-edition 优先；兜底按 viEditionRank：中文版 → 越南文版），不再多版并印。
  const etymText = new Map<string, Array<{ text: string; src: string }>>();
  for (const e of entry.etymologies) {
    const k = String(e.etymNo);
    const cand = { text: e.text, src: e.src };
    const cur = etymText.get(k);
    if (!cur || viEditionRank(e.src) < viEditionRank(cur[0].src)) {
      etymText.set(k, [cand]);
    }
  }

  const viEtymGroupsProp = groups.map((g) => ({ etym: g.etymKey }));
  const viEtymOrder = etymOrder(viEtymGroupsProp);
  const viSenseCountByEtym = new Map<string, number>();
  for (const g of groups) {
    if (g.etymKey) {
      viSenseCountByEtym.set(g.etymKey,
        (viSenseCountByEtym.get(g.etymKey) ?? 0) + g.senses.length);
    }
  }
  // 2026-12-28（对齐 en/es/it/fr/pt/de/ja/ko/ru）：有正文但挂不上任何义项的
  //   词源号（vi 的 `etym_no` 就是整词级编号；没有 edition 前缀）不再单独放在
  //   释义外，而是作为「词源 N · 0 条 + 暂无对应义项」的正常分支参与编号。
  const viOrphanEtymKeys = [...etymText.keys()]
    .filter((k) => !viSenseCountByEtym.has(k)
      && (etymText.get(k) ?? []).some((t) => !!(t.text ?? '').trim()))
    .sort((a, b) => (Number(a) || 0) - (Number(b) || 0) || a.localeCompare(b));
  for (const k of viOrphanEtymKeys) viSenseCountByEtym.set(k, 0);
  const viEtymOrderAll = new Map(viEtymOrder);
  for (const k of viOrphanEtymKeys) viEtymOrderAll.set(k, viEtymOrderAll.size + 1);
  const viUnlabeled = keyedSenses.filter((s) => !s.etymKey).length;
  const viHasUnlabeled = viUnlabeled > 0 && viUnlabeled < keyedSenses.length;
  // 整页一条词源正文都没有（`chấm` 等）⇒ 走「该词条暂无词源」占位，不再按词源号分头
  // （源头给的 etym_no 只是编号，没有正文时印「词源 ①」只会让读者去找不存在的段落）。
  const viNoEtym = keyedSenses.length > 0
    && !entry.etymologies.some((y) => !!(y.text ?? '').trim());
  const viEtymologySummary = (() => {
    const n = keyedSenses.length;
    if (viNoEtym) return `共 ${n} 条`;
    const parts = [...viSenseCountByEtym.entries()]
      .sort((a, b) => (viEtymOrderAll.get(a[0]) ?? 99) - (viEtymOrderAll.get(b[0]) ?? 99));
    const hash = <span className="etym-hash">？</span>;
    const tail = (viUnlabeled > 0 && viSenseCountByEtym.size > 0)
      ? <> · 词源 {hash} {viUnlabeled}</> : null;
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map(([k, c], i) => (
            <Fragment key={k}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(viEtymOrderAll.get(k) ?? 0)} {c}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();

  // 词源分组（runs）：同一支词源的相邻词性组合成一块，块头（及 ├/└ 分支符）只印一次。
  const viEtymRuns: {
    start: number; key: string | null;
    groups: Array<{ grp: ViGroup; gi: number }>;
  }[] = [];
  groups.forEach((grp, gi) => {
    const last = viEtymRuns[viEtymRuns.length - 1];
    if (!last || last.key !== grp.etymKey) {
      viEtymRuns.push({ start: gi, key: grp.etymKey, groups: [] });
    }
    viEtymRuns[viEtymRuns.length - 1].groups.push({ grp, gi });
  });
  // 2026-12-28（对齐其他八门）：无义词源作为「词源 N · 0 条」的正常分支，
  //   排序 = 有义项分支 → 无义项分支（0 条）→ 未标注词源（？）。
  const viOrphanRuns: typeof viEtymRuns = viOrphanEtymKeys.map((k, i) => ({
    start: groups.length + i, key: k, groups: [],
  }));
  const viKnownRunCount = viEtymRuns.filter((r) => r.key !== null).length + viOrphanRuns.length;
  const viForceHead = viHasUnlabeled && viKnownRunCount === 1;
  // 2026-12-26（照 es/it/fr/en 标准 §3.2(4) / §8）：
  //   ① 渲染顺序 = 有义项的词源支 → 无义词源（0 条）→ **未标注词源支排最后**；
  //   ② 分支符：多支时每一支（含未标注）都画 ├/└；单支有正文画 └；
  //   ③ 编号（词源 ①）与分支符分开判 —— 单支有正文不编号，但仍画 `└`。
  const viRunsShown = [
    ...viEtymRuns.filter((r) => r.key !== null),
    ...viOrphanRuns,
    ...viEtymRuns.filter((r) => r.key === null),
  ];
  const viNumbered = viKnownRunCount > 1 || viForceHead;
  // 2026-12-29（统一分支符）：单支有分支键就渲染（缺正文也印「暂无该支词源说明」），有键就画 └。
  const viHasConnector = (run: { key: string | null }) =>
    viRunsShown.length > 1 ? true : run.key !== null;

  // 2026-12-26（vi 统一美化）：仅显示释义开关只作用于释义板块（照 ko/其余七门）。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-vi-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('vi-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-vi-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => {
      document.body.classList.remove('vi-minimal');
      document.body.classList.remove('lang-minimal');
    };
  }, [applyMinimal, minimal]);
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({});
  const jumpToSense = useSenseJump(groups, setOpenGroups);
  // 2026-12-26（用户定 A，照 ja/ko）：读音行默认前 6 个方言，>6 折叠「更多 (N)」。
  const [openMorePron, setOpenMorePron] = useState(false);

  // 例句分到义项/词条级；标 `collocation` 的已入 `phrase` 表由「短语与习语」区渲染，
  // 不再在例句区重复一遍（照 DISPLAY_STANDARD §5.4 / ko P2）。
  const bySense = new Map<number, ViExample[]>();
  const entryLevelEx: ViExample[] = [];
  const isCollocVi = (x: ViExample) => (x.tags ?? '').split('|').includes('collocation');
  for (const x of entry.examples) {
    if (isCollocVi(x)) continue;
    if (x.senseId === null) entryLevelEx.push(x);
    else {
      const a = bySense.get(x.senseId);
      if (a) a.push(x); else bySense.set(x.senseId, [x]);
    }
  }
  const relBySense = new Map<number, ViRelation[]>();
  for (const r of entry.senseRelations) {
    const a = relBySense.get(r.senseId!);
    if (a) a.push(r); else relBySense.set(r.senseId!, [r]);
  }

  // 🔴 **分组 ＋ 渲染期去重**（(kind, target) 为键，全页共享一个集合 —— 义项级与词条级
  //    同一条目标只印一次）。不动数据：「哪条义项有这个关系」是源头给的事实。
  const shownRel = new Set<string>();
  const grouped = (rels: ViRelation[]): ViRelGroup[] => {
    const m = new Map<string, ViRelation[]>();
    for (const r of rels) {
      const key = `${r.kind}\u0000${r.target}`;
      if (shownRel.has(key)) continue;
      shownRel.add(key);
      const a = m.get(r.kind);
      if (a) a.push(r); else m.set(r.kind, [r]);
    }
    return [...m.entries()]
      .sort((a, b) => viRelationRank(a[0]) - viRelationRank(b[0]))
      .map(([kind, items]) => ({ kind, items }));
  };

  // 🔴🔴 W15：**没有可出版义项时，指针就是这一页的全部内容。**
  //    16,305 个词形走这条路（`UBND` / `Tobago` / `ôtô`）。
  //    ⚠️ 优先印中文那条（zh 版给的），其次英文 —— 三语方针下中文对读者最有用。
  const showPointers = entry.senses.length === 0 && entry.pointers.length > 0;
  const pointerSorted = [...entry.pointers].sort(
    (a, b) => (a.lang === 'zh' ? -1 : 0) - (b.lang === 'zh' ? -1 : 0),
  );
  // 2026-12-28 用户定：指针区向 ja 对齐（紧凑行内，不印来源版/长说明）。
  //   同目标的多版行去重；有 structure target 时只显示目标，无 target 时才显示 text。
  const viPointerItems = (() => {
    const seen = new Set<string>();
    const out: Array<{ key: string; target: string | null; targetId: number | null; text: string }> = [];
    for (const p of pointerSorted) {
      const key = p.target ? `t:${p.target}` : `x:${p.text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ key, target: p.target, targetId: p.targetId, text: p.text });
    }
    return out;
  })();

  // 2026-12-26（用户定）：读音区照**前 6 门**（en/es/it/fr/de/pt）的样式 ——
  //   `.phonetic-row` 里一颗颗 `.phonetic-btn` 胶囊：方言标签 + IPA 在胶囊里，
  //   主方言胶囊带喇叭（可点），其余方言是 `is-static` 胶囊（无喇叭，不假装能读）。
  //   ⚠️ W29（2026-10-06）：**不做按方言的 TTS** —— 只有第一颗可点，播的是 vi-VN
  //      通用语音；其他方言一律静态胶囊（不是 ja/ko 那种左侧圆形按钮 + 内容行）。
  const pronRow = (() => {
    if (entry.pronunciations.length === 0) return null;
    const byDialect = new Map<string, ViPron[]>();
    for (const p of entry.pronunciations) {
      const a = byDialect.get(p.dialect);
      if (a) a.push(p); else byDialect.set(p.dialect, [p]);
    }
    const audioByDialect = new Map<string, ViEntry['audios']>();
    for (const a of entry.audios) {
      if (!byDialect.has(a.dialect)) continue;
      const arr = audioByDialect.get(a.dialect);
      if (arr) arr.push(a); else audioByDialect.set(a.dialect, [a]);
    }
    const dialectGroups = [...byDialect.entries()];
    const moreOpen = openMorePron || expandAll();
    const capsule = (d: string, items: ViPron[], clickable: boolean) => {
      const label = VI_DIALECT_LABELS[d];
      const seen = new Set<string>();
      const ipas = items.filter((p) => (seen.has(p.ipa) ? false : (seen.add(p.ipa), true)));
      const inner = (
        <>
          {label ? <span className="phonetic-label">{label}</span> : null}
          <span className="phonetic-value">
            {ipas.map((p, j) => (
              <Fragment key={p.ipa}>
                {j > 0 ? <span className="phonetic-sep">·</span> : null}
                <span className="vi-tip" data-tip="国际音标">/{p.ipa}/</span>
              </Fragment>
            ))}
          </span>
        </>
      );
      const audios = audioByDialect.get(d) ?? [];
      return (
        <Fragment key={d}>
          {clickable ? (
            <button className="phonetic-btn vi-reading-btn" type="button"
                    onClick={() => speak(entry.word, speakLocale)}
                    disabled={!canSpeak}
                    title={canSpeak ? '播放语音' : '暂无音源'}>
              {inner}<SpeakerIcon />
            </button>
          ) : (
            <span className="phonetic-btn is-static vi-reading-btn" title="暂无音源">{inner}</span>
          )}
          {/* ✅ 这个方言**真有真人录音**时才给播放器 —— 按钮因此名副其实 */}
          <ViAudioChips audios={audios} fallback={() => speak(entry.word, speakLocale)} inline />
        </Fragment>
      );
    };
    return (
      <div className="phonetic-row">
        {dialectGroups[0] ? capsule(dialectGroups[0][0], dialectGroups[0][1], true) : null}
        {dialectGroups.slice(1, 3).map(([d, items]) => capsule(d, items, false))}
        {moreOpen && dialectGroups.slice(3).map(([d, items]) => capsule(d, items, false))}
        {dialectGroups.length > 3 && !expandAll() && (
          <button className="phonetic-more-btn" type="button"
                  onClick={() => setOpenMorePron((v) => !v)}>
            {openMorePron ? '收起' : `更多 (${dialectGroups.length - 3})`}
          </button>
        )}
      </div>
    );
  })();

  const renderExamples = (xs: ViExample[], limit = 2) => (
    <ul className="example-list">
      <CollapsibleExamples inList items={xs} limit={limit} render={(x, i) => (
        <li className="example-item" key={i} style={EXAMPLE_LINE_STYLE}>
          <div className="ex-vi" lang="vi"><WikiText text={x.text} /><ViExTags tags={x.tags} /></div>
          {x.zh ? <div className="ex-zh"><WikiText text={x.zh} /></div> : null}
          {x.en ? <div className="vi-example-en">{x.en}</div> : null}
          {/* 🔴🔴 W10：`ref` 是**出处**（照 DISPLAY_STANDARD §5.3 用 `——`，不写「出处：」）。
              vi 版 709 条 translation 里一条真译文都没有（214 条整串是 `.`），
              排在译文位置就是印「译文：.」。 */}
          {x.ref ? <div className="ex-ref"><span className="ex-ref-from">——</span> {x.ref}</div> : null}
        </li>
      )} />
    </ul>
  );

  const renderSense = (s: typeof orderedSenses[number]) => {
    const rels = grouped(relBySense.get(s.id) ?? []);
    return (
      <li key={s.id} className="sense-item" id={`sense-${s.id}`}>
        {/* 2026-12-26（用户定 A）：撤销 W13 的展示层折叠 —— 中文释义与汉字表记相同
            也照其余九门直接显示（原「同汉字表记」文案让读者看不到义项）。数据层
            `zhSameAsSpelling` 一并退役；重复印「汉字表记 工人 / 释义 工人」可以接受。 */}
        {s.zh ? <div className="sense-zh">{s.zh}<ViSenseChips s={s} /></div> : null}
        {s.vi && (
          <ClampText className="sense-src" lang="vi" toggleClass="clamp-toggle-src">
            <span className="sense-src-lang">VI</span><WikiText text={s.vi} />
          </ClampText>
        )}
        {s.en && (
          <ClampText className="sense-src" lang="en" toggleClass="clamp-toggle-src">
            <span className="sense-src-lang">EN</span><WikiText text={s.en} />
          </ClampText>
        )}
        {/* 关系在例句之前 —— 十门共同的块序（`contract-check-layout.tsx`）。 */}
        {rels.length > 0 && (
          <div className="sense-rels">
            {rels.map((r) => <ViRelationRow key={r.kind} group={r} onWord={onWord} />)}
          </div>
        )}
        {bySense.has(s.id) && renderExamples(bySense.get(s.id)!)}
      </li>
    );
  };

  const renderGroup = (g: ViGroup, gi: number) => {
    const posZh = viPosLabel(g.pos);
    const et = g.etymKey !== null
      ? entry.entries.find((e) => e.etymNo !== null && String(e.etymNo) === g.etymKey)?.etymType
      : null;
    const etLab = et ? VI_ETYM_TYPE_LABELS[et] : null;
    return (
      <div key={gi} className="pos-group">
        {(posZh || etLab) && (
          <div className="pos-group-label">
            {posZh}
            {etLab && <span className="badge vi-etym-type">{etLab}</span>}
          </div>
        )}
        <ol className="sense-list">
          {(openGroups[gi] || expandAll() ? g.senses : g.senses.slice(0, SENSE_PREVIEW)).map(renderSense)}
          {g.senses.length > SENSE_PREVIEW && (
            <li className="sense-more-row">
              {!expandAll() && !openGroups[gi] && (
                <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
              )}
              <button className="rel-more sense-more-btn" type="button"
                      onClick={() => setOpenGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                {!expandAll() && openGroups[gi] ? '收起' : `…展开剩余 ${g.senses.length - SENSE_PREVIEW} 条义项`}
              </button>
            </li>
          )}
        </ol>
      </div>
    );
  };

  const entrySemantic = grouped(entry.entryRelations.filter((r) => r.kind !== 'paronym'));
  const entryParonym = grouped(entry.entryRelations.filter((r) => r.kind === 'paronym'));
  const viMultiCls = (viKnownRunCount > 1 || viForceHead) ? ' multi-etym' : '';

  return (
    <article className="entry-detail vi-entry">
      <header className="entry-header">
        <h2 className="entry-word" lang="vi">{entry.word}</h2>
      </header>
      {/* 2026-12-28 用户定：去掉「N 音节」徽标（88.6% 词形都有，信息量低且非分类标签）；
          词头徽标只保留有导航意义的「非词元」。`dict.syllables` 数据仍保留。 */}
      {/* 2026-12-28 用户定：词头下不印徽标（「非词元」是内部 is_lemma 术语、页面已有指针说明；
          此前的「N 音节」也一并去掉）。 */}

      {/* ── 读音（2026-12-26 用户定：照前 6 门语言的 `.phonetic-btn` 胶囊样式；见 `pronRow` 注释）── */}
      {pronRow}
      {/* 🔴 挂不到任何音标行上的录音（方言是 `unknown`，或那个方言没有音标）。
          **一条都不许丢**：实测 686 条 `unknown` ＋ 少量方言对不上的。
          🔴 2026-11-26：整块跟着真人录音总开关走 —— `ViAudioChips` 关着时返回 null，
          但外面的「没标方言的录音」标题还留着，页面上出现一行**指向空处**的说明。 */}
      {HUMAN_AUDIO_ENABLED && entry.audios.some((a) => !entry.pronunciations.some((p) => p.dialect === a.dialect)) && (
        <section className="vi-audios">
          <span className="vi-audio-note">没标方言的录音</span>
          <ViAudioChips
            audios={entry.audios.filter((a) => !entry.pronunciations.some((p) => p.dialect === a.dialect))}
            fallback={() => speak(entry.word, speakLocale)} />
        </section>
      )}

      {/* ── 释义 ──
          2026-12-28（对齐其他八门）：0 条词源分支现在也在释义区里，不再单独成孤词源块；
          整页无义项但有词源正文时，仍用同一 section 呈现「词源 N · 0 条 + 暂无对应义项」。 */}
      {(groups.length > 0 || viOrphanRuns.length > 0) && (
        <section className={`entry-section entry-senses${viMultiCls}`}>
          <h3>释义<span className="section-count">（{viEtymologySummary}）</span>
            {groups.length > 0 && (
              <>
                <button className="examples-toggle" type="button" aria-pressed={minimal}
                        onClick={() => setMinimal((v) => !v)}>
                  {minimal ? '全部信息' : '仅显示释义'}
                </button>
                <ExamplesToggle disabled={minimal} />
              </>
            )}
          </h3>
          {viNoEtym ? (
            <div className="etym-group etym-group-labeled etym-group-end">
              <NoEtymologyBranch />
              {groups.map((g, gi) => renderGroup(g, gi))}
            </div>
          ) : (
            viRunsShown.map((run, runIdx) => {
              const paras = run.key !== null ? etymText.get(run.key) : undefined;
              const conn = viHasConnector(run);
              const isLast = runIdx === viRunsShown.length - 1;
              const n = run.groups.reduce((acc, { grp }) => acc + grp.senses.length, 0);
              const cls = 'etym-group' + (conn
                ? ` etym-group-labeled${isLast ? ' etym-group-end' : ' etym-group-mid'}`
                : '');
              let headNode: ReactNode = null;
              if (run.key === null) {
                if (viSenseCountByEtym.size > 0) {
                  headNode = (
                    <>
                      <div className="etym-label etym-unlabeled">
                        词源 <span className="etym-hash">？</span>
                        <span className="etym-count"> · {n} 条</span>
                      </div>
                      <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                    </>
                  );
                }
              } else {
                headNode = (
                  <>
                    <div className={viNumbered ? 'etym-label' : 'etym-title'}>
                      {viNumbered ? etymLabel(viEtymOrderAll.get(run.key) ?? 0) : '词源'}
                      <span className="etym-count"> · {n} 条</span>
                    </div>
                    {paras ? paras.map((t, i) => (
                      <ViEtymParagraph key={`${run.key}-${t.src}-${i}`} src={t.src} text={t.text} />
                    )) : (
                      <div className="etym-text etym-text-none">暂无该支词源说明</div>
                    )}
                    {run.groups.length === 0 && (
                      <div className="etym-orphan-note">暂无对应义项</div>
                    )}
                  </>
                );
              }
              return (
                <div className={cls} key={run.start}>
                  {headNode}
                  {run.groups.map(({ grp, gi }) => (
                    <Fragment key={gi}>{renderGroup(grp, gi)}</Fragment>
                  ))}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* ── 🔴🔴 W15：指针。2026-12-28 用户定向 ja 对齐为紧凑行内「异体 目标」，
          并按用户定移到释义之后（有 0 条词源时排在「暂无对应义项」下面，不再挤在词头下）。
          ⚠️ 目标在 `dict` 里才可点；同目标多版去重；长说明放 title。 */}
      {showPointers && (
        <div className="vi-pointers">
          <span className="vi-pointer-title" title="同一个词的不同写法">异体</span>
          {viPointerItems.map((p) => (
            <span key={p.key} className="vi-pointer">
              {p.targetId !== null && p.target
                ? <button type="button" className="vi-link vi-pointer-go"
                    onClick={() => onWord(p.target as string)}>{p.target}</button>
                : <span className="vi-pointer-text">{p.target ?? p.text}</span>}
            </span>
          ))}
        </div>
      )}

      {/* ── 汉字/喃字表记（2026-12-28 用户定：照 ko 独立成 `.entry-section` 模块，
              不再放词头下；🔴 W6：按码位推定的那批必须说清「未经核实」）── */}
      {entry.spellings.length > 0 && (() => {
        // 2026-12-28 用户定：2 列表格（类型 / 内容），只列出有内容的行（汉越字 / 喃字 / 不确定）；
        //   每行内容的「更多 / 收起」各自独立生效。
        // 🔴 W6：`codepoint-v1` 实测只有 70.8% 对 ⇒ 归「不确定」、不印成汉越字/喃字；
        //   可信的按 script 归汉越字/喃字。同组内按字形去重。
        const rows = ([
          { key: 'han', label: '汉越字', items: entry.spellings.filter((sp) => sp.trusted && sp.script === 'han') },
          { key: 'nom', label: '喃字', items: entry.spellings.filter((sp) => sp.trusted && sp.script === 'nom') },
          { key: 'unknown', label: '不确定', items: entry.spellings.filter((sp) => !sp.trusted) },
        ] as const).map((g) => ({
          ...g,
          items: g.items.filter((sp, i, arr) => arr.findIndex((x) => x.text === sp.text) === i),
        })).filter((g) => g.items.length > 0).map((g) => {
          const open = !!openSpellCols[g.key] || expandAll();
          return { ...g, open, shown: open ? g.items : g.items.slice(0, VI_SPELL_PREVIEW) };
        });
        return (
          <section className="entry-section vi-spellings">
            <h3>汉字表记</h3>
            <table className="vi-spell-table">
              <tbody>
                {rows.map((g) => (
                  <tr key={g.key} className={g.key === 'unknown' ? 'vi-spelling-guess' : undefined}>
                    <th scope="row">{g.label}</th>
                    <td>
                      {g.shown.map((sp, i) => {
                        const rule = VI_SPELLING_RULE[sp.ruleVer];
                        return (
                          <Fragment key={`${sp.script}-${sp.text}-${sp.ruleVer}`}>
                            {i > 0 ? <span className="vi-sep">、</span> : null}
                            <span className="vi-spelling-text" title={rule ? rule.label : sp.ruleVer}>{sp.text}</span>
                          </Fragment>
                        );
                      })}
                      {g.items.length > VI_SPELL_PREVIEW && !expandAll() && (
                        <button className="phonetic-more-btn vi-spell-more" type="button"
                                onClick={() => setOpenSpellCols((v) => ({ ...v, [g.key]: !v[g.key] }))}>
                          {g.open ? '收起' : `更多 (${g.items.length - VI_SPELL_PREVIEW})`}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })()}

      {/* ── 多词表达（2026-12-26 P2-vi，照 DISPLAY_STANDARD §1/§6）：释义 → 短语 → 其他例句 → 词汇关系 ── */}
      <PhraseSection items={entry.collocations ?? []} lang="vi"
        onPhrase={onPhrase} onJumpSense={jumpToSense} />

      {/* ── 词条级例句 ── */}
      {entryLevelEx.length > 0 && (
        <section className="entry-section examples-section vi-examples-entry">
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          {renderExamples(entryLevelEx, 2)}
        </section>
      )}

      {/* ── 词条级关系。🔴 `paronym` 不许混在语义关系里；量词 2026-12-28 用户定放进词汇关系 ── */}
      {(entrySemantic.length > 0 || entry.classifiers.length > 0) && (
        <section className="entry-section vi-entry-relations">
          <h3>词汇关系</h3>
          <div className="rel-groups">
            {entrySemantic.map((r) => <ViRelationRow key={r.kind} group={r} onWord={onWord} allowAll />)}
            {entry.classifiers.length > 0 && (
              <div className="rel-row vi-rel-row">
                <span className="rel-kind">量词</span>
                <span className="vi-rel-targets">
                  {entry.classifiers.map((c) => (
                    <span key={c.classifier} className="rel-item">
                      {c.classifierId
                        ? <button type="button" className="vi-link" onClick={() => onWord(c.classifier)}>{c.classifier}</button>
                        : <span className="vi-nolink">{c.classifier}</span>}
                      {c.note ? <span className="vi-classifier-note">{c.note}</span> : null}
                    </span>
                  ))}
                </span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── 2026-12-28 用户定 B：形近与同形合并成一个独立区块（不并进词汇关系）──
          - 形近词（paronym 17,637 行，去附加符号后同形，99.9%，不是语义关系）
          - 同形词（word_norm 撞车的别的词，1,263 组，消歧导航）*/}
      {(entryParonym.length > 0 || entry.homographs.length > 0) && (
        <section className="entry-section vi-ortho">
          <h3>形近与同形</h3>
          <div className="rel-groups">
            {entryParonym.map((r) => <ViRelationRow key={r.kind} group={r} onWord={onWord} allowAll />)}
            {entry.homographs.length > 0 && (
              <div className="rel-row vi-rel-row">
                <span className="rel-kind">同形词</span>
                <span className="vi-rel-targets">
                  {entry.homographs.map((h) => (
                    <span key={h.id} className="rel-item">
                      <button type="button" className="vi-link" onClick={() => onWord(h.word)}>{h.word}</button>
                    </span>
                  ))}
                </span>
              </div>
            )}
          </div>
        </section>
      )}
    </article>
  );
}

// ============================================================================
// 俄语（ru 阶段 9a，2026-10-25）
// 类型是 `packages/dict-core/src/russian.ts` 的镜像 —— 前端不能 import dict-core（它依赖 node:sqlite）。
// 🔴 vi 的分发 bug 就藏在「手抄镜像与服务侧没有对账」里 ⇒ 契约闸用**真服务数据**渲染这个视图，形状对不上会直接渲染错。
// ============================================================================
type RuGloss = { lang: string; text: string; src: string; model: boolean };
type RuSense = { id: number; entryId: number; rank: number; glosses: RuGloss[]; tags: Array<{ kind: string; value: string }>; etymKey?: string | null };
type RuExample = { senseId: number | null; entryId: number; text: string; ref: string | null; zh: string | null;
  zhSrc: string | null; en: string | null; src: string; tags: string | null };
type RuRelation = { entryId: number; senseId: number | null; kind: string; subkind: string | null;
  relGroup: string | null; formGroup: string | null; target: string; targetId: number | null; src: string; tags: string[] };
type RuInfl = { entryId: number; form: string; stressed: string | null; tags: string[]; tableTag: string | null; src: string };
type RuEntryPart = { id: number; pos: string; etymNo: number; etymSub: number; aspect: string | null;
  gender: string | null; animacy: string | null; stressed: string | null; stressVariants: string[]; etymKey?: string | null; src: string };
type RuEntry = {
  lang: 'ru'; id: number; word: string; isLemma: boolean;
  entries: RuEntryPart[]; senses: RuSense[];
  pronunciations: Array<{ entryId: number | null; ipa: string; dialect: string; notation: string; src: string }>;
  inflections: RuInfl[]; examples: RuExample[]; relations: RuRelation[];
  etymologies: Array<{ entryId: number; etymNo: number; text: string; etymType: string | null; src: string }>;
  audios: Array<{ entryId: number | null; url: string; commonsKey: string; src: string }>;
  pointers: Array<{ entryId: number | null; lang: string; text: string; src: string; target: string | null; targetId: number | null; ptrTags: string[]; ptrZh: string | null }>;
  homographs: Array<{ id: number; word: string }>;
  yoVariants: Array<{ id: number; word: string }>;
  foldedFrom: string | null;
  collocations: Array<{ text: string; zh: string | null; src: string | null; srcText: string | null;
    kind?: string; senseId?: number | null }>;
};

// 版的展示顺序：中文版先（读者是中文读者）、俄文版次之（内容最全）、英文版再次
const RU_EDITION_ORDER = ['zh-edition-trad', 'zh-edition-simp', 'ru-edition', 'en-edition', 'fr-edition', 'vi-edition', 'pl-edition'];
const ruEdRank = (src: string) => { const i = RU_EDITION_ORDER.indexOf(src); return i < 0 ? 99 : i; };
// R31（2026-11-03）：同一组（词性＋重音）里**中文一字不差**的义项只印一行 —— `ель` 的「云杉」「冷杉」中文版给一遍、
//   英文版机翻又给一遍，读者看见各两次。判据只认中文完全相同（「云杉」「冷杉」不并；意思近而写法不同的不碰）。
//   留排在前面的那条（中文版优先，`RU_EDITION_ORDER`），被并那条的外文释义、例句、关系挂到它身上，来源一起标出。
//   🔴 只在展示层并：数据层每一版各自一行（不跨版合并是项目既有决定，合并就是编）。
type RuFoldedSense = { sense: RuSense; merged: RuSense[] };
function ruFoldSenses(senses: RuSense[]): RuFoldedSense[] {
  const out: RuFoldedSense[] = [];
  const byKey = new Map<string, RuFoldedSense>();
  for (const s of senses) {
    const zh = s.glosses.filter((x) => x.lang === 'zh').map((x) => x.text.trim()).filter(Boolean);
    const key = zh.length ? [...new Set(zh)].sort().join('\u0000') : '';
    const hit = key ? byKey.get(key) : undefined;
    if (hit) { hit.merged.push(s); continue; }
    const f = { sense: s, merged: [] as RuSense[] };
    out.push(f);
    if (key) byKey.set(key, f);
  }
  return out;
}
// 2026-12-30 美化：前七种按 DISPLAY_STANDARD §7.2 固定顺序，ru 特有种类排后
const RU_REL_ORDER = ['synonym', 'antonym', 'hypernym', 'hyponym', 'holonym', 'meronym', 'coordinate',
  'aspect_pair', 'derived', 'word_family', 'related', 'proverb', 'abbreviation', 'paronym', 'descendant', 'troponym'];
// 变位表标签的规范顺序（源头顺序不稳定：`nominative|singular` 与 `plural|prepositional` 都有）
const RU_TAG_ORDER = ['infinitive', 'present', 'future', 'past', 'imperative', 'participle', 'adverbial', 'active', 'passive',
  'short-form', 'comparative', 'superlative', 'first-person', 'second-person', 'third-person',
  'masculine', 'feminine', 'neuter', 'singular', 'plural',
  'nominative', 'genitive', 'dative', 'accusative', 'instrumental', 'prepositional', 'locative', 'vocative', 'partitive',
  'count-form', 'animate', 'inanimate'];
const RU_CASES = ['nominative', 'genitive', 'dative', 'accusative', 'instrumental', 'prepositional'];

function ruPosLabel(pos: string): string {
  return RU_POS_LABELS[pos] ?? POS_LABELS[pos] ?? pos;
}
function ruRelLabel(kind: string): string {
  return RU_RELATION_LABELS[kind] ?? REL_LABELS[kind] ?? kind;
}
function ruTagLabel(tags: string[]): string {
  const core = tags.filter((t) => t && !t.startsWith('src-'));
  const ord = (t: string) => { const i = RU_TAG_ORDER.indexOf(t); return i < 0 ? 999 : i; };
  return [...core].sort((a, b) => ord(a) - ord(b)).map((t) => RU_INFL_TAG_LABELS[t] ?? t).join(' ');
}

/** 一行是不是「格 ＋ 数」的变格表格子（可带动物性）。`dated` 另算（改革前正字法那一套）。 */
function ruParadigmCell(r: RuInfl): { c: string; n: string; dated: boolean } | null {
  const core = r.tags.filter((t) => t && !t.startsWith('src-') && t !== 'animate' && t !== 'inanimate');
  const dated = core.includes('dated');
  const rest = core.filter((t) => t !== 'dated');
  const c = rest.find((t) => RU_CASES.includes(t));
  const n = rest.find((t) => t === 'singular' || t === 'plural');
  return rest.length === 2 && c && n ? { c, n, dated } : null;
}

function RuCaseTable({ rows, title }: { rows: RuInfl[]; title?: string }) {
  const show = (r: RuInfl) => r.stressed || r.form;
  const cell = (c: string, n: string) => [...new Set(rows.filter((r) => { const p = ruParadigmCell(r); return p && p.c === c && p.n === n; })
    .map(show))];
  return (
    <table className="ru-infl-table">
      <thead><tr><th>{title ?? ''}</th><th>单数</th><th>复数</th></tr></thead>
      <tbody>
        {RU_CASES.map((c) => (
          <tr key={c}><th>{RU_INFL_TAG_LABELS[c]}</th>
            <td>{cell(c, 'singular').join('，') || '—'}</td><td>{cell(c, 'plural').join('，') || '—'}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

/** 变化形式。🔴 en 版的「变位表」里混着四样东西（渲染 `вода` 才看见的）：
 *    ① 真变格表（格×数）② 改革前正字法那一套（`водѣ`／`водамъ`，带 dated）
 *    ③ 相关词（形容词 `водяной`、指小 `водичка`）④ 词头模板里的裸 `genitive`
 *  第一版取「行最多的 entry」整张判，混进 ③④ 就认不出是名词表、只能印成列表。
 *  ⇒ 变格表取**格×数行最多**的那个 entry；旧正字法单独一张；其余去重后并成「其他形式」。 */
function RuInflection({ byEntry }: { byEntry: RuInfl[][] }) {
  const show = (r: RuInfl) => r.stressed || r.form;
  const modernOf = (rows: RuInfl[]) => rows.filter((r) => { const p = ruParadigmCell(r); return p && !p.dated; });
  const datedOf = (rows: RuInfl[]) => rows.filter((r) => { const p = ruParadigmCell(r); return p && p.dated; });
  const best = [...byEntry].sort((a, b) => modernOf(b).length - modernOf(a).length)[0] ?? [];
  const modern = modernOf(best);
  const dated = [...byEntry].map(datedOf).sort((a, b) => b.length - a.length)[0] ?? [];
  // 「其他形式」：不是格×数格子的那些，跨 entry 去重。名词表成立时，裸 genitive 这类（④）是重复信息，不再印
  const otherRows = byEntry.flat().filter((r) => !ruParadigmCell(r)
    && !(modern.length >= 6 && r.tags.filter((t) => t && !t.startsWith('src-')).length === 1 && RU_CASES.includes(r.tags[0])));
  const others = new Map<string, string[]>();
  for (const r of otherRows) {
    const k = ruTagLabel(r.tags) || '（无标签）';
    const a = others.get(k);
    if (a) { if (!a.includes(show(r))) a.push(show(r)); } else others.set(k, [show(r)]);
  }
  return (
    <div>
      {modern.length >= 6 ? <RuCaseTable rows={modern} /> : null}
      {dated.length >= 6 ? <RuCaseTable rows={dated} title="旧正字法" /> : null}
      {others.size > 0 ? (
        <ul className="ru-infl-list">
          {[...others.entries()].map(([k, forms]) => (
            <li key={k}><span className="ru-infl-tag">{k}</span><span className="ru-infl-forms">{forms.join('，')}</span></li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** R23：纸质词典的「代词头」记号 `～`（zh-s 版例句 8,651／释义 1.2 万条）。
 *  🔴 **不展开**：它有时代整个词头（`торго́вое ～`）、有时只代词干（`～ие мероприя́тия`），
 *     词干在哪儿断源头没给（纸质词典靠 `|` 标，抄进维基时丢了）—— 展开就是猜。
 *  ⇒ 原样印，只告诉读者它代的是谁。 */
function RuTilde({ text, word }: { text: string; word: string }) {
  const parts = text.includes('～') ? text.split('～') : [text];
  const tip = `～ 代替词头「${word}」（或它的词干）—— 纸质词典的记号`;
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}><WikiText text={p} />{text.includes('～') && i < parts.length - 1
          ? <abbr className="ru-tilde" title={tip}>～</abbr> : null}</Fragment>
      ))}
    </>
  );
}

function RuExamples({ items, word }: { items: RuExample[]; word: string }) {
  if (!items.length) return null;
  // 2026-12-30 美化：换共用 CollapsibleExamples（默认 2、每次 +10）；出处 `—— ref`；
  // 标签 .ex-chip；缩进/渐变走共用 .example-item（修掉旧「丢第 3 条」bug 并统一交互）。
  return (
    <ul className="example-list">
      <CollapsibleExamples inList items={items} limit={2} render={(x, i) => (
        <li className="example-item" key={`${x.src}-${i}-${x.text.slice(0, 30)}`} style={EXAMPLE_LINE_STYLE}>
          <div className="ex-ru" lang="ru">
            <RuTilde text={x.text} word={word} />
            {x.tags ? x.tags.split('|').filter((t) => RU_EXAMPLE_TAG_LABELS[t]).map((t) => (
              <span key={t} className="ex-chip">{RU_EXAMPLE_TAG_LABELS[t]}</span>)) : null}
          </div>
          {x.zh ? <div className="ex-zh"><RuTilde text={x.zh} word={word} /></div> : null}
          {x.en ? <span className="ru-example-en">{x.en}</span> : null}
          {/* 🔴 ref 是出处不是译文（vi W10），标准写法 `—— ref` */}
          {ruRefText(x.ref) ? <div className="ex-ref"><span className="ex-ref-from">——</span> {ruRefText(x.ref)}</div> : null}
        </li>
      )} />
    </ul>
  );
}

function RuRelRow({ kind, items, onWord, allowAll }: {
  kind: string; items: RuRelation[]; onWord: (w: string) => void; allowAll: boolean;
}) {
  const { limit, rest, more, less, all } = usePaged(items.length, REL_PREVIEW, REL_STEP);
  const link = (r: RuRelation) => (r.targetId
    ? <a className="rel-link" href={`#${hashFor(r.target)}`} onClick={(e) => { e.preventDefault(); onWord(r.target); }}>{r.target}</a>
    : <span className="rel-plain">{r.target}</span>);
  return (
    <div className="rel-row ru-rel-row">
      <span className="rel-kind ru-rel-kind">{ruRelLabel(kind)}</span>
      <span className="ru-rel-targets">
        {items.slice(0, limit).map((r, i) => (
          <span key={`${r.target}-${i}`} className="rel-item">
            {link(r)}
            {r.subkind ? <span className="badge rel-tag">{r.subkind.split('+').map((x) => RU_ASPECT_SUBKIND_LABELS[x] ?? x).join('·')}</span> : null}
            {(r.tags ?? []).map(ruRelTagLabel).filter((x): x is string => !!x).map((lb, j) => (
              <span key={`t-${lb}-${j}`} className="badge rel-tag">{lb}</span>))}
          </span>
        ))}
        {rest > 0 && (
          <button className="rel-more rel-more-sym" type="button" onClick={more}
                  title={`展开（还有 ${rest} 个）`}>⋯</button>
        )}
        {allowAll && rest > REL_STEP * 2 && (
          <button className="rel-more rel-all" type="button" onClick={all}
                  title={`一次显示剩余 ${rest} 个`}>全部 {rest}</button>
        )}
        {!expandAll() && limit > REL_PREVIEW && (
          <button className="rel-more rel-more-sym" type="button" onClick={less} title="收起">⌃</button>
        )}
      </span>
    </div>
  );
}

function RuFamilyRow({ kind, items, onWord, allowAll }: {
  kind: string; items: RuRelation[]; onWord: (w: string) => void; allowAll?: boolean;
}) {
  // 同根词：保留按词性分组（数据 relGroup），但版面走与其他关系一致的两列 grid 行。
  const { limit, rest, more, less, all } = usePaged(items.length, REL_PREVIEW, REL_STEP);
  const sub = new Map<string, RuRelation[]>();
  for (const r of items) {
    const g = r.relGroup ?? '';
    const a = sub.get(g);
    if (a) a.push(r); else sub.set(g, [r]);
  }
  const chunks: Array<{ g: string; items: RuRelation[] }> = [];
  let taken = 0;
  for (const [g, rs] of sub) {
    if (taken >= limit) break;
    const show = rs.slice(0, limit - taken);
    taken += show.length;
    chunks.push({ g, items: show });
  }
  const link = (r: RuRelation) => (r.targetId
    ? <a className="rel-link" href={`#${hashFor(r.target)}`} onClick={(e) => { e.preventDefault(); onWord(r.target); }}>{r.target}</a>
    : <span className="rel-plain">{r.target}</span>);
  return (
    <div className="rel-row ru-rel-row">
      <span className="rel-kind ru-rel-kind">{ruRelLabel(kind)}</span>
      <span className="ru-rel-targets">
        {chunks.map(({ g, items: rs }) => (
          <span key={g} className="ru-family-chunk">
            <span className="ru-family-pos">{g ? (RU_FAMILY_POS_LABELS[g] ?? g) : '未分组'}</span>
            {rs.map((r, i) => (
              <span key={`${r.target}-${i}`} className="rel-item">
                {link(r)}
                {r.formGroup ? <span className="badge rel-tag">
                  {r.formGroup.split('+').map((f) => RU_FAMILY_FORM_LABELS[f] ?? f).join('·')}</span> : null}
              </span>
            ))}
          </span>
        ))}
        {rest > 0 && (
          <button className="rel-more rel-more-sym" type="button" onClick={more}
                  title={`展开（还有 ${rest} 个）`}>⋯</button>
        )}
        {allowAll && rest > REL_STEP * 2 && (
          <button className="rel-more rel-all" type="button" onClick={all}
                  title={`一次显示剩余 ${rest} 个`}>全部 {rest}</button>
        )}
        {!expandAll() && limit > REL_PREVIEW && (
          <button className="rel-more rel-more-sym" type="button" onClick={less} title="收起">⌃</button>
        )}
      </span>
    </div>
  );
}

function RuRelations({ rels, onWord, allowAll = false }: {
  rels: RuRelation[]; onWord: (w: string) => void; allowAll?: boolean;
}) {
  // 渲染期去重：键是 (kind, target)（`relations.ts` 同一条判据）；数据不动
  const seen = new Set<string>();
  const byKind = new Map<string, RuRelation[]>();
  for (const r of rels) {
    const k = `${r.kind}\u0000${r.target}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const a = byKind.get(r.kind);
    if (a) a.push(r); else byKind.set(r.kind, [r]);
  }
  const kinds = [...byKind.keys()].sort((a, b) => {
    const ia = RU_REL_ORDER.indexOf(a); const ib = RU_REL_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return (
    <div className="rel-groups ru-rels">
      {kinds.map((kind) => kind === 'word_family'
        ? <RuFamilyRow key={kind} kind={kind} items={byKind.get(kind)!} onWord={onWord} allowAll={allowAll} />
        : <RuRelRow key={kind} kind={kind} items={byKind.get(kind)!} onWord={onWord} allowAll={allowAll} />)}
    </div>
  );
}

/** 2026-12-30 ru 美化：读音胶囊（主音可播，其余静态；超过 3 个给「更多 (N)」）。
 *  保留同形异重音分组 —— 读音仍显示在各自词性/重音组头里（R21）。 */
function RuPronCapsules({ prons, canSpeak, onSpeak }: {
  prons: Array<{ ipa: string; dialect: string }>;
  canSpeak: boolean;
  onSpeak: () => void;
}) {
  const [openMore, setOpenMore] = useState(false);
  if (!prons.length) return null;
  const one = (p: { ipa: string; dialect: string }) => {
    const label = RU_DIALECT_LABELS[p.dialect] ?? '';
    const inner = (
      <>
        {label ? <span className="phonetic-label">{label}</span> : null}
        <span className="phonetic-value">/{p.ipa}/</span>
      </>
    );
    return inner;
  };
  const allOpen = openMore || expandAll();
  const shown = allOpen ? prons : prons.slice(0, 3);
  return (
    <div className="phonetic-row">
      {shown.map((p, i) => i === 0 ? (
        <button key={`${p.ipa}|${p.dialect}`} className="phonetic-btn" type="button"
                onClick={onSpeak} disabled={!canSpeak}
                title={canSpeak ? '播放语音' : '暂无音源'}>
          {one(p)}<SpeakerIcon />
        </button>
      ) : (
        <span key={`${p.ipa}|${p.dialect}`} className="phonetic-btn is-static" title="暂无音源">
          {one(p)}
        </span>
      ))}
      {prons.length > 3 && !expandAll() && (
        <button className="phonetic-more-btn" type="button"
                onClick={() => setOpenMore((v) => !v)}>
          {openMore ? '收起' : `更多 (${prons.length - 3})`}
        </button>
      )}
    </div>
  );
}

/** 2026-12-30 ru 美化：一段词源正文（默认摘要 + 全文），与共用 EtymologyNote 同形。 */
function RuEtymText({ src, text, etymType }: { src: string; text: string; etymType?: string | null }) {
  const [openFull, setOpenFull] = useState(false);
  const brief = etymologyDisplay(text);
  const full = etymologyFull(text);
  const hasMore = full.length > brief.length && (brief.endsWith('…') || full.length > 300);
  const lang = /^zh-/.test(src) ? 'zh' : /^en-/.test(src) ? 'en' : 'ru';
  return (
    <div className="etym-text" lang={lang}>
      <span className="sense-src-lang" title={RU_EDITION_LABELS[src] ?? src}>{lang.toUpperCase()}</span>
      {etymType && RU_ETYM_TYPE_LABELS[etymType] ? <span className="badge ru-etym-type">{RU_ETYM_TYPE_LABELS[etymType]}</span> : null}
      {brief ? (openFull ? (
        <>{full}{' '}<button className="etym-more-btn" type="button" onClick={() => setOpenFull(false)}>收起</button></>
      ) : (
        <>{brief}{hasMore && (<>{' '}<button className="etym-more-btn" type="button" onClick={() => setOpenFull(true)}>全文</button></>)}</>
      )) : <span className="etym-text-none">暂无该支词源说明</span>}
    </div>
  );
}

export function RussianEntryView({ entry, speakLocale, onWord, speak, onPhrase }: {
  entry: RuEntry; speakLocale: string; onWord: (w: string) => void;
  speak: (word: string, locale: string) => void;
  onPhrase?: (text: string) => void;
}) {
  // 2026-11-30（用户定）：**本机没有该语言的语音时，发音按钮不再装作能读**。
  //    `voiceLangs === null`（首帧/SSR）按「有」处理，避免服务端渲染与 hydration 打架。
  const voiceLangs = useVoiceLocales();
  const canSpeak = !voiceLangs || voiceLangs.has(speakLocale.toLowerCase());
  // 2026-12-30 ru 美化：仅显示释义（对齐其余九门）；只作用于释义板块。
  const [minimal, setMinimal] = useState(() => {
    try { return localStorage.getItem('dict-ru-minimal') === '1'; } catch { return false; }
  });
  const applyMinimal = minimal && entry.senses.length > 0;
  useEffect(() => {
    document.body.classList.toggle('ru-minimal', applyMinimal);
    document.body.classList.toggle('lang-minimal', applyMinimal);
    try { localStorage.setItem('dict-ru-minimal', minimal ? '1' : '0'); } catch { /* 隐私模式 */ }
    return () => {
      document.body.classList.remove('ru-minimal');
      document.body.classList.remove('lang-minimal');
    };
  }, [applyMinimal, minimal]);
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({});
  // ① 按「词性 ＋ 带重音拼写」把 entry 归组。
  //    🔴 只按词性归组的第一版，把 за́мок（城堡）与 замо́к（锁）并进一组：两个重音、两个读音并排，
  //       下面「城堡、锁」混排 —— 读者分不出哪个重音配哪个意思（渲染出来读才看见的）。
  //    ⚠️ 源头没给重音的 entry：该词性只有一个重音组时并进去；有多个时**单独成组不猜**。
  // 2026-12-30 跨版词源映射（用户定 1）：同一 en 词源骨架的 entry 归到同一支；
  //   映射不上的保持 null（旧分组：同形异重音按词性＋重音拼写分开）。
  const groups: Array<{ key: string; pos: string; etymKey: string | null; entries: RuEntryPart[] }> = [];
  const sorted = [...entry.entries].sort((a, b) => ruEdRank(a.src) - ruEdRank(b.src));
  const etymStress = new Map<string, string>();
  for (const e of sorted) {
    if (!e.etymKey || !e.stressed) continue;
    if (!etymStress.has(e.etymKey)) etymStress.set(e.etymKey, e.stressed);
  }
  for (const e of sorted.filter((x) => x.etymKey)) {
    const eff = e.stressed ?? etymStress.get(e.etymKey as string) ?? null;
    const key = `${e.etymKey}|${e.pos}|${eff ?? ''}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.entries.push(e);
    else groups.push({ key, pos: e.pos, etymKey: e.etymKey ?? null, entries: [e] });
  }
  const unmapped = sorted.filter((x) => !x.etymKey);
  for (const e of unmapped.filter((x) => x.stressed)) {
    const key = `|${e.pos}|${e.stressed}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.entries.push(e); else groups.push({ key, pos: e.pos, etymKey: null, entries: [e] });
  }
  for (const e of unmapped.filter((x) => !x.stressed)) {
    const same = groups.filter((x) => x.pos === e.pos && x.etymKey === null);
    const g = same.length === 1 ? same[0] : groups.find((x) => x.key === `|${e.pos}|`);
    if (g) g.entries.push(e); else groups.push({ key: `|${e.pos}|`, pos: e.pos, etymKey: null, entries: [e] });
  }
  // 多支词源按 en 编号排序，未映射的排最后
  const etymOrderOf = (k: string | null) => {
    if (!k) return 9999;
    const m = /:(\d+)$/.exec(k);
    return m ? Number(m[1]) : 9998;
  };
  const sensesOf = (ids: Set<number>) => entry.senses.filter((s) => ids.has(s.entryId));
  // 每支只选一个来源版的主正文（按 ruEdRank 排序后取第一条去重文本）
  const etymOf = (g: { etymKey: string | null; entries: RuEntryPart[] }) => {
    const etymIds = g.etymKey
      ? new Set(entry.entries.filter((e) => e.etymKey === g.etymKey).map((e) => e.id))
      : new Set(g.entries.map((e) => e.id));
    const seen = new Set<string>();
    return entry.etymologies.filter((y) => etymIds.has(y.entryId) && !!(y.text ?? '').trim())
      .sort((a, b) => ruEdRank(a.src) - ruEdRank(b.src))
      .filter((y) => (seen.has(y.text) ? false : (seen.add(y.text), true)))
      .slice(0, 1);
  };
  groups.sort((a, b) => etymOrderOf(a.etymKey) - etymOrderOf(b.etymKey));
  // 跨版映射会把 en 骨架里「0 义项、也没有词源正文」的空词号也建成组 （全库 11,536 个 en 词号）
  //   有义项时只保留真有义项、或真有词源正文的组；整页无义项时同样丢掉空组（无义项页不再印空词性组）。
  const ruGroups = groups.filter((g) => sensesOf(new Set(g.entries.map((e) => e.id))).length > 0 || etymOf(g).length > 0);
  // 2026-12-30：按词源支合并成 run —— 同一支跨多个词性组只印一次标题/正文/分支符（对齐其余九门）。
  type RuRun = { key: string | null; groups: Array<{ g: typeof ruGroups[number]; gi: number }>; count: number; etyms: ReturnType<typeof etymOf> };
  const ruRuns: RuRun[] = [];
  ruGroups.forEach((g, gi) => {
    let run = ruRuns[ruRuns.length - 1];
    if (!run || run.key !== g.etymKey) {
      run = { key: g.etymKey, groups: [], count: 0, etyms: [] };
      ruRuns.push(run);
    }
    run.groups.push({ g, gi });
  });
  for (const run of ruRuns) {
    const entries = run.groups.flatMap(({ g }) => g.entries);
    // 已知支取该键全部 entry（含 en 骨架里的同支）；未映射支取本支所有 entry
    const etymIds = run.key
      ? new Set(entry.entries.filter((e) => e.etymKey === run.key).map((e) => e.id))
      : new Set(entries.map((e) => e.id));
    const seen = new Set<string>();
    run.etyms = entry.etymologies.filter((y) => etymIds.has(y.entryId) && !!(y.text ?? '').trim())
      .sort((a, b) => ruEdRank(a.src) - ruEdRank(b.src))
      .filter((y) => (seen.has(y.text) ? false : (seen.add(y.text), true)))
      .slice(0, 1);
    run.count = run.groups.reduce((acc, { g }) =>
      acc + ruFoldSenses(sensesOf(new Set(g.entries.map((e) => e.id)))).length, 0);
  }
  const ruEtymKeys = [...new Set(ruRuns.map((r) => r.key).filter((k): k is string => !!k))];
  // ② 指针：去重、中文优先（三语方针下中文对读者最有用）
  const ptrSeen = new Set<string>();
  const pointers = [...entry.pointers]
    .sort((a, b) => (a.lang === 'zh' ? -1 : a.lang === 'ru' ? 1 : 0) - (b.lang === 'zh' ? -1 : b.lang === 'ru' ? 1 : 0))
    .filter((p) => { const k = `${p.target}\u0000${p.ptrTags.length ? ruTagLabel(p.ptrTags) : p.ptrZh ?? p.text}`; if (ptrSeen.has(k)) return false; ptrSeen.add(k); return true; });
  const audioSeen = new Set<string>();
  const audios = entry.audios.filter((a) => (audioSeen.has(a.commonsKey) ? false : (audioSeen.add(a.commonsKey), true)));
  const ruNoEtym = entry.senses.length > 0 && !entry.etymologies.some((y) => !!(y.text ?? '').trim());
  const ruTotalSenses = ruGroups.reduce((acc, g) => {
    const ids = new Set(g.entries.map((e) => e.id));
    return acc + ruFoldSenses(sensesOf(ids)).length;
  }, 0);
  const ruUnlabeledCount = ruRuns.find((r) => r.key === null)?.count ?? 0;
  const ruNumbered = ruEtymKeys.length > 1 || (ruEtymKeys.length >= 1 && ruRuns.some((r) => r.key === null));
  const ruEtymologySummary = (() => {
    const n = ruTotalSenses;
    if (ruNoEtym) return `共 ${n} 条`;
    const parts = ruRuns.filter((r) => r.key !== null).map((r) => ({ key: r.key as string, count: r.count }));
    const tail = ruUnlabeledCount > 0 && parts.length > 0
      ? <> · 词源 <span className="etym-hash">？</span> {ruUnlabeledCount}</> : null;
    if (parts.length <= 1 && !tail) return `共 ${n} 条`;
    if (parts.length <= 3) {
      return (
        <>
          共 {n} 条 ·{' '}
          {parts.map((p, i) => (
            <Fragment key={p.key}>
              {i > 0 ? ' · ' : ''}
              {etymLabel(ruEtymKeys.indexOf(p.key) + 1)} {p.count}
            </Fragment>
          ))}
          {tail}
        </>
      );
    }
    return <>共 {n} 条 · {parts.length} 支词源{tail}</>;
  })();
  // 词形：整页一个 WordFormsSection（不再按义项组各印一份）
  const ruInflBy = new Map<number, RuInfl[]>();
  const ruEntryIds = new Set(entry.entries.map((e) => e.id));
  for (const r of entry.inflections) if (ruEntryIds.has(r.entryId)) {
    const a = ruInflBy.get(r.entryId); if (a) a.push(r); else ruInflBy.set(r.entryId, [r]);
  }
  const ruInflN = new Set([...ruInflBy.values()].flat().map((r) => `${r.tags.join('|')}\u0000${r.stressed || r.form}`)).size;
  // 非词元页（词形页）的读音统一在词头下单独一行（胶囊），不与组头重音拼写并排（R21）
  const ruPronSeen = new Set<string>();
  const ruAllProns = entry.pronunciations.filter((p) => p.entryId !== null && ruEntryIds.has(p.entryId))
    .filter((p) => { const k = `${p.ipa}|${p.dialect}`; if (ruPronSeen.has(k)) return false; ruPronSeen.add(k); return true; });
  // 2026-12-30 美化：词条级例句/关系集中到释义之后（标准块序 词形→搭配→其他例句→词汇关系）；
  //   义项级例句/关系仍按 sense_id 分给各义项。
  const handIds = new Set(entry.entries.map((e) => e.id));
  const exBySense = new Map<number, RuExample[]>();
  const ruEntryExamples: RuExample[] = [];
  for (const x of entry.examples) {
    if (!handIds.has(x.entryId)) continue;
    if ((x.tags ?? '').split('|').includes('collocation')) continue;
    if (x.senseId === null) ruEntryExamples.push(x);
    else { const a = exBySense.get(x.senseId); if (a) a.push(x); else exBySense.set(x.senseId, [x]); }
  }
  const relSense = new Map<number, RuRelation[]>();
  const ruEntryRelsAll: RuRelation[] = [];
  for (const r of entry.relations) {
    if (!handIds.has(r.entryId)) continue;
    if (r.kind === 'proverb') continue;
    if (r.senseId === null) ruEntryRelsAll.push(r);
    else { const a = relSense.get(r.senseId); if (a) a.push(r); else relSense.set(r.senseId, [r]); }
  }
  const relKey = (r: RuRelation) => `${r.kind}|${r.target.normalize('NFD').replace(/[\u0300\u0301]/g, '').normalize('NFC')}`;
  const inSenseAll = new Set([...relSense.values()].flat().map(relKey));
  const ruEntryOwnRels = ruEntryRelsAll.filter((r) => !inSenseAll.has(relKey(r)));
  const ruGroupSenses = ruGroups.map((g) => ({ senses: sensesOf(new Set(g.entries.map((e) => e.id))) }));
  const jumpToSense = useSenseJump(ruGroupSenses, setOpenGroups);

  const renderRuGroup = (g: typeof ruGroups[number], gi: number) => {
    const ids = new Set(g.entries.map((e) => e.id));
    const senses = sensesOf(ids).sort((a, b) => {
      const ea = g.entries.find((e) => e.id === a.entryId)!; const eb = g.entries.find((e) => e.id === b.entryId)!;
      return ruEdRank(ea.src) - ruEdRank(eb.src) || a.entryId - b.entryId || a.rank - b.rank;
    });
    const stressed = [...new Set(g.entries.flatMap((e) => (e.stressVariants.length ? e.stressVariants : e.stressed ? [e.stressed] : [])))];
    const aspects = [...new Set(g.entries.map((e) => e.aspect).filter(Boolean))] as string[];
    const genders = [...new Set(g.entries.map((e) => e.gender).filter(Boolean))] as string[];
    const prons = [...new Map(entry.pronunciations.filter((p) => p.entryId !== null && ids.has(p.entryId))
      .map((p) => [`${p.ipa}|${p.dialect}`, p])).values()];
    const foldedSenses = ruFoldSenses(senses);
    const gCls = (x: string) => ({ masculine: 'g-m', feminine: 'g-f', neuter: 'g-n', common: 'g-mf' }[x] ?? 'g-n');
    return (
      <div key={g.key} className="pos-group">
        <div className="ru-pos-row">
          <div className="pos-group-label">{ruPosLabel(g.pos)}</div>
          {genders.length + aspects.length > 0 && (
            <span className="sense-chips">
              {genders.map((x) => <span key={x} className={`sense-chip g ${gCls(x)}`}>{RU_GENDER_LABELS[x] ?? x}</span>)}
              {aspects.map((x) => <span key={x} className="sense-chip gram">{RU_ASPECT_LABELS[x] ?? x}</span>)}
            </span>
          )}
          {stressed.length > 0 ? <span className="ru-stressed">{stressed.join(' ／ ')}</span> : null}
          {entry.isLemma && prons.length > 0 ? (
            <RuPronCapsules prons={prons} canSpeak={canSpeak}
              onSpeak={() => speak(entry.word, speakLocale)} />
          ) : null}
        </div>
        {senses.length > 0 && (() => {
          const folded = foldedSenses;
          const shown = (openGroups[gi] || expandAll()) ? folded : folded.slice(0, SENSE_PREVIEW);
          return (
            <ol className="sense-list">
              {shown.map(({ sense: s, merged }) => {
                const all = [s, ...merged];
                // 中文：同一串只印一次；**任一版是源头给的就不标「机翻」**（两个独立来源说的是同一个意思）
                const zhMap = new Map<string, boolean>();
                for (const x of all.flatMap((m) => m.glosses).filter((x) => x.lang === 'zh')) zhMap.set(x.text, (zhMap.get(x.text) ?? true) && x.model);
                const zh = [...zhMap].map(([text, model]) => ({ text, model }));
                const origSeen = new Set<string>();
                const orig = all.flatMap((m) => m.glosses).filter((x) => x.lang !== 'zh')
                  .filter((x) => (origSeen.has(x.text) ? false : (origSeen.add(x.text), true)));
                const tagSeen = new Set<string>();
                const tags = all.flatMap((m) => m.tags).filter((t) => { const k = `${t.kind}|${t.value}`; return tagSeen.has(k) ? false : (tagSeen.add(k), true); });
                // 2026-12-31 五桶对齐（kind = register/usage/region/grammar/topic）
                const tagZh = (kind: string, v: string): string | null => {
                  if (RU_USAGE_UNPRINTED.has(v)) return null;
                  if (kind === 'topic') return RU_TOPIC_LABELS[v] ?? TOPIC_LABELS[v] ?? null;
                  if (kind === 'grammar') return RU_GRAMMAR_LABELS[v] ?? RU_USAGE_LABELS[v] ?? null;
                  return RU_USAGE_LABELS[v] ?? null;
                };
                const byKind = (k: string) => tags.filter((t) => t.kind === k)
                  .map((t) => tagZh(k, t.value)).filter(Boolean) as string[];
                const registers = byKind('register');
                const usages = byKind('usage');
                const regions = byKind('region');
                const gramVals = tags.filter((t) => t.kind === 'grammar').map((t) => t.value);
                // 成对互斥标签走一颗合并胶囊（与 es 的「及物/不及物」同规则）
                const dualPairs: Array<[string, string, string]> = [
                  ['transitive', 'intransitive', TRANS_LABELS.ti],
                  ['perfective', 'imperfective', RU_ASPECT_LABELS.biaspectual],
                  ['singular', 'plural', `${RU_GRAMMAR_LABELS.singular}/${RU_GRAMMAR_LABELS.plural}`],
                  ['countable', 'uncountable', `${RU_GRAMMAR_LABELS.countable}/${RU_GRAMMAR_LABELS.uncountable}`],
                ].filter(([a, b]) => gramVals.includes(a) && gramVals.includes(b))
                  .map(([a, b, text]) => [a, b, text] as [string, string, string]);
                const dualDone = new Set<string>();
                const gram = gramVals.flatMap((v) => {
                  const pair = dualPairs.find(([a, b]) => v === a || v === b);
                  if (pair) {
                    if (dualDone.has(pair[0])) return [];
                    dualDone.add(pair[0]);
                    return [pair[2]];
                  }
                  const zh = tagZh('grammar', v);
                  return zh ? [zh] : [];
                }) as string[];
                const topics = mostSpecificTopics(tags.filter((t) => t.kind === 'topic').map((t) => t.value))
                  .map((v) => tagZh('topic', v)).filter(Boolean) as string[];
                const senseChips = [
                  ...topics.map((text) => ({ cls: 'top', text })),
                  ...gram.map((text) => ({ cls: 'gram', text })),
                  ...regions.map((text) => ({ cls: 'reg', text })),
                  ...registers.map((text) => ({ cls: 'lex', text })),
                  ...usages.map((text) => ({ cls: 'use', text })),
                ];
                const rels = all.flatMap((m) => relSense.get(m.id) ?? []);
                const exs = all.flatMap((m) => exBySense.get(m.id) ?? []);
                const srcs = merged.length > 0
                  ? [...new Set(all.map((m) => g.entries.find((e) => e.id === m.entryId)?.src ?? ''))].filter(Boolean)
                  : [];
                return (
                  <li key={s.id} className="sense-item" id={`sense-${s.id}`}>
                    <div className="sense-zh">
                      {zh.map((x, i) => (
                        <Fragment key={x.text}>
                          {i > 0 ? ' ／ ' : null}
                          <RuTilde text={x.text} word={entry.word} />
                        </Fragment>
                      ))}
                      {senseChips.length > 0 && (
                        <span className="sense-chips">
                          {senseChips.map((c, i) => <span key={`${c.cls}-${c.text}-${i}`} className={`sense-chip ${c.cls}`}>{c.text}</span>)}
                        </span>
                      )}
                    </div>
                    {orig.map((x) => (
                      <ClampText key={x.text} className={`sense-src ${x.lang === 'ru' ? 'ru-gloss-ru' : 'ru-gloss-en'}`}
                        lang={x.lang} toggleClass="clamp-toggle-src">
                        <span className="sense-src-lang">{x.lang.toUpperCase()}</span><WikiText text={x.text} />
                      </ClampText>
                    ))}
                    {srcs.length > 0 ? <span className="ru-src ru-sense-srcs">{srcs.map((x) => RU_EDITION_LABELS[x] ?? x).join(' · ')}</span> : null}
                    {/* 关系在例句之前 —— 十门共同的块序（`contract-check-layout.tsx`）。 */}
                    {rels.length > 0 ? <RuRelations rels={rels} onWord={onWord} /> : null}
                    <RuExamples items={exs} word={entry.word} />
                  </li>
                );
              })}
              {folded.length > SENSE_PREVIEW && (
                <li className="sense-more-row">
                  {!expandAll() && !openGroups[gi] && (
                    <span className="sense-more-num">{SENSE_PREVIEW + 1}.</span>
                  )}
                  <button className="rel-more sense-more-btn" type="button"
                          onClick={() => setOpenGroups((v) => ({ ...v, [gi]: !v[gi] }))}>
                    {!expandAll() && openGroups[gi] ? '收起' : `…展开剩余 ${folded.length - SENSE_PREVIEW} 条义项`}
                  </button>
                </li>
              )}
            </ol>
          );
        })()}
      </div>
    );
  };

  return (
    <article className="entry-detail ru-entry">
      <header className="entry-header ru-head">
        <h2 className="entry-word">{entry.word}</h2>
        {entry.homographs.length > 0 ? (
          <span className="ru-homographs">
            同拼写：{entry.homographs.map((h) => (
              <button key={h.id} type="button" className="ru-link" onClick={() => onWord(h.word)}>{h.word}</button>))}
          </span>
        ) : null}
        {/* R30：只差 ё/е 的是**另一个词**（все／всё），印成「你可能找的是」，不合并 */}
        {entry.yoVariants.length > 0 ? (
          <span className="ru-homographs">
            ё/е 写法不同的词：{entry.yoVariants.map((h) => (
              <button key={h.id} type="button" className="ru-link" onClick={() => onWord(h.word)}>{h.word}</button>))}
          </span>
        ) : null}
      </header>
      {!entry.isLemma && ruAllProns.length > 0 && (
        <div className="ru-prons">
          <RuPronCapsules prons={ruAllProns} canSpeak={canSpeak}
            onSpeak={() => speak(entry.word, speakLocale)} />
        </div>
      )}
      {entry.foldedFrom ? (
        <p className="ru-folded">没有「{entry.foldedFrom}」这个写法，按 ё 的写法找到 <b>{entry.word}</b>（俄语日常书写常把 ё 写成 е）</p>
      ) : null}

      {/* 🔴 2026-11-24：从浏览器原生 `<audio controls>` 换成共用的 `HumanAudioRow`。
          八门（en/es/it/fr/pt/de/ja/ko）早就用它，ru 是漏抄的第二门（另一门是 vi）：
          原生播放器**无法跟随主题、手机上和页面其他控件完全两套外观**，而且
          死链是静默变哑 —— 共用件带「失效 → 回退 TTS」。
          ⚠️ ru 的 `audio` 表**没有录音人/地区列**（17,552 条是 Commons 的 `Ru-<词>.ogg`），
            所以标签只能如实写「未标注」/「录音 N」；不拿文件名猜录音人
            （只有 11 条 Lingua Libre 名字里带人，猜出来也覆盖不了）。
          ⚠️ `entry.audios` 已按 commonsKey 去重（见上方 `audioSeen`），这里不再重复。 */}
      {audios.length > 0 && (
        <HumanAudioRow
          audios={audios.map((a) => ({
            file: a.commonsKey, url: a.url, speaker: null, region: null, regionSrc: null,
          }))}
          word={entry.word}
          fallback={() => speak(entry.word, speakLocale)}
          regionLabel={(r) => r}
        />
      )}

      {ruGroups.length > 0 && (() => {
        const ruMulti = !ruNoEtym && ruRuns.length > 1;
        return (
        <section className={`entry-section entry-senses ru-senses-section${ruMulti ? ' multi-etym' : ''}`}>
          <h3>释义<span className="section-count">（{ruEtymologySummary}）</span>
            {entry.senses.length > 0 && (
              <>
                <button className="examples-toggle" type="button" aria-pressed={minimal}
                        onClick={() => setMinimal((v) => !v)}>
                  {minimal ? '全部信息' : '仅显示释义'}
                </button>
                <ExamplesToggle disabled={minimal} />
              </>
            )}
          </h3>
          {ruNoEtym ? (
            <div className="etym-group etym-group-labeled etym-group-end">
              <NoEtymologyBranch />
              {ruGroups.map((g, gi) => renderRuGroup(g, gi))}
            </div>
          ) : (
            ruRuns.map((run, ri) => {
              const isLast = ri === ruRuns.length - 1;
              const cls = `etym-group etym-group-labeled ${isLast ? 'etym-group-end' : 'etym-group-mid'}`;
              const isKnown = run.key !== null;
              const head = isKnown ? (
                ruNumbered ? (
                  <div className="etym-label">
                    {etymLabel(ruEtymKeys.indexOf(run.key as string) + 1)}
                    <span className="etym-count"> · {run.count} 条</span>
                  </div>
                ) : (
                  <div className="etym-title">词源{run.count > 0 ? <span className="etym-count"> · {run.count} 条</span> : null}</div>
                )
              ) : ruEtymKeys.length > 0 ? (
                <div className="etym-label etym-unlabeled">
                  词源 <span className="etym-hash">？</span>
                  <span className="etym-count"> · {run.count} 条</span>
                </div>
              ) : (
                <div className="etym-title">词源{run.count > 0 ? <span className="etym-count"> · {run.count} 条</span> : null}</div>
              );
              const body = run.etyms.length > 0
                ? run.etyms.map((y) => <RuEtymText key={`${y.src}-${y.etymNo}-${y.etymType ?? ''}`} src={y.src} text={y.text} etymType={y.etymType} />)
                : (run.key === null && ruEtymKeys.length > 0
                  ? <div className="etym-text etym-text-none etym-unlabeled">未标注词源</div>
                  : <div className="etym-text etym-text-none">暂无该支词源说明</div>);
              return (
                <div className={cls} key={run.key ?? '__unlabeled'}>
                  {head}
                  {body}
                  {run.count === 0 && <div className="etym-orphan-note">暂无对应义项</div>}
                  {run.groups.map(({ g, gi }) => renderRuGroup(g, gi))}
                </div>
              );
            })
          )}
        </section>
        );
      })()}
      {/* 2026-12-30 对齐其余九门：词形区是全页一个一级板块（排在释义之后）；
          逆向槽「所属词条/参见」= ru 的指针；>24 个形式默认收起（对齐 ja/ko）。 */}
      <WordFormsSection
        base={pointers.length > 0 ? (
          <div className="ru-pointers">
            {pointers.map((p) => (
              <span key={`${p.src}-${p.text}`} className="ru-pointer" title={`${RU_EDITION_LABELS[p.src] ?? p.src}：${p.text}`}>
                <span className="ru-pointer-text">{p.ptrTags.length > 0 ? ruTagLabel(p.ptrTags) : p.ptrZh ?? p.text}</span>
                {p.targetId !== null && p.target
                  ? <button type="button" className="rel-link ru-pointer-go" onClick={() => onWord(p.target as string)}>→ {p.target}</button>
                  : null}
              </span>
            ))}
          </div>
        ) : undefined}
        baseLabel={ruInflBy.size > 0 ? '所属词条' : '参见'}
        forms={ruInflBy.size > 0 ? (
          <details className="ru-infl" open={ruInflN <= 24}>
            <summary>共 {ruInflN} 个形式</summary>
            <RuInflection byEntry={[...ruInflBy.values()]} />
          </details>
        ) : undefined}
      />
      <PhraseSection items={entry.collocations ?? []} lang="ru" onPhrase={onPhrase}
        onJumpSense={jumpToSense} />
      {ruEntryExamples.length > 0 && (
        <section className="entry-section examples-section ru-examples-entry">
          <h3>{entry.senses.length > 0 ? '其他例句' : '例句'}</h3>
          <RuExamples items={ruEntryExamples} word={entry.word} />
        </section>
      )}
      {ruEntryOwnRels.length > 0 && (
        <section className="entry-section entry-relations ru-entry-relations">
          <h3>词汇关系</h3>
          <RuRelations rels={ruEntryOwnRels} onWord={onWord} allowAll />
        </section>
      )}
    </article>
  );
}

// ============================================================================
// B33②：「关于」页 —— 数据来源与许可
//
// ① 的来源**由服务层按数据库里的真实 src 算好**（`sourcesForWord`），前端不猜：
//    · ru `дом` 同时用到 ru/zh/en/pl/fr 五个语言版；
//    · en 门 242 万词条只有 ECDICT、没有任何维基来源；
//    · 变形词条的来源只在 `entry` 表上。
//    ⇒ 数据层留着（导出/核查用得上），但**不在词条页渲染**（2026-11-17 用户定，见 B33）。
//
// ② 的内容是 CC BY-SA 4.0 的署名义务：来源、加工方式、许可、贡献者。
//    维基媒体条款的署名方式二选一：链接到被复用的文章**或**链接到稳定的在线副本。
//    我们走第二种 ⇒ 这里必须列出 Wiktionary 项目主页（各语言版）。
//    ⚠️ 不写「数据来自维基词典，版权所有」这种含糊话 —— 许可要求的是
//       **署名 + 相同方式共享**，读者要能顺着链接找到原站点和许可原文。
// ============================================================================

export function AboutPanel({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="about-overlay" role="dialog" aria-modal="true"
         aria-labelledby="about-title" onClick={onClose}>
      <div className="about-panel" onClick={(e) => e.stopPropagation()}>
        <div className="about-head">
          <h2 className="about-title" id="about-title">关于突触词典</h2>
          <button className="about-close" onClick={onClose} type="button"
                  aria-label="关闭">×</button>
        </div>
        <div className="about-body">
          <section className="about-section">
            <h3 className="about-sec-title">数据来源</h3>
            <ul className="about-list">
              <li>词条、释义与例句主要来自
                <a href="https://www.wiktionary.org/" target="_blank" rel="noopener noreferrer">维基词典（Wiktionary）</a>，
                经由 <a href="https://kaikki.org/" target="_blank" rel="noopener noreferrer">kaikki.org</a>
                的离线抽取副本进入本词典。</li>
              <li>用到的语言版：
                <a href="https://en.wiktionary.org/" target="_blank" rel="noopener noreferrer">英语</a> ·
                <a href="https://de.wiktionary.org/" target="_blank" rel="noopener noreferrer">德语</a> ·
                <a href="https://fr.wiktionary.org/" target="_blank" rel="noopener noreferrer">法语</a> ·
                <a href="https://it.wiktionary.org/" target="_blank" rel="noopener noreferrer">意大利语</a> ·
                <a href="https://es.wiktionary.org/" target="_blank" rel="noopener noreferrer">西班牙语</a> ·
                <a href="https://pt.wiktionary.org/" target="_blank" rel="noopener noreferrer">葡萄牙语</a> ·
                <a href="https://ja.wiktionary.org/" target="_blank" rel="noopener noreferrer">日语</a> ·
                <a href="https://ko.wiktionary.org/" target="_blank" rel="noopener noreferrer">韩语</a> ·
                <a href="https://vi.wiktionary.org/" target="_blank" rel="noopener noreferrer">越南语</a> ·
                <a href="https://ru.wiktionary.org/" target="_blank" rel="noopener noreferrer">俄语</a> ·
                <a href="https://zh.wiktionary.org/" target="_blank" rel="noopener noreferrer">中文</a>
              </li>
              <li>英语词条的部分释义来自
                <a href="https://github.com/skywind3000/ECDICT" target="_blank" rel="noopener noreferrer">ECDICT</a>。</li>
              <li>发音录音来自 Wikimedia Commons；没有录音的词由本地语音合成。</li>
            </ul>
          </section>
          <section className="about-section">
            <h3 className="about-sec-title">我们做了什么</h3>
            <ul className="about-list">
              <li>对源头数据做了清洗、去重、合并与重新组织 —— 同一个词条可能汇总多个语言版的内容。</li>
              <li>中文释义与例句译文由机器翻译生成。</li>
              <li>频率、难度等信息由我们统计或标注。</li>
            </ul>
          </section>
          <section className="about-section">
            <h3 className="about-sec-title">许可与署名</h3>
            <ul className="about-list">
              <li>词典数据整体按
                <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
                许可提供；这包括我们基于维基词典数据加工、翻译产生的部分。</li>
              <li>维基词典内容由 Wikimedia 贡献者创作；kaikki.org 提供机器可读的抽取数据。</li>
              <li>ECDICT 是独立开源项目，按其自身许可提供。</li>
              <li>程序代码不受上述数据许可约束。</li>
            </ul>
          </section>
          <p className="about-foot">
            署名与许可统一在本页说明，词条页不再逐条标注。
          </p>
        </div>
      </div>
    </div>
  );
}
