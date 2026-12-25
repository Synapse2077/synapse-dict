// ============================================================================
// 韩语专属映射表。2026-09-25（阶段 9）。
//
// ═══ 🔴🔴 这个文件的词性表我**写错过一次，而且自己的注释里就写着这个坑** ═══
// 第一版把 26 个**长码**（`noun` / `verb` / `character` / `particle` …）全写了一遍，
// 理由写在原注释里：「全局表用短码，ko 库里存的是长码，直接接全局表徽标全空」。
// 🔴 那句话是对的 —— **但它说的是 `entry.pos_raw` 那一列，而展示层读的是 `entry.pos`。**
//    实测三列三套值域：
//      `entry.pos`      短码（`n` `v` `hanja` `suf` `syl` `prov` `part`）← **展示层读这个**
//      `entry.pos_raw`  长码（`noun` `verb` `character` `suffix` …）    ← 源头原词
//      `dict.pos`       长码 ＋ 斜杠合并（`noun/unknown`）
//    ⇒ 一张按长码写的表接在读短码的地方上，**每一个徽标照样是空的**，
//      而我写的那道覆盖闸查的也是 `pos_raw` —— **闸对准了展示层不读的那一列，报全绿**。
//    `[[correct-steps-can-compose-a-hole]]`：每步都对、跨步假设失效；
//    ⇒ `ko/tests/test_display_labels.py` 已改成查 `entry.pos`（**读者口径**）。
//
// ═══ ⚠️ 覆盖层只放**确实不一样的** ═══
// 照 `[[dict-labels-package]]` 与 ja 的做法：一样的一律走全局 `POS_LABELS`，
// 这个包不是"把所有标签抄一遍"的地方。实测 ko 的 26 个短码里，
// **全局表已经给对了 20 个**，真正要覆盖的只有下面 6 个。
// ⚠️ 而更危险的是**错误的修法**：发现徽标空了顺手加个 `|| raw` 兜底 ——
//    页面上就会印出 `hanja` `syl` 这种英文原码，看着像内容。
//    `[[it-display-layer-stage8]]`：**兜底越体面，缺陷越难发现。**
// ============================================================================

/**
 * 词性覆盖层：韩语与全局 `POS_LABELS` **不同的那些**。查不到就落回全局表。
 * 🔴 **键是 `entry.pos` 的短码**（展示层读的那一列），不是 `pos_raw` 的长码。
 *
 * ⚠️ 返回 `''` 与返回 `undefined` 是两件事：
 *   `''`        ＝ **有意不印**（`unknown`）—— 调用方要把它与 undefined 分开处理
 *   `undefined` ＝ 本层没有意见 ⇒ 落回 `POS_LABELS`
 */
export const KO_POS_LABELS: Record<string, string> = {
  // ── ① 全局表**根本没有**这三个码（实测 `POS_LABELS[code] === undefined`）──
  hanja: '汉字',        // 10,172 条。单个汉字的条目（`犬` → `견` 的汉字形）。
  //                       ⚠️ 与 ja 的 `kanji` 同形而**术语不同**，不共用一行
  syl: '谚文音节',      //    377 条。`주` 这种音节条目，内容是它对应的汉字音
  counter: '量词',      //     95 条。단위 명사（`명`/`마리`/`송이`）

  // ── ② 全局表有、但**韩语里指的不是同一个东西**，必须覆盖 ──
  // 🔴 全局表写「小品词」—— 那是意语的 `sì`/`no`。韩语的 조사 是**助词**
  //    （`은/는/이/가/을/를`），是韩语形态的核心成分。与 ja 覆盖 `part` 同一个理由：
  //    改全局表会让意语跟着变。
  part: '助词',
  // 🔴 全局表写「限定词」。韩语的 관형사（`이`/`그`/`저`/`새`）是**冠形词** ——
  //    它不活用、只作定语，与印欧语的限定词不是一个词类。
  det: '冠形词',

  // ── ③ 全局表写「未标注」，ko 有意印成**什么都不印** ──
  // 🔴 实测 `entry.pos` 里 `unknown` 占 **191,180 / 335,398（57%）**。
  //    那是跨版收词（阶段 4a / K13）带来的：中文版与韩文版很多条目不标词性。
  //    在 57% 的词条页上挂一个「未标注」徽标，读者一条信息都拿不到，只剩噪声；
  //    **没有徽标本身就读作「源头没给词性」**。
  // ⚠️ 但绝不能印成「未知」/「词性不明」—— 那是把「我们没拿到」说成
  //    「这个词词性不明」，`[[dont-say-source-lacks-what-we-skipped]]`：
  //    两件事要在结构上分开。⇒ 只在这里留白，**不在别处替源头补**。
  unknown: '',
};

