/* 原生卡.mjs —— 把工作室导出的卡**一键原生化**
   ------------------------------------------------------------------
   用户：「怎么还需要自己动手改来改去，太麻烦了，给我弄成可以在制卡插件的网页端直接设置好的」

   这个工具就是那一步的落地：拿工作室导出的卡（或任何旧卡），把四样东西一次写对 ——
     ① 变量容器    → 原生 versions[]（initial_state + schema_code + objects + variables，snake_case）
     ② 开场白      → 纯文字（开场白字段只按文字渲染，放 HTML 会原样显示成源码）
     ③ 前端表单    → 消息型原生页 + **标记触发**（AI 第一轮吐 <ElecKoiSetup/>，正则把它换成表单，只出现一次）
     ④ 状态栏      → ejs_display_templates 里的显示模板（纯 HTML+JS，不用 EJS —— 有些版本 <%%> 会报 E is not defined）
   顺手：老的 200KB 兼容正则停用。

   用法：
     node 原生卡.mjs <卡.json> [--写出 新卡.json] [--表单页 路径] [--状态栏页 路径]
   不带 --写出 只体检不写盘；资产默认取 原生资产/表单页.html 与 原生资产/状态栏.html
*/
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { 补Galgame图变量声明 } from './tools/Galgame玩家身份.mjs'
import { 写入玩家角色说明库 } from './lib-player-profile.mjs'

const 根 = dirname(fileURLToPath(import.meta.url))
const 参 = process.argv.slice(2)
const 入 = 参[0]
if (!入) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 18).join('\n')); process.exit(0) }
const 取值 = (名, 默认) => { const i = 参.indexOf(名); return i > 0 && 参[i + 1] ? 参[i + 1] : 默认 }
const 原生资产 = 名 => {
  const 独立路径 = join(根, '原生资产', 名)
  return existsSync(独立路径) ? 独立路径 : join(根, 'prototype', '原生资产', 名)
}
const 表单页路 = 取值('--表单页', 原生资产('表单页.html'))
const 状态栏路 = 取值('--状态栏页', 原生资产('状态栏.html'))
const 出位 = 参.indexOf('--写出')
const 出 = 出位 > 0 ? 参[出位 + 1] : ''

const 卡 = JSON.parse(readFileSync(入, 'utf8'))
const 表单页 = existsSync(表单页路) ? readFileSync(表单页路, 'utf8').trim() : ''
const 状态栏页 = existsSync(状态栏路) ? readFileSync(状态栏路, 'utf8').trim() : ''
/* 卡名兜底：工作室导出的卡如果没写 character.name，ElecKoi 里会显示「未命名」。
   用输入文件名（去掉 .json）当卡名，除非卡里已经有名字。 */
/* ★ 版本戳：每次导出落到新角色（同角色再导入不覆盖旧库，见 README 第七节）。
   传 --不戳 就不加，方便反复调同一张卡。 */
if (!参.includes('--不戳')) {
  const d = new Date()
  const 戳 = String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0')
  const 原名 = String((卡.character || {}).name || '').replace(/ · 原生\d{4}-\d{4}$/, '').trim()
  卡.character = 卡.character || {}
  卡.character.name = (原名 || String(入).split(/[\\/]/).pop().replace(/\.json$/i, '')) + ' · 原生' + 戳
}
if (!String((卡.character || {}).name || '').trim()) {
  卡.character = 卡.character || {}
  卡.character.name = String(入).split(/[\\/]/).pop().replace(/\.json$/i, '').slice(0, 40) || '未命名卡'
}

const 报 = []

