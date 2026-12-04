/* ============================================================
   外链内联.mjs · 把替换文本里的外部资源拉下来就地内联
   ------------------------------------------------------------
   **为什么必须做：**

   ElecKoi 的富消息 iframe 里，**任何一次资源加载失败都会上报**：

     addEventListener('error', e => {
       if (e.target !== window && e.target.tagName)
         report(new Error('资源加载失败: ' + (e.target.src || e.target.href || e.target.tagName)))
     }, true)

   父窗口收到 eleckoi:frontend-error 之后会**把整个 iframe 换成错误框**：

     d ? <div class="rich-message-error">互动消息加载失败：{d}</div> : <iframe …>

   也就是说 —— **一张卡里只要有一处外链加载不上，整块界面就没了**。
   实测：千恋万花 → 「互动消息加载失败：资源加载失败: STYLE」
   （那个 STYLE 就是 <style> 里的 @import 挂了，浏览器在 <style> 上派发的 error）。

   **所以外链必须拉平。** 这里处理三种：

     ① <style> 里的 @import url(外链)
     ② <link rel="stylesheet" href="外链">
     ③ <script src="外链">

   ② ③ 拉不到就**整条删掉**（脚本删掉顶多少功能；留着会让整块挂掉）。
   ① 拉不到就把那句 @import 删掉（字体丢了，但界面能出来）。

   **转义：** ElecKoi 处理替换文本时会跑一遍 replacementFor()，
   它会吃掉 \$\$ / \$& / \$数字 / {{match}}。
   内联进来的 CSS 或 JS 万一含这些，必须**先转义**，不然会被悄悄改掉。
   （函数见下面的 转义替换符 —— 一次扫描、每种前面补一个 \$。）

   用法：
     node 外链内联.mjs <卡.json> [--写出 新卡.json]
     node 外链内联.mjs --扫 <目录>          只报账
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'

const 超时 = 25000

/** ElecKoi 会吃掉的记号，一次扫描、每种前面补一个 $ 就不会被吃 */
export function 转义替换符(s) {
  return String(s).replace(/\$\$|\$&|\$(\d)|\{\{match\}\}/gi, (m) => {
    /* {{match}} 没法用加 $ 的办法绕开，直接告警由调用方决定 */
    if (/^\{\{match\}\}$/i.test(m)) return m
    return '$' + m
  })
}
/** 这段文本里有没有没法安全内联的东西 */
function 有危险记号(s) {
  return /\{\{match\}\}/i.test(String(s))
}

/* URL 级缓存 —— 同一个字体 CSS 在好几张卡里出现（font-awesome 就见 6 次），
   不做缓存就得下 6 遍。 */
const 缓存 = new Map()
async function 拉(址, 类型) {
  const 键 = 址 + '|' + (类型 || '')
  if (缓存.has(键)) return 缓存.get(键)
  const 果 = await 拉真的(址, 类型)
  缓存.set(键, 果)
  return 果
}
async function 拉真的(址, 类型) {
  try {
    const r = await fetch(址, { redirect: 'follow', signal: AbortSignal.timeout(超时) })
    if (!r.ok) return { ok: false, 为什么: 'HTTP ' + r.status }
    const t = await r.text()
    if (!t.trim()) return { ok: false, 为什么: '空的' }
    return { ok: true, 文: t, 类型: r.headers.get('content-type') || 类型 || '' }
  } catch (e) {
    return { ok: false, 为什么: String((e && e.message) || e).slice(0, 80) }
  }
}

/** 补全成绝对地址 */
function 绝对(址, 基) {
  if (!址) return ''
  if (/^(https?:|data:|blob:)/i.test(址)) return 址
  try { return new URL(址, 基 || 'https://x/').href } catch (e) { return 址 }
}

/* ============================================================
   主函数 —— 就地把一条文本里的外链拉平
   ============================================================ */
