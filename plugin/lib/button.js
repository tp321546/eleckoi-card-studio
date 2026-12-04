/* ============================================================
   做卡入口（浏览器端）
   ------------------------------------------------------------
   **这个文件是通过自己的路由加载的，不是内联注入的。**
   注入那一行是纯 ASCII 的引导代码（要经 IPC 到渲染层），逻辑走这里。

   ============================================================
   **位置：侧边栏底部；实在找不到才退回右下角。**
   ------------------------------------------------------------
   锚点用 `[class*="footArea"]` —— **不能写死整个类名**。
   DSH 用 CSS Modules，类名长这样：

     hHd-Xa_footArea        ← 前缀是构建 hash，每次发版都可能变

   属性选择器匹配**子串**，前缀变了照样命中。

   ============================================================
   **两条踩过的坑（都写在这儿，别再踩第三次）**
   ------------------------------------------------------------
   ① `if (!挂上去()) { 等一会儿再试 }` 那种写法里，
      「挂上去」只要 document.body 在就返回 true —— **永远是成功**，
      于是重试那段一次都没跑过，脚本一开就落到了右下角。
      现在：`试()` 无条件继续重试，不给它「一次成功」的机会。

   ② 静默失败最难查。所以这个脚本每一步都往
      `/dsh-card-studio/probe` 报一句（进插件日志）。
      用户说「看不见」的时候，日志里要有答案。
   ============================================================ */
