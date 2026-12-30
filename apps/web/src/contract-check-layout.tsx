/**
 * 六门展示层**共同契约**闸：块序 ＋ 关系分级。跨 en/es/it/fr/pt/de。2026-09-12。
 *
 * ═══ 起因 ═══
 * 用户：「我看到英语和西语的一个不同，估计其他语言也存在。释义部分，
 *        en/es 什么的和近义/反义的展示顺序好像不一样」。
 * 一量，六个视图**六种顺序**：
 *
 *     en   中文 → 标签 → 原文定义 → 异体 → 关系 → 例句      ← 基准
 *     de   中文 → 原文定义 → 异体 → 关系 → 例句             ← 同上
 *     pt   中文 → 原文定义 → 异体 → 例句 → 关系             🔴 关系跑到例句后
 *     es   中文 → 中文副行 → 关系 → 例句 → 原文定义         🔴 原文定义排到最后
 *     it   中文 → 原文定义 → 例句
 *     fr   中文 → 原文定义 → 例句
 *
 * ═══ 判据：**子序列**，不是相等 ═══
 * 六门的**内容**本来就不一样（it/fr 目前没有义项级关系块，只有 es 有中文副行），
 * 要求"完全相等"会把正当差异判成错。⇒ 判据是
 *     渲染出来的角色序列，必须是规范序列的一个**子序列**。
 * 少一块不算错（内容差异），**换位置就算错**（顺序差异）。
 * 用户 2026-09-11 定的口径正是这个：「内容安排可以不一样，但是字体样式应该要统一」。
 *
 * ═══ 规范序列为什么是这个 ═══
 * 不是"多数服从少数"，是**读的顺序**：
 *   先说是什么（中文）→ 限定（标签/副行）→ 精确定义（原文）→
 *   这是谁的另一种写法（异体）→ 相关的词（关系）→ 怎么用（例句）。
 * 例句最长、放最后；关系是"别的词"，不该插在例句之间。
 *
 * ⚠️ **按角色比，不按类名比** —— 六门的类名本来就不同
 *   （`sense-rels` / `sense-relations` / `rel-row` 都是"关系"）。
 *   拿类名当判据就是把实现细节钉死。
 *
 * ═══ 用法（仓库根目录）═══
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-layout.tsx
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-layout.tsx --mutate
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getService } from '@synapse-dict/dict-core';
import {
  EnglishEntryView, SpanishEntryView, ItalianEntryView,
  FrenchEntryView, PortugueseEntryView, GermanEntryView, JapaneseEntryView,
  KoreanEntryView, VietnameseEntryView, RussianEntryView,
} from './App';

const mutate = process.argv.includes('--mutate');
// 🔴 2026-09-17 加 ja。**这是第三张忘了登记日语的表**（另两张：`render-dump.tsx`
//    的 `View` 分支、`css-audit.ts` 的 `VIEWS`）。三张表都是"加语言时要来加一行"，
//    三张都漏了，而**三道闸全绿** —— 因为它们查的是"登记了的那几门对不对"，
//    没有一条查"是不是所有门都登记了"（`[[lesson-must-become-mechanism]]`）。
//    ⇒ `css-audit.ts` 已经补上了"源码里有几个视图，表里就得有几行"的自检。
// 🔴🔴 2026-09-26 加 ko —— **第四次漏登记，而这次漏的是正在收尾的那门语言。**
//    上面那条注释写着「三张表都漏了 ja，而三道闸全绿」，补救做进了 `css-audit.ts`
//    （一条「源码里有几个视图，表里就得有几行」的自检）——
//    **而那条自检只加在了那一个文件里**，本文件和 `render-dump.tsx` 都没有。
//    ⇒ 于是 ko 又一次漏了整个阶段 9。`[[lesson-must-become-mechanism]]`：
//      教训做进一个文件不等于做进这一类文件。下面补上同一条自检。
// 🔴🔴 2026-10-27 加 vi/ru —— **第五、六次漏登记**。本文件的自检（下面 `unlisted`）是对的、
//    从 vi 上线（10-06）起一直红着，而本闸不在任何一门的 `run_gates` 里 ⇒ 三周没人看见（B14/B15）。
type Lang = 'en' | 'es' | 'it' | 'fr' | 'pt' | 'de' | 'ja' | 'ko' | 'vi' | 'ru';
const LANGS: Lang[] = ['en', 'es', 'it', 'fr', 'pt', 'de', 'ja', 'ko', 'vi', 'ru'];
const VIEW: Record<Lang, unknown> = {
  en: EnglishEntryView, es: SpanishEntryView, it: ItalianEntryView,
  fr: FrenchEntryView, pt: PortugueseEntryView, de: GermanEntryView,
  ja: JapaneseEntryView, ko: KoreanEntryView,
  vi: VietnameseEntryView, ru: RussianEntryView,
};

// 🔴🔴 **登记表与源码对账** —— 与 `css-audit.ts` 里那条同一份判据。
//    没有它，上面那张表漏一门就只是「少查一门」，而输出上与「全查了都通过」
//    长得一模一样（ja 漏九个阶段、ko 漏整个阶段 9，都是这么发生的）。
//    ⚠️ 判据是「源码里有几个视图，表里就得有几行」，**不是「表里这几门对不对」** ——
//      后者对「是不是所有门都登记了」结构性失明。
{
  const app = readFileSync(process.env.LAYOUT_APP_SRC
    || join(dirname(fileURLToPath(import.meta.url)), 'App.tsx'), 'utf8');
  const declared = new Set(Object.values(VIEW).map((f) => (f as { name: string }).name));
  const inSource = [...app.matchAll(/export function (\w+EntryView)\b/g)].map((m) => m[1]);
  // 🔴 B23 那一类（2026-10-30）：正则一个视图都没认出来 ⇒ `unlisted` 恒空 ⇒ 漏登记永远报不出来。
  //    （「登记了却找不到」这一半不用查：VIEW 是直接 import 的函数，改名在编译时就炸。）
  //    变异：`LAYOUT_APP_SRC` 指向把 `export function` 全改成 `export const` 的副本 ⇒ 判红。
  if (inSource.length === 0) {
    console.log('\n🔴 判据坏了：App.tsx 里一个 `export function XxxEntryView` 都没认出来 —— 空结果不是「全登记了」');
    process.exit(1);
  }
  const unlisted = inSource.filter((fn) => !declared.has(fn));
  if (unlisted.length) {
    console.log(`\n🔴 App.tsx 里有没登记进 LANGS/VIEW 的视图：${unlisted.join(', ')}`
      + '\n   —— 本闸对它们结构性失明：少查一门与全查了都通过，输出上一模一样。');
    process.exit(1);
  }
}

/** 规范序列。角色 → 六门各自认得出它的类名（任一命中即可）。 */
// 🔴 2026-10-27：vi/ru 的义项**整套用自己的类名**（`vi-zh`／`ru-gloss-ru`／`ru-rels`…），
//    登记进 LANGS 之后本闸照样全绿 —— **取样 0 条**（`<li class="sense-item">` 一条都切不到）。
//    少查一门与全查了，输出上只差 bucket 那一列的数字 ⇒ 下面补了「每门取样不得为 0」。
const CANON: Array<[string, RegExp]> = [
  ['中文', /class="(sense-zh|vi-zh|ru-zh)[ "]/],
  ['中文副行', /class="(sense-detail|sense-alt-zh)"/],
  // 🔴 2026-12-04：`ClampText` 给原文定义加了 `is-clamped` 类
  //    （`class="sense-src is-clamped"`）⇒ 旧正则要求类名后紧跟引号，es/it 取样
  //    直接从 20+ 条掉到 **0 条**（本闸对两门结构性失明）。允许额外类名。
  ['原文定义', /class="(sense-src|vi-vi|vi-en|ru-gloss-ru|ru-gloss-en)[ "]/],
  ['异体', /class="sense-altof"/],
  ['关系', /class="(rel-row|sense-relations|sense-rels|rel-group|vi-rel|ru-rels)[ "]/],
  // ⚠️ ja 的义项内例句用的是共用的 `.example-list`（`<ul>` 容器），
  //    正文那一层是 `.example-text` —— 两个名字都要认，否则日语的例句块
  //    在本闸眼里根本不存在，序列永远"合规"。
  ['例句', /class="(sense-example|example-item|example-text|ex-ko|vi-example|ru-example)"/],
];
const ROLES = CANON.map(([n]) => n);
/** 一条义项的 `<li>`。vi/ru 是 `vi-sense`／`ru-sense`（义项内没有嵌套 `<li>`，非贪婪匹配不会截断）。 */
const SENSE_LI = /<li class="(?:sense-item|vi-sense|ru-sense)"[^>]*>([\s\S]*?)<\/li>/g;

