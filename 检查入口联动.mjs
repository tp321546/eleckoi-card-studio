/* ============================================================
   检查入口联动.mjs · 入口总表 ↔ 真实代码 的一致性守卫
   ------------------------------------------------------------
   查四件事：
     1. 表里登记的锚点，在源码里是否真的存在（防文档腐烂）
     2. 「公用片段」是否真被 ≥2 处引用（只一处 = 死代码，不是公用）
     3. 「不可公用」的入口有没有复用别人的提示词（白名单外一律报）
     4. 同源组副本是否一致
   用法：
     node 检查入口联动.mjs                    自动选目录（优先今日版）
     node 检查入口联动.mjs --dir prototype    指定目录
     node 检查入口联动.mjs --strict           警告也算失败
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const 表路径 = path.join(HERE, '_历史设计文档', '入口总表.json')
const 表 = JSON.parse(fs.readFileSync(表路径, 'utf8'))

const 严格 = process.argv.includes('--strict')
const i = process.argv.indexOf('--dir')
/* 默认只认 `prototype`。以前会优先挑 `prototype.new-*` 备份目录 ——
   挂进 checkall 后会静默扫一份旧副本，全绿但什么都没验。 */
const 目录 = (i > 0 && process.argv[i + 1]) || 'prototype'
const 根 = path.join(HERE, 目录)

const 错 = [], 警 = [], 好 = []
const 读 = (p) => { try { return fs.readFileSync(p, 'utf8') } catch { return null } }

/* 表里的文件：先找选中目录，再找仓库根 */
function 找文件(rel) {
  for (const c of [path.join(根, path.basename(rel)), path.join(HERE, rel)]) if (fs.existsSync(c)) return c
  return null
}

