/**
 * 德语展示层契约闸：把真实数据喂进 React 组件、渲染成 HTML，再断言。2026-09-04（阶段 8）。
 * 2026-12-10 de 美化：整套按 `docs/DISPLAY_STANDARD.md` 重写（释义统计/词源分支/
 * ClampText/仅显示释义/词形 WordFormsSection/出处 `——`/词汇关系两列 grid/习语分区）。
 *
 * ═══ 为什么数据层的回归闸不够 ═══
 * `de/tests/test_no_regression.py` 的 L 组守的是「`german.ts` 里有没有 `FROM sense`」——
 * 那只能证明**代码里写了**，证明不了**渲染出来有**。这两件事差着一个组件。
 *
 * 已知真实案例，全是「库里全对、接口全对、页面上没有」：
 *   · it `TVTB` 有两条义项却整块不渲染 —— 组件里一个 `entry.isLemma &&` 挡住 8,552 个词形；
 *   · it 意语原文导了 89,531 条、接口一直在返回，**组件那一行漏了写**，用户问了才发现；
 *   · fr 库里 39 万条录音 URL，而 `french.ts` 里 `FROM audio` 出现 **0 次**；
 *   · **de 是其中最严重的**：同一个 `entry.isLemma &&` 挡住 **124,291 个词形**。
 *
 * ═══ de 独有、别的语种的闸够不到的四条 ═══
 *   ① **释义不许被 `is_lemma` 挡住**（124,291 个有义项的词形 `is_lemma=0`）；
 *   ② **构词必须与变形分区**（`kind='derivation'`，收尾单 C13）：
 *      `Häuslein ← Haus 指小词` 混进变形区，读者会以为它是格形式；
 *   ③ **`alt_of` 只许出现在义项里**（de 的 8,917 条全部挂在义项上）；
 *   ④ **习语/谚语不进词汇关系表**（标准 §7.1）—— de 的关系边里有
 *      `expression` 13,262 / `proverb` 1,095，单独成「习语与谚语」区。
 *
 * ═══ 用法（仓库根目录）═══
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-de.tsx
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-de.tsx --limit 400
 *     npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-de.tsx --mutate
 *
 * ⚠️ `--tsconfig` 不能省：仓库根目录没有 tsconfig.json，tsx 找不到 jsx: "react-jsx"。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import {
  DE_EXAMPLE_TAG_LABELS, DE_RELATION_LABELS, DE_REGION_LABELS, REGISTER_LABELS,
  DE_GENDER_LABELS, DE_ARTICLE, deGenderKey, DE_IDIOM_RELATION_KINDS,
} from '@synapse-dict/dict-labels';
import {
  GermanEntryView, capAudios, HUMAN_AUDIO_ENABLED, headGenderOf, deDistinctReadings, deRefText,
} from './App';

const svc = getService('de') as unknown as {
  getEntry(w: string): unknown;
  db: { prepare(s: string): { all(...a: unknown[]): unknown[] } };
};
const db = svc.db;
type Entry = Record<string, any>;
type Check = { name: string; hit: (e: Entry, html: string) => string | null };

function render(entry: Entry): string {
  return renderToStaticMarkup(createElement(GermanEntryView, {
    entry: entry as never, speakLocale: 'de-DE', onWord: () => {}, speak: () => {},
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

const EX_CHIP = /<span class="ex-chip">([^<]*)<\/span>/g;
// 2026-12-14：kind → 展示分组改成**一对一**（用户定：五类各自成组）。
const DE_PHRASE_GROUP: Record<string, string> = {
  collocation: '搭配', expression: '固定表达', idiom: '习语',
  proverb: '谚语', saying: '格言',
};
/** 页面上 `.phrase-item` 里的短语文本（去掉中文与标签）。 */
const collocItemTexts = (h: string): string[] =>
  [...h.matchAll(/<li class="phrase-item">[\s\S]*?<\/li>/g)].map((m) => {
    const t = /class="phrase-text[^"]*"[^>]*>([\s\S]*?)<\/(?:a|button|span)>/.exec(m[0]);
    return t ? text(t[1]) : '';
  });
const isColloc = (x: Entry) => (x.tags ?? '').split('|').includes('collocation');
/** 页面上「词形」板块那一段。 */
const formsSection = (h: string) => /<section class="entry-section entry-forms[\s\S]*?<\/section>/.exec(h)?.[0] ?? '';

