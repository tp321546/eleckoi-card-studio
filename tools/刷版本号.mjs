/* ============================================================
   刷版本号（Q116 · 2026-10-31）
   ------------------------------------------------------------
   作者报过的坑：改完 `入口接引.js`，刷新界面**一点没变**，控制台一句错都没有。
   查下来是 `index.html` 里 `<script src="入口接引.js?v=20261030a">` 的版本号
   是**手写**的 —— 忘了改，浏览器就用缓存那份。

   规模：197 个 `?v=`，每个文件的日期还都不一样（20261018a / 20261031r / 264 …）。
   靠「记得改」是不可能的 —— 这一晚已经栽过一次，Q128/Q127 又手工刷了两遍。

   所以改成**算出来的**：
     戳 = prototype 下所有 .js（含 data）的内容 sha256 前 8 位
   任何一只 js 变了，戳就变；全部一样，戳就不变（不会每次 build 都产生 diff）。

   为什么把 data 下那些也算进去：它们也是用 `?v=` 加载的，
   改一条招式数据同样会被缓存挡住。

   为什么不算 `index.html` 自己：它里面就写着这个戳，算进去等于自指。
   为什么不用 mtime：拷来拷去（build / 装插件 / 拉仓库）mtime 会变，
   戳跟着乱跳，diff 里全是噪音。内容哈希只认内容。

   用法：
     node tools/刷版本号.mjs         # 算一遍并写回 prototype/index.html
     node tools/刷版本号.mjs --check # 只检查（不一致退出码 1，给门禁用）
   ============================================================ */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const 根 = dirname(dirname(fileURLToPath(import.meta.url)));
const 页面 = join(根, 'prototype', 'index.html');

/** 递归收 prototype 下的所有 .js（按相对路径排序，保证不同机器算出同一个戳） */
export function 收脚本(目录) {
  const 出 = [];
  (function 走(d) {
    let es = [];
    try { es = readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const e of es) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        /* `__ele` 是第三方库，不进版本戳 —— 它们不跟着我们改，
           算进去只会让别人拷一份库就整页换戳。 */
        if (e.name === '__ele') continue;
        走(p);
      } else if (/\.js$/i.test(e.name)) {
        出.push(p);
      }
    }
  })(目录);
  return 出.sort((a, b) => relative(根, a).localeCompare(relative(根, b)));
}

/**
 * 算版本戳。
 * 参数 `改` 只给门禁做变异用：把某一份内容换掉，证明「戳真的跟着内容变」。
 */
export function 算戳(改) {
  const h = createHash('sha256');
  for (const p of 收脚本(join(根, 'prototype'))) {
    let 文 = '';
    try { 文 = readFileSync(p, 'utf8') } catch (e) { 文 = '' }
    if (typeof 改 === 'function') 文 = 改(p, 文);
    h.update(relative(根, p).replace(/\\/g, '/'));
    h.update('\0');
    h.update(文);
    h.update('\0');
  }
  return h.digest('hex').slice(0, 8);
}

/** 页面里所有 `?v=` 的取值（去重） */
export function 取戳们(html) {
  return Array.from(new Set((String(html).match(/\?v=([^"'&\s>]+)/g) || [])
    .map((x) => x.slice(3))));
}

/** 把页面里的 `?v=` 全部换成给定戳，返回 { 文, 处数 } */
export function 换戳(html, 戳) {
  let 处数 = 0;
  const 文 = String(html).replace(/(\?v=)[^"'&\s>]+/g, (_m, 头) => { 处数++; return 头 + 戳 });
  return { 文, 处数 };
}

/** 校对：返回「和当前内容算出来的戳不一样」的那些值 */
export function 校对(html, 戳) {
  const 应 = 戳 == null ? 算戳() : 戳;
  return 取戳们(html).filter((v) => v !== 应).map((v) => ({ 写的: v, 应为: 应 }));
}

/* ---------------- 命令行 ---------------- */
const 是主程序 = process.argv[1] && relative(根, process.argv[1]).replace(/\\/g, '/') === 'tools/刷版本号.mjs';
if (是主程序) {
  const 只查 = process.argv.includes('--check');
  const 戳 = 算戳();
  const 原 = readFileSync(页面, 'utf8');
  const 错 = 校对(原, 戳);
  if (!错.length) {
    console.log('版本戳是最新的：?v=' + 戳 + '（' + 取戳们(原).length + ' 种取值）');
    process.exit(0);
  }
  if (只查) {
    console.log('✗ 版本戳过期：页面里写着 ' + 错.map((x) => x.写的).join(' / ') + '，当前内容应为 ' + 戳);
    console.log('  跑一下：node tools/刷版本号.mjs');
    process.exit(1);
  }
  const { 文, 处数 } = 换戳(原, 戳);
  writeFileSync(页面, 文, 'utf8');
  console.log('✓ 版本戳 ' + 错.map((x) => x.写的).join('/') + ' → ' + 戳 + '（' + 处数 + ' 处）');
}
