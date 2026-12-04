/*
 * G03 单 PNG 原生阶段注入 · 组合 B（普通设定正文 + SettingContent 正则/EJS）
 *
 * 只服务「Galgame 系统生成的关系阶段条目」（from.src=galgame-relation-stage）。
 * 普通卡、作者手写 EJS、运行卡（writeRuntimeCard）都不经过这里。
 *
 * 关系阶段在场范围（2026-11-26）：
 *   card.关系阶段表现.注入范围 = {
 *     启用: true,
 *     远程对话: { "节点id": ["角色A", "角色B"] }
 *   }
 *   现场名单只取作者已经填在 storymap 节点里的「人物」；舞台必须已经填了「场景」。
 *   当前节点只读宿主变量「当前节点」。不扫描聊天字词，也不用好感/进度推断在场。
 *   未启用时整条注入保持老行为（情境提示独立段见下）；启用但缺图、缺当前节点、
 *   缺场景或缺参与人时一律不注入。
 *
 * 原生单 PNG 导出（2026-11-26）：
 *   导出时宿主还没有「当前节点」，不能按空变量提前筛掉角色。机器阶段条目
 *   用卡片里的结构化角色绑定（关系阶段表现.角色[*].条目.注入）重建 replacement
 *   的在场守卫；导图改了角色/远程，重导时也按作者当前导图重算，不沿用旧守卫。
 *   角色身份与运行端共用同一判据：结构化绑定（唯一条目 id / 唯一 short）优先，
 *   显式 from.role 仅在 from.scope='participants' 时承认；绑定冲突、未知范围
 *   或没有可靠绑定时回空，不拿任一边去顶，交给下面的逐条隔离与提示。
 *   找不到可靠绑定（或旧守卫双层/未知外层）时不再拦整张卡：只把该条的
 *   SettingContent 占位符换成不显示、不发送人设的非显示 EJS 注释，其他机器
 *   条目与手写内容照常导出，并由导出结果带非致命提示点名该条。
 *   只有连这条都无法隔离（例如占位符/规则编号被两条机器条目共用）才停止导出。
 *
 * 情境提示独立段（2026-11-26 · T36）：
 *   关系阶段 EJS 里另有一段由 关系阶段.js 生成的「情境提示」机器段，边界是
 *   情境守卫标记 / 情境守卫头(_e情境在场) / 情境守卫开，和整词条的 _e在场 不同。
 *   全卡范围关闭时，只有带这段固定标记的机器条目按作者当前导图刷新段内名单；
 *   普通无段条目和手写条目逐字沿用旧规则。缺图、缺可靠角色或没有可确认节点时
 *   只把这段收成永不打开，常规人设仍照常导出，并由 warnings 点名被抑制的段。
 *   范围开启时整词条外层仍按上面的规则重建，同时刷新残存独立段，避免旧名单
 *   把当前参与人挡掉。
 */

export const STAGE_PLACEHOLDER_PREFIX = 'ELECKOI_STAGE_'
export const RELATION_STAGE_SOURCE = 'galgame-relation-stage'

const STAGE_GUARD_MARK = '<%# 在场范围：只认当前节点的人物与作者明示的远程双方；缺场景或参与人不注入 %>'
const STAGE_GUARD_HEAD = '<% var _e在场 = false; %>'
const STAGE_GUARD_OPEN = '<% if (_e在场 === true) { %>'
const STAGE_GUARD_CLOSE = '<% } %>'
/* 情境提示独立段的机器边界（与 关系阶段.js 逐字一致）；它和整词条守卫的
   `_e在场` 必须分开认，导出只替换这一段的头，不碰作者正文。 */
const STAGE_SITUATION_MARK = '<%# 情境提示独立在场：只认当前节点作者填的场景/人物与明示远程；缺图或缺参与人不输出 %>'
const STAGE_SITUATION_HEAD = '<% var _e情境在场 = false; %>'
const STAGE_SITUATION_OPEN = '<% if (_e情境在场 === true) { %>'
const STAGE_SITUATION_CLOSE = '<% } %>'
/* 无法证明角色/守卫时，占位符换成这条 EJS 注释：渲染为空，不执行原正文，
   也不把任何人设送进模型。具体是哪个条目只写进导出提示，不写进卡。 */
