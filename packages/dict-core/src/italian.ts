// ============================================================================
// 意大利语词典服务 —— 意语专属，自包含，不引用其它语种（不复用 KaikkiDictService）。
// 读 it/build.py 产出的意语专属 dict 表：把意语本质（助动词 aux、变位类 conj、
// 性别 gender、不规则/异性复数 plural·plural_gender、number_note）作为一等字段返回。
// IPA 已是标准音标（kaikki/规则G2P/豆包三级填充），原样透传，绝不做英语式 normalize。
// ============================================================================

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
// 词源键：**带来源的不透明键**，理由见 etym.ts（两套编号不是同一个命名空间）。
import { etymKeyOfEntry } from './etym.js';
// 词条级关系去重：义项下已经印过的，词条级不再印一遍（见 relations.ts）。
import { phraseParts, looseForms, phraseHeadword, type PhraseDetail } from './phrase.js';
import { dropDuplicatedAtSenseLevel } from './relations.js';
import { sourcesForWord, type SourceLink } from './sources.js';
import { isEmptyEntry } from './blank.js';

// API 列表项契约（与其它服务结构一致；结构化类型，无需跨语种 import）。
export type ItalianSearchItem = {
  id: number;
  word: string;
  brief: string | null;
  pos: string | null;
  /** 有值 ＝ 这条不是词头本身，是从别处反查到的；点击落到 `via.word` 的词条。 */
  via?: ItalianSearchVia;
};

export type ItalianSense = {
  /** 义项主键（`sense.id`）。2026-12-09：搭配→义项跳转要按它定位。 */
  id: number;
  /** 词源号（维基词典的 Etymology 1/2/3…）。没有就 null。
   *  ⭐ 展示层据此断组：**词性相同且词源相同**才合并 —— 否则两个同形异源的词
   *  会被并进同一个词性组（用户 2026-09-12 从 en 的 `gore` 问出来的）。 */
  etymKey: string | null;
  /** 这条义项自己的语义关系（近义/反义/上下位…）。2026-09-12 补。
   *  🔴 it 有 27,993 条可见关系挂在义项上，一直被当成词条级渲染 ⇒ **归属丢了**。
   *  词条级那一份现在只留 `sense_id` 为空的（外加挂在隐藏义项上的 5 条）。 */
  relations: ItalianRelationGroup[];
  en: string | null;        // 英文 gloss 锚点
  zh: string | null;        // 中文释义
  pos: string | null;       // 逐义项词性
  gender: string | null;    // 逐义项性别 m/f（双性名词 il radio 半径 vs la radio 收音机）
  regions: string[];        // 地区（Tuscany / dialectal …）
  registers: string[];      // 语域（literary / colloquial …）
  // 及物性等语法标签，源头原词（transitive / intransitive / impersonal …）。
  // 🔴 只在 entry.pos='verb' 时给：源头会把动词段的 transitive 串到同词形的名词义项上
  //    （`dare` 名词「借方」被标了 transitive），那 29 条数据层原样保留、这里不渲染。
  grammar: string[];
  // 该义项的助动词。单助动词词条 = 词条级的值；双助动词词条 = 逐义项确定性推导的值，
  // 推导不出来时为 'both'（展示成「avere / essere」）。
  aux: string | null;
  // 意大利语版自己写的**单语定义**（`informatica` → "disciplina scientifica e tecnica che…"）。
  // 只在能确定性 1:1 对上的义项上有值（阶段 1.5 提升了 23,523 条）；对不上的约 6 万条
  // 留在证据层 `sense_src(sense_id IS NULL)`，**不在这里露出** —— 未对齐的释义与出版义项
  // 并列展示会让用户先要理解「它不是上面那条的对应项」，认知负担大于收益。
  it: string | null;
  // 该义项是「指向另一个词」的关系条目时（异体/缩写/误拼），这里给目标词的中文释义。
  // 🔴 **跟随指针读取，不在库里复制** —— 目标词的释义改了这里自动跟着变。
  altOf: { target: string; zh: string | null }[];
  // 挂在这条义项上的例句（`example.sense_id`，14,895 条挂上了）。
  // 挂不上义项的那 23,249 条走 `ItalianEntry.examples`，摆在词条末尾，不硬塞进某条义项。
  examples: ItalianExample[];
  // 这条义项属于哪个词条（`sense.entry_id`）。**同一个词形可以有好几个词条**：
  // `ancora` = 副词「还」+ 名词「锚」+ 动词；`braccio` = 名词「手臂」+ 动词 bracciare 的变位。
  // 展示层按它分组，才能把「这个读音属于哪一组义项」说清楚。NULL = 无 dump 来源。
  entryId: number | null;
  // 所属词条的词性（`entry.pos`，长写法 noun/verb/…）。
  // 🔴 与 `pos`（`sense.pos`，短写法且可能为空）不同源，别混用：`dei` 的两条
  //    alt_of 义项 `sense.pos` 是 NULL，只有这一列能说明它们属于动词/名词词条。
  entryPos: string | null;
};

// 一条搜索结果**不是词头本身**时，说明它是从哪儿反查到的。2026-09-12。
// 目前只有一种：`collocation`（搭配 / 固定短语）。
// `src` 是那条搭配的出处（`llm:doubao` / `kaikki:*`），展示层据此标「机器生成」。
export type ItalianSearchVia = { word: string; kind: 'collocation'; src: string | null };

export type ItalianPhrase = {
  text: string; zh: string | null; src: string | null;
  /** 2026-12-11 P2：固定表达类型（页面按它分三组）。 */
  kind: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  /** 挂在哪条义项上（A/B 有；C 与 LLM 行为 null）。 */
  senseId: number | null;
  /** 本语言的原文定义。**只有 kaikki 子条目那 303 条有**（平均 106 字符）——
   *  它们是从维基词典的子条目搬来的，带着人家写的意语释义。
   *  🔴 2026-09-12 之前服务层压根没 SELECT 它，页面上一个字都没显示过。 */
  srcText: string | null;
};

// 一个复数形。`gender` 只在**与词头性别不同**时有值（异性复数 metaplasmic）——
// 相同就不是异性复数，写上去等于渲染一个并不存在的性别变化。
export type ItalianPlural = { form: string; gender: string | null };

// 一条读音。**来自 `pronunciation` 表，不再是 `dict.ipa` 那一列**（阶段 8 切换）。
// 一个词形可以有多条：`ancora` 名词「锚」ˈaŋkora / 副词「还」aŋˈkora 是真的两个读音，
// 全库 99,048 个词形有 ≥2 条。
export type ItalianReading = {
  ipa: string;              // 裸存，展示层统一加 /.../（六语种约定）
  notation: string;         // phonemic | narrow（严式只有 826 行，展示成 […]）
  src: string;              // 谁背书了这个读音（en/it/fr 版 · 规则派生 · unknown）
  isPrimary: boolean;       // 默认展示的那条（trust_rank 选出来的）
  // 这个读音属于**哪几个**词条。空数组 = 该词形各词条共用（或源头没说）。
  // `subito` 的两个读音各挂一个词条：ˈsubito 副词「立刻」/ suˈbito 动词「遭受了」。
  //
  // 🔴 2026-08-19 从单个 `entryId` 改成数组，读的是 `pronunciation_entry` 关联表。
  //    单个可空外键表达不了「一个读音属于哪几个词条」：`pesca` 的 /ˈpɛska/ 在源头里
  //    同时挂在 noun:1 和 adj:1 下，按「唯一才写」的老规矩只能落 NULL ⇒ **区分力全丢**。
  //    换成关联表之后收回了 21,666 个词形的归属（其中 18,121 条读音是多归属的）。
  entryIds: number[];
};

// 真人录音（Wikimedia Commons）。方针④三级兜底的**第一级**，9,404 个词形有。
// **只存 URL 不存字节**（与 es 同一判断：单条 mp3 约 24 KB，全量塞进库会让 dbtool
// 每次写库前的全文件备份跟着膨胀，而九成九的文件一辈子不会被请求）。
export type ItalianAudio = {
  file: string;             // Commons 文件名 = 这条录音的身份
  url: string;              // mp3（浏览器兼容性最好的那个）
  ogg: string | null;       // 备用格式，mp3 转码失败时用
  speaker: string | null;
  region: string | null;    // 🔴 **法语原值**（`Monopoli (Italie)`），中文映射在展示层
};

// 例句。38,144 条，**中文 100%**（阶段 5 全量翻译）。
export type ItalianExample = {
  text: string;             // 意语原句
  zh: string | null;
  en: string | null;        // 源自带的英文译文（英文版有，其余版没有）
  ref: string | null;       // 文献出处
  tags: string | null;      // B31：源头例句标签（`|` 分隔，受控值域见 it/pipeline/example_tags.py）
};

// 语义关系。一个词最多 763 条（`piante`），**不截断**：`targets` 就是全部。
// 🔴 2026-09-13 删掉了 `total` 字段（原来配合 `REL_CAP=12` 报「共 N 个」）。
//    删它不是顺手：留着 `total`，"截断"这件事在类型上就还说得出来，
//    迟早有人把 `slice` 加回去（`[[lesson-must-become-mechanism]]`：
//    交付物是一道会自己响的闸，不是一句注释）。
export type ItalianRelationGroup = {
  kind: string;             // synonym / antonym / hypernym / …（REL_LABELS 映射）
  targets: { word: string; linkable: boolean }[];   // linkable=false 的不做成链接
};

// 工具合成发音（Piper），方针④三级兜底「真人 > 工具生成 > 浏览器 TTS」的**中间那级**。
// 真人录音只覆盖 9,404 个词形（词头的 5.5%），这一级把有频次的 197,445 个词形补齐；
// 两级都没有才落到浏览器 TTS。
export type ItalianTts = {
  url: string;                 // /api/audio/it/<xx>/<sha1>.m4a
  voice: string;               // 音色名，仅用于展示与排查
};