/**
 * 韩语的词性名。**本层没有意见就返回 `undefined`**，由调用方落回 `POS_LABELS`
 * （与 `jaPosLabel` 同一个契约）。`unknown` 返回 `''` —— 有意不印。
 */
export function koPosLabel(code: string | null | undefined): string | undefined {
  if (!code) return undefined;
  return KO_POS_LABELS[code];
}

/**
 * 语义关系名。🔴 **值域照 `sense_relation.kind` 实测的 21 个写**。
 *
 * 🔴🔴 这张表我**写错过一次，而且是照着我以为有的写**：第一版只有 14 个，
 *   因为我抄的是前面一次 `LIMIT 12` 的查询输出，没回头重新量值域。
 *   当场是**覆盖闸**（表 vs 库里 `SELECT DISTINCT kind`）逮到的，缺 7 个：
 *   counter / descendant / dialectal / holonym / hypernym / hyponym / meronym。
 *   ⇒ `[[expectation-must-be-declared]]`：期望值要**独立声明**，不能从手边
 *     恰好有的那份输出推 —— 而那份输出恰恰是被 `LIMIT` 截断过的。
 *
 * ⚠️ 其中四个是 ko 特有、别门没有的，而且**它们的语义是数据层定死的**，
 *   展示层不许改口径（`[[dict-framework-doc]]`：错比缺更伤权威）：
 *     hanja_spelling  这个谚文词的**汉字表记**（`환면상송` → `換面相訟`）
 *     hanja_form_of   这个汉字条目是哪个谚文词的汉字形
 *     hangeul         这个汉字条目对应的**谚文**读法
 *     alt_hanja       同一个词的**另一种**汉字写法
 * 🔴 `alternative` 不能印成「方言」：南北差异走的是 `alternative` ＋ 变体标签，
 *   数据层**有意不把它断言成 dialectal**（阶段 6b 的决定）。
 */
export const KO_RELATION_LABELS: Record<string, string> = {
  synonym: '近义词',
  antonym: '反义词',
  derived: '派生词',
  related: '相关词',
  coordinate_term: '同类词',
  alt_of: '异体',
  alternative: '异形',        // ⚠️ 不是「方言」—— 见上
  proverb: '谚语',
  abbreviation: '缩略形',
  sound_variant: '语音变体',

  // ── 上下位/整体部分（覆盖闸补的 7 个里的 4 个）──
  hypernym: '上位词',
  hyponym: '下位词',
  holonym: '整体词',
  meronym: '部分词',
  // 🔴 `counter` 在**两张表里各有一个**，意思不同，别合并：
  //    `KO_POS_LABELS.counter` ＝ 这个词**是**量词（단위 명사）
  //    这里的 `counter`        ＝ 这个词**配用**哪个量词（사람 → 명）
  //    `[[criteria-from-meaning-not-form]]`：同一个码在两个位置是两件事。
  counter: '配用量词',
  descendant: '后代词',       // 别的语言从这个词借过去的形
  // 🔴 `dialectal` 实测 75 条，其中 kind 判错的占多数（K19）——
  //    标签照它**声称**的意思写，纠错在数据层做，不在展示层改口径。
  dialectal: '方言形',

  // ── 汉字那一族（ko 特有）──
  // 🔴🔴 这两个的 `target` 是**注不是词**（`換面相訟` 这种多字汉字串我们没有词头，
  //    51,254 条里 43,547 条在 `dict` 里查不到）⇒ 展示层**印文本、不做链接**。
  //    把它们当链接渲染就会造出 4 万个"点了是空白页"，而那不是缺陷，
  //    是**汉字表记本来就不是一个可查的词条**。
  hanja_spelling: '汉字表记',
  alt_hanja: '另一种汉字写法',
  // 下面两个反过来：目标是真词，可以链接
  hanja_form_of: '汉字形',
  hangeul: '谚文读法',
};

