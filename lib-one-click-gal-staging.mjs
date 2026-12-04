import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { Gal背景代号, Gal可恢复地点背景 } from './lib-one-click-builtin-backgrounds.mjs'
import { Gal作者关系声明 } from './tools/Galgame玩家身份.mjs'

const 素材登记沙箱 = { window: {} }
runInNewContext(readFileSync(new URL('./prototype/素材登记.js', import.meta.url), 'utf8'), 素材登记沙箱)
export const 默认表情 = Object.freeze(Array.from(素材登记沙箱.window.素材登记.Gal立绘表情))
const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 稳定号 = (...x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 20)
const 许可类型 = new Set(['string', 'boolean', 'number'])

export function Gal演出需求键(x) {
  if (x.类别 === '立绘') return [x.类别, x.词条ID, Gal一键表情键(x.表情)].join(':')
  if (x.类别 === '背景' && x.背景变体ID) return [x.类别, x.背景变体ID].join(':')
  if (x.条件素材槽) return [x.类别, x.节点ID, x.条件素材槽].join(':')
  return [x.类别, x.节点ID].join(':')
}

export function Gal素材关联(x) {
  return x.条件素材槽 ? 'gal-condition:' + x.条件素材槽 : 文(x.词条ID) || 文(x.节点ID)
}

export function Gal节点条件引用素材(节点, 素材) {
  if (!['BGM', 'CG'].includes(素材.类别)) return false
  const 标识 = [素材.id, 素材.code, 素材.名称].map(文).filter(Boolean)
  const 命中 = x => 标识.includes(文(x))
  return 列(节点?.变量触发).some(x => x.动作?.类型 === 素材.类别 &&
    (命中(x.动作.名称) || 命中(x.动作.代号))) ||
    (素材.类别 === 'CG' && 列(节点?.目标).some(x => 列(x.奖励?.CG).some(命中)))
}

export function Gal一键表情键(表情) {
  const 名 = 文(表情)
  const 装 = /^(换装·.+·)([^·]+)$/.exec(名)
  const 规范 = 素材登记沙箱.window.素材登记.规范Gal立绘表情
  return 装 ? 装[1] + 规范(装[2]) : 规范(名)
}

