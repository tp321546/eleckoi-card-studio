import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { 规范作品标识, 作品标识自卡 } from './lib-work-identity.mjs'
import { 核对人物覆盖 } from './lib-one-click-studio-entities.mjs'
import { 核对Gal关系可达 } from './lib-gal-relationship-reach.mjs'
import { 评估注意力与Token体检 } from './lib-token-budget.mjs'
import { 原文明示首战行动, 原文首战独占名单, 核对首战前置路线, 首战姓名列 } from './lib-one-click-battle-plan.mjs'

const 列 = 值 => Array.isArray(值) ? 值 : []
const 文 = 值 => typeof 值 === 'string' ? 值.trim() : ''
const 名 = 值 => 文(typeof 值 === 'object' ? 值?.名 ?? 值?.名称 ?? 值?.id : 值)
const 指纹 = 字节 => createHash('sha256').update(字节).digest('hex')
const 对象值 = 值 => Array.isArray(值) ? 值 : Object.values(值 ?? {})
const JSON值 = 值 => typeof 值 === 'string' ? JSON.parse(值) : 值
const 号 = 值 => 规范作品标识(值)?.作品id
const 文件信息 = 字节 => ({ SHA256: 指纹(字节), 字节: 字节.length })

const 入口 = {
  任务: '一键制卡 → 原任务进度 → 查看检查报告／继续本任务',
  词条: '人物与世界 → 对应板块 → 添加或核对正式词条',
  图: '剧情与开场 → 剧情导图 → 起点、节点门槛及路线',
  战: '规则与玩法 → 战斗规则 → 我方／敌方、人物战斗档',
  破境: '规则与玩法 → 造世界 → 战斗规则 → 境界阶梯／突破关卡',
  导出: '试玩与交付 → 下载本批玩家 PNG 与可编辑工程',
  素材: '人物与世界 → 对应角色／场景素材 → 保存后导出',
}

/** 传入工作台已有的解包和词条解析器。容器不落盘，条目正文不进入报告。 */
export function 读取交付作者包(字节, { 解包, 读词条 }) {
  const 件 = new Map()
  for (const { 路, 字节: 内容 } of 解包(字节)) {
    if (件.has(路)) throw Error('可编辑工程有重复成员')
    件.set(路, 内容)
  }
  const 读 = 路 => {
    const 内容 = 件.get(路)
    return 内容 ? JSON.parse(内容.toString('utf8')) : undefined
  }
  const 清单 = 读('清单.json')
  if (清单?.format !== 'eleckoi.card-workdata' || 清单.version !== 1 ||
      !Array.isArray(清单.文件) || 清单.文件.length + 1 !== 件.size) throw Error('没有正式可编辑工程清单')
  const 路径 = new Set()
  for (const 行 of 清单.文件) {
    const 路 = 行?.路
    if (!文(路) || 路 === '清单.json' || /[\\:\u0000-\u001f]/u.test(路) ||
        路.split('/').some(x => !x || x === '.' || x === '..') || 路径.has(路.toLowerCase()) ||
        件.get(路)?.length !== 行.字节 || (行.SHA256 && 指纹(件.get(路)) !== 行.SHA256)) {
      throw Error('可编辑工程的成员或清单不一致')
    }
    路径.add(路.toLowerCase())
  }
  const 卡 = 读('vault/card.json'), 配置 = 读('vault/creation.json')
  if (!卡 || !配置) throw Error('可编辑工程缺少卡体或作品配置')
  const 词条 = [...件].filter(([路]) => /^vault\/entries\/.+\.md$/u.test(路))
    .map(([, 内容]) => 读词条(内容.toString('utf8').replace(/^\uFEFF/u, '')).data)
  return { ...文件信息(字节), 快照: {
    卡, 配置, 词条, 工程: 清单.工程, 作品标识: 读('vault/作品标识.json'), 图: 读('vault/storymap.json'),
    变量: 读('vault/variables.json'), 开场: 读('vault/openings.json'),
  } }
}

/** 使用正式的原生 PNG 与清单校验器；前端文件只读取 JSON，绝不执行脚本。 */
export function 读取交付玩家包(字节, { 读原生PNG, 读普通前端图 }) {
  const 卡 = 读原生PNG(字节)
  const 前端们 = 列(卡?.frontends?.projects).filter(x => x.id === 卡.frontends.selectedProjectId)
  if (卡?.frontends?.selectedProjectId && 前端们.length !== 1) throw Error('玩家卡选中的前端不存在或重复')
  const 前端 = 前端们[0]
  const 读 = 路 => {
    const 内容 = 列(前端?.files).find(x => x.path === 路)?.content
    return 内容 ? Buffer.from(内容, 'base64').toString('utf8') : ''
  }
  const Gal图 = 读('assets/graph.json')
  const 事件图 = 读('normal-story-event.js').match(/^window\.__普通事件信号图\s*=\s*(\{[^\r\n]*\});\r?$/mu)
  const 图 = Gal图 ? JSON.parse(Gal图) : 事件图 ? JSON.parse(事件图[1]) : undefined
  return { ...文件信息(字节), 卡, 图, 操作图: 读普通前端图?.(前端) ?? undefined,
    前端: { 选中: 前端?.id, 入口: 列(前端?.files).some(x => x.path === 'index.html') } }
}

function 可达(连线, 起点, 返回 = false) {
  const 出 = new Map(), 已到 = new Set()
  const [从, 到] = 返回 ? ['到', '从'] : ['从', '到']
  for (const 边 of 连线) {
    if (!出.has(边[从])) 出.set(边[从], [])
    出.get(边[从]).push(边[到])
  }
  const 待查 = 起点 ? [起点] : []
  while (待查.length) {
    const 当前 = 待查.pop()
    if (已到.has(当前)) continue
    已到.add(当前)
    待查.push(...(出.get(当前) ?? []))
  }
  return 已到
}

function 登记表(快照) {
  const 条 = 列(快照.词条 ?? 快照.条目).map(x => x?.data ?? x)
  const 索引 = new Map(), 重复 = new Set()
  for (const 项 of 条) {
    if (!文(项?.id)) continue
    if (索引.has(项.id)) 重复.add(项.id)
    else 索引.set(项.id, 项)
  }
  const 引用 = (目标, 类型) => {
    const { id, 名: 标题 } = typeof 目标 === 'string' ? { 名: 目标 } : (目标 ?? {})
    const 命中 = 类型 ? 条.filter(x => 类型.includes(x?.sub)) : 条
    if (id || 索引.has(标题)) return 命中.filter(x => x?.id === (id || 标题))
    return 命中.filter(x => x?.title === 标题)
  }
  return { 条, 索引, 重复, 引用 }
}

