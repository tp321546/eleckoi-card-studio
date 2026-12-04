import { 设计原文战斗方案, 应用原文首战招式, 原文首战独占名单 } from './lib-one-click-battle-plan.mjs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createContext, runInContext } from 'node:vm'
import { isDeepStrictEqual } from 'node:util'
import { 展开人物战斗配置 } from './lib-player-png-projection.mjs'
import { 发现修仙首导请求, 建议修仙首导, 采纳修仙首导, 接正式修仙预设, 采纳修仙导航, 可达地点, 采纳作者破境补充 } from './lib-one-click-studio-cultivation.mjs'

import { 发现修仙工艺请求, 编修仙工艺, 工艺配置读回 } from './lib-one-click-studio-cultivation-craft.mjs'

import { 发现物品绑定请求, 编物品绑定 } from './lib-one-click-studio-battle-items.mjs'
import { 发现功法请求, 编功法书 } from './lib-one-click-studio-battle-growth.mjs'
import { 发现人物战斗请求, 编人物战斗档 } from './lib-one-click-studio-combatants.mjs'
import { 发现修仙文章经济, 编修仙文章经济, 查工艺成品词条 } from './lib-one-click-studio-battle-economy.mjs'
import { 需要设计大世界人物, 编大世界人物档 } from './lib-one-click-studio-npc-design.mjs'

const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 名称 = x => 文(typeof x === 'string' ? x : x?.名)
const 是人物 = e => e.board === 'entity' && /^person(?:_|$)/.test(e.sub)
const 语义 = {
  generic: '使用当前工作室已编译的通用世界。作者人物只用本世界已登记的属性、等级、成长和道具字段。普通对话不是战斗动作；目标、行动与结果以程序当前战斗确认和通用引擎结果为准。',
  pokemon: '开赛按已登记目标、物种和队伍。战中只有合法动作指令和本次程序确认改变状态。击倒一只不代表全队战败；认输、撤离及待处置不当胜利奖励。',
  cultivation: '修为、境界与角色属性按本修仙世界已登记的规则填写。角色招式来自当前修仙包或作者已登记招式，自然语言不发招。沿修仙终局规则核对击杀、投降、撤退、败北、未决和环境终止。奖励由同场已确认终局和程序规则决定。'
}
const 不存在 = (项目, 说明) => ({ 项目, 说明 })
const 缓存 = new Map()

async function 读运行时(根) {
  if (!缓存.has(根)) {
    const box = { console }
    box.window = box
    createContext(box)
    runInContext(await readFile(join(根, 'prototype/data/战斗运行时.js'), 'utf8'), box)
    runInContext(box.__战斗运行时, box)
    runInContext(await readFile(join(根, 'prototype/战斗进卡.js'), 'utf8'), box)
    const { 取配置: 校验作者图 } = await import(pathToFileURL(join(根, 'tools/普通剧情配置.mjs')).href)
    const { 解析卡包 } = await import(pathToFileURL(join(根, 'tools/出总页.mjs')).href)
    const 实 = { box, 解析卡包, 校验作者图 }
    缓存.set(根, 实)
  }
  return 缓存.get(根)
}

function 确认身份(当前, 读到) {
  if (!当前?.project || !当前.vault || 当前.project !== 读到?.project || 当前.vault !== 读到?.vault) {
    throw Error('当前工作室不是本次战斗配置的工程')
  }
}

async function 读取(请求, 当前) {
  const [全, 卡, 开场, 图, 变量] = await Promise.all([
    请求('/api/state'), 请求('/api/card'), 请求('/api/openings'), 请求('/api/storymap'), 请求('/api/variables')
  ])
  for (const 归属 of [全, 卡, 开场]) 确认身份(当前, 归属)
  return { 卡: 卡.card, 修订: 卡.revision, 呈现: 全.创建配置?.呈现 || 图.图?.模式, 开场: 开场.openings, 图: 图.图, 图修订: 图.图保存标识,
    条目: 列(全.entries), 变量: 列(变量.vars?.variables).filter(v => v.enabled !== false) }
}

function 取人物(快照) {
  return [...new Set([...Object.keys(快照.卡?.角色 || {}),
    ...列(快照.图?.节点).flatMap(n => 列(n.人物).map(名称)),
    ...快照.条目.filter(是人物).flatMap(x => [x.title.replace(/^人物[·：:]/, ''), ...列(x.aliases)])].filter(Boolean))]
}

function 宝可梦单位(实, u, 我方) {
  const D = 实.宝可梦数据
  const 图 = D.查图鉴(u?.物种 || u?.原名 || u?.名)
  if (!图 || !Number.isInteger(u.等级) || u.等级 < 1 || u.等级 > 150) throw Error('物种或等级无效：' + 名称(u))
  const 招式 = 列(u.招式).map(名称)
  if (招式.length > 4 || new Set(招式).size !== 招式.length || (我方 && !招式.length)) throw Error('出战招式应在合法上场数量内')
  for (const 名 of 招式) {
    const 招 = D.查招式(名)
    if (!招 || 实.宝可梦学习?.评估(图.id, 招.id).资格 !== '可学') throw Error('当前物种的原作招式资格不足：' + 名)
  }
  if (u.特性 && !D.查特性(名称(u.特性))) throw Error('未登记特性：' + 名称(u.特性))
  return 图
}

function 当前元素可用(单位, 元素, 模组, 必填) {
  const 值 = Array.isArray(单位.元素) ? 单位.元素 : 单位.元素 ? [单位.元素] : []
  const 双 = (模组.世界?.定义?.战斗规则?.允许双属性 ?? 模组.允许双属性) === true
  return (!必填 || 值.length > 0) && 值.length <= (双 ? 2 : 1) && new Set(值).size === 值.length &&
    (!元素.length || 值.every(名称 => 元素.includes(名称)))
}
function 当前招式可用(招库, m) {
  const 名 = 名称(m) || 文(m?.id)
  return !!名 && 招库.some(x => 名称(x) === 名 || x.id === 名)
}

function 修仙单位(u, 包, 模组) {
  const 元素 = 列(包.属性系?.项).map(x => 名称(x))
  const 招库 = [...列(包.技能), ...列(模组.招式表?.表)]
  if (!名称(u) || !Number.isInteger(u.等级) || u.等级 < 1 || u.等级 > (包.成长?.上限 || 36) ||
      !当前元素可用(u, 元素, 模组, true) || !列(u.招式).length || 列(u.招式).some(m => !当前招式可用(招库, m))) {
    throw Error('修仙人物缺少合法名字、境界等级、元素或登记招式：' + 名称(u))
  }
}

