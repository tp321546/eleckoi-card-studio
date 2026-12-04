/* ============================================================
   cdp.mjs · 真的打开浏览器、真的点按钮
   ------------------------------------------------------------
   以前只能：截图（看静态）+ 测试桩（模拟点击）。
   两个都有盲区 —— 桩和真浏览器不完全一样，
   而截图看不到"点一下之后变成什么"。

   这个用 Chrome DevTools Protocol 连上去，能：
     · 执行任意 JS（读 DOM、点元素、看报错）
     · 截图
   所以「点这个按钮有没有反应」终于能真的验。

   用法：
     node cdp.mjs run <脚本文件>     —— 执行一段 JS（在页面里），打印返回值
     node cdp.mjs shot <输出名>      —— 截图
     node cdp.mjs runshot <脚本> <输出名> —— 先把页面摆好再截图（同一个浏览器）
     node cdp.mjs url <地址>         —— 换一个地址再执行

   环境变量：CDP_URL（默认 http://127.0.0.1:7317/#vars）
   ============================================================ */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const 浏览器 = [
  'C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe',
  'C:\\\\Program Files\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe',
  'C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe'
].filter(f => fs.existsSync(f))[0]
if (!浏览器) { console.error('找不到 Edge/Chrome'); process.exit(1) }

const 端口 = 9333
const 用户目录 = path.join(os.tmpdir(), 'cdp-' + process.pid)
/* 地址可以从第 4 个参数给 —— 不靠环境变量（PowerShell 里设它容易被引号咬） */
/* **地址在第几个参数，跟命令有关。**
     run     <脚本>          <地址>   → 第 4 个
     shot    <输出名>        <地址>   → 第 4 个
     runshot <脚本> <输出名> <地址>   → 第 **5** 个
   统一按 argv[4] 取的话，runshot 会把输出名当地址打开 ——
   页面根本没起来，脚本一碰 STATE 就报「STATE is not defined」。 */
const url = (process.argv[2] === 'runshot' ? process.argv[5] : process.argv[4])
  || process.env.CDP_URL || 'http://127.0.0.1:7317/#vars'

const 子 = spawn(浏览器, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=' + 端口,
  '--user-data-dir=' + 用户目录,
  '--window-size=' + (process.env.CDP_W || '1500') + ',' + (process.env.CDP_H || '2900'),
  url
], { stdio: 'ignore' })

const 睡 = ms => new Promise(r => setTimeout(r, ms))

async function 找目标() {
  for (let i = 0; i < 40; i++) {
    await 睡(250)
    try {
      const r = await fetch('http://127.0.0.1:' + 端口 + '/json/list')
      const list = await r.json()
      const 页 = list.filter(x => x.type === 'page' && x.webSocketDebuggerUrl)[0]
      if (页) return 页.webSocketDebuggerUrl
    } catch (e) {}
  }
  throw new Error('连不上调试端口')
}

let 序号 = 0
function 建客户端(ws) {
  const 等 = new Map()
  ws.addEventListener('message', ev => {
    let m
    try { m = JSON.parse(ev.data) } catch (e) { return }
    if (m.id && 等.has(m.id)) { 等.get(m.id)(m); 等.delete(m.id) }
  })
  return function 发(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++序号
      等.set(id, m => m.error ? reject(new Error(m.error.message)) : resolve(m.result))
      ws.send(JSON.stringify({ id, method, params: params || {} }))
    })
  }
}

const 命令 = process.argv[2] || 'run'
const 参数 = process.argv[3]

const wsUrl = await 找目标()
const ws = new WebSocket(wsUrl)
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej) })
const 发 = 建客户端(ws)
await 发('Runtime.enable')
await 发('Page.enable')
/* 页面可能还没跑完前端 —— 等它把主要容器填上 */
/* **等 STATE 出来，不是等 .phead。**
   前端是异步启动的（STORE.boot() 要先拉数据）——
   .phead 可能已经是空字符串，而 STATE 还没定义。
   探测脚本一上来就碰 STATE 的话会 "STATE is not defined"。 */