const 有关因素 = 节点 => [节点?.门槛, 节点?.战斗?.前置, 节点?.准入]
const 变量名 = 值 => {
  if (Array.isArray(值)) return 值.flatMap(变量名)
  if (!值 || typeof 值 !== 'object') return []
  const 本项 = Array.isArray(值.变量) ? 值.变量.map(文) : [文(值.变量)]
  return [...本项, ...['条件', '条件们', '条件组', '各项', '甲', '乙'].flatMap(k => 变量名(值[k]))].filter(Boolean)
}
const 变量列 = 数据 => Array.isArray(数据) ? 数据 : 列(数据?.variables)
function 核对投影旧事件键(作者图, 玩家图, 玩家声明) {
  const 结果 = []
  const 作者节点 = 列(作者图?.节点)
  const 作者编号 = Object.values(作者图?.事件信号编号表 ?? {})
  const 玩家编号 = Object.values(玩家图?.事件信号编号表 ?? {})
  for (const 节点 of 作者节点) {
    const { id, 标题 } = 节点
    const 编号 = 作者图.事件信号编号表?.[id]
    if (节点.类型 !== '事件' || !文(标题) || !Number.isSafeInteger(编号) || 编号 <= 0 ||
        玩家图?.事件信号编号表?.[id] !== 编号 || 玩家图.事件信号定义?.[id]?.受管邀请 !== true ||
        作者编号.filter(x => x === 编号).length !== 1 || 玩家编号.filter(x => x === 编号).length !== 1 ||
        !Object.hasOwn(玩家图.表白?.项 ?? {}, id) || 作者节点.filter(x => x?.标题 === 标题).length !== 1) continue
    const 原名 = '事件_' + 标题 + '_状态'
    const 投影名 = '事件编号_' + 编号 + '_状态'
    if (玩家图.旧事件状态键?.[指纹(原名)] !== 投影名 || !玩家声明.has(投影名) ||
        !列(玩家图.节点).some(x => x?.id === id && x.状态变量 === 投影名)) continue
    结果.push(原名)
  }
  return 结果
}
function 声明变量(快照, 玩家, 图, 同源) {
  const 设置 = JSON值(玩家?.卡?.variable_config)
  const 原 = 变量列(快照.变量)
  const 已出 = [...变量列(设置), ...列(设置?.versions).flatMap(变量列)]
  const 对象 = [...列(快照.变量?.objects), ...列(设置?.objects), ...列(设置?.versions).flatMap(x => 列(x.objects))]
  const 名称 = new Map(对象.map(x => [x.id, x.title ?? x.name]))
  const 出 = new Set()
  for (const 行 of [...原, ...已出].filter(行 => 行?.enabled !== false)) {
    const 名 = 文(行?.title ?? 行?.name ?? 行?.名)
    if (!名) continue
    出.add(名)
    if (名称.get(行.objectId)) 出.add(名称.get(行.objectId) + '.' + 名)
  }
  for (const 变量 of Object.values(图?.事件完成布尔表 ?? {})) if (typeof 变量 === 'string') 出.add(变量)
  if (同源 && 快照.配置.呈现 === 'galgame') {
    const 活动ID = 文(设置?.active_version_id)
    const 活动版 = 活动ID ? 列(设置?.versions).find(x => x?.id === 活动ID) : 设置
    const 玩家声明 = new Set(变量列(活动版).filter(行 => 行 && 行.enabled !== false && !行.objectId && !行.object_id)
      .map(行 => 文(行.title ?? 行.name ?? 行.名)))
    for (const 原名 of 核对投影旧事件键(图, 玩家?.图, 玩家声明)) 出.add(原名)
  }
  return 出
}

function 检查登记(快照, 要求, 收) {
  const 表 = 登记表(快照)
  const 数量 = {}
  for (const 行 of 表.索引.values()) {
    if (文(行.sub)) 数量[行.sub] = (数量[行.sub] ?? 0) + 1
  }
  const 实有人 = (数量.person_main ?? 0) + (数量.person_minor ?? 0)
  const 缺 = 列(要求.登记).flatMap(项 => {
    if (项.人物覆盖) {
      const { 报告 } = 核对人物覆盖({ 设置: 项.人物覆盖, 原文依据: 项.原文依据, 已绑定: 项.已绑定, 词条: 表.条 })
      const 结 = 报告.原文明细
      const 文本说明 = 结?.原文含明细 ? `已存原文人物设定文字 ${结.已存文字明细}／${结.原文含明细} 人（纯文字设定，不代造独立人物战斗档、三档好感与导图在场等程序绑定）。` : ''
      收('人物覆盖', 报告.完成 ? '通过' : '阻断', 报告.完成 ? '当前作者工程已达到确认的人物覆盖。' + 文本说明 :
        '当前作者工程仍有人物覆盖缺口。' + 报告.缺项.join('；') + '。' + 文本说明 + '可在原任务按证据补缺。', 入口.词条, 报告)
      return []
    }
    const 类型 = 列(项.类型)
    if (项.id || 项.名) return 表.引用(项, 类型.length ? 类型 : undefined).length === 1 ? [] :
      [项.id || 项.名]
    if (!Number.isSafeInteger(项.至少) || 项.至少 < 1 || !类型.length) return ['无效的作者登记要求']
    return 类型.reduce((和, 名) => 和 + (数量[名] ?? 0), 0) >= 项.至少 ? [] :
      [类型.join('/') + ' 至少 ' + 项.至少]
  })
  const 无ID = 表.条.filter(x => !文(x?.id)).length
  收('词条登记', 表.重复.size || 缺.length || 无ID ? '阻断' : '通过',
    '统计正式词条身份。只按已确认的作品要求核登记，草稿和正文提及不计。', 入口.词条,
    { 数量, 人物: 实有人, 重复ID: [...表.重复], 无ID, 缺少或不唯一: 缺 })
  return 表
}