(function () {
  var ID = "dsh-card-studio-btn"
  var S = "/dsh-card-studio/status"
  var P = "/dsh-card-studio/probe"
  var 上一次 = ""
  var 报过位置 = ""
  var 报过找不到 = false
  var 报过异常 = false
  /* ============================================================
     **先给侧边栏一小段时间，等不到就先用保底位置。**
     ------------------------------------------------------------
     不能无限等（用户会以为「没有入口」），也不能不等
     （那就会像第一版那样永远待在右下角）。
     4 秒足够 React 把外壳挂出来；出来了就会立刻搬进去。
     ============================================================ */
  var 开跑 = Date.now()
  var 宽限 = 4000

  /* **上报不能反过来把主流程拖垮** —— 整段包起来，异步、不 await。 */
  function 报(什么) {
    try {
      fetch(P, { method: "POST", cache: "no-store", body: String(什么).slice(0, 2000) })
        .catch(function () {})
    } catch (e) {}
  }

  /* ============================================================
     **找侧边栏：先按名字，再按位置。**
     ------------------------------------------------------------
     按名字那句本来只试 footArea / footerActions。而真机上
     （日志显示）**30 秒都没找到** —— 说明名字这条路不一定靠得住。
     所以再补一条**完全不看类名**的：按几何找左侧那一列。

     侧边栏的几何特征很明确：窄（40~320px）、高（占窗口一半以上）、贴左边。
     用 `elementsFromPoint` 在左边几个点上问「这儿是谁」，往上挑第一个满足的。
     ============================================================ */
  function 几何找() {
    try {
      if (typeof document.elementsFromPoint !== 'function') return null
      var 高 = window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 800
      var 宽 = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 1200
      var x = Math.max(8, Math.min(30, Math.round(宽 * 0.02)))
      var 点 = [[x, 高 - 40], [x, 高 - 100], [x, 高 - 160], [x, Math.round(高 * 0.6)], [x, Math.round(高 * 0.3)]]
      for (var i = 0; i < 点.length; i++) {
        var 列 = document.elementsFromPoint(点[i][0], 点[i][1]) || []
        for (var j = 0; j < 列.length; j++) {
          var el = 列[j]
          if (!el || typeof el.getBoundingClientRect !== 'function') continue
          var r = el.getBoundingClientRect()
          if (r.width >= 40 && r.width <= 320 && r.height >= 高 * 0.5 && r.left <= 48) {
            /* 在这一列里再找一次「底部那块」—— 找到就挂进去（最贴用户指的位置） */
            var 底 = null
            try { 底 = el.querySelector('[class*="footArea"]') || el.querySelector('[class*="footerActions"]') || el.querySelector('[class*="settingsArea"]') } catch (e) {}
            if (底) return { 元素: 底, 名: '几何·底部' }
            return { 元素: el, 名: '几何·整列', 插在最后: true }
          }
        }
      }
    } catch (e) {}
    return null
  }

  function 找锚() {
    /* ============================================================
       **只有名字太泛的那两个才检查尺寸。**
       ------------------------------------------------------------
       一开始我对所有候选都要求「高度占窗口一半」—— 那是错的：
       `footArea` **只有 80 来像素高**（它是侧栏底部那一条），
       真机上会被这条检查挡掉，于是又找不到。

       会撞上小图标的只有 `sidebar` / `rail` 这种泛词，
       前四个是 DSH 自己的确切名字，见到就认。
       ============================================================ */
    var 要够大 = { sidebar: 1, rail: 1 }
    var 试 = ["footArea", "footerActions", "settingsArea", "panelList", "sidebar", "rail"]
    for (var i = 0; i < 试.length; i++) {
      try {
        var el = document.querySelector("[class*=\"" + 试[i] + "\"]")
        if (!el) continue
        if (!要够大[试[i]]) return { 元素: el, 名: 试[i] }
        var r = null
        try { r = el.getBoundingClientRect ? el.getBoundingClientRect() : null } catch (e2) { r = null }
        var 高 = (window.innerHeight || 800)
        /* 拿不到布局（宽高都是 0）就不拿它当判据 —— 别把能用的锚挡掉 */
        var 有尺寸 = !!(r && (r.width > 0 || r.height > 0))
        if (!有尺寸 || (r.height >= 高 * 0.5 && r.width >= 30)) return { 元素: el, 名: 试[i] }
      } catch (e) {}
    }
    return 几何找()
  }

  /* 找不到侧边栏时，把「看到了什么」报回来 —— 一次就够。 */
  function 报现场() {
    try {
      var 边 = []
      var 全 = document.querySelectorAll("[class]")
      for (var i = 0; i < 全.length && 边.length < 40; i++) {
        var c = String(全[i].getAttribute("class") || "")
        /* 只挑可能和外壳/侧栏有关的，别的没信息量 */
        if (/sidebar|foot|rail|nav|panel|shell|root|layout|area/i.test(c)) 边.push(全[i].tagName + "." + c)
      }
      var 概 = {
        怎么了: "没找到侧边栏锚点",
        /* **在哪个文档里跑** —— 如果应用是 iframe，这段脚本就在错的文档里，
           怎么找都找不到侧边栏。 */
        地址: String(location && location.href || '').slice(0, 120),
        标题: String(document.title || '').slice(0, 60),
        顶层: (function () { try { return window.top === window } catch (e) { return '取不到' } })(),
        iframe数: (function () { try { return document.querySelectorAll('iframe').length } catch (e) { return -1 } })(),
        readyState: document.readyState,
        有body: !!document.body,
        元素总数: document.getElementsByTagName("*").length,
        候选: 边
      }
      报("现场 " + JSON.stringify(概))
    } catch (e) { 报("报现场也炸了：" + (e && e.message)) }
  }

  /* ============================================================
     **要显眼。**
     ------------------------------------------------------------
     用户：「这个写卡在左下角去了，这个没问题，但是请务必做得更显眼一点，
           换做别人，找半天也找不到这个图标啊。」

     他说得对。原来那版是 `currentColor` 灰线条 + 透明底 + 36px ——
     **和它旁边那排图标长得一模一样**，放在一列灰图标里等于隐身。

     **「一列图标里的一个图标」和「一个按钮」是两个东西。**
     别人要找到它，靠的是**文字**和**颜色** —— 扫视时人先看这两样，
     图形是最后才看的。

     所以现在：
       · 实心蓝底 + 白图标（旁边全是灰线框，一眼就分得出来）
       · 图标**下面**写「做卡」两个字（10px，整个按钮还是 38px 高）
       · 底下垫一层蓝光，旁边那排没有
       · 头一回装上时轻轻呼吸几下 —— **点过一次就不再呼吸**（记住了）
       · 角上一个小红点，也是点过就没

     状态不对（工作台没起来）时换成**琥珀色**，不是灰色 ——
     灰回去就又和旁边一样了。
     ============================================================ */
  var 蓝1 = "#4d8dfb"
  var 蓝2 = "#1f5fd6"
  var 琥珀1 = "#e8a838"
  var 琥珀2 = "#b8791c"
  var 蓝底 = "linear-gradient(135deg," + 蓝1 + "," + 蓝2 + ")"
  var 琥珀底 = "linear-gradient(135deg," + 琥珀1 + "," + 琥珀2 + ")"
  var CSS的ID = "dsh-card-studio-css"
  var 徽标ID = "dsh-card-studio-dot"
  var 呼吸类 = "dsh-card-pulse"
  var 记住的键 = "dsh-card-studio/看过了"

  /* ============================================================
     **「点过了」这件事要记住。**
     ------------------------------------------------------------
     呼吸和小红点是**给第一次找路的人**用的。
     找到了还一直闪，那就是骚扰。

     localStorage 可能被禁（隐私模式、沙箱）—— 那就当没记住，
     最坏的结果是多闪两下，不影响用。
     ============================================================ */
  function 看过了() {
    try { return localStorage.getItem(记住的键) === "1" } catch (e) { return false }
  }
  function 记下来() {
    try { localStorage.setItem(记住的键, "1") } catch (e) {}
  }
  function 加类(b, c) {
    try { if (b.classList) b.classList.add(c) } catch (e) {
      try { b.setAttribute("class", ((b.getAttribute("class") || "") + " " + c).trim()) } catch (e2) {}
    }
  }
  function 去类(b, c) {
    try { if (b.classList) b.classList.remove(c) } catch (e) {}
  }

  /* 呼吸那几下的样式。**放一个 style 标签**（伪类的样式没法用行内 style 写）。 */
  function 装样式() {
    try {
      if (document.getElementById(CSS的ID)) return
      var s = document.createElement("style")
      s.id = CSS的ID
      s.textContent =
        "@keyframes dsh-card-puff{" +
          "0%,100%{box-shadow:0 2px 10px rgba(31,95,214,.45),0 0 0 0 rgba(77,141,251,.55)}" +
          "50%{box-shadow:0 3px 18px 4px rgba(77,141,251,.95),0 0 0 7px rgba(77,141,251,.10)}" +
        "}" +
        "@media (prefers-reduced-motion: no-preference){" +
          "#" + ID + "." + 呼吸类 + "{animation:dsh-card-puff 1.5s ease-in-out 4}" +
        "}" +
        "#" + ID + ":hover{filter:brightness(1.12)}" +
        "#" + ID + ":active{transform:translateY(1px)}"
      var 家 = document.head || document.documentElement
      if (家) 家.appendChild(s)
    } catch (e) {}
  }

  function 画图标(b, 尺寸) {
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"'
      + ' stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"'
      + ' width="' + 尺寸 + '" height="' + 尺寸 + '" aria-hidden="true" style="display:block">'
      + '<rect x="3" y="4.5" width="18" height="15" rx="2.4"></rect>'
      + '<path d="M7.5 9.5h9M7.5 13h6"></path>'
      + '<path d="M15.5 16.5h3"></path>'
      + "</svg>"
  }

  /* ============================================================
     **「做卡」这两个字是这次的重点。**
     ------------------------------------------------------------
     图标要认半天，**字不用认**。
     侧栏那版竖着排（图标在上、字在下），字体 10px ——
     整个按钮还是 38px 高，和旁边那排图标一样高，不会把那一列撑歪。
     ============================================================ */
  function 加字(b, 侧栏) {
    if (b.querySelector("span")) return
    var s = document.createElement("span")
    s.textContent = "做卡"
    s.style.cssText = 侧栏
      ? "font:10px/11px system-ui,-apple-system,sans-serif;letter-spacing:.5px;margin-top:1px;white-space:nowrap;pointer-events:none"
      : "margin-left:6px;font:13px/1 system-ui,-apple-system,sans-serif;white-space:nowrap;pointer-events:none"
    b.appendChild(s)
  }

  /* 角上那个小红点 —— 只有「还没点过」的时候在。 */
  function 加红点(b) {
    if (看过了()) return
    try { if (b.querySelector("i")) return } catch (e) {}
    var i = document.createElement("i")
    i.id = 徽标ID
    i.style.cssText = "position:absolute;top:-2px;right:-2px;width:9px;height:9px;"
      + "border-radius:50%;background:#ff4d4f;box-shadow:0 0 7px rgba(255,77,79,.95);pointer-events:none"
    b.appendChild(i)
  }

  /* 用户找到了 —— 红点撤掉、呼吸停下，以后不再来。 */
  function 已发现(b) {
    记下来()
    去类(b, 呼吸类)
    try {
      var i = b.querySelector("i")
      if (i && i.parentNode) i.parentNode.removeChild(i)
    } catch (e) {}
  }

  function 上色(b, 状态, 址, 话) {
    var 能点 = (状态 === "ready" || 状态 === "external")
    b.dataset.能点 = 能点 ? "1" : ""
    if (能点) {
      b.style.background = 蓝底
      b.style.opacity = "1"
    } else if (状态 === "starting") {
      /* 正在起 —— 还是蓝的，只是暗一点（**不能灰**：灰了又认不出来了） */
      b.style.background = 蓝底
      b.style.opacity = "0.6"
    } else {
      /* 起不来 —— 换琥珀色。**还是显眼的**，而且颜色本身就说明「不对劲」。 */
      b.style.background = 琥珀底
      b.style.opacity = "1"
    }
    b.title = 能点
      ? ("做卡 —— 打开写卡工作台\n" + 址)
      : (话 || "工作台没起来") + "\n\n看插件日志：eleckoi-card-runtime.log"
    if (能点) b.href = 址
  }

  function 问(b) {
    try {
      fetch(S, { cache: "no-store" })
        .then(function (r) { return r.json() })
        .then(function (d) {
          var 状态 = d["状态"] || d.status || ""
          var 址 = d["址"] || d.addr || ""
          var 话 = d["话"] || d.msg || ""
          if (状态 !== 上一次) { 上一次 = 状态 }
          上色(b, 状态, 址, 话)
        })
        .catch(function () {
          b.style.background = 琥珀底
          b.title = "问不到 " + S + " —— 插件可能没加载"
        })
    } catch (e) {}
  }

  function 建按钮(侧栏) {
    var b = document.createElement("a")
    b.id = ID
    b.target = "_blank"
    b.rel = "noreferrer"
    b.setAttribute("role", "button")
    b.setAttribute("aria-label", "做卡 —— 打开写卡工作台")
    b.dataset.款式 = 侧栏 ? "侧栏" : "浮动"
    if (侧栏) {
      /* 和旁边那排图标**同高**（38px），宽度 38px，竖排图标+字。 */
      b.style.cssText = "display:flex;flex-direction:column;align-items:center;justify-content:center;"
        + "box-sizing:border-box;width:38px;height:38px;padding:3px 0;margin:4px auto;"
        + "border-radius:10px;border:none;cursor:pointer;flex:none;text-decoration:none;"
        + "position:relative;color:#fff;background:" + 蓝底 + ";"
        + "box-shadow:0 2px 10px rgba(31,95,214,.45)"
      画图标(b, 17)
      加字(b, true)
      加红点(b)
    } else {
      /* 浮动保底那版：横排、有字、更亮 —— 它周围什么都没有，得自己把话说清。 */
      b.style.cssText = "display:flex;flex-direction:row;align-items:center;justify-content:center;"
        + "width:auto;height:auto;padding:9px 15px;border-radius:20px;border:none;flex:none;"
        + "cursor:pointer;text-decoration:none;position:relative;color:#fff;"
        + "background:" + 蓝底 + ";box-shadow:0 3px 14px rgba(31,95,214,.55)"
      画图标(b, 18)
      加字(b, false)
      加红点(b)
    }
    /* **hover 用 JS 也写一份** —— style 标签万一没装上（没 head）也能有反馈。 */
    b.onmouseenter = function () { b.style.filter = "brightness(1.12)" }
    b.onmouseleave = function () { b.style.filter = "" }
    /* 点一下 → 让宿主去开浏览器。
       （ElecKoi 是 Electron：<a target="_blank"> 指向外部地址会被拦掉，
         表现是「看得见、点了没反应」。这条真踩过。） */
    b.onclick = function (ev) {
      ev.preventDefault()
      /* **点过就算找到了** —— 红点和呼吸从此退场 */
      已发现(b)
      if (b.dataset.能点 !== "1") { 报("点了但还不能点：" + (b.title || "")); return }
      报("被点了")
      b.style.opacity = "0.5"
      try {
        fetch("/dsh-card-studio/open", { method: "POST" })
          .then(function (r) { return r.json() })
          .then(function (d) {
            /* **开没开成要看得出来。**
               原来不管成没成都当成功 —— 用户眼前什么都没有，
               只能猜「是不是我点错了」。 */
            if (d && d.好 === false) {
              b.style.background = 琥珀底
              b.style.opacity = "1"
              b.title = "浏览器没打开（" + (d.为什么 || "不知道原因") + "）\n" +
                "自己开这个地址：" + (d.址 || "") + "\n\n详见插件日志 " + S
              报("开浏览器没成：" + (d.为什么 || ""))
              return
            }
            setTimeout(function () { 问(b) }, 1500)
          })
          .catch(function () {
            try { if (b.href) window.open(b.href, "_blank") } catch (e) {}
            b.style.opacity = "1"
          })
      } catch (e) { 报("点的时候炸了：" + (e && e.message)) }
    }
    return b
  }
  function 在位() {
    var b = document.getElementById(ID)
    if (!b || !b.parentNode) return false
    var 锚 = 找锚()
    return !!(锚 && 锚.元素.contains(b))
  }

  function 放到右下角(b) {
    var d = document.body || document.documentElement
    if (!d) return false
    /* **只补定位，别再动外观** —— 外观在 建按钮 里已经定好了，
       在这儿再写一遍 color/background 就会把字色和蓝底冲掉。 */
    /* 位置**避开右下角那块** —— 小鲸鱼挂件常年蹲在那儿，压上去两边都点不着。 */
    b.style.cssText += ";position:fixed;right:16px;bottom:150px;z-index:2147483000"
    b.style.opacity = "1"
    d.appendChild(b)
    return true
  }

  function 挂上去() {
    if (在位()) return true
    var 旧的 = document.getElementById(ID)
    if (旧的 && 旧的.parentNode) 旧的.parentNode.removeChild(旧的)
    var 锚 = 找锚()
    if (!锚 && !报过找不到) { 报过找不到 = true; 报现场() }
    /* 宽限内没等到侧边栏就先不动 —— 免得在右下角闪一下又搬走 */
    if (!锚 && (Date.now() - 开跑) < 宽限) return false
    /* **参数是「挂在侧栏里吗」，不是「要不要字」。**
       原来叫 要不要字，是 `!锚`（浮动的才要字）；改名之后调用点没跟着改，
       于是挂进侧栏的也套了浮动那套样式（横排、圆角 20px）——
       测试里看出来了（「高度还是 38px」那条报错）。 */
    var b = 建按钮(!!锚)
    var 位置
    if (锚) {
      if (锚.插在最后) {
        /* 整列那种：插在最后一个孩子**前面** —— 直接 append 会把列撑高、
           新按钮被 overflow 剪掉（列是 height:100%）。 */
        var 末 = 锚.元素.lastElementChild
        if (末 && 末.parentNode === 锚.元素) 锚.元素.insertBefore(b, 末)
        else 锚.元素.appendChild(b)
      } else {
        锚.元素.appendChild(b)
      }
      位置 = "侧边栏[" + 锚.名 + "]"
    }
    else {
      if (!放到右下角(b)) { 报("连右下角都放不下：没有 body 也没有 documentElement"); return false }
      位置 = "右下角保底"
    }
    /* 第一回装上：上样式 + 轻轻呼吸几下（点过就不再呼吸） */
    装样式()
    if (!看过了()) 加类(b, 呼吸类)
    if (位置 !== 报过位置) {
      报过位置 = 位置
      报("入口已挂上：" + 位置)
    }
    问(b)
    return true
  }

  function 循环() {
    try { 挂上去() } catch (e) {
      if (!报过异常) { 报过异常 = true; 报("挂的时候炸了：" + (e && e.message)) }
    }
  }

  var t0 = Date.now()
  function 起() {
    报("脚本开跑 readyState=" + document.readyState + " 有body=" + !!document.body)
    /* **立刻就试一次，然后无条件一直重试。**
       不设上限 —— 侧边栏什么时候出来，不由我们决定。 */
    循环()
    try {
      new MutationObserver(function () { 循环() })
        .observe(document.documentElement, { childList: true, subtree: true })
    } catch (e) { 报("MutationObserver 没起来：" + (e && e.message)) }
    setInterval(循环, 2000)
    setTimeout(function () { 报("三秒后：入口=" + (document.getElementById(ID) ? "在" : "不在") + " 位置=" + (报过位置 || "（没挂上）") + " 用时=" + (Date.now() - t0) + "ms") }, 3000)
  }

  try {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { try { 起() } catch (e) {} })
    } else { 起() }
  } catch (e) {
    报("最外层就炸了：" + (e && e.message))
  }
})()
