// ============================================================================
// 韩语词典服务。2026-09-25（阶段 9）。
//
// ═══ 🔴 五处和前七门不一样，照抄会静默出错 ═══
//
// ① **搜索一律走 `word_norm`，绝不用 `COLLATE NOCASE`。**
//    与 ja 同一个坑：SQLite 的 NOCASE / `lower()` 只折 ASCII，对谚文完全无效。
//    ko 的 `word_norm` 是 **NFC**（`criteria.norm_ko`）。实测库里
//    `word <> word_norm` 的行是 **0** —— 源头两版词头本来就是 NFC。
//    ⚠️ 所以归一在**查询侧**才有用：macOS 输入法产出 **NFD**（`한` 拆成 ㅎ+ㅏ+ㄴ），
//      长得一模一样、字节不同、`=` 匹配不上。⇒ JS 这边必须 `normalize('NFC')`。
//
// ② **四套罗马字只显示 RR。** 库里存了 revised / revised-translit / MR / Yale
//    四套（用户 2026-09-20 拍板「四套全存，页面只显示 RR」）。
//    🔴 本文件**只 SELECT `roman_rr`** —— 另三套连查都不查。
//    回归闸扫展示层源码盯这一条，所以别为了"顺手"把它们一起端出去。
//
// ③ **读音要读 `notation` 决定定界符。** 音标裸存（八语种统一约定），
//    而韩语 98.6% 是**窄式**（`[ka̠]`，带音变的实际音值），不是音位式。
//    印成 `/…/` 是错的。`notation` ∈ narrow|phonemic|bare，bare ＝源头没说，
//    **不许替源头猜**（印裸串）。
//    ⭐ 另有 `hangeul_phonetic`（发音形谚文，`읽다` 实际读作 `익따`）——
//      **拉丁七门都没有这一层**，它比 IPA 对中文读者更直观。
//
// ④ **变形块是 ko 独有的显示难题。** 实测 `걷다` 有 **169** 个活用形，
//    **5,932 个词元有 100 个以上**（近一半）。拉平列出来没法看，
//    而 de/pt 那种 `LIMIT 200` 截断对韩语是错的 —— 韩语活用表的惯例是
//    **按敬语阶×时制×语气排成表**。⇒ 本文件**按 `label_zh` 分组返回**，不截断。
//    🔴 `generated` 标出「这张表是按规则生成的」（`src='rule'`，阶段 8 后补，
//      745,037 行）—— 实测残差 ≈322 个错误词形（K18）。
//      **读者有权知道哪一格是源头给的、哪一格是我们算的**；
//      把两者印成一样就是拿生成物冒充源头。
//
// ⑤ **`sense.hidden=1` 有 200,207 条**（全库义项的 72%）。那是 K10：
//    源头挂在这些义项下的"释义"其实是**元描述**（讲这个词**怎么写**，
//    不是它**什么意思**），阶段 8 搬走之后义项成了空壳。
//    🔴 服务层一律 `hidden = 0`。⚠️ 但**不要在展示层把这件事抹平** ——
//      这些词点进去只有汉字表记和读音、没有释义，那是**真实的库存状态**，
//      `[[dont-recast-deliverables-as-junk]]` 的反面：不许用体面的兜底把缺口藏起来。
//      `it-display-layer-stage8` 的教训原话：**兜底越体面缺陷越难发现**。
//
// ⑥ **关系词有两个字段，`target` 显示、`targetNorm` 链接，别混用。**
//    源头的 target 带 wiktextract 的专名标记和汉字括号注：`^팔도`、`경마(競馬)`。
//    拿它直接比 `word_norm`，实测 **34.6% 的关系词点下去是空白页**；
//    按阶梯判据解析之后能链上的是 **68.78%**
//    （`ko/pipeline/resolve_relation_targets.py`）。
//    🔴 括号里的汉字**不许在显示里抹掉** —— `부인(婦人)` / `부인(否認)` 是两个词，
//      而我们只有**词形级**的页面，抹掉它读者就分不清点过去看哪一条（K20）。
//    🔴 `hanja_spelling` / `alt_hanja` 这两类**根本不该渲染成链接**：
//      目标是 `換面相訟` 这种多字汉字串，我们没有这种词头（51,254 条里 43,547 条
//      查不到）。那不是缺陷 —— 汉字表记是**注**不是词。
//      判据在 `dict-labels` 的 `KO_ANNOTATION_KINDS`，**不要在这儿再抄一份**
//      （`[[refactor-mindset-code-quality]]`：同一文件里两张重复映射表已经发生过）。
//    ⇒ 排掉那一族之后，真正当链接渲染的 204,185 条里空链 **17.69%**。
// ============================================================================
import { DatabaseSync } from 'node:sqlite';
import { sourcesForWord, type SourceLink } from './sources.js';
import { isEmptyEntry } from './blank.js';
import { phraseParts, looseForms, phraseHeadword, type PhraseDetail } from './phrase.js';

export type KoreanSearchItem = {
  id: number;
  word: string;
  /** 修正罗马字（RR）。搜索结果带它 —— 中文读者靠它认音，谚文认不出来。 */
  roman: string | null;
  brief: string | null;
  pos: string | null;
  /** 有值 ＝ 这条不是词头本身，是从多词表达表反查到的；点击落到 `via.word`。 */
  via?: { word: string; kind: 'collocation'; src: string | null } | null;
};

/** 2026-12-24（P2-ko）：多词表达。数据来自 `phrase` 表（已过滤 `hidden=0`）。 */
export type KoreanPhrase = {
  text: string; zh: string | null; src: string | null;
  srcText: string | null;
  kind: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  senseId: number | null;
};

