#!/usr/bin/env node
/* ============================================================
   selftest.mjs · 不开浏览器，把前端每个渲染函数跑一遍
   用法：  node selftest.mjs
   任何运行时错误（包括被 Promise 吞掉的那种）都会在这里现形
   ============================================================ */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const HERE = dirname(fileURLToPath(import.meta.url))
const D = join(HERE, 'prototype') + '/'
const __INDEX_HTML = join(D, 'index.html')
/* ============================================================
   **脚本清单从 index.html 读，不另抄一份。**
   ------------------------------------------------------------
   原来这里写死着一个数组。2026-10-13 加 `aux.js`（辅助任务面板）时
   忘了往这个数组里加一个名字，于是：

     · 文件确实被浏览器加载了（index.html 里有它）
     · 但烟测的沙箱里没有 → 它的函数全都不存在
     · 报出来的是「这几个顶格写的函数不是全局的」——
       **看着像代码错，其实是清单漏了。**

   而同一个文件里那条「顶格写的 function 必须是全局的」测试
   （tests/00-all.js）**恰恰是从 index.html 读的** ——
   它报的 aux.js 那几条，是这个数组漏了造成的假警报。

   两处口径不一致，就会出这种事。现在统一成一处。

   `graph.js` 是例外：它不在 index.html 里（只有测试用），单独补。
   ============================================================ */
