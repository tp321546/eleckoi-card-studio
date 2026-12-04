import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const 文 = x => typeof x === 'string' ? x.trim() : ''
const 列 = x => Array.isArray(x) ? x : []
const 唯一 = xs => xs.length === 1 ? xs[0] : null
const 明确教学 = /传授|教授|授招|教习|教(?:给|会|授)|(?:教|传)(?:[^\r\n。！？]{0,32})招式/
const 明确破境 = /破境|突破|升入|晋升|进阶/
const 试炼词 = /试炼|考验/
const 必要试炼 = /必须|须|要求|要先|才(?:能|可)/
const 虚设教学 = /(?:不|未|别|拒绝|禁止)(?:会|能|可|再|肯|得|允许)?(?:传授|教授|授招|教习|教给|教会|教)|拟议|计划(?:让|中)|不确定|待定|尚无|或许|也许|可能/
const 虚设试炼 = /(?:无需|不必|不用|不设|不安排)(?:再|完成|通过|进行)?(?:此关)?(?:试炼|考验)|拟议|待定|不确定/
const 虚设路线 = /未定|尚无|不确定|传闻|也许|也可考虑|(?:不|未|尚未|禁止|不得|无法)(?:能|可|得|让|允许)?(?:进入|前往|去往|通往|到达|返回)/
const 起始词 = /开场|起点|开始于|起始|从[^。！？]*开始/
const 前往词 = /前往|通往|可去|到达|去往|进入|返回|沿[^。！？]*到/

function 原句们(原文) {
  return 文(原文).split(/[\r\n。！？!?]+/u).map(x => x.trim()).filter(Boolean)
}

function 已有出处(模组, 片) {
  const 世界关 = 模组.世界?.定义?.战斗规则?.关卡?.关卡们
  return [...列(模组.修仙学招?.教习), ...列(世界关), ...列(模组.进阶?.关卡们)]
    .some(x => typeof x?.出处 === 'string' && x.出处.includes(片))
}

export function 发现修仙首导请求(快照, 原文) {
  if (快照.呈现 !== 'normal') return null
  const 模组 = 快照.卡.战斗模组, 世界 = 模组.世界?.定义
  const 从原文 = 原句们(原文).filter(句 => !已有出处(模组, 句))
  const 招 = 列(世界?.技能们).map(x => x.名).filter(Boolean)
  const 教习 = 从原文.filter(句 => !虚设教学.test(句) && (明确教学.test(句) || /教|指点|传习/.test(句) && 招.some(名 => 句.includes(名))))
  const 试炼 = 从原文.filter(句 => !虚设试炼.test(句) && 明确破境.test(句) && 试炼词.test(句) && 必要试炼.test(句))
  if (!教习.length && !试炼.length) return null
  return { 教习, 试炼 }
}

export function 可达地点(图) {
  if (图?.模式 !== 'normal' || 图.普通剧情桥?.启用 !== true || !图.起点) return []
  const 节点 = new Map(列(图.节点).map(n => [n.id, n]))
  const 已到 = new Set(), 待往 = [图.起点]
  const 路 = new Map()
  for (const edge of 列(图.连线)) if (文(edge?.选项) && 节点.has(edge.到)) {
    if (!路.has(edge.从)) 路.set(edge.从, [])
    路.get(edge.从).push(edge.到)
  }
  while (待往.length) {
    const id = 待往.pop()
    if (!节点.has(id) || 已到.has(id)) continue
    已到.add(id)
    待往.push(...(路.get(id) || []))
  }
  return [...已到].map(id => 节点.get(id)).filter(n => 文(n.场景) && !n.战斗)
}

function 活动世界表(模组) {
  const 世表 = 模组.世界?.定义?.战斗规则?.关卡
  return 列(世表?.关卡们).length ? 世表 : 模组.进阶
}

function 可补原始导图(图) {
  return !图 || 图.模式 === 'normal' && 图.普通剧情桥?.启用 !== true && !图.起点 &&
    !列(图.连线).length && 列(图.节点).every(n => n.设定库独立事件 === true &&
      !n.场景 && !n.进行时 && !n.战斗 && !列(n.人物).length)
}

