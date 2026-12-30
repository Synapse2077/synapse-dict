/** 展示层契约闸（vi）。2026-10-03（阶段 9b）。
 *
 * ═══ 为什么数据层十一道闸全绿之后还要这一道 ═══
 * `[[it-display-layer-stage8]]`：**接上展示层是独立一道闸。**
 * vi 这一轮它当天就兑现了 8 次，全是数据闸报绿时逮到的，其中四件最狠：
 *   · 查 `mai`（清晨/梅）显示的是 `Mai`（姓氏）—— `word_norm` 冲突 1,263 组，
 *     `.get()` 只取第一行 ⇒ **1,291 行的页面永远打不开而且内容是错的**
 *   · 例句里印着韩语 `나는 개를 두마리 기르고 있다.` —— 1,655 条内嵌译文
 *   · 关系里印着波兰语 `kościół` —— 2,238 行非国语字目标，全是死链
 *   · 关系目标印成 `hoahòahọahỏahoahòahọahỏahoahòahọahỏa` —— 缺分隔符 ＋ 缺去重
 * 共同点：**所有形式判据都满足**，只有读者看到的东西是错的。
 *
 * ⇒ 本闸把 `VietnameseEntryView` 用 `react-dom/server` 渲染成静态 HTML，
 *   断言全部盯**去标签之后的可见文字**，不盯 DOM 结构。
 *
 * 跑：npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-vi.tsx
 *     加 `--dump ăn nhà` 把渲染结果打出来读（找缺陷用的，不是闸）
 */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import { VietnameseEntryView, EXAMPLES, HUMAN_AUDIO_ENABLED } from './App';
import { POS_LABELS, REL_LABELS, REGISTER_LABELS, TOPIC_LABELS,
         VI_POS_LABELS, VI_RELATION_LABELS, VI_DIALECT_LABELS,
         VI_ETYM_TYPE_LABELS, VI_SPELLING_RULE, VI_EDITION_LABELS, VI_EXAMPLE_TAG_LABELS,
         VI_REGISTER_LABELS, VI_TOPIC_LABELS, VI_REGION_LABELS,
         VI_GRAMMAR_LABELS, VI_USAGE_LABELS } from '@synapse-dict/dict-labels';

const CSS_SRC = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

const svc = getService('vi') as unknown as {
  getEntry(w: string): any;
  db: { prepare(s: string): { all(...a: unknown[]): unknown[] } };
};
const db = svc.db;

function render(entry: unknown): string {
  return renderToStaticMarkup(createElement(VietnameseEntryView, {
    entry, speakLocale: 'vi-VN', onWord: () => {}, speak: () => {}, onPhrase: () => {},
  } as never));
}

function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

