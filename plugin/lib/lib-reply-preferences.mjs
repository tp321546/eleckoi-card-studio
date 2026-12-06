export const 字数键 = '回复字数范围'
export const 原生字数键 = Object.freeze(['工作室_玩家本局回复最少字数', '工作室_玩家本局回复最多字数'])
export const 代言键 = '玩家代言档位'
export const 代言档位 = Object.freeze(['高强度吐槽', '正常说话', '少量说话', '禁止代言'])
const 禁止代言 = 代言档位[3]
/* 官方 K3 控件的原生 value 是 high/normal/low/off；卡内与宿主持久值始终用中文档位。
   只在控件/接口边界互转，避免把英文控件值写进卡、变量或玩家偏好文件。 */
export const 代言控件值 = Object.freeze({
  high: 代言档位[0], normal: 代言档位[1], low: 代言档位[2], off: 代言档位[3],
})
export function 控件值转代言档位(value, fallback = 禁止代言) {
  if (代言档位.includes(value)) return value
  return 代言控件值[String(value)] ?? fallback
}
export function 代言档位转控件值(value, fallback = 'off') {
  const 档 = 控件值转代言档位(value, null)
  return Object.keys(代言控件值).find(key => 代言控件值[key] === 档) || fallback
}
export const 代言角色 = '__eleckoi_player__'
const 载体前缀 = 'studio-reply-preferences-v1'
const 载体标题 = '卡片回复偏好'
export const 原生回复偏好签名 = '工作室生成的会话级玩家回复偏好'
export function 已原生回复偏好(library) {
  const active = library?.activeVersionId || library?.active_version_id
  const entries = library?.versions?.find(version => version.id === active)?.entries ?? library?.entries ?? []
  return entries.some(entry => entry.enabled !== false &&
    (entry.agentSelectionHint ?? entry.agent_selection_hint) === 原生回复偏好签名)
}

export function 验证回复偏好(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('回复偏好格式无效')
  const result = {}
  if (Object.hasOwn(value, 字数键)) {
    const input = value[字数键]
    if (input !== null && (!input || typeof input !== 'object' || Array.isArray(input))) throw new Error('请输入有效的回复字数范围')
    const range = {}
    for (const field of ['最少', '最多']) {
      const raw = input?.[field]
      if (raw == null || (typeof raw === 'string' && !raw.trim())) continue
      const number = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : raw
      if (!Number.isSafeInteger(number) || number <= 0) throw new Error(field + '字数须为正整数，或留空')
      range[field] = number
    }
    if (range.最少 !== undefined && range.最多 !== undefined && range.最少 > range.最多) throw new Error('最少字数不能大于最多字数')
    result[字数键] = Object.keys(range).length ? range : null
  }
  if (Object.hasOwn(value, 代言键)) {
    /* 只在入口把 K3 控件值转成中文；非法值仍失败关闭，不静默写成禁档。 */
    const allow = 控件值转代言档位(value[代言键], null)
    if (!代言档位.includes(allow)) throw new Error('请选择有效的玩家代言档位')
    result[代言键] = allow
  }
  return result
}

export function 生效回复偏好(author = {}, player = {}) {
  return {
    [字数键]: player[字数键] ?? author[字数键] ?? null,
    [代言键]: player[代言键] ?? 读取作者代言档位(author),
  }
}