const CHECKS: Check[] = [
  {
    // B31（2026-11-07）：源头例句标签（de 只有「转义」）。按**块**对（fr/pt 同款）：
    //    每个 `ex-de` 块剥掉 chip 后的原句 ↔ 接口里同一句的 tags，chip 必须逐个一致。
    name: '🔴 例句块的标签胶囊与该句源头标签不一致（B31）',
    hit: (e, h) => {
      const exs = e.examples as Array<{ text: string; tags: string | null }>;
      const nolab = exs.flatMap((x) => (x.tags ?? '').split('|').filter((k) => k && !DE_EXAMPLE_TAG_LABELS[k]));
      if (nolab.length) return `例句标签键没有中文名：${[...new Set(nolab)].join('、')}`;
      // 🔴 先按**数量**问一遍（变异会抹掉 `ex-de` 类名，下面的逐块比对就找不到块了）：
      //    有标签例句却一个胶囊都没有，一定是 `<DeExTags>` 那行漏了。
      const tagged = exs.filter((x) => (x.tags ?? '').split('|').some((k) => DE_EXAMPLE_TAG_LABELS[k]));
      const chipsAll = count(h, /<span class="ex-chip">/g);
      if (tagged.length > 0 && chipsAll === 0) {
        return `${tagged.length} 条带标签例句，页面一个标签胶囊都没有`;
      }
      for (const m of h.matchAll(/<div class="ex-de" lang="de">([\s\S]*?)<\/div>/g)) {
        const chips = [...m[1].matchAll(EX_CHIP)].map((c) => c[1]);
        const body = text(m[1].replace(EX_CHIP, ''));
        const x = exs.find((y) => norm(y.text) === body);
        const want = (x?.tags ?? '').split('|').filter(Boolean).map((k) => DE_EXAMPLE_TAG_LABELS[k]);
        if (chips.join('|') !== want.join('|')) {
          return `「${body.slice(0, 30)}」印了 [${chips.join('、')}]，应为 [${want.join('、')}]`;
        }
      }
      return null;
    },
  },
  {
    name: '🔴 ① 有义项却整块释义不渲染（`is_lemma` 挡住 124,291 个词形那个形状）',
    hit: (e, h) => (e.senses.length > 0 && !/class="sense-zh"/.test(h))
      ? `${e.senses.length} 条义项，HTML 里一条 .sense-zh 都没有` : null,
  },
  {
    // ⭐ 上一条只问「有没有」，这一条问「**几条就该有几条**」——
    //    少一条（被某个 filter 悄悄吃掉）也红。
    name: '🔴 中文释义条数与渲染出来的对不上',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.zh).length;
      const got = count(h, /class="sense-zh"/g);
      return want > 0 && got < want ? `有中文的义项 ${want}，渲染 ${got}` : null;
    },
  },
  {
    // 2026-12-10（de 词头，对齐 es/it/fr/pt）：性别读义项层；组合码 `f/m` 先归一，
    //    页面上不许印原码「f/m性」（全库 1,879 个词条、38 种写法）。
    name: '🔴 词头性别徽标必须等于 deGenderKey(headGenderOf(…))',
    hit: (e, h) => {
      const want = deGenderKey(headGenderOf(e.gender, e.senses.map((s: Entry) => s.gender)));
      const m = /<span class="badge g g-([^"]*)"[^>]*>([^<]*)<\/span>/.exec(h);
      if (!m) return null;
      if (m[1] !== want) return `词头印的是 ${m[1]}，判据算出来是 ${want ?? 'null（不该印）'}`;
      // 2026-12-15（用户定）：性别确定时冠词直接显示在徽标里（`阴性 · die`）。
      const wantText = want ? `${DE_GENDER_LABELS[want] || want}性 · ${DE_ARTICLE[want] || want}` : null;
      if (m[2].trim() !== wantText) return `词头性别徽标文字「${m[2].trim()}」，应为「${wantText}」`;
      // 2026-12-15（用户定）：徽标文字已完整，不许再挂 title —— `.badge[title]` 是 cursor:help，
      // macOS 上会显示成问号光标（用户看 Haus 的「中性 · das」时发现）。
      if (/\btitle=/.test(m[0])) return '性别徽标还带着 title 属性 → 会触发 help 问号光标';
      return null;
    },
  },
  {
    // 2026-12-10（de 义项，G48）：词头无性别 / mf / 与词头不同 → 必须显示。
    // ⚠️ de 的 `sense.gender` 目前全库 0 行 ⇒ 期望值恒 0；判据仍按标准写。
    name: '🔴 该显示的义项性别必须显示（词头无性别 / mf / 不同）',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.gender && (e.gender == null
        || e.gender === 'mf' || s.gender !== e.gender)).length;
      const got = count(h, /<span class="sense-chip g g-[a-z/]+">/g);
      return got !== want ? `应有 ${want} 个义项性别胶囊，页面只有 ${got} 个` : null;
    },
  },
  {
    name: '🔴 释义标题必须报「共 N 条」',
    hit: (e, h) => (e.senses.length > 0
      && !/class="section-count">（共 \d+ 条/.test(h))
      ? `有 ${e.senses.length} 条义项，标题却没报条数` : null,
  },
  {
    // 2026-12-10：多词源必须有 ├/└ 分组；否则同形异源会糊成一块（de 实测 2,131 个词）。
    name: '🔴 多词源必须有 ├/└ 分组',
    hit: (e, h) => {
      const keys = new Set(e.senses.map((s: Entry) => s.etymKey).filter(Boolean));
      if (keys.size < 2) return null;
      return /etym-group-mid|etym-group-end/.test(h) ? null
        : `${keys.size} 支词源，页面没有分支符`;
    },
  },
  {
    name: '🔴 无义项页必须有「释义」标题',
    hit: (e, h) => (e.senses.length === 0
      && Object.keys(e.etymologyTexts ?? {}).length > 0
      && /etym-orphan-note/.test(h)
      && !/<h3>释义(?:<|\s)/.test(h))
      ? '整页无义项，却没有「释义」板块标题' : null,
  },
  {
    name: '🔴 无义词源必须渲染「0 条」块',
    hit: (e, h) => {
      if (e.senses.length > 0) return null;
      const n = Object.keys(e.etymologyTexts ?? {}).length;
      if (n === 0) return null;
      return /etym-orphan-note/.test(h) ? null : `${n} 条词源正文，页面没有「0 条」块`;
    },
  },
  {
    name: '🔴 德语原文释义没渲染（it 漏了 89,531 条那个形状）',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.de).length;
      const got = count(h, /class="sense-src[^"]*" lang="de"/g);
      return want > 0 && got < want ? `有德语原文的义项 ${want}，渲染 ${got}` : null;
    },
  },
  {
    name: '🔴 英文对应词没渲染',
    hit: (e, h) => {
      const want = e.senses.filter((s: Entry) => s.en).length;
      const got = count(h, /class="sense-src[^"]*" lang="en"/g);
      return want > 0 && got < want ? `有英文的义项 ${want}，渲染 ${got}` : null;
    },
  },
  {
    // 收窄成**逐行查**：词源正文也复用 `.sense-src-lang`（同一个东西就该长同一个样），
    // 全页计数会把词源行算进来（pt 那轮报过「19 条源语言行、23 个语种标签」）。
    name: '🔴 源语言行没有语种标签（fr 收尾单 C29 那个形状）',
    hit: (e, h) => {
      const rows = [...h.matchAll(/<div class="sense-src[^"]*"[^>]*>([\s\S]*?)<\/div>/g)];
      const want = e.senses.filter((s: Entry) => s.de || s.en).length;
      if (rows.length < want) return `应有 ${want} 条源语言行，页面只有 ${rows.length} 条`;
      const bare = rows.filter((m) => !m[1].includes('class="sense-src-lang"'));
      return bare.length
        ? `${rows.length} 条源语言行里有 ${bare.length} 条没有语种标签` : null;
    },
  },
  {
    // 2026-12-10：读音区合并进词头行（原来是一块独立的「读音」），
    //    判据按**去重后的读音**算 —— 12,872 个词按词性分出多行，其中读音真的不同的只有 1,215 个。
    name: '🔴 音标没渲染 / 去重后的读音条数对不上',
    hit: (e, h) => {
      const uniq = deDistinctReadings(e.readings as Array<{ ipa: string; region: string | null }>);
      if (uniq.length === 0) return null;
      const got = count(h, /class="phonetic-value"/g);
      if (got !== uniq.length) return `${uniq.length} 条去重读音，页面上 ${got} 个音标`;
      const t = text(h);
      const miss = uniq.filter((r) => !t.includes(r.ipa)).map((r) => r.ipa);
      return miss.length ? `页面缺读音 ${miss.slice(0, 3).join(' / ')}` : null;
    },
  },
  {
    // 带地区的读音必须标出地区（读者要能分清哪条是奥地利/瑞士读音）。
    name: '🔴 带地区的读音没标地区',
    hit: (e, h) => {
      const uniq = deDistinctReadings(e.readings as Array<{ ipa: string; region: string | null }>);
      const withRegion = uniq.filter((r) => r.region);
      if (withRegion.length === 0) return null;
      // 判据按**元素**数（`.phonetic-label` 主/前二 + `.phonetic-region` 展开后的其余），
      // 不按文字查 —— 文字版对变异结构性失明（标签还在，只是没挂在读音上）。
      const got = count(h, /class="phonetic-(?:label|region)"/g);
      return got !== withRegion.length
        ? `带地区的读音 ${withRegion.length} 条，页面只有 ${got} 个地区标签` : null;
    },
  },
  {
    // 期望值走展示层那份唯一的限量规则（`capAudios`），不在这里重算 ——
    // pt 那轮就是因为闸自己算了一份，「每地区最多 2 条」加进来后当场报假红。
    name: '🔴 录音没渲染 / 数量对不上（fr 那次 39 万条一个用户看不见）',
    hit: (e, h) => {
      const want = capAudios(e.audio as Array<{ url: string | null; region?: string | null }>).length;
      const got = count(h, /class="audio-chip"/g);
      // 2026-11-26：总开关关着时这条**翻面**成「一个都不许有」，不是跳过。
      if (!HUMAN_AUDIO_ENABLED) {
        return got === 0 ? null : `真人录音开关已关，页面却还渲染了 ${got} 个播放按钮`;
      }
      return want > 0 && got !== want ? `可渲染录音 ${want} 条，页面上 ${got} 个播放按钮` : null;
    },
  },
  {
    // 2026-12-10：例句两块（义项级 / 「其他例句」）都用 `CollapsibleExamples`，
    //    判据只问「该出现的那句话，页面上有没有」，不数会随布局漂的类名。
    name: '🔴 例句没渲染',
    hit: (e, h) => {
      const n = e.examples.filter((x: Entry) => !isColloc(x)).length;
      return n > 0 && !/class="sense-example"/.test(h)
        ? `${n} 条例句，HTML 里一条都没有` : null;
    },
  },
  {
    name: '🔴 例句有中文却没渲染出来',
    hit: (e, h) => {
      const t = text(h);
      const shown = e.examples.filter((x: Entry) => !isColloc(x));
      const miss = shown.filter((x: Entry) => x.zh && !t.includes(norm(x.zh).slice(0, 20)));
      return miss.length
        ? `该显示的 ${shown.length} 条里，有中文却没出现在页面上的 ${miss.length}（如「${miss[0].zh.slice(0, 18)}」）`
        : null;
    },
  },
  {
    // 2026-12-10（出处首次上页面，标准 §5.3）：`—— ref` 放在中文译文最下面。
    //    期望集只算**非搭配**例句 —— 拆进搭配区的不走例句行（de 目前 0 条）。
    name: '🔴 例句有出处却没渲染（或没带「——」）',
    hit: (e, h) => {
      const shown = e.examples.filter((x: Entry) => !isColloc(x) && deRefText(x.ref));
      const t = text(h);
      const miss = shown.filter((x: Entry) => {
        const ref = deRefText(x.ref) as string;
        return !t.includes(norm(ref).slice(0, 24));
      });
      if (miss.length) return `${shown.length} 条带出处的例句里，有 ${miss.length} 条的出处没渲染`;
      return /class="ex-ref"><span class="ex-ref-from">——<\/span>/.test(h) || shown.length === 0
        ? null : '出处行没有「——」引导';
    },
  },
  {
    name: '🔴 出处渲染成了孤立标点（`.` 那族）',
    hit: (_e, h) => {
      const m = [...h.matchAll(/class="ex-ref">([\s\S]*?)<\/div>/g)]
        .map((x) => text(x[1]).replace(/^——\s*/, '').trim());
      const bad = m.filter((x) => x.length < 2);
      return bad.length ? `${bad.length} 条出处只剩标点` : null;
    },
  },
  {
    // B41（用户 2026-12-07 定）：LLM 生成的搭配词条页不显示。de 的搭配表 100% 是 LLM
    //    （16,783 条），例句里 `collocation` 标签 0 条 ⇒ 词条页**没有搭配区**。
    name: '🔴 B41：LLM 生成的搭配漏到了词条页',
    hit: (e, h) => {
      if ((e.collocations ?? []).length === 0) return null;
      // ⚠️ 判据看的是**搭配区本身**，不是「文本里有没有这个词」——
      //    `zu Hause` / `kommen aus` 这类搭配的字符串本来就会出现在例句里，
      //    按文本查会报一批假红（第一版实测 31 条）。
      if (/class="phrase-list"/.test(h)) {
        return `${(e.collocations as Entry[]).length} 条 llm:doubao 搭配，页面出现了搭配区`;
      }
      // B42 的替代层（例句里带 collocation 标签）仍然允许 —— de 目前 0 条。
      return null;
    },
  },
  {
    // 2026-12-10：词形板块两槽（所属词条 / 变化形式）。
    name: '🔴 所属词条没渲染（`inflections` 非空就必须有 .de-infl-notes）',
    hit: (e, h) => (e.inflections.length > 0 && !/class="infl-notes de-infl-notes"/.test(h))
      ? `${e.inflections.length} 条变形，HTML 里没有 .de-infl-notes` : null,
  },
  {
    // 有释义的词：三类原形的核心形式必须出现在「词形」板块里。
    // 判据走 dict 列（复数/属格/过去式/过去分词/比较级/最高级），不重算展示层的挑选规则。
    name: '🔴 变化形式没渲染（复数/属格/过去式/过去分词/比较级/最高级）',
    hit: (e, h) => {
      if (e.senses.length === 0) return null;
      const sec = text(formsSection(h));
      const pos = String(e.pos ?? '').split('/');
      const want: string[] = [];
      if (pos.some((p: string) => p === 'n' || p === 'name')) {
        if (e.plural) want.push(e.plural);
        if (e.genitive) want.push(e.genitive);
      }
      if (pos.includes('v')) {
        if (e.praeteritum) want.push(e.praeteritum);
        if (e.partizip2) want.push(e.partizip2);
      }
      if (pos.includes('adj') && !pos.includes('v')) {
        if (e.comparative) want.push(e.comparative);
        if (e.superlative) want.push(e.superlative);
      }
      // 多性别名词：每个变体的属格/复数也必须在页面上（不拍平）。
      for (const v of (e.nounVariants ?? []) as Entry[]) {
        if (v.gen) want.push(v.gen);
        if (v.pl) want.push(v.pl);
      }
      const miss = want.filter((x) => !sec.includes(x));
      return miss.length ? `变化形式缺 ${miss.slice(0, 4).join(' / ')}` : null;
    },
  },
  {
    name: '🔴 词形变化没渲染（无释义的变形页）',
    hit: (e, h) => (e.senses.length === 0 && e.forms.length > 0 && !/class="form-list"/.test(h))
      ? `${e.forms.length} 个形式，HTML 里没有 .form-list` : null,
  },
  {
    // 🔴 C38 的反方向：`stellen ← stehen` 是构词，不是 `stehen` 的变形。
    //    只在「词形」板块里查 —— 构词区当然会印这些词。
    name: '🔴 ② 构词漏进了「变化形式」栏（反方向，C38）',
    hit: (e, h) => {
      if (!e.derivedForms || e.derivedForms.length === 0) return null;
      // ⚠️ 只看**正向槽**（变化形式），不看整个「词形」板块 —— 逆向槽「所属词条」里
      //    出现同一个词是合法的：`Häusle` 既是 `Haus` 的指小派生，也被源头记成
      //    `Haus` 的一个「异体形式」。第一版查整块，Haus 当场报 2 条假红。
      const sec = formsSection(h);
      const i = sec.indexOf('form-row-label">变化形式');
      if (!sec || i < 0) return null;
      const slot = text(sec.slice(i));
      const leak = (e.derivedForms as Entry[]).filter((d) => slot.includes(d.form));
      return leak.length ? `${leak.length} 条构词漏进了变化形式（如 ${leak[0].form}）` : null;
    },
  },
  {
    name: '🔴 ② 构词混进了变形区（收尾单 C13，读者会当成格形式）',
    hit: (e, h) => {
      if (e.derivations.length === 0) return null;
      // 按「所属词条」槽的**标题**定位，不按 `.de-infl-notes` 类名 ——
      // 类名会被变异抹掉，按类名找会让这条断言在变异下恒绿（假绿）。
      const sec = formsSection(h);
      const i = sec.indexOf('form-row-label">所属词条');
      if (!sec || i < 0) return null;
      const j = sec.indexOf('form-row-label">变化形式', i);
      const inInfl = text(sec.slice(i, j < 0 ? undefined : j));
      const leak = (e.derivations as Entry[]).filter((d) => inInfl.includes(d.base));
      return leak.length ? `${leak.length} 条构词漏进了变形区（如 ${leak[0].base}）` : null;
    },
  },
  {
    name: '🔴 ② 有构词却没有构词区',
    hit: (e, h) => ((e.derivations.length > 0 && !/class="de-infl-list"/.test(h))
      || (e.derivedForms.length > 0 && !/class="de-form-grid"/.test(h)))
      ? `${e.derivations.length} 条构词来源 / ${e.derivedForms.length} 条派生词，页面缺对应区块` : null,
  },
  {
    name: '🔴 ③ 义项级异体没渲染',
    hit: (e, h) => {
      const want = (e.senses as Entry[]).filter((s) => (s.altOf ?? []).length > 0).length;
      const got = count(h, /class="sense-altof"/g);
      return want > 0 && got < want ? `有异体的义项 ${want}，渲染 ${got}` : null;
    },
  },
  {
    // de 的 alt_of **全部挂在义项上**（词条级 0 条）。词条级关系区里若冒出 alt_of，
    // 就是把义项级的话升级成了词条级断言 —— pt `banco` 页顶印出错话的形状。
    name: '🔴 ③ `alt_of` 冒到了词条级关系区',
    hit: (_e, h) => {
      const sec = /<section class="entry-section de-entry-relations[\s\S]*?<\/section>/.exec(h)?.[0] ?? '';
      return /异体|alt_of/.test(sec) ? '词条级关系区里出现了异体' : null;
    },
  },
  {
    name: '🔴 词汇关系没渲染',
    hit: (e, h) => (e.relations.filter((g: Entry) => !DE_IDIOM_RELATION_KINDS.has(g.kind)).length > 0
      && !/class="rel-group de-rel-row"/.test(h))
      ? `${e.relations.length} 组词条级关系，HTML 里没有 .de-rel-row` : null,
  },
  {
    // 2026-12-10：关系名统一带「词」，不许印英文原串；词条级与义项级一个值域都不能漏。
    name: '🔴 关系分组名必须是带「词」的中文（全值域）',
    hit: (e, h) => {
      const kinds = [
        ...e.relations.map((g: Entry) => g.kind),
        ...e.senses.flatMap((s: Entry) => (s.relations ?? []).map((g: Entry) => g.kind)),
      ];
      const missing = [...new Set(kinds)].filter((k) => !DE_RELATION_LABELS[k as string]);
      if (missing.length) return `关系 kind 没有中文名：${missing.join('、')}`;
      const labels = new Set(Object.values(DE_RELATION_LABELS));
      const shown = [...h.matchAll(/class="rel-kind">([^<]*)</g)].map((m) => m[1]);
      const bad = shown.filter((x) => !labels.has(x));
      return bad.length ? `页面出现非统一关系名：${[...new Set(bad)].slice(0, 5).join('、')}` : null;
    },
  },
  {
    // 2026-12-11 P1：多词表达从 `collocation` 表出（B 的 expressions/proverbs + C 的短语词条）。
    //    旧的「关系边习语」不再画第二遍；这条断言守「接口给了的可见行，页面必须显示」。
    name: '🔴 可见的多词表达必须渲染（文本 + 中文）',
    hit: (e, h) => {
      const items = (e.collocations ?? []) as Entry[];
      if (items.length === 0) return null;
      const shown = collocItemTexts(h);
      const missText = items.filter((c) => !shown.some((x) => norm(x).includes(norm(c.text))));
      if (missText.length) {
        return `${items.length} 条可见表达里 ${missText.length} 条没渲染（如「${missText[0].text.slice(0, 30)}」）`;
      }
      const t = text(h);
      const withZh = items.filter((c) => c.zh);
      const missZh = withZh.filter((c) => !t.includes(norm(c.zh).slice(0, 20)));
      return missZh.length ? `${withZh.length} 条带中文的表达里 ${missZh.length} 条中文没渲染` : null;
    },
  },
  {
    // B41：LLM 行全下线（hidden=1）——词条页/详情/搜索都不许出现。
    name: '🔴 LLM 搭配行（hidden=1）漏到了页面',
    hit: (e, h) => {
      const hidden = db.prepare("SELECT text FROM phrase WHERE word_id=? AND hidden=1")
        .all(e.id) as Array<{ text: string }>;
      if (hidden.length === 0) return null;
      const visible = new Set(((e.collocations ?? []) as Entry[]).map((c) => norm(c.text)));
      const shown = collocItemTexts(h).map(norm);
      // ⚠️ 用**相等**不用包含：`zu Hause` 是隐藏的 LLM 行，但 `noch zu Hause wohnen`
      //    是可见的 B 行，包含关系会把后者误报成泄漏（第一版 15 条假红）。
      const leak = hidden.filter((r) => !visible.has(norm(r.text))
        && shown.includes(norm(r.text)));
      return leak.length
        ? `${leak.length} 条 hidden=1 的搭配出现在页面上（如「${leak[0].text.slice(0, 30)}」）` : null;
    },
  },
  {
    name: '🔴 多词表达的 kind 分组不对（搭配 / 固定表达 / 谚语）',
    hit: (e, h) => {
      const items = (e.collocations ?? []) as Entry[];
      if (items.length === 0) return null;
      const sec = /<section class="entry-section de-phrases[\s\S]*?<\/section>/.exec(h)?.[0] ?? '';
      if (!sec) return '有多词表达，页面没有 .de-phrases 板块';
      const missing = [...new Set(items.map((c) => DE_PHRASE_GROUP[c.kind]))]
        .filter((g) => g && !sec.includes(`>${g}<`));
      return missing.length ? `缺少分组标题：${missing.join('、')}` : null;
    },
  },
  {
    // 🔴 2026-12-11（用户定）：多词表达比搭配重要 —— 板块排在「其他例句 / 词汇关系 / 搭配」之前。
    name: '🔴 多词表达必须排在「其他例句 / 词汇关系 / 搭配」之前',
    hit: (_e, h) => {
      // ⚠️ 按**标题**定位，不按类名 —— 类名会被变异抹掉（上一轮就是这样假绿过）。
      const idio = h.indexOf('<h3>多词表达</h3>');
      if (idio < 0) return null;
      const later: Array<[string, number]> = [
        ['搭配', h.indexOf('<h3>搭配</h3>')],
        ['其他例句', h.indexOf('class="entry-section examples-section"')],
        ['词汇关系', h.indexOf('class="entry-section de-entry-relations"')],
      ];
      const early = later.filter(([, i]) => i >= 0 && i < idio).map(([n]) => n);
      return early.length ? `${early.join('、')}排在多词表达之前` : null;
    },
  },
  {
    // 反向的那一半：词条级区块只许画**没有义项归属**的那批。
    name: '🔴 同一条关系在词条级和义项级各印了一遍',
    hit: (e, h) => {
      const inSense = new Set<string>();
      for (const x of e.senses) {
        for (const g of (x.relations ?? [])) {
          if (DE_IDIOM_RELATION_KINDS.has(g.kind)) continue;
          for (const t of g.targets) inSense.add(`${g.kind}\u0000${t.word}`);
        }
      }
      const dup = e.relations.filter((g: Entry) => !DE_IDIOM_RELATION_KINDS.has(g.kind)).flatMap((g: Entry) =>
        g.targets.filter((t: Entry) => inSense.has(`${g.kind}\u0000${t.word}`))
                 .map((t: Entry) => `${g.kind}:${t.word}`));
      // ⚠️ 不要求页面上有 `.de-rel-row`：重复本身就是要报的缺陷，
      // 加这个前置条件会让它在「类名也被改坏」的变异下恒绿（假绿）。
      return dup.length
        ? `词条级重复了义项级的 ${dup.length} 条（如 ${dup[0]}）` : null;
    },
  },
  {
    // 一个目标都不许少（`__EXPAND_ALL__` 下所有折叠展开）。
    // ⚠️ 只在关系组自己的容器里数 —— `.rel-link` 也被异体/词形复用，
    //    全页一数必然多（pt 那轮「想 27 得 28」）。
    name: '🔴 关系不许截断：每个目标都要渲染出来',
    hit: (e, h) => {
      // 习语/谚语已进多词表达表、不再画在关系区 ⇒ 关系截断只算「词」的关系。
      const want = [...e.relations, ...e.senses.flatMap((x: Entry) => x.relations ?? [])]
        .filter((g: Entry) => !DE_IDIOM_RELATION_KINDS.has(g.kind))
        .reduce((n: number, g: Entry) => n + g.targets.length, 0);
      let got = 0;
      for (const m of h.matchAll(/class="de-rel-targets">/g)) {
        const from = m.index! + m[0].length;
        const end = h.indexOf('</span></div>', from);
        const block = h.slice(from, end < 0 ? h.length : end);
        got += (block.match(/class="rel-(?:link|plain)"/g) || []).length;
      }
      return want !== got ? `关系目标共 ${want} 个，页面上只有 ${got} 个` : null;
    },
  },
  {
    name: '🔴 隐藏的例句漏到了页面上',
    hit: (e, h) => {
      const t = text(h);
      const rows = db.prepare(
        `SELECT text FROM example WHERE word = ? AND hidden = 1 LIMIT 20`).all(e.word) as
        Array<{ text: string }>;
      const leak = rows.filter((r) => t.includes(norm(r.text).slice(0, 30)));
      return leak.length ? `${leak.length} 条 hidden=1 的例句出现在页面上` : null;
    },
  },
];

