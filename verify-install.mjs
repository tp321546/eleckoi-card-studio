import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const HOME = path.join(os.homedir(), 'AppData', 'Roaming', 'eleckoi-desktop', 'dsh-runtime', 'home')
const P = path.join(HOME, 'profiles', 'desktop', 'node_modules', 'eleckoi-card-runtime')
const CONFIG_PATH = path.join(HOME, 'eleckoi-card-runtime.json')

/* 真实环境里 DSH 会设 DSH_HOME 指向这里 */
process.env.DSH_HOME = HOME
/* 验证脚本不碰工作台：插件 apply 顺手会把工作台拉起来（端口被占时
   还会收掉正在跑的那个），既会改用户正在用的实例，也会让本进程挂着不退出。 */
process.env.DSH_CARD_NO_STUDIO = '1'

console.log('=== 1. 按名字能不能解析到 ===')
const entry = path.join(HOME, 'profiles', 'desktop', 'node_modules', 'eleckoi-card-runtime', 'package.json')
const pkg = JSON.parse(fs.readFileSync(entry, 'utf8'))
console.log('  name=' + pkg.name + ' main=' + pkg.main + ' type=' + pkg.type)
console.log('  dsh.bundle.patch=' + (pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch))

console.log('=== 2. 模块能不能加载（导出对不对）===')
const mod = await import(pathToFileURL(path.join(P, 'lib', 'index.js')).href)
console.log('  export name = ' + mod.name)
console.log('  export inject = ' + JSON.stringify(mod.inject))
console.log('  export apply = ' + typeof mod.apply)

console.log('=== 3. apply 能不能注册上去 ===')
let reg = null
const 卸载回调 = []
function 模拟Effect(fn) {
  const dispose = fn()
  if (typeof dispose === 'function') 卸载回调.push(dispose)
}
const ctx = {
  inject(deps, fn) {
    if (deps.includes('sessionQuery')) fn({ sessionQuery: null, effect: 模拟Effect })
  },
  effect: 模拟Effect,
  eleckoiConversationLifecycle: { register(p) { reg = p; return () => { reg = null } } }
}

/* ============================================================
   第 4 步：projected 为空时不许崩。
   ------------------------------------------------------------
   原来的写法直接取 mine[0].slice(0, 150) —— 只要这一轮一条都没投进去
   （strict 过滤 / byCharacter 没配 / 工程名对不上 / 工程还没导出），
   mine 就是空数组，脚本抛 TypeError 退出，前 3 步的结论也跟着白打了。

   现在先判断空：空了就把「为什么空」说清楚（配置、工程路径、原因、
   怎么改），然后以非 0 退出 —— 这是「第 4 步失败」，不是脚本崩了。
   ============================================================ */
function 去序号后缀(s) {
  return String(s || '').replace(/[(（]\s*\d+\s*[)）]\s*$/, '').trim()
}

/* 和插件 lib/index.js 的 resolveProject 同一套判断。
   装了 __internals 就先用插件自己的（真源），没有才退回这份兜底 ——
   两边口径要一致，别在这里另发明一套。 */