// 🔴 与 `it/pipeline/gen_tts.py` 的 `digest()` **逐字节一致**：sha1(`词|音色`)。
//    差一个字节，前端就永远 existsSync 失败、**静默**全部降级到浏览器 TTS ——
//    不报错、不 404，只是所有词突然都"没有合成音"。
//    ⇒ `it/probes/tts_contract.ts` 拿清单逐条比对两端，别靠"看着一样"。
// ⚠️ 意语只有一个音色：不像 es 要分半岛/拉美（那是 θ 与 s 的真差别），
//    意语的地区差是零散方言（Milan/Romanesco，全库约 600 条），不做地区分叉（A58）。
const TTS_VOICES: Array<{ tag: string; voice: string }> = [
  { tag: 'it', voice: 'it_IT-paola-medium' },   // 换音色要同步改这里与 gen_tts.py 的 VOICES
];

// 变位形式指向的原形（连同词义与本质字段，供变位页内联展示）。
export type ItalianBase = {
  word: string;
  pos: string | null;
  ipa: string | null;
  aux: string | null;
  gender: string | null;
  senses: ItalianSense[];
};

export type ItalianEntry = {
  /**
   * 我们**抽过哪些维基版**的词源正文（2026-09-14）。
   * 🔴 展示层靠它分清两件完全不同的事：
   *     这一版抽过、源头确实没写  ⇒ 照实说「源头未给出」
   *     这一版**我们还没抽**      ⇒ **闭嘴**，一个字都不说
   *    把后者说成前者，就是把「我们没做」说成「源头没有」——造假，比缺更伤权威。
   * ⚠️ it/fr/pt 的义项来自 2–4 个维基版，而 `paths.KK` 只是英文版切片 ⇒
   *    这个数组现在只有一项，等别的版也抽了才会变长。
   */
  etymologyEditions: string[];
  /**
   * 词源正文（2026-09-14）。键是义项上那把**不透明** `etymKey`，值是**源头原文全文**。
   * 🔴 端全文，不端切好的第一句：用户 2026-09-14「线上只放 sqlite，我想看全部信息时能查看」
   *    ⇒ 数据层永远给全的，「只印第一句」是展示层拿 `etymologyBrief()` 自己切的。
   * ⚠️ 键 ＝ `${edition}:${etym_no}`，`edition` 入库时就按展示层会用的前缀写好了。
   * ⚠️ 只有**已抽过的版**会出现在这里。没抽过的版查不到 ⇒ 展示层必须闭嘴，
   *    不许说「源头未给出」（那是把"我们没做"说成"源头没有"）。
   */
  etymologyTexts: Record<string, string>;
  lang: 'it';
  id: number;
  word: string;
  /** 这一页的数据来自哪些外部来源（B33①）。见 sources.ts。 */
  sources: SourceLink[];
  /** 数据层全空（见 blank.ts）：页面明说「暂无可发布的释义」，不给空白页。 */
  blank: boolean;
  // 默认展示的读音（= `readings` 里 isPrimary 那条）。
  // 🔴 2026-08-18 阶段 8：来源从 `dict.ipa` 列换成 `pronunciation` 表。
  //    影响面实测：**513,775 个词形从「没有音标」变成有**（列只填过 588,280 个，
  //    表覆盖 1,102,055 个），另有 22,908 个词形显示的读音会变
  //    （`Gabon` ˈɡa.bon → ɡaˈbɔn，绝大多数是修对了 —— 列里 73.4% 是我们自己 G2P 算的，
  //     表里按 en > it > fr > 规则 的可信度重选了默认值）。
  ipa: string | null;
  readings: ItalianReading[];   // 全部读音，含 ipa 那条
  pos: string | null;
  isLemma: boolean;
  // —— 意语本质（一等字段）——
  aux: string | null;           // avere / essere / both（复合时态助动词）
  conj: string | null;          // 1 / 2 / 3 / 3isc（变位类）
  transitivity: string | null;  // t / i / ti
  pronominal: boolean;          // 反身/代词式/procomplementare
  gender: string | null;        // m / f / mf
  plural: string | null;        // 不规则复数形（单值，兼容字段）
  pluralGender: string | null;  // 异性复数（braccio→braccia 记 f）
  // 🔴 **全部复数形**，2026-08-19 加。`plural` 是单列，装不下意语的双复数：
  //    `braccio` → `braccia`（阴，人的手臂）/ `bracci`（阳，器物的臂），
  //    源头（it 版拆两条名词、en 版两条 plural of braccio 各带性别）说得很清楚，
  //    全库 **1,833 个词**是这样。多值落行不落列（A20），行早就在 `inflection` 里
  //    （1,730 个词的全部复数形都齐），这里只是把它读出来。
  plurals: ItalianPlural[];
  numberNote: string | null;    // invariable / plural-only / uncountable
  level: string | null;         // CEFR 难度等级 A1-C2（豆包填）
  // —— 释义与关联 ——
  senses: ItalianSense[];
  collocations: ItalianPhrase[];
  baseForms: string[];          // 变位 → 原形（exchange "0:原形"）
  bases: ItalianBase[];         // 原形词连同词义（服务端解析，供内联展示）
  audios: ItalianAudio[];       // 真人录音（方针④第一级）
  examples: ItalianExample[];   // 挂不上具体义项的例句（挂得上的在 sense.examples 里）
  relations: ItalianRelationGroup[];   // 近义/反义/上下位…
  tts: ItalianTts[];            // 工具合成音（没有就空数组，前端落到浏览器 TTS）
  inflNotes: string[];          // 该词形语法说明（infl 列）
  /** 2026-12-04（it 美化）：同一批说明的**结构化**形态（原形 + 标签），
   *  供「词形 → 变位形式」渲染成 `原形（标签）`、原形可点 —— 与 es 的
   *  `inflItems` 同形。`inflNotes` 保留给「有语法说明才是变位」这条判据用。 */
  inflItems: Array<{ base: string | null; label: string }>;
  // 🔴 2026-08-21：**有可见义项**的词条覆盖了哪几种词性（`entry.pos` 去重）。
  //    词头徽标（性/复数/助动词）取自 `dict` 行，那是**词形级**的汇总；这一列
  //    只有一个值时归属才明确，≥2 时属性只对其中一个词条成立、顶在词头就是错的
  //    （`la` 显示「阳性」是名词「音名拉」的性，`di` 显示「阴性」，`anche` 显示「阴性」）。
  //    ⚠️ 判据只数**有可见义项**的词条：`acqua` 的 verb 词条（`acquare` 的变位形）
  //    一条义项都没有，它的「阴性 复数 acque」是对的，不能因此被藏。
  posWithSenses: string[];
  // 🔴 2026-08-21：这些原形与本词形是**自反关系**（`inflection.tags` 含 reflexive），
  //    不是「碰巧同形的另一个词」。变位区块的开场白要据此分叉 ——
  //    `sentirsi` **就是** `sentire` 的自反形式，说它「与上面的释义不是同一个词」是错的；
  //    而 `braccio`（名词「手臂」+ 动词 `bracciare` 的变位）那句话是对的。全库 1,418 行。
  reflexiveOf: string[];
};

// 2026-08-12 v2 结构迁移（docs/SCHEMA.md）：`definition` / `translation` / `meta` /
// `collocation` 四列已从 dict 迁出到 sense / sense_gloss / sense_tag / collocation 表，
// `example` / `flag` 两列（0 行死数据）已删。本类型只留 dict 上仍在的词级列。
type ItRow = {
  id: number;
  word: string;
  ipa: string | null;
  pos: string | null;
  is_lemma: number;
  aux: string | null;
  conj: string | null;
  transitivity: string | null;
  pronominal: number | null;
  gender: string | null;
  plural: string | null;
  plural_gender: string | null;
  number_note: string | null;
  level: string | null;
  infl: string | null;
  exchange: string | null;
};

// kaikki/维基 IPA → 意大利本土词典标准（显示层规范化，与英语 normalizePronunciation 同一定位）。
// DB 内存的是精确的维基式源 IPA（含连结弧/音节点/双写长辅音）；对外读取时统一转本土写法：
//   ① 去连结弧 t͡ʃ→tʃ  ② 固有长辅音 ʎ/ɲ/ʃ 元音间恒长 → 单写（不双写不加 ː）
//   ③ 真双辅音(双写字母)→ 长音符 ː（gatto ˈɡatːo；塞擦音 braccio ˈbratːtʃo=闭塞tː+释放tʃ）
//   ④ 去音节点  ⑤ 开/闭元音 ɛ/ɔ 保留
// 例：/ˈbrat.t͡ʃo/→/ˈbratːtʃo/、/ˈfiʎ.ʎo/→/ˈfiʎo/、/adˈd͡zɔ.to/→/aˈdːdzɔto/
function normalizeItalianIpa(ipa: string | null): string | null {
  if (!ipa) return ipa;
  const s = ipa.trim();
  let inner = s.startsWith('/') && s.endsWith('/') ? s.slice(1, -1) : s;
  inner = inner.replace(/͡/g, '');                     // ① 去连结弧
  // ② 固有长 ʎ ɲ ʃ（先处理，免得被当普通双辅音加 ː）
  inner = inner.replace(/([ʎɲʃ])ˈ\1/gu, 'ˈ$1');            // 跨重音
  inner = inner.replace(/([ʎɲʃ])[.ˌ]\1/gu, '$1');          // 跨点/次重音
  // ③a 塞擦音长音：塞音 + 边界 + 塞擦音 → 塞音ː + 塞擦音（跨重音时重音移到长辅音前）
  inner = inner.replace(/([td])ˈ(t[ʃs]|d[ʒz])/gu, 'ˈ$1ː$2');
  inner = inner.replace(/([td])[.ˌ](t[ʃs]|d[ʒz])/gu, '$1ː$2');
  // ③b 普通双辅音：C + 边界 + 同 C → Cː
  inner = inner.replace(/([bdfɡklmnprstv])ˈ\1/gu, 'ˈ$1ː');
  inner = inner.replace(/([bdfɡklmnprstv])[.ˌ]\1/gu, '$1ː');
  inner = inner.replace(/\./g, '');                          // ④ 去剩余音节点
  return inner;   // 裸输出——斜杠由展示层(App.tsx)统一加，全语种存裸
}