const FILES = (function () {
  const 兜底 = ['engine.js', 'guide.js', 'eleckoi.js', 'theme.js', 'store.js', 'crop.js', 'media.js', 'graph.js', 'timeline.js', 'code.js', 'code-ai.js', 'vars-simple.js', 'variables.js', 'openings.js', 'regexlib.js', 'regex.js', 'tavernconv.js', 'apps.js', 'data.js', 'notes.js', 'trash.js', 'sort.js', 'projects.js', 'vars-detect.js', 'vars-ai.js', 'make.js', 'app.js']
  try {
    const 页 = readFileSync(__INDEX_HTML, 'utf8')
    const 出 = []
    const re = /<script[^>]*src="([^"]+)"/g
    let m
    while ((m = re.exec(页)) !== null) 出.push(String(m[1]).replace(/[?#].*$/, ''))
    /* 少于 10 个说明 index.html 读坏了 —— 退回写死的，别让测试静默少跑一半 */
    if (出.length < 10) return 兜底
    if (!出.includes('graph.js')) 出.push('graph.js')
    return 出
  } catch (e) { return 兜底 }
})()

/* ---------- 最小 DOM 桩 ---------- */
/* 元素桩：**真的记监听器、真的能派发** ——
   以前 addEventListener 是空的，所以拖拽、点击这些只能靠肉眼看截图。
   现在能写「按下 → 移动 → 松开 → 断言落点」这种真测试。 */
/* **style 要真的记账。**
   以前 setProperty/removeProperty 是空函数 ——
   于是"设了 CSS 变量吗""该撤的撤了吗"这类测试全都验不到东西
   （表达式跑得通，但查什么都查不到，等于假过）。
   现在记在 __set 里，测试能真查到。 */
function makeStyle() {
  const 盒 = { __set: {}, display: '', backgroundImage: '', filter: '', opacity: '', transform: '' }
  盒.setProperty = function (k, v) { 盒.__set[k] = String(v) }
  盒.removeProperty = function (k) { delete 盒.__set[k] }
  盒.getPropertyValue = function (k) { return 盒.__set[k] || 盒[k] || '' }
  return 盒
}

function makeEl(id) {
  const listeners = {}
  const el = {
    nodeType: 1,
    dataset: {},
    get ownerDocument() { return document },
    id: id || '', innerHTML: '', className: '', value: '', placeholder: '',
    /* ============================================================
       **textContent 要真的攒出来 —— 自己的字 + 孩子的字。**
       ------------------------------------------------------------
       原来是个写死的空字符串：解析出来的元素永远没有文字。
       后果是「点了按钮/选了场景之后，那块里写了什么」这类断言
       一个都写不了 —— 只能绕道去翻容器的 innerHTML 再抠正则，
       又脆又难读（我给修正按钮和复制按钮都那么绕过一次）。

       现在解析时把文本片段挂到 __ownText 上，这里拼起来。
       ============================================================ */
    get textContent() {
      let t = this.__ownText || ''
      for (const c of (this.__children || [])) t += c.textContent
      return t
    },
    set textContent(v) { this.__ownText = String(v); this.__children = [] },
    __ownText: '',
    disabled: false, files: null, width: 0, height: 0,
    offsetWidth: 100, offsetHeight: 30,
    style: makeStyle(),
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false } },
    __children: [],
    get children() { return this.__children.filter(child => child.nodeType === 1) },
    __parent: null,
    /* **isConnected 必须有** —— 拖拽里有一句
       "万一被重绘顶掉了就直接收工，别拖一个不存在的元素"，
       靠它判断。桩里没有这个属性 → undefined → !undefined = true
       → 每次 mousemove 都立刻收工，拖拽永远不生效。 */
    get isConnected() {
      let n = this
      while (n) { if (n.__tag === '#root') return true; n = n.__parent }
      return false
    },
    __listeners: listeners,
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn) },
    removeEventListener(type, fn) {
      const a = listeners[type]; if (!a) return
      const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1)
    },
    set innerHTML(v) { this.__html = String(v); __接到(this, __parseHTML(v)) },
    get innerHTML() { return this.__html || '' },
    /* **要冒泡** —— 真实浏览器里在节点上按下，事件会一路冒到 SVG。
       不冒泡的话，mousedown 挂在 svg 上、点在 g.gnode 上就永远收不到，
       表现是"拖拽没生效"。（拖拽的处理器就是挂在 svg 上的。） */
    dispatchEvent(ev) {
      let stopped = false
      const base = {
        target: el, type: ev.type,
        preventDefault() {}, stopPropagation() { stopped = true }
      }
      let node = el
      while (node) {
        const a = ((node.__listeners || {})[ev.type] || []).slice()
        for (const fn of a) {
          fn(Object.assign({}, base, ev, { currentTarget: node }))
          if (stopped) return true
        }
        node = node.__parent
      }
      /* **冒到顶了，轮到 document。**
         真实浏览器里事件从 target 一路冒到 document 再到 window。
         而这个桩里 document **不在 __parent 链上** ——
         所以不补这一步的话，document 上的监听永远收不到。 */
      if (!stopped) {
        for (const fn of (document.__listeners[ev.type] || []).slice()) {
          fn(Object.assign({}, base, ev, { currentTarget: document }))
          if (stopped) break
        }
      }
      return true
    },
    /* 量出来的框 —— 拖拽的坐标换算要用。
       **可以每个元素单独设**（el.__rect = {...}），
       这样才验得了"非正方形、带偏移"的真实情况：
       写死 780×780 的话，坐标换算里 box.width / box.height 写成一样也测不出来。 */
    __rect: { left: 0, top: 0, width: 780, height: 780 },
    getBoundingClientRect() {
      const r = this.__rect || { left: 0, top: 0, width: 780, height: 780 }
      return { left: r.left, top: r.top, width: r.width, height: r.height,
        right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top }
    },
    viewBox: { baseVal: { x: 0, y: 0, width: 780, height: 780 } },
    offsetWidth: 780, offsetHeight: 780,
    setAttribute() {}, getAttribute() { return null }, removeAttribute() {}, hasAttribute() { return false },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null },
    /* 浏览器语义是**整棵子树**，不只是直接子元素 */
    querySelectorAll(sel) { return __allUnder(this).filter((c) => __matches(c, sel)) },
    /* **要真的往上找** —— 拖拽处理器靠 closest('[data-gnode]')
       从 ev.target（可能是里面的 circle）一路找到节点。
       以前这里返回 null，事件收到了也认不出是哪个节点。
       真实语义：先看自己，再逐级往上。 */
    closest(sel) {
      let node = el
      while (node) {
        if (__matches(node, sel)) return node
        node = node.__parent
      }
      return null
    },
    focus() { __active = el },
    blur() { if (__active === el) __active = null },
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b },
    selectionStart: 0, selectionEnd: 0,
    click() {}, select() {},
    appendChild(child) {
      if (child.__parent) child.__parent.removeChild(child)
      this.__children.push(child)
      child.__parent = this
      return child
    },
    removeChild(child) {
      const index = this.__children.indexOf(child)
      if (index < 0) throw new Error('Node is not a child')
      this.__children.splice(index, 1)
      child.__parent = null
      return child
    },
    replaceChildren(...nodes) {
      for (const old of this.__children.slice()) this.removeChild(old)
      this.__ownText = ''
      for (const node of nodes) this.appendChild(node)
    },
    remove() { if (this.__parent) this.__parent.removeChild(this) },
    replaceWith(node) {
      const parent = this.__parent
      if (!parent || node === this) return
      if (node.__parent) node.__parent.removeChild(node)
      const index = parent.__children.indexOf(this)
      parent.__children.splice(index, 1, node)
      node.__parent = parent
      this.__parent = null
    },
    parentNode: null, isConnected: true
  }
  return el
}