function 解析工程(cfg, characterName) {
  try {
    if (mod && mod.__internals && typeof mod.__internals.resolveProject === 'function') {
      return mod.__internals.resolveProject(cfg, characterName)
    }
  } catch (e) {}
  if (!cfg) return null
  const 按名 = cfg.byCharacter || {}
  const 默认根 = cfg.root || null
  const 默认工程 = cfg.project || 'stardust'
  let 规 = null
  const v = 按名[characterName]
  if (v) {
    /* 字符串 = 另一个工程根目录（和插件注释一致，别当成工程名） */
    规 = (typeof v === 'string')
      ? { root: v, project: 默认工程 }
      : { root: (v && v.root) || 默认根, project: (v && v.project) || 默认工程 }
  } else {
    const 候选 = []
    if (characterName) 候选.push(characterName)
    const 简 = 去序号后缀(characterName)
    if (简 && 候选.indexOf(简) < 0) 候选.push(简)
    for (const 名 of 候选) {
      if (!名 || /[\\/:*?"<>|]/.test(名)) continue
      if (!默认根) continue
      const f = path.join(默认根, 'projects', 名, 'vault', 'runtime-card.json')
      if (fs.existsSync(f)) { 规 = { root: 默认根, project: 名 }; break }
    }
    if (!规 && !cfg.strict) 规 = { root: 默认根, project: 默认工程 }
  }
  if (!规 || !规.root) return null
  const 直 = path.join(规.root, 'vault', 'runtime-card.json')
  return { root: 规.root, cardFile: fs.existsSync(直) ? 直 : path.join(规.root, 'projects', 规.project, 'vault', 'runtime-card.json') }
}

function 配置现值(cfg, k) {
  if (!cfg || !Object.prototype.hasOwnProperty.call(cfg, k)) return '（没有这一项）'
  const v = cfg[k]
  if (v === undefined) return '（没有这一项）'
  if (v === null) return 'null'
  if (typeof v === 'object') {
    try { return JSON.stringify(v) } catch (e) { return '（不是 JSON）' }
  }
  return String(v)
}

function 列工程(root) {
  if (!root) return ''
  try {
    return fs.readdirSync(path.join(String(root), 'projects'))
      .filter(function (f) { return !/^\./.test(f) })
      .slice(0, 12).join('、')
  } catch (e) { return '' }
}

/* 说清楚「这一轮为什么一条都没投进去」。返回行数组，不直接打印 ——
   测试可以按关键字断言，别把判断和输出绑死。 */
function 投影为空诊断(概况) {
  const cfg = 概况.cfg
  const cfgPath = 概况.cfgPath
  const characterName = 概况.characterName || ''
  const projectedCount = Number(概况.projectedCount) || 0
  const 行 = []
  const 原因 = []

  const 有配置 = !!(cfg && typeof cfg === 'object')
  const 按名 = (有配置 && cfg.byCharacter && typeof cfg.byCharacter === 'object') ? cfg.byCharacter : {}
  const 按名条数 = Object.keys(按名).length
  const 列过角色 = !!按名[characterName]

  if (!有配置) {
    原因.push({ 名: '配置路径', 说: '配置文件不存在或读不了：' + cfgPath + (概况.配置读不了 ? '（' + 概况.配置读不了 + '）' : '') })
  } else {
    if (!cfg.root) 原因.push({ 名: '配置路径', 说: '配置里没有 root —— 插件不知道去哪找卡工程' })
    else if (!fs.existsSync(cfg.root)) 原因.push({ 名: '配置路径', 说: 'root 指向的目录不存在：' + cfg.root })
  }

  let proj = null
  try { proj = 解析工程(cfg, characterName) } catch (e) { proj = null }

  if (有配置) {
    if (!proj) {
      if (cfg.strict === true) {
        let 说 = 'strict=true，角色「' + (characterName || '(没名字)') + '」没有匹配到任何工程'
        if (!按名条数) 说 += '；byCharacter 是空的（缺 byCharacter）'
        else if (!列过角色) 说 += '；byCharacter 里有 ' + 按名条数 + ' 条，但没有这个角色（缺 byCharacter）'
        原因.push({ 名: 'strict 过滤', 说: 说 })
      } else {
        原因.push({ 名: '没匹配上工程', 说: 'byCharacter 没配这个角色，按工程名也没找到同名工程' })
      }
    } else if (!fs.existsSync(proj.cardFile)) {
      原因.push({ 名: '工程名不存在', 说: '找不到运行文件：' + proj.cardFile + '（project=' + 配置现值(cfg, 'project') + '）' })
    } else {
      let 卡 = null
      let 读不了 = ''
      try { 卡 = JSON.parse(fs.readFileSync(proj.cardFile, 'utf8')) } catch (e) { 读不了 = (e && e.message) || String(e) }
      const 条 = (卡 && Array.isArray(卡.entries)) ? 卡.entries.length : 0
      if (读不了) 原因.push({ 名: '运行文件读不了', 说: proj.cardFile + '：' + 读不了 })
      else if (!条) 原因.push({ 名: '运行文件里没有条目', 说: '工程找到了（' + proj.cardFile + '），但卡里一条条目都没有 —— 先在工作室里导出一次' })
      else 原因.push({ 名: '投影被过滤', 说: '工程里明明有 ' + 条 + ' 条，投影后一条都没进（可能全部 dormant、条件不过、关键词没命中，或设置库基线被换掉了）' })
    }
  }
  if (!原因.length) 原因.push({ 名: '投影为空', 说: '插件这一轮没有往 projected 里写任何条目，但没找到明确的配置原因' })

  行.push('  ✗ 第 4 步失败：projected 里我投进去的条目 = 0（总条目 ' + projectedCount + ' 条，没有一条是我投的）')
  原因.forEach(function (r) { 行.push('     原因：' + r.名 + ' —— ' + r.说) })
  行.push('     当前配置：' + cfgPath)
  行.push('       project     = ' + 配置现值(cfg, 'project'))
  行.push('       strict      = ' + 配置现值(cfg, 'strict'))
  行.push('       byCharacter = ' + 配置现值(cfg, 'byCharacter'))
  行.push('       root        = ' + 配置现值(cfg, 'root'))
  行.push('     这一轮的角色：' + (characterName || '(没名字)') + '（' + (列过角色 ? '在' : '不在') + ' byCharacter 里）')

  let 期望卡 = ''
  if (proj && proj.cardFile) 期望卡 = proj.cardFile
  else if (有配置 && cfg.root) 期望卡 = path.join(String(cfg.root), 'projects', String(cfg.project || 'stardust'), 'vault', 'runtime-card.json')
  if (期望卡) 行.push('     插件会去读：' + 期望卡 + (fs.existsSync(期望卡) ? '（文件在）' : '（文件不存在）'))

  const 工程名 = (有配置 && cfg.project) ? String(cfg.project) : '工程名'
  const 根 = (有配置 && cfg.root) ? String(cfg.root) : ''
  行.push('     修复建议：')
  if (!有配置) {
    行.push('       ① 先启动一次 ElecKoi，让它生成配置文件：' + cfgPath)
    行.push('       ② 然后在工作台里导出至少一张卡（会写出 projects/<工程名>/vault/runtime-card.json）')
  } else if (!proj) {
    if (cfg.strict === true) {
      行.push('       ① 在 ' + cfgPath + ' 的 byCharacter 里加一条（对象写法最明确）：')
      行.push('            "' + (characterName || '角色名') + '": { "root": ' + JSON.stringify(根 || '<工作室根目录>') + ', "project": "' + 工程名 + '" }')
      行.push('       ② 或者把 strict 改成 false（没列进 byCharacter 的角色会退回 project=' + 工程名 + '）')
      行.push('       ③ 确认 project 写的是 ' + (根 || '<root>') + ' 下 projects 里的工程目录名，不是卡名')
    } else {
      行.push('       ① 在 byCharacter 里给这个角色指定工程（对象写法：{"root": "…", "project": "…"}）')
      行.push('       ② 或者把工程目录名改成和角色名一致（' + (根 || '<root>') + ' 下 projects 里）')
    }
  } else {
    行.push('       ① 检查 config.project 是否等于 projects 下的工程目录名（现有：' + (列工程(根) || '（读不到）') + '）')
    行.push('       ② 在工作室里打开这张卡并导出一次，确认写出 ' + (proj.cardFile || '运行文件'))
    行.push('       ③ 确认卡里至少有一条条目，且没有被全部过滤（dormant / 条件不过 / 关键词没命中）')
  }
  行.push('     （这是第 4 步失败 —— 前 3 步的结论仍然有效；退出码会是非 0。）')
  return 行
}

async function 核对投影() {
  console.log('=== 4. 用真实卡工程跑一次 prepare ===')
  let cfg = null
  let 配置读不了 = ''
  try {
    cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
  } catch (err) {
    配置读不了 = (err && err.message) || String(err)
  }

  const 默认角色名 = '星尘物语'
  if (配置读不了) {
    投影为空诊断({ cfg: null, cfgPath: CONFIG_PATH, characterName: 默认角色名, projectedCount: 0, 配置读不了: 配置读不了 })
      .forEach(function (s) { console.log(s) })
    process.exitCode = 1
  } else {
    console.log('  配置 root=' + cfg.root + ' project=' + cfg.project)
    const entries = [{ id: 'baked', title: '别人的', iconId: 'x', kind: 'normal', createdAt: '2020-01-01T00:00:00Z' }]
    const input = {
      operationId: 'op1', conversationId: 'conv-probe', runtimeSessionId: 's1', turn: 3,
      text: '我拔出星尘剑', model: {},
      runtime: { conversationId: 'conv-probe', runtimeSessionId: 's1',
        conversationContext: { characterId: 'c1', characterName: 默认角色名, persona: {}, history: [], historyMode: 'prefix', currentPromptText: '我拔出星尘剑' },
        disabledToolGroupIds: [], agentPreset: { id: 'p', versionId: 'v', name: 'n', roleplayPlan: { steps: [] } },
        settingLibraryBaseline: {
          source: { characterId: 'c1', name: 's', entries: entries, groups: [], promptPositions: [] },
          projected: { characterId: 'c1', name: 'p', entries: entries.slice(), groups: [], promptPositions: [] }
        } }
    }
    await reg.prepare(input)
    const baseline = input.runtime && input.runtime.settingLibraryBaseline
    const pr = (baseline && baseline.projected) || null
    const prEntries = (pr && Array.isArray(pr.entries)) ? pr.entries : []
    const mine = prEntries.filter(function (e) { return e.id !== 'baked' })
    console.log('  projected 条目数 = ' + prEntries.length + '（含 1 条别人的）')
    console.log('  characterId 保留 = ' + (pr && pr.characterId))
    if (!mine.length) {
      const 本轮角色 = (input.runtime.conversationContext && input.runtime.conversationContext.characterName) || 默认角色名
      投影为空诊断({ cfg: cfg, cfgPath: CONFIG_PATH, characterName: 本轮角色, projectedCount: prEntries.length })
        .forEach(function (s) { console.log(s) })
      console.log('  · 跳过 afterSave（没有我投的条目，没有可记账的）')
      process.exitCode = 1
    } else {
      console.log('  我投进去的 ' + mine.length + ' 条：' + mine.slice(0, 5).map(function (e) { return e.title }).join('、') + '…')
      console.log('  样例：' + JSON.stringify(mine[0]).slice(0, 150))
      await reg.afterSave({ conversationId: 'conv-probe', runtimeSessionId: 's1', turn: 3, operationId: 'op1' })
      const sf = path.join(HOME, 'eleckoi-card-runtime', 'conv-probe.json')
      console.log('  S 记账写了吗 = ' + fs.existsSync(sf) + (fs.existsSync(sf) ? '（' + Object.keys(JSON.parse(fs.readFileSync(sf, 'utf8')).S).length + ' 条）' : ''))
    }
  }

  /* 只删这次探针写的那一个状态文件 —— 别删整个目录：
     那里面是作者所有对话的运行状态（S 表 / 变量 / 历史），不该被自检清掉。 */
  try { fs.rmSync(path.join(HOME, 'eleckoi-card-runtime', 'conv-probe.json'), { force: true }) } catch (err) {}

  if (!process.exitCode) {
    console.log('')
    console.log('✓ 装好的那份能加载、能注册、能算出投影')
  }
}

try {
  mod.apply(ctx)
  console.log('  id = ' + (reg && reg.id))
  console.log('  prepare/afterSave/prepareRestore = ' + [reg.prepare, reg.afterSave, reg.prepareRestore].map(f => typeof f).join(' / '))
  await 核对投影()
} finally {
  for (const dispose of 卸载回调.reverse()) dispose()
}
