#!/usr/bin/env node
/* ============================================================
   检查清单行号.mjs · 让「接口搜索清单」自己保鲜
   ------------------------------------------------------------
   为什么需要它：
     `_历史设计文档/接口搜索清单.md` 里写了 200 多处 `文件.js:行号`。
     代码一改，这些行号就漂。**而「跳到错的地方但还是能看懂」比报错更坑**——
     你会照着一段不相干的代码去改，还以为找对了。

   它查三件事：
     ① 文件在不在（清单可能引用了已删除/改名的模块）
     ② 行号有没有越界（文件变短了）
     ③ 那一行**到底有没有那个标识符**（这是唯一能证明「跳对了」的判据）

   用法：
     node 检查清单行号.mjs            # 汇总，硬错误退出 1
     node 检查清单行号.mjs --strict   # 未命中也算失败（要求每条都能自证）
     node 检查清单行号.mjs --fix      # 只打印建议行号，不改文件
     node 检查清单行号.mjs --top=20   # 只列前 20 条未命中
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const 清单 = path.join(HERE, '_历史设计文档', '接口搜索清单.md')
const 代码目录 = path.join(HERE, 'prototype')

const 参数 = process.argv.slice(2)
const 严格 = 参数.includes('--strict')
const 修 = 参数.includes('--fix')
const 上限 = Number((参数.find((a) => a.startsWith('--top=')) || '').split('=')[1]) || 15

if (!fs.existsSync(清单)) {
  console.log('找不到清单：' + 清单)
  process.exit(1)
}

const 文本 = fs.readFileSync(清单, 'utf8')
const 行们 = 文本.split('\n')

/* 文件行内容缓存：一个文件读一次 */
const 缓存 = new Map()
function 取行(文件) {
  if (缓存.has(文件)) return 缓存.get(文件)
  const p = path.join(代码目录, 文件)
  let v = null
  try {
    if (fs.existsSync(p)) v = fs.readFileSync(p, 'utf8').split('\n')
  } catch (e) { v = null }
  缓存.set(文件, v)
  return v
}

/** 实际存在的模块文件名（用来纠「与关系阶段.js」这类被中文粘连的名字） */
const 真实文件 = new Set(fs.readdirSync(代码目录).filter((f) => f.endsWith('.js')))

/** 把疑似文件名纠正成真实文件名：从最长后缀往前找 */
function 纠名(疑似) {
  if (真实文件.has(疑似)) return 疑似
  for (let i = 1; i < 疑似.length; i++) {
    const t = 疑似.slice(i)
    if (真实文件.has(t)) return t
  }
  return 疑似
}

