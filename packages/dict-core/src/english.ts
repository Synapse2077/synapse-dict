// ============================================================================
// 英语词典服务 —— 英语专属，自包含，**不引用其它语种**。
//
// 2026-09-08 阶段 8：**六门里唯一从零新建的**（其余五门是从老扁平版重写）。
//
// 🔴 为什么必须有这个文件：阶段 0 把老表 `stardict` 改名成 `legacy_dict` 之后，
//    `index.ts` 的通用 `DictionaryService` 读的那套扁平列（`definition`/`translation`）
//    整个不存在了 —— 探活当场报「库里没有 stardict 表」，**en 从可用语种里被摘掉**，
//    而且是 `index.ts` 那段注释里明写警告过的同一种故障。修探活不能先于建服务：
//    先修探活会让它通过、然后在第一个请求上 500 ——**把可见的宕机变成隐蔽的**。
//
// 🔴 `[[it-display-layer-stage8]]`：**「落库成功」证明不了「到达用户」。**
//    fr 那次 `french.ts` 里 `FROM audio` 出现 0 次，39 万条录音一个用户看不见。
//    本文件接的表要与库里非空的表逐一对上（回归闸 L1 查这件事）。
//
// ══════ 六条 en 独有、**与 de/pt/fr 都不同**的约束（写之前逐条核过库） ══════
//
// ① ⭐ **读者看到的词有三类，其中六成只有 ECDICT 释义** —— 五门都没有这个形态：
//      有 v3 义项      1,385,196  34.5%
//      仅 ECDICT·出版  2,419,312  **60.3%**   ← `legacy_gloss.published=1`
//      全库            4,012,702
//    ⇒ `getEntry` **必须两条腿走路**：没有 v3 义项时回落到 `legacy_gloss`。
//    🔴🔴 **2026-09-09 起这条变了**：`build_legacy_sense.py` 把老词典层那 242 万词的
//      词条级释义**拆成了义项级**（`sense_src.src='ecdict'`，2,766,843 条），
//      于是它们和 kaikki 那批**走同一条渲染路径**了。
//      ⇒ 「`senses` 空 + `legacy` 非空」不再是六成词的常态，只剩
//        3,899 条（释义里混着别的词典条目、有意不结构化）+ 少量残渣。
//      `legacy` 兜底**保留**，判据是「没有任何一条义项带中文」而不是「没有义项」。
//
// ② 🔴 **变形走 `entry_id` 是安全的** —— 实测 `inflection.entry_id` 非空
//    **535,784/535,784 = 100.0%**。de 那边是 9.3%（收尾单 C10 要求必须走 word_id），
//    **判据不能照抄**：每门语言这个数不一样，抄错一边就查不出九成变形。
//    本文件仍按 `word_id` 查（同样正确且更直接），把这条事实记在这里备查。
//
// ③ 🔴 **`sense` 表没有 `hidden` 列** —— 别照抄 pt 的 `COALESCE(s.hidden,0)=0`，
//    那会直接 SQL 报错。`hidden` 只在 `example` 和 `sense_relation` 上。
//
// ④ 🔴 **`alt_of` 全部挂在义项级**（义项级 174,449 ／ 词条级 **0**）——
//    与 de 相同，与 pt 相反。pt 那轮把义项级的话按词条级渲染，在 `banco`（银行）
//    页顶印出「异体 → banco de dados」，**那句话本身是错的**。
//    ⇒ 本文件**不建词条级 alt_of 查询**，从结构上杜绝。
//
// ⑤ 🔴 **`example_gloss` 现在是空的**（阶段 5e 还没跑）——
//    例句**没有中文也必须显示**。用 `LEFT JOIN`，绝不能拿中文当过滤条件，
//    否则 75.8 万条例句一条都出不来，而且数据层看不出任何异常。
//
// ⑥ ⭐ **ECDICT 尺子是 en 独有的产品价值**：`collins`/`oxford`/`exam_tag`/`bnc`/
//    `freq_rank` 五门都没有。考纲标签（zk/gk/cet4/cet6/ky/toefl/ielts/gre）直接透出，
//    不在这里翻译成中文 —— 映射表的家在 `packages/dict-labels`
//    （`[[dict-labels-package]]`：`App.tsx` 里不许再新增）。
//
// ⚠️ **大小写**：`Lead`(专名) 与 `lead`(铅) 是两个词条（阶段 1a 实测 NOCASE 会多挂
//    12,834 条污染）。⇒ **精确匹配优先**，模糊匹配只作兜底且不合并两者。
//    SQLite 的 `lower()` 只处理 ASCII —— en 全是 ASCII 所以这个坑对 en 不咬，
//    但别因此把这个写法抄给别人。
//
// ⚠️ **隐藏行一律不出现在读者面前**：`example.hidden=1`、`sense_relation.hidden=1`
//    （`derived` 699,687 ／ `related` 313,989 ／ `abbreviation` 80 是有意隐藏的，
//     数据在库里、展示层默认不显示 —— 显不显示是阶段 8 的决定，不是数据层的）。
//
// IPA 全语种**存裸**，斜杠由展示层统一加（`[[ipa-bare-storage-convention]]`）。
// ============================================================================