/** 一条义项里各角色**首次出现**的先后。 */
function rolesOf(seg: string): string[] {
  const hits: Array<[number, string]> = [];
  for (const [name, re] of CANON) {
    for (const m of seg.matchAll(new RegExp(re.source, 'g'))) hits.push([m.index!, name]);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const [, n] of hits.sort((a, b) => a[0] - b[0])) {
    if (!seen.has(n)) { seen.add(n); out.push(n); }
  }
  return out;
}

/** `got` 是不是 `ROLES` 的子序列。 */
function isSubsequence(got: string[]): boolean {
  let i = 0;
  for (const g of got) {
    const j = ROLES.indexOf(g, i);
    if (j < 0) return false;
    i = j + 1;
  }
  return true;
}

function render(lang: Lang, entry: unknown): string {
  return renderToStaticMarkup(createElement(VIEW[lang] as never, {
    entry: entry as never, speakLocale: 'x', onWord: () => {}, speak: () => {},
  } as never));
}

// ── 取样：**按"块数最多"取**，不是随机 ──
// 🔴 随机取到的多半是只有中文一块的义项 —— 那种义项的序列是任何序列的子序列，
//    闸就永远绿。⇒ 每门取一批常见词，只把**至少 3 个角色**的义项算进来。
const SEEDS: Record<Lang, string[]> = {
  // 2026-12-07：加 `take` —— 入口级顺序断言要有「词形/搭配/词汇关系」都在的页，
  // 原八个种子只有 `run` 有词形、义项级关系又全挂在义项上 ⇒ en 取样 0。
  en: ['dog', 'run', 'house', 'gore', 'curious', 'bank', 'light', 'set', 'take'],
  es: ['perro', 'casa', 'correr', 'mano', 'banco', 'luz', 'tiempo', 'pie'],
  it: ['cane', 'casa', 'correre', 'mano', 'banco', 'luce', 'tempo', 'piede'],
  fr: ['chien', 'maison', 'courir', 'main', 'banque', 'temps', 'pied', 'jour'],
  pt: ['cão', 'casa', 'correr', 'mão', 'banco', 'luz', 'tempo', 'pé'],
  de: ['Hund', 'Haus', 'laufen', 'Hand', 'Bank', 'Licht', 'Zeit', 'Fuß'],
  // 日语挑的是**块数多**的：`猫`/`桜` 关系怪物、`食べる`/`行く` 活用怪物、
  // `時間` 例句最多、`心`/`水`/`山` 义项多。
  ja: ['猫', '桜', '食べる', '行く', '時間', '心', '水', '山'],
  // 韩语挑的是**块数多**的：`사람`/`물` 义项多、`하다`/`가다` 活用怪物、
  //   `기적` 多词源（同形异义两支）、`犬` 汉字条目（走汉字音那一路）、
  //   `가을` 关系多（中文版把关系塞进 examples 的那个词）、`읽다` 有发音形。
  ko: ['사람', '물', '하다', '가다', '기적', '犬', '가을', '읽다'],
  vi: ['ăn', 'nhà', 'con', 'hóa', 'mai', 'thối', 'nước', 'người'],
  ru: ['вода', 'замок', 'идти', 'читать', 'дом', 'быть', 'хороший', 'всё'],
};

