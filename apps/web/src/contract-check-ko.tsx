/** 展示层契约闸（ko）。2026-09-25（阶段 9c）。
 *
 * ═══ 为什么数据层全绿之后还要这一道 ═══
 * `[[it-display-layer-stage8]]`：**接上展示层是独立一道闸。**
 * ko 这一轮它已经兑现了三次，全是数据闸报绿时逮到的：
 *   · `를` 的读音印出来是 `4mL\``（X-SAMPA 冒充 IPA，98 行）
 *   · `하다` 的罗马字印出来是 `Ko-hada.oga`（**录音文件名**）
 *   · 关系词 34.6% 点下去是空白页（`^팔도` / `경마(競馬)` 直接当词头去比对）
 * 三件事的共同点：**所有形式判据都满足**，只有内容是错的。
 *
 * ⇒ 本闸把 `KoreanEntryView` 用 `react-dom/server` 渲染成静态 HTML，
 *   断言全部盯**去标签之后的可见文字**，不盯 DOM 结构。
 *
 * 跑：npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-ko.tsx
 *     加 `--dump 한국 꽃` 把渲染结果打出来读（找缺陷用的，不是闸）
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import { KoreanEntryView, EXAMPLES, hashFor } from './App';
import { etymologyBrief } from '@synapse-dict/dict-labels';
import { KO_RELATION_LABELS, KO_ANNOTATION_KINDS, POS_LABELS,
         KO_POS_LABELS, KO_CONJ_CLASS_LABELS, koInflParts } from '@synapse-dict/dict-labels';

const svc = getService('ko') as unknown as {
  getEntry(w: string): any;
  db: { prepare(s: string): { all(...a: unknown[]): unknown[] } };
};
const db = svc.db;

function render(entry: unknown): string {
  return renderToStaticMarkup(createElement(KoreanEntryView, {
    entry, speakLocale: 'ko-KR', onWord: () => {}, speak: () => {},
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

type Check = { word: string; name: string; hit: (t: string, e: any, html: string) => string | null };

/** K20：页面上那条关系链接的落点与悬停提示（按可见文字精确找 `<a class="rel-link">`）。 */
function relLink(html: string, target: string): { href: string; title: string | null } | null {
  for (const m of html.matchAll(/<a class="rel-link" href="#([^"]*)"(?: title="([^"]*)")?>([^<]*)<\/a>/g)) {
    if (m[3] === target) return { href: decodeURIComponent(m[1]), title: m[2] ?? null };
  }
  return null;
}