import { DatabaseSync } from 'node:sqlite';
import { EN_PRON_TAG_REGION_LABELS, enIsPlaceholderGloss } from '@synapse-dict/dict-labels';
// 词源号解析：与 de 共用一份（两门的 `sense` 都没有 `entry_id`，只能看 `src_ref` 的形状）。
import { etymKeyOfSrcRef } from './etym.js';
import { sourcesForWord, type SourceLink } from './sources.js';
import { isEmptyEntry } from './blank.js';
// 词条级关系去重：义项下已经印过的，词条级不再印一遍（见 relations.ts 的实测数字）。
import { dropDuplicatedAtSenseLevel } from './relations.js';
import { phraseParts, looseForms, phraseHeadword, type PhraseDetail } from './phrase.js';

export type EnglishSearchItem = {
  id: number;
  word: string;
  pos: string | null;
  brief: string | null;
  /** 该词形有没有 v3 义项；false = 只有 ECDICT 释义（六成的词是这种） */
  v3: boolean;
  /** 命中来自多词表达时，指向拥有它的词条（展示层据此显示来源与跳转）。 */
  via?: { word: string; kind: 'collocation'; src: string | null } | null;
};

export type EnglishRelationTarget = { word: string; clickable: boolean };
export type EnglishRelationGroup = { kind: string; targets: EnglishRelationTarget[] };
export type EnglishAltOf = { target: string; clickable: boolean };

export type EnglishExample = {
  /** 这条例句挂在哪个义项上（2026-12-01：搭配的「↗」跳回义项要用） */
  senseId: number | null;
  text: string;
  /** 中文译文；阶段 5e 之前**一律为 null，但例句照样要显示** */
  zh: string | null;
  /** 文献出处（书证）。en 有 63.4 万条带出处的引文，五门里比例最高 */
  ref: string | null;
  /** 源头给的现代英语转写（古英语/方言引文才有） */
  modern: string | null;
  /** B31：源头例句标签（`|` 分隔，绝大多数是 `collocation`；受控值域见 en/pipeline/example_tags.py） */
  tags: string | null;
};

export type EnglishSense = {
  id: number;
  rank: number;
  pos: string | null;
  en: string | null;
  zh: string | null;
  /** 中文的来源：model:def ／ template:form_of ／ ecdict-core ／ ecdict。
   *  展示层按它决定 `topic` 标签显不显示（两个来源的取值形状完全不同）。 */
  src: string | null;
  /** 词源号（维基词典的 Etymology 1/2/3…）。老词典层那 276 万条没有 ⇒ null。
   *
   *  ⭐ 用户 2026-09-12 看 `gore` 问「为什么有两轮名词/动词」——
   *  答案是它有**三个不同词源**（血/污物、刺戳、三角形地块），kaikki 按词源分块，
   *  每块各有名词和动词。而展示层「相邻同词性合组」**跨过了词源边界**：
   *  `gore` 词源①的动词（涂血于）与词源②的动词（用角刺戳）被并进同一个「动词」组。
   *  实测 en **9,375 个词**中招，其中 `and`/`have`/`do`/`say`/`get`/`make`/`know`
   *  这类 freq_rank<20000 的常用词有 **1,196 个**。
   *  ⇒ 展示层据此断组，并在多词源时印出「词源 ①②③」。 */
  etymKey: string | null;
  /** 语法/地区/语域/用法/学科 五桶标签，原样透出 */
  tags: { kind: string; value: string }[];
  relations: EnglishRelationGroup[];
  altOf: EnglishAltOf[];
  examples: EnglishExample[];
};

export type EnglishReading = {
  ipa: string;
  notation: string;
  region: string | null;
  /**
   * 2026-11-30：`region` 为空、但源头把地区写在了 `sounds[].tags` 里时，这里给出那个
   * **英文地区标签**（`Philippines` / `Northumbria` …，由 `EN_PRON_TAG_REGION_LABELS` 认定）。
   * 展示层用它当地区分组键、映射成中文；`region` 仍只管发音 locale。
   * ⚠️ 这不是新落库的列 —— 值从 `tags` 现算，库一个字节没动。
   */
  regionLabel: string | null;
  /** en-edition = kaikki ／ en-selfgen = 本项目 2026-07 自产的 11.6 万条 */
  src: string;
};

export type EnglishAudio = {
  file: string;
  url: string | null;
  region: string | null;
  /** tag ｜ filename ｜ speaker —— 判不出时 region 与本字段同为 null，不硬填 */
  regionSrc: string | null;
  speaker: string | null;
};

/** 这个词的一个变形（在原形页上显示）：`cat` → `cats` 复数 */
export type EnglishForm = { form: string; label: string | null; kind: string };
/** 这个词是谁的变形（在变形页上显示）：`cats` → `cat` 复数 */
export type EnglishFormOf = { base: string; label: string | null; kind: string; clickable: boolean };