/** 一条读音。`notation` 决定展示层加 `[ ]` 还是 `/ /` 还是裸印。 */
export type KoreanPronunciation = {
  ipa: string;
  notation: 'narrow' | 'phonemic' | 'bare';
  /** 发音形谚文（`익따`）—— ko 独有。 */
  hangeul: string | null;
  region: string | null;
  /** 来源；`g2p` ＝ 我们按 표준발음법 算的，不是源头给的。 */
  src: string;
  /** 跨版背书：≥2 版给出同一个读音（`src` 里含 `+`）。 */
  endorsed: boolean;
};

export type KoreanRelation = {
  kind: string;
  /**
   * 🔴 **源头原文，照原样显示**（`경마(競馬)`、`^팔도`）。括号里的汉字是
   * 给读者的信息：`부인(婦人)` 与 `부인(否認)` 是两个词。**不要拿它当链接。**
   */
  target: string;
  /**
   * 链接落点：解析出来的词头（`경마` / `팔도`），查不到就 `null`。
   * 见 `ko/pipeline/resolve_relation_targets.py` 的阶梯式判据。
   */
  targetNorm: string | null;
  /**
   * K20（2026-11-11）：边指向的**那个词条**（`sense_relation.target_entry_id`），认不准就 `null`。
   * 有它时链接落到 `targetEntryWord` 并高亮那个词条的义项；`부인(否認)` 不再只落到「부인 这个词形」。
   */
  targetEntryId: number | null;
  /** 那个词条的词头（多字汉字目标 `不明` 锚到的是 `불명`，与 `targetNorm` 不同）。 */
  targetEntryWord: string | null;
  /**
   * 目标的中文释义，给读者判断要不要点。
   * 🔴 K20：有词条锚 ⇒ 取那个词条的；没有 ⇒ 目标词形下**每个词条各一句、最多 3 个**，用「／」隔开。
   *    原来取「词形下排第一的那句」，同形异义时 47% 是别的词（`조정(朝廷)` 提示「划船」）。
   */
  zh: string | null;
  /**
   * 源头给的标签数组（JSON 字符串）。展示层用 `koRelationTagLabels()` 取中文名，
   * 认不出的码**不印**。🔴 这一列里躺着南北变体（`variety-kp` / `North-Korea`
   * 共 64 条）、规范判断（`nonstandard` 53）、语感对立（`strong`/`weak` 65）——
   * 建库起就有，而展示层到 2026-09-27 才读它。
   */
  tags: string | null;
};

export type KoreanRelationGroup = { kind: string; items: KoreanRelation[] };

/**
 * K20：关系链接的悬停提示。有词条锚 ⇒ 那个词条的第一句（锚到的词条没有中文就**不给**，不退回别的同形词）；
 * 没锚 ⇒ 目标词形下每个词条各一句，去重、最多 3 个，用「 ／ 」隔开（用户 2026-11-11 选的 ①：列全候选，不猜）。
 */
export function relationTooltip(anchor: number | null, anchored: string | null,
                                candidates: string | null): string | null {
  if (anchor != null) return anchored;
  if (!candidates) return null;
  const seen: string[] = [];
  for (const z of candidates.split(String.fromCharCode(31))) {
    if (z && !seen.includes(z)) seen.push(z);
  }
  return seen.length ? seen.slice(0, 3).join(' ／ ') : null;
}

export type KoreanSense = {
  id: number;
  /** K20：义项属于哪个词条 —— 关系链接带着词条锚跳过来时，按它滚到并高亮。 */
  entryId: number | null;
  /** 所属词条的汉字表记 —— 同形异源每个词条各一个（`가사` 四条各是 歌詞/家事/假死/袈裟）。 */
  hanja: string | null;
  etymNo: string | null;
  /** `${版}:${etym_no}` —— 八门共用 `<EtymologyNote>` 的键（见 senses 查询的注释）。 */
  etymKey: string | null;
  pos: string | null;
  zh: string | null;
  en: string | null;
  /** 本语言（韩语）释义 —— 三语方针里的第三种。 */
  ko: string | null;
  /** 中文释义是模型译的还是源头白送的。⚠️ 读者不必看见，验收要能分开。 */
  zhFromModel: boolean;
  /** 义项标签（`sense_tag`，2026-12-25 照 ja）：五桶分开给，展示层各有画法。 */
  topics: string[];
  registers: string[];
  regions: string[];
  grammar: string[];
  usage: string[];
  relations: KoreanRelationGroup[];
};

export type KoreanExample = {
  senseId: number | null;
  text: string;
  zh: string | null;
  en: string | null;
  ref: string | null;
  roman: string | null;
  /** B31：源头例句标签（`|` 分隔，受控值域见 ko/pipeline/criteria.py） */
  tags: string | null;
};

/** 活用表的一行：一个语法位置 → 一个或多个形式。 */
export type KoreanInflectionRow = {
  label: string;
  forms: string[];
  /** 这一行是按规则生成的（`src='rule'`），不是源头给的。 */
  generated: boolean;
};

export type KoreanEntryView = {
  /** 词条 id —— 义项的 `entryId` 与它对得上，汉字表记按词条挂。 */
  id: number;
  /** 这个词条的汉字表记（`환면상송（換面相訟）` 的 `換面相訟`）。 */
  hanja: string | null;
  pos: string | null;
  etymNo: string | null;
  roman: string | null;
  /** 活用类（여불규칙 / ㅂ불규칙 / …）。`conj_class_src` 说它是怎么来的。 */
  conjClass: string | null;
  conjClassSrc: string | null;
};

