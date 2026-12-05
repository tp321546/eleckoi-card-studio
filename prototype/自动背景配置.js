/* ============================================================
   自动背景配置.js · AI Galgame「作者配置 → 玩家图」后台契约
   ------------------------------------------------------------
   真源只有两份，都是现有工程数据，不另建素材库：
     · vault/card.json 的「自动背景」：地点 ID、别名、时段/天气/取景规则、锁定、回退、节点绑定；
     · vault/media/manifest.json 的背景条目：实际素材与冻结代号 #B<n>。
       老工程兼容 vault/card.json 的「素材登记」与 graph/storymap 的「素材」。

   作者侧真正可接的入口（media.js 提供，不依赖 UI）：
     · STORE.读取自动背景({吸收现有:true})
     · STORE.保存自动背景(配置)
   两者分别走已有 STORE.loadCard / 媒体库读 / STORE.saveCard(原文修订)，
   保存成功后才回写 CARDINFO；离线、工程切换、修订冲突都会明确失败。

   编译侧入口：
     · 自动背景配置.导出配置(卡信息.自动背景, {媒体api, 媒体清单, 故事图,
       素材api, 素材登记, 页面素材, 卡型})
   产物只进 assets/graph.json：
     · 页面图.自动背景：完整地点/规则/绑定，素材引用已解析为玩家可加载地址；
     · 页面图.节点[].背景配置：该节点的已解析舞台建议（旧「场景」字段原样保留）。
   播放器尚未实现自动识别/切图；它后续只消费这两个字段，不读作者 card.json，
   也不维护第二份素材表。没有作者「自动背景」配置时，编译不添加这两个字段。

   本文件是纯函数：不碰 DOM、磁盘、fetch。浏览器与 Node 编译桥共用这一份。
   ============================================================ */
