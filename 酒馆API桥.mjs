/* ============================================================
   酒馆API桥 · 给「卡自己调模型」用的本地转发
   ============================================================

   **为什么要它**

   有些酒馆卡自己会调外部模型干点**辅助**的事，比如道渊的「微信/玉简」面板 ——
   玩家点一下，卡就 fetch 一个 /chat/completions，生成一段微信式聊天记录。

   这些卡原本要求玩家自己填 base url + key。在 ElecKoi 里：

     · 玩家没有现成的 key 可填（ElecKoi 用订阅，key 在它自己的配置里）
     · 就算填了，也是在烧第二份钱

   这个桥把两头接起来：**卡照原样发请求，桥用 ElecKoi 自己那份配置转发出去。**

   ------------------------------------------------------------------

   **★ 最关键的设计约束：不能干扰主 agent ★**

   这是需求里明确的一条。所以这个桥：

     做：  纯 HTTP 转发 / 补一个必需的 header / 记日志
     不做：不注册 agent 工具、不写对话历史、不改设定库、不碰变量、
           不经过 DSH、不拉任何 agent

   结果：**主 agent 从头到尾不知道它存在** ——
   对话历史一个字不多、工具调用一次不多、上下文一点不占。

   （反例：把「生成微信记录」做成设定库条目让主 agent 顺手做 ——
     那每轮都会在主 agent 的注意力里插一脚。**那是错的做法。**）

   ------------------------------------------------------------------

   **怎么用**

     node 酒馆API桥.mjs                 # 起在 127.0.0.1:19100
     node 酒馆API桥.mjs --口 19200       # 换端口
     node 酒馆API桥.mjs --看             # 只打印解析到的配置，不起服务

   卡那边不用改 —— 兼容层会拦下 /chat/completions 转到这里。
   ============================================================ */

import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const 默认口 = 19100

function 用户目录() {
  return process.env.USERPROFILE || process.env.HOME || os.homedir()
}

/* ---------- 找 ElecKoi / DSH 的配置 ---------- */

function 存在的(们) {
  return 们.filter(function (p) {
    try { return fs.statSync(p).size > 0 } catch (e) { return false }
  })
}

export function 找凭据文件() {
  return 存在的([
    path.join(用户目录(), '.dsh', '.credentials.yaml'),
    path.join(process.env.APPDATA || '', 'eleckoi-desktop', 'dsh-runtime', 'home', '.credentials.yaml')
  ])
}

/** 凭据文件是简单 YAML，只要 refs 段里的 KEY: VALUE。 */
export function 读凭据(文件) {
  const 出 = {}
  try {
    const c = fs.readFileSync(文件, 'utf8')
    for (const m of c.matchAll(/^\s+([A-Z][A-Z0-9_]*):\s*(\S+)\s*$/gm)) 出[m[1]] = m[2]
  } catch (e) {}
  return 出
}

/** .dshw-api.json：ElecKoi 自己列出来的模型服务（名字 / provider / 用哪个 key）。 */
export function 读模型服务() {
  const 候选 = 存在的([path.join(用户目录(), '.dsh', '.dshw-api.json')])
  if (!候选.length) return []
  try {
    const j = JSON.parse(fs.readFileSync(候选[0], 'utf8'))
    return Array.isArray(j.models) ? j.models : []
  } catch (e) { return [] }
}

/** 缓存里记着真实 baseURL（比如 opencode-go-models.json）。 */
export function 读端点缓存() {
  const 出 = {}
  const 目录 = path.join(用户目录(), '.dsh', 'cache')
  try {
    for (const f of fs.readdirSync(目录)) {
      if (!/models\.json$/i.test(f)) continue
      try {
        const j = JSON.parse(fs.readFileSync(path.join(目录, f), 'utf8'))
        if (j && typeof j.baseURL === 'string' && j.baseURL) {
          const 名 = f.replace(/-models\.json$/i, '').replace(/-/g, '_')
          出[名] = { baseURL: j.baseURL, 模型: (j.ids || []).map(function (x) { return x && x.id }).filter(Boolean) }
        }
      } catch (e) {}
    }
  } catch (e) {}
  return 出
}

