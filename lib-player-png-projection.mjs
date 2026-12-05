import { createHash } from 'node:crypto'
import './prototype/人物设定.js'
import { 无损清洗查阅提示 } from './lib-token-budget.mjs'

const 工程附档 = new Set(['studio-storymap.json', 'assets/studio-storymap.json', 'studio-entry-attachments.json',
  '导入说明.md', 'import-guide.md'])
const 旧模板示例 = new Set(['assets/audio/amb_rain.wav', 'assets/audio/bgm_rain.wav', 'assets/audio/bgm_theme.wav',
  'assets/chars/阿棠_平静.png', 'assets/chars/阿棠_微笑.png', 'assets/chars/阿棠_难过.png',
  'assets/scene/茶棚.jpg', 'assets/scene/青石镇.jpg'])

function 改JSON(值, 改) {
  if (typeof 值 !== 'string') return 值 && typeof 值 === 'object' ? 改(值) : 值
  let 文档
  try { 文档 = JSON.parse(值) } catch (_) { return 值 }
  return JSON.stringify(改(文档))
}

function 前端正文(文件) {
  if (typeof 文件.content !== 'string') return ''
  return 文件.encoding === 'base64' ? Buffer.from(文件.content, 'base64').toString('utf8') : 文件.content
}

function 改前端JSON(文件, 改) {
  const 原 = 前端正文(文件)
  const 文 = 改JSON(原, 改)
  return 文 === 原 ? 文件 : { ...文件, content: 文件.encoding === 'base64' ? Buffer.from(文).toString('base64') : 文 }
}

function 受管邀约状态映射(图) {
  const 键 = new Map(), 旧摘要 = { ...图?.旧事件状态键 }
  const 变量 = new Set((图?.变量 || []).map(项 => 项.名))
  for (const 节点 of 图?.节点 || []) {
    const id = 节点.id, 旧名 = 节点.状态变量, 号 = 图.事件信号编号表?.[id]
    if (图.事件信号定义?.[id]?.受管邀请 !== true || !Object.hasOwn(图.表白?.项 || {}, id) ||
        !Number.isSafeInteger(号) || 号 < 1 || typeof 旧名 !== 'string' || !/^事件_.+_状态$/u.test(旧名)) continue
    const 新名 = '事件编号_' + 号 + '_状态'
    const 摘要 = createHash('sha256').update(旧名).digest('hex')
    if (!变量.has(旧名) || 变量.has(新名) || 键.has(旧名) || Object.values(旧摘要).includes(新名) ||
        图.节点.some(其他 => 其他 !== 节点 && 其他.状态变量 === 旧名)) {
      throw new Error('受管邀约的状态声明无法唯一绑定事件编号 ' + 号)
    }
    键.set(旧名, 新名)
    旧摘要[摘要] = 新名
  }
  return { 键, 旧摘要 }
}

function 重排邀约状态键(值, 映射) {
  if (Array.isArray(值)) return 值.map(项 => 重排邀约状态键(项, 映射))
  if (值 && typeof 值 === 'object') return Object.fromEntries(Object.entries(值).map(([键, 项]) =>
    [映射.get(键) || 键, 重排邀约状态键(项, 映射)]))
  if (typeof 值 !== 'string') return 值
  if (映射.has(值)) return 映射.get(值)
  if (值.startsWith('v-') && 映射.has(值.slice(2))) return 'v-' + 映射.get(值.slice(2))
  if (值.startsWith('/') && 映射.has(值.slice(1))) return '/' + 映射.get(值.slice(1))
  for (const [旧名, 新名] of 映射) {
    // 编译边条件、变量 schema 与 EJS 用引号引用完整变量键。
    if (!值.includes(旧名)) continue
    值 = 值.replaceAll(JSON.stringify(旧名), JSON.stringify(新名))
      .replaceAll(JSON.stringify('/' + 旧名), JSON.stringify('/' + 新名))
    if (!旧名.includes("'")) 值 = 值.replaceAll("'" + 旧名 + "'", "'" + 新名 + "'")
      .replaceAll("'/" + 旧名 + "'", "'/" + 新名 + "'")
  }
  return 值
}

