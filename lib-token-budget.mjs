/* ============================================================
   lib-token-budget.mjs · 省 Token 与聚注意力 · 纯代码无损优化 + 软提醒体检
   ------------------------------------------------------------
   设计原则（v2.01.00295）：
     1. 绝不做硬性数量截断或阻断导出：所有体量/字数指标一律仅作「软提醒」，
        尊重作者与玩家的自由度；
     2. 常驻注意力是否偏肥只看「总字数 / 估算 token」，不限制常驻条数；
     3. 纯程序无损动作（去冗余空白的 schema_code 精简、去套话前后缀的
        selection_hint 清洗、同姓共用单姓防撞提示与安全消歧）0 API、
        毫秒级完成，绝不增加创作步模型负担。
   ============================================================ */

const 复姓集合 = new Set([
  '欧阳', '司马', '上官', '诸葛', '夏侯', '皇甫', '尉迟', '公孙', '慕容', '宇文',
  '长孙', '东方', '独孤', '南宫', '西门', '北冥', '百里', '令狐', '端木', '轩辕',
  '雪之下', '由比滨', '比企谷', '一色', '平冢', '川崎', '叶山', '材木座', '海老名',
  '小鸟游', '四宫', '藤原', '白银', '早坂', '樱岛', '梓川', '牧之原', '雪村', '月咏',
  '神乐', '坂田', '志村', '土方', '冲田', '高杉', '桂', '御坂', '上条', '一方',
  '桐谷', '结城', '绫波', '惣流', '式波', '碇', '葛城', '间桐', '远坂', '卫宫',
  '五十岚', '长谷川', '佐佐木', '高桥', '渡边', '小林', '吉田', '山田', '中村', '伊藤',
])

/* 参考舒适区（全部为软提醒，绝不阻断导出或强制删减内容） */
export const 注意力舒适区参考 = Object.freeze({
  starter:  { 名: '轻快起步', 常驻建议字数: 1600, 目录建议字数: 1000, 变量建议数: 24, 支线建议数: 10, 单提示建议字数: 36 },
  standard: { 名: '标准冒险', 常驻建议字数: 1800, 目录建议字数: 1800, 变量建议数: 42, 支线建议数: 18, 单提示建议字数: 36 },
  rich:     { 名: '丰富大世界', 常驻建议字数: 2200, 目录建议字数: 2800, 变量建议数: 60, 支线建议数: 28, 单提示建议字数: 36 },
})

export function 估算Token(文本) {
  const s = String(文本 == null ? '' : 文本).trim()
  if (!s) return 0
  let cjk = 0
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 0x2e80) cjk++
  }
  const other = s.length - cjk
  return Math.ceil(cjk * 0.72 + other * 0.3)
}

/* 仅清理明显冗余的套话前后缀与内部源码噪点，绝不暴力截断作者原意 */
export function 无损清洗查阅提示(原提示) {
  let s = String(原提示 == null ? '' : 原提示).replace(/\s+/g, ' ').trim()
  if (!s) return ''
  s = s
    .replace(/^(?:当|如果|若|只要)(?:玩家|主角)?(?:在|来到|进入)?/, (m) => (m.includes('在') ? '在' : ''))
    .replace(/(?:的时候|之时)(?:，|,)?\s*(?:请务必|请|应当|需要|务必)*(?:查阅|读取|参考)(?:本条目|该条目|此设定|本设定)?[。.]?$/, '时查阅。')
    .replace(/请务必查阅本条目[。.]?$/, '时查阅。')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return s
}

/* 无损精简 zod schema_code：去掉多余换行缩进与冗长注释，保留全部字段名、类型、prefault、min/max 与固定选项 */
export function 精简Schema代码(源码) {
  const s = String(源码 == null ? '' : 源码).trim()
  if (!s) return ''
  // 安全剥离行尾与独立 // 注释（避开字符串字面量内的 // 如 https://）
  let out = ''
  let quote = ''
  let esc = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    const next = s[i + 1]
    if (quote) {
      out += ch
      if (esc) { esc = false; continue }
      if (ch === '\\') { esc = true; continue }
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < s.length && s[i] !== '\n') i++
      out += '\n'
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++
      i++
      continue
    }
    out += ch
  }
  // 折叠代码结构处的连续空白（同样避开字符串字面量）
  let compact = ''
  quote = ''
  esc = false
  let prevSpace = false
  for (let i = 0; i < out.length; i++) {
    const ch = out[i]
    if (quote) {
      compact += ch
      if (esc) { esc = false; continue }
      if (ch === '\\') { esc = true; continue }
      if (ch === quote) quote = ''
      prevSpace = false
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      compact += ch
      prevSpace = false
      continue
    }
    if (/\s/.test(ch)) {
      if (!prevSpace) { compact += ' '; prevSpace = true }
      continue
    }
    prevSpace = false
    compact += ch
  }
  return compact
    .replace(/\s*([{}(),:])\s*/g, '$1')
    .replace(/,\}/g, '}')
    .replace(/const Schema=/g, 'const Schema = ')
    .trim()
}

