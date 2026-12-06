import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import vm from 'node:vm'
import { 校验单条效果 } from './lib-world-council.mjs'
import { 有战斗包, 解析卡包 } from './tools/出总页.mjs'

const 列 = value => Array.isArray(value) ? value : []
const 文 = value => typeof value === 'string' ? value.trim() : ''
const 对象 = value => !!value && typeof value === 'object' && !Array.isArray(value)
const 名 = value => 文(value?.名 ?? value)
const 键 = value => 文(value).normalize('NFKC').toLowerCase()
const 分类 = [
  ['addMoves', '招式们', '招式'],
  ['addArts', '功法们', '功法'],
  ['addGear', '装备们', '装备'],
  ['addItems', '道具们', '道具'],
]
const 战斗模式 = { generic: 'generic', 通用: 'generic', cultivation: 'cultivation', 修仙: 'cultivation', pokemon: 'pokemon', 宝可梦: 'pokemon' }
const 允许物品提示 = new Set(['未定价', '品阶不在价目表里', '效果条数超品阶'])

let 规则环境
function 取规则环境() {
  if (规则环境) return 规则环境
  const 环境 = vm.createContext({ console })
  环境.window = 环境
  // 世界技能用出总页同样的自由包编译器。扩大效果白名单会让两处编译结果不同。
  for (const 名 of ['自由包', '条件判定', '战斗模型', '效果库', '招式表', '功法', '职业', '单位档案', '物品绑定']) {
    vm.runInContext(readFileSync(new URL('./prototype/' + 名 + '.js', import.meta.url), 'utf8'), 环境, { filename: 名 })
  }
  规则环境 = 环境
  return 环境
}

function 战斗初值(card, mode, worldDef, generated) {
  const 模组 = { 版本: 1, 启用: true, 队伍: [], 敌: [], ...card.战斗模组, 模式: mode }
  if (mode === 'pokemon') {
    return { ...card, 战斗模组: { ...模组, 包: 'battle-pack.pokemon.json' } }
  }
  if (mode === 'cultivation') return { ...card, 战斗模组: { ...模组, 包: 模组.包 || 'battle-pack.cultivation.json' } }
  const 有草案 = 对象(worldDef) && (generated || 列(worldDef.属性们).length > 0)
  const 定义 = 有草案
    ? { ...worldDef, 技能们: [], 战斗规则: { ...worldDef.战斗规则, 模式: 'generic' } }
    : JSON.parse(readFileSync(new URL('./data/generic/世界定义.json', import.meta.url), 'utf8'))
  return { ...card, 战斗模组: { ...模组, 包: 'generic_default', 世界: { 版本: 1, 定义 } } }
}

function 世界名称表(来源) {
  return new Set(列(来源).flatMap(x => [名(x), 文(x?.id), ...列(x?.别名).map(文)]).filter(Boolean))
}

function 校验原子(effect, 落点, 上下文, 库) {
  const errors = 校验单条效果(effect, 落点, 上下文)
  if (errors.length) throw new Error(errors[0])
  const { 类型 } = effect
  const 状态名 = 文(effect.状态)
  if (状态名 && !上下文.状态集.has(状态名)) throw new Error('当前规则没有登记状态「' + 状态名 + '」')
  const 检 = 库.校验(effect)
  if (检.级别 === '红' || !检.规范 || 库.分类(类型).已接 !== true) {
    throw new Error('效果「' + 类型 + '」未通过正式效果库校验')
  }
  const 丢参 = Object.keys(effect).find(k => k !== 'id' && !同参(effect[k], 检.规范[k]))
  if (丢参) throw new Error('效果「' + 类型 + '」的正式参数与「' + 丢参 + '」不符')
  return 检.规范
}

function 同参(a, b) {
  // 正式原子接受数值字符串。对象参数按 JSON 值比对，跨 VM 不比较原型。
  if (typeof b === 'number' && typeof a === 'string' && a.trim()) return Number(a) === b
  return isDeepStrictEqual(structuredClone(a), structuredClone(b))
}

function 合并目录(旧项, 新项) {
  const 名称 = new Set(新项.map(x => 键(名(x))))
  return [...列(旧项).filter(x => !名称.has(键(名(x)))), ...新项]
}

