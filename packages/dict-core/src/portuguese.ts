// ============================================================================
// 葡萄牙语词典服务 —— 葡语专属，自包含，**不引用其它语种**（不复用 es/it/fr 服务）。
//
// 2026-08-30 阶段 8：从**老扁平版重写为 v3 多表版**。
//
// 🔴 为什么必须重写：`[[it-display-layer-stage8]]` 与 fr 2026-08-29 的复发 ——
//    数据层全绿、库里查得到，而 `french.ts` 里 `FROM audio` 出现 **0 次**
//    ⇒ 39 万条录音一个用户都看不见。**「落库成功」证明不了「到达用户」。**
//    pt 重写前的状态更彻底：287 行只读 `dict` 的扁平列，
//    v3 的 sense / sense_gloss / pronunciation / inflection / example /
//    sense_relation / audio **一张都没接** —— 阶段 0–6 做的东西用户一个字看不到。
//
// ══════ 三条 pt 独有、别的语种没有的约束 ══════
//
// ① **双读音是葡语的灵魂**：`pronunciation.region` 分 pt-BR / pt-PT / NULL(通用)。
//    读者看到 `novos ˈnɔ.vus / ˈnɔ.vuʃ` 时必须知道哪个是哪个 ——
//    元音变换让同一个词的巴葡欧葡差别不只是口音（`novo ˈno.vu → novos ˈnɔ.vus`）。
//
// ② 🔴 **查变形必须走 `inflection.word_id`，不能走 `entry`**（收尾单 C11）：
//    只在 `forms` 里出现过的词形，阶段 3 只给它建了 `dict` 行**没建 `entry` 行**，
//    实测 **132,660 条** `inflection.entry_id` 为空。走 entry 会把它们全查不出来。
//
// ③ **变形标签要去重**（收尾单 C8）：阶段 2b 把同一个变形关系按词性各存了一份
//    （`tôdas → tôda 复数` 存了 5 条：det/adj/adv/noun/noun），照渲染会把「复数」印五遍。
//
// ⚠️ 隐藏行一律不出现在读者面前：`sense.hidden=1`（变位指针 1,746 条）、
//    `example.hidden=1`。数据没删，只是不展示。
//
// IPA 全语种**存裸**，斜杠由展示层统一加（`[[ipa-bare-storage-convention]]`）。
// ============================================================================

import { DatabaseSync } from 'node:sqlite';
import { ptPartsOf } from '@synapse-dict/dict-labels';
// 词源键：**带来源的不透明键**，理由见 etym.ts（两套编号不是同一个命名空间）。
import { etymKeyOfEntry } from './etym.js';
// 词条级关系去重：义项下已经印过的，词条级不再印一遍（见 relations.ts 的实测数字）。
import { phraseParts, looseForms, phraseHeadword, type PhraseDetail } from './phrase.js';
import { dropDuplicatedAtSenseLevel } from './relations.js';
import { sourcesForWord, type SourceLink } from './sources.js';
import { isEmptyEntry } from './blank.js';

export type PortugueseSearchItem = {
  id: number;
  word: string;
  brief: string | null;
  pos: string | null;
  /** 有值 ＝ 这条不是词头本身，是从别处反查到的；点击落到 `via.word` 的词条。 */
  via?: PortugueseSearchVia;
};

export type PortugueseSense = {
  /** 词源号（维基词典的 Etymology 1/2/3…）。没有就 null。
   *  ⭐ 展示层据此断组：**词性相同且词源相同**才合并 —— 否则两个同形异源的词
   *  会被并进同一个词性组（用户 2026-09-12 从 en 的 `gore` 问出来的）。 */
  etymKey: string | null;
  id: number;
  zh: string | null;        // 中文释义
  pt: string | null;        // 葡语原文定义（阶段 1.5a 收回来的）
  en: string | null;        // 英文对应词（七月建库层）
  pos: string | null;       // 逐义项词性（实测 27.9% 的多义词逐义项不同）
  gender: string | null;    // 逐义项性别（rádio m 收音机 / f 镭）
  regions: string[];        // 地区 ← sense_tag kind=region（含安哥拉/莫桑比克等非洲变体）
  registers: string[];      // 语域 ← kind=register
  topics: string[];         // 领域 ← kind=topic（fr 那轮漏收过一整族，这里一开始就接）
  // 🔴 **逐义项的语义关系**（2026-08-31 接）。库里 153,452 条关系有 71,017 条
  //    带 `sense_id`，而旧版的 `rel` 查询是 `WHERE word_id = ?` —— **把义项归属整个丢掉**，
  //    多义词上所有义项的近义词拍平成一个列表：
  //        pinta（8 个义项）→ aspecto · cara · nevo（痣）… buceta（粗俗义，48+62 条）
  //    读者查「痣」看到的是一百多个别的义项的近义词。
  //    ⇒ 有 `sense_id` 的挂到义项上，`sense_id IS NULL` 的留在词条级（见 `relations`）。
  relations: PortugueseRelationGroup[];
  // 这条义项自己的异体指针（`banco` 的第 6 条义项 → `banco de dados`）。
  // 义项的中文往往已经写着「X 的截短形式」，这里的价值是**让 X 可点、并带上它的中文**。
  altOf: PortugueseAltOf[];
};

