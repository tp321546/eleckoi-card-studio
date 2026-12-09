import { createHash } from 'node:crypto'
import { 创建基础内容, 解析创建配置, 作品组合包 } from './lib-project-setup.mjs'
import { 初始呈现格式 } from './lib-initial-format.mjs'
import { 初始玩法内容, 初始条目基线 } from './lib-initial-gameplay.mjs'

const own = (obj, key) => Object.hasOwn(obj, key)
const formats = new Set(['输出格式规定', '输出格式规定（新窗口）'])
const emptyVars = {format:'eleckoi-card-studio/variables',version:1,name:'',schemaCode:'',objects:[],variables:[]}
const emptyRegex = {format:'eleckoi-card-studio/regex',version:1,rules:[]}

const 模板表 = {
  normal: ['normal-say'],
  galgame: ['gal-say-single', 'gal-say-multi'],
  pokemon: ['pokemon-journey-battle'],
}

/* 内置规则包的身份：用来区分「旧卡上残留的自定义包覆盖」和内置玩法。
   来源：lib-project-setup.mjs 的 内置通用包ID、prototype/模式选择.js 的
   cultivation / pokemon 规则包文件名，以及 prototype/战斗模组库.js 的稳定包 id。
   自定义包 id 不占用 battle-pack.<名>.json 这个内置命名空间。 */
const 内置包ID = new Set([
  'none', 'generic', 'generic_default',
  'cultivation', 'xiuxian_five_elements', 'battle-pack.cultivation.json',
  'pokemon', 'pokemon-official', 'battle-pack.pokemon.json',
  'magic', 'battle-pack.magic.json',
])

function 是内置包ID(id, mode) {
  const 键 = String(id).trim()
  if (!键) return true
  if (mode === 'pokemon') return true
  if (内置包ID.has(键)) return true
  if (mode != null && 键 === String(mode).trim()) return true
  return /^battle-pack\.[^.\\/]+\.json$/i.test(键)
}

function 玩法键(battle, archive) {
  if (!battle?.模式) return 'none'
  /* 自定义包不一定把 模式 写成 generic：旧「切玩法」会保留基类（如 cultivation）。
     前端 制作工作台接线.当前模式() 的判据是「有包 id + 包覆盖对象」；这里保持一致，
     但先排除内置玩法 / 内置规则包 id，避免把 cultivation 等内置包误判成作者包。 */
  const 包ID = battle.包
  /* 与前端当前模式一致：只认字符串 / 数字 id，对象或布尔值不当作包身份。 */
  const 包类型 = typeof 包ID
  const 键 = (包类型 === 'string' || 包类型 === 'number') ? String(包ID).trim() : ''
  const 覆盖 = battle.包覆盖
  const 覆盖有效 = 覆盖 && typeof 覆盖 === 'object' && !Array.isArray(覆盖) && Object.keys(覆盖).length > 0
  if (!键 || !覆盖有效 || battle.模式 === 'pokemon' || 是内置包ID(键, battle.模式)) return battle.模式
  const 自定义包 = Array.isArray(battle.自定义包) ? battle.自定义包 : []
  const 匹配 = 自定义包.filter(item=>item?.id != null && String(item.id) === 键)
  if (匹配.length === 1) return 'custom:' + 键
  /* 旧卡的自定义包数组丢了该项时，不能静默退回基类。
     若组合档案里已有同名 custom:<id>，以档案为据保留原键；没有档案依据时，
     仍按前端同一判据归到 custom:<id>，避免把作者玩法存进基类档。 */
  for (const [mode, saved] of Object.entries(archive?.玩法 || {})) {
    if (mode === 'custom:' + 键 && saved?.设置) return mode
  }
  return 'custom:' + 键
}

/* 只收当前工程自己的包：卡上正在用的 + 组合档案里存过的。
   已登记包由调用方另放在 input.登记包，不在这里扫描其它工程。 */
function 当前包清单(card, archive) {
  const list = []
  const add = item => {
    if (item?.id == null) return
    if (!list.some(saved=>saved?.id != null && String(saved.id) === String(item.id))) list.push(item)
  }
  for (const item of Array.isArray(card?.战斗模组?.自定义包) ? card.战斗模组.自定义包 : []) add(item)
  for (const [mode, saved] of Object.entries(archive?.玩法 || {})) {
    const settings = saved?.设置
    if (!settings) continue
    const id = settings.模式 === 'generic' && settings.包 != null
      ? settings.包 : mode.startsWith('custom:') ? mode.slice(7) : null
    if (id == null) continue
    const packages = Array.isArray(settings.自定义包) ? settings.自定义包 : []
    const 匹配 = packages.filter(item=>item?.id != null && String(item.id) === String(id))
    if (匹配.length === 1) add(匹配[0])
  }
  return list
}