function 招式登记(item, 模组, 规则包, 上下文, 环境) {
  const { 效果库, 招式表, 自由包, 战斗模型 } = 环境
  const 已登记 = [...列(规则包.技能), ...列(模组.招式表?.表)]
  if (已登记.some(x => [名(x), 文(x.id), ...列(x.别名).map(文)].some(s => 键(s) === 键(item.名)))) {
    throw new Error('同名招式已登记，现有配置已保留')
  }
  const 元素们 = 列(规则包.属性系?.项).map(名)
  if (!元素们.includes(item.元素)) throw new Error('招式元素须使用当前规则包的登记名：' + 元素们.join('、'))
  const 消耗 = item.耗灵 ?? item.消耗?.灵力 ?? item.消耗 ?? 0
  if (!Number.isInteger(消耗) || 消耗 < 0 || 消耗 > 999) throw new Error('灵力消耗必须是 0 至 999 的整数')
  if ((消耗 || item.效果.some(x => ['回灵', '恢复灵力'].includes(x.类型))) &&
      !列(规则包.属性?.项).some(x => 名(x) === '灵力')) throw new Error('当前玩法未登记灵力资源')
  const 效果 = item.效果.map(x => 校验原子(x, '招式', 上下文, 效果库))
  const 伤害 = 效果.filter(x => x.类型 === '伤害')
  if (伤害.length > 1 || item.效果.some(x => x.类型 === '伤害' && (x.威力 == null || x.命中 == null))) {
    throw new Error('基础伤害须填写单条伤害效果、威力和命中')
  }
  const 谁 = 文(item.谁)
  const 原招 = { 名: item.名, 元素: item.元素, 群体: item.群体 === true, 效果, 耗灵: 消耗, 说明: 文(item.说明) }
  if (item.射程 != null) {
    if (!Array.isArray(item.射程) || item.射程.length !== 2 ||
        item.射程.some(n => !Number.isInteger(n) || n < 0 || n > 4) || item.射程[0] > item.射程[1]) {
      throw new Error('射程须为 0 至 4 的最小与最大距离')
    }
    原招.射程 = item.射程
  }
  const 检 = 招式表.校验(原招, { 元素们, 状态们: [...上下文.状态集] })
  if (检.级别 !== '绿') throw new Error(检.问题[0]?.话 || '招式未通过正式招式表校验')
  const 转后 = 招式表.转招(原招)
  if (!转后.威力 && !转后.效果.length) throw new Error('缺少可执行效果')

  if (谁) {
    if (谁 !== '全体' && !上下文.招式归属.has(谁)) {
      throw new Error('招式归属「' + 谁 + '」没有对应的具名角色')
    }
    if (模组.招式表 && !Array.isArray(模组.招式表.表)) throw new Error('现有招式表结构不支持手机追加')
    const 行 = { ...原招, 谁, 启用: true }
    模组.招式表 = { 版本: 1, ...模组.招式表, 表: [...列(模组.招式表?.表), 行] }
    return
  }

  const 世界 = 模组.世界?.定义 ?? 模组.世界
  if (!对象(世界) || 模组.包覆盖 != null) throw new Error('当前生效规则为既有规则包，新增招式须明确填写战斗人物归属')
  const 行 = {
    名: item.名, 元素: item.元素, 类型: 转后.威力 ? 转后.类型 : '变化',
    威力: 转后.威力, 命中: 转后.命中, 群体: 转后.群体, 效果们: 转后.效果, 说明: 原招.说明,
    ...(转后.消耗 ? { 消耗: 转后.消耗 } : {}),
    ...(原招.射程 ? { 射程: 原招.射程 } : {}),
  }
  const 试编 = 自由包.翻译({ ...世界, 技能们: [行] })?.技能?.[0]
  if (!试编 || 试编.威力 !== 转后.威力 || 试编.命中 !== 转后.命中 ||
      转后.威力 && 战斗模型.判伤(试编).键 !== 转后.伤 ||
      转后.效果.length !== 试编.效果.length || 转后.效果.some((x, i) => {
        const 编译效果 = 试编.效果[i]
        return Object.keys(x).some(k => k !== 'id' && !(k === '状态' && k in 编译效果) && !同参(x[k], 编译效果[k]))
      })) {
    throw new Error('世界技能编译会丢失效果或数值，请指定正式战斗人物以使用完整招式表')
  }
  const 定义 = { ...世界, 技能们: [...列(世界.技能们), 行] }
  模组.世界 = 模组.世界?.定义 ? { ...模组.世界, 定义 } : 定义
  if (世界.id && Array.isArray(模组.世界库)) {
    模组.世界库 = 模组.世界库.map(x => x?.id === 世界.id && isDeepStrictEqual(x.定义, 世界) ? { ...x, 定义 } : x)
  }
  规则包.技能 = [...列(规则包.技能), 试编]
}