// 一条搜索结果**不是词头本身**时，说明它是从哪儿反查到的。2026-09-12。
// 目前只有一种：`collocation`（搭配 / 固定短语）。
// `src` 是那条搭配的出处（`llm:doubao` / `kaikki:*`），展示层据此标「机器生成」。
export type PortugueseSearchVia = { word: string; kind: 'collocation'; src: string | null };

export type PortuguesePhrase = {
  text: string; zh: string | null; src: string | null;
  /** 2026-12-11 P2：固定表达的类型（`collocation/expression/idiom/proverb/saying`），
   *  展示层按它分「固定表达 / 谚语 / 搭配」三组。 */
  kind: 'collocation' | 'expression' | 'idiom' | 'proverb' | 'saying';
  /** 挂在哪条义项上（B/A 有；C 与 LLM 行为 null）。 */
  senseId: number | null;
  /** 本语言的原文定义。**本门恒为 null** —— 只有 it 从 kaikki 子条目搬来的 303 条有。
   *  字段留着是为了让五门共用的 `PhraseSection` 不必写分支
   *  （`[[multilang-decoupling-essence]]`：按本质设计，不为某一门的数据现状开洞）。 */
  srcText?: string | null;
};

// 一条读音。**双读音是 pt 的一等公民**，`region` 不是装饰。
export type PortugueseReading = {
  ipa: string;
  notation: string | null;   // phonemic（音位式）/ narrow（音值式）
  region: string | null;     // pt-BR / pt-PT / null=通用（两支相同）
  pos: string | null;        // 同形异读靠它分（`pronunciation.pos`，一开始就带的列）
  src: string | null;
};

export type PortugueseExample = {
  senseId: number | null;
  text: string;
  zh: string | null;
  en: string | null;
  ref: string | null;
  bold: Array<[number, number]>;
  tags: string | null;    // B31：源头例句标签（`|` 分隔，受控值域见 pt/pipeline/example_tags.py）
};

export type PortugueseInflection = {
  base: string;
  label: string | null;
  clickable: boolean;
};

export type PortugueseAltOf = { target: string; zh: string | null; clickable: boolean };
export type PortugueseForm = { form: string; label: string | null };

export type PortugueseRelationTarget = { word: string; clickable: boolean };
// 🔴 2026-09-13 取消 `PT_REL_CAP = 12`，连 `total` 字段一起删（理由同 it/fr：
//    en 早已定「`+N` 是看不到内容的死胡同」，pt 实测被藏 778 组 / 15,546 个目标 = 10.9%）。
//    pt 的 `clickable` 本来就在 SQL 里算（`ok` 列），取消截断**零查询代价**。
export type PortugueseRelationGroup = {
  kind: string; targets: PortugueseRelationTarget[];
};
const PT_REL_ORDER = ['synonym', 'antonym', 'hypernym', 'hyponym',
                      'coordinate', 'holonym', 'meronym'];

// ⭐ 词条级与义项级**共用这一份**分组/排序（`[[fix-regression-and-gate]]`：
//    判据只许一份 —— 两处各写一版，迟早排序对不上）。
function groupRelations(
  m: Map<string, PortugueseRelationTarget[]>,
): PortugueseRelationGroup[] {
  return PT_REL_ORDER.filter((k) => m.has(k)).map((k) => ({
    kind: k, targets: m.get(k)!,
  }));
}

// 一条真人录音（Commons URL，不下载字节）。`region` 与读音同一套取值。
export type PortugueseAudio = {
  url: string;
  region: string | null;
  regionSrc: string | null;   // tag / filename / speaker —— 说得出这个地区哪来的
  speaker: string | null;
};

