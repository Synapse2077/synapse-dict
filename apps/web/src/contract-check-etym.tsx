/**
 * 词源分块契约闸：跨 en/es/it/fr/pt/de/ja **七门**。2026-09-12（ja 2026-09-20 补登记）。
 *
 * ═══ 起因 ═══
 * 用户看 en 的 `gore` 问「这个单词为什么有两轮名词/动词？」
 * 数据没错 —— `gore` 是**三个不同词源的同形词**（①血/污物 ②用角刺戳 ③三角形地块），
 * kaikki 按词源分块、每块各有名动。错的是展示层两件事：
 *   ① **从来没说过有多个词源** ⇒ 读者只看到「名词…动词…名词…动词」，以为是 bug；
 *   ② 「相邻同词性合组」**跨过了词源边界** ⇒ `gore` 词源①的动词（涂血于）
 *      与词源②的动词（用角刺戳）被并进同一个「动词」组；
 *      `curious` 的化学义「含三价锔的」（来自 curium）紧跟在「精心制作的」后面。
 *
 * ═══ 为什么是一份跨六门的闸，不是六个文件各抄一份 ═══
 * 判据本身与语种无关：**「页面上印出来的词源/词性分块，要和义项数据算出来的一致」**。
 * 抄六份的下场这个仓库有现成的账 —— de 那 16 个孤儿类名、五门各抄一份的搭配 JSX。
 * ⚠️ 六门的取数字段不一样（es 是 `unifiedSenses`，其余是 `senses`），
 *    分组键也不完全一样（it 还多一个 `entryId`）⇒ 闸**不复刻分组逻辑**，
 *    而是拿「词性 + 词源」这个**共同的必要条件**去比，it 多出来的细分不算错。
 *
 * ═══ 用法（仓库根目录）═══
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-etym.tsx
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-etym.tsx --mutate
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import {
  EnglishEntryView, SpanishEntryView, ItalianEntryView,
  FrenchEntryView, PortugueseEntryView, GermanEntryView, JapaneseEntryView,
  KoreanEntryView,
} from './App';
import { etymologyDisplay } from '@synapse-dict/dict-labels';
import { sensesByEtymFirstSeen, etymEditionOf } from './sense-order';

const mutate = process.argv.includes('--mutate');
const PER = 24;
type Lang = 'en' | 'es' | 'it' | 'fr' | 'pt' | 'de' | 'ja' | 'ko';
const LANGS: Lang[] = ['en', 'es', 'it', 'fr', 'pt', 'de', 'ja', 'ko'];
// 2026-12-08（用户定 B）：这几门的视图在分组前按词源首次出现聚拢。
//   闸的期望序列必须用同一顺序，否则「两个词源 ①」的旧形状会 G1 红/假绿。
//   fr 在 2026-12-08 美化释义板块时接入；其余门没有接，保持原顺序。
const ETYM_FIRST_SEEN = new Set<Lang>(['en', 'es', 'it', 'fr', 'pt']);

const VIEW: Record<Lang, unknown> = {
  en: EnglishEntryView, es: SpanishEntryView, it: ItalianEntryView,
  fr: FrenchEntryView, pt: PortugueseEntryView, de: GermanEntryView,
  ja: JapaneseEntryView, ko: KoreanEntryView,
};
/** es 的义项在 `unifiedSenses` 里，其余六门在 `senses`。 */
const SENSE_FIELD: Record<Lang, string> = {
  en: 'senses', es: 'unifiedSenses', it: 'senses',
  fr: 'senses', pt: 'senses', de: 'senses', ja: 'senses', ko: 'senses',
};

/**
 * 🔴🔴 **每门「词源在页面上长什么样」的声明 —— 判据按形状分支，不按语种码分支。**
 *
 * 2026-09-20 加 ja 时逼出来的。ja 与前六门有**两处实质不同**，两处都不是缺陷，
 * 是日语读者认同形异源的方式本来就不一样 —— 直接把 `'ja'` 塞进 `LANGS` 会满屏假红，
 * 而假红与真红长得一模一样（这个文件里已经栽过两次：圈号 65 条、徽标 22 条）：
 *
 *   ① **词源标题是「回退式」的，不是常备的。** ja 按「词性＋词源」断组（与六门同一条规矩），
 *      但组标题印的是**读音**（`猫` ＝ 汉字／名词 ねこ／名词 ねこま）——
 *      日语的同形异源读者是按读音认的，常备一个序号反而说不出区别在哪。
 *      ⚠️ 只有**读音救不了场**时才退回印序号：两支词源读音一模一样（`3K` 两支都念
 *      さんけい）⇒ 读音标签整个不出现，页面上连着两个裸「名词」。
 *      实测 518 个词形／593 对，**590 对是这个机制**（2026-09-20 由本闸 G4 逮到并修）。
 *      ⇒ G1 对 ja 比的是**回退规则算出来的序列**，不是六门那个"多词源就印"的序列。
 *   ② **每个词性组都印词源正文**（ja）；六门只在**多词源**时才印（`etymHeadOf()` 为真才渲染），
 *      ko 是第三种：**每支词源一条**（含单词源）。三种都在 `Shape.noteMode` 上登记着。
 *      ⚠️ 这条差异记在这儿是因为它**对读者可见**：en 库里 493,490 条词源正文，
 *        单词源的词（98%+）一条都印不出来。孰对孰错不在本闸的射程内，
 *        但**两种形状都得有闸守着**，否则哪天谁把 ja 改成六门那样，没有一条断言会响。
 */