export type KoreanEntry = {
  lang: 'ko';
  id: number;
  word: string;
  /** 这一页的数据来自哪些外部来源（B33①）。见 sources.ts。 */
  sources: SourceLink[];
  /** 数据层全空（见 blank.ts）：页面明说「暂无可发布的释义」，不给空白页。 */
  blank: boolean;
  isLemma: boolean;
  roman: string | null;
  entries: KoreanEntryView[];
  pronunciations: KoreanPronunciation[];
  senses: KoreanSense[];
  /** 词级关系（挂不到具体义项上的） */
  relations: KoreanRelationGroup[];
  examples: KoreanExample[];
  /** 它作为原形时的活用表 */
  inflections: KoreanInflectionRow[];
  /** 它作为变形形时，指回哪些原形 */
  baseOf: { base: string; labels: string[]; ok: boolean }[];
  /** 这个谚文音节对应的汉字音训（`주` → 主/住/注…） */
  hanjaReadings: { hanja: string; eumhun: string | null; glossEn: string | null }[];
  /** 汉字字符条目反挂回来的谚文读音（`猫` → 묘 / 고양이 묘）。只对能在 `hanja_reading`
   *  里查到的汉字条目非空（实测 6,188/9,162）；查不到就空数组，不强行造。 */
  characterReadings: { reading: string; eumhun: string | null; glossEn: string | null }[];
  /** 多词表达（固定表达 / 谚语 / 搭配），已由服务层过滤 `hidden=0`。 */
  collocations: KoreanPhrase[];
  /** `entryId` 为 null ＝ 挂在词上（K36①：中文版词源，这个词没有中文版 entry）。 */
  etymology: { edition: string; etymNo: string | null; entryId: number | null; text: string; lang: string }[];
  /** 词源正文，键＝`${edition}:${etym_no}` —— 八门共用 `<EtymologyNote>` 的入口。 */
  etymologyTexts: Record<string, string>;
  /** **已经抽过词源的版**。组件靠它区分「源头没写」与「我们没抽」，不许省。 */
  etymologyEditions: string[];
  audio: { file: string; url: string | null; kind: string;
    region: string | null; speaker: string | null }[];
};

/** 🔴 归一只用于**匹配**，不用于身份。macOS 输入法产出 NFD。 */
function normKo(s: string): string {
  return s.normalize('NFC');
}

export class KoreanDictService {
  readonly databasePath: string;

  readonly lang = 'ko';

  private readonly db: DatabaseSync;

  private readonly q: Record<string, ReturnType<DatabaseSync['prepare']>>;

  /** 抽过词源的版 —— **构造时算一次**（小表）。空数组＝一版都没抽，
   *  展示层对所有词源块一律闭嘴，那是对的（`<EtymologyNote>` 自带这条判据）。 */
  private readonly etymEditions: string[];

  /** 搜索前缀预计算表在不在、按多大的 TOPN 建的（2026-12-25，照 ja）。 */
  private readonly hasCache: boolean;

  private readonly cacheTopN: number;