/**
 * 挑一个能用的上游。
 *
 * 顺序：ElecKoi 自己列的第一个服务 → 缓存里能对上号的端点 → 报错。
 * **不写死任何机器路径和 key** —— 全从 ElecKoi 自己的配置里读，
 * 你换号换端点，桥跟着换。
 */
export function 选上游() {
  const 凭据 = {}
  for (const f of 找凭据文件()) Object.assign(凭据, 读凭据(f))
  const 服务 = 读模型服务()
  const 缓存 = 读端点缓存()

  for (const m of 服务) {
    const key = m.keyRef ? 凭据[m.keyRef] : ''
    const 键名 = String(m.provider || '').toLowerCase()
    let baseURL = String(m.baseUrl || '').trim()
    let 模型 = []
    // 缓存名可能是 opencode_go / opencode-go 两种写法，都试一下
    for (const k of Object.keys(缓存)) {
      if (k === 键名 || k.replace(/_/g, '-') === 键名 || k.replace(/-/g, '_') === 键名) {
        baseURL = baseURL || 缓存[k].baseURL
        模型 = 缓存[k].模型
        break
      }
    }
    if (!baseURL) baseURL = Object.values(缓存).length ? Object.values(缓存)[0].baseURL : ''
    if (!模型.length) 模型 = (Object.values(缓存)[0] || {}).模型 || []
    if (key && baseURL) return { 名字: m.name || m.provider || '（未命名）', baseURL: baseURL.replace(/\/+$/, ''), key: key, 模型: 模型 }
  }

  // 退路：凭据里有什么 key 就用什么
  const 兜底 = 存在的([
    path.join(process.env.APPDATA || '', 'eleckoi-desktop', 'dsh-runtime', 'generated-config')
  ])
  for (const d of 兜底) {
    try {
      for (const f of fs.readdirSync(d)) {
        if (!/providers.*\.ya?ml$/i.test(f)) continue
        const c = fs.readFileSync(path.join(d, f), 'utf8')
        const 端 = /"baseURL"\s*:\s*"([^"]+)"/.exec(c)
        const 键 = /"apiKeyEnv"\s*:\s*"([^"]+)"/.exec(c)
        const 名 = /"displayName"\s*:\s*"([^"]+)"/.exec(c)
        if (端 && 键 && 凭据[键[1]]) {
          const 列 = []
          for (const mm of c.matchAll(/"id"\s*:\s*"([^"]+)"/g)) 列.push(mm[1])
          return { 名字: (名 ? 名[1] : 键[1]) + '（配置兜底）', baseURL: 端[1].replace(/\/+$/, ''), key: 凭据[键[1]], 模型: 列.slice(0, 8) }
        }
      }
    } catch (e) {}
  }
  return null
}

/* ---------- CORS ---------- */
/* 卡在 srcdoc iframe 里跑，源是 dsh-app://app 或 null —— 对 127.0.0.1 都算跨源。
   所以必须给 CORS 头。绑死在 127.0.0.1 + 只有本机能连，风险可控。
   另外带上 PNA 头 —— 新版 Chrome 对「公网页 → 本地端口」会拦。 */
function 给CORS(头) {
  头['access-control-allow-origin'] = '*'
  头['access-control-allow-headers'] = 'authorization, content-type, x-opencode-session, x-requested-with'
  头['access-control-allow-methods'] = 'GET, POST, OPTIONS'
  头['access-control-expose-headers'] = '*'
  头['access-control-allow-private-network'] = 'true'
  头['access-control-max-age'] = '86400'
}

function 读全部(req) {
  return new Promise(function (好) {
    const 块 = []
    req.on('data', function (c) { 块.push(c) })
    req.on('end', function () { 好(Buffer.concat(块)) })
    req.on('error', function () { 好(Buffer.alloc(0)) })
  })
}

/**
 * 起桥。
 * @param {{口?:number, 上游?:object, 静默?:boolean}} 选项
 */