export function 接正式修仙预设(卡, 正式包, 自由包) {
  const 模组 = 卡.战斗模组
  if (模组.世界 || 模组.包覆盖 || 列(模组.世界库).length || 正式包.id !== 'xiuxian_five_elements') return 卡
  const 定义 = structuredClone(自由包.反编译(正式包))
  if (定义.id !== 正式包.id) return 卡
  for (const 招 of 定义.技能们) {
    const 原招 = 正式包.技能.find(x => x.名 === 招.名)
    for (const 键 of ['别名', '最小境', '特点', '说明']) if (Object.hasOwn(原招, 键)) 招[键] = structuredClone(原招[键])
  }
  定义.战斗规则 = { ...定义.战斗规则, 版本: 1, 模式: 'cultivation' }
  const 改于 = Date.now()
  const 世界 = { 版本: 1, 定义, 改于 }
  return { ...卡, 战斗模组: { ...模组, 世界, 世界库: [{ id: 定义.id, 名: 定义.名, 定义: structuredClone(定义), 改于 }] } }
}

export async function 建议修仙首导(快照, 请求, 作者原文, 生成, 允许补初始图) {
  if (!请求) return null
  const 模组 = 快照.卡.战斗模组, 世界 = 模组.世界?.定义
  const 地点 = 可达地点(快照.图)
  const 人物 = 快照.条目.filter(e => e.board === 'entity' && ['person_main', 'person_minor'].includes(e.sub))
  const 补导航 = !地点.length && 允许补初始图 && 可补原始导图(快照.图)
  if (!世界?.id || !地点.length && !补导航 || typeof 生成 !== 'function') return { 请求, 缺上下文: true }
  const 草 = await 生成({
    阶段: '修仙原文提取',
    提示: '只从作者原文提取已明确要求作为程序配置的教习和破境试炼，忽略建议、未定、否定或假设。请直接使用原文中的人名、地点名、招式名和境界，无需填写机器 ID。出处必须是作者原文里同时支持该条配置的逐字连续原句，勿改写。' +
      '返回 JSON {教习:[{导师,地点,招式,示范,最低境界,前置,出处}],试炼:[{从,到,名,做什么,收尾,失败地点,出处}]}。' +
      '示范、做什么、收尾、前置及最低境界如填写，都须原样出现在出处，不能代作者补剧情条件。试炼要逐字说清行动、成功判据及失败返回位置。缺信息留空或不返回该项。不配置奖励、雷劫、道具扣减和属性加成。' +
      (补导航 ? ' 从同一作者原文提取明确导航，另加 导航:{开场,开场出处,地点:[{名,出处,在场:[{名,出处}],事件标题}],路线:[{从,到,出处}]}。每个出处都是原文中的逐字连续片段。开场只能用明确开场地点。路线仅提取作者明说、允许玩家无条件通行的单向路线，原文写了往返要分别取两条，严禁由两处同篇或叙事先后推断通路。地点出处须直接描述该地事实，人物出处须确认在场。事件标题可用现有独立事件中同一地点且唯一的原文标题，无匹配时留空。保留明确路线与教习及失败地；缺项、条件门槛、重名留空。' : ''),
    上下文: { 作者原文, 明确陈述: 请求, 世界: 世界.名, 境界: 列(世界.成长?.段们).map(x => x.名),
      招式: 列(世界.技能们).map(x => x.名), 地点: 地点.map(n => ({ 地点: n.场景, 节点名称: n.标题, 在场: n.人物 })),
      人物: 人物.map(e => ({ 名: e.title, 别名: e.aliases })), 布尔事实: 快照.变量.filter(v => v.type === 'boolean' && !v.objectId).map(v => v.title),
      现有教学: 列(模组.修仙学招?.教习).map(x => x.招式), 已配关卡: 列(活动世界表(模组)?.关卡们).filter(x => x.开 === true).map(x => x.试炼?.名),
      ...(补导航 ? { 事件标题: 列(快照.图?.节点).map(x => x.标题) } : {}) }
  })
  return { 请求, 草, 地点, 人物, 补导航 }
}

function 原文片(原文, 片, 限制 = 400) {
  const 句 = 文(片)
  return 句.length <= 限制 && 原文.includes(句) ? 句 : ''
}

function 认同一人物(人物, 名) {
  return 唯一(人物.filter(x => x.title === 名 || 列(x.aliases).includes(名)))
}

