/* ============================================================
   vault-audit.mjs · 卡的数据体检
   ------------------------------------------------------------
   以前 checkall 里跑的是 diffcheck.mjs —— **那不是体检，是还原工具**。
   它拿 vault 跟"造示例卡时的原始数据"比，报告"漂移 16 条"，
   而卡本来就演化了，这个数字没有任何意义，只会让人以为出了问题。

   这个脚本干两件事：
     ① **看问题** —— 空正文、该有关键词却没有、标题重复、连线指向不存在的条目
     ② **看变化** —— 和上次确认过的快照比，改动一条条列出来

   用法：  node vault-audit.mjs            体检 + 和快照比
           node vault-audit.mjs --accept   把当前状态记成新快照
   ============================================================ */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.BASE || 'http://127.0.0.1:7317'
const SNAP = path.join(HERE, 'vault-snapshot.json')
const 接受 = process.argv.includes('--accept')

let state
try { state = await (await fetch(BASE + '/api/state')).json() }
catch (e) { console.log('取不到卡（服务器在跑吗？）：' + e.message); process.exit(1) }

const es = state.entries || []
const shorts = new Set(es.map(e => e.short))
const 硬伤 = []   /* 会让卡坏掉的 */
const 建议 = []   /* 作者自己判断的 */
const 问题 = 硬伤
const 改过 = []
const 新的 = []

/* ---------- ① 问题 ---------- */
const 标题 = {}
es.forEach(e => {
  const t = String(e.title || '').trim()
  if (e.kind === 'opening') return
  if (!String(e.body || '').trim()) 问题.push(e.short + ' ' + t + '：正文是空的')
  if (t && 标题[t]) 问题.push(e.short + ' ' + t + '：和别人重名（' + 标题[t] + '）')
  if (t) 标题[t] = e.short
  /* 按需的条目靠"标题 + 别名"让 AI 搜得到。
     **注意：关键词是引擎推导的，不存盘；selection_hint 工作室没有这个字段。**
     所以这里只能查别名，别的查不了。 */
  const flags = e.flags || []
  if (flags.indexOf('always') < 0 && e.kind !== 'opening') {
    const al = (e.aliases || []).filter(x => String(x).trim() && String(x).trim() !== t)
    if (!al.length) 建议.push(e.short + ' ' + t + '：按需条目，一个别名都没有 —— 玩家不叫得和你一模一样就搜不到')
  }
})
es.forEach(e => {
  (e.links || []).forEach(l => {
    if (l.to && !shorts.has(l.to)) 问题.push(e.short + ' ' + String(e.title) + '：连线指向不存在的 ' + l.to)
  })
})

/* ---------- ② 变化 ---------- */
const 现在的 = {}
es.slice().sort((a, b) => String(a.short).localeCompare(String(b.short))).forEach(e => {
  现在的[e.short] = {
    board: e.board, sub: e.sub, title: e.title,
    importance: e.importance, flags: e.flags,
    keywords: e.keywords || [], when: e.when || '', seq: e.seq == null ? null : e.seq,
    正文长度: String(e.body || '').length
  }
})

if (existsSync(SNAP)) {
  let 旧 = {}
  try { 旧 = JSON.parse(readFileSync(SNAP, 'utf8')) } catch (e) {}
  Object.keys(现在的).forEach(k => {
    if (!旧[k]) { 新的.push(k + ' ' + 现在的[k].title); return }
    const a = JSON.stringify(旧[k]), b = JSON.stringify(现在的[k])
    if (a !== b) {
      const 变了 = Object.keys(现在的[k]).filter(f => JSON.stringify(旧[k][f]) !== JSON.stringify(现在的[k][f]))
      改过.push(k + ' ' + 现在的[k].title + '：' + 变了.join(', '))
    }
  })
} else {
  新的.push('（第一次跑，还没有快照）')
}

/* ---------- 一个说出来就够的结构性问题 ---------- */
if (es.some(e => (e.flags || []).indexOf('always') < 0 && e.kind !== 'opening')) {
  建议.push('（整体）工作室没有 selection_hint 这个字段 —— 它是 AI 判断「该不该读这条」的唯一线索，' +
    '现在作者写不了。所有按需条目都少这一个线索。')
}

/* ---------- 输出 ---------- */
console.log('卡里 ' + es.length + ' 条')
if (硬伤.length) {
  console.log('')
  console.log('**硬伤 ' + 硬伤.length + ' 处（会让卡坏掉）**：')
  硬伤.slice(0, 8).forEach(x => console.log('   ✗ ' + x))
  if (硬伤.length > 8) console.log('   …还有 ' + (硬伤.length - 8) + ' 处')
}
if (建议.length) {
  console.log('')
  console.log('建议 ' + 建议.length + ' 处（你自己判断要不要改）：')
  建议.slice(0, 6).forEach(x => console.log('   · ' + x))
  if (建议.length > 6) console.log('   …还有 ' + (建议.length - 6) + ' 处')
}
if (!硬伤.length && !建议.length) console.log('没发现问题')
if (改过.length || 新的.length) {
  console.log('')
  console.log('和上次快照比：改过 ' + 改过.length + ' 条，新增 ' + 新的.length + ' 条')
  改过.slice(0, 6).forEach(x => console.log('   ~ ' + x))
  新的.slice(0, 6).forEach(x => console.log('   + ' + x))
  if (改过.length > 6 || 新的.length > 6) console.log('   …（只列了前几条）')
} else if (existsSync(SNAP)) {
  console.log('和上次快照一模一样')
}
console.log('')
console.log('合计：硬伤 ' + 硬伤.length + ' · 建议 ' + 建议.length + ' · 改动 ' + 改过.length + ' · 新增 ' + 新的.length)

if (接受) {
  writeFileSync(SNAP, JSON.stringify(现在的, null, 2), 'utf8')
  console.log('已记成新快照（下次改动就会显出来）')
}
process.exitCode = 硬伤.length ? 1 : 0   /* 让进程自己退 —— process.exit 会撞 libuv 断言 */