export async function 起桥(选项 = {}) {
  const 口 = 选项.口 || 默认口
  const 上游 = 选项.上游 || 选上游()
  const 静默 = 选项.静默 === true
  const 记 = function () {
    if (静默) return
    try { console.log.apply(console, arguments) } catch (e) {}
  }

  if (!上游) {
    const 错 = new Error('找不到可用的模型配置。看看 ' + path.join(用户目录(), '.dsh', '.credentials.yaml') + ' 在不在、里面有没有 key。')
    错.是配置问题 = true
    throw 错
  }

  /* 拉一次模型清单，好把卡里写死的 gpt-4o 之类映射成真实存在的型号 */
  let 可用 = 上游.模型.slice()
  if (!可用.length) {
    try {
      const r = await fetch(上游.baseURL + '/models', { headers: { Authorization: 'Bearer ' + 上游.key }, signal: AbortSignal.timeout(10000) })
      const j = await r.json()
      if (j && Array.isArray(j.data)) 可用 = j.data.map(function (x) { return x && x.id }).filter(Boolean)
    } catch (e) {}
  }
  const 默认模型 = 可用.find(function (x) { return /flash/.test(x) }) || 可用[0] || 'deepseek-v4-flash'

  const 服 = http.createServer(async function (req, res) {
    const 头 = {}
    给CORS(头)

    if (req.method === 'OPTIONS') { res.writeHead(204, 头); res.end(); return }

    const 源 = req.headers.origin
    /* ============================================================
       **只收本地来源。**
       ------------------------------------------------------------
       三种要放行的：
         · 没有源（同源请求 / 非浏览器）
         · 卡的 iframe —— 源是 dsh-app://app 或 null
         · **工作台自己** —— 它在 http://127.0.0.1:7700，也是本地

       挡掉的是：普通网页从前台页面上打过来（那些源是 https://…）。
       桥只绑 127.0.0.1，外面本来就连不上；这一层是防「浏览器里开着的
       某个网页偷偷调你本机的桥」。
       ============================================================ */
    if (源 && !/^(null|dsh-app:\/\/|file:\/\/|about:|https?:\/\/127\.0\.0\.1[:/]|https?:\/\/localhost[:/])/.test(源)) {
      res.writeHead(403, Object.assign({ 'content-type': 'application/json; charset=utf-8' }, 头))
      res.end(JSON.stringify({ error: { message: '酒馆API桥只接受来自 ElecKoi 卡片的请求（源：' + 源 + '）' } }))
      return
    }

    const 路 = String(req.url || '').split('?')[0]
    const 体 = await 读全部(req)

    /* ============================================================
       __ping 这个接口 ——「桥在不在」。
       ------------------------------------------------------------
       （别在这段注释里写「两个星号接一个斜杠」那种形状 ——
         它里头就藏着块注释的收尾符号，会把整段提前关掉。
         这个坑记在 LESSONS 的 E-003 里。）

       工作台拿它显示「运行中 / 没起」，卡那边不用它。
       顺带把上游信息带回去 —— 工作台上能看见用的是什么模型。
       ============================================================ */
    if (路 === '/__ping') {
      res.writeHead(200, Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, 头))
      res.end(JSON.stringify({
        ok: true, 桥: '酒馆API桥', 口: 口,
        上游: 上游.名字, 端点: 上游.baseURL,
        模型数: 可用.length, 默认模型: 默认模型,
        模型: 可用.slice(0, 40)
      }))
      return
    }

    /* 模型清单：本地答，不用问上游 */
    if (/\/models\/?$/.test(路)) {
      res.writeHead(200, Object.assign({ 'content-type': 'application/json; charset=utf-8' }, 头))
      res.end(JSON.stringify({ object: 'list', data: 可用.map(function (id) { return { id: id, object: 'model', owned_by: 'eleckoi-bridge' } }) }))
      记('  → 模型清单（' + 可用.length + ' 个）')
      return
    }

    if (!/\/chat\/completions\/?$/.test(路)) {
      res.writeHead(404, Object.assign({ 'content-type': 'application/json; charset=utf-8' }, 头))
      res.end(JSON.stringify({ error: { message: '酒馆API桥只转发 /chat/completions 和 /models，收到的是 ' + 路 } }))
      return
    }

    /* 卡要的模型名可能对不上（它常写 gpt-4o 这种），换成真实存在的 */
    let 要的 = 默认模型
    try {
      const j = JSON.parse(体.toString('utf8') || '{}')
      if (j && typeof j.model === 'string' && 可用.indexOf(j.model) >= 0) 要的 = j.model
      else if (j && typeof j.model === 'string' && j.model) 记('  模型 ' + j.model + ' 不在清单里 → 换 ' + 默认模型)
      j.model = 要的
      /* ★ 别把卡带来的假 key 传给上游（有些卡会填 sk-xxxx 占位） */
      const 出体 = Buffer.from(JSON.stringify(j), 'utf8')
      const 开始 = Date.now()
      const 上 = await fetch(上游.baseURL + '/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + 上游.key,
          'Content-Type': 'application/json',
          /* ★ 这家订阅端点要求这个 header，缺了就 400 MissingSessionID */
          'x-opencode-session': 'eleckoi-bridge-' + process.pid
        },
        body: 出体,
        signal: AbortSignal.timeout(180000)
      })
      const 文 = Buffer.from(await 上.arrayBuffer())
      res.writeHead(上.status, Object.assign({ 'content-type': 上.headers.get('content-type') || 'application/json' }, 头))
      res.end(文)
      let 摘 = ''
      try { 摘 = String(JSON.parse(文.toString('utf8')).choices?.[0]?.message?.content || '').slice(0, 40) } catch (e) {}
      记('  ✓ ' + 要的 + '　' + 上.status + '　' + Math.round((Date.now() - 开始) / 1000) + 's　' + 摘)
      return
    } catch (e) {
      res.writeHead(502, Object.assign({ 'content-type': 'application/json; charset=utf-8' }, 头))
      res.end(JSON.stringify({ error: { message: '酒馆API桥转发失败：' + ((e && e.message) || e) } }))
      记('  ★ 失败：' + ((e && e.message) || e))
      return
    }
  })

  await new Promise(function (好, 坏) {
    服.once('error', 坏)
    服.listen(口, '127.0.0.1', 好)
  })

  记('酒馆API桥已起：http://127.0.0.1:' + 口)
  记('  （工作台用它判断桥在不在：http://127.0.0.1:' + 口 + '/__ping）')
  记('  上游　' + 上游.名字)
  记('  端点　' + 上游.baseURL)
  记('  默认　' + 默认模型 + '（可用 ' + 可用.length + ' 个）')
  记('  隔离　不注册工具 / 不写对话 / 不碰变量 —— 主 agent 不知道它在')

  return {
    口: 口,
    上游: 上游,
    可用: 可用,
    默认模型: 默认模型,
    关: function () { return new Promise(function (好) { 服.close(function () { 好() }) }) }
  }
}