export function 规划默认Gal演出({
  新建Gal, 仅地点取内置底图 = false, 图, 卡 = {}, 词条, 变量, 建议, 素材回读 = [],
}, { 自动背景API, 关系API, 变量演出API, 事件正文API }) {
  const 出 = { 图: structuredClone(图), 卡补丁: {}, 新变量: [], 素材需求: [], 未覆盖: [], 已配置: [] }
  if (新建Gal !== true || 图?.模式 !== 'galgame') return 出

  const 正文 = new Map(列(词条).map(x => [x.id, x]))
  const 主要角色 = new Map(列(词条).filter(x => x.board === 'entity' && x.sub === 'person_main' && x.id && 文(x.title))
    .map(x => [x.id, x]))
  const 节点表 = new Map(列(出.图.节点).map(n => [n.id, n]))
  const 声明 = new Map(列(变量?.variables).filter(x => !x.objectId && x.enabled !== false).map(x => [x.title, x]))
  const 已登记 = new Set(列(变量?.variables).map(x => 文(x.title)))
  const 资源 = new Map(素材回读.filter(x => x.来源?.可用 === true && x.代号 && x.名称 && x.需求 &&
    (!x.需求.条件素材槽 || (x.放置 === 'Galgame 条件素材' && x.关联 === Gal素材关联(x.需求))))
    .map(x => [Gal演出需求键(x.需求), x]))
  const 请求 = (x, 放置) => {
    if (x.类别 !== '立绘' && !x.媒体) x.自动补充建议 = true
    出.素材需求.push(x)
    const 有 = 资源.get(Gal演出需求键(x))
    if (有) 放置?.(有)
    else 出.未覆盖.push({ 需求: x, 原因: '素材待生成或待绑定回读' })
  }
  const 留缺 = (x, 原因) => 出.未覆盖.push({ 需求: x, 原因 })

  function 证据(项) {
    const n = 节点表.get(项?.节点ID)
    const e = 正文.get(项?.事件词条ID)
    const 引句 = 文(项?.原句)
    if (!n || e?.board !== 'event' || !引句 ||
      !(n.匹配词条 === e.id || 列(n.关联词条).some(ref => ref === e.id || ref === e.short)) ||
      !文(e.body).includes(引句)) return null
    return { n, e, 引句 }
  }

  for (const 角色 of 主要角色.values()) for (const 表情 of 默认表情) {
    请求({ 类别: '立绘', 词条ID: 角色.id, 角色: 角色.title, 表情,
      图片要求: { 要求: '绘制同一主要角色的十种立绘表情：透明背景，双手空着且不持道具，正常上半身近景，从头顶到腰线，同一角色所有表情统一头顶与腰线、构图大小、外形和服装；不同表情清楚可辨。当前表情：' +
        表情 + '。' + 文(角色.body).slice(0, 1500), 透明背景: true } })
  }

  function 校条件(规则) {
    if (!列(规则).length) return null
    const 出 = []
    for (const c of 规则) {
      const 变量名 = 文(c?.变量)
      const 类型 = 声明.get(变量名)?.type
      const 比较 = c?.比较
      if (!许可类型.has(类型) || typeof c?.值 !== 类型 ||
        !['=', '!=', '>', '<', '≥', '≤'].includes(比较) ||
        (类型 === 'number' ? !Number.isFinite(c.值) : !['=', '!='].includes(比较))) return null
      出.push({ 变量: 变量名, 比较, 值: c.值 })
    }
    return 出
  }

  const 旧背景 = 卡.自动背景
  const 新背景 = structuredClone(旧背景 || { 启用: true, 地点: [], 规则: [], 绑定: [] })
  新背景.地点 ||= []
  新背景.绑定 ||= []
  let 背景改动 = false
  const 建议地点 = 列(建议?.背景).map(项 => {
    const 来源 = 证据(项)
    const 名 = 文(项?.场景)
    return { 项, 来源, 场景: 文(来源?.n.场景) || (名 && 来源?.引句.includes(名) ? 名 : '') }
  }).filter(x => x.来源 && x.场景)
  const 别名归属 = new Map()
  const 记名称 = (词, 场景) => {
    const 名称 = 文(词)
    if (!名称) return
    if (!别名归属.has(名称)) 别名归属.set(名称, new Set())
    别名归属.get(名称).add(场景)
  }
  for (const n of 节点表.values()) if (文(n.场景)) 记名称(n.场景, 文(n.场景))
  for (const 地点 of 新背景.地点) {
    const 名 = 文(地点.名称)
    if (!名) continue
    for (const 词 of [名, ...列(地点.别名)]) 记名称(词, 名)
  }
  const 泛称 = new Set(['这里','那里','现场','教室','车站','房间','屋里','屋外','室内','室外','大厅','办公室','店里','入口','出口'])
  const 可用别名 = (项, 场景) => [...new Set(列(项?.别名).map(文))].filter(别 =>
    别 !== 场景 && /^[\p{Script=Han}]{2,8}$/u.test(别) && !泛称.has(别))
  for (const { 项, 场景 } of 建议地点) {
    记名称(场景, 场景)
    for (const 别 of 可用别名(项, 场景)) 记名称(别, 场景)
  }
  for (const { 项, 来源, 场景 } of 建议地点) {
    const 时段 = 文(项.时段), 天气 = 文(项.天气)
    const 有变体 = !!(时段 || 天气)
    if (!场景 || (!有变体 && !仅地点取内置底图) ||
        (时段 && !来源.引句.includes(时段)) || (天气 && !来源.引句.includes(天气))) continue
    const 仅地点底图 = 仅地点取内置底图 && !有变体
    const 节点绑定们 = 新背景.绑定.filter(x => x.节点 === 来源.n.id)
    if (新背景.启用 === false || 列(来源.n.演出).some(x => ['背景','场景'].includes(x.类型)) ||
        节点绑定们.some(x => x.素材 && !(仅地点底图 && 节点绑定们.length === 1 && Gal可恢复地点背景(x)))) {
      if (!仅地点底图) 留缺(项, '保留作者已有节点固定背景或关闭设置')
      continue
    }
    const 自动地点ID = 'auto-place-' + 稳定号(场景)
    const 变体 = 稳定号(自动地点ID, 时段, 天气)
    const 基础位 = 仅地点底图 ? 稳定号(自动地点ID, 'base', 来源.n.id) : 稳定号(自动地点ID, 'base')
    const 内置槽 = 素材 => 素材?.来源?.分类 === '内置素材' ? 素材.来源.背景槽 : null
    const 现有地点 = 新背景.地点.find(x => x.id === 自动地点ID || x.名称 === 场景)
    const 目录地点 = [...new Set((有变体 ? [基础位, 变体] : [基础位])
      .map(位置 => 内置槽(资源.get('背景:' + 位置))?.地点ID)
      .filter(id => /^[A-Za-z0-9_\-\u3400-\u9fff]{1,80}$/.test(id || '')))]
    const ID = 现有地点?.id === 自动地点ID ? 自动地点ID : (目录地点.length === 1 ? 目录地点[0] : 自动地点ID)
    function 写地点(素材, 是基础) {
      let 地点 = 新背景.地点.find(x => x.id === ID || x.名称 === 场景)
      if (地点 && 地点.id !== ID) { 留缺(项, '保留作者已有地点配置'); return }
      const 节点绑定 = 节点绑定们[0]
      const 实景 = 内置槽(素材)
      const 恢复到地点 = 仅地点底图 && 实景?.地点ID === ID && 节点绑定们.length === 1 &&
        Gal可恢复地点背景(节点绑定) && Gal背景代号(节点绑定.素材) === 素材.代号 &&
        (!地点?.默认素材 || Gal背景代号(地点.默认素材) === 素材.代号)
      if (节点绑定 && 节点绑定.地点 !== ID && !恢复到地点) { 留缺(项, '保留作者已有节点背景绑定'); return }
      const 目录规则 = 实景?.规则ID
      const id = 目录规则 !== 'default' && /^[A-Za-z0-9_\-\u3400-\u9fff]{1,80}$/.test(目录规则 || '')
        ? 目录规则 : ('auto-weather-' + 变体)
      const 已有配置 = 是基础 ? 地点?.默认素材 : 地点?.规则?.some(x => x.id === id)
      if (已有配置 && 节点绑定 && !恢复到地点 && !仅地点底图) return
      const 登记时段 = 实景?.时段?.length ? 实景.时段 : 时段
      const 登记天气 = 实景 ? 实景.天气 : 天气
      const 环境 = 实景 ? { 立绘照明: 实景.立绘照明, 暗场: 实景.暗场, 环境标签: 实景.环境标签 } : {}
      const R = 自动背景API.规范配置({ 地点: [{ id: ID, 名称: 场景,
        室内: 实景?.室内, 接受室外天气: 实景?.接受室外天气,
        ...(是基础 ? { 默认素材: 素材.代号, ...环境, 立绘照明: 实景?.地点默认照明 || 环境.立绘照明 } : {
          规则: [{ id, 时段: 登记时段, 天气: 登记天气, 素材: 素材.代号, 季节: 实景?.季节,
            优先级: 实景?.规则优先级, 允许日落补黄昏: 实景?.允许日落补黄昏, ...环境 }]
        }) }] }).地点[0]
      const 规则 = R?.规则?.[0]
      if (是基础 ? !R?.默认素材 : !规则 || (登记时段?.length && !规则.时段.length) || (登记天气?.length && !规则.天气.length)) return
      if (!地点) {
        地点 = { id: ID, 名称: 场景, 规则: [], ...(typeof R.室内 === 'boolean' ? { 室内: R.室内 } : {}) }
        新背景.地点.push(地点)
      }
      if (!已有配置) {
        if (R.接受室外天气 === true && 地点.接受室外天气 !== false) 地点.接受室外天气 = true
        if (是基础) {
          地点.默认素材 = R.默认素材
          for (const 字段 of ['立绘照明', '暗场', '环境标签']) if (R[字段] !== undefined && 地点[字段] === undefined) 地点[字段] = R[字段]
        }
        else { 地点.规则 ||= []; 地点.规则.push(规则) }
      }
      if ((地点.匹配 || 新背景.地点匹配默认) !== '精确匹配') {
        const 旧别名 = 列(地点.别名)
        // 第二个已取证地点称呼匹配到同一个目录底图时，仍给各节点绑定同一地点。
        const 目录同名 = !有变体 && 实景?.地点ID === ID && 场景 !== 地点.名称 ? [场景] : []
        const 新别名 = [...new Set([...目录同名, ...可用别名(项, 场景)])]
          .filter(别 => 别名归属.get(别)?.size === 1 && !旧别名.includes(别))
        if (新别名.length && 旧别名.length < 3) 地点.别名 = [...旧别名, ...新别名.slice(0, 3 - 旧别名.length)]
      }
      if (恢复到地点) Object.assign(节点绑定, { 地点: ID, 素材: null, 来源: '剧情事件' })
      else if (!节点绑定) 新背景.绑定.push({ 节点: 来源.n.id, 地点: ID, 来源: '剧情事件' })
      if (!文(来源.n.场景)) 来源.n.场景 = 场景
      背景改动 = true
      出.已配置.push({ 类别: 是基础 ? '地点底图' : '时段天气背景', 位置: 来源.n.id, 代号: 素材.代号 })
    }
    if (!出.素材需求.some(x => x.背景变体ID === 基础位)) 请求({ 类别: '背景', 节点ID: 来源.n.id, 名称: 场景, 场景,
      背景变体ID: 基础位, 仅登记条件素材: true, ...(仅地点底图 ? { 仅地点底图 } : {}),
      图片要求: { 要求: '绘制「' + 场景 + '」的常态背景。' + 来源.引句, 透明背景: false } }, 素材 => 写地点(素材, true))
    else if (资源.has([ '背景', 基础位 ].join(':'))) 写地点(资源.get([ '背景', 基础位 ].join(':')), true)
    if (有变体) 请求({ 类别: '背景', 节点ID: 来源.n.id, 场景, 名称: 场景 + '·' + [时段, 天气].filter(Boolean).join('·'),
      背景变体ID: 变体, 仅登记条件素材: true,
      图片要求: { 要求: '绘制场景「' + 场景 + '」的时段天气差分。' + 来源.引句, 透明背景: false } }, 素材 => 写地点(素材, false))
  }
  if (背景改动) 出.卡补丁.自动背景 = 自动背景API.规范配置(新背景)

  const 阶段 = structuredClone(卡.关系阶段表现 || { 角色: {} })
  阶段.角色 ||= {}
  let 阶段改动 = false
  function 可以使用关系变量(角色, 名) {
    return !已登记.has(名) || 出.新变量.some(x => x.title === 名) || !!Gal作者关系声明(变量, 名, 角色)
  }
  function 确保关系变量(角色ID, 角色, 名, 初值, 下限, 说明) {
    if (!可以使用关系变量(角色, 名)) return false
    if (!已登记.has(名)) {
      const 前缀 = 名.startsWith('好感度_') ? '好感度_' : '心墙_'
      const v = { id: 'v-auto-' + 稳定号(前缀, 角色ID), title: 名, objectId: '', enabled: true,
        type: 'number', defaultValue: String(初值), min: 下限, max: 100, description: 说明,
        readMode: 'on_demand', order: 列(变量?.variables).length + 出.新变量.length, writers: [], gates: [] }
      声明.set(名, v)
      已登记.add(名)
      出.新变量.push(v)
    }
    return true
  }
  const 人物规范 = 关系API?.人物词条规范
  for (const 人物 of 主要角色.values()) {
    const 角色 = 文(人物.title)
    if (角色 === 阶段.主角?.名 || Object.hasOwn(阶段.角色, 角色)) continue
    const 演法 = 人物规范?.读六档短演法(人物.body)
    if (!演法) continue
    const 好感 = '好感度_' + 角色, 心墙 = '心墙_' + 角色
    const 冲突 = [好感, 心墙].filter(名 => !可以使用关系变量(角色, 名))
    if (冲突.length) {
      留缺(人物, '关系变量「' + 冲突.join('、') + '」无法用于 Gal 结算，请核对变量页中的名称、类型和所在分组')
      continue
    }
    确保关系变量(人物.id, 角色, 好感, 0, -99, '角色关系由已确认的事件与程序结算')
    确保关系变量(人物.id, 角色, 心墙, 100, 0, '程序按心墙计算实际表现')
    const 数据 = 关系API.新角色数据(角色)
    const 解析 = 人物规范.解析人物词条(人物.body, 阶段.日常?.标签库 || 关系API.默认日常().标签库)
    数据.词条ID = 人物.id
    数据.标签 = 解析.标签
    if (数据.标签.length) 数据.标签自动 = false
    数据.性别 = 解析.性别
    for (const 档 of 数据.阶段) 档.行为 = 演法.表[档.名]
    阶段.角色[角色] = 数据
    if (阶段.注入范围 == null) 阶段.注入范围 = { 启用: true, 远程对话: {} }
    阶段改动 = true
  }
  for (const 项 of 列(建议?.关系)) {
    const 来源 = 证据(项)
    const 角色 = 主要角色.get(项.角色ID)?.title
    if (!来源 || !角色 || 角色 === 阶段.主角?.名 || !来源.引句.includes(角色)) continue
    const 拍 = 事件正文API?.解析(来源.e.body)
    if (!文(拍?.结果).includes(来源.引句) && !文(拍?.变量后果).includes(来源.引句)) continue
    const 变化 = [['好感度_', 项.好感变化, 0, -99], ['心墙_', 项.心防变化, 100, 0]]
      .filter(([, 值]) => Number.isSafeInteger(值) && 值 !== 0 && Math.abs(值) <= 100)
    if (!变化.length) continue
    let 已应用关系 = false
    for (const [前缀, 值, 初值, 下限] of 变化) {
      const 名 = 前缀 + 角色
      if (!确保关系变量(项.角色ID, 角色, 名, 初值, 下限, 来源.引句)) {
        留缺(项, '关系变量「' + 名 + '」无法用于 Gal 结算，请核对变量页中的名称、类型和所在分组')
        continue
      }
      已应用关系 = true
      来源.n.关系影响 ||= []
      if (!来源.n.关系影响.some(x => x.变量 === 名)) {
        来源.n.关系影响.push({ 变量: 名, 方向: 值 > 0 ? '+' : '-', 幅度: Math.abs(值) })
        出.已配置.push({ 类别: 前缀 === '心墙_' ? '心防' : '好感', 位置: 来源.n.id, 变量: 名 })
      }
    }
    if (已应用关系 && !Object.hasOwn(阶段.角色, 角色) && 关系API?.新角色数据 &&
        ['好感度_' + 角色, '心墙_' + 角色].every(名 => 可以使用关系变量(角色, 名))) {
      阶段.角色[角色] = 关系API.新角色数据(角色)
      阶段改动 = true
    }
  }
  if (!阶段.日常 && 关系API?.默认日常) {
    const 日常 = 关系API.默认日常()
    const 人物 = new Set(列(出.图.节点).flatMap(n => 列(n.人物).map(p => 文(p?.角色 || p?.名 || p))))
    const 本卡标签 = new Set(Object.entries(阶段.角色)
      .filter(([名, r]) => 人物.has(名) || 人物.has(r?.显示名)).flatMap(([, r]) => 列(r.标签)))
    const 配对 = [...日常.契合, ...日常.冲突].filter(([, , 强度]) => 强度 > 0)
    const 可选 = 日常.标签库.filter(t => 配对.some(([a, b]) =>
      (a === t && 本卡标签.has(b)) || (b === t && 本卡标签.has(a))))
    if (可选.length) {
      阶段.日常 = { ...日常, 启用: true, 主角标签可选: 可选 }
      阶段改动 = true
    }
  }
  if (阶段改动) 出.卡补丁.关系阶段表现 = 阶段

  const 已见条件槽 = new Set()
  for (const 项 of 列(建议?.特殊演出)) {
    if (!['CG', 'BGM'].includes(项?.类别)) continue
    const 来源 = 证据(项)
    if (!来源) continue
    const 条件 = 校条件(项.条件)
    const 角色 = 主要角色.get(项.角色ID)?.title
    const 是目标 = 项.类别 === 'CG' && 项.按目标取证 === true
    if (是目标 ? !角色 || !文(项.证据位) || !来源.引句.includes(项.证据位) ||
      (列(项.条件).length && !条件) : !条件) continue
    const n = 来源.n
    const 原节点 = 列(图.节点).find(x => x.id === n.id)
    if (是目标 ? 列(原节点?.目标).some(x => 列(x.奖励?.CG).length)
      : 列(原节点?.变量触发).some(x => x.动作?.类型 === 项.类别)) continue
    const 时机 = 项.时机 === '收到来信' && 项.类别 === 'BGM' ? '收到来信' : '条件满足后立即一次'
    const 条件键 = (条件 || []).map(x => JSON.stringify(x)).sort()
    const 条件素材槽 = 稳定号(n.id, 来源.e.id, 项.类别, 是目标 ? [项.角色ID, 文(项.证据位)] : 时机,
      条件键, 文(项.媒体) || 文(项.名称))
    if (已见条件槽.has(条件素材槽)) continue
    已见条件槽.add(条件素材槽)
    请求({ 类别: 项.类别, 节点ID: n.id, 名称: 文(项.名称), 媒体: 文(项.媒体), 仅登记条件素材: true, 条件素材槽,
      ...(项.类别 === 'CG' ? { 图片要求: { 要求: 来源.引句, 透明背景: false } } : {}) }, 素材 => {
      if (是目标) {
        const 前置条件 = (条件 || []).map(x => ({ 类型: '变量比较', 变量: x.变量, 比较: ({ '≥': '>=', '≤': '<=' })[x.比较] || x.比较, 值: x.值 }))
        n.目标 ||= []
        n.目标.push({ id: 'auto-cg-' + 条件素材槽,
          角色, 证据位: [项.证据位], 前置条件, 奖励: { CG: [素材.代号] } })
      } else {
        n.变量触发 ||= []
        n.变量触发.push(变量演出API.规整规则({ 条件,
          动作: { 类型: 项.类别, 名称: 素材.名称, 代号:素材.代号 }, 时机, 重复: { 方式: '一次性', 冷却: 0 } }))
      }
      出.已配置.push({ 类别: 项.类别, 位置: n.id, 代号: 素材.代号, 条件素材槽, 方式: 是目标 ? '目标取证' : '变量触发' })
    })
  }
  return 出
}

