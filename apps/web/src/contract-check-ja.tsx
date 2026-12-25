/** 展示层契约闸（ja）。2026-09-16（阶段 8）。
 *
 * ═══ 为什么数据层全绿之后还要这一道 ═══
 * `[[it-display-layer-stage8]]`：**接上展示层是独立一道闸。**
 * it 那轮三层数据全绿，真渲染出来立刻看见三个缺陷。
 * fr 那轮库里躺着 39 万条录音，而 `french.ts` 里 `FROM audio` 出现 0 次 ——
 * **"落库成功"证明不了"到达用户"**。
 *
 * ⇒ 本闸把 `JapaneseEntryView` 用 `react-dom/server` 渲染成静态 HTML，
 *   断言全部盯**去标签之后的可见文字**，不盯 DOM 结构。
 *
 * 🔴 **兜底越体面，缺陷越难发现。** 所以断言里有好几条是「这个词必须看得到 X」，
 *    而不是「渲染没报错」。
 *
 * 跑：npx tsx --tsconfig apps/web/tsconfig.json apps/web/src/contract-check-ja.tsx
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
(globalThis as { __EXPAND_ALL__?: boolean }).__EXPAND_ALL__ = true;   // 折叠默认展开：闸验证完整内容（见 App.tsx expandAll）
import { getService } from '@synapse-dict/dict-core';
import { JapaneseEntryView, jaRefText } from './App';
import { JA_RELATION_LABELS, JA_POS_LABELS, POS_LABELS, relTagLabel, REGISTER_LABELS,
         JA_REGISTER_LABELS, JA_REGION_LABELS, JA_GRAMMAR_LABELS, JA_USAGE_LABELS,
         JA_KANJI_READING_KIND, JA_KANJI_READING_SUBKIND,
         JA_KANJI_READING_ORDER, JA_EXAMPLE_TAG_LABELS,
         JA_INFL_GROUP_ORDER, jaInflGroup, jaInflLabelDisplay } from '@synapse-dict/dict-labels';

const svc = getService('ja') as unknown as {
  getEntry(w: string): any;
  db: { prepare(s: string): { all(...a: unknown[]): unknown[] } };
};
const db = svc.db;

function render(entry: unknown): string {
  return renderToStaticMarkup(createElement(JapaneseEntryView, {
    entry, speakLocale: 'ja-JP', onWord: () => {}, speak: () => {},
    onPhrase: () => {}, onJumpSense: () => {},
  } as never));
}

function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

function pitchBlock(html: string): string | null {
  const i = html.indexOf('<span class="ja-pitch');
  if (i < 0) return null;
  const j = html.indexOf('</span>', i);
  return j < 0 ? null : html.slice(i, j + 7);
}

type Check = { word: string; name: string; hit: (t: string, e: any, html: string) => string | null };

// 比对两边必须同样归一（pt 那轮踩过：HTML 实体/空白会让 includes 报假红）。
const norm = (x: string) => x
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();

/** B31：找正文（去振假名）恰好等于 `sentence` 的 `ex-ja` 块 → 它的胶囊（`|` 连接）；找不到 → null。 */
function exChips(html: string, sentence: string): string | null {
  for (const m of html.matchAll(/<div class="ex-ja[^"]*"[^>]*>([\s\S]*?)<\/div>/g)) {
    const chips = [...m[1].matchAll(/<span class="ex-chip">([^<]*)<\/span>/g)].map((c) => c[1]);
    const body = m[1].replace(/<span class="ex-chip">[^<]*<\/span>/g, '')
      .replace(/<rt>[\s\S]*?<\/rt>|<rp>[\s\S]*?<\/rp>/g, '').replace(/<[^>]*>/g, '').trim();
    if (body === sentence) return chips.join('|');
  }
  return null;
}