/* 提取角色可能共享的姓氏前缀（覆盖日系 2~3 字姓氏与常见中文单/复姓） */
function 提取姓氏候选(名) {
  const n = String(名 == null ? '' : 名).replace(/[（(].*$/, '').trim()
  if (n.length < 3 || !/^[\u4e00-\u9fa5]+$/.test(n)) return []
  const 出 = []
  for (const fx of 复姓集合) {
    if (n.startsWith(fx) && n.length > fx.length) 出.push(fx)
  }
  if (n.length >= 4 && !出.length) 出.push(n.slice(0, 2))
  if (n.length === 3 && !出.length) {
    出.push(n.slice(0, 1))
    出.push(n.slice(0, 2))
  }
  return Array.from(new Set(出))
}

/* 检测 ≥2 位核心人物共享同一姓氏前缀且关键词里放了裸姓氏 */
export function 检测同姓单姓防撞(条目们) {
  const 人物们 = (Array.isArray(条目们) ? 条目们 : []).filter((e) => {
    if (!e || e.enabled === false) return false
    const sub = String(e.sub || e.category || '')
    const board = String(e.board || '')
    return (board === 'entity' && (sub === 'person_main' || sub === 'person_minor')) || sub === '人物'
  })
  const 姓氏表 = new Map()
  for (const p of 人物们) {
    const 题 = String(p.title || p.name || '').replace(/[（(].*$/, '').trim()
    for (const 姓 of 提取姓氏候选(题)) {
      if (!姓氏表.has(姓)) 姓氏表.set(姓, [])
      姓氏表.get(姓).push({ entry: p, name: 题 })
    }
  }
  const 冲突 = []
  for (const [姓, 组] of 姓氏表.entries()) {
    const 去重名 = Array.from(new Set(组.map((x) => x.name)))
    if (去重名.length < 2) continue
    for (const item of 组) {
      const kws = Array.isArray(item.entry.keywords)
        ? item.entry.keywords
        : (Array.isArray(item.entry.aliases) ? item.entry.aliases : [])
      if (kws.map((k) => String(k || '').trim()).includes(姓)) {
        冲突.push({
          姓氏: 姓,
          角色: item.name,
          同姓人物们: 去重名,
          建议: `「${item.name}」的关键词含共用姓氏「${姓}」，会与「${去重名.filter((x) => x !== item.name).join(' / ')}」误撞；建议改用全名或专属称呼。`,
        })
      }
    }
  }
  return 冲突
}

/* 检测已由导图 _事件信号运行.完成 托管但又额外重复建的 旗_Sxx_完成 / 旗_xxx_完成 变量（纯提醒） */
export function 检测导图冗余完成旗标(导图, 变量们) {
  if (!导图 || !Array.isArray(导图.节点) || !Array.isArray(变量们)) return []
  const 变量名集 = new Set(变量们.map((v) => String(v?.title || v?.name || v?.名 || '').trim()).filter(Boolean))
  const 冗余 = []
  for (const 节 of 导图.节点) {
    if (!节 || 节.类型 !== '支线') continue
    const 置位 = Array.isArray(节.置位) ? 节.置位 : []
    for (const f of 置位) {
      const s = String(f || '').trim()
      if (/^旗_.*完成$/.test(s) && 变量名集.has(s)) {
        冗余.push({ 节点: 节.id, 标题: 节.标题 || 节.id, 变量: s })
      }
    }
  }
  return 冗余
}

function 提取EJS可见模板文本(文本) {
  const s = String(文本 == null ? '' : 文本)
  if (!s.includes('<%')) return s.trim()
  return s
    .replace(/<%#[\s\S]*?%>/g, '')
    .replace(/<%[=-][\s\S]*?%>/g, '□')
    .replace(/<%[\s\S]*?%>/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/* 综合注意力与 Token 软体检（100% 软提醒，零阻断、零硬性条数限制） */
export function 评估注意力与Token体检({ 条目们 = [], 变量们 = [], 导图 = null, 档位 = 'standard', schemaCode = '' } = {}) {
  const 档 = 注意力舒适区参考[档位] || 注意力舒适区参考.standard
  const 启用条 = (Array.isArray(条目们) ? 条目们 : []).filter((e) => e && e.enabled !== false)

  const 常驻条 = 启用条.filter((e) => {
    const mode = String(e.trigger_mode || e.mode || e.delivery || '')
    const flags = Array.isArray(e.flags) ? e.flags : []
    return mode === 'always' || mode === 'constant' || flags.includes('always')
  })
  const 按需条 = 启用条.filter((e) => !常驻条.includes(e))
  // 仅统计真正进入 AI 选读目录（agent_tool / ondemand / EJS 动态控制器）的条目，排除纯关键词自动命中条目
  const 目录条 = 按需条.filter((e) => {
    const tMode = String(e.trigger_mode || e.mode || '')
    const rStrat = String(e.agent_read_strategy || e.read_strategy || '')
    const cMode = String(e.content_mode || e.content?.mode || '')
    const flags = Array.isArray(e.flags) ? e.flags : []
    if (rStrat === 'keyword') return false
    if (cMode === 'ejs' || tMode === 'agent_tool' || flags.includes('ondemand')) return true
    if (Array.isArray(e.keywords) && e.keywords.length > 0) return false
    return Boolean(e.agent_selection_hint || e.selection_hint || e.hint)
  })

  const 常驻总字 = 常驻条.reduce((sum, e) => sum + 提取EJS可见模板文本(e.content || e.正文 || e.body || '').length, 0)
  const 常驻估算Tok = 常驻条.reduce((sum, e) => sum + 估算Token(提取EJS可见模板文本(e.content || e.正文 || e.body || '')), 0)

  let 目录总字 = 0
  const 过长提示 = []
  for (const e of 目录条) {
    const title = String(e.title || e.标题 || '').trim()
    const hint = String(e.agent_selection_hint || e.selection_hint || e.hint || e.digest || '').trim()
    目录总字 += title.length + hint.length
    const 是系统生成提示 = /^studio-/.test(String(e.id || '')) || hint.startsWith('当前事件的起因、获准动作或完成判据') || hint.startsWith('当本轮出现已相识人物、或需要确认')
    if (!是系统生成提示 && hint.length > 档.单提示建议字数) {
      过长提示.push({ 标题: title, 字数: hint.length, 原提示: hint })
    }
  }
  const 目录估算Tok = Math.ceil(目录总字 * 0.72)

  const 启用变量 = (Array.isArray(变量们) ? 变量们 : []).filter((v) => v && v.enabled !== false)
  const 支线节点 = Array.isArray(导图?.节点) ? 导图.节点.filter((n) => n && n.类型 === '支线') : []
  const 同姓冲突 = 检测同姓单姓防撞(启用条)
  const 冗余旗标 = 检测导图冗余完成旗标(导图, 启用变量)
  const 手写门槛节点 = Array.isArray(导图?.节点)
    ? 导图.节点.filter((n) => n && n.门槛 && typeof n.门槛.ejs === 'string' && n.门槛.ejs.trim() && !n.门槛.条件 && !Array.isArray(n.门槛.条件们) && n.门槛.类型 !== '组合')
    : []

  const 提醒 = []
  // 常驻只看总字数/token，绝不按条数一刀切
  if (常驻总字 > 档.常驻建议字数) {
    提醒.push(`常驻正文共 ${常驻总字} 字（约 ${常驻估算Tok} tok），略高于「${档.名}」舒适建议（~${档.常驻建议字数} 字）；可按需把非每轮必读设定改为按需检索以省 Token。`)
  }
  if (目录总字 > 档.目录建议字数) {
    提醒.push(`按需设定目录（标题+查阅提示）共 ${目录总字} 字（约 ${目录估算Tok} tok），略高于舒适建议（~${档.目录建议字数} 字）；精简提示语可让模型检索更聚焦。`)
  }
  if (过长提示.length > 0) {
    提醒.push(`有 ${过长提示.length} 条按需设定的查阅提示超过 ${档.单提示建议字数} 字（如「${过长提示[0].标题}」${过长提示[0].字数} 字），建议压短到 15~30 字聚焦触发锚点。`)
  }
  if (启用变量.length > 档.变量建议数) {
    提醒.push(`当前暴露给模型的变量共 ${启用变量.length} 个（舒适建议约 ${档.变量建议数} 个以内）；纯事件进度优先复用导图 _事件信号运行 可显著减轻每轮状态维护压力。`)
  }
  if (冗余旗标.length >= 3) {
    提醒.push(`检测到 ${冗余旗标.length} 个支线完成旗标（如 ${冗余旗标.slice(0, 3).map((x) => x.变量).join('、')}），若仅为一次性去重，可复用导图内置「事件已完成」省去重复变量。`)
  }
  if (支线节点.length > 档.支线建议数) {
    提醒.push(`导图支线节点共 ${支线节点.length} 条（舒适建议约 ${档.支线建议数} 条以内），不影响正常游玩，但中长篇建议确保支线标题与查阅提示足够精炼。`)
  }
  if (同姓冲突.length > 0) {
    提醒.push(...同姓冲突.map((c) => c.建议))
  }
  if (手写门槛节点.length > 0) {
    提醒.push(`有 ${手写门槛节点.length} 个导图节点仅含手写门槛.ejs（如「${手写门槛节点[0].标题 || 手写门槛节点[0].id}」），建议改用结构化变量门槛以完全激活编译期 _事件信号运行 0 字节隐身。`)
  }

  const schema原字 = String(schemaCode || '').length
  const schema精简字 = schema原字 ? 精简Schema代码(schemaCode).length : 0

  return {
    档位: 档位,
    档位名: 档.名,
    统计: {
      常驻条数: 常驻条.length,
      常驻总字,
      常驻估算Tok,
      按需条数: 按需条.length,
      目录总字,
      目录估算Tok,
      过长提示数: 过长提示.length,
      变量总数: 启用变量.length,
      支线节点数: 支线节点.length,
      同姓冲突数: 同姓冲突.length,
      冗余旗标数: 冗余旗标.length,
      schema原字,
      schema精简字,
    },
    同姓冲突,
    过长提示,
    冗余旗标,
    提醒,
    摘要胶囊: `⚡ 注意力参考：常驻 ${常驻估算Tok} tok · 目录 ${目录总字} 字 · 变量 ${启用变量.length} 个${提醒.length ? `（${提醒.length} 条优化建议）` : '（很清爽）'}`,
  }
}

/* 手机端一键制卡 Step 6 无损自动整理：只做 0 损失消歧与套话清洗，绝不删条目、绝不硬截断 */
export function 手机端无损瘦身(条目们) {
  const list = Array.isArray(条目们) ? 条目们 : []
  const 冲突 = 检测同姓单姓防撞(list)
  const 已处理 = []
  if (冲突.length) {
    const 冲突图 = new Map()
    for (const c of 冲突) {
      if (!冲突图.has(c.角色)) 冲突图.set(c.角色, new Set())
      冲突图.get(c.角色).add(c.姓氏)
    }
    for (const e of list) {
      const 名 = String(e.title || e.name || '').replace(/[（(].*$/, '').trim()
      const 禁姓 = 冲突图.get(名)
      if (!禁姓 || !Array.isArray(e.keywords)) continue
      const 原 = e.keywords.slice()
      const 新 = 原.filter((k) => !禁姓.has(String(k || '').trim()))
      if (名 && !新.includes(名)) 新.unshift(名)
      const 变了 = 新.length !== 原.length || 新.some((v, idx) => v !== 原[idx])
      if (变了) {
        e.keywords = 新
        已处理.push(`已消歧「${名}」共用姓氏关键词`)
      }
    }
  }
  for (const e of list) {
    if (typeof e.agent_selection_hint === 'string' && e.agent_selection_hint) {
      e.agent_selection_hint = 无损清洗查阅提示(e.agent_selection_hint)
    }
    if (typeof e.selection_hint === 'string' && e.selection_hint) {
      e.selection_hint = 无损清洗查阅提示(e.selection_hint)
    }
  }
  return { 已处理 }
}