function 检查导图(快照, 范围, 变量, 收) {
  const { 要求, 规则 } = 范围
  const 图 = 快照.图 ?? {}
  const 节点 = 列(图.节点), 连线 = 列(图.连线)
  const 模式 = 快照.配置?.呈现
  const 开放 = 要求.开放路线 || null
  const 桥 = 图.普通剧情桥?.启用 === true
  const 启用 = 模式 === 'galgame' || 桥 || !!开放
  const 节点表 = new Map(节点.filter(n => 文(n?.id)).map(n => [n.id, n]))
  const 出 = { 图, 节点, 连线, 节点表, 启用, 桥, 到: new Set() }
  if (!启用) {
    收('剧情路线', '不适用', '本卡没有启用玩家导图，也没有作者批准的开放路线要求。', 入口.图)
    return 出
  }
  const 边ID = new Set()
  const 异常边 = 连线.filter(e => {
    if (!文(e?.id) || 边ID.has(e.id) || !节点表.has(e.从) || !节点表.has(e.到)) return true
    边ID.add(e.id)
    return false
  })
  const 选择线 = 连线.filter(e => !异常边.includes(e) && (模式 === 'galgame' || !!文(e.选项)))
  const 起点 = 节点表.has(图.起点) ? 图.起点 : undefined
  出.到 = 可达(选择线, 起点)
  const 事件ID = new Set(列(快照.词条).filter(项 => 项?.board === 'event' && 文(项.id)).map(项 => 项.id))
  const 选项入边 = new Set(选择线.map(边 => 边.到))
  const 独立事件 = [], 未连路线 = []
  for (const 节 of 节点表.values()) {
    if (出.到.has(节.id)) continue
    const 行 = { 节点ID:节.id, 标题:文(节.标题), 有选项入边:选项入边.has(节.id) }
    if (节.设定库独立事件 === true && 列(节.关联词条).some(id => 事件ID.has(id))) 独立事件.push(行)
    else 未连路线.push(行)
  }
  const 缺目的地 = 列(开放?.目的地).filter(id => !出.到.has(id))
  const 缺场景 = 列(开放?.目的场景).filter(名 => !节点.some(n => n.场景 === 名 && 出.到.has(n.id)))
  const 无回程 = 列(开放?.回程).filter(x =>
    !出.到.has(x.从) || !节点表.has(x.到) || !可达(选择线, x.到, true).has(x.从))
  const 拓扑缺回程 = 开放?.同起点往返 === true && 起点
    ? [...new Set(列(开放.目的地))].filter(id => !可达(选择线, 起点, true).has(id)) : []
  const 验桥 = 模式 === 'normal' ? (桥 ? 规则?.校验普通图 : null) : 规则?.校验Gal图
  let 程序图
  let 校验错误
  if (验桥) {
    try { 程序图 = 验桥(图) }
    catch (错) { 校验错误 = 错.message }
  }
  const 停 = !起点 || 节点表.size !== 节点.length || 异常边.length || 校验错误 ||
    模式 === 'normal' && !桥 || 开放 && (!选择线.length || 缺目的地.length || 缺场景.length || 无回程.length || 拓扑缺回程.length)
  const 路线摘要 = `本图有 ${选择线.length} 条有效${模式 === 'galgame' ? '连线' : '选项连线'}，从当前起点可连到 ${出.到.size}/${节点.length} 个节点，门槛与实际触发另验。` +
    (独立事件.length ? `另有 ${独立事件.length} 个节点标记为已登记的设定库独立事件，请按事件入口核对触发。` : '') +
    (未连路线.length ? `其余 ${未连路线.length} 个节点未连到当前起点，其中 ${未连路线.filter(项 => !项.有选项入边).length} 个没有选项入边，请按本作用途核对。` : '')
  收('剧情路线', 停 ? '阻断' : !验桥 ? '待核对' : '通过',
    (停 ? '请补齐与原文相符的起点、实际选项及指定回程，并保存当前模式使用的导图。' : '') + 路线摘要, 入口.图,
    { 起点, 节点: 节点.length, 边: 连线.length, 选项: 选择线.length, 从起点拓扑可达: 出.到.size,
      独立事件, 未连路线, 无效边: 异常边.map(x => x?.id), 缺目的地, 缺场景, 无回程, 拓扑缺回程, 校验错误 })
  出.程序图 = 程序图
  const 引用 = [...节点.flatMap(n => 有关因素(n).flatMap(变量名)),
    ...连线.flatMap(e => [e?.条件, e?.条件们].flatMap(变量名))]
  const 缺声明 = [...new Set(引用)].filter(key => !变量.has(key))
  const 门槛 = 列(要求.关键门槛).flatMap(门 => {
    const 目标 = 门?.节点 ? 节点表.get(门.节点) : 连线.find(x => x?.id === 门?.边)
    if (!目标) return [门?.节点 ?? 门?.边 ?? '缺少稳定ID']
    const 条件 = 门.节点 ? 有关因素(目标) : [目标.条件们, 目标.条件]
    const 正规 = 条件.flat(Infinity).filter(x => x && x.类型 !== '无')
    if (!文(门.变量)) return 正规.length ? [] : [目标.id]
    const 三项 = 正规.some(x => x.变量 === 门.变量 && (!Object.hasOwn(门, '值') || Object.is(x.值, 门.值)) &&
      (!门.比较 || (x.比较 === '==' ? '=' : x.比较) === (门.比较 === '==' ? '=' : 门.比较)))
    return 三项 ? [] : [目标.id]
  })
  收('关键门槛', 缺声明.length || 门槛.length ? '阻断' : !引用.length && !列(要求.关键门槛).length ? '不适用' : '通过',
    '核计划指定的正式判据及变量声明。目标存在或文字提及不代表门槛已挂接。', 入口.图,
    { 无声明变量: 缺声明, 未满足的正式绑定: 门槛 })
  if (选择线.length) 收('开场与回程实测', '待实测', '进入当前开场，点击起点合法选项，完成门槛、返回并重开同档核节点与结算。', 入口.图)
  return 出
}

