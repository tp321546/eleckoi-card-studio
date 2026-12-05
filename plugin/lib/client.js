/* ============================================================
   做卡入口 · 客户端插件（2026-10-16 重写第 4 版 · 放到侧栏那排图标里）
   ------------------------------------------------------------
   作者要的位置：左侧「你」上面那排图标 = **sidebar.panellist** 槽位。
   而 ElecKoi 的壳对这一槽位有个硬条件（读它源码得到的，不是猜的）：

     navigationItems = entriesOfSlot('sidebar.panellist')
       .filter(entry => panels.has(entry.options.id) || shellActions.has(entry.options.id))
     // panels = entriesOfSlot('main').map(e => e.options.key)

   也就是说：**只注册图标没用** —— 还得在 main 槽位注册一个
   「key 和这个 id 一模一样」的页面，点图标才会切到那个页面去。
   所以这里成对注册：main（页面）+ sidebar.panellist（图标）。

   页面里放的是工作台的 iframe（http://127.0.0.1:7317/），也就是**网页版**。
   为什么不用 Electron 的 webview：那是独立合成层，和页面里的 z-index 不是一套
   规则 —— 试过一版，DSH 的头部直接穿在工作台上面，界面叠乱（用户：「界面乱掉了」）。
   iframe 是普通 DOM，实测能加载（load 事件到）。

   工作台本体仍由**宿主那半**（lib/index.js）在插件加载时自动拉起。
   ============================================================ */
