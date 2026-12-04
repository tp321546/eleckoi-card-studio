/* ============================================================
   packcheck.mjs · 验那个「别人拿到手的包」
   ------------------------------------------------------------
   用户：「没问题后打包整理成别人可以安装的插件文件。」
        「插件文件用 exe 的格式」

   打包脚本自己会跑，但**它不验包**。这里验四件事：

     ① 三个 exe 是真 PE（不是改后缀的 .cmd）
     ② 包里的工作室是**自足的** —— 缺一个文件别人就打不开
     ③ 单文件版尾巴上真的贴着负载，而且解出来和文件夹版一样
     ④ 拿包里的工作室**真起一次服务**，首页和静态文件都取得到

   ④ 是重点：前面三条都过了、工作室起不来，一样是废包。
   ============================================================ */

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { collectServerDependencies } from './tools/服务器依赖.mjs'
import { 工作室导出资源 } from './tools/工作室导出资源.mjs'
import { 找负载 } from './lib-exe.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(ROOT, 'dist')
const 名 = 'ElecKoi卡制作器'
/* 和 pack.mjs 一样：外面那层带版本号，里面那层不带。 */
const 该版本号 = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version
const 带版本 = 名 + '-v' + 该版本号
const OUT = path.join(DIST, 带版本)
const 单路 = path.join(DIST, 带版本 + '-安装.exe')

const bad = []
const 报 = (s) => { bad.push(s); console.log('  ✗ ' + s) }

/* ---------- ① 包在不在 ---------- */
if (!existsSync(OUT)) {
  报('没有 ' + OUT + ' —— 先跑 node pack.mjs')
  console.log('')
  console.log('✗ 打包自检没过（1 条）')
  process.exit(1)
}

const 必须 = ['安装.exe', '做卡.exe', '卸载.exe', '先看我.md', '使用说明.md']
for (const f of 必须) {
  if (!existsSync(path.join(OUT, f))) 报('包里少了「' + f + '」')
}
if (!bad.length) console.log('  ✓ 该有的文件都在')

/* ---------- ② 三个 exe 是真 PE ---------- */
const PE = ['安装.exe', '做卡.exe', '卸载.exe']
let pe数 = 0
for (const f of PE) {
  const p = path.join(OUT, f)
  if (!existsSync(p)) continue
  const b = readFileSync(p).subarray(0, 2)
  if (b[0] !== 0x4d || b[1] !== 0x5a) {
    报(f + ' 不是真 exe（开头是 ' + b.toString('hex') + '，该是 4d5a）—— 用户说要用 exe 格式')
  } else if (statSync(p).size < 2000) {
    报(f + ' 只有 ' + statSync(p).size + ' 字节 —— 小得不像个真程序')
  } else pe数++
}
if (pe数 === 3) console.log('  ✓ 三个 exe 都是真 PE（双击就能跑，不是改后缀）')

/* ============================================================
   **②.5 三个 exe 要带版本号。**
   ------------------------------------------------------------
   用户报的：右键安装包 → 属性 → 详细信息，版本是 `0.0.0.0`。
   发给别人的东西顶着 0.0.0.0 不好看，也没法一眼认出是哪一版。

   `Add-Type` 默认不写这些 —— 得靠 `exe-shared.cs` 里那个
   `__版本属性__` 那个标记，`pack.mjs` 把 assembly 属性替换进去。

   这条守两件事：
     ① 版本号真的写进去了（不是 0.0.0.0）
     ② 它和 `package.json` 对得上（别编完就忘了同步）
   ============================================================ */
const 该版本 = 该版本号
  .replace(/-.*$/, '')
