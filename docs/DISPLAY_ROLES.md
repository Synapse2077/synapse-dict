# 展示层角色表（DISPLAY_ROLES）— 2026-12-04

> **规则以 `docs/DISPLAY_STANDARD.md` 为准（2026-12-10 建）。**
> 本文只记「角色 → 共享组件/类名」的清单；下面各表的「现状」可能滞后，
> 新语言接入时按标准 §11 的清单做，不要拿这张表的现状当规格。

> 用户 2026-12-04 定：除每门语言特有的东西外，展示层应有一套**顶层样式与共享组件**。
> 本文是施工图：先定义「角色」（语义与视觉职责），再按角色收敛组件与样式。
> 不是在现有视图上做一次性大重构；十门美化完成前，只增不改。

## 原则

1. **角色优先**：先问「这块在页面上承担什么角色」，再问「哪门语言」。
2. **一个角色一套类名 + 一个共享组件**；语言差异走 props / 槽位，不另起一套。
3. **语言特有部分白名单**：只有白名单里的东西允许语言专属类名（`es-*` / `ja-*` …）。
4. 每收敛一个角色，配一道**角色级契约闸**，不按语言各写一条。

## 角色表

### A. 词头与发音

| # | 角色 | 语义 | 共享类名 | 共享组件 | 现状 |
|---|---|---|---|---|---|
| A1 | 词头 | 词条标题、吸顶 | `.entry-detail` `.entry-header` `.entry-word` | 各门视图根 | 结构一致，未抽组件 |
| A2 | 音标行 | 音位/窄式、地区、喇叭、更多读音 | `.phonetic-row` `.phonetic-btn` `.phonetic-label` `.phonetic-value` `.phonetic-sep` `.phonetic-more-*` | 各门内联（es/en 有 `playAccent`） | 样式已统一；逻辑各门有差异（口音/地区策略） |
| A3 | 真人录音 | Commons 录音、死链回退 TTS | `.audio-chip*` | `HumanAudioRow` / `AudioChipButton` | 已共享（es/it/fr/pt/en/de） |
| A4 | 词头徽标 | CEFR、性别/冠词、变位类、及物性、代动词… | `.entry-meta-row` `.entry-badges` `.badge` | 五门各写一遍 | **样式已统一**（2026-12-04：11.5px/透明底/灰边）；组件未抽 |
| A5 | 同形词 | 仅大小写不同的另一词条 | `.homograph*` | es 内联 | es 暂时隐藏（B37），en 无 |

### B. 释义区

| # | 角色 | 语义 | 共享类名 | 共享组件 | 现状 |
|---|---|---|---|---|---|
| B1 | 释义区块骨架 | 标题、条数、开关 | `.entry-section` `.section-count` `.examples-toggle` | `ExamplesToggle` | 类名共享；各门视图各写一遍 |
| B2 | 词性分组 | 名词/动词…分组标题 | `.pos-group` `.pos-group-label` | — | 类名共享 |
| B3 | 义项行 | 一条义项：中文、副行、原文 | `.sense-list` `.sense-item` `.sense-zh` `.sense-detail` | 各门内联 | 类名共享 |
| B4 | 义项徽标 | 性别、学科、地区、语域、数、语法、用法 | `.sense-chips` `.sense-chip`（es/it/ja…）或 `.sense-chips .badge`（en） | `SenseChips` / `ItSenseChips` / … | **两套实现**；颜色/尺寸 2026-12-04 已对齐 |
| B5 | 源语言释义 | 英文/本语言原文行 + 语种徽标 | `.sense-src` `.sense-src-lang` | `ClampText` | 已共享（ClampText） |
| B6 | 义项关系 | 近义/反义/派生… | `.rel-row` `.rel-kind` `.rel-item` `.rel-link` `.rel-more` | `RelationRow` / `RelationTargets` / `RelationGroups` | 主要共享；it/pt/ja/ko/ru 有变体 |
| B7 | 义项例句 | 例句、译文、出处、标签 | `.sense-example` `.ex-*` `.ex-ref` | `ExamplesToggle` / `CollapsibleExamples` | 共享 |
| B8 | 词源 | 词源正文、分支符 | `.etym-group` `.etym-*` | `EtymBlock` / `EtymologyNote` / `OrphanEtym` | 共享 |