function 通用单位(u, 包, 模组) {
  const 元素 = 列(包.属性系?.项).map(名称)
  const 招库 = [...列(包.技能), ...列(模组.招式表?.表)]
  const { 下限 = 1, 上限 = 60 } = 包.成长 || {}
  if (!名称(u) || !Number.isInteger(u.等级) || u.等级 < 下限 || u.等级 > 上限 ||
      !当前元素可用(u, 元素, 模组, false) || 列(u.招式).some(m => !当前招式可用(招库, m))) {
    throw Error('通用战斗人物的名字、等级、元素或已选招式不符合当前世界：' + 名称(u))
  }
}

function 宝可梦开场可用(实, 开场, 图, 模组) {
  const 公开 = 列(开场?.items).filter(x => x.pokemon?.公开 !== false)
  if (开场?.enabled === false || !公开.length || (开场.defaultId && !公开.some(x => x.id === 开场.defaultId))) {
    throw Error('未找到有效的公开宝可梦开场')
  }
  for (const x of 公开) {
    if (!文(x.content) || !x.id) throw Error('开场缺少原有正文或编号')
    const p = x.pokemon
    if (!p?.训练家 || !['必填', '选填', '作者固定'].includes(p.训练家.名字?.方式) ||
        (p.训练家.名字?.方式 === '作者固定' && !文(p.训练家.名字.值))) throw Error('开场未接好训练家登记')
    const 有节点 = id => 列(图?.节点).some(n => n.id === id)
    if (p.起始节点 && (图?.普通剧情桥?.启用 !== true || !有节点(p.起始节点))) throw Error('宝可梦开场起始节点不可用')
    if (p.领取起点 && !p.领取事件) throw Error('领取起点缺少领取事件')
    if (p.队伍 === '继承') {
      if (Object.hasOwn(x.vars || {}, '队伍_档') || !列(模组.队伍).length) throw Error('继承开场需要有效作者队伍')
    } else if (p.队伍 === '指定') {
      let 队 = x.vars?.队伍_档
      if (typeof 队 === 'string') 队 = JSON.parse(队)
      if (!Array.isArray(队) || !队.length || 队.length > 6) throw Error('指定开场需要 1 至 6 只伙伴')
      队.forEach(u => 宝可梦单位(实, u, true))
    } else if (p.队伍 === '空队') {
      const 节点们 = 列(图?.节点).map(n => n.id), 起点 = p.领取起点 || p.起始节点 || 图?.起点
      if (图?.普通剧情桥?.启用 !== true || !节点们.includes(起点) || !节点们.includes(p.领取事件) || 起点 === p.领取事件 ||
          !列(p.领取候选).length || p.领取候选.some(n => !实.宝可梦数据.查图鉴(n))) {
        throw Error('空队开场缺少合法领取流程和图鉴候选')
      }
      for (const k of ['队伍_档', '盒子_档']) {
        const v = x.vars?.[k]
        const 筹 = typeof v === 'string' ? JSON.parse(v) : v
        if (筹 != null && (!Array.isArray(筹) || 筹.length)) throw Error('空队开场仍带已指定伙伴')
      }
    } else throw Error('开场队伍方式无效')
    if (p.领取事件 && p.队伍 !== '空队') throw Error('领取开场应从空队进入')
  }
}

function 检查(实, 已解析, 快照, 玩法) {
  const { 卡, 开场, 图 } = 快照, 缺项 = []
  let 模组
  try { 模组 = 展开人物战斗配置(卡.战斗模组, 玩法) }
  catch (e) { return [不存在('人物战斗档', e.message)] }
  const 队 = 列(模组.队伍), 敌 = 列(模组.敌)
  const 查 = (项目, f) => { try { f() } catch (e) { 缺项.push(不存在(项目, e.message)) } }
  if (模组.启用 === false) return [不存在('玩法模板', '作者已停用战斗')]
  if (玩法 === 'pokemon') {
    查('宝可梦原作约束', () => {
      if (模组.包覆盖 || Object.hasOwn(模组.可改 || {}, '战斗.公式') || Object.hasOwn(模组.可改 || {}, '战斗.管线')) throw Error('规则包或底层公式被覆盖')
      if (模组.训练家配置) 实.训练家登记.规范配置(模组.训练家配置)
      if (模组.mod && 实.Mod层.校验(模组.mod).some(x => x.级别 === '红')) throw Error('Mod 配置需要核对')
      实.宝可梦奖励.配置(模组.奖励配置, 实.宝可梦数据.馈赠?.神兽)
    })
    查('实际玩家队伍', () => {
      if (队.length > 6) throw Error('玩家队伍超过六只')
      队.forEach(u => 宝可梦单位(实, u, true))
    })
    查('合法对手与动作', () => {
      const 档 = 列(模组.训练家档案)
      const 其他遭遇 = 列(模组.程序遭遇)
      if (!敌.length && !档.length && !其他遭遇.length) throw Error('没有作者对手或程序遭遇')
      const 红 = 实.战斗进卡.训练家档案问题(档).filter(x => x.级别 === '红')
      if (红.length) throw Error(红.map(x => x.话).join('；'))
      if (其他遭遇.length) {
        const 活 = 其他遭遇.filter(x => !实.开赛入口.不开赛状态(x).关闭)
        if (!敌.length && !档.length && !活.length) throw Error('现有程序遭遇均设为不开赛')
        const 选项 = { 奖励配置: 模组.奖励配置, 训练家档案: 档, 程序遭遇: 其他遭遇 }
        for (const 候 of 活) {
          const 回执 = 实.开赛入口.校验行(候, 选项)
          if (!回执.好) throw Error(列(回执.红).map(x => x.话).join('；') || '开赛登记未通过')
          const 入 = 实.开赛入口.入口(候, 选项)
          if (入.剧情节点 && !列(图?.节点).some(n => n.id === 入.剧情节点)) throw Error('开赛登记指向不存在的剧情节点')
          if (列(候.敌方队).length > 6) throw Error('程序遭遇超过六只')
          列(候.敌方队).forEach(u => 宝可梦单位(实, u, false))
        }
      }
      敌.forEach(u => 宝可梦单位(实, u, false))
      档.forEach(x => x.队伍.forEach(u => 宝可梦单位(实, u, false)))
    })
    查('开场登记', () => 宝可梦开场可用(实, 开场, 图, 模组))
  } else if (玩法 === 'cultivation') {
    查('修仙角色与对手', () => {
      if (!队.length || !(列(模组.敌方队).length || 敌.length)) throw Error('缺少作者可用队伍或对手')
      ;[...队, ...(列(模组.敌方队).length ? 模组.敌方队 : 敌)].forEach(x => 修仙单位(x, 已解析.包, 模组))
    })
    查('修仙终局', () => {
      if (typeof 实.修仙结束结算?.判定 !== 'function') throw Error('当前运行资源缺少修仙终局结算')
      if (!列(开场?.items).some(x => 文(x.content))) throw Error('尚无可玩的作者开场')
    })
  } else {
    查('通用角色与对手', () => {
      const 对手 = 列(模组.敌方队).length ? 列(模组.敌方队) : 敌
      if (!队.length || !对手.length) throw Error('缺少作者可用队伍或对手')
      ;[...队, ...对手].forEach(x => 通用单位(x, 已解析.包, 模组))
      if (!列(开场?.items).some(x => 文(x.content))) throw Error('尚无可玩的作者开场')
    })
  }
  查('正式装卡计划', () => {
    const 计划 = 实.战斗进卡.计划({ ...卡, 战斗模组: 模组 }, { 模式: 玩法, 包: 已解析.包, 队伍: 队,
      卡型: 图?.模式 === 'galgame' ? 'galgame' : '一般',
      普通剧情图: 图?.普通剧情桥?.启用 === true, 装全量技能: false })
    const 红 = 列(计划.问题).filter(x => x.级别 === '红')
    if (红.length || !列(计划.条目).length || !列(计划.变量).length) throw Error(红.map(x => x.话).join('；') || '装卡计划缺少正式动作或声明')
  })
  if (!['战斗_结果', '战斗_态', '战斗_回合草稿'].every(名 => 快照.变量.some(v => v.title === 名 && v.type === 'string'))) {
    缺项.push(不存在('程序变量', '缺少正式玩法模板自动声明的战斗结果或状态'))
  }
  const 动作标题 = 玩法 === 'pokemon' ? '宝可梦·行动格式' : '战斗·行动与结算格式'
  if (!快照.条目.some(e => e.enabled !== false && e.mod === '战' && e.title === 动作标题)) {
    缺项.push(不存在('程序动作', '缺少正式玩法模板的动作与结算词条'))
  }
  return 缺项
}