const 版本坏的 = []
for (const f of PE) {
  const p = path.join(OUT, f)
  if (!existsSync(p)) continue
  let 读 = ''
  try {
    /* **从 exe 自己身上读，别问系统要** —— 系统那套要看文件关联，
       而且读回来还带本地码页的乱码。直接扫字节：
       版本号在 PE 的资源段里以 UTF-16LE 躺着。 */
    const b = readFileSync(p)
    const 文 = b.toString('utf16le')
    if (文.indexOf(该版本) >= 0) 读 = 该版本
  } catch (e) {}
  if (!读) {
    报(f + ' 里找不到版本号 ' + 该版本 + ' —— 右键属性会显示 0.0.0.0'); 版本坏的.push(f)
  }
  /* 0.0.0.0 是「没写」的标志，见一次报一次 */
  try {
    const bb = readFileSync(p)
    if (bb.toString('utf16le').indexOf('0.0.0.0') >= 0) {
      报(f + ' 的版本号还是 0.0.0.0 —— exe-shared.cs 里的 __版本属性__ 标记是不是没了？'); 版本坏的.push(f)
    }
  } catch (e) {}
}
/* **别在有错的时候还印「✓ 都带版本号」** ——
   实测过：破坏验证里有一条报错，这一行照样印「✓」，
   看着像全对。**假绿比红还坏。** */
if (pe数 === 3 && !版本坏的.length) console.log('  ✓ 三个 exe 都带版本号（右键属性看得到）')

/* ---------- ③ 工作室是自足的 ---------- */
/* **这一条最容易漏**：打包时少拷一个 .js，别人打开就是白屏。 */
const 工 = path.join(OUT, '工作室')
let 服务器模块 = []
const 导出资源 = 工作室导出资源(ROOT)
for (const [source, target] of [...导出资源.galgame件, ...导出资源.总页件]) {
  const packed = path.join(工, target)
  if (!existsSync(packed)) 报('工作室缺导出资源：' + target)
  else if (!readFileSync(packed).equals(readFileSync(path.join(ROOT, source)))) 报('工作室导出资源与当前源码不同：' + target)
}
if (!existsSync(path.join(工, 'server.mjs'))) 报('工作室里没有 server.mjs')
else {
  const html = readFileSync(path.join(工, 'prototype', 'index.html'), 'utf8')
  const 缺 = []
  for (const m of html.matchAll(/(?:src|href)="([^"?]+)/g)) {
    const f = m[1]
    if (!existsSync(path.join(工, 'prototype', f))) 缺.push(f)
  }
  if (缺.length) 报('工作室缺这些文件（打开会白屏）：' + 缺.join('、'))
  else console.log('  ✓ 工作室自足 —— index.html 要的 ' +
    (html.match(/(?:src|href)="[^"?]+/g) || []).length + ' 个文件全在')

  /* ============================================================
     **server.mjs 引的同目录模块也必须在。**
     ------------------------------------------------------------
     上面那条只查了 index.html 要什么 —— 那是**前端**的文件。
     而后端（server.mjs）也有自己的依赖，而且更难发现：

       前端少一个 → 打开白屏，**看得见**
       后端少一个 → 工作台**整个起不来**，而且要去看日志才知道为什么

     踩了两次：把「读酒馆卡」那几个函数搬去 酒馆读卡.mjs 之后，
       · startup-selftest 的最小仓库没跟着拷 → 那条测试红
       · pack.mjs 没跟着拷 → **别人装完打不开**
     两次都是「加了个新模块、某个清单没更新」。所以在这儿钉一条。
     ============================================================ */
  try {
    服务器模块 = collectServerDependencies(工)
    console.log('  ✓ 服务器静态依赖闭合：' + 服务器模块.length + ' 个文件')
  } catch (e) { 报('工作室服务器依赖不完整：' + e.message) }

  /* ============================================================
     **包里不该有 seed.json。**
     ------------------------------------------------------------
     用户：「初始工程必须是什么都没有的，不要带什么星辰物语这种」。
     `seed.json` 就是那 16 条示例的正文，而且运行时已经没人读它了
     （首次运行由 `bootstrapIfEmpty` 建一张空卡）。
     带着它 = 把一张别人没见过的小说设定发给人家。
     ============================================================ */
  if (existsSync(path.join(工, 'seed.json'))) {
    报('包里带着 seed.json —— 没人读它，而且里面是示例卡的正文，不该发出去')
  }
}

