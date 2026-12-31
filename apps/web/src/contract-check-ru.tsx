/**
 * **ru 展示层契约闸** —— 用真服务数据渲染 `RussianEntryView`，断言**读者看见什么**。2026-10-25（ru 阶段 9b）。
 *
 *     npm run gate:ru-display
 *     npm run gate:ru-display -- --mutate
 *
 * ═══ 为什么必须有它 ═══
 * vi 阶段 9：数据层十一道闸全绿，渲染出来当场逮到 8 个缺陷；ru 9a 第一次渲染就逮到三个
 * （同形异重音并组、指针目标带重音解析不到、高频词的俄/英义项没有中文）。
 * ⭐ 逮到它们的方式只有一个：**把数据渲染出来读**。这道闸把「读」变成断言。
 *
 * ⚠️ 它直接渲染视图、不走 `App.tsx` 的分发 —— 分发由 `dispatch-audit.ts` 守（vi 那一跤）。
 * ⚠️ 前端类型是手抄镜像；这里喂的是**服务真实返回的对象**，形状对不上会直接渲染错 ⇒ 这里就是对账。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import { RussianEntryView, EXAMPLES } from './App';
import { POS_LABELS, REL_LABELS, RU_POS_LABELS, RU_RELATION_LABELS, RU_INFL_TAG_LABELS, RU_GRAMMAR_LABELS,
  RU_USAGE_LABELS, RU_USAGE_UNPRINTED, RU_FAMILY_POS_LABELS, RU_FAMILY_FORM_LABELS, RU_ASPECT_SUBKIND_LABELS,
  RU_ETYM_TYPE_LABELS, RU_EDITION_LABELS, RU_EXAMPLE_TAG_LABELS, RU_TOPIC_LABELS, TOPIC_LABELS, ruRelTagLabel } from '@synapse-dict/dict-labels';

const svc = getService('ru') as unknown as { getEntry(w: string): any;
  search(p: string, l: number): Array<{ word: string }>;
  db: { prepare(s: string): { all(...a: unknown[]): unknown[] } } };

/** C11：**全值域**标签覆盖。抽样页（L1–L10）只逮得到样本词碰巧用到的键 ——
 *  第一版跑出来只红了 `emphatic` 一个，而全值域一查是 59＋27＋51 个漏映射。
 *  ⚠️ 键是展示层**真的 SELECT 的那一列**（entry.pos／inflection.tags 拆开／sense_tag.value／关系的 kind/rel_group/form_group）。 */
function domainGaps(): string[] {
  const q = (sql: string) => (svc.db.prepare(sql).all() as Array<{ v: string }>).map((r) => r.v);
  const gaps: string[] = [];
  const need = (what: string, vals: string[], ok: (v: string) => boolean) => {
    const bad = vals.filter((v) => v != null && v !== '' && !ok(v));
    if (bad.length) gaps.push(`${what} ${bad.length} 个：${bad.slice(0, 8).join('、')}`);
  };
  need('词性', q('SELECT DISTINCT pos AS v FROM entry'), (v) => !!(RU_POS_LABELS[v] ?? POS_LABELS[v]));
  need('关系种类', q('SELECT DISTINCT kind AS v FROM sense_relation WHERE hidden = 0'), (v) => !!(RU_RELATION_LABELS[v] ?? REL_LABELS[v]));
  need('词族词性组', q('SELECT DISTINCT rel_group AS v FROM sense_relation WHERE rel_group IS NOT NULL'), (v) => !!RU_FAMILY_POS_LABELS[v]);
  need('关系标签', [...new Set(q('SELECT DISTINCT tags AS v FROM sense_relation WHERE tags IS NOT NULL')
    .flatMap((v) => { try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch { return []; } }) as string[])],
    (v) => ruRelTagLabel(v) !== null);
  need('词族构词组', [...new Set(q('SELECT DISTINCT form_group AS v FROM sense_relation WHERE form_group IS NOT NULL')
    .flatMap((v) => v.split('+')))], (v) => !!RU_FAMILY_FORM_LABELS[v]);
  need('体对 subkind', [...new Set(q('SELECT DISTINCT subkind AS v FROM sense_relation WHERE subkind IS NOT NULL')
    .flatMap((v) => v.split('+')))], (v) => !!RU_ASPECT_SUBKIND_LABELS[v]);
  const infl = new Set<string>();
  for (const v of q('SELECT DISTINCT tags AS v FROM inflection')) for (const t of (v ?? '').split('|')) infl.add(t);
  need('变位表标签', [...infl].filter((t) => !t.startsWith('src-')), (v) => !!RU_INFL_TAG_LABELS[v]);
  // 2026-12-31 五桶对齐：kind = register / usage / region / topic / grammar
  need('标签桶', q('SELECT DISTINCT kind AS v FROM sense_tag'),
    (v) => ['register', 'usage', 'region', 'topic', 'grammar'].includes(v));
  const tagOk = (kind: string, v: string) => RU_USAGE_UNPRINTED.has(v) || (kind === 'topic'
    ? !!(RU_TOPIC_LABELS[v] ?? TOPIC_LABELS[v])
    : kind === 'grammar' ? !!(RU_GRAMMAR_LABELS[v] ?? RU_USAGE_LABELS[v]) : !!RU_USAGE_LABELS[v]);
  for (const [what, kind] of [['语域标签', 'register'], ['用法标签', 'usage'], ['地区标签', 'region'],
    ['语法标签', 'grammar'], ['领域标签', 'topic']] as const) {
    // 要么映射、要么在冻结的「有意不印」名单里 —— 新值进来就红，不静默丢
    need(what, q(`SELECT DISTINCT value AS v FROM sense_tag WHERE kind = '${kind}'`), (v) => tagOk(kind, v));
  }
  need('词源类型', q('SELECT DISTINCT etym_type AS v FROM etymology WHERE etym_type IS NOT NULL'), (v) => !!RU_ETYM_TYPE_LABELS[v]);
  need('版名', q('SELECT DISTINCT src AS v FROM entry'), (v) => !!RU_EDITION_LABELS[v]);
  // R25（2026-11-05）：例句标签 —— 展示层对没映射的键**不印**（不拿英文键兜底），所以漏映射只能在这里逮
  need('例句标签', [...new Set(q('SELECT DISTINCT tags AS v FROM example WHERE tags IS NOT NULL')
    .flatMap((v) => v.split('|')))], (v) => !!RU_EXAMPLE_TAG_LABELS[v]);
  return gaps;
}
const MUTATE = process.argv.includes('--mutate');

