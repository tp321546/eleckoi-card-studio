/* ============================================================
   酒馆前端兼容层 · 塞进卡片的 <script> 里
   ------------------------------------------------------------
   **为什么需要它：**

   酒馆那些「重前端」卡（状态栏、手机界面、抽卡机…）的 HTML 里
   写的是酒馆那一套全局名：

     getVariables() / Mvu.getMvuData() / triggerSlash('/send …')
     eventOn() / getChatMessages() / toastr / SillyTavern …

   ElecKoi 里没有这些名字 —— 它给的是 window.ElecKoiReady 那套接口。
   于是卡「显示得出来，但不会动」：
     命定之诗实测 → Error: getVariables is not defined

   **这一层就是把那些名字补上，全部转接到 ElecKoi 的接口。**

   接口表是照 ElecKoi 的 author-sdk/src/contracts.ts 一条条抄的：
     variables  getState / setState / merge / applyPatch / reset
     messages   list / get / current / setContent / deleteFrom / regenerate
     chat       send / stopGeneration / current / list
     input      get / set / append / clear / send
     settingLibrary  current / getEntry / getSummary
     events     on / off / list
     context    current()

   调用点是从 8 张真卡的正文里抠出来的（见 ele-渲染诊断.mjs 那轮的输出），
   不是照文档猜的。

   **写法约束：ES5 风格。** 卡里那些脚本都很老，
   而且这层要和它们同域跑，别引入新语法把老浏览器坑了。

   **ElecKoi 已经自带的（实测查到的清单，别重复造）：**
     jquery 3.7.1 · jquery-ui 1.13.3 · lodash 4.17.21 · pixi 8.20.1
     showdown 2.1.0 · toastr 2.1.4 · vue 3.5.42 · vue-router 4.6.3
     fontawesome 7.3.1 · tailwind 4.3.3 · yaml 2.9.0 · zod 4.1.11
   （出处：app.asar 里 dsh-client-html-resources/src/browser-libraries.js 的
     BROWSER_LIBRARY_SCRIPTS，渲染时由 ElecKoi 自己插进 <head>。）

   **所以这一层只管酒馆专有的那些名字** —— 上面这些一个都不碰。
   ============================================================ */