export function 当前工程包清单(card, archive) {
  return 当前包清单(card, archive)
}

export function 当前作品配置(card, graph, creation, archive) {
  const battle = card?.战斗模组
  const 玩法 = battle?.模式 && battle.启用 !== false ? 玩法键(battle, archive) : 'none'
  const 图呈现 = graph?.模式 === 'galgame' ? 'galgame' : 'normal'
  /* 以 creation.json 里保存的模板为准：它是作者上次实际保存的选择。
     旧卡没有 creation 或模板不属于当前呈现时，才按卡上字段回推。 */
  const 已存呈现 = creation?.呈现
  const 呈现 = 玩法 === 'pokemon' ? 'pokemon' :
    (已存呈现 === 'normal' || 已存呈现 === 'galgame') && 已存呈现 === 图呈现 ? 已存呈现 : 图呈现
  const 合法模板 = 模板表[呈现] || 模板表.normal
  let 模板 = 呈现 === 'pokemon' ? 'pokemon-journey-battle' : null
  if (!模板 && creation && 合法模板.includes(creation.模板)) 模板 = creation.模板
  if (!模板) {
    模板 = 呈现 === 'normal' ? 'normal-say' :
      (card?.制作区?.模板 === 'gal-say-multi' || card?.输出窗口模式 === '追加' ? 'gal-say-multi' : 'gal-say-single')
  }
  if (!合法模板.includes(模板)) 模板 = 合法模板[0]
  return {呈现,玩法,模板}
}

export function 组合修订(input) {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex')
}

function by(数组, 拆开) {
  return [数组.filter(x=>!拆开(x)),数组.filter(拆开)]
}

function 条目路径(entry) {
  return 'entries/' + entry.board + '/' + entry.sub + '/' + entry.short + '.md'
}

/* 计划内部统一要「条目行」；创建工程的编码回调通常只返回文本。
   这里两种都收：返回字符串 → 用 entry 的 board/sub/short 拼路径；
   返回 {entry,path,text} → 原样使用。 */
function 编码行(encode, entry, path) {
  const 出 = encode(entry, path)
  if (出 && typeof 出 === 'object' && 出.entry && typeof 出.path === 'string' && typeof 出.text === 'string') {
    return 出
  }
  if (typeof 出 === 'string') {
    return { entry, path: path || entry.path || 条目路径(entry), text: 出 }
  }
  throw new Error('条目编码回调没有返回文本或条目行')
}

function formatEntry(row) {
  return row.entry.board === 'concept' && row.entry.sub === 'code' &&
    (/^initial-format-\d+$/.test(row.entry.id) || formats.has(row.entry.title))
}

const TRPG_PROTECTED_VARS = new Set(['契约_动作', '契约_档', '契约_必写', '契约_禁写', '契约_场景', '契约_现状', '_trpg_ckpt'])

function gameplayVariable(row, baselineIds) {
  if (/^trpg-var-/.test(String(row.id || '')) || TRPG_PROTECTED_VARS.has(String(row.title || '').trim())) return false
  return baselineIds.has(row.id) || /^initial-var-\d+$/.test(row.id) ||
    String(row.updateRule || '').startsWith('由程序维护。AI 不得调用 eleckoi_apply_variable_patch')
}

function gameplayRegex(row, baselineIds) {
  return baselineIds.has(row.id) || row.id === 'eleckoi-strip-decl' || row.id === 'eleckoi-pokemon-strip-blocks'
}

function 合并声明(共用, 专用, 键, 类别) {
  const seen = new Set(共用.map(键))
  for (const row of 专用) if (seen.has(键(row))) throw new Error(类别+'「'+键(row)+'」在共用和专用配置中重复')
  return [...共用,...专用]
}