/** ECDICT 尺子。五门都没有 —— 考纲标签是 en 最大的产品差异点 */
export type EnglishRulers = {
  collins: number | null;
  oxford: number | null;
  examTag: string | null;
  bnc: number | null;
  freqRank: number | null;
  freqZipf: number | null;
};

export type EnglishPhrase = {
  text: string; zh: string | null; src: string | null;
  /** 2026-12-11 P2：固定表达类型（页面按它分三组）。 */
  kind: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  /** 挂在哪条义项上（A 有；C 为 null）。 */
  senseId: number | null;
};

export type EnglishEntry = {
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
  /** App.tsx 按这个字段分派视图；缺了它前端会落到西语视图上 */
  lang: 'en';
  id: number;
  word: string;
  /** 这一页的数据来自哪些外部来源（B33①）。见 sources.ts —— 不可按语种想当然。 */
  sources: SourceLink[];
  /** 数据层全空（见 blank.ts）：页面明说「暂无可发布的释义」，不给空白页。 */
  blank: boolean;
  pos: string | null;
  isLemma: boolean;
  rulers: EnglishRulers;
  readings: EnglishReading[];
  audio: EnglishAudio[];
  senses: EnglishSense[];
  /** 2026-12-01：没挂在任何义项上的例句（`example.sense_id IS NULL`）。
   *  全库 131 条 / 82 词。原来算例句用的是 `JOIN sense`（内连接），这批**一条都没取过** ——
   *  契约闸 E1 改成「从库里查期望值」之后当场逮到。 */
  looseExamples: EnglishExample[];
  /** 2026-12-11 P2：多词表达（`phrase` 表，hidden=0）。 */
  collocations: EnglishPhrase[];
  /** 这个词有哪些变形（查 `inflection.base`）*/
  forms: EnglishForm[];
  /** 这个词是谁的变形（查 `inflection.word_id`）；`saw` 两者都非空是**合法**的 */
  formOf: EnglishFormOf[];
  /** 词条级关系（不属于任何单条义项）—— 12.1% 的可见关系在这里 */
  relations: EnglishRelationGroup[];
  /**
   * ECDICT 词条级释义。**六成的词只有这个**（见头部约束①）。
   * `senses` 为空而本字段非空是**正常形态**，不是缺陷。
   */
  legacy: { text: string; qual: string } | null;
  /**
   * 词源正文（2026-09-14）。键是 `EnglishSense.etymKey` 那个**不透明键**，
   * 值是**源头原文全文**（含那棵 "Etymology tree"）。
   *
   * 🔴 这里给全文，不给切好的第一句。用户 2026-09-14：「线上不会放 dump，只会放
   *    sqlite……我想看全部信息的时候能否查看」⇒ 数据层永远端全的，
   *    「只印第一句」是展示层拿 `etymologyBrief()` 自己切的，改判据不用回源。
   * ⚠️ 用 etymKey 当键而不是裸编号：`etymKeyOfSrcRef` 的注释说得很清楚，
   *    两个来源的编号不是同一个命名空间，裸数字会把两个不同的词并成一个。
   */
  etymologyTexts: Record<string, string>;
};

const HEAD = `id, word, pos, is_lemma, collins, oxford, exam_tag, bnc, freq_rank, freq_zipf`;

type EnRow = {
  id: number; word: string; pos: string | null; is_lemma: number;
  collins: number | null; oxford: number | null; exam_tag: string | null;
  bnc: number | null; freq_rank: number | null; freq_zipf: number | null;
};

export class EnglishDictService {
  readonly lang = 'en';
  private readonly db: DatabaseSync;
  private readonly q: Record<string, ReturnType<DatabaseSync['prepare']>>;
  /** 阶段 9 预计算缓存；表不存在时为 null ⇒ 全部走实时查询 */
  private readonly cached: ReturnType<DatabaseSync['prepare']> | null;

  private readonly etymEditions: string[];