### C. 词形

| # | 角色 | 语义 | 共享类名 | 共享组件 | 现状 |
|---|---|---|---|---|---|
| C1 | 词形板块 | 逆向「所属词条/变位形式」+ 正向「词形变化」 | `.entry-forms` `.form-row` `.exchange-list` `.exchange-item` `.exchange-label` | `WordFormsSection` | en/es/it/fr/pt/de 已接入（2026-12-10 de 收口） |
| C2 | 变位/活用/变格表 | 完整形式表 | `.infl-notes` / 各门表格类 | `CollapsibleSenses` / `JaKanjiReadings` / `RuCaseTable`… | 语言特有，保留独立槽位 |

### D. 搭配

| # | 角色 | 语义 | 共享类名 | 共享组件 | 现状 |
|---|---|---|---|---|---|
| D1 | 搭配列表 | 短语 + 中文 | `.colloc-list` `.colloc-item` `.colloc-text` `.colloc-zh` `.colloc-flow` | `CollocationSection` | 已共享（en/es/it/fr/pt/de） |
| D2 | 搭配详情页 | 独立搭配页 | 复用 `.entry-detail` 等 | `CollocationView` | 已共享（es/it/fr/pt/de） |

### E. 词条级

| # | 角色 | 语义 | 共享类名 | 共享组件 | 现状 |
|---|---|---|---|---|---|
| E1 | 词汇关系 | 词条级的派生/相关 | `.es-entry-relations` `.en-rel-*` `.rel-row` | `RelationRow` | 部分共享 |
| E2 | 空状态 | 「暂无可发布的释义」 | `.detail-blank` | — | 三处文案已统一（2026-12-04） |

## 语言特有白名单（不进顶层）

| 语言 | 特有内容 |
|---|---|
| es | 性别冠词（`el·阳`）、变位类、词干变化、代动词、及物性；复数/阴性形/比较级/过去分词（已归词形槽） |
| it | 双复数、助动词、形容词位置、短分词 |
| fr | 形容词位置、不变形 |
| pt | 短分词、支配（＋…） |
| de | 可分动词、反身、支配、多变体性别 |
| ja | 声调、假名/罗马字、活用表、汉字表记 |
| ko | 敬语三分、活用、汉字表记 |
| ru | 体、变格表、格支配 |
| vi | 声调、汉越词、方言读音 |

## 现状矩阵（共享组件 → 接入语言）

| 组件 | 接入 |
|---|---|
| `WordFormsSection` | en / es / it / fr / pt / de |
| `CollocationSection` | en / es / it / fr / pt / de |
| `CollocationView` | es / it / fr / pt / de |
| `HumanAudioRow` | es / it / fr / pt / en / de |
| `RelationRow` / `RelationTargets` | en / es 等（各门有变体） |
| `EtymBlock` / `OrphanEtym` | 七门 |
| `ClampText` | 多门 |
| `ExamplesToggle` / `CollapsibleExamples` | 多门 |

## 建议收敛顺序

1. **义项徽标**：合并 `.sense-chip`（es/it/ja…）与 `.sense-chips .badge`（en）两套实现，先统一数据形状（`{text, cls}`）。
2. **词头徽标**：五门 `entry-badges` 同构，抽 `EntryBadges`，props 传 `{kind, text}` 列表；语言特有徽标走 `extra` 槽位。
3. **释义区块骨架**：抽出 `SenseSection`（标题/条数/开关/分组/义项列表），各门只提供义项渲染函数。
4. **词形板块**：把其余八门接入 `WordFormsSection`（与 B39 合并做）。
5. **样式收口**：`styles.css` 的「角色类」与「语言专属类」分开；新代码禁止 `en-*`/`es-*` 用于通用角色。
6. 每个角色收敛后补一道**角色级契约闸**，并在 `gate:display` 登记。

## 与其它账的关系

- **B39**（词形板块槽标签跨门统一）：本表 C1 的子集，仍按 B39 的规则做。
- **B37**（大小写同形词呈现）：涉及 A5，规则定了一起启用。
- **B38**（en 搭配搜索/词条）：涉及 D1/D2，不改变角色定义。
