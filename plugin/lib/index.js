/* ============================================================
   eleckoi-card-runtime · 运行端插件（宿主半边）
   ------------------------------------------------------------
   每一轮生成之前：读卡的运行文件 → 算档位 → 写进
   input.runtime.settingLibraryBaseline.projected，ElecKoi 就拿这份去用。

   为什么不做成导出器：重要性 / 地板 / 半衰期这些参数只在插件侧，
   ElecKoi 的设定库没有地方放它们。所以「参数归插件、结果归 ElecKoi」。
   ============================================================ */

import { makeStudio, 开浏览器 } from './studio.mjs'
import { createAssetBridge } from './asset-bridge.mjs'
import { createG08TrustProfile } from './g08-trusted-work.mjs'
import { assistantNative } from './assistant-native.js'
import { 安装回合候选 } from './lib-turn-choices.mjs'
import { 安装Gal正文兼容 } from './roleplay-reply-compat.mjs'
import { 字数键, 验证回复偏好, 读取回复偏好库, 读取代言EJS, 构造回复字数提示, 代言键, 控件值转代言档位, 读取作者代言档位, 已原生回复偏好, 更新既有原生回复偏好 } from './lib-reply-preferences.mjs'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import {
  filterRelationStageEntries,
  relationStageScopeOf,
  resolveRelationStageScope,
} from './lib-galgame-stage-inject.mjs'

export const name = 'eleckoi-card-runtime'
export const inject = ['eleckoiConversationLifecycle']

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const CONFIG_PATH = path.join(DSH_HOME, 'eleckoi-card-runtime.json')
const STATE_DIR = path.join(DSH_HOME, 'eleckoi-card-runtime')
const LOG_FILE = path.join(DSH_HOME, 'eleckoi-card-runtime.log')

/* ---------- 共享引擎：和制作器同一份（build-plugin.mjs 同步） ---------- */
const E = {}
{
  const box = {}
  vm.createContext(box)
  vm.runInContext(fs.readFileSync(path.join(PACKAGE_ROOT, 'lib', 'engine.js'), 'utf8'), box, { filename: 'engine.js' })
  Object.assign(E, box)
}
const PRISTINE_CONFIG = JSON.parse(JSON.stringify(E.CONFIG))

const LOG_PREFIX = '[卡运行] '
/* 同时写 console 和文件 —— ElecKoi 的图形界面看不到宿主进程的 stdout。 */
function log() {
  const a = Array.prototype.slice.call(arguments)
  const line = new Date().toISOString() + ' ' + LOG_PREFIX + a.join(' ') + '\n'
  try { console.log(LOG_PREFIX + a.join(' ')) } catch (e) {}
  try { fs.mkdirSync(DSH_HOME, { recursive: true }); fs.appendFileSync(LOG_FILE, line, 'utf8') } catch (e) {}
}
function warn() { log('[注意] ' + Array.prototype.slice.call(arguments).join(' ')) }

/* ---------- 配置 ---------- */
function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) } catch (e) { return {} }
}
/* 哪个角色用哪个卡工程。
   ------------------------------------------------------------
   配置长这样：
     {
       "root": "…/eleckoi-card-studio",     // 默认工程（没列在 byCharacter 里的角色用它）
       "project": "stardust",
       "strict": false,                      // true = 只接受显式映射或角色同名工程
       "byCharacter": {
         "星尘物语": "stardust",              // 同一个 root 下的另一个工程，写字符串就行
         "另一个角色": { "root": "…/另一个工程目录", "project": "cardb" }
       }
     }

   **为什么要有 strict**：一开始 byCharacter 是空的，于是**每一个角色**
   （包括完全无关的原创角色）都被塞进了同一张卡的设定。
   这不是 ID 冲突 —— ElecKoi 的设定库按角色分开存 —— 而是**喂错了卡**。

   没配 strict 时，未列出的角色仍然走默认工程，但**每次都会在日志里点名**，
   免得你又遇到「怎么我的角色用着别人的设定」。

   **阶段注入的绑定与上面不同**：宿主安装默认 `strict:true`；即使 `byCharacter`
   为空，只要运行卡卡名/工程目录名与角色名一致（运行卡卡名别名）仍会注入。
   阶段路径不使用单工程/默认工程兜底，见下方 `resolveStageProject`。 */
/* 工作台在哪儿（配置的 root 优先，没有就用插件自带的 `工作室/`）。
   两边必须用同一个判断 —— 否则会出现「工作台在 A 跑、卡运行时去 B 找卡」，
   而那正是让「星尘物语」在 ElecKoi 里一直没生效的原因（2026-10-31）。 */
function 是临时解压目录(r) {
  const s = String(r || '').replace(/\//g, '\\')
  if (!s) return false
  return /\\AppData\\Local\\Temp\\/i.test(s)
    || /360zip\$Temp|Rar\$|7zO[0-9A-Fa-f]+|WinRAR|Bandizip\\Temp|\\Temp\\pk\d+/i.test(s)
}

function 有效工作室根(defRoot) {
  /* **判据是 `server.mjs`，不是 `projects/`**（和工作台 `studio.mjs` 的 `有效根` 同一把尺子）。
     刚装好的插件 `工作室/projects/` 还不存在（第一次运行时才建），
     用 `projects` 判会把自带工作室判成"无效"，又退回到那个已经被删掉的配置 root。
     **2026-12-04 丢卡硬守卫**：若配置里的 root 落在 Temp / 360zip$Temp / Rar$ 等压缩软件临时目录，
     强制忽略并切回插件自带的持久 工作室/，避免临时目录被清导致丢卡或劫持新版本。 */
  const 是工作室 = function (r) {
    try {
      if (!r) return false
      /* **两个标志满足一个就算**：`server.mjs`（装好的插件里一定有）
         或 `projects/`（作者自己的开发目录、或者刚跑过一次的插件）。
         只认 `server.mjs` 会误伤"只有工程没有代码"的目录（测试夹具就是这种）。 */
      return fs.existsSync(path.join(r, 'server.mjs')) || fs.existsSync(path.join(r, 'projects'))
    } catch (e) { return false }
  }
  const 自带 = (function () {
    try { return path.join(PACKAGE_ROOT, '工作室') } catch (e) { return '' }
  })()
  if (defRoot && 是临时解压目录(defRoot) && 是工作室(自带)) {
    warn('配置中的 root 指向临时/压缩预览目录（' + defRoot + '），已自动切换至插件自带持久工作室目录以防丢卡：' + 自带)
    return 自带
  }
  if (是工作室(defRoot)) return defRoot
  if (是工作室(自带)) return 自带
  return defRoot || ''
}

/* 工作室里「真的做完了」的工程（有 runtime-card.json）。
   用来做单卡兜底：作者只做了一张卡、ElecKoi 里也只有一个角色时，
   不该逼他先学会配 byCharacter。 */
function 列有运行卡的工程(根) {
  try {
    const p2 = path.join(根, 'projects')
    return fs.readdirSync(p2, { withFileTypes: true })
      .filter(function (d) {
        return d.isDirectory() && d.name.charAt(0) !== '.' && d.name.indexOf('__') !== 0 && !/e2e/i.test(d.name)
      })
      .filter(function (d) { return fs.existsSync(path.join(p2, d.name, 'vault', 'runtime-card.json')) })
      .map(function (d) { return d.name })
  } catch (e) { return [] }
}

/* 阶段注入专用：**只认显式绑定**。
   ------------------------------------------------------------
   非 strict 的单卡兜底和默认工程兜底是给「别的宿主功能」用的便捷入口，
   不能拿来判断「这张卡的阶段属于当前角色」——否则只有一张 Galgame 工程时，
   任何无关普通卡都会被喂上阿棠的阶段（GLM+DS 复审 G03）。
   这里只接受两种来源：
     ① eleckoi-card-runtime.json 的 byCharacter 显式映射；
     ② 工程目录名 / 运行卡里的卡名（工程别名）与当前角色名一致。
   实际含义：`strict:true` + `byCharacter:{}` 也能工作 —— 只要运行卡的
   `card.name` / `card.title`（或工程目录名）与角色名一致；别名不是 ElecKoi
   角色名的模糊匹配，也不使用单工程 / 默认工程兜底。
   对不上就返回 null：没有可靠依据时宁可不注入。
   2026-11-20 已在 ElecKoi 0.3.4 隔离宿主用真实工作台 Galgame 与 B1 普通卡
   成品补验（首出站 + 原生 eleckoi_read_setting_files）。 */
function 去编号后缀(s) {
  return String(s == null ? '' : s).replace(/[(（]\s*\d+\s*[)）]\s*$/, '').trim()
}
function 工程别名(根, 工程) {
  const 名 = []
  const 加 = function (x) {
    const s = String(x == null ? '' : x).trim()
    if (s && 名.indexOf(s) < 0) 名.push(s)
    const t = 去编号后缀(s)
    if (t && 名.indexOf(t) < 0) 名.push(t)
  }
  加(工程)
  try {
    const card = readRuntimeCard(path.join(根, 'projects', 工程, 'vault', 'runtime-card.json'))
    if (card && card.card) { 加(card.card.name); 加(card.card.title) }
    if (card && card.project) 加(card.project)
  } catch (e) {}
  return 名
}
function resolveStageProject(cfg, characterName) {
  if (!cfg) return null
  const byName = cfg.byCharacter || {}
  const defRoot = cfg.root || null
  const defProj = cfg.project || 'stardust'
  const 角色 = String(characterName == null ? '' : characterName)
  const 键们 = []
  if (角色) 键们.push(角色)
  const 简 = 去编号后缀(角色)
  if (简 && 键们.indexOf(简) < 0) 键们.push(简)

  /* ① 作者显式配置的映射（对象或工程根字符串，语义与 resolveProject 一致）。 */
  for (const k of 键们) {
    const v = byName[k]
    if (!v) continue
    const spec = (typeof v === 'string')
      ? { root: v, project: defProj }
      : { root: (v && v.root) || defRoot, project: (v && v.project) || defProj }
    if (!spec.root) continue
    const direct = path.join(spec.root, 'vault', 'runtime-card.json')
    const cardFile = fs.existsSync(direct) ? direct : path.join(spec.root, 'projects', spec.project, 'vault', 'runtime-card.json')
    if (fs.existsSync(cardFile)) return { root: spec.root, cardFile: cardFile, boundBy: 'config', 按名: spec.project || '' }
  }

  /* ② 工程别名：目录名或运行卡卡名与当前角色一致。 */
  const root = 有效工作室根(defRoot)
  if (!root) return null
  for (const 工程 of 列有运行卡的工程(root)) {
    const 名们 = 工程别名(root, 工程)
    for (const 名 of 名们) {
      if (键们.indexOf(名) >= 0) {
        return { root: root, cardFile: path.join(root, 'projects', 工程, 'vault', 'runtime-card.json'), boundBy: 'alias', 按名: 工程 }
      }
    }
  }
  return null
}

function resolveProject(cfg, characterName) {
  if (!cfg) return null
  let 按名认的 = ''
  const byName = cfg.byCharacter || {}
  const defRoot = cfg.root || null
  const defProj = cfg.project || 'stardust'

  let spec = null
  let mapped = false
  const v = byName[characterName]
  if (v) {
    mapped = true
    /* 字符串 = **另一个工程根目录**（和最初的语义一致，别改）
       对象 = { root, project } 完整指定，用来指同一个 studio 下的另一个工程 */
    spec = (typeof v === 'string')
      ? { root: v, project: defProj }
      : { root: (v && v.root) || defRoot, project: (v && v.project) || defProj }
  } else {
    /* ============================================================
       **没配 byCharacter 也不要就此「什么都不做」。**
       ------------------------------------------------------------
       用户：「注意，我全程都是用插件做的，所以出问题也是插件有问题」

       日志里就一行：
         角色「《道渊》v5.4.2」没匹配上任何工程，插件这轮什么都不做。

       而配的是 `strict: true` + `byCharacter: {}` —— 那等于**对所有角色
       都什么都不做**：运行时那套（投设定、记账、EJS 渲染）一个都不生效。
       作者不知道要往 byCharacter 里填东西，他只知道「我用插件做的卡，怎么没用」。

       ---- 现在按**工程名**对一次 ----
       工作室里一个工程就是一张卡，而工程名默认就是卡名。
       所以「角色的名字 == 某个工程目录的名字」时，那就是它。

       这不动 strict 的本意（strict 是防「把 A 的设定喂给 B」）：
       名字**完全一致**才认，而且是**先看作者有没有手配**（上面那段）。
       对不上还是什么都不做，并且照旧在日志里点名。

       ElecKoi 导入重名角色会自动加后缀（《道渊》v5.4.2(1)），
       所以两边的括号后缀都要能对得上。
       ============================================================ */
    const 去后缀 = function (s) { return String(s || '').replace(/[(（]\s*\d+\s*[)）]\s*$/, '').trim() }
    const 候选 = []
    if (characterName) 候选.push(characterName)
    const jian = 去后缀(characterName)
    if (jian && 候选.indexOf(jian) < 0) 候选.push(jian)
    for (const 名 of 候选) {
      if (!名 || /[\\/:*?"<>|]/.test(名)) continue
      /* ============================================================
         **配置里的 root 可能已经不存在了**（换机器 / 删目录 / 改过盘符）。
         ------------------------------------------------------------
         原来这行写的是 `defRoot || (typeof HERE === 'string' ? HERE : '')` ——
         而 **`HERE` 在这个文件里根本没有定义**（`typeof` 对未定义变量返回 'undefined'，
         不报错，所以一直没被发现）。于是它永远只用配置里的 `defRoot`。

         工作台那边早有兜底（`studio.mjs` 的 `有效根`：配置的 root 没有 server.mjs
         就用插件自带的 `工作室/`），但**卡运行时没有**。结果：
           工作台在 `plugin/工作室/` 里跑得好好的，
           卡运行时却去一个空目录里找 `projects/星尘物语/...` → 永远找不到
           → `strict: true` 时「什么都不做」，作者以为卡没生效。

         实测（2026-10-31）：配置 `root` = `C://...//Desktop//eleckoi-card-studio`（已删），
         `unmapped.log` 里躺着「星尘物语」—— 那张卡在 ElecKoi 里根本没跑起来。

         规则和 `挑工程` 一致：配置的 root 里有 projects 就用它，否则用插件自带的。
         ============================================================ */
      const tryRoot = 有效工作室根(defRoot)
      if (!tryRoot) continue
      const cardFile = path.join(tryRoot, 'projects', 名, 'vault', 'runtime-card.json')
      if (fs.existsSync(cardFile)) { spec = { root: tryRoot, project: 名 }; mapped = true; 按名认的 = 名; break }
    }
    if (!spec) {
      /* ============================================================
         **单卡兜底：工作室里只有一张"做完了"的卡，那就用它。**
         ------------------------------------------------------------
         作者就做了一张卡，ElecKoi 里也就一个角色 —— 名字没对上（他给工程起名
         「我的卡」，角色叫「星尘物语」），于是 `strict: true` 让插件**什么都不做**：
         不投设定、不记账、不渲染。他只会觉得「插件坏了」。

         实测（2026-10-31）：装好的插件里只有「我的卡」「我的新卡」两个工程，
         而 `unmapped.log` 里躺着「星尘物语」—— 这张卡在 ElecKoi 里从来没跑起来过。

         单一工程也不能证明它属于当前角色。strict 下只接受显式绑定或同名匹配，
         不可把唯一工程静默投给任意角色；非 strict 的单卡便捷入口仍保留。
         ============================================================ */
      const 候选工程 = 列有运行卡的工程(有效工作室根(defRoot))
      if (!cfg.strict && 候选工程.length === 1) {
        spec = { root: 有效工作室根(defRoot), project: 候选工程[0] }
        mapped = true
        按名认的 = 候选工程[0]
      } else if (!cfg.strict) {
        /* **这里也必须用有效根**：原来写的是 `defRoot`，配置那个目录早删了，
           于是「不 strict」也照样指着一个空目录 —— 和不修一样。 */
        spec = { root: 有效工作室根(defRoot), project: defProj }
      }
    }
  }
  if (!spec || !spec.root) return null

  const direct = path.join(spec.root, 'vault', 'runtime-card.json')
  if (fs.existsSync(direct)) return { root: spec.root, cardFile: direct, mapped: mapped, 按名: 按名认的 }
  return { root: spec.root, cardFile: path.join(spec.root, 'projects', spec.project, 'vault', 'runtime-card.json'), mapped: mapped, 按名: 按名认的 }
}

/* ---------- 运行文件（带 mtime 缓存，prepare 在请求前 await，要快） ---------- */
const cardCache = new Map()
function readRuntimeCard(cardFile) {
  let st
  try { st = fs.statSync(cardFile) } catch (e) { return null }
  const hit = cardCache.get(cardFile)
  if (hit && hit.mtime === st.mtimeMs) return hit.card
  try {
    const card = JSON.parse(fs.readFileSync(cardFile, 'utf8'))
    cardCache.set(cardFile, { mtime: st.mtimeMs, card: card })
    return card
  } catch (err) { warn('运行文件读不了：' + err.message); return null }
}

/* 关系范围只读作者真正保存的剧情图；运行卡本身不带图。
   缺文件/坏 JSON 时返回 null，启用范围的卡因此 fail closed（不注入）。 */
const stageGraphCache = new Map()
function readStageGraph(cardFile) {
  const file = path.join(path.dirname(cardFile), 'storymap.json')
  let st
  try { st = fs.statSync(file) } catch (e) { return null }
  const hit = stageGraphCache.get(file)
  if (hit && hit.mtime === st.mtimeMs) return hit.graph
  try {
    const graph = JSON.parse(fs.readFileSync(file, 'utf8'))
    stageGraphCache.set(file, { mtime: st.mtimeMs, graph })
    return graph
  } catch (err) {
    warn('关系阶段剧情图读不了（启用在场范围时不注入）：' + err.message)
    return null
  }
}

/* ---------- 每聊天的状态 ---------- */
function stateFile(conversationId) {
  const safe = String(conversationId).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 120)
  return path.join(STATE_DIR, safe + '.json')
}
function loadJournal(conversationId) {
  try {
    const j = JSON.parse(fs.readFileSync(stateFile(conversationId), 'utf8'))
    return { card: j.card || '', S: j.S || {}, vars: j.vars || {}, history: Array.isArray(j.history) ? j.history : [] }
  } catch (e) { return { card: '', S: {}, vars: {}, history: [] } }
}
function saveJournal(conversationId, jr) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true })
    const history = (jr.history || []).slice(-40)
    fs.writeFileSync(stateFile(conversationId),
      JSON.stringify({ card: jr.card, S: jr.S, vars: jr.vars, history: history }, null, 2), 'utf8')
  } catch (err) { warn('状态存不下：' + err.message) }
}