const CHECKS: Check[] = [
  // ══ 韩语特有的字段，必须真的印到页面上 ══
  // 🔴 每一条都写成「这个词必须看得到 X」，不是「渲染没报错」——
  //    `[[it-display-layer-stage8]]`：兜底越体面，缺陷越难发现。
  { word: '한국', name: '修正罗马字（RR）印出来了',
    hit: (t) => (t.includes("han'guk") ? null : '看不到 RR 罗马字') },
  { word: '한국', name: '汉字表记印出来了',
    hit: (t) => (t.includes('韓國') ? null : '看不到汉字表记 韓國') },
  // ⭐ ko 独有的一层：发音形谚文。`읽다` 实际读作 `익따`。
  //    拉丁七门全无这一层，它比 IPA 对中文读者直观得多。
  { word: '읽다', name: '发音形谚文印出来了',
    hit: (t) => (t.includes('익따') ? null : '看不到发音形谚文 익따') },
  // 🔴 音标按 `notation` 加定界符：韩语 98.6% 是**窄式**，印 `/…/` 是错的。
  { word: '읽다', name: '窄式音标印成方括号',
    hit: (t) => (/\[\s*ik̚t͈a̠\s*\]/.test(t) ? null : '窄式音标没印成 [ ]') },
  { word: '아름답다', name: '活用类徽标印出来了',
    hit: (t) => (t.includes('ㅂ 不规则') ? null : '看不到活用类') },
  { word: '아름답다', name: '活用表印出来了并写明共多少个形式',
    hit: (t) => (/活用.*共 \d+ 个形式/.test(t) ? null : '活用区没写共多少个形式') },
  { word: '꽃', name: '关系类别用中文名（不是英文原码）',
    hit: (t) => (t.includes('配用量词') ? null : '看不到「配用量词」——counter 没映射') },
  // B31（2026-11-07）：源头例句标签。读者口径 —— 已知搭配那一句前面必须印「搭配」，已知谚语那一句前面印「谚语」
  //    （数据侧：回归闸 R32／R33、外锚闸「键对上而标签不同」只证明「库里有」）。
  // 🔴 判据按**块**：在 `ex-ko` 块里找正文恰好等于这一句的那块，再看块里的胶囊 ——
  //    整页找字会被别的例句的胶囊顶替（ru C28 第一版就这么配错了块）。
  { word: '실', name: '🔴 B31：已知搭配那一句前面印着「搭配」',
    hit: (_t, _e, html) => {
      const m = [...html.matchAll(/<div class="ex-ko" lang="ko">([\s\S]*?)<\/div>/g)]
        .find((b) => b[1].replace(/<span class="ex-chip">[^<]*<\/span>/g, '') === '실을 감다');
      if (!m) return '页面上找不到例句 실을 감다';
      return /<span class="ex-chip">搭配<\/span>/.test(m[1]) ? null : '那一句前面没有「搭配」胶囊';
    } },
  { word: '개', name: '🔴 B31：已知谚语那一句前面印着「谚语」',
    hit: (_t, _e, html) => {
      const m = [...html.matchAll(/<div class="ex-ko" lang="ko">([\s\S]*?)<\/div>/g)]
        .find((b) => b[1].includes('서당 개 삼 년이면 풍월을 읊는다.'));
      if (!m) return '页面上找不到那句谚语';
      return /<span class="ex-chip">谚语<\/span>/.test(m[1]) ? null : '那一句前面没有「谚语」胶囊';
    } },
  { word: '사랑', name: '例句与译文印出来了',
    hit: (t) => (t.includes('사랑해') && t.includes('爱') ? null : '看不到例句或译文') },

  // ══ 🔴 这三条钉的是本轮真实逮到的缺陷，别让它们回来 ══
  { word: '하다', name: '罗马字不是音频文件名',
    hit: (t) => (/\.(oga|ogg|mp3)/.test(t) ? '罗马字位置印出了音频文件名' : null) },
  { word: '를', name: '读音里没有 X-SAMPA',
    hit: (_t, _e, html) => {
      // 只盯音标值本身：页面上的计数（「共 1 条」「更多 (4)」）也含数字，
      // 盯整页文字会把正常 UI 计数误报成 X-SAMPA 残渣。
      // 2026-12-23：读音行照 ja 改版后音标在 `.ipa`（不再有 `.phonetic-value`）；
      // 判据仍盯音标值本身，并用 `\bipa\b` 容忍类名后面多挂 `ko-tip` 等。
      const vals = [...html.matchAll(/<span class="[^"]*\bipa\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g)].map((m) => m[1]);
      if (vals.length === 0) return '页面上没有 pronunciation 的 .ipa 音标 ⇒ 这条检查空过了';
      return vals.some((v) => /[0-9`\\]/.test(v))
        ? `IPA 里出现了 ASCII 数字/反引号/反斜杠：${vals.filter((v) => /[0-9\`\\]/.test(v)).join('、')}` : null;
    } },
  { word: '한국', name: '关系目标不带 wiktextract 的 `^` 专名标记',
    hit: (t) => (t.includes('^') ? '页面上出现了 `^`' : null) },

  // ══ 🔴 2026-09-25 用户看 `사가` 说「有很多没有释义」那一轮 ══
  //    实测 267,645 个词元里 208,159（77.8%）没有释义，而**回五份源逐行比过，
  //    只有 1.4% 在任何一版里有真释义** —— 是源头的上限（K10），不是我们漏抽。
  //    ⇒ 页面必须**明说**，不许让它看起来像「正常但内容少」。
  // 🔴 这一条**换过口径**（2026-09-25 用户看了第一版之后）：原来断言
  //    「没有释义时要明说源头没给」，页面上印一段「维基词典的五个版本都没有…」。
  //    用户原话：**「这段根本没必要展示，直接展示汉字表记就行，你展示这个让用户很迷惑」**。
  //    ⇒ 现在断言反过来：**没有释义时，页面上不许出现「释义」这个标题**
  //      （标题底下没东西，比没有标题更让人困惑），也不许有那段说明文字。
  //    ⭐ 诚实是结构性的：没有「释义」区本身就说明了没有释义。
  { word: '사가', name: '没有释义时不印空的「释义」标题、也不印说明文字',
    hit: (t) => (/释义/.test(t) || /维基词典/.test(t)
      ? '印了「释义」标题或收录状况说明 —— 读者要的是词义，不是我们的收录状况'
      : null) },
  { word: '사가', name: '汉字表记独立成区（不再混在「语义关系」下面）',
    hit: (t) => (/汉字表记[\s\S]*史家/.test(t) && !/语义关系[\s\S]*史家/.test(t)
      ? null : '汉字表记还印在「语义关系」标题下 —— 读者会以为那是近义词之类') },
  // 🔴 一个文件不可能是 45 个不同词的录音。源头（中文版两片）把 `Y.mp3` 挂在
  //    45 个常用词上，读者点 `가다` 会听到别的声音（`[[dict-framework-doc]]`：错比缺更伤权威）。
  // ══ 🔴 2026-09-27（K33）：关系边的源头标签必须印出来 ══
  // 数据里 64 条南北变体标签（`variety-kp` / `North-Korea`）从建库起就存着，
  // 而展示层**两天没读过这一列** —— 页面上 `수박 껍질만 핥는다` 只是「异形」，
  // 读者看不出它是朝鲜（문화어）的说法。⭐ 逮到它的方式还是那一个：渲染出来读。
  { word: '수박 겉 핥기', name: '关系边的「朝鲜」标签印出来了（南北差异不许丢）',
    hit: (t) => (/异形[\s\S]*수박 껍질만 핥는다[\s\S]*朝鲜/.test(t)
      ? null : '「异形 수박 껍질만 핥는다」旁边没有「朝鲜」—— 读者会以为那只是个近义说法') },
  { word: '소시지', name: '非规范拼写标着「非规范」',
    hit: (t) => (/소세지[\s\S]{0,20}非规范/.test(t)
      ? null : '`소세지` 旁边没有「非规范」—— 读者会把错拼当成可选异体') },
  // 🔴 反向：认不出的码**不许**漏成英文原码。白名单只认 55 个，库里有 70 个。
  { word: '여자', name: '认不出的 tag 没有漏成英文原码',
    hit: (t) => (/\b(hangeul|alternative|dialectal|Early|Modern|spelling)\b/.test(t)
      ? '页面上出现了 tag 的英文原码 —— `koRelationTagLabels` 该把认不出的丢掉' : null) },
  // ══ 🔴 2026-09-27：词源那一块必须有标题，而且在词性**之上** ══
  // 用户看 `아름답다` 问「这是什么啊，我有点看不懂」—— 那段话是词源正文，而它当时
  // ① 压在词性**之下**、紧挨中文释义，② 因为只有一支词源，连「词源 ①」都不印
  // ⇒ 读者看到「形容词 / 一段读不懂的英文 / 美丽的」，那段英文读起来就是义项的一部分。
  // 🔴 这两条是**正向断言**，专门盯着 `etym-title` 这个新类名：
  //    契约闸 `contract-check-etym` 的 G2 禁止"只有一支却印词源①"，认的是 `etym-label`；
  //    改用另一个类名**不能只靠它没报红就算过** —— 必须有一条断言说「这个标题得在」。
  //    否则哪天谁把它删掉，两道闸一条都不会响。
  { word: '아름답다', name: '单词源的词也印「词源」标题（不带序号）',
    hit: (_t, _e, html) => (/class="etym-title"[^>]*>词源</.test(html)
      ? null : '单词源的词没印「词源」标题 —— 那段外文考据又变成无主段落了') },
  { word: '아름답다', name: '词源正文在词性**之上**（层级：词源 > 词性 > 义项）',
    hit: (_t, _e, html) => {
      const i = html.indexOf('class="etym-text"');
      const j = html.indexOf('class="pos-group-label"');
      if (i < 0) return '页面上没有词源正文';
      if (j < 0) return null;                    // 没印词性标签（ko 57% 如此）⇒ 不适用
      return i < j ? null : '词源正文印在词性标签之下 —— 读者会当成义项的一部分';
    } },
  // 🔴 多词源的词：每支都要有标题。441 个词形以前一个都不印（判据只覆盖"词性相同"那一种）。
  // 🔴🔴 2026-10-27 K36①：**读者口径** —— 库里这个词的每一条词源，第一句都得出现在页面上，
  //    不论印在组里还是页尾「其余词源」区。词源闸（`contract-check-etym`）只数「组里那一支」，
  //    页尾区它不看 ⇒ 没有这一条，页尾区整个消失两道闸都不会响。
  //    四个词各钉一种情形：挂 entry（박질하다）／挂在词上（공산당、슬로벤스꼬）／
  //    同来源被同号的组盖住、修前一直印不出来（-다 两条英文版）。
  ...['-다', '공산당', '박질하다', '슬로벤스꼬'].map((w): Check => ({
    word: w, name: '库里每一条词源都印出来（组里或页尾区）',
    hit: (t, e) => {
      const miss = (e.etymology as { edition: string; text: string }[])
        .filter((y) => !t.includes(etymologyBrief(y.text).replace(/\s+/g, ' ').trim()));
      if ((e.etymology as unknown[]).length < (w === '-다' ? 3 : 1)) return '变异前提不成立：库里词源行数不对';
      return miss.length ? `${miss.length} 条没印：${miss.map((y) => y.edition).join('、')}` : null;
    } })),
  { word: '박질하다', name: '中文版词源的徽标不是 EN',
    hit: (_t, _e, html) => (/lang="zh"><span class="sense-src-lang">ZH</.test(html)
      ? null : '中文词源前面没有 ZH 徽标（以前写死成 EN）') },
  // 🔴 2026-10-28 K36 收尾：日文版词源的原文是**日语**，库里存着（证据），而三语方针下读者一个字都不许看到。
  //    读者口径两头都钉：中文译文印出来（带「日文维基词典·中译」）、日语原文**一个字都不在页面上**。
  //    `밟히다` 原来一条词源都没有（只有日文版给了）；`보내다` 的译文带古谚文声点。
  ...['밟히다', '보내다'].map((w): Check => ({
    word: w, name: '日文版词源印中文译文、不印日语原文',
    hit: (t) => {
      if (/として|からの|中期朝鮮語/.test(t)) return '页面上出现了日文版的日语原文';
      if (!t.includes('日文维基词典·中译')) return '没有「日文维基词典·中译」来源标注 —— 读者会当成源头白送的中文';
      if (!t.includes('首见于')) return '日文版的中文译文没印出来';
      return null;
    } })),
  { word: '-ㄹ', name: '两支不同来源的词各自印出词源号（K20 的展示面）',
    hit: (t) => (/词源 ①[\s\S]*词源 ②/.test(t)
      ? null : '两支词源没各自印号 —— 读者分不出这是两个词还是一个词的两种词性') },
  // ── K28／K17（2026-11-02）：**两个方向都断言** —— 本闸没有变异档，正反两组互为对方的变异
  //    （判据写成恒真 ⇒ 反向那几条红；写成恒假 ⇒ 正向那几条红）。
  { word: '앵무새', name: 'K28：混写汉字表记（鸚鵡새）标明「汉字混写」',
    hit: (t) => (t.includes('鸚鵡새') && t.includes('汉字混写') ? null : '没标汉字混写') },
  { word: '한국', name: 'K28 反向：纯汉字表记（韓國）不标「汉字混写」',
    hit: (t) => (t.includes('韓國') && !t.includes('汉字混写') ? null : '纯汉字也被标成混写') },
  { word: '걷다', name: 'K17：同形词活用类可能不同（걷다「走/卷起」）的标注印出来了',
    hit: (t) => (t.includes('同形词可能不同') ? null : '没有「同形词可能不同」') },
  { word: '감사하다', name: 'K17 反向：여불규칙（由发音决定）多词条也不标',
    hit: (t) => (!t.includes('同形词可能不同') ? null : '-하다 词被误标') },
  { word: '아름답다', name: 'K17 反向：只有一个词条的不标',
    hit: (t) => (!t.includes('同形词可能不同') ? null : '单词条被误标') },
  // ── K20（2026-11-11）：关系边落到具体词条。悬停提示原来取「词形下排第一的那句」，同形异义时 47% 是别的词。
  //    正反都断言（本闸没有变异档，正反互为对方的变异）。
  { word: '朝', name: 'K20：조정(朝廷) 的提示是 朝廷，不是同形词 漕艇（划船）',
    hit: (_t, _e, html) => {
      const l = relLink(html, '조정(朝廷)');
      if (!l) return '找不到链接 조정(朝廷)';
      return l.title && l.title.includes('朝廷') && !l.title.includes('划船') ? null : `提示是「${l.title}」`;
    } },
  { word: '不', name: 'K20：多字汉字 不明 直达谚文词 불명（不再先落到只有一条指针的汉字页）',
    hit: (_t, _e, html) => {
      const l = relLink(html, '不明');
      return l && l.href === '불명' ? null : `落点是 ${l?.href ?? '（没有链接）'}`;
    } },
  { word: '単', name: 'K20 反向：单字汉字目标 單 仍落到字符页（不落到同音词堆 단）',
    hit: (_t, _e, html) => {
      const l = relLink(html, '單');
      return l && l.href === '單' ? null : `落点是 ${l?.href ?? '（没有链接）'}`;
    } },
  // 🔴 第一版用的是 `器` 页的 `사기` —— 它已被「单字派生」规则锚到 沙器（提示「瓷器，陶瓷」是对的），闸红是例子选错了
  { word: '아내', name: 'K20：认不准是哪个词的链接，提示列出各同形词（用「／」隔开，不冒充其中一个）',
    hit: (_t, _e, html) => {
      const l = relLink(html, '부인');
      if (!l) return '找不到链接 부인';
      return l.title && l.title.includes(' ／ ') ? null : `提示是「${l.title}」`;
    } },
  { word: '器', name: 'K20：单字派生 사기 锚到 沙器，提示是瓷器（不是 詐欺／士氣）',
    hit: (_t, _e, html) => {
      const l = relLink(html, '사기');
      return l && l.title && l.title.includes('瓷') && !l.title.includes(' ／ ') ? null : `提示是「${l?.title}」`;
    } },
  { word: '조정', name: 'K20：落点页上 朝廷 那个词条的义项带着词条标记（跳过来能高亮）',
    hit: (_t, e, html) => {
      const id = (e.senses ?? []).find((x: any) => x.zh === '朝廷')?.entryId;
      return id != null && html.includes(`data-ko-entry="${id}"`) ? null : '义项上没有词条标记';
    } },
  { word: '가다', name: '录音不是张冠李戴的 `Y.mp3`',
    hit: (_t, e) => ((e.audio ?? []).some((a: any) => a.file === 'Y.mp3')
      ? '挂着 `Y.mp3`（同一个文件挂在 45 个词上）' : null) },
  // 2026-12-23（用户定）：读音行不再印地区徽标（首尔标准音 / 朝鲜）——
  // `region` 全库只有三种值（Seoul 110,236 行 / North-Korea 8 行 / NULL），有地区的词只占 31%，
  // 区分度太低。数据 `pronunciation.region` 保留；页面不许再出现地区徽标或源头码。
  { word: '析', name: '🔴 反向：读音区不再印地区徽标（数据仍有地区）',
    hit: (t: string, e: any, html: string) => {
      const regions = (e.pronunciations ?? []).map((p: any) => p.region).filter(Boolean);
      if (regions.length < 2) return '`析` 不是多条读音带地区 ⇒ 这条检查空过了';
      if (/class="badge region"/.test(html)) return '页面仍印着地区徽标';
      if (t.includes('首尔标准音') || t.includes('SK-Standard,Seoul')) return '页面仍出现首尔标准音/源头码';
      return null;
    } },
  { word: '신의주', name: '🔴 反向：多地区（朝鲜＋首尔）也不印地区徽标',
    hit: (t: string, e: any, html: string) => {
      const regions = new Set((e.pronunciations ?? []).map((p: any) => p.region).filter(Boolean));
      if (regions.size < 2) return '`신의주` 没有两个地区 ⇒ 这条检查空过了，换样本词';
      if (/class="badge region"/.test(html)) return '页面仍印着地区徽标';
      if (t.includes('朝鲜') || t.includes('首尔标准音')
          || t.includes('SK-Standard,Seoul') || t.includes('North-Korea')) {
        return '页面仍出现地区名/源头码';
      }
      return null;
    } },
  // 2026-12-23（用户定，照 ja）：读音行 = 独立圆形朗读按钮 + 内容行（发音形谚文 / IPA），
  // 不再用 `.phonetic-btn` 胶囊；没有发音形谚文就没有可读文本 ⇒ 不画按钮、补 30px 对齐。
  // 걷다：回填英文版发音形后 2 条有 hangeul（걷(ː)따 / 걷따）＋ 1 条无（`ˈkɘːt̚t͈a̠`，日文版）。
  { word: '걷다', name: '🔴 读音行照 ja：独立朗读按钮＋内容行（无 hangeul 不画按钮）',
    hit: (_t, _e, html) => {
      const rows = [...html.matchAll(/<div class="phonetic-row ko-reading[^"]*">([\s\S]*?)<\/div>/g)]
        .map((m) => m[0]);
      if (rows.length !== 3) return `样本读数不对：걷다 应有 3 条读音，实际 ${rows.length}`;
      const speakBtn = (html.match(/<button class="ko-speak"/g) || []).length;
      const nospeak = rows.filter((r) => r.includes('ko-reading-nospeak')).length;
      if (speakBtn !== 2 || nospeak !== 1) {
        return `应为 2 个朗读按钮 ＋ 1 条无按钮行，实际 ${speakBtn} / ${nospeak}`;
      }
      if (rows.some((r) => r.includes('phonetic-btn'))) return '读音行还套着旧的 .phonetic-btn 胶囊';
      if (!rows.some((r) => r.includes('aria-label="播放合成发音 걷따"'))) {
        return '朗读按钮没写明读的是发音形 걷따';
      }
      if (!rows.some((r) => r.includes('aria-label="播放合成发音 걷(ː)따"'))) {
        return '第一条读音没拿到英文版配对出的发音形 걷(ː)따';
      }
      if (!rows.some((r) => r.includes('ko-reading-nospeak') && r.includes('ˈkɘːt̚t͈a̠'))) {
        return '无发音形的第三条（日文版音位式）应走 nospeak 行';
      }
      if (!rows.some((r) => r.includes('class="ko-hangeul-phonetic ko-tip"')
          && r.includes('data-tip="发音形谚文（实际读音，含音变）"'))) {
        return '发音形谚文没有即时悬浮说明';
      }
      if (!rows.some((r) => /\bipa\b/.test(r) && r.includes('data-tip="国际音标（窄式记音）"'))) {
        return 'IPA 没有即时悬浮说明';
      }
      return null;
    } },
  { word: '읽다', name: '🔴 英文版未打 tag 的发音形也已配对（[iɭt͈a̠] → 일따 有朗读按钮）',
    hit: (_t, _e, html) => {
      const rows = [...html.matchAll(/<div class="phonetic-row ko-reading[^"]*">([\s\S]*?)<\/div>/g)]
        .map((m) => m[0]);
      if (rows.length !== 2) return `읽다 应有 2 条读音，实际 ${rows.length}`;
      const r2 = rows.find((r) => r.includes('iɭt͈a̠')) ?? '';
      if (!r2.includes('일따')) return '第二行缺发音形谚文 일따';
      if (!r2.includes('aria-label="播放合成发音 일따"')) return '第二行没有朗读按钮（或 aria-label 不对）';
      return null;
    } },
  // 2026-12-23（用户定）：撤掉「多版一致」徽标 —— 它是建库阶段 3 的 QA 统计，不是读者信息。
  // 数据 `pronunciation.src` / `endorsed` 保留（账本与闸还要看），页面不许再印。
  { word: '사랑', name: '🔴 反向：「多版一致」徽标不印给读者（数据里仍 endorsed）',
    hit: (_t, e: any, html) => {
      const endorsed = (e.pronunciations ?? []).filter((p: any) => p.endorsed);
      if (endorsed.length === 0) return '样本词 사랑 没有 endorsed 读音 ⇒ 这条检查空过了';
      if (html.includes('多版一致') || /class="badge endorsed"/.test(html)) {
        return '页面上仍印着「多版一致」徽标';
      }
      return null;
    } },

  // ══ 2026-12-23 ko 美化 E（汉字音表格 + 折叠 + 词条读音标题）══
  { word: '사', name: '🔴 汉字音：三列表格 + >24 默认折叠 + 词条读音标题',
    hit: (_t, e: any, html) => {
      const sec = (html.match(/<section class="entry-section ko-hanja-readings"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('<table class="ko-hanja-table">')) return '汉字音不是表格';
      for (const h of ['<th scope="col">汉字</th>', '<th scope="col">音训</th>', '<th scope="col">英文释义</th>']) {
        if (!sec.includes(h)) return `表头缺列 ${h}`;
      }
      const rows = (sec.match(/<td class="ko-hanja">/g) || []).length;
      const want = (e.hanjaReadings ?? []).length;
      if (want < 25) return `样本词 사 的汉字音只有 ${want} 条 ⇒ 折叠检查空过`;
      if (rows !== want) return `表格行数 ${rows} ≠ 数据 ${want}`;
      if (!sec.includes(`>共 ${want} 字<`)) return `摘要没印「共 ${want} 字」`;
      if (/<details[^>]*\bopen\b/.test(sec)) return `${want} 条的汉字音默认是展开的（应折叠）`;
      if (!sec.includes('<td class="ko-hanja">四</td><td class="ko-eumhun">넉 사</td><td class="ko-hanja-gloss" lang="en">four</td>')) {
        return '四（넉 사 / four）那一行没按三列印出来';
      }
      const mo = /<h3[^>]*>词条读音<\/h3>/.exec(html);
      const mh = /<h3[^>]*>汉字音<\/h3>/.exec(html);
      if (!mo) return '有汉字音区却没有「词条读音」标题';
      if (!mh) return '找不到「汉字音」标题';
      if (!(mo.index < mh.index)) return '「词条读音」不在「汉字音」之前';
      return null;
    } },
  { word: '쇄', name: '🔴 汉字音（≤24 条）默认展开 + 无读音行也有词条读音标题',
    hit: (_t, e: any, html) => {
      const sec = (html.match(/<section class="entry-section ko-hanja-readings"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      const n = (e.hanjaReadings ?? []).length;
      if (n === 0 || n > 24) return `样本词 쇄 的汉字音条数 ${n} 不在 1–24 ⇒ 检查空过`;
      if (!/<details[^>]*\bopen\b/.test(sec)) return `${n} 条的汉字音应默认展开`;
      const rows = (sec.match(/<td class="ko-hanja">/g) || []).length;
      if (rows !== n) return `表格行数 ${rows} ≠ 数据 ${n}`;
      if (!/<section class="ko-readings">[\s\S]*?<h3[^>]*>词条读音<\/h3>/.test(html)) {
        return '无读音行（但有汉字音）的词条没有「词条读音」标题';
      }
      return null;
    } },
  { word: '한국', name: '🔴 反向：没有汉字音区就不加「词条读音」标题',
    hit: (_t, e: any, html) => {
      if ((e.hanjaReadings ?? []).length !== 0) return '样本词 한국 有汉字音 ⇒ 检查空过';
      return html.includes('词条读音') ? '没有汉字音也加了「词条读音」标题' : null;
    } },

  // ══ 2026-12-16 ko 统一美化（照 DISPLAY_STANDARD）══
  { word: '한국', name: '🔴 释义板块：entry-senses 公共类 + 条数统计 + 仅显示释义开关',
    hit: (_t, _e, html) => {
      const ok = /class="entry-section entry-senses ko-senses/.test(html)
        && /class="section-count"/.test(html)
        && /仅显示释义/.test(html)
        && /隐藏例句/.test(html);
      return ok ? null : '缺 entry-senses / 标题统计 / 仅显示释义或隐藏例句开关';
    } },
  { word: '한국', name: '🔴 词头只留 h2；罗马字/汉字表记/活用类在 entry-meta-row entry-badges',
    hit: (_t, _e, html) => {
      const h = html.match(/<header class="entry-header">([\s\S]*?)<\/header>/)?.[1] ?? '';
      if (!h.includes('<h2')) return '找不到词头 header';
      if (h.includes('badge') || h.includes('ko-roman')) return '词头 header 里还留着徽标/罗马字';
      const meta = html.match(/<div class="entry-meta-row entry-badges">([\s\S]*?)<\/div>/)?.[1] ?? '';
      if (!meta.includes('hanja') || !meta.includes('ko-roman')) return 'entry-badges 里缺汉字表记或罗马字';
      return null;
    } },
  { word: '아름답다', name: '🔴 词形：走共用 WordFormsSection（词形 → 变化形式）',
    hit: (_t, _e, html) => {
      if (!/class="entry-section entry-forms"/.test(html)) return '没有共用 entry-forms 板块';
      const i = html.indexOf('class="entry-section entry-forms"');
      const seg = html.slice(i, i + 400);
      if (!/变化形式/.test(seg)) return '词形区没有「变化形式」槽名';
      if (!/共 \d+ 个形式/.test(seg)) return '活用表没有「共 N 个形式」计数';
      return null;
    } },
  { word: '걷다', name: '🔴 活用表：语体分组表格（类别 / 活用形 / 词形）',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section entry-forms"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('<table class="ko-infl-table">')) return '不是表格';
      for (const h of ['<th scope="col">类别</th>', '<th scope="col">活用形</th>', '<th scope="col">词形</th>']) {
        if (!sec.includes(h)) return `表头缺列 ${h}`;
      }
      const cats = [...sec.matchAll(/<th[^>]*class="ko-infl-cat"[^>]*>([^<]+)<\/th>/g)].map((m) => m[1]);
      const want = ['无标记', '非格式体', '非格式体尊敬', '格式体', '格式体尊敬'];
      if (cats.join('→') !== want.join('→')) return `语体分组顺序不对：${cats.join('→')}`;
      if (!/class="ko-infl-label">非过去 陈述</.test(sec)) return '活用形列没拆出「非过去 陈述」';
      if (!/걸어요/.test(sec)) return '词形丢了';
      return null;
    } },
  { word: '가실', name: '🔴 词形：活用形页的「所属词条」槽列原形',
    hit: (t, _e, html) => {
      if (!/所属词条/.test(t)) return '活用形页没有「所属词条」槽名';
      if (!t.includes('가다')) return '所属词条里看不到原形 가다';
      return /class="ja-bases"/.test(html) ? null : '原形列表没走共用 .ja-bases 结构';
    } },
  { word: '한국', name: '🔴 例句：共用 ex-ko / ex-zh / ex-ref + 出处「——」',
    hit: (_t, _e, html) => {
      if (!/class="ex-ko"/.test(html)) return '例句正文没有 .ex-ko';
      if (!/class="ex-zh"/.test(html)) return '例句译文没有 .ex-zh';
      if (!/class="ex-ref"><span class="ex-ref-from">——<\/span>/.test(html)) return '出处没有「——」引导或没走 .ex-ref';
      if (/class="example-text"|class="example-zh"|class="example-ref"/.test(html)) return '还残留旧的 example-* 类名';
      return null;
    } },
  { word: '산', name: '🔴 词汇关系：标题「词汇关系」+ 固定顺序 + 两列 grid',
    hit: (_t, _e, html) => {
      if (!/<section class="entry-section ko-entry-relations"[^>]*>\s*<h3>词汇关系<\/h3>/.test(html)) {
        return '没有「词汇关系」标题的 ko-entry-relations 区';
      }
      if (!/class="rel-row ko-rel-row"/.test(html) || !/class="ko-rel-targets"/.test(html)) {
        return '关系行没走 ko-rel-row / ko-rel-targets 两列 grid';
      }
      const sec = html.match(/<section class="entry-section ko-entry-relations"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
      const kinds = [...sec.matchAll(/<span class="rel-kind">([^<]*)<\/span>/g)].map((m) => m[1]);
      const idx = (k: string) => kinds.indexOf(k);
      if (idx('近义词') < 0 || idx('反义词') < 0) return '样本词 산 缺少近义/反义组 ⇒ 检查空过';
      if (!(idx('近义词') < idx('反义词') && idx('反义词') < idx('派生词'))) {
        return `关系组顺序不对：${kinds.join(' / ')}`;
      }
      return null;
    } },
  { word: '사랑', name: '🔴 其余词源：收进释义板块、用 .etym-title 小字标题（不再是一级 h3）',
    hit: (_t, _e, html) => {
      if (!/class="entry-section entry-senses ko-senses/.test(html)) return '没有 entry-senses 板块';
      if (/<h3>其余词源<\/h3>/.test(html)) return '其余词源还是独立的一级 h3';
      if (!/class="etym-title">其余词源<\/div>/.test(html)) return '其余词源没有 .etym-title 小字标题';
      const oe = html.indexOf('class="ko-etym-orphan"');
      const es = html.indexOf('class="entry-section entry-senses ko-senses');
      if (oe < 0 || es < 0 || oe < es) return '其余词源不在释义板块内（有义项时）';
      if (!html.includes('韩文维基词典') || !html.includes('ᄉᆞ라ᇰ')) return '其余词源正文/来源标签丢了';
      return null;
    } },
  { word: '셋', name: '🔴 其余词源长文（>220 字）给「全文」入口，不静默截断',
    hit: (t, _e, html) => {
      if (!html.includes('类类似的词彙') && !t.includes('類似的詞彙')) return '样本词 셋 没有超长其余词源 ⇒ 这条检查空过了';
      return /class="ko-etym-orphan"[\s\S]*?class="etym-more-btn"[^>]*>全文</.test(html)
        ? null : '其余词源长文没有「全文」按钮（仍被静默截断）';
    } },
];

/** 全量扫描：对每个抽样词渲染一遍，盯**跨词的结构性契约**。 */
function sweep(words: string[]) {
  let bad = 0;
  const seenKinds = new Set<string>();
  let deadLinks = 0; let links = 0; let annotationLinks = 0;
  let rawCode = 0;
  for (const w of words) {
    const e = svc.getEntry(w);
    if (!e) continue;
    const html = render(e);
    const t = bodyText(html);
    // ① 关系类别名一律是中文 —— 英文原码漏到页面上就是 `|| g.kind` 那个坑。
    // 🔴🔴 **判据只看 `rel-kind` 那一格，不看整页文字。** 第一版扫的是整页，
    //    当场报「原码漏出 14 处」—— 而那 14 处全在**英文释义里**
    //    （`a region ... related to ...`）。判据比它要描述的东西宽了一整个数量级，
    //    `[[criteria-narrower-than-you-think]]`：它说的是"类别徽标印了原码"，
    //    不是"页面上出现过这个英文单词"。
    const kindCells = [...html.matchAll(/<span class="rel-kind">([^<]*)<\/span>/g)]
      .map((m) => m[1]);
    for (const cell of kindCells) {
      if (/^[a-z_]+$/.test(cell)) {
        console.log(`   🔴 ${w} 的关系徽标印的是英文原码 \`${cell}\``);
        rawCode += 1;
      }
    }
    for (const g of [...e.relations, ...e.senses.flatMap((s: any) => s.relations)]) {
      seenKinds.add(g.kind);
      // ② 汉字注那一族不许是链接；其余的链接必须有 targetNorm
      for (const it of g.items) {
        if (KO_ANNOTATION_KINDS.has(g.kind)) {
          if (html.includes(`href="#${hashFor(it.target)}"`)) annotationLinks += 1;
        } else if (it.targetNorm) { links += 1; } else { deadLinks += 1; }
      }
    }
    // ③ 词性徽标不许印英文原码
    for (const en of e.entries) {
      if (!en.pos) continue;
      const label = KO_POS_LABELS[en.pos] ?? POS_LABELS[en.pos];
      if (label === undefined) {
        console.log(`   🔴 ${w} 的词性 \`${en.pos}\` 两张表都没有 —— 徽标会印原码`);
        bad += 1;
      }
    }
    // ④ 活用类徽标不许印韩语原词（表里没有就会落回原词）
    for (const en of e.entries) {
      if (en.conjClass && !KO_CONJ_CLASS_LABELS[en.conjClass]) {
        console.log(`   🔴 ${w} 的活用类 \`${en.conjClass}\` 不在表里`);
        bad += 1;
      }
    }
  }
  console.log(`   ${rawCode === 0 ? '✅' : '🔴'} 关系类别印的是中文名        原码漏出 ${rawCode} 处`);
  console.log(`   ${annotationLinks === 0 ? '✅' : '🔴'} 汉字表记印文本不印链接      被印成链接 ${annotationLinks} 条`);
  console.log(`   ℹ️  关系链接 ${links} 条可点、${deadLinks} 条源头引用了我们没收的词（K21，如实印成纯文本）`);
  console.log(`   ℹ️  本轮扫到 ${seenKinds.size} 种关系类别`);
  bad += rawCode + annotationLinks;
  return bad;
}

const argv = process.argv.slice(2);
if (argv[0] === '--dump') {
  for (const w of argv.slice(1)) {
    const e = svc.getEntry(w);
    if (!e) { console.log(`\n🔴 ${w} 查不到`); continue; }
    const html = render(e);
    console.log(`\n${'='.repeat(70)}\n${w}   (${html.length} 字节 HTML)\n${'='.repeat(70)}`);
    console.log(html
      .replace(/<\/(div|li|section|details|summary|h3|h2|p|ul|ol|article)>/g, '\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')
      .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'));
  }
  process.exit(0);
}

console.log('\n═══ ko 展示层契约闸 ═══');
let red = 0;
for (const c of CHECKS) {
  const e = svc.getEntry(c.word);
  if (!e) { console.log(`   🔴 ${c.word.padEnd(6)} ${c.name} —— 这个词查不到`); red += 1; continue; }
  const html = render(e);
  const why = c.hit(bodyText(html), e, html);
  if (why) { console.log(`   🔴 ${c.word.padEnd(6)} ${c.name.padEnd(28)} ${why}`); red += 1; }
  else console.log(`   ✅ ${c.word.padEnd(6)} ${c.name}`);
}

// 2026-12-16（ko 统一美化）：默认（不展开）模式下的折叠/长列表断言。
// 主循环里 `__EXPAND_ALL__ = true` 会把全部读音/关系一次印出来，`更多`/`全部 N` 会消失。
{
  const g = globalThis as { __EXPAND_ALL__?: boolean };
  const prev = g.__EXPAND_ALL__;
  g.__EXPAND_ALL__ = false;
  try {
    const e = svc.getEntry('대뇌');
    const h = render(e);
    const nRows = (h.match(/class="phonetic-row ko-reading[^"]*"/g) || []).length;
    if (nRows === 3 && /class="phonetic-more-btn"[^>]*>更多 \(6\)/.test(h)) {
      console.log('   ✅ 대뇌     🔴 读音默认 3 条 + 「更多 (6)」');
    } else {
      red += 1;
      console.log(`   🔴 대뇌     读音折叠不对（渲染 ${nRows} 行，应为 3 行 + 更多 (6)）`);
    }
    const e2 = svc.getEntry('가');
    const h2 = render(e2);
    if (/class="rel-more rel-all"[^>]*>全部 \d+/.test(h2)) {
      console.log('   ✅ 가      🔴 词条级长关系列表有「全部 N」');
    } else {
      red += 1;
      console.log('   🔴 가      词条级长关系列表没有「全部 N」');
    }
    const e3 = svc.getEntry('치다');
    const h3 = render(e3);
    if (/class="sense-more-num"/.test(h3) && /…展开剩余 \d+ 条义项/.test(h3)) {
      console.log('   ✅ 치다     🔴 义项折叠：默认 6 条 +「…展开剩余 N 条义项」');
    } else {
      red += 1;
      console.log('   🔴 치다     义项折叠不是标准样式（缺 sense-more-num 或固定文案）');
    }
  } finally {
    g.__EXPAND_ALL__ = prev;
  }
}

console.log('\n═══ 结构性契约（扫欢迎页推荐词 ＋ 一批高频词）═══');
// 🔴 抽样不能只用推荐词 —— 那是我挑出来"好看"的，天然偏向没问题的页面
//    （`[[verification-gates-not-sampling]]`）。补一批**按关系数排前列**的词，
//    它们是版面压力最大的那一端。
const heavy = (db.prepare(
  'SELECT d.word FROM sense_relation r JOIN dict d ON d.id = r.word_id'
  + ' GROUP BY r.word_id ORDER BY COUNT(*) DESC LIMIT 40').all() as { word: string }[])
  .map((r) => r.word);
red += sweep([...(EXAMPLES.ko ?? []), ...heavy]);

// （2026-12-23 用户定：地区徽标已撤掉，原来「region 全值域都有中文名」的覆盖块随
//   `KO_PRON_REGION_LABELS` 一起退役；反向断言在 `析` / `신의주` 两条里。）

// 2026-12-23（ko 美化 C）：活用标签全值域都必须能拆成「语体 / 时制 / 式」——
// 拆不开的会落进 `其他` 并把原标签甩给读者。查全库值域，不只抽样。
{
  const labels = (db.prepare(
    'SELECT DISTINCT label_zh FROM inflection WHERE label_zh IS NOT NULL AND label_zh <> \'\''
  ).all() as Array<{ label_zh: string }>).map((r) => r.label_zh);
  const bad = labels.filter((l) => {
    const p = koInflParts(l);
    return p.style === '其他' || !p.display;
  });
  if (labels.length < 10) {
    red += 1;
    console.log(`   🔴 活用标签样本只有 ${labels.length} 个 ⇒ 这条检查空过了`);
  } else if (bad.length) {
    red += 1;
    console.log(`   🔴 活用标签拆不开（全值域 ${labels.length} 个里 ${bad.length} 个）：${bad.join('、')}`);
  } else {
    console.log(`   ✅ 活用标签全值域 ${labels.length} 个都能拆成语体/时制/式`);
  }
}

if (red) { console.log(`\n🔴 ko 展示层契约闸：${red} 条红`); process.exit(1); }
console.log('\n■ ko 展示层契约闸全绿 ✓');
