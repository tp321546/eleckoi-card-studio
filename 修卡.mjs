#!/usr/bin/env node
/* ============================================================
   修卡.mjs · 把酒馆的「重前端」卡修成 ElecKoi 能跑的
   ------------------------------------------------------------
   **两个毛病，两种修法。都是通用的，不针对某一张卡。**

   ── 毛病①：几条正则拼一份 HTML，被逐条误判 ──────────────

   酒馆卡常见写法是把一份 HTML 拆开：
     第 1 条把 <gal> 换成「开围栏 + 文档头」
     中间几条往里插片段（信息栏、对话数据…）
     最后一条把 </gal> 换成「文档尾 + 收围栏」

   而 ElecKoi 是**逐条**判断「这条的替换像不像完整 HTML」
   （richMessage.ts 的 decorateRichDisplayReplacement）。
   中间那条单独看就像一段 HTML（有 <script>…</script>）
   → 被认成富消息、打上标记，还被 protectDecoratedReplacements 保护起来
   → 整份文档从中间被切开：前半段当代码、中间那条当 iframe、后半段又是代码。

   实测（千恋万花）：修之前富消息只有 1445 字（就那条信息栏），
   修之后 8714 字（完整文档）。

   **修法**：把首尾围栏去掉，给组里每条开头加
     <!-- eleckoi:rich-replacement:start -->
   给最后一条结尾加
     <!-- eleckoi:rich-replacement:end -->

   为什么每条都要加 start：decorateRichDisplayReplacement 第一句是
     if (richReplacementStart.test(replacement)) return replacement
   —— 已经带标记的原样返回、不打自己的标记，于是没有一条被保护，
   文本原样串起来；detectMarkedPresentation 从第一个 start 扫到第一个 end，
   正好把整份文档圈成一块。中间的 start 落进 HTML 里只是注释。

   ── 毛病②：前端调酒馆专有的全局名，ElecKoi 没有 ──────────

   重前端卡写的是 getVariables() / Mvu.getMvuData() / triggerSlash() /
   eventOn() / getChatMessages() / TavernHelper … 这些是酒馆那边的。

   ElecKoi 给的是另一套（window.ElecKoiReady），而且它自己已经带了
   jquery / lodash / vue / toastr / zod … 唯独没有酒馆专有的那一层。
   于是卡「显示得出来、但不会动」：
     命定之诗实测 → Error: getVariables is not defined

   **修法**：把 prototype/tavern-compat.js 那段兼容层插进每个富消息文档的
   最前面（<head> 里，或者紧跟 <body>），它把那些名字接到 ElecKoi 的接口上。

   ── 用法 ─────────────────────────────────────────────────

     node 修卡.mjs <卡.json> [--写出 新卡.json] [--不插兼容层]
     node 修卡.mjs --扫 <目录>            只报告，不写

   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { 改变量格式 } from './变量格式.mjs'

const 这里 = path.dirname(fileURLToPath(import.meta.url))
const 兼容层路 = path.join(这里, 'prototype', 'tavern-compat.js')

export function 读兼容层() {
  return fs.readFileSync(兼容层路, 'utf8')
}

/* ---------- 照 ElecKoi 抄的判断（product-shared/src/foundation/richMessage.ts） ---------- */
const 显式富标记 = /<!--\s*eleckoi\s*:\s*rich\s*-->/i
const 起标记 = '<!-- eleckoi:rich-replacement:start -->'
const 止标记 = '<!-- eleckoi:rich-replacement:end -->'
const 起标记判 = /<!--\s*eleckoi\s*:\s*rich-replacement\s*:\s*start\s*-->/i
const html文档标记 = /(?:<!doctype\s+html\b|<(?:html|head|body)(?:\s|>))/is
const html文档闭合 = /<\/(?:body|html)\s*>/is
const 脚本或样式块 = /<(script|style)(?:\s[^>]*)?>.*?<\/\1\s*>/is
const 成对交互元素 = /<(div|section|article|main|header|footer|nav|aside|table|form|button|details|dialog|canvas)[^>]*>[\s\S]*?<\/\1\s*>/is
const 带样式元素 = /<(?:a|abbr|address|article|aside|b|blockquote|body|button|canvas|caption|code|custom-style|dd|details|dfn|dialog|div|dl|dt|em|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|i|iframe|img|input|ins|kbd|label|legend|li|main|mark|meter|nav|ol|optgroup|option|output|p|picture|pre|progress|q|ruby|s|samp|section|select|small|source|span|strong|style|sub|summary|sup|table|tbody|td|textarea|tfoot|th|thead|time|tr|u|ul|var|video)(?:\s[^>]*)?>/is

function 遮围栏(源) {
  let 出不 = '', 栏字符 = '', 栏长 = 0, 行起 = 0
  while (行起 < 源.length) {
    const 换行 = 源.indexOf('\n', 行起)
    const 行尾 = 换行 < 0 ? 源.length : 换行
    const 行 = 源.slice(行起, 行尾)
    let 前置 = 0
    while (前置 < 行.length && 前置 < 3 && /[ \t]/.test(行[前置] ?? '')) 前置 += 1
    const 候选 = 行.slice(前置)
    const 标 = 候选[0] ?? ''
    const 标长 = 标 === '`' || 标 === '~' ? (候选.match(new RegExp('^\\' + 标 + '+'))?.[0].length ?? 0) : 0
    if (!栏字符 && 标长 >= 3) { 栏字符 = 标; 栏长 = 标长; 出不 += ' '.repeat(行.length) }
    else if (栏字符 && 标 === 栏字符 && 标长 >= 栏长 && !候选.slice(标长).trim()) { 栏字符 = ''; 栏长 = 0; 出不 += ' '.repeat(行.length) }
    else 出不 += 栏字符 ? ' '.repeat(行.length) : 行
    if (换行 >= 0) { 出不 += '\n'; 行起 = 换行 + 1 } else 行起 = 源.length
  }
  return 出不
}
function 认原样富(源) {
  if (!源.includes('<') || !源.includes('>')) return null
  const 候 = 源.trim()
  if (!候) return null
  if (html文档标记.test(候)) return 'full-document'
  if (显式富标记.test(候) || 脚本或样式块.test(候) || 成对交互元素.test(候) || 带样式元素.test(候)) return 'fragment'
  return null
}
function 单外层围栏内容(源) {
  const 修 = 源.trim()
  const 首行尾 = 修.indexOf('\n')
  if (首行尾 < 0) return null
  const 开 = 修.slice(0, 首行尾).trimStart()
  const 标 = 开[0]
  if (标 !== '`' && 标 !== '~') return null
  const 标长 = 开.match(new RegExp('^\\' + 标 + '+'))?.[0].length ?? 0
  if (标长 < 3) return null
  const 末行起 = 修.lastIndexOf('\n') + 1
  if (末行起 <= 首行尾) return null
  const 闭 = 修.slice(末行起).trim()
  const 闭长 = 闭.match(new RegExp('^\\' + 标 + '+'))?.[0].length ?? 0
  if (闭长 < 标长 || 闭.slice(闭长).trim()) return null
  return 修.slice(首行尾 + 1, 末行起).trim()
}
function 认富文档(源) {
  if (!源.includes('<') || !源.includes('>')) return null
  const 候 = 遮围栏(源).trim()
  if (!候) return null
  if (显式富标记.test(候)) return 'fragment'
  if (html文档标记.test(候)) return 'full-document'
  if (脚本或样式块.test(候) || 成对交互元素.test(候) || 带样式元素.test(候)) return 'fragment'
  return null
}
/** 这条替换会不会被 ElecKoi 自己认成富消息（并被打标记保护） */
function 会被认成富(替) {
  if (起标记判.test(替)) return false          /* 已经带标记的不算 */
  /* ============================================================
     **`$&` / `$1` 这种「原文回填」前缀要先摘掉。**
     ------------------------------------------------------------
     龙族那两条状态栏的替换串长这样：

       $1
       (空行)
       ```html
       <!doctype html>…90KB 的页面…
       ```

     而 遮围栏() 会把围栏**里面的内容也遮成空格**（它的用途是「看围栏外面有什么」）——
     于是整条替换在 认富文档() 眼里只剩一个 `$1`，判不出是富文档。
     后果不只是没错误兜底：**那两份页面连兼容层都没插上**（读不到变量、
     调不动 triggerSlash），体检 B43 报的就是它。

     摘掉前缀再判 —— 判据不变，只是别让「原文回填」把围栏识别带偏。
     ============================================================ */
  const 净 = String(替).replace(/^\s*\$(?:&|\d{1,2})[ \t]*/, '')
  const 栏 = 单外层围栏内容(净)
  const 源 = 栏 && 认原样富(栏) ? 栏 : (认富文档(净) ? 净 : null)
  return !!源
}

