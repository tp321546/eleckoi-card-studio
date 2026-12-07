/**
 * galgame 页面引擎（纯逻辑，不碰 DOM）
 * ----------------------------------------------------------------
 * 浏览器里：<script src="引擎.js"></script> → window.引擎
 * Node 里：测试引擎.mjs 直接 eval 这个文件（globalThis.引擎）
 *
 * 它只做四件事：判定条件 / 解析【界面】块 / 分页与打字机切片 / 素材与档位换算。
 * 所有判定与编译器同源：条件对象就是编译产物 页面图.json 里那一份（不另写一套）。
 */
(function (根) {
  'use strict'

  /* 供净界面/净快照判断普通对象；后续支线 IIFE 内有同名局部函数，不冲突。 */
  function 是对象(v) { return !!v && typeof v === 'object' && !Array.isArray(v) }

  /* 场景音频净现场：真正的实现挂在文件后半段的第二个 IIFE（引擎.净场景音频现场）。
     第一段的 存新档 / 净快照 不能直接引用第二段的函数名；否则带 场景音频 的
     存档或快照会抛 ReferenceError（晴窗试玩真机：净场景音频现场 is not defined）。
     这里只做惰性转发；第二段尚未挂上实现时退回空现场，不阻断存档。 */
  function 净场景音频现场(现场) {
    var 实现 = 根.引擎 && 根.引擎.净场景音频现场
    if (typeof 实现 === 'function' && 实现 !== 净场景音频现场) return 实现(现场)
    return {}
  }

  /* ---------- 条件求值：与编译器的判断类型一一对应 ---------- */
  function 独立前置线(边) {
    var 条件 = 边?.条件
    return !!(边 && !边.选项 && (边.前件线 === true || 条件?.类型 === '事件状态' &&
      条件.状态 === '已完成' && 条件.事件ID === 边.从))
  }
  function 前置组(连线) {
    var 组 = new Map()
    连线.forEach(function (l) {
      var 键 = l.与门组 ? '与:' + l.与门组 : l.门 === '与' ? '与' : '或:' + l.id
      if (!组.has(键)) 组.set(键, [])
      组.get(键).push(l.条件)
    })
    return Array.from(组.values())
  }
  function 求值(条件, 变量, 条件读键, 图, 事件账) {
    /* 本函数在第一个 IIFE 里；变量路径桥在第二个 IIFE 挂到 根.引擎 上。
       运行时（脚本全部加载后）再动态取，避免跨 IIFE 直接引用未定义。 */
    变量 = (根.引擎 && typeof 根.引擎.可读变量 === 'function')
      ? 根.引擎.可读变量(变量)
      : (变量 || {})
    if (!条件 || !条件.类型) return { 过: true, 类型: '无条件' }
    const 类型 = 条件.类型
    if (类型 === '变量比较') {
      const 原值 = 根.引擎.读条件变量(变量, 条件.变量)
      if (原值 === undefined && (条件读键?.has(条件.变量) || String(条件.变量).includes('/'))) return { 过: false, 类型: '变量比较' }
      const 左 = Number(原值)
      const 右 = Number(条件.值)
      let 过 = false
      if (条件.比较 === '>=') 过 = 左 >= 右
      else if (条件.比较 === '>') 过 = 左 > 右
      else if (条件.比较 === '<=') 过 = 左 <= 右
      else if (条件.比较 === '<') 过 = 左 < 右
      else if (条件.比较 === '=' || 条件.比较 === '==') 过 = String(原值) === String(条件.值)
      else if (条件.比较 === '!=') 过 = String(原值) !== String(条件.值)
      return { 过: 过, 类型: '变量比较' }
    }
    if (类型 === '里程碑') {
      const 成员 = 条件.成员 || []
      if (!成员.length) return { 过: false, 类型: '组标签' }
      const 过 = 条件.宽严 === '严格'
        ? 变量[成员[0]] === true
        : 成员.some(function (f) { return 变量[f] === true })
      return { 过: 过, 类型: '组标签' }
    }
    if (类型 === '事件状态') {
      if (!Object.prototype.hasOwnProperty.call(条件, '事件ID')) {
        return { 过: 变量['事件_' + 条件.事件 + '_状态'] === 条件.状态, 类型: '枚举状态' }
      }
      var 编号 = typeof 条件.事件ID === 'string' && 图?.事件信号编号表?.[条件.事件ID]
      if (条件.状态 !== '已完成' || !Number.isSafeInteger(编号) || 编号 <= 0) return { 过: false, 类型: '枚举状态' }
      if (!事件账) {
        try { 事件账 = JSON.parse(变量._事件信号运行 || 'null') } catch (e) { 事件账 = null }
      }
      var 次数 = 事件账?.版本 === 1 && 事件账.完成?.[编号]
      return { 过: Number.isSafeInteger(次数) && 次数 > 0, 类型: '枚举状态' }
    }
    if (类型 === '是否解锁') return { 过: 变量[条件.项] === true, 类型: '布尔flag' }
    /* 组合（与门 / 或门）：成员条件递归求值。
       「与门」编译成的是 关系='且' 的两个成员 —— **两条都过才放行**；
       少一个成员（数据坏了）按「认不出」处理：放行，别把玩家卡死在图上。
       这段以前没有 → '组合' 掉进下面的兜底=一直放行，与门在真机上等于没配。 */
    if (类型 === '组合') {
      if (!条件.甲 || !条件.乙) return { 过: true, 类型: '组合' }
      const 甲 = 求值(条件.甲, 变量, 条件读键, 图, 事件账), 乙 = 求值(条件.乙, 变量, 条件读键, 图, 事件账)
      const 过 = 条件.关系 === '或' ? (甲.过 || 乙.过) : (甲.过 && 乙.过)
      return { 过: 过, 类型: '组合' }
    }
    /* 认不出来的条件：放行（不卡玩家），但把类型标出来，方便排查 */
    return { 过: true, 类型: '未知' }
  }

  /* ---------- 从一个节点出发的所有连线：谁可选、谁灰显、谁隐藏 ---------- */
  /* 邻接索引：按图对象缓存一次（WeakMap，不占内存、图换了自动失效）。
     就地改过 图.连线 之后要调 清索引(图)，否则拿到的还是旧的。 */
  const 索引表 = new WeakMap()
  function 出边表(图) {
    let m = 索引表.get(图)
    if (!m) {
      m = new Map()
      for (const l of (图.连线 || [])) {
        let a = m.get(l.从)
        if (!a) { a = []; m.set(l.从, a) }
        a.push(l)
      }
      索引表.set(图, m)
    }
    return m
  }
  function 清索引(图) { 索引表.delete(图) }
  function 出边(图, 节点id, 变量, 条件读键) {
    /* 页面每屏都会走这里：顺带登记作者目标里的受控 CG（同图只扫一次），
       并按当前变量回执补「已证」，让显示 CG 不能绕过语义目标。 */
    if (图 && 根.引擎 && typeof 根.引擎.登记目标声明 === 'function') {
      try { 根.引擎.登记目标声明(图, 变量) } catch (e) { }
    }
    const 出 = []
    const 本节点 = 出边表(图).get(节点id) || []
    for (const l of 本节点) {
      if (独立前置线(l)) continue
      const 判 = 求值(l.条件, 变量, 条件读键, 图)
      const 不满足 = l.不满足 || '隐藏'
      出.push({
        连线: l, 选项: l.选项, 到: l.到, 判断类型: l.判断类型, 涉及变量: l.涉及变量 || [],
        条件说明: l.条件说明 || '无条件',
        可选: 判.过,
        显示: 判.过 ? '可点' : (不满足 === '灰显' ? '灰显' : '隐藏'),
      })
    }
    return 出
  }

  /* ---------- 章节推进（纯逻辑）：用节点上的真实章节标识推进 章节号 ----------
     页面在「选一条」换节点时调用。只有页面图节点显式写了章节（章节 = 有限数字）才算进入章节；
     支线 / 自由节点没写章节，不冒充第 1 章。
     · 章节号不变（同章重开 / 同章内换节点）→ 不恢复
     · 进入更大的章节号（新章）或首次有章节 → 恢复「每章」限次的计数；整局不恢复
     返回 { 变, 章, 补丁 }，补丁直接并进这次换节点的变量补丁。 */
  function 章节推进(图, 变量, 目标节点id) {
    const 空 = { 变: false, 章: null, 补丁: {} }
    if (!图 || !Array.isArray(图.节点)) return 空
    var 原变量 = 变量
    变量 = (根.引擎 && typeof 根.引擎.可读变量 === 'function')
      ? 根.引擎.可读变量(变量)
      : 变量
    const 目 = 图.节点.find(function (n) { return n && n.id === 目标节点id })
    if (!目) return 空
    const 章 = Number(目.章节)
    if (!isFinite(章) || 章 <= 0) return 空
    const 当前 = Number(变量 && 变量.章节号)
    const 有当前 = isFinite(当前) && 当前 > 0
    if (有当前 && 章 <= 当前) return { 变: false, 章: 章, 补丁: {} }
    const 补丁 = { 章节号: 章 }
    for (const n of 图.节点) {
      if (!n || !n.次数变量) continue
      const 重 = n.重复 || {}
      if (重.可 === true && 重.模式 === '限定' && 重.范围 === '每章') 补丁[n.次数变量] = 0
    }
    var 投影 = (根.引擎 && typeof 根.引擎.变量补丁结果 === 'function')
      ? 根.引擎.变量补丁结果(补丁, 原变量)
      : { 好: true, 补丁: 补丁, 错: '' }
    return { 变: true, 章: 章, 补丁: 投影.好 ? 投影.补丁 : {}, 错: 投影.错 || '' }
  }

  /* 直接换节点（AI【界面】块 / 待播尾块）也走同一份章节推进：
     先把补丁落到当前变量对象，下一次同章再调用时 章节号 已经是新值，不会重复归零。
     返回 章节推进 的 { 变, 章, 补丁 }；调用方负责把 补丁 合并到持久变量。
     变量可能是分组树：深合并只覆盖本次补丁路径，兄弟变量原样保留。 */
  function 应用章节推进(图, 变量, 目标节点id) {
    if (图 && 根.引擎 && typeof 根.引擎.登记目标声明 === 'function') {
      try { 根.引擎.登记目标声明(图, 变量) } catch (e) { }
    }
    const 推 = 章节推进(图, 变量, 目标节点id)
    if (推 && 推.变 && 变量 && typeof 变量 === 'object') {
      if (根.引擎 && typeof 根.引擎.深合并 === 'function') 根.引擎.深合并(变量, 推.补丁)
      else Object.assign(变量, 推.补丁)
    }
    return 推
  }

  function 可点选项(出边们) { return 出边们.filter(function (x) { return x.可选 }) }
  function 要画的选项(出边们) { return 出边们.filter(function (x) { return x.显示 !== '隐藏' }) }

  var 方括号旁白对 = /(^|\n)[ \t]*\[\s*narrate\s*\]([\s\S]*?)\[\s*\/\s*narrate\s*\][ \t]*(?=\n|$)/gi
  var 作者依据白名单 = { speakerName: 1, structured: 1, process: 1, '宿主角色': 1, '卡名': 1 }

  function 文本值(x) { return String(x == null ? '' : x).trim() }
  function 对象值(x) { return (x && typeof x === 'object' && !Array.isArray(x)) ? x : null }

  /* 半角 [narrate] 只认「整行、闭合、块内没有别的协议标签」这一种。
     say / choice 块先藏起来：里面的方括号是台词原词，不是演员协议位置。 */
  function 规范方括号旁白(文本) {
    var s = String(文本 == null ? '' : 文本).replace(/\r\n?/g, '\n')
    var 护 = []
    function 藏(m) { var i = 护.push(m) - 1; return '\uE100' + i + '\uE101' }
    s = s.replace(/【say\s+[\s\S]*?【\/\s*say\s*】/gi, 藏)
      .replace(/【choice\s*】[\s\S]*?【\/\s*choice\s*】/gi, 藏)
      .replace(/<\s*say\b[^>]*>[\s\S]*?<\s*\/\s*say\s*>/gi, 藏)
      .replace(/<\s*choice\b[^>]*>[\s\S]*?<\s*\/\s*choice\s*>/gi, 藏)
    s = s.replace(方括号旁白对, function (整, 前, 内) {
      if (/【(?:say|narrate|choice|屏|界面|场景|地点|在场|出场|发言人)|<\s*(?:say|narrate|choice)\b|\[\s*\/?\s*narrate\s*\]/i.test(内)) return 整
      return 前 + '<narrate>' + 内 + '</narrate>'
    })
    return s.replace(/\uE100(\d+)\uE101/g, function (_, i) { return 护[Number(i)] || '' })
  }

  const 正文外的结构类型 = new Set(['tool', 'tool_call', 'tool_result', 'reasoning', 'metadata'])
  function 是结构元数据(项) {
    return [项?.role, 项?.kind, 项?.type].some(function (类型) {
      return 正文外的结构类型.has(String(类型 || '').toLowerCase().replace(/-/g, '_'))
    })
  }

  /* 结构化回复的正文：只认明确的纯文本字段，不把任意对象/富替换 HTML 当正文。 */
  function 结构化正文(消息) {
    var st = 消息 && 消息.structured
    if (st == null) return null
    if (typeof st === 'string') {
      var 串 = st.trim()
      if (!串) return null
      try { var 解 = JSON.parse(串); if (解 && typeof 解 === 'object') st = 解 } catch (e) { }
      if (typeof st === 'string') return { 正文: st, 来源: 'structured' }
    }
    var o = 对象值(st)
    if (!o || 是结构元数据(o)) return null
    var 字段们 = ['正文', 'body', 'content', 'text', '内容', '文本', 'displayText']
    for (var i = 0; i < 字段们.length; i++) {
      var v = o[字段们[i]]
      if (typeof v === 'string' && v.trim()) return { 正文: v, 来源: 'structured.' + 字段们[i] }
    }
    var 段们 = o.parts || o.segments || o.blocks
    if (Array.isArray(段们)) {
      var 出 = []
      for (var k = 0; k < 段们.length; k++) {
        var x = 段们[k]
        if (typeof x === 'string') { if (x.trim()) 出.push(x) }
        else {
          var xo = 对象值(x)
          if (xo && !是结构元数据(xo)) {
            var t = 文本值(xo.text != null ? xo.text : (xo.正文 != null ? xo.正文 : xo.content))
            if (t) 出.push(t)
          }
        }
      }
      if (出.length) return { 正文: 出.join('\n'), 来源: 'structured.parts' }
    }
    return null
  }

  /* 作者身份只从宿主原生声明取：speakerName / structured 作者字段 /
     eleckoi_roleplay_reply 的 names 或 speaker_N；调用方显式给作者时必须同时给依据。 */
  function 取宿主作者(消息, 选项) {
    var 候 = []
    var m = 对象值(消息)
    if (m) {
      var sn = 文本值(m.speakerName)
      if (sn) 候.push({ 作者: sn, 依据: 'speakerName' })
      var st = m.structured
      if (typeof st === 'string') { try { st = JSON.parse(st) } catch (e) { } }
      st = 对象值(st)
      if (st) {
        var 名们 = ['作者', 'author', 'authorName', 'speakerName', 'speaker', 'name', '角色']
        for (var i = 0; i < 名们.length; i++) {
          var v = st[名们[i]]
          if (typeof v === 'string' && v.trim()) { 候.push({ 作者: v.trim(), 依据: 'structured' }); break }
          var vo = 对象值(v)
          if (vo) {
            var n = 文本值(vo.name != null ? vo.name : (vo.名 != null ? vo.名 : vo.角色))
            if (n) { 候.push({ 作者: n, 依据: 'structured' }); break }
          }
        }
      }
      var ps = Array.isArray(m.process) ? m.process : []
      var 进程作者 = ''
      for (var j = 0; j < ps.length; j++) {
        var p = 对象值(ps[j])
        if (!p) continue
        var 工具 = 文本值(p.toolName || p.tool || p.name)
        if (!/eleckoi_roleplay_reply/i.test(工具)) continue
        var a = p.arguments
        if (typeof a === 'string') { try { a = JSON.parse(a) } catch (e) { a = null } }
        var ao = 对象值(a) || {}
        var ns = Array.isArray(ao.names) ? ao.names : (Array.isArray(ao.角色们) ? ao.角色们 : [ao.角色, ao.name])
        for (var q = 0; q < ns.length; q++) {
          var n2 = 文本值(ns[q])
          if (n2) { 进程作者 = n2; break }
        }
        if (!进程作者) {
          var speakerKeys = Object.keys(ao).filter(function (k) { return /^speaker_[1-9]\d*$/.test(k) })
          speakerKeys.sort(function (a, b) { return Number(a.slice(8)) - Number(b.slice(8)) })
          for (var sk of speakerKeys) {
            var speaker = 文本值(ao[sk])
            if (speaker) { 进程作者 = speaker; break }
          }
        }
        if (进程作者) break
      }
      if (进程作者) 候.push({ 作者: 进程作者, 依据: 'process' })
      var 屏作 = 文本值(m.作者 != null ? m.作者 : m.宿主作者)
      var 屏据 = 文本值(m.作者依据 != null ? m.作者依据 : m.依据)
      if (屏作 && 屏据 && 作者依据白名单[屏据]) 候.push({ 作者: 屏作, 依据: 屏据 })
    }
    var o = 对象值(选项)
    if (o) {
      var 作 = 文本值(o.作者 != null ? o.作者 : (o.author != null ? o.author : o.宿主作者))
      var 据 = 文本值(o.作者依据 != null ? o.作者依据 : (o.依据 != null ? o.依据 : o.作者来源))
      if (作 && 据 && 作者依据白名单[据]) 候.push({ 作者: 作, 依据: 据 })
    }
    for (var z = 0; z < 候.length; z++) { if (候[z].作者) return 候[z] }
    return null
  }

  /* 只剥第一行、只剥与作者身份完全相等的那一个名字；正文必须确为演出协议。 */
  function 去作者包裹(正文, 作者, 依据) {
    var s = String(正文 == null ? '' : 正文)
    var a = 文本值(作者)
    if (!a || !依据 || !作者依据白名单[依据]) return { 正文: s, 去包裹: false }
    var m = /^[ \t]*([^\n：:]{1,80})[：:][ \t]*/.exec(s)
    if (!m) return { 正文: s, 去包裹: false }
    if (文本值(m[1]) !== a) return { 正文: s, 去包裹: false }
    var 余 = s.slice(m[0].length)
    var 有协议 = /(?:【(?:场景|地点|在场|出场|say|narrate|choice)|<\s*(?:say|narrate|choice)\b|\[\s*narrate\s*\][\s\S]*?\[\s*\/\s*narrate\s*\])/i.test(余)
    if (!有协议) return { 正文: s, 去包裹: false }
    return { 正文: 余.replace(/^\n+/, ''), 去包裹: true }
  }

  /* 宿主可能在舞台元数据前拼接当前卡名。普通故事文本继续交给原解析。 */
  function 归一舞台作者包裹(文本, 卡名) {
    var s = String(文本 == null ? '' : 文本)
    var 名 = 文本值(卡名)
    if (!名) return s
    var 前缀 = /^[ \t]*([^\r\n：:]{1,80})[：:][ \t]*(?=【(?:场景|地点|在场|出场)】)/.exec(s)
    if (前缀 && 文本值(前缀[1]) === 名) return s.slice(前缀[0].length)
    return s
  }

  const 代言键 = '玩家代言档位'
  const 代言角色 = '__eleckoi_player__'

  /* 宿主隐藏时间线曾被模型原样抄回。只处理明确的协议围栏及一整行已知残句。 */
  function 是回复选项尾行(行) {
    if (/^[ \t]*@@O[ \t]+[^@\r\n]{1,240}@@[ \t]*$/.test(行)) return true
    const 未闭 = /^[ \t]*@@O[ \t]+([^@<>\r\n]{1,240})[ \t]*$/.exec(行)
    if (!未闭) return false
    const 项 = 未闭[1].split(/[｜|]/)
    return 项.length >= 3 && 项.length <= 4 && 项.every(文 => 文.trim())
  }

  function 去事件信号尾注(原文, 展示) {
    if (!原文.includes('事件信号')) return 原文
    const 行们 = 原文.split('\n')
    const 尾注 = new Set()
    let 有正式尾行 = false
    for (let i = 行们.length - 1; i >= 0; i--) {
      const 行 = 行们[i].trimEnd()
      if (!行.trim()) continue
      if (是回复选项尾行(行) || /^[ \t]*\[(?:\[)?EV[+-][1-9]\d*(?:\])?\][ \t]*$/.test(行)) 有正式尾行 = true
      else if (/^[ \t]*(?:事件信号[：:][^<>\[\]@\r\n]{1,300}|\[\[事件信号[·：:][^<>\[\]@\r\n]{1,300}\]\])$/.test(行)) {
        尾注.add(i)
        if (展示 && 行.trimStart().startsWith('[[')) 有正式尾行 = true
      }
      else break
    }
    return 有正式尾行 && 尾注.size ? 行们.filter((_, i) => !尾注.has(i)).join('\n') : 原文
  }

  /* 玩家投影只隐藏已知的完整控制行（兼容独立行单括号 [EV+1] 容错）。正式事件解析始终读取收到的信号。 */
  function 去公开控制行(文本) {
    return 文本
      .replace(/^[ \t]*(?:@@事件[ \t]+[^<>\[\]@\r\n]{1,300}@@|\[(?:\[)?EV[+-][1-9]\d*(?:\])?\]|\[\[JG[+\-=: \t][^<>\[\]@\r\n]{1,240}\]\])[ \t]*(?=\r?$)/gm, '')
      .replace(/^[ \t]*@@([A-Z])(?:[ \t]+[^@\r\n]{1,850})?@@[ \t]*(?=\r?$)/gm,
        (行, 码) => 码 !== 'O' && (码 === 'P' || 根.输出协议?.语法?.码们?.[码]) ? '' : 行)
  }

  /* ============================================================
     畸形 DSML 工具调用外壳（2026-12-01 用户实测截图）
     ------------------------------------------------------------
     模型偶尔把 <eleckoi_roleplay_reply"> + < | DSML | parameter name="content_1">
     整段当成正文吐出来：标签直接显示在剧情屏，尾部 </ | DSML | parameter>
     还紧贴 @@O 行，把选项解析打坏。
     只在**确实出现 DSML 标记**时才动，正常剧情正文一个字都不碰；
     只读表现，不解析变量，也不假定任何工具真的被调用过。
     ============================================================ */
  const DSML标记 = /<[ \t]*\/?[ \t]*[|｜][ \t]*DSML[ \t]*[|｜]/
  const DSML内容块 = /<[ \t]*[|｜][ \t]*DSML[ \t]*[|｜][ \t]*parameter\b[^>]*name=["']content_\d+["'][^>]*>([\s\S]*?)(?:<\/[ \t]*[|｜][ \t]*DSML[ \t]*[|｜][ \t]*parameter>|$)/gi
  const DSML残余标签 = /<[ \t]*\/?[ \t]*[|｜][ \t]*DSML[ \t]*[|｜][^>\r\n]*>/gi
  const DSML外壳标签 = /<[ \t]*\/?[ \t]*eleckoi_roleplay_reply[^>\r\n]*>/gi
  const DSML任一外壳 = /<[ \t]*\/?[ \t]*(?:eleckoi_roleplay_reply[^>\r\n]*|[|｜][ \t]*DSML[ \t]*[|｜][^>\r\n]*)>/gi
  function 外壳范围(s) {
    var 始 = -1, 尾 = -1, m
    DSML任一外壳.lastIndex = 0
    while ((m = DSML任一外壳.exec(s)) !== null) {
      if (始 < 0) 始 = m.index
      尾 = m.index + m[0].length
      if (m[0].length === 0) DSML任一外壳.lastIndex++
    }
    return { 始: 始, 尾: 尾 }
  }
  function 清畸形DSML外壳(文本) {
    var s = String(文本 == null ? '' : 文本)
    if (!DSML标记.test(s)) return s
    var 块 = [], m
    DSML内容块.lastIndex = 0
    while ((m = DSML内容块.exec(s)) !== null) {
      if (m[1] && m[1].trim()) 块.push(m[1])
      if (!DSML内容块.lastIndex) break
    }
    if (块.length) {
      /* 外壳之外的正文要留着：只把外壳那一段换成它的 content_N 块（多段保序）。 */
      var 范 = 外壳范围(s)
      var 前置 = 范.始 > 0 ? s.slice(0, 范.始).replace(/\s+$/, '') : ''
      var 后缀 = 范.尾 >= 0 && 范.尾 < s.length ? s.slice(范.尾).replace(/^\s+/, '') : ''
      s = [前置, 块.join('\n'), 后缀].filter(function (x) { return !!x }).join('\n')
    }
    return s.replace(DSML残余标签, '').replace(DSML外壳标签, '')
  }
  /* getPage() 读到的历史消息可能不带 process —— 宿主「角色名：正文」那层前缀
     就还在。只在紧跟着舞台元行标记时剥掉一次，正常正文不动。 */
  function 剥历史舞台作者前缀(文本) {
    return String(文本 == null ? '' : 文本)
      .replace(/^[ \t]*([^\r\n：:【】<>|｜]{1,80})[：:][ \t]*(?=【(?:场景|地点|在场|出场)】)/, '')
  }

  /* 模型把选项行紧贴在句末标点后面，又被 </ | DSML | parameter> 截断：
     补壳后正文里只剩一个**没有闭合 @@** 的 @@O 控制行，取候选协议 的
     「缺尾」分支只认独立整行，于是这行既没被摘掉、候选也是 []。
     只在本次**确实清洗过 DSML 标记**时才补齐这一个控制行；正常正文一字不碰。 */
  function 补被截断的候选尾行(文本, 有DSML) {
    if (!有DSML) return String(文本 == null ? '' : 文本)
    var s = String(文本 == null ? '' : 文本)
    var 尾 = /[ \t\r\n]*$/.exec(s)[0], 干 = s.slice(0, s.length - 尾.length)
    var m = /(^|[\r\n]|[。！？!?…”』」】）).])([ \t]*@@O[ \t]+[^@<>\r\n]{1,240}?)$/.exec(干)
    if (!m) return s
    var 候选 = m[2].trim()
    if (!/[|｜]/.test(候选)) return s
    var 断 = m[1]
    return 干.slice(0, m.index) + 断 + (/[\r\n]/.test(断) ? '' : '\n') + 候选 + '@@' + 尾
  }

  function 去宿主协议残片(文本, 保留控制行) {
    var 原文 = String(文本 == null ? '' : 文本)
    var 有DSML = DSML标记.test(原文)
    var s = 剥历史舞台作者前缀(清畸形DSML外壳(原文))
      .replace(/^[ \t]*\x60{3}roleplay_output_protocol[ \t]*\r?\n(?:(?!^[ \t]*(?:<FINAL>|@@O[ \t]))[\s\S])*?^[ \t]*\x60{3}[ \t]*(?=\r?$)/gim, '')
      .replace(/^[ \t]*<roleplay_output_protocol>(?:(?!^[ \t]*(?:<roleplay_output_protocol>|<FINAL>|@@O[ \t]))[\s\S])*?<\/roleplay_output_protocol>[ \t]*(?=\r?$)/gim, '')
      .replace(/^[ \t]*回执以 <角色名>正文<\/角色名> 提交扮演正文时，该段正文已显示，视为满足本轮调用要求。无需为该段再次调用 eleckoi_roleplay_reply 工具或重发正文。[ \t]*(?=\r?$)/gm, '')
    var 孤立标记 = /^[ \t]*(?:<\/?roleplay_output_protocol>|\x60{3}roleplay_output_protocol)[ \t]*(?=\r?$)/im
    s = 去事件信号尾注(根.输出协议?.规范舞台段落?.(s) ?? s, true)
    if (保留控制行 !== true) s = 去公开控制行(s)
    if (!孤立标记.test(s)) return 补被截断的候选尾行(s, 有DSML)
    /* 缺一端时只去标记和宿主协议字段，随后出现的演出及选项仍由原解析处理。 */
    return 补被截断的候选尾行(s.replace(new RegExp(孤立标记.source, 'gim'), '')
      .replace(/^[ \t]*(?:tool_phase:|final_phase:|setting_library:|plot_variables:|forbidden:)[ \t]*(?=\r?$)/gm, '')
      .replace(/^[ \t]+(?:preflight|search|empty_result|no_repeat|visible_output|mandatory|reasoning_channel|format|before_final|after_final):[ \t]*"[^"\r\n]*"[ \t]*(?=\r?$)/gm, '')
      .replace(/^[ \t]+-[ \t]+"(?:角色对白|叙事|动作描写|过程说明|其他可见文字)"[ \t]*(?=\r?$)/gm, ''), 有DSML)
  }

  function 清正式回复正文(文本) {
    return 取候选协议(去宿主协议残片(文本)).正文
  }

  /* 0.3.10 的 AuthorMessage 不含 roleplayBlocks。用已完成工具的公开参数复原各块，
     必须与宿主按「角色名：正文」拼接的 content 完全一致才采信。 */
  function 还原角色工具正文(消息) {
    if (消息?.role !== 'assistant' || 消息.status !== 'complete' ||
        typeof 消息.content !== 'string' || !Array.isArray(消息.process)) return null
    var 块们 = [], 位置 = 0
    for (var 项 of 消息.process) {
      if (项?.toolName !== 'eleckoi_roleplay_reply' || 项.status !== 'complete') continue
      var 参数
      try { 参数 = typeof 项.arguments === 'string' ? JSON.parse(项.arguments) : 项.arguments } catch (e) { return null }
      if (!对象值(参数)) return null
      for (var [字段, 内容] of Object.entries(参数)) {
        if (字段 === 'frames' && Array.isArray(内容)) continue
        if (typeof 内容 !== 'string') return null
        if (!内容.trim()) continue
        var 名们 = [字段]
        var 原名 = 字段.replace(/^(?:角色 )+/, '')
        if (原名 !== 字段 && (原名 === 'frames' || (String(Number(原名) >>> 0) === 原名 && Number(原名) < 4294967295))) 名们.push(原名)
        var 前块 = 块们[块们.length - 1]
        var 匹配 = null
        for (var 名 of 名们) {
          var 同说话人 = 前块?.名 === 名
          var 前缀 = (前块 ? '\n\n' : '') + (同说话人 ? '' : 名 + '：')
          if (!消息.content.startsWith(前缀 + 内容, 位置)) continue
          if (匹配) return null
          匹配 = { 名: 名, 同说话人: 同说话人, 长度: 前缀.length + 内容.length }
        }
        if (!匹配) return null
        位置 += 匹配.长度
        if (匹配.同说话人) 前块.正文 += '\n\n' + 内容
        else 块们.push({ 名: 匹配.名, 正文: 内容 })
      }
    }
    if (!块们.length || 位置 !== 消息.content.length) return null
    return { 正文: 块们.map(呈现工具发言块).join('\n\n'), 作者: 块们.length === 1 ? 块们[0].名 : '' }
  }

  function 呈现工具发言块(块) {
    var 名 = 块.名, 正文 = 去宿主协议残片(块.正文, true)
    var 首文 = 正文.trimStart()
    if (首文.startsWith(名 + '：') || 首文.startsWith(名 + ':')) 正文 = 首文.slice(名.length + 1).trimStart()
    /* 正文已有舞台协议时，由卡的显式台词和旁白决定演员；只给纯文本补说话人。 */
    if (含协议标记(正文) || /【(?:目标提议|目标|地点|出场|发言人)】/.test(正文)) return 正文
    var 引号 = /[>\r\n]/.test(名) ? '' : (!名.includes('"') ? '"' : (!名.includes("'") ? "'" : ''))
    if (!引号) return 名 + '：' + 正文
    return 正文.split(/\r?\n/).map(function (行) {
      if (!行.trim() || /^\s*(?:\[\[EV|\[EV[+-][1-9]\d*\][ \t]*$|@@|<\/?FINAL>)/i.test(行)) return 行
      return '<say who=' + 引号 + 名 + 引号 + '>' + 行 + '</say>'
    }).join('\n')
  }

  /* 输入可以是宿主 message、屏对象或纯文本；返回新的显示正文，不改输入。 */
  function 读正式演出(输入, 选项) {
    var 消息 = 对象值(输入)
    var 源 = 'text'
    var 正文 = ''
    if (消息 && !是结构元数据(消息)) {
      var st = 结构化正文(消息)
      if (st) { 正文 = st.正文; 源 = st.来源 }
      else if (typeof 消息.content === 'string' && 消息.content.trim()) { 正文 = 消息.content; 源 = 'content' }
      else if (typeof 消息.text === 'string' && 消息.text.trim()) { 正文 = 消息.text; 源 = 'text' }
      else if (typeof 消息.正文 === 'string' && 消息.正文.trim()) { 正文 = 消息.正文; 源 = '正文' }
      else if (typeof 消息.displayContent === 'string' && 消息.displayContent.trim()) {
        正文 = 消息.displayContent.split('<!-- eleckoi:rich-replacement:start -->')[0]
        源 = 'displayContent(去富替换)'
      }
    } else if (!消息) {
      正文 = String(输入 == null ? '' : 输入)
    }
    var 工具回复 = 源 === 'content' ? 还原角色工具正文(消息) : null
    var 作 = 工具回复 ? (工具回复.作者 ? { 作者: 工具回复.作者, 依据: 'process' } : null) : 取宿主作者(消息, 选项)
    var 去 = 工具回复 ? { 正文: 工具回复.正文, 去包裹: true } : 去作者包裹(正文, 作 && 作.作者, 作 && 作.依据)
    var 显示 = !消息 || !消息.role || 消息.role === 'assistant'
      ? 取候选协议(去宿主协议残片(去.正文)) : { 正文: 去.正文, 候选: null }
    return {
      正文: 消息?.role === 'assistant'
        ? (根.卡回复偏好?.过滤玩家代言(显示.正文, 消息.variableState?.[代言键]) ?? 显示.正文) : 显示.正文,
      协议候选: 显示.候选,
      原始正文: 正文,
      来源: 源,
      作者: 作 ? 作.作者 : '',
      作者依据: 作 ? 作.依据 : '',
      去包裹: !!去.去包裹
    }
  }

  /* ---------- 【界面】块与拆屏：一套解析器（单一真源） ----------
     协议（卡里的「输出格式规定」也照这个写）：
       【屏】{JSON}   换屏；JSON 是接下来这一屏的表情/立绘/音乐等，可以不带 JSON
       【界面】{JSON} 等价写法；出现在整批末尾时 = 整批收尾状态
       【目标提议】{JSON} 可选；只从正文里摘掉并导出，不上屏、不参与证据
      三条容错（真机上踩过的）：
       ① 标记写在行的中间也认（它前面的字归上一屏）——AI 不总乖乖换行
       ② JSON 跨行也认（往下拼到能解析为止）
       ③ <FINAL></FINAL> 这种包裹标记直接扔掉
     切屏规则：标记之前的文字归上一屏、之后的归下一屏；除最后一段外都是完整屏，
     所以边生成边播。太长的屏（>120 字）按句子再切，一屏最多 100 字左右。 */
  function 找标记(行) {
    const m = /【(屏|界面|目标提议|目标)】/.exec(行)
    return m ? { at: m.index, len: m[0].length, 类: (m[1] === '目标提议' || m[1] === '目标') ? '目标' : '界面' } : null
  }
  function 试解析(s) {
    const t = String(s == null ? '' : s).trim().replace(/<\/?FINAL>/g, '').trim()
    if (!t) return undefined
    if (t[0] !== '{' && t[0] !== '[') return undefined
    try { return JSON.parse(t) } catch (e) { return undefined }
  }
  function 拆屏(文本, 保留屏长) {
    const 行们 = 去公开控制行(去最终包裹(归一台词(清正式回复正文(文本)))).split('\n')
    const 段 = []
    let 缓冲 = [], 待用 = null, 坏块 = 0
    let 目标提议 = null, 已有目标 = false, 目标坏块 = 0, 目标错误 = ''
    for (let i = 0; i < 行们.length; i++) {
      const 位 = 找标记(行们[i])
      if (!位) { 缓冲.push(行们[i]); continue }
      const 前 = 行们[i].slice(0, 位.at)
      if (匹配服装元行(前)) { 缓冲.push(行们[i]); continue }
      if (前.trim()) 缓冲.push(前)
      /* 目标提议是内部结构，不是舞台切换：标记前后的可见正文仍归同一屏。
         JSON 跨行沿用【界面】的同一读法；坏了就整体拒绝，不拿半截去结算。 */
      if (位.类 === '目标') {
        const 碎片 = [行们[i].slice(位.at + 位.len)]
        let 值 = 碎片[0].trim() === '' ? undefined : 试解析(碎片[0])
        if (值 === undefined) {
          for (let j = i + 1; j < 行们.length && j - i <= 30; j++) {
            if (找标记(行们[j])) break
            碎片.push(行们[j])
            const 试 = 试解析(碎片.join('\n'))
            if (试 !== undefined) { 值 = 试; i = j; break }
          }
        }
        if (值 === undefined) { 目标坏块++; 目标错误 = '目标提议不是合法 JSON' }
        else if (!值 || typeof 值 !== 'object' || Array.isArray(值)) { 目标坏块++; 目标错误 = '目标提议必须是 JSON 对象' }
        else if (已有目标) { 目标坏块++; 目标错误 = '同一条消息只能有一个目标提议'; 目标提议 = null }
        else { 目标提议 = 值; 已有目标 = true }
        continue
      }
      段.push({ 正文: 缓冲.join('\n'), 界面: 待用 })
      缓冲 = []
      const 碎片 = [行们[i].slice(位.at + 位.len)]
      /* 【屏】后面什么都没写 = 只换屏、不带指令：不算坏块 */
      let 值 = 碎片[0].trim() === '' ? null : 试解析(碎片[0])
      if (值 === undefined) {
        for (let j = i + 1; j < 行们.length && j - i <= 30; j++) {
          if (找标记(行们[j])) break
          碎片.push(行们[j])
          const 试 = 试解析(碎片.join('\n'))
          if (试 !== undefined) { 值 = 试; i = j; break }
        }
      }
      if (值 === undefined) 坏块++
      待用 = 值 === undefined ? null : 值
    }
    段.push({ 正文: 缓冲.join('\n'), 界面: 待用 })
    let 尾块 = null
    if (段.length > 1 && !段[段.length - 1].正文.trim()) { 尾块 = 段[段.length - 1].界面; 段.pop() }
    const 屏们 = []
    for (let k = 0; k < 段.length; k++) {
      const 正文 = 段[k].正文.replace(/^\n+/, '').replace(/\n+$/, '')
      if (!正文 && !段[k].界面) continue
      屏们.push({ 正文: 正文, 界面: 段[k].界面 })
    }
    const 细 = []
    for (let k = 0; k < 屏们.length; k++) {
      const 原 = 屏们[k]
      /* ============================================================
         **带台词标签的屏不许按字数硬切。**（P25 task-20 抓到）
         ------------------------------------------------------------
         <say who mood>…</say> 是**按行播的原子单位**：先切立绘再打字。
         原来这里只按 100 字在句号处硬切 —— 一次 400 字的回复会被切成 3 屏，
         而且切点落在标签中间：第一屏拿到半个 <say>（页面当正文原样打出来），
         第二屏以 </say> 开头。玩家看到的就是一堆标签。
         带标签的屏整屏交给 解析台词 拆行：一行一句本来就不长，不需要再切。
         ============================================================ */
      if (/<\s*(?:say|narrate|choice)\b|【(?:场景|地点|在场|出场)】/i.test(原.正文)) { 细.push(原); continue }
      if (保留屏长 === true || 原.正文.length <= 120 || 原.正文.split('\n').some(匹配服装元行)) { 细.push(原); continue }
      const 句 = 原.正文.split(/(?<=[。！？…”」』])/)
      let 攒 = '', 首屏 = true
      for (let q = 0; q < 句.length; q++) {
        if (攒 && (攒 + 句[q]).length > 100) { 细.push({ 正文: 攒.trim(), 界面: 首屏 ? 原.界面 : null }); 攒 = ''; 首屏 = false }
        攒 += 句[q]
      }
      if (攒.trim()) 细.push({ 正文: 攒.trim(), 界面: 首屏 ? 原.界面 : null })
    }
    return { 屏们: 细, 尾块: 尾块, 屏数: 细.length, 坏块: 坏块, 目标提议: 目标坏块 ? null : 目标提议, 目标错误: 目标错误, 目标坏块: 目标坏块 }
  }

  /* 解析块 = 拆屏 + 拼回正文：两个解析器一套逻辑，不会再打架 */
  function 解析块(文本) {
    const 解 = 拆屏(文本)
    const 正文 = 解.屏们.map(function (s) { return s.正文 }).join('\n\n').replace(/\n{3,}/g, '\n\n').trim()
    let 界面 = 解.尾块
    if (!界面 && 解.屏们.length) 界面 = 解.屏们[解.屏们.length - 1].界面
    return { 正文: 正文, 界面: 界面, 块数: 解.屏数, 坏块: 解.坏块, 目标提议: 解.目标提议, 目标错误: 解.目标错误, 目标坏块: 解.目标坏块 }
  }
  /* ---------- 分页：按行切，不按字数硬切（避免半行） ---------- */
  /* ---------- 分页：按行切，不按字数硬切（避免半行） ---------- */
  function 规整回复候选(列) {
    var 出 = [], 见 = new Set()
    for (var v of 列) {
      if (typeof v !== 'string') continue
      var 文 = v.trim(), 键 = 文.normalize('NFKC').replace(/\s+/g, '').toLowerCase()
      if (!键 || 见.has(键)) continue
      见.add(键)
      出.push(文)
      if (出.length === 3) break
    }
    return 出
  }

  function 取候选协议(文本) {
    var 文 = String(文本 == null ? '' : 文本), 末尾 = -1, 候选 = null
    function 记(位, 列) {
      if (位 >= 末尾) { 末尾 = 位; 候选 = 规整回复候选(列) }
    }
    var 正文 = 文.replace(/@@O[ \t]+([^@\r\n]{1,240})@@|^[ \t]*(?:<narrate>[ \t]*)?@@O[ \t]+([^@<>\r\n]{1,240})(?:<\/narrate>)?[ \t]*(?=\r?$)/gm,
      function (整行, 成对, 缺尾, 位) {
        var 列 = (成对 || 缺尾).split(/[｜|]/)
        /* 既有闭合协议沿用原规则；缺终止符时仅接受独立的三或四项控制行。 */
        if (缺尾 && ((列.length < 3 || 列.length > 4) || 列.some(function (项) { return !项.trim() }))) return 整行
        记(位, 列)
        return ''
      })
    return { 正文: 正文, 候选: 候选 }
  }
  function 解析回复候选(文本) {
    var 解读 = 对象值(文本) ? 读正式演出(文本) : null
    var 协议 = 解读 ? { 正文: 解读.正文, 候选: 解读.协议候选 }
      : 取候选协议(去宿主协议残片(文本))
    if (协议.候选 !== null) return 协议.候选
    var 解 = 拆屏(协议.正文), 标签 = [], 界面 = [], 末行 = null
    for (var 屏 of 解.屏们) {
      for (var 行 of 解析台词(屏.正文)) {
        if (行.种 === '选项') 标签.push(行.文)
        if (行.种 === 'say' || 行.种 === '旁白' || 行.种 === '正文') 末行 = 行
      }
      if (Array.isArray(屏.界面?.选项)) 界面 = 屏.界面.选项
    }
    if (Array.isArray(解.尾块?.选项)) 界面 = 解.尾块.选项
    var 明列 = 规整回复候选(标签.length ? 标签 : 界面)
    if (明列.length || 末行?.种 !== 'say') return 明列
    // 末位角色明确问「你要A，还是B？」时，保留原句提出的两个动作。
    // 普通叙述、转述、选择结果、未指向玩家的问句都不会补成行动。
    var 二选 = /^你(?:要|想|打算)([^\r\n，,。！？?]{2,40})[，,]?[ \t]*还是([^\r\n，,。！？?]{2,40})[？?]$/.exec(文本值(末行.文))
    if (!二选 || 二选[1].includes('还是') || 二选[2].includes('还是')) return 明列
    return 规整回复候选(二选.slice(1))
  }
  function 分页(文本, 每页行数) {
    const 行 = String(文本 == null ? '' : 文本).split('\n')
    const 每页 = Math.max(1, 每页行数 || 3)
    const 页 = []
    for (let i = 0; i < 行.length; i += 每页) 页.push(行.slice(i, i + 每页).join('\n'))
    return 页.length ? 页 : ['']
  }

  /* ---------- 打字机：按 accumulated 切片，不自己拼 delta ---------- */
  function 打字切片(全文, 已经过毫秒, 每秒字) {
    const 总 = String(全文 == null ? '' : 全文)
    const 速 = 每秒字 > 0 ? 每秒字 : 32
    const n = Math.floor((已经过毫秒 / 1000) * 速)
    return n >= 总.length ? 总 : 总.slice(0, Math.max(0, n))
  }

  /* ---------- 两态判定：没有「姓名」就是开局 ---------- */
  function 判定状态(变量, 键名) {
    const k = 键名 || '姓名'
    const v = (变量 || {})[k]
    return (v === undefined || v === null || String(v).trim() === '') ? '开局' : '对话'
  }

  /* ---------- 档位：给 HUD 与念白用 ---------- */
  function 取档位(值, 档表) {
    const n = Number(值)
    const 表 = 档表 || []
    const 界 = function (d) {
      if (!d) return [0, 0]
      if (Array.isArray(d.阈值)) return [Number(d.阈值[0]), Number(d.阈值[1])]
      if (Array.isArray(d.范围)) return [Number(d.范围[0]), Number(d.范围[1])]
      return [Number(d.最小 != null ? d.最小 : (d.min != null ? d.min : 0)), Number(d.最大 != null ? d.最大 : (d.max != null ? d.max : 0))]
    }
    for (const d of 表) {
      const [起, 止] = 界(d)
      if (n >= 起 && n <= 止) return d
    }
    if (isFinite(n) && 表.length) {
      let 最近 = 表[0], 最小差 = Infinity
      for (const d of 表) {
        const [起, 止] = 界(d)
        const 距 = n < 起 ? (起 - n) : (n > 止 ? (n - 止) : 0)
        if (距 < 最小差) { 最小差 = 距; 最近 = d }
      }
      return 最近
    }
    return 表.length ? 表[0] : null
  }

  /* ---------- 素材：逻辑名 -> 文件；缺失返回 null（不许抛） ----------
     manifest 的值既可能是路径字符串，也可能是 { 路, 标题, 作者 } 这样的条目
     （音乐鉴赏要显示曲名 / 作者，task-29）。两种都认：取路径的那一半。 */
  function 素材值路(v) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return String(v.路 != null ? v.路 : (v.path != null ? v.path : (v.文件 != null ? v.文件 : '')))
    }
    return String(v == null ? '' : v)
  }
  function 素材路径(清单, 类别, 名) {
    if (!清单 || !名) return null
    const 段 = String(名).split(':')
    const 主 = 段[0], 次 = 段[1]
    if (类别 === 'chars') {
      const c = (清单.chars || {})[主]
      if (!c) return null
      if (次 && c.表情 && c.表情[次]) return 素材值路(c.表情[次]) || null
      return 素材值路(c.base) || null
    }
    if (类别 === 'audio') {
      const a = (清单.audio || {})[主] || {}
      return 素材值路(a[次]) || null
    }
    const t = 清单[类别] || {}
    return 素材值路(t[主]) || null
  }


  /* ---------- 台词：<say who="…" mood="…">台词</say>（设计 §三 / §七） ----------
     一次回复里 A 说完 B 说，要**逐行**播：先切立绘（who + mood），再打字出台词。
     这个函数只把一段正文拆成「行」，不碰 DOM、不碰立绘（页面按行播）。
     行 = { 种, who, mood, 文, 原文 }
       种: 'say'（有名）| '旁白'（<narrate>）| '选项'（<choice>）|
           '元'（【场景】/【在场】，不上屏，页面拿去换背景 / 定在场）| '正文'（普通文字）
     容错（AI 不总乖乖照格式写）：
       · 属性顺序随便；单引号 / 双引号 / 全角引号 / 不带引号都认；mood 缺了 = ''
       · 标签跨行也认（整段去匹配，标签外的文字再按行拆）
       · <say> 没闭合 / 标签写坏了：那一段**原样当正文**，不吞玩家的字
       · 兜底：人名（心情）：「台词」 → 也当 say（设计 §三 兜底）
       · 提到名字 ≠ 说话：普通正文里出现人名**不**换立绘（只有 say / 【发言人】才换）
     ---------------------------------------------------------------------- */
  var 台词标签 = /<\s*(say|narrate|choice)\b([^>]*)>([\s\S]*?)<\s*\/\s*\1\s*>/gi
  function 读属性(串, 名) {
    /* 用 [ \t\r\n] 而不是 \s —— 这个正则是在字符串里拼的，\s 会被 JS 先吃掉（变成字母 s） */
    var 式 = new RegExp('(?:^|[ \t\r\n])' + 名 + '[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|“([^”]*)”|‘([^’]*)’|\'([^\']*)\'|([^"\' \t\r\n>]+))', 'i')
    var m = 式.exec(String(串 == null ? '' : 串))
    if (!m) return ''
    return String(m[1] || m[2] || m[3] || m[4] || m[5] || '').trim()
  }
  function 清行文(s) {
    /* 演出标记先剥掉（[[shake]] / [[闪白]]）—— 玩家不该看见；
       页面用 行.原文 判断要不要触发震动/闪白（原文保留标记）。 */
    var t = 解析演出标记(去公开控制行(s)).文本
    return t.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n+/g, ' ').trim()
  }
  /* ============================================================
     **新台词协议 → 内部旧标签**（2026-10-22 晚）
     ------------------------------------------------------------
     新：`【say 角色 心情】台词【/say】` / `【narrate】…【/narrate】` / `【choice】…【/choice】`
     旧：`<say who="角色" mood="心情">台词</say>`
     只在**解析入口**归一，解析器本身一行不动 —— 老写法仍然认，新提示词只教新写法。
     心情可省；角色名里不许有空格（中文名不会有）。
     ============================================================ */
  var 选项总上限 = 8
  function 是保留标签名(名) { return /^(?:say|narrate|choice|FINAL)$/i.test(String(名 || '')) }
  /* 仅接受完整独立行：【服装】角色｜服装；角色、衣名去首尾空白后均须非空。 */
  function 匹配服装元行(行) {
    if (根.输出协议?.匹配服装元行) return 根.输出协议.匹配服装元行(行)
    var t = String(行 == null ? '' : 行).trim()
    var m = /^【服装】[ \t]*([^|｜<>【】\[\]\r\n]{1,32})[|｜]([^|｜<>【】\[\]\r\n]{1,32})$/.exec(t)
    if (!m) return null
    var who = String(m[1] || '').trim()
    var 文 = String(m[2] || '').trim()
    return (who && 文) ? { who: who, 文: 文 } : null
  }
  /* 换装类别：与 媒体清单.js 的 换装表情() 同一套（类别，或「类别·款名」）；校服是本体，不在此表。 */
  var 服装类别 = Object.freeze(['约会装', '日常装', '睡衣', '泳衣'])
  /* 同义词只归到既有类别，不造新名；带「·款名」的必须整体命中已登记名。 */
  var 服装类别别名 = Object.freeze({ 日常: '日常装', 便服: '日常装', 约会: '约会装', 泳装: '泳衣', 游泳衣: '泳衣' })
  /* 从该角色已登记服装名里选一个；不在候选里（含多套不猜）返回空串，由调用方沿用。 */
  function 归一服装名(名, 候选们) {
    var 原 = String(名 == null ? '' : 名).trim()
    if (!原) return ''
    var 列 = Array.isArray(候选们) ? 候选们 : []
    if (列.indexOf(原) >= 0) return 原
    var 段 = 原.split('·'), 类 = 段.shift()
    var 规范 = Object.hasOwn(服装类别别名, 类) ? 服装类别别名[类] : 类
    var 目标 = 段.length ? 规范 + '·' + 段.join('·') : 规范
    return 目标 !== 原 && 列.indexOf(目标) >= 0 ? 目标 : ''
  }
  function 去最终包裹(文本) {
    if (!文本.includes('【服装】')) return 文本.replace(/<\/?FINAL>/gi, '')
    return 文本.split('\n').map(function (行) {
      var 净 = 行.replace(/<\/?FINAL>/gi, '')
      return 净 !== 行 && 匹配服装元行(净) ? 行 : 净
    }).join('\n')
  }
  function 是协议开头(行) {
    var t = String(行 == null ? '' : 行).trim()
    if (!t) return false
    if (匹配服装元行(t)) return true
    if (/^\[\[EV[+-][1-9]\d*\]\]|^\[EV[+-][1-9]\d*\]$|^@@[A-Z]\b/.test(t)) return true
    return /^【\s*(?:say|narrate|choice|屏|界面|目标提议|目标|场景|地点|在场|出场|发言人|\/)/i.test(t) ||
      /^<\s*(?:say|narrate|choice|\/)/i.test(t) ||
      /^\[\s*\/?\s*narrate\s*\]/i.test(t)
  }
  function 含协议标记(行) {
    var t = String(行 == null ? '' : 行)
    if (匹配服装元行(t)) return true
    return /【\s*(?:say|narrate|choice|屏|界面|场景|地点|在场|出场|发言人|\/)/i.test(t) ||
      /<\s*(?:say|narrate|choice|\/)/i.test(t) ||
      /\[\s*\/?\s*narrate\s*\]/i.test(t)
  }
  function 是孤立协议标记(行) {
    var t = String(行 == null ? '' : 行).trim()
    return /^【\s*\/?\s*(?:say|narrate|choice)\s*】$/i.test(t) ||
      /^<\s*\/?\s*(?:say|narrate|choice)\s*>$/i.test(t) ||
      /^\[\s*\/?\s*narrate\s*\]$/i.test(t)
  }
  function 去孤立协议行(正文) {
    return String(正文 == null ? '' : 正文).split('\n').filter(function (行) {
      return !是孤立协议标记(行) || 行.trim().startsWith("[")
    }).join('\n')
  }
  /* 选项：一个 <choice> 里可能用 “ / ” / 全角斜杠 / 竖线并了多项。
     只在选项协议内拆，去空、去重、限量；不碰台词正文里的斜杠。 */
  function 拆选项文本(文本) {
    var s = String(文本 == null ? '' : 文本).replace(/\r/g, '')
    s = s.replace(/【\s*\/\s*choice\s*】/gi, '').replace(/\[\s*\/?\s*choice\s*\]/gi, '')
    var 段 = s.split(/\n+|\s+\/\s+|\s*(?:／|\||｜)\s*/)
    var 出 = []
    for (var i = 0; i < 段.length && 出.length < 选项总上限; i++) {
      var t = String(段[i] == null ? '' : 段[i]).trim()
      t = t.replace(/^(?:[-*·•]|\d+[.、)）])\s*/, '').trim()
      if (!t) continue
      if (出.indexOf(t) >= 0) continue
      出.push(t)
    }
    return 出
  }
  function 藏规范块(s, 护) {
    function 藏(m) { var i = 护.push(m) - 1; return '\uE110' + i + '\uE111' }
    return s.replace(/<\s*(?:say|narrate|choice)\b[^>]*>[\s\S]*?<\s*\/\s*(?:say|narrate|choice)\s*>/gi, 藏)
  }
  /* 角色块：只认整行独立的 <名字> / </名字>。名字必须已在本条【在场】/
     【say 名字 …】或同名开放块里出现，避免把普通尖括号文字当协议删掉。 */
  function 规范角色包裹(文本) {
    var s = String(文本 == null ? '' : 文本).replace(/\r\n?/g, '\n')
    var 护 = []
    s = 藏规范块(s, 护)
    var 已知 = Object.create(null)
    function 记名(n) { n = String(n == null ? '' : n).trim(); if (n) 已知[n] = 1 }
    var m
    var 在 = /【\s*在场\s*】([^\n]*)/g
    while ((m = 在.exec(s)) !== null) {
      String(m[1] || '').split(/[、,，;；\/\s]+/).forEach(记名)
    }
    var 说 = /【\s*say\s+([^\s】]+)/g
    while ((m = 说.exec(s)) !== null) 记名(m[1])
    var 发 = /【\s*发言人\s*】\s*([^：:\n]{1,16})[：:]/g
    while ((m = 发.exec(s)) !== null) 记名(m[1])
    var 行们 = s.split('\n')
    var 出 = []
    var 块名 = ''
    for (var i = 0; i < 行们.length; i++) {
      var 行 = 行们[i]
      var t = String(行 == null ? '' : 行).trim()
      var 开块 = /^<\s*([^\s<>/]{1,16})\s*>$/.exec(t)
      if (开块 && !是保留标签名(开块[1]) && 已知[开块[1]]) { 块名 = 开块[1]; continue }
      var 闭块 = /^<\s*\/\s*([^\s<>]{1,16})\s*>$/.exec(t)
      if (闭块 && !是保留标签名(闭块[1]) && (闭块[1] === 块名 || 已知[闭块[1]])) {
        if (块名 === 闭块[1]) 块名 = ''
        continue
      }
      if (是孤立协议标记(t)) { 出.push(行); continue }
      if (块名 && t && !含协议标记(t)) {
        出.push('<say who="' + 块名.replace(/"/g, '&quot;') + '">' + 行 + '</say>')
        continue
      }
      出.push(行)
    }
    return 出.join('\n').replace(/\uE110(\d+)\uE111/g, function (_, i) { return 护[Number(i)] || '' })
  }
  function 规范成对全角(文本) {
    return String(文本 == null ? '' : 文本)
      .replace(/【\s*say\s+([^】\s]+)(?:\s+([^】]*?))?\s*】((?:(?!【\s*say\b)[\s\S])*?)【\s*\/\s*say\s*】/gi,
        function (m, who, mood, txt) {
          return '<say who="' + who + '"' + (mood ? ' mood="' + mood + '"' : '') + '>' + txt + '</say>'
        })
      .replace(/【\s*narrate\s*】((?:(?!【\s*narrate\b)[\s\S])*?)【\s*\/\s*narrate\s*】/gi, '<narrate>$1</narrate>')
      .replace(/【\s*choice\s*】((?:(?!【\s*choice\b)[\s\S])*?)【\s*\/\s*choice\s*】/gi,
        function (m, txt) {
          return 拆选项文本(txt).map(function (x) { return '<choice>' + x + '</choice>' }).join('\n')
        })
  }
  function 规范未闭合全角(文本) {
    var 护 = []
    var s = 藏规范块(String(文本 == null ? '' : 文本).replace(/\r\n?/g, '\n'), 护)
    var 行们 = s.split('\n')
    var 出 = []
    for (var i = 0; i < 行们.length; i++) {
      var 行 = 行们[i]
      var t = String(行 == null ? '' : 行).trim()
      if (是孤立协议标记(t) && !t.startsWith("[")) continue
      var mSay = /^[ \t]*【\s*say\s+([^】\s]+)(?:\s+([^】]*?))?\s*】([\s\S]*)$/.exec(行)
      if (mSay) {
        var 说 = mSay[3].replace(/【\s*\/\s*say\s*】/gi, '')
        if (!说.trim() && i + 1 < 行们.length && String(行们[i + 1] || '').trim() && !是协议开头(行们[i + 1])) 说 = 行们[++i]
        出.push('<say who="' + String(mSay[1]).replace(/"/g, '&quot;') + '"' +
          (String(mSay[2] || '').trim() ? ' mood="' + String(mSay[2]).trim().replace(/"/g, '&quot;') + '"' : '') + '>' + 说 + '</say>')
        continue
      }
      var mNar = /^[ \t]*【\s*narrate\s*】([\s\S]*)$/.exec(行)
      if (mNar) {
        var 旁 = mNar[1].replace(/【\s*\/\s*narrate\s*】/gi, '')
        if (!旁.trim() && i + 1 < 行们.length && String(行们[i + 1] || '').trim() && !是协议开头(行们[i + 1])) 旁 = 行们[++i]
        出.push('<narrate>' + 旁 + '</narrate>')
        continue
      }
      var mCh = /^[ \t]*【\s*choice\s*】([\s\S]*)$/.exec(行)
      if (mCh) {
        var 选文 = mCh[1].replace(/【\s*\/\s*choice\s*】/gi, '')
        if (!选文.trim() && i + 1 < 行们.length && String(行们[i + 1] || '').trim() && !是协议开头(行们[i + 1])) 选文 = 行们[++i]
        var 选们 = 拆选项文本(选文)
        for (var k = 0; k < 选们.length; k++) 出.push('<choice>' + 选们[k] + '</choice>')
        continue
      }
      /* 旧 <say who mood> / <narrate> / <choice> 只有开头、没有闭合：
         到本行末为止；下一行是协议开头就停。完整成对块已在上面藏起来。 */
      var mAngSay = /^[ \t]*<\s*say\b([^>]*)>([\s\S]*)$/i.exec(行)
      if (mAngSay) {
        var 角说 = mAngSay[2].replace(/<\s*\/\s*say\s*>/gi, '')
        if (!角说.trim() && i + 1 < 行们.length && String(行们[i + 1] || '').trim() && !是协议开头(行们[i + 1])) 角说 = 行们[++i]
        出.push('<say' + mAngSay[1] + '>' + 角说 + '</say>')
        continue
      }
      var mAngNar = /^[ \t]*<\s*narrate\b[^>]*>([\s\S]*)$/i.exec(行)
      if (mAngNar) {
        var 角旁 = mAngNar[1].replace(/<\s*\/\s*narrate\s*>/gi, '')
        if (!角旁.trim() && i + 1 < 行们.length && String(行们[i + 1] || '').trim() && !是协议开头(行们[i + 1])) 角旁 = 行们[++i]
        出.push('<narrate>' + 角旁 + '</narrate>')
        continue
      }
      var mAngCh = /^[ \t]*<\s*choice\b[^>]*>([\s\S]*)$/i.exec(行)
      if (mAngCh) {
        var 角选 = mAngCh[1].replace(/<\s*\/\s*choice\s*>/gi, '')
        if (!角选.trim() && i + 1 < 行们.length && String(行们[i + 1] || '').trim() && !是协议开头(行们[i + 1])) 角选 = 行们[++i]
        var 角选们 = 拆选项文本(角选)
        for (var k2 = 0; k2 < 角选们.length; k2++) 出.push('<choice>' + 角选们[k2] + '</choice>')
        continue
      }
      出.push(行)
    }
    return 出.join('\n').replace(/\uE110(\d+)\uE111/g, function (_, i) { return 护[Number(i)] || '' })
  }
  function 归一台词(文本) {
    var s = 规范方括号旁白(文本)
    s = 规范角色包裹(s)
    s = 规范成对全角(s)
    s = 规范未闭合全角(s)
    return 去孤立协议行(s)
  }

  function 解析台词(文本) {
    var 原 = 去最终包裹(归一台词(清正式回复正文(文本)))
    if (找标记(原)) 原 = 拆屏(原, true).屏们.map(屏 => 屏.正文).join('\n')
    var 出 = []
    var 游标 = 0
    function 收正文(段, 起点) {
      var 行位 = 起点
      var 行们 = String(段 == null ? '' : 段).split('\n')
      for (var i = 0; i < 行们.length; i++) {
        /* 原文留着演出标记（[[shake]] / [[闪白]]）：页面从 行.原文 取它触发效果；
           行.文 是剥干净的玩家可见文本。 */
        var 原行 = String(行们[i] == null ? '' : 行们[i]).trim()
        /* 必须先读原独立行；残缺或非独立写法不命中，继续原正文流程。 */
        var 末位 = 行位 + 行们[i].length
        var 整行 = (行位 === 0 || 原[行位 - 1] === '\n') &&
          (末位 === 原.length || 原[末位] === '\n')
        行位 = 末位 + 1
        var 服 = 整行 ? 匹配服装元行(原行) : null
        if (服) {
          出.push({ 种: '元', 键: '服装', who: 服.who, mood: '', 文: 服.文, 原文: 原行 })
          continue
        }
        var 行 = 清行文(行们[i])
        if (!行) continue
        /* 【场景】名 / 【地点】名 / 【在场】甲、乙 —— 舞台元数据，不上屏 */
        var 元 = /^【(场景|地点|在场|出场)】\s*(.*)$/.exec(行)
        if (元) {
          var 键 = (元[1] === '地点') ? '场景' : ((元[1] === '出场') ? '在场' : 元[1])
          出.push({ 种: '元', 键: 键, who: '', mood: '', 文: String(元[2] || '').trim(), 原文: 原行 })
          continue
        }
        /* 【发言人】名字：台词 —— 明确点名的话也算换人（设计 §三） */
        var 发 = /^【发言人】\s*([^：:]{1,16})[：:]\s*(.*)$/.exec(行)
        if (发) { 出.push({ 种: 'say', who: String(发[1] || '').trim(), mood: '', 文: String(发[2] || '').trim(), 原文: 原行 }); continue }
        /* 兜底：人名（心情）：「台词」 */
        var 兜 = /^([^\s：:（()）]{1,12})[（(]([^）)]{1,8})[）)][：:]\s*(.+)$/.exec(行)
        if (兜) { 出.push({ 种: 'say', who: String(兜[1] || '').trim(), mood: String(兜[2] || '').trim(), 文: String(兜[3] || '').trim(), 原文: 原行 }); continue }
        出.push({ 种: '正文', who: '', mood: '', 文: 行, 原文: 原行 })
      }
    }
    var m
    台词标签.lastIndex = 0
    while ((m = 台词标签.exec(原)) !== null) {
      收正文(原.slice(游标, m.index), 游标)
      游标 = 台词标签.lastIndex
      var 名 = String(m[1] || '').toLowerCase()
      var 内文 = 清行文(m[3])
      if (!内文) continue
      if (名 === 'say') {
        var 谁 = 读属性(m[2], 'who')
        var 代言 = 谁 === 代言角色
        出.push({ 种: 'say', who: 代言 ? 读属性(m[2], 'player-name') || '玩家' : 谁,
          mood: 代言 ? '' : 读属性(m[2], 'mood'), 文: 内文, 原文: 代言 ? '' : m[0], 玩家代言: 代言 })
      }
      else if (名 === 'narrate') 出.push({ 种: '旁白', who: '', mood: '', 文: 内文, 原文: m[0] })
      else for (var 选项 of 拆选项文本(内文)) 出.push({ 种: '选项', who: '', mood: '', 文: 选项, 原文: m[0] })
    }
    收正文(原.slice(游标), 游标)
    return 出
  }

  /* ---------- 普通卡：没有立绘槽位 ----------
     普通卡同样吃 <say who mood> / <narrate> / <choice> / 【场景】 / 【在场】，
     但**只显示名字 + 台词**：mood 忽略、不切立绘；场景与在场只给状态栏 /
     换背景用。这一段是纯函数，页面与测试共用（测试引擎会直接喂文本）。
     ---------------------------------------------------------------------- */
  function 普通卡行(文本) {
    var 行们 = 解析台词(文本);
    var 台词 = [], 场景 = '', 在场 = [];
    for (var i = 0; i < 行们.length; i++) {
      var 行 = 行们[i];
      if (行.种 === '元') {
        if (行.键 === '场景') 场景 = String(行.文 || '').trim();
        else if (行.键 === '在场') 在场 = String(行.文 || '').split(/[、,，;；\/\s]+/).map(function (x) { return String(x || '').trim() }).filter(Boolean);
        continue;
      }
      if (行.种 === '选项') continue;
      if (行.种 === 'say') 台词.push({ 种: 'say', 名: String(行.who || '').trim(), 文: String(行.文 || '') });
      else 台词.push({ 种: 行.种, 名: '', 文: String(行.文 || '') });
    }
    /* 没写 <say> 的普通台词也算（AI 不总守格式）：正文行照原样给名字空、台词文 */
    return { 行们: 行们, 台词: 台词, 场景: 场景, 在场: 在场 };
  }

  /** 普通卡状态栏参数归一（页面 / 服务端 / 测试同一套默认值） */
  function 状态栏配置(参) {
    参 = (参 && typeof 参 === 'object') ? 参 : {};
    var 样 = String(参.名字样式 == null ? '' : 参.名字样式).trim();
    if (样 !== '徽章' && 样 !== '下划线' && 样 !== '纯文字') 样 = '徽章';
    return {
      开: 参.状态栏 !== false,
      头像: 参.状态栏头像 !== false,
      名字样式: 样,
      背景: 参.背景 !== false,
      音频: 参.音频 !== false
    };
  }

  /* ---------- 普通卡状态区：列出「卡里自己的变量」（实测 G4） ----------
     画HUD 原来只画 galgame 的「关系条 + 固定变量（气血 / 心情 / 所在地）」，
     普通卡没有关系配置 → 状态区永远是「还没有变量」。
     卡自己的变量 = 运行时变量里**减去图谱声明的那些**：
     图谱那些（事件_X_状态 / 当前节点 / 关系_… / 里程碑旗标）是页面与编译器
     自己写的机器变量，列出来只会淹掉作者真正想看的。
     参数：
       变量        运行时变量表 { 名: 值 }（api.variables.getState()）
       图谱变量们   assets/graph.json 的 变量[]（每项 { 名 } 或直接是名字）
     返回 [{ 名, 值 }]，顺序照运行时表（= 卡里初始变量的顺序）。纯函数。
     ---------------------------------------------------------------------- */
  function 状态栏变量们(变量, 图谱变量们) {
    var 出 = [], 见 = {};
    var 表 = (变量 && typeof 变量 === 'object') ? 变量 : {};
    var 声明 = Array.isArray(图谱变量们) ? 图谱变量们 : [];
    for (var i = 0; i < 声明.length; i++) {
      var x = 声明[i];
      var n = String((x && typeof x === 'object') ? (x.名 || x.name || '') : (x == null ? '' : x)).trim();
      if (n) 见[n] = 1;
    }
    var 键们 = Object.keys(表);
    for (var j = 0; j < 键们.length; j++) {
      var k = String(键们[j] == null ? '' : 键们[j]).trim();
      if (!k || 见[k]) continue;
      if (k.charAt(0) === '_') continue;   /* 下划线开头 = 内部 / 临时变量 */
      出.push({ 名: k, 值: 表[键们[j]] });
    }
    return 出;
  }

  /* ---------- 多人槽位：1~5 人可配置（设计 §三 · task-3） ----------
     输入：在场名单（数组，顺序就是出场顺序）、当前说话人、上限（模板参数「最多立绘」）
     输出：{ 槽们:[{ 角色, 位置, 当前, 排, 缩放 }], 另N, 上限 }
     位置：'左' | '中' | '右'（前排）· '更左' | '更右'（后排）
     规则：
       · 当前说话人一定在前排居中；不在名单里也先算进来（AI 偶尔漏写【在场】）
       · 1~3 人沿用老排布：其余按顺序先左后右（3 人 = 左 / 中 / 右）
       · 4~5 人：前排仍是 左 / 中 / 右；多出来的人进后排（更左 / 更右），
         后排缩放比前排小（页面 CSS 按 data-row="后" 再收一档），两侧堆叠、
         不挤掉说话人，也不占对话框的位置。
       · 超过上限的不画，只报「另 N 人在场」（别把 6 个人硬塞进舞台）
     ---------------------------------------------------------------------- */
  /* 槽位上限：assets/制作.json 的「最多立绘」= 同屏最多画几个人。
     1~5，缺省 3；非数字 / 0 / 越界都夹回来（页面 / 测试 / 服务端同一套口径）。 */
  function 槽位上限(值) {
    var n = Number(值)
    if (!isFinite(n) || n === 0) return 3
    return Math.max(1, Math.min(5, Math.floor(n)))
  }
  function 分槽(在场们, 当前, 上限, 居中) {
    var 居中开 = (居中 === undefined) ? true : !!居中;
    var 上 = 槽位上限(上限)
    var 名单 = [], 见 = {}
    function 加(名) {
      var s = String(名 == null ? '' : 名).trim()
      if (!s || 见[s]) return
      见[s] = 1; 名单.push(s)
    }
    var 当 = String(当前 == null ? '' : 当前).trim()
    加(当)
    var 列 = Array.isArray(在场们) ? 在场们 : []
    for (var i = 0; i < 列.length; i++) 加(列[i])
    var 另N = Math.max(0, 名单.length - 上)
    var 用 = 名单.slice(0, 上)
    var 槽们 = []
    if (!用.length) return { 槽们: 槽们, 另N: 另N, 上限: 上 }
    /* 4~5 人时：前排整体缩到 0.84，后排（更左/更右）再缩到 0.58。
       数字与页面 CSS 的 --立绘高 系数对应；纯逻辑测试只断言「后排比前排小」。 */
    var 多人 = 用.length >= 4
    var 前缩 = 多人 ? 0.84 : 1
    var 后缩 = 0.58
    if (!居中开) {
      /* 用户 2026-10-19：作者不勾「自动居中」时，说话的人留在原位 ——
         按出场顺序自然排（左/中/右，4~5 人后排更左/更右），只做其它突出效果。 */
      var 位序 = 用.length >= 4 ? ['左', '中', '右', '更左', '更右'] : (用.length === 3 ? ['左', '中', '右'] : (用.length === 2 ? ['左', '右'] : ['中']))
      for (var q = 0; q < 用.length; q++) {
        var 排 = (q >= 3 && 用.length >= 4) ? '后' : '前'
        槽们.push({ 角色: 用[q], 位置: 位序[q] || '中', 当前: (用[q] === 当), 排: 排, 缩放: (排 === '后' ? 后缩 : 前缩) })
      }
      return { 槽们: 槽们, 另N: 另N, 上限: 上 }
    }
    if (用.length === 1) {
      槽们.push({ 角色: 用[0], 位置: '中', 当前: true, 排: '前', 缩放: 前缩 })
      return { 槽们: 槽们, 另N: 另N, 上限: 上 }
    }
    var 中位 = 当 ? 用.indexOf(当) : -1
    if (中位 < 0) 中位 = 0
    var 中心 = 用[中位]
    var 其余 = 用.slice(0, 中位).concat(用.slice(中位 + 1))
    槽们.push({ 角色: 中心, 位置: '中', 当前: true, 排: '前', 缩放: 前缩 })
    if (!多人) {
      var 先左 = true
      for (var k = 0; k < 其余.length; k++) {
        槽们.push({ 角色: 其余[k], 位置: (先左 ? '左' : '右'), 当前: false, 排: '前', 缩放: 前缩 })
        先左 = !先左
      }
      return { 槽们: 槽们, 另N: 另N, 上限: 上 }
    }
    /* 4~5 人：其余的人先填满前排的左 / 右，再多出来的进后排的更左 / 更右。 */
    var 前位 = ['左', '右'], 后位 = ['更左', '更右']
    var 前用 = 0, 后用 = 0
    for (var j = 0; j < 其余.length; j++) {
      if (前用 < 前位.length) {
        槽们.push({ 角色: 其余[j], 位置: 前位[前用++], 当前: false, 排: '前', 缩放: 前缩 })
      } else {
        槽们.push({ 角色: 其余[j], 位置: 后位[后用++ % 后位.length], 当前: false, 排: '后', 缩放: 后缩 })
      }
    }
    return { 槽们: 槽们, 另N: 另N, 上限: 上 }
  }

  /* ---------- G14 原位站位（2026-11-28） ----------
     默认不换位：角色第一次在本轮出现时领一个固定槽，之后换谁说话只换高亮。
     本轮名单只认真实演出：【在场】/【出场】里的实际在场者、非远程非玩家的【say】、
     【界面】立绘；被提名、回忆、电话/远程、旁白里的人不自动上台。
     作者显式位置（【界面】{"立绘":"角色","位置":"左|中|右"}）优先；
     作者勾选自动居中时按旧居中规则；关掉居中后回到稳定原位。
     退场只收自己的图，其余角色保持原位，不向中间补位。
     ------------------------------------------------------------------ */
  var 原位位序表 = {
    1: ['中'],
    2: ['左', '右'],
    3: ['左', '中', '右'],
    4: ['左', '中', '右', '更左'],
    5: ['左', '中', '右', '更左', '更右']
  }
  var 站位名表 = ['左', '中', '右', '更左', '更右']
  function 站位名(值) {
    var s = String(值 == null ? '' : 值).trim()
    var 别 = {
      '左前': '左', '前左': '左', left: '左',
      '右前': '右', '前右': '右', right: '右',
      '中间': '中', center: '中', centre: '中', middle: '中',
      '后左': '更左', '左后': '更左', '后右': '更右', '右后': '更右'
    }
    if (别[s]) return 别[s]
    return 站位名表.indexOf(s) >= 0 ? s : ''
  }
  function 站位位序(上限) { return 原位位序表[槽位上限(上限)].slice() }
  /* 站位表统一成 { 角色: 位置 }；数组 [{角色,位置}] / ["角色:左"] / 槽们 都认。
     位置必须在当前位序里；重复角色只留第一条。 */
  function 规整站位表(值, 上限, 指定位序) {
    var 位序 = (Array.isArray(指定位序) && 指定位序.length) ? 指定位序.slice() : 站位位序(上限)
    var 出 = {}, 见 = {}
    function 收(角, 位) {
      var 名 = String(角 == null ? '' : 角).trim()
      var 位2 = 站位名(位)
      if (!名 || 名.length > 32 || !位2 || 位序.indexOf(位2) < 0 || 见[名]) return
      见[名] = 1
      出[名] = 位2
    }
    if (Array.isArray(值)) {
      for (var i = 0; i < 值.length; i++) {
        var 项 = 值[i]
        if (!项) continue
        if (typeof 项 === 'string') {
          var m = /^(.{1,32})[:：](左|中|右|更左|更右|左前|右前|前左|前右|后左|后右|中间)$/.exec(项.trim())
          if (m) 收(m[1], m[2])
        } else if (typeof 项 === 'object') 收(项.角色 || 项.谁 || 项.名, 项.位置 || 项.位)
      }
    } else if (值 && typeof 值 === 'object') {
      var 键们 = Object.keys(值)
      for (var k = 0; k < 键们.length; k++) 收(键们[k], 值[键们[k]])
    }
    return 出
  }
  function 槽位映射(槽们) {
    var 出 = {}
    for (var i = 0; i < 槽们.length; i++) if (槽们[i] && 槽们[i].角色) 出[槽们[i].角色] = 槽们[i].位置
    return 出
  }
  function 名单分词(文) {
    return String(文 == null ? '' : 文).split(/[、,，;；/\s]+/).map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean)
  }
  /* 本轮实际出场名单（纯函数，不碰 DOM / 变量 / 存档）。
     输入：一条完整助手回复的原文；选项 { 远程, 玩家 }。
     规则：
       · 【在场】/【出场】是显式在场，整体替换上一份在场；可含没说话的人；
       · 【say】与【界面】立绘才是真实上台；被提名、回忆、电话/远程、旁白不算；
       · 玩家本人被 AI 代写台词时只记 玩家说话，不自动加玩家立绘；
       · 【界面】{"立绘":null} 清空舞台；位置字段单独记进 显式站位。 */
  function 本轮出场名单(文本, 选项) {
    选项 = (选项 && typeof 选项 === 'object') ? 选项 : {}
    var 远程表 = {}, 远程们 = []
    var 源远 = Array.isArray(选项.远程) ? 选项.远程 : []
    for (var r = 0; r < 源远.length; r++) {
      var 远 = String(源远[r] == null ? '' : 源远[r]).trim()
      if (远 && !远程表[远]) { 远程表[远] = 1; 远程们.push(远) }
    }
    var 玩家 = String(选项.玩家 == null ? '' : 选项.玩家).trim()
    var 玩家名 = {}
    if (玩家) 玩家名[玩家] = 1
    玩家名['你'] = 1
    玩家名['玩家'] = 1
    var 名单 = [], 见 = {}, 说话 = [], 见说 = {}
    var 显式站位 = {}, 玩家说话 = [], 玩家在场 = [], 远程说话 = []
    var 旁白 = 0, 正文 = 0, 回忆 = false
    function 加场(名) {
      var s = String(名 == null ? '' : 名).trim()
      if (!s || s.length > 32) return false
      if (远程表[s]) { if (远程说话.indexOf(s) < 0) 远程说话.push(s); return false }
      if (玩家名[s]) { if (玩家在场.indexOf(s) < 0) 玩家在场.push(s); return false }
      if (见[s]) return false
      见[s] = 1
      名单.push(s)
      return true
    }
    function 换场(名们) {
      var 列 = []
      for (var i = 0; i < 名们.length; i++) {
        var s = String(名们[i] == null ? '' : 名们[i]).trim()
        if (s && s.length <= 32 && 列.indexOf(s) < 0) 列.push(s)
      }
      if (!列.length) return
      名单 = []
      见 = {}
      for (var j = 0; j < 列.length; j++) 加场(列[j])
    }
    function 加说(名) {
      var s = String(名 == null ? '' : 名).trim()
      if (!s || s.length > 32) return false
      if (远程表[s]) { if (远程说话.indexOf(s) < 0) 远程说话.push(s); return false }
      if (玩家名[s]) { if (玩家说话.indexOf(s) < 0) 玩家说话.push(s); return false }
      if (见说[s]) return false
      见说[s] = 1
      说话.push(s)
      return 加场(s)
    }
    function 看界面(块) {
      if (!块 || typeof 块 !== 'object' || Array.isArray(块)) return
      if (Array.isArray(块.在场) && 块.在场.length) 换场(块.在场)
      if (块.立绘 === null) {
        名单 = []; 见 = {}; 显式站位 = {}
      } else if (块.立绘 !== undefined && 块.立绘 !== null && String(块.立绘).trim()) {
        var 角 = String(块.立绘).trim()
        加说(角)
        var 位 = 站位名(块.位置)
        if (位 && 见[角]) 显式站位[角] = 位
      }
      var 效 = (块.特效 && typeof 块.特效 === 'object' && !Array.isArray(块.特效)) ? 块.特效 : {}
      var 滤 = String(块.滤镜 == null ? '' : 块.滤镜) || String(效.滤镜 == null ? '' : 效.滤镜)
      if (滤 === '回忆' || 滤 === '怀旧' || 滤 === 'sepia') 回忆 = true
    }
    var 解 = 拆屏(String(文本 == null ? '' : 文本))
    var 屏们 = Array.isArray(解.屏们) ? 解.屏们 : []
    for (var i = 0; i < 屏们.length; i++) {
      var 屏 = 屏们[i] || {}
      看界面(屏.界面)
      var 行们 = 解析台词(String(屏.正文 || ''))
      for (var j = 0; j < 行们.length; j++) {
        var 行 = 行们[j]
        if (行.种 === '元' && 行.键 === '在场') { 换场(名单分词(行.文)); continue }
        if (行.种 === 'say') { 加说(行.who); continue }
        if (行.种 === '旁白') { 旁白++; continue }
        if (行.种 === '正文') 正文++
      }
    }
    if (解.尾块 && typeof 解.尾块 === 'object' && !Array.isArray(解.尾块)) 看界面(解.尾块)
    var 站位 = 规整站位表(显式站位, 5)
    Object.keys(站位).forEach(function (角) { if (见[角] !== 1) delete 站位[角] })
    return {
      名单: 名单, 在场: 名单.slice(), 说话: 说话,
      旁白: 旁白, 正文: 正文,
      远程: 远程们, 远程说话: 远程说话, 玩家说话: 玩家说话, 玩家在场: 玩家在场,
      显式站位: 站位, 回忆: 回忆,
      来源: { 屏: 屏们.length, say: 说话.length, 旁白: 旁白, 正文: 正文 },
      说明: 名单.length ? '' : '本轮没有可上台的实际出场者'
    }
  }
  /* 原位分槽（纯函数）：默认保留每个角色上一次的位置；新角色按本轮名单顺序领空位。
     选项：
       居中      作者勾选「自动居中」时 true（当前说话人优先占中，旧居中行为）；
       固定      false 时退回旧的非居中紧凑排法；
       显式站位  { 角色: 位置 }，作者/【界面】明确指定，优先级最高；
       玩家/远程 直接调用时用于过滤，避免把玩家或电话里的人排上台。
     输出 槽们 按左→中→右→更左→更右 排好；另N 是没画出的实际人数。 */
  function 分槽原位(名单, 旧站位, 当前, 上限, 选项) {
    选项 = (选项 && typeof 选项 === 'object') ? 选项 : {}
    var 上 = 槽位上限(上限)
    var 置中 = 选项.居中 === true
    var 位序 = 置中 ? (上 <= 1 ? ['中'] : (上 === 2 ? ['中', '左'] : 站位位序(上))) : 站位位序(上)
    var 当 = String(当前 == null ? '' : 当前).trim()
    var 玩家 = String(选项.玩家 == null ? '' : 选项.玩家).trim()
    var 远程表 = {}
    var 源远 = Array.isArray(选项.远程) ? 选项.远程 : []
    for (var r = 0; r < 源远.length; r++) {
      var 远 = String(源远[r] == null ? '' : 源远[r]).trim()
      if (远) 远程表[远] = 1
    }
    var 列 = [], 见 = {}
    function 加(名) {
      var s = String(名 == null ? '' : 名).trim()
      if (!s || s.length > 32 || 见[s] || 远程表[s]) return
      if (玩家 && (s === 玩家 || s === '你' || s === '玩家')) return
      见[s] = 1
      列.push(s)
    }
    var 源 = Array.isArray(名单) ? 名单 : []
    for (var i = 0; i < 源.length; i++) 加(源[i])
    if (当 && !见[当] && !远程表[当] && !(玩家 && (当 === 玩家 || 当 === '你' || 当 === '玩家'))) 加(当)
    var 用 = 列.slice(0, 上)
    if (当 && 列.indexOf(当) >= 上) {
      用 = 列.slice(0, Math.max(0, 上 - 1))
      用.push(当)
    }
    var 另N = Math.max(0, 列.length - 用.length)
    if (!用.length) return { 槽们: [], 另N: 另N, 上限: 上, 站位: {}, 模式: 置中 ? '居中' : '原位', 新进: [], 退场: [] }
    旧站位 = 规整站位表(旧站位, 上, 位序)
    var 显式 = 规整站位表(选项.显式站位, 5)
    if (选项.固定 === false) {
      var 分0 = 分槽(用, 当, 上, false)
      return {
        槽们: 分0.槽们, 另N: 另N, 上限: 上,
        站位: 槽位映射(分0.槽们), 模式: '固定',
        新进: 用.filter(function (角) { return !旧站位[角] }),
        退场: Object.keys(旧站位).filter(function (角) { return 分0.槽们.every(function (s) { return s.角色 !== 角 }) })
      }
    }
    var 占 = {}, 已 = {}
    function 放(角, 位) {
      if (!角 || !位 || 站位名表.indexOf(位) < 0 || 已[角] || 占[位]) return false
      占[位] = 角
      已[角] = 位
      return true
    }
    for (var e = 0; e < 用.length; e++) if (显式[用[e]]) 放(用[e], 显式[用[e]])
    if (置中) {
      if (当 && !已[当] && !占['中']) 放(当, '中')
    } else {
      for (var o = 0; o < 用.length; o++) if (!已[用[o]] && 旧站位[用[o]]) 放(用[o], 旧站位[用[o]])
    }
    var 空位 = 位序.filter(function (位) { return !占[位] })
    var 空位序 = 0
    for (var f = 0; f < 用.length; f++) {
      var 角 = 用[f]
      if (已[角]) continue
      while (空位序 < 空位.length && 占[空位[空位序]]) 空位序++
      if (空位序 >= 空位.length) break
      放(角, 空位[空位序++])
    }
    var 槽们 = []
    for (var p = 0; p < 站位名表.length; p++) {
      var 位 = 站位名表[p], 谁 = 占[位]
      if (!谁) continue
      var 后 = 位.indexOf('更') === 0
      槽们.push({
        角色: 谁, 位置: 位, 当前: 谁 === 当,
        排: 后 ? '后' : '前',
        缩放: (用.length >= 4 ? (后 ? 0.58 : 0.84) : 1)
      })
    }
    return {
      槽们: 槽们, 另N: 另N, 上限: 上,
      站位: 槽位映射(槽们), 模式: 置中 ? '居中' : '原位',
      新进: 用.filter(function (名) { return !旧站位[名] }),
      退场: Object.keys(旧站位).filter(function (名) { return !已[名] })
    }
  }

  /* ---------- 突出说话人：模板参数（数组）→ 四个开关 ----------
     值必须和 制作区.js 的 突出说话人选项 / index.html 的模板参数同一套：
       放大 = 当前说话人轻微放大（1.06）
       靠前 = 当前说话人下移 3px + 阴影 + 置顶（看着靠前，站位不变）
       变暗 = 其他人不透明度降到 0.7
       名字 = 对话框左上角的人名加粗 / 变色
     **未选就不生效**（空数组 = 四个都 false）。纯逻辑，页面与测试共用。
     ---------------------------------------------------------------------- */
  var 突出方式表 = ['居中', '放大', '靠前', '变暗', '名字']
  function 突出类(方式) {
    var 列 = Array.isArray(方式) ? 方式.map(function (x) { return String(x == null ? '' : x).trim() })
      : ((方式 === undefined || 方式 === null || 方式 === '') ? [] : [String(方式).trim()])
    var 出 = {}
    for (var i = 0; i < 突出方式表.length; i++) 出[突出方式表[i]] = 列.indexOf(突出方式表[i]) >= 0
    return 出
  }

  /* ---------- 一条流式时间线（append / replace 都认）：给测试与页面共用 ---------- */
  function 喂流(事件, 初始) {
    let 全文 = 初始 || '', 序号 = 0
    const 迹 = []
    for (const e of 事件) {
      if (e.operation === 'replace') 全文 = e.accumulated != null ? e.accumulated : 全文
      else 全文 = 全文 + (e.delta || '')
      序号++
      迹.push({ 序号: 序号, 长度: 全文.length, 全文: 全文 })
    }
    return { 全文: 全文, 迹: 迹 }
  }


  /* ============================================================
     存档（P0 系统层 · 纯逻辑，不碰 DOM / localStorage）
     ------------------------------------------------------------
     为什么放在引擎里：页面要「存得下、读得回、坏了不崩」，
     而槽位命名、包结构、缩略文案、自动存档时机这些规则，
     测试（Node）与浏览器必须用同一份 —— 所以只写这一份。
     页面只负责：抓现场 → 存新档() → localStorage.setItem；
     读的时候 localStorage.getItem → 读档包() → 把字段摆回页面。
     ============================================================ */
  var 存档版本 = 1
  /* 配额只有约 5MB，还和回看记录共用 —— 单档控制在 ~60KB：
     当前屏 + 前后各 6 屏 + 待播 20 屏 + 8k 流文。位置恢复够用，不会把别人的记录挤掉。 */
  var 存档上限 = { 单屏: 2000, 已读屏: 12, 队列: 20, 流文: 8000, 选项: 50, 已用: 200, 解锁: 500 }
  /* 前情随档：文件里带 AI 摘要、未摘要尾部、可得的完整历史。
     配额仍按 ~5MB 控制，单条截断、条数封顶，不另存第二份游戏进度。 */
  var 前情版本 = 1
  var 前情上限 = { 摘要: 3000, 原文: 100, 尾部: 60, 全部: 120, 单条: 1000 }
  function 深拷(v) {
    if (v === null || v === undefined) return null
    try { return JSON.parse(JSON.stringify(v)) } catch (e) { return null }
  }
  function 压文(s, 上限) {
    s = String(s == null ? "" : s)
    var 顶 = Number(上限) > 0 ? Number(上限) : 0
    if (顶 && s.length > 顶) return s.slice(0, 顶) + "…"
    return s
  }
  function 补零(n) { n = Number(n) || 0; return (n < 10 ? "0" : "") + n }
  function 时间文案(t) {
    var d = new Date(Number(t))
    if (!isFinite(d.getTime())) return ""
    return d.getFullYear() + "-" + 补零(d.getMonth() + 1) + "-" + 补零(d.getDate()) +
      " " + 补零(d.getHours()) + ":" + 补零(d.getMinutes())
  }
  /* 槽位只有这几种：自动 / 快速 / 1~6。别的写法（槽3、auto、quick）也认，
     认不出来就回 1 —— 不许出现「存进去了但读的时候找不到」的槽。 */
  function 规范槽(槽) {
    var s = String(槽 == null ? "" : 槽).trim()
    if (s === "自动" || s === "auto" || s === "AUTO" || s === "0") return "自动"
    if (s === "快速" || s === "quick" || s === "Q" || s === "q") return "快速"
    var m = /^(?:槽)?([1-6])$/.exec(s)
    if (m) return m[1]
    return "1"
  }
  function 存档槽名(工程, 槽) {
    var g = String(工程 == null ? "" : 工程).trim() || "galgame"
    return "gal存档:" + g + ":" + 规范槽(槽)
  }
  function 解锁键(工程) {
    var g = String(工程 == null ? "" : 工程).trim() || "galgame"
    return "gal解锁:" + g
  }
  function 已读键(工程) {
    var g = String(工程 == null ? "" : 工程).trim() || "galgame"
    return "gal已读:" + g
  }
  /* 把一屏演出文本压成一句「缩略」：去掉标签 / 舞台元数据 / 选项，
     只留玩家真正看到的字（存档列表里显示这一句）。 */
  function 缩略文本(文) {
    var 行们 = 解析台词(String(文 == null ? "" : 文))
    var 段 = []
    for (var i = 0; i < 行们.length; i++) {
      var 行 = 行们[i]
      if (行.种 === "元" || 行.种 === "选项") continue
      if (行.种 === "say" && 行.who) 段.push(行.who + "：" + 行.文)
      else 段.push(行.文)
    }
    var s = 段.join(" ").replace(/\s+/g, " ").trim()
    return s
  }
  function 截缩略(s, 上限) {
    s = String(s == null ? "" : s).replace(/\s+/g, " ").trim()
    var 顶 = Number(上限) > 0 ? Number(上限) : 40
    return s.length > 顶 ? s.slice(0, 顶) + "…" : s
  }
  function 净屏(屏) {
    if (!屏 || typeof 屏 !== "object" || Array.isArray(屏)) return null
    var 出 = { 正文: 压文(屏.正文, 存档上限.单屏), 界面: (屏.界面 === undefined ? null : 深拷(屏.界面)) }
    /* 回看 / 回滚：每屏的快照跟着屏走 —— 存档里也带着它（读档后历史照样能回看、能回滚） */
    var 快 = 取快照(屏)
    if (快) {
      var 净 = 净快照(快)
      if (净) 出.快照 = 净
    }
    return 出
  }
  function 净屏们(列, 上限) {
    var 出 = []
    if (!Array.isArray(列)) return 出
    var 起 = Math.max(0, 列.length - (Number(上限) || 列.length))
    for (var i = 起; i < 列.length; i++) {
      var s = 净屏(列[i])
      if (s) 出.push(s)
    }
    return 出
  }
  function 净前情条(列, 上限) {
    var 出 = []
    if (!Array.isArray(列)) return 出
    var 顶 = Number(上限) > 0 ? Number(上限) : 0
    var 起 = 顶 ? Math.max(0, 列.length - 顶) : 0
    for (var i = 起; i < 列.length && (!顶 || 出.length < 顶); i++) {
      var m = 列[i]
      if (!m || typeof m !== "object" || Array.isArray(m)) continue
      var 角 = (m.角色 === "user") ? "user" : "ai"
      var 话 = 压文(m.文, 前情上限.单条)
      if (!String(话).trim()) continue
      出.push({ 角色: 角, 文: 话 })
    }
    return 出
  }
  /* 前情快照只做清洗，不改写内容：摘要 / 原文 / 尾部 / 全部原文 / 覆盖位置。
     旧档没有这个字段时回 null，页面据此明确降级，绝不拿当前会话补。 */
  function 净前情(p) {
    if (!p || typeof p !== "object" || Array.isArray(p)) return null
    var 摘 = 压文(p.摘要, 前情上限.摘要)
    var 覆 = (p.覆盖 && typeof p.覆盖 === "object" && !Array.isArray(p.覆盖)) ? p.覆盖 : {}
    var 原 = 净前情条(p.原文, 前情上限.原文)
    var 尾 = 净前情条(p.尾部, 前情上限.尾部)
    var 全 = 净前情条(p.全部原文, 前情上限.全部)
    if (!全.length && (原.length || 尾.length)) 全 = 原.concat(尾).slice(-前情上限.全部)
    var 有摘 = !!String(摘).trim()
    var 已整 = Math.max(0, Math.floor(Number(覆.已整理条数 != null ? 覆.已整理条数 : p.已整理条数) || 0))
    return {
      版本: 前情版本,
      摘要: 摘,
      AI: !!p.AI && 有摘,
      来源: String(p.来源 == null ? "" : p.来源).trim() || (有摘 ? "本机摘要" : "档内历史"),
      降级: !!p.降级 || !有摘,
      降级原因: String(p.降级原因 == null ? "" : p.降级原因).trim(),
      已整理条数: 已整,
      覆盖: {
        已整理条数: 已整,
        条数: Math.max(0, Math.floor(Number(覆.条数) || 0)),
        屏数: Math.max(0, Math.floor(Number(覆.屏数) || 0)),
        位置: Math.max(0, Math.floor(Number(覆.位置) || 0))
      },
      原文: 原,
      尾部: 尾,
      全部原文: 全,
      更新于: Number(p.更新于) || 0,
      时点: Number(p.时点) || 0
    }
  }
  /* ---------------- 存档来源（T38 · 非 UI 段） ----------------
     档.来源 只收这五个字段，且只收明确有效的字符串：
       作品id / conversationId / characterId / 卡版本 / 声明指纹
     全都可以缺省：保存现场实际传了哪个才保留哪个，没传的继续缺省；
     旧档没有 来源 就保持没有，不迁移、不写回，也不从当前工程 /
     当前会话 / 当前声明里借值补齐。
     来源只用于「这是不是同一份作品身份」的提示，不参与读档包的
     版本 / 变量 / 对话完整检查；跨会话便携导入是否继续由页面明确选择，
     这里不自动拒绝，也不改原档。 */
  var 存档来源字段 = ['作品id', 'conversationId', 'characterId', '卡版本', '声明指纹']
  function 净存档来源(来源) {
    if (!来源 || typeof 来源 !== 'object' || Array.isArray(来源)) return null
    var 出 = {}, 有 = false
    for (var i = 0; i < 存档来源字段.length; i++) {
      var 键 = 存档来源字段[i]
      var 值 = 来源[键]
      if (typeof 值 !== 'string') continue
      值 = 值.trim()
      if (!值) continue
      出[键] = 值
      有 = true
    }
    return 有 ? 出 : null
  }
  /* 存新档：把「现场」整理成一个可 JSON、可校验的包。
     资料（页面给）：槽 / 工程 / 时间 / 标题 / 节点 / 节点标题 / 当前屏 / 变量 /
       状态栏 { 当前说话, 在场, 立绘心情, 站位, 当前立绘, 当前位置, 开 } /
       对话 { 已读屏, 读位置, 队列, 流文, 流条, 本轮id, 待播尾块, 本批选项, 已用选项 } /
       界面 { 背景路, 背景码?, 剧情CG?, 当前视频, 当前BGM } / 解锁 { CG, 音乐 } /
       来源 { 作品id?, conversationId?, characterId?, 卡版本?, 声明指纹? }。
       背景码/剧情CG 只在真有字段时保留；剧情CG 只认真布尔（false 也保留），
       旧存档缺这两个字段就继续缺失，页面据此走旧档识别。
       来源 同样只在实传有效字符串时保留；完全没给就继续缺省。
       时间 沿用原档.时间（读档再存 / 导入导出不改成当前时间）。
       所有字段都能缺省 —— 缺省按空处理，不抛错。 */
  function 存新档(资料) {
    var p = (资料 && typeof 资料 === "object" && !Array.isArray(资料)) ? 资料 : {}
    var 对 = (p.对话 && typeof p.对话 === "object" && !Array.isArray(p.对话)) ? p.对话 : {}
    /* 先把全部已读屏收进来，再以「当前位置」为中心留一段 ——
       只截最后 N 屏的话，玩家回看得很远时会把当前屏截掉（读档就回到错的屏）。 */
    var 全已读 = 净屏们(对.已读屏)
    if (!全已读.length) 全已读 = 净屏们(p.已读屏)
    var 队列 = 净屏们(对.队列, 存档上限.队列)
    if (!队列.length) 队列 = 净屏们(p.队列, 存档上限.队列)
    /* **存的时候叫 读位置，存进去叫 位置。** 读档包会再走一遍 存新档(o)，
       原来这里只认 读位置 → 从存档读回来的位置永远是「最后一屏」（多屏档必错位）。
       两个名字都认；这是 task-27 回看跳屏时抓到的。 */
    var 位置 = Number(
      对.读位置 != null ? 对.读位置
        : (对.位置 != null ? 对.位置
          : (p.读位置 != null ? p.读位置 : p.位置))
    )
    if (!isFinite(位置) || 位置 < 0) 位置 = Math.max(0, 全已读.length - 1)
    if (全已读.length) 位置 = Math.max(0, Math.min(全已读.length - 1, Math.floor(位置)))
    else 位置 = 0
    var 已读屏 = 全已读
    if (全已读.length > 存档上限.已读屏) {
      var 半 = Math.floor(存档上限.已读屏 / 2)
      var 起 = 位置 - 半
      if (起 < 0) 起 = 0
      if (起 > 全已读.length - 存档上限.已读屏) 起 = 全已读.length - 存档上限.已读屏
      已读屏 = 全已读.slice(起, 起 + 存档上限.已读屏)
      位置 = 位置 - 起
    }
    var 当前屏 = String(p.当前屏 != null ? p.当前屏 : (对.当前屏文 != null ? 对.当前屏文 : (已读屏[位置] ? 已读屏[位置].正文 : "")))
    var 节点标题 = String(p.节点标题 != null ? p.节点标题 : "").trim()
    var 缩略 = 截缩略(缩略文本(当前屏) || 节点标题 || p.标题 || "", 40) || "（还没有正文）"
    var 变量 = (p.变量 && typeof p.变量 === "object" && !Array.isArray(p.变量)) ? 深拷(p.变量) : {}
    if (!变量 || typeof 变量 !== "object") 变量 = {}
    var 栏源 = (p.状态栏 && typeof p.状态栏 === "object" && !Array.isArray(p.状态栏)) ? p.状态栏 : {}
    var 在场 = []
    var 源场 = Array.isArray(栏源.在场) ? 栏源.在场 : []
    for (var i = 0; i < 源场.length && 在场.length < 12; i++) {
      var 人 = String(源场[i] == null ? "" : 源场[i]).trim()
      if (人 && 在场.indexOf(人) < 0) 在场.push(人)
    }
    var 心情 = {}
    if (栏源.立绘心情 && typeof 栏源.立绘心情 === "object" && !Array.isArray(栏源.立绘心情)) {
      var 键们 = Object.keys(栏源.立绘心情)
      for (var k = 0; k < 键们.length && k < 12; k++) 心情[键们[k]] = String(栏源.立绘心情[键们[k]] == null ? "" : 栏源.立绘心情[键们[k]])
    }
    var 站位 = 规整站位表(栏源.站位, 5)
    var 本批选项 = []
    var 源选 = Array.isArray(对.本批选项) ? 对.本批选项 : (Array.isArray(p.本批选项) ? p.本批选项 : [])
    for (var q = 0; q < 源选.length && 本批选项.length < 存档上限.选项; q++) {
      var 选 = String(源选[q] == null ? "" : 源选[q])
      if (选 && 本批选项.indexOf(选) < 0) 本批选项.push(选)
    }
    var 已用 = {}
    var 源用 = (对.已用选项 && typeof 对.已用选项 === "object" && !Array.isArray(对.已用选项)) ? 对.已用选项
      : ((p.已用选项 && typeof p.已用选项 === "object" && !Array.isArray(p.已用选项)) ? p.已用选项 : {})
    var 用键 = Object.keys(源用)
    for (var u = 0; u < 用键.length && u < 存档上限.已用; u++) 已用[String(用键[u])] = true
    var 解锁源 = (p.解锁 && typeof p.解锁 === "object" && !Array.isArray(p.解锁)) ? p.解锁 : {}
    function 净名单(列) {
      var 出 = []
      var 源 = Array.isArray(列) ? 列 : []
      for (var z = 0; z < 源.length && 出.length < 存档上限.解锁; z++) {
        var v = String(源[z] == null ? "" : 源[z]).trim()
        if (v && 出.indexOf(v) < 0) 出.push(v)
      }
      return 出
    }
    var 界源 = (p.界面 && typeof p.界面 === "object" && !Array.isArray(p.界面)) ? p.界面 : {}
    var 来源 = 净存档来源(p.来源)
    var 时间 = Number(p.时间)
    if (!isFinite(时间) || 时间 <= 0) 时间 = Date.now()
    return {
      版本: 存档版本,
      槽: 规范槽(p.槽),
      工程: String(p.工程 == null ? "" : p.工程).trim() || "galgame",
      ...(来源 ? { 来源: 来源 } : {}),
      标题: String(p.标题 == null ? "" : p.标题).trim(),
      节点: String(p.节点 == null ? "" : p.节点).trim(),
      节点标题: 节点标题,
      时间: 时间,
      时间文案: 时间文案(时间),
      缩略: 缩略,
      前情: 净前情(p.前情),
      变量: 变量,
      状态栏: {
        开: 栏源.开 !== false,
        当前说话: String(栏源.当前说话 == null ? "" : 栏源.当前说话).trim(),
        在场: 在场,
        立绘心情: 心情,
        站位: 站位,
        当前立绘: String(栏源.当前立绘 == null ? "" : 栏源.当前立绘).trim(),
        当前位置: String(栏源.当前位置 == null ? "" : 栏源.当前位置).trim()
      },
      对话: {
        位置: 位置,
        屏数: 已读屏.length,
        已读屏: 已读屏,
        队列: 队列,
        当前屏文: 压文(当前屏, 存档上限.单屏),
        流文: 压文(对.流文 != null ? 对.流文 : (p.流文 != null ? p.流文 : ""), 存档上限.流文),
        流条: Math.max(0, Number(对.流条 != null ? 对.流条 : p.流条) || 0),
        本轮id: (对.本轮id != null ? 对.本轮id : p.本轮id) == null ? null : String(对.本轮id != null ? 对.本轮id : p.本轮id),
        待播尾块: ((对.待播尾块 !== undefined ? 对.待播尾块 : p.待播尾块) === undefined ? null : 深拷(对.待播尾块 !== undefined ? 对.待播尾块 : p.待播尾块)),
        本批选项: 本批选项,
        本轮正式候选: Array.isArray(对.本轮正式候选) ? 规整回复候选(对.本轮正式候选) : null,
        已用选项: 已用
      },
      界面: {
        背景路: String(界源.背景路 == null ? "" : 界源.背景路),
        ...自动背景净现场(界源),
        ...(/^#[BPC]\d+$/.test(界源.背景码) ? { 背景码: 界源.背景码 } : {}),
        ...(typeof 界源.剧情CG === "boolean" ? { 剧情CG: 界源.剧情CG } : {}),
        当前视频: (界源.当前视频 == null ? null : String(界源.当前视频)),
        当前BGM: String(界源.当前BGM == null ? "" : 界源.当前BGM),
        ...(是对象(界源.场景音频) ? { 场景音频: 净场景音频现场(界源.场景音频) } : {})
      },
      解锁: { CG: 净名单(解锁源.CG), 音乐: 净名单(解锁源.音乐), 结局: 净名单(解锁源.结局), 成就: 净名单(解锁源.成就) }
    }
  }
  /* 读档包：字符串 / 对象都收。任何坏数据都回 {ok:false, 原因}，绝不抛。 */
  function 读档包(输入) {
    var o = 输入
    if (typeof o === "string") {
      try { o = JSON.parse(o) } catch (e) { return { ok: false, 原因: "不是合法 JSON（存档坏了）" } }
    }
    if (!o || typeof o !== "object" || Array.isArray(o)) return { ok: false, 原因: "存档不是对象" }
    if (Number(o.版本) !== 存档版本) return { ok: false, 原因: "存档版本对不上（页面更新过）" }
    if (!o.变量 || typeof o.变量 !== "object" || Array.isArray(o.变量)) return { ok: false, 原因: "存档里没有变量快照" }
    if (!o.对话 || typeof o.对话 !== "object" || Array.isArray(o.对话)) return { ok: false, 原因: "存档里没有对话位置" }
    /* 来源 只随档清洗透传：缺字段保持缺省，不补当前工程 / 会话，也不改 时间。 */
    var 档 = 存新档(o)
    if (!档.时间文案) 档.时间文案 = 时间文案(档.时间)
    return { ok: true, 档: 档 }
  }
  /* 比对存档来源：纯提示，不读写 localStorage，也不做读档拦截。
     返回 {状态:'同源'|'需确认'|'作品不符', 原因: 中文短文}：
       · 两方作品id都有且不等 → 作品不符；
       · 缺作品 / 会话 / 角色 / 声明指纹，或会话、角色、声明指纹不同，
         或双方都给了卡版本且不同 → 需确认（原因按发现顺序合并）；
       · 只有作品id、会话、角色、声明指纹都两方齐全且一致才回同源；
         卡版本只在双方都提供时参与比较，缺省不算版本差异。
     不拿 工程 / 角色名 猜身份，也不读当前变量或当前声明往旧档里补证据。
     读档包 的版本 / 变量 / 对话检查仍在 读档包 自己里面，状态不替代数据完整检查。 */
  function 比对存档来源(档, 当前来源) {
    var 档源 = (档 && typeof 档 === 'object' && !Array.isArray(档)) ? 净存档来源(档.来源) : null
    var 现源 = 净存档来源(当前来源)
    if (!档源) return { 状态: '需确认', 原因: '存档没有来源信息，不能确认是否同一作品、会话和角色' }
    if (!现源) return { 状态: '需确认', 原因: '当前来源缺少可核对的字段' }
    var 档作 = 档源['作品id'] || '', 现作 = 现源['作品id'] || ''
    if (档作 && 现作 && 档作 !== 现作) return { 状态: '作品不符', 原因: '存档作品与当前作品不一致（作品id 不同）' }
    var 因 = []
    if (!档作 || !现作) 因.push('缺少作品id，不能确认是同一作品')
    var 档会 = 档源['conversationId'] || '', 现会 = 现源['conversationId'] || ''
    if (!档会 || !现会) 因.push('缺少会话id，不能确认是同一个会话')
    else if (档会 !== 现会) 因.push('存档会话与当前会话不一致，可能来自另一段对话')
    var 档角 = 档源['characterId'] || '', 现角 = 现源['characterId'] || ''
    if (!档角 || !现角) 因.push('缺少角色id，不能确认是同一个角色')
    else if (档角 !== 现角) 因.push('存档角色与当前角色不一致')
    var 档声 = 档源['声明指纹'] || '', 现声 = 现源['声明指纹'] || ''
    if (!档声 || !现声) 因.push('缺少声明指纹，不能确认卡声明一致')
    else if (档声 !== 现声) 因.push('声明指纹不一致，卡声明可能已更新')
    var 档版 = 档源['卡版本'] || '', 现版 = 现源['卡版本'] || ''
    var 版同 = !!(档版 && 现版 && 档版 === 现版)
    if (档版 && 现版 && 档版 !== 现版) 因.push('卡版本不一致，卡可能已更新')
    if (因.length) return { 状态: '需确认', 原因: 因.join('；') }
    return { 状态: '同源', 原因: 版同 ? '作品id、会话、角色、声明指纹与卡版本一致' : '作品id、会话、角色与声明指纹一致' }
  }
  /* 存档列表用的一行摘要（读坏了回 null，页面显示「空」）。 */
  function 存档摘要(输入) {
    var 包 = 读档包(输入)
    if (!包.ok) return null
    var d = 包.档
    return {
      槽: d.槽, 工程: d.工程, 时间: d.时间, 时间文案: d.时间文案,
      缩略: d.缩略, 节点: d.节点, 节点标题: d.节点标题,
      屏数: d.对话.屏数, 位置: d.对话.位置,
      姓名: String(d.变量["姓名"] == null ? "" : d.变量["姓名"]),
      变量数: Object.keys(d.变量 || {}).length,
      CG数: d.解锁.CG.length, 音乐数: d.解锁.音乐.length,
      结局数: d.解锁.结局.length, 成就数: d.解锁.成就.length
    }
  }
  /* 自动存档时机（纯逻辑，页面只照结果排任务）：
       · 开局 / 换节点：立刻存（这两个点最值得回看）
       · 一轮结束：离上次自动存档够久才存（别每轮都写 localStorage）
       · 点屏 / 打字中 / 设置变更：不存（半屏状态没有存的意义） */
  function 应自动存档(事件, 距上次毫秒, 选项) {
    var e = String(事件 == null ? "" : 事件).trim()
    if (e === "开局" || e === "换节点") return { 该存: true, 原因: e }
    if (e === "一轮结束") {
      var 最小 = (选项 && Number(选项.最小间隔) > 0) ? Number(选项.最小间隔) : 20000
      var 距 = Number(距上次毫秒)
      if (!isFinite(距)) 距 = Infinity
      return { 该存: 距 >= 最小, 原因: 距 >= 最小 ? e : "离上次自动存档太近（" + Math.max(0, Math.round(距 / 1000)) + " 秒）" }
    }
    return { 该存: false, 原因: "这个时机不自动存档" }
  }
  /* 已读屏指纹：同一句台词只记一次（跳过已读 / 回看统计用）。
     指纹只认玩家看到的字：标签、mood、【场景】都不参与。 */
  function 文指纹(文本) {
    /* 不带头像/说话人前缀：同一句台词，写在 <say> 里还是纯文本里，必须是同一个指纹。 */
    var 行们 = 解析台词(String(文本 == null ? "" : 文本))
    var 段 = []
    for (var i = 0; i < 行们.length; i++) {
      if (行们[i].种 === "元" || 行们[i].种 === "选项") continue
      段.push(行们[i].文)
    }
    var s = 段.join(" ").replace(/\s+/g, " ").trim()
    if (!s) s = String(文本 == null ? "" : 文本).replace(/\s+/g, " ").trim()
    var h = 5381
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
    return h.toString(16)
  }

  /* 沿作者工作台 sha256 文本实现。这里只识别确切旧变量键，旧标题不进发行图。 */
  var 旧事件状态键摘要 = (function () {
    function 右转(x, n) { return (x >>> n) | (x << (32 - n)) }
    function 串转utf8(s) {
      var 出 = [], i, c;
      s = String(s == null ? '' : s);
      for (i = 0; i < s.length; i++) {
        c = s.charCodeAt(i);
        if (c < 0x80) 出.push(c);
        else if (c < 0x800) { 出.push(0xc0 | (c >> 6), 0x80 | (c & 63)) }
        else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) {
          var cp = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(i + 1) - 0xdc00);
          出.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
          i++;
        } else { 出.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)) }
      }
      return 出;
    }
    var SHA_K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    function sha256文本(文) {
      var 字节 = 串转utf8(文), 位长 = 字节.length * 8, w = new Array(64);
      var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
      字节.push(0x80);
      while (字节.length % 64 !== 56) 字节.push(0);
      var 高 = Math.floor(位长 / 4294967296), 低 = 位长 >>> 0;
      字节.push((高 >>> 24) & 255, (高 >>> 16) & 255, (高 >>> 8) & 255, 高 & 255,
        (低 >>> 24) & 255, (低 >>> 16) & 255, (低 >>> 8) & 255, 低 & 255);
      for (var i = 0; i < 字节.length; i += 64) {
        var t;
        for (t = 0; t < 16; t++) w[t] = (字节[i + t * 4] << 24) | (字节[i + t * 4 + 1] << 16) | (字节[i + t * 4 + 2] << 8) | 字节[i + t * 4 + 3];
        for (t = 16; t < 64; t++) {
          var s0 = 右转(w[t - 15], 7) ^ 右转(w[t - 15], 18) ^ (w[t - 15] >>> 3);
          var s1 = 右转(w[t - 2], 17) ^ 右转(w[t - 2], 19) ^ (w[t - 2] >>> 10);
          w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }
        var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
        for (t = 0; t < 64; t++) {
          var S1 = 右转(e, 6) ^ 右转(e, 11) ^ 右转(e, 25);
          var ch = (e & f) ^ ((~e) & g);
          var t1 = (h + S1 + ch + SHA_K[t] + w[t]) | 0;
          var S0 = 右转(a, 2) ^ 右转(a, 13) ^ 右转(a, 22);
          var maj = (a & b) ^ (a & c) ^ (b & c);
          var t2 = (S0 + maj) | 0;
          h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
      }
      return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8) }).join('');
    }
    return sha256文本
  })()
  function 迁移旧事件状态键(变量, 图) {
    var 表 = 图?.旧事件状态键
    if (!表 || !变量 || typeof 变量 !== "object" || Array.isArray(变量)) return 变量
    var 新 = 变量
    for (var 旧名 of Object.keys(变量)) {
      if (!/^事件_.+_状态$/u.test(旧名)) continue
      var 摘要 = 旧事件状态键摘要(旧名)
      if (!Object.hasOwn(表, 摘要)) continue
      var 新名 = 表[摘要]
      if (!/^事件编号_[1-9][0-9]*_状态$/u.test(新名)) continue
      var 值 = 变量[旧名]
      if (新 === 变量) 新 = { ...变量 }
      if (!Object.hasOwn(新, 新名) && ["未发生", "进行中", "已完成", "已失败"].includes(值)) 新[新名] = 值
      delete 新[旧名]
    }
    return 新
  }

  function 是已读(表, 文本) {
    if (!表 || typeof 表 !== "object") return false
    return !!表[文指纹(文本)]
  }
  function 标已读(表, 文本) {
    var 新 = {}
    if (表 && typeof 表 === "object" && !Array.isArray(表)) {
      var 键们 = Object.keys(表)
      for (var i = 0; i < 键们.length; i++) 新[键们[i]] = 1
    }
    var 键 = 文指纹(文本)
    var 是新的 = !新[键]
    新[键] = 1
    return { 表: 新, 键: 键, 新: 是新的 }
  }
  function 已读表修剪(表, 上限) {
    var 顶 = Number(上限) > 0 ? Number(上限) : 3000
    var 键们 = (表 && typeof 表 === "object") ? Object.keys(表) : []
    if (键们.length <= 顶) return 表 || {}
    var 新 = {}
    for (var i = 键们.length - 顶; i < 键们.length; i++) 新[键们[i]] = 1
    return 新
  }

  /* ============================================================
     回看 / 回滚：每一屏的快照（纯逻辑，不碰 DOM）
     ------------------------------------------------------------
     页面每播一屏拍一张快照，挂在 屏.快照 上：
       { 时, 节点, 变量, 背景路, 背景码?, 剧情CG?, 当前视频, 当前BGM,
         当前说话, 在场, 立绘心情, 当前立绘, 当前位置, 选项, 选择 }
       背景码/剧情CG 同样只保留真实字段；剧情CG 只认真布尔（含 false），旧快照缺就缺。
     回看面板按这些快照画「哪一屏、谁说了什么、给了什么选项、几点」；
     回滚把这一屏的变量与舞台状态摆回去（背景 / BGM / 表情 / 变量）。
     快照跟着 已读屏 一起进存档（存新档 → 读档包），读档后回看与回滚照样有数据。
     ============================================================ */
  var 快照上限 = { 单屏: 1200, 选项: 30, 变量: 200 }
  function 快照名单(列, 上限) {
    var 出 = [], 源 = Array.isArray(列) ? 列 : []
    var 顶 = Number(上限) > 0 ? Number(上限) : 0
    for (var i = 0; i < 源.length && (!顶 || 出.length < 顶); i++) {
      var v = String(源[i] == null ? "" : 源[i]).trim()
      if (v && 出.indexOf(v) < 0) 出.push(v)
    }
    return 出
  }
  function 快照变量(v) {
    var 源 = (v && typeof v === "object" && !Array.isArray(v)) ? v : {}
    var 出 = {}, 键 = Object.keys(源)
    for (var i = 0; i < 键.length && i < 快照上限.变量; i++) {
      var k = String(键[i]), x = 源[k]
      if (x === null || typeof x === "number" || typeof x === "boolean" || typeof x === "string") 出[k] = x
      else 出[k] = 深拷(x)
    }
    return 出
  }
  function 自动背景净现场(原) {
    var 出 = {}
    if (typeof 原.季节 === 'string' && /^[春夏秋冬]$/.test(原.季节)) 出.季节 = 原.季节
    var 场 = 原.换景现场
    if (场 && typeof 场 === 'object' && !Array.isArray(场)) {
      出.换景现场 = { 地点ID: String(场.地点ID || ''), 时段: String(场.时段 || ''),
        天气: Array.isArray(场.天气) ? 场.天气.filter(function (值) { return typeof 值 === 'string' }).slice(0, 30) : [] }
      if (typeof 场.立绘照明规则ID === 'string' && 场.立绘照明规则ID) 出.换景现场.立绘照明规则ID = 场.立绘照明规则ID
    }
    return 出
  }
  function 净快照(快) {
    if (!快 || typeof 快 !== "object" || Array.isArray(快)) return null
    var 时 = Number(快.时)
    if (!isFinite(时) || 时 <= 0) 时 = Date.now()
    var 心 = (快.立绘心情 && typeof 快.立绘心情 === "object" && !Array.isArray(快.立绘心情)) ? 快.立绘心情 : {}
    var 心情 = {}, 键 = Object.keys(心)
    for (var i = 0; i < 键.length && i < 12; i++) 心情[String(键[i])] = String(心[键[i]] == null ? "" : 心[键[i]])
    return {
      时: 时,
      节点: String(快.节点 == null ? "" : 快.节点),
      变量: 快照变量(快.变量),
      背景路: String(快.背景路 == null ? "" : 快.背景路),
      ...自动背景净现场(快),
      ...(/^#[BPC]\d+$/.test(快.背景码) ? { 背景码: 快.背景码 } : {}),
      ...(typeof 快.剧情CG === "boolean" ? { 剧情CG: 快.剧情CG } : {}),
      当前视频: (快.当前视频 == null ? null : String(快.当前视频)),
      当前BGM: String(快.当前BGM == null ? "" : 快.当前BGM),
      ...(是对象(快.场景音频) ? { 场景音频: 净场景音频现场(快.场景音频) } : {}),
      当前说话: String(快.当前说话 == null ? "" : 快.当前说话).trim(),
      在场: 快照名单(快.在场, 12),
      立绘心情: 心情,
      ...(是对象(快.剧情服装) ? { 剧情服装: 净剧情服装(快.剧情服装) } : {}),
      站位: 规整站位表(快.站位, 5),
      当前立绘: String(快.当前立绘 == null ? "" : 快.当前立绘).trim(),
      当前位置: String(快.当前位置 == null ? "中" : 快.当前位置).trim() || "中",
      选项: 快照名单(快.选项, 快照上限.选项),
      选择: String(快.选择 == null ? "" : 快.选择).trim()
    }
  }
  function 净剧情服装(值) {
    var 出 = Object.create(null)
    if (!是对象(值)) return 出
    for (var [角色, 服装] of Object.entries(值).slice(0, 24)) {
      if (!角色 || 角色.length > 32 || ['__proto__', 'constructor', 'prototype'].includes(角色) ||
          typeof 服装 !== 'string' || !服装 || 服装.length > 32) continue
      出[角色] = 服装
    }
    return 出
  }
  /* 页面拍快照：资料里的 状态栏 与 顶层 字段两种写法都认 */
  function 屏快照(资料) {
    var p = (资料 && typeof 资料 === "object" && !Array.isArray(资料)) ? 资料 : {}
    var 栏 = (p.状态栏 && typeof p.状态栏 === "object" && !Array.isArray(p.状态栏)) ? p.状态栏 : p
    return 净快照({
      时: p.时, 节点: p.节点, 变量: p.变量,
      背景路: p.背景路, 季节: p.季节, 换景现场: p.换景现场,
      背景码: p.背景码 !== undefined ? p.背景码 : 栏.背景码,
      剧情CG: p.剧情CG !== undefined ? p.剧情CG : 栏.剧情CG,
      当前视频: p.当前视频, 当前BGM: p.当前BGM, 场景音频: p.场景音频,
      当前说话: 栏.当前说话, 在场: 栏.在场, 立绘心情: 栏.立绘心情,
      站位: 栏.站位, 剧情服装: 栏.剧情服装,
      当前立绘: 栏.当前立绘, 当前位置: 栏.当前位置,
      选项: p.选项, 选择: p.选择
    })
  }
  function 取快照(屏) {
    return (屏 && typeof 屏 === "object" && 屏.快照 && typeof 屏.快照 === "object" && !Array.isArray(屏.快照)) ? 屏.快照 : null
  }
  /* 返回新屏（不改原对象）：正文/界面 与存档同一套压缩口径，快照归一 */
  function 带快照(屏, 资料) {
    var 净 = 净屏(屏) || { 正文: "", 界面: null }
    var 快 = 资料 ? 屏快照(资料) : 取快照(屏)
    if (快) 净.快照 = 净快照(快)
    return 净
  }
  /* 回滚 N 屏：0 <= 目标 <= 总数-1（到顶就停在第一屏，不越界、不抛） */
  function 回滚目标(读位置, 步数, 总数) {
    var 总 = Math.max(0, Number(总数) || 0)
    if (!总) return 0
    var 位 = Math.floor(Number(读位置))
    if (!isFinite(位)) 位 = 0
    var 步 = Math.floor(Number(步数))
    if (!isFinite(步) || 步 === 0) 步 = 1
    return Math.max(0, Math.min(总 - 1, 位 - 步))
  }
  /* 历史超过上限：从最旧丢；**当前屏不许丢**（真丢了就夹回去并保持在上限内） */
  function 历史修剪(已读屏, 读位置, 上限) {
    var 列 = Array.isArray(已读屏) ? 已读屏.slice() : []
    var 顶 = Number(上限) > 0 ? Math.max(2, Math.floor(Number(上限))) : 300
    var 位 = Math.floor(Number(读位置))
    if (!isFinite(位)) 位 = 列.length - 1
    位 = Math.max(0, Math.min(列.length ? 列.length - 1 : 0, 位))
    var 丢 = Math.max(0, 列.length - 顶)
    if (丢 > 0) {
      if (位 < 丢) { 列 = 列.slice(位); 位 = 0 }
      else { 列 = 列.slice(丢); 位 -= 丢 }
      if (列.length > 顶) { 列 = 列.slice(0, 顶); 位 = Math.min(位, 列.length - 1) }
    }
    return { 已读屏: 列, 读位置: 位, 丢: 丢 }
  }
  /* 回看面板的一行一行：说话人 / 台词 / 旁白 / 选项（时间戳在快照上，按屏分组） */
  function 回看行(屏) {
    var 行们
    if (屏 && Array.isArray(屏.来信台词)) {
      行们 = []
      for (var m = 0; m < 屏.来信台词.length; m++) {
        var 来 = 屏.来信台词[m]
        if (!来 || (来.种 !== "say" && 来.种 !== "narrate")) continue
        var 来文 = String(来.文 == null ? "" : 来.文).trim()
        if (!来文) continue
        行们.push({ 种: 来.种 === "say" ? "say" : "旁白", who: 来.who, mood: 来.mood, 文: 来文, 玩家代言: 来.玩家代言 === true })
      }
    } else {
      var 源文 = 屏 ? String(屏.正文 || "") : ""
      if (typeof 清正式回复正文 === "function") 源文 = 清正式回复正文(源文)
      行们 = 解析台词(源文)
    }
    var 出 = []
    for (var i = 0; i < 行们.length; i++) {
      var 行 = 行们[i]
      if (行.种 === "元") continue
      if (行.种 === "say") 出.push({ 种: "say", 谁: String(行.who || ""), 文: String(行.文 || ""), 心情: String(行.mood || ""), 玩家代言: 行.玩家代言 === true })
      else if (行.种 === "选项") 出.push({ 种: "选项", 谁: "", 文: String(行.文 || ""), 心情: "" })
      else 出.push({ 种: 行.种, 谁: "", 文: String(行.文 || ""), 心情: "" })
    }
    var 快 = 取快照(屏)
    var 选 = (快 && Array.isArray(快.选项)) ? 快.选项 : []
    for (var k = 0; k < 选.length; k++) {
      var 文 = String(选[k] == null ? "" : 选[k]).trim()
      if (!文) continue
      if (出.some(function (x) { return x.种 === "选项" && x.文 === 文 })) continue
      出.push({ 种: "选项", 谁: "", 文: 文, 心情: "" })
    }
    return 出
  }

  /* ============================================================
     收集（P25 task-29 · 2026-10-19）：CG 画廊 / 音乐鉴赏 / 结局 / 成就
     ------------------------------------------------------------
     **解锁记录只存在本机（localStorage，键带工程名），读档只合并不回退。**
     存档里也带一份（存新档 的 解锁 字段，供「存档里已有已解锁 CG 就复用」），
     但读档时必须 合并收集(当前, 存档) —— 读了旧档把 CG 变回问号是玩家最恨的回退。

     这里全是纯逻辑：页面把「清单 / 制作参数 / 图 / 变量 / 存档数 / 已读屏数」
     交进来，拿回列表和判定结果；不碰 DOM，也不碰 localStorage。
     ============================================================ */
  var 收集类别 = ["CG", "音乐", "结局", "成就"]
  var 收集上限 = 300
  function 收集空表() { return { CG: [], 音乐: [], 结局: [], 成就: [] } }
  function 收集名(v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim() }
  function 收集名单(列, 顶) {
    var 出 = [], 源 = Array.isArray(列) ? 列 : []
    var 限 = Number(顶) > 0 ? Math.floor(Number(顶)) : 收集上限
    for (var i = 0; i < 源.length && 出.length < 限; i++) {
      var v = 收集名(源[i])
      if (v && 出.indexOf(v) < 0) 出.push(v)
    }
    return 出
  }
  /* 老数据只有 { CG, 音乐 }；新数据多 结局 / 成就。缺的键一律按空表补齐。 */
  function 收集表(原) {
    var o = (原 && typeof 原 === "object" && !Array.isArray(原)) ? 原 : {}
    var 出 = 收集空表()
    for (var i = 0; i < 收集类别.length; i++) {
      var k = 收集类别[i]
      出[k] = 收集名单(o[k])
    }
    return 出
  }
  function 收集键名(类别, 名) {
    if (收集类别.indexOf(String(类别)) < 0) return ""
    return 收集名(名)
  }
  function 收集有(表, 类别, 键) {
    var k = 收集键名(类别, 键)
    if (!k) return false
    return 收集表(表)[类别].indexOf(k) >= 0
  }
  /* 记一条：去重，返回新表（不改入参）。页面按 新 决定是否弹提示 / 存盘。
     作者在 节点.目标[].奖励.CG 声明的 CG 只能由 结算目标回合 取证后放行；
     页面显示 / AI【界面】直接调 记收集 时若没有回执，返回 新:false 与 拒:true。 */
  function 记收集(表, 类别, 键, 跳过目标守卫) {
    var t = 收集表(表), k = 收集键名(类别, 键)
    if (!k) return { 表: t, 键: "", 新: false }
    if (t[类别].indexOf(k) >= 0) return { 表: t, 键: k, 新: false }
    if (!跳过目标守卫 && 根.引擎 && typeof 根.引擎.目标CG可收 === 'function') {
      try { if (!根.引擎.目标CG可收(类别, k)) return { 表: t, 键: k, 新: false, 拒: true } } catch (e) { }
    }
    t[类别].push(k)
    return { 表: t, 键: k, 新: true }
  }
  /* 并集：甲在前、乙补缺。读档 / 扫描存档都走它 —— 只变多，绝不删。 */
  function 合并收集(甲, 乙) {
    var a = 收集表(甲), b = 收集表(乙), 出 = 收集空表()
    for (var i = 0; i < 收集类别.length; i++) 出[收集类别[i]] = 收集名单(a[收集类别[i]].concat(b[收集类别[i]]))
    return 出
  }
  function 收集计数(表, 总表) {
    var t = 收集表(表), 总 = 收集表(总表), 出 = {}
    var 已合 = 0, 总合 = 0
    for (var i = 0; i < 收集类别.length; i++) {
      var k = 收集类别[i], 已 = t[k].length
      /* 记录里有、总表没有的也算进分母：不许显示 4/3 这种 */
      var 全 = Math.max(总[k].length, 已)
      出[k] = { 已: 已, 总: 全 }
      已合 += 已
      总合 += 全
    }
    出.合计 = { 已: 已合, 总: 总合 }
    return 出
  }
  /* CG 总表：manifest 的 cg 格是「名 → 路」；记录里有、清单里没有的键也列出来
     （作者删过素材 / 换过 manifest，不能让玩家已解锁的记录消失）。 */
  function CG收集表(清单, 表) {
    var t = 收集表(表)
    var 源 = (清单 && 清单.cg && typeof 清单.cg === "object" && !Array.isArray(清单.cg)) ? 清单.cg : {}
    var 出 = [], 见 = {}
    var 键们 = Object.keys(源)
    for (var i = 0; i < 键们.length; i++) {
      var 名 = 收集名(键们[i])
      if (!名 || 见[名]) continue
      见[名] = 1
      出.push({ 键: 名, 名: 名, 路: 素材值路(源[键们[i]]) || "", 已解锁: t.CG.indexOf(名) >= 0 })
    }
    for (var j = 0; j < t.CG.length; j++) {
      var 余 = t.CG[j]
      if (见[余]) continue
      见[余] = 1
      出.push({ 键: 余, 名: 余, 路: "", 已解锁: true })
    }
    return 出
  }
  function 音乐频道名(频道) {
    var s = 收集名(频道), 低 = s.toLowerCase()
    if (低 === "ambient" || 低 === "amb" || s === "环境音") return "ambient"
    if (低 === "bgm" || 低 === "music" || s === "音乐" || s === "背景音乐" || !s) return "bgm"
    return ""
  }
  function 音乐条目(值, 名, 频道) {
    var 标 = 收集名(名), 题 = 标, 作 = "", 路 = ""
    if (值 && typeof 值 === "object" && !Array.isArray(值)) {
      路 = 素材值路(值) || ""
      题 = 收集名(值.标题 != null ? 值.标题 : (值.名 != null ? 值.名 : 值.title)) || 标
      var 作原 = 值.作者 != null ? 值.作者 : (值.author != null ? 值.author : (值.作曲 != null ? 值.作曲 : 值.演唱))
      作 = 收集名(作原)
    } else 路 = 素材值路(值) || ""
    return { 键: 频道 + ":" + 标, 名: 标, 频道: 频道, 标题: 题 || 标, 作者: 作, 路: 路 }
  }
  /* 音乐总表：manifest.audio 的 bgm / ambient + 制作.json 的音乐清单（可选）。
     音效 / 语音不是曲目，不收。记录里有、清单独没有的照样列出来。 */
  function 音乐收集表(清单, 制, 表) {
    var t = 收集表(表), 出 = [], 见 = {}
    function 加(频道, 名, 值) {
      var 频 = 音乐频道名(频道), 标 = 收集名(名)
      if (!频 || !标) return
      var 键 = 频 + ":" + 标
      if (见[键]) return
      见[键] = 1
      var 条 = 音乐条目(值, 标, 频)
      条.已解锁 = t.音乐.indexOf(键) >= 0 || t.音乐.indexOf(标) >= 0
      出.push(条)
    }
    var 音频 = (清单 && 清单.audio && typeof 清单.audio === "object" && !Array.isArray(清单.audio)) ? 清单.audio : {}
    var 频们 = Object.keys(音频)
    for (var i = 0; i < 频们.length; i++) {
      var 箱 = 音频[频们[i]]
      if (!箱 || typeof 箱 !== "object" || Array.isArray(箱)) continue
      var 名们 = Object.keys(箱)
      for (var j = 0; j < 名们.length; j++) 加(频们[i], 名们[j], 箱[名们[j]])
    }
    /* 制作.json 的音乐清单（可选）：数组（字符串 / { 名, 标题, 作者, 频道 }）或 { 频道: { 名: … } } */
    var 制表 = (制 && typeof 制 === "object" && !Array.isArray(制)) ? 制 : {}
    var 参 = (制表.参数 && typeof 制表.参数 === "object") ? 制表.参数 : {}
    var 源们 = [制表.音乐清单, 制表.音乐, 参.音乐清单, 参.音乐]
    for (var q = 0; q < 源们.length; q++) {
      var 源 = 源们[q]
      if (!源) continue
      if (Array.isArray(源)) {
        for (var z = 0; z < 源.length; z++) {
          var 项 = 源[z]
          if (typeof 项 === "string") { 加("bgm", 项, ""); continue }
          if (!项 || typeof 项 !== "object") continue
          var 题名 = 项.名 != null ? 项.名 : (项.名称 != null ? 项.名称 : (项.id != null ? 项.id : 项.标题))
          加(项.频道 || 项.track || 项.轨 || "bgm", 题名, 项)
        }
      } else if (typeof 源 === "object") {
        var 频2 = Object.keys(源)
        for (var w = 0; w < 频2.length; w++) {
          var 箱2 = 源[频2[w]]
          if (!箱2 || typeof 箱2 !== "object" || Array.isArray(箱2)) continue
          var 名2 = Object.keys(箱2)
          for (var e = 0; e < 名2.length; e++) 加(频2[w], 名2[e], 箱2[名2[e]])
        }
      }
    }
    for (var r = 0; r < t.音乐.length; r++) {
      var 键2 = t.音乐[r]
      var 冒 = 键2.indexOf(":")
      var 频3 = 冒 > 0 ? 键2.slice(0, 冒) : "bgm"
      var 标3 = 冒 > 0 ? 键2.slice(冒 + 1) : 键2
      var 频4 = 音乐频道名(频3) || "bgm"
      var 合键 = 频4 + ":" + 标3
      if (见[合键]) continue
      见[合键] = 1
      出.push({ 键: 合键, 名: 标3, 频道: 频4, 标题: 标3, 作者: "", 路: "", 已解锁: true })
    }
    return 出
  }
  function 是结局类型(v) {
    var s = 收集名(v)
    return s.indexOf("结局") >= 0 || /^(end|ending)$/i.test(s)
  }
  function 结局键(节点) {
    if (节点 == null) return ""
    if (typeof 节点 === "string") return 收集名(节点)
    return 收集名(节点.id != null ? 节点.id : (节点.节点 != null ? 节点.节点 : 节点.键))
  }
  /* 变量里已经写下的结局（老卡的「已解锁结局」/ 字符串 / 数组 / 对象三种都认） */
  function 结局名单(变量, 图) {
    var v = (变量 && typeof 变量 === "object" && !Array.isArray(变量)) ? 变量 : {}
    var 源 = []
    var 键们 = ["已解锁结局", "结局", "已达成结局", "通关结局"]
    for (var i = 0; i < 键们.length; i++) {
      var x = v[键们[i]]
      if (Array.isArray(x)) 源 = 源.concat(x)
      else if (typeof x === "string") 源 = 源.concat(x.split(/[,，、;；\s]+/))
      else if (x && typeof x === "object") {
        var 键2 = Object.keys(x)
        for (var j = 0; j < 键2.length; j++) if (x[键2[j]]) 源.push(键2[j])
      }
    }
    if (图?.事件信号编号表) {
      try {
        var 账 = JSON.parse(v._事件信号运行 || '{}')
        for (var n of (图.节点 || [])) {
          if (!n || !是结局类型(n.类型)) continue
          var 号 = 图.事件信号编号表[n.id]
          if (账.结局?.[n.id] === 号 && Number.isSafeInteger(号) && 账.完成?.[号] > 0) {
            源.push(结局键(n))
          }
        }
      } catch (_) {}
    }
    return 收集名单(源)
  }
  /* 结局总表：导图里「类型含结局」的节点；记录 / 变量里有、图上没有的也列出来。 */
  function 结局收集表(图, 变量, 表) {
    var t = 收集表(表), 出 = [], 见 = {}
    var 已达成 = 收集名单(t.结局.concat(结局名单(变量, 图)))
    var 节们 = (图 && Array.isArray(图.节点)) ? 图.节点 : []
    for (var i = 0; i < 节们.length; i++) {
      var n = 节们[i]
      if (!n || !是结局类型(n.类型)) continue
      var 键 = 结局键(n)
      if (!键 || 见[键]) continue
      见[键] = 1
      出.push({ 键: 键, 名: 收集名(n.标题) || 键, 节点: 键, 已解锁: 已达成.indexOf(键) >= 0 })
    }
    var 余 = 已达成
    for (var j = 0; j < 余.length; j++) {
      if (见[余[j]]) continue
      见[余[j]] = 1
      出.push({ 键: 余[j], 名: 余[j], 节点: 余[j], 已解锁: true })
    }
    return 出
  }
  /* 当前节点是不是结局：是就回 { 键, 名, 节点 }，不是回 null。 */
  function 当前结局(图, 节点id) {
    /* 页面按节点铺景时会先调这里再换背景/解锁 CG：先登记作者目标里的受控 CG。 */
    if (图 && 根.引擎 && typeof 根.引擎.登记目标声明 === 'function') {
      try { 根.引擎.登记目标声明(图, null) } catch (e) { }
    }
    var 键 = 收集名(节点id)
    if (!键 || !图 || !Array.isArray(图.节点)) return null
    for (var i = 0; i < 图.节点.length; i++) {
      var n = 图.节点[i]
      if (n && 结局键(n) === 键 && 是结局类型(n.类型)) return { 键: 键, 名: 收集名(n.标题) || 键, 节点: n }
    }
    return null
  }
  /* 把三类总表一次算好（页面 / 测试同款口径） */
  function 收集总表(图, 清单, 制, 表) {
    var t = 收集表(表)
    var cg = CG收集表(清单, t), 乐 = 音乐收集表(清单, 制, t), 结 = 结局收集表(图, {}, t)
    function 键们(列) { var 出 = []; for (var i = 0; i < 列.length; i++) 出.push(列[i].键); return 出 }
    return { CG: 键们(cg), 音乐: 键们(乐), 结局: 键们(结), 条目: { CG: cg, 音乐: 乐, 结局: 结 } }
  }
  /* ============================================================
     成就（规则写死，5~8 个）：首次存档 / 读满十屏 / 关系 60 /
     画廊初开 / 音乐收藏 / 初见结局 / 结局全通。
     判定只看状态（纯函数）：页面把存档数、已读屏数、变量、收集表交进来。
     ============================================================ */
  var 成就表 = [
    { 键: "ach_first_save", 名: "第一次存档", 说明: "在这台机器上存下第一份进度" },
    { 键: "ach_ten_screens", 名: "读满十屏", 说明: "一局里看过 10 屏正文" },
    { 键: "ach_rel60", 名: "关系升温", 说明: "任一人物关系达到 60" },
    { 键: "ach_first_cg", 名: "画廊初开", 说明: "解锁第一张 CG" },
    { 键: "ach_music3", 名: "音乐收藏", 说明: "听过 3 首 BGM / 环境音（总数不足 3 首时按总数）" },
    { 键: "ach_first_ending", 名: "初见结局", 说明: "抵达任意一个结局" },
    { 键: "ach_all_endings", 名: "结局全通", 说明: "把这张卡的结局全部走完" }
  ]
  function 关系键值表(变量, 关系们) {
    var 名们 = []
    if (Array.isArray(关系们)) {
      for (var i = 0; i < 关系们.length; i++) {
        var r = 关系们[i]
        var k = (typeof r === "string") ? r : (r && (r.变量 || r.名))
        if (k) 名们.push(String(k))
      }
    }
    if (!名们.length && 变量 && typeof 变量 === "object") {
      var 键们 = Object.keys(变量)
      for (var j = 0; j < 键们.length; j++) if (/^(关系_|好感度_)/.test(键们[j])) 名们.push(键们[j])
    }
    var 表 = {}
    for (var q = 0; q < 名们.length; q++) {
      var k = 名们[q]
      if (/^(好感_|亲密度_|心墙_)/.test(k)) continue
      var m = k
      if (/^关系_/.test(k)) {
        var f = k.replace(/^关系_/, "好感度_")
        var fv = 变量 ? 变量[f] : NaN
        if ((typeof fv === "number" && isFinite(fv)) || (typeof fv === "string" && fv.trim() !== "" && isFinite(Number(fv)))) m = f
      }
      var n = Number(变量 ? 变量[m] : NaN)
      if (isFinite(n)) 表[m] = n
    }
    return 表
  }
  function 关系最高(变量, 关系们) {
    var 表 = 关系键值表(变量, 关系们), 键们 = Object.keys(表), 顶 = 0
    for (var i = 0; i < 键们.length; i++) if (表[键们[i]] > 顶) 顶 = 表[键们[i]]
    return 顶
  }
  function 关系达成升温(变量, 关系们, 初始变量) {
    var 现表 = 关系键值表(变量, 关系们), 键们 = Object.keys(现表)
    if (!初始变量 || typeof 初始变量 !== "object") {
      for (var j = 0; j < 键们.length; j++) if (现表[键们[j]] >= 60) return true
      return false
    }
    var 初表 = 关系键值表(初始变量, 关系们)
    for (var i = 0; i < 键们.length; i++) {
      var k = 键们[i], v = 现表[k]
      if (v < 60) continue
      var b = Object.prototype.hasOwnProperty.call(初表, k) ? 初表[k] : 0
      /* 若角色初始好感就已 >= 60（例如亲妹妹/青梅），须较开局初值实际正向提升才算「关系升温」 */
      if (b < 60 || v > b) return true
    }
    return false
  }
  function 成就状态(状态) {
    var s = (状态 && typeof 状态 === "object" && !Array.isArray(状态)) ? 状态 : {}
    var t = 收集表(s.收集)
    var 存 = Math.max(0, Math.floor(Number(s.存档数) || 0))
    var 屏 = Math.max(0, Math.floor(Number(s.已读屏数) || 0))
    var 音总 = Math.max(0, Math.floor(Number(s.音乐总数) || 0))
    var 结总 = Math.max(0, Math.floor(Number(s.结局总数) || 0))
    var 关系 = 关系最高(s.变量, s.关系们)
    var 音线 = 音总 > 0 ? Math.min(3, 音总) : 3
    var 严格门 = s.严格入局门控 === true
    var 升温达标 = 关系达成升温(s.变量, s.关系们, s.初始变量)
    var 关系成就 = 严格门
      ? (s.已入局 === true && 升温达标 && (屏 >= 1 || (!!s.初始变量 && 升温达标)))
      : (s.已入局 === false ? false : 升温达标)
    var 达成 = {
      ach_first_save: 存 >= 1,
      ach_ten_screens: 严格门 ? (s.已入局 === true && 屏 >= 10) : (屏 >= 10),
      ach_rel60: 关系成就,
      ach_first_cg: t.CG.length >= 1,
      ach_music3: t.音乐.length >= 音线,
      ach_first_ending: t.结局.length >= 1,
      ach_all_endings: 结总 > 0 && t.结局.length >= 结总
    }
    var 全部 = [], 新 = [], 已 = 0
    for (var i = 0; i < 成就表.length; i++) {
      var a = 成就表[i]
      var 已解锁 = t.成就.indexOf(a.键) >= 0
      var 刚解锁 = !!达成[a.键] && !已解锁
      if (已解锁) 已++
      全部.push({ 键: a.键, 名: a.名, 说明: a.说明, 达成: !!达成[a.键], 已解锁: 已解锁, 新: 刚解锁 })
      if (刚解锁) 新.push(a.键)
    }
    return { 新: 新, 全部: 全部, 已解锁: 已, 总: 成就表.length, 关系最高: 关系 }
  }
  function 成就名(键) {
    var k = 收集名(键)
    for (var i = 0; i < 成就表.length; i++) if (成就表[i].键 === k) return 成就表[i].名
    return k
  }

  /* ============================================================
     演出增强（P25 task-28）：转场 / 特效 / 镜头 / 文本标记（纯逻辑）
     ------------------------------------------------------------
     页面要的东西（转场类型与时长、粒子种类与强度、滤镜、震动、镜头、
     设置开关）都在这里判定 —— Node 测试与真浏览器吃同一份规则。
     【界面】支持的字段（场景配置）：
       特效: { 粒子: "雨"|"雪"|"樱花", 强度: 0~1, 滤镜: "黑白"|"回忆" }
       粒子 / 强度 / 滤镜：三个键的简写
       转场: "淡入淡出"|"黑屏"|"闪白"|"无"
       镜头: true | { 缩放, 平移X, 平移Y } | false
       震动: true | 0~1
     文本标记：[[shake]] / [[shake:0.8]] / [[闪白]]
     ============================================================ */
  var 粒子表 = ['雨', '雪', '樱花']
  var 滤镜表 = ['黑白', '回忆']
  var 转场表 = ['淡入淡出', '黑屏', '闪白']
  var 转场时长表 = [0.15, 0.3, 0.5, 0.8, 1.2]
  var 演出标记式 = /\[\[\s*(shake|震动|闪白|flash)\s*(?:[:：]\s*([0-9.]+))?\s*\]\]/gi
  function 夹数(v, 小, 大, 缺) {
    var n = Number(v)
    if (!isFinite(n)) n = 缺
    return Math.max(小, Math.min(大, n))
  }
  function 规范粒子(v) {
    var s = String(v == null ? '' : v).trim()
    if (s === '雨' || s === 'rain') return '雨'
    if (s === '雪' || s === 'snow') return '雪'
    if (s === '樱花' || s === '樱' || s === 'sakura') return '樱花'
    return ''
  }
  function 规范滤镜(v) {
    var s = String(v == null ? '' : v).trim()
    if (s === '黑白' || s === '灰度' || s === 'mono') return '黑白'
    if (s === '回忆' || s === '怀旧' || s === 'sepia') return '回忆'
    return ''
  }
  function 规范转场(v) {
    var s = String(v == null ? '' : v).trim()
    if (s === '淡入淡出' || s === '淡化' || s === 'fade') return '淡入淡出'
    if (s === '黑屏' || s === 'black') return '黑屏'
    if (s === '闪白' || s === 'flash') return '闪白'
    return ''
  }
  function 解析演出标记(文本) {
    var s = String(文本 == null ? '' : 文本)
    var 震 = 0, 白 = false, 有 = false
    s = s.replace(演出标记式, function (m, 名, 强) {
      有 = true
      if (/shake|震动/i.test(String(名))) {
        var n = (强 === undefined || String(强).trim() === '') ? 0.6 : 夹数(强, 0.1, 1, 0.6)
        if (n > 震) 震 = n
      } else 白 = true
      return ''
    })
    if (有) s = s.replace(/[ \t]{2,}/g, ' ').trim()
    return { 文本: s, 震动: Math.round(震 * 100) / 100, 闪白: 白, 有: 有 }
  }
  function 特效开关(设置) {
    var s = (设置 && typeof 设置 === 'object' && !Array.isArray(设置)) ? 设置 : {}
    return {
      呼吸: s.呼吸 !== false,
      转场: s.转场 !== false,
      粒子: s.粒子 === true
    }
  }
  function 转场时长(设置) {
    var s = (设置 && typeof 设置 === 'object') ? 设置 : {}
    var 原 = Number(s.转场时长)
    if (!isFinite(原)) 原 = 0.3
    var 最 = 0.3, 差 = Infinity
    for (var i = 0; i < 转场时长表.length; i++) {
      var d = Math.abs(转场时长表[i] - 原)
      if (d < 差) { 差 = d; 最 = 转场时长表[i] }
    }
    return 最
  }
  function 特效块(块) {
    var b = (块 && typeof 块 === 'object' && !Array.isArray(块)) ? 块 : {}
    var 特 = (b.特效 && typeof b.特效 === 'object' && !Array.isArray(b.特效)) ? b.特效 : {}
    function 取(k) { return 特[k] !== undefined ? 特[k] : b[k] }
    var 粒子 = 规范粒子(取('粒子'))
    var 强度 = Math.round(夹数(取('强度'), 0, 1, 0.6) * 100) / 100
    var 滤镜 = 规范滤镜(取('滤镜'))
    var 转场原 = 取('转场')
    var 转场 = 规范转场(转场原)
    var 转场关 = (转场原 === false || 转场原 === '无' || 转场原 === '关' || 转场原 === 'off')
    var 震 = 取('震动')
    var 震动 = 0
    if (震 === true) 震动 = 0.6
    else if (typeof 震 === 'number' && isFinite(震) && 震 > 0) 震动 = Math.round(夹数(震, 0.1, 1, 0.6) * 100) / 100
    var 镜 = 取('镜头')
    var 镜头 = null
    if (镜 === true) 镜头 = { 缩放: 1.06, 平移X: 0, 平移Y: 0 }
    else if (typeof 镜 === 'number' && isFinite(镜) && 镜 > 0) {
      镜头 = { 缩放: Math.round(夹数(镜, 0.5, 1.5, 1.06) * 100) / 100, 平移X: 0, 平移Y: 0 }
    } else if (镜 && typeof 镜 === 'object' && !Array.isArray(镜)) {
      镜头 = {
        缩放: Math.round(夹数(镜.缩放, 0.5, 1.5, 1.06) * 100) / 100,
        平移X: Math.round(夹数(镜.平移X, -5, 5, 0) * 100) / 100,
        平移Y: Math.round(夹数(镜.平移Y, -5, 5, 0) * 100) / 100
      }
    }
    return {
      有: !!(粒子 || 滤镜 || 转场 || 震动 || 镜头),
      粒子: 粒子, 强度: 强度, 滤镜: 滤镜, 转场: 转场, 转场关: 转场关,
      震动: 震动, 镜头: 镜头
    }
  }
  function 转场计划(旧路, 新路, 块, 设置) {
    var 开 = 特效开关(设置)
    var 时 = 转场时长(设置)
    var 旧 = String(旧路 == null ? '' : 旧路)
    var 新 = String(新路 == null ? '' : 新路)
    if (!开.转场) return { 要: false, 类型: '', 时长: 0, 原因: '设置里关了转场' }
    if (!新) return { 要: false, 类型: '', 时长: 0, 原因: '没有新场景' }
    if (旧 === 新) return { 要: false, 类型: '', 时长: 0, 原因: '场景没变' }
    var 效 = 特效块(块)
    if (效.转场关) return { 要: false, 类型: '', 时长: 0, 原因: '这一屏明确关了转场' }
    return { 要: true, 类型: 效.转场 || '淡入淡出', 时长: 时, 原因: '场景 / CG 变了' }
  }

  /* ============================================================
     多语言文案表（P25 task-30 · 2026-10-19）
     ------------------------------------------------------------
     页面只查这张表，不把中文写死在各个渲染函数里。
       · 键用点号分组，值里可以用 {名} 占位（页面自己替换）。
       · 先覆盖 UI：标题菜单 / 设置项 / 收集 / 回看 / 成就提示 / 存档面板。
       · 英文表可以缺键 —— 取文案() 会回退中文（作者只补了一半也能跑）。
       · 新增语言：加一张 文案表.xx + 改 选语言()，页面不用动。
     ============================================================ */
  const 文案表 = {
    zh: {
      '通用.开': '开', '通用.关': '关', '通用.关闭': '关闭', '通用.查看': '查看', '通用.无': '无',
      '标题.副标题': 'ElecKoi · 互动故事',
      '标题.开始': '开始', '标题.继续': '继续', '标题.读取': '读取',
      '标题.收集': '收集', '标题.设置': '设置', '标题.关于': '关于',
      '标题.页脚': '进度会自动保存在这台机器上',
      '标题.最近': '最近存档：{时间} · 自动保存在这台机器上',
      '标题.继续提示': '继续：{缩略}（{时间}）',
      '底栏.本屏全出': '显示整段', '底栏.历史': '历史', '底栏.回看': '回看',
      '底栏.存档': '存档', '底栏.快存': '快存', '底栏.快读': '快读',
      '底栏.换幕': '换幕', '底栏.收集': '收集', '底栏.设置': '⚙ 设置',
      '设置.标题': '设置',
      '设置.字速': '字速', '设置.自动': '自动播放间隔',
      '设置.BGM音量': 'BGM 音量', '设置.SE音量': 'SE 音量', '设置.语音音量': '语音音量',
      '设置.字号': '字号', '设置.瞬间直出': '瞬间直出', '设置.状态栏': '状态栏',
      '设置.跳过已读': '跳过已读', '设置.回看上限': '回看上限', '设置.回滚': '回滚',
      '设置.立绘呼吸': '立绘呼吸', '设置.转场': '转场', '设置.转场时长': '转场时长',
      '设置.粒子特效': '粒子特效', '设置.全屏': '全屏', '设置.恢复默认': '恢复默认',
      '设置.立绘体检': '立绘体检', '设置.记录': '记录',
      '设置.导出会话': '导出当前会话', '设置.清除记录': '清除本机记录',
      '设置.语言': '语言', '设置.跟随系统': '跟随系统', '设置.中文': '中文', '设置.英文': 'English',
      '设置.提示': '设置会自动记住（下次进来还是这样）。回看记录只存在这台机器上 —— 换设备或清缓存会没有，进度不受影响（进度存在卡里）。',
      '设置.字速值': '{n} 字/秒', '设置.自动关': '关', '设置.自动值': '{n} 秒/屏',
      '设置.条': '{n} 条', '设置.秒': '{n} 秒', '设置.转场已关': '转场已关',
      '设置.进入全屏': '进入全屏', '设置.退出全屏': '退出全屏',
      '设置.还在读': '还在读这一批', '设置.关闭': '关闭',
      '全屏.不支持': '这个环境不给全屏',
      '收集.标题': '收集', '收集.画廊': '画廊', '收集.音乐': '音乐',
      '收集.结局': '结局', '收集.成就': '成就',
      '收集.头': '收集 {已} / {总}', '收集.正在试听': ' · 试听中：{名}',
      '收集.无CG': '这张卡还没有登记 CG。素材库登记「CG_名字」后就会出现在这里。',
      '收集.未知': '？？？',
      '收集.CG提示': '已解锁 {已} / {总} 张 · 在剧情里看到 CG 就会解锁；点已解锁的缩略图看大图',
      '收集.无音乐': '这张卡还没有 BGM 清单（manifest.audio 或 制作.json 的音乐清单）。',
      '收集.未解锁剧情': '未解锁（在剧情里听过就会解锁）',
      '收集.环境音': '环境音', '收集.试听': '试听', '收集.试听中': '试听中',
      '收集.未解锁': '未解锁', '收集.音乐提示': '已解锁 {已} / {总} 首 · 点「试听」放一遍（播放过即解锁）',
      '收集.无结局': '这张卡还没有结局节点（导图里把节点类型标成「结局」就会出现在这里）。',
      '收集.未走到': '还没走到这个结局', '收集.已达成': '已达成', '收集.已解锁': '已解锁',
      '收集.结局提示': '已解锁 {已} / {总} 个结局',
      '收集.无成就': '还没有成就规则。', '收集.成就提示': '已达成 {已} / {总} 个成就',
      '收集.未达成': '未达成', '收集.大图关闭': '关闭',
      '回看.标题': '历史回看', '回看.聊天记录': '聊天记录', '回看.关闭': '关闭',
      '回看.第几屏': '第 {n} 屏', '回看.无正文': '（这一屏没有正文）',
      '回看.选项': '选项', '回看.旁白': '旁白', '回看.你选了': '你选了：{选}',
      '回看.空': '这一局还没有播放过任何一屏。',
      '回看.统计': '共 {屏} 屏 / {行} 行 · 上限 {上限} 条',
      '回看.节点': '节点 {id}',
      '存档.标题': '存档', '存档.读取标题': '读取', '存档.关闭': '关闭',
      '存档.面板标题': '存档 / 读取', '存档.读取面板': '读取存档',
      '存档.提示读': '选一个位置读档。存档保存在这台机器上（localStorage）；换设备或清缓存会没有。',
      '存档.提示存': '「存档」把当前进度写进这个位置；「读档」把进度摆回来。存档在这台机器上（localStorage）。',
      '存档.自动': '自动存档', '存档.快速': '快速存档', '存档.槽位': '存档位 {n}',
      '存档.空': '（空）', '存档.坏档': '（存档坏了：{原因}）',
      '存档.空提示': '点「存档」把当前进度存在这里',
      '存档.坏档提示': '坏档：读不出来，可以覆盖重存',
      '存档.主角': '主角 {名}', '存档.第几屏': '第 {i}/{n} 屏',
      '存档.存档按钮': '存档', '存档.读档按钮': '读档',
      '存档.导出': '导出', '存档.导出全部': '导出全部', '存档.导入文件': '从文件读档',
      '存档.前情': '前情', '存档.历史整理': '历史整理', '存档.安全恢复': '安全恢复', '存档.撤销读档': '撤销上次读档',
      '存档.尚未节点': '尚未进入节点',
      '成就.解锁': '成就解锁：{名}', '结局.达成': '结局达成：{名}',
      '关于.标题': '关于', '关于.关闭': '关闭',
      '关于.作品': '作品', '关于.页面': '页面', '关于.存档': '存档',
      '关于.收集': '收集', '关于.最近': '最近', '关于.本机': '本机',
      '关于.可写': '可写（localStorage）', '关于.还没有存档': '还没有存档',
      '关于.操作标题': '操作',
      '关于.内容': 'galgame 前端 · P0 系统层（标题 / 存档 / 读取 / 设置）+ 收集（画廊 / 音乐 / 结局 / 成就）',
      '关于.存档说明': '6 个存档位 + 自动存档 + 快速存读；只存在这台机器上',
      '关于.操作': '点对话推进 · ← → 回看 · ⏩ 快进 / 按住 Ctrl 加速（开了「跳过已读」只跳读过的）· 滚轮回退一屏 · H 历史回看 · 手机：上滑回看、下滑回滚',
      '关于.提示': '换设备、换浏览器或清缓存会让本机存档消失。读取不会重新向 AI 要一遍正文：存档里带着当前的屏与待播队列。',
      '开场.标题': '创建你的角色', '开场.姓名': '姓名', '开场.性格': '性格',
      '开场.姓名占位': '比如：林小满', '开场.开始旅程': '开始旅程',
      '开场.提示': '两项就够了；写进变量后正文、状态栏与选项都会用上。',
      '开场.名字空': '先起个名字吧。', '开场.写入中': '写进去了，正在开始……',
      '对话.自由输入': '也可以自己写一句……（回车发送）', '对话.发送': '发送',
      '对话.等待': '……正在写下一段',
      '预载.标题': '正在准备…', '预载.进度': '{已}/{总}',
      '预载.完成': '准备好了',
      '预载.背景失败': '背景加载失败',
      '预载.部分失败': '{n} 个资源没加载出来，已用占位继续'
    },
    en: {
      '通用.开': 'On', '通用.关': 'Off', '通用.关闭': 'Close', '通用.查看': 'View', '通用.无': 'None',
      '标题.副标题': 'ElecKoi · Interactive Story',
      '标题.开始': 'Start', '标题.继续': 'Continue', '标题.读取': 'Load',
      '标题.收集': 'Gallery', '标题.设置': 'Settings', '标题.关于': 'About',
      '标题.页脚': 'Progress is saved on this device',
      '标题.最近': 'Last save: {时间} · saved on this device',
      '标题.继续提示': 'Continue: {缩略} ({时间})',
      '底栏.本屏全出': 'Reveal all', '底栏.历史': 'History', '底栏.回看': 'Log',
      '底栏.存档': 'Save', '底栏.快存': 'Quick save', '底栏.快读': 'Quick load',
      '底栏.换幕': 'New scene', '底栏.收集': 'Gallery', '底栏.设置': '⚙ Settings',
      '设置.标题': 'Settings',
      '设置.字速': 'Text speed', '设置.自动': 'Auto-play',
      '设置.BGM音量': 'BGM volume', '设置.SE音量': 'SE volume', '设置.语音音量': 'Voice volume',
      '设置.字号': 'Font size', '设置.瞬间直出': 'Instant text', '设置.状态栏': 'Status panel',
      '设置.跳过已读': 'Skip read', '设置.回看上限': 'Backlog limit', '设置.回滚': 'Rollback',
      '设置.立绘呼吸': 'Sprite breathing', '设置.转场': 'Transitions', '设置.转场时长': 'Transition time',
      '设置.粒子特效': 'Particles', '设置.全屏': 'Fullscreen', '设置.恢复默认': 'Reset defaults',
      '设置.立绘体检': 'Sprite check', '设置.记录': 'Session',
      '设置.导出会话': 'Export session', '设置.清除记录': 'Clear records',
      '设置.语言': 'Language', '设置.跟随系统': 'System', '设置.中文': 'Chinese', '设置.英文': 'English',
      '设置.提示': 'Settings are remembered on this device. Backlog records stay on this device only — clearing browser data removes them; story progress is stored in the card.',
      '设置.字速值': '{n} chars/s', '设置.自动关': 'Off', '设置.自动值': '{n} s/screen',
      '设置.条': '{n}', '设置.秒': '{n}s', '设置.转场已关': 'Transitions off',
      '设置.进入全屏': 'Enter fullscreen', '设置.退出全屏': 'Exit fullscreen',
      '设置.还在读': 'Still reading this batch', '设置.关闭': 'Close',
      '全屏.不支持': 'Fullscreen is not available in this environment',
      '收集.标题': 'Gallery', '收集.画廊': 'CG', '收集.音乐': 'Music',
      '收集.结局': 'Endings', '收集.成就': 'Achievements',
      '收集.头': 'Collection {已} / {总}', '收集.正在试听': ' · Now playing: {名}',
      '收集.无CG': 'No CG registered for this card yet. Register "CG_name" in the asset library and it will appear here.',
      '收集.未知': '???',
      '收集.CG提示': 'Unlocked {已} / {总} · CG unlocks when it appears in the story; click an unlocked thumbnail to view it',
      '收集.无音乐': 'No BGM list for this card yet (manifest.audio or the music list in 制作.json).',
      '收集.未解锁剧情': 'Locked (listen to it in the story to unlock)',
      '收集.环境音': 'Ambient', '收集.试听': 'Play', '收集.试听中': 'Playing',
      '收集.未解锁': 'Locked', '收集.音乐提示': 'Unlocked {已} / {总} · click Play to listen (playing unlocks it)',
      '收集.无结局': 'No ending nodes yet (mark a node type as "结局" in the story map to list it here).',
      '收集.未走到': 'Not reached yet', '收集.已达成': 'Reached', '收集.已解锁': 'Unlocked',
      '收集.结局提示': 'Unlocked {已} / {总} endings',
      '收集.无成就': 'No achievement rules yet.', '收集.成就提示': 'Unlocked {已} / {总} achievements',
      '收集.未达成': 'Locked', '收集.大图关闭': 'Close',
      '回看.标题': 'History', '回看.聊天记录': 'Chat log', '回看.关闭': 'Close',
      '回看.第几屏': 'Screen {n}', '回看.无正文': '(No text on this screen)',
      '回看.选项': 'Choice', '回看.旁白': 'Narration', '回看.你选了': 'You chose: {选}',
      '回看.空': 'No screens played yet.',
      '回看.统计': '{屏} screens / {行} lines · limit {上限}',
      '回看.节点': 'Node {id}',
      '存档.标题': 'Save', '存档.读取标题': 'Load', '存档.关闭': 'Close',
      '存档.面板标题': 'Save / Load', '存档.读取面板': 'Load save',
      '存档.提示读': 'Pick a slot to load. Saves are stored on this device (localStorage); clearing browser data removes them.',
      '存档.提示存': '"Save" writes your progress to the slot; "Load" restores it. Saves stay on this device (localStorage).',
      '存档.自动': 'Auto save', '存档.快速': 'Quick save', '存档.槽位': 'Slot {n}',
      '存档.空': '(Empty)', '存档.坏档': '(Broken save: {原因})',
      '存档.空提示': 'Click Save to store your progress here',
      '存档.坏档提示': 'Broken save: cannot read; you can overwrite it',
      '存档.主角': 'Hero {名}', '存档.第几屏': 'Screen {i}/{n}',
      '存档.存档按钮': 'Save', '存档.读档按钮': 'Load',
      '存档.导出': 'Export', '存档.导出全部': 'Export all', '存档.导入文件': 'Load from file',
      '存档.前情': 'Story so far', '存档.历史整理': 'History digest', '存档.安全恢复': 'Safe restore', '存档.撤销读档': 'Undo last load',
      '存档.尚未节点': 'Not in a node yet',
      '成就.解锁': 'Achievement unlocked: {名}', '结局.达成': 'Ending reached: {名}',
      '关于.标题': 'About', '关于.关闭': 'Close',
      '关于.作品': 'Title', '关于.页面': 'Build', '关于.存档': 'Saves',
      '关于.收集': 'Collection', '关于.最近': 'Recent', '关于.本机': 'Storage',
      '关于.可写': 'Writable (localStorage)', '关于.还没有存档': 'No saves yet',
      '关于.操作标题': 'Controls',
      '关于.内容': 'galgame frontend · P0 system layer (title / save / load / settings) + collection (CG / music / endings / achievements)',
      '关于.存档说明': '6 slots + auto save + quick save/load; stored on this device only',
      '开场.标题': 'Create your character', '开场.姓名': 'Name', '开场.性格': 'Personality',
      '开场.姓名占位': 'e.g. Lin Xiaoman', '开场.开始旅程': 'Start',
      '开场.提示': 'Two fields are enough; they feed the story, status panel and choices.',
      '开场.名字空': 'Please enter a name first.', '开场.写入中': 'Saved. Starting…',
      '对话.自由输入': 'Or write your own line… (Enter to send)', '对话.发送': 'Send',
      '对话.等待': '…writing the next part',
      '预载.标题': 'Preparing…', '预载.进度': '{已}/{总}',
      '预载.完成': 'Ready',
      '预载.背景失败': 'Background failed to load',
      '预载.部分失败': '{n} assets failed to load; continuing with placeholders'
    }
  }
  function 选语言(存, 浏览器) {
    const s = String(存 == null ? '' : 存).trim().toLowerCase()
    if (s === 'zh' || s === 'zh-cn' || s === 'zh-hans' || s === '中文') return 'zh'
    if (s === 'en' || s === 'en-us' || s === 'en-gb' || s === 'english') return 'en'
    const b = String(浏览器 == null ? '' : 浏览器).trim().toLowerCase()
    if (/^en(?:[-_]|$)/.test(b)) return 'en'
    return 'zh'   /* 默认中文：认不出来的语言一律回中文 */
  }
  function 取文案(语言, 键) {
    const 名 = String(键 == null ? '' : 键)
    const 语 = (String(语言 || '') === 'en') ? 'en' : 'zh'
    const 表 = 文案表[语] || {}
    if (Object.prototype.hasOwnProperty.call(表, 名)) return 表[名]
    const 中 = 文案表.zh || {}
    if (Object.prototype.hasOwnProperty.call(中, 名)) return 中[名]
    return 名
  }
  /* ============================================================
     首屏资源清单（P25 task-30）
     ------------------------------------------------------------
     纯函数：从 manifest + 当前场景/角色/音频算「首屏前该预载什么」。
       引擎.预载清单(清单, {
         场景: '青石镇',           // 也认 'cg:名字'
         角色们: ['阿棠'],          // 也认 '阿棠:微笑'
         音频们: ['bgm:rain'],      // 频道:名（bgm / ambient）
         最多立绘: 2, 最多音频: 2
       })
     返回 [{ 类, 名, 路, 必需, 按需 }]：
       · 类 = '场景' | '立绘' | '音频'
       · 路 相对 manifest.base（页面自己拼 base），查不到的条目直接跳过
       · 按需 = true 表示大音频：preload=none，播放时再取（别堵首屏）
     顺序固定：场景 → 立绘 → 音频；同一条路只出一次。
     ============================================================ */
  function 预载清单(清单, 选项) {
    const o = (选项 && typeof 选项 === 'object' && !Array.isArray(选项)) ? 选项 : {}
    const 出 = [], 见过 = new Map()
    const 清单表 = (清单 && typeof 清单 === 'object' && !Array.isArray(清单)) ? 清单 : {}
    function 加(类, 名, 路, 必需, 按需) {
      const 真路 = String(路 == null ? '' : 路).trim()
      if (!真路) return
      const 旧 = 见过.get(真路)
      if (旧) { if (必需) 旧.必需 = true; return }
      const 条 = { 类: 类, 名: String(名 == null ? '' : 名), 路: 真路, 必需: !!必需, 按需: !!按需 }
      见过.set(真路, 条)
      出.push(条)
    }
    const 场景 = String(o.场景 == null ? '' : o.场景).trim()
    if (场景) {
      const 是CG = /^cg\s*[:：]/i.test(场景)
      const 场景名 = 是CG ? 场景.replace(/^cg\s*[:：]/i, '').trim() : 场景
      const 路 = 素材路径(清单表, 是CG ? 'cg' : 'scene', 场景名)
      if (路) 加('场景', (是CG ? 'cg:' : '') + 场景名, 路, true, false)
    }
    let 角色们 = Array.isArray(o.角色们) ? o.角色们.slice() : []
    if (!角色们.length) 角色们 = Object.keys(清单表.chars || {})
    const 最多立绘 = Math.max(0, Math.min(8, Number(o.最多立绘) || 2))
    for (let i = 0; i < 角色们.length && i < 最多立绘; i++) {
      const 原 = String(角色们[i] == null ? '' : 角色们[i]).trim()
      if (!原) continue
      const c = (清单表.chars || {})[原.split(':')[0]]
      if (!c) continue
      let 表情 = ''
      if (原.indexOf(':') >= 0) 表情 = 原.split(':').slice(1).join(':').trim()
      if (!表情) {
        const 表 = c.表情 || {}
        if (表['平静']) 表情 = '平静'
        else 表情 = Object.keys(表)[0] || ''
      }
      const 逻辑名 = 表情 ? (原.split(':')[0] + ':' + 表情) : 原.split(':')[0]
      const 路 = 素材路径(清单表, 'chars', 逻辑名)
      if (路) 加('立绘', 逻辑名, 路, true, false)
    }
    let 音频们 = Array.isArray(o.音频们) ? o.音频们.slice() : []
    if (!音频们.length) {
      const bgm = Object.keys((清单表.audio || {}).bgm || {})
      const amb = Object.keys((清单表.audio || {}).ambient || {})
      音频们 = bgm.slice(0, 2).map(function (n) { return 'bgm:' + n })
      if (!音频们.length) 音频们 = amb.slice(0, 1).map(function (n) { return 'ambient:' + n })
    }
    const 最多音频 = Math.max(0, Math.min(8, Number(o.最多音频) || 2))
    for (let i = 0; i < 音频们.length && i < 最多音频; i++) {
      const 全 = String(音频们[i] == null ? '' : 音频们[i]).trim()
      if (!全) continue
      const 段 = 全.split(':')
      const 频道 = 段.length > 1 ? 段[0] : 'bgm'
      const 名 = 段.length > 1 ? 段.slice(1).join(':') : 全
      if (频道 !== 'bgm' && 频道 !== 'ambient') continue
      const 路 = 素材路径(清单表, 'audio', 频道 + ':' + 名)
      if (路) 加('音频', 频道 + ':' + 名, 路, false, true)
    }
    return 出
  }

  /* ============================================================
     自动播放调度（2026-10-19）
     ------------------------------------------------------------
     页面底栏「自动 / 停止自动」用这两个纯函数：
       自动间隔夹取(v) —— 把设置里的间隔夹到 0~4000ms（500 一档）；
       自动该前进(s)   —— 没有输入时该不该到点翻页（自动开着 / 有间隔 /
                         不在打字也不在生成 / 还有行或队列）。
     开关与「点一下 / 空格 / Esc / 打开面板就停」的窗口语义在页面手里；
     引擎只回答「这个瞬间能不能往前」，纯函数好测。
     ============================================================ */
  function 自动间隔夹取(v) {
    const n0 = Number(v)
    if (!isFinite(n0)) return 0
    const n = Math.round(n0 / 500) * 500
    return Math.max(0, Math.min(4000, n))
  }
  function 自动该前进(s) {
    s = s || {}
    if (!s.自动开) return false
    if (!自动间隔夹取(s.间隔)) return false
    if (s.打字中 || s.生成中) return false
    return !!(s.有行 || s.有队列)
  }
  根.引擎 = {
    求值: 求值, 出边: 出边, 独立前置线: 独立前置线, 前置组: 前置组, 章节推进: 章节推进, 应用章节推进: 应用章节推进, 清索引: 清索引, 可点选项: 可点选项, 要画的选项: 要画的选项,
    解析块: 解析块, 拆屏: 拆屏, 解析回复候选: 解析回复候选, 规整回复候选: 规整回复候选, 分页: 分页, 打字切片: 打字切片, 判定状态: 判定状态,
    自动间隔夹取: 自动间隔夹取, 自动该前进: 自动该前进,
    取档位: 取档位, 素材路径: 素材路径, 喂流: 喂流,
    读正式演出: 读正式演出, 还原角色工具正文: 还原角色工具正文,
    清正式回复正文: 清正式回复正文, 去宿主协议残片: 去宿主协议残片,
    清畸形DSML外壳: 清畸形DSML外壳,
    去事件信号尾注: 去事件信号尾注, 是回复选项尾行: 是回复选项尾行,
    归一舞台作者包裹: 归一舞台作者包裹,
    解析台词: 解析台词, 匹配服装元行: 匹配服装元行, 服装类别: 服装类别, 归一服装名: 归一服装名, 分槽: 分槽, 槽位上限: 槽位上限,
    本轮出场名单: 本轮出场名单, 分槽原位: 分槽原位, 规整站位表: 规整站位表, 站位位序: 站位位序,
    普通卡行: 普通卡行, 状态栏配置: 状态栏配置, 状态栏变量们: 状态栏变量们,
    突出方式表: 突出方式表, 突出类: 突出类,
    存档版本: 存档版本, 规范槽: 规范槽, 存档槽名: 存档槽名, 解锁键: 解锁键, 已读键: 已读键,
    存新档: 存新档, 读档包: 读档包, 比对存档来源: 比对存档来源, 存档摘要: 存档摘要, 时间文案: 时间文案,
    应自动存档: 应自动存档, 缩略文本: 缩略文本, 文指纹: 文指纹,
    迁移旧事件状态键: 迁移旧事件状态键,
    是已读: 是已读, 标已读: 标已读, 已读表修剪: 已读表修剪,
    快照上限: 快照上限, 净剧情服装: 净剧情服装, 屏快照: 屏快照, 净快照: 净快照, 取快照: 取快照, 带快照: 带快照,
    历史修剪: 历史修剪, 回滚目标: 回滚目标, 回看行: 回看行,
    特效开关: 特效开关, 转场时长: 转场时长, 转场时长表: 转场时长表,
    特效块: 特效块, 转场计划: 转场计划, 解析演出标记: 解析演出标记,
    粒子表: 粒子表, 滤镜表: 滤镜表, 转场表: 转场表,
    素材值路: 素材值路,
    收集类别: 收集类别, 收集表: 收集表, 收集名单: 收集名单, 收集有: 收集有,
    文案表: 文案表, 选语言: 选语言, 取文案: 取文案, 预载清单: 预载清单,
    记收集: 记收集, 合并收集: 合并收集, 收集计数: 收集计数, 收集总表: 收集总表,
    CG收集表: CG收集表, 音乐收集表: 音乐收集表, 结局收集表: 结局收集表, 结局名单: 结局名单,
    当前结局: 当前结局, 成就表: 成就表, 成就状态: 成就状态, 成就名: 成就名,
  }
  ;(function () {
    "use strict";

    var 自有 = Object.prototype.hasOwnProperty;
    var 两汉字 = /^[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]{2}$/;

    function 有图(表, 键) {
        return 表 != null &&
            自有.call(表, 键) &&
            typeof 表[键] === "string" &&
            表[键].trim() !== "";
    }

    function 是两字词(词) {
        return typeof 词 === "string" && 两汉字.test(词);
    }

    function 找别名组(词, 别名表) {
        if (!别名表 || typeof 别名表 !== "object") return null;

        var 名称 = Object.keys(别名表);
        for (var i = 0; i < 名称.length; i++) {
            var 正规名 = 名称[i];
            if (!是两字词(正规名)) continue;

            var 原别名 = 别名表[正规名];
            var 来源 = Array.isArray(原别名) ? 原别名 : [原别名];
            var 别名 = [];

            for (var j = 0; j < 来源.length; j++) {
                if (是两字词(来源[j])) 别名.push(来源[j]);
            }

            if (词 === 正规名 || 别名.indexOf(词) !== -1) {
                return { 正规名: 正规名, 别名: 别名 };
            }
        }
        return null;
    }

    var 近义表情回退表 = {
        "思考": ["平静", "担忧"],
        "担忧": ["难过", "思考", "平静"],
        "坚定": ["干劲", "平静"],
        "幸福": ["开心", "平静"],
        "开心": ["幸福", "平静"],
        "哭泣": ["难过", "担忧"],
        "难过": ["担忧", "平静"],
        "干劲": ["坚定", "开心", "平静"],
        "害羞": ["幸福", "开心", "平静"],
        "惊讶": ["平静"],
        "生气": ["坚定", "平静"]
    };

    function 取立绘表情键(表, 请求, 别名表) {
        请求 = typeof 请求 === "string" ? 请求.trim() : "";
        if (!请求) return "";

        if (有图(表, 请求)) return 请求;
        if (!是两字词(请求)) return "";

        var 同组 = 找别名组(请求, 别名表);
        if (同组) {
            if (有图(表, 同组.正规名)) return 同组.正规名;
            for (var i = 0; i < 同组.别名.length; i++) {
                if (有图(表, 同组.别名[i])) return 同组.别名[i];
            }
        }

        /* 兼容 6/8/9 表情精简立绘包：当请求的是标准 12 表情之一但该角色仅绑定了精简套图时，优先回退到语义最接近的实有表情 */
        var 基准词 = 同组 ? 同组.正规名 : 请求;
        var 回退链 = 自有.call(近义表情回退表, 基准词) ? 近义表情回退表[基准词] : null;
        if (回退链) {
            for (var k = 0; k < 回退链.length; k++) {
                if (有图(表, 回退链[k])) return 回退链[k];
            }
        }
        return "";
    }

    function 列立绘表情(组, 别名表) {
        var 列表 = [];
        var 表 = 组 && 组.表情;
        if (!表 || typeof 表 !== "object") return 列表;

        var 已列 = Object.create(null);
        var 键集 = Object.keys(表);

        for (var i = 0; i < 键集.length; i++) {
            var 键 = 键集[i];
            if (!是两字词(键) || !有图(表, 键)) continue;

            var 同组 = 找别名组(键, 别名表);
            var 正规名 = 同组 ? 同组.正规名 : 键;

            if (!已列[正规名]) {
                已列[正规名] = true;
                列表.push(正规名);
            }
        }
        return 列表;
    }

    根.引擎.取立绘表情键 = 取立绘表情键;
    根.引擎.列立绘表情 = 列立绘表情;
})();
})(typeof window !== 'undefined' ? window : globalThis)

/* ============================================================
   支线运行（纯规则 · 2026-11-25）
   ------------------------------------------------------------
   作者在导图里写的 节点.支线 / 节点.重复 / 节点.门槛 /
   节点.关系影响 / 节点.置位 / 节点.机会点 / 连线.条件·结果，
   由这里执行；不再靠 AI 照着提示词补写变量和旗标。

   运行状态只落一个内部变量 `_支线运行`（JSON 字符串）：
     { 版本, 节点:{id:{状态,访问,最近}}, 回执:{key:1}, 机会:{id:次数}, 边:{id:次数} }
   它随现有 api.variables.merge 事务一起提交，也随存档里的「变量」快照保存；
   所以重载 / 读档 / 重复点击不会重复加好感、次数或奖励。
   主线边没有支线上下文时只执行边上的结果；不会锁主线。
   ============================================================ */
;(function (根) {
  'use strict'

  var 账本键 = '_支线运行'
  var 账本版本 = 1
  var 回执上限 = 80
  var 关系序 = { '死敌': 0, '决裂': 0, '仇视': 1, '寻常': 2, '陌生': 2, '交好': 3, '普通': 3, '信任': 4, '好感': 4, '知心': 5, '亲密': 5 }

  function 是对象(v) { return !!v && typeof v === 'object' && !Array.isArray(v) }
  function 文本(v) { return String(v == null ? '' : v).trim() }
  function 数(v) { var n = Number(v); return isFinite(n) ? n : 0 }

  /* ============================================================
     宿主变量路径桥（T36 · 2026-11-26）
     ------------------------------------------------------------
     宿主 variables.getState() 可能把作者变量装进对象组
     （例如 `晴窗广播部·状态`），而导图 / EJS / 支线条件按裸变量名写。
     这里用宿主 variables.getConfig() 的对象 / 变量声明建一张
     「裸名 → 真实宿主路径」表，读条件和写补丁共用同一张表。

     三条硬约束：
     1. 不删作者对象、不把作者对象树当普通变量递归拍平；只解析声明过的路径。
     2. 同名变量落在多个路径时标为歧义，不猜、不覆盖；读写都拒绝该名。
     3. 旧格式：配置平铺但运行时是分组、或配置分组但运行时是平铺，按
        当前 getState() 里真实存在的路径回退；只在唯一时回退。
     ============================================================ */
  var 变量桥版本 = 1
  var 当前变量桥 = null
  var 当前宿主api = null

  function 自有(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k) }
  function 是普通对象(v) { return 是对象(v) }

  function 配置解包(配置) {
    var 源 = 配置
    if (typeof 源 === 'string') {
      try { 源 = JSON.parse(源) } catch (e) { return null }
    }
    if (!是对象(源)) return null
    if (typeof 源.variable_config === 'string') {
      try { 源 = JSON.parse(源.variable_config) } catch (e) { return null }
    } else if (是对象(源.variable_config)) {
      源 = 源.variable_config
    }
    if (Array.isArray(源.versions) && 源.versions.length) {
      var 活 = 文本(源.active_version_id != null ? 源.active_version_id : 源.activeVersionId)
      var 版 = null
      for (var i = 0; i < 源.versions.length; i++) {
        var x = 源.versions[i]
        if (是对象(x) && 文本(x.id) === 活) { 版 = x; break }
      }
      if (!版) 版 = 源.versions[0]
      if (是对象(版)) 源 = Object.assign({}, 源, 版)
    }
    return 源
  }

  function 对象路表(配置) {
    var 对象们 = Array.isArray(配置 && 配置.objects) ? 配置.objects : []
    var 表 = Object.create(null)
    for (var i = 0; i < 对象们.length; i++) {
      var o = 对象们[i]
      if (!是对象(o) || o.enabled === false) continue
      var id = 文本(o.id)
      if (!id) continue
      表[id] = o
    }
    var 缓存 = Object.create(null)
    var 顶层名 = Object.create(null)
    var 错 = ''
    function 对象名(o) {
      return 文本(o && (o.name != null ? o.name : o.title)) || 文本(o && o.id)
    }
    function 对象路(id, 栈) {
      if (缓存[id]) return 缓存[id]
      栈 = 栈 || []
      if (栈.indexOf(id) >= 0) {
        错 = '变量对象父子关系成环：' + 栈.concat(id).join(' → ')
        return [对象名(表[id])]
      }
      var o = 表[id]
      if (!o) return []
      var 父 = 文本(o.parentId != null ? o.parentId : o.parent_id)
      var 路 = (父 && 表[父]) ? 对象路(父, 栈.concat(id)).concat(对象名(o)) : [对象名(o)]
      if (!父 || !表[父]) 顶层名[对象名(o)] = true
      缓存[id] = 路
      return 路
    }
    Object.keys(表).forEach(function (id) { 对象路(id, []) })
    return { 表: 表, 路: 对象路, 错: 错, 顶层名: 顶层名 }
  }

  function 配置声明路(配置) {
    var 对象 = 对象路表(配置)
    var 变量们 = Array.isArray(配置 && 配置.variables) ? 配置.variables : []
    var 声明 = Object.create(null)
    var 错 = 对象.错
    for (var i = 0; i < 变量们.length; i++) {
      var v = 变量们[i]
      if (!是对象(v) || v.enabled === false) continue
      var 名 = 文本(v.title != null ? v.title : (v.name != null ? v.name : v.名))
      if (!名) continue
      var oid = 文本(v.objectId != null ? v.objectId : v.object_id)
      var 路 = (oid && 对象.表[oid]) ? 对象.路(oid, []).concat(名) : [名]
      var 键 = JSON.stringify(路)
      var 项 = { 路: 路, 类型: 文本(v.type != null ? v.type : v.类型), id: 文本(v.id) }
      var 旧 = 声明[名] || []
      var 有了 = false
      for (var j = 0; j < 旧.length; j++) {
        if (JSON.stringify(旧[j].路) === 键) { 有了 = true; break }
      }
      if (!有了) 旧.push(项)
      声明[名] = 旧
    }
    return { 声明: 声明, 错: 错, 对象表: 对象.表, 顶层名: 对象.顶层名 }
  }

  function 状态组叶(状态) {
    var 叶 = Object.create(null)
    var 顶层 = Object.create(null)
    var 组名 = Object.create(null)
    if (!是对象(状态)) return { 叶: 叶, 顶层: 顶层, 组名: 组名 }
    var 键们 = Object.keys(状态)
    for (var i = 0; i < 键们.length; i++) {
      var k = 键们[i]
      var v = 状态[k]
      if (是对象(v)) {
        组名[k] = true
        var 子键 = Object.keys(v)
        for (var j = 0; j < 子键.length; j++) {
          var sk = 子键[j]
          var sv = v[sk]
          /* 只认一层作者分组；更深层由配置声明解析，避免把所有对象递归拍平。 */
          if (是对象(sv)) continue
          if (!叶[sk]) 叶[sk] = []
          叶[sk].push([k, sk])
        }
      } else {
        顶层[k] = v
      }
    }
    return { 叶: 叶, 顶层: 顶层, 组名: 组名 }
  }

  /* 存档只存宿主声明路径。旧即时快存从显示视图取值，可能同时留下等值裸名。 */
  function 存档变量去等值别名(配置, 原) {
    var 包 = 配置解包(配置)
    if (!包 || !是对象(原)) return 原
    var 表 = 配置声明路(包)
    if (表.错) return 原
    var 实际叶 = 状态组叶(原).叶
    var 结果 = 原
    for (var 名 of Object.keys(原)) {
      var 声明 = 表.声明[名]
      if (声明?.length !== 1 || 声明[0].路.length < 2 || (实际叶[名]?.length || 0) > 1) continue
      var 路 = 声明[0].路
      if (!有路径(原, 路) || JSON.stringify(原[名]) !== JSON.stringify(读路径(原, 路))) continue
      if (结果 === 原) 结果 = { ...原 }
      delete 结果[名]
    }
    return 结果
  }

  function 有路径(源, 路) {
    if (!是对象(源) || !Array.isArray(路) || !路.length) return false
    var 走 = 源
    for (var i = 0; i < 路.length; i++) {
      var 段 = 文本(路[i])
      if (!段 || !是对象(走) || !自有(走, 段)) return false
      走 = 走[段]
    }
    return true
  }
  function 读路径(源, 路) {
    var 走 = 源
    for (var i = 0; i < 路.length; i++) {
      var 段 = 文本(路[i])
      if (!是对象(走) || !自有(走, 段)) return undefined
      走 = 走[段]
    }
    return 走
  }
  /* 导图保存作者所选的完整变量路径；裸名仍按现有变量桥解析。 */
  function 读条件变量(变量, 名) {
    if (自有(变量, 名)) return 变量[名]
    if (typeof 名 === 'string' && 名.includes('/')) return 读路径(变量, 名.split('/'))
    return undefined
  }
  function 写路径(出, 路, 值) {
    if (!是对象(出) || !Array.isArray(路) || !路.length) return
    var 走 = 出
    for (var i = 0; i < 路.length - 1; i++) {
      var 段 = 文本(路[i])
      if (!段 || 段 === '__proto__' || 段 === 'prototype' || 段 === 'constructor') return
      if (!是对象(走[段])) 走[段] = {}
      走 = 走[段]
    }
    var 末 = 文本(路[路.length - 1])
    if (末 && 末 !== '__proto__' && 末 !== 'prototype' && 末 !== 'constructor') 走[末] = 值
  }
  function 深合并(目标, 补丁) {
    if (!是对象(目标) || !是对象(补丁)) return 目标
    var 键们 = Object.keys(补丁)
    for (var i = 0; i < 键们.length; i++) {
      var k = 键们[i]
      if (k === '__proto__' || k === 'prototype' || k === 'constructor') continue
      var v = 补丁[k]
      if (是对象(v) && 是对象(目标[k])) 深合并(目标[k], v)
      else 目标[k] = v
    }
    return 目标
  }

  function 建变量桥(配置, 状态) {
    var 包 = 配置解包(配置)
    var 声明包 = 包 ? 配置声明路(包) : { 声明: Object.create(null), 错: '', 对象表: Object.create(null), 顶层名: Object.create(null) }
    var 状 = 状态组叶(状态)
    var 名表 = Object.create(null)
    var 歧义 = Object.create(null)
    var 路径们 = Object.create(null)
    var 未声明 = []
    var 组名 = Object.assign(Object.create(null), 声明包.顶层名 || {}, 状.组名)
    var 诊断 = { 版本: 变量桥版本, 有配置: !!包, 声明数: 0, 歧义: 歧义, 错: 声明包.错, 未声明: 未声明, 旧格式回退: [] }

    function 加(名, 路, 类型) {
      if (!名 || !Array.isArray(路) || !路.length) return
      var 键 = JSON.stringify(路)
      if (名表[名]) {
        if (JSON.stringify(名表[名].路) === 键) return
        歧义[名] = [名表[名].路, 路]
        delete 名表[名]
        return
      }
      if (歧义[名]) return
      名表[名] = { 路: 路, 类型: 类型 || '' }
      路径们[键] = 名
    }
    function 记歧义(名, 路们) {
      if (!名 || !路们 || !路们.length) return
      var 去 = []
      for (var i = 0; i < 路们.length; i++) {
        var 键 = JSON.stringify(路们[i])
        var 见 = false
        for (var j = 0; j < 去.length; j++) if (JSON.stringify(去[j]) === 键) { 见 = true; break }
        if (!见) 去.push(路们[i])
      }
      if (去.length > 1) { 歧义[名] = 去; delete 名表[名] }
    }

    var 名们 = Object.keys(声明包.声明)
    for (var i = 0; i < 名们.length; i++) {
      var 名 = 名们[i]
      var 候选 = 声明包.声明[名]
      诊断.声明数++
      var 组候选 = 候选.filter(function (x) { return x.路.length > 1 })
      var 顶候选 = 候选.filter(function (x) { return x.路.length === 1 })
      var 存在 = 候选.filter(function (x) { return 有路径(状态, x.路) })
      var 实际组 = 状.叶[名] || []
      var 实际顶 = 自有(状态, 名) ? [[名]] : []
      var 选 = null
      if (组候选.length) {
        var 存在组 = 组候选.filter(function (x) { return 有路径(状态, x.路) })
        if (存在组.length === 1) {
          if (实际组.length > 1) { 记歧义(名, 实际组); continue }
          选 = 存在组[0]
        } else if (存在组.length > 1) {
          记歧义(名, 存在组.map(function (x) { return x.路 })); continue
        } else if (实际组.length === 1) {
          选 = { 路: 实际组[0], 类型: 候选[0].类型 }
          诊断.旧格式回退.push(名 + '：配置分组→运行时实际分组')
        } else if (实际组.length > 1) {
          记歧义(名, 实际组); continue
        } else if (实际顶.length === 1) {
          选 = { 路: 实际顶[0], 类型: 候选[0].类型 }
          诊断.旧格式回退.push(名 + '：配置分组→运行时平铺')
        } else if (存在.length === 1) {
          选 = 存在[0]
        } else if (候选.length === 1) {
          选 = 候选[0]
        } else {
          记歧义(名, 候选.map(function (x) { return x.路 })); continue
        }
      } else {
        if (实际组.length === 1) {
          选 = { 路: 实际组[0], 类型: 候选[0].类型 }
          诊断.旧格式回退.push(名 + '：配置平铺→运行时实际分组')
        } else if (实际组.length > 1) {
          记歧义(名, 实际组); continue
        } else if (实际顶.length === 1) {
          选 = { 路: 实际顶[0], 类型: 候选[0].类型 }
        } else if (存在.length === 1) {
          选 = 存在[0]
        } else if (候选.length === 1) {
          选 = 候选[0]
        } else {
          记歧义(名, 候选.map(function (x) { return x.路 })); continue
        }
      }
      if (选) 加(名, 选.路, 选.类型)
    }

    /* 配置里没声明、但运行时确实有的键：顶层键保留；分组叶只有在全表
       唯一时才补，多个同名分组一律标歧义。 */
    var 叶名们 = Object.keys(状.叶)
    for (var j = 0; j < 叶名们.length; j++) {
      var 叶名 = 叶名们[j]
      if (名表[叶名] || 歧义[叶名]) continue
      var 路们 = 状.叶[叶名]
      if (路们.length === 1) { 加(叶名, 路们[0], ''); 未声明.push(叶名) }
      else 记歧义(叶名, 路们)
    }
    var 顶名们 = Object.keys(状.顶层)
    for (var k = 0; k < 顶名们.length; k++) {
      var 顶名 = 顶名们[k]
      if (名表[顶名] || 歧义[顶名]) continue
      加(顶名, [顶名], '')
    }

    /* 根级「对象变量」（如 战斗_态）长得像分组，但它是变量不是作者对象组；
       写补丁时必须按根键写，不能当分组原样透传。 */
    var 根名们 = Object.keys(名表)
    for (var r = 0; r < 根名们.length; r++) {
      var 根名 = 根名们[r]
      var 根路 = 名表[根名].路
      if (根路.length === 1 && 根路[0] === 根名) delete 组名[根名]
    }

    return {
      版本: 变量桥版本,
      配置: 包,
      名表: 名表,
      歧义: 歧义,
      路径们: 路径们,
      组名: 组名,
      状态叶: 状,
      诊断: 诊断
    }
  }

  function 桥配状态(桥, 状态) {
    if (!桥 || !是对象(状态)) return false
    var 名们 = Object.keys(桥.名表)
    if (!名们.length) return false
    for (var i = 0; i < 名们.length && i < 40; i++) {
      if (有路径(状态, 桥.名表[名们[i]].路)) return true
    }
    return false
  }
  function 取当前桥(状态) {
    if (当前变量桥 && 桥配状态(当前变量桥, 状态)) return 当前变量桥
    /* 配置已经由页面 接宿主变量(api) 取到：按当前状态重算路径，
       但不拿局部补丁覆盖全局桥，避免下一次读写拿到残缺表。 */
    if (当前变量桥 && 当前变量桥.配置) return 建变量桥(当前变量桥.配置, 状态)
    return 建变量桥(null, 状态)
  }

  function 读变量(状态) {
    if (!是对象(状态)) return {}
    if (状态.__变量已扁平 === true) return 状态
    var 桥 = 取当前桥(状态)
    var 出 = {}
    var 键们 = Object.keys(状态)
    for (var i = 0; i < 键们.length; i++) {
      var k = 键们[i]
      if (k === '__变量已扁平' || k === '__proto__' || k === 'prototype' || k === 'constructor') continue
      出[k] = 状态[k]
    }
    var 名们 = Object.keys(桥.名表)
    for (var j = 0; j < 名们.length; j++) {
      var 名 = 名们[j]
      if (名 === '__proto__' || 名 === 'prototype' || 名 === 'constructor') continue
      var 路 = 桥.名表[名].路
      if (有路径(状态, 路)) 出[名] = 读路径(状态, 路)
    }
    var 歧名 = Object.keys(桥.歧义)
    for (var m = 0; m < 歧名.length; m++) delete 出[歧名[m]]
    try { Object.defineProperty(出, '__变量已扁平', { value: true, enumerable: false, configurable: true }) } catch (e) { }
    return 出
  }

  /* 扁平视图 + 本次补丁：保留「已扁平」标记，二次展平不会拿组里的旧值
     把补丁刚写的新值盖回去。补丁里的分组键按对象深合并。 */
  function 合并视图(状态, 补丁) {
    var 出 = {}
    var 源 = 读变量(状态)
    var 键们 = Object.keys(源)
    for (var i = 0; i < 键们.length; i++) 出[键们[i]] = 源[键们[i]]
    if (是对象(补丁)) {
      var 补键 = Object.keys(补丁)
      for (var j = 0; j < 补键.length; j++) {
        var k = 补键[j]
        if (k === '__proto__' || k === 'prototype' || k === 'constructor') continue
        if (是对象(补丁[k]) && 是对象(出[k])) 深合并(出[k], 补丁[k])
        else 出[k] = 补丁[k]
      }
    }
    try { Object.defineProperty(出, '__变量已扁平', { value: true, enumerable: false, configurable: true }) } catch (e) { }
    return 出
  }

  function 写变量补丁结果(补丁, 原变量) {
    if (!是对象(补丁)) return { 好: false, 补丁: {}, 错: '变量补丁必须是对象' }
    var 桥 = 取当前桥(原变量)
    var 出 = {}
    var 歧 = []
    var 键们 = Object.keys(补丁)
    for (var i = 0; i < 键们.length; i++) {
      var k = 键们[i]
      if (k === '__proto__' || k === 'prototype' || k === 'constructor') continue
      var v = 补丁[k]
      if (桥.歧义[k]) { 歧.push(k); continue }
      /* 已经是分组补丁（如 `晴窗广播部·状态`）时原样深合并，避免二次套组。 */
      if (是对象(v) && 桥.组名[k]) {
        if (!是对象(出[k])) 出[k] = {}
        深合并(出[k], v)
        continue
      }
      var 目 = 桥.名表[k]
      if (!目) {
        var 组 = 桥.状态叶.叶[k] || []
        if (组.length > 1) { 歧.push(k); continue }
        if (组.length === 1) 目 = { 路: 组[0] }
        else 目 = { 路: [k] }
      }
      写路径(出, 目.路, v)
    }
    if (歧.length) return { 好: false, 补丁: {}, 错: '变量名路径歧义，拒绝写回：' + 歧.join('、') }
    return { 好: true, 补丁: 出, 错: '' }
  }
  function 写变量补丁(补丁, 原变量) {
    var r = 写变量补丁结果(补丁, 原变量)
    if (!r.好) throw new Error(r.错)
    return r.补丁
  }

  function 变量差异(状态, 补丁) {
    var 桥 = 取当前桥(状态)
    var 态 = 读变量(状态)
    var 平 = 读变量(补丁)
    var 差 = {}
    var 键们 = Object.keys(平)
    for (var i = 0; i < 键们.length; i++) {
      var k = 键们[i]
      if (k === '__变量已扁平' || 桥.组名[k]) continue
      if (桥.歧义[k]) continue
      var a = 态[k], b = 平[k]
      var 同 = false
      try { 同 = JSON.stringify(a) === JSON.stringify(b) } catch (e) { 同 = a === b }
      if (!同) 差[k] = b
    }
    var r = 写变量补丁结果(差, 状态)
    return r.好 ? r.补丁 : {}
  }

  function 设变量桥(桥) {
    当前变量桥 = (桥 && typeof 桥 === 'object' && 桥.名表) ? 桥 : null
    return 当前变量桥
  }
  function 重置宿主变量() {
    当前变量桥 = null
    当前宿主api = null
  }
  function 变量桥诊断() {
    var b = 当前变量桥
    if (!b) return { 已接: false, 版本: 变量桥版本, 名数: 0, 歧义: {}, 错: '' }
    return {
      已接: true, 版本: b.版本, 有配置: !!b.配置,
      名数: Object.keys(b.名表).length,
      歧义: b.歧义,
      错: b.诊断 ? b.诊断.错 : '',
      未声明: b.诊断 ? b.诊断.未声明 : [],
      旧格式回退: b.诊断 ? b.诊断.旧格式回退 : []
    }
  }
  async function 接宿主变量(api) {
    if (!api || !api.variables || typeof api.variables !== 'object') return null
    var 配置 = null
    var 状态 = null
    var 错 = ''
    if (typeof api.variables.getConfig === 'function') {
      try { 配置 = await api.variables.getConfig() } catch (e) { 错 += 'getConfig：' + String((e && e.message) || e) + '；' }
    }
    if (typeof api.variables.getState === 'function') {
      try { 状态 = await api.variables.getState() } catch (e) { 错 += 'getState：' + String((e && e.message) || e) + '；' }
    }
    var 桥 = 建变量桥(配置, 状态)
    if (错) 桥.诊断.错 = (桥.诊断.错 ? 桥.诊断.错 + '；' : '') + 错
    当前变量桥 = 桥
    当前宿主api = api
    return 桥
  }
  async function 宿主合并(api, 补丁, 状态) {
    var 用 = (api && api.variables) ? api : 当前宿主api
    if (!用 || !用.variables || typeof 用.variables.merge !== 'function') {
      return { 好: false, 错: '宿主没有 variables.merge', 补丁: {} }
    }
    var 态 = 是对象(状态) ? 状态 : null
    if (!态 && typeof 用.variables.getState === 'function') {
      try { 态 = await 用.variables.getState() } catch (e) { 态 = null }
    }
    var 写 = 写变量补丁结果(补丁, 态 || {})
    if (!写.好) return { 好: false, 错: 写.错, 补丁: {} }
    var 回 = await 用.variables.merge(写.补丁)
    return { 好: true, 补丁: 写.补丁, 回: 回, 态: 是对象(回) ? 回 : null }
  }

  function 节点关系补丁(图, 目标, 态, 补丁) {
    if (!图 || !Array.isArray(图.节点) || !Array.isArray(图.变量) || !是对象(补丁)) return 补丁
    var n = 目标
    if (!是对象(n) || !Array.isArray(n.关系影响)) return 补丁
    var 看 = 读变量(态)
    var 看补 = 读变量(补丁)
    /* 与主线段共用同一份节点账：一次性节点第二次从别的边进入时，
       这里也不再重复结算好感/心墙/关系。 */
    var 账 = 读账本(看)
    var 已访 = 账.节点[文本(n.id)] || null
    var 重 = 是对象(n.重复) ? n.重复 : {}
    var 可重 = 重.可 === true || 文本(重.可).toLowerCase() === 'true'
    if (已访 && 数(已访.访问) > 0 && !可重) return 补丁
    var 表 = 变量声明表(图)
    for (var j = 0; j < n.关系影响.length; j++) {
      var e = n.关系影响[j]
      if (!是对象(e)) continue
      var 变名 = 文本(e.变量)
      if (!/^(?:好感度|心轴|心墙|关系)_.+$/.test(变名)) continue
      var 向 = 文本(e.方向), 幅 = e.幅度
      if (typeof 幅 !== 'number' || !isFinite(幅)) continue
      if (['+', '+=', '-', '-=', '=', '=='].indexOf(向) < 0) continue
      var 声 = 表[变名]
      /* 和页面原逻辑一致：只结算声明为 number 的好感/心墙/关系；
         `关系_*` 常是字符串阶段，不能把数字写进去。 */
      if (!声 || 文本(声.类型) !== 'number') continue
      var 旧 = 自有(看补, 变名) ? 看补[变名] : 看[变名]
      var 现 = Number(旧)
      if (!isFinite(现)) continue
      var 新 = (向 === '+' || 向 === '+=') ? 现 + 幅 : ((向 === '-' || 向 === '-=') ? 现 - 幅 : 幅)
      新 = 夹(变名, 新, 表)
      if (isFinite(新)) 补丁[变名] = 新
    }
    return 补丁
  }

  /* ---------- 安全表达式：认作者 EJS / 机会点条件的常用子集 ----------
     支持 getvar("X") / Number(getvar("X")) / 字面量 / 比较 / ! / && / || / 括号。
     单等号 `=` 按相等处理（作者文档里的示例就这么写）。
     解析失败一律「不过」，不抛到页面。 */
  function 词法(源) {
    var 串 = String(源 == null ? '' : 源)
    var 词 = [], i = 0
    var 是标 = /[A-Za-z_$\u4e00-\u9fa5]/
    var 是数 = /[0-9]/
    var 是续 = /[A-Za-z0-9_$\u4e00-\u9fa5]/
    var 符们 = ['===', '!==', '==', '!=', '>=', '<=', '&&', '||', '>', '<', '=', '!', '+', '-', '*', '/', '%', '(', ')', ',', '.']
    while (i < 串.length) {
      var c = 串.charAt(i)
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { i++; continue }
      if (c === '"' || c === "'") {
        var q = c, 文 = '', j = i + 1, 闭 = false
        while (j < 串.length) {
          var d = 串.charAt(j)
          if (d === '\\' && j + 1 < 串.length) {
            var e = 串.charAt(j + 1)
            文 += (e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e)
            j += 2
            continue
          }
          if (d === q) { 闭 = true; j++; break }
          文 += d
          j++
        }
        if (!闭) throw new Error('字符串未闭合')
        词.push({ 种: '字', 值: 文 })
        i = j
        continue
      }
      if (是数.test(c) || (c === '.' && 是数.test(串.charAt(i + 1)))) {
        var k = i + 1
        while (k < 串.length && /[0-9.]/.test(串.charAt(k))) k++
        词.push({ 种: '数', 值: Number(串.slice(i, k)) })
        i = k
        continue
      }
      if (是标.test(c)) {
        var k2 = i + 1
        while (k2 < 串.length && 是续.test(串.charAt(k2))) k2++
        词.push({ 种: '名', 值: 串.slice(i, k2) })
        i = k2
        continue
      }
      var 符 = null
      for (var x = 0; x < 符们.length; x++) {
        if (串.slice(i, i + 符们[x].length) === 符们[x]) { 符 = 符们[x]; break }
      }
      if (!符) throw new Error('不认识的字符：' + c)
      词.push({ 种: '符', 值: 符 })
      i += 符.length
    }
    return 词
  }

  function 表达式(源, 变量) {
    var 词 = 词法(源), p = 0
    function 看() { return 词[p] }
    function 可(v) { var t = 词[p]; if (t && t.值 === v) { p++; return true } return false }
    function 吃(v) { if (!可(v)) throw new Error('缺少 ' + v) }
    function 松等(a, b) {
      if (typeof a === 'boolean' || typeof b === 'boolean') return !!a === !!b
      if (typeof a === 'number' && typeof b === 'number') return a === b
      if (a == null && (b === '' || b === 0 || b === false)) return true
      if (b == null && (a === '' || a === 0 || a === false)) return true
      return String(a) === String(b)
    }
    function 原子() {
      var t = 看()
      if (!t) throw new Error('表达式为空')
      if (t.种 === '数' || t.种 === '字') { p++; return t.值 }
      if (t.种 === '名') {
        p++
        var n = t.值
        if (n === 'true') return true
        if (n === 'false') return false
        if (n === 'null') return null
        if (n === 'undefined') return undefined
        if (n === 'getvar' || n === '取变量') {
          吃('(')
          var 参 = 看()
          if (!参 || (参.种 !== '字' && 参.种 !== '名')) throw new Error('getvar 参数无效')
          p++
          var 名 = String(参.值)
          吃(')')
          return 变量[名]
        }
        if (n === 'Number' || n === 'String' || n === 'Boolean') {
          吃('(')
          var 值 = 或()
          吃(')')
          if (n === 'Number') return Number(值)
          if (n === 'String') return String(值 == null ? '' : 值)
          return !!值
        }
        return 变量[n]
      }
      if (t.种 === '符') {
        if (t.值 === '(') { p++; var v = 或(); 吃(')'); return v }
        if (t.值 === '!') { p++; return !原子() }
        if (t.值 === '-') { p++; return -数(原子()) }
        if (t.值 === '+') { p++; return 数(原子()) }
      }
      throw new Error('表达式无效：' + t.值)
    }
    function 乘除() {
      var v = 原子()
      while (true) {
        var t = 看()
        if (!t || (t.值 !== '*' && t.值 !== '/' && t.值 !== '%')) break
        p++
        var r = 原子()
        if (t.值 === '*') v = 数(v) * 数(r)
        else if (t.值 === '/') v = 数(v) / 数(r)
        else v = 数(v) % 数(r)
      }
      return v
    }
    function 加减() {
      var v = 乘除()
      while (true) {
        var t = 看()
        if (!t || (t.值 !== '+' && t.值 !== '-')) break
        p++
        var r = 乘除()
        v = t.值 === '+' ? 数(v) + 数(r) : 数(v) - 数(r)
      }
      return v
    }
    function 比较() {
      var v = 加减()
      while (true) {
        var t = 看()
        if (!t || ['>', '<', '>=', '<=', '≥', '≤'].indexOf(t.值) < 0) break
        p++
        var r = 加减()
        if (t.值 === '>') v = 数(v) > 数(r)
        else if (t.值 === '<') v = 数(v) < 数(r)
        else if (t.值 === '>=' || t.值 === '≥') v = 数(v) >= 数(r)
        else v = 数(v) <= 数(r)
      }
      return v
    }
    function 相等() {
      var v = 比较()
      while (true) {
        var t = 看()
        if (!t || ['==', '===', '!=', '!==', '='].indexOf(t.值) < 0) break
        p++
        var r = 比较()
        if (t.值 === '===') v = v === r
        else if (t.值 === '!==') v = v !== r
        else if (t.值 === '!=') v = !松等(v, r)
        else v = 松等(v, r)
      }
      return v
    }
    function 且() {
      var v = 相等()
      while (可('&&')) { var r = 相等(); v = !!v && !!r }
      return v
    }
    function 或() {
      var v = 且()
      while (可('||')) { var r = 且(); v = !!v || !!r }
      return v
    }
    var 果 = 或()
    if (p < 词.length) throw new Error('表达式尾部多余：' + 词[p].值)
    return 果
  }

  function 求EJS(源, 变量) {
    var 文 = 文本(源)
    if (!文) return { 过: true, 空: true }
    变量 = 读变量(变量)
    try { return { 过: !!表达式(文, 变量) } }
    catch (e) { return { 过: false, 错: String((e && e.message) || e) } }
  }

  function 归一符(符) {
    var s = 文本(符)
    if (s === '≥') return '>='
    if (s === '≤') return '<='
    if (s === '≠') return '!='
    if (s === '＝') return '='
    if (s === '===') return '=='
    if (s === '==') return '='
    return s || '='
  }
  function 比(v, 符, 目标) {
    var f = 归一符(符)
    if (f === '=') {
      if (typeof v === 'boolean' || typeof 目标 === 'boolean') return !!v === !!目标
      if (v == null && (目标 === '' || 目标 === 0)) return true
      if (目标 == null && (v === '' || v === 0)) return true
      return String(v) === String(目标)
    }
    if (f === '!=') return !比(v, '=', 目标)
    var a = Number(v == null ? 0 : v), b = Number(目标 == null ? 0 : 目标)
    if (!isFinite(a)) a = 0
    if (!isFinite(b)) b = 0
    if (f === '>') return a > b
    if (f === '<') return a < b
    if (f === '>=') return a >= b
    if (f === '<=') return a <= b
    return false
  }

  /* ---------- 运行账本 ---------- */
  /* 主动联系账（2026-11-26）：只增字段，旧卡没有 见面 / 主动 时不写进 JSON，
     所以旧 _支线运行 序列化结果不变。 */
  function 净见面(源) {
    var o = 是对象(源) ? 源 : {}
    var 出 = {}
    var 键们 = Object.keys(o)
    for (var i = 0; i < 键们.length && i < 100; i++) {
      var 角 = 文本(键们[i]), x = o[键们[i]]
      if (!角 || !是对象(x)) continue
      var 天 = Math.max(0, Math.floor(数(x.天)))
      if (!(天 > 0)) continue
      出[角] = { 天: 天, 节点: 文本(x.节点), 会话: 文本(x.会话) }
    }
    return 出
  }
  function 净主动(源) {
    var o = 是对象(源) ? 源 : {}
    var 出 = {}
    var 键们 = Object.keys(o)
    for (var i = 0; i < 键们.length && i < 100; i++) {
      var k = 文本(键们[i]), x = o[键们[i]]
      if (!k || !是对象(x)) continue
      var 态 = 文本(x.状态)
      if (['已送达', '已接受', '已婉拒', '已改期', '已失效'].indexOf(态) < 0) 态 = '已送达'
      出[k] = {
        状态: 态,
        送达天: Math.max(0, Math.floor(数(x.送达天))),
        接受天: Math.max(0, Math.floor(数(x.接受天))),
        婉拒天: Math.max(0, Math.floor(数(x.婉拒天))),
        改期天: Math.max(0, Math.floor(数(x.改期天))),
        次数: Math.max(0, Math.floor(数(x.次数))),
        会话: 文本(x.会话),
        键: 文本(x.键)
      }
    }
    return 出
  }
  function 净账本(源) {
    var o = 是对象(源) ? 源 : {}
    var 出 = { 版本: 账本版本, 节点: {}, 回执: {}, 机会: {}, 边: {}, 最近: 文本(o.最近) }
    var 节点 = 是对象(o.节点) ? o.节点 : {}
    var 键们 = Object.keys(节点)
    for (var i = 0; i < 键们.length && i < 200; i++) {
      var k = 文本(键们[i]), x = 节点[键们[i]]
      if (!k || !是对象(x)) continue
      var 态 = 文本(x.状态)
      if (['未开始', '进行中', '空闲', '已结束'].indexOf(态) < 0) 态 = '未开始'
      出.节点[k] = { 状态: 态, 访问: Math.max(0, Math.floor(数(x.访问))), 最近: 文本(x.最近) }
      if (isFinite(Number(x.上次天)) && Number(x.上次天) > 0) 出.节点[k].上次天 = Math.floor(Number(x.上次天))
      if (文本(x.会话)) 出.节点[k].会话 = 文本(x.会话)
    }
    var 回 = 是对象(o.回执) ? o.回执 : {}
    var 回键 = Object.keys(回)
    for (var j = Math.max(0, 回键.length - 回执上限); j < 回键.length; j++) {
      var rk = 文本(回键[j])
      if (rk) 出.回执[rk] = 1
    }
    var 机 = 是对象(o.机会) ? o.机会 : {}
    var 机键 = Object.keys(机)
    for (var m = 0; m < 机键.length && m < 200; m++) {
      var mk = 文本(机键[m])
      if (mk) 出.机会[mk] = Math.max(0, Math.floor(数(机[机键[m]])))
    }
    var 边 = 是对象(o.边) ? o.边 : {}
    var 边键 = Object.keys(边)
    for (var n = 0; n < 边键.length && n < 200; n++) {
      var bk = 文本(边键[n])
      if (bk) 出.边[bk] = Math.max(0, Math.floor(数(边[边键[n]])))
    }
    var 见 = 净见面(o.见面)
    if (Object.keys(见).length) 出.见面 = 见
    var 主 = 净主动(o.主动)
    if (Object.keys(主).length) 出.主动 = 主
    return 出
  }
  function 读账本(变量) {
    var raw = 变量 && 变量[账本键]
    if (是对象(raw)) return 净账本(raw)
    if (typeof raw === 'string' && raw.trim()) {
      try { return 净账本(JSON.parse(raw)) } catch (e) { }
    }
    return 净账本(null)
  }
  function 账本入补丁(账本, 变量, 补丁) {
    var 新 = JSON.stringify(账本)
    var 旧 = 变量 && 变量[账本键]
    var 旧文 = typeof 旧 === 'string' ? 旧 : (是对象(旧) ? JSON.stringify(净账本(旧)) : '')
    if (新 !== 旧文) 补丁[账本键] = 新
  }
  function 回执加(账本, 键) {
    var k = 文本(键)
    if (!k || 账本.回执[k]) return false
    账本.回执[k] = 1
    var 键们 = Object.keys(账本.回执)
    if (键们.length > 回执上限) {
      for (var i = 0; i < 键们.length - 回执上限; i++) delete 账本.回执[键们[i]]
    }
    return true
  }

  /* ---------- 变量声明 / 后果 ---------- */
  function 数值边界值(值) {
    // 导出的范围数组以 null 表示未填，旧作者表单也可能留下空字符串。
    if (typeof 值 !== 'number' && (typeof 值 !== 'string' || !值.trim())) return null
    var 界 = Number(值)
    return isFinite(界) ? 界 : null
  }

  function 变量声明表(图) {
    var 表 = Object.create(null)
    var 列 = (图 && Array.isArray(图.变量)) ? 图.变量 : []
    for (var i = 0; i < 列.length; i++) {
      var v = 列[i]
      if (!是对象(v)) continue
      var 名 = 文本(v.名 != null ? v.名 : v.title)
      if (!名) continue
      var 范 = Array.isArray(v.范围) ? v.范围 : (Array.isArray(v.range) ? v.range : [])
      表[名] = {
        类型: v.类型 || v.值类型 || v.type,
        小: 数值边界值(v.最小) ?? 数值边界值(范[0]),
        大: 数值边界值(v.最大) ?? 数值边界值(范[1])
      }
    }
    return 表
  }
  function 夹(名, 值, 表) {
    var d = 表 && 表[名]
    if (!d || typeof 值 !== 'number' || !isFinite(值)) return 值
    if (d.小 != null && isFinite(d.小)) 值 = Math.max(d.小, 值)
    if (d.大 != null && isFinite(d.大)) 值 = Math.min(d.大, 值)
    return 值
  }
  function 应用置位(列, 补丁) {
    if (!Array.isArray(列)) return
    for (var i = 0; i < 列.length; i++) {
      var n = 文本(列[i])
      if (!n || n === '当前节点' || n.indexOf('剧情_') === 0 || n.charAt(0) === '_') continue
      补丁[n] = true
    }
  }
  function 应用关系影响(节点, 看变量, 补丁, 表, 跳过关系) {
    var 列 = (节点 && Array.isArray(节点.关系影响)) ? 节点.关系影响 : []
    for (var i = 0; i < 列.length; i++) {
      var e = 列[i]
      if (!是对象(e)) continue
      var 名 = 文本(e.变量)
      if (!名 || 名 === '当前节点' || 名.indexOf('剧情_') === 0 || 名.charAt(0) === '_') continue
      /* 支线选择已经由页面 `节点关系补丁()` 对目标节点统一结算好感/心墙/关系；
         这里跳过这三类，避免同一次进入加两遍；次数/进度/备件等仍由本函数执行。 */
      if (跳过关系 && /^(好感度|心轴|心墙|关系)_/.test(名)) continue
      var 向 = 文本(e.方向)
      var 声 = 表 && 表[名]
      /* 布尔旗标在导图里是 幅度:true，不能走 Number() 变成 1。
         变量表能查到 boolean 声明时，也接受字符串 'true' / 'false'。 */
      var 布幅 = null
      if (typeof e.幅度 === 'boolean') {
        if (!声 || 文本(声.类型) === 'boolean' || 文本(声.类型) === '') 布幅 = e.幅度
      } else if (声 && 文本(声.类型) === 'boolean' && /^(true|false)$/i.test(文本(e.幅度))) {
        布幅 = 文本(e.幅度).toLowerCase() === 'true'
      } else if (声 && 文本(声.类型) === 'boolean' && (e.幅度 === 0 || e.幅度 === 1)) {
        布幅 = e.幅度 === 1
      }
      if (布幅 !== null) {
        if (向 === '' || 向 === '=' || 向 === '==' || 向 === '设') 补丁[名] = 布幅
        continue
      }
      var 幅 = Number(e.幅度)
      if (!isFinite(幅)) continue
      var 旧 = Object.prototype.hasOwnProperty.call(补丁, 名) ? 补丁[名] : 看变量[名]
      var 现 = Number(旧)
      if (!isFinite(现)) 现 = 0
      var 新 = (向 === '+' || 向 === '+=') ? 现 + 幅 : ((向 === '-' || 向 === '-=') ? 现 - 幅 : 幅)
      补丁[名] = 夹(名, 新, 表)
    }
  }
  function 增减变量(名, 增, 看变量, 补丁, 表) {
    var n = 文本(名)
    if (!n) return
    var 旧 = Object.prototype.hasOwnProperty.call(补丁, n) ? 补丁[n] : 看变量[n]
    var 新 = 数(旧) + 数(增)
    补丁[n] = 夹(n, 新, 表)
  }
  function 应用次数(列, 看变量, 补丁, 表) {
    if (!Array.isArray(列)) return
    for (var i = 0; i < 列.length; i++) {
      var e = 列[i]
      if (typeof e === 'string') { 增减变量(e, 1, 看变量, 补丁, 表); continue }
      if (!是对象(e)) continue
      增减变量(e.变量 || e.名, e.增量 != null ? e.增量 : (e.值 != null ? e.值 : 1), 看变量, 补丁, 表)
    }
  }
  function 应用变更(map, 补丁, 表) {
    if (!是对象(map)) return
    var 键 = Object.keys(map)
    for (var i = 0; i < 键.length; i++) {
      var n = 文本(键[i])
      if (!n) continue
      var v = map[键[i]]
      补丁[n] = (typeof v === 'number') ? 夹(n, v, 表) : v
    }
  }
  function 应用布尔赋值(b, 补丁) {
    if (!是对象(b)) return
    var 名 = ''
    if (Array.isArray(b.路径) && b.路径.length) 名 = 文本(b.路径[b.路径.length - 1])
    else 名 = 文本(b.变量ID || b.变量 || b.名)
    if (名 && typeof b.值 === 'boolean') 补丁[名] = b.值
  }
  function 应用结算(x, 看变量, 补丁, 表, 跳过关系) {
    if (!是对象(x)) return
    应用置位(x.置位, 补丁)
    应用次数(x.次数, 看变量, 补丁, 表)
    应用变更(x.变更, 补丁, 表)
    if (Array.isArray(x.关系影响)) 应用关系影响({ 关系影响: x.关系影响 }, 看变量, 补丁, 表, 跳过关系)
    if (是对象(x.布尔赋值)) 应用布尔赋值(x.布尔赋值, 补丁)
  }
  function 应用边结果(边, 目, 看变量, 补丁, 表, 跳过关系) {
    var 果 = (边 && 是对象(边.结果)) ? 边.结果 : {}
    应用结算(果, 看变量, 补丁, 表, 跳过关系)
    if (边 && 是对象(边.布尔赋值)) 应用布尔赋值(边.布尔赋值, 补丁)
    if (边 && 是对象(边.结算)) 应用结算(边.结算, 看变量, 补丁, 表, 跳过关系)
  }
  function 关系影响含变量(节点, 名) {
    var 列 = (节点 && Array.isArray(节点.关系影响)) ? 节点.关系影响 : []
    for (var i = 0; i < 列.length; i++) {
      if (是对象(列[i]) && 文本(列[i].变量) === 文本(名)) return true
    }
    return false
  }

  /* ---------- 作者字段解析 ---------- */
  function 找节点(图, id) {
    var s = 文本(id)
    if (!s || !图 || !Array.isArray(图.节点)) return null
    for (var i = 0; i < 图.节点.length; i++) {
      var n = 图.节点[i]
      if (n && 文本(n.id) === s) return n
    }
    return null
  }
  function 支线键(节点, a) {
    var t = 文本(a && a.内容 && a.内容.标题) || 文本(节点 && 节点.标题)
    t = t.replace(/^[\s①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳·]+/, '').replace(/[·\s]/g, '')
    return t || '支线'
  }
  function 支线信息(节点) {
    var a = 节点 && 节点.支线
    if (!是对象(a)) return null
    var 键 = 支线键(节点, a)
    var 变 = 是对象(a.变量) ? a.变量 : {}
    var 频 = 是对象(a.频率) ? a.频率 : {}
    var 重 = 是对象(节点.重复) ? 节点.重复 : {}
    var 模 = 文本(频.次数模式) || 文本(重.次数模式)
    if (模 !== '一次' && 模 !== '不限' && 模 !== '限定') {
      模 = 重.可 === false ? '一次' : (数(频.上限 != null ? 频.上限 : 重.上限) > 0 ? '限定' : '不限')
    }
    var 上限 = 模 === '限定' ? Math.max(1, Math.floor(数(频.上限 != null ? 频.上限 : 重.上限) || 1)) : null
    /* 2026-11-26：作者写了「冷却天」才按游戏天数拦；没写就回 0。
       冷却文本里的「3天」只作兜底读法；旧卡没写冷却天时行为不变。 */
    var 冷天 = Math.floor(数(频.冷却天, 0))
    if (!(冷天 > 0)) {
      var 冷文 = 文本(频.冷却)
      var 冷合 = /(\d+)\s*天/.exec(冷文)
      if (冷合) 冷天 = Math.max(0, Math.floor(Number(冷合[1]) || 0))
    }
    var 时变 = 文本(频.时间变量) || 'story_day'
    var 时 = 是对象(a.时间) ? a.时间 : {}
    var 最早天 = Math.max(0, Math.min(999, Math.floor(数(时.最早天, 0))))
    var 最晚天 = Math.max(0, Math.min(999, Math.floor(数(时.最晚天, 0))))
    return {
      定义: a, 键: 键,
      好感: 文本(变.好感), 关系: 文本(变.关系), 旗变量: 文本(变.旗),
      次数变量: 文本(变.次数) || ('次数_' + 键),
      状态变量: 文本(变.状态),
      收束变量: 文本(变.收束),
      锚点旗: Array.isArray(变.锚点旗) ? 变.锚点旗.map(文本).filter(Boolean) : [],
      频率: 频, 重复: 重, 模式: 模, 上限: 上限,
      冷却天: 冷天, 时间变量: 时变, 最早天: 最早天, 最晚天: 最晚天,
      上次变量: 文本(a.上次变量),
      范围: 文本(频.范围) || 文本(重.范围) || '每章'
    }
  }
  function 当前在场(节点, 变量) {
    var 场 = 变量 && 变量.在场
    if (Array.isArray(场)) return 场.map(文本).filter(Boolean)
    if (typeof 场 === 'string' && 场.trim()) return 场.split(/[、,，;；\/\s]+/).map(文本).filter(Boolean)
    var 人 = (节点 && Array.isArray(节点.人物)) ? 节点.人物 : []
    return 人.map(function (p) { return 文本(p && (p.角色 || p)) }).filter(Boolean)
  }
  function 在场过(条件, 当前节点, 变量) {
    var 条 = 条件 || {}
    var 要 = Array.isArray(条.在场) ? 条.在场.map(文本).filter(Boolean) : []
    var 现 = 当前在场(当前节点, 变量)
    if (要.length) {
      for (var i = 0; i < 要.length; i++) if (现.indexOf(要[i]) < 0) return false
    }
    if (条.无第三方 === true) {
      if (要.length) {
        for (var j = 0; j < 现.length; j++) if (要.indexOf(现[j]) < 0) return false
      } else if (现.length > 1) return false
    }
    return true
  }
  function 关系过(当前, 要求) {
    var 档 = 文本(要求)
    if (!档 || 档 === '任意') return true
    var 现 = 关系序[文本(当前)]
    if (现 == null) 现 = 2
    if (档 === '好感以上') return 现 >= 4
    if (档 === '普通以上') return 现 >= 3
    if (档 === '非决裂') return 现 > 0
    if (档 === '亲密') return 现 >= 5
    if (档 === '决裂') return 现 <= 0
    var 目 = 关系序[档]
    if (目 == null) return true
    return 现 >= 目
  }
  function 战斗中(变量) {
    var 战 = 变量 && 变量.战斗_态
    if (!战) return false
    if (typeof 战 === 'string') {
      try { 战 = JSON.parse(战) } catch (e) { return true }
    }
    if (是对象(战)) {
      if (战.结束 != null && String(战.结束).trim() !== '') return false
      if (是对象(战.态) && 战.态.结束 != null && String(战.态.结束).trim() !== '') return false
      return true
    }
    return !!战
  }
  function 否决过(列, 变量) {
    if (!Array.isArray(列)) return false
    for (var i = 0; i < 列.length; i++) {
      var s = 文本(列[i])
      if (!s) continue
      if (s === '战斗中') { if (战斗中(变量)) return true; continue }
      if (s === '危机') { if (变量 && (变量.危机 === true || 变量.危机中 === true)) return true; continue }
      if (变量 && (变量[s] === true || 变量['旗_' + s] === true)) return true
    }
    return false
  }
  function 门槛过(节点, 变量, 图) {
    var 门 = 节点 && 节点.门槛
    if (!是对象(门) || !文本(门.类型) || 门.类型 === '无' || 门.类型 === '无条件') return true
    if (含稳定前件(门)) return 事件信号硬条件(门, 变量, 图)
    if (文本(门.ejs)) return 求EJS(门.ejs, 变量).过
    var 名们 = Array.isArray(门.变量) ? 门.变量 : (文本(门.变量) ? [门.变量] : [])
    if (名们.length) {
      if (门.比较 != null) return 比(变量[文本(名们[0])], 门.比较, 门.值)
      for (var i = 0; i < 名们.length; i++) if (!变量[文本(名们[i])]) return false
      return true
    }
    if (门.类型 === '里程碑') {
      var 成 = 门.成员 || []
      if (!成.length) return false
      if (门.宽严 === '严格') return 变量[文本(成[0])] === true
      for (var j = 0; j < 成.length; j++) if (变量[文本(成[j])] === true) return true
      return false
    }
    return true
  }
  function 组求值(组, 变量, 空组通过) {
    if (!是对象(组)) return { 过: true }
    if (文本(组.手写ejs)) return 求EJS(组.手写ejs, 变量)
    var 行 = Array.isArray(组.条件们) ? 组.条件们.filter(function (x) { return 是对象(x) && 文本(x.变量) }) : []
    if (!行.length) return { 过: 空组通过 !== false }
    function 一行(x) { return 比(变量[文本(x.变量)], x.比较, x.值) }
    var 逐条 = 组.逻辑方式 === '逐条' || 行.some(function (x) { return x.逻辑 === '且' || x.逻辑 === '或' })
    if (逐条) {
      var 且行 = 行.filter(function (x) { return x.逻辑 !== '或' })
      var 或行 = 行.filter(function (x) { return x.逻辑 === '或' })
      var 且过 = 且行.length ? 且行.every(一行) : null
      var 或过 = 或行.length ? 或行.some(一行) : null
      if (且过 === null) return { 过: !!或过 }
      if (或过 === null) return { 过: !!且过 }
      return { 过: !!且过 || !!或过 }
    }
    if (组.组合模式 === '或') return { 过: 行.some(一行) }
    return { 过: 行.every(一行) }
  }
  function 停止过(info, 变量) {
    var 停 = info && info.重复 && info.重复.停止
    if (!是对象(停) || !文本(停.类型) || 停.类型 === '无') return false
    if (停.类型 === '旗标') return !!变量[文本(停.参数)]
    if (停.类型 === '变量') {
      if (是对象(停.参数)) {
        var n = 文本(停.参数.变量)
        return !!n && 数(变量[n]) >= 数(停.参数.值)
      }
      return 求EJS(停.参数, 变量).过
    }
    if (停.类型 === '第N章') return 数(变量 && 变量.章节号) >= 数(停.参数)
    return false
  }
  function 有效状态(节点, 变量, 账本, info) {
    info = info || 支线信息(节点)
    if (!info) return { 状态: '未开始' }
    var 账 = (账本 && 账本.节点 && 账本.节点[节点.id]) || {}
    var 作者 = info.状态变量 ? 文本(变量[info.状态变量]) : ''
    var 账态 = 文本(账.状态)
    var 态 = 作者 || 账态 || '未开始'
    var 今 = info.时间变量 ? 数(变量[info.时间变量]) : 0
    var 截止 = info.最晚天 > 0 && 今 > 0 && 今 > info.最晚天
    if (info.模式 === '一次' && info.旗变量 && 变量[info.旗变量] === true) 态 = '已结束'
    if (info.收束变量 && 变量[info.收束变量] === true) 态 = '已结束'
    if (停止过(info, 变量)) 态 = '已结束'
    if (截止) 态 = '已结束'
    if (作者 === '已结束' || 账态 === '已结束') 态 = '已结束'
    else if (作者 === '进行中' || 账态 === '进行中') 态 = '进行中'
    return { 状态: 态, 作者状态: 作者, 账状态: 账态, 截止: 截止 }
  }
  function 收束过(节点, 变量) {
    var a = 节点 && 节点.支线
    var s = a && a.收束
    if (!是对象(s) || s.启用 !== true) return { 启用: false, 过: false }
    var r = 组求值(s, 变量, false)
    return { 启用: true, 过: !!r.过, 错: r.错 || '' }
  }
  function 支线内容(图, 变量, 节点) {
    变量 = 读变量(变量)
    var a = 节点 && 节点.支线
    var c = (a && 是对象(a.内容)) ? a.内容 : {}
    var 分流 = Array.isArray(c.分流们) ? c.分流们 : []
    var 默认 = null
    for (var i = 0; i < 分流.length; i++) {
      var x = 分流[i]
      if (!是对象(x)) continue
      var 有件 = 文本(x.手写ejs) || (Array.isArray(x.条件们) && x.条件们.length)
      if (!有件) { if (!默认) 默认 = x; continue }
      if (组求值(x, 变量).过) return { 名: 文本(x.名), 正文: 文本(x.正文), 来源: '分流', 标题: 文本(c.标题) }
    }
    if (默认) return { 名: 文本(默认.名), 正文: 文本(默认.正文), 来源: '默认', 标题: 文本(c.标题) }
    return { 名: '', 正文: 文本(c.正文), 来源: '正文', 标题: 文本(c.标题) }
  }

  function 机会匹配(机会, 节点) {
    var a = 节点 && 节点.支线
    var 题 = 文本(a && a.内容 && a.内容.标题) || 文本(节点 && 节点.标题)
    var 名 = 文本(机会 && 机会.名)
    if (名 && 题 && (名.indexOf(题) >= 0 || 题.indexOf(名) >= 0)) return true
    var 兼容名 = 文本(机会 && 机会.兼容名)
    if (兼容名 && 题 && (兼容名.indexOf(题) >= 0 || 题.indexOf(兼容名) >= 0)) return true
    var 场 = (机会 && Array.isArray(机会.在场)) ? 机会.在场.map(文本).filter(Boolean) : []
    var 侧 = (a && 是对象(a.条件) && Array.isArray(a.条件.在场)) ? a.条件.在场.map(文本).filter(Boolean) : []
    if (场.length && 侧.length) {
      for (var i = 0; i < 场.length; i++) if (侧.indexOf(场[i]) >= 0) return true
    }
    return false
  }
  function 找机会(图, 当前节点id, 节点) {
    var 当前 = 找节点(图, 当前节点id)
    if (!当前 || !Array.isArray(当前.机会点)) return []
    var 出 = []
    for (var i = 0; i < 当前.机会点.length; i++) {
      var o = 当前.机会点[i]
      if (是对象(o) && 机会匹配(o, 节点)) 出.push(o)
    }
    return 出
  }
  function 机会可用(机会, 当前节点, 变量, 账本) {
    if (!是对象(机会)) return { 可用: false, 原因: '机会点无效' }
    var 条 = Array.isArray(机会.开启条件) ? 机会.开启条件 : []
    for (var i = 0; i < 条.length; i++) {
      var r = 求EJS(条[i], 变量)
      if (!r.过) return { 可用: false, 原因: '机会条件未满足：' + 文本(条[i]), 错: r.错 || '' }
    }
    var 场 = Array.isArray(机会.在场) ? 机会.在场.map(文本).filter(Boolean) : []
    if (场.length) {
      var 现 = 当前在场(当前节点, 变量)
      if (现.length) {
        var 有 = false
        for (var j = 0; j < 场.length; j++) if (现.indexOf(场[j]) >= 0) { 有 = true; break }
        if (!有) return { 可用: false, 原因: '机会点角色不在场' }
      }
    }
    if (否决过(机会.否决, 变量)) return { 可用: false, 原因: '机会点被否决条件挡住' }
    var 冷 = 机会.冷却
    if (是对象(冷)) {
      var 次 = Math.max(1, Math.floor(数(冷.次) || 1))
      var id = 文本(机会.id) || (文本(机会.名) + '@' + 文本(当前节点 && 当前节点.id))
      var 用 = Math.max(0, Math.floor(数(账本 && 账本.机会 && 账本.机会[id])))
      if (用 >= 次) return { 可用: false, 原因: '机会点冷却中' }
    }
    return { 可用: true }
  }

  /* ---------- 查询 ---------- */
  function 支线状态(图, 变量, 节点id, 当前节点id, 会话, 接受已送达) {
    变量 = 读变量(变量)
    var 节点 = 是对象(节点id) ? 节点id : 找节点(图, 节点id)
    if (!节点) return { 存在: false, 可接: false, 状态: '不存在' }
    var info = 支线信息(节点)
    if (!info) return { 存在: false, 可接: false, 状态: '不是支线', id: 文本(节点.id), 标题: 文本(节点.标题) }
    var 账本 = 读账本(变量)
    var 效 = 有效状态(节点, 变量, 账本, info)
    var 态 = 效.状态
    var 收 = 收束过(节点, 变量)
    var 次 = 数(变量[info.次数变量])
    if (次 <= 0 && 账本.节点[节点.id]) 次 = 数(账本.节点[节点.id].访问)
    var 果 = {
      id: 文本(节点.id), 标题: 文本(节点.标题), 存在: true, 可接: false,
      状态: 态, 次数: 次, 上限: info.上限, 范围: info.范围,
      次数变量: info.次数变量, 状态变量: info.状态变量,
      冷却天: info.冷却天, 时间变量: info.时间变量,
      最早天: info.最早天, 最晚天: info.最晚天,
      上次天: 数(账本.节点[节点.id] && 账本.节点[节点.id].上次天),
      收束: !!收.过, 收束启用: !!收.启用, 收束错: 收.错 || '',
      收束变量: info.收束变量 || '',
      内容: 支线内容(图, 变量, 节点)
    }
    /* 手动入口查询（带当前节点）遇到 手动入口:false 的主动联系：不返回可接，
       防止绕开“她主动送达”的时序；主动资格传 null，不受这条影响。 */
    if (当前节点id) {
      var 手动配 = 主动配置(节点)
      if (手动配 && 手动配.手动入口 === false) {
        果.状态 = '仅主动送达'
        果.原因 = '这条主动联系只能由角色主动送达；普通支线入口不列出手动进入'
        return 果
      }
    }
    if (态 === '已结束') { 果.原因 = 效.截止 ? '已过截止时间' : '已结束（永久关闭）'; return 果 }
    if (收.启用 && 收.过) { 果.状态 = '可收束'; 果.原因 = '收束条件已成立'; return 果 }
    if (态 === '进行中') { 果.原因 = '进行中'; return 果 }
    /* 送达已占用本封额度，接受时只核对本封之前的次数。 */
    var 已用额度 = 次 - (接受已送达 === true ? 1 : 0)
    if (info.模式 === '限定' && info.上限 && 已用额度 >= info.上限) {
      果.状态 = '暂不可用'
      果.原因 = '次数已用完（' + info.范围 + '上限 ' + info.上限 + '）'
      return 果
    }
    /* 2026-11-26：作者显式写了时间/冷却才按游戏天数拦。
       story_day 缺失或为 0 时，不把旧卡误判成「未开始」以外的状态；
       只有作者确实写了最早天/最晚天/冷却天，才要求时间就绪。 */
    var 今 = info.时间变量 ? 数(变量[info.时间变量]) : 0
    if (info.最早天 > 0) {
      if (!(今 > 0)) {
        果.状态 = '暂不可用'
        果.原因 = '剧情时间未就绪（' + info.时间变量 + '）'
        return 果
      }
      if (今 < info.最早天) {
        果.状态 = '暂不可用'
        果.原因 = '尚未到最早时间（第 ' + info.最早天 + ' 天）'
        return 果
      }
    }
    if (info.最晚天 > 0 && 今 > 0 && 今 > info.最晚天) {
      果.状态 = '已结束'
      果.原因 = '已过截止时间（第 ' + info.最晚天 + ' 天）'
      return 果
    }
    if (info.冷却天 > 0 && 今 > 0) {
      var 节点账 = 账本.节点[节点.id]
      var 会 = 文本(会话)
      if (会 && 节点账 && 文本(节点账.会话) && 文本(节点账.会话) !== 会) 节点账 = null
      var 上 = 数(节点账 && 节点账.上次天)
      if (上 > 0 && 今 - 上 < info.冷却天) {
        果.状态 = '暂不可用'
        果.原因 = '冷却中（距上次 ' + (今 - 上) + ' 天，需 ' + info.冷却天 + ' 天）'
        return 果
      }
    }
    var 锚 = (是对象(info.定义) && Array.isArray(info.定义.锚点)) ? info.定义.锚点.map(文本).filter(Boolean) : []
    var 当前 = 文本(当前节点id)
    var 机会们 = 当前 ? 找机会(图, 当前, 节点) : []
    var 机 = null, 机原因 = ''
    if (当前) {
      var 锚中 = 锚.length === 0 || 锚.indexOf(当前) >= 0
      if (!锚中 && !机会们.length) {
        果.状态 = '暂时错过'
        果.原因 = '没有到锚点节点：' + 锚.join(' / ')
        return 果
      }
      if (info.锚点旗.length) {
        var 旗过 = info.定义.锚点语义 === '全部'
          ? info.锚点旗.every(function (f) { return 变量[f] === true })
          : info.锚点旗.some(function (f) { return 变量[f] === true })
        if (!旗过) { 果.状态 = '暂时错过'; 果.原因 = '锚点旗标未满足'; return 果 }
      }
      if (机会们.length) {
        var 当前节点 = 找节点(图, 当前)
        for (var i = 0; i < 机会们.length; i++) {
          var 判 = 机会可用(机会们[i], 当前节点, 变量, 账本)
          if (判.可用) { 机 = 机会们[i]; break }
          机原因 = 判.原因 || '机会点不可用'
        }
        if (!机) { 果.状态 = '暂时错过'; 果.原因 = 机原因 || '当前机会窗口未开启'; return 果 }
      }
    }
    if (!门槛过(节点, 变量, 图)) { 果.状态 = '暂时错过'; 果.原因 = '节点门槛未满足'; return 果 }
    var 条 = (是对象(info.定义.条件)) ? info.定义.条件 : {}
    if (info.好感 && 数(条.好感) > 0 && 数(变量[info.好感]) < 数(条.好感)) {
      果.状态 = '暂时错过'; 果.原因 = '好感不足'; return 果
    }
    if (info.关系 && !关系过(变量[info.关系], 条.关系)) {
      果.状态 = '暂时错过'; 果.原因 = '关系门未满足'; return 果
    }
    var 看场 = 当前 ? 找节点(图, 当前) : null
    if (当前 && !在场过(条, 看场, 变量)) { 果.状态 = '暂时错过'; 果.原因 = '在场条件未满足'; return 果 }
    if (否决过(条.否决, 变量)) { 果.状态 = '暂时错过'; 果.原因 = '被否决条件挡住'; return 果 }
    if (Array.isArray(条.额外旗标)) {
      for (var j = 0; j < 条.额外旗标.length; j++) {
        if (变量[文本(条.额外旗标[j])] !== true) { 果.状态 = '暂时错过'; 果.原因 = '额外旗标未满足'; return 果 }
      }
    }
    var 组 = 组求值(条, 变量)
    if (!组.过) { 果.状态 = '暂时错过'; 果.原因 = '条件组未满足' + (组.错 ? '：' + 组.错 : ''); return 果 }
    果.可接 = true
    果.状态 = '可接'
    果.机会 = 机 || null
    果.入口 = 机 ? '机会点' : '锚点'
    return 果
  }

  function 支线入口(图, 变量, 当前节点id) {
    变量 = 读变量(变量)
    try { 登记目标声明(图, 变量) } catch (e) { }
    var 出 = []
    if (!图 || !Array.isArray(图.节点) || !文本(当前节点id)) return 出
    if (!找节点(图, 当前节点id)) return 出
    var 已画到 = {}
    for (var i = 0; i < (图.连线 || []).length; i++) {
      var l = 图.连线[i]
      if (是对象(l) && 文本(l.从) === 文本(当前节点id) && 文本(l.到)) 已画到[文本(l.到)] = true
    }
    for (var j = 0; j < 图.节点.length; j++) {
      var n = 图.节点[j]
      if (!是对象(n) || !是对象(n.支线) || !文本(n.id)) continue
      if (已画到[文本(n.id)]) continue
      /* 作者把主动联系设为“仅主动送达”时，不在普通支线入口列出手动入口；
         否则玩家可以点入口绕过“她主动来”的时序。默认 true，旧卡不变。 */
      var 主动配 = 主动配置(n)
      if (主动配 && 主动配.手动入口 === false) continue
      var st = 支线状态(图, 变量, n.id, 当前节点id)
      if (!st.可接) continue
      var 机 = st.机会
      出.push({
        id: '支线:' + 文本(n.id),
        到: 文本(n.id),
        文本: (机 && 文本(机.名)) || st.标题,
        可选: true,
        支线: true,
        机会id: 机 ? 文本(机.id) : null,
        边id: null,
        说明: '支线：' + st.状态,
        状态: st.状态,
        内容: st.内容
      })
    }
    return 出
  }

  function 支线视图(图, 变量, 当前节点id) {
    变量 = 读变量(变量)
    var 节点们 = []
    if (图 && Array.isArray(图.节点)) {
      for (var i = 0; i < 图.节点.length; i++) {
        var n = 图.节点[i]
        if (是对象(n) && 是对象(n.支线)) 节点们.push(支线状态(图, 变量, n.id, 当前节点id))
      }
    }
    return { 节点: 节点们, 入口: 支线入口(图, 变量, 当前节点id) }
  }

  function 支线巡检核心(图, 变量) {
    var 账本 = 读账本(变量)
    var 补丁 = {}
    var 状态们 = []
    if (!图 || !Array.isArray(图.节点)) return { 补丁: 补丁, 状态们: 状态们 }
    for (var i = 0; i < 图.节点.length; i++) {
      var n = 图.节点[i]
      if (!是对象(n) || !是对象(n.支线)) continue
      var info = 支线信息(n)
      if (!info) continue
      var 效 = 有效状态(n, 变量, 账本, info)
      var 收 = 收束过(n, 变量)
      var 结束 = 效.状态 === '已结束'
      var 原因 = 结束 ? (效.截止 ? '已过截止时间' : '已结束') : ''
      if (!结束 && 收.启用 && 收.过) { 结束 = true; 原因 = '收束' }
      if (!结束 && 停止过(info, 变量)) { 结束 = true; 原因 = '重复停止' }
      if (!结束 && info.模式 === '一次' && info.旗变量 && 变量[info.旗变量] === true) { 结束 = true; 原因 = '一次性已发生' }
      if (结束) {
        if (info.状态变量 && 变量[info.状态变量] !== '已结束') 补丁[info.状态变量] = '已结束'
        /* 作者可见的永久收束旗标：与账本同步写一次，避免「账本已结束、变量还是 false」。 */
        if (info.收束变量 && 变量[info.收束变量] !== true) 补丁[info.收束变量] = true
        var 账 = 账本.节点[n.id] || { 状态: '未开始', 访问: 0, 最近: '' }
        if (账.状态 !== '已结束') {
          账.状态 = '已结束'
          账.最近 = 原因
          账本.节点[n.id] = 账
        }
      }
      var 看 = 合并视图(变量, 补丁)
      看[账本键] = JSON.stringify(账本)
      var st = 支线状态(图, 看, n.id, null)
      st.结束原因 = 原因
      状态们.push(st)
    }
    账本入补丁(账本, 变量, 补丁)
    return { 补丁: 补丁, 状态们: 状态们 }
  }

  /* 对页面公开的巡检：读分组树、写回真实宿主路径。
     返回值里的 补丁 已经按作者对象分组；页面直接 api.variables.merge 即可。 */
  function 支线巡检(图, 变量) {
    var 原变量 = 变量
    var 看 = 读变量(变量)
    try { 登记目标声明(图, 看) } catch (e) { }
    var 果 = 支线巡检核心(图, 看)
    var 写 = 写变量补丁结果(果.补丁, 原变量)
    果.补丁 = 写.好 ? 写.补丁 : {}
    if (!写.好) 果.错 = 写.错
    return 果
  }

  /* ---------- 选择事务的纯计算 ----------
     请求：{ 从, 到, 边id, 选项, 支线, 机会id }
     返回：{ 好, 重复, 补丁, 到, 状态, 内容, 原因, 结果, 重复键 }
     补丁合并进现有「选一条」的同一个 api.variables.merge；不另开事务。 */
  function 支线选择(图, 变量, 请求) {
    请求 = 是对象(请求) ? 请求 : {}
    var 原变量 = 是对象(变量) ? 变量 : {}
    变量 = 读变量(原变量)
    try { 登记目标声明(图, 变量) } catch (e) { }
    var 会话 = 文本(请求.会话)
    var 主动请求 = 请求.主动 === true || 文本(请求.来源) === '主动联系'
    var 声明 = 变量声明表(图)
    var 巡检 = 支线巡检核心(图, 变量)
    var 补丁 = Object.assign({}, 巡检.补丁)
    var 看变量 = 合并视图(变量, 补丁)
    /* 所有返回出口统一把内部裸名补丁投影回作者分组；歧义时明确失败，
       不把裸键写到宿主顶层。 */
    function 交(果) {
      if (!果 || typeof 果 !== 'object') return 果
      var 写 = 写变量补丁结果(果.补丁 || {}, 原变量)
      if (!写.好) return { 好: false, 补丁: {}, 原因: 写.错, 错: 写.错 }
      果.补丁 = 写.补丁
      return 果
    }
    if (巡检.补丁[账本键]) 看变量[账本键] = 巡检.补丁[账本键]
    var 账本 = 读账本(看变量)
    var 从 = 文本(请求.从) || 文本(看变量.当前节点)
    var 到 = 文本(请求.到)
    var 边id = 文本(请求.边id)
    var 选项 = 文本(请求.选项)
    var 源 = 找节点(图, 从)
    var 目 = 找节点(图, 到)
    if (!目) return 交({ 好: false, 补丁: 补丁, 原因: '目标节点不存在' })
    var 侧进入 = 是对象(目.支线)
    var 由完成信号结算 = !!图.事件信号定义?.[目.id]
    var 末轮布尔键 = Object.keys(图.事件完成布尔表?.[目.id] || {})
    var 进入前布尔 = Object.fromEntries(末轮布尔键.filter(k => Object.hasOwn(补丁, k)).map(k => [k, 补丁[k]]))
    function 保留完成权限() {
      for (const k of 末轮布尔键) {
        if (Object.hasOwn(进入前布尔, k)) 补丁[k] = 进入前布尔[k]
        else delete 补丁[k]
      }
    }
    var 离侧 = 是对象(源 && 源.支线) && 文本(源.id) !== 到
    var 主动配 = null
    var 主动条 = null
    if (主动请求) {
      主动配 = 主动配置(目)
      if (!主动配) return 交({ 好: false, 补丁: 补丁, 原因: '目标不是主动联系支线' })
      主动条 = 主动状态条目(账本, 目.id, 会话)
      if (!主动条 || 主动条.状态 !== '已送达') {
        return 交({ 好: false, 补丁: 补丁, 原因: '没有已送达的主动联系（或已婉拒 / 已失效）' })
      }
      var 过期 = 主动过期原因(主动配, 看变量, 数(看变量[主动配.时间变量]))
      if (过期) return 交({ 好: false, 补丁: 补丁, 原因: 过期 })
    }
    var 记录当前 = 文本(看变量.当前节点)
    if (记录当前 && 从 && 记录当前 !== 从) {
      if (记录当前 === 到) return 交({ 好: true, 重复: true, 补丁: 补丁, 到: 到, 状态: 侧进入 ? '进行中' : '' })
      return 交({ 好: false, 补丁: 补丁, 原因: '当前节点已变化' })
    }
    var 边 = null
    if (边id) {
      var 线们 = Array.isArray(图 && 图.连线) ? 图.连线 : []
      for (var i = 0; i < 线们.length; i++) {
        if (是对象(线们[i]) && 文本(线们[i].id) === 边id) { 边 = 线们[i]; break }
      }
    }
    if (!边 && 源 && 目) {
      var 候 = []
      for (var j = 0; j < (图.连线 || []).length; j++) {
        var l = 图.连线[j]
        if (是对象(l) && 文本(l.从) === 从 && 文本(l.到) === 到) 候.push(l)
      }
      if (候.length === 1) 边 = 候[0]
      else if (候.length > 1 && 选项) {
        for (var k = 0; k < 候.length; k++) if (文本(候[k].选项) === 选项) { 边 = 候[k]; break }
      }
    }
    if (边) {
      var 判边 = { 过: true }
      if (根.引擎 && typeof 根.引擎.求值 === 'function') 判边 = 根.引擎.求值(边.条件, 看变量, undefined, 图)
      if (判边 && 判边.过 !== true) return 交({ 好: false, 补丁: 补丁, 原因: '连线条件不满足' })
    }
    if (侧进入) {
      var 机id = 文本(请求.机会id)
      var 机 = null
      if (机id && 源 && Array.isArray(源.机会点)) {
        for (var m = 0; m < 源.机会点.length; m++) {
          if (是对象(源.机会点[m]) && 文本(源.机会点[m].id) === 机id) { 机 = 源.机会点[m]; break }
        }
      }
      /* 作者画了真实边：以边为准，不再要求锚点命中；虚拟入口才按锚点/机会点判。
         主动联系接受：玩家已收到来信，位置不是门槛；仍走同一套好感/关系/条件/时间/次数门。 */
      var st = 主动请求
        ? 支线状态(图, 看变量, 目.id, null, 会话, true)
        : 支线状态(图, 看变量, 目.id, 边 ? null : 从)
      if (!st.可接) return 交({ 好: false, 补丁: 补丁, 状态: st.状态, 原因: st.原因 || st.状态 })
      if (!机 && !边 && st.机会) 机 = st.机会
      if (机) {
        var 机判 = 机会可用(机, 源, 看变量, 账本)
        if (!机判.可用) return 交({ 好: false, 补丁: 补丁, 状态: '暂不可用', 原因: 机判.原因 || '机会点不可用' })
      }
      var 次值 = 数(看变量[st.次数变量])
      var 账前 = 账本.节点[目.id] || { 状态: '未开始', 访问: 0, 最近: '' }
      var 访问 = Math.max(0, Math.floor(数(账前.访问)))
      var 键 = '支线进入|' + 从 + '|' + 目.id + '|' + (机 ? 文本(机.id) : '锚点') + '|' + 次值 + '|' + 访问
      if (账本.回执[键] || (文本(看变量.当前节点) === 目.id && 账前.状态 === '进行中')) {
        账本入补丁(账本, 变量, 补丁)
        return 交({ 好: true, 重复: true, 补丁: 补丁, 到: 目.id, 状态: '进行中', 内容: 支线内容(图, 看变量, 目) })
      }
      补丁.当前节点 = 目.id
      var 目信息 = 支线信息(目)
      var 今天 = 目信息 ? 数(看变量[目信息.时间变量]) : 0
      var 账新 = { 状态: '进行中', 访问: 访问 + 1, 最近: 键 }
      /* 2026-11-26 候选：真正进入这次支线时才记「上次见面天」。
         只在作者写了 冷却天、且当前有有效游戏天时写；旧卡不多一个键。 */
      if (目信息 && 目信息.冷却天 > 0 && 今天 > 0) 账新.上次天 = 今天
      if (会话) 账新.会话 = 会话
      /* 主动联系接受：邀请状态从「已送达」推进到「已接受」，
         并写作者可见的接受变量（如果作者配了）。 */
      var 目主动配 = 主动配置(目)
      if (主动请求 && 主动条) {
        主动条.状态 = '已接受'
        记来信事件答复(图, 看变量, 目.id, '已接受', 补丁)
        主动条.接受天 = 今天
        主动条.会话 = 会话 || 主动条.会话
        主动条.键 = '主动联系接受|' + 目.id + '|' + (今天 || 0)
        if (!账本.主动) 账本.主动 = {}
        账本.主动[目.id] = 主动条
        if (主动配 && 主动配.接受变量) 补丁[主动配.接受变量] = true
        if (主动配 && 主动配.上次联系变量) 补丁[主动配.上次联系变量] = 今天
      }
      /* 进入主动联系支线也算一次见面；只有配了主动联系的节点才记，
         旧卡账本不会多键。 */
      if (目主动配 && 今天 > 0) 主动记见面(账本, 目, 目主动配, 今天, 会话)
      账本.节点[目.id] = 账新
      回执加(账本, 键)
      if (机) {
        var oid = 文本(机.id) || (文本(机.名) + '@' + 从)
        账本.机会[oid] = Math.max(0, Math.floor(数(账本.机会[oid]))) + 1
      }
      应用置位(目.置位, 补丁)
      应用结算(目.结算, 看变量, 补丁, 声明, 由完成信号结算)
      /* 好感/心墙/关系由页面 `节点关系补丁()` 统一结算一次；这里只做其余关系影响。 */
      应用关系影响(目, 看变量, 补丁, 声明, true)
      if (!关系影响含变量(目, st.次数变量)) {
        if (主动请求 && 主动条) {
          /* 主动来信的卡片次数已在「领取」时对齐到送达序号（1/2/…）。
             接受只补齐旧档/旧待处理信的差额，不再 +1；这样接受、婉拒、改期
             三种选择对作者次数只产生同一份语义，刷新/重复点击也不会重计。 */
          var 应计 = Math.max(0, Math.floor(数(主动条.次数)))
          var 现计 = 数(Object.prototype.hasOwnProperty.call(补丁, st.次数变量) ? 补丁[st.次数变量] : 看变量[st.次数变量])
          if (应计 > 0 && 应计 > 现计) 补丁[st.次数变量] = 夹(st.次数变量, 应计, 声明)
        } else {
          增减变量(st.次数变量, 1, 看变量, 补丁, 声明)
        }
      }
      if (st.状态变量) 补丁[st.状态变量] = '进行中'
      if (目.状态变量) 补丁[目.状态变量] = '进行中'
      if (边) 应用边结果(边, 目, 看变量, 补丁, 声明, 由完成信号结算)
      保留完成权限()
      账本入补丁(账本, 变量, 补丁)
      return 交({ 好: true, 到: 目.id, 补丁: 补丁, 状态: '进行中', 内容: 支线内容(图, 看变量, 目), 入口: 机 ? 文本(机.id) : (主动请求 ? '主动联系' : '锚点'), 重复键: 键, 主动状态: 主动条 ? 主动条.状态 : '', 会话: 会话 })
    }
    if (!边) return 交({ 好: false, 补丁: 补丁, 原因: '连线不存在或未指定' })
    var 边计 = Math.max(0, Math.floor(数(账本.边[文本(边.id)])))
    var 键2 = '边|' + 文本(边.id) + '|' + 从 + '|' + 到 + '|' + 选项 + '|' + 边计
    if (账本.回执[键2]) {
      账本入补丁(账本, 变量, 补丁)
      return 交({ 好: true, 重复: true, 补丁: 补丁, 到: 到, 结果: 边.结果 || null })
    }
    补丁.当前节点 = 到
    /* 主线段也执行目标节点的进入副作用，并用节点账本记录「已进入」。
       支线目标在上面单独分支结算；这里只处理非支线目标。
       同一节点第二次从别的边进入时，一次性事件不重复结算；重复.可 === true
       的节点才允许下一次进入重新结算。同一条边的重复点击仍由上面的边回执挡住。 */
    var 目账前 = 账本.节点[目.id] || { 状态: '未开始', 访问: 0, 最近: '' }
    var 目访问 = Math.max(0, Math.floor(数(目账前.访问)))
    var 目重 = (目 && 是对象(目.重复)) ? 目.重复 : {}
    var 目可重 = 目重.可 === true || 文本(目重.可).toLowerCase() === 'true'
    var 有进入效果 = (Array.isArray(目.置位) && 目.置位.length) ||
      (是对象(目.结算) && Object.keys(目.结算).length) ||
      (Array.isArray(目.关系影响) && 目.关系影响.length) ||
      !!文本(目.状态变量)
    if (有进入效果 && (目访问 <= 0 || 目可重)) {
      var 入键 = '节点进入|' + 文本(目.id) + '|' + 目访问
      账本.节点[目.id] = { 状态: '进行中', 访问: 目访问 + 1, 最近: 入键 }
      应用置位(目.置位, 补丁)
      应用结算(目.结算, 看变量, 补丁, 声明, 由完成信号结算)
      /* 好感/心墙/关系由页面 `节点关系补丁()` 统一结算一次；这里只做其余关系影响。 */
      应用关系影响(目, 看变量, 补丁, 声明, true)
      if (目.状态变量) 补丁[目.状态变量] = '进行中'
    }
    应用边结果(边, 目, 看变量, 补丁, 声明, 由完成信号结算)
    保留完成权限()
    账本.边[文本(边.id)] = 边计 + 1
    回执加(账本, 键2)
    if (离侧 && 源) {
      var 源信息 = 支线信息(源)
      if (源信息) {
        var 源效 = 有效状态(源, 看变量, 账本, 源信息)
        if (源效.状态 !== '已结束') {
          var 源账 = 账本.节点[源.id] || { 状态: '未开始', 访问: 0, 最近: '' }
          源账.状态 = '空闲'
          源账.最近 = 键2
          账本.节点[源.id] = 源账
          if (源信息.模式 === '一次' && 源信息.旗变量) 补丁[源信息.旗变量] = true
          if (源信息.状态变量) 补丁[源信息.状态变量] = (源信息.模式 === '一次') ? '已结束' : '未开始'
        }
        if (源.状态变量) 补丁[源.状态变量] = '已完成'
      }
    }
    var 态 = 边.结果 && 文本(边.结果.状态)
    if (态 && 目) {
      var 目态键 = 文本(目.状态变量) || ('事件_' + 文本(目.标题) + '_状态')
      if (态 !== '进行中' || !文本(看变量[目态键])) 补丁[目态键] = 态
    }
    账本入补丁(账本, 变量, 补丁)
    return 交({ 好: true, 到: 到, 补丁: 补丁, 结果: 边.结果 || null, 重复键: 键2 })
  }

  /* ============================================================
     主动联系运行时（2026-11-26）
     ------------------------------------------------------------
     只驱动作者已配的 节点.支线：频率.主动 / 主动联系.启用。
     发现与交付发生在页面自己的安全点（节点进入 / 队列空 / 读档后），
     不设计时器、不常驻后台、不发系统通知、不新开服务器。

     作者字段：
       支线.频率.主动         true 才启用（旧卡没有这个键 = 不启用）
       支线.频率.冷却天       上次进入/上次主动送达后的天数门槛
       支线.频率.时间变量     story_day（缺省）
       支线.时间.最早天/最晚天
       支线.上次变量          作者自己的「上次见面」状态（可选，只读门槛）
       支线.主动联系 {        可选；不写就按 频率.主动 的默认口径
         启用, 角色, 未见天, 冷却天, 次数上限, 时间变量,
         可见阶段, 阶段语义, 截止, 优先级,
         上次见面变量, 上次主动联系变量, 接受变量, 婉拒变量, 婉拒后可再邀,
         接受选项, 婉拒选项, 人物, 演出, 场景, 标题, 正文, 台词们,
         来信: { 标题, 正文, 人物, 演出, 场景, 台词们 }
       }

     账本只加两个可选映射（旧卡没有就不写）：
       _支线运行.见面[角色] = { 天, 节点, 会话 }
       _支线运行.主动[节点] = { 状态:已送达/已接受/已婉拒/已失效,
                                 送达天, 接受天, 婉拒天, 次数, 会话, 键 }
     ============================================================ */
  function 主动数组(x) { return Array.isArray(x) ? x : [] }
  function 主动对象(x) { return 是对象(x) ? x : {} }
  function 主动规整人物(列, 角) {
    var 出 = []
    var 源 = 主动数组(列)
    for (var i = 0; i < 源.length; i++) {
      var x = 源[i]
      if (x == null) continue
      if (typeof x === 'string') {
        var s = 文本(x)
        if (s) 出.push({ 角色: s, 主次: '主', 表情: '平静' })
        continue
      }
      if (!是对象(x)) continue
      var 名 = 文本(x.角色 != null ? x.角色 : (x.名 != null ? x.名 : (x.人物 != null ? x.人物 : x.名字)))
      if (!名) continue
      出.push({ 角色: 名, 主次: 文本(x.主次) === '次' ? '次' : '主', 表情: 文本(x.表情) || '平静' })
    }
    if (!出.length && 角) 出.push({ 角色: 文本(角), 主次: '主', 表情: '平静' })
    return 出
  }
  function 主动主角色(节点) {
    var 人 = 主动数组(节点 && 节点.人物)
    var 主 = ''
    for (var i = 0; i < 人.length; i++) {
      var x = 人[i]
      var 角 = 文本(x && (x.角色 != null ? x.角色 : x))
      if (!角) continue
      if (x && 文本(x.主次) === '主') return 角
      if (!主) 主 = 角
    }
    return 主
  }
  function 主动角色们(节点, 配) {
    var 出 = [], 见 = Object.create(null)
    function 加(角) { var s = 文本(角); if (s && !见[s]) { 见[s] = 1; 出.push(s) } }
    var 人 = 主动数组(节点 && 节点.人物)
    for (var i = 0; i < 人.length; i++) {
      var x = 人[i]
      加(x && (x.角色 != null ? x.角色 : x))
    }
    var 配人 = 主动数组(配 && 配.人物)
    for (var j = 0; j < 配人.length; j++) 加(配人[j] && 配人[j].角色)
    if (配 && 配.角) 加(配.角)
    return 出
  }
  function 主动联系定义(节点) {
    var a = 节点 && 节点.支线
    if (!是对象(a)) return null
    if (是对象(a.主动联系)) return a.主动联系
    if (是对象(节点.主动联系)) return 节点.主动联系
    return {}
  }
  function 主动配置(节点) {
    var a = 节点 && 节点.支线
    if (!是对象(a)) return null
    var 联 = 主动联系定义(节点)
    var 频 = 主动对象(a.频率)
    var 开 = (联.启用 != null)
      ? (联.启用 === true || 文本(联.启用).toLowerCase() === 'true')
      : (频.主动 === true || 文本(频.主动).toLowerCase() === 'true')
    if (!开) return null
    var 时 = 主动对象(a.时间)
    var 变 = 主动对象(a.变量)
    var 角 = 文本(联.角色) || 主动主角色(节点) || 文本(a.角色)
    var 时间变量 = 文本(联.时间变量) || 文本(频.时间变量) || 'story_day'
    var 有次数配置 = 文本(频.次数模式) !== '' || 频.可重复 != null || 频.上限 != null
    var 模 = 文本(频.次数模式)
    if (模 !== '一次' && 模 !== '不限' && 模 !== '限定') {
      模 = 频.可重复 === false ? '一次' : (数(频.上限) > 0 ? '限定' : '不限')
    }
    var 上限 = 1
    if (联.次数上限 != null) 上限 = Math.max(1, Math.min(99, Math.floor(数(联.次数上限, 1))))
    else if (模 === '限定') 上限 = Math.max(1, Math.min(99, Math.floor(数(频.上限, 1))))
    else if (模 === '不限' && 有次数配置) 上限 = 0
    var 冷天 = Math.max(0, Math.min(365, Math.floor(数(联.冷却天 != null ? 联.冷却天 : 频.冷却天, 0))))
    var 未见天 = Math.max(0, Math.min(365, Math.floor(数(联.未见天, 0))))
    var 最早天 = Math.max(0, Math.min(999, Math.floor(数(联.最早天 != null ? 联.最早天 : 时.最早天, 0))))
    var 最晚天 = Math.max(0, Math.min(999, Math.floor(数(联.最晚天 != null ? 联.最晚天 : 时.最晚天, 0))))
    var 来信 = 主动对象(联.来信)
    if (!Object.keys(来信).length) 来信 = 主动对象(联.内容)
    var 人物源 = 主动数组(联.人物).length ? 联.人物 : (主动数组(来信.人物).length ? 来信.人物 : 节点.人物)
    var 人物 = 主动规整人物(人物源, 角)
    var 演出 = 主动数组(联.演出).length ? 主动数组(联.演出)
      : (主动数组(来信.演出).length ? 主动数组(来信.演出) : 主动数组(节点.演出))
    var 场景 = 文本(联.场景 != null ? 联.场景 : (来信.场景 != null ? 来信.场景 : 节点.场景))
    var 标题 = 文本(联.标题) || 文本(来信.标题) || 文本(a.内容 && a.内容.标题) || 文本(节点.标题)
    var 正文 = 文本(联.正文) || 文本(联.消息) || 文本(来信.正文)
    var 台词们 = 主动数组(联.台词们).length ? 主动数组(联.台词们) : 主动数组(来信.台词们)
    var 次变 = 文本(联.次数变量) || 文本(变.次数)
    if (!次变) {
      var 线信息 = 支线信息(节点)
      if (线信息) 次变 = 线信息.次数变量
    }
    var 婉拒次数变量 = 文本(联.婉拒次数变量) || 文本(变.婉拒次数)
    var 改期变量 = 文本(联.改期变量) || 文本(变.改期)
    var 改期次数变量 = 文本(联.改期次数变量) || 文本(变.改期次数)
    var 下次联系变量 = 文本(联.下次联系变量) || 文本(变.下次联系)
    var 结束变量 = 文本(联.结束变量) || 文本(变.结束)
    var 婉拒间隔 = Math.max(0, Math.min(365, Math.floor(数(联.婉拒间隔 != null ? 联.婉拒间隔 : 冷天, 0))))
    var 改期间隔 = Math.max(0, Math.min(365, Math.floor(数(联.改期间隔 != null ? 联.改期间隔 : 冷天, 0))))
    var 婉拒上限 = Math.max(0, Math.min(99, Math.floor(数(联.婉拒上限, 0))))
    var 改期上限 = Math.max(0, Math.min(99, Math.floor(数(联.改期上限, 0))))
    /* 旧卡只写了 频率.主动（原本只影响提示语气）时，必须有真实好感门槛，
       并且至少有一个时间门，才进入调度。新作者显式写 主动联系.启用 才放宽。
       这样 T36 这类 主动:true / 好感:0 的旧卡不会凭空多出一封来信。 */
    var 好感门槛 = 数(联.好感 != null ? 联.好感 : (a.条件 && a.条件.好感))
    var 时间门文 = 文本(a.条件 && a.条件.手写ejs) + ' ' + 文本(a.条件 && JSON.stringify(a.条件.条件们 || []))
    var 有主动时间门 = 联.允许无时间门 === true || 未见天 > 0 || 冷天 > 0 || 最早天 > 0 || 最晚天 > 0 ||
      (时间变量 && 时间门文.indexOf(时间变量) >= 0)
    var 显式 = 联.启用 != null
    return {
      启用: true, 节点: 节点, 角: 角, 人物: 人物, 演出: 演出, 场景: 场景,
      标题: 标题, 正文: 正文, 台词们: 台词们, 来信: 来信, 频率: 频, 时间: 时,
      时间变量: 时间变量, 冷却天: 冷天, 未见天: 未见天, 最早天: 最早天, 最晚天: 最晚天,
      上限: 上限, 次数模式: 模,
      可见阶段: 联.可见阶段 != null ? 联.可见阶段 : a.可见阶段,
      阶段语义: 文本(联.阶段语义) === '全部' ? '全部' : '任一',
      截止: 联.截止 != null ? 联.截止 : a.截止,
      优先级: 数(联.优先级, 0),
      手动入口: 联.手动入口 !== false,
      显式: 显式, 好感门槛: 好感门槛, 有主动时间门: 有主动时间门,
      好感变量: 文本(变.好感),
      关系门槛: 文本(联.关系) || 文本(a.条件 && a.条件.关系),
      关系变量: 文本(变.关系),
      次数变量: 次变,
      婉拒次数变量: 婉拒次数变量,
      改期变量: 改期变量,
      改期次数变量: 改期次数变量,
      下次联系变量: 下次联系变量,
      结束变量: 结束变量,
      婉拒间隔: 婉拒间隔,
      改期间隔: 改期间隔,
      婉拒上限: 婉拒上限,
      改期上限: 改期上限,
      上次见面变量: 文本(联.上次见面变量),
      上次见面日变量: 文本(联.上次见面日变量),
      上次联系变量: 文本(联.上次主动联系变量) || 文本(联.上次联系变量),
      接受变量: 文本(联.接受变量) || 文本(变.接受),
      婉拒变量: 文本(联.婉拒变量) || 文本(变.拒绝),
      改期后可再邀: 联.改期后可再邀 === true,
      婉拒后可再邀: 联.婉拒后可再邀 === true,
      接受选项: 文本(联.选项 && 联.选项.接受) || 文本(联.接受选项) || 文本(a.接受选项) || '回应',
      婉拒选项: 文本(联.选项 && 联.选项.婉拒) || 文本(联.婉拒选项) || 文本(a.拒绝 && a.拒绝.选项) || '先不回',
      改期选项: 文本(联.选项 && 联.选项.改期) || 文本(联.改期选项)
    }
  }
  function 主动状态条目(账本, id, 会话) {
    var 键 = 文本(id)
    if (!键 || !账本 || !是对象(账本.主动)) return null
    var 条 = 账本.主动[键]
    if (!是对象(条)) return null
    var 会 = 文本(会话)
    if (会 && 文本(条.会话) && 文本(条.会话) !== 会) return null
    return 条
  }
  function 主动写见面(账本, 角, 天, 节点id, 会话) {
    var 名 = 文本(角)
    if (!名 || !(数(天) > 0)) return false
    if (!是对象(账本.见面)) 账本.见面 = {}
    var 旧 = 账本.见面[名]
    var 会 = 文本(会话)
    if (是对象(旧) && 数(旧.天) === 数(天) && 文本(旧.节点) === 文本(节点id) && (!会 || !文本(旧.会话) || 文本(旧.会话) === 会)) return false
    账本.见面[名] = { 天: Math.floor(数(天)), 节点: 文本(节点id), 会话: 会 }
    return true
  }
  function 主动记见面(账本, 节点, 配, 天, 会话) {
    var 改 = false
    var 角们 = 主动角色们(节点, 配)
    for (var i = 0; i < 角们.length; i++) {
      if (主动写见面(账本, 角们[i], 天, 节点 && 节点.id, 会话)) 改 = true
    }
    return 改
  }
  function 主动角色表(图) {
    var 表 = Object.create(null)
    if (!图 || !Array.isArray(图.节点)) return 表
    for (var i = 0; i < 图.节点.length; i++) {
      var n = 图.节点[i]
      if (!是对象(n) || !是对象(n.支线)) continue
      var 配 = 主动配置(n)
      if (!配) continue
      var 角们 = 主动角色们(n, 配)
      for (var j = 0; j < 角们.length; j++) {
        if (!表[角们[j]]) 表[角们[j]] = 配.时间变量 || 'story_day'
      }
    }
    return 表
  }
  function 主动扫见面(图, 变量, 当前节点id, 账本, 会话) {
    var 表 = 主动角色表(图)
    var 角们 = Object.keys(表)
    if (!角们.length) return false
    var 当前 = 找节点(图, 当前节点id)
    if (!当前) return false
    var 在 = []
    var 人 = 主动数组(当前.人物)
    for (var i = 0; i < 人.length; i++) {
      var x = 人[i]
      var 角 = 文本(x && (x.角色 != null ? x.角色 : x))
      if (角) 在.push(角)
    }
    var 改 = false
    for (var j = 0; j < 角们.length; j++) {
      if (在.indexOf(角们[j]) < 0) continue
      var 天 = 数(变量[表[角们[j]]])
      if (天 > 0 && 主动写见面(账本, 角们[j], 天, 当前.id, 会话)) 改 = true
    }
    return 改
  }
  function 主动阶段过(值, 变量, 语义) {
    if (值 == null || 值 === '') return { 过: true }
    if (typeof 值 === 'string') {
      var 文 = 文本(值)
      if (!文) return { 过: true }
      if (/getvar\s*\(|&&|\|\||[<>=!]/.test(文)) return 求EJS(文, 变量)
      return { 过: !!(变量[文] || 变量['旗_' + 文]) }
    }
    if (Array.isArray(值)) {
      var 列 = 值.map(文本).filter(Boolean)
      if (!列.length) return { 过: true }
      var 每 = 列.map(function (n) { return !!(变量[n] || 变量['旗_' + n]) })
      return { 过: 语义 === '全部' ? 每.every(Boolean) : 每.some(Boolean) }
    }
    if (是对象(值)) {
      if (文本(值.手写ejs) || Array.isArray(值.条件们)) return 组求值(值, 变量)
      return { 过: true }
    }
    return { 过: true }
  }
  function 主动截止过(值, 变量, 今天) {
    if (值 == null || 值 === '') return { 过: false }
    if (typeof 值 === 'number' || /^\d+$/.test(文本(值))) {
      var 天 = 数(值)
      return { 过: 天 > 0 && 数(今天) > 天, 原因: '已过截止天 ' + 天 }
    }
    if (typeof 值 === 'string') {
      var 文 = 文本(值)
      if (!文) return { 过: false }
      if (/getvar\s*\(|&&|\|\||[<>=!]/.test(文)) {
        var r = 求EJS(文, 变量)
        return { 过: r.过 === true, 原因: r.过 === true ? '截止条件成立' : '' }
      }
      var 真 = !!(变量[文] || 变量['旗_' + 文])
      return { 过: 真, 原因: 真 ? '截止旗标成立：' + 文 : '' }
    }
    if (Array.isArray(值)) {
      var 列 = 值.map(文本).filter(Boolean)
      for (var i = 0; i < 列.length; i++) {
        if (变量[列[i]] || 变量['旗_' + 列[i]]) return { 过: true, 原因: '截止旗标成立：' + 列[i] }
      }
      return { 过: false }
    }
    if (是对象(值)) {
      var r2 = 组求值(值, 变量)
      return { 过: r2.过 === true, 原因: r2.过 === true ? '截止条件成立' : '' }
    }
    return { 过: false }
  }
  function 主动过期原因(配, 变量, 今天) {
    var 截止 = 主动截止过(配.截止, 变量, 今天)
    if (截止.过 === true) return 截止.原因 || '已截止'
    if (配.最晚天 > 0 && 今天 > 配.最晚天) return '已过截止时间（第 ' + 配.最晚天 + ' 天）'
    return ''
  }
  function 主动差(今天, 天) {
    var 今 = 数(今天), 旧 = 数(天)
    if (!(今 > 0) || !(旧 > 0)) return null
    return Math.max(0, 今 - 旧)
  }
  function 主动资格(图, 变量, 账本, 节点, 配, 选项) {
    选项 = 主动对象(选项)
    var 会 = { 可接: false, 节点: 节点, 配置: 配, 原因: '' }
    var st = 支线状态(图, 变量, 节点.id, null, 选项.会话)
    会.支线状态 = st
    if (!st.可接) { 会.原因 = st.原因 || st.状态 || '支线当前不可接'; return 会 }
    var 今天 = 数(变量[配.时间变量])
    if (!(今天 > 0)) { 会.原因 = '剧情时间未就绪（' + 配.时间变量 + '）'; return 会 }
    会.今天 = 今天
    if (!配.有主动时间门) { 会.原因 = '没有配置主动联系时间门（冷却天 / 未见天 / 最早最晚天 / 条件里的时间变量）'; return 会 }
    if (!配.显式 && !(配.好感门槛 > 0)) { 会.原因 = '旧卡只开了「主动」而没有好感门槛；按旧行为不调度'; return 会 }
    if (配.好感门槛 > 0 && 配.好感变量 && 数(变量[配.好感变量]) < 配.好感门槛) {
      会.原因 = '好感不足（' + 数(变量[配.好感变量]) + '/' + 配.好感门槛 + '）'
      return 会
    }
    if (配.关系门槛 && 配.关系变量 && !关系过(变量[配.关系变量], 配.关系门槛)) {
      会.原因 = '关系门未满足（' + 文本(变量[配.关系变量]) + '/' + 配.关系门槛 + '）'
      return 会
    }
    var 阶段 = 主动阶段过(配.可见阶段, 变量, 配.阶段语义)
    if (阶段.过 !== true) { 会.原因 = '可见阶段未满足' + (阶段.错 ? '：' + 阶段.错 : ''); return 会 }
    var 已过期 = 主动过期原因(配, 变量, 今天)
    if (已过期) { 会.原因 = 已过期; return 会 }
    if (配.最早天 > 0 && 今天 < 配.最早天) { 会.原因 = '尚未到最早时间（第 ' + 配.最早天 + ' 天）'; return 会 }
    var 条 = 主动状态条目(账本, 节点.id, 选项.会话)
    if (条 && 条.状态 === '已失效') { 会.原因 = '这条主动联系已失效'; return 会 }
    if (条 && 条.状态 === '已送达') { 会.原因 = '已有待处理来信'; return 会 }
    if (条 && 条.状态 === '已婉拒' && 配.婉拒后可再邀 !== true) { 会.原因 = '玩家已婉拒'; return 会 }
    if (条 && 条.状态 === '已改期' && 配.改期后可再邀 !== true) { 会.原因 = '玩家已改期'; return 会 }
    if (条 && 条.状态 === '已接受') {
      /* 玩家可能在「接受来信 → 进入支线」后又在支线里选了婉拒 / 改天。
         作者把对应变量写在支线边上时，这里按同一份作者配置允许下一封；
         没有这两个变量就保持「已接受」终止，避免接受后重复投递。 */
      var 接受后婉拒 = !!(配.婉拒变量 && 变量[配.婉拒变量] === true && 配.婉拒后可再邀 === true)
      var 接受后改期 = !!(配.改期变量 && 变量[配.改期变量] === true && 配.改期后可再邀 === true)
      if (!接受后婉拒 && !接受后改期) { 会.原因 = '这封主动联系已接受'; return 会 }
    }
    var 下次联系 = 配.下次联系变量 ? 数(变量[配.下次联系变量]) : 0
    if (条 && 条.状态 === '已婉拒' && 数(条.婉拒天) > 0) {
      下次联系 = Math.max(下次联系, 数(条.婉拒天) + 配.婉拒间隔)
    }
    if (条 && 条.状态 === '已改期' && 数(条.改期天) > 0) {
      下次联系 = Math.max(下次联系, 数(条.改期天) + 配.改期间隔)
    }
    if (今天 < 下次联系) { 会.原因 = '最早可在第 ' + 下次联系 + ' 天再次联系'; return 会 }
    var 见面 = (配.角 && 是对象(账本.见面)) ? 账本.见面[配.角] : null
    if (是对象(见面) && 文本(选项.会话) && 文本(见面.会话) && 文本(见面.会话) !== 文本(选项.会话)) 见面 = null
    var 未见 = 见面 ? 主动差(今天, 见面.天) : null
    /* 作者可显式用「上次见面日变量」当真实天数来源；不写时仍用运行时见面账。
       这样同场但没有互动的节点不会被作者变量误写成见面，也不影响旧卡默认。 */
    if (配.上次见面日变量) {
      var 作者见面天 = 数(变量[配.上次见面日变量])
      if (作者见面天 > 0) 未见 = 主动差(今天, 作者见面天)
    }
    会.未见天 = 未见
    if (配.未见天 > 0 && (未见 === null || 未见 < 配.未见天)) {
      会.原因 = 未见 === null
        ? ('还没有「' + (配.角 || '角色') + '」的见面记录')
        : ('距上次见面 ' + 未见 + ' 天，需 ' + 配.未见天 + ' 天')
      return 会
    }
    var 次数 = 条 ? 数(条.次数) : 0
    if (配.上限 > 0 && 次数 >= 配.上限) { 会.原因 = '主动联系次数已用完（' + 次数 + '/' + 配.上限 + '）'; return 会 }
    var 最后联系 = 条 ? Math.max(数(条.送达天), 数(条.接受天), 数(条.婉拒天), 数(条.改期天)) : 0
    var 未联系 = 主动差(今天, 最后联系)
    会.未联系天 = 未联系
    if (配.冷却天 > 0 && 未联系 !== null && 未联系 < 配.冷却天) {
      会.原因 = '主动联系冷却中（距上次 ' + 未联系 + ' 天，需 ' + 配.冷却天 + ' 天）'
      return 会
    }
    if (配.冷却天 > 0) {
      var 上次会 = 数(账本.节点[节点.id] && 账本.节点[节点.id].上次天)
      var 离上次 = 主动差(今天, 上次会)
      if (离上次 !== null && 离上次 < 配.冷却天) {
        会.原因 = '支线冷却中（距上次进入 ' + 离上次 + ' 天，需 ' + 配.冷却天 + ' 天）'
        return 会
      }
    }
    会.可接 = true
    会.次数 = 次数
    会.主动条 = 条 || null
    return 会
  }
  /* ------------------------------------------------------------
     主动来信 · 收到来信时的 BGM
     ------------------------------------------------------------
     只读计算，不写变量、不推进节点、不跑 CG / 结算 / 一次性次数。
     给 来信.界面 补 .bgm：已登记曲名 = 播；null = 显式停止；
     不写这个键 = 沿用当前音乐。

     来源只有两处，且都只认 时机=收到来信：
       ① 主动联系.演出 / 来信.演出：正式 [类型,素材,值,时机] 契约；
          先认 值，值不可播时再用 素材。
       ② 节点.变量触发：动作.类型 BGM / 停止BGM；条件 [变量,比较,值]，
          缺变量不通过。
     曲名必须能在 选项.素材清单.audio.bgm 用正式 引擎.素材路径 找到；
     代号只能经 素材清单.codes 的路径反查同一个键。没有清单或没有
     这条绑定就不声明，不拿节点默认曲、图里的字符串或 #代号 充数。
     演出先给底，变量触发按数组顺序覆盖；未知素材跳过，不盖上一有效项。
     ============================================================ */
  function 主动音轨表(选项) {
    if (!是对象(选项) || !是对象(选项.素材清单)) return null
    var 音 = 选项.素材清单.audio
    return (是对象(音) && 是对象(音.bgm)) ? 选项.素材清单 : null
  }
  function 主动音轨路(表, 名) {
    if (!表 || !名 || !根.引擎 || typeof 根.引擎.素材路径 !== 'function') return ''
    try { return 文本(根.引擎.素材路径(表, 'audio', 'bgm:' + 名)) } catch (e) { return '' }
  }
  function 主动音轨键(表, 引用们) {
    if (!表) return ''
    for (var i = 0; i < 引用们.length; i++) {
      var 引 = 文本(引用们[i])
      if (引 && 主动音轨路(表, 引)) return 引
    }
    var 码表 = 是对象(表.codes) ? 表.codes : null
    if (!码表) return ''
    var 曲表 = 表.audio.bgm
    for (var j = 0; j < 引用们.length; j++) {
      var 路 = 文本(码表[文本(引用们[j])])
      if (!路) continue
      var 键们 = Object.keys(曲表)
      for (var k = 0; k < 键们.length; k++) {
        if (主动音轨路(表, 键们[k]) === 路) return 键们[k]
      }
    }
    return ''
  }
  function 主动演出键(x, 表) {
    return 主动音轨键(表, [文本(x.值), 文本(x.素材)])
  }
  function 主动来信演出音轨(联, 表) {
    var 来信 = 主动对象(联.来信)
    if (!Object.keys(来信).length) 来信 = 主动对象(联.内容)
    var 列们 = [主动数组(联.演出), 主动数组(来信.演出)]
    var 果 = { 有: false, bgm: null }
    for (var a = 0; a < 列们.length; a++) {
      var 列 = 列们[a]
      for (var i = 0; i < 列.length; i++) {
        var x = 列[i]
        if (!是对象(x) || 文本(x.时机) !== '收到来信') continue
        var 型 = 文本(x.类型)
        if (型 === '停止BGM') { 果 = { 有: true, bgm: null }; continue }
        if (型 !== 'BGM') continue
        var 键 = 主动演出键(x, 表)
        if (键) 果 = { 有: true, bgm: 键 }
      }
    }
    return 果
  }
  function 主动条件过(规, 变量) {
    var 组 = 规 && 规.条件
    if (!Array.isArray(组) || !组.length) return false
    for (var i = 0; i < 组.length; i++) {
      var c = 组[i]
      if (!是对象(c) || !文本(c.变量)) return false
      if (!自有(变量, c.变量) || 变量[c.变量] === undefined) return false
      if (!比(变量[c.变量], c.比较, c.值)) return false
    }
    return true
  }
  function 主动来信触发音轨(节点, 变量, 表) {
    var 列 = 主动数组(节点 && 节点.变量触发)
    var 果 = { 有: false, bgm: null }
    for (var i = 0; i < 列.length; i++) {
      var 规 = 列[i]
      if (!是对象(规) || 文本(规.时机) !== '收到来信') continue
      var 动 = 是对象(规.动作) ? 规.动作 : null
      if (!动) continue
      var 型 = 文本(动.类型)
      if (型 !== 'BGM' && 型 !== '停止BGM') continue
      if (!主动条件过(规, 变量)) continue
      if (型 === '停止BGM') { 果 = { 有: true, bgm: null }; continue }
      var 键 = 主动音轨键(表, [文本(动.名称), 文本(动.代号)])
      if (键) 果 = { 有: true, bgm: 键 }
    }
    return 果
  }
  function 主动来信音轨(变量, 节点, 选项) {
    var 表 = 主动音轨表(选项)
    var 果 = 主动来信演出音轨(主动对象(主动联系定义(节点)), 表)
    var 触 = 主动来信触发音轨(节点, 变量, 表)
    if (触.有) 果 = 触
    return 果
  }
  function 主动来信(图, 变量, 节点, 配, 选项, 条) {
    var 内容 = 支线内容(图, 变量, 节点)
    var 来信 = 配.来信 || {}
    var 正文 = 文本(配.正文) || 文本(来信.正文) || 文本(内容.正文)
    var 标题 = 文本(配.标题) || 文本(来信.标题) || 文本(内容.标题) || 文本(节点.标题)
    var 人物 = 主动规整人物(配.人物, 配.角)
    var 主 = null
    for (var i = 0; i < 人物.length; i++) {
      if (人物[i].主次 === '主') { 主 = 人物[i]; break }
    }
    if (!主 && 人物.length) 主 = 人物[0]
    var 角色们 = []
    for (var j = 0; j < 人物.length; j++) {
      if (人物[j].角色 && 角色们.indexOf(人物[j].角色) < 0) 角色们.push(人物[j].角色)
    }
    var 台词们 = []
    var 配词 = 主动数组(配.台词们)
    var 有显式配词 = 配词.length > 0
    if (有显式配词) {
      for (var k = 0; k < 配词.length; k++) {
        var x = 配词[k]
        var 行 = null
        if (typeof x === 'string') {
          var 串文 = 文本(x)
          var 串角 = 文本(配.角)
          var 串情 = 主 ? 主.表情 : ''
          行 = { 种: 'say', who: 串角, mood: 串情, 角色: 串角, 表情: 串情, 文: 串文, 原文: 串文 }
        } else if (是对象(x)) {
          var 种 = 文本(x.种).toLowerCase()
          var 词文 = 文本(x.文) || 文本(x.台词) || 文本(x.正文)
          var 词原 = 文本(x.原文) || 词文
          if (种 === 'narrate' || 种 === '旁白' || 种 === 'narration') {
            行 = { 种: 'narrate', who: '', mood: '', 角色: '', 表情: '', 文: 词文, 原文: 词原 }
          } else if (!种 || 种 === 'say' || 种 === '对话' || 种 === '对白') {
            var 词角 = 文本(x.角色) || 文本(x.who) || 文本(配.角)
            var 词情 = 文本(x.表情) || 文本(x.mood) || (主 ? 主.表情 : '')
            行 = {
              种: 'say',
              who: 词角, mood: 词情, 角色: 词角, 表情: 词情,
              文: 词文, 原文: 词原
            }
          }
        }
        if (!行 || !行.文) continue
        台词们.push(行)
      }
      if (!台词们.length) 有显式配词 = false
    } else if (正文 && 根.引擎 && typeof 根.引擎.解析台词 === 'function') {
      try {
        var 行们 = 根.引擎.解析台词(正文)
        for (var m = 0; m < 行们.length; m++) {
          if (!行们[m] || 行们[m].种 === '元') continue
          台词们.push({
            种: 行们[m].种,
            who: 行们[m].who, mood: 行们[m].mood,
            角色: 行们[m].who, 表情: 行们[m].mood,
            文: 行们[m].文, 原文: 行们[m].原文
          })
        }
      } catch (e) { }
    }
    function 配词阅读行(行) {
      var 角 = 文本(行.who) || 文本(行.角色)
      return 行.种 === 'say' && 角 ? (角 + '：' + 行.文) : 行.文
    }
    function 同配词文本(甲, 乙) {
      return 文本(甲).replace(/\s+/g, '') === 文本(乙).replace(/\s+/g, '')
    }
    function 正文行是配词(原行, 配词) {
      if (!原行 || !配词) return false
      var 原种 = 文本(原行.种).toLowerCase()
      var 配种 = 文本(配词.种).toLowerCase()
      if (原种 === '元' || 原种 === '选项') return false
      if (原种 === 'say' && 配种 !== 'say') return false
      if ((原种 === '旁白' || 原种 === 'narrate') && 配种 !== 'narrate') return false
      var 原角 = 文本(原行.who) || 文本(原行.角色)
      var 配角 = 文本(配词.who) || 文本(配词.角色)
      /* 两边都点名时才比角色；同句话换角色说，不能当成同一份抄录消费。 */
      if (原角 && 配角 && 原角 !== 配角) return false
      if (同配词文本(原行.文, 配词.文)) return true
      /* 旧卡也会把结构行写成「角色：台词」的普通正文，仍按显示文本认。 */
      return 配种 === 'say' && !原角 && 同配词文本(原行.文, 配词阅读行(配词))
    }
    function 正文屏去配词(屏, 配词们, 游标) {
      var 原屏 = 屏 || {}
      var 原文 = 文本(原屏.正文)
      var 未动 = { 屏: 屏, 游标: 游标, 匹配: 0 }
      if (!原文 || 游标 >= 配词们.length || !根.引擎 || typeof 根.引擎.解析台词 !== 'function') return 未动
      var 行们
      try { 行们 = 根.引擎.解析台词(原文) } catch (e) { return 未动 }
      var 删区 = [], 光 = 0, 新游标 = 游标
      for (var i = 0; i < 行们.length; i++) {
        var 行 = 行们[i]
        if (!行) continue
        var 行原 = 文本(行.原文) || 文本(行.文)
        if (!行原) continue
        var 起 = 原文.indexOf(行原, 光)
        /* 定位不到显示行就整屏不动，宁可口头保留重复，也不能误删叙事。 */
        if (起 < 0) return 未动
        var 止 = 起 + 行原.length
        if (新游标 < 配词们.length && 正文行是配词(行, 配词们[新游标])) {
          删区.push([起, 止])
          新游标++
        }
        光 = 止
      }
      if (!删区.length) return 未动
      var 余文 = 原文
      for (var d = 删区.length - 1; d >= 0; d--) 余文 = 余文.slice(0, 删区[d][0]) + 余文.slice(删区[d][1])
      余文 = 余文.replace(/\r/g, '').replace(/^\n+/, '').replace(/\n+$/, '').replace(/\n{3,}/g, '\n\n')
      return { 屏: { 正文: 余文, 界面: 原屏.界面 }, 游标: 新游标, 匹配: 删区.length }
    }
    var 屏们 = []
    var 已拆正文 = false
    if (正文 && 根.引擎 && typeof 根.引擎.拆屏 === 'function') {
      try {
        var 解 = 根.引擎.拆屏(正文)
        已拆正文 = true
        /* 来信正文按既有分屏播放，舞台从外层作者配置和收信音轨声明取。 */
        屏们 = 主动数组(解 && 解.屏们).filter(function (屏) {
          return 屏 && 文本(屏.正文)
        }).map(function (屏) { return { 正文: 屏.正文, 界面: null } })
      } catch (e) { }
    }
    if (!屏们.length && 正文 && !已拆正文) 屏们 = [{ 正文: 正文, 界面: null }]
    if (已拆正文) 正文 = 屏们.map(function (屏) { return 屏.正文 }).join('\n\n')
    if (有显式配词) {
      /* 按既有屏序、屏内显示行顺序消费显式台词；只删已匹配的抄录区段。
          说明和未匹配叙事原样留下，显式台词仍集中一个结构屏播一次。
          游标按次数前进，不用字符串集合去重，因此故意的重复不会被吞。 */
      var 配词游标 = 0
      var 留屏们 = []
      for (var s = 0; s < 屏们.length; s++) {
        var 去重 = 正文屏去配词(屏们[s], 台词们, 配词游标)
        配词游标 = 去重.游标
        if (文本(去重.屏.正文)) 留屏们.push(去重.屏)
      }
      屏们 = 留屏们
      屏们.push({
        正文: 台词们.map(配词阅读行).join('\n'),
        界面: null,
        来信台词: 台词们
      })
    }
    var 界面 = {}
    if (配.场景) 界面.场景 = 配.场景
    if (角色们.length) 界面.在场 = 角色们.slice()
    if (主) { 界面.立绘 = 主.角色; 界面.表情 = 主.表情 || '平静' }
    /* 收到来信的音乐：只给声明，播 / 同曲不重启 / 离场恢复由播放器接。
       没有命中就不写 bgm 键，保持原有「沿用当前音乐」行为。 */
    var 来信音轨 = 主动来信音轨(变量, 节点, 选项)
    if (来信音轨.有) 界面.bgm = 来信音轨.bgm
    var 选项们 = [
      { 文本: 配.接受选项, 动作: '接受', 到: 文本(节点.id), 主动: true, 来源: '主动联系', 节点: 文本(节点.id) },
      { 文本: 配.婉拒选项, 动作: '婉拒', 来源: '主动联系', 保持: true }
    ]
    /* 第三路只在作者显式写了 改期选项 时出现；不写就仍是原来的两键。 */
    if (配.改期选项) {
      选项们.push({ 文本: 配.改期选项, 动作: '改期', 来源: '主动联系', 保持: true })
    }
    return {
      节点: 文本(节点.id), 标题: 标题, 角色: 配.角, 人物: 人物, 场景: 配.场景,
      演出: 配.演出, 正文: 正文, 台词们: 台词们, 屏们: 屏们, 界面: 界面,
      选项: 选项们,
      状态: 条 ? 文本(条.状态) : '已送达',
      送达天: 条 ? 数(条.送达天) : 0,
      次数: 条 ? 数(条.次数) : 0,
      会话: 条 ? 文本(条.会话) : '',
      说明: '这封来信只展示人物与正文，不自动替玩家接受，也不改当前节点；接受/婉拒/改期都必须由玩家显式选择。'
    }
  }
  function 主动候选核心(图, 变量, 选项) {
    选项 = 主动对象(选项)
    var 看 = 读变量(变量)
    var 原账文 = 文本(看[账本键])
    var 账本 = 读账本(看)
    var 会话 = 文本(选项.会话)
    var 当前节点id = 文本(选项.当前节点) || 文本(看.当前节点)
    var 补丁 = {}
    var 见改 = 主动扫见面(图, 看, 当前节点id, 账本, 会话)
    if (见改) {
      var 见文 = JSON.stringify(账本)
      if (见文 !== 原账文) 补丁[账本键] = 见文
      看[账本键] = 见文
    }
    var 待处理 = [], 候选们 = [], 已失效 = false
    if (图 && Array.isArray(图.节点)) {
      for (var i = 0; i < 图.节点.length; i++) {
        var n = 图.节点[i]
        if (!是对象(n) || !是对象(n.支线)) continue
        var 配 = 主动配置(n)
        if (!配) continue
        var 条 = 主动状态条目(账本, n.id, 会话)
        if (条 && 条.状态 === '已送达') {
          var pst = 支线状态(图, 看, n.id, null, 会话)
          var 已过期 = 主动过期原因(配, 看, 数(看[配.时间变量]))
          if (pst.状态 === '已结束' || 已过期) {
            条.状态 = '已失效'
            条.键 = '主动联系失效|' + n.id + '|' + (数(条.送达天) || 0)
            账本.主动[n.id] = 条
            已失效 = true
            continue
          }
          待处理.push({ 节点: n, 配置: 配, 状态: 条, 来信: 主动来信(图, 看, n, 配, 选项, 条) })
          continue
        }
        if (条 && 条.状态 === '已失效') continue
        var 判 = 主动资格(图, 看, 账本, n, 配, 选项)
        if (判.可接) 候选们.push(判)
      }
    }
    候选们.sort(function (a, b) {
      var pa = 数(a.配置.优先级), pb = 数(b.配置.优先级)
      if (pa !== pb) return pb - pa
      var 天a = 数(a.配置.最早天), 天b = 数(b.配置.最早天)
      if (天a !== 天b) return 天a - 天b
      var ia = 文本(a.节点.id), ib = 文本(b.节点.id)
      return ia < ib ? -1 : (ia > ib ? 1 : 0)
    })
    if (已失效) {
      var 失文 = JSON.stringify(账本)
      if (失文 !== 原账文) 补丁[账本键] = 失文
      看[账本键] = 失文
    }
    return {
      好: true, 待处理: 待处理, 候选们: 候选们, 补丁: 补丁, 账本: 账本,
      会话: 会话, 当前节点: 当前节点id, 选项: 选项,
      原因: 待处理.length ? '已有待处理来信' : (候选们.length ? '' : '当前没有可交付的主动联系')
    }
  }
  function 主动联系检查(图, 变量, 选项) {
    var 原变量 = 是对象(变量) ? 变量 : {}
    var 核 = 主动候选核心(图, 原变量, 选项)
    var 写 = 写变量补丁结果(核.补丁 || {}, 原变量)
    if (!写.好) return { 好: false, 错: 写.错, 补丁: {}, 待处理: [], 候选们: [], 原因: 写.错 }
    return {
      好: true, 补丁: 写.补丁, 待处理: 核.待处理, 候选们: 核.候选们,
      当前节点: 核.当前节点, 会话: 核.会话, 原因: 核.原因
    }
  }
  function 主动联系待处理(图, 变量, 选项) {
    var r = 主动联系检查(图, 变量, 选项)
    var 来信们 = []
    for (var i = 0; i < (r.待处理 || []).length; i++) 来信们.push(r.待处理[i].来信)
    return { 好: r.好, 补丁: r.补丁, 来信们: 来信们, 原因: r.原因, 会话: r.会话, 错: r.错 || '' }
  }

  /* 完整宿主回复才推进本轮账本；同一消息的重放与流式增量不写入。 */
  var 事件信号账键 = '_事件信号运行'
  function 是混合末尾控制行(行) {
    var 控制 = /^@@([A-Z])([^@\r\n]{0,850})@@[ \t]*$/.exec(行)
    if (!控制) return false
    var 码表 = 根.输出协议?.语法?.码们
    return 控制[1] === 'P' || (码表 ? !!码表[控制[1]] : /^[FESNTBXGRDKJQHUYLWAZ]$/.test(控制[1]))
  }
  function 解析事件信号(正文) {
    var 行们 = 引擎.去事件信号尾注(String(正文 || '')).trimEnd().split(/\r?\n/), 信号 = null
    for (var i = 行们.length - 1; i >= 0; i--) {
      var 行 = 行们[i]
      if (!行.trim()) continue
      var 匹配 = /^[ \t]*\[(?:\[)?EV([+-])([1-9]\d*)(?:\])?\][ \t]*$/.exec(行)
      if (匹配) {
        if (信号 || !Number.isSafeInteger(Number(匹配[2]))) return null
        信号 = { 开始: 匹配[1] === '+', 编号: Number(匹配[2]) }
        continue
      }
      if (!是混合末尾控制行(行) && !引擎.是回复选项尾行(行)) break
    }
    return 信号
  }
  function 读事件信号账(看) {
    try {
      var 账 = JSON.parse(看[事件信号账键] || 'null')
      if (账 && 账.版本 === 1 && Number.isSafeInteger(账.回复数) && Number.isSafeInteger(账.轮次) &&
          是对象(账.完成)) return 账
    } catch (e) {}
    return { 版本: 1, 回复数: 0, 轮次: 0, 完成: {}, 活动: null, 待续: null }
  }
  function 归事件信号会话(图, 看, 会话) {
    var 账 = 读事件信号账(看)
    if (!图.表白 || !会话 || 账.会话 === 会话) return 账
    var 原会话 = 账.会话 || Object.values(账.表白 || {}).find(项 => 项?.会话)?.会话
    if (!原会话) {
      try { 原会话 = JSON.parse(看._演出素材现场 || 'null')?.会话 } catch (_) {}
    }
    if (原会话 && 原会话 !== 会话) {
      账.轮次 = 0
      delete 账.消息
      delete 账.本轮
      if (图.表白.项[账.活动?.节点]) 账.活动 = null
    }
    账.会话 = 会话
    return 账
  }
  function 含稳定前件(条件) {
    if (!条件 || typeof 条件 !== 'object') return false
    if (条件.类型 === '组合') return 含稳定前件(条件.甲) || 含稳定前件(条件.乙)
    return 条件.类型 === '事件状态' && Object.prototype.hasOwnProperty.call(条件, '事件ID')
  }
  function 事件信号硬条件(条件, 看, 图, 账) {
    if (!条件) return true
    if (文本(条件.ejs) && !含稳定前件(条件)) return 求EJS(条件.ejs, 看).过 === true
    if (条件.类型 === '无' || 条件.类型 === '无条件') return true
    if (条件.类型 === '组合') {
      if (!条件.甲 || !条件.乙 || !['且', '或'].includes(条件.关系)) return false
      var 甲过 = 事件信号硬条件(条件.甲, 看, 图, 账), 乙过 = 事件信号硬条件(条件.乙, 看, 图, 账)
      return 条件.关系 === '且' ? 甲过 && 乙过 : 甲过 || 乙过
    }
    if (条件.类型 === '变量比较' && 读条件变量(看, 条件.变量) === undefined) return false
    var 判 = 引擎.求值(条件, 看, undefined, 图, 账)
    return 判.类型 !== '未知' && 判.过 === true
  }
  function 表白在场(项, 现场) {
    return 项 && Array.isArray(现场?.在场) && 现场.在场.some(名 => 名 === 项.名 || 名 === 项.角色)
  }
  function 表白私下(项, 现场) {
    return 表白在场(项, 现场) && 现场.在场.length === 1 && 项.场所.includes(现场.地点)
  }
  function 事件发送现场(看, 会话, 节点) {
    try {
      var 现场 = JSON.parse(看._演出素材现场 || 'null')
      return 现场?.版本 === 1 && 现场.会话 === 会话 && 现场.节点 === 节点 ? 现场 : null
    } catch (_) { return null }
  }
  function 核事件现场(节点, 现场) {
    var 配置 = 节点?.事件现场
    if (配置 === undefined) return true
    var 地点 = 文本(配置?.地点), 人物 = 文本(配置?.独处角色)
    return !!现场?.回合凭据 && !!(地点 || 人物) && (!地点 || 地点 === 现场.地点) &&
      (!人物 || (Array.isArray(现场.在场) && 现场.在场.length === 1 && 现场.在场[0] === 人物))
  }
  function 回件离开事件现场(节点, 屏们) {
    var 配置 = 节点.事件现场
    return 屏们.some(屏 => 引擎.解析台词(屏.正文).some(行 => {
      if (配置.地点 && 行.种 === '元' && 行.键 === '场景') return 文本(行.文) !== 配置.地点
      if (配置.独处角色 && 行.种 === '元' && 行.键 === '在场') {
        var 在场 = 文本(行.文).split(/[、,，;；/\s]+/).filter(Boolean)
        return 在场.length !== 1 || 在场[0] !== 配置.独处角色
      }
      return !!配置.独处角色 && 行.种 === 'say' && 行.who !== 配置.独处角色
    }))
  }
  function 表白有资格(图, 看, 账, id, 现场) {
    var 项 = 图.表白?.项?.[id]
    if (!项 || !表白私下(项, 现场) || !Object.hasOwn(账.完成, 项.前件) ||
        账.表白?.[id]?.状态) return false
    var 好感 = 看['好感度_' + 项.角色], 心墙 = 看['心墙_' + 项.角色]
    return typeof 好感 === 'number' && 好感 >= 图.表白.好感下限 &&
      (图.表白.心墙上限 == null || (typeof 心墙 === 'number' && 心墙 <= 图.表白.心墙上限))
  }
  function 正式表白台词(项, 现场, 屏们, 判词) {
    var 私下 = 表白私下(项, 现场)
    var 地点 = 现场?.地点
    var 在场 = 现场?.在场 || []
    var 台词 = ''
    for (var 屏 of 屏们) for (var 行 of 引擎.解析台词(屏.正文)) {
      if (行.种 === '元' && 行.键 === '场景') 地点 = 文本(行.文)
      if (行.种 === '元' && 行.键 === '在场') 在场 = 文本(行.文).split(/[、,，;；\/\s]+/).filter(Boolean)
      if (!表白私下(项, { 地点, 在场 })) 台词 = ''
      if (行.种 !== 'say') continue
      if (行.who !== 项.名 && 行.who !== 项.角色) { 私下 = false; continue }
      if (!私下 || !表白私下(项, { 地点, 在场 })) continue
      if (typeof 判词 !== 'function') {
        if (判词.test(行.文)) return true
      } else {
        台词 += 行.文 + '\n'
        if (判词(台词, 项)) return true
      }
    }
    return false
  }
  function 确实发出邀约(台词, 项) {
    var 净 = 值 => 文本(值).replace(/[\p{P}\p{Z}\s]/gu, '')
    var 文 = 净(台词), 开口 = 文.indexOf('我喜欢你')
    if (开口 < 0) return false
    var 邀约 = 文.slice(开口 + '我喜欢你'.length), 原句 = 净(项.邀约原句)
    return Boolean(原句 && 邀约.includes(原句)) ||
      /(?:你愿意|请问你愿意|可以邀请你)(?:(?:和我|跟我|与我)(?:正式)?(?:交往|在一起)|做我的恋人)吗/.test(邀约)
  }
  var 表白答复态 = ['接受', '婉拒', '暂缓']
  function 表白玩家正文(原) {
    return 文本(根.玩家会话操作?.显示用户正文?.(原) ?? 原)
  }
  function 表白待答们(图, 账) {
    return Object.entries(图.表白?.项 || {}).filter(([id]) => ['待答', '暂缓'].includes(账.表白?.[id]?.状态))
  }
  function 玩家表白答复(原, 目标们, 现场, 账, 本轮分类, 前助手消息) {
    var 正文 = 表白玩家正文(原)
    var 当场 = 目标们.filter(([, 项]) => 表白在场(项, 现场))
    if (本轮分类?.原话 === 正文 && 表白答复态.includes(本轮分类.态) && 当场.some(([id]) =>
        id === 本轮分类.id && 账.表白[id].告白消息 === 本轮分类.告白消息 && 账.表白[id].会话 === 本轮分类.邀约会话))
      return { id: 本轮分类.id, 态: 本轮分类.态 }
    var 文 = 正文.replace(/[。！!！]+$/, '')
    var 指名 = 当场.filter(([, 项]) => [项.名, 项.角色].some(名 => 名 && (文.startsWith(名 + '，') || 文.startsWith(名 + ','))))
    if (指名.length > 1) return null
    var 目标 = 指名[0] || (当场.length === 1 ? 当场[0] : null)
    if (!目标) return null
    if (指名.length) 文 = 文.replace(/^[^，,]+[，,]/, '').trim()
    var 原邀约 = 账.表白[目标[0]]
    if (!原邀约.告白消息 || 原邀约.会话 !== 现场.会话) return null
    var 紧邻 = 原邀约.告白消息 === 前助手消息
    // 原话直接承诺以恋人身份与对方相伴，明确程度不同于离开邀约语境后的短答。
    var 恋人承诺 = /^(?:(?:我)?(?:早就|一直)?想(?:亲口)?告诉你[，,：:]\s*)?(?:我)?(?:也)?(?:愿意|同意)以恋人(?:的)?身份(?:陪在你(?:身旁|身边)|陪着你|与你在一起|和你在一起)$/.test(文)
    if (恋人承诺 && 目标们.length === 1 && 当场.length === 1 && (紧邻 || 表白私下(目标[1], 现场))) {
      return { id: 目标[0], 态: '接受' }
    }
    文 = 文.replace(/^(?:我)?也喜欢你[，,。]\s*/, '')
    var 态 = /^(?:我)?(?:也)?(?:愿意|同意)(?:(?:和你|跟你|与你)(?:正式)?(?:交往|在一起)|做你的恋人)$/.test(文) ? '接受'
      : /^(?:对不起[，,])?(?:我)?(?:不愿意|不想|不能)(?:(?:和你|跟你|与你)(?:正式)?)?(?:交往|在一起)$/.test(文) ? '婉拒' : ''
    if (!紧邻) return 指名.length && 态 ? { id: 目标[0], 态 } : null
    if (!态) 态 = /^(?:好(?:啊|呀|的)?|(?:我)?(?:也)?(?:愿意|同意))$/.test(文) ? '接受'
      : /^不$/.test(文) ? '婉拒'
      : /^(?:我)?(?:想|要)(?:再)?(?:想一想|想想|考虑一下|考虑考虑|考虑)$/.test(文) ? '暂缓' : ''
    return 态 ? { id: 目标[0], 态 } : null
  }
  function 表白分类对象(图, 原变量, 现场, 实发, 前助手消息, 前助手正文) {
    var 账 = 读事件信号账(读变量(原变量)), 待答 = 表白待答们(图, 账)
    var 原话 = 表白玩家正文(实发)
    if (!原话 || 玩家表白答复(实发, 待答, 现场, 账, null, 前助手消息)) return null
    var 人们 = 待答.filter(([, 项]) => 表白在场(项, 现场)).map(([id, 项]) => ({
      id, 名: 项.名, 角色: 项.角色, 告白消息: 账.表白[id].告白消息, 邀约会话: 账.表白[id].会话
    }))
    var 净 = 原话.replace(/[。！!！…]+$/, '')
    if (/^(?:我)?(?:也|确实|真的|一直|很|挺)*(?:喜欢|在意|欣赏)你$|^(?:我们|咱们)(?:正式)?交往吧$/.test(净)) return null
    // 已聊到别处时，脱离关系语境的短答仍属于当前话题。
    if (!人们.some(人 => 人.告白消息 === 前助手消息 && 人.邀约会话 === 现场?.会话) &&
        /^(?:好(?:啊|呀|的)?|不|(?:我)?(?:同意|愿意)|(?:我)?(?:想|要|得|先)?(?:再)?(?:想一想|想想|考虑一下|考虑考虑|考虑))$/.test(净) &&
        !/表白|告白|交往|恋人|做我的伴侣|正式在一起/.test(前助手正文 || '')) return null
    return 人们.length ? { 原话, 人们 } : null
  }
  function 表白本轮演法(图, 账, 现场, 实发, 分类, 前助手消息) {
    var 项们 = Object.entries(图.表白?.项 || {})
    var 回复 = 玩家表白答复(实发, 表白待答们(图, 账), 现场, 账, 分类, 前助手消息)
    var 状态演法 = {
      待答: '慎重、耐心',
      暂缓: '体谅、克制',
      婉拒: '尊重、守分寸',
      撤回: '平和、守界'
    }
    var 行们 = []
    for (var [id, 项] of 项们) {
      var 状态 = 账.表白?.[id]?.状态
      if (!状态 || !表白在场(项, 现场)) continue
      var 演法 = Object.hasOwn(状态演法, 状态) ? 状态演法[状态] : ''
      if (状态 === '接受') 演法 = 项.接受演法
      if (回复?.id === id) 演法 = '专注、坦诚'
      if (演法) 行们.push('【' + 项.名 + ' · 表白：' + 状态 + '】' + 演法)
    }
    return 行们.join('\n')
  }
  function 事件信号能开始(图, 看, 账, 目标, 来源, 会话, 顺序边) {
    if (!目标 || !事件信号硬条件(目标.门槛, 看, 图, 账) ||
        (目标.事件现场 !== undefined && !核事件现场(目标, 事件发送现场(看, 会话, 来源)))) return false
    var 边界 = 图.亲密边界?.事件?.[目标.id]
    if (!核亲近事件(图, 目标.id, 来源, 看, 账)) return false
    if (顺序边 && !事件信号硬条件(顺序边.条件, 看, 图, 账)) return false
    var 入边 = (图.连线 || []).filter(l => l.到 === 目标.id)
    var 前件 = 入边.filter(引擎.独立前置线)
    var 组 = 引擎.前置组(前件)
    if (组.length && !组.some(g => g.every(c => 事件信号硬条件(c, 看, 图, 账)))) return false
    var 号 = 图.事件信号编号表[目标.id]
    if (Object.prototype.hasOwnProperty.call(账.完成, 号) && 目标.重复?.可 !== true) return false
    var 当前态 = 文本(看[目标.状态变量])
    if (当前态 === '已失败' || (当前态 === '已完成' && 目标.重复?.可 !== true)) return false
    if (图.表白?.项?.[目标.id]) {
      return !顺序边 && 表白有资格(图, 看, 账, 目标.id, 事件发送现场(看, 会话, 来源))
    }
    var 重复 = 目标.重复
    if (重复?.可 === true) {
      if (重复.上限 && !(Number(看[目标.次数变量]) < 重复.上限)) return false
      var 停止 = 重复.停止
      if (停止?.类型 === '旗标' && 停止.参数 && 看[停止.参数] !== false) return false
      if (停止?.类型 === '变量' && !(Number(看[停止.参数?.变量]) < Number(停止.参数?.值))) return false
      if (停止?.类型 === '第N章' && !(Number(看.章节号) < Number(停止.参数))) return false
    }
    var 主动 = 主动配置(目标)
    if (边界) return !主动 && !顺序边 && 边界.所在 === 来源
    if (主动) return 主动资格(图, 看, 读账本(看), 目标, 主动, { 会话: 会话 }).可接 === true
    if (顺序边) return true
    if (目标.id === 来源 || 图.亲密边界?.事件?.[目标.id]?.所在 === 来源) return true
    var 入口 = 入边.filter(l => !引擎.独立前置线(l))
    if (!入口.length && (前件.length || 含稳定前件(目标.门槛))) return true
    if (!入口.length && 目标.设定库独立事件 === true) return true
    /* 有显式来路的事件由玩家选择、开场或顺序边进入。无来路的支线复用支线硬资格。 */
    return !入口.length && !!支线信息(目标) && 支线状态(图, 看, 目标.id, 来源, 会话).可接 === true
  }
  function 核亲近事件(图, 节点, 来源, 态, 账) {
    if (!图.亲密边界?.声明节点?.includes(节点)) return true
    return 根.Gal亲近边界?.事件可行(图.亲密边界, 节点, 来源, 态, 账) === true
  }
  function 结算亲近事件(图, 项, 账, 看, 补丁) {
    if (!项.对象) return
    var 好键 = '好感度_' + 项.对象, 厌键 = '厌恶_' + 项.对象, 档键 = '关系_' + 项.对象
    if (typeof 看[好键] === 'number') {
      var 好 = 补丁[好键] = Math.max(-99, 看[好键] + 项.好感)
      var 关系 = (图.关系 || []).find(x => x.变量 === 好键)
      var 档 = 引擎.取档位(好, 关系?.档)
      if (档?.名 && typeof 看[档键] === 'string') 补丁[档键] = 档.名
    }
    if (typeof 看[厌键] === 'number') 补丁[厌键] = Math.min(100, 看[厌键] + 项.厌恶)
    if (项.类型 === '故意无视') {
      var 边界后果 = 账.边界后果 ||= {}
      边界后果.拉开 = [...new Set([...(边界后果.拉开 || []), 项.对象])]
    }
  }
  function 事件候选边组(图, 来源, 目标) {
    var 组 = new Map()
    for (var 边 of (图.连线 || [])) {
      if (边.从 !== 来源 || 边.到 !== 目标 || 引擎.独立前置线(边) || 边.完成自动跟进 ||
          边.错过型 || 边.ejs手写 || 边.闪回 || 边.穿越) continue
      var 键 = 边.门 === '与' || 边.与门组 ? '与:' + String(边.与门组 || '') : '或:' + 边.id
      if (!组.has(键)) 组.set(键, [])
      组.get(键).push(边)
    }
    return Array.from(组.values())
  }
  function 事件输入签(输入) {
    var 串 = 输入.map(s => String(s || '').trim()).join('\x01'), 签 = 2166136261
    for (var i = 0; i < 串.length; i++) 签 = Math.imul(签 ^ 串.charCodeAt(i), 16777619)
    return 签
  }
  function 核对唯一地点(图, 值) {
    var 名 = 文本(值)
    if (!名) return null
    var 地点 = (图.自动背景?.地点 || []).filter(项 => 项?.id && 项?.名称 &&
      [项.id, 项.名称, ...(Array.isArray(项.别名) ? 项.别名 : [])].some(n => 文本(n) === 名))
    return 地点.length === 1 ? 地点[0] : null
  }
  function 核对终点(图, 目标, 定义) {
    var 入口 = 核对唯一地点(图, 目标.背景配置?.地点ID || 目标.场景)
    var 场所 = 定义.核对场所
    if (场所 === undefined) return 入口
    if (!Array.isArray(场所) || 场所.length !== 1 || !文本(场所[0])) return null
    var 直 = 核对唯一地点(图, 场所[0])
    if (直) return 直
    // 作者词条可写“门前地点·实际场所”。只承认两个已登记的完整名称或别名。
    var 路径 = 场所[0].split('·')
    if (路径.length !== 2 || !入口 || 核对唯一地点(图, 路径[0])?.id !== 入口.id) return null
    return 核对唯一地点(图, 路径[1])
  }
  function 唯一核对边(图, 看, 账, 来源, 会话, 原话) {
    var 文字 = 文本(原话), 起始 = 找节点(图, 来源)
    var 起点 = 核对唯一地点(图, 起始?.背景配置?.地点ID || 起始?.场景)
    if (!文字 || !起点) return null
    var 可选 = (图.连线 || []).filter(边 => 边.从 === 来源 && 文本(边.选项) === 文字 &&
      !引擎.独立前置线(边) && 事件信号硬条件(边.条件, 看, 图, 账))
    if (可选.length !== 1 || !可选[0].id || 可选[0].门 === '与' || 可选[0].与门组) return null
    var 边 = 可选[0], 目标 = 找节点(图, 边.到), 定义 = 目标 && 图.事件信号定义?.[目标.id]
    if (!定义 || !事件候选边组(图, 来源, 目标.id).some(组 => 组.length === 1 && 组[0] === 边) ||
        !事件信号能开始(图, 看, 账, 目标, 来源, 会话, 边)) return null
    var 号 = 图.事件信号编号表[目标.id]
    if (!Number.isSafeInteger(号) || 目标.类型 !== '事件' || 目标.id === 来源 || 定义.必须成立 || 定义.受管邀请 ||
        目标.重复?.可 === true || 目标.设定库独立事件 || 目标.事件现场 !== undefined || 主动配置(目标) ||
        图.亲密边界?.声明节点?.includes(目标.id) || 图.表白?.项?.[目标.id]) return null
    var 人 = 目标.人物?.length === 1 ? 目标.人物[0] : null
    var 角色 = 文本(typeof 人 === 'string' ? 人 : 人?.角色 || 人?.名)
    var 终点 = 核对终点(图, 目标, 定义)
    return 角色 && 终点 && 起点.id !== 终点.id ? { 边, 号, 起点, 终点, 角色 } : null
  }
  function 核对时已到场(图, 核对, 屏们) {
    var 末地点 = '', 有角色 = false, 末在场 = null
    for (var 屏 of 屏们) for (var 行 of 引擎.解析台词(屏.正文)) {
      if (行.种 === '元' && 行.键 === '场景') {
        末地点 = 核对唯一地点(图, 行.文)?.id
        有角色 = false
        末在场 = null
      }
      if (行.种 === '元' && 行.键 === '在场') 末在场 = 行.文.split(/[、，,]/).map(文本)
      if (行.种 === 'say' && 行.who === 核对.角色 && 文本(行.文)) 有角色 = true
    }
    return 末地点 === 核对.终点.id && 有角色 && (!末在场 || 末在场.includes(核对.角色))
  }
  function 可核对事件开始(图, 原变量, 消息, 现场) {
    var 看 = 读变量(原变量), 账 = 读事件信号账(看), 票 = 账.待核开始
    if (!票 || 账.活动 || 账.待续 || !现场 || 票.消息 !== 消息?.id || 票.会话 !== 消息.conversationId ||
        消息.role !== 'assistant' || 消息.status !== 'complete' || 票.轮次 !== 消息.sequence ||
        账.消息 !== 票.消息 || 账.轮次 !== 票.轮次 || 票.会话 !== 现场.会话 || 票.来源 !== 现场.节点 ||
        票.来源 !== 看.当前节点 || 核对唯一地点(图, 现场.地点)?.id !== 票.地点) return null
    return 票
  }
  function 核对事件开始(图, 原变量, 消息, 玩家, 现场, 摘要) {
    var 票 = 可核对事件开始(图, 原变量, 消息, 现场)
    if (!票 || 摘要 !== 票.摘要 || 玩家?.role !== 'user' || 玩家.status !== 'complete' ||
        玩家.conversationId !== 票.会话 || 玩家.id !== 票.玩家 || 玩家.sequence !== 票.玩家序 ||
        (玩家.turnId && 消息.turnId && 玩家.turnId !== 消息.turnId)) return null
    var 看 = 读变量(原变量), 账 = 读事件信号账(看)
    var 核对 = 唯一核对边(图, 看, 账, 票.来源, 票.会话, 玩家.content)
    if (!核对 || 核对.边.id !== 票.边 || 核对.边.到 !== 票.节点 || 核对.号 !== 票.号 || 核对.终点.id !== 票.地点) return null
    delete 账.待核开始
    账.活动 = { 编号: 核对.号, 节点: 票.节点, 来源: 票.来源, 已演: false, 边: 核对.边.id }
    var 写 = 写变量补丁结果({ [事件信号账键]: JSON.stringify(账) }, 原变量)
    return 写.好 ? 写.补丁 : null
  }

  function 本轮事件提示(图, 原变量, 选项) {
    var 定义 = 图?.事件信号定义, 看 = 读变量(原变量)
    var 来源 = 文本(选项?.当前节点), 会话 = 文本(选项?.会话), 标记 = 文本(选项?.标记)
    if (!定义 || !图.事件信号编号表 || !来源 || !会话 || !标记 || !Array.isArray(选项.输入) ||
        文本(看.当前节点) !== 来源 || !Object.prototype.hasOwnProperty.call(看, 事件信号账键)) return null
    var 账 = 归事件信号会话(图, 看, 会话)
    if (选项.现场) 看 = 合并视图(看, { _演出素材现场: JSON.stringify(选项.现场) })
    var 发送现场 = 选项.现场?.回合凭据 === 标记 ? 事件发送现场(看, 会话, 来源) : null
    var 表白演法 = 表白本轮演法(图, 账, 选项.现场, 选项.输入[0], 选项.表白分类, 选项.前助手消息)
    var 有旧提示 = !!账.本轮
    delete 账.本轮
    var 活动 = 账.活动, 节点 = 活动 && 找节点(图, 活动.节点)
    var 来信 = 节点 && 主动配置(节点) ? 主动状态条目(读账本(看), 节点.id, 会话) : null
    var 状态 = 来信?.状态 || ''
    var 到后继 = 状态 === '已接受' && (图.连线 || []).some(l => l.从 === 活动.节点 && l.到 === 来源)
    var 文 = '', 项们 = []
    if (节点 && 定义[节点.id] && 图.事件信号编号表[节点.id] === 活动.编号 && 状态 !== '已失效' &&
        (!图.表白?.项?.[节点.id] || 表白有资格(图, 看, 账, 节点.id, 选项.现场)) &&
        核事件现场(节点, 发送现场) &&
        (节点.事件现场 === undefined || 事件信号硬条件(节点.门槛, 看, 图, 账)) &&
        核亲近事件(图, 节点.id, 来源, 看, 账) &&
        (来源 === 活动.来源 || 来源 === 活动.节点 || 到后继)) {
      var 项 = 定义[节点.id], 题 = 文本(节点.标题), 号 = 活动.编号
      if (主动配置(节点)) {
        if (活动.已演 === true && ['已接受', '已婉拒', '已改期'].includes(状态)) {
          文 = '【' + 题 + '】答复已记录为' + 状态 + '。' + (状态 === '已接受' ? '' : '留在本场。') +
            '承接此答复后可写 [[EV-' + 号 + ']]。'
        } else if (状态 === '已送达') 文 = '【' + 题 + '】等本封答复。'
      } else if (图.表白?.项?.[节点.id]) {
        var 邀约原句 = 图.表白.项[节点.id].邀约原句
        文 = '【' + 题 + '】获准演出：' + 文本(项.经过) +
          '\n女主亲口说出「我喜欢你」并明确提出交往' +
          (邀约原句 ? '，沿剧本的「' + 邀约原句 + '」' : '') + '，才写 [[EV-' + 号 + ']]。' +
          '邀约说完停下，等玩家自己答复。'
      } else if (活动.已演 === true) {
        文 = '【' + 题 + '】实际完成条件：' + 文本(项.结果) + '；达成才写 [[EV-' + 号 + ']]。'
      } else {
        文 = '【' + 题 + '】获准演出：' + 文本(项.经过)
        var CG = (图.事件CG门控 || []).find(p => p.信号 && !p.来信 && p.节点 === 节点.id)
        if (CG?.代号) 文 += '\n演到对应画面可用 CG：' + CG.代号 + '。'
      }
      if (文) 项们.push([号, 文])
    } else if (!账.待续 || (账.待续.来源 !== 来源 && 账.待续.前置 !== 来源)) {
      var 地点 = 文本(选项?.地点 || 看.剧情_所在 || 找节点(图, 来源)?.场景)
      var 是主线必发 = n => !!(n && (n.主线必发 === true || n.主线优先级 === '必发开头'))
      var 主线候选 = !表白演法 ? (图.节点 || []).filter(function (目标) {
        if (!是主线必发(目标) || !定义[目标.id] || !Number.isSafeInteger(图.事件信号编号表[目标.id])) return false
        if (目标.事件现场 !== undefined && !核事件现场(目标, 发送现场)) return false
        return 事件信号能开始(图, 看, 账, 目标, 来源, 会话, null)
      }) : []
      var 主线首条 = 主线候选.length ? 主线候选[0] : null
      var 候选 = (图.节点 || []).filter(function (目标) {
        if (主线首条 && 目标.id === 主线首条.id) return false
        if (!定义[目标.id] || !Number.isSafeInteger(图.事件信号编号表[目标.id]) ||
            !核事件现场(目标, 发送现场)) return false
        if (事件候选边组(图, 来源, 目标.id).some(g => g.every(边 => 事件信号能开始(图, 看, 账, 目标, 来源, 会话, 边)))) return true
        return (目标.id === 来源 || !目标.场景 || 目标.场景 === 地点 || 图.表白?.项?.[目标.id]) &&
          事件信号能开始(图, 看, 账, 目标, 来源, 会话, null)
      })
      var 当场 = 候选.filter(n => n.id === 来源)
      var 其余 = 候选.filter(n => n.id !== 来源)
      var 轮转 = 其余.length ? 账.回复数 % 其余.length : 0
      var 日常槽 = 主线首条 ? 3 : 4
      var 主线项 = 主线首条 ? (function (目标) {
        var 项 = 定义[目标.id], 号 = 图.事件信号编号表[目标.id]
        return [[号, ['【主线开头·必发切入】' + 目标.标题, 文本(项.起因), 文本(项.必须成立),
          '请将此主线开头引子自然切入当前场景末尾（如短信、敲门、广播或偶遇），随后提议 [[EV+' + 号 + ']]；玩家仍可自由决定如何回应。'].filter(Boolean).join('\n')]]
      })(主线首条) : []
      项们 = 主线项.concat(当场.concat(其余.slice(轮转), 其余.slice(0, 轮转)).slice(0, 日常槽).map(function (目标) {
        var 项 = 定义[目标.id], 号 = 图.事件信号编号表[目标.id]
        return [号, ['【候选】' + 目标.标题, 文本(项.起因), 文本(项.必须成立),
          '成立才提议 [[EV+' + 号 + ']]，获准后演出。'].filter(Boolean).join('\n')]
      }))
    }
    var 现场号 = 项们.map(([号]) => 号).filter(号 => (图.节点 || []).some(目标 =>
      目标.事件现场 !== undefined && 图.事件信号编号表[目标.id] === 号))
    var 待续边 = 账.待续 && (来源 === 账.待续.来源 || 来源 === 账.待续.前置) &&
      (图.连线 || []).find(边 => 边.id === 账.待续.边 && 边.从 === 账.待续.前置 && 边.完成自动跟进 === true)
    var 待续节点 = 待续边 && 找节点(图, 待续边.到)
    if (待续节点?.事件现场 !== undefined && 核事件现场(待续节点, 发送现场) &&
        事件信号能开始(图, 看, 账, 待续节点, 来源, 会话, 待续边)) {
      现场号.push(图.事件信号编号表[待续节点.id])
    }
    if (项们.length || 表白演法 || 现场号.length) {
      var 路径 = 图.事件按需条目
      var 收录 = 路径 ? Array.from(new Map(项们), ([号, 正文]) => {
        var 位置 = 路径[号]
        return [号, typeof 位置 === 'string' ? 位置 : 位置?.路, 正文, 位置?.提示 || '']
      }) : []
      var 内容 = 收录.length && 收录.every(项 => typeof 项[1] === 'string')
        ? { 项: 收录 }
        : { 文: 项们.map(项 => 项[1]).join('\n') }
      var 获准表白 = 项们.map(([号]) => 号).filter(号 => Object.keys(图.表白?.项 || {})
        .some(id => 图.事件信号编号表[id] === 号))
      var 核对 = !活动 && !账.待续 && 发送现场 && 唯一核对边(图, 看, 账, 来源, 会话, 选项.输入[0]);
      var 可核对 = 核对 && 发送现场.地点 === 核对.起点.名称 && 项们.some(([号]) => 号 === 核对.号);
      账.本轮 = { 标记: 标记, 节点: 来源, 签: 事件输入签(选项.输入), 失效: Date.now() + 300000, ...内容,
        ...(可核对 && 选项.前助手消息 ? { 核对边: 核对.边.id, 核对起始消息: 选项.前助手消息 } : {}),
        ...(现场号.length ? { 现场号, 现场行动签: 事件输入签([选项.输入[0]]) } : {}),
        ...(选项.表白分类 ? { 表白分类: { ...选项.表白分类, 前助手消息: 文本(选项.前助手消息) } } : {}),
        ...(获准表白.length ? { 表白号: 获准表白 } : {}),
        ...(表白演法 ? { 表白演法 } : {}) }
    }
    else if (!有旧提示) return null
    return JSON.stringify(账)
  }
  function 准备事件开场(图, 原变量, 开场ID, 会话) {
    var 看 = 读变量(原变量), id = 文本(开场ID)
    if (!id || !文本(会话) || !图?.事件开场 || !Object.prototype.hasOwnProperty.call(图.事件开场, id) ||
        文本(看[事件信号账键])) return null
    var 节点id = 图.事件开场[id]
    if (!图.事件信号定义?.[节点id]) return null
    var 原节点 = 文本(看.当前节点)
    if (原节点 && 原节点 !== 图.起点 && 原节点 !== 节点id) return null
    var 账 = 归事件信号会话(图, 看, 会话), 目标 = 找节点(图, 节点id)
    var 过 = 事件信号能开始(图, 合并视图(看, { 当前节点: 节点id }), 账, 目标, 节点id, 会话, null)
    账.开场 = id
    var 补丁 = { _事件开场ID: id }
    if (过) {
      补丁.当前节点 = 节点id
      账.活动 = { 编号: 图.事件信号编号表[节点id], 节点: 节点id, 来源: 节点id, 已演: false }
    }
    补丁[事件信号账键] = JSON.stringify(账)
    var 写 = 写变量补丁结果(补丁, 原变量)
    return 写.好 ? { 补丁: 写.补丁, 节点: 过 ? 节点id : '' } : null
  }
  function 归开场标签(输入) {
    var 项 = Array.isArray(输入) ? 输入 : (typeof 输入 === 'string' ? 输入.split(/[、,，;；\s]+/) : [])
    return [...new Set(项.filter(t => typeof t === 'string').map(t => t.trim()).filter(Boolean))]
  }
  function 日常标签系数(图, 看, 角色, 别名) {
    var 配置 = 图.开场标签
    if (!配置?.可选?.length) return 1
    var 主角 = new Set(归开场标签(看.主角_标签).filter(t => 配置.可选.includes(t)))
    if (!主角.size) return 1
    var 对方 = new Set(配置.角色?.[角色] || 配置.角色?.[别名] || [])
    var 匹配 = ([甲, 乙]) => (主角.has(甲) && 对方.has(乙)) || (主角.has(乙) && 对方.has(甲))
    var 合计 = 对 => 对.reduce((和, 项) => 和 + (匹配(项) ? 项[2] : 0), 0)
    var 倍率 = Math.round(Math.max(0.5, Math.min(2, 1 + 合计(配置.契合) - 合计(配置.冲突))) * 100) / 100
    var [小, 大] = 图.数值设置?.契合夹 || []
    return Number.isFinite(小) && Number.isFinite(大) && 小 <= 1 && 大 >= 1
      ? Math.max(小, Math.min(大, 倍率)) : 倍率
  }
  /* 关系资格只在新完成的事件上登记，旧完成账和接续读档不会补发。 */
  function 结算事件关系(图, 节点, 活动, 账, 看, 补丁) {
    if (!文本(节点.场景)) return
    var 边 = 活动.边 && (图.连线 || []).find(l => l.id === 活动.边 && l.到 === 节点.id)
    var 效果 = [节点, 节点.结算, 边?.结果, 边?.结算].flatMap(x => Array.isArray(x?.关系影响) ? x.关系影响 : [])
    if (!效果.length) return
    var 人物 = Array.isArray(节点.人物) ? 节点.人物 : []
    var 参与 = new Set(人物.map(x => 文本(x?.角色 || x?.名 || x)))
    for (var 人 of Array.isArray(节点.远程对话) ? 节点.远程对话 : []) 参与.add(文本(人))
    var 作者表 = 变量声明表(图)
    var 单轮上限 = Number(图.数值设置?.单轮好感上限 ?? 10)
    var 新资格 = 是对象(账.关系门) ? Object.assign(Object.create(null), 账.关系门) : Object.create(null)
    for (var 关系 of Array.isArray(图.关系) ? 图.关系 : []) {
      var 好键 = 文本(关系?.变量), 后缀 = /^好感度_(.+)$/.exec(好键)?.[1]
      if (!后缀 || (!参与.has(文本(关系.人物)) && !参与.has(后缀))) continue
      var 墙键 = '心墙_' + 后缀, 档键 = '关系_' + 后缀
      if (!作者表[墙键] && typeof 看[墙键] === 'number') {
        作者表[墙键] = { 类型: 'number', 最小: 0, 最大: 100 }
      }
      var 此人效果 = 效果.map(function (e) {
        if (e && (e.方向 === undefined || e.幅度 === undefined) && typeof e.值 === 'number' && isFinite(e.值)) {
          return { 变量: e.变量, 方向: e.值 < 0 ? '-' : '+', 幅度: Math.abs(e.值) }
        }
        return e
      }).filter(e => (e?.变量 === 好键 || e?.变量 === 墙键) &&
        作者表[e.变量]?.类型 === 'number' && typeof 看[e.变量] === 'number' &&
        typeof e.幅度 === 'number' && isFinite(e.幅度) && ['+', '+=', '-', '-=', '=', '=='].includes(e.方向))
      if (!此人效果.length) continue
      var 候选 = {}
      var 日常事件 = 节点.规模 === '小' && !(节点.属性 || []).includes('里程碑')
      var 系数 = 日常事件 ? 日常标签系数(图, 看, 文本(关系.人物), 后缀) : 1
      var 原范围 = 作者表[好键]
      if (系数 !== 1) 作者表[好键] = { 类型: 'number' }
      应用关系影响({ 关系影响: 此人效果 }, 看, 候选, 作者表)
      作者表[好键] = 原范围
      var 原好 = 看[好键], 原墙 = 看[墙键]
      var 好 = 候选[好键], 墙 = 候选[墙键]
      if (系数 !== 1 && typeof 好 === 'number') {
        if (好 > 原好) 好 = Math.round((原好 + (好 - 原好) * 系数) * 100) / 100
        好 = 夹(好键, 好, 作者表)
      }
      var 资格 = Object.assign({}, 新资格[好键])
      if (好 > 原好 || 墙 < 原墙) {
        var 节点规模 = 文本(节点.规模)
        var 是里程碑 = (节点.属性 || []).includes('里程碑') || 节点规模 === '里程碑'
        if (节点规模 === '中' || 节点规模 === '标准' || !节点规模) 资格.中 = true
        if (节点规模 === '大' || 是里程碑) { 资格.中 = true; 资格.大 = true }
        if (资格.中 || 资格.大) 新资格[好键] = 资格
      }
      var 现墙 = typeof 墙 === 'number' ? Math.min(原墙, 墙) : 原墙
      if (typeof 墙 === 'number') 补丁[墙键] = 现墙
      if (typeof 好 !== 'number') continue
      if (好 > 原好) {
        var 门 = 资格.中 !== true ? 50 : (资格.大 !== true || 现墙 !== 0 ? 80 : 100)
        var 增幅 = isFinite(单轮上限) && 单轮上限 >= 0 ? 单轮上限 : 10
        好 = Math.min(好, 原好 + 增幅, Math.max(原好, 门))
      }
      补丁[好键] = 好
      var 档 = 引擎.取档位(好, 关系.档)
      if (档?.名 && typeof 看[档键] === 'string') 补丁[档键] = 档.名
    }
    if (Object.keys(新资格).length) 账.关系门 = 新资格
  }
  function 解析日常好感信号(原文) {
    var 文 = String(原文 == null ? '' : 原文)
    var 出 = [], 正则 = /^[ \t]*@@H[ \t]+([^\s@]+)[ \t]+([+\-−]?(?:小|中|大|微|轻|重|[123]))(?:[ \t]+([^@\r\n]*))?@@[ \t]*$/gm, m
    while ((m = 正则.exec(文)) !== null) {
      var 名 = 文本(m[1]), 幅原 = 文本(m[2]), 因 = 文本(m[3])
      if (!名 || !幅原) continue
      var 负 = 幅原.charAt(0) === '-' || 幅原.charAt(0) === '−'
      var 净 = 幅原.replace(/^[+\-−]/, '')
      var 档 = (净 === '3' || 净 === '大' || 净 === '重') ? '大' : ((净 === '2' || 净 === '中') ? '中' : '小')
      var 基 = 档 === '大' ? 3 : (档 === '中' ? 2 : 1)
      出.push({ 名: 名, 档: 档, 幅: (负 ? -1 : 1) * 基, 因: 因 })
    }
    return 出
  }
  function 匹配好感关系项(关系表, 名) {
    var 目标 = 文本(名)
    if (!目标 || !Array.isArray(关系表) || !关系表.length) return null
    var 精确 = 关系表.filter(function (r) {
      var 好键 = 文本(r?.变量), 后缀 = /^好感度_(.+)$/.exec(好键)?.[1] || ''
      return 文本(r?.人物) === 目标 || 后缀 === 目标
    })
    if (精确.length === 1) return 精确[0]
    if (目标.length < 2) return null
    var 模糊 = 关系表.filter(function (r) {
      var 人 = 文本(r?.人物), 好键 = 文本(r?.变量), 后缀 = /^好感度_(.+)$/.exec(好键)?.[1] || ''
      return (人 && (人.endsWith(目标) || 人.startsWith(目标))) || (后缀 && (后缀.endsWith(目标) || 后缀.startsWith(目标)))
    })
    return 模糊.length === 1 ? 模糊[0] : null
  }
  function 结算日常好感信号(图, 本轮正文, 屏们, 发送现场, 账, 看, 补丁) {
    var 关系表 = Array.isArray(图?.关系) ? 图.关系 : []
    if (!关系表.length) return false
    var 信号们 = 解析日常好感信号(本轮正文)
    if (!信号们.length) return false
    var 在场 = new Set((Array.isArray(发送现场?.在场) ? 发送现场.在场 : []).map(文本).filter(Boolean))
    for (var 屏 of Array.isArray(屏们) ? 屏们 : []) {
      for (var 行 of 引擎.解析台词(屏?.正文 || '')) {
        if (行.种 === 'say' && !行.玩家代言 && 文本(行.who)) 在场.add(文本(行.who))
        if (行.种 === '元' && 行.键 === '在场' && 文本(行.文)) {
          String(行.文).split(/[、,，;；/\s]+/).map(文本).filter(Boolean).forEach(function (人) { 在场.add(人) })
        }
      }
    }
    var 作者表 = 变量声明表(图)
    var 资格表 = 是对象(账?.关系门) ? 账.关系门 : Object.create(null)
    var 已算 = new Set(), 命中数 = 0
    for (var 项 of 信号们) {
      if (命中数 >= 2) break
      var 关系 = 匹配好感关系项(关系表, 项.名)
      if (!关系) continue
      var 好键 = 文本(关系.变量), 后缀 = /^好感度_(.+)$/.exec(好键)?.[1]
      if (!后缀 || 已算.has(好键) || Object.prototype.hasOwnProperty.call(补丁, 好键)) continue
      var 人名 = 文本(关系.人物)
      if (在场.size > 0 && !在场.has(人名) && !在场.has(后缀) && !在场.has(项.名)) continue
      if (typeof 看[好键] !== 'number') continue
      if (!作者表[好键]) 作者表[好键] = { 类型: 'number', 最小: 0, 最大: 100 }
      var 墙键 = '心墙_' + 后缀, 档键 = '关系_' + 后缀
      var 有墙 = typeof 看[墙键] === 'number'
      if (有墙 && !作者表[墙键]) 作者表[墙键] = { 类型: 'number', 最小: 0, 最大: 100 }
      var 原好 = 看[好键], 原墙 = 有墙 ? 看[墙键] : 0
      var 变 = 项.幅
      if (变 > 0) {
        var 系数 = 日常标签系数(图, 看, 人名, 后缀)
        if (系数 !== 1) 变 = Math.max(1, Math.round(变 * 系数))
        if (有墙 && 原墙 >= 65) 变 = Math.min(变, 1)
        else if (有墙 && 原墙 >= 35) 变 = Math.min(变, 2)
        var 新墙 = 原墙
        if (有墙 && 原墙 > 0 && (项.档 === '中' || 项.档 === '大')) {
          新墙 = Math.max(0, 原墙 - (项.档 === '大' ? 2 : 1))
          if (新墙 < 原墙) 补丁[墙键] = 夹(墙键, 新墙, 作者表)
        }
        var 资格 = 资格表[好键] || {}
        var 门 = 资格.中 !== true ? 50 : (资格.大 !== true || 新墙 !== 0 ? 80 : 100)
        var 新好 = 夹(好键, Math.min(原好 + 变, Math.max(原好, 门)), 作者表)
        补丁[好键] = 新好
      } else if (变 < 0) {
        补丁[好键] = 夹(好键, 原好 + 变, 作者表)
      } else continue
      var 档位 = 引擎.取档位(补丁[好键], 关系.档)
      if (档位?.名 && typeof 看[档键] === 'string') 补丁[档键] = 档位.名
      已算.add(好键)
      命中数++
    }
    return 命中数 > 0
  }
  function 结算日常好感回合(图, 原变量, 消息, 选项) {
    if (!Array.isArray(图?.关系) || !图.关系.length || 消息?.role !== 'assistant' || 消息.status !== 'complete' ||
        typeof 消息.content !== 'string' || !文本(消息.id) || !Number.isSafeInteger(Number(消息.sequence))) return null
    if (选项?.同轮行动 !== true) return null
    var 看 = 读变量(原变量), 会话 = 文本(选项?.会话)
    if (!会话 || 文本(消息.conversationId) !== 会话) return null
    var 账 = 归事件信号会话(图, 看, 会话), 轮次 = Number(消息.sequence)
    if (轮次 <= 账.轮次 || 账.消息 === 文本(消息.id)) return null
    var 本轮正文 = 引擎.还原角色工具正文(消息)?.正文 ?? 消息.content
    var 屏们 = 引擎.拆屏(本轮正文).屏们
    var 发送现场 = 事件发送现场(看, 会话, 文本(选项?.当前节点 || 看.当前节点))
    var 完成补丁 = {}
    if (!结算日常好感信号(图, 本轮正文, 屏们, 发送现场, 账, 看, 完成补丁)) return null
    账.轮次 = 轮次
    账.消息 = 文本(消息.id)
    if (Object.prototype.hasOwnProperty.call(看, 事件信号账键)) 完成补丁[事件信号账键] = JSON.stringify(账)
    var 写 = 写变量补丁结果(完成补丁, 原变量)
    return 写.好 ? { 补丁: 写.补丁 } : null
  }
  function 事件信号回合(图, 原变量, 消息, 选项) {
    var 定义 = 图?.事件信号定义
    if (!定义 || !图.事件信号编号表 || 消息?.role !== 'assistant' || 消息.status !== 'complete' ||
        typeof 消息.content !== 'string' || !文本(消息.id) || !Number.isSafeInteger(Number(消息.sequence))) return null
    var 看 = 读变量(原变量)
    var 会话 = 文本(选项?.会话), 来源 = 文本(选项?.当前节点)
    if (!会话 || 文本(消息.conversationId) !== 会话 || !来源 || 文本(看.当前节点) !== 来源) return null
    var 账 = 归事件信号会话(图, 看, 会话), 轮次 = Number(消息.sequence)
    if (轮次 <= 账.轮次 || 账.消息 === 文本(消息.id)) return null
    var 前一回复 = 账.轮次
    var 发送现场 = 事件发送现场(看, 会话, 来源)
    var 表白本轮已准备 = !!账.本轮?.标记 && 账.本轮.标记 === 发送现场?.回合凭据
    var 本轮表白号 = 表白本轮已准备 && Array.isArray(账.本轮.表白号) ? 账.本轮.表白号 : []
    var 本轮现场号 = 表白本轮已准备 && 账.本轮.节点 === 来源 &&
      Array.isArray(账.本轮.现场号) && 账.本轮.现场行动签 === 事件输入签([选项?.玩家原文])
      ? 账.本轮.现场号 : []
    var 本轮分类 = 表白本轮已准备 && 账.本轮.节点 === 来源 &&
      账.本轮.签 === 事件输入签([选项.玩家原文, 选项.前玩家原文]) &&
      账.本轮.表白分类?.前助手消息 === 文本(选项.前助手消息) ? 账.本轮.表白分类 : null
    var 核对边 = 表白本轮已准备 && 账.本轮.节点 === 来源 &&
      账.本轮.核对起始消息 === 选项?.前助手消息 && 账.本轮.核对起始消息 ? 账.本轮.核对边 : ''
    var 已有活动 = !!账.活动 || !!账.待续
    delete 账.本轮
    delete 账.待核开始
    账.轮次 = 轮次
    账.消息 = 文本(消息.id)
    账.回复数++
    var 活动节点 = 账.活动 && 找节点(图, 账.活动.节点)
    var 活动来信 = 活动节点 && 主动配置(活动节点)
    var 来信回执 = 活动来信 && 主动状态条目(读账本(看), 活动节点.id, 会话)
    var 来信已答 = 来信回执 && ['已接受', '已婉拒', '已改期'].includes(来信回执.状态)
    var 已选去处 = 来信回执?.状态 === '已接受' && (图.连线 || [])
      .some(l => l.从 === 活动节点.id && l.到 === 来源)
    if (账.活动 && (!活动节点 || !定义[活动节点.id] || 图.事件信号编号表[活动节点.id] !== 账.活动.编号 ||
        来信回执?.状态 === '已失效' ||
        (来源 !== 账.活动.来源 && 来源 !== 账.活动.节点 && !已选去处))) 账.活动 = null
    if (账.活动 && !核亲近事件(图, 账.活动.节点, 来源, 看, 账)) 账.活动 = null
    if (账.待续 && !账.待续.跨地点保留 && 来源 !== 账.待续.来源 && 来源 !== 账.待续.前置) 账.待续 = null
    if (账.活动 && 图.表白?.项?.[账.活动.节点] &&
        !表白有资格(图, 看, 账, 账.活动.节点, 发送现场)) 账.活动 = null
    var 本轮正文 = 引擎.还原角色工具正文(消息)?.正文 ?? 消息.content
    var 信号 = 解析事件信号(本轮正文), 完成补丁 = {}
    var 屏们 = 引擎.拆屏(本轮正文).屏们
    var 可见文本 = 屏们.some(屏 => 引擎.解析台词(屏.正文)
      .some(行 => (行.种 === 'say' || 行.种 === '旁白' || 行.种 === '正文') && 行.文 && !是混合末尾控制行(行.文)))
    var 新提交 = 选项?.同轮行动 === true && Number.isSafeInteger(选项.玩家序) && 选项.玩家序 > 前一回复 && 选项.玩家序 < 轮次
    // 回件可证本轮已离开现场；不得靠回件自报地点或名单解锁事件。
    function 本轮核事件现场(节点, 号) {
      return 节点?.事件现场 === undefined || (新提交 && 可见文本 && 本轮现场号.includes(号) &&
        核事件现场(节点, 发送现场) && !回件离开事件现场(节点, 屏们))
    }
    if (账.活动 && 活动节点?.事件现场 !== undefined &&
        (!核事件现场(活动节点, 发送现场) || !事件信号硬条件(活动节点.门槛, 看, 图, 账) ||
         回件离开事件现场(活动节点, 屏们))) 账.活动 = null
    var 表白确认 = null
    if (图.表白 && 新提交 && 可见文本) {
      var 待答 = 表白待答们(图, 账)
      var 真实答复 = 玩家表白答复(选项.玩家原文, 待答, 发送现场, 账, 本轮分类, 选项.前助手消息)
      for (var [id, 项] of 待答) {
        var 回执 = 账.表白[id]
        if (正式表白台词(项, 发送现场, 屏们, /我(?:想|要|决定)?收回(?:刚才|刚刚)?(?:的)?(?:表白|告白)/)) {
          Object.assign(回执, { 状态: '撤回', 答复会话: 会话, 答复消息: 账.消息 })
        } else if (真实答复?.id === id) {
          Object.assign(回执, { 状态: 真实答复.态, 答复会话: 会话, 答复消息: 账.消息, 玩家消息: 选项.玩家消息 })
          if (真实答复.态 === '接受' && 项.曲) 表白确认 = { id, 会话, 消息: 账.消息, 曲: 项.曲 }
        }
      }
    }
    var 开始 = null, 完成 = null, 开始边 = null, 完成布尔 = {}, 推进 = null, 推进补丁 = {}
    if (信号 && !信号.开始 && 账.活动?.编号 === 信号.编号) {
      var 活动 = 账.活动
      var 完成节点 = 找节点(图, 活动.节点)
      var 来信节点 = 完成节点 && 主动配置(完成节点)
      var 后果 = 图.事件完成布尔表?.[活动.节点]
      var 亲近项 = 图.亲密边界?.事件?.[活动.节点]
      var 表白项 = 图.表白?.项?.[活动.节点]
      var 重复 = 完成节点?.重复
      var 随主线推进 = 完成节点 && 活动.边 && 活动.来源 === 来源 && 完成节点.id !== 来源 &&
        !来信节点 && !亲近项 && !表白项 && !是对象(完成节点.支线) &&
        !完成节点.设定库独立事件 &&
        (重复?.可 !== true || (重复.上限 === 1 && 重复.范围 === '整局'))
      var 可完成 = 表白项 ? 新提交 && 本轮表白号.includes(信号.编号) &&
        正式表白台词(表白项, 发送现场, 屏们, 确实发出邀约)
        : 活动.已演 === true
      if (完成节点 && 可完成 && 可见文本 && 本轮核事件现场(完成节点, 信号.编号) &&
          (!来信节点 || 来信已答) && (!(后果 || 亲近项 || 随主线推进) || 新提交)) {
        if (随主线推进) {
          var 边 = (图.连线 || []).find(l => l.id === 活动.边 && l.从 === 来源 && l.到 === 完成节点.id)
          if (!边 || 引擎.独立前置线(边) || 边.错过型 || 边.ejs手写 || 边.闪回 || 边.穿越 ||
              !事件信号能开始(图, 看, 账, 完成节点, 来源, 会话, 边)) return null
          var 进入 = 支线选择(图, 原变量, { 从: 来源, 到: 完成节点.id, 边id: 边.id, 选项: 边.选项, 会话 })
          if (!进入.好 || 进入.重复) return null
          var 章节 = 引擎.章节推进(图, 原变量, 完成节点.id)
          if (章节.错) return null
          推进 = { 从: 来源, 到: 完成节点.id }
          var 摘要 = 文本(选项?.正式正文摘要)
          if (/^[0-9a-f]{64}$/.test(摘要)) {
            账.推进 = { ...推进, 消息: 账.消息, 轮次, 会话, 摘要, 编号: 信号.编号 }
          }
          if (引擎.当前结局(图, 完成节点.id)) {
            (账.结局 ||= {})[完成节点.id] = 信号.编号
          }
          推进补丁 = 深合并(章节.补丁, 进入.补丁)
          看 = 读变量(深合并(structuredClone(原变量), 推进补丁))
          来源 = 完成节点.id
        }
        完成 = 活动.节点
        if (表白项) {
          var 表白账 = 账.表白 ||= {}
          表白账[完成] = { 会话, 状态: '待答', 告白消息: 账.消息 }
        }
        for (const [名, 值] of Object.entries(后果 || {})) {
          if (typeof 看[名] === 'boolean' && typeof 值 === 'boolean') {
            完成布尔[名] = 值
            完成补丁[名] = 值
          }
        }
        if (完成节点.状态变量 && Object.prototype.hasOwnProperty.call(看, 完成节点.状态变量)) {
          完成补丁[完成节点.状态变量] = '已完成'
        }
        if (!来信节点 && 完成节点.重复?.可 === true && 完成节点.次数变量 &&
            Number.isFinite(Number(看[完成节点.次数变量])) &&
            !Object.hasOwn(读变量(推进补丁), 完成节点.次数变量)) {
          完成补丁[完成节点.次数变量] = Number(看[完成节点.次数变量]) + 1
        }
        if (亲近项) 结算亲近事件(图, 亲近项, 账, 看, 完成补丁)
        else if (选项?.同轮行动 === true) 结算事件关系(图, 完成节点, 活动, 账, 看, 完成补丁)
        看 = 合并视图(看, 完成补丁)
        账.完成[信号.编号] = (账.完成[信号.编号] || 0) + 1
        账.活动 = null
        var 后续 = (图.连线 || []).filter(l => l.从 === 完成 && l.完成自动跟进 === true &&
          定义[l.到] && !l.错过型 && !l.ejs手写 && !l.闪回 && !l.穿越)
        var 可续 = 后续.filter(l => 事件信号硬条件(l.条件, 看, 图, 账))
        if (后续.length === 1 || 可续.length === 1) {
          var 线 = 后续.length === 1 ? 后续[0] : 可续[0]
          var 延迟 = Number.isSafeInteger(线.延迟回复数) && 线.延迟回复数 >= 0 ? 线.延迟回复数 : 0
          账.待续 = { 边: 线.id, 前置: 完成, 来源: 来源, 到期: 账.回复数 + 延迟, 跨地点保留: 线.跨地点保留 === true || !!(找节点(图, 线.到)?.主线必发) }
        }
      }
    }
    if (!账.活动 && 账.待续 && 账.回复数 >= 账.待续.到期) {
      var 边 = (图.连线 || []).find(l => l.id === 账.待续.边 && l.从 === 账.待续.前置 && l.完成自动跟进 === true)
      var 后继 = 边 && 定义[边.到] && 找节点(图, 边.到)
      if (本轮核事件现场(后继, 图.事件信号编号表[后继?.id]) &&
          事件信号能开始(图, 看, 账, 后继, 来源, 会话, 边)) {
        开始 = 后继
        开始边 = 边
        账.待续 = null
      }
    }
    if (!账.活动 && !账.待续 && !开始 && !账.开场 && 看._事件开场ID &&
        !选项?.发送前准备开场 && 账.回复数 === 1) {
      var 开场id = 文本(看._事件开场ID)
      var 开场节点 = 图.事件开场?.[开场id]
      if (开场节点 === 来源 && 定义[开场节点]) {
        账.开场 = 开场id
        var 开场 = 找节点(图, 开场节点)
        if (本轮核事件现场(开场, 图.事件信号编号表[开场.id]) &&
            事件信号能开始(图, 看, 账, 开场, 来源, 会话, null)) 开始 = 开场
      }
    }
    if (!账.活动 && !账.待续 && !开始 && 信号?.开始) {
      var id = Object.keys(定义).find(k => 图.事件信号编号表[k] === 信号.编号)
      var 候选 = id && 找节点(图, id)
      if (图.亲密边界?.事件?.[id] && (!可见文本 || 选项?.同轮行动 !== true)) 候选 = null
      if (图.表白?.项?.[id] && (!新提交 || !可见文本 || !本轮表白号.includes(信号.编号))) 候选 = null
      if (!本轮核事件现场(候选, 信号.编号)) 候选 = null
      if (事件信号能开始(图, 看, 账, 候选, 来源, 会话, null)) 开始 = 候选
      else if (候选 && 可见文本 && 选项?.同轮行动 === true) {
        const 可走 = 事件候选边组(图, 来源, 候选.id).filter(边组 => 边组.every(边 => 事件信号能开始(图, 看, 账, 候选, 来源, 会话, 边)))
        if (可走.length) {
          开始 = 候选
          if (可走.length === 1 && 可走[0].length === 1) 开始边 = 可走[0][0]
        }
      }
    }
    if (账.活动 && 可见文本 && (!活动来信 || 来信已答) &&
        本轮核事件现场(活动节点, 账.活动.编号)) 账.活动.已演 = true
    if (开始) {
      账.活动 = { 编号: 图.事件信号编号表[开始.id], 节点: 开始.id, 来源: 来源, 已演: false }
      if (开始边) 账.活动.边 = 开始边.id
    }
    if (核对边 && 新提交 && 可见文本 && !已有活动 && !账.活动 && !账.待续 && !完成 && !推进 &&
        !/^[ \t]*\[(?:\[)?EV[+-][1-9]\d*(?:\])?\][ \t]*$/m.test(本轮正文) && 文本(选项.玩家消息) && /^[0-9a-f]{64}$/.test(选项.正式正文摘要 || '')) {
      var 核对 = 唯一核对边(图, 看, 账, 来源, 会话, 选项.玩家原文)
      if (核对?.边.id === 核对边 && 核对时已到场(图, 核对, 屏们)) {
        账.待核开始 = { 会话, 来源, 节点: 核对.边.到, 边: 核对边, 号: 核对.号, 地点: 核对.终点.id,
          玩家: 选项.玩家消息, 玩家序: 选项.玩家序, 消息: 账.消息, 轮次, 摘要: 选项.正式正文摘要 }
      }
    }
    if (新提交 && 可见文本) {
      结算日常好感信号(图, 本轮正文, 屏们, 发送现场, 账, 看, 完成补丁)
      看 = 合并视图(看, 完成补丁)
    }
    var 补丁 = Object.assign(完成补丁, { [事件信号账键]: JSON.stringify(账) })
    var 写 = 写变量补丁结果(补丁, 原变量)
    return 写.好 ? { 补丁: 深合并(推进补丁, 写.补丁), 开始: 开始?.id || '', 完成: 完成 || '', 完成布尔,
      有待核对: !!账.待核开始,
      ...(推进 ? { 推进 } : {}),
      ...(表白确认 ? { 表白确认 } : {}) } : null
  }
  function 主动联系领取(图, 变量, 选项) {
    var 原变量 = 是对象(变量) ? 变量 : {}
    var 核 = 主动候选核心(图, 原变量, 选项)
    var 补丁 = Object.assign({}, 核.补丁 || {})
    var 信号活动 = 读事件信号账(读变量(原变量)).活动
    核.候选们 = 核.候选们.filter(p => !图?.事件信号定义?.[p.节点.id] ||
      (信号活动?.节点 === p.节点.id && 信号活动.来源 === 核.当前节点 && !信号活动.答复))
    if (核.待处理.length) {
      var 写0 = 写变量补丁结果(补丁, 原变量)
      return {
        好: true, 重复: true, 来信: 核.待处理[0].来信,
        补丁: 写0.好 ? 写0.补丁 : {}, 错: 写0.好 ? '' : 写0.错,
        状态: 核.待处理[0].状态.状态, 原因: '已有待处理来信', 会话: 核.会话
      }
    }
    if (选项?.只恢复已送达 === true || !核.候选们.length) {
      var 写1 = 写变量补丁结果(补丁, 原变量)
      return {
        好: false, 重复: false, 来信: null,
        补丁: 写1.好 ? 写1.补丁 : {}, 错: 写1.好 ? '' : 写1.错,
        状态: '', 原因: 核.原因 || '当前没有可交付的主动联系', 候选数: 0, 会话: 核.会话
      }
    }
    var 判 = 核.候选们[0], 配 = 判.配置, n = 判.节点
    var 账本 = 核.账本
    var 条 = 判.主动条 || { 状态: '已送达', 送达天: 0, 接受天: 0, 婉拒天: 0, 改期天: 0, 次数: 0, 会话: '', 键: '' }
    条.次数 = Math.max(0, Math.floor(数(条.次数))) + 1
    条.状态 = '已送达'
    条.送达天 = 判.今天
    条.接受天 = 0
    条.婉拒天 = 0
    条.改期天 = 0
    条.会话 = 核.会话 || 条.会话
    条.键 = '主动联系|' + n.id + '|' + 判.今天 + '|' + 条.次数
    if (!账本.主动) 账本.主动 = {}
    账本.主动[n.id] = 条
    if (配.上次联系变量) 补丁[配.上次联系变量] = 判.今天
    /* 作者卡次数 = 已送达第几封（1/2/…）。只在真正新送达时对齐一次；
       刷新/重复领取/接受/婉拒/改期都不再加，避免第二封被当成第一封。 */
    var 领取前看 = 读变量(原变量)
    if (配.次数变量) {
      var 卡次数 = 数(领取前看[配.次数变量])
      if (条.次数 > 卡次数) 补丁[配.次数变量] = 条.次数
    }
    var 旧账 = 读变量(原变量)[账本键]
    var 旧文 = typeof 旧账 === 'string' ? 旧账 : (是对象(旧账) ? JSON.stringify(净账本(旧账)) : '')
    var 新文 = JSON.stringify(账本)
    if (新文 !== 旧文) 补丁[账本键] = 新文
    var 写 = 写变量补丁结果(补丁, 原变量)
    if (!写.好) return { 好: false, 重复: false, 来信: null, 补丁: {}, 错: 写.错, 原因: 写.错, 会话: 核.会话 }
    var 看新 = 合并视图(原变量, 补丁)
    return {
      好: true, 重复: false, 来信: 主动来信(图, 看新, n, 配, 核.选项, 条),
      补丁: 写.补丁, 错: '', 状态: '已送达', 节点: n.id, 今天: 判.今天,
      次数: 条.次数, 卡片次数: 配.次数变量 ? 数(看新[配.次数变量]) : 0,
      上限: 配.上限, 冷却天: 配.冷却天, 未见天: 配.未见天,
      会话: 核.会话, 原因: ''
    }
  }
  function 主动联系状态(图, 变量, 节点id, 选项) {
    var n = 是对象(节点id) ? 节点id : 找节点(图, 节点id)
    if (!n) return { 存在: false, 原因: '节点不存在' }
    var 配 = 主动配置(n)
    if (!配) return { 存在: true, 配置: false, 状态: '未配置', 原因: '不是主动联系支线' }
    var 看 = 读变量(变量)
    var 账本 = 读账本(看)
    var 会话 = 文本(选项 && 选项.会话)
    var 条 = 主动状态条目(账本, n.id, 会话)
    var 判 = 主动资格(图, 看, 账本, n, 配, 选项 || {})
    return {
      存在: true, 配置: true, id: 文本(n.id), 标题: 文本(n.标题),
      状态: 条 ? 文本(条.状态) : '未送达',
      可发现: !!判.可接, 原因: 判.原因 || '',
      送达天: 条 ? 数(条.送达天) : 0, 接受天: 条 ? 数(条.接受天) : 0,
      婉拒天: 条 ? 数(条.婉拒天) : 0, 改期天: 条 ? 数(条.改期天) : 0,
      次数: 条 ? 数(条.次数) : 0,
      卡片次数: 配.次数变量 ? 数(看[配.次数变量]) : 0,
      婉拒次数: 配.婉拒次数变量 ? 数(看[配.婉拒次数变量]) : 0,
      改期次数: 配.改期次数变量 ? 数(看[配.改期次数变量]) : 0,
      上限: 配.上限, 冷却天: 配.冷却天, 未见天: 配.未见天,
      次数变量: 配.次数变量, 婉拒次数变量: 配.婉拒次数变量,
      改期次数变量: 配.改期次数变量, 改期变量: 配.改期变量,
      时间变量: 配.时间变量, 会话: 条 ? 文本(条.会话) : ''
    }
  }
  function 主动联系清单(图) {
    var 出 = []
    if (图 && Array.isArray(图.节点)) {
      for (var i = 0; i < 图.节点.length; i++) {
        var n = 图.节点[i]
        if (!是对象(n) || !是对象(n.支线)) continue
        var 配 = 主动配置(n)
        if (!配) continue
         出.push({
           节点: 文本(n.id), 标题: 文本(n.标题), 角色: 配.角, 启用: 配.启用 === true,
           时间变量: 配.时间变量, 冷却天: 配.冷却天, 未见天: 配.未见天,
          最早天: 配.最早天, 最晚天: 配.最晚天, 上限: 配.上限,
          显式: 配.显式, 有主动时间门: 配.有主动时间门, 好感门槛: 配.好感门槛,
          手动入口: 配.手动入口,
          接受选项: 配.接受选项, 婉拒选项: 配.婉拒选项, 改期选项: 配.改期选项,
          次数变量: 配.次数变量, 婉拒次数变量: 配.婉拒次数变量,
          改期次数变量: 配.改期次数变量, 改期变量: 配.改期变量,
          下次联系变量: 配.下次联系变量, 结束变量: 配.结束变量,
          上次见面变量: 配.上次见面变量, 上次见面日变量: 配.上次见面日变量,
          上次联系变量: 配.上次联系变量,
          可见阶段: 配.可见阶段, 截止: 配.截止
        })
      }
    }
    return { 好: true, 节点们: 出, 数量: 出.length }
  }
  function 主动联系接受(图, 变量, 请求) {
    请求 = 主动对象(请求)
    var 到 = 文本(请求.到 || 请求.节点)
    var 目 = 找节点(图, 到)
    if (!目) return { 好: false, 补丁: {}, 原因: '目标节点不存在' }
    var 配 = 主动配置(目)
    if (!配) return { 好: false, 补丁: {}, 原因: '目标不是主动联系支线' }
    var 看 = 读变量(变量)
    var 条 = 主动状态条目(读账本(看), 目.id, 请求.会话)
    if (!条 || 条.状态 !== '已送达') return { 好: false, 补丁: {}, 原因: '没有已送达的主动联系' }
    return 支线选择(图, 变量, {
      从: 文本(请求.从) || 文本(看.当前节点),
      到: 目.id,
      边id: 文本(请求.边id),
      机会id: '',
      选项: 文本(请求.选项) || 配.接受选项,
      主动: true,
      会话: 文本(请求.会话)
    })
  }
  function 主动找婉拒变量(图, 节点) {
    var a = 节点 && 节点.支线
    if (!是对象(a)) return ''
    var 变 = 主动对象(a.变量)
    if (文本(变.拒绝)) return 文本(变.拒绝)
    var 选 = 文本(a.拒绝 && a.拒绝.选项)
    var 线们 = (图 && Array.isArray(图.连线)) ? 图.连线 : []
    for (var i = 0; i < 线们.length; i++) {
      var l = 线们[i]
      if (!是对象(l) || 文本(l.从) !== 文本(节点.id)) continue
      if (!是对象(l.布尔赋值) || !Array.isArray(l.布尔赋值.路径) || !l.布尔赋值.路径.length) continue
      var 线题 = 文本(l.选项)
      if (选 ? (线题 !== 选) : !/(婉拒|拒绝|回绝|先不回)/.test(线题)) continue
      return 文本(l.布尔赋值.路径[l.布尔赋值.路径.length - 1])
    }
    return ''
  }
  function 主动补卡次数(图, 配, 看, 条, 补丁) {
    if (!配 || !配.次数变量 || !条) return 0
    var 应计 = Math.max(0, Math.floor(数(条.次数)))
    var 现计 = 数(看[配.次数变量])
    if (应计 > 0 && 应计 > 现计) {
      var 表 = 变量声明表(图)
      补丁[配.次数变量] = 夹(配.次数变量, 应计, 表)
      现计 = 补丁[配.次数变量]
    }
    return 现计
  }
  function 主动联系婉拒(图, 变量, 请求) {
    请求 = 主动对象(请求)
    var 到 = 文本(请求.到 || 请求.节点)
    var 目 = 找节点(图, 到)
    if (!目) return { 好: false, 补丁: {}, 原因: '目标节点不存在' }
    var 配 = 主动配置(目)
    if (!配) return { 好: false, 补丁: {}, 原因: '目标不是主动联系支线' }
    var 原变量 = 是对象(变量) ? 变量 : {}
    var 看 = 读变量(原变量)
    var 账本 = 读账本(看)
    var 条 = 主动状态条目(账本, 目.id, 请求.会话)
    if (!条) return { 好: false, 补丁: {}, 原因: '没有可婉拒的主动联系' }
    if (条.状态 === '已婉拒') {
      return { 好: true, 重复: true, 补丁: {}, 状态: '已婉拒', 节点: 目.id, 原因: '' }
    }
    if (条.状态 !== '已送达') return { 好: false, 补丁: {}, 原因: '当前状态不是已送达：' + 条.状态 }
    var 今天 = 数(看[配.时间变量])
    var 过期 = 主动过期原因(配, 看, 今天)
    if (过期) return { 好: false, 补丁: {}, 原因: 过期 }
    if (支线状态(图, 看, 目.id, null, 请求.会话).状态 === '已结束')
      return { 好: false, 补丁: {}, 原因: '这条主动联系已结束' }
    var 补丁 = {}
    var 卡片次数 = 主动补卡次数(图, 配, 看, 条, 补丁)
    var 表 = 变量声明表(图)
    var 新婉拒次数 = 0
    if (配.婉拒次数变量) {
      新婉拒次数 = 数(看[配.婉拒次数变量]) + 1
      补丁[配.婉拒次数变量] = 夹(配.婉拒次数变量, 新婉拒次数, 表)
      新婉拒次数 = 补丁[配.婉拒次数变量]
    }
    条.状态 = '已婉拒'
    记来信事件答复(图, 看, 目.id, '已婉拒', 补丁)
    条.婉拒天 = 今天 > 0 ? 今天 : 数(条.送达天)
    条.会话 = 文本(请求.会话) || 条.会话
    条.键 = '主动联系婉拒|' + 目.id + '|' + (今天 || 0)
    账本.主动[目.id] = 条
    var 婉拒变量 = 配.婉拒变量 || 主动找婉拒变量(图, 目)
    if (婉拒变量) 补丁[婉拒变量] = true
    var 下次联系 = 0
    if (配.下次联系变量 && 今天 > 0) {
      下次联系 = 今天 + 配.婉拒间隔
      补丁[配.下次联系变量] = 下次联系
    }
    if (配.结束变量 && ((配.婉拒上限 > 0 && 新婉拒次数 >= 配.婉拒上限) ||
      (配.上限 > 0 && 数(条.次数) >= 配.上限))) 补丁[配.结束变量] = true
    var 旧账 = 看[账本键]
    var 旧文 = typeof 旧账 === 'string' ? 旧账 : (是对象(旧账) ? JSON.stringify(净账本(旧账)) : '')
    var 新文 = JSON.stringify(账本)
    if (新文 !== 旧文) 补丁[账本键] = 新文
    var 写 = 写变量补丁结果(补丁, 原变量)
    if (!写.好) return { 好: false, 补丁: {}, 原因: 写.错, 错: 写.错 }
    return {
      好: true, 重复: false, 补丁: 写.补丁, 状态: '已婉拒', 节点: 目.id,
      卡片次数: 卡片次数, 婉拒次数: 新婉拒次数, 下次联系: 下次联系, 原因: ''
    }
  }
  function 主动联系改期(图, 变量, 请求) {
    请求 = 主动对象(请求)
    var 到 = 文本(请求.到 || 请求.节点)
    var 目 = 找节点(图, 到)
    if (!目) return { 好: false, 补丁: {}, 原因: '目标节点不存在' }
    var 配 = 主动配置(目)
    if (!配) return { 好: false, 补丁: {}, 原因: '目标不是主动联系支线' }
    if (!配.改期选项 && !配.改期变量) return { 好: false, 补丁: {}, 原因: '这条主动联系没有配置改期' }
    var 原变量 = 是对象(变量) ? 变量 : {}
    var 看 = 读变量(原变量)
    var 账本 = 读账本(看)
    var 条 = 主动状态条目(账本, 目.id, 请求.会话)
    if (!条) return { 好: false, 补丁: {}, 原因: '没有可改期的主动联系' }
    if (条.状态 === '已改期') {
      return { 好: true, 重复: true, 补丁: {}, 状态: '已改期', 节点: 目.id, 原因: '' }
    }
    if (条.状态 !== '已送达') return { 好: false, 补丁: {}, 原因: '当前状态不是已送达：' + 条.状态 }
    var 今天 = 数(看[配.时间变量])
    var 过期 = 主动过期原因(配, 看, 今天)
    if (过期) return { 好: false, 补丁: {}, 原因: 过期 }
    if (支线状态(图, 看, 目.id, null, 请求.会话).状态 === '已结束')
      return { 好: false, 补丁: {}, 原因: '这条主动联系已结束' }
    var 补丁 = {}
    var 卡片次数 = 主动补卡次数(图, 配, 看, 条, 补丁)
    var 表 = 变量声明表(图)
    var 新改期次数 = 0
    if (配.改期次数变量) {
      新改期次数 = 数(看[配.改期次数变量]) + 1
      补丁[配.改期次数变量] = 夹(配.改期次数变量, 新改期次数, 表)
      新改期次数 = 补丁[配.改期次数变量]
    }
    条.状态 = '已改期'
    记来信事件答复(图, 看, 目.id, '已改期', 补丁)
    条.改期天 = 今天 > 0 ? 今天 : 数(条.送达天)
    条.会话 = 文本(请求.会话) || 条.会话
    条.键 = '主动联系改期|' + 目.id + '|' + (今天 || 0)
    账本.主动[目.id] = 条
    if (配.改期变量) 补丁[配.改期变量] = true
    var 下次联系 = 0
    if (配.下次联系变量 && 今天 > 0) {
      下次联系 = 今天 + 配.改期间隔
      补丁[配.下次联系变量] = 下次联系
    }
    if (配.结束变量 && ((配.改期上限 > 0 && 新改期次数 >= 配.改期上限) ||
      (配.上限 > 0 && 数(条.次数) >= 配.上限))) 补丁[配.结束变量] = true
    var 旧账 = 看[账本键]
    var 旧文 = typeof 旧账 === 'string' ? 旧账 : (是对象(旧账) ? JSON.stringify(净账本(旧账)) : '')
    var 新文 = JSON.stringify(账本)
    if (新文 !== 旧文) 补丁[账本键] = 新文
    var 写 = 写变量补丁结果(补丁, 原变量)
    if (!写.好) return { 好: false, 补丁: {}, 原因: 写.错, 错: 写.错 }
    return {
      好: true, 重复: false, 补丁: 写.补丁, 状态: '已改期', 节点: 目.id,
      卡片次数: 卡片次数, 改期次数: 新改期次数, 下次联系: 下次联系, 原因: ''
    }
  }
  function 主动联系安全点(图, 变量, 选项) {
    var 包 = 主动联系领取(图, 变量, 选项)
    if (包 && 包.好 && 包.来信) {
      包.安全点 = 文本(选项 && (选项.原因 || 选项.安全点)) || '剧情安全点'
      包.提示 = '主动来信：' + (包.来信.标题 || 包.来信.正文 || '')
    }
    return 包
  }
  function 记来信事件答复(图, 看, id, 答复, 补丁) {
    if (!图?.事件信号定义?.[id]) return
    var 账 = 读事件信号账(看)
    if (账.活动?.节点 !== id) return
    账.活动.答复 = 答复
    账.活动.已演 = true
    补丁[事件信号账键] = JSON.stringify(账)
  }

  /* ============================================================
     语义目标：作者声明 → AI 提议 → 程序取证回执（§7.17.8.4）
     ------------------------------------------------------------
     作者声明只认编译后页面图的 节点.目标[]：
       { id, 角色, 证据位:[位名], 前置条件:[现有条件对象], 奖励:{成就,CG} }
      AI 只从解析器拿到一个可选 目标提议，形状严格限定为：
        { id, 证据位:[{位,msgId,片段}] }
      本条消息的 msgId 必须完整写 "$current"：AI 无法预知消息入库后的最终 id。
      角色、前置、奖励、可信消息表都不能由 AI 声明；证据片段必须在宿主当前
      已提交助手消息的玩家可见正文里精确出现，且消息角色等于作者角色。
      回执账本随现有变量补丁提交；奖励只走现有 记收集，不写结局/好感/心防。
      ============================================================ */
   var 目标账本键 = '_Gal目标回执'
   var 目标账本版本 = 1
   var 目标当前占位 = '$current'
  var 目标限制 = { 键: 200, 名: 120, 证据位: 32, 消息: 200, 目标: 100, 正文: 4000, 片段: 500, 奖励: 20 }

  function 目标键(v) {
    var s = 文本(v)
    if (!s || s.length > 目标限制.键 || /[\u0000-\u001f\u007f]/.test(s)) return ''
    if (s === '__proto__' || s === 'prototype' || s === 'constructor') return ''
    return s
  }
  function 目标名(v) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim()
    if (!s || s.length > 目标限制.名 || /[\u0000-\u001f\u007f]/.test(s)) return ''
    if (s === '__proto__' || s === 'prototype' || s === 'constructor') return ''
    return s
  }
  function 目标奖励名单(v) {
    if (v === undefined || v === null || v === '') return []
    var 源 = Array.isArray(v) ? v : [v], 出 = [], 见 = Object.create(null)
    if (源.length > 目标限制.奖励) return null
    for (var i = 0; i < 源.length; i++) {
      if (typeof 源[i] !== 'string') return null
      var 名 = 目标名(源[i])
      if (!名 || 见[名]) return null
      见[名] = true; 出.push(名)
    }
    return 出
  }
  function 规范目标奖励(v) {
    var 成就 = 目标奖励名单(v.成就), CG = 目标奖励名单(v.CG)
    var 有BGM = Object.prototype.hasOwnProperty.call(v, 'BGM')
    var BGM = 有BGM && typeof v.BGM === 'string' ? 目标键(v.BGM) : ''
    if (成就 === null || CG === null || (有BGM && !BGM) || (!成就.length && !CG.length && !BGM)) return null
    return BGM ? { 成就: 成就, CG: CG, BGM: BGM } : { 成就: 成就, CG: CG }
  }
  function 目标字面量合法(v) {
    if (v === null) return true
    if (typeof v === 'number') return isFinite(v)
    return typeof v === 'string' || typeof v === 'boolean'
  }
  function 目标条件合法(c, 深) {
    深 = Number(深) || 0
    if (深 > 12 || !是对象(c)) return false
    var 类 = 文本(c.类型)
    if (类 === '变量比较') {
      return !!目标键(c.变量) && ['>=', '>', '<=', '<', '=', '==', '!='].indexOf(文本(c.比较)) >= 0 && 自有(c, '值') && 目标字面量合法(c.值)
    }
    if (类 === '里程碑') {
      if (!Array.isArray(c.成员) || !c.成员.length || c.成员.length > 目标限制.证据位) return false
      if (c.宽严 !== undefined && 文本(c.宽严) !== '严格' && 文本(c.宽严) !== '宽泛') return false
      return c.成员.every(function (x) { return !!目标键(x) })
    }
    if (类 === '事件状态') return !!目标键(c.事件) && 目标字面量合法(c.状态) && 文本(c.状态) !== ''
    if (类 === '是否解锁') return !!目标键(c.项)
    if (类 === '组合') return (文本(c.关系) === '且' || 文本(c.关系) === '或') && 目标条件合法(c.甲, 深 + 1) && 目标条件合法(c.乙, 深 + 1)
    return false
  }
  function 目标条件读名(c, 出) {
    if (!是对象(c)) return
    var 类 = 文本(c.类型)
    if (类 === '变量比较' && 目标键(c.变量)) 出.push(c.变量)
    else if (类 === '里程碑' && Array.isArray(c.成员)) 出 = 出.concat(c.成员)
    else if (类 === '事件状态' && 目标键(c.事件)) 出.push('事件_' + c.事件 + '_状态')
    else if (类 === '是否解锁' && 目标键(c.项)) 出.push(c.项)
    else if (类 === '组合') { 目标条件读名(c.甲, 出); 目标条件读名(c.乙, 出) }
  }
  function 目标前置过(条件们, 看变量) {
    for (var i = 0; i < 条件们.length; i++) {
      var c = 条件们[i]
      if (!目标条件合法(c, 0)) return { 过: false, 原因: '前置条件格式不受支持' }
      var 名们 = []
      目标条件读名(c, 名们)
      for (var j = 0; j < 名们.length; j++) {
        if (!自有(看变量, 名们[j])) return { 过: false, 原因: '前置变量缺位：' + 名们[j] }
      }
      var 判 = 根.引擎.求值(c, 看变量)
      if (!判 || 判.过 !== true || 判.类型 === '未知') return { 过: false, 原因: '已声明前置条件不满足' }
    }
    return { 过: true, 原因: '' }
  }
  function 目标声明们(图, 节点id) {
    var 出 = { 好: true, 原因: '', 节点: 节点id, 目标们: [] }
    if (!图 || !Array.isArray(图.节点)) { 出.好 = false; 出.原因 = '页面图缺失'; return 出 }
    var 节 = null
    for (var i = 0; i < 图.节点.length; i++) if (图.节点[i] && 文本(图.节点[i].id) === 节点id) { 节 = 图.节点[i]; break }
    if (!节) { 出.好 = false; 出.原因 = '当前节点不存在'; return 出 }
    if (节.目标 === undefined || 节.目标 === null) return 出
    if (!Array.isArray(节.目标) || 节.目标.length > 目标限制.目标) { 出.好 = false; 出.原因 = '节点.目标必须是目标数组'; return 出 }
    var 见 = Object.create(null)
    function 坏(原因) { 出.好 = false; 出.原因 = 原因; return 出 }
    for (var k = 0; k < 节.目标.length; k++) {
      var x = 节.目标[k]
      if (!是对象(x)) return 坏('作者目标声明必须是对象')
      var id = 目标键(x.id), 角 = 目标键(x.角色)
      if (!id || !角 || 见[id]) return 坏('作者目标 id/角色缺失或重复')
      if (!Array.isArray(x.证据位) || !x.证据位.length || x.证据位.length > 目标限制.证据位) return 坏('作者目标证据位必须是非空数组')
      var 位们 = [], 位见 = Object.create(null)
      for (var q = 0; q < x.证据位.length; q++) {
        var 位 = 目标键(x.证据位[q])
        if (!位 || 位见[位]) return 坏('作者目标证据位为空或重复')
        位见[位] = true; 位们.push(位)
      }
      if (!Array.isArray(x.前置条件) || x.前置条件.length > 目标限制.证据位) return 坏('作者目标前置条件必须是数组')
      for (var p = 0; p < x.前置条件.length; p++) if (!目标条件合法(x.前置条件[p], 0)) return 坏('作者目标包含不支持的前置条件')
      if (!是对象(x.奖励)) return 坏('作者目标缺少奖励声明')
      var 奖键 = Object.keys(x.奖励)
      for (var w = 0; w < 奖键.length; w++) if (奖键[w] !== '成就' && 奖键[w] !== 'CG' && 奖键[w] !== 'BGM') return 坏('作者奖励只允许成就、CG 或 BGM')
      var 奖励 = 规范目标奖励(x.奖励)
      if (!奖励) return 坏('作者奖励必须声明至少一项合法的成就、CG 或 BGM')
      见[id] = true
      出.目标们.push({ id: id, 角色: 角, 证据位: 位们, 前置条件: x.前置条件.slice(), 奖励: 奖励, 节点: 节点id })
    }
    return 出
  }
  function 目标清单(图, 节点id) {
    if (图) { try { 登记目标声明(图, null) } catch (e) { } }
    return 目标声明们(图, 节点id)
  }
  function 本场可演目标(图, 原变量, 现场) {
    var 看 = 读变量(原变量), 节 = 文本(看.当前节点)
    if (!节 || 现场?.节点 !== 节 || !自有(看, 目标账本键)) return []
    var 当前 = 目标声明们(图, 节), 账 = 读目标账本(看)
    if (!当前.好 || !账.好) return []
    return 当前.目标们.filter(声明 => !自有(账.账本.目标, 声明.id) &&
      (声明.角色 === '旁白' || 现场.在场?.includes(声明.角色)) && 目标前置过(声明.前置条件, 看).过)
      .map(({id, 角色, 证据位}) => ({id, 角色, 证据位}))
  }
  /* 给 AI / 提示词的只读摘要：目标 id、证据位名与字面 $current 占位，
     不带角色/前置/奖励。 */
  function 目标提示(图, 节点id) {
    if (图) { try { 登记目标声明(图, null) } catch (e) { } }
    var 包 = 目标声明们(图, 节点id)
    if (!包.好) return { 好: false, 原因: 包.原因, 节点: 包.节点, 目标们: [] }
    var 出 = []
    for (var i = 0; i < 包.目标们.length; i++) {
      出.push({ id: 包.目标们[i].id, 证据位: 包.目标们[i].证据位.slice() })
    }
    return {
      好: true, 原因: '', 节点: 包.节点,
      msgId占位: 目标当前占位,
      提议提示: '证据位.msgId 必须完整写 "$current"；片段只摘本条消息里玩家可见的原文，不摘选项、界面或舞台元数据。',
      目标们: 出
    }
  }

  function 规范目标提议(v) {
    if (!是对象(v)) return { 好: false, 原因: '目标提议必须是对象' }
    var 允许 = ['id', '证据位']
    for (var i = 0; i < Object.keys(v).length; i++) if (允许.indexOf(Object.keys(v)[i]) < 0) return { 好: false, 原因: 'AI 只能声明目标 id 与证据位，不能声明角色/前置/奖励或可信消息' }
    var id = 目标键(v.id)
    if (!id || !Array.isArray(v.证据位) || !v.证据位.length || v.证据位.length > 目标限制.证据位) return { 好: false, 原因: '目标 id 或证据位无效' }
    var 出 = [], 见 = Object.create(null)
    for (var k = 0; k < v.证据位.length; k++) {
      var e = v.证据位[k]
      if (!是对象(e)) return { 好: false, 原因: '证据位必须是对象' }
      var 键们 = Object.keys(e)
      if (键们.length !== 3 || 键们.indexOf('位') < 0 || 键们.indexOf('msgId') < 0 || 键们.indexOf('片段') < 0) return { 好: false, 原因: '证据位只允许{位,msgId,片段}' }
      var 位 = 目标键(e.位), 原msgId = e.msgId, msgId = 目标键(原msgId)
      if (typeof 原msgId === 'string' && 原msgId.indexOf(目标当前占位) >= 0 && 原msgId !== 目标当前占位) return { 好: false, 原因: 'msgId 只能完整使用 "$current"，不做部分替换' }
      if (!位 || !msgId || 见[位] || typeof e.片段 !== 'string' || !e.片段.trim() || e.片段.length > 目标限制.片段) return { 好: false, 原因: '证据位/msgId/片段为空、重复或超长' }
      见[位] = true
      出.push({ 位: 位, msgId: msgId, 片段: e.片段 })
    }
    return { 好: true, id: id, 证据位: 出 }
  }
  /* 只在宿主当前完整消息的 id 已核验后调用：唯一允许的替换是完整
     "$current" → 本条真实 msgId；别的 id 只有恰好等于本条 id 才保留。
     因此不接受占位符拼接、任意映射或援引别轮。 */
  function 目标提议落当前(原, msgId) {
    var 真id = 目标键(msgId)
    if (!真id) return { 好: false, 原因: '缺少已提交当前消息 id' }
    var 出 = []
    for (var i = 0; i < 原.证据位.length; i++) {
      var e = 原.证据位[i]
      if (e.msgId !== 目标当前占位 && e.msgId !== 真id) return { 好: false, 原因: '证据 msgId 只能引用本条已提交消息，不能援引别轮' }
      出.push({ 位: e.位, msgId: e.msgId === 目标当前占位 ? 真id : e.msgId, 片段: e.片段 })
    }
    return { 好: true, 提议: { id: 原.id, 证据位: 出 } }
  }
  /* 页面加载了 输出协议.js 时，先走同一份 剥声明，保证取证的是玩家看到的字。 */
  function 目标输出净文(v) {
    if (typeof v !== 'string') return v
    try {
      if (根.输出协议 && typeof 根.输出协议.剥声明 === 'function') return 根.输出协议.剥声明(v)
    } catch (e) { }
    return v
  }
  function 目标纯正文(v) {
    if (typeof v !== 'string') return ''
    var s = String(v).replace(/\r\n?/g, '\n').trim()
    if (!s || s.length > 目标限制.正文) return ''
    /* 调用方交的是玩家真正看到的字，不是带内部指令的 AI 原文。 */
    if (/【[^】]*】|<[^>]*>|\[\[[\s\S]*?\]\]|<\/?FINAL>/i.test(s)) return ''
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s)) return ''
    return s
  }
  function 目标消息表(列, 本轮msgId) {
    if (!Array.isArray(列) || !列.length || 列.length > 目标限制.消息) return { 好: false, 原因: '缺少真实已提交本轮消息表' }
    var 表 = Object.create(null), 见本轮 = false
    for (var i = 0; i < 列.length; i++) {
      var m = 列[i]
      if (!是对象(m)) return { 好: false, 原因: '已提交消息必须是对象' }
      var msgId = 目标键(m.msgId), 角 = 目标键(m.角色), 正文 = 目标纯正文(m.正文)
      if (!msgId || !角 || !正文) return { 好: false, 原因: '已提交消息缺少 msgId/角色/可见纯正文' }
      var 键 = JSON.stringify([msgId, 角])
      if (自有(表, 键)) return { 好: false, 原因: '同一 msgId+角色出现重复消息' }
      表[键] = { msgId: msgId, 角色: 角, 正文: 正文 }
      if (msgId === 本轮msgId) 见本轮 = true
    }
    if (!见本轮) return { 好: false, 原因: '当前提议消息尚未提交或已过期' }
    return { 好: true, 表: 表 }
  }
  function 目标证据核(提议, 声明, 消息表, 本轮msgId) {
    if (提议.证据位.length !== 声明.证据位.length) return { 好: false, 原因: '证据位缺位或数量不符' }
    var 应 = Object.create(null), 出 = []
    for (var i = 0; i < 声明.证据位.length; i++) 应[声明.证据位[i]] = true
    for (var k = 0; k < 提议.证据位.length; k++) {
      var e = 提议.证据位[k]
      if (!应[e.位]) return { 好: false, 原因: '未知证据位：' + e.位 }
      if (e.msgId !== 本轮msgId) return { 好: false, 原因: '证据只能引用本条已提交消息，不能援引别轮：' + e.位 }
      var 键 = JSON.stringify([e.msgId, 声明.角色])
      var m = 消息表[键]
      if (!m) {
        var 同id = false
        for (var q in 消息表) if (消息表[q].msgId === e.msgId) { 同id = true; break }
        return { 好: false, 原因: 同id ? '证据角色不符：' + e.位 : '证据消息不存在、已失效或已过期：' + e.位 }
      }
      if (m.正文.indexOf(e.片段) < 0) return { 好: false, 原因: '证据片段不是该消息的精确可见正文：' + e.位 }
      出.push({ 位: e.位, msgId: e.msgId, 片段: e.片段 })
    }
    return { 好: true, 证据位: 出 }
  }
  /* ============================================================
     目标回执落盘 + 收尾接线
     ------------------------------------------------------------
      `结算目标回合` 是页面在「本轮最终消息已提交」后调用的异步薄接线：
        q.图 / q.收集 / q.消息（agent.run.finished 的最终消息快照）
        q.提议（可选，但必须与最终消息里的原始提议一致）
      引擎先通过 接宿主变量(api) 绑定的宿主 messages.current() 核对当前
      complete 助手消息，再取提交后 variables.getState()。正文、id、轮次只认
      宿主当前消息，不接受调用方正文、拆屏结果或已提交消息表。
      原始提议一致性先核；随后才把完整 "$current" 解析成本条真实 id。
      任何失败都返回 继续:true，页面照常让玩家输入；没有目标声明时不改变旧行为。
      页面收尾接线：结=await E.结算目标回合({图, 收集:收集现场(), 消息:最终消息})；
      先 api.variables.merge(结.补丁)，成功后才装入收集(结.收集)、存解锁()。
      读档/回滚仍由 _Gal目标回执 账本拦截；底层 结算目标提议 不对外公开。
     ============================================================ */
  var 目标CG受控 = Object.create(null)
  var 目标CG已证 = Object.create(null)
  var 目标登记图 = null

  function 目标CG记证(列) {
    if (!Array.isArray(列)) return
    for (var i = 0; i < 列.length; i++) {
      var 名 = 目标名(列[i])
      if (名) 目标CG已证[名] = true
    }
  }
  function 目标CG可收(类别, 键) {
    if (文本(类别) !== 'CG') return true
    var 名 = 目标名(键)
    if (!名 || !目标CG受控[名]) return true
    return !!目标CG已证[名]
  }
  function 目标CG别名(图, 名) {
    var 表 = 图 && 图.目标CG身份
    var 行 = 表 && Object.prototype.hasOwnProperty.call(表, 名) && 表[名]
    return 行 ? [行.名, 名, 行.码].filter(Boolean) : [名]
  }
  function 目标CG投影(图, 变量) {
    登记目标声明(图, 变量)
    return { 受控: Object.keys(目标CG受控), 已证: Object.keys(目标CG已证) }
  }
  function 已提交目标回执(变量, 回执) {
    var 包 = 读目标账本(变量)
    var 条 = 包.好 && 回执 && 包.账本.目标[回执.id]
    return 条 && 条.键 === 回执.键 && 条.摘要 === 回执.摘要 ? 条 : null
  }
  /* 用当前分支的已提交账本重算权限，撤回与读档能收回当前分支的权限。 */
  function 登记目标声明(图, 变量) {
    if (图 && 图 !== 目标登记图) {
      目标登记图 = 图
      目标CG受控 = Object.create(null)
      目标CG已证 = Object.create(null)
      if (Array.isArray(图.节点)) {
        for (var i = 0; i < 图.节点.length; i++) {
          var n = 图.节点[i]
          if (!是对象(n)) continue
          var 包 = 目标声明们(图, 文本(n.id))
          if (!包.好) continue
          for (var j = 0; j < 包.目标们.length; j++) {
            var cg = 包.目标们[j].奖励.CG
            for (var k = 0; k < cg.length; k++) {
              目标CG别名(图, cg[k]).forEach(function (名) { 目标CG受控[名] = true })
            }
          }
        }
      }
    }
    if (是对象(变量)) {
      目标CG已证 = Object.create(null)
      var 账 = 读目标账本(变量)
      if (账.好) {
        var ids = Object.keys(账.账本.目标)
        for (var m = 0; m < ids.length; m++) {
          var 条 = 账.账本.目标[ids[m]]
          条.奖励.CG.forEach(function (名) { 目标CG记证(目标CG别名(目标登记图, 名)) })
          目标CG记证(条.CG代号)
          var 包 = 目标声明们(目标登记图, 条.节点)
          var 声明 = 包.好 && 包.目标们.find(function (项) { return 项.id === 条.id })
          if (声明) 声明.奖励.CG.forEach(function (名) {
            var 别名 = 目标CG别名(目标登记图, 名)
            if (别名.some(function (键) { return 条.奖励.CG.includes(键) || 条.CG代号?.includes(键) })) 目标CG记证(别名)
          })
        }
      }
    }
    return true
  }
  /* 可见正文按说话角色拆开：<say>/【say】归角色，旁白/普通正文归「旁白」。
     选项和舞台元数据（【场景】【在场】）不是叙事证据，直接丢掉。 */
  function 目标可见消息(解, msgId) {
    var 屏们 = (解 && Array.isArray(解.屏们)) ? 解.屏们 : []
    var 解析 = (根.引擎 && typeof 根.引擎.解析台词 === 'function') ? 根.引擎.解析台词 : null
    if (!解析) return { 好: false, 原因: '缺少台词解析器' }
    var 表 = Object.create(null), 序 = [], 行数 = 0
    for (var i = 0; i < 屏们.length; i++) {
      var 行们 = 解析(屏们[i] && 屏们[i].正文)
      for (var j = 0; j < 行们.length; j++) {
        var 行 = 行们[j]
        if (!行 || 行.种 === '选项' || 行.种 === '元') continue
        if (['say', '旁白', '正文'].indexOf(行.种) < 0) continue
        var 角 = 行.种 === 'say' ? 目标键(行.who) : '旁白'
        var 文 = 目标纯正文(行.文)
        if (!角 || !文) return { 好: false, 原因: '可见正文缺少角色或净文' }
        if (!表[角]) { 表[角] = []; 序.push(角) }
        表[角].push(文)
        行数++
      }
    }
    if (!行数) return { 好: false, 原因: '本条消息没有可见叙事正文' }
    var 出 = []
    for (var k = 0; k < 序.length; k++) {
      var 角名 = 序[k]
      出.push({ msgId: msgId, 角色: 角名, 正文: 表[角名].join('\n') })
    }
    return { 好: true, 消息: 出 }
  }
  function 目标提议同(甲, 乙) {
    var a = 规范目标提议(甲), b = 规范目标提议(乙)
    if (!a.好 || !b.好) return false
    try { return JSON.stringify(a) === JSON.stringify(b) } catch (e) { return false }
  }
  function 结算目标回合核(q) {
    var 图 = q.图, 原变量 = q.变量
    var 收集 = 根.引擎.收集表(q.收集)
    function 拒(原因, 提议) {
      return {
        接受: false, 回执: null, 继续: true, 原因: 原因, 目标提议: 提议 || null,
        奖励: { 成就: [], CG: [] }, 新奖励: { 成就: [], CG: [] }, 收集: 收集, 补丁: {}
      }
    }
    if (!是对象(图)) return 拒('缺少当前页面图')
    if (!是对象(原变量)) return 拒('缺少已提交当前变量')
    if (!是对象(q.消息)) return 拒('缺少宿主最终消息')
    var 轮 = 是对象(q.本轮) ? q.本轮 : {}, 消息 = q.消息
    if (轮.已提交 !== true) return 拒('本轮消息尚未提交完成')
    if (消息.role !== 'assistant') return 拒('本轮宿主消息不是助手消息')
    if (消息.status !== 'complete') return 拒('本轮宿主消息状态不是 complete')
    if (typeof 消息.content !== 'string' || !消息.content.trim()) return 拒('本轮宿主消息缺少最终正文')
    var msgId = 目标键(消息.id), 轮次 = Number(消息.sequence)
    if (!isFinite(轮次) || 轮次 <= 0 || Math.floor(轮次) !== 轮次 || !msgId) return 拒('本轮缺递增轮次或已提交消息 id')
    if (目标键(轮.msgId) && 目标键(轮.msgId) !== msgId) return 拒('本轮 msgId 与宿主当前消息不一致')
    if (目标键(q.msgId) && 目标键(q.msgId) !== msgId) return 拒('本轮 msgId 与宿主当前消息不一致')
    if (轮.轮次 != null && Number(轮.轮次) !== 轮次) return 拒('本轮轮次与宿主当前消息不一致')
    if (q.轮次 != null && Number(q.轮次) !== 轮次) return 拒('本轮轮次与宿主当前消息不一致')
    if (q.正文 !== undefined && q.正文 !== 消息.content) return 拒('调用方正文与宿主最终消息不一致')
    if (q.解析 !== undefined || q.已提交消息 !== undefined || 轮.已提交消息 !== undefined) return 拒('不接受调用方拆屏结果或已提交消息表')
    登记目标声明(图, 原变量)
    var 看变量 = 读变量(原变量)
    var 当前 = 目标键(看变量.当前节点)
    if (!当前) return 拒('缺少已提交当前节点')
    if (目标键(轮.节点) && 目标键(轮.节点) !== 当前) return 拒('剧情节点已变更，本轮目标已过期')
    var 声明包 = 目标声明们(图, 当前)
    if (!声明包.好) return 拒(声明包.原因)
    if (!声明包.目标们.length) return 拒('当前节点没有作者目标声明')
    var 解析包 = null
    try {
      var 拆 = (根.引擎 && typeof 根.引擎.拆屏 === 'function') ? 根.引擎.拆屏 : null
      if (!拆) return 拒('缺少拆屏解析器')
      var 正文 = 根.引擎.还原角色工具正文(消息)?.正文 ?? 消息.content
      解析包 = 拆(目标输出净文(正文))
    } catch (e) { return 拒('最终消息解析失败：' + String((e && e.message) || e)) }
    if (解析包.目标坏块) return 拒(解析包.目标错误 || '目标提议解析失败')
    if (!是对象(解析包.目标提议)) return 拒('本条消息没有目标提议')
    var 提议 = 解析包.目标提议
    if (q.提议 !== undefined && (!是对象(q.提议) || !目标提议同(提议, q.提议))) return 拒('目标提议与已提交消息不一致', q.提议)
    var 规范 = 规范目标提议(提议)
    if (!规范.好) return 拒(规范.原因, 提议)
    var 声明 = null
    for (var i = 0; i < 声明包.目标们.length; i++) {
      if (声明包.目标们[i].id === 规范.id) { 声明 = 声明包.目标们[i]; break }
    }
    if (!声明) return 拒('未知目标或目标不属于当前节点', 提议)
    var 可见 = 目标可见消息(解析包, msgId)
    if (!可见.好) return 拒(可见.原因, 提议)
    var 落地 = 目标提议落当前(规范, msgId)
    if (!落地.好) return 拒(落地.原因, 提议)
    var 结 = 结算目标提议({
      图: 图, 变量: 原变量, 收集: 收集,
      本轮: { 已提交: true, 轮次: 轮次, msgId: msgId, 节点: 当前, 已提交消息: 可见.消息 },
      提议: 落地.提议
    })
    结.目标提议 = 落地.提议
    结.继续 = true
    return 结
  }
  async function 结算目标宿主核(q) {
    var 收集 = 根.引擎.收集表(q.收集)
    function 拒(原因) {
      return {
        接受: false, 回执: null, 继续: true, 原因: 原因, 目标提议: null,
        奖励: { 成就: [], CG: [] }, 新奖励: { 成就: [], CG: [] }, 收集: 收集, 补丁: {}
      }
    }
    var api = 当前宿主api
    if (!api || !api.messages || typeof api.messages.current !== 'function') return 拒('尚未绑定可核验的宿主消息接口')
    if (!api.variables || typeof api.variables.getState !== 'function') return 拒('尚未绑定可核验的宿主变量接口')
    if (!是对象(q.图)) return 拒('缺少当前页面图')
    if (!目标登记图 || q.图 !== 目标登记图) return 拒('当前页面图尚未登记，或与已登记页面图不一致')
    if (q.解析 !== undefined || q.已提交消息 !== undefined) return 拒('不接受调用方拆屏结果或已提交消息表')
    var 轮 = 是对象(q.本轮) ? q.本轮 : {}
    if (轮.已提交消息 !== undefined) return 拒('不接受调用方已提交消息表')
    if (轮.已提交 === false || q.已提交 === false) return 拒('本轮消息尚未提交完成')
    var 快照 = 是对象(q.消息) ? q.消息 : null
    var 期望id = 目标键((快照 && 快照.id) || 轮.msgId || q.msgId)
    if (!期望id) return 拒('缺少最终消息 id')
    var 消息 = await api.messages.current()
    if (!是对象(消息)) return 拒('宿主当前没有最终消息')
    if (消息.role !== 'assistant') return 拒('宿主当前消息不是助手消息')
    if (消息.status !== 'complete') return 拒('宿主当前消息状态不是 complete')
    if (typeof 消息.content !== 'string' || !消息.content.trim()) return 拒('宿主当前消息缺少最终正文')
    var msgId = 目标键(消息.id), 轮次 = Number(消息.sequence)
    if (!isFinite(轮次) || 轮次 <= 0 || Math.floor(轮次) !== 轮次 || !msgId) return 拒('宿主当前消息缺递增轮次或 id')
    if (msgId !== 期望id) return 拒('最终消息已过期，或宿主当前消息已变化')
    if (目标键(轮.msgId) && 目标键(轮.msgId) !== msgId) return 拒('本轮 msgId 与宿主当前消息不一致')
    if (目标键(q.msgId) && 目标键(q.msgId) !== msgId) return 拒('本轮 msgId 与宿主当前消息不一致')
    if (轮.轮次 != null && Number(轮.轮次) !== 轮次) return 拒('本轮轮次与宿主当前消息不一致')
    if (q.轮次 != null && Number(q.轮次) !== 轮次) return 拒('本轮轮次与宿主当前消息不一致')
    if (q.正文 !== undefined && q.正文 !== 消息.content) return 拒('调用方正文与宿主最终消息不一致')
    if (快照) {
      if (目标键(快照.id) !== msgId) return 拒('最终消息快照 id 与宿主当前消息不一致')
      if (快照.role !== undefined && 快照.role !== 'assistant') return 拒('最终消息快照不是助手消息')
      if (快照.status !== undefined && 快照.status !== 'complete') return 拒('最终消息快照状态不是 complete')
      if (快照.sequence != null && Number(快照.sequence) !== 轮次) return 拒('最终消息快照轮次与宿主当前消息不一致')
      if (快照.conversationId != null && 文本(快照.conversationId) !== 文本(消息.conversationId)) return 拒('最终消息快照会话与宿主当前消息不一致')
      if (快照.content !== undefined && 快照.content !== 消息.content) return 拒('最终消息快照正文与宿主当前消息不一致')
    }
    var 态 = await api.variables.getState()
    if (!是对象(态)) return 拒('缺少已提交当前变量')
    return 结算目标回合核({
      图: q.图, 变量: 态, 收集: 收集, 消息: 消息, 提议: q.提议,
      本轮: { 已提交: true, 节点: 轮.节点 }
    })
  }
  async function 结算目标回合(请求) {
    var q = 是对象(请求) ? 请求 : {}
    try {
      return await 结算目标宿主核(q)
    } catch (e) {
      return {
        接受: false, 回执: null, 继续: true, 原因: '目标结算异常：' + String((e && e.message) || e),
        目标提议: null, 奖励: { 成就: [], CG: [] }, 新奖励: { 成就: [], CG: [] },
        收集: 根.引擎.收集表(q.收集), 补丁: {}
      }
    }
  }
  /* ============================================================
     宿主换景取证（R124）
     ------------------------------------------------------------
     页面在 agent.run.finished 拿到正式助手消息后调用：
       var 取 = await E.读取宿主换景({ 会话: 当前剧情会话(), 消息: 消息 })
     只认 接宿主变量(api) 绑定的 当前宿主api.messages.current()；回调快照只用于
     核对 id/sequence/content/会话，不能当正文来源。核对通过后用 E.拆屏 同一条
     已完成助手消息，屏序与 拆屏含附件 一致（0 基），尾块不占屏序。
     每个屏的 界面.已发生 与 尾块.已发生 只提取明示的 地点/时段/天气；
     不校验地点登记、不过滤回忆/预报、不选景、不碰 DOM/变量/BGM/解锁。
     地点/时段/天气 为空或 已发生 为 null 时，页面维持既有行为。
     返回身份（会话id/消息id/轮次/正文）供页面 await 后二次核对。
     ============================================================ */
  function 宿主换景字段(块) {
    var 出 = { 地点: '', 时段: '', 天气: null, 已发生: null }
    if (!是对象(块) || !是对象(块.已发生)) return 出
    var 原 = 块.已发生, 记 = {}, 有 = false
    var 地点 = typeof 原.地点 === 'string' && 文本(原.地点) ? 原.地点 : 原.场景
    if (typeof 地点 === 'string' && 文本(地点)) {
      记.地点 = 地点
      出.地点 = 地点
      有 = true
    }
    // 已完成回复有时把单个时段写成数组。多个值仍无法确定一个现场时段。
    var 时段 = Array.isArray(原.时段) && 原.时段.length === 1 ? 原.时段[0] : 原.时段
    if (typeof 时段 === 'string' && 文本(时段)) {
      记.时段 = 时段
      出.时段 = 时段
      有 = true
    }
    if (typeof 原.季节 === 'string' && /^[春夏秋冬]$/.test(原.季节.trim())) {
      记.季节 = 原.季节.trim()
      有 = true
    }
    var 天 = 原.天气
    if (typeof 天 === 'string' && 文本(天)) {
      记.天气 = 天
      出.天气 = [天]
      有 = true
    } else if (Array.isArray(天)) {
      var 列 = []
      for (var i = 0; i < 天.length; i++) {
        if (typeof 天[i] !== 'string') { 列 = null; break }
        if (文本(天[i])) 列.push(天[i])
      }
      if (列 && 列.length) {
        记.天气 = 列.slice()
        出.天气 = 列.slice()
        有 = true
      }
    }
    if (有) {
      记.已确认 = true
      出.已发生 = 记
    }
    return 出
  }
  async function 读取宿主换景(请求) {
    var q = 是对象(请求) ? 请求 : {}
    function 拒(原因) {
      return {
        接受: false, 原因: 原因,
        会话id: '', 消息id: '', 轮次: 0, 正文: '',
        屏数: 0, 屏们: [],
        尾块: { 有尾块: false, 序: 0, 有已发生: false, 地点: '', 时段: '', 天气: null, 已发生: null },
        坏块: 0
      }
    }
    var api = 当前宿主api
    if (!api || !api.messages || typeof api.messages.current !== 'function') return 拒('尚未绑定可核验的宿主消息接口')
    var 快照 = 是对象(q.消息) ? q.消息 : null
    if (!快照) return 拒('缺少 run.finished 的正式助手消息')
    if (快照.role !== 'assistant') return 拒('回调消息不是助手消息')
    if (快照.status !== 'complete') return 拒('回调消息状态不是 complete')
    if (typeof 快照.content !== 'string' || !快照.content.trim()) return 拒('回调消息缺少最终正文')
    var 期望id = 目标键(快照.id)
    if (!期望id) return 拒('回调消息缺少消息 id')
    var 期望轮次 = 快照.sequence
    if (!Number.isSafeInteger(期望轮次) || 期望轮次 < 0) return 拒('回调消息缺少递增轮次')
    var 会话原 = (q.会话 !== undefined && q.会话 !== null && 文本(q.会话)) ? q.会话
      : ((q.conversationId !== undefined && q.conversationId !== null && 文本(q.conversationId)) ? q.conversationId : '')
    var 期望会话 = 目标键(会话原)
    if (!期望会话) return 拒('缺少当前会话 id')
    if (q.会话 !== undefined && q.conversationId !== undefined && 文本(q.会话) !== 文本(q.conversationId)) return 拒('当前会话 id 不一致')
    var 快照会话 = 目标键(快照.conversationId)
    if (快照会话 && 快照会话 !== 期望会话) return 拒('回调消息会话与当前会话不一致')
    var 消息
    try { 消息 = await api.messages.current() } catch (e) { return 拒('宿主当前消息读取失败：' + String((e && e.message) || e)) }
    if (当前宿主api !== api) return 拒('宿主接口已切换，旧消息读取已作废')
    if (!是对象(消息)) return 拒('宿主当前没有最终消息')
    if (消息.role !== 'assistant') return 拒('宿主当前消息不是助手消息')
    if (消息.status !== 'complete') return 拒('宿主当前消息状态不是 complete')
    if (typeof 消息.content !== 'string' || !消息.content.trim()) return 拒('宿主当前消息缺少最终正文')
    var msgId = 目标键(消息.id), 轮次 = 消息.sequence
    if (!Number.isSafeInteger(轮次) || 轮次 < 0 || !msgId) return 拒('宿主当前消息缺递增轮次或 id')
    var 会话id = 目标键(消息.conversationId)
    if (!会话id) return 拒('宿主当前消息缺少会话 id')
    if (会话id !== 期望会话) return 拒('当前会话已切换，宿主消息不属于该会话')
    if (msgId !== 期望id) return 拒('最终消息已过期，或宿主当前消息已变化')
    if (轮次 !== 期望轮次) return 拒('宿主当前消息轮次与 run.finished 不一致')
    if (消息.content !== 快照.content) return 拒('宿主当前消息正文与 run.finished 不一致')
    var 拆 = (根.引擎 && typeof 根.引擎.拆屏 === 'function') ? 根.引擎.拆屏 : null
    if (!拆) return 拒('缺少拆屏解析器')
    var 解
    try {
      // 与正式演出复用同一文本，宿主添加的发言者前缀不能另占一屏。
      解 = 拆(根.引擎.读正式演出(消息).正文)
    } catch (e) { return 拒('宿主最终消息拆屏失败：' + String((e && e.message) || e)) }
    if (!解 || !Array.isArray(解.屏们)) return 拒('拆屏结果无效')
    var 屏们 = []
    for (var i = 0; i < 解.屏们.length; i++) {
      var 元 = 宿主换景字段(解.屏们[i] && 解.屏们[i].界面)
      屏们.push({
        序: i, 有已发生: !!元.已发生,
        地点: 元.地点, 时段: 元.时段, 天气: 元.天气, 已发生: 元.已发生
      })
    }
    var 屏数 = 解.屏们.length
    var 尾元 = 宿主换景字段(解.尾块)
    var 尾块 = {
      有尾块: 解.尾块 !== null && 解.尾块 !== undefined,
      序: 屏数,
      有已发生: !!尾元.已发生,
      地点: 尾元.地点, 时段: 尾元.时段, 天气: 尾元.天气, 已发生: 尾元.已发生
    }
    return {
      接受: true, 原因: '',
      会话id: 会话id, 消息id: msgId, 轮次: 轮次, 正文: 消息.content,
      屏数: 屏数, 屏们: 屏们, 尾块: 尾块, 坏块: 解.坏块 || 0
    }
  }
  function 读目标账本(原变量) {
    var 空 = { 版本: 目标账本版本, 最近轮次: 0, 目标: Object.create(null) }
    var 源 = 读变量(原变量)[目标账本键]
    if (源 === undefined || 源 === null || 源 === '') return { 好: true, 账本: 空 }
    if (typeof 源 === 'string') { try { 源 = JSON.parse(源) } catch (e) { return { 好: false, 原因: '目标回执账本损坏' } } }
    if (!是对象(源) || Number(源.版本) !== 目标账本版本 || !是对象(源.目标)) return { 好: false, 原因: '目标回执账本版本或形状不符' }
    var 轮 = Number(源.最近轮次)
    if (!isFinite(轮) || 轮 < 0 || Math.floor(轮) !== 轮) return { 好: false, 原因: '目标回执账本轮次损坏' }
    var 键们 = Object.keys(源.目标)
    if (键们.length > 目标限制.目标) return { 好: false, 原因: '目标回执账本超限' }
    var 账本 = { 版本: 目标账本版本, 最近轮次: 轮, 目标: Object.create(null) }
    for (var i = 0; i < 键们.length; i++) {
      var id = 目标键(键们[i]), 条 = 源.目标[键们[i]]
      if (!id || !是对象(条)) return { 好: false, 原因: '目标回执账本条目损坏' }
      var 条轮 = Number(条.轮次)
      if (!isFinite(条轮) || 条轮 <= 0 || Math.floor(条轮) !== 条轮 || !目标键(条.msgId) || !目标键(条.角色) || !目标键(条.节点) || 文本(条.摘要) === '') return { 好: false, 原因: '目标回执账本条目缺位' }
      var 证 = 规范目标提议({ id: id, 证据位: 条.证据位 })
      if (!证.好) return { 好: false, 原因: '目标回执账本证据损坏' }
      if (!是对象(条.奖励)) return { 好: false, 原因: '目标回执账本奖励损坏' }
      var 奖励 = 规范目标奖励(条.奖励)
      if (!奖励) return { 好: false, 原因: '目标回执账本奖励损坏' }
      var CG代号 = 条.CG代号 === undefined ? [] : 目标奖励名单(条.CG代号)
      if (!CG代号 || CG代号.some(function (码) { return !/^#[PC][1-9][0-9]{0,3}$/.test(码) })) return { 好: false, 原因: '目标回执账本 CG 代号损坏' }
      账本.目标[id] = {
        键: 文本(条.键), id: id, 角色: 文本(条.角色), 轮次: 条轮, msgId: 文本(条.msgId), 节点: 文本(条.节点),
        证据位: 证.证据位, 奖励: 奖励, ...(CG代号.length ? { CG代号: CG代号 } : {}), 摘要: 文本(条.摘要)
      }
    }
    return { 好: true, 账本: 账本 }
  }
  function 写目标账本(账本, 原变量) {
    var 新文 = JSON.stringify(账本), 旧 = 读变量(原变量)[目标账本键]
    var 旧文 = typeof 旧 === 'string' ? 旧 : (是对象(旧) ? JSON.stringify(旧) : '')
    if (旧文 === 新文) return { 好: true, 补丁: {} }
    var 补丁 = {}
    补丁[目标账本键] = 新文
    return 写变量补丁结果(补丁, 原变量)
  }
  function 应用目标奖励(表, 奖励) {
    var 出 = 根.引擎.收集表(表), 新 = { 成就: [], CG: [] }
    var 类们 = ['成就', 'CG']
    for (var i = 0; i < 类们.length; i++) {
      var 类 = 类们[i]
      for (var j = 0; j < 奖励[类].length; j++) {
        var r = 根.引擎.记收集(出, 类, 奖励[类][j], true)
        出 = r.表
        if (r.新) 新[类].push(r.键)
      }
    }
    return { 表: 出, 新: 新 }
  }
  function 结算目标提议(请求) {
    var q = 是对象(请求) ? 请求 : {}
    var 收集 = 根.引擎.收集表(q.收集)
    function 拒(原因) {
      return {
        接受: false, 回执: null, 继续: true, 原因: 原因,
        奖励: { 成就: [], CG: [] }, 新奖励: { 成就: [], CG: [] }, 收集: 收集, 补丁: {}
      }
    }
    function 成(条, 重复, 奖, 账本) {
      var 写 = 写目标账本(账本, q.变量)
      if (!写.好) return 拒(写.错 || '目标回执写不回宿主变量')
      /* 这里只准备回执补丁，不提前记 CG 已证；页面 merge 成功后，
         下一次 登记目标声明(图, 新变量) 或读档才会从已提交账本放行。 */
      var 回执 = JSON.parse(JSON.stringify(条))
      回执.重复 = 重复
      return {
        接受: true, 回执: 回执, 继续: true, 原因: '',
        奖励: 条.奖励, 新奖励: 奖.新, 收集: 奖.表, 补丁: 写.补丁
      }
    }
    var 轮 = 是对象(q.本轮) ? q.本轮 : {}
    if (轮.已提交 !== true) return 拒('本轮尚未提交，不能取证或发奖')
    var 轮次 = Number(轮.轮次), msgId = 目标键(轮.msgId), 节点 = 目标键(轮.节点)
    if (!isFinite(轮次) || 轮次 <= 0 || Math.floor(轮次) !== 轮次 || !msgId || !节点) return 拒('本轮必须提供递增轮次、msgId 与当前节点')
    var 声明包 = 目标声明们(q.图, 节点)
    if (!声明包.好) return 拒(声明包.原因)
    var 声明 = null
    for (var i = 0; i < 声明包.目标们.length; i++) if (声明包.目标们[i].id === 文本(q.提议 && q.提议.id)) { 声明 = 声明包.目标们[i]; break }
    if (!声明) return 拒('未知目标或目标不属于当前节点')
    var 提议包 = 规范目标提议(q.提议)
    if (!提议包.好) return 拒(提议包.原因)
    if (提议包.id !== 声明.id) return 拒('目标 id 不符')
    var 消息包 = 目标消息表(轮.已提交消息, msgId)
    if (!消息包.好) return 拒(消息包.原因)
    var 证据包 = 目标证据核(提议包, 声明, 消息包.表, msgId)
    if (!证据包.好) return 拒(证据包.原因)
    var 看变量 = 读变量(q.变量)
    var 当前节点 = 文本(看变量.当前节点)
    if (当前节点 && 当前节点 !== 节点) return 拒('剧情节点已变更，本轮目标已过期')
    var 前置 = 目标前置过(声明.前置条件, 看变量)
    if (!前置.过) return 拒(前置.原因)
    var 账本包 = 读目标账本(q.变量)
    if (!账本包.好) return 拒(账本包.原因)
    var 账本 = 账本包.账本
    if (账本.最近轮次 > 轮次) return 拒('轮次已回滚，拒绝旧轮目标')
    var 摘要 = JSON.stringify({ id: 声明.id, 轮次: 轮次, msgId: msgId, 节点: 节点, 证据位: 提议包.证据位 })
    var 旧条 = 账本.目标[声明.id]
    if (旧条) {
      if (旧条.摘要 !== 摘要) return 拒('同一目标已有不同回执，拒绝重复或改证发奖')
      账本.最近轮次 = Math.max(账本.最近轮次, 轮次)
      return 成(旧条, true, 应用目标奖励(收集, 旧条.奖励), 账本)
    }
    var 奖 = 应用目标奖励(收集, 声明.奖励)
    var 条 = {
      键: 'gal_goal|' + 声明.id + '|' + 轮次 + '|' + msgId,
      id: 声明.id, 角色: 声明.角色, 轮次: 轮次, msgId: msgId, 节点: 节点,
      证据位: 证据包.证据位, 奖励: 声明.奖励, 摘要: 摘要
    }
    var CG代号 = Array.from(new Set(声明.奖励.CG.flatMap(function (名) {
      return 目标CG别名(q.图, 名).filter(function (键) { return /^#[PC][1-9][0-9]{0,3}$/.test(键) })
    })))
    if (CG代号.length) 条.CG代号 = CG代号
    账本.目标[声明.id] = 条
    账本.最近轮次 = Math.max(账本.最近轮次, 轮次)
    return 成(条, false, 奖, 账本)
  }

  /* ============================================================
     自动背景运行时决策 · 非 UI 纯函数（P25 自动背景 / 00029 导出字段）
     ------------------------------------------------------------
     只消费编译产物，不读 vault/card.json、不读媒体 manifest、不碰 DOM：
       · 图.自动背景        ← prototype/自动背景配置.js:583-641 的 导出配置().配置
       · 图.节点[].背景配置 ← galgame前端项目/tools/编译.mjs:1586-1612 写入的 舞台() 结果
     不重复造解析层：地点、规则、绑定、锁定、回退和素材引用都直接用编译后的
     规范化数组；素材只认已经解析出「地址」的玩家素材，未解析引用不冒充可用。

     输入（全部只读，不修改任何入参）：
       图      页面图（assets/graph.json 解析结果；也接受 { 页面图: ... }）
       节点    当前节点 id；缺省依次取 界面.节点、变量.当前节点、当前.节点
       变量    最终变量（页面 variables.getState() 经 E.可读变量 后的扁平对象）
       界面    已解析的【界面】对象（E.解析块(文本).界面 / 待播尾块）
       当前    {
                 地址|背景路, 代号|背景码, id, 用途, 名称,
                 地点ID, 地点, 时段, 天气: [],
                 取景, 返回地点, 来源, 剧情CG,
                 恢复素材|背景素材   // CG 下面那一层背景，可选
               }
       变量名  可选 { 地点: string|string[], 时段: ..., 天气: ... }
               缺省：地点 [地点ID,当前地点,地点,场景,地点名]
                     时段 [时段,当前时段,时间,时辰]
                     天气 [天气,当前天气]
       允许扩展字段  默认 false。true 时才额外认 界面.地点/时段/天气
                     （当前合法【界面】只有 场景 和 cg；扩展字段是兼容口）
       已发生  可选 { 地点, 时段, 天气, 已确认: true }
               宿主拿不到【界面】时的兼容口；没有 已确认===true 一律不信。

     只认【界面】的合法字段：
       · 场景  明确发生的地点切换；值必须命中 图.自动背景.地点[].id/名称/别名
       · cg    明确发生/退出的 CG；字符串=CG 覆盖，null/空串/false=退出 CG
     不读 正文/台词/对白/回忆/预报/摘要；不以任何文本提及触发。界面.特效.滤镜
     里的「回忆」只是画面滤镜，不参与自动背景。回忆/预报/梦境式伪地点值也拒绝。

     地区/时段/天气白名单：
       · 地点按编译后的 地点[].id / 名称 / 别名 精确匹配；
       · 时段/天气优先用 根.自动背景配置 实际导出的 时段表/天气表/选时段，
         页面没加载该文件时用同值兜底；别名归一后仍必须命中白名单。
       · 时段/天气可直接来自最终变量（AI 写变量属于结构化状态），也可来自
         已发生/兼容扩展字段；数值小时只在作者配置了 时段边界 时换算。
       · 室外天气只归并成 晴 / 雨 / 雪 三桶：作者没画特化图时，风、云、阴、
         雾、沙尘、炎热等一切非雨非雪天气都兜底到晴天桶；毛毛雨到雷暴/台风/
         冰雹归雨天桶；初雪到暴雪/霜冻归雪天桶。作者画了特化图的精确规则
         仍然最优先（精确 → 近似 → 同时段基础图 → 默认图 → 保留）。

     输出形状（页面按 动作/拦截 落舞台；其余字段供存档、调试、K3 接线）：
       {
         格式, 版本, 可用, 动作: '换背景'|'CG覆盖'|'退出CG'|'保留'|'无',
         拦截, 保留, 采用, 来源, 原因, 问题: [{级别, 话}],
         节点, 类型: '背景'|'CG'|'', 地址,
         素材: { 地址, 代号, id, 用途, 名称 } | null,
         代号, id, 用途, 名称,
         地点ID, 地点, 时段, 天气: [], 取景, 返回地点,
         锁定: { 地点, 时段, 天气 }, 回退: [], 状态,
         规则ID, 方式, 变化: { 地点, 时段, 天气 },
         CG覆盖, CG名, 退出CG, 恢复素材, 延后, 可覆盖
       }

     优先级/规则：
       1. 作者固定（来源=作者固定/手动锁定）的节点绑定地点最高；界面.场景和
          变量换地点都不覆盖它，但未锁定的时段/天气/旗标条件规则仍可在同地点
          重选；界面.cg 仍可覆盖/退出（CG 走页面现有素材路）。
       2. 节点绑定先按运行时已提交变量过 b.条件，再选最高优先级（平级取后
          出现的一条）。有绑定但条件全不满足时，不用节点.背景配置旧快照冒充，
          保留符合条件的一般绑定或回退到旧场景/当前地点；只有无绑定表的旧卡
          才使用节点背景快照。选中的绑定优先用自身背景、地点、时段、锁定、素材。
       3. 选景顺序：作者显式指定且锁定匹配的绑定素材 → 精确规则 → 近似天气
          （回退含）→ 同时段基础图（回退含）→ 作者显式但未锁定的绑定素材 →
          地点默认图/旧节点快照兜底 → 保留上一背景。编译期地点默认图/规则
          命中快照不算作者显式绑定素材。
       4. 老卡（图.自动背景 不存在/非对象/未启用）：可用=false、拦截=false、
          动作='无'，页面原有场景逻辑一个字节不改。
       5. 带 条件 的规则和绑定都按传入的已提交变量严格求值；条件缺值、未知
          类型或歧义一律按不满足，不把未求值/静态预解析值当命中。

     导出缺口（据实说明，不虚报）：
       · 页面图.自动背景 已有 地点[].规则[].素材、绑定[].背景.素材 的
         地址/代号/用途/名称（编译时已解析），动态素材本身不缺；
         缺的是「作者用哪些变量名存 地点/时段/天气」的映射字段。
         兼容补口：调用方传 输入.变量名；不改编译器。
       · 页面图.自动背景 没有“未绑定节点的默认地点”；本函数依次回退到
         当前状态、变量、节点.场景（旧字段，仅当地点已登记时使用）。
       · CG 地址不在自动背景表里（按设计归页面 manifest 的 素材路('cg',名)）；
         本函数只返回 CG名/恢复素材，页面据 延后 字段决定何时落舞台。

     3 个关键源码位置（K3 接线）：
       1) prototype/自动背景配置.js:583-641（导出配置；舞台形状见 537-576）
       2) galgame前端项目/tools/编译.mjs:1586-1612（写 页面图.自动背景/
          页面图.节点[].背景配置；68-80 是 vm 桥接同一份纯函数）
       3) galgame前端项目/页面/引擎.js 本节（页面调用 引擎.自动背景决策）
     ============================================================ */
  var 自动背景决策版本 = 1
  var 自动背景默认时段表 = ['清晨', '日出', '白天', '正午', '黄昏', '日落', '夜晚', '深夜', '黎明']
  var 自动背景默认天气表 = ['晴', '少云', '多云', '阴天', '薄雾', '浓雾', '毛毛雨', '小雨', '中雨', '大雨', '暴雨',
    '雷雨', '雷暴', '阵风', '大风', '雨后初晴', '积水', '初雪', '小雪', '大雪', '暴雪', '霜冻',
    '炎热', '热浪', '海雾', '台风', '扬沙', '沙尘', '冰雹', '基础']
  var 自动背景默认回退表 = ['近似天气', '同时段基础图', '地点默认图', '保留上一背景']
  var 自动背景默认取景表 = ['默认', '远景', '全景', '中景', '近景', '特写', '临时镜头', '回忆', '异地插镜']
  var 自动背景时段别名 = { 晨: '清晨', 早上: '清晨', 早晨: '清晨', 上午: '白天', 下午: '白天', 午后: '白天',
    中午: '正午', 午休: '正午', 傍晚: '黄昏', 夕阳: '黄昏', 放学后: '黄昏', 课后: '黄昏', 晚上: '夜晚', 夜里: '夜晚', 凌晨: '深夜', 黎明前: '深夜', 半夜: '深夜' }
  /* 室外天气只有 晴 / 雨 / 雪 三桶：没专门画雾/风/沙尘等特化图时，
     任何非雨非雪天气都收口到晴天兜底；特化图由作者写精确规则优先命中。
     别名只做「归并成已有合法词」，不改强度语义。 */
  var 自动背景天气别名 = {
    晴天: '晴', 晴空: '晴', 晴空万里: '晴', 大太阳: '晴', 晴朗: '晴', 放晴: '晴', 晴好: '晴', 大晴: '晴', 阴: '阴天',
    雾: '薄雾', 雾气: '薄雾',
    风: '阵风', 微风: '阵风', 吹风: '阵风', 起风: '阵风', 刮风: '阵风',
    强风: '大风', 狂风: '大风',
    高温: '炎热', 闷热: '炎热', 酷暑: '热浪', 沙尘暴: '沙尘',
    下雨: '小雨', 降雨: '小雨', 雨天: '小雨', 雨: '小雨', 阵雨: '小雨', 细雨: '小雨', 阴雨: '小雨', 落雨: '小雨',
    骤雨: '大雨', 暴风雨: '暴雨', 倾盆大雨: '暴雨', 雷电: '雷雨', 雷阵雨: '雷雨',
    雪: '小雪', 下雪: '小雪', 雪天: '小雪', 中雪: '小雪', 飘雪: '小雪', 降雪: '小雪', 飞雪: '小雪', 积雪: '小雪'
  }
  var 自动背景天气族表 = {
    晴: ['晴', '少云', '多云', '阴天', '薄雾', '浓雾', '海雾', '雨后初晴', '阵风', '大风',
      '炎热', '热浪', '扬沙', '沙尘', '基础'],
    雨: ['毛毛雨', '小雨', '中雨', '大雨', '暴雨', '雷雨', '雷暴', '台风', '积水', '冰雹'],
    雪: ['初雪', '小雪', '大雪', '暴雪', '霜冻']
  }
  var 自动背景默认变量名 = {
    地点: ['地点ID', '当前地点', '地点', '场景', '地点名'],
    时段: ['时段', '当前时段', '时间', '时辰'],
    天气: ['天气', '当前天气']
  }

  function 自动背景文(x) { return String(x === null || x === undefined ? '' : x).trim() }
  function 自动背景对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x) }
  function 自动背景数组(x) { return Array.isArray(x) ? x : [] }
  function 自动背景布尔(x, 兜底) {
    if (x === undefined || x === null || x === '') return !!兜底
    if (x === false || x === 0 || x === 'false' || x === '0' || x === '关') return false
    if (x === true || x === 1 || x === 'true' || x === '1' || x === '开') return true
    return !!x
  }
  function 自动背景唯一(列) {
    var 见 = Object.create(null), 出 = []
    自动背景数组(列).forEach(function (x) {
      var s = 自动背景文(x)
      if (s && !见[s]) { 见[s] = true; 出.push(s) }
    })
    return 出
  }
  function 自动背景表(名, 兜底) {
    try {
      var api = 根.自动背景配置
      if (api && Array.isArray(api[名]) && api[名].length) return api[名]
    } catch (e) { }
    return 兜底 || []
  }
  function 自动背景默认(配置, 键) {
    var d = 自动背景对象(配置 && 配置.默认) ? 配置.默认 : null
    return d ? d[键] : undefined
  }
  function 自动背景规范时段(x) {
    var s = 自动背景文(x)
    if (!s) return ''
    return 自动背景时段别名[s] || s
  }
  function 自动背景规范天气(x) {
    var s = 自动背景文(x)
    if (!s) return ''
    return 自动背景天气别名[s] || s
  }
  function 自动背景时段族(s) {
    s = 自动背景规范时段(s)
    if (s === '日出') return '清晨'
    if (s === '正午') return '白天'
    if (s === '深夜' || s === '黎明') return '夜晚'
    return s
  }
  function 自动背景天气族(s) {
    s = 自动背景规范天气(s)
    for (var k in 自动背景天气族表) {
      if (Object.prototype.hasOwnProperty.call(自动背景天气族表, k) &&
        自动背景天气族表[k].indexOf(s) >= 0) return k
    }
    return s
  }
  function 自动背景时段近似(甲们, 乙们) {
    for (var i = 0; i < 甲们.length; i++) for (var j = 0; j < 乙们.length; j++) {
      if (甲们[i] === 乙们[j]) return true
      if (自动背景时段族(甲们[i]) && 自动背景时段族(甲们[i]) === 自动背景时段族(乙们[j])) return true
    }
    return false
  }
  function 自动背景天气近似(甲们, 乙们) {
    for (var i = 0; i < 甲们.length; i++) for (var j = 0; j < 乙们.length; j++) {
      if (甲们[i] === 乙们[j] && 甲们[i] !== '基础') return true
      if (自动背景天气族(甲们[i]) && 自动背景天气族(甲们[i]) === 自动背景天气族(乙们[j])) return true
    }
    return false
  }
  function 自动背景规范时段们(x) {
    var 列 = Array.isArray(x) ? x : (typeof x === 'string' ? x.split(/[、,，+＋/&]/) : [])
    var 表 = 自动背景表('时段表', 自动背景默认时段表)
    return 自动背景唯一(列.map(自动背景规范时段).filter(function (s) { return 表.indexOf(s) >= 0 }))
  }
  function 自动背景规范天气值(x) {
    var 出 = [], 表 = 自动背景表('天气表', 自动背景默认天气表)
    function 收(v) {
      if (Array.isArray(v)) { v.forEach(收); return }
      if (自动背景对象(v)) {
        ;['名称', 'name', '天气', '值', 'value', 'id'].forEach(function (k) {
          if (v[k] !== undefined && v[k] !== null && v[k] !== '') 收(v[k])
        })
        return
      }
      var s = 自动背景文(v)
      if (!s) return
      s.split(/[、,，+＋/&]/).forEach(function (段) {
        var w = 自动背景规范天气(段)
        if (表.indexOf(w) >= 0) 出.push(w)
      })
    }
    收(x)
    return 自动背景唯一(出)
  }
  function 自动背景规范天气们(x) { return 自动背景规范天气值(x) }
  function 自动背景规范回退(x) {
    if (x === undefined || x === null || x === '') return null
    var 列 = Array.isArray(x) ? x : String(x).split(/[、,，;；]/)
    var 表 = 自动背景表('回退表', 自动背景默认回退表), 出 = []
    列.forEach(function (s) {
      s = 自动背景文(s)
      if (表.indexOf(s) >= 0 && 出.indexOf(s) < 0) 出.push(s)
    })
    if (出.indexOf('保留上一背景') < 0) 出.push('保留上一背景')
    return 出
  }
  function 自动背景有效回退(配置, 地点, 规则, 绑定) {
    return 自动背景规范回退(绑定 && 绑定.回退) ||
      自动背景规范回退(绑定 && 绑定.背景 && 绑定.背景.回退) ||
      自动背景规范回退(规则 && 规则.回退) ||
      自动背景规范回退(地点 && 地点.回退) ||
      自动背景规范回退(自动背景默认(配置, '回退')) ||
      自动背景默认回退表.slice()
  }
  function 自动背景规范锁定(x) {
    if (x === undefined || x === null || x === '') return null
    if (typeof x === 'boolean' || x === 0 || x === 1 || x === 'true' || x === 'false') {
      var 全 = 自动背景布尔(x, false)
      return { 地点: 全, 时段: 全, 天气: 全 }
    }
    if (!自动背景对象(x)) return null
    return { 地点: 自动背景布尔(x.地点, false), 时段: 自动背景布尔(x.时段, false), 天气: 自动背景布尔(x.天气, false) }
  }
  function 自动背景合并锁定(配置, 地点, 规则, 绑定) {
    var 出 = { 地点: false, 时段: false, 天气: false }
    var 源 = [自动背景默认(配置, '锁定'), 地点 && 地点.锁定, 规则 && 规则.锁定]
    if (自动背景对象(绑定)) {
      源.push(绑定.锁定)
      if (自动背景对象(绑定.背景)) 源.push(绑定.背景.锁定)
    }
    源.forEach(function (x) {
      x = 自动背景规范锁定(x)
      if (!x) return
      出.地点 = 出.地点 || x.地点
      出.时段 = 出.时段 || x.时段
      出.天气 = 出.天气 || x.天气
    })
    return 出
  }
  function 自动背景小时时段(v, 配置) {
    var n = Number(v)
    if (!isFinite(n) || n < 0 || n > 24) return ''
    var h = ((n % 24) + 24) % 24
    try {
      var api = 根.自动背景配置
      if (api && typeof api.选时段 === 'function') {
        var s = api.选时段(h, 自动背景数组(配置 && 配置.时段边界))
        if (s) {
          s = 自动背景规范时段(s)
          if (自动背景表('时段表', 自动背景默认时段表).indexOf(s) >= 0) return s
        }
      }
    } catch (e) { }
    var 列 = 自动背景数组(配置 && 配置.时段边界)
    for (var i = 0; i < 列.length; i++) {
      var t = 列[i] || {}, 起 = Number(t.起), 止 = Number(t.止)
      if (!isFinite(起)) 起 = 0
      if (!isFinite(止)) 止 = 24
      if (起 === 止) continue
      if (起 < 止 ? h >= 起 && h < 止 : h >= 起 || h < 止) {
        var 规 = 自动背景规范时段(t.时段)
        if (自动背景表('时段表', 自动背景默认时段表).indexOf(规) >= 0) return 规
      }
    }
    return ''
  }
  function 自动背景规范时刻(x, 配置) {
    if (Array.isArray(x)) {
      for (var i = 0; i < x.length; i++) {
        var 一 = 自动背景规范时刻(x[i], 配置)
        if (一) return 一
      }
      return ''
    }
    if (自动背景对象(x)) {
      var 候 = x.时段 !== undefined ? x.时段 : (x.时间 !== undefined ? x.时间 : (x.值 !== undefined ? x.值 : (x.value !== undefined ? x.value : (x.名称 !== undefined ? x.名称 : x.name))))
      return 自动背景规范时刻(候, 配置)
    }
    var s = 自动背景文(x)
    if (!s) return ''
    if (/^-?\d+(?:\.\d+)?$/.test(s)) return 自动背景小时时段(s, 配置)
    var 规 = 自动背景规范时段(s)
    return 自动背景表('时段表', 自动背景默认时段表).indexOf(规) >= 0 ? 规 : ''
  }
  function 自动背景地点值(x) {
    var 出 = []
    function 收(v) {
      if (Array.isArray(v)) { v.forEach(收); return }
      if (自动背景对象(v)) {
        ;['名称', 'name', 'id', '地点', '地点ID', '值', 'value'].forEach(function (k) {
          if (v[k] !== undefined && v[k] !== null && v[k] !== '') 收(v[k])
        })
        return
      }
      var s = 自动背景文(v)
      if (s) 出.push(s)
    }
    收(x)
    return 自动背景唯一(出)
  }
  function 自动背景找地点(配置, 值) {
    var s = 自动背景文(值)
    if (!s || !自动背景对象(配置)) return null
    var 列 = 自动背景数组(配置.地点)
    for (var i = 0; i < 列.length; i++) {
      var p = 列[i]
      if (!自动背景对象(p)) continue
      if (自动背景文(p.id) === s || 自动背景文(p.名称) === s) return p
      var 别名 = 自动背景数组(p.别名)
      for (var j = 0; j < 别名.length; j++) if (自动背景文(别名[j]) === s) return p
    }
    return null
  }
  function 自动背景报告地点(配置, 值, 当前, 抽, 观察) {
    if (typeof 值 !== 'string') return null
    var 原 = 值.trim()
    if (!/[\u3400-\u9fff]/.test(原) || /[/\\<>%\r\n]/.test(原)) return null
    var 列 = 自动背景数组(配置.地点).filter(自动背景地点可自动)
    function 单一(匹配, 层级) {
      var 优先 = 匹配.length ? Math.max.apply(null, 匹配.map(function (项) { return Number(项.匹配优先级) || 0 })) : 0
      var 同档 = 匹配.filter(function (项) { return (Number(项.匹配优先级) || 0) === 优先 })
      var 留 = 同档.length > 1 && 同档.find(function (项) { return 项.id === 当前?.id })
      var 选 = 同档.length <= 1 ? 同档[0] || null : 留 || (抽 ? 同档[抽(同档.length, '地点')] : null)
      if (typeof 观察 === 'function') 观察({ 输入: 原, 层级: 同档.length ? 层级 : '无匹配',
        候选: 同档.map(function (项) { return { id: 项.id, 名称: 项.名称 } }), 维持当前: !!留,
        选中: 选?.id || '' })
      return 选
    }
    function 键(s) { return 自动背景文(s).normalize('NFKC').replace(/[\s·・「」“”"'《》]/gu, '') }
    function 可别名(p) { return (p.匹配 || 配置.地点匹配默认) !== '精确匹配' }
    function 词(p) { return [p.名称].concat(可别名(p) ? 自动背景数组(p.别名) : []).map(键).filter(Boolean) }
    function 全等(p) { return 自动背景文(p.名称) === 原 || (可别名(p) && 词(p).includes(归)) }
    var 归 = 键(原), 修饰 = 归.replace(/[里内]$/u, '')
    // 只认作者显式大类ID，不从旧名称推断父子关系。登记长专名仍可完整匹配。
    var 根们 = 列.filter(function (p) { return !自动背景文(p.大类地点) })
    var 已登记 = 列.some(全等), 可组合 = 归.length <= 40
    var 候选 = 根们.map(function (p) {
      var 尾 = 词(p).filter(function (名) {
        return 可别名(p) && (可组合 || 已登记) && Array.from(名).length >= 2 && 修饰.endsWith(名)
      }).sort(function (a, b) { return b.length - a.length })[0]
      if (自动背景文(p.名称) === 原) 尾 = 归
      return { 地点: p, 尾: 尾 || '', 命中: 全等(p) || !!尾 }
    }).filter(function (项) { return 项.命中 })
    if (!候选.length) {
      // 精确模式及既有非组合专名：由登记的父ID确定类别，不做后缀猜测。
      候选 = 根们.filter(function (p) {
        return 列.some(function (子) { return 子.大类地点 === p.id && 全等(子) })
      }).map(function (p) { return { 地点: p, 尾: '' } })
    }
    if (!候选.length) return 单一([], '无匹配')
    var 最长 = Math.max.apply(null, 候选.map(function (项) { return 项.尾.length }))
    候选 = 候选.filter(function (项) { return 项.尾.length === 最长 })
    var 大 = 单一(候选.map(function (项) { return 项.地点 }), '大地点')
    if (!大) return null
    var 尾 = 候选.find(function (项) { return 项.地点 === 大 }).尾
    var 前缀 = 尾 ? 修饰.slice(0, -尾.length) : ''
    var 子们 = 列.filter(function (p) { return p.大类地点 === 大.id })
    var 命子 = 子们.filter(function (p) {
      if (全等(p)) return true
      if (!前缀 || !可组合 || !可别名(p)) return false
      return 词(p).some(function (名) {
        return 词(大).some(function (大名) {
          return 大名.length >= 2 && 名.endsWith(大名) && 名.slice(0, -大名.length) === 前缀
        })
      })
    })
    return 命子.length ? 单一(命子, '同大地点前缀') : 大
  }

  function 自动背景找地点们(配置, 值) {
    var 列 = 自动背景地点值(值)
    for (var i = 0; i < 列.length; i++) {
      var p = 自动背景找地点(配置, 列[i])
      if (p) return p
    }
    return null
  }
  function 自动背景地点可自动(p) {
    return !!p && !自动背景布尔(p.禁用, false) && 自动背景布尔(p.自动, true)
  }
  function 自动背景读变量(变量, 名) {
    if (!自动背景对象(变量)) return undefined
    var 键 = 自动背景文(名)
    if (!键) return undefined
    if (Object.prototype.hasOwnProperty.call(变量, 键)) return 变量[键]
    var 段 = 键.split('.'), 走 = 变量
    for (var i = 0; i < 段.length; i++) {
      if (!自动背景对象(走) || !Object.prototype.hasOwnProperty.call(走, 段[i])) return undefined
      走 = 走[段[i]]
    }
    return 走
  }
  function 自动背景变量值(变量, 名们) {
    var 列 = Array.isArray(名们) ? 名们 : (名们 ? [名们] : [])
    for (var i = 0; i < 列.length; i++) {
      var v = 自动背景读变量(变量, 列[i])
      if (v !== undefined && v !== null && v !== '') return v
    }
    return undefined
  }
  function 自动背景变量名表(输入) {
    var 源 = 自动背景对象(输入 && 输入.变量名) ? 输入.变量名 : {}
    var 出 = {}
    ;['地点', '时段', '天气'].forEach(function (k) {
      var v = 源[k], 列 = []
      if (typeof v === 'string') {
        if (自动背景文(v)) 列.push(自动背景文(v))
      } else if (Array.isArray(v)) {
        v.forEach(function (x) { var s = 自动背景文(x); if (s) 列.push(s) })
      }
      if (!列.length) 列 = 自动背景默认变量名[k].slice()
      出[k] = 列
    })
    return 出
  }
  function 自动背景节点(图, 节点id) {
    var 列 = 自动背景数组(图 && 图.节点)
    for (var i = 0; i < 列.length; i++) {
      var n = 列[i]
      if (n && 自动背景文(n.id) === 节点id) return n
    }
    return null
  }
  /* 绑定条件用运行时已提交变量先滤再选；优先级相同仍按旧约定取后出现的一条。
     诊断.有绑定/有符合 供基线判断「作者写了绑定但条件全不满足」，不得回退旧快照。 */
  function 自动背景节点绑定(配置, 节点id, 变量, 诊断) {
    var 列 = 自动背景数组(配置 && 配置.绑定)
    var 选 = null, 最 = -Infinity, 有 = 0, 过 = 0
    for (var i = 0; i < 列.length; i++) {
      var b = 列[i]
      if (!自动背景对象(b) || 自动背景文(b.节点) !== 节点id) continue
      有++
      if (!自动背景条件过(b.条件, 变量).过) continue
      过++
      var p = Number(b.优先级)
      if (!isFinite(p)) p = 0
      if (!选 || p >= 最) { 选 = b; 最 = p }
    }
    if (自动背景对象(诊断)) {
      诊断.有绑定 = 有 > 0
      诊断.有符合 = 过 > 0
      诊断.拒绝数 = 有 - 过
    }
    return 选
  }
  function 自动背景绑定显式素材(b) {
    if (!自动背景对象(b) || !Object.prototype.hasOwnProperty.call(b, '素材')) return false
    var m = b.素材
    if (m === undefined || m === null || m === '') return false
    if (typeof m === 'string') return !!自动背景文(m)
    return 自动背景对象(m) && Object.keys(m).length > 0
  }
  function 自动背景快照显式素材(背景) {
    if (!自动背景对象(背景) || !自动背景素材(背景.素材)) return false
    var 提 = 自动背景文(背景.提示)
    if (提 === '事件直接指定素材') return true
    if (提 === '精确匹配' || 提 === '近似天气' || 提 === '同时段基础图' || 提 === '地点默认图') return false
    /* 旧卡快照没有 提示：沿用旧行为，把快照素材当作节点绑定素材。 */
    return !提
  }
  /* 选中绑定自己的已解析背景优先；原始地点/时段/天气/锁定是作者本次绑定值，
     覆盖旧快照。非作者显式指定的素材一律不留在基线上，避免把编译期
     地点默认图/规则命中图冒充成“作者绑定素材”。 */
  function 自动背景绑定背景(配置, 绑定) {
    var 源 = 自动背景对象(绑定 && 绑定.背景) ? 绑定.背景 : null
    var 出 = {}
    if (源) Object.keys(源).forEach(function (k) { 出[k] = 源[k] })
    var 地 = 自动背景文(绑定 && 绑定.地点)
    if (地) {
      var p = 自动背景找地点(配置, 地)
      出.地点ID = p ? 自动背景文(p.id) : 地
      出.地点 = p ? (自动背景文(p.名称) || 自动背景文(p.id)) : 地
    }
    var 时 = 自动背景规范时刻(绑定 && 绑定.时段, 配置)
    if (时) 出.时段 = 时
    var 天 = 自动背景规范天气值(绑定 && 绑定.天气)
    if (天.length) 出.天气 = 天
    if (自动背景对象(绑定) && 绑定.锁定 !== undefined) 出.锁定 = 绑定.锁定
    if (自动背景对象(绑定) && 绑定.回退 !== undefined && 绑定.回退 !== null && 绑定.回退 !== '') 出.回退 = 绑定.回退
    if (自动背景对象(绑定) && 自动背景文(绑定.取景) && 绑定.取景 !== '默认') 出.取景 = 绑定.取景
    if (自动背景对象(绑定) && 自动背景文(绑定.返回地点)) 出.返回地点 = 绑定.返回地点
    var 显式 = 自动背景绑定显式素材(绑定)
    var m = 显式 ? (自动背景素材(绑定 && 绑定.素材) || 自动背景素材(源 && 源.素材)) : null
    if (m) 出.素材 = m
    else delete 出.素材
    if (自动背景对象(绑定) && 自动背景文(绑定.来源)) 出.来源 = 自动背景文(绑定.来源)
    else if (!自动背景文(出.来源)) 出.来源 = '作者固定'
    if (!自动背景文(出.状态)) 出.状态 = '保留上一背景'
    return { 背景: 出, 显式素材: !!(显式 && m) }
  }
  function 自动背景节点基线(图, 配置, 节点id, 变量) {
    if (!节点id) return null
    var 节点obj = 自动背景节点(图, 节点id)
    var 诊断 = {}
    var 绑定 = 自动背景节点绑定(配置, 节点id, 变量, 诊断)
    var 节点快照 = 节点obj && 自动背景对象(节点obj.背景配置) ? 节点obj.背景配置 : null
    var 背景 = null, 显式素材 = false
    if (绑定) {
      var 建 = 自动背景绑定背景(配置, 绑定)
      背景 = 建.背景
      显式素材 = 建.显式素材
    } else if (!诊断.有绑定 && 节点快照) {
      /* 只有节点背景快照、没有绑定表的旧卡仍可用；有绑定但条件全不满足时，
         快照可能来自上次编译的另一条（被拒）绑定，不能拿来冒充。 */
      背景 = 节点快照
      显式素材 = 自动背景快照显式素材(节点快照)
    }
    if (!背景 && !绑定) return null
    if (!自动背景对象(背景)) 背景 = {}
    var 来源 = 自动背景文(背景.来源) || 自动背景文(绑定 && 绑定.来源) || '作者固定'
    return { 节点: 节点obj, 绑定: 绑定, 背景: 背景, 来源: 来源,
      作者固定: 来源 === '作者固定' || 来源 === '手动锁定',
      显式素材: 显式素材, 有绑定: 诊断.有绑定 === true,
      条件全拒: 诊断.有绑定 === true && !绑定 }
  }
  function 自动背景素材(x) {
    if (typeof x === 'string') {
      var s = 自动背景文(x)
      if (!s) return null
      if (/^(https?:\/\/|data:|assets\/|media\/|vault\/media\/)/i.test(s)) return { 地址: s }
      return null
    }
    if (!自动背景对象(x)) return null
    var 地址 = 自动背景文(x.地址)
    if (!地址) return null
    var 出 = { 地址: 地址 }
    ;['代号', 'id', '用途', '名称'].forEach(function (k) {
      var v = 自动背景文(x[k])
      if (v) 出[k] = v
    })
    return 出
  }
  function 自动背景深素材(m) {
    if (!自动背景对象(m)) return null
    var 出 = {}
    ;['地址', '代号', 'id', '用途', '名称', '源', '目标', '外链'].forEach(function (k) {
      if (m[k] !== undefined) 出[k] = m[k]
    })
    return 出
  }
  function 自动背景装素材(出, 素材, 仅参考) {
    if (!自动背景对象(素材) || !自动背景文(素材.地址)) return
    出.素材 = 自动背景深素材(素材)
    出.地址 = 自动背景文(素材.地址)
    出.代号 = 自动背景文(素材.代号)
    出.id = 自动背景文(素材.id)
    出.用途 = 自动背景文(素材.用途)
    出.名称 = 自动背景文(素材.名称)
    if (!仅参考) 出.类型 = '背景'
  }
  function 自动背景当前素材(x) {
    if (typeof x === 'string') {
      var s = 自动背景文(x)
      return s ? { 地址: s } : null
    }
    if (!自动背景对象(x)) return null
    var 地址 = 自动背景文(x.地址 || x.背景路 || x.当前背景路 || x.路 || x.src)
    if (!地址) return null
    var 出 = { 地址: 地址 }
    var 码 = 自动背景文(x.代号 || x.背景码 || x.当前背景码)
    if (码) 出.代号 = 码
    ;['id', '用途', '名称'].forEach(function (k) {
      var v = 自动背景文(x[k])
      if (v) 出[k] = v
    })
    return 出
  }
  function 自动背景当前背景素材(当前) {
    if (!自动背景对象(当前)) return null
    var m = 自动背景当前素材(当前.恢复素材) || 自动背景当前素材(当前.背景素材)
    if (m) return m
    if (自动背景布尔(当前.剧情CG || 当前.当前剧情CG, false)) return null
    return 自动背景当前素材(当前)
  }
  function 自动背景当前地点(配置, 当前) {
    if (!自动背景对象(当前)) return null
    var 值们 = []
    ;[当前.地点ID, 当前.地点, 当前.场景].forEach(function (v) {
      自动背景地点值(v).forEach(function (s) { 值们.push(s) })
    })
    for (var i = 0; i < 值们.length; i++) {
      var p = 自动背景找地点(配置, 值们[i])
      if (p) return p
    }
    return null
  }
  function 自动背景节点旧场景(图, 配置, 节点id) {
    var n = 自动背景节点(图, 节点id)
    if (!n || n.场景 === undefined || n.场景 === null || 自动背景文(n.场景) === '') return null
    if (自动背景是叙事伪场景(n.场景)) return null
    return 自动背景找地点们(配置, n.场景)
  }
  function 自动背景是叙事伪场景(x) {
    var s = 自动背景文(x)
    if (!s) return false
    if (/^(回忆|回想|追忆|预言|预报|预知|梦境|梦中|幻觉|想象|梦)$/.test(s)) return true
    return /^(回忆|回想|追忆|预言|预报|预知|梦境|梦中|幻觉|想象|梦)\s*[:：·\-—]/.test(s)
  }
  function 自动背景条件空(条件) {
    if (条件 === undefined || 条件 === null || 条件 === '' || 条件 === false) return true
    if (Array.isArray(条件)) return 条件.length === 0
    if (自动背景对象(条件)) return Object.keys(条件).length === 0
    return false
  }
  /* 自动背景规则条件只认两种已有作者写法：
       ① 导图结构化条件 {类型:'变量比较'|'事件状态'|'里程碑'|'是否解锁'|'组合', ...}；
       ② 作者「变量触发」的多行条件数组 [{变量,比较,值}, ...]（多条固定为「且」）。
     求值前先过引擎既有的严格变量读取：变量缺位/缺值/未知类型/歧义都按不满足，
     不拿静态预解析结果冒充条件命中，也不执行手写 EJS。 */
  function 自动背景条件符(x) {
    var s = 自动背景文(x)
    if (s === '≥') return '>='
    if (s === '≤') return '<='
    if (s === '≠') return '!='
    if (s === '＝' || s === '==') return '='
    if (s === '===') return '=='
    return s
  }
  function 自动背景条件行(c) {
    if (!自动背景对象(c)) return { 好: false, 因: '条件行不是对象' }
    var 名 = 自动背景文(c.变量)
    if (!名) return { 好: false, 因: '条件行缺少变量名' }
    var 符 = 自动背景条件符(c.比较)
    if (['=', '!=', '>=', '>', '<=', '<', '包含', '不包含'].indexOf(符) < 0) return { 好: false, 因: '比较符不认识：' + (符 || '(空)') }
    if (!Object.prototype.hasOwnProperty.call(c, '值')) return { 好: false, 因: '条件行缺少值' }
    var v = c.值
    if (v === undefined || v === null) return { 好: false, 因: '条件行的值为空' }
    if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') return { 好: false, 因: '条件值不是布尔/数字/字符串' }
    if (typeof v === 'number' && !isFinite(v)) return { 好: false, 因: '条件值不是有限数字' }
    if (typeof v === 'string' && v === '') return { 好: false, 因: '条件行的值为空' }
    if ((符 === '包含' || 符 === '不包含') && typeof v !== 'string') return { 好: false, 因: '包含条件只认字符串值' }
    return { 好: true, 名: 名, 符: 符, 值: v }
  }
  function 自动背景条件行过(c, 变量) {
    var 行 = 自动背景条件行(c)
    if (!行.好) return { 过: false, 因: 行.因 }
    if (!Object.prototype.hasOwnProperty.call(变量, 行.名)) return { 过: false, 因: '变量缺位：' + 行.名 }
    var 现 = 变量[行.名]
    if (现 === undefined || 现 === null) return { 过: false, 因: '变量缺值：' + 行.名 }
    if (行.符 === '包含') return { 过: String(现).indexOf(String(行.值)) >= 0, 因: '' }
    if (行.符 === '不包含') return { 过: String(现).indexOf(String(行.值)) < 0, 因: '' }
    if ((行.符 === '>' || 行.符 === '<' || 行.符 === '>=' || 行.符 === '<=') &&
      (typeof 现 === 'boolean' || typeof 行.值 === 'boolean' || !isFinite(Number(现)) || !isFinite(Number(行.值)))) {
      return { 过: false, 因: '大小比较要求两边都是数字：' + 行.名 }
    }
    var 判 = 根.引擎.求值({ 类型: '变量比较', 变量: 行.名, 比较: 行.符, 值: 行.值 }, 变量)
    if (!判 || 判.过 !== true) return { 过: false, 因: '' }
    return { 过: true, 因: '' }
  }
  function 自动背景条件数组过(条件, 变量) {
    for (var i = 0; i < 条件.length; i++) {
      var r = 自动背景条件行过(条件[i], 变量)
      if (!r.过) return { 过: false, 因: r.因 || '' }
    }
    return { 过: true, 因: '' }
  }
  function 自动背景条件对象过(c, 变量) {
    if (!目标条件合法(c, 0)) return { 过: false, 因: '条件格式不受支持' }
    var 名们 = []
    目标条件读名(c, 名们)
    for (var i = 0; i < 名们.length; i++) {
      var 名 = 自动背景文(名们[i])
      if (!名 || !Object.prototype.hasOwnProperty.call(变量, 名)) return { 过: false, 因: '变量缺位：' + (名 || '(空)') }
      var 值 = 变量[名]
      if (值 === undefined || 值 === null) return { 过: false, 因: '变量缺值：' + 名 }
    }
    var 判 = 根.引擎.求值(c, 变量)
    if (!判 || 判.过 !== true) {
      if (判 && 判.类型 === '未知') return { 过: false, 因: '未知条件类型' }
      return { 过: false, 因: '' }
    }
    return { 过: true, 因: '' }
  }
  function 自动背景条件过(条件, 变量) {
    if (自动背景条件空(条件)) return { 过: true, 因: '' }
    var 看 = 读变量(变量)
    if (Array.isArray(条件)) return 自动背景条件数组过(条件, 看)
    if (!自动背景对象(条件)) return { 过: false, 因: '条件不是数组或对象' }
    if (自动背景文(条件.手写ejs)) return { 过: false, 因: '不执行手写 EJS 条件' }
    if (自动背景文(条件.类型)) return 自动背景条件对象过(条件, 看)
    if (自动背景文(条件.组合模式) === '或' || 自动背景文(条件.逻辑方式) === '逐条') return { 过: false, 因: '不支持或门/逐条条件' }
    if (Array.isArray(条件.条件们)) {
      for (var i = 0; i < 条件.条件们.length; i++) if (条件.条件们[i] && 自动背景文(条件.条件们[i].逻辑) === '或') return { 过: false, 因: '不支持或门条件' }
      return 自动背景条件数组过(条件.条件们, 看)
    }
    if (Array.isArray(条件.条件)) {
      for (var j = 0; j < 条件.条件.length; j++) if (条件.条件[j] && 自动背景文(条件.条件[j].逻辑) === '或') return { 过: false, 因: '不支持或门条件' }
      return 自动背景条件数组过(条件.条件, 看)
    }
    if (Object.prototype.hasOwnProperty.call(条件, '变量')) return 自动背景条件行过(条件, 看)
    return { 过: false, 因: '条件形状无法识别' }
  }
  function 自动背景规则适配(规则, 时段, 天气, 模式) {
    var 原时 = Array.isArray(规则 && 规则.时段) ? 规则.时段 : ((规则 && 自动背景文(规则.时段)) ? [规则.时段] : [])
    var 原天 = Array.isArray(规则 && 规则.天气) ? 规则.天气 : ((规则 && 自动背景文(规则.天气)) ? [规则.天气] : [])
    var 时 = 自动背景规范时段们(规则 && 规则.时段)
    var 天 = 自动背景规范天气们(规则 && 规则.天气)
    if (原时.length && !时.length) return false
    if (原天.length && !天.length) return false
    if (时.length && !时段) return false
    if (时.length) {
      if (模式 === '精确') {
        if (时.indexOf(时段) < 0) return false
      } else if (!自动背景时段近似(时, [时段])) return false
    }
    if (天.length && (!天气 || !天气.length)) return false
    if (天.length) {
      if (模式 === '精确') {
        if (!天气.some(function (w) { return 天.indexOf(w) >= 0 })) return false
      } else if (模式 === '近似') {
        if (!自动背景天气近似(天, 天气)) return false
      } else if (模式 === '基础') {
        if (天.indexOf('基础') < 0) return false
      }
    }
    return true
  }
  function 自动背景日落天气档(规则, 时段, 天气, 季节) {
    if (时段 !== '黄昏' || 规则.允许日落补黄昏 !== true || !/^[春夏秋冬]$/.test(季节) || 规则.季节 !== 季节) return 0
    var 登记时段 = 自动背景规范时段们(规则.时段)
    if (登记时段.length !== 1 || 登记时段[0] !== '日落') return 0
    var 登记天气 = 自动背景规范天气们(规则.天气)
    if (!天气.length && !登记天气.length) return 2
    var 本景天气 = 天气.filter(function (项) { return 项 !== '基础' })
    登记天气 = 登记天气.filter(function (项) { return 项 !== '基础' })
    if (登记天气.some(function (项) { return 本景天气.includes(项) })) return 2
    return 自动背景天气近似(登记天气, 本景天气) ? 1 : 0
  }
  function 自动背景区分日落(地点, 时段) {
    return 时段 === '日落' || (时段 === '黄昏' && 自动背景数组(地点?.规则).some(function (项) {
      var 登记时段 = 自动背景规范时段们(项?.时段)
      return 登记时段.length === 1 && 登记时段[0] === '日落'
    }))
  }
  function 自动背景记问题(问题, 级别, 话) {
    if (!Array.isArray(问题)) return
    var s = 自动背景文(话)
    if (!s) return
    for (var i = 0; i < 问题.length; i++) if (问题[i] && 问题[i].话 === s) return
    if (问题.length >= 24) return
    问题.push({ 级别: 级别 === '红' ? '红' : '黄', 话: s })
  }
  function 自动背景候选规则(配置, 地点, 节点id, 时段, 天气, 模式, 问题, 变量, 季节) {
    var 列 = []
    function 收(r) {
      if (!自动背景对象(r) || (r.季节 && r.季节 !== 季节)) return
      if (r.范围 === '地点' && 自动背景文(r.地点) && 自动背景文(r.地点) !== 自动背景文(地点 && 地点.id)) return
      if (r.范围 === '节点' && 自动背景文(r.节点) && 自动背景文(r.节点) !== 自动背景文(节点id)) return
      if (!自动背景条件空(r.条件)) {
        var 条判 = 自动背景条件过(r.条件, 变量)
        if (!条判.过) {
          if (条判.因) 自动背景记问题(问题, '黄', '规则 ' + (自动背景文(r.id) || '(无 id)') +
            ' 的运行时条件无法严格求值，未参与自动换景（' + 条判.因 + '）')
          return
        }
      }
      var 有效天气 = 地点?.室内 === true ? [] : 天气
      var 日落天气档 = 0
      if (模式 === '日落补位') {
        var 补位天气 = 地点?.室内 === true && !地点.接受室外天气 ? [] : 天气
        if (r.地点 && r.地点 !== 地点?.id) return
        日落天气档 = 自动背景日落天气档(r, 时段, 补位天气, 季节)
        if (!日落天气档 || !自动背景素材(r.素材)) return
      } else {
        if (模式 === '精确时段' && (!自动背景规范时段们(r.时段).includes(时段) || !自动背景素材(r.素材))) return
        if (!自动背景规则适配(r, 时段, 有效天气, 模式 === '精确时段' ? '精确' : 模式)) return
      }
      列.push({ 规则: r, 日落天气档: 日落天气档 })
    }
    if (模式 !== '日落补位') 自动背景数组(配置 && 配置.规则).forEach(收)
    自动背景数组(地点 && 地点.规则).forEach(收)
    列.sort(function (a, b) { return b.日落天气档 - a.日落天气档 || (Number(b.规则.优先级) || 0) - (Number(a.规则.优先级) || 0) })
    return 列[0]?.规则 || null
  }
  function 自动背景按匹配选图(配置, 地点, 节点, 时段, 天气, 季节, 变量, 当前, 抽, 观察图) {
    var 默认图 = 自动背景素材(地点?.默认素材)
    var 当前址 = 自动背景文(当前?.地址 || 当前?.路)
    var 认可 = []
    var 全卡规则 = 自动背景数组(配置.规则)
    var 列 = 全卡规则.concat(自动背景数组(地点?.规则))
    列.forEach(function (r, i) {
      if (!自动背景对象(r)) return
      if (r.范围 === '节点' && r.节点 && r.节点 !== 节点) return
      if (r.范围 === '地点' && r.地点 && r.地点 !== 地点?.id) return
      var 时 = 自动背景规范时段们(r.时段)
      var 天 = 自动背景规范天气们(r.天气).filter(function (v) { return v !== '基础' })
      if (天.length && 地点?.室内 && !地点.接受室外天气) return
      var 精确时段 = 时.includes(时段)
      var 补位天气 = 地点?.室内 === true && !地点.接受室外天气 ? [] : 天气
      var 日落天气档 = i >= 全卡规则.length && (!r.地点 || r.地点 === 地点?.id)
        ? 自动背景日落天气档(r, 时段, 补位天气, 季节) : 0
      if ((时.length && !精确时段 && !日落天气档) || (!日落天气档 && 天.length && !天.some(function (v) { return 天气.includes(v) })) ||
          (r.季节 && r.季节 !== 季节)) return
      if (!自动背景条件空(r.条件) && !自动背景条件过(r.条件, 变量).过) return
      var m = 自动背景素材(r.素材)
      if (!m) return
      var 分 = Number(!!时.length) + Number(!!天.length) + Number(!!r.季节) + Number(!自动背景条件空(r.条件))
      认可.push({ 规则: r, 素材: m, 分: 分, 优先: Number(r.优先级) || 0, 序: i, 精确时段: 精确时段,
        当前: m.地址 === 当前址, 默认: m.地址 === 默认图?.地址,
        日落天气档: 日落天气档, 方式: 日落天气档 ? '日落补黄昏' : '现场匹配' })
    })
    if (自动背景区分日落(地点, 时段)) {
      var 精确候选 = 认可.filter(function (项) { return 项.精确时段 })
      var 日落候选 = 认可.filter(function (项) { return 项.方式 === '日落补黄昏' })
      if (精确候选.length || 日落候选.length) 认可 = 精确候选.length ? 精确候选 : 日落候选
    }
    认可.sort(function (a, b) {
      return b.日落天气档 - a.日落天气档 || b.分 - a.分 || b.优先 - a.优先 || Number(b.当前) - Number(a.当前) ||
        Number(b.默认) - Number(a.默认) || a.序 - b.序
    })
    if (认可.length) {
      var 首 = 认可[0]
      var 同档 = 认可.filter(function (项) { return 项.日落天气档 === 首.日落天气档 && 项.分 === 首.分 && 项.优先 === 首.优先 })
      if (typeof 观察图 === 'function') 观察图({ 分数: 首.分, 作者优先级: 首.优先, 维持当前: !!首.当前,
        候选: Array.from(new Map(同档.map(function (项) {
          return [项.素材.地址, { 地址: 项.素材.地址, 代号: 项.素材.代号 || '', 规则ID: 项.规则?.id || '' }]
        })).values()) })
      if (首.当前 || 同档.length === 1 || !抽) return 首
      var 图项 = Array.from(new Map(同档.map(function (项) { return [项.素材.地址, 项] })).values())
      return 图项[抽(图项.length, '背景图')]
    }
    if (默认图) return { 规则: null, 素材: 默认图, 方式: '地点默认图' }
    var 大类 = 地点?.大类地点 && 自动背景找地点(配置, 地点.大类地点)
    var 大类图 = 大类 && 大类 !== 地点 && 自动背景地点可自动(大类) && 自动背景素材(大类.默认素材)
    if (大类图) return { 规则: null, 素材: 大类图, 方式: '大类默认图' }
    return { 规则: null, 素材: null, 方式: '保留上一背景' }
  }

  function 自动背景选景(配置, 地点, 节点id, 时段, 天气, 回退, 问题, 变量, 季节, 当前素材, 抽, 观察图) {
    if (配置.中文地点匹配 === true) return 自动背景按匹配选图(配置, 地点, 节点id, 时段, 天气, 季节, 变量, 当前素材, 抽, 观察图)
    function 试(模式, 方式) {
      var r = 自动背景候选规则(配置, 地点, 节点id, 时段, 天气, 模式, 问题, 变量, 季节)
      if (!r) return null
      var m = 自动背景素材(r.素材)
      if (!m) {
        自动背景记问题(问题, '黄', '规则 ' + (自动背景文(r.id) || '(无 id)') + ' 命中了但没有可加载素材，继续回退')
        return { 规则: r, 素材: null, 方式: 方式 }
      }
      return { 规则: r, 素材: m, 方式: 方式 }
    }
    if (自动背景区分日落(地点, 时段)) {
      var 精确时段 = 试('精确时段', '精确匹配')
      if (精确时段?.素材) return 精确时段
      if (时段 === '黄昏') {
        var 日落 = 试('日落补位', '日落补黄昏')
        if (日落?.素材) return 日落
      }
    }
    var 果 = 试('精确', '精确匹配')
    if (果 && 果.素材) return 果
    if (自动背景数组(回退).indexOf('近似天气') >= 0) {
      var 近 = 试('近似', '近似天气')
      if (近 && 近.素材) return 近
    }
    if (自动背景数组(回退).indexOf('同时段基础图') >= 0) {
      var 基 = 试('基础', '同时段基础图')
      if (基 && 基.素材) return 基
    }
    if (自动背景数组(回退).indexOf('地点默认图') >= 0 && 地点) {
      var 默 = 自动背景素材(地点.默认素材)
      if (默) return { 规则: null, 素材: 默, 方式: '地点默认图' }
      自动背景记问题(问题, '黄', '地点 ' + (自动背景文(地点.名称) || 自动背景文(地点.id)) + ' 默认图不可用')
    }
    return { 规则: null, 素材: null, 方式: '保留上一背景' }
  }
  function 自动背景同天气(a, b) {
    var 甲 = 自动背景规范天气值(a), 乙 = 自动背景规范天气值(b)
    if (甲.length !== 乙.length) return false
    for (var i = 0; i < 甲.length; i++) if (乙.indexOf(甲[i]) < 0) return false
    return true
  }
  function 场景大类地点(配置, 地点) {
    return 自动背景数组(配置.地点).find(function (项) { return 项?.id && 项.id === 地点.大类地点 })
  }
  function 场景环境标签(配置, 地点, 变体) {
    var 变体标签 = 自动背景唯一(变体?.环境标签)
    if (变体标签.length) return 变体标签
    var 地点标签 = 自动背景唯一(地点?.环境标签)
    if (地点标签.length) return 地点标签
    if (地点?.继承父地点环境标签 === true) return 自动背景唯一(场景大类地点(配置, 地点)?.环境标签)
    return []
  }
  var 场景立绘照明档 = { 原色: [1, 1, 1], 室内开灯: [.98, .96, 1], 室外路灯: [.92, .90, .93], 纯暗夜: [.86, .84, .88] }
  function 场景立绘照明值(设置, 来源) {
    var 方案 = 设置?.方案
    if (!Object.hasOwn(场景立绘照明档, 方案)) return null
    var [默认, 最小, 最大] = 场景立绘照明档[方案]
    var 倍率 = Number.isFinite(设置.倍率) ? Math.min(最大, Math.max(最小, 设置.倍率)) : 默认
    return { 方案: 方案, 倍率: 倍率, 来源: 来源 }
  }
  function 场景立绘照明(配置, 现场, 预览原色) {
    function 原色(来源) { return { 方案: '原色', 倍率: 1, 来源: 来源 } }
    if (预览原色 === true) return 原色('临时预览')
    if (配置?.关闭立绘场景照明 === true) return 原色('全局关闭')
    var 地点 = 自动背景数组(配置?.地点).find(function (项) { return 项?.id && 项.id === 现场.地点ID })
    if (!地点 || 配置.启用 !== true) return 原色('原色')
    var 规则 = 现场.立绘照明规则ID && 自动背景数组(地点.规则).find(function (项) {
      return 项?.id === 现场.立绘照明规则ID
    })
    var 变体 = 场景立绘照明值(规则?.立绘照明, '变体')
    if (变体) return 变体
    if (!['夜晚', '深夜'].includes(现场.时段) && 地点.暗场 !== true && 规则?.暗场 !== true) return 原色('原色')
    var 本地 = 场景立绘照明值(地点.立绘照明, '地点')
    if (本地) return 本地
    if (地点.继承父地点照明 === true) {
      var 父地点 = 场景大类地点(配置, 地点)
      var 父级 = 场景立绘照明值(父地点?.立绘照明, '父地点')
      if (父级) return 父级
    }
    return 原色('原色')
  }
  function 自动背景取景(基线背景, 地点, 规则, 配置) {
    var 值 = ''
    if (规则 && 自动背景文(规则.取景) && 规则.取景 !== '默认') 值 = 规则.取景
    else if (地点 && 自动背景文(地点.取景) && 地点.取景 !== '默认') 值 = 地点.取景
    else if (基线背景 && 自动背景文(基线背景.取景) && 基线背景.取景 !== '默认') 值 = 基线背景.取景
    else 值 = 自动背景文(自动背景默认(配置, '取景')) || '默认'
    var 表 = 自动背景表('取景表', 自动背景默认取景表)
    return 表.indexOf(值) >= 0 ? 值 : '默认'
  }
  function 自动背景结果(x) {
    var 出 = {
      格式: 'eleckoi.galgame-auto-background-decision', 版本: 自动背景决策版本,
      可用: false, 动作: '无', 拦截: false, 保留: true, 采用: '无配置',
      原因: '', 问题: [], 节点: '', 类型: '', 地址: '', 素材: null,
      代号: '', id: '', 用途: '', 名称: '',
      地点ID: '', 地点: '', 时段: '', 天气: [], 取景: '默认', 返回地点: '',
      锁定: { 地点: false, 时段: false, 天气: false }, 回退: [],
      来源: '', 状态: '保留上一背景', 规则ID: '', 方式: '',
      变化: { 地点: false, 时段: false, 天气: false },
      CG覆盖: false, CG名: '', 退出CG: false, 恢复素材: null, 延后: false, 可覆盖: true
    }
    if (自动背景对象(x)) {
      Object.keys(x).forEach(function (k) {
        if (x[k] !== undefined) 出[k] = x[k]
      })
    }
    return 出
  }

  function 自动背景决策(输入) {
    var 问题 = []
    try {
      var q = 自动背景对象(输入) ? 输入 : {}
      var 页面 = 自动背景对象(q.图) ? (自动背景对象(q.图.页面图) ? q.图.页面图 : q.图) : null
      var 配置 = 自动背景对象(页面 && 页面.自动背景) ? 页面.自动背景 : null
      if (!配置 || !自动背景布尔(配置.启用, false)) {
        return 自动背景结果({
          可用: false, 动作: '无', 拦截: false, 保留: true, 采用: '无配置',
          原因: '图.自动背景 不存在、不是对象或未启用；保持页面原有场景逻辑',
          问题: []
        })
      }
      var 变量 = 自动背景对象(q.变量) ? q.变量 : {}
      var 界面 = 自动背景对象(q.界面) ? q.界面 : {}
      var 当前 = 自动背景对象(q.当前) ? q.当前 : {}
      var 名表 = 自动背景变量名表(q)
      var 节点id = 自动背景文(q.节点) || 自动背景文(界面.节点) ||
        自动背景文(自动背景读变量(变量, '当前节点')) || 自动背景文(当前.节点)
      var 基线 = 自动背景节点基线(页面, 配置, 节点id, 变量)
      var 基线背景 = 基线 ? 基线.背景 : null
      var 基线地点 = null
      if (基线背景) {
        基线地点 = 自动背景找地点(配置, 基线背景.地点ID) || 自动背景找地点(配置, 基线背景.地点)
        if (!基线地点 && 基线.绑定) 基线地点 = 自动背景找地点(配置, 基线.绑定.地点)
      }
      var 当前地点 = 自动背景当前地点(配置, 当前)
      var 当前素材 = 自动背景当前背景素材(当前)
      var 默认时段 = 自动背景规范时刻(自动背景默认(配置, '时段'), 配置) || '白天'
      var 默认天气 = 自动背景规范天气值(自动背景默认(配置, '天气'))
      if (!默认天气.length) 默认天气 = ['晴']

      var 扩 = q.允许扩展字段 === true
      var 已发生 = 自动背景对象(q.已发生) && q.已发生.已确认 === true ? q.已发生 : null
      var 当前季节 = 自动背景文(当前.季节)
      if (!/^[春夏秋冬]$/.test(当前季节)) 当前季节 = ''
      var 日历季节 = 配置.季节变量 ? 自动背景文(自动背景读变量(变量, 配置.季节变量)) : ''
      var 报告季节 = 自动背景文(已发生 && 已发生.季节)
      var 最终季节 = (/^[春夏秋冬]$/.test(日历季节) ? 日历季节 : '') ||
        (/^[春夏秋冬]$/.test(报告季节) ? 报告季节 : '') || 当前季节 || 自动背景默认(配置, '季节') || ''
      var 季节变化 = !!最终季节 && 最终季节 !== 当前季节
      var 仅确认地点 = 配置.仅确认地点 === true
      var 同节点现场 = 仅确认地点 && 自动背景文(当前.节点) === 节点id
      var 界面有场景 = Object.prototype.hasOwnProperty.call(界面, '场景')
      var 界面场景值 = 界面有场景 ? 界面.场景 : undefined
      var 界面扩地点 = (扩 && Object.prototype.hasOwnProperty.call(界面, '地点')) ? 界面.地点 : undefined
      var 界面扩时段 = (扩 && Object.prototype.hasOwnProperty.call(界面, '时段')) ? 界面.时段 : undefined
      var 界面扩天气 = (扩 && Object.prototype.hasOwnProperty.call(界面, '天气')) ? 界面.天气 : undefined

      var 地点请求 = null, 地点请求源 = ''
      function 取地点请求(值, 源, 标签) {
        if (值 === undefined || !自动背景文(值)) return
        if (自动背景是叙事伪场景(值)) {
          自动背景记问题(问题, '黄', 标签 + ' 是回忆/预报/梦境式值，不触发自动换景：' + 自动背景文(值))
          return
        }
        var 命 = 源 === '已发生' && 配置.中文地点匹配 === true ? 自动背景报告地点(配置, 值, 当前地点, q.选并列, q.观察地点) : 自动背景找地点们(配置, 值)
        if (!命) {
          自动背景记问题(问题, '黄', 标签 + ' 未登记为地点（按 id/名称/别名查）：' + 自动背景文(值))
          return
        }
        地点请求 = 命
        地点请求源 = 源
      }
      var 场景行 = 自动背景文(q.场景行)
      if (场景行) {
        取地点请求(场景行, '已发生', '【场景】')
        /* 未匹配到自动地点时，页面仍可按旧版素材名或代号查找。 */
        if (!地点请求) return 自动背景结果({ 问题: 问题 })
      }
      if (已发生 && 已发生.地点 !== undefined) 取地点请求(已发生.地点, '已发生', '已发生.地点')
      if (!仅确认地点 && !地点请求) 取地点请求(界面场景值, 'AI场景', '界面.场景')
      if (!仅确认地点 && !地点请求) 取地点请求(界面扩地点, 'AI场景', '界面.地点')

      var 变量地点 = null
      var 变量地点原 = 仅确认地点 ? undefined : 自动背景变量值(变量, 名表.地点)
      if (变量地点原 !== undefined) {
        if (自动背景是叙事伪场景(变量地点原)) {
          自动背景记问题(问题, '黄', '地点变量是回忆/预报/梦境式值，不触发自动换景：' + 自动背景文(变量地点原))
        } else {
          变量地点 = 自动背景找地点们(配置, 变量地点原)
          if (!变量地点) 自动背景记问题(问题, '黄', '地点变量未登记为地点：' + 自动背景文(变量地点原))
        }
      }

      var 节点旧景 = 自动背景节点旧场景(页面, 配置, 节点id)
      if (节点旧景 && !自动背景地点可自动(节点旧景)) 节点旧景 = null
      var 起点地点 = (同节点现场 && 当前地点) || 基线地点 || 节点旧景 || 当前地点
      var 基础锁定 = 自动背景合并锁定(配置, 起点地点, null, 基线 ? 基线.绑定 : null)
      var 背景锁定 = 自动背景规范锁定(基线背景 && 基线背景.锁定)
      if (背景锁定) {
        基础锁定.地点 = 基础锁定.地点 || 背景锁定.地点
        基础锁定.时段 = 基础锁定.时段 || 背景锁定.时段
        基础锁定.天气 = 基础锁定.天气 || 背景锁定.天气
      }
      var 作者固定 = !!(基线 && 基线.作者固定)
      var 最终地点 = 起点地点
      var 地点来源 = 起点地点 ? (基线地点 ? (基线.来源 || '作者固定') : ((节点旧景 && 自动背景文(起点地点.id) === 自动背景文(节点旧景.id)) ? '节点.场景' : '当前')) : ''
      var 地点变更 = false

      if (!作者固定 && !基础锁定.地点) {
        if (地点请求 && 自动背景地点可自动(地点请求)) {
          最终地点 = 地点请求
          地点来源 = 地点请求源
        } else if (变量地点 && 自动背景地点可自动(变量地点) &&
          (!起点地点 || 自动背景文(变量地点.id) !== 自动背景文(起点地点.id))) {
          最终地点 = 变量地点
          地点来源 = '变量'
        }
      } else if (作者固定 && 地点请求 && 地点请求 !== 基线地点) {
        自动背景记问题(问题, '黄', '节点 ' + 节点id + ' 是作者固定背景，忽略界面/变量换地点：' + (自动背景文(地点请求.名称) || 自动背景文(地点请求.id)))
      } else if (基础锁定.地点 && 地点请求 && 地点请求 !== 起点地点) {
        自动背景记问题(问题, '黄', '作者锁定地点，忽略换地点请求：' + (自动背景文(地点请求.名称) || 自动背景文(地点请求.id)))
      }
      if (地点请求 && !自动背景地点可自动(地点请求)) {
        自动背景记问题(问题, '黄', '地点 ' + (自动背景文(地点请求.名称) || 自动背景文(地点请求.id)) + ' 已禁用/关闭自动切换，未采用')
      }
      if (基线地点) 地点变更 = !!(最终地点 && 自动背景文(基线地点.id) !== 自动背景文(最终地点.id))
      else if (当前地点) 地点变更 = !!(最终地点 && 自动背景文(当前地点.id) !== 自动背景文(最终地点.id))
      else 地点变更 = !!最终地点
      if (场景行) {
        地点变更 = !!最终地点 && 最终地点.id !== 当前地点?.id
        if (!地点变更) {
          return 自动背景结果({
            可用: true, 拦截: true, 节点: 自动背景文(当前.节点) || 节点id,
            地点ID: 自动背景文(当前地点?.id), 地点: 自动背景文(当前地点?.名称),
            时段: 自动背景文(当前.时段), 天气: 自动背景规范天气值(当前.天气), 季节: 当前季节,
            原因: '场景行确认当前地点'
          })
        }
      }

      var 最终时段 = ''
      var 最终天气 = []
      if (基线背景 && !同节点现场) {
        最终时段 = 自动背景规范时刻(基线背景.时段, 配置)
        最终天气 = 自动背景规范天气值(基线背景.天气)
      }
      if (配置.中文地点匹配 === true) {
        if (!基础锁定.时段) 最终时段 = 自动背景规范时刻(当前.时段, 配置) || 最终时段
        var 延续天气 = 自动背景规范天气值(当前.天气)
        if (!基础锁定.天气 && 延续天气.length) 最终天气 = 延续天气
      }
      if (!最终时段) 最终时段 = 自动背景规范时刻(当前.时段, 配置)
      if (!最终天气.length) 最终天气 = 自动背景规范天气值(当前.天气)

      var 时段请求 = undefined, 天气请求 = undefined
      if (已发生 && 已发生.时段 !== undefined) 时段请求 = 已发生.时段
      else if (界面扩时段 !== undefined) 时段请求 = 界面扩时段
      else {
        var v时 = 自动背景变量值(变量, 名表.时段)
        if (v时 !== undefined) 时段请求 = v时
      }
      if (已发生 && 已发生.天气 !== undefined) 天气请求 = 已发生.天气
      else if (界面扩天气 !== undefined) 天气请求 = 界面扩天气
      else {
        var v天 = 自动背景变量值(变量, 名表.天气)
        if (v天 !== undefined) 天气请求 = v天
      }
      var 规时段 = 时段请求 === undefined ? '' : 自动背景规范时刻(时段请求, 配置)
      if (时段请求 !== undefined && !规时段) 自动背景记问题(问题, '黄', '时段值不在白名单，未采用：' + 自动背景文(时段请求))
      if (仅确认地点 && 配置.中文地点匹配 !== true && 最终地点?.室内 === true) 天气请求 = undefined
      var 规天气 = 天气请求 === undefined ? [] : 自动背景规范天气值(天气请求)
      if (天气请求 !== undefined && !规天气.length) 自动背景记问题(问题, '黄', '天气值不在白名单，未采用：' + 自动背景文(天气请求))

      var 最终锁定 = 自动背景合并锁定(配置, 最终地点, null, 基线 ? 基线.绑定 : null)
      最终锁定.地点 = 基础锁定.地点 || 最终锁定.地点
      最终锁定.时段 = 基础锁定.时段 || 最终锁定.时段
      最终锁定.天气 = 基础锁定.天气 || 最终锁定.天气

      var 应用时段 = false, 应用天气 = false
      /* 作者固定只固定地点；同地点未被锁定的时段/天气/旗标条件规则仍要能重选。 */
      if (!最终锁定.时段 && 规时段) {
        if (自动背景文(规时段) !== 自动背景文(最终时段)) 应用时段 = true
        最终时段 = 规时段
      } else if (最终锁定.时段 && 时段请求 !== undefined && 规时段 && 自动背景文(规时段) !== 自动背景文(最终时段)) {
        自动背景记问题(问题, '黄', '作者锁定时段，忽略时段变化：' + 规时段)
      }
      if (!最终锁定.天气 && 规天气.length) {
        if (!自动背景同天气(规天气, 最终天气)) 应用天气 = true
        最终天气 = 规天气
      } else if (最终锁定.天气 && 规天气.length && !自动背景同天气(规天气, 最终天气)) {
        自动背景记问题(问题, '黄', '作者锁定天气，忽略天气变化：' + 规天气.join('、'))
      }
      if (!最终时段) 最终时段 = 默认时段
      if (!最终天气.length) 最终天气 = 默认天气

      var 基线素材 = 基线背景 ? 自动背景素材(基线背景.素材) : null
      var 基线显式素材 = !!(基线 && 基线.显式素材 && 基线素材)
      var 旧快照素材 = !!(基线 && !基线.绑定 && !基线.显式素材 && 基线素材)
      var 基线时段 = 基线背景 ? 自动背景规范时刻(基线背景.时段, 配置) : ''
      var 基线天气 = 基线背景 ? 自动背景规范天气值(基线背景.天气) : []
      var 基线锁定 = 基线背景 ? 自动背景规范锁定(基线背景.锁定) : null
      var 基线地点一致 = !基线地点 || !最终地点 ||
        (自动背景文(基线地点.id) === 自动背景文(最终地点.id))
      var 显式有锁 = !!(基线锁定 && (基线锁定.地点 || 基线锁定.时段 || 基线锁定.天气))
      var 显式锁匹配 = !!(基线显式素材 &&
        (!基线锁定 || !基线锁定.地点 || 基线地点一致) &&
        (!基线锁定 || !基线锁定.时段 || !基线时段 || 自动背景文(基线时段) === 自动背景文(最终时段)) &&
        (!基线锁定 || !基线锁定.天气 || !基线天气.length || 自动背景同天气(基线天气, 最终天气)))
      var 显式可回落 = !!(基线显式素材 && 基线地点一致 && !(显式有锁 && !显式锁匹配))
      var 选 = null
      /* 真正作者显式指定、且自身锁定与最终时段/天气匹配的图片最高优先；
         其余情况先让运行时规则（含同地点旗标条件）重算，静态地点默认图不得冒充绑定素材。 */
      if (显式可回落 && 显式有锁 && 显式锁匹配 && !应用时段 && !应用天气) {
        选 = { 素材: 基线素材, 规则: null, 方式: '节点绑定' }
      } else if (最终地点 && 自动背景地点可自动(最终地点)) {
        选 = 自动背景选景(配置, 最终地点, 节点id, 最终时段, 最终天气,
          自动背景有效回退(配置, 最终地点, null, 基线 ? (基线.绑定 || 基线背景) : null), 问题, 变量, 最终季节, 当前素材, q.选并列, q.观察选图)
        if (显式可回落 && (!选 || !选.素材 || 选.方式 === '地点默认图' || 选.方式 === '保留上一背景')) {
          选 = { 素材: 基线素材, 规则: null, 方式: '节点绑定' }
        } else if (!显式可回落 && 旧快照素材 && (!选 || !选.素材 || 选.方式 === '保留上一背景')) {
          选 = { 素材: 基线素材, 规则: null, 方式: '节点绑定' }
        }
      } else if (最终地点) {
        自动背景记问题(问题, '黄', '地点 ' + (自动背景文(最终地点.名称) || 自动背景文(最终地点.id)) + ' 已禁用/关闭自动切换，未自动选景')
        if (显式可回落 || 旧快照素材) 选 = { 素材: 基线素材, 规则: null, 方式: '节点绑定' }
      }
      if ((!选 || !选.素材)) {
        if (显式可回落 || 旧快照素材) {
          选 = { 素材: 基线素材, 规则: null, 方式: '节点绑定' }
        } else if (当前素材 && ((最终地点 && 当前地点 && 最终地点.id === 当前地点.id) || (!最终地点 && !当前地点))) {
          选 = { 素材: 当前素材, 规则: null, 方式: '保留上一背景' }
        }
      }

      if (配置.中文地点匹配 === true && !作者固定 && 选?.方式 === '节点绑定' && 最终地点 &&
          基线地点 && 最终地点.id !== 基线地点.id) 选 = null
      var 跨地点清底 = !场景行 && 配置.中文地点匹配 === true && !作者固定 && 最终地点 && 当前地点 &&
        最终地点.id !== 当前地点.id && (!选 || !选.素材)
      if (跨地点清底) {
        var 中性 = 自动背景素材(配置.默认?.中性素材)
        if (中性) 选 = { 素材: 中性, 规则: null, 方式: '整卡中性背景' }
      }
      var 当前变体 = 选?.素材 && (选.方式 === '现场匹配' || 选.方式 === '精确匹配') &&
        自动背景数组(最终地点?.规则).includes(选.规则) ? 选.规则 : null
      var 照明规则ID = 当前变体 && (当前变体.立绘照明 || 当前变体.暗场 === true) ? 自动背景文(当前变体.id) : ''
      var 出 = 自动背景结果({
        可用: true, 节点: 节点id,
        地点ID: 最终地点 ? 自动背景文(最终地点.id) : '',
        地点: 最终地点 ? (自动背景文(最终地点.名称) || 自动背景文(最终地点.id)) : '',
        时段: 最终时段, 天气: 最终天气.slice(),
        立绘照明: 场景立绘照明(配置, { 地点ID: 最终地点?.id, 时段: 最终时段, 立绘照明规则ID: 照明规则ID }, q.预览原色),
        环境标签: 场景环境标签(配置, 最终地点, 当前变体),
        ...(照明规则ID ? { 立绘照明规则ID: 照明规则ID } : {}),
        ...(最终季节 ? { 季节: 最终季节 } : {}),
        锁定: 最终锁定,
        回退: 自动背景有效回退(配置, 最终地点, null, 基线 ? (基线.绑定 || 基线背景) : null),
        取景: 自动背景取景(基线背景, 最终地点, 选 && 选.规则, 配置),
        返回地点: 自动背景文((选 && 选.规则 && 选.规则.返回地点) || (基线背景 && 基线背景.返回地点)),
        变化: { 地点: 地点变更, 时段: 应用时段, 天气: 应用天气,
          ...(最终季节 ? { 季节: 季节变化 } : {}) },
        问题: 问题
      })
      if (选 && 选.素材) {
        var 保留上一 = 选.方式 === '保留上一背景'
        自动背景装素材(出, 选.素材)
        出.状态 = 保留上一 ? '保留上一背景' : '已解析'
        出.动作 = 保留上一 ? '保留' : '换背景'
        出.保留 = 保留上一
        出.拦截 = true
        出.采用 = 保留上一 ? '保留' : (作者固定 ? '作者固定' : (地点来源 || '地点规则'))
        出.来源 = 保留上一 ? '保留' : (作者固定 ? (基线.来源 || '作者固定') : (地点来源 || '地点规则'))
        出.规则ID = 选.规则 ? 自动背景文(选.规则.id) : ''
        出.方式 = 选.方式
        出.原因 = 保留上一 ? '按回退保留上一背景' :
          ((选.方式 === '节点绑定' && 作者固定) ? '作者固定节点绑定优先' : ('按 ' + (选.方式 || '地点规则') + ' 选景'))
        出.可覆盖 = !作者固定
      } else {
        出.状态 = '保留上一背景'
        出.动作 = '保留'
        出.保留 = true
        出.拦截 = true
        出.采用 = 作者固定 ? '作者固定' : '保留'
        出.来源 = 作者固定 ? (基线.来源 || '作者固定') : '保留'
        出.可覆盖 = !作者固定
        出.原因 = 最终地点 ? '没有命中可用素材，按回退保留上一背景' : '没有可解析的已登记地点，保留上一背景'
        if (当前素材 && !跨地点清底) 自动背景装素材(出, 当前素材, true)
      }

      if (跨地点清底 && !出.素材) {
        出.动作 = '清背景'
        出.保留 = false
        出.原因 = '新地点没有可用背景'
      }
      if (Object.prototype.hasOwnProperty.call(界面, 'cg')) {
        var cg值 = 界面.cg
        if (typeof cg值 === 'string' && 自动背景文(cg值)) {
          出.CG覆盖 = true
          出.CG名 = 自动背景文(cg值)
          出.退出CG = false
          出.动作 = 'CG覆盖'
          出.类型 = 'CG'
          出.地址 = ''
          出.素材 = null
          出.延后 = true
          出.可覆盖 = true
          出.保留 = false
          出.采用 = 'AI CG'
          出.恢复素材 = 选 && 选.素材 ? 自动背景深素材(选.素材) : (当前素材 && !跨地点清底 ? 自动背景深素材(当前素材) : null)
          出.原因 = '界面.cg 明确覆盖 CG；背景恢复素材已给出，页面可据 延后 字段决定何时落舞台'
          自动背景记问题(问题, '黄', '界面.cg 覆盖 CG，页面需用现有 素材路(cg,名) 解析 CG 地址')
        } else if (cg值 === null || cg值 === '' || cg值 === false) {
          出.CG覆盖 = false
          出.CG名 = ''
          出.退出CG = true
          出.动作 = '退出CG'
          出.类型 = '背景'
          出.延后 = true
          出.可覆盖 = true
          出.恢复素材 = 选 && 选.素材 ? 自动背景深素材(选.素材) : (当前素材 && !跨地点清底 ? 自动背景深素材(当前素材) : null)
          if (出.恢复素材) {
            自动背景装素材(出, 出.恢复素材)
            出.地址 = 出.恢复素材.地址
            出.保留 = false
            出.采用 = 'AI CG退出'
            出.原因 = '界面.cg=null：退出 CG 并恢复背景；页面可据 延后 字段决定何时落舞台'
          } else {
            出.地址 = ''
            出.素材 = null
            出.保留 = false
            出.采用 = 'AI CG退出'
            出.原因 = '界面.cg=null：退出 CG，没有可恢复的背景素材'
          }
        } else {
          自动背景记问题(问题, '黄', '界面.cg 不是字符串或 null，未作为 CG 指令')
        }
      }
      return 出
    } catch (e) {
      var 错 = '自动背景决策异常：' + String((e && e.message) || e)
      return 自动背景结果({
        可用: false, 动作: '保留', 拦截: false, 保留: true, 采用: '异常',
        原因: 错, 问题: [{ 级别: '红', 话: 错 }]
      })
    }
  }

  var 引擎 = 根.引擎 || (根.引擎 = {})
  引擎.支线账本键 = 账本键
  引擎.支线状态 = 支线状态
  引擎.支线入口 = 支线入口
  引擎.支线视图 = 支线视图
  引擎.支线内容 = 支线内容
  引擎.支线选择 = 支线选择
  引擎.支线巡检 = 支线巡检
  引擎.支线条件求值 = 求EJS
  /* 主动联系运行时（2026-11-26）：页面在安全点调用；只返回补丁与来信，
     不改当前节点。接受是显式动作；婉拒不离开主线。 */
  引擎.主动联系检查 = 主动联系检查
  引擎.主动联系待处理 = 主动联系待处理
  引擎.主动联系领取 = 主动联系领取
  引擎.解析事件信号 = 解析事件信号
  引擎.事件信号回合 = 事件信号回合
  引擎.可核对事件开始 = 可核对事件开始
  引擎.核对事件开始 = 核对事件开始
  引擎.表白分类对象 = 表白分类对象
  引擎.本轮事件提示 = 本轮事件提示
  引擎.准备事件开场 = 准备事件开场
  引擎.主动联系安全点 = 主动联系安全点
  引擎.主动联系接受 = 主动联系接受
  引擎.主动联系婉拒 = 主动联系婉拒
  引擎.主动联系改期 = 主动联系改期
  引擎.主动联系状态 = 主动联系状态
  引擎.主动联系清单 = 主动联系清单
  引擎.主动联系配置 = 主动配置
  引擎.主动联系字段说明 = {
    频率主动: '支线.频率.主动；旧卡只开这个且好感=0 时不会调度。',
    冷却天: '支线.频率.冷却天 / 支线.主动联系.冷却天；按 时间变量 的差值拦。',
    时间变量: '支线.频率.时间变量，默认 story_day；由作者/页面维护。',
    时间窗: '支线.时间.最早天 / 最晚天；最晚天过后 支线巡检 写已结束。',
    上次见面: '支线.上次变量 只读；实际天数账在 _支线运行.见面[角色]；写 上次见面日变量 后可按作者真实天数判未见天。',
    主动联系: '可选对象；未见天/次数上限/可见阶段/截止/来信/接受婉拒改期变量。',
    手动入口: '主动联系.手动入口=false 时，普通支线入口不列这条支线，也不能从入口手动进入；只能由主动送达/接受进入。默认 true。',
    次数: '领取时把 次数变量 对齐到 _支线运行.主动.次数（第几封）；接受/婉拒/改期都不再加。',
    婉拒: '婉拒写 婉拒变量 + 婉拒次数变量（可选）+ 下次联系变量（可选）；到达 婉拒上限 可写 结束变量。',
    改期: '第三键只在作者写 改期选项 时出现；写 改期变量 + 改期次数变量（可选）+ 下次联系变量（可选），不算接受也不换节点。',
    状态: '_支线运行.主动[节点]：已送达→已接受 / 已婉拒 / 已改期；收束或截止→已失效。'
  }
  /* 语义目标（§7.17.8.4）：作者声明只在 节点.目标[]；AI 只能提交目标 id
     与逐证据位片段。页面在最终消息提交后调 结算目标回合，把返回的 补丁
     与当前变量补丁同一次 merge，回执（_Gal目标回执）就随存档保存/读回。 */
   引擎.目标清单 = 目标清单
   引擎.目标提示 = 目标提示
   引擎.结算目标回合 = 结算目标回合
   /* R124：页面在 run.finished 后读取同一正式助手消息的屏序/尾块换景字段；
      只做宿主身份核对与拆屏提取，不落舞台、不写变量。 */
   引擎.读取宿主换景 = 读取宿主换景
 /* 历史归约与实时换景共用同一套字段提取：地点/场景、时段、季节、天气。
    只读**明示**字段，不校验地点登记、不选景、不碰 DOM/变量/BGM/解锁。 */
 引擎.宿主换景字段 = 宿主换景字段
   引擎.读取宿主换景契约 = {
     输入: ['会话（或 conversationId）', '消息'],
     输出: ['接受', '原因', '会话id', '消息id', '轮次', '正文', '屏数', '屏们', '尾块', '坏块'],
     屏字段: ['序', '有已发生', '地点', '时段', '天气', '已发生'],
     尾块字段: ['有尾块', '序', '有已发生', '地点', '时段', '天气', '已发生'],
     正文用途: '返回的正文只供页面二次核对；拆屏来源只认宿主 messages.current()',
     空值: '地点/时段为空、天气为 null、已发生为 null 时维持既有行为'
   }
   /* 底层结算只接受宿主核验后的内部请求；公开它会让调用方伪造
      已提交标志、消息表与变量直接换奖，因此不挂到引擎出口。 */
   delete 引擎.结算目标提议
   引擎.读目标回执 = 读目标账本
  引擎.本场可演目标 = 本场可演目标
  引擎.目标CG可收 = 目标CG可收
  引擎.登记目标声明 = 登记目标声明
  引擎.目标CG别名 = 目标CG别名
  引擎.目标CG投影 = 目标CG投影
  引擎.是目标CG = function (名) { return !!目标CG受控[目标名(名)] }
  引擎.已提交目标回执 = 已提交目标回执
  /* 宿主变量路径桥（T36）：页面只需在 api 到手后调一次 接宿主变量(api)；
     引擎的读条件/写补丁随后共用同一张真实宿主路径表。 */
  引擎.接宿主变量 = 接宿主变量
  引擎.设变量桥 = 设变量桥
  引擎.变量桥 = 建变量桥
  引擎.存档变量去等值别名 = 存档变量去等值别名
  引擎.变量桥诊断 = 变量桥诊断
  引擎.可读变量 = 读变量
  引擎.读条件变量 = 读条件变量
  引擎.变量补丁 = 写变量补丁
  引擎.归开场标签 = 归开场标签
  引擎.变量补丁结果 = 写变量补丁结果
  引擎.变量差异 = 变量差异
  引擎.宿主合并 = 宿主合并
  引擎.重置宿主变量 = 重置宿主变量
  引擎.节点关系补丁 = 节点关系补丁
  引擎.深合并 = 深合并
  /* 自动背景运行时（00029 导出字段的非 UI 决策）：页面在节点进入/界面块
     应用/最终变量落定后调用 引擎.自动背景决策({图,节点,变量,界面,当前})；
     不读对白、不读 manifest、不写变量。详细契约见本节上方注释。 */
  function 净场景音频现场(现场) {
    现场 = 是对象(现场) ? 现场 : {}
    var 恢复 = 现场.背景恢复
    return {
      地点: 文本(现场.地点), 天气: 自动背景规范天气们(现场.天气),
      节点: 文本(现场.节点), CG: 文本(现场.CG),
      背景恢复: 是对象(恢复) ? { 地址: 文本(恢复.地址), 代号: 文本(恢复.代号) } : null,
      时段: 文本(现场.时段), 环境音: 文本(现场.环境音),
      已播音层: Array.isArray(现场.已播音层) ? 现场.已播音层.filter(function (键) { return typeof 键 === 'string' }) : []
    }
  }

  function 场景音频方案(配置, 现场) {
    if (!配置 || 配置.启用 !== true || !Array.isArray(配置.规则)) return null
    现场 = 净场景音频现场(现场)
    var 主曲 = null, 音层 = new Map()
    for (const 目标 of ['地点', '天气', '节点', 'CG']) {
      for (const 规则 of 配置.规则) {
        if (!规则 || 规则.目标 !== 目标) continue
        if (目标 === '天气' ? !现场.天气.includes(规则.值) : 现场[目标] !== 规则.值) continue
        if (规则.主曲 && ['停止', '切换'].includes(规则.主曲.动作)) 主曲 = 规则.主曲
        for (const 层 of Array.isArray(规则.音层) ? 规则.音层 : []) {
          if (层 && ['bgm', 'ambient'].includes(层.轨道) && 层.素材) 音层.set(层.轨道 + ':' + 层.素材, 层)
        }
      }
    }
    return { 主曲: 主曲, 音层: 音层 }
  }
  引擎.净场景音频现场 = 净场景音频现场
  引擎.解析日常好感信号 = 解析日常好感信号
  引擎.结算日常好感回合 = 结算日常好感回合
  引擎.场景音频方案 = 场景音频方案
  引擎.场景立绘照明 = 场景立绘照明
  引擎.自动背景决策 = 自动背景决策
  引擎.自动背景决策版本 = 自动背景决策版本
  引擎.自动背景决策契约 = {
    版本: 自动背景决策版本,
    输入: ['图', '节点', '变量', '界面', '当前', '变量名', '允许扩展字段', '已发生', '预览原色'],
    输出: ['可用', '动作', '拦截', '保留', '采用', '来源', '原因', '问题', '节点',
      '类型', '地址', '素材', '代号', 'id', '用途', '名称', '地点ID', '地点', '时段', '天气',
      '取景', '返回地点', '锁定', '回退', '状态', '规则ID', '方式', '变化', '立绘照明', '立绘照明规则ID', '环境标签',
      'CG覆盖', 'CG名', '退出CG', '恢复素材', '延后', '可覆盖'],
    合法界面字段: ['场景', 'cg'],
    兼容字段: ['地点', '时段', '天气', '已发生'],
    默认变量名: {
      地点: 自动背景默认变量名.地点.slice(),
      时段: 自动背景默认变量名.时段.slice(),
      天气: 自动背景默认变量名.天气.slice()
    }
  }
})(typeof window !== 'undefined' ? window : globalThis)