function 草稿宝可梦特性(数据, 图鉴, 输入) {
  if (输入 == null || 输入 === '') return {}
  const 名 = 名称(输入)
  const 特性 = 数据.查特性(名)
  if (!特性) throw Error('未登记特性：' + (名 || '无有效名称'))
  const 槽 = ['普', '普2', '隐藏', '特殊'].findIndex(键 => {
    const 原名 = 图鉴?.特性?.[键]
    const 登记 = 原名 && 数据.查特性(原名)
    return 登记 && (登记 === 特性 || (登记.id && 登记.id === 特性.id))
  }) + 1
  if (!槽) throw Error('「' + (图鉴?.名 || '未知物种') + '」不具备特性「' + 特性.名 + '」')
  return { 特性: 特性.名, 特性槽: 槽 }
}

/* 一键首战先核对正式模组和原文，缺项才读取独立的作者首战确认。 */
function 首战阵容授权(快照, 作者原文, 首战补充) {
  const 模组 = 快照.卡.战斗模组
  const 已配 = { 队伍: 列(模组.队伍), 敌: 列(模组.敌方队).length ? 列(模组.敌方队) : 列(模组.敌) }
  const 待补 = ['队伍', '敌'].filter(k => !已配[k].length)
  const 人物 = new Set(取人物(快照))
  const 词条人 = 快照.条目.filter(是人物).map(x => {
    const 名 = x.title.replace(/^人物[·：:]/, '')
    return { 名, 别名: [名, ...列(x.aliases)], id: x.id || 名 }
  })
  function 归属名称(原词, 方) {
    const 名 = 原词.replace(/^「([^」]+)」$/, '$1').trim()
    const 记录 = 词条人.filter(x => x.别名.includes(名))
    if (记录.length === 1) return 记录[0].名
    if (记录.length > 1) return ''
    if (人物.has(名)) return 名
    // 原文明确命名的对手可以只是战斗单位，无需新建人物词条。
    // 仅从首战敌方名单或明确敌我陈述调用；模糊概称交作者确认。
    return 方 === '敌' && /^[\p{L}\p{N}·-]{2,24}$/u.test(名) &&
      !/^(?:敌方|敌人|无人|无|无对手|对手|不明|待补|视情况)$|待定|未知|不详|随机|任选|任意|未确定|尚未|可能|某个|任一|或|等$|看情况|不知道|不确定|未选|未登记|没有决定|再决定|无安排|暂不设|不要设/.test(名) ? 名 : ''
  }
  function 人物键(名) {
    const 唯一 = 词条人.filter(x => x.别名.includes(名))
    return 唯一.length === 1 ? 唯一[0].id : 名
  }
  const 队伍标题 = /^(?:(?:开局|首战|本场)(?:的)?(?:玩家队伍|我方队伍|我方成员|我方)|(?:玩家队伍|我方队伍|我方成员))$/
  const 敌方标题 = /^(?:(?:开局|首战|本场)(?:的)?(?:敌方队伍|敌方成员|敌方|战斗对手|对手|敌人)|(?:敌方队伍|敌方成员|敌方))$/
  const 名单 = { 队伍: [], 敌: [] }
  const 入列 = { 队伍: new Set(), 敌: new Set() }
  const 离队 = new Set()
  for (const 段 of 文(作者原文).split(/[\r\n。！？；]+/)) {
    const 行 = 段.trim().replace(/^(?:#{1,6}|[-*])\s+/, '')
    const 独占 = 原文首战独占名单(行)
    if (独占) {
      名单[独占.方].push(独占.名们.map(名 => 归属名称(名, 独占.方)))
      continue
    }
    const 明示 = 行.match(/^(?:【([^】]+)】\s*[:：]?\s*|([^:：]+)[:：]\s*)(.+)$/)
    if (明示) {
      const 标题 = (明示[1] || 明示[2]).trim()
      const 类 = 队伍标题.test(标题) ? '队伍' : 敌方标题.test(标题) ? '敌' : ''
      if (!类) continue
      const 名们 = 明示[3].split(/[、，,｜|]/).map(x => 归属名称(x.trim(), 类))
      名单[类].push(名们)
      continue
    }
    const 退 = 行.match(/^(.+?)(?:在)?(?:首战|本场|开局)(?:开始)?(?:前|中)?(?:离开|退出|不加入)(?:我方|玩家)队伍$/)
    if (退) {
      const 名 = 归属名称(退[1], '队伍')
      if (名) 离队.add(名)
      continue
    }
    const 加 = 行.match(/^(.+?)在(?:首战|本场|开局)(?:中)?加入(?:我方|玩家)队伍$/)
    const 任 = 行.match(/^(.+?)(?:是|为)(?:首战|本场|开局)(?:的)?(我方成员|玩家队友|战斗对手|敌方成员|敌人)$/)
    if (加 || 任) {
      const 类 = 加 || /我方|队友/.test(任[2]) ? '队伍' : '敌'
      const 名 = 归属名称((加 || 任)[1], 类)
      if (名) 入列[类].add(名)
      else 名单[类].push([''])
    }
  }
  const 授权 = {}
  const 有误 = new Set()
  for (const 类 of 待补) {
    const 定 = 名单[类][0]
    if (定 && (!定.length || 定.some(x => !x) || new Set(定).size !== 定.length ||
        名单[类].some(x => x.length !== 定.length || x.some((名, i) => 名 !== 定[i])) ||
        [...入列[类]].some(名 => !定.includes(名)))) 有误.add(类)
    const 已声明 = 定 || (入列[类].size ? [...入列[类]] : 列(首战补充?.[类]))
    if (!已声明.length || (类 === '队伍' && 已声明.some(名 => 离队.has(名)))) 有误.add(类)
    授权[类] = 已声明
  }
  const 我方 = 授权.队伍 || 已配.队伍.map(名称)
  const 敌方 = 授权.敌 || 已配.敌.map(名称)
  const 敌方键 = new Set(敌方.map(人物键))
  if (我方.some(名 => 敌方键.has(人物键(名)))) 待补.forEach(k => 有误.add(k))
  return { 授权, 待确认: [...有误] }
}

function 修仙草稿等级(值, 模组, 实) {
  if (!值 || typeof 值 !== 'object' || Array.isArray(值) || !Number.isSafeInteger(值.层)) return 值
  const 境界们 = 模组.世界?.定义?.成长?.段们 || 实.修为?.取段们?.()
  if (!Array.isArray(境界们)) return 值
  const i = 境界们.findIndex(x => 文(x.名) === 文(值.名))
  if (i < 0 || 值.层 < 1 || 值.层 > 境界们[i].层) return 值
  const 前缀 = 境界们.slice(0, i)
  if (前缀.some(x => !Number.isSafeInteger(x.层) || x.层 < 1)) return 值
  return 前缀.reduce((sum, x) => sum + x.层, 值.层)
}

function 采纳草稿(快照, 草, 玩法, 实, 授权 = {}) {
  const 卡 = structuredClone(快照.卡), 模组 = 卡.战斗模组
  const 开场 = structuredClone(快照.开场)
  const 人物 = new Set(取人物(快照))
  for (const k of ['队伍', '敌', ...(玩法 === 'pokemon' ? ['训练家档案'] : [])]) {
    if (列(模组[k]).length || (k === '敌' && 列(模组.敌方队).length) || !列(草?.[k]).length) continue
    const 角色键 = (玩法 !== 'pokemon' && k === '队伍') || k === '训练家档案'
    if (角色键 && 草[k].some(u => !人物.has(名称(u)))) throw Error('战斗角色须对应当前作品已登记人物')
    if (玩法 !== 'pokemon') {
      const 作者 = 授权[k] || []
      const 草稿 = 草[k].map(名称)
      if (草稿.length !== 作者.length || new Set(草稿).size !== 草稿.length ||
          草稿.some(名 => !作者.includes(名))) throw Error('模型给出的阵容与本方作者授权不一致')
    }
    const 本方 = 玩法 === 'pokemon' ? 草[k] : 授权[k].map(名 => 草[k].find(x => 名称(x) === 名))
    const 单位 = ({ 名, 原名, 物种, 等级, 元素, 招式, 特性 }) => {
      const 数据 = 玩法 === 'pokemon' ? 实.宝可梦数据 : null
      const 图鉴 = 数据 ? 数据.查图鉴(物种 || 原名 || 名) : null
      const 规则等级 = 玩法 === 'cultivation' ? 修仙草稿等级(等级, 模组, 实) : 等级
      return { 名: 图鉴?.名 || 名, 原名: 图鉴?.原名 || 原名, 物种: 图鉴?.原名 || 物种,
        等级: 规则等级, 元素, 招式: 列(招式).map(名称),
        ...(数据 ? 草稿宝可梦特性(数据, 图鉴, 特性) : {}) }
    }
    模组[k] = k === '训练家档案' ? 本方.map(({ 名, 等级, 队伍, 身份 }) => (
      { 名, 等级, 队伍: 列(队伍).map(单位), 身份 }
    )) : 本方.map(单位)
  }
  if (玩法 === 'pokemon' && 模组.队伍?.length) {
    for (const x of 列(开场?.items)) if (!x.pokemon && x.id && 文(x.content) && !x.party && !Object.hasOwn(x.vars || {}, '队伍_档')) {
      x.pokemon = { 公开: true, 队伍: '继承', 训练家: { 名字: { 方式: '必填', 值: '' } } }
    }
  }
  return { ...快照, 卡: JSON.parse(JSON.stringify(卡)), 开场 }
}

async function 保存适配候选(请求, 当前, 原, 候选, 同批新条目) {
  const 提交前 = await 读取(请求, 当前)
  const 判内容 = e => [e.id, e.short, e.board, e.sub, e.title, e.visibility, 文(e.body), 文(e.digest),
    e.content?.mode || 'plain_text', e.content?.role || 'standard']
  const 新条变更 = [...同批新条目.values()].some(e => {
    const 实 = 提交前.条目.find(条 => 条.id === e.id)
    return !实 || 实.enabled === false || !isDeepStrictEqual(判内容(实), 判内容(e))
  })
  const 差异 = [
    提交前.修订 !== 原.修订 && '卡片', 提交前.图修订 !== 原.图修订 && '导图',
    !isDeepStrictEqual(提交前.变量, 原.变量) && '变量', !isDeepStrictEqual(提交前.开场, 原.开场) && '开场',
    新条变更 && '本次新增词条的读回', !isDeepStrictEqual(提交前.条目.filter(e => !同批新条目.has(e.id)), 原.条目) && '已有作者词条',
  ].filter(Boolean)
  if (差异.length) throw Error('战斗配置依据已变化，保留现有作者数据：' + 差异.join('、'))
  const expectedProject = 当前.project, expectedVault = 当前.vault
  const 保存 = []
  if ([...同批新条目.values()].some(x => x.board === 'entity' && x.sub === 'item_plain')) 保存.push('原文工艺成品词条')
  if (候选.图 !== 原.图) {
    const r = await 请求('/api/storymap', { project: expectedProject, vault: expectedVault,
      图: 候选.图, 期望图保存标识: 原.图修订, 核验玩家剧情选择: true })
    确认身份(当前, r)
    if (r.ok !== true || !r.图保存标识) throw Error('工作室未确认保存原文导航')
    保存.push('原文导航')
  }
  if (!isDeepStrictEqual(原.卡, 候选.卡)) {
    const r = await 请求('/api/card', { card: 候选.卡, expectedProject, expectedVault, expectedRevision: 原.修订 })
    if (r.ok !== true) throw Error('工作室未确认保存战斗模组')
    保存.push('战斗模组')
  }
  if (!isDeepStrictEqual(原.开场, 候选.开场)) {
    const 最新 = await 请求('/api/openings')
    确认身份(当前, 最新)
    if (!isDeepStrictEqual(最新.openings, 原.开场)) throw Error('开场已变化，保留最新开场；战斗模组已保存，可重试登记')
    const r = await 请求('/api/openings', { openings: 候选.开场, expectedProject, expectedVault })
    if (r.ok !== true) throw Error('工作室未确认保存开场')
    保存.push('开场登记')
  }
  return 保存
}

// 物品与功法先登记，人物档只引用在本作品中能够解析的条目。
function 战斗资料步骤(快照, 原文, 玩法, 人物原文, 原文实体) {
  if (玩法 !== 'cultivation' && 玩法 !== 'generic') return []
  const 步骤 = [
    ['物品与装备', 发现物品绑定请求, 编物品绑定],
    ...(玩法 === 'cultivation' ? [['功法书', 发现功法请求, 编功法书]] : []),
    ['人物战斗档', 发现人物战斗请求, 编人物战斗档],
  ]
  return 步骤.map(([名称, 发现, 编写]) => ({ 名称, 编写, 请求: 发现(快照, 名称 === '人物战斗档' ? 人物原文 : 原文, 玩法,
      名称 === '人物战斗档' ? 原文实体 : undefined, 原文) }))
    .filter(项 => 项.请求.length)
}

export async function 工作室战斗适配({ 工作室根, 当前, 请求, 玩法, 作者原文, 生成战斗草稿, 一键任务ID, 允许补充战斗设计,
  首战确认, 原文实体, 允许拟定制作参数, 作者破境补充, 旧首战草稿, 读人物阶段 }) {
  if (!Object.hasOwn(语义, 玩法)) return { 完成: false, 缺项: [不存在('玩法适配', '所选玩法无已登记战斗适配')] }
  const { box, 解析卡包, 校验作者图 } = await 读运行时(工作室根)
  const 原 = await 读取(请求, 当前)
  const 解析 = 解析卡包(原.卡)
  if (解析?.id !== 玩法) return { 完成: false, 缺项: [不存在('玩法模板', '当前工程未使用所选的正式玩法包')] }
  const 原缺 = 检查(box, 解析, 原, 玩法)
  const 修仙请求 = 玩法 === 'cultivation' && 发现修仙首导请求(原, 作者原文)
  const 工艺请求 = 玩法 === 'cultivation' ? 发现修仙工艺请求(原, 作者原文) : []
  const 经济请求 = 玩法 === 'cultivation' ? 发现修仙文章经济(原, 作者原文) : null
  const 设计 = 允许补充战斗设计 === true && ['generic', 'cultivation'].includes(玩法)
    ? await 设计原文战斗方案({ 快照: 原, 原文: 作者原文, 玩法, 包: 解析.包, 生成: 生成战斗草稿, 首战确认 }) : null
  const 原文首战招式 = 设计?.原文首战招式 || []
  const 人物原文 = 设计?.补充原文 ? 作者原文 + '\n' + 设计.补充原文 : 作者原文
  const 步骤 = 战斗资料步骤(原, 作者原文, 玩法, 人物原文, 原文实体)
  const 大世界人物 = 需要设计大世界人物(原, 玩法, 允许补充战斗设计, 原文实体)
  const 同批新条目 = new Map()
  async function 登记作者词条(条目) {
    const 回 = await 请求('/api/create', { ...条目, project: 当前.project, vault: 当前.vault })
    确认身份(当前, 回)
    if (回.reused === false && 回.entry?.id && !原.条目.some(e => e.id === 回.entry.id)) 同批新条目.set(回.entry.id, 回.entry)
    return 回.entry
  }
  const 设计阶段 = []
  if (设计) {
    for (const [来源, 名称] of [['AI补充战斗设计', 'AI 补充战斗设计'], ['作者首战确认', '作者首战确认']]) {
      const 依据 = 设计.依据.filter(x => x.来源 === 来源)
      const 缺项 = 设计.缺项.filter(x => x.项目 === 来源)
      if (依据.length || 缺项.length) 设计阶段.push({ 名称, 依据, 缺项 })
    }
  }
  const 共享 = {}
  const 要模型功法 = 步骤.some(x => x.名称 === '功法书')
  if (经济请求 || 大世界人物 || 要模型功法 || 原文首战招式.length) {
    // 只共享无状态的效果定义。作品快照和作者实例由本次请求单独传入。
    if (!box.效果库) runInContext(await readFile(join(工作室根, 'prototype/效果库.js'), 'utf8'), box)
    if (!box.功法库) runInContext(await readFile(join(工作室根, 'prototype/功法库.js'), 'utf8'), box)
    if (要模型功法) {
      共享.功法库 = await 请求('/api/techniquelib')
      共享.效果实例库 = await 请求('/api/effectlib')
    }
  }
  if (大世界人物 || 原文首战招式.length) {
    if (!box.招式表) runInContext(await readFile(join(工作室根, 'prototype/招式表.js'), 'utf8'), box)
  }
  if (大世界人物) {
    if (!box.物品绑定) runInContext(await readFile(join(工作室根, 'prototype/物品绑定.js'), 'utf8'), box)
  }
  if (经济请求) {
    if (!box.自由包) runInContext(await readFile(join(工作室根, 'prototype/自由包.js'), 'utf8'), box)
    if (!box.制作配置界面) runInContext(await readFile(join(工作室根, 'prototype/制作配置界面.js'), 'utf8'), box)
  }
  if (!原缺.length && !修仙请求 && !工艺请求.length && !经济请求 && !步骤.length && !设计阶段.length && !大世界人物 &&
      !(旧首战草稿 && 原文首战招式.length) && 作者破境补充 == null) return { 完成: true, 模式: 玩法, 缺项: [], 结算口径: 语义[玩法], 保存: false }
  async function 编战斗资料(候选, 新建阵营) {
    const 经济 = 经济请求 && 编修仙文章经济({ 快照: 候选, 原文: 作者原文, 请求: 经济请求,
      box, 包: 解析卡包(候选.卡).包, 允许拟定制作参数: 允许拟定制作参数 === true,
      作者阵域冲势: 作者破境补充?.来源 === '作者补充' ? 作者破境补充.作者阵域冲势 : undefined })
    if (经济) 候选 = 经济.快照
    const 成品登记 = []
    if (经济?.成品词条.length) {
      const 作者库 = await 请求('/api/state')
      确认身份(当前, 作者库)
      if (!Array.isArray(作者库.entries)) throw Error('未能读取原作者的工艺成品词条')
      const 当前条目 = 作者库.entries.slice()
      for (const { 登记, 出处 } of 经济.成品词条) {
        const 名 = 登记.title
        const 现有 = 查工艺成品词条(当前条目, 名)
        if (现有.冲突) throw Error('原文工艺成品「' + 名 + '」与最新作者词条冲突，请回原工程核对')
        const 条 = 现有.条目 || await 登记作者词条(登记)
        if (!查工艺成品词条([条], 名).条目) throw Error('工作室未确认登记原文工艺成品「' + 名 + '」')
        if (!现有.条目) 当前条目.push(条)
        成品登记.push({ 名, id: 条.id })
        经济.依据.push({ 项目: '修仙成品词条', 来源: '作者原文', 出处, 名, 词条ID: 条.id })
      }
      候选 = { ...候选, 条目: 当前条目 }
    }
    const 已覆盖 = (经济?.已覆盖 || []).map(文).filter(Boolean)
    const 未覆盖 = 原句 => !已覆盖.some(证据 => 文(原句).includes(证据) || 证据.includes(文(原句)))
    const 余工艺 = 工艺请求.filter(未覆盖)
    const 包 = 解析卡包(候选.卡).包
    let 新工艺 = null
    if (余工艺.length) {
      if (!box.制作配置界面) runInContext(await readFile(join(工作室根, 'prototype/制作配置界面.js'), 'utf8'), box)
      新工艺 = await 编修仙工艺({ 原文: 作者原文, 请求: 余工艺, 快照: 候选, 生成: 生成战斗草稿, box, 包 })
    }
    let 卡 = 新工艺?.卡 || 候选.卡
    const 分项 = [...设计阶段]
    const 成品缺项 = (经济?.缺项 || []).filter(x => x.项目 === '修仙成品词条')
    if (成品缺项.length) 分项.push({ 名称: '修仙成品词条', 依据: [], 缺项: 成品缺项 })
    for (const { 名称, 编写, 请求 } of 步骤) {
      const 待编 = 名称 === '人物战斗档' ? 请求 : 请求.filter(未覆盖)
      if (!待编.length) continue
      const 结果 = await 编写({ 快照: { ...候选, ...共享, 卡 }, 请求: 待编, 原文: 名称 === '人物战斗档' ? 人物原文 : 作者原文, 玩法,
        生成: 生成战斗草稿, box, 包, 新建阵营,
        ...(名称 === '人物战斗档' ? { 原文实体, 原始作品: 作者原文 } : {}) })
      卡 = 结果.卡
      const { 依据, 缺项, 待作者确认 } = 结果
      if (!依据.length && !缺项.length && !待作者确认?.length)
        缺项.push(不存在(名称, '原文要求尚未匹配到可保存的配置，请在原工程核对。'))
      分项.push({ 名称, 依据, 缺项, ...(待作者确认?.length ? { 待作者确认 } : {}) })
    }
    if (大世界人物) {
      const 新人 = await 编大世界人物档({
        快照: { ...候选, 卡 }, 原文: 作者原文, 玩法, 授权: 允许补充战斗设计,
        实体: 原文实体, 包: 解析卡包(卡).包, box, 生成: 生成战斗草稿, 读阶段: 读人物阶段,
        登记: 登记作者词条
      })
      卡 = 新人.卡
      分项.push({ 名称: '大世界人物战斗档', 依据: 新人.依据, 缺项: 新人.缺项 })
    }
    const 作者破境 = 作者破境补充 == null ? null : 采纳作者破境补充({ 快照: { ...候选, 卡 },
      补充: 作者破境补充, 进阶: box.进阶 })
    if (作者破境) {
      卡 = 作者破境.卡
      if (作者破境.依据.length || 作者破境.缺项.length) {
        分项.push({ 名称: '作者破境补充', 依据: 作者破境.依据, 缺项: 作者破境.缺项 })
      }
    }
    return { 候选: { ...候选, 卡 }, 新工艺, 分项, 经济, 作者破境, 成品登记 }
  }
  function 资料回读(资料, 实稿) {
    const 实卡 = 实稿.卡
    const 预期 = 资料.候选.卡
    for (const { 名, id } of 资料.成品登记) {
      if (查工艺成品词条(实稿.条目, 名).条目?.id !== id) throw Error('未确认读取原文工艺成品词条「' + 名 + '」')
    }
    if ((资料.新工艺?.依据.length || 资料.经济?.依据.length) && !isDeepStrictEqual(工艺配置读回(实卡), 工艺配置读回(预期))) {
      throw Error('未确认读取刚保存的修仙配方、成品效果和商货')
    }
    if (资料.经济?.依据.some(x => x.项目 === '开场下品灵石')) {
      const 默认钱账 = 开场 => {
        const 项 = 开场?.defaultId ? 列(开场.items).find(x => x.id === 开场.defaultId) : 列(开场?.items)[0]
        return [项?.id, 项?.vars?.灵石_账]
      }
      if (!isDeepStrictEqual(默认钱账(实稿.开场), 默认钱账(资料.候选.开场))) {
        throw Error('未确认读取刚保存的默认开场灵石账')
      }
    }
    if (资料.经济?.依据.length && !isDeepStrictEqual(实卡.战斗模组.世界, 预期.战斗模组.世界)) {
      throw Error('未确认读取刚保存的修仙世界效果')
    }
    if (资料.作者破境?.依据.length) {
      const 世界ID = 预期.战斗模组.世界.定义.id
      const 取关卡 = 卡 => [卡.战斗模组.世界?.定义?.战斗规则?.关卡,
        列(卡.战斗模组.世界库).find(r => r.id === 世界ID)?.定义?.战斗规则?.关卡]
      if (!isDeepStrictEqual(取关卡(实卡), 取关卡(预期))) throw Error('未确认读取当前作者补充的破境路径与奖励')
    }
    if (!资料.分项.length && !资料.经济?.依据.length) return
    for (const 键 of ['物品绑定', '功法书', '人物战斗档', '招式表', '队伍', '敌']) {
      if (!isDeepStrictEqual(实卡.战斗模组[键], 预期.战斗模组[键])) {
        throw Error('战斗资料保存后读回不一致，请在原工程检查' + 键)
      }
    }
  }
  async function 待作者前保留资料(结果) {
    if (!工艺请求.length && !经济请求 && !步骤.length && !设计阶段.length && !大世界人物 && 作者破境补充 == null) return 结果
    const 资料 = await 编战斗资料(原, [])
    const 保存 = await 保存适配候选(请求, 当前, 原, 资料.候选, 同批新条目)
    资料回读(资料, await 读取(请求, 当前))
    const { 新工艺, 分项, 经济, 作者破境 } = 资料
    return { ...结果, 缺项: [...结果.缺项, ...(新工艺?.缺项 || []), ...分项.flatMap(x => x.缺项)], 保存,
      战斗阶段: 分项, 修仙依据: [...(新工艺?.依据 || []), ...(经济?.依据 || []), ...(作者破境?.依据 || [])],
      待作者确认工艺: !!新工艺?.缺项.length, 待作者确认修仙: !!作者破境?.缺项.length || 结果.待作者确认修仙,
      ...(经济 ? { 经济: { 依据: 经济.依据, 缺项: 经济.缺项 } } : {}) }
  }
  // 宝可梦物种、训练家、队伍和开场继承继续按其专用入口校验。
  const 名单 = !原缺.length || 玩法 === 'pokemon' ? null : 首战阵容授权(原, 人物原文, 设计?.首战补充)
  const 等作者 = (问题 = []) => ({
    完成: false, 模式: 玩法, 结算口径: 语义[玩法],
    待作者确认阵容: true, 保存: false,
    缺项: [...原缺, ...问题, 不存在('首战阵容', '请在本任务工程「规则与玩法 → 战斗规则」确认我方队伍和敌方。'
      + '只有作者明确列出的首战名单或原文明示的首战敌我与入队事实才可补齐；同场、引路、教习和见证不会自动入队。'
      + '明确命名的敌人可作为战斗单位，名字含糊或有离队冲突时请先确认。保存后回到本任务继续。')],
  })
  if (名单 && (设计?.首战冲突 || 名单.待确认.length)) return 待作者前保留资料(等作者())
  if (名单 && !Object.keys(名单.授权).length) return 待作者前保留资料({
    完成: false, 模式: 玩法, 缺项: 原缺, 结算口径: 语义[玩法], 保存: false
  })
  const 首战人物 = Object.values(名单?.授权 || {}).flat()
  const 首战原句 = 文(作者原文).split(/[。！？\r\n]+/u).filter(句 => 首战人物.some(名 => 句.includes(名)))
  const 作者确认 = 设计?.依据.filter(x => x.来源 === '作者首战确认') || []
  const 补充档 = 设计?.依据.filter(x => x.项目 === '人物战斗档' && 首战人物.includes(x.人物)) || []
  // 作者明确关闭补充设计时，名单只挂已有档或本轮经原文逐项核准的字段。
  const 只取原文 = 名单 && 允许补充战斗设计 === false
  const 草 = 只取原文 ? Object.fromEntries(Object.entries(名单.授权).map(([方, 名们]) =>
    [方, 名们.map(名 => ({ 名 }))])) : 原缺.length && typeof 生成战斗草稿 === 'function' ? await 生成战斗草稿({
    提示: 语义[玩法] + ' 仅补尚未配置的队伍、敌或训练家档案。物种和招式用当前规则包登记名；通用没有登记招式时可留空，不能创造招式。JSON 仅含队伍、敌及适用的训练家档案；队伍和敌每项含名、等级、元素、招式或适用的物种。不得创建结算、奖励、公式或手动变量。' +
      (玩法 === 'pokemon' ? ' 宝可梦队伍、敌及训练家档案.队伍中的每只可带可选「特性」字符串；仅填写该物种当前形态图鉴登记的特性原名或中文名。无法确定时省略，程序按正式规则处理，不猜测、不填槽号。'
        : ' 严格使用作者确认名单和原句明示的等级、元素与招式，未写明的优先使用已批准补充档中的字段。只补其中属性，不增加、删除成员或交换阵营。') +
      (作者确认.length ? ' 作者首战确认是作者单独选择的角色，只授权名单，不是原文引句，也未指定人物战斗档。' : ''),
    上下文: { 模式: 玩法, 人物: 名单 ? undefined : 取人物(原), 作者确认名单: 名单?.授权, 缺项: 原缺,
      ...(名单 ? { 首战原句, 已批准补充档: 补充档,
        ...(原文首战招式.length ? { 已有原文招式: 原文首战招式.map(x => ({ 人物: x.人物, 招式: x.招式.map(y => y.名) })) } : {}) } : {}),
      ...(作者确认.length ? { 作者首战确认: 作者确认 } : {}),
      等级范围: 玩法 !== 'pokemon' ? 解析.包.成长 : undefined,
      适用元素: 玩法 !== 'pokemon' ? 列(解析.包.属性系?.项).map(名称) : [],
      登记招式: 玩法 !== 'pokemon' ? 列(解析.包.技能).map(名称) : [] }
  }) : null
  let 候选
  try { 候选 = 原缺.length ? 采纳草稿(原, 草, 玩法, box, 名单?.授权) : 原 }
  catch (e) {
    const 问题 = [不存在('配置草稿', e.message)]
    return 待作者前保留资料(名单 ? 等作者(问题) :
      { 完成: false, 模式: 玩法, 缺项: [...原缺, ...问题], 结算口径: 语义[玩法] })
  }
  if (只取原文) {
    for (const 方 of Object.keys(名单.授权)) {
      for (const 行 of 列(候选.卡.战斗模组[方])) {
        const 同名档 = 列(原.卡.战斗模组.人物战斗档).filter(x => x.名 === 行.名 && x.词条ID)
        if (同名档.length !== 1) continue
        行.人物档ID = 同名档[0].词条ID
        delete 行.招式
      }
    }
  }
  for (const { 阵营, 人物: [名], 词条ID } of 作者确认) {
    const 行 = 列(候选.卡.战斗模组[阵营]).find(x => x.名 === 名)
    if (!行) continue
    const 同ID档 = 列(原.卡.战斗模组.人物战斗档).filter(档 => 档.词条ID === 词条ID && 档.名 === 名)
    if (同ID档.length) {
      Object.assign(行, { 人物档ID: 词条ID })
      for (const 字段 of ['等级', '元素', '招式']) if (同ID档[0][字段] !== undefined) delete 行[字段]
    } else 行.词条ID = 词条ID
  }
  if (原文首战招式.length) {
    const 可以修改 = !!旧首战草稿 || ['队伍', '敌'].some(k => !列(原.卡.战斗模组[k]).length && 列(候选.卡.战斗模组[k]).length)
    if (可以修改) {
      if (候选 === 原) 候选 = { ...原, 卡: structuredClone(原.卡) }
      const 核准 = 应用原文首战招式({ 原模组: 原.卡.战斗模组, 模组: 候选.卡.战斗模组,
        计划: 原文首战招式, 旧首战草稿, 包: 解析.包, 招式表: box.招式表 })
      if (核准.缺项.length) return 待作者前保留资料(等作者(核准.缺项))
      if (核准.依据.length) 设计阶段.push({ 名称: '原文首战招式', ...核准 })
    }
  }
  const 缺项 = 检查(box, 解析, 候选, 玩法)
  const 有档可补 = 步骤.some(x => x.名称 === '人物战斗档')
  if (缺项.length && !有档可补) return 待作者前保留资料(名单 ? 等作者(缺项) :
    { 完成: false, 模式: 玩法, 缺项, 结算口径: 语义[玩法] })
  let 修仙 = null
  if (修仙请求) {
    const 作品 = JSON.parse(await readFile(join(当前.vault, '作品标识.json'), 'utf8'))
    if (作品?.格式 !== 'eleckoi.work-identity/v1' || !/^eleckoi\.work\.v1:[0-9a-f-]{36}$/i.test(作品.作品id || '')) throw Error('无法核对本任务的修仙作品身份')
    const 初始任务 = !!一键任务ID && 作品.作品id === 'eleckoi.work.v1:' + 一键任务ID
    const 原首战卡 = 候选.卡
    let 校验包 = 解析.包, 已接预设 = false
    if (初始任务 && !候选.卡.战斗模组.世界) {
      if (!box.自由包) runInContext(await readFile(join(工作室根, 'prototype/自由包.js'), 'utf8'), box)
      const 种卡 = 接正式修仙预设(候选.卡, 解析.包, box.自由包)
      if (种卡 !== 候选.卡) {
        const 种包 = 解析卡包(种卡)
        const 登记表 = 包 => 包.技能.map(x => [x.id, x.名])
        if (种包.id !== 玩法 || !isDeepStrictEqual(structuredClone(登记表(种包.包)), structuredClone(登记表(解析.包)))) {
          throw Error('一键世界预设没有保留当前包的正式招式编号')
        }
        校验包 = 种包.包
        候选 = { ...候选, 卡: 种卡 }
        已接预设 = true
      }
    }
    const 建议 = await 建议修仙首导(候选, 修仙请求, 作者原文, 生成战斗草稿, 初始任务)
    const 导航 = 采纳修仙导航(候选.图, 建议, 作者原文, 作品.作品id)
    if (导航 !== 候选.图) {
      校验作者图(导航)
      候选 = { ...候选, 图: 导航 }
      建议.地点 = 可达地点(导航)
    }
    if (!box.修仙学招) runInContext(await readFile(join(工作室根, 'prototype/修仙学招.js'), 'utf8'), box)
    修仙 = 采纳修仙首导({ 快照: 候选, 建议, 原文: 作者原文, 作品ID: 作品.作品id, 包: 校验包, 学招: box.修仙学招 })
    候选 = { ...候选, 卡: 已接预设 && !修仙.依据.length ? 原首战卡 : 修仙.卡 }
    const 实际规则 = 解析卡包(候选.卡)
    const 预期规则 = 已接预设 && !修仙.依据.length ? 解析.包 : 校验包
    if (实际规则?.id !== 玩法 || !isDeepStrictEqual(structuredClone(实际规则.包.技能), structuredClone(预期规则.技能))) {
      throw Error('修仙首导只能绑定当前世界的正式招式，不能替换战斗规则')
    }
  }
  const 新建阵营 = ['队伍', '敌'].filter(k => !列(原.卡.战斗模组[k]).length && 列(候选.卡.战斗模组[k]).length)
  const 资料 = await 编战斗资料(候选, 新建阵营)
  const { 新工艺, 分项, 经济, 作者破境 } = 资料
  候选 = 资料.候选
  if (分项.length) {
    const 问题 = 检查(box, 解析卡包(候选.卡), 候选, 玩法)
    if (问题.length) return 待作者前保留资料(等作者(问题))
  }
  const 保存 = await 保存适配候选(请求, 当前, 原, 候选, 同批新条目)
  const 实稿 = await 读取(请求, 当前)
  资料回读(资料, 实稿)
  const 实际包 = 解析卡包(实稿.卡)
  if (实际包?.id !== 玩法) throw Error('保存后实际战斗包与所选模式不一致')
  const 回读缺项 = 检查(box, 实际包, 实稿, 玩法)
  const 原文招式已读 = 原文首战招式.flatMap(项 => 项.招式.map(x => ({ 人物:项.人物, 阵营:项.阵营, 名:x.名 })))
  const 世界战斗 = 实稿.卡.战斗模组
  const 已确认首战 = ['generic', 'cultivation'].includes(玩法) && !回读缺项.length &&
    原文招式已读.every(项 => 列(世界战斗[项.阵营]).some(x => x.名 === 项.人物 && 列(x.招式).includes(项.名)))
  if (修仙?.依据.length) {
    const 读取配置 = 卡 => [卡.战斗模组.修仙学招, 卡.战斗模组.世界?.定义?.战斗规则?.关卡]
    if (!isDeepStrictEqual(读取配置(实稿.卡), 读取配置(候选.卡))) throw Error('未确认读取刚保存的修仙教习与试炼')
  }
  const 待修仙 = [...(修仙?.缺项 || []), ...(新工艺?.缺项 || [])]
  回读缺项.push(...分项.flatMap(x => x.缺项))
  return { 完成: !回读缺项.length && !待修仙.length, 模式: 玩法, 缺项: [...回读缺项, ...待修仙], 保存, 结算口径: 语义[玩法],
    ...(已确认首战 ? { 已确认首战:{ 通过:true, 招式:原文招式已读 } } : {}),
    ...(分项.length ? { 战斗阶段: 分项 } : {}),
    ...(修仙 || 新工艺 || 经济 || 作者破境 ? { 修仙依据: [...(修仙?.依据 || []), ...(新工艺?.依据 || []), ...(经济?.依据 || []), ...(作者破境?.依据 || [])],
      待作者确认修仙: !!修仙?.缺项.length || !!作者破境?.缺项.length, 待作者确认工艺: !!新工艺?.缺项.length } : {}),
    ...(经济 ? { 经济: { 依据: 经济.依据, 缺项: 经济.缺项 } } : {}) }
}
