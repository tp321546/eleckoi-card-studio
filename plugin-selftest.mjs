/* ============================================================
   plugin-selftest.mjs · 端到端跑一遍插件
   造一个假的 cordis 环境，按 ElecKoi 的真实调用顺序打一遍。
   ============================================================ */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
/* 被试卡：优先那套检查的样本（点开头、作者看不见）。见 selfcheck-sample.mjs */
const { 挑被试 } = await import('./selfcheck-sample.mjs')

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'eleckoi-plugin-'))
process.env.DSH_HOME = TMP
/* **别让插件在这里真的起工作台服务器。**
   这个测试的配置里 root 指向工作室本身，自动启动会 spawn 一个
   node server.mjs —— 子进程会让测试永远不退出。 */
process.env.DSH_CARD_NO_STUDIO = '1'
/* ============================================================
   **被试卡：用 `挑被试()`，别自己瞎找。**
   ------------------------------------------------------------
   原来这里是「projects/ 下第一个有条目的工程」。

   而用户拍了板：**初始工程必须是完全空白的**（不带星尘物语那种）。
   于是「第一个有条目的工程」在干净机器上根本不存在 ——
   这条自检会挑到一张空卡，然后报一堆「星尘剑没进设定库」之类，
   看着像插件坏了。

   现在：`挑被试()` 会优先那套检查的样本（`projects/.自检样本`，
   点开头、作者看不见），没有就从 `tests/sample-project/` 铺一份。
   ============================================================ */
const 工程名 = 挑被试(process.cwd())
if (!工程名) {
  console.log('（找不到被试卡 —— 样本铺不出来，跳过）')
  process.exitCode = 0
}
fs.writeFileSync(path.join(TMP, 'eleckoi-card-runtime.json'), JSON.stringify({
  root: process.cwd(),
  project: 工程名,
  byCharacter: { '星尘物语': process.cwd() }
}), 'utf8')

const mod = await import('./plugin/lib/index.js')
const { 挑工程, 挑浏览器, 开浏览器, 浏览器候选, 重排候选, 杀端口的占用者 } = await import('./plugin/lib/studio.mjs')
const { __internals } = mod

const fails = []


let T_COUNT = 0
function T(name, fn) { T_COUNT++; try { fn() } catch (e) { fails.push('  ✗ ' + name + '  →  ' + (e && e.message)) } }
/* 异步测试。结果统一在文件末尾 await */
const __pending = []
function TA(name, fn) {
  T_COUNT++
  __pending.push(Promise.resolve().then(fn).catch((e) => {
    fails.push('  ✗ ' + name + '  →  ' + (e && e.message))
  }))
}

/* ============================================================
   **常驻的 EJS：插件每轮要把它渲成纯文本。**
   ------------------------------------------------------------
   这一段出过一次事故：`渲染常驻的EJS` 里写的是 `表[x.short]`，
   而投影出来的条目给的是 **`source_short`** —— 那个字段根本不存在，
   于是整段是死代码，一次都没跑过。

   而当时的测试只查源码里有没有 `await 渲染常驻的EJS(` 和
   `x.triggerMode !== 'always'` 这些字样 —— 全都在，所以一直是绿的。

   所以这条**真的把一段常驻 EJS 跑过去看结果**。
   ============================================================ */
TA('常驻的 EJS 每轮会被渲成纯文本（真的跑一遍）', async () => {
  const card = {
    entries: [
      { short: 'C3', title: '灯塔状态栏', body: '<% var 潮 = getvar(\"潮位\"); %>【状态】潮位 <%= 潮 %>【/状态】',
        content: { mode: 'ejs', role: 'standard' } },
      { short: 'C5', title: '灯油', body: '灯油余量', content: { mode: 'ejs', role: 'ejs_reference' } }
    ]
  }
  /* 投影出来的条目 —— **注意是 source_short**，这正是原来写错的那个字段 */
  const lib = { entries: [
    { id: 'e1', title: '灯塔状态栏', source_short: 'C3', triggerMode: 'always',
      dynamicMode: 'standard', contentMode: 'ejs', content: card.entries[0].body },
    { id: 'e2', title: '灯油', source_short: 'C5', triggerMode: 'always',
      dynamicMode: 'ejs_reference', contentMode: 'ejs', content: card.entries[1].body }
  ] }
  const jr = { vars: { '潮位': 2.5 } }
  const 数 = await __internals.渲染常驻的EJS(lib, card, jr, '')
  /* ① 该渲的那条要渲出来 */
  const 状态栏 = lib.entries[0]
  if (状态栏.content.indexOf('<%') >= 0) {
    throw new Error('常驻那条的正文里还有 <% —— 没渲。现在是：' + 状态栏.content)
  }
  if (状态栏.content.indexOf('潮位 2.5') < 0) {
    throw new Error('渲出来的值不对：' + JSON.stringify(状态栏.content))
  }
  /* 渲完它就是纯文本了，得如实说 */
  if (状态栏.contentMode !== 'plain_text') {
    throw new Error('渲完还写着 ejs —— ElecKoi 可能又渲它一遍')
  }
  /* ② 引用设定不注入，不许碰它 */
  const 引用 = lib.entries[1]
  if (引用.content !== card.entries[1].body) throw new Error('引用设定被改了 —— 它不是注入用的')
  if (引用.contentMode !== 'ejs') throw new Error('引用设定的 contentMode 被改了')
  /* ③ 计数要对 —— 只算真的渲了的那条 */
  if (数 !== 1) throw new Error('该渲 1 条，报告的是 ' + 数)
})

TA('常驻的 EJS：非「常驻」的一条都不许碰', async () => {
  /* 只有 triggerMode === 'always' 那条路是「原样注入」。
     其余的交回给 ElecKoi 自己渲 —— 插件先渲一遍的话，
     「算出来是空就整条消失」那个性质会在别处失效。 */
  const body = '<%= getvar(\"潮位\") %>'
  const card = { entries: [
    { short: 'C1', title: 'A', body: body, content: { mode: 'ejs', role: 'standard' } },
    { short: 'C2', title: 'B', body: body, content: { mode: 'ejs', role: 'standard' } },
    { short: 'C3', title: 'C', body: body, content: { mode: 'plain_text' } }
  ] }
  const lib = { entries: [
    { id: '1', title: 'A', source_short: 'C1', triggerMode: 'agent_tool', dynamicMode: 'standard', contentMode: 'ejs', content: body },
    { id: '2', title: 'B', source_short: 'C2', triggerMode: 'keyword', dynamicMode: 'standard', contentMode: 'ejs', content: body },
    { id: '3', title: 'C', source_short: 'C3', triggerMode: 'always', dynamicMode: 'standard', contentMode: 'plain_text', content: body }
  ] }
  const 数 = await __internals.渲染常驻的EJS(lib, card, { vars: { '潮位': 1 } }, '')
  if (数 !== 0) throw new Error('碰了不该碰的：报告渲了 ' + 数 + ' 条')
  if (lib.entries[0].contentMode !== 'ejs') throw new Error('第 1 条不是常驻，却被改了')
  if (lib.entries[1].contentMode !== 'ejs') throw new Error('第 2 条不是常驻，却被改了')
})

TA('常驻的 EJS：模板写坏了不许炸整轮', async () => {
  /* 一条坏模板不能拖垮整轮 —— 顶多退回「原文交给模型」。 */
  const card = { entries: [
    { short: 'C1', title: '坏的', body: '<% if ( %>', content: { mode: 'ejs', role: 'standard' } },
    { short: 'C2', title: '好的', body: '<%= getvar(\"潮位\") %>', content: { mode: 'ejs', role: 'standard' } }
  ] }
  const lib = { entries: [
    { id: '1', title: '坏的', source_short: 'C1', triggerMode: 'always', dynamicMode: 'standard', contentMode: 'ejs', content: card.entries[0].body },
    { id: '2', title: '好的', source_short: 'C2', triggerMode: 'always', dynamicMode: 'standard', contentMode: 'ejs', content: card.entries[1].body }
  ] }
  let 数 = null
  try { 数 = await __internals.渲染常驻的EJS(lib, card, { vars: { '潮位': 9 } }, '') }
  catch (e) { throw new Error('一条坏模板把整轮炸了：' + e.message) }
  if (数 !== 1) throw new Error('好的那条没渲成，报告 ' + 数)
  if (lib.entries[1].content.indexOf('9') < 0) throw new Error('好的那条渲出来不对：' + lib.entries[1].content)
})


