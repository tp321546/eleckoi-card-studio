#!/usr/bin/env node
/* ============================================================
   **快照.mjs · 动大文件之前先留一份。**
   ------------------------------------------------------------
   为什么要有它（E-098）：

   我有一次在 `prototype/apps.js` 上连着做字符串手术，第三刀切歪了 ——
   一个 `indexOf` 找错了收尾标记，`splice` **一口气删掉 570 行**。
   然后发现：**磁盘上没有任何第二份**。

     · 这个仓库没有 .git
     · `dist/` 里那个 zip 是老版本，那一版还没有应用页
     · `fs.rmSync` 删的东西不进回收站

   于是只能靠 `tests/00-all.js` 里那 8 条断言，一点点把实现重建回来。
   （事后看：那 8 条断言**就是原代码的规格**，所以重建得回来。
     但那是运气好，不是流程对。）

   用法：

     node 快照.mjs            存一份（自动带时间戳）
     node 快照.mjs --看        列出存过哪些
     node 快照.mjs --清        只留最近 20 份

   存什么：**源码**（prototype/*.js、根目录 *.mjs、styles.css）。
   不存：projects/（那是作者的卡）、dist/、media。（那些动不着。）
   ============================================================ */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, copyFileSync, rmSync, existsSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const 存到 = join(HERE, 'backups', '源码快照')
const 留几份 = 20

function 该存(名) {
  if (/^(prototype|tests)[\\/]/.test(名)) {
    return /\.(js|mjs|css|html)$/.test(名)
  }
  return /\.mjs$/.test(名) && !/^backups[\\/]/.test(名)
}
function 走(d, 深) {
  const 出 = []
  if (深 > 3) return 出
  let 项 = []
  try { 项 = readdirSync(d, { withFileTypes: true }) } catch (e) { return 出 }
  for (const e of 项) {
    if (e.name === 'backups' || e.name === 'node_modules' || e.name === 'dist' || e.name === 'projects' || e.name === '.trash') continue
    const q = join(d, e.name)
    const 相 = relative(HERE, q)
    if (e.isDirectory()) { 出.push(...走(q, 深 + 1)); continue }
    if (该存(相)) 出.push(q)
  }
  return 出
}

if (process.argv.includes('--看')) {
  if (!existsSync(存到)) { console.log('还没存过。'); process.exit(0) }
  const 份 = readdirSync(存到).sort()
  console.log('存过 ' + 份.length + ' 份：')
  for (const f of 份.slice(-12)) {
    /* **要数到底**，不能只数顶层 —— 顶层就一个 prototype/，
       数出来是 56，实际 107。报数不准比不报还坏（看着像丢了东西）。 */
    let n = 0
    const 数 = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) 数(join(d, e.name))
        else n += 1
      }
    }
    try { 数(join(存到, f)) } catch (e) {}
    console.log('  ' + f + '　' + n + ' 个文件')
  }
  process.exit(0)
}

if (process.argv.includes('--清')) {
  if (!existsSync(存到)) { console.log('还没存过。'); process.exit(0) }
  const 份 = readdirSync(存到).sort()
  const 删 = 份.slice(0, Math.max(0, 份.length - 留几份))
  for (const f of 删) { try { rmSync(join(存到, f), { recursive: true, force: true }) } catch (e) {} }
  console.log('清掉 ' + 删.length + ' 份，留了 ' + Math.min(份.length, 留几份) + ' 份。')
  process.exit(0)
}

/* ---------- 存 ---------- */
const 时 = new Date()
const 戳 = 时.getFullYear() + String(时.getMonth() + 1).padStart(2, '0') + String(时.getDate()).padStart(2, '0') +
  '-' + String(时.getHours()).padStart(2, '0') + String(时.getMinutes()).padStart(2, '0') + String(时.getSeconds()).padStart(2, '0')
const 这 = join(存到, 戳)
mkdirSync(这, { recursive: true })
let 数 = 0
for (const q of 走(HERE, 0)) {
  const 相 = relative(HERE, q)
  const 到 = join(这, 相)
  try {
    mkdirSync(dirname(到), { recursive: true })
    copyFileSync(q, 到)
    数 += 1
  } catch (e) {}
}
console.log('存了 ' + 数 + ' 个文件 → backups/源码快照/' + 戳)
console.log('（要回去：把要的那几个拷回来就行；列份数用 --看，清理用 --清）')