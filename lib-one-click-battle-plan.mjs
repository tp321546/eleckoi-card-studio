import { 发现人物战斗请求 } from './lib-one-click-studio-combatants.mjs'
import { isDeepStrictEqual } from 'node:util'

const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 名 = x => 文(typeof x === 'string' ? x : x?.名)
const 安全名 = x => /^[\p{L}\p{N}·_-]{1,40}$/u.test(x)
const 转义 = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const 去名引号 = x => 文(x).replace(/^[「『《“](.+)[」』》”]$/u, '$1').trim()
const 不实场景 = /假设|如果|若是|幻觉|梦见|回想|回忆|想象|虚构|没有(?:交战|开战|打起来)|没有出手|未曾|未交战|拒绝(?:交战|战斗|加入|迎战)|不肯|可能|打算|准备日后/u
const 明确交战 = /迎战|开战|交战|交手|应战|对打|已经打起来|出手(?:攻击|袭击)?|扑向|偷袭|袭击|动手攻击|刺向|砍向|发起攻击|挥刀砍|挥剑刺|拔剑(?:相向|对抗)|战成一团/u
const 条件交战 = /如果|假如|倘若|若|只要|一旦|若要|以后|后来|日后|下一(?:次|场)|待到|届时|尚未|没有|并未|未(?:出手|动手|交战)|准备|打算|会(?:攻击|出手|参战)|可以(?:帮|参战|同行)|站在[^，,。]{0,10}(?:旁观|观望)|围观/u
const 实际出手 = /出手|挥(?:刀|剑|杖|棍|拳)|[刺砍劈击]向|猛扑|扑向|(?:拿|持|举|抡|用|使出)[^，,。]{0,22}(?:一击|一拳|一掌|一剑|出招|斩向|刺向|击去|进攻|打过去)/u
const 回击 = /(?:(?:用|使出|仗着)[^，,。]{0,12})?(?:反击|反扑|回击|还击|回咬|回刺)|挥[^，,。]{0,7}(?:挡开|顶开)/u
const 方词 = {
  队伍: '玩家队伍|我方队伍|我方成员|我方|玩家队友',
  敌: '敌方队伍|敌方成员|敌方|战斗对手|对手|敌人'
}

const 首战上限 = 6
const 同名单 = (a, b) => a.length === b.length && a.every(x => b.includes(x))

export function 首战姓名列(输入) {
  if (输入 != null && typeof 输入 !== 'string' && !Array.isArray(输入)) return null
  const 行 = Array.isArray(输入) ? 输入 : typeof 输入 === 'string' && 输入.trim() ? 输入.split(/[、，,｜|]/u) : []
  if (typeof 输入 === 'string' && /[\r\n\p{Cc}]/u.test(输入)) return null
  const 名们 = 行.map(文)
  return 名们.length <= 首战上限 && 名们.every(x => x && x.length <= 40 && !/[\r\n\p{Cc}]/u.test(x)) &&
    new Set(名们).size === 名们.length ? 名们 : null
}

// 兼容正文中的独占阵营声明。等级等属性说明从第一处逗号开始，另由战斗配置处理。
export function 原文首战独占名单(句) {
  const 我 = 句.match(/^(?:作者明确指定)?(?:首战|本场)?(?:我方(?:队伍)?|玩家队伍)(?:只有|仅有|仅为)([^，,。；;：:]+)(?=[，,。；;]|$)/u)
  const 敌 = 句.match(/^(?:作者明确指定)?(?:(?:首战|本场)(?:的)?(?:敌方(?:队伍)?|对手)|挡路的(?:对方|敌方)|敌方队伍)(?:只有|仅有|仅为)([^，,。；;：:]+)(?=[，,。；;]|$)/u)
  const 命中 = 我 || 敌
  return 命中 ? { 方: 我 ? '队伍' : '敌', 名们: 命中[1].split(/[、｜|]|以及|和|与/u).map(文) } : null
}

export function 原文明示首战行动(原文) {
  const 候 = []
  for (const 段 of 连贯原段(原文)) {
    for (const 行 of 段.split(/\r?\n/u)) {
      if (!/(?:^|。)\s*(?:本作)?首战(?:是|为|在|发生于)/u.test(行)) continue
      const 找 = 行.match(/(?:然后|随后|再)?(?:由|须由|要由)玩家(?:另选|明确选择|选择|确认)\s*[「『“]([^」』”\r\n]{8,80})[」』”]/u)
      if (!找 || !明确交战.test(找[1]) || /不(?:迎战|开战|交战)|取消|试探/u.test(找[1])) continue
      const 前文 = 行.slice(0, 找.index)
      if (/(?:不必|无需|不用|不能)\s*$/u.test(前文)) continue
      const 前段 = 前文.split(/[，,。！？；;]+/u).map(文).filter(Boolean).at(-1) || ''
      const 前置行动 = /^(?:然后|随后|再)/u.test(找[0]) && !/^(?:本作)?首战/u.test(前段) ? 前段 : ''
      候.push({ 行动: 找[1], 出处: 找[0], 场景段: 行, 前置行动 })
    }
  }
  return 候.length === 1 ? 候[0] : null
}

