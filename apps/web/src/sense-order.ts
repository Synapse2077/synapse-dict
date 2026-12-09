/**
 * 义项的展示顺序：按**词源首次出现**的顺序稳定聚拢。2026-12-08（用户定 B）。
 *
 * ═══ 为什么 ═══
 * 义项在数据里的顺序是 `sense.rank`；同一词源的义项可能被别的词源隔开。
 * 页面按「相邻同词源」分块，于是同一支词源会被切成两块，块头各印一次
 * 「词源 ① · N 条」（N 是该词源**总数**），看上去像 8+8 条而总数只有 12。
 * 实测受影响：it 385 / 341,376、es 46 / 177,987、en 1 / 3,804,118 个词形。
 *
 * 聚拢后：
 *   · 同一词源的义项连续，只出现一个「词源 ①」块；
 *   · 组内仍保持原 `rank` 顺序（显式用原下标做第二排序键，不依赖引擎稳定性）；
 *   · 跨词源的相对顺序变成「词源首次出现顺序」——这是分块展示已经隐含的语义。
 *
 * ⚠️ 只排 `ItSense`/`EsSense`/`EnSense` 对象数组；例句、释义、关系、标签
 *    都按 `sense_id` 挂在对象内部，会随对象整体移动，不存在按位置重新配对。
 */
/** 词源键的版本前缀（`en-edition:0` → `en-edition`）。 */
export const etymEditionOf = (key: string) => key.slice(0, key.lastIndexOf(':'));

/**
 * 2026-12-09（用户定 1+2）：有义项的页面只保留**与有义项词源同版本**的无义项词源；
 * 整页没有义项时全部保留（B4 兜底）。
 *
 * 为什么：fr 有 14.3 万个词（35.5%）的 `fr-edition` 词源正文没有对应义项
 * （义项 entry 来自 `en-edition`），它们会变成大量「词源 ② · 0 条」，
 * 而两版正文往往讲同一件事（`chien`/`gratis`/`manger`）。
 */
export function filterOrphanEtymKeys(
  keys: string[], senseOrder: Map<string, number>,
): string[] {
  if (senseOrder.size === 0) return keys;
  const eds = new Set([...senseOrder.keys()].map(etymEditionOf));
  return keys.filter((k) => eds.has(etymEditionOf(k)));
}

export function sensesByEtymFirstSeen<T extends {
  etymKey?: string | null; pos?: string | null;
}>(senses: T[]): T[] {
  const order = new Map<string | null, number>();
  for (const s of senses) {
    const k = s.etymKey ?? null;
    if (!order.has(k)) order.set(k, order.size);
  }
  return senses
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const ka = a.s.etymKey ?? null;
      const kb = b.s.etymKey ?? null;
      const byEtym = order.get(ka)! - order.get(kb)!;
      if (byEtym) return byEtym;
      // 同词源内：**无词性的义项后置**（异体/缩写/误拼这类指针型义项，
      // 全库 7,947 条）。否则它夹在两个同词性义项之间会把词性组切断，
      // 页面上出现两个相同的「名词」标题（`radio`：两名词中间是「raggio 的异体形式」）。
      // 不知道词性就别在页面上画线（`[[dont-gate-facts-on-my-uncertainty]]`）。
      const pa = a.s.pos == null ? 1 : 0;
      const pb = b.s.pos == null ? 1 : 0;
      return pa - pb || a.i - b.i;
    })
    .map(({ s }) => s);
}
