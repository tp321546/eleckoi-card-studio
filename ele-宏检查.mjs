#!/usr/bin/env node
/* ============================================================
   ele-宏检查.mjs · 照 ElecKoi 的判定，验「还会不会抛宏运行时错」
   ------------------------------------------------------------
   照抄的三处（都在 app.asar 里）：

     RegexRuleProcessor.ts  ruleAppliesToSurface()
       surface==='Prompt' → rule.promptOnly || (target==='SettingContent' && !displayOnly && !promptOnly)

     RegexRuleProcessor.ts  applyRule() 里的 expand()
       if (!value.includes('{{')) return value
       if (!options.expandMacros) throw new Error('Regex rule ' + rule.id + ' requires the macro runtime')

     dsh-product-data/src/index.ts
       设定内容进提示词那条路调 transformCollectionSurface(…, 'SettingContent', 'Prompt')
       —— **这一处没给 expandMacros**，所以替换里只要有 {{ 就抛。

   这个脚本把「会走提示词路」的规则里的 {{ 全找出来：
   有 → 那张卡一发消息就报错；没有 → 结构上不可能再抛这个错。

   用法：node ele-宏检查.mjs <目录或单个卡.json>
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'

const 会走提示路 = (r) => !!(r.promptOnly || (!r.displayOnly && !r.promptOnly))

/** 门 1：替换里有 {{ 就够呛（applyRule 拿到的 replacement 会过 expand） */
function 查一张(卡) {
  const 坏 = []
  const 提示路 = []
  ;(卡.regex_rules || []).forEach((r) => {
    if (!会走提示路(r)) return
    提示路.push(r)
    const 文本 = String(r.replacement || '')
    const 模式 = String(r.pattern || '')
    const 宏替 = [...new Set((文本.match(/\{\{[^{}]{0,80}\}\}/g) || []).map((x) => x.slice(0, 60)))]
    const 宏模 = [...new Set((模式.match(/\{\{[^{}]{0,80}\}\}/g) || []).map((x) => x.slice(0, 60)))]
    if (宏替.length || 宏模.length) 坏.push({ id: r.id, 名: r.name, 替宏: 宏替, 模宏: 宏模 })
  })
  return { 提示路: 提示路.length, 坏 }
}

const 目标 = process.argv[2]
const 文件们 = fs.statSync(目标).isDirectory()
  ? fs.readdirSync(目标).filter((f) => f.endsWith('.json')).map((f) => path.join(目标, f))
  : [目标]

let 总 = 0
for (const p of 文件们) {
  let 卡
  try { 卡 = JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { console.log(path.basename(p) + '　★ 读不了：' + e.message); continue }
  const 果 = 查一张(卡)
  总 += 果.坏.length
  const 名 = path.basename(p, '.json')
  if (果.坏.length) {
    console.log('★ ' + 名.padEnd(26) + '会走提示词的规则 ' + 果.提示路 + ' 条，其中 ' + 果.坏.length + ' 条含宏 → **一发消息就抛错**')
    果.坏.forEach((x) => console.log('     ' + String(x.id).padEnd(6) + String(x.名).slice(0, 22).padEnd(24) + (x.替宏.join(' ') + ' ' + x.模宏.join(' ')).slice(0, 90)))
  } else {
    console.log('✓ ' + 名.padEnd(26) + '会走提示词的规则 ' + 果.提示路 + ' 条，**0 条含宏**')
  }
}
console.log('')
console.log(总 === 0 ? '结论：结构上不可能再抛 "requires the macro runtime"' : '结论：还有 ' + 总 + ' 条会抛，得继续修')
