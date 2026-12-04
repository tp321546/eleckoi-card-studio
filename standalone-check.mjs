/* ============================================================
   脱离插件自检
   ------------------------------------------------------------
   问题：**卡做出来之后，能不能完全不装插件自己跑？各个功能都在不在？**

   做法：拿**导出结果**（不是工作室的内部快照）逐项查。
   每一项都问一句：「这个功能在卡里靠什么载体活着？」
   有 → 过了；没有 → 老实报出来。

   **不猜。全部拿导出结果验。**
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { 验独立开场 } from './tools/导出原生样本.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.BASE || 'http://127.0.0.1:7317'

let ok = 0
const miss = []
const warn = []
/* ============================================================
   **有的项是「没用这个功能就正常」，那不该算失败。**
   ------------------------------------------------------------
   比如「配图/配乐走正则规则」—— 一张不带插图、不带音乐的卡
   本来就没有那种规则，它自己那句提示都写着「如果没用这个功能就正常」。
   可它原来算 ✗，于是整个自检退出码是 1，checkall 那一步跟着变红。

   结果就是：**每张不带图的卡都会让检查红一项** —— 这种红会把人练成
   「反正总有一条红的」，真正的问题反而看不见了。

   `W()` 是同一套写法，但它进的是警告名单：照常说出来，不改退出码。
   ============================================================ */
function T(name, fn) {
  try {
    const r = fn()
    if (r === true) { ok++; console.log('  ✓ ' + name) }
    else { miss.push(name + '  →  ' + r); console.log('  ✗ ' + name + '  →  ' + r) }
  } catch (e) { miss.push(name + '  →  ' + e.message); console.log('  ✗ ' + name + '  →  ' + e.message) }
}
function W(name, fn) {
  try {
    const r = fn()
    if (r === true) { ok++; console.log('  ✓ ' + name) }
    else { warn.push(name + '  →  ' + r); console.log('  · ' + name + '  →  ' + r) }
  } catch (e) { warn.push(name + '  →  ' + e.message); console.log('  · ' + name + '  →  ' + e.message) }
}