/* ---------- ④ 单文件版 ---------- */
/* **标记要认「长度字段正好接到文件尾」那一个**，不能只取最后一个 ——
   负载 zip 里可能原样出现 PKPAYLOAD1（本仓库源码会被打进去），
   从后往前取最后一个会拿到假标记（2026-10-19 实测报 656419879 vs 10470528）。
   判据与 tools/exe-shared.cs 的 ReadPayload()、lib-exe.mjs 完全一致。 */
const 负载zip路 = path.join(DIST, 带版本 + '.zip')
if (!existsSync(单路)) 报('没有单文件版 ' + 单路)
else {
  const 单 = readFileSync(单路)
  const 找 = 找负载(单)
  if (!找) 报('单文件版尾巴上没找到有效负载标记 —— 双击它会报「包可能坏了」')
  else {
    console.log('  ✓ 单文件版负载 ' + 找.长度 + ' 字节（标记在 ' + 找.at + '，长度字段正好接到文件尾）')
    const z = 找.负载
    const 有EOCD = z.length >= 22 && z.readUInt32LE(z.length - 22) === 0x06054b50
    if (!有EOCD) 报('负载不是合法的 zip（尾部没有中央目录）')
    else {
      const 条数 = z.readUInt16LE(z.length - 22 + 10)
      const 真数 = (function 数 (d) {
        let n = 0
        for (const f of readdirSync(d)) {
          const p = path.join(d, f)
          n += statSync(p).isDirectory() ? 数(p) : 1
        }
        return n
      })(OUT)
      if (条数 !== 真数) 报('单文件版里有 ' + 条数 + ' 个文件，文件夹版有 ' + 真数 + ' 个 —— 两个版本不一样')
      else console.log('  ✓ 单文件版的负载是个合法 zip，' + 条数 + ' 个文件，和文件夹版一致')
    }
    if (existsSync(负载zip路)) {
      const z2 = readFileSync(负载zip路)
      if (Buffer.compare(z, z2) !== 0) 报('单文件版负载与 dist 里的文件夹版 zip 不一致（不是同一次打包）')
      else console.log('  ✓ 单文件版负载与文件夹版 zip 逐字节一致')
    }
  }
}

/* ---------- ⑤ 真起一次 ---------- */
/* **前面全过了但这个起不来，一样是废包。** */
if (bad.length) {
  console.log('✗ 打包自检没过（' + bad.length + ' 条），不启动缺损包')
  process.exit(1)
}
const 端口 = await new Promise((resolve, reject) => {
  const probe = createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const port = probe.address().port
    probe.close(err => err ? reject(err) : resolve(port))
  })
})
const 临时 = mkdtempSync(path.join(DIST, '__包自检__-'))
/* 拷一份出来跑 —— 别在包里留 projects/ 和运行痕迹 */
const 深拷 = (从, 到) => {
  mkdirSync(到, { recursive: true })
  for (const f of readdirSync(从)) {
    const p = path.join(从, f)
    if (statSync(p).isDirectory()) { 深拷(p, path.join(到, f)); continue }
    writeFileSync(path.join(到, f), readFileSync(p))
  }
}
深拷(工, 临时)
writeFileSync(path.join(临时, 'server.mjs'), readFileSync(path.join(工, 'server.mjs')))

/* ============================================================
   **server.mjs 引的同目录模块也要拷过来。**
   ------------------------------------------------------------
   漏在这儿过：前面那条「模块都在不在」是查**包里**（过了），
   而这一步是另起一份临时副本跑起来 —— 而这里只拷了 server.mjs，
   于是它 `import './酒馆读卡.mjs'` 直接 ERR_MODULE_NOT_FOUND，
   **整个起不来**。

   所以这份清单**现读现拷**，不手写第二遍 ——
   手写的清单迟早会漏（这正是这一条自己踩出来的教训）。
   ============================================================ */
for (const f of 服务器模块) {
  mkdirSync(path.dirname(path.join(临时, f)), { recursive: true })
  writeFileSync(path.join(临时, f), readFileSync(path.join(工, f)))
}