function 功法登记(item, 模组, 规则包, 上下文, 环境, mode) {
  if (mode !== 'cultivation' || 规则包.能力?.功法 !== true) throw new Error('当前玩法未开启修仙功法')
  const 附带招式 = 列(item.带招).map(文)
  const 被动 = item.满层被动
  if (!Number.isSafeInteger(item.满层) || item.满层 < 1 || !名(被动) ||
      item.带招 != null && (!Array.isArray(item.带招) ||
        附带招式.some(n => !n || !列(规则包.技能).some(x => 名(x) === n)))) {
    throw new Error('须填写满层层数、满层被动名称和已登记的带招')
  }
  if (被动?.效果们?.length || 被动?.效果 || 被动?.引用) throw new Error('满层被动的效果统一填在功法的效果数组')
  if (模组.功法书 != null && !Array.isArray(模组.功法书)) throw new Error('现有功法书结构不支持手机追加')
  if (列(模组.功法书).some(x => 键(名(x)) === 键(item.名))) throw new Error('同名功法已登记')
  const { 效果库, 单位档案, 功法 } = 环境
  const 效果们 = item.效果.map(e => {
    const { 类型, id, ...参 } = 校验原子(e, '外物', 上下文, 效果库)
    const 结果 = 单位档案.系效果条建([{ 系: '功法', 名: 类型, 类: 类型, 参 }], ['功法'])[0]
    if (!结果 || !单位档案.战斗修正({ 功法们: [{ 已满: true, 满层被动: { 效果们: [结果] } }] }).来源.length) {
      throw new Error('效果「' + 类型 + '」没有可执行的满层被动落点')
    }
    const { 名: 标签, 系, ...正式效果 } = 结果
    return 正式效果
  })
  const 属性 = 文(item.属性)
  if (属性 && !列(规则包.属性系?.项).some(x => 名(x) === 属性)) throw new Error('功法属性须使用当前包的登记名')
  const 职业 = 文(item.职业)
  if (职业 && !列(规则包.职业).some(x => 名(x?.职业 ?? x) === 职业)) throw new Error('功法职业须使用当前包的登记名')
  const 书 = { 名: item.名, 职业, 属性, 品阶: 文(item.品阶), 满层: item.满层,
    带招: 附带招式, 说明: 文(item.说明), 满层被动: { 名: 名(被动), 说明: 文(被动?.说明), 效果们 } }
  功法.设品阶们(规则包.品阶)
  const 红 = 功法.校验(书, 规则包).find(x => x.级别 === '红')
  if (红) throw new Error(红.话)
  模组.功法书 = [...列(模组.功法书), 书]
}

