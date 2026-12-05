#!/usr/bin/env node
/* ============================================================
   校验制卡格式.mjs · 命令行版的「制卡格式校验」
   ------------------------------------------------------------
   为什么有它：这个判据原来只活在**一键制卡跑完那一刻**（server.mjs 的
   查制卡格式 → 界面画成体检条 + 逐条徽标）。作者/下一个 AI 想「离线核一遍
   刚写的那几条」时没有命令可跑 —— 冷启动演练里就卡在这儿（手册的 DoD
   第 3 条只能写「去界面看」）。

   **判据只有一份，别在这儿重写：**
     · 制卡格式     server.mjs 的 查制卡格式()  —— 按记号抠段，
                    和 tests/72-制卡格式.js 用的是同一套抠法（记号被改了就直接报错，
                    绝不静默跳过 —— 那会变成一条永远绿的假检查）
     · 关键词长句   kwcheck.mjs 的 查关键词独特长句（直接 import）

   用法：
     node 校验制卡格式.mjs <工程目录>        # 读 <工程>/vault/runtime-card.json
                                            # （没有就读 <工程>/vault/entries/（递归）的 .md）
     node 校验制卡格式.mjs <卡.json>         # 读卡里 setting_library（是 JSON 字符串）
     node 校验制卡格式.mjs <路径> --galgame   # 强按 galgame 口径查（默认自动判断）
     node 校验制卡格式.mjs <路径> --normal    # 强按普通卡口径查
     node 校验制卡格式.mjs <路径> --安静       # 只报红黄行（不列绿）

   退出码：红 > 0 → 1；读不到判据/文件 → 2；全绿 → 0。
   ============================================================ */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { 查关键词独特长句 } from './kwcheck.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const 参 = process.argv.slice(2)
const 路径 = 参.filter((x) => !x.startsWith('--'))[0]
const 强GAL = 参.includes('--galgame')
const 强普通 = 参.includes('--normal')
const 安静 = 参.includes('--安静')

if (!路径) {
  console.error('用法：node 校验制卡格式.mjs <工程目录 或 卡.json> [--galgame|--normal] [--安静]')
  process.exit(2)
}
const 目标 = resolve(路径)
if (!existsSync(目标)) { console.error('找不到：' + 目标); process.exit(2) }

/* ---------- 判据①：制卡格式（从 server.mjs 抠段，唯一一份） ---------- */
function 取制卡校验(词判据) {
  const 源 = readFileSync(join(HERE, 'server.mjs'), 'utf8')
  const 起 = 源.indexOf('===== 制卡格式校验：起')
  const 止 = 源.indexOf('===== 制卡格式校验：止')
  if (起 < 0 || 止 < 0 || 止 <= 起) {
    throw new Error('server.mjs 里抠不到「制卡格式校验」那一段（记号被改了？）')
  }
  const 段 = 源.slice(源.indexOf(String.fromCharCode(10), 起) + 1, 源.lastIndexOf(String.fromCharCode(10), 止))
  const 首 = 段.indexOf('function 查制卡格式')
  const 末 = 段.lastIndexOf(String.fromCharCode(10) + '}')
  if (首 < 0 || 末 <= 首) throw new Error('抠出来的段里没有完整的 查制卡格式()')
  return new Function('查关键词独特长句', 'return (' + 段.slice(首, 末 + 2) + ')')(词判据)
}
let 查制卡格式 = null
try { 查制卡格式 = 取制卡校验(查关键词独特长句) }
catch (e) { console.error('✗ ' + e.message); process.exit(2) }

/* ---------- 读输入：卡.json / 工程目录 ---------- */
/* 卡的 group_id 就是板块/子板块：g-entity-person-main → entity / person_main
   （导出的卡里没有 board/sub 字段，只有这个组路径） */
function 从组路径拆(group_id) {
  const s = String(group_id || '').replace(/^g-/, '')
  if (!s) return { 板块: '', 子板块: '' }
  const 段 = s.split('-')
  return { 板块: 段[0] || '', 子板块: 段.slice(1).join('_') }
}
function 条目从卡(card) {
  const lib = (typeof card.setting_library === 'string') ? JSON.parse(card.setting_library) : card.setting_library
  const vs = (lib && lib.versions) || []
  const 列 = []
  for (const v of vs) for (const e of (v.entries || [])) 列.push(e)
  if (!列.length && lib && Array.isArray(lib.entries)) 列.push(...lib.entries)
  return 列.map((e) => {
    const g = 从组路径拆(e.group_id)
    return {
      临时号: e.id || '',
      标题: e.title || '',
      板块: g.板块, 子板块: g.子板块,
      摘要: e.agent_selection_hint || e.digest || '',
      关键词: e.keywords || e.aliases || [],
      正文: e.content || e.body || ''
    }
  })
}
/* 工程目录：优先 vault/runtime-card.json（服务端每次写盘都会刷它，是最新的一份），
   没有才去读 vault/entries/（递归）的 .md（只认最简 YAML 头：key: value 和 - 列表项）。 */