function 检查战斗(快照, 范围, 图, 表, 收) {
  const 玩 = 快照.配置?.玩法
  if (玩 === 'none') {
    const 明确 = 范围.要求.首战 || 列(范围.要求.人物档).length
    收('首战与阵容', 明确 ? '阻断' : '不适用',
      明确 ? '当前作品配置为纯叙事，无法执行作者要求的首战或人物战斗档。先在作品配置核对玩法。' :
        '本卡采用纯叙事玩法，无战斗阵容及开战入口。', 明确 ? '规则与玩法 → 作品配置' : 入口.战)
    return
  }
  const 战 = 快照.卡?.战斗模组 ?? {}
  const 要求 = 范围.要求.首战
  const 档 = 列(战.人物战斗档), 档ID = new Set(档.map(x => x?.词条ID).filter(Boolean))
  const 给定 = 范围.规则?.战斗包
  const 敌 = 列(战.敌方队).length ? 列(战.敌方队) : 列(战.敌)
  const 我方 = 列(战.队伍)
  const 候 = 图.节点.filter(n => n?.战斗?.启用 === true)
  const 明示入口 = 要求?.选项 ? 图.连线.filter(边 => 边.选项 === 要求.选项 && 图.到.has(边.从) &&
    核对首战前置路线(要求, 边.从, 图.连线) &&
    (!要求.前置行动 || 文(图.节点表.get(边.从)?.进行时).includes(要求.前置行动))) : []
  const 首 = 要求?.节点 ? 图.节点表.get(要求.节点) : 要求?.场景 ?
    候.find(n => n.场景 === 要求.场景 && 图.到.has(n.id)) : 要求?.选项 ?
      明示入口.length === 1 ? 图.节点表.get(明示入口[0].到) : undefined : 候.length === 1 ? 候[0] : undefined
  const 首战敌方 = 列(首?.战斗?.敌队).length ? 列(首.战斗.敌队) : 列(首?.战斗?.敌人)
  const 以名 = 项 => 名(项) || 文(项?.物种)
  const 显名 = 项 => 项?.人物档ID ? 以名(档.find(x => x.词条ID === 项.人物档ID)) : 以名(项)
  const 我名 = 我方.map(显名), 敌名 = (首战敌方.length ? 首战敌方 : 敌).map(显名)
  const 队伍有对手替代 = 玩 === 'pokemon' &&
    [战.训练家档案, 战.程序遭遇].some(x => 对象值(x).some(y => y && y.开 !== false && y.启用 !== false))
  const 可空队 = 玩 === 'pokemon' && !!(战.空队开局 || 战.宝可梦开场)
  const 串组 = [...我方, ...敌, ...首战敌方]
  const 冲突 = 我名.filter(x => x && 敌名.includes(x))
  const 登记姓名 = 姓名 => {
    const 角色 = 表.条.filter(x => x?.board === 'entity' && (x.sub === 'creature' || /^person(?:_|$)/u.test(x.sub)))
    const 标题 = 项 => 文(项.title).replace(/^人物[·：:]/u, '')
    const 碰到 = 角色.filter(x => 标题(x) === 姓名 || 列(x.aliases).includes(姓名))
    return 碰到.length === 1 ? 标题(碰到[0]) : 姓名
  }
  const 要求我方 = 列(要求?.我方).map(登记姓名), 要求敌方 = 列(要求?.敌方).map(登记姓名)
  const 漏我 = 要求我方.filter(n => !我名.includes(n))
  const 漏敌 = 要求敌方.filter(n => !敌名.includes(n))
  const 未授权阵容 = [
    ...(要求?.逐方核完整名单?.我方 ? 我名.filter(n => !要求我方.includes(n)) : []),
    ...(要求?.逐方核完整名单?.敌方 ? 敌名.filter(n => !要求敌方.includes(n)) : []),
  ]
  const 错列旁观 = 列(要求?.旁观).filter(n => 我名.includes(n) || 敌名.includes(n))
  const 缺阵容招式 = 列(要求?.招式).filter(项 => {
    const 行 = 串组.find(x => 显名(x) === 项.人物 && typeof x === 'object')
    const 挂接 = 行?.人物档ID ? 档.find(x => x.词条ID === 行.人物档ID) : undefined
    return !列(行?.招式 ?? 挂接?.招式).map(名).includes(项.名)
  })
  const 坏引用 = 串组.filter(x => x?.人物档ID && !档ID.has(x.人物档ID)).map(x => x.人物档ID)
  const 坏档 = 档.filter(x => {
    const 条 = 表.索引.get(x?.词条ID)
    return !条 || !['person_main', 'person_minor'].includes(条.sub) || 表.重复.has(x.词条ID) ||
      档.filter(y => y?.词条ID === x?.词条ID).length !== 1
  }).map(x => x?.词条ID ?? '无稳定ID')
  const 缺目标 = 列(范围.要求.人物档).filter(x => {
    const 命中 = 表.引用(x, ['person_main','person_minor'])
    return 命中.length !== 1 || !档ID.has(命中[0].id)
  })
  const 首战路断 = !!(要求?.节点 || 要求?.场景 || 要求?.选项) && (!首 || !首.战斗?.启用 || !图.到.has(首.id) ||
    !!要求.选项 && (明示入口.length !== 1 || 明示入口[0].到 !== 首.id))
  const 无战斗路线 = 要求?.导图入口 === true && !候.some(n => 图.到.has(n.id))
  const 战果变量 = 首?.战斗?.结果变量
  const 实际终局 = !战果变量 ? [] : [...new Set(图.连线.filter(边 => 边.从 === 首.id && 边.到 !== 首.id &&
    文(边.选项) && 图.节点表.has(边.到)).flatMap(边 => 列(边.条件们).filter(判 =>
      判.变量 === 战果变量 && ['=', '=='].includes(判.比较)).map(判 => 判.值)))].filter(值 => 值 != null)
  const 核对终局 = 列(要求?.终局出口)
  const 缺终局路线 = 核对终局.filter(结果 => !实际终局.includes(结果))
  const 缺对阵 = !我名.some(Boolean) && !可空队 || !敌名.some(Boolean) && !队伍有对手替代
  const 已禁 = 战.启用 === false
  const 模式误 = 战.模式 && ({ 修仙:'cultivation', 通用:'generic', 宝可梦:'pokemon' }[战.模式] ?? 战.模式) !== 玩
  const 坏战 = 首战路断 || 无战斗路线 || 缺对阵 || 已禁 || 模式误 || 冲突.length || 漏我.length || 漏敌.length ||
    未授权阵容.length || 错列旁观.length || 缺阵容招式.length || 缺终局路线.length || 坏引用.length
  const 出口说明 = 首 ? (实际终局.length ? `已保存战果出口：${实际终局.join('、')}。` : '未读到有明确战果条件的出口。') +
    (核对终局.length ? `按作者要求核对：${核对终局.join('、')}。` + (缺终局路线.length ? `缺少：${缺终局路线.join('、')}。` : '') :
      '此任务未指定逐项出口检查范围。') : ''
  收('首战与阵容', 坏战 ? '阻断' : '通过',
    (坏战 ? '请核对开战入口、获准的敌我及要求的战果出口。' :
      '已读取程序阵容或正式开局／遭遇登记。实机从实际介绍或路线进入。') + 出口说明, 入口.战,
    { 我方: 我名, 敌方: 敌名, 首战节点: 首?.id, 首战路断, 无战斗路线, 缺对阵, 已禁, 模式误: !!模式误,
      敌我重复: 冲突, 漏我, 漏敌, 未授权阵容, 错列旁观, 缺阵容招式, 实际终局, 核对终局, 缺终局路线, 不存在的人物档: 坏引用 })
  const 世 = 战.世界?.定义 ?? {}
  const 招 = new Set([...列(世.技能们), ...列(战.招式表?.表), ...列(给定?.招式)].map(名).filter(Boolean))
  const 功 = new Set([...对象值(战.功法书?.表 ?? 战.功法书?.功法们 ?? 战.功法书), ...列(给定?.功法)].map(名).filter(Boolean))
  const 装 = new Set([...列(战.物品绑定?.表).filter(x => x.启用 !== false).map(x => typeof x.词条 === 'string' ?
    x.词条 : x.词条?.id ?? 名(x)), ...列(给定?.装备).map(名)].filter(Boolean))
  const 检引用 = (主体, 字段, 已登) => 列(主体?.[字段]).map(名).filter(x => x && !已登.has(x))
  const 单位引用 = 玩 === 'pokemon' ? [] : [...档, ...我方, ...敌].flatMap(项 => {
    const 招式 = 检引用(项, '招式', 招), 功法 = 检引用(项, '功法', 功), 装备 = 检引用(项, '装备', 装)
    return 招式.length || 功法.length || 装备.length ? [{ 人物: 以名(项), 招式, 功法, 装备 }] : []
  })
  const 未能解包 = 单位引用.length && !给定
  const 严格 = 列(范围.要求.登记战斗引用).filter(项 => !({ 招式:招, 功法:功, 装备:装 }[项.类型]?.has(项.名)))
  const 档结论 = 坏档.length || 缺目标.length || 严格.length ? '阻断' :
    !档.length && !单位引用.length && !列(范围.要求.人物档).length ? '不适用' :
      单位引用.length ? 未能解包 ? '待核对' : '阻断' : '通过'
  const 人物档目标数 = 列(范围.要求.人物档).length
  const 直接我方 = 我方.filter(项 => !项?.人物档ID && 显名(项)).length
  const 直接敌方 = (首战敌方.length ? 首战敌方 : 敌).filter(项 => !项?.人物档ID && 显名(项)).length
  const 档摘要 = `独立人物战斗档 ${档.length} 个，本任务指定核对 ${人物档目标数} 个。` +
    (直接我方 || 直接敌方 ? `正式阵容直接登记我方 ${直接我方} 个、敌方 ${直接敌方} 个，另见「首战与阵容」。` : '')
  收('人物战斗档和引用', 档结论, 档摘要 +
    (未能解包 ? '有引用未从已保存配置核到，请再核当前规则包的正式清单。' : ''), 入口.战,
    { 人物档: 档.length, 人物档目标数, 直接我方, 直接敌方, 无效档: 坏档, 缺目标, 未核引用: 单位引用, 必须登记而未找到: 严格 })
  收('战斗实际结算', '待实测', '从玩家正式入口开战，核实际敌我、旁观、可用动作与费用，并核结算与同档重开。', 入口.战)
}