  constructor(databasePath: string) {
    this.databasePath = databasePath;
    this.db = new DatabaseSync(databasePath);
    this.db.exec('PRAGMA query_only = ON');

    const prefixMeta = (() => {
      try {
        const r = this.db.prepare(
          "SELECT v FROM search_prefix_meta WHERE k='topn'").get() as { v: string } | undefined;
        return r ? Number(r.v) : null;
      } catch { return null; }
    })();
    this.hasCache = prefixMeta !== null;
    this.cacheTopN = prefixMeta ?? 0;

    this.q = {
      stats: this.db.prepare(`
        SELECT (SELECT COUNT(*) FROM dict)                        AS total,
               (SELECT SUM(is_lemma) FROM dict)                   AS lemmas,
               (SELECT COUNT(*) FROM sense WHERE hidden = 0)      AS senses,
               (SELECT COUNT(*) FROM example WHERE COALESCE(hidden,0)=0) AS examples,
               (SELECT COUNT(*) FROM audio)                       AS audio,
               (SELECT COUNT(*) FROM inflection)                  AS inflections
      `),

      // 🔴 前缀搜索走 `word_norm`（NFC），**不要 COLLATE NOCASE** —— 见文件头①。
      // ⚠️ 排序把**词元排在变形形前面**：库里 96% 是变形形（活用表生成之后
      //    1,232,621 行里 965,000 个不是词元），不排序的话搜 `가` 出来的全是活用形。
      search: this.db.prepare(`
        SELECT d.id, d.word,
               (SELECT e.roman_rr FROM entry e WHERE e.word_id = d.id
                 AND e.roman_rr IS NOT NULL LIMIT 1) AS roman,
               (SELECT g.text FROM sense s JOIN sense_gloss g ON g.sense_id = s.id
                 WHERE s.word_id = d.id AND s.hidden = 0 AND g.lang = 'zh'
                 ORDER BY s.rank, s.id LIMIT 1) AS brief,
               -- 🔴🔴 **不要 d.pos**：它是第三套值域（反引号在模板串里会截断字符串，
               --    所以这段注释一律不用反引号）。全库实测三列三套 ——
               --    entry.pos      短码      n / v / hanja / suf / syl      ← 展示层认这套
               --    entry.pos_raw  长码      noun / verb / character
               --    dict.pos       长码＋斜杠 noun / noun-unknown / root-noun-unknown
               --    把 dict.pos 端出去，调用方哪天印它就是一排英文原码
               --    （contraction / proverb 连全局表都没有）。
               --    这一跤我在 entry.pos 上已经栽过一次：映射表照 pos_raw 写、
               --    展示层读 pos，双方一致报全绿而每个徽标都是空的。
               --    ⇒ 搜索项与词条页**用同一套值域**，只留一个要维护的映射表。
               (SELECT e.pos FROM entry e WHERE e.word_id = d.id
                 AND e.pos IS NOT NULL AND e.pos <> 'unknown' LIMIT 1) AS pos
        FROM dict d
        WHERE d.word_norm >= ? AND d.word_norm < ?
        ORDER BY d.is_lemma DESC, LENGTH(d.word), d.word
        LIMIT ?
      `),

      // 预计算命中：按 search_prefix 排好序的 rank 取 id，再补与 `search` 同款字段。
      ...(this.hasCache ? {
        searchCached: this.db.prepare(`
          SELECT d.id, d.word,
                 (SELECT e.roman_rr FROM entry e WHERE e.word_id = d.id
                   AND e.roman_rr IS NOT NULL LIMIT 1) AS roman,
                 (SELECT g.text FROM sense s JOIN sense_gloss g ON g.sense_id = s.id
                   WHERE s.word_id = d.id AND s.hidden = 0 AND g.lang = 'zh'
                   ORDER BY s.rank, s.id LIMIT 1) AS brief,
                 (SELECT e.pos FROM entry e WHERE e.word_id = d.id
                   AND e.pos IS NOT NULL AND e.pos <> 'unknown' LIMIT 1) AS pos
          FROM search_prefix p JOIN dict d ON d.id = p.word_id
          WHERE p.prefix = ? AND p.rank < ?
          ORDER BY p.rank
        `),
      } : {}),

      exact: this.db.prepare('SELECT id, word, is_lemma FROM dict WHERE word_norm = ?'),

      // 词条层。🔴 **只取 `roman_rr`**，另三套连查都不查（文件头②）。
      entries: this.db.prepare(`
        SELECT id, hanja, pos, etym_no AS etymNo, roman_rr AS roman,
               conj_class AS conjClass, conj_class_src AS conjClassSrc
        FROM entry WHERE word_id = ? ORDER BY etym_no, seq
      `),

      // 读音。🔴 端出 `notation` 让展示层决定定界符（文件头③）。
      // ⚠️ `entry_id IS NULL` ＝ 该词形各词条共用，**不是"取不到"** ——
      //    所以这里按词形取全，不按 entry 过滤（it 的 A57 踩过反过来的坑）。
      pronunciations: this.db.prepare(`
        SELECT ipa, notation, hangeul_phonetic AS hangeul, region, src,
               (src LIKE '%+%') AS endorsed
        FROM pronunciation WHERE word_id = ?
        ORDER BY (src = 'g2p'), is_primary DESC, id
      `),

      // 出版层义项。🔴 `hidden = 0` —— 那 200,207 条空壳是 K10（文件头⑤）。
      senses: this.db.prepare(`
        SELECT s.id, s.entry_id AS entryId, e.hanja AS hanja, s.pos, e.etym_no AS etymNo,
               -- 🔴🔴 2026-09-26（K26）：这一列以前不存在，于是 38,796 条词源正文
               --    一个字都到不了读者面前。八门共用的 EtymologyNote 用
               --    「版 ＋ 冒号 ＋ etym_no」当键，而 ko 的义项只端了 etymNo，
               --    组件因此永远拿不到键。
               --    ⚠️ 这段注释里**不许出现 JS 的插值写法** —— 它在反引号模板串里，
               --    写了就会被当成插值求值（这一版就是这么报出 8 个 TS1005 的）。
               --    ko 的词源 100% 来自 en-edition，且与 entry.src='en-edition'
               --    在 (word_id, etym_no) 上完全对得上（实测 40,080 组）。
               --    别的版的 entry 拼出来的键（zh-edition-simp:0）查不到正文，
               --    而组件自带判据「没抽过的版一个字都不说」⇒ 那是正确的静默。
               (COALESCE(e.src, '') || ':' || COALESCE(e.etym_no, '0')) AS etymKey,
               (SELECT text FROM sense_gloss WHERE sense_id = s.id AND lang='zh'
                 ORDER BY seq LIMIT 1) AS zh,
               (SELECT src  FROM sense_gloss WHERE sense_id = s.id AND lang='zh'
                 ORDER BY seq LIMIT 1) AS zhSrc,
               (SELECT text FROM sense_gloss WHERE sense_id = s.id AND lang='en'
                 ORDER BY seq LIMIT 1) AS en,
               (SELECT text FROM sense_gloss WHERE sense_id = s.id AND lang='ko'
                 ORDER BY seq LIMIT 1) AS ko
        FROM sense s LEFT JOIN entry e ON e.id = s.entry_id
        WHERE s.word_id = ? AND s.hidden = 0
        ORDER BY e.etym_no, s.rank, s.id
      `),

      // 义项标签（2026-12-25，照 ja）。一次取全，调用方按 sense_id 分。
      tags: this.db.prepare(
        'SELECT sense_id, kind, value FROM sense_tag WHERE sense_id IN'
        + ' (SELECT id FROM sense WHERE word_id = ?) ORDER BY kind, value'),

      // 关系。一次取全，调用方按 sense_id 分到义项级/词级。
      // 🔴 链接走 `target_norm` 不走 `target`（文件头⑥）。此前这里是
      //    `word_norm = r.target`，实测 **34.6% 点下去是空白页** —— 因为源头
      //    的 target 带 `^` 专名标记和 `(漢字)` 括号注，直接拿去比对必然落空。
      relations: this.db.prepare(`
        SELECT r.sense_id AS senseId, r.kind,
               -- 🔴 「^」是 wiktextract 的**专名标记**，不是词的一部分（「^팔도」）。
               --    韩语没有大小写，它在这门语言里一个字节的信息都不带，
               --    而「(漢字)」括号注带（부인(婦人) 与 부인(否認) 是两个词）——
               --    两者都在 target 里，判据必须分开：剥前者、留后者。
               --    注：剥在这儿不在库里，sense_relation.target 要保持源头原文。
               --    全库 291 条带 ^，其中 1 条在词尾。
               --    ⚠️ 这一段**不能用反引号**：它在 JS 模板串里，反引号会当场截断字符串
               --       （第一版就是这么写的，tsc 报 TS1005 一串）。
               REPLACE(r.target, '^', '') AS target, r.target_norm AS targetNorm,
               -- 源头给的标签数组。🔴 展示层只印认得出的那些
               --    （KO_RELATION_TAG_LABELS）—— 64 条南北变体标签在这一列里
               --    从建库起就存着，没人读过，是渲染出来才看见的。
               -- ⚠️ 这一段同样**不能用反引号**（见上面那条注释）：它在 JS 模板串里。
               r.tags AS tags,
               -- K20：词条锚、锚到的词头、悬停提示。提示有锚取那个词条的第一句；没锚取词形下
               --   每个词条各一句（调用方去重、截 3 个、用「／」拼）—— 不再冒充排第一的那个同形词。
               --   分隔符用 char(31)，正文里不会出现。
               r.target_entry_id AS targetEntryId,
               (SELECT d3.word FROM entry e3 JOIN dict d3 ON d3.id = e3.word_id
                 WHERE e3.id = r.target_entry_id) AS targetEntryWord,
               (SELECT g.text FROM sense s2 JOIN sense_gloss g ON g.sense_id = s2.id
                 WHERE s2.entry_id = r.target_entry_id AND g.lang='zh' AND s2.hidden = 0
                 ORDER BY s2.rank, s2.id LIMIT 1) AS zhAnchored,
               (SELECT group_concat(z, char(31)) FROM (
                  SELECT (SELECT g.text FROM sense s2 JOIN sense_gloss g ON g.sense_id = s2.id
                           WHERE s2.entry_id = e2.id AND g.lang='zh' AND s2.hidden = 0
                           ORDER BY s2.rank, s2.id LIMIT 1) AS z
                  FROM entry e2 JOIN dict d2 ON d2.id = e2.word_id
                  WHERE d2.word_norm = r.target_norm
                  ORDER BY e2.etym_no, e2.id)) AS zhCandidates
        FROM sense_relation r
        WHERE r.word_id = ? AND COALESCE(r.hidden,0) = 0
        ORDER BY r.kind, r.id
      `),

      // 例句。🔴 `hidden = 0` 排掉 792 条**根本不是例句**的行
      //    （K15 成分拆解 / K11 构词公式 / 占位标签 / 多行 blob）——
      //    `hidden_why` 说得出每一条为什么不显示。
      examples: this.db.prepare(`
        SELECT x.sense_id AS senseId, x.text, x.ref, x.roman, x.tags,
               (SELECT text FROM example_gloss WHERE example_id=x.id AND lang='zh') AS zh,
               (SELECT text FROM example_gloss WHERE example_id=x.id AND lang='en') AS en
        FROM example x
        WHERE x.word = ? AND COALESCE(x.hidden,0) = 0
        ORDER BY x.sense_id IS NULL, x.id
      `),

      // 它作为原形时的活用表。**按 `base` 取词形，不按 `base_id`** ——
      // 与 ja 同一条理由：`base_id` 可能悬空。
      // 🔴 **逐行取回，不在 SQL 里 GROUP BY 压标签**（ja 用 `MIN(label_zh)` 压掉了
      //    9% 的组合，而页面看起来完全正常）。归并在 JS 侧做。
      inflections: this.db.prepare(`
        SELECT i.label_zh AS label, d.word AS form, i.src
        FROM inflection i JOIN dict d ON d.id = i.word_id
        WHERE i.base = ? ORDER BY i.id
      `),

      // 它作为变形形时，指回原形。
      baseOf: this.db.prepare(`
        SELECT i.base, i.label_zh AS label,
               EXISTS(SELECT 1 FROM dict d WHERE d.word_norm = i.base) AS ok
        FROM inflection i WHERE i.word_id = ? ORDER BY i.base, i.id
      `),

      // 汉字音训（`주` → 主/住/注…）。ko 独有的一层。
      hanjaReadings: this.db.prepare(
        'SELECT hanja, eumhun, gloss_en AS glossEn FROM hanja_reading'
        + ' WHERE word_id = ? ORDER BY id'),

      // 汉字字符条目反挂：`hanja_reading.hanja = 这个字` → 它的谚文读音（`猫` → 묘）。
      // ⚠️ 表按「谚文音节 → 汉字」建；这里只是**反向查**，没有新数据。
      //    67.5%（6,188/9,162）的字能查到至少一条；查不到的返回空，展示层不强行。
      characterReadings: this.db.prepare(
        'SELECT d.word AS reading, h.eumhun, h.gloss_en AS glossEn'
        + ' FROM hanja_reading h JOIN dict d ON d.id = h.word_id'
        + ' WHERE h.hanja = ? ORDER BY d.word, h.id'),

      // 🔴 2026-10-28 K36 收尾：日文版词源的 `text` 是**日语原文**（证据），三语方针下读者一个字都不许看到 ——
      //    印的是 `etymology_gloss` 的中文译文；**没有译文的日文版行整行不印**（不是退回原文）。
      //    `lang` 跟着印出来的那段文字走，不跟版本走（日文版印的是中文）。
      etymology: this.db.prepare(
        'SELECT e.edition, e.etym_no AS etymNo, e.entry_id AS entryId,'
        + ' COALESCE(g.text, e.text) AS text,'
        + ' CASE WHEN g.text IS NOT NULL THEN \'zh\' ELSE substr(e.edition, 1, 2) END AS lang'
        + ' FROM etymology e LEFT JOIN etymology_gloss g ON g.etymology_id = e.id AND g.lang = \'zh\''
        + ' WHERE e.word_id = ? AND (e.edition <> \'ja-edition\' OR g.text IS NOT NULL)'
        + ' ORDER BY e.etym_no, e.id'),

      // 🔴 `speaker` 必须端出去：ko 实测 **1,606 行里 1,482 行没有 region**，
      //    而 `HumanAudioRow` 的标签是「region ?? speaker ?? 未标注」——
      //    不给 speaker，`한국` 的两条录音就排出**两个都写着「未标注」的按钮**，
      //    读者分不清点哪个。这正是 fr 的 `chien` 排出八个「法国」那个缺陷
      //    （`capAudios` 的注释里记着），ko 上换了个形状又发作一次。
      //    ⭐ 退到「有信息的那个」，不是编一个地区出来 —— 录音人是源头给的事实。
      audio: this.db.prepare(
        'SELECT file, COALESCE(url_mp3, url_ogg, url_wav, url_other) AS url,'
        + ' kind, region, speaker FROM audio'
        + ' WHERE word = ? ORDER BY (kind<>\'human\'), id'),

      // ── 多词表达（2026-12-24 P2-ko）。只给可见行（hidden=0）。 ──
      colsQuery: this.db.prepare(`
        SELECT c.text, c.src, c.kind, c.sense_id AS senseId,
               (SELECT text FROM phrase_gloss
                 WHERE phrase_id = c.id AND lang = 'zh') AS zh,
               (SELECT text FROM phrase_gloss
                 WHERE phrase_id = c.id AND lang = 'ko') AS srcText
          FROM phrase c
         WHERE c.word_id = ? AND c.hidden = 0
         ORDER BY CASE c.kind WHEN 'collocation' THEN 2 WHEN 'proverb' THEN 1 ELSE 0 END, c.rank
      `),
      collocDetailQuery: this.db.prepare(`
        SELECT c.text AS text, d.word AS owner,
               (SELECT text FROM phrase_gloss
                 WHERE phrase_id = c.id AND lang = 'zh') AS zh,
               (SELECT text FROM phrase_gloss
                 WHERE phrase_id = c.id AND lang = 'ko') AS srcText
          FROM phrase c JOIN dict d ON d.id = c.word_id
         WHERE c.text = ? AND c.hidden = 0
         ORDER BY d.word
      `),
      collocWordQuery: this.db.prepare(
        'SELECT word FROM dict WHERE word = ? OR word_norm = ? LIMIT 1'),
      collocSearchByText: this.db.prepare(`
        SELECT c.text AS phrase, c.src AS colSrc, c.word_id AS wordId, d.word AS owner,
               (SELECT text FROM phrase_gloss
                 WHERE phrase_id = c.id AND lang = 'zh') AS zh
          FROM phrase c JOIN dict d ON d.id = c.word_id
         WHERE c.text LIKE ? COLLATE NOCASE AND c.hidden = 0
         ORDER BY c.text COLLATE NOCASE
         LIMIT ?
      `),
      collocSearchByNorm: this.db.prepare(`
        SELECT c.text AS phrase, c.src AS colSrc, c.word_id AS wordId, d.word AS owner,
               (SELECT text FROM phrase_gloss
                 WHERE phrase_id = c.id AND lang = 'zh') AS zh
          FROM phrase c JOIN dict d ON d.id = c.word_id
         WHERE c.text_norm LIKE ? COLLATE NOCASE AND c.hidden = 0
         ORDER BY c.text_norm COLLATE NOCASE
         LIMIT ?
      `),
    };

    // 🔴 K26：这一行以前不存在。`etymologyEditions` 是组件区分
    //    「源头没写」与「我们没抽」的唯一依据，缺了它组件只能一律闭嘴 ——
    //    而那正是 ko 的 38,796 条词源正文一个字都印不出来的其中一环。
    this.etymEditions = (() => {
      try {
        return (this.db.prepare('SELECT DISTINCT edition FROM etymology')
          .all() as Array<{ edition: string }>).map((x) => x.edition);
      } catch { return []; }
    })();
  }