let 子 = null
let 已退出 = false
let 退出等待
try {
  const env = { ...process.env, PORT: String(端口) }
  for (const key of ['ELECKOI_NATIVE_EXPORT_NS', 'ELECKOI_NATIVE_EXPORT_IPC', 'NODE_USE_ENV_PROXY', 'ELECTRON_RUN_AS_NODE']) delete env[key]
  子 = spawn(process.execPath, ['server.mjs', '--no-open', '--project', '我的卡'],
    { cwd: 临时, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  退出等待 = new Promise(resolve => {
    子.once('exit', () => { 已退出 = true; resolve() })
    子.once('error', e => { 已退出 = true; 报('启动失败：' + e.message); resolve() })
  })
  let 输出 = ''
  子.stdout.on('data', (b) => { 输出 += String(b) })
  子.stderr.on('data', (b) => { 输出 += String(b) })

  let 活了 = false
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500))
    if (已退出) break
    if (!输出.includes('写卡工作台已启动')) continue
    try {
      const r = await fetch('http://127.0.0.1:' + 端口 + '/api/state', { signal: AbortSignal.timeout(1200) })
      if (r.ok) {
        const state = await r.json()
        if (path.resolve(state.project || '') === path.join(临时, 'projects', '我的卡') && !已退出) { 活了 = true; break }
      }
    } catch (e) {}
  }

  if (!活了) {
    报('拿包里的工作室起服务，起不来。它的输出：' + 输出.trim().slice(0, 400))
  } else {
    const st = await (await fetch('http://127.0.0.1:' + 端口 + '/api/state')).json()
    if (st.版本 !== 该版本号) 报('工作室服务版本不一致：' + st.版本 + '，应为 ' + 该版本号)
    const 首页 = await (await fetch('http://127.0.0.1:' + 端口 + '/')).text()
    if (首页.indexOf('Eleckoi卡制作器') < 0) 报('首页取回来了但不是那个界面')
    const 缺 = []
    const html = readFileSync(path.join(临时, 'prototype', 'index.html'), 'utf8')
    for (const m of html.matchAll(/(?:src|href)="([^"?]+)/g)) {
      const r = await fetch('http://127.0.0.1:' + 端口 + '/' + m[1])
      if (!r.ok) 缺.push(m[1] + '(' + r.status + ')')
    }
    if (缺.length) 报('起是起来了，但这些静态文件取不到：' + 缺.join('、'))
    else {
      /* **首次打开必须是空卡。** 这是用户拍的那条规矩，
         在「别人拿到手的那个包」上真验一遍 —— 源码里删干净了，
         包里还带着示例内容这种事，只有真起一次才看得见。 */
      if (st.entries.length) {
        报('包里的工作室首次打开带了 ' + st.entries.length + ' 条内容 —— 应该是一张空卡')
      } else {
        console.log('  ✓ 包里的工作室真的能起来 —— **空卡（0 条）**，' +
          '首页和所有静态文件都取得到')
      }
    }
  }
} catch (e) {
  报('包服务实跑失败：' + e.message)
} finally {
  // 只回收本次持有的 ChildProcess，不按端口杀进程。
  if (子 && !已退出) 子.kill()
  if (退出等待) await Promise.race([退出等待, new Promise(resolve => setTimeout(resolve, 5000))])
  if (子 && !已退出) 报('本次子进程尚未退出，保留临时目录：' + 临时)
  else {
    const target = realpathSync(临时), parent = realpathSync(DIST)
    if (path.dirname(target) !== parent || !path.basename(target).startsWith('__包自检__-')) throw new Error('拒绝清理越界目录')
    rmSync(target, { recursive: true, force: true })
  }
}

/* **通过那句只在真通过时打。**
   原来它无条件打在后面 —— 于是没过的时候输出里同时有
   「✗ 打包自检没过（2 条）」和「✓ 打包自检通过……」两句，
   checkall 那一步的摘要抓的是最后一行 `✓`，看着像绿的。
   （实测：包带着 seed.json、起不来，摘要却写「通过」。） */
if (bad.length) {
  console.log('')
  console.log('✗ 打包自检没过（' + bad.length + ' 条）')
  process.exitCode = 1   /* 让进程自己退 —— process.exit 会撞 libuv 断言 */
} else {
  console.log('')
  console.log('✓ 打包启动自检通过 —— PE/版本/静态依赖/负载一致/空卡首页通过；导出业务与真实安装另验')
}