/* ---------- 围栏配平统计 ---------- */
function 数围栏(文) {
  let 开 = 0, 闭 = 0
  for (const m of String(文 || '').matchAll(/^(`{3,}|~{3,})(.*)$/gm)) {
    if (String(m[2]).trim()) 开 += 1
    else 闭 += 1
  }
  return { 开, 闭 }
}
function 去首围栏(文) {
  const 行 = String(文).split('\n')
  const i = 行.findIndex((l) => /^(?: {0,3})(`{3,}|~{3,})\S/.test(l))
  if (i < 0) return 文
  if (行.slice(0, i).some((l) => l.trim())) return 文
  行.splice(i, 1)
  return 行.join('\n')
}
function 去尾围栏(文) {
  const 行 = String(文).split('\n')
  let i = -1
  for (let k = 行.length - 1; k >= 0; k -= 1) {
    if (!行[k].trim()) continue
    if (/^(?: {0,3})(`{3,}|~{3,})[ \t]*$/.test(行[k])) i = k
    break
  }
  if (i < 0) return 文
  行.splice(i, 1)
  return 行.join('\n')
}

/* ---------- 剥掉旧的兼容层（幂等用） ----------
   重复跑的时候，旧的必须先摘掉，不然会一层套一层。
   边界好找：兼容层自己里面保证不含 </script>（有自检盯着）。 */
const 兼容层记号 = 'eleckoi-tavern-shim'
const 兼容层标 = '<script>/* eleckoi-tavern-shim */'
export function 剥兼容层(文) {
  let s = String(文 || '')
  /* 先剥快照盒。
     **注意运算符优先级** —— 这里曾经写成
       s.slice(j + '<' + '/script>'.length)
     那是 ((j + '<') + 8)，得到字符串 "12345<8"，
     slice 收到 NaN 就当成 slice(0)，等于把整串接回去 ——
     循环越拼越长，最后 RangeError: Invalid string length。
     （只在**第二次**跑时炸：第一遍还没有快照盒，indexOf 返回 -1 直接跳过了。） */
  const 闭标签 = '<' + '/script>'
  /* **原文盒也要先剥。** 它跟快照盒一样是「每次都新加的」，
     不剥的话重跑一次就多一个 —— 而且旧的那个里装着**上一轮的正文**，
     兼容层读到的是先来的那个，正文就永远是旧的。
     （和快照盒同一个套路。同理：加新盒子要记得在这里也加一段。） */
  const 原文开 = '<script type="text/plain" id="eleckoi-原文">'
  for (let 次 = 0; 次 < 400; 次 += 1) {
    const i = s.indexOf(原文开)
    if (i < 0) break
    const j = s.indexOf(闭标签, i)
    if (j < 0) { s = s.slice(0, i); break }
    const 用 = j + 闭标签.length
    if (用 <= i) break
    s = s.slice(0, i) + s.slice(用)
  }
  for (let 次 = 0; 次 < 400; 次 += 1) {
    const i = s.indexOf('<script type="application/json" id="eleckoi-变量快照">')
    if (i < 0) break
    const j = s.indexOf(闭标签, i)
    if (j < 0) { s = s.slice(0, i); break }
    s = s.slice(0, i) + s.slice(j + 闭标签.length)
  }
  for (let 次 = 0; 次 < 400; 次 += 1) {
    const i = s.indexOf(兼容层标)
    if (i < 0) return s
    const j = s.indexOf('<\\/script>', i)     /* 包一层里闭合标签写成了 <\/script> */
    const j2 = s.indexOf('</script>', i)
    const 用 = j >= 0 && (j2 < 0 || j < j2) ? j + '<\\/script>'.length : (j2 >= 0 ? j2 + '</script>'.length : -1)
    if (用 < 0) return s.slice(0, i)
    if (用 <= i) return s        /* 防呆：没往前走就别动了 */
    /* ============================================================
       **顺手吃掉紧跟的一个换行。**
       ------------------------------------------------------------
       `插到文档头` 插的时候在脚本后面加了一个 `\n`（片段那条路）——
       剥的时候不一起吃的话，**每跑一遍就多一个空行，只增不减**。
       实测连跑五遍：114542 → 114543 → 114544 → 114545 → 114546。
       卡是要被反复重跑的，这种增长必须掐掉；
       插入和剥离开成对，才不会越跑越胖。
       ============================================================ */
    /* ============================================================
       **不许再吃换行。** 插的那几条路（插到内文头 / 插进正文）
       一个换行都不加（见它们自己的注释），所以吃掉的必然是
       **卡自己原有的**那一个 —— 表现就是「每跑一遍少一个字节」。
       实测：龙族那两条状态栏第一次重出 315432，再跑一遍 315431。
       （老版本插入时加过 \n，那时必须吃；现在插和剥两边都对齐成「不加不吃」。）
       ============================================================ */
    const 止 = 用
    s = s.slice(0, i) + s.slice(止)
  }
  return s
}
/* ============================================================
   一条替换有没有被内联工具动过 / 被上一轮修过
   ============================================================ */
function 是组头标记(替) {
  const s = String(替 || '')
  if (!起标记判.test(s) || s.includes(止标记)) return false
  /* **光有起标记不够。** 组里每条都有起标记 ——
     上一轮跑完之后第二次再跑，围栏已经没了，
     只按标记认的话「顶部信息栏」「对话」这些**中间件也会被当成组头**，
     于是同一份文档里插进三份兼容层（实测：千恋万花跑第二遍 1 处变 3 处）。
     真正的组头只有一条，而且它**带着整份文档的开头**。 */
  return /<!DOCTYPE\s+html|<html\b|<head\b/i.test(s)
}

/* ---------- 插兼容层 ---------- */
/* ============================================================
   **为什么把兼容层编成 base64**
   ------------------------------------------------------------
   踩了两次坑才明白，根子是同一件事：

     **卡自己的正则，会把「先插进去的文本」再处理一遍。**

   第一次（千恋万花）：插在 <head> 里，
     被 order 1 的 /\|(.*?)\|/ 咬到（我的代码里有 76 处 `||`），
     整块信息栏 HTML 落进 JS 中间 → Unexpected token 'class'。

   第二次（想插在最后一条）：那样只有「最后那条正则触发时」才有兼容层，
     而命定之诗有 5 个前端（首页/状态栏/自定义开局/命运抽卡/战斗），
     大部分时候根本轮不到最后一条 → 兼容层压根不在。

   两条路都堵死 —— 除非**让插入的文本对任何正则都免疫**。

   base64 就是那个免疫体：正文只有 A–Z a–z 0–9 + / = 这 64 个字符，
   没有 < > | { } $ \ 这些，卡里那些 @import/</script>/\|…\|/<update>/
   <StatusPlaceHolderImpl/> 之类一个都咬不上。

   代价是要多一层解码。用 createElement('script') 挂载，
   不走 eval —— 免得不小心撞上 CSP。

   **解码必须走 UTF-8。** 第一版直接用 atob 的结果，结果整个层变乱码：
     atob 返回的是「每个字符 = 一个字节」的 Latin-1 串，
     这个层里全是中文，就成了一堆 å·æ° å¿«ç§ 之类，
     语法直接不过 → Invalid or unexpected token。
   现在先转 Uint8Array 再 TextDecoder('utf-8')，中文才回得来。
   ============================================================ */
function 快照盒() {
  return '<script type="application/json" id="eleckoi-变量快照">{{get_message_variable::stat_data}}<' + '/script>'
}

/* ============================================================
   **原文盒 —— 卡的界面靠它拿到「这条消息的正文」。**
   ------------------------------------------------------------
   用户报的：「开场白，输入名字，点击确定后，一直提示：等待剧情内容...」

   这类重前端卡的正则是 `/.+/s`：整条消息**替换成卡的界面**，
   正文当然就不在 DOM 里了。卡的界面是靠酒馆的 `getChatMessages()`
   把原文读回来的 —— 而富消息 iframe 没有 ElecKoi API，一直是空数组。

   ElecKoi 的正则替换支持 `$&`（文档原话：「`$&` 或 `{{match}}`
   是整个匹配」）。所以在替换文本最前面放一个盒子，
   渲染那一刻它就被换成这条消息的完整原文。

   **位置很有讲究**：必须在兼容层**前面** —— 兼容层开场就要把它读掉
   （卡的界面是 `$('body').load(外部页)` 拉进来的，那一下会把 body 整个换掉）。

   用 `type="text/plain"` 而不是可执行脚本：浏览器不执行它，
   `textContent` 原样拿到正文。
   ============================================================ */
function 原文盒() {
  /* **别把 `$` 和 `&` 连起来写成一个字面量的开头** ——
     那样在某些拼接路径里会被当成「匹配到的内容」替换掉（自己踩过）。 */
  const 记号 = '$' + '&'
  return '<script type="text/plain" id="eleckoi-原文">' + 记号 + '<' + '/script>'
}
/* ============================================================
   **两个盒子只在「显示路」上带。**
   ------------------------------------------------------------
     · 原文盒：`$&` 是**这条消息匹配到的正文**。
     · 快照盒：`{...}` 那种宏，**提示词那条路没有宏引擎，一带就抛错**
       （道渊 tn16 就是这么栽的：「Regex rule … requires the macro runtime」）。

   所以提示词路那份（不带盒子的「包」）不能有它们 ——
   否则 `$&` 会把正文原样灌进提示词，纯属白烧 token。
   ============================================================ */
function 包一层(脚本, 要读正文) {
  const b64 = Buffer.from(String(脚本), 'utf8').toString('base64')
  return (要读正文 ? (原文盒() + 快照盒()) : '') +
    '<script>/* ' + 兼容层记号 + ' */' +
    '(function(){try{' +
    'var bin=atob("' + b64 + '");' +
    'var by=new Uint8Array(bin.length);' +
    'for(var i=0;i<bin.length;i++)by[i]=bin.charCodeAt(i);' +
    'var s=new TextDecoder("utf-8").decode(by);' +
    'var d=document.createElement("script");' +
    'd.setAttribute("data-eleckoi-tavern-shim","1");' +
    'd.textContent=s;' +
    '(document.head||document.documentElement).appendChild(d);' +
    '}catch(e){console.error("[ElecKoi] 酒馆兼容层装载失败",e)}})();' +
    '<\/script>'
}
function 插进文档(替, 脚本, 围栏内) {
  const 包 = 包一层(脚本)
  let 头 = 替, 身 = ''
  if (围栏内) {
    /* 有外层围栏：只在围栏里面插，别破坏围栏 */
    const 首行尾 = 替.indexOf('\n')
    const 末行起 = 替.lastIndexOf('\n')
    头 = 替.slice(0, 首行尾 + 1)
    身 = 替.slice(首行尾 + 1, 末行起)
    /* ============================================================
       **别再多加一个换行 —— 那会随「每跑一遍」一直长。**
       ------------------------------------------------------------
       踩过的：这里原来是 `插进正文(…) + '\n' + …`。
       而 `插进正文` 的第三条路**自己就以换行收尾** ——
       于是每跑一遍就多出一个空行。剥兼容层只剥脚本、不剥那个换行，
       所以它**只增不减**：连跑四遍长度是 114542 → 114543 → 114544 → 114545。
       （卡会被反复重跑，这种「每跑一遍长一点」必须掐掉。）
       ============================================================ */
    const 插好 = 插进正文(身, 包)
    /* 那个换行本来就在「尾」里（`\n``` `），所以**不要再补一个** */
    替 = 头 + 插好 + 替.slice(末行起)
    return 替
  }
  return 插进正文(替, 包)
}
/* ============================================================
   **插到文档的最末尾 —— 这是血的教训。**
   ------------------------------------------------------------
   原来插在 <head> 里（最早、最保险的位置），结果炸了：

     千恋万花报「Unexpected token 'class'」。
     解析出来一看 —— 我的脚本被从中劈开，
     信息栏的 HTML 直接落在 JS 中间：

       function 要() { return 就绪 <!-- 顶部信息栏 -->
         <div class="info flex black_background">
         <div class="info_container info_1 flex">当前位置：$1</div>

   **为什么：卡自己的正则排在后面，而它们会把前面已经插进去的东西
   当成输入再处理一遍。**

     千恋万花 order 1 是 /|(.*?)|/ —— 本意是认「|卧室|」这种字段。
     而我的层里有 76 处 `||`（逻辑或），
     正则一看 `||` 就当成一个字段，把整块信息栏 HTML 替换了进去。

   这是**通例，不是特例**：任何「先插进去的文本」都会被后面的正则继续扫。
   所以兼容层只能放在**最后一条**会跑的正则里，
   让它后面没有任何正则 —— 那就没人能改它了。
   ============================================================ */
/* ============================================================
   **插在文档最前面。**
   ------------------------------------------------------------
   两个理由：
     ① 时机 —— 兼容层要比卡自己的脚本先跑，
        卡一调 getVariables / Mvu 就有人应答；
        插在末尾的话，卡的脚本早就跑完并报错了。
     ② 位置 —— 插在 <head> 里最稳（<script> 在那儿是合法的）。
   因为内容是 base64，后面的正则咬不动它，所以放最前面也安全。
   ============================================================ */
/* ============================================================
   **开围栏那一行有多长（没有就返回 0）。**
   ------------------------------------------------------------
   卡的正则替换经常是这种形状：

     ```html
     <!DOCTYPE html>
     …
     ```

   或（租借男友那种）：

     ```
     <body><script>$('body').load(外部页)</script></body>
     ```

   **这个围栏不能当成普通 Markdown 看待。** 实测（读 ElecKoi 的
   `decorateRichDisplayReplacement`）：它对替换文本的判断是

     const fenced = singleOuterMarkdownFenceContent(replacement)
     const richSource = fenced && detectRawRichMessageKind(fenced)
                       ? fenced                       // ← 只取围栏**里面**
                       : (detectRichMessageDocument(replacement) ? replacement : null)

   也就是说：**第一行是围栏的话，它会只取里面的内容，外面的一律丢掉。**
   （租借男友就是这么栽的：兼容层插在围栏外面 → 整个被丢掉 →
     那个 jQuery 补丁一直没生效，界面永远出不来。）

   所以插东西**必须插在围栏里面**，而且**不能动第一行**（动了就认不出围栏了，
   整份文档会连同围栏一起被当成 HTML，页面上会多出三行反引号）。
   ============================================================ */
function 开围栏行末(s) {
  const 文 = String(s || '')
  /* **跳过开头的空行再找围栏。**
     踩过的：上一轮修过的卡，开头会留着几个空行（剥兼容层只剥脚本、
     不剥换行），于是「第一行是围栏」这个判据失效 ——
     盒子又被插到围栏外面去了，白修一轮。
     空行留着无所谓（在围栏外面，ElecKoi 取的是里面），但围栏必须找得到。 */
  const m = /^(?:[ \t]*\n)*(?: {0,3})(`{3,}|~{3,})[^\n]*\n/.exec(文)
  return m ? m[0].length : 0
}
function 插到文档头(文, 包) {
  const s = String(文 || '')
  /* 先把开围栏那一行摘出来，只在**里面**插 */
  const 前 = 开围栏行末(s)
  return s.slice(0, 前) + 插到内文头(s.slice(前), 包)
}
function 插到内文头(s, 包) {
  /* ① <head> 之后 */
  /* **一个换行都不加** —— 加了的话剥离时不剥换行，每跑一遍就多一行。 */
  const m头 = /<head\b[^>]*>/i.exec(s)
  if (m头) return s.slice(0, m头.index + m头[0].length) + 包 + s.slice(m头.index + m头[0].length)
  /* ② 有 <html> 没 <head>：补一个 */
  const m页 = /<html\b[^>]*>/i.exec(s)
  if (m页) return s.slice(0, m页.index + m页[0].length) + '<head>' + 包 + '</head>' + s.slice(m页.index + m页[0].length)
  /* ③ DOCTYPE 之后 */
  const m型 = /<!doctype\b[^>]*>/i.exec(s)
  if (m型) return s.slice(0, m型.index + m型[0].length) + 包 + s.slice(m型.index + m型[0].length)
  /* ④ 片段：直接放最前面 */
  return 包 + s
}

function 插到文档尾(文, 包) {
  const s = String(文 || '')
  /* ① </body> 前 */
  const i身 = s.search(/<\/body\s*>/i)
  if (i身 >= 0) return s.slice(0, i身) + 包 + '\n' + s.slice(i身)
  /* ② </html> 前 */
  const i页 = s.search(/<\/html\s*>/i)
  if (i页 >= 0) return s.slice(0, i页) + 包 + '\n' + s.slice(i页)
  /* ③ 收尾围栏前（``` 那行） */
  const 行 = s.split('\n')
  for (let k = 行.length - 1; k >= 0; k -= 1) {
    if (!行[k].trim()) continue
    if (/^(?: {0,3})(`{3,}|~{3,})[ \t]*$/.test(行[k])) { 行.splice(k, 0, 包); return 行.join('\n') }
    break
  }
  /* ④ 都没有就结尾 */
  return s + '\n' + 包
}

function 插进正文(文, 包) {
  /* ① 有 </head> 就插在它前面（最稳：解析到就在，而且早于正文脚本） */
  /* ============================================================
     **这里一个换行都不加。**
     ------------------------------------------------------------
     踩过的：原来三处都在 `包` 前后各加 `\n`。而剥兼容层只剥脚本、
     不剥那两个换行 —— 于是**每跑一遍就多两个空行，只增不减**。
     实测连跑五遍：114542 → 114543 → 114544 → 114545 → 114546。
     卡是要被反复重跑的，这种「每跑一遍长一点」必须掐掉。
     （`</script><script>` 直接相邻是合法的，不需要换行撑开。）
     ============================================================ */
  const i头 = 文.search(/<\/head\s*>/i)
  if (i头 >= 0) return 文.slice(0, i头) + 包 + 文.slice(i头)
  /* ② 没有 head：紧跟在 <body ...> 后面 */
  const m = /<body\b[^>]*>/i.exec(文)
  if (m) { const j = m.index + m[0].length; return 文.slice(0, j) + 包 + 文.slice(j) }
  /* ③ 都没有：放最前面 —— 这时候它是片段，ElecKoi 会补 head，脚本照样先跑 */
  return 包 + 文
}

/* ============================================================
   **宏安全化：ElecKoi 解析不了的酒馆宏，改写成纯文本**
   ------------------------------------------------------------
   **实测栽的：**《道渊》v5.4.2 整张卡进不去，一点就报

     Regex rule tn16 requires the macro runtime

   tn16 是「玄天界绝色榜人物注入1」：
     pattern      \[RANDOM_BEAUTY\]
     replacement  {{random:瑶汐,林雪,苏沐雪,…}}

   **成因（照 RegexRuleProcessor.ts 抄的）：**

     const expand = (value) => {
       if (!value.includes('{{')) return value
       if (!options.expandMacros) throw new Error(\`Regex rule \${rule.id} requires the macro runtime\`)
       return options.expandMacros(value)
     }

   也就是：**替换里只要有 {{，就必须要有人给宏运行时。**

   两个 surface 给的不一样（MessageDisplayProjector.ts）：

     显示（Display）  → 给了 expandMacros ✓
     提示（Prompt）   → transformCollectionSurface(content, rules, 'SettingContent', 'Prompt')
                        **没给** ✗  ← dsh-product-data/src/index.ts 里那处

   而 tn16 是 promptOnly —— 它每条请求都要跑，
   于是**每次发消息都抛错，卡整个不能用**。

   为什么只有 tn16 报而不是 tn12~tn19 都报：
   规则按 order 一条条跑，前面几条的 pattern 没匹配上就提前返回，
   只有 tn16 的 [RANDOM_BEAUTY] 真出现在设定正文里，一匹配就撞上。

   **修法：把它改写成不需要宏引擎的纯文本。**

     {{random:A,B,C}}   → （随机取其一：A、B、C）
     {{random:A::B::C}} → （随机取其一：A、B、C）
     {{pick:A,B,C}}     → 同上（酒馆的另一个名字）
     {{roll:1d100}}     → （掷骰：1d100）

   为什么是「取其一」而不是我替它随机挑一个：
   挑一个就钉死了，每轮都是同一个名字；
   写成「随机取其一：…」是把选择交给 AI —— 它本来就在写故事，
   一轮换一个，**跟原卡的意图一致，而且不丢任何信息**。

   {{user}} / {{char}} **不动** —— 这两个 ElecKoi 自己会解析
   （resolveSettingLibraryCharacterCardMacros 在正则之前就跑过了）。

   剩下的野路子宏（{{xxx}}）只在**会走提示词路**的规则里兜底摘掉大括号
   —— 显示路上一律不碰，免得把还能用的东西改坏。
   ============================================================ */

/** 这条规则会不会被拿去处理「设定内容进提示词」 */
function 会走提示路(r) {
  return !!(r.promptOnly || (!r.displayOnly && !r.promptOnly))
}

/** 酒馆宏 → 纯文本。random/pick/roll 两个 surface 都不认，一律换掉。 */
function 换宏(s) {
  let out = String(s == null ? '' : s)
  const 切 = (列) => String(列).split(/::|,|、|\|/).map((x) => x.trim()).filter(Boolean)
  out = out.replace(/\{\{random:([\s\S]*?)\}\}/gi, (m, 列) => {
    const 项 = 切(列)
    return 项.length ? '（随机取其一：' + 项.join('、') + '）' : ''
  })
  out = out.replace(/\{\{pick:([\s\S]*?)\}\}/gi, (m, 列) => {
    const 项 = 切(列)
    return 项.length ? '（随机取其一：' + 项.join('、') + '）' : ''
  })
  out = out.replace(/\{\{roll:([^{}]*)\}\}/gi, (m, 式) => '（掷骰：' + String(式).trim() + '）')
  return out
}

/** 提示词路上的兜底：除 user/char 外，任何 {{…}} 都摘掉大括号留着内容 */
function 摘野宏(s) {
  return String(s == null ? '' : s).replace(/\{\{([^{}]{0,140})\}\}/g, (m, 内) => {
    if (/^\s*(user|char)\s*$/i.test(内)) return m
    return '（' + String(内).trim() + '）'
  })
}

export function 宏安全化(卡) {
  const 报 = { 换了: [], 摘了: [], 共: 0 }
  ;(卡 && 卡.regex_rules ? 卡.regex_rules : []).forEach((r) => {
    const 原替 = String(r.replacement || '')
    const 原模 = String(r.pattern || '')
    let 新替 = 换宏(原替)
    let 新模 = 换宏(原模)
    if (会走提示路(r)) { 新替 = 摘野宏(新替); 新模 = 摘野宏(新模) }
    const 动替 = 新替 !== 原替
    const 动模 = 新模 !== 原模
    if (!动替 && !动模) return
    if (动替) r.replacement = 新替
    if (动模) r.pattern = 新模
    /* 数一下换掉几个宏，报告里好看 */
    const 前 = (原替.match(/\{\{/g) || []).length + (原模.match(/\{\{/g) || []).length
    const 后 = (新替.match(/\{\{/g) || []).length + (新模.match(/\{\{/g) || []).length
    报.换了.push({ 名: String(r.name), id: String(r.id), 前, 后 })
    报.共 += (前 - 后)
  })
  return 报
}

/* ============================================================
   主函数
   ============================================================ */

/* ============================================================
   环境适配 —— 让「格式指令」和「变量更新」在 ElecKoi 里真正生效
   ============================================================

   **这一节解决两个实测问题（用户报的 #1 和 #3）：**

   #1 「AI 不吐卡的格式标记」（千恋万花的 gal 框、异世界重生录2 的状态栏）
   #3 「AI 回复里的变量更新没人解析」（变量永远不更新）

   ── #1 的根因（从 ElecKoi 的运行数据里挖出来的）────────────────

   把会话快照（session-snapshots/*.json）里的 settingLibraryBaseline
   读出来对账，332 条里**只有 2 条**是「自动进提示词」的：

     标记名            位置              触发        读
     隐藏工具时间线      insert_point_5  always     normal     838 字
     AI角色开场白        -               always     normal   18650 字
     主角人设            insert_point_1  agent_tool required   486 字
     …（其余 328 条全是 agent_tool）

   **触发=agent_tool 的条目不会自动进提示词**，得等 agent 主动调
   eleckoi_read_setting_files 去读。而卡的格式指令虽然在库里有，
   位置却在 position: instructions（系统提示词深处）。

   再看 ElecKoi 自己把**输出格式协议**放在哪儿 ——
   预设的 prompt_positions（agent_preset_contents.kind = prompt_positions）：

     [{ id: "hidden-tool-timeline", name: "隐藏工具时间线",
        anchor: "insert_point_5", side: "after_setting_position", order: 1 }]

   它自己那份 <roleplay_output_protocol>（「最终回复必须用 <FINAL> 包」）
   就是用 insert_point_5 + prompt_position_id="hidden-tool-timeline" 放的 ——
   **最靠近生成位置**。而那正是控制输出格式该待的地方。

   所以：**把卡的格式类指令也挪到那儿。**

   ── #3 的根因 ────────────────────────────────────────────────

   卡里的 [mvu_update]变量输出格式 原文是：

     - you must output the update analysis and the actual update commands
       at once in the end of the next reply
     - the update commands works like the **JSON Patch (RFC 6902)** standard
     …
     <UpdateVariable>
     <JSONPatch>
     </JSONPatch>
     </UpdateVariable>

   而 **ElecKoi 全源码里 <UpdateVariable> 一处都没有** —— 它不认这个协议。
   在数据库里搜也是零命中。

   ElecKoi 自己给 agent 的工具是：

     eleckoi_apply_variable_patch({ operations: [
       { op: 'replace'|'delta'|'insert'|'remove', path: '…', value: … }
     ]})

   （参数形状是从 web-client/src/modules/chat/model/agentProcessArguments.js
     的 variablePatchSummary 里读出来的 —— 界面就是照这个渲染的。）

   所以：**在卡里补一条「本环境怎么改变量」的指令，教 agent 用工具。**

   ── 为什么用「补一条」而不是「改写原文」─────────────────────────

   卡里那段字是作者一条条斟酌的（「世界.当前时间 — 每次事件推进后更新」…），
   那些**改什么**的规则完全有效，只有**怎么交**的方式不对。
   所以原文一个字不动，另立一条把提交方式换掉 —— 作者的内容不丢。
   ============================================================ */

/* 结尾位置：和 ElecKoi 自己的输出协议放同一处（最靠近生成） */
const 环境尾位 = { position: 'insert_point_5', prompt_position_id: 'hidden-tool-timeline' }

/* 「格式类」指令的判据 —— 收紧过的，实测全 11 张卡只命中 11 条 */
const 是格式指令 = /状态栏|输出格式|格式规定|界面|HTML|变量输出格式|mvu_update/i

/* 变量更新协议的固定编号 —— 定死才好做幂等 */
const 变量协议号 = 'e-ELECKOIVARPROTO1'
const 变量协议标 = '【ElecKoi·变量更新方式】'

function 取设定库(卡) {
  try {
    const lib = typeof 卡.setting_library === 'string' ? JSON.parse(卡.setting_library) : 卡.setting_library
    return lib && typeof lib === 'object' ? lib : null
  } catch (e) { return null }
}

/* 拿卡里已有的条目当模板 —— 照抄它的形状，免得漏字段被 schema 拒掉 */
function 条目模板(条) {
  const 模 = 条.find((e) => e && e.kind === 'normal' && e.position === 'instructions') || 条[0]
  return 模 ? JSON.parse(JSON.stringify(模)) : null
}

/* ---------- ① 把格式类指令挪到「最靠近生成」的位置 ---------- */
export function 格式指令殿后(lib) {
  const 动 = []
  if (!lib) return 动
  for (const v of lib.versions || []) {
    for (const e of v.entries || []) {
      if (!e || e.enabled === false) continue
      if (!是格式指令.test(String(e.title || ''))) continue
      if (e.position === 环境尾位.position && e.prompt_position_id === 环境尾位.prompt_position_id) continue
      const 前 = String(e.position)
      e.position = 环境尾位.position
      e.prompt_position_id = 环境尾位.prompt_position_id
      /* 跟 ElecKoi 自己那条一样用 user —— 它就是这么放输出协议的。
         （实测内置条目：position=insert_point_5, promptPositionId=hidden-tool-timeline,
           insertRole=user, triggerMode=always, agentReadStrategy=normal） */
      e.insert_role = 'user'
      e.trigger_mode = 'always'
      if (!String(e.agent_read_strategy || '').trim()) e.agent_read_strategy = 'required'
      动.push({ 标题: String(e.title).slice(0, 40), 从: 前, 字: String(e.content || '').length })
    }
  }
  return 动
}

/* ---------- 认「正文外壳」----------
   卡的界面靠一个包裹标记把正文切出来（租借男友是 `<content>` … `</content>`）。
   开场白就是最好的样本 —— 它一定是按卡的格式写的。

   认出来之后在协议里**点名**，不让 AI 自己「悟」：
   用户报的（2026-10-15）「租借男友第 3 层界面一片空白 / 显示等待剧情内容」，
   根因就是协议里那句「正文里只能有剧情」被 AI 读成「正文不许有任何标记」，
   于是它把自己上一轮那份 `<content>` 丢了，界面切不出正文。
   ------------------------------------------------------------ */
export function 认正文本壳(卡) {
  /* **别把「只给开场用」的标记当成正文外壳。**
     `咒术回战` 的开场白是 `<opening> … </opening>` —— 名字就说明它只描述开场，
     AI 每轮都套一层只会多余。所以这类名字直接跳过。 */
  const 是开场专用 = (t) => /open|start|first|开场|首页|序章/i.test(t)
  const 试 = (文) => {
    const s = String(文 || '')
    /* 形如  <xxx ...> ……一大段正文…… </xxx>   */
    const m = s.match(/^\s*<([^\s/>]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/)
    if (!m) return ''
    if (m[1].length > 20) return ''                  /* 标签名太长，不像外壳 */
    if (是开场专用(m[1])) return ''                  /* 开场专用标记，不是每轮的外壳 */
    if (String(m[2]).trim().length < 80) return ''   /* 壳里没正文 —— 那是占位标记（如 <char_create></char_create>），不是外壳 */
    /* **外壳必须收在末尾**（允许尾巴上挂几个自闭合的占位标签，如 <StatusPlaceHolderImpl/>）。
       不收尾就说明它只是开头的一个记号，不是包住整篇的那层壳。 */
    const 尾 = s.replace(/(\s*<[^\s/>]+\/>\s*)+$/, '').trimEnd()
    const 名 = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (!new RegExp('</' + 名 + '\\s*>$').test(尾)) return ''
    return m[1]
  }
  const c = 卡 && 卡.character ? 卡.character : {}
  let 壳 = 试(c.opening)
  if (壳) return 壳
  /* 有的卡把开场白放在设定库里 */
  try {
    const lib = typeof 卡.setting_library === 'string' ? JSON.parse(卡.setting_library) : 卡.setting_library
    for (const v of (lib && lib.versions) || []) {
      for (const e of v.entries || []) {
        for (const o of e.opening_messages || []) {
          壳 = 试(o.content)
          if (壳) return 壳
        }
      }
    }
  } catch (e) {}
  return ''
}

/* ---------- ② 补一条「本环境怎么改变量」---------- */
export function 变量更新协议(卡, lib) {
  if (!lib) return null

  /* 判据：卡里有变量，或者任何条目提到酒馆的更新标签 */
  let 有变量 = false
  try {
    const vc = typeof 卡.variable_config === 'string' ? JSON.parse(卡.variable_config) : 卡.variable_config
    有变量 = !!(vc && Array.isArray(vc.variables) && vc.variables.length)
  } catch (e) {}
  const 提到标签 = (() => {
    for (const v of lib.versions || []) {
      for (const e of v.entries || []) {
        if (/UpdateVariable|JSONPatch|json_patch|变量更新|变量输出/.test(String(e.content || '') + String(e.title || ''))) return true
      }
    }
    return false
  })()
  /* **只给真有变量的卡加。**
     宝可梦-战斗10.0 是个反例：它的状态栏是纯正则做的（AI 输出
     [宝可梦状态栏_始] → 正则换 HTML），跑得好好的。它 0 个变量，
     教 agent 去调 eleckoi_apply_variable_patch 只会让它去改不存在的东西 ——
     没有收益，还有坏处。所以「提到标签」不再单独构成理由。 */
  if (!有变量) return null

  /* ============================================================
     **这一条要「点着名」说，不能只说「覆盖上文」。**
     ------------------------------------------------------------
     用户报的：「宝可梦-战斗MVU12.5：ai 回复还是没变量。」

     查下来：五张有变量的卡，每张都有 1~4 条每轮注入的条目在教 AI 输出
     <UpdateVariable> / <JSONPatch> 标签 —— 而 ElecKoi 不解析它们。
     写了等于没写，变量永远是旧值。

     原来这一条写的是「【本条覆盖上文所有关于 <UpdateVariable> 的说法】」。
     **「覆盖上文」这种话对模型来说分量很轻** —— 尤其对面是 3 万字的
     详细格式说明加例子。所以现在改成：

       · 把**那三个标签一个个点名**，说清楚它们都作废
       · 先说「你会看到什么」，再说「那些没用」——
         模型后来再读到那些标签时，会想起来「哦，这个我见过，是作废的」
       · 顺便堵一句「不会因为它们更合规」——不然它可能觉得多写点更保险

     **还有配套的一步**：光在这儿说不够，还得把那些条目里教标签的地方
     一起改掉（\`变量格式.mjs\` 干的就是那个）。两条一起做才有效。
     ============================================================ */
  const 本壳 = 认正文本壳(卡)
  const 正文 = [
    '【本环境怎么改变量 —— 这一条优先于上文所有讲格式的地方】',
    '',
    '**你会在上文看到三种「变量更新」的写法 —— 那三种在本环境全都作废：**',
    '',
    '    <UpdateVariable> … </UpdateVariable>      作废',
    '    <JSONPatch> [ … ] </JSONPatch>            作废',
    '    json_patch / _.set(…) 那套                作废',
    '',
    '**注意：作废的只有上面那三种「变量更新」标签。**',
    '把它们写进正文，对变量**没有任何作用** —— 变量不会变，',
    '界面读到的还是旧值。（你也不会因为它们而「更合规」—— 恰好相反。）',
    '',
    '**但这张卡自己规定的正文格式，一个字都不能少。**',
    '包裹标记、分段标记 —— 照旧按卡里的要求写。',
    '界面靠这些标记把正文切出来；少写了，界面就是一片空白。',
    '',
    ...(本壳 ? [
      '**正文外壳（这条最要紧）：这一轮的正文，要包在 `<' + 本壳 + '> …… </' + 本壳 + '>` 里。**',
      '照开场白的样子写 —— 开场白就是这么包的，一个字都别省。',
      '少了这层壳，界面切不出正文，玩家看到的会是一片空白。'
    ] : []),
    '',
    '**「什么时候该改什么」的那些规则照旧有效，一条都没变。**',
    '变的只有**提交方式**。',
    '',
    '本环境改变量**只能调用工具**：eleckoi_apply_variable_patch',
    '',
    '调用形状（operations 里放一个或多个操作）：',
    '',
    '  { "operations": [',
    '      { "op": "replace", "path": "/主角/姓名", "value": "张三" },',
    '      { "op": "delta",   "path": "/主角/金钱", "value": -50 },',
    '      { "op": "insert",  "path": "/背包/-",   "value": { "名称": "灵草" } },',
    '      { "op": "remove",  "path": "/任务/旧委托" }',
    '  ] }',
    '',
    '规则：',
    '',
    '1. path 必须**以 / 开头**，逐级对应变量的层级，中文名一个字都别改。',
    '   例：「世界.当前时间」写成 "/世界/当前时间"。',
    '2. op 只有这四种：',
    '     replace — 直接改成 value',
    '     delta   — 在现有数字上加减（value 是**增量**，不是新值）',
    '     insert  — 新增字段；往数组里加时，末尾位置用 "-"',
    '     remove  — 删掉（不用给 value）',
    '3. 一轮里所有变化放进**同一次调用**，别分好几次。',
    '4. 时机：在输出 <FINAL> 正文**之前**调完。',
    '   本环境的协议规定 <FINAL> 之后不能再调工具，正文之外也不能有可见文字。',
    '5. value 要写成变量真正的类型：数字不带引号，布尔写 true / false，',
    '   对象和数组写完整结构。写成字符串会存成字符串。',
    '6. 拿不准路径时，先用 eleckoi_glob_variables 或 eleckoi_read_variables 看一眼。',
    '7. 上文那些「什么时候改它 / 每次回复必须更新」的**规则照旧有效** ——',
    '   这一条只换提交方式，不改变「该改什么」。',
    '8. 如果这轮确实什么都没变，就不要调用 —— 别提交空操作。'
  ].join('\n')

  for (const v of lib.versions || []) {
    const 条 = v.entries || []
    const i = 条.findIndex((e) => e && (e.id === 变量协议号 || String(e.title || '').startsWith(变量协议标)))
    const 模 = 条目模板(条)
    if (!模) continue
    const 新 = Object.assign({}, 模, {
      id: 变量协议号,
      title: 变量协议标 + '变量更新必须用工具',
      icon_id: '',
      kind: 'normal',
      group_id: '',
      content: 正文,
      opening_messages: [],
      default_opening_message_id: '',
      agent_selection_hint: '',
      agent_read_strategy: 'required',
      dynamic_mode: 'standard',
      content_mode: 'plain_text',
      keywords: [],
      condition_keywords: [],
      keyword_condition: 'none',
      trigger_mode: 'always',
      enabled: true,
      position: 环境尾位.position,
      prompt_position_id: 环境尾位.prompt_position_id,
      insert_role: 'user',
      order: 9998,
      view_order: 9998,
      group_view_order: 0,
      tree_view_order: 9998,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    if (i >= 0) 条[i] = 新
    else 条.push(新)
    return { 补了: i < 0 ? '新增' : '更新', 字: 正文.length, 有变量, 提到标签 }
  }
  return null
}

/* ---------- 合起来 ---------- */
/* ============================================================
   **环境适配 = 把「给酒馆写的东西」改成「在 ElecKoi 里真能跑的东西」。**
   ------------------------------------------------------------
   三件事，顺序有讲究：

     ① 改变量格式    那条教 AI 写 <UpdateVariable> 标签的条目 → 改成教它调工具
     ② 格式指令殿后  把「只在关键时刻用」的格式指令挪到 insert_point_5
     ③ 加变量协议    补一条「本环境只能调工具改变量」

   **①必须在最前面，而且它自己会把卡写回去。**
   下面 ②③ 是拿着自己那份解析结果改、最后整体写回 ——
   如果 ① 跑在后面，它的改动会被这次写回**盖掉**（两边各持一份对象）。
   （这个坑在 ③ 上踩过一次：取设定库() 解析出新对象、改它没用。）
   ============================================================ */
export function 环境适配(卡, 选项 = {}) {
  const 果 = { 格式殿后: [], 变量协议: null, 变量格式: null, 写回了: false }
  /* ① 先改变量格式（它自己会写回卡） */
  if (选项.改变量格式 !== false) {
    try { 果.变量格式 = 改变量格式(卡) } catch (e) { 果.变量格式错 = String(e.message || e) }
  }
  /* ============================================================
     **解析出来的必须再写回去。**
     ------------------------------------------------------------
     踩过的坑：取设定库() 里 JSON.parse 会生出一份**新对象**，
     在它上面改字段，卡里那份根本不知道 ——
     报里说「挪了 1 条」，卡里 insert_point_5 却还是 0 条。
     ============================================================ */
  let lib = null
  try {
    lib = typeof 卡.setting_library === 'string' ? JSON.parse(卡.setting_library) : 卡.setting_library
  } catch (e) { return 果 }
  if (!lib || typeof lib !== 'object') return 果
  if (选项.改位置 !== false) 果.格式殿后 = 格式指令殿后(lib)
  if (选项.加变量协议 !== false) 果.变量协议 = 变量更新协议(卡, lib)
  if (果.格式殿后.length || 果.变量协议) {
    if (typeof 卡.setting_library === 'string') 卡.setting_library = JSON.stringify(lib)
    果.写回了 = true
  }
  return 果
}

/* ============================================================
   **给「自己能跑脚本」的页面补一条错误兜底（体检 B43）。**
   ------------------------------------------------------------
   宿主的行为：页面里脚本一抛错，整块界面就换成错误框 —— 不报是哪一行，
   玩家只看到一块红。条例第十六条要求每份生成物自带 error /
   unhandledrejection 两行；工作室生成的页面有（脚本体里那两行），
   但**别人做的卡**不会有，那是它自己的历史包袱。

   所以重出卡的时候顺手补上：一段几百字的小脚本，插在文档最前面，
   出错时在页面上摆一条红字说明（而不是让宿主给一个空错误框）。
   它不动卡自己的任何代码，也不碰兼容层。

   **幂等**：判据和 卡体检.mjs 的 B43 一模一样 ——
   先剥掉兼容层，看剩下的内联脚本是否 ≥200 字且没有兜底；
   已经有兜底（addEventListener('error') / onerror= / 层里的 shim）就跳过。
   ============================================================ */
const 兜底脚本 = '<script>/* ElecKoi 错误兜底（重出卡时自动补的，不是卡自己的代码） */' + String.fromCharCode(10)
  + '(function () {' + String.fromCharCode(10)
  + '  function 报(e) {' + String.fromCharCode(10)
  + '    try { console.error("[ElecKoi] 页面出错：", e) } catch (_) {}' + String.fromCharCode(10)
  + '    try {' + String.fromCharCode(10)
  + '      var d = document.createElement("div");' + String.fromCharCode(10)
  + '      d.setAttribute("data-ele-err", "1");' + String.fromCharCode(10)
  + '      d.textContent = "这块界面出错了：" + String((e && e.message) || e);' + String.fromCharCode(10)
  + '      d.style.cssText = "padding:8px 10px;margin:6px 0;border:1px solid #7a3b3b;border-radius:8px;background:#2a1a1a;color:#ffb3b3;font:13px/1.6 sans-serif";' + String.fromCharCode(10)
  + '      (document.body || document.documentElement).appendChild(d);' + String.fromCharCode(10)
  + '    } catch (_) {}' + String.fromCharCode(10)
  + '  }' + String.fromCharCode(10)
  + '  window.addEventListener("error", function (ev) { 报(ev.error || ev) });' + String.fromCharCode(10)
  + '  window.addEventListener("unhandledrejection", function (ev) { 报(ev.reason) });' + String.fromCharCode(10)
  + '})();' + String.fromCharCode(10)
  + '</scr' + 'ipt>'

/* 体检 B43 用的那把尺子：只把 atob 那一大坨换成记号，其余原样留着。 */
const 去层 = (s) => String(s || '').replace(/atob\(\s*"([A-Za-z0-9+/=]{200,})"\s*\)/g, '⟨兼容层⟩')

export function 补页面兜底(卡) {
  const 规 = (卡 && 卡.regex_rules) || []
  const 有兜底 = (文) => /addEventListener\(\s*['"]error['"]/.test(文)
    || /onerror\s*=/.test(文)
    || /eleckoi-tavern-shim/.test(文)
  const 实质脚本 = (文) => {
    const 净 = 文.replace(/eleckoi-tavern-shim[\s\S]{0,800}?\}\)\(\)/g, '⟨层⟩')
    let 长 = 0
    for (const m of 净.matchAll(/<script(?![^>]*type\s*=\s*["'](?:text\/plain|application\/json)["'])[^>]*>([\s\S]*?)<\/script>/gi)) {
      长 = Math.max(长, m[1].trim().length)
    }
    return 长 >= 200
  }
  const 补了 = []
  规.forEach((r) => {
    const 原 = String(r.replacement || '')
    if (!原.trim()) return
    /* **判据必须和 卡体检 B43 一模一样。** 它是先把 atob 那一坨抹成记号（去层），
       而不是整个剥掉兼容层 —— 所以在它眼里，**带兼容层的页面算「有兜底」**
       （兼容层自己装了 error 监听）。这儿跟着它走：第一版我用了剥兼容层，
       结果把已经有层的 6 份页面又补了一遍，白改。 */
    const 净 = 去层(原)
    if (!实质脚本(净)) return
    if (有兜底(净)) return
    r.replacement = 插到文档头(原, 兜底脚本)
    补了.push(String(r.name || ''))
  })
  return { 补了 }
}

export function 修卡(卡, 选项 = {}) {
  const 插兼容 = 选项.插兼容层 !== false
  /* ---------- ⓪ 先把解析不了的宏改写成纯文本（否则卡整个用不了） ---------- */
  const 宏报 = 宏安全化(卡)
  const 脚本 = 插兼容 ? (选项.兼容层文本 || 读兼容层()) : ''
  const 规 = (卡 && 卡.regex_rules) || []
  const 报 = { 宏: 宏报, 围栏组: [], 插了几处: 0, 剥了旧兼容层: 0, 跳过: [], 清单一: [], 格式殿后: [], 变量协议: null, 变量格式: null, 兜底: [] }

  /* ---------- ⓪ 先剥掉上一轮的兼容层（幂等） ---------- */
  if (插兼容) {
    规.forEach((r) => {
      const 原 = String(r.replacement || '')
      const 净 = 剥兼容层(原)
      if (净 !== 原) { r.replacement = 净; 报.剥了旧兼容层 += 1 }
    })
  }

  /* ---------- ① 围栏拆分组：收成一组 ----------
     组里**每条**开头都要加起标记（不然中间那条会被 ElecKoi 单独认出来
     并保护起来，文档就从中间断了）—— 但**整份文档的头只有一条**，
     兼容层只插那一条，否则同一份文档里会重复插好几份。 */
  const 序 = 规.map((r, i) => ({ r, i })).sort((a, b) => (a.r.order || 0) - (b.r.order || 0))
  const 组头 = new Set()      /* 原来的规则下标 */
  const 组员 = new Set()
  const 组尾 = new Set()
  /* 上一轮已经处理过的组（围栏已经没了，靠标记认）也当成组头 —— 幂等的关键 */
  序.forEach((x) => { if (是组头标记(x.r.replacement)) 组头.add(x.i) })
  for (let a = 0; a < 序.length; a += 1) {
    const 甲 = 数围栏(序[a].r.replacement)
    if (!(甲.开 > 甲.闭)) continue
    for (let b = a + 1; b < 序.length; b += 1) {
      const 乙 = 数围栏(序[b].r.replacement)
      if (!(乙.闭 > 乙.开)) continue
      const 组 = 序.slice(a, b + 1)
      组尾.add(组[组.length - 1].i)
      组.forEach((x, k) => {
        let 替 = String(x.r.replacement || '')
        if (k === 0) 替 = 去首围栏(替)
        if (k === 组.length - 1) 替 = 去尾围栏(替)
        替 = 起标记 + '\n' + 替
        if (k === 组.length - 1) 替 = 替 + '\n' + 止标记
        x.r.replacement = 替
        组员.add(x.i)
        if (k === 0) 组头.add(x.i)
      })
      报.围栏组.push({ 头: String(组[0].r.name), 尾: String(组[组.length - 1].r.name), 几条: 组.length })
      a = b
      break
    }
  }

  /* ---------- ② 插兼容层 ----------
     **只认「这份文档的末尾」这一个位置。**
     判据：这条替换里有 </body> 或 </html> —— 那就是一份文档的收口。
     组的话，收口在组尾那条里，整组就由它负责，组头不再插。 */
  if (插兼容) {
    /* 提示词路那份不带快照（会抛宏错）；显示路单独包 */
    const 包 = 包一层(脚本, false)
    /* ============================================================
       **每一条「会产出富文档」的正则都要自带一份兼容层。**
       ------------------------------------------------------------
       一张卡可以有 5 个各管一段的前端（命定之诗就是这样：
       首页 / 状态栏 / 自定义开局 / 命运抽卡 / 战斗），
       一条消息通常只触发其中一条 —— 只插在某一条里，其余的就没有。

       因为包成了 base64（对任何正则免疫），
       现在可以放心地**每条都插**，而且插在**最前面**（<head> 里），
       这样它比卡自己的脚本先跑，卡一调 getVariables 就有人应答。
       ============================================================ */
    const 候选 = 序.filter((x) => {
      const 替 = String(x.r.replacement || '')
      if (!替.trim() || !替.includes('<')) return false
      if (组员.has(x.i) && !组头.has(x.i)) return false   /* 组的中段/尾巴不插，组头已带着整份文档的头 */
      return 会被认成富(替) || 组头.has(x.i)
    })
    /* 兜底：一条都认不出来时，插在 order 最大、且带 < 的那条，至少有一处 */
    if (!候选.length) {
      const 备 = 序.filter((x) => String(x.r.replacement || '').includes('<')).pop()
      if (备) 候选.push(备)
    }
    候选.forEach((x) => {
      /* **只有会走显示路径的规则才能带快照。**
         提示词那条路没给宏引擎，替换里出现 {{ 就抛错（道渊 tn16 就是这么栽的）。 */
      const 走显示 = !x.r.promptOnly
      const 这包 = 走显示 ? 包一层(脚本, true) : 包
      x.r.replacement = 插到文档头(剥兼容层(String(x.r.replacement || '')), 这包)
      报.插了几处 += 1
      报.清单一.push('「' + String(x.r.name) + '」（order ' + (x.r.order || 0) + (走显示 ? '，带变量快照' : '，提示词路不带快照') + '）')
    })
    if (!候选.length) 报.没落点 = true
  }

  /* ---------- ②·五 页面错误兜底（体检 B43） ---------- */
  {
    const 兜 = 补页面兜底(卡)
    报.兜底 = 兜.补了
  }

  /* ---------- ③ 环境适配：让格式指令和变量更新真正生效 ---------- */
  if (插兼容) {
    const 环 = 环境适配(卡, 选项)
    报.格式殿后 = 环.格式殿后
    报.变量协议 = 环.变量协议
    报.变量格式 = 环.变量格式
    if (环.变量格式错) 报.变量格式错 = 环.变量格式错
  }
  return 报
}

/* ============================================================
   命令行
   ============================================================ */
const 是不是直接跑 = process.argv[1] && /修卡\.mjs$/.test(process.argv[1])
if (是不是直接跑) {
  const 参 = process.argv.slice(2)
  if (参[0] === '--扫') {
    const 目录 = 参[1]
    for (const f of fs.readdirSync(目录).filter((x) => x.endsWith('.json')).sort()) {
      let 果
      try {
        const j = JSON.parse(fs.readFileSync(path.join(目录, f), 'utf8'))
        果 = 修卡(j)
      } catch (e) { console.log(f.padEnd(30) + '★ ' + String(e.message).slice(0, 90)); continue }
      console.log(f.replace(/\.json$/, '').padEnd(30) + '宏安全化 ' + (果.宏 ? 果.宏.换了.length : 0) + '　围栏组 ' + 果.围栏组.length + '　插 ' + 果.插了几处 + '　剥旧 ' + (果.剥了旧兼容层 || 0))
  果.兜底.forEach((g) => console.log('    + 补错误兜底「' + g + '」'))
      果.围栏组.forEach((g) => console.log('    · ' + g.头 + ' → ' + g.尾 + '（' + g.几条 + ' 条）'))
      果.清单一.forEach((g) => console.log('    + ' + g))
    }
  } else {
    const 入 = 参[0]
    const 出位 = 参.indexOf('--写出')
    const 不插 = 参.includes('--不插兼容层')
    const j = JSON.parse(fs.readFileSync(入, 'utf8'))
    const 果 = 修卡(j, { 插兼容层: !不插 })
    console.log('围栏组 ' + 果.围栏组.length + '　插兼容层 ' + 果.插了几处 + '　剥旧兼容层 ' + (果.剥了旧兼容层 || 0) + '　宏安全化 ' + (果.宏 ? 果.宏.换了.length : 0) + ' 条' +
  (果.变量格式 && 果.变量格式.改了.length ? '　变量格式 ' + 果.变量格式.改了.length + ' 条' : ''))
    if (果.宏) 果.宏.换了.forEach((x) => console.log('  ~ 「' + x.名 + '」宏 ' + x.前 + ' → ' + x.后))
    果.围栏组.forEach((g) => console.log('  · ' + g.头 + ' → ' + g.尾 + '（' + g.几条 + ' 条）'))
    果.清单一.forEach((g) => console.log('  + ' + g))
    果.兜底.forEach((g) => console.log('  + 补错误兜底「' + g + '」'))
    if (出位 > 0 && 参[出位 + 1]) {
      fs.writeFileSync(参[出位 + 1], JSON.stringify(j, null, 2), 'utf8')
      console.log('写出：' + 参[出位 + 1])
    }
  }
}