function 检查化凡(快照, 范围, 图, 收) {
  const 要求 = 范围.要求.化凡
  const 世 = 快照.卡?.战斗模组?.世界?.定义
  const 关表 = 世?.战斗规则?.关卡
  const 段 = 列(世?.成长?.段们)
  const 配置 = 列(关表?.关卡们)
  const 凡关 = 配置.filter(x => x.试炼?.化凡 && x.开 === true)
  if (要求 && 快照.配置?.玩法 !== 'cultivation') {
    收('化凡配置', '阻断', '现行玩法不加载修仙破境，无法执行作者要求的化凡。请先核对作品玩法。', '规则与玩法 → 作品配置')
    return
  }
  if (快照.配置?.玩法 !== 'cultivation' || (!要求 && !凡关.length)) {
    收('化凡配置', '不适用', 快照.配置?.玩法 === 'cultivation' ?
      '本作采用修仙玩法，当前没有已启用的化凡关卡，任务也未确认化凡目标。' : '本作当前玩法无修仙化凡关卡。', 入口.破境)
    return
  }
  const 规则 = 范围.规则?.进阶
  const 规整 = 规则?.规范?.(关表, 段)
  const 所查 = 要求 ? [凡关.find(x => 名(段[x.到]) === 要求.目标境界)].filter(Boolean) : 凡关
  const 属性 = new Set(列(世?.属性们).map(名))
  const 格式未能复核 = !规则?.规范 || !列(规则.化凡封禁项).length
  const 异常 = 所查.flatMap(关 => {
    const 问题 = []
    const { 试炼:试 } = 关
    const 凡 = 试.化凡
    const 当前 = 规整?.关卡们?.find(x => x.从 === 关.从 && x.到 === 关.到)
    if (!['事件','事件后雷劫'].includes(关.路径) || !文(试.id) || !文(试.名) ||
        !文(试.做什么) || !文(试.收尾) || 试.需正式尝试 !== true ||
        配置.filter(x => x.开 && x.试炼?.id === 试.id).length !== 1) 问题.push('正式前置试炼未配置、完成条件不全或身份重复')
    if (关.到 !== 关.从 + 1 || !段[关.到] || !段[关.从]) 问题.push('缺少相邻的前序与目标境界')
    if (当前?.配置错误 || (规整 && !当前?.试炼?.化凡)) 问题.push(当前?.配置错误 || '规则未读回当前化凡')
    if (!Number.isSafeInteger(凡.有效回合) || 凡.有效回合 < 1 || 凡.有效回合 > 30 ||
        !Array.isArray(凡.封禁) || new Set(凡.封禁).size !== 凡.封禁.length ||
        (!格式未能复核 && 凡.封禁.some(x => !规则.化凡封禁项.includes(x)))) 问题.push('有效回合数或封禁类别无效')
    if (试.失败节点 && !图.到.has(试.失败节点)) 问题.push('失败返回节点从开场没有路线')
    if (关.路径 === '事件后雷劫' && 关.雷劫?.开 !== true) 问题.push('事件后雷劫缺少正式雷劫配置')
    const 收益 = 列(试.选们)
    for (const 项 of 收益) {
      if (!文(项?.名) || !项.属性 || !Object.keys(项.属性).length ||
          Object.entries(项.属性).some(([键, 值]) => !属性.has(键) || !Number.isSafeInteger(值) || 值 < 1 || 值 > 99999)) {
        问题.push('实际晋升收益缺少已登记属性或合法点数')
      }
    }
    const 路线 = 要求?.地点节点 ? 图.节点表.get(要求.地点节点) :
      要求?.地点 ? 图.节点.find(n => n.场景 === 要求.地点 && 图.到.has(n.id)) : undefined
    if ((要求?.地点节点 || 要求?.地点) && (!路线 || !图.到.has(路线.id))) 问题.push('指定凡人生活地点从开场不可达')
    if (要求?.试炼名 && 试.名 !== 要求.试炼名) 问题.push('正式试炼名与作者确稿不一致')
    if (要求?.地点 && 路线 && 路线.场景 !== 要求.地点) 问题.push('指定节点不是作者确认的生活地点')
    if (要求?.前序境界 && 名(段[关.从]) !== 要求.前序境界) 问题.push('前置境界与作者确稿不一致')
    if (要求?.路径 && 关.路径 !== 要求.路径) 问题.push('破境路径与作者确稿不一致')
    if (要求?.回合 && 凡.有效回合 !== 要求.回合) 问题.push('有效回合数与作者确稿不一致')
    if (要求?.感悟 && 凡.感悟 !== 要求.感悟) 问题.push('未正式登记作者确认的感悟')
    if (要求?.收益 && !收益.some(x => Object.entries(要求.收益).every(([k,v]) => x.属性?.[k] === v))) {
      问题.push('未正式绑定作者确认的晋升属性收益')
    }
    return 问题.map(理由 => ({ 关卡: 试.id, 理由 }))
  })
  if (!所查.length) 异常.push({ 理由: '当前活动世界没有启用作者确认的目标化凡关卡' })
  收('化凡配置', 异常.length ? '阻断' : 格式未能复核 ? '待核对' : '通过',
    '检查当前正式关卡和所指地点、正式试炼、回合和收益字段。真实轮次、禁用、雷劫与重复领奖另验。', 入口.破境,
    { 世界: 世?.id, 已核关卡: 所查.map(关 => ({ 试炼: 关.试炼.id, 目标境界: 名(段[关.到]),
      回合: 关.试炼.化凡.有效回合 })), 异常 })
  收('化凡与晋升实测', '待实测',
    '用合法圆满旧档进入试炼，核只在正式生活回执时加轮次、撤销或读档不加、正式结束后解禁，必要时待雷劫获胜再确认一次收益。', 入口.破境)
}