const CHECKS: Check[] = [
  // ── 日语特有字段，必须真的印出来 ──
  // B31（2026-11-07）：源头例句标签。读者口径 —— 已知搭配那一句前面印「搭配」、已知谚语那一句前面印「谚语」
  //    （数据侧：回归闸 E4／E5 只证明「库里有」）。
  // 🔴 判据按**块**找：在 `example-text` 块里找正文（去掉振假名 <rt>/<rp>）恰好等于这一句的那块，
  //    再看块里的胶囊 —— 整页找字会被别的例句的胶囊顶替（ru C28 第一版就这么配错了块）。
  {
    word: '生活',
    name: '🔴 A 信号搭配已入表：在「短语与习语」区渲染且不再重复进例句区',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section phrase-groups"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec) return '生活 页没有「短语与习语」区';
      if (!sec.includes('生活を送る') || !sec.includes('过日子')) return '短语区里看不到 生活を送る / 过日子';
      if (exChips(html, '生活を送る') !== null) return '已入表的搭配仍在例句区重复渲染';
      return /class="phrase-sense-jump"/.test(sec) ? null : '带 senseId 的搭配没有「↑」义项入口';
    },
  },
  { word: '馬子', name: '🔴 B31：已知谚语那一句前面印着「谚语」',
    hit: (_t, _e, html) => exChips(html, '馬子にも衣装') === '谚语' ? null
      : `「馬子にも衣装」那块的胶囊是 [${exChips(html, '馬子にも衣装') ?? '找不到这一句'}]，应为 [谚语]` },
  { word: '痛い', name: '假名读音印出来了', hit: (t) => (t.includes('いたい') ? null : '看不到假名') },
  {
    word: 'か゚',
    name: '假名字符条目的音节说明有中文（不再只显示英文）',
    hit: (t) => (t.includes('平假名音节 か゚（nga）') ? null : 'か゚ 的中文音节说明没渲染出来'),
  },
  { word: '痛い', name: '罗马字印出来了', hit: (t) => (t.includes('itai') ? null : '看不到罗马字') },
  {
    word: '痛い',
    name: '罗马音只印转写，不带「罗马音」文字标签',
    hit: (_t, _e, html) => (html.includes('ja-romaji-tag') ? '仍印着「罗马音」文字标签' : null),
  },
  { word: '痛い', name: '声调标记印出来了', hit: (t) => (/[ꜜ]/.test(t) ? null : '看不到声调标记') },
  {
    word: '痛い',
    name: '🔴 词条读音四部分都有即时悬浮提示（data-tip）',
    hit: (_t, _e, html) => {
      const tips = [...html.matchAll(/data-tip="([^"]+)"/g)].map((m) => m[1]);
      const need = ['假名读音', '罗马音', '重音核位置', '国际音标'];
      const miss = need.filter((x) => !tips.some((t) => t.includes(x)));
      return miss.length ? `缺提示：${miss.join('、')}` : null;
    },
  },
  {
    word: '痛い',
    name: '声调型（平板/头高/中高/尾高）印出来了',
    hit: (t) => (/(平板型|头高型|中高型|尾高型)/.test(t) ? null : '看不到声调型'),
  },
  {
    word: '痛い',
    name: '声调编号（0/1/2…）印出来了',
    hit: (_t, _e, html) => {
      const m = pitchBlock(html);
      if (!m) return '没有声调块';
      const txt = visibleText(m);
      return /中高型\s*2/.test(txt) ? null : `声调块里没有编号：${txt}`;
    },
  },
  {
    word: '桜',
    name: '平板型的声调编号 0 印出来了',
    hit: (_t, _e, html) => {
      const m = pitchBlock(html);
      return m && /平板型\s*0/.test(visibleText(m)) ? null : '看不到 平板型 0';
    },
  },
  {
    word: '猫',
    name: '头高型的声调编号 1 印出来了',
    hit: (_t, _e, html) => {
      const m = pitchBlock(html);
      return m && /头高型\s*1/.test(visibleText(m)) ? null : '看不到 头高型 1';
    },
  },
  { word: '痛い', name: '例句带振假名（<ruby>）', hit: (_t, _e, html) => (html.includes('<ruby>') ? null : '例句没有振假名') },
  { word: '痛い', name: '例句译文印出来了', hit: (t) => (t.includes('头痛') ? null : '看不到例句中文') },
  { word: '痛い', name: '活用形印出来了', hit: (_t, _e, html) => (/class="ja-infl-table"/.test(html) ? null : '看不到活用') },
  {
    word: '厚賞',
    name: '🔴 词形变化按日语六类分组（未完成体不误归时/体）',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section entry-forms"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      const groups = [...sec.matchAll(/<th[^>]*class="ja-infl-cat"[^>]*>([^<]+)<\/th>/g)]
        .map((m) => ({ name: m[1], idx: m.index ?? 0 }));
      const labels = groups.map((g) => g.name);
      const want = ['基本活用形', '否定', '敬体 / 语体', '时 / 体', '语态 / 敬语', '体言化'];
      if (!sec.includes('<table class="ja-infl-table">')) return '不是表格';
      if (!sec.includes('<th scope="col">类别</th>') || !sec.includes('<th scope="col">活用形</th>') || !sec.includes('<th scope="col">词形</th>')) {
        return '表头缺列';
      }
      if (labels.join('→') !== want.join('→')) return `分组顺序不对：${labels.join('→')}`;
      const groupText = (name: string) => {
        const i = groups.findIndex((g) => g.name === name);
        if (i < 0) return '';
        const from = groups[i].idx;
        const to = i + 1 < groups.length ? groups[i + 1].idx : sec.length;
        return sec.slice(from, to);
      };
      if (!/未完成体/.test(groupText('基本活用形'))) return '未完成体没在基本活用形组';
      if (/未完成体/.test(groupText('时 / 体'))) return '未完成体被误归到时 / 体组';
      if (!/完了过去连用形/.test(groupText('时 / 体'))) return '完了过去连用形没在时 / 体组';
      if (!/可作被动未完成体尊敬语/.test(groupText('语态 / 敬语'))) return '被动尊敬语没在语态 / 敬语组';
      if (!/连体形体言化/.test(groupText('体言化'))) return '连体形体言化没在体言化组';
      return null;
    },
  },

  // 2026-12-25（用户定，照 ko）：日语活用表也用 <details> 折叠。
  { word: '厚賞', name: '🔴 活用表（≤24 形式）默认展开 + 摘要「活用 共 N 个形式」',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section entry-forms"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('class="ja-inflections"')) return '缺 ja-inflections 容器';
      const det = (sec.match(/<details[^>]*>/) || [''])[0];
      if (!det) return '缺 details 折叠';
      if (!/\bopen\b/.test(det)) return '≤24 形形式应默认展开';
      if (!/<span class="ja-infl-title">活用<\/span>/.test(sec)) return '摘要缺「活用」';
      if (!/共 \d+ 个形式/.test(sec)) return '摘要缺「共 N 个形式」';
      return null;
    } },
  { word: '被る', name: '🔴 活用表（>24 形式）默认折叠',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section entry-forms"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('class="ja-inflections"')) return '缺 ja-inflections 容器';
      const det = [...sec.matchAll(/<details[^>]*>/g)].map((m) => m[0]);
      if (det.length === 0) return '缺 details 折叠';
      if (det.some((d) => /\bopen\b/.test(d))) return '>24 形式不应默认展开';
      if (!sec.includes('<table class="ja-infl-table">')) return '活用表不在 details 内';
      return null;
    } },
  // ── 🔴 2026-09-17 版面骨架（用户看页面说"乱糟糟"那一轮）──
  //    这七条盯的都是**结构**，不是某个词有没有料。它们存在的理由是：
  //    版面这件事**数据层全绿也看不见**，而改回去同样看不见（`[[it-display-layer-stage8]]`）。
  { word: '猫', name: '有「释义」分区标题（七门统一的骨架）', hit: (t) => (t.includes('释义') ? null : '没有释义标题') },
  {
    word: '猫',
    name: '🔴 释义标题报「共 N 条」且带仅显示释义开关',
    hit: (_t, e: any, html: string) => {
      const sec = html.split('ja-senses')[1] ?? '';
      const want = `（共 ${e.senses.length} 条`;
      if (!sec.includes(want)) return `标题没报「${want}…」`;
      return sec.includes('仅显示释义') ? null : '缺「仅显示释义」开关';
    },
  },
  {
    word: '上下',
    name: '🔴 义项折叠行：…展开剩余 N 条义项',
    hit: (_t, e: any, html: string) => {
      if (e.senses.length <= 6) return '`上下` 不足 7 条义项，换样本词';
      return html.includes('class="rel-more sense-more-btn"') && /…展开剩余 \d+ 条义项/.test(html)
        ? null : '没有义项折叠行';
    },
  },
  {
    word: 'ありがとう',
    name: '🔴 EN/JA 原文默认 clamp（3 行全文按钮）',
    hit: (_t, _e, html: string) => /class="sense-src is-clamped" lang="ja"/.test(html)
      ? null : 'JA 原文没走 ClampText',
  },
  {
    word: '桜',
    name: '构词与词汇关系分成两区',
    hit: (_t, _e, html) => {
      const ok = /<section class="entry-section ja-entry-relations"[^>]*><h3>词汇关系<\/h3>/.test(html)
        && /<section class="entry-section ja-formation"[^>]*><h3>构词<\/h3>/.test(html);
      return ok ? null : '词汇关系 / 构词两区没分开（或标题没统一成「词汇关系」）';
    },
  },
  {
    word: '一',
    name: '🔴 词汇关系：固定顺序 + 关系名带「词」+ 两列 grid',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section ja-entry-relations"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec) return '一 页没有词汇关系区';
      const kinds = [...sec.matchAll(/<span class="rel-kind">([^<]+)<\/span>/g)].map((m) => m[1]);
      if (kinds.join('→') !== '近义词→同类词→相关词') {
        return `关系顺序/名称不对：${kinds.join('→')}（应为 近义词→同类词→相关词）`;
      }
      if (!sec.includes('class="rel-group ja-rel-row"') || !sec.includes('class="ja-rel-targets"')) {
        return '关系行没走两列 grid（ja-rel-row / ja-rel-targets）';
      }
      return null;
    },
  },
  {
    word: '白',
    name: '🔴 义项级关系走同一套 grid（sense-rels 内）',
    hit: (_t, _e, html) => (/<div class="sense-rels"><div class="rel-groups"><div class="rel-group ja-rel-row"><span class="rel-kind">[^<]+<\/span><span class="ja-rel-targets">/.test(html)
      ? null : '义项级关系没走 sense-rels + ja-rel-row + ja-rel-targets'),
  },
  {
    word: '猫',
    name: '🔴 派生词整页只印一次（原来三条义项各印一份）',
    hit: (t) => {
      const n = (t.match(/派生词/g) || []).length;
      return n === 1 ? null : `印了 ${n} 次`;
    },
  },
  {
    word: '猫',
    name: '🔴 读音区没有空行（汉字词条那条 entry 三样都没有）',
    hit: (_t, _e, html) => (/<div class="ja-reading"><\/div>/.test(html) ? '有空的读音行' : null),
  },
  {
    word: '猫',
    name: '🔴 声调归位到对应读音那一行（不是孤零零一行）',
    // ⚠️ 别拿 `.*?</div>` 去切一行 —— 行内还有嵌套的 `<span>`，第一个 `</div>`
    //    根本不是行尾。按行首标记切段才对（第一版就是这么报的假红）。
    hit: (_t, _e, html) => {
      const row = html.split('<div class="ja-reading">')
        .find((r) => r.includes('>ねこ</span>'));
      return row && row.includes('néꜜkò') ? null : '[néꜜkò] 没跟 ねこ 在同一行';
    },
  },
  {
    word: '猫',
    name: '🔴 同一串 IPA 不许印两遍（中文版与英文版给的是同一串）',
    hit: (t) => {
      const n = (t.match(/ne̞ko̞(?!ma)/g) || []).length;
      return n === 1 ? null : `印了 ${n} 次`;
    },
  },
  {
    word: '痛い',
    name: '🔴 活用表的汉字形与假名形并成一行',
    hit: (t) => (/痛かろ\s*／\s*いたかろ/.test(t) ? null : '没并行，各占一行'),
  },
  // ── 🔴 多读音词的义项分组要标出读音（用户 2026-09-17：「猫的三个 a cat 处理一下」）──
  //    `猫` 有三组义项（汉字 ／ 名词ねこ ／ 名词ねこま），三组的中英文几乎一样。
  //    不标读音，页面上就是「名词 猫 a cat」印三遍 —— 看起来是重复，其实是三个不同的词条。
  {
    word: '猫',
    name: '🔴 多读音词的每组义项标出它的读音',
    hit: (_t, _e, html) => {
      const labels = (html.match(/<div class="pos-group-label">[\s\S]*?<\/div>/g) || []).join('');
      return labels.includes('ねこま') && labels.includes('>ねこ<')
        ? null : '分组标题里看不到 ねこ／ねこま';
    },
  },
  {
    // 🔴 反向的一条：**单读音词不许标**。只查"多读音要标"的话，一个
    //    "保险起见全都标上"的实现同样全绿 —— 而那会给每个词条页加一串噪音。
    word: '痛い',
    name: '🔴 单读音词不许标读音（判据是事实，不是"保险起见都标"）',
    hit: (_t, _e, html) => {
      const labels = (html.match(/<div class="pos-group-label">[\s\S]*?<\/div>/g) || []).join('');
      return labels.includes('pos-group-kana') ? '单读音词也标了读音' : null;
    },
  },

  // ── 🔴 多层 gloss（用户 2026-09-17 那一轮挖出来的）──
  {
    word: '西',
    name: '🔴 伞形标题印成小标题，且兄弟义项**真的挂在同一个组里**',
    hit: (_t, _e, html) => {
      // ⚠️ 第一版只查「页面上有没有这个小标题」—— 那是个**假闸**：
      //    把分组函数改成"每条义项各成一组"之后，每条义项各自印一个小标题，
      //    断言照样绿，而页面正是要修掉的那种平铺。变异验证当场逮到它。
      //    ⇒ 判据必须问「**收进同一个组了没有**」，不是「标题在不在」。
      const groups = html.split(/<li class="sense-item ja-umbrella-group"[^>]*>/).slice(1)
        .filter((g) => /<div class="ja-umbrella">[\s\S]*?<span class="ja-umbrella-text">[^<]*歌舞伎/.test(g));
      if (groups.length !== 1) return `歌舞伎那个伞形组有 ${groups.length} 个（该是 1 个）`;
      const kids = (groups[0].split('</ol>')[0].match(/<li class="sense-item"[^>]*>/g) || []).length;
      return kids >= 2 ? null : `组里只有 ${kids} 条义项 —— 兄弟没被收进来`;
    },
  },
  {
    word: '長谷川',
    name: '🔴 伞形组里的兄弟义项，中文必须各不相同',
    hit: (_t, _e, html) => {
      // ⚠️ 第一版写的是「同一句中文不许印 ≥3 遍」，报「长谷川」印了 4 遍 ——
      //    **判据说的和它逮到的不是一回事**。那 4 条是 `a surname` /
      //    `Hasegawa (a neighborhood of …)` 这种**单层** gloss 被译文压平的，
      //    属于另一条线（JA_PLAN 欠账 14 ②「中文压平」，有意不碰）。
      //    本条闸守的是**本轮改动的交付物**：伞形组里的兄弟不许是同一句话。
      //    拿一个数量阈值当判据，等于让它替另一个缺陷背锅。
      for (const grp of html.split(/<li class="sense-item ja-umbrella-group"[^>]*>/).slice(1)) {
        const body = grp.split('</ol>')[0];
        const zh = (body.match(/<div class="sense-zh">([^<]*)<\/div>/g) || [])
          .map((x) => x.replace(/<[^>]*>/g, ''));
        if (zh.length > 1 && new Set(zh).size !== zh.length) {
          return `伞形组里有重复的中文：${zh.find((t, i) => zh.indexOf(t) !== i)}`;
        }
      }
      return null;
    },
  },
  {
    // 🔴 反向：伞形**只许当小标题**，不许同时被当成某条义项自己的释义印出来。
    //    真实故障形态是「某条义项没有自己的 definition，伞形顶上来当了它的释义」——
    //    症状与修之前一模一样（同一句话印很多遍），只是换了个来源。
    // ⚠️ **本条目前造不出变异**：全库查过，「有伞形中文、而子义项自己没有中文」的
    //    词形是 **0 个** ⇒ 没有可触发的对象，不是闸写错了。
    //    留着它是因为它守的是**将来**：`sense_gloss` 的三语子查询一旦漏掉
    //    `kind<>'umbrella'`，或者哪天有义项只有伞形没有具体释义，它就会响。
    //    `[[dont-say-source-lacks-what-we-skipped]]`：造不出变异要写明是"没有对象"，
    //    不能含糊成"验证过了"。
    word: '西',
    name: '🔴 伞形不许同时当成义项释义印一遍（当前无可触发对象，守将来）',
    hit: (_t, _e, html) => {
      for (const grp of html.split(/<li class="sense-item ja-umbrella-group"[^>]*>/).slice(1)) {
        const u = (grp.match(/<span class="ja-umbrella-text">([^<]*)<\/span>/) || [])[1];
        const body = grp.split('</ol>')[0];
        if (u && body.includes(`<div class="sense-zh">${u}</div>`)) {
          return `伞形「${u}」同时被当成子义项的释义印了出来`;
        }
      }
      return null;
    },
  },

  {
    // 2026-12-17（用户报 `上下` 序号错乱）：伞形标题不是义项、不占序号；伞形子项
    // 与外层普通义项共用一套连续编号。判据看的是渲染出来的 `start` / `value` ——
    // 原生 `<ol>` 会被伞形 `<li>`（list-style:none 但不显示 marker）多占一位。
    word: '上下',
    name: '🔴 伞形标题不占序号：子义项从 1 连续编号，组外义项接 8/9/10',
    hit: (_t, _e, html) => {
      if (!/<ol class="sense-list ja-umbrella-children" start="1">/.test(html)) {
        return 'かみしも 的伞形子义项没有从 1 开始编号';
      }
      if (!/class="ja-umbrella-tag">【概括义】</.test(html)) {
        return '伞形标题缺少【概括义】标识';
      }
      if (/ja-umbrella-sym|ja-umbrella-count/.test(html)) {
        return '伞形标题还留着已删除的 ◆ 符号 / 条数';
      }
      const tagOf = (zh: string) => {
        const i = html.indexOf(`<div class="sense-zh">${zh}`);
        if (i < 0) return '';
        const a = html.lastIndexOf('<li', i);
        const b = html.indexOf('>', a);
        return a >= 0 && b > a ? html.slice(a, b + 1) : '';
      };
      const want: Array<[string, number]> = [['种种事物', 8], ['和服上下套装', 9], ['极其正式', 10]];
      for (const [zh, n] of want) {
        const tag = tagOf(zh);
        if (!tag) return `找不到义项「${zh}」`;
        if (!new RegExp(`\\bvalue="${n}"`).test(tag)) return `「${zh}」的编号应为 ${n}，实际：${tag}`;
      }
      return null;
    },
  },

  // ── 🔴 三语释义的标识与顺序（用户 2026-09-17：「前面是否和其他语言一样加一个 en 标识」）──
  {
    word: '勉強',
    name: '🔴 英文释义带 EN 标识（与 it/de 同一套 .sense-src 画法）',
    hit: (_t, _e, html) => (/<div class="sense-src[^"]*" lang="en"><span class="sense-src-lang">EN<\/span>/.test(html)
      ? null : '英文释义还是裸的 .sense-en，没有 EN 徽标'),
  },
  {
    word: 'ありがとう',
    name: '🔴 顺序：中文 → EN → JA（与 it/de 一致）',
    hit: (_t, _e, html) => {
      const seg = html.split(/<li class="sense-item"[^>]*>/)[1] ?? '';
      const zh = seg.indexOf('class="sense-zh"');
      const en = seg.indexOf('lang="en"');
      const ja = seg.indexOf('lang="ja"');
      if (zh < 0 || en < 0 || ja < 0) return `这条义项三语不全（zh${zh} en${en} ja${ja}）`;
      return zh < en && en < ja ? null : `顺序不对：zh@${zh} en@${en} ja@${ja}`;
    },
  },

  // ── 🔴 例句块要有视觉分隔（用户 2026-09-17：「这四行应该怎样展示合理呢」）──
  {
    word: '勉強',
    name: '🔴 每条例句挂共用的 .example-item（左竖线＋缩进），不许是裸 <li>',
    hit: (_t, _e, html) => {
      const bare = (html.match(/<ul class="example-list">\s*<li>/g) || []).length
        + (html.match(/<\/li><li>(?=<div class="example-)/g) || []).length;
      return bare ? `有 ${bare} 个没挂 class 的例句 <li>` : null;
    },
  },
  {
    // 🔴 一条**层级**断言：例句的三行必须在同一个 li 里，而释义不在。
    //    只查"有没有 class"挡不住「把 class 挂错到别的元素上」。
    word: '勉強',
    name: '🔴 例句正文/罗马字/译文在同一个 .example-item 里，释义不在',
    hit: (_t, _e, html) => {
      const item = html.split(/<li class="example-item"[^>]*>/)[1]?.split('</li>')[0] ?? '';
      const has = (c: string) => new RegExp(`class="${c}(?:\\s|")`).test(item);
      if (!has('ex-ja') || !has('example-roman') || !has('ex-zh')) {
        return '例句三行没在同一个块里';
      }
      return has('sense-zh') || has('sense-en') ? '释义被卷进了例句块' : null;
    },
  },

  // ── 2026-12-15（ja 美化，照 de G84）：出处「—— ref」放在译文最下面，维基标记只在展示层清洗 ──
  {
    word: '靴音',
    name: '🔴 例句有出处却没渲染（或没带「——」）',
    hit: (t, e: any, html) => {
      const shown = e.examples.filter((x: any) => jaRefText(x.ref));
      if (!shown.length) return '`靴音` 没有带出处的例句 ⇒ 这条检查空过了，换样本词';
      const miss = shown.filter((x: any) => !norm(t).includes(norm(jaRefText(x.ref) as string).slice(0, 24)));
      if (miss.length) return `${shown.length} 条带出处的例句里，有 ${miss.length} 条的出处没渲染`;
      return /class="ex-ref"><span class="ex-ref-from">——<\/span>/.test(html)
        ? null : '出处行没有「——」引导';
    },
  },
  {
    word: 'いまさら',
    name: '🔴 出处只剩标点 / 维基标记漏到页面上',
    hit: (_t, _e, html) => {
      const refs = [...html.matchAll(/class="ex-ref">([\s\S]*?)<\/div>/g)]
        .map((x) => visibleText(x[1]).replace(/^——\s*/, '').trim());
      const bad = refs.filter((x) => x.length < 2);
      if (bad.length) return `${bad.length} 条出处只剩标点`;
      const markup = refs.filter((x) => x.includes('[[') || x.includes('^('));
      return markup.length ? `出处里还漏着维基标记：${markup[0].slice(0, 60)}` : null;
    },
  },

  // ── 2026-12-15（ja 美化，照 DISPLAY_STANDARD §2）：词头只留词形，徽标进 entry-badges ──
  {
    word: '勉強',
    name: '🔴 词头只留 h2；徽标统一进 entry-meta-row entry-badges',
    hit: (_t, _e, html) => {
      const header = (html.match(/<header class="entry-header">([\s\S]*?)<\/header>/) || [])[1] ?? '';
      if (/class="badge/.test(header)) return '词头 header 里还有徽标（应移到 entry-badges 行）';
      const row = (html.match(/<div class="entry-meta-row entry-badges">([\s\S]*?)<\/div>/) || [])[1] ?? '';
      return row.includes('サ行变格活用') ? null : '活用类徽标不在 entry-badges 行里';
    },
  },
  {
    word: '青',
    name: '🔴 有义项时词性只在分组标题出现，词头不再重复印 badge pos',
    hit: (_t, _e, html) => (html.includes('<span class="badge pos">')
      ? '有义项的页面词头还印着 badge pos（应只由词性分组标题承担）'
      : null),
  },

  // ── 🔴 朗读按钮的位置（用户 2026-09-17 指出「发音按钮在单词的右边不合适」）──
  {
    word: '勉強',
    name: '🔴 词头里不许有朗读按钮（它属于读音，不属于词形）',
    hit: (_t, _e, html) => {
      const h2 = (html.match(/<h2 class="entry-word">[\s\S]*?<\/h2>/) || [''])[0];
      return /<button|🔊/.test(h2) ? '词头里还有按钮' : null;
    },
  },
  {
    word: '残',
    name: '🔴 无假名 entry 的 IPA 按精确匹配并进假名行（不再孤立一行）',
    hit: (_t, _e, html) => {
      const rows = html.split('<div class="ja-reading">').slice(1);
      const withAll = rows.filter((r) => r.includes('ざん') || r.includes('d͡zã̠ɴ'));
      if (withAll.length !== 1) return `残 的读音行切成了 ${withAll.length} 行（应并成 1 行）`;
      if (!withAll[0].includes('ざん') || !withAll[0].includes('d͡zã̠ɴ')) return 'IPA 没并进 ざん 那一行';
      return null;
    },
  },
  {
    word: '凪',
    name: '🔴 人工核对的 IPA 也并进假名行',
    hit: (_t, _e, html) => {
      const rows = html.split('<div class="ja-reading">').slice(1);
      const hit = rows.find((r) => r.includes('なぎ'));
      if (!hit) return '凪 没有 なぎ 读音行';
      return hit.includes('na̠ɡʲi') ? null : '凪 的 [na̠ɡʲi] 没并进 なぎ 行';
    },
  },
  {
    word: '惇',
    name: '🔴 证据弱的 IPA 不硬并（つとむ 不塞给 あつし）',
    hit: (_t, _e, html) => {
      const rows = html.split('<div class="ja-reading">').slice(1);
      const atsushi = rows.find((r) => r.includes('あつし'));
      if (!atsushi) return '惇 没有 あつし 读音行';
      if (!atsushi.includes('a̠t͡sɨɕi')) return '惇 的 [a̠t͡sɨɕi] 没并进 あつし 行';
      return atsushi.includes('t͡sɨto̞mɯ̟') ? '惇 的 [t͡sɨto̞mɯ̟] 被错并进 あつし 行' : null;
    },
  },
  {
    word: '係',
    name: '🔴 已出现在假名行上的 IPA 不再重复成孤立行',
    hit: (_t, _e, html) => {
      const rows = html.split('<div class="ja-reading">').slice(1);
      return rows.every((r) => r.includes('class="ja-kana')) ? null : '係 仍有孤立的 IPA 行 / 重复行';
    },
  },
  {
    word: 'か゚',
    name: '🔴 特殊假名词条（整页无 kana 行）也有独立朗读按钮，读词形本身',
    hit: (_t, _e, html) => (/<button class="ja-speak"[^>]*aria-label="播放合成发音 か゚"/.test(html)
      ? null : '特殊假名页没有可读词形的朗读按钮'),
  },
  {
    word: '仁',
    name: '额外字读 IPA 行不挂朗读按钮（词条已有自己的假名读音）',
    hit: (_t, _e, html) => {
      const rows = html.split('<div class="ja-reading">').slice(1);
      const extra = rows.find((r) => r.includes('d͡ʑĩɴ'));
      if (!extra) return '仁 的额外 IPA 行不见了';
      return extra.includes('class="ja-speak"') ? '额外字读 IPA 行挂上了朗读按钮' : null;
    },
  },
  {
    word: '猫',
    name: '🔴 每个有假名的读音行各带一个朗读按钮（多读音要能分别听）',
    hit: (_t, _e, html) => {
      const rows = html.split('<div class="ja-reading">').slice(1)
        .filter((r) => /class="ja-kana[\s"]/.test(r));
      const bad = rows.filter((r) => !r.includes('class="ja-speak"'));
      return bad.length ? `${bad.length} 行有假名却没有按钮` : null;
    },
  },
  {
    word: '猫',
    name: '朗读按钮读的是**该行的假名**不是词头',
    // ⚠️ 不去匹配提示语的**字面**（"播放发音：ねこま"）—— 那样改一个字（比如给
    //    按钮标上「合成音」）就红，而按钮读的还是对的。判据换成：**逐行**要求按钮的
    //    可访问文本里出现的是本行那个假名。
    hit: (_t, _e, html) => {
      const rows = html.split('<div class="ja-reading">').slice(1);
      const bad: string[] = [];
      let checked = 0;
      for (const r of rows) {
        const kana = (r.match(/<span class="ja-kana[^"]*"[^>]*>([^<]+)<\/span>/) || [])[1];
        const btn = (r.match(/<button class="ja-speak"[^>]*>/) || [])[0];
        if (!kana || !btn) continue;
        checked += 1;
        if (!btn.includes(kana)) bad.push(kana);
      }
      if (checked < 2) return '猫 的读音行少于 2 行，这条断言没有对象了';
      return bad.length ? `${bad.length} 个按钮没带本行假名（${bad.join('/')}）` : null;
    },
  },
  {
    // 🔴 这一条盯的是**兜底路径**：64,487 个词元一条读音行都没有。
    //    把按钮整个挂到读音行上，等于这些页面再也读不出声 —— 而它们**没有一条
    //    断言会红**，因为上面那两条查的是"有读音行的词"。
    //    `[[criteria-narrower-than-you-think]]`：判据只覆盖了它要描述的一半。
    word: 'に対して',
    name: '🔴 没有读音行的词仍有朗读入口（独立按钮，不是通用胶囊）',
    hit: (_t, _e, html) => {
      if (!/<button class="ja-speak"[^>]*aria-label="播放合成发音 に対して"/.test(html)) {
        return '没有独立朗读按钮 —— 这一页读不出声';
      }
      if (/class="phonetic-btn"/.test(html)) return '又套回了通用 phonetic-btn 胶囊';
      const sec = (html.match(/<section class="ja-readings">([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('class="ja-speak"')) return '独立按钮不在统一的 ja-readings 区内';
      return sec.includes('ja-romaji') ? '没有转写却印了罗马音' : null;
    },
  },

  // ── 🔴 数据闸的**读者口径**复查 ──
  //    `ja/fixes/fix_relation_kind_and_targets.py` 自己的闸查的是库里还有没有残渣；
  //    这一条查的是**渲染出来的页面上**还有没有。两者不是同一个问题：
  //    `[[correct-steps-can-compose-a-hole]]` —— 闸至少要有一条是读者口径。
  {
    word: '桜',
    name: '关系目标不带振假名括号残渣（桜蔭(おういん)会(かい)）',
    hit: (t) => (/[一-鿿]\([ぁ-ゖ]+\)/.test(t) ? '关系区还有 汉字(假名) 残渣' : null),
  },
  {
    word: '猫',
    name: '🔴 ja 版「熟語」不许再出现在「词汇关系」区',
    hit: (_t, _e, html) => {
      const rel = (html.match(/<section class="entry-section ja-entry-relations"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      return rel.includes('谚语') ? '猫 的词汇关系区出现了「谚语」—— 关系里的熟語又被当成谚语了' : null;
    },
  },
  {
    word: '青',
    name: '🔴 短语与习语：按 kind 分组 + 中文渲染 + 隐藏行不漏出',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section phrase-groups"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec) return '青 页没有短语与习语区';
      if (!sec.includes('<h3>短语与习语</h3>')) return '缺标题「短语与习语」';
      if (!/phrase-group-label">固定表达/.test(sec) || !/phrase-group-label">谚语/.test(sec)) {
        return '固定表达 / 谚语分组没印出来';
      }
      if (!sec.includes('晴天霹雳')) return '短语中文没渲染';
      if (sec.includes('荀子')) return 'hidden=1 的碎片「荀子」漏到了页面上';
      return /class="phrase-text phrase-link"/.test(sec) ? null : '短语没有做成详情页入口';
    },
  },
  {
    word: '青',
    name: '🔴 短语区位置：其他例句之前、词汇关系之前',
    hit: (_t, _e, html) => {
      const p = html.indexOf('phrase-groups');
      const ex = html.indexOf('examples-section');
      const rel = html.indexOf('ja-entry-relations');
      if (p < 0) return '没有短语与习语区';
      if (ex >= 0 && p > ex) return '短语区排到了其他例句之后';
      if (rel >= 0 && p > rel) return '短语区排到了词汇关系之后';
      return null;
    },
  },
  {
    word: '食べる',
    name: '🔴 短语区位置：词形之后',
    hit: (_t, _e, html) => {
      const f = html.indexOf('entry-forms');
      const p = html.indexOf('phrase-groups');
      if (p < 0) return '食べる 页没有短语与习语区';
      return f >= 0 && f < p ? null : '短语区排在词形区之前';
    },
  },

  // ── 🔴 词性名必须走日语覆盖层 ──
  {
    word: '青',
    name: '词性名不许印英文码（kanji/kana/part…）',
    hit: (t) => {
      const bad = ['kanji', 'kana', 'romaji', 'adnom', 'counter', 'unknown']
        .filter((c) => new RegExp(`(^|\\s)${c}(\\s|$)`).test(t));
      return bad.length ? `印了英文码：${bad.join(', ')}` : null;
    },
  },
  { word: '青', name: '汉字词性印成「汉字」', hit: (t) => (t.includes('汉字') ? null : '没印出「汉字」') },

  // ── 活用类（欠账 4，2026-09-16 还的）──
  {
    word: '保護',
    name: '活用类印出来了（サ行变格活用）',
    hit: (t) => (t.includes('サ行变格活用') ? null : '看不到活用类'),
  },
  {
    // 🔴 原来这一条查的是 `歩く` 要印「五段活用・カ行」—— **做不到，而且不该硬做**。
    //    日语版把词条挂在**假名词头**（`あるく`）下，`歩く` 拿不到活用类。
    //    我试过按读音传播并加「读音唯一对应一个活用类」当保险，那个保险是假的：
    //    `犬[いぬ]` 会拿到动词 `去ぬ` 的 `godan-na`。⇒ 放弃传播，见 `fill_vclass` 文件头。
    //    ⇒ 断言改成查**假名词头本身**印不印得出来。
    word: 'あるく',
    name: '五段活用的行印出来了（五段活用・カ行）',
    hit: (t) => (/五段活用・カ行/.test(t) ? null : '看不到「五段活用・カ行」'),
  },
  {
    word: '保護',
    name: '🔴 活用类不许印在每一行变形上',
    hit: (t) => {
      // 它应该只出现一次（词头旁边的徽标），不是每条活用都拖一个
      const n = (t.match(/サ行变格活用/g) || []).length;
      return n === 1 ? null : `出现了 ${n} 次（词元属性印成了每个形的属性）`;
    },
  },

  // ── 🔴🔴 异体 vs 同音，措辞必须跟着判据走 ──
  {
    word: '暗い',
    name: '异体标签写「异体」、只列目标词、不跟中文小释义',
    hit: (_t, _e, html) => {
      const top = (html.match(/<div class="ja-pointers">([\s\S]*?)<\/div>/) || [''])[0];
      if (!top.includes('>异体<')) return '没印出「异体」块（或仍写「异体写法」）';
      if (top.includes('异体写法')) return '仍写着「异体写法」';
      if (!top.includes('くらい')) return '异体目标词没印出来';
      return top.includes('ja-pointer-zh') || top.includes('暗，昏暗') ? '异体后面还跟着中文小释义' : null;
    },
  },
  {
    word: 'いぬ',
    name: '同音索引页印成「同音词」而不是「异体」，且归在「词汇关系」区',
    hit: (t, _e, html) => {
      if (!t.includes('同音词')) return '没印出「同音词」';
      // 它没有 alt_of，所以异体指针块一个都不该出现
      if (t.includes('异体写法') || html.includes('class="ja-pointers"')) return '把同音索引页印成了异体（数据层拒绝做的断言）';
      const rel = (html.match(/<section class="entry-section ja-entry-relations"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!rel.includes('<span class="rel-kind">同音词</span>')) return '同音词不在「词汇关系」区里';
      const top = (html.match(/<div class="ja-pointers">([\s\S]*?)<\/div>/g) || []).join('');
      return top.includes('同音词') ? '词头下仍有同音词指针块' : null;
    },
  },
  {
    word: 'こうしょう',
    name: '🔴 长同音词列表归「词汇关系」且只列词头',
    hit: (_t, e: any, html) => {
      const rel = (html.match(/<section class="entry-section ja-entry-relations"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!rel.includes('<span class="rel-kind">同音词</span>')) return '词汇关系区没有「同音词」组';
      if (!rel.includes('交渉')) return '同音词目标没印出来';
      if (rel.includes('ja-pointer-zh') || rel.includes('谈判；交涉')) return '同音词还带着中文小释义';
      const n = (rel.match(/class="rel-item"/g) || []).length;
      const want = (e.seeAlso as any[]).length;
      return n === want ? null : `同音词组印出 ${n}/${want} 条（漏条或多条）`;
    },
  },
  {
    word: 'いぬ',
    name: '多个原形全部印出来，不许只印一个',
    hit: (t) => {
      const have = ['去ぬ', '寝ぬ', '射る', '率寝', '鋳る'].filter((w) => t.includes(w));
      return have.length >= 5 ? null : `只印出 ${have.length}/5 个原形：${have.join('、')}`;
    },
  },
  {
    word: 'あいする',
    name: '异表记词形不是空白页（指针必须可见）',
    hit: (t) => (t.includes('愛する') ? null : '跳转页上看不到目标词 —— 读者点进来是空白'),
  },

  // ── 🔴 2026-09-18 活用形页（用户点开 `食べる` 活用表落到 `食べれます` 那一轮）──
  {
    word: '食べれます',
    name: '🔴 词头是裸词形，不带源头单元格里的 [罗马字]',
    // 英文版活用表把词形和转写写在同一个单元格里（`食べれます [taberemasu]`），
    // 阶段 2 原样收进了 `dict.word` ⇒ 词头、药丸两处都印着方括号，TTS 也跟着念。
    hit: (_t, e) => (/\[[^\]]+\]$/.test(e.word) ? `词头仍是「${e.word}」` : null),
  },
  {
    word: '食べれます',
    name: '🔴 读音行缺席时：独立按钮 + 罗马音，不再印词头复制品',
    // 这一条盯的是**版面**：兜底行回答的是"它怎么念"，印成与正上方词头一字不差
    // 就等于同一个词印了两遍 —— 用户看到的正是这个。
    hit: (_t, e, html) => {
      if (!/<button class="ja-speak"[^>]*aria-label="播放合成发音 食べれます"/.test(html)) {
        return '没有独立朗读按钮 —— 这个词形一个朗读入口都没有';
      }
      if (/class="phonetic-btn"|class="phonetic-value"/.test(html)) return '仍套用通用胶囊';
      const sec = (html.match(/<section class="ja-readings">([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('taberemasu')) return '罗马音 taberemasu 没显示';
      return sec.includes(`>${e.word}<`) ? `行内又印了词头本身（${e.word}）` : null;
    },
  },
  {
    word: '被る',
    name: '🔴 文语独占最后一组且标签显示简体「文语」',
    hit: (_t, _e, html) => {
      const sec = (html.match(/<section class="entry-section entry-forms"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('>文语（古典）<')) return '没有「文语（古典）」组';
      if (sec.includes('文語')) return '标签里仍残留繁体「文語」';
      const groups = [...sec.matchAll(/<th[^>]*class="ja-infl-cat"[^>]*>([^<]+)<\/th>/g)]
        .map((m) => ({ name: m[1], idx: m.index ?? 0 }));
      const groupText = (name: string) => {
        const i = groups.findIndex((g) => g.name === name);
        if (i < 0) return '';
        const from = groups[i].idx;
        const to = i + 1 < groups.length ? groups[i + 1].idx : sec.length;
        return sec.slice(from, to);
      };
      if (!/文语否定/.test(groupText('文语（古典）'))) return '文语否定没在古典组';
      if (/文语否定/.test(groupText('否定'))) return '文语否定混进了现代否定组';
      if (/文语未然形/.test(groupText('敬体 / 语体'))) return '文语未然形混进了敬体 / 语体组';
      return null;
    },
  },
  {
    word: '厚賞する',
    name: '🔴 无假名、无转写的活用形页：只留独立朗读按钮，不印词头复制品',
    hit: (_t, e, html) => {
      if (!/<button class="ja-speak"[^>]*aria-label="播放合成发音 厚賞する"/.test(html)) {
        return '没有独立朗读按钮';
      }
      if (/class="phonetic-btn"|class="phonetic-value"/.test(html)) return '仍套用通用胶囊';
      const sec = (html.match(/<section class="ja-readings">([\s\S]*?)<\/section>/) || [''])[0];
      if (!sec.includes('class="ja-speak"')) return '独立按钮不在统一的 ja-readings 区内';
      if (sec.includes('ja-romaji')) return '没有转写却印了罗马音';
      return sec.includes(`>${e.word}<`) ? `行内又印了词头本身（${e.word}）` : null;
    },
  },
  {
    word: '食べられます',
    name: '🔴 一个词形对同一原形的多个语法标签要全印出来',
    // `食べられます` 对 `食べる` 同时是**被动敬体**和**可能敬体**。服务层原来
    // `MIN(label_zh)` 只留一个 ⇒ 页面上断言"它只是可能敬体"。全库 9.0% 的
    // (词形, 原形) 组合有多个标签，最多的 5 个。
    hit: (t, e) => {
      const want = new Set<string>();
      for (const b of e.bases) for (const l of b.labels) want.add(l);
      if (want.size < 2) return '这个词形只有一个语法标签了 —— 这条断言没有对象，先回源看';
      const miss = [...want].filter((l) => !t.includes(l));
      return miss.length ? `漏印：${miss.join('、')}` : null;
    },
  },
  {
    word: '食べれます',
    name: '🔴 原形与语法标签之间有结构（不是黏成一串文字）',
    hit: (_t, _e, html) => (html.includes('class="ja-base-label"') ? null
      : '语法标签没有自己的元素 —— 与原形黏在一起，读者读不出断句'),
  },

  // ── 通用：不许漏出未映射的原始码 ──
  {
    word: '表現',
    name: '不许漏出未映射的关系码',
    hit: (t) => {
      const bad = ['synonym', 'antonym', 'derived', 'related', 'coordinate', 'see_also', 'alt_of']
        .filter((c) => t.includes(c));
      return bad.length ? `印了原始关系码：${bad.join(', ')}` : null;
    },
  },
  // 🔴🔴 **上面那条对「空标签」结构性失明。**
  //    `relTagLabel()` 对 `related`/`synonym`/`antonym` 返回的是**空字符串** ——
  //    页面上是个空的小标签，既不是英文码也不是中文，比印英文码更难发现。
  //    实测 13 个 kind 里，上面那条只逮到 1 个（`derived`）：
  //      8 个原样返回英文码、3 个返回空串、2 个已被 ja 覆盖层接住。
  //    ⇒ 直接去**库里取全部 kind** 逐个问有没有非空中文名 ——
  //      判据锚在数据上，源头将来多一个 kind 它会自己响（`[[external-anchor-gates]]`）。
  {
    word: '表現',
    name: '库里每个关系 kind 都有非空中文名',
    hit: () => {
      const kinds = (db.prepare('SELECT DISTINCT kind FROM sense_relation')
        .all() as Array<{ kind: string }>).map((r) => r.kind);
      const bad = kinds.filter((k) => {
        const v = JA_RELATION_LABELS[k] ?? relTagLabel(k);
        return !v || v === k;
      });
      return bad.length ? `没有中文名（空标签或原码）：${bad.join(', ')}` : null;
    },
  },
  // ── 汉字音訓読み区（阶段 4c，2026-09-18）──
  // 🔴 数据层七条回核 + 变异 8/8 全绿的东西，**渲染出来仍然是独立一道闸**
  //    （`[[it-display-layer-stage8]]`：三层数据全绿，真渲染出来立刻看见缺陷）。
  {
    word: '青',
    name: '🔴 汉字条目印出字音区（音訓読み）',
    hit: (_t, _e, html) => (html.includes('class="ja-kanji-readings"') ? null
      : '整个字音区没渲染 —— 汉字页最要紧的那一层读者看不到'),
  },
  {
    word: '生',
    name: '🔴 有汉字读音时词条读音也带「词条读音」标题（成对区分）',
    hit: (_t, _e, html) => {
      if (!/<section class="ja-readings"><h3[^>]*>词条读音<\/h3>/.test(html)) return '有汉字读音却没有词条读音标题';
      return /<section class="ja-kanji-readings"><h3[^>]*>汉字读音<\/h3>/.test(html) ? null : '汉字读音标题缺失';
    },
  },
  {
    word: '勉強',
    name: '普通词没有汉字读音时也不加词条读音标题',
    hit: (_t, _e, html) => (html.includes('>词条读音</h3>') || html.includes('>汉字读音</h3>') ? '普通词多出了读音标题' : null),
  },
  {
    word: '青',
    name: '音读/训读分区印出来，且不是英文码',
    hit: (t) => {
      if (/\b(on|kun|nanori)\b/.test(t)) return '印出了原始 kind 码';
      const miss = ['音读', '训读'].filter((x) => !t.includes(x));
      return miss.length ? `缺分区标签：${miss.join('、')}` : null;
    },
  },
  {
    word: '青',
    name: '呉音/漢音/唐音的细分标注印出来了',
    hit: (t) => {
      const miss = ['吴音', '汉音', '唐音'].filter((x) => !t.includes(x));
      return miss.length ? `缺细分标注：${miss.join('、')}` : null;
    },
  },
  // 🔴 送假名那条是这组里最要紧的：`あお-い` 里只有 `あお` 是这个字的读音。
  //    印成一整串，读者会以为 `青` 读作 `あおい`。
  {
    word: '生',
    name: '🔴 送假名与字音分开成两个元素（い-きる 的 きる 不是字音）',
    hit: (_t, _e, html) => {
      if (!html.includes('class="ja-kr-okuri"')) {
        return '送假名没有自己的元素 —— 与字音黏成一串，读者会把送假名当成字的读音';
      }
      return html.includes('-きる') ? '连字符原样印到了页面上（应当用结构表达断点）' : null;
    },
  },
  {
    word: '生',
    name: '朗读按钮读的是字音不是整串（い-きる 读 い）',
    // 2026-12-03：按钮 title 统一成「播放语音」后，读音挪到了 `aria-label`
    //（`播放合成发音 い`）—— 判据跟着换，仍然盯着「读的是字音不是整串」。
    hit: (_t, _e, html) => (/aria-label="播放合成发音 い"/.test(html) ? null
      : '按钮没有按字音给 —— 读整串等于把送假名念成字音的一部分'),
  },
  // 🔴 与关系 kind 同一个形状：判据锚在**库里实际出现的值**上，
  //    源头将来多一个分类（比如 `so-on` 宋音）它会自己响，不用谁记得来改这里。
  {
    word: '青',
    name: '库里每个音训读 kind 都有非空中文名',
    hit: () => {
      const kinds = (db.prepare('SELECT DISTINCT kind FROM kanji_reading')
        .all() as Array<{ kind: string }>).map((r) => r.kind);
      const bad = kinds.filter((k) => {
        const v = JA_KANJI_READING_KIND[k];
        return !v || v === k;
      });
      if (bad.length) return `没有中文名（空标签或原码）：${bad.join(', ')}`;
      // 分区顺序表漏一个 ⇒ 那一档会被整个吃掉（`JaKanjiReadings` 有兜底分组，
      // 但兜底印的是原码 —— 闸要在它退到兜底之前就响）
      const off = kinds.filter((k) => !JA_KANJI_READING_ORDER.includes(k));
      return off.length ? `不在分区顺序表里：${off.join(', ')}` : null;
    },
  },
  {
    word: '青',
    name: '库里每个音训读 subkind 都有非空中文名',
    hit: () => {
      const subs = (db.prepare(
        'SELECT DISTINCT subkind FROM kanji_reading WHERE subkind IS NOT NULL')
        .all() as Array<{ subkind: string }>).map((r) => r.subkind);
      const bad = subs.filter((s) => {
        const v = JA_KANJI_READING_SUBKIND[s];
        return !v || v === s;
      });
      return bad.length ? `没有中文名：${bad.join(', ')}` : null;
    },
  },
  // ⚠️ 反向：**普通词不许印字音区**。这一层是字的属性，
  //    印在 `勉強` 这种多字词上就是在说「这个词有音读训读」，那是错的。
  {
    word: '勉強',
    name: '🔴 普通词不印字音区（这是字的属性不是词的）',
    hit: (_t, _e, html) => (html.includes('class="ja-kanji-readings"')
      ? '多字词印出了字音区 —— 音訓読み是单字的属性' : null),
  },

  // ── 义项标签 sense_tag（阶段 1d，2026-09-18）──
  // 🔴 ja 是七门里最后一个建这张表的，而 it 那门的教训是**数据进了库不等于读者看得见**
  //    （18,818 条及物性标签在库里躺了一个月，`App.tsx` 零个引用）⇒ 断言打在渲染结果上。
  {
    word: '子',
    name: '🔴 义项标签印出来了（sense_tag 接上页面）',
    hit: (_t, _e, html) => (html.includes('class="sense-chip') ? null
      : '一个标签片都没渲染 —— 60,469 条标签读者看不见'),
  },
  {
    word: '子',
    name: '标签片不许印英文码',
    // 🔴 **判据只看 chip 元素内部，不看整页可见文字。** 第一版查的是整页，
    //    报「印了原始标签码：honorific」—— 而那个 `honorific` 是**英文释义正文**
    //    里的词（`EN honorific for an adult man`），标签本身印的是「尊敬语」。
    //    判据比它要描述的东西宽（`[[criteria-narrower-than-you-think]]`），
    //    而且宽的方向恰好落在同一个语义场上，看报错信息完全像是真的。
    hit: (_t, _e, html) => {
      const chips = (html.match(/<span class="sense-chip [^"]*">([^<]*)<\/span>/g) || [])
        .map((x) => x.replace(/<[^>]*>/g, ''));
      const bad = chips.filter((c) => /^[A-Za-z][A-Za-z-]*$/.test(c));
      return bad.length ? `标签片里印了原始码：${[...new Set(bad)].join(', ')}` : null;
    },
  },
  // 🔴 与关系 kind / 音训读同一个形状：判据锚在**库里实际出现的值**上。
  //    封闭集合（register/region/grammar/usage）漏一个就是活儿没干完。
  {
    word: '子',
    name: '库里每个 register/region/grammar/usage 取值都有非空中文名',
    hit: () => {
      const T: Record<string, Record<string, string>> = {
        register: { ...REGISTER_LABELS, ...JA_REGISTER_LABELS },
        region: JA_REGION_LABELS, grammar: JA_GRAMMAR_LABELS, usage: JA_USAGE_LABELS,
      };
      const bad: string[] = [];
      for (const kind of Object.keys(T)) {
        for (const r of db.prepare(
          'SELECT DISTINCT value FROM sense_tag WHERE kind=?').all(kind) as Array<{ value: string }>) {
          const v = T[kind][r.value];
          if (!v || v === r.value) bad.push(`${kind}/${r.value}`);
        }
      }
      return bad.length ? `没有中文名：${bad.slice(0, 12).join(', ')}` : null;
    },
  },
  // 🔴 日语敬语三分：全局表把 honorific 译「敬称」、polite 译「礼貌」，
  //    对日语都不准 —— 那是语法范畴不是语气强弱。覆盖层必须真的生效。
  {
    word: '子',
    name: '🔴 敬语三分走 ja 覆盖层（尊敬语/谦让语/丁宁语，不是「敬称/礼貌」）',
    hit: () => {
      const bad: string[] = [];
      for (const [code, want] of [['honorific', '尊敬语'], ['humble', '谦让语'],
        ['polite', '丁宁语']] as const) {
        const got = { ...REGISTER_LABELS, ...JA_REGISTER_LABELS }[code];
        if (got !== want) bad.push(`${code}→${got}`);
      }
      return bad.length ? `覆盖层没生效：${bad.join(', ')}` : null;
    },
  },
  // ⚠️ 与词头徽标互补：`suru` 379 条里 295 条词头已印サ変活用类，两处说同一件事。
  {
    word: '勉強',
    name: '词头已印サ変活用类时，义项不再重复印「する动词」',
    hit: (t, e) => {
      const ja = e as { vclass: string | null };
      if (!ja.vclass || !ja.vclass.startsWith('sa-')) return null;
      return t.includes('する动词') ? '与词头的活用类徽标重复' : null;
    },
  },
  // 🔴 反向：及物性**不能**跟着一起去重 —— `vclass` 说的是「怎么活用」，
  //    不说「带不带宾语」。照抄 it 那门（意语词头直接标 t/i）会吞掉 703 条。
  {
    word: '開く',
    name: '🔴 及物性标签照印（vclass 不说及物性，不许跟着 suru 一起去重）',
    hit: (t, e) => {
      const ja = e as { senses: Array<{ grammar: string[] }> };
      const has = ja.senses.some((s) => s.grammar.includes('intransitive')
        || s.grammar.includes('transitive'));
      if (!has) return null;
      return /自动词|他动词/.test(t) ? null : '库里有及物性标签，页面上一个都没印';
    },
  },

  // 同样的形状，词性那边也查一遍：**库里每个 pos 都得有非空中文名**。
  {
    word: '表現',
    name: '库里每个词性码都有非空中文名',
    hit: () => {
      const codes = new Set<string>();
      for (const r of db.prepare('SELECT DISTINCT pos FROM entry WHERE pos IS NOT NULL')
        .all() as Array<{ pos: string }>) {
        for (const c of r.pos.split('/')) codes.add(c);
      }
      const bad = [...codes].filter((c) => {
        const v = JA_POS_LABELS[c] ?? POS_LABELS[c];
        return !v || v === c;
      });
      return bad.length ? `没有中文名：${bad.join(', ')}` : null;
    },
  },
  // ── 活用表的表结构（2026-09-19）。用户就是在这一页上看见错的，闸必须也站在这一页上 ──
  // 🔴 数据层的 I1–I7 问的是「库里对不对」，这四条问的是「**读者看到什么**」。
  //    `[[correct-steps-can-compose-a-hole]]`：闸至少要有一条是读者口径。
  {
    word: '食べる',
    name: '🔴 活用表不再把源头的错标签原样印出来（外审就是在这一页上挑出来的）',
    hit: (t) => {
      const bad = [
        ['敬体命令形', '食べましょう 是意志形不是命令形（源头把意志形组标成了 imperative）'],
        ['敬体条件形', '食べさせられます 是使役被动不是条件形（源头把使役被动组标成了 conditional）'],
        ['愿望敬体', '食べています 是进行体不是愿望形（源头把进行体组标成了 desiderative）'],
      ].filter(([lab]) => t.includes(lab as string));
      return bad.length ? bad.map(([, why]) => why).join('；') : null;
    },
  },
  {
    word: '食べる',
    name: '🔴 最常用的普通体在页面上（源头报错标记曾把这几列整批丢掉）',
    hit: (t) => {
      // 用户点开活用表想查的就是这些。修之前 12 个查了 12 个全缺。
      const want = ['食べない', '食べた', '食べよう', '食べろ', '食べれば',
                    '食べたら', '食べたい', '食べている', '食べられる', '食べさせる'];
      const miss = want.filter((w) => !t.includes(w));
      return miss.length ? `页面上没有：${miss.join('、')}` : null;
    },
  },
  {
    word: '食べる',
    name: '🔴 敬体的现在与过去在页面上分得开（曾两行同印「敬体」）',
    hit: (t) => (t.includes('敬体过去') ? null
      : '`食べました` 没有印成「敬体过去」—— 与 `食べます` 同印「敬体」，读者无法区分'),
  },
  {
    word: '食べる',
    name: '文语形与现代活用分得开，ら抜き也标出来了',
    hit: (t) => {
      if (!t.includes('文语')) return '文语形没有标记 —— 混在现代活用里印，读者会以为现代日语能用';
      if (t.includes('文語')) return '文语标签仍有繁体「文語」';
      if (!t.includes('（ら抜き）')) return '`食べれます` 没标 ら抜き —— 与规范可能形并列，像两套都规范';
      return null;
    },
  },
  // ── 词源正文（2026-09-20）──
  // 🔴🔴 这一层曾经**整个不存在**（ja 没被加进 `scripts/ingest_etymology.py` 的名单），
  //    接上之后又栽了一次「两边各自自洽、拼起来对不上」：`etymology.edition` 写
  //    `en-edition`，而服务层的 etymKey 取裸词源号 ⇒ 页面**静默空白**，
  //    入库闸/写后回核/tsc 全绿。⇒ 这条断言站在**页面**上，不站在任何一侧。
  {
    word: '桜',
    name: '🔴 词源正文印出来了（数据层三道闸对「页面静默空白」是看不见的）',
    hit: (t) => (t.includes('From Old Japanese') ? null
      : '页面上没有词源正文 —— 库里有 40,270 行，键拼不上就是一个字都不印'),
  },
  {
    word: '食べる',
    name: '词源块不印「源头未给出」给我们没抽过的版（把没抽说成没写＝造假）',
    hit: (t, e: any) => {
      const eds: string[] = e.etymologyEditions ?? [];
      if (!eds.length) return '服务层没给「抽过哪些版」⇒ 组件无从闭嘴';
      // 日语只抽了英文版（日语版/中文版 dump 里 etymology_text 是 0 条）
      return eds.includes('en-edition') ? null : `抽过的版名对不上：${eds.join(',')}`;
    },
  },
  // 🔴 2026-11-24：`かみしも` 原来印了两遍 —— 同一串假名＋罗马字一行有 IPA、一行没有，
  //    服务层按 (假名, IPA, 声调) 去重，IPA 一空一有就都留下了。
  //    2026-12-16（用户定 1）：删掉「读音」标题，与其余九门一致；这里加反向断言锁住。
  //    判据只认**读音区**里的内容，不查整页（词源/例句里也可能出现这几个字）。
  {
    word: '上下',
    name: '🔴 读音区不再有「读音」标题、同一读音不重复印（かみしも 只出现一次）',
    hit: (_t, e: any, html: string) => {
      if (!Array.isArray(e.readings) || e.readings.length < 2) return '`上下` 没有多读音 ⇒ 这条检查空过了，换样本词';
      const m = html.match(/<section class="ja-readings">([\s\S]*?)<\/section>/);
      if (!m) return '页面没有读音区';
      if (/class="ja-readings-title"[^>]*>读音</.test(m[1])) return '读音区又有了「读音」标题';
      const n = (m[1].match(/class="ja-kana[^"]*"[^>]*>かみしも</g) ?? []).length;
      return n === 1 ? null
        : `かみしも 印了 ${n} 行（源数据里是 2 行、应并成 1 行）`;
    },
  },
  // 反方向：**同一串假名下 IPA 真的不同时，不许替源头合并。**
  // `あほくさい` 的两条是 aho-kusai / ahoːkusai（长音），合并就是改内容。
  {
    word: 'あほくさい',
    name: '🔴 同一假名下不同的 IPA 不合并（不替源头抹平读音差异）',
    hit: (_t, e: any, html: string) => {
      const m = html.match(/<section class="ja-readings">([\s\S]*?)<\/section>/);
      if (!m) return '页面没有读音区';
      const n = (m[1].match(/class="ja-kana[^"]*"[^>]*>あほくさい</g) ?? []).length;
      return n === 2 ? null : `あほくさい 印了 ${n} 行（两条不同 IPA 应都保留 = 2 行）`;
    },
  },
];

let red = 0;
const cache = new Map<string, any>();
for (const c of CHECKS) {
  let e = cache.get(c.word);
  if (e === undefined) { e = svc.getEntry(c.word); cache.set(c.word, e); }
  if (!e) { console.log(`   🔴 ${c.name}  —— 词条 ${c.word} 查不到`); red += 1; continue; }
  let html: string;
  try {
    html = render(e);
  } catch (err) {
    console.log(`   🔴 ${c.name}  —— 渲染抛异常：${(err as Error).message.slice(0, 80)}`);
    red += 1;
    continue;
  }
  const why = c.hit(visibleText(html), e, html);
  if (why) red += 1;
  console.log(`   ${why ? '🔴' : '✅'} ${c.word.padEnd(5)} ${c.name}${why ? `  —— ${why}` : ''}`);
}
// 2026-12-15（ja 美化）：词条级长关系列表给「全部 N」——默认（不展开）渲染时验。
// ⚠️ 主循环里 `__EXPAND_ALL__ = true` 会把全部目标一次印出来、rest=0 ⇒ 「全部 N」按钮消失；
//    这里临时切回默认模式再渲染一次，否则这条断言恒绿。
{
  const g = globalThis as { __EXPAND_ALL__?: boolean };
  const prev = g.__EXPAND_ALL__;
  g.__EXPAND_ALL__ = false;
  try {
    const e = svc.getEntry('昨日');
    const h = render(e);
    const ok = /class="rel-more rel-all"/.test(h) && /全部 \d+/.test(h);
    if (ok) console.log('   ✅ 昨日   🔴 词条级长关系列表有「全部 N」');
    else { red += 1; console.log('   🔴 昨日   词条级长关系列表没有「全部 N」'); }
    const e2 = svc.getEntry('門');
    const h2 = render(e2);
    const ok2 = /<section class="entry-section ja-formation"[^>]*>/.test(h2)
      && /class="rel-more rel-all"/.test(h2);
    if (ok2) console.log('   ✅ 門     🔴 构词区词条级长关系列表有「全部 N」');
    else { red += 1; console.log('   🔴 門     构词区词条级长关系列表没有「全部 N」'); }
    // 2026-12-15（ja 美化，照标准 §2）：读音区主音 + 2 条，其余「更多 (N)」。
    const e3 = svc.getEntry('上下');
    const h3 = render(e3);
    const nRows = (h3.match(/class="ja-reading"/g) || []).length;
    const ok3 = nRows === 3 && /class="phonetic-more-btn"[^>]*>更多 \(10\)/.test(h3);
    if (ok3) console.log('   ✅ 上下   🔴 读音默认 3 条 + 「更多 (10)」');
    else { red += 1; console.log(`   🔴 上下   读音折叠不对（渲染 ${nRows} 行，应为 3 行 + 更多 (10)）`); }
    const e4 = svc.getEntry('猫');
    const h4 = render(e4);
    const n4 = (h4.match(/class="ja-reading"/g) || []).length;
    if (!/phonetic-more-btn/.test(h4) && n4 === 2) console.log('   ✅ 猫     🔴 两条读音不折叠、不出「更多」');
    else { red += 1; console.log('   🔴 猫     两条读音不该折叠或不该出「更多」按钮'); }
    // 2026-12-18：同音词归词汇关系后，超长列表默认只露 8 条，其余可「全部 N」一次展开。
    const e5 = svc.getEntry('こうしょう');
    const h5 = render(e5);
    const rel5 = (h5.match(/<section class="entry-section ja-entry-relations"[^>]*>([\s\S]*?)<\/section>/) || [''])[0];
    const n5 = (rel5.match(/class="rel-item"/g) || []).length;
    const ok5 = /<span class="rel-kind">同音词<\/span>/.test(rel5)
      && n5 === 8 && /class="rel-more rel-all"/.test(rel5) && /全部 50/.test(rel5);
    if (ok5) console.log('   ✅ こうしょう 🔴 同音词默认 8 条 + 「全部 50」');
    else { red += 1; console.log(`   🔴 こうしょう  同音词折叠不对（渲染 ${n5} 条，应为 8 条 + 全部 50）`); }
  } finally {
    g.__EXPAND_ALL__ = prev;
  }
}
// 日语活用形分组：全值域标签都必须落进六组之一；关键歧义标签逐条核对。
{
  const cases: Array<[string, string]> = [
    ['未完成体', '基本活用形'],
    ['未完成体否定', '否定'],
    ['未完成体敬体', '敬体 / 语体'],
    ['完了过去连用形', '时 / 体'],
    ['完成体', '时 / 体'],
    ['可作被动未完成体尊敬语', '语态 / 敬语'],
    ['连体形体言化', '体言化'],
    ['文語连用形', '文语（古典）'],
    ['文語过去', '文语（古典）'],
    ['文語否定', '文语（古典）'],
    ['文語未然形', '文语（古典）'],
  ];
  const badCase = cases.filter(([l, g]) => jaInflGroup(l) !== g);
  const labs = (db.prepare('SELECT DISTINCT label_zh AS v FROM inflection').all() as Array<{ v: string }>).map((r) => r.v);
  const bad = labs.filter((l) => !JA_INFL_GROUP_ORDER.includes(jaInflGroup(l) as never));
  if (badCase.length || bad.length) {
    red += 1;
    console.log(`   🔴 活用形分组有误（七组）：${badCase.map(([l]) => l).join('、')}${bad.length ? ` / 值域外 ${bad.join('、')}` : ''}`);
  } else console.log(`   ✅ 活用形分组全值域 ${labs.length} 个标签都落七组之一`);
}
// B31：例句标签**全值域**查漏（不靠抽到哪页）—— 库里出现的每个键都要有中文名
{
  const keys = new Set(((svc as any).db.prepare('SELECT DISTINCT tags FROM example WHERE tags IS NOT NULL').all() as Array<{ tags: string }>)
    .flatMap((r) => r.tags.split('|')));
  const nolab = [...keys].filter((k) => !JA_EXAMPLE_TAG_LABELS[k]);
  if (nolab.length) { red += 1; console.log(`   🔴 例句标签值域里有键没有中文名（全库）：${nolab.join('、')}`); }
  else console.log(`   ✅ 例句标签全值域 ${keys.size} 个键都有中文名（B31）`);
}
console.log(red ? `\n🔴 ${red} 条不合格` : '\n✅ 日语展示层契约全部通过');
process.exit(red ? 1 : 0);