function 投影邀约状态(图) {
  const { 键, 旧摘要 } = 受管邀约状态映射(图)
  if (!键.size) return null
  return { 键, 图: { ...重排邀约状态键(图, 键), 旧事件状态键: 旧摘要 } }
}

function 投影邀约变量配置(配置, 映射) {
  const 新名 = new Set(映射.values())
  for (const 版 of [配置, ...(配置.versions || [])]) {
    const 撞名 = (版.variables || []).find(项 => (!项.object_id && 新名.has(项.title)) ||
      (typeof 项.id === 'string' && 项.id.startsWith('v-') && 新名.has(项.id.slice(2))))
    if (撞名 || Object.keys(版.initial_state || {}).some(名 => 新名.has(名))) {
      throw new Error('受管邀约的事件编号变量与作者变量同名，请先核对变量声明')
    }
  }
  return 重排邀约状态键(配置, 映射)
}

function 运行图(图, 路径) {
  if (!图?.事件信号定义) return 图
  const { 事件按需条目: 旧路径, ...出 } = 图
  return { ...出, ...(路径 ? { 事件按需条目: 路径 } : {}),
    事件信号定义: Object.fromEntries(Object.entries(图.事件信号定义).map(([id, 事件]) => {
      if (!事件 || typeof 事件 !== 'object') return [id, 事件]
      const { 条目ID, 召回关键词, 仅供参考, 查阅提示, ...演出 } = 事件
      return [id, 演出]
    })) }
}

