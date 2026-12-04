/* ============================================================
   出卡自检.js · 出卡前「谁没立绘 / 缺哪些表情 / 哪些 CG 没绑」
   ------------------------------------------------------------
   作者原话（2026-10-26）：
     「出卡前自检：谁有立绘、缺哪些表情、哪些 CG 没绑，一键跳去补」
     「现在做完卡，不知道哪里缺了；出卡也不检查，导出去才发现没图。」

   所以这份模块只做三件事：

     ① **扫描**（`扫描`）—— 纯函数，喂 CARD.entries + 素材清单，返回问题列表。
        **只读**：不改 CARD、不改 manifest、不写盘。同一份数据跑十遍结果一样。
     ② **面板**（`HTML`）—— 画在「美化 → 交付给玩家」上方。每条问题一行，
        带 title 说明「为什么这算问题、玩家那边会怎样」。
     ③ **跳转**（`去补`）—— 缺立绘 / 缺表情 / CG 没绑 → 去「美化 → 插入素材」
        并把类别 / 人物预选好；立绘指向不存在的人、绑了不存在的词条 → 去「制卡」。

   三条判据（都来自代码里的真源，不另立一份）：
     · 人物 = `board === 'entity'` 且 `sub` 是 `person_main` / `person_minor`（和 apps.js 立绘候选同一句）
     · 表情 = `制作区.表情枚举`（7 个），读不到才用本地兜底的那 7 个
     · 「有没有立绘」「CG 绑没绑」= 素材条目的 `类别` / `角色` / `表情` / `关联`（媒体库 manifest 的字段）

   还有一条**卡型**（2026-10-26 走查补的，很重要）：
     普通卡**没有立绘槽位** —— `制作区.计划()` 里写得很清楚：「普通卡没有立绘槽位 ——
     只登记、不显示（设计 §九.2）」，立绘最多进状态栏当头像。所以在普通卡上报
     「谁没立绘 / 缺哪些表情」是**永远补不齐的死循环**：作者照提示去补一张立绘，
     界面上也看不到，自检还是红的。
     判据：`制作区.当前卡型()`（它读 `是GAL卡()`，真源是 STORY.图.模式）。
     普通卡只查三件：CG 没绑 / CG 绑错 / 立绘指向不存在的人。

   数据源两个，**优先媒体库**（它是 manifest 的真源，只有它记「CG 绑了谁」）：
     ① `媒体库.清单.条目`（apps.js 里那份，读 /api/media-manifest）
     ② `CARDINFO.素材登记` / `素材登记.素材登记表()`（旧登记表，只有 用途 + 文件）
        —— 用旧表时**不报 CG**：它没有绑定字段，报了全是假问题。
   ============================================================ */
