import {readFileSync} from 'node:fs'

export function 匹配旧包ID(项, 旧ID) {
  const 有效ID = 值 => (typeof 值 === 'string' && 值.length > 0) || (typeof 值 === 'number' && Number.isFinite(值))
  return !!项 && typeof 项 === 'object' && 有效ID(项.id) && 有效ID(旧ID) && String(项.id) === String(旧ID)
}
import vm from 'node:vm'

const scripts = new Map()
function load(context, name) {
  if (!scripts.has(name)) scripts.set(name, new vm.Script(readFileSync(new URL('./prototype/' + name + '.js', import.meta.url), 'utf8'), {filename: name + '.js'}))
  scripts.get(name).runInContext(context)
}

const 模式选择上下文 = vm.createContext({})
模式选择上下文.window = 模式选择上下文
模式选择上下文.global = 模式选择上下文
load(模式选择上下文, '模式选择')
const 模式选择 = 模式选择上下文.模式选择

export const 初始玩法包文件 = Object.freeze(Object.fromEntries(模式选择.全部().map(({id}) => {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id || '')) throw new Error('玩法模式标识无效')
  return [id, `data/${id}/battle-pack.json`]
})))

export function 初始条目基线(entries) {
  const context = vm.createContext({})
  context.window = context
  load(context, '战包基线')
  return JSON.parse(JSON.stringify(context.战包基线.记(context.战包基线.新基线(), [], entries,
    entries.map(entry => entry.id), {什么时候: new Date().toISOString()})))
}

function 自定义玩法包(card, 玩法) {
  const 后缀 = 玩法.slice('custom:'.length), 表 = card?.战斗模组?.自定义包
  if (!后缀 || !Array.isArray(表)) throw new Error('自定义玩法包未匹配：' + 玩法)
  const 匹配 = 表.filter(项 => 匹配旧包ID(项, 后缀))
  if (匹配.length !== 1) throw new Error('自定义玩法包未唯一匹配：' + 玩法)
  const 包 = card?.战斗模组?.包覆盖
  if (!包 || typeof 包 !== 'object' || Array.isArray(包) || !Object.keys(包).length) throw new Error('自定义玩法包为空：' + 玩法)
  return 包
}