type Shape = {
  /**
   * `always` ＝ 多词源就给每一块印「词源 ①」（六门）；
   * `fallback` ＝ 平时靠读音标签认，**只有读音分不开相邻两组时才退回印序号**（ja）。
   */
  etymHeadings: 'always' | 'fallback';
  /**
   * 词源正文印几条。**三种，各有实测理由，别合并：**
   *   `multi-only` 六门 —— 只在词有 ≥2 支词源时印。
   *      🔴🔴 这是**六门的疤，不是标准**：`<EtymologyNote>` 被套在
   *      `etymHeadOf(…) &&` 里面，而它单词源时返回 null ⇒ 2026-09-27 实测
   *      **1,064,186 个词形**的词源正文一个字都到不了读者
   *      （en 424,409／88.7%、fr 304,620／99.6%、de 152,236／99.1%、
   *       it 97,459、pt 48,875、es 36,587）。实证：en `porion` 库里有
   *      `From Ancient Greek πόρος …`，页面从「释义」直接跳到「名词」。
   *      ⇒ 已记 `docs/BACKLOG.md`。这里**如实登记现状**，不假装它是对的。
   *      ✅ 2026-10-27 B18 结清后**已无门用它**，六门都改登 `multi-or-text`；留着是为了
   *         哪天谁把某门改回去，登记表上一眼看得出那是在退回疤上。
   *   `multi-or-text` B18 修过的门（2026-10-27 起 en）—— 多词源同 `multi-only`；
   *      单词源**库里有正文才印**（不带序号的「词源」＋正文），没正文一个字都不说
   *      （en-edition 没词源号的义项键都是 `en-edition:0`，说「源头未给出」是几百万页的噪声）。
   *   `group` ja —— 每个**词性组**都印一条。
   *   `etymology` ko —— 每**支词源**印一条（含单词源），一支跨几个词性组只印一次。
   */
  noteMode: 'multi-only' | 'multi-or-text' | 'group' | 'etymology';
  /** 2026-12-04/07：视图有没有「未标注词源」支（词源 #）。
   *  es/en/it 有；其余门没有 —— 没这一支的门不许被 G5 追着要。 */
  unlabeledBranch?: boolean;
  /** 2026-12-08（用户定，fr 试做）：无义词的词源正文**并入正常词源编号**
   *  （「词源 ② · 0 条」+ 正文 +「暂无对应义项」），不再走 `.etym-orphan` 单独块。
   *  闸的期望序列要把这些键也算进去，否则 G1 会认为页面多印了一个标题。 */
  orphanAsEtym?: boolean;
  /** 2026-12-24（用户定）：ko 隐去「其余词源」块 —— 只有挂得上义项组的正文算读者口径；
   *  孤立（词级/无义项）词源全部不再展示，I1/I2 不把它们当应有的正文。 */
  hideOrphan?: boolean;
};
const SHAPE: Record<Lang, Shape> = {
  en: { etymHeadings: 'always', noteMode: 'multi-or-text', unlabeledBranch: true, orphanAsEtym: true },
  es: { etymHeadings: 'always', noteMode: 'multi-or-text', unlabeledBranch: true, orphanAsEtym: true },
  it: { etymHeadings: 'always', noteMode: 'multi-or-text', unlabeledBranch: true, orphanAsEtym: true },
  fr: { etymHeadings: 'always', noteMode: 'multi-or-text', orphanAsEtym: true },
  pt: { etymHeadings: 'always', noteMode: 'multi-or-text', unlabeledBranch: true, orphanAsEtym: true },
  // 2026-12-10（de 美化）：de 也接上了 1+2（G60 的口径）与「词源 ？」支。
  //   ⚠️ 旧登记说「de 孤立词源 0」——那个测量**把同一义项的另一版 src_ref 也算成了使用**
  //   （`kk-de:feist:adj:0#0` 与 `kk-en:feist:adj:1:0#0` 挂在同一个义项上，
  //   而展示层每个义项只取一个 ref）。按读者口径实测：**26,032 个词有跨版本孤立词源**
  //   （同一版本内的 0 个）⇒ 正是 G60 那条 1+2 要隐藏的形状。
  de: { etymHeadings: 'always', noteMode: 'multi-or-text', unlabeledBranch: true, orphanAsEtym: true },
  // 2026-12-15 ja 美化：词源块对齐标准（多词源标题 + 分支符、无义词源 1+2、孤词源并入编号）。
  ja: { etymHeadings: 'always', noteMode: 'multi-or-text', unlabeledBranch: true, orphanAsEtym: true },
  // 🔴🔴 **ko 2026-09-26 才登记进来（K26），而登记之前它的词源层对读者完全不可见。**
  //    实测：另外七门的视图各调用 `<EtymologyNote>` **1 次**，`KoreanEntryView` **0 次**，
  //    而且 `korean.ts` 连 `etymologyTexts`/`etymologyEditions` 都没端出来 ——
  //    38,796 条词源正文一个字都印不出来，阶段 7 却打着 ✅。
  //    这是**第三次同形**（`french.ts` 的 `FROM audio` 0 次／ja 的 `etymology` 表缺席三个月）。
  //
  // 🔴 **两处形状我第一版都声明错了，是这道闸当场报红纠正的**（G1 12 条、H1 26 条、H2 3 条）：
  //   ① `etymHeadings` 不是 `'always'` 而是 **`'fallback'`**。ko 的 `needEtym` 判的是
  //      「相邻两组**词性相同**时才印词源号」（判据是"读者凭什么看出这两块是分开的"），
  //      不是六门的"多词源就印"。⭐ 而 `fallbackHeads()` 在**没有假名**时正好退化成
  //      这条规则（`showKana` 为假 ⇒ `title()` 只比词性）—— **闸的形状抽象已经覆盖 ko，
  //      不需要第三种**。我照抄六门的 `'always'`，页面上少印的那些当场被 G1 逮到。
  //      🔴🔴 **2026-09-27 改回 `'always'` —— 09-26 那个 `'fallback'` 登记的是一个缺陷。**
  //      那条窄规则的注释写着「判据写的是读者眼睛看到的那件事（这两块凭什么分开）」，
  //      用意对，实现只覆盖了**词性相同**那一种。词性不同时读者看到了一个分开的理由，
  //      **而那个理由是错的**：它们分开是因为词源不同，词性不同只是附带。
  //      实测 **441 个词形**栽在这上面（`-ㄹ` 两支词源是助词/后缀两个不同来源的词，
  //      页面两块无标题 ⇒ 读者分不出是两个词还是一个词的两种词性），
  //      正是 **K20**（谚文那一页是一个*词形*不是一个*词*）的展示面。
  //      ⚠️ 当时我把它当成「ja 的形状抽象正好覆盖 ko」收了，
  //      **而那个"正好"是两个缺陷长得一样**，不是同一条设计。
  //   ② 正文不是"只在多词源时印"。ko 单词源的词也印。
  //      ⭐ 这是**量过之后的产品决定，不是省事**：有词源的 33,161 个词形里
  //      **91.1%（30,204）是单词源** ⇒ 照六门那样"只在多词源时印"，
  //      这 30,204 个词一个字都看不到，正是本文件给 en 记的那个疤（98%+ 印不出来）。
  //
  // 🔴 **2026-09-27 从 `group` 改成 `etymology`，改的是被登记下来的一个副作用。**
  //    「每个词性组印一条」这个写法保住的是**覆盖**（单词源也印），
  //    而它的副作用是**同一支词源的正文在几个词性块里各印一遍** ——
  //    实测 **430 个词形**在重复印、合计多印 **488 遍**
  //    （`-니` 6 个词性块只有 4 支词源，etym 1 和 2 各印了两遍）。
  //    ⇒ 覆盖的理由一个字没变，去掉的只是重复。**这不是把红改绿**：
  //      H1/H2 的期望值从"块数"改成"支数"，少印一支照样红（变异验证 M7/M8）。
  // 🔴 同时 2026-09-27 把词源那一块（标题＋正文）**移到词性之上** ——
  //    用户看 `아름답다` 问「这是什么啊，我有点看不懂」：那段正文当时压在词性下面、
  //    紧挨中文释义，而单词源时连「词源 ①」都不印 ⇒ 读起来就是义项的一部分。
  //    并给单词源的词印不带序号的「词源」（类名 `etym-title`，不是 `etym-label` ——
  //    G2 禁止的是"只有一支却印序号"，而"这一段是词源"在单词源时同样要说）。
  ko: { etymHeadings: 'always', noteMode: 'etymology', hideOrphan: true },
};

/**
 * 🔴🔴 **登记表自检：库里建了 `etymology` 表的语种，必须在 `LANGS` 里。**
 *
 * 2026-09-20 加的，而它要补的洞就是**这道闸自己身上那个**：
 * `scripts/ingest_etymology.py` 2026-09-14 就有，ja 09-15 开建却没进它的名单 ——
 * 于是 ja 整整三个月连 `etymology` 表都没有，而**数据九个阶段全绿、展示层十六条全绿**。
 * 收尾打完结标记的当天才发现，标记当天撤回。
 *
 * ⇒ 与 `scripts/test_backup_policy_gate.py` 的 `_discover()` 同一个形状：
 *   **闸查的是「登记了的那几门对不对」，没有一条查「是不是所有门都登记了」。**
 *   名单从磁盘推，对不上就红；加语种时不需要记得改这里，忘了它会自己响。
 */
/**
 * 🔴 **带锁的豁免**：词源数据形状与前八门不同的语种（按 `etymNo` 存成列表、不走 `etymKey`），
 * 由**它自己的契约闸**守词源。登记要写明是哪个文件里的哪一条 —— 那条断言不在了就判红，
 * 豁免不许变成「没人守」。
 * ⚠️ 2026-10-27 做 B18 时才发现：vi（10-06 上线）、ru（10-25 上线）之后这道闸**一直红在登记表自检上**，
 *    而它不在任何一门的 `run_gates` 里 ⇒ 没人跑、没人看见（B14/B15 同形）。
 * ⚠️ ru（2026-12-30 美化）保留豁免：ru 是多版 `etymologies[]` 形状（无 `etymologyTexts`/`etymKey`，
 *    `etym_no` 只在部分版本有编号），由 `contract-check-ru.tsx` 的 C36 守词源前移/分支/摘要；
 *    跨版词源归并规则定了再收掉本豁免。
 */
const OWN_GATE: Record<string, { file: string; marker: string }> = {
  vi: { file: 'contract-check-vi.tsx', marker: "B18：词源号对不上时词源仍然印出来" },
  ru: { file: 'contract-check-ru.tsx', marker: "id: 'C7', word: 'тараса'" },
};