/* 中文没有 \b，用负向后视判断词边界 */
const 边 = '(?<![\\u4e00-\\u9fa5A-Za-z0-9_$])'
const 调用正则 = (名) => new RegExp(边 + 名.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(', 'g')

/* 只取「具名函数」的函数体：找到参数表后的第一个 {，用括号配对切到匹配的 }
   跳过字符串与注释，避免跨函数误判 */
function 取函数体(src, 名) {
  const m = new RegExp('function\\s+' + 名.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(').exec(src)
  if (!m) return null
  let i = src.indexOf('{', m.index)
  if (i < 0) return null
  let 深 = 0, 引 = null, 注 = 0
  for (let j = i; j < src.length; j++) {
    const c = src[j], d = src[j + 1]
    if (注 === 1) { if (c === '\n') 注 = 0; continue }
    if (注 === 2) { if (c === '*' && d === '/') { 注 = 0; j++ } continue }
    if (引) { if (c === '\\') { j++; continue } if (c === 引) 引 = null; continue }
    if (c === '/' && d === '/') { 注 = 1; j++; continue }
    if (c === '/' && d === '*') { 注 = 2; j++; continue }
    if (c === "'" || c === '"' || c === '`') { 引 = c; continue }
    if (c === '{') 深++
    else if (c === '}') { 深--; if (深 === 0) return src.slice(i, j + 1) }
  }
  return src.slice(i)
}

/* ---------- 1. 锚点存在性 ---------- */
for (const e of 表.AI入口) {
  const p = 找文件(e.文件)
  if (!p) { 警.push(`${e.id} ${e.名}：文件不存在 ${e.文件}`); continue }
  const src = 读(p) || ''
  const 缺 = (e.锚点 || []).filter((a) => !src.includes(a))
  if (缺.length) 警.push(`${e.id} ${e.名}（${path.basename(p)}）：锚点找不到 → ${缺.join(' / ')}`)
  else 好.push(`${e.id} ${e.名}`)
}

/* ---------- 2. 公用片段是否真被多处引用 ---------- */
const 全部源 = []
for (const f of fs.readdirSync(根)) {
  if (!/\.(js|html)$/.test(f)) continue
  const s = 读(path.join(根, f))
  if (s) 全部源.push({ f, s })
}
const 引用数 = (键) => {
  const 末 = 键.split('.').pop()
  const re = 调用正则(末)
  let n = 0
  for (const { s } of 全部源) n += (s.match(re) || []).length
  return n
}
for (const f of 表.公用片段) {
  const n = 引用数(f.键)
  if (n <= 1) 警.push(`公用片段「${f.键}」只被引用 ${n} 次 —— 不是公用，是死代码或没接线`)
  else 好.push(`公用片段「${f.键}」×${n}`)
}

/* ---------- 3. 跨入口复用检测 ---------- */
const 白名单 = new Set()
for (const e of 表.AI入口) for (const x of (e.允许复用 || [])) 白名单.add(e.id + '>' + x)
for (const e of 表.AI入口) {
  const p = 找文件(e.文件)
  if (!p) continue
  const src = 读(p) || ''
  for (const 自函 of (e.函数 || [])) {
    const 体 = 取函数体(src, 自函)
    if (!体) continue
    for (const 他 of 表.AI入口) {
      if (他.id === e.id) continue
      for (const 他函 of (他.函数 || [])) {
        if (他函 === 自函) continue
        if (!调用正则(他函).test(体)) continue
        if (白名单.has(e.id + '>' + 他.id)) continue
        if (白名单.has(e.id + '>' + 他函)) continue
        错.push(`${e.id}「${自函}」复用了 ${他.id}「${他函}」的提示词（口径不同，应各自独立）`)
      }
    }
  }
}

/* ---------- 3.5 提示词要素 → 入口 矩阵（改动线索） ---------- */
/* 判据：入口的函数体（无具名函数则整文件）里出现该要素的任何关键词 */
const 要素表 = 表.提示词要素 || []
const 矩阵 = new Map()
for (const f of 要素表) 矩阵.set(f.id, new Set())

for (const e of 表.AI入口) {
  const p = 找文件(e.文件)
  if (!p) continue
  const src = 读(p) || ''
  let 范围 = ''
  if ((e.函数 || []).length) {
    for (const 名 of e.函数) { const 体 = 取函数体(src, 名); if (体) 范围 += '\n' + 体 }
  }
  /* 没有具名函数（事件分支）：只取锚点前后各 1500 字符，不扫整文件，避免噪声 */
  if (!范围) {
    for (const a of (e.锚点 || [])) {
      const i = src.indexOf(a)
      if (i >= 0) 范围 += '\n' + src.slice(Math.max(0, i - 1500), i + 1500)
    }
  }
  if (!范围) 范围 = src
  for (const f of 要素表) {
    if ((f.关键词 || []).some((k) => 范围.includes(k))) 矩阵.get(f.id).add(e.id)
  }
}

/* ---------- 4. 同源组一致性 ---------- */
for (const g of 表.同源组) {
  if (g.自动 === false) { 好.push(`同源组 ${g.id} ${g.名}（人工验证：${g.人工验证}）`); continue }
  const 源 = path.join(HERE, g.源)
  if (!fs.existsSync(源)) { 警.push(`同源组 ${g.id}：源不存在 ${g.源}`); continue }
  const A0 = 读(源)
  const A = A0
  for (const 副 of g.副本) {
    const p = path.join(HERE, 副)
    if (!fs.existsSync(p)) { 警.push(`同源组 ${g.id}：副本不存在 ${副}`); continue }
    const B0 = 读(p)
    /* 只有副本可能带 banner 首行，源永远不去 */
    const B = g.去首行 ? B0.split('\n').slice(1).join('\n') : B0
    if (A === B) 好.push(`同源组 ${g.id} ${g.名}：${path.basename(副)} 一致`)
    else 错.push(`同源组 ${g.id} ${g.名}：${副} 与源不一致（源 ${A0.split('\n').length} 行 vs 副 ${B0.split('\n').length} 行）`)
  }
}

/* ---------- 5. 待建玩家入口 ---------- */
for (const p of 表.玩家入口) {
  if (p.状态 === '待建') 警.push(`玩家入口 ${p.id} ${p.名}：待建（${p.实现}）`)
}

/* ---------- 汇总 ---------- */
console.log('目录：' + 目录 + (严格 ? '　（strict）' : ''))
console.log(`\n✅ 通过 ${好.length} 项`)
if (警.length) { console.log(`\n⚠ 注意 ${警.length} 项`); 警.forEach((x) => console.log('  · ' + x)) }
if (错.length) { console.log(`\n✗ 失败 ${错.length} 项`); 错.forEach((x) => console.log('  · ' + x)) }

if (要素表.length) {
  console.log('\n=== 改动线索：改了哪类东西 → 改真源 + 一起看哪些入口 ===')
  for (const f of 要素表) {
    const 列表 = [...矩阵.get(f.id)].sort().join(' ') || '（提示词里未检出）'
    console.log('\n' + f.id + ' ' + f.名)
    console.log('  真源：' + (f.真源 || '（未登记）'))
    console.log('  内联它的入口：' + 列表)
    if (f.线索) console.log('  怎么改：' + f.线索)
  }
  console.log('\n注：E01/E15/E16/E18/E19/E20 的提示词主要在 server.mjs 与 galgame提示词.txt，本表只反映前端内联部分。')
}

console.log(`\n入口 ${表.AI入口.length} / 公用片段 ${表.公用片段.length} / 玩家入口 ${表.玩家入口.length} / 同源组 ${表.同源组.length} / 要素 ${要素表.length}`)
process.exitCode = (错.length || (严格 && 警.length)) ? 1 : 0