function 合并条目(共用, 专用) {
  for (const row of 专用) {
    // 恢复已被战斗包改写的条目时，要求原样条目仍保持一致。
    if (row.被覆盖原样) {
      const i = 共用.findIndex(item=>item.entry.id === row.entry.id)
      if (i < 0 || 共用[i].text !== row.被覆盖原样.text) {
        throw new Error('共用词条「'+row.entry.title+'」已有变化，请先处理冲突再恢复玩法')
      }
      共用.splice(i,1)
    }
  }
  const ids = new Set(), shorts = new Set(), paths = new Set()
  for (const record of [...共用,...专用]) {
    const {id,short,title} = record.entry
    if (ids.has(id) || shorts.has(short) || paths.has(record.path)) {
      throw new Error('词条「'+title+'」的编号或路径冲突，请更改重复编号后重试')
    }
    ids.add(id); shorts.add(short); paths.add(record.path)
  }
  return [...共用,...专用]
}

export function 计划作品配置(input, value, encode) {
  const card = structuredClone(input.card), graph = structuredClone(input.graph)
  const archive = structuredClone(input.archive || {version:1,呈现:{},玩法:{},变量:[],正则:[]})
  /* 来源分两栏：当前工程（卡上 + 档案）与调用方显式传入的已登记包。
     目录与创建服务端使用同一份来源形状，不扫其它工程目录。 */
  const 来源 = {
    当前包: 当前包清单(card, archive),
    登记包: Array.isArray(input.登记包) ? input.登记包 : [],
  }
  const next = 解析创建配置(value, 来源)
  const old = 当前作品配置(card,graph,input.creation,archive)
  const 目标包项 = typeof next.玩法 === 'string' && next.玩法.startsWith('custom:')
    ? 作品组合包(next.玩法, 来源) : null
  let variables = structuredClone(input.vars || {...emptyVars,name:card.name})
  let regex = structuredClone(input.regex || emptyRegex)
  let entries = [...input.entries]
  const formatChanged = old.呈现 !== next.呈现 || old.模板 !== next.模板
  const gameplayChanged = old.玩法 !== next.玩法
  const 计划 = {当前:old,目标:{呈现:next.呈现,玩法:next.玩法,模板:next.模板,
    包ID:目标包项 ? 目标包项.id : null,
    包版本:目标包项 ? 目标包项.版本 : null,
    包来源:目标包项 ? 目标包项.来源名 : null},
    呈现变化:formatChanged,玩法变化:gameplayChanged,暂存:[],恢复:[],提醒:[]}
  if (!formatChanged && !gameplayChanged) return {计划,changed:false}

  if (formatChanged) {
    const [shared, staged] = by(entries,formatEntry)
    entries = shared
    archive.呈现[old.模板] = {设置:card.制作区 ?? null,窗口:card.输出窗口模式 ?? null,词条:staged}
    const saved = archive.呈现[next.模板]
    const initial = 创建基础内容(card.name || '作品',next,来源).card
    delete card.制作区
    delete card.输出窗口模式
    graph.模式 = next.呈现 === 'galgame' ? 'galgame' : 'normal'
    if (next.呈现 !== 'pokemon') {
      const area = saved?.设置 || initial.制作区
      card.制作区 = area
      card.输出窗口模式 = saved?.窗口 || initial.输出窗口模式
      if (!saved?.设置) card.制作区.确定 = true
      const hasStoredFormat = saved?.词条.length
      const replacement = hasStoredFormat ? saved.词条 :
        初始呈现格式(card,graph,next).map(entry=>编码行(encode, entry))
      entries = 合并条目(entries,replacement)
      if (hasStoredFormat) 计划.恢复.push('原模板设置与格式词条')
    }
    if (staged.length || archive.呈现[old.模板].设置) 计划.暂存.push('当前模板设置与格式词条')
    if (old.呈现 !== next.呈现 && graph.节点?.length) 计划.提醒.push('已有事件正文照原文保留。切换后请在剧情与开场核对台词与演出格式。')
  }

  if (gameplayChanged) {
    /* 停在「无战斗」时 `模式/包` 仍可能留作恢复档；档案键必须按实际启用状态取，
       否则会把已停用的旧玩法当成当前玩法再存一遍。 */
    const savedMode = card.战斗模组?.启用 === false ? 'none' :
      (card.战斗模组?.模式 ? 玩法键(card.战斗模组, archive) : old.玩法)
    const prior = card.战包基线?.表 || {}
    const [shared, staged] = by(entries,row=>row.entry.mod==='战' || own(prior,row.entry.id))
    for (const row of staged) {
      const original = prior[row.entry.id]?.原样
      if (!original) continue
      const restored = 编码行(encode, original, row.path)
      shared.push(restored)
      // 同时保留作者对玩法版本的修改，以及恢复到共用区的原文。
      staged[staged.indexOf(row)] = {...row,被覆盖原样:restored}
    }
    entries = shared
    const listForVars = new Set(archive.变量)
    const listForRegex = new Set(archive.正则)
    const [authorVars, battleVars] = by(variables.variables || [],row=>gameplayVariable(row,listForVars))
    const [authorRegex, battleRegex] = by(regex.rules || [],row=>gameplayRegex(row,listForRegex))
    if (savedMode !== 'none') {
      archive.玩法[savedMode] = {设置:card.战斗模组,基线:card.战包基线 || null,
        词条:staged,变量:battleVars,正则:battleRegex}
      计划.暂存.push('当前玩法的规则、变量、正则和队伍')
    }
    if (!savedMode || savedMode === 'none') {
      if (staged.length || battleVars.length || battleRegex.length) {
        archive.玩法.none = {设置:null,基线:card.战包基线 || null,词条:staged,变量:battleVars,正则:battleRegex}
        计划.暂存.push('已有玩法规则与配置')
      }
    }
    delete card.战斗模组
    delete card.战包基线
    variables.variables = authorVars
    regex.rules = authorRegex
    archive.变量 = []
    archive.正则 = []
    if (next.玩法 !== 'none') {
      const saved = archive.玩法[next.玩法]
      let scoped
      if (saved && saved.设置 && typeof saved.设置 === 'object') {
        scoped = saved
        scoped.设置.启用 = true
        /* 旧档案缺当前自定义包时，只从本次来源补一份；
           已有旧版本原样保留，不用新登记包静默覆盖。 */
        if (目标包项) {
          const 已有 = Array.isArray(scoped.设置.自定义包) ? scoped.设置.自定义包 : []
          const 已有主包 = 已有.some(item=>item?.id != null && String(item.id) === String(目标包项.id))
          if (!已有主包) {
            scoped.设置.自定义包 = [...已有, structuredClone(目标包项.记录)]
            计划.提醒.push('恢复的旧档案缺少自定义包「' + 目标包项.id + '」，已按当前来源补入')
          }
          if (!scoped.设置.包覆盖 || typeof scoped.设置.包覆盖 !== 'object' ||
              Array.isArray(scoped.设置.包覆盖) || !Object.keys(scoped.设置.包覆盖).length) {
            scoped.设置.包覆盖 = structuredClone(目标包项.包)
          }
        }
        计划.恢复.push('该玩法原有的队伍、规则、变量与正则')
      } else {
        const initial = 创建基础内容(card.name || '作品',next,来源).card
        const generated = 初始玩法内容(initial,next)
        initial.战斗模组.选项 = generated.options
        initial.战斗模组.环境 = generated.environment
        scoped = {设置:initial.战斗模组,基线:null,词条:generated.entries.map(entry=>编码行(encode, entry)),
          变量:generated.vars.variables,正则:generated.regex.rules}
      }
      const scoped词条 = Array.isArray(scoped.词条) ? scoped.词条 : []
      const scoped变量 = Array.isArray(scoped.变量) ? scoped.变量 : []
      const scoped正则 = Array.isArray(scoped.正则) ? scoped.正则 : []
      card.战斗模组 = scoped.设置
      card.战包基线 = scoped.基线 || 初始条目基线(scoped词条.map(row=>row.entry))
      entries = 合并条目(entries,scoped词条)
      variables.variables = 合并声明(authorVars,scoped变量,row=>row.title,'变量')
      regex.rules = 合并声明(authorRegex,scoped正则,row=>row.id,'正则')
      archive.变量 = scoped变量.map(row=>row.id)
      archive.正则 = scoped正则.map(row=>row.id)
      if (目标包项) 计划.恢复.push('自定义包「' + 目标包项.id + '」随目标配置写入')
      if (!card.战斗模组.队伍?.length) 计划.提醒.push('进入规则与玩法设置初始队伍后，可导出这套玩法的前端。')
    }
  }

  // 分组和关系等作者数据仍保留在工程，资源库按已经保存的组合筛选。
  const creation = {...next,初始化状态:'已初始化',已完成阶段:['基础配置','呈现格式',
    ...(next.玩法==='none' ? [] : ['玩法规则与变量','玩法显示正则'])]}
  return {计划,changed:true,card,graph,archive,entries,vars:variables,regex,creation}
}

