/* ============================================================
   生成TRPG运行时.mjs · 打包跑团核心逻辑为单一离线字符串常量
   ------------------------------------------------------------
   参考 tools/生成战斗运行时.mjs，只含跑团所需的 3 个纯逻辑文件，
   输出 prototype/data/跑团运行时.js（window.__跑团运行时），支持 --check。
   ============================================================ */
import { readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const 根 = dirname(dirname(fileURLToPath(import.meta.url)));
const 只检查 = process.argv.includes('--check');

const 件 = [
  'prototype/跑团判据.js',
  'prototype/跑团内核.js',
  'prototype/跑团规则库.js'
];

const 段 = 件.map((rel) => {
  const 源 = readFileSync(join(根, rel), 'utf8');
  return '/* ---- ' + rel + ' ---- */\n(function(){\n' + 源 + '\n})();';
});

const 源码 = 段.join('\n\n');
const 输出 = [
  '/* ============================================================',
  '   跑团运行时（自动生成，别手改）',
  '   由 node tools/生成TRPG运行时.mjs 产出，仅在导出跑团卡前端时内嵌。',
  '   ============================================================ */',
  'window.__跑团运行时 = ' + JSON.stringify(源码) + ';',
  ''
].join('\n');

const 目标 = join(根, 'prototype', 'data', '跑团运行时.js');
if (只检查) {
  let 现有 = '';
  try { 现有 = readFileSync(目标, 'utf8'); } catch (e) {}
  if (现有 !== 输出) {
    throw new Error('跑团运行时过期：' + 目标 + '；请先运行 node tools/生成TRPG运行时.mjs');
  }
  console.log('✓ 跑团运行时与源码一致（只读 · ' + (statSync(目标).size / 1024).toFixed(1) + ' KB）');
} else {
  mkdirSync(dirname(目标), { recursive: true });
  writeFileSync(目标, 输出, 'utf8');
  console.log('✓ 已生成 prototype/data/跑团运行时.js（' + (statSync(目标).size / 1024).toFixed(1) + ' KB）');
}
