/** 闸：**每门注册的语言，服务层都得暴露 API 层真正调用的那几个方法。** 2026-09-16。
 *
 * 🔴 起因：`JapaneseDictService` 第一版把方法写成 `stats()` / `lookup()`，
 *    而 `apps/api/src/index.ts` 调的是 `getStats()` / `getEntry()` / `search()`。
 *    **TypeScript 全绿** —— `getService()` 返回联合类型，API 层把它当 `any` 用，
 *    于是这个不匹配一路躺到运行时才变成 500。
 *
 * ⚠️ 这是 `[[correct-steps-can-compose-a-hole]]` 的标准形状：
 *    服务层写对了、API 层写对了、类型也对，**跨步的那个约定没人负责**。
 *    ⇒ 闸要有一条是**读者口径**：不是「类型对不对」，是「API 真的调得动吗」。
 *
 * 🔴 判据从 **API 源码里读**，不在这儿手抄一份方法名 ——
 *    手抄的那份会和 API 漂开，然后闸报自己的 bug。
 *
 * 跑：npx tsx scripts/contract/service_api.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { LANGUAGES, dbPathFor, getService } from '../../packages/dict-core/src/index.js';
import { MAX_WORD_LEN } from '../../apps/api/src/validate.js';

const API = new URL('../../apps/api/src/index.ts', import.meta.url).pathname;
const src = readFileSync(API, 'utf8');

// `getService(lang).xxx(` / `getService(lang) as {...}` 里出现的方法名
const called = new Set<string>();
for (const m of src.matchAll(/getService\([^)]*\)\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
  called.add(m[1]);
}
// `const svc = getService(lang) as {...}; svc.foo(` 这种两步写法。
// 🔴 只取**顶层属性名**：`{ getCollocation?: (t: string) => unknown }` 里的 `t`
//    是参数名不是方法名。第一版没锚定位置，把 `t` 当成了必须实现的方法，
//    七门全报红 —— **判据比它要描述的东西宽**，闸第一次跑就在报自己的 bug。
for (const m of src.matchAll(/getService\([^)]*\)\s+as\s*\{([^}]*)\}/g)) {
  for (const f of m[1].matchAll(/(?:^|[{;,])\s*([A-Za-z_][A-Za-z0-9_]*)\??\s*:/g)) {
    called.add(f[1]);
  }
}
called.add('close');   // `closeAllServices` 走的

console.log('■ API 层实际调用的方法：', [...called].sort().join(', '));

let red = 0;
for (const { code } of LANGUAGES) {
  let svc: Record<string, unknown>;
  try {
    svc = getService(code) as unknown as Record<string, unknown>;
  } catch (e) {
    console.log(`   🔴 ${code}  服务建不起来：${(e as Error).message.slice(0, 70)}`);
    red += 1;
    continue;
  }
  // ⚠️ `getCollocation` 是**可选**的：API 里就是 `{ getCollocation?: … }`，
  //    没有搭配层的语言不该因此红。判据跟着 API 的可选性走。
  const optional = new Set(['getCollocation']);
  const miss = [...called].filter((m) => typeof svc[m] !== 'function' && !optional.has(m));
  const opt = [...called].filter((m) => typeof svc[m] !== 'function' && optional.has(m));
  if (miss.length) red += 1;
  console.log(`   ${miss.length ? '🔴' : '✅'} ${code.padEnd(3)}`
    + `${svc.constructor.name.padEnd(24)}`
    + (miss.length ? `缺 ${miss.join(', ')}` : '齐')
    + (opt.length ? `  （可选未实现：${opt.join(', ')}）` : ''));
}
// ══ 词长上限 vs 每个库里的实际最长词头 ═══════════════════════════════
// 🔴 2026-12-02：`MAX_WORD_LEN=128` 时，en 有 7 条、it 1 条、fr 1 条词条
//    **搜索得到、点开 400 `word_too_long`**（页面显示「词条加载失败」）。
//    闸问的是「上限还够不够用」，所以拿每个库的 `MAX(length(word))` 比 ——
//    不手抄一个数字，否则数据长大之后闸还是绿的。
console.log(`\n■ 词长上限 MAX_WORD_LEN = ${MAX_WORD_LEN}`);
let over = 0;
for (const { code } of LANGUAGES) {
  const p = dbPathFor(code);
  if (!existsSync(p)) {
    console.log(`   ⚪ ${code.padEnd(3)} 没有这个语言的 DB，跳过`);
    continue;
  }
  const db = new DatabaseSync(p, { readOnly: true });
  let n = 0;
  try {
    const row = db.prepare('SELECT MAX(length(word)) AS n FROM dict').get() as
      { n: number | null } | undefined;
    n = Number(row?.n ?? 0);
  } finally {
    db.close();
  }
  const bad = n > MAX_WORD_LEN;
  if (bad) over += 1;
  console.log(`   ${bad ? '🔴' : '✅'} ${code.padEnd(3)} 最长 ${String(n).padStart(3)} 字符`
    + (bad ? `  ← 超过上限 ${MAX_WORD_LEN}，这些词条打不开` : ''));
}
red += over;
console.log(red ? `\n🔴 ${red} 项不通过` : '\n✅ 服务层接得上 API，词长上限覆盖所有库');
process.exit(red ? 1 : 0);
