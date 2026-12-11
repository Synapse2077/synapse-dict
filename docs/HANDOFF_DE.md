# 交接：de 展示层美化已完成（2026-12-10）

> 本文原为「pt 完成、下一门 de」的入口。**de 已于 2026-12-10 收口**，现记完成状态
> 与两项待用户拍板的数据残渣。规则见 `docs/DISPLAY_STANDARD.md`（§12 的 de 列已全 ✅）。

## 已完成（账本 G80–G87）

| 块 | 要点 |
|---|---|
| 数据（先做） | 助动词伪形式 **28,938 行**（`haben ← laufen 过去分词`）——生成侧 2b/2c 跳过 + `de/fixes/drop_aux_form_rows.py` 删存量；回归闸 **B9**；`haben` 页所属词条 15,349 → 1。 |
| 释义 | 标题统计、多词源 `├/└`（2,131 词）、**1+2**（跨版本孤立词源 **26,032 词**）、「词源 ？」支、DE/EN `ClampText`（DE 在前）、仅显示释义、新折叠样式、义项 `id`。 |
| 词头 + 音标 | CEFR 前缀；性别组合码归一（1,879 词、38 种写法，`f/m性` → `阴阳性`）；`government` 按 B48 隐藏；读音合并去重（12,872 → 1,215 个真多读音）＋「更多 (N)」；地区全称并补 `de-DE`/`de-south`。 |
| 词形 | `WordFormsSection`；复数/属格、过去式/过去分词、比较级/最高级进「变化形式」；过去分词**不带** haben/sein（B49）；多性别名词逐性别成行；「构词来源 / 构词」分向；服务层去掉 `LIMIT 60`/`LIMIT 40` 的静默截断。 |
| 例句 | 出处改「—— ref」在中文下；抽出共用 `cleanRefText`；类名统一 `.ex-de/.ex-zh/.ex-ref`。 |
| 搭配 | **B41：隐藏 LLM 16,783 条（用户 2026-12-10 确认）** ⇒ de 词条页没有搭配区；B42 规则已接（de 例句 `collocation` 标签 0 条）。 |
| 词汇关系 | `DE_RELATION_LABELS`/`deRelationRank`、两列 grid、「全部 N」；习语/谚语单独成区（entry 级 9,802 条；sense 级 4,555 条仍在各自义项下）。**2026-12-11 用户定：该板块在页面上排在「搭配」之前**（习语有 kaikki 出处、比豆包搭配重要）。 |
| 闸 | `gate:de-display` **35 条断言、变异 31 条红**；`gate:etym-display` 12/446；`gate:layout`（de 8 页入 `ENTRY_LIST`）；`gate:css-audit`（删 11 条死规则）；`gate:overflow`；`gate:rare-han`；de 回归 **44 条**（含 B9）；账的闸。 |

## 待用户拍板的数据残渣（本轮只量了，没动）

1. **关系目标里的 wikitext 残渣：46 行 / 32 个词**（展示成纯文本或怪字符串）。
   - 可明确截断的：`Autler[obsolete]]>` → `Autler`、`Wagenlenker[Germany]], Austria, Switzerland>` → `Wagenlenker`（前缀即目标）。
   - 需要判断的：`[[im Großen und Ganzen|im Großen [und Ganzen]]`（显示文本本身合法）、`[[Bison|Bison [2]]`。
   - 选项：a) 展示层清洗（`[[a|b]]`→b、`X[tag]]>`→X）；b) `hidden=1` 藏掉 46 行（照 pt G72，数据不删、可逆）；c) 记账不动。
2. **例句正文里的 wikitext：1 条**（`Epileptiker` 的 `[[|Thatendranges]]` → 展示应为 `Thatendranges`）。
   - 选项：展示层剥 `[[…]]` / 记账不动。

其余已知「缺不是错」的基线（不花钱翻译）：义项无中文 **416**、例句无中文 **197**；
关系目标不在库里 **376,609 / 1,247,910（30.2%）** —— 渲染成不可点纯文本，不是断链缺陷。

## 下一门

`docs/DISPLAY_STANDARD.md` §12 里只剩 **ja / ko / vi / ru** 尚未美化。按 §11 清单走；
先读 §11、§12 和该门自己的 plan。工作区在 main、有大量未提交改动；**不要主动 commit**。
