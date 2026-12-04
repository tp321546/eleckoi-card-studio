#!/usr/bin/env node
/* ============================================================
   富消息复现台.mjs · 在本地把「ElecKoi 渲染一条富消息」整套复刻出来
   ------------------------------------------------------------
   **为什么需要它。**

   重前端卡（租借男友、道渊那种）出问题的时候，只能靠玩家在 ElecKoi 里试，
   而那边看不见 DOM、看不见报错、也没法打断点。
   结果就是「改了但没效果」和「点了没反应」两头猜。

   这个台子把这些**原样搬进浏览器**，于是能真跑、能断言：

     · ElecKoi 的引导脚本（连它往富文档里注入的那 13 个库一起：
       jquery / lodash / vue / pixi / showdown / toastr / tailwind …）
     · 父窗口那半边：按通道收高度、宽度变了把高度打回 1、
       出错就把整个 iframe 换成错误框
     · 消息行结构 `.message-flow-row[data-index]`（兼容层就靠它读整段聊天）

   **实测它一次抓出五个问题**（2026-05）：
     ① 兼容层只给一条消息 → 卡一直「等待剧情内容」
     ② 高度两边打架（1 ↔ 150 反复跳）→ 界面黑屏
     ③ 变量快照一直是空的（同一个作用域里 `var 快照 = {}` 又声明了一遍）
     ④ `eventOn` 返回的东西没有 `.stop()` → 卡卸载时报错 → 界面被换成错误框
     ⑤ `generateRaw` 压根没实现 → 卡里的「外接 API」用不了

   用法：

     node 富消息复现台.mjs                 # 默认拿 ka-最终/租借男友.json 造台
     node 富消息复现台.mjs <卡.json>

   然后起工作台（7799）、用 cdp.mjs 打开 /__ele/parent.html 跑断言。

   生成物都在 prototype/__ele/ 下面（已在检查器的跳过名单里）。
   **要放在 prototype/ 下面** —— 工作台就是从这里对外发的。
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const 这里 = path.dirname(fileURLToPath(import.meta.url))
const 台 = path.join(这里, 'prototype', '__ele')
const 卡路 = process.argv[2] || path.join(这里, '卡.json')
/* ElecKoi 装在哪儿：按常见位置找一遍，找不到就让作者改这一行 */
function 找库根() {
  const 试的 = [
    'G:\\ElecKoi\\resources\\app.asar\\node_modules\\@eleckoi\\dsh-client-html-resources\\dist\\assets',
    'C:\\ElecKoi\\resources\\app.asar\\node_modules\\@eleckoi\\dsh-client-html-resources\\dist\\assets',
  ]
  for (const p of 试的) if (fs.existsSync(p)) return p
  return ''
}
const 库根 = 找库根()
const 库们 = ['jquery.min.js','jquery-ui.min.js','jquery-ui-touch-punch.min.js','lodash.min.js','pixi.min.js','showdown.min.js','toastr.min.js','vue.global.prod.js','vue-router.global.prod.js','tailwind-browser.global.js','yaml.global.js','zod.global.js','document-parsers.global.js']

/* ---------- ① 把 ElecKoi 的库拷过来 ---------- */
fs.mkdirSync(path.join(台, 'libs'), { recursive: true })
let 拷 = 0
for (const f of 库们) {
  const 源 = path.join(库根, f)
  const 去 = path.join(台, 'libs', f)
  if (!库根 || !fs.existsSync(源)) continue
  if (!fs.existsSync(去) || fs.statSync(去).size !== fs.statSync(源).size) fs.copyFileSync(源, 去)
  拷 += 1
}
console.log('  ① 库：' + 拷 + '/' + 库们.length + (库根 ? '' : '　★ 没找到 ElecKoi 的安装位置，改 找库根() 里那两行'))