;(function () {
  'use strict';
  if (window.__eleckoiTavernShim) return;
  window.__eleckoiTavernShim = 1;

  /* ============================================================
     **整层包一层兜底 —— 兼容层自己出任何错，都不许连累卡。**
     ------------------------------------------------------------
     实测教训：兼容层里一句
       Cannot create property '剩' on number '1'
     让**全部 11 张卡**都显示不出来。

     原因链：
       ① 本层在 iframe 里跑
       ② iframe 的引导脚本挂着 capture 阶段的 error 监听，
          任何未捕获的错都 report 给父窗口
       ③ 父窗口一收到 eleckoi:frontend-error
          **就把整个 iframe 换成错误框**

     所以兼容层只要有一行出错，卡就整个看不见 —— 它明明是来救卡的，
     不该反过来把卡弄死。

     注意：**注入那段 try/catch 救不了它**。DOM 插入 <script> 时，
     脚本里抛的异常是「报告给 window」而不是「抛回 appendChild 的调用点」，
     所以外面那层 catch 根本接不到。必须在本层自己的源码里包。
     ============================================================ */
  try {

  /* ============================================================
     **把 ResizeObserver 的回调推迟一个任务。**
     ------------------------------------------------------------
     用户报的：「一点击全屏，就出现：互动消息加载失败：
                ResizeObserver loop completed with undelivered notifications」

     这不是卡坏了，是**浏览器的一条良性告警被 ElecKoi 当成了致命错误**：

       ① 浏览器在「派发尺寸变化」这一步里发现：回调又引起了尺寸变化，
          认为会无限循环，于是抛这条错误
       ② ElecKoi 的引导脚本挂了个 error 监听，window 上任何错误都
          report 给父窗口（buildSharedFrontendDocument 里逐行读过）
       ③ 父窗口一收到 eleckoi:frontend-error，**把整个 iframe 换成错误框**

     全屏时窗口尺寸剧变，最容易触发 —— 而一旦触发，卡就整个没了。
     （用户的界面就是这么消失的。）

     **改法：回调里不直接跑，挪到下一个宏任务再跑。**
     循环是「回调里改布局」引起的；挪出去之后，浏览器这一轮就看不到
     「改了又变」，也就不会判成循环。
     ResizeObserver 的回调本来就是异步的（在渲染步骤末尾派发），
     多挪一个任务不影响语义。

     **注意要 `new 包(cb)` 返回真的观察器**（不是自己拼一个假对象）——
     有的库会 `instanceof` 检查，假的会露馅。
     ============================================================ */
  ;(function () {
    var 原RO = window.ResizeObserver
    if (typeof 原RO !== 'function' || 原RO.__eleckoi包过) return
    function 包(cb) {
      if (typeof cb !== 'function') return new 原RO(cb)
      return new 原RO(function (条, 观) {
        /* 挪到下一个任务 —— 这一句就是整个修复的核心 */
        setTimeout(function () { try { cb(条, 观) } catch (e) {} }, 0)
      })
    }
    包.__eleckoi包过 = true
    try { window.ResizeObserver = 包 } catch (e) {}
  })();

  /* ============================================================
     **变量快照 —— 富消息 iframe 拿不到 API，只能靠这个。**
     ------------------------------------------------------------
     **实测抓到的事实（把 iframe 里的 bootstrap 整个 dump 出来看的）：**

     ElecKoi 给富消息 iframe 注入的启动脚本只有 2052 个字符，只做三件事：

       window.ElecKoiFrontendContext = null        // 给个上下文
       addEventListener('error', …上报…)            // 报错回父窗口
       send('eleckoi:rich-height', …)              // 报高度

     **它压根不提供 window.ElecKoi / ElecKoiReady。**
     那套作者 API 是给「应用前端 / 角色前端」的（另一条 buildAuthorDocumentSource 的路），
     富消息这条路没有。

     所以这个层不管等多久都拿不到 API —— 所有读变量的地方都是空的。
     实测现场：getVariables() 返回 {"stat_data":{},…}，永远空。

     ── ElecKoi 自己的变量是怎么给到前端的 ──────────────────────

     看 MessageDisplayProjector 那条路：渲染替换文本时会跑

       expandMacros → resolveVariableMacros(text, message.variableStateJson)

     它会把文本里的 {{get_message_variable::路径}} 换成**那条消息当时的变量值**
     （对象就走 JSON.stringify）。也就是说：

       **ElecKoi 的变量是「渲染时塞进 HTML」的，不是让前端 JS 去读的。**

     于是转换的时候，我往替换文本里放一个「盒子」：

       <script type="application/json" id="eleckoi-变量快照">
         {{get_message_variable::stat_data}}
       <\/script>   ← 收尾标签要反斜杠转义 —— **写在注释里也一样**
         HTML 解析器不看 JS 注释：注入的时候正文里出现收尾标签，
         浏览器**当场把脚本截断在那儿**，后面一个字都不执行，
         哪怕它躺在块注释里面。（实测：这一行让高度兜底整段没跑。）
         真卡里这层是 base64 编码的所以碰不到；任何「原样注入」的路都会踩。

     渲染那一刻，它就被换成那条消息的完整变量 JSON。
     这一层读到它，getVariables() / Mvu.getMvuData() 就有值了。

     **为什么用 <script type="application/json"> 而不是直接赋值：**
     变量值里可能有引号、换行、反斜杠 —— 当 JSON 读比当 JS 源码安全。
     ============================================================ */
  var 快照原文 = '(还没读)'
  function 读快照() {
    try {
      var 盒 = document.getElementById('eleckoi-变量快照')
      快照原文 = 盒 ? String(盒.textContent || '').slice(0, 120) : '(盒子不在)'
      if (!盒) return null
      var 文 = 盒.textContent || ''
      if (!文.trim() || 文.trim() === '{{get_message_variable::stat_data}}') return null   /* 没被替换（不在 ElecKoi 里跑） */
      var v = JSON.parse(文)
      return (v && typeof v === 'object') ? v : null
    } catch (e) { return null }
  }
  var 快照 = 读快照()
  var 快照键初 = 快照 ? Object.keys(快照).length : -1

  /* ============================================================
     **原文快照 —— 卡的界面靠它拿到「这条消息的正文」。**
     ------------------------------------------------------------
     用户报的：「开场白，输入名字，点击确定后，一直提示：等待剧情内容...」

     **为什么卡拿不到正文**：
     这类重前端卡的正则是 `/.+/s` → 整条消息**替换成卡的界面**，
     正文当然就不在 DOM 里了。它的界面是靠酒馆的
     `getChatMessages()` 把原文读回来的。
     而富消息 iframe 没有 ElecKoi API，`getChatMessages()` 一直是空数组 ——
     于是卡永远停在「等待剧情内容...」。

     **怎么把正文给它**：ElecKoi 的正则替换支持 `$&` / `{{match}}`
     （文档原话：「`$&` 或 `{{match}}` 是整个匹配」）。
     所以转换的时候在替换文本开头放一个盒子：

       <script type="text/plain" id="eleckoi-原文">$&<\/script>

     渲染那一刻，`$&` 就被换成**这条消息的完整原文**。
     这一层读它，`getChatMessages()` 就有值了。

     **必须开场就读掉并缓存**：卡的界面是 `$('body').load(外部页)` 拉进来的，
     那一下会把 body 整个换掉 —— 盒子跟着没了。
     （变量快照也是同样的道理，同样是开场读一次。）

     用 `type="text/plain"` 而不是可执行脚本：浏览器不会执行它，
     `textContent` 原样拿到正文。
     ============================================================ */
  function 读原文() {
    try {
      var 盒 = document.getElementById('eleckoi-原文')
      if (!盒) return ''
      var 文 = 盒.textContent || ''
      /* 没被替换（不在 ElecKoi 里跑）时留着占位符，别当正文 */
      if (文.indexOf('$&') >= 0 && 文.trim() === '$&') return ''
      return 文.trim() ? 文 : ''
    } catch (e) { return '' }
  }
  var 原文 = 读原文()

  /* ============================================================
     **本地页缓存：把「整块界面靠 CDN」那张网兜住。**
     ------------------------------------------------------------
     踩到的：租借男友、咒术回战——它们的界面是这么加载的：

       $('body').load('https://cdn.jsdelivr.net/…/界面.html')

     问题有两层：
       ① **那是 JS 层的加载**，`外链内联.mjs` 原来只认 @import / <link> /
          <script src> 和元素级资源 —— 认不出这一句，所以 CDN 一直留着。
       ② CDN 一挂、或者玩家断网，**整块界面就没有了**。
          （不是「少个字体」，是「一片空白」。）

     做法：转换的时候把那几个页面拉下来，base64 塞进一个盒子；
     这一层读它，把 `$.fn.load` 包一层 —— 地址认得出来就用本地那份。

     **为什么包 `.load` 而不是把调用改成 `.html`：**
       · 卡里那行原样不动（出问题好对）；
       · `.load` 是 jQuery 的（ElecKoi 自己注入的），语义由它负责；
       · 我们只是「换一个数据来源」。

     盒子长这样（和外链内联.mjs 约定好的）：
       <script type="application/json" id="eleckoi-本地页">
         { "https://…/界面.html": "PGgxPui/meS4quWtly4uLg==" }
       <\/script>
     值是 base64（页面里可能有引号、反斜杠、`<\/script>` —— 编一下最省事）。
     ============================================================ */
  function 读本地页() {
    try {
      var 盒 = document.getElementById('eleckoi-本地页')
      if (!盒) return {}
      var 文 = 盒.textContent || ''
      if (!文.trim()) return {}
      var v = JSON.parse(文)
      return (v && typeof v === 'object') ? v : {}
    } catch (e) { return {} }
  }
  /* ============================================================
     **盒子要「用到的时候再读」，不能装载的时候读一次。**
     ------------------------------------------------------------
     踩出来的：原来这里是 `var 本地页 = 读本地页()` —— 装载时读一次。
     而**兼容层比盒子先碰到**：文档里是这样排的 ——

       <script>装载器<\/script>              ← 它把兼容层 append 进 head，
                                             兼容层在这一刻就跑起来了
       <script id=eleckoi-本地页>盒<\/script>  ← 盒子在这儿，还没解析到
       <body><script>$().load(网址)<\/script>

     于是那次读到的永远是 `{}`，**盒子等于不存在** ——
     查找全部落空，还是走网络。表现就是「通网就出来、断网一片空白」。

     修法：第一次真去查的时候再读（那时候盒子已经在 DOM 里了）。
     读到了就记住，不用每次都 JSON.parse。
     ============================================================ */
  var 本地页 = {}
  function 本地页表() {
    if (Object.keys(本地页).length) return 本地页
    var v = 读本地页()
    if (Object.keys(v).length) 本地页 = v
    return 本地页
  }
  var 解缓存 = {}
  function 取本地页(址) {
    var 键 = String(址 == null ? '' : 址)
    var 表 = 本地页表()
    if (!键 || !(键 in 表)) return null
    if (解缓存[键] !== undefined) return 解缓存[键]
    var 文 = ''
    try {
      var b64 = String(表[键] || '')
      var bin = atob(b64)
      var by = new Uint8Array(bin.length)
      for (var i = 0; i < bin.length; i++) by[i] = bin.charCodeAt(i)
      文 = new TextDecoder('utf-8').decode(by)
    } catch (e) { 文 = '' }
    /* ============================================================
       **原样交出去，一个字都别抠。**
       ------------------------------------------------------------
       这里原来写着「只取 `<body>` 里面的东西 —— 和 jQuery 的 load() 一个规矩」。
       **那句话是错的**：jQuery 的 `.load()`（不带选择器）是把**整个响应文本**
       塞进 `.html()`，它不抠 body。

       踩出来的后果：租借男友「一片空白」。因为那张页面是这样的 ——

       ~~~
       <head>
         <style>body{background:#1a1a1a} #root{width:100%;height:100%}</style>
         <script type="module">…整个 React 应用 999KB…<\/script>   ← 代码全在这儿
       </head>
       <body><div id="root"></div></body>                        ← 只有个空壳
       ~~~

       按 body 抠出来只剩 `<div id="root"></div>`（21 个字符）——
       **整个应用都被抠掉了**，页面上当然什么都没有。
       （jQuery 把整份塞进 innerHTML 的时候，浏览器会把 head 里的
        `<style>` / `<script>` 一并搬进结果里并执行 —— 那正是这套页面能跑的原因。）

       **教训：**凡是「照某人的规矩处理数据」，先把那个规矩**读出来**，
       别按印象写。我按印象写了一句注释，代价是一张卡白屏。
       ============================================================ */
    解缓存[键] = 文
    return 文
  }
  /* ============================================================
     **`$.fn.load` 的包装在这儿 —— 但不在这一行下面。**
     ------------------------------------------------------------
     这一版最早在这儿装了一个「认得本地页盒」的包装，
     而文件后面（搜 `新load`）**另外还有一个**包装 —— 它做的是
     「fetch 页面 → 拆 head/body → 搬进 DOM → 重挂脚本」。
     那个是**后装的，所以每次都把这儿这个盖掉**。

     结果：**「本地页盒」这条路从来没生效过**，
     能不能显示全看那一刻 CDN 通不通 —— 时好时坏，最难查。
     租借男友「一片空白」就是它：CDN 拉不到 → 什么都不显示。

     现在合成一个（在 `新load` 那儿），本地页盒优先、否则才走网络。
     **同一个方法只能有一个包装器。**
     ============================================================ */

  /* ============================================================
     **也要「等」ElecKoi 的 API（万一将来版本给了呢）。**
     ------------------------------------------------------------
     **这是最要命的一个 bug，实测抓出来的。**

     ElecKoi 给富消息 iframe 注入的启动脚本（buildAuthorDocumentSource）
     是这样塞进文档的：

       PO(源, 头)  →  有 <head> 就插在它**后面**
                      没有就包一层 <html><head>…</head>…

     而我的兼容层是插在**整份文档的最前面**（为了比卡的脚本先跑）。
     于是执行顺序变成：

       我的层 → <head> → ElecKoi 的 bootstrap（定义 ElecKoiReady）

     我的层在这儿读 `window.ElecKoiReady` —— **它是 undefined**。
     拿不到 API，后面所有变量读写都返回空。

     实测现场（在 iframe 里跑出来的）：

       ElecKoi: "undefined"    有Ready: false
       getVariables 读到的: {"stat_data":{},...}（空的）

     现象就完全对上了：**静态 HTML 正常**（千恋万花的状态栏、租借男友的界面
     都显示得出来，因为它们不碰 API），
     **凡是读变量的地方全空**（宝可梦的 HUD、道渊的状态栏数值）。

     改法：**不当场读，改成等它出现。**
       · 已经在了 → 直接用
       · 还没在 → 每 40ms 看一眼，最多等 15 秒
       · 一直没出现（比如在普通浏览器里单独打开这个 HTML）→ 装空壳，卡不报错
     ============================================================ */
  var API = null, 待办 = [], 就绪promise = null, 给过了 = false
  function 收下(api) {
    if (给过了) return
    给过了 = true
    API = api
    var q = 待办; 待办 = []
    q.forEach(function (f) { try { f(api) } catch (e) {} })
  }
  function 试接() {
    var r = window.ElecKoiReady
    if (r && typeof r.then === 'function') {
      if (就绪promise === r) return true
      就绪promise = r
      /* 接口本体可能已经从 window.ElecKoi 挂上了，优先用它 */
      if (window.ElecKoi) { 收下(window.ElecKoi); return true }
      r.then(function (api) { 收下(api || window.ElecKoi) }).catch(function () {})
      return true
    }
    /* 有的情况下 ElecKoi 直接挂 window.ElecKoi、不给 promise */
    if (window.ElecKoi) { 收下(window.ElecKoi); return true }
    return false
  }
  试接()
  /* ============================================================
     **别把状态挂在 setInterval 的返回值上。**
     ------------------------------------------------------------
     踩过的坑（**所有 11 张卡一起报**的那条）：

       互动消息加载失败：Cannot create property '剩' on number '1'

     浏览器里 setInterval 返回的是**数字**（定时器编号），不是对象。
     给数字挂属性在本层（'use strict'）直接抛 TypeError。
     更要命的是它抛在**主干**上 —— 后面所有定义
     （getVariables / Mvu / eventOn / errorCatched / 高度兜底 / 日志…）
     **一行都没执行**，整张卡就废了。

     所以计数改用普通变量。
     （Node 里 setInterval 返回对象，所以这个坑在 Node 里测不出来。） */
  var 试接次数 = 0
  var 试接上限 = 375            /* 375 × 40ms ≈ 15 秒 */
  if (!给过了) {
    var 等它 = setInterval(function () {
      试接()
      if (给过了) { clearInterval(等它); return }
      试接次数 += 1
      if (试接次数 >= 试接上限) {
        clearInterval(等它)
        try { console.info('[酒馆兼容层] 等了 15 秒也没等到 ElecKoi 的接口，按「非 ElecKoi 环境」处理') } catch (e) {}
      }
    }, 40)
  }
  function 好了(fn) { if (API) { try { fn(API) } catch (e) {} } else 待办.push(fn) }
  /* 有真接口的页面（作者页 / 前端项目页）顺手问一次「我在哪个对话」。
     富消息 iframe 里压根没有接口 —— 那边只能从父窗口的 DOM 里读
     （见 当前对话号）。两条路都拿不到时，钥匙就是空串，上层不读不写。 */
  好了(function (api) {
    try {
      if (!api.context || !api.context.current) return
      Promise.resolve(api.context.current()).then(function (c) {
        if (c && c.conversationId) 记对话号(String(c.conversationId))
      }).catch(function () {})
    } catch (e) {}
  })
  /* 要() 也必须是动态的 —— 不能把「当场读到的 undefined」缓存起来 */
  function 要() {
    if (API) return Promise.resolve(API)
    /* ============================================================
       **已经知道是富消息了，就别等那 8 秒。**
       ------------------------------------------------------------
       用户报的：「道渊，最终创建角色，开启仙途点了后，没反应了」

       查出来是这样：这个函数在拿不到 API 时会**轮询 200 次 × 40ms**
       —— 也就是**干等 8 秒**才放弃。而富消息里压根不会出现 API，
       这 8 秒是白等的。

       后果：玩家点「开启仙途」，界面变成「仙途已启」然后**一动不动**，
       八秒之后才把消息发出去 —— 玩家早就以为卡死了。

       判据：**原文盒在（说明这是富消息的显示路）而且没有任何 API 迹象**
       → 直接答「没有 API」，不用等。
       （富消息的引导脚本不定义 ElecKoiReady，也不挂 window.ElecKoi ——
         这两条是从 ElecKoi 的 bundle 里逐行读出来的。）
       ============================================================ */
    if (原文 && !window.ElecKoi && !window.ElecKoiReady) return Promise.resolve(null)
    if (试接() && 就绪promise) return 就绪promise.then(function (api) { return api || window.ElecKoi || null }).catch(function () { return null })
    if (window.ElecKoi) return Promise.resolve(window.ElecKoi)
    /* 还没来 —— 再等一小会儿 */
    return new Promise(function (好) {
      var n = 0
      var 查 = setInterval(function () {
        if (试接() || ++n > 200) { clearInterval(查); 好(API || window.ElecKoi || null) }
      }, 40)
    })
  }

  /* ---------- 事件总线（本地） ---------- */
  var 事件 = {};
  /* ============================================================
     **退订句柄既要能当函数调，也要有 .stop()。**
     ------------------------------------------------------------
     实测（租借男友）：卡写的是

       const t = eventOn(tavern_events.CHAT_CHANGED, () => e())
       return () => t.stop()

     而这一层原来返回的是一个**普通函数** —— `t.stop` 不存在，
     于是 React 卸载时报 `t.stop is not a function`。
     那条错会被 ElecKoi 的引导脚本报给父窗口，
     **整块界面被换成「互动消息加载失败」**。

     所以返回一个「函数 + 一串别名」的东西：
     既能 `t()` 也能 `t.stop()` / `t.off()` / `t.unsubscribe()`。
     ============================================================ */
  function 解包(退订) {
    var f = function () { try { 退订() } catch (e) {} }
    f.stop = f; f.off = f; f.unsubscribe = f; f.dispose = f; f.cancel = f; f.remove = f; f[Symbol.toPrimitive] = function () { return 1 }
    return f
  }
  function 接(名, fn) {
    /* 排查用：确认 eventOn 真的被调到了 */
    if (typeof 名 !== 'string' || typeof fn !== 'function') return 解包(function () {});
    (事件[名] = 事件[名] || []).push(fn)
    return 解包(function () { 摘(名, fn) })
  }
  function 摘(名, fn) { var a = 事件[名] || [], i = a.indexOf(fn); if (i >= 0) a.splice(i, 1) }
  function 发(名, 数) { var a = (事件[名] || []).slice(); for (var i = 0; i < a.length; i++) { try { a[i](数) } catch (e) { console.error('[酒馆兼容层]', 名, e) } } }

  /* ---------- 变量：酒馆形 ↔ ElecKoi 形 ----------
     酒馆那边变量挂在 stat_data 底下（MVU 的约定）：
         getVariables().stat_data.玉简.…
     ElecKoi 的 variables.getState() 直接就是那棵状态树。
     所以读的时候包一层，写的时候拆一层。 */
  function 包(状) { var s = (状 && typeof 状 === 'object') ? 状 : {}; return { stat_data: s, 变量: s, variables: s } }
  function 拆(值) { if (值 && typeof 值 === 'object' && 值.stat_data && typeof 值.stat_data === 'object') return 值.stat_data; return 值 || {} }
  function 单号(o) { var m = o && (o.message_id !== undefined ? o.message_id : (o.messageId !== undefined ? o.messageId : o.messageId2)); return (m === undefined || m === null || m === '' || m === 'latest') ? undefined : { messageId: String(m) } }

  /* ============================================================
     **跨帧记住「树外面的那些变量」。**
     ------------------------------------------------------------
     用户报的：「ai回复后，又出现和开场白一样的界面，需要输入名字」

     卡是这么存名字的（从它自己的代码里读出来的）：

       updateVariablesWith(e => ({...e, playerName: t}), {type:'chat'})

     **写的是「聊天变量」（扁平对象），不是 MVU 那棵树。**
     而富消息里没有 API，这一层原来只改内存里的快照 ——
     下一条消息就是一个新 iframe，**记忆跟着帧一起没了**，
     所以每一条 AI 回复都重新问一遍名字。

     修法：把这类「树外面的键」落到一个**跨帧都看得见的地方**。
     富消息 iframe 和 ElecKoi 主页面**同源**（那 iframe 没有 sandbox 属性，
     实测过），所以 localStorage 是整段聊天共用的 —— 读变量时并进来就行。

     兜底还有一条：万一 localStorage 不给用（file:// 或者被策略挡了），
     就把这份数据挂在**父窗口的 DOM** 上（也是同源）。
     ============================================================ */
  /* ============================================================
     **钥匙里必须带对话号 —— 不带就是「A 对话的档能进 B 对话」的根。**
     ------------------------------------------------------------
     原来这里有两级退路：① 第一条消息的指纹 ② 父窗口地址的哈希。
     两级都错在同一个前提上：**它们以为切对话会换一张页面**。

     宿主源码（C:/Program Files/ElecKoi/resources/app.asar 里读出来的）：
       modules/chat/hooks/useChatSessions.js:310 loadChat()
         → setSessionId(新 id) + replaceChatMessages(新对话的消息)
       整个切换在**同一个窗口里原地完成**，只有「另开一个聊天窗口」
       （`openChatWindow`）才会改 window.location。

     所以父窗口地址在切对话前后**一个字都不变** —— 用它算出来的键，
     A 和 B 必然相同，存档必然互串。这条退路直接删掉。

     新口径：**只认对话号；拿不到就不给钥匙（返回空串）**。
     上层看到空钥匙就「不读也不写」，并在控制台留一句话。
     代价是新对话第一屏可能空 1~2 秒 —— 换来的是不串档。

     老前缀 `eleckoi.跨帧变量.` 一起换掉（这里改成 `…2.`）：
     作者说手上没有老卡、不用兼容，旧键里的脏数据留着也读不到，
     **自然失效**，不写迁移脚本。
     ============================================================ */
  var 覆盖键前 = 'eleckoi.跨帧变量2.'
  var 覆盖缓存 = null
  var 覆盖缓存时 = 0
  var 覆盖钥匙 = ''
  var 覆盖钥匙号 = ''

  /* 当前对话号 —— 钥匙 / 聊天存档 / 采聊天 共用这一个口径。
     只认「父窗口里那条消息自带的 conversationId」：
       · 先顺 frameElement 找到我自己那一行（列表只剩我这行时也拿得到）
       · 再退一步扫整张列表
     都拿不到就是空串 = 「我不知道这是哪个对话」，谁也别读、谁也别写。 */
  var 记下对话号 = ''
  var 找号时 = 0
  function 记对话号(s) {
    s = String(s || '')
    if (!s || s === 记下对话号) return
    记下对话号 = s
    /* 对话换了：所有「按对话号算出来的缓存」一律作废，
       别让上一个对话的东西顺着内存缓存溜进这一个对话。 */
    覆盖钥匙 = ''; 覆盖钥匙号 = ''; 覆盖缓存 = null; 覆盖缓存时 = 0
    聊天存档键缓 = ''; 聊天存档键号 = ''; 盘缓存 = null; 盘读于 = 0
    聊天缓存 = null; 聊天缓存时 = 0
    已提示无号 = {}
  }
  function 就近对话号() {
    try {
      var el = 我的帧()
      for (var n = 0; el && n < 12; n++) {
        try {
          if (el.classList && el.classList.contains && el.classList.contains('message-flow-row')) {
            var 纤 = 从纤维找消息(el)
            if (纤 && 纤.条 && 纤.条.conversationId) return String(纤.条.conversationId)
            if (纤 && 纤.全 && 纤.全.length && 纤.全[0] && 纤.全[0].conversationId) return String(纤.全[0].conversationId)
          }
        } catch (e) {}
        el = el.parentNode || el.parentElement || null
      }
    } catch (e) {}
    return ''
  }
  function 扫列表对话号() {
    try {
      var d = 我的文档()
      if (!d || !d.querySelectorAll) return ''
      var 行们 = d.querySelectorAll('.message-flow-row')
      for (var i = 0; 行们 && i < 行们.length; i++) {
        var 纤 = 从纤维找消息(行们[i])
        if (纤 && 纤.条 && 纤.条.conversationId) return String(纤.条.conversationId)
        if (纤 && 纤.全) {
          for (var k = 0; k < 纤.全.length; k++) {
            if (纤.全[k] && 纤.全[k].conversationId) return String(纤.全[k].conversationId)
          }
        }
      }
    } catch (e) {}
    return ''
  }
  function 当前对话号() {
    if (记下对话号) return 记下对话号
    var 今 = Date.now()
    /* 不知道的时候别每问一次就扫一遍整张列表（卡读变量很频繁） */
    if (今 - 找号时 < 500) return ''
    找号时 = 今
    var 号 = 就近对话号() || 扫列表对话号()
    if (号) 记对话号(号)
    return 记下对话号
  }
  var 已提示无号 = {}
  /* 拿不到对话号时留一句话，**每个动作各留一次**（读一次、写一次…——
     只留一次的话，第一条「读」的日志会把后面「写丢了什么」的信息挡掉）。
     要说清丢了什么：作者排查时得能看出是不是自己那次操作丢了
     （玩家点了「确定」，名字没记住，日志里要看得出来是这个原因）。 */
  function 没号提示(做什么, 丢的键) {
    if (已提示无号[做什么]) return
    已提示无号[做什么] = 1
    var 丢了 = ''
    if (丢的键 && 丢的键.length) 丢了 = '；这次没写进去的键：' + 丢的键.join('、')
    try {
      console.info('[酒馆兼容层] 这一帧拿不到对话号（父窗口里没有一条消息带着 conversationId），'
        + 做什么 + '先停着（不读也不写）' + 丢了
        + ' —— 宁可空一屏、丢这一次，也不把别的对话的存档读进来或写进去')
    } catch (e) {}
  }

  /* 同一个聊天里必须稳定 —— 换了帧还得是同一把钥匙。 */
  function 会话钥匙() {
    var 号 = 当前对话号()
    if (!号) return ''
    if (覆盖钥匙 && 覆盖钥匙号 === 号) return 覆盖钥匙
    覆盖钥匙号 = 号
    覆盖钥匙 = 覆盖键前 + 号
    return 覆盖钥匙
  }
  function 读覆盖() {
    var 今 = Date.now()
    if (覆盖缓存 && 今 - 覆盖缓存时 < 500) return 覆盖缓存
    var 果 = {}
    /* 没有钥匙 = 不知道这是哪个对话 —— 一个字都不读（也不缓存，
       等对话号一到就能立刻读到对的）。 */
    var 键 = 会话钥匙()
    if (!键) { 没号提示('跨帧变量（读）'); return 果 }
    try {
      var s = localStorage.getItem(键)
      if (s) { var v = JSON.parse(s); if (v && typeof v === 'object') 果 = v }
    } catch (e) {}
    /* 父窗口那份（localStorage 不给用时它还在） */
    try {
      var d2 = 我的文档()
      var 盒 = d2 && d2.getElementById ? d2.getElementById('eleckoi-跨帧变量') : null
      if (盒) {
        var 都 = JSON.parse(盒.textContent || '{}') || {}
        var 份 = 都[键]
        if (份 && typeof 份 === 'object') 果 = Object.assign({}, 份, 果)
      }
    } catch (e) {}
    覆盖缓存 = 果
    覆盖缓存时 = 今
    return 果
  }
  function 写覆盖(新) {
    var 键 = 会话钥匙()
    /* 同上：没钥匙就不写。写下去只会成为下一个对话的脏数据。 */
    if (!键) {
      var 丢 = []
      try { 丢 = Object.keys(新 && typeof 新 === 'object' ? 新 : {}).slice(0, 8) } catch (e) {}
      没号提示('跨帧变量（写）', 丢)
      return
    }
    覆盖缓存 = (新 && typeof 新 === 'object') ? 新 : {}
    覆盖缓存时 = Date.now()
    try { localStorage.setItem(键, JSON.stringify(覆盖缓存)) } catch (e) {}
    try {
      var d = 我的文档()
      if (d && d.createElement) {
        var 盒 = d.getElementById('eleckoi-跨帧变量')
        if (!盒) {
          盒 = d.createElement('script')
          盒.type = 'application/json'
          盒.id = 'eleckoi-跨帧变量'
          ;(d.head || d.documentElement).appendChild(盒)
        }
        var 都 = {}
        try { 都 = JSON.parse(盒.textContent || '{}') || {} } catch (e) {}
        都[键] = 覆盖缓存
        盒.textContent = JSON.stringify(都)
      }
    } catch (e) {}
  }
  /* 把一次写入并进「树外面的键」里；树（stat_data）照旧并进快照。 */
  function 存覆盖(值) {
    var v = (值 && typeof 值 === 'object') ? 值 : {}
    var 覆 = Object.assign({}, 读覆盖())
    Object.keys(v).forEach(function (k) {
      if (k === 'stat_data' || k === '变量' || k === 'variables') return
      覆[k] = v[k]
    })
    var 树 = v.stat_data || v.变量 || v.variables
    if (树 && typeof 树 === 'object') 快照 = Object.assign({}, 快照 || {}, 树)
    写覆盖(覆)
    return 覆
  }
  /* 给卡的「那个对象」：树外面的键 + 树，都在顶层看得到。
     卡读的是 `getVariables({type:'chat'}).playerName` —— **顶层**，
     所以不能只给 { stat_data, 变量, variables } 那三个包。 */
  function 出参() { return Object.assign({}, 读覆盖(), 包(快照 || {})) }

  function 读变量(o) {
    /* 有快照就直接用 —— 富消息里这是唯一的路（没有 API） */
    if (快照) return Promise.resolve(出参())
    return 要().then(function (api) {
      if (!api) return 包(快照 || {})
      return api.variables.getState(单号(o)).then(包).catch(function () { return 包(快照 || {}) })
    })
  }
  function 写变量(值) {
    /* 富消息里没有 API —— 写不了。
       但**不能静默失败**，不然卡以为写成功了，界面显示的是没改过的值。
       现在：本地先更新快照，并明确告诉卡「这次没落到 ElecKoi 的变量里」。 */
    return 要().then(function (api) {
      if (!api) {
        /* **不能静默失败，也不能只改这一帧。**
           富消息里写不进 ElecKoi 的变量，但这张卡要的是
           「玩家填过的东西下一条消息还记得」—— 落到跨帧变量里。 */
        try { 存覆盖(值) } catch (e) {}
        var 假 = 出参()
        try {
          console.info('[酒馆兼容层] 富消息里没有写变量的接口 —— 已经记进「跨帧变量」，' +
            '这一局里别的楼层都看得见。要让 AI 也读到，得让它用 eleckoi 的变量工具改。')
        } catch (e) {}
        发(MVU更新完, 假)
        return 假
      }
      return api.variables.setState(拆(值)).then(包).then(function (x) { 快照 = x.stat_data || 快照; 发(MVU更新完, x); return x })
    })
  }
  function 并变量(值) {
    return 要().then(function (api) {
      if (!api) {
        try { 存覆盖(值) } catch (e) {}
        var 假 = 出参(); 发(MVU更新完, 假); return 假
      }
      return api.variables.merge(拆(值)).then(包).then(function (x) { 快照 = x.stat_data || 快照; 发(MVU更新完, x); return x })
    })
  }

  /* ============================================================
     **这几个也必须**同步**返回对象 —— 卡的调用点全是同步的。**
     ------------------------------------------------------------
     用户报的：「租借男友，进去确定后，一篇漆黑，开场白文字也没显现」

     实测四张卡的写法（都是同步取值、直接点属性）：

       const e = getVariables({type:'chat'});   // 租借男友的前端
       if (!e || 'object' != typeof e) return [];
       const t = e.forumNpcPool;

       const data = Mvu.getMvuData({type:'message', message_id: msgId});
       if (data && data.stat_data) { _.set(data, 'stat_data.主角.境界', ...) }   // 道渊

     而这一层返回的是 Promise —— `'object' != typeof promise` 成立，
     卡就直接认为「没有变量」，界面空白。

     **同一个坑第三次了**（E-078 是楼层号、这次是变量和消息）。
     共同点：酒馆助手这批 API **大部分是同步的**，
     而我按「异步」实现，于是卡拿到的全是 Promise。

     改成：有快照（富消息里必然有）就直接给对象；
     没有快照（原生作者页面那条路）才退回异步。
     **返回对象对 `await` 也是友好的**（await 一个对象就是它自己），
     所以两种写法都不会坏。
     ============================================================ */
  function 同步读(o) { return 快照 ? 出参() : 读变量(o) }
  window.getVariables = 同步读;
  window.getAllVariables = 同步读;
  window.getVariablesFromMessage = 同步读;
  window.replaceVariables = 写变量;
  window.setVariables = 写变量;
  window.insertOrAssignVariables = 并变量;
  /* ============================================================
     **这是卡改「聊天变量」用的那个。**
     ------------------------------------------------------------
     实测（租借男友）：`updateVariablesWith(e => ({...e, playerName: t}), {type:'chat'})`
     —— 两个要点：
       ① **传的是函数**（函数式更新），原来这一层只会把 改 当值用 → 直接废
       ② 富消息里没有 API，原来直接 `return 包({})`：**一声不响地丢掉**
          → 下一条消息又问一遍名字
     ============================================================ */
  window.updateVariablesWith = function (改, o) {
    return 要().then(function (api) {
      if (!api) {
        var 旧 = 出参()
        var 新 = (typeof 改 === 'function') ? 改(旧) : Object.assign({}, 旧, 改)
        if (新 && typeof 新.then === 'function') {
          return 新.then(function (x) { 存覆盖(x); var 果2 = 出参(); 发(MVU更新完, 果2); return 果2 })
        }
        存覆盖(新)
        var 果 = 出参()
        发(MVU更新完, 果)
        return 果
      }
      return api.variables.getState().then(function (旧) {
        var 新 = (typeof 改 === 'function') ? 改(包(旧)) : 改;
        return api.variables.setState(拆(新)).then(包).then(function (x) { 发(MVU更新完, x); return x });
      });
    });
  };
  window.deleteVariable = function (路, o) {
    return 要().then(function (api) {
      if (!api) return 包({});
      return api.variables.getState().then(function (状) {
        var 段 = String(路 || '').split('.').filter(Boolean), 游 = 状;
        for (var i = 0; i < 段.length - 1; i++) { if (!游 || typeof 游 !== 'object') return 包(状); 游 = 游[段[i]] }
        if (游 && typeof 游 === 'object' && 段.length) {
          if (Array.isArray(游)) 游.splice(Number(段[段.length - 1]), 1);
          else delete 游[段[段.length - 1]];
        }
        return api.variables.setState(状).then(包);
      });
    });
  };

  /* ---------- MVU ----------
     它是酒馆那边一个「变量框架」的全局名。
     卡里用到的就这几样（从真卡抠的）：
       Mvu.getMvuData({type, message_id})   → 读
       Mvu.replaceMvuData(数据, {…})         → 写
       Mvu.events.VARIABLE_UPDATE_ENDED     → 更新完的事件名
     另外补几个常见的，免得别的卡撞上就崩。 */
  var MVU更新完 = 'mvu:variable-update-ended';
  var MVU更新始 = 'mvu:variable-update-started';
  var Mvu = {
    events: {
      VARIABLE_UPDATE_ENDED: MVU更新完,
      VARIABLE_UPDATE_STARTED: MVU更新始,
      COMMAND_PARSED: 'mvu:command-parsed',
      MESSAGE_PARSED: 'mvu:message-parsed'
    },
    getMvuData: 同步读,
    replaceMvuData: function (数, o) { return 写变量(数) },
    /* 有的卡用 Mvu.getMvuData() 拿，和 getVariables 一回事 */
    getAllVariables: 同步读,
    setMvuData: function (数, o) { return 写变量(数) },
    parseMessage: function (原文) { return {} },
    isMvuData: function (x) { return !!(x && typeof x === 'object' && x.stat_data) },
    /* 有的卡会调这个拿「这份数据是哪个消息的」 */
    getMessageId: function () { return window.getCurrentMessageId() }
  };
  window.Mvu = Mvu;
  /* 有的卡写 `window.MVU` 大写 */
  window.MVU = Mvu;

  /* 变量一变就广播 —— 卡里 eventOn(VARIABLE_UPDATE_ENDED) 靠这个刷新界面 */
  好了(function (api) {
    try {
      api.events.on('messages.changed', function () { 刷() });
      api.events.on('agent.run.finished', function () { 刷() });
    } catch (e) {}
  });
  function 刷() { 要().then(function (api) { if (!api) return; return api.variables.getState().then(function (s) { 发(MVU更新完, 包(s)) }) }).catch(function () {}) }

  window.eventOn = 接;
  window.eventOnce = function (名, fn) { var 解 = null; 解 = 接(名, function (x) { 摘(名, fn); if (解) 解(); fn(x) }); return 解 };
  window.eventEmit = function (名) { var 参 = Array.prototype.slice.call(arguments, 1); 发(名, 参.length > 1 ? 参 : 参[0]) };
  window.eventRemoveListener = 摘;
  window.eventOff = 摘;

  /* ============================================================
     **跨帧采集：把整段聊天从父窗口读出来。**
     ------------------------------------------------------------
     用户报的：「ai回复后，又出现和开场白一样的界面，需要输入名字」
     「还显示等待剧情的黑屏界面」「变量查看器，0层」

     **这一层原来只知道自己那一条消息。** 而这类卡的界面是
     「把整段聊天渲染出来的一个游戏」：它调 getChatMessages() 拿历史、
     调 getLastMessageId() 拿楼层号。只给一条 → 它以为剧情是空的 →
     显示「等待剧情内容...」；楼层号给 0 → 变量查看器显示 0 层。

     **整段聊天就在父窗口的 DOM 里**（同源，能直接读）：
       · 每条消息是一个 `<div class="message-flow-row" data-index="N">`
       · 富消息那条里挂着一个 `iframe.rich-message-frame`
       · React 把消息对象挂在 DOM 节点的 `__reactFiber$…` 上 ——
         `content` / `role` / `messageIndex` / `conversationId` 都在那儿

     三层退路（哪层能用用哪层）：
       ① fiber 上的消息对象（最全：角色 / 正文 / 变量 / 对话号）
       ② 行里 iframe 的 srcdoc（里面有我们自己的原文盒 —— 正文就在那儿）
       ③ 行里的文字（玩家那条一般就是普通 DOM 文字）

     **采不到就返回 null** —— 原生作者页面那条路不受影响（那边有真接口）。
     ============================================================ */
  function 我的帧() { try { return window.frameElement || null } catch (e) { return null } }
  function 我的文档() {
    var f = 我的帧()
    if (!f) return null
    try { return f.ownerDocument || (f.parentNode && f.parentNode.ownerDocument) || null } catch (e) { return null }
  }
  function 纤维键(el) {
    try {
      var ks = Object.keys(el)
      for (var i = 0; i < ks.length; i++) {
        if (ks[i].indexOf('__reactFiber$') === 0 || ks[i].indexOf('__reactInternalInstance$') === 0) return ks[i]
      }
    } catch (e) {}
    return null
  }
  function 从纤维找消息(el) {
    var k = 纤维键(el)
    if (!k) return null
    var f = el[k]
    for (var n = 0; f && n < 40; n++) {
      var p = f.memoizedProps
      if (p) {
        if (p.message && typeof p.message === 'object' && typeof p.message.role === 'string') return { 条: p.message }
        var 们 = p.messages || p.items
        if (Array.isArray(们) && 们.length && 们[0] && typeof 们[0].role === 'string') return { 全: 们 }
      }
      f = f.return
    }
    return null
  }
  function JSON读(文) { try { var v = JSON.parse(String(文 || '')); return (v && typeof v === 'object') ? v : null } catch (e) { return null } }
  function 从帧取(row) {
    var f = null
    try { f = row.querySelector ? row.querySelector('iframe.rich-message-frame') : null } catch (e) {}
    if (!f) return null
    var sr = ''
    try { sr = String(f.getAttribute('srcdoc') || '') } catch (e) {}
    if (!sr) return null
    var m = /<script[^>]*id=["']eleckoi-原文["'][^>]*>([\s\S]*?)<\/script>/i.exec(sr)
    var mv = /<script[^>]*id=["']eleckoi-变量快照["'][^>]*>([\s\S]*?)<\/script>/i.exec(sr)
    var 文 = m ? m[1] : ''
    if (文.indexOf('$&') >= 0 && 文.trim() === '$&') 文 = ''
    return { 文: 文, 变量: mv ? JSON读(mv[1]) : null }
  }
  var 聊天缓存 = null
  var 聊天缓存时 = 0

  /* ============================================================
     **采集结果要跨帧、也要跨「切走再回来」活下来。**
     ------------------------------------------------------------
     用户报的：「一切出去这个页面，就变成了等待剧情，不切出去没事」

     **为什么切走会坏**：这一层是**读父窗口的 DOM** 拿整段聊天的
     （`.message-flow-row`）。而切走的时候 ElecKoi 会把消息列表
     **卸掉**（虚拟列表 / 换页）—— 于是采到 0 行。
     卡一看「没有历史」，就显示「等待剧情内容...」，然后一片黑。

     不切走就一直是好的：应用手上那份数据还在。
     **所以这不是「加载失败」，是「读不到就当成空的」。**

     修法：把每次采成功的整段聊天落到 localStorage
     （和「跨帧变量」一个道理：同源，整段对话共用一个存储）。
     采不到的时候用缓存顶上 —— **绝不用「空」去覆盖已知的好数据**。

     **键必须带对话号。** 原来按「父窗口地址」分，理由是「不同对话是不同页面」
     —— 这条前提是错的：宿主切对话是在同一个窗口里原地换
     （`modules/chat/hooks/useChatSessions.js:310 loadChat` → setSessionId +
     replaceChatMessages，不碰 window.location）。地址不变，键就不变，
     于是「新对话 B 的消息列表还没渲染出来的那一下」会读到 A 的 80 条，
     卡就在 B 里演 A 的剧情。

     所以：**有对话号才给键；没有就不读不写**（调用方拿到空串就停）。
     老前缀 `eleckoi.聊天缓存` 一并换成 `eleckoi.聊天缓存2.`：
     作者说没有老卡、不用兼容，旧键读不到 = 自然失效，不写迁移脚本。
     ============================================================ */
  var 聊天存档键缓 = ''
  var 聊天存档键号 = ''
  var 聊天落盘于 = 0
  function 聊天存档键() {
    var 号 = 当前对话号()
    if (!号) return ''
    if (聊天存档键缓 && 聊天存档键号 === 号) return 聊天存档键缓
    聊天存档键号 = 号
    聊天存档键缓 = 'eleckoi.聊天缓存2.' + 号
    /* 换了对话号 —— 盘缓存是上一个对话的，作废 */
    盘缓存 = null
    盘读于 = 0
    return 聊天存档键缓
  }
  /* **这次的列表是不是「旧存档的开头」？**
     ------------------------------------------------------------
     坑：父窗口是**虚拟列表**，滚动/换页时只渲染一段。采到 3 行就落盘，
     那份 80 条的存档就被 3 条盖掉了 —— 串档玩家会察觉，**丢档不会**：
     昨天打到道馆，今天回到新手村，而且找不回来。所以这里必须挡。

     三条**同时成立**才挡（缺一条就会把玩家真的删消息也挡了）：
       ① 新数据比旧存档短
       ② 新数据逐条等于旧存档的开头（id 相同；没有 id 就比楼层号）
       ③ 旧存档的尾巴在新数据最后一条之后（= 那段压根没渲染出来）
     只按「更短」挡 → 玩家删了几条就永远删不掉；
     只按「前缀」挡 → 同前缀但确实被替换的情况（例如重新生成）会挡住。

     **这条判据漏一种情况，是故意的，别当 bug 修。**
     ------------------------------------------------------------
     ElecKoi 的删除是「从某条删到结尾」（deleteMessagesFrom）——
     所以「玩家把尾巴删光」和「虚拟列表只渲染了开头」在数据上长得一模一样，
     三条判据全中，这次就不覆盖。

     ① 会漏掉什么：**「从某条删到结尾」这种删法不会同步进存档。**
     ② 代价是什么：存档里会留着几条**已经被玩家删掉的旧话**，
        在列表被卸掉的时候（虚拟列表/换页）还会被当成历史显示出来。
     ③ 为什么选这个方向：**丢档不可逆**（80 条被 3 条盖掉，玩家进度就没了，
        找不回来）；**显示旧话可逆**（看得见、能再删一次、玩家自己会说）。
        不可逆的错永远优先于可逆的错 —— 所以宁可留着长的。

     想判得更准，唯一的硬判据是「这个对话一共几条」；
     富消息 iframe 里没有接口，拿不到。**拿不到就别用概率去猜** ——
     猜错的时机没有规律，比一个写得明明白白的漏洞更难查。
     这段注释要是被人删了，就等于把丢档放回来。 */
  function 只是旧档的开头(行, 键) {
    try {
      var s = localStorage.getItem(键)
      if (!s) return null
      var 包 = JSON.parse(s)
      var 旧 = 包 && 包.行
      if (!旧 || !旧.length || 旧.length <= 行.length) return null
      for (var i = 0; i < 行.length; i++) {
        var a = 行[i], b = 旧[i]
        if (!b) return null
        if (a.id && b.id) { if (String(a.id) !== String(b.id)) return null }
        else if (Number(a.号) !== Number(b.号)) return null
      }
      var 新尾 = Number(行[行.length - 1].号)
      var 旧尾 = Number(旧[旧.length - 1].号)
      if (!isFinite(新尾) || !isFinite(旧尾) || !(旧尾 > 新尾)) return null
      return { 旧条数: 旧.length }
    } catch (e) { return null }
  }
  function 存聊天(果) {
    var 键 = 聊天存档键()
    if (!键) { 没号提示('聊天存档'); return }
    try {
      if (!果 || !果.length) return
      /* **留最近 80 条、每条最多 3 万字** —— 老对话可能很长，
         而 localStorage 就那么点地方，塞不下就整条丢，反而更坏。 */
      var 行 = []
      for (var i = Math.max(0, 果.length - 80); i < 果.length; i++) {
        var x = 果[i]
        行.push({ 号: x.号, 角色: x.角色, 文: String(x.文 || '').slice(0, 30000), 变量: x.变量 || null, id: x.id })
      }
      var 更全 = 只是旧档的开头(行, 键)
      if (更全) {
        聊天落盘于 = Date.now()
        try {
          console.info('[酒馆兼容层] 这次只渲染出 ' + 行.length + ' 条（存档里有 ' + 更全.旧条数
            + ' 条，尾巴还在窗口外），不覆盖存档')
        } catch (e) {}
        return
      }
      var 包 = { 时: Date.now(), 对话号: 果.对话号 || '', 行: 行 }
      localStorage.setItem(键, JSON.stringify(包))
      聊天落盘于 = Date.now()
    } catch (e) {
      /* 塞不下就把老的清掉再试一次，还不行就算了（不能因为存档把卡弄死） */
      try { localStorage.removeItem(键) } catch (e2) {}
    }
  }
  var 盘缓存 = null
  var 盘读于 = 0
  /* 我这一帧还在不在父窗口的文档里。
     切对话时旧帧是先被卸下、再被回收的：这中间它还活着、还会轮询，
     而父窗口此时已经是新对话（甚至一行都没有）—— 这种时候绝不能回读存档。 */
  function 我已卸下() {
    try {
      var d = 我的文档(), f = 我的帧()
      if (!d || !f || typeof d.contains !== 'function') return false
      return !d.contains(f)
    } catch (e) { return false }
  }
  function 读聊天档() {
    var 今 = Date.now()
    if (盘缓存 !== null && 今 - 盘读于 < 2000) return 盘缓存
    var 键 = 聊天存档键()
    /* 不知道是哪个对话 → 手里这段「别人的历史」一条都不能给。
       这就是「B 里读到 A 的 80 条」那条路的入口，现在直接堵死。 */
    if (!键) { 没号提示('聊天存档'); return null }
    var 果 = null
    try {
      var s = localStorage.getItem(键)
      if (s) {
        var 包 = JSON.parse(s)
        /* 超过一天就不用 —— 隔了一天再进来，宁可从头采也不要用陈旧数据。 */
        if (包 && 包.行 && 包.行.length && (今 - Number(包.时 || 0) < 86400000)) {
          果 = 包.行
          果.对话号 = 包.对话号 || ''
        }
      }
    } catch (e) {}
    盘缓存 = 果
    盘读于 = 今
    return 果
  }
  function 采聊天() {
    var 今 = Date.now()
    if (聊天缓存 && 今 - 聊天缓存时 < 1500) {
      /* 缓存里的对话号和「现在在哪个对话」对不上 → 这是切对话之前的残影，别用 */
      if (!记下对话号 || !聊天缓存.对话号 || 聊天缓存.对话号 === 记下对话号) return 聊天缓存
    }
    var doc = 我的文档()
    if (!doc || !doc.querySelectorAll) return 读聊天档()
    var 行们 = null
    try { 行们 = doc.querySelectorAll('.message-flow-row') } catch (e) { return 读聊天档() }
    /* **父窗口里一条都没有 = 列表被卸掉了**（切走、还没渲染完），
       不是「这段对话是空的」。用存档顶上。
       —— 但「我自己也被卸掉了」时不顶：那说明这一帧已经不属于当前对话
       （切对话时旧帧会先被卸下、再被回收），拿存档顶上等于在新对话里演旧剧情。 */
    if (!行们 || !行们.length) {
      if (我已卸下()) {
        try { console.info('[酒馆兼容层] 这一帧已经从父窗口的列表里卸下来了，不再回读存档（换对话了）') } catch (e) {}
        return null
      }
      return 读聊天档()
    }
    var 果 = []
    var 对话 = ''
    for (var i = 0; i < 行们.length; i++) {
      var row = 行们[i]
      var 号 = i
      try {
        var a = row.getAttribute('data-index')
        if (a !== null && a !== '' && isFinite(Number(a))) 号 = Number(a)
      } catch (e) {}
      var 条 = null
      var 纤 = 从纤维找消息(row)
      if (纤 && 纤.全) {
        /* 整个列表都拿到了 —— 直接用，最省事也最准 */
        var 全2 = 纤.全
        for (var k = 0; k < 全2.length; k++) {
          var mm = 全2[k]
          if (!mm || typeof mm.role !== 'string') continue
          if (!对话 && mm.conversationId) 对话 = String(mm.conversationId)
          果.push({
            号: (mm.messageIndex !== undefined && isFinite(Number(mm.messageIndex))) ? Number(mm.messageIndex) : k,
            角色: String(mm.role),
            文: String(mm.content || mm.displayContent || ''),
            变量: JSON读(mm.variableStateJson),
            id: mm.id ? String(mm.id) : ('m' + k)
          })
        }
        break
      }
      if (纤 && 纤.条) {
        var m2 = 纤.条
        if (m2.conversationId && !对话) 对话 = String(m2.conversationId)
        条 = {
          号: (m2.messageIndex !== undefined && isFinite(Number(m2.messageIndex))) ? Number(m2.messageIndex) : 号,
          角色: String(m2.role || 'assistant'),
          文: String(m2.content || m2.displayContent || ''),
          变量: JSON读(m2.variableStateJson),
          id: m2.id ? String(m2.id) : ('m' + 号)
        }
      }
      if (!条) {
        var 帧取 = 从帧取(row)
        if (帧取) 条 = { 号: 号, 角色: 'assistant', 文: 帧取.文, 变量: 帧取.变量, id: 'm' + 号 }
      }
      if (!条) {
        var 文 = ''
        try { 文 = String(row.innerText || row.textContent || '').replace(/\s+/g, ' ').trim() } catch (e) {}
        if (文) 条 = { 号: 号, 角色: 'user', 文: 文, 变量: null, id: 'm' + 号 }
      }
      if (条) 果.push(条)
    }
    if (!果.length) return 读聊天档()
    果.对话号 = 对话
    /* 这一批是从**当前渲染出来的行**里采的，行上的对话号最可信 ——
       记下来，钥匙跟着它走（切了对话时靠这一句把钥匙换过去）。 */
    if (对话) 记对话号(对话)
    聊天缓存 = 果
    聊天缓存时 = 今
    /* 落盘（限流：三秒一次就够，别每读一次写一次） */
    if (今 - 聊天落盘于 > 3000) 存聊天(果)
    return 果
  }
  function 聊天条() {
    var 采 = 采聊天()
    if (!采 || !采.length) return null
    return 采.map(function (x) {
      return {
        message_id: x.号, id: x.id,
        name: x.角色 === 'user' ? '{{user}}' : '{{char}}',
        role: x.角色, is_user: x.角色 === 'user',
        mes: x.文, message: x.文, content: x.文,
        variables: x.变量 || {},
        extra: {}, swipes: [], swipe_id: 0
      }
    })
  }
  /* ============================================================
     **盯着父窗口的消息列表 —— 一有动静就通知卡。**
     ------------------------------------------------------------
     用户报的：「ai开始回复的时候，就变成等待剧情了，而新的回复也是等待剧情。
               打开编辑，回复内容有正常的文本，但是就是显示等待剧情。」

     **卡在等一个信号。** 它自己的代码是这样的（从卡里读出来的）：

       eventOn(tavern_events.GENERATION_ENDED, () => {
         console.info('[GameContext] 收到 GENERATION_ENDED，刷新数据')
         setTimeout(() => { 刷新(); ... 读最后一条 ... }, 500)
       })

     酒馆里这个事件是宿主发的；**富消息里没人发** ——
     于是：AI 一开始回复，新的帧跑起来，读到一条还没写完的消息 →
     显示「等待剧情内容...」；写完了也**没人告诉它重读** → 一直等着。

     **修法：自己发。** 这一层是唯一同时看得见「父窗口的消息列表」
     和「卡的事件订阅」的人，所以由它盯着列表、变化时补发这几个事件：

       generation_ended   回复写完（列表最后一行的状态不再是 streaming）
       message_received   多了一条
       chat_changed       条数变了

     **只认「已写完」的那一下**（status 不是 streaming）——
     边写边发会把卡叫醒几十次，每次都要重读整段聊天，白烧。
     ============================================================ */
  function 列表指纹() {
    var doc = 我的文档()
    if (!doc || !doc.querySelectorAll) return ''
    var 行们 = null
    try { 行们 = doc.querySelectorAll('.message-flow-row') } catch (e) { return '' }
    if (!行们 || !行们.length) return ''
    var 末 = 行们[行们.length - 1]
    /* **只取长度和状态，不复制正文** —— 这类卡一条消息的正文能有几 MB，
       每一次轮询都去拿整串的话，光复制字符串就够卡的。 */
    var 文长 = -1, 态 = ''
    var 纤 = 从纤维找消息(末)
    if (纤 && 纤.条) { 文长 = String(纤.条.content || '').length; 态 = String(纤.条.status || '') }
    else if (纤 && 纤.全 && 纤.全.length) {
      var 尾 = 纤.全[纤.全.length - 1]
      文长 = String((尾 && 尾.content) || '').length
      态 = String((尾 && 尾.status) || '')
    } else {
      try { 文长 = String(末.innerText || '').length } catch (e) {}
    }
    var 号 = ''
    try { 号 = String(末.getAttribute('data-index') || '') } catch (e) {}
    return 行们.length + '|' + 号 + '|' + 文长 + '|' + 态
  }
  var 上次指纹 = ''
  var 上次条数 = -1
  var 补发定 = null
  /* ============================================================
     **自检出口：`window.__eleckoi自检()`**
     ------------------------------------------------------------
     为什么要有这个：这个兼容层出过**一类很难看出来的错** ——
     「东西装上了、而且看着都对，但**从来没被调用过**」。
     最有名的一次（E-093）：

       if (…) return 解包(function () {})      ← 这行结尾没有分号
       (事件[名] = 事件[名] || []).push(fn)   ← 这行以 ( 开头

     JavaScript 不补分号，于是第二行被当成第一行**返回值的调用参数**。
     结果：**卡的每一个 eventOn 都静默失效**，一个监听都没注册上。
     没有任何报错，界面照样跑，就是该响应的地方永远没响应。

     这种东西只能靠**自己报出来**：所以给一个函数，谁都能问一句
     「你那边到底注册了几个监听、列表盯上了没有」。
     （检查脚本、我自己排查、以后接手的 AI 都用这一个口。）
     ============================================================ */
  window.__eleckoi自检 = function () { return {
    /* 「装的是哪一版」—— 查问题时第一个要问的。
       卡片里那份和磁盘那份不是一份过（这次就踩了），有指纹一眼看出来。 */
    版: 'eleckoi-tavern-shim-v1',
    原生页: !!原文,
    事件数: (function () { var n = 0; for (var k in 事件) if (事件[k]) n += 事件[k].length; return n })(),
    事件名: Object.keys(事件),
    盯列表: { 上次指纹: 上次指纹, 上次条数: 上次条数, 在等补发: !!补发定 },
    聊天条数: (function () { var c = 采聊天(); return c ? c.length : -1 })(),
    本地页盒: Object.keys(本地页表()),
    对话号: 当前对话号() || '(拿不到)',
    存档键: 聊天存档键() || '(拿不到对话号 —— 不读不写)',
    列表指纹: 列表指纹()
  } }
  function 盯列表() {
    if (!原文) return              /* 原生作者页面：那边有真接口，不用我们补 */
    var 印 = 列表指纹()
    if (!印) return
    if (印 === 上次指纹) return
    var 段 = 印.split('|')
    var 条数 = Number(段[0]) || 0
    var 态 = 段[3] || ''
    上次指纹 = 印
    /* 还在写 —— 记下指纹就走（等写完那一下再叫醒卡） */
    if (态 === 'streaming') { 上次条数 = 条数; return }
    var 多了 = 上次条数 >= 0 && 条数 > 上次条数
    上次条数 = 条数
    /* **等一小会儿再发** —— 让父窗口那边把这一条的正文写完，
       免得卡被叫醒了、读到的还是半截。 */
    if (补发定) clearTimeout(补发定)
    补发定 = setTimeout(function () {
      补发定 = null
      try { 发('generation_ended', { type: 'generation_ended' }) } catch (e) {}
      /* **`message_updated` 也要发。**
         这一条同样是「卡在听、我们没发」——租借男友那张卡的主刷新路径之一就是它：

           eventOn(tavern_events.MESSAGE_UPDATED, e => { 刷新(e) })

         它在酒馆里的意思是「某一条消息的内容变了」（写完、改过、重roll 过）。
         我们这边「列表指纹变了」正是这件事 —— 所以该发。 */
      try { 发('message_updated', { type: 'message_updated' }) } catch (e) {}
      if (多了) {
        try { 发('message_received', { type: 'message_received' }) } catch (e) {}
        try { 发('chat_changed', { type: 'chat_changed' }) } catch (e) {}
      }
      记一笔('通知卡', '回复写完' + (多了 ? '，多了一条' : '') + '（第 ' + 条数 + ' 条）')
    }, 350)
  }
  /* 第一次先记个底，免得刚装载就误报一次「多了一条」 */
  setTimeout(function () { 上次指纹 = 列表指纹(); var d = 上次指纹.split('|'); 上次条数 = Number(d[0]) || -1 }, 1500)
  setInterval(盯列表, 800)

  function 我的号(兜底) {
    var f = 我的帧()
    if (f && f.closest) {
      try {
        var row = f.closest('.message-flow-row')
        if (row) {
          var a = row.getAttribute('data-index')
          if (a !== null && a !== '' && isFinite(Number(a))) return Number(a)
        }
      } catch (e) {}
    }
    /* 退而求其次：采集结果里找「正文和我这条一样」的那条 */
    try {
      var 采 = 采聊天()
      if (采 && 采.length && 原文) {
        for (var i = 0; i < 采.length; i++) if (采[i].文 && 采[i].文 === 原文) return 采[i].号
      }
    } catch (e) {}
    return (兜底 === undefined ? 0 : 兜底)
  }

/* ---------- 消息 ---------- */
  /* ---------- 消息 ---------- */
  function 转消息(m, i) {
    var 文 = String((m && (m.displayContent || m.content)) || '');
    return {
      message_id: i, id: (m && m.id) || String(i), name: (m && m.role === 'user') ? '{{user}}' : '{{char}}',
      role: (m && m.role) || 'assistant', is_user: !!(m && m.role === 'user'),
      mes: 文, message: 文, content: 文, extra: {}, swipes: [], swipe_id: 0
    };
  }
  /* 尽力猜一下「这是第几条消息」—— 拿不到就用 0。 */
  var 楼层号 = (function () {
    try {
      var fe = window.frameElement
      if (!fe) return 0
      var p = fe, 深 = 0
      while (p && 深 < 8) {
        var ks = p.getAttributeNames ? p.getAttributeNames() : []
        for (var i = 0; i < ks.length; i++) {
          if (/message/i.test(ks[i]) && /id|index|seq|order/i.test(ks[i])) {
            var v = Number(String(p.getAttribute(ks[i]) || '').replace(/[^0-9]/g, ''))
            if (isFinite(v)) return v
          }
        }
        p = p.parentElement
        深 += 1
      }
    } catch (e) {}
    return 0
  })()

  function 造一条(id) {
    return { message_id: id, id: 'm' + id, name: '{{char}}', role: 'assistant', is_user: false,
      mes: 原文, message: 原文, content: 原文, variables: 快照 || {}, extra: {}, swipes: [], swipe_id: 0 }
  }
  /* 富消息里我们手上只有「这一条」。范围怎么问都给它这一条 ——
     楼层编号在富消息里本来就对不上（拿不到真实序号），
     宁可能把正文渲染出来，也不要因为编号对不上而空着。 */
  /* ============================================================
     **按范围挑消息。**
     ------------------------------------------------------------
     卡问的写法有好几种，实测这张卡用的是 `getChatMessages(`${o}-${n}`)`
     （字符串区间，如 "2-5"）；别的卡会直接给一个数字。

     **按「楼层号」挑，不是按数组下标** —— 采集来的序号可能不从 0 开始
     （翻过历史、删过消息的对话就是这样）。
     ============================================================ */
  function 掐范围(全, 范围, 选) {
    var r = String(范围 === undefined || 范围 === null ? '' : 范围).trim()
    var 起 = 0, 止 = Infinity
    if (r === 'latest') { 起 = 止 = 全.length ? 全[全.length - 1].message_id : 0 }
    else if (r && r !== 'all') {
      var m = /^(-?\d+)?\s*-\s*(-?\d+)?$/.exec(r)
      if (m) {
        起 = (m[1] === undefined || m[1] === '') ? 0 : Number(m[1])
        止 = (m[2] === undefined || m[2] === '') ? Infinity : Number(m[2])
      } else {
        var n = Number(r)
        if (isFinite(n)) 起 = 止 = n
      }
    }
    var 果 = 全.filter(function (x) { return x.message_id >= 起 && x.message_id <= 止 })
    if (选 && 选.reverse) 果 = 果.slice().reverse()
    return 果
  }
  function 按范围取(范围, 选) {
    var 全 = 聊天条()
    if (全 && 全.length) return 掐范围(全, 范围, 选)
    return [造一条(我的号(楼层号))]
  }

  window.getChatMessages = function (范围, 选) {
    /* ① **跨帧采集**（见上面那段）：整段聊天就在父窗口的 DOM 里。
       这类卡的界面是「整段历史渲染出来的一个游戏」，只给它这一条，
       它就会一直显示「等待剧情内容...」。
       而且必须**同步**返回数组 —— 卡的写法是 `getChatMessages(e)[0]` 直接下标。 */
    var 全 = 聊天条()
    if (全 && 全.length) return 掐范围(全, 范围, 选)
    /* ② 采不到（原生作者页面、或者父窗口结构变了）：手上只有这一条 */
    if (原文) return [造一条(我的号(楼层号))]
    /* ③ 有真接口就用真接口 */
    return 要().then(function (api) {
      if (!api) return [];
      return api.messages.list().then(function (们) {
        return 掐范围((们 || []).map(转消息), 范围, 选);
      });
    });
  };
  window.setChatMessages = function () { return Promise.resolve([]) };
  window.createChatMessages = function () { return Promise.resolve([]) };
  window.deleteChatMessages = function () { return Promise.resolve() };
  /* ============================================================
     **这两个必须同步返回数字 —— 酒馆助手里它们就是同步的。**
     ------------------------------------------------------------
     用户报的：「道渊，最终创建角色，开启仙途点了后，没反应了」

     道渊的按钮是这么写的（把卡里的 JS 读出来的）：

       const currentMessageId = getCurrentMessageId();
       const startCommand = `${sysMessage} | /cut ${currentMessageId} | /trigger`;
       triggerSlash(startCommand);

     **注意它没有 await。** 而这一层原来返回的是 Promise ——
     于是拼出来的是 `/cut [object Promise]`，后面那串就废了。

     （原来的写法是「等 API 来了再回答」，方向就错了：
      这两个函数在酒馆里是**当场**给一个数字的，卡不会等。）

     改成：手上有答案就直接给数字。富消息里「这一条」就是最后一条；
     有 API 的话维护一个楼层数缓存（后台刷新），照样同步答。
     ============================================================ */
  var 楼层数缓 = -1
  function 刷楼层数() {
    要().then(function (api) {
      if (!api || !api.messages || !api.messages.list) return
      return api.messages.list().then(function (们) { 楼层数缓 = (们 || []).length - 1 })
    }).catch(function () {})
  }
  window.getLastMessageId = function () {
    /* ① 采到了整段聊天 —— 用**真的**楼层号（原来是满嘴 0） */
    var 采 = 采聊天()
    if (采 && 采.length) {
      var 大 = -1
      for (var i = 0; i < 采.length; i++) if (采[i].号 > 大) 大 = 采[i].号
      if (大 >= 0) return 大
    }
    if (原文) return 我的号(楼层号)
    if (楼层数缓 >= 0) return 楼层数缓
    刷楼层数()          /* 还不知道 —— 顺手去问一下，这一次先按「空对话」答 */
    return -1
  };
  /* **我是第几条** —— 采得到就用真的，采不到退回「最后一条」。
     卡里「变量查看器显示 0 层」就是这里只给 0 造成的。 */
  window.getCurrentMessageId = function () {
    var 采 = 采聊天()
    if (采 && 采.length) { var n = 我的号(-1); if (n >= 0) return n }
    return window.getLastMessageId()
  };

  /* ============================================================
     **斜杠命令**
     ------------------------------------------------------------
     这是重前端卡跟玩家说话的主要方式 —— 按钮一按就发。
     实测（无限人生）「创建」按钮按下之后「角色已发送！」，然后没动静了：

       triggerSlash('/send ' + safeMessage + '|/trigger')

     **两个坑，都在这儿踩过：**
       ① 酒馆的命令分隔符是 **| （单竖线）**，不是 ||。
          原来按 || 切，整条被当成一个命令，
          '/send' 的参数里就带上了 '|/trigger' 这段字面量。
       ② /trigger 没实现 —— 卡靠它让 AI 开始回话。

     还有一处映射要对：/send 不该是「填进输入框再点发送」。
     ElecKoi 的 chat.send() 是**发消息并且直接起生成**，
     这才是酒馆 /send + /trigger 合起来那件事。
     ============================================================ */
  /* 按 | 切命令，但 \| 是转义（卡自己会把正文字符里的 | 先换成 ｜） */
  function 切命令(命令) {
    const 一 = String(命令 == null ? '' : 命令)
    const 段 = []
    let 现 = ''
    for (let i = 0; i < 一.length; i += 1) {
      const c = 一[i]
      if (c === '\\' && 一[i + 1] === '|') { 现 += '|'; i += 1; continue }
      if (c === '|') { 段.push(现); 现 = ''; continue }
      现 += c
    }
    段.push(现)
    return 段.map((s) => s.trim()).filter(Boolean)
  }

  function 跑一条(api, 一) {
    const m = /^\s*\/([\w-]+)\s*([\s\S]*)$/.exec(一)
    /* 不是斜杠命令 —— 酒馆里这表示「直接当话发出去」 */
    if (!m) {
      const 话 = String(一 || '').trim()
      if (!话) return Promise.resolve()
      return api.chat && api.chat.send
        ? api.chat.send(话).then(function () {})
        : api.input.set(话).then(function () { return api.input.send() })
    }
    const 名 = m[1].toLowerCase()
    const 参 = m[2]
    try { 记一笔('跑命令 /' + 名, String(参).slice(0, 120)) } catch (e) {}
    /* 这几个都是「说一句话」：ElecKoi 的 chat.send 一步到位 */
    if (名 === 'send' || 名 === 'sendas') {
      if (!String(参).trim()) return Promise.resolve()
      return api.chat && api.chat.send
        ? api.chat.send(参).then(function () {})
        : api.input.set(参).then(function () { return api.input.send() })
    }
    /* /trigger /gen /continue：让 AI 开口。
       已经发过消息的（ElecKoi 里 chat.send 就带生成）→ 不用再来一次。 */
    if (名 === 'trigger' || 名 === 'gen' || 名 === 'continue' || 名 === 'impersonate') {
      return Promise.resolve()
    }
    /* ============================================================
       ** /sys 是「发一条系统消息」，不是「填进输入框」。**
       ------------------------------------------------------------
       原来把它和 /setinput 归成一类了 —— 只填不发，卡就永远等不到回复。
       道渊的 `开启仙途` 走的就是 /sys。
       ============================================================ */
    if (名 === 'sys' || 名 === 'sysgen') {
      if (!String(参).trim()) return Promise.resolve()
      return api.chat && api.chat.send
        ? api.chat.send(参).then(function () {})
        : api.input.set(参).then(function () { return api.input.send() })
    }
    /* /setinput 才是「填进输入框，但不发」 */
    if (名 === 'setinput') {
      return api.input.set(参).then(function () {})
    }
    if (名 === 'echo') { try { console.log('[卡 /echo]', 参) } catch (e) {} return Promise.resolve() }
    /* 认识的但没法对应的，明确说一声，别静默 */
    try { console.log('[酒馆兼容层] 没实现的斜杠命令：/' + 名 + ' ' + String(参).slice(0, 60)) } catch (e) {}
    return Promise.resolve()
  }

  /* 没 API 时的降级：把要发的话复制到剪贴板，并弹个提示。
     **这是富消息 iframe 的硬限制** —— ElecKoi 给它的 bootstrap 只认
     rich-height 和 frontend-error 两种消息，没有「替我发一条」的通道。
     与其静默失败（用户以为卡坏了），不如让他一键粘贴。 */
  function 降级发送(文) {
    var 话 = String(文 || '').trim()
    if (!话) return
    try {
      var ta = document.createElement('textarea')
      ta.value = 话
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
      document.body.appendChild(ta)
      ta.focus(); ta.select()
      var 成 = false
      try { 成 = document.execCommand('copy') } catch (e) {}
      document.body.removeChild(ta)
      if (成) {
        弹('success', '这段内容已经复制好了，粘到输入框发出去就行')
        return
      }
    } catch (e) {}
    /* 复制不了就把它显示出来，让用户自己抄 */
    try {
      var d = document.createElement('div')
      d.textContent = '这段内容需要你手动发出去：' + 话.slice(0, 200)
      d.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;max-width:88vw;' +
        'padding:10px 14px;border-radius:9px;font:13px/1.6 system-ui,"Microsoft YaHei",sans-serif;color:#fff;' +
        'background:#b4552d;box-shadow:0 4px 14px rgba(0,0,0,.3);word-break:break-word'
      document.body.appendChild(d)
      setTimeout(function () { try { d.remove() } catch (e) {} }, 12000)
    } catch (e) {}
  }

  /* ============================================================
     **借父窗口的输入框把消息发出去。**
     ------------------------------------------------------------
     用户报的：「开场白，输入名字，点击确定后，一直提示：等待剧情内容...」

     卡的按钮就是这么写的（前端源码里读出来的）：

       await triggerSlash('/send ' + 名字)
       await triggerSlash('/trigger await=true')

     而富消息 iframe **没有发消息的通道** —— ElecKoi 给它的引导脚本只认
     rich-height 和 frontend-error 两种消息。原来是降级成「复制到剪贴板」，
     于是卡永远等不到 AI 的回复，一直停在「等待剧情内容...」。

     **但富消息 iframe 和父窗口是同源的**（都是 dsh-app://app），
     `window.parent.document` 够得着（实测能读到 709 个节点）。
     所以：找到父窗口的输入框，填进去，按发送。

     **怎么认输入框**：候选是所有可见的 textarea / contenteditable /
     input，按「够宽 + 靠下」排序取一个（聊天的输入框就在底下）。
     设置值要走**原生 setter + input 事件**，不然 React 不认账。

     **怎么确认发出去了**：看输入框有没有被清空。
     这是最可靠的信号，也避免「没发出去又重试一次」导致发两遍。
     ============================================================ */
  function 父文档() {
    try {
      if (!window.parent || window.parent === window) return null
      var d = window.parent.document
      if (d && typeof d.querySelectorAll === 'function') return d
    } catch (e) {}
    return null
  }
  /* ============================================================
     **阈值要分开：输入框大，按钮可能很小。**
     ------------------------------------------------------------
     踩过的：原来统一要求「宽 ≥ 40」，结果**发送按钮根本没被认出来** ——
     实测那个按钮是 31×21 的图标按钮，被这条卡掉了，
     于是填了字却发不出去（日志里是「按钮和回车都没反应」）。
     输入框仍然要够大（不然会认到搜索框那种小 input），
     按钮放到 10×10 就够 —— 真正的筛选靠下面「同一行 + 靠右」那两条。
     ============================================================ */
  function 看得见(el, 最小宽, 最小高) {
    try {
      var r = el.getBoundingClientRect()
      if (!r || r.width < (最小宽 || 10) || r.height < (最小高 || 10)) return false
      var cs = window.parent.getComputedStyle(el)
      if (cs && (cs.visibility === 'hidden' || cs.display === 'none')) return false
      if (cs && Number(cs.opacity) < 0.05) return false
      return true
    } catch (e) { return false }
  }
  function 找输入框() {
    var d = 父文档(); if (!d) return null
    var 们 = []
    try {
      们 = [].slice.call(d.querySelectorAll('textarea,[contenteditable="true"],[contenteditable=""],input[type="text"]'))
    } catch (e) { return null }
    var 好 = []
    for (var i = 0; i < 们.length; i++) {
      var el = 们[i]
      try { if (el.disabled || el.readOnly) continue } catch (e) { continue }
      if (!看得见(el, 120, 16)) continue        /* 输入框要够大，别认到小 input */
      var r = el.getBoundingClientRect()
      /* 聊天的输入框：够宽、靠下 */
      var 分 = r.width * Math.min(r.height, 300) + (r.top + r.height) * 2
      好.push({ el: el, 分: 分 })
    }
    if (!好.length) return null
    好.sort(function (a, b) { return b.分 - a.分 })
    return 好[0].el
  }
  function 炸事件(el, 名) {
    try { el.dispatchEvent(new window.parent.Event(名, { bubbles: true, cancelable: true })) } catch (e) {}
  }
  function 设值(el, 文) {
    try { el.focus() } catch (e) {}
    var w = window.parent
    if (el.isContentEditable) {
      var 成 = false
      try {
        var sel = w.getSelection()
        var rng = w.document.createRange()
        rng.selectNodeContents(el)
        sel.removeAllRanges()
        sel.addRange(rng)
      } catch (e) {}
      /* execCommand 虽然已废弃，但它是**让富文本编辑器认账**最省事的办法 */
      try { 成 = w.document.execCommand('insertText', false, 文) } catch (e) {}
      if (!成) { try { el.textContent = 文 } catch (e) {} }
    } else {
      var 描 = null
      try {
        var P = (el.tagName === 'TEXTAREA') ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype
        描 = Object.getOwnPropertyDescriptor(P, 'value')
      } catch (e) {}
      if (描 && 描.set) { try { 描.set.call(el, 文) } catch (e) { try { el.value = 文 } catch (e2) {} } }
      else { try { el.value = 文 } catch (e) {} }
    }
    炸事件(el, 'input')
    炸事件(el, 'change')
  }
  function 读输入(el) {
    try { return String(el.isContentEditable ? (el.textContent || '') : (el.value || '')).trim() } catch (e) { return '' }
  }
  function 敲回车(el) {
    var w = window.parent
    var 参 = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }
    try {
      ;['keydown', 'keypress', 'keyup'].forEach(function (名) { el.dispatchEvent(new w.KeyboardEvent(名, 参)) })
      return true
    } catch (e) { return false }
  }
  /* 找「发送」按钮：优先名字里写着发送的；其次「在输入框同一行、靠右」的那个 */
  function 找发送钮(el) {
    var d = 父文档(); if (!d) return null
    var 们 = []
    try { 们 = [].slice.call(d.querySelectorAll('button,[role="button"],[type="submit"]')) } catch (e) { return null }
    var r0 = el.getBoundingClientRect()
    var 好 = []
    for (var i = 0; i < 们.length; i++) {
      var b = 们[i]
      try { if (b.disabled) continue } catch (e) { continue }
      if (!看得见(b)) continue
      var 名 = String(b.getAttribute('aria-label') || b.title || b.innerText || b.textContent || '').trim()
      var r = b.getBoundingClientRect()
      var 同名 = /发送|send|submit/i.test(名)
      var 同行 = Math.abs((r.top + r.height / 2) - (r0.top + r0.height / 2)) < Math.max(60, r0.height)
      var 在右 = r.left > r0.left + r0.width * 0.6
      if (!同名 && !(同行 && 在右)) continue
      好.push({ b: b, 同名: 同名, 分: (同名 ? 1000 : 0) + (在右 ? 100 : 0) + (同行 ? 50 : 0) })
    }
    if (!好.length) return null
    好.sort(function (a, b) { return b.分 - a.分 })
    return 好[0]
  }
  function 发一条(文) {
    var 话 = String(文 || '').trim()
    if (!话) return Promise.resolve(false)
    if (!父文档()) { 记一笔('发送失败：够不到父窗口'); return Promise.resolve(false) }
    var el = 找输入框()
    if (!el) { 记一笔('发送失败：找不到输入框'); return Promise.resolve(false) }
    设值(el, 话)
    if (读输入(el) !== 话) { 记一笔('发送失败：值没填进去'); return Promise.resolve(false) }
    return new Promise(function (好) {
      var 钮 = 找发送钮(el)
      var 按过 = false
      if (钮) { try { 钮.b.click(); 按过 = true } catch (e) {} }
      var 等 = 0
      var 查 = setInterval(function () {
        等 += 1
        if (读输入(el) !== 话) { clearInterval(查); 记一笔('发送成功（按钮）'); 好(true); return }
        if (等 < 6) return
        clearInterval(查)
        /* **只在我们没点中「发送」按钮时才补一次回车。**
           点中了还补回车 = 冒着发两遍的风险，宁可说没发出去。 */
        if (按过 && 钮 && 钮.同名) { 记一笔('发送失败：点了「发送」但输入框没清空'); 好(false); return }
        敲回车(el)
        var 等2 = 0
        var 查2 = setInterval(function () {
          等2 += 1
          if (读输入(el) !== 话) { clearInterval(查2); 记一笔('发送成功（回车）'); 好(true); return }
          if (等2 < 8) return
          clearInterval(查2)
          记一笔('发送失败：按钮和回车都没反应')
          好(false)
        }, 250)
      }, 250)
    })
  }

  window.triggerSlash = function (命令) {
    return 要().then(function (api) {
      if (!api) {
        /* **富消息：走「借父窗口的输入框」那条路。** */
        var 段0 = []
        var 要发 = []
        try {
          段0 = 切命令(命令)
          段0.forEach(function (一) {
            /* ** /sys 也要算「要发的话」** —— 道渊的开局就是 /sys。
               （/sendas 是「以某人身份说」，在 ElecKoi 里就当归玩家说。） */
            var m = /^\s*\/(?:send|sendas|sys|sysgen)\s+([\s\S]*)$/i.exec(一)
            if (m && String(m[1]).trim()) 要发.push(m[1])
            /* /cut 是「删掉某条消息」—— 富消息里做不到，
               明确说一声，别让它静悄悄过去（卡以为删了，界面还在）。 */
            if (/^\s*\/cut\b/i.test(一)) {
              try { 记一笔('做不到 /cut（富消息里删不了消息）', String(一).slice(0, 40)) } catch (e) {}
            }
          })
        } catch (e) {}
        if (!要发.length) {
          /* /trigger、/gen 这类：富消息里没法触发，直接当成功 ——
             卡只等一个 Promise，不会去看结果。 */
          try { 记一笔('triggerSlash（富消息，无需动作）', 命令.slice(0, 60)) } catch (e) {}
          return Promise.resolve()
        }
        return 要发.reduce(function (链, 文) {
          return 链.then(function () {
            return 发一条(文).then(function (成) {
              if (!成) 降级发送(文)
              return null
            })
          })
        }, Promise.resolve())
      }
      const 段 = 切命令(命令)
      try { 记一笔('triggerSlash', 段.length + ' 条 → ' + 段.map(function (x) { return x.slice(0, 40) }).join(' | ')) } catch (e) {}
      return 段.reduce(function (链, 一) { return 链.then(function () { return 跑一条(api, 一) }) }, Promise.resolve())
        .then(function () { try { 记一笔('triggerSlash 完成', 段[0] ? 段[0].slice(0, 50) : '') } catch (e) {} })
        .catch(function (e) { try { 记一笔('triggerSlash 失败', e && e.message) } catch (e2) {} })
    })
  }
  /* 酒馆还有个 triggerSlashWith 的老名字，顺手给上 */
  window.triggerSlashWith = window.triggerSlash

  window.TavernHelper = { triggerSlash: window.triggerSlash, substitudeMacros: function (s) { return s } };

  /* ---------- 世界书 / 设定库 ---------- */
  function 抽条目(库) {
    var 果 = [];
    function 走(o, 前) {
      if (!o || typeof o !== 'object') return;
      var es = o.entries;
      if (Array.isArray(es)) es.forEach(function (e) { 果.push({ uid: e.id, name: e.title || e.name || '', comment: e.title || '', content: typeof e.content === 'string' ? e.content : JSON.stringify(e.content || ''), keys: (e.cond && e.cond.keywords) || [], disable: e.enabled === false, constant: ((e.flags || []).indexOf('always') >= 0), ...(e || {}) }) });
      Object.keys(o).forEach(function (k) { if (k !== 'entries') 走(o[k], k) });
    }
    走(库, '');
    return 果;
  }
  window.getLorebookEntries = function (名) {
    return 要().then(function (api) { if (!api) return []; return api.settingLibrary.current().then(function (库) { return 抽条目(库) }) });
  };
  window.getCharLorebooks = function () {
    return 要().then(function (api) { if (!api) return { primary: null, additional: [] }; return api.context.current().then(function (c) { return { primary: (c && c.characterId) || '当前角色', additional: [] } }) });
  };
  window.getCharWorldbookNames = function () {
    return 要().then(function (api) { if (!api) return { primary: null, additional: [] }; return api.context.current().then(function (c) { return { primary: (c && c.characterId) || '当前角色', additional: [] } }) });
  };
  window.getWorldbook = window.getLorebookEntries;

  /* ---------- 宏 ---------- */
  window.substitudeMacros = function (文) { return String(文 == null ? '' : 文) };
  window.getContext = function () {
    var 上下文 = { chat: [], characters: [], name1: '{{user}}', name2: '{{char}}', chatId: '', characterId: '', groupId: null, eventSource: null, extensionSettings: {}, chatMetadata: {} };
    return 上下文;
  };
  window.SillyTavern = {
    getContext: window.getContext,
    getRequestHeaders: function () { return { 'Content-Type': 'application/json' } },
    libs: {}
  };
  /* 有的卡读的是 window.SillyTavern.getContext()，有的直接 getContext() —— 都给了 */

  /* ---------- getMessageVar（EJS 模板里用，得同步） ---------- */
  /* ============================================================
     **这里的「快照」就是上面那个 —— 不要再 `var` 一遍。**
     ------------------------------------------------------------
     原来这里写着一句 `var 快照 = {}`。**同一个函数作用域**，
     所以它在装载时又把变量**清空了** —— 上面从盒子里读到的那份没了。

     一句话就够，症状还特别隐蔽：
       · 快照键初=3（上面读对了）
       · 紧接着变成 0（被这一句清掉）
       · 于是富消息里 getVariables() 永远返回空对象，
         卡里的状态栏、变量查看器全是「—」

     （复现台实测抓到：`快照键初=3　快照有吗=true　键=[]`。）

     **教训**：同一个作用域里 `var` 同一个名字，后一句会盖掉前一句。
     这种错不报错、不崩，只是「值莫名其妙是空的」。
     ============================================================ */
  function 刷新快照() {
    要().then(function (api) {
      if (!api) return
      return api.variables.getState().then(function (s) {
        /* **有内容才覆盖** —— 别拿一个空对象把盒子里读到的那份顶掉。 */
        if (s && typeof s === 'object' && Object.keys(s).length) 快照 = s
      })
    })
  }
  好了(刷新快照);
  window.getMessageVar = function (路, 选) {
    if (路 === undefined || 路 === null || 路 === '') return 快照;
    var 段 = String(路).split('.').filter(Boolean), 游 = 快照;
    for (var i = 0; i < 段.length; i++) {
      if (游 && typeof 游 === 'object' && 段[i] in 游) 游 = 游[段[i]];
      else return (选 && 选.defaults !== undefined) ? 选.defaults : undefined;
    }
    return 游;
  };
  window.setMessageVar = function (路, 值, o) {
    var 段 = String(路 || '').split('.').filter(Boolean), 游 = 快照;
    for (var i = 0; i < 段.length - 1; i++) { if (!游[段[i]] || typeof 游[段[i]] !== 'object') 游[段[i]] = {}; 游 = 游[段[i]] }
    if (段.length) 游[段[段.length - 1]] = 值;
    return 写变量(快照);
  };

  /* ---------- waitGlobalInitialized ---------- */
  window.waitGlobalInitialized = function (名) {
    if (名 && window[名]) return Promise.resolve();
    return 要().then(function (api) { return new Promise(function (好) { setTimeout(function () { 好() }, 0) }) });
  };

  /* ---------- toastr（酒馆那边弹提示用的） ---------- */
  function 弹(级, 文, 题, 选) {
    try {
      var d = document.createElement('div');
      d.textContent = String(文 == null ? '' : 文);
      d.style.cssText = 'position:fixed;right:14px;top:14px;z-index:2147483647;max-width:min(320px,60vw);padding:9px 13px;' +
        'border-radius:8px;font:13px/1.6 system-ui,\"Microsoft YaHei\",sans-serif;color:#fff;word-break:break-word;' +
        'box-shadow:0 4px 14px rgba(0,0,0,.28);opacity:0;transition:opacity .18s;' +
        'background:' + (级 === 'error' ? '#d9534f' : 级 === 'warning' ? '#e0a03d' : 级 === 'success' ? '#4f9d5b' : '#4a6fa5');
      document.body.appendChild(d);
      requestAnimationFrame(function () { d.style.opacity = '1' });
      setTimeout(function () { d.style.opacity = '0'; setTimeout(function () { try { d.remove() } catch (e) {} }, 250) }, 2600);
    } catch (e) {}
    return { close: function () {} };
  }
  /* **ElecKoi 自己带了 toastr 2.1.4**，别把真的盖掉。
     只有它不在的时候才用我这个小号替身。 */
  if (typeof window.toastr === 'undefined') {
    window.toastr = {
      info: function (文, 题, 选) { return 弹('info', 文, 题, 选) },
      success: function (文, 题, 选) { return 弹('success', 文, 题, 选) },
      warning: function (文, 题, 选) { return 弹('warning', 文, 题, 选) },
      error: function (文, 题, 选) { return 弹('error', 文, 题, 选) },
      clear: function () {}, remove: function () {},
      options: {}, subscribe: function () { return {} }
    };
  }
  if (typeof window.SillyTavern_toastr === 'undefined') window.SillyTavern_toastr = window.toastr;

  /* ============================================================
     **把 jQuery 的 .load() 修好**
     ------------------------------------------------------------
     好几张卡是这么写的（一条正则的替换就是这几行）：

       <body>
       <script>
       $('body').load('https://…/dist/home/index.html')
       <\/script>
       </body>

     即让 jQuery 去把**外部整页**拉进来塞进 body。

     **jQuery 自己那条路对 <script type="module"> 是坏的：**
     它把模块代码抽出来用 DOMEval 当**经典脚本**执行，
     而模块里的 `import … from 'https://…'` 在经典脚本里是语法错误
     —— 整段不执行。
     表现就是：界面出来了，但里面的东西全不动，
     报的还是"某个名字未定义"（因为它根本没跑到定义那一步）。
     （实测：租借男友 → eventOn is not defined；命定之诗 → getVariables is not defined）

     这里换一条路：**fetch → 解析 → 节点搬进 DOM → 脚本按原样重新挂**。
     重新挂的 <script> 保留了 type="module"，
     浏览器就会按模块原生执行，import 也走原生 —— 这才是它们本来该有的样子。

     （顺带：innerHTML 挂进去的 <script> 本来就**不会**执行，
       所以"搬完再逐个重挂"是必须的，不是多此一举。）
     ============================================================ */
  ;(function () {
    var JQ = window.jQuery || window.$;
    if (!JQ || !JQ.fn || typeof JQ.fn.load !== 'function') return;
    if (JQ.fn.load.__eleckoiFixed) return;

    /* 重挂脚本：同一个节点换一个新节点，属性原样带过去 */
    function 重挂脚本(根) {
      var 脚们 = [];
      try { 脚们 = Array.prototype.slice.call(根.querySelectorAll('script')) } catch (e) { return }
      for (var i = 0; i < 脚们.length; i++) {
        var 旧 = 脚们[i];
        if (旧.getAttribute('data-eleckoi-ran')) continue;
        var 新 = document.createElement('script');
        for (var a = 0; a < 旧.attributes.length; a++) {
          var 名 = 旧.attributes[a].name;
          if (名 === 'data-eleckoi-ran') continue;
          try { 新.setAttribute(名, 旧.attributes[a].value) } catch (e) {}
        }
        if (!新.getAttribute('type')) 新.type = 'text/javascript';
        新.setAttribute('data-eleckoi-ran', '1');
        if (旧.src) 新.src = 旧.src;
        else 新.text = 旧.textContent;
        try { 旧.parentNode.replaceChild(新, 旧) } catch (e) {}
      }
    }
    window.__eleckoi重挂脚本 = 重挂脚本;

    var 原load = JQ.fn.load;
    function 新load(url, 参, 回调) {
      /* 不是「一个网址」的用法（比如 .load(函数) 当 ready 用）就交回原版 */
      if (typeof url !== 'string') return 原load.apply(this, arguments);
      if (typeof 参 === 'function') { 回调 = 参; 参 = undefined }
      var 我 = this;
      /* ============================================================
         **先问本地页盒，再考虑网络。**
         ------------------------------------------------------------
         盒子是转换卡的时候塞进来的（外链内联.mjs 干的）：
         把那个页面整个拉下来、base64 存进卡里，运行期直接拿出来用。
         **卡里那一行 `.load(网址)` 一个字都不用改。**

         这一步必须在这儿做 —— 这个函数是**唯一**一个 `$.fn.load`
         包装器。（B35：曾经有两个，后装的那个把认得盒子那个盖掉了，
         于是盒子形同虚设，**通不通网决定能不能显示**。）

         命中就用本地那份；没命中才去 fetch（那就要看有没有网了）。
         ============================================================ */
      var 本地页 = 取本地页(url)
      var 链 = (本地页 === null
        ? fetch(url, { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.text();
          })
        : Promise.resolve(本地页)
      ).then(function (html) {
          var 文 = String(html || '');
          var 头 = '', 身 = 文;
          try {
            var d = new DOMParser().parseFromString(文, 'text/html');
            头 = d.head ? d.head.innerHTML : '';
            身 = d.body ? d.body.innerHTML : 文;
          } catch (e) {}
          /* 有选择器（.load(url + ' #id')）时按选择器取 —— 交回原版更稳 */
          if (/\s+[#.]?[\w-]+\s*$/.test(url) && /\s/.test(url.trim())) return 原load.call(我, url, 参, 回调);
          我.each(function () {
            var 宿主 = this;
            宿主.innerHTML = '';
            var 盒 = document.createElement('div');
            /* 样式先单独插成 <style>，免得 <link> 又被当成外链拦一下 */
            盒.innerHTML = 头 + 身;
            /* 把 <link rel=stylesheet> 换成内联 <style>：外链失败会连累整块 */
            var 链们 = Array.prototype.slice.call(盒.querySelectorAll('link[rel~="stylesheet"]'));
            链们.forEach(function (lk) {
              var 址 = lk.getAttribute('href');
              if (!址) { lk.parentNode.removeChild(lk); return }
              var st = document.createElement('style');
              st.setAttribute('data-from', 址);
              盒.insertBefore(st, lk);
              lk.parentNode.removeChild(lk);
              fetch(址, { cache: 'no-store' }).then(function (r2) { return r2.ok ? r2.text() : '' })
                .then(function (css) { st.textContent = String(css || '') })
                .catch(function () {});
            });
            while (盒.firstChild) 宿主.appendChild(盒.firstChild);
            重挂脚本(宿主);
          });
          if (typeof 回调 === 'function') { try { 回调.call(我[0], 文, 'success', {}) } catch (e) {} }
        })
        .catch(function (e) {
          console.warn('[酒馆兼容层] $().load(' + url + ') 失败：', e && e.message);
          if (typeof 回调 === 'function') { try { 回调.call(我[0], '', 'error', e) } catch (e2) {} }
        });
      return 我;
    }
    新load.__eleckoiFixed = 1;
    JQ.fn.load = 新load;
  })();

  /* ============================================================
     **环境兜底 —— 沙箱 iframe 里这几种东西会抛，而抛一次就全灭**
     ------------------------------------------------------------
     ElecKoi 的富消息是沙箱 iframe，而且它的启动代码里挂着：

       window.addEventListener('error', …report…)
       window.addEventListener('unhandledrejection', …report…)

     父窗口一收到 eleckoi:frontend-error，就**把整个界面换成错误框**。

     所以卡里任何一处小失败都会毁掉整块界面，实测撞到两种：

       ① 异世界重生录2：点选项就
          「Failed to execute 'writeText' on 'Clipboard': Document is not focused」
          —— navigator.clipboard 在没获得焦点的文档里必然失败。
       ② localStorage / sessionStorage 在沙箱里可能直接抛 SecurityError
          —— 卡拿它存设置，一访问就炸。

     这里把这两个换成**不会抛的版本**：
       剪贴板：先走原接口，失败退回 textarea + execCommand，再不行就静默放弃。
       存储：先探一下能不能用；不能就用内存顶上（存在这一次会话里）。
     ============================================================ */
  /* ============================================================
     **一个图片拉不到 → 整块界面被换成「加载失败」。**
     ------------------------------------------------------------
     用户报的（租借男友，手机端）：

       「突然界面消失，提示：互动消息加载失败：
         资源加载失败: https://i.postimg.cc/2Sn7KRSs/xian-qi.png」

     **根子是 ElecKoi 的引导脚本**（从它 asar 里逐行读出来的）：

       page.addEventListener('error', event => {
         if (event.target === page) report(event.error || new Error(event.message))
         else {
           const element = event.target
           if (element?.tagName) report(new Error(`资源加载失败：${'src' in element ? element.src : element.href}`))
         }
       }, true)

     父窗口一收到 `eleckoi:frontend-error`，**就把整个 iframe 换掉**：

       （ElecKoi 会把整块界面换成写着「互动消息加载失败：…」的一个框 ——
        它那个框的类名是 rich、message、error 三个词用连字符连起来）。

     **也就是说：一张图片加载失败 = 整张卡的界面没了。**
     而这在手机上是**必然会发生**的 —— 那张卡的界面里有 **545 个**
     postimg.cc 的外链图（头像、背景…），任何一个抖一下，整个界面就没了。
     用户描述的「反复切换退出才能完整正常」正是这个：
     重进一次，那几张图这次碰巧加载成功了，界面就全了。

     **怎么拦。** 引导脚本那个 addEventListener 比我们早注册（它在 head 里），
     同一个 target 同一个阶段**先注册的先跑** —— 我们没法在后面把它按掉。
     但它报出去那一下走的是 `page.parent.postMessage`（每次调用都重新取属性），
     同源 iframe 里我们能改它。**在出口那儿拦，是唯一拦得到的位置。**

     **三条规矩，只拦「资源」那一种：**

       ① 只认自己这一帧的消息（比 channel）—— 别的帧的不管
       ② 只丢「资源加载失败：…」这一种；
          脚本真的抛错（`event.target === page` 那条路）**照原样放行** ——
          那种是真问题，该报就得报
       ③ 丢掉的**记进我们自己的日志**，不至于查无对证

     为什么值得这么做：**ElecKoi 对这两种失败的处置一模一样**
     （都换掉整块界面），而它们的严重程度差着十万八千里 ——
     一张头像挂了 vs 界面代码崩了。
     这条已经写进给 ElecKoi 的反馈里了（第 2 条），
     但在他们改之前，卡得自己能活。
     ============================================================ */
  ;(function () {
    try {
      var 父 = window.parent
      if (!父 || 父 === window) return
      var 原pos = 父.postMessage
      /* 一页里每一条消息都是一个帧，别套第二层 */
      if (!原pos || 原pos.__eleckoi拦过) return
      var 通道 = ''
      try {
        var fe = window.frameElement
        var sr = fe && fe.getAttribute && fe.getAttribute('srcdoc')
        if (sr) {
          var m = /const\s+channel\s*=\s*["']([0-9A-Za-z_-]{8,})["']/.exec(sr)
          if (m) 通道 = m[1]
        }
      } catch (e) {}
      /* 通道读不到也拦 —— 退一步只按「消息形状」认（下面的 else 支）。 */
      var 该拦 = function (消息) {
        try {
          if (!消息 || typeof 消息 !== 'object') return false
          if (消息.type !== 'eleckoi:frontend-error') return false
          if (通道 && 消息.channel && 消息.channel !== 通道) return false
          return /^资源加载失败/.test(String(消息.message || ''))
        } catch (e) { return false }
      }
      var 包 = function () {
        var 参 = arguments
        try {
          var 一 = 参[0]
          /* **只处理对象**：字符串（被塞成 JSON 的）一律放行。 */
          if (一 && typeof 一 === 'object' && 该拦(一)) {
            try { 记一笔('资源没拉到（已拦下，界面保住了）', String(一.message || '').slice(0, 160)) } catch (e) {}
            return
          }
        } catch (e) {}
        return 原pos.apply(父, 参)
      }
      try { 包.__eleckoi拦过 = 1 } catch (e) {}
      /* **改的是父窗口的对象** —— 同源 srcdoc 才允许。
         不同源时这一句会抛，那就什么都不做，退回原来的行为
         （界面还是会被换掉，但至少不引入新问题）。 */
      父.postMessage = 包
      try { window.__eleckoi资源拦截 = 1 } catch (e) {}
    } catch (e) {}
  })();

  ;(function () {
    /* ---------- ① 剪贴板 ---------- */
    try {
      var 板 = navigator.clipboard;
      if (板) {
        var 兜底写字 = function (文) {
          try {
            var ta = document.createElement('textarea')
            ta.value = String(文 == null ? '' : 文)
            ta.setAttribute('readonly', '')
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
            document.body.appendChild(ta)
            ta.focus(); ta.select()
            var 行 = false
            try { 行 = document.execCommand('copy') } catch (e) {}
            document.body.removeChild(ta)
            return 行
          } catch (e) { return false }
        }
        if (typeof 板.writeText === 'function') {
          var 原写 = 板.writeText.bind(板)
          var 写字 = function (文) {
            return 原写(文).catch(function () {
              /* **不能把 reject 放出去** —— 放出去整个界面就没了。
                 退回老办法；老办法也不行就当写过了（卡一般不检查返回值）。 */
              兜底写字(文)
            }).catch(function () {})
          }
          try { Object.defineProperty(板, 'writeText', { value: 写字, configurable: true, writable: true }) }
          catch (e) { try { 板.writeText = 写字 } catch (e2) {} }
        }
        if (typeof 板.readText === 'function') {
          var 原读 = 板.readText.bind(板)
          var 读字 = function () {
            return 原读().catch(function () { return '' }).catch(function () { return '' })
          }
          try { Object.defineProperty(板, 'readText', { value: 读字, configurable: true, writable: true }) }
          catch (e) { try { 板.readText = 读字 } catch (e2) {} }
        }
      }
    } catch (e) {}

    /* ---------- ② 本地存储 ---------- */
    function 探存储(名) {
      try {
        var s = window[名]
        if (!s) return null
        s.setItem('__eleckoi探针__', '1')
        s.removeItem('__eleckoi探针__')
        return s
      } catch (e) { return null }
    }
    function 做内存存储() {
      var 箱 = {}
      return {
        get length() { return Object.keys(箱).length },
        key: function (i) { return Object.keys(箱)[i] != null ? Object.keys(箱)[i] : null },
        getItem: function (k) { var s = String(k); return Object.prototype.hasOwnProperty.call(箱, s) ? 箱[s] : null },
        setItem: function (k, v) { 箱[String(k)] = String(v) },
        removeItem: function (k) { delete 箱[String(k)] },
        clear: function () { 箱 = {} }
      }
    }
    ;['localStorage', 'sessionStorage'].forEach(function (名) {
      if (探存储(名)) return
      var 内存 = 做内存存储()
      try { Object.defineProperty(window, 名, { value: 内存, configurable: true, writable: true }) }
      catch (e) {
        try { window[名] = 内存 } catch (e2) {}
      }
      try { console.info('[酒馆兼容层] ' + 名 + ' 在这个环境里用不了，已换成内存版（这次会话里有效，关掉就没了）') } catch (e) {}
    })
  })();

  /* ---------- tavern_events：酒馆助手的事件名常量表 ----------
     卡里写的是 eventOn(tavern_events.MESSAGE_RECEIVED, …)。
     这只是个常量表，给全了就行 —— 事件本身还是走上面那个本地总线。 */
  window.tavern_events = window.tavern_events || {
    APP_READY: 'app_ready',
    EXTRACTION_STARTED: 'extraction_started',
    EXTRACTION_ENDED: 'extraction_ended',
    MESSAGE_SENT: 'message_sent',
    MESSAGE_RECEIVED: 'message_received',
    MESSAGE_UPDATED: 'message_updated',
    MESSAGE_DELETED: 'message_deleted',
    MESSAGE_SWIPED: 'message_swiped',
    MESSAGE_EDITED: 'message_edited',
    USER_MESSAGE_RENDERED: 'user_message_rendered',
    CHARACTER_MESSAGE_RENDERED: 'character_message_rendered',
    CHAT_CHANGED: 'chat_changed',
    CHAT_CREATED: 'chat_created',
    CHAT_DELETED: 'chat_deleted',
    GENERATION_STARTED: 'generation_started',
    GENERATION_ENDED: 'generation_ended',
    GENERATION_AFTER_COMMANDS: 'generation_after_commands',
    GENERATION_STOPPED: 'generation_stopped',
    STREAM_TOKEN_RECEIVED: 'stream_token_received',
    WORLDINFO_UPDATED: 'worldinfo_updated',
    VARIABLE_UPDATE_STARTED: MVU更新始,
    VARIABLE_UPDATE_ENDED: MVU更新完,
    /* 酒馆那边 MVU 用的别名，卡里两种写法都有 */
    MVU_VARIABLE_UPDATE_STARTED: MVU更新始,
    MVU_VARIABLE_UPDATE_ENDED: MVU更新完
  };
  /* 有些卡直接读 window.event_types 或 SillyTavern.event_types */
  if (!window.event_types) window.event_types = window.tavern_events;
  /* ============================================================
     **`iframe_events` —— 另一张常量表，卡里也在用。**
     ------------------------------------------------------------
     用户报的（租借男友）：「ai 回复后，ui 界面还是一片黑，显示等待剧情内容，
     但开场白，也就是上一个 ui 没有变化」
     「点击新回复 ui 里面的剧情，却出现了上一个 ui 的剧情……完全错乱了」

     **根因**：那张卡的界面里有这么一行 ——

       eventOn(iframe_events.GENERATION_ENDED, () => {
         console.info('[GameContext] 收到 GENERATION_ENDED，刷新数据')
         setTimeout(() => { 刷新(); 读最后一条 }, 500)
       })

     它用的是 `iframe_events`，**不是** `tavern_events` —— 酒馆给 iframe 的是另一张表。
     而这一层原来只装了 `tavern_events`。于是那一下访问直接
     **ReferenceError: iframe_events is not defined**，
     回调一个都没注册上 ——

       · 回复写完，**没人告诉这张卡去重读** → 新那一帧一直显示「等待剧情内容…」
       · 而开场白那一帧是它**装载时**读到的（那时只有一条），所以它还有内容
       · 两帧从此各说各话 → 用户看到的「完全错乱」

     **这个错不报给用户**：它抛在 React 的 effect 里，
     控制台之外什么都看不见，界面照跑（`__报` 里也是空的）。

     实测（复现台，真卡真界面）：
       事件名 = message_received / chat_changed / generation_after_commands /
                mvu:variable-update-ended / story_interaction_done / message_updated
       **就是没有 generation_ended** —— 而它正是「回复写完了」那一下。

     两张表在酒馆里内容基本一样（都是事件名常量），
     所以直接让它指向同一张 —— 少维护一份，也不会再漏。
     **留着 `||`**：真环境给了就听真环境的。
     ============================================================ */
  if (!window.iframe_events) window.iframe_events = window.tavern_events;

  /* ============================================================
     **变量更新：把 AI 回复里的 <UpdateVariable> 应用到变量上**
     ------------------------------------------------------------
     **这是 ElecKoi 缺的那一环。**（在 @eleckoi 全源码里搜过：
     `UpdateVariable` 一处都没有 —— 它压根不认酒馆那套变量协议。）

     ElecKoi 自己的变量是靠**作者前端调 `variables.applyPatch()`** 改的。
     而酒馆卡不会那么干 —— 它们指望有个「MVU 引擎」去读 AI 回复、
     解析出 JSONPatch、再写回变量。酒馆里那个引擎是插件，
     ElecKoi 里没有（compatibility-mvu 只做了显示层的占位符和宏）。

     于是实测到的现象就是：**开场白状态栏有值，一回复变量就再也不动了。**

     这一层把那一环补上：
       ① 听消息变化；② 拿最新一条助手消息的**原文**；
       ③ 抠出 <JSONPatch> 或 <UpdateVariable> 里的补丁；
       ④ 转成 ElecKoi 的 applyPatch 格式；⑤ 应用；⑥ 用消息 id 去重。

     格式正好对得上：酒馆 MVU 用的就是 JSON Pointer（/训练家/金钱），
     ElecKoi 的 AuthorVariablePatch 也是（op + path + value）。
     唯一要处理的是前缀：酒馆的路径常带 `stat_data/`，
     而 ElecKoi 的状态根就是那棵 stat_data。
     ============================================================ */
  ;(function () {
    var 去重键 = 'eleckoi.mvu.已应用'
    function 读去重() {
      try { return JSON.parse(localStorage.getItem(去重键) || '{}') || {} } catch (e) { return {} }
    }
    function 写去重(o) {
      try {
        var 表 = Object.keys(o)
        /* 只留最近 80 条，免得越攒越大 */
        if (表.length > 80) { var 砍 = {}; 表.slice(-80).forEach(function (k) { 砍[k] = 1 }); o = 砍 }
        localStorage.setItem(去重键, JSON.stringify(o))
      } catch (e) {}
    }
    function 剥前缀(路) {
      var s = String(路 == null ? '' : 路).trim()
      if (!s) return ''
      if (!s.startsWith('/')) s = '/' + s
      s = s.replace(/^\/stat_data(?=\/|$)/, '')
      return s || '/'
    }
    /* 从一段文本里抠补丁数组 */
    function 抠补丁(文) {
      var 果 = []
      var 块们 = []
      var re1 = /<JSONPatch>([\s\S]*?)<\/JSONPatch>/gi
      var m
      while ((m = re1.exec(文))) 块们.push(m[1])
      if (!块们.length) {
        var re2 = /<UpdateVariable>([\s\S]*?)<\/UpdateVariable>/gi
        while ((m = re2.exec(文))) 块们.push(m[1])
      }
      if (!块们.length) {
        var re3 = /<json_patch>([\s\S]*?)<\/json_patch>/gi
        while ((m = re3.exec(文))) 块们.push(m[1])
      }
      块们.forEach(function (一段) {
        /* 先当成 JSON 直接啃；啃不动就把里面最外层的 [...] 抠出来 */
        var 试 = [一段.trim()]
        var i = 一段.indexOf('['), j = 一段.lastIndexOf(']')
        if (i >= 0 && j > i) 试.push(一段.slice(i, j + 1))
        for (var k = 0; k < 试.length; k += 1) {
          try {
            var v = JSON.parse(试[k])
            if (Array.isArray(v)) { 果 = 果.concat(v); return }
            if (v && typeof v === 'object') {
              /* 有的卡把补丁包在 {patch: [...]} 里 */
              for (var key in v) { if (Array.isArray(v[key])) { 果 = 果.concat(v[key]); return } }
            }
          } catch (e) {}
        }
      })
      return 果
    }
    function 转成补丁(原) {
      var 果 = []
      ;(原 || []).forEach(function (x) {
        if (!x || typeof x !== 'object') return
        var op = String(x.op || x.操作 || '').toLowerCase()
        if (op === 'remove' || op === '删除') { 果.push({ op: 'remove', path: 剥前缀(x.path || x.路径) }); return }
        if (op === 'add' || op === 'replace' || op === '新增' || op === '替换') {
          if (!('value' in x) && !('值' in x)) return
          果.push({ op: op === 'add' || op === '新增' ? 'add' : 'replace', path: 剥前缀(x.path || x.路径), value: ('value' in x) ? x.value : x.值 })
        }
      })
      return 果
    }

    var 忙 = false
    function 扫一遍(api) {
      if (!api || 忙) return
      忙 = true
      api.messages.list().then(function (们) {
        var 助手 = (们 || []).filter(function (m) { return m && m.role === 'assistant' })
        if (!助手.length) return
        var 去重 = 读去重()
        var 改了 = false
        /* 从后往前，一般只有最后一条是新的 */
        var 链 = Promise.resolve()
        助手.slice(-4).forEach(function (m) {
          if (!m.id || 去重[m.id]) return
          var 原 = String(m.content || '')
          if (!/<UpdateVariable|<JSONPatch|<json_patch/i.test(原)) return
          去重[m.id] = 1
          改了 = true
          var 补丁 = 转成补丁(抠补丁(原))
          if (!补丁.length) return
          链 = 链.then(function () {
            return api.variables.applyPatch(补丁).then(function () {
              try { console.info('[酒馆兼容层] 变量更新已应用（' + String(m.id).slice(0, 8) + '）：' + 补丁.length + ' 条补丁') } catch (e) {}
              发(MVU更新完, {})
              /* 让看板重新读一遍 */
              发(MVU更新始, {})
            }).catch(function (e) {
              try { console.warn('[酒馆兼容层] 变量更新失败：', e && e.message) } catch (e2) {}
            })
          })
        })
        if (改了) 写去重(去重)
        return 链
      }).catch(function () {}).then(function () { 忙 = false })
    }

    好了(function (api) {
      /* 启动时扫一次（比如刷新页面之后） */
      setTimeout(function () { 扫一遍(api) }, 1500)
      try {
        api.events.on('messages.changed', function () { setTimeout(function () { 扫一遍(api) }, 800) })
      } catch (e) {}
      /* 兜底轮询：events 名字万一不对，也不会整条链失效 */
      setInterval(function () { 扫一遍(api) }, 12000)
    })
  })();

  /* ---------- errorCatched：酒馆助手的「包一层错误」工具 ----------
     道渊实测报的：window.errorCatched is not a function，卡里是这么用的：

       $(window.errorCatched(init));

     也就是「把 init 包一下再跑，出错了别把整页炸掉」。
     酒馆助手那边它返回一个包装过的函数，出错时返回兜底值。

     这个正是沙箱 iframe 里最该有的东西 ——
     卡里任何一处未捕获的错都会冒到 window 上，
     而 ElecKoi 一收到就把整块界面换成错误框。
     包一层之后，卡的局部错误就只影响它自己。 */
  function 包错误(fn, 兜底) {
    if (typeof fn !== 'function') return fn
    var 壳 = function () {
      try { return fn.apply(this, arguments) }
      catch (e) {
        try { console.warn('[酒馆兼容层] 被包住的函数出错了（已吞掉，界面不受影响）：', e && e.message) } catch (e2) {}
        return typeof 兜底 === 'function' ? 兜底.apply(this, arguments) : 兜底
      }
    }
    /* 把原函数的属性带过去，免得卡读 length/name 出问题 */
    try { for (var k in fn) 壳[k] = fn[k] } catch (e) {}
    return 壳
  }
  window.errorCatched = function (fn, 兜底) {
    /* 兼容 errorCatched(fn, 兜底值) 和 errorCatched(兜底值, fn) 两种写法 */
    if (typeof fn !== 'function' && typeof 兜底 === 'function') return 包错误(兜底, fn)
    return 包错误(fn, 兜底)
  }
  /* 异步版：酒馆助手也有 errorCatchedAsync */
  window.errorCatchedAsync = function (fn, 兜底) {
    var 壳 = window.errorCatched(fn, 兜底)
    return function () {
      try { return Promise.resolve(壳.apply(this, arguments)).catch(function (e) {
        try { console.warn('[酒馆兼容层] 被包住的异步函数出错了（已吞掉）：', e && e.message) } catch (e2) {}
        return 兜底
      }) } catch (e) { return Promise.resolve(兜底) }
    }
  };

  /* ============================================================
     **高度兜底：别让界面被压成一条**
     ------------------------------------------------------------
     实测（租借男友）：界面出来了，但被压成很扁的一条，看不见内容。

     ElecKoi 给富消息量高度的公式（它自己注入的那段 bootstrap）：

       const bottom = Math.max(
         rect.bottom + scrollY,
         rect.top + scrollY + body.scrollHeight
       ) + marginBottom
       postMessage({ type: 'eleckoi:rich-height', height: bottom })

     问题在于它只量 **body 的盒子和 scrollHeight**。
     而酒馆卡的前端经常把内容放在：

       · position: fixed / absolute 的容器里 → 脱离文档流，body 高度≈0
       · html,body { overflow:hidden; height:100% } → scrollHeight 被锁死

     两种都会让量出来的数字远小于真实内容 → 挤成一条。

     这里补一层：**自己去量所有后代的真实下边界**，
     比 ElecKoi 量出来的大就报上去。只在「明显被压扁」时才出声，
     不去干扰正常情况。 */
  ;(function () {
    if (typeof window.parent === 'undefined' || window.parent === window) return

    /* ============================================================
       **通道号 —— 没有它，报上去的高度会被直接丢掉。**
       ------------------------------------------------------------
       **这就是「租借男友一直被压成一条」的真因。**

       父窗口收到消息第一件事就是校验（RichMessageFrame）：

         if (event.source !== frameRef.current?.contentWindow ||
             event.data?.channel !== channel) return;
         if (event.data.type === 'eleckoi:rich-height' &&
             Number.isFinite(event.data.height)) setHeight(...)

       这层以前报的是 `{type, height}` —— **没有 channel**，于是被
       第一行就拦掉了。报了几百次，一次都没生效。

       而 channel 是**每条消息各一个 UUID**，父窗口现生成的。三种拿法：

         ① window.__ElecKoiDocumentChannel
            原生作者页面（NativeMessageFrame）会挂到 window 上
         ② frameElement.name
            有两条路把这个通道号当 iframe 的 name 用
         ③ srcdoc 里的「常亮声明 + 一个通道号」（见下面那条正则）
            **富消息走的是这条。** 它的注入脚本里 channel 只是个
            闭包局部变量（没挂 window），iframe 也没有 name ——
            只能从 srcdoc 抠。（ElecKoi 0.2.9 实测。）

       三条都试，谁先出结果用谁，并且**缓存** ——
       srcdoc 有好几 KB，每次量高度都去正则搜一遍不值得。
       ============================================================ */
    var 通道缓存 = ''
    function 取通道() {
      if (通道缓存) return 通道缓存
      /* ① */
      try {
        if (window.__ElecKoiDocumentChannel) { 通道缓存 = String(window.__ElecKoiDocumentChannel); return 通道缓存 }
      } catch (e) {}
      var fe = null
      try { fe = window.frameElement } catch (e) { return '' }
      if (!fe) return ''
      /* ② */
      try { if (fe.name) { 通道缓存 = String(fe.name); return 通道缓存 } } catch (e) {}
      /* ③ */
      try {
        var sr = fe.getAttribute && fe.getAttribute('srcdoc')
        if (sr) {
          /* **收紧判据，别匹配到「长得像」的东西。**
             第一版写的是 `[^"']+`，结果**把本文件自己注释里的示例**
             当成了通道号 —— 因为这一层自己的源码也在 srcdoc 里。
             报上去的通道是假的 → 父窗口全丢 → 界面塌着。

             ElecKoi 生成通道号只有两种（createChannel）：
               crypto.randomUUID()          → 36 位，十六进制 + 连字符
               `rich-${时间戳}-${随机}`      → 也是字母数字连字符
             所以要求：8 位以上、只有字母数字下划线连字符。
             （顺带：取的是**第一个**匹配。ElecKoi 的注入脚本在最前面，
               所以正常情况拿到的就是它。） */
          var m = /const\s+channel\s*=\s*["']([0-9A-Za-z_-]{8,})["']/.exec(sr)
          if (m && m[1]) { 通道缓存 = m[1]; return 通道缓存 }
        }
      } catch (e) {}
      return ''
    }

    /* ============================================================
      **量高度这件事，要回答两个不同的问题。**
      ------------------------------------------------------------
      ① **总共要多高？** —— 用来落到 iframe 上。
         这一问**必须算上 `position:fixed` 的元素**：很多卡的整块界面
         就装在一个 fixed 容器里（租借男友、千恋万花都是），
         不算它们就量出 0 → 界面被压成一条黑线。

      ② **比视口多出多少？** —— 用来判断「装得下没有」。
         这一问**不能算 fixed**：它们的位置跟着视口走，
         算进来就变成拿自己喂自己（见 量一次 那段的自激）。

      于是要两个数。**但两个数必须在同一次遍历里算出来** ——
      分开量两次的话，中间布局会变（观察器、字体、图片都在动），
      量出来的两个数互相矛盾。实测抓到过：

        `发 960 / h=960 hc=1368`   ← h（全部）比 hc（非 fixed）还小

      不可能的数拿去做判断，判出来的结果自然是抽签。
      ============================================================ */
    function 真高() {
      var 大 = 0
      var 大非fixed = 0
      var 记 = function (el) {
        try {
          var r = el.getBoundingClientRect()
          /* 忽略没内容的、或者被 display:none 干掉的 */
          if (r.width <= 0 && r.height <= 0) return
          var 底 = r.bottom + window.scrollY
          if (底 > 大) 大 = 底
          if (底 > 大非fixed) {
            /* **fixed 元素的位置跟着视口走** —— 它算「能不能装」，
               不能算「有没有富余」（见下面 量一次 那段）。
               getComputedStyle 是同步重排级别的开销，所以这里只在
               「它可能成为最大值」时才问。 */
            var 固定 = false
            try { 固定 = getComputedStyle(el).position === 'fixed' } catch (e2) {}
            if (!固定) 大非fixed = 底
          }
        } catch (e2) {}
      }
      记(document.body)
      记(document.documentElement)
      try {
        var 全 = document.body ? document.body.querySelectorAll('*') : []
        for (var i = 0; i < 全.length && i < 4000; i++) 记(全[i])
      } catch (e2) {}
      /* scrollHeight 也算一路。
         **不要加 body 的外边距。**
         原来加了 marginBottom —— 而 ElecKoi 自己量的是 body.scrollHeight（不含外边距），
         于是我们俩永远差 16px（默认外边距），父窗口就在两个数之间来回跳。 */
      try {
        var s = Math.max(document.body ? document.body.scrollHeight : 0,
          document.documentElement ? document.documentElement.scrollHeight : 0)
        if (s > 大) 大 = s
        if (s > 大非fixed) 大非fixed = s
      } catch (e2) {}
      真高值 = Math.ceil(大)
      真高非fixed = Math.ceil(大非fixed)
      return 真高值
    }
    var 上次报 = 0
    var 上次宽 = 0
    var 同值重报 = 0
    var 上次报于 = 0
    /* ============================================================
       **「填满型」页面的默认高度。**
       ------------------------------------------------------------
       有些卡的界面是 `body,html{height:100%}` + 一个 100% 的根节点 ——
       它**永远不会比视口高**，所以「按内容量高度」量不出来：
       视口给 1px，它就 1px；量出来还是 1px。

       实测（租借男友，真浏览器复现台）：iframe 在 **1px 和 150px 之间反复横跳**，
       玩家看到的就是「一场漆黑」。

       所以这类页面得**给它一个像样的高度**：拿父窗口的高度算一个比例。
       父窗口的尺寸是稳定的 —— 用它当基准，报上去的值就不会跳。
       ============================================================ */
    /* ============================================================
       **量之前，先把我们自己的下界摘掉 —— 不然会自己把自己越撑越高。**
       ------------------------------------------------------------
       用户报的（手机端，租借男友）：

         「有时候会出现 ui 界面被拉长（点一下卡的 ui 界面的那个思维
           或者文本按钮）」

       实测（真浏览器复现台，真卡真界面）拦下来的报高序列：

         960, 984, 1008, 1032, 1056, … （height 一路涨到 4 万多）

       **每轮 +24。** 是个正反馈：

         ① 我们按内容报高 → 父窗口把 iframe 设成 H
         ② 卡片界面里有 `min-height:100vh` 那一类元素 → 它跟着变成 H + 24
         ③ 我们又量到 H + 24 → 报上去 → 父窗口设成 H + 24 → 回到 ①

       而 `设下界()` 把 body 的 minHeight 定在上一轮的高度，
       让 ② 那一步量得更准 —— 也就是**喂给这个循环的正是我们自己**。

       **修法：量的时候先把下界摘掉。**（`getBoundingClientRect` 会当场
       强制重排，所以摘掉之后量到的就是**真内容**。）
       摘掉之后再算「是不是填满型」就准了：

         · 真内容高过视口 → 那是真需要这么高，报它
         · 真内容没高过视口 → 填满型，报默认高（定值）→ 循环断掉

       **摘掉之前和恢复之后的 set 都要记时间** —— 我们自己那个
       MutationObserver（attributes:true）会听见这两下，
       不挡的话就成了「自己触发自己」（见下面那个 300 毫秒的挡板）。
       ============================================================ */
    var 客缓存 = 0
    var 真高值 = 0
    var 真高非fixed = 0
    /* `缩探` / `缩探过` 两个变量随缩探一起删了（2026-10-15）——
       它们只为「每 3 秒赌一次默认高」服务，那个机制已经移除。 */
    var 自改于 = 0
    var 正在量 = false
    /* 高度口供落盘的最小间隔（见 量一次 里的 记量）。 */
    var 量落盘于 = 0
    /* ============================================================
       **量「裸高」：把高度链摘掉再量。**
       ------------------------------------------------------------
       摘三样：`body.minHeight`（我们自己设的）、`html.height`、`body.height`。
       百分比高度一失效，填满型页面就塌回它**真正的内容高度** ——
       这正是我们要的那个数（和视口无关，所以没有自激）。

       摘掉 → 量 → 恢复，**全在同一个任务里**，
       浏览器还没来得及绘制，所以**看不见闪**。
       （`getBoundingClientRect` 会当场强制重排，量的就是摘掉之后的样子。）

       恢复之后要记 `自改于` —— 这几下 set 我们自己那个
       MutationObserver（attributes:true）听得见，不挡就是自己触发自己。
       ============================================================ */
    function 真高裸() {
      var 摘 = []
      var 摘一个 = function (el, 名) {
        try {
          if (!el || !el.style || !el.style.setProperty) return
          var 旧 = el.style.getPropertyValue(名)
          var 旧优 = el.style.getPropertyPriority(名)
          el.style.setProperty(名, 'auto', 'important')
          摘.push([el, 名, 旧, 旧优])
        } catch (e) {}
      }
      正在量 = true
      /* **必须带 `!important` —— 光改行内样式没用。**
         卡片的 `html,body{height:100%}` 写在它自己的 `<style>` 里，
         行内那只手盖不过它（实测：以为摘掉了，其实一点没动，
         量出来还是视口高，于是接着涨）。
         `body.minHeight` 是我们自己设的行内，摘它没这个问题，
         但一起用同一个口子更省事。 */
      摘一个(document.body, 'min-height')
      摘一个(document.documentElement, 'height')
      摘一个(document.body, 'height')
      /* **两把尺子都可以要，看参数。**
         `false` = 所有元素（含 fixed）—— a question of 「够不够装」；
         `true`  = 只算非 fixed —— a question of 「还有没有富余」。
         （真正的原因见 真高 上面那段：fixed 元素的位置跟着视口走，
           能不能装看它，富余不富余不能看它。） */
      真高()     /* 两个数都由这一次算出来（见上面那段） */
      for (var i = 摘.length - 1; i >= 0; i--) {
        try {
          var x = 摘[i]
          if (x[2]) x[0].style.setProperty(x[1], x[2], x[3] || '')
          else x[0].style.removeProperty(x[1])
        } catch (e) {}
      }
      if (摘.length) 自改于 = Date.now()
      正在量 = false
      return 真高值
    }
    /* ============================================================
       **把这个高度「钉死」—— 不是设下界。**
       ------------------------------------------------------------
       原来是 `body.style.minHeight = 高`。**minHeight 只是地板** ——
       页面自己还想更高就更高。而卡片界面里有 `100vh` / `100%` 那一类元素，
       `vh` 永远跟着 iframe 的实际高度走：

         iframe 被设成 H → `100vh` 元素变成 H → body 长到 H → 内容永远 ≮ H

       **结果我们永远量到「装不下」，高度只增不减。**
       （复现台实测：高度在 984 和 2232 之间来回跳，40 秒里发了 774 条高度消息。）

       改成把 `html` 和 `body` 的高度**钉死**在这个值上，而且带 `!important`
       （盖过卡片自己 `<style>` 里那份 `height:100%`）。
       这样 `100vh` 才有准 —— 它永远等于我们说的这个值。

       量的时候 `真高裸()` 会把这两下摘掉再量，所以「内容到底要多高」
       照样量得准（摘掉之后百分比高度失效，页面塌回真实内容高度）。
       ============================================================ */
    function 设下界(高) {
      try {
        var 文 = Math.round(高) + 'px'
        var 改过 = false
        var 钉 = function (el) {
          if (!el || !el.style || !el.style.setProperty) return
          if (el.style.getPropertyValue('height') !== 文 || el.style.getPropertyPriority('height') !== 'important') {
            el.style.setProperty('height', 文, 'important')
            改过 = true
          }
        }
        钉(document.documentElement)
        钉(document.body)
        /* **我们自己也有份改 body.style** —— 观察器（attributes:true）听得见，
           不记时间就是自己触发自己（见下面那个 300 毫秒的挡板）。 */
        if (改过) 自改于 = Date.now()
      } catch (e) {}
    }
    function 默认高() {
      var 客 = 0
      try { 客 = Math.round((window.parent && window.parent.innerHeight) || 0) } catch (e) {}
      if (!客) 客 = 900
      var v = Math.round(客 * 0.66)
      if (v < 380) v = 380
      if (v > 960) v = 960
      return v
    }
    function 量一次(强制) {
      /* **自带口供。** 高度不出声的时候，光看外面只能看见「没报」，
         分不清是「没跑」「跑了但早退」还是「报了没人收」。
         这里把每一次的理由记下来（只留最后 24 条）。 */
      var 量日志 = null
      try { 量日志 = window.__eleckoi量日志 = window.__eleckoi量日志 || [] } catch (e) {}
      var 记量 = function (什么) {
        try { if (量日志) { 量日志.push(什么); if (量日志.length > 24) 量日志.shift() } } catch (e) {}
      }
      /* ============================================================
         **口供要能「事后读」—— 顺手落一份到 localStorage。**
         ------------------------------------------------------------
         `window.__eleckoi量日志` 只在内存里，出了帧就没了；
         用户报「一条线」的时候我这边什么都看不到。

         同源，整段聊天共用 localStorage，我从 %APPDATA% 的 LevelDB
         里能直接读出来。**每 3 秒最多写一次**，别把存储写爆。
         ============================================================ */
      var 记量 = function (什么) {
        try { if (量日志) { 量日志.push(什么); if (量日志.length > 24) 量日志.shift() } } catch (e) {}
        try {
          var 今 = Date.now()
          if (今 - 量落盘于 < 3000) return
          量落盘于 = 今
          var 包 = {
            时: new Date().toISOString().slice(11, 19),
            窗内高: window.innerHeight,
            真高: 真高值, 真高非fixed: 真高非fixed,
            上次报: 上次报, 默认高: 默认高(),
            通道: 通道缓存 ? String(通道缓存).slice(-14) : '',
            记: (量日志 || []).slice(-10)
          }
          try { var fe = window.frameElement; if (fe) 包.帧高 = Math.round(fe.getBoundingClientRect().height) } catch (e3) {}
          localStorage.setItem('eleckoi.量落盘', JSON.stringify(包))
        } catch (e2) {}
      }
      /* **通道读不到就别报。** 报了也是白报，而且会把
         「上次报了多少」记错，以后真的能报时反而不报了。 */
      /* ============================================================
         **通道要先取出来再用。**
         ------------------------------------------------------------
         这里原来直接写 `通道` —— 那是我把这个变量**改名成 `通道缓存`**
         时漏掉的旧名字。`量一次` 这个函数里没有它，外层也没有
         （`var 通道` 只活在「资源拦截」那个函数内部），
         所以走到这一行就抛 `ReferenceError: 通道 is not defined`。
         
         抛出去会怎样：ElecKoi 的引导脚本有个 addEventListener('error')，
         它把错误报成 `eleckoi:frontend-error`，父窗口收到就 setError()，
         **整块界面被换成红字「互动消息加载失败」** —— 卡看起来就废了。
         （2026-10-14 晚，从活着的 ElecKoi 里读到的真实错误文字：
           「互动消息加载失败：通道 is not defined」。）
         ============================================================ */
      var 通道 = 取通道()
      if (!通道) { 记量('没通道'); return }
      var 客 = 0
      try { 客 = Math.round(window.innerHeight || 0) } catch (e) {}
      /* **量「裸高」** —— 先把我们自己设的下界摘掉再量，
         不然量到的是上一轮的结果，100vh 那类元素会让它每轮涨一点（见 真高裸 上面那段）。 */
      客缓存 = 客
      /* **一次量，出两个数。**（原来分两次量，中间布局会变 ——
         量出来的两个数会互相矛盾，见 真高 上面那段。） */
      var h = 真高裸()        /* 所有元素（含 fixed）—— 够不够装 */
      var hc = 真高非fixed    /* 只算非 fixed      —— 还有没有富余 */
      if (!hc) hc = h
      /* ============================================================
         **`h` 是 0 也必须报 —— 这一条就是「开场白一根黑线」的来源。**
         ------------------------------------------------------------
         原来这儿是 `if (!h) return`。看着像护栏（「量不到就别报」），
         实际是**把整类卡判了死刑**：

           整块界面在 `position:fixed` 容器里的卡 → 真高非fixed = 0
           → 一次都不报 → 父窗口给 iframe 的初始高度是 1px → 一根黑线

         现在改成：不管量到多少都往下走，最后取 `max(默认高, h)`。
         h = 0 时就是报「默认高」—— 那是个按父窗口算出来的像样高度，
         界面至少能展开（和这段代码最早的做法一致）。
         ============================================================ */
      var 底 = 默认高()
      /* ============================================================
         **判据：够不够装，用两把尺子；「差不多」时一律不动。**
         ------------------------------------------------------------
         试过三种写法，只有这一种在这张卡上是稳的（真宿主复现台逐次验的）：

           ① 只跟「默认高」比        → 每轮 +48，一路涨到 2808
           ② 只信「量出来的内容」    → 同上（100vh 跟着 iframe 长）
           ③ **比当前视口，带 ±32 的宽余量** → 984 一条直线

         **为什么 ±32 那一段是「不动」：**
         卡片里 `Xvh` 的元素永远只比视口多「一点」（几十像素），
         落在这一段里 → 我们不出声 → 循环断在这儿。

         长了（装不下）用 `h`（含 fixed）；缩了（有富余）用 `hc`（不含 fixed）——
         fixed 元素的位置跟着视口走，只有「装不装得下」该看它。

         **地板 `底` 不能省。** 父窗口给 iframe 的初始高度是 1px，
         那一刻量出来只有 104px —— 少了它就是一条黑线。
         ============================================================ */
      var 目标
      if (!上次报) 目标 = Math.max(底, h)
      else if (h > 客 + 32) 目标 = Math.max(底, h)     /* 装不下 → 长 */
      else if (hc < 客 - 32) 目标 = Math.max(底, hc)   /* 有富余 → 缩 */
      else {
        /* ============================================================
           **「差不多」= 彻底不出声（2026-10-15 修）。**
           ------------------------------------------------------------
           原来这一支写的是 `目标 = 上次报` —— 意思是「不动」。
           但它不是「不动」，是**「把界面压回上一次报过的那个高度」**：

             切到第 2 页之后  真高 1248，客 1248 —— 界面本来就是对的
             可 `上次报` 还是第 1 页的 **1191**（内容变了，它没跟着变）
             于是这里算出 目标 = 1191，报出去 → 界面被打到 1241（7px 一闪）
             → ElecKoi 量到真高，一路追回来 1245→1247→1248
             → 2.5 秒后（兜底轮询）我们又跑一次，又是 1191 …

           活 ElecKoi 实测：周期正好 2.5 秒，高度在 1241↔1248 之间来回。
           把这一支改成「不出声」后：15 秒 0 次变化，钉在 1248。

           为什么不能报「当前值」凑数：`Xvh` 类元素让 `h` 永远比视口多几十像素，
           一旦我们出声去追，就变成「你报大 5px → 它长 5px → 我再报大 5px」，
           一路涨上去（这正是 ±32 这个死区存在的理由 —— 用来吸收那几十像素）。
           所以死区里**唯一的正确动作就是闭嘴**，让 ElecKoi 自己那套收尾。

           死区里界面会不会因此停在错的高度？不会 ——
           父窗口把高度打回 1px 时 `客` 会变成 1，那时 `h > 客 + 32` 成立，
           走的是上面「装不下 → 长」那一支，照样补得回来。
           ============================================================ */
        记量('差不多，不出声 h=' + h + ' hc=' + hc + ' 客=' + 客 + ' 上次报=' + 上次报)
        return
      }
      /* ============================================================
         **缩探删了（2026-10-15）。它就是我们自己的「跳动」。**
         ------------------------------------------------------------
         原来这里写的是 `if (缩探) { 缩探 = false; 目标 = 底 }` ——
         每 3 秒**故意**按「默认高」报一次，赌「装得下」。

         赌错的时候会发生什么（活 ElecKoi 实测，龙族 v8.2）：

           底（默认高）= 711，而这张卡真高 1190
           每 3 秒：我们报 711 → iframe 塌到 711
                    ElecKoi 量到真高 → 报 1190 → 长回来
                    收缩又触发 iframe 的 resize → 量一次 → 把「客」刷小
                    → 下一轮缩探条件重新成立 → 再赌

         时间轴（每轮一模一样，永远不收敛）：

            T+3s [我们] h=711
            T+3s [ElecKoi] h=951 → 1071 → 1131 → 1161 → 1176 → 1183 → 1190
            T+3s 帧高 1183 → 1190

         用户看到的就是**界面每 3 秒跳一下**。
         租借男友为什么没事：它内容没超过默认高，缩探**赌对了**。

         拦掉缩探后实测：帧高取值从 [1189,1190]（12 秒变 6 次）
         变成 [1190]（15 秒变 0 次）——**它就是跳动本身**。

         「拉长了回不去」这件事，上面那条正常测量路径
         （`hc < 客 - 32` → 缩）本来就管，不需要靠赌。
         ============================================================ */
      var 宽 = 0
      try { 宽 = Math.round(window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 0) } catch (e) {}
      var 宽变了 = !!(宽 && 上次宽 && 宽 !== 上次宽)
      /* ============================================================
         **「只长不缩」这条删了 —— 它就是「拉长之后回不去」的原因。**
         ------------------------------------------------------------
         原来这里写的是：`if (!想高) return` ——
         **只要目标不高于当前视口就不出声**。
         配合上面那条（填满型页面量出来永远等于视口），
         结果就是**高度只增不减** —— 用户看到的「界面被拉长」。

         当初为什么这么写：怕和 ElecKoi 自己那套量法互相顶
         （我们报小 → 它量到大的又报回来 → 来回跳）。
         但那个担心建立在「两边量出来不一样」上 ——
         而下面 `设下界()` 正是为了让两边**量出同一个数**。
         数一样时报小是稳定的：

           我们报 528 → 父窗口把 iframe 设成 528
           → 填满型的 body 跟着 100% 变成 528
           → ElecKoi 量到 528 → 报 528 → 同一个数，不跳

         **全屏时不许缩**：卡片自己的全屏按钮会把视口放大，
         那时候缩回去会把界面弄坏。判据用 document.fullscreenElement。
         ============================================================ */
      var 想高 = 目标 > 客 + 4
      /* **稳定的时候也要把下界设住** —— 不然页面一改 body 高度，
         ElecKoi 就会量到一个更小的数、又报回去，来回跳。
         **只在值变了才写**：写样式本身是一次属性变动，
         我们自己那个 MutationObserver（attributes:true）会听见，
         于是又量一次 —— 值一样的话就成了自己触发自己。 */
      if (!想高) 设下界(目标)
      /* **全屏时不许缩** —— 卡片自己的全屏按钮会把视口放大，
         那时候缩回去会把界面弄坏。 */
      var 全屏 = false
      try { 全屏 = !!(document.fullscreenElement || document.webkitFullscreenElement) } catch (e) {}
      if (全屏 && 目标 < 上次报) { 记量('全屏不许缩'); return }
      /* **值变了就出声 —— 变高变小都算。**
         差不到 4px 时仍然允许重报几次（父窗口可能把高度打回过 1，
         要靠这个补回去），但连报 5 次都一样就不再出声。 */
      var 差 = Math.abs(目标 - 上次报)
      /* ============================================================
         **「强制」就是「不管有没有变都要报」—— 这里不能再看差值。**
         ------------------------------------------------------------
         用户报的（2026-10-14 晚）：

           「刚打开 ele 时，界面是完整的，能看到 ui，
             但是一切换就变成一条线了，而且也变不回来了」

         **完全对上。** 心跳（每 3 秒一次的 `量一次(true)`）存在的唯一理由就是：
         父窗口可能把高度打回 1，而我们这边**看不见**，所以要定期盲报一次。

         可是盲报的时候 `目标` 当然等于 `上次报`（什么都没变啊）——
         原来这句 `if (差 < 4) return` 让心跳**每次都直接返回**：

           上次报 = 960，目标 = 960，差 = 0 → return　（日志里一串「强制但没差」）

         于是：

           刚打开   `上次报` = 0 → 第一次报 960 → 界面完整 ✓
           一切换   父窗口 setHeight(1) → iframe 变 1px
                    但 srcDoc 字符串没变，React 不重设 → **文档没重载**
                    → 我们这边 `上次报` 还是 960
                    → 心跳算出差 0 → 不报 → **一条线，永远回不来**

         修法：`强制` 无条件出声（全屏那条例外还在上面管着）。
         3 秒一次 = 每秒三分之一次，比之前 40 秒 774 条少得多，不用担心吵。

         ------------------------------------------------------------
         **2026-10-15 更新：心跳已经删了，`强制` 目前没有任何调用者。**

         因为那条「父窗口把高度打回 1」是 **ElecKoi 自己的 bug**
         （`event.source` 判据恒假，把我们的消息全丢；顺手也去改 iframe 高度），
         已在应用侧修掉 —— 盲报的理由随之消失。

         参数**保留**（不删）是有意的：这个函数历史上改过 5 次、
         自己踩出 3 个回归，所以「能不动的路径就别动」。
         `if (!强制)` 这两个判断在无人传 true 时**恒为真**，
         也就是「限流照常生效」—— 正是我们想要的行为，运行时零成本。

         ⚠ 以后如果又想加回某种「无条件盲报」，先想清楚两件事：
           ① 它绕过下面那条「值没变就别出声」的护栏；
           ② 缩探就是被这条护栏拦住的 —— 没了护栏，盲报会直接变成跳动。
         ============================================================ */
      var 差 = Math.abs(目标 - 上次报)
      if (!强制) {
        if (差 < 4 && !宽变了) { 同值重报 += 1; if (同值重报 > 5) return }
        else 同值重报 = 0
      }
      /* **限流：不超过每 300 毫秒一次。**
         父窗口那边有个「一看见宽度变就把高度打回 1」的观察器；
         要是我们每次都立刻顶回去，两边能一路顶到浏览器报
         「ResizeObserver loop completed with undelivered notifications」——
         那条错会被 ElecKoi 的引导脚本报上去，**整块界面被换成错误框**。
         慢一点顶，既够用，又不会被判成死循环。 */
      var 现在 = Date.now()
      if (!强制 && 上次报于 && 现在 - 上次报于 < 300) { 记量('限流'); return }
      上次报于 = 现在
      /* 让 ElecKoi 量到的数和我们一样（见上面那段注释）。
         **用 minHeight，不用 height** —— height 会和页面自己的布局对抗，
         而 minHeight 只是把下界抬到目标值：页面想更高就更高。
         （实测：用 height 时父窗口收到的还是「1108, 1121, 1108, 1121…」——
           页面自己不声不响把 body 高改回 1108，ElecKoi 量到 1108 又报回去。） */
      设下界(目标)
      h = 目标
      /* 变矮也报。原来是「只在变高时才出声」，理由是别干扰正常收缩 ——
         但实测那是错的：**父窗口会在宽度变化时把高度打回 1**
         （它自己挂了个 ResizeObserver：`setHeight(minimumHeight)`），
         打回之后我们只在「更高」时才出声，就**永远补不回去** → 界面塌成一条。
         宁可多报几次：父窗口那边值没变的话 React 会直接跳过，代价是零。 */
      记量('发 ' + h + ' / h=' + h + ' hc=' + hc + ' 客=' + 客 + ' 底=' + 底 + ' 旧上次=' + 上次报 + ' 通道=' + 通道)
      上次报 = h
      if (宽) 上次宽 = 宽
      try { window.parent.postMessage({ type: 'eleckoi:rich-height', channel: 通道, height: h }, '*') } catch (e) {}
    }
    /* 马上量一次，再等布局稳定后补量几次；之后有变化就跟着量 */
    setTimeout(量一次, 60)
    setTimeout(量一次, 400)
    setTimeout(量一次, 1200)
    setTimeout(量一次, 2600)
    try {
      if (window.MutationObserver && document.body) {
        var 定 = null
        /* **延时要比 ElecKoi 自己那次的 rAF 晚，也要比它早太多都不行。**
           ElecKoi 收到同一个变化时走 requestAnimationFrame（约 16ms），
           它量的是 body.scrollHeight —— 对「内容在 position:fixed 里」的卡
           那个数偏小。所以我们必须**后报**才能盖住它。150ms 是个折中：
           比 rAF 晚（我们赢），又不至于让界面在错的高度上停留太久。 */
        new MutationObserver(function () {
          /* **我们自己改 body.style 那两下也在这个观察器的管辖里。**
             正在量 / 刚量完 300 毫秒内一律不理 —— 不然就是自己触发自己。 */
          if (正在量 || Date.now() - 自改于 < 300) return
          if (定) clearTimeout(定)
          定 = setTimeout(量一次, 150)
        }).observe(document.body, { childList: true, subtree: true, attributes: true })
      }
      /* **这里不要再挂一个 body 的 ResizeObserver。**
         ElecKoi 的引导脚本本来就挂了 `resize.observe(document.body)` ——
         两个观察器听同一个元素，就是我们和它互相踩的那条路。
         我们靠 MutationObserver + 定时 + window.resize 三条就够了。 */
    } catch (e) {}
    /* ============================================================
       **视口变了就立刻重报**（那是父窗口把高度打回 1 的时刻）。**
       ------------------------------------------------------------
       原来这里挂的是 `ResizeObserver(document.documentElement)` ——
       **它正是那条致命错误的来源之一**：

         父窗口按我们报的高度改 iframe → 视口变了 → html 的高度跟着变
         → 观察器又回调 → 又快照 → … 浏览器判定成循环，抛
         「ResizeObserver loop completed with undelivered notifications」

       而那条错会被 ElecKoi 的引导脚本 report 给父窗口，
       父窗口**把整个 iframe 换成错误框** —— 卡就没了。
       （用户点全屏时看到的就是这个。）

       换成 `window` 的 resize 事件：**视口变化本来就该用这个**。
       它不参与 ResizeObserver 的循环判定，语义也更对。
       ============================================================ */
    try {
      var 宽变化 = null
      window.addEventListener('resize', function () {
        /* **把「同值重报」的配额清零** —— 这是删掉 3 秒心跳之后，
           「父窗口把高度打回 1 → 我们自己补回去」这条路唯一的保障。

           来历：下面 `量一次` 里有一条护栏「差不到 4px 时最多重报 5 次」，
           防止同一个值无限刷屏。但它有个副作用 ——
           父窗口把高度打回 1 时，我们算出来的「目标」和「上次报」**是同一个数**
           （内容没变啊），于是每报一次配额就少一个，5 次之后彻底不出声，
           **界面就永远塌着回不来了**。

           而视口一变，说明父窗口动了高度 —— 这正是该重新给配额的时刻。
           （以前这个是靠 3 秒心跳的「无条件强制」硬顶过去的，
             心跳删了，就得在这儿显式补上。） */
        同值重报 = 0
        if (宽变化) clearTimeout(宽变化)
        宽变化 = setTimeout(function () { 量一次() }, 80)
      })
    } catch (e) {}

    /* 兜底轮询：有些卡是定时改内容的，观察器不一定抓得到 */
    setInterval(function () { 量一次() }, 2500)
    /* ============================================================
       **3 秒「心跳」删了（2026-10-15）。**
       ------------------------------------------------------------
       它原来每 3 秒无条件盲报一次（`量一次(true)`），理由是：

         父窗口可能把高度打回 1，而我们这边看不见 —— 所以要定期盲报。

       **这个理由已经不成立了。** 那条「父窗口把高度打回 1」是
       ElecKoi 自己的一个 bug（`event.source` 判据恒假，把我们的消息全丢了；
       同一个 bug 也让它去改 iframe 高度）。2026-10-15 已在应用侧修掉。

       而且**盲报本身是有代价的**：它绕过了「值没变就别出声」的护栏，
       每 3 秒硬推一条消息 —— 正是缩探能跳起来的原因（见 量一次 里那段）。

       **「父窗口把高度打回 1」这条路现在由谁兜？**
         ① `window.addEventListener('resize')`（上面那段）——
            父窗口一改 iframe 高度，帧内视口就变，resize 必响；
            而且它会把 `同值重报` 清零，保证恢复路径不会因为配额用尽而失效。
         ② 上面这条 2500 毫秒兜底轮询。
       两条都在，心跳是冗余的。
       ============================================================ */

    /* 诊断出口 —— 排查「界面被压成一条」时用它一眼看清卡在哪一步。
       只读，不改任何东西。 */
    window.__eleckoi高度 = function () {
      var fe = null
      try { fe = window.frameElement } catch (e) {}
      var sr = null
      try { sr = fe && fe.getAttribute ? fe.getAttribute('srcdoc') : null } catch (e) {}
      return {
        元素数: (function () { try { return document.querySelectorAll('*').length } catch (e) { return -1 } })(),
        真高非fixed: 真高非fixed, 客: window.innerHeight, 默认高: 默认高(),
        通道: 取通道(), 缓存: 通道缓存,
        真高: 真高(), 上次报: 上次报, 上次宽: 上次宽,
        有frameElement: !!fe,
        frameName: fe ? String(fe.name || '') : '',
        有srcdoc: !!sr, srcdoc长: sr ? sr.length : -1,
        srcdoc里能搜到通道: sr ? /const\s+channel\s*=/.test(sr) : false,
        window上有通道: !!(window.__ElecKoiDocumentChannel),
        内宽: window.innerWidth,
        快照有吗: !!快照,
        快照键: 快照 ? Object.keys(快照).slice(0, 6) : [],
        快照原文: 快照原文,
        快照键初: 快照键初,
        原文长度: (原文 || '').length,
        覆盖键: Object.keys(读覆盖()).slice(0, 6),
        我的号: 我的号(-1),
        聊天条数: (function () { var c = 采聊天(); return c ? c.length : -1 })(),
        聊天来自存档: (function () { try { return (聊天缓存 && 聊天缓存时) ? (Date.now() - 聊天缓存时 >= 1500) : '(无)' } catch (e) { return '?' } })(),
        存档键: 聊天存档键() || '(拿不到对话号 —— 不读不写)',
        对话号: 当前对话号() || '(拿不到)',
        父文档行数: (function () { var d = 我的文档(); try { return d ? d.querySelectorAll('.message-flow-row').length : -1 } catch (e) { return -2 } })()
      }
    }
  })();

  /* ============================================================
     **看得见的日志：卡里调了兼容层的动作，记下来**
     ------------------------------------------------------------
     现象：「点了『创建』，什么反应都没有。」
     而兼容层到底收到没收到、发出去没有 —— 从外面看不见。

     所以把关键动作记进 localStorage（最多留 60 条）。
     出问题的时候点小鲸鱼「自定义」那一栏旁边那个调试按钮、
     或者在控制台敲 `__eleckoi日志()` 就能看到。
     （在 iframe 里跑，控制台要选对 frame。）
     ============================================================ */
  var 日志键 = 'eleckoi.shim.log'
  function 记一笔(什么, 详情) {
    try {
      var 旧 = []
      try { 旧 = JSON.parse(localStorage.getItem(日志键) || '[]') || [] } catch (e) { 旧 = [] }
      旧.push({ 时: new Date().toISOString().slice(11, 19), 什么: String(什么).slice(0, 60), 详情: String(详情 == null ? '' : 详情).slice(0, 300) })
      if (旧.length > 60) 旧 = 旧.slice(-60)
      localStorage.setItem(日志键, JSON.stringify(旧))
    } catch (e) {}
  }
  window.__eleckoi记一笔 = 记一笔
  /* **把页面报错也记下来（带调用栈）。**
     查「ResizeObserver loop completed with undelivered notifications」
     到底是谁引起的 —— 那条错会把整块界面换掉，而我们看不见它从哪来。 */
  try {
    window.addEventListener('error', function (e) {
      var 栈 = ''
      try { 栈 = String((e && e.error && e.error.stack) || '').split('\n').slice(0, 6).join(' | ') } catch (e2) {}
      记一笔('页面报错', String((e && e.message) || '') + '　' + 栈)
    })
    window.addEventListener('unhandledrejection', function (e) {
      记一笔('未处理的拒绝', String((e && e.reason && (e.reason.message || e.reason)) || '').slice(0, 200))
    })
  } catch (e) {}
  window.__eleckoi日志 = function () {
    try { return JSON.parse(localStorage.getItem(日志键) || '[]') } catch (e) { return [] }
  }
  window.__eleckoi清日志 = function () { try { localStorage.removeItem(日志键) } catch (e) {} }

  /* ============================================================
     **接住卡的「外接 API」请求 —— 转给本地桥。**
     ------------------------------------------------------------
     这是「玩家点按钮」那条路的最后一环。

     **问题**：有些卡的前端自己 fetch 一个 /chat/completions 去生成
     一段辅助内容（道渊的微信面板就是）。酒馆那套做法是让玩家自己
     填 base url + key —— 在 ElecKoi 里玩家没有 key 可填，
     就算填了也是第二份钱，而且那个 key 会跟着卡发出去。

     **做法**：拦下这类请求，改打到本机的「酒馆API桥」。
     桥用 ElecKoi 自己那份配置（订阅）转发出去，**主 agent 完全不知道**。

     **两条硬规矩：**

     ① **只认「真的在跟模型说话」的请求。**
        判据是三个都看：路径是 /chat/completions 或 /models、
        而且（带 Authorization 头 **或者** body 里有 model 字段）。
        卡去看公告、拉图片、下载文件的请求一律放过 ——
        拦错了会让卡里那些本来好好的功能全坏掉。

     ② **桥不在就原样放行。**
        桥是可选组件（要单独跑起来）。玩家可能自己填了能用的 key，
        或者那个功能本来就不重要 —— 绝不能因为桥没起就把请求弄死。
        所以：网络层失败 → 退回原地址重发；HTTP 有回应 → 原样给它。
     ============================================================ */

  /* 桥在哪。三个来源，优先级从高到低 ——
     都是为了「换端口不用重新做卡」。 */
  var 桥址 = (function () {
    try {
      var m = document.querySelector('meta[name="eleckoi-api-bridge"]')
      if (m && m.getAttribute('content')) return String(m.getAttribute('content')).replace(/\/+$/, '')
    } catch (e) {}
    try {
      var v = localStorage.getItem('eleckoi.bridge')
      if (v) return String(v).replace(/\/+$/, '')
    } catch (e) {}
    return 'http://127.0.0.1:19100'
  })()

  /* ============================================================
     **桥的状态要记着，而且要有超时。**
     ------------------------------------------------------------
     实测（真浏览器）：连一个没人听的端口**不是立刻失败，要等 2 秒**。
     （Node 里是立刻 ECONNREFUSED，浏览器里不是 —— 又一个只能进真浏览器才看得见的坑。）

     所以：
       · 已知「桥不通」，30 秒内不再去试 —— 不然卡每发一次请求都要白等 2 秒
       · 试桥时**自己带超时**：桥活着但卡住（比如上游在超时）也不会把卡拖死
       · 不通时每 30 秒重探一次 —— 玩家中途把桥起起来，能自己接上
     ============================================================ */
  var 桥状态 = null        /* null = 还不知道；true / false = 试过了 */
  var 桥探于 = 0
  var 桥超时毫秒 = 3000     /* 试桥最多等这么久 */
  var 桥冷却毫秒 = 30000    /* 知道不通之后，这么久内不再试 */
  window.__eleckoi桥 = function () { return { 地址: 桥址, 通不通: 桥状态, 探于: 桥探于 } }

  /* 带超时的 fetch —— 用来试桥，不能让它把卡拖住 */
  function 限时fetch(打哪, 选项, 毫秒) {
    return new Promise(function (好, 坏) {
      var 控 = new AbortController()
      var 定时 = setTimeout(function () { try { 控.abort() } catch (e) {} }, 毫秒)
      var 外 = 选项 && 选项.signal
      if (外) {
        try {
          if (外.aborted) 控.abort()
          else 外.addEventListener('abort', function () { try { 控.abort() } catch (e) {} })
        } catch (e) {}
      }
      var 用 = {}
      for (var k in (选项 || {})) 用[k] = 选项[k]
      用.signal = 控.signal
      原fetch.call(window, 打哪, 用).then(
        function (r) { clearTimeout(定时); 好(r) },
        function (e) { clearTimeout(定时); 坏(e) })
    })
  }

  /* ============================================================
     **generateRaw —— 让「外接 API」那个功能走本地桥。**
     ------------------------------------------------------------
     用户问的：「租借男友也有 api 设置，能不能通过之前设定好的修改
     让子 agent 代劳，而不需要自己填写？」

     这张卡的手机 / 论坛 / 朋友圈是这么生成的（从它的代码里读出来的）：

       await generateRaw({
         should_silence: true, max_chat_history: 0,
         custom_api: { apiurl, key, model, source },   // ← 玩家自己填的
         ordered_prompts: [ ... ]
       })

     而设置面板让玩家填的 apiurl / key 是**酒馆那套外接模型**——
     ElecKoi 里玩家没有 key 可填，也不该给玩家添第二份钱。

     **修法**：这一层自己实现 generateRaw，把请求转到**本地桥**
     （酒馆API桥.mjs，跑在玩家自己机器上，用的是他在工作台里配好的模型，
      也就是「之前设定好的那份」）。这样：

       · 卡一行都不用改（它还是老老实实调 generateRaw）
       · 玩家什么都不用填（custom_api 里的假 key 直接被丢掉）
       · 桥没起 → 明确报错写进日志，不是静悄悄没反应

     桥那边的规矩：只认 `/chat/completions` 和 `/models`，
     而且会自己把卡写的假模型名换成真存在的那个。
     ============================================================ */
  function 翻提示(源) {
    var 果 = []
    var 走 = function (p) {
      if (p == null) return
      if (typeof p === 'string') { if (p.trim()) 果.push({ role: 'user', content: p }); return }
      if (Array.isArray(p)) { p.forEach(走); return }
      if (typeof p !== 'object') return
      var 角 = (p.role === 'assistant' || p.role === 'system') ? p.role : 'user'
      var 文 = (typeof p.content === 'string') ? p.content : (typeof p.message === 'string' ? p.message : '')
      if (文) 果.push({ role: 角, content: 文 })
    }
    走(源)
    return 果
  }
  function 生成一段(选项) {
    var o = 选项 || {}
    var 消息们 = 翻提示(o.ordered_prompts || o.prompts || o.messages || [])
    if (!消息们.length) return Promise.reject(new Error('generateRaw：没有可用的提示'))
    var ca = o.custom_api || {}
    var 体 = { model: String(ca.model || ''), messages: 消息们, stream: false }
    if (typeof ca.temperature === 'number') 体.temperature = ca.temperature
    if (typeof ca.max_tokens === 'number') 体.max_tokens = ca.max_tokens
    /* **丢掉卡带来的 apiurl / key。**
       那是酒馆那套外接模型的凭据 —— 玩家没有，也不该有；
       而且有些卡会填「sk-xxxx」这种占位符，转发上去只会 401。 */
    记一笔('generateRaw', '走本地桥（' + 消息们.length + ' 条提示）')
    return 限时fetch(桥址 + '/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(体),
      cache: 'no-store'
    }, 190000).then(function (r) {
      return r.text().then(function (文) {
        if (!r.ok) {
          记一笔('generateRaw 失败', r.status + ' ' + String(文).slice(0, 160))
          throw new Error('本地桥回了 ' + r.status + '：' + String(文).slice(0, 160))
        }
        var j = null
        try { j = JSON.parse(文) } catch (e) {}
        var 出 = j && j.choices && j.choices[0]
        var 文2 = 出 ? ((出.message && 出.message.content) || 出.text) : null
        if (typeof 文2 !== 'string') {
          记一笔('generateRaw 失败', '看不懂的回应：' + String(文).slice(0, 160))
          throw new Error('本地桥回的东西看不懂：' + String(文).slice(0, 160))
        }
        记一笔('generateRaw 成功', String(文2).slice(0, 60))
        return 文2
      })
    }, function (e) {
      记一笔('generateRaw 失败', '桥没通：' + 桥址 + '　' + String((e && e.message) || e))
      throw new Error('卡在调外接模型，但本地桥没通（' + 桥址 + '）。' +
        '这是那个「API 设置」要的东西 —— 在制卡工具里点一下「起桥」就行，' +
        '玩家自己不用填 key。')
    })
  }
  window.generateRaw = 生成一段
  window.generate = 生成一段
  window.generateRawLike = 生成一段

  function 探桥() {
    return 限时fetch(桥址 + '/__ping', { cache: 'no-store' }, 桥超时毫秒).then(function (r) {
      桥状态 = !!r.ok
      桥探于 = Date.now()
      return 桥状态
    }, function () { 桥状态 = false; 桥探于 = Date.now(); return false })
  }

  function 取头(输入, 选项) {
    var h = (选项 && 选项.headers) || (输入 && typeof 输入 === 'object' ? 输入.headers : null)
    if (!h) return {}
    var 出 = {}
    try {
      if (typeof h.forEach === 'function' && !Array.isArray(h)) h.forEach(function (v, k) { 出[k] = v })
      else if (Array.isArray(h)) h.forEach(function (x) { if (x && x.length === 2) 出[x[0]] = x[1] })
      else for (var k in h) 出[k] = h[k]
    } catch (e) {}
    return 出
  }

  function 是模型调用(址, 头, 体) {
    var 净 = String(址 || '').split('?')[0].split('#')[0]
    /* 只认这两种路。**别放宽** —— 卡里别的 fetch 都是正当的。 */
    if (!/\/(chat\/completions|completions|models)\/?$/.test(净)) return false
    var 有钥匙 = false
    var 有模型 = false
    for (var k in 头) {
      if (/^authorization$/i.test(k) && String(头[k] || '').trim()) 有钥匙 = true
    }
    try {
      if (typeof 体 === 'string') 有模型 = /"model"\s*:/.test(体)
      else if (体 && typeof 体 === 'object' && !体.byteLength) 有模型 = ('model' in 体)
    } catch (e) {}
    return 有钥匙 || 有模型
  }

  var 原fetch = window.fetch
  if (typeof 原fetch === 'function' && !window.__eleckoi原fetch) {
    window.__eleckoi原fetch = 原fetch
    window.fetch = function (输入, 选项) {
      var 自 = this
      var 原参 = [输入, 选项]
      var 址 = '', 法 = 'GET', 体
      try {
        if (typeof 输入 === 'string') 址 = 输入
        else if (输入 && typeof 输入 === 'object') { 址 = 输入.url || ''; 法 = String(输入.method || 'GET').toUpperCase() }
        if (选项) { if (选项.method) 法 = String(选项.method).toUpperCase(); 体 = 选项.body }
        if (体 === undefined && 输入 && typeof 输入 === 'object') { try { 体 = 输入.body } catch (e) {} }
      } catch (e) { return 原fetch.apply(自, 原参) }

      var 头 = 取头(输入, 选项)
      if (!是模型调用(址, 头, 体)) return 原fetch.apply(自, 原参)

      /* **流的 body 用不了两次** —— 那种情况别拦，原样放行 */
      if (体 && typeof 体 === 'object' && typeof 体.getReader === 'function') return 原fetch.apply(自, 原参)

      /* 已知桥不通、而且刚探过 —— 直接放行，别白等那 2 秒 */
      if (桥状态 === false && (Date.now() - 桥探于) < 桥冷却毫秒) {
        记一笔('桥不通（刚探过），原样放行', String(址).slice(0, 60))
        return 原fetch.apply(自, 原参)
      }

      var 余 = String(址).replace(/^[a-zA-Z][\w+.-]*:\/\/[^/]+/, '')
      var 到桥 = 桥址 + (余 || '/chat/completions')
      var 桥选项 = { method: 法, headers: 头 }
      if (体 !== undefined && 体 !== null) 桥选项.body = 体
      try { if (选项 && 选项.signal) 桥选项.signal = 选项.signal } catch (e) {}

      记一笔('外接 API → 本地桥', 法 + ' ' + String(址).slice(0, 70))

      return 限时fetch(到桥, 桥选项, 桥超时毫秒).then(function (r) {
        /* 桥答了（哪怕答的是错）就说明桥在 —— 那是真答案，原样给它 */
        if (桥状态 !== true) { 桥状态 = true; 桥探于 = Date.now(); 记一笔('桥通了', r.status + '') }
        return r
      }, function (错) {
        /* 网络层失败 = 桥没起。**退回原地址重发** ——
           玩家可能自己配了能用的 key，别因为桥没起就把功能弄死。 */
        if (桥状态 !== false) { 桥状态 = false; 桥探于 = Date.now(); 记一笔('桥不通，退回原地址', String((错 && 错.message) || 错).slice(0, 60)) }
        return 原fetch.apply(自, 原参)
      })
    }
  }

  /* 桥在不在 —— 探一次写进日志，方便排查「点了没反应」；之后每 30 秒补探一次，
     玩家中途把桥起起来能自己接上。 */
  setTimeout(function () {
    探桥().then(function (在) { 记一笔('桥探测', 在 ? '在 ' + 桥址 : '没起（' + 桥址 + '）') })
  }, 2500)
  setInterval(function () {
    if (document && document.hidden) return       /* 页面在后台就别折腾 */
    if (桥状态 === true) return                  /* 已经在用着，不用反复探 */
    探桥()
  }, 桥冷却毫秒)

  /* 收尾：广播一次「装好了」 */
  好了(function () { 发('tavern-shim-ready'); 刷新快照() });

  /* 自检：主干那几个名字都在不在。不在就留个记号，别让它静默 */
  try {
    var 缺 = []
    if (typeof window.getVariables !== 'function') 缺.push('getVariables')
    if (typeof window.eventOn !== 'function') 缺.push('eventOn')
    if (typeof window.triggerSlash !== 'function') 缺.push('triggerSlash')
    if (typeof window.errorCatched !== 'function') 缺.push('errorCatched')
    if (!window.Mvu || typeof window.Mvu.getMvuData !== 'function') 缺.push('Mvu')
    if (typeof window.fetch !== 'function' || !window.__eleckoi原fetch) 缺.push('fetch 拦截')
    if (缺.length) console.warn('[酒馆兼容层] 这几个名字没装上：' + 缺.join(', '))
  } catch (e) {}

  } catch (错) {
    /* 走到这儿说明兼容层自己有 bug。
       **绝不能让这个错误冒到 window 上** —— 见上面那段注释。
       在这儿吃掉，只留在控制台，并且记个名字方便排查。 */
    try {
      window.__eleckoiTavernShim错 = String((错 && 错.message) || 错)
      console.error('[酒馆兼容层] 装载时出错（已吞掉，界面不受影响）：', 错)
    } catch (e2) {}
  }
})();