function ID图(图) {
  return {
    起点: 图?.起点 ?? '',
    节点: 列(图?.节点).map(x => x.id).sort(),
    连线: 列(图?.连线).map(x => JSON.stringify([x.id,x.从,x.到])).sort(),
  }
}

function 普通玩家判据(图) {
  const 字段 = (列值, 键们) => 列(列值).map(x =>
    Object.fromEntries(键们.map(k => [k, x[k] ?? null]))).sort((a,b) => a.id.localeCompare(b.id))
  return { 读路径: 图?.条件读路径 ?? [],
    节点: 字段(图.节点, ['id','场景','门槛','战斗']),
    连线: 字段(图.连线, ['id','条件','布尔赋值']) }
}

function 检查成品(快照, 任务, 实物, 图, 范围, 收) {
  const 作者 = 实物.作者, 玩家 = 实物.玩家
  const 期望号 = 号(快照.作品标识 ?? 作品标识自卡(快照.卡))
  const 文件 = 列(任务?.文件)
  const 读取格式 = (件, 名称, 后缀) => {
    if (件?.错误) return 件.错误
    if (!件) return '未取得本批正式' + 名称
    const 匹配 = 文件.filter(x => 文(x.文件).toLowerCase().endsWith(后缀))
    if (任务 && (匹配.length !== 1 || 件.SHA256 !== 匹配[0].SHA256?.toLowerCase() || 件.字节 !== 匹配[0].字节)) {
      return '所读成品与该批登记的大小或 SHA256 不一致'
    }
    return ''
  }
  const 作者误 = 读取格式(作者, '可编辑工程 ZIP', '.zip'), 玩家误 = 读取格式(玩家, '玩家卡 PNG', '.png')
  if (作者误 || 玩家误) {
    收('双件一致', '阻断', '候选交付需要同一批作者包与可导入的玩家卡。请回到原任务完成正式双导。', 入口.导出,
      { 作者ZIP: 作者误 || '清单与指纹读回通过', 玩家PNG: 玩家误 || '原生容器与指纹读回通过' })
    return
  }
  const 问题 = []
  const 作者号 = 号(作者.快照?.作品标识), 玩家号 = 号(作品标识自卡(玩家.卡))
  if (!期望号 || 期望号 !== 作者号 || 作者号 !== 玩家号) 问题.push('当前作品、作者包与玩家卡的作品身份不一致')
  if (任务 && (!任务.导出批次 || !任务.导出源版本 || 快照.源版本 && 任务.导出源版本 !== 快照.源版本)) {
    问题.push('缺少本批源版本或现工程已改动，请重新导出并核本批文件')
  }
  if (玩家.前端?.选中 && !玩家.前端.入口) 问题.push('玩家卡所选择的前端没有入口页面')
  if (图.启用) {
    const 原图 = 图.程序图 ?? 图.图
    const 玩家图 = 图.桥 ? 玩家.操作图 ?? 玩家.图 : 玩家.图
    if (!玩家图 || !isDeepStrictEqual(ID图(原图), ID图(玩家图))) 问题.push('玩家实际图与作者导出图的起点、节点或路线不同')
    if (图.桥 && 图.程序图 && 玩家.操作图 &&
        !isDeepStrictEqual(普通玩家判据(图.程序图), 普通玩家判据(玩家.操作图))) {
      问题.push('正式玩家路线的门槛、状态写入或战斗入口与作者配置不同')
    } else if (图.桥 && (!图.程序图 || !玩家.操作图)) {
      收('正式路线规则投影', '待核对', '还需读取玩家实际操作图与作者正规编译图，才能核对门槛和正式结果字段。', 入口.图)
    }
  }
  const 比战 = ['generic', 'cultivation', 'pokemon'].includes(快照.配置?.玩法)
  if (比战) {
    const 源 = 作者.快照?.卡?.战斗模组, 出 = 玩家.卡?.战斗模组
    if (!源 || !出 || 源.模式 !== 出.模式 || 源.包 !== 出.包 || 源.世界?.定义?.id !== 出.世界?.定义?.id) {
      问题.push('导出玩家卡没有沿用作者选择的战斗规则与活动世界')
    }
    if (源 && 出) {
      const 组 = ['队伍','敌','敌方队']
      for (const 键 of 组) {
        try {
          const 行 = 列(源[键])
          const 展开 = 范围.规则?.展开编组
          if (!展开 && 行.some(x => x?.人物档ID)) {
            收('玩家战斗阵容投影', '待核对', '需要当前规则的正式人物档展开器才能比对有效阵容。', 入口.战)
            break
          }
          const 投影 = 展开 ? 展开(源, 行) : 行
          const 单位 = 范围.规则?.投影玩家战斗单位组?.(投影, 快照.配置.玩法) ?? 投影
          if (!isDeepStrictEqual(JSON.parse(JSON.stringify(单位)), 列(出[键]))) 问题.push('当前玩家阵容与作者投影不一致：' + 键)
        } catch {
          问题.push('作者阵容引用的人物档无法合法展开：' + 键)
        }
      }
    }
    const 受管 = ['物品绑定','招式表','功法书','商人','轮回']
    if (快照.配置.玩法 === 'cultivation') 受管.push('世界','配方们','修仙学招')
    const 字段 = 受管.filter(k => 源?.[k] !== undefined && !isDeepStrictEqual(源[k], 出?.[k]))
    if (字段.length) 问题.push('以下应公开的正式战斗字段未原样读回：' + 字段.join('、'))
  }
  if (任务 && 快照.源版本 === undefined && 范围.权限 === '作者任务') {
    收('与现稿版本沿用', '待核对', '报告没有当前工程的正式交付指纹，请同步读取指纹再确定已导出最新稿。', 入口.导出)
  }
  收('双件一致', 问题.length ? '阻断' : '通过',
    问题.length ? '保留原件，从原任务更新正式双导后再核。' :
      '已读回两种实际容器、稳定身份和本玩法的正式数据；宿主导入与作者恢复仍需实测。', 入口.导出,
    { 作品ID: 作者号, 批次: 任务?.导出批次, 作者ZIP: 作者.SHA256, 玩家PNG: 玩家.SHA256, 问题 })
  收('原生导入与作者恢复', '待实测', '在隔离工作台从此作者 ZIP 正常新建恢复并再出玩家 PNG，原生导入同一玩家卡并重开同档。', 入口.导出)
}