/**
 * 关系边的 `tags`（源头给的标签数组）里**值得印给读者**的那些。2026-09-27（K33）。
 *
 * 🔴🔴 为什么非印不可：`여자 → 녀자`、`수박 겉 핥기 → 수박 껍질만 핥는다` 这些边
 *   在页面上都只是「异形」，而它们真正的信息是**这是朝鲜（문화어）的说法** ——
 *   对韩汉词典的读者，南北差异是这一格的全部价值。数据里 61 条一直存着
 *   （`variety-kp` 31 ／ `North-Korea` 33），**而展示层从来没读过这一列**。
 *   2026-09-27 拿 K33 的五条新边去渲染时才看见（⭐ 又一次：**逮到的方式只有一个，
 *   把数据渲染出来读**）。两家外审也都点名说这个区分不许丢。
 *
 * 🔴 这张表与 `KO_RELATION_TAG_SKIP` **合起来必须覆盖全部值域**（覆盖闸盯着）。
 *   「白名单」式的表会静默漏掉源头下一版多给的码；显式跳过集才逮得住漂移。
 */
export const KO_RELATION_TAG_LABELS: Record<string, string> = {
  // ── 地域/变体：ko 这一层最有价值的标签 ──
  'variety-kp': '朝鲜', 'North-Korea': '朝鲜',
  'variety-kr': '韩国', 'South-Korea': '韩国',
  Yanbian: '延边', China: '中国朝鲜语', Russia: '中亚高丽语',
  Gyeongsang: '庆尚', Jeolla: '全罗', Hamgyong: '咸镜', Gangwon: '江原',
  Yukjin: '六镇', Seoul: '首尔',
  Northern: '北部', Southern: '南部', Eastern: '东部', Southeastern: '东南部',

  // ── 规范判断：读者最需要知道「这个写法能不能用」 ──
  nonstandard: '非规范', misspelling: '误写', proscribed: '不推荐',

  // ── 语体/年代 ──
  archaic: '古旧', obsolete: '已废', dated: '过时', literary: '书面',
  colloquial: '口语', slang: '俚语', Internet: '网络语',
  honorific: '敬语', impolite: '非敬语', informal: '非格式体',
  vulgar: '粗俗', derogatory: '贬义', offensive: '冒犯',
  endearing: '爱称', humorous: '戏谐', poetic: '诗语',

  // ── 频度 ──
  common: '常见', uncommon: '少见', rare: '罕用',

  // 🔴 韩语的**语感对立**（어감）—— 强弱/大小/送气是这门语言里的真区别，
  //    `따듯하다`／`따뜻하다` 的差别就靠这一格说清。别当成"程度副词"删掉。
  strong: '语感强', weak: '语感弱', big: '语感大', small: '语感小',
  aspirated: '送气',

  // ── 构形 ──
  contraction: '缩合形', clipping: '截短形', 'short-form': '简略形',
  initialism: '首字母缩写', allomorph: '同位变体', 'before-vowel': '元音前',
  passive: '被动', active: '主动', causative: '使动', future: '将来',
  'hanja-native': '汉字·固有混合',
};