/* 焦点桩：activeElement 可读写；querySelector 能按 id 或 data-* 找回来 */
let __active = null
const __byKey = new Map()
/* ============================================================
   极简 HTML 扫描器
   ------------------------------------------------------------
   以前桩里的 innerHTML 只是个字符串字段，**写进去的东西变不成元素** ——
   于是 querySelectorAll 永远返回空，所有"渲染出来的东西"
   （图的节点、列表的行、按钮）都测不到。

   这不是完整的 HTML 解析器，只做一件事：
   把带属性的标签扫出来，做成能让 querySelectorAll 找到的桩元素。
   够用来验"渲染器到底产出了什么"和"拖拽把节点挪到了哪"。
   ============================================================ */
function __parseHTML(html) {
  /* **要建父子关系** —— 扫成平列表的话，
     svg.querySelectorAll('g.gnode') 永远搜不到（它们在 svg 里面，不在同一层）。
     用一个栈跟开合标签。 */
  const root = makeEl()
  root.__tag = '#root'
  const stack = [root]
  const VOID = { br: 1, hr: 1, img: 1, input: 1, meta: 1, link: 1, path: 1, circle: 1, rect: 1, line: 1, use: 1, stop: 1 }
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g
  let m
  while ((m = re.exec(String(html)))) {
    const closing = m[1] === '/'
    const tag = m[2].toLowerCase()
    if (closing) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].__tag === tag) {
          // Parsed descendants must expose their own markup, not only nodes assigned through the setter.
          stack[i].__html = String(html).slice(stack[i].__contentStart, m.index)
          stack.length = i; break
        }
      }
      continue
    }
    const attrs = {}
    const are = /([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
    let x
    while ((x = are.exec(m[3] || ''))) {
      attrs[x[1]] = x[2] !== undefined ? x[2] : (x[3] !== undefined ? x[3] : (x[4] !== undefined ? x[4] : ''))
    }
    const el = makeEl()
    el.tagName = tag.toUpperCase()
    el.__tag = tag
    el.__contentStart = re.lastIndex
    el.__attrs = attrs
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('data-')) el.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value
    }
    el.className = attrs.class || ''
    el.id = attrs.id || ''
    el.setAttribute = (k, v) => { attrs[k] = String(v); if (k === 'class') el.className = String(v); if (k === 'id') el.id = String(v) }
    el.getAttribute = (k) => (k in attrs ? attrs[k] : null)
    el.hasAttribute = (k) => k in attrs
    const parent = stack[stack.length - 1]
    parent.__children.push(el)
    el.__parent = parent
    /* **带 id 的要注册进全局表** —— 真实 DOM 里 id 是唯一的。
       不注册的话，渲染完再 getElementById('grsvg') 会拿到一个**新建的空壳**，
       监听挂在空壳上、事件派发到真元素上，永远对不上。
       （拖拽"没生效"就是这个原因。） */
    if (el.id) els.set(el.id, el)
    /* **这一段的文字。** 从标签收尾到下一个 `<` 之间 ——
       原来整段都被丢掉了，所以解析出来的元素全是空壳。 */
    {
      const 尾 = re.lastIndex
      const 下一个 = String(html).indexOf('<', 尾)
      const 文 = String(html).slice(尾, 下一个 < 0 ? String(html).length : 下一个)
      if (文) el.__ownText = __去转义(文)
    }
    /* ============================================================
       **表单控件的值要真的填进去。**
       ------------------------------------------------------------
       这个桩只建元素、不建文本节点 —— 所以 <textarea> 里那段正文
       从来没进过 `.value`，永远是个空串。

       后果：写不出「点一下按钮，正文框该变长」这种测试。
       而用户报的正是「点模板有时候没反应」—— 没这条测试就只能靠肉眼。

       **还要反转义**：渲染时正文是 esc() 过的，
       `<%` 在 HTML 源码里是 `&lt;%`。真实浏览器读 .value 会给回 `<%`。
       ============================================================ */
    if (tag === 'textarea') {
      const 尾 = String(html).indexOf('</textarea>', re.lastIndex)
      if (尾 >= 0) {
        el.value = __去转义(String(html).slice(re.lastIndex, 尾))
        el.textContent = el.value
      }
    } else if (attrs.value !== undefined) {
      el.value = __去转义(attrs.value)
    }
    if (!VOID[tag] && m[4] !== '/') stack.push(el)
  }
  /* **返回 root，不是它的 children。**
     返回数组的话，元素的 __parent 链只到那个孤零零的 root 就断了 ——
     **事件冒不到 document**。而工作室所有监听都挂在 document 上
     （事件委托），于是「点了没反应」。

     真实 DOM 里 innerHTML 建出来的节点，父链是接到容器上的。 */
  return root
}
/* 建完把根接到容器上 —— 这样 __parent 一路通到 document */
function __接到(容器, root) {
  root.__parent = 容器
  容器.__children = root.__children
  return root.__children
}