/* ---------- ② ElecKoi 的注入块（照抄它的结构） ---------- */
function 注入块(通道) {
  const 头 = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    '<style>html,body{margin:0;padding:0;min-width:0;background:transparent;overflow:hidden}body{overflow-wrap:anywhere}img,video,canvas{max-width:100%}</style>'
  const 库 = 库们.map((f) => '<script src="/__ele/libs/' + f + '"></scr' + 'ipt>').join('')
  /* 这一整段是从 web-client 里那段模板抄下来的（channel / 报错上报 / rich 高度那几块） */
  const 脚 = ['<script>','(() => {','  const channel=' + JSON.stringify(通道) + ';',
    "  const send=(type,payload={})=>parent.postMessage({type,channel,...payload},'*');",
    "  const report=error=>send('eleckoi:frontend-error',{message:error?.message||String(error),stack:error?.stack||''});",
    '  window.ElecKoiFrontendContext=null;',
    "  addEventListener('error',event=>report(event.error||new Error(event.message)));",
    "  addEventListener('error',event=>{if(event.target!==window&&event.target?.tagName)report(new Error('资源加载失败: '+(event.target.src||event.target.href||event.target.tagName)));},true);",
    "  addEventListener('unhandledrejection',event=>report(event.reason));",
    '  window.ElecKoiLibraries={ready:true,versions:{}};',
    "  const ready=()=>send('eleckoi:frontend-ready');",
    "  if(document.readyState==='loading')addEventListener('DOMContentLoaded',ready,{once:true});else ready();",
    '  let scheduled=false;',
    "  const measure=()=>{scheduled=false;send('eleckoi:rich-height',{height:Math.max(1,Math.ceil(document.body?.scrollHeight||0))});};",
    '  const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(measure);}};',
    '  const observe=()=>{const mutation=new MutationObserver(schedule);mutation.observe(document.body,{childList:true,subtree:true,attributes:true,characterData:true});',
    "    const resize=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;resize?.observe(document.body);",
    "    document.fonts?.addEventListener('loadingdone',schedule);schedule();",
    "    addEventListener('pagehide',()=>{mutation.disconnect();resize?.disconnect();}, {once:true});};",
    "  addEventListener('resize',schedule);document.addEventListener('load',schedule,true);",
    "  if(document.readyState==='loading')addEventListener('DOMContentLoaded',observe,{once:true});else observe();",
    '})();','</scr' + 'ipt>'].join(String.fromCharCode(10))
  return 头 + 库 + 脚
}
/* PO()：ElecKoi 是把注入块插在 <head> 后面的 */
function 组装(作者文, 通道) {
  const 块 = 注入块(通道)
  if (/<head\b[^>]*>/i.test(作者文)) return 作者文.replace(/<head\b[^>]*>/i, (m) => m + 块)
  if (/<html\b[^>]*>/i.test(作者文)) return 作者文.replace(/<html\b[^>]*>/i, (m) => m + '<head>' + 块 + '</head>')
  return '<!doctype html><html><head>' + 块 + '</head><body>' + 作者文 + '</body></html>'
}

/* ---------- ③ 从卡里取那份界面，拼出每一条消息的文档 ---------- */
const 卡 = JSON.parse(fs.readFileSync(卡路, 'utf8'))
const 规 = (卡.regex_rules || []).filter((r) => String(r.replacement || '').includes('eleckoi-tavern-shim'))[0]
if (!规) { console.log('  ★ 这张卡里没有兼容层 —— 没什么可复现的'); process.exit(0) }
const 替 = String(规.replacement).trim()
let 内 = 替.slice(替.indexOf(String.fromCharCode(10)) + 1, 替.lastIndexOf(String.fromCharCode(10))).trim()
/* 卡里那个 CDN 地址换成本地（网络不稳，而且我们要能改它） */
const 外链 = /[\u4e00-\u9fa5a-zA-Z0-9_\-./:]+index\.html/.exec(内)
if (外链) 内 = 内.split(外链[0]).join('/__ele/page/index.html')

/* 四条消息：玩家→AI→玩家→AI。第一条 AI 那条是「开场」，最后一条是「AI 回复后」。 */
const 变量 = JSON.stringify({ 时间: { 当前日期时间: '10月8日 19:00', 当前星期: '周三' }, 玩家名: '' })
const 消息 = [
  { 角色: 'user', 文: '（开始）' },
  { 角色: 'assistant', 文: '<maintext>沈千金把车钥匙丢过来。</maintext>' + String.fromCharCode(10) + '<content>' + String.fromCharCode(10) + '沈千金斜倚门框：「今天，你是我的。」' + String.fromCharCode(10) + '</content>' },
  { 角色: 'user', 文: '我叫小明。' },
  { 角色: 'assistant', 文: '<maintext>她挑了挑眉。</maintext>' + String.fromCharCode(10) + '<content>' + String.fromCharCode(10) + '沈千金轻笑：「小明，记住了。」' + String.fromCharCode(10) + '</content>' },
]
const 文档 = 消息.map((m, i) => {
  if (m.角色 !== 'assistant') return null
  let 文 = 内.split('$' + '&').join(m.文)
  /* ElecKoi 会把 {{get_message_variable::stat_data}} 换成这条消息的变量状态 */
  const 宏 = '{{get_message_variable::stat_data}}'
  const 处 = 文.indexOf(宏)
  if (处 >= 0) 文 = 文.slice(0, 处) + 变量 + 文.slice(处 + 宏.length)
  return 组装(文, 'chan-' + i + '-abcdefgh')
})
const NL2 = String.fromCharCode(10)
const 片 = 文档.map((d, i) => (d ? 'window.__doc[' + i + ']=' + JSON.stringify(Buffer.from(d, 'utf8').toString('base64')) + ';' : 'window.__doc[' + i + ']=null;'))
fs.writeFileSync(path.join(台, 'docs.js'), 'window.__doc=[];' + NL2 + 片.join(NL2) + NL2, 'utf8')

/* ---------- ④ 父窗口那半边（照 ElecKoi 的规矩写） ---------- */
const 父 = fs.readFileSync(path.join(这里, 'prototype', '__ele', 'parent.html'), 'utf8')
fs.writeFileSync(path.join(台, 'msgs.js'), 'window.__msg=' + JSON.stringify(消息) + ';' + NL2, 'utf8')
console.log('  ② 文档 ' + 文档.filter(Boolean).length + ' 份　父窗口 ' + Math.round(父.length / 1024) + 'KB')
console.log('  ③ 打开 http://127.0.0.1:7799/__ele/parent.html')