// 与宿主的 virtual-setting-directory 使用同一段名规则。
const 设定路径段 = 值 => String(值 || '').trim().replace(/[\\/:*?"<>|]/g, '_')
  .replace(/[\u0000-\u001f]/g, '').replace(/^[. ]+|[. ]+$/g, '') || '未命名'

function 原生路径(条, 组表) {
  const 层 = [设定路径段(条.title || '未命名设定')]
  let id = 条.group_id
  while (id) {
    const 组 = 组表.get(id)
    if (!组 || 层.length > 组表.size) return ''
    层.unshift(设定路径段(组.name))
    id = 组.parent_id || 组.parentId
  }
  return 层.join('/')
}

function 事件条正文(控制路径, 路径, 号) {
  return `<% try {
var 本轮目录 = await getwi(${JSON.stringify(控制路径)});
var 路 = ${JSON.stringify(路径)};
if (本轮目录.split("\\n").some(行 => 行 === 路 || 行.startsWith(路 + "｜"))) {
var 项 = JSON.parse(getvar("_事件信号运行") || "{}")?.本轮?.项?.find(值 => 值[0] === ${号});
if (项 && 项[1] === 路) {
%><%- 项[2] %><% } } } catch (e) {} %>`
}

function 事件查阅提示(定义, 节点, 条, 图) {
  const 专写 = 无损清洗查阅提示(定义.查阅提示)
  if (专写 && 专写.length <= 84 && !/[<>@｜=≥≤{}]|\b(?:getvar|story_day)\b|旗_|\[\[|数值门槛|作者私档|【(?:经过|结果|秘密)】/.test(专写)) return 专写
  // 缺作者提示时只使用公开目录名和本场地点，不摘抄条件、起因或结局；多地点表白一并列出。
  const 题 = String(条.title || '').replace(/^[①-⑳]\s*/, '').trim()
  const 表白场所 = Array.isArray(图?.表白?.项?.[节点?.id]?.场所)
    ? 图.表白.项[节点.id].场所.map(x => String(x || '').trim()).filter(Boolean)
    : []
  const 地 = 表白场所.length > 1 ? 表白场所.join('或') : String(表白场所[0] || 节点?.场景 || '').trim()
  const 场 = 地 && 地.length <= 28 && !题.includes(地) ? '在' + 地 : ''
  return 场 + '处理「' + 题 + '」相关行动时查阅。'
}

function 玩家事件设定(库, 图) {
  const 版 = 库?.versions?.find(v => v.id === 库.active_version_id)
  if (!图?.事件信号定义 || !Array.isArray(版?.entries)) return null
  const 控制 = 版.entries.find(e => /^studio-story-event-signal(?:-\d+)?$/.test(e.id) &&
    e.enabled === true && e.content_mode === 'ejs' && e.content?.includes('轮.项'))
  if (!控制) return null
  const 组表 = new Map((版.groups || []).map(组 => [组.id, 组]))
  const 入口 = 原生路径(控制, 组表)
  if (!入口 || 版.entries.some(条 => 条 !== 控制 && 条.kind !== 'opening' && 条.title === 入口)) return null
  const 条们 = new Map(版.entries.map(条 => [条.id, 条]))
  const 节点表 = new Map()
  for (const 节 of 图.节点 || []) if (!节点表.has(节.id)) 节点表.set(节.id, 节)
  const 出场 = new Map()
  const 路径 = Object.create(null)
  const 占用 = new Set()
  const 生成邀约 = []
  for (const [节点, 定义] of Object.entries(图.事件信号定义)) {
    const 号 = 图.事件信号编号表?.[节点]
    if (!Number.isSafeInteger(号) || 号 < 1) return null
    const 邀约 = 定义?.受管邀请 === true && Object.hasOwn(图.表白?.项 || {}, 节点)
    let 条 = 条们.get(定义?.条目ID)
    if (邀约 && !定义.条目ID) {
      const id = 'studio-gal-invitation-' + 号
      if (条们.has(id)) return null
      条 = { ...控制, id, title: '当轮关系邀约 · ' + 号, group_id: null }
      生成邀约.push(id)
    }
    if (!条 || 出场.has(条.id)) return null
    const 位置 = 原生路径(条, 组表)
    if (!位置 || 位置 === 入口 || 占用.has(位置)) return null
    占用.add(位置)
    const 查阅 = 事件查阅提示(定义, 节点表.get(节点), 条, 图)
    路径[号] = { 路: 位置, 提示: 查阅 }
    出场.set(条.id, { ...条, enabled: true, content_mode: 'ejs', trigger_mode: 'agent_tool',
      position: 'instructions', agent_read_strategy: 'normal',
      agent_selection_hint: 查阅, content: 事件条正文(入口, 位置, 号) })
  }
  if (!出场.size) return null
  出场.set(控制.id, { ...控制, agent_selection_hint: '本轮有剧情事件时，按返回路径读取与实际动作相符的那一条。' })
  const 提示 = 版.entries.find(条 => /^studio-story-event-signal(?:-\d+)?-hint(?:-\d+)?$/.test(条.id) &&
    条.content_mode === 'plain_text' && 条.content?.startsWith('每次回复前读取「' + 控制.title + '」。'))
  if (提示) {
    出场.set(提示.id, { ...提示, content: 提示.content.replace(/^每次回复前读取「[^」]+」。/,
      '本轮涉及剧情事件时先读「' + 控制.title + '」，再只读与当前行动相符的返回路径。') })
  }
  return { 路径, 版: { ...版, entries: 版.entries.map(条 => 出场.get(条.id) || 条).concat(生成邀约.map(id => 出场.get(id))) } }
}

export function 投影玩家事件设定(设定库, 图) {
  if (!图?.事件信号定义) return null
  let 事件
  const 库 = 改JSON(设定库, 原库 => {
    事件 = 玩家事件设定(原库, 图)
    return 事件 ? { ...原库, versions: 原库.versions.map(版 => 版.id === 事件.版.id ? 事件.版 : 版) } : 原库
  })
  return 事件 ? { 设定库: 库, 路径: 事件.路径 } : null
}

function 玩家前端(项目, 外部引用, 事件路径, 邀约状态) {
  const 文件们 = 项目.files || []
  const 主页面 = 前端正文(文件们.find(f => f.path === 'index.html') || {})
  const 标准Gal菜单 = 主页面.includes('function 取设置菜单页()') && 主页面.includes("取json('assets/卡.json')") &&
    主页面.includes('var p = 卡 && 卡.设置菜单;')
  const 其他读卡 = 文件们.some(f => /\.(?:html?|m?js|ejs)$/i.test(f.path) && f.path !== 'index.html' && 前端正文(f).includes('assets/卡.json')) ||
    (主页面.match(/["']assets\/卡\.json["']/g) || []).length > 1
  const 路是附档 = 路 => 工程附档.has(路) || 旧模板示例.has(路)
  const 收录 = 文件们.map(件 => {
    if (标准Gal菜单 && !其他读卡 && 件.path === 'assets/卡.json') return 改前端JSON(件, 卡 => 卡.设置菜单 ? { 设置菜单: 卡.设置菜单 } : {})
    if (标准Gal菜单 && 件.path === 'assets/graph.json') return 改前端JSON(件, 图 => 运行图(邀约状态?.图 || 图, 事件路径))
    return 件
  })
  const 运行文件 = 收录.filter(件 => !路是附档(件.path))
  const 候选 = 收录.filter(件 => 路是附档(件.path))
  const 是文本 = 件 => /\.(?:html?|m?js|css|json|ejs|md)$/i.test(件.path)
  let 引用 = [外部引用, ...运行文件.filter(是文本).map(前端正文)].join('\n')
  // 自定义前端如明确引用旧文件，则继续随玩家包携带这项运行依赖。
  let 新增
  do {
    新增 = false
    for (const 件 of 候选) {
      if (运行文件.includes(件) || !引用.includes(件.path.replace(/^assets\//, ''))) continue
      运行文件.push(件)
      if (是文本(件)) 引用 += '\n' + 前端正文(件)
      新增 = true
    }
  } while (新增)
  return { 项目: { ...项目, files: 收录.filter(件 => 运行文件.includes(件)) }, 引用 }
}

function 玩家设定(库, 运行引用) {
  return { ...库, versions: (库.versions || []).map(版 => {
    if (!Array.isArray(版.entries)) return 版
    const 在用正文 = 版.entries.filter(条 => 条.enabled !== false).map(条 => 条.content || '').join('\n')
    const 引用 = 运行引用 + '\n' + 在用正文
    const 读取位置 = 引用.split(/\b(?:getwi|readSetting|readSettingEntry)\s*\(/).slice(1).map(后 => 后.slice(0, 200))
    const entries = 版.entries.filter(条 => {
      if (条.enabled !== false || 条.kind === 'opening') return true
      const id = String(条.id || '')
      if (id && (引用.includes(JSON.stringify(id)) || 引用.includes("'" + id + "'"))) return true
      // 自定义运行脚本可以按名称直接读取；保留其显式引用的设定。
      return 读取位置.some(后 => 后.includes(JSON.stringify(条.title)) || 后.includes("'" + 条.title + "'"))
    })
    if (!Array.isArray(版.groups)) return { ...版, entries }
    const 组表 = new Map(版.groups.map(组 => [组.id, 组]))
    const 用组 = new Set()
    for (const 条 of entries) {
      let id = 条.group_id
      while (id && 组表.has(id) && !用组.has(id)) {
        用组.add(id)
        const 组 = 组表.get(id)
        id = 组.parent_id || 组.parentId
      }
    }
    return { ...版, entries, groups: 版.groups.filter(组 => 用组.has(组.id)),
      ...(Array.isArray(版.expanded_group_ids) ? { expanded_group_ids: 版.expanded_group_ids.filter(id => 用组.has(id)) } : {}) }
  }) }
}

function 是非宝可梦战斗(玩法) {
  return ['generic', '通用', 'cultivation', '修仙'].includes(玩法)
}

export function 投影玩家战斗单位组(单位们, 玩法) {
  if (!是非宝可梦战斗(玩法) || !Array.isArray(单位们)) return 单位们
  return 单位们.map(单位 => {
    if (!单位 || typeof 单位 !== 'object' || Array.isArray(单位)) return 单位
    // 只整理单位模板的专用字段。作者在“属性”中定义的同名属性保留。
    const { 个体值, 努力值, 种族值, 训练家级, 捕获球, ...当前 } = 单位
    if (当前.图鉴?.种族值 && typeof 当前.图鉴?.原名 === 'string') delete 当前.图鉴
    return 当前
  })
}

function 无修仙奖励规则(对象) {
  if (!对象 || typeof 对象 !== 'object' || !Object.hasOwn(对象, '修仙奖励规则')) return 对象
  const 出 = { ...对象 }
  delete 出.修仙奖励规则
  return 出
}

function 是非修仙战斗(玩法) {
  return ['generic', '通用', 'pokemon', '宝可梦'].includes(玩法)
}

export function 投影玩家战斗规则包(包, 玩法) {
  return 是非修仙战斗(玩法) ? 无修仙奖励规则(包) : 包
}

function 无世界修仙奖励规则(世界) {
  const 出 = 无修仙奖励规则(世界)
  const 定义 = 无修仙奖励规则(出?.定义)
  return 定义 !== 出?.定义 ? { ...出, 定义 } : 出
}

export function 展开人物战斗配置(模组, 玩法) {
  if (!模组 || !是非宝可梦战斗(玩法)) return 模组
  const 展开 = 列 => globalThis.人物设定.展开编组(模组, 列)
  const 出 = { ...模组 }
  for (const 栏 of ['队伍', '敌', '敌方队']) {
    if (模组[栏]?.some?.(行 => 行?.人物档ID)) 出[栏] = 展开(模组[栏])
  }
  const 配 = 模组.剧情事件
  function 展开入队(行) {
    if (!行?.单位?.人物档ID) return 行
    const 单位 = 投影玩家战斗单位组(展开([行.单位]), 玩法)[0]
    const 原名 = typeof 行.名 === 'string' ? 行.名.trim() : ''
    return { ...行, 名: 单位.名, 单位,
      ...(原名 && 原名 !== 单位.名 ? { 别名: [...new Set([...(Array.isArray(行.别名) ? 行.别名 : []), 原名])] } : {}) }
  }
  for (const 键 of ['可入队', '入队']) {
    const 列 = 配?.[键]
    if (!列 || typeof 列 !== 'object') continue
    if (Array.isArray(列)) {
      if (列.some(行 => 行?.单位?.人物档ID)) 出.剧情事件 = { ...出.剧情事件, [键]: 列.map(展开入队) }
    } else if (Object.values(列).some(行 => 行?.单位?.人物档ID)) {
      出.剧情事件 = { ...出.剧情事件, [键]: Object.fromEntries(Object.entries(列).map(([名称, 行]) => [名称, 展开入队(行)])) }
    }
  }
  return 出
}

export function 投影玩家战斗模组(模组, 玩法) {
  if (!模组) return 模组
  const 非宝可梦 = 是非宝可梦战斗(玩法)
  const 出 = { ...展开人物战斗配置(模组, 玩法) }
  delete 出.人物战斗档
  if (!['cultivation', '修仙'].includes(玩法)) { delete 出.修仙学招; delete 出.修仙开局 }
  if (是非修仙战斗(玩法)) {
    delete 出.配方们
    const 世界 = 无世界修仙奖励规则(模组.世界)
    if (世界 !== 模组.世界) 出.世界 = 世界
    const 包覆盖 = 无修仙奖励规则(模组.包覆盖)
    if (包覆盖 !== 模组.包覆盖) 出.包覆盖 = 包覆盖
    if (Array.isArray(模组.世界库)) {
      const 库 = 模组.世界库.map(无世界修仙奖励规则)
      if (库.some((条, i) => 条 !== 模组.世界库[i])) 出.世界库 = 库
    }
  }
  if (!非宝可梦) {
    return !Object.hasOwn(模组, '人物战斗档') && 出.世界 === 模组.世界 && 出.包覆盖 === 模组.包覆盖 &&
      出.世界库 === 模组.世界库 && 出.配方们 === 模组.配方们 ? 模组 : 出
  }
  for (const 名 of ['训练家配置', '训练家档案', 'AI训练家', '亲密预设', '越种学习',
    '学习书配置', '机制规则', '奖励配置', '程序遭遇', '首胜OP', '空队开局', '宝可梦开场', '宝可梦作者试玩']) delete 出[名]
  for (const 栏 of ['队伍', '敌', '敌方队', '盒子']) {
    if (Array.isArray(出[栏])) 出[栏] = 投影玩家战斗单位组(出[栏], 玩法)
  }
  return 出
}

export function 投影正式玩家PNG(卡, 生成前端ID, 战斗玩法) {
  const 出 = { ...卡 }
  if (出.战斗模组) 出.战斗模组 = 投影玩家战斗模组(出.战斗模组, 战斗玩法)
  // 导出前已把生效的关系、在场和边界投影到舞台、EJS 与变量；这里丢掉作者表单。
  delete 出.关系阶段表现
  const 引用 = Array.isArray(出.regex_rules) ? 出.regex_rules.filter(规 => 规.enabled !== false).map(规 => 规.replacement || '').join('\n') : ''
  const 外部引用 = [引用, JSON.stringify(出.character || {}), ...(出.script_library?.files || []).map(前端正文)].join('\n')
  const 前端引用 = []
  const 主项目 = 出.frontends?.projects?.find(p => p.id === 生成前端ID)
  const 图文件 = 主项目?.files?.find(f => f.path === 'assets/graph.json')
  let 事件, 邀约状态
  if (图文件 && 前端正文(主项目.files.find(f => f.path === 'index.html') || {}).includes('function 取设置菜单页()')) {
    let 图
    try { 图 = JSON.parse(前端正文(图文件)) } catch (_) {}
    邀约状态 = 投影邀约状态(图)
    事件 = 投影玩家事件设定(出.setting_library, 图)
    if (事件) 出.setting_library = 事件.设定库
  }
  if (邀约状态) {
    const 同步 = 值 => 重排邀约状态键(值, 邀约状态.键)
    出.variable_config = 改JSON(出.variable_config, 配置 => 投影邀约变量配置(配置, 邀约状态.键))
    出.character_openings = 改JSON(出.character_openings, 同步)
    出.setting_library = 改JSON(出.setting_library, 同步)
  }
  if (Array.isArray(出.frontends?.projects)) {
    出.frontends = { ...出.frontends, projects: 出.frontends.projects.map(p => {
      if (p.id === 生成前端ID) {
        const 投影 = 玩家前端(p, 外部引用, 事件?.路径, 邀约状态)
        前端引用.push(投影.引用)
        return 投影.项目
      }
      前端引用.push(...(p.files || []).filter(f => /\.(?:html?|m?js|json|ejs)$/i.test(f.path)).map(前端正文))
      return p
    }) }
  }
  出.setting_library = 改JSON(出.setting_library, 库 => 玩家设定(库, [外部引用, ...前端引用].join('\n')))
  const 精简声明 = 版 => !Array.isArray(版?.variables) ? 版 : { ...版, variables: 版.variables.map(项 =>
    项.description === '编译器声明的导图变量（页面/程序维护）' ? { ...项, description: '程序维护的剧情状态。' } : 项) }
  出.variable_config = 改JSON(出.variable_config, 变 => {
    const 主 = 精简声明(变)
    return Array.isArray(变.versions) ? { ...主, versions: 变.versions.map(精简声明) } : 主
  })
  return 出
}