(function (根) {
  'use strict'

  var 版本 = 1
  /* 兜底：`制作区.表情枚举` 没加载时的同一份口径（设计 §七.4，固定 7 个） */
  var 表情七 = ['平静', '微笑', '生气', '难过', '惊讶', '害羞', '思考']
  var 前缀表 = [
    ['立绘', '立绘_'], ['背景', '背景_'], ['CG', 'CG_'],
    ['BGM', 'BGM_'], ['环境音', '环境音_'], ['音效', '音效_'], ['视频', '视频_']
  ]

  function 文(x) { return x == null ? '' : String(x) }
  function 有键(o, k) { return Object.prototype.hasOwnProperty.call(o, k) }

  function 转义(s) {
    s = 文(s)
    try { if (根 && typeof 根.esc === 'function') return 根.esc(s) } catch (e) {}
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }

  /** 表情档：优先读 `制作区.表情枚举`（唯一真源），读不到才退回本地 7 个 */
  function 表情档() {
    try {
      if (根.素材登记?.Gal立绘表情) return 根.素材登记.Gal立绘表情.slice()
      if (根.制作区 && Array.isArray(根.制作区.表情枚举) && 根.制作区.表情枚举.length) {
        return 根.制作区.表情枚举.slice(0)
      }
    } catch (e) {}
    return 表情七.slice(0)
  }

  /** 当前卡型：'galgame' / 'normal'。
      真源 = `制作区.当前卡型()`（它读 `是GAL卡()`，也就是 STORY.图.模式）。
      选项.卡型 可以覆盖它 —— 门禁要能直接造「普通卡」这个场景。
      **判不出来就按 galgame**：galgame 查得更全，宁可多报也不许漏报
      （普通卡报错了会把人推进补不齐的死循环，那比漏报更伤人）。 */
  function 卡型档(选项) {
    var 要 = 文(选项 && 选项.卡型)
    if (要) return 要 === 'galgame' ? 'galgame' : 'normal'
    try {
      if (根.制作区 && typeof 根.制作区.当前卡型 === 'function') {
        return 根.制作区.当前卡型() === 'galgame' ? 'galgame' : 'normal'
      }
    } catch (e) {}
    try { if (typeof 根.是GAL卡 === 'function') return 根.是GAL卡() ? 'galgame' : 'normal' } catch (e) {}
    return 'galgame'
  }

  /** 这条词条是不是「人」—— 和 apps.js 立绘候选、词条选项 用的是同一句判据 */
  function 是人物(e) {
    if (!e) return false
    if (文(e.board) !== 'entity') return false
    var 子 = 文(e.sub)
    if (子 !== 'person_main' && 子 !== 'person_minor') return false
    /* 关掉的词条不进卡（导出写 enabled:false，ElecKoi 不注入）—— 不该为它报警 */
    if (e.enabled === false) return false
    return true
  }

  /** '立绘_阿棠_微笑' → { 类:'立绘', 角色:'阿棠', 表情:'微笑', 名:'阿棠:微笑' }
      按**最后一个**下划线拆（角色名里可能有下划线），和 素材登记.js 同一口径 */
  function 拆用途(标签) {
    var s = 文(标签)
    if (!s) return null
    for (var i = 0; i < 前缀表.length; i++) {
      var 类 = 前缀表[i][0], 前 = 前缀表[i][1]
      if (s.indexOf(前) !== 0) continue
      var 余 = s.slice(前.length)
      if (!余) return null
      if (类 === '立绘') {
        var 切 = 余.lastIndexOf('_')
        var 角色 = 切 > 0 ? 余.slice(0, 切) : 余
        var 表情 = 切 > 0 ? 余.slice(切 + 1) : '平静'
        if (!角色) return null
        return { 类: 类, 角色: 角色, 表情: 表情 || '平静', 名: 角色 + ':' + (表情 || '平静') }
      }
      return { 类: 类, 角色: '', 表情: '', 名: 余 }
    }
    return null
  }

  /** 绑定字段：媒体库叫 `关联`，界面文案叫「绑定词条」；两种都认 */
  function 读绑定(it) {
    if (!有键(it, '关联') && !有键(it, '绑定词条')) return null
    var 原 = (it.关联 !== undefined) ? it.关联 : it.绑定词条
    if (原 == null || 原 === '') return []
    var 列 = Array.isArray(原) ? 原 : 文(原).split(/[、,，;；]/)
    var 出 = [], 见 = {}
    for (var i = 0; i < 列.length; i++) {
      var s = 文(列[i]).trim()
      if (!s || 见[s]) continue
      见[s] = true
      出.push(s)
    }
    return 出
  }

  /* ============================================================
     归一素材 —— 媒体库条目 / 旧素材登记条目 都收成同一种形状：
       { 类, 角色, 表情, 名称, 代号, 已绑定 }   已绑定 null = 这份源不知道绑定
     ============================================================ */
  function 归一素材(原始) {
    var 列 = Array.isArray(原始) ? 原始 : []
    var 出 = [], 见 = {}
    for (var i = 0; i < 列.length; i++) {
      var it = 列[i]
      if (!it || typeof it !== 'object') continue
      var 解 = 拆用途(it.用途 || it.标签)
      var 类 = 文(it.类别 || it.类) || (解 ? 解.类 : '')
      if (!类) continue
      var 角色 = 文(it.角色) || (解 ? 解.角色 : '')
      var 表情 = 文(it.表情) || (解 ? 解.表情 : '')
      if (类 === '立绘') { if (!表情) 表情 = '平静' } else { 角色 = ''; 表情 = '' }
      var 名称 = 文(it.名称 || it.名 || it.显示名) || (解 ? 解.名 : '') || 角色
      var 已绑定 = 读绑定(it)
      var 键 = [类, 角色, 表情, 名称].join('\u0001')
      if (见[键] !== undefined) {
        /* 同一条出现两次：谁有绑定信息就留谁（旧登记 + 媒体库并存的过渡期） */
        if (已绑定 !== null && 出[见[键]].已绑定 === null) 出[见[键]].已绑定 = 已绑定
        continue
      }
      见[键] = 出.length
      出.push({ 类: 类, 角色: 角色, 表情: 表情, 名称: 名称, 代号: 文(it.code || it.代号), 已绑定: 已绑定 })
    }
    return 出
  }

  /* ============================================================
     扫描 —— 纯函数。词条们 = CARD.entries，素材们 = 媒体库清单 / 旧登记
     选项.可查绑定 === false 时**不报 CG**（那份数据源没有绑定字段）
     返回 { 问题:[…], 统计:{人物,立绘,CG}, 人物们:[…] }
     ============================================================ */
  function 扫描(词条们, 素材们, 选项) {
    选项 = 选项 || {}
    var 可查绑定 = (选项.可查绑定 === false) ? false : true
    var 卡 = 卡型档(选项)
    /* 普通卡没有立绘槽位 → 「没立绘 / 缺表情」这两项对它**不成立**，查了也是白报 */
    var 是普 = (卡 !== 'galgame')
    var 表情们 = 表情档()

    var 词条列 = Array.isArray(词条们) ? 词条们 : []
    var 人 = []
    for (var i = 0; i < 词条列.length; i++) if (是人物(词条列[i])) 人.push(词条列[i])

    var 人名 = {}
    for (var a = 0; a < 人.length; a++) 人名[文(人[a].title)] = true
    /* 立绘的候选其实是**整个 entity 板**（apps.js 的 词条选项HTML 只按 board 收，
       地点 / 组织也在里面 —— 比如拿一张场景图当某地的「立绘」）。
       所以「指向不存在的人」只在地点 / 组织也找不到时才报，不然全是假问题。 */
    var 实体名 = {}
    for (var a2 = 0; a2 < 词条列.length; a2++) {
      var 条0 = 词条列[a2]
      if (条0 && 文(条0.board) === 'entity' && 条0.enabled !== false) 实体名[文(条0.title)] = true
    }
    /* 「绑的这个词条在不在卡里」按**全部**词条算 —— 素材同样可以绑到事件 / 概念上 */
    var 题名 = {}
    for (var b = 0; b < 词条列.length; b++) if (词条列[b]) 题名[文(词条列[b].title)] = true

    var 素材 = 归一素材(素材们)
    var 立绘们 = [], CG们 = []
    for (var c = 0; c < 素材.length; c++) {
      if (素材[c].类 === '立绘') 立绘们.push(素材[c])
      else if (素材[c].类 === 'CG') CG们.push(素材[c])
    }

    /* 角色 → 有的表情 */
    var 角表 = {}, 角序 = []
    for (var d = 0; d < 立绘们.length; d++) {
      var 条 = 立绘们[d]
      var 角 = 条.角色
      if (!角) continue
      if (!角表[角]) { 角表[角] = {}; 角序.push(角) }
      if (条.表情 && !根.媒体清单?.换装表情?.(条.表情)) {
        var 键 = 根.素材登记?.规范Gal立绘表情?.(条.表情) || 条.表情
        角表[角][键] = true
      }
    }

    var 问题 = [], 提示 = []

    /* ① 没有立绘的人物 —— **只有 galgame 查**（普通卡没有立绘槽位，报了也补不上） */
    if (!是普) {
      for (var e1 = 0; e1 < 人.length; e1++) {
        var 名 = 文(人[e1].title)
        if (角表[名]) continue
        问题.push({
          类: '立绘', 级: 'bad', 参: 名,
          说: '「' + 名 + '」一张立绘都没有',
          为什么: 'galgame 前端按角色名取图。这个人出场时没有图可显示，只会留一个空槽 —— 玩家看到的是「有人在说话，但画面里没人」。'
        })
      }
    }

    /* ② 缺表情（只对已经有立绘的人算 —— 一个都没有的人上面①已经报了，不重复刷屏）
          **同样只有 galgame 查**：普通卡的立绘不进正文，表情一个也用不上。 */
    if (!是普) {
      for (var e2 = 0; e2 < 角序.length; e2++) {
        var 名2 = 角序[e2]
        if (!人名[名2]) continue
        var 有们 = [], 缺们 = []
        for (var f = 0; f < 表情们.length; f++) {
          if (角表[名2][表情们[f]]) 有们.push(表情们[f])
          else 缺们.push(表情们[f])
        }
        if (!缺们.length) continue
        问题.push({
          类: '表情', 级: 'mid', 参: 名2,
          说: '「' + 名2 + '」表情 ' + 有们.length + '/' + 表情们.length +
            '：' + (有们.length ? 有们.join('·') : '（一张都没有）') + '，缺 ' + 缺们.join('/'),
          为什么: '这是基础立绘的素材盘点。模型只收到当前角色当前服装已绑定的表情，缺图时沿该套原有平静图兜底。'
        })
      }
    }

    /* ③ CG 没绑词条 / 绑了不存在的词条 */
    if (可查绑定) {
      for (var g = 0; g < CG们.length; g++) {
        var 图 = CG们[g]
        var 绑 = 图.已绑定 || []
        var 称呼 = 'CG「' + (图.名称 || 图.代号 || '?') + '」'
        if (!绑.length) {
          问题.push({
            类: 'CG', 级: 'bad', 参: 图.名称 || '',
            说: 称呼 + '还没绑词条',
            为什么: '没绑就没有任何剧情 / 触发点会用到它 —— 编译时这条不进卡，玩家永远看不到这张图（图白画了）。'
          })
          continue
        }
        for (var h = 0; h < 绑.length; h++) {
          if (题名[绑[h]]) continue
          问题.push({
            类: 'CG词条', 级: 'bad', 参: 绑[h],
            说: 称呼 + '绑的「' + 绑[h] + '」在卡里找不到',
            为什么: '素材靠这条词条被剧情引用。词条被删了或改了名，解锁条件永远不成立 —— 玩家同样看不到这张图。'
          })
        }
      }
    }

    /* ④ 立绘指向不存在的人物（玩家永远看不到的那一类） */
    for (var k = 0; k < 角序.length; k++) {
      var 名3 = 角序[k]
      if (人名[名3] || 实体名[名3]) continue
      问题.push({
        类: '幽灵', 级: 'bad', 参: 名3,
        说: '立绘指向「' + 名3 + '」，卡里没有这个人物',
        为什么: '立绘按人物名取图，卡里没有这个名字 → 这张图永远不会被显示。要么补一条人物词条，要么把立绘改成正确的人名。'
      })
    }

    /* ⑤ 普通卡 + 确实登记了立绘 → **一句提示，不是错误**
         为什么要说：普通卡的立绘只可能进状态栏当头像，正文里一张都不出现。
         作者不知道这一点的话，会以为「图都传了怎么还是不显示」。 */
    if (是普 && 立绘们.length) {
      提示.push('这张卡登记了 ' + 立绘们.length + ' 张立绘 —— 普通卡不在聊天里摆立绘（只当状态栏头像用），这些图不会出现在正文')
    }

    /* ⑦ 条目角色（2026-10-29 · 清单 B-22 / §24 R2）
       ------------------------------------------------------------
       注入是**请求级**的：一条纯数据的 EJS 标成「动态控制器」，它每轮都把
       那份数据当正文指令塞进所有 agent 的眼里（洛托姆面板空面板就 1251 字）。
       反过来，`ejs_reference` 里藏了对正文的要求 → AI 根本收不到，是真错误。
       这一屏把它列出来，角色改不改由作者点（按钮在条目编辑器里）。 */
    try {
      var JR = 根.条目角色
      if (JR && typeof JR.查 === 'function') {
        var 角查 = JR.查(根.CARD)
        角查.条们.forEach(function (q) {
          if (q.级别 === 'bad') {
            问题.push({ 类: '角色', 级: 'bad', 参: q.标题, 说: '「' + q.标题 + '」：' + q.话, 为什么: q.话 })
          } else {
            提示.push('「' + q.标题 + '」：' + q.话)
          }
        })
      }
    } catch (e) {}

    return {
      问题: 问题,
      提示: 提示,
      卡型: 卡,
      统计: { 人物: 人.length, 立绘: 立绘们.length, CG: CG们.length },
      人物们: 人.map(function (x) { return 文(x.title) })
    }
  }

  /* ============================================================
     取数据 —— 只读。优先媒体库（manifest 真源），其次旧素材登记
     ============================================================ */
  function 取数据() {
    var 出 = { 词条们: [], 素材们: [], 源: '无', 可查绑定: false, 读中: false, 提示: '' }
    try { 出.词条们 = (根.CARD && Array.isArray(根.CARD.entries)) ? 根.CARD.entries : [] } catch (e) {}

    var 媒 = 根.媒体库
    if (媒 && 媒.清单 && Array.isArray(媒.清单.条目)) {
      出.素材们 = 媒.清单.条目
      出.源 = '媒体库'
      出.可查绑定 = true
      return 出
    }
    if (媒 && 媒.读中) {
      出.读中 = true
      出.源 = '媒体库'
      出.可查绑定 = true
      return 出
    }
    /* 媒体库还没读：顺手读一次（和「媒体库」那块同一个入口，不会重复请求） */
    if (媒 && !媒.清单 && !媒.读错 && typeof 根.媒体库读 === 'function') {
      try { 根.媒体库读() } catch (e) {}
      出.读中 = true
      出.源 = '媒体库'
      出.可查绑定 = true
      return 出
    }

    var 登 = null
    try { if (根.CARDINFO && 根.CARDINFO.素材登记) 登 = 根.CARDINFO.素材登记 } catch (e) {}
    if (!登) {
      try { if (根.素材登记 && typeof 根.素材登记.素材登记表 === 'function') 登 = 根.素材登记.素材登记表() } catch (e) {}
    }
    if (登 && Array.isArray(登.条目) && 登.条目.length) {
      出.素材们 = 登.条目
      出.源 = '素材登记'
      出.可查绑定 = false
      出.提示 = '这次读的是旧「素材登记」—— 它不记「CG 绑了哪条词条」，所以下面不报 CG。去「美化 → 媒体库」读一次（或上传一张图后重读），才能把 CG 也查全。'
      return 出
    }
    if (媒) { 出.源 = '媒体库'; 出.可查绑定 = true; return 出 }
    return 出
  }

  /* ============================================================
     面板 —— 画在「交付给玩家 / 导出三件套」上面
     喂（可省）：{ 词条们, 素材们, 可查绑定 } —— 只给门禁用，正常渲染不传
     ============================================================ */
  function HTML(喂) {
    var 数据
    if (喂 && Array.isArray(喂.词条们)) {
      数据 = {
        词条们: 喂.词条们,
        素材们: Array.isArray(喂.素材们) ? 喂.素材们 : [],
        源: '喂',
        可查绑定: 喂.可查绑定 === false ? false : true,
        读中: false,
        提示: ''
      }
    } else {
      数据 = 取数据()
    }

    var 选 = { 可查绑定: 数据.可查绑定 }
    if (喂 && 喂.卡型) 选.卡型 = 喂.卡型
    var 果 = 扫描(数据.词条们, 数据.素材们, 选)
    var 统 = 果.统计
    /* 标题带上卡型：普通卡不查立绘 / 表情（没有槽位），作者才不会以为「漏查了几项」 */
    var 是普 = (果.卡型 === 'normal')
    var h = '<div class="ccs" id="cc-selfcheck">'
    h += '<div class="ccs-h"><b>出卡前自检' + (是普 ? '（普通卡）' : '') + '</b>' +
      '<span class="ccs-sub" title="只读扫描：它只读设定库词条和媒体库清单，不改任何数据、不写盘。点「去补」会跳到对应页面并预选好类别人物。">' +
      (是普 ? '只读扫描：哪些 CG 没绑 / 立绘指向了不存在的人 · 不改任何数据'
        : '只读扫描：谁没立绘 / 缺哪些表情 / 哪些 CG 没绑 · 不改任何数据') + '</span></div>'

    if (数据.读中) {
      h += '<div class="ccs-warn">正在读媒体库…读完这里会自动更新（不用刷新页面）。</div>'
      h += '</div>'
      return h
    }
    if (数据.提示) h += '<div class="ccs-warn">' + 转义(数据.提示) + '</div>'
    /* 扫描给回来的「提示」不是错误，单独一行黄字（不是 ✕） */
    for (var q = 0; q < 果.提示.length; q++) h += '<div class="ccs-warn">' + 转义(果.提示[q]) + '</div>'

    var 问 = 果.问题
    /* 普通卡没有人物可查也照样能「全绿」—— 它查的是 CG，不是立绘 */
    var 有得查 = 是普 ? (统.CG > 0) : (统.人物 > 0)
    if (!问.length && 有得查) {
      h += 是普
        ? '<div class="ccs-ok">✓ CG 都绑好了（' + 统.CG + ' 张 CG）</div>'
        : '<div class="ccs-ok">✓ 立绘 / 表情 / CG 都齐了（' + 统.人物 + ' 个人物，' + 统.立绘 + ' 张立绘，' + 统.CG + ' 张 CG）</div>'
    } else {
      for (var i = 0; i < 问.length; i++) {
        var x = 问[i]
        var 去 = (x.类 === '立绘' || x.类 === '表情') ? '立绘' : (x.类 === 'CG' ? 'CG' : '作者')
        h += '<div class="ccs-row" title="' + 转义(x.为什么) + '">' +
          '<span class="ccs-ico ' + (x.级 === 'mid' ? 'mid' : 'bad') + '">' + (x.级 === 'mid' ? '△' : '✕') + '</span>' +
          '<span class="ccs-txt">' + 转义(x.说) + ' —— </span>' +
          (去 === '作者' ? '<details class="ccs-method"><summary>处理方法</summary><p>点顶部步骤「人物与世界」，补充或修正人物词条，再回到「试玩与交付」检查。</p></details>' :
          '<button class="ccs-go" data-ccs-go="' + 转义(去) + '" data-ccs-arg="' + 转义(x.参 || '') + '" title="' +
          转义(x.为什么) + '">返回上一步补素材</button>') +
          '</div>'
      }
    }

    /* 一个人物都没有：不是「全齐」，是还没开始 —— 说清楚，别给个假绿勾。
       **普通卡不挂这句**：它压根不查立绘，劝人建人物是答非所问。 */
    if (!是普 && !统.人物) {
      h += '<div class="ccs-warn">还没有人物词条，暂时无法检查人物立绘。请点顶部步骤「人物与世界」添加人物。</div>'

    }
    /* 普通卡一张 CG 都没有：说清「这一栏是空的」，别让人以为面板坏了 */
    if (是普 && !统.CG && !问.length) {
      h += '<div class="ccs-warn">这张卡还没有 CG —— 普通卡只查「CG 有没有绑词条」；立绘 / 表情不在普通卡的检查范围里（普通卡没有立绘槽位）。</div>'
    }
    h += '</div>'
    return h
  }

  /* ============================================================
     去补 —— 跳页 + 预选
     立绘 / 表情 → 美化页「插入素材」，预选 类别=立绘、人物=谁，再滚到 #ins-anchor
     CG          → 同上，预选 类别=CG
     作者        → 制卡页（补人物词条 / 修绑错的词条）
     顺序不能反：**先预选，再切页** —— 切页里 render() 一跑就照这三个值画下拉
     ============================================================ */
  function 去补(动作, 参) {
    动作 = 文(动作)
    if (动作 === '作者') {
      if (typeof 根.说一句 === 'function') 根.说一句('请点顶部步骤「人物与世界」，补充人物词条。')
      return
    }
    var o = { 类: (动作 === 'CG' ? 'CG' : '立绘'), 清空文件: true }
    if (动作 !== 'CG') o.绑定 = 文(参)
    var 滚 = function () {
      setTimeout(function () {
        try {
          var 锚 = document.getElementById('ins-anchor')
          if (锚 && 锚.scrollIntoView) 锚.scrollIntoView({ block: 'start', behavior: 'smooth' })
        } catch (e) {}
      }, 80)
    }
    var 准备 = function () {
      if (typeof 根.预选插入素材 === 'function') 根.预选插入素材(o)
      滚()
    };
    if (根.STATE && 根.STATE.mode === 'apps') { 准备(); if (typeof 根.renderApps === 'function') 根.renderApps(); return; }
    var 方向 = 根.STATE && (根.STATE.mode === 'preview' || 根.STATE.mode === 'eleckoi') ? -1 : undefined;
    根.切页('apps', 准备, 方向)
  }

  try {
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('click', function (ev) {
        var t = ev && ev.target
        if (!t || !t.closest) return
        var b = t.closest('[data-ccs-go]')
        if (!b) return
        去补(b.getAttribute('data-ccs-go'), b.getAttribute('data-ccs-arg') || '')
      })
    }
  } catch (e) {}

  根.出卡自检 = {
    版本: 版本,
    表情七: 表情七,
    表情档: 表情档,
    卡型档: 卡型档,
    是人物: 是人物,
    拆用途: 拆用途,
    归一素材: 归一素材,
    扫描: 扫描,
    取数据: 取数据,
    HTML: HTML,
    去补: 去补
  }
})(typeof window !== 'undefined' ? window : globalThis)