export function 一键首战报告范围(任务) {
  const 战斗现 = 任务.交付检查?.战斗
  const 原首战依据 = (任务.设计依据 || []).filter(x => x.项目 === '首战阵营')
  const 有原图流程 = !!任务.交付检查?.路径
  const 原文 = String(任务.故事 ?? '')
  const 明示行动 = 有原图流程 && 原文明示首战行动(原文)
  const 首战原段 = 明示行动 ? 原文.split(/\r?\n[ \t]*\r?\n/u).find(段 => 段.includes(明示行动.场景段)) ?? '' : ''
  const 阵营声明 = 首战原段.split(/[。！？；;\r\n]+/u).map(句 => 原文首战独占名单(句.trim())).filter(Boolean)
  const 原文阵营 = 方 => {
    const 命中 = 阵营声明.filter(项 => 项.方 === 方)
    return 命中.length === 1 ? 首战姓名列(命中[0].名们) ?? [] : []
  }
  const 表单我方 = 首战姓名列(任务.首战确认?.玩家) ?? []
  const 表单敌方 = 首战姓名列(任务.首战确认?.对手) ?? []
  const 原文我方 = 原文阵营('队伍'), 原文敌方 = 原文阵营('敌')
  const 我方 = 原文我方.length ? 原文我方 : 表单我方.length ? 表单我方 :
    原首战依据.filter(x => x.阵营 === '队伍').flatMap(x => x.人物 || [])
  const 敌方 = 原文敌方.length ? 原文敌方 : 表单敌方.length ? 表单敌方 :
    原首战依据.filter(x => x.阵营 === '敌').flatMap(x => x.人物 || [])
  // 只沿有原文首战选择的任务使用先前核准的节点身份，出口要求直接来自原文，不能取当前图上的出口。
  const 已核节点 = 任务.交付检查?.路径?.开放路线?.首战已绑定
  const 首战节点 = 明示行动 && 已核节点?.length === 1 ? 已核节点[0].节点ID : undefined
  const 原文要求独立结果 = 首战原段.split(/[。！？；;\r\n]+/u).some(句 =>
    /(?:保留各自|记录各自|分别保留|分别记录|分别设置)(?:的)?(?:结果|出口|去向)/u.test(句) &&
    !/(?:不必|无需|不用|不用再|不再|不)(?:保留|记录|分别)/u.test(句))
  const 终局出口 = 原文要求独立结果 ? [
    ['胜', /胜利|完胜|击败|获胜/u], ['败', /败北|落败|战败/u], ['退', /撤退|撤离/u],
  ].filter(([, 术语]) => 术语.test(首战原段)).map(([结论]) => 结论) : []
  if (!我方.length && !敌方.length && !明示行动) return undefined
  return { 导图入口:有原图流程,
    我方, 敌方, 逐方核完整名单:{ 我方:!!原文我方.length, 敌方:!!原文敌方.length },
    ...(明示行动 ? { 选项:明示行动.行动, 前置行动:明示行动.前置行动 } : {}),
    ...(首战节点 ? { 节点:首战节点 } : {}),
    ...(终局出口.length ? { 终局出口 } : {}),
    ...(战斗现?.已确认首战?.招式 ? { 招式:战斗现.已确认首战.招式 } : {}),
  }
}