  constructor(databasePath: string) {
    this.db = new DatabaseSync(databasePath, { readOnly: true });
    this.q = {
      // 词源正文（2026-09-14）。一个词的全部词源支，一次取完。
      // ⚠️ `etym_no` 是 TEXT（源头没编号时记 "0"），别拿它当数字比较。
      etymology: this.db.prepare(
        `SELECT edition, etym_no, text FROM etymology WHERE word_id = ? ORDER BY etym_no`),
      stats: this.db.prepare(
        `SELECT (SELECT COUNT(*) FROM dict) AS words,
                (SELECT COUNT(*) FROM sense) AS senses,
                (SELECT COUNT(*) FROM example) AS examples,
                (SELECT COUNT(*) FROM pronunciation) AS readings,
                (SELECT COUNT(*) FROM audio) AS audio`),
      // 🔴 精确匹配优先：`Lead` 与 `lead` 是两个词条，不合并
      exact: this.db.prepare(`SELECT ${HEAD} FROM dict WHERE word = ?`),
      // ⭐ 阶段 9 的预计算缓存（1–3 字符前缀）。**未命中 = 正确回退到实时查询，不是错误** ——
      //    表不存在也按未命中处理，所以 `cached` 是可空的。
      //    实测：`a` 105 ms → 缓存命中后 <1 ms；4 字符起实时查询本来就在 1 ms 内。
      // 前缀搜索：常用词优先（ECDICT 词频升序，NULL 排最后），再按词形长度
      prefix: this.db.prepare(
        `SELECT id, word, pos,
                EXISTS(SELECT 1 FROM sense s WHERE s.word_id = dict.id) AS v3
           FROM dict WHERE word LIKE ? ESCAPE '\\'
          ORDER BY (word = ?) DESC,
                   CASE WHEN freq_rank IS NULL THEN 1 ELSE 0 END,
                   freq_rank ASC, length(word) ASC, word ASC
          LIMIT ?`),
      // 摘要：v3 中文优先，没有就用 ECDICT 词条级中文（六成的词走这条）
      briefZh: this.db.prepare(
        `SELECT g.text FROM sense s JOIN sense_gloss g
                ON g.sense_id = s.id AND g.lang = 'zh'
          WHERE s.word_id = ? ORDER BY s.rank LIMIT 1`),
      briefLegacy: this.db.prepare(
        `SELECT text FROM legacy_gloss WHERE word_id = ? AND published = 1`),
      // 2026-12-02（用户定）：有 kaikki 定义就不用 ECDICT —— 摘要也要遵守，
      //   否则页面已经隐藏、侧栏还印着 ECDICT 的中文（`oneself` 当场不一致）。
      hasKaikki: this.db.prepare(
        `SELECT 1 FROM sense s JOIN sense_gloss g
           ON g.sense_id = s.id AND g.lang = 'en'
         WHERE s.word_id = ? LIMIT 1`),
      senses: this.db.prepare(
        // 🔴 `src` 必须带出去：`topic` 桶的取值**两个来源形状完全不同** ——
        //    kaikki 是上千种英文 slug（`natural-sciences`），有意不显示；
        //    老词典层是中文短码（`计`／`医`／`化`），**自解释、正是读者要的**。
        //    ⇒ 让视图按来源决定显不显示，而不是拿"是不是中文"当判据。
        `SELECT s.id, s.rank, s.pos,
                (SELECT text FROM sense_gloss WHERE sense_id = s.id AND lang='en'
                  ORDER BY seq LIMIT 1) AS en,
                (SELECT text FROM sense_gloss WHERE sense_id = s.id AND lang='zh'
                  ORDER BY seq LIMIT 1) AS zh,
                (SELECT src FROM sense_gloss WHERE sense_id = s.id AND lang='zh'
                  ORDER BY seq LIMIT 1) AS src,
                -- 🔴 词源号（2026-09-12）。sense 表没有 entry_id（it/fr/pt 有，en/de 没有），
                --    唯一的线索是 sense_src.src_ref：
                --        en-edition:gore:noun:1:0#0
                --        └─ src ─┘ └词┘ └pos┘ │ └seq┘
                --                          词源号 ┘
                --    实测一条 sense 恰好挂一条 sense_src（4,546,120 组全是 1:1），不会取错。
                -- ⚠️ 这一段里**一个反引号都不能有** —— 整条 SQL 在 TS 模板字符串里，
                --    反引号会当场把模板截断（第一版就是这么挂的）。拆解见
                --    etymKeyOfSrcRef() 的注释。
                (SELECT src_ref FROM sense_src WHERE sense_id = s.id LIMIT 1) AS srcRef
           FROM sense s WHERE s.word_id = ? ORDER BY s.rank`),
      tags: this.db.prepare(
        `SELECT t.sense_id, t.kind, t.value FROM sense_tag t
           JOIN sense s ON s.id = t.sense_id WHERE s.word_id = ?`),
      // ⚠️ hidden=1 的（derived/related）不给读者看
      relBySense: this.db.prepare(
        `SELECT r.sense_id, r.kind, r.target,
                EXISTS(SELECT 1 FROM dict d WHERE d.word = r.target) AS ok
           FROM sense_relation r JOIN sense s ON s.id = r.sense_id
          WHERE s.word_id = ? AND r.kind <> 'alt_of' AND r.hidden = 0`),
      // 🔴 **词条级关系也要出** —— 实测 109,195 条可见关系（**12.1%**）挂在词条级
      //    （`sense_id IS NULL`），只渲染义项级会让它们一条都到不了读者：
      //    `run → antonym: rise ／ hypernym: move ／ hyponym: bolt, flee` 都是正经内容。
      //    ⚠️ 这与下面 alt_of 那条**不冲突**：alt_of 在 en 是义项级 174,449、词条级 0，
      //       所以那一路有意不建；关系不是。**逐条量过再定，不按印象统一处理。**
      relByEntry: this.db.prepare(
        `SELECT r.kind, r.target,
                EXISTS(SELECT 1 FROM dict d WHERE d.word = r.target) AS ok
           FROM sense_relation r
          WHERE r.word_id = ? AND r.sense_id IS NULL
            AND r.kind <> 'alt_of' AND r.hidden = 0`),
      // ④ alt_of 只在义项级 —— 不建词条级查询
      altBySense: this.db.prepare(
        `SELECT r.sense_id, r.target,
                EXISTS(SELECT 1 FROM dict d WHERE d.word = r.target) AS ok
           FROM sense_relation r JOIN sense s ON s.id = r.sense_id
          WHERE s.word_id = ? AND r.kind = 'alt_of' AND r.hidden = 0`),
      // 2026-12-01：词条级例句（`sense_id IS NULL`）—— 内连接取不到，单独查。
      collocDetail: this.db.prepare(
        `SELECT c.text AS text, d.word AS owner,
                (SELECT text FROM phrase_gloss WHERE phrase_id=c.id AND lang='zh') AS zh
           FROM phrase c JOIN dict d ON d.id = c.word_id
          WHERE c.text = ? COLLATE NOCASE AND COALESCE(c.hidden,0)=0
          ORDER BY d.word`),
      collocWord: this.db.prepare(
        `SELECT word FROM dict WHERE word = ? OR word_norm = ? LIMIT 1`),
      collocSearchByText: this.db.prepare(
        `SELECT c.text AS phrase, c.src AS colSrc, c.word_id AS wordId, d.word AS owner,
                (SELECT text FROM phrase_gloss WHERE phrase_id=c.id AND lang='zh') AS zh
           FROM phrase c JOIN dict d ON d.id = c.word_id
          WHERE c.text LIKE ? COLLATE NOCASE AND COALESCE(c.hidden,0)=0
          ORDER BY c.text COLLATE NOCASE LIMIT ?`),
      collocSearchByNorm: this.db.prepare(
        `SELECT c.text AS phrase, c.src AS colSrc, c.word_id AS wordId, d.word AS owner,
                (SELECT text FROM phrase_gloss WHERE phrase_id=c.id AND lang='zh') AS zh
           FROM phrase c JOIN dict d ON d.id = c.word_id
          WHERE c.text_norm LIKE ? COLLATE NOCASE AND COALESCE(c.hidden,0)=0
          ORDER BY c.text_norm COLLATE NOCASE LIMIT ?`),
      collocations: this.db.prepare(
        `SELECT c.text, c.src, c.kind, c.sense_id AS senseId,
                (SELECT text FROM phrase_gloss WHERE phrase_id = c.id AND lang = 'zh') AS zh
           FROM phrase c WHERE c.word_id = ? AND COALESCE(c.hidden, 0) = 0
          ORDER BY CASE c.kind WHEN 'collocation' THEN 2 WHEN 'proverb' THEN 1 ELSE 0 END, c.rank`),
      looseExamples: this.db.prepare(
        `SELECT e.sense_id AS senseId, e.text, e.ref, e.src_translation AS modern, e.tags,
                (SELECT text FROM example_gloss WHERE example_id = e.id AND lang='zh') AS zh
           FROM example e
          WHERE e.word = ? AND e.sense_id IS NULL AND e.hidden = 0
          ORDER BY e.id`),
      // ⑤ LEFT JOIN —— 中文还没买，例句照样要出来
      examples: this.db.prepare(
        `SELECT e.sense_id AS senseId, e.text, e.ref, e.src_translation AS modern, e.tags,
                (SELECT text FROM example_gloss WHERE example_id = e.id AND lang='zh') AS zh
           FROM example e JOIN sense s ON s.id = e.sense_id
          WHERE s.word_id = ? AND e.hidden = 0
          ORDER BY e.id`),
      // 🔴 **必须 DISTINCT**：`pronunciation` 是**按 entry 存的**，`cat` 有十几个
      //    entry（adj/noun/verb × 多个词源），同一个读音会重复十几遍。
      //    实测 `cat` 56 条 → 按 (ipa,notation,region) 去重后 **9 条**。
      //    ⚠️ 数据没错（每个 entry 确实有那个读音），**错的是照搬 de 的查询**：
      //       de 的 `pronunciation` 也带 entry_id，但德语一词多 entry 的情况少得多，
      //       它没去重也看不出来。判据要按**这门语言的形状**定。
      //    ⇒ `pos` 有意不出现在去重键里：同一读音跨词性重复，读者不需要看十遍。
      //    ⚠️ `src` **不能进 DISTINCT** —— 同一读音在 `en-edition` 和 `en-selfgen`
      //       各有一行，带上 src 又变成两行（`cat` 的 `/ˈkæt/·uk` 出现两次）。
      //       读者不需要看来源；来源在库里，回归闸查得到。
      // 🔴 2026-11-02（EN_PLAN §16.7①）：地区内的顺序＝**主读音在前、其余按源头列出的顺序**（源头给的在我们生成的前面）。
      //    原来是 `ORDER BY …, notation, ipa`（IPA 字母序）⇒ 每个地区印在第一、做成可点按钮的那条是任意的
      //    （`curious` 英式第一条是边缘转写 `/ˈkjɵːɹɪjəs/`）。`is_primary` 由 `en/fixes/fill_is_primary.py` 填，回归闸 A16 守。
      // 2026-11-30：多取一列 `tags` —— 地区有时只写在 tags 里（`Philippines` 等），
      //    `region` 列为空，展示层因此把它印成「未标注」。
      readings: this.db.prepare(
        `SELECT ipa, notation, region, MIN(src) AS src, MIN(tags) AS tags FROM pronunciation
          WHERE word_id = ? GROUP BY ipa, notation, region
          ORDER BY (region IS NULL), region, MAX(is_primary) DESC,
                   MIN(CASE WHEN src = 'en-edition' THEN id END) IS NULL, MIN(id)`),
      audio: this.db.prepare(
        `SELECT file, COALESCE(url_ogg, url_mp3, url_wav, url_other) AS url,
                region, region_src, speaker
           FROM audio WHERE word = ? ORDER BY (region IS NULL), region, id`),
      // 🔴🔴 **`inflection` 的方向：`word_id` 是变形本身，`base` 是原形。**
      //    我第一版查 `WHERE word_id = ?`，问的是「这个词是谁的变形」——
      //    在 `cat` 页上返回 **0 条**，而 `cat` 明明有 cats / catted / catting。
      //    渲染出来才看见（`[[it-display-layer-stage8]]`：数据全绿≠到达用户）。
      //    ⇒ **两个方向都要，是两件事**：
      //      `forms`  = 这个词有哪些变形（查 base）—— 在 `cat` 页上显示
      //      `formOf` = 这个词是谁的变形（查 word_id）—— 在 `cats` 页上显示
      //    ⚠️ 查 **`base_id`（整数外键）不查 `base`（文本）**：表上本来就有
      //       `idx_infl_base ON inflection(base_id)`。我第一版按文本查，撞上
      //       **全表扫 53.5 万行 ＝ 单个词条页 197 ms**，然后又给 `base` 建了一个
      //       冗余索引 —— **加索引之前先看表上有什么**
      //       （`[[refactor-mindset-code-quality]]`）。实测 `base_id` 99.8% 非空、
      //       与 `base` 文本零不一致；空的那 960 条是阶段 2 的悬空 base，
      //       本来就查不到对应词条。整数比较还顺带避开了文本 collation 的坑。
      forms: this.db.prepare(
        `SELECT DISTINCT d.word AS form, i.label_zh AS label, i.kind
           FROM inflection i JOIN dict d ON d.id = i.word_id
          WHERE i.base_id = ? ORDER BY i.id`),
      formOf: this.db.prepare(
        `SELECT i.base, i.label_zh AS label, i.kind,
                EXISTS(SELECT 1 FROM dict d WHERE d.word = i.base) AS ok
           FROM inflection i WHERE i.word_id = ? ORDER BY i.id`),
      legacy: this.db.prepare(
        `SELECT text, qual FROM legacy_gloss WHERE word_id = ? AND published = 1`),
    };

    // 抽过哪些版 —— **构造时算一次**（六门共 4–6 行的小表，不必每开一个词条页查一遍）。
    // ⚠️ 表可能还不存在（这门还没跑 `scripts/ingest_etymology.py`）⇒ 兜到空数组，
    //    空数组的意思是「一版都没抽」，展示层对所有词源块一律闭嘴 —— 那是对的。
    this.etymEditions = (() => {
      try {
        return (this.db.prepare('SELECT DISTINCT edition FROM etymology').all() as Array<{
          edition: string }>).map((x) => x.edition);
      } catch { return []; }
    })();
    // 🔴 缓存表可能不存在（阶段 9 未跑 / 旧库）⇒ 准备语句要容错，**不是致命错**
    let cached: ReturnType<DatabaseSync['prepare']> | null = null;
    try {
      cached = this.db.prepare(
        `SELECT d.id, d.word, d.pos,
                EXISTS(SELECT 1 FROM sense s WHERE s.word_id = d.id) AS v3
           FROM search_prefix p JOIN dict d ON d.id = p.word_id
          WHERE p.prefix = ? ORDER BY p.rank LIMIT ?`);
    } catch { cached = null; }
    this.cached = cached;
  }