/**
 * 有意**不印**的 tags，一格一个理由。🔴 这不是"剩下的"，是逐个判过的 ——
 * `[[residual-bucket-is-not-evidence]]`：写成"其他"就没人知道里面有什么。
 */
export const KO_RELATION_TAG_SKIP: Record<string, string> = {
  // 与 kind 本身重复：印出来就是「异形 异形 녀자」
  hangeul: '与 kind `hangeul` 重复', alternative: '与 kind `alternative` 重复',
  counter: '与 kind `counter` 重复', dialectal: '与 kind `dialectal` 重复',
  abbreviation: '与 kind `abbreviation` 重复',
  variant: '与 kind `alternative`/`alt_of` 重复，且比它们更含糊',
  compound: '与 kind `derived` 重复', root: '结构标注，不是给读者的信息',
  spelling: '单独出现时没有信息（"拼写"是什么拼写？）',
  // 只在组合里有意义，单独印会误导
  Early: '只与 `Modern` 组合成「早期近代韩语」；单独印成"早期"是错的',
  Modern: '同上（80 条里两者总是同时出现）',
  'Early-Modern-Korean': '同上，且它已经是那个组合的完整写法（1 条）',
  // 模糊限定词：印出来读者不知道限定的是什么
  especially: '模糊限定（"尤指"什么？源头把范围写在别处）',
  sometimes: '模糊限定', US: '语境不明（2 条，无法判断指在美韩语还是美式英语借词）',
};