/** 只读。任务、范围和路径授权由调用方在现有工作台访问检查之后提供。 */
export function 生成交付检查报告({ 快照, 任务, 范围, 实物 = {} } = {}) {
  const 检查项 = []
  const 收 = (编号, 结论, 理由, 入口, 依据) => 检查项.push({ 编号, 结论, 理由, 入口, ...(依据 ? { 依据 } : {}) })
  const 权限 = 范围?.权限
  const 汇总 = () => ({ 格式: 'eleckoi.delivery-report/v1',
    静态结论: 检查项.some(x => x.结论 === '阻断') ? '阻断' :
      检查项.some(x => x.结论 === '待核对') ? '待核对' : '通过',
    实机结论: '待实测', 检查项 })
  if (!['作者任务','发布实物'].includes(权限) || 权限 === '作者任务' && (!任务?.id || 范围.任务ID !== 任务.id)) {
    收('授权范围', '阻断', '报告仅为已授权的原一键任务或明确传入的发布实物生成。请从本机原任务打开。', 入口.任务)
    return 汇总()
  }
  const 数据 = 快照 ?? 实物.作者?.快照
  if (!数据) {
    收('作者快照', '阻断', '尚未读到原任务的正式作者工程或可编辑 ZIP。', 入口.任务,
      实物.作者?.错误 ? { 容器错误: 实物.作者.错误 } : undefined)
    return 汇总()
  }
  const 作品 = 号(数据.作品标识 ?? 作品标识自卡(数据.卡))
  const 任务号 = 任务 && 号(任务.id)
  const 现工程 = 文(数据.工程) && basename(数据.工程)
  const 目标 = 文(任务?.工程)
  const 来源 = 文(任务?.来源工程) && basename(任务.来源工程)
  const 身份异常 = !作品 || 任务 && (!任务号 || 作品 !== 任务号 || !目标 ||
    现工程 && 现工程 !== 目标 || 来源 === 目标)
  收('作品身份', 身份异常 ? '阻断' : 任务 && (!来源 || !现工程) ? '待核对' : '通过',
    身份异常 ? '当前作者工程与原一键任务不是同一作品，或任务目标与来源为同一工程。请打开原任务新建的工程。' :
      '稳定作品 ID 已读回。续作须沿原任务查，不能用名称相似的作品或对话替代。', 入口.任务,
    { 作品ID: 作品, 任务ID: 任务?.id, 已核目标与来源分开: !!(目标 && 来源 && 来源 !== 目标 && 现工程 === 目标) })
  if (身份异常) return 汇总()
  const 配置 = 数据.配置 ?? 任务?.配置
  if (!['normal','galgame'].includes(配置?.呈现) || !['none','generic','cultivation','pokemon'].includes(配置?.玩法)) {
    收('卡型', '阻断', '尚未读到已保存的呈现和玩法，不能套用其他卡型的检查。', 入口.任务)
    return 汇总()
  }
  if (任务?.配置 && ['呈现','玩法'].some(k => 任务.配置[k] !== 配置[k])) {
    收('卡型', '阻断', '当前工程的呈现或玩法已偏离原任务，请核对本作品的正式配置。', 入口.任务)
    return 汇总()
  }
  const 当前 = { ...数据, 配置 }
  const 门 = { ...范围, 要求: 范围.要求 ?? {} }
  const 表 = 检查登记(当前, 门.要求, 收)
  const 同源 = !任务 || !!当前.源版本 && 任务.导出源版本 === 当前.源版本
  const 声明 = 声明变量(当前, 实物.玩家, 当前.图, 同源)
  const 图 = 检查导图(当前, 门, 声明, 收)
  if (配置.呈现 === 'galgame' && (Object.keys(当前.卡?.关系阶段表现?.表白 || {}).length || 实物.玩家?.图?.表白)) {
    const 玩家图 = 同源 ? 实物.玩家?.图 : null
    const 结果 = 玩家图 && 核对Gal关系可达(玩家图, 门.规则?.Gal数值)
    if (结果?.阻断.length) {
      收('Gal关系邀约可达性', '阻断', 结果.阻断.map(项 => 项.说明).join(' '), 入口.图, 结果)
    } else {
      const 待核 = 结果?.待核对.map(项 => [项.角色, 项.说明].filter(Boolean).join(' · ')).join(' ')
      收('Gal关系邀约可达性', '待核对', 玩家图
        ? 待核 || '已读取同源玩家图，仍需沿既定关系路线核对实际事件与邀约。'
        : '当前作者稿没有同源的玩家运行图，请在原任务重导后核对关系邀约。', 入口.图, 结果 || undefined)
    }
  }
  检查战斗(当前, 门, 图, 表, 收)
  检查化凡(当前, 门, 图, 收)
  if (门.仅作者工程) {
    const 已启用事件 = new Set(表.条.filter(x => x.board === 'event' && x.enabled !== false).map(x => x.id))
    const 关联 = 图.节点.filter(x => x.类型 === '事件').flatMap(x => 列(x.关联词条))
    const 无效关联 = [...new Set(关联.filter(x => !已启用事件.has(x)))]
    const 有实际事件 = 关联.some(x => 已启用事件.has(x))
    收('事件关系', 无效关联.length || !有实际事件 ? '阻断' : '通过',
      无效关联.length ? '现稿导图仍引用已失效的事件词条。' : !有实际事件 ? '现稿导图没有绑定实际可用的事件词条。' :
        '现稿导图已关联实际启用的事件词条。', 入口.图, { 无效关联 })
    return 汇总()
  }
  const 素材数 = 列(实物.玩家?.卡?.assets).length + 列(实物.玩家?.卡?.library_assets).length
  const 要素材 = 门.要求.素材 === true || 列(门.要求.素材).length
  const 素材索引 = new Set([
    ...列(实物.玩家?.卡?.assets).map(x => x?.key),
    ...列(实物.玩家?.卡?.library_assets).flatMap(x => [x?.id, x?.name]),
  ].filter(Boolean))
  const 缺素材 = 列(门.要求.素材).filter(x => !素材索引.has(x))
  收('可选素材', 要素材 ? 缺素材.length || !素材数 ? '阻断' : '待实测' : 素材数 ? '待实测' : '不适用',
    要素材 ? '检查作者明确要求的素材是否进入玩家包，并在实际节点核显示或播放。' :
      素材数 ? '玩家包内有资产。需要验证实际播放时，进入绑定节点观察。' : '本卡未要求专用演出素材，文本可独立交付。',
    入口.素材, { 玩家素材数: 素材数, 缺素材 })
  检查成品(当前, 任务, 实物, 图, 门, 收)
  /* 省 Token 与注意力软体检（只给优化参考，绝不阻断交付，常驻按总字数/Token 而非条数评估） */
  try {
    const 体检 = 评估注意力与Token体检({
      条目们: 表.条,
      变量们: 变量列(当前.变量),
      导图: 当前.图,
      schemaCode: 实物.玩家?.卡?.variable_config?.schema_code || '',
    })
    收('注意力与Token参考', '通过',
      体检.摘要胶囊 + (体检.提醒.length ? '。优化建议（不阻断导出）：' + 体检.提醒.slice(0, 3).join('；') : '。'),
      入口.词条, { 统计: 体检.统计, 提醒: 体检.提醒 })
  } catch {}
  return 汇总()
}