  getStats() {
    return this.q.stats.get() as Record<string, number>;
  }

  search(query: string, limit = 20): EnglishSearchItem[] {
    const kw = query.trim();
    if (!kw) return [];
    type Row = { id: number; word: string; pos: string | null; v3: number };
    let rows = (this.cached?.all(kw, limit) ?? []) as Row[];
    if (rows.length === 0) {
      const esc = kw.replace(/[\\%_]/g, (m) => `\\${m}`);
      rows = this.q.prefix.all(`${esc}%`, kw, limit) as Row[];
    }
    const items: EnglishSearchItem[] = rows.map((r) => ({
      id: r.id,
      word: r.word,
      pos: r.pos,
      v3: !!r.v3,
      brief: this.briefOf(r.id),
    }));
    // 词头没填满时，用剩下的名额反查多词表达（与五门同一口径：词头永远优先）。
    if (items.length < limit) {
      const like = `${kw}%`;
      const seen = new Set(items.map((x) => x.word.toLowerCase()));
      type ColHit = { phrase: string; colSrc: string | null; wordId: number;
        owner: string; zh: string | null };
      const hits = [
        ...(this.q.collocSearchByText.all(like, limit) as ColHit[]),
        ...(this.q.collocSearchByNorm.all(like, limit) as ColHit[]),
      ];
      for (const c of hits) {
        if (items.length >= limit) break;
        const k = c.phrase.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        items.push({ id: c.wordId, word: c.phrase, pos: null, brief: c.zh,
          v3: false, via: { word: c.owner, kind: 'collocation', src: c.colSrc } });
      }
    }
    return items;
  }

