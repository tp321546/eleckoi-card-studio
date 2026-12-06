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
        var 控制器 = typeof AbortController === 'function' ? new AbortController() : null
        if (控制器) 选项.signal = 控制器.signal
        var 定时器 = null
        var 超时 = new Promise(function (resolve) {
          定时器 = setTimeout(function () {
            if (控制器) 控制器.abort()
            resolve(null)
          }, 重试 ? 15000 : 12000)
        })
        var 请求 = fetch('/dsh-card-studio/status' + (重试 ? '?retry=1' : ''), 选项)
          .then(function (r) { return r.ok ? r.json() : null })
          .catch(function () { return null })
        return Promise.race([请求, 超时]).finally(function () { clearTimeout(定时器) })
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
        var 态对 = React.useState(null), 态 = 态对[0], 设态 = 态对[1]
        var 载入对 = React.useState(null), 载入 = 载入对[0], 设载入 = 载入对[1]
        var 页面对 = React.useState('waiting'), 页面 = 页面对[0], 设页面 = 页面对[1]
        var 失联对 = React.useState(0), 失联 = 失联对[0], 设失联 = 失联对[1]
        var 试对 = React.useState(false), 重试中 = 试对[0], 设重试中 = 试对[1]
        var 慢载对 = React.useState(false), 慢载 = 慢载对[0], 设慢载 = 慢载对[1]
        var 载入Ref = React.useRef(null)
        var 画框Ref = React.useRef(null)
        var 页面Ref = React.useRef('waiting')
        var 画框来源 = React.useRef('')
        var 手动重试 = React.useRef(null)

        function 页面状态(新状态) {
          页面Ref.current = 新状态
          设页面(新状态)
        }

        React.useEffect(function () {
          function 页面就绪(ev) {
            var 当前 = 载入Ref.current
            if (!当前 || !画框Ref.current || ev.source !== 画框Ref.current.contentWindow ||
                !ev.data || ev.data.type !== 'eleckoi-studio-ready') return
            if (页面Ref.current === 'stale') return
            if (ev.origin !== 当前.址) {
              // 工程面板可把已经就绪的 iframe 跳转到另一个本机工作台。
              if (页面Ref.current !== 'ready' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(ev.origin)) return
            }
            画框来源.current = ev.origin
            页面状态('ready')
          }
          window.addEventListener('message', 页面就绪)
          return function () { window.removeEventListener('message', 页面就绪) }
        }, [])

        React.useEffect(function () {
          if (!载入) return
          设慢载(false)
          var 显载入 = setTimeout(function () {
            if (载入Ref.current === 载入 && 页面Ref.current === 'loading') 设慢载(true)
          }, 2500)
          var 等页面 = setTimeout(function () {
            if (载入Ref.current === 载入 && 页面Ref.current === 'loading') 页面状态('failed')
          }, 20000)
          return function () { clearTimeout(显载入); clearTimeout(等页面) }
        }, [载入])

        React.useEffect(function () {
          var 活 = true
          var 已发 = 0
          var 正在重试 = false
          var 计时 = null

          function 更新页面(d, 请求重载) {
            var 原载入 = 载入Ref.current
            if (原载入 && 画框来源.current && 画框来源.current !== 原载入.址) return
            var 新地址 = d.址.trim().replace(/\/+$/, '')
            var 新实例 = typeof d.实例 === 'string' ? d.实例 : ''
            var 进程换代 = 原载入 && 新实例 && 原载入.实例 !== 新实例
            if (原载入 && 原载入.址 === 新地址 && !请求重载) {
              if (!进程换代) return
              if (页面Ref.current === 'ready' || 页面Ref.current === 'stale') {
                页面状态('stale')
                return
              }
            }
            var 新载入 = {
              址: 新地址, 实例: 新实例, 要握手: d.iframe握手 === true,
              代: 原载入 ? 原载入.代 + 1 : 1
            }
            载入Ref.current = 新载入
            画框来源.current = ''
            页面状态('loading')
            设载入(新载入)
          }

          function 问(主动, 请求重载, 刚进入) {
            if (!活 || 正在重试) return
            clearTimeout(计时)
            var 本次 = ++已发
            if (主动) {
              正在重试 = true
              设重试中(true)
            }
            拉(!!主动 || !!刚进入).then(function (d) {
              if (!活 || 本次 !== 已发) return
              if (主动) {
                正在重试 = false
                设重试中(false)
              }
              var 就绪 = !!(d && (d.状态 === 'ready' || d.状态 === 'external') &&
                typeof d.址 === 'string' && d.址.trim())
              if (!d) {
                设失联(function (n) { return n + 1 })
              } else {
                设失联(0)
                设态(d)
                if (就绪) 更新页面(d, 请求重载 && (页面Ref.current === 'failed' || 页面Ref.current === 'stale'))
              }
              计时 = setTimeout(function () { 问(false) }, 就绪 ? 12000 : 3000)
            })
          }

          function 网络变化() { 问(false) }
          手动重试.current = function (请求重载) { 问(true, 请求重载) }
          window.addEventListener('online', 网络变化)
          window.addEventListener('offline', 网络变化)
          问(false, false, true)
          return function () {
            活 = false
            clearTimeout(计时)
            手动重试.current = null
            window.removeEventListener('online', 网络变化)
            window.removeEventListener('offline', 网络变化)
          }
        }, [])

        var 可重载 = 页面 === 'failed' || 页面 === 'stale'
        var 提示 = ''
        if (重试中) 提示 = '正在重新连接工作台…'
        else if (失联 >= 3) 提示 = '与 ElecKoi 的连接暂时中断，可重试。'
        else if (页面 === 'failed') 提示 = '工作台页面未就绪，可重新载入。'
        else if (页面 === 'stale') 提示 = '工作台已重启。请先复制此页未保存的内容，再重新载入。'
        else if (态 && (态.状态 === 'failed' || 态.状态 === 'unreachable' || 态.状态 === 'off')) 提示 = 态.话
        else if (!载入) 提示 = 态 && 态.状态 === 'starting' ? 态.话 : '正在等待工作台就绪…'
        else if (页面 === 'loading' && 慢载) 提示 = '正在载入工作台页面…'

        return React.createElement('div', {
          style: {
            display: 'flex', flexDirection: 'column', flex: '1 1 auto', width: '100%', height: '100%',
            minWidth: '0', minHeight: 'min(20rem, 45dvh)', overflow: 'hidden'
          }
        },
          提示 ? React.createElement('div', {
            role: 'status',
            style: {
              flex: '0 0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 10px', padding: '6px 12px',
              fontSize: '12px', background: 'rgba(200,120,0,.14)', borderBottom: '1px solid rgba(200,120,0,.35)'
            }
          },
            React.createElement('span', { style: { overflowWrap: 'anywhere' } }, 提示),
            (!态 || 态.状态 !== 'off') && React.createElement('button', {
              type: 'button',
              disabled: 重试中,
              onClick: function () { if (手动重试.current) 手动重试.current(可重载) },
              style: { padding: '2px 10px', fontSize: '12px', borderRadius: '6px', cursor: 重试中 ? 'wait' : 'pointer', background: 'transparent', color: 'inherit', border: '1px solid currentColor', opacity: 重试中 ? 0.6 : 1 }
            }, 重试中 ? '重试中…' : 可重载 ? '重新载入' : '重试')
          ) : null,
          载入 ? React.createElement('iframe', {
            key: 载入.代,
            ref: 画框Ref,
            src: 载入.址 + '/',
            title: '写卡工作台',
            onLoad: function () {
              if (!载入.要握手 && 载入Ref.current === 载入 && 页面Ref.current !== 'stale') 页面状态('ready')
            },
            onError: function () {
              if (载入Ref.current === 载入 && 页面Ref.current !== 'ready') 页面状态('failed')
            },
            style: { display: 'block', flex: '1 1 auto', width: '100%', border: '0', background: '#fff', minHeight: '0' }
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