const STAGE_ISOLATION_BODY = '<%# 关系阶段注入已隔离：本次不向模型发送该条人设 %>'

function 对象(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

function 净名(value) {
  return String(value == null ? '' : value).trim()
}

function 唯一(rows) {
  const out = []
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = 净名(row)
    if (name && out.indexOf(name) < 0) out.push(name)
  }
  return out
}

function 人物名(value) {
  if (typeof value === 'string') return 净名(value)
  const row = 对象(value)
  return row ? 净名(row.角色 || row.名字) : ''
}

function 远程名单(value) {
  if (Array.isArray(value)) return 唯一(value.map(人物名))
  const row = 对象(value)
  return row ? 唯一((Array.isArray(row.人物) ? row.人物 : []).map(人物名)) : []
}

export function normalizeRelationStageScope(value) {
  const source = 对象(value) || {}
  const 远程对话 = Object.create(null)
  const raw = 对象(source.远程对话) || {}
  for (const key of Object.keys(raw)) {
    const id = 净名(key)
    if (!id) continue
    远程对话[id] = 远程名单(raw[key])
  }
  return { 启用: source.启用 === true, 远程对话 }
}

export function relationStageScopeOf(card) {
  const root = 对象(card)
  const direct = 对象(root && root.关系阶段表现)
  const runtime = 对象(root && root.card)
  const relation = direct || 对象(runtime && runtime.关系阶段表现)
  return normalizeRelationStageScope(relation && relation.注入范围)
}

/* 只返回作者已经填写、可证明的舞台；remote 是作者按节点明示的远程双方。 */
export function relationStageNodes(graph, scopeValue) {
  const scope = normalizeRelationStageScope(scopeValue)
  const source = 对象(graph)
  const rows = source && Array.isArray(source.节点) ? source.节点 : []
  const out = []
  for (const raw of rows) {
    const node = 对象(raw)
    if (!node) continue
    const id = 净名(node.id)
    if (!id) continue
    const scene = 净名(node.场景)
    const physical = 唯一((Array.isArray(node.人物) ? node.人物 : []).map(人物名))
    const remote = (scope.远程对话[id] || []).slice()
    const participants = 唯一(physical.concat(remote))
    out.push({
      id,
      title: 净名(node.标题),
      scene,
      physical,
      remote,
      participants,
      ready: !!scene && participants.length > 0,
      missingStage: !scene,
      missingParticipants: !!scene && participants.length === 0,
    })
  }
  return out
}

/* 与 关系阶段.js 的 EJS字串 同一口径：节点 id 里的 <>&! 与行分隔符走 unicode 转义。 */
function EJS字串(value) {
  return JSON.stringify(String(value == null ? '' : value)).replace(/[<>&!\u2028\u2029]/g, function (c) {
    return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4)
  })
}