function 载体头数据(entry) {
  const raw = String(entry?.content ?? entry?.body ?? '').replace(/^\uFEFF/, '').trimStart()
  const match = raw.match(/^<%# ([^\r\n]*?) %>/)
  if (!match) return null
  try {
    const data = JSON.parse(match[1])
    return data?.format === 载体前缀 ? data : null
  } catch { return null }
}

function 载体数据(entry) {
  if (!entry || entry.enabled !== false) return null
  const data = 载体头数据(entry)
  if (!data) return null
  try { return 验证回复偏好(data) } catch { return null }
}

function 是回复偏好载体(entry) {
  if (!entry || typeof entry !== 'object') return false
  if (载体头数据(entry)) return true
  return entry.id === 载体前缀 || (typeof entry.id === 'string' && entry.id.startsWith(载体前缀 + '-'))
}

function 不重名载体标题(entries, baseTitle) {
  const used = new Set()
  for (const e of entries || []) {
    if (!e || e.kind !== 'normal' || String(e.group_id || '') !== '') continue
    used.add(String(e.title || '').trim().toLocaleLowerCase())
  }
  if (!used.has(baseTitle.trim().toLocaleLowerCase())) return baseTitle
  for (let i = 2; ; i++) {
    const candidate = baseTitle + '（' + i + '）'
    if (!used.has(candidate.trim().toLocaleLowerCase())) return candidate
  }
}

function 回复偏好载体(library) {
  const versions = library?.versions || []
  const active = library?.activeVersionId || library?.active_version_id
  const activeEntries = versions.find(version => version.id === active)?.entries
  return activeEntries?.find(entry => 载体数据(entry))
    ?? library?.entries?.find(entry => 载体数据(entry)) ?? null
}

export function 读取回复偏好库(library) {
  return 载体数据(回复偏好载体(library))
}

export function 读取代言EJS(library) {
  const author = 读取回复偏好库(library)
  const 载体 = 回复偏好载体(library)
  const 训练家姓名 = String(载体?.content ?? 载体?.body ?? '').includes('getvar("训练家_名")')
  return author ? 代言规则EJS(读取作者代言档位(author), 训练家姓名) : ''
}

export function 写入回复偏好库(serialized, preferences, makeEntry, 训练家姓名 = false) {
  const library = JSON.parse(serialized)
  const versions = library.versions || []
  const ids = new Set(versions.flatMap(version => (version.entries || []).filter(entry => !是回复偏好载体(entry)).map(entry => entry.id)))
  let id = 载体前缀
  for (let i = 2; ids.has(id); i++) id = 载体前缀 + '-' + i
  for (const version of versions) {
    version.entries = (version.entries || []).filter(entry => !是回复偏好载体(entry))
    const title = 不重名载体标题(version.entries, 载体标题)
    version.entries.push(makeEntry({
      id, title, board: 'concept', sub: 'rule', enabled: false,
      body: '<%# ' + JSON.stringify({ format: 载体前缀, ...preferences }) + ' %>\n' + 代言规则EJS(preferences[代言键], 训练家姓名),
      content: { mode: 'ejs', role: 'standard' },
    }, version.entries.length + 1, ''))
  }
  return JSON.stringify(library)
}

export function 读取作者代言档位(card = {}) {
  const 卡档 = 控件值转代言档位(card[代言键], null)
  if (代言档位.includes(卡档)) return 卡档
  return card.允许AI代玩家发言 === true ? 代言档位[1] : 禁止代言
}

const 玩家台词格式 = '<say who="' + 代言角色 + '" player-name="<%- 名 %>">台词</say>'

function 代言模板(initial, rules, 允许档说明, 训练家姓名) {
  return '<% var 档 = getvar("玩家代言档位"); var 规则 = ' + JSON.stringify(rules) +
    '; if (!Object.prototype.hasOwnProperty.call(规则, 档)) 档 = ' + JSON.stringify(initial) +
    '; var 名 = String(' + (训练家姓名 ? 'getvar("训练家_名") || ' : '') + 'getvar("姓名") || getvar("玩家称呼") || getvar("玩家名") || getvar("__玩家称呼") || "玩家").replace(/[<>&"\\x00-\\x1f]/g, "").trim().slice(0, 80) || "玩家"; %>\n' +
    '<%- 规则[档] %><% if (档 !== "禁止代言") { %> ' + 允许档说明 + '<% } %>'
}

export function 代言规则EJS(initial, 训练家姓名 = false) {
  const rules = {
    高强度吐槽: '高档。有自然互动就写出玩家角色的台词，可主动接话、追问、提议、邀请或吐槽，并配合动作。',
    正常说话: '正常档。最后一条玩家原话是直接发言，或明确叫人、询问、邀请、答复时，须写成玩家角色的台词，再演出对方反应。纯行动或观察按原意演出，自然时可主动补接话或动作。',
    少量说话: '少量档。偶尔代写一句简短台词或一个小动作，其余由在场人物和环境承接。',
    禁止代言: '禁止档。只接续玩家实际提交的言行和已确认事实。不要代写玩家角色的台词、行为、决定或内心，不要输出 who="' + 代言角色 + '" 的台词。',
  }
  return 代言模板(控件值转代言档位(initial), rules,
    '本局已授权本档代演，尊重建角、玩家意图和明确的沉默要求。台词用 ' + 玩家台词格式 +
    '，动作沿用旁白格式。用正式工具时，玩家标签放在正文字符串里。代演不能作为玩家已提交选项或操作的依据。正式事件、数值和交易由程序确认或结算。', 训练家姓名)
}

const 正文交稿版本 = '<%# 工作室正式正文规则 v2 %>'
const 正文字数前缀 = '正常剧情交稿前，核对可见正文为'
const 正文字数说明 = '。台词和旁白计字，标点计入。空白、标签、姓名牌、候选和控制信号不计。未达要求先修改本场有效内容再交稿。程序要求立即停笔时先交接。'

export function 构造回复字数提示(range) {
  if (!range) return ''
  const rule = range.最少 !== undefined && range.最多 !== undefined
    ? range.最少 + '–' + range.最多 + ' 字'
    : range.最少 !== undefined ? '至少 ' + range.最少 + ' 字' : '至多 ' + range.最多 + ' 字'
  return 正文字数前缀 + rule + 正文字数说明 + '本局字数覆盖卡片固定篇幅。'
}

function 字数模板(作者范围, 输出) {
  return [
    '<%',
    'var min = Number(getvar(' + JSON.stringify(原生字数键[0]) + '));',
    'var max = Number(getvar(' + JSON.stringify(原生字数键[1]) + '));',
    'var hasMin = Number.isSafeInteger(min) && min > 0;',
    'var hasMax = Number.isSafeInteger(max) && max > 0;',
    'var fromPlayer = (hasMin || hasMax) && !(hasMin && hasMax && min > max);',
    'if (!fromPlayer) { min = ' + (作者范围.最少 || 0) + '; max = ' + (作者范围.最多 || 0) + '; }',
    'if (min > 0 || max > 0) {',
    '  var range = min > 0 && max > 0 ? min + "–" + max + " 字" : min > 0 ? "至少 " + min + " 字" : "至多 " + max + " 字";',
    输出,
  ].join('\n')
}

export function 本局回复偏好EJS(preferences, 角色工具提示 = '', 训练家姓名 = false) {
  return [
    正文交稿版本,
    字数模板(preferences[字数键] || {}, '%>' + 正文字数前缀 + '<%= range %>' + 正文字数说明 +
      '<% if (min >= 800) { var 段数 = Math.ceil(min / 160); %>' +
      '正常交稿可按约 <%= 段数 %> 段组织情节，每段约 <%= Math.round(min / 段数) %> 字可见正文。' +
      '这只是篇幅参考，台词和旁白都可分布在这些段落里。' +
      '<% } if (fromPlayer) { %>本局字数覆盖卡片固定篇幅。<% } } %>'),
    代言规则EJS(preferences[代言键], 训练家姓名),
    角色工具提示,
  ].filter(Boolean).join('\n')
}

// 已发行 00233–00235 与 00236 使用过的两种标准段。兼容仅替换完整的生成内容。
const 旧代言模板 = [
  {
    规则: {
      高强度吐槽: '必要时可经常以玩家角色的口吻吐槽，可鲜明且简短，符合既有角色及场景。',
      正常说话: '在自然需要时可写玩家角色的正常对话。',
      少量说话: '仅在必要处偶尔写一句简短的玩家角色台词。',
      禁止代言: '本轮不要代替玩家角色发言，不要输出 who="' + 代言角色 + '" 的台词。其他角色的发言、转述和旁白仍遵守卡片格式。',
    },
    允许: '无需每轮代言。使用 ' + 玩家台词格式 +
      '。只写台词，不得代玩家决定、行动、选候选或触发交易。台词内不得嵌套标签或控制标记。',
  },
  {
    规则: {
      高强度吐槽: '高档。有自然互动机会就写出玩家角色的台词，可主动接话、追问、提议或邀请，并配合动作。合适时也可以吐槽。',
      正常说话: '正常档。把玩家本轮的询问、邀请、答复和动作具体演出来，自然时可主动补接话或动作。',
      少量说话: '少量档。偶尔代写一句简短台词或一个小动作，其余由在场人物和环境承接。',
      禁止代言: '禁止档。只接续玩家实际提交的言行和已确认事实。不要代写玩家角色的台词、行为、决定或内心，不要输出 who="' + 代言角色 + '" 的台词。',
    },
    允许: '本局已授权本档代演，尊重建角、玩家意图和明确的沉默要求。台词用 ' + 玩家台词格式 +
      '，动作沿用旁白格式。台词内只放正文。代演属于 AI 正文，不能作为玩家已提交选项或操作的依据。正式事件、数值和交易由程序确认或结算。',
  },
]
const 旧字数文案 = '%>每次正常剧情回复的正文范围：<%= range %>。<% if (fromPlayer) { %>采用本局玩家指定的范围，覆盖作者默认值。<% } %>仅计剧情正文，不计标签、选项或变量。<% } %>'
const 旧工具提示头 = '使用 eleckoi_roleplay_reply 时，按工具当前声明把角色字段直接写在最外层，值为正文字符串。示例 '
const 旧工具提示尾 = '。以工具当前列出的实际字段为准。'

function 标准旧角色工具提示(text) {
  if (!text.startsWith(旧工具提示头) || !text.endsWith(旧工具提示尾)) return false
  const 示例 = text.slice(旧工具提示头.length, -旧工具提示尾.length)
  try {
    const parsed = JSON.parse(示例)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false
    const 角色 = Object.keys(parsed)
    return 角色.length === 1 && Boolean(角色[0].trim()) && parsed[角色[0]] === '本轮正文' &&
      JSON.stringify(parsed).replace(/</g, '\\u003c') === 示例
  } catch { return false }
}

export function 更新既有原生回复偏好(text) {
  // 玩家 PNG 只带启用的原生规则，作者默认值嵌在原 EJS 中。
  return text.replace(/(<!-- eleckoi:regex-ejs:start -->)([\s\S]*?)(<!-- eleckoi:regex-ejs:end -->)/g,
    (whole, start, source, end) => {
      if (!source.startsWith('<%\nvar min = Number(getvar(' + JSON.stringify(原生字数键[0]) + '));\n')) return whole
      const 字数 = /if \(!fromPlayer\) \{ min = (\d+); max = (\d+); \}/.exec(source)
      const 档位 = /if \(!Object\.prototype\.hasOwnProperty\.call\(规则, 档\)\) 档 = "([^"\r\n]+)";/.exec(source)
      if (!字数 || !代言档位.includes(档位?.[1])) return whole
      const 最少 = Number(字数[1]), 最多 = Number(字数[2])
      if (![最少, 最多].every(Number.isSafeInteger) || (最少 && 最多 && 最少 > 最多)) return whole
      const 范围 = { 最少, 最多 }
      const 作者档 = 档位[1]
      const 字数部分 = 字数模板(范围, 旧字数文案)
      for (const { 规则, 允许 } of 旧代言模板) {
        const 标准 = 字数部分 + '\n' + 代言模板(作者档, 规则, 允许, true)
        const 偏好 = { [字数键]: 范围, [代言键]: 作者档 }
        if (source === 标准) return start + 本局回复偏好EJS(偏好, '', true) + end
        if (!source.startsWith(标准 + '\n')) continue
        const 工具提示 = source.slice(标准.length + 1)
        if (标准旧角色工具提示(工具提示)) return start + 本局回复偏好EJS(偏好, 工具提示, true) + end
      }
      return whole
    })
}