export type PortugueseBase = {
  word: string;
  pos: string | null;
  ipaBr: string | null;
  ipaPt: string | null;
  gender: string | null;
  senses: PortugueseSense[];
};

export type PortugueseEntry = {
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
  lang: 'pt';
  id: number;
  word: string;
  /** 这一页的数据来自哪些外部来源（B33①）。见 sources.ts。 */
  sources: SourceLink[];
  /** 数据层全空（见 blank.ts）：页面明说「暂无可发布的释义」，不给空白页。 */
  blank: boolean;
  ipaBr: string | null;         // 巴西标准音（readings 里 pt-BR 或通用的第一条）
  ipaPt: string | null;         // 欧洲标准音
  pos: string | null;
  isLemma: boolean;
  // —— 葡语本质（一等字段；无 aux）——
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
  freqZipf: number | null;      // 阶段 5a 建的客观频次（NULL = 量不了，不是"罕见"）
  // —— v3 各层 ——
  senses: PortugueseSense[];
  readings: PortugueseReading[];
  examples: PortugueseExample[];
  collocations: PortuguesePhrase[];
  inflections: PortugueseInflection[];
  forms: PortugueseForm[];
  relations: PortugueseRelationGroup[];
  altOf: PortugueseAltOf[];
  audio: PortugueseAudio[];
  baseForms: string[];
  bases: PortugueseBase[];
  flag: string | null;
};

// kaikki/维基 IPA → 展示式。存裸，这里只做轻量清理：去连结弧、去音节点。
function normalizePtIpa(ipa: string | null): string | null {
  if (!ipa) return ipa;
  let s = ipa.trim();
  const slash = s.match(/\/[^/]*\//);
  if (slash) s = slash[0];
  else s = s.replace(/\s*\[[^\]]*\]\s*/g, '').trim();
  let inner = s.startsWith('/') && s.endsWith('/') ? s.slice(1, -1) : s;
  inner = inner.replace(/͡/g, '').replace(/\./g, '').trim();
  return inner || null;
}

function parseBold(raw: string | null): Array<[number, number]> {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((p) => Array.isArray(p) && p.length === 2) as Array<[number, number]>;
  } catch {
    return [];
  }
}

export class PortugueseDictService {
  readonly databasePath: string;
  readonly lang = 'pt';
  private readonly db: DatabaseSync;
  private readonly q: Record<string, ReturnType<DatabaseSync['prepare']>>;

  private readonly collocDetailQuery;

  private readonly collocWordQuery;

  private readonly etymologyQuery;

  private readonly etymEditions: string[];

  constructor(databasePath: string) {

    this.databasePath = databasePath;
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
               WHERE phrase_id = c.id AND lang = 'pt') AS srcText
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

    const HEAD = `id, word, ipa_br, ipa_pt, pos, is_lemma, vconj, transitivity,
                  pronominal, pp, pp_short, gender, plural, feminine, comparative,
                  adj_pos, government, level, freq_zipf, collocation, flag`;

