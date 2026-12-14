/**
 * 葡语展示层契约闸：把真实数据喂进 React 组件、渲染成 HTML，再断言。2026-08-30（阶段 8）。
 *
 * ═══ 为什么数据层的回归闸不够 ═══
 * `pt/tests/test_no_regression.py` 的 L 组守的是「`portuguese.ts` 里有没有 `FROM sense`」——
 * 那只能证明**代码里写了**，证明不了**渲染出来有**。这两件事差着一个组件。
 *
 * 已知三个真实案例，全是「库里全对、接口全对、页面上没有」：
 *   · it `TVTB` 有两条义项却整块不渲染 —— 组件里一个 `entry.isLemma &&` 挡住 8,552 个词形；
 *   · it 意语原文导了 89,531 条、接口一直在返回，**组件那一行漏了写**，用户问了才发现；
 *   · fr 库里 39 万条录音 URL，而 `french.ts` 里 `FROM audio` 出现 **0 次**。
 *
 * ⇒ 本闸的每一条都断言 **HTML 里有没有**，不是数据库里有没有。
 *
 * ═══ pt 独有、别的语种的闸够不到的三条 ═══
 *   ① **双读音必须分得出巴/葡** —— 元音变换让两支不是口音差别而是音位对立
 *      （`novos` 巴 /ˈnɔvus/ vs 葡 /ˈnɔvuʃ/）。只渲染一个音标等于把信息抹平。
 *   ② **变形必须查得出** —— 132,660 条 `inflection.entry_id` 为空（收尾单 C11），
 *      展示层若走 `entry` 会把它们全丢掉，而**页面照样"正常"显示**，只是空一块。
 *   ③ **源语言行要带语种标签** —— fr 收尾单 C29 记的就是「pt/de 的源语言行没有标记」。
 *
 * ═══ 用法（仓库根目录）═══
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-pt.tsx
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-pt.tsx --limit 400
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-pt.tsx --mutate
 *
 * ⚠️ `--tsconfig` 不能省：仓库根目录没有 tsconfig.json，tsx 找不到 jsx: "react-jsx"。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import { PT_EXAMPLE_TAG_LABELS, PT_RELATION_LABELS } from '@synapse-dict/dict-labels';
import { PortugueseEntryView, capAudios, HUMAN_AUDIO_ENABLED, headGenderOf } from './App';

const svc = getService('pt') as unknown as {
  getEntry(w: string): unknown;
  db: { prepare(s: string): { all(...a: unknown[]): unknown[] } };
};
const db = svc.db;
type Entry = Record<string, any>;
type Check = { name: string; hit: (e: Entry, html: string) => string | null };

function render(entry: Entry): string {
  return renderToStaticMarkup(createElement(PortugueseEntryView, {
    entry: entry as never, onWord: () => {}, speak: () => {},
  } as never));
}

// 🔴 2026-08-31：比对两边必须**同样归一**，否则断言在报自己的 bug。
//    这里踩到两条：例句中文里的 `&` 在 HTML 里是 `&amp;`、中文里的换行被这一行压成空格
//    ⇒ 直接 `includes(原文)` 必然找不到，报出 4 条「例句没渲染」的假红（例句其实都在）。
const norm = (x: string) => x
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();
const text = (h: string) => norm(h.replace(/<[^>]*>/g, ' '));
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;

const EX_CHIP = /<span class="ex-chip">([^<]*)<\/span>/g;
const CHECKS: Check[] = [
  {
    // B31（2026-11-07）：源头例句标签（搭配／谚语）。按**块**对（fr／en／de 同款）：
    //    每个 `ex-pt` 块剥掉 chip 后的原句 ↔ 接口里同一句的 tags，chip 必须逐个一致。
    name: '🔴 例句块的标签胶囊与该句源头标签不一致（B31）',
    hit: (e, h) => {
      const exs = e.examples as Array<{ text: string; tags: string | null }>;
      const nolab = exs.flatMap((x) => (x.tags ?? '').split('|').filter((k) => k && !PT_EXAMPLE_TAG_LABELS[k]));
      if (nolab.length) return `例句标签键没有中文名：${[...new Set(nolab)].join('、')}`;
      for (const m of h.matchAll(/<div class="ex-pt" lang="pt">([\s\S]*?)<\/div>/g)) {
        const chips = [...m[1].matchAll(EX_CHIP)].map((c) => c[1]);
        const body = text(m[1].replace(EX_CHIP, ''));
        const x = exs.find((y) => norm(y.text) === body);
        const want = (x?.tags ?? '').split('|').filter(Boolean).map((k) => PT_EXAMPLE_TAG_LABELS[k]);
        if (chips.join('|') !== want.join('|')) {
          return `「${body.slice(0, 30)}」印了 [${chips.join('、')}]，应为 [${want.join('、')}]`;
        }
      }
      return null;
    },
  },
  {
    name: '🔴 有义项却整块释义不渲染（it `TVTB` 那个形状）',
    hit: (e, h) => (e.senses.length > 0 && !/class="sense-zh"/.test(h))
      ? `${e.senses.length} 条义项，HTML 里一条 .sense-zh 都没有` : null,
  },
  {
    name: '🔴 中文释义条数与渲染出来的对不上',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.zh).length;
      const got = count(h, /class="sense-zh"/g);
      return want > 0 && got < want ? `有中文的义项 ${want}，渲染 ${got}` : null;
    },
  },
  {
    // 2026-12-10（pt 词头，对齐 es/it/fr A2/G48）：词头性别读义项层；
    //    义项分别是 m/f 时不印「阴阳性」。
    name: '🔴 词头性别徽标必须等于 headGenderOf 算出来的',
    hit: (e, h) => {
      const want = headGenderOf(e.gender, e.senses.map((s: Entry) => s.gender));
      const m = /<span class="badge g g-(mf|m|f)">/.exec(h);
      if (!m) return null;
      return m[1] === want ? null
        : `词头印的是 ${m[1]}，判据算出来是 ${want ?? 'null（不该印）'}`;
    },
  },
  {
    // 2026-12-10（pt 义项，G48）：词头无性别 / mf / 与词头不同 → 必须显示；只用「阳/阴」。
    name: '🔴 该显示的义项性别必须显示（词头无性别 / mf / 不同）',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.gender && (e.gender == null
        || e.gender === 'mf' || s.gender !== e.gender)).length;
      const got = count(h, /<span class="sense-chip g g-[a-z]+">/g);
      return got !== want ? `应有 ${want} 个义项性别胶囊，页面只有 ${got} 个` : null;
    },
  },
  {
    // 2026-12-10（pt 释义板块）：标题必须报条数/词源统计，不是裸「释义」。
    name: '🔴 释义标题必须报「共 N 条」',
    hit: (e, h) => (e.senses.length > 0
      && !/class="section-count">（共 \d+ 条/.test(h))
      ? `有 ${e.senses.length} 条义项，标题却没报条数` : null,
  },
  {
    // 2026-12-10（pt 释义板块）：多词源必须有 ├/└ 分组；否则同形异源会糊成一块。
    name: '🔴 多词源必须有 ├/└ 分组',
    hit: (e, h) => {
      const keys = new Set(e.senses.map((s: Entry) => s.etymKey).filter(Boolean));
      if (keys.size < 2) return null;
      return /etym-group-mid|etym-group-end/.test(h) ? null
        : `${keys.size} 支词源，页面没有分支符`;
    },
  },
  {
    // 2026-12-10（用户报 `vimos`）：整页无义项时，0 条词源块也必须挂在「释义」标题下。
    name: '🔴 无义项页必须有「释义」标题',
    hit: (e, h) => (e.senses.length === 0
      && Object.keys(e.etymologyTexts ?? {}).length > 0
      && !/<h3>释义(?:<|\s)/.test(h))
      ? '整页无义项，却没有「释义」板块标题' : null,
  },
  {
    // 2026-12-10（pt 释义板块）：整页无义项、但有词源正文时，B4 兜底必须看得见。
    name: '🔴 无义词源必须渲染「0 条」块',
    hit: (e, h) => {
      if (e.senses.length > 0) return null;
      const n = Object.keys(e.etymologyTexts ?? {}).length;
      if (n === 0) return null;
      return /etym-orphan-note/.test(h) ? null : `${n} 条词源正文，页面没有「0 条」块`;
    },
  },
  {
    name: '🔴 葡语原文定义没渲染（it 漏了 89,531 条那个形状）',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.pt).length;
      return want > 0 && count(h, /class="sense-src[^"]*" lang="pt"/g) < want
        ? `有葡语原文的义项 ${want}，渲染 ${count(h, /class="sense-src[^"]*" lang="pt"/g)}` : null;
    },
  },
  {
    // 🔴 2026-09-14 收窄：原来两边都是**全页计数**（`.sense-src` 条数 vs
    //    `.sense-src-lang` 个数）。词源正文行 `.etym-text` 复用了同一个语种徽标
    //    （同一个东西就该长同一个样），全页一数立刻多出几个 ⇒ `pala` 报
    //    「19 条源语言行、23 个语种标签」。**判据用的是全页代理，而它要描述的是
    //    「每一条源语言行自己有没有徽标」** —— 收窄成逐行查
    //    （`[[criteria-from-meaning-not-form]]`；本轮第四次同一个形状）。
    name: '🔴 源语言行没有语种标签（fr 收尾单 C29 那个形状）',
    hit: (e, h) => {
      const rows = [...h.matchAll(/<div class="sense-src[^"]*"[^>]*>([\s\S]*?)<\/div>/g)];
      const bare = rows.filter((m) => !m[1].includes('class="sense-src-lang"'));
      return bare.length
        ? `${rows.length} 条源语言行里有 ${bare.length} 条没有语种标签` : null;
    },
  },
  {
    name: '🔴 ① 双读音：库里巴葡欧葡不同，页面上却只有一个',
    hit: (e, h) => {
      if (!e.ipaBr || !e.ipaPt || e.ipaBr === e.ipaPt) return null;
      const t = text(h);
      const miss = [e.ipaBr, e.ipaPt].filter((x) => !t.includes(x));
      return miss.length ? `两支读音不同，页面上缺 ${miss.join(' / ')}` : null;
    },
  },
  {
    name: '🔴 ① 双读音不同却没有巴/葡标签（读者分不清哪个是哪个）',
    hit: (e, h) => (e.ipaBr && e.ipaPt && e.ipaBr !== e.ipaPt
      && !/class="phonetic-label"/.test(h))
      ? '两支读音不同，却没渲染地区标签' : null,
  },
  {
    name: '🔴 ② 变形没渲染（走 entry 会丢 132,660 条，页面只是空一块）',
    hit: (e, h) => (e.inflections.length > 0 && !/class="infl-notes[^"]*"/.test(h))
      ? `${e.inflections.length} 条变形，HTML 里没有 .infl-notes` : null,
  },
  {
    // 🔴 **2026-08-31 改成按内容判**。旧版数的是 `.example-item` / `.example-zh` 两个**类名**，
    //    今天把例句挂进义项（`.sense-example` / `.ex-zh`）之后当场报 4+4 条假红 ——
    //    例句一条没丢，`agro` 的那条就画在它的义项下面。
    //    ⇒ 数类名的断言**跟着布局漂**；改成问「**该出现的那句话，页面上有没有**」。
    name: '🔴 例句没渲染',
    hit: (e, h) => {
      const n = e.examples.filter((x: Entry) => !(x.tags ?? '').split('|').includes('collocation')).length;
      return n > 0 && !/class="sense-example"/.test(h)
        ? `${n} 条例句，HTML 里一条都没有` : null;
    },
  },
  {
    // 布局的规矩：每条义项下最多 3 条、页尾的无归属例句最多 12 条。
    // 断言只问**这些该显示的**里有中文的那几条，其中文有没有真的出现在页面文本里。
    name: '🔴 例句有中文却没渲染出来',
    hit: (e, h) => {
      const t = text(h);
      const shown: Entry[] = [];
      for (const s of e.senses) {
        shown.push(...e.examples.filter((x: Entry) => x.senseId === s.id
          && !(x.tags ?? '').split('|').includes('collocation')).slice(0, 3));
      }
      shown.push(...e.examples.filter((x: Entry) => x.senseId === null
        && !(x.tags ?? '').split('|').includes('collocation')).slice(0, 12));
      const miss = shown.filter((x) => x.zh && !t.includes(norm(x.zh).slice(0, 24)));
      return miss.length
        ? `该显示的 ${shown.length} 条里，有中文却没出现在页面上的 ${miss.length}（如「${miss[0].zh.slice(0, 20)}」）`
        : null;
    },
  },
  {
    // 2026-12-11（P2）：多词表达不再从例句标签剥离，**直接读 `phrase` 表**。
    //    表里有可见行（`hidden=0`）就必须真的渲染出板块；LLM 行已全下线，
    //    不能再拿「例句里有没有 collocation 标签」当作页面上该有搭配的依据。
    name: '🔴 表里的多词表达必须渲染',
    hit: (e, h) => {
      const n = ((e.collocations ?? []) as Array<unknown>).length;
      return n > 0 && !/class="phrase-item"/.test(h)
        ? `${n} 条可见多词表达，页面没有搭配块` : null;
    },
  },
  {
    // 🔴 2026-08-31 改：发音从页尾挪到音标下、换成 `HumanAudioRow` 之后，
    //    渲染出来的是 `<button class="audio-chip">`，`<audio>` 是点击时才 `new Audio()` 造的
    //    ⇒ 旧断言查 `.audio-clip` 当场报 4 条假红（录音一条没丢）。
    // ⭐ 顺手**加强**：不是问「有没有」，是问「**几条录音就该有几个按钮**」——
    //    少一个（比如被某个 filter 悄悄吃掉）也red。
    name: '🔴 录音没渲染 / 数量对不上（fr 那次 39 万条一个用户看不见）',
    hit: (e, h) => {
      // ⚠️ 期望值走 `capAudios`（展示层那份唯一的限量规则），**不在这里重算** ——
      //    2026-08-31 给共用组件加「每地区最多 2 条」后，旧的「几条录音就该有几个按钮」
      //    当场报 4 条假红。放宽断言是错的：它的职责是「少一个也红」。
      const want = capAudios(e.audio as Array<{ url: string | null; region?: string | null }>).length;
      const got = count(h, /class="audio-chip[^"]*"/g);
      // 🔴 2026-11-26：总开关关着时这条**翻面**成「一个都不许有」，不是跳过。
      if (!HUMAN_AUDIO_ENABLED) {
        return got === 0 ? null : `真人录音开关已关，页面却还渲染了 ${got} 个播放按钮`;
      }
      return want > 0 && got !== want ? `${want} 条录音，页面上 ${got} 个播放按钮` : null;
    },
  },
  {
    // 🔴 2026-08-31：这条闸建成时就该有，没有 ⇒ **7,947 条 alt_of 从阶段 8 那天起一个用户没看见**
    //    （`dict-core` 一直在返回，`PortugueseEntryView` 那一行漏了写）。
    //    it 那次同一形状是用户问出来的，这次是接义项级关系时顺手翻出来的。
    name: '🔴 词条级异体指针没渲染（接口一直在返回，组件漏了那一行）',
    hit: (e, h) => (e.altOf.length > 0 && !/class="alt-of-row"/.test(h))
      ? `${e.altOf.length} 条词条级异体，HTML 里没有 .alt-of-row` : null,
  },
  {
    // 🔴 反向的那一半：**义项级的异体不许升级成词条级横幅**。
    //    这正是 2026-08-31 我自己造出来的缺陷 —— 库里 7,947 条 alt_of 全挂在义项上，
    //    而渲染是按词条级查的 ⇒ `banco`（银行）页顶印出「异体 → banco de dados」，
    //    **这句话本身是错的**。用户看 `banco` 时逮到的。
    name: '🔴 义项级异体没画在义项里（或被升级成了词条级横幅）',
    hit: (e, h) => {
      const n = e.senses.reduce((a: number, x: Entry) => a + (x.altOf?.length ?? 0), 0);
      if (!n) return null;
      if (!/class="sense-altof"/.test(h)) return `${n} 条义项级异体，HTML 里没有 .sense-altof`;
      const inSense = new Set<string>(
        e.senses.flatMap((x: Entry) => (x.altOf ?? []).map((a: Entry) => a.target)));
      const up = e.altOf.filter((a: Entry) => inSense.has(a.target));
      return up.length ? `${up.length} 条义项级异体被升级到了词条级（如 ${up[0].target}）` : null;
    },
  },
  {
    name: '🔴 语义关系没渲染',
    hit: (e, h) => (e.relations.length > 0 && !/class="rel-group[^"]*"/.test(h))
      ? `${e.relations.length} 组关系，HTML 里没有 .rel-group` : null,
  },
  {
    // 2026-12-10（pt 对齐 en/es/it/fr）：关系名统一带「词」，不许印英文原串。
    name: '🔴 关系分组名必须是带「词」的中文',
    hit: (e, h) => {
      const kinds = [
        ...e.relations.map((g: Entry) => g.kind),
        ...e.senses.flatMap((s: Entry) => (s.relations ?? []).map((g: Entry) => g.kind)),
      ];
      const missing = [...new Set(kinds)].filter((k) => !PT_RELATION_LABELS[k as string]);
      if (missing.length) return `关系 kind 没有中文名：${missing.join('、')}`;
      const labels = new Set(Object.values(PT_RELATION_LABELS));
      const shown = [...h.matchAll(/class="rel-kind">([^<]*)</g)].map((m) => m[1]);
      const bad = shown.filter((x) => !labels.has(x));
      return bad.length ? `页面出现非统一关系名：${[...new Set(bad)].join('、')}` : null;
    },
  },
  {
    // 🔴 2026-08-31 接义项级关系时加的。库里 153,452 条关系有 71,017 条带 `sense_id`，
    //    而旧版展示层查的是 `WHERE word_id = ?` —— **义项归属整个丢掉**：
    //    `pinta` 8 个义项，查「痣」的读者会看到另外两个粗俗义项的 110 个近义词混在一起。
    //    ⇒ 断言「义项自己有关系，就必须画在义项里面（`.sense-rels`）」。
    name: '🔴 义项级关系没画在义项下面（又拍回词条级那个形状）',
    hit: (e, h) => {
      const n = e.senses.reduce(
        (a: number, x: Entry) => a + (x.relations?.length ?? 0), 0);
      return n > 0 && !/class="sense-rels"/.test(h)
        ? `${n} 组关系挂在义项上，HTML 里没有 .sense-rels` : null;
    },
  },
  {
    // ⚠️ 反向的那一半：词条级区块只许画**没有义项归属**的那 82,435 条。
    //    少了这条，「两边各印一遍」这种回归照样全绿。
    name: '🔴 同一条关系在词条级和义项级各印了一遍',
    hit: (e, h) => {
      const inSense = new Set<string>();
      for (const x of e.senses) {
        for (const g of (x.relations ?? [])) {
          for (const t of g.targets) inSense.add(`${g.kind}\u0000${t.word}`);
        }
      }
      const dup = e.relations.flatMap((g: Entry) =>
        g.targets.filter((t: Entry) => inSense.has(`${g.kind}\u0000${t.word}`))
                 .map((t: Entry) => `${g.kind}:${t.word}`));
      return dup.length && /class="rel-group"/.test(h)
        ? `词条级重复了义项级的 ${dup.length} 条（如 ${dup[0]}）` : null;
    },
  },
  {
    // 🔴🔴 2026-09-13 判据翻面（与 it 那道闸同一天、同一个理由）：
    //    服务层 `PT_REL_CAP` 已删 ⇒「截断了要说总数」恒不触发，是一条永远绿的假闸。
    //    换成更强的：**一个目标都不许少**。
    // ⚠️ pt 的 `PtRelationGroups` 不用 `.rel-item` 包（它用「、」分隔），目标是
    //    `.rel-link` / `.rel-plain`。但**全页数这两个类名是错的** —— 第一版就这么写，
    //    当场报 4 个假红（`por` 想 27 得 28、`a` 想 12 得 16）：**异体指针和变形形
    //    用的是同一个 `.rel-link`**。又一次判据比它要描述的东西宽
    //    （`[[criteria-narrower-than-you-think]]`，今天第三次）。
    // ⇒ 只在**关系组自己的容器**里数：从每个 `class="pt-rel-targets">` 切到它后面第一个
    //    `</span></div>`（= 该容器的收尾；组件里只有这一处是「span 紧跟 div 闭合」）。
    name: '🔴 关系不许截断：每个目标都要渲染出来',
    hit: (e, h) => {
      const want = [...e.relations, ...e.senses.flatMap((x: Entry) => x.relations)]
        .reduce((n: number, g: Entry) => n + g.targets.length, 0);
      let got = 0;
      for (const m of h.matchAll(/class="(?:rel-targets|pt-rel-targets)">/g)) {
        const from = m.index! + m[0].length;
        const end = h.indexOf('</span></div>', from);
        const block = h.slice(from, end < 0 ? h.length : end);
        got += (block.match(/class="rel-(?:link|plain)"/g) || []).length;
      }
      return want !== got ? `关系目标共 ${want} 个，页面上只有 ${got} 个` : null;
    },
  },
  {
    name: '🔴 例句出处渲染成了孤立标点（`.` 那族）',
    hit: (_e, h) => {
      // 🔴 2026-08-31：出处行的类名从 `.example-ref` 换成了共用的 `.ex-ref`
      //    （pt 的例句块统一到五门通用标记）。查旧类名 ⇒ **这条断言从此永远绿**。
      //    今天第四次撞「换了标记、断言还查旧类名」——所以两个都认。
      const m = [...h.matchAll(/class="(?:example-ref|ex-ref)">([\s\S]*?)<\/div>/g)]
        .map((x) => text(x[1]).trim());
      const bad = m.filter((x) => x.length < 2);
      return bad.length ? `${bad.length} 条出处只剩标点` : null;
    },
  },
  {
    name: '🔴 隐藏的义项/例句漏到了页面上',
    hit: (e, h) => {
      const t = text(h);
      const rows = db.prepare(
        `SELECT text FROM example WHERE word = ? AND hidden = 1 LIMIT 20`).all(e.word) as
        Array<{ text: string }>;
      const leak = rows.filter((r) => t.includes(r.text.slice(0, 30)));
      return leak.length ? `${leak.length} 条 hidden=1 的例句出现在页面上` : null;
    },
  },
];

// ── 取样：**按形状取，不是随机抽** ──
// 随机抽 300 个词，抽到的绝大多数是没有义项的变形 —— 那样闸里大半条断言从不触发，
// 「全部通过」就成了假绿。⇒ 每一类形状各取一批，保证每条断言都有活可干。
// ⚠️ SQLite 的 `UNION ALL` 分支里**不许带 LIMIT**，每支要包一层子查询。
const LIMIT = Number(process.argv[process.argv.indexOf('--limit') + 1]) || 300;
const PER = Math.ceil(LIMIT / 7);
const arms: Array<[string, string]> = [
  ['多义项词', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
                 WHERE COALESCE(s.hidden,0)=0 GROUP BY d.id
                 ORDER BY COUNT(*) DESC LIMIT ${PER}`],
  ['entry_id 为空的变形（C11）', `SELECT d.word FROM dict d JOIN inflection i ON i.word_id=d.id
                 WHERE i.entry_id IS NULL GROUP BY d.id LIMIT ${PER}`],
  ['巴葡欧葡读音不同', `SELECT d.word FROM dict d JOIN pronunciation p ON p.word_id=d.id
                 WHERE p.region='pt-BR' AND EXISTS(SELECT 1 FROM pronunciation q
                   WHERE q.word_id=d.id AND q.region='pt-PT' AND q.ipa<>p.ipa)
                 GROUP BY d.id LIMIT ${PER}`],
  ['有录音', `SELECT word FROM audio GROUP BY word LIMIT ${PER}`],
  // B31：带标签的例句（128 条）
  ['例句带标签', `SELECT word FROM example WHERE tags IS NOT NULL AND COALESCE(hidden,0)=0
                 GROUP BY word LIMIT ${PER}`],
  ['例句有中文', `SELECT e.word FROM example e
                 JOIN example_gloss g ON g.example_id=e.id AND g.lang='zh'
                 WHERE COALESCE(e.hidden,0)=0 GROUP BY e.word LIMIT ${PER}`],
  // 🔴 2026-08-31 补的第六支。加「异体指针没渲染」那条断言时，五支取样里
  //    **没有一支是奔 alt_of 去的** ⇒ 断言一次都不触发、绿得毫无意义。
  //    这正是本文件开头写的假绿：「每一类形状各取一批，保证每条断言都有活可干」。
  // ⚠️ 分两支取。alt_of 拆级之后（词条级只留 sense_id IS NULL），
  //    只按「有 alt_of」取样会几乎全取到**义项级**的 ⇒ 词条级那条断言又变空。
  //    同一个坑今天踩第二次：**断言分了级，取样就必须跟着分级**。
  ['词条级异体（sense_id 空）', `SELECT d.word FROM dict d JOIN sense_relation r ON r.word_id=d.id
                 WHERE r.kind='alt_of' AND r.sense_id IS NULL GROUP BY d.id LIMIT ${PER}`],
  ['义项级异体', `SELECT d.word FROM dict d JOIN sense_relation r ON r.word_id=d.id
                 WHERE r.kind='alt_of' AND r.sense_id IS NOT NULL GROUP BY d.id LIMIT ${PER}`],
];
const words: string[] = [];
const bucket = new Map<string, number>();
for (const [name, sql] of arms) {
  const got = (db.prepare(sql).all() as Array<{ word: string }>).map((r) => r.word);
  bucket.set(name, got.length);
  for (const w of got) if (!words.includes(w)) words.push(w);
}

const mutate = process.argv.includes('--mutate');
const fails = new Map<string, string[]>();
let n = 0;
for (const w of words) {
  const e = svc.getEntry(w) as Entry | null;
  if (!e) continue;
  n++;
  let html = render(e);
  // ⭐ 变异要**每条断言都打得到**：只抹两个类名，新加的断言就是恒真的
  //    （`[[fix-regression-and-gate]]`：一条永远通过的检查等于没检查）。
  //    ③ 抹掉 `sense-rels` ＝ 义项级关系被拍回词条级；
  //    ④ 把义项级关系原样复制到词条级 ＝ 同一条印两遍那个回归。
  if (mutate) {
    // 🔴 2026-11-26：开关关着时断言已翻面成「不许有 audio-chip」，变异就反过来塞一个。
    html = (HUMAN_AUDIO_ENABLED
      ? html.replace(/class="audio-chip[^"]*"/g, 'class="x"')
      : html + '<button class="audio-chip"></button>')
      .replace(/class="sense-src-lang"/g, 'class="x"')
      .replace(/class="sense-rels"/g, 'class="x"')
      .replace(/class="alt-of-row"/g, 'class="x"')
      .replace(/class="sense-altof"/g, 'class="x"')
      // B31：模拟组件漏写 `<PtExTags>` 那一行
      .replace(EX_CHIP, '');
    // ⑤ 关系组里**少渲染一个目标**（＝ 截断回来了）。
    //    ⚠️ 不能直接 `replace(/class="rel-link"/, …)` —— 全页第一个 `.rel-link`
    //    很可能是异体指针或变形形（断言那边刚因为同一个原因报过 4 条假红）。
    //    必须先定位到 `.rel-targets` 容器里面，再动它的第一个目标。
    const rt = html.indexOf('class="pt-rel-targets">');
    if (rt >= 0) {
      const head = html.slice(0, rt);
      const tail = html.slice(rt).replace(/class="rel-(?:link|plain)"/, 'class="x"');
      html = head + tail;
    }
    const first = e.senses.find((x: Entry) => (x.relations ?? []).length > 0);
    if (first) e.relations = [...e.relations, ...first.relations];
  }
  for (const c of CHECKS) {
    const why = c.hit(e, html);
    if (why) {
      const arr = fails.get(c.name) ?? [];
      if (arr.length < 4) arr.push(`${w}：${why}`);
      fails.set(c.name, arr);
    }
  }
}

console.log(`═══ 契约闸（pt）：渲染出来的 HTML 对不对 ═══\n`);
console.log(`  取样 ${n} 个词（按形状取，不是随机）：` +
  [...bucket].map(([k, v]) => `${k} ${v}`).join(' ／ ') + '\n');
let red = 0;
for (const c of CHECKS) {
  const arr = fails.get(c.name);
  if (!arr) { console.log(`   ✅ ${c.name}`); continue; }
  red++;
  console.log(`   🔴 ${c.name}`);
  for (const x of arr) console.log(`        ${x}`);
}
// B31：例句标签**全值域**查漏（不靠抽到哪页）
{
  const keys = new Set((db.prepare('SELECT DISTINCT tags FROM example WHERE tags IS NOT NULL').all() as Array<{ tags: string }>)
    .flatMap((r) => r.tags.split('|')));
  const nolab = [...keys].filter((k) => !PT_EXAMPLE_TAG_LABELS[k]);
  if (nolab.length) { red++; console.log(`   🔴 例句标签值域里有键没有中文名（全库）：${nolab.join('、')}`); }
  else console.log(`   ✅ 例句标签全值域 ${keys.size} 个键都有中文名（B31）`);
}
console.log(red ? `\n🔴 ${red} 条红` : `\n✅ 全部通过（${CHECKS.length} 条断言）`);
if (mutate) console.log(`\n（--mutate：抹掉 audio-chip / sense-src-lang / sense-rels / alt-of-row / sense-altof 五个类名，`
  + `把义项级关系复制到词条级，再从关系组里抹掉一个目标，上面应有 ≥7 条红）`);
process.exit(mutate ? 0 : (red ? 1 : 0));