const pages: Array<[string, string[]]> = [];     // [词, 角色序列]
const fullPages: Array<[string, string]> = [];   // [词, 整页 HTML]
const bucket = new Map<string, number>();
const seenOrder = new Map<Lang, Set<string>>();
for (const lang of LANGS) {
  const svc = getService(lang) as unknown as { getEntry: (w: string) => unknown };
  let n = 0;
  seenOrder.set(lang, new Set());
  for (const w of SEEDS[lang]) {
    const e = svc.getEntry(w);
    if (!e) continue;
    const html = render(lang, e);
    fullPages.push([`${lang} ${w}`, html]);
    for (const m of html.matchAll(SENSE_LI)) {
      const roles = rolesOf(m[1]);
      if (roles.length < 3) continue;            // 块太少，测不出顺序
      pages.push([`${lang} ${w}`, roles]);
      seenOrder.get(lang)!.add(roles.join(' → '));
      n += 1;
    }
  }
  bucket.set(lang, n);
}

console.log('═══ 契约闸（义项内块序）：六门必须是同一个规范序列的子序列 ═══\n');
console.log(`  规范：${ROLES.join(' → ')}\n`);
console.log(`  取样 ${pages.length} 条义项（只算块数 ≥3 的）：`);
for (const lang of LANGS) {
  console.log(`    ${lang}  ${String(bucket.get(lang) ?? 0).padStart(3)} 条 ｜ `
    + [...(seenOrder.get(lang) ?? [])].slice(0, 2).join('  ／  '));
}

// 🔴 每门取样不得为 0 —— 0 条就是本闸对这门结构性失明（vi/ru 登记后照样全绿那一跤）。
const blindOf = (b: Map<string, number>) => LANGS.filter((l) => !b.get(l));
const blind = blindOf(bucket);
if (blind.length) console.log(`\n🔴 ${blind.join('/')} 取样 0 条：本闸认不出这几门义项里的块，等于没查`);

const bad: string[] = [];
for (const [w, roles] of pages) {
  if (!isSubsequence(roles)) bad.push(`${w}：${roles.join(' → ')}`);
}
console.log(bad.length
  ? `\n🔴 ${bad.length} 条义项的块序不合规范\n` + bad.slice(0, 8).map((x) => `     ${x}`).join('\n')
  : `\n✅ 块序：${pages.length} 条义项全部合规`);

// ══ 第二组：关系分级 ══════════════════════════════════════════════════════
//
// 🔴🔴 起因：给 it/fr 补义项级关系时发现，**de 和 en 早就在印两遍了**。
//    六门都写着「词条级只取 `sense_id IS NULL`」，而那个过滤**不够** ——
//    库里同一条 (词, 类型, 目标) 可以有两行（一行带归属、一行不带），
//    两级各取一行就印两遍。实测：de 24,149 组 ／ it 9,173 ／ fr 7,153 ／
//    en 4,050 ／ es 44 ／ **pt 0**。
//    ⚠️ **pt 恰好是 0，而"同一条关系两级各印一遍"这条断言只有 pt 的闸有** ——
//      一条守着零缺陷的断言，和没有断言是一样的。这正是
//      `FRAMEWORK` 那一节说的：判据写在一门之内，缺陷长在门与门之间。
// 🔴🔴 **判据第一版太宽，当场报 23 个词条页假红。** 它数的是"同一个字面在整页
//    出现几次"，于是把两类**正当**的重复也算了进去：
//      ① 词形变化区／异体区也用 `.rel-link`（`en run` 的 `ran`、`runs`）；
//      ② **同一个近义词出现在两条不同义项下**（`en dog` 的 `canid` 在 3 条义项里）——
//         那是逐义项信息，不是重复。
//    ⇒ 收窄到我真正修的那个缺陷：**同一条 (类型, 目标) 同时出现在义项内与词条级**。
//      那一条是**不含糊的错**：词条级那句话在说"这适用于整个词"，
//      而它已经被归到某条义项上了。
//    `[[criteria-narrower-than-you-think]]`：判据比它要描述的东西宽 —— 今天第二次。

/** 把整页切成「义项内」与「义项外」两段。 */
function splitBySense(html: string): { inSense: string; outSense: string } {
  let inSense = '';
  const outSense = html.replace(SENSE_LI, (m) => {
    inSense += m;
    return '';
  });
  return { inSense, outSense };
}

/**
 * 一段 HTML 里的「关系」项，形如 `派生｜Häusle`。
 *
 * 🔴 **逐个 `class=` 扫，不按容器切、也不按 `.rel-item` 切。**
 *    按 `.rel-item` 切的那一版有个静默 bug：`rel-item` 里**嵌着** `rel-plain`，
 *    非贪婪的 `[\s\S]*?</span>` 停在内层 `</span>` ⇒ **所有不可点的目标被漏掉**，
 *    而页面上它们是实打实印着的。变异注入一条 `rel-plain` 时当场露馅（打红 0/26）。
 *    ⇒ 改成逐个类名扫描 + `kind` 在离开关系块时清空。
 * 🔴 **原来按容器类名切也不行**： 第二版拿
 *    `<div class="rel-row|rel-group|…">` 起头、非贪婪匹配到下一个块 —— 而在
 *    词条级那一段后面**没有可匹配的收尾**，正则一路贪到页尾，把 de 的**构词区**
 *    （`.de-form-cell` 里也用 `.rel-link`）整个吃了进来 ⇒ `de Haus：派生 Häusle` 假红。
 *    `.rel-item` 只出现在关系项上（六门共用的 `RelationGroups` 就是这么渲染的），
 *    构词区、词形变化区、异体区都不用它 —— **它才是这件事的判别特征**。
 * ⚠️ `kind` 取**同一个关系组内**最近的一个 `.rel-kind`：`run → antonym: rise` 与
 *    `run → hypernym: rise` 是两句不同的话，去重不能把它们并掉。
 */