  getStats() { return this.q.stats.get() as Record<string, number>; }

  /**
   * 前缀搜索。🔴 用**范围查询**而不是 `LIKE ?||'%'`：
   * 后者在 `word_norm` 上能用索引，但通配符要在应用层挡
   * （`PLAYBOOK` 九：加 SQL 的 `ESCAPE` 会从索引搜索退化成全表扫 114 万行）。
   * 范围查询 `>= p AND < p+￿` 天然不认通配符，连挡都不用挡。
   */
  search(prefix: string, limit = 30): KoreanSearchItem[] {
    const keyword = prefix.trim();
    const p = normKo(keyword);
    if (!p) return [];
    const lim = Math.max(1, Math.min(limit, 100));
    let items: KoreanSearchItem[];
    if (this.hasCache && lim <= this.cacheTopN && this.q.searchCached) {
      try {
        const hit = this.q.searchCached.all(p, lim) as unknown as KoreanSearchItem[];
        items = hit.length ? hit
          : (this.q.search.all(p, `${p}￿`, lim) as unknown as KoreanSearchItem[]);
      } catch {
        items = this.q.search.all(p, `${p}￿`, lim) as unknown as KoreanSearchItem[];
      }
    } else {
      items = this.q.search.all(p, `${p}￿`, lim) as unknown as KoreanSearchItem[];
    }
    // 词头没填满时，用剩余名额反查多词表达。词头永远优先；`via.word` 是能 getEntry 的词头。
    if (items.length < lim) {
      const seen = new Set(items.map((x) => x.word.toLowerCase()));
      type Hit = { phrase: string; colSrc: string | null; wordId: number;
        owner: string; zh: string | null };
      const hits = [
        ...(this.q.collocSearchByText.all(`${keyword}%`, lim) as Hit[]),
        ...(this.q.collocSearchByNorm.all(`${p}%`, lim) as Hit[]),
      ];
      for (const c of hits) {
        if (items.length >= lim) break;
        const k = c.phrase.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        items.push({
          id: c.wordId, word: c.phrase, roman: null, pos: null, brief: c.zh,
          via: { word: c.owner, kind: 'collocation', src: c.colSrc },
        });
      }
    }
    return items;
  }

