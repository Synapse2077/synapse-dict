/**
 * 搭配层契约闸：**出处标记** ＋ **反查搜索**。跨 es/it/fr/pt/de 五门。2026-09-12。
 *
 * ═══ 为什么要有这一道 ═══
 * 用户问「搭配 / 固定短语 habitante quiteño 基多居民，这种为什么直接查却没有结果呢？」
 * 查下来是两件事叠在一起：
 *   ① **搜索层压根不查 `collocation`**，页面上印出来的短语读者搜不到；
 *   ② 更要紧的是，这一层五门共 98,973 条，其中 98,294 条（99.3%）
 *      **是豆包凭记忆写的，没有任何外部出处**（各门 `pipeline/b_translate.py`
 *      里同一行 prompt 的 `col` 字段）。已确凿的错误：pt 的 `color primária 原色`
 *      （`color` 在库里两条义项都标着 archaic）、`Google Search`、混进来的专名。
 * 用户定的口径：**「既然已经有了，标记为参考」＋「需要标记他们的来源」**。
 *
 * ⇒ 出处写进了数据（`collocation.src`，`scripts/mark_phrase_src.py`）。
 *
 * ═══ 🔴 2026-09-12 下午：用户看了效果推翻「在页面上标出来」这一半 ═══
 *     「机器生成，这些标识还是不要了，用户看了只会产生不信任。
 *       要么整个搭配不展示，要么就糊弄一下用户，而且也没说一定就是错的」
 *
 * 他那句「也没说一定就是错的」用的正是我自己纠正过的口径：74.2% 是**佐证率**
 * 不是**错误率**，真实错误率至今没量过。拿一个没量过的数给每条挂警示牌，
 * 是把不确定转嫁给读者；世上没有哪本词典给每个词条标注来源。
 *
 * ⇒ **数据层照旧、展示层不印。** 本闸的 A1–A4 由「必须出现来源标记」
 *   **反向**改成「不许出现」——判据过期就改判据，留着恒红或者删掉都是错的
 *   （`[[fix-regression-and-gate]]`）。反向之后它守的是**这个决定**不被无意改回去。
 * ⚠️ B / C 两组（数据出处完整、反查搜索通）**一条不动** —— 那两件事没被推翻。
 *
 * ═══ 五门共用一个组件，所以这道闸也只写一份 ═══
 * 「搭配 / 固定短语」那一段由 `PhraseSection` 渲染，五门共用
 * （用户 2026-09-11：「字体样式应该要统一」）。**共用件出问题就是五门一起出问题**，
 * 所以闸建在共用件上，而不是每门抄一份 —— 抄五份的下场见 de 那 16 个孤儿类名。
 *
 * ⚠️ 顺带补了孤儿闸的一个洞：`css-audit.ts` 原来只扫六个 `XxxEntryView` 函数体，
 *    共用件落在扫描范围外，所以它对 `PhraseSection` 用的类名**结构性失明**。
 *    已加 `shared` 段（当场逮到 `.audio-region` 这个一直没有规则的孤儿）。
 *
 * ═══ 用法（仓库根目录）═══
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-phrase.tsx
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-phrase.tsx --mutate
 */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import { SRC_LABELS } from '@synapse-dict/dict-labels';
import {
  SpanishEntryView, ItalianEntryView, FrenchEntryView,
  PortugueseEntryView, GermanEntryView, EnglishEntryView,
  JapaneseEntryView, KoreanEntryView, VietnameseEntryView, RussianEntryView, PhraseView,
} from './App';

const mutate = process.argv.includes('--mutate');
const LANGS = ['es', 'it', 'fr', 'pt', 'de', 'en', 'ja', 'ko', 'vi', 'ru'] as const;
type Lang = typeof LANGS[number];

const VIEWS: Record<Lang, unknown> = {
  es: SpanishEntryView, it: ItalianEntryView, fr: FrenchEntryView,
  pt: PortugueseEntryView, de: GermanEntryView, en: EnglishEntryView,
  ja: JapaneseEntryView,
  ko: KoreanEntryView,
  vi: VietnameseEntryView,
  ru: RussianEntryView,
};

/** 2026-12-11：五门词条页都已**直接读 phrase 表**（P1-de 起，P2 推到 pt/fr/it/es）。
 *  这张表保留只是为了将来新开的语言在推广前明确「不适用这组断言」。 */
const TABLE_VIEW: Record<Lang, boolean> = {
  es: true, it: true, fr: true, pt: true, de: true, en: true, ja: true, ko: true,
  vi: true, ru: true,
};

type Colloc = { text: string; zh: string | null; src: string | null;
  srcText?: string | null; kind?: string; senseId?: number | null };
type Entry = { word: string; collocations: Colloc[];
  senses?: Array<{ altOf?: Array<{ target?: string }> }> };
type Svc = {
  getEntry: (w: string) => Entry | null;
  search: (q: string, n?: number) => Array<{
    id: number; word: string; brief: string | null;
    via?: { word: string; kind: string; src: string | null } | null;
  }>;
  raw?: unknown;
};

// ⚠️ 2026-09-14 起**必须带 `onPhrase`**：不带的话 `PhraseSection` 退回纯文字
//    （那是给闸/无回调场景留的降级路径），闸就测不到生产时真正渲染的那一版 ——
//    「闸渲染的形状和用户看到的形状不是同一个」是最难发现的一类洞。
function render(lang: Lang, entry: Entry): string {
  return renderToStaticMarkup(createElement(VIEWS[lang] as never, {
    entry: entry as never, speakLocale: 'x',
    onWord: () => {}, speak: () => {}, onPhrase: () => {}, onJumpSense: () => {},
  } as never));
}