function relPairs(seg: string): Set<string> {
  const out = new Set<string>();
  let kind = '';
  // 关系块**内部**允许出现的类名 —— 见到它们 `kind` 保持不变；
  // 见到别的类名（`de-form-cell`/`sense-altof`/`sense-example`/`exchange-item`…）
  // 一律把 `kind` 清空，`kind` 为空的目标**一概不算关系**。
  const INSIDE = new Set(['rel-groups', 'rel-group', 'rel-row', 'rel-targets',
    'ja-rel-row', 'ja-rel-targets',
    'rel-item', 'rel-more', 'sense-relations', 'sense-rels',
    'vi-rel', 'vi-rel-row', 'vi-rel-targets', 'vi-rel-sep',
    'ru-rels', 'ru-rel', 'ru-sep', 'ru-more']);
  for (const m of seg.matchAll(/class="([^"]+)"[^>]*>([^<]*)/g)) {
    // 2026-12-15：一个元素可能带多个类（`rel-group ja-rel-row`）——按 token 判，
    // 否则整串不在 INSIDE 里会把 kind 清空，重复关系检测对 ja/de 这些门静默失明。
    const toks = m[1].split(/\s+/);
    if (toks.includes('rel-kind') || toks.includes('vi-rel-kind') || toks.includes('ru-rel-kind')) {
      kind = m[2]; continue;
    }
    if (toks.some((c) => ['rel-link', 'rel-plain', 'vi-link', 'vi-nolink', 'ru-link', 'ru-nolink'].includes(c))) {
      if (kind && m[2]) out.add(`${kind}｜${m[2]}`);
      continue;
    }
    if (!toks.some((c) => INSIDE.has(c))) kind = '';
  }
  return out;
}

const dupBad: string[] = [];
for (const [w, html] of fullPages) {
  const { inSense, outSense } = splitBySense(html);
  const a = relPairs(inSense);
  const both = [...relPairs(outSense)].filter((x) => a.has(x));
  if (both.length) dupBad.push(`${w}：${both.slice(0, 3).map((x) => x.replace('｜', ' ')).join('、')}`);
}
console.log(dupBad.length
  ? `\n🔴 ${dupBad.length} 个词条页有关系目标印了两遍\n`
    + dupBad.slice(0, 8).map((x) => `     ${x}`).join('\n')
  : `\n✅ 关系分级：${fullPages.length} 个词条页，没有一个目标被印两遍`);

// ══ 第三组：入口级板块顺序（2026-12-07，用户发现 en/es/it 不一致）════════
// 只断言已经商定的门；其余门的入口级结构各自不同（de 的构词区…），
// 等各自那一轮收敛。2026-12-10 fr 已对齐，纳入。
// ⚠️ 与义项内那条一样：取样为 0 就是对本门失明。
const ENTRY_ROLES: Array<[string, RegExp]> = [
  ['词形', /class="[^"]*entry-forms[^"]*"/],
  ['搭配', /<h3>(?:搭配|短语与习语)<\/h3>/],
  ['其他例句', /class="[^"]*examples-section[^"]*"/],
  ['词汇关系', /class="[^"]*entry-relations[^"]*"/],
];
const ENTRY_ORDER = ENTRY_ROLES.map(([n]) => n);
// 2026-12-10：fr / pt 的板块顺序（词形 → 搭配 → 其他例句 → 词汇关系）已对齐 en/es/it，
//    纳入入口级断言；de 同日对齐（它没有「搭配」区 —— B41 隐藏了 100% 是豆包的搭配层，
//    标准允许少一块，只判子序列）。后面每门美化完都往这里加。
const ENTRY_LIST = ['en', 'es', 'it', 'fr', 'pt', 'de', 'ja', 'ko', 'vi'];
const ENTRY_LANGS = new Set(ENTRY_LIST);
const isSubOf = (seq: string[], order: string[]) => {
  let i = 0;
  for (const x of seq) {
    const j = order.indexOf(x, i);
    if (j < 0) return false;
    i = j + 1;
  }
  return true;
};
const entryBad: string[] = [];
const entryBucket = new Map<string, number>();
const entrySeen = new Map<string, Set<string>>();
for (const [label, html] of fullPages) {
  const lang = label.split(' ')[0];
  if (!ENTRY_LANGS.has(lang)) continue;
  const { outSense } = splitBySense(html);
  const hits = ENTRY_ROLES.map(([n, re]) => [n, outSense.search(re)] as const)
    .filter(([, idx]) => idx >= 0).sort((x, y) => x[1] - y[1])
    .map(([n]) => n);
  if (hits.length < 2) continue;          // 一块的页面测不出顺序
  entryBucket.set(lang, (entryBucket.get(lang) ?? 0) + 1);
  (entrySeen.get(lang) ?? entrySeen.set(lang, new Set()).get(lang)!).add(hits.join('→'));
  if (!isSubOf(hits, ENTRY_ORDER)) entryBad.push(`${label}：${hits.join(' → ')}`);
}
console.log('\n═══ 入口级板块顺序（en/es/it/fr/pt/de：词形 → 搭配 → 其他例句 → 词汇关系）═══');
for (const lang of ENTRY_LIST) {
  console.log(`    ${lang}  ${String(entryBucket.get(lang) ?? 0).padStart(3)} 页 ｜ `
    + [...(entrySeen.get(lang) ?? [])].slice(0, 2).join(' ／ '));
}
const entryBlind = ENTRY_LIST.filter((l) => !entryBucket.get(l));
if (entryBlind.length) console.log(`\n🔴 ${entryBlind.join('/')} 入口级取样 0 页`);
console.log(entryBad.length
  ? `\n🔴 ${entryBad.length} 页入口级板块顺序不合规\n`
    + entryBad.slice(0, 6).map((x) => `     ${x}`).join('\n')
  : '\n✅ 入口级顺序：全部门合规范');


