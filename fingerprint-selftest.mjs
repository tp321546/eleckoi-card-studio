/* ============================================================
   插件和服务器：两边的「指纹」算法必须是同一个
   ------------------------------------------------------------
   用户报的：「上传图片时，存不上：未知接口 /api/skins」

   根因：7317 上蹲着几小时前起的旧进程。Node 只在启动那一刻读一次
   源码 —— server.mjs 改了，那个进程内存里还是旧的。

   修法是在插件里加一道检查：端口上那个自报的指纹对不上磁盘这份，
   就收掉重起。**代价是同一个算法现在有两份实现。**

   这正是这个项目最容易出的那类错（「三个地方三个名字」）——
   所以这里钉一条：**两边算出来的必须一模一样。**
   谁改了一边忘了另一边，这条就红。
   ============================================================ */

import { readFileSync, writeFileSync, statSync, utimesSync, mkdirSync, mkdtempSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { 磁盘上的指纹 } from './plugin/lib/studio.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const bad = []
const 报 = (s) => { bad.push(s); console.log('  ✗ ' + s) }

/* ---------- ① 插件那边算得出来吗 ---------- */
const 插件算的 = 磁盘上的指纹(ROOT)
if (!插件算的) 报('插件这边算不出来（文件读不到？）')
else if (!/^[0-9a-f]{16}$/.test(插件算的)) 报('插件算的不是 16 位十六进制：' + 插件算的)

/* ---------- ② 把 server.mjs 里那段抠出来真跑 ---------- */
/* **这是自证的关键**：不是「我以为它一样」，是把它那段原样执行。 */
const 源码 = readFileSync(path.join(ROOT, 'server.mjs'), 'utf8')
  /* **两种写法都认。**（2026-10-16）
     原来是 `const 指纹 = (function () {…})()` 一句到底；
     后来重构成 `const 算指纹 = function () {…}` + `const 指纹 = 算指纹()`
     （为了 /api/stale 能在运行时重算）。测试要是只认第一种，
     它就会报「找不到那段」—— 那是**测试过时**，不是代码坏。 */
  let 起 = 源码.indexOf('const 算指纹 = function () {')
  let 是新写法 = 起 >= 0
  if (!是新写法) 起 = 源码.indexOf('const 指纹 = (function () {')
  let 服务器算的 = ''
  if (起 < 0) {
    报('在 server.mjs 里找不到指纹那段（算指纹 / 指纹）—— 是不是又改名了')
  } else {
    const 止 = 是新写法 ? 源码.indexOf(String.fromCharCode(10) + '}', 起) + 2 : 源码.indexOf('})()', 起) + 4
    const 段 = 源码.slice(起, 止)
    const 体 = 是新写法 ? 段.replace(/^const 算指纹 = /, '') : 段.replace(/^const 指纹 = /, '')
    try {
      const 算 = new Function('HERE', 'join', 'statSync', 'createHash', 'return (' + 体 + ')()')(ROOT, path.join, statSync, createHash)
      服务器算的 = typeof 算 === 'function' ? 算() : 算
    } catch (e) {
      报('跑不了 server.mjs 那段指纹代码：' + e.message)
    }
  }

if (服务器算的 && 插件算的 && 服务器算的 !== 插件算的) {
  报('**两边指纹算法不一致**：服务器算的是 ' + 服务器算的 + '，插件算的是 ' + 插件算的 +
    '。后果是插件要么把「正在跑的好代码」当成旧的反复收掉重起，' +
    '要么把旧代码一直当好的留着 —— 作者就会看到「未知接口 /api/skins」。')
} else if (服务器算的 && 插件算的) {
  console.log('  ✓ 两边算法一致：' + 插件算的)
}

/* ---------- ③ 改一个字节，指纹必须变 ---------- */
/* 不然它可能是个常量、或者只看了文件名 —— 那种「永远绿」的指纹。 */
// 变异只写独立副本，不能让检查改变工作室源码或正在运行服务的指纹。
const 指纹文件 = ['server.mjs', 'prototype/engine.js', 'prototype/data.js']
const 真实现场 = () => 指纹文件.map(f => {
  const p = path.join(ROOT, f)
  return { 文件: f, 哈希: createHash('sha256').update(readFileSync(p)).digest('hex'),
    修改时间: statSync(p, { bigint: true }).mtimeNs.toString() }
})
const 真实检查前 = 真实现场()
const 证据根 = path.join(ROOT, '_diag', '指纹隔离')
mkdirSync(证据根, { recursive: true })
const 副本 = mkdtempSync(path.join(证据根, '运行-'))
mkdirSync(path.join(副本, 'prototype'))
for (const f of 指纹文件) {
  const p = path.join(副本, f)
  copyFileSync(path.join(ROOT, f), p)
  // 毫秒内中点，避免文件系统秒数浮点转换恰落在下取整边界。
  utimesSync(p, 1700000000.0005, 1700000000.0005)
}
const 副本指纹 = 磁盘上的指纹(副本)
if (!副本指纹) 报('隔离副本无法计算指纹')
const 件 = path.join(副本, 'prototype', 'data.js')
const 原件 = readFileSync(件)
const 原时间 = statSync(件)
try {
  writeFileSync(件, Buffer.concat([原件, Buffer.from('\n')]))
  const 改过 = 磁盘上的指纹(副本)
  if (!改过 || 改过 === 副本指纹) 报('往隔离副本加一个字节，指纹没有有效变化')
  else console.log('  ✓ 改一个字节指纹就变')
} finally {
  writeFileSync(件, 原件)
  utimesSync(件, 原时间.atimeMs / 1000, 原时间.mtimeMs / 1000)
  if (!readFileSync(件).equals(原件)) 报('隔离副本还原后内容不一致')
  if (磁盘上的指纹(副本) !== 副本指纹) 报('隔离副本还原后指纹不一致')
  const 真实检查后 = 真实现场()
  if (JSON.stringify(真实检查前) !== JSON.stringify(真实检查后)) 报('自检改变了真实源码内容或mtime')
  writeFileSync(path.join(副本, '结果.json'), JSON.stringify({ 真实检查前, 真实检查后,
    副本指纹, 恢复指纹: 磁盘上的指纹(副本), 内容恢复: readFileSync(件).equals(原件), 错误: bad }, null, 2))
  console.log('  指纹隔离证据：' + 副本)
}

/* ---------- ④ 文件不在时不能崩 ---------- */
const 空 = 磁盘上的指纹(path.join(ROOT, '__没有这个目录__'))
if (空 !== '') 报('目录不存在时该回空串，实际是 ' + JSON.stringify(空) + ' —— 插件拿它做判断会出错')
else console.log('  ✓ 文件不在时安静地回空串')

/* ---------- ⑤ 服务器那边真的在报指纹吗 ---------- */
try {
  /* ============================================================
     **端口从 BASE 读，和别的自检一个规矩。**
     ------------------------------------------------------------
     别的自检（api-selftest / card-selftest / vault-audit /
     standalone-check）读的都是 `process.env.BASE`；checkall 传的也是 BASE。
     只有这一个读 `PORT` —— 名字对不上，所以它**永远去连 7317**。

     平时看着没事：7317 上正好有个作者的工作台在跑。
     但它连的是**别人那张卡**：
       · 那个工程被删了 → 410 → 报「/api/version 没给指纹」
         （而 server.mjs 那边其实是好的）
       · 更糟的情形是它连上一个**旧版本**的服务，报「指纹对不上」，
         于是整套检查红，而新代码明明是好的

     现在：BASE 优先，PORT 兜底，最后才回默认。
     ============================================================ */
  const 基 = process.env.BASE ||
    (process.env.PORT ? 'http://127.0.0.1:' + process.env.PORT : 'http://127.0.0.1:7317')
  const r = await fetch(基 + '/api/version')
  const j = await r.json()
  if (!j || !j.指纹) 报('/api/version 没给指纹 —— 插件那道检查就没依据了')
  else console.log('  ✓ 跑着的服务器自报指纹：' + j.指纹)
} catch (e) {
  console.log('  ·  没连上服务器，这一条跳过（' + e.message + '）')
}

if (bad.length) {
  console.log('')
  console.log('✗ 指纹自检没过（' + bad.length + ' 条）')
  process.exitCode = 1   /* 让进程自己退 —— process.exit 会撞 libuv 断言 */
}
console.log('')
if (!bad.length) console.log('✓ 两边指纹算法一致，而且抓得到改动')