export function 已配首战对手(卡) {
  const 模组 = 卡?.战斗模组
  if (模组?.启用 !== true || !列(模组.队伍).length) return []
  const 敌 = 列(模组.敌方队).length ? 模组.敌方队 : 列(模组.敌)
  return 首战姓名列(敌.map(名)) || []
}

export function 核对原话首战入口(确认, 从, 到, 选项, 出处) {
  return !!确认 && 选项 === 确认.行动 && 出处.includes(选项) &&
    (从.场景 === 到.场景 || 确认.场景段.includes(从.场景)) &&
    (!确认.前置行动 || 文(从.进行时).includes(确认.前置行动))
}

export function 核对首战前置路线(确认, 战前节点ID, 路线) {
  if (!确认?.前置行动) return true
  const 进入 = 路线.filter(x => x.到 === 战前节点ID)
  const 去场景 = 确认.前置行动.replace(/^在[^，。]{1,16}?(?=问|查看|观察|核对|商谈)/u, '')
  return !!进入.length && 进入.every(x => [确认.前置行动, 去场景].includes(文(x.选项)))
}

// 选中正式开战前也可以核对双方；原文的邀请不等于已出手。
export function 原文首战路线依据(原文, 场景, 出处, 对手) {
  if (对手.every(n => 出处.includes(n)) &&
      /交战|试流|遭遇|战斗|袭|反击|开战|迎面挡/u.test(出处)) return true
  const 行动 = 原文明示首战行动(原文)
  if (!行动?.场景段.includes(场景)) return false
  const 句们 = 原文.split(/[\r\n。！？；;]+/u).map(文)
  const 授权 = 原文名单(句们, '敌', x => 对手.includes(x) ? { 名:x } : null)
  return 授权.已写 && !授权.冲突 && 同名单(授权.名单, 对手)
}

export function 首战名单一致(对手, 已配) {
  return !!对手?.length && 同名单(对手, 已配)
}

// 旧提案会把侦查地点同时当开战节点，形成自身连线。只有逐字确证的程序入口可拆开。
export function 分离原话首战候选(草, 原文) {
  const 确认 = 原文明示首战行动(原文)
  if (!确认) return 草
  const 自环 = 列(草?.路线).filter(l => l?.从 && l.从 === l.到 && l.种类 === '开战' &&
    l.选项 === 确认.行动 && 文(l.出处).includes(确认.行动) && 原文.includes(文(l.出处)))
  if (自环.length !== 1) return 草
  const 入口 = 自环[0], 节点 = 列(草.节点)
  const 同键 = 节点.filter(x => x?.键 === 入口.从)
  if (同键.length !== 1) return 草
  const 场景 = 同键[0], 对手 = 首战姓名列(场景.交战对手)
  if (!对手?.length || !原文首战路线依据(原文, 场景.地点, 文(场景.出处), 对手)) return 草
  const 战斗键 = 场景.键.slice(0, 32) + '_program_fight'
  if (节点.some(x => x.键 === 战斗键)) return 草
  const { 交战对手, ...战前 } = 场景
  const 战斗 = { 键: 战斗键, 标题: 场景.标题 + ' · 首战', 地点: 场景.地点,
    出处: 确认.场景段, 交战对手 }
  return { ...草, 节点: [...节点.map(x => x === 场景 ? 战前 : x), 战斗],
    路线: 草.路线.map(l => l === 入口 ? { ...l, 到: 战斗键 } :
      l.从 === 场景.键 && l.种类 === '战后' ? { ...l, 从: 战斗键 } : l) }
}

export function 规范作者首战(值) {
  if (值 == null) return undefined
  if (typeof 值 !== 'object' || Array.isArray(值)) throw Error('请分别填写首战玩家和对手的姓名')
  const 玩家 = 文(值.玩家)
  if (值.玩家 != null && (typeof 值.玩家 !== 'string' || 玩家.length > 40 || /[\r\n\p{Cc}]/u.test(玩家)))
    throw Error('首战玩家请填写单个姓名，最多 40 字')
  const 输入 = 值.对手
  const 对手 = 首战姓名列(输入)
  if (!对手 || (输入 != null && typeof 输入 !== 'string' && !Array.isArray(输入)))
    throw Error('首战对手可填一至六个不同姓名，每个最多 40 字，用顿号或逗号分开')
  if (!玩家 && !对手.length) return undefined
  return { ...(玩家 ? { 玩家 } : {}), ...(对手.length ? { 对手: 对手.length === 1 ? 对手[0] : 对手 } : {}) }
}

function 真角色(快照) {
  return 列(快照.条目).filter(e => e?.enabled !== false && e.board === 'entity' && (/^person(?:_|$)/.test(e.sub) || e.sub === 'creature'))
    .map(e => ({ id: 文(e.id), 名: 文(e.title).replace(/^人物[·：:]/u, ''), 别名: 列(e.aliases).map(文).filter(Boolean), 只敌: e.sub === 'creature' }))
    .filter(e => e.id && 安全名(e.名))
}