export function 采纳修仙导航(图, 建议, 原文, 作品ID) {
  if (!建议?.补导航) return 图
  const 草 = 建议.草?.导航
  const 开场 = 文(草?.开场), 开场片 = 原文片(原文, 草?.开场出处)
  const 开场句 = 唯一([...new Set(原句们(原文).filter(句 => 起始词.test(句)))])
  if (!开场 || !开场片.includes(开场) || !起始词.test(开场片) || !开场句?.includes(开场片) ||
      虚设路线.test(开场句)) return 图
  const 名单 = 列(草.地点).slice(0, 128)
  const 节点 = new Map(), 已用 = new Set(), 原节点 = 列(图?.节点), 证据 = { 开场: 开场句, 地点: {}, 路线: {} }
  const id = (类, ...名) => 'studio-' + 类 + '-' + createHash('sha256').update(JSON.stringify([作品ID, ...名])).digest('hex').slice(0, 24)
  for (const 处 of 名单) {
    const 名 = 文(处?.名), 句 = 原文片(原文, 处?.出处)
    if (!名 || 名.length > 64 || 名.includes('/') || !句.includes(名) || 名单.filter(x => 文(x?.名) === 名).length !== 1) continue
    const 事件 = 唯一(原节点.filter(n => n.标题 === 文(处.事件标题) && 句.includes(n.标题)))
    if (事件 && 已用.has(事件.id)) return 图
    const 人物 = []
    for (const 人 of 列(处.在场)) {
      const 原名 = 文(人?.名), 人句 = 原文片(原文, 人?.出处)
      if (!原名 || !人句.includes(原名) || !人句.includes(名) || /未到|不在|不曾|缺席|离开|将去|传闻|不确定/.test(人句)) continue
      const 角色 = 认同一人物(建议.人物, 原名)
      if (角色 && !人物.includes(角色.title)) 人物.push(角色.title)
    }
    const n = { ...(事件 || { id: id('site', 名), 标题: 名, 类型: '主干' }), 场景: 名, 进行时: 句, 人物 }
    if (名 === 开场) n.门槛 = { 类型: '变量比较', 变量: '剧情_所在', 比较: '=', 值: 名 }
    节点.set(名, n)
    已用.add(n.id)
    证据.地点[n.id] = 句
  }
  if (!节点.has(开场)) return 图
  const 连线 = [], 已收 = new Set()
  for (const l of 列(草.路线).slice(0, 256)) {
    const 从 = 节点.get(文(l?.从)), 到 = 节点.get(文(l?.到)), 句 = 原文片(原文, l?.出处)
    if (!从 || !到 || 从 === 到 || 虚设路线.test(句) || /须|必须|先要|只有|若|如果|除非|才(?:能|可)/.test(句)) continue
    const 左 = 句.indexOf(从.场景), 右 = 句.indexOf(到.场景, 左 + 从.场景.length)
    if (左 < 0 || 右 < 0 || !前往词.test(句.slice(左 + 从.场景.length, 右))) continue
    const 线ID = id('route', 从.id, 到.id)
    if (已收.has(线ID)) continue
    已收.add(线ID)
    连线.push({ id: 线ID, 从: 从.id, 到: 到.id, 选项: '前往' + 到.场景, 结果: { 状态: '已完成' } })
    证据.路线[线ID] = 句
  }
  const 起点 = 节点.get(开场).id, 场景节点 = [...节点.values()]
  const 普通剧情桥 = { 启用: true }
  const 可达 = 可达地点({ 模式: 'normal', 起点, 节点: 场景节点, 连线, 普通剧情桥 })
  const 可达ID = new Set(可达.map(n => n.id))
  const 可走连线 = 连线.filter(l => 可达ID.has(l.从))
  if (!可走连线.length) return 图
  const 资料节点 = 原节点.filter(n => !可达ID.has(n.id))
  for (const n of 场景节点) if (!可达ID.has(n.id)) delete 证据.地点[n.id]
  for (const l of 连线) if (!可达ID.has(l.从)) delete 证据.路线[l.id]
  return { ...(图 || { format: 'eleckoi.storymap', version: 1, 模式: 'normal', 时间轴: [] }),
    起点, 节点: [...可达, ...资料节点], 连线: 可走连线,
    普通剧情桥: { ...普通剧情桥, 一键原文导航: 证据, 一键资料节点: 资料节点.map(n => n.id) } }
}