function 物品登记(item, 模组, 规则包, 环境, mode, 装备) {
  const W = 环境.物品绑定
  const 表 = 模组.物品绑定 ?? W.空表(mode)
  if (!Array.isArray(表.表) || 表.包 && 表.包 !== mode) throw new Error('现有物品绑定表与当前玩法不匹配')
  if (表.表.some(x => [x?.词条, x?.包id, ...列(x?.别名)].some(s => W.归一(s) === W.归一(item.名)))) {
    throw new Error('同名物品已绑定，现有配置已保留')
  }
  if (item.持有 || item.带招) throw new Error('手机追加只登记物品，请在正式物品页确认持有和带招')
  const 用法 = 文(item.用法) || (装备 ? '装备' : '消耗')
  const 类 = 文(item.类) || (装备 ? '装备' : mode === 'cultivation' ? '丹药' : '道具')
  const 类们 = 装备 ? ['装备', '阵法'] : ['道具', '装备', '丹药', '阵法']
  if (W.读用法(用法) !== 用法 || 装备 !== (用法 === '装备') || !类们.includes(类) || !W.类们(mode).includes(类)) {
    throw new Error('物品种类或使用方式与当前玩法的正式目录不匹配')
  }
  const 能力 = new Map(W.能力(mode).map(x => [x.键, x]))
  const 效果 = item.效果.map((e) => {
    const { 类型, 能力: 能力名, 参: 正式参, ...原参 } = e
    let 键 = 文(能力名 || 类型), 参 = 正式参 ?? 原参
    if (!能力名) {
      if (类型 === '每回合回复') { 键 = '回合末回复'; 参 = 原参 }
      if (类型 === '增伤' && Number.isFinite(原参.比例)) { 参 = { ...原参, 倍: 1 + 原参.比例 }; delete 参.比例 }
      if (类型 === '减伤' && Number.isFinite(原参.比例)) { 参 = { ...原参, 比: 原参.比例 }; delete 参.比例 }
    }
    const 定义 = 能力.get(键)
    if (!定义?.已接 || !对象(参) || Object.keys(参).some(k => !定义.参数.some(x => x.键 === k))) {
      throw new Error('效果「' + 键 + '」没有受支持的正式物品落点或参数')
    }
    if (['回合末回复', '消耗回血'].includes(键)) {
      const 口径 = 参.口径 ?? '百分比'
      if (口径 === '固定' ? !Number.isFinite(参.点) || 参.点 <= 0 : !Number.isFinite(参.比) || 参.比 <= 0) {
        throw new Error('回复效果须填写对应口径的回复数值')
      }
    }
    if (键 === '叠加buff' && !列(规则包.状态).some(x => 名(x) === 参.状态)) throw new Error('物品状态须使用当前包的登记名')
    if (键 === '一次性伤害' && 参.元素 && !列(规则包.属性系?.项).some(x => 名(x) === 参.元素)) {
      throw new Error('道具伤害元素须使用当前包的登记名')
    }
    return { 能力: 键, 参 }
  })
  const 行 = { 词条: item.名, 类, 用法, 启用: true, 效果,
    ...(文(item.品阶) ? { 品阶: 文(item.品阶) } : {}),
    ...(文(item.部位) ? { 细分: 文(item.部位) } : {}),
    ...(文(item.武器种类) ? { 武器种类: 文(item.武器种类) } : {}) }
  const 单表 = { ...表, 表: [行] }
  const 检 = W.校验(单表, { 包id: mode }).find(x => x.级别 === '红' || x.级别 === '黄' &&
    !允许物品提示.has(x.码) && !(x.码 === '参数空着' && /「限制：|「什么元素|「这一下按什么境界/.test(x.话)))
  if (检) throw new Error(检.话)
  const 实际 = (装备 ? W.列表(单表, mode) : W.道具们(单表, mode))[0]
  if (!实际 || !W.战斗可用(实际, mode) || 实际.条.未接效果?.length) throw new Error('正式物品目录未编出可执行效果')
  模组.物品绑定 = { ...表, 表: [...表.表, 行] }
}

