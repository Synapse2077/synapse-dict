/**
 * 英语展示层契约闸：把真实数据喂进 React 组件、渲染成 HTML，再断言。2026-09-09（阶段 8）。
 *
 * ═══ 为什么数据层的回归闸不够 ═══
 * `en/tests/test_no_regression.py` 的 E 组一共三条，两条 grep `english.ts` 的源码
 * （「有没有写 `FROM audio`」）、一条查库。那只能证明**代码里写了**，
 * 证明不了**渲染出来有**。这两件事差着一个组件。
 *
 * 🔴🔴 **建这道闸的直接原因**：2026-09-09 用户看页面时点出
 *      「es 的释义先按名词/动词分类，英语不是这样」。查下来 en 一次带出**四个**缺陷：
 *        ① 释义不按词性分组（es/it/fr/pt/de 五门全有 `pos-group`，en 漏抄）
 *        ② 分组标题印的是原码 `n`（共用的 `posLabel()` 26 种取值一个不缺，没调用）
 *        ③ 英文定义那行没有语种徽标（fr 2026-08-29 修过同一个，en/de 没跟上）
 *        ④ 无词性的组不说话，`giffen` 的「低质商品」跟在「专名」后面被读成人名
 *      —— **当天 en 的六道闸没有一条会响**，因为它们全都读库，照不到 HTML。
 *      ⇒ 本闸存在的意义是「**下次没人会再靠肉眼看页面发现这些**」
 *        （`[[lesson-must-become-mechanism]]`：交付物是一道会自己响的闸）。
 *
 * ⇒ 本闸的每一条都断言 **HTML 里有没有**，不是数据库里有没有。
 *
 * ═══ en 独有、别的语种的闸够不到的四条 ═══
 *   ① **老词典层 242 万词已经拆成义项级**（`sense_src.src='ecdict'`，2,766,843 条），
 *      其中只有 14.95% 带词性 ⇒ **223 万条义项 `pos` 为空**，是别的语种没有的量级。
 *      「无词性的组不许无标题地跟在别的组后面」这条断言只有 en 需要（es 73 词、it 1,455 词）。
 *   ② **`topic` 桶按来源分**：kaikki 是上千种英文 slug（有意不显示），
 *      老词典层是中文短码（`计`／`医`／`化`，**必须显示**）。两个方向都要守。
 *   ③ **ECDICT 尺子（考纲/柯林斯/牛津）只当内部尺子，不上页面** ——
 *      B33（2026-11-13／11-17 用户两次定）：经 ECDICT 转手、源自别家的专有词表，
 *      数据留在库里，页面一个字都不印。C1/C2 是**反向断言**（印出来就红）。
 *   ④ **书证出处必须在引文前面** —— 2026-09-09 外审三次独立读错才改的顺序，
 *      而**数据完全正确、闸永远绿**：`ref` 挂在对的那条例句上，错的只是先后。
 *
 * ═══ 用法（仓库根目录）═══
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-en.tsx
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-en.tsx --limit 420
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-en.tsx --mutate
 *
 * ⚠️ `--tsconfig` 不能省：仓库根目录没有 tsconfig.json，tsx 找不到 jsx: "react-jsx"。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import {
  enSenseTopics, EN_EXAMPLE_TAG_LABELS, EN_RELATION_LABELS, enRelationRank,
  enIsPlaceholderGloss, enSenseIsReadable, splitEnLegacyPos,
} from '@synapse-dict/dict-labels';
import { EnglishEntryView, splitColloc, normCollocSlash, capAudios, HUMAN_AUDIO_ENABLED, EN_REGION_LOCALE } from './App';

const svc = getService('en') as unknown as {
  getEntry(w: string): unknown;
  db: { prepare(s: string): { all(...a: unknown[]): unknown[] } };
};
const db = svc.db;
type Entry = Record<string, any>;
type Check = { name: string; hit: (e: Entry, html: string) => string | null };

function render(entry: Entry): string {
  return renderToStaticMarkup(createElement(EnglishEntryView, {
    entry: entry as never, speakLocale: 'en-US', onWord: () => {}, speak: () => {},
  } as never));
}

// 🔴 比对两边必须**同样归一**，否则断言在报自己的 bug（pt 那轮踩过：
//    例句中文里的 `&` 在 HTML 里是 `&amp;`、换行被压成空格 ⇒ `includes(原文)` 必然找不到）。
const norm = (x: string) => x
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();
const text = (h: string) => norm(h.replace(/<[^>]*>/g, ' '));
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;

/** 页面上所有 `.badge tag` 的文字 —— 义项标签、考纲标签都走这个类名。 */
// 🔴 2026-10-29（B13）：学科标签印成 `class="badge tag topic"`（App.tsx 给它单配样式），原来这里只认
//    `class="badge tag"` ⇒ F4 **一个学科标签都看不见**：「老词典层的没印」那一半红了一个多月（43 条全是假红，
//    页面上明明印着「化」），「kaikki 英文 slug 印出来了」那一半**从来逮不到任何东西**。
const badges = (h: string) =>
  [...h.matchAll(/<span class="badge tag(?: topic)?">([^<]*)<\/span>/g)].map((m) => norm(m[1]));