// ── 取样：**按形状取，不是随机**（随机取 200 个词，混合来源的那一类一个都碰不到）──
//   三类各要有：纯 llm / 纯 kaikki / 两者混合。后两类只有 it 有。
function sample(lang: Lang, svc: Svc, db: {
  all: (sql: string) => Array<Record<string, unknown>>;
}) {
  const vis = TABLE_VIEW[lang] ? " WHERE COALESCE(c.hidden,0)=0 " : "";
  const pick = (having: string, n: number) => db.all(`
    SELECT d.word AS w FROM phrase c JOIN dict d ON d.id = c.word_id ${vis}
     GROUP BY c.word_id HAVING ${having} ORDER BY COUNT(*) DESC LIMIT ${n}`)
    .map((r) => String(r.w));
  const llm = pick("SUM(c.src LIKE 'llm:%') = COUNT(*)", 12);
  const kai = pick("SUM(c.src LIKE 'kaikki:%') = COUNT(*)", 12);
  const mix = pick("SUM(c.src LIKE 'llm:%') > 0 AND SUM(c.src LIKE 'kaikki:%') > 0", 12);
  // 2026-12-11：en 的可见行只有 example:* 与 dict:phrase-entry，前两类都选不到它
  // ⇒ 加一组「任意可见行」，保证六门每一门都有样本（否则 en 的 A 组断言从没跑过）。
  const anyw = pick("1=1", 12);
  const out: Array<[string, Entry, string, 'llm' | 'kaikki' | 'mix']> = [];
  for (const [kind, words] of [['llm', llm], ['kaikki', kai], ['mix', mix]] as const) {
    for (const w of words) {
      const e = svc.getEntry(w);
      if (e && e.collocations.length > 0) out.push([`${lang} ${w}`, e, render(lang, e), kind]);
    }
  }
  if (!out.some(([w]) => anyw.includes(w))) {
    for (const w of anyw) {
      const e = svc.getEntry(w);
      if (e && e.collocations.length > 0) out.push([`${lang} ${w}`, e, render(lang, e), 'kaikki']);
    }
  }
  return out;
}