function 原文名单(句们, 方, 认人) {
  const 标签 = new RegExp(`^(?:【\\s*)?(?:(?:开局|首战|本场)(?:的)?\\s*)?(?:${方词[方]})\\s*(?:】\\s*[:：]?|[:：])\\s*(.*)$`, 'u')
  const 描述 = new RegExp(`^(.+?)(?:是|为)(?:开局|首战|本场)(?:的)?(?:${方词[方]})$`, 'u')
  const 添入 = 方 === '队伍' ? /^(.+?)在(?:开局|首战|本场)(?:中)?加入(?:我方|玩家)队伍$/u : null
  const 约定 = [], 个别 = []
  let 已写 = false
  for (const 句 of 句们) {
    const 行 = 句.replace(/^(?:#{1,6}|[-*])\s+/u, '')
    const 表 = 行.match(标签)
    const 独占 = 原文首战独占名单(行)
    const 人 = 行.match(描述) || (添入 && 行.match(添入))
    if (独占?.方 === 方) {
      已写 = true
      约定.push(独占.名们.map(x => 认人(去名引号(x))?.名 || ''))
    } else if (表) {
      已写 = true
      约定.push(表[1].split(/[、，,｜|]/u).map(x => 认人(去名引号(x))?.名 || ''))
    } else if (人) {
      已写 = true
      个别.push(认人(去名引号(人[1]))?.名 || '')
    }
  }
  const 定 = 约定[0] || 个别
  return { 已写, 名单: 定, 冲突: 已写 && (!定.length || 定.length > 首战上限 || 定.some(x => !x) || new Set(定).size !== 定.length ||
    约定.some(x => x.length !== 定.length || x.some((名, i) => 名 !== 定[i])) || 个别.some(x => !定.includes(x))) }
}

function 连贯原段(原文) {
  return 文(原文).split(/(?:\r?\n)[ \t]*(?:\r?\n)+/u).map(文).filter(Boolean)
}

function 原文明示玩家(句们, 人物, 认人) {
  const 明示 = new Map()
  function 记录(人, 原句) {
    if (人 && !人.只敌 && !明示.has(人.id)) 明示.set(人.id, { 人, 原句 })
  }
  for (const 句 of 句们) {
    if (不实场景.test(句) || 条件交战.test(句)) continue
    const 标 = 句.match(/^(?:[【#\s-]+)?(?:玩家(?:扮演|角色)|主角|你(?:将扮演|扮演|叫|是))[】：:=\s]*(?:是|为)?\s*([^，,；;、：:]+)$/u)
    if (标) 记录(认人(去名引号(标[1])), 句)
    const 名们 = 人物.filter(p => [p.名, ...p.别名].some(n => 认人(n)?.id === p.id && (句.includes('主角' + n) || 句.includes('玩家扮演' + n))))
    if (名们.length === 1) 记录(名们[0], 句)
    for (const 分句 of 句.split(/[，,]/u)) {
      const 角色描述 = 分句.trim().match(/^你(?:才|便|正|原本|本来)?是(?:一名|一位|一个|个)?(.{1,36})$/u)?.[1]
      if (!角色描述) continue
      const 候 = 人物.flatMap(p => [p.名, ...p.别名].filter(n => n.length >= 2 && 角色描述.endsWith(n) && 认人(n)?.id === p.id)
        .map(n => ({ 人: p, 字数: n.length })))
      const 最长 = Math.max(0, ...候.map(x => x.字数))
      const 最合 = new Set(候.filter(x => x.字数 === 最长).map(x => x.人))
      if (最合.size === 1) 记录([...最合][0], 句)
    }
  }
  return 明示
}

function 可核称呼(人, 人物, 认人, 段, 第二人称 = false) {
  const 词 = [人.名, ...人.别名].filter(n => 安全名(n) && 认人(n)?.id === 人.id)
  if (第二人称) 词.push('你')
  // 生物简称仅在本段明确出现该登记名，且末尾简称没有其他可能指向时可用。
  if (人.只敌 && 段.includes(人.名)) {
    const 字 = [...人.名]
    for (let 长 = 2; 长 < Math.min(字.length, 5); 长++) {
      const 简称 = 字.slice(-长).join('')
      if (!人物.some(另 => 另.id !== 人.id && [另.名, ...另.别名].some(n => n.endsWith(简称)))) 词.push(简称)
    }
  }
  return [...new Set(词)].sort((a, b) => b.length - a.length).map(转义).join('|')
}

function 明示交手(句, 我, 敌) {
  if (!明确交战.test(句)) return false
  const V = 明确交战.source
  const 直击 = (a, b) => `(?:${a})[」』”]?\\s*(?:当即|立即|立刻|随即|忽然|突然|主动|已|既已|就|也|正|正在|拔剑|举刀)*\\s*(?:${V})(?:了|向|对|朝|上)?\\s*[「『“]?(?:${b})`
  const 对打 = (a, b) => `(?:${a})[」』”]?\\s*(?:与|和|同|向|对|朝|被)\\s*[「『“]?(?:${b})[」』”]?\\s*(?:当即|互相|同时|已经|正式|激烈|正面|随即|再次)?\\s*(?:${V})`
  return new RegExp([直击(我, 敌), 直击(敌, 我), 对打(我, 敌), 对打(敌, 我)].join('|'), 'u').test(句)
}

function 正在对抗(本句, 上句, 我, 敌) {
  const 述 = x => x.replace(/(?:说|问|喊|念|答|劝)[：:\s]*[「『“][^」』”]*[」』”]/gu, '')
  const 人在做 = (人, 动作) => new RegExp(`(?:^|[，,、])\\s*(?:接着|此刻|只见|随即)?[「『“]?(?:${人})[」』”]?\\s*(?:便|则|也|当即|随即|立刻|低头|抬手|转身|正面){0,3}(?:${动作.source})`, 'u')
  const 有攻守 = (首, 后, 发, 接) => 人在做(发, 实际出手).test(述(首)) && 人在做(接, 回击).test(述(后))
  return 有攻守(本句, 本句, 我, 敌) || 有攻守(本句, 本句, 敌, 我) ||
    (!!上句 && (有攻守(上句, 本句, 我, 敌) || 有攻守(上句, 本句, 敌, 我)))
}

function 资格情节(原文, 人物, 玩家们, 敌人们, 认人, 已有玩家证据) {
  const 玩家名 = new Set(玩家们), 敌人名 = new Set(敌人们)
  const 我方 = 人物.filter(p => !p.只敌 && 玩家名.has(p.名) && 认人(p.名)?.id === p.id)
  const 对面 = 人物.filter(p => !玩家名.has(p.名) && (!敌人名.size || 敌人名.has(p.名)) && 认人(p.名)?.id === p.id)
  if (!我方.length || !对面.length) return null
  for (const 段 of 连贯原段(原文)) {
    const 句们 = [...段.matchAll(/[^。！？；;\r\n]+/gu)].map(m => ({ 句: 文(m[0]), 位置: m.index, 末: m.index + m[0].length })).filter(x => x.句)
    const 称呼 = new Map([...我方, ...对面].map(p => [p.id, 可核称呼(p, 人物, 认人, 段, 我方.length === 1 && 我方[0].id === p.id)]))
    for (const [i, 当前] of 句们.entries()) {
      const { 句 } = 当前
      if (不实场景.test(句) || 条件交战.test(句)) continue
      const 上 = 句们[i - 1]
      const 承接 = 上 && !条件交战.test(上.句) && !不实场景.test(上.句) ? 上.句 : ''
      const 命中 = []
      for (const 玩家 of 我方) for (const 对手 of 对面) {
        const 我 = 称呼.get(玩家.id), 敌 = 称呼.get(对手.id)
        if (!我 || !敌) continue
        let 原句 = '', 原句们 = []
        if (明示交手(句, 我, 敌)) {
          原句 = 句
          原句们 = [句]
        } else if (正在对抗(句, 承接, 我, 敌)) {
          const 前文 = 句们.slice(Math.max(0, i - 3), i + 1)
          const 引入 = 前文.find(x => x.句.includes(对手.名))
          if (!引入 && ![对手.名, ...对手.别名].some(n => (承接 + 句).includes(n) && 认人(n)?.id === 对手.id)) continue
          const 首 = 引入 || (承接 ? 上 : 当前)
          原句 = 段.slice(首.位置, 当前.末).trim()
          原句们 = [...new Set([已有玩家证据.get(玩家.id), ...前文.filter(x => x.位置 >= 首.位置).map(x => x.句)].filter(Boolean))]
        }
        if (原句) 命中.push({ 原句, 原句们, 玩家, 对手 })
      }
      if (命中.length) {
        if (!命中.every(x => x.玩家.id === 命中[0].玩家.id)) return null
        const 证 = 命中[0]
        return { 原句: 命中.reduce((长, x) => x.原句.length > 长.length ? x.原句 : 长, 证.原句),
          原句们: [...new Set(命中.flatMap(x => x.原句们))], 玩家: 证.玩家, 对手们: 命中.map(x => x.对手) }
      }
    }
  }
  return null
}

function 招式候选(包, 模组) {
  const 登记 = new Map()
  for (const x of [...列(包.技能), ...列(模组.招式表?.表)]) if (x?.启用 !== false && 文(x?.id) && 安全名(名(x))) {
    登记.set(x.id, { 名: 名(x), id: x.id })
  }
  const 候选 = [...登记.values()]
  return 候选.filter(x => 候选.filter(y => y.名 === x.名).length === 1)
}

function 首战原招(事实, 角色, 认人) {
  const 原段 = 事实.原句
  return [['队伍', 事实.玩家], ...事实.对手们.map(人 => ['敌', 人])].flatMap(([阵营, 人]) => {
    const 称呼 = 可核称呼(人, 角色, 认人, 原段, 阵营 === '队伍')
    const 主语 = new RegExp(`^(?:接着|只见|随即)?(?:${称呼})(?:当即|突然|立刻|便|则|也|就|正|随即|立即)*`, 'u')
    const 招式 = new Map()
    for (const 分句 of 原段.split(/[。！？；;，,\r\n]+/u).map(文)) {
      const 中 = 分句.match(主语)
      if (!中 || 条件交战.test(分句) || 不实场景.test(分句)) continue
      const 动作 = 分句.slice(中[0].length)
      const 用招 = 动作.match(/^(?:[拿持举抡][\p{L}\p{N}]{1,10}?)?(?:用|使出|施展|施放)(?:[「『“]([\p{L}\p{N}·_-]{2,24})[」』”]|([\p{L}\p{N}·_-]{1,15}?(?:击|咬|斩|拳|刺|扫|劈|挑|踢|掌|冲|震|式)))(反击|回击|还击|迎击|应战|打向[^\s]+)?$/u)
      const 招名 = 用招?.[1] || 用招?.[2]
      if (招名 && !招式.has(招名)) 招式.set(招名, { 名: 招名, 出处: 分句,
        明确攻击: /[击咬斩拳刺劈踢]$/u.test(招名) || /^(?:反击|回击|还击|迎击|打向)/u.test(用招[3] || '') })
    }
    return 招式.size ? [{ 阵营, 人物: 人.名, 词条ID: 人.id, 招式: [...招式.values()] }] : []
  })
}

// 已存在的行只接受这个任务旧首战回件能逐字段证明的自动数据。
export function 应用原文首战招式({ 原模组, 模组, 计划, 旧首战草稿, 包, 招式表 }) {
  const 依据 = [], 缺项 = []
  const 元素们 = 列(包.属性系?.项).map(名).filter(Boolean)
  const 作者表 = [...列(模组.招式表?.表)]
  const 失败 = (人物, 说明) => 缺项.push({ 项目: '原文首战招式', 人物, 说明 })
  const 摘要 = x => ({ 等级: x.等级, 元素: x.元素, 招式: x.招式 })
  const 包境界 = 列(Array.isArray(包.境界) ? 包.境界 : 包.境界?.段们)
  for (const { 阵营, 人物, 词条ID, 招式 } of 列(计划)) {
    const 原阵 = 阵营 === '敌' && 列(原模组.敌方队).length ? 原模组.敌方队 : 列(原模组[阵营])
    const 现阵 = 阵营 === '敌' && 列(模组.敌方队).length ? 模组.敌方队 : 列(模组[阵营])
    const 现行 = 现阵.filter(x => 名(x) === 人物)
    const 回件 = 列(旧首战草稿?.[阵营]).filter(x => 名(x) === 人物)
    const 同步 = !原阵.length || (现行.length === 1 && 回件.length === 1 && !现行[0].人物档ID &&
      (!现行[0].词条ID || 现行[0].词条ID === 词条ID) && isDeepStrictEqual(摘要(现行[0]), 摘要(回件[0])))
    if (现行.length !== 1) continue
    const 单位 = 现行[0]
    const 招名们 = 招式.map(x => x.名)
    const 已绑定 = isDeepStrictEqual(列(单位.招式).map(名), 招名们)
    if (!同步 && !已绑定) {
      if (旧首战草稿) 失败(人物, '首战现有配置与原任务旧草稿不一致，请作者确认；已保留现有招式。')
      continue
    }
    const 等级 = 单位.等级
    const 元素 = 名(Array.isArray(单位.元素) ? 单位.元素[0] : 单位.元素)
    if (!Number.isSafeInteger(等级) || 等级 < (包.成长?.下限 ?? 1) || 等级 > (包.成长?.上限 ?? 60) ||
        (元素 && 元素们.length && !元素们.includes(元素))) {
      失败(人物, '请先确认首战等级和当前世界的合法元素。')
      continue
    }
    const 待加 = [], 标签 = []
    for (const { 名: 招名, 出处, 明确攻击 } of 招式) {
      const 同名作者 = 作者表.filter(x => 名(x) === 招名)
      const 同名规则 = 列(包.技能).filter(x => 名(x) === 招名)
      if (同名作者.length + 同名规则.length > 1 || (同名作者[0] &&
          (同名作者[0].启用 === false || ![人物, '全体'].includes(同名作者[0].谁 || '全体')))) {
        失败(人物, `招式「${招名}」的同名登记、启用状态或归属需要核对。`)
        break
      }
      const 原招 = 同名作者[0], 规则招 = 同名规则[0]
      if (规则招) {
        const 最低境 = 文(规则招.最小境)
        const 段序 = 最低境 ? 包境界.findIndex(x => 名(x) === 最低境) : 0
        const 前段 = 包境界.slice(0, 段序)
        if (规则招.启用 === false || 段序 < 0 || 前段.some(x => !Number.isSafeInteger(x.层) || x.层 < 1) ||
            等级 < Math.max(规则招.最低等级 || 1, 1 + 前段.reduce((总, x) => 总 + x.层, 0))) {
          失败(人物, `已登记的「${招名}」在首战等级不可用，请作者核对。`)
          break
        }
      } else {
        if (!原招 && !同步) {
          失败(人物, `已经引用「${招名}」，尚未找到有效的同名招式。`)
          break
        }
        if (!原招 && !明确攻击) {
          失败(人物, `已认出「${招名}」的使用者，请作者给出正式作用后再挂入首战。`)
          break
        }
        // 使用既有低阶近身伤害配置。原文没有给出任何数值或附加状态。
        const 新招 = 原招 || 招式表.规范({ 名: 招名, 谁: 人物, 元素, 射程: [0, 1], 耗灵: 0, 说明: 出处,
          效果: [{ 类型: '伤害', 威力: 45, 命中: 95, 标签: '物攻' }] })
        const 转后 = 招式表.转招(新招)
        if (招式表.校验(新招, { 元素们 }).级别 !== '绿' || (!转后.威力 && !转后.效果.length)) {
          失败(人物, `「${招名}」尚无可执行的正式招式效果。`)
          break
        }
        if (!原招) 待加.push(structuredClone(新招))
      }
      标签.push({ 名: 招名, 出处, 来源: 原招 || 规则招 ? '已有登记' : '作者授权补战斗参数' })
    }
    if (标签.length !== 招式.length || (已绑定 && !待加.length)) continue
    作者表.push(...待加)
    if (待加.length) 模组.招式表 = { ...模组.招式表, 版本: 模组.招式表?.版本 ?? 1, 表: 作者表 }
    单位.招式 = 招名们
    依据.push({ 来源: '原文首战招式', 项目: '原文首战招式', 阵营, 人物, 词条ID, 等级, 招式: 标签 })
  }
  return { 依据, 缺项 }
}

export async function 设计原文战斗方案({ 快照, 原文, 玩法, 包, 生成, 首战确认 }) {
  const 依据 = [], 缺项 = [], 增补 = [], 首战补充 = {}
  let 原文首战招式 = []
  let 首战冲突 = false
  const 完成 = () => ({ 补充原文: 增补.join('\n'), 依据, 缺项, 原文首战招式,
    ...(首战确认 ? { 首战补充, 首战冲突 } : {}) })
  const 模组 = 快照.卡?.战斗模组
  if (!模组 || !包 || typeof 生成 !== 'function' || !['generic', 'cultivation'].includes(玩法) ||
      快照.呈现 === 'galgame' || 快照.图?.模式 === 'galgame' || 模组.启用 === false) return 完成()
  const 待作者 = (说明, 人物) => 缺项.push({ 项目: 'AI补充战斗设计', 说明, ...(人物 ? { 人物 } : {}) })
  const 阻止作者首战 = (说明, 人物) => {
    首战冲突 = true
    缺项.push({ 项目: '作者首战确认', 说明, ...(人物 ? { 人物 } : {}) })
    return 完成()
  }
  const 角色 = 真角色(快照)
  const 认人 = 值 => {
    const 命中 = 角色.filter(p => p.名 === 值 || p.别名.includes(值))
    return 命中.length === 1 && 角色.filter(p => p.id === 命中[0].id).length === 1 ? 命中[0] : null
  }
  const 句们 = 文(原文).split(/[\r\n。！？；;]+/u).map(文).filter(Boolean)
  const 队伍 = 列(模组.队伍).map(名).filter(Boolean)
  const 敌方 = (列(模组.敌方队).length ? 模组.敌方队 : 列(模组.敌)).map(名).filter(Boolean)
  const 队原 = 原文名单(句们, '队伍', 认人), 敌原 = 原文名单(句们, '敌', 认人)
  if (句们.some(x => /^(?:[【#\s-]+)?(?:本卡|整张卡|本作|开局|首战|本场)?\s*(?:禁止|取消|拒绝|不要|不设|不安排|暂不)(?:任何|首次|程序)?(?:战斗|交战|开战)/u.test(x))) {
    if (首战确认) return 阻止作者首战('原文已拒绝或取消战斗，请先核对首战设置')
    待作者('原文已拒绝或取消战斗自动补充')
    return 完成()
  }
  if (队原.冲突 || 敌原.冲突 || (队伍.length && 队原.已写 && 队原.名单.some(n => !队伍.includes(n))) ||
      (敌方.length && 敌原.已写 && 敌原.名单.some(n => !敌方.includes(n)))) {
    if (首战确认) return 阻止作者首战('原文阵营存在不明人员或与作者配置冲突，请先确认名单')
    待作者('原文阵营存在不明人员或与作者配置冲突，请先确认名单')
    return 完成()
  }
  const 玩家出处 = 原文明示玩家(句们, 角色, 认人)
  const 主角明示 = [...玩家出处.values()].map(x => x.人.名)
  const 我 = 队伍.length ? 队伍 : 队原.名单.length ? 队原.名单 : 主角明示.length === 1 ? 主角明示 : []
  const 敌 = 敌方.length ? 敌方 : 敌原.名单
  const 拒绝参战 = 人 => {
    const n = [人.名, ...人.别名].map(转义).join('|')
    const 拒绝 = new RegExp(`(?:${n})[^，,；;]{0,18}(?:不参战|不出战|拒绝出战|拒绝入队|不会入队|不加入|离队|不交战)`, 'u')
    return 句们.some(句 => 拒绝.test(句))
  }
  const 核对作者 = 首战确认 && (!队伍.length || !敌方.length)
  const 玩家 = 核对作者 && 首战确认.玩家 ? 认人(首战确认.玩家) : null
  const 作者敌名 = 核对作者 ? 首战姓名列(首战确认.对手) : []
  const 作者敌 = (作者敌名 || []).map(认人)
  const 规范名单 = 名单 => 名单.map(n => 认人(n)?.名 || n)
  const 原玩家 = 首战确认 ? 规范名单(我) : 我
  const 原对手 = 首战确认 ? 规范名单(敌) : 敌
  const 依据玩家 = !原玩家.length && 玩家 ? [玩家.名] : 原玩家
  let 事实 = 资格情节(原文, 角色, 依据玩家, 原对手,
    认人, new Map([...玩家出处].map(([id, x]) => [id, x.原句])))
  const 程序入口 = 原文明示首战行动(原文)
  if (!事实 && 程序入口 && 依据玩家.length === 1 && 原对手.length && 队原.已写 && 敌原.已写) {
    const 预备玩家 = 认人(依据玩家[0]), 预备对手 = 原对手.map(认人)
    if (预备玩家 && !预备玩家.只敌 && 预备对手.every(x => x && x.id !== 预备玩家.id))
      事实 = { 玩家: 预备玩家, 对手们: 预备对手, 原句: 程序入口.出处,
        原句们: [程序入口.场景段, ...句们.filter(x => 原文首战独占名单(x))], 待玩家选择: true }
  }
  if (核对作者) {
    if (首战确认.玩家 && (!玩家 || 玩家.只敌)) return 阻止作者首战('首战玩家须唯一对应本作已登记人物', 首战确认.玩家)
    if (!作者敌名 || 作者敌.some(x => !x) || new Set(作者敌.map(x => x.id)).size !== 作者敌.length)
      return 阻止作者首战('首战每名对手都须唯一对应本作已登记人物或生物，别名不得重复引用同一人')
    const 玩家不符 = 玩家 && (主角明示.length > 1 || 主角明示.some(n => n !== 玩家.名) ||
      (原玩家.length && !原玩家.includes(玩家.名)) || 原对手.includes(玩家.名) || (事实 && 事实.玩家.id !== 玩家.id))
    const 作者敌正式名 = 作者敌.map(x => x.名)
    const 对手不符 = 作者敌.length && (作者敌.some(人 => 原玩家.includes(人.名) || 玩家?.id === 人.id) ||
      (原对手.length && !同名单(作者敌正式名, 原对手)) ||
      (事实 && !同名单(作者敌正式名, 事实.对手们.map(x => x.名))))
    if (玩家不符 || 对手不符) return 阻止作者首战('提交的首战选择与原文、现有阵营或人物身份冲突，请核对双方')
    const 原主角 = 主角明示.length === 1 ? 认人(主角明示[0]) : null
    const 实际玩家 = 原主角 || 玩家 || 事实?.玩家
    const 实际对手 = 事实?.对手们 || 作者敌
    for (const 人 of [实际玩家, ...实际对手].filter(Boolean)) {
      if (拒绝参战(人)) return 阻止作者首战('原文有该人物拒绝参战或离队的记录，请核对首战设置', 人.名)
    }
    if (实际玩家?.只敌 || 实际对手.some(人 => 人.id === 实际玩家?.id)) {
      return 阻止作者首战('原文玩家身份或参战资格需要核对', 实际玩家.名)
    }
    const 待补 = [
      ['队伍', !队伍.length && !队原.已写, 实际玩家 ? [实际玩家] : [], !!玩家 && !原主角 && !原玩家.length],
      ['敌', !敌方.length && !敌原.已写, 实际对手, 作者敌.length > 0 && !事实]
    ]
    for (const [方, 缺, 人们, 来自作者] of 待补) {
      if (!缺 || !人们.length) continue
      首战补充[方] = 人们.map(人 => 人.名)
      if (来自作者) for (const 人 of 人们)
        依据.push({ 来源: '作者首战确认', 项目: '首战阵营', 阵营: 方, 人物: [人.名], 词条ID: 人.id })
    }
    if (!事实) return 完成()
  }
  if (!事实) {
    if (!队伍.length || !敌方.length) 待作者(!我.length
      ? '没有唯一已登记的玩家身份，请核原文称呼与当前人物词条后继续'
      : '找不到同一首战的登记对手与正式行动依据，请核对原文或首战名单')
    return 完成()
  }
  for (const 人 of [事实.玩家, ...事实.对手们]) {
    if (拒绝参战(人)) {
      if (首战确认) return 阻止作者首战('原文有该人物拒绝参战或离队的记录，请核对首战设置', 人.名)
      待作者('原文有该人物拒绝参战或离队的记录，请作者确认', 人.名)
      return 完成()
    }
  }
  const 待补阵营 = {
    ...(!队伍.length && !队原.已写 ? { 队伍: [事实.玩家.名] } : {}),
    ...(!敌方.length && !敌原.已写 ? { 敌: 事实.对手们.map(人 => 人.名) } : {})
  }
  if (!核对作者 && Object.keys(待补阵营).length) {
    const 建议 = await 生成({ 阶段: 'AI首战设计',
      提示: '根据给定原句和逐句事实拟定首战缺失方。只返回 JSON {出处,队伍?,敌?}，队伍和敌如果出现都用姓名字符串数组，仅一人也写成数组。名称和顺序使用给定候选，不新增同场导师、围观者、未发生的同行或战斗。出处逐字复制给定「原句」字段，即使它含多个相邻原句也照录。',
      上下文: { 玩法, 原句: 事实.原句, 原句们: 事实.原句们, 待补阵营, 已有阵营: { 队伍: 我, 敌 } } })
    const 阵营 = Object.entries(待补阵营)
    if (建议?.出处 !== 事实.原句 || 阵营.some(([k, v]) => {
      const 名单 = v.length === 1 && typeof 建议?.[k] === 'string' ? [建议[k]] : 建议?.[k]
      return !Array.isArray(名单) || 名单.length !== v.length || v.some((n, i) => n !== 名单[i])
    })) {
      待作者('首战提案未能按原句复核双方，请确认阵营')
      return 完成()
    }
    for (const [k, v] of 阵营) {
      增补.push((k === '队伍' ? '首战我方队伍：' : '首战敌方队伍：') + v.join('、'))
      依据.push({ 来源: 'AI补充战斗设计', 项目: '首战阵营', 阵营: k, 人物: v, 出处: 事实.原句, 原句们: 事实.原句们 })
    }
  }
  const 元素 = 列(包.属性系?.项).map(名).filter(安全名)
  const 招式 = 招式候选(包, 模组)
  const 等级 = { 下限: 包.成长?.下限 ?? 1, 上限: 包.成长?.上限 ?? (玩法 === 'cultivation' ? 36 : 60) }
  if (事实.待玩家选择) return 完成()
  原文首战招式 = 首战原招(事实, 角色, 认人)
  const 原文档 = 发现人物战斗请求(快照, 原文, 玩法)
  for (const 人 of [事实.玩家, ...事实.对手们]) {
    if (人.只敌 || 原文首战招式.some(x => x.词条ID === 人.id) || 原文档.some(句 => [人.名, ...人.别名].some(n => 句.includes(n))) ||
        列(模组.人物战斗档).some(d => d?.词条ID === 人.id || 名(d) === 人.名) ||
        [...队伍, ...敌方].includes(人.名)) continue
    const 建议 = await 生成({ 阶段: `AI人物战斗设计:${人.id}`,
      提示: '只为此人设计首战基础档。返回 JSON {出处,等级,元素?,招式}，出处逐字复制。等级在范围内，元素和招式只能取当前登记。不为人物创造物品、功法、状态、奖励、程序指令或参战权限。',
      上下文: { 人物: { 名: 人.名, 词条ID: 人.id }, 玩法, 原句: 事实.原句, 原句们: 事实.原句们, 等级, 元素, 招式 } })
    const 招名 = 建议?.招式, 元名 = 建议?.元素
    if (建议?.出处 !== 事实.原句 || !Number.isSafeInteger(建议?.等级) || 建议.等级 < 等级.下限 || 建议.等级 > 等级.上限 ||
        !Array.isArray(招名) || new Set(招名).size !== 招名.length || 招名.some(m => !招式.some(x => x.名 === m)) ||
        (玩法 === 'cultivation' && (!招名.length || !元名)) || (元名 !== undefined && !元素.includes(元名))) {
      待作者('人物基础档提案缺少原句或当前规则登记', 人.名)
      continue
    }
    const 字段 = { 等级: 建议.等级, ...(元名 ? { 元素: 元名 } : {}), ...(招名.length ? { 招式: 招名 } : {}) }
    增补.push(`人物战斗档：${人.名}；等级：${字段.等级}${元名 ? '；元素：' + 元名 : ''}${招名.length ? '；招式：' + 招名.join('、') : ''}`)
    依据.push({ 来源: 'AI补充战斗设计', 项目: '人物战斗档', 人物: 人.名, 词条ID: 人.id, 字段, 出处: 事实.原句,
      规则ID: 招名.map(m => 招式.find(x => x.名 === m).id) })
  }
  return 完成()
}