// ══ 第四组：可见文本的维基标记残渣（2026-12-17，跨语言规则检查）════════
// 起因：fr `pond` 漏分支符只是症状之一；系统扫了一遍发现——
//   ① en/es/it/pt 的例句出处 `ref` 没走 cleanRefText，`[[w:…|…]]`/`^([sic])` 原样上页面；
//   ② 原文定义与例句正文的 `^(…)`/`[[…]]` 只有 fr 走了 FrText。
// 判据（读者口径）：从每门库里挑**真有标记**的词额外渲染（种子页不够，标记词长尾）；
//   在出处的可见文本里不许有 `[[` / `^(` / `{{` / `[http`；在原文定义/例句正文的可见文本里
//   不许有 `[[` / `^(`（`{{…}}` 里混着合法代码片段，暂不纳入）。取样为 0 = 对这门失明。
const residuePages: Array<[string, string]> = [...fullPages];
const residueExtraCnt = new Map<string, number>();
for (const lang of LANGS) {
  const svc = getService(lang) as unknown as {
    getEntry(w: string): unknown;
    db: { prepare(s: string): { all(): Array<Record<string, unknown>> } };
  };
  const db = svc.db;
  const ecols = db.prepare('PRAGMA table_info(example)').all().map((r) => String(r.name));
  const exHid = ecols.includes('hidden') ? ' AND COALESCE(e.hidden,0)=0' : '';
  const exWord = ecols.includes('word') ? 'e.word' : 'd.word';
  const exFrom = ecols.includes('word') ? 'example e' : 'example e JOIN dict d ON d.id=e.word_id';
  const scols = db.prepare('PRAGMA table_info(sense)').all().map((r) => String(r.name));
  const sHid = scols.includes('hidden') ? ' AND COALESCE(s.hidden,0)=0' : '';
  const words = new Set<string>();
  const q = (sql: string) => {
    try {
      for (const r of db.prepare(sql).all()) if (r.word) words.add(String(r.word));
    } catch { /* 某门表结构不同 ⇒ 该桶跳过，但下面还有别的查询 */ }
  };
  q(`SELECT DISTINCT ${exWord} AS word FROM ${exFrom}
      WHERE (e.ref LIKE '%^(%' OR e.ref LIKE '%[[%' OR e.ref LIKE '%{{%'
        OR e.text LIKE '%^(%' OR e.text LIKE '%[[%') ${exHid} LIMIT 3`);
  q(`SELECT DISTINCT d.word AS word FROM dict d JOIN sense_gloss g ON g.sense_id IN
       (SELECT id FROM sense s WHERE s.word_id=d.id${sHid})
      WHERE g.text LIKE '%^(%' OR g.text LIKE '%[[%' LIMIT 3`);
  let n = 0;
  for (const w of words) {
    const e = svc.getEntry(w);
    if (!e) continue;
    residuePages.push([`${lang} ${w}`, render(lang, e)]);
    n += 1;
  }
  residueExtraCnt.set(lang, n);
}
const stripTags = (h: string) => h.replace(/<[^>]*>/g, '')
  .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const BODY_BLOCKS = [
  /<div class="sense-src[^"]*"[^>]*>([\s\S]*?)<\/div>/g,
  /<div class="ex-(?:en|es|it|fr|pt|de|ja|ko|vi)[^"]*"[^>]*>([\s\S]*?)<\/div>/g,
  /<div class="ex-zh"[^>]*>([\s\S]*?)<\/div>/g,
  /<span class="(?:vi-vi|vi-en|ru-gloss-ru|ru-gloss-en)">([\s\S]*?)<\/span>/g,
  /<span class="(?:vi-example-text|ru-example-text)">([\s\S]*?)<\/span>/g,
  /<span class="(?:vi-example-zh|ru-example-zh)">([\s\S]*?)<\/span>/g,
];
const REF_BLOCKS = [
  /<div class="ex-ref">([\s\S]*?)<\/div>/g,
  /<span class="(?:vi-example-ref|ru-example-ref)">([\s\S]*?)<\/span>/g,
];
const residueBad: string[] = [];
const blockSeen = new Map<string, number>();
for (const [label, html] of residuePages) {
  const lang = label.split(' ')[0];
  let n = 0;
  for (const re of BODY_BLOCKS) {
    for (const m of html.matchAll(re)) {
      n += 1;
      const t = stripTags(m[1]);
      if (/\[\[|\^\(/.test(t)) residueBad.push(`${label}：正文仍有维基标记「${t.slice(0, 60)}」`);
    }
  }
  for (const re of REF_BLOCKS) {
    for (const m of html.matchAll(re)) {
      n += 1;
      const t = stripTags(m[1]);
      if (/\[\[|\^\(|\{\{|\[https?:\/\//.test(t)) residueBad.push(`${label}：出处仍有维基标记「${t.slice(0, 60)}」`);
    }
  }
  blockSeen.set(lang, (blockSeen.get(lang) ?? 0) + n);
}
const residueBlind = LANGS.filter((l) => !residueExtraCnt.get(l) || !blockSeen.get(l));
console.log(`\n═══ 可见文本维基标记残渣（${residuePages.length} 页；每门额外取样：`
  + LANGS.map((l) => `${l} ${residueExtraCnt.get(l) ?? 0}`).join(' ') + '）═══');
if (residueBlind.length) console.log(`\n🔴 以下门没有取样到任何带标记词/文本块：${residueBlind.join('/')}`);
console.log(residueBad.length
  ? `\n🔴 ${residueBad.length} 处可见维基标记残渣\n` + residueBad.slice(0, 8).map((x) => `     ${x}`).join('\n')
  : `\n✅ 正文/例句/译文/出处：${residuePages.length} 页取样，无 ` + '`[[…]]` / `^(…)` / `{{…}}` 残渣');


// ══ 第五组：无词源占位（2026-12-17 用户定）════════════════════════════════
// 目的：有义项的页面即便没有词源，也画 `└ 词源` 分支并写「该词条暂无词源」，
// 让所有页面的义项都有同一级缩进；空壳页（无义项）不许凭空出现这个占位。
const NO_ETYM_SAMPLES: Record<string, string> = {
  en: 'closed', es: 'abactinal', it: 'monticellese', fr: 'Avon', pt: 'cacha',
  de: 'KV', ja: 'こうしょう', ko: '-ㄹ 텐데', vi: 'chấm', ru: 'ПТ',
};
const EMPTY_SAMPLES: Record<string, string> = {
  en: "'Brog-mi", es: '-achuela', it: "'ndranghete", fr: "'aqiqahs",
  pt: '"varei"', de: '#de', ja: '%', ko: '-ㄴ가', vi: '-yếc', ru: '-авый',
};
const noEtymBad: string[] = [];
let noEtymOk = 0;
for (const lang of LANGS) {
  const svc = getService(lang) as unknown as { getEntry(w: string): unknown };
  const e = svc.getEntry(NO_ETYM_SAMPLES[lang]);
  if (!e) {
    noEtymBad.push(`${lang} 无词源样本「${NO_ETYM_SAMPLES[lang]}」查不到`);
  } else {
    const h = render(lang, e);
    const ok = h.includes('该词条暂无词源')
      && /class="[^"]*etym-group[^"]*etym-group-labeled[^"]*etym-group-end/.test(h)
      && /class="etym-title">词源\x3c/.test(h);
    if (!ok) noEtymBad.push(`${lang}「${NO_ETYM_SAMPLES[lang]}」没有 └ 词源 + 「该词条暂无词源」`);
    else noEtymOk += 1;
  }
  const e0 = svc.getEntry(EMPTY_SAMPLES[lang]);
  if (e0) {
    const h0 = render(lang, e0);
    if (h0.includes('该词条暂无词源')) {
      noEtymBad.push(`${lang} 空壳页「${EMPTY_SAMPLES[lang]}」不该出现无词源占位`);
    }
  }
}
console.log(`\n═══ 无词源占位 ═══\n   ${noEtymOk}/${LANGS.length} 门通过；`
  + (noEtymBad.length ? '' : '空壳页未出现占位'));
for (const x of noEtymBad) console.log(`     🔴 ${x}`);

// ══ 第五组之二：词源分支符与「这一支会不会渲染」同口径（2026-12-29 用户定「有分支就渲染」）════
// 起因：ko `乫` 单支分支缺正文时印了「词源 · 2 条 / 暂无该支词源说明」却没画 └；
//   系统查后统一：九门 `EtymBlock quietSingle=false`，分支符判据只走
//   `etymBranchHasHead`（有正文或该支来源版抽过就渲染）；vi 多支缺正文分支补标题+占位。
const SINGLE_MISSING_ETYM_SAMPLES: Partial<Record<Lang, string>> = {
  it: "acino d'uva", fr: 'book', pt: 'rata', de: 'synonym', ja: '価', ko: '乫', vi: 'Mẹo',
};
const MULTI_MISSING_ETYM_SAMPLES: Partial<Record<Lang, string>> = { vi: 'An Tôn' };
const etymBranchBad: string[] = [];
let singleMissingOk = 0;
for (const lang of LANGS) {
  const w = SINGLE_MISSING_ETYM_SAMPLES[lang];
  if (!w) continue;
  const svc = getService(lang) as unknown as { getEntry(x: string): unknown };
  const e = svc.getEntry(w);
  if (!e) { etymBranchBad.push(`${lang} 单支缺正文样本「${w}」查不到`); continue; }
  const h = render(lang, e);
  const t = stripTags(h);
  const ok = /class="[^"]*etym-group[^"]*etym-group-labeled[^"]*etym-group-end/.test(h)
    && t.includes('暂无该支词源说明');
  if (!ok) etymBranchBad.push(`${lang}「${w}」单支缺正文没有渲染成「└ + 暂无该支词源说明」`);
  else singleMissingOk += 1;
}
{
  const svc = getService('vi') as unknown as { getEntry(x: string): unknown };
  const w = MULTI_MISSING_ETYM_SAMPLES.vi as string;
  const e = svc.getEntry(w);
  if (!e) etymBranchBad.push(`vi 多支缺正文样本「${w}」查不到`);
  else {
    const h = render('vi', e);
    const t = stripTags(h);
    if (!t.includes('暂无该支词源说明') || !t.includes('词源 ②')
        || !/etym-group-mid/.test(h) || !/etym-group-end/.test(h)) {
      etymBranchBad.push(`vi「${w}」缺正文分支没有编号标题 + 占位 + ├/└`);
    }
  }
}
// 通用不变量：任何 `etym-group-labeled` 分组块里必须真有一个 `.etym-label` / `.etym-title`，
//   否则 ::before/::after 无处挂 —— 类名在、符号在页面上不出现。
for (const [label, html] of fullPages) {
  const ms = [...html.matchAll(/<div class="(etym-group[^"]*)"/g)];
  for (let i = 0; i < ms.length; i += 1) {
    const m = ms[i];
    if (!m[1].includes('etym-group-labeled')) continue;
    const end = i + 1 < ms.length ? (ms[i + 1].index ?? html.length) : html.length;
    const seg = html.slice(m.index ?? 0, end);
    if (!/class="etym-(?:label|title)(?:\s|")/.test(seg)) {
      etymBranchBad.push(`${label}：etym-group-labeled 里没有 .etym-label/.etym-title（分支符不会显示）`);
    }
  }
}
console.log(`\n═══ 词源分支符（有分支就渲染）═══\n   单支缺正文样本 ${singleMissingOk}/${Object.keys(SINGLE_MISSING_ETYM_SAMPLES).length} 门通过；`
  + `vi 多支缺正文样本 ${etymBranchBad.length ? '见下' : '✅'}`);
for (const x of etymBranchBad.slice(0, 8)) console.log(`     🔴 ${x}`);

// ══ 第六组：例句左竖线 4 档渐进色（2026-12-17 用户定）══════════════════════
// 目的：例句多了以后清一色 --border 淡竖线分不清边界。用户澄清：**每条竖线自身
// 从浅到深**（顶部 --ex-line-1 → 底部 --ex-line-4 的纵向渐变），不是逐条换色。
// 真实例句用 2px x 100% 背景画在透明 border-left 区域上；「再显示/展开其余/收起」
// 按钮行不传 style、保持原 --border。判据：带例句类名的开标签要么带完整渐变样式，
// 要么紧跟 rel-more ex-more 按钮行；十门都必须至少看到 1 条渐变例句。
const EX_TAG = /<(?:li|div)\s+[^>]*class="(?:sense-example|example-item|vi-example|ru-example)"[^>]*>/g;
const isExGradient = (tag: string) =>
  tag.includes('border-left-color:transparent')
  && tag.includes('background-image:linear-gradient(to bottom, var(--ex-line-1), var(--ex-line-2), var(--ex-line-3), var(--ex-line-4))')
  && tag.includes('background-size:2px 100%');
const exBad: string[] = [];
const exSeen = new Map<Lang, number>();
let exStyled = 0;
let exButtons = 0;
for (const [label, html] of fullPages) {
  const lang = label.split(' ')[0] as Lang;
  for (const m of html.matchAll(EX_TAG)) {
    if (isExGradient(m[0])) {
      exStyled += 1;
      exSeen.set(lang, (exSeen.get(lang) ?? 0) + 1);
      continue;
    }
    const after = html.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 180);
    if (/rel-more ex-more/.test(after)) exButtons += 1;
    else exBad.push(`${label}：例句标签缺少纵向渐变（${m[0].slice(0, 80)}）`);
  }
}
const exBlind = LANGS.filter((l) => (exSeen.get(l) ?? 0) < 1);
const cssSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'styles.css'), 'utf8');
const exTokenBad = [1, 2, 3, 4].filter((k) =>
  (cssSrc.match(new RegExp(`--ex-line-${k}:`, 'g')) ?? []).length < 2);
console.log(`\n═══ 例句左竖线渐进色 ═══\n   真例句 ${exStyled} 条带纵向渐变、按钮行 ${exButtons} 条排除；`
  + `每门：` + LANGS.map((l) => `${l} ${exSeen.get(l) ?? 0}`).join(' '));
if (exBlind.length) exBad.push(`以下门没有取样到带渐变的例句：${exBlind.join('/')}`);
if (exTokenBad.length) exBad.push(`styles.css 缺少浅/深两套 token：--ex-line-${exTokenBad.join('/')}`);
console.log(exBad.length
  ? `\n🔴 ${exBad.length} 处例句渐进色不符\n` + exBad.slice(0, 8).map((x) => `     ${x}`).join('\n')
  : `\n✅ 十门例句渐进色：每条竖线纵向浅→深渐变，按钮行未染色，浅/深 token 齐全`);

// ══ 第七组：义项级关系不画左竖线（2026-12-17 用户定，少数服从多数）═══════════
// 初始现状：`.sense-rels` 带 `border-left: 2px + padding-left: 8px`，只有
// it/fr/pt/de/ja/ko 六门包了它；en/es/vi/ru 四门没有竖线。用户起初要求统一，
// 澄清「是都不需要竖线，少数服从多数」⇒ 删掉 `.sense-rels` 的竖线和缩进，
// 并撤回给四门补包的改动。判据：`styles.css` 的 `.sense-rels` 规则不许再出现
// border-left 或非 0 padding-left；十门仍各须取样到至少 1 条带义项级关系的义项。
const REL_TAG = /class="(?:rel-row|rel-group|vi-rel|ru-rels)[ "]/;
const relBad: string[] = [];
const relSeen = new Map<Lang, number>();
for (const [label, html] of fullPages) {
  const lang = label.split(' ')[0] as Lang;
  for (const m of html.matchAll(SENSE_LI)) {
    if (!REL_TAG.test(m[1])) continue;
    relSeen.set(lang, (relSeen.get(lang) ?? 0) + 1);
  }
}
const relBlind = LANGS.filter((l) => (relSeen.get(l) ?? 0) < 1);
const senseRelsCss = cssSrc.match(/\.sense-rels\s*\{([^}]*)\}/)?.[1] ?? '';
if (!senseRelsCss) relBad.push('styles.css 找不到 `.sense-rels` 规则');
else {
  if (/border-left\s*:/.test(senseRelsCss)) relBad.push('`.sense-rels` 又画出了 border-left 竖线');
  const pad = senseRelsCss.match(/padding-left\s*:\s*([^;]+)/)?.[1]?.trim();
  if (pad && !/^0(?:px)?$/.test(pad)) relBad.push('`.sense-rels` 又加回左侧缩进');
}
console.log(`\n═══ 义项级关系无左竖线 ═══\n   每门带义项级关系的义项数：`
  + LANGS.map((l) => `${l} ${relSeen.get(l) ?? 0}`).join(' '));
if (relBlind.length) relBad.push(`以下门取样不到义项级关系：${relBlind.join('/')}`);
console.log(relBad.length
  ? `\n🔴 ${relBad.length} 处义项级关系竖线不符\n` + relBad.slice(0, 8).map((x) => `     ${x}`).join('\n')
  : `\n✅ 十门义项级关系都无左竖线，且十门都有取样`);

if (mutate) {
  // 🔴 变异造在**角色序列**上（把两块对调），不是造在 HTML 上 ——
  //    HTML 层面"对调两个 div"的正则既难写又容易造出根本不可能出现的形状。
  //    判据吃的就是这个序列，直接喂它一个坏序列，是最贴合判据的变异。
  console.log('\n═══ 变异：每种"换位置"各造一次 ═══\n');
  const MUTS: Array<[string, (r: string[]) => string[]]> = [
    ['M1 原文定义排到例句后（es 改前那个样子）',
      (r) => (r.includes('原文定义') && r.includes('例句')
        ? [...r.filter((x) => x !== '原文定义'), '原文定义'] : r)],
    ['M2 关系排到例句后（pt 改前那个样子）',
      (r) => (r.includes('关系') && r.includes('例句')
        ? [...r.filter((x) => x !== '关系'), '关系'] : r)],
    ['M3 例句提到原文定义前',
      (r) => (r.includes('原文定义') && r.includes('例句')
        ? ['中文', '例句', ...r.filter((x) => x !== '中文' && x !== '例句')] : r)],
    ['M4 中文不在第一位',
      (r) => (r.length >= 2 ? [r[1], r[0], ...r.slice(2)] : r)],
  ];
  let dead = 0;
  for (const [name, f] of MUTS) {
    let hits = 0;
    let touched = 0;
    for (const [, roles] of pages) {
      const m = f(roles);
      if (m.join(' ') === roles.join(' ')) continue;
      touched += 1;
      if (!isSubsequence(m)) hits += 1;
    }
    if (touched === 0 || hits === 0) {
      dead += 1;
      console.log(`   🔴 ${name}  —— ${touched === 0 ? '一条都没造出来' : '造出来了但闸没红'}`);
    } else console.log(`   ✅ ${name}  → 打红 ${hits}/${touched} 条`);
  }
  // 「取样 0 条」那条自检的变异：假装 vi 一条都没切到（登记进来而类名不认识的样子）
  {
    const fake = new Map(bucket); fake.set('vi', 0);
    const caught = blindOf(fake).includes('vi');
    if (!caught) dead += 1;
    console.log(`   ${caught ? '✅' : '🔴'} M5 某门取样 0 条（vi 登记了而类名不认识）${caught ? ' → 判红' : ' —— 没逮到'}`);
  }
  console.log(`\n   变异 ${MUTS.length + 1 - dead}/${MUTS.length + 1} 有效`);

  // ── 关系分级那条断言的变异：**注入一条重复**（负控型断言必须"往上加"）──
  // 🔴 这条断言说的是"不该出现 X"。页面上现在一条重复都没有，
  //    "把 A 换成 B" 型的变异一个字符都改不动、会被静默跳过 ⇒ 断言没人守。
  //    今天已经在搭配闸与词源闸上各踩过一次这个坑。
  console.log('\n═══ 变异（关系分级）：把义项里的一条关系复制到词条级 ═══\n');
  let injHit = 0;
  let injTouched = 0;
  for (const [, html] of fullPages) {
    const { inSense } = splitBySense(html);
    const inPairs = relPairs(inSense);
    // 义项里一条关系都没有 ⇒ 这个页面**造不出**这种缺陷，跳过（不是失败）。
    if (inPairs.size === 0) continue;
    injTouched += 1;
    // 🔴 **从解析出来的「对」反向合成一段合法 HTML**，而不是从页面上切一段来复制。
    //    第一版切 `<span class="rel-item">…</span>`：`rel-item` 里**嵌着** `rel-plain`，
    //    非贪婪匹配停在内层 `</span>` ⇒ 复制出来的是**半截标签**，闸当然逮不到
    //    （`en curious` 就是这么漏的）。另一页则是 kind 与 item 配错了组。
    //    ⇒ 变异要构造**判据认得出的、合法的**缺陷；构造本身出错，绿灯与红灯都不算数。
    const [kind, target] = [...inPairs][0].split('｜');
    const mutated = `${html}<div class="rel-group">`
      + `<span class="rel-kind">${kind}</span>`
      + `<span class="rel-item"><span class="rel-plain">${target}</span></span></div>`;
    const sp = splitBySense(mutated);
    if ([...relPairs(sp.outSense)].some((x) => relPairs(sp.inSense).has(x))) injHit += 1;
  }
  const injOk = injTouched > 0 && injHit === injTouched;
  console.log(`   ${injOk ? '✅' : '🔴'} 注入重复 → 打红 ${injHit}/${injTouched} 个页面`
    + (injTouched === 0 ? '（一个都没造出来 —— 取样里没有义项级关系）' : ''));

  // 入口级顺序的变异：把「词形」与「词汇关系」对调，序列必须被判红。
  const entryMutOk = !isSubOf(['词汇关系', '词形'], ENTRY_ORDER);
  console.log(`   ${entryMutOk ? '✅' : '🔴'} M6 入口级两块对调 → ${entryMutOk ? '判红' : '没逮到'}`);
  process.exit(dead || bad.length || dupBad.length || blind.length || entryBad.length
    || entryBlind.length || residueBad.length || residueBlind.length || noEtymBad.length
    || exBad.length || relBad.length || etymBranchBad.length || !injOk || !entryMutOk ? 1 : 0);
}
process.exit(bad.length || dupBad.length || blind.length
  || entryBad.length || entryBlind.length
  || residueBad.length || residueBlind.length || noEtymBad.length
  || exBad.length || relBad.length || etymBranchBad.length ? 1 : 0);