function 取地点(地点, 名, 导师) {
  const 合法 = 地点.filter(n => !导师 || 列(n.人物).includes(导师))
  return 唯一(合法.filter(n => n.标题 === 名)) || 唯一(合法.filter(n => n.场景 === 名))
}

function 依据原文(原文, 片, 目标, 否定) {
  const 出处 = 文(目标?.出处)
  return 出处 && 出处.length <= 1500 && 原文.includes(出处) && !否定.test(出处) && 片.some(x => 出处.includes(x)) ? 出处 : ''
}

function 已配关(关) {
  return !!(关 && (关.开 !== false || 文(关.试炼?.名) || 关.雷劫 || 列(关.必须).length || 列(关.加).length || 文(关.备注) || 文(关.未达提示)))
}

export function 采纳修仙首导({ 快照, 建议, 原文, 作品ID, 包, 学招 }) {
  if (!建议) return { 卡: 快照.卡, 缺项: [], 依据: [] }
  const 补作者 = (项目, 说明) => ({ 项目, 说明 })
  const 缺项 = [], 依据 = [], 当前卡 = 快照.卡
  const 卡 = structuredClone(当前卡), 模组 = 卡.战斗模组, 世界 = 模组.世界?.定义
  if (建议.缺上下文 || !作品ID || !世界?.id) return { 卡: 当前卡, 依据,
    缺项: [补作者('修仙教习或试炼', '原文有修仙程序要求。请在本任务工程确认当前修仙世界、导师在场的可达地点和玩家剧情选择，再继续本任务。')] }

  const 世界段 = 列(世界.成长?.段们).map(x => x.名)
  const 人物 = 建议.人物, 地点 = 建议.地点
  const 原教 = 模组.修仙学招, 教 = new Set(列(原教?.教习).map(x => x.招式))
  const 教候 = 列(建议.草?.教习).slice(0, 128), 试候 = 列(建议.草?.试炼).slice(0, 64)
  const 布尔 = 快照.变量.filter(v => v.type === 'boolean' && !v.objectId).map(v => v.title)
  const 教习覆盖 = new Set(), 试炼覆盖 = new Set()
  for (const r of 教候) {
    const 出处 = 依据原文(原文, 建议.请求.教习, r, 虚设教学)
    const 导师 = 文(r?.导师), 地名 = 文(r?.地点), 招式 = 文(r?.招式)
    if (!出处 || ![导师, 地名, 招式].every(x => !!x && 出处.includes(x)) || 教候.filter(x => 文(x?.招式) === 招式).length !== 1) continue
    const 术 = 唯一(列(包?.技能).filter(x => (x?.名 === 招式 || 列(x?.别名).includes(招式)) && 文(x.id)))
    const 师 = 认同一人物(人物, 导师)
    const 地 = 师 && 取地点(地点, 地名, 师.title)
    if (!术 || !师?.id || !地) continue
    const 最低境界 = 文(r?.最低境界), 前置 = 文(r?.前置), 示范 = 文(r?.示范) || 出处
    const 无引号 = 出处.replace(/[「」“”]/g, '')
    const 明写境界 = 世界段.filter(名 => ['达到', '至少', '不得低于', '升至'].some(词 => 无引号.includes(词 + 名)))
    if (!出处.includes(示范) || 明写境界.some(名 => 名 !== 最低境界) || /前置|完成[^。；]{1,50}后才/.test(出处) && !前置 ||
        最低境界 && (!世界段.includes(最低境界) || !出处.includes(最低境界)) ||
        前置 && (!布尔.includes(前置) || !出处.includes(前置))) continue
    const 正式招 = 术.名
    const 旧条 = 列(原教?.教习).find(x => x.招式 === 正式招)
    if (旧条 && (旧条.导师ID !== 师.id || 旧条.节点 !== 地.id ||
       最低境界 && 最低境界 !== 旧条.最低境界 || 前置 && 前置 !== 旧条.前置)) continue
    if (!教.has(正式招)) {
      const 主角 = 原教?.主角 || 唯一(列(模组.队伍))?.名
      const 条 = { 招式: 正式招, 节点: 地.id, 导师ID: 师.id, 导师: 师.title, 前置: 前置 || null, 最低境界: 最低境界 || null, 示范, 出处 }
      const 目录 = { ...(模组.修仙学招 || { 版本: 1, 世界ID: 世界.id, 主角 }), 教习: [...列(模组.修仙学招?.教习), 条] }
      try {
        学招.书目(目录, { 世界, 作品ID, 队伍: 模组.队伍, 模式: 'cultivation', 普通: true, 节点: 快照.图.节点,
          校作者: true, 人物, 布尔, 规则招: 包.技能 })
      } catch (_) { continue }
      模组.修仙学招 = 目录
      教.add(正式招)
      依据.push({ 项目: '教习', 招式: 正式招, 规则ID: 术.id, 导师ID: 师.id, 节点: 地.id, 出处 })
    }
    建议.请求.教习.filter(x => 出处.includes(x)).forEach(x => 教习覆盖.add(x))
  }

  const 旧表 = 活动世界表(模组)
  const 关卡们 = structuredClone(列(旧表?.关卡们))
  const 写入同世界库 = 列(模组.世界库).filter(x => x.id === 世界.id && x.定义)
  const 有版差 = 写入同世界库.some(x => {
    const 表 = x.定义.战斗规则?.关卡
    return 列(表?.关卡们).length && !isDeepStrictEqual(表, 旧表)
  })
  for (const r of 试候) {
    const 出处 = 依据原文(原文, 建议.请求.试炼, r, 虚设试炼)
    const 从名 = 文(r?.从), 到名 = 文(r?.到), 名 = 文(r?.名), 做什么 = 文(r?.做什么), 收尾 = 文(r?.收尾), 退处 = 文(r?.失败地点)
    const 从 = 世界段.indexOf(从名), 到 = 世界段.indexOf(到名)
    if (!出处 || ![从名, 到名, 名, 做什么, 收尾, 退处].every(x => !!x && 出处.includes(x)) ||
        从 < 0 || 到 !== 从 + 1 || 试候.filter(x => 文(x?.从) === 从名).length !== 1 || !/失败|未过|未成|中止/.test(出处)) continue
    const 节点 = 取地点(地点, 退处)
    const i = 关卡们.findIndex(x => x.从 === 从), 原关 = 关卡们[i]
    if (!节点 || 关卡们.some(x => x.从 !== 从 && x.试炼?.名 === 名)) continue
    if (已配关(原关) && (原关.试炼?.名 !== 名 || 原关.试炼?.失败节点 !== 节点.id)) continue
    if (!已配关(原关)) {
      if (有版差) continue
      const id = 'one-click-trial-' + createHash('sha256').update(世界.id + '\n' + 从名 + '\n' + 到名).digest('hex').slice(0, 24)
      const 关 = { ...(原关 || {}), 从, 到, 开: true, 必须: [], 加: [], 出处, 试炼: {
        id, 名, 需正式尝试: true, 失败节点: 节点.id, 做什么, 收尾, 支线们: [], 选们: [] } }
      if (i < 0) 关卡们.push(关)
      else 关卡们[i] = 关
      依据.push({ 项目: '试炼', 试炼ID: id, 从, 到, 失败节点: 节点.id, 出处 })
    }
    建议.请求.试炼.filter(x => 出处.includes(x)).forEach(x => 试炼覆盖.add(x))
  }
  if (!isDeepStrictEqual(列(旧表?.关卡们), 关卡们)) {
    const 关卡 = { ...(旧表 || { 格式: 'eleckoi.进阶', 版本: 1 }), 关卡们 }
    世界.战斗规则 = { ...(世界.战斗规则 || { 版本: 1, 模式: 'cultivation' }), 关卡 }
    for (const 项 of 写入同世界库) {
      项.定义.战斗规则 = { ...(项.定义.战斗规则 || { 版本: 1, 模式: 'cultivation' }), 关卡: structuredClone(关卡) }
    }
  }
  for (const x of 建议.请求.教习) if (!教习覆盖.has(x)) 缺项.push(补作者('修仙教习', '核对当前世界招式、导师与可达节点后在「战斗规则 → 修仙学招」确认：' + x))
  for (const x of 建议.请求.试炼) if (!试炼覆盖.has(x)) 缺项.push(补作者('修仙试炼', '核对境界、成功条件和失败返回后在「造世界 → 突破关卡」确认：' + x))
  return { 卡, 缺项, 依据 }
}