function registryGate(): string[] {
  const bad: string[] = [];
  // 🔴🔴 **名单从磁盘推，不从我的记忆推 —— 而这一行我第一版写错了。**
  //    2026-09-20 我写下「名单从磁盘推」这句话的同一天，把语种列表**硬编码成了七个**
  //    （`['en','es','it','fr','pt','de','ja']`）。开始做韩语时才发现：
  //    ko 建完库、这道闸**根本不会去看它** —— 正是它要防的那个病，原样犯在它自己身上。
  //    ⇒ 扫 `data/db/` 目录，有几个成品库就检查几门。加语种不需要改这里。
  const dbDir = new URL('../../../data/db/', import.meta.url).pathname;
  const langs = readdirSync(dbDir)
    .map((f) => /^synapse-dict-([a-z]{2})\.sqlite$/.exec(f)?.[1])
    .filter((x): x is string => !!x)
    .sort();
  for (const d of langs) {
    const f = `${dbDir}synapse-dict-${d}.sqlite`;
    if (!existsSync(f)) continue;
    const db = new DatabaseSync(f, { readOnly: true });
    const has = (db.prepare(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='etymology'",
    ).get() as { n: number }).n > 0;
    db.close();
    const own = OWN_GATE[d];
    if (has && own) {
      const src = readFileSync(new URL(`./${own.file}`, import.meta.url), 'utf8');
      if (!src.includes(own.marker)) bad.push(`${d}：豁免说由 ${own.file} 守词源，而那条断言（${own.marker}）不在了`);
      continue;
    }
    if (has && !(LANGS as string[]).includes(d)) {
      bad.push(`${d}：库里有 etymology 表，而 LANGS 名单里没有它 ⇒ 这门的词源层没有任何闸`);
    }
  }
  return bad;
}

// `kana` 只有 ja 有 —— 回退式词源标题的判据要用它（读音分不分得开相邻两组）。
type Sense = { pos: string | null; etymKey?: string | null; kana?: string | null };
type Entry = Record<string, unknown>;

function render(lang: Lang, entry: Entry): string {
  return renderToStaticMarkup(createElement(VIEW[lang] as never, {
    entry: entry as never, speakLocale: 'x', onWord: () => {}, speak: () => {},
  } as never));
}

const CIRCLED = '⓪①②③④⑤⑥⑦⑧⑨';

// B4（2026-11-01）：`OrphanEtym` 那一块（配不上任何义项分组的词源，单独印）。
//   H1–H4 守的是**分组下的**正文，判之前先剥掉它，含义一字不变；这一块由 I1/I2 守。
const ORPHAN_RX = /<section class="entry-section etym-orphan">[\s\S]*?<\/section>/g;
const stripOrphan = (h: string) => h.replace(ORPHAN_RX, '');
const orphanOf = (h: string) => (h.match(ORPHAN_RX) || []).join('');
const unescape = (x: string) => x.replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const shownTexts = (h: string) => [...h.matchAll(
  /class="etym-text(?: etym-text-none)?"[^>]*>([\s\S]*?)<\/div>/g)]
  .map((m) => unescape(m[1].replace(/<span class="sense-src-lang">[^<]*<\/span>/g, '')
    .replace(/<[^>]*>/g, '')).trim());
// ko 的汇总块（K36①，2026-10-27）：同一件事 ko 早做过，段落类名是 `ko-etym-orphan-text`、前面带来源标签。
//   🔴 I1 第一版只认 `etym-text` ⇒ ko 26 页假红（它们**印着**，只是换了类名）。读者口径要认页面上所有词源正文段。
const koOrphanTexts = (h: string) => [...h.matchAll(
  /class="ko-etym-orphan-text"[^>]*>([\s\S]*?)<\/div>/g)]
  .map((m) => unescape(m[1].replace(/<span class="ko-etym-src">[^<]*<\/span>/g, '')
    .replace(/<[^>]*>/g, '')).trim());

/** HTML 里实际印出来的「词源/词性」标题序列。 */
function headsInHtml(h: string): string[] {
  const out: string[] = [];
  for (const m of h.matchAll(
    /<div class="(etym-label|pos-group-label(?: pos-group-unset)?)"[^>]*>([^<]*)</g)) {
    if (m[1] === 'etym-label') {
      // ⚠️ 词源号在页面上是**圈号**（`词源 ①`）。`①` 不是 `\d`，
      //    第一版直接 `replace(/\D/g,'')` 得到空串 ⇒ 65 条假红。
      //    **闸自己的 bug 长得和真缺陷一模一样**，回去看渲染原文才分得清。
      const c = [...m[2]].find((ch) => CIRCLED.includes(ch));
      out.push(`E${c ? CIRCLED.indexOf(c) : m[2].replace(/\D/g, '') || '?'}`);
    } else out.push('P');
  }
  return out;
}

/**
 * 两条义项能不能并进同一组 —— **与组件 `App.tsx` 的 `sameEtymGroup` 逐字一致**。
 * 🔴 `etym` 为 `null` 表示**我们不知道这条义项的词源**，不是「词源不同」。
 *    拿 `null !== 已知值` 去断组，就会凭不确定性在页面上画一条线
 *    （es 的 `pasar` 被断成两个「动词」组，17,477 个词中招）。
 * ⚠️ 闸与组件各写一份同样的规则是有风险的（两边会漂移）——
 *    这里之所以还是写一份，是因为**闸必须独立算出"应该是什么样"**，
 *    直接 import 组件的分组函数就变成了"拿实现验实现"。
 *    ⇒ 代价用注释顶住：**改了一边必须改另一边**，G1/G3 会立刻报红（这次就是）。
 */
function sameEtymGroup(prev: string | null, cur: string | null): boolean {
  if (prev === null || cur === null) return true;
  return prev === cur;
}

/** 从义项数据算出**应有的**标题序列。与组件同一套规则，但不复刻 it 的 entryId 细分。 */
function headsExpected(senses: Sense[], shape: Shape, texts?: Record<string, string>): string[] {
  // 2026-12-08（fr 试做）：无义词的词源正文也占一个「词源 N · 0 条」标题。
  let orphanKeys = shape.orphanAsEtym && texts
    ? Object.keys(texts).filter((k) => etymologyDisplay(texts[k])).sort()
    : [];
  if (senses.length === 0 && orphanKeys.length === 0) return [];
  const groups: Array<{ pos: string | null; etym: string | null }> = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = groups[groups.length - 1];
    if (last && last.pos === s.pos && sameEtymGroup(last.etym, etym)) {
      if (last.etym === null) last.etym = etym;   // 组的 etym 取第一个已知的
      continue;
    }
    groups.push({ pos: s.pos, etym });
  }
  const known = new Set(groups.map((g) => g.etym).filter((x): x is string => !!x));
  orphanKeys = orphanKeys.filter((k) => !known.has(k));
  // 与组件 / etymBlocksOf 同一规则：有义项时只保留同版本 orphan。
  if (senses.length > 0) {
    const eds = new Set(senses.map((s) => s.etymKey)
      .filter((x): x is string => !!x).map(etymEditionOf));
    orphanKeys = orphanKeys.filter((k) => eds.has(etymEditionOf(k)));
  }
  const hasOrphan = orphanKeys.length > 0;
  // 词源序号：**按出场顺序重排**（两个来源的编号不是同一个命名空间，见 etym.ts）
  const order = new Map<string, number>();
  for (const g of groups) if (g.etym && !order.has(g.etym)) order.set(g.etym, order.size + 1);
  // 2026-12-07：有「未标注词源」支时，单词源也印「词源 ①」（`forceHead`），
  //   否则页面上只有「词源 #」、没有 ①。
  const forced = !!shape.unlabeledBranch && senses.some((s) => !s.etymKey) && order.size === 1;
  const out: string[] = [];
  groups.forEach((g, i) => {
    // 2026-12-08：有「无义词源」块时，即使有义项这边只有 1 支也要印序号 ——
    //   页面上的总编号会变成 ①/②，第一支不能没有 ①。
    if ((order.size > 1 || forced || hasOrphan) && g.etym !== null
        && (i === 0 || groups[i - 1].etym !== g.etym)) {
      out.push(`E${order.get(g.etym)}`);
    }
    if (g.pos) out.push('P');
  });
  // 无义词源块排在有义项块之后（组件同一顺序：字典序）。
  // ⚠️ 整页没有义项、又只有一支词源时，组件不印序号（B18 同一套），
  //    所以期望里也不加 `E`（否则 G1 会认为页面少印了一个标题）。
  const singleOrphanNoHead = senses.length === 0 && orphanKeys.length === 1;
  for (const k of orphanKeys) {
    if (!order.has(k)) order.set(k, order.size + 1);
    if (!singleOrphanNoHead) out.push(`E${order.get(k)}`);
  }
  return out;
}