function render(entry: unknown): string {
  return renderToStaticMarkup(createElement(RussianEntryView, {
    entry, speakLocale: 'ru-RU', onWord: () => {}, speak: () => {},
  } as never));
}
const vis = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'")
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');

/** 标签区（词性/标签/关系种类/词族分组/变位表头）里的文字 —— 这些地方**只许是中文**。 */
function labelSpans(html: string): string[] {
  const out: string[] = [];
  const re = /class="(pos-group-label|ru-etym-type|rel-tag|ru-rel-kind|ru-family-pos|ru-infl-tag|sense-chip[^"]*)"[^>]*>([^<]*)</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push(m[2]);
  // 变位表的表头单元格
  const th = /<th>([^<]*)<\/th>/g;
  while ((m = th.exec(html))) out.push(m[1]);
  return out;
}

type Check = { id: string; word: string; name: string; hit: (t: string, e: any, html: string) => string | null };

const CHECKS: Check[] = [
  // ① 同形异重音：за́мок（城堡）／замо́к（锁）各成一组，各带各的读音
  { id: 'C1', word: 'замок', name: '同形异重音分组：城堡跟 за́мок、锁跟 замо́к',
    hit: (t) => {
      const a = t.indexOf('за́мок /ˈzamək/'); const b = t.indexOf('замо́к /zɐˈmok/');
      if (a < 0 || b < 0) return '两个重音组的「拼写＋读音」不是各自并排出现';
      const castle = t.indexOf('城堡', a);
      return castle > a && (b < a || castle < b) ? null : '「城堡」不在 за́мок 那一组里';
    } },
  // ② 词形页：指针印出来、目标可点
  { id: 'C2', word: 'воды', name: '词形页印出「是 вода 的属格单数」且目标可点',
    hit: (t, _e, h) => (t.includes('词形') && /ru-pointer-go[^>]*>→ вода/.test(h) ? null : '没有可点的 → вода 指针') },
  // ③ 名词变格表：6×2，表头中文、格子里是带重音的形式
  { id: 'C3', word: 'вода', name: '名词变格表 6 格 × 单复数，带重音',
    // 🔴 只看**表里**：第一版查整页，`воды́` 在例句/指针里也有 ⇒ 清掉表里的重音变异照样绿（变异逮到的）
    hit: (_t, _e, h) => {
      const m = h.match(/<table class="ru-infl-table">([\s\S]*?)<\/table>/);
      if (!m) return '没有变格表';
      const tt = vis(m[1]);
      return ['主格', '属格', '与格', '宾格', '工具格', '前置格', '单数', '复数'].every((x) => tt.includes(x))
        && tt.includes('воды́') ? null : '变格表缺格名或表里没有带重音的形式';
    } },
  // ④ 体对印出来
  { id: 'C4', word: 'показать', name: '体的对应词 показывать 印出来',
    hit: (t) => (t.includes('体的对应词') && t.includes('пока́зывать') ? null : '看不到体的对应词') },
  // ⑤ 构词词族：标题＋词性分组
  { id: 'C5', word: 'полвека', name: '同根词按词性分组、带计数',
    // 🔴 只看词族的分组标题：第一版查整页的「形容词」，别处的标签也有 ⇒ 分组整个丢了照样绿（变异逮到的）
    hit: (t, _e, h) => (t.includes('同根词') && /class="ru-family-pos">形容词</.test(h) && t.includes('полувековой')
      ? null : '同根词区没按词性分组') },
  // ⑥ 2026-12-30 用户定：机翻标签统统不印（页面任何位置都不许出现「机翻」）
  { id: 'C6', word: 'вода', name: '页面不印「机翻」标签',
    hit: (t, _e, h) => ((t + h).includes('机翻') ? '页面上仍出现「机翻」标签' : null) },
  // ⑦ 藏起来的东西一个都不许印
  { id: 'C7', word: 'тараса', name: '词源占位 `От ??` 不印',
    hit: (t) => (t.includes('??') ? '页面上出现了 ??' : null) },
  { id: 'C8', word: 'на-', name: '构词示意式（藏）不当例句印',
    hit: (t) => (t.includes('на- (na-) + идти́') ? '藏起来的构词示意式印出来了' : null) },
  { id: 'C9', word: 'день', name: '指针段「See the etymology of the corresponding lemma form」不印',
    hit: (t) => (t.includes('See the etymology of the corresponding lemma form') ? '指针段印出来了' : null) },
  // ⑧ 张冠李戴的录音不播（`нога ⇐ Ru-ноги.ogg` 是 hidden）
  // 🔴 2026-11-24：播放器从原生 `<audio>` 换成胶囊按钮，URL 不再进 HTML ⇒
  //    判据改成认 `data-audio-file`。**不这么改，这条会在构造上永远绿**：
  //    「URL 不在 HTML 里」与「录音根本没渲染」长得一模一样。
  { id: 'C10', word: 'нога', name: '张冠李戴的录音不出现',
    hit: (_t, _e, h) => (h.includes('data-audio-file="Ru-ноги.ogg"') ? '录的是复数的那条录音出现在词元页上' : null) },
  // ⑧' 2026-11-24：**十门统一：真人录音不许用浏览器原生播放器。**
  //    ru/vi 是最后两门还在用 `<audio controls>` 的（其余八门早就换成胶囊按钮）。
  //    原生播放器不跟主题、与页面控件两套外观，死链还静默变哑。
  //    判据按**含义**写（页面上有没有原生 audio 元素），不按语种/类名写。
  { id: 'C29', word: 'ебать', name: '真人录音不是浏览器原生播放器',
    hit: (_t, _e, h) => (/<audio[^>]*\bcontrols\b/.test(h) ? '页面上出现了原生 <audio controls>' : null) },
  // ⑧' R23：纸质词典的 `～` 原样印，但**每一个**都要带「它代的是谁」（不展开 —— 词干断点源头没给）
  { id: 'C17', word: 'агентство', name: '`～` 每一个都带说明（代替词头 агентство）',
    hit: (_t, _e, h) => {
      const all = (h.match(/～/g) ?? []).length;
      const tipped = (h.match(/<abbr class="ru-tilde" title="～ 代替词头「агентство」[^"]*">～<\/abbr>/g) ?? []).length;
      return all === 0 ? '页面上没有 ～（样本失效）' : all - tipped * 2 === 0 ? null : `${all} 个 ～ 里 ${all - tipped * 2} 个没带说明`;
    } },
  // ⑨' R29：繁体版的源头中文印成简体（`text_pub`）；繁体原文一个字都不许出现在页面上
  { id: 'C12', word: 'товарищ', name: '繁体版释义印成简体（同學→同学）',
    hit: (t) => (t.includes('同學') ? '页面上印的是繁体原文「同學」' : t.includes('同学') ? null : '看不到「同学」') },
  { id: 'C13', word: 'книгу', name: '繁体版指针说明印成简体（賓格單數→宾格单数）',
    hit: (t) => (/賓格|單數/.test(t) ? '指针说明是繁体原文' : t.includes('宾格单数') ? null : '看不到「宾格单数」') },
  // ⑨'' R30：省写 ё 也找得到；只差 ё/е 的另一个词印出来、不合并
  // ⚠️ 样本不能用 `елка`：常用词的省写形源头多半收成了独立的异写条目（`елка`/`теплый` 都在库里），
  //    召回键只救「省写形不是任何词」的那 36,842 个 ⇒ 样本取其中一个（`чес` → `чёс`）
  { id: 'C14', word: 'чес', name: '省写 ё 找到 чёс 并说明',
    hit: (t, e) => (e.word === 'чёс' && t.includes('按 ё 的写法找到') ? null : `打开的是「${e.word}」或没有说明`) },
  { id: 'C15', word: 'все', name: '「все」页印出只差 ё 的 всё（另一个词，不合并）',
    hit: (t, e) => (e.word === 'все' && t.includes('ё/е 写法不同的词') && t.includes('всё') ? null : '看不到 всё') },
  // ⑩ R22（2026-11-02）：源头没给目标的词形页 —— 目标靠屈折层反查（`inferred_target`）。
  //    这两页在那之前**什么释义/指针都印不出来**（ru 版形动词、fr 版姓氏变格各一个样本）
  { id: 'C20', word: 'взбулгаченный', name: '形动词页印出可点的 → взбулгачить（反查目标）',
    hit: (t, _e, h) => (t.includes('词形') && /ru-pointer-go[^>]*>→ взбулгачить/.test(h) ? null : '没有可点的 → взбулгачить') },
  { id: 'C21', word: 'Янкова', name: '姓氏变格页印出可点的 → Янков（反查目标）',
    hit: (t, _e, h) => (t.includes('词形') && /ru-pointer-go[^>]*>→ Янков</.test(h) ? null : '没有可点的 → Янков') },
  // ⑪ R32：fr 版指针说明印中文（解析出的标签），法语原文不上页面
  { id: 'C22', word: 'Янкова', name: '姓氏变格页的指针说明印中文、不印法语原文',
    hit: (t) => (t.includes('宾格') && !/Accusatif|Génitif|singulier/.test(t) ? null : '指针说明不是中文（或法语原文漏出来）') },
  // ⑫ R21（2026-11-02 补闸；展示层阶段 9 已按此实现、而一直没有闸守着）：词形页上读音与带重音拼写**不许并排配对**
  //    —— `лисы` 是 ли́сы（单数属格）／лисы́（复数主格）两个义项各一种重音，读音配错对就是错的。读音单独一行。
  { id: 'C23', word: 'лисы', name: '词形页读音单独成行（胶囊）、不与带重音拼写配对（R21）',
    hit: (_t, _e, h) => (!h.includes('ru-prons-form')
      && /class="ru-prons">[\s\S]*?class="phonetic-row"[\s\S]*?class="phonetic-btn/.test(h)
      ? null : '词形页读音没有用独立一行胶囊') },
  // ⑬ R31（2026-11-03）：同组里中文一字不差的义项只印一行（`ель` 的「云杉」中文版一遍、英文版机翻又一遍）。
  //    两个方向：云杉、冷杉**各**只印一次（并了）且**都还在**（没把不同的中文并成一条）；并起来那行带着英文版的 spruce、
  //    不再标「机翻」（中文版是源头给的）、标出两个来源。
  { id: 'C24', word: 'ель', name: '中文相同的义项只印一行、不同的不并（R31）',
    hit: (_t, _e, h) => {
      // 2026-12-31：标签转 sense_tag 后 `〈转〉云杉木材` 剥成 `云杉木材`；按**整条中文**
      // 精确匹配（不是前缀匹配），否则 `云杉木材` 会被算成「云杉」印多次。
      const rx = (z: string) => new RegExp(`class="sense-zh">${z}(?=<|$)`, 'g');
      const n = (z: string) => (h.match(rx(z)) ?? []).length;
      if (n('云杉') !== 1 || n('冷杉') !== 1) return `云杉 印了 ${n('云杉')} 次、冷杉 ${n('冷杉')} 次（应各 1 次）`;
      const li = h.split('<li').find((x) => rx('云杉').test(x)) ?? '';
      if (!li.includes('spruce')) return '并起来那行丢了英文版的 spruce';
      if (li.includes('机翻')) return '中文版给过同一句中文，仍标了「机翻」';
      if (!/ru-sense-srcs/.test(li)) return '并起来那行没标来源';
      // 来源说得出是哪个网站（2026-11-03：原来只写「英文维基」，读者读成维基百科）
      if (!li.includes('中文维基词典') || !li.includes('英文维基词典')) return '来源标签没写全「维基词典」';
      return null;
    } },
  // ⑭ R14（2026-11-03 结清）：一个 entry 有几个**重音位置不同**的候选时，页面**并列都印**，不只印 is_primary 那一个
  //    （挑主行的信号弱：源头行序不是规范性判断）。阶段 9 已这样实现，而一直没有闸守着。
  { id: 'C25', word: 'алфавит', name: '重音位置不同的候选并列都印（R14）',
    //    🔴 第一版查整页文本 ⇒ 变异（候选收成一个）**没逮到**：变格表／读音区本来就印着两种重音写法。只读词头的 `ru-stressed` 那一格
    hit: (_t: string, _e: any, h: string) => {
      const s = [...h.matchAll(/class="ru-stressed"[^>]*>([^<]*)</g)].map((m) => m[1]).join(' ');
      return s.includes('алфави́т') && s.includes('алфа́вит') ? null : `词头重音只印了「${s}」（另一个候选被挑掉了）`;
    } },
  // ⑮ R32 收尾（2026-11-03）：解析不成标签的 vi/pl/fr 指针说明印**过了术语核对的机翻中文**、标「机翻」，越南语原文不上页面
  { id: 'C26', word: 'фоторепотёре', name: '越南文指针说明印中文（不标机翻）、不印越南语原文（R32）',
    hit: (t) => (t.includes('前置格单数') && !t.includes('机翻') && !/Dạng|cách|số ít/.test(t) ? null : '越南语原文漏到页面上（或仍标了机翻）') },
  // ⑯ R32 结清（2026-11-05）：人工裁决不印的指针 —— `они` 页上不许出现源头指向法语词 `elles` 的那条
  { id: 'C27', word: 'они', name: '不印的指针没漏出来（R32：目标是法语词 elles）',
    hit: (t) => (!/\belles\b/.test(t) ? null : '页面上出现了指向法语词 elles 的指针') },
  // ⑰ R25（2026-11-05）：源头标成搭配的例句，**那一条例句自己**前面印「搭配」（只读那一个例句块，不读整页 —— C25 的教训）
  { id: 'C28', word: 'обиняк', name: '源头标的搭配进入「短语与习语」区（不再留在例句）',
    hit: (_t: string, _e: any, h: string) => {
      // 2026-12-30 美化：collocation 例句已入 phrase 表并移出普通例句区
      const sec = (h.match(/<section class="entry-section phrase-groups[\s\S]*?<\/section>/) ?? [''])[0];
      const txt = sec.replace(/<[^>]*>/g, ' ').replace(/\u0301/g, '');
      if (!txt.includes('без обиняков')) return '短语区找不到「без обиняков」';
      if (!txt.includes('直截了当地')) return '短语区缺中文「直截了当地」';
      if (!txt.includes('搭配')) return '短语区缺「搭配」分组';
      const plain = (b: string) => b.replace(/<[^>]*>/g, '').replace(/\u0301/g, '').trim();
      const ex = (h.match(/<li class="example-item"[^>]*>[\s\S]*?<\/li>/g) ?? [])
        .filter((b) => plain(b).startsWith('без обиняков'));
      return ex.length === 0 ? null : 'collocation 例句仍留在普通例句区';
    } },
  // ⑲' 2026-12-30 美化：proverb 关系拆到「短语与习语」—「谚语」组
  { id: 'C32', word: 'вес', name: '谚语关系拆到「短语与习语」—「谚语」组',
    hit: (_t: string, _e: any, h: string) => {
      const sec = (h.match(/<section class="entry-section phrase-groups[\s\S]*?<\/section>/) ?? [''])[0];
      const txt = sec.replace(/<[^>]*>/g, ' ');
      if (!txt.includes('на вес золота')) return '短语区找不到「на вес золота」';
      if (!txt.includes('昂贵，无价')) return '谚语缺中文「昂贵，无价」';
      if (!txt.includes('谚语')) return '短语区缺「谚语」分组';
      const inPhrase = (txt.match(/на вес золота/g) ?? []).length;
      return inPhrase === 1 ? null : `短语区内「на вес золота」出现 ${inPhrase} 次（应为 1）`;
    } },
  // ⑱ 2026-12-30 ru 美化：例句 ≥3 条时组件曾只印前 2 条、把第 3 条丢了（slice(0,2) + slice(3)）
  { id: 'C30', word: 'Абаев', name: '3 条例句全印（修复前丢第 3 条）',
    hit: (t) => (['Василий Иванович Абаев.', 'Ахсарбек Магометович Абаев.', 'Генрих Николаевич Абаев.']
      .every((x) => t.includes(x)) ? null : '3 条例句没有全部印出来（丢第 3 条）') },
  // ㉔ 2026-12-30 美化（第二批）：例句换共用 CollapsibleExamples / 出处 `——`
  { id: 'C37', word: 'вода', name: '例句用共用 example-item/example-list、出处 `——`',
    hit: (_t, _e, h) => (h.includes('class="example-list"') && h.includes('class="example-item"')
      && /class="ex-ref"><span class="ex-ref-from">——<\/span>/.test(h) ? null : '例句结构/出处格式没换成标准') },
  // ㉕ 2026-12-30 美化（第二批）：词汇关系标题/两列 grid/带「词」标签
  { id: 'C38', word: 'вода', name: '词汇关系：标题 + 两列 grid + 「近义词」等带词标签',
    hit: (_t, _e, h) => (h.includes('词汇关系') && h.includes('class="rel-row ru-rel-row"')
      && /class="rel-kind ru-rel-kind">近义词</.test(h) ? null : '词汇关系标题/grid/标签未对齐') },
  // ㉙ 2026-12-30 跨版词源归并：en etym_no 骨架把 ru/zh 义项按同源词形挂到同一支
  { id: 'C42', word: 'лук', name: '跨版词源归并：洋葱/弓/外貌三支各自聚拢（en+ru+zh）',
    hit: (_t, _e, h) => {
      const parts = h.split('class="etym-label">').slice(1).map((x) => x.replace(/<[^>]*>/g, ' '));
      if (parts.length !== 3) return `词源支数应为 3（实际 ${parts.length}）`;
      if (!/词源 ①/.test(parts[0]) || !/洋葱/.test(parts[0])) return '词源 ① 不是洋葱支';
      if (!/词源 ②/.test(parts[1]) || !/弓/.test(parts[1])) return '词源 ② 不是弓支';
      if (!/词源 ③/.test(parts[2]) || !/外貌/.test(parts[2])) return '词源 ③ 不是外貌支';
      if (/0 条/.test(h) || /etym-text-none/.test(h)) return '出现空词源支（0 条／暂无该支词源说明）';
      if (!h.includes('etym-unlabeled') || !h.includes('etym-hash')) return '未映射的兜底支没有「词源 ？」';
      if (!h.includes('etym-group-end')) return '词源分支最后没有用 └ 收口';
      return null;
    } },
  // ㉚ 2026-12-30：同一支词源跨多个词性组只印一次标题/正文，最后一个分支必须 └（весь 7 组同属词源 ①）
  { id: 'C44', word: 'весь', name: '词源支跨词性组合并：词源 ① 只印一次、末支 └ 收口',
    hit: (_t, _e, h) => {
      const ones = (h.match(/class="etym-label">词源 ①/g) ?? []).length;
      if (ones !== 1) return `词源 ① 印了 ${ones} 次（同一支跨多个词性组应只印一次）`;
      if (!h.includes('etym-group-end')) return '最后一个词源支没有 └ 收口';
      if (/etym-group-mid[^"]*"[^>]*>(?:(?!etym-group-end)[\s\S])*<\/div><\/section>\s*$/.test(h)) return '';
      return null;
    } },
  // ㉖ 2026-12-30 美化（第 6 项）：指针区移到释义之后 + 紧凑行内样式
  { id: 'C39', word: 'воды', name: '指针进 WordFormsSection 的逆向槽、在释义之后',
    hit: (_t, _e, h) => {
      if (!h.includes('class="ru-pointers"') || !/class="form-row-label">(所属词条|参见)</.test(h)) return '指针区没有放进词形区的逆向槽';
      const pi = h.indexOf('class="ru-pointers"');
      const si = h.indexOf('class="sense-item"');
      return si >= 0 && pi < si ? '指针区仍在义项之前' : null;
    } },
  // ㉗ 2026-12-30 美化（第 7 项）：读音改共用 .phonetic-btn 胶囊（主音可播、其余静态、>3 更多）
  { id: 'C40', word: 'монсеньор', name: '读音胶囊：主音按钮 + 静态胶囊（共用 .phonetic-btn）',
    hit: (_t, _e, h) => (h.includes('class="phonetic-row"')
      && /class="phonetic-btn"[^>]*title="(播放语音|暂无音源)"/.test(h)
      && h.includes('class="phonetic-btn is-static"') ? null : '读音胶囊没接上共用 .phonetic-btn') },
  // ㉘ 2026-12-30 美化（第 5 项）：词形区接共用 WordFormsSection
  { id: 'C41', word: 'вода', name: '词形区用共用 WordFormsSection（全页一个、顶级板块）',
    hit: (_t, _e, h) => {
      const n = (h.match(/class="entry-section entry-forms"/g) ?? []).length;
      if (n !== 1 || !h.includes('>词形</h3>')) return `entry-forms 应为 1 个（实际 ${n}）`;
      // 必须出现在释义 section 之后，而不是嵌在 ru group 里
      const si = h.indexOf('class="entry-section entry-senses');
      const fi = h.indexOf('class="entry-section entry-forms"');
      return si >= 0 && fi > si ? null : '词形区不在释义之后';
    } },
  // ⑳ 2026-12-30 美化（第一批）：释义标题统计 + 仅显示释义/隐藏例句开关
  { id: 'C33', word: 'вода', name: '释义标题统计（含词源分支配额）+ 仅显示释义/隐藏例句按钮',
    hit: (_t, _e, h) => (/class="section-count">（共 \d+ 条 · 词源 ① \d+ · 词源 ② \d+）</.test(h)
      && h.includes('仅显示释义') && h.includes('隐藏例句') ? null : '缺释义标题统计（含分支）或模式开关') },
  // ㉑ 2026-12-30 美化：义项折叠（首屏 6 条）
  { id: 'C34', word: 'СК', name: '义项折叠：超过 6 条给「…展开剩余 N 条义项」',
    hit: (t) => (/…展开剩余 \d+ 条义项/.test(t) ? null : 'СК（104 条义项）没有折叠入口') },
  // ㉒ 2026-12-30 美化：原文释义 ClampText + 语言徽标
  { id: 'C35', word: 'вода', name: '原文释义带 RU/EN 语种徽标（ClampText）',
    hit: (_t, _e, h) => (/class="sense-src-lang">RU</.test(h) && /class="sense-src-lang">EN</.test(h)
      ? null : '原文释义缺 RU/EN 语言徽标') },
  // ㉓ 2026-12-30 美化：词源前移到义项之前 + 多支分支符 + 摘要全文入口
  { id: 'C36', word: 'вода', name: '词源在义项之前、多支画分支符、摘要+全文',
    hit: (_t, _e, h) => {
      const ei = h.indexOf('class="etym-text');
      const si = h.indexOf('class="sense-item"');
      if (ei < 0 || si < 0 || ei > si) return '词源不在义项之前';
      if (!/class="etym-label">词源 ①/.test(h)) return '多支词源没有编号';
      if (!h.includes('etym-group-mid') || !h.includes('etym-group-end')) return '多支词源没有 ├/└ 分支符';
      return null;
    } },
  // ⑲ 2026-12-30 美化：topic 桶补中文映射后用标准 .sense-chip 显示
  { id: 'C31', word: 'ксилофон', name: '领域标签照标准 .sense-chip 显示（topic 桶）',
    hit: (_t, _e, h) => (/class="sense-chip top">音乐</.test(h) ? null : '看不到领域标签「音乐」') },
  // ⑨ 读者口径的标签覆盖：标签区一个英文键都不许漏出来（ko：映射表与展示层读不同列 ⇒ 徽标全空/漏键）
  ...['вода', 'замок', 'показать', 'полвека', 'все', 'Москва', 'идти', 'красный', 'быть', 'дом'].map((w, i) => ({
    id: `L${i + 1}`, word: w, name: `「${w}」标签区没有漏出英文键`,
    hit: (_t: string, _e: any, h: string) => {
      const bad = labelSpans(h).filter((x) => /[A-Za-z]{3,}/.test(x));
      return bad.length ? `漏键：${[...new Set(bad)].slice(0, 6).join('、')}` : null;
    },
  })),
];

// 🔴 编号必须唯一（2026-11-02）：R22 新加两条时我用了 C18/C19，而 C18 已被下面那条「欢迎页推荐词」占用 ——
//    变异判「逮没逮到」按编号找，撞号时另一条的红会被算成这一条的（假通过）。没有任何东西报出来，是读输出时碰巧看见的
//    ⇒ 做成启动即判：列表里的编号 ∪ 列表外单独跑的那几条（C16 搜索／C18 欢迎页）不许重复。
const OUTSIDE_IDS = ['C16', 'C18'];
{
  const ids = [...CHECKS.map((c) => c.id), ...OUTSIDE_IDS];
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) { console.log(`🔴🔴 契约闸检查编号重复：${[...new Set(dup)].join('、')}`); process.exit(1); }
}

/** C16（R30）：搜索下拉 —— 省写 ё 的前缀也要找得到带 ё 的词，逐字对上的排第一。 */
type SearchFn = (p: string, l: number) => Array<{ word: string }>;
function searchGaps(search: SearchFn): string[] {
  const out: string[] = [];
  if (!search('елк', 30).some((r) => r.word === 'ёлка')) out.push('搜「елк」没有 ёлка');
  if (search('всё', 5)[0]?.word !== 'всё') out.push(`搜「всё」第一条是 ${search('всё', 5)[0]?.word}`);
  if (search('все', 5)[0]?.word !== 'все') out.push(`搜「все」第一条是 ${search('все', 5)[0]?.word}`);
  return out;
}

/** C18：欢迎页「试试这些词」—— ru 有自己的一行，且每个词**点进去有义项**（不是「字符串非空」）。
 *  🔴 2026-10-27 用户看见欢迎页空着：通用闸 `contract-check.tsx` 的 `examplesGuard()` 早会红，
 *  而 ru 的闸单只跑这个文件 ⇒ 它从没被跑过。在这里补一条，跟着 ru 的闸一起跑。 */
function examplesGaps(words: string[] | undefined): string[] {
  if (!words || words.length === 0) return ['ru 没有推荐词 —— 欢迎页空着'];
  return words.filter((w) => !(svc.getEntry(w)?.senses?.length)).map((w) => `推荐词「${w}」点进去没有义项`);
}

function run(mutateEntry?: (w: string, e: any) => any): string[] {
  const red: string[] = [];
  const cache = new Map<string, any>();
  for (const c of CHECKS) {
    let e = cache.get(c.word);
    if (e === undefined) { e = svc.getEntry(c.word); cache.set(c.word, e); }
    if (!e) { red.push(`${c.id} 找不到词「${c.word}」`); continue; }
    const ee = mutateEntry ? mutateEntry(c.word, structuredClone(e)) : e;
    const html = render(ee);
    const why = c.hit(vis(html), ee, html);
    if (why) red.push(`${c.id} ${c.name}：${why}`);
  }
  return red;
}

if (!MUTATE) {
  const red = run();
  const gaps = domainGaps();
  console.log(`   ${gaps.length ? '🔴' : '✅'} C11  全值域标签覆盖（词性／关系／词族分组／变位表／语法／语体／词源类型／版名）`);
  for (const g of gaps) console.log(`      C11 ${g}`);
  if (gaps.length) red.push('C11');
  const sg = searchGaps((p, l) => svc.search(p, l));
  console.log(`   ${sg.length ? '🔴' : '✅'} C16  搜索：省写 ё 也找得到、逐字对上的排第一`);
  for (const g of sg) console.log(`      C16 ${g}`);
  if (sg.length) red.push('C16');
  const eg = examplesGaps(EXAMPLES.ru);
  console.log(`   ${eg.length ? '🔴' : '✅'} C18  欢迎页推荐词：有自己的一行、每个都点得进去`);
  for (const g of eg) console.log(`      C18 ${g}`);
  if (eg.length) red.push('C18');
  console.log(`■ ru 展示层契约闸 —— ${CHECKS.length} 条`);
  for (const c of CHECKS) console.log(`   ${red.some((r) => r.startsWith(`${c.id} `)) ? '🔴' : '✅'} ${c.id.padEnd(4)} ${c.name}`);
  for (const r of red) console.log(`      ${r}`);
  console.log(red.length ? `■ ${red.length} 条红` : '■ 全绿 ✓');
  process.exit(red.length ? 1 : 0);
} else {
  // 变异：在**服务返回的对象**上注入缺陷（数据层的变异各层闸自己有），看对应那条红
  const MUTS: Array<[string, string, (w: string, e: any) => any]> = [
    ['C1', '并组回归：所有 entry 的重音清空', (_w, e) => { e.entries.forEach((x: any) => { x.stressed = null; x.stressVariants = []; }); return e; }],
    ['C2', '指针目标解析不到', (_w, e) => { e.pointers.forEach((p: any) => { p.targetId = null; }); return e; }],
    ['C3', '变格表丢了带重音的形式', (_w, e) => { e.inflections.forEach((r: any) => { r.stressed = null; }); return e; }],
    ['C4', '体对丢了', (_w, e) => { e.relations = e.relations.filter((r: any) => r.kind !== 'aspect_pair'); return e; }],
    ['C5', '词族分组丢了', (_w, e) => { e.relations.forEach((r: any) => { r.relGroup = null; }); return e; }],
    ['C7', '占位回到词源', (w, e) => { if (w === 'тараса') e.etymologies.push({ entryId: e.entries[0].id, etymNo: 0, text: 'От ??', etymType: null, src: 'ru-edition' }); return e; }],
    ['C8', '构词示意式被放出来', (w, e) => { if (w === 'на-') e.examples.push({ senseId: null, entryId: e.entries[0].id, text: 'на- (na-) + идти́ (idtí, “to go”) → найти́', ref: null, zh: null, zhSrc: null, en: null, src: 'en-edition' }); return e; }],
    ['C9', '指针词源被放出来', (w, e) => { if (w === 'день') e.etymologies.push({ entryId: e.entries[0].id, etymNo: 0, text: 'See the etymology of the corresponding lemma form.', etymType: null, src: 'en-edition' }); return e; }],
    // ⚠️ 2026-11-26：C10 的变异**从数据侧搬到 HTML 侧**（见下面 C10/C29 那段）。
    //    真人录音总开关关着时页面本来就不渲染胶囊按钮，往数据里塞一条录音是空操作
    //    ⇒ 这条变异会在构造上恒绿（`[[it-display-layer-stage8]]`）。
    // 注入一处**不经 RuTilde 渲染**的 ～（出处位）⇒ 页面上出现一个光秃秃的 ～
    ['C17', '一个 ～ 没带说明', (w, e) => { if (w === 'агентство' && e.examples[0]) e.examples[0].ref = 'торго́вое ～'; return e; }],
    ['C12', '释义回到繁体原文', (w, e) => { if (w === 'товарищ') e.senses.forEach((s: any) => s.glosses.forEach((g: any) => { g.text = g.text.replace('同学', '同學'); })); return e; }],
    ['C13', '指针说明回到繁体原文', (w, e) => { if (w === 'книгу') e.pointers.forEach((p: any) => { p.text = p.text.replace('宾格单数', '賓格單數'); }); return e; }],
    ['C14', 'ё 兜底丢了（说明不印）', (w, e) => { if (w === 'чес') e.foldedFrom = null; return e; }],
    ['C15', 'ё/е 异写丢了', (w, e) => { if (w === 'все') e.yoVariants = []; return e; }],
    ['C20', '反查目标没取到（展示层只读 pointer_target）', (w, e) => { if (w === 'взбулгаченный') e.pointers = []; return e; }],
    ['C21', '姓氏变格页的指针丢了', (w, e) => { if (w === 'Янкова') e.pointers.forEach((p: any) => { p.targetId = null; }); return e; }],
    ['C23', '词形页被当成词元页排（读音与重音配对）', (w, e) => { if (w === 'лисы') e.isLemma = true; return e; }],
    ['C24', '英文版那条「云杉」多了个句号（并不起来 ⇒ 印两次）', (w, e) => { if (w === 'ель') e.senses.forEach((s: any) => s.glosses.forEach((g: any) => { if (g.model && g.text === '云杉') g.text = '云杉。'; })); return e; }],
    ['C28', '例句标签丢了（搭配又与整句例句混着印）', (w, e) => { if (w === 'обиняк') e.examples.forEach((x: any) => { x.tags = null; }); return e; }],
    ['C27', '不印的指针又被印出来（查询漏了 ptr_hidden_why）', (w, e) => { if (w === 'они') e.pointers.push({ entryId: null, lang: 'fr', text: 'Ils, elles, pronom personne sujet de la troisième personne du pluriel.', src: 'fr-edition', target: 'elles', targetId: null, ptrTags: [], ptrZh: null }); return e; }],
    ['C26', '机翻中文丢了（回到印越南语原文）', (w, e) => { if (w === 'фоторепотёре') e.pointers.forEach((p: any) => { p.ptrZh = null; }); return e; }],
    ['C25', '只印主行（重音候选被收成一个）', (w, e) => { if (w === 'алфавит') e.entries.forEach((x: any) => { x.stressVariants = x.stressed ? [x.stressed] : []; }); return e; }],
    ['C22', '指针标签丢了（回到印法语原文）', (w, e) => { if (w === 'Янкова') e.pointers.forEach((p: any) => { p.ptrTags = []; }); return e; }],
    ['L1', '一个词性键没有映射（漏到徽标上）', (w, e) => { if (w === 'вода') e.entries[0].pos = 'nonexistent_pos'; return e; }],
  ];
  let fails = 0;
  console.log(`■ ru 展示层契约闸 —— 变异 ${MUTS.length} 条（在服务返回的对象上注入）`);
  for (const [id, why, f] of MUTS) {
    const red = run(f).map((r) => r.split(' ')[0]);
    const ok = red.includes(id);
    if (!ok) fails += 1;
    console.log(`   ${ok ? '✅' : '🔴🔴 没逮到'} ${id.padEnd(4)} ${why}${ok && red.length > 1 ? `（连带 ${red.filter((x) => x !== id).join(',')}）` : ''}`);
  }
  // C10 / C29 的变异：**先正常渲染，再往渲染结果里注入那个元件**。
  //    C29 问的是「组件渲染出了什么元素」，改数据碰不到它 —— 与 ko 那批
  //    「改数据、组件照样忠实渲染」的假变异是同一个构造问题
  //    （`[[it-display-layer-stage8]]`）。
  //    🔴 2026-11-26：C10 也搬到这里。真人录音总开关关着时正常页面**本来就没有**
  //    胶囊按钮，「把按钮换成 `<audio>`」与「往数据里塞一条录音」都成了空操作 ⇒
  //    变异恒绿。改成无条件**注入**，两种开关状态下都成立。
  //    ⚠️ 原来数据变异用 `unshift` 的坑（`capAudios` 每地区只留 2 条，push 到最后的
  //    那条根本不会被渲染）随之一并消失。
  const htmlMuts: Array<[string, string, string, (h: string) => string]> = [
    ['C10', 'нога', '张冠李戴录音被放出来',
      (h) => h + '<button data-audio-file="Ru-ноги.ogg"></button>'],
    ['C29', 'ебать', '真人录音换成浏览器原生播放器',
      (h) => h + '<audio controls src="x"></audio>'],
    ['C6', 'вода', '「机翻」标签被重新印出来',
      (h) => h + '<span class="ru-mt">机翻</span>'],
  ];
  for (const [id, word, why, inject] of htmlMuts) {
    const e = svc.getEntry(word);
    const html = e ? render(e) : '';
    const c = CHECKS.find((x) => x.id === id);
    const ok = !!c && c.hit('', e, inject(html)) !== null;
    if (!ok) fails += 1;
    console.log(`   ${ok ? '✅' : '🔴🔴 没逮到'} ${id.padEnd(4)} ${why}`);
  }
  // C16 的变异：搜索退回「只按 word_norm 前缀」（R30 之前的样子）—— 省写 ё 的那条必须红
  {
    const old: SearchFn = (p, l) => svc.search(p, 100).filter((r: any) => r.word.toLowerCase().replace(/[́̀]/g, '').startsWith(p)).slice(0, l);
    const ok = searchGaps(old).length > 0;
    if (!ok) fails += 1;
    console.log(`   ${ok ? '✅' : '🔴🔴 没逮到'} C16  搜索退回只按 word_norm 前缀`);
  }
  // C18 的变异：整行漏填（上线时的原样）／一个词库里查不到
  for (const [why, ws] of [['整行漏填', undefined], ['库里查不到', ['привет', 'нетакогослова']]] as const) {
    const ok = examplesGaps(ws as string[] | undefined).length > 0;
    if (!ok) fails += 1;
    console.log(`   ${ok ? '✅' : '🔴🔴 没逮到'} C18  推荐词${why}`);
  }
  if (examplesGaps(EXAMPLES.ru).length) { console.log('🔴🔴 反控制失败：C18 基线不绿'); process.exit(1); }
  if (searchGaps((p, l) => svc.search(p, l)).length) { console.log('🔴🔴 反控制失败：C16 基线不绿'); process.exit(1); }
  const base = run();
  if (base.length) { console.log('🔴🔴 反控制失败：基线不绿'); process.exit(1); }
  console.log(fails ? `🔴 ${fails} 条没逮到` : '■ 变异全过 ✓，反控制：基线仍全绿');
  process.exit(fails ? 1 : 0);
}