/* ---------- 命令行 ---------- */
const 直接跑 = process.argv[1] && /酒馆API桥\.mjs$/.test(process.argv[1])
if (直接跑) {
  const 参 = process.argv.slice(2)
  const i口 = 参.indexOf('--口')
  const 口 = i口 >= 0 ? Number(参[i口 + 1]) : 默认口
  const 只看 = 参.includes('--看')

  const 上游 = 选上游()
  if (只看) {
    console.log('凭据文件：')
    const f = 找凭据文件()
    console.log(f.length ? f.map(function (x) { return '  ' + x }).join('\n') : '  （一个都没有）')
    console.log('模型服务：')
    const s = 读模型服务()
    console.log(s.length ? s.map(function (x) { return '  ' + x.name + '  provider=' + x.provider + '  keyRef=' + x.keyRef }).join('\n') : '  （没有）')
    console.log('端点缓存：')
    const c = 读端点缓存()
    console.log(Object.keys(c).length ? Object.entries(c).map(function (e) { return '  ' + e[0] + ' → ' + e[1].baseURL + '（' + e[1].模型.length + ' 个模型）' }).join('\n') : '  （没有）')
    console.log('选中的上游：')
    console.log(上游 ? '  ' + 上游.名字 + '\n  ' + 上游.baseURL + '\n  key 长度 ' + 上游.key.length : '  ★ 挑不出来')
    process.exit(0)
  }

  try {
    await 起桥({ 口: 口 })
  } catch (e) {
    console.error('★ ' + ((e && e.message) || e))
    process.exit(1)
  }
}