  /** 多词表达详情页（2026-12-11 P2）。`hidden=1` 的行不返回（B41）。 */
  getPhrase(text: string): PhraseDetail | null {
    const rows = this.q.collocDetail.all(text) as Array<{
      text: string; owner: string; zh: string | null }>;
    if (rows.length === 0) return null;
    const canonical = rows[0].text;
    // 2026-12-11：只有目标词条有内容才改跳（见 phraseHeadword）。
    return {
      lang: 'en',
      text: canonical,
      headword: phraseHeadword(this.db as never, canonical),
      zh: rows.map((r) => r.zh).find((x) => x) ?? null,
      srcText: null,
      owners: [...new Set(rows.map((r) => r.owner))],
      parts: phraseParts(canonical).map((w) => {
        for (const cand of looseForms(w)) {
          const hit = this.q.collocWord.get(cand, cand) as { word: string } | undefined;
          if (hit) return { word: hit.word, clickable: true };
        }
        return { word: w, clickable: false };
      }),
    };
  }

  /** 摘要：v3 中文 → ECDICT 中文。**没有 v3 义项不等于没有内容**（约束①） */
  private briefOf(wordId: number): string | null {
    // 2026-12-01（用户定）：`暂无…释义` 是 ECDICT 的占位符，不是摘要 ——
    //   侧栏以前会显示「paternate / 暂无对应参考释义」，像它有一条释义似的。
    const a = this.q.briefZh.get(wordId) as { text: string } | undefined;
    if (a?.text && !enIsPlaceholderGloss(a.text)) return a.text;
    // 2026-12-02（用户定）：**有 kaikki 数据就不用 ECDICT**。
    //   摘要是读者最先看到的中文，不能页面按规则隐藏了、侧栏还留着 ECDICT。
    if (this.q.hasKaikki.get(wordId)) return null;
    const b = this.q.briefLegacy.get(wordId) as { text: string } | undefined;
    if (b?.text && !enIsPlaceholderGloss(b.text)) return b.text.split('\n')[0];
    return null;
  }