export function 初始玩法内容(card, config) {
  if (config.玩法 === 'none') return null
  const 自定义 = typeof config.玩法 === 'string' && config.玩法.startsWith('custom:')
  const 通用默认 = config.玩法 === 'generic'
  let 模式 = config.玩法, 包
  if (通用默认) {
    /* 通用默认世界：不另存初始包文件；和导出/装卡同一条取包判据，
       从 `战斗模组.世界` 用 `自由包.翻译` 现编译。 */
    模式 = 'generic'
    包 = null
  } else if (自定义) {
    包 = 自定义玩法包(card, config.玩法)
    模式 = card?.战斗模组?.模式
    if (typeof 模式 !== 'string' || !模式) throw new Error('自定义玩法缺少战斗模式：' + config.玩法)
  } else {
    if (!Object.hasOwn(初始玩法包文件, config.玩法)) throw new Error('未注册的初始玩法')
    包 = JSON.parse(readFileSync(new URL('./' + 初始玩法包文件[config.玩法], import.meta.url), 'utf8'))
  }
  const context = vm.createContext({})
  context.window = context; context.global = context
  load(context, '接口登记')
  for (const name of ['pk-图鉴', 'pk-招式', 'pk-特性', 'pk-道具', 'pk-状态', 'pk-规则', 'pk-学习']) load(context, 'data/' + name)
  for (const name of context.接口登记.载入顺序) load(context, name)
  if (通用默认) {
    if (!card?.战斗模组?.世界) throw new Error('通用默认世界未写入战斗模组.世界')
    const 选包 = context.战斗进卡 && context.战斗进卡.选包
    if (typeof 选包 !== 'function') throw new Error('缺少战斗进卡.选包，不能编译通用默认世界')
    包 = 选包(card, {})
    if (!包) throw new Error('通用默认世界编译失败：选包没有返回规则包')
  }
  const plan = context.战斗进卡.计划(card, {模式, 包, 队伍: [],
    卡型: config.呈现 === 'galgame' ? 'galgame' : '一般', 装全量技能: false})
  const errors = (plan.问题 || []).filter(item => item.级别 === '红')
  if (errors.length) throw new Error((自定义 ? '自定义玩法校验失败：' : '') + errors.map(item => item.话).join('；'))
  if (!plan.条目.length || !plan.变量.length) throw new Error('玩法生成结果不完整')
  const vars = {format: 'eleckoi-card-studio/variables', version: 1, name: card.name, schemaCode: '', objects: [], variables: []}
  for (const item of plan.变量) {
    for (const key of ['小', '大']) if (item[key] !== undefined && !Number.isFinite(Number(item[key]))) throw new Error('变量范围无效：' + item.名)
    if (item.小 !== undefined && item.大 !== undefined && Number(item.小) > Number(item.大)) throw new Error('变量范围倒置：' + item.名)
    const result = context.变量接口.ensure(vars, item)
    if (!result.ok || !result.新建) throw new Error('初始变量重复或无效：' + item.名)
    result.变量.id = 'initial-var-' + vars.variables.length
  }
  if (模式 === 'cultivation') {
    const 修仙开局变量 = [
      { 名: '主角_名', 类型: 'string', 初值: '', 说明: '玩家开局所取道号或姓名（由问道开局界面写入）' },
      { 名: '主角_性别', 类型: 'string', 初值: '', 说明: '玩家开局所选性别（男/女）' },
      { 名: '主角_灵根', 类型: 'string', 初值: '', 说明: '玩家开局所选修仙资质与五行灵根（如：真灵根·木水）' },
      { 名: '主角_属性点', 类型: 'string', 初值: '{}', 说明: '玩家开局分配的先天根骨属性点（JSON）' },
      { 名: '主角_天赋', 类型: 'string', 初值: '', 说明: '玩家开局所选先天命格词条' },
      { 名: '主角_出身', 类型: 'string', 初值: '', 说明: '玩家开局所选出身背景' },
      { 名: '主角_功法', 类型: 'string', 初值: '', 说明: '玩家开局所选初始入门功法' },
      { 名: '主角_难度', 类型: 'string', 初值: '普通', 说明: '玩家开局所选历练难度（简单/普通/困难/地狱）' },
      { 名: '玩家角色说明', 类型: 'string', 初值: '', 说明: '玩家开局汇总角色设定，供剧情与 NPC 称呼承接' },
      { 名: '玩家角色说明已确认', 类型: 'string', 初值: '', 说明: '程序标记：问道开局建角已完成（1 表示已确认）' }
    ]
    for (const item of 修仙开局变量) {
      if (vars.variables.some(v => v && (v.title === item.名 || v.名 === item.名))) continue
      const result = context.变量接口.ensure(vars, item)
      if (result.ok && result.新建) result.变量.id = 'initial-var-' + vars.variables.length
    }
  }
  const entries = plan.条目.map((entry, index) => {
    const trigger = context.宝可梦卡.注入转触发字段(entry.注入, entry.flags, entry.别名)
    return {id: 'initial-gameplay-' + (index + 1), short: 'CG' + (index + 1), title: entry.标题,
      body: entry.正文, board: entry.板, sub: entry.子, content: entry.内容,
      flags: trigger.flags, aliases: trigger.别名, hint: entry.hint || '', importance: 5, mod: '战'}
  })
  const baseline = context.战包基线.记(context.战包基线.新基线(), [], entries, entries.map(entry => entry.id), {什么时候: new Date().toISOString()})
  // 核心生成器返回宿主字段，工程编辑器使用驼峰字段；仅在此边界转换。
  const rules = [context.战斗进卡.剥声明正则]
  if (config.玩法 === 'pokemon') rules.push(context.宝可梦面板.剥块正则())
  const regex = {format: 'eleckoi-card-studio/regex', version: 1, rules: rules.map(rule => {
    if (!rule || !rule.id || !rule.pattern) throw new Error('玩法输出协议缺少配套正则')
    const {display_only, prompt_only, run_on_edit, ...rest} = rule
    return {...rest, displayOnly: !!(rule.displayOnly ?? display_only),
      promptOnly: !!(rule.promptOnly ?? prompt_only), runOnEdit: !!(rule.runOnEdit ?? run_on_edit)}
  })}
  return JSON.parse(JSON.stringify({entries, vars, regex, baseline, options: plan.选项, environment: plan.环境, issues: plan.问题}))
}