(function (根) {
  'use strict';

  var 格式 = 'eleckoi.galgame-backgrounds';
  var 版本 = 1;
  var 字段 = '自动背景';
  var 时段表 = ['清晨', '日出', '白天', '正午', '日落', '黄昏', '夜晚', '深夜', '黎明'];
  var 天气表 = ['晴', '少云', '多云', '阴天', '薄雾', '浓雾', '毛毛雨', '小雨', '中雨', '大雨', '暴雨',
    '雷雨', '雷暴', '阵风', '大风', '雨后初晴', '积水', '初雪', '小雪', '大雪', '暴雪', '霜冻',
    '炎热', '热浪', '海雾', '台风', '扬沙', '沙尘', '冰雹', '基础'];
  var 默认回退 = ['近似天气', '同时段基础图', '地点默认图', '保留上一背景'];
  var 回退表 = 默认回退.slice();
  var 来源表 = ['作者固定', '剧情事件', 'AI提议', '手动锁定']
  var 取景表 = ['默认', '远景', '全景', '中景', '近景', '特写', '临时镜头', '回忆', '异地插镜'];
  var 立绘照明方案 = {
    原色: { 默认: 1, 最小: 1, 最大: 1 },
    室内开灯: { 默认: 0.98, 最小: 0.96, 最大: 1 },
    室外路灯: { 默认: 0.92, 最小: 0.90, 最大: 0.93 },
    纯暗夜: { 默认: 0.86, 最小: 0.84, 最大: 0.88 }
  }

  function 文(x) { return String(x === null || x === undefined ? '' : x).trim() }
  function 深(x) { return x === undefined ? null : JSON.parse(JSON.stringify(x)) }
  function 数组(x) { return Array.isArray(x) ? x : [] }
  function 对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x) }
  function 布尔(x, 兜底) {
    if (x === undefined || x === null || x === '') return !!兜底
    if (x === false || x === 0 || x === 'false' || x === '0' || x === '关') return false
    if (x === true || x === 1 || x === 'true' || x === '1' || x === '开') return true
    return !!x
  }
  function 数(x, 兜底) {
    if (x === undefined || x === null || x === '') return 兜底
    var n = Number(x)
    return isFinite(n) ? n : 兜底
  }
  function 唯一(列) {
    var 见 = {}, 出 = []
    数组(列).forEach(function (x) { var s = 文(x); if (s && !见[s]) { 见[s] = true; 出.push(s) } })
    return 出
  }
  function ID合法(s) { return /^[A-Za-z0-9_\-\u3400-\u9fff]+$/.test(文(s)) && 文(s).length <= 80 }

  /* 时段只归一，不猜；天气按「晴 / 雨 / 雪」三桶归并（与页面 引擎.js 同一份表）：
     作者/模型写「吹风」「阴」「沙尘」这类没有特化图的天气，一律收口到晴天兜底；
     雨、雪各自归并成一个桶。泛称「雨」「雪」因此是合法的，会被归并成
     小雨 / 小雪 —— 想表达强度请直接写 中雨 / 大雨 / 暴雪。 */
  var 时段别名 = { 晨: '清晨', 早上: '清晨', 早晨: '清晨', 上午: '白天', 下午: '白天', 午后: '白天',
    中午: '正午', 午休: '正午', 傍晚: '黄昏', 夕阳: '黄昏', 放学后: '黄昏', 课后: '黄昏', 晚上: '夜晚', 夜里: '夜晚', 凌晨: '深夜', 黎明前: '深夜', 半夜: '深夜' }
  var 天气别名 = {
    晴天: '晴', 晴空: '晴', 晴空万里: '晴', 大太阳: '晴', 晴朗: '晴', 放晴: '晴', 晴好: '晴', 大晴: '晴', 阴: '阴天',
    雾: '薄雾', 雾气: '薄雾',
    风: '阵风', 微风: '阵风', 吹风: '阵风', 起风: '阵风', 刮风: '阵风',
    强风: '大风', 狂风: '大风',
    高温: '炎热', 闷热: '炎热', 酷暑: '热浪', 沙尘暴: '沙尘',
    下雨: '小雨', 降雨: '小雨', 雨天: '小雨', 雨: '小雨', 阵雨: '小雨', 细雨: '小雨', 阴雨: '小雨', 落雨: '小雨',
    骤雨: '大雨', 暴风雨: '暴雨', 倾盆大雨: '暴雨', 雷电: '雷雨', 雷阵雨: '雷雨',
    雪: '小雪', 下雪: '小雪', 雪天: '小雪', 中雪: '小雪', 飘雪: '小雪', 降雪: '小雪', 飞雪: '小雪', 积雪: '小雪'
  }
  function 规范时段(x) {
    var s = 文(x)
    if (!s) return ''
    if (时段别名[s]) return 时段别名[s]
    return 时段表.indexOf(s) >= 0 ? s : s
  }
  function 规范天气(x) {
    var s = 文(x)
    if (!s) return ''
    if (天气别名[s]) return 天气别名[s]
    return 天气表.indexOf(s) >= 0 ? s : s
  }
  function 规范时段们(x) {
    var 列 = Array.isArray(x) ? x : (typeof x === 'string' ? x.split(/[、,，+＋/&]/) : [])
    return 唯一(列.map(规范时段))
  }
  function 规范天气们(x) {
    var 列 = Array.isArray(x) ? x : (typeof x === 'string' ? x.split(/[、,，+＋/&]/) : [])
    return 唯一(列.map(规范天气))
  }
  function 时段族(s) {
    s = 规范时段(s)
    if (s === '日出') return '清晨'
    if (s === '正午') return '白天'
    if (s === '深夜' || s === '黎明') return '夜晚'
    return s
  }
  var 天气族表 = {
    晴: ['晴', '少云', '多云', '阴天', '薄雾', '浓雾', '海雾', '雨后初晴', '阵风', '大风',
      '炎热', '热浪', '扬沙', '沙尘', '基础'],
    雨: ['毛毛雨', '小雨', '中雨', '大雨', '暴雨', '雷雨', '雷暴', '台风', '积水', '冰雹'],
    雪: ['初雪', '小雪', '大雪', '暴雪', '霜冻']
  }
  function 天气族(s) {
    s = 规范天气(s)
    for (var k in 天气族表) if (Object.prototype.hasOwnProperty.call(天气族表, k) && 天气族表[k].indexOf(s) >= 0) return k
    return s
  }
  function 天气近似(甲们, 乙们) {
    for (var i = 0; i < 甲们.length; i++) for (var j = 0; j < 乙们.length; j++) {
      if (甲们[i] === 乙们[j] && 甲们[i] !== '基础') return true
      if (天气族(甲们[i]) && 天气族(甲们[i]) === 天气族(乙们[j])) return true
    }
    return false
  }
  function 时段近似(甲们, 乙们) {
    for (var i = 0; i < 甲们.length; i++) for (var j = 0; j < 乙们.length; j++) {
      if (甲们[i] === 乙们[j]) return true
      if (时段族(甲们[i]) && 时段族(甲们[i]) === 时段族(乙们[j])) return true
    }
    return false
  }

  function 规范取景(x) { var s = 文(x); return s || '默认' }

  function 规范锁定(x) {
    if (x === undefined || x === null || x === '') return null
    if (typeof x === 'boolean' || x === 0 || x === 1 || x === 'true' || x === 'false') {
      var 全 = 布尔(x, false)
      return { 地点: 全, 时段: 全, 天气: 全 }
    }
    if (!对象(x)) return null
    return { 地点: 布尔(x.地点, false), 时段: 布尔(x.时段, false), 天气: 布尔(x.天气, false) }
  }
  function 规范回退(x) {
    if (x === undefined || x === null || x === '') return null
    var 列 = Array.isArray(x) ? x : String(x).split(/[、,，;；]/)
    var 出 = []
    列.forEach(function (s) { s = 文(s); if (回退表.indexOf(s) >= 0 && 出.indexOf(s) < 0) 出.push(s) })
    if (出.indexOf('保留上一背景') < 0) 出.push('保留上一背景')
    return 出
  }
  function 有效回退(配置, 地点, 规则, 绑定) {
    return 规范回退(绑定 && 绑定.回退) || 规范回退(规则 && 规则.回退) ||
      规范回退(地点 && 地点.回退) || 规范回退(配置.默认.回退) || 默认回退.slice()
  }
  function 合并锁定(配置, 地点, 规则, 绑定) {
    var 们 = [配置.默认.锁定, 地点 && 地点.锁定, 规则 && 规则.锁定, 绑定 && 绑定.锁定]
    var 出 = { 地点: false, 时段: false, 天气: false }
    们.forEach(function (x) {
      x = 规范锁定(x)
      if (!x) return
      出.地点 = 出.地点 || x.地点; 出.时段 = 出.时段 || x.时段; 出.天气 = 出.天气 || x.天气
    })
    return 出
  }

  /* 素材引用只存身份，不复制文件路径/素材库。作者可写 #B1、内部 id、用途名、名称或 {code/用途/文件}。 */
  function 规范素材(x) {
    if (typeof x === 'string') {
      var s = 文(x)
      if (!s) return null
      if (/^#[A-Z][1-9][0-9]*$/i.test(s)) return { 代号: s.toUpperCase() }
      if (s.indexOf('背景_') === 0) return { 用途: s }
      if (/^(https?:\/\/|media\/|vault\/media\/)/i.test(s)) return { 文件: s }
      return { 名称: s }
    }
    if (!对象(x)) return null
    var 出 = {}
    var 码 = 文(x.code || x.代号 || x.短号)
    if (码) 出.代号 = 码.toUpperCase()
    var id = 文(x.id)
    var 用途 = 文(x.用途 || x.标签)
    var 名称 = 文(x.名称 || x.名)
    var 文件 = 文(x.文件 || x.路径 || x.src || x.链接)
    if (id) 出.id = id
    if (用途) 出.用途 = 用途
    if (名称) 出.名称 = 名称
    if (文件) 出.文件 = 文件
    return Object.keys(出).length ? 出 : null
  }

  function 规范立绘照明(x) {
    if (!对象(x) || !Object.prototype.hasOwnProperty.call(立绘照明方案, x.方案)) return null
    var 方案 = x.方案, 档 = 立绘照明方案[方案], 倍率 = 数(x.倍率, null)
    return 方案 === '原色' || 倍率 === null ? { 方案: 方案 } : {
      方案: 方案, 倍率: Math.max(档.最小, Math.min(档.最大, 倍率))
    }
  }
  function 规范场景环境(x) {
    var 照明 = 规范立绘照明(x.立绘照明)
    var 标签 = 唯一(数组(x.环境标签).filter(function (项) { return typeof 项 === 'string' }))
    return {
      ...(照明 ? { 立绘照明: 照明 } : {}),
      ...(x.暗场 === true ? { 暗场: true } : {}),
      ...(标签.length ? { 环境标签: 标签 } : {})
    }
  }
  function 规范规则(x, 兜底id) {
    x = 对象(x) ? x : {}
    var 时段 = 规范时段们(x.时段), 季节 = 文(x.季节)
    return {
      id: 文(x.id) || 兜底id,
      ...(季节 ? { 季节: 季节 } : {}),
      时段: 时段, 天气: 规范天气们(x.天气),
      ...(x.允许日落补黄昏 === true && 时段.length === 1 && 时段[0] === '日落' && /^[春夏秋冬]$/.test(季节)
        ? { 允许日落补黄昏: true } : {}),
      ...规范场景环境(x),
      条件: x.条件 === undefined ? null : 深(x.条件),
      素材: 规范素材(x.素材 || x.背景 || x.文件),
      优先级: Math.max(-999, Math.min(999, 数(x.优先级, 0))),
      锁定: 规范锁定(x.锁定), 回退: 规范回退(x.回退), 取景: 规范取景(x.取景), 返回地点: 文(x.返回地点)
    }
  }
  var 地点匹配项 = ['精确匹配', '常用名与别名匹配']
  function 规范地点(x, i) {
    x = 对象(x) ? x : {}
    return {
      id: 文(x.id), 名称: 文(x.名称 || x.名), 别名: 唯一(x.别名),
      ...(地点匹配项.includes(x.匹配) ? { 匹配: x.匹配 } : {}),
      ...(文(x.大类地点) ? { 大类地点: 文(x.大类地点) } : {}),
      ...(x.大类地点 && x.继承父地点照明 === true ? { 继承父地点照明: true } : {}),
      ...(x.大类地点 && x.继承父地点环境标签 === true ? { 继承父地点环境标签: true } : {}),
      ...规范场景环境(x),
      ...(x.接受室外天气 === true ? { 接受室外天气: true } : {}),
      ...(Number.isFinite(x.匹配优先级) ? { 匹配优先级: Math.trunc(x.匹配优先级) } : {}),
      ...(typeof x.室内 === 'boolean' ? { 室内: x.室内 } : {}),
      禁用: 布尔(x.禁用, false), 自动: 布尔(x.自动, true),
      锁定: 规范锁定(x.锁定), 默认时段: 规范时段(x.默认时段),
      默认素材: 规范素材(x.默认素材 || x.背景), 回退: 规范回退(x.回退), 取景: 规范取景(x.取景),
      规则: 数组(x.规则).map(function (r, j) { return 规范规则(r, 'rule_' + (文(x.id) || ('place' + (i + 1))) + '_' + (j + 1)) })
    }
  }
  function 规范绑定(x, i, 已用id) {
    x = 对象(x) ? x : {}
    var id = 文(x.id)
    if (!id) {
      var 基id = 'bind_' + (文(x.节点 || x.node) || (i + 1))
      id = 基id
      var 序号 = 2
      while (已用id[id]) id = 基id + '_' + 序号++
    }
    已用id[id] = true
    return {
      id: id,
      节点: 文(x.节点 || x.node), 地点: 文(x.地点 || x.locationId),
      时段: 规范时段(x.时段), 天气: 规范天气们(x.天气),
      素材: 规范素材(x.素材 || x.背景), 条件: x.条件 === undefined ? null : 深(x.条件),
      来源: 来源表.indexOf(文(x.来源)) >= 0 ? 文(x.来源) : '作者固定',
      优先级: Math.max(-999, Math.min(999, 数(x.优先级, 0))),
      锁定: 规范锁定(x.锁定), 回退: 规范回退(x.回退), 取景: 规范取景(x.取景), 返回地点: 文(x.返回地点)
    }
  }
  /* 显式 id（包括作者故意重复的 id）先原样占位；缺省 id 只避让冲突，无冲突的唯一绑定仍旧值。 */
  function 规范绑定们(列) {
    var 绑定 = 数组(列), 已用id = Object.create(null)
    绑定.forEach(function (x) {
      var id = 对象(x) ? 文(x.id) : ''
      if (id) 已用id[id] = true
    })
    return 绑定.map(function (x, i) { return 规范绑定(x, i, 已用id) })
  }
  function 规范总规则(x, i) {
    var r = 规范规则(x, 'rule_global_' + (i + 1))
    r.范围 = 文(x.范围) === '地点' || 文(x.范围) === '节点' ? 文(x.范围) : '整卡'
    r.地点 = 文(x.地点)
    r.节点 = 文(x.节点)
    return r
  }
  function 规范配置(原始) {
    if (原始 !== undefined && 原始 !== null && !对象(原始)) throw new Error('自动背景必须是对象')
    var x = 对象(原始) ? 原始 : {}
    var d = 对象(x.默认) ? x.默认 : {}
    return {
      format: 格式, version: 版本, 启用: 布尔(x.启用, false),
      ...(x.关闭立绘场景照明 === true ? { 关闭立绘场景照明: true } : {}),
      ...(x.仅确认地点 === true ? { 仅确认地点: true } : {}),
      ...(地点匹配项.includes(x.地点匹配默认) ? { 地点匹配默认: x.地点匹配默认 } : {}),
      ...(文(x.季节变量) ? { 季节变量: 文(x.季节变量) } : {}),
      默认: {
        ...(d.中性素材 ? { 中性素材: 规范素材(d.中性素材) } : {}),
        ...(文(d.季节) ? { 季节: 文(d.季节) } : {}),
        时段: 规范时段(d.时段) || '白天', 天气: 规范天气们(d.天气).length ? 规范天气们(d.天气) : ['晴'],
        锁定: 规范锁定(d.锁定), 回退: 规范回退(d.回退) || 默认回退.slice(), 取景: 规范取景(d.取景)
      },
      时段边界: 数组(x.时段边界).map(function (t) {
        return { 时段: 规范时段(t && t.时段), 起: 数(t && t.起, 0), 止: 数(t && t.止, 24) }
      }).filter(function (t) { return t.时段 }),
      地点: 数组(x.地点).map(规范地点),
      规则: 数组(x.规则).map(规范总规则),
       绑定: 规范绑定们(x.绑定)
    }
  }

  function 归一名键(x) {
    var s = 文(x)
    try { s = s.normalize('NFKC') } catch (e) {}
    return s.replace(/\s+/g, '').toLowerCase()
  }

  /* 跨地点名称与别名重名冲突校验：防止不同地点抢同一个名称/别名导致自动切换歧义或生成幽灵 loc_placeXX */
  function 检查别名冲突(配置) {
    var cfg = 对象(配置) ? 配置 : { 地点: [] }
    var 索引 = Object.create(null)
    var 顺序 = []
    数组(cfg.地点).forEach(function (p, i) {
      if (!p || p.禁用) return
      var 地点名 = 文(p.名称) || 文(p.id) || ('地点#' + (i + 1))
      var 地点ID = 文(p.id) || ('#' + (i + 1))
      var 本地点已见 = Object.create(null)
      function 记(词, 来源) {
        var 原 = 文(词), 键 = 归一名键(原)
        if (!键 || 本地点已见[键]) return
        本地点已见[键] = true
        if (!索引[键]) { 索引[键] = { 词: 原, 归一键: 键, 归属: [] }; 顺序.push(键) }
        索引[键].归属.push({ 地点ID: 地点ID, 地点名: 地点名, 来源: 来源, 原词: 原 })
      }
      if (p.名称) 记(p.名称, '名称')
      数组(p.别名).forEach(function (a) { 记(a, '别名') })
    })
    var 冲突 = []
    顺序.forEach(function (键) {
      var 项 = 索引[键]
      if (项.归属.length > 1) 冲突.push(项)
    })
    return 冲突
  }

  function 校验配置(配置, 选项) {
    选项 = 选项 || {}
    var 错 = [], 警 = [], 地点ids = {}, 规则ids = {}, 节点ids = {}
    var 节点们 = 数组(选项.故事图 && 选项.故事图.节点)
    节点们.forEach(function (n) { if (n && n.id) 节点ids[String(n.id)] = true })
    function 查时段表(列, 哪) {
      列.forEach(function (s) { if (时段表.indexOf(s) < 0) 错.push(哪 + ' 的时段「' + s + '」不在合法表里') })
    }
    function 查天气表(列, 哪) {
      列.forEach(function (s) { if (天气表.indexOf(s) < 0) 错.push(哪 + ' 的天气「' + s + '」不在合法表里（泛称「雨」「雪」已自动归并成小雨/小雪；其余请写晴/雨/雪三桶里已有的具体词，如小雨、大雨、小雪、暴雪）') })
    }
    function 查取景(s, 哪) { if (取景表.indexOf(s) < 0) 错.push(哪 + ' 的取景「' + s + '」不在合法表里') }
    function 查规则(r, 哪) {
      if (!ID合法(r.id)) 错.push(哪 + ' 的规则 id 不合法：' + (r.id || '(空)'))
      if (规则ids[r.id]) 错.push('规则 id 重复：' + r.id)
      规则ids[r.id] = true
      if (r.季节 && !/^[春夏秋冬]$/.test(r.季节)) 错.push(哪 + '的季节须为春、夏、秋或冬')
      查时段表(r.时段, 哪); 查天气表(r.天气, 哪); 查取景(r.取景, 哪)
      if (!r.素材) 警.push(哪 + ' 没有素材引用，命中后只能继续回退')
    }
    if (配置.默认.季节 && !/^[春夏秋冬]$/.test(配置.默认.季节)) 错.push('默认季节须为春、夏、秋或冬')
    查时段表([配置.默认.时段], '默认'); 查天气表(配置.默认.天气, '默认'); 查取景(配置.默认.取景, '默认')
    配置.时段边界.forEach(function (t, i) {
      查时段表([t.时段], '时段边界 ' + (i + 1))
      if (!(t.起 >= 0 && t.起 <= 24 && t.止 >= 0 && t.止 <= 24)) 错.push('时段边界 ' + (i + 1) + ' 的起止必须在 0~24 之间')
    })
    配置.地点.forEach(function (p, i) {
      var 哪 = '地点「' + (p.名称 || p.id || (i + 1)) + '」'
      if (!ID合法(p.id)) 错.push(哪 + ' 缺少合法稳定 id（字母/数字/中文/下划线/短横线）')
      if (地点ids[p.id]) 错.push('地点 id 重复：' + p.id)
      地点ids[p.id] = true
      if (!p.名称) 警.push(哪 + ' 没有显示名')
      if (p.默认时段) 查时段表([p.默认时段], 哪)
      查取景(p.取景, 哪)
      p.规则.forEach(function (r, j) {
        if (p.室内 && !p.接受室外天气 && r.天气.length) 错.push(哪 + '是室内地点，规则不能包含天气')
        查规则(r, 哪 + ' 规则 ' + (j + 1))
      })
    })
    配置.地点.forEach(function (p) {
      if (p.大类地点) {
        var 父 = 配置.地点.find(function (项) { return 项.id === p.大类地点 })
        if (!父 || 父 === p || 父.大类地点) 错.push('地点「' + p.名称 + '」的大类须为另一独立地点，不支持自指、循环或多层归属')
      }
    })
    配置.规则.forEach(function (r, i) {
      var 哪 = '总规则 ' + (i + 1)
      查规则(r, 哪)
      if (r.范围 === '地点' && r.地点 && !地点ids[r.地点]) 错.push(哪 + ' 引用了不存在的地点：' + r.地点)
      if (r.范围 === '节点' && r.节点 && 节点们.length && !节点ids[r.节点]) 错.push(哪 + ' 引用了不存在的节点：' + r.节点)
      if (r.返回地点 && !地点ids[r.返回地点]) 错.push(哪 + ' 的返回地点不存在：' + r.返回地点)
    })
    var 绑定节点 = {}
    配置.绑定.forEach(function (b, i) {
      var 哪 = '绑定 ' + (i + 1)
      if (!ID合法(b.id)) 错.push(哪 + ' 的 id 不合法：' + (b.id || '(空)'))
      if (!b.节点) 错.push(哪 + ' 缺少节点 id')
      if (节点们.length && b.节点 && !节点ids[b.节点]) 错.push(哪 + ' 引用了不存在的节点：' + b.节点)
      if (b.地点 && !地点ids[b.地点]) 错.push(哪 + ' 引用了不存在的地点：' + b.地点)
      if (b.返回地点 && !地点ids[b.返回地点]) 错.push(哪 + ' 的返回地点不存在：' + b.返回地点)
      if (!b.地点 && !b.素材) 错.push(哪 + ' 必须至少指定地点或素材')
      if (b.时段) 查时段表([b.时段], 哪)
      查天气表(b.天气, 哪); 查取景(b.取景, 哪)
      if (b.节点) 绑定节点[b.节点] = (绑定节点[b.节点] || 0) + 1
    })
    var 别名冲突 = 检查别名冲突(配置)
    别名冲突.forEach(function (c) {
      var 谁们 = c.归属.map(function (x) { return '「' + x.地点名 + '」(' + x.来源 + ')' }).join(' 与 ')
      var 话 = '跨地点别名冲突：「' + c.词 + '」同时出现在 ' + 谁们 + '，会导致自动切景歧义或派生幽灵 loc_placeXX 地点，请仅保留在唯一最贴切的地点'
      if (选项.严格别名 === true) 错.push(话)
      else 警.push(话)
    })
    Object.keys(绑定节点).forEach(function (id) { if (绑定节点[id] > 1) 警.push('节点 ' + id + ' 有多条背景绑定；播放器应按优先级与条件只提交一次最终场景') })
    return { ok: !错.length, 错误: 错, 警告: 警, 别名冲突: 别名冲突 }
  }

  function 媒体列表(选项) {
    var api = 选项 && 选项.媒体api
    if (!api) return []
    try { return api.规范清单(选项.媒体清单).条目 || [] } catch (e) { return [] }
  }
  function 登记列表(选项) {
    var api = 选项 && 选项.素材api
    if (!api) return []
    try { return api.规范登记(选项.素材登记).条目 || [] } catch (e) { return [] }
  }
  function 找媒体(选项, 引用) {
    var api = 选项 && 选项.媒体api, 列 = 媒体列表(选项)
    if (!api || !引用) return null
    var 键们 = [引用.代号, 引用.id, 引用.用途, 引用.名称, 引用.文件]
    for (var i = 0; i < 列.length; i++) {
      var 条 = 列[i]
      if (条.类别 !== '背景') continue
      for (var j = 0; j < 键们.length; j++) if (键们[j] && api.查媒体 && (function () {
        try { var 命 = api.查媒体({ format: api.格式, version: api.版本, 条目: [条], 序号: {} }, 键们[j]); return !!命 } catch (e) { return false }
      })()) return 条
    }
    return null
  }
  function 找登记(选项, 引用) {
    var 列 = 登记列表(选项)
    if (!引用) return null
    var 用途 = 引用.用途 || (引用.名称 ? '背景_' + 引用.名称 : '')
    for (var i = 0; i < 列.length; i++) {
      var x = 列[i]
      if ((引用.代号 && 引用.代号 === x.代号) || (用途 && x.用途 === 用途) ||
          (引用.文件 && x.文件 === 引用.文件)) return x
    }
    return null
  }
  function 找图素材(选项, 引用) {
    var 材 = 选项 && 选项.页面素材
    var 表 = 材 && 材.scene
    if (!对象(表) || !引用) return null
    var 名们 = [引用.名称, 引用.用途, 引用.用途 && 引用.用途.replace(/^背景_/, '')]
    for (var i = 0; i < 名们.length; i++) if (名们[i] && Object.prototype.hasOwnProperty.call(表, 名们[i])) return { 名称: 名们[i], 文件: 表[名们[i]] }
    return null
  }
  function 地址前缀(路) {
    var s = 文(路)
    if (!s || /^https?:\/\//i.test(s) || /^data:/i.test(s)) return s
    return /^assets\//.test(s) ? s : 'assets/' + s.replace(/^\.?\//, '')
  }
  function 解析素材(引用, 选项) {
    选项 = 选项 || {}
    var ref = 规范素材(引用)
    if (!ref) return { ok: false, 错误: '素材引用为空' }
    var 条 = 找媒体(选项, ref)
    if (条) {
      if (选项.卡型 && 选项.媒体api && 选项.媒体api.媒体适合当前卡 && !选项.媒体api.媒体适合当前卡(条, 选项.卡型)) {
        return { ok: false, 引用: ref, 条目: 条, 错误: '背景 ' + (条.code || 条.名称) + ' 的适用范围不含 ' + 选项.卡型 }
      }
      var 路 = 条.类型 === 'link' ? 文(条.文件) : 地址前缀(选项.媒体api.打包路径(条))
      var 果 = { ok: !!路, 引用: ref, 条目: 条, 代号: 条.code, id: 条.id, 用途: 条.用途, 名称: 条.名称, 地址: 路, 外链: 条.类型 === 'link' }
      if (!果.外链) { 果.源 = 文(条.文件); 果.目标 = 路.replace(/^assets\//, '') }
      return 果.ok ? 果 : Object.assign(果, { 错误: '媒体库没有给出可加载地址' })
    }
    var 登 = 找登记(选项, ref)
    if (登) {
      var api = 选项.素材api, 解 = api && api.解析用途 ? api.解析用途(登.用途) : null
      var 外 = api && api.是外链 ? api.是外链(登.文件) : /^https?:\/\//i.test(登.文件)
      var 路2 = 外 ? 登.文件 : 地址前缀(解 && api.目标路径 ? api.目标路径(解, 登.文件) : '')
      var 果2 = { ok: !!路2, 引用: ref, 登记: 登, 用途: 登.用途, 名称: 文(登.用途).replace(/^背景_/, ''), 地址: 路2, 外链: 外 }
      if (!外) { 果2.源 = 文(登.文件); 果2.目标 = 路2.replace(/^assets\//, '') }
      return 果2.ok ? 果2 : Object.assign(果2, { 错误: '旧素材登记没有给出可加载地址' })
    }
    var 图条 = 找图素材(选项, ref)
    if (图条) {
      var 路3 = 地址前缀(图条.文件)
      return { ok: !!路3, 引用: ref, 名称: 图条.名称, 地址: 路3, 外链: /^https?:\/\//i.test(路3) }
    }
    return { ok: false, 引用: ref, 错误: '背景素材引用没有命中现有媒体库/旧素材登记/图素材：' + JSON.stringify(ref) }
  }

  function 拆分媒体名(名) {
    var s = 文(名), 段 = s.split(/[_\-]/), 时段 = '', 天气 = [], 取 = 0
    while (取 < 段.length) {
      var t = 段[段.length - 1 - 取]
      if (!时段 && 时段表.indexOf(规范时段(t)) >= 0 && 规范时段(t) === t) { 时段 = t; 取++; continue }
      if (天气表.indexOf(规范天气(t)) >= 0 && t !== '基础') { 天气.unshift(t); 取++; continue }
      break
    }
    var 基 = 段.slice(0, 段.length - 取).join('_')
    return { 基础: 基 || s, 时段: 时段, 天气: 天气 }
  }
  function 找地点(配置, 值) {
    var s = 文(值)
    if (!s) return null
    var 直 = 配置.地点.filter(function (p) { return p.id === s })
    if (直.length) return 直.length === 1 ? 直[0] : null
    /* 精确主名称优先于别名：避免“地点A别名含地点B主名”时返回 null 进而触发 吸收现有 派生幽灵 loc_placeXX */
    var 主名匹配 = 配置.地点.filter(function (p) { return p.名称 === s })
    if (主名匹配.length === 1) return 主名匹配[0]
    var 匹配 = 配置.地点.filter(function (p) { return p.名称 === s || p.别名.indexOf(s) >= 0 })
    return 匹配.length === 1 ? 匹配[0] : null
  }
  function 按场景找地点(配置, 场景, 选项) {
    var 直 = 找地点(配置, 场景)
    if (直) return 直
    var 条 = 媒体列表(选项).filter(function (x) { return x.类别 === '背景' && x.名称 === 文(场景) })[0]
    if (!条) return null
    for (var i = 0; i < 配置.地点.length; i++) {
      var p = 配置.地点[i]
      var refs = [p.默认素材].concat(p.规则.map(function (r) { return r.素材 }))
      for (var j = 0; j < refs.length; j++) if (refs[j] && (refs[j].代号 === 条.code || refs[j].id === 条.id || refs[j].用途 === 条.用途)) return p
    }
    return null
  }
  function 猜时段(节点) {
    var n = 节点 || {}
    var 文们 = [n.时间 && n.时间.说明, n.时间标记, n.标题, n.因, n.要点].map(文).join(' ')
    if (/深夜|凌晨|黎明前/.test(文们)) return '深夜'
    if (/清晨|早上|早晨|日出/.test(文们)) return '清晨'
    if (/正午|中午/.test(文们)) return '正午'
    if (/黄昏|夕阳|傍晚/.test(文们)) return '黄昏'
    if (/夜晚|晚上|夜里/.test(文们)) return '夜晚'
    if (/白天|午后|下午|上午/.test(文们)) return '白天'
    return ''
  }
  function 已有引用(配置, 条) {
    var 键们 = [条.code, 条.id, 条.用途, 条.名称, 条.文件]
    var 命中 = false
    配置.地点.forEach(function (p) {
      function 看(ref) { if (!ref) return; 键们.forEach(function (k) { if (k && Object.keys(ref).some(function (x) { return ref[x] === k })) 命中 = true }) }
      看(p.默认素材); p.规则.forEach(function (r) { 看(r.素材) })
    })
    配置.规则.forEach(function (r) { if (!r.素材) return; 键们.forEach(function (k) { if (k && Object.keys(r.素材).some(function (x) { return r.素材[x] === k })) 命中 = true }) })
    配置.绑定.forEach(function (b) { if (!b.素材) return; 键们.forEach(function (k) { if (k && Object.keys(b.素材).some(function (x) { return b.素材[x] === k })) 命中 = true }) })
    return 命中
  }

  /* 读取/编译都先把现有背景记录纳入地点；启用仍默认 false，老卡不会被静默迁移。 */
  function 吸收现有(配置, 选项) {
    选项 = 选项 || {}
    var cfg = 深(配置)
    if (选项.吸收现有 === false) return cfg
    function 加地点(名称, 引用, 时段, 天气) {
      var p = 找地点(cfg, 名称)
      if (!p) {
        var 尾 = 文(引用 && (引用.id || 引用.代号 || 引用.用途)).replace(/[^A-Za-z0-9_\-\u3400-\u9fff]/g, '_').replace(/^_+|_+$/g, '')
        var id = 'loc_' + (尾 || ('place' + (cfg.地点.length + 1)))
        p = { id: id, 名称: 名称, 别名: [], 禁用: false, 自动: true, 锁定: null, 默认时段: '', 默认素材: null, 回退: null, 取景: '默认', 规则: [] }
        cfg.地点.push(p)
      }
      if (时段 || 天气.length) {
        p.规则.push({ id: 'rule_' + p.id + '_' + (p.规则.length + 1), 时段: 时段 ? [时段] : [], 天气: 天气, 条件: null, 素材: 引用, 优先级: 0, 锁定: null, 回退: null, 取景: '默认', 返回地点: '' })
      } else if (!p.默认素材) p.默认素材 = 引用
      return p
    }
    cfg.地点.forEach(function (p) {
      if (p.名称) return
      var ref = p.默认素材 || (p.规则[0] && p.规则[0].素材)
      var 条 = ref && 找媒体(选项, ref)
      if (条) { p.名称 = 条.名称; if (p.别名.indexOf(条.名称) < 0) p.别名.push(条.名称) }
    })
    媒体列表(选项).forEach(function (条) {
      if (条.类别 !== '背景' || 条.仅显式引用 || 已有引用(cfg, 条)) return
      var 拆 = 拆分媒体名(条.名称)
      var ref = { 代号: 条.code || undefined, id: 条.id || undefined, 用途: 条.用途 || undefined }
      加地点(拆.基础, ref, 拆.时段, 拆.天气)
    })
    登记列表(选项).forEach(function (条) {
      if (String(条.用途).indexOf('背景_') !== 0) return
      var 名称 = String(条.用途).slice(3), 拆 = 拆分媒体名(名称)
      if (配置.地点.some(function (p) { return p.默认素材 && p.默认素材.用途 === 条.用途 }) ||
          配置.地点.some(function (p) { return p.规则.some(function (r) { return r.素材 && r.素材.用途 === 条.用途 }) })) return
      加地点(拆.基础, { 用途: 条.用途 }, 拆.时段, 拆.天气)
    })
    var 图场景 = 选项.页面素材 && 选项.页面素材.scene
    if (对象(图场景)) Object.keys(图场景).forEach(function (名) { 加地点(名, { 名称: 名 }, '', []) })
    var 节点们 = 数组(选项.故事图 && 选项.故事图.节点)
    节点们.forEach(function (n) {
      if (!n || !n.id || cfg.绑定.some(function (b) { return b.节点 === String(n.id) })) return
      var p = 按场景找地点(cfg, n.场景, 选项)
      if (!p) return
      cfg.绑定.push({ id: 'bind_' + n.id, 节点: String(n.id), 地点: p.id, 时段: 猜时段(n), 天气: [], 素材: null,
        条件: null, 来源: '剧情事件', 优先级: 0, 锁定: { 地点: !(cfg.仅确认地点 || 选项.中文地点匹配), 时段: false, 天气: false }, 回退: null, 取景: '默认', 返回地点: '' })
    })
    return cfg
  }

  function 条件可用(条件, 变量) {
    /* 与播放器 自动背景条件空() 同契约：只认 undefined/null/''/false/[]/{} 为空，0 不是空。 */
    if (条件 === undefined || 条件 === null || 条件 === '' || 条件 === false) return true
    if (Array.isArray(条件)) return 条件.length === 0
    if (对象(条件)) return Object.keys(条件).length === 0
    if (!变量) return false
    /* 条件求值是播放器待接段；这里只让编译静态铺景忽略带条件规则，不伪造求值结果。 */
    return false
  }
  function 规则适配(规则, 时段, 天气, 模式) {
    if (规则.时段.length && !时段) return false
    if (规则.时段.length && 时段 && (模式 === '精确' ? 规则.时段.indexOf(时段) >= 0 : 时段近似(规则.时段, [时段]))) { /* 命中时段 */ }
    else if (规则.时段.length) return false
    if (规则.天气.length && (!天气 || !天气.length)) return false
    if (规则.天气.length) {
      if (模式 === '精确') { if (!天气.some(function (w) { return 规则.天气.indexOf(w) >= 0 })) return false }
      else if (模式 === '近似') { if (!天气近似(规则.天气, 天气)) return false }
      else if (模式 === '基础') { if (规则.天气.indexOf('基础') < 0) return false }
    }
    return true
  }
  function 是独立日落规则(规则) {
    return 规则.时段.length === 1 && 规则.时段[0] === '日落'
  }
  function 选规则(配置, 地点, 节点, 时段, 天气, 模式, 变量, 可加载) {
    var 季节 = 文(配置.季节变量 && 变量 && 变量[配置.季节变量])
    if (!/^[春夏秋冬]$/.test(季节)) 季节 = 配置.默认.季节 || ''
    var 当前具体天气 = 天气.filter(function (w) { return w !== '基础' })
    function 同一具体天气(r) {
      return (!天气.length && !r.天气.length) || 当前具体天气.some(function (w) { return r.天气.includes(w) })
    }
    function 匹配(r) {
      if (!条件可用(r.条件, 变量)) return false
      if (模式 === '日落') {
        if (!季节 || !r.允许日落补黄昏 || !是独立日落规则(r) || r.季节 !== 季节) return false
        return 同一具体天气(r) || 天气近似(r.天气.filter(function (w) { return w !== '基础' }), 当前具体天气)
      }
      return (模式 !== '精确时段' || r.时段.includes(时段)) && (!r.季节 || r.季节 === 季节) &&
        规则适配(r, 时段, 天气, 模式 === '精确时段' ? '精确' : 模式)
    }
    var 列 = []
    function 收(r) { if (匹配(r) && (!可加载 || 可加载(r))) 列.push(r) }
    if (模式 !== '日落') 配置.规则.forEach(function (r) {
      if (r.范围 === '地点' && r.地点 && r.地点 !== 地点.id) return
      if (r.范围 === '节点' && r.节点 && r.节点 !== 节点) return
      收(r)
    })
    地点.规则.forEach(收)
    列.sort(function (a, b) {
      var 天气精度差 = 模式 === '日落' ? Number(同一具体天气(b)) - Number(同一具体天气(a)) : 0
      return 天气精度差 || b.优先级 - a.优先级
    })
    return 列[0] || null
  }
  function 解析引用(ref, 选项, 缓存) {
    if (!ref) return null
    var 键 = JSON.stringify(ref)
    if (!缓存[键]) 缓存[键] = 解析素材(ref, 选项)
    return 缓存[键]
  }
  function 舞台(配置, 绑定, 选项, 缓存, 选中) {
    var 地点 = 找地点(配置, 绑定.地点), 节点 = 文(绑定.节点)
    var 出 = { 地点ID: 地点 ? 地点.id : '', 地点: 地点 ? 地点.名称 : '', 时段: 绑定.时段 || (地点 && 地点.默认时段) || 配置.默认.时段,
      天气: 有效天气(绑定, 地点, 配置), 素材: null, 来源: 绑定.来源 || '作者固定',
      锁定: 合并锁定(配置, 地点, null, 绑定), 回退: 有效回退(配置, 地点, null, 绑定),
      取景: 绑定.取景 !== '默认' ? 绑定.取景 : ((地点 && 地点.取景 !== '默认') ? 地点.取景 : 配置.默认.取景),
      返回地点: 绑定.返回地点 || '', 状态: '保留上一背景', 提示: '' }
    function 命中(解, 提示) {
      选中.解 = 解
      return Object.assign(出, { 素材: 玩家素材(解), 状态: '已解析', 提示: 提示 })
    }
    if (!地点 && !绑定.素材) return Object.assign(出, { 提示: '绑定没有可用地点或素材' })
    if (地点 && (地点.禁用 || !地点.自动)) return Object.assign(出, { 提示: 地点.禁用 ? '地点已禁用' : '地点已关闭自动切换' })
    if (绑定.素材) {
      var 直 = 解析引用(绑定.素材, 选项, 缓存)
      if (直 && 直.ok) return 命中(直, '事件直接指定素材')
      return Object.assign(出, { 提示: 直 && 直.错误 })
    }
    var 链 = 有效回退(配置, 地点, null, 绑定), 失败 = []
    var 阶段 = [['精确', '精确匹配']]
    if (链.indexOf('近似天气') >= 0) 阶段.push(['近似', '近似天气'])
    if (链.indexOf('同时段基础图') >= 0) 阶段.push(['基础', '同时段基础图'])
    function 可加载(规则) { return 解析引用(规则.素材, 选项, 缓存)?.ok === true }
    function 查询(阶段项) {
      var 模式 = 阶段项[0]
      var 检查 = 模式 === '精确时段' || 模式 === '日落' ? 可加载 : null
      return { 方式: 阶段项[1], 规则: 选规则(配置, 地点, 节点, 出.时段, 出.天气, 模式, 选项.变量, 检查) }
    }
    var 候选们 = []
    if (出.时段 === '日落' || (出.时段 === '黄昏' && 地点.规则.some(是独立日落规则))) {
      候选们.push(查询(['精确时段', '精确匹配']))
      if (出.时段 === '黄昏') 候选们.push(查询(['日落', '日落补黄昏']))
    }
    候选们 = 候选们.concat(阶段.map(function (项) { return 查询(项) }))
    for (var i = 0; i < 候选们.length; i++) {
      var 候 = 候选们[i], 规则 = 候.规则
      if (!规则) continue
      var 解 = 解析引用(规则.素材, 选项, 缓存)
      出.锁定 = 合并锁定(配置, 地点, 规则, 绑定)
      出.回退 = 有效回退(配置, 地点, 规则, 绑定)
      if (规则.取景 !== '默认') 出.取景 = 规则.取景
      if (规则.返回地点) 出.返回地点 = 规则.返回地点
      if (解 && 解.ok) return 命中(解, 候.方式)
      失败.push(候.方式 + '命中规则，但素材不可用：' + (解 && 解.错误))
    }
    if (链.indexOf('地点默认图') >= 0 && 地点.默认素材) {
      var 默 = 解析引用(地点.默认素材, 选项, 缓存)
      if (默 && 默.ok) return 命中(默, '地点默认图')
      失败.push('地点默认图不可用：' + (默 && 默.错误))
    }
    出.提示 = 失败.length ? 失败.join('；') + '；保留上一背景' : '没有匹配变体，按作者回退设置保留上一背景'
    return 出
  }
  function 有效天气(绑定, 地点, 配置) {
    if (地点 && 地点.室内 && !地点.接受室外天气) return []
    return 绑定.天气.length ? 绑定.天气.slice() : 配置.默认.天气.slice()
  }
  function 玩家素材(解) {
    var 出 = { 地址: 解.地址 }
    ;['代号', 'id', '用途', '名称'].forEach(function (k) { if (解[k]) 出[k] = 解[k] })
    return 出
  }

  /* ============================================================
     给 AI 的「已发生」提示节（只由编译链写进随卡导出的词条）
     ------------------------------------------------------------
     · 只有作者已启用自动背景时才产出；普通卡 / 未启用返回空串。
     · 地点只列本卡已登记且允许自动切换的名称与别名，不搬预设目录，
       不写 URL / 素材代号，也不让 AI 自证「已确认」。
     · 时段 / 天气仍用本文件的白名单；天气去掉「基础」这个回退桶。
     ============================================================ */
  function 可写地点值(s) {
    s = 文(s)
    return !!s && !/^(?:https?:)?\/\//i.test(s) && !/^data:/i.test(s)
  }
  function 提示地点(配置) {
    var 出 = [], 见过 = Object.create(null)
    数组(配置 && 配置.地点).forEach(function (p) {
      if (!p || p.禁用 || !p.自动) return
      var 名 = 可写地点值(p.名称) ? 文(p.名称) : (可写地点值(p.id) ? 文(p.id) : '')
      if (!名 || 见过[名]) return
      见过[名] = true
      var 别名 = []
      数组(p.别名).forEach(function (a) {
        a = 文(a)
        if (!可写地点值(a) || a === 名 || 见过[a]) return
        见过[a] = true
        别名.push(a)
      })
      出.push({ 名: 名, 别名: 别名, 室内: p.室内 === true })
    })
    return 出
  }

  function 提示协议节(原始, 按需地点) {
    var cfg
    try { cfg = 规范配置(原始) } catch (e) { return '' }
    if (!cfg.启用) return ''
    var 地点 = 提示地点(cfg)
    var 天气 = 天气表.filter(function (s) { return s !== '基础' })
    var L = []
    L.push('### 自动背景·已发生（程序按本卡登记核对）')
    L.push('只有人物在本屏真的到场，或本屏的时段/天气真的改变时，才在【界面】里报告已经发生的事；没变就不写，不要每屏重复。')
    if (cfg.仅确认地点) L.push('· 地点变更只用已发生.地点；没有抵达新地点就保持当前地点。')
    L.push('格式：【界面】{"已发生":{"地点":"广播室","时段":"夜晚","天气":["大雨"]}}')
    L.push('· 三项可单给：只写变了的项；已有【界面】JSON 就并进同一个对象，整批收尾可放末尾【界面】{...}，当前屏变化放该屏的【界面】{...}。')
    if (按需地点) return [
      '### 自动背景·已发生',
      '真实抵达新地点时，在该屏的第一句到场正文前写【界面】{"已发生":{"地点":"本卡登记的中文地点名"}}，用实际地点名替换示例文字。时段、季节和天气独立，可分别给，天气可用数组。',
      '季节用春夏秋冬。时段用清晨、日出、白天、正午、日落、黄昏、夜晚、深夜、黎明。天气写小雨、薄雾等明确天气。'
    ].join('\n')
    if (地点.length) {
      L.push('· 地点只准用本卡已登记且允许自动切换的名字/别名：' + 地点.map(function (p) {
        return p.名 + (p.别名.length ? '（别名：' + p.别名.join('、') + '）' : '')
      }).join('、') + '。不要从示例库补地点，也不要自造地点或写 URL/文件名。')
    } else {
      L.push('· 本卡没有允许自动切换的登记地点：不要写「地点」；时段/天气仍可按实际变化单给。')
    }
    var 室内地点 = 地点.filter(function (p) { return p.室内 }).map(function (p) { return p.名 })
    if (室内地点.length) L.push('· 室内地点为' + 室内地点.join('、') + '。在这些地点时不报告天气变化。')
    L.push('· 时段只写：' + 时段表.join('、') + '。天气只写：' + 天气.join('、') + '（可多选数组，不写「雨」「雪」这类泛称）。')
    var 季节换景 = cfg.规则.some(function (r) { return !!r.季节 }) || cfg.地点.some(function (p) {
      return !p.禁用 && p.规则.some(function (r) { return !!r.季节 })
    })
    if (季节换景) {
      L.push('· 剧情确实进入新季节时，才报告【界面】{"已发生":{"季节":"秋"}}，值只用春、夏、秋、冬。日历由作者提供时，沿用作者的剧情日历。')
      L.push('· 预报、回忆、提及季节和现实日期都不触发季节切换。')
    }
    L.push('· 只是提到异地、回忆、梦、电话、预报、打算去，不算抵达；人物没有真的到场、时间/天气没有真的变化，就不写。')
    L.push('· 「已发生」里只写' + (季节换景 ? '地点/时段/天气/季节' : '地点/时段/天气') + '的文字值，不写网址、文件路径或素材代号；也不要写「已确认」或任何自证生效的字段，是否生效由程序核对。')
    L.push('· 换 CG 用 cg，换 BGM/环境音/音效用 bgm/ambient/sfx；不要把这些塞进「已发生」。作者锁定/固定的地点、时段、天气不要改。')
    return L.join(String.fromCharCode(10))
  }

  function 导出配置(原始, 选项) {
    选项 = 选项 || {}
    if (!自动背景Api) return null
    var authored = 对象(原始)
    var cfg = 吸收现有(规范配置(原始), 选项)
    var 校 = 校验配置(cfg, 选项)
    if (!校.ok) throw new Error('自动背景配置：' + 校.错误.join('；'))
    var 问题 = 校.警告.map(function (话) { return { 级别: '黄', 话: 话 } })
    if (!cfg.启用) {
      var 停用 = 深(cfg)
      停用.来源 = 'vault/card.json.自动背景（未启用）'
      return { 配置: 停用, 节点背景: {}, 素材条目: [], 问题: 问题 }
    }
    var 缓存 = {}, 素材条目 = [], 见过 = {}
    var out = 深(cfg)
    function 收素材(解) {
      if (选项.玩家发布 === true && cfg.启用 !== true) return
      if (!解 || !解.ok || !解.条目 && !解.登记) return
      var 键 = 解.目标 || 解.地址
      if (!键 || 见过[键]) return
      见过[键] = true
      素材条目.push({ 来源: 解.条目 ? '媒体' : '登记', 条目: 解.条目 || 解.登记, 地址: 解.地址,
        源: 解.源 || '', 目标: 解.目标 || '', 外链: !!解.外链 })
    }
    function 换(ref, 哪) {
      if (!ref) return null
      var 解 = 解析引用(ref, 选项, 缓存)
      if (!解.ok) { 问题.push({ 级别: '黄', 话: 哪 + '：' + 解.错误 }); return 深(ref) }
      收素材(解)
      return 玩家素材(解)
    }
    out.来源 = authored ? 'vault/card.json.自动背景' : '现有背景记录推导（未启用）'
    if (out.默认.中性素材) out.默认.中性素材 = 换(out.默认.中性素材, '整卡中性背景');
    out.地点.forEach(function (p) {
      if (选项.玩家发布 === true && (p.禁用 || !p.自动)) return
      p.默认素材 = 换(p.默认素材, '地点「' + p.名称 + '」默认图')
      p.规则.forEach(function (r) { r.素材 = 换(r.素材, '地点「' + p.名称 + '」规则 ' + r.id) })
    })
    out.规则.forEach(function (r) {
      if (选项.玩家发布 === true && r.范围 === '地点' && r.地点) {
        var p = 找地点(out, r.地点)
        if (!p || p.禁用 || !p.自动) return
      }
      r.素材 = 换(r.素材, '总规则 ' + r.id)
    })
    var 节点背景 = {}, 节点优先级 = {}
    out.绑定.forEach(function (b, i) {
      var 原绑定 = cfg.绑定[i] || b
      var 选中 = {}
      var st = 舞台(cfg, 原绑定, 选项, 缓存, 选中)
      if (选中.解) 收素材(选中.解)
      b.背景 = st
      if (st.提示 && st.状态 !== '已解析') 问题.push({ 级别: '黄', 话: '节点 ' + b.节点 + '：' + st.提示 })
      /* 导出期没有真实玩家状态：带条件的绑定仍完整保留 b.条件/b.背景 进包，但它的静态舞台
         不能冒充节点的无条件默认。沿本文件 条件可用() 语义，只让未设条件或真实空条件的
         绑定参与静态节点默认；未知条件结构按不可用处理，绝不当作永真。 */
      if (b.节点 && 条件可用(b.条件) && (节点优先级[b.节点] === undefined || b.优先级 >= 节点优先级[b.节点])) {
        节点背景[b.节点] = st
        节点优先级[b.节点] = b.优先级
      }
    })
    return { 配置: out, 节点背景: 节点背景, 素材条目: 素材条目, 问题: 问题 }
  }

  function 读取工程(输入) {
    输入 = 输入 || {}
    try {
      var 原 = 输入.卡 && 输入.卡[字段]
      var cfg = 吸收现有(规范配置(原), 输入)
      var 校 = 校验配置(cfg, 输入)
      var 导出 = 校.ok && 对象(原) ? 导出配置(原, 输入) : null
      return { ok: 校.ok, 配置: cfg, 播放器: 导出 ? 导出.配置 : null, 节点背景: 导出 ? 导出.节点背景 : {},
        素材条目: 导出 ? 导出.素材条目 : [], 问题: 校.错误.concat(校.警告).map(function (话) { return { 级别: 校.错误.indexOf(话) >= 0 ? '红' : '黄', 话: 话 } }),
        来源: 对象(原) ? 'vault/card.json.自动背景 + 现有背景记录' : '现有背景记录推导（启用=false，保存前不会改变玩家行为）' }
    } catch (e) { return { ok: false, 配置: 规范配置(null), 问题: [{ 级别: '红', 话: String(e && e.message || e) }] } }
  }

  var 自动背景Api = {
    格式: 格式, 版本: 版本, 字段: 字段, 时段表: 时段表, 天气表: 天气表, 地点匹配项: 地点匹配项.slice(), 回退表: 回退表, 取景表: 取景表,
    规范配置: 规范配置, 规范时段: 规范时段, 规范天气: 规范天气,
    立绘照明方案: 立绘照明方案, 规范立绘照明: 规范立绘照明,
    校验配置: 校验配置, 检查别名冲突: 检查别名冲突, 吸收现有: 吸收现有, 解析素材: 解析素材,
    读取工程: 读取工程, 导出配置: 导出配置, 提示协议节: 提示协议节, 选时段: function (小时, 边界) {
      var h = 数(小时, null)
      if (h === null) return ''
      h = ((h % 24) + 24) % 24
      var 列 = 数组(边界)
      for (var i = 0; i < 列.length; i++) {
        var t = 列[i], 起 = 数(t.起, 0), 止 = 数(t.止, 24)
        if (起 === 止) continue
        if (起 < 止 ? h >= 起 && h < 止 : h >= 起 || h < 止) return 规范时段(t.时段)
      }
      return ''
    }
  }
  根.自动背景配置 = 自动背景Api
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