/* ---------- ① 变量容器 ---------- */
let 变量们 = [], 初态 = {}, 变量名 = []
try {
  const 旧 = typeof 卡.variable_config === 'string' ? JSON.parse(卡.variable_config) : (卡.variable_config || {})
  const 第一版 = (旧.versions || []).find(项 => 项.id === 旧.active_version_id) || (旧.versions || [])[0]
  if (卡.version === 3 && 第一版 && 旧.active_version_id) {
    卡.variable_config = JSON.stringify(旧)
    报.push('① 保留原生变量版本及作者开场绑定')
  } else {
    变量们 = 第一版 ? (第一版.variables || []) : (旧.variables || [])
    初态 = (第一版 ? 第一版.initial_state : 旧.initial_state) || {}
    /* ★ 关键一步：**压平**。
       工作室导出的变量是嵌套的（对象「角色」→ 变量「姓名」），路径是 角色.姓名；
       而原生前端页写的是扁平名（{姓名, 性格, …}）。不压平的话两边对不上：
       页面写进去的是新开的一个"角色"对象，宏读 姓名 永远是默认值 —— 这就是我们踩过的那个坑。
       压平后：初始状态 = {姓名, 性格, …}，object_id 全空。 */
    const 压平 = (o, 出) => {
      for (const k of Object.keys(o || {})) {
        const v = o[k]
        if (v && typeof v === 'object' && !Array.isArray(v)) 压平(v, 出)
        else 出[k] = v
      }
      return 出
    }
    const 扁平初态 = 压平(初态, {})
    const 叶子名 = Object.keys(扁平初态)
    if (叶子名.length) {
      初态 = 扁平初态
      变量们 = 变量们.map((v) => ({ ...v, object_id: '', title: v.title || v.name })).filter((v) => 叶子名.indexOf(v.title) >= 0)
      if (!变量们.length) 变量们 = 叶子名.map((k) => ({ id: 'v-' + k, title: k, type: typeof 扁平初态[k] === 'number' ? 'number' : 'string', default_value: String(扁平初态[k]) }))
    }
    变量名 = Object.keys(初态)
    if (!变量名.length) 变量名 = 变量们.map((v) => v.title || v.name).filter(Boolean)
    /* 统一成原生 snake_case 形状 */
    const 正 = 变量们.map((v, i) => ({
      id: v.id || ('v' + (i + 1)),
      title: v.title || v.name || ('变量' + (i + 1)),
      object_id: v.object_id !== undefined ? v.object_id : (v.objectId || ''),
      enabled: v.enabled !== false,
      type: v.type || 'string',
      default_value: String(v.default_value !== undefined ? v.default_value : (v.defaultValue !== undefined ? v.defaultValue : '')),
      description: v.description || '',
      update_rule: v.update_rule || v.updateRule || '',
      read_mode: v.read_mode || v.readMode || 'required',
      order: v.order || i + 1,
      tree_view_order: v.tree_view_order || v.treeViewOrder || i + 1,
    }))
    const 有没有schema = !!(第一版 && 第一版.schema_code)
    const schema = 有没有schema ? 第一版.schema_code
      : ('z.looseObject({ ' + 正.map((v) => {
        const 键 = /^[A-Za-z_$][\w$]*$/.test(v.title) ? v.title : JSON.stringify(v.title)
        const 型 = v.type === 'number' ? 'z.number()' : v.type === 'boolean' ? 'z.boolean()' : 'z.string()'
        return 键 + ': ' + 型
      }).join(', ') + ' })')
    卡.variable_config = JSON.stringify({
      format: 'eleckoi.variable-config', version: 1,
      name: (旧.name || 卡.character?.name || '卡') + '变量',
      active_version_id: 'native-v1',
      versions: [{ id: 'native-v1', name: '开局', initial_state: 初态, schema_code: schema, objects: 旧.objects || [], variables: 正 }],
    })
    报.push('① 变量容器 → 原生 versions[]：' + 正.length + ' 个变量（' + 变量名.join('/') + '）')
  }
} catch (e) { 报.push('① ✗ 变量容器没改成：' + e.message) }

/* ---------- ② 开场白纯文字 ---------- */
const 提示 = '（直接回一句「开始」，我把创建角色的表单给你。）'
const 去壳 = (s) => String(s == null ? '' : s).replace(/<\s*(!doctype|html|body|script|style)[^>]*>/gi, '').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim()
let 开场文字 = 去壳(卡.character?.first_mes)
if (!开场文字 || 开场文字.length < 8) 开场文字 = '雨下了三天，青石镇的石板路泛着光。\n\n你站在镇口的旧茶棚下，肩上还带着赶路的风尘。'
if (开场文字.indexOf('开始') < 0) 开场文字 += '\n\n' + 提示
卡.character = 卡.character || {}
卡.character.first_mes = 开场文字
报.push('② 开场白 → 纯文字（' + 开场文字.length + ' 字，末尾带「回一句开始」的提示）')