function 转义正则(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/* 作者卡片里的真实结构化绑定：关系阶段表现.角色[名].条目.注入 = {short,id}。
   只认这张表；标题、正文、人物名都不参与角色判断。 */
function 结构化角色(card, entry) {
  const root = 对象(card)
  const direct = 对象(root && root.关系阶段表现)
  const runtime = 对象(root && root.card)
  const relation = direct || 对象(runtime && runtime.关系阶段表现)
  const roles = 对象(relation && relation.角色)
  if (!roles) return null
  const id = 净名(entry && entry.id)
  const short = 净名(entry && entry.short)
  const 按id = []
  const 按short = []
  for (const name of Object.keys(roles)) {
    const row = 对象(roles[name])
    const items = 对象(row && row.条目)
    const inject = 对象(items && items.注入)
    if (!inject) continue
    const 稳定名 = 净名(name)
    const 命中 = { 稳定名, 显示名: 净名(row.显示名) || 稳定名 }
    if (id && 净名(inject.id) === id) 按id.push(命中)
    else if (short && 净名(inject.short) === short) 按short.push(命中)
  }
  if (按id.length === 1) return 按id[0]
  if (!按id.length && 按short.length === 1) return 按short[0]
  return null
}

/* 运行端筛条目与原生导出重建守卫共用这一份身份判据（2026-11-26 统一）：
   卡片里当前的结构化绑定（唯一条目 id / 唯一 short）优先；
   没有绑定时才认 `from.scope='participants'` 的 `from.role`。
   显式显示名用于在场匹配；来自条目的原声明可沿用该行的稳定键或显示名。其他名称视为冲突。
   未知范围或明确非 participants 的机器条目
   同样不猜。回空只影响这一条：运行端不注入，导出走现有逐条隔离/诊断，
   不会拿结构化绑定去顶冲突、串到别的角色。
   旧卡缺 role/scope 但结构化条目 id/short 唯一时照常保留。
   手写条目不经过这里（调用方先用 isStageEntry 挡掉）。 */
function 阶段条目角色信息(entry, card) {
  const 绑定 = 结构化角色(card, entry)
  const from = 对象(entry && entry.from) || {}
  const 声明范围 = 净名(from.scope)
  if (声明范围 && 声明范围 !== 'participants') return null
  const 声明角色 = 声明范围 === 'participants' ? 净名(from.role) : ''
  if (绑定 && 声明角色 && 绑定.稳定名 !== 声明角色 && 绑定.显示名 !== 声明角色) return null
  return 绑定 || (声明角色 ? { 稳定名: 声明角色, 显示名: 声明角色 } : null)
}

function 参与人命中(名单, 角色) {
  return !!角色 && (名单.includes(角色.稳定名) || 名单.includes(角色.显示名))
}

export function stageEntryStableRole(entry, card) {
  return 阶段条目角色信息(entry, card)?.稳定名 || ''
}

/* 与 关系阶段.生成在场守卫 同一格式：只按作者当前导图重算，不读旧缓存/游戏状态。 */
function 在场守卫(role, card, graph) {
  const scope = relationStageScopeOf(card)
  if (!scope.启用) return null
  const nodes = relationStageNodes(graph, scope).filter(function (node) {
    return node.ready && 参与人命中(node.participants, role)
  })
  const lines = [STAGE_GUARD_MARK, STAGE_GUARD_HEAD]
  nodes.forEach(function (node) {
    lines.push("<% if (getvar('当前节点') === " + EJS字串(node.id) + ") { _e在场 = true; } %>")
  })
  lines.push(STAGE_GUARD_OPEN)
  return { head: lines.join('\n'), tail: STAGE_GUARD_CLOSE }
}

/* 只换生成器自己加的那层守卫头，守卫尾和作者正文原样不动；认不准就报错。 */
function 换在场守卫(body, guard) {
  const text = String(body == null ? '' : body)
  const at = text.indexOf(STAGE_GUARD_MARK)
  if (at < 0) return { body: guard.head + '\n' + text + '\n' + guard.tail, error: false }
  const headPattern = new RegExp(
    转义正则(STAGE_GUARD_MARK) + '\\r?\\n' +
    转义正则(STAGE_GUARD_HEAD) + '\\r?\\n' +
    "(?:<% if \\(getvar\\('当前节点'\\) === [^\\r\\n]*\\) \\{ _e在场 = true; \\} %>\\r?\\n)*" +
    转义正则(STAGE_GUARD_OPEN)
  )
  const head = headPattern.exec(text.slice(at))
  if (!head || head.index !== 0) return { body: text, error: true }
  const next = text.slice(0, at) + guard.head + text.slice(at + head[0].length)
  /* 旧守卫只允许一层；发现第二层就停，避免只换外层、内层继续用旧名单。 */
  if (next.indexOf(STAGE_GUARD_MARK, at + guard.head.length) >= 0) return { body: text, error: true }
  return { body: next, error: false }
}

/*
 * 情境提示自己的在场条件：只要作者当前图里存在「场景 + 参与人」且角色在名单内，
 * 就允许这一段；远程对话按注入范围里作者明示的节点名单算，不受“全卡启用”开关影响。
 * 没有图、没有角色或没有可确认节点时返回空节点名单，导出侧会把段头收成永不打开。
 */
function 情境在场节点(role, card, graph) {
  const 名 = role?.显示名 || ''
  const source = 对象(graph)
  const 有图 = !!(source && Array.isArray(source.节点))
  const scope = relationStageScopeOf(card)
  const nodes = 名 && 有图
    ? relationStageNodes(source, scope).filter(function (node) {
        return node.ready && 参与人命中(node.participants, role)
      })
    : []
  let reason = ''
  if (!名) reason = '没有可靠的角色绑定'
  else if (!有图) reason = '当前导图不可用'
  else if (!nodes.length) reason = '当前导图里没有可确认该角色在场的节点（缺场景或缺参与人）'
  return { role: 名, nodes, reason, ready: !!名 && nodes.length > 0 }
}

/* 与 关系阶段.生成情境在场守卫 同一格式；只按作者当前导图重算，不读旧缓存。 */
function 情境在场守卫(role, card, graph) {
  const 计 = 情境在场节点(role, card, graph)
  const lines = [STAGE_SITUATION_MARK, STAGE_SITUATION_HEAD]
  计.nodes.forEach(function (node) {
    lines.push("<% if (getvar('当前节点') === " + EJS字串(node.id) + ") { _e情境在场 = true; } %>")
  })
  lines.push(STAGE_SITUATION_OPEN)
  return {
    head: lines.join('\n'),
    tail: STAGE_SITUATION_CLOSE,
    nodes: 计.nodes,
    ready: 计.ready,
    reason: 计.reason,
    role: 计.role,
  }
}

function 情境守卫头正则() {
  return new RegExp(
    转义正则(STAGE_SITUATION_MARK) + '\\r?\\n' +
    转义正则(STAGE_SITUATION_HEAD) + '\\r?\\n' +
    "(?:<% if \\(getvar\\('当前节点'\\) === [^\\r\\n]*\\) \\{ _e情境在场 = true; \\} %>\\r?\\n)*" +
    转义正则(STAGE_SITUATION_OPEN)
  )
}

/* 只换情境段自己的头，段内作者提示和结尾原样保留；认不准就报错，交给整条隔离。 */
function 换情境在场守卫(body, guard) {
  const text = String(body == null ? '' : body)
  const pattern = 情境守卫头正则()
  let out = text
  let from = 0
  let count = 0
  while (true) {
    const at = out.indexOf(STAGE_SITUATION_MARK, from)
    if (at < 0) break
    /* 只认行首的固定机器标记：作者提示正文里的同字串（行内字符串）不误伤。 */
    const prev = at > 0 ? out.charAt(at - 1) : ''
    if (prev && prev !== '\n' && prev !== '\r') {
      from = at + STAGE_SITUATION_MARK.length
      continue
    }
    const head = pattern.exec(out.slice(at))
    if (!head || head.index !== 0) return { body: text, error: true, count }
    out = out.slice(0, at) + guard.head + out.slice(at + head[0].length)
    from = at + guard.head.length
    count++
  }
  return { body: out, error: false, count }
}

export function resolveRelationStageScope(card, vars, graph) {
  const scope = relationStageScopeOf(card)
  if (!scope.启用) return { enabled: false, ready: false, reason: 'disabled', scope, participants: [] }

  const state = 对象(vars) || {}
  const nodeId = 净名(state.当前节点)
  if (!nodeId) return { enabled: true, ready: false, reason: 'missing-current-node', nodeId, scope, participants: [] }

  const source = 对象(graph)
  if (!source || !Array.isArray(source.节点)) {
    return { enabled: true, ready: false, reason: 'missing-graph', nodeId, scope, participants: [] }
  }

  const nodes = relationStageNodes(source, scope)
  const node = nodes.filter(function (row) { return row.id === nodeId })[0]
  if (!node) return { enabled: true, ready: false, reason: 'unknown-node', nodeId, scope, participants: [] }
  if (!node.scene) return { enabled: true, ready: false, reason: 'missing-stage', nodeId, node, scope, participants: [] }
  if (!node.participants.length) return { enabled: true, ready: false, reason: 'missing-participants', nodeId, node, scope, participants: [] }

  const known = nodes.map(function (row) { return row.id })
  return {
    enabled: true,
    ready: true,
    reason: 'ready',
    nodeId,
    node,
    scope,
    participants: node.participants,
    unknownRemoteNodes: Object.keys(scope.远程对话).filter(function (id) { return known.indexOf(id) < 0 }),
  }
}

/*
 * 启用范围后只处理机器来源条目；身份判据与原生导出共用 阶段条目角色信息()：
 * 角色优先取卡片里的结构化绑定（关系阶段表现.角色[*].条目.注入，按 id /
 * 唯一 short），没有绑定时才认 from.scope='participants' 的 from.role。
 * 不按标题或正文猜角色。绑定未知或与 from 冲突时只排除这一条，
 * 其他机器条目继续按各自角色判断。
 * 未启用范围时原样返回全部条目，保持原行为。
 */
export function filterRelationStageEntries(entries, card, vars, graph) {
  const list = Array.isArray(entries) ? entries : []
  const scope = resolveRelationStageScope(card, vars, graph)
  if (!scope.enabled) return list
  if (!scope.ready) return []
  return list.filter(function (entry) {
    if (!isStageEntry(entry)) return false
    return 参与人命中(scope.participants, 阶段条目角色信息(entry, card))
  })
}

export function isStageEntry(entry) {
  return !!(entry && entry.from && String(entry.from.src || '') === RELATION_STAGE_SOURCE)
}

/* server.mjs 的具名导入用这个全名；保留 isStageEntry 给内部/测试用。 */
export const isGalgameStageEntry = isStageEntry

function entryKey(entry) {
  const raw = String((entry && (entry.id || entry.short)) || 'entry')
  return raw.replace(/[^A-Za-z0-9]/g, '_')
}

export function stagePlaceholder(entry) {
  return STAGE_PLACEHOLDER_PREFIX + entryKey(entry)
}

export function stageRuleId(entry) {
  return 'galgame-stage-' + entryKey(entry)
}

/* 旧自动小节曾把私有人设整段写进普通条目。只处理原生成标记，不碰标记外的作者文字。 */
export function publicPersonaEntryText(text, card, entry) {
  if (typeof text !== 'string') return text
  let publicText = text.replace(/^<!-- 详细人设:自动生成，请勿手改 -->\r?\n(?!<!-- 详细人设:公开投影 -->)[\s\S]*?^<!-- \/详细人设 -->[ \t]*(?:\r?\n|$)/gm, '')
  publicText = publicText.replace(/^<!-- 关系阶段短语:作者查阅 -->\r?\n[\s\S]*?^<!-- \/关系阶段短语 -->[ \t]*(?:\r?\n|$)/gm, '')
  if (!entry?.id) return publicText
  const roles = Object.values(card?.关系阶段表现?.角色 || {}).filter(role =>
    role?.词条ID && (role.词条ID === entry.id || role.词条ID === entry.short))
  if (roles.length || (entry.board === 'entity' && /^person(?:_|$)/.test(entry.sub || ''))) {
    const withoutIndex = publicText.replace(/^[ \t]*【作者私档索引】[^\r\n]*(?:\r?\n|$)/gm, '')
    if (withoutIndex !== publicText) publicText = withoutIndex.trimEnd()
  }
  if (!publicText.includes('<演法')) return publicText
  const binding = roles.length === 1 && roles[0].条目?.注入
  const stages = (binding?.id || binding?.short) && roles[0].阶段
  if (!Array.isArray(stages) || stages.length !== 6 || stages.some(stage => !stage?.行为 ||
      stage.称呼 || stage.台词 || stage.边界 || stage.子档?.length)) return publicText
  const block = /<演法(?:\s[^>]*)?>([\s\S]*?)<\/演法>/.exec(publicText)
  if (!block) return publicText
  const lines = block[1].trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length !== stages.length || stages.some(stage => !lines.some(line => {
    const part = /^([^：:]+)[：:]\s*(.+)$/.exec(line)
    return part?.[1] === stage.名
  }))) return publicText
  // 绑定的受控阶段已覆盖完整六档。作者后来改了配置，也只从投影移除全文。
  return publicText.replace(block[0], '')
}