  private sensesOf(wordId: number): EnglishSense[] {
    const rows = this.q.senses.all(wordId) as Array<{
      id: number; rank: number; pos: string | null; en: string | null; zh: string | null;
      src: string | null;
    }>;
    if (rows.length === 0) return [];
    const tagBy = new Map<number, { kind: string; value: string }[]>();
    for (const t of this.q.tags.all(wordId) as Array<{
      sense_id: number; kind: string; value: string }>) {
      const arr = tagBy.get(t.sense_id) ?? [];
      arr.push({ kind: t.kind, value: t.value });
      tagBy.set(t.sense_id, arr);
    }
    const relBy = new Map<number, Map<string, EnglishRelationTarget[]>>();
    for (const r of this.q.relBySense.all(wordId) as Array<{
      sense_id: number; kind: string; target: string; ok: number }>) {
      const m = relBy.get(r.sense_id) ?? new Map<string, EnglishRelationTarget[]>();
      const arr = m.get(r.kind) ?? [];
      arr.push({ word: r.target, clickable: !!r.ok });
      m.set(r.kind, arr);
      relBy.set(r.sense_id, m);
    }
    const altBy = new Map<number, EnglishAltOf[]>();
    for (const r of this.q.altBySense.all(wordId) as Array<{
      sense_id: number; target: string; ok: number }>) {
      const arr = altBy.get(r.sense_id) ?? [];
      arr.push({ target: r.target, clickable: !!r.ok });
      altBy.set(r.sense_id, arr);
    }
    const exBy = new Map<number, EnglishExample[]>();
    for (const e of this.q.examples.all(wordId) as Array<{
      senseId: number; text: string; ref: string | null;
      modern: string | null; zh: string | null; tags: string | null }>) {
      const arr = exBy.get(e.senseId) ?? [];
      arr.push({ senseId: e.senseId, text: e.text, zh: e.zh, ref: e.ref, modern: e.modern, tags: e.tags });
      exBy.set(e.senseId, arr);
    }
    return rows.map((r) => ({
      id: r.id, rank: r.rank, pos: r.pos, en: r.en, zh: r.zh, src: r.src,
      etymKey: etymKeyOfSrcRef((r as { srcRef?: string | null }).srcRef),
      tags: tagBy.get(r.id) ?? [],
      relations: [...(relBy.get(r.id) ?? new Map())].map(([kind, targets]) => ({ kind, targets })),
      altOf: altBy.get(r.id) ?? [],
      examples: exBy.get(r.id) ?? [],
    }));
  }