/**
 * **页面上会印出几个词源块、每块属于哪一支** —— 按出场顺序，可重复。
 *
 * 🔴 不是「去重后的键列表」。第一版那么写，it 的 `o`/`peso`/`radio` 当场报
 *    「3 支词源、页面上 4 条正文」——**同一支词源被别的支隔开后会再印一次标题**
 *    （组件的 `etymHeadOf` 判的是「与上一组不同」，不是「以前没出现过」）。
 *    ⇒ 判据必须与组件同一口径：走分组序列，每次 etym 变化就是一块。
 * ⚠️ 分组规则与上面 `headsExpected` 同源，只是返回键而不是序号 ——
 *    两处要一起改（这份闸本来就承认"独立算一遍"的代价，注释在 `sameEtymGroup` 上）。
 */
const textsOf = (e: Entry) => (e as { etymologyTexts?: Record<string, string> }).etymologyTexts;

function etymBlocksOf(senses: Sense[], shape: Shape, texts?: Record<string, string>,
  editions?: string[]): string[] {
  // 2026-12-08（fr 试做）：无义词的词源正文也占一个正常词源块。
  const orphanKeys = shape.orphanAsEtym && texts
    ? Object.keys(texts).filter((k) => etymologyDisplay(texts[k])).sort()
    : [];
  // 2026-12-09（用户定 1+2）：有义项时只保留与有义项词源**同版本**的 orphan；
  //   整页无义项时全部保留。与 App.tsx 的 `filterOrphanEtymKeys` 同一规则。
  const orphanKeep = (() => {
    if (senses.length === 0) return orphanKeys;
    const eds = new Set(senses.map((s) => s.etymKey)
      .filter((x): x is string => !!x).map(etymEditionOf));
    return orphanKeys.filter((k) => eds.has(etymEditionOf(k)));
  })();
  const finish = (out: string[]) => [
    ...out,
    ...orphanKeep.filter((k) => !out.includes(k)),
  ];
  if (senses.length === 0) return finish([]);
  const groups: Array<{ pos: string | null; etym: string | null }> = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = groups[groups.length - 1];
    if (last && last.pos === s.pos && sameEtymGroup(last.etym, etym)) {
      if (last.etym === null) last.etym = etym;
      continue;
    }
    groups.push({ pos: s.pos, etym });
  }
  // ja：**每个组都印一条正文**，与"这支词源以前出没出现过"无关。
  // ⚠️ 不能走下面那条「与上一组不同才算一块」的路 —— `(名词 E1)(动词 E1)` 在 ja 上
  //    是**两条正文**，按六门的口径只会算出一块，H1 当场假红。
  //    `etym` 为 null 的组组件一个字都不印（`EtymologyNote` 第一行就 return null），
  //    所以不计入；ja 实测 `etym_no` 一条 NULL 都没有，这个分支是给将来兜底的。
  if (shape.noteMode === 'group') {
    return finish(groups.map((g) => g.etym).filter((x): x is string => x !== null));
  }
  // ko：每**支**词源一条正文（含单词源），一支跨几个词性组只算一条。
  // ⚠️ 与下面六门那条的差别只在**要不要先排掉单词源**，走的都是
  //    「与上一组不同才算一块」——所以这里不能提前 return，得共用下面那段。
  const distinct = new Set(groups.map((g) => g.etym).filter((x) => x !== null));
  if (shape.noteMode === 'multi-only' && distinct.size <= 1) return finish([]);
  const out: string[] = [];
  groups.forEach((g, i) => {
    if (g.etym !== null && (i === 0 || groups[i - 1].etym !== g.etym)) out.push(g.etym);
  });
  // B18：单词源只在库里有正文时才印（判据与 `EtymologyNote` 同一个 `etymologyDisplay`）
  //   🔴 2026-11-26：`EtymologyNote` 改印 `etymologyDisplay`（第一句压到 ≤220 字），
  //   「有没有正文」的判据跟着换；两者非空性相同，但判据必须同源。
  if (shape.noteMode === 'multi-or-text' && distinct.size <= 1) {
    // 2026-12-07：`forceHead`（有未标注支）时，单词源也印标题；源头没正文就印
    //   「源头未给出」（`EtymologyNote` 的 `quietIfNone=!head` 为假）。所以这一支
    //   要计入期望，不能按“有没有正文”过滤掉。是否真印还要过 H1 的 editions 过滤。
    const forced = !!shape.unlabeledBranch && senses.some((s) => !s.etymKey);
    // 2026-12-08（fr 试做）：有「无义词源」块时，页面会给**有义项但没正文**的
    // 那一支也印「词源 ① + 源头未给出」（`book`：en 支无正文、fr 支有正文无义项）。
    // 期望要跟着算，不能再按「有没有正文」把它过滤掉。
    if (forced || (shape.orphanAsEtym && orphanKeep.length > 0)) return finish(out);
    // 2026-12-29（九门统一「有分支就渲染」）：单支缺正文但该支来源版已抽过 ⇒ 也会印
    //   「暂无该支词源说明」，期望里要算一条；版没抽过仍沉默。
    return finish(out.filter((k) => etymologyDisplay(texts?.[k])
      || (!!editions && editions.includes(editionOf(k)))));
  }
  return finish(out);
}

/**
 * **回退式词源标题（ja）应有的序列。** 与组件 `JapaneseEntryView` 的 `needEtym` 同一条规则。
 *
 * 🔴 判据是读者眼睛看到的那件事本身：**这一组的标题与上一组一模一样** ⇒ 必须说出为什么分两块。
 *    不是"多词源就印"（那是六门的规矩，日语上是噪声：`猫` 的 ねこ/ねこま 已经说清楚了）。
 * ⚠️ 与 `sameEtymGroup` 同族的代价：闸与组件各写一份同样的规则，**改了一边必须改另一边**，
 *    否则 G1 立刻报红。之所以还是各写一份，是因为直接 import 组件的函数就变成了拿实现验实现。
 */
function fallbackHeads(senses: Sense[]): string[] {
  const groups: Array<{ pos: string | null; kana: string | null; etym: string | null }> = [];
  for (const s of senses) {
    const etym = s.etymKey ?? null;
    const last = groups[groups.length - 1];
    if (last && last.pos === s.pos && last.etym === etym) continue;
    groups.push({ pos: s.pos, kana: s.kana ?? null, etym });
  }
  const showKana = new Set(groups.map((g) => g.kana).filter(Boolean)).size >= 2;
  const order = new Map<string, number>();
  for (const g of groups) if (g.etym && !order.has(g.etym)) order.set(g.etym, order.size + 1);
  const title = (g: { pos: string | null; kana: string | null }) =>
    `${g.pos ?? ''}|${showKana && g.kana ? g.kana : ''}`;
  const need = groups.map(() => false);
  for (let i = 1; i < groups.length; i += 1) {
    if (title(groups[i]) === title(groups[i - 1])
        && (groups[i].pos || (showKana && groups[i].kana))) {
      if (groups[i].etym) need[i] = true;
      if (groups[i - 1].etym) need[i - 1] = true;
    }
  }
  const out: string[] = [];
  groups.forEach((g, i) => { if (need[i] && g.etym) out.push(`E${order.get(g.etym)}`); });
  return out;
}

/** 不透明键 `<版>:<词源号>` 里的「版」。**从右边切** —— 版名本身可能含冒号。 */
function editionOf(key: string): string {
  return key.slice(0, key.lastIndexOf(':'));
}