function 应用({ card, worldDef, pack, patch, generated = false, characters, playerName }) {
  const changes = [], validationWarnings = []
  const 输出 = { card, worldDef, pack, changes, validationWarnings, changed: false }
  const 工作 = 分类.filter(([字段]) => 列(patch?.[字段]).length)
  if (!generated && !工作.length) return 输出

  const 有正式玩法 = 有战斗包(card)
  const 明确模式 = Object.hasOwn(战斗模式, card?.cardType) ? 战斗模式[card.cardType] : null
  if (!有正式玩法 && !明确模式) {
    for (const [字段, , 标签] of 工作) {
      validationWarnings.push('当前卡没有战斗玩法，' + 列(patch[字段]).length + ' 项' + 标签 + '未登记')
    }
    return 输出
  }
  if (card.战斗模组?.启用 === false) {
    validationWarnings.push('当前卡已停用战斗，本次战斗数据未登记')
    return 输出
  }

  let 候选, 已解析
  try {
    const 初值 = 有正式玩法 ? card : 战斗初值(card, 明确模式, worldDef, generated)
    候选 = structuredClone(初值)
    已解析 = 解析卡包(候选)
    if (!已解析 || !对象(候选.战斗模组)) throw new Error('当前卡缺少可编辑的正式战斗模组')
  } catch (error) {
    if (generated) throw error
    validationWarnings.push(error.message)
    return 输出
  }
  const 模组 = 候选.战斗模组
  const { id: mode, 包: 规则包 } = 已解析
  if (mode === 'pokemon') {
    for (const [字段, , 标签] of 工作) {
      validationWarnings.push('宝可梦使用原作规则，' + 列(patch[字段]).length + ' 项自定义' + 标签 + '未登记')
    }
    return generated && !有正式玩法 ? { ...输出, card: 候选, changed: true } : 输出
  }
  const 正式世界 = 模组.世界?.定义 ?? 模组.世界
  const 招式归属 = new Set([...列(模组.队伍), ...列(模组.敌), ...列(模组.人物战斗档)].map(名).filter(Boolean))
  if (generated) {
    // 生成时阵容还未配置。用已经确定的角色原名登记，正式招式表在同名单位参战时装配。
    const 角色名 = 列(characters).map(名).filter(Boolean)
    const 同名 = new Set(角色名.filter((value, index) => 角色名.indexOf(value) !== index))
    for (const value of [...角色名, 文(playerName)]) {
      if (value && !同名.has(value)) 招式归属.add(value)
    }
  }
  const 上下文 = {
    招式归属,
    状态集: 世界名称表(规则包.状态),
    天气集: 世界名称表(规则包.天气),
    场地集: 世界名称表(规则包.场地),
  }
  const 环境 = 取规则环境()
  环境.战斗包 = { 当前: () => 规则包 }
  环境.宝可梦数据 = { [mode]: 规则包, ...(mode === 'cultivation' ? { 修仙包: 规则包 } : {}) }

  const 新目录 = { ...pack }
  let 新世界 = worldDef
  for (const [字段, 目录, 标签] of 工作) {
    const 登记项 = []
    for (const item of patch[字段]) {
      const 名称 = 名(item)
      try {
        if (!名称 || 名称.length > 64 || !/^[\p{L}\p{N}][\p{L}\p{N} .·'’_-]*$/u.test(名称) ||
            !列(item?.效果).length || !item.效果.every(对象)) throw new Error('缺少合法名称或结构化效果')
        const 输入 = { ...item, 名: 名称 }
        if (字段 === 'addMoves') 招式登记(输入, 模组, 规则包, 上下文, 环境)
        else if (字段 === 'addArts') 功法登记(输入, 模组, 规则包, 上下文, 环境, mode)
        else 物品登记(输入, 模组, 规则包, 环境, mode, 字段 === 'addGear')
        登记项.push(输入)
      } catch (error) {
        validationWarnings.push(标签 + '「' + (名称 || '未命名') + '」未登记：' + error.message)
      }
    }
    if (!登记项.length) continue
    changes.push('登记' + 登记项.length + '项' + 标签 + '：' + 登记项.map(名).join('、'))
    新目录[目录] = 合并目录(新目录[目录], 登记项)
    if (字段 === 'addMoves') 新世界 = { ...worldDef, 技能们: 合并目录(worldDef?.技能们, 登记项) }
  }
  if (!generated && !changes.length) return 输出
  const 新正式世界 = 模组.世界?.定义 ?? 模组.世界
  if (新正式世界 !== 正式世界) {
    try {
      const 实际规则 = 解析卡包(候选).包
      if (列(新正式世界.技能们).some(x => !列(实际规则.技能).some(y => 名(x) === 名(y)))) {
        throw new Error('新世界有招式未进入正式导出规则')
      }
    } catch (error) {
      if (generated) throw error
      return { ...输出, changes: [], validationWarnings: [...validationWarnings, error.message] }
    }
  }
  return { card: 候选, worldDef: 新世界, pack: 新目录, changes, validationWarnings, changed: true }
}

export function buildMobileCombatPatch({ card, worldDef, pack, patch }) {
  return 应用({ card, worldDef, pack, patch })
}

export function buildMobileGeneratedCombat({ card, worldDef, pack, characters, playerName }) {
  const patch = Object.fromEntries(分类.map(([字段, 目录]) => [字段, 列(pack?.[目录])]))
  const 交付目录 = { ...pack, ...Object.fromEntries(分类.map(([, 目录]) => [目录, []])) }
  return 应用({ card, worldDef: { ...worldDef, 技能们: [] }, pack: 交付目录, patch, generated: true, characters, playerName })
}