/** 只看**可见文字**，不看 `title=` 这种提示属性 —— 提示不是内容。 */
function bodyText(html: string): string {
  return visibleText(html.replace(/\stitle="[^"]*"/g, ''));
}

const HANGUL = /[가-힣ᄀ-ᇿ]/;
const KANA = /[぀-ヿ]/;

/** 例句正文（`.ex-vi` 里的文字，剥掉标签胶囊）。 */
function exViTexts(html: string): string[] {
  return [...html.matchAll(/<div class="ex-vi"[^>]*>([\s\S]*?)<\/div>/g)]
    .map((m) => m[1].replace(/<[^>]*>/g, ' '));
}

/** 词源段（`.vi-etym-text`）的来源徽标：只取词源，不含义项/例句的来源徽标。 */
function viEtymBadges(html: string): string[] {
  return [...html.matchAll(/<p class="etym-text vi-etym-text"[^>]*>([\s\S]*?)<\/p>/g)]
    .flatMap((m) => [...m[1].matchAll(/class="sense-src-lang"[^>]*>([^<]*)</g)].map((x) => x[1]));
}

type Check = { word: string; name: string; hit: (t: string, e: any, html: string) => string | null };

const CHECKS: Check[] = [
  // ══ ① 越南语特有的字段必须真的印出来 ══
  { word: 'nhà', name: '汉字/喃字表记印出来了',
    hit: (t) => (t.includes('家') ? null : '看不到喃字表记 家') },
  { word: 'ăn', name: '六个方言点的音标印出来了（至少四个）',
    hit: (t, e) => {
      // 2026-12-28（用户定）：方言标签去掉尾字「音」→ 判据按数据里的方言标签找，不按字面「音」
      const labels = new Set((e.pronunciations as any[]).map((p) => VI_DIALECT_LABELS[p.dialect]).filter(Boolean));
      const hit = [...labels].filter((l) => t.includes(l)).length;
      return hit >= 4 ? null : `方言点标注只有 ${hit} 个（少于四个）`;
    } },
  { word: 'con', name: '量词区印出来了',
    hit: (t) => (t.includes('量词') ? null : '看不到量词区') },
  // 2026-12-28（用户定）：汉字表记照 ko 独立成 `.entry-section` 大板块（不再放词头下）。
  { word: 'nhà', name: '🔴 汉字表记是释义后的独立大板块（照 ko，不在词头下）',
    hit: (_t, _e, html) => {
      const sec = html.match(/<section class="entry-section vi-spellings"[^>]*>([\s\S]*?)<\/section>/)?.[0] ?? '';
      if (!sec.includes('<h3>汉字表记</h3>')) return '汉字表记不是 .entry-section 大板块';
      if (!sec.includes('家')) return '汉字表记内容没印出来';
      const iSenses = html.indexOf('<h3>释义');
      const iSp = html.indexOf('<h3>汉字表记</h3>');
      const iPhrase = html.indexOf('<h3>短语与习语</h3>');
      if (iSenses < 0 || iSp < 0 || iPhrase < 0) return '取样页缺少释义/表记/短语之一 ⇒ 空过了';
      if (!(iSp > iSenses && iSp < iPhrase)) {
        return `汉字表记位置不在释义之后、短语之前（表记 ${iSp} / 释义 ${iSenses} / 短语 ${iPhrase}）`;
      }
      return null;
    } },
  // 2026-12-28 用户定：量词放进「词汇关系」区，作为「量词」行（不再单独成板块）。
  { word: 'nhà', name: '🔴 量词在词汇关系区里（「量词」行），不再单独成板块',
    hit: (_t, _e, html) => {
      if (html.includes('vi-classifiers')) return '独立的量词板块还在';
      const rel = html.match(/<section class="entry-section vi-entry-relations"[^>]*>([\s\S]*?)<\/section>/)?.[0] ?? '';
      if (!rel) return '缺「词汇关系」区';
      if (!rel.includes('<span class="rel-kind">量词</span>')) return '量词行不在词汇关系区里';
      if (!rel.includes('cái')) return '量词行缺 cái';
      if (!rel.includes('căn')) return '量词行缺 căn';
      return null;
    } },
  { word: 'ăn', name: '例句与英文译文印出来了',
    hit: (t) => (t.includes('ăn thịt') && t.includes('eat meat') ? null : '看不到例句或译文') },

  // ══ 🔴🔴 阶段 6e 的产物：**花了 19–21 元买的 75,970 条例句中文译文** ══
  //    `[[aim-for-perfect-not-cheap]]` 的反面风险：钱花了而读者看不见。
  //    这三条是它唯一的读者口径断言 —— 回归闸 P14/P15 只能证明「库里有」。
  { word: 'ăn', name: '🔴🔴 6e：例句的中文译文印出来了',
    hit: (t, e) => {
      const withZh = [...e.examples].filter((x: any) => x.zh);
      if (withZh.length === 0) return '这个词一条带中文译文的例句都没有（6e 没落到它身上？）';
      // 判据**读数据再去页面上找**，不写死字面量 —— 字面量会随源头变而这条断言不该
      const miss = withZh.filter((x: any) => !t.includes(x.zh.split('\n')[0]));
      return miss.length === 0 ? null
        : `${miss.length}/${withZh.length} 条例句的中文译文没印出来，例如 ${miss[0].zh.slice(0, 20)}`;
    } },
  // 🔴 多行例句（诗、歌词、法条）**每一条都必须有中文译文**。
  //    ⚠️ 这一条查的是**数据**而不是像素 —— 多行能不能在页面上**排成多行**由
  //      `.vi-example-zh { white-space: pre-line }` 管，而契约闸读的是
  //      `renderToStaticMarkup` 的纯文本、看不见样式（这正是 55 个 `vi-*` 类名
  //      零规则却一路全绿的原因）⇒ 两边各管一半，都不许缺。
  //
  // 🔴🔴 **这一条原本断言的是「译文行数＝原文行数」，已经换掉了。** 换的理由不是
  //    「它判红了」，而是**它断言的东西在一部分行上不成立**：
  //    实测全库 625 条多行例句里 17 条行数对不上，逐条读下来三类混在一起 ——
  //      · 行数少是**对的**：`Bàn Cổ` 的原文两行是「汉越音转写」＋「同一句的越南语」，
  //        模型给出汉文原文 `史臣吳士連曰…` 一行，正是读者要的
  //      · 真的丢了内容：`uất hận` 9 行→8 行，丢的那行**正含词头**
  //      · 我的清洗判据还漏：`cò` 的首行是**不以年份开头的出处**（`Tú Xương, "Ông Cò…"`）、
  //        末行是**带越南语人名的英译**（`Hà Nam's most honoured…` 里的 `Hà` 带声调符
  //        ⇒ 我的「无越南语标记」判据放过了它）
  //    重译一轮**不收敛**（17 条里 14 条仍对不上）⇒ 根因在数据层不在译文。
  //    ⇒ 行数那笔账锁进回归闸 **P16**（数字＋读法一起锁），记欠账 **W21**；
  //      此处只断言「有没有」—— 这是契约闸能干净断言的那一半。
  { word: 'thối', name: '🔴 6e：多行例句都有中文译文',
    hit: (_t, e) => {
      const multi = [...e.examples].filter((x: any) => x.text.includes('\n'));
      // 🔴 **这条检查自己的闸**：样本词没有多行例句的话它恒绿 ——
      //    第一版挂在 `mai` 上，而六个样本词一条多行例句都没有，于是它永远绿
      //    （`[[permanently-red-gate-masks-real-reds]]` 的镜像）。
      if (multi.length === 0) return '这个词没有多行例句 ⇒ 这条检查空过了，换一个样本词';
      const miss = multi.filter((x: any) => !x.zh);
      return miss.length === 0 ? null
        : `${miss.length}/${multi.length} 条多行例句没有中文译文：${miss[0].text.slice(0, 24)}`;
    } },
  // ── 🔴🔴 W16（2026-10-05）：**本版自己的释义语言不许印在页面上** ──
  //    fr 版维基词典是一部**越→法双语词典**，它的例句一格里装着
  //        `Nắng to : il fait grand soleil.`
  //    法语是**那一版的释义语言**（不是越南语里的法语借词 —— 那些在词源层，
  //    1,115 个词形，早就收齐了）。三语方针说页面上不该有它。
  //    ⇒ 展示层读 `example.text_pub`（出版正文），`example.text` 原样留在证据层。
  //
  // 🔴 **样本词必须选中真的有这一族的词。** `to` 有 7 条（fr 版），`ke` 有 2 条。
  //    昨天刚吃过这个教训：多行例句那条检查挂在 `mai` 上而六个样本词
  //    一条多行例句都没有 ⇒ 它永远绿。⭐ **样本词表决定哪些代码路径被走到。**
  { word: 'to', name: '🔴🔴 W16：页面上的例句正文不许带本版的法语释义',
    hit: (_t, e) => {
      // 这条检查自己的闸：样本词没有这一族 ⇒ 它空过了，当场说出来
      const cut = [...e.examples].filter((x: any) => /\bil fait\b|\bun grand\b|\bjouer\b/.test(x.text));
      if (cut.length > 0) {
        return `${cut.length} 条例句正文里还印着法语释义：${cut[0].text.slice(0, 40)}`;
      }
      // 反向：`to` 这个词**必须**真的有 W16 那一族的例句（否则本条恒绿）
      const heads = [...e.examples].filter((x: any) => /^(Cây|Nắng|Kêu|Quan) to/.test(x.text));
      return heads.length > 0 ? null
        : '`to` 的例句里找不到 W16 那一族（`Cây to`/`Nắng to`…）⇒ 这条检查空过了，换样本词';
    } },
  // 🔴 另一个方向：切完之后**越南语正文一个字都不许少**。
  //    只断言「法语没了」的话，「整条例句都不印」也能满足它 —— 而那正是
  //    W9 刚清掉的那种「为了去掉坏东西把好东西一起删了」。
  { word: 'to', name: '🔴 W16：切掉法语之后越南语正文还在',
    hit: (t, e) => {
      const heads = [...e.examples].filter((x: any) => /^(Cây|Nắng|Kêu|Quan) to/.test(x.text));
      if (heads.length === 0) return '找不到 W16 那一族 ⇒ 这条检查空过了';
      const gone = heads.filter((x: any) => !t.includes(x.text));
      return gone.length === 0 ? null
        : `${gone.length}/${heads.length} 条越南语正文根本没印出来：${gone[0].text}`;
    } },
  // 🔴 中文列也不许粘着法语（6e 是按整格买的译文 ⇒ 它把法语也译了／或原样抄了）
  { word: 'ban', name: '🔴 W16：中文译文里不许漏出法语',
    hit: (_t, e) => {
      const withZh = [...e.examples].filter((x: any) => x.zh);
      if (withZh.length === 0) return '这个词一条带中文译文的例句都没有 ⇒ 空过了';
      const leak = withZh.filter((x: any) => /balle de|jouer au|grossière|deuil/.test(x.zh));
      return leak.length === 0 ? null
        : `${leak.length} 条中文译文里漏着法语：${leak[0].zh.slice(0, 30)}`;
    } },

  // ── 🔴🔴 W24（2026-10-05）：**同一格里不许把同一句例句印两遍** ──
  //    两个版都收了同一句（`to` 页上 `Cây to 大树` 印两遍：fr 版切完 ＋ ko 版本来就是它）。
  // 🔴🔴🔴 **这笔账我第一次报给用户的数错了 3.8 倍，而且量的是另一件事**：
  //    按词形分组得 1,569 组，而展示层把带义项的例句印在**各自的义项下面**、
  //    `sense_id IS NULL` 的印在末尾「例句」区 ⇒ 读者口径只有 417 组。
  //    ⭐ 所以这条契约检查按**页面上真正相邻的那一格**查，而不是按词形 ——
  //      它和数据层 X15、回归闸 P22 用的是同一个口径（三道闸、一个口径）。
  //
  // 🔴 样本词 `bay`（13 条被判重复，全库最多）—— 不是随手挑的「好看的词」：
  //    挑的就是这个缺陷最密集的那个，否则这条检查是白捡的绿
  //    （昨天多行例句那条挂在 `mai` 上而六个样本词一条多行例句都没有）。
  { word: 'bay', name: '🔴🔴 W24：同一格里不许把同一句例句印两遍',
    hit: (_t, e) => {
      // 归一与数据层一致：压空白、去首尾标点、小写
      const nz = (s: string) => s.replace(/\s+/g, ' ').trim()
        .replace(/^[\s.。!！?？:：;；,，、…]+|[\s.。!！?？:：;；,，、…]+$/g, '').toLowerCase();
      const seen = new Map<string, number>();
      for (const x of e.examples as any[]) {
        const k = `${x.senseId ?? 'T'}\u0000${nz(x.text)}`;
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
      const dup = [...seen.entries()].filter(([, n]) => n > 1);
      if (dup.length > 0) {
        return `${dup.length} 处同一格里印了两遍：${dup[0][0].split('\u0000')[1].slice(0, 30)}`;
      }
      // 这条检查自己的闸：`bay` 必须真的有过重复（否则它恒绿）
      return (e.examples as any[]).length >= 10 ? null
        : '`bay` 的可出版例句不足 10 条 ⇒ 这条检查多半空过了，换样本词';
    } },

  // ── 🔴🔴 W25（2026-10-05）：**同一页上不许印两条中文一模一样的义项** ──
  //    `qua` 页上曾经并排印着「幸存」[en 版] 和「脱离死亡」[vi 版] —— 同一个义项，
  //    两版各描述了一遍。实测 1,252 组 / 1,631 条。
  // 🔴 样本词 `Hòa Bình`（67 条被折，全库最多）—— 又一次：挑**缺陷最密**的那个，
  //    不是挑好看的词。它是个地名，源头在十几个版里重复登记「X 省的一个社/坊」。
  { word: 'Hòa Bình', name: '🔴🔴 W25：同一页上不许印两条中文一模一样的义项',
    hit: (_t, e) => {
      const seen = new Map<string, number>();
      for (const s of e.senses as any[]) {
        if (!s.zh) continue;
        // ⚠️ 分组键要带**词性** —— 同一个中文出现在两个词性下是正当的
        //    （`qua` 当动词和介词都译作「经过」，读者在两个标题下各看一次）。
        //    这与数据层 E17「同一个 entry 内」是同一个口径的两种表达。
        const k = `${s.pos ?? ''}\u0000${s.zh.trim()}`;
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
      const dup = [...seen.entries()].filter(([, n]) => n > 1);
      if (dup.length > 0) {
        return `${dup.length} 处同词性下印了两条一样的义项：${dup[0][0].split('\u0000')[1].slice(0, 26)}`;
      }
      // 这条检查自己的闸：这个词必须真的有过一堆义项（否则它恒绿）
      return (e.senses as any[]).length >= 5 ? null
        : '`Hòa Bình` 的可出版义项不足 5 条 ⇒ 这条检查多半空过了，换样本词';
    } },
  // 🔴 另一个方向：折叠**不许把例句弄没**。744 条可出版例句挂在被折的义项上，
  //    展示层 `bySense` 只遍历可见义项 ⇒ 不重新指向就在页面上无声消失。
  //    ⚠️ 只断言「没有重复义项」的话，「把带例句的义项整条折掉」也能满足它。
  { word: 'em', name: '🔴 W25：折叠之后例句还在页面上（不许随义项一起消失）',
    hit: (t, e) => {
      const withSense = (e.examples as any[]).filter((x) => x.senseId !== null);
      if (withSense.length === 0) return '`em` 没有挂在义项上的例句 ⇒ 这条检查空过了';
      const gone = withSense.filter((x: any) => !t.includes(x.text.split('\n')[0]));
      return gone.length === 0 ? null
        : `${gone.length}/${withSense.length} 条挂在义项上的例句一个字都没印出来：${gone[0].text.slice(0, 30)}`;
    } },

  // ── 🔴🔴 W29（2026-10-06）：**按方言的播放按钮必须名副其实** ──
  //    用户 2026-10-06：「为什么音标有这么多方框」—— 指的是读音区 5 个带边框的 `▶`。
  //    而真正的缺陷不是「框多」：那 5 个按钮**行为完全一样**（全是
  //    `speak(entry.word, speakLocale)`，而 `speakLocale` 整页一个值 `vi-VN`），
  //    越南语的 Web Speech **做不出方言差异** ⇒ 承诺「听河静音」而播的是通用音。
  //    ⭐ `[[dict-framework-doc]]`：**错比缺更伤权威**。
  //    ⇒ 去掉按方言的 TTS；该方言**真有真人录音**时才给播放器（4,177 组对得上）。
  //
  // 🔴 这一条断言的是「页面上没有按方言的 TTS 按钮」。样本词 `công nhân` 有 **5 个方言行、
  //    0 条录音** —— 正是最该不出现按钮的那种。
  { word: 'công nhân', name: '🔴🔴 W29：只有主方言胶囊带喇叭（不做按方言 TTS，其余方言静态胶囊）',
    hit: (t, e, html) => {
      const dialects = new Set((e.pronunciations as any[]).map((p) => p.dialect));
      if (dialects.size < 2) return '`công nhân` 的方言行少于 2 ⇒ 这条检查空过了，换样本词';
      if ((e.audios as any[]).length > 0) return '`công nhân` 现在有录音了 ⇒ 换一个没录音的样本词';
      // `▶` 是旧的按方言 TTS 按钮的字面量；`phonetic-speaker` 只许出现 1 次（主方言胶囊）。
      if ((t.match(/▶/g) ?? []).length > 0) return '读音区又出现了 ▶ 旧式按方言按钮';
      const sp = (html.match(/class="phonetic-speaker"/g) ?? []).length;
      if (sp !== 1) return `页面上有 ${sp} 个喇叭图标，期望 1（只有主方言胶囊可点）`;
      const statics = (html.match(/class="phonetic-btn is-static/g) ?? []).length;
      return statics >= 1 ? null : '其余方言没有做成 is-static 静态胶囊';
    } },
  // 🔴 2026-11-24：**十门统一：真人录音不许用浏览器原生播放器。**
  //    vi/ru 是最后两门还在用 `<audio controls>` 的（其余八门早就换成胶囊按钮）。
  //    判据按**含义**写（页面上有没有原生 audio 元素），不按语种/类名写；
  //    同时要求「至少渲染出一个按钮」—— 否则「一条录音都没渲染」也会满足这条，
  //    而那是一颗空过的绿。
  { word: 'và', name: '真人录音不是浏览器原生播放器',
    hit: (_t, e, html) => {
      if ((e.audios as any[]).length === 0) return '`và` 现在没有录音 ⇒ 这条检查空过了，换一个样本词';
      // 🔴 2026-11-26：总开关关着时判据翻面成「页面上不许有任何播放器」。
      if (!HUMAN_AUDIO_ENABLED) {
        return (html.includes('data-audio-file=') || /<audio[^>]*\bcontrols\b/.test(html))
          ? '真人录音开关已关，页面却还有播放器' : null;
      }
      if (/<audio[^>]*\bcontrols\b/.test(html)) return '页面上出现了原生 <audio controls>';
      return html.includes('data-audio-file=') ? null : '一条录音都没有渲染成按钮（无从判断播放器形态）';
    } },

  // 🔴 另一个方向：**有录音的方言行必须给得出播放器**。
  //    只断言「没录音时没按钮」的话，「永远不给按钮」也能满足它 —— 那就把 4,177 组
  //    真人录音藏起来了（`[[dont-recast-deliverables-as-junk]]`：录音是珍贵资产）。
  // 🔴🔴 **这一条的第一版判据是错的，而它当场判红把我揪回来了。**
  //    我写的是「在渲染文本里找 `upload.wikimedia.org`」—— 可 `<audio src="…">` 的 URL
  //    在**属性**里，而契约闸给 `hit` 的第一个参数是**去掉标签的可见文本**，
  //    属性当然不在里面 ⇒ 它报「一个播放器都没有」而页面上其实有两个。
  //    ⭐ 与 `css-audit` 文件头记的是同一条：**文本导出器在原理上看不见属性和样式**。
  //    ⇒ 用第三个参数 `html`（原始 HTML）—— 播放器是**元素**不是文字。
  { word: 'và', name: '🔴 W29：有录音的方言行给得出播放器（别把录音藏起来）',
    hit: (_t, e, html) => {
      const matched = (e.audios as any[]).filter(
        (a) => (e.pronunciations as any[]).some((p) => p.dialect === a.dialect));
      if (matched.length === 0) return '`và` 没有方言对得上的录音 ⇒ 这条检查空过了，换样本词';
      // 🔴 2026-11-26：总开关关着时判据翻面成「一条都不许渲染」。
      if (!HUMAN_AUDIO_ENABLED) {
        return html.includes('data-audio-file=') ? '真人录音开关已关，方言行却还有播放按钮' : null;
      }
      // 🔴 **挂在方言行上**才算（`vi-audio-inline`）；落到下面「没标方言」那一区不算，
      //    否则「全部塞进那一区」也能满足这条断言。
      // 🔴 2026-11-24：播放器从原生 `<audio>` 换成胶囊按钮，URL 不再出现在 HTML 里
      //    （点击时才 `new Audio()`，与 es/pt 同一个形状）⇒ 判据改成认
      //    `data-audio-file` 这个**元件标识**，不是认 URL。否则这条断言会在
      //    构造上永远绿 —— 「URL 不在 HTML 里」和「录音没渲染」长得一模一样。
      const inline = (html.match(/class="vi-audio-chips vi-audio-inline"/g) ?? []).length;
      const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      const missing = matched.filter((a: any) => !html.includes(`data-audio-file="${esc(a.commonsKey)}"`));
      if (inline === 0) return `${matched.length} 条方言对得上的录音，方言行上一个播放器都没有`;
      return missing.length === 0 ? null
        : `${missing.length}/${matched.length} 条录音没有渲染成按钮：${missing[0].commonsKey.slice(0, 50)}`;
    } },

  // 📋 **有意不写**「中文译文不许排进『出处：』那一格」这一条：我写了一版，
  //    **两个分支都 `return null`** —— 一条永远不会红的检查，信号量是零
  //    （恒绿和恒红一样没用：`[[permanently-red-gate-masks-real-reds]]` 的镜像）。
  //    写不出判据的原因是**出处本身就可能含中文书名**（`《翘传》`），
  //    而「这段中文是出处还是译文」在渲染出来的纯文本里分不开。
  //    ⇒ 真正管这件事的是数据层：`example.ref` 与 `example_gloss` 是**两列**，
  //      回归闸 P7 锁带 `ref` 的条数、P15 锁带中文的条数。此处不补假断言。

  // ══ ② 🔴 五条欠账的**读者口径**。每条都是「页面上必须/不许看到 X」 ══

  // W6：按码位推定的表记（14,327 行，实测只有 70.8% 对）不许印成权威表记。
  // 2026-12-28（用户定）：表记按 2 列（类型 / 内容）表格展示，只列有内容的行。
  { word: 'nhà', name: '🔴 W6：表记 2 列（类型/内容）—— 喃字行有 家、不确定行有 伽、只有两行',
    hit: (_t, _e, html) => {
      const sec = html.match(/<section class="entry-section vi-spellings"[^>]*>([\s\S]*?)<\/section>/)?.[0] ?? '';
      if (!sec.includes('<table class="vi-spell-table">')) return '表记不是 2 列表格';
      const trs = [...sec.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)];
      if (trs.length !== 2) return `nhà 表记行数应为 2（喃字/不确定），实际 ${trs.length}`;
      if (!/<th scope="row">喃字<\/th><td>[\s\S]*?家[\s\S]*?<\/td>/.test(sec)) return '喃字行缺 家';
      if (!/<tr class="vi-spelling-guess"><th scope="row">不确定<\/th><td>[\s\S]*?伽[\s\S]*?<\/td><\/tr>/.test(sec)) {
        return '不确定行缺 伽';
      }
      if (sec.includes('按字形推定')) return '仍印「按字形推定（未经核实）」文案';
      return null;
    } },
  { word: 'nhà', name: '🔴 W6：按码位推定的表记没有印成「汉越字」',
    hit: (_t, _e, html) => {
      const row = html.match(/<tr class="vi-spelling-guess">([\s\S]*?)<\/tr>/)?.[1] ?? '';
      if (!row.includes('伽')) return '不确定行取样不对 ⇒ 空过了';
      if (row.includes('汉越字')) return '把按码位猜的表记印成了「汉越字」';
      return null;
    } },
  { word: 'công nhân', name: '🔴 W6：可信的汉越字归入「汉越字」行',
    hit: (_t, _e, html) => {
      const sec = html.match(/<section class="entry-section vi-spellings"[^>]*>([\s\S]*?)<\/section>/)?.[0] ?? '';
      return /<th scope="row">汉越字<\/th><td>[\s\S]*?工人[\s\S]*?<\/td>/.test(sec)
        ? null : 'công nhân 的 工人 没有归入汉越字行';
    } },

  // 2026-12-28 用户定：词头下不再印徽标（去掉「N 音节」与「非词元」）。
  { word: 'công nhân', name: '🔴 词头不再印「N 音节」徽标',
    hit: (_t, _e, html) => (/class="badge">\d+ 音节</.test(html)
      ? '词头仍印着「N 音节」徽标' : null) },
  { word: 'A-ghê', name: '🔴 词头不再印「非词元」徽标',
    hit: (_t, _e, html) => (html.includes('entry-badges') || html.includes('>非词元<')
      ? '词头仍印着「非词元」徽标' : null) },

  // W7 已撤销（2026-12-28 用户定）：音标区不再印「按音节拼写」标注。
  { word: 'hóa', name: '🔴 W7 已撤销：音标不印「按音节拼写」',
    hit: (t) => (t.includes('按音节拼写') ? '页面上还有「按音节拼写」标注' : null) },

  // W10：`example.ref` 是出处，不是译文。2026-12-26 起照标准 §5.3 印 `—— ref`
  //   （原「出处：」措辞退役；样本词 `bay` 真的带 ref —— 旧版挂在 `ăn` 上，而 `ăn` 没有
  //   任何带 ref 的例句 ⇒ 那条断言一直是空过的绿）。
  { word: 'bay', name: '🔴 W10：`ref` 印成「—— 出处」',
    hit: (t, e) => {
      const withRef = [...e.examples].filter((x: any) => x.ref);
      if (withRef.length === 0) return '`bay` 没有带 ref 的例句 ⇒ 这条检查空过了，换样本词';
      if (t.includes('出处：')) return '还在用旧的「出处：」写法';
      if (!t.includes('——')) return '带 ref 的例句没有印「——」出处';
      const sample = String(withRef[0].ref).slice(0, 15);
      return t.includes(sample) ? null : `出处正文没印出来：${sample}`;
    } },

  // 2026-12-26（用户定 A）：**撤销 W13 的展示层折叠** —— 中文释义与汉字表记逐字
  //   相同时也照其余九门直接显示（原「同汉字表记」让读者看不到义项）。
  { word: 'công nhân', name: '🔴 W13 已撤销：中文释义＝汉字表记时仍直接显示义项',
    hit: (_t, _e, html) => {
      if (html.includes('同汉字表记')) return '还在用「同汉字表记」折叠文案';
      return /class="sense-zh">工人/.test(html) ? null : '「工人」那条中文释义没直接显示';
    } },
  { word: 'công nhân', name: '🔴 W13：同页另一条中文释义也在（没有连坐藏掉）',
    hit: (t) => (t.includes('蓝领工人') ? null : '把另一条中文释义也藏了') },

  // W15：16,305 个词形唯一的释义信息是一条指针。
  { word: 'UBND', name: '🔴🔴 W15：没有可出版义项时印指针',
    hit: (t) => (t.includes('uỷ ban nhân dân') ? null
      : '只有指针的词形印成了空页 —— 源头给了而我们没印') },
  // ══ 🔴🔴 W15 的后一半（2026-10-05）：指针做成可点链接 ══
  //    ⚠️ **两个方向都要断言**。只断言「可跳的印成了链接」的话，
  //      「把所有指针都印成链接」也能满足它 —— 而那正是 W9 刚清掉的死链
  //      （`nhà` 的「相关」里印着波兰语 `kościół`，`target_id` 解析得上的 0 行）。
  { word: 'UBND', name: '🔴🔴 W15：目标在 `dict` 里的指针印成了可点链接',
    hit: (_x, e, html) => {
      const ok = [...e.pointers].filter((p: any) => p.targetId !== null && p.target);
      if (ok.length === 0) return '这个词没有可跳转的指针 ⇒ 这条检查空过了，换一个样本词';
      const miss = ok.filter((p: any) =>
        !html.includes(`class="vi-link vi-pointer-go"`) || !html.includes(p.target));
      return miss.length === 0 ? null
        : `${miss.length}/${ok.length} 条可跳转的指针没印成链接：${ok[0].target}`;
    } },
  { word: 'ngư', name: '🔴 W15 反面：目标不在 `dict` 里的指针**不许**印成链接',
    hit: (_x, e, html) => {
      const dead = [...e.pointers].filter((p: any) => p.targetId === null);
      if (dead.length === 0) return '这个词没有「跳不动」的指针 ⇒ 这条检查空过了，换一个样本词';
      // 跳不动的那些，它们的目标不许出现在 `vi-pointer-go` 按钮里
      const btn = html.match(/class="vi-link vi-pointer-go"[^>]*>([^<]*)</g) ?? [];
      const bad = dead.filter((p: any) => p.target && btn.some((b) => b.includes(p.target)));
      return bad.length === 0 ? null
        : `${bad.length} 条跳不动的指针被印成了链接（死链）：${bad[0].target}`;
    } },
  // 🔴🔴 **指针区不许印「只是这个词自己的汉字表记」那一类。**
  //    实测修之前读者看到的 17,418 行里 **79.7% 是它** —— 而同一页上方已经有
  //    「汉字表记」区印着同一串字。判据 `criteria.pointer_class()`，派生列 `ptr_class`。
  { word: 'nhất vị', name: '🔴🔴 W15：指针区不许印「只是汉字表记」的行',
    hit: (_text, e, html) => {
      if (e.pointers.length > 0) return null;   // 服务层已经过滤掉了 ⇒ 这一页没有指针区
      return html.includes('vi-pointers') ? '指针区印出来了，而这一页只有汉字表记' : null;
    } },

  { word: 'UBND', name: '🔴 W15：指针页诚实说明为什么没有释义',
    hit: (t, _e, html) => (t.includes('异体')
      && html.includes('title="同一个词的不同写法"')
      ? null : '没有说明，读者只看到一串越南语') },
  // 2026-12-28 用户定向 ja 对齐：紧凑行内「异体 + 目标」、同目标多版去重、不印来源徽标/长说明。
  { word: 'A-ghê', name: '🔴 指针区向 ja 对齐：紧凑行内、同目标去重、无来源徽标',
    hit: (_t, _e, html) => {
      const block = html.match(/<div class="vi-pointers">([\s\S]*?)<\/div>/)?.[1] ?? '';
      if (!block) return '缺 vi-pointers 紧凑行';
      if (!block.includes('异体')) return '缺「异体」标题';
      if (!block.includes('title="同一个词的不同写法"')) return 'hover 文案不是「同一个词的不同写法」';
      if (!block.includes('Khác-gai')) return '缺目标 Khác-gai';
      if ((block.match(/vi-pointer-go"[^>]*>Khác-gai</g) ?? []).length !== 1) return '同目标多版没有去重';
      if (block.includes('中文维基词典') || block.includes('英文维基词典')) return '仍印来源版徽标';
      if (html.includes('这个词形指向')) return '仍印旧的「这个词形指向」标题';
      // 2026-12-28 用户定：放在「暂无对应义项」下面（不再挤在词头下）
      const orph = html.indexOf('暂无对应义项');
      const ptr = html.indexOf('<div class="vi-pointers">');
      if (orph >= 0 && ptr >= 0 && ptr < orph) return '指针区仍排在「暂无对应义项」前面';
      return null;
    } },

  // 2026-12-26：孤词源块移到义项之前后，`printedEtym` 必须先算好 —— 否则有主词源
  //    会被孤儿块再印一遍（`ăn` 页面上「词源」出现两次）。2026-12-28 改为并入释义
  //    的 0 条分支后，仍钉住「只印一遍」且不再有旧孤词源块。
  { word: 'ăn', name: '🔴 词源正文只印一遍（旧孤词源块不重复印有主的）',
    hit: (t, e, html) => {
      const texts = ((e.etymologies ?? []) as any[]).map((y) => String(y.text ?? '').trim()).filter(Boolean);
      if (texts.length === 0) return '`ăn` 没有词源 ⇒ 空过了';
      const first = texts[0].split('。')[0].slice(0, 12);
      const n = t.split(first).length - 1;
      if (n !== 1) return `「${first}」在页面上出现 ${n} 次`;
      return html.includes('vi-etym-orphan') ? '有主词源还进了旧孤词源块' : null;
    } },

  // 2026-12-26：词源支顺序与分支符（照标准 §3.2(4) / §8）—— 未标注词源支排最后，
  //   多支时每支都画 ├/└；单支有正文不编号但画 └。
  { word: 'công nhận', name: '🔴 未标注词源支排最后，和词源 ① 同画 ├/└ 分支符',
    hit: (t, _e, html) => {
      const a = t.indexOf('词源 ①'); const b = t.indexOf('词源 ？');
      if (a < 0 || b < 0) return '缺少 词源 ① 或 词源 ？ 支';
      if (a > b) return '「词源 ？」排在了「词源 ①」前面';
      if (!/class="etym-group etym-group-labeled etym-group-mid"/.test(html)) return '前一支没画 ├';
      if (!/class="etym-group etym-group-labeled etym-group-end"/.test(html)) return '最后一支没画 └';
      return null;
    } },
  { word: 'ăn', name: '🔴 单支词源：不编号（「词源」）但画 └ 分支符',
    hit: (t, _e, html) => {
      if (/词源 [①-⑨]/.test(t)) return '单支词源不应编号';
      if (!html.includes('class="etym-group etym-group-labeled etym-group-end"')) return '单支词源缺 └ 分支符';
      return /class="etym-title">词源</.test(html) ? null : '单支词源标题不是不带序号的「词源」';
    } },

  // ══ ③ 🔴 这几条钉的是**本轮真实逮到的缺陷**，别让它们回来 ══

  // 🔴🔴 最狠的那个：`word_norm` 冲突（1,263 组）。
  { word: 'mai', name: '🔴🔴 查 `mai` 得到的是 `mai` 不是 `Mai`（大小写冲突）',
    hit: (t, e) => {
      if (e.word !== 'mai') return `词条页返回的是 \`${e.word}\` —— 原样大小写优先失效了`;
      return t.includes('清晨') ? null : '看不到 mai（清晨）的释义';
    } },
  { word: 'mai', name: '同形词给了出口（`Mai` 可点）',
    hit: (t) => (t.includes('同形词') ? null : '同一 word_norm 的别的词形没有入口') },

  // 🔴 例句**正文**里不许出现韩文（三语方针：中＋英＋越）。
  // 🔴🔴 **判据收窄过一次**：第一版查的是**整页文字**，当场报红 ——
  //    而那段韩文在 `ref`（出处）里：`출处：창세기 2장 9절`（创世记 2 章 9 节）。
  //    数据侧已经把**完全不可读**的 679 条 ref 判掉了，但剩下 7 条是
  //    **以拉丁为主、夹着原文人名**的正当引文（`2021, Han Kang, …, 한강`）——
  //    那里的韩文是作者名的原文，是**信息不是噪声**。
  //    ⇒ 判据只盯 `vi-example-text` 那一格。`[[criteria-narrower-than-you-think]]`：
  //      判据说的是「例句正文里混进了别的语言」，不是「页面上出现过韩文字符」。
  { word: 'ăn', name: '🔴 例句正文里没有韩文（1,655 条内嵌译文已切）',
    hit: (_t, _e, html) => {
      const texts = exViTexts(html);
      const bad = texts.filter((x) => HANGUL.test(x));
      return bad.length ? `例句正文里有韩文：${bad[0].slice(0, 40)}` : null;
    } },
  // B31（2026-11-07）：源头例句标签。读者口径 —— 已知搭配那一句前面必须印「搭配」，
  //    已知谚语那一句前面必须印「谚语」；数据侧（例句层闸 X16／X17）只证明「库里有」。
  // 🔴 判据按**块**：在 `vi-example` 块里找正文**恰好等于**这一句的那块，再看块里的胶囊 ——
  //    整页找「搭配」二字会被别的例句的胶囊顶替（ru C28 第一版就这么配错了块）。
  // 2026-12-26（vi 美化，P2-vi）：`collocation` 标签的例句已入 `phrase` 表，
  //   由「短语与习语」—「搭配」组展示，不再混在例句区（照 DISPLAY_STANDARD §5.4）。
  { word: 'nhà', name: '🔴 B31：已知搭配在「短语与习语」的「搭配」组里（带中文）',
    hit: (_t, _e, html) => {
      const segs = html.split('class="phrase-group-label"');
      const seg = segs.find((x) => x.startsWith('>搭配<'));
      if (!seg) return '「搭配」组不见了';
      const block = seg.split('class="phrase-group-label"')[0];
      if (!block.includes('nhà khoa học')) return '搭配组里找不到 nhà khoa học';
      if (!block.includes('科学家')) return '搭配 nhà khoa học 没有中文';
      return /class="ex-vi"[^>]*>nhà khoa học/.test(html)
        ? '已进搭配区的例句仍在例句区重复印了一遍' : null;
    } },
  { word: 'cây', name: '🔴 B31：已知谚语那一句前面印着「谚语」',
    hit: (_t, _e, html) => {
      const m = [...html.matchAll(/<li class="example-item"[^>]*>([\s\S]*?)<\/li>/g)]
        .find((b) => b[1].includes('Ăn quả nhớ kẻ trồng cây.'));
      if (!m) return '页面上找不到那句谚语';
      return /<span class="ex-chip">谚语<\/span>/.test(m[1]) ? null : '那一句前面没有「谚语」胶囊';
    } },
  { word: 'nhà', name: '🔴 页面上没有假名',
    hit: (t) => (KANA.test(t) ? '页面上出现了假名' : null) },

  // 🔴 关系目标之间必须有分隔符（否则十二个词粘成一串）。
  //   2026-12-26（vi 美化）：目标改成共用两列网格（`rel-item` + CSS `::after` 的 `·`，
  //   照 DISPLAY_STANDARD §7.3）；静态文本里没有分隔符，判据改成「每个目标各是一个
  //   rel-item ＋ CSS 分隔规则还在」。
  { word: 'hóa', name: '🔴 关系目标之间有分隔符',
    hit: (_t, _e, html) => {
      if (!html.includes('class="vi-rel-targets"')) return '关系目标没有包在 vi-rel-targets 里';
      const n = (html.match(/class="rel-item"/g) ?? []).length;
      if (n < 2) return `关系目标只有 ${n} 个 rel-item —— 目标粘成一串`;
      return /\.vi-rel-targets \.rel-item::after\s*\{[^}]*content:\s*'·'/.test(CSS_SRC)
        ? null : '分隔点 CSS 规则（.vi-rel-targets .rel-item::after）不见了';
    } },
  { word: 'hóa', name: '🔴 同一组关系目标不许重复印',
    hit: (t) => {
      const m = t.match(/hoa/g) ?? [];
      return m.length <= 4 ? null : `「hoa」在页面上出现 ${m.length} 次 —— 渲染期没去重`;
    } },

  // 🔴 同一方言的音标归一行（`ăn` 原先排出 11 个播放按钮、`/ʔan˧˧/ 河内` 两次）。
  { word: 'ăn', name: '🔴 同一方言的音标归一行、组内去重',
    hit: (t) => {
      const m = t.match(/河内/g) ?? [];
      return m.length <= 1 ? null : `「河内」出现 ${m.length} 次 —— 没按方言归组`;
    } },

  // 2026-12-28 用户定「有 en 用 en，没有用其他兜底，始终用一个词源」：
  //   词源段仍标来源徽标（`.sense-src-lang`），但每个词源号只显示一段，不再多版并印。
  { word: 'ăn', name: '🔴 词源只显示 EN 一段（有 en 时不并印 ZH/VI）',
    hit: (_t, _e, html) => {
      const badges = viEtymBadges(html);
      if (badges.length !== 1 || badges[0] !== 'EN') {
        return `词源应只有 EN 一个来源徽标，实际 ${badges.join('/') || '无'}`;
      }
      if (!html.includes('title="英文维基词典"')) return '来源徽标缺全称 title';
      return null;
    } },
  { word: 'Wiktionary', name: '🔴 没有 en 时兜底显示 vi-edition',
    hit: (_t, _e, html) => {
      const badges = viEtymBadges(html);
      if (!badges.includes('VI')) return `Wiktionary 无 en 应兜底 VI，实际 ${badges.join('/') || '无'}`;
      return null;
    } },
  { word: 'người bệnh', name: '🔴 没有 en 时 vi 优先于中文版',
    hit: (_t, _e, html) => {
      const badges = viEtymBadges(html);
      if (badges.length !== 1 || badges[0] !== 'VI') {
        return `người bệnh 应只显示 VI（vi 优先于 zh），实际 ${badges.join('/') || '无'}`;
      }
      return null;
    } },
  { word: 'Tây', name: '🔴 没有 en 也没有 vi 时兜底中文版',
    hit: (_t, _e, html) => {
      const badges = viEtymBadges(html);
      if (!badges.includes('ZH')) return `Tây 无 en/vi 应兜底 ZH，实际 ${badges.join('/') || '无'}`;
      return null;
    } },

  // 🔴🔴 B18 的 vi 版：有词源就必须印出来，哪怕它挂不上任何义项组。
  //    实测 **407 个词形**（有词源的 1.6%）的词源号与义项组对不上 ⇒ 第一版一个字都不印。
  //    `biên phòng` 是其中之一（56 个「所有可出版义项都挂不上词条」那一类）。
  { word: 'biên phòng', name: '🔴🔴 B18：词源号对不上时词源仍然印出来',
    hit: (t) => (t.includes('漢越詞') || t.includes('Sino-Vietnamese')
      ? null : '有词源而页面上一个字都没有 —— B18 的形状换个条件复发了') },
  // 2026-12-28（对齐其他八门）：无义词源不再单独成块放在释义前，
  //   而是作为「词源 N · 0 条」分支并入释义，下注「暂无对应义项」。
  { word: 'từ', name: '🔴 无义词源作为 0 条分支并入释义（不排在释义前）',
    hit: (t, _e, html) => {
      const senses = html.indexOf('<h3>释义');
      const ci = html.indexOf('Sino-Vietnamese word from 祠');
      if (senses < 0) return '缺「释义」标题';
      if (ci < 0) return '祠 的词源正文没有印出来';
      if (ci < senses) return '无义词源仍排在释义前面';
      if (!t.includes('词源 ④ · 0 条') || !t.includes('词源 ⑤ · 0 条')) {
        return '无义词源没有按 0 条分支编号（④ / ⑤）';
      }
      if (!t.includes('暂无对应义项')) return '无义词源分支缺「暂无对应义项」';
      if (html.includes('vi-etym-orphan')) return '旧的孤词源独立块还在';
      return null;
    } },
  { word: 'A-ghê', name: '🔴 整页无义项但有词源：仍显示词源正文与「暂无对应义项」',
    hit: (t, _e, html) => {
      if (!t.includes('Borrowed from French Aggée')) return '整页无义项的词丢了词源正文';
      if (!t.includes('暂无对应义项')) return '缺「暂无对应义项」';
      if (html.includes('vi-etym-orphan')) return '旧的孤词源独立块还在';
      return null;
    } },

  // 🔴 `paronym`（17,637 行）不许混在语义关系里。
  { word: 'mai', name: '🔴 `形近词` 单开一区，不混在「词汇关系」下',
    hit: (t) => {
      if (!t.includes('形近词')) return null;      // 这个词没有 paronym
      const sem = t.indexOf('词汇关系'); const ortho = t.indexOf('形近与同形');
      if (ortho < 0) return '「形近与同形」区的标题不见了';
      if (sem < 0) return '「词汇关系」区标题不见了';
      return ortho > sem ? null : 'paronym 排进了语义关系区';
    } },
  // 2026-12-28 用户定 B：paronym 与同形词合并成底部「形近与同形」独立区块。
  { word: 'tư', name: '🔴 形近与同形合并区块：形近词 + 同形词同区、不混进词汇关系',
    hit: (_t, _e, html) => {
      const sec = html.match(/<section class="entry-section vi-ortho"[^>]*>([\s\S]*?)<\/section>/)?.[0] ?? '';
      if (!sec.includes('<h3>形近与同形</h3>')) return '缺「形近与同形」区块';
      if (!sec.includes('>形近词</span>')) return '区块内缺「形近词」行';
      if (!sec.includes('>同形词</span>')) return '区块内缺「同形词」行';
      if (!sec.includes('Tư')) return '同形词缺少 Tư';
      if (sec.includes('不打符号时会撞上的词') || sec.includes('仅差附加符号')) {
        return '仍印旧文案「不打符号时会撞上的词 / 仅差附加符号」';
      }
      if (html.includes('vi-homographs')) return '旧同形词独立区块还在';
      if ((html.match(/class="entry-section vi-ortho"/g) ?? []).length !== 1) return '形近与同形区块数量不对';
      const sem = html.indexOf('<h3>词汇关系</h3>');
      const ortho = html.indexOf('<h3>形近与同形</h3>');
      if (sem >= 0 && ortho < sem) return '形近与同形排到词汇关系前面了';
      return null;
    } },

  // ══ ④ 2026-12-26（vi 美化）对齐 DISPLAY_STANDARD 的读者口径 ══
  // 释义标题统计 + 多词源 ├/└ 分支（`chỉ` 有 7 支词源）。
  { word: 'chỉ', name: '🔴 释义有标题与统计（「释义（共 N 条 · 词源 ① …）」）',
    hit: (t, e) => {
      if (!e.senses.length) return '`chỉ` 没有义项 ⇒ 空过了';
      if (!t.includes('释义')) return '没有「释义」标题';
      if (!/共 \d+ 条/.test(t)) return '标题里没有「共 N 条」统计';
      return /词源 [①②③]/.test(t) ? null : '多词源统计没有印出来';
    } },
  { word: 'chỉ', name: '🔴 多词源画了分支符（etym-group-labeled / etym-label）',
    hit: (_t, e, html) => {
      const n = new Set((e.senses as any[]).map((s: any) => s.etymNo)
        .filter((x: any) => x != null)).size;
      if (n < 2) return '`chỉ` 的词源支数 < 2 ⇒ 空过了';
      if (!/class="etym-group[^"]*etym-group-labeled/.test(html)) return '没有分支框（etym-group-labeled）';
      const labels = (html.match(/class="etym-label"/g) ?? []).length;
      return labels >= 2 ? null : `分支标题只有 ${labels} 个`;
    } },
  // 未标注词源支（`nhà` 有 2 条无词源号义项 + 16 条有）。
  { word: 'nhà', name: '🔴 未标注词源单列「词源 ？ · N 条」支',
    hit: (t, e) => {
      const unlabeled = (e.senses as any[]).filter((s) => s.etymNo == null).length;
      if (unlabeled === 0) return '`nhà` 没有无词源号义项 ⇒ 空过了';
      if (!t.includes('未标注词源')) return '没有「未标注词源」支';
      return /词源 [？#]/.test(t) || /词源 \?/.test(t) ? null : '汇总里没有「词源 ？」';
    } },
  // 义项折叠（`ăn` 一个动词组 44 条 > SENSE_PREVIEW=6）。
  { word: 'ăn', name: '🔴 义项超过 6 条给出「…展开剩余 N 条义项」',
    hit: (t, e) => {
      if (e.senses.length <= 6) return '`ăn` 义项 ≤ 6 ⇒ 空过了';
      return /…展开剩余 \d+ 条义项/.test(t) ? null : '没有折叠按钮文案';
    } },
  // 原文定义走 ClampText（`Tây Nguyên` 有 914 字的越语定义）。
  { word: 'Tây Nguyên', name: '🔴 本语言原文定义走 3 行截断（ClampText）',
    hit: (_t, e, html) => {
      const long = (e.senses as any[]).some((s) => (s.vi ?? '').length > 200);
      if (!long) return '`Tây Nguyên` 没有超长越语定义 ⇒ 空过了';
      return /class="sense-src is-clamped"/.test(html) ? null : '原文定义没走 sense-src / is-clamped';
    } },
  // 长词源默认截断 + 「全文」按钮（`toàn` 词源 1,701 字）。
  { word: 'toàn', name: '🔴 长词源压到第一句，留「全文」展开入口',
    hit: (t, e, html) => {
      const long = (e.etymologies as any[])
        .map((y) => String(y.text ?? '')).sort((a, b) => b.length - a.length)[0] ?? '';
      if (long.length <= 400) return '`toàn` 没有超长词源 ⇒ 空过了';
      if (!t.includes('全文')) return '没有「全文」按钮';
      if (!/class="etym-more-btn"/.test(html)) return '「全文」按钮类名不对';
      return t.includes(long.trim().slice(-40)) ? '词源全文仍被整段印在默认页面上' : null;
    } },
  // 仅显示释义开关。
  { word: 'ăn', name: '🔴 释义标题旁有「仅显示释义」与例句总开关',
    hit: (_t, _e, html) => (html.includes('仅显示释义') && html.includes('examples-toggle')
      && html.includes('entry-senses')) ? null : '缺少仅显示释义 / 例句开关 / entry-senses',
  },
  // 多词表达区（P2-vi）。
  { word: 'nhà', name: '🔴 多词表达有「短语与习语」区、分组、可点详情页入口与中文',
    hit: (_t, e, html) => {
      const cols = (e as any).collocations ?? [];
      if (cols.length === 0) return '`nhà` 没有多词表达 ⇒ 空过了';
      if (!html.includes('短语与习语')) return '没有「短语与习语」标题';
      if (!html.includes('phrase-group-label')) return '没有分组标签';
      if (!html.includes('phrase-text phrase-link')) return '没有详情页入口';
      return html.includes('phrase-zh') ? null : '没有中文';
    } },
  // 词汇关系标题 + 顺序（`xanh` 有 synonym/antonym/hypernym/hyponym 等）。
  { word: 'xanh', name: '🔴 词汇关系：标题统一、组按标准顺序排',
    hit: (t, e, html) => {
      const kinds = new Set((e.entryRelations as any[]).map((r) => r.kind));
      if (!kinds.has('synonym') || !kinds.has('antonym')) return '`xanh` 没有近义/反义 ⇒ 空过了';
      if (!html.includes('entry-relations')) return '没有「词汇关系」区';
      if (!t.includes('词汇关系')) return '标题不是「词汇关系」';
      const a = t.indexOf('近义词'); const b = t.indexOf('反义词');
      const c = t.indexOf('上位词'); const d = t.indexOf('下位词');
      if (a < 0 || b < 0 || c < 0 || d < 0) return '关系组名不是带「词」的标准名';
      return (a < b && b < c && c < d) ? null : '关系组顺序不是 近义→反义→上位→下位';
    } },
  // 关系长列表分页（`số` 的词条级派生词 244 条）：用非 expandAll 渲一遍，看 `⋯` / 全部 N。
  { word: 'số', name: '🔴 关系长列表首屏 8 条 + `⋯` + 词条级「全部 N」',
    hit: (_t, e) => {
      const g = globalThis as { __EXPAND_ALL__?: boolean };
      const prev = g.__EXPAND_ALL__;
      g.__EXPAND_ALL__ = false;
      let html2 = '';
      try { html2 = render(e); } finally { g.__EXPAND_ALL__ = prev; }
      const items = (html2.match(/class="rel-item"/g) ?? []).length;
      if (items === 0) return '`số` 没有关系 ⇒ 空过了';
      if (!html2.includes('rel-more-sym')) return '没有 `⋯` 展开按钮';
      if (!/全部 \d+/.test(html2)) return '词条级长列表没有「全部 N」';
      return html2.includes('vi-rel-targets') ? null : '关系行不是 vi-rel-targets 结构';
    } },
  // 2026-12-26（用户定）：读音区照**前 6 门**的 `.phonetic-btn` 胶囊样式 —— IPA 与喇叭
  //   在同一个药丸里（不是 ja/ko 左侧圆形按钮 + 内容行）；主方言胶囊可点（带喇叭），
  //   其余方言是 `is-static` 胶囊（无喇叭）；词头下不再有单独的 `vi-speak` 方形按钮。
  { word: 'ăn', name: '🔴 读音区是前 6 门式 `.phonetic-btn` 胶囊（主方言带喇叭、其余静态）',
    hit: (_t, e, html) => {
      const dialects = new Set((e.pronunciations as any[]).map((p) => p.dialect)).size;
      if (dialects < 2) return '`ăn` 方言数 < 2 ⇒ 空过了';
      if (!/class="phonetic-row"/.test(html)) return '读音区不是 .phonetic-row';
      if (html.includes('vi-speak')) return '词头下还留着单独的 vi-speak 按钮';
      if (!/class="phonetic-btn vi-reading-btn"[^>]*>[\s\S]{0,200}?phonetic-label">河内<[\s\S]{0,300}?phonetic-speaker/.test(html)) {
        return '主方言不是带喇叭的 .phonetic-btn 胶囊（方言标签 + IPA 要在同一个胶囊里）';
      }
      const statics = (html.match(/class="phonetic-btn is-static vi-reading-btn"/g) ?? []).length;
      if (statics < 1) return '其他方言没有做成 is-static 胶囊';
      if (!html.includes('data-tip="国际音标"')) return 'IPA 没有悬停说明（data-tip）';
      return null;
    } },
  // 读音胶囊折叠（照前 6 门标准：主音 + 2 条 + 「更多 (N)」；`Việt Nam` 有 7 个方言）。
  { word: 'Việt Nam', name: '🔴 读音胶囊：主方言 + 2 条 + 「更多 (N)」',
    hit: (_t, e) => {
      const n = new Set((e.pronunciations as any[]).map((p) => p.dialect)).size;
      if (n <= 3) return '`Việt Nam` 方言数 ≤3 ⇒ 空过了';
      const g = globalThis as { __EXPAND_ALL__?: boolean };
      const prev = g.__EXPAND_ALL__;
      g.__EXPAND_ALL__ = false;
      let html2 = '';
      try { html2 = render(e); } finally { g.__EXPAND_ALL__ = prev; }
      const caps = (html2.match(/class="phonetic-btn/g) ?? []).length;
      if (caps !== 3) return `首屏 ${caps} 颗胶囊，期望 3（主方言 + 2 条）`;
      if (!html2.includes('phonetic-more-btn')) return '没有「更多」按钮';
      return new RegExp(`更多 \\(${n - 3}\\)`).test(html2)
        ? null : `「更多」按钮的数字不是 ${n - 3}`;
    } },

  // VI 语种徽标配色（照 ko 契约闸）：共用 `.sense-src-lang` 不能退化成无底色灰字。
  { word: 'nhà', name: '🔴 VI 语种徽标有本语种配色（--vi-soft / --vi-accent）',
    hit: () => {
      const ok = /\.sense-src\[lang='vi'\]\s+\.sense-src-lang\s*\{[^}]*background:\s*var\(--vi-soft\)[^}]*color:\s*var\(--vi-accent\)/s.test(CSS_SRC);
      const n = (CSS_SRC.match(/--vi-accent:/g) ?? []).length;
      if (!ok) return 'styles.css 缺 .sense-src[lang=vi] 的 VI 徽标配色规则';
      return n >= 2 ? null : `--vi-accent 只定义了 ${n} 次（亮/暗两套都要）`;
    } },
  // 义项标签（`hóa` 有 register/dialectal）。
  { word: 'hóa', name: '🔴 义项标签以中文徽标片印出来（sense-chip）',
    hit: (_t, e, html) => {
      const tagged = (e.senses as any[]).some((s) => (s.registers ?? []).includes('dialectal'));
      if (!tagged) return '`hóa` 没有 dialectal 标签 ⇒ 空过了';
      if (!/class="sense-chip lex"/.test(html)) return '没有标签徽标片';
      return html.includes('方言') ? null : '标签没有翻成中文';
    } },
];

/** 全量扫描：对每个抽样词渲染一遍，盯**跨词的结构性契约**。 */
function sweep(words: string[]) {
  let bad = 0;
  let rawKind = 0; let rawPos = 0; let rawDialect = 0; let rawRule = 0;
  let links = 0; let deadLinks = 0;
  let hangul = 0; let kana = 0;
  const kinds = new Set<string>();
  for (const w of words) {
    const e = svc.getEntry(w);
    if (!e) continue;
    const html = render(e);
    const t = bodyText(html);
    // ① 关系徽标不许印英文原码。
    // 🔴🔴 **判据只看 `vi-rel-kind` 那一格，不看整页文字** —— ko 那份第一版扫整页，
    //    报出的 14 处全在**英文释义里**（`related to …`）。
    //    `[[criteria-narrower-than-you-think]]`：它说的是"徽标印了原码"，
    //    不是"页面上出现过这个英文单词"。
    for (const m of html.matchAll(/<span class="rel-kind">([^<]*)<\/span>/g)) {
      if (!m[1].trim() || /^[a-z_]+$/.test(m[1])) {
        console.log(`   🔴 ${w} 的关系徽标没有中文名（\`${m[1]}\`）`);
        rawKind += 1;
      }
    }
    for (const r of [...e.senseRelations, ...e.entryRelations]) {
      kinds.add(r.kind);
      if (r.targetId) links += 1; else deadLinks += 1;
    }
    // ② 词性：两张表都查不到 ⇒ 徽标会是空的（而**空的徽标看起来像"这个词没有词性"**）
    for (const en of e.entries) {
      if (!en.pos) continue;
      const over = VI_POS_LABELS[en.pos];
      if (over === undefined && POS_LABELS[en.pos] === undefined) {
        console.log(`   🔴 ${w} 的词性 \`${en.pos}\` 两张表都没有`);
        rawPos += 1;
      }
    }
    // ③ 方言值：表里没有就不印，而**不印和"源头没说"在页面上长得一样**
    for (const p of e.pronunciations) {
      if (VI_DIALECT_LABELS[p.dialect] === undefined) {
        console.log(`   🔴 ${w} 的方言值 \`${p.dialect}\` 不在表里`);
        rawDialect += 1;
      }
    }
    // ④ `rule_ver`：不在表里 ⇒ 原样印出 `codepoint-v1` 这种内部串
    for (const sp of e.spellings) {
      if (VI_SPELLING_RULE[sp.ruleVer] === undefined) {
        console.log(`   🔴 ${w} 的 rule_ver \`${sp.ruleVer}\` 不在表里 —— 会印内部串`);
        rawRule += 1;
      }
    }
    // ⑤ 三语方针：**例句正文**里不许有韩文/假名（`ref` 里的原文人名是正当的，见上）
    const exTexts = exViTexts(html).join(' ');
    if (HANGUL.test(exTexts)) { console.log(`   🔴 ${w} 例句正文里有韩文`); hangul += 1; }
    if (KANA.test(exTexts)) { console.log(`   🔴 ${w} 例句正文里有假名`); kana += 1; }
  }
  // 🔴 **值域要跨全库查，不只查抽样词**：抽样扫不到的值一样会印给读者。
  const allKinds = (db.prepare(
    'SELECT DISTINCT kind FROM sense_relation WHERE hidden = 0').all() as Array<{ kind: string }>)
    .map((r) => r.kind);
  const missKind = allKinds.filter(
    (k) => VI_RELATION_LABELS[k] === undefined && REL_LABELS[k] === undefined);
  const allDialects = (db.prepare(
    'SELECT DISTINCT dialect FROM pronunciation').all() as Array<{ dialect: string }>)
    .map((r) => r.dialect);
  const missDialect = allDialects.filter((d) => VI_DIALECT_LABELS[d] === undefined);
  const allPos = (db.prepare(
    "SELECT DISTINCT pos FROM entry WHERE pos IS NOT NULL").all() as Array<{ pos: string }>)
    .map((r) => r.pos);
  const missPos = allPos.filter(
    (p) => VI_POS_LABELS[p] === undefined && POS_LABELS[p] === undefined);
  const allEtym = (db.prepare(
    'SELECT DISTINCT etym_type FROM entry WHERE etym_type IS NOT NULL').all() as
    Array<{ etym_type: string }>).map((r) => r.etym_type);
  const missEtym = allEtym.filter((x) => VI_ETYM_TYPE_LABELS[x] === undefined);
  const allEditions = (db.prepare(
    'SELECT DISTINCT src FROM etymology').all() as Array<{ src: string }>).map((r) => r.src);
  const missEdition = allEditions.filter((x) => VI_EDITION_LABELS[x] === undefined);

  // B31：例句标签的全库值域（库里出现的每个键都要有中文名，否则组件静默不印）
  const allExTags = [...new Set((db.prepare(
    'SELECT DISTINCT tags FROM example WHERE tags IS NOT NULL').all() as Array<{ tags: string }>)
    .flatMap((r) => r.tags.split('|')))];
  const missExTag = allExTags.filter((x) => VI_EXAMPLE_TAG_LABELS[x] === undefined);
  // 2026-12-26：义项标签（sense_tag）全库值域 —— 每个 (bucket, value) 都要有中文名。
  const allTagVals = (db.prepare(
    'SELECT DISTINCT bucket, value FROM sense_tag').all() as
    Array<{ bucket: string; value: string }>);
  const tagLabel = (b: string, v: string): string | undefined => b === 'topic'
    ? (VI_TOPIC_LABELS[v] ?? TOPIC_LABELS[v])
    : b === 'register' ? (VI_REGISTER_LABELS[v] ?? REGISTER_LABELS[v])
    : b === 'region' ? VI_REGION_LABELS[v]
    : b === 'grammar' ? VI_GRAMMAR_LABELS[v]
    : VI_USAGE_LABELS[v];
  const missTag = allTagVals.filter((t) => !tagLabel(t.bucket, t.value))
    .map((t) => `${t.bucket}/${t.value}`);

  const dom: Array<[string, string[], number]> = [
    ['关系类别', missKind, allKinds.length],
    ['方言点', missDialect, allDialects.length],
    ['词性', missPos, allPos.length],
    ['词源类型', missEtym, allEtym.length],
    ['词源来源版', missEdition, allEditions.length],
    ['例句标签', missExTag, allExTags.length],
    ['义项标签', missTag, allTagVals.length],
  ];
  console.log('\n── 值域覆盖（**跨全库**，不只抽样词）');
  for (const [name, miss, tot] of dom) {
    console.log(`   ${miss.length === 0 ? '✅' : '🔴'} ${name.padEnd(10)} ${tot} 种，缺名字 ${miss.length} 种${miss.length ? `：${miss.join(' ')}` : ''}`);
    bad += miss.length;
  }
  console.log('\n── 渲染扫描');
  console.log(`   ${rawKind === 0 ? '✅' : '🔴'} 关系徽标印中文名        原码漏出 ${rawKind} 处`);
  console.log(`   ${hangul === 0 ? '✅' : '🔴'} 例句正文无韩文        ${hangul} 个词`);
  console.log(`   ${kana === 0 ? '✅' : '🔴'} 例句正文无假名        ${kana} 个词`);
  console.log(`   ℹ️  关系链接 ${links} 条可点、${deadLinks} 条源头引用了我们没收的词（如实印成纯文本）`);
  console.log(`   ℹ️  抽样扫到 ${kinds.size} 种关系类别`);
  bad += rawKind + rawPos + rawDialect + rawRule + hangul + kana;
  return bad;
}

function main() {
  const argv = process.argv.slice(2);
  const di = argv.indexOf('--dump');
  if (di >= 0) {
    for (const w of argv.slice(di + 1)) {
      const e = svc.getEntry(w);
      console.log(`\n═══ ${w} ═══\n${e ? bodyText(render(e)) : '（查不到）'}`);
    }
    return;
  }
  // 变异：**先正常渲染，再把渲染结果里的一个胶囊按钮换回原生 `<audio controls>`**。
  // 本闸 2026-11-24 起才有变异入口 —— 第一条要守的是「十门统一用胶囊按钮」。
  // 构造问题同 `[[it-display-layer-stage8]]`：这条问的是「组件渲染出了什么元素」，
  // 改数据碰不到它，必须在 HTML 上打坏。
  if (argv.includes('--mutate')) {
    const e = svc.getEntry('và');
    const html = e ? render(e) : '';
    const broken = HUMAN_AUDIO_ENABLED
      ? html.replace(
          /<button[^>]*data-audio-file="[^"]*"[^>]*>[\s\S]*?<\/button>/,
          '<audio controls src="x"></audio>')
      // 🔴 2026-11-26：开关关着时页面本就没有胶囊按钮，「换成 <audio>」是空操作 ⇒
      //    直接注入一个原生播放器，变异在两种状态下都成立。
      : html + '<audio controls src="x"></audio>';
    const check = CHECKS.find((c) => c.name.includes('原生播放器'));
    const caught = !!check && !!e && check.hit('', e, broken) !== null;
    const base = !!check && !!e && check.hit('', e, html) === null;
    console.log(`■ vi 变异（录音形态）`);
    console.log(`   ${caught ? '✅' : '🔴🔴 没逮到'} 渲染结果被换回原生 <audio controls>`);
    console.log(`   ${base ? '✅' : '🔴🔴 反控失败'} 基线仍绿（正常渲染时判据不响）`);
    process.exit(caught && base ? 0 : 1);
  }
  console.log('■ 展示层契约闸（vi）：把 `VietnameseEntryView` 渲染出来，断言可见文字');
  let bad = 0;
  for (const c of CHECKS) {
    const e = svc.getEntry(c.word);
    if (!e) { console.log(`   🔴 ${c.word} 查不到 —— 抽样词必须在库里`); bad += 1; continue; }
    const html = render(e);
    const why = c.hit(bodyText(html), e, html);
    console.log(`   ${why ? '🔴' : '✅'} ${c.word.padEnd(11)} ${c.name}${why ? ` —— ${why}` : ''}`);
    if (why) bad += 1;
  }
  bad += sweep(EXAMPLES.vi ?? []);
  console.log(`\n${bad === 0 ? '■ ✅ 全绿' : `■ 🔴 红 ${bad} 条`}`);
  process.exit(bad === 0 ? 0 : 1);
}

main();