const CHECKS: Array<{
  name: string;
  // 🔴 2026-09-14 加上 `entry`：H 组要比「页面印的正文」与「库里那一支的正文」——
  //    只有义项和 HTML 是比不出**配对对不对**的。
  // 🔴 2026-09-20 加上 `shape`：ja 的词源在页面上是另一个长相（见 `SHAPE` 的注释）。
  //    判据分支在**形状**上，不在语种码上 —— 哪天别的门改成 ja 那样，改一行声明即可。
  hit: (senses: Sense[], h: string, entry: Entry, shape: Shape) => string | null;
}> = [
  {
    // G1 一条判据同时守住四种缺陷：少印、多印、顺序错、跨词源合组。
    // 🔴 只比**词源标题**的序号与位置；词性标题只数"有没有"，不比中文名 ——
    //    那是各门 pos 断言该管的事（判据要窄，`[[criteria-narrower-than-you-think]]`）。
    // ⚠️ it 的分组还多一个 `entryId` 细分 ⇒ 它印的 `P` 可能比这里算的多。
    //    所以比较时**只对齐词源标记**，`P` 的条数不参与 —— 否则 it 会恒红。
    name: '🔴 G1 词源标题的序号或位置与义项数据不符',
    hit: (senses, h, e, shape) => {
      const want = (shape.etymHeadings === 'fallback'
        ? fallbackHeads(senses) : headsExpected(senses, shape, textsOf(e))).filter((x) => x !== 'P');
      const got = headsInHtml(h).filter((x) => x !== 'P');
      return want.join(' ') !== got.join(' ')
        ? `应为「${want.join(' ') || '（无）'}」，实为「${got.join(' ') || '（无）'}」` : null;
    },
  },
  {
    // G2 **负控**：只有一个词源（或压根没有词源号）的词，不许出现词源标题。
    //    六门里 98%+ 的词是这一支 —— 没有这条，"到处都印词源①"能让 G1 照样绿。
    name: '🔴 G2 单词源的词印出了词源标题',
    // ⭐ 这条**七门同一个判据**：ja 的回退式标题也不可能出现在单词源的词上
    //    （只有一支词源时，相邻两组的 `key` 不可能相同 —— 相同就已经合并了）。
    //    ⇒ 不给 ja 开分支。少一条分支就少一处会漂移的地方。
    hit: (senses, h, e, shape) => {
      const keys = new Set(senses.map((s) => s.etymKey ?? null).filter((x) => x !== null));
      // 2026-12-08（fr 试做）：无义词的词源正文也占一个「词源 N」块，
      //   所以「有没有两个以上词源」要把这些键算进来（`manger`：en 有义项 + fr 无义项）。
      if (shape.orphanAsEtym) {
        const texts = textsOf(e) ?? {};
        const known = new Set(senses.map((s) => s.etymKey).filter((x): x is string => !!x));
        for (const k of Object.keys(texts)) {
          if (!known.has(k) && etymologyDisplay(texts[k])) keys.add(k);
        }
      }
      // 2026-12-07：有「未标注词源」支时，单词源也印「词源 ①」—— 否则页面上
      // 只有「词源 #」、没有 ①，数字对不上（`forceHead`，用户 2026-12-04 定）。
      const unlabeled = senses.some((s) => !s.etymKey);
      const forced = keys.size === 1 && unlabeled;
      return keys.size <= 1 && /class="etym-label"/.test(h) && !forced
        ? `只有 ${keys.size} 个词源，却印了词源标题` : null;
    },
  },
  {
    // G3 同一个词性组里不许混两个词源 —— 这是用户那一问的**根因**。
    // ⚠️ 用渲染后的 HTML 查：一个 `.pos-group` 块里若出现属于两个词源的义项，
    //    在数据上就表现为"应有的分组数 > 实际 pos-group 数"。
    //    这里用更直接的口径：**应有的组数**必须等于 HTML 里的 `pos-group` 数
    //    （it 的 entryId 细分只会让实际更多，所以判据写成"不许更少"）。
    name: '🔴 G3 实际分块比应有的少（两个词源被并进同一组）',
    hit: (senses, h) => {
      if (senses.length === 0) return null;
      // ⚠️ **es 会折叠义项**（超过 8 条只渲染前 8 条，底下一个「展开其余 N 条义项」按钮）。
      //    这条判据拿**全量**义项算"应有块数"，而组件渲染的是切片 ⇒ 必然报少。
      //    实测 `es de` 23 条义项折成 8 条：应有 3 块、实际 2 块 —— **不是缺陷**。
      //    ⇒ 页面上有折叠按钮就跳过这一条。**不是放宽判据，是这一支本来就不在它的射程里**
      //      （G1 仍然守着这些页：词源标题的序号与位置照查）。
      //    🔴 判据写成"有没有折叠按钮"而不是"是不是 es" —— 将来别的语种加折叠也自动适用。
      if (/展开其余 \d+ 条义项/.test(h)) return null;
      let want = 0;
      let prev: { pos: string | null; etym: string | null } | null = null;
      for (const s of senses) {
        const etym = s.etymKey ?? null;
        if (prev && prev.pos === s.pos && sameEtymGroup(prev.etym, etym)) {
          if (prev.etym === null) prev.etym = etym;
          continue;
        }
        want += 1;
        prev = { pos: s.pos, etym };
      }
      const got = (h.match(/<div class="pos-group"/g) ?? []).length;
      return got < want ? `应有 ${want} 块，实际 ${got} 块` : null;
    },
  },
  {
    // G4 **相邻两组的词性标题相同时，中间必须有词源标题。**
    // 🔴 用户 2026-09-12 看 es 的 `pasar`：「有两套动词，有什么含义吗？
    //    如果都是动词为什么不能合在一起，如果不能合在一起，为什么不换一个名字」
    //    —— **没有含义，是我当天造的**：断组判据写成「词性相同且词源相同」，
    //    而 `etym` 为 `null` 表示**我们不知道这条义项的词源**（es 的 `entry_id`
    //    只填了 54.7%），`null` 与任何已知词源不等 ⇒ 断组，
    //    两组都印「动词」、中间什么都不说。实测 es 17,477 个词（9.82%）中招。
    //    `[[dont-gate-facts-on-my-uncertainty]]`：**不知道就别在页面上画线。**
    // ⭐ 这条判据**直接描述用户看到的现象**，不描述实现：
    //    "两个一模一样的标题挨着出现而不解释为什么"。
    //    它与 G1/G3 互补 —— 那两条比的是词源标题的序列与块数，
    //    **对"多断了一组但两边都没有词源标题"这种情况结构性失明**。
    name: '🔴 G4 相邻两组词性标题相同，中间却没有词源标题（读者看不出为什么分成两块）',
    // ⭐ **七门共用一条，不按语种分支** —— 读者口径本来就与语种无关：
    //    "两个一模一样的标题挨着出现，而中间什么都没解释"。
    //    解释物是词源标题（六门）还是读音标签（ja），这条判据都不需要知道。
    // 🔴 2026-09-20 改：标题取 div 的**全部内容再剥标签**，不再是 `([^<]*)<`。
    //    日语的读音标签是标题 div **里面**的一个 `<span>`（`名词<span…>ねこ</span>`），
    //    截到第一个 `<` 就把它整个丢了 ⇒ `猫` 的 ねこ／ねこま 两组会报假红。
    //    六门的标题里没有嵌套元素，两种取法结果完全相同 —— **是补全，不是放宽**。
    hit: (_senses, h) => {
      const heads = [...h.matchAll(
        /<div class="(etym-label[^"]*|pos-group-label(?: pos-group-unset)?)"[^>]*>([\s\S]*?)<\/div>/g)]
        .map((m) => ({
          // 2026-12-07：`etym-label etym-unlabeled`（「词源 #」）也是解释物 ——
          // 不认它，两个同名词性标题会被看成“中间什么都没说”。
          kind: m[1].startsWith('etym-label') ? 'E' : 'P',
          text: m[2].replace(/<[^>]*>/g, '').trim(),
        }));
      const bad: string[] = [];
      for (let i = 1; i < heads.length; i += 1) {
        if (heads[i].kind !== 'P' || heads[i - 1].kind !== 'P') continue;
        if (heads[i].text && heads[i].text === heads[i - 1].text) bad.push(heads[i].text);
      }
      return bad.length ? `连着两个「${bad[0]}」，中间没有词源标题` : null;
    },
  },
  {
    // 2026-12-07：新增「未标注词源」支之后，G1/G2/H1/H2 都把它当噪声排除了 ——
    //   但这一支本身也得有人守（es/en/it 2026-12-04 起有）。判据两向：该有时必须有，
    //   不该有时不许有。没有这一支的门（fr/pt/de/ja/ko）追不到。
    name: '🔴 G5 有未标注义项时必须有「词源 #」支（反之不许有）',
    hit: (senses, h, _e, shape) => {
      if (!shape.unlabeledBranch) return null;
      const unlabeled = senses.filter((s) => !s.etymKey).length;
      const withKey = senses.length - unlabeled;
      const want = unlabeled > 0 && withKey > 0;
      const shown = /class="etym-label etym-unlabeled"/.test(h)
        && /class="etym-text etym-text-none etym-unlabeled"/.test(h);
      return want !== shown
        ? `${withKey} 条有词源、${unlabeled} 条未标注，页面${shown ? '有' : '没有'}「词源 #」支` : null;
    },
  },
  {
    // ══ H 组：词源**正文**（2026-09-14）═══════════════════════════════════
    // G 组守的是「分块对不对」，H 组守的是「那一块底下说了什么」。
    // 用户看 `serene` 问「这里的词源是什么意思？」—— 序号说了「它们不一样」，
    // 说不出不一样在哪。`en/pipeline/ingest_etymology.py` 把正文抽进库之后补这一组。
    //
    // ⚠️ **判据按「这门接没接正文」走，不按语种码硬编码**：
    //    `etymologyTexts` 不存在 ⇒ 这门还没接，跳过；哪天 es/it/fr/pt/de 接上了，
    //    这三条自动开始守它们，一个字都不用改（`[[criteria-from-meaning-not-form]]`）。
    name: '🔴 H1 该说话的词源标题底下一句话都没有',
    hit: (senses, h, e, shape) => {
      const ed = (e as { etymologyEditions?: string[] }).etymologyEditions;
      if (!ed) return null;                       // 这门还没接词源正文层
      // 🔴 **不是每个标题都该有话说。** it/fr/pt 的义项来自 2–4 个维基版，
      //    我们目前只抽了英文版那一支 —— **没抽过的版组件必须闭嘴**，
      //    说「源头未给出」就是把"我们没做"说成"源头没有"。
      //    ⇒ 期望条数 ＝ 词源支里**所属版已抽过**的那些，不是全部标题。
      //    （fr 实测 40 个词里就有 7 个这样的块，判据不区分就会恒红。）
      // 2026-12-17：无词源占位（`└ 词源 / 该词条暂无词源`）不是词源分支的「正文/说明」，
      //   单支且库中无正文的新占位在这里放行（它的守门在 contract-check-layout 第五组）。
      if (/class="etym-text etym-text-none"[^>]*>该词条暂无词源</.test(h)) return null;
      const want = etymBlocksOf(senses, shape, textsOf(e), ed).filter((k) => ed.includes(editionOf(k))).length;
      const notes = (stripOrphan(h).match(/class="etym-text(?: etym-text-none)?"/g) || []).length;
      return want !== notes ? `该有 ${want} 条正文/说明，页面上 ${notes} 条` : null;
    },
  },
  {
    // 🔴🔴 **这一条守的是「配对对不对」，不是「有没有」。**
    //    词源号是**位置型**键，正文贴错一支 ⇒ 数量对得上、配对全错，且看着完全合理
    //    （`[[primary-key-is-not-enough]]`：计数型闸对错配结构性失明）。
    //    ⇒ 逐块比：页面上第 k 个词源块印的那句，必须等于**第 k 个词源键**在
    //      `etymologyTexts` 里那份切出来的第一句。
    name: '🔴 H2 词源正文贴到了别的词源支上',
    hit: (senses, h, e, shape) => {
      const texts = (e as { etymologyTexts?: Record<string, string> }).etymologyTexts;
      if (!texts) return null;
      // 2026-12-17：无词源占位没有可配对的词源正文（layout 闸守它）
      if (/class="etym-text etym-text-none"[^>]*>该词条暂无词源</.test(h)) return null;
      const ed = (e as { etymologyEditions?: string[] }).etymologyEditions ?? [];
      const all = etymBlocksOf(senses, shape, textsOf(e), ed);
      // 🔴 ja 单词源的词也印正文 ⇒ **单块也要比**。这正是 ja 上最值钱的一条：
      //    `etymology.edition` 写 `en-edition` 而服务层的 etymKey 一度取裸词源号（`1`），
      //    两边各自自洽、拼起来对不上 ⇒ 页面静默空白，入库闸/回核/tsc 全绿。
      if (all.length < (shape.noteMode === 'multi-only' ? 2 : 1)) return null;
      // 只比**印得出来的那些**：没抽过的版不渲染任何块，把它算进去会整体错位。
      const keys = all.filter((k) => ed.includes(editionOf(k)));
      // ⚠️ **先把语种徽标整个元素剥掉，再剥标签。** 第一版直接 `replace(/<[^>]*>/g,'')`，
      //    于是徽标里的文字 `EN` 粘在正文前面（`ENA representation of…`），
      //    22 条真词条当场报红 —— **闸自己的 bug 长得和"贴错支"一模一样**。
      //    （同一个文件里 `headsInHtml` 的圈号那次也是这样，注释就在上面。）
      const shown = [...stripOrphan(h).matchAll(
        /class="etym-text(?: etym-text-none)?"[^>]*>([\s\S]*?)<\/div>/g)]
        .map((m) => m[1]
          .replace(/<span class="sense-src-lang">[^<]*<\/span>/g, '')
          .replace(/<[^>]*>/g, ''));
      if (shown.length !== keys.length) {
        return `${keys.length} 支词源，页面上 ${shown.length} 条正文`;
      }
      const norm = (x: string) => x.replace(/&amp;/g, '&').replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').trim();
      for (let k = 0; k < keys.length; k += 1) {
        const want = etymologyDisplay(texts[keys[k]]);
        const got = norm(shown[k]);
        if (!want) {
          if (!got.includes('暂无该支词源说明')) {
            return `第 ${k + 1} 支源头没正文，页面却印了「${got.slice(0, 30)}」`;
          }
          continue;
        }
        if (!got.startsWith(norm(want).slice(0, 40))) {
          return `第 ${k + 1} 支（${keys[k]}）印的不是它自己的：页面「${got.slice(0, 36)}」`
            + ` ≠ 库里「${norm(want).slice(0, 36)}」`;
        }
      }
      return null;
    },
  },
  {
    // 2026-12-10（用户报 `vimos`）：整页 0 义项时，0 条词源块也必须挂在「释义」标题下。
    name: '🔴 无义项页的 0 条词源块必须有「释义」标题',
    hit: (senses, h, _e, shape) => {
      if (!shape.orphanAsEtym) return null;
      if (senses.length > 0) return null;             // 有义项的页面本来就有释义标题
      if (!/etym-orphan-note/.test(h)) return null;   // 没渲染 0 条块就不用标题
      return /<h3>释义(?:<|\s)/.test(h) ? null
        : `${senses.length} 条义项，0 条词源块没有「释义」标题`;
    },
  },
  {
    // 负控：库里明明有正文，页面却说「源头未给出」—— 把「有」说成「没有」，
    // 与 H1「留白」是一对：一个是不说话，一个是说错话。
    name: '🔴 H3 库里有词源正文，页面却说源头没给',
    hit: (senses, h, e, shape) => {
      const texts = (e as { etymologyTexts?: Record<string, string> }).etymologyTexts;
      if (!texts) return null;
      const ed = (e as { etymologyEditions?: string[] }).etymologyEditions ?? [];
      const all = etymBlocksOf(senses, shape, textsOf(e), ed);
      if (all.length < (shape.noteMode === 'multi-only' ? 2 : 1)) return null;
      const keys = [...new Set(all.filter((k) => ed.includes(editionOf(k))))];
      const have = keys.filter((k) => etymologyDisplay(texts[k])).length;
      // 🔴 2026-12-07：不能数所有 `etym-text-none` —— es 的「未标注词源」支
      //    （`无词源` 的义项）用的是同一个类名，它不是「源头未给出」的声明。
      //    判据收窄到**那句话本身**。
      const none = (stripOrphan(h).match(
        /etym-text-none[^>]*>[^<]*暂无该支词源说明/g) || []).length;
      return none > keys.length - have
        ? `${keys.length} 支里库中 ${have} 支有正文，页面却有 ${none} 条「源头未给出」` : null;
    },
  },
  {
    // 🔴 B18（2026-10-27）：正文**必须有主**。只把 `<EtymologyNote>` 移出 `etymHeadOf(…) &&`
    //    而不给标题，单词源的正文就成了夹在「释义」和词性之间的无主段落 ——
    //    ko 改之前正是那样，用户看 `아름답다` 问「这是什么啊」。
    //    ⚠️ ja 不在射程内：它的组标题印的是读音、正文跟在每个词性组下（`group`），本来就有主。
    name: '🔴 H4 词源正文前面没有标题（无主段落）',
    hit: (_senses, h, _e, shape) => {
      if (shape.noteMode === 'group') return null;
      const hs = stripOrphan(h);
      const notes = (hs.match(/class="etym-text(?: etym-text-none)?"/g) || []).length;
      // 🔴 2026-12-07：标题里多了 `<span class="etym-count"> · N 条</span>`
      //    （en/es 2026-11-30/12-04），旧正则要求标题内 `[^<]*` 无标签 ⇒
      //    en 114 条「无主段落」全是假红。允许标题内有 span。
      const owned = (hs.match(
        /<div class="etym-(?:label|title)"[^>]*>[\s\S]*?<\/div><div class="etym-text/g) || []).length;
      return notes !== owned ? `${notes} 段正文里 ${notes - owned} 段前面没有「词源」标题` : null;
    },
  },
  {
    // ══ I 组：读者口径（B4，2026-11-01）═══════════════════════════════════
    // 🔴🔴 **库里这个词的每段有内容的词源正文，页面上都必须找得到 —— 不管印在哪。**
    //    B4 之前：页面只在义项分组下印词源，源头有正文、词条没义项的那批（ja 825 页整页没义项）
    //    **数据在库里、一个字都到不了读者**，而 G/H 组全绿 —— 它们只比「分组下该有几段」。
    name: '🔴 I1 库里有的词源正文，页面上找不到（读者口径）',
    hit: (senses, h, e, shape) => {
      const allTexts = (e as { etymologyTexts?: Record<string, string> }).etymologyTexts;
      if (!allTexts) return null;
      const texts = shape.hideOrphan
        ? Object.fromEntries(Object.entries(allTexts).filter(([k]) => senses.some((s) => s.etymKey === k)))
        : allTexts;
      const page = [...shownTexts(h), ...koOrphanTexts(h)].join('\n');
      // 🔴 2026-11-26：页面默认印的是 `etymologyDisplay`（第一句压到 ≤220 字）——
      //    这里必须用同一个函数算期望值，而不是 `etymologyBrief`。两者前 60 字相同
      //    （截断点至少 60 字），所以原来比前 40 字也能过，但那是**碰巧**；
      //    同用一处才是契约（`[[fix-regression-and-gate]]`）。
      // 2026-12-09（用户定 1+2）：异版本的 orphan 正文是**有意隐藏**的，
      //   I1 的「读者口径」只要求页面该显示的那批出现。
      const eds = shape.orphanAsEtym && senses.length > 0
        ? new Set(senses.map((s) => s.etymKey)
          .filter((x): x is string => !!x).map(etymEditionOf))
        : null;
      const lost = Object.entries(texts)
        .filter(([k]) => !eds || eds.has(etymEditionOf(k)))
        .map(([k, v]) => [k, etymologyDisplay(v)] as const)
        .filter(([, b]) => b && !page.includes(unescape(b).trim().slice(0, 40)));
      return lost.length ? `${lost.length} 段没印出来（如 ${lost[0][0]}「${lost[0][1]!.slice(0, 30)}」）` : null;
    },
  },
  {
    // 2026-12-16（用户报 fr `pond` 没有 └）：任何「暂无对应义项」的孤儿词源块都必须有 └/├ 分支符；
    //   零义项页 + 只有一支孤儿词源时最容易漏（fr/pt/de 的 connectorStarts 曾只在 >1 支时加）。
    name: '🔴 J1 有孤儿词源块却没画 └ 分支符',
    hit: (_senses, h) => (h.includes('etym-orphan-note') && !/etym-group-end/.test(h))
      ? '页面有「暂无对应义项」孤儿词源块，却没有 └ 分支符（etym-group-end）' : null,
  },
  {
    // 单独那一块印的**恰好是**没被分组用掉、且有正文的键，每段是它自己的正文（配对，同 H2 的理由）。
    name: '🔴 I2 单独印的词源块与「分组没用掉的那些」对不上',
    hit: (senses, h, e, shape) => {
      const texts = (e as { etymologyTexts?: Record<string, string> }).etymologyTexts;
      if (!texts) return null;
      // ko 2026-12-24 起隐去整块其余词源 ⇒ 没有独立块要核（I1 仍守词条级组正文）
      if (shape.hideOrphan) return null;
      // 页面用的是 ko 那种「按正文去重」的汇总块 ⇒ 配对契约不同（同正文只印一次），本条不管；I1 照样守「印没印」
      if (h.includes('ko-etym-orphan')) return null;
      const ed2 = (e as { etymologyEditions?: string[] }).etymologyEditions;
      const used = new Set(etymBlocksOf(senses, shape, textsOf(e), ed2));
      const eds = shape.orphanAsEtym && senses.length > 0
        ? new Set(senses.map((s) => s.etymKey)
          .filter((x): x is string => !!x).map(etymEditionOf))
        : null;
      const want = Object.keys(texts)
        .filter((k) => (!eds || eds.has(etymEditionOf(k)))
          && !used.has(k) && etymologyDisplay(texts[k])).sort();
      const shown = shownTexts(orphanOf(h));
      if (shown.length !== want.length) return `应单独印 ${want.length} 段，页面上 ${shown.length} 段`;
      for (let k = 0; k < want.length; k += 1) {
        const b = unescape(etymologyDisplay(texts[want[k]])!).trim();
        if (!shown[k].startsWith(b.slice(0, 40))) return `第 ${k + 1} 段（${want[k]}）印的不是它自己的`;
      }
      return null;
    },
  },
];

const MUTS: Array<[string, (h: string) => string]> = [
  ['M-I1 单独印的词源块整块不见（B4 之前的样子）', (h) => h.replace(ORPHAN_RX, '')],
  ['M-I1b ko 的词条级词源正文整块被抹掉（hideOrphan 后由 I1 逮）',
    (h) => h.replace(/<div class="etym-text"[^>]*>[\s\S]*?<\/div>/g, '')],
  ['M-I2 单独块里的正文换成别的', (h) => h.replace(ORPHAN_RX, (s) => s.replace(
    /(class="etym-text"[^>]*>(?:<span class="sense-src-lang">[^<]*<\/span>)?)([^<]{3})/, '$1ZZZ'))],
  ['M1 抹掉所有词源标题（改前那个样子）',
    (h) => h.replace(/<div class="etym-label">[^<]*<\/div>/g, '')],
  ['M2 少印一个词源标题', (h) => h.replace(/<div class="etym-label">[^<]*<\/div>/, '')],
  ['M3 词源号印错（②印成①）', (h) => h.replace(/(<div class="etym-label">词源 )②/, '$1①')],
  // 🔴 G2 是负控型断言（"不该出现 X"），变异必须是**注入 X**：单词源的页面上
  //    一个 `etym-label` 都没有，替换型变异一个字符都改不动、会被静默跳过。
  // 🔴 G4 的变异：把一个词源标题抹掉，让两个同名的词性标题贴在一起
  //    —— 正是 `pasar` 当时在页面上的样子。
  ['M5 抹掉词源标题，制造"两个一模一样的词性标题挨着"',
    (h) => h.replace(/<div class="etym-label">[^<]*<\/div>/g, '')],
  ['M4 给单词源的词硬加上词源标题',
    (h) => h.replace('<div class="pos-group">',
      '<div class="pos-group"><div class="etym-label">词源 ①</div>')],
  ['M6 把两块并成一块（跨词源合组的样子）',
    (h) => h.replace(/<\/div><div class="pos-group">(<div class="etym-label">[^<]*<\/div>)?/, '')],
  // ── H 组的变异（2026-09-14）──
  ['M7 词源正文整块没渲染', (h) => h.replace(/class="etym-text/g, 'class="x"')],
  ['M8 正文贴错支（把第一块的正文复制到第二块）',
    (h) => {
      const m = [...h.matchAll(
        /(<div class="etym-text(?: etym-text-none)?"[^>]*>)([\s\S]*?)(<\/div>)/g)];
      return m.length > 1 ? h.replace(m[1][0], m[1][1] + m[0][2] + m[1][3]) : h;
    }],
  ['M10 单词源的「词源」标题被抹掉（B18 只移不加标题的样子）',
    (h) => h.replace(/<div class="etym-title">[^<]*<\/div>/g, '')],
  // 2026-12-11：无义项页的 0 条词源块必须挂在「释义」标题下（用户 pt `vimos`）。
  // 之前这条断言没有变异守着（台账当场报「没有变异能打红」）。
  ['M11 无义项页的「释义」标题被抹掉',
    (h) => (/etym-orphan-note/.test(h) ? h.replace(/<h3>释义[\s\S]*?<\/h3>/, '') : h)],
  ['M9 有正文却印成「源头未给出」',
    (h) => h.replace(/<div class="etym-text" [^>]*>[\s\S]*?<\/div>/,
      '<div class="etym-text etym-text-none">暂无该支词源说明</div>')],
];

// ── 取样：**两支都要**，否则断言是恒真的 ──
// [词, 义项, html, 多词源?, entry, 这门的形状]
const pages: Array<[string, Sense[], string, boolean, Entry, Shape]> = [];
const bucket = new Map<string, number>();
for (const lang of LANGS) {
  const svc = getService(lang) as unknown as {
    getEntry: (w: string) => Entry | null; db?: unknown };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (svc as any).db as { prepare: (s: string) => { all: () => unknown[] } };
  const q = (sql: string) => (db.prepare(sql).all() as Array<{ word: string }>).map((r) => r.word);
  /**
   * 🔴🔴 **`LIMIT` 必须写在 `GROUP BY` 那一层里，不能只写在外层。**
   *
   * 2026-09-20：原来写的是 `WHERE d.id IN (SELECT … GROUP BY … HAVING …) LIMIT 24`。
   * 外层那个 `LIMIT` 对子查询**一点约束都没有** —— 计划是 `LIST SUBQUERY`：
   * 先把**全库**合格的 `word_id` 整张物化成一个列表，再去外层取 24 行。
   * ja 库 25 万条 entry 上无感，轮到 en（5.2 GB／数百万条）就是 **13.7 GB 常驻内存**，
   * 机器卡死（用户当场中断，以为是死循环 —— 它不是循环，是一次性物化）。
   * ⇒ 挪进子查询之后计划变成 `CO-ROUTINE`（流式，攒够 24 组就停）：
   *   同一台机器 `EXPLAIN` 前后对比过，实跑 **0.116 秒**。
   * ⚠️ 能流式的前提是 `idx_entry_word ON entry(word_id)` —— 七门都建了，回库核过。
   * ⭐ 教训不是"少写一个 LIMIT"，是**取样语句要按最大的那门库来写**：
   *   这道闸的取样量恒定（每门 24×2 个词），而**代价随库的大小走**，
   *   在最小的那门上测不出来（`[[enrich-perf-discipline]]`：小切片先计时）。
   */
  const sample = (op: string) => q(`SELECT d.word FROM dict d JOIN (
       SELECT word_id FROM entry WHERE etym_no IS NOT NULL
        GROUP BY word_id HAVING COUNT(DISTINCT etym_no)${op} LIMIT ${PER}
     ) x ON x.word_id = d.id`);
  const multi = sample('>1');
  const single = sample('=1');
  // B4：词源挂在**无义项词条**上的词（ja 整页没义项的那批）—— 不取这一桶，I1/I2 一页都走不到新代码
  let orphan: string[] = [];
  try {
    orphan = q(`SELECT d.word FROM dict d JOIN (
       SELECT DISTINCT e.word_id FROM etymology e JOIN entry en
         ON en.word_id = e.word_id AND en.src = e.edition AND en.etym_no = e.etym_no
        WHERE NOT EXISTS (SELECT 1 FROM sense s WHERE s.entry_id = en.id) LIMIT ${PER}
     ) x ON x.word_id = d.id`);
  } catch { /* 这门没有 entry/etymology 表 */ }
  for (const [kind, words] of [['多词源', multi], ['单词源', single], ['孤立词源', orphan]] as const) {
    let n = 0;
    for (const w of words) {
      const e = svc.getEntry(w);
      if (!e) continue;
      const rawSenses = (e[SENSE_FIELD[lang]] ?? []) as Sense[];
      // 🔴 与组件同一顺序：en/es/it 先聚拢，再交给这里的独立分组判据。
      //    闸仍然自己算「应该印几块」，只是输入顺序统一（不 import 组件分组函数）。
      const senses = ETYM_FIRST_SEEN.has(lang)
        ? sensesByEtymFirstSeen(rawSenses) : rawSenses;
      if (senses.length === 0 && kind !== '孤立词源') continue;
      pages.push([`${lang} ${w}`, senses, render(lang, e), kind === '多词源', e, SHAPE[lang]]);
      n += 1;
    }
    bucket.set(`${lang} ${kind}`, n);
  }
}

console.log(`═══ 契约闸（词源分块）：跨 ${LANGS.length} 门 ═══\n`);

// 登记表自检先跑 —— 名单漏了一门，下面那些断言对它**结构性失明**（见 `registryGate`）。
const unregistered = registryGate();
if (unregistered.length) {
  console.log('🔴🔴 登记表与磁盘对不上：');
  for (const x of unregistered) console.log(`     ${x}`);
  process.exit(1);
}
console.log(`  取样 ${pages.length} 个词：\n`
  + [...bucket].map(([k, v]) => `    ${k.padEnd(12)} ${v}`).join('\n') + '\n');

const fails = new Map<string, string[]>();
const counts = new Map<string, number>();
for (const [w, senses, html, , entry, shape] of pages) {
  for (const c of CHECKS) {
    const why = c.hit(senses, html, entry, shape);
    if (why) {
      const a = fails.get(c.name) ?? [];
      if (a.length < 4) a.push(`${w}：${why}`);
      fails.set(c.name, a);
      counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    }
  }
}
let red = 0;
for (const c of CHECKS) {
  const arr = fails.get(c.name);
  if (!arr) { console.log(`   ✅ ${c.name.replace('🔴 ', '')}`); continue; }
  red += 1;
  console.log(`   ${c.name}  ${counts.get(c.name)} 条`);
  for (const x of arr) console.log(`        ${x}`);
}
console.log(red ? `\n🔴 ${red} 条红`
  : `\n✅ 全部通过（${CHECKS.length} 条断言，${pages.length} 个词）`);

if (mutate) {
  console.log(`\n═══ 变异：${MUTS.length} 种缺陷各造一次 ═══\n`);
  const covered = new Set<string>();
  let dead = 0;
  for (const [name, f] of MUTS) {
    const got = new Set<string>();
    let hits = 0;
    for (const [, senses, html, , entry, shape] of pages) {
      let bad: string;
      try { bad = f(html); } catch { continue; }
      if (bad === html) continue;          // 这个词身上造不出这种缺陷，跳过
      for (const c of CHECKS) {
        if (c.hit(senses, bad, entry, shape)) { got.add(c.name); hits += 1; }
      }
    }
    if (got.size === 0) { dead += 1; console.log(`   🔴 ${name}  —— 没有任何断言逮到它`); }
    else {
      for (const g of got) covered.add(g);
      console.log(`   ✅ ${name}  → ${[...got].map((x) => x.slice(2, 12)).join('／')}`
        + `（${hits} 次命中）`);
    }
  }
  const naked = CHECKS.map((c) => c.name).filter((x) => !covered.has(x));
  console.log(`\n   变异 ${MUTS.length - dead}/${MUTS.length} 有效`
    + ` ｜ 断言 ${CHECKS.length - naked.length}/${CHECKS.length} 有变异守着`);
  for (const x of naked) console.log(`   🔴 没有变异能打红：${x}`);
  process.exit(dead || naked.length ? 1 : 0);
}
process.exit(red ? 1 : 0);
