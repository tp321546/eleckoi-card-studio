/* ============================================================
   studio.mjs · 自动拉起写卡工作台
   ------------------------------------------------------------
   为什么做这个：工作室本来要自己开命令行敲 node server.mjs。
   对做卡的人来说那是**纯负担** —— 他要的是"打开 ElecKoi 就能做卡"。

   这个模块做三件事：
     ① 看看 7317 端口有没有人在（有就不重复起）
     ② 没有就用插件自己带的那个 server.mjs 起一个
     ③ 崩了重启 —— **但有上限**，不然会陷入重启死循环

   **退出时一定关掉。** 插件被卸载/DSH 关闭时不关的话，
   下次启动会发现端口被占，然后误以为"已经在跑了"。
   ============================================================ */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, statSync, readdirSync } from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { createHash } from 'node:crypto'

/* 端口上有没有人在听 */
export function portBusy(port, timeoutMs = 700) {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port })
    let done = false
    const 收 = (v) => { if (!done) { done = true; try { s.destroy() } catch {} ; resolve(v) } }
    s.setTimeout(timeoutMs)
    s.on('connect', () => 收(true))
    s.on('timeout', () => 收(false))
    s.on('error', () => 收(false))
  })
}

/* 它是不是**我们的**工作室 —— 优先走零磁盘 I/O 的 /api/health，
   避免大工程/大卡解包时 /api/state 超时导致看门狗误判离线；仅当旧版无 /api/health(404) 时退回 /api/state。 */
export async function studioAlive(port, timeoutMs = 4000) {
  try {
    const r = await fetch('http://127.0.0.1:' + port + '/api/health', { signal: AbortSignal.timeout(timeoutMs) })
    if (r.ok) {
      const j = await r.json().catch(() => null)
      if (j && j.ok === true && j.studio === true) return true
    } else if (r.status !== 404) {
      return false
    }
  } catch {
    return false
  }
  try {
    const r2 = await fetch('http://127.0.0.1:' + port + '/api/state', { signal: AbortSignal.timeout(timeoutMs) })
    if (!r2.ok) return false
    const j2 = await r2.json()
    return !!(j2 && Array.isArray(j2.entries))
  } catch { return false }
}

/* ============================================================
   ★ 打开浏览器 —— **不靠系统关联，自己找 exe 拉起来。**
   ------------------------------------------------------------
   用户报的：「打不开网站，提示找不到应用程序」。

   查清楚了。**不是我们的错，也不是 ElecKoi 的错 —— 是系统那边
   默认浏览器坏了：**

     HKCU\…\UrlAssociations\http\UserChoice
        →  FirefoxURL-A422602DE5C35A13
     它的命令
        →  "C:\<本机>\firefox.exe" -osint -url "%1"

   而那个 firefox.exe **早就不在了**（注册表里另外两处火狐
   —— `D:\Mozilla Firefox\`、`D:\图片查看\Mozilla Firefox\` —— 也是空的）。

   于是 `cmd /c start "" http://…` 走 ShellExecute 去问「http 谁来开」，
   问到的就是这个名字，文件不存在 —— Windows 弹「找不到应用程序」。

   **`start` 靠的是系统关联，而关联是用户机器上的状态，可能是坏的。**
   我们改不了也不该去改（默认浏览器是用户自己的选择）。
   能做的只有一条：**自己找一个装着的浏览器，把 exe 直接拉起来。**

   顺序：配置里点的 → 系统默认那只（**真的在才算**）→ 常见位置 →
        App Paths 注册表 → 最后才退回 `start`（关联万一修好了还能兜住）。
   ============================================================ */

function 是文件(p) {
  try { return !!p && existsSync(p) && statSync(p).isFile() } catch (e) { return false }
}

/* 挑第一个**真的在**的候选。抽成纯函数是因为这样好测 —— 不给它真文件系统。 */
export function 挑浏览器(名单, 查) {
  const 看 = typeof 查 === 'function' ? 查 : 是文件
  const 表 = Array.isArray(名单) ? 名单 : []
  for (let i = 0; i < 表.length; i++) {
    const x = 表[i]
    if (!x || !x.路) continue
    try { if (看(String(x.路))) return { 路: String(x.路), 来源: x.来源 || '' } } catch (e) {}
  }
  return null
}

/* ============================================================
   **读注册表 —— 编码要当心。**
   ------------------------------------------------------------
   `reg.exe` 重定向到管道时给的是 **UTF-16LE**（带 BOM）；
   可里面又可能混着**本地码页**的字节（中文路径）。
   所以两条路都试：不然 `D:\图片查看\…` 会解成乱码、
   `existsSync` 永远为假 —— 这条线索等于白瞎。
   ============================================================ */
function 读注册表(键) {
  try {
    const r = spawnSync('reg', ['query', 键], { timeout: 8000 })
    const b = r && r.stdout
    if (!b || !b.length) return ''
    const 缓 = Buffer.isBuffer(b) ? b : Buffer.from(String(b))
    if (缓.length >= 2 && 缓[0] === 0xFF && 缓[1] === 0xFE) return 缓.toString('utf16le')
    if (缓.length >= 3 && 缓[1] === 0) return 缓.toString('utf16le')
    try { return new TextDecoder('gbk').decode(缓) } catch (e) { return 缓.toString('utf8') }
  } catch (e) { return '' }
}