const CHECKS: Check[] = [
  // ───────────────── A. 释义区 ─────────────────
  {
    // ⚠️ 条件问的是「**有没有中文**」不是「有没有义项」—— en 有 3,360 条指针义项
    //    本来就没有中文（`oneself` 那批），拿「有义项」当前提会造出一批假红。
    name: '🔴 A1 有中文的义项，整块释义却不渲染（is_lemma 挡住 12 万词形那个形状）',
    // 2026-12-01：占位符不算中文（`paternate` 那 10 个词条）。
    hit: (e, h) => (e.senses.some((s: Entry) => s.zh && !enIsPlaceholderGloss(s.zh))
      && !/class="sense-zh"/.test(h))
      ? `${e.senses.length} 条义项里有中文，HTML 里一条 .sense-zh 都没有` : null,
  },
  {
    // ⭐ 上一条只问「有没有」，这一条问「**几条就该有几条**」——
    //    少一条（被某个 filter 悄悄吃掉）也红。
    // ⚠️ `.sense-zh` 现在也承载「只有标签没有中文」的那一行（徽标要跟中文同行），
    //    所以 got 只能 **≥** want，不能相等断言。
    name: '🔴 A2 有中文的义项条数与渲染出来的对不上',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.zh && !enIsPlaceholderGloss(s.zh)).length;
      const got = count(h, /class="sense-zh"/g);
      return want > 0 && got < want ? `有中文的义项 ${want}，渲染 ${got}` : null;
    },
  },
  {
    // it 2026-08-16 那个形状：意语原文导了 89,531 条、接口一直在返回，
    // **组件那一行漏了写**，用户问了才发现。
    name: '🔴 A3 英文定义条数与渲染出来的对不上（it 漏 89,531 条那个形状）',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.en).length;
      const got = count(h, /<div class="sense-src[^"]*" lang="en">/g);
      return want > 0 && got < want ? `有英文定义的义项 ${want}，渲染 ${got}` : null;
    },
  },
  {
    // 🔴 A3 只问「渲染出来没有」，答案一直是"有"，所以它**在构造上看不见这个缺陷**。
    //    这一条问的是不同的问题：**渲染出来的那行，认不认得出是哪种语言**。
    //    fr 2026-08-29 已有同条；en 是第三次同形状。
    name: '🔴 A4 源语言行必须带认得出的语种徽标（EN）',
    hit: (_e, h) => {
      const rows = [...h.matchAll(
        /<div class="sense-src[^"]*" lang="(\w+)">(?:<span class="sense-src-lang">(\w+)<\/span>)?/g)];
      const bare = rows.filter((m) => !m[2]);
      if (bare.length) return `${bare.length} 行源语言没有语种徽标（lang=${bare[0][1]}）`;
      const wrong = rows.filter((m) => m[2] !== m[1].toUpperCase());
      return wrong.length
        ? `语种徽标与 lang 不符：lang=${wrong[0][1]} 徽标=${wrong[0][2]}` : null;
    },
  },
  {
    // 🔴 缺陷①：整块不分组。`butterfly` 曾连印 8 个 `n`。
    name: '🔴 A5 有词性的义项，页面却一个词性分组标题都没有',
    hit: (e, h) => {
      // 2026-12-01：只剩占位符的义项不算可读义项，不要求它有词性分组标题。
      const posed = new Set(e.senses.filter(enSenseIsReadable)
        .map((s: Entry) => s.pos).filter(Boolean));
      return posed.size > 0 && !/class="pos-group-label/.test(h)
        ? `${posed.size} 种词性，HTML 里一个 .pos-group-label 都没有` : null;
    },
  },
  {
    // 🔴 缺陷②：标题印原码。共用的 `posLabel()`（`dict-labels` 的 `POS_LABELS`）
    //    对 en 的 26 种 pos 取值**一个不缺**，所以任何全小写 ASCII 的标题都是没调用它。
    name: '🔴 A6 词性分组标题印的是原码，不是中文',
    hit: (_e, h) => {
      const raw = [...h.matchAll(/<div class="pos-group-label[^"]*">([^<]*)<\/div>/g)]
        .map((m) => m[1]).filter((l) => /^[a-z_/]+$/.test(l));
      return raw.length ? `${raw.length} 个分组标题是原码，例：${raw[0]}` : null;
    },
  },
  {
    // 🔴🔴 缺陷④，**en 独有的量级**：223 万条义项 `pos` 为空。
    //    `giffen` = 「专名 ─ 吉芬」+ 无标题的「低质商品」，读者顺着上一个标题读，
    //    「低质商品」（经济学的吉芬商品）就成了人名。
    //    ⚠️ 这正是同一天在**数据层**修掉的「专名标记传播」（EN_PLAN §15.3）——
    //       展示层不说话就会把它原样重造一遍。
    //    ⚠️ 唯一一组时不要标题：老词典层绝大多数词是这样，
    //       给两百多万条统一印「未标注词性」是加噪声不是加信息 ⇒ 前提里排除。
    name: '🔴 A7 无词性的组无标题地跟在别的组后面（词性会被读成蔓延的）',
    hit: (_e, h) => {
      // 🔴🔴 **2026-09-14 第二次被同一个形状咬，这次换判据，不再往正则里加豁免。**
      //    历史：2026-09-12 词源标题插进 `pos-group` 与词性标题之间，正则要求两者紧挨
      //    ⇒ 65 个词全报"没有标题"，当时的修法是在正则里加一个可选的 `etym-label`。
      //    2026-09-14 词源**正文**又插进来一个 `etym-text` div ⇒ 同样的假红又来一遍
      //    （`docs/PITFALLS.md` 48：改了版式，闸里写死的那份规则当场报假红）。
      //    ⇒ 症结是**判据在描述"标记的排列顺序"，而它要描述的是"这一组有没有标题"**。
      //      排列顺序会一直变，那件事不会。改成：按 `pos-group` 切块，
      //      **块内有没有词性标题** —— 中间插多少东西都不影响。
      //      （`[[criteria-from-meaning-not-form]]`：判据不许用形式代理。）
      const chunks = h.split('<div class="pos-group">').slice(1);
      if (chunks.length <= 1) return null;
      const bare = chunks.filter((c) => !/<div class="pos-group-label/.test(c));
      return bare.length
        ? `${chunks.length} 组里有 ${bare.length} 组没有标题，读者会顺着上一组的词性读下去`
        : null;
    },
  },

  // ───────────────── B. 老词典层兜底 ─────────────────
  {
    // 🔴🔴 `oneself`（freq_rank 7,598）那个形状：三个各自正确的决定合成一个洞 ——
    //    有 1 条义项、但那是没有中文的指针义项 ⇒ 旧判据「有没有义项」把它挡在兜底之外，
    //    而 ECDICT 的「pron. 自己, 亲自」在库里 `published=1`、回归闸 F1 报 0。
    //    **库里查得到、页面上一个中文都没有。**
    name: '🔴 B1 一个中文都没有的词，老词典层的中文没到达读者（oneself 那个形状）',
    hit: (e, h) => {
      // 2026-12-02（用户定）：**有 kaikki 数据就不许用 ECDICT** ——
      //   这批页面上的中文由 model:def / 指针模板负责，兜底只在「完全没有 kaikki」时生效。
      if (e.senses.some((s: Entry) => s.en)) return null;
      if (e.senses.some((s: Entry) => s.zh && !enIsPlaceholderGloss(s.zh))) return null;
      if (!e.legacy || enIsPlaceholderGloss(e.legacy.text)) return null;
      // 行首词性缩写会渲染成中文标签（`n.` → 名词），断言用**标签后面的正文**。
      const first = norm(splitEnLegacyPos(e.legacy.text.split('\n')[0]).rest).slice(0, 20);
      return first && !text(h).includes(first)
        ? `义项无中文、legacy 有「${first}…」，页面上找不到` : null;
    },
  },
  {
    // ⭐ 反方向：义项已经有中文、或已经有 kaikki 英文定义，就不该再整块印一遍老词典层。
    //    · 已有中文：同一个词两块中文并排（es 2026-08-07 就这么并起来的）；
    //    · 已有 kaikki（2026-12-02 用户定）：中文应由 model:def / 指针模板负责，
    //      ECDICT 只在「完全没有 kaikki 数据」时兜底。
    name: '🔴 B2 已有中文或已有 kaikki 定义，却又整块印了一遍老词典层原文',
    hit: (e, h) => {
      const hasZh = e.senses.some((s: Entry) => s.zh && !enIsPlaceholderGloss(s.zh));
      const hasKaikki = e.senses.some((s: Entry) => !!s.en);
      if (!hasZh && !hasKaikki) return null;
      return /<h3>中文释义<\/h3>|class="sense-detail[^"]*"/.test(h)
        ? '义项已有中文/kaikki，页面上还印了老词典层兜底区' : null;
    },
  },

  // ───────────────── C. 尺子（en 独有资产）─────────────────
  {
    // 🔴 B33（2026-11-17 用户定，**断言翻面**）：原来锁「有考纲就必须印」，现在锁「页面不印」。
    //    考纲标签（中考/高考/四级/六级/考研/托福/雅思/GRE）经 ECDICT 转手、只有英语有，
    //    与柯林斯星级／Oxford 3000 同一个理由。用户定的范围是**只不显示**：
    //    库和接口照旧带 `exam_tag`（内部尺子），这条只管页面。
    //    ⚠️ 只认「标签形状」，不认裸词 ——「考研」这类词也可能出现在释义正文里，
    //       那是内容不是标记（与 C2 同一条判据纪律）。
    //    取样专挑库里 `exam_tag IS NOT NULL` 的词（见下「考纲/柯林斯尺子」）⇒ 不在空集上绿。
    name: '🔴 C1 页面印出考纲标签（B33）',
    hit: (_e, h) => {
      const m = h.match(/<span class="badge tag">\s*(中考|高考|四级|六级|考研|托福|雅思|GRE)\s*<\/span>/);
      return m ? `页面上有「${m[0]}」` : null;
    },
  },
  {
    // 🔴 B33（2026-11-13 用户定，**断言翻面**）：原来锁「有星级就必须印」，现在锁「页面上不印」。
    //    柯林斯星级／Oxford 3000 经 ECDICT 转手、源自两家的专有词表，名字是商标。
    //    用户定的范围是**只不显示**：库和接口照旧带这两个字段（内部尺子），这条只管页面。
    //    取样专挑库里 `collins IS NOT NULL` 的词（见下「考纲/柯林斯尺子」）⇒ 这条不是在空集上绿。
    name: '🔴 C2 页面上印出柯林斯星级／Oxford 3000（B33）',
    hit: (_e, h) => {
      // 只认那两样标记本身：裸词「Collins」会出现在正文（draw/run/word 页 5 条），那是内容不是标记。
      const m = h.match(/collins-stars|badge oxford|Oxford 3000|Collins \d 星|[★☆]/);
      return m ? `页面上有「${m[0]}」` : null;
    },
  },

  // ───────────────── D. 音标 / 录音 ─────────────────
  {
    name: '🔴 D1 音标没渲染',
    hit: (e, h) => (e.readings.length > 0 && !text(h).includes(e.readings[0].ipa))
      ? `主读音 /${e.readings[0].ipa}/ 不在页面上` : null,
  },
  {
    // §16.7①（2026-11-02）：每个地区**做成可点按钮的那一条**必须是主读音（源头列在第一位的那条，`is_primary`）。
    //    原来按 IPA 字母序排，`curious` 英式可点的是边缘转写 `/ˈkjɵːɹɪjəs/`，源头首选的 `/ˈkjʊə.ɹi.əs/` 排在后面。
    //    主读音从库里独立取（不读服务给的顺序），在 HTML 里找可点按钮（`button.phonetic-btn`，不是 `.phonetic-alt`）。
    name: '🔴 D4 主读音不是可点的那一条（地区内顺序回到 IPA 字母序）',
    hit: (e, h) => {
      // 🔴 2026-11-30：**只对「这个地区自己有语音包」的读音断言**。
      //    组件现在对未标注地区、以及没有独立语音的地区（gb-sct / gb-wls）不给按钮
      //    （`EN_REGION_LOCALE` 有意不收它们，见组件注释）—— 那不是顺序错，是设计。
      //    ⚠️ 地区表 import 自 App，不在这里另抄一份，否则两边迟早漂开。
      const rows = db.prepare(
        'SELECT DISTINCT p.ipa, p.region FROM pronunciation p JOIN dict d ON d.id = p.word_id WHERE d.word = ? AND p.is_primary = 1',
      ).all(e.word) as { ipa: string; region: string | null }[];
      const prim = rows.filter((r) => !!r.region && !!EN_REGION_LOCALE[r.region]).map((r) => r.ipa);
      // 🔴 2026-11-25：定界符按 notation —— 窄式是 `[...]`、音位是 `/.../`。
      //    旧正则只认斜杠，把窄式主读音误判成「没印成按钮」。
      const btn = new Set([...h.matchAll(/<button class="phonetic-btn"[\s\S]*?class="phonetic-value">(?:\/|\[)([^<\]]*)(?:\/|\])/g)]
        .map((m) => m[1]));
      const miss = prim.filter((ipa) => !btn.has(ipa));
      return miss.length ? `主读音 ${miss.slice(0, 3).map((x) => `/${x}/`).join(' ')} 没有印成可点按钮` : null;
    },
  },
  {
    // fr 那次 39 万条录音一个用户看不见（`french.ts` 里 `FROM audio` 出现 0 次）。
    // 🔴 2026-09-10 判据跟着组件换：en 从页尾裸 `<audio controls>` 换成共用的
    //    `HumanAudioRow`（内联按钮 `.audio-chip`，播放走 JS `new Audio()`，
    //    **HTML 里根本没有 `<audio>` 标签**）⇒ 旧判据当场恒红。
    //    ⚠️ 期望条数用共用件自己的 `capAudios`（每地区 ≤2、总数 ≤6），
    //       **不在这里另写一份限量规则** —— 两边各写一版，闸迟早与实现漂开。
    name: '🔴 D2 有录音却没渲染',
    hit: (e, h) => {
      const want = capAudios(e.audio as Array<{ url: string | null; region?: string | null }>).length;
      const got = count(h, /class="audio-chip"/g);
      // 🔴 2026-11-26：总开关关着时这条**翻面**成「一个都不许有」，不是跳过。
      //    （`[[permanently-red-gate-masks-real-reds]]`：跳过就是永远绿的假闸。）
      if (!HUMAN_AUDIO_ENABLED) {
        return got === 0 ? null : `真人录音开关已关，页面却还渲染了 ${got} 个播放按钮`;
      }
      return want > 0 && got < want ? `可渲染录音 ${want} 条，页面只有 ${got} 个` : null;
    },
  },
  {
    // ⭐ 「英美同拼不同读」是 en 的核心价值之一，只印一个等于抹掉一半。
    name: '🔴 D3 多读音只渲染了一个（读者看不到另一读）',
    hit: (e, h) => {
      // 🔴 2026-11-25：**同一种记法、只差音节分隔点 `.` 的算同一组读音。**
      //    英式 `/ˈmiː.nɪŋ/`（源头）与 `/ˈmiːnɪŋ/`（自产 en-selfgen）读者不需要看两遍；
      //    组件按 `notation + 去点 IPA` 归组。闸的期望值也按同一个归组算 ——
      //    不这么改，合并本身会被判成「少印了一个读音」。
      //    不同记法（phonemic / narrow）或真的不同音素仍是不同组，少印照样红。
      const groups = new Map<string, string[]>();
      for (const r of e.readings as Array<{ ipa: string; notation: string }>) {
        const k = `${r.notation}\u0000${r.ipa.replace(/\./g, '')}`;
        const a = groups.get(k);
        if (a) a.push(r.ipa); else groups.set(k, [r.ipa]);
      }
      if (groups.size < 2) return null;
      const t = text(h);
      // 折叠成「X另有 N 种记法」的算渲染到了（组件有意折叠）；
      // 一条这样的提示都没有，才说明真的只印了一个。
      if (/\d+\s*种记法/.test(t)) return null;
      const miss = [...groups.values()].filter((ipas) => !ipas.some((ipa) => t.includes(ipa)));
      return miss.length
        ? `${groups.size} 组读音，页面缺 ${miss.length} 组（如 /${miss[0][0]}/）`
        : null;
    },
  },

  // ───────────────── E. 例句 ─────────────────
  {
    name: '🔴 E1 例句没渲染',
    hit: (e, h) => {
      // 🔴 2026-12-01：**期望值从库里查**，不用服务层返回的 `e.senses[].examples`。
      //    今天踩过一次：服务层把 `sense_id` 改名后构造处没跟，所有例句挂到 undefined 键上，
      //    服务层返回 0 条 ⇒ `want = 0` ⇒ 这条闸直接跳过、报绿，而页面上例句和搭配全没了。
      //    闸锚在「源头有多少条」，才能在数据丢了的时候响。
      const want = (db.prepare(
        'SELECT COUNT(*) AS c FROM example WHERE word = ? AND hidden = 0',
      ).all(e.word) as Array<{ c: number }>)[0].c;
      // 🔴 2026-09-10 类名跟着组件换：`.example-chip` 原来是**首页药丸按钮**的样式，
      //    en 的书证错用了它，已改成共用的 `.sense-example` + `.ex-en`。
      // 2026-11-30：搭配类例句（`collocation`）已拆到独立的「搭配 / 固定短语」区块，
      //   渲染成 `.colloc-text`。全是搭配的词（如 `637`、`%`）义项里没有 `.ex-en`，
      //   但它们确实到达了读者 ⇒ 两种类名任一存在都算渲染过。
      return want > 0 && !/class="ex-en"/.test(h) && !/class="colloc-text(?:\s|")/.test(h)
        ? `${want} 条例句，HTML 里一条 .ex-en / .colloc-text 都没有` : null;
    },
  },
  {
    name: '🔴 E2 例句有中文却没渲染出来',
    hit: (e, h) => {
      const t = text(h);
      for (const s of e.senses) {
        // 🔴 2026-09-10 不再折叠（用户：「不要擅自折叠信息」）⇒ 全部都该渲染
        for (const x of s.examples) {
          if (!x.zh) continue;
          // 2026-11-30：搭配类的中文可能被展示层按分号拆成多段 —— **每段都要在页面上**。
          //   查整串会误报（拆开后中间那句分号不在同一位置）。
          const parts = norm(x.zh).split(/[；;，、]/).map((p) => p.trim()).filter(Boolean);
          const miss = parts.filter((p) => !t.includes(p.slice(0, 12)));
          if (miss.length) {
            return `例句「${norm(x.text).slice(0, 24)}…」的中文没渲染`;
          }
        }
      }
      return null;
    },
  },
  {
    // 🔴🔴 **出处在前、引文在后**（2026-09-09 外审改）。外审**三次独立读错**，
    //    都判成「出处混在例句前/顺序混乱/张冠李戴」，因为读者无从判断
    //    那行出处属于上一条还是下一条。维基词典自己的体例也是出处引出引文。
    //    ⭐ 这是**只有渲染成品才发现得了**的缺陷：数据完全正确、`ref` 挂在对的那条上，
    //      任何数据层的闸都永远是绿的 —— 它错的只是**先后**。
    // 🔴 2026-11-30（用户定，第二次翻面）：出处**排在引文/译文之后**，用长破折号引出。
    //    之前退回一次，用户看过实际效果后决定采用「出处当脚注」的顺序 ⇒ 判据翻面：
    //    **出处跑到引文前面**才算红。
    name: '🔴 E3 出处排在引文前面（读者分不清它属于谁）',
    hit: (_e, h) => {
      // 🔴 2026-09-10：原来写死 `<li>`，而例句改用 `.sense-example` 之后是
      //    `<li class="sense-example">` ⇒ **这条闸从那一刻起再也看不见任何东西**，
      //    正常跑绿、变异也绿。`<li[^>]*>` 才是它真正要匹配的东西。
      //    ⭐ 逮到它的不是断言本身，是**「断言 N/N 有变异守着」那个反向统计**。
      for (const li of h.matchAll(/<li[^>]*>((?:(?!<\/li>)[\s\S])*)<\/li>/g)) {
        const s = li[1];
        const iRef = s.indexOf('<div class="ex-ref">');
        const iEx = s.indexOf('<div class="ex-en"');
        if (iRef >= 0 && iEx >= 0 && iRef < iEx) {
          return `出处排在引文前面：${norm(s.slice(iEx, iEx + 60).replace(/<[^>]*>/g, ' '))}…`;
        }
      }
      return null;
    },
  },
  {
    // `hide_non_examples.py` 藏起来的三族（维护提示 / 占位符 / 关系数据错放）
    // 一条都不许回到页面上。服务层 `WHERE e.hidden = 0` 一旦被改坏，这条会红。
    // B31（2026-11-07）：源头例句标签（搭配…）。按**块**对（fr 同款）：每个 `ex-en` 块剥掉 chip 后的原句
    //    ↔ 接口里同一句的 tags，chip 必须逐个一致。整页找字会被短搭配「包含」误判。
    name: '🔴 E5 例句块的标签胶囊与该句源头标签不一致（B31）',
    hit: (e, h) => {
      const exs = e.senses.flatMap((s: Entry) => s.examples) as Array<{ text: string; tags: string | null }>;
      const nolab = exs.flatMap((x) => (x.tags ?? '').split('|').filter((k) => k && !EN_EXAMPLE_TAG_LABELS[k]));
      if (nolab.length) return `例句标签键没有中文名：${[...new Set(nolab)].join('、')}`;
      for (const m of h.matchAll(/<div class="ex-en" lang="en">([\s\S]*?)<\/div>/g)) {
        const chips = [...m[1].matchAll(/<span class="ex-chip">([^<]*)<\/span>/g)].map((c) => c[1]);
        const body = text(m[1].replace(/<span class="ex-chip">[^<]*<\/span>/g, ''));
        const x = exs.find((y) => norm(y.text) === body);
        const want = (x?.tags ?? '').split('|').filter(Boolean).map((k) => EN_EXAMPLE_TAG_LABELS[k]);
        if (chips.join('|') !== want.join('|')) {
          return `「${body.slice(0, 30)}」印了 [${chips.join('、')}]，应为 [${want.join('、')}]`;
        }
      }
      return null;
    },
  },
  {
    name: '🔴 E4 藏起来的例句漏到了页面上',
    hit: (e, h) => {
      const rows = db.prepare(
        `SELECT e.text FROM example e JOIN sense s ON s.id=e.sense_id
          WHERE s.word_id = ? AND e.hidden = 1 LIMIT 20`).all(e.id) as Array<{ text: string }>;
      const t = text(h);
      const leak = rows.find((r) => r.text.length > 15 && t.includes(norm(r.text).slice(0, 24)));
      return leak ? `隐藏例句出现在页面上：${norm(leak.text).slice(0, 40)}…` : null;
    },
  },

  // ───────────────── F. 关系 / 变形 / 标签 ─────────────────
  {
    // 🔴 **12.1% 的可见关系挂在词条级**（`sense_id IS NULL`，109,195 条）。
    //    只渲染义项级会让它们一条都到不了读者。
    name: '🔴 F1 词条级关系没渲染（12.1% 的可见关系在这里）',
    hit: (e, h) => (e.relations.length > 0 && !/class="rel-row[^"]*"/.test(h))
      ? `${e.relations.length} 组词条级关系，HTML 里没有 .rel-row` : null,
  },
  {
    // 2026-12-01（用户定）：词条级关系组固定顺序（近义/反义在前）。
    //   服务层按源头顺序返回，`prostitute` 原来近义词排在最后。
    //   ⚠️ 只查词条级那一段（`<h3>词汇关系</h3>` 到 `</section>`），
    //      义项级的关系行也用 `.rel-kind`，混在一起查会被别的段干扰。
    name: '🔴 G1 词条级关系组的顺序不是近义/反义优先',
    hit: (e, h) => {
      if (e.relations.length < 2) return null;
      const m = h.match(/<h3>词汇关系<\/h3>([\s\S]*?)<\/section>/);
      if (!m) return null;
      const zh = [...m[1].matchAll(/class="rel-kind">([^<]*)</g)].map((x) => norm(x[1]));
      const rankOf = (label: string) => {
        const kind = Object.keys(EN_RELATION_LABELS).find((k) => EN_RELATION_LABELS[k] === label);
        return kind ? enRelationRank(kind) : 99;
      };
      const rs = zh.map(rankOf);
      for (let i = 1; i < rs.length; i++) {
        if (rs[i] < rs[i - 1]) return `顺序：${zh.join(' → ')}`;
      }
      return null;
    },
  },
  {
    // 2026-12-02（用户定 B）：多词源词条按词源把相邻词性组包成 `.etym-group`，
    //   左侧一根淡竖线。单源词条不许进 `en-multi-etym`（否则全站被缩进）。
    name: '🔴 G2 词源分支符丢失（├/└ 不再出现，词源与义项失去关联）',
    hit: (e, h) => {
      const keys = new Set(e.senses.map((s: Entry) => s.etymKey).filter(Boolean));
      const labeled = count(h, /class="etym-group etym-group-labeled[^"]*"/g);
      const multi = keys.size >= 2;
      // 单源且源头没正文时 `EtymologyNote` 返回 null，那时不该画分支符。
      const want = multi ? keys.size
        : [...keys].filter((k) => !!e.etymologyTexts?.[k as string]).length;
      if (labeled < want) {
        return `${keys.size} 支词源（应画 ${want} 个分支符），页面只有 ${labeled} 个`;
      }
      if (!multi && /class="entry-section en-senses en-multi-etym"/.test(h)) {
        return '单源词条也进了多词源模式（会被无谓缩进）';
      }
      return null;
    },
  },
  {
    // 2026-12-01（用户定）：ECDICT 的「暂无…释义」不是释义。`paternate` 只有这一句，
    //   以前被印成「释义（共 1 条）」+ 占位符。页面任何地方都不许出现它。
    name: '🔴 H1 占位符「暂无…释义」被当成释义渲染',
    hit: (_e, h) => {
      // ⚠️ 先剔掉**我们自己的诚实提示**「暂无可发布的释义」—— 它本来就该出现，
      //    不剔会把 10 个修好的空白页全报成「占位符又回来了」。
      const body = h.replace(/<p class="detail-blank">[^<]*<\/p>/g, '');
      return /暂无[^<]{0,30}(?:释义|收录)/.test(norm(body))
        ? '页面出现了 ECDICT 占位符' : null;
    },
  },
  {
    // 标题的「共 N 条」必须等于渲染出来的义项数 —— 过滤占位符时两边要一起过滤。
    //   只问「有没有渲染」看不见这类错位（`[[expectation-must-be-declared]]`）。
    name: '🔴 H2 释义标题的条数与渲染出来的义项数对不上',
    hit: (_e, h) => {
      const m = h.match(/释义<span class="section-count">（共 (\d+) 条/);
      if (!m) return null;
      const n = Number(m[1]);
      const items = (h.match(/<li class="sense-item"/g) ?? []).length;
      return n === items ? null : `标题 ${n} 条，页面 ${items} 条`;
    },
  },
  {
    // de C37 那个形状：把英文 kind（`synonym`）直接印给中文读者。
    name: '🔴 F2 关系分组名没有中文（把英文 kind 直接印给读者）',
    hit: (_e, h) => {
      const bad = [...h.matchAll(/class="rel-kind">([^<]*)</g)]
        .map((m) => m[1]).filter((x) => /^[a-z_]+$/.test(x));
      return bad.length ? `${bad.length} 个分组名是英文 kind，例：${bad[0]}` : null;
    },
  },
  {
    name: '🔴 F3 有变形却没有「词形变化」区',
    hit: (e, h) => (e.forms.length > 0 && !/class="exchange-item"/.test(h))
      ? `${e.forms.length} 个变形，HTML 里没有 .exchange-item` : null,
  },
  {
    // 2026-12-01（用户定「只去重，保持内联」）：`inflection` 按「词形 × 语法标签」存行，
    //   同一个词形会重复 —— `be` 38 条只有 20 个词形（`are`/`was` 各 5 条）、
    //   `measle` 3 条全是 `measles`。组件按词形聚合后每个词形只该出现一次；
    //   这条断言守的就是那次聚合（F3 只问「有没有渲染」，看不见重复）。
    name: '🔴 F5 同一个词形在「变化形式」里印了不止一次',
    hit: (_e, h) => {
      const rendered = [...h.matchAll(/class="exchange-item"><a class="rel-link"[^>]*>([^<]*)<\/a>/g)]
        .map((m) => norm(m[1]));
      const seen = new Set<string>();
      const dup: string[] = [];
      for (const f of rendered) {
        if (seen.has(f)) { if (!dup.includes(f)) dup.push(f); } else seen.add(f);
      }
      return dup.length ? `${rendered.length} 条里有重复词形：${dup.slice(0, 3).join('、')}` : null;
    },
  },
  {
    // 2026-12-01（用户定）：搭配拆分规则的正确性。
    //   组件用 `splitColloc()` 把一条 collocation 记录拆成多条；2026-11-30 的逗号规则
    //   会把 `as you sow, so shall you reap`（谚语）、`abdication of the throne,
    //   government, power, authority`（介词宾语列表）撕成残片 —— 实测纯逗号行 215 条
    //   里 25 条确定被拆坏。F6 拿**同一个** `splitColloc()` 算「页面应该出现哪几条」：
    //     多出来的 = 拆出了不该拆的碎片；少了的 = 该拆的没拆、或整条没渲染。
    name: '🔴 F6 搭配拆分与规则对不上（句子被撕成碎片 / 该拆的没拆）',
    hit: (e, h) => {
      const expected = new Set<string>();
      const add = (xs: Entry[]) => {
        for (const x of xs) {
          if (!(x.tags ?? '').split('|').includes('collocation')) continue;
          // 2026-12-07：页面把 `/` 归一成 ` / `（`normCollocSlash`），期望值要用同一份。
          for (const c of splitColloc(x.text, x.zh)) expected.add(norm(normCollocSlash(c.text)));
        }
      };
      for (const s of e.senses) add(s.examples);
      add(e.looseExamples);
      const shown = [...h.matchAll(/class="colloc-text[^"]*"[^>]*>([^<]*)</g)].map((m) => norm(m[1]));
      const shownSet = new Set(shown);
      const missing = [...expected].filter((t) => !shownSet.has(t));
      const extra = shown.filter((t) => !expected.has(t));
      if (!missing.length && !extra.length) return null;
      return `缺 ${missing.length} 条${missing[0] ? `（${missing[0].slice(0, 30)}）` : ''}、`
        + `多 ${extra.length} 条${extra[0] ? `（${extra[0].slice(0, 30)}）` : ''}`;
    },
  },
  {
    // 🔴🔴 **两个方向都要守**，这是 en 独有的一条：
    //    · 老词典层的 `topic` 是中文短码（`计`／`医`／`化`），**自解释、正是读者要的**
    //      —— 藏掉它等于把 68 万条已经有的学科信息扔了；
    //    · kaikki 的 `topic` 是上千种英文 slug（`natural-sciences`），没有映射表
    //      ⇒ 有意不显示，印出来就是给中文读者看英文分类名。
    //    ⚠️ 判据用**来源**不用「是不是中文」：后者是形式代理，
    //       源头哪天给了中文 slug 就会误判。
    name: '🔴 F4 topic 标签没按来源分（中文短码被藏 / 英文 slug 被印）',
    hit: (e, h) => {
      const bs = new Set(badges(h));
      for (const s of e.senses) {
        const tags = (s.tags as Array<{ kind: string; value: string }>).filter((t) => t.kind === 'topic');
        // 🔴 kaikki 那一侧判的是「**印出来的是原文 slug 而不是映射后的中文**」：有的映射写出来与原文同形
        //    （`BDSM→BDSM`，中文里也这么写），只比「页面上有没有这个串」会把它报成假红（B13 修判据时当场撞见）。
        //    映射 import 展示层用的那一个 `enSenseTopics`，不在这儿重写。
        const mapped = new Set(s.src === 'ecdict' ? [] : enSenseTopics(tags.map((t) => t.value)).map(norm));
        for (const t of tags) {
          if (s.src === 'ecdict' && !bs.has(norm(t.value))) {
            return `老词典层的学科标签「${t.value}」没印给读者`;
          }
          if (s.src !== 'ecdict' && bs.has(norm(t.value)) && !mapped.has(norm(t.value))) {
            return `kaikki 的英文 slug「${t.value}」印到了页面上`;
          }
        }
      }
      return null;
    },
  },

  // ───────────────── G. 词源分块 → **已挪到 `contract-check-etym.tsx`** ──────
  // 2026-09-12 先在这里写了 G1/G2，当天做另外五门时发现判据与语种无关，
  // 抄六份必然漂移（de 那 16 个孤儿类名、五门各抄一份的搭配 JSX 都是现成的账）。
  // ⇒ 合并成一份跨六门的闸：`apps/web/src/contract-check-etym.tsx`
  //   （3 条断言 × 5 种变异 × 252 个词，含 en）。
  // ⚠️ **这里不留残句**：一条不再生效的断言留着比删掉更坏 —— 下一个人会以为 en 有人守。
];