// ── 取样：**按形状取，不是随机抽** ──
// 随机抽 300 个词，抽到的绝大多数是没有义项的变形 —— 那样闸里大半条断言从不触发，
// 「全部通过」就成了假绿。⇒ 每一类形状各取一批，保证每条断言都有活可干。
// ⚠️ SQLite 的 `UNION ALL` 分支里不许带 LIMIT，每支要包一层子查询 —— 这里索性各查各的。
const LIMIT = Number(process.argv[process.argv.indexOf('--limit') + 1]) || 380;
const PER = Math.ceil(LIMIT / 12);
const arms: Array<[string, string]> = [
  // 🔴 第一支就是 124,291 那批：**有义项但 `is_lemma=0`**。
  ['有义项但 is_lemma=0（124,291 那批）',
    `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      WHERE d.is_lemma=0 GROUP BY d.id LIMIT ${PER}`],
  ['多义项词', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      GROUP BY d.id ORDER BY COUNT(*) DESC LIMIT ${PER}`],
  // 2026-12-10：多词源（├/└ 那条断言的取样；没有这一支它永远空过）。
  ['多词源', `SELECT d.word FROM dict d JOIN etymology e ON e.word_id=d.id
      GROUP BY d.id HAVING COUNT(DISTINCT e.edition || ':' || e.etym_no) > 1 LIMIT ${PER}`],
  ['有德语原文释义', `SELECT d.word FROM dict d JOIN sense s ON s.word_id=d.id
      JOIN sense_gloss g ON g.sense_id=s.id AND g.lang='de' GROUP BY d.id LIMIT ${PER}`],
  ['多读音', `SELECT d.word FROM dict d JOIN pronunciation p ON p.word_id=d.id
      GROUP BY d.id HAVING COUNT(DISTINCT p.ipa)>1 LIMIT ${PER}`],
  ['带地区的读音', `SELECT d.word FROM dict d JOIN pronunciation p ON p.word_id=d.id
      WHERE p.region IS NOT NULL GROUP BY d.id LIMIT ${PER}`],
  ['有录音', `SELECT word FROM audio GROUP BY word LIMIT ${PER}`],
  // 词条级关系 >200 条的（旧 LIMIT 200 那个形状）—— 不取这一支，截断那条断言永远空过。
  ['词条级关系 >200', `SELECT d.word FROM dict d JOIN (SELECT word_id FROM sense_relation
     WHERE sense_id IS NULL AND COALESCE(hidden,0)=0 GROUP BY word_id HAVING COUNT(*) > 200 LIMIT 8) x
     ON x.word_id = d.id`],
  ['例句带标签', `SELECT word FROM example WHERE tags IS NOT NULL AND COALESCE(hidden,0)=0
      GROUP BY word LIMIT ${PER}`],
  ['例句有中文', `SELECT e.word FROM example e
      JOIN example_gloss g ON g.example_id=e.id AND g.lang='zh'
      WHERE COALESCE(e.hidden,0)=0 GROUP BY e.word LIMIT ${PER}`],
  ['例句有出处', `SELECT word FROM example WHERE ref IS NOT NULL AND ref<>''
      AND COALESCE(hidden,0)=0 GROUP BY word LIMIT ${PER}`],
  // C13：没有这一支，「构词混进变形区」那两条断言就是恒真的。
  ['有构词 derivation', `SELECT d.word FROM dict d JOIN inflection i ON i.word_id=d.id
      WHERE i.kind='derivation' GROUP BY d.id LIMIT ${PER}`],
  ['有派生词（反方向）', `SELECT d.word FROM dict d JOIN inflection i ON i.base_id=d.id
      WHERE i.kind='derivation' GROUP BY d.id LIMIT ${PER}`],
  ['义项级异体 alt_of', `SELECT d.word FROM dict d JOIN sense_relation r ON r.word_id=d.id
      WHERE r.kind='alt_of' AND r.sense_id IS NOT NULL GROUP BY d.id LIMIT ${PER}`],
  // 2026-12-11 P1：多词表达的两条来源各取一支 —— 没有它们，新断言永远空过。
  ['有多词表达（可见）', `SELECT d.word FROM dict d JOIN phrase c ON c.word_id=d.id
      WHERE c.hidden=0 GROUP BY d.id ORDER BY COUNT(*) DESC LIMIT ${PER}`],
  ['有 C 链接（短语词条）', `SELECT d.word FROM dict d JOIN phrase c ON c.word_id=d.id
      WHERE c.src='dict:phrase-entry' GROUP BY d.id LIMIT ${PER}`],
  ['多性别名词', `SELECT word FROM dict WHERE noun_variants IS NOT NULL AND noun_variants<>''
      LIMIT ${PER}`],
  // 无义项的变形页：词形变化列表（`.form-list`）那条断言只在这一支里有活干。
  ['无义项但有词形', `SELECT d.word FROM dict d JOIN inflection i ON i.base_id=d.id
      WHERE NOT EXISTS(SELECT 1 FROM sense s WHERE s.word_id=d.id) GROUP BY d.id LIMIT ${PER}`],
  ['所属词条 >24 条', `SELECT d.word FROM dict d JOIN inflection i ON i.word_id=d.id
      GROUP BY d.id HAVING COUNT(DISTINCT i.base) > 24 LIMIT ${PER}`],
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
const counts = new Map<string, number>();
let n = 0;
for (const w of words) {
  const e = svc.getEntry(w) as Entry | null;
  if (!e) continue;
  n++;
  let html = render(e);
  // ⭐ 变异要**每条断言都打得到**：只抹一两个类名，新加的断言就是恒真的
  //    （`[[fix-regression-and-gate]]`：一条永远通过的检查等于没检查）。
  if (mutate) {
    // 顺序变异：把「多词表达」整块挪到页尾（用户 2026-12-11 定的顺序被推翻）。
    const idiomSec = /<section class="entry-section de-phrases"[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0];
    if (idiomSec) html = html.replace(idiomSec, '') + idiomSec;
    html = html
      .replace(/class="sense-zh"/g, 'class="x"')
      // ⚠️ 原文行现在套着 `ClampText`，类名是 `sense-src is-clamped` ⇒ 必须允许额外类名，
      //    否则这两条变异打空、两条断言在变异下恒绿（第一版就是这样）。
      .replace(/class="sense-src[^"]*" lang="de"/g, 'class="x"')
      .replace(/class="sense-src[^"]*"[^>]*lang="en"/g, 'class="x"')
      // 模拟修复之前的状态：源语言行只有正文、没有语种徽标（照 contract-check-fr 那条）
      .replace(/<span class="sense-src-lang">\w+<\/span>/g, '')
      .replace(/class="example-item"/g, 'class="x"')
      .replace(/class="sense-example"/g, 'class="x"')
      // 🔴 2026-11-26：开关关着时断言已翻面成「不许有 audio-chip」，变异反过来塞一个。
      .concat(HUMAN_AUDIO_ENABLED ? '' : '<button class="audio-chip"></button>')
      // B31：模拟组件漏写 `<DeExTags>` 那一行
      .replace(EX_CHIP, '')
      // 例句正文/译文/出处三块：抹类名 + 直接删掉一条出处与一条译文
      .replace(/class="ex-de"/g, 'class="x"')
      .replace(/class="ex-ref"/g, 'class="x"')
      .replace(/<div class="ex-zh">[^<]*<\/div>/g, '')
      .replace(/de-infl-notes/g, 'x')
      .replace(/class="de-form-grid"/g, 'class="x"')
      .replace(/class="de-infl-list"/g, 'class="x"')
      .replace(/class="form-list"/g, 'class="x"')
      .replace(/class="sense-altof"/g, 'class="x"')
      .replace(/class="rel-group de-rel-row"/g, 'class="rel-group"')
      .replace(/class="entry-section de-phrases"/g, 'class="x"')
      .replace(/class="phonetic-value"/g, 'class="x"')
      // 释义统计 / 多词源分支符 / 词头性别组合码：三条都只看具体形状，抹类名打不到。
      .replace(/class="section-count">（共 /g, 'class="section-count">（ ')
      .replace(/etym-group-mid|etym-group-end/g, 'etym-group')
      .replace(/class="badge g g-f"/g, 'class="badge g g-f/m"')
      .replace(/class="badge g g-m"/g, 'class="badge g g-m/f"')
      .replace(/class="phonetic-label"/g, 'class="x"')
      .replace(/class="phonetic-region"/g, 'class="x"')
      // 🔴 新断言读的是**分组名的内容**，抹类名打不到它 ⇒ 单独造一条变异：
      //    把一个已有中文名的分组还原成英文 kind，正是 C37 那个缺陷的形状。
      .replace(/class="rel-kind">近义词</g, 'class="rel-kind">synonym<')
      // 多词表达：抹掉一条的文本 / 中文；把一条 hidden=1 的 LLM 搭配塞回页面。
      .replace(/(<li class="phrase-item">[\s\S]*?class="phrase-text[^"]*"[^>]*>)([^<]{2,})/, '$1×')
      .replace(/<span class="phrase-zh">[^<]*<\/span>/g, '');
    {
      const h1 = (db.prepare("SELECT text FROM phrase WHERE word_id=? AND hidden=1 LIMIT 1")
        .all(e.id) as Array<{ text: string }>)[0];
      if (h1?.text) {
        html += `<ul class="phrase-list"><li class="phrase-item"><span class="phrase-text">${h1.text}</span></li></ul>`;
      }
    }
    // 变化形式：判据读的是**文字**，抹类名打不到 —— 把列里的值从页面上抹掉。
    const formVals = [...new Set([
      e.plural, e.genitive, e.praeteritum, e.partizip2, e.comparative, e.superlative,
      ...((e.nounVariants ?? []) as Entry[]).flatMap((v) => [v.gen, v.pl]),
    ].filter(Boolean).map(String))];
    for (const v of formVals) html = html.split(v).join('×');
    // C38：把一条派生词塞进「变化形式」槽（＝构词漏回词形那个回归）。
    const d0 = ((e.derivedForms ?? []) as Entry[])[0];
    if (d0?.form) {
      html = html.replace('form-row-label">变化形式</span>',
        `form-row-label">变化形式</span>${d0.form}`);
    }
    // C13：把一条构词来源塞进「所属词条」槽。
    const dv0 = (e.derivations as Entry[])[0];
    if (dv0?.base) {
      html = html.replace('form-row-label">所属词条</span>',
        `form-row-label">所属词条</span>${dv0.base}`);
    }
    // 义项性别：de 目前没有 sense.gender，期望值恒 0 ⇒ 塞一个胶囊让它变正数。
    if (e.senses.length > 0) html += '<span class="sense-chip g g-f">阳</span>';
    // 出处只剩标点那个形状。
    html += '<div class="ex-ref">.</div>';
    // 截断那条：「词汇关系」区少印一个目标（不能直接 replace 第一个 `.rel-link`，
    // 那可能是异体或词形 —— 必须定位到关系容器里面）。
    const rt = html.indexOf('class="de-rel-targets">');
    if (rt >= 0) {
      const head = html.slice(0, rt);
      const tail = html.slice(rt).replace(/class="rel-(?:link|plain)"/, 'class="x"');
      html = head + tail;
    }
    // B41：把一条 LLM 搭配塞回页面（＝隐藏被撤销那个回归）。
    const col = (e.collocations ?? [])[0];
    if (col?.text) html += `<ul class="phrase-list"><li class="phrase-item">${col.text}</li></ul>`;
    // 同一条关系在词条级与义项级各印一遍（服务层去重被撤销那个回归）。
    const firstRel = e.senses.find((x: Entry) => (x.relations ?? []).length > 0);
    if (firstRel) e.relations = [...e.relations, ...firstRel.relations];
  }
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