/* ---------- ③ 前端：标记触发 + 表单页 ---------- */
if (表单页) {
  卡.regex_rules = 卡.regex_rules || []
  let 找 = 卡.regex_rules.find((r) => /创建你的角色|表单|setup/i.test(String(r.name || '')))
  if (!找) { 找 = { id: 'native-setup', name: '应用页 · 创建你的角色', order: 900 }; 卡.regex_rules.push(找) }
  找.pattern = '/<ElecKoiSetup\\/>/'
  找.replacement = 表单页
  找.targets = ['AiOutput']
  找.enabled = true
  找.display_only = true
  找.prompt_only = false
  /* 其它老重前端规则停用（它们带 200KB 兼容层） */
  let 停 = 0
  for (const r of 卡.regex_rules) {
    if (r === 找) continue
    const 换 = String(r.replacement || '')
    if (换.length > 40000 || /atob\(|tavern-shim/.test(换)) { r.enabled = false; 停++ }
  }
  报.push('③ 前端 → 标记触发 /<ElecKoiSetup\\/>/ + 表单页 ' + Math.round(表单页.length / 1024) + ' KB（停用老重前端规则 ' + 停 + ' 条）')
} else 报.push('③ 跳过：没找到 原生资产/表单页.html')

/* ---------- ③b 格式规定里写"第一轮吐标记" ---------- */
const 规矩 = ['', '【创建角色的表单】', '**第一轮回复的最开头，必须原样输出一行：<ElecKoiSetup/>**（尖括号、大写 S、斜杠都要一模一样），然后照常写正文。', '**只有第一轮**要输出；之后的回复不要再输出这个标记。'].join('\n')
try {
  const 库 = typeof 卡.setting_library === 'string' ? JSON.parse(卡.setting_library) : 卡.setting_library
  let 改 = 0
  for (const v of (库.versions || [])) for (const e of (v.entries || [])) {
    if (e.kind === 'opening') {
      if (e.content) e.content = 去壳(e.content) + (String(e.content).indexOf('开始') >= 0 ? '' : '\n\n' + 提示)
      for (const m of (e.opening_messages || [])) if (m.content) m.content = 去壳(m.content) + '\n\n' + 提示
      continue
    }
    if (e.content && String(e.content).indexOf('ElecKoiSetup') < 0) { e.content = String(e.content) + 规矩; 改++ }
  }
  卡.setting_library = typeof 卡.setting_library === 'string' ? JSON.stringify(库) : 库
  报.push('③b 格式规定 → 补了「第一轮吐标记」的规矩（' + 改 + ' 条）')
} catch (e) { 报.push('③b ✗ ' + e.message) }

/* ---------- ④ 状态栏显示模板 ---------- */
if (状态栏页) {
  if (/<%/.test(状态栏页)) 报.push('④ ⚠ 状态栏页里有 <%%>，某些版本会报 E is not defined —— 建议不带 EJS')
  卡.ejs_display_templates = { enabled: true, templates: [{ id: 'native-statusbar', name: '状态栏 · 气血心情所在地', enabled: true, position: 'after', pattern: '', flags: '', source: 状态栏页 }] }
  报.push('④ 状态栏 → EJS 显示模板（position=after，' + Math.round(状态栏页.length / 1024) + ' KB，纯 HTML+JS）')
} else 报.push('④ 跳过：没找到 原生资产/状态栏.html')

/* ---------- ⑤ 去依赖：别人的 ElecKoi 不装我们的插件也要一样跑 ---------- */
/* 用户原话：「这样制作出来的卡，不能依赖我们这个插件才能运行，其他没有插件的也要能一样」
   清两样：带兼容层的老规则、点名插件工具的设定。整卡再兜底扫一遍。 */
{
  const 前 = (卡.regex_rules || []).length
  卡.regex_rules = (卡.regex_rules || []).filter(function (r) {
    const 换 = String(r.replacement || '')
    return !(/eleckoi-tavern-shim|atob\(\s*"/.test(换) || (r.enabled === false && 换.length > 40000))
  })
  const 删 = 前 - 卡.regex_rules.length
  let 串 = JSON.stringify(卡)
  let 换过 = 0
  const 该换 = [['eleckoi_apply_variable_patch', '变量工具'], ['eleckoi-tavern-shim', ''], ['eleckoi_tavern_shim', ''], ['eleckoi-card-runtime', '']]
  for (const [旧串, 新串] of 该换) {
    const n = 串.split(旧串).length - 1
    if (n > 0) { 串 = 串.split(旧串).join(新串); 换过 += n }
  }
  if (换过) { const 新卡 = JSON.parse(串); for (const k of Object.keys(卡)) delete 卡[k]; Object.assign(卡, 新卡) }
  报.push('⑤ 去依赖：删规则 ' + 删 + ' 条，清插件字样 ' + 换过 + ' 处')
}

/* ---------- ⑥ 通用开局资料与宿主提示 ---------- */
if (表单页) {
  const 当前配置 = JSON.parse(卡.variable_config || '{}')
  const 当前版 = 当前配置.versions?.find(项 => 项.id === 当前配置.active_version_id)
  if (!当前版) throw new Error('不能为原生表单生成开局资料：缺少活动变量版本')
  Object.assign(当前配置, {
    variables: 当前版.variables, initial_state: 当前版.initial_state, schema_code: 当前版.schema_code
  })
  const 字段 = [
    ['studio-player-name', '姓名', '玩家在开局填写的姓名。'],
    ['studio-player-trait', '性格', '玩家在开局填写的性格。'],
    ['studio-player-profile', '玩家角色说明', '玩家在当前会话填写的可选说明。'],
    ['studio-player-profile-confirmed', '玩家角色说明已确认', '玩家已完成角色说明确认，留空也算确认。']
  ]
  const 原开场 = typeof 卡.character_openings === 'string' ? JSON.parse(卡.character_openings) : 卡.character_openings
  const 绑定开场 = (原开场?.openingMessages || []).map(项 => ({
    variableVersionId: 当前配置.versions.some(版 => 版.id === 项.variableVersionId) ? 项.variableVersionId : 当前版.id
  }))
  补Galgame图变量声明(当前配置, 绑定开场, 字段.map(([id, 名, 说明]) => ({ id, 名, 说明, 类型: 'string', 初值: '' })))
  卡.variable_config = JSON.stringify(当前配置)
  const 库 = typeof 卡.setting_library === 'string' ? JSON.parse(卡.setting_library) : (卡.setting_library || {})
  if (!Array.isArray(库.versions) || !库.versions.length) {
    库.format = 'eleckoi.setting-library-snapshot'
    库.version = 1
    库.active_version_id = 'native-v1'
    库.versions = [{ id: 'native-v1', name: '开局', entries: Array.isArray(库.entries) ? 库.entries : [],
      groups: Array.isArray(库.groups) ? 库.groups : [], prompt_positions: [], list_all_expanded: true, expanded_group_ids: [] }]
  }
  卡.setting_library = JSON.stringify(库)
  写入玩家角色说明库(卡, ({ id, title, body }, order) => ({
    id, title, content: body, kind: 'normal', group_id: '', enabled: true, content_mode: 'plain_text',
    dynamic_mode: 'standard', prompt_position_id: '', opening_messages: [], default_opening_message_id: '',
    order, view_order: order, group_view_order: order, tree_view_order: order
  }))
  if (!卡.frontends?.selectedProjectId) {
    const 挂表单 = 文 => String(文 || '').includes('<ElecKoiSetup/>') ? 文 : String(文 || '') + '\n<ElecKoiSetup/>'
    const 开场 = 原开场
    for (const 项 of 开场?.openingMessages || []) 项.content = 挂表单(项.content)
    if (开场) 卡.character_openings = typeof 卡.character_openings === 'string' ? JSON.stringify(开场) : 开场
    const 默认 = 开场?.openingMessages?.find(项 => 项.id === 开场.defaultOpeningMessageId)
    卡.character.opening = 默认?.content || 挂表单(卡.character.opening || 卡.character.first_mes)
    卡.character.first_mes = 卡.character.opening
    if (开场) 卡.version = 3
    if (开场 || 卡.frontends) 卡.frontends = { ...卡.frontends, projects: 卡.frontends?.projects || [], selectedProjectId: null, messageRendererEnabled: true }
  }
  报.push('⑥ 开局姓名、性格和可选角色说明 → 本局变量与一份常驻投影')
}

/* ---------- 自查：指纹必须全清 ---------- */
{
  const 深 = JSON.stringify(卡)
  const 脏 = [/eleckoi-tavern-shim/, /atob\(\s*"/, /eleckoi_apply_variable_patch/, /getVariables\(|setVariables\(|triggerSlash/, /eleckoi-card-runtime/]
  const 还有 = 脏.filter(function (r) { return r.test(深) }).length
  报.push(还有 === 0 ? '✓ 指纹全清（不依赖我们的插件）' : '★ 还有 ' + 还有 + ' 处插件痕迹')
  报.push('  保留的是 ElecKoi 自带的：ElecKoiReady=' + /window\.ElecKoiReady/.test(深) + '  author-api=' + /eleckoi-author-api/.test(深))
}

/* ---------- 写盘 ---------- */
if (出) { writeFileSync(出, JSON.stringify(卡, null, 2), 'utf8'); 报.push('写出：' + resolve(出)) }
报.push('（不带 --写出 就只是看看，不写盘）')
console.log(报.join('\n'))