/* ---------- 参数：把卡里的校准值盖到引擎上（每次从干净副本开始） ---------- */
function applyParams(params) {
  Object.assign(E.CONFIG, PRISTINE_CONFIG)
  if (!params || typeof params !== 'object') return
  Object.keys(PRISTINE_CONFIG).forEach(function (k) {
    if (typeof params[k] === 'number' && isFinite(params[k])) E.CONFIG[k] = params[k]
  })
}

/* ---------- 上下文 ---------- */
function buildCtx(card, input, journal) {
  const v = journal.vars || {}
  const locName = v['当前地点'] || v['地点'] || ''
  let locShort = ''
  if (locName) {
    const hit = (card.entries || []).filter(function (e) { return e.title === locName })[0]
    if (hit) locShort = hit.short
  }
  const degCache = {}
  return {
    turn: input.turn || 1,
    storyTime: input.turn || 1,
    scene: { location: locShort },
    inDegree: function (short) {
      if (degCache[short] === undefined) {
        let n = 0
        ;(card.entries || []).forEach(function (e) {
          (e.links || []).forEach(function (l) { if (l.to === short) n++ })
        })
        degCache[short] = n
      }
      return degCache[short]
    }
  }
}

/* AI 自己说过的话 + 当前还看得见的轮次 —— 从**宿主可见会话面**里读。
   ------------------------------------------------------------
   数据形状（在真实 session.v4.jsonl 上验过，不是猜的）：
     { type: 'assistant/message', seq, time, surfaceOp: 'append',
       data: { turn, step, message: { role: 'assistant',
                 content: [ { type: 'text', text: '…' } ] } } }

   两件事必须分开：
     · 原文可以从 assistant/message 的 content 里取；
     · **哪些轮还算数**不能只看原始日志 —— 撤回/重生会把旧消息用
       `surfaceOp: { op: 'replace', startSeq, endSeq }` 盖掉（shadowed），
       原始行还在，但模型和玩家都已经看不到。还按日志倒着取，就会把
       已删除的内容重新算进账本，重生时还会从 N 累到 N+1。
   压缩（compaction）也用 replace，但它是把旧消息移出模型面、不是删除，
   所以单独认出来，压缩过的旧轮继续算有效。

   拿不到就返回 null：这个功能是加分项，缺了也得照常跑；但账本裁剪
   会明确写一次日志，不假装裁过。 */
const 会话面类型 = ['system/message', 'developer/message', 'user/message', 'assistant/message', 'tool/result']

function 是会话面事件(e) {
  return !!(e && 会话面类型.indexOf(e.type) >= 0)
}
function 事件消息(e) {
  if (!e || !e.data) return null
  return e.data.message || (e.type === 'user/message' ? e.data : null)
}
function 事件文本(e) {
  const 消息 = 事件消息(e)
  const 内容 = 消息 && 消息.content
  if (!Array.isArray(内容)) return ''
  return 内容.filter(function (b) { return b && b.type === 'text' && b.text })
    .map(function (b) { return String(b.text) }).join('')
}
/* 压缩替换和「撤回/重生替换」都长得像 replace。认压缩只看宿主给的类型与
   来源标记，不去猜正文；认不出就按删除处理（宁可不认旧账，也不把已删内容
   继续算进去）。 */
function 是压缩替换(e) {
  if (!e) return false
  if (String(e.type || '').indexOf('compaction/') === 0) return true
  const 消息 = 事件消息(e)
  const 来源 = (消息 && 消息.source) || {}
  if (String(来源.kind || '').indexOf('compact') >= 0) return true
  if (来源.kind === 'plugin' && String(来源.plugin || '').toLowerCase().indexOf('compact') >= 0) return true
  return 事件文本(e).indexOf('<compacted-summary>') >= 0
}
/* 折一次宿主可见面。只用公开事件里的 surfaceOp / data.turn / turn/start：
   · append 进面；
   · replace 去掉 [startSeq, endSeq]，再把替换事件本身放进面；
   · 被 replace 掉的轮：压缩记「压缩过」，其余记「已撤回/重生」。
   没有 surfaceOp 的旧日志、或完全没有轮次信息的日志不可信，直接说读不到。 */
function 分析会话面(events) {
  const 列 = Array.isArray(events) ? events : []
  const bySeq = new Map()
  const seqTurn = new Map()
  const current = []
  const staleTurns = new Set()
  const compactedTurns = new Set()
  let 有面标记 = false
  let 有轮次 = false
  let turn = 0
  for (const e of 列) {
    if (!e || !Number.isSafeInteger(e.seq)) continue
    bySeq.set(e.seq, e)
    if (e.type === 'turn/start') {
      有轮次 = true
      const t = Number(e.data && e.data.turn)
      if (Number.isSafeInteger(t) && t >= 1) turn = t
    }
    const op = e.surfaceOp
    if (op !== undefined) 有面标记 = true
    if (op === 'append') {
      current.push(e.seq)
    } else if (op && typeof op === 'object' && op.op === 'replace') {
      const start = Number(op.startSeq)
      const end = Number(op.endSeq)
      let startIdx = -1
      let endIdx = -1
      if (Number.isSafeInteger(start) && Number.isSafeInteger(end)) {
        for (let i = 0; i < current.length; i++) {
          const s = current[i]
          if (s >= start && s <= end) {
            if (startIdx < 0) startIdx = i
            endIdx = i
          }
        }
      }
      if (startIdx < 0) {
        /* 范围不在当前面上：宿主的 surface 校验本来会拒绝；这里保守地按追加处理。 */
        current.push(e.seq)
      } else {
        const removed = current.slice(startIdx, endIdx + 1)
        const 压缩 = 是压缩替换(e)
        for (const s of removed) {
          const t = seqTurn.get(s)
          if (!Number.isSafeInteger(t) || t < 1) continue
          if (压缩) compactedTurns.add(t)
          else staleTurns.add(t)
        }
        /* 和宿主 foldSurface 一样：原位换掉 [startSeq, endSeq]，不是挪到末尾。 */
        current.splice(startIdx, endIdx - startIdx + 1, e.seq)
      }
    } else if (是会话面事件(e)) {
      /* 没有面标记的会话事件按可见处理，但不能据此做裁剪。 */
      current.push(e.seq)
    }
    if (是会话面事件(e)) {
      let t = Number(e.data && e.data.turn)
      if (!Number.isSafeInteger(t) || t < 1) t = turn
      if (Number.isSafeInteger(t) && t >= 1) {
        seqTurn.set(e.seq, t)
        有轮次 = true
      }
    }
  }
  /* 账本只在 turn/end completed 时记一行，所以判断“这轮还在不在”
     要看它有没有可见的 assistant 消息。只看 user 消息会把“回退保留的
     用户输入”误当成那一轮还完整存在。 */
  const currentAssistantTurns = new Set()
  for (const s of current) {
    const e = bySeq.get(s)
    if (!e || e.type !== 'assistant/message') continue
    const t = seqTurn.get(s)
    if (Number.isSafeInteger(t) && t >= 1) currentAssistantTurns.add(t)
  }
  /* 压缩掉的旧轮继续算有效；真被撤回/重生替换掉的轮不算。 */
  const validTurns = new Set()
  for (const t of currentAssistantTurns) if (!staleTurns.has(t)) validTurns.add(t)
  for (const t of compactedTurns) if (!staleTurns.has(t)) validTurns.add(t)
  return {
    可信: 有面标记 && 有轮次,
    current: current,
    bySeq: bySeq,
    validTurns: validTurns,
    staleTurns: staleTurns
  }
}
async function 读可见会话(runtimeSessionId, rounds) {
  try {
    const q = sessionQuery
    if (!q || typeof q.observeSession !== 'function' || !runtimeSessionId) return null
    const obs = await q.observeSession(runtimeSessionId, { projectionMode: 'none' })
    try {
      const 面 = 分析会话面((obs && obs.events) || [])
      if (!面.可信) return null
      const texts = []
      for (let i = 面.current.length - 1; i >= 0 && texts.length < (rounds || 2); i--) {
        const e = 面.bySeq.get(面.current[i])
        if (!e || e.type !== 'assistant/message') continue
        const s = 事件文本(e)
        if (s) texts.push(s)
      }
      return { ok: true, aiText: texts.reverse().join('\n'), validTurns: 面.validTurns }
    } finally {
      /* observation 是个租约，用完要还 —— 拿不到 dispose 就算了 */
      try {
        if (obs && typeof obs[Symbol.dispose] === 'function') obs[Symbol.dispose]()
        else if (obs && typeof obs[Symbol.asyncDispose] === 'function') await obs[Symbol.asyncDispose]()
      } catch (e) {}
    }
  } catch (err) {
    warn('读不到会话事件（' + ((err && err.message) || err) + '），这一轮按「AI 没说话」算，撤回/重生后的账本裁剪跳过')
    return null
  }
}
async function recentAssistantText(runtimeSessionId, rounds) {
  const 读 = await 读可见会话(runtimeSessionId, rounds)
  return 读 ? 读.aiText : ''
}