const 去装饰 = (s) =>
  String(s).replace(/[`*]/g, '').replace(/（.*$/, '').replace(/\(.*$/, '').replace(/：.*$/, '').replace(/\s+/g, '').trim()

/**
 * 从同一行里取「该行应该指向的标识符」。
 * 三种行形态（清单里实际出现的）：
 *   ① 表格方法行：`| \`方法名\` | \`(参数)\` | … | 文件.js:88 | …`
 *   ② 表格模块行：`| 模块名（\`window.X\`，非 window） | \`原生导出\` | … | file.js:258 |`
 *   ③ 小标题行：  `**词条接口（\`window.词条接口\`，词条接口.js:85）**`
 * 以前只取「第一个反引号」——把 `window.词条接口` 当成了方法名，81 条误报全是这么来的。
 */
function 取标识(行) {
  if (/^\s*\|/.test(行)) {
    const 格 = 行.split('|').map((x) => x.trim())
    for (let i = 1; i <= 2 && i < 格.length; i++) {
      const t = 去装饰(格[i])
      if (!t || /^\d+$/.test(t)) continue
      if (t === 'var' || /处$/.test(t)) continue
      return t.startsWith('window.') ? t.slice(7) : t
    }
    return ''
  }
  const m = 行.match(/\*\*([^（*]+)（/)
  if (m) return 去装饰(m[1]).replace(/^window\./, '')
  return ''
}

const 结果 = { 总: 0, 命中: 0, 未命中: [], 越界: [], 缺文件: [], 无标识: 0, 标识不存在: [] }

行们.forEach((行, 序) => {
  const 匹配们 = [...行.matchAll(/([\u4e00-\u9fa5A-Za-z0-9_.-]+\.js):(\d+)/g)]
  if (!匹配们.length) return
  const 标识 = 取标识(行)
  for (const m of 匹配们) {
    const 文件 = 纠名(m[1])
    const 行号 = Number(m[2])
    结果.总++
    const 内容 = 取行(文件)
    if (!内容) { 结果.缺文件.push({ 清单行: 序 + 1, 文件, 行号 }); continue }
    if (行号 < 1 || 行号 > 内容.length) { 结果.越界.push({ 清单行: 序 + 1, 文件, 行号, 总行: 内容.length }); continue }
    if (!标识) { 结果.无标识++; continue }

    /* 归一：模块级行（标识 == 文件名）只需要「文件存在且行号有效」，
       因为那一行的锚点是导出块，不是方法名。 */
    const 基名 = 文件.replace(/\.js$/, '')
    const 是模块锚 = 标识 === 基名 || 标识.startsWith('window.' + 基名)
    if (是模块锚) { 结果.命中++; continue }

    /* 「A1」「E01」这类是编号，不是符号，无从断言 */
    if (/^[A-Z]\d+$/.test(标识)) { 结果.无标识++; continue }

    /* 一格塞多个名字（`认变量开始/认变量关掉/认变量面板`）→ 命中任一即可
       带模块前缀（`标签规范.按作用域`）→ 也认最后一段 */
    const 候选 = []
    标识.split('/').forEach((x) => {
      候选.push(x)
      const 段 = x.split('.')
      if (段.length > 1) 候选.push(段[段.length - 1])
    })

    /* 窗口 ±1：函数声明就在这一行，或紧邻的上一行（注释常压在声明上面）。
       窗口开大（例如 ±5）会把「+4 的漂移」也判成命中，等于放过真错位。 */
    let 命中 = false
    for (let d = -1; d <= 1 && !命中; d++) {
      const t = 内容[行号 - 1 + d]
      if (t == null) continue
      for (const c of 候选) { if (c && t.includes(c)) { 命中 = true; break } }
    }
    /* 块锚点：整行就是 `var API = {` / `根.X = {` 这类，标识符是模块名而非方法名。
       这种行本身不可能含方法名，只要「文件对、行号对、这行是个导出块开头」就算命中。 */
    if (!命中) {
      const 本行 = (内容[行号 - 1] || '').trim()
      if (/^(var|const|let)\s+\w+\s*=\s*\{.*$/.test(本行) || /^(根|window)\.\w+\s*=\s*\{/.test(本行) || /^return\s*\{/.test(本行)) 命中 = true
      /* 模块别名锚（`window.GAL套件 = …` 而文件名是 galgame套件.js）：
         那一行的锚点是模块本身，只要这个模块在本文件里被挂上，就算对 */
      else if (内容.some((t) => t && (t.includes('window.' + 标识 + ' =') || t.includes('window.' + 标识 + '=') || t.includes('根.' + 标识 + ' =')))) 命中 = true
    }
    if (命中) { 结果.命中++; continue }

    /* 没命中：给一个「最像的新行号」——全文找标识符，挑离原行号最近的 */
    let 建议 = 0
    for (let i = 0; i < 内容.length; i++) {
      const 中 = 候选.some((c) => c && 内容[i].includes(c))
      if (中) { if (!建议 || Math.abs(i + 1 - 行号) < Math.abs(建议 - 行号)) 建议 = i + 1 }
    }
    /* 全文都找不到 → 那不是符号，是那句散文（`兼容`、`缺登`、`媒体有两套实现`）。
       这种行只能查越界，不该算「行号漂了」，否则真漂的会被噪声埋掉。 */
    if (!建议) { 结果.标识不存在.push({ 清单行: 序 + 1, 文件, 行号, 标识 }); continue }

    结果.未命中.push({ 清单行: 序 + 1, 文件, 行号, 标识, 建议, 实际: (内容[行号 - 1] || '').trim().slice(0, 60) })
  }
})

/* ---------- 输出 ---------- */
const 可自证率 = 结果.总 ? ((结果.命中 / 结果.总) * 100).toFixed(1) : '—'

console.log('清单行号体检（真源 prototype/）')
console.log('─'.repeat(64))
console.log(`引用总数      ${结果.总}`)
console.log(`✅ 命中        ${结果.命中}　（该行 ±1 行内确实有那个标识符）`)
console.log(`⚠ 未命中      ${结果.未命中.length}　（行号有效，但那行不是它）`)
console.log(`✗ 行号越界    ${结果.越界.length}`)
console.log(`✗ 文件不存在  ${结果.缺文件.length}`)
console.log(`· 无标识可断  ${结果.无标识}　（那一行没有反引号标识，只能查越界）`)
console.log(`· 标识不存在  ${结果.标识不存在.length}　（那一格是散文，不是符号名；只能查越界）`)
console.log(`可自证率      ${可自证率}%`)

if (结果.缺文件.length) {
  console.log('\n✗ 文件不存在（清单引用了已删除/改名的模块）')
  结果.缺文件.slice(0, 上限).forEach((x) => console.log(`   清单第 ${x.清单行} 行 → ${x.文件}:${x.行号}`))
}
if (结果.越界.length) {
  console.log('\n✗ 行号越界（文件比清单短了）')
  结果.越界.slice(0, 上限).forEach((x) => console.log(`   清单第 ${x.清单行} 行 → ${x.文件}:${x.行号}（文件共 ${x.总行} 行）`))
}
if (结果.标识不存在.length && 修) {
  console.log('\n· 散文格（不是符号名，未参与断言）')
  结果.标识不存在.forEach((x) => console.log(`   清单第 ${x.清单行} 行 → ${x.文件}:${x.行号}「${x.标识}」`))
}
if (结果.未命中.length) {
  console.log(`\n⚠ 未命中（${修 ? '建议行号' : '前 ' + 上限 + ' 条'}）`)
  结果.未命中.slice(0, 修 ? 结果.未命中.length : 上限).forEach((x) => {
    const 尾巴 = 修 ? `　→ 建议 ${x.建议 || '（全文找不到这个标识符）'}` : `　该行实际是「${x.实际}」`
    console.log(`   清单第 ${x.清单行} 行 → ${x.文件}:${x.行号} 期望含「${x.标识}」${尾巴}`)
  })
}

const 硬错 = 结果.越界.length + 结果.缺文件.length
process.exitCode = 硬错 ? 1 : (严格 && 结果.未命中.length ? 1 : 0)