export function isAuthorStageSnapshot(entry) {
  if (!/·\s*关系阶段表现(?:·\d+)?$/.test(entry?.title || '')) return false
  const text = entry.body || entry.content
  return typeof text === 'string' && text.startsWith('【自动生成 · 只读快照】这条是「💗 人物好感设定」的视图，数据变了会整条重写 —— 不要手改。')
}

export function stageBody(entry) {
  const text = String((entry && (entry.body || entry.digest)) || '')
  if (!isStageEntry(entry)) return text
  return text.replace(/^<%# 详细人设摘要：只读派生，改人设请回「💗 人物好感设定」，别手改这里 %>\r?\n【[^\r\n]+ · 详细人设摘要】\r?\n(?:· [^\r\n]*(?:\r?\n|$))+/gm, '')
}

function 阶段条目名(entry) {
  const e = 对象(entry) || {}
  const title = 净名(e.title) || '未命名条目'
  const short = 净名(e.short || e.id)
  return '「' + title + '」' + (short ? '（' + short + '）' : '')
}

function 隔离提示(entry, why) {
  return '关系阶段已启用「仅当前参与人」；条目' + 阶段条目名(entry) + '：' + why +
    '。本次导出已把该条的 SettingContent 占位符换成不显示、不发送人设的 EJS 注释；' +
    '人物好感设定中保存该角色后可恢复。'
}

function 情境提示抑制提示(entry, why) {
  return '关系阶段条目' + 阶段条目名(entry) + '的情境提示：' + why +
    '。本次导出只抑制该条里的情境提示段，不显示也不发送这段私下提示；' +
    '该条的常规人设和其他内容仍照常导出。' +
    '作者回到「人物好感设定」按当前导图保存该角色后可恢复。'
}

function 情境整条隔离提示(entry, why) {
  return '关系阶段条目' + 阶段条目名(entry) + '的情境提示段：' + why +
    '。无法只隔离这一段，本次导出已把该条的 SettingContent 占位符换成不显示、' +
    '不发送人设的 EJS 注释；其他条目照常导出。' +
    '作者回到「人物好感设定」按当前导图保存该角色后可恢复。'
}

function 带诊断(rules, warnings, isolated) {
  rules.warnings = warnings
  rules.isolated = isolated
  return rules
}

/*
 * 启用新范围时，连正文不像 EJS 的机器条目也先换成占位符：
 * 导出规则会把这类条目隔离成非显示 EJS 注释，避免正文直接进聊天。
 * 普通卡/未启用范围仍走老规则，不传 forcePlaceholder 就保持原行为。
 */
export function stageCardContent(entry, forcePlaceholder = false) {
  if (!isStageEntry(entry)) return stageBody(entry)
  return forcePlaceholder || stageBody(entry).includes('<%')
    ? stagePlaceholder(entry)
    : stageBody(entry)
}

export function stageRegexRule(entry) {
  if (!isStageEntry(entry)) return null
  const body = stageBody(entry)
  if (!body.includes('<%')) return null
  return {
    id: stageRuleId(entry),
    name: '关系阶段·每轮注入（原生）',
    pattern: stagePlaceholder(entry),
    /* 宿主 replacementFor 会把 $& / $1 当回填记号；转义成字面 $。 */
    replacement: body.split('$').join('$$'),
    targets: ['SettingContent'],
    enabled: true,
    display_only: false, displayOnly: false,
    prompt_only: true, promptOnly: true,
    run_on_edit: false, runOnEdit: false,
    trim_strings: [], min_depth: null, max_depth: null, substitute_regex: 0,
    order: 0,
  }
}

/*
 * 单参调用保持原生导出时的原行为（导出时尚无本轮变量）。
 * 已有逐轮上下文的调用方可显式传入 card/vars/graph，复用同一套在场判据。
 * 新卡生成器也会把同样的节点范围守卫写进 EJS，所以原生正则路径同样受约束。
 */
export function stageRules(entries, card, vars, graph) {
  const list = card === undefined
    ? (Array.isArray(entries) ? entries : [])
    : filterRelationStageEntries(entries, card, vars, graph)
  return list.map(stageRegexRule).filter(Boolean)
}

/*
 * 原生单 PNG 导出专用：当前节点未知，所以不筛条目、只重建每条自己的在场守卫。
 * 范围未启用时保持老导出：普通无段条目/手写条目逐字沿用旧规则；只有带固定
 * 情境提示机器段的条目刷新段内角色名单。范围启用后只认机器来源，并一并刷新
 * 残存的情境独立段。两处角色身份都走与运行端相同的 阶段条目角色信息() 判据：
 * 结构化绑定优先，显式 from.role 仅在 from.scope='participants' 时承认；
 * 冲突、未知范围或无可靠绑定时回空，让该条按现有隔离与提示处理，不猜、
 * 不拿结构化绑定顶冲突去串别的角色。
 * 绑定/旧守卫不成立时只隔离该条：占位符换成非显示 EJS 注释，其他条目照常
 * 导出；由导出结果里的非致命提示点名条目。只有连隔离都做不到（例如两条
 * 机器条目共用同一个占位符/规则编号）才停止导出。
 */
/* 推进器借用现有的模型专用替换规则。作者词条的标题、正文和附件从不发布。 */
function 正式推进投影(entry, list, card, graph, 资料) {
  const 关系 = card?.关系阶段表现
  const 注册 = 关系?.条目?.推进?.id
  if (!注册 || !entry?.id || entry.enabled === false || !stageBody(entry).includes('<%')) return ''
  const 来源 = (资料?.仅作者条目 || []).filter(条 => 条.id === 注册)
  if (来源.length !== 1 || 来源[0].enabled === false || 来源[0].board !== 'concept' ||
      来源[0].sub !== 'code' || 来源[0].content?.mode !== 'ejs' ||
      !来源[0].flags?.includes('ondemand')) return ''
  const role = 阶段条目角色信息(entry, card)
  if (!role || 关系.角色?.[role.稳定名]?.条目?.注入?.id !== entry.id ||
      /['\\\r\n<%]/.test(role.稳定名)) return ''
  const 节点 = relationStageNodes(graph, relationStageScopeOf(card))
    .filter(项 => 项.ready && 参与人命中(项.participants, role))
  if (!节点.length) return ''
  const 可读 = new Set(list.filter(条 => 条.enabled !== false).flatMap(条 => [条.id, 条.short]).filter(Boolean))
  const 禁读 = new Set(资料.仅作者条目.flatMap(条 => [条.id, 条.short]).filter(Boolean))
  const 可用事件节点 = (graph?.节点 || []).filter(项 => {
    const 关联 = [项.匹配词条, ...(Array.isArray(项.关联词条) ? 项.关联词条 : [])]
    return 关联.some(码 => 可读.has(码)) && !关联.some(码 => 禁读.has(码)) &&
      !String(项.标题 || '').includes('<%')
  })
  const API = 资料.API
  const 段 = API.推进器EJS([role.稳定名], API.从图取事件({ 节点: 可用事件节点 }), API.阶段表())
  return 段 ? '\n<% if ([' + 节点.map(项 => EJS字串(项.id)).join(',') +
    "].indexOf(String(getvar('当前节点') || '')) >= 0) { %>\n" + 段 + '\n<% } %>' : ''
}

export function stageRulesForExport(entries, card, graph, relationAPI, 推进资料) {
  const list = Array.isArray(entries) ? entries : []
  const scopeEnabled = relationStageScopeOf(card).启用

  const rules = []
  const warnings = []
  const isolated = []
  const fatal = []
  const 规则键 = new Map()

  const 记规则 = function (entry, rule, 已隔离) {
    const prev = 规则键.get(rule.id)
    if (prev) {
      /* 同一占位符/规则编号不能同时承载“正常正文”和“隔离注释”；
         两条都正常时保留老行为（由后面正则合并去重），不新增阻断。 */
      if (已隔离 || prev.已隔离) {
        fatal.push({
          entry,
          why: '与' + 阶段条目名(prev.entry) + '共用同一个占位符/规则编号，无法逐条隔离',
        })
      }
    } else {
      规则键.set(rule.id, { entry, 已隔离 })
    }
    rules.push(rule)
  }

  const 隔离该条 = function (entry, why, message) {
    const rule = stageRegexRule(Object.assign({}, entry, { body: STAGE_ISOLATION_BODY }))
    if (!rule) {
      fatal.push({ entry, why: '无法生成隔离用的 SettingContent 规则' })
      return
    }
    记规则(entry, rule, true)
    warnings.push(message || 隔离提示(entry, why))
    isolated.push({ entry, why })
  }

  const 保留旧规则 = function (entry) {
    const old = stageRegexRule(entry)
    if (old) 记规则(entry, old, false)
  }

  /* 只刷新情境段自己的头；角色不可靠/没有图/没有可确认节点时，头会收成永不打开。
     作者提示和该条其余正文原样保留，不按标题或正文猜角色。 */
  const 刷新情境段 = function (body, role) {
    const guard = 情境在场守卫(role, card, graph)
    const swapped = 换情境在场守卫(body, guard)
    return { body: swapped.body, error: swapped.error, ready: guard.ready, why: guard.reason }
  }

  list.forEach(function (entry) {
    if (!isStageEntry(entry)) return
    /* 作者已关掉的条目不会进上下文；保持老规则，不因缺绑定拦住整张卡的导出。 */
    if (entry.enabled === false) {
      保留旧规则(entry)
      return
    }
    const originalBody = stageBody(entry)
    const body = relationAPI ? relationAPI.刷新性格变化段(originalBody, '', null) : originalBody
    const 完成正文 = text => {
      const 正文 = relationAPI ? relationAPI.刷新性格变化段(text, stageEntryStableRole(entry, card),
        card.关系阶段表现, relationAPI.阶段表(), graph) : text
      return 正文 + (推进资料 ? 正式推进投影(entry, list, card, graph, 推进资料) : '')
    }

    /* 全卡范围关闭：普通无段条目/手写条目逐字沿用旧导出；只有带固定
       情境机器段的条目才刷新段内名单。缺图/缺角色/缺可确认节点时只把
       这段收成永不打开，常规人设仍照常导出。 */
    if (!scopeEnabled) {
      if (!body.includes(STAGE_SITUATION_MARK)) {
        const refreshed = 完成正文(body)
        保留旧规则(refreshed === originalBody ? entry : { ...entry, body: refreshed })
        return
      }
      const role = 阶段条目角色信息(entry, card)
      const 刷 = 刷新情境段(body, role)
      if (刷.error) {
        隔离该条(entry, '情境提示段的机器边界无法安全重建', 情境整条隔离提示(entry, '机器边界无法安全重建'))
        return
      }
      const rule = stageRegexRule(Object.assign({}, entry, { body: 完成正文(刷.body) }))
      if (!rule) {
        保留旧规则(entry)
        return
      }
      if (!刷.ready) warnings.push(情境提示抑制提示(entry, 刷.why))
      记规则(entry, rule, false)
      return
    }

    if (!body.includes('<%')) {
      /* 机器阶段条目必然是每轮 EJS；不是就隔离该条，不能按参与人限制，
         也不能让正文/占位符原样进聊天。 */
      隔离该条(entry, '不是每轮 EJS，无法按参与人限制')
      return
    }
    const role = 阶段条目角色信息(entry, card)
    if (!role) {
      隔离该条(entry, '没有可靠的角色绑定')
      return
    }
    const guard = 在场守卫(role, card, graph)
    if (!guard) {
      隔离该条(entry, '在场守卫无法按当前导图安全重建')
      return
    }
    const rebuilt = 换在场守卫(body, guard)
    if (rebuilt.error) {
      /* 双层/未知外层：不执行原守卫，整条换成隔离注释，不静默放原文。 */
      隔离该条(entry, '旧在场守卫有双层或未知外层，无法安全重建')
      return
    }
    /* 范围开启时，旧条目可能还留着关闭时期的独立情境段；外层已按当前图重建，
       但内层旧名单仍可能把当前参与人挡掉，所以一并刷新；认不准就整条隔离。 */
    let finalBody = rebuilt.body
    if (finalBody.includes(STAGE_SITUATION_MARK)) {
      const 刷 = 刷新情境段(finalBody, role)
      if (刷.error) {
        隔离该条(entry, '残存情境提示段的机器边界无法安全重建')
        return
      }
      finalBody = 刷.body
    }
    const rule = stageRegexRule(Object.assign({}, entry, { body: 完成正文(finalBody) }))
    if (!rule) {
      fatal.push({ entry, why: '无法生成关系阶段 SettingContent 规则' })
      return
    }
    记规则(entry, rule, false)
  })

  if (fatal.length) {
    const 名单 = fatal.map(function (row) {
      return 阶段条目名(row.entry) + '：' + row.why
    })
    const 前提 = scopeEnabled ? '关系阶段已启用「仅当前参与人」' : '关系阶段条目的情境提示段无法安全处理'
    const err = new Error(
      前提 + '，以下条目无法安全隔离：' + 名单.join('；') +
      '。已停止原生导出，避免重复占位符把其他人设带进聊天。' +
      '请回到「💗 人物好感设定」保存一次后重新导出；若仍失败，请检查这些条目的编号是否重复。'
    )
    err.code = 'GALGAME_STAGE_ROLE_UNBOUND'
    err.entries = fatal.map(function (row) { return row.entry })
    err.warnings = warnings.slice()
    throw err
  }
  return 带诊断(rules, warnings, isolated)
}