  getEntry(word: string): KoreanEntry | null {
    const w = normKo(word.trim());
    const hit = this.q.exact.get(w) as { id: number; word: string; is_lemma: number } | undefined;
    if (!hit) return null;
    const id = hit.id;

    const entries = this.q.entries.all(id) as unknown as KoreanEntryView[];
    const senses = this.q.senses.all(id) as unknown as
      (KoreanSense & { zhSrc: string | null })[];

    // 多词表达先取出来：关系区与它同一页，同一条短语不再在「词汇关系」区重复印一遍
    // （B/C 连出来的 phrase 文本与 related/derived 关系边有重叠；数据保留，只在展示时跳过）。
    const phraseRows = this.q.colsQuery.all(id) as unknown as KoreanPhrase[];
    const phraseSet = new Set(phraseRows.map((p) => p.text));

    // 关系分到义项级 / 词级
    const relRows = this.q.relations.all(id) as unknown as
      (KoreanRelation & { senseId: number | null; zhAnchored: string | null;
        zhCandidates: string | null })[];
    const bySense = new Map<number, KoreanRelation[]>();
    const wordLevel: KoreanRelation[] = [];
    for (const r of relRows) {
      if (phraseSet.has(r.target)) continue;   // 同页短语区已有，别再在关系区重复
      // 🔴 这里是**显式重建**，SQL 多 SELECT 一列不会自动流到调用方 ——
      //    2026-09-27 加 `tags` 时正是漏在这一步：SQL 取了、类型加了、
      //    展示层也写了渲染，而这一行没抄过去 ⇒ 页面上一个徽标都没出来。
      //    逮到它的是**展示层契约闸**（`contract-check-ko.tsx`），不是 tsc。
      //    ⚠️ 往 `KoreanRelation` 加字段时，这一行必须跟着加。
      const item: KoreanRelation = {
        kind: r.kind, target: r.target,
        targetNorm: r.targetNorm ?? null,
        targetEntryId: r.targetEntryId ?? null,
        targetEntryWord: r.targetEntryWord ?? null,
        zh: relationTooltip(r.targetEntryId ?? null, r.zhAnchored ?? null, r.zhCandidates ?? null),
        tags: r.tags ?? null,
      };
      if (r.senseId == null) wordLevel.push(item);
      else {
        const a = bySense.get(r.senseId) ?? [];
        a.push(item);
        bySense.set(r.senseId, a);
      }
    }

    const tagBy = new Map<number, Record<string, string[]>>();
    for (const t of this.q.tags.all(id) as unknown as
      { sense_id: number; kind: string; value: string }[]) {
      const m = tagBy.get(t.sense_id) ?? {};
      (m[t.kind] ??= []).push(t.value);
      tagBy.set(t.sense_id, m);
    }

    const senseViews: KoreanSense[] = senses.map((s) => ({
      id: s.id,
      entryId: s.entryId ?? null,
      hanja: s.hanja ?? null,
      etymNo: s.etymNo ?? null,
      etymKey: s.etymKey ?? null,
      pos: s.pos ?? null,
      zh: s.zh ?? null,
      en: s.en ?? null,
      ko: s.ko ?? null,
      // 🔴 判据按**来源前缀**写，不按"有没有中文"：阶段 4a 白送的和阶段 5 模型译的
      //    都是 `lang='zh'`，只有 `src` 分得开（验收要能分，读者不必看见）。
      zhFromModel: (s.zhSrc ?? '').startsWith('model:'),
      topics: tagBy.get(s.id)?.topic ?? [],
      registers: tagBy.get(s.id)?.register ?? [],
      regions: tagBy.get(s.id)?.region ?? [],
      grammar: tagBy.get(s.id)?.grammar ?? [],
      usage: tagBy.get(s.id)?.usage ?? [],
      relations: groupRelations(bySense.get(s.id) ?? []),
    }));

    // 活用表：**按语法位置归并**，不截断（文件头④）
    const inflRows = this.q.inflections.all(hit.word) as unknown as
      { label: string; form: string; src: string }[];
    // 🔴 `generated` ＝ 这一行的形式**全部**来自规则生成。
    //    两个布尔分开记，别想用一个变量边走边判 —— 我第一版就是那么写的，
    //    绕且错（顺序一换结论就变）。`[[criteria-from-meaning-not-form]]`：
    //    判据写"目的"（这一格是不是我们算出来的），不写"怎么凑出这个目的"。
    const byLabel = new Map<string, { forms: Set<string>; rule: boolean; src: boolean }>();
    for (const r of inflRows) {
      const cur = byLabel.get(r.label)
        ?? { forms: new Set<string>(), rule: false, src: false };
      cur.forms.add(r.form);
      if (r.src === 'rule') cur.rule = true;
      else cur.src = true;
      byLabel.set(r.label, cur);
    }
    const inflections: KoreanInflectionRow[] = [...byLabel.entries()].map(
      ([label, v]) => ({ label, forms: [...v.forms], generated: v.rule && !v.src }));

    // 它是变形形时指回的原形（同一个原形可能有多个语法位置）
    const baseRows = this.q.baseOf.all(id) as unknown as
      { base: string; label: string; ok: number }[];
    const byBase = new Map<string, { labels: string[]; ok: boolean }>();
    for (const r of baseRows) {
      const cur = byBase.get(r.base) ?? { labels: [], ok: !!r.ok };
      if (!cur.labels.includes(r.label)) cur.labels.push(r.label);
      byBase.set(r.base, cur);
    }

    return {
      lang: 'ko',
      id,
      word: hit.word,
      sources: sourcesForWord(this.db, id, hit.word, 'ko'),
      blank: isEmptyEntry(this.db, 'ko', id),
      isLemma: !!hit.is_lemma,
      roman: entries.find((e) => e.roman)?.roman ?? null,
      entries,
      // ⚠️ SQLite 的布尔是 0/1，端出去之前转 boolean。
      //    类型写 `Omit<…,'endorsed'> & {endorsed:number}`，不写交叉类型 ——
      //    后者会把 `boolean & number` 归约成 `never`，而报错信息看着像是别的问题。
      pronunciations: (this.q.pronunciations.all(id) as unknown as
        (Omit<KoreanPronunciation, 'endorsed'> & { endorsed: number })[])
        .map((p) => ({ ...p, endorsed: !!p.endorsed })),
      senses: senseViews,
      // 🔴 K26：组件要的是**键 → 正文**的字典，不是数组。ko 的词源 100% 是 en-edition，
      //    但 `etymologyEditions` **从数据里算**而不是写死 `['en-edition']` ——
      //    哪天抽了别的版，这里自动跟上；写死就会对新抽的版说「源头没给」。
      // 🔴 2026-10-27 K36①：**只用挂了 entry 的行建键**。挂在词上的中文版词源（entryId 为空）
      //    键也是 `zh-edition-trad:0`，混进来会顶掉同键那一组自己的正文 —— 它们去页尾「其余词源」区。
      etymologyTexts: Object.fromEntries(
        (this.q.etymology.all(id) as unknown as
          { edition: string; etymNo: string | null; entryId: number | null; text: string; lang: string }[])
          .filter((x) => x.entryId !== null)
          .map((x) => [`${x.edition}:${x.etymNo ?? '0'}`, x.text])),
      etymologyEditions: this.etymEditions,
      relations: groupRelations(wordLevel),
      examples: this.q.examples.all(hit.word) as unknown as KoreanExample[],
      inflections,
      baseOf: [...byBase.entries()].map(([base, v]) => ({ base, ...v })),
      hanjaReadings: this.q.hanjaReadings.all(id) as unknown as
        { hanja: string; eumhun: string | null; glossEn: string | null }[],
      characterReadings: this.q.characterReadings.all(hit.word) as unknown as
        { reading: string; eumhun: string | null; glossEn: string | null }[],
      collocations: phraseRows.map((c) => ({
        text: c.text, zh: c.zh ?? null, src: c.src ?? null,
        srcText: c.srcText ?? null,
        kind: c.kind ?? 'collocation',
        senseId: c.senseId ?? null,
      })),
      etymology: this.q.etymology.all(id) as unknown as
        { edition: string; etymNo: string | null; entryId: number | null; text: string; lang: string }[],
      audio: this.q.audio.all(hit.word) as unknown as
        { file: string; url: string | null; kind: string;
          region: string | null; speaker: string | null }[],
    };
  }