function 从工程(dir) {
  const rc = join(dir, 'vault', 'runtime-card.json')
  if (existsSync(rc)) {
    const j = JSON.parse(readFileSync(rc, 'utf8'))
    if (Array.isArray(j.entries) && j.entries.length) {
      return { 来源: 'vault/runtime-card.json', 模式: 工程模式(dir), 条目: j.entries.map((e) => ({
        临时号: e.short || e.id || '', 标题: e.title || '',
        板块: e.board || '', 子板块: e.sub || '',
        摘要: e.digest || '', 关键词: e.aliases || [],
        正文: e.body || (e.content && (e.content.text || e.content.body)) || ''
      })) }
    }
  }
  const 根 = join(dir, 'vault', 'entries')
  if (!existsSync(根)) throw new Error('这个目录里既没有 vault/runtime-card.json，也没有 vault/entries/：' + dir)
  const 文件 = []
  const 走 = (d) => {
    for (const x of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, x.name)
      if (x.isDirectory()) 走(p)
      else if (x.name.endsWith('.md')) 文件.push(p)
    }
  }
  走(根)
  文件.sort()
  const 条目 = 文件.map((p) => {
    const 文 = readFileSync(p, 'utf8')
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(文)
    const 头 = m ? m[1] : ''
    const 体 = m ? 文.slice(m[0].length) : 文
    const 取 = (k) => {
      const r = new RegExp('^' + k + ':\\s*(.*)$', 'm').exec(头)
      if (!r) return ''
      return String(r[1]).trim().replace(/^"|"$/g, '')
    }
    const 取列 = (k) => {
      const 头归 = 头.replace(/\r\n/g, '\n')
      const 块 = new RegExp('^' + k + ':\\s*\\n((?:[ \\t]*-[ \\t]*.*\\n?)+)', 'm').exec(头归 + '\n')
      if (!块) return []
      return 块[1].split('\n').map((x) => x.replace(/^[ \t]*-[ \t]*/, '').trim().replace(/^"|"$/g, '')).filter(Boolean)
    }
    return { 临时号: 取('short'), 标题: 取('title'), 板块: 取('board'), 子板块: 取('sub'),
      摘要: 取('digest'), 关键词: 取列('aliases'), 正文: 体.trim() }
  })
  return { 来源: 'vault/entries/**.md（' + 文件.length + ' 个文件）', 模式: 工程模式(dir), 条目 }
}
function 工程模式(dir) {
  const p = join(dir, 'vault', 'storymap.json')
  try { return JSON.parse(readFileSync(p, 'utf8')).模式 === 'galgame' ? 'galgame' : 'normal' } catch (e) { return '' }
}
/* 卡 JSON：galgame 与否从变量名认（好感度_（旧名 心轴_） / 心墙_ / 玩_ / 旗_） */
function 卡是不是galgame(card) {
  try {
    const vc = typeof card.variable_config === 'string' ? JSON.parse(card.variable_config) : card.variable_config
    const 名 = ((vc && vc.variables) || []).map((v) => String(v.title || v.name || ''))
    /* 好感度_ 是新名，心轴_ 是旧名：两套都认（P20 术语统一） */
    return 名.some((n) => /^(好感度_|心轴_|心墙_|玩_|旗_|次数_)/.test(n))
  } catch (e) { return false }
}

let 读数 = null
const 是目录 = statSync(目标).isDirectory()
if (是目录) 读数 = 从工程(目标)
else {
  const j = JSON.parse(readFileSync(目标, 'utf8'))
  const card = j.card || j
  读数 = { 来源: basename(目标), 模式: '', 条目: 条目从卡(card) }
  读数.模式 = 卡是不是galgame(card) ? 'galgame' : 'normal'
}
const 是GAL = 强GAL ? true : (强普通 ? false : 读数.模式 === 'galgame')

/* ---------- 跑判据 ---------- */
const 果 = 查制卡格式({ 条目: 读数.条目 }, { galgame: 是GAL })
console.log('══ ' + basename(目标) + ' ══')
console.log('来源：' + 读数.来源 + '　·　' + 读数.条目.length + ' 条　·　' +
  (是GAL ? 'galgame 口径' : '普通卡口径') + (强GAL || 强普通 ? '（命令行指定）' : '（自动判断）'))
const 标 = { 红: '红', 黄: '黄', 绿: '绿' }
for (const x of 果.逐条) {
  if (安静 && x.级别 === '绿') continue
  const 头 = '  ' + (x.级别 === '绿' ? '✓' : (x.级别 === '红' ? '✗' : '!')) + ' [' + x.级别 + '] ' +
    (x.临时号 ? x.临时号 + ' ' : '') + x.标题 + '（' + x.板块 + '，' + x.字数 + ' 字）'
  console.log(头)
  for (const 缺 of (x.缺 || [])) console.log('        · ' + 缺)
}
console.log('')
console.log(果.话 + '　·　' + (果.红 > 0 ? '有红 —— 不算通过' : '没有红 —— 通过'))
console.log('口径：' + 果.口径)
process.exitCode = 果.红 > 0 ? 1 : 0