console.log(`═══ 契约闸（de）：渲染出来的 HTML 对不对 ═══\n`);
console.log(`  取样 ${n} 个词（按形状取，不是随机）：\n` +
  [...bucket].map(([k, v]) => `    ${k} ${v}`).join('\n') + '\n');
let red = 0;
for (const c of CHECKS) {
  const arr = fails.get(c.name);
  if (!arr) { console.log(`   ✅ ${c.name}`); continue; }
  red++;
  console.log(`   🔴 ${c.name}  ${counts.get(c.name) ?? 0} 条`);
  for (const x of arr) console.log(`        ${x}`);
}

// ── 全值域查漏（不靠抽到哪页）──
{
  const say = (ok: boolean, msg: string) => {
    if (ok) console.log(`   ✅ ${msg}`);
    else { red++; console.log(`   🔴 ${msg}`); }
  };
  const kinds = new Set((db.prepare('SELECT DISTINCT kind FROM sense_relation').all() as Array<{ kind: string }>)
    .map((r) => r.kind));
  const noName = [...kinds].filter((k) => !DE_RELATION_LABELS[k]);
  say(noName.length === 0, noName.length
    ? `关系 kind 值域里有键没有中文名（全库）：${noName.join('、')}`
    : `关系 kind 全值域 ${kinds.size} 个键都有中文名`);

  const exKeys = new Set((db.prepare('SELECT DISTINCT tags FROM example WHERE tags IS NOT NULL').all() as Array<{ tags: string }>)
    .flatMap((r) => r.tags.split('|')));
  const noEx = [...exKeys].filter((k) => !DE_EXAMPLE_TAG_LABELS[k]);
  say(noEx.length === 0, noEx.length
    ? `例句标签值域里有键没有中文名（全库）：${noEx.join('、')}`
    : `例句标签全值域 ${exKeys.size} 个键都有中文名（B31）`);

  const prRegions = new Set((db.prepare('SELECT DISTINCT region FROM pronunciation WHERE region IS NOT NULL').all() as Array<{ region: string }>)
    .map((r) => r.region));
  const noPr = [...prRegions].filter((k) => !DE_REGION_LABELS[k]);
  say(noPr.length === 0, noPr.length
    ? `读音地区码没有中文名（全库）：${noPr.join('、')}`
    : `读音地区全值域 ${prRegions.size} 个码都有中文名`);

  const colKinds = new Set((db.prepare('SELECT DISTINCT kind FROM phrase').all() as Array<{ kind: string }>)
    .map((r) => r.kind));
  const noCol = [...colKinds].filter((k) => !DE_PHRASE_GROUP[k]);
  say(noCol.length === 0, noCol.length
    ? `多词表达 kind 值域里有键没有展示分组（全库）：${noCol.join('、')}`
    : `多词表达 kind 全值域 ${colKinds.size} 个键都有展示分组`);

  const tags = db.prepare('SELECT kind, value FROM sense_tag GROUP BY kind, value').all() as
    Array<{ kind: string; value: string }>;
  const noTag = tags.filter((t) => (t.kind === 'region' ? !DE_REGION_LABELS[t.value]
    : t.kind === 'register' ? !REGISTER_LABELS[t.value] : true));
  say(noTag.length === 0, noTag.length
    ? `义项标签没有中文名（全库）：${noTag.slice(0, 8).map((t) => `${t.kind}:${t.value}`).join('、')}`
    : `义项标签全值域 ${tags.length} 个值都有中文名`);
}

console.log(red ? `\n🔴 ${red} 条红` : `\n✅ 全部通过（${CHECKS.length} 条断言）`);
if (mutate) console.log('\n（--mutate：抹掉各类名 / 删译文与出处 / 关系名还原英文 / 少印一个关系目标 / 塞回一条 LLM 搭配，上面应有 ≥18 条红）');
process.exit(mutate ? 0 : (red ? 1 : 0));