/* ---------- 条件边：变量卡着的条目不进 ---------- */
function gatePass(card, entry, vars) {
  const vs = (card.variables && card.variables.variables) || []
  for (let i = 0; i < vs.length; i++) {
    const gates = vs[i].gates || []
    for (let j = 0; j < gates.length; j++) {
      const g = gates[j]
      if (g.short !== entry.short || !g.cond) continue
      if (!evalCond(g.cond, vars)) return false
    }
  }
  return true
}
/* 条件只认 <变量名> <op> <值>；认不出来的一律放行 —— 宁可多给一条，也别把设定吞了。 */
function evalCond(cond, vars) {
  const s = String(cond || '').trim()
  if (!s) return true
  const m = /^(.+?)\s*(<=|>=|==|!=|＜=|＞=|＜|＞|<|>|大于等于|小于等于|大于|小于|等于|不等于)\s*(.+)$/.exec(s)
  if (!m) return true
  const lhsName = m[1].trim().replace(/^「|」$/g, '')
  const cur = vars[lhsName]
  if (cur === undefined) return true
  const rhs = m[3].trim().replace(/^["'「]|["'」]$/g, '')
  const num = function (x) { const n = Number(x); return isFinite(n) ? n : null }
  const a = num(cur), b = num(rhs)
  const both = a !== null && b !== null
  const aliases = { '＜=': '<=', '＞=': '>=', '＜': '<', '＞': '>', '大于等于': '>=', '小于等于': '<=', '大于': '>', '小于': '<', '等于': '==', '不等于': '!=' }
  const op = aliases[m[2]] || m[2]
  if (op === '<') return both ? a < b : String(cur) < String(rhs)
  if (op === '<=') return both ? a <= b : String(cur) <= String(rhs)
  if (op === '>') return both ? a > b : String(cur) > String(rhs)
  if (op === '>=') return both ? a >= b : String(cur) >= String(rhs)
  if (op === '==') return both ? a === b : String(cur) === String(rhs)
  if (op === '!=') return both ? a !== b : String(cur) !== String(rhs)
  return true
}

/* ---------- 投影结果 → ElecKoi 的 SettingLibraryEntry ---------- */
/* ============================================================
   「常驻的 EJS」—— 插件每轮先把它算成纯文本
   ------------------------------------------------------------
   为什么要这么做：

   ElecKoi 把「必读」分成两条**完全不同**的路（见 conversation-context.mjs）：
     · triggerMode === 'always' 且有 position → settingInjections
       直接拼进提示词，**原样拿 entry.content，不渲染**
     · triggerMode === 'agent_tool' + readStrategy → 渲染后提升成必读

   而渲染那一段第一行就把 required 跳过了：
     if (contentMode !== 'ejs' || readStrategy === 'required') return entry
   常驻映射的正是 required —— **所以常驻的 EJS 永远不会被渲染**，
   AI 看到的是一堆 <% %> 原文。

   补法：**插件抢在 ElecKoi 之前把模板算好**，写成一段纯文本。
   这样它走 settingInjections 那条路（每轮都在、位置也由你定），
   但内容是活的 —— 变量变了，下一轮就是新值。
   而且算出来是空的时候，settingInjections 会把它过滤掉，
   **等于「条件不成立就整条不出现」在常驻这条路上也能work。**

   （插件的 prepare 跑在 ElecKoi 组上下文之前，所以来得及。）
   ============================================================ */

/* 模板里的 getwi(标题)：先找变量，再找条目正文（标题或别名都能认）。
   和工作室里那份行为一致 —— 两边跑的是同一个渲染器。 */
function 取正文或变量(card, vars) {
  return async function (标题) {
    const t = String(标题 == null ? '' : 标题).trim()
    if (!t) return ''
    if (vars && Object.prototype.hasOwnProperty.call(vars, t)) return vars[t]
    const 里 = (card && card.entries) || []
    const hit = 里.filter(function (e) {
      return e.title === t || (e.aliases || []).indexOf(t) >= 0
    })[0]
    if (hit) return String(hit.body || hit.digest || '')
    return ''
  }
}

/* 模板里的 matchChatMessages / lastUserMessage。
   **只有这一轮玩家刚说的那句。** 插件手上没有完整的对话历史
   （journal 里存的是每轮的状态快照，不是聊天记录），所以不假装有。 */
function 造对话助手(本轮文本) {
  const 文 = String(本轮文本 == null ? '' : 本轮文本)
  const 试一个 = function (模式, 内容) {
    try { return new RegExp(String(模式)).test(String(内容)) } catch (e) { return false }
  }
  return {
    lastUserMessage: 文,
    matchChatMessages: function (pattern, options) {
      const o = options || {}
      if (o.role && o.role !== 'user') return false
      const 们 = Array.isArray(pattern) ? pattern : [pattern]
      const 中 = 们.map(function (p) { return 试一个(p, 文) })
      return o.and === true ? 中.every(Boolean) : 中.some(Boolean)
    }
  }
}

/* 把 lib 里那些「常驻的 EJS」换成渲染好的纯文本。**就地改。**
   渲染失败就把这一条写成空串（整条不出现）并 warn 一声 ——
   静默失败最难查，而把源码交给模型比静默失败更糟。 */
async function 渲染常驻的EJS(lib, card, jr, 本轮文本) {
  const 表 = {}
  ;((card && card.entries) || []).forEach(function (e) { 表[e.short] = e })
  const 取正文 = 取正文或变量(card, (jr && jr.vars) || {})
  const 对话 = 造对话助手(本轮文本)
  let 数 = 0
  for (const x of (lib && lib.entries) || []) {
    /* ============================================================
       **这里原来写的是 `表[x.short]` —— 那个字段根本不存在。**
       ------------------------------------------------------------
       `lib.entries` 是引擎的投影内核算出来的，它给的字段是
       **`source_short`**（engine.js 第 735 行），不是 `short`。
       所以 `表[x.short]` 永远是 undefined → 下一行 `continue` →
       **这一段整个是死代码，一次都没跑过。**

       也就是说：「常驻的 EJS 由插件每轮渲成纯文本」这件事，
       建好了、说过、也写了测试 —— 但那个测试只查了源码里有没有
       `await 渲染常驻的EJS(` 和 `x.triggerMode !== 'always'` 这些字串，
       没有任何一条**真的把一段常驻 EJS 跑过去看结果**。
       所以它一直是绿的。

       现在：按 source_short 取（留 short 兜底，将来字段改名也不至于又静默失效），
       并且 plugin-selftest 里加了一条真跑的。
       ============================================================ */
    const 原 = 表[x.source_short || x.short]
    if (!原) continue
    /* 只看卡里标成 EJS 的（作者的原意） */
    if (!(原.content && 原.content.mode === 'ejs')) continue
    /* 引用设定不注入，不用管 */
    if (x.dynamicMode === 'ejs_reference') continue
    /* **只有常驻那条路是「原样注入」** —— 其余的交回给 ElecKoi 自己渲 */
    if (x.triggerMode !== 'always') continue
    try {
      x.content = await E.渲染EJS(String(原.body || ''), (jr && jr.vars) || {}, 取正文, 对话)
      /* 运行时它就是纯文本了 —— 说成 plain_text 才是真话，
         也免得 ElecKoi 以后加了渲染路径再渲一遍。 */
      x.contentMode = 'plain_text'
      数++
    } catch (err) {
      /* ============================================================
         **算不出来就整条不出现，不许把模板源码交给模型。**
         ------------------------------------------------------------
         这里原来只 `warn` 一句，`x.content` 还是**原始 EJS 源码**、
         `contentMode` 还是 `ejs` —— 于是模型看到的是
         `<% getvar("潮位") %>` 这种字面量。那比留空更糟：
         纯噪音，还把字段名和函数名露给模型，它会照着编。

         写空串之后，常驻这条路（settingInjections）会把它过滤掉，
         等于「这条不成立」—— 和「模板算出来是空」是同一个结果，
         作者也不会在正文里看见一行 <% %>。

         **`warn` 必须留着**：这是作者唯一能知道「哪条坏了」的地方，
         悄悄吞掉等于让他永远查不出来。
         ============================================================ */
      x.content = ''
      /* 空串就是纯文本 —— 留着 `ejs` 会让 ElecKoi 以后新增的渲染路径
         再拿一个空模板去算一遍。 */
      x.contentMode = 'plain_text'
      warn('「' + x.title + '」的模板没算出来（' + ((err && err.message) || err) + '）—— 这一段整条不出现（不把源码交给模型）')
    }
  }
  return 数
}

/* 0.3.3 的 eleckoiConversationLifecycle 已经没有 register/prepare；
   每步请求前真正会跑的公开事件是 system-prompt/assemble。这里按当前
   会话变量把「机器来源」的关系阶段系统条目渲染成纯文本，作为一条
   隐藏 system 段注入本轮请求。只认 from.src，同标题手写条目不碰。 */
const 阶段段名 = 'eleckoi-card-runtime:relation-stage'

function 是关系阶段注入条目(e) {
  return !!(e && e.from && String(e.from.src || '') === 'galgame-relation-stage')
}

function 作者默认变量(card) {
  const out = {}
  try {
    const list = (card && card.variables && card.variables.variables) || []
    for (const v of list) {
      if (!v || !v.title) continue
      if (v.defaultValue !== undefined && v.defaultValue !== null) out[v.title] = v.defaultValue
    }
  } catch (e) {}
  try {
    const op = (card && card.openings) || {}
    const items = Array.isArray(op.items) ? op.items : []
    const def = items.filter(function (o) { return o && o.id === op.defaultId })[0] || items[0]
    const vars = (def && def.vars) || {}
    for (const k of Object.keys(vars)) out[k] = vars[k]
  } catch (e) {}
  return out
}

/* 机器阶段条目的附加条件：与引擎 condPass 同一套语义（any/all/not_any + 关键词）。
   认不出条件档时不猜：直接跳过（无可靠依据则不注入）。 */
function 阶段条件通过(e, 文本) {
  const c = (e && e.cond) || {}
  let ks = c.keywords
  if (!Array.isArray(ks)) {
    ks = (typeof ks === 'string' && ks.trim())
      ? ks.split(',').map(function (x) { return x.trim() }).filter(Boolean)
      : []
  }
  let mode = String(c.mode == null ? '' : c.mode).trim() || 'none'
  if (mode === 'keyword' || mode === 'keywords') mode = 'any'
  if (mode === 'none' || !ks.length) return true
  const t = String(文本 == null ? '' : 文本)
  let n = 0
  ks.forEach(function (k) { if (k && t.indexOf(k) >= 0) n++ })
  if (mode === 'any') return n >= 1
  if (mode === 'all') return n === ks.length
  if (mode === 'not_any') return n === 0
  return false
}
function 阶段条目可注入(e, 文本) {
  if (!e) return false
  /* 作者关掉的条目：运行卡里 enabled=false 时不执行。 */
  if (e.enabled === false) return false
  /* 只有 public 是「放给所有角色」；restricted 或未知值都不注入。 */
  if (e.visibility !== 'public') return false
  return 阶段条件通过(e, 文本)
}

async function 渲染关系阶段文本(card, vars, 本轮文本, graph) {
  const 列 = filterRelationStageEntries(((card && card.entries) || []).filter(是关系阶段注入条目), card, vars, graph)
  if (!列.length) return ''
  const 取正文 = 取正文或变量(card, vars)
  const 对话 = 造对话助手(本轮文本)
  const 段 = []
  for (const e of 列) {
    if (!阶段条目可注入(e, 本轮文本)) continue
    const 源 = String(e.body || e.digest || '')
    if (!源) continue
    try {
      const 文 = await E.渲染EJS(源, vars, 取正文, 对话)
      const 净 = 去首尾空白(文)
      if (净) 段.push(净)
    } catch (err) {
      warn('关系阶段「' + (e.title || e.short || '') + '」没算出来（' + ((err && err.message) || err) + '）—— 本轮不注入')
    }
  }
  return 段.join('\n\n')
}


/* ============================================================
   「空则不出现」要插件**自己**保证，不能靠 ElecKoi 的 `content.trim()` 兜底
   ------------------------------------------------------------
   ElecKoi 那边（conversation-context.mjs）判空用的是 `entry.content.trim()`。
   也就是说：**这段内容到底算不算空，是别人定的**，而别人哪天改成
   `if (!content)` 或者改成 `content.length === 0`，全角空格、零宽字符
   就会变成「一条什么都没写、但每轮都占位」的常驻条目。

   而且 `String.prototype.trim()` **只认它自己的那份空白表**：
     · 全角空格 U+3000 —— 认
     · 零宽空格 U+200B / 零宽连字 U+200D / BOM U+FEFF / 词连接符 U+2060 —— **不认**
   所以「　」（一个全角空格）trim 完还是「　」，非空，条目照样进注入。

   这里的做法：**先 trim，再把首尾残留的零宽字符剥掉，直到稳定**。
   **只动首尾** —— 中间的空行和缩进是排版，模板输出常靠它分段，
   压掉就是改内容（`a\n\nb` 不能变成 `a\nb`）。
   ============================================================ */
const 零宽 = /^[\u200b-\u200f\u2060\ufeff]+|[\u200b-\u200f\u2060\ufeff]+$/g
function 去首尾空白(文) {
  let s = String(文 == null ? '' : 文)
  /* 为什么要循环：`"\u200b \u200b"` 一次只剥掉两头，中间还剩一个空格，
     下一轮 trim 才把它吃掉。不循环就会漏。 */
  for (;;) {
    const t = s.trim().replace(零宽, '')
    if (t === s) return s
    s = t
  }
}

function toElecEntry(x, i, prev) {
  const now = new Date().toISOString()
  return {
    id: x.id,
    title: x.title,
    iconId: (prev && prev.iconId) || '',
    kind: x.kind || 'normal',
    groupId: (prev && prev.groupId) || '',
    /* 首尾空白在这里一次性收掉 —— 这是插件**唯一**写 content 的地方
       （渲染好的 EJS 和卡里原样的纯文本都走这一行），收一处就够。 */
    content: 去首尾空白(x.content),
    /* 来源标记。出问题时要能一眼分清「这条是插件投影的」还是
       「别人放进来的」—— 20 多个字段里没有一个说得出这件事。
       值固定，不跟着配置变：它描述的是**谁写的**，不是写成什么样。 */
    trace: 'plugin:projected',
    openingMessages: x.openingMessages || [],
    defaultOpeningMessageId: x.defaultOpeningMessageId || '',
    agentSelectionHint: x.agentSelectionHint || '',
    agentReadStrategy: x.agentReadStrategy || 'keyword',
    dynamicMode: x.dynamicMode || 'standard',
    contentMode: x.contentMode || 'plain_text',
    keywords: x.keywords || [],
    keywordScanDepth: 0,
    conditionKeywords: x.conditionKeywords || [],
    keywordCondition: x.keywordCondition || 'none',
    keywordUseRegex: false,
    keywordIgnoreCase: true,
    keywordWholeWord: false,
    keywordRecursionDepth: 0,
    triggerMode: x.triggerMode === undefined ? null : x.triggerMode,
    enabled: true,
    position: x.position || null,
    promptPositionId: (prev && prev.promptPositionId) || '',
    insertRole: x.insertRole || 'user',
    order: x.order != null ? x.order : i + 1,
    viewOrder: i + 1,
    groupViewOrder: i + 1,
    treeViewOrder: i + 1,
    createdAt: (prev && prev.createdAt) || now,
    updatedAt: now
  }
}
/* 别人放进去的条目也要补齐字段 —— 少一个 schema 会拒收整个库。已有的值优先。
   `trace` 必须有个明确的默认值：`undefined` 和「字段不在」分不出来，
   下游按 trace 分流时会把别人的条目当成「没标记的坏数据」。 */
function fillDefaults(e, i) {
  const now = new Date().toISOString()
  const 填好 = Object.assign({
    iconId: '', kind: 'normal', groupId: '', content: '',
    openingMessages: [], defaultOpeningMessageId: '', agentSelectionHint: '',
    agentReadStrategy: 'normal', dynamicMode: 'standard', contentMode: 'plain_text',
    keywords: [], keywordScanDepth: 0, conditionKeywords: [], keywordCondition: 'none',
    keywordUseRegex: false, keywordIgnoreCase: true, keywordWholeWord: false,
    keywordRecursionDepth: 0, triggerMode: null, enabled: true, position: null,
    promptPositionId: '', insertRole: 'user', order: i + 1,
    viewOrder: i + 1, groupViewOrder: i + 1, treeViewOrder: i + 1,
    createdAt: now, updatedAt: now,
    /* 不是插件投影的 = ElecKoi 原生那份（卡导入的、作者手写的）。
       叫 `native` 而不是空串：空串在日志里印出来是两个引号，
       和「没这个字段」看着一样；`native` 至少说出了来源。 */
    trace: 'native'
  }, e)
  /* `Object.assign` 会把 `trace: undefined` 这种**显式空值**也抄过来，
     于是默认值等于没有。这里补一刀。 */
  if (typeof 填好.trace !== 'string' || !填好.trace) 填好.trace = 'native'
  return 填好
}

const pending = new Map()

/* T-21a：0.3.5 的逐轮回调状态。当前轮只在 turn/start 到 turn/end 之间有效；
   本轮快照是「这轮请求用了什么」的内存副本，turn/end 记账后即丢。 */
const 当前轮 = new Map()
const 本轮快照 = new Map()
let 有钩子 = false

/* ---------- 配图 ----------
   把条目里挂的图变成正文里的一行 markdown。
   · 小图（< 上限）内联成 data URI —— 不依赖任何服务器，导到哪都能看
   · 大图不内联（会撑爆提示词），退回成一条「这里有张图」的说明
   注意 ElecKoi 的聊天窗口是认 markdown 图片的（打包了 showdown）。 */
const INLINE_MAX = 24 * 1024;

function makeMediaTagger(proj) {
  return function (m) {
    if (!m || !m.url) return ''
    try {
      /* **外部链接直接用** —— 不 join、不读文件。
         （以前不管什么都当本地路径拼，http:// 的链接会静默失效。） */
      if (/^(https?:|data:|blob:)/i.test(String(m.url))) {
        const mm = String(m.url)
        const isAudio = /\.(mp3|ogg|wav|m4a|aac|flac)(\?|$)/i.test(mm) || /^data:audio\//i.test(mm)
        return isAudio
          ? '$1<audio controls preload="none" src="' + mm + '"></audio>'
          : '![' + (m.note || path.basename(mm)) + '](' + mm + ')'
      }
      const rel = String(m.url).replace(/^media[\/\\]/, '')
      const abs = path.join(proj.root, 'projects', proj.project || 'stardust', 'media', rel)
      if (!fs.existsSync(abs)) {
        const alt = path.join(proj.root, 'media', rel)
        if (!fs.existsSync(alt)) return '（配图 ' + m.url + ' 找不到）'
        return tagIt(alt, m)
      }
      return tagIt(abs, m)
    } catch (e) { return '' }
  }
}
function tagIt(abs, m) {
  const st = fs.statSync(abs)
  const ext = path.extname(abs).slice(1).toLowerCase()
  const mime = MIME[ext] || 'application/octet-stream'
  const label = m.note || path.basename(abs)
  const isImg = mime.indexOf('image/') === 0
  if (!isImg) {
    /* 音频**不能用 ![]()** —— 那是图片语法，塞进去会渲染成一个坏图。
       实测过 <em> 会渲染成斜体，说明显示层认 HTML，所以 <audio> 有机会。
       本地文件太大就不内联（data URI 会撑爆提示词），改成一句说明。 */
    if (st.size > INLINE_MAX) {
      return '（附件：' + path.basename(abs) + ' · ' + mime + ' · ' + Math.round(st.size / 1024) + 'KB，太大没内联）'
    }
    const b64a = fs.readFileSync(abs).toString('base64')
    return '<audio controls preload="none" src="data:' + mime + ';base64,' + b64a + '"></audio>'
  }
  if (st.size <= INLINE_MAX) {
    const b64 = fs.readFileSync(abs).toString('base64')
    return '![' + label + '](data:' + mime + ';base64,' + b64 + ')'
  }
  return '（配图 ' + path.basename(abs) + ' 有 ' + Math.round(st.size / 1024) + 'KB，太大没内联）'
}
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' }

/* 某种提醒只说一次（记在 STATE_DIR 下的文件里），免得刷屏 */
function noteOnce(tag, key, msg) {
  try {
    const f = path.join(STATE_DIR, tag + '.log')
    let seen = ''
    try { seen = fs.readFileSync(f, 'utf8') } catch (e) {}
    if (seen.indexOf(key + '\n') >= 0) return
    fs.mkdirSync(STATE_DIR, { recursive: true })
    fs.appendFileSync(f, key + '\n', 'utf8')
  } catch (e) {}
  warn(msg)
}

/* ---------- 可选依赖：sessionQuery ----------
   cordis 的服务必须先声明 inject 才**能访问**（不声明就直接抛
   "cannot get property … without inject"），但声明在插件的 inject 里
   意味着「没有它插件就不加载」—— 为了一个加分功能把主功能搭进去不值。
   ctx.inject() 起的是**子插件**：服务在就跑，不在也不影响主插件。 */
let sessionQuery = null
let runtimeContexts = null

/* ============================================================
   参与者
   ============================================================ */
/* 启动时记一行 —— 重启有没有生效，看日志第一行就知道。
   而且带上引擎的字节数：改了引擎没重装的话，这个数不会变。 */
function sizeOf(rel) {
  try { return fs.statSync(path.join(PACKAGE_ROOT, 'lib', rel)).size } catch (e) { return 0 }
}

function registerProgramVariableGuard(ctx) {
  return ctx.tools.guard(exec => {
    if (exec.name !== 'eleckoi_apply_variable_patch' || !Array.isArray(exec.arguments?.operations)) return
    const session = exec.agent?.session?.id
    if (!session) return
    const config = ctx.eleckoiRuntimeContexts.readVariables(session)?.config
    const variables = config?.variables
    if (!Array.isArray(variables)) return

    const objectsById = new Map()
    const objects = Array.isArray(config?.objects) ? config.objects : []
    for (const object of objects) {
      if (!object || object.id == null || object.enabled === false) continue
      if (!objectsById.has(object.id)) objectsById.set(object.id, object)
    }

    const groupsForVariable = variable => {
      if (!variable.objectId) return []
      const groups = []
      const seen = new Set()
      let object = objectsById.get(variable.objectId)
      while (object) {
        if (seen.has(object.id)) return null
        seen.add(object.id)
        groups.unshift(String(object.name || object.title || object.id))
        if (object.parentId == null || object.parentId === '') return groups
        object = objectsById.get(object.parentId)
      }
      return null
    }

    const protectedEntries = []
    const rootTitles = new Set(variables.filter(v => v?.enabled && !v.objectId).map(v => v.title))
    for (const variable of variables) {
      if (!variable?.enabled || typeof variable.title !== 'string') continue
      const 是代言档 = variable.title === 代言键 && !variable.objectId
      const 程序维护 = typeof variable.updateRule === 'string' &&
        /^由程序维护。AI 不得(?:直接)?调用 eleckoi_apply_variable_patch 或以其他方式直接写入(?:此变量)?。/.test(variable.updateRule)
      if (!是代言档 && !程序维护) continue
      const groups = groupsForVariable(variable)
      if (groups !== null) protectedEntries.push({ title: variable.title, groups })
    }

    const groupPrefixMatches = (segments, groups, length) => {
      for (let index = 0; index < length; index++) {
        if (segments[index] !== groups[index]) return false
      }
      return true
    }

    const blocked = title => '「' + title + '」由卡片程序维护，请使用卡片规定的语义信号。此批变量修改未执行。'

    for (const operation of exec.arguments.operations) {
      const path = operation?.path
      if (typeof path !== 'string') continue
      let segments
      if (path === '') {
        segments = []
      } else if (path.startsWith('/')) {
        segments = path.slice(1).split('/').map(segment =>
          segment.replace(/~1/g, '/').replace(/~0/g, '~')
        )
      } else {
        continue
      }
      for (const entry of protectedEntries) {
        if (entry.groups.length && segments[0] === entry.title && !rootTitles.has(entry.title)) {
          return blocked(entry.title)
        }
        if (segments.length <= entry.groups.length &&
            groupPrefixMatches(segments, entry.groups, segments.length)) {
          return blocked(entry.title)
        }
        if (segments.length > entry.groups.length &&
            groupPrefixMatches(segments, entry.groups, entry.groups.length) &&
            segments[entry.groups.length] === entry.title) {
          return blocked(entry.title)
        }
      }
    }
  })
}

/* ============================================================
   T-21a · 0.3.5 的真实逐轮回调
   ------------------------------------------------------------
   0.3.5 的 conversationLifecycle 标着 @internal，已经没有
   register / prepare / afterSave / prepareRestore。旧代码在
   「有钩子 === false」时把整块 register 跳过，于是：
     · 分档（simulateCore + 投影内核）不再算
     · 常驻 EJS 不再渲成纯文本
     · S 表不再记账
   现在用官方真实会跑的公开事件补回：
     · session/event 的 turn/start / turn/end（只认根会话）
     · system-prompt/assemble（waterfall，请求前被 await）

   分档与常驻 EJS 只换本轮内存里的
   conversationContext.settingLibrary 副本；不写 state.settings，
   也不写 settingLibraryBaseline —— 那是 AI 设定工具编辑与持久化的
   地基，不能在提示词钩子里动。记账只在 turn/end 且
   reason.kind === 'completed' 时落盘；同一轮重新生成时按「轮前
   历史」重算，覆盖而不是累加。
   ============================================================ */
function 取运行上下文(sid) {
  if (!sid || !runtimeContexts) return null
  try {
    if (typeof runtimeContexts.has === 'function' && !runtimeContexts.has(sid)) return null
    return typeof runtimeContexts.get === 'function' ? runtimeContexts.get(sid) : null
  } catch (e) { return null }
}

function 是根运行上下文(state, sid) {
  return !!(state && String(state.rootSessionId == null ? '' : state.rootSessionId) === String(sid))
}

function 取本会话变量(sid, state) {
  let 实 = null
  try {
    if (runtimeContexts && typeof runtimeContexts.readVariables === 'function') {
      实 = runtimeContexts.readVariables(sid)
    }
  } catch (e) {}
  const v = (实 && 实.state) || (state && state.variables && state.variables.state) || {}
  return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}
}

function 深拷(x) {
  try { return JSON.parse(JSON.stringify(x == null ? {} : x)) } catch (e) { return {} }
}

/* sessionQuery 在请求前可能读不到完整事件；宿主在 state.settings.history 里
   准备了「开场白 + 上一轮仍可见的对话 + 本轮输入」，比 conversationContext.history
   （只有开场白）更接近实际历史，所以先用它兜底。两边都拿不到就按「AI 没说话」算。 */
function 取历史AI文本(state, rounds) {
  const 实 = state && state.settings && state.settings.history
  const h = Array.isArray(实) ? 实
    : state && state.conversationContext && state.conversationContext.history
  const arr = Array.isArray(h) ? h : []
  const texts = []
  for (let i = arr.length - 1; i >= 0 && texts.length < (rounds || 2); i--) {
    const m = arr[i]
    if (!m || m.role !== 'assistant') continue
    const s = String(m.content == null ? '' : m.content).trim()
    if (s) texts.push(s)
  }
  return texts.reverse().join('\n')
}

/* 第 turn 轮开始前的 S 表。历史里已经记过 turn 的（重新生成 / 回退后
   重复的轮次）不拿来当起点，所以同一轮重试是覆盖、不是累加。 */
function 账本在轮前(jr, turn) {
  const hist = Array.isArray(jr && jr.history) ? jr.history : []
  const 前 = hist.filter(function (h) { return h && Number(h.turn) < Number(turn) })
  if (前.length) return 深拷(前[前.length - 1].S)
  if (!hist.length) return 深拷(jr && jr.S)
  return {}
}

/* 撤回/重生会让宿主用新的轮次号（N → N+1）重跑同一段。只按「turn < 当前」
   取上一轮，会把已经不可见的旧轮当成有效前情，S 于是从 N 累到 N+1。
   这里用宿主可见面算出的 validTurns 把断点之后的历史整段丢掉：
   · 只丢 turn < 当前轮的记录；当前轮由本轮自己记账；
   · keep 为空时 S 也清零，不能回退去读已经过时的 jr.S；
   · validTurns 拿不到时原样返回，不改旧行为。 */
function 账本清理(jr, turn, validTurns) {
  if (!jr || !validTurns || typeof validTurns.has !== 'function') {
    return { staleFrom: null, dropped: 0 }
  }
  const hist = Array.isArray(jr.history) ? jr.history : []
  let staleFrom = null
  for (const h of hist) {
    const t = Number(h && h.turn)
    if (!Number.isSafeInteger(t) || t >= Number(turn)) continue
    if (!validTurns.has(t)) { staleFrom = t; break }
  }
  if (staleFrom == null) return { staleFrom: null, dropped: 0 }
  const keep = hist.filter(function (h) {
    const t = Number(h && h.turn)
    return Number.isSafeInteger(t) && t < staleFrom
  })
  jr.history = keep
  jr.S = keep.length ? 深拷(keep[keep.length - 1].S) : {}
  return { staleFrom: staleFrom, dropped: hist.length - keep.length }
}

/* 换卡时把记忆清零 —— 归属认 cardFile，和旧 prepare 一致。 */
function 账本准备(conv, cardFile) {
  const jr = loadJournal(conv)
  if (jr.card !== cardFile) {
    jr.card = cardFile
    jr.S = {}
    jr.history = []
    jr.vars = {}
  }
  return jr
}

/* 只算行（S / 档位），不投影、不 await —— 记账和请求前投影共用这份同步逻辑。 */
function 算行(card, baseS, vars, text, turn, aiText) {
  const ctxObj = buildCtx(card, { turn: turn }, { vars: vars })
  return E.simulateCore(card.entries, text, 'narrator', ctxObj, baseS || {}, { aiText: aiText })
}

/* 只做一份给本轮请求用的副本。原生条目（没有插件 trace 标记）原样留着，
   插件的投影换掉同 id 的旧投影；不碰 state.settings / baseline，
   免得 AI 用设定工具编辑时把渲染后的纯文本写回作者的库。 */
function 投影设定库副本(nativeLib, lib, prevById) {
  const mine = lib.entries.map(function (x, i) {
    return toElecEntry(x, i, prevById[x.id])
  })
  const mineIds = new Set(mine.map(function (e) { return e.id }))
  const foreign = ((nativeLib && nativeLib.entries) || []).filter(function (e) {
    return e && e.trace !== 'plugin:projected' && !e.source_short && !mineIds.has(e.id)
  }).map(fillDefaults)
  const all = mine.concat(foreign)
  all.forEach(function (e, i) {
    e.order = i + 1
    e.viewOrder = i + 1
    e.groupViewOrder = i + 1
    e.treeViewOrder = i + 1
  })
  return Object.assign({}, nativeLib, { entries: all })
}

async function 投影本轮(sid) {
  if (!sid || 有钩子) return
  const turn = 当前轮.get(sid)
  if (!Number.isSafeInteger(turn) || turn < 1) return
  const state = 取运行上下文(sid)
  if (!是根运行上下文(state, sid)) return
  const cc = (state && state.conversationContext) || {}
  const 上次 = 本轮快照.get(sid)
  if (上次 && 上次.turn === turn && 上次.projected) return

  const cfg = readConfig()
  const proj = resolveProject(cfg, cc.characterName || '')
  if (!proj) {
    /* strict 模式下没配到的角色会**什么都不做** —— 静默失败最难查，
       所以点一次名。（每个角色只提醒一次） */
    noteOnce('unmapped', cc.characterName || '(没名字)',
      '角色「' + (cc.characterName || '(没名字)') + '」没匹配上任何工程，插件这轮什么都不做。'
      + '要么把它加进 eleckoi-card-runtime.json 的 byCharacter，要么去掉 strict。')
    return
  }
  if (proj.按名) {
    noteOnce('byname:' + proj.按名,
      '按工程名认出了这张卡：「' + proj.按名 + '」（没配 byCharacter，名字正好对上）')
  }
  const card = readRuntimeCard(proj.cardFile)
  if (!card || !Array.isArray(card.entries) || !card.entries.length) return

  const nativeLib = (state.settings && state.settings.library) || cc.settingLibrary
  if (!nativeLib || !Array.isArray(nativeLib.entries)) {
    noteOnce('no-library', String(state.conversationId || '') + '|' + proj.cardFile,
      '这一轮宿主没有给 settingLibrary —— 分档和常驻 EJS 这轮跳过（不动作者的设定库）。')
    return
  }
  const conv = state.conversationId
  if (!conv) return

  const vars = 取本会话变量(sid, state)
  const jr = 账本准备(conv, proj.cardFile)
  const text = String(cc.currentPromptText == null ? '' : cc.currentPromptText)
  /* 这个 await 必须在 applyParams 之前 —— E.CONFIG 是插件级共享变量，
     applyParams 到 simulateCore / projectLibraryCore 之间不能有 await。
     顺便拿到「当前可见轮次」：撤回/重生后据此丢掉不可见的旧账。 */
  const 可见 = await 读可见会话(sid, 2)
  const aiText = (可见 && 可见.aiText) || 取历史AI文本(state, 2)
  const validTurns = 可见 && 可见.validTurns
  const 清理 = 账本清理(jr, turn, validTurns)
  if (清理.staleFrom != null) {
    log('第 ' + turn + ' 轮：可见会话已不含第 ' + 清理.staleFrom + ' 轮起的内容（撤回/重生），'
      + '丢弃 ' + 清理.dropped + ' 条旧账，从上一轮重算 S 表')
  } else if (!可见 && Array.isArray(jr.history) && jr.history.length) {
    noteOnce('surface-cleanup', String(conv),
      '宿主没有给出可读的可见会话面（sessionQuery.observeSession 无 surface 标记），'
      + '撤回/重生后无法按可见历史裁剪账本；本轮按旧账继续。')
  }
  const baseS = 账本在轮前(jr, turn)

  E.MEDIA.tagger = makeMediaTagger(proj)
  applyParams(card.params)
  const rows = 算行(card, baseS, vars, text, turn, aiText)
  const lib = E.projectLibraryCore(rows, {
    openings: card.openings,
    gate: function (e) { return gatePass(card, e, vars) }
  })
  let 渲了几条 = 0
  try {
    渲了几条 = await 渲染常驻的EJS(lib, card, { vars: vars }, text)
  } catch (err) {
    warn('常驻的 EJS 那一步整体失败：' + ((err && err.message) || err))
  }

  const prevById = {}
  ;(nativeLib.entries || []).forEach(function (e) { if (e && e.id) prevById[e.id] = e })
  const 投影库 = 投影设定库副本(nativeLib, lib, prevById)
  state.conversationContext = Object.assign({}, cc, { settingLibrary: 投影库 })

  本轮快照.set(sid, {
    turn: turn,
    conversationId: conv,
    proj: proj,
    card: card,
    vars: 深拷(vars),
    text: text,
    aiText: aiText,
    validTurns: validTurns || null,
    projected: true
  })

  const hitRows = rows.filter(function (r) { return r && r.hit && !r.hit.blocked })
  const hitByAI = hitRows.filter(function (r) { return r.hit.fromAI }).length
  log('第 ' + turn + ' 轮：' + lib.entries.length + ' 条进设定库'
    + '（常驻 ' + lib.stats.always + ' / 关键词 ' + lib.stats.keyword
    + ' / 索引 ' + lib.stats.index + ' / 不出场 ' + lib.stats.dormant
    + (lib.stats.restricted ? ' / 受限 ' + lib.stats.restricted : '')
    + (lib.stats.gated ? ' / 条件不过 ' + lib.stats.gated : '') + '）'
    + (aiText ? '（AI 说了 ' + aiText.length + ' 字）' : '（AI 没说话）')
    + '  命中 ' + hitRows.length + ' 条' + (hitByAI ? '（另有 ' + hitByAI + ' 条是 AI 提的）' : '')
    + '  玩家说：' + JSON.stringify(text.slice(0, 40)))
  if (渲了几条) log('常驻的 EJS 算好了 ' + 渲了几条 + ' 条')
}

/* 只在真正完成的轮次落盘。aborted / error 直接丢快照，S 表不动。 */
function 记本轮账(session, event) {
  const sid = session && session.id
  const turn = Number(event && event.data && event.data.turn)
  if (!sid || !Number.isSafeInteger(turn) || turn < 1) return
  const snap = 本轮快照.get(sid)
  if (!snap) return
  const reason = event && event.data && event.data.reason
  const kind = reason && reason.kind
  if (kind !== 'completed') {
    本轮快照.delete(sid)
    return
  }
  if (snap.turn !== turn) {
    本轮快照.delete(sid)
    return
  }
  const conv = snap.conversationId
  const jr = 账本准备(conv, snap.proj.cardFile)
  /* 投影时算好的「可见轮次」在这里再落一次：请求前裁剪的是内存，
     真正写盘是 turn/end。两边用同一份 validTurns，避免请求失败时
     把旧账悄悄留下、下次重生又累一遍。 */
  const 清理 = 账本清理(jr, turn, snap.validTurns)
  if (清理.staleFrom != null) {
    log('第 ' + turn + ' 轮记账前按可见会话裁剪：丢弃第 ' + 清理.staleFrom + ' 轮起 '
      + 清理.dropped + ' 条旧账')
  }
  const baseS = 账本在轮前(jr, turn)
  E.MEDIA.tagger = makeMediaTagger(snap.proj)
  applyParams(snap.card.params)
  const ctxObj = buildCtx(snap.card, { turn: turn }, { vars: snap.vars })
  const rows = E.simulateCore(snap.card.entries, snap.text, 'narrator', ctxObj, baseS, { aiText: snap.aiText })
  const next = Object.assign({}, baseS)
  rows.forEach(function (r) {
    /* 按 id 写，不按 short —— short 会被复用，见引擎里的 runtimeKey */
    next[r.e.id || r.e.short] = { S: Math.max(0, Math.min(1, r.S)), tLast: turn, tauLast: turn }
  })
  jr.card = snap.proj.cardFile
  jr.vars = snap.vars
  jr.S = next
  jr.history = (jr.history || [])
    .filter(function (h) { return h && Number(h.turn) < turn })
    .concat([{ turn: turn, S: JSON.parse(JSON.stringify(next)) }])
  saveJournal(conv, jr)
  本轮快照.delete(sid)
  log('第 ' + turn + ' 轮记账完成：S 表 ' + Object.keys(next).length + ' 条')
}

/* session/event 是同步事件，这里只做同步的事：记当前轮 / 收尾记账。
   投影需要 await，放在 system-prompt/assemble（请求前会被 await）。 */
function 会话事件(session, event) {
  if (!session || !event) return
  const sid = session.id
  if (event.type === 'turn/start') {
    当前轮.set(sid, Number(event.data && event.data.turn) || 0)
    /* 重新生成/回退可能换新轮次、也可能重写旧轮次；turn/start 时丢掉上一份
       快照，让 system-prompt/assemble 重新投影，避免继续用宿主已重置掉的旧库。 */
    本轮快照.delete(sid)
    return
  }
  if (event.type !== 'turn/end') return
  try {
    if (!有钩子) 记本轮账(session, event)
  } finally {
    当前轮.delete(sid)
  }
}

/* ============================================================
   T-31-A 分支入口 · 受信插件服务（00016 安全整改；00016 合同订正）
   ------------------------------------------------------------
   角色前端（卡内 iframe）的公开作者 SDK 没有 fork，也没有官方
   消息菜单入口。00015 曾把宿主写能力暴露成任意正文可调的 HTTP
   POST；00016 起移除该路由，不再提供开放 HTTP 分支入口。
   这里只通过 Cordis 正式插件服务 eleckoiCardStudioBranch 暴露
   显式上下文调用：
     forkFromMessage({ conversationId, messageId, characterId, requestId,
                       sourceMessage?, retainedTurnIds?, title?, signal? })
   调用方必须是宿主内的受信插件/受信客户端槽；卡 iframe 的能力
   查询固定返回 false。宿主授权边界仍由官方
   eleckoiConversationsApi.fork(conversationId, atSeq, retainedTurnIds, title)
   保留。

   00016 合同订正：产品消息（eleckoiProductData / details().messages）
   只有产品 sequence/turnId 等元数据，没有 DSH Session 事件序号；
   sessionEventSeq、runtimeSessionId 以及正式消息身份由官方客户端
   投影（ConversationClientMessage）才补齐。因此本服务不再从产品
   消息排序猜 atSeq：调用者必须传入当前聊天当前正式消息的官方
   客户端上下文 sourceMessage，或由本服务从当前已打开的
   eleckoiConversations.getDetailsSnapshot() 精确取同一条消息。
   atSeq 只取该上下文的 sessionEventSeq；retainedTurnIds 只取产品
   turnId 前缀；不伪造、不混用、不 Number() 回退。
   ============================================================ */
const 分支服务名 = 'eleckoiCardStudioBranch'
const 分支页大小 = 200
const 分支最大页 = 50
const 分支请求ID上限 = 200
const 分支标题上限 = 200
const 分支完成缓存上限 = 50

function 分支错误(message, 状态码) {
  const e = new Error(message)
  e.状态码 = 状态码 || 500
  return e
}

function 是安全非负整数(值) {
  return typeof 值 === 'number' && Number.isSafeInteger(值) && 值 >= 0
}

function 取分支字符串(输入, 键, 必填) {
  const 值 = 输入 && typeof 输入 === 'object' ? 输入[键] : undefined
  if (typeof 值 !== 'string' || !值.trim()) {
    if (必填) throw 分支错误('缺少 ' + 键, 400)
    return ''
  }
  return 值.trim()
}

/* 产品层只提供消息元数据（产品 sequence/turnId 等）；本函数只读这些
   产品事实，不从这里取 DSH sessionEventSeq，也不按顺序猜事件序号。 */
async function 读全部分支消息(productData, conversationId, 当前会话id) {
  if (!productData || typeof productData.readConversationDetails !== 'function') {
    throw 分支错误('宿主未提供 eleckoiProductData.readConversationDetails()', 503)
  }
  const 全部 = []
  const 已见 = new Set()
  let 前 = undefined
  let 源标题 = ''
  for (let 页号 = 0; 页号 < 分支最大页; 页号 += 1) {
    let 页
    try {
      页 = productData.readConversationDetails(conversationId, 前, 分支页大小)
    } catch (e) {
      throw 分支错误('读取来源会话失败，未创建分支', 502)
    }
    if (!页 || !Array.isArray(页.messages)) {
      throw 分支错误('宿主返回的会话详情格式不正确', 502)
    }
    if (页.conversation && 页.conversation.id !== conversationId) {
      throw 分支错误('宿主返回了其他会话的详情，未创建分支', 502)
    }
    if (typeof 页.runtimeSessionId === 'string' && 页.runtimeSessionId.trim()
        && 页.runtimeSessionId.trim() !== 当前会话id) {
      throw 分支错误('来源会话在读取期间切换了正式 Session，未创建分支', 409)
    }
    if (!源标题 && 页.conversation && typeof 页.conversation.title === 'string') {
      源标题 = 页.conversation.title.trim()
    }
    for (const 消息 of 页.messages) {
      if (!消息 || typeof 消息.id !== 'string' || !消息.id || 已见.has(消息.id)) continue
      已见.add(消息.id)
      全部.push(消息)
    }
    if (页.hasMore === false) return { 消息: 全部, 标题: 源标题 }
    if (页.hasMore !== true) {
      throw 分支错误('宿主分页缺少 hasMore 标记，未创建分支', 502)
    }
    if (!是安全非负整数(页.beforeSequence)) {
      throw 分支错误('宿主分页缺少有效游标，未创建分支', 502)
    }
    if (页.beforeSequence === 前) {
      throw 分支错误('宿主分页游标没有推进，未创建分支', 502)
    }
    前 = 页.beforeSequence
  }
  throw 分支错误('会话历史超过安全分页上限，未创建分支', 413)
}

function 取分支客户端会话(ctx) {
  try {
    if (!ctx || typeof ctx.get !== 'function') return null
    const 会话 = ctx.get('eleckoiConversations')
    return 会话 && typeof 会话.getDetailsSnapshot === 'function' ? 会话 : null
  } catch (e) {
    return null
  }
}

function 取输入官方消息(输入) {
  if (!输入 || typeof 输入 !== 'object' || Array.isArray(输入)) return null
  for (const 键 of ['sourceMessage', 'officialMessage']) {
    const 值 = 输入[键]
    if (值 && typeof 值 === 'object' && !Array.isArray(值)) return 值
  }
  /* 兼容扁平写法；只有当调用者明确给出客户端投影才有的字段时才走扁平，
     避免把产品 details 里的 turnId/role 误当成官方消息上下文。 */
  if ('sessionEventSeq' in 输入 || 'runtimeSessionId' in 输入) {
    return {
      id: 输入.messageId,
      conversationId: 输入.conversationId,
      role: 输入.role,
      turnId: 输入.turnId,
      sessionEventSeq: 输入.sessionEventSeq,
      runtimeSessionId: 输入.runtimeSessionId,
      status: 输入.status
    }
  }
  return null
}

function 从客户端快照取消息(客户端会话, conversationId, messageId, 当前会话id) {
  if (!客户端会话) {
    return { 可用: false, 原因: '当前上下文没有 eleckoiConversations 官方客户端投影服务' }
  }
  let 快照
  try {
    快照 = 客户端会话.getDetailsSnapshot()
  } catch (e) {
    return { 可用: false, 原因: '读取官方客户端投影失败' }
  }
  if (!快照 || 快照.status !== 'ready' || !快照.details) {
    return { 可用: false, 原因: '官方客户端当前没有已就绪的聊天投影' }
  }
  if (快照.id !== conversationId || !快照.details.conversation
      || 快照.details.conversation.id !== conversationId) {
    return { 可用: false, 原因: '官方客户端当前打开的不是该聊天' }
  }
  const 投影会话id = typeof 快照.details.runtimeSessionId === 'string'
    ? 快照.details.runtimeSessionId.trim() : ''
  if (!投影会话id || 投影会话id !== 当前会话id) {
    return { 可用: false, 原因: '官方客户端投影与当前聊天 Session 不一致' }
  }
  const 消息们 = Array.isArray(快照.details.messages) ? 快照.details.messages : []
  const 命中 = 消息们.filter(function (消息) { return 消息 && 消息.id === messageId })
  if (命中.length !== 1) {
    return {
      可用: false,
      原因: 命中.length > 1 ? '官方客户端投影里同一消息 id 不唯一' : '官方客户端投影里找不到该消息'
    }
  }
  return { 可用: true, 消息: 命中[0] }
}

function 核对客户端消息(客户端会话, conversationId, messageId, 当前会话id, 官方消息) {
  /* 调用者可以显式带官方上下文；若当前客户端投影也已就绪，再交叉核对
     一次同一条消息。投影不是该聊天/该 Session 或该消息未加载时，不用
     另一聊天的数据反推，只在能确定同一条时才拒绝不一致。 */
  if (!客户端会话 || !官方消息) return
  if (!是安全非负整数(官方消息.sessionEventSeq)) return
  let 快照
  try {
    快照 = 客户端会话.getDetailsSnapshot()
  } catch (e) {
    return
  }
  if (!快照 || 快照.status !== 'ready' || !快照.details
      || 快照.id !== conversationId || !快照.details.conversation
      || 快照.details.conversation.id !== conversationId) return
  const 投影会话id = typeof 快照.details.runtimeSessionId === 'string'
    ? 快照.details.runtimeSessionId.trim() : ''
  if (!投影会话id || 投影会话id !== 当前会话id) return
  const 命中 = (Array.isArray(快照.details.messages) ? 快照.details.messages : [])
    .filter(function (消息) { return 消息 && 消息.id === messageId })
  if (命中.length !== 1) return
  const 投影 = 命中[0]
  if (是安全非负整数(投影.sessionEventSeq)
      && 投影.sessionEventSeq !== 官方消息.sessionEventSeq) {
    throw 分支错误('官方客户端当前投影的事件序号与传入上下文不一致，未创建分支', 409)
  }
  const 投影消息会话id = typeof 投影.runtimeSessionId === 'string'
    ? 投影.runtimeSessionId.trim() : ''
  const 传入消息会话id = typeof 官方消息.runtimeSessionId === 'string'
    ? 官方消息.runtimeSessionId.trim() : ''
  if (投影消息会话id && 投影消息会话id !== 传入消息会话id) {
    throw 分支错误('官方客户端当前投影的 Session 与传入上下文不一致，未创建分支', 409)
  }
  const 投影角色 = String(投影.role || '').toLowerCase()
  if (投影角色 && 投影角色 !== String(官方消息.role || '').toLowerCase()) {
    throw 分支错误('官方客户端当前投影的消息角色与传入上下文不一致，未创建分支', 409)
  }
  const 投影轮id = typeof 投影.turnId === 'string' ? 投影.turnId.trim() : ''
  const 传入轮id = typeof 官方消息.turnId === 'string' ? 官方消息.turnId.trim() : ''
  if (投影轮id && 传入轮id && 投影轮id !== 传入轮id) {
    throw 分支错误('官方客户端当前投影的产品轮次与传入上下文不一致，未创建分支', 409)
  }
}

function 分支产品序号(消息) {
  const 值 = 消息 && 消息.sequence
  return 是安全非负整数(值) ? 值 : null
}

function 整理分支轮次(全部, 目标) {
  /* 这里只用产品 sequence 排产品轮次前缀；它绝不是 DSH atSeq。
     DSH 事件序号只来自官方客户端正式消息上下文。 */
  const 目标序 = 分支产品序号(目标)
  if (目标序 === null) {
    throw 分支错误('目标消息缺少产品序列，无法确定保留轮次，未创建分支', 409)
  }
  const 有序 = 全部.slice().sort(function (左, 右) {
    const 左序 = 分支产品序号(左)
    const 右序 = 分支产品序号(右)
    if (左序 !== null && 右序 !== null && 左序 !== 右序) return 左序 - 右序
    if (左序 === null && 右序 !== null) return 1
    if (左序 !== null && 右序 === null) return -1
    return String((左 && 左.id) || '').localeCompare(String((右 && 右.id) || ''))
  })
  const 轮次 = []
  const 已见 = new Set()
  for (const 消息 of 有序) {
    const 序 = 分支产品序号(消息)
    if (序 === null || 序 > 目标序) continue
    const 轮id = typeof (消息 && 消息.turnId) === 'string' ? 消息.turnId.trim() : ''
    if (!轮id || 已见.has(轮id)) continue
    已见.add(轮id)
    轮次.push(轮id)
  }
  return 轮次
}

function 校验分支轮次(声明, 全部, 目标) {
  const 应有 = 整理分支轮次(全部, 目标)
  if (声明 === undefined || 声明 === null) return 应有
  if (!Array.isArray(声明)) throw 分支错误('retainedTurnIds 必须是字符串数组', 400)
  const 提供 = []
  const 已见 = new Set()
  for (const 值 of 声明) {
    if (typeof 值 !== 'string' || !值.trim()) {
      throw 分支错误('retainedTurnIds 只能包含非空产品轮次编号', 400)
    }
    const 轮id = 值.trim()
    if (已见.has(轮id)) continue
    已见.add(轮id)
    提供.push(轮id)
  }
  if (!提供.length) throw 分支错误('retainedTurnIds 不能为空', 400)
  /* 官方 fork 会自动保留开场白轮次，因此调用者可以省略开场轮；
     其余目标之前的产品轮次必须齐全，也不得夹带目标之后的轮次。 */
  const 开场轮 = new Set()
  for (const 消息 of 全部) {
    if (消息 && 消息.id === 'opening' && typeof 消息.turnId === 'string' && 消息.turnId.trim()) {
      开场轮.add(消息.turnId.trim())
    }
  }
  const 必需 = 应有.filter(function (轮id) { return !开场轮.has(轮id) })
  const 覆盖必需 = 必需.every(function (轮id) { return 已见.has(轮id) })
  const 都在前缀 = 提供.every(function (轮id) { return 应有.indexOf(轮id) >= 0 })
  if (!覆盖必需 || !都在前缀) {
    throw 分支错误('retainedTurnIds 必须覆盖目标消息之前的产品轮次前缀，且不能包含之后的轮次；未创建分支', 409)
  }
  return 应有
}

function 分支新标题(输入, 源标题) {
  const 明确 = typeof 输入.title === 'string' ? 输入.title.trim() : ''
  if (明确) return 明确.slice(0, 分支标题上限)
  const 基 = String(源标题 || '当前聊天').trim() || '当前聊天'
  return (基 + ' · 分支').slice(0, 分支标题上限)
}

function 取分支目标(全部, messageId) {
  const 命中 = 全部.filter(function (消息) { return 消息 && 消息.id === messageId })
  if (命中.length > 1) throw 分支错误('会话内有重复消息 id，未创建分支', 409)
  if (!命中.length) throw 分支错误('目标消息不在该会话可见历史中，未创建分支', 404)
  return 命中[0]
}

function 校验分支目标(目标, conversationId, messageId, 当前会话id, 官方消息) {
  if (!目标 || typeof 目标 !== 'object') {
    throw 分支错误('目标消息格式不正确，未创建分支', 400)
  }
  if (目标.conversationId !== undefined && 目标.conversationId !== null
      && String(目标.conversationId) !== conversationId) {
    throw 分支错误('目标消息不属于该会话，未创建分支', 409)
  }
  const 角色 = String(目标.role || '').toLowerCase()
  if (角色 !== 'user' && 角色 !== 'assistant') {
    throw 分支错误('只能从用户消息或剧情消息创建分支', 409)
  }
  if (目标.id === 'opening') {
    throw 分支错误('开场白是产品内容，不是可分支的正式 DSH 消息', 409)
  }
  if (目标.status === 'streaming') {
    throw 分支错误('目标消息仍在生成，未创建分支', 409)
  }
  const 轮id = typeof 目标.turnId === 'string' ? 目标.turnId.trim() : ''
  if (!轮id) {
    throw 分支错误('目标消息没有产品轮次编号，未创建分支', 409)
  }
  const 目标会话id = typeof 目标.runtimeSessionId === 'string'
    ? 目标.runtimeSessionId.trim() : ''
  if (目标会话id && 目标会话id !== 当前会话id) {
    throw 分支错误('目标消息不属于当前聊天 Session，未创建分支', 409)
  }
  if (!官方消息 || typeof 官方消息 !== 'object' || Array.isArray(官方消息)) {
    throw 分支错误('缺少官方客户端正式消息上下文，未创建分支', 409)
  }
  const 官方id = typeof 官方消息.id === 'string' ? 官方消息.id.trim() : ''
  if (!官方id || 官方id !== messageId) {
    throw 分支错误('官方客户端消息编号与 messageId 不一致，未创建分支', 409)
  }
  const 官方会话 = typeof 官方消息.conversationId === 'string'
    ? 官方消息.conversationId.trim() : ''
  if (!官方会话 || 官方会话 !== conversationId) {
    throw 分支错误('官方客户端消息不属于该会话，未创建分支', 409)
  }
  const 官方会话id = typeof 官方消息.runtimeSessionId === 'string'
    ? 官方消息.runtimeSessionId.trim() : ''
  if (!官方会话id) {
    throw 分支错误('官方客户端消息缺少 runtimeSessionId，未创建分支', 409)
  }
  if (官方会话id !== 当前会话id) {
    throw 分支错误('官方客户端消息与当前聊天 Session 不一致，未创建分支', 409)
  }
  const 边界 = 官方消息.sessionEventSeq
  if (!是安全非负整数(边界)) {
    throw 分支错误('官方客户端消息没有可用的 DSH Session 事件序号，未创建分支（可能尚未落盘、仍在生成，或传入了产品消息而非客户端投影）', 409)
  }
  const 官方角色 = String(官方消息.role || '').toLowerCase()
  if (官方角色 !== 角色) {
    throw 分支错误('官方客户端消息角色与产品消息不一致，未创建分支', 409)
  }
  const 官方轮id = typeof 官方消息.turnId === 'string' ? 官方消息.turnId.trim() : ''
  if (官方轮id && 官方轮id !== 轮id) {
    throw 分支错误('官方客户端消息的产品轮次与目标消息不一致，未创建分支', 409)
  }
  if (官方消息.status === 'streaming') {
    throw 分支错误('官方客户端消息仍在生成，未创建分支', 409)
  }
  return { atSeq: 边界, turnId: 轮id, runtimeSessionId: 官方会话id }
}

async function 执行分支(api, productData, 输入, 客户端会话) {
  if (!输入 || typeof 输入 !== 'object' || Array.isArray(输入)) {
    throw 分支错误('分支请求必须是对象', 400)
  }
  const conversationId = 取分支字符串(输入, 'conversationId', true)
  const messageId = 取分支字符串(输入, 'messageId', true)
  const characterId = 取分支字符串(输入, 'characterId', true)
  const requestId = 取分支字符串(输入, 'requestId', true)
  if (requestId.length > 分支请求ID上限) throw 分支错误('requestId 过长', 400)
  if (输入.title !== undefined && 输入.title !== null && typeof 输入.title !== 'string') {
    throw 分支错误('title 必须是字符串', 400)
  }
  if (输入.signal !== undefined && 输入.signal !== null
      && typeof 输入.signal.aborted !== 'boolean') {
    throw 分支错误('signal 必须是 AbortSignal', 400)
  }
  if (输入.signal && 输入.signal.aborted) {
    throw 分支错误('已取消，未创建分支', 408)
  }
  if (!api || typeof api.fork !== 'function') {
    throw 分支错误('宿主未提供 eleckoiConversationsApi.fork()', 503)
  }
  if (!productData || typeof productData.readConversationDetails !== 'function') {
    throw 分支错误('宿主未提供 eleckoiProductData.readConversationDetails()', 503)
  }
  let 绑定
  try {
    绑定 = productData.readConversationDetails(conversationId)
  } catch (e) {
    throw 分支错误('来源会话不存在或不可读，未创建分支', 404)
  }
  if (!绑定 || !绑定.conversation || 绑定.conversation.id !== conversationId) {
    throw 分支错误('来源会话身份不正确，未创建分支', 404)
  }
  const 会话角色 = 绑定.metadata && typeof 绑定.metadata.characterId === 'string'
    ? 绑定.metadata.characterId : ''
  if (!会话角色 || 会话角色 !== characterId) {
    throw 分支错误('来源会话与当前绑定角色不一致，未创建分支', 403)
  }
  const 当前会话id = typeof 绑定.runtimeSessionId === 'string'
    ? 绑定.runtimeSessionId.trim() : ''
  if (!当前会话id) {
    throw 分支错误('来源会话缺少当前正式 Session 编号，未创建分支', 409)
  }

  /* 官方产品消息没有 sessionEventSeq。优先使用调用者传入的官方客户端
     正式消息；没有传入时，只允许从当前已打开、同一会话、同一 Session
     的 eleckoiConversations 投影里精确取同一条消息。 */
  let 官方消息 = 取输入官方消息(输入)
  if (!官方消息) {
    const 客户端结果 = 从客户端快照取消息(客户端会话, conversationId, messageId, 当前会话id)
    if (!客户端结果.可用) {
      throw 分支错误(
        '缺少官方客户端正式消息上下文（sessionEventSeq/runtimeSessionId）：'
        + 客户端结果.原因
        + '；受信调用者应从 eleckoiConversations.getDetailsSnapshot().details.messages 取当前聊天当前正式消息后传入 sourceMessage',
        409
      )
    }
    官方消息 = 客户端结果.消息
  }

  const 结果 = await 读全部分支消息(productData, conversationId, 当前会话id)
  if (输入.signal && 输入.signal.aborted) {
    throw 分支错误('已取消，未创建分支', 408)
  }
  const 目标 = 取分支目标(结果.消息, messageId)
  const 边界 = 校验分支目标(目标, conversationId, messageId, 当前会话id, 官方消息)
  核对客户端消息(客户端会话, conversationId, messageId, 当前会话id, 官方消息)
  const 轮次 = 校验分支轮次(输入.retainedTurnIds, 结果.消息, 目标)
  if (!轮次.length) {
    throw 分支错误('目标消息没有可保留的正式轮次，未创建分支', 409)
  }
  if (轮次.indexOf(边界.turnId) < 0) {
    throw 分支错误('目标消息的产品轮次不在正式保留范围内，未创建分支', 409)
  }
  const 标题 = 分支新标题(输入, 结果.标题)
  if (输入.signal && 输入.signal.aborted) {
    throw 分支错误('已取消，未创建分支', 408)
  }
  /* 从调用宿主 fork 开始不再响应取消：一旦宿主开始创建，把取消误报成
     “未创建”会诱导重复创建。调用方应保留 requestId，重试时复用同一请求。 */
  const 新id = await api.fork(conversationId, 边界.atSeq, 轮次, 标题)
  if (typeof 新id !== 'string' || !新id.trim()) {
    throw 分支错误('宿主 fork 未返回新聊天编号', 502)
  }
  const 新编号 = 新id.trim()
  if (新编号 === conversationId) {
    throw 分支错误('宿主 fork 返回了来源会话编号', 502)
  }
  return {
    conversationId: 新编号,
    sourceConversationId: conversationId,
    characterId,
    sourceRuntimeSessionId: 当前会话id,
    atSeq: 边界.atSeq,
    retainedTurnIds: 轮次,
    title: 标题,
    requestId
  }
}

const 回复规则段名 = 'eleckoi-reply-preferences'

function 回复偏好文件(scope, id) {
  const key = createHash('sha256').update(id).digest('hex')
  return path.join(STATE_DIR, 'reply-preferences', scope, key + '.json')
}

function 读取玩家偏好(scope, id) {
  try {
    return 验证回复偏好(JSON.parse(fs.readFileSync(回复偏好文件(scope, id), 'utf8')))
  } catch { return {} }
}

function 保存玩家偏好(scope, id, key, value) {
  const file = 回复偏好文件(scope, id)
  if (value === null) {
    fs.rmSync(file, { force: true })
    return
  }
  const pending = file + '.' + randomUUID() + '.tmp'
  fs.mkdirSync(path.dirname(file), { recursive: true })
  try {
    fs.writeFileSync(pending, JSON.stringify({ [key]: value }), { mode: 0o600 })
    fs.renameSync(pending, file)
  } finally { fs.rmSync(pending, { force: true }) }
}

function 注册回复偏好路由(ctx, 取产品数据) {
  const dispose = ctx.webServer.register({
    kind: 'exact', path: '/dsh-card-studio/reply-preferences',
    async handler(req, res) {
      const send = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify(value))
      }
      if (req.method !== 'POST' || req.headers['sec-fetch-site'] !== 'same-origin' ||
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
        return send(403, { error: '回复偏好需要在同源 ElecKoi 玩家页面操作' })
      }
      let input
      try {
        let raw = ''
        for await (const chunk of req) {
          raw += chunk.toString()
          if (raw.length > 4096) return send(413, { error: '回复偏好数据过长' })
        }
        input = JSON.parse(raw)
      } catch { return send(400, { error: '回复偏好数据无效' }) }
      const product = 取产品数据()
      if (!product?.readConversationDetails || !product?.readSettingLibrary) {
        return send(503, { error: '当前宿主不提供回复偏好服务' })
      }
      const { conversationId, characterId } = input || {}
      if (typeof conversationId !== 'string' || !conversationId || typeof characterId !== 'string' || !characterId) {
        return send(400, { error: '需要可用的角色与会话' })
      }
      try {
        const details = product.readConversationDetails(conversationId, undefined, 1)
        if (details?.conversation?.id !== conversationId || details?.metadata?.characterId !== characterId) {
          return send(403, { error: '会话与角色不匹配' })
        }
        const author = 读取回复偏好库(product.readSettingLibrary(characterId))
        let patch
        try { patch = 验证回复偏好(input) }
        catch (error) { return send(400, { error: error.message }) }
        if (Object.hasOwn(patch, 字数键) && Object.hasOwn(patch, 代言键)) {
          return send(400, { error: '请分别保存回复字数与玩家代言设置' })
        }
        if (Object.hasOwn(patch, 字数键))
          保存玩家偏好('card', characterId, 字数键, patch[字数键])
        if (Object.hasOwn(patch, 代言键)) {
          if (!author) return send(409, { error: '这张卡未接通玩家代言设置' })
          保存玩家偏好('conversation', conversationId, 代言键, patch[代言键])
        }
        const player = {
          ...读取玩家偏好('card', characterId),
          ...读取玩家偏好('conversation', conversationId),
        }
        return send(200, { 作者: author, 玩家: player })
      } catch { return send(500, { error: '读取或保存回复偏好失败' }) }
    }
  })
  ctx.effect(() => () => { if (typeof dispose === 'function') dispose() })
}