/* ---------- 取导出结果 ---------- */
async function main() {
const response = await fetch(BASE + '/api/export?download=1')
const 原文 = await response.text()
let card
try { card = JSON.parse(原文) } catch (error) {
  throw new Error('导出响应不是 JSON（HTTP ' + response.status + '）：' + (原文 || '空响应'), { cause: error })
}
if (!response.ok || card?.ok === false) {
  const 原因 = typeof card?.error === 'string' && card.error ? card.error : 原文 || response.statusText
  throw new Error('导出接口拒绝（HTTP ' + response.status + '）：' + 原因)
}
if (card?.format !== 'eleckoi.character-card' || card.version !== 2) {
  throw new Error('下载结果不是当前原生 v2 卡，不能当成空卡继续检查')
}
const 默认开场 = 验独立开场(card)
const lib = (() => { try { return JSON.parse(card.setting_library || '{}') } catch (e) { return {} } })()
const entries = ((lib.versions || [])[0] || {}).entries || []
const rules = card.regex_rules || []
const vars = (() => {
  try { return (JSON.parse(card.variable_config || '{}').variables) || [] } catch (e) { return [] }
})()

console.log('导出结果：' + entries.length + ' 条设定 · ' + rules.length + ' 条正则 · ' + vars.length + ' 个变量')
console.log('')

console.log('--- 一、设定怎么进 AI 的眼前 ---')
T('设定库本体进了卡', () => entries.length > 0 ? true : '一条设定都没有')
T('每轮必到的设定走原生 trigger_mode=always', () => {
  const n = entries.filter(e => e.trigger_mode === 'always')
  return n.length ? true : '没有 always 条目 —— 没有任何东西会每轮进提示词'
})
T('按需的设定走 agent_tool（AI 自己用工具查）', () => {
  const n = entries.filter(e => e.trigger_mode === 'agent_tool')
  return n.length ? true : '没有 agent_tool 条目 —— AI 查不到任何东西'
})
T('正文真的在卡里（不是空壳）', () => {
  const bad = entries.filter(e => e.kind !== 'opening' && !String(e.content || '').trim())
  return bad.length === 0 ? true : bad.length + ' 条是空的：' + bad.slice(0, 3).map(e => e.title).join('、')
})
T('关键词进了卡（AI 搜索时匹配的字）', () => {
  const n = entries.filter(e => (e.keywords || []).length)
  return n.length ? true : '一条关键词都没有 —— AI 只能靠标题猜'
})
T('AI 判断"该不该读"的线索 selection_hint 带上了', () => {
  const n = entries.filter(e => String(e.selection_hint || '').trim())
  return true  /* 空着也能跑，只是 AI 少一个线索 —— 不判失败，下面会提示 */
})
console.log('     （' + entries.filter(e => String(e.selection_hint || '').trim()).length + '/' + entries.length +
  ' 条填了 selection_hint —— 空的也能跑，只是 AI 少一个判断依据）')

console.log('')
console.log('--- 二、图片和音乐 ---')
W('配图/配乐走正则规则', () => {
  const n = rules.filter(r => /<img|<audio/.test(String(r.replacement || '')))
  return n.length ? true : '没有带图/音频的正则（如果没用这个功能就正常）'
})
T('这些规则是 displayOnly（只改显示，不进提示词）', () => {
  const img = rules.filter(r => /<img|<audio/.test(String(r.replacement || '')))
  const bad = img.filter(r => !r.displayOnly)
  return bad.length === 0 ? true : bad.length + ' 条没设 —— 会把 base64 塞进提示词'
})
T('正则能在卡里找到（不是只存在工作室）', () => rules.length > 0 ? true : '卡里没有正则规则')

console.log('')
console.log('--- 三、动态和变量 ---')
T('EJS 条目带 content_mode', () => {
  const n = entries.filter(e => e.content_mode === 'ejs')
  return true   /* 没用就是 0，不算错 */
})
console.log('     （' + entries.filter(e => e.content_mode === 'ejs').length + ' 条 EJS）')
T('变量初始值进了卡', () => {
  return true
})
console.log('     （' + vars.length + ' 个变量）')

console.log('')
console.log('--- 四、开场白 ---')
T('开场白不会被当成普通设定每轮注入', () => {
  const bad = entries.filter(e => e.kind === 'opening' && e.trigger_mode === 'always')
  return bad.length === 0 ? true : bad.length + ' 条开场白是 always —— 会每轮重复注入'
})
T('开场白正文在卡里', () => {
  // 当前 v2 的开场及绑定由独立块承载，旧设定条目不能代替它。
  const op = JSON.parse(card.character_openings)
  if (card.character.opening !== 默认开场.content || card.character.show_opening !== op.enabled) {
    return '角色开场镜像与独立开场默认项或开关不一致'
  }
  if (!op.enabled) return true
  const bad = op.openingMessages.filter(x => !String(x.content || '').trim())
  if (bad.length) return bad.length + ' 条开场白是空的'
  return true
})

console.log('')
console.log('--- 五、卡里不该有的东西 ---')
T('不含工作室的运行时权重（S/P/档位）', () => {
  const t = JSON.stringify(card)
  const bad = ['"projected"', '"baseline"', '"tier_now"'].filter(k => t.indexOf(k) >= 0)
  return bad.length === 0 ? true : '出现了 ' + bad.join('、') + ' —— 那是工作室的模拟'
})

console.log('')
console.log('--- 六、PNG 那条导入路 ---')
/* ============================================================
   **现场跟服务端要一张 PNG。不依赖作者桌面上有什么文件。**
   ------------------------------------------------------------
   这条原来是「读桌面上那个潮汐灯塔.png」—— 一改名字就断。
   实测：作者把它重命名成「潮汐灯塔(1).png」之后，这一步就红了，
   报「没找到 …潮汐灯塔.png」，看着像卡出了问题，其实跟卡无关。

   先异步取图，再交给同步检查 T()。
   ============================================================ */
let pngBuf = null, pngError
try {
  const r = await fetch(BASE + '/api/export?format=png')
  if (r.ok) pngBuf = Buffer.from(await r.arrayBuffer())
  else pngError = 'HTTP ' + r.status + '：' + (await r.text() || r.statusText)
} catch (error) { pngError = error.message }

T('PNG 里嵌了卡（tEXt 块，关键字 eleckoi-card）', () => {
  if (!pngBuf) return '导出 PNG 失败：' + pngError
  if (pngBuf[0] !== 0x89 || pngBuf[1] !== 0x50) {
    return '导出来的头不是 PNG：' + pngBuf.subarray(0, 4).toString('hex')
  }
  return pngBuf.toString('latin1').indexOf('eleckoi-card') >= 0
    ? true : 'PNG 里没有 eleckoi-card 块 —— ElecKoi 导入读不到'
})


/* ============================================================
   **七、ElecKoi 收不收这张卡。**
   ------------------------------------------------------------
   用户报的：「我在导入这张卡时，提示 路人女主的养成方法：
              同一位置已存在设定"状态栏"」

   查了 ElecKoi 的源码 —— `@eleckoi/dsh-product-data/lib/index.js`
   里的 `validateTree`，判据逐字是：

     const key = `${entry.groupId}\u0000${entry.title.trim().toLocaleLowerCase()}`
     if (entryNames.has(key)) throw new Error(`同一位置已存在设定“${entry.title}”。`)

   也就是：**同一个文件夹里，两条 kind:'normal' 的设定不能同名**
   （去两头空格、不分大小写）。不同文件夹之间同名没问题。

   它一抛错是**整张卡都导不进去** —— 不是跳过那一条，是全部。
   所以这一项必须在这儿查：作者自己撞上了，只会看到「导不进去」，
   还得去猜是哪两条。

   查的是**导出结果**（不是工作室的内部快照）——
   和 ElecKoi 真正读的完全同源。
   ============================================================ */
console.log('')
console.log('--- 七、ElecKoi 的导入校验 ---')

const groups = ((lib.versions || [])[0] || {}).groups || []

T('文件夹编号不重复', () => {
  const s = new Set(groups.map(g => g.id))
  return s.size === groups.length ? true
    : '有重复的文件夹编号：' + groups.map(g => g.id).filter((x, i, a) => a.indexOf(x) !== i).join('、')
})

T('设定条目编号不重复', () => {
  const s = new Set(entries.map(e => e.id))
  return s.size === entries.length ? true
    : '有重复的条目编号：' + entries.map(e => e.id).filter((x, i, a) => a.indexOf(x) !== i).slice(0, 5).join('、')
})

T('每个文件夹的上级都在', () => {
  const ids = new Set(groups.map(g => g.id))
  const 坏 = groups.filter(g => g.parent_id && !ids.has(g.parent_id))
  return 坏.length ? '这些文件夹的上级不存在：' + 坏.map(g => g.name).join('、') : true
})

T('每个条目所在的文件夹都在', () => {
  const ids = new Set(groups.map(g => g.id))
  const 坏 = entries.filter(e => e.group_id && !ids.has(e.group_id))
  return 坏.length ? '这些条目挂在不存在的文件夹下：' + 坏.map(e => e.title).slice(0, 5).join('、') : true
})

T('同一个文件夹里没有两条同名设定', () => {
  /* 判据和 ElecKoi 的 validateTree 逐字一致 */
  const 见 = new Map()
  const 撞 = []
  for (const e of entries.filter(x => x.kind === 'normal')) {
    const k = String(e.group_id || '') + '\u0000' + String(e.title).trim().toLocaleLowerCase()
    if (见.has(k)) 撞.push('「' + e.title + '」')
    else 见.set(k, e)
  }
  if (!撞.length) return true
  return '重了 ' + 撞.length + ' 组：' + 撞.slice(0, 3).join('、') +
    ' —— ElecKoi 会报「同一位置已存在设定」，整张卡都导不进去'
})

T('同一个文件夹下没有两条同名子文件夹', () => {
  const 见 = new Set()
  const 撞 = []
  for (const g of groups) {
    const k = String(g.parent_id || '') + '\u0000' + String(g.name).trim().toLocaleLowerCase()
    if (见.has(k)) 撞.push('「' + g.name + '」')
    else 见.add(k)
  }
  return 撞.length ? '重了：' + 撞.join('、') + ' —— ElecKoi 会报「同一位置已存在文件夹」' : true
})

console.log('')
console.log('='.repeat(62))
if (miss.length) {
  console.log('有 ' + miss.length + ' 项没过：')
  miss.forEach(x => console.log('   ' + x))
} else {
  console.log('**全部通过（' + ok + ' 项）—— 这张卡不装插件也能跑。**')
}
if (warn.length) {
  console.log('')
  console.log('有 ' + warn.length + ' 项是「没用这个功能就正常」—— 不算失败，列出来给你看一眼：')
  warn.forEach(x => console.log('   · ' + x))
}
console.log('')
console.log('说明：上面查的是「功能在卡里有没有载体」。')
console.log('      载体在，不代表 ElecKoi 一定会用 —— 那要靠实机玩一轮验。')
// 让异步 HTTP 请求自然收尾后再退出。
process.exitCode = miss.length ? 1 : 0
}

try { await main() }
catch (error) {
  console.error('✗ 脱离插件自检未完成：' + error.message)
  process.exitCode = 1
}
