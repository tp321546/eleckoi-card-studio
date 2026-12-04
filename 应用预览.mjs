#!/usr/bin/env node
/* ============================================================
   应用预览.mjs · 把「应用页模板」生成出来的页面落成一个能直接打开的预览页
   ------------------------------------------------------------
   为什么要有它：
     · 条例第十七条要求每块积木/模板「看得见它长什么样」——
       光看源码看不出，得真渲染一遍；
     · 联调页（__ele/debug.html）要**贴一段 HTML** 才能跑，
       所以得先有个地方把生成结果吐出来；
     · 截图（cdp.mjs shot）也需要一个可访问的地址。

   生成物放在 prototype/__ele/ 下（那是工作室服务里专门放
   mock/联调页的地方）。**文件名必须是 ASCII** —— 工作室服务端的
   静态路由对中文名做过处理了，但别在这上面赌（见 LESSONS E-018）。

   用法：
     node 应用预览.mjs                      # 列出所有模板
     node 应用预览.mjs setup-wizard         # 生成这一个
     node 应用预览.mjs --全部               # 全部生成一遍

   生成完直接看：
     http://127.0.0.1:7317/__ele/app-<模板id>.html
   ============================================================ */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const HERE = dirname(fileURLToPath(import.meta.url))
const 出目录 = join(HERE, 'prototype', '__ele')

/* ============================================================
   把 apps.js 放进一个最小沙箱里跑 —— 它只依赖 esc()（本来在 app.js 里）。
   别去动浏览器那套：这里只要「生成函数能跑」。
   ============================================================ */
function 装载() {
  const ctx = {
    console,
    esc: (t) => String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
    STORE: { saveApps() {} },
    window: {},
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, getElementById: () => null },
  }
  ctx.globalThis = ctx
  vm.createContext(ctx)
  vm.runInContext(readFileSync(join(HERE, 'prototype', 'apps.js'), 'utf8'), ctx)
  return ctx
}

const 参数 = process.argv.slice(2)
const ctx = 装载()
const 模板们 = ctx.APP_模板

if (!参数.length) {
  console.log('模板 ' + 模板们.length + ' 个：')
  模板们.forEach((t) => console.log('  ' + String(t.id).padEnd(14, ' ') + ' ' + t.名 + '　—　' + t.一句))
  console.log('')
  console.log('生成一个： node 应用预览.mjs <id>      全部： node 应用预览.mjs --全部')
  process.exit(0)
}

const 要 = 参数.includes('--全部') ? 模板们 : 模板们.filter((t) => t.id === 参数[0])
if (!要.length) {
  console.log('✗ 没这个模板：' + 参数[0])
  console.log('  有这些：' + 模板们.map((t) => t.id).join('、'))
  process.exit(1)
}
if (!existsSync(出目录)) {
  console.log('✗ 没有 ' + 出目录 + ' —— 先起一次工作室（node server.mjs）')
  process.exit(1)
}

let 坏 = 0
for (const t of 要) {
  const 名 = 'app-' + t.id + '.html'
  try {
    const html = String(t.生成(ctx.app参数({ 模板: t.id, 参数: {} })))
    if (html.length < 120) throw new Error('生成出来只有 ' + html.length + ' 字')
    writeFileSync(join(出目录, 名), html, 'utf8')
    console.log('✓ ' + String(t.名).padEnd(12, ' ') + ' → prototype/__ele/' + 名 + '（' + html.length + ' 字）')
  } catch (e) {
    console.log('✗ ' + t.id + '：' + ((e && e.message) || e))
    坏++
  }
}
console.log('')
console.log('打开（工作室起着的时候）：')
要.forEach((t) => console.log('  http://127.0.0.1:7317/__ele/app-' + t.id + '.html'))
console.log('截图： node cdp.mjs shot <名字> http://127.0.0.1:7317/__ele/app-<id>.html')
process.exit(坏 ? 1 : 0)