for (let i = 0; i < 60; i++) {
  const r = await 发('Runtime.evaluate', {
    /* **只等 STATE，不等某个具体元素。**
       .phead 只在参数/状态/外观那几页有，制卡页没有 ——
       等它的话每次都要空转到超时。 */
    expression: 'typeof STATE !== "undefined" && typeof render === "function"',
    returnByValue: true
  })
  if (r.result && r.result.value === true) break
  await 睡(250)
}
await 睡(500)

/* ============================================================
   **runshot：先把页面摆好，再拍。**
   ------------------------------------------------------------
   以前是分两次调用的：`run prep.js` 然后 `shot NAME`。
   但那是**两个独立的浏览器进程** —— prep 改的状态（展开某一块、
   点开某个面板）在第二次调用里根本不存在，拍出来还是默认样子。

   一次准备好再拍就没这个问题。
   用法： node cdp.mjs runshot <脚本> <输出名> [地址]
   ============================================================ */
if (命令 === 'runshot') {
  const 脚本 = fs.readFileSync(参数, 'utf8')
  var r0 = await 发('Runtime.evaluate', { expression: 脚本, returnByValue: true, awaitPromise: true })
  if (r0.exceptionDetails) {
    console.error('摆位时抛错：' + (r0.exceptionDetails.exception && r0.exceptionDetails.exception.description || r0.exceptionDetails.text))
    process.exitCode = 1
  } else if (r0.result && r0.result.value !== undefined) {
    console.log('摆位结果：' + (typeof r0.result.value === 'string' ? r0.result.value : JSON.stringify(r0.result.value)))
  }
  /* 让布局落定 —— 不然可能拍到改之前那一帧 */
  await 睡(400)
  /* **只截一块**（2026-10-19 加）：摆位脚本可以把要拍的那块算好留在 window.__CLIP
     {x,y,width,height}（页面绝对坐标）。给了就按它裁 —— 拍单张面板卡 / 套装区
     时不用整页带一堆别的。没给就整页拍（和以前一样）。 */
  let 框 = null
  try {
    const cr = await 发('Runtime.evaluate', { expression: 'window.__CLIP || null', returnByValue: true })
    框 = cr && cr.result ? cr.result.value : null
  } catch (e) { 框 = null }
  const 名字 = process.argv[4] || 'cdp'
  const 出 = path.join(process.env.TEMP || os.tmpdir(), 名字 + '.png')
  const 拍 = { format: 'png', captureBeyondViewport: true }
  if (框 && 框.width > 0 && 框.height > 0) {
    拍.clip = { x: Math.max(0, Number(框.x) || 0), y: Math.max(0, Number(框.y) || 0),
      width: Number(框.width), height: Number(框.height), scale: 1 }
  }
  const r = await 发('Page.captureScreenshot', 拍)
  fs.writeFileSync(出, Buffer.from(r.data, 'base64'))
  console.log(出)
} else if (命令 === 'shot') {
  const 出 = path.join(process.env.TEMP || os.tmpdir(), (参数 || 'cdp') + '.png')
  const r = await 发('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
  fs.writeFileSync(出, Buffer.from(r.data, 'base64'))
  console.log(出)
} else {
  const 脚本 = fs.readFileSync(参数, 'utf8')
  const r = await 发('Runtime.evaluate', { expression: 脚本, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) {
    console.error('页面里抛错：' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text))
    process.exitCode = 1
  } else {
    console.log(typeof r.result.value === 'string' ? r.result.value : JSON.stringify(r.result.value, null, 2))
  }
}

try { ws.close() } catch (e) {}
子.kill()
await 睡(200)
try { fs.rmSync(用户目录, { recursive: true, force: true }) } catch (e) {}