function 规范段落序号(order, fallback = 100) {
  if (!Number.isFinite(order)) return fallback
  return Object.is(order, -0) ? 0 : Number(order)
}

/* DSH 0.3.0-rc.2+ 的 systemPrompt.assemble 与 session-store snapshotJsonValue
   要求每个 section 必须带有限数值 order（禁止 undefined / NaN / -0），且仅含无损 JSON 键值。 */
function 造提示词段(name, text, order = 100) {
  return {
    name: String(name || ''),
    order: 规范段落序号(order, 100),
    text: String(text ?? ''),
    interpolate: false,
  }
}

/* ElecKoi 0.3.17+ 精确判定是否为真正的「AI 创作工作室（Creator Studio）」会话：
   1. 绝不命中角色扮演会话（eleckoiRuntimeContexts 已登记，或带 roleplay 专用的 'eleckoi:creator-tools' 段）；
   2. 优先读取官方会话投影 'eleckoiCreatorStudio' 及创作预设标识 'eleckoi-creator-active' / 'eleckoi/creator-studio' 事件；
   3. 无 session 对象时仅回退匹配明确的 creator-studio 段名或官方创作工作室 session-instructions 结构签名。 */
function 判定是创作工作室(结果, context, 宿主上下文) {
  if (!Array.isArray(结果?.sections)) return false
  const agent = context?.agent
  const sid = agent?.id
  const session = context?.session || agent?.session
  try {
    const rc = typeof 宿主上下文?.get === 'function'
      ? 宿主上下文.get('eleckoiRuntimeContexts', false)
      : 宿主上下文?.eleckoiRuntimeContexts
    if (sid && rc && typeof rc.has === 'function' && rc.has(sid)) return false
  } catch {}
  if (结果.sections.some(s => String(s?.name || '') === 'eleckoi:creator-tools')) return false

  if (session) {
    try {
      const proj = typeof 宿主上下文?.get === 'function'
        ? 宿主上下文.get('sessionProjections', false)
        : 宿主上下文?.sessionProjections
      if (proj && typeof proj.stateOf === 'function') {
        const studioState = proj.stateOf(session, 'eleckoiCreatorStudio')
        if (studioState && typeof studioState === 'object') return true
      }
    } catch {}
    try {
      const headerPreset = String(session.header?.agentPreset || '')
      if (/^eleckoi-creator-(?:active|[0-9a-f]{16,64})$/i.test(headerPreset)) return true
      if (typeof session.snapshotEvents === 'function') {
        const events = session.snapshotEvents()
        if (Array.isArray(events)) {
          for (let i = events.length - 1; i >= 0; i--) {
            const ev = events[i]
            if (ev?.type === 'eleckoi/creator-studio') return true
            if (ev?.type === 'agent-preset/selected') {
              const sel = String(ev.data?.agentPreset || '')
              if (sel) return /^eleckoi-creator-(?:active|[0-9a-f]{16,64})$/i.test(sel)
            }
          }
        }
      }
    } catch {}
  }

  return 结果.sections.some(s => {
    const 段名 = String(s?.name || '')
    if (/^(?:creator-studio|agent-preset-creator|eleckoi-creator-studio|eleckoi:creator-studio)(?:$|:)/i.test(段名)) {
      return true
    }
    if (段名 === 'eleckoi:session-instructions') {
      const 正文 = String(s?.text || '')
      return /(?:^|\n)当前编辑目标：/.test(正文) ||
        /创作工作室可以把用户发来的酒馆角色卡转换为\s*ElecKoi\s*角色卡/.test(正文) ||
        /编辑角色扮演预设用\s*roleplayPresets/.test(正文)
    }
    return false
  })
}