function splitLines(s: string | null): string[] {
  if (!s) return [];
  return s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
}

function firstLine(s: string | null): string | null {
  if (!s) return null;
  const first = s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)[0];
  return first || null;
}

// ⚠️ 2026-08-12 删掉了 parsePhrases：搭配曾经把意语短语和中文粘在一个字符串里，
//    靠正则**在每次渲染时**切开（切错不留痕，且越南语这类拉丁字母语言直接崩，
//    见 docs/SCHEMA.md §7.1）。现在 collocation / phrase_gloss 两张表已经切好落库。

// exchange 每行 "0:原形"，收集去重原形词。
function parseBaseForms(raw: string | null): string[] {
  const out: string[] = [];
  for (const line of splitLines(raw)) {
    const idx = line.indexOf(':');
    const w = (idx >= 0 ? line.slice(idx + 1) : line).trim();
    if (w) out.push(w);
  }
  return [...new Set(out)];
}

// 🔴🔴 **2026-09-13 取消关系展示上限（原来是 `REL_CAP = 12`）。**
//    用户看 `branca` 问「近义 …共 13 个，没有全部展开？」——**没有**：12 个铺出来、
//    第 13 个 `specializzazione` 藏着，页面只给一句不可点的「共 13 个」。
//    **en 早就把这条路走完了**（见 `App.tsx` 词条级关系那段注释）：原来 `slice(0,20)` + `+N`，
//    结论是「`+N` 比静默丢好，但仍是**看不到内容的死胡同**」⇒ 不折叠。
//    这个结论没有推广到 it/fr/pt。实测被藏起来的量：
//        it 14,452 组 / 131,888 个目标（占全部关系 21.5%）
//        fr  1,459 组 /  22,264 个（7.0%）　　pt 778 组 / 15,546 个（10.9%）
//    ⚠️ 其中 4,780 组（it）只藏 1-3 个 —— 13 砍成 12，一点版面都没省下。
//    ⚠️ 性能是唯一真实的代价，已实测不是问题：最坏的 `piante`（760 个目标）
//       逐个查 `existsQuery` 共 13.8 ms，典型的 13-20 个是 0.3 ms 以下。
//       （原注释写「每个查询是微秒级」——实测 19-35 µs/次，量级对得上，结论也对。）
// 关系分类的展示顺序：先给「换个词说」（近义/反义），再给分类学（上下位/同类/整体部分）。
const REL_ORDER = ['synonym', 'antonym', 'hypernym', 'hyponym', 'coordinate', 'holonym', 'meronym'];
// 🔴 2026-12-04（it 美化）：删掉原来的 `EX_CAP = 8`。
//    「挂不上义项的例句」原来只取前 8 条，**102 个词条、726 条例句既不显示也不能展开**
//    （最多的一条有 61 条）。用户 2026-09-10 定的「不要擅自折叠信息」说的是
//    静默丢弃；折叠可以，但必须给得出去。现在返回全部，由展示层
//    `CollapsibleExamples` 分页（与 es/en 一致）。

type SenseRow = { id: number; pos: string | null; gender: string | null;
                  en: string | null; zh: string | null; it: string | null;
                  sense_aux: string | null; entry_aux: string | null;
                  entry_pos: string | null; entry_id: number | null };
type TagRow = { sense_id: number; kind: string; value: string };
type InflRow = { base: string; label_zh: string; tags: string | null };
type AltRow = { sense_id: number; target: string };
type ColRow = { text: string; zh: string | null; src: string | null; srcText: string | null };
type AudioRow = { file: string; url_mp3: string | null; url_ogg: string | null;
                  url_wav: string | null; speaker: string | null; region: string | null };

/**
 * 检索归一：小写 + 去重音符 + 撇号折成 ASCII `'`。
 *
 * 🔴 **必须与 Python 侧 `it/fixes/split_case_forms.norm` 逐字节一致** ——
 *    `dict.word_norm` 是那边写的，这边查。同一个契约写两遍是老坑
 *    （音标哈希那次两边差一字节，全库静默降级）。
 *    ⇒ `it/probes/norm_contract.py` **逐行**核对两边实现，不抽样。
 *
 * 为什么要折撇号：意语撇号是词形的一部分（`all'alba` `sant'Antonio` `d'accordo`），
 * 网页正文用弯撇号 `’`、用户手打用直撇号 `'`，库里两种都有但**只有 267 个词两种都收了**。
 * 不归一的话，划词选中 `all'alba` 查不到（库里是 `all’alba`）。
 */