export async function 内联一条(文, 选项 = {}) {
  const 报 = { import: [], link: [], script: [], 删了: 0, 内联了: 0, 失败: [] }
  if (!文 || !/<|@import/i.test(文)) return { 文, 报 }

  /* ---------- ① <style> 里的 @import ---------- */
  const 样式块 = [...String(文).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)]
  for (const 块 of 样式块) {
    const css = 块[1]
    const 条 = [...css.matchAll(/@import\s+url\(\s*['"]?([^'")]+)['"]?\s*\)\s*;?/gi)]
    for (const m of 条) {
      const 址 = 绝对(m[1].trim())
      const 果 = await 拉(址, 'text/css')
      if (果.ok && !有危险记号(果.文)) {
        文 = 文.split(m[0]).join('/* 已内联：' + 址 + ' */\n' + 转义替换符(果.文))
        报.import.push({ 址, 结果: '内联 ' + 果.文.length + ' 字' })
        报.内联了 += 1
      } else {
        文 = 文.split(m[0]).join('/* 外链没能内联（' + (果.为什么 || '含危险记号') + '），已去掉：' + 址 + ' */')
        报.import.push({ 址, 结果: '★ 去掉：' + (果.为什么 || '含危险记号') })
        报.删了 += 1
      }
    }
  }

  /* ---------- ② <link rel=stylesheet href=外链> ---------- */
  const 链们 = [...String(文).matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)]
  for (const m of 链们) {
    const 整条 = m[0]
    if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(整条)) continue
    const 址 = 绝对(m[1])
    if (!/^https?:/i.test(址)) continue
    const 果 = await 拉(址, 'text/css')
    if (果.ok && !有危险记号(果.文)) {
      文 = 文.split(整条).join('<style data-from="' + 址 + '">\n' + 转义替换符(果.文) + '\n</style>')
      报.link.push({ 址, 结果: '内联 ' + 果.文.length + ' 字' })
      报.内联了 += 1
    } else {
      文 = 文.split(整条).join('<!-- 外链没能内联（' + (果.为什么 || '含危险记号') + '），已去掉：' + 址 + ' -->')
      报.link.push({ 址, 结果: '★ 去掉：' + (果.为什么 || '含危险记号') })
      报.删了 += 1
    }
  }

  /* ---------- ③ <script src=外链></script> ----------
     **属性必须原样带过去，尤其是 type="module"。**
     ------------------------------------------------------------
     实测栽的（道渊）：卡里是

       <script type="module" crossorigin src="https://cdn.daoyuan…/daoyuan-applause.min.js">

     我内联之后写成了光秃秃的 <script> —— type 丢了。
     而那个 bundle 里用了 import.meta.url，**只有模块才合法**。
     于是浏览器一解析就抛：

       Cannot use 'import.meta' outside a module

     这类语法错误会冒到 window 的 error 事件上，
     而 ElecKoi 一收到就**把整个界面换成错误框** —— 又是全灭。

     所以：原标签上的属性照抄；没写 type 但正文看着像模块的，也补上。 */
  const 脚们 = [...String(文).matchAll(/<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script\s*>/gi)]
  for (const m of 脚们) {
    const 整条 = m[0]
    const 属性串 = String(m[1] || '') + ' ' + String(m[3] || '')
    const 址 = 绝对(m[2])
    if (!/^https?:/i.test(址)) continue
    const 果 = await 拉(址, 'text/javascript')
    if (果.ok && !有危险记号(果.文)) {
      /* 属性原样重建 */
      const 属性们 = []
      const 要 = [/type\s*=\s*["']?([\w/+-]+)/i, /crossorigin(?:\s*=\s*["']?[\w-]*)?/i, /referrerpolicy\s*=\s*["']?[\w-]*/i, /(?:async|defer|nomodule)/i]
      for (const re of 要) {
        const mm = re.exec(属性串)
        if (mm) 属性们.push(mm[0])
      }
      /* 没写 type 但正文像模块 → 补上，免得 import.meta/import 语法炸 */
      const 像模块 = /\bimport\s*\(|\bimport\.meta\b|^\s*import\b|^\s*export\b/m.test(果.文)
      const 标了模块 = 属性们.some((x) => /^type\s*=\s*["']?module/i.test(x))
      if (像模块 && !标了模块) 属性们.push('type="module"')
      const 属性 = 属性们.length ? ' ' + 属性们.join(' ') : ''
      文 = 文.split(整条).join('<script' + 属性 + '>\n/* 已内联：' + 址 + ' */\n' + 转义替换符(果.文) + '\n<\/script>')
      报.script.push({ 址, 结果: '内联 ' + Math.round(果.文.length / 1024) + 'KB' + (属性 ? '（' + 属性.trim() + '）' : '') })
      报.内联了 += 1
    } else {
      文 = 文.split(整条).join('<!-- 外链脚本没能内联（' + (果.为什么 || '含危险记号') + '），已去掉：' + 址 + ' -->')
      报.script.push({ 址, 结果: '★ 去掉：' + (果.为什么 || '含危险记号') })
      报.删了 += 1
    }
  }

  /* ---------- ④ 资源元素（img / audio / video / source…） ----------
     最后过一遍：加载得到的内联成 data:，加载不到的摘掉 src。
     不做这一步的话，一个 403 的小音频就能把整块界面换成错误框。 */
  const 资 = await 中立化资源(文)
  文 = 资.文
  报.img = 资.报
  报.内联了 += 资.报.内联数
  报.删了 += 资.报.摘数

  return { 文, 报 }
}

/* ============================================================
   **资源中立化：加载不到的元素，干脆别让它去加载**
   ------------------------------------------------------------
   ElecKoi 的富消息 iframe 里挂着这条（启动代码里，摘不掉）：

     addEventListener('error', e => {
       if (e.target !== window && e.target?.tagName)
         report(new Error('资源加载失败: ' + (e.target.src || e.target.href || e.target.tagName)))
     }, true)

   capture 阶段挂在 window 上 —— **任何元素级资源加载失败都会上报**，
   父窗口一收到就把整块界面换成错误框。

   实测（道渊）：

     <audio id="bgm" loop>
       <source src="https://thumbsnap.com/i/h3oZPwfR.mp4" type="audio/mp4">
     </audio>

   那个地址返回 403（图床防盗链）→ 加载失败 → **整张卡显示不出来**。

   这种「资源本来就拉不到」的情况，光靠重试没用 ——
   必须**不产生那次加载**：要么内联成 data:，要么把 src 摘掉。

   管这些元素：img / audio / video / source / embed / object / iframe
   （<link> 和 <script src> 上面两步已经处理了。）

   策略：
     · 能拉到、而且不太大（说明图床还活着）→ 内联成 data: URI，图还在
     · 拉不到 / 太大 → **把 src 摘掉**，元素留着（不加载就不会报错）
     · <source> 尤其要摘干净 —— 它挂了整个 <audio> 就废了

   **CSS 里的 background-image 不动** —— 那种失败不派发 error 事件，
   不会连累界面；内联一堆图反而把卡撑肿。
   ============================================================ */
const 内联上限 = 3 * 1024 * 1024

export async function 中立化资源(文, 选项 = {}) {
  const 报 = { 内联: [], 摘了: [], 内联数: 0, 摘数: 0 }
  if (!文 || !/<(?:img|audio|video|source|embed|object|iframe)\b/i.test(文)) return { 文, 报 }

  const 缓存 = new Map()
  async function 取(址) {
    if (缓存.has(址)) return 缓存.get(址)
    const 果 = await (async () => {
      try {
        const r = await fetch(址, { redirect: 'follow', signal: AbortSignal.timeout(超时) })
        if (!r.ok) return { ok: false, 为什么: 'HTTP ' + r.status }
        const b = Buffer.from(await r.arrayBuffer())
        if (!b.length) return { ok: false, 为什么: '空的' }
        if (b.length > 内联上限) return { ok: false, 为什么: Math.round(b.length / 1024) + 'KB 太大' }
        const 型 = (r.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim()
        return { ok: true, data: 'data:' + 型 + ';base64,' + b.toString('base64'), 字节: b.length }
      } catch (e) {
        return { ok: false, 为什么: String((e && e.message) || e).slice(0, 60) }
      }
    })()
    缓存.set(址, 果)
    return 果
  }

  /* ============================================================
     **这里的 HTML 可能是「双重转义」的 —— 认的时候得两副面孔都认。**
     ------------------------------------------------------------
     实测（道渊 · 开局创造人物2）：那张卡的 HTML 本身嵌在一段 JS 字符串里，
     所以送到这儿时引号是带反斜杠的：

       <source src=\"https://thumbsnap.com/i/h3oZPwfR.mp4\" type=\"audio/mp4\">

     我第一版只写 src="…"，于是它认不出来，那个 403 的音频原样留着，
     一渲染就去加载 → 报错 → 整个界面没了。

     现在 src 属性按这些形状认：
         src="https://…"        普通
         src=\"https://…\"      双重转义（前后都带反斜杠）
         src='…'  src=https://… 别的写法
     换回去的时候**保持原来那副面孔**，免得把外面那层 JS 字符串搞坏。
     ============================================================ */
  const 属性形状 = (名) => new RegExp(
    '[\\s]' + 名 + '\\s*=\\s*(\\\\?)(["\u0027])(https?:[^\\s"\u0027\u0060<>\\\\]+)\\1\\2',
    'i'
  )

  /** 找 src 属性：返回原文里的整段 + 值 + 转义风格 */
  function 找属性(标, 名) {
    const re = 属性形状(名)
    const m = re.exec(标)
    if (m) return { 整段: m[0], 斜: m[1] || '', 引: m[2], 值: m[3] }
    /* 不带引号的写法 */
    const m2 = new RegExp('[\\s]' + 名 + '\\s*=\\s*(https?:[^\\s"\u0027\u0060<>\\\\]+)', 'i').exec(标)
    if (m2) return { 整段: m2[0], 斜: '', 引: '', 值: m2[1] }
    return null
  }
  /** 按原来的转义风格把值拼回去 */
  function 拼回(找, 值) {
    return (找.整段.slice(0, 找.整段.indexOf(找.值))) + 值 + 找.斜 + (找.引 || '')
  }

  const 标们 = [...String(文).matchAll(/<(img|audio|video|source|embed|object|iframe)\b[^>]*>/gi)]
  for (const m of 标们) {
    const 整 = m[0]
    const 名 = m[1].toLowerCase()
    /* iframe 加载失败一般不派发 error，先放过（动了可能把有用的嵌页删掉） */
    if (名 === 'iframe') continue
    let 找 = 找属性(整, 'src')
    if (!找) 找 = 找属性(整, 'data-src')
    if (!找 || !/^https?:/i.test(找.值)) continue
    const 址 = 找.值

    const 果 = await 取(址)
    if (果.ok) {
      const 新标 = 整.split(找.整段).join(拼回(找, 果.data))
      if (新标 === 整) continue
      报.内联.push({ 址, 标签: 名, 结果: Math.round(果.字节 / 1024) + 'KB' })
      报.内联数 += 1
      文 = 文.split(整).join(新标)
    } else {
      /* 摘 src：不加载 → 不派发 error → 界面活着 */
      let 新标 = 整.split(找.整段).join('')
      /* <source> 摘完 src 就没用了，整条删掉更干净 */
      if (名 === 'source') 新标 = ''
      报.摘了.push({ 址, 标签: 名, 结果: 果.为什么 })
      报.摘数 += 1
      文 = 文.split(整).join(新标)
    }
  }
  return { 文, 报 }
}

/* ============================================================
   整张卡
   ============================================================ */
/* ============================================================
   **④ JS 层的加载：`$('body').load('https://…')`**
   ------------------------------------------------------------
   **为什么单独做这一种。**

   前面三种（@import / <link> / <script src>）都是**HTML 层**的，
   浏览器自己会去拉，拉不到就报错 —— 好认。

   而租借男友、咒术回战这类卡，界面是这么进来的：

     $('body').load('https://cdn.jsdelivr.net/…/[界面]咒术回战.html')

   **这一句原来谁都不管**：内联工具认不出（它是 JS 调用，不是 HTML 属性），
   卡体检也只把它当「一个外链」提一句。而它加载的是**整个界面** ——
   CDN 一挂、玩家一断网，卡就是一片空白。

   做法：把页面拉下来，base64 塞进一个盒子，跟着替换文本走：

     <script type="application/json" id="eleckoi-本地页">
       { "https://…/[界面]咒术回战.html": "PGgxPui/…" }
     </script>

   运行的时候由兼容层去读它、把 `$.fn.load` 包一层（见 tavern-compat.js
   里的「本地页缓存」）。**卡里那一行原样不动** —— 我们只换数据来源。

   盒子插在**围栏里面、内容的最后**，而且在插之前会先剥掉旧的
   （所以反复跑不会越积越多，和外链内联里别的几种一个规矩）。
   ============================================================ */
const 本地页开 = '<script type="application/json" id="eleckoi-本地页">'

function 剥盒(文, id) {
  let s = String(文 || '')
  const 开 = '<script type="application/json" id="' + id + '">'
  const 闭 = '<' + '/script>'
  for (let 次 = 0; 次 < 50; 次 += 1) {
    const i = s.indexOf(开)
    if (i < 0) break
    const j = s.indexOf(闭, i)
    if (j < 0) { s = s.slice(0, i); break }
    /* **只吃掉盒子本身**，前后都不动 ——
       包括**它后面那一段空白**：那是上一轮插的时候加的换行，
       留着一轮多一行，跟「剥兼容层」当初踩的是同一个坑。 */
    let 尾 = j + 闭.length
    while (尾 < s.length && s[尾] === '\r') 尾 += 1
    if (尾 < s.length && s[尾] === '\n') 尾 += 1
    s = s.slice(0, i) + s.slice(尾)
  }
  return s
}
function 剥本地页盒(文) { return 剥盒(文, 'eleckoi-本地页') }
function 剥缺口盒(文) { return 剥盒(文, 'eleckoi-本地页缺') }

/* ============================================================
   **把块插到「围栏里面」——插在头部，不插尾部。**
   ------------------------------------------------------------
   一开始插在尾部（围栏结束之前），踩了两次：

     · 原文结尾是 `…</body>\n``` `（收尾围栏后**没有**换行），
       插完变成 `…</body>\n<盒子></script>``` ` ——
       **收尾围栏被粘到盒子那一行的尾巴上**，不再是独立一行；
       ElecKoi 认围栏要求「那一行除了围栏什么都没有」，认不出就退到
       「整份替换文本当 HTML」→ 三行反引号当正文显示。
     · 上一轮留下的盒子如果在围栏**外面**，剥掉它之后原来的收尾围栏
       也跟着没了 —— 越修越坏。

   尾部要处理的边界太多（有没有换行、围栏粘没粘、盒子在不在里面），
   而**头部只有一种情况**：第一行是围栏就插它后面，不是围栏就放最前面。
   所以改成插头部 —— 简单到不会错。

   （顺序无所谓：兼容层读盒子是运行期的事，谁先谁后都行。）
   ============================================================ */
function 插在围栏内头(替, 块) {
  const s = String(替 == null ? '' : 替)
  const 换行 = String.fromCharCode(10)
  const 首 = /^(?:[ \t]*\r?\n)*(?: {0,3})(`{3,}|~{3,})[^\r\n]*\r?\n/.exec(s)
  if (!首) return 块 + 换行 + s
  return s.slice(0, 首[0].length) + 块 + 换行 + s.slice(首[0].length)
}
const JS加载 = /\.load\(\s*(['"])(https?:\/\/[^'"]+)\1/gi

async function 内联JS加载一条(替) {
  const 原 = String(替 == null ? '' : 替)
  const 空报 = { 页: [], 内联了: 0, 失败: [] }
  const 集 = new Map()
  for (const m of 原.matchAll(JS加载)) 集.set(m[2], true)
  if (!集.size) {
    /* 没有要内联的 —— 但旧盒子里可能还留着上一轮的，一并剥掉 */
    const 净 = 剥本地页盒(原)
    return 净 === 原 ? { 文: 原, 报: 空报 } : { 文: 净, 报: 空报 }
  }
  const 表 = {}
  const 报 = { 页: [], 内联了: 0, 失败: [] }
  for (const 址 of 集.keys()) {
    const 果 = await 拉(址, 'html')
    if (!果 || !果.文) { 报.失败.push({ 址, 为什么: (果 && 果.为什么) || '拉不到' }); continue }
    /* 编成 base64：页面里有引号、反斜杠、还可能有收尾标签，
       当 JSON 字符串放进去最省事也最不容易被咬。 */
    表[址] = Buffer.from(String(果.文), 'utf8').toString('base64')
    报.页.push({ 址, 大小: Math.round(String(果.文).length / 1024) + 'KB' })
    报.内联了 += 1
  }
  /* 拉不到的也记一笔 —— 放进另一个盒子。
     为什么要记：**「拉不到」和「没去拉」是两件事**（B30）。
     前者是卡自己的问题（作者要决定），后者是我们的流程没跑完。
     卡体检靠这个盒子把两者分开报。 */
  const 缺口盒 = 报.失败.length
    ? ('<script type="application/json" id="eleckoi-本地页缺">' + JSON.stringify(报.失败.map((x) => x.址)) + '<' + '/script>')
    : ''
  const 剥缺口 = (s2) => {
    let x = String(s2)
    for (let n = 0; n < 50; n += 1) {
      const i = x.indexOf('<script type="application/json" id="eleckoi-本地页缺">')
      if (i < 0) break
      const j = x.indexOf('<' + '/script>', i)
      if (j < 0) { x = x.slice(0, i); break }
      x = x.slice(0, i) + x.slice(j + 9)
    }
    return x
  }
  if (!报.内联了) {
    const 净 = 剥缺口盒(剥本地页盒(原))
    return { 文: 缺口盒 ? 插在围栏内头(净, 缺口盒) : 净, 报 }
  }
  const 盒 = 本地页开 + JSON.stringify(表) + '<' + '/script>'
  return { 文: 插在围栏内头(剥缺口盒(剥本地页盒(原)), 盒 + (缺口盒 || '')), 报 }
}

export async function 内联外链(卡) {
  const 总 = { 每条: [], 内联了: 0, 删了: 0 }
  const 规 = (卡 && 卡.regex_rules) || []
  for (const r of 规) {
    const 原 = String(r.replacement || '')
    if (!/https?:/i.test(原)) continue
    const { 文, 报 } = await 内联一条(原)
    if (报.内联了 || 报.删了) {
      r.replacement = 文
      总.每条.push({ 名: String(r.name), ...报 })
      总.内联了 += 报.内联了
      总.删了 += 报.删了
    }
    /* ④ JS 层的加载 —— `$('body').load('https://…')`。
       它加载的可能是**整个界面**（租借男友 / 咒术回战都是这样）。
       上面三种是改 HTML 属性；这一种是**留一个盒子给它**，
       运行期由兼容层接管 `$.fn.load`。 */
    const 页 = await 内联JS加载一条(String(r.replacement || ''))
    if (页.文 !== r.replacement) r.replacement = 页.文
    if (页.报.内联了 || 页.报.失败.length) {
      if (!总.页) 总.页 = []
      总.页.push({ 名: String(r.name), ...页.报 })
      总.内联了 += 页.报.内联了
    }
  }
  return 总
}

/* ============================================================
   命令行
   ============================================================ */
const 直跑 = process.argv[1] && /外链内联\.mjs$/.test(process.argv[1])
if (直跑) {
  const 参 = process.argv.slice(2)
  if (参[0] === '--扫') {
    const 目录 = 参[1]
    for (const f of fs.readdirSync(目录).filter((x) => x.endsWith('.json')).sort()) {
      let 总, 卡
      try {
        卡 = JSON.parse(fs.readFileSync(path.join(目录, f), 'utf8'))
        /* 只报告，不改原文 */
        const j = JSON.parse(JSON.stringify(卡))
        总 = await 内联外链(j)
      } catch (e) { console.log(f.padEnd(30) + '★ ' + String(e.message).slice(0, 80)); continue }
      const 外链数 = ((卡.regex_rules || []).filter((r) => /https?:/i.test(String(r.replacement || ''))).length)
      console.log(f.replace(/\.json$/, '').padEnd(30) + '含外链的正则 ' + 外链数 + '　内联 ' + 总.内联了 + '　去掉 ' + 总.删了)
      ;((总.页 || [])).forEach((x) => {
        console.log('    【页面】「' + x.名 + '」')
        x.页.forEach((y) => console.log('        内联 ' + y.大小 + '  ' + String(y.址).slice(0, 72)))
        x.失败.forEach((y) => console.log('        ★ 拉不到  ' + String(y.址).slice(0, 72) + '  —— ' + y.为什么))
      })
      总.每条.forEach((x) => {
        console.log('    · 「' + x.名 + '」')
        ;[...x.import, ...x.link, ...x.script, ...((x.img && (x.img.内联 || [])) || []), ...((x.img && (x.img.摘了 || [])) || [])].forEach((y) => console.log('        ' + String(y.址).slice(0, 74) + '  →  ' + y.结果))
      })
    }
  } else {
    const 入 = 参[0]
    const 出位 = 参.indexOf('--写出')
    const 卡 = JSON.parse(fs.readFileSync(入, 'utf8'))
    const 总 = await 内联外链(卡)
    console.log('内联 ' + 总.内联了 + '　去掉 ' + 总.删了)
    总.每条.forEach((x) => {
      console.log('  · 「' + x.名 + '」')
      ;[...x.import, ...x.link, ...x.script].forEach((y) => console.log('      ' + String(y.址).slice(0, 72) + '  →  ' + y.结果))
    })
    if (出位 > 0 && 参[出位 + 1]) {
      fs.writeFileSync(参[出位 + 1], JSON.stringify(卡, null, 2), 'utf8')
      console.log('写出：' + 参[出位 + 1])
    }
  }
}