export function apply(ctx) {
  /* 2026-12-08 硬红线：本插件默认 100% 仅作「制卡 / 改卡工作台」，绝不参与任何角色卡的游玩过程。
     所有历史游玩期钩子（system-prompt/assemble 投影、session/event 记账、回合候选/正文兼容、
     程序变量守卫、旧 lifecycle.register 与游玩期 /dsh-card-studio/tts 代理）默认全部关闭，
     仅当配置文件显式写入 enableLegacyGameplayHooks: true 时才为旧实验工程启用。 */
  const 初始配置 = readConfig()
  const 启用游玩期旧钩子 = !!(初始配置 && 初始配置.enableLegacyGameplayHooks === true)
  let 回复偏好产品数据 = null
  // 原生 RuntimeContexts 为每次新请求 prepare 新对象。工具多步复用相同候选；
  // 再按正式轮次核对，保证一轮内设置更改只影响下一轮。
  const 回合代言档位 = new WeakMap()
  if (启用游玩期旧钩子) {
    ctx.inject(['eleckoiProductData'], function (c) {
      回复偏好产品数据 = c.eleckoiProductData || null
      c.effect(() => () => { 回复偏好产品数据 = null })
    })
  }
  const lifecycle = ctx.eleckoiConversationLifecycle
  /* 0.3.5 已没有 register；旧回调只在仍带旧钩子的宿主上还有。
     模块级变量给下面的 helper 读，apply 里再算一次。 */
  有钩子 = 启用游玩期旧钩子 && !!(lifecycle && typeof lifecycle.register === 'function')
  if (启用游玩期旧钩子) {
    ctx.inject(['tools', 'eleckoiRuntimeContexts'], c => {
      runtimeContexts = c.eleckoiRuntimeContexts || null
      if (typeof c.effect === 'function') c.effect(() => () => { runtimeContexts = null })
      if (typeof c.tools.guard !== 'function') return
      registerProgramVariableGuard(c)
      log('程序变量写入守卫已加载')
    })
  }
  if (typeof ctx.on === 'function') {
    const 创作流程段名 = 'eleckoi-card-runtime:workflow-guide'
    const 构造创作流程总纲 = () => {
      const 当前端口 = (typeof studio === 'object' && studio && Number(studio.端口)) ? Number(studio.端口) : 0
      const 插件文档目录 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
      const 技能路径 = path.join(插件文档目录, 'skills', 'eleckoi-world-architect', 'SKILL.md')
      const 流程路径 = path.join(插件文档目录, '世界构筑与多AI协作制卡流程.md')
      const 工作台地址 = 当前端口 ? `http://127.0.0.1:${当前端口}` : 'http://127.0.0.1:7317'
      const 入口提示 = 当前端口
        ? [
            `【一键制卡 & 诊断改卡直达入口（PC & 手机通用，工作台端口 ${当前端口}）】`,
            `  · 极简一键制卡 / 诊断改卡界面：${工作台地址}/?mobile=1 （PC 完整工作台顶栏也有「✨ 一键制卡 / 诊断改卡」按钮）`,
            `  · 一键制卡 6 步流水线接口：POST ${工作台地址}/api/mobile/world-job/start（步骤：1.世界策略判定[扩展/创世] → 2.世界总架构师 → 3.战斗与数值师[40种效果原子] → 4.叙事活人编剧 → 5.四角色世界评审会 → 6.写入工程并体检；支持 /retry 断点续跑与 /reset 重来）`,
            `  · 已有卡无损诊断与对话改卡接口：GET ${工作台地址}/api/mobile/characters → POST /load → POST /diagnose（AI诊断方框）→ POST /chat-edit → POST /undo → POST /import-new（强制另存新角色，原卡 0 覆盖）`,
            `  · 模型与 DSH 原生思考等级：GET ${工作台地址}/api/mobile/models · POST ${工作台地址}/api/mobile/models/select`,
            `  · 全部 39 份分卡型制卡流程与 Skill 直读：GET ${工作台地址}/api/ai/workflow-guide?format=md（可加 &doc=SKILL.md 或分卡型文档名）`,
            `  · 创世技能书本地路径：${技能路径}`,
            `  · 世界构筑公开流程路径：${流程路径}`,
          ].join('\n')
        : `完整分册文档位于本插件目录：\n  · 创世技能书：${技能路径}\n  · 世界构筑公开流程：${流程路径}`
      return [
        '【ElecKoi 卡制作器 · 一键制卡、世界构筑与 AI 制卡作业总纲（v2.01.00337 · 创作工作室必读 · 插件零参与游玩）】',
        入口提示,
        '当你在创作工作室协助用户从零造世界、扩展相似世界观、或诊断修改已有 ElecKoi 角色卡时，必须遵守以下核心规范（需要详细参数表、40 种效果原子、跑团硬规则或体量底线时，请直接阅读上述《创世技能书》《跑团模组制作指南》与《世界构筑公开流程》）：',
        '1. **绝不覆盖原卡红线**：修改任何现有角色卡时，必须先做安全副本与差异说明，所有导入或写回操作必须由用户明确确认并优先「另存为新角色」，绝不静默覆盖原角色。',
        '2. **世界构筑决策（扩展 vs 全新创世 vs 跑团模组）**：先根据用户想法判定「相似世界观扩展」（在修仙/通用战斗/宝可梦/Galgame 基座上增补招式、功法、装备、道具、队友、事件）、「跑团（TRPG）模组」（CoC 7e / D&D 5e / 规则怪谈 / 轻叙事等硬规则判定、零剧透玩家面、同源交付玩家 PNG + 作者工程 ZIP）还是「全新造一个世界」（从零设计完整 eleckoi.free-world：成长段位、核心属性与派生、元素克制、品阶、职业、状态表、红线与特殊规则招式），并让用户确认或按需自动决策。',
        '3. **多子智能体协作评审（World Council）**：面对中大型世界或深度造卡任务，优先调度同级模型子智能体分担 4 角色——①世界总架构师（法则/属性/地理）、②战斗与数值设计师（职业/招式/功法/装备/道具/特殊规则）、③叙事与活人编剧（有呼吸感的队友对手/开场/事件，禁 AI 模板腔）、④质检评审官（交叉核对冲突与引擎原子合法性），严禁降级模型代写文学与世界观。',
        '4. **真实引擎 40 效果原子与严格落点**：严禁编造引擎不认的假效果！必须严格区分落点——`伤害(必填标签:物攻/特攻/物攻破法/特攻破体/真伤)`、`连击/会心/命中/固定追加/百分比伤害/吸血/自伤/回复/回灵/护盾/防御/能力变化/附加状态/换人/天气/场地/无视免疫/禁疗/清空回复/无视增幅/一击必杀/自爆` 属【招式】；`属性加/属性乘/增伤/减伤/护盾系数/每回合回复/阵法/加速/瞬移/保命/福缘` 属【外物（装备/功法/天赋）】；`反伤/恢复灵力` 两者皆可；`经验效率/解毒` 属【使用（丹药）】。`天气`/`场地`/`附加状态` 必须先在世界定义表中存在。',
        '5. **四层注意力分散与十步交付**：常驻设定按总字数/Token 保持清爽（不按条数一刀切），大 cast（>12 NPC）普通好感合流单条动态 EJS，装备/招式/功法/商铺放程序数据；非宝可梦卡默认每轮正文末行带三项互异建议 `@@O 行动一｜行动二｜行动三@@` 并保留自由输入；BGM 一律纯器乐禁人声；所有前端样式必须兼容手机 WebView 110（竖屏全屏可滚）。',
        '6. **按需多开场白与四季自由场景**：开场白按玩家需求与题材自然决定 **1~3 条**（单主角/单线写 1 条即可，绝不凑同质化水字数；涉及多身份/多视角/同人原著线+转校生线/多阵营出身时主动设 2~3 条并写清标题与对应初始变量，Galgame 与普通/战斗建角页在 ≥2 条时自动展示开场路线选择器）；PC 完整版支持调用 `POST /api/auto-background/mount-builtin-pack` 一键挂载高自由度校园/城镇/四季晴雨雪自由场景包（按需地点 0 常驻膨胀）。',
      ].join('\n')
    }
    ctx.on('system-prompt/assemble', async function (_assembly, context, next) {
      const 结果 = await next()
      if (!判定是创作工作室(结果, context, ctx)) return 结果
      if (结果.sections.some(s => s?.name === 创作流程段名)) return 结果
      return { ...结果, sections: [...结果.sections, 造提示词段(创作流程段名, 构造创作流程总纲(), 100)] }
    })
    if (启用游玩期旧钩子) {
    ctx.on('system-prompt/assemble', async function (_assembly, context, next) {
      const 结果 = await next()
      if (!Array.isArray(结果?.sections) || !回复偏好产品数据) return 结果
      const 位置 = 结果.sections.findIndex(section =>
        section?.name === 'eleckoi:session-instructions' && typeof section.text === 'string')
      if (位置 < 0) return 结果
      const 原段 = 结果.sections[位置]
      const text = 更新既有原生回复偏好(原段.text)
      if (text === 原段.text) return 结果
      try {
        const sid = context?.agent?.id
        const state = 取运行上下文(sid)
        if (!是根运行上下文(state, sid) || !state.conversationId) return 结果
        const info = 回复偏好产品数据.readConversationDetails(state.conversationId, undefined, 1)
        const characterId = info?.metadata?.characterId
        if (!characterId || info.runtimeSessionId !== sid ||
            !已原生回复偏好(回复偏好产品数据.readSettingLibrary(characterId))) return 结果
        const sections = 结果.sections.slice()
        sections[位置] = { ...原段, order: 规范段落序号(原段?.order, 0), text }
        return { ...结果, sections }
      } catch (err) {
        warn('原生回复偏好提示更新失败：' + err.message)
        return 结果
      }
    }, { prepend: true })
    ctx.on('system-prompt/assemble', async function (assembly, context, next) {
      /* T-21a：waterfall 会被请求前 await —— 分档/常驻 EJS 在这里换成本轮副本，
         保证后面的 llm/stream 读到的是渲染后的纯文本。纯内存，不落盘。 */
      if (!有钩子) {
        try {
          await 投影本轮(context && context.agent && context.agent.id)
        } catch (err) {
          warn('本轮分档/常驻 EJS 投影失败：' + ((err && err.message) || err))
        }
      }
      let 下 = await next()
      try {
        const sid = context?.agent?.id
        const state = 取运行上下文(sid)
        if (是根运行上下文(state, sid) && state.conversationId && 回复偏好产品数据) {
          const info = 回复偏好产品数据.readConversationDetails(state.conversationId, undefined, 8)
          const characterId = info?.metadata?.characterId
          if (characterId && info.runtimeSessionId === sid) {
            const library = 回复偏好产品数据.readSettingLibrary(characterId)
            const 原生 = 已原生回复偏好(library)
            const author = 原生 ? null : 读取回复偏好库(library)
            const length = 原生 ? '' : 构造回复字数提示(读取玩家偏好('card', characterId)[字数键] ?? author?.[字数键])
            const template = 原生 ? '' : 读取代言EJS(library)
            let voice = ''
            if (template) {
              try {
                const native = 取本会话变量(sid, state)
                const turn = 当前轮.get(sid)
                const cached = 回合代言档位.get(state)
                let level = cached?.turn === turn ? cached?.level : null
                if (!level) {
                  const saved = 读取玩家偏好('conversation', state.conversationId)[代言键]
                  level = 控件值转代言档位(saved ?? native[代言键], 读取作者代言档位(author))
                  回合代言档位.set(state, { turn, level })
                }
                const vars = { ...native, [代言键]: level }
                const recentUser = [...(info.messages || [])].reverse().find(message => message.role === 'user' && message.speakerName)
                if (recentUser) vars.__玩家称呼 = recentUser.speakerName
                voice = await E.渲染EJS(template, vars, key => vars[key], 造对话助手(''))
                // completed turn/end 从此候选捕获并持久化原生 after 快照。
                // 重生成回退的 before 快照继续由宿主管理，仅提交本轮实际用过的档位。
                if (voice && 取运行上下文(sid) === state && Object.hasOwn(state.variables?.state || {}, 代言键)) {
                  state.variables.state[代言键] = level
                }
              } catch (err) { warn('本轮代言 EJS 渲染失败：' + err.message) }
            }
            const text = [length, voice].filter(Boolean).join('\n')
            if (text) {
              const sections = (Array.isArray(下?.sections) ? 下.sections : []).filter(section => section?.name !== 回复规则段名)
              sections.push(造提示词段(回复规则段名, text, 110))
              下 = { ...下, sections }
            }
          }
        }
      } catch (err) { warn('本轮回复偏好提示失败：' + err.message) }
      try {
        const agent = context && context.agent
        const sid = agent && agent.id
        if (!sid || !runtimeContexts || !runtimeContexts.has(sid)) return 下
        const st = runtimeContexts.get(sid)
        /* 关系阶段只属于根会话。子代理/子会话共享父的运行上下文，
           不筛根就会把同一段 Gal 阶段再注入一次。与 投影本轮 同一判据。 */
        if (!是根运行上下文(st, sid)) return 下
        const cc = (st && st.conversationContext) || {}
        const proj = resolveStageProject(readConfig(), cc.characterName || '')
        if (!proj) return 下
        const card = readRuntimeCard(proj.cardFile)
        if (!card) return 下
        const 实 = (runtimeContexts.readVariables(sid) || {}).state
          || (st && st.variables && st.variables.state) || {}
        const vars = Object.assign({}, 作者默认变量(card), 实)
        const graph = relationStageScopeOf(card).启用 ? readStageGraph(proj.cardFile) : null
        const 文 = await 渲染关系阶段文本(card, vars, cc.currentPromptText || '', graph)
        if (!文) return 下
        const 段们 = (Array.isArray(下 && 下.sections) ? 下.sections : [])
          .filter(function (s) { return !(s && s.name === 阶段段名) })
        段们.push(造提示词段(阶段段名, 文, 120))
        return Object.assign({}, 下, { sections: 段们 })
      } catch (err) {
        warn('关系阶段投影失败：' + ((err && err.message) || err))
        return 下
      }
    })
    /* T-21a：turn/start 只记轮次；turn/end 才做持久记账。
       session/event 是同步事件，这里不做 await 的工作。 */
    ctx.on('session/event', function (session, event) {
      try { 会话事件(session, event) } catch (err) {
        warn('逐轮会话事件处理失败：' + ((err && err.message) || err))
      }
    })
    }
  }
  /* ============================================================
     **一个依赖没了，不许把整个插件带走。**
     ------------------------------------------------------------
     这里原来是：

       if (!lifecycle || typeof lifecycle.register !== 'function') {
         warn('拿不到 eleckoiConversationLifecycle，插件不生效')
         return                       ← 这一行把整个插件带走了
       }

     ElecKoi 0.2.9 把 `register` 从那个服务上拿掉了（它标着 @internal，
     本来就不是给第三方用的）。于是**整个插件**都停了：
     工作台不启动、界面入口不注入、卡运行也不算 ——
     而日志里只有一句「插件不生效」。

     实测（2026-10-12 更新到 0.2.9 之后）：
       拿不到 eleckoiConversationLifecycle，插件不生效
       拿不到 eleckoiConversationLifecycle，插件不生效

     用户看到的只是「做卡那个入口不见了」——
     他不知道卡运行那一半也停了。

     **所以：能跑的部分照跑，跑不了的那部分点名叫出来。**
     钩子在不在只影响「卡运行」那一半；工作台和界面入口跟它没关系。

     T-21a（2026-11-23）：0.3.5 起改用 session/event + system-prompt/assemble
     把分档、常驻 EJS、记账接回来；下面的 register 只留给仍带旧钩子的宿主。
     ============================================================ */

  /* 两个文件的字节数都报 —— 只报一个的话，改另一个时重启前后一模一样，没法判断生效没有 */
  /* ============================================================
     **sessionQuery 是「有更好、没有也能跑」的东西，别让它把插件拖死。**
     ------------------------------------------------------------
     它只用来读 AI 上一轮的回复。可原来是无条件 `ctx.inject(...)` ——
     宿主那个 API 要是不在，这几行直接抛，**整个插件加载失败**：
     连卡都不读了。

     实测：verify-install.mjs 的假 ctx 没有 inject，就在这儿崩的。
     （真 ElecKoi 里有这个 API，所以平时看不出来 —— 但这属于
      「一个可选功能把主功能带走」，不该这么写。）
     ============================================================ */
  if (启用游玩期旧钩子 && typeof ctx.inject === 'function') {
    try {
      ctx.inject(['sessionQuery'], function (c) {
        sessionQuery = c.sessionQuery
        log(sessionQuery ? '挂上了 sessionQuery —— 能读 AI 的回复了'
                         : 'sessionQuery 在，但拿到的是空的')
        c.effect(function () { return function () { sessionQuery = null } })
      })
    } catch (e) {
      warn('挂 sessionQuery 失败（不影响读卡，只是读不到 AI 回复）：' + (e && e.message))
    }
  }

  log('插件已加载 · 纯制卡/改卡模式=' + (!启用游玩期旧钩子 ? '是（0% 参与任何卡游玩）' : '否（显式开启了旧游玩钩子）')
    + ' · 本体 ' + sizeOf('index.js') + 'B · 引擎 ' + sizeOf('engine.js') + 'B'
    + ' · 配置 ' + (fs.existsSync(CONFIG_PATH) ? '有' : '没有'))

   /* ============================================================
     自动拉起写卡工作台
     ------------------------------------------------------------
     做卡本来要自己开命令行敲 node server.mjs。对做卡的人是纯负担 ——
     他要的是「打开 ElecKoi 就能做卡」。

     **它和卡运行是两件事**：工作台起不来不影响卡怎么跑。
     所以这里失败**只提示、不阻断**。
     ============================================================ */
  /* **整块包起来。** 以前它要是抛了，日志里只有前面那句「插件已加载」——
     看起来一切正常，实际上工作台根本没启动过。静默失败最难查，
     所以这里出错一定要说话。（这个 bug 真发生过：文件被改坏，
     日志干净得很，只有界面上的按钮是红的。） */
  const 资产桥 = createAssetBridge({ assistantNative })
  const g08TargetCharacterId = process.env.ELECKOI_G08_CONVERSATION_IMPORT_TARGET || ''
  if (g08TargetCharacterId) {
    try {
      资产桥.useConversationImportPolicy(createG08TrustProfile({
        targetCharacterIds: [g08TargetCharacterId],
      }))
      log('[会话导入] G08 受信目标已登记：' + g08TargetCharacterId)
    } catch (e) {
      warn('[会话导入] G08 受信目标登记失败，导入保持失败关闭：' + ((e && e.message) || e))
    }
  }
  ctx.inject(['eleckoiCharacterAssetsApi', 'eleckoiCharactersApi'], scope => {
    资产桥.use({ assets: scope.eleckoiCharacterAssetsApi, characters: scope.eleckoiCharactersApi })
    scope.effect(() => () => 资产桥.use(null), '制卡工作台角色资产')
  })
  ctx.inject(['llm'], scope => {
    资产桥.setLlm(scope.llm)
    if (启用游玩期旧钩子) {
      安装回合候选(scope, {
        取会话: sid => {
          const state = 取运行上下文(sid)
          return 是根运行上下文(state, sid) ? state : null
        },
        取数据: () => 回复偏好产品数据,
        引擎路径: path.join(PACKAGE_ROOT, '工作室', 'galgame', '页面', '引擎.js'),
      })
    }
    scope.effect(() => () => 资产桥.setLlm(null), '制卡工作台文本模型')
  })
  ctx.inject(['eleckoiCharacterConfigurationApi','eleckoiProductData'], scope => {
    资产桥.useConfiguration(scope.eleckoiCharacterConfigurationApi, scope.eleckoiProductData)
    scope.effect(() => () => 资产桥.useConfiguration(null), '制卡工作台角色配置')
  })
  if (启用游玩期旧钩子) {
    ctx.inject(['llm', 'tools', 'eleckoiProductData', 'eleckoiAuthorFrontendsApi'], scope => {
      安装Gal正文兼容(scope, {
        取会话: sid => {
          const state = 取运行上下文(sid)
          return 是根运行上下文(state, sid) ? state : null
        },
        产品数据: scope.eleckoiProductData,
        前端: scope.eleckoiAuthorFrontendsApi,
        已规范: () => log('[Galgame] 已规范本轮正式角色正文参数'),
      })
      log('[Galgame] 正式角色正文参数兼容已登记')
    })
  }
  ctx.inject(['eleckoiAuthorFrontendsApi'], scope => {
    资产桥.useFrontends(scope.eleckoiAuthorFrontendsApi)
    scope.effect(() => () => 资产桥.useFrontends(null), '制卡工作台角色前端')
  })
  ctx.inject(['eleckoiAuthorVariablesApi'], scope => {
    资产桥.useAuthorVariables(scope.eleckoiAuthorVariablesApi || null)
    scope.effect(() => () => 资产桥.useAuthorVariables(null), '会话导入重绑作者变量')
  })
  let studio
  try {
    studio = makeStudio(readConfig(), log)
  } catch (e) {
    warn('工作台模块加载失败：' + (e && e.message))
    studio = { 起() {}, 停() {}, 状态行: () => ({ 状态: 'failed', 址: '', 话: '模块加载失败：' + (e && e.message) }), 端口: 7317, get 状态() { return 'failed' } }
  }
  ctx.effect(function () {
    let closed = false
    资产桥.start().then(env => {
      if (!closed) studio.起(env)
    }).catch(e => {
      if (!closed) { warn('素材库连接未启动：' + e.message); studio.起() }
    })
    /* **退出时关掉。**
       不留僵尸进程 —— 不然任务管理器里挂着一个没人管的 node，
       下次还得手动按端口关。做卡和玩游戏本来就是同步的：
       关掉游戏，工作台也一起关。

       （已经在跑的时候不重复起 —— 那一步在 起() 里面，它先探端口。） */
    return function () { closed = true; 资产桥.stop(); studio.停() }
  })

  /* 状态查询接口 —— 界面上的按钮靠它决定长什么样 */
  ctx.inject(['webServer'], function (c) {
    if (!c.webServer || typeof c.webServer.register !== 'function') {
      warn('拿不到 webServer —— 界面按钮不注入（不影响卡运行）')
      return
    }
    if (启用游玩期旧钩子) 注册回复偏好路由(c, () => 回复偏好产品数据)
    /* 按钮的浏览器端代码走自己的路由 —— 不内联进注入行。
       原因见 lib/button.js 顶部的注释。 */
    let 按钮源 = ''
    try { 按钮源 = fs.readFileSync(path.join(PACKAGE_ROOT, 'lib', 'button.js'), 'utf8') } catch (e) {
      warn('读不到 lib/button.js —— 界面按钮不会出现（不影响卡运行）')
    }
    if (按钮源) {
      const 卸按钮 = c.webServer.register({
        kind: 'exact',
        path: '/dsh-card-studio/button.js',
        handler: function (req, res) {
          /* **这条日志就是"按钮到底有没有活"的证据。**
             浏览器能来拿这个文件，说明注入成功了、脚本跑了。
             用户看不到 F12 控制台，所以把信号放在宿主这边。 */
          log('[界面] 浏览器来拿 button.js 了 —— 注入生效')
          res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-store'
          })
          res.end(按钮源)
        }
      })
      c.effect(function () { return function () { try { if (typeof 卸按钮 === 'function') 卸按钮() } catch (e) {} } })
    }

    /* ============================================================
       点一下按钮 → **宿主去开浏览器**
       ------------------------------------------------------------
       为什么不让按钮自己 href 打开：ElecKoi 是 Electron，
       里面的 <a target="_blank"> 指向外部地址时会被安全策略拦掉
       （那种情况必须用 shell.openExternal，插件碰不到渲染层）。
       表现就是「按钮能看见、点了没反应」。

       改为让宿主用 cmd /c start 去开 —— 那条路实测能工作。
       ============================================================ */
    const 卸开 = c.webServer.register({
      kind: 'exact',
      path: '/dsh-card-studio/open',
      handler: function (req, res) {
        const st = studio.状态行()
        /* **现读一次配置**（不缓存）—— 用户改完配置不用重启插件。
           而且 `studio.browser` 必须真的生效：找浏览器那一步靠它。 */
        let 果 = { 好: false, 为什么: st.话 }
        if (st.状态 === 'ready' || st.状态 === 'external') {
          log('[界面] 按钮被点了 —— 让系统去打开 ' + st.址)
          try { 果 = 开浏览器(st.址 + '/', log, { 配置: readConfig() }) } catch (e) { log('[界面] 开浏览器抛了：' + e.message) }
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        /* **把结果报回去。** 原来只回 'opened' —— 那是「我调了」，
           不是「打开了」。浏览器那一侧得知道到底成没成。 */
        res.end(JSON.stringify({
          好: !!(果 && 果.好),
          为什么: (果 && 果.为什么) || '',
          路: (果 && 果.路) || '',
          址: st.址
        }))
      }
    })
    c.effect(function () { return function () { try { if (typeof 卸开 === 'function') 卸开() } catch (e) {} } })

    const 卸 = c.webServer.register({
      kind: 'exact',
      path: '/dsh-card-studio/status',
      handler: async function (req, res) {
        /* 只记第一次 —— 它会周期轮询，全记会刷爆日志 */
        if (!globalThis.__卡状态问过) {
          globalThis.__卡状态问过 = true
          log('[界面] 按钮在轮询状态了 —— 它已经挂到界面上了')
        }
        const 是重试 = /[?&]retry=1(?:&|$)/.test(String((req && req.url) || ''))
        let st = studio.状态行()
        if (是重试 && typeof studio.立即恢复 === 'function') {
          try { st = await studio.立即恢复() } catch (e) { st = studio.状态行() }
        }
        /* 第一次把**返回给浏览器的原样内容**也记下来 ——
           按钮"点不动"多半是它没解析出「能点」这个判断，
           而那取决于这段 JSON 的键名有没有对上。 */
        if (!globalThis.__卡状态记过) {
          globalThis.__卡状态记过 = true
          log('[界面] 回给按钮的内容：' + JSON.stringify({ 状态: st.状态, 址: st.址 }))
        }
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        })
        res.end(JSON.stringify(st))
      }
    })
    c.effect(function () { return function () { try { if (typeof 卸 === 'function') 卸() } catch (e) {} } })
  })

  /* ============================================================
     **诊断口：让浏览器把「它看到了什么」报回来。**
     ------------------------------------------------------------
     用户报「插件在新 ele 上看不到了」—— 而日志这边一切正常：
     注入成功、button.js 被取走了。那问题就在浏览器那一侧，
     可我看不见 Chromium 的 DOM。

     所以开一个只写的口子：button.js 把关键节点和异常 POST 上来，
     我写进日志。**重启一次就知道它到底看到了什么。**

     只记不执行任何东西（纯文本进日志），而且截断 —— 免得被当成后门。
     ============================================================ */
  ctx.inject(['webServer'], function (c2) {
    if (!c2.webServer || typeof c2.webServer.register !== 'function') return
    const 卸探 = c2.webServer.register({
      kind: 'exact',
      path: '/dsh-card-studio/probe',
      handler: function (req, res) {
        let 体 = ''
        try {
          req.on('data', function (chunk) { if (体.length < 6000) 体 += String(chunk) })
          req.on('end', function () {
            try { log('[界面·诊断] ' + String(体).replace(/\s+/g, ' ').slice(0, 1500)) } catch (e) {}
            try {
              res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
              res.end('ok')
            } catch (e) {}
          })
          req.on('error', function () { try { res.end('x') } catch (e) {} })
          return
        } catch (e) {}
        try { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok') } catch (e) {}
      }
    })
    c2.effect(function () { return function () { try { if (typeof 卸探 === 'function') 卸探() } catch (e) {} } })

    /* 2026-12-08：卡片游玩期已 100% 直连独立本地引擎或云端 API，默认不再注册游玩期 /dsh-card-studio/tts 桥接路由 */
    if (!启用游玩期旧钩子) return
    const tts路由表 = [
      ['/dsh-card-studio/tts/pack', '/api/tts/pack'],
      ['/dsh-card-studio/tts/scan-local', '/api/tts/scan-local'],
      ['/dsh-card-studio/tts/voices', '/api/tts/voices'],
      ['/dsh-card-studio/tts/speech', '/api/tts/speech'],
      ['/dsh-card-studio/tts/speech-batch', '/api/tts/speech-batch'],
      ['/dsh-card-studio/tts/seed', '/api/tts/seed'],
    ]
    const 卸TTS们 = tts路由表.map(function (对) {
      return c2.webServer.register({
        kind: 'exact',
        path: 对[0],
        handler: async function (req, res) {
          const cors = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-TTS-Priority',
            'Access-Control-Allow-Private-Network': 'true',
            'Cache-Control': 'no-store',
          }
          if (req.method === 'OPTIONS') {
            res.writeHead(204, cors)
            return res.end()
          }
          const ac = new AbortController()
          const 断连中止 = function () { if (!res.writableEnded) { try { ac.abort() } catch (e) {} } }
          res.on('close', 断连中止)
          try {
            const st = studio.状态行()
            const 基 = (st && st.址) ? st.址.replace(/\/+$/, '') : ('http://127.0.0.1:' + (studio.端口 || 7317))
            const 原始路 = String(req.url || '')
            const 问号位 = 原始路.indexOf('?')
            const 查询串 = 问号位 >= 0 ? 原始路.slice(问号位) : ''
            const 目标路 = 对[1] + 查询串
            const chunks = []
            if (req.method === 'POST') {
              for await (const ch of req) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch))
            }
            const 转发头 = req.method === 'POST' ? { 'content-type': req.headers['content-type'] || 'application/json' } : {}
            if (req.headers['x-tts-priority']) 转发头['x-tts-priority'] = String(req.headers['x-tts-priority'])
            const 信号 = typeof AbortSignal.any === 'function' ? AbortSignal.any([ac.signal, AbortSignal.timeout(78000)]) : ac.signal
            const 转发 = await fetch(基 + 目标路, {
              method: req.method,
              headers: 转发头,
              body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
              signal: 信号,
            })
            const buf = Buffer.from(await 转发.arrayBuffer())
            if (res.writableEnded || res.destroyed) return
            res.writeHead(转发.status, Object.assign({
              'Content-Type': 转发.headers.get('content-type') || 'application/octet-stream',
              'Content-Length': buf.length,
            }, cors))
            return res.end(buf)
          } catch (e) {
            if (res.writableEnded || res.destroyed || ac.signal.aborted) return
            res.writeHead(502, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors))
            return res.end(JSON.stringify({ ok: false, error: String((e && e.message) || e) }))
          } finally {
            res.off('close', 断连中止)
          }
        },
      })
    })
    c2.effect(function () {
      return function () {
        卸TTS们.forEach(function (fn) { try { if (typeof fn === 'function') fn() } catch (e) {} })
      }
    })
  })

  /* 分支服务：不再注册 HTTP 路由。只有宿主内的受信插件/受信客户端槽
     能通过 ctx.get('eleckoiCardStudioBranch') 调用；卡 iframe 没有
     这个通道，玩家会话操作.js 的能力查询固定返回 false。 */
  let 分支会话接口 = null
  let 分支产品数据 = null
  ctx.inject(['eleckoiConversationsApi'], function (c) {
    分支会话接口 = c.eleckoiConversationsApi || null
    资产桥.useConversations(c.eleckoiConversationsApi || null)
    if (分支会话接口 && typeof 分支会话接口.fork === 'function') {
      log('[分支] 已接通受信服务：eleckoiConversationsApi.fork')
    } else {
      warn('[分支] 宿主没有 eleckoiConversationsApi.fork —— 受信分支服务只报不可用')
    }
    if (typeof c.effect === 'function') {
      c.effect(function () { return function () { 分支会话接口 = null; 资产桥.useConversations(null) } })
    }
  })
  ctx.inject(['eleckoiProductData'], function (c) {
    分支产品数据 = c.eleckoiProductData || null
    if (typeof c.effect === 'function') {
      c.effect(function () { return function () { 分支产品数据 = null } })
    }
  })

  const 分支请求中 = new Map()
  const 分支来源中 = new Map()
  const 分支已完成 = new Map()

  function 分支能力() {
    const 宿主可用 = !!(分支会话接口 && typeof 分支会话接口.fork === 'function'
      && 分支产品数据 && typeof 分支产品数据.readConversationDetails === 'function')
    const 客户端会话 = 取分支客户端会话(ctx)
    const 客户端可用 = !!(客户端会话 && typeof 客户端会话.getDetailsSnapshot === 'function')
    const 共同 = {
      surface: 'plugin-service',
      service: 分支服务名,
      pageIframe: false,
      officialMessage: 客户端可用 ? 'caller-or-eleckoiConversations' : 'caller',
      officialMessageRequired: true
    }
    if (!宿主可用) {
      return Object.assign({ supported: false }, 共同, {
        reason: '宿主未提供 eleckoiConversationsApi.fork 或 eleckoiProductData.readConversationDetails'
      })
    }
    return Object.assign({ supported: true }, 共同, {
      officialMessageFields: ['id', 'conversationId', 'role', 'turnId', 'sessionEventSeq', 'runtimeSessionId', 'status'],
      retainedTurnIds: 'caller-or-product-prefix'
    })
  }

  function 修剪分支完成缓存() {
    while (分支已完成.size > 分支完成缓存上限) {
      const 最旧 = 分支已完成.keys().next().value
      分支已完成.delete(最旧)
    }
  }

  function 执行分支服务(输入) {
    if (!输入 || typeof 输入 !== 'object' || Array.isArray(输入)) {
      return Promise.reject(分支错误('分支请求必须是对象', 400))
    }
    const requestId = typeof 输入.requestId === 'string' ? 输入.requestId.trim() : ''
    const conversationId = typeof 输入.conversationId === 'string' ? 输入.conversationId.trim() : ''
    const messageId = typeof 输入.messageId === 'string' ? 输入.messageId.trim() : ''
    if (!requestId) return Promise.reject(分支错误('缺少 requestId', 400))
    if (requestId.length > 分支请求ID上限) return Promise.reject(分支错误('requestId 过长', 400))
    if (!conversationId) return Promise.reject(分支错误('缺少 conversationId', 400))
    if (!messageId) return Promise.reject(分支错误('缺少 messageId', 400))
    const 请求键 = requestId + '\u0000' + conversationId + '\u0000' + messageId
    if (分支已完成.has(请求键)) {
      const 已存 = 分支已完成.get(请求键)
      return Promise.resolve(Object.assign({}, 已存, {
        retainedTurnIds: 已存.retainedTurnIds.slice(),
        repeated: true
      }))
    }
    if (分支请求中.has(请求键)) return 分支请求中.get(请求键)
    const 来源键 = conversationId + '\u0000' + messageId
    if (分支来源中.has(来源键)) {
      return Promise.reject(分支错误('同一消息已有分支创建请求，未重复创建', 409))
    }
    const 任务 = Promise.resolve().then(function () {
      return 执行分支(分支会话接口, 分支产品数据, Object.assign({}, 输入, { requestId }),
        取分支客户端会话(ctx))
    }).then(function (结果) {
      分支已完成.set(请求键, Object.assign({}, 结果, {
        retainedTurnIds: 结果.retainedTurnIds.slice()
      }))
      修剪分支完成缓存()
      return 结果
    }).finally(function () {
      分支请求中.delete(请求键)
      分支来源中.delete(来源键)
    })
    分支请求中.set(请求键, 任务)
    分支来源中.set(来源键, 任务)
    return 任务
  }

  if (typeof ctx.provide === 'function') {
    ctx.provide(分支服务名, {
      capability: 分支能力,
      forkFromMessage: 执行分支服务
    })
  } else {
    warn('[分支] 宿主不支持 ctx.provide —— 受信分支服务未注册；不提供 HTTP 替代')
  }

  /* ============================================================
     界面入口：侧边栏底部一个「做卡」图标
     ------------------------------------------------------------
     **注入的那一行是纯 ASCII 的引导代码，逻辑走自己的路由。**

     为什么这么做：注入表要经 IPC 送到渲染层，塞中文进去有风险。
     参考插件（小鲸鱼）注入的行就是纯 ASCII，真正的代码放在它自己的
     /dsh-whale/widget.js 里；它注释里写着那是「桌面端唯一能生效的通道」。
     所以照做 —— 只是个 <script src>，编码问题就没有了。
     ============================================================ */
  ctx.effect(function () {
    if (typeof ctx.on !== 'function') {
      warn('ctx.on 不存在 —— 界面按钮注入不了（工作台本身不受影响，直接开 http://127.0.0.1:'
        + studio.端口 + ' 就行）')
      return function () {}
    }
    log('[界面] 注册注入行 · webserver/index-inject')
    let 触发过 = 0
    /* **纯 ASCII。** 改这一行的时候注意别把中文写进去。 */
    const 引导 = '(function(){if(typeof URL==="function"&&typeof URL.canParse!=="function"){URL.canParse=function(u,b){try{new URL(u,b);return true}catch(e){return false}}}var n=0;function go(){try{'
      + 'var d=document.body||document.head||document.documentElement;'
      + 'if(!d){if(n++<40)setTimeout(go,250);return}'
      /* **官方客户端插件已经在挂按钮了，我就不掺和**（免得出现两个按钮）。
         它在挂上时置 window.__cardStudioClientPlugin = true。 */
      + 'if(window.__cardStudioClientPlugin)return;'
      /* **再看一眼启动图：官方入口在不在图里。**
         光看上面那个标志位是不够的 —— 它是**挂载之后**才置的，
         而这段引导脚本跑在 React 挂载之前（实测：脚本跑完约 0.6 秒后才挂上），
         于是两个入口同时出现（用户已经骂过一回「怎么重新做了一个」）。
         window.__DSH_BOOT__ 是随页面 <head> 注入的启动图，这会儿一定读得到，
         而且里面写着我们这一行的 id —— 在的话它稍后必然挂上，现在就别注入。
         老本体没有这张图（读不到）→ 照旧注入，这是它的唯一入口。纯 ASCII。 */
      + 'try{var g=window.__DSH_BOOT__;if(g&&g.entries){for(var i=0;i<g.entries.length;i++){'
      + 'var e=g.entries[i];if(e&&e.id==="eleckoi-card-runtime")return}}}catch(e){}'
      + 'if(document.getElementById("dsh-card-studio-btn"))return;'
      + 'var s=document.createElement("script");s.src="/dsh-card-studio/button.js";'
      + 's.onerror=function(){console.log("[card-studio] button.js failed")};'
      + 'd.appendChild(s)}catch(e){}}if(document.readyState==="loading"){'
      + 'document.addEventListener("DOMContentLoaded",go)}else{go()}})()'
    if (/[^\x00-\x7F]/.test(引导)) warn('[界面] 注入行里有非 ASCII —— 这里只能放 ASCII')
    const 行 = { kind: 'script', placement: 'body', text: 引导 }
  /* ============================================================
     **默认不再注入那个 🃏 按钮**（2026-10-16 用户问：「那个手机一样的按钮是你做的吗？
     怎么重新做了一个」）
     ------------------------------------------------------------
     现在是**两个入口同时存在** ✗：
       ① 官方客户端插件槽位 sidebar.footer.action（lib/client.js）—— 侧栏里那个图标 ✓
       ② 这段注入 webserver/index-inject + button.js —— 🃏 做卡（起不来）那行字
     0.2.12 已经支持 ① 了，所以 ② 是多余的 —— 两个按钮点起来还不一样（②失败时只落回主页 ✗）。
     想改回注入（老的、不支持客户端插件的本体）：配置里写 "注入按钮": true。
     ============================================================ */
  /* ============================================================
     **这一行注入是无条件挂的**（恢复成 plugin-selftest 钉住的样子）
     ------------------------------------------------------------
     这里曾经写成  if (设.注入按钮 === true) {}  —— 空壳，而 设 从来没定义过：
     每次执行到这儿抛 ReferenceError，effect 断在半路，下面的 ctx.on 根本没注册
     （plugin-selftest「0.2.9 那样：钩子没了，工作台和界面入口照样活」就是被它绊倒的）。

     而「默认不注入、免得两个入口」那个念头其实不必要：
       · 注入的引导脚本第一句就是 if(window.__cardStudioClientPlugin)return;
         —— 官方客户端插件（lib/client.js）挂上后老按钮自己退让，不会出现两个入口；
       · 老的、不支持客户端插件的本体上，这条注入正是**唯一**的入口。
     所以照旧无条件挂：老按钮出不出现，交给浏览器侧那句判断。
     ============================================================ */
  const off = ctx.on('webserver/index-inject', function (table) {
    触发过++
    try {
      if (!Array.isArray(table)) return
      for (const r of table) {
        if (r && typeof r.text === 'string' && r.text.indexOf('/dsh-card-studio/button.js') >= 0) return
      }
      table.push(行)
      log('[界面] 注入成功（第 ' + 触发过 + ' 次触发，表里现在 ' + table.length + ' 行）')
    } catch (e) { warn('[界面] 注入出错：' + (e && e.message)) }
  })
  return function () { if (typeof off === 'function') { try { off() } catch (e) {} } }
  })

  ctx.effect(function () {
    if (!启用游玩期旧钩子) {
      return function () {}
    }
    if (!有钩子) {
      /* T-21a：这里不再是「这一半停了」。0.3.5 的真实回调已换成
         session/event + system-prompt/assemble（见上面的 投影本轮 / 记本轮账）。 */
      log('[卡运行] 宿主没有旧式 lifecycle.register —— 已改用 session/event + system-prompt/assemble 逐轮回调（分档 / 常驻 EJS / 记账）。')
      return function () {}
    }
    return lifecycle.register({
      id: 'eleckoi-card-runtime',

      prepare: async function (input) {
        const cfg = readConfig()
        const cc = (input && input.runtime && input.runtime.conversationContext) || {}
        const proj = resolveProject(cfg, cc.characterName || '')
        if (!proj) {
          /* strict 模式下没配到的角色会**什么都不做** —— 静默失败最难查，
             所以点一次名。（每个角色只提醒一次） */
          noteOnce('unmapped', cc.characterName || '(没名字)',
            '角色「' + (cc.characterName || '(没名字)') + '」没匹配上任何工程，插件这轮什么都不做。'
            + '要么把它加进 eleckoi-card-runtime.json 的 byCharacter，要么去掉 strict。')
          return
        }
        /* 按工程名认出来的要说一声 —— 作者没配过 byCharacter，
           他得知道插件是怎么找到这张卡的。 */
        if (proj.按名) noteOnce('byname:' + proj.按名,
          '按工程名认出了这张卡：「' + proj.按名 + '」（没配 byCharacter，名字正好对上）')
        const card = readRuntimeCard(proj.cardFile)
        if (!card || !Array.isArray(card.entries) || !card.entries.length) return

        const conv = input.conversationId
        const jr = loadJournal(conv)
        /* 归属认 **cardFile**，不是 root ——
           同一个工作室下可以有好几张卡，光看根目录分不出来。
           （以前记的是 root，切卡时记忆不重置，会把上一张卡的 S 表带过来。） */
        if (jr.card !== proj.cardFile) { jr.card = proj.cardFile; jr.S = {}; jr.history = []; jr.vars = {} }

        const vc = input.runtime && input.runtime.variableContext
        if (vc && vc.stateJson) { try { jr.vars = JSON.parse(vc.stateJson) || {} } catch (e) {} }

        /* 这个 await 必须放在 applyParams **之前** ——
           E.CONFIG 是插件级的共享变量，applyParams 之后要一路同步到 simulateCore，
           中间一旦 await，两个对话就会互相踩参数。
           （结构测试「applyParams 到 simulateCore 之间不许有 await」就是拦这个的，
             它已经抓到过我一次。） */
        const aiText = await recentAssistantText(input.runtimeSessionId, 2)

        E.MEDIA.tagger = makeMediaTagger(proj)

        applyParams(card.params)

        const text = String(input.text || '')
        const ctxObj = buildCtx(card, input, jr)
        const rows = E.simulateCore(card.entries, text, 'narrator', ctxObj, jr.S, { aiText: aiText })
        const lib = E.projectLibraryCore(rows, {
          openings: card.openings,
          gate: function (e) { return gatePass(card, e, jr.vars) }
        })

        /* ============================================================
           **抢在 ElecKoi 之前，把「常驻的 EJS」算成纯文本。**
           ------------------------------------------------------------
           不这么做的话，常驻的 EJS 会被原样拼进提示词 ——
           模型看到的是一堆 <% %> 原文（reason 见上面那个函数的说明）。

           这一步必须在写进 baseline.projected 之前（下面就用 lib），
           而且它只改我管的那部分，别人放进来的条目不动。
           ============================================================ */
        try {
          const 算了几条 = await 渲染常驻的EJS(lib, card, jr, input.text)
          if (算了几条) log('常驻的 EJS 算好了 ' + 算了几条 + ' 条')
        } catch (err) {
          /* 整块失败也不能拖垮这一轮 —— 顶多退回「原文交给模型」 */
          warn('常驻的 EJS 那一步整体失败：' + ((err && err.message) || err))
        }

        pending.set(conv, { proj: proj, card: card, rows: rows, journal: jr, turn: input.turn, text: text })

        const baseline = input.runtime && input.runtime.settingLibraryBaseline
        if (!baseline || !baseline.projected) {
          warn('这一轮没有 settingLibraryBaseline，只算了档位没写出去')
          return
        }
        const prevById = {}
        ;((baseline.projected && baseline.projected.entries) || []).forEach(function (e) { prevById[e.id] = e })

        /* 只换我管的那部分。没有 source_short 的是别人放进来的，原样留着。 */
        const mine = lib.entries.map(function (x) { return toElecEntry(x, 0, prevById[x.id]) })
        const mineIds = new Set(mine.map(function (e) { return e.id }))
        const foreign = (((baseline.source || baseline.projected || {}).entries) || [])
          .filter(function (e) { return !e.source_short && !mineIds.has(e.id) })
        baseline.projected.entries = mine.concat(foreign.map(fillDefaults))
        if (card.card && card.card.name) baseline.projected.name = card.card.name
        baseline.projected.entries.forEach(function (e, i) {
          e.order = i + 1; e.viewOrder = i + 1; e.groupViewOrder = i + 1; e.treeViewOrder = i + 1
        })

        /* 字段是 r.hit，不是 hitWord —— 我写错过一次，日志里永远是「命中 0 条」，
           而 S 却在涨。**日志撒谎比没有日志更糟。** 加了测试钉住这个字段名。 */
        const hitRows = rows.filter(function (r) { return r && r.hit && !r.hit.blocked })
        const hitByAI = hitRows.filter(function (r) { return r.hit.fromAI }).length
        /* 写完自检 —— 我写进去的，和 ElecKoi 拿到的，是不是同一个东西？
           ------------------------------------------------------------
           插件改的是 baseline.projected.entries。ElecKoi 请求时读的是
           session-bridges/<id>/eleckoi-conversation-context.json 里的
           conversationContext.settingLibrary.entries。
           这两个到底通不通，一直没直接验过 —— 这行日志就是为了验它。 */
        const ccSL = (cc && cc.settingLibrary) || null
        const written = baseline.projected.entries
        /* **数「有几条 always」**，别拿第一条代表全部 ——
           上次我 log 了 written[0]，那是开场白条目，什么都证明不了。
           我的投影应该给 10 条 always；卡导入的那份只有 2 条。 */
        const alwaysN = written.filter(function (x) { return x.triggerMode === 'always' }).length
        const i2w = written.filter(function (x) { return x.title === '白鲸礁灯塔' })[0]
        const i2r = ccSL ? (ccSL.entries || []).filter(function (x) { return x.title === '白鲸礁灯塔' })[0] : null
        /* **「没找到那条」要说出来。**
           原来直接 JSON.stringify(i2w && i2w.triggerMode) —— 条目不在时
           打印的是 `undefined`，和「字段真的是 undefined」分不清。
           我自己就被这行带偏过一次（以为写出了个空字段）。
           它上面那句注释写着「日志撒谎比没有日志更糟」，那就别让它撒。 */
        var 说 = function (e) {
          if (!e) return '（没有这一条）'
          return JSON.stringify(e.triggerMode === undefined ? null : e.triggerMode)
        }
        log('写完自检：projected ' + written.length + ' 条，其中 always ' + alwaysN + ' 条'
          + ' · 我写的「白鲸礁灯塔」triggerMode=' + 说(i2w)
          + ' · 设置库里的同一条 triggerMode=' + 说(i2r)
          + ' · 两者是同一个对象吗=' + (i2w === i2r))

        const hitCount = hitRows.length - hitByAI
        log('第 ' + input.turn + ' 轮：' + lib.entries.length + ' 条进设定库'
          + '（常驻 ' + lib.stats.always + ' / 关键词 ' + lib.stats.keyword
          + ' / 索引 ' + lib.stats.index + ' / 不出场 ' + lib.stats.dormant
          + (lib.stats.restricted ? ' / 受限 ' + lib.stats.restricted : '')
          + (lib.stats.gated ? ' / 条件不过 ' + lib.stats.gated : '') + '）'
          + (aiText ? '（AI 说了 ' + aiText.length + ' 字）' : '（AI 没说话）')
          + '  命中 ' + hitCount + ' 条' + (hitByAI ? '（另有 ' + hitByAI + ' 条是 AI 提的）' : '')
          + '  玩家说：' + JSON.stringify(text.slice(0, 40)))
      },

      afterSave: async function (input) {
        const p = pending.get(input.conversationId)
        if (!p) return
        pending.delete(input.conversationId)
        const jr = p.journal
        const turn = input.turn || p.turn || 1
        const next = Object.assign({}, jr.S)
        p.rows.forEach(function (r) {
          /* 每条都写当前轮 —— 每轮恰好一步衰减 */
          /* 按 id 写，不按 short —— short 会被复用，见引擎里的 runtimeKey */
          next[r.e.id || r.e.short] = { S: Math.max(0, Math.min(1, r.S)), tLast: turn, tauLast: turn }
        })
        jr.S = next
        jr.history = (jr.history || []).concat([{ turn: turn, S: JSON.parse(JSON.stringify(next)) }])
        saveJournal(input.conversationId, jr)
      },

      prepareRestore: function (input) {
        const conv = input.conversationId
        const from = input.fromTurn
        const file = stateFile(conv)
        let snapshot = null
        try { snapshot = fs.readFileSync(file, 'utf8') } catch (e) {}

        return {
          apply: function () {
            const jr = loadJournal(conv)
            const keep = (jr.history || []).filter(function (h) { return (h.turn || 0) <= from })
            const last = keep[keep.length - 1]
            jr.history = keep
            jr.S = last ? JSON.parse(JSON.stringify(last.S)) : {}
            saveJournal(conv, jr)
            log('回退到第 ' + from + ' 轮之前，S 表恢复到 ' + Object.keys(jr.S).length + ' 条')
          },
          rollback: function () {
            try {
              if (snapshot === null) { try { fs.unlinkSync(file) } catch (e) {} }
              else fs.writeFileSync(file, snapshot, 'utf8')
            } catch (err) { warn('回退失败：' + err.message) }
          }
        }
      }
    })
  })
}