/* 从一条命令行里抠出 exe 路径。带引号的优先。 */
function 命令行里的exe(命令) {
  const s = String(命令 || '')
  const a = /"([^"]+?\.exe)"/i.exec(s)
  if (a) return a[1].trim()
  const b = /([A-Za-z]:\\[^"\r\n]*?\.exe)/i.exec(s)
  return b ? b[1].trim() : null
}

/* 系统默认拿什么开 http —— **只当线索，不当真理**（它可能就是坏的）。 */
function 默认浏览器的exe() {
  const 选 = 读注册表('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice')
  const m = /ProgId\s+REG_SZ\s+([^\s\r\n]+)/.exec(选)
  if (!m) return null
  return 命令行里的exe(读注册表('HKCR\\' + m[1] + '\\shell\\open\\command'))
}

/* App Paths 里各家自报的家 —— 比常见位置全（装 D 盘也找得到）。 */
function AppPaths的浏览器(名) {
  const a = 命令行里的exe(读注册表('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\' + 名))
  if (a) return a
  return 命令行里的exe(读注册表('HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\' + 名))
}

/* 这台机器上可能装着的浏览器。**用环境变量拼，不写死盘符。** */
export function 浏览器候选(cfg, 环境) {
  const E = 环境 || process.env || {}
  const PF = E['ProgramFiles'] || 'C:\\Program Files'
  const PF86 = E['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const LA = E['LOCALAPPDATA'] || ''
  const 出 = []
  const 点 = (cfg && cfg.studio && cfg.studio.browser) || (cfg && cfg.browser)
  if (点) 出.push({ 路: String(点), 来源: '配置里指定的' })
  const 默认 = 默认浏览器的exe()
  if (默认) 出.push({ 路: 默认, 来源: '系统默认的那只' })
  /* 常见位置。**Edge 放最前** —— Windows 一定带着它，最不容易扑空。 */
  const 常见 = [
    ['Edge', [PF86 + '\\Microsoft\\Edge\\Application\\msedge.exe', PF + '\\Microsoft\\Edge\\Application\\msedge.exe']],
    ['Chrome', [PF + '\\Google\\Chrome\\Application\\chrome.exe', PF86 + '\\Google\\Chrome\\Application\\chrome.exe', LA ? LA + '\\Google\\Chrome\\Application\\chrome.exe' : '']],
    ['火狐', [PF + '\\Mozilla Firefox\\firefox.exe', PF86 + '\\Mozilla Firefox\\firefox.exe']],
    ['Brave', [PF + '\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', PF86 + '\\BraveSoftware\\Brave-Browser\\Application\\brave.exe']],
    ['360极速', [PF86 + '\\360Chrome\\Chrome\\Application\\360chrome.exe', PF + '\\360Chrome\\Chrome\\Application\\360chrome.exe']],
    ['360安全', [PF86 + '\\360se6\\Application\\360se.exe', PF + '\\360se6\\Application\\360se.exe']],
    ['QQ浏览器', [PF86 + '\\Tencent\\QQBrowser\\QQBrowser.exe', PF + '\\Tencent\\QQBrowser\\QQBrowser.exe']]
  ]
  常见.forEach(function (对) {
    对[1].forEach(function (p2) { if (p2) 出.push({ 路: p2, 来源: '常见位置（' + 对[0] + '）' }) })
  })
  /* 兜底：让注册表自己报它装哪儿了（装到 D 盘的那种靠这条） */
  ;['msedge.exe', 'chrome.exe', 'firefox.exe', 'brave.exe'].forEach(function (名) {
    const 路 = AppPaths的浏览器(名)
    if (路) 出.push({ 路: 路, 来源: '注册表 App Paths（' + 名 + '）' })
  })
  /* ============================================================
     **已经在跑的那个排前面 —— 用户用哪个就开哪个。**
     ------------------------------------------------------------
     用户：「不要跳到微软浏览器，就留在火狐的。」

     光看「系统默认」不够：默认可能是 Edge，而人一直在用火狐。
     **他手里开着哪个，就说明他想用哪个。**

     只是**重排**，不新增候选 —— 已经在跑的那几只提到前面，其余不动。
     所以：一个都没跑（命令行刚起服务）→ 顺序和原来一模一样；
           跑着火狐 → 火狐排第一（哪怕默认浏览器是 Edge）。

     认进程用 tasklist，**失败就当没跑** —— 这只是个偏好，
     认不出来的时候不该把整件事拦住。
     ============================================================ */
  return 重排候选(出, 谁在跑())
 }

/* ============================================================
   **分四层：配置点名 → 系统默认 → 正在跑的 → 其余。**
   ------------------------------------------------------------
   抽成**导出的纯函数** —— 「谁在跑」要真去查进程，
   留在里面的话自检没法喂假的进程表。
   （和 `挑浏览器(名单, 查)` 一个道理：不给它真文件系统才好测。）
   ============================================================ */
/* ============================================================
   **分四层：配置点名 → 系统默认 → 正在跑的 → 其余。**
   ------------------------------------------------------------
   抽成**导出的纯函数** —— 「谁在跑」要真去查进程，
   留在里面的话自检没法喂假的进程表。
   （和 `挑浏览器(名单, 查)` 一个道理：不给它真文件系统才好测。）

   ---- 一、配置点名的永远第一 ----

   重排的时候差点把这条挤掉：用户写了 `studio.browser`，
   结果「正在跑的那只」排到了前面 —— **明确指定 > 一切猜测**。
   （插件自检当场抓到：「配置点在第一个」那条红了。）

   ---- 二、「系统默认」排在「正在跑的」前面 ----

   **这条是用户报出来的。**

   用户：「为什么我点击 ele 软件左下角的那个写卡，又变成了微软的
   浏览器打开页面，而火狐的就可以。」

   日志是 `已打开浏览器（常见位置（Edge））` —— 点了 6 次，6 次都是 Edge。

   他系统默认设的是火狐（`C:\<本机>\firefox.exe`），
   可那台机器上 **Edge 一直在后台跑**（Windows 更新、别的程序弹链接，
   都会留几个 msedge.exe 进程）。于是重排时 Edge 进了「在跑」那一层，
   火狐进了「没跑」那一层 —— **Edge 赢了，哪怕没人真的在用它。**

   原来那条「用户用哪个就开哪个」的意图没错，问题是：
   **「有进程在跑」不等于「用户在用」。** Edge 这类浏览器天生
   一堆后台进程，拿它当证据会一直误判。

   而「系统默认」是**用户亲手选的**（设置 → 默认应用），
   那个信号比「进程在不在」可靠得多。所以把它提到第二层：

     配置点名 → 系统默认 → 正在跑的 → 其余（相对顺序不动）

   （「正在跑的」仍然有用 —— 没设过默认、或者默认那只不在的时候，
    它还是能把用户手上那个提上来。）
   ============================================================ */
export function 重排候选(单, 跑着的) {
  const 表 = Array.isArray(单) ? 单 : []
  const 跑 = Array.isArray(跑着的) ? 跑着的 : []
  /* 一个都没跑时候选保持原样 —— 原顺序本来就是「配置 → 系统默认 → 常见」，
     已经是想要的样子，不用动。 */
  const 点名 = [], 定 = [], 在跑 = [], 没跑 = []
  表.forEach(function (x) {
    if (!x) return
    if (x.来源 === '配置里指定的') { 点名.push(x); return }
    /* 用户亲手选的默认 —— 独立一层，别让它和「在跑的」混在一起排序 */
    if (x.来源 === '系统默认的那只') { 定.push(x); return }
    const 名 = String(x.路).split(/[\\/]/).pop().toLowerCase()
    ;(跑.indexOf(名) >= 0 ? 在跑 : 没跑).push(x)
  })
  return 点名.concat(定).concat(在跑).concat(没跑)
}

/* 哪些浏览器正在跑。**认不出来就返回空** —— 调用方会退回原顺序。 */
export function 谁在跑() {
  if (process.platform !== 'win32') return []
  const 名 = ['firefox.exe', 'chrome.exe', 'msedge.exe', 'brave.exe', '360chrome.exe', '360se.exe', 'QQBrowser.exe']
  const 活 = []
  名.forEach(function (n) {
    try {
      const r = spawnSync('tasklist', ['/FI', 'IMAGENAME eq ' + n, '/NH'], { timeout: 4000, windowsHide: true })
      const 文 = String((r && r.stdout) || '')
      /* 没跑的时候 tasklist 会说「没有运行的任务」—— 所以得看有没有出现这个名字 */
      if (new RegExp(n.replace('.', '\\.'), 'i').test(文)) 活.push(n)
    } catch (e) {}
  })
  return 活
}

/* 各系统「用默认程序打开一个网址」原本怎么写 —— 只当最后那条退路。 */
function 各系统的命令(url) {
  if (process.platform === 'darwin') return ['open', [url]]
  if (process.platform === 'win32') return ['cmd', ['/c', 'start', '', url]]
  return ['xdg-open', [url]]
}

/* ============================================================
   开一个地址。**返回值让调用方能知道成没成** —— 光写日志没人看。
   ------------------------------------------------------------
   `依赖` 只在测试里给（起 = 假 spawn、查 = 假文件系统、名单 = 假的）。
   ============================================================ */
export function 开浏览器(url, log, 依赖) {
  const 报 = typeof log === 'function' ? log : function () {}
  const D = 依赖 || {}
  const 起 = typeof D.起 === 'function' ? D.起 : spawn
  const 查 = typeof D.查 === 'function' ? D.查 : 是文件

  /* 别的系统没有「关联坏掉」这回事，直接按各家的命令走。 */
  if (process.platform !== 'win32') {
    const 命0 = 各系统的命令(url)
    try {
      const 子0 = 起(命0[0], 命0[1], { detached: true, stdio: 'ignore' })
      if (子0 && 子0.unref) 子0.unref()
      报('[工作台] 打开浏览器：' + url)
      return { 好: true, 来源: '系统默认' }
    } catch (e) {
      报('[工作台] 打不开浏览器（不影响使用，自己开 ' + url + '）：' + e.message)
      return { 好: false, 为什么: e.message }
    }
  }

  /* **先自己找一个真在的浏览器 —— 这是这次修的正事。** */
  const 名单 = D.名单 || 浏览器候选(D.配置)
  const 选 = 挑浏览器(名单, 查)
  if (选) {
    try {
      const 子 = 起(选.路, [url], { detached: true, stdio: 'ignore' })
      if (子 && 子.unref) 子.unref()
      报('[工作台] 已打开浏览器（' + 选.来源 + '）：' + 选.路)
      return { 好: true, 路: 选.路, 来源: 选.来源 }
    } catch (e) {
      报('[工作台] 拉浏览器失败（' + 选.路 + '）：' + e.message + ' —— 退回系统默认')
    }
  } else {
    报('[工作台] 这台机器上没找到任何一个浏览器 —— 退回系统默认。自己开也行：' + url)
  }

  const 命 = 各系统的命令(url)
  try {
    const 子 = 起(命[0], 命[1], { detached: true, stdio: 'ignore' })
    if (子 && 子.unref) 子.unref()
    报('[工作台] 已交给系统默认程序打开：' + url)
    return { 好: false, 为什么: '交给系统了，成没成只有系统知道', 退回: true }
  } catch (e) {
    报('[工作台] 打不开浏览器（不影响使用，自己开 ' + url + '）：' + e.message)
    return { 好: false, 为什么: e.message }
  }
}

/* ============================================================
   ★ 工作室用谁来跑 —— 这就是「跟不跟着 ElecKoi 一起关」的开关
   ------------------------------------------------------------
   **现在的决定：默认绑 ElecKoi（2026-10-16，作者要求）。**

   用 ElecKoi 自己当 node（ELECTRON_RUN_AS_NODE，ElecKoi.exe 就是 node），
   工作室就是它的子进程 —— **ElecKoi 一关，工作室跟着关。**
   作者原话：「必须做成和 ele 绑定的，毕竟简单才是真的。」

   为什么曾经反过来（记下来，别再踩）：
     ElecKoi 更新/重启时更新器会 `taskkill /IM ElecKoi.exe`，
     绑定的话工作室**会被一起杀**（日志里退出码 -1）。当时觉得这是毛病，
     改成优先找真 node.exe，让它活得比 ElecKoi 久 —— 结果留下一堆
     没人管的工作室（作者机器上攒了 7317/7318/7319 三个），
     而且改了源码不重启看不到变化。**两害相权，绑定更简单。**

   逃生口：配置里写死真 node 的路径，就还用真 node（更新不打断）：
     "studio": { "node": "C:/Program Files/nodejs/node.exe" }
   ============================================================ */
export function 找node(cfg) {
  const 试 = (p) => {
    if (!p) return null
    try { return (existsSync(p) && statSync(p).isFile()) ? p : null } catch { return null }
  }
  /* ① 配置里点名要的（写 "studio": { "node": "D:/node/node.exe" }） */
  const 点名 = 试((cfg.studio || {}).node)
  if (点名) return { 路: 点名, 来源: '配置里指定的（不跟着 ElecKoi 关）', 绑定: false }
  /* ② **默认：ElecKoi 自己** —— 绑定的关键。
        ElecKoi 起插件时会设 DSH_DESKTOP_NODE_EXECUTABLE；没设时
        在 ElecKoi 里 process.execPath 就是 ElecKoi.exe。两个都认。 */
  const 自己 = process.env.DSH_DESKTOP_NODE_EXECUTABLE || process.execPath || ''
  if (自己 && /eleckoi\.exe$/i.test(自己)) return { 路: 自己, 来源: 'ElecKoi 自己（跟着 ElecKoi 一起关）', 绑定: true }
  /* 安卓 ElecKoi 内置 glibc-portable Node（真机 ARM64 与模拟器均直接走与宿主完全一致的拉起链） */
  const 安卓加载器 = 试(process.env.ELECKOI_GLIBC_LOADER)
  const 安卓Node本体 = 试(process.env.ELECKOI_NODE_PAYLOAD)
  if (安卓加载器 && 安卓Node本体) {
    const 前缀 = ['--inhibit-cache']
    if (process.env.ELECKOI_GLIBC_LIBRARIES) 前缀.push('--library-path', process.env.ELECKOI_GLIBC_LIBRARIES)
    if (process.env.ELECKOI_GLIBC_EXEC_SHIM && 试(process.env.ELECKOI_GLIBC_EXEC_SHIM)) {
      前缀.push('--preload', process.env.ELECKOI_GLIBC_EXEC_SHIM)
    }
    前缀.push(安卓Node本体)
    if (process.env.ELECKOI_NODE_BOOTSTRAP && 试(process.env.ELECKOI_NODE_BOOTSTRAP)) {
      前缀.push('--require', process.env.ELECKOI_NODE_BOOTSTRAP)
    }
    return { 路: 安卓加载器, 前缀, 来源: 'ElecKoi 安卓内置 Node（glibc-portable）', 绑定: true }
  }
  if (process.platform !== 'win32' && 自己 && 试(自己)) return { 路: 自己, 来源: '当前宿主 Node（Android / Linux / macOS）', 绑定: true }
  /* ③ 不在 ElecKoi 里（开发 / 命令行测试）→ 才去找真 node。
        下面这段是原来那套兜底，留着给「直接跑插件测试」用。 */
  /* PATH 上找 */
  const 名 = process.platform === 'win32' ? 'node.exe' : 'node'
  for (const d of String(process.env.PATH || process.env.Path || '').split(path.delimiter)) {
    if (!d) continue
    const p = 试(path.join(d, 名))
    if (p) return { 路: p, 来源: 'PATH' }
  }
  /* ③ 常见安装位置 */
  const 常见 = process.platform === 'win32'
    ? ['C:\\Program Files\\nodejs\\node.exe',
       'C:\\Program Files (x86)\\nodejs\\node.exe',
       path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node.exe'),
       path.join(process.env.ProgramFiles || '', 'nodejs', 'node.exe')]
    : ['/usr/bin/node', '/usr/local/bin/node', '/opt/homebrew/bin/node', '/data/data/com.termux/files/usr/bin/node']
  for (const p of 常见) { const x = 试(p); if (x) return { 路: x, 来源: '常见位置' } }
  return null
}

/* ============================================================
   按**端口**找占用它的进程并杀掉
   ------------------------------------------------------------
   为什么不用进程名：ElecKoi 的进程名就是 ElecKoi.exe，
   taskkill /IM ElecKoi.exe 会把整个游戏一起关了。
   （实测过：tasklist 里 ElecKoi.exe 有十几个。）

   什么时候用：插件关掉时，如果端口上那个工作室是**我接管来的**
   （上一个 ElecKoi 被强杀留下的孤儿），得顺手收掉 ——
   不然任务管理器里会一直挂着一个没人管的 node。
   ============================================================ */
export function 杀端口的占用者(端口, 有效根, log, 依赖 = {}) {
  if ((依赖.platform ?? process.platform) !== 'win32') return
  const 执行 = 依赖.spawnSync ?? spawnSync
  const 自身 = 依赖.pid ?? process.pid
  const 选项 = { encoding: 'utf8', windowsHide: true, timeout: 4000 }
  const 跳过 = (pid) => log('[工作台] 跳过无法确认身份的占用进程（PID ' + pid + '）')
  // Windows 命令行逐参数解析；仅接受 node 直接执行有效根下的绝对脚本路径。
  // 无法确定的 node 参数布局宁可跳过，绝不能按 server.mjs 子串判断。
  const 参数 = (文) => {
    const out = []; let 当前 = '', 引号 = false, 已开始 = false
    for (let i = 0; i < 文.length; i++) {
      const c = 文[i]
      if (c === '\\') {
        let n = 1
        while (文[i + 1] === '\\') { n++; i++ }
        if (文[i + 1] === '"') {
          当前 += '\\'.repeat(Math.floor(n / 2)); i++
          if (n % 2) 当前 += '"'; else 引号 = !引号
        } else 当前 += '\\'.repeat(n)
        已开始 = true
      } else if (c === '"') { 引号 = !引号; 已开始 = true }
      else if (/\s/.test(c) && !引号) {
        if (已开始) { out.push(当前); 当前 = ''; 已开始 = false }
      } else { 当前 += c; 已开始 = true }
    }
    if (引号) return []
    if (已开始) out.push(当前)
    return out
  }
  const 规范 = (p) => path.win32.normalize(p).toLowerCase()
  try {
    if (!有效根 || !path.win32.isAbsolute(有效根)) return
    const 目标 = 规范(path.win32.join(有效根, 'server.mjs'))
    const r = 执行('netstat', ['-ano', '-p', 'TCP'], 选项)
    if (r.error || r.status !== 0) { log('[工作台] 查询端口失败，跳过回收'); return }
    const 文 = String((r && r.stdout) || '')
    /* 只看**本地地址列**，末尾 :端口 必须精确等于目标端口。
       不许整行 indexOf —— 那样 7317 会命中 73170，或者命中远端地址列。
       列：协议 本地地址 远端地址 状态 PID；状态要 LISTENING，PID 要正整数。 */
    const 要的端口 = Number(端口)
    const 见 = new Set()
    for (const l of 文.split(/\r?\n/)) {
      const 列 = l.trim().split(/\s+/)
      if (列.length < 5) continue
      const 本地 = 列[1]
      const 状态 = 列[3]
      const pid = 列[4]
      if (!/^LISTENING$/i.test(状态)) continue
      const m = /:(\d+)$/.exec(本地)
      if (!m || Number(m[1]) !== 要的端口) continue
      if (!/^\d+$/.test(pid) || !Number.isSafeInteger(Number(pid)) || Number(pid) <= 0) continue
      见.add(pid)
    }
    for (const pid of 见) {
      /* **绝不杀自己** —— 万一 netstat 把别的行匹配进来了。 */
      if (Number(pid) === Number(自身)) { 跳过(pid); continue }
      try {
        const 查 = 执行('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
          'Get-CimInstance Win32_Process -Filter "ProcessId = ' + Number(pid) + '" | Select-Object ProcessId,ExecutablePath,CommandLine | ConvertTo-Json -Compress'], 选项)
        if (查.error || 查.status !== 0) { 跳过(pid); continue }
        const 身份 = JSON.parse(String(查.stdout || ''))
        const exe = 身份?.ExecutablePath
        const argv = typeof 身份?.CommandLine === 'string' ? 参数(身份.CommandLine) : []
        if (Number(身份?.ProcessId) !== Number(pid) || typeof exe !== 'string' ||
            !path.win32.isAbsolute(exe) || path.win32.basename(exe).toLowerCase() !== 'node.exe' ||
            argv.length < 2 || !path.win32.isAbsolute(argv[0]) || 规范(argv[0]) !== 规范(exe) ||
            !path.win32.isAbsolute(argv[1]) || 规范(argv[1]) !== 目标) { 跳过(pid); continue }
        const 收 = 执行('taskkill', ['/F', '/PID', String(Number(pid))], 选项)
        if (!收.error && 收.status === 0) log('[工作台] 收掉了占着 ' + 端口 + ' 的孤儿进程（PID ' + pid + '）')
        else log('[工作台] 回收占用进程失败（PID ' + pid + '）')
      } catch { 跳过(pid) }
    }
  } catch { log('[工作台] 收孤儿失败（不影响使用）') }
}

/* ============================================================
   **端口上跑的是不是「磁盘上这份代码」？**
   ------------------------------------------------------------
   用户报的：「上传图片时，存不上：未知接口 /api/skins」

   查出来：7317 上蹲着的是**几小时前起的旧进程**。
   Node 只在启动那一刻读一次源码 —— 我改完 server.mjs，
   那个进程内存里还是旧的，压根不认识 /api/skins。

   而插件当时的判断只有一句「端口上有人吗 + 它认不认 /api/state」，
   认了就当自己的接管 —— **从不问它是哪个版本**。
   所以每次我改完代码，作者都得手动重启才看得到。

   server.mjs 那边有个「指纹」（几个源文件的大小+改时间取 sha1，
   改一个字就变）。这里算一份一样的，对不上就收掉重起。

   **算法必须和 server.mjs 里那个一模一样** ——
   checkall 里有一条测试专门钉着这件事，改了一边就会红。
   ============================================================ */
export function 磁盘上的指纹(root) {
  try {
    const 件 = ['server.mjs', 'prototype/engine.js', 'prototype/data.js']
    return createHash('sha1').update(件.map(function (f) {
      const p = path.join(root, f)
      const st = statSync(p)
      return f + ':' + st.size + ':' + Math.floor(st.mtimeMs)
    }).join('|')).digest('hex').slice(0, 16)
  } catch (e) { return '' }
}

/* 端口上那个自报的指纹。**问不到（老得没这个接口）也当它是旧的。** */
async function 端口上的指纹(端口, timeoutMs = 1500) {
  try {
    const r = await fetch('http://127.0.0.1:' + 端口 + '/api/version',
      { signal: AbortSignal.timeout(timeoutMs) })
    if (!r.ok) return ''
    const j = await r.json()
    return (j && j.指纹) || ''
  } catch { return '' }
}

/* 端口上的工作台自报身份：指纹 + 根 + 工程 + 资产桥。只读 /api/version，不触发任何生成。 */
async function 端口身份(端口, timeoutMs = 4000) {
  try {
    const r = await fetch('http://127.0.0.1:' + 端口 + '/api/version',
      { signal: AbortSignal.timeout(timeoutMs) })
    if (!r.ok) return null
    const j = await r.json()
    return j && typeof j === 'object' ? j : null
  } catch { return null }
}

function 同工程路径(a, b) {
  if (!a || !b) return false
  try { return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() } catch { return false }
}
/* ============================================================
   **配置里的工程要是没了，挑一个真有的。**
   ------------------------------------------------------------
   用户报的：「ele打不开网页了，显示红了，没起来」

   根因：配置里写的是 `"project": "tidewatch"`，而那个工程被删了。
   服务端「名字不存在就停下」是对的（打错一个字不该静默开成别的卡），
   于是它 exit(1)，插件这边就一个红的「工作台没起来」。

   但**插件不该因此全废** —— 作者删掉一个工程是很正常的事。

   挑的顺序：
     配置里的还在 → 用它（`话` 是空的，不用吭声）
     不在         → projects/ 下第一个正经工程
     一个都没有   → 空字符串（不传 --project，服务端会建默认那个）

   **提出来单独一个函数是为了能测** —— 它只读目录，不碰网络和进程。
   ============================================================ */
export function 挑工程(cfg, log) {
  const 设 = cfg.studio || {}
  const 要的 = String(设.project || cfg.project || '').trim()
  let 根 = cfg.root || ''
  /* ============================================================
     **工作台在哪儿 —— 配置里那个优先，没有就用插件自带的。**
     ------------------------------------------------------------
     别人装插件时**没有你这个桌面目录**，所以工作台必须跟着插件走
     （build-plugin.mjs 会把 server.mjs + prototype 同步进 plugin/工作室/，
       install.mjs 再把它装到插件目录里）。
     配置里的 root 只在「本机开发」时用 —— 有 server.mjs 才认它。
     ============================================================ */
  const 自带的根 = (function () {
    try { return path.join(import.meta.dirname, '..', '工作室') } catch (e) { return '' }
  })()
  const 有效根 = (function () {
    if (cfg.root && existsSync(path.join(cfg.root, 'server.mjs'))) return cfg.root
    if (自带的根 && existsSync(path.join(自带的根, 'server.mjs'))) return 自带的根
    return cfg.root || ''
  })()
  /* ============================================================
     **下面所有找目录的地方都得用「有效根」，不能用配置里的原始 root。**
     ------------------------------------------------------------
     原来 `根` 一直是 `cfg.root`，下面 `列()` / `正经()` / 两处 existsSync
     全用它。而装好的插件配置里 root 就是空字符串（默认配置），于是
     `path.join('', 'projects')` = 相对路径，被解析到**进程当前目录**：
       profiles\desktop\projects        ← 这个目录永远不存在
     每次启动日志一行 `列工程失败：ENOENT`，工程列表恒为空。
     它不崩（catch 返回 []），所以这行错误在日志里躺了整整一个月。

     实测（2026-11-02 装到 EleKoi 0.2.9+）：07:30 / 11:32 / 21:59 三次启动，
     每次都是同一句 ENOENT —— 而工作台其实跑起来了（服务端自己找到了工程）。
     ============================================================ */
  根 = 有效根
  const 列 = function () {
    try {
      return readdirSync(path.join(根, 'projects'), { withFileTypes: true })
        .filter(function (d) { return d.isDirectory() && d.name.charAt(0) !== '.' })
        .map(function (d) { return d.name })
    } catch (e) {
      /* **别静默。** 这里原来写的是 `catch (e) { return [] }` ——
         而当时 `readdirSync` 压根没 import，抛的 ReferenceError 被它吞了，
         于是「有工程」变成「一个工程都没有」，日志里那句话是错的。 */
      if (typeof log === 'function') log('[工作台] 列工程失败：' + (e && e.message))
      return []
    }
  }
  /* ============================================================
     **兜底要挑一个"正经"的工程**（2026-10-31 · 作者问存档时查出来的）
     ------------------------------------------------------------
     原来兜底是 `有[0]`，而 `readdirSync` 是按名字排的 —— 第一个很可能是
     门禁跑出来的 `__cleartest__` / `__全功能__mwv9an1t` 这种临时工程。

     后果：作者删掉配置里那个工程、重开之后，工作台打开的是**一张测试卡**，
     还以为是自己的卡坏了 —— 这比直接报错更吓人。

     规则：
       · 跳过 `__` 开头（门禁 / 探针）和 `.` 开头（隐藏）
       · 有 `vault/card.json` 的排前面（真的做过卡）
       · 再按 card.json 的修改时间，新的在前
     ============================================================ */
  const 正经 = function (名单) {
    const 排 = []
    for (const 名 of 名单) {
      if (!名 || 名.charAt(0) === '.' || 名.indexOf('__') === 0) continue
      /* 门禁造的临时工程（`_devcheck/三件小事.mjs` 里 `'三件事e2e-' + Date.now()`）。
         它们每次跑门禁都新建一个、有 card.json、而且是「最近修改」的 ——
         正好会顶掉兜底里「最近改过的那个」，作者打开看到一张叫「三件事e2e-mvw9m91j」的卡。 */
      if (/e2e/i.test(名)) continue
      let 时 = 0, 有卡 = 0
      try {
        const 卡 = path.join(根, 'projects', 名, 'vault', 'card.json')
        if (existsSync(卡)) { 有卡 = 1; 时 = statSync(卡).mtimeMs || 0 }
      } catch (e) {}
      排.push({ 名: 名, 有卡: 有卡, 时: 时 })
    }
    排.sort(function (a, b) { return (b.有卡 - a.有卡) || (b.时 - a.时) })
    return 排.map(function (x) { return x.名 })
  }

  if (要的 && existsSync(path.join(根, 'projects', 要的))) return { 用: 要的, 话: '' }
  const 有 = 正经(列())
  if (要的 && 有.length) return { 用: 有[0], 话: '配置里的工程「' + 要的 + '」不在了，先用最近改过的「' + 有[0] + '」' }
  if (要的 && !有.length) return { 用: '', 话: '配置里的工程「' + 要的 + '」不在了，而且一个正经工程都没有 —— 让工作台自己建' }
  /* 没配工程时也一样挑正经的（原来直接返回空 = 让服务端建默认的，
     可服务端建的那个默认名也是写死的，会和一个「刚好同名」的临时工程撞上） */
  if (!要的 && 有.length) return { 用: 有[0], 话: '' }
  return { 用: 要的, 话: '' }
}

export function makeStudio(cfg, log) {
  const 设 = cfg.studio || {}
  /* **测试环境不许自动起服务器。**
     插件自检会调 apply()，那时 root 指向的是工作室本身 ——
     真的 spawn 一个的话，子进程会把测试进程拖住、永不退出。
     （这个坑真踩过：checkall 第 5 步卡了三分多钟。） */
  const 开 = 设.autoStart !== false && !process.env.DSH_CARD_NO_STUDIO
  /* let：服务端遇到端口被占会自己换一个（日志「端口 7317 被别的程序占用了，换一个」），
     宿主从子进程输出里学到真实端口后要能更新它 —— 否则会一直探 7317、永远探不到。 */
  let 端口 = Number(设.port) || 7317
  /* ============================================================
   **配置里的工程要是没了，得自己兜住。**
   ------------------------------------------------------------
   用户报的：「ele打不开网页了，显示红了，没起来」

   根因：配置里写的是 `"project": "tidewatch"`，而那个工程被删了。
   服务端「名字不存在就停下」是对的（打错一个字不该静默开成别的卡），
   于是它 exit(1)，插件这边就一个红的「工作台没起来」。

   但**插件不该因此全废** —— 作者删掉一个工程是很正常的事，
   而工作台是做卡的地方，它得照样能开。

   所以这里挑一个**磁盘上真有的**：
     配置里的还在 → 用它
     不在         → projects/ 下第一个正经工程
     一个都没有   → 不传 --project（服务端会建它自己的默认工程）
   ============================================================ */
  const 挑的 = 挑工程(cfg, log)
  const 工程 = 挑的.用
  const 上限 = Number(设.maxRestarts) || 3
  /* ============================================================
     要不要自动打开浏览器。**默认不要。**
     ------------------------------------------------------------
     一开始默认弹 —— 因为那时候没有别的入口，不弹的话
     别人不知道 http://127.0.0.1:7317 这个地址。

     现在侧边栏底部有个「做卡」图标了（点击 → 宿主打开浏览器），
     那个入口更好用：**用户想开的时候才开，不想开就不烦他。**
     每次启动都弹一个标签页，久了就是骚扰。

     想要弹的话，在配置里写 "openBrowser": true，
     或者去工作台的「外观」页勾一下。
     ============================================================ */
  const 弹浏览器 = 设.openBrowser === true

  let 子进程 = null
  let 孩子的话 = ''      /* 子进程 stderr 的最后几行 —— 报红时要说出来 */
  let 状态 = 'idle'        /* idle | starting | ready | external | failed | off */
  let 说明 = ''
  let 重启次数 = 0
  let 定时器 = null
  let 关掉了 = false
  /* **我们自己的进程最后一次死掉是什么时候。** 用来区分
     「端口上还有残留监听」和「真的别人在跑」—— 见 起() 里那段。 */
  let 上个孩子死掉 = 0
  /* 端口上那个工作室是**我接管来的**（不是我 spawn 的）。
     关插件时要顺手收掉，不然会攒孤儿进程。 */
  let 接管来的 = false
  /* 看门狗。
     **这是「过一段时间就不能用了」那条的正面解法。**
     不管它为什么掉（被更新器杀了、脚本崩了、谁手动关了），
     只要是我们管的，就把它拉回来。 */
  let 看门 = null
  let 看门检查中 = false
  let 连续失联次数 = 0
  let 启动中Promise = null
  const 看门间隔 = Math.max(5000, Number(设.watchdogMs) || 15000)
  const 子进程还活着 = () => !!(子进程 && 子进程.exitCode === null && 子进程.signalCode === null && !子进程.killed)

  /* ============================================================
     **有效根 / 自带的根：这里必须再算一份**（2026-10-16 修）
     ------------------------------------------------------------
     真事故：挑工程() 里声明了它们，可这一段在**另一个函数**里 ——
     于是运行时报 `有效根 is not defined`，工作台模块整个加载失败 ✗，
     侧边栏那个按钮就变成「做卡（起不来）」，点了只落回主页。
     日志里那句话就是它：[注意] 工作台模块加载失败：有效根 is not defined

     这里按同样的规则再算一份：配置里的 root 优先（且要有 server.mjs），
     否则用插件自带的 工作室/（别人装插件也带得走）。
     cfg 用 typeof 兜一下，免得这个作用域里根本没有它。
     ============================================================ */
  const 是临时解压目录 = (r) => {
    const s = String(r || '').replace(/\//g, '\\')
    if (!s) return false
    return /\\AppData\\Local\\Temp\\/i.test(s)
      || /360zip\$Temp|Rar\$|7zO[0-9A-Fa-f]+|WinRAR|Bandizip\\Temp|\\Temp\\pk\d+/i.test(s)
  }
  const 自带的根 = (function () {
    try { return path.join(import.meta.dirname, '..', '工作室') } catch (e) { return '' }
  })()
  const 有效根 = (function () {
    const 配置根 = (typeof cfg === 'object' && cfg && typeof cfg.root === 'string') ? cfg.root : ''
    if (配置根 && 是临时解压目录(配置根) && 自带的根 && existsSync(path.join(自带的根, 'server.mjs'))) {
      log('[工作台] 忽略临时/压缩预览目录 root（' + 配置根 + '），改用插件自带持久目录：' + 自带的根)
      return 自带的根
    }
    if (配置根 && existsSync(path.join(配置根, 'server.mjs'))) return 配置根
    if (自带的根 && existsSync(path.join(自带的根, 'server.mjs'))) return 自带的根
    return 配置根
  })()
  const 脚本 = path.join(有效根, 'server.mjs')
  const 能不能起 = () => !!(有效根 && existsSync(脚本))
  /* 找到的那个真 node。找不到就退回 process.execPath ——
     那样在 ElecKoi 里会被更新器按名字一起杀掉，所以宁可吵一句。 */
  const 结点 = 找node(cfg)

  async function 探一次() {
    const 活 = await studioAlive(端口)
    if (活) {
      连续失联次数 = 0
      状态 = 子进程还活着() ? 'ready' : 'external'
      if (状态 === 'ready') 说明 = ''
      return true
    }
    if (子进程还活着()) {
      /* 进程仍在运行（如正在解包 200MB+ 大卡），不因单次探活超时误标 failed */
      状态 = 'ready'
      return false
    }
    状态 = 'idle'
    return false
  }

  let 资产连接环境 = {}
  function 起(连接环境) {
    if (连接环境) 资产连接环境 = 连接环境
    if (启动中Promise) return 启动中Promise
    启动中Promise = 起本体().finally(() => { 启动中Promise = null })
    return 启动中Promise
  }
  async function 起本体() {
    if (!开) {
      状态 = 'off'
      说明 = process.env.DSH_CARD_NO_STUDIO ? '（测试环境，不自动启动）' : '自动启动被配置关掉了'
      return
    }
    if (关掉了) return
    if (子进程还活着() && await studioAlive(端口)) {
      连续失联次数 = 0
      状态 = 'ready'
      说明 = ''
      开看门狗()
      return
    }
    /* ============================================================
       **这里原来有个误判，是「要重启 ElecKoi 才好」的直接原因。**
       ------------------------------------------------------------
       孩子刚死的时候端口不一定马上空（Windows 释放监听要一会儿）。
       原来的逻辑是「端口有人 → 不是我起的 → 我不动它」，
       于是在那个空窗期它判定成「别人的工作室」，子进程保持 null ——
       **然后残留监听消失，就再也没人管了。**

       日志里这一串就是这个：
         ✗ 进程退出了（代码 4294967295）
         1/3 秒后重试
         已经有工作室在跑了（不是我起的，我不动它）   ← 永久放弃

       现在：**刚死过孩子就多等一会儿**，等端口真空了再起自己的。
       ============================================================ */
    if (await studioAlive(端口) && 上个孩子死掉 && !子进程) {
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 500))
        if (关掉了) return
        if (!(await studioAlive(端口))) break
      }
    }
    /* **端口上有东西 —— 先问清楚它是哪个版本。**
       这一步是「改了代码却不生效」的正解：
       凡是端口上那个自报的指纹对不上磁盘这份，就当它是旧的，收掉重起。
       （老得没有 /api/version 的更得收 —— 那种十有八九是本月初的代码。） */
    if (await studioAlive(端口)) {
      const 该是 = 能不能起() ? 磁盘上的指纹(有效根) : ''
      const 身份 = await 端口身份(端口)
      const 期望资产桥 = String(资产连接环境.ELECKOI_STUDIO_ASSET_BRIDGE || '')
      const 实际资产桥 = String((身份 && 身份.资产桥) || '')
      const 桥匹配 = !期望资产桥 || !实际资产桥 || 实际资产桥 === 期望资产桥
      /* 同根同指纹即视为当前工作台（用户在工作台内新建/切换/诊断副本工程属于正常操作，绝不能因此拒用并换端口！） */
      const 可复用 = !!(身份 && 身份.根 && 同工程路径(身份.根, 有效根) && 身份.指纹 === 该是 && 桥匹配)
      if (!可复用) {
        if (身份 && 身份.根 && 同工程路径(身份.根, 有效根) && !桥匹配) {
          log('[工作台] 端口 ' + 端口 + ' 上的旧工作台仍绑定过期宿主桥，先回收再重启')
          try { 杀端口的占用者(端口, 有效根, log) } catch {}
          for (let w = 0; w < 8; w++) {
            await new Promise((r) => setTimeout(r, 400))
            if (!(await studioAlive(端口, 1000))) break
          }
        }
        if (await studioAlive(端口, 1500)) {
          log('[工作台] 端口 ' + 端口 + ' 上的实例不可复用（身份/根/指纹不匹配）—— 不接管，改用空闲端口')
          let 新端口 = 端口 + 1
          while (新端口 < 端口 + 20 && await studioAlive(新端口, 1500)) 新端口 += 1
          if (新端口 >= 端口 + 20) {
            状态 = 'failed'; 说明 = '附近端口都被占用，无法启动当前工程的工作台'; return
          }
          端口 = 新端口
        }
      }
    }

    if (await studioAlive(端口)) {
      /* 已经在跑 —— 可能是上次没关干净，也可能是你自己起的。
         **两种都不能再起一个**，否则会抢端口。 */
      状态 = 子进程 ? 'ready' : 'external'
      /* **接管来的也要管。** 上一个 ElecKoi 被强杀时，如果当时的工作室
         是真 node 起的，它会活下来变成孤儿占着端口 —— 那其实是好事
         （更新完页面还活着）。我们接管它，并在关插件时收掉。 */
      接管来的 = !子进程

      说明 = 子进程 ? '' : '接管了一个已经在跑的工作室（上次留下的）'
      /* 地址**必须写在日志里** —— 默认不弹浏览器了，
         日志就是"工作台在哪"的唯一线索。 */
      log('[工作台] ' + (说明 || '工作室在跑') + ' · http://127.0.0.1:' + 端口 +
        (弹浏览器 ? ' · 按配置打开浏览器' : ' · 要打开点 ElecKoi 侧边栏底部的「做卡」'))
      /* **接管来的也必须开看门狗。**
         （这正是用户那个场景：更新把 ElecKoi 按名字杀了，工作室
           活下来成了孤儿；新 ElecKoi 接管它 —— 然后它哪天自己退了，
           没有任何人管。实测过一次，看门狗确实没起。） */
      开看门狗()
      /* **配置要传下去。** 不传的话 `studio.browser` 那个键就是死的 ——
         用户在配置里点名叫了浏览器，插件当作没看见（这个洞真有过）。 */
      if (弹浏览器) 开浏览器('http://127.0.0.1:' + 端口 + '/', log, { 配置: cfg })
      return
    }
    if (!能不能起()) {
      状态 = 'failed'
      说明 = '找不到 server.mjs —— 检查配置里的 root'
      log('[工作台] ✗ ' + 说明)
      return
    }
    状态 = 'starting'
     /* **把子进程最后那几行留个底。**
        原来报的是「进程退出了（代码 1）」—— 那种红完全没法查，
        而服务端其实已经把人话写在 stderr 里了。 */
     孩子的话 = ''
    说明 = ''
    const 用哪个 = 结点 ? 结点.路 : process.execPath
    const 前缀 = (结点 && Array.isArray(结点.前缀)) ? 结点.前缀 : []
    const 参数 = [...前缀, 'server.mjs']
    if (!弹浏览器) 参数.push('--no-open')
    if (工程) 参数.push('--project', 工程)
    if (挑的.话) log('[工作台] ' + 挑的.话)
    /* **用真 node，不用 process.execPath。**
       在 ElecKoi 里 process.execPath 是 G:\Eleckoi\ElecKoi.exe ——
       起出来的东西名字也叫 ElecKoi.exe，于是更新器一句
       taskkill /IM ElecKoi.exe 就把工作室一起杀了（日志里的 -1 退出码）。
       换成真 node 之后按名字杀 ElecKoi 杀不到它，**更新完不用重启。** */
    log('[工作台] 启动：' + 用哪个 + ' ' + 参数.join(' ') +
      (结点 ? '（node 来自' + 结点.来源 + (结点.绑定 ? ' —— ElecKoi 关它就关' : '') + '）'
            : '（⚠ 没找到 node，退用 ElecKoi 自己 —— 更新时会被一起杀掉，建议装个 node 或在配置里写 studio.node）'))
    try {
      /* **跟着 ElecKoi 一起生、一起死。**（正常退出时）
         它是子进程，插件卸载时我们主动 kill（见 停()）—— 不留僵尸。
         （脱离父进程那套试过：那样任务管理器里会挂一个没人管的 node。
           不过「被 taskkill 强杀」时它会活下来 —— 那正是我们要的：
           更新完页面还开着；下次启动插件接管它，关插件时按端口收掉。） */
      子进程 = spawn(用哪个, 参数, {
        cwd: 有效根, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
        /* 万一退回 ElecKoi.exe，这个变量让它当 node 用而不是开窗口。
           **PORT 也要传。** 配置里的 studio.port 原来只用来做健康检查，
           从来没告诉过服务 —— 也就是说改了端口的话，插件会一直去探
           那个空端口、永远探不到，然后反复起一堆服务（都落在 7317）。 */
        env: Object.assign({}, process.env, {
          ELECTRON_RUN_AS_NODE: '1',
          PORT: String(端口),
          ELECKOI_STUDIO_NO_OPEN: !弹浏览器 ? '1' : '',
          ...(工程 ? { ELECKOI_STUDIO_PROJECT: 工程 } : {}),
          ...资产连接环境
        })
      })
    } catch (e) {
      状态 = 'failed'; 说明 = '起不来：' + e.message
      log('[工作台] ✗ ' + 说明)
      return
    }
    /* 脱离之后管道会断 —— 断了就算了，别刷一堆 EPIPE。
       工作台自己会往它那个黑窗口（如果有的话）写。 */
    try {
      子进程.stdout.on('data', (b) => {
        const s = String(b).trim()
        if (!s) return
        log('[工作台] ' + s.slice(0, 200))
        /* **学到真实端口**：server.mjs 在 7317 被占时会换一个端口并打印地址。
           不接这一步，宿主/页面会一直等 7317（真机事故：新工程跑到 7319，顶栏一直说『工作台还没起来』）。 */
        const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(s)
        if (m) {
          const p = Number(m[1])
          if (p && p !== 端口) { log('[工作台] 实际端口 ' + p + '（' + 端口 + ' 被占用，已跟着切）'); 端口 = p }
        }
      })
       子进程.stderr.on('data', (b) => {
         const s = String(b).trim()
         if (!s) return
         孩子的话 = (孩子的话 + ' ' + s).slice(-600)
         log('[工作台] ! ' + s.slice(0, 200))
       })
      子进程.on('error', () => {})
    } catch (e) {}
    子进程.on('exit', (code) => {
       /* **记下时刻。** 起() 靠它区分「端口残留」和「别人的工作室」。 */
      上个孩子死掉 = Date.now()
      子进程 = null
      if (关掉了) return
      状态 = 'failed'
       /* 服务端自己写的人话优先 —— 比如「没有这个工程：xxx」。 */
       const 原因 = String(孩子的话 || '').replace(/\s+/g, ' ').trim()
       说明 = 原因 ? ('起不来：' + 原因.slice(0, 160)) : ('进程退出了（代码 ' + code + '）')
      log('[工作台] ✗ ' + 说明)
      /* **重启有上限。** 端口被占、脚本报错这类问题会一直退，
         不限次数就成了死循环 —— 那种情况比"没起来"更糟，
         因为它会一直刷日志、一直吃 CPU。 */
      if (重启次数 < 上限) {
        重启次数++
        log('[工作台] ' + 重启次数 + '/' + 上限 + ' 秒后重试')
        定时器 = setTimeout(() => { 起() }, 3000)
      } else {
        说明 += '（已经重试 ' + 上限 + ' 次，不再试了）'
        log('[工作台] ✗ ' + 说明)
      }
    })
    /* 等它就绪 —— Windows 最多等 15 秒，安卓 / Linux / macOS 最多等 30 秒（兼顾手机与模拟器冷启动） */
    const 最多轮 = process.platform === 'win32' ? 30 : 60
    for (let i = 0; i < 最多轮; i++) {
      await new Promise((r) => setTimeout(r, 500))
      if (await studioAlive(端口)) {
        重启次数 = 0
        状态 = 'ready'
        /* 现在这个是我自己起的了 —— 接管标记清掉，
           不然 停() 会多按端口杀一次（虽然杀的是同一个，但语义不对）。 */
        接管来的 = false
        log('[工作台] 就绪：http://127.0.0.1:' + 端口)
        开看门狗()
        return
      }
      if (!子进程) return   /* 已经退了，exit 那边会处理 */
    }
    状态 = 'failed'
    说明 = '起来了但一直没响应（等了 ' + Math.round(最多轮 / 2) + ' 秒）'
    log('[工作台] ✗ ' + 说明)
  }

  /* ============================================================
     看门狗
     ------------------------------------------------------------
     用户报的问题：「每次更新后还是一段时间后，需要重启 ElecKoi 才能
                     继续用网页制卡，不然显示加载出错。」

     **两个原因，这是第二个的正面解法。**
       · 「更新后」→ 工作室被按名字一起杀了（用真 node 解决，见上面）
       · 「一段时间后」→ 掉了以后**没有任何人去把它拉回来**

     原来只有「进程 exit 事件」那一条路会重试，而且最多 3 次就永久放弃。
     凡是没走到那条路的（被外部杀了但事件没到、端口被别人抢了、
     接管来的那个孤儿自己退了……）都会静默躺在那里。

     看门狗每 15 秒问一句「它还活着吗」，不活就重新起。
     **不是靠猜原因，是直接看结果。**
   ============================================================ */
  function 开看门狗() {
    if (看门 || 关掉了) return
    看门 = setInterval(async () => {
      if (关掉了 || 看门检查中 || 启动中Promise) return
      /* 只管我们自己起的 / 接管的。别人手动开的（external）不动 ——
         那种情况用户自己知道怎么处理，我们插手反而添乱。 */
      if (!子进程 && !接管来的) return
      看门检查中 = true
      try {
        if (await studioAlive(端口)) {
          连续失联次数 = 0
          if (状态 !== 'ready' && 状态 !== 'external') {
            状态 = 子进程还活着() ? 'ready' : 'external'
            if (状态 === 'ready') 说明 = ''
          }
          return
        }
        连续失联次数 += 1
        const 仍活 = 子进程还活着()
        /* 进程仍活着时（如正在手机上解包 200~350MB 超大卡或切后台短暂冻结），
           绝不因短暂探活超时就标 failed 或丢弃子进程 —— 需连续 8 次失联（~120s）才判定真卡死 */
        const 容忍上限 = 仍活 ? 8 : 2
        if (连续失联次数 < 容忍上限) {
          log('[工作台] 看门狗探活暂未响应（' + 连续失联次数 + '/' + 容忍上限 + '，' + (仍活 ? '进程仍在运行，繁忙中暂不判定离线' : '等待复核') + '）')
          return
        }
        连续失联次数 = 0
        重启次数 = 0
        状态 = 'starting'
        说明 = '工作台无响应，正在自动恢复…'
        log('[工作台] 看门狗确认工作台连续失联，执行自动恢复')
        if (仍活) {
          try { 子进程.kill() } catch {}
        }
        子进程 = null
        try { await 起() } catch (e) {
          状态 = 'failed'
          说明 = '看门狗重启失败：' + (e && e.message)
          log('[工作台] ' + 说明)
        }
      } finally {
        看门检查中 = false
      }
    }, 看门间隔)
    /* **不许拖住进程退出。** interval 默认会让 Node 保持活着；
       插件卸载时不 clearInterval 的话，宿主可能退不掉。 */
    if (看门 && typeof 看门.unref === 'function') 看门.unref()
  }

  async function 立即恢复() {
    if (关掉了) return 状态行()
    if (await studioAlive(端口, 4000)) {
      连续失联次数 = 0
      状态 = 子进程还活着() ? 'ready' : 'external'
      if (状态 === 'ready') 说明 = ''
      开看门狗()
      return 状态行()
    }
    if (子进程还活着()) {
      /* 子进程还在运行（如大卡解包中），再给一次探活机会而不强杀打断用户任务 */
      await new Promise((r) => setTimeout(r, 1500))
      if (await studioAlive(端口, 4000)) {
        连续失联次数 = 0
        状态 = 'ready'
        说明 = ''
        return 状态行()
      }
    }
    连续失联次数 = 0
    重启次数 = 0
    try { await 起() } catch (e) {
      状态 = 'failed'
      说明 = '重试启动失败：' + (e && e.message)
    }
    return 状态行()
  }

  function 状态行() {
    const 址 = 'http://127.0.0.1:' + 端口
    if (状态 === 'ready') return { 状态, 址, 话: '做卡工作台已就绪' }
    if (状态 === 'external') return { 状态, 址, 话: '工作室在跑（上次留下的，插件接管了；掉了会自动拉回来）' }
    if (状态 === 'starting') return { 状态, 址, 话: '正在启动工作台…' }
    if (状态 === 'failed') return { 状态, 址, 话: '工作台没起来：' + 说明 }
    if (状态 === 'off') return { 状态, 址, 话: 说明 }
    return { 状态, 址, 话: '工作台没在跑' }
  }

  function 停() {
    关掉了 = true
    if (定时器) { clearTimeout(定时器); 定时器 = null }
    if (看门) { clearInterval(看门); 看门 = null }
    if (子进程) {
      log('[工作台] 关掉')
      try { 子进程.kill() } catch {}
      子进程 = null
    } else if (接管来的) {
      /* ============================================================
         收掉接管的那个孤儿
         ------------------------------------------------------------
         场景：上一次 ElecKoi 被更新器强杀，工作室（真 node）活了下来。
         这次启动我们接管了它。用户关 ElecKoi 时，如果不管它，
         任务管理器里就会一直挂着一个没人管的 node ——
         那正是当初不用 detached 的原因。

         **按端口找，不按进程名。** ElecKoi 的进程名就叫 ElecKoi.exe，
         taskkill /IM ElecKoi.exe 会把整个游戏一起关了。
         ============================================================ */
      log('[工作台] 关掉（接管的那个，按端口收）')
      杀端口的占用者(端口, 有效根, log)
    }
  }

  return { 起, 停, 状态行, 探一次, 立即恢复, get 状态() { return 状态 }, get 端口() { return 端口 } }
}