// ══ 断言 ══════════════════════════════════════════════════════════════════
// 每条只问 HTML 里有没有，不问库里有没有。
const CHECKS: Array<{
  name: string;
  /** 只在「词条页读表」的语言上判（de）；半隐藏的四门不适用。 */
  tableOnly?: boolean;
  hit: (e: Entry, html: string, kind: 'llm' | 'kaikki' | 'mix') => string | null;
}> = [
  {
    // A1 **反向断言**：页面上不许出现任何来源标识。
    //    这条锁的是 2026-09-12 下午那个决定，不是锁一个实现细节 ——
    //    `[[record-the-negative-decision]]`：「决定不做」也是结论，
    //    不落成闸，下次谁（包括我）顺手加回去都没人拦。
    name: '🔴 页面上出现了来源标识（已决定不显示）',
    hit: (_e, html) => {
      const found = Object.values(SRC_LABELS).map((v) => v.short)
        .filter((w) => html.includes(w));
      if (html.includes('class="src-note"')) found.push('.src-note');
      return found.length ? `出现了 ${[...new Set(found)].join('／')}` : null;
    },
  },
  {
    // A3 搭配原文必须逐条渲染出来，一条都不许少
    //    —— 用户 2026-09-10：「你不要擅自折叠信息」。
    name: '🔴 有搭配没渲染出来',
    tableOnly: true,
    hit: (e, html) => {
      const miss = e.collocations.filter((c) => !html.includes(
        c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          .replace(/'/g, '&#x27;').replace(/"/g, '&quot;')));
      return miss.length ? `${miss.length} 条缺席，例：${miss[0].text}` : null;
    },
  },
  {
    // 2026-12-11：六门词条页现在都读表，kind 决定分组。
    //    🔴 fr/it 的服务层曾经 SELECT 了 kind、映射时却漏掉 ⇒ 页面退回「不分组」
    //    （typecheck 逮到，闸没逮到）。这条把「服务层丢 kind」变成会响的闸：
    //    表里有可见行，页面上就必须出现分组标签。
    name: '🔴 多词表达没有分组（kind 在服务层被丢了）',
    hit: (e, html) => (e.collocations.length > 0 && !/class="phrase-group-label"/.test(html))
      ? `${e.collocations.length} 条多词表达，页面没有分组标签` : null,
  },
  {
    // 2026-12-11：文字→详情、行尾「↗」→本页义项。有 senseId 的行必须有箭头。
    name: '🔴 有义项归属的短语没有「↑」入口',
    hit: (e, html) => {
      const want = e.collocations.filter((c) => c.senseId != null && c.src != null).length;
      const got = (html.match(/class="phrase-sense-jump"/g) ?? []).length;
      return got !== want ? `${want} 条有义项归属，页面上 ${got} 个「↑」` : null;
    },
  },
  {
    // 2026-12-14：一个义项可能有多个异体目标（en 3,133 个）。第一版渲染
    //   `altOf.map(...)` 没有分隔符，页面印成 `buy oneget one`。
    name: '🔴 多个异体目标之间没有分隔符',
    hit: (e, html) => {
      const want = (e.senses ?? [])
        .filter((s) => (s.altOf?.length ?? 0) > 0)
        .map((s) => s.altOf!.length);
      const blocks = [...html.matchAll(/<div class="sense-altof">([\s\S]*?)<\/div>/g)]
        .map((m) => m[1].replace(/<[^>]*>/g, ' '));
      if (blocks.length !== want.length) {
        return `异体块 ${blocks.length} 个，义项应 ${want.length} 个`;
      }
      for (let i = 0; i < want.length; i++) {
        const sep = (blocks[i].match(/、/g) ?? []).length;
        if (want[i] > 1 && sep < want[i] - 1) {
          return `第 ${i + 1} 个异体块有 ${want[i]} 个目标，分隔符只有 ${sep} 个`;
        }
      }
      return null;
    },
  },
  {
    // 2026-12-14：第三列是符号 `↑`，标题旁必须有图例说明它是什么。
    name: '🔴 有义项跳转却没有符号说明',
    hit: (e, html) => (e.collocations.some((c) => c.senseId != null && c.src != null)
      && !/class="phrase-legend"/.test(html))
      ? '有义项可跳，标题旁却没有「↑ 跳到对应义项」图例' : null,
  },
  {
    // A5 **每一条搭配都得是可点的入口**（2026-09-14）。
    //    用户：「搭配我希望也有详情页」——「有详情页」和「进得去」是两件事，
    //    服务层把详情页做出来了、词条页上没给入口，读者照样到不了
    //    （`[[it-display-layer-stage8]]`：接上展示层是独立一道闸）。
    name: '🔴 搭配没有做成详情页入口',
    tableOnly: true,
    hit: (e, html) => {
      const got = (html.match(/class="phrase-text phrase-link"/g) || []).length;
      return got !== e.collocations.length
        ? `${e.collocations.length} 条搭配，只有 ${got} 条可点` : null;
    },
  },
  {
    // A4 中文译文也必须逐条出来 —— 只印外文等于没印。
    name: '🔴 有中文译文没渲染出来',
    tableOnly: true,
    hit: (e, html) => {
      const miss = e.collocations.filter((c) => c.zh && !html.includes(
        c.zh.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          .replace(/'/g, '&#x27;').replace(/"/g, '&quot;')));
      return miss.length ? `${miss.length} 条的中文缺席，例：${miss[0].text}` : null;
    },
  },
];

// ══ 变异：每种缺陷造一次，必须至少打红一条断言 ════════════════════════════
// 🔴 **一次只造一种**（不像 de/fr 那两个闸把十几种一起抹掉）——
//    批量变异会互相遮盖，而且数不出「哪条断言没人管」。
const MUTS: Array<[string, (html: string, e: Entry) => string]> = [
  // 🔴 A1 是**负控型断言**（"不该出现 X"），它的变异必须是**注入 X**，不是替换 ——
  //    页面上现在一个标识都没有，"把 A 换成 B"一个字符都改不动，变异会被跳过，
  //    那条断言就成了没人守的摆设。这个坑今天上午刚踩过一次（旧 M3）。
  ['M1 把「机器生成」注入到小标题旁（标识偷偷回来了）',
    // 2026-12-11：六门都分组了，标题可能是「多词表达」或「搭配」。
    (h) => h.replace(/<h3>(短语与习语|搭配)/,
      `<h3><span class="src-note">${SRC_LABELS['llm:doubao'].short}</span>$1`)],
  ['M2 逐条注入「词典收录」',
    (h) => h.split('</li>').join(
      `<span class="src-note">${SRC_LABELS['kaikki:subentry'].short}</span></li>`)],
  ['M3 只注入类名不注入文字（样式回来了、文案换了）',
    // 2026-12-11：`.phrase-list` 常常还带 `phrase-flow`，写死 `>` 会一个都替换不到
    // （第一版就是这样，变异空转 ⇒ 台账报「没有断言逮到」）。
    (h) => h.replace('<ul class="phrase-list', '<ul class="phrase-list" data-x="1"><span class="src-note">来源</span><ul class="phrase-list')],
  ['M4 折叠：只渲染第一条搭配',
    (h) => h.replace(/(<li class="phrase-item">[\s\S]*?<\/li>)[\s\S]*?(<\/ul>)/, '$1$2')],
  ['M6 抹掉中文译文',
    (h) => h.replace(/<span class="phrase-zh">[\s\S]*?<\/span>/g, '')],
  ['M7 搭配不再是详情页入口（退回纯文字）',
    (h) => h.replace(/class="phrase-text phrase-link"/g, 'class="phrase-text"')],
  ['M8 抹掉分组标签（模拟服务层丢 kind ⇒ 页面退化成不分组）',
    (h) => h.replace(/class="phrase-group-label"/g, 'class="x"')],
  ['M9 抹掉「↑」义项入口',
    (h) => h.replace(/class="phrase-sense-jump"/g, 'class="x"')],
  ['M10 抹掉异体目标之间的「、」',
    (h) => h.replace(/、/g, '')],
  ['M11 抹掉「↑」图例说明',
    (h) => h.replace(/class="phrase-legend"/g, 'class="x"')],
];

// ══ D 组：搭配**详情页**（2026-09-14）═══════════════════════════════════════
//
// 用户：「搭配我希望也有详情页，请按照现有格式配置」。
// 上面 A 组守的是**词条页上那一段**，这一组守的是点进去之后那一页 ——
// 两者是不同的组件（`PhraseSection` / `PhraseView`），
// A 组全绿不能说明 D 组对（`[[correct-steps-can-compose-a-hole]]`）。
type Detail = {
  lang: string; text: string; headword: string | null;
  zh: string | null; srcText: string | null;
  owners: string[]; parts: { word: string; clickable: boolean }[];
};
type SvcD = Svc & { getPhrase?: (t: string) => Detail | null };

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;');

function renderDetail(d: Detail): string {
  return renderToStaticMarkup(createElement(PhraseView as never, {
    detail: d as never, onWord: () => {},
  } as never));
}

const DCHECKS: Array<{ name: string; hit: (d: Detail, html: string) => string | null }> = [
  {
    name: '🔴 D1 短语原文没出现在词头位置',
    hit: (d, h) => (h.includes(`class="entry-word" lang="${d.lang}">${esc(d.text)}<`)
      ? null : '词头不是这条短语'),
  },
  {
    // 中文是这一页**唯一**的实质内容（五门 100% 有），丢了整页就是空壳。
    name: '🔴 D2 中文释义没渲染出来',
    hit: (d, h) => (!d.zh || h.includes(esc(d.zh)) ? null : `「${d.zh}」缺席`),
  },
  {
    // 只有 it 那 303 条有。⚠️ 2026-09-12 刚因为服务层没 SELECT 它漏过一次。
    name: '🔴 D3 原文释义有值却没渲染',
    hit: (d, h) => (!d.srcText || h.includes(esc(d.srcText).slice(0, 24))
      ? null : '原文释义缺席'),
  },
  {
    // 🔴 `owners` 是数组：同一条短语可能挂在多个词条下，少印一个就是少一条路。
    name: '🔴 D4 所属词条没有逐个渲染成链接',
    hit: (d, h) => {
      const got = (h.match(/class="rel-link"/g) || []).length;
      const wantLinks = d.owners.length
        + (d.parts.length > 1 ? d.parts.filter((x) => x.clickable).length : 0);
      if (got !== wantLinks) return `该有 ${wantLinks} 个链接，页面上 ${got} 个`;
      const miss = d.owners.filter((w) => !h.includes(`>${esc(w)}</a>`));
      return miss.length ? `所属词条缺席：${miss.join('、')}` : null;
    },
  },
  {
    // 组成词**一个都不许少**（用户 2026-09-10：「你不要擅自折叠信息」）。
    // ⚠️ 只有一个词的短语有意不渲染这一块 —— 那时它就是词头重印一遍。
    name: '🔴 D5 组成词没有全部渲染出来',
    hit: (d, h) => {
      if (d.parts.length <= 1) {
        return h.includes('>组成词<') ? '只有一个词却渲染了「组成词」块' : null;
      }
      const miss = d.parts.filter((x) => !h.includes(`>${esc(x.word)}</a>`)
        && !h.includes(`class="rel-plain">${esc(x.word)}<`));
      return miss.length ? `${miss.length} 个组成词缺席，例：${miss[0].word}` : null;
    },
  },
];

// 数据侧负控：`headword` 必须**恰好**在「短语本身是词头」时非空 ——
// 它决定前端跳不跳真词条页，判反了要么把读者卡在降级页、要么把他扔进 404。
function checkHeadwordFlag(lang: Lang, svc: SvcD, all: (s: string) => Array<Record<string, unknown>>): string[] {
  const bad: string[] = [];
  // 2026-12-30：ru 进闸后原 `d.word = c.text` 在无 word 索引的库上全表扫（ko）；
  //   改用归一键（有索引）。de 的短语归一折 ß→ss 而 dict.word_norm 不折（außer Dienst），
  //   两边归一不一致 ⇒ de 仍用精确词形。
  const hasHidden = all("PRAGMA table_info(phrase)").some((r) => r.name === 'hidden');
  const vis = hasHidden ? " AND COALESCE(c.hidden,0)=0" : "";
  // 2026-12-11：headword 的判据从「dict 里有这个词」改成「词条真的有内容」——
  //   de/es 有一批零义项的词形/构词行，en 有 6 个只有未出版网络释义的词，
  //   跳过去是空壳页。这里**独立重写一遍判据**，不复用服务层那个函数：
  //   复用就变成「服务层写错、闸跟着一起绿」。
  const senseHasHidden = all("PRAGMA table_info(sense)").some((r) => r.name === 'hidden');
  const senseWhere = senseHasHidden
    ? "s.word_id=d.id AND COALESCE(s.hidden,0)=0" : "s.word_id=d.id";
  const legacy = lang === 'en'
    ? " OR EXISTS(SELECT 1 FROM legacy_gloss lg WHERE lg.word_id=d.id AND lg.published=1)"
    : "";
  const content = `(EXISTS(SELECT 1 FROM sense s WHERE ${senseWhere})`
    + ` OR EXISTS(SELECT 1 FROM etymology e WHERE e.word_id=d.id)`
    + ` OR EXISTS(SELECT 1 FROM pronunciation p WHERE p.word_id=d.id)${legacy})`;
  const dm = lang === 'de' ? 'd.word = c.text' : 'd.word_norm = c.text_norm';
  const probe = (sql: string, want: boolean) => {
    for (const r of all(sql)) {
      const d = svc.getPhrase!(String(r.t));
      if (!d) { bad.push(`${lang}: 「${r.t}」getPhrase 返回 null`); continue; }
      if (!!d.headword !== want) {
        bad.push(`${lang}: 「${r.t}」headword=${d.headword} 但目标词条`
          + `${want ? '有' : '没有'}内容`);
      }
    }
  };
  probe(`SELECT c.text AS t FROM phrase c
          WHERE EXISTS (SELECT 1 FROM dict d WHERE ${dm} AND ${content})${vis}
          LIMIT 25`, true);
  probe(`SELECT c.text AS t FROM phrase c
          WHERE EXISTS (SELECT 1 FROM dict d WHERE ${dm})
            AND NOT EXISTS (SELECT 1 FROM dict d WHERE ${dm} AND ${content})${vis}
          LIMIT 25`, false);
  // 2026-12-11 P1：hidden=1 的短语按 B41 全下线 —— 详情页必须返回 null。
  // ⚠️ 只有 TABLE_VIEW 的门把 hidden 当「下线」；es 的 hidden 列早于 B41，语义不同。
  // 🔴 P2-pt 修：详情页是按**文本**查的，同一条文本可能既有 hidden 的 LLM 行、
  //    又有可见的 B/C 行（pt 实测 `a fim de` 就是）。那种文本本来就该打得开 ——
  //    判据要问的是「**只**以隐藏行存在的那条文本」，不是「随便一条隐藏行」。
  if (TABLE_VIEW[lang] && hasHidden) {
    for (const r of all("SELECT c.text AS t FROM phrase c WHERE c.hidden=1 "
      + "AND NOT EXISTS(SELECT 1 FROM phrase v WHERE v.text=c.text AND v.hidden=0) LIMIT 20")) {
      if (svc.getPhrase!(String(r.t))) bad.push(`${lang}: hidden=1 的「${r.t}」仍能打开详情页`);
    }
  }
  return bad;
}

const DMUTS: Array<[string, (h: string) => string]> = [
  ['N1 抹掉中文释义', (h) => h.replace(/<div class="sense-zh">[\s\S]*?<\/div>/g, '')],
  ['N2 抹掉原文释义块', (h) => h.replace(/<div class="sense-src"[^>]*>[\s\S]*?<\/div>/g, '')],
  ['N3 少渲染一个链接（所属词条或组成词）', (h) => h.replace(/class="rel-link"/, 'class="x"')],
  ['N4 词头换成别的字', (h) => h.replace(/(class="entry-word"[^>]*>)[^<]*/, '$1XXX')],
  ['N5 组成词只留第一个', (h) => h.replace(/(<h3>组成词<\/h3><div class="rel-row">.*?<\/span>).*?(<\/div>)/, '$1$2')],
];

// ══ D 组：组件的**落点调用点** —— 服务层全对也救不了这一类 ═══════════════════
//
// 🔴🔴 2026-09-12 用户报：「这些短语好像没有右边详情，只有左侧搜索栏有数据」。
//    根因：`App.tsx` 里有 **5 处** `selectWord(...)`，我只改了鼠标点击那一处，
//    漏掉了「输入 200ms 后自动选中」「↑」「↓」「Enter」。搭配行的 `word` 是**短语**，
//    短语不是词头 ⇒ `getEntry` 返回 null ⇒ 右边整个空白。
//    而**自动选中那一条根本轮不到用户点**，所以搜出来的第一眼右边就是空的。
//
// ⚠️ **上面 C 组的断言全绿，因为它验的是 `svc.search()` 与 `svc.getEntry(via.word)`
//    —— 服务层一个字节没错，是组件没读那个字段**（`[[it-display-layer-stage8]]`）。
//    ⇒ 这一组只能在**源码层**守：判据是「`selectWord(` 的实参里不许出现 `.word`」。
//      当前合法的形态只有两种：`selectWord(word)`（实参本来就是词头字符串）、
//      `selectWord(targetOf(...))`（由唯一那个函数决定落点）。
// ⚠️ 剥掉注释再查 —— 上面那段说明里就原样写着 `selectWord(...)`
//    （同一天在 `redo_ecdict_core_gloss.py` 上被自己的注释骗过一次，PITFALLS 43）。
function checkSelectWordCallSites(): string[] {
  const raw = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  const bad: string[] = [];
  let n = 0;
  for (const m of src.matchAll(/selectWord\(([^;]*?)\);/g)) {
    n += 1;
    if (m[1].includes('.word')) bad.push(`selectWord(${m[1].trim()})`);
  }
  // 负控：一个调用点都没找到 ＝ 判据失效（改了写法/正则过期），不是"全对"
  if (n === 0) bad.push('🔴 一个 selectWord( 调用点都没匹配到 —— 判据失效了');
  return bad;
}

/**
 * 🔴🔴 **「首页」只许在什么都没选中时出现。** 2026-09-14。
 *
 * 搭配详情页上线当天用户就截图了：点开 `serenar los ánimos`，
 * 搭配详情底下又挂了一整块欢迎页（「突触词典 / 试试这些词 hola escalera…」）。
 * 根因：那条判据只问了 `selectedWord`，而右栏的落点已经有两种。
 *
 * ⇒ 判据**从源码里自己发现有几种落点**（所有 `const [selectedXxx, setXxx]`），
 *   逐个要求出现在 `.empty-state` 的渲染条件里。将来加第三种落点，
 *   忘了改这行就当场报红 —— 而不是等用户看见（`[[lesson-must-become-mechanism]]`）。
 * ⚠️ 不写死 `['selectedWord','selectedColloc']`：写死的名单和它要描述的东西一样会过期，
 *   那正是这条闸要防的病（`[[criteria-from-meaning-not-form]]`）。
 */
function checkEmptyStateGuard(): string[] {
  const raw = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  const states = [...src.matchAll(/const \[(selected\w+), set\w+\]/g)].map((m) => m[1]);
  if (states.length === 0) return ['🔴 一个 selected* 状态都没找到 —— 判据失效了'];
  const at = src.indexOf('className="empty-state"');
  if (at < 0) return ['🔴 找不到 .empty-state 的渲染点 —— 判据失效了'];
  // 🔴 **取"包住它的那个 JSX 表达式"，不是"往前数 500 个字符"。**
  //    第一版用定长窗口，而紧挨在上面的正是 `collocNotFound && selectedColloc` 那个错误块
  //    ⇒ 窗口里本来就有 `selectedColloc` ⇒ **把 `!selectedColloc` 从判据里删掉，闸照样绿**。
  //    负控当场证伪了它（`[[fix-regression-and-gate]]`：一条永远通过的检查等于没检查）。
  //    ⇒ 从锚点往回找**深度为 0 的那个 `{`**，取到锚点为止，才正好是这一处的条件表达式。
  let depth = 0;
  let start = -1;
  for (let i = at - 1; i >= 0; i -= 1) {
    const ch = src[i];
    if (ch === '}') depth += 1;
    else if (ch === '{') {
      if (depth === 0) { start = i; break; }
      depth -= 1;
    }
  }
  if (start < 0) return ['🔴 找不到包住 .empty-state 的 JSX 表达式 —— 判据失效了'];
  const guard = src.slice(start, at);
  const miss = states.filter((x) => !guard.includes(x));
  return miss.map((x) => `首页的渲染条件里没有 ${x} —— 选中它时欢迎页会跟详情叠在一起`);
}

// ══ 跑 ════════════════════════════════════════════════════════════════════
const pages: Array<[string, Entry, string, 'llm' | 'kaikki' | 'mix']> = [];
const bucket = new Map<string, number>();
const details: Array<[string, Detail, string]> = [];
const dbucket = new Map<string, number>();
const headwordFails: string[] = [];
const searchFails: string[] = [];
const labelFails: string[] = [];

for (const lang of LANGS) {
  const svc = getService(lang) as unknown as Svc;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (svc as any).db as { prepare: (s: string) => { all: () => unknown[] } };
  const all = (sql: string) => db.prepare(sql).all() as Array<Record<string, unknown>>;

  // ── B 组：数据侧，只有跨五门才看得出来 ──
  // B1 每个出现过的 `src` 值，`SRC_LABELS` 里都得有名字。
  //    🔴 这一条的形状与 de 那次 `REL_LABELS` 漏了 expression/proverb 一模一样：
  //       库里长出新值、映射表没跟上 ⇒ 页面上直接印出原始码给读者看。
  for (const r of all("SELECT DISTINCT src FROM phrase WHERE src IS NOT NULL")) {
    if (!SRC_LABELS[String(r.src)]) labelFails.push(`${lang}: src=${r.src} 没有中文名`);
  }
  // B2 不许有没标出处的行。
  const nullSrc = Number(all("SELECT COUNT(*) n FROM phrase WHERE src IS NULL")[0].n);
  if (nullSrc > 0) labelFails.push(`${lang}: ${nullSrc} 行没有 src`);
  // B3 2026-12-14：`phrase_gloss` 里不许出现元描述（`… 的异体/缩写`）。
  //    变体继承的判据就是「元描述不是释义」；一旦漏进来，页面会把「X 的异体」印成中文。
  const META_GLOSS = /的(异体形式|异体|首字母缩写|同义变体|变体|缩写|简称|标准拼写|拼写|另一种拼写|旧写法|另一种写法)$/;
  const metaGloss = all("SELECT DISTINCT g.text AS text FROM phrase_gloss g "
    + "JOIN phrase c ON c.id=g.phrase_id AND COALESCE(c.hidden,0)=0 WHERE g.lang='zh'")
    .map((r) => String(r.text)).filter((x) => META_GLOSS.test(x));
  if (metaGloss.length) labelFails.push(`${lang}: 元描述混进中文字段 ${metaGloss.length} 条（如「${metaGloss[0]}」）`);

  // ── C 组：反查真的通不通。**用例必须不是词头**，否则测的是词头路径 ──
  const hasHidden = all("PRAGMA table_info(phrase)").some((r) => r.name === 'hidden');
  const visCond = hasHidden ? "AND COALESCE(c.hidden,0)=0" : "";
  const dm = lang === 'de' ? 'd.word = c.text' : 'd.word_norm = c.text_norm';
  const cases = all(`
    SELECT c.text AS t FROM phrase c
     -- 2026-12-30：用归一键（有索引）判词头；原 COLLATE NOCASE 在 ru 97.7 万 dict 全表扫 × 9k 短语。
     WHERE NOT EXISTS (SELECT 1 FROM dict d WHERE ${dm})
       AND LENGTH(c.text) BETWEEN 10 AND 30 ${visCond}
     ORDER BY c.id LIMIT 5`).map((r) => String(r.t));
  if (cases.length === 0) searchFails.push(`${lang}: 找不到"非词头"的搭配做用例`);
  for (const phrase of cases) {
    const hits = svc.search(phrase, 20);
    const via = hits.find((h) => h.via);
    if (!via) { searchFails.push(`${lang}: 搜「${phrase}」没有反查结果`); continue; }
    // C1 落点必须是真能打开的词条 —— `via.word` 是词头，`h.word` 是短语。
    if (!svc.getEntry(via.via!.word)) {
      searchFails.push(`${lang}: 「${phrase}」的落点 ${via.via!.word} 打不开`);
    }
    // ⚠️ 原 C2「反查结果必须带得出出处」已随"不显示出处"一并去掉 ——
    //    判据描述的那件事不存在了，留着就是一条永远绿的摆设。
    // C3 归一写法也得搜得到（`text_norm` 那条路）。
    // 🔴 ja 的归一不是「去重音」：`norm_ja` = NFKC + 片假名→平假名，不会剥浊点
    //    （`ほど` 去浊点变成 `ほと` 是另一个词）。所以 ja 用它自己的写法变体测：
    //    平假名 → 片假名，归一后同键，必须走 `text_norm` 命中。
    if (lang === 'ja') {
      const kata = phrase.replace(/[\u3041-\u3096]/g,
        (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
      if (kata !== phrase && svc.search(kata, 20).length === 0) {
        searchFails.push(`${lang}: 归一写法「${kata}」搜不到 —— text_norm 那条路断了`);
      }
    } else if (lang === 'vi' || lang === 'ru') {
      // 🔴 vi 的归一（`norm_vi`）**不剥声调** —— 声调是辨义的（ma 鬼/má 妈/…六个词）。
      //   用大小写变体测 `text_norm` 那条路（大写带声调字母 lower 后与 norm 相同）。
      const up = phrase.toUpperCase();
      if (up !== phrase && svc.search(up, 20).length === 0) {
        searchFails.push(`${lang}: 大写「${up}」搜不到 —— text_norm 那条路断了`);
      }
    } else {
      const plain = phrase.normalize('NFD').replace(/\p{M}/gu, '');
      if (plain !== phrase && svc.search(plain, 20).length === 0) {
        searchFails.push(`${lang}: 去重音「${plain}」搜不到 —— text_norm 那条路断了`);
      }
    }
  }
  // C5 负控（2026-12-11 P1-de）：hidden=1 的搭配按 B41 全下线，搜索不许反查到它。
  //    ⚠️ 同 A5：同一条文本有可见行时，搜到的是那条可见行，不算泄漏（P2-pt 修）。
  if (TABLE_VIEW[lang] && hasHidden) {
    for (const r of all("SELECT c.text AS t FROM phrase c WHERE c.hidden=1 "
      + "AND NOT EXISTS(SELECT 1 FROM phrase v WHERE v.text=c.text AND v.hidden=0) "
      + "AND LENGTH(c.text) BETWEEN 10 AND 30 LIMIT 3")) {
      const hiddenText = String(r.t);
      const hits = svc.search(hiddenText, 20);
      // 搜索是前缀命中：隐藏行本身不能作为 via 结果出现；同前缀的**可见**短语要保留。
      if (hits.some((h) => h.via && h.word === hiddenText)) {
        searchFails.push(`${lang}: 隐藏的搭配「${r.t}」仍能被搜到`);
      }
    }
  }
  // C4 负控：词头不许被搭配挤下去。
  const top = svc.search('a', 20);
  const firstVia = top.findIndex((h) => h.via);
  const lastPlain = top.map((h) => !h.via).lastIndexOf(true);
  if (firstVia !== -1 && firstVia < lastPlain) {
    searchFails.push(`${lang}: 搭配排到了词头前面（第 ${firstVia + 1} vs 第 ${lastPlain + 1}）`);
  }

  for (const row of sample(lang, svc, { all })) {
    pages.push(row);
    bucket.set(`${lang} ${row[3]}`, (bucket.get(`${lang} ${row[3]}`) ?? 0) + 1);
  }

  // 2026-12-14：多异体目标的词条在短语取样里几乎碰不到（它们是缩写/异体条目），
  //   不给它们样本，`多个异体目标之间没有分隔符` 这条断言就会**永远绿**。
  //   这里单独按形状补 6 个词上页。
  for (const r of all(`SELECT d.word AS w FROM sense_relation r
        JOIN sense s ON s.id = r.sense_id JOIN dict d ON d.id = s.word_id
       WHERE r.kind = 'alt_of' AND r.sense_id IS NOT NULL
       GROUP BY r.sense_id HAVING COUNT(*) > 1 LIMIT 6`)) {
    const e = svc.getEntry(String(r.w));
    if (e) pages.push([`${lang} ${r.w}`, e, render(lang, e), 'kaikki']);
  }

  // ── D 组取样：**按形状取**（随机取会整类碰不到）──
  //    ① 普通多词短语 ② 挂在多个词条下的 ③ 只有一个词的 ④ 有原文释义的（只有 it 有）
  const svcD = svc as SvcD;
  headwordFails.push(...checkHeadwordFlag(lang, svcD, all));
  // 2026-12-11：详情页只对**可见**行成立（hidden=1 按 B41 返回 null）。
  const hv = hasHidden ? " AND COALESCE(c.hidden,0)=0" : "";
  const shapes: Array<[string, string]> = [
    ['普通', `SELECT c.text AS t FROM phrase c
        WHERE instr(c.text,' ')>0 ${hv}
          -- 2026-12-30：去掉 COLLATE NOCASE —— 它让 dict 97.7 万行全表扫 × 每行短语（ru 进闸后
          -- 这条取样 SQL 跑了几分钟）。精确词头命中照样排除；大小写不同的短语若被选中，
          -- 下面 if (d.headword) continue 会跳过（只影响取样，不影响断言）。
          AND NOT EXISTS(SELECT 1 FROM dict d WHERE ${dm}) LIMIT 14`],
    ['多所属', `SELECT c.text AS t FROM phrase c
        WHERE 1=1 ${hv} AND NOT EXISTS(SELECT 1 FROM dict d WHERE ${dm})
        GROUP BY c.text HAVING COUNT(DISTINCT c.word_id)>1 LIMIT 8`],
    ['单词', `SELECT c.text AS t FROM phrase c WHERE instr(c.text,' ')=0 ${hv} LIMIT 6`],
    ['有原文释义', `SELECT c.text AS t FROM phrase c JOIN phrase_gloss g
        ON g.phrase_id=c.id AND g.lang='${lang}' WHERE 1=1 ${hv} LIMIT 6`],
  ];
  for (const [shape, sql] of shapes) {
    for (const r of all(sql)) {
      const d = svcD.getPhrase!(String(r.t));
      // 🔴 本身是词头的走不到这一页（前端直接跳真词条），拿它当用例就是测了个不存在的路径。
      if (!d || d.headword) continue;
      details.push([`${lang} ${d.text}`, d, renderDetail(d)]);
      dbucket.set(`${lang} ${shape}`, (dbucket.get(`${lang} ${shape}`) ?? 0) + 1);
    }
  }
}

// 🔴 2026-12-14：页面取样元组的第一个字段必须带语言前缀 —— 检查循环拿
//    `w.split(' ')[0]` 当 lang 去查 TABLE_VIEW。第一版没带前缀，于是
//    `TABLE_VIEW['oiseau']` 是 undefined ⇒ **所有 tableOnly 断言被静默跳过**，
//    而 es/it/fr 的词条页当时根本没转发 onPhrase（文字点不进详情）也照样全绿。
//    ⇒ 把「取样键是否语言代码」本身做成断言。
{
  const pageLangs = new Set(pages.map(([w]) => w.split(' ')[0]));
  const bad = [...pageLangs].filter((l) => !(LANGS as readonly string[]).includes(l));
  if (bad.length) labelFails.push(`页面取样键不是语言代码：${bad.join('、')}`);
}

// 2026-12-14：每组默认最多 5 条（用户定），展开规则照例句。
//   渲染闸平时用 `expandAll()` 看全量 —— 那会把默认折叠整个盖住，
//   所以这里**临时关掉 expandAll 再渲一遍**，按组分段数 `.phrase-item`。
{
  const g = globalThis as { __EXPAND_ALL__?: boolean };
  const prev = g.__EXPAND_ALL__;
  const bad: string[] = [];
  g.__EXPAND_ALL__ = false;
  for (const [w, e] of pages) {
    const lang = w.split(' ')[0] as Lang;
    if (!(LANGS as readonly string[]).includes(lang)) continue;
    const h = render(lang, e);
    h.split('class="phrase-group-label"').slice(1).forEach((seg, i) => {
      const n = (seg.match(/class="phrase-item"/g) ?? []).length;
      if (n > 5) bad.push(`${w} 第 ${i + 1} 组 ${n} 条`);
    });
  }
  g.__EXPAND_ALL__ = prev;
  if (bad.length) labelFails.push(`分组默认超过 5 条：${bad.slice(0, 3).join('；')}`);
}

console.log('═══ 契约闸（搭配层）：出处标记 + 反查搜索 ═══\n');
console.log(`  取样 ${pages.length} 个词（按来源形状取，不是随机）：\n`
  + [...bucket].map(([k, v]) => `    ${k.padEnd(12)} ${v}`).join('\n') + '\n');

let red = 0;
const siteFails = checkSelectWordCallSites();
for (const [name, arr] of [['🔴 出处值没有中文名 / 没有出处', labelFails],
                           ['🔴 反查搜索不通', searchFails],
                           ['🔴 有 selectWord 调用点直接用了 .word（落点会是短语，右边必空白）',
                            siteFails],
                           ['🔴 首页的渲染条件漏了某种落点（欢迎页会跟详情叠在一起）',
                            checkEmptyStateGuard()]] as const) {
  if (arr.length === 0) { console.log(`   ✅ ${name.replace('🔴 ', '')}`); continue; }
  red++;
  console.log(`   ${name}  ${arr.length} 条`);
  for (const x of arr.slice(0, 6)) console.log(`        ${x}`);
}

const fails = new Map<string, string[]>();
const counts = new Map<string, number>();
for (const [w, e, html, kind] of pages) {
  const lang = w.split(' ')[0] as Lang;
  for (const c of CHECKS) {
    if (c.tableOnly && !TABLE_VIEW[lang]) continue;
    const why = c.hit(e, html, kind);
    if (why) {
      const a = fails.get(c.name) ?? [];
      if (a.length < 4) a.push(`${w}：${why}`);
      fails.set(c.name, a);
      counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    }
  }
}
for (const c of CHECKS) {
  const arr = fails.get(c.name);
  if (!arr) { console.log(`   ✅ ${c.name.replace('🔴 ', '')}`); continue; }
  red++;
  console.log(`   ${c.name}  ${counts.get(c.name)} 条`);
  for (const x of arr) console.log(`        ${x}`);
}
// ── D 组报告：搭配详情页 ──
console.log(`\n  搭配详情页取样 ${details.length} 条：\n`
  + [...dbucket].map(([k, v]) => `    ${k.padEnd(16)} ${v}`).join('\n'));
if (headwordFails.length === 0) {
  console.log('   ✅ headword 标志与「短语是不是词头」一致');
} else {
  red++;
  console.log(`   🔴 headword 标志判错  ${headwordFails.length} 条`);
  for (const x of headwordFails.slice(0, 6)) console.log(`        ${x}`);
}
const dfails = new Map<string, string[]>();
for (const [name, d, html] of details) {
  for (const c of DCHECKS) {
    const why = c.hit(d, html);
    if (why) {
      const a = dfails.get(c.name) ?? [];
      if (a.length < 4) a.push(`${name}：${why}`);
      dfails.set(c.name, a);
    }
  }
}
for (const c of DCHECKS) {
  const arr = dfails.get(c.name);
  if (!arr) { console.log(`   ✅ ${c.name.replace('🔴 ', '')}`); continue; }
  red++;
  console.log(`   ${c.name}`);
  for (const x of arr) console.log(`        ${x}`);
}

console.log(red ? `\n🔴 ${red} 条红`
  : `\n✅ 全部通过（${CHECKS.length + DCHECKS.length + 5} 条断言，`
    + `${pages.length} 个词 + ${details.length} 条搭配详情页）`);

if (mutate) {
  console.log(`\n═══ 变异：${MUTS.length} 种缺陷各造一次 ═══\n`);
  const covered = new Set<string>();
  let dead = 0;
  for (const [mname, f] of MUTS) {
    const got = new Set<string>();
    let hits = 0;
    for (const [, e, html, kind] of pages) {
      let bad: string;
      try { bad = f(html, e); } catch { continue; }
      if (bad === html) continue;          // 这个词身上造不出这种缺陷，跳过
      for (const c of CHECKS) if (c.hit(e, bad, kind)) { got.add(c.name); hits++; }
    }
    if (got.size === 0) { dead++; console.log(`   🔴 ${mname}  —— 没有任何断言逮到它`); }
    else {
      for (const g of got) covered.add(g);
      console.log(`   ✅ ${mname}  → ${[...got].map((x) => x.slice(2, 14)).join('／')}`
        + `（${hits} 次命中）`);
    }
  }
  console.log(`\n═══ 变异（搭配详情页）：${DMUTS.length} 种缺陷各造一次 ═══\n`);
  const dcovered = new Set<string>();
  for (const [mname, f] of DMUTS) {
    const got = new Set<string>();
    let hits = 0;
    for (const [, d, html] of details) {
      let bad: string;
      try { bad = f(html); } catch { continue; }
      if (bad === html) continue;
      for (const c of DCHECKS) if (c.hit(d, bad)) { got.add(c.name); hits++; }
    }
    if (got.size === 0) { dead++; console.log(`   🔴 ${mname}  —— 没有任何断言逮到它`); }
    else {
      for (const g of got) dcovered.add(g);
      console.log(`   ✅ ${mname}  → ${[...got].map((x) => x.slice(2, 16)).join('／')}`
        + `（${hits} 次命中）`);
    }
  }
  for (const x of DCHECKS.map((c) => c.name).filter((y) => !dcovered.has(y))) {
    dead++;
    console.log(`   🔴 没有变异能打红：${x}`);
  }

  const naked = CHECKS.map((c) => c.name).filter((x) => !covered.has(x));
  console.log(`\n   变异 ${MUTS.length - dead}/${MUTS.length} 有效`
    + ` ｜ 断言 ${CHECKS.length - naked.length}/${CHECKS.length} 有变异守着`);
  // 🔴 「一条谁都打不红的断言」与「一个谁都逮不到的变异」是同一个病，两边都要报。
  for (const x of naked) console.log(`   🔴 没有变异能打红：${x}`);
  process.exit(dead || naked.length ? 1 : 0);
}
process.exit(red ? 1 : 0);