  getEntry(word: string): EnglishEntry | null {
    const row = this.q.exact.get(word) as EnRow | undefined;
    if (!row) return null;
    const legacy = this.q.legacy.get(row.id) as { text: string; qual: string } | undefined;
    return {
      lang: 'en',
      id: row.id,
      word: row.word,
      sources: sourcesForWord(this.db, row.id, row.word, 'en'),
      blank: isEmptyEntry(this.db, 'en', row.id),
      pos: row.pos,
      isLemma: !!row.is_lemma,
      rulers: {
        collins: row.collins, oxford: row.oxford, examTag: row.exam_tag,
        bnc: row.bnc, freqRank: row.freq_rank, freqZipf: row.freq_zipf,
      },
      looseExamples: this.q.looseExamples.all(row.word) as EnglishExample[],
      collocations: this.q.collocations.all(row.id) as EnglishPhrase[],
      readings: (this.q.readings.all(row.id) as Array<EnglishReading & { tags: string | null }>)
        .map((r) => {
          // 只在 `region` 为空时才看 tags —— region 已经有了就不拿标签覆盖它。
          let regionLabel: string | null = null;
          if (!r.region && r.tags) {
            try {
              const arr = JSON.parse(r.tags) as unknown;
              if (Array.isArray(arr)) {
                regionLabel = arr.find(
                  (t): t is string => typeof t === 'string' && t in EN_PRON_TAG_REGION_LABELS,
                ) ?? null;
              }
            } catch { /* 坏 JSON 就当没有标签，不猜 */ }
          }
          const { tags: _tags, ...rest } = r;
          return { ...rest, regionLabel };
        }),
      audio: (this.q.audio.all(row.word) as Array<{
        file: string; url: string | null; region: string | null;
        region_src: string | null; speaker: string | null }>).map((a) => ({
          file: a.file, url: a.url, region: a.region,
          regionSrc: a.region_src, speaker: a.speaker,
        })),
      senses: this.sensesOf(row.id),
      relations: (() => {
        // 🔴 `sense_id IS NULL` 这个过滤**不够**：同一条 (词, 类型, 目标) 在库里
        //    可以有两行（一行带归属、一行不带），两级各取一行就印两遍。
        //    实测 en 4,050 组，`-ette` 页上「-cule」出现 2 次。见 relations.ts。
        const atSense = this.q.relBySense.all(row.id) as Array<{
          kind: string; target: string }>;
        const rows2 = dropDuplicatedAtSenseLevel(
          this.q.relByEntry.all(row.id) as Array<{
            kind: string; target: string; ok: number }>, atSense);
        const m = new Map<string, EnglishRelationTarget[]>();
        for (const rr of rows2) {
          const a = m.get(rr.kind) ?? [];
          a.push({ word: rr.target, clickable: !!rr.ok });
          m.set(rr.kind, a);
        }
        return [...m].map(([kind, targets]) => ({ kind, targets }));
      })(),
      forms: this.q.forms.all(row.id) as EnglishForm[],
      formOf: (this.q.formOf.all(row.id) as Array<{
        base: string; label: string | null; kind: string; ok: number }>).map((i) => ({
          base: i.base, label: i.label, kind: i.kind, clickable: !!i.ok,
        })),
      legacy: legacy ?? null,
      // 词源正文（2026-09-14）。键用 `etymKeyOfSrcRef` 拼出来的同一把**不透明键**，
      // 这样视图拿 `sense.etymKey` 就能直接查，不必去解析那个键的内部结构。
      // ⚠️ `en-edition` 这个前缀不是硬写的，是从本词条自己的义项里取的 ——
      //    硬写就会在源头多出一层（`kk-en` 之类）时一声不吭地全查不到
      //    （`[[criteria-narrower-than-you-think]]`：de 那次桥只认 `de-edition`）。
      // 键 ＝ `${edition}:${etym_no}`，与 `etymKeyOfSrcRef` 拼出来的那把**逐字一致**。
      // 🔴 `edition` 是入库时就按**展示层会用的那个前缀**写进去的
      //    （`scripts/ingest_etymology.py`），所以这里不需要再从义项里推 ——
      //    第一版在这里推前缀，多一处会漂开的判据。
      etymologyEditions: this.etymEditions,
      etymologyTexts: Object.fromEntries(
        (this.q.etymology.all(row.id) as Array<{
          edition: string; etym_no: string; text: string }>)
          .map((r2) => [`${r2.edition}:${r2.etym_no}`, r2.text])),
    };
  }

  close() { this.db.close(); }
}