(function () {
  if (typeof window === 'undefined' || !window.__ModuleLoader__) return
  window.__ModuleLoader__.load({
    /* id 必须等于包名（官方契约：浏览器产物注册的懒工厂 id = 包名） */
    id: 'eleckoi-card-runtime',
    factory: function (require) {
      var React = require('react')
      var 面板键 = 'eleckoi-card-runtime-studio'

      function 记账(键, 值) {
        try {
          var 本 = window.__cardStudioStatus || (window.__cardStudioStatus = {})
          本[键] = 值
        } catch (e) { }
      }

      function 报(怎么了) {
        try {
          fetch('/dsh-card-studio/probe', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ 怎么了: 怎么了, 来自: 'client-plugin' })
          }).catch(function () { })
        } catch (e) { }
      }

      /* 工作台起没起 —— 宿主那半的 /status 才是权威（它负责拉起它）；retry=1 会触发宿主即时复核/恢复 */
      function 拉(重试) {
        var 选项 = { cache: 'no-store' }
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
          选项.signal = AbortSignal.timeout(重试 ? 18000 : 8000)
        }
        return fetch('/dsh-card-studio/status' + (重试 ? '?retry=1' : ''), 选项)
          .then(function (r) { return r.json() })
          .catch(function () { return null })
      }

      /* ============================================================
         ① 侧栏那排图标里的一个（**只画图标**）
         ------------------------------------------------------------
         外面那个可点的按钮、aria-label、选中态都是 ElecKoi 的壳按 label 生成的
         （它把每个 panellist 条目渲染成一个 rail-nav-button）。
         所以我们这里只返回图形，别自己再套一个 button（会套出嵌套按钮）。
         ============================================================ */
      function 制卡图标() {
        return React.createElement('svg', {
          width: '22', height: '22', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false'
        },
          React.createElement('rect', { x: '1.2', y: '2.6', width: '9.6', height: '12', rx: '1.6', fill: 'none', stroke: 'currentColor', strokeWidth: '1.3' }),
          React.createElement('rect', { x: '5.4', y: '3.4', width: '9.4', height: '12', rx: '1.6', fill: 'none', stroke: 'currentColor', strokeWidth: '1.3' }),
          React.createElement('path', { d: 'M7.6 7.4h5', stroke: 'currentColor', strokeWidth: '1.1', strokeLinecap: 'round' }),
          React.createElement('path', { d: 'M7.6 9.6h3.4', stroke: 'currentColor', strokeWidth: '1.1', strokeLinecap: 'round' })
        )
      }

      /* ============================================================
         ② 点图标之后切过去的那个页面：工作台（网页版）装进 iframe
         ============================================================ */
      function 工作台页() {
        /* **useState 返回的是数组**：取 [0] 当值、[1] 当设置函数。
           第一版写成 var 态 = React.useState(null) 然后读 态.状态 —— 态 是数组，
           那个字段永远是 undefined，于是「工作台还没起来」那条提示一直挂着（假警报）。 */
        var 态对 = React.useState(null), 设态 = 态对[1]
        var 态 = 态对[0]
        var 次 = React.useState(0), 第几次 = 次[0], 设次 = 次[1]
        var 载入对 = React.useState(''), 设载入址 = 载入对[1]
        var 载入址 = 载入对[0]
        var 失对 = React.useState(0), 连续失败 = 失对[0], 设连续失败 = 失对[1]
        var 试对 = React.useState(false), 重试中 = 试对[0], 设重试中 = 试对[1]
        var 载入址Ref = React.useRef('')
        载入址Ref.current = 载入址

        React.useEffect(function () {
          var 活 = true
          var 序 = 0
          var 已收 = 0
          var 计时 = null
          function 排下次(已就绪) {
            if (!活) return
            if (计时) clearTimeout(计时)
            /* 就绪后放缓至 12s 低频巡检；启动阶段 3s 快速跟进 */
            计时 = setTimeout(function () { 问(false) }, 已就绪 ? 12000 : 3000)
          }
          function 问(主动重试) {
            var 本次 = ++序
            if (主动重试) 设重试中(true)
            拉(!!主动重试).then(function (d) {
              if (!活 || 本次 <= 已收) return
              已收 = 本次
              if (主动重试) 设重试中(false)
              var 现已载入 = !!载入址Ref.current
              if (!d) {
                /* iframe 已正常载入时，忽略单次偶发状态拉取抖动（如手机切后台/解包大卡繁忙），绝不闪出误报横幅 */
                if (!现已载入) 设态(null)
                else 设连续失败(function (n) { return n + 1 })
                排下次(现已载入)
                return
              }
              var 新址 = typeof d.址 === 'string' ? d.址.trim() : ''
              var 就绪 = (d.状态 === 'ready' || d.状态 === 'external') && !!新址
              if (就绪) {
                设连续失败(0)
                设态(d)
                设载入址(新址)
              } else if (d.状态 === 'failed') {
                设连续失败(function (n) { return n + 1 })
                设态(d)
              } else {
                设连续失败(0)
                设态(d)
              }
              排下次(就绪)
            })
          }
          问(第几次 > 0)
          return function () { 活 = false; if (计时) clearTimeout(计时) }
        }, [第几次])

        /* external = 工作台是上一次留下的进程（插件接管中），照样是能用的；
           只认 ready 会让「用接管实例」时一直挂假警报（用户报的「还是不行」）。 */
        var 好 = !!(态 && (态.状态 === 'ready' || 态.状态 === 'external') && typeof 态.址 === 'string' && 态.址.trim())
        var 有载入 = !!载入址
        var 提示 = ''
        if (重试中) 提示 = '正在重新连接工作台…'
        else if (态 && 态.状态 === 'failed' && (!有载入 || 连续失败 >= 2)) 提示 = '工作台暂不可用，可重试。'
        else if (!有载入 && 态 && 态.状态 === 'starting') 提示 = '工作台正在启动…'
        else if (!有载入 && !好) 提示 = '正在等待工作台就绪…'

        return React.createElement('div', {
          style: { width: '100%', height: '100%', display: 'flex', flexDirection: 'column', minHeight: '0' }
        },
          提示 ? React.createElement('div', {
            style: {
              flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 12px',
              fontSize: '12px', background: 'rgba(200,120,0,.14)', borderBottom: '1px solid rgba(200,120,0,.35)'
            }
          },
            React.createElement('span', null, 提示),
            React.createElement('button', {
              type: 'button',
              disabled: 重试中,
              onClick: function () { 设连续失败(0); 设次(第几次 + 1) },
              style: { padding: '2px 10px', fontSize: '12px', borderRadius: '6px', cursor: 重试中 ? 'wait' : 'pointer', background: 'transparent', color: 'inherit', border: '1px solid currentColor', opacity: 重试中 ? 0.6 : 1 }
            }, 重试中 ? '重试中…' : '重试')
          ) : null,
          有载入 ? React.createElement('iframe', {
            src: 载入址,
            title: '写卡工作台',
            style: { flex: '1 1 auto', width: '100%', border: '0', background: '#fff', minHeight: '0' }
          }) : null
        )
      }

      return {
        inject: ['slots'],
        apply: function (ctx) {
          /* **标志位越早置越好**：老那段注入脚本（webserver/index-inject 的引导代码）
             看到 window.__cardStudioClientPlugin 就自己不注入，免得出现两个入口。 */
          try { window.__cardStudioClientPlugin = true } catch (e) { }
          记账('客户端插件已挂', new Date().toISOString())
          记账('槽位', 'sidebar.panellist + main')
          报('客户端插件已挂 · sidebar.panellist（侧栏那排图标）')

          /* 成对注册：main 的 key 必须与 panellist 的 id 一模一样，图标才会出现在那排里 */
          ctx.slots.inject('main', function () {
            return ctx.slots.register({
              name: 'main',
              key: 面板键,
              registrant: 'eleckoi-card-runtime'
            }, 工作台页)
          })

          ctx.slots.inject('sidebar.panellist', function () {
            return ctx.slots.register({
              name: 'sidebar.panellist',
              id: 面板键,
              order: 30,
              label: '写卡工作台',
              registrant: 'eleckoi-card-runtime'
            }, 制卡图标)
          })
        }
      }
    }
  })
})()