  /** 多词表达详情页（2026-12-24，照其余七门共用 `PhraseDetail`）。 */
  getPhrase(text: string): PhraseDetail | null {
    const rows = this.q.collocDetailQuery.all(text) as Array<{
      text: string; owner: string; zh: string | null; srcText: string | null;
    }>;
    if (rows.length === 0) return null;
    const canonical = rows[0].text;
    return {
      lang: 'ko',
      text: canonical,
      headword: phraseHeadword(this.db as never, canonical),
      zh: rows.map((r) => r.zh).find((x) => x) ?? null,
      srcText: rows.map((r) => r.srcText).find((x) => x) ?? null,
      owners: [...new Set(rows.map((r) => r.owner))],
      parts: phraseParts(canonical).map((w) => {
        for (const cand of looseForms(w)) {
          const hit = this.q.collocWordQuery.get(cand, normKo(cand)) as { word: string } | undefined;
          if (hit) return { word: hit.word, clickable: true };
        }
        return { word: w, clickable: false };
      }),
    };
  }

  close() { this.db.close(); }
}

/**
 * 按 kind 分组。🔴 **不截断** —— ko 的关系怪物是 `析`（1,279 条）。
 * 截不截是展示层的事：服务层截了，页面就永远不知道自己漏了什么
 * （`docs/DISPLAY_EXTREMES.md` §2.1）。
 */
function groupRelations(items: KoreanRelation[]): KoreanRelationGroup[] {
  const m = new Map<string, KoreanRelation[]>();
  for (const it of items) {
    const a = m.get(it.kind) ?? [];
    a.push(it);
    m.set(it.kind, a);
  }
  return [...m.entries()].map(([kind, list]) => ({ kind, items: list }));
}