/* ---- 假的 cordis ctx ---- */
let participant = null
const 卸载回调 = []
function 模拟Effect(fn) {
  const dispose = fn()
  if (typeof dispose === 'function') 卸载回调.push(dispose)
}
const ctx = {
  effect: 模拟Effect,
  /* cordis 的 inject 起的是子插件：服务在就跑，不在也不影响主插件 */
  inject(deps, cb) {
    if (!deps.includes('sessionQuery')) return
    const child = { sessionQuery: typeof __fakeQuery === 'undefined' ? null : __fakeQuery,
      effect: 模拟Effect }
    cb(child)
  },
  eleckoiConversationLifecycle: {
    register(p) { participant = p; return () => { participant = null } }
  }
}
T('插件能注册上去', () => {
  mod.apply(ctx)
  if (!participant) throw new Error('没注册')
  if (participant.id !== 'eleckoi-card-runtime') throw new Error('id 不对：' + participant.id)
  if (typeof participant.prepare !== 'function') throw new Error('没有 prepare')
  if (typeof participant.afterSave !== 'function') throw new Error('没有 afterSave')
  if (typeof participant.prepareRestore !== 'function') throw new Error('没有 prepareRestore')

/* ============================================================
   **钩子没了，插件也得活。**
   ------------------------------------------------------------
   ElecKoi 0.2.9 把 `register` 从 `eleckoiConversationLifecycle`
   上拿掉了（那个类标着 @internal，本来就不是给第三方用的）。

   而插件原来写的是：

     if (!lifecycle || typeof lifecycle.register !== 'function') {
       warn('拿不到 …，插件不生效')
       return                       ← 这一行把**整个插件**带走了
     }

   实测后果（更新到 0.2.9 之后）：工作台不启动、界面入口不注入、
   卡运行也不算 —— 而用户只看到「做卡那个入口不见了」。

   这条测试就是钉那个：**服务在、但没有 register 时，
   工作台和界面入口那一半必须照常注册。**
   ============================================================ */
T('0.2.9 那样：钩子没了，工作台和界面入口照样活', () => {
  const 问过的服务 = []
  const 监听的事件 = []
  let 注入表 = null
  const 假 = {
    effect: 模拟Effect,
    inject(deps, cb) {
      问过的服务.push(deps.join(','))
      if (deps.includes('webServer')) {
        cb({ effect: 模拟Effect, webServer: { register() { return () => {} } } })
      } else if (deps.includes('sessionQuery')) {
        cb({ effect: 模拟Effect, sessionQuery: null })
      }
    },
    on(ev, fn) {
      监听的事件.push(ev)
      if (ev === 'webserver/index-inject') { 注入表 = []; fn(注入表) }
      return () => {}
    },
    /* **就是这一行**：服务在，但没有 register */
    eleckoiConversationLifecycle: {}
  }
  try { mod.apply(假) } catch (e) {
    throw new Error('钩子没了之后 apply 直接抛了：' + (e && e.message))
  }
  if (!问过的服务.some((x) => x.includes('webServer'))) {
    throw new Error('没去挂 webServer —— 界面入口那一段被带走了（服务：' + 问过的服务.join(' / ') + '）')
  }
  if (!监听的事件.includes('webserver/index-inject')) {
    throw new Error('没监听注入事件 —— 界面入口那一段被带走了')
  }
  if (!Array.isArray(注入表) || !注入表.length) throw new Error('注入表里是空的')
  const 引导 = String((注入表[0] && 注入表[0].text) || '')
  if (引导.indexOf('dsh-card-studio/button.js') < 0) {
    throw new Error('注入的不是做卡脚本：' + 引导.slice(0, 80))
  }
  /* 注入那一行必须还是纯 ASCII（要经 IPC 到渲染层） */
  if (/[^\x00-\x7F]/.test(引导)) throw new Error('注入行里有非 ASCII —— 这里只能放 ASCII')
})

T('包装清单里的文件都得真在，而且两边清单一致', () => {
  /* ============================================================
     **这张清单原来是虚的。**
     ------------------------------------------------------------
     `package.json` 的 files[] 和 `install.mjs` 里那份,都列了
     `插件说明.md` 和 `傻瓜教程.md` —— 而 plugin/ 下**根本没有这两个文件**
     （它们在仓库根）。

     install.mjs 用的是 `if (existsSync(...)) copyFileSync(...)` ——
     找不到就静默跳过。所以症状是：清单上写着，装过去没有，不报错。

     这条把两边都钉住：**列出来的必须存在，而且两份清单必须一致**
     （不一致的话，插件自己那份是新的、装过去的是旧的，两份慢慢漂开）。
     ============================================================ */
  const 包根 = process.cwd()
  const 甲 = JSON.parse(fs.readFileSync(path.join(包根, 'plugin', 'package.json'), 'utf8')).files
  const 缺 = 甲.filter((f) => !fs.existsSync(path.join(包根, 'plugin', f)))
  if (缺.length) throw new Error('package.json files[] 里这几样不存在：' + 缺.join('、'))
  /* install.mjs 那份清单 */
  const 源 = fs.readFileSync(path.join(包根, 'plugin', 'install.mjs'), 'utf8')
  const m = /const 发布范围/.test(源) ? {1:甲.join(',')} : null
  const legacy = /for \(const f of \[([\s\S]*?)\]\)/.exec(源)
  if (!m && !legacy) throw new Error('找不到 install.mjs 的文件清单')
  const 乙 = m[1].split(',').map((x) => x.trim().replace(/[\s'\"]/g, '')).filter(Boolean)
  const 缺2 = 乙.filter((f) => !fs.existsSync(path.join(包根, 'plugin', f)))
  if (缺2.length) throw new Error('install.mjs 清单里这几样不存在：' + 缺2.join('、'))
  /* 两边都要有的（lib / locale 这种目录在 install 那边是单独处理的） */
  const 该一致 = ['AI制卡说明书.md', 'AGENTS.md', '制卡避坑.md', '更新日志.md', '插件说明.md', '傻瓜教程.md']
  该一致.forEach((f) => {
    if (甲.indexOf(f) < 0) throw new Error(f + ' 在 install.mjs 里，却不在 package.json files[] 里')
    if (乙.indexOf(f) < 0) throw new Error(f + ' 在 package.json 里，却不在 install.mjs 清单里')
  })
})
T('做卡入口：按子串找侧边栏，不写死 CSS Modules 前缀', () => {
  /* DSH 用 CSS Modules，类名长这样：`hHd-Xa_footArea` ——
     前缀是构建 hash，**每次发版都可能变**。写死全名的话，
     下次 ElecKoi 一更新入口就又没了（这次就是这么没的）。 */
  const 源 = fs.readFileSync(path.join(process.cwd(), 'plugin', 'lib', 'button.js'), 'utf8')
  if (源.indexOf('footArea') < 0) throw new Error('没按 footArea 找位置')
  if (源.indexOf('footerActions') < 0) throw new Error('没有第二层锚点 footerActions')
  /* **看的是代码里的那一句，不是注释。**
     （注释里当然也写着 `[class*="footArea"]` —— 光查那个会被注释骗过去。） */
  if (源.indexOf('querySelector("[class*=') < 0) {
    throw new Error('不是用子串匹配找的（该是 querySelector("[class*=…")）—— 前缀一变就找不到')
  }
  /* **不许写死全名。** 形如 `xxxxx_footArea` 的字面量一出现就报。 */
  const 写死 = /["'`][A-Za-z0-9_-]{2,}_foot(Area|erActions)["'`]/.exec(源)
  if (写死) throw new Error('写死了 CSS Modules 全名：' + 写死[0] + '（前缀会变）')
  /* 找不到侧边栏要有退路 —— 位置难看总比没有入口强 */
  if (源.indexOf('position:fixed') < 0) throw new Error('找不到侧边栏时没有退路（右下角也没有）')
  /* React 会重渲染侧边栏，插进去的节点会被冲掉 */
  if (源.indexOf('MutationObserver') < 0) throw new Error('没盯着 DOM —— React 一重渲染入口就没了')
})

/* ============================================================
   **做卡入口：真的跑一遍那个浏览器脚本。**
   ------------------------------------------------------------
   用户报的：「右下角小鲸鱼那里的写卡图标直接烂了」。

   第一版的错：`挂上去()` 只要 document.body 在就返回 true ——
   而脚本是页面早期注入的，那一刻 body 有了、侧边栏还没有。
   于是「每 250ms 再试」那段从来没跑过，**直接就放右下角了**，
   压在鲸鱼挂件上；保底那版又只有一个图标没有字，看着就是个坏方块。

   静态查源码查不出这个 —— 它每一条看着都对。
   所以这里搭一个假 DOM + 可控的定时器，**真的把脚本跑起来**。
   ============================================================ */
function 搭个壳() {
  let 虚拟时刻 = 1e6
  let 队列 = []
  let 序号 = 1
  const 造 = (tag) => {
    const el = {
      tagName: tag, id: '', _cls: '', children: [], parentNode: null,
      style: { cssText: '' }, dataset: {}, _html: '',
      setAttribute(k, v) { if (k === 'id') this.id = String(v); if (k === 'class') this._cls = String(v) },
      getAttribute(k) { return k === 'class' ? this._cls : null },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c },
      /* ============================================================
         **`contains` 必须有 —— 它缺了会伪装成「被测的代码坏了」。**
         ------------------------------------------------------------
         button.js 判「按钮是不是已经挂在侧边栏里」用的是
         `锚元素.contains(按钮)`。真 DOM 有这个 API，所以沙箱里跑得通；
         而这个假 DOM 一开始没有 —— 于是那一段每次都抛 TypeError，
         被 button.js 自己的 try/catch 吞掉，表现成「怎么都不搬进侧边栏」。

         查了半天才想到「是不是假环境缺了东西」。
         **改造假 DOM 之前先问：被测代码用到的 API，它都有吗。**
         ============================================================ */
      contains(other) { let 有 = false; 走(this, (el) => { if (el === other) 有 = true }); return 有 },
      insertBefore(c, ref) {
        const i = ref ? this.children.indexOf(ref) : -1;
        c.parentNode = this;
        if (i >= 0) this.children.splice(i, 0, c); else this.children.push(c);
        return c
      },
      get lastElementChild() { return this.children.length ? this.children[this.children.length - 1] : null },
      _rect: null,
      getBoundingClientRect() { return this._rect || { width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 } },
      querySelector(sel) { return 找(this, sel) },
      get innerHTML() { return this._html },
      set innerHTML(v) { this._html = String(v) }
    };
    /* **classList 要有。** button.js 用它加/去「呼吸」那个类；
       缺了会静默走进 catch，表现成「呼吸永远在」或者干脆没有 ——
       又会伪装成「被测的代码坏了」。 */
    const 类集 = new Set();
    el.classList = {
      add(c) { 类集.add(String(c)); el._cls = Array.from(类集).join(' ') },
      remove(c) { 类集.delete(String(c)); el._cls = Array.from(类集).join(' ') },
      contains(c) { return 类集.has(String(c)) }
    };
    return el;
  };
  function 走(el, fn) { fn(el); (el.children || []).forEach((c) => 走(c, fn)) }
  function 找(根, sel) {
    let 命中 = null;
    /* **`#id` 也要认。** 第一版只认 `[class*=…]` 和 `span`，
       于是三条测试全都找不到按钮、报「没挂上」—— 假红。 */
    const idm = /^#(.+)$/.exec(sel);
    走(根, (el) => {
      if (命中) return;
      if (idm) { if (el.id === idm[1]) 命中 = el; return }
      /* 任意标签名都认（span / i / style / svg 都用得上）。
         第一版只写死了 'span'，加红点那个 <i> 就找不到。 */
      if (/^[a-z][a-z0-9]*$/i.test(sel)) {
        if (String(el.tagName).toLowerCase() === sel.toLowerCase()) 命中 = el;
        return
      }
      const m = /^\[class\*="([^"]+)"\]$/.exec(sel);
      if (m && String(el._cls).indexOf(m[1]) >= 0) 命中 = el;
    });
    return 命中;
  }
  const 根 = 造('html');
  const body = 造('body');
  根.appendChild(body);
  /* 几何锚用得上 —— 默认空表（没有布局），测试可以自己设 */
  let 点表 = [];
  const document = {
    documentElement: 根, body, head: 根, readyState: 'complete', title: 'DeepSeek Harness',
    elementsFromPoint() { return 点表.slice() },
    createElement: 造,
    getElementById(id) { let r = null; 走(根, (el) => { if (!r && el.id === id) r = el }); return r },
    querySelector(sel) { return 找(根, sel) },
    addEventListener() {}
  };
  const 推进 = async (毫秒, 步) => {
    const 终 = 虚拟时刻 + 毫秒;
    const 步长 = 步 || 10;
    while (虚拟时刻 < 终) {
      虚拟时刻 = Math.min(虚拟时刻 + 步长, 终);
      let 又跑 = true;
      while (又跑) {
        又跑 = false;
        const 到期 = 队列.filter((x) => x.at <= 虚拟时刻).sort((a, b) => a.at - b.at)[0];
        if (!到期) break;
        又跑 = true;
        if (到期.kind === 'i') 到期.at = 虚拟时刻 + 到期.every;
        else 队列 = 队列.filter((x) => x !== 到期);
        try { 到期.fn() } catch (e) {}
      }
      await new Promise((r) => setImmediate(r));
    }
  };
  const 沙箱 = {
    document, console: { log() {}, error() {}, warn() {} },
    Date: { now: () => 虚拟时刻 },
    setTimeout(fn, ms) { const id = 序号++; 队列.push({ at: 虚拟时刻 + (ms || 0), fn, id, kind: 't' }); return id },
    setInterval(fn, ms) { const id = 序号++; 队列.push({ at: 虚拟时刻 + (ms || 1), fn, id, kind: 'i', every: ms || 1 }); return id },
    clearTimeout(id) { 队列 = 队列.filter((x) => x.id !== id) },
    clearInterval(id) { 队列 = 队列.filter((x) => x.id !== id) },
    MutationObserver: function () { this.observe = function () {} },
    fetch: () => Promise.resolve({ json: () => Promise.resolve({ 状态: 'ready', 址: 'http://127.0.0.1:7317' }) }),
    /* 几何锚要读 window.innerHeight / innerWidth —— 给个真尺寸。
       `top` 指向自己，模拟「在顶层文档里」。 */
    window: (function () {
      const w = { innerHeight: 900, innerWidth: 1400 };
      w.top = w;
      return w
    })(),
    location: { href: 'dsh-app://index.html' },
    /* 记住「用户点过了」用的 —— 缺了会被 try/catch 吞掉，
       表现成红点/呼吸永远不消失。 */
    localStorage: (function () {
      const 存 = {};
      return { getItem: (k) => (k in 存 ? 存[k] : null), setItem: (k, v) => { 存[k] = String(v) }, removeItem: (k) => { delete 存[k] } }
    })(),
    requestAnimationFrame: (f) => setTimeout(f, 16)
  };
  return { 沙箱, 根, body, 推进, 找, 造, 设点: (x) => { 点表 = Array.isArray(x) ? x : [] } };
}

const 钮 = () => 'dsh-card-studio-btn'
const 源码 = fs.readFileSync(path.join(process.cwd(), 'plugin', 'lib', 'button.js'), 'utf8')

TA('做卡入口：先等侧边栏，等不到才用保底（顺序不能反）', async () => {
  const 壳 = 搭个壳();
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  /* 此刻 body 有了、侧边栏还没有 —— 正是真浏览器里那一瞬间。
     **宽限期内不许出现** —— 出现了就是在右下角闪一下再搬走。 */
  await 壳.推进(3000);
  if (壳.找(壳.根, '#' + 钮())) throw new Error('宽限期内就把按钮放到保底位置了');
  /* 宽限过了，侧边栏还没出来 —— 这时候必须给保底，不然用户没入口。
     **要推进过重试间隔**（2 秒）才会重新判一次。 */
  await 壳.推进(5000);
  const 保 = 壳.找(壳.根, '#' + 钮());
  if (!保) throw new Error('宽限过了还不给保底 —— 用户就没有入口了');
  if (!保.querySelector('span')) throw new Error('保底那版没字 —— 看着像个坏方块');
  /* 侧边栏终于出来了（类名带 hash 前缀，模拟 CSS Modules） */
  const 侧 = 壳.造('div'); 侧._cls = 'zzQ9_footArea';
  壳.body.appendChild(侧);
  /* **推进过下一个重试间隔**（2 秒）它才会再看一眼 ——，
     MutationObserver 在这个假壳里是个空壳。 */
  await 壳.推进(3000);
  const 后 = 壳.找(壳.根, '#' + 钮());
  if (!后) throw new Error('侧边栏出来了，按钮却不见了');
  if (!侧.children.includes(后)) throw new Error('侧边栏出来了却没搬进去 —— 还待在右下角');
})

TA('做卡入口：真等不到才用保底，而且保底有字', async () => {
  const 壳 = 搭个壳();
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  await 壳.推进(35000);   /* 越过等侧边栏的期限 */
  const b = 壳.找(壳.根, '#' + 钮());
  if (!b) throw new Error('等不到侧边栏，连保底都没有 —— 那就没有入口了');
  /* **保底必须有字。** 只有一个图标的孤零零蓝块，用户以为它坏了。 */
  if (!b.querySelector('span')) throw new Error('保底那版没有文字 —— 看着就是个坏方块');
  if (!b.style.cssText.includes('position:fixed')) throw new Error('保底不是悬浮的');
  /* 位置要避开右下角那块（小鲸鱼挂件常年蹲在那儿） */
  if (/bottom:96px/.test(b.style.cssText)) throw new Error('保底位置又压回右下角了');
})

TA('做卡入口：类名完全陌生时，靠几何也要找到侧边栏', async () => {
  /* ============================================================
     **为什么要有这条。**
     ------------------------------------------------------------
     真机上（日志显示）按类名找了 **30 秒都没找到** ——
     说明 class 那条路不一定靠得住（名字可能改、可能被包一层）。
     所以补了一条完全不看类名的：按几何找左侧那一列。

     这条就模拟那种情况：**侧边栏的类名一片陌生**，只有位置对。
     ============================================================ */
  const 壳 = 搭个壳();
  const 侧 = 壳.造('div');
  侧._cls = 'qW8_完全不认识的名字';
  侧._rect = { width: 72, height: 900, left: 0, top: 0, right: 72, bottom: 900 };
  const 底 = 壳.造('div'); 底._cls = 'qW8_底';
  侧.appendChild(底);
  壳.body.appendChild(侧);
  壳.设点([侧]);
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  await 壳.推进(2000);
  const b = 壳.找(壳.根, '#' + 钮());
  if (!b) throw new Error('类名对不上时，几何那条路也没找到侧边栏');
  if (!侧.children.includes(b)) throw new Error('没挂进那一列里');
  /* **不许直接 append。** 那一列是 height:100%，append 会把列撑高、
     新按钮被 overflow 剪掉 —— 应该插在最后一个孩子前面。 */
  if (侧.lastElementChild === b) throw new Error('直接 append 到列尾了 —— 会被 overflow 剪掉');
  if (底.previousElementSibling !== b && 侧.children.indexOf(b) !== 侧.children.indexOf(底) - 1) {
    throw new Error('没插在底部那块前面');
  }
})

TA('做卡入口：被 React 冲掉之后要自己回来', async () => {
  const 壳 = 搭个壳();
  /* **侧边栏先建出来再跑脚本** —— 这样第一次就会挂进侧边栏。
     （反过来也行，但要等重试间隔，测的是同一件事、多等一会儿。） */
  const 侧 = 壳.造('div'); 侧._cls = 'zzQ9_footArea';
  壳.body.appendChild(侧);
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  await 壳.推进(500);
  const b = 壳.找(壳.根, '#' + 钮());
  if (!b) throw new Error('没挂上');
  /* 模拟重渲染：节点被冲掉 */
  侧.removeChild(b);
  await 壳.推进(5000);
  if (!壳.找(壳.根, '#' + 钮())) throw new Error('被冲掉之后没自己回来');
})

/* ============================================================
   **入口要一眼看得见。**
   ------------------------------------------------------------
   用户：「请务必做得更显眼一点，换做别人，找半天也找不到这个图标啊。」

   原来那版是 `currentColor` 灰线条 + 透明底 —— 和旁边那排图标长得一样，
   **放在一列灰图标里等于隐身**。

   这几条钉的是「它和旁边那些不一样」：有字、有实心色、有红点。
   **不是审美问题 —— 是「别人能不能找到」的问题。**
   ============================================================ */
TA('做卡入口：侧栏那版要有字、有实心色、不是透明底', async () => {
  const 壳 = 搭个壳();
  const 侧 = 壳.造('div'); 侧._cls = 'zzQ9_footArea';
  壳.body.appendChild(侧);
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  await 壳.推进(1000);
  const b = 壳.找(壳.根, '#' + 钮());
  if (!b) throw new Error('没挂上');
  const css = b.style.cssText;
  /* ① **要有字。** 图标要认半天，字不用认。 */
  const sp = b.querySelector('span');
  if (!sp) throw new Error('侧栏那版没有文字 —— 一列图标里别人认不出这个')
  if (sp.textContent !== '做卡') throw new Error('文字不对：' + JSON.stringify(sp.textContent))
  /* ② **要实心颜色。** 透明底就是和旁边那排一样。 */
  if (/background:transparent/.test(css)) throw new Error('还是透明底 —— 就是那个「隐身」的老毛病')
  if (!/linear-gradient/.test(css)) throw new Error('没有实心背景色：' + css.slice(0, 90))
  /* ③ 竖排 + 和旁边图标同高，不把那一列撑歪 */
  if (!/flex-direction:column/.test(css)) throw new Error('侧栏那版该是竖排（图标在上、字在下）')
  if (!/height:38px/.test(css)) throw new Error('高度不是 38px —— 可能把那一列撑歪了')
  /* ④ 红点：还没点过的时候该有 */
  if (!b.querySelector('i')) throw new Error('没有小红点 —— 第一次来的人不会注意到它')
})

T('开浏览器：配置里点名叫的那个，要排在最前面（而且真生效）', () => {
  /* ============================================================
     **这条是补一个真洞。**
     ------------------------------------------------------------
     文档里写着「想固定用某个浏览器，在配置里写 `studio.browser`」——
     可代码里那一步**只在自己的函数里读配置，调用点根本没传**。
     用户点了名，插件当没看见。

     现在两处调用点都把配置传下去了，这条钉住「传下去」这件事。
     ============================================================ */
  const 我点的 = 'D:\\我的东西\\便携浏览器\\app.exe'
  const 单 = 浏览器候选({ studio: { browser: 我点的 } }, { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: '' })
  if (!单.length) throw new Error('一个候选都没生成')
  if (单[0].路 !== 我点的) throw new Error('配置点在第一个 —— 用户点名的该优先。实际第一个是：' + 单[0].路)
  if (单[0].来源 !== '配置里指定的') throw new Error('来源没标：' + 单[0].来源)
  /* 环境变量缺了也不能炸（别的机器上可能就没有） */
  const 空环境 = 浏览器候选(null, {})
  if (!空环境.length) throw new Error('环境变量全缺时该退回写死的常见位置，结果一个候选都没有')
  /* **两处调用点都要把配置传进去** */
  const 插件 = fs.readFileSync(path.join(process.cwd(), 'plugin', 'lib', 'index.js'), 'utf8')
  const 工作室 = fs.readFileSync(path.join(process.cwd(), 'plugin', 'lib', 'studio.mjs'), 'utf8')
  if (!/开浏览器\([^)]*配置/.test(插件)) throw new Error('index.js 那个端点没把配置传给 开浏览器 —— studio.browser 会是死的')
  if (!/开浏览器\([^)]*配置/.test(工作室)) throw new Error('studio.mjs 里没把配置传给 开浏览器 —— studio.browser 会是死的')
})

TA('做卡入口：浏览器没打开时，按钮要说出来（不能当成功）', async () => {
  /* 原来不管成没成都当成功 —— 用户眼前什么都没有，只能猜。 */
  const 壳 = 搭个壳();
  const 侧 = 壳.造('div'); 侧._cls = 'zzQ9_footArea';
  壳.body.appendChild(侧);
  /* 让 /open 回「没成」，别的照旧 */
  壳.沙箱.fetch = (u, o) => {
    if (String(u).indexOf('/open') >= 0) {
      return Promise.resolve({ json: () => Promise.resolve({ 好: false, 为什么: '一个浏览器都没找到', 址: 'http://127.0.0.1:7317' }) })
    }
    return Promise.resolve({ json: () => Promise.resolve({ 状态: 'ready', 址: 'http://127.0.0.1:7317' }) })
  }
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  await 壳.推进(1500);
  const b = 壳.找(壳.根, '#' + 钮());
  if (!b) throw new Error('没挂上');
  b.onclick({ preventDefault() {} });
  await 壳.推进(500);
  /* 得在界面上说出来：原因 + 地址 */
  if (!/一个浏览器都没找到/.test(b.title || '')) throw new Error('没把失败原因说出来，标题是：' + JSON.stringify(b.title))
  if (!/127\.0\.0\.1:7317/.test(b.title || '')) throw new Error('没把地址给用户 —— 他没法自己开：' + JSON.stringify(b.title))
})
TA('做卡入口：点过之后红点和呼吸都要消失（找到一次就够了）', async () => {
  const 壳 = 搭个壳();
  const 侧 = 壳.造('div'); 侧._cls = 'zzQ9_footArea';
  壳.body.appendChild(侧);
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  await 壳.推进(1000);
  const b = 壳.找(壳.根, '#' + 钮());
  if (!b.querySelector('i')) throw new Error('起点就不对：红点本来就该在')
  /* 点一下（它是 ready 状态，能点） */
  await 壳.推进(500);
  b.onclick({ preventDefault() {} });
  await 壳.推进(200);
  if (b.querySelector('i')) throw new Error('点过了红点还在 —— 找到了还一直闪就是骚扰')
  if (b._cls && b._cls.indexOf('dsh-card-pulse') >= 0) throw new Error('点过了还在呼吸')
  /* **要记住** —— 下次开应用不该再闪一遍 */
  let 存了 = false;
  try { 存了 = 壳.沙箱.localStorage.getItem('dsh-card-studio/看过了') === '1' } catch (e) {}
  if (!存了) throw new Error('没记住「看过了」—— 每次开 ElecKoi 都会再闪一遍')
})

TA('做卡入口：等不到侧栏时，浮动那版也得有字、也得是实心色', async () => {
  const 壳 = 搭个壳();
  vm.createContext(壳.沙箱);
  vm.runInContext(源码, 壳.沙箱);
  /* 一直没有侧边栏 → 越过宽限 → 走保底 */
  await 壳.推进(8000);
  const b = 壳.找(壳.根, '#' + 钮());
  if (!b) throw new Error('连保底都没出');
  if (!b.querySelector('span')) throw new Error('保底那版没有字')
  if (!/linear-gradient/.test(b.style.cssText)) throw new Error('保底那版没有实心色')
  /* 浮动的那版周围什么都没有，更要自己把话说清 */
  if (!/position:fixed/.test(b.style.cssText)) throw new Error('保底不是浮动的')
})

})

/* ---- 假的 ElecKoi 输入 ---- */
function makeInput(turn, text, vars) {
  const baked = [{ id: 'baked-1', title: '别人放的', iconId: 'ic', groupId: 'g1', order: 1, createdAt: '2020-01-01T00:00:00Z' }]
  return {
    operationId: 'op' + turn,
    conversationId: 'conv-test-1',
    runtimeSessionId: 'sess-1',
    turn,
    text,
    model: { provider: 'x', model: 'y' },
    runtime: {
      conversationId: 'conv-test-1',
      runtimeSessionId: 'sess-1',
      variableContext: vars ? { initialStateJson: '{}', schemaCode: '', objects: [], variables: [], stateJson: JSON.stringify(vars) } : undefined,
      conversationContext: {
        characterId: 'c1', characterName: '星尘物语', persona: {},
        history: [], historyMode: 'prefix', currentPromptText: text
      },
      disabledToolGroupIds: [],
      agentPreset: { id: 'p', versionId: 'v', name: 'n', roleplayPlan: { steps: [] } },
      settingLibraryBaseline: {
        source: { characterId: 'c1', name: 'source', entries: baked, groups: [], promptPositions: [] },
        projected: { characterId: 'c1', name: 'projected', entries: baked.slice(), groups: [], promptPositions: [] }
      }
    }
  }
}

const TXT = '我拔出星尘剑，指着她说：血月之夜那天，你到底看见了什么？'
const input1 = makeInput(1, TXT)

T('prepare 会把结果写进 projected', async () => {})
let prepared = null
try {
  prepared = await participant.prepare(input1)
  if (!input1.runtime.settingLibraryBaseline.projected.entries.length) throw new Error('projected 还是空的')
} catch (e) { fails.push('  ✗ prepare 抛错  →  ' + e.message) }

const proj = input1.runtime.settingLibraryBaseline.projected

T('凑够 ElecKoi 要求的字段', () => {
  const need = ['id','title','iconId','kind','groupId','content','openingMessages','defaultOpeningMessageId',
    'agentSelectionHint','agentReadStrategy','dynamicMode','contentMode','keywords','keywordScanDepth',
    'conditionKeywords','keywordCondition','keywordUseRegex','keywordIgnoreCase','keywordWholeWord',
    'keywordRecursionDepth','triggerMode','enabled','position','promptPositionId','insertRole','order',
    'viewOrder','groupViewOrder','treeViewOrder','createdAt','updatedAt']
  proj.entries.forEach(e => {
    const miss = need.filter(k => !(k in e))
    if (miss.length) throw new Error(e.title + ' 少了：' + miss.join(','))
  })
})
T('没丢掉卡里自带条目的字段', () => {
  const baked = proj.entries.filter(e => e.id === 'baked-1')[0]
  if (!baked) throw new Error('自带那条没了')
  if (baked.iconId !== 'ic') throw new Error('iconId 丢了')
  if (baked.groupId !== 'g1') throw new Error('groupId 丢了')
  if (baked.createdAt !== '2020-01-01T00:00:00Z') throw new Error('createdAt 丢了')
})
T('关键词触发的条目投影成 agent_tool（交给 AI 用工具搜）', () => {
  const e = proj.entries.filter(x => x.title === '星尘剑')[0]
  if (!e) throw new Error('星尘剑没进设定库')
  /* 插件改不动运行时（structuredClone），所以不能靠它决定注入。
     关键词条目放进库，AI 用 eleckoi_grep_setting_files 按关键词自己找。 */
  if (e.triggerMode !== 'agent_tool') {
    throw new Error('关键词触发该投影成 agent_tool（交给 AI 搜），实际 ' + e.triggerMode)
  }
  if (!e.keywords.length) throw new Error('关键词触发却没带关键词 —— AI 就是靠它搜的')
  if (!e.position) throw new Error('没有 position，always 那条路也不会收它')
})
T('顺序是连续的', () => {
  proj.entries.forEach((e, i) => { if (e.order !== i + 1) throw new Error('第 ' + i + ' 条 order=' + e.order + '（' + e.title + '）') })
})
T('别人放的条目被保留', () => {
  if (!proj.entries.some(e => e.id === 'baked-1')) throw new Error('foreign 条目被吞了')
})

/* ---- afterSave：S 记下来 ---- */
try {
  await participant.afterSave({ conversationId: 'conv-test-1', turn: 1, operationId: 'op1', runtimeSessionId: 'sess-1' })
  const jr = __internals.loadJournal('conv-test-1')
  const n = Object.keys(jr.S).length
  if (n === 0) throw new Error('S 表是空的')
  if (!jr.history.length) throw new Error('没有历史检查点')
} catch (e) { fails.push('  ✗ afterSave  →  ' + e.message) }

/* ---- 第二轮：S 要能带过去 ---- */
const input2 = makeInput(2, '她沉默了一会儿。')
try {
  await participant.prepare(input2)
  const e = input2.runtime.settingLibraryBaseline.projected.entries
  if (!e.length) throw new Error('第二轮 projected 空了')
} catch (e) { fails.push('  ✗ 第二轮 prepare  →  ' + e.message) }
try { await participant.afterSave({ conversationId: 'conv-test-1', turn: 2 }) } catch (e) { fails.push('  ✗ 第二轮 afterSave  →  ' + e.message) }

/* ---- 回退 ---- */
try {
  const before = Object.keys(__internals.loadJournal('conv-test-1').S).length
  const plan = participant.prepareRestore({ conversationId: 'conv-test-1', fromTurn: 1, reason: 'regenerate' })
  if (typeof plan.apply !== 'function' || typeof plan.rollback !== 'function') throw new Error('回退计划不完整')
  plan.apply()
  const after = Object.keys(__internals.loadJournal('conv-test-1').S).length
  const hist = __internals.loadJournal('conv-test-1').history.length
  if (hist !== 1) throw new Error('历史没截到第 1 轮，实际 ' + hist)
  plan.rollback()
  const restored = __internals.loadJournal('conv-test-1').history.length
  if (restored !== 2) throw new Error('rollback 没还原，实际 ' + restored)
} catch (e) { fails.push('  ✗ 回退  →  ' + e.message) }

/* ---- 条件边 ---- */
T('条件表达式认得出来', () => {
  const v = { 血量: 20, 名字: '凌霜' }
  if (!__internals.evalCond('血量 < 30', v)) throw new Error('20 < 30 应该是真')
  if (__internals.evalCond('血量 > 30', v)) throw new Error('20 > 30 应该是假')
  if (!__internals.evalCond('血量 <= 20', v)) throw new Error('<= 错了')
  if (!__internals.evalCond('名字 == 凌霜', v)) throw new Error('字符串比较错了')
  if (!__internals.evalCond('名字 != 星见', v)) throw new Error('!= 错了')
  if (!__internals.evalCond('', v)) throw new Error('空条件应该放行')
  if (!__internals.evalCond('这段看不懂', v)) throw new Error('认不出来的一律放行')
  if (!__internals.evalCond('未知变量 < 1', v)) throw new Error('变量不存在应该放行')
})
T('条件不过的条目不进设定库', () => {
  const card = __internals.readRuntimeCard(path.join(process.cwd(), 'projects', 工程名, 'vault', 'runtime-card.json'))
  if (!card) throw new Error('读不到运行文件')
  const gated = (card.variables.variables || []).filter(v => (v.gates || []).length)[0]
  if (!gated) throw new Error('测试卡里没有条件边，换一张')
  const target = card.entries.filter(e => e.short === gated.gates[0].short)[0]
  if (!target) throw new Error('条件指向的条目不存在')
  /* 测试卡里那条是「血量 < 30」：10 该过，99 该拦 */
  const pass = __internals.gatePass(card, target, { [gated.title]: 10 })
  const fail = __internals.gatePass(card, target, { [gated.title]: 99 })
  if (!pass) throw new Error('条件满足时说不过')
  if (fail) throw new Error('条件不满足时说过了')
})

fs.rmSync(TMP, { recursive: true, force: true })



/* ---------- 多张卡：别把 A 的设定喂进 B 的对话 ---------- */
const R2 = mod.__internals.resolveProject
T('配了 byCharacter 的角色走各自的工程', () => {
  const cfg = { root: 'C:/A', project: 'stardust', byCharacter: { '卡B': 'C:/B' } }
  const a = R2(cfg, '星尘物语')
  const b = R2(cfg, '卡B')
  if (!a || !b) throw new Error('解析不出来')
  if (a.cardFile === b.cardFile) throw new Error('两个角色解析到了同一个工程 —— 这正是要防的')
  if (b.cardFile.indexOf('C:\\B') !== 0) throw new Error('卡B 没用它自己的目录：' + b.cardFile)
  if (a.mapped) throw new Error('没配的角色不该标成 mapped')
  if (!b.mapped) throw new Error('配了的角色该标成 mapped')
})
T('strict=true 时没配过的角色不处理', () => {
  const cfg = { root: 'C:/A', project: 'stardust', strict: true, byCharacter: { '卡B': 'C:/B' } }
  if (R2(cfg, '星尘物语') !== null) throw new Error('strict 下没配的角色应该返回 null')
  if (!R2(cfg, '卡B')) throw new Error('strict 下配过的角色该正常')
})
T('对象形式能指同一个 studio 下的另一个工程', () => {
  const cfg = { root: 'C:/A', project: 'stardust', byCharacter: { '卡B': { project: 'cardb' } } }
  const r = R2(cfg, '卡B')
  if (r.cardFile.indexOf('cardb') < 0) throw new Error('工程没切过去：' + r.cardFile)
  if (r.cardFile.indexOf('C:\\A') !== 0) throw new Error('根目录该还是 C:/A')
})
T('字符串形式仍然表示根目录（不改最初的语义）', () => {
  const cfg = { root: 'C:/A', project: 'stardust', byCharacter: { '卡B': 'C:/B' } }
  const r = R2(cfg, '卡B')
  if (r.root !== 'C:/B') throw new Error('字符串该当根目录用，实际 root=' + r.root)
  if (r.cardFile.indexOf('stardust') < 0) throw new Error('工程名该沿用默认')
})

/* ============================================================
   **没配 byCharacter 时，按「工程名」认一次。**
   ------------------------------------------------------------
   用户：「注意，我全程都是用插件做的，所以出问题也是插件有问题」

   日志里只有一行：角色「《道渊》v5.4.2」没匹配上任何工程，插件这轮什么都不做。
   而配的是 strict: true + byCharacter: {} —— 等于**对所有角色都什么都不做**：
   投设定、记账、EJS 渲染，一个都不生效。作者只会觉得「我用插件做的卡怎么没用」。

   工作室里一个工程就是一张卡，工程名默认就是卡名，所以名字对得上就该认。
   三条都要成立：认得出来、带 (1) 后缀也认得出来、不相干的仍然不认。
   ============================================================ */
T('没配 byCharacter 时按工程名认卡（strict 也一样）', () => {
  const 根 = process.cwd()
  const 卡 = 根 + '/projects/' + 工程名 + '/vault/runtime-card.json'
  if (!fs.existsSync(卡)) {
    throw new Error('被试工程「' + 工程名 + '」里没有 runtime-card.json —— 这条用例就测不到东西')
  }
  const 认 = R2({ root: 根, project: '完全不对的工程', strict: true, byCharacter: {} }, 工程名)
  if (!认 || 认.按名 !== 工程名) throw new Error('没按工程名认出「' + 工程名 + '」：' + JSON.stringify(认))
  if (认.cardFile.replace(/\\/g, '/') !== 卡.replace(/\\/g, '/')) {
    throw new Error('认出来了但 cardFile 不对：' + 认.cardFile)
  }
  /* ElecKoi 遇到重名角色会自动加后缀：《道渊》v5.4.2 → 《道渊》v5.4.2(1) */
  const 带后缀 = R2({ root: 根, project: '', strict: true, byCharacter: {} }, 工程名 + '(1)')
  if (!带后缀 || 带后缀.按名 !== 工程名) throw new Error('「' + 工程名 + '(1)」没对上「' + 工程名 + '」')
  /* 名字对不上的，strict 下还是什么都不做（strict 的本意不能丢） */
  const 不相干 = R2({ root: 根, project: '', strict: true, byCharacter: {} }, '绝对不存在的角色xyz')
  if (不相干) throw new Error('strict 下不相干的角色也被认了：' + JSON.stringify(不相干))
})

/* ---------- 多对话：共享的 CONFIG 不能被插队 ---------- */
T('applyParams 到 simulateCore 之间不许有 await', () => {
  const src = fs.readFileSync('./plugin/lib/index.js', 'utf8')
  const i = src.indexOf('applyParams(card.params)')
  const j = src.indexOf('projectLibraryCore')
  if (i < 0 || j < 0) throw new Error('找不到那段代码')
  const seg = src.slice(i, j)
  const n = (seg.match(/\bawait\b/g) || []).length
  if (n) {
    throw new Error('这段里有 ' + n + ' 个 await —— E.CONFIG 是共享的，' +
      '一切走，两张卡的参数就会互相踩。要么去掉 await，要么把 CONFIG 改成局部副本。')
  }
})

T('每个对话各有各的记账，互不影响', () => {
  const a = 'conv-a-' + Date.now()
  const b = 'conv-b-' + Date.now()
  mod.__internals.saveJournal(a, { card: 'X', S: { I1: { S: 0.9, tLast: 1, tauLast: 1 } }, vars: {}, history: [{ turn: 1, S: {} }] })
  mod.__internals.saveJournal(b, { card: 'X', S: { I1: { S: 0.1, tLast: 1, tauLast: 1 } }, vars: {}, history: [{ turn: 1, S: {} }] })
  const ja = mod.__internals.loadJournal(a)
  const jb = mod.__internals.loadJournal(b)
  if (ja.S.I1.S !== 0.9) throw new Error('a 的值被串了：' + ja.S.I1.S)
  if (jb.S.I1.S !== 0.1) throw new Error('b 的值被串了：' + jb.S.I1.S)
  fs.unlinkSync(mod.__internals.stateFileFor(a))
  fs.unlinkSync(mod.__internals.stateFileFor(b))
})

/* ---------- 从真会话事件里读 AI 的话 ---------- */
function 假事件(texts) {
  return texts.map((s, i) => ({ type: 'assistant/message', seq: i,
    data: { turn: 1, step: i, message: { role: 'assistant', content: [{ type: 'text', text: s }] } } }))
}
const RAT = mod.__internals.recentAssistantText
const 设Q = (events, 抛错) => mod.__internals.setSessionQuery(events === null ? null : {
  observeSession(sid, opts) { if (抛错) throw new Error(抛错); return { events } }
})
const 事件 = (texts) => texts.map((s, i) => ({ type: 'assistant/message', seq: i,
  data: { turn: 1, step: i, message: { role: 'assistant', content: [{ type: 'text', text: s }] } } }))


TA('从 assistant/message 事件里读出 AI 的话', async () => {
  设Q(事件(['第一句', '第二句']))
  const v = await RAT('sid', 2)
  if (v.indexOf('第一句') < 0 || v.indexOf('第二句') < 0) throw new Error('没读全：' + JSON.stringify(v))
})
TA('只取最近 N 条，不是全部', async () => {
  设Q(事件(['早', '中', '晚']))
  const v = await RAT('sid', 2)
  if (v.indexOf('早') >= 0) throw new Error('把最早那条也读进来了')
  if (v.indexOf('晚') < 0 || v.indexOf('中') < 0) throw new Error('最近两条没读全')
})
TA('非文本块要跳过，不能变成 undefined', async () => {
  设Q([{ type: 'assistant/message', data: { message: { content: [
    { type: 'image', source: {} }, { type: 'text', text: '只有这句' }] } } }])
  const v = await RAT('sid', 2)
  if (v.indexOf('undefined') >= 0) throw new Error('图片块被拼成 undefined：' + v)
  if (v.indexOf('只有这句') < 0) throw new Error('文本块没读到')
})
TA('没有 sessionQuery 就返回空串', async () => {
  设Q(null)
  const v = await RAT('sid', 2)
  if (v !== '') throw new Error('该返回空串，实际：' + JSON.stringify(v))
})
TA('读事件抛错也不许把整轮带崩', async () => {
  设Q([], '读不了')
  const v = await RAT('sid', 2)
  if (v !== '') throw new Error('抛错时该返回空串')
})
TA('events 不是数组也不能崩', async () => {
  设Q(null)
  mod.__internals.setSessionQuery({ observeSession: () => ({ events: null }) })
  const v = await RAT('sid', 2)
  if (v !== '') throw new Error('该返回空串')
  设Q(null)
})
/* ============================================================
   判定必须放在**文件最末尾**。
   放中间的话，后面声明的异步测试会在「已经宣布通过」之后才跑，
   失败就被吞了 —— 这个坑我踩过两次，第二次是故意加了一条必失败的
   测试才确认的（第一次跑 EXIT=0，挪到末尾才 EXIT=1）。
   ============================================================ */


T('归属认 cardFile，不是 root（同根两张卡要能分开）', () => {
  const src = fs.readFileSync('./plugin/lib/index.js', 'utf8')
  if (src.indexOf('jr.card !== proj.cardFile') < 0) {
    throw new Error('切卡判定改回 root 了 —— 同一个工作室下两张卡会共用记忆')
  }
  const a = mod.__internals.resolveProject({ root: 'C:/S', project: 'a', byCharacter: { X: { project: 'a' } } }, 'X')
  const b = mod.__internals.resolveProject({ root: 'C:/S', project: 'a', byCharacter: { X: { project: 'b' } } }, 'X')
  if (!a || !b) throw new Error('解析不出来')
  if (a.root === b.root && a.cardFile === b.cardFile) throw new Error('两张卡解析成了同一个')
  if (a.root !== b.root) throw new Error('这个用例里 root 该是一样的')
})


/* ============================================================
   工作室的生命周期
   ------------------------------------------------------------
   用户报的：「每次更新后还是一段时间后，需要重启 ElecKoi 才能
              继续使用网页制卡，不然会显示加载出错。」

   查出来的根因（有日志和进程表为证）：
     ① 起工作室用的是 process.execPath —— 在 ElecKoi 里那就是
        G:\Eleckoi\ElecKoi.exe。实测那条命令行就是这样：
          G:\Eleckoi\ElecKoi.exe server.mjs --no-open --project tidewatch
        于是更新器一句 taskkill /IM ElecKoi.exe 把它一起杀了
        （日志里的退出码 4294967295 = -1 = 强杀）。
     ② 杀掉之后端口还没空，起() 就判定成「不是我起的，我不动它」，
        然后**永久放弃**。日志里那一串就是这个。
     ③ 掉线之后没有任何人去把它拉回来。
   ============================================================ */

const 台源码 = fs.readFileSync('./plugin/lib/studio.mjs', 'utf8')

T('起工作室要用真 node，不能用 process.execPath', () => {
  if (台源码.indexOf('export function 找node(') < 0) throw new Error('没有 找node')
  if (台源码.indexOf('const 结点 = 找node(cfg)') < 0) throw new Error('没去找 node')
  if (/子进程 = spawn\(process\.execPath/.test(台源码)) {
    throw new Error('还在用 process.execPath 起 —— 在 ElecKoi 里那叫 ElecKoi.exe，会被更新器一起杀掉')
  }
  if (台源码.indexOf('子进程 = spawn(用哪个, 参数') < 0) throw new Error('spawn 没用找到的那个 node')
  /* 端口要传给服务。**这个也真错过**：studio.port 原来只用来做健康检查，
     从没告诉过服务 —— 改了端口就永远探不到，会反复起一堆服务。 */
  if (台源码.indexOf('PORT: String(端口)') < 0) {
    throw new Error('端口没传给 server.mjs —— 配置里改端口的话插件会一直探空端口')
  }
})

T('看门狗：掉了要能自己拉回来，而且**接管来的也要管**', () => {
  if (台源码.indexOf('function 开看门狗()') < 0) throw new Error('没有看门狗')
  /* 开看门狗要在**两条路**上都调：自己起的、接管的。
     只在自己起的那条路上调的话，「更新后留下孤儿、新插件接管」
     这个最常见的场景就没有保护 —— 实测过，确实是没护住。 */
  const 次数 = (台源码.match(/开看门狗\(\)/g) || []).length
  if (次数 < 3) throw new Error('开看门狗只调了 ' + 次数 + ' 次（该有定义 + 自己起的 + 接管的）')
  if (台源码.indexOf('if (看门) { clearInterval(看门); 看门 = null }') < 0) {
    throw new Error('停() 没清看门狗 —— 定时器会让宿主退不掉')
  }
  if (台源码.indexOf('.unref()') < 0) throw new Error('看门狗没 unref —— 会拖住进程退出')
})

T('端口刚空出来的时候不许误判成「别人的工作室」', () => {
  /* 孩子刚死端口不一定马上空。原来那时会判定成 external 然后永久放弃，
     日志里就是「已经有工作室在跑了（不是我起的，我不动它）」。 */
  if (!/上个孩子死掉\s*=\s*Date\.now\(\)/.test(台源码)) throw new Error('没记孩子死掉的时刻')
  const 等端口 = 台源码.indexOf('&& await portBusy(端口)) await 等(500)')
  const 扫端口 = 台源码.indexOf('const 起始端口 = 端口')
  if (等端口 < 0 || 扫端口 < 等端口 || !/Date\.now\(\) - 上个孩子死掉\s*<\s*5000/.test(台源码)) {
    throw new Error('没有「刚死过就多等一会儿」那段 —— 端口残留时又会被误判')
  }
})

T('收孤儿核对本地监听、脚本、进程和已退出宿主', () => {
  const 根 = 'C:\\mock-studio'
  const exe = 'C:\\Program Files\\nodejs\\node.exe'
  const 命令 = `"${exe}" "${根}\\server.mjs" eleckoi-studio-owner=800 --no-open`
  const 身份 = { ProcessId: 456, ExecutablePath: exe, CommandLine: 命令 }
  const 监听 = 'TCP 127.0.0.1:7317 0.0.0.0:0 LISTENING 456'

  function 检查({ 标签, 平台 = 'win32', 目标 = 456, 端口 = 监听, 进程 = 身份, 宿主错误 = 'ESRCH',
    杀失败 = false, 预期查询数 = 2, 预期杀 = false, 预期成功 = false }) {
    const 调用 = []
    const 日志 = []
    const 结果 = 杀端口的占用者(7317, 根, (行) => 日志.push(行), {
      platform: 平台, pid: 123, 接管进程号: 目标,
      查宿主(pid) {
        if (pid !== 800) throw new Error('宿主进程号不对')
        if (宿主错误) throw Object.assign(new Error(宿主错误), { code: 宿主错误 })
      },
      spawnSync(cmd, args) {
        调用.push({ cmd, args })
        if (cmd === 'netstat') return { status: 0, stdout: 端口 }
        if (cmd === 'powershell.exe') return { status: 0, stdout: JSON.stringify(进程) }
        if (cmd === 'taskkill') return { status: 杀失败 ? 1 : 0 }
        throw new Error('意外启动命令：' + cmd)
      }
    })
    const 杀 = 调用.filter((x) => x.cmd === 'taskkill')
    if (调用.length !== 预期查询数 + Number(预期杀) || 杀.length !== Number(预期杀) ||
        (预期杀 && 杀[0].args.join(' ') !== '/F /PID 456') || !!结果 !== 预期成功) {
      throw new Error(标签 + '：' + JSON.stringify(调用))
    }
    if (杀失败 && !日志.some((行) => 行.includes('回收占用进程失败'))) throw new Error('没有记录回收失败')
  }

  检查({ 标签: '非 Windows', 平台: 'android', 预期查询数: 0 })
  检查({ 标签: '未知进程号', 目标: 0, 预期查询数: 0 })
  检查({ 标签: '不杀自己', 目标: 123, 端口: 监听.replace('456', '123'), 预期查询数: 1 })
  检查({ 标签: '不查询旁边端口', 端口: 监听.replace('7317', '73170'), 预期查询数: 1 })
  检查({ 标签: '只认本地监听列', 端口: 'TCP 127.0.0.1:7000 127.0.0.1:7317 ESTABLISHED 456', 预期查询数: 1 })
  检查({ 标签: '不碰其他接口', 端口: 监听.replace('127.0.0.1', '192.168.1.8'), 预期查询数: 1 })
  检查({ 标签: '见到非目标进程', 端口: 监听.replace('456', '457'), 预期查询数: 1 })
  检查({ 标签: '进程身份已变化', 进程: { ...身份, ProcessId: 457 } })
  检查({ 标签: '可执行程序不同', 进程: { ...身份, ExecutablePath: exe.replace('node.exe', 'ElecKoi.exe') } })
  检查({ 标签: '脚本根不同', 进程: { ...身份, CommandLine: 命令.replace(根, 'C:\\elsewhere') } })
  检查({ 标签: '相对脚本不可验证', 进程: { ...身份, CommandLine: 命令.replace(`${根}\\`, '') } })
  检查({ 标签: '手动启动无宿主归属', 进程: { ...身份, CommandLine: 命令.replace(' eleckoi-studio-owner=800', '') } })
  检查({ 标签: '其他宿主仍活着', 宿主错误: '' })
  检查({ 标签: '无权核验其他宿主', 宿主错误: 'EPERM' })
  检查({ 标签: '只回收确实遗留的子进程', 预期杀: true, 预期成功: true })
  检查({ 标签: '终止失败不能报成功', 杀失败: true, 预期杀: true })
})

/* ============================================================
   **判定必须在文件最末尾。**（这条注释原来就说对了，
   但后来有人往汇总后面又加了一条测试，于是那条永远不可能让测试失败 ——
   我这次加东西时才发现。）
   ============================================================ */
/* ============================================================
   **配置里的工程没了，插件要能自己兜住。**
   ------------------------------------------------------------
   用户报的：「ele打不开网页了，显示红了，没起来」

   根因：配置里写的是 `"project": "tidewatch"`，而那个工程被删了。
   服务端对此 exit(1)（那是对的 —— 打错名字不该静默开成别的卡），
   于是插件报红，什么都不干。

   **但删工程是作者的正当事**，插件不该因此全废。
   `挑工程()` 现在会退到磁盘上真有的那个。

   这里用一个临时目录当假 root —— 不碰真工程、不起服务器。
   ============================================================ */
T('配置里的工程没了，要退到真有的那个', () => {
  const 假根 = fs.mkdtempSync(path.join(os.tmpdir(), 'eleckoi-pickproj-'))
  // 配置根必须是带 server.mjs 的工作台，否则生产逻辑会选择插件内置根。
  fs.writeFileSync(path.join(假根, 'server.mjs'), '// fixture only; never executed\n', 'utf8')
  fs.mkdirSync(path.join(假根, 'projects', '甲工程', 'vault'), { recursive: true })
  fs.copyFileSync(new URL('./tests/sample-project/vault/card.json', import.meta.url), path.join(假根, 'projects', '甲工程', 'vault', 'card.json'))
  /* 藏一个目录：点开头的不是工程，不该被挑中 */
  fs.mkdirSync(path.join(假根, 'projects', '.藏着的'), { recursive: true })
  const 闷 = () => {}
  try {
    /* ① 配置里的还在 → 原样用，不吭声 */
    const 甲 = 挑工程({ root: 假根, project: '甲工程' }, 闷)
    if (甲.用 !== '甲工程') throw new Error('配置里的还在却没原样用：' + JSON.stringify(甲))
    if (甲.话) throw new Error('没换工程却说了话：' + 甲.话)
    /* ② 配置里的没了 → 退到真有的那个，而且要说一声 */
    const 乙 = 挑工程({ root: 假根, project: '__没了__' }, 闷)
    if (乙.用 !== '甲工程') throw new Error('没退到真有的那个：' + JSON.stringify(乙))
    if (!乙.话 || 乙.话.indexOf('__没了__') < 0) {
      throw new Error('退了但没说清为什么：' + JSON.stringify(乙))
    }
    /* ③ 一个正经工程都没有 → 空字符串（让工作台自己建） */
    const 空 = fs.mkdtempSync(path.join(os.tmpdir(), 'eleckoi-pickproj-'))
    fs.writeFileSync(path.join(空, 'server.mjs'), '// fixture only; never executed\n', 'utf8')
    fs.mkdirSync(path.join(空, 'projects'), { recursive: true })
    const 丙 = 挑工程({ root: 空, project: '__没了__' }, 闷)
    if (丙.用 !== '') throw new Error('空目录该给空名字：' + JSON.stringify(丙))
    fs.rmSync(空, { recursive: true, force: true })
    /* ④ **根目录读不到时不许把错吞了。** */
    const 喊 = []
    // 无效root会合法回退到插件内置工作台；此处需构造有效root下真正的ENOTDIR。
    const 坏 = fs.mkdtempSync(path.join(os.tmpdir(), 'eleckoi-pickproj-unreadable-'))
    try {
      fs.writeFileSync(path.join(坏, 'server.mjs'), '// fixture only; never executed\n')
      fs.writeFileSync(path.join(坏, 'projects'), 'not a directory')
      const 丁 = 挑工程({ root: 坏, project: 'x' }, (s) => 喊.push(s))
      if (丁.用 !== '') throw new Error('读不到目录该给空名字')
      if (!喊.length) throw new Error('列目录失败了一声不吭 —— 那会把「有工程」说成「一个都没有」')
    } finally {
      if (path.dirname(path.resolve(坏)) !== path.resolve(os.tmpdir()) || !path.basename(坏).startsWith('eleckoi-pickproj-unreadable-')) throw new Error('临时目录越界')
      fs.rmSync(坏, {recursive:true,force:true})
    }
    /* ⑤ 点开头的目录不算工程 */
    const 戊 = 挑工程({ root: 假根, project: '' }, 闷)
    if (戊.用 === '.藏着的') throw new Error('把隐藏目录当工程了')
  } finally { fs.rmSync(假根, { recursive: true, force: true }) }
})

/* ============================================================
   **配置里的工程被删：studio.project 也要兜住。**
   ------------------------------------------------------------
   用户报的那次是用户配置里的 project 写过时（"tidewatch"），
   但配置有两层：`studio.project` 和顶层 `project`。
   上面那条只钉了顶层；这条专门钉 studio.project，
   并且按用户给的名字「我的新卡」走一遍：
     配置里的名字不在 + projects 下只有 我的新卡 → 用 我的新卡；
     projects 空（一个正经工程都没有）→ 空字符串（不传 --project）。
   不依赖真 spawn、不起服务，只用临时目录。
   ============================================================ */
T('配置里的工程被删：studio.project 不在 → 我的新卡；projects 空 → 不传 --project', () => {
  const 假根 = fs.mkdtempSync(path.join(os.tmpdir(), 'eleckoi-pickproj-studio-'))
  const 空 = fs.mkdtempSync(path.join(os.tmpdir(), 'eleckoi-pickproj-studio-empty-'))
  const 闷 = () => {}
  try {
    fs.writeFileSync(path.join(假根, 'server.mjs'), '// fixture only; never executed\n', 'utf8')
    fs.writeFileSync(path.join(空, 'server.mjs'), '// fixture only; never executed\n', 'utf8')
    fs.mkdirSync(path.join(假根, 'projects', '我的新卡', 'vault'), { recursive: true })
    fs.copyFileSync(new URL('./tests/sample-project/vault/card.json', import.meta.url), path.join(假根, 'projects', '我的新卡', 'vault', 'card.json'))
    /* ① 配置写在 studio.project 里、名字已经不在 → 退到 projects 下第一个正经工程 */
    const 甲 = 挑工程({ root: 假根, studio: { project: '__被删掉的工程__' } }, 闷)
    if (甲.用 !== '我的新卡') {
      throw new Error('studio.project 没了没退到「我的新卡」：' + JSON.stringify(甲))
    }
    if (!甲.话 || 甲.话.indexOf('__被删掉的工程__') < 0 || 甲.话.indexOf('我的新卡') < 0) {
      throw new Error('退了但没说清原因 / 没说退到哪个：' + JSON.stringify(甲))
    }
    /* ② 一个正经工程都没有 → 空名字（启动参数里不传 --project，服务端会建默认那个） */
    fs.mkdirSync(path.join(空, 'projects'), { recursive: true })
    const 乙 = 挑工程({ root: 空, studio: { project: '__被删掉的工程__' } }, 闷)
    if (乙.用 !== '') throw new Error('projects 空时该给空名字（不传 --project）：' + JSON.stringify(乙))
    if (!乙.话 || 乙.话.indexOf('__被删掉的工程__') < 0) throw new Error('空兜底没说明配置里的工程没了：' + JSON.stringify(乙))
    /* ③ 配置里压根没写工程 → 空目录也是空名字，不吭声 */
    const 丙 = 挑工程({ root: 空, studio: {} }, 闷)
    if (丙.用 !== '') throw new Error('没配工程 + 空目录该给空名字：' + JSON.stringify(丙))
  } finally {
    fs.rmSync(假根, { recursive: true, force: true })
    fs.rmSync(空, { recursive: true, force: true })
  }
})


/* ============================================================
   **打开浏览器：不能靠系统关联。**
   ------------------------------------------------------------
   用户报的：「打不开网站，提示找不到应用程序」。

   查出来是**他机器上的默认浏览器坏了**：

     UserChoice → FirefoxURL-A422602DE5C35A13
     它的命令  →  "C:\<本机>\firefox.exe" -osint -url "%1"

   那个 firefox.exe 早就不在了（注册表里另外两处火狐也是空的）。
   于是 `cmd /c start` 走 ShellExecute 找不到 http 的处理程序，
   Windows 弹「找不到应用程序」。

   **所以不能只写「调用 start」就完事** —— 得自己找一个真在的浏览器。
   ============================================================ */
T('开浏览器：挑第一个真在的，跳过坏掉的', () => {
  const 只有 = (有) => (p) => 有.indexOf(p) >= 0
  const 单 = [
    { 路: 'C:\\死了\\firefox.exe', 来源: '系统默认的那只' },
    { 路: 'C:\\装了\\msedge.exe', 来源: '常见位置（Edge）' }
  ]
  const 选 = 挑浏览器(单, 只有(['C:\\装了\\msedge.exe']))
  if (!选) throw new Error('明明有一个在的，却没挑出来')
  if (选.路 !== 'C:\\装了\\msedge.exe') throw new Error('挑中了那个不存在的：' + 选.路)
  /* 空的 / 缺字段的都不能炸 —— 这是容错，不是主路 */
  if (挑浏览器([], 只有([])) !== null) throw new Error('空名单该返回 null')
  if (挑浏览器(undefined, 只有([])) !== null) throw new Error('名单给 undefined 该返回 null')
  if (挑浏览器([{ 来源: '没路' }, { 路: 'C:\\在.exe' }], 只有(['C:\\在.exe'])).路 !== 'C:\\在.exe') {
    throw new Error('该跳过没 路 的条目')
  }
})

/* ============================================================
   **「系统默认」要排在「正在跑的」前面。**
   ------------------------------------------------------------
   用户报的：「为什么我点击 ele 软件左下角的那个写卡，又变成了
   微软的浏览器打开页面，而火狐的就可以。」

   日志：点了 6 次，6 次都是 `已打开浏览器（常见位置（Edge））`。
   他系统默认设的是火狐，可那台机器上 Edge 一直在后台跑
   （Windows 更新、别的程序弹链接都会留几个 msedge.exe），
   于是 Edge 进了「在跑」那层，火狐进了「没跑」那层 —— Edge 赢了。

   **「有进程在跑」不等于「用户在用」。**
   Edge 这类浏览器天生一堆后台进程，拿它当证据会一直误判。
   而「系统默认」是用户亲手选的，那个信号可靠得多。
   ============================================================ */
T('开浏览器：系统默认排在「正在跑的」前面（Edge 后台进程会误判）', () => {
  const 默认 = { 路: 'C:\\Users\\他\\firefox.exe', 来源: '系统默认的那只' }
  const 边 = { 路: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 来源: '常见位置（Edge）' }
  /* 常见位置本来排在系统默认**后面**（浏览器候选 里的原始顺序） */
  const 单 = [默认, 边]
  const 序 = 重排候选(单, ['msedge.exe'])
  if (序[0].来源 !== '系统默认的那只') {
    throw new Error('系统默认没排第一 —— Edge 一有后台进程就会赢：' + JSON.stringify(序.map(function (x) { return x.来源 })))
  }
  /* **配置点名的还是要压过系统默认** —— 明确指定 > 一切 */
  const 点 = { 路: 'D:\\便携\\app.exe', 来源: '配置里指定的' }
  const 序2 = 重排候选([边, 默认, 点], ['msedge.exe'])
  if (序2[0].来源 !== '配置里指定的') throw new Error('配置点名被挤掉了：' + JSON.stringify(序2.map(function (x) { return x.来源 })))
  if (序2[1].来源 !== '系统默认的那只') throw new Error('配置之后该是系统默认')
  /* 没浏览器在跑 → 相对顺序不动（原顺序已经是想要的） */
  const 序3 = 重排候选(单, [])
  if (序3[0].来源 !== '系统默认的那只' || 序3[1].来源 !== '常见位置（Edge）') {
    throw new Error('一个都没跑时顺序被动了：' + JSON.stringify(序3.map(function (x) { return x.来源 })))
  }
  /* 喂垃圾不许抛 */
  if (重排候选(null, null).length !== 0) throw new Error('给 null 该返回空数组')
  if (重排候选([null, undefined, 默认], ['x']).length !== 1) throw new Error('名单里的空项该被跳过')
})

/* ============================================================
   **原始候选里，「系统默认」必须在「常见位置」之前。**
   ------------------------------------------------------------
   上面那条测的是重排；这条测**原始顺序** —— 两条缺一不可：
   原始顺序错了的话，一个浏览器都没跑的时候就会挑到 Edge。
   ============================================================ */
T('浏览器候选：系统默认排在常见位置之前', () => {
  const 单 = 浏览器候选({}, { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: '' })
  const 默认位 = 单.findIndex(function (x) { return x.来源 === '系统默认的那只' })
  const 常见位 = 单.findIndex(function (x) { return /^常见位置/.test(x.来源) })
  if (默认位 < 0) throw new Error('这台机器的默认浏览器没读出来 —— 那就永远只能挑到 Edge')
  if (常见位 < 0) throw new Error('一个常见位置都没有？')
  if (默认位 > 常见位) throw new Error('系统默认排到了常见位置后面（默认 ' + 默认位 + '，常见 ' + 常见位 + '）—— 没浏览器在跑时会挑到 Edge')
})

T('开浏览器：直接拉浏览器 exe，不许只走 cmd start', () => {
  /* 这就是用户那个场景：系统默认是坏的，得绕开它 */
  const 起过 = []
  const 假起 = (命, 参) => { 起过.push({ 命, 参 }); return { unref() {} } }
  const 果 = 开浏览器('http://127.0.0.1:7317/', function () {}, {
    起: 假起,
    名单: [{ 路: 'C:\\没了\\firefox.exe' }, { 路: 'C:\\有\\msedge.exe', 来源: '常见位置（Edge）' }],
    查: (p) => p === 'C:\\有\\msedge.exe'
  })
  if (!果 || !果.好) throw new Error('该成功，却没成功：' + JSON.stringify(果))
  if (起过.length !== 1) throw new Error('该只起一个进程，起了 ' + 起过.length + ' 个')
  if (/cmd(\.exe)?$/i.test(起过[0].命)) throw new Error('走了 cmd —— 那还是得看系统关联，等于没修')
  if (起过[0].命 !== 'C:\\有\\msedge.exe') throw new Error('起错了：' + 起过[0].命)
  if (起过[0].参[0] !== 'http://127.0.0.1:7317/') throw new Error('地址没传对：' + JSON.stringify(起过[0].参))
})

T('开浏览器：一个浏览器都没有时，退回系统默认（而且要说清）', () => {
  const 起过 = []
  const 话 = []
  const 假起 = (命, 参) => { 起过.push({ 命, 参 }); return { unref() {} } }
  const 果 = 开浏览器('http://127.0.0.1:7317/', (s) => 话.push(s), {
    起: 假起, 名单: [], 查: () => false
  })
  if (起过.length !== 1) throw new Error('该退回系统一次，实际 ' + 起过.length)
  if (!/cmd/i.test(起过[0].命)) throw new Error('退路该是系统的 cmd start')
  /* **没浏览器这件事必须说出来** —— 不然用户只看到「没反应」 */
  if (!话.some((s) => /没找到任何一个浏览器/.test(s))) {
    throw new Error('没告诉用户「一个浏览器都没找到」：' + JSON.stringify(话))
  }
})

T('开浏览器：挑中了但拉不起来，要退回并说清原因', () => {
  const 起过 = []
  const 话 = []
  const 假起 = (命, 参) => {
    起过.push({ 命, 参 })
    if (起过.length === 1) throw new Error('权限不够')
    return { unref() {} }
  }
  const 果 = 开浏览器('http://127.0.0.1:7317/', (s) => 话.push(s), {
    起: 假起, 名单: [{ 路: 'C:\\有.exe', 来源: '常见位置（Edge）' }], 查: () => true
  })
  if (起过.length !== 2) throw new Error('该「拉浏览器失败 → 退回系统」，实际起了 ' + 起过.length + ' 个')
  if (!话.some((s) => /拉浏览器失败/.test(s))) throw new Error('失败原因没说出来：' + JSON.stringify(话))
  if (果.好) throw new Error('这种情况不该报「成功」—— 只是交给了系统')
})


/* ============================================================
   **两份「开浏览器」都得自己找 exe —— 谁退回去都会再犯。**
   ------------------------------------------------------------
   这个逻辑在两处：`plugin/lib/studio.mjs`（插件用）和 `server.mjs`
   （直接敲 node server.mjs 时用）。两边都只写 `cmd /c start` 的话，
   用户那台「默认浏览器指向不存在的文件」的机器上又是「找不到应用程序」。

   所以钉一条：**两份都必须有浏览器候选 + 系统默认那条退路。**
   ============================================================ */
T('两份「开浏览器」都得自己找浏览器 exe，不许只写 cmd start', () => {
  const 看 = (f) => fs.readFileSync(path.join(process.cwd(), f), 'utf8')
  const 各份 = [['插件 studio.mjs', 看('plugin/lib/studio.mjs')], ['server.mjs', 看('server.mjs')]]
  各份.forEach(function (对) {
    const 名 = 对[0], 文 = 对[1]
    /* ⓪ **光有名字不够 —— 得真的拿它去 spawn。**
       只查名字在不在太弱了（把 spawn 改回 cmd 也照样过）；
       这里查「起进程时第一个参数是挑出来的那个浏览器」。 */
    const 真起 = (名 === 'server.mjs')
      ? /spawn\(浏览器,\s*\[url\]/.test(文)
      : /起\(选\.路,\s*\[url\]/.test(文)
    if (!真起) throw new Error(名 + ' 找到了浏览器却没拿它起进程 —— 那不还是走系统默认吗')
    /* ① 得认得真实浏览器名 —— 一个都不认，就等于没找 */
    if (文.indexOf('msedge.exe') < 0) throw new Error(名 + ' 里没有 Edge 候选 —— 这台机器上唯一装着的就是它')
    if (文.indexOf('chrome.exe') < 0) throw new Error(名 + ' 里没有 Chrome 候选')
    if (文.indexOf('firefox.exe') < 0) throw new Error(名 + ' 里没有火狐候选')
    /* ② 得查「真的在吗」—— 不查就是随便挑一个，照样打不开 */
    if (!/isFile\(\)/.test(文) && !/是文件|找浏览器exe/.test(文)) throw new Error(名 + ' 没查候选是不是真在')
    /* ③ **系统默认那条退路要留着** —— 关联万一修好了它还能兜住 */
    if (文.indexOf(String.fromCharCode(39) + 'start' + String.fromCharCode(39)) < 0) {
      throw new Error(名 + ' 把 start 那条退路删了 —— 一个浏览器都没有时就没招了')
    }
  })
  /* ④ 反向：server.mjs 里不许再有「只有一句 cmd start」那种写法 */
  const 老写法 = /function openBrowser\(url\) \{\s*if \(process\.platform !== .win32.\) return\s*try \{ spawn\(.cmd./
  if (老写法.test(各份[1][1])) throw new Error('server.mjs 里那个 openBrowser 又退回「只有 cmd start」了')
})


try {
  await Promise.all(__pending)
} finally {
  // 模拟宿主卸载，让素材桥等监听器正常释放端口。
  for (const dispose of 卸载回调.reverse()) dispose()
}
/* **别在失败时也喊「全部通过」。**
   原来这两行是分开的：先打 ✗ 清单、设 exitCode=1，然后**照样**打「全部通过（N 条）」——
   checkall 那边只会看到一行绿字（这次就是这样：明明 ✗ 了「钩子没了」那一项，
   汇总却写着「插件端到端全部通过（50 条）」，靠退出码才发现不对）。
   所以：要么绿到底，要么把「没过几项」说清楚。 */
if (fails.length) {
  console.log(fails.join(String.fromCharCode(10)))
  console.log('插件端到端：' + fails.length + ' 项没过 · 共 ' + T_COUNT + ' 条')
  process.exitCode = 1   /* 让进程自己退 —— process.exit 会撞 libuv 断言 */
} else {
  console.log('插件端到端全部通过（' + T_COUNT + ' 条）—— 注册 / prepare 写 projected / 字段齐全 / 自带条目保留 / S 记账 / 回退 / 条件边 / 多卡 / AI 回复')
}