// ── 取样：**按形状取，不是随机抽** ──
// 随机抽 400 个词，抽到的绝大多数是老词典层的单义项词 —— 那样闸里大半条断言从不触发，
// 「全部通过」就成了假绿。⇒ 每一类形状各取一批，保证每条断言都有活可干。
// ⚠️ SQLite 的 `UNION ALL` 分支里不许带 LIMIT，各查各的。
const LIMIT = Number(process.argv[process.argv.indexOf('--limit') + 1]) || 420;
const PER = Math.ceil(LIMIT / 14);
const arms: Array<[string, string]> = [
  // 🔴 第一支就是 A7 那批：**词性有缺有全**（34,762 个词，0.91%）。
  //    没有这一支，「无词性的组无标题」那条断言一次都不会触发。
  ['词性有缺有全（34,762 那批）',
    `SELECT d.word FROM dict d WHERE d.id IN (
       SELECT word_id FROM sense GROUP BY word_id
        HAVING SUM(pos IS NULL)>0 AND SUM(pos IS NOT NULL)>0) LIMIT ${PER}`],
  ['多词性词（A5/A6 的活）',
    `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      GROUP BY d.id HAVING COUNT(DISTINCT s.pos)>2 LIMIT ${PER}`],
  ['多义项词', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      GROUP BY d.id ORDER BY COUNT(*) DESC LIMIT ${PER}`],
  // 2026-12-02（用户定 B）：多词源词条 —— 不取到它们，G2（词源分组左竖线）恒真。
  ['多词源词（G2 的活）', `SELECT d.word FROM dict d JOIN etymology e ON e.word_id=d.id
      GROUP BY d.id HAVING COUNT(DISTINCT e.etym_no) > 1 LIMIT ${PER}`],
  ['只有老词典层义项（242 万那批）',
    `SELECT d.word FROM dict d JOIN sense_src ss ON ss.word_id=d.id
      WHERE ss.src='ecdict' GROUP BY d.id LIMIT ${PER}`],
  // 🔴 B1 那批：有 legacy、但一条义项中文都没有（`oneself` 的形状）
  ['无 kaikki、无义项中文但有 legacy（纯 ECDICT 那 390 条）',
    // 2026-12-02（用户定）：有 kaikki 的词条不再用 ECDICT 兜底 ⇒ 这一臂必须排除它们，
    //   否则 B1 永远在「已被规则豁免」的词上取样，闸变成恒真。
    `SELECT d.word FROM dict d JOIN legacy_gloss lg ON lg.word_id=d.id AND lg.published=1
      WHERE NOT EXISTS(SELECT 1 FROM sense s JOIN sense_gloss g
                        ON g.sense_id=s.id AND g.lang='zh' WHERE s.word_id=d.id)
        AND NOT EXISTS(SELECT 1 FROM sense s JOIN sense_gloss g
                        ON g.sense_id=s.id AND g.lang='en' WHERE s.word_id=d.id)
      LIMIT ${PER}`],
  ['有英文定义', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='en' GROUP BY d.id LIMIT ${PER}`],
  ['考纲/柯林斯尺子（只用来验「不印」）',
    `SELECT word FROM dict WHERE exam_tag IS NOT NULL AND collins IS NOT NULL LIMIT ${PER}`],
  ['多读音', `SELECT d.word FROM dict d JOIN pronunciation p ON p.word_id=d.id
      GROUP BY d.id HAVING COUNT(DISTINCT p.ipa)>1 LIMIT ${PER}`],
  ['有录音', `SELECT word FROM audio GROUP BY word LIMIT ${PER}`],
  ['例句有中文', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      JOIN example e ON e.sense_id=s.id JOIN example_gloss g ON g.example_id=e.id
      WHERE e.hidden=0 GROUP BY d.id LIMIT ${PER}`],
  // E3 那批：没有这一支，「出处排在引文后面」那条断言就是恒真的
  ['例句有出处 ref', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      JOIN example e ON e.sense_id=s.id
      WHERE e.hidden=0 AND e.ref IS NOT NULL GROUP BY d.id LIMIT ${PER}`],
  // B31：带标签的例句（按标签值轮转，小键 1–2 条也取得到）
  ['例句带标签', `SELECT word FROM (SELECT d.word, e.tags, ROW_NUMBER() OVER (PARTITION BY e.tags ORDER BY e.id) rn
      FROM dict d JOIN sense s ON s.word_id=d.id JOIN example e ON e.sense_id=s.id
      WHERE e.hidden=0 AND e.tags IS NOT NULL) GROUP BY word ORDER BY MIN(rn), word LIMIT ${PER}`],
  ['有隐藏例句', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      JOIN example e ON e.sense_id=s.id WHERE e.hidden=1 GROUP BY d.id LIMIT ${PER}`],
  ['词条级关系', `SELECT d.word FROM dict d JOIN sense_relation r ON r.word_id=d.id
      WHERE r.sense_id IS NULL AND r.hidden=0 AND r.kind<>'alt_of' GROUP BY d.id LIMIT ${PER}`],
  // G1 那批：词条级**多种关系** —— 不取到它们，G1 在单类关系的词上恒真。
  ['词条级多类关系', `SELECT d.word FROM dict d JOIN sense_relation r ON r.word_id=d.id
      WHERE r.sense_id IS NULL AND r.hidden=0 AND r.kind<>'alt_of'
      GROUP BY d.id HAVING COUNT(DISTINCT r.kind)>=2 LIMIT ${PER}`],
  // H1/H2 那批：只有 ECDICT「暂无…释义」占位符的词条（`paternate` 等 10 个）。
  ['释义占位符词条', `SELECT d.word FROM dict d WHERE
      EXISTS(SELECT 1 FROM sense s JOIN sense_gloss g ON g.sense_id=s.id
             WHERE s.word_id=d.id AND g.lang='zh' AND g.text LIKE '暂无%')
      OR EXISTS(SELECT 1 FROM legacy_gloss l
                WHERE l.word_id=d.id AND l.text LIKE '暂无%')
      LIMIT ${PER}`],
  // F5 那批：同一词形挂多条语法标签 —— 不取到这种词，F5 即使去重被拿掉也不会响
  //   （期望值必须独立声明，不能等现状喂给它）。取 2 条以上的，`be`/`measle` 属于这类。
  ['词形同形多条', `SELECT d2.word FROM inflection i JOIN dict d2 ON d2.id=i.base_id
      WHERE i.base_id IS NOT NULL AND i.word_id IS NOT NULL
      GROUP BY i.base_id, i.word_id HAVING COUNT(*) > 1 LIMIT ${PER}`],
  // F6 那批：纯逗号（没有分号）的搭配，按最长文本取 —— 句子与长列表都在这批里，
  //   不取到它们，逗号拆错即使发生也照不到。
  ['搭配纯逗号列表', `SELECT word FROM (
      SELECT e.word, MAX(LENGTH(e.text)) len FROM example e
      WHERE e.hidden=0 AND (','||e.tags||',') LIKE '%,collocation,%'
        AND e.text LIKE '%,%' AND e.text NOT LIKE '%;%'
      GROUP BY e.word) ORDER BY len DESC LIMIT ${PER}`],
  // F4 两个方向各一支
  ['老词典层学科标签', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      JOIN sense_tag t ON t.sense_id=s.id JOIN sense_src ss ON ss.sense_id=s.id
      WHERE t.kind='topic' AND ss.src='ecdict' GROUP BY d.id LIMIT ${PER}`],
  ['kaikki 学科标签', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      JOIN sense_tag t ON t.sense_id=s.id JOIN sense_src ss ON ss.sense_id=s.id
      WHERE t.kind='topic' AND ss.src<>'ecdict' GROUP BY d.id LIMIT ${PER}`],
];
const words: string[] = [];
const bucket = new Map<string, number>();
for (const [name, sql] of arms) {
  const got = (db.prepare(sql).all() as Array<{ word: string }>).map((r) => r.word);
  bucket.set(name, got.length);
  for (const w of got) if (!words.includes(w)) words.push(w);
}

// 已接受基线：`断言名 → [上限, 理由]`。**超了红。**
// 🔴 与回归闸同一条规矩：锁的是**数字**不是名字（`[[fix-regression-and-gate]]` 第四种机制：
//    pt 那轮 ACCEPT 按名字豁免，基线从 539 涨到 643 一声没吭）。
const ACCEPT: Record<string, [number, string]> = {};

// ── 变异：**一次只造一个缺陷** ──
// 🔴🔴 de/fr 那两个闸把十几种变异**一次性全抹掉**，这有两个坑，我第一版全踩了：
//   ① **互相遮盖**：先把 `<div class="sense-src" lang="en">` 抹成 `class="x"`（造 A3 的缺陷），
//      A4「这行有没有语种徽标」就再也找不到任何一行可查 ⇒ **A4 恒绿，看起来却像合格**。
//   ② **数不出哪条断言没人管**：一起跑只能看到"总共红了几条"，
//      而我要问的是「**每一条断言，是不是都存在一个能打红它的缺陷**」。
// ⇒ 逐个变异单独跑，每个必须至少打红一条；**一条都打不红的变异，和一条谁都打不红的
//   断言，是同一个病**（`[[fix-regression-and-gate]]`：一条永远通过的检查等于没检查）。
// 🔴 每个变异都造一个**真实发生过**的缺陷形状，不许依赖「现在恰好没有」
//   （PITFALLS 一句话版 35：变异会随着项目做完而空转）。
type Mut = [string, (h: string, e: Entry) => string];
const MUTS: Mut[] = [
  ['A1/A2 抹掉中文释义行', (h) => h.replace(/class="sense-zh"/g, 'class="x"')],
  ['A3 整行漏写英文定义（it 89,531 那个形状）',
    (h) => h.replace(/<div class="sense-src[^"]*" lang="en">[\s\S]*?<\/div>/g, '')],
  ['A4 源语言行没有语种徽标（改前的 .sense-en 裸行）',
    (h) => h.replace(/<span class="sense-src-lang">\w+<\/span>/g, '')],
  ['A5 整块不分组（改前的 entry.senses.map）',
    (h) => h.replace(/<div class="pos-group-label[^"]*">[^<]*<\/div>/g, '')],
  ['A6 分组标题印原码（改前不调 posLabel）',
    (h) => h.replace(/<div class="pos-group-label">[^<]*<\/div>/,
                     '<div class="pos-group-label">n</div>')],
  ['A7 无词性的组不说话（giffen 那个形状）',
    (h) => h.replace(/<div class="pos-group-label pos-group-unset">[^<]*<\/div>/g, '')],
  ['B1 老词典层兜底整块不渲染（纯 ECDICT 那个形状）',
    (h) => h.replace(/<div class="sense-detail[^"]*">[\s\S]*?<\/div><\/section>/g, '</section>')],
  ['B2 义项已有中文还再印一遍老词典层（两块中文并排）',
    (h, e) => (e.legacy
      ? h.replace('</article>', `<div class="sense-detail">${e.legacy.text}</div></article>`)
      : h)],
  ['C1 页面又印出考纲标签（B33 之前的形状）',
    // 2026-11-30：`entry-meta-row` 已随「变形」徽标一起从词头删除（那次用户问
    //   「cats 页为什么还有『变形』」）。变异锚点改到 `</header>` —— 否则这里是
    //   空操作，变异恒绿而断言看起来仍「有变异守着」。
    (h) => h.replace('</header>', '<span class="badge tag">托福</span></header>')],
  ['C2 页面又印出柯林斯星级（B33 之前的形状）',
    (h) => h.replace('</header>', '<span class="collins-stars" title="Collins 3 星">★★★☆☆</span></header>')],
  ['C2 页面又印出 Oxford 3000 徽章',
    (h) => h.replace('</header>', '<span class="badge oxford">Oxford 3000</span></header>')],
  ['D1 音标没渲染',
    (h) => h.replace(/class="phonetic-value">[^<]*</g, 'class="phonetic-value">/xx/<')],
  // 开关开时：抹掉录音按钮；开关关时：断言已翻面成「不许有」，变异反过来塞一个进去。
  ...(HUMAN_AUDIO_ENABLED
    ? [['D2 录音没渲染', (h: string) => h.replace(/class="audio-chip"/g, 'class="x"')] as Mut]
    : [['D2 开关已关却仍渲染录音按钮',
        (h: string) => h.replace('</article>', '<button class="audio-chip"></button></article>')] as Mut]),
  // 只留第一个读音按钮，并抹掉 `+N` 折叠标记 —— 模拟组件只读 readings[0]
  ['D3 多读音只渲染了一个',
    (h) => h.replace(/<span class="rel-more">\+\d+<\/span>/g, '')
      .replace(/(<button class="phonetic-btn"[\s\S]*?<\/button>)[\s\S]*?(<\/div>)/,
               (_m, first, tail) => first + tail)],
  // 主读音降成「另一种记法」—— 模拟地区内顺序回到 IPA 字母序、首选读音不再是可点的那条
  ['D4 主读音被排到后面（不是可点按钮）',
    (h) => h.replace(/<button class="phonetic-btn"([^>]*)>([\s\S]*?)<\/button>/g,
                     '<span class="phonetic-btn phonetic-alt"$1>$2</span>')],
  ['E1 例句没渲染', (h) => h.replace(/class="ex-en"/g, 'class="x"')],
  ['E2 例句中文没渲染', (h) => h.replace(/<div class="ex-zh">[^<]*<\/div>/g, '')],
  ['E3 出处排到引文前面（旧顺序）',
    (h) => h.replace(/(<li class="sense-example">)((?:(?!<\/li>)[\s\S])*?)(<div class="ex-ref">(?:(?!<\/div>)[\s\S])*?<\/div>)/g,
                     '$1$3$2')],
  ['E5 例句标签胶囊没渲染（组件漏写那一行）',
    (h) => h.replace(/<span class="ex-chip">[^<]*<\/span>/g, '')],
  ['E5 每条例句前都塞一个「搭配」（标签张冠李戴）',
    (h) => h.replace(/<div class="ex-en" lang="en">/g, '$&<span class="ex-chip">搭配</span>')],
  ['E4 隐藏的例句漏到页面上（服务层 hidden=0 被改坏）',
    (h, e) => {
      const r = db.prepare(
        `SELECT e.text FROM example e JOIN sense s ON s.id=e.sense_id
          WHERE s.word_id = ? AND e.hidden = 1 AND LENGTH(e.text) > 15 LIMIT 1`)
        .all(e.id) as Array<{ text: string }>;
      return r.length ? h.replace('</article>', `<div>${r[0].text}</div></article>`) : h;
    }],
  ['F1 词条级关系没渲染（12.1% 到不了读者）',
    (h) => h.replace(/class="rel-row[^"]*"/g, 'class="x"')],
  // 把「带左竖线的词源分组」降级成普通分组 —— 模拟 G2 的分组丢失
  ['G2 词源分支符丢失（├/└ 不再出现）',
    (h) => h.replace(/class="etym-group etym-group-labeled[^"]*"/g, 'class="etym-group"')],
  // 把词条级关系的前两个组名对调 —— 模拟回到源头顺序（近义词可能排到最后）
  ['G1 关系组顺序被打乱',
    (h) => h.replace(
      /(<h3>词汇关系<\/h3>[\s\S]*?class="rel-kind">)([^<]*)(<\/span>[\s\S]*?class="rel-kind">)([^<]*)(<\/span>)/,
      '$1$4$3$2$5')],
  // 把 ECDICT 占位符塞回页面 —— 模拟「占位符被当成释义」
  ['H1 占位符又被当成释义',
    (h) => h.replace('</header>', '<span class="sense-zh">暂无对应参考释义</span></header>')],
  // 标题条数 +1，页面义项不增 —— 模拟「过滤了义项却没过滤计数」
  ['H2 标题条数与义项数错位',
    (h) => h.replace(/(释义<span class="section-count">（共 )(\d+)( 条)/,
      (_m, a: string, n: string, b: string) => a + (Number(n) + 1) + b)],
  ['F2 关系分组名印英文 kind（de C37 那个形状）',
    (h) => h.replace(/class="rel-kind">[^<]*</, 'class="rel-kind">synonym<')],
  ['F3 词形变化区没渲染', (h) => h.replace(/class="exchange-item"/g, 'class="x"')],
  // 把第一个词形再印一遍 —— 模拟「按词形聚合」被拿掉、回到逐行渲染
  ['F5 同一词形印两遍（去重被拿掉）',
    (h) => h.replace(
      /(class="exchange-item"><a class="rel-link"[^>]*>([^<]*)<\/a>)/,
      '$1<span class="exchange-item"><a class="rel-link" href="#dup">$2</a></span>')],
  // 把页面上第一条含逗号的搭配再按逗号拆一次 —— 模拟 2026-11-30 的无条件逗号拆分
  ['F6 逗号搭配又被无条件拆开（句子撕成碎片）',
    (h) => h.replace(
      /<(\w+) class="colloc-text[^"]*"[^>]*>([^<]*,[^<]*)<\/\1>/,
      (_m, _tag, txt: string) => {
        const [a, b] = txt.split(',').map((s) => s.trim());
        return `<span class="colloc-text">${a}</span><span class="colloc-text">${b}</span>`;
      })],
  ['F4a 老词典层的中文学科标签被藏起来',
    (h, e) => {
      const vs = new Set<string>();
      for (const s of e.senses) {
        if (s.src !== 'ecdict') continue;
        for (const t of s.tags as Array<{ kind: string; value: string }>) {
          if (t.kind === 'topic') vs.add(t.value);
        }
      }
      return [...vs].reduce(
        (acc, v) => acc.replace(new RegExp(`<span class="badge tag(?: topic)?">${v}</span>`, 'g'), ''), h);
    }],
  ['F4b kaikki 的英文 slug 印给了读者',
    (h, e) => {
      for (const s of e.senses) {
        if (s.src === 'ecdict') continue;
        for (const t of s.tags as Array<{ kind: string; value: string }>) {
          if (t.kind === 'topic') {
            // 按页面**真实会印的样子**塞（学科标签是 `badge tag topic`）——原来塞的是 `badge tag`，只验了一个页面不会产出的形状
            return h.replace('</article>', `<span class="badge tag topic">${t.value}</span></article>`);
          }
        }
      }
      return h;
    }],
];

const mutate = process.argv.includes('--mutate');
const fails = new Map<string, string[]>();
const counts = new Map<string, number>();
const pages: Array<[string, Entry, string]> = [];
for (const w of words) {
  const e = svc.getEntry(w) as Entry | null;
  if (!e) continue;
  pages.push([w, e, render(e)]);
}
const n = pages.length;
for (const [w, e, html] of pages) {
  for (const c of CHECKS) {
    const why = c.hit(e, html);
    if (why) {
      const arr = fails.get(c.name) ?? [];
      if (arr.length < 4) arr.push(`${w}：${why}`);
      fails.set(c.name, arr);
      counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    }
  }
}

console.log('═══ 契约闸（en）：渲染出来的 HTML 对不对 ═══\n');
console.log(`  取样 ${n} 个词（按形状取，不是随机）：\n` +
  [...bucket].map(([k, v]) => `    ${k} ${v}`).join('\n') + '\n');
let red = 0;
for (const c of CHECKS) {
  const arr = fails.get(c.name);
  const cn = counts.get(c.name) ?? 0;
  const acc = ACCEPT[c.name];
  if (!arr) { console.log(`   ✅ ${c.name}`); continue; }
  if (acc && cn <= acc[0]) {
    console.log(`   🟡 ${c.name}  ${cn} 条  ← 已接受（上限 ${acc[0]}）`);
    console.log(`        理由：${acc[1]}`);
    for (const x of arr.slice(0, 2)) console.log(`        ${x}`);
    continue;
  }
  red++;
  console.log(`   🔴 ${c.name}  ${cn} 条${acc ? `  ← 超出已接受上限 ${acc[0]}` : ''}`);
  for (const x of arr) console.log(`        ${x}`);
}
// B31：例句标签**全值域**查漏（不靠抽到哪页）
{
  const keys = new Set((db.prepare('SELECT DISTINCT tags FROM example WHERE tags IS NOT NULL').all() as Array<{ tags: string }>)
    .flatMap((r) => r.tags.split('|')));
  const nolab = [...keys].filter((k) => !EN_EXAMPLE_TAG_LABELS[k]);
  if (nolab.length) { red++; console.log(`   🔴 例句标签值域里有键没有中文名（全库）：${nolab.join('、')}`); }
  else console.log(`   ✅ 例句标签全值域 ${keys.size} 个键都有中文名（B31）`);
}
console.log(red ? `\n🔴 ${red} 条红` : `\n✅ 全部通过（${CHECKS.length} 条断言）`);

if (mutate) {
  console.log(`\n═══ 变异：${MUTS.length} 种缺陷各造一次，每种必须至少打红一条 ═══\n`);
  const covered = new Set<string>();
  let dead = 0;
  for (const [mname, f] of MUTS) {
    const got = new Set<string>();
    let hits = 0;
    for (const [, e, html] of pages) {
      let bad: string;
      try { bad = f(html, e); } catch { continue; }
      if (bad === html) continue;           // 这个词身上造不出这种缺陷，跳过
      for (const c of CHECKS) if (c.hit(e, bad)) { got.add(c.name); hits++; }
    }
    if (got.size === 0) { dead++; console.log(`   🔴 ${mname}  —— 没有任何断言逮到它`); }
    else {
      for (const g of got) covered.add(g);
      const tag = [...got].map((x) => x.replace(/^🔴 /, '').split(' ')[0]).join(' ');
      console.log(`   ✅ ${mname}  → ${tag}（${hits} 次命中）`);
    }
  }
  const naked = CHECKS.map((c) => c.name).filter((x) => !covered.has(x));
  console.log(`\n   变异 ${MUTS.length - dead}/${MUTS.length} 有效`
    + ` ｜ 断言 ${CHECKS.length - naked.length}/${CHECKS.length} 有变异守着`);
  // 🔴 「一条谁都打不红的断言」与「一个谁都逮不到的变异」是同一个病，两边都要报。
  for (const x of naked) console.log(`   🔴 没有变异能打红：${x}`);
  process.exit(dead || naked.length ? 1 : 0);
}
process.exit(red ? 1 : 0);