export function koRelationTagLabels(tagsJson: string | null): string[] {
  if (!tagsJson) return [];
  let arr: unknown;
  try { arr = JSON.parse(tagsJson); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const t of arr) {
    const label = KO_RELATION_TAG_LABELS[String(t)];
    // 认不出的码**不印** —— 印原码就是把英文漏到页面上（契约闸盯着这一条）。
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}

export function koRelationLabel(kind: string): string | undefined {
  return KO_RELATION_LABELS[kind];
}

/** 关系组显示顺序（2026-12-16，ko 统一美化，照 DISPLAY_STANDARD §7.2 / ja）：
 *  synonym→antonym→hypernym→hyponym→holonym→meronym→coordinate_term 固定在前，
 *  ko 特有的派生/相关/异形等在後，认不出的排最后。 */
export const KO_RELATION_ORDER: Record<string, number> = {
  synonym: 0, antonym: 1,
  hypernym: 2, hyponym: 3,
  holonym: 4, meronym: 5, coordinate_term: 6,
  derived: 7, related: 8,
  alternative: 9, abbreviation: 10, sound_variant: 11,
  hanja_form_of: 12, hangeul: 13, alt_of: 14,
  descendant: 15, dialectal: 16, proverb: 17, counter: 18,
};

export function koRelationRank(kind: string): number {
  return KO_RELATION_ORDER[kind] ?? 99;
}

/**
 * 这一类关系的 target 是**注**还是**词**。🔴 决定展示层印不印成链接。
 * 见 `KO_RELATION_LABELS` 里汉字族那两条的理由。
 */
export const KO_ANNOTATION_KINDS = new Set(['hanja_spelling', 'alt_hanja']);

/**
 * 活用类。🔴 **保留韩语术语原词并加中文解释** ——
 * `ㅂ불규칙` 这种名字本身就是韩语学习者要认的东西，译没了反而帮倒忙；
 * 只给中文又对不上任何教材。⇒ 两个都给，展示层决定怎么排。
 */
export const KO_CONJ_CLASS_LABELS: Record<string, string> = {
  규칙: '规则活用',
  여불규칙: '여 不规则',
  ㅂ불규칙: 'ㅂ 不规则',
  ㄷ불규칙: 'ㄷ 不规则',
  ㅅ불규칙: 'ㅅ 不规则',
  ㅎ불규칙: 'ㅎ 不规则',
  르불규칙: '르 不规则',
  러불규칙: '러 不规则',
  ㄹ탈락: 'ㄹ 脱落',
  으탈락: '으 脱落',
};

/**
 * K17（2026-11-02）：**会因词义而不同**的活用类。同一个词形有几个同形词时，`conj_class_src='forms'` 是把几个词条的
 * 活用形**混在一起反推**的 ⇒ 只要其中一个不规则，全都判成不规则：`걷다`「走」ㄷ不规则／「卷起」规则，
 * `묻다`「问」／「埋」，`굽다`「烤」／「弯」，`이르다`「到达」러不规则／「告诉」르不规则。
 * ⚠️ **只列这 6 类**：여불규칙（凡 -하다）／ㄹ탈락（词干末 ㄹ）／으탈락（词干末 ㅡ）由**发音**决定，同形词必然一样，
 *    列进来就是把对的也标成可疑。2026-11-02 实测：按此判据 22 个词形／54 个词条（账上原写 33／76 是没排除那三类的数）。
 * 源头没给义项级活用类 ⇒ 不猜是哪个词义，只如实标注（不许放宽判据让这批消失）。
 */
export const KO_CONJ_MEANING_DEPENDENT: ReadonlySet<string> = new Set([
  'ㄷ불규칙', 'ㅂ불규칙', 'ㅅ불규칙', '르불규칙', '러불규칙', 'ㅎ불규칙',
]);

/** K17：这个词形的活用类**可能只适用于其中某个同形词**（多个词条 ＋ 按活用形反推 ＋ 会因词义而不同的类）。 */
export function koConjMeaningDependent(entries: ReadonlyArray<{ conjClass: string | null; conjClassSrc: string | null }>): boolean {
  const withConj = entries.filter((e) => e.conjClass);
  return withConj.length > 1
    && withConj.some((e) => e.conjClassSrc === 'forms' && KO_CONJ_MEANING_DEPENDENT.has(e.conjClass as string));
}

/** K28（2026-11-02）：汉字表记里混着谚文（`鸚鵡새`／`到着하다`，33,968 条）。这是韩语标注半汉字词的**正规写法**
 *  （汉字词素写汉字、固有词素保留谚文），不是错 —— 错的是把它当成纯汉字印。判据交给 Unicode 文字属性，不手抄码位。 */
export function koHanjaIsMixed(hanja: string): boolean {
  return /\p{Script=Hangul}/u.test(hanja);
}

/**
 * 活用类是怎么来的。🔴 **读者有权知道哪一格是源头给的、哪一格是我们算的。**
 * 把两者印成一样就是拿生成物冒充源头。
 */
/** 2026-12-25（用户定）：活用类徽标的悬停提示 = 该类别的规则说明（不是来源注）。 */
export const KO_CONJ_RULE_NOTES: Record<string, string> = {
  'ㄷ불규칙': '遇到元音开头词尾时 ㄷ→ㄹ',
  'ㅂ불규칙': '遇到元音开头词尾时 ㅂ→우（돕다/곱다 为 오）',
  'ㅅ불규칙': '元音前 ㅅ 脱落',
  'ㅎ불규칙': '词干末 ㅎ 脱落/变化（多作 애/에）',
  '르불규칙': '르→ㄹㄹ',
  '러불규칙': '词干不变＋러',
  'ㄹ탈락': 'ㄴ/ㅅ/ㅂ 等开头词尾前 ㄹ 脱落',
  '으탈락': '元音前 ㅡ 脱落',
  '여불규칙': '하다→해',
};

export const KO_CONJ_SRC_LABELS: Record<string, string> = {
  forms: '据源头活用表推定',
  suffix: '据构词后缀推定',
};

/**
 * 音标记法 → 定界符。🔴 韩语 98.6% 是**窄式**（带音变的实际音值），
 * 印成 `/…/` 是错的；`bare` ＝源头没说记法，**不许替源头猜**，裸印。
 */
export function koIpaWrap(ipa: string, notation: string): string {
  if (notation === 'narrow') return `[${ipa}]`;
  if (notation === 'phonemic') return `/${ipa}/`;
  return ipa;
}

/** 读音来源。`g2p` 要如实说明是**我们按标准发音法算的**，不是源头给的。 */
export const KO_PRON_SRC_NOTE: Record<string, string> = {
  g2p: '依《표준발음법》规则生成',
};

/**
 * 词源段的来源标注（2026-10-27，K36①）。页尾「其余词源」区里中文版与英文版的词源会并排出现，
 * **不标来源就像同一个词有两个来历** —— 它们是两部词典各自的说法（照 vi 的 `VI_EDITION_LABELS`）。
 */
export const KO_EDITION_LABELS: Record<string, string> = {
  // 2026-11-03：「中文版」→「中文维基词典」—— 「版」没说是哪部书的版，读者会当成某本书的中文版（ru 那边是「维基」被读成维基百科）
  'zh-edition-trad': '中文维基词典',
  'zh-edition-simp': '中文维基词典',
  'en-edition': '英文维基词典',
  'ko-edition': '韩文维基词典',
  // 日文版只印中文译文（原文是日语，三语方针不印）⇒ 标签要说清这段是**译过来的**，别和源头白送的中文版混。
  'ja-edition': '日文维基词典·中译',
};

/** 义项标签（`sense_tag`，2026-12-25 照 ja）。五桶分开；能复用全局表的复用，
 * 只放韩语特有或全局表缺的。值域由 `ko/pipeline/build_sense_tags.py` 决定，
 * `ko/tests/test_display_labels.py` 盯着。 */
export const KO_REGISTER_LABELS: Record<string, string> = {
  honorific: '敬语', humble: '谦让语', polite: '敬体', formal: '格式体',
  informal: '非格式体', impolite: '非敬语', nonstandard: '非规范',
};

export const KO_TOPIC_LABELS: Record<string, string> = {
  'Korean-medicine': '韩医学', 'Neo-Confucianism': '性理学',
  Twitter: '推特', acupuncture: '针灸', animals: '动物', canoeing: '皮划艇',
  'earth-science': '地球科学', 'field-hockey': '曲棍球', go: '围棋',
  'international-law': '国际法', 'internet-meme': '网络迷因', lesbian: '女同性恋',
  machinery: '机械', 'personal-name': '人名', shooting: '射击',
  'table-tennis': '乒乓球', taekwondo: '跆拳道', theatre: '戏剧',
  badminton: '羽毛球',
};

export const KO_REGION_LABELS: Record<string, string> = {
  Busan: '釜山', Canada: '加拿大', China: '中国朝鲜语', Chungcheong: '忠清',
  Dandong: '丹东', Eastern: '东部', Gangwon: '江原', Gyeongsang: '庆尚',
  Hamgyong: '咸镜', Harbin: '哈尔滨', Japan: '在日朝鲜语', Jeju: '济州',
  Jeolla: '全罗', 'Koryo-mar': '中亚高丽语', North: '北部', 'North-Korea': '朝鲜',
  Northern: '北部', Ontario: '安大略', Russia: '中亚高丽语', Seoul: '首尔',
  Shenyang: '沈阳', South: '南部', 'South-Korea': '韩国', 'South-Korean': '韩国',
  Southeastern: '东南部', Southern: '南部', Southwestern: '西南部',
  Taiwan: '台湾', UK: '英国', US: '美国', Ulsan: '蔚山', Yanbian: '延边',
  Yukjin: '六镇', Yukon: '育空', dialectal: '方言',
};

export const KO_GRAMMAR_LABELS: Record<string, string> = {
  abbreviation: '缩略', ablative: '夺格', accusative: '宾格', active: '主动',
  adjectival: '形容词性', adjective: '形容词', adnominal: '冠形',
  adverb: '副词', adverbial: '状语', ambitransitive: '自他动词',
  article: '冠词', attributive: '冠形形', auxiliary: '助动词',
  causative: '使动', collective: '集合', comparative: '比较级',
  continuative: '接续', contraction: '缩合形', copulative: '系词',
  counter: '量词', dative: '与格', defective: '缺形', definite: '限定',
  demonstrative: '指示词', dependent: '依存', determiner: '限定词',
  diminutive: '指小', ergative: '作格', feminine: '阴性',
  'first-person': '第一人称', frequentative: '反复', future: '将来',
  'gender-neutral': '中性', gerund: '动名词', imperative: '命令',
  imperfect: '未完成', 'in-compounds': '复合词中', 'in-plural': '复数用',
  infinitive: '不定式', initialism: '首字母缩写', interjection: '感叹词',
  interrogative: '疑问', intransitive: '自动词', irregular: '不规则',
  letter: '字母', masculine: '阳性', morpheme: '构词成分', negative: '否定',
  nominative: '主格', noun: '名词', numeral: '数词', ordinal: '序数',
  participle: '分词', particle: '助词', passive: '被动', past: '过去',
  perfect: '完成', phrasal: '短语', place: '地名', plural: '复数',
  positive: '肯定', potential: '可能', present: '现在', pronoun: '代词',
  reflexive: '反身', 'second-person': '第二人称', singular: '单数',
  suffix: '后缀', superlative: '最高级', surname: '姓氏',
  'term-of-address': '称呼语', 'third-person': '第三人称', transitive: '他动词',
  verb: '动词', 'with-negation': '带否定', affirmative: '肯定',
  'proper-noun': '专有名词',
};

export const KO_USAGE_LABELS: Record<string, string> = {
  broadly: '广义', emphatic: '强调', figuratively: '转义',
  'four-character-idiom': '四字成语', ideophonic: '拟态词', idiomatic: '惯用',
  literally: '字面', metaphoric: '比喻', metonymically: '转喻',
  onomatopoeic: '拟声词', specific: '具体义',
};

/** 例句标签（B31，2026-11-07）：`example.tags` 的受控值域（`ko/pipeline/criteria.EXAMPLE_TAG_ORDER`）。
 *  敬语体系沿用义项层 `KO_REGISTER_LABELS` 的叫法（honorific 敬语／informal 非格式体），补 polite 敬体／formal 格式体。
 *  其余用字随 B32（两字），与 ru／fr／en 同键同名。⚠️ 键没映射就不印 —— 值域覆盖闸（`test_display_labels`）查漏。 */
export const KO_EXAMPLE_TAG_LABELS: Record<string, string> = {
  collocation: '搭配', proverb: '谚语', idiom: '习语',
  honorific: '敬语', polite: '敬体', formal: '格式体', informal: '非格式体',
  colloquial: '口语', slang: '俚语', literary: '书面', poetic: '诗歌', vulgar: '粗俗',
};

// ══════════════════════════════════════════════════════════════════════════
// 活用表按语体分组（2026-12-23，ko 美化 C）
//
// 63 种 `label_zh` 全部是「语体 + 尊敬 → 时制 → 式」的固定拼接
// （`ko/pipeline/infl_tags.LABEL_ZH` 按声明顺序拼），所以展示层可以**确定性地拆开**，
// 不用再给 63 个标签各写一条分组。
// ══════════════════════════════════════════════════════════════════════════

/** 语体分组顺序。`无标记`＝源头没标语体/尊敬（不定、顺序、名词形…）。 */
export const KO_INFL_STYLE_ORDER = (
  ['无标记', '非格式体', '非格式体尊敬', '格式体', '格式体尊敬', '其他'] as const
);
export type KoInflStyle = (typeof KO_INFL_STYLE_ORDER)[number];

/** 式（语气）顺序：陈述→疑问→命令→共动→…→名词形→冠形→不定→顺序→活用。
 *  照韩语语法书/活用表的常规次序；认不出的排最后（`其他`）。 */
export const KO_INFL_MOOD_ORDER = (
  ['陈述', '疑问', '命令', '共动', '断定', '条件', '使动', '对比', '连接', '意图',
    '名词形', '冠形', '不定', '顺序', '活用'] as const
);

/** 时制顺序：**无时制在前**（名词形 / 过去名词形 时，`名词形` 应排在 `过去 名词形` 前），
 *  然后 非过去 → 现在 → 过去 → 将来。 */
const KO_INFL_TENSE_ORDER = ['非过去', '现在', '过去', '将来'] as const;
const KO_INFL_STYLES = ['非格式体尊敬', '格式体尊敬', '非格式体', '格式体'];
const KO_INFL_TENSES = ['非过去', '过去', '现在', '将来'];
const KO_INFL_MOODS = new Set<string>(KO_INFL_MOOD_ORDER);

export type KoInflParts = {
  /** 语体（类别列）；`无标记`＝源头没标语体/尊敬。 */
  style: KoInflStyle;
  /** 时制：非过去 / 现在 / 过去 / 将来 / ''（没标）。 */
  tense: string;
  /** 式（语气）：陈述 / 疑问 / … / ''（标签里没有式的那几种：非格式体尊敬、格式体尊敬）。 */
  mood: string;
  /** 活用形列的展示文字：`[tense, mood].join(' ')`，都空时 `—`；认不出的标签原样印。 */
  display: string;
};

/** 拆一条活用标签。例：`非格式体尊敬非过去陈述` → style 非格式体尊敬 / tense 非过去 / mood 陈述 /
 *  display `非过去 陈述`。⚠️ 前缀必须**长的先试**（`非格式体尊敬` 先于 `非格式体`；
 *  `非过去` 先于 `过去`），否则 `非格式体尊敬…` 会被拆成 `非格式体` + `尊敬…`。 */
export function koInflParts(label: string): KoInflParts {
  let rest = label;
  let style = '';
  for (const s of KO_INFL_STYLES) {
    if (rest.startsWith(s)) { style = s; rest = rest.slice(s.length); break; }
  }
  let tense = '';
  for (const t of KO_INFL_TENSES) {
    if (rest.startsWith(t)) { tense = t; rest = rest.slice(t.length); break; }
  }
  const mood = rest;
  // 认不出的形状（不是已知的 语体/时制/式 拼接）⇒ 整条退回原标签，不拆出一个假维度。
  if (mood && !KO_INFL_MOODS.has(mood)) {
    return { style: '其他', tense: '', mood: '', display: label };
  }
  return {
    style: (style || '无标记') as KoInflStyle,
    tense, mood,
    display: [tense, mood].filter(Boolean).join(' ') || '—',
  };
}

/** 组内排序：语体 → 式 → 时制（无时制在前）→ 原标签。 */
export function koInflSortKey(label: string): [number, number, number, string] {
  const p = koInflParts(label);
  const si = KO_INFL_STYLE_ORDER.indexOf(p.style);
  const mi = p.mood ? (KO_INFL_MOOD_ORDER as readonly string[]).indexOf(p.mood) : -1;
  const ti = p.tense ? (KO_INFL_TENSE_ORDER as readonly string[]).indexOf(p.tense) : -1;
  return [si < 0 ? 99 : si, mi < 0 ? 99 : mi, ti < 0 ? -1 : ti, label];
}


/** 从音训里拆出「训」：`고양이 묘` → `고양이`（最后一个空白段是读音音节）。
 *  拆不出（没有空格 / 末段不是单音节）就返回 null —— 展示层不编造。 */
export function koEumhunHun(eumhun: string | null | undefined): string | null {
  const parts = (eumhun ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return null;
  if (!/^[가-힣]$/.test(parts[parts.length - 1])) return null;
  const hun = parts.slice(0, -1).join(' ');
  return hun || null;
}