/* 让选择器能在**整棵子树**里搜（浏览器就是这个语义） */
/* HTML 反转义 —— 和浏览器读 .value 的行为对齐 */
function __去转义(s) {
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

function __allUnder(el, out) {
  out = out || []
  const kids = el.__children || []
  for (const c of kids) { out.push(c); __allUnder(c, out) }
  return out
}

/* 选择器：只支持 tag / .class / [attr] / [attr="v"] 的简单组合 */
/* 单段复合选择器（`button.on`、`.vc2-link`、`[data-ctpl]`） */
function __matches一段(el, sel) {
  sel = String(sel).trim()
  if (!sel) return false
  const parts = sel.match(/^([a-zA-Z][\w-]*)?((?:[.#][\w-]+|\[[^\]]+\])*)$/)
  if (!parts) return false
  if (parts[1] && el.__tag !== parts[1].toLowerCase()) return false
  const rest = parts[2] || ''
  const bits = rest.match(/[.#]?[\w-]+|\[[^\]]+\]/g) || []
  for (const b of bits) {
    if (b[0] === '.') { if (!String(el.className || '').split(/\s+/).includes(b.slice(1))) return false }
    else if (b[0] === '#') { if (el.id !== b.slice(1)) return false }
    else {
      const inner = b.slice(1, -1)
      const eq = inner.indexOf('=')
      if (eq < 0) { if (!el.hasAttribute(inner)) return false }
      else {
        const k = inner.slice(0, eq)
        const v = inner.slice(eq + 1).replace(/^["']|["']$/g, '')
        if (String(el.getAttribute(k)) !== v) return false
      }
    }
  }
  return true
}

/* ============================================================
   选择器匹配 —— **支持后代组合**（`.ctpl-c b`）
   ------------------------------------------------------------
   原来只认单段复合选择器，`.ctpl-c b` 直接返回 false。
   于是「点按钮里面的文字」这种测试写不出来 ——
   而用户报的 bug 正是「点在文字上没反应」。

   真实语义：按空格切成几段，**从右往左**逐级往上找父元素。
   只支持后代（空格），不支持 `>` / `+` / `~` / 逗号 ——
   测试里用不到，真需要再补。
   ============================================================ */
function __matches(el, sel) {
  const 段 = String(sel).trim().split(/\s+/).filter(Boolean)
  if (!段.length) return false
  if (!__matches一段(el, 段[段.length - 1])) return false
  let node = el.__parent
  for (let i = 段.length - 2; i >= 0; i--) {
    while (node && !__matches一段(node, 段[i])) node = node.__parent
    if (!node) return false
    node = node.__parent
  }
  return true
}

const els = new Map()
const clickHandlers = []
const document = {
  body: makeEl('body'),
  documentElement: makeEl('html'),
  get activeElement() { return __active },
  getElementById(id) {
    /* 已经解析出来的优先（它们有父子关系和监听） */
    if (els.has(id)) return els.get(id)
    const e = makeEl(id); e.id = id; els.set(id, e); return e
  },
  /* document 层的查询要搜整棵已解析的树 */
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null },
  querySelectorAll(sel) {
    /* **搜整棵已解析的树** —— 不只是 id 表里那几个。
       渲染出来的东西（标签、节点、列表行）都在某个容器的子树里。
       （以前不搜子树，种进去的标签一个都找不到。）

       **2026-10-20：改成一次展平（原来对每个元素都 __allUnder 一遍）。**
       老写法是 O(元素 × 子树)：DOM 长到两三千个元素、渲染测试又调几千次，
       光这一条就把全量 selftest 拖到跑不完（实测 240s 还没出去）。
       现在用 Set 当已访问表，整棵树每个元素只进一次，单次查询 O(N)。 */
    const 全 = new Set()
    const 收 = (e) => {
      if (全.has(e)) return
      全.add(e)
      const k = e.__children || []
      for (let i = 0; i < k.length; i++) 收(k[i])
    }
    els.forEach((e) => 全.add(e))
    Array.from(全).forEach((e) => {
      const k = e.__children || []
      for (let i = 0; i < k.length; i++) 收(k[i])
    })
    const all = []
    for (const e of 全) if (__matches(e, sel)) all.push(e)
    return all
  },
  /* ============================================================
     **document 要记住所有类型的监听，不能只记 click。**
     ------------------------------------------------------------
     原来只 `if (type === 'click')` —— toggle / change / input / keydown
     那些**一个都没注册**。而工作室是重度事件委托的：
     几乎所有处理器都挂在 document 上。

     后果：测试里点一下按钮「什么都没发生」，而真实浏览器里是好的。
     （我为了验证「点文字没反应」这个 bug 写测试，才顺着查到这儿。）
     ============================================================ */
  addEventListener(type, fn) {
    (this.__listeners[type] || (this.__listeners[type] = [])).push(fn)
    if (type === 'click') clickHandlers.push(fn)
  },
  removeEventListener(type, fn) {
    const a = this.__listeners[type]
    if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1) }
  },
  __listeners: {},
  /* 把 document 上的监听跑一遍 —— 事件冒到顶层之后就该轮到它们 */
  __fire(type, ev) {
    for (const fn of (this.__listeners[type] || []).slice()) fn(ev)
  },
  createElement(tag) {
    if (tag === 'canvas') return {
      width: 0, height: 0,
      getContext() {
        return {
          createLinearGradient() { return { addColorStop() {} } },
          fillRect() {}, beginPath() {}, arc() {}, fill() {}, drawImage() {}
        }
      },
      toDataURL() { return 'data:,' }
    }
    return makeEl(tag)
  },
  execCommand() { return true }
}

const __ls = new Map()
let __makeElDepth = 0
/* ============================================================
   **沙箱定时器要记下来，收尾前统一清掉。**
   ------------------------------------------------------------
   2026-10-19 全量卡死的原因（inspector 采样坐实）：
   关系阶段.js 在 document 的 click 捕获里会 setTimeout(…, 80) 刷一次
   「档位提示」；测试里点击成百上千次，就有成百上千个 80ms 定时器排在队列里。
   等测试文件全部加载完、进异步阶段时它们一起跑，每次都在**巨大的 DOM 桩**里
   querySelectorAll 扫一遍 —— CPU 一直 100%，异步测试的 setTimeout(0) 永远排不上，
   全量 selftest 就卡在「EJS 渲染器」那条异步测试上（单独跑不会卡）。
   所以：包一层记账，同步加载结束后把还没跑的定时器全清掉（只影响收尾阶段；
   异步测试自己的定时器是在 await 里才排的，不受影响）。
   ============================================================ */
const 沙箱计时器 = new Map()
const 沙箱间隔器 = new Map()
const 真setTimeout = setTimeout
const 真clearTimeout = clearTimeout
const 真setInterval = setInterval
const 真clearInterval = clearInterval
function 沙箱setTimeout(fn, ms) {
  const 参 = Array.prototype.slice.call(arguments, 2)
  const 延 = Number(ms) || 0
  const id = 真setTimeout(function () {
    沙箱计时器.delete(id)
    try { fn.apply(null, 参) } catch (e) { console.error('沙箱定时器回调抛错：' + ((e && e.message) || e)) }
  }, ms)
  沙箱计时器.set(id, 延)
  return id
}
function 沙箱clearTimeout(id) { 沙箱计时器.delete(id); 真clearTimeout(id) }
function 沙箱setInterval(fn, ms) {
  const 参 = Array.prototype.slice.call(arguments, 2)
  const id = 真setInterval(function () {
    try { fn.apply(null, 参) } catch (e) { console.error('沙箱 interval 回调抛错：' + ((e && e.message) || e)) }
  }, Math.max(1, Number(ms) || 1))
  沙箱间隔器.set(id, Number(ms) || 1)
  return id
}
function 沙箱clearInterval(id) { 沙箱间隔器.delete(id); 真clearInterval(id) }
const sandbox = {
  console, Math, JSON, Date, String, Number, Boolean, Object, Array, RegExp, Error, Promise,
  setTimeout: 沙箱setTimeout, clearTimeout: 沙箱clearTimeout, setInterval: 沙箱setInterval, clearInterval: 沙箱clearInterval, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
  document,
  location: { protocol: 'file:', hash: '' },
  localStorage: { getItem(k) { return __ls.has(String(k)) ? __ls.get(String(k)) : null }, setItem(k, v) { __ls.set(String(k), String(v)) }, removeItem(k) { __ls.delete(String(k)) } },
  navigator: {},
  fetch: () => Promise.reject(new Error('selftest 里不走网络')),
  __winListeners: {},
  addEventListener(type, fn) { (this.__winListeners[type] || (this.__winListeners[type] = [])).push(fn) },
  removeEventListener(type, fn) {
    const a = this.__winListeners[type]; if (!a) return
    const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1)
  },
  dispatchEvent(ev) {
    (this.__winListeners[ev.type] || []).slice().forEach((fn) => fn(Object.assign({ preventDefault() {}, stopPropagation() {} }, ev)))
    return true
  }
}
sandbox.window = sandbox
sandbox.confirm = () => false
/* **alert 也要有。** 代码里用 alert 提示"这个操作没做成"
   （比如「先选一条设定」），桩里没有的话会抛
   "window.alert is not a function"，把整条测试带崩 ——
   而真正要验的东西（比如关系有没有重复添加）反而没验到。
   记在 __alerts 里，测试可以顺便断言"有没有提示"。 */
sandbox.__alerts = []
sandbox.alert = (m) => { sandbox.__alerts.push(String(m)) }
sandbox.globalThis = sandbox
sandbox.__clicks = clickHandlers
sandbox.__src = (f) => readFileSync(D + f, 'utf8')
/* 读项目根目录的文件（server.mjs / checkall.mjs 这种）——
   以前只能读 prototype/ 下的，所以服务端的契约测不到。 */
sandbox.__file = (f) => readFileSync(join(HERE, f), 'utf8')
/* 列一个目录下的所有文件（递归）—— 读真卡用的。
   **为什么需要它**：测试里那个 CARD 是夹具，不是磁盘上的真卡。
   有一条测试要盯「真卡有没有被污染」，只查夹具等于没查。
   我第一版就是拿 CARD.entries 查的 —— 往真文件里塞了一段模板，
   测试照样绿。 */
sandbox.__listing = (dir) => {
  const 出 = []
  const 走 = (d) => {
    let 列 = []
    try { 列 = readdirSync(d, { withFileTypes: true }) } catch { return }
    for (const f of 列) {
      const p = join(d, f.name)
      /* **用 Dirent，别用 statSync。**
         我第一版用了 statSync，可它压根没 import —— 一进去就抛，
         被上面那个 try 吞掉，返回空数组。查了半天才发现。 */
      if (f.isDirectory()) { 走(p); continue }
      出.push(relative(HERE, p).split(sep).join('/'))
    }
  }
  走(join(HERE, dir))
  return 出
}
sandbox.__rect = () => ({ left: 0, top: 0, width: 780, height: 780, right: 780, bottom: 780 })
sandbox.__els = els
sandbox.__indexHtml = readFileSync(__INDEX_HTML, 'utf8')
/* 把真实的标签栏塞进桩里 —— **从 index.html 读**，不在这里另抄一份。
   抄一份的话，改了 HTML 而忘了改测试，测试还是绿的。 */
sandbox.__seedTabs = (html) => {
  const bar = document.getElementById('modes-probe')
  bar.className = 'modes'
  const m = String(html).match(/<div class="modes">([\s\S]*?)<\/div>/)
  __接到(bar, __parseHTML(m ? m[1] : ''))
  bar.__children.forEach((c) => { c.__parent = bar })
  return bar.__children.length
}
/* 模拟一次拖拽：在元素上按下 → 在 window 上移动 → 抬起。
   真实浏览器里 mousemove 是挂在 window 上的（鼠标可能移出元素），
   所以这里也必须走 window，不能只在元素上派发。 */
sandbox.__simDrag = (el, x1, y1, x2, y2, steps = 1) => {
  const ev = (t, x, y, target) => ({ type: t, clientX: x, clientY: y, button: 0, target,
    preventDefault() {}, stopPropagation() {} })
  el.dispatchEvent(ev('mousedown', x1, y1, el))
  for (let i = 1; i <= steps; i++) {
    const x = x1 + (x2 - x1) * i / steps, y = y1 + (y2 - y1) * i / steps
    sandbox.dispatchEvent(ev('mousemove', x, y, sandbox))
  }
  sandbox.dispatchEvent(ev('mouseup', x2, y2, sandbox))
}
sandbox.__setActive = (el) => { __active = el }

const ctx = vm.createContext(sandbox)
/* 把真实的标签栏种进去 —— **从 index.html 读**，不在这里另抄一份。
   抄一份的话，改了 HTML 忘了改测试，测试还是绿的。 */
/* ============================================================
   **把「界面密度」那一行也种进去 —— 同样从 index.html 读。**
   ------------------------------------------------------------
   原来只种了标签栏，所以 .uirow / #uirow-hint 在测试里根本不存在。
   结果「动态条目页看不到模式开关」这个问题**测不出来** ——
   而它正是用户报上来的那一条。

   （顺便：里头的按钮文案也是从 HTML 读的，
     以后改了字，测试跟着走。）
   ============================================================ */
sandbox.__seedUirow = (html) => {
  /* 整块抠出来：从 `<div class="uirow">` 到**顶格**的那个 `</div>`。
     里面那个 .seg 的收尾是缩进的，所以用 `\n<\/div>` 当结束标志。 */
  const m = String(html).match(/<div class="uirow">([\s\S]*?)\n<\/div>/)
  if (!m) return 0
  /* **容器要先 getElementById 拿一个** —— 那个调子会把 id 注册进表，
     而 document.querySelector 只搜「表里那些元素」的子树。
     自己 document.createElement 出来的是找不到的。
     （标签栏那边就是这么干的，同一个道理。） */
  const 壳 = document.getElementById('uirow-probe')
  壳.className = 'uirow'
  const 根 = __parseHTML(m[1])
  根.__children.forEach((c) => { c.__parent = 壳; 壳.__children.push(c) })
  return 壳.__children.length
}
sandbox.__seedTabs(sandbox.__indexHtml)

/* ============================================================
   **把面板也种进去 —— 一样从 index.html 读。**
   ------------------------------------------------------------
   原来只种了标签栏和「界面密度」那一行，**面板一个都没种**。
   后果很具体：

     getElementById 在桩里是「没有就现造一个空的」——
     所以查 #notes 会拿到一个 className 是空的元素，
     「它藏着的吗」永远问不出来 → **测试永远绿**。

   而「制作记录整页空白」这个 bug 正好就在那上面：
   标签栏有它、元素也在，就是 applyMode 的名单里漏了它。
   ============================================================ */
sandbox.__seedPanels = (html) => {
  /* 只认 index.html 里真写了的那些：<div id="X" class="params hidden"> */
  const 们 = [...String(html).matchAll(/<div id="([\w-]+)" class="([^"]+)"/g)]
  let n = 0
  for (const m of 们) {
    const 壳 = document.getElementById(m[1])
    壳.className = m[2]
    n++
  }
  return n
}
sandbox.__seedPanels(sandbox.__indexHtml)
sandbox.__seedUirow(sandbox.__indexHtml)
for (const f of FILES) {
  try {
    vm.runInContext(readFileSync(D + f, 'utf8'), ctx, { filename: f })
  } catch (err) {
    console.log('✗ 加载 ' + f + ' 失败：' + err.message)
    process.exit(1)
  }
}

/* ============================================================
   **夹具卡：测试要一张有内容的卡，作者要一张空的。**
   ------------------------------------------------------------
   `prototype/data.js` 现在是空占位（随包发，作者会看到它）。
   那 16 条「星尘物语」搬到了 `tests/fixture-card.js` ——
   它只在沙箱里跑，不随包发。

   **必须在这里加载**（prototype 之后、tests/* 之前）：
   下面 `tests/00-all.js` 开头一句就是 `CARD.entries.forEach(...)`，
   按条目逐个生成「编辑器 / 右栏 / 关键词 / 触发分组 / 投影 / 诊断 / 档位」
   七条渲染测试 —— 空卡的话这一百多条会一条都不生成，
   而总数是打印出来的，少一大半我立刻能看见。
   ============================================================ */
try {
  vm.runInContext(readFileSync(join(HERE, 'tests', 'fixture-card.js'), 'utf8'), ctx,
    { filename: 'tests/fixture-card.js' })
} catch (err) {
  console.log('✗ 加载夹具卡失败：' + err.message)
  process.exit(1)
}
if (!vm.runInContext('CARD.entries.length', ctx)) {
  console.log('✗ 夹具卡是空的 —— 一百多条渲染测试会静默消失')
  process.exit(1)
}
/* ============================================================
   **夹具和 CTX 必须对得上。**
   ------------------------------------------------------------
   `app.js` 里有几个字段是**值拷贝**：`CTX.turn = CARD.turn`、
   `CTX.storyTime = CARD.storyTime`（只有 `CTX.scene` 存的是引用）。

   而夹具是在 `app.js` **之后**才打的 —— 只改 CARD 的话，
   那几个拷贝还是 data.js 里的空值。后果不是报错，是
   **投影/一致性那几条测试悄悄跑在另一套状态上**：
   实测过，当时「插入位置」「触发方式」两条挂了，
   而「投影跟着变」那条反而过了 —— 同一处状态把两组测试分成两派。

   查出来靠的是「把 data.js 还原成改之前的样子再跑一遍」，
   不靠这个断言。加它就是为了下次不用再查一遍。
   ============================================================ */
const 不同步 = vm.runInContext(
  'CTX.turn !== CARD.turn || CTX.storyTime !== CARD.storyTime || CTX.scene !== CARD.scene', ctx)
if (不同步) {
  console.log('✗ 夹具卡和 CTX 对不上 —— 烟测会跑在另一套状态上，结果不可信')
  console.log('   CTX=' + JSON.stringify(vm.runInContext('CTX', ctx) && vm.runInContext('({turn:CTX.turn,storyTime:CTX.storyTime})', ctx)))
  console.log('   卡 =' + JSON.stringify(vm.runInContext('({turn:CARD.turn,storyTime:CARD.storyTime})', ctx)))
  process.exit(1)
}

/* ---------- 烟测 ---------- */
/* 测试从 tests/*.js 加载 —— 普通源码，不再塞进 JSON 字符串里。
   以前那样写要过 JSON + JS 两层转义，改一次测试跟反斜杠打一架。 */
const TESTDIR = join(HERE, 'tests')
let testFiles = []
try { testFiles = readdirSync(TESTDIR).filter((f) => f.endsWith('.js') && f !== 'fixture-card.js').sort() } catch {}
for (const f of testFiles) {
  try {
    vm.runInContext(readFileSync(join(TESTDIR, f), 'utf8'), ctx, { filename: 'tests/' + f })
  } catch (err) {
    console.error('✗ 测试文件 ' + f + ' 跑挂了：' + err.message)
    process.exit(1)
  }
}

/* 同步加载阶段排队下来的「刷新档位提示」等定时器，在进异步阶段前清掉：
   不清的话它们的回调会在巨大 DOM 桩里反复扫，把异步测试饿死（2026-10-19 卡死根因）。 */
/* 只清「排队 ≥50ms 的定时器」：关系阶段那套 80ms 档位刷新会攒几百上千个，
   在巨大 DOM 桩里把 CPU 打满；0ms 微延时留着 —— 有些测试的异步准备靠它。 */
for (const [id, 延] of Array.from(沙箱计时器)) {
  if (延 >= 50) { 真clearTimeout(id); 沙箱计时器.delete(id) }
}
/* 2026-10-20：interval 不管长短一律清掉 —— 91/92 组合会互相触发 interval 把 CPU 打满（卡死根因） */
for (const [id] of Array.from(沙箱间隔器)) { 真clearInterval(id); 沙箱间隔器.delete(id) }

const RESULT_EXPR = "fails.length ? fails.join(String.fromCharCode(10)) : (\"全部通过 —— \" + CARD.entries.length + \" 条 × 8 项 + 9 个页面 + 模拟与投影 + 正则 · 开场白 · 状态 · 音频\");"
/* 异步测试：等它们跑完再收结果 —— 不然后加的那些 async 测试会被静默丢掉 */
try {
  const pend = vm.runInContext('typeof __pending === "undefined" ? [] : __pending', ctx)
  if (pend && pend.length) await Promise.all(pend)
} catch (err) {
  console.error('✗ 异步测试没收住：' + err.message)
  process.exit(1)
}

let result
try {
  result = vm.runInContext(RESULT_EXPR, ctx)
} catch (err) {
  console.log('✗ 烟测本身崩了：' + err.message + '\n' + String(err.stack).split('\n').slice(1, 4).join('\n'))
  process.exit(1)
}

let 条数 = 0
try { 条数 = vm.runInContext('typeof T_COUNT === "number" ? T_COUNT : 0', ctx) } catch (e) {}
if (条数) result = result + String.fromCharCode(10) + '（一共跑了 ' + 条数 + ' 条）'

const bad = result.indexOf('✗') >= 0
console.log(result)
console.log('')
/* **收尾：把还活着的沙箱定时器全掐掉。**
   2026-10-20 实测：1299 条全绿打印完了，进程却一直不退（异步测试留下的
   setTimeout/setInterval 还在排队），外面只能靠 timeout 杀 —— 看着像「卡死」，
   实际是「跑完了不散场」。清一遍 + 兜底 300ms 后强制退，两者都要。 */
for (const [id] of Array.from(沙箱计时器)) { try { 真clearTimeout(id) } catch (e) {} 沙箱计时器.delete(id) }
for (const [id] of Array.from(沙箱间隔器)) { try { 真clearInterval(id) } catch (e) {} 沙箱间隔器.delete(id) }
setTimeout(() => process.exit(bad ? 1 : 0), 300)
process.exitCode = bad ? 1 : 0   /* 让进程自己退 —— process.exit 会撞 libuv 断言 */