export function itSearchNorm(w: string): string {
  return w
    .replace(/[’‘ʼ´`＇]/g, "'")
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');
}

export class ItalianDictService {
  readonly databasePath: string;
  readonly lang = 'it';
  private readonly db: DatabaseSync;
  private readonly statsQuery;
  private readonly exactQuery;
  private readonly normQuery;
  private readonly hasContentQuery;
  private readonly prefixQuery;
  private readonly prefixCacheQuery;
  private readonly sensesQuery;
  private readonly entryAuxQuery;
  private readonly inflQuery;
  private readonly altQuery;
  private readonly altTargetQuery;
  private readonly tagsQuery;
  private readonly colsQuery;

  private readonly collocSearchByText;

  private readonly collocSearchByNorm;
  private readonly briefQuery;
  private readonly pronQuery;
  private readonly audioQuery;
  private readonly exampleQuery;
  private readonly relationQuery;

  private readonly visibleSenseIdQuery;
  private readonly existsQuery;
  private readonly pluralQuery;
  private readonly ttsDir: string;

  private readonly collocDetailQuery;

  private readonly collocWordQuery;

  private readonly etymologyQuery;

  private readonly etymEditions: string[];

  constructor(databasePath: string, ttsDir?: string) {

    this.databasePath = databasePath;
    // 默认由 DB 路径推出：data/db/synapse-dict-it.sqlite → data/tts/it
    this.ttsDir = ttsDir ?? path.resolve(path.dirname(databasePath), '../tts/it');
    this.db = new DatabaseSync(databasePath);
    this.db.exec('PRAGMA query_only = ON');

    // ══ 搭配详情页（2026-09-14）════════════════════════════════════════════
    // 🔴 `COLLATE NOCASE` 走 `idx_col_text_nocase`；**别写成 BINARY 比较**
    //    —— NOCASE 索引上做 BINARY 比较是静默全表扫（`[[query-perf-collation-traps]]`）。
    // 🔴 一条短语可能挂在多个词条下 ⇒ 这里**不加 LIMIT 1**，由调用方合并。
    this.collocDetailQuery = this.db.prepare(`
      SELECT c.text AS text, d.word AS owner,
             (SELECT text FROM phrase_gloss
               WHERE phrase_id = c.id AND lang = 'zh') AS zh,
             -- 本语言原文释义：只有 it 那 303 条有，其余四门这一列恒 null。
             -- ⚠️ 照查不误 —— 少查一列的代价是「唯一有人写过释义的那批永远看不到」，
             --    2026-09-12 已经因为服务层没 SELECT 它而漏过一次。
             (SELECT text FROM phrase_gloss
               WHERE phrase_id = c.id AND lang = 'it') AS srcText
      FROM phrase c JOIN dict d ON d.id = c.word_id
      WHERE c.text = ? COLLATE NOCASE AND c.hidden = 0
      ORDER BY d.word
    `);

    // 词形存在性：判「短语本身是不是词头」与「组成词点不点得动」共用这一条。
    // 🔴 **两个占位符就要传两个参数。** it 那边同形状的 `existsQuery` 声明了两个、
    //    调用处只传了一个，node:sqlite 不报错、缺的按 NULL 绑定 ⇒
    //    `word_norm = NULL` 恒不成立，归一列回退**从来没跑过**（2026-09-13 才发现）。
    this.collocWordQuery = this.db.prepare(`
      SELECT word FROM dict WHERE word = ? OR word_norm = ? LIMIT 1
    `);

    // 词源正文（2026-09-14）。`edition` 入库时就按展示层的 etymKey 前缀写好，
    // 这里直接拼键，不再从义项里推前缀（多一处判据就多一处会漂开的地方）。
    this.etymologyQuery = this.db.prepare(`
      SELECT edition, etym_no, text FROM etymology WHERE word_id = ? ORDER BY etym_no
    `);

    // 抽过哪些版 —— **构造时算一次**（六门共 4–6 行的小表，不必每开一个词条页查一遍）。
    // ⚠️ 表可能还不存在（这门还没跑 `scripts/ingest_etymology.py`）⇒ 兜到空数组，
    //    空数组的意思是「一版都没抽」，展示层对所有词源块一律闭嘴 —— 那是对的。
    this.etymEditions = (() => {
      try {
        return (this.db.prepare('SELECT DISTINCT edition FROM etymology').all() as Array<{
          edition: string }>).map((x) => x.edition);
      } catch { return []; }
    })();

    this.statsQuery = this.db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(is_lemma) AS lemmas,
        (SELECT COUNT(DISTINCT word_id) FROM sense) AS translated,
        SUM(CASE WHEN ipa IS NOT NULL AND ipa != '' THEN 1 ELSE 0 END) AS ipa
      FROM dict
    `);

    this.exactQuery = this.db.prepare(`
      SELECT id, word, ipa, pos, is_lemma, aux, conj, transitivity, pronominal,
             gender, plural, plural_gender, number_note, level, infl, exchange
      FROM dict
      WHERE word = ? COLLATE NOCASE
      -- 🔴 精确大小写是第一排序键（阶段 3a）。abate（男修道院院长）与 Abate（姓氏）
      --    拆成两行后 COLLATE NOCASE 会同时命中两行；不把精确匹配排前面，搜小写词就会
      --    命中大写专名 —— es 至今如此（搜 gracias 排第一的是洪都拉斯的城镇 Gracias）。
      --    ⚠️ 这段注释里不能用反引号：它在模板字符串里会直接截断 SQL。
      -- 🔴 2026-08-17 加第二排序键「有没有可见义项」。fixes/merge_apostrophe_variants.py
      --    把撇号异写的两行合并成一行后，另一行成了空壳（有意保留，可逆）。
      --    不加这一条，查那个拼写就落到空壳上、界面一片空白 ——
      --    合并反而让用户看到的更少。空壳没有义项，所以这条判据同时也是合并的兜底。
      ORDER BY CASE WHEN word = ? THEN 0 ELSE 1 END,
               CASE WHEN EXISTS(SELECT 1 FROM sense s
                                WHERE s.word_id = dict.id AND COALESCE(s.hidden,0)=0)
                    THEN 0 ELSE 1 END,
               is_lemma DESC
      LIMIT 1
    `);

    // 归一列回落：`word` 精确匹配落空时才用（撇号写法不同 / 没打重音符）。
    //    排序与 exactQuery 同构：lemma 优先，其次词形短的 —— 归一后可能命中多行
    //    （`Valle d'Aosta` / `Valle d’Aosta`），得有确定的挑选顺序。
    this.normQuery = this.db.prepare(`
      SELECT id, word, ipa, pos, is_lemma, aux, conj, transitivity, pronominal,
             gender, plural, plural_gender, number_note, level, infl, exchange
      FROM dict
      WHERE word_norm = ?
      -- 排序三层，顺序都是踩出来的：
      -- ① 有可见义项的优先 —— 不加这层，'r 的空壳（is_lemma=1）会压过真词条（is_lemma=0）
      -- ② 折掉撇号后与输入**大小写一致**的优先 —— 不加这层，查 ’ndrangheta（小写）
      --    会落到 'Ndrangheta（大写，指那个组织），而用户要的是同名普通名词
      -- ③ 其余按 lemma 优先、词形短优先，保证结果确定
      ORDER BY CASE WHEN EXISTS(SELECT 1 FROM sense s
                                WHERE s.word_id = dict.id AND COALESCE(s.hidden,0)=0)
                    THEN 0 ELSE 1 END,
               CASE WHEN replace(word, char(8217), '''') = ? THEN 0 ELSE 1 END,
               is_lemma DESC, LENGTH(word) ASC, word ASC
      LIMIT 1
    `);

    // 这一行是不是空壳：既没有可见义项，也不是任何词的变形。
    // 用于 getEntry 的回落判据 —— 合并撇号异写之后留下的行就是这种。
    this.hasContentQuery = this.db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM sense WHERE word_id = ? AND COALESCE(hidden,0)=0)
      + (SELECT COUNT(*) FROM inflection WHERE word_id = ?) AS n
    `);

    // 一个词的义项：出版层 sense 定顺序，各语言说法从 sense_gloss 取。
    this.sensesQuery = this.db.prepare(`
      SELECT s.id, s.pos, s.gender, s.entry_id,
             s.aux AS sense_aux, e.aux AS entry_aux, e.pos AS entry_pos,
             -- 🔴 词源号（2026-09-12）。用户看 en 的 gore 问「为什么有两轮名词/动词」——
             --    那是三个不同词源的同形词，而展示层「相邻同词性合组」跨过了词源边界，
             --    把两个不同源的同词性块并成一个。本门实测 1,005 个词中招。
             --    ⚠️ 这一段里一个反引号都不能有：整条 SQL 在 TS 模板字符串里。
             -- ⚠️ etym_no 是**裸编号**不是键；键由 etymKeyOfEntry() 拼上来源。
             -- 🔴 注释不许写在列的后面：行尾逗号会被一起注释掉，
             --    SQL 在运行时才炸，而 tsc 一声不吭（第一版就是这么过的）。
             e.etym_no AS etymNoRaw, e.src AS etymSrc,
             (SELECT text FROM sense_gloss
               WHERE sense_id = s.id AND lang = 'en' AND kind = 'equivalent' AND seq = 0) AS en,
             (SELECT text FROM sense_gloss
               WHERE sense_id = s.id AND lang = 'zh' AND kind = 'equivalent' AND seq = 0) AS zh,
             (SELECT text FROM sense_gloss
               WHERE sense_id = s.id AND lang = 'it' AND kind = 'definition' AND seq = 0) AS it
      FROM sense s
      LEFT JOIN entry e ON e.id = s.entry_id
      WHERE s.word_id = ? AND COALESCE(s.hidden, 0) = 0
      ORDER BY s.rank
    `);

    // 词头的助动词：**从 entry 层聚合**，不读 `dict.aux`。
    // 🔴 `dict.aux` 是七月流水线压平到词形上的旧值，与 entry 层会打架 ——
    //    `rallentare` 旧值 avere，而源头给的是 avére[及物]+èssere[不及物]（=both），
    //    于是词头写 avere、义项写 essere，同一页两个真值。
    //    真值在 entry.aux；`dict.aux` 只在**变形词形**上还有用（阶段 2 变形层建好后
    //    改成由 lemma 聚合下来的派生值，届时这一列就能退休）。
    this.entryAuxQuery = this.db.prepare(`
      SELECT DISTINCT aux FROM entry
      WHERE word_id = ? AND pos = 'verb' AND aux IS NOT NULL
    `);

    // 变形关系：读 `inflection` 表（阶段 2b 从 dict.infl/exchange 两列字符串迁来）。
    // 🔴 不再读那两列 —— 它们把一个词形的多条关系拼在一个字符串里，且**含 alt_of**
    //    （`a` 的 "alfiere 的 变位形式" 其实是缩写，不是变位形式，阶段 2a 已移回词条层）。
    this.inflQuery = this.db.prepare(`
      SELECT base, label_zh, tags FROM inflection WHERE word_id = ? ORDER BY id
    `);

    // alt_of 指针：把目标词的中文释义**跟随读取**出来（不复制数据）。
    // 两位顾问一致：用户查到 `abaca` 时最想要的就是 `abacà` 的词义，只给裸指针没用。
    // 🔴 2026-08-16 重写：原来那版**实测 386 ms**（`TVTB` 整页 0.43 秒，比同类词慢十倍）。
    //    执行计划是 `SEARCH g USING INDEX idx_glosslang (lang=?)` —— SQLite 从**选择性最差
    //    那头**入手，先扫遍 41 万条 lang='zh' 的释义，再逐条回连 sense、再连 dict 判词形。
    //    `query-perf-collation-traps` 记的就是这个形状（es 上是「扫遍 34 万条中文 gloss」），
    //    it 上今天中文从 63 万涨到 70 万才咬得这么明显 —— **性能问题要等数据长大才咬人**。
    //    改法：把 dict 的定位**逼成标量子查询**，先拿到唯一的 word_id，再顺着索引取。
    //    实测 386 ms → 0.0 ms。
    this.altTargetQuery = this.db.prepare(`
      SELECT (SELECT text FROM sense_gloss
               WHERE sense_id = s.id AND lang = 'zh' AND seq = 0) AS text
      FROM sense s
      WHERE s.word_id = (SELECT id FROM dict WHERE word = ? COLLATE NOCASE LIMIT 1)
        AND COALESCE(s.hidden, 0) = 0
      ORDER BY s.rank LIMIT 1
    `);

    this.altQuery = this.db.prepare(`
      SELECT sense_id, target FROM sense_relation
      WHERE word_id = ? AND kind = 'alt_of' AND COALESCE(hidden, 0) = 0
    `);

    this.tagsQuery = this.db.prepare(`
      SELECT t.sense_id, t.kind, t.value
      FROM sense_tag t JOIN sense s ON s.id = t.sense_id
      WHERE s.word_id = ?
    `);


    // ══ 搭配反查（2026-09-12）════════════════════════════════════════════
    // 起因：用户在词条页上看到「搭配 / 固定短语 · habitante quiteño 基多居民」，
    // 回到搜索框把这一整条抄进去 —— **什么都没有**。
    // `search()` 只查 `dict.word` / `word_norm`，`collocation` 根本不在检索范围里。
    // **页面上印出来的字符串，读者搜一下总该有反应**（与「下位词点不动」同一族）。
    //
    // 🔴 两列都查：从页面抄下来的是带重音的原文（命中 `text`），
    //    自己敲的多半不带重音（命中 `text_norm` —— 归一口径与 `dict.word_norm`
    //    逐字一致，由 `scripts/build_phrase_search.py` 的尺子闸守着）。
    // 🔴 两条索引**都必须是 `COLLATE NOCASE`**：SQLite 默认的大小写不敏感 `LIKE`
    //    不认 BINARY 索引。第一版建成 BINARY，执行计划写着
    //    `SCAN collocation USING COVERING INDEX idx_col_norm` —— 索引名在、干的是
    //    全表扫，it 实测 234.7 ms，而这是**每敲一个字符跑一次**的路径。
    // 🔴🔴 **拆成两条单列查询，不写 `WHERE text LIKE ? OR text_norm LIKE ?`。**
    //    `OR` 那版两条索引确实都走 SEARCH，但 `MULTI-INDEX OR` **产不出有序结果**
    //    ⇒ 计划末尾挂着 `USE TEMP B-TREE FOR ORDER BY`，把命中的全部行排一遍才取 20 条。
    //    实测最坏：it `c%` **923.8 ms**、fr `p%` 285.9 ms —— 而这是每敲一键跑一次的路径。
    //    拆开之后各自沿索引顺序扫、够 20 条就停，热态 0.28～0.49 ms。
    //    ⚠️ 代价是排序从"短的在前"变成字母序；读者抄一整条短语来搜时命中唯一，看不见。
    this.collocSearchByText = this.db.prepare(`
      SELECT c.text AS phrase, c.src AS colSrc, c.word_id AS wordId, d.word AS owner,
             (SELECT text FROM phrase_gloss
               WHERE phrase_id = c.id AND lang = 'zh') AS zh
        FROM phrase c JOIN dict d ON d.id = c.word_id
       WHERE c.text LIKE ? COLLATE NOCASE AND c.hidden = 0
       ORDER BY c.text COLLATE NOCASE
       LIMIT ?
    `);

    this.collocSearchByNorm = this.db.prepare(`
      SELECT c.text AS phrase, c.src AS colSrc, c.word_id AS wordId, d.word AS owner,
             (SELECT text FROM phrase_gloss
               WHERE phrase_id = c.id AND lang = 'zh') AS zh
        FROM phrase c JOIN dict d ON d.id = c.word_id
       WHERE c.text_norm LIKE ? COLLATE NOCASE AND c.hidden = 0
       ORDER BY c.text_norm COLLATE NOCASE
       LIMIT ?
    `);

    // 2026-12-11 P2：只给**可见**的多词表达；LLM 行 hidden=1（B41 全下线）。
    //   `kaikki:pseudo-sense` / `kaikki:subentry` 不属 B41，照常可见。
    this.colsQuery = this.db.prepare(`
      SELECT c.text, c.src, c.kind, c.sense_id AS senseId,
             (SELECT text FROM phrase_gloss
               WHERE phrase_id = c.id AND lang = 'zh') AS zh,
             -- 意语原文定义：只有 kaikki:subentry 那 303 条有。
             -- ⚠️ 别假设"搭配就只有原文+中文" —— 有源的那一批比机器生成的多一层，
             --    不取出来，读者就永远看不到**唯一有人写过释义**的那 303 条的释义。
             (SELECT text FROM phrase_gloss
               WHERE phrase_id = c.id AND lang = 'it') AS srcText
      FROM phrase c
      WHERE c.word_id = ? AND c.hidden = 0
     ORDER BY CASE c.kind WHEN 'collocation' THEN 2 WHEN 'proverb' THEN 1 ELSE 0 END, c.rank
    `);

    // 列表项的一行摘要 = 第一条义项的中文。
    // 🔴 单独一条按 word_id 的查询，**不做成前缀查询里的相关子查询** ——
    //    那样 SQLite 会从选择性最差的一头入手，es 的 `mano` 词条页曾因此跑了 6.3 秒。
    //    先 LIMIT 出候选，再对这 ≤20 个 id 各查一次（走 idx_sense_word，微秒级）。
    this.briefQuery = this.db.prepare(`
      SELECT g.text FROM sense s JOIN sense_gloss g ON g.sense_id = s.id
      WHERE s.word_id = ? AND COALESCE(s.hidden, 0) = 0
        AND g.lang = 'zh' AND g.kind = 'equivalent' AND g.seq = 0
      ORDER BY s.rank LIMIT 1
    `);

    // 读音：`pronunciation` 表（阶段 4 建，阶段 8 接上展示层）。
    // 🔴 排序里 `is_primary DESC` 是第一键 —— 默认展示的那条必须稳定排第一，
    //    它是 `trust_rank` 选出来的，展示层不许自己再挑一次（那就是第二把尺子）。
    //    其余按「音位式优先、短的优先、字符串定序」，保证同一个词两次打开顺序一致。
    // 🔴 2026-08-21 加 `hidden` 过滤。`hide_junk_pronunciation` 藏了 8 条：3 个词的
    //    **主音标是 `*`**（用户直接看到 `/*/`）、`Vantaa` 只有一个长音符 `ː`、
    //    fr 版把 `acquietano` 的音标切剩 `ˈa.no`。
    //    ⚠️ 加列不改这里 = 白做 —— 同一天已经在 `sense_relation` 上栽过一次，
    //       那次的 `--verify` 还报了绿（它查的是 `WHERE hidden=0`，那只是**假设**
    //       展示层会过滤），是渲染出来看见 `gatto della giungla Felis chaus` 才发现的。
    // `entry_ids` 走 `pronunciation_entry` 关联表（可能一条读音挂多个词条）。
    // 🔴 旧列 `pronunciation.entry_id` 仍在、内容是关联表的**子集**（建表时并了进去），
    //    但读取路径一律走关联表 —— 旧列只作为迁移锚点留着，别再从它读。
    this.pronQuery = this.db.prepare(`
      SELECT p.ipa, p.notation, p.src, p.is_primary,
             (SELECT group_concat(l.entry_id) FROM pronunciation_entry l
               WHERE l.pronunciation_id = p.id) AS entry_ids
      FROM pronunciation p
      WHERE p.word_id = ? AND COALESCE(p.hidden, 0) = 0
      ORDER BY p.is_primary DESC, CASE WHEN p.notation='phonemic' THEN 0 ELSE 1 END,
               LENGTH(p.ipa) ASC, p.ipa ASC
    `);

    // 真人录音。⚠️ 这里**不能写 COLLATE NOCASE** —— `idx_audio_word` 是 BINARY 索引，
    //    加了 NOCASE 就用不上索引、退化成扫 12,188 行（es 的 `mano` 词条页 6.3 秒同一个坑）。
    //    传进来的是 **DB 里的词形**（getEntry 已经归一过），大小写本来就是对的。
    this.audioQuery = this.db.prepare(`
      SELECT file, url_mp3, url_ogg, url_wav, speaker, region
      FROM audio WHERE word = ? AND kind = 'human'
      ORDER BY CASE WHEN speaker IS NULL THEN 1 ELSE 0 END, file
    `);

    // 例句 + 中文。同上，`idx_ex_word` 也是 BINARY 索引，不加 COLLATE。
    this.exampleQuery = this.db.prepare(`
      SELECT e.sense_id, e.text, e.ref, e.tags,
             (SELECT text FROM example_gloss WHERE example_id = e.id AND lang = 'zh') AS zh,
             (SELECT text FROM example_gloss WHERE example_id = e.id AND lang = 'en') AS en
      FROM example e WHERE e.word = ? AND COALESCE(e.hidden, 0) = 0 ORDER BY e.id
    `);

    // 语义关系。`alt_of` 由 altQuery 单独处理（它是「指向另一个词」，不是「语义相邻」）。
    // 🔴 2026-08-21 加 `hidden` 过滤。`fix_unclosed_paren` 藏了 602 条切碎的说明片段，
    //    但只加列、不改这里 = 白做：`gatto` 的下位词照样渲染成
    //    `gatto della giungla Felis chaus`（前半剥了括号、后半那条根本没被过滤掉）。
    //    ⚠️ 而且那个脚本的 `--verify` 当时**报了绿** —— 它查的是
    //    `WHERE COALESCE(hidden,0)=0`，那只是**假设**展示层会过滤。
    //    「闸在数据层自查、展示层却绕过去」正是回归闸文件头写的第二种机制。
    // 可见义项的 id 集合。**单独一条查询**，不从 `buildSenses` 的返回值里取 ——
    // `ItalianSense` 有意不透出 `id`（那是内部主键），为了拿它去改公开类型不划算。
    // 过滤条件与 `sensesQuery` 逐字一致；不一致就会把某条关系判错级别。
    this.visibleSenseIdQuery = this.db.prepare(`
      SELECT id FROM sense WHERE word_id = ? AND COALESCE(hidden, 0) = 0
    `);

    // 🔴 2026-09-12 带出 `sense_id`：**义项级关系要画进它自己的义项里**。
    //    it 有 27,993 条可见关系挂在义项上（4.6%），而它们一直被当成词条级渲染
    //    —— 归属丢了，读者看不出「近义 X」属于第 1 条义项还是第 5 条。
    //    受影响的多义项词 4,721 个。与 de 例句那次同一个形状：
    //    **数据全对、接口有字段、组件没读**（`[[it-display-layer-stage8]]`）。
    // ⚠️ SQL 一个字没加过滤 —— 分流在 JS 里做。加 `sense_id IS NULL` 会让
    //    「挂在隐藏义项上」的那 5 条整个消失（实测 `posdomani → dopodomani` 就是其一），
    //    而那几条关系本身没问题，只是它依附的义项被藏了。
    this.relationQuery = this.db.prepare(`
      SELECT sense_id, kind, target FROM sense_relation
      WHERE word_id = ? AND kind <> 'alt_of' AND COALESCE(hidden, 0) = 0 ORDER BY id
    `);

    // 关系目标点不点得动。🔴 判据必须与 `getEntry` 的解析路径一致：那边落空会走
    //    **归一列**再查一次（撇号写法/重音符/大小写）。只查 `word` 会把
    //    `amico dell’uomo`（源头弯撇号、库里直撇号）标成点不动，而它其实查得到 ——
    //    「说点不动、实际点得动」和反过来一样是骗人。
    this.existsQuery = this.db.prepare(`
      SELECT 1 AS n FROM dict WHERE word = ? OR word_norm = ? LIMIT 1
    `);

    // 一个名词的**全部复数形**。走 `base_id`（有 idx_infl_base 索引），不走 `base` 字符串
    //    —— `base` 列上没有索引，按它查就是扫 124 万行。
    // 🔴 `label_zh` 必须**精确等于「复数」**，不能用 LIKE '%复数%'：
    //    动词的「陈述式现在时第一人称复数」也含这两个字，全库 274,668 行，
    //    一旦漏进来，`parlare` 的复数栏就会冒出 `parliamo`。
    // 🔴 只认 `entry_id` 指向**名词词条**的那些。形容词的性数一致形（`bello` 的
    //    bei/begli/belle/belli、`rosso` 的 rosse/rossi）在 `inflection` 里同样标着「复数」，
    //    不过滤就会被当成名词复数铺出来 —— 实测 `bello` 会显示「另有 bei、begli、belli」，
    //    是彻头彻尾的假信息。判据用的正是 A72 刚定死的语义：`entry_id` = 原形的那个词条。
    //    ⚠️ `entry_id` 为空的行（如 `uova`）走不到这里，由 `dict.plural` 列兜底 ——
    //       那一列是 `build.extract_plural` 只在名词条目上算的，天然就是名词复数。
    this.pluralQuery = this.db.prepare(`
      SELECT d.word AS form, i.tags FROM inflection i
        JOIN dict d ON d.id = i.word_id
        JOIN entry e ON e.id = i.entry_id AND e.pos = 'noun'
      WHERE i.base_id = ? AND i.label_zh = '复数'
      ORDER BY i.id
    `);

    // 前缀检索：命中 word 或 word_norm（去重音，便于无重音输入）；lemma 优先、短词优先。
    // 短前缀预计算（2026-08-20，`it/pipeline/build_search_prefix.py`）。
    // `search()` 每敲一个字符跑一次，实测 1 字符前缀最慢 490ms —— 为了取 20 条
    // 把上万条候选整个排一遍（`LENGTH(word)` 与两级精确匹配都不可索引，
    // `OR` 又强制 MULTI-INDEX OR）。1–3 字符前缀答案完全由前缀决定 ⇒ 预算好。
    // ⚠️ **查不到就回退实时查询**，结果一样只是慢一点 —— 未命中不是错误。
    this.prefixCacheQuery = this.db.prepare(`
      SELECT d.id, d.word, d.is_lemma, d.pos, d.infl
      FROM search_prefix p JOIN dict d ON d.id = p.word_id
      WHERE p.prefix = ?
      ORDER BY p.rank
      LIMIT ?
    `);

    this.prefixQuery = this.db.prepare(`
      SELECT id, word, is_lemma, pos, infl
      FROM dict
      WHERE word LIKE ? COLLATE NOCASE OR word_norm LIKE ? COLLATE NOCASE
      ORDER BY
        CASE WHEN word = ? THEN 0 WHEN lower(word) = lower(?) THEN 1 ELSE 2 END,
        is_lemma DESC,
        LENGTH(word) ASC,
        word ASC
      LIMIT ?
    `);
  }

  /**
   * 同一个读音的两种写法 → 同一个键。**只用于去重，不用于展示**（展示保留源头写法）。
   *
   * 只折**两件音位变体**，两件都是「意语里不可能靠它区别词义」的：
   *   ① 长音符 `ː` —— 重音开音节的元音自动拉长，`ˈka.ne`（英文版）与 `ˈkaːne`（意语版）
   *      是同一个读音的两种记法
   *   ② 软腭前的 `ŋ` —— /n/ 在 k/ɡ 前必然读成 [ŋ]，`anˈkora`（英文版）与 `aŋˈkora`（意语版）
   *      同上。**只在 k/ɡ 之前折**，别处的 ŋ 一概不动
   *
   * 不折就会有大量假变体：`ancora` 原来并排显示 4 条，其中两两成对只差记法，
   * 用户看到的是「这个词有四个读音」。折完剩 2 条，正是真的那两个
   * （anˈkora「还」/ ˈankora「锚」）。
   *
   * ⚠️ **重音符不折**，那是真区别（`subito` ˈsubito「立刻」/ suˈbito「遭受了」）。
   * ⚠️ 也**不折 s/z** —— 清浊在意语里南北有别，是真变体不是记法差。
   */
  private static readingKey(ipa: string): string {
    // ⚠️ 前瞻里必须放过中间的重音符：`aŋˈkora` 的 ŋ 后面隔着一个 `ˈ` 才是 k。
    //    第一版写成 `/ŋ(?=[kɡ])/` —— 一条都没折到，而 `ancora` 照旧并排显示三条读音。
    //    **是渲染出来读了一遍才发现的**，单元层面看不出来（函数没报错、也确实折了别的词）。
    return ipa.normalize('NFC').replace(/ː/g, '').replace(/ŋ(?=[ˈˌ]?[kɡ])/g, 'n');
  }

  /**
   * 一个名词的全部复数形。`inflection` 为主（多值、带性别），`dict.plural` 兜底。
   *
   * 🔴 **并集，不是二选一**：`inflection` 覆盖了 94% 的列值，剩下 6% 只有列里有；
   *    只读表会让那 6% 的复数徽标凭空消失（"改读取路径把东西弄丢"是这个项目的老病）。
   * ⚠️ 性别只在**与词头不同**时才给 —— 相同就不是异性复数，渲染出来是个假徽标。
   */
  private buildPlurals(row: ItRow): ItalianPlural[] {
    const out: ItalianPlural[] = [];
    const seen = new Set<string>();
    const push = (form: string | null, gender: string | null) => {
      if (!form || seen.has(form)) return;
      seen.add(form);
      out.push({ form, gender: gender && gender !== row.gender ? gender : null });
    };
    for (const r of this.pluralQuery.all(row.id) as unknown as
        { form: string; tags: string | null }[]) {
      let g: string | null = null;
      try {
        const tags = r.tags ? (JSON.parse(r.tags) as string[]) : [];
        g = tags.includes('feminine') ? 'f' : tags.includes('masculine') ? 'm' : null;
      } catch { /* tags 不是合法 JSON 就当没有性别，不猜 */ }
      push(r.form, g);
    }
    push(row.plural, row.plural_gender);      // 列值兜底：表里没有的那 6%
    return out;
  }

  private buildReadings(wordId: number): ItalianReading[] {
    const rows = this.pronQuery.all(wordId) as unknown as
      { ipa: string; notation: string; src: string; is_primary: number;
        entry_ids: string | null }[];
    const out: ItalianReading[] = [];
    const seen = new Map<string, ItalianReading>();
    for (const r of rows) {
      const ipa = normalizeItalianIpa(r.ipa);
      if (!ipa) continue;
      // 🔴 去重**不带 notation**：`pesca` 的四行是 en 版两条音位式 + fr 版同样两条严式
      //    （fr 版用 `[…]`），文字一模一样 ⇒ 带上 notation 去重，页面就变成
      //    `/ˈpɛska/ /ˈpeska/ [ˈpɛska] [ˈpeska]` —— 同样两个读音显示两遍。
      //    排序已把音位式排在严式前面，所以留下的是音位式那条。
      //    ⚠️ 严式**只在文字确实不同时**才留（真正的窄式转写会带更多细节）。
      const key = ItalianDictService.readingKey(ipa);
      const ids = (r.entry_ids ?? '').split(',').filter(Boolean).map(Number);
      const dup = seen.get(key);
      if (dup) {
        // 🔴 被去重掉的那一行**归属要并进来**，不能直接丢。
        //    `pesca` 的严式行（fr 版）与音位式行（en 版）文字相同 ⇒ 只留音位式那条，
        //    但两行各自挂着不同的词条 —— 直接 `continue` 会把其中一半归属扔掉，
        //    页面上就变成「有的组标了读音、有的组没标」，看着像数据缺失。
        for (const id of ids) if (!dup.entryIds.includes(id)) dup.entryIds.push(id);
        continue;
      }
      const rec: ItalianReading = {
        ipa, notation: r.notation, src: r.src, isPrimary: r.is_primary === 1,
        entryIds: ids,
      };
      seen.set(key, rec);
      out.push(rec);
    }
    return out;
  }

  /** 例句按义项分桶。挂不上义项的进 `null` 桶，摆在词条末尾。 */
  private examplesOf(word: string): Map<number | null, ItalianExample[]> {
    const rows = this.exampleQuery.all(word) as unknown as
      { sense_id: number | null; text: string; ref: string | null;
        zh: string | null; en: string | null; tags: string | null }[];
    const out = new Map<number | null, ItalianExample[]>();
    for (const r of rows) {
      const list = out.get(r.sense_id) ?? [];
      list.push({ text: r.text, zh: r.zh ?? null, en: r.en ?? null, ref: r.ref ?? null, tags: r.tags ?? null });
      out.set(r.sense_id, list);
    }
    return out;
  }

  /** 把若干条关系行分组、排序、截断。**两级共用这一份** —— 抄两份必然漂移。 */
  private groupRels(rows: Array<{ kind: string; target: string }>): ItalianRelationGroup[] {
    const byKind = new Map<string, string[]>();
    for (const r of rows) {
      const list = byKind.get(r.kind) ?? [];
      if (!list.includes(r.target)) list.push(r.target);
      byKind.set(r.kind, list);
    }
    const out: ItalianRelationGroup[] = [];
    // 认识的分类按 REL_ORDER 排，不认识的排在最后（不丢，也不假装知道该排哪）
    const rank = (k: string) => (REL_ORDER.indexOf(k) < 0 ? REL_ORDER.length : REL_ORDER.indexOf(k));
    for (const kind of [...byKind.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
      const all = byKind.get(kind)!;
      out.push({
        kind,
        // 🔴🔴 2026-09-13：`existsQuery` 声明了**两个**占位符（`word = ? OR word_norm = ?`），
        //    而这里一直只传了**一个** —— node:sqlite 不报错，缺的那个按 NULL 绑定，
        //    于是 `word_norm = NULL` 恒不成立，上面注释里写明要走的归一列回退
        //    **从来没有真正跑过**。实测受害：295 条关系（211 个目标词形）本该点得动、
        //    却一直印成灰字（`amico dell’uomo` 这类弯撇号/重音符写法）。
        //    ⭐ 又一次「规则写在注释里、代码却没落实」——`[[criteria-from-meaning-not-form]]`。
        targets: all.map((w) => ({
          word: w, linkable: this.existsQuery.get(w, w) !== undefined,
        })),
      });
    }
    return out;
  }

  /** 词条级关系：`sense_id` 为空的，**加上**挂在隐藏义项上的（那些没有别处可去）。
   *  再去掉已经在某条义项下印过的 (类型, 目标)（it 实测 9,173 组会印两遍）。 */
  private visibleSenseIds(wordId: number): Set<number> {
    return new Set((this.visibleSenseIdQuery.all(wordId) as Array<{ id: number }>)
      .map((r) => r.id));
  }

  private relationsOf(wordId: number): ItalianRelationGroup[] {
    const visibleSenseIds = this.visibleSenseIds(wordId);
    const all = this.relationQuery.all(wordId) as unknown as Array<{
      sense_id: number | null; kind: string; target: string }>;
    const atSense = all.filter((r) => r.sense_id !== null && visibleSenseIds.has(r.sense_id));
    const atEntry = all.filter((r) => r.sense_id === null || !visibleSenseIds.has(r.sense_id));
    return this.groupRels(dropDuplicatedAtSenseLevel(atEntry, atSense));
  }

  /** 义项级关系：`义项 id → 分组`。 */
  private relationsBySense(wordId: number): Map<number, ItalianRelationGroup[]> {
    const visibleSenseIds = this.visibleSenseIds(wordId);
    const bySense = new Map<number, Array<{ kind: string; target: string }>>();
    for (const r of this.relationQuery.all(wordId) as unknown as Array<{
      sense_id: number | null; kind: string; target: string }>) {
      if (r.sense_id === null || !visibleSenseIds.has(r.sense_id)) continue;
      const a = bySense.get(r.sense_id) ?? [];
      a.push({ kind: r.kind, target: r.target });
      bySense.set(r.sense_id, a);
    }
    const out = new Map<number, ItalianRelationGroup[]>();
    for (const [sid, rows] of bySense) out.set(sid, this.groupRels(rows));
    return out;
  }

  private buildSenses(wordId: number, ex?: Map<number | null, ItalianExample[]>): ItalianSense[] {
    const rows = this.sensesQuery.all(wordId) as unknown as SenseRow[];
    const tags = this.tagsQuery.all(wordId) as unknown as TagRow[];
    const byId = new Map<number, { regions: string[]; registers: string[]; grammar: string[] }>();
    for (const t of tags) {
      let e = byId.get(t.sense_id);
      if (!e) { e = { regions: [], registers: [], grammar: [] }; byId.set(t.sense_id, e); }
      if (t.kind === 'region') e.regions.push(t.value);
      else if (t.kind === 'register') e.registers.push(t.value);
      else if (t.kind === 'grammar') e.grammar.push(t.value);
    }
    const alts = new Map<number, { target: string; zh: string | null }[]>();
    for (const a of this.altQuery.all(wordId) as unknown as AltRow[]) {
      const hit = this.altTargetQuery.get(a.target) as { text?: string } | undefined;
      const list = alts.get(a.sense_id) ?? [];
      list.push({ target: a.target, zh: hit?.text ?? null });
      alts.set(a.sense_id, list);
    }
    const relBySense = this.relationsBySense(wordId);
    return rows.map((r) => ({
      id: r.id,
      etymKey: etymKeyOfEntry((r as { etymSrc?: string | null }).etymSrc,
        (r as { etymNoRaw?: string | null }).etymNoRaw),
      relations: relBySense.get(r.id) ?? [],
      en: r.en ?? null,
      zh: r.zh ?? null,
      it: r.it ?? null,
      pos: r.pos,
      gender: r.gender,
      regions: byId.get(r.id)?.regions ?? [],
      registers: byId.get(r.id)?.registers ?? [],
      // 见 ItalianSense.grammar 的说明：非动词词条不渲染及物性
      grammar: r.entry_pos === 'verb' ? (byId.get(r.id)?.grammar ?? []) : [],
      // 🔴 2026-08-21 透出词条级词性，供词头徽标判断属性归属（见 posWithSenses）。
      //    用 entry.pos 而不是 sense.pos：后者是短写法且**可能为空**
      //    （`dei` 的两条 alt_of 义项就没有 pos），值域也和 entry 层对不上。
      entryPos: r.entry_pos ?? null,
      // 逐义项的值优先；没有就用词条级的值（**不是**在库里复制一份，见 SCHEMA §10.4）
      aux: r.sense_aux ?? r.entry_aux ?? null,
      altOf: alts.get(r.id) ?? [],
      examples: ex?.get(r.id) ?? [],
      entryId: r.entry_id ?? null,
    }));
  }

  /** 词条级助动词 = 该词形所有动词 entry 的取值聚合；两个值以上就是 both。
   *  返回 null 表示 entry 层没有值（多半是变形词形），由调用方回落到 `dict.aux`。 */
  private rollupAux(wordId: number): string | null {
    const vals = (this.entryAuxQuery.all(wordId) as unknown as { aux: string }[])
      .map((r) => r.aux);
    if (vals.length === 0) return null;
    const set = new Set(vals.flatMap((v) => (v === 'both' ? ['avere', 'essere'] : [v])));
    return set.size === 1 ? [...set][0] : 'both';
  }

  /**
   * @param full false = 只要词头字段与义项（供 `bases` 内联展示）。
   *   原形词不需要例句/关系/录音 —— 它们在原形自己的页面上，内联块里铺开只是噪声，
   *   而每条都要查库。变位形页面上常有 3～5 个原形，省下的是 3～5 倍的查询。
   */
  private mapEntry(row: ItRow, full = true): ItalianEntry {
    const infl = this.inflQuery.all(row.id) as unknown as InflRow[];
    const readings = this.buildReadings(row.id);
    const ex = full ? this.examplesOf(row.word) : undefined;
    // 🔴 只算一次。`posWithSenses` 也要用它 —— 在对象字面量里再调一次 `buildSenses`
    //    等于每开一个词条页把全部义项查询跑两遍（`fare` 有 50 条义项）。
    const senses = this.buildSenses(row.id, ex);
    return {
      lang: 'it',
      sources: [],   // getEntry 拿到 db 后按真实 src 填（B33①）
      blank: false,   // getEntry 拿到 db 后覆盖
      etymologyEditions: this.etymEditions,
      // 键 ＝ `${edition}:${etym_no}`，与 `etymKeyOfEntry()` 拼出来的那把逐字一致。
      etymologyTexts: Object.fromEntries(
        (this.etymologyQuery.all(row.id) as Array<{
          edition: string; etym_no: string; text: string }>)
          .map((x) => [`${x.edition}:${x.etym_no}`, x.text])),
      id: row.id,
      word: row.word,
      // 🔴 阶段 8：读 `pronunciation` 表，不再读 `dict.ipa` 列（见 ItalianEntry.ipa 的注释）。
      //    `normalizeItalianIpa` 仍然要走 —— 它做的是「维基式源 IPA → 本土词典标准」，
      //    与"从哪张表取"无关。
      ipa: readings.find((r) => r.isPrimary)?.ipa ?? readings[0]?.ipa ?? null,
      readings,
      pos: row.pos,
      isLemma: row.is_lemma === 1,
      aux: this.rollupAux(row.id) ?? row.aux,
      conj: row.conj,
      transitivity: row.transitivity,
      pronominal: row.pronominal === 1,
      gender: row.gender,
      plural: row.plural,
      pluralGender: row.plural_gender,
      plurals: this.buildPlurals(row),
      numberNote: row.number_note,
      level: row.level,
      senses,
      // 🔴 2026-08-21 按 `text` 去重：`treno` 的搭配区 14 条里 7 条是重复的
      //    （`treno del cannone` 出现两遍）。全库 317 组、326 行多余。
      //    ⚠️ 其中 294 组**两条的中文不一样**（`abito blu` ＝「正式礼服（…尤指深色西装）」
      //    vs「蓝色正装」），是同一批搭配被翻译了两次。哪个译法更好**没有定论**
      //    —— 用长短去选就是拿形式代理当判据（`Saint-Léger` 那次坏掉 1,528 条）。
      //    ⇒ 这里只负责**不重复显示**，取 `rank` 最小的那条（colsQuery 已按 rank 排序）；
      //      「两个译法选哪个」是另一件事，已记账，一条数据都不删。
      //
      // 🔴🔴 **2026-09-12：去重不能只"留第一条"，得把后来那条身上多出来的东西并过来。**
      //    用户问「那非生成的那些有详情吗」才查出来：`kaikki:subentry` 那 303 条
      //    带着维基词典写的意语释义（平均 106 字符），而其中 **293 条**在同一个词头下
      //    与一条 `kaikki:pseudo-sense` **文本完全相同**、且 rank 更大
      //    ⇒ 旧写法每次都留下**内容少的那一条**，那 293 份释义一个字都到不了读者。
      //    实例：`informatica umanistica` 两行，pseudo-sense(rank 4) 无意语释义、
      //         subentry(rank 6) 有「è un campo di studi, ricerca, insegnamento…」。
      //    ⚠️ **「谁在前」和「谁内容多」是两回事**，按位置取就是拿形式代理当判据
      //      —— 与上面那条「用长短选译文」栽的是同一个跟头。
      //    ⇒ 顺序仍按 rank（展示顺序不变），但**逐字段补空**：先到的缺什么就从后到的取。
      //      仍然不做「两个都非空时选哪个」的裁决 —— 那是记着账的另一件事。
      collocations: (() => {
        const at = new Map<string, number>();
        const out: { text: string; zh: string | null; src: string | null;
          srcText: string | null; kind: ItalianPhrase['kind'];
          senseId: number | null }[] = [];
        for (const c of this.colsQuery.all(row.id) as unknown as ColRow[]) {
          const i = at.get(c.text);
          if (i === undefined) {
            at.set(c.text, out.length);
            out.push({ text: c.text, zh: c.zh ?? null, src: c.src ?? null,
              srcText: c.srcText ?? null,
              kind: (c as unknown as { kind?: ItalianPhrase['kind'] }).kind
                ?? 'collocation',
              senseId: (c as unknown as { senseId?: number | null }).senseId ?? null });
            continue;
          }
          const kept = out[i];
          kept.zh ??= c.zh ?? null;
          kept.srcText ??= c.srcText ?? null;
          // 出处也补空：先到的若是机器生成、后到的有词典出处，读者该看到后者。
          // ⚠️ 只在先到的**没有**出处时才补，不做"谁更可信"的裁决。
          kept.src ??= c.src ?? null;
        }
        return out;
      })(),
      baseForms: [...new Set(infl.map((x) => x.base))],
      bases: [],
      audios: full ? (this.audioQuery.all(row.word) as unknown as AudioRow[]).map((a) => ({
        file: a.file,
        // mp3 优先（浏览器兼容性最好）；12,188 条全都有 mp3，ogg/wav 只是备用
        url: a.url_mp3 ?? a.url_ogg ?? a.url_wav ?? '',
        ogg: a.url_ogg ?? null,
        speaker: a.speaker ?? null,
        // 🔴 **原样透传法语原值**（`Monopoli (Italie)`），不在这里翻译 ——
        //    映射表的家是 `@synapse-dict/dict-labels`（`itAudioRegion`），
        //    数据层翻译会让同一份数据出现两套中文（es 就是在展示层映射的）。
        region: a.region ?? null,
      })).filter((a) => a.url) : [],
      examples: full ? (ex!.get(null) ?? []) : [],
      // ⚠️ 词条级关系要知道**哪些义项是可见的**，才能把「挂在隐藏义项上」的那几条
      //    留在词条级、而不是让它们消失。义项已经在上面建好了，直接借用。
      relations: full ? this.relationsOf(row.id) : [],
      tts: [],                          // 文件系统，由 getEntry 填
      // 🔴 2026-08-21 补上去重。上面 `baseForms` 一直是 `new Set(...)`，这一行却不是 ——
      //    于是 `una` 的变位区块显示**三行一模一样**的「uno 的 单数」。
      //    读取路径上 2,428 行多余，而按全列判重只有 431 行：`inflQuery` 只投影
      //    `base, label_zh` 两列，别的列不同、这两列相同的行落到页面上就是同一句话。
      //    ⇒ 去重必须按**投影后的那句话**判，不是按数据行判。
      inflNotes: [...new Set(infl.map((x) => `${x.base} 的 ${x.label_zh}`))],
      // 结构化同一批（2026-12-04，it 美化）：按 `(原形, 标签)` 去重，与上面同一条判据。
      inflItems: [...new Map(infl.map((x) =>
        [`${x.base}\u0000${x.label_zh}`, { base: x.base, label: x.label_zh }])).values()],
      // `buildSenses` 返回的已经是可见义项（sensesQuery 过滤了 hidden），直接去重。
      posWithSenses: [...new Set(
        senses.map((s) => s.entryPos).filter((p): p is string => !!p),
      )],
      reflexiveOf: [...new Set(
        infl.filter((x) => (x.tags ?? '').includes('"reflexive"')).map((x) => x.base),
      )],
      // ⚠️ 2026-08-18 阶段 8 删掉了 `flag` 字段：`dict.flag` 列在 v2 迁移时就删了
      //    （全库 0 行），这里一直返回 null 只是为了不动展示层。现在一起清掉 ——
      //    永远为 null 的字段和永远为真的健康检查是同一类东西。
    };
  }

  getStats() {
    return this.statsQuery.get() as Record<string, number>;
  }

  search(query: string, limit = 20): ItalianSearchItem[] {
    const keyword = query.trim();
    if (!keyword) return [];
    const like = `${keyword}%`;
    let rows = (keyword.length <= 3
      ? this.prefixCacheQuery.all(keyword, limit)
      : []) as Array<{
      id: number; word: string; pos: string | null; infl: string | null;
    }>;
    if (rows.length === 0) {
      rows = this.prefixQuery.all(like, like, keyword, keyword, limit) as Array<{
        id: number; word: string; pos: string | null; infl: string | null;
      }>;
    }
    const items: ItalianSearchItem[] = rows.map((r) => {
      const g = this.briefQuery.get(r.id) as { text: string } | undefined;
      return {
        id: r.id,
        word: r.word,
        pos: r.pos,
        // 变形形没有义项，摘要退回它的语法说明（"gatto 的 复数"）——
        // 与迁移前一致：那时 translation 存的就是这句话。
        brief: g?.text ?? firstLine(r.infl),
      };
    });
    // 词头没填满时，用剩下的名额反查搭配。
    // 🔴 **词头永远优先，搭配只补位** —— `quiteño` 既是词头又出现在一堆搭配里，
    //    让搭配挤掉词头就是把主词条藏起来。
    // 🔴 落点是**拥有这条搭配的词条**（`via.word`），不是短语本身（短语不是词头，
    //    拿它去 `getEntry` 一定查不到）。展示层据 `via` 渲染来源标记与跳转目标。
    if (items.length < limit) {
      const seen = new Set(items.map((x) => x.word.toLowerCase()));
      type ColHit = { phrase: string; colSrc: string | null; wordId: number;
        owner: string; zh: string | null };
      const hits = [
        ...(this.collocSearchByText.all(like, limit) as ColHit[]),
        ...(this.collocSearchByNorm.all(like, limit) as ColHit[]),
      ];
      for (const c of hits) {
        if (items.length >= limit) break;
        const k = c.phrase.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        items.push({
          id: c.wordId, word: c.phrase, pos: null, brief: c.zh,
          via: { word: c.owner, kind: 'collocation', src: c.colSrc },
        });
      }
    }
    return items;
  }

  getEntry(word: string): ItalianEntry | null {
    const keyword = word.trim();
    if (!keyword) return null;
    let row = this.exactQuery.get(keyword, keyword) as ItRow | undefined;
    // 🔴 两种情况要按归一列再查一次（撇号写法不同 / 输入没打重音符）：
    //    ① 精确匹配落空 —— 2026-08-17 之前这里只查 word 列，划词选中 all'alba（直撇号）
    //       查不到，库里存的是 all’alba（弯撇号）。约 2,000 个词形只有其中一种写法。
    //    ② 精确命中了一个空壳 —— fixes/merge_apostrophe_variants.py 把撇号异写的两行
    //       合并后，另一行内容全搬走了（行本身有意保留，可逆）。不回落就显示空白，
    //       合并反而让用户看到的更少。
    //    ⚠️ 空壳判据是「没有可见义项**且**不是任何词的变形」——
    //       只判"没有义项"会把变形形（accintolarlo 这类，本来就没有独立义项）
    //       一起踢去回落，落到别的词上。
    if (row && (this.hasContentQuery.get(row.id, row.id) as { n: number }).n === 0) {
      row = undefined;
    }
    if (!row) {
      const folded = keyword.replace(/[’‘ʼ´`＇]/g, "'");   // 保大小写，只折撇号
      row = (this.normQuery.get(itSearchNorm(keyword), folded) as ItRow | undefined)
        ?? (this.exactQuery.get(keyword, keyword) as ItRow | undefined);
    }
    if (!row) return null;
    const entry = this.mapEntry(row);
    entry.sources = sourcesForWord(this.db, entry.id, entry.word, 'it');
    entry.blank = isEmptyEntry(this.db, 'it', entry.id);
    // ⚠️ 用 **DB 里的词形**算哈希，不是用户输入的 —— 查询会走归一列（撇号/重音符/大小写）
    entry.tts = this.ttsFor(entry.word);

    // 解析每个原形词义（单层，供变位页内联展示各原形是什么意思）。
    for (const bw of entry.baseForms) {
      if (bw === entry.word) continue;
      const br = this.exactQuery.get(bw, bw) as ItRow | undefined;
      if (!br) continue;
      const bm = this.mapEntry(br, false);   // 内联块只要词头字段＋义项，见 mapEntry 的 full
      entry.bases.push({
        word: bm.word, pos: bm.pos, ipa: bm.ipa, aux: bm.aux,
        gender: bm.gender, senses: bm.senses,
      });
    }
    return entry;
  }

  // 合成音查找。**路径是算出来的，不查表**（见 TTS_VOICES 上方的契约说明）。
  //
  // 🔴 为什么还要 existsSync：路径算得出来 ≠ 文件一定在。
  //    只给**有频次**的 197,445 个词形生成（另外 130 万个在 wordfreq 里查不到，
  //    按方针④落到浏览器 TTS）；标点/符号条目也合成不出音频。
  //    让前端拿路径去试、靠 404 兜底要多一个来回，而 getEntry 本来就是一次请求
  //    ⇒ 在服务端 stat 一下（微秒级），把"有没有"直接写进返回的 JSON。
  //
  // ⚠️ 必须用 **DB 里的词形**算哈希，不能用用户输入的：查询会走归一列
  //    （撇号写法、重音符、大小写都可能不同），而音频是按 DB 词形生成的。
  ttsFor(word: string): ItalianTts[] {
    const out: ItalianTts[] = [];
    for (const v of TTS_VOICES) {
      const h = createHash('sha1').update(`${word}|${v.tag}`).digest('hex');
      const rel = `${h.slice(0, 2)}/${h}.m4a`;
      if (fs.existsSync(path.join(this.ttsDir, rel))) {
        out.push({ url: `/api/audio/it/${rel}`, voice: v.voice });
      }
    }
    return out;
  }

  /**
   * 搭配详情页（2026-09-14）。用户：「搭配我希望也有详情页，请按照现有格式配置」。
   *
   * 在此之前搭配只是词条页上一行死文字：2026-09-12 补了反查**搜得到**，但点不开，
   * 而搜索结果那一行点下去跳的是**所属词条**（`item.via.word`），不是短语自己。
   *
   * 🔴 `text` 用 `COLLATE NOCASE` 找、然后**一律改用库里那一版的写法**往下走：
   *    读者可能从地址栏敲进来大小写不同的一版，后面 `owners` / `parts` / 词头判断
   *    全是精确匹配，拿读者那一版去查会零零散散地落空。
   * 🔴 同一条短语可能挂在**多个词条**下（本门实测有几百条），所以 `owners` 是数组
   *    不是单值 —— 取第一条的老写法会让读者以为这个短语只跟一个词有关。
   */
  getPhrase(text: string): PhraseDetail | null {
    const rows = this.collocDetailQuery.all(text) as Array<{
      text: string; owner: string; zh: string | null; srcText: string | null;
    }>;
    if (rows.length === 0) return null;
    const canonical = rows[0].text;
    // 词头判断：短语本身就是词条时，前端直接跳真词条页（用户 2026-09-14 定）。
    // 2026-12-11：只有目标词条有内容才改跳（见 phraseHeadword）。
    return {
      lang: 'it',
      text: canonical,
      headword: phraseHeadword(this.db as never, canonical),
      // 多条行里挑第一条有值的：同一短语挂在两个词条下时，两行的译文是同一份，
      // 但**不保证两边都填了**（译文是按 collocation.id 落的，不是按 text）。
      zh: rows.map((r) => r.zh).find((x) => x) ?? null,
      srcText: rows.map((r) => r.srcText).find((x) => x) ?? null,
      owners: [...new Set(rows.map((r) => r.owner))],
      // 🔴 逐个候选写法去查，**第一个查得到的就用它**（`looseForms`：先原样、
      //    再剥首尾标点）。查得到的一律回填**库里那一版的写法** ——
      //    源头短语里 `Chile.` 带句点，词条是 `Chile`，链接文字得是后者。
      parts: phraseParts(canonical).map((w) => {
        for (const cand of looseForms(w)) {
          const hit = this.collocWordQuery.get(cand, cand) as { word: string } | undefined;
          if (hit) return { word: hit.word, clickable: true };
        }
        return { word: w, clickable: false };
      }),
    };
  }

  close() {
    this.db.close();
  }
}