/* 给测试用 */
export const __internals = {
  registerProgramVariableGuard,
  evalCond: evalCond, toElecEntry: toElecEntry, fillDefaults: fillDefaults,
  resolveProject: resolveProject, readRuntimeCard: readRuntimeCard,
  resolveStageProject: resolveStageProject,
  loadJournal: loadJournal, saveJournal: saveJournal, applyParams: applyParams,
  gatePass: gatePass, buildCtx: buildCtx, recentAssistantText: recentAssistantText, stateFileFor: stateFile,
  setSessionQuery: function (q) { sessionQuery = q }, E: E, PRISTINE_CONFIG: PRISTINE_CONFIG,
  /* 给测试用 —— 「常驻的 EJS 由插件每轮渲成纯文本」这件事必须能被真跑一遍。
     它出过一次「字段名写错、整段是死代码」的事故（见那个函数里的说明），
     而当时的测试只查源码里有没有那几行字，查不出「根本没跑」。 */
  渲染常驻的EJS: 渲染常驻的EJS, 取正文或变量: 取正文或变量,
  渲染关系阶段文本: 渲染关系阶段文本, 是关系阶段注入条目: 是关系阶段注入条目,
  阶段条件通过: 阶段条件通过, 阶段条目可注入: 阶段条目可注入,
  解析关系阶段范围: resolveRelationStageScope, 筛选关系阶段条目: filterRelationStageEntries,
  读关系阶段图: readStageGraph, 关系阶段范围: relationStageScopeOf,
  作者默认变量: 作者默认变量, 阶段段名: 阶段段名,
  /* T-21a：新逐轮回调的核心判据 —— 同一轮重试按「轮前历史」重算，
     以及「只换本轮请求副本、不碰持久库」的 foreign 判定。 */
  账本在轮前: 账本在轮前, 账本清理: 账本清理, 分析会话面: 分析会话面,
  读可见会话: 读可见会话, 投影设定库副本: 投影设定库副本,
  规范段落序号: 规范段落序号, 造提示词段: 造提示词段, 判定是创作工作室: 判定是创作工作室,
  深拷: 深拷
}