    this.q = {
      stats: this.db.prepare(`
        SELECT (SELECT COUNT(*) FROM dict)                              AS total,
               (SELECT SUM(is_lemma) FROM dict)                         AS lemmas,
               (SELECT COUNT(DISTINCT word_id) FROM sense
                 WHERE COALESCE(hidden,0)=0)                            AS translated,
               (SELECT COUNT(DISTINCT word_id) FROM pronunciation)      AS ipa,
               (SELECT COUNT(DISTINCT word) FROM audio)                 AS audio,
               (SELECT COUNT(*) FROM example WHERE COALESCE(hidden,0)=0) AS examples`),

      head: this.db.prepare(
        `SELECT ${HEAD} FROM dict WHERE word = ? ORDER BY is_lemma DESC LIMIT 1`),
      // 精确大小写优先（阶段 3a 特意把 `Cefalópodos`/`cefalópodos` 拆成两行，
      // 用 NOCASE 会把它们混为一谈）；查不到再退回不区分大小写。
      headCI: this.db.prepare(
        `SELECT ${HEAD} FROM dict WHERE word = ? COLLATE NOCASE
          ORDER BY CASE WHEN word = ? THEN 0 ELSE 1 END, is_lemma DESC LIMIT 1`),

      // 🔴🔴 **中文摘要必须查在 LIMIT 之后。**
      //    第一版把它写成候选行上的相关子查询 —— 实测 **5,891 ms**，
      //    去掉它只剩 **28 ms**（占 99.5%）。
      //    根因是 `[[query-perf-collation-traps]]` 记过的那条：
      //    **相关子查询会从选择性最差那头入手** —— 计划里是
      //    `SEARCH g USING INDEX idx_glosslang (lang=?)`，而 `lang='zh'` 有 **34 万行**；
      //    而且它对**每个候选**都跑一次，不是只对留下的 20 条。
      //    ⇒ 拆成两步：先选出 20 条，再给这 20 条取中文（`briefs`）。
      prefix: this.db.prepare(`
        SELECT d.id, d.word, d.pos, d.is_lemma
          FROM dict d
         WHERE d.word LIKE ? COLLATE NOCASE OR d.word_norm LIKE ? COLLATE NOCASE
         ORDER BY CASE WHEN d.word = ? THEN 0
                       WHEN lower(d.word) = lower(?) THEN 1 ELSE 2 END,
                  d.is_lemma DESC, LENGTH(d.word) ASC, d.word ASC
         LIMIT ?`),

      // 🔴 短前缀走**预计算表**（阶段 9）。1–3 字符的候选有两三万条，
      //    为取 20 条要整个排一遍 —— 而 `ORDER BY` 里的 `LENGTH(word)` 与
      //    `lower(word)=lower(?)` 都不可索引，`OR` 又强制 MULTI-INDEX OR ⇒ **建索引没用**。
      //    ⚠️ **未命中 = 正确回退**：键就是调用方传进来的原串（不做大小写归一，
      //    因为 SQLite 的 `lower()` 不认非 ASCII，而葡语词头大量带重音符）。
      //    查不到就走实时查询，结果一样、只是慢一点。
      cached: this.db.prepare(`
        SELECT d.id, d.word, d.pos, d.is_lemma
          FROM search_prefix p JOIN dict d ON d.id = p.word_id
         WHERE p.prefix = ? ORDER BY p.rank LIMIT ?`),

      // 只对已选出的少数几条取中文摘要。`word_id` 上有索引，逐条命中。
      brief: this.db.prepare(`
        SELECT g.text FROM sense s
          JOIN sense_gloss g ON g.sense_id = s.id AND g.lang = 'zh'
         WHERE s.word_id = ? AND COALESCE(s.hidden,0)=0
         ORDER BY s.rank LIMIT 1`),

      senses: this.db.prepare(`
        SELECT s.id, s.pos, s.gender,
             -- 🔴 词源号（2026-09-12）。用户看 en 的 gore 问「为什么有两轮名词/动词」——
             --    那是三个不同词源的同形词，而展示层「相邻同词性合组」跨过了词源边界，
             --    把两个不同源的同词性块并成一个。本门实测 827 个词中招。
             --    ⚠️ 这一段里一个反引号都不能有：整条 SQL 在 TS 模板字符串里。
               -- ⚠️ etym_no 是**裸编号**不是键；键由 etymKeyOfEntry() 拼上来源。
             -- 🔴 注释不许写在列的后面：行尾逗号会被一起注释掉，
             --    SQL 在运行时才炸，而 tsc 一声不吭（第一版就是这么过的）。
             e.etym_no AS etymNoRaw, e.src AS etymSrc,
               (SELECT text FROM sense_gloss WHERE sense_id=s.id AND lang='zh' LIMIT 1) AS zh,
               (SELECT text FROM sense_gloss WHERE sense_id=s.id AND lang='pt' LIMIT 1) AS pt,
               (SELECT text FROM sense_gloss WHERE sense_id=s.id AND lang='en' LIMIT 1) AS en
          FROM sense s
          LEFT JOIN entry e ON e.id = s.entry_id
         WHERE s.word_id = ? AND COALESCE(s.hidden,0)=0
         ORDER BY s.rank`),

      tags: this.db.prepare(
        `SELECT sense_id, kind, value FROM sense_tag WHERE sense_id IN
           (SELECT id FROM sense WHERE word_id = ?)`),

      // 🔴 双读音：按 region 取，`NULL` 表示两支相同（通用）。
      readings: this.db.prepare(`
        SELECT ipa, notation, region, pos, src FROM pronunciation
         WHERE word_id = ?
         ORDER BY CASE notation WHEN 'phonemic' THEN 0 ELSE 1 END,
                  CASE region WHEN 'pt-BR' THEN 0 WHEN 'pt-PT' THEN 1 ELSE 2 END,
                  id`),

      examples: this.db.prepare(`
        SELECT e.sense_id, e.text, e.ref, e.bold, e.tags,
               (SELECT text FROM example_gloss WHERE example_id=e.id AND lang='zh') AS zh,
               (SELECT text FROM example_gloss WHERE example_id=e.id AND lang='en') AS en
          FROM example e
         WHERE e.word = ? AND COALESCE(e.hidden,0)=0
         ORDER BY CASE WHEN e.sense_id IS NULL THEN 1 ELSE 0 END,
                  CASE WHEN e.tags IS NOT NULL THEN 0 ELSE 1 END, e.id
         LIMIT 40`),
      // ⬆ B31（2026-11-07）：带标签的例句排前面（与 de 同一套上限、同一个口径）。可见 126 → 127／128。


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

      // 2026-12-11 P2：只给**可见**的多词表达；LLM 行 hidden=1（B41 全下线）。
      //   kind 决定页面分组；sense_id 给「跳到义项」。
      colloc: this.db.prepare(`
        SELECT c.text, c.src, c.kind, c.sense_id AS senseId,
               (SELECT text FROM phrase_gloss WHERE phrase_id=c.id AND lang='zh') AS zh
          FROM phrase c WHERE c.word_id = ? AND c.hidden = 0
         ORDER BY CASE c.kind WHEN 'collocation' THEN 2 WHEN 'proverb' THEN 1 ELSE 0 END, c.rank`),

      // 🔴 C11：走 `inflection.word_id`，**不走 entry**（132,660 条 entry_id 为空）。
      // 🔴 C8：`DISTINCT base,label` —— 阶段 2b 按词性各存了一份，不去重会印五遍。
      inflOf: this.db.prepare(`
        SELECT DISTINCT i.base, i.label_zh,
               (SELECT 1 FROM dict d WHERE d.word = i.base) AS ok
          FROM inflection i WHERE i.word_id = ?
         ORDER BY i.base, i.label_zh`),

      // 词元页反过来看：这个词有哪些形式
      forms: this.db.prepare(`
        SELECT DISTINCT d.word AS form, i.label_zh AS label
          FROM inflection i JOIN dict d ON d.id = i.word_id
         WHERE i.base_id = ? ORDER BY i.label_zh, d.word LIMIT 200`),

      // ⚠️ 只取**没有义项归属**的那 82,435 条。有归属的走 `relBySense`，
      //    否则同一条会在词条级和义项级各印一遍。
      //    实测 71,017 条全部挂在**可见**义项上（挂隐藏义项的 0 条、挂不存在义项的 0 条），
      //    所以这样拆开不会让任何一条从页面上消失。
      rel: this.db.prepare(`
        SELECT kind, target,
               (SELECT 1 FROM dict d WHERE d.word = sense_relation.target) AS ok
          FROM sense_relation
         WHERE word_id = ? AND kind <> 'alt_of' AND sense_id IS NULL
           AND COALESCE(hidden,0) = 0`),

      relBySense: this.db.prepare(`
        SELECT r.sense_id, r.kind, r.target,
               (SELECT 1 FROM dict d WHERE d.word = r.target) AS ok
          FROM sense_relation r
         WHERE r.sense_id IN (SELECT id FROM sense WHERE word_id = ?)
           AND r.kind <> 'alt_of' AND COALESCE(r.hidden,0) = 0`),

      // 🔴🔴 **2026-08-31 拆级。** 旧版是 `WHERE r.word_id = ?` —— 与关系层同一个毛病，
      //    而它更伤：库里 **7,947 条 alt_of 全部挂在义项上**，一律按词条级渲染就是
      //    **把义项级的话升级成词条级的断言**。`banco` 页顶上印出「异体 → banco de dados」，
      //    而 banco 是「银行」，它不是 banco de dados 的异体 —— **这句话本身是错的**。
      //    （是我 08-31 补 altOf 渲染时造出来的：数据一直在，渲染一接就把错话摆到了最上面。）
      //    ⇒ 词条级只留 `sense_id IS NULL` 的那 2,597 条（阶段 2f 给空白页接的，
      //      那些页面上它是唯一内容）；挂义项的走 `altOfBySense`，画进它自己的义项里。
      altOf: this.db.prepare(`
        SELECT r.target,
               (SELECT g.text FROM sense s
                  JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
                 WHERE s.word_id = (SELECT id FROM dict WHERE word = r.target)
                   AND COALESCE(s.hidden,0)=0 ORDER BY s.rank LIMIT 1) AS zh,
               (SELECT 1 FROM dict d WHERE d.word = r.target) AS ok
          FROM sense_relation r
         WHERE r.word_id = ? AND r.kind = 'alt_of' AND r.sense_id IS NULL
           AND COALESCE(r.hidden,0) = 0`),

      altOfBySense: this.db.prepare(`
        SELECT r.sense_id, r.target,
               (SELECT g.text FROM sense s
                  JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='zh'
                 WHERE s.word_id = (SELECT id FROM dict WHERE word = r.target)
                   AND COALESCE(s.hidden,0)=0 ORDER BY s.rank LIMIT 1) AS zh,
               (SELECT 1 FROM dict d WHERE d.word = r.target) AS ok
          FROM sense_relation r
         WHERE r.sense_id IN (SELECT id FROM sense WHERE word_id = ?)
           AND r.kind = 'alt_of' AND COALESCE(r.hidden,0) = 0`),

      audio: this.db.prepare(`
        SELECT COALESCE(url_ogg, url_mp3, url_wav, url_other) AS url,
               region, region_src, speaker
          FROM audio WHERE word = ?
         ORDER BY CASE region WHEN 'pt-BR' THEN 0 WHEN 'pt-PT' THEN 1 ELSE 2 END, id
         LIMIT 8`),
    };
  }

  getStats() {
    return this.q.stats.get() as Record<string, number>;
  }

  search(query: string, limit = 20): PortugueseSearchItem[] {
    const kw = query.trim();
    if (!kw) return [];
    const like = `${kw}%`;
    type Row = { id: number; word: string; pos: string | null };
    // 先查预计算表；未命中（长前缀、或大小写变体没算过）回退实时查询。
    let rows = this.q.cached.all(kw, limit) as Row[];
    if (rows.length === 0) rows = this.q.prefix.all(like, like, kw, kw, limit) as Row[];
    const items: PortugueseSearchItem[] = rows.map((r) => ({
      id: r.id, word: r.word, pos: r.pos,
      brief: (this.q.brief.get(r.id) as { text: string } | undefined)?.text ?? null,
    }));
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
        ...(this.q.collocSearchByText.all(like, limit) as ColHit[]),
        ...(this.q.collocSearchByNorm.all(like, limit) as ColHit[]),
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

  private sensesOf(wordId: number): PortugueseSense[] {
    const rows = this.q.senses.all(wordId) as Array<{
      id: number; pos: string | null; gender: string | null;
      zh: string | null; pt: string | null; en: string | null;
    }>;
    const tagRows = this.q.tags.all(wordId) as Array<{
      sense_id: number; kind: string; value: string;
    }>;
    const byId = new Map<number, { regions: string[]; registers: string[]; topics: string[] }>();
    for (const t of tagRows) {
      const e = byId.get(t.sense_id)
        ?? { regions: [], registers: [], topics: [] };
      if (t.kind === 'region') e.regions.push(t.value);
      else if (t.kind === 'register') e.registers.push(t.value);
      else if (t.kind === 'topic') e.topics.push(t.value);
      byId.set(t.sense_id, e);
    }
    const relRows = this.q.relBySense.all(wordId) as Array<{
      sense_id: number; kind: string; target: string; ok: number | null;
    }>;
    const relBy = new Map<number, Map<string, PortugueseRelationTarget[]>>();
    for (const r of relRows) {
      const m = relBy.get(r.sense_id) ?? new Map<string, PortugueseRelationTarget[]>();
      const arr = m.get(r.kind) ?? [];
      arr.push({ word: r.target, clickable: !!r.ok });
      m.set(r.kind, arr);
      relBy.set(r.sense_id, m);
    }
    const altRows = this.q.altOfBySense.all(wordId) as Array<{
      sense_id: number; target: string; zh: string | null; ok: number | null;
    }>;
    const altBy = new Map<number, PortugueseAltOf[]>();
    for (const r of altRows) {
      const arr = altBy.get(r.sense_id) ?? [];
      arr.push({ target: r.target, zh: r.zh, clickable: !!r.ok });
      altBy.set(r.sense_id, arr);
    }
    return rows.map((r) => ({
      id: r.id, zh: r.zh, pt: r.pt, en: r.en, pos: r.pos, gender: r.gender,
      etymKey: etymKeyOfEntry((r as { etymSrc?: string | null }).etymSrc,
        (r as { etymNoRaw?: string | null }).etymNoRaw),
      ...(byId.get(r.id) ?? { regions: [], registers: [], topics: [] }),
      relations: groupRelations(relBy.get(r.id) ?? new Map()),
      altOf: altBy.get(r.id) ?? [],
    }));
  }

  getEntry(word: string): PortugueseEntry | null {
    const kw = word.trim();
    if (!kw) return null;
    const row = (this.q.head.get(kw) ?? this.q.headCI.get(kw, kw)) as
      Record<string, unknown> | undefined;
    if (!row) return null;
    const id = row.id as number;
    const w = row.word as string;

    const readings = (this.q.readings.all(id) as Array<{
      ipa: string; notation: string | null; region: string | null;
      pos: string | null; src: string | null;
    }>).map((r) => ({ ...r, ipa: normalizePtIpa(r.ipa) ?? r.ipa }));

    // 词头单行展示用：巴葡取 pt-BR 或通用的第一条，欧葡同理。
    const pick = (reg: string) =>
      readings.find((r) => r.region === reg)?.ipa
      ?? readings.find((r) => r.region === null)?.ipa
      ?? null;

    // ⚠️ pt 今天这种「两级重复」是 **0 组**，所以下面这一步在 pt 上不改变任何输出。
    //    照样加：判据是结构性的，而 de(24,149)/it(9,173)/fr(7,153)/en(4,050) 都有 ——
    //    「本门恰好没有」不是不设防的理由（`[[criteria-narrower-than-you-think]]`）。
    const relAtSense = this.q.relBySense.all(id) as Array<{ kind: string; target: string }>;
    const relRows = dropDuplicatedAtSenseLevel(this.q.rel.all(id) as Array<{
      kind: string; target: string; ok: number | null;
    }>, relAtSense);
    // 🔴 **按 `(kind, target)` 去重** —— 外审 2026-08-30 逮到 `rotar` 的
    //    `girar`/`rotacionar` 印三遍、`bem → mal` 印七遍，全库 **14,386 组**。
    //    根因：数据层的去重键是 `(word_id, sense_id, kind, target)`，而
    //    **同一个词的不同义项指向同一个近义词**就绕过去了（`bem` 七条义项都说反义是 `mal`）。
    //    ⚠️ **不在数据层删** —— 「这条关系属于哪个义项」是有用的信息；
    //      重复只存在于"把所有义项的关系并成一列展示"这一步，就在这一步去掉。
    const relMap = new Map<string, PortugueseRelationTarget[]>();
    const relSeen = new Set<string>();
    for (const r of relRows) {
      const key = `${r.kind}\u0000${r.target}`;
      if (relSeen.has(key)) continue;
      relSeen.add(key);
      const arr = relMap.get(r.kind) ?? [];
      arr.push({ word: r.target, clickable: !!r.ok });
      relMap.set(r.kind, arr);
    }
    const relations = groupRelations(relMap);

    // 变形标签同样要去重，而且**要吃掉"泛化标签"**：
    // 外审逮到 `podaste` 同时列「陈述式第二人称单数」和「陈述式简单过去时第二人称单数」，
    // `musaranhos pigmeus` 同时列「复数」和「阳性复数」—— 后者包含前者。
    // ⇒ 同一个 base 下，若某标签是另一标签的**子串**，只留更具体的那条。
    const rawInfl = (this.q.inflOf.all(id) as Array<{
      base: string; label_zh: string | null; ok: number | null;
    }>).map((r) => ({ base: r.base, label: r.label_zh, clickable: !!r.ok }));
    // 🔴 第一版判据是「标签 A 是标签 B 的**连续子串**」—— 渲染出来当场打回：
    //    `podaste` 的「陈述式第二人称单数」不是「陈述式简单过去时第二人称单数」的连续子串
    //    （中间插了「简单过去时」）。判据比它要描述的东西**窄**。
    //    ⇒ 按含义写：把标签切成**语法成分**，若 A 的成分是 B 的子集，A 更泛，丢掉 A。
    // 🔴 **选择支按长度降序生成** —— `[[regex-alternation-order]]` 记过三次：
    //    正则选择支是**从左到右 first-match，不是最长匹配**，短的排前面就挡住长的
    //    （`分词` 排在 `过去分词` 前面时，`过去分词阴性单数` 会被切成 `分词`+…）。
    //    ⇒ 不手写顺序，由代码排。
    const inflections = rawInfl.filter((x, _i, all) => !all.some((y) => {
      if (y === x || y.base !== x.base || !x.label || !y.label) return false;
      if (y.label === x.label) return false;
      const px = ptPartsOf(x.label);
      const py = ptPartsOf(y.label);
      if (px.size === 0) return false;
      if (!([...px].every((p) => py.has(p)))) return false;   // x 的成分不全在 y 里 ⇒ 不比
      if (px.size < py.size) return true;                     // x 真子集 ⇒ x 更泛，丢
      // 成分集相等（`分词` vs `过去分词` 归一后都是 {分词}）⇒ 留字面更完整的那条。
      return y.label.length > x.label.length
        || (y.label.length === x.label.length && y.label > x.label);
    }));

    const entry: PortugueseEntry = {
      lang: 'pt', id, word: w,
      sources: [],   // getEntry 拿到 db 后按真实 src 填（B33①）
      blank: false,   // getEntry 拿到 db 后覆盖
      etymologyEditions: this.etymEditions,
      // 键 ＝ `${edition}:${etym_no}`，与 `etymKeyOfEntry()` 拼出来的那把逐字一致。
      etymologyTexts: Object.fromEntries(
        (this.etymologyQuery.all(id) as Array<{
          edition: string; etym_no: string; text: string }>)
          .map((x) => [`${x.edition}:${x.etym_no}`, x.text])),
      ipaBr: pick('pt-BR') ?? normalizePtIpa(row.ipa_br as string | null),
      ipaPt: pick('pt-PT') ?? normalizePtIpa(row.ipa_pt as string | null),
      pos: row.pos as string | null,
      isLemma: row.is_lemma === 1,
      vconj: row.vconj as string | null,
      transitivity: row.transitivity as string | null,
      pronominal: row.pronominal === 1,
      pp: row.pp as string | null,
      ppShort: row.pp_short as string | null,
      gender: row.gender as string | null,
      plural: row.plural as string | null,
      feminine: row.feminine as string | null,
      comparative: row.comparative as string | null,
      adjPos: row.adj_pos as string | null,
      government: row.government as string | null,
      level: row.level as string | null,
      freqZipf: (row.freq_zipf as number | null) ?? null,
      senses: this.sensesOf(id),
      readings,
      examples: (this.q.examples.all(w) as Array<{
        sense_id: number | null; text: string; ref: string | null;
        bold: string | null; zh: string | null; en: string | null; tags: string | null;
      }>).map((e) => ({
        senseId: e.sense_id, text: e.text, zh: e.zh, en: e.en, ref: e.ref,
        bold: parseBold(e.bold), tags: e.tags,
      })),
      collocations: this.q.colloc.all(id) as PortuguesePhrase[],
      inflections,
      forms: this.q.forms.all(id) as PortugueseForm[],
      relations,
      altOf: (this.q.altOf.all(id) as Array<{
        target: string; zh: string | null; ok: number | null;
      }>).map((r) => ({ target: r.target, zh: r.zh, clickable: !!r.ok })),
      audio: (this.q.audio.all(w) as Array<{
        url: string; region: string | null; region_src: string | null;
        speaker: string | null;
      }>).map((a) => ({
        url: a.url, region: a.region, regionSrc: a.region_src, speaker: a.speaker,
      })),
      baseForms: [...new Set(inflections.map((i) => i.base))],
      bases: [],
      flag: row.flag as string | null,
    };

    // 变形页内联展示原形的词义（读者搜 `falávamos` 要看到 `falar` 的意思）
    for (const bw of entry.baseForms.slice(0, 3)) {
      if (bw === entry.word) continue;
      const br = (this.q.head.get(bw) ?? this.q.headCI.get(bw, bw)) as
        Record<string, unknown> | undefined;
      if (!br) continue;
      const bid = br.id as number;
      const brd = this.q.readings.all(bid) as Array<{ ipa: string; region: string | null }>;
      const bpick = (reg: string) =>
        normalizePtIpa(brd.find((r) => r.region === reg)?.ipa
          ?? brd.find((r) => r.region === null)?.ipa ?? null);
      entry.bases.push({
        word: br.word as string, pos: br.pos as string | null,
        ipaBr: bpick('pt-BR') ?? normalizePtIpa(br.ipa_br as string | null),
        ipaPt: bpick('pt-PT') ?? normalizePtIpa(br.ipa_pt as string | null),
        gender: br.gender as string | null,
        senses: this.sensesOf(bid),
      });
    }
    entry.sources = sourcesForWord(this.db, entry.id, entry.word, 'pt');
    entry.blank = isEmptyEntry(this.db, 'pt', entry.id);
    return entry;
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
      lang: 'pt',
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