// 从作者另行确认的结构化设置填当前世界关卡，不经小说原文提取或模型猜测。
export function 采纳作者破境补充({ 快照, 补充, 进阶 }) {
  const 原卡 = 快照?.卡, 原模 = 原卡?.战斗模组, 世界 = 原模?.世界?.定义
  const 无变 = (说明, 卡 = 原卡) => ({ 卡, 依据: [], 缺项: 说明 ? [{ 项目: '作者补充破境事件', 说明 }] : [] })
  if (补充 == null) return 无变('')
  if (补充.来源 !== '作者补充' || !文(补充.说明)) return 无变('请单独确认作者补充及来源说明，小说原文保持原样')
  if (快照.呈现 !== 'normal' || (世界?.战斗规则?.模式 || 原模?.模式) !== 'cultivation' || !世界?.id ||
      typeof 进阶?.规范 !== 'function' || !列(进阶.化凡封禁项).length) return 无变('请先选择当前普通叙事的修仙世界与支持破境事件的规则')
  const 段 = 列(世界.成长?.段们), 目标 = 文(补充.目标境界), 匹配 = 段.flatMap((x, i) => x?.名 === 目标 ? [i] : [])
  if (匹配.length !== 1 || 匹配[0] < 1) return 无变('请从当前世界选择一道唯一、已有前一级的目标境界')
  const [到] = 匹配, 从 = 到 - 1, 路径 = 文(补充.路径)
  if (!['普通', '事件', '雷劫', '事件后雷劫'].includes(路径)) return 无变('请选择正式的破境路径')
  const 需事件 = 路径 === '事件' || 路径 === '事件后雷劫', 需雷劫 = 路径 === '雷劫' || 路径 === '事件后雷劫'
  if (!需事件 && 补充.试炼 || !需雷劫 && 补充.雷劫) return 无变('补充的试炼或雷劫与选择的路径不一致')
  const 当前表 = 活动世界表(原模), 原关卡 = 列(当前表?.关卡们), 候关 = 原关卡.filter(g => g.从 === 从 && g.到 === 到)
  if (候关.length > 1) return 无变('当前世界存在重复的目标关卡，请先在造世界整理')
  const [原关] = 候关
  if (原关?.路径 && 原关.路径 !== 路径 || !需事件 && 文(原关?.试炼?.名) || !需雷劫 && 原关?.雷劫?.开 === true) {
    return 无变('该关已有不同的正式路径。请在造世界核对后保存，自动补充不覆盖原关')
  }
  const 关 = { ...原关, 从, 到, 开: true, 路径 }
  if (需事件) {
    const 新 = 补充.试炼, 名 = 文(新?.名), 做什么 = 文(新?.做什么), 收尾 = 文(新?.收尾), 失败节点 = 文(新?.失败节点)
    if (!名 || /[@\r\n｜|]/u.test(名) || !做什么 || !收尾) return 无变('请填写试炼名称、实际凡人行动与完成条件')
    if (失败节点 && !可达地点(快照.图).some(n => n.id === 失败节点)) return 无变('试炼失败去向须使用本图可达节点')
    const 旧试 = 原关?.试炼 || {}
    const id = 文(旧试.id) || ('author-trial-' + createHash('sha256').update(世界.id + '\n' + 从 + '\n' + 到).digest('hex').slice(0, 24))
    if (原关卡.some(g => g !== 原关 && (g.试炼?.名 === 名 || g.试炼?.id === id))) return 无变('试炼名称或身份与另一关相同，请核对')
    const 新试 = { ...旧试, id, 名, 需正式尝试: true, 做什么, 收尾,
      失败节点: 失败节点 || 文(旧试.失败节点), 支线们: 新.支线们 || 旧试.支线们 || [], 选们: 新.选们 || 旧试.选们 || [] }
    for (const k of ['名', '做什么', '收尾', '失败节点', '支线们', '选们']) {
      const 旧值 = 旧试[k]
      if ((Array.isArray(旧值) ? 旧值.length : 文(旧值)) && !isDeepStrictEqual(旧值, 新试[k])) return 无变('本关试炼已有不同的' + k + '，请在造世界确认')
    }
    if (!Array.isArray(新试.支线们) || 新试.支线们.some(x => !文(x)) || !Array.isArray(新试.选们)) return 无变('试炼支线与奖励须用工作台支持的列表')
    const 登记属性 = new Set(列(世界.属性们).map(x => x?.名).filter(Boolean))
    if (新试.选们.some(选 => !文(选?.名) || !选.属性 || typeof 选.属性 !== 'object' || Array.isArray(选.属性) ||
        Object.entries(选.属性).some(([k, v]) => !登记属性.has(k) || !Number.isSafeInteger(v) || v < 1 || v > 99999))) {
      return 无变('晋升奖励须使用本世界登记的属性及合法正整数点数')
    }
    if (新.化凡 !== undefined) {
      const 凡 = 新.化凡, 可封 = [...进阶.化凡封禁项]
      const 有效回合 = 凡?.有效回合 ?? 3, 封禁 = 凡?.封禁 ?? [...可封]
      if (!凡 || typeof 凡 !== 'object' || Array.isArray(凡) || !Number.isInteger(有效回合) || 有效回合 < 1 || 有效回合 > 30 ||
          !Array.isArray(封禁) || new Set(封禁).size !== 封禁.length || 封禁.some(n => !可封.includes(n))) return 无变('化凡回合须为 1 到 30，封禁只能选择当前程序支持的操作')
      新试.化凡 = { 有效回合, 封禁: 可封.filter(n => 封禁.includes(n)), 感悟: 文(凡.感悟) }
      if (旧试.化凡 && !isDeepStrictEqual(旧试.化凡, 新试.化凡)) return 无变('本关已有不同的化凡配置，请在造世界确认')
    }
    关.试炼 = 新试
  }
  if (需雷劫) {
    const 雷劫 = 补充.雷劫 || {}, 倍率 = 雷劫.倍率 ?? 原关?.雷劫?.倍率 ?? 1.4
    if (Object.keys(雷劫).some(k => k !== '开' && k !== '倍率') || 雷劫.开 === false || !Number.isFinite(倍率) || 倍率 < 1.3 || 倍率 > 1.5) {
      return 无变('正式雷劫须启用，倍率为 1.3 到 1.5。高级参数在造世界确认')
    }
    if (原关?.雷劫?.开 === true && 倍率 !== 原关.雷劫.倍率) return 无变('本关已有不同雷劫倍率，请在造世界确认')
    关.雷劫 = { ...原关?.雷劫, 开: true, 倍率 }
  }
  const 关卡们 = 原关 ? 原关卡.map(g => g === 原关 ? 关 : g) : [...原关卡, 关]
  const 关表 = { ...当前表, 格式: 'eleckoi.进阶', 版本: 1, 关卡们 }
  const 正式关 = 进阶.规范(关表, 段).关卡们.find(g => g.从 === 从 && g.到 === 到)
  if (正式关?.路径 !== 路径 || 需事件 && (!正式关.试炼?.需正式尝试 ||
      !isDeepStrictEqual(structuredClone(正式关.试炼.化凡), 关.试炼.化凡)) || 需雷劫 && 正式关.雷劫?.开 !== true) {
    return 无变('当前运行程序没有读回这套破境配置，请核对工作台和玩法版本')
  }
  const 世界库项 = 列(原模.世界库).filter(r => r?.id === 世界.id)
  if (世界库项.length > 1 || 世界库项.some(r => {
    const 库表 = r.定义?.战斗规则?.关卡
    return !r.定义 || (库表 && !isDeepStrictEqual(库表, 世界.战斗规则?.关卡) && !isDeepStrictEqual(库表, 关表))
  })) return 无变('当前世界库与本卡世界的关卡有不同版本，请核对后继续')
  if (isDeepStrictEqual(原关, 关) && isDeepStrictEqual(世界.战斗规则?.关卡, 关表)) return 无变('')
  const 卡 = structuredClone(原卡), 模 = 卡.战斗模组
  const 写关 = 定义 => { 定义.战斗规则 = { ...定义.战斗规则, 模式: 'cultivation', 关卡: structuredClone(关表) } }
  写关(模.世界.定义)
  for (const 项 of 列(模.世界库)) if (项.id === 世界.id) 写关(项.定义)
  return { 卡, 缺项: [], 依据: [{ 来源: '作者补充', 项目: '破境事件', 目标境界: 目标, 路径,
    ...(关.试炼?.id ? { 试炼ID: 关.试炼.id } : {}), 说明: 文(补充.说明) }] }
}
