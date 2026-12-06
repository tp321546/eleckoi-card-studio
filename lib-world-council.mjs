/* ============================================================
   lib-world-council.mjs · 世界构筑引擎契约校验 + 事务型断点多AI评审编排
   ------------------------------------------------------------
   吸收架构评审 6 条硬约束：
     1. 权威 40 种效果原子表与严格落点/参数/依赖校验（不做模糊近义替换）；
     2. 事务型断点状态机（jobId + generation + step + inputHash + 原子写盘 + 单写者锁）；
     3. 重试当前步仅复用输入未变的已提交步骤；全部重来创建新代次；
     4. 进度严格按已提交步骤推进，不虚构百分比；
     5. 明确区分「四角色独立交叉评审」与「轻快档单轮结构校验」，绝不冒充；
     6. 纯 ESM、零外部依赖，支持 Node 22+ 独立单测。
   ============================================================ */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'

/* ============================================================
   一、权威效果原子表（严格对齐 prototype/效果库.js 已接线 40 项）
   ============================================================ */
export const 效果原子表 = Object.freeze({
  /* 仅限招式 */
  伤害: { 落点: '招式', 时机: '出招命中', 必填: ['标签'], 参数: { 威力: [1, 999], 命中: [1, 100] }, 标签选项: ['物攻', '特攻', '物攻破法', '特攻破体', '真伤'] },
  连击: { 落点: '招式', 时机: '出招命中', 参数: { 次数: [1, 6] } },
  会心: { 落点: '招式', 时机: '出招命中', 参数: { 加: [0, 3], 倍: [0, 3] } },
  会心等级: { 落点: '招式', 时机: '出招命中', 隐藏: true, 参数: { 加: [1, 3] } },
  命中: { 落点: '招式', 时机: '出招命中', 参数: { 加减: [-0.5, 0.5] } },
  固定追加: { 落点: '招式', 时机: '出招命中', 参数: { 点: [1, 999] } },
  百分比伤害: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0.01, 0.3] } },
  吸血: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0, 1] } },
  自伤: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0, 1] } },
  回复: { 落点: '招式', 时机: '回合末', 参数: { 比: [0, 1] } },
  回灵: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0, 1] } },
  护盾: { 落点: '招式', 时机: '出招前', 参数: { 比: [0.01, 1], 值: [1, 9999] } },
  防御: { 落点: '招式', 时机: '出招前', 参数: { 比例: [0, 0.95] } },
  能力变化: { 落点: '招式', 时机: '出招命中', 必填: ['变化'] },
  附加状态: { 落点: '招式', 时机: '出招命中', 必填: ['状态'], 依赖: '状态表', 参数: { 概率: [0, 1] } },
  临时状态: { 落点: '招式', 时机: '出招命中', 隐藏: true, 必填: ['状态'], 依赖: '状态表', 参数: { 概率: [0, 1] } },
  换人: { 落点: '招式', 时机: '出招命中' },
  一击必杀: { 落点: '招式', 时机: '出招命中' },
  自爆: { 落点: '招式', 时机: '出招前' },
  天气: { 落点: '招式', 时机: '出招前', 必填: ['天气'], 依赖: '天气表' },
  场地: { 落点: '招式', 时机: '出招前', 必填: ['场地'], 依赖: '场地表' },
  无视免疫: { 落点: '招式', 时机: '出招命中' },
  禁疗: { 落点: '招式', 时机: '出招命中', 参数: { 回合: [1, 10] } },
  清空回复: { 落点: '招式', 时机: '出招命中' },
  无视增幅: { 落点: '招式', 时机: '出招命中', 参数: { 回合: [1, 10] } },

  /* 仅限外物（装备 / 功法 / 天赋） */
  护盾系数: { 落点: '外物', 时机: '持有时', 参数: { 系数: [0, 100] } },
  每回合回复: { 落点: '外物', 时机: '持有时', 参数: { 比: [0.005, 0.5] } },
  属性乘: { 落点: '外物', 时机: '持有时', 必填: ['目标'], 参数: { 倍: [0.2, 3] } },
  属性加: { 落点: '外物', 时机: '持有时', 必填: ['目标'], 参数: { 点: [-999, 999] } },
  增伤: { 落点: '外物', 时机: '持有时', 参数: { 比例: [0, 2] } },
  减伤: { 落点: '外物', 时机: '持有时', 参数: { 比例: [0, 0.9] } },
  阵法: { 落点: '外物', 时机: '持有时', 参数: { 每多一个: [0, 1] } },
  加速: { 落点: '外物', 时机: '持有时', 参数: { 倍: [1, 5] } },
  瞬移: { 落点: '外物', 时机: '持有时', 参数: { 固定档: [0, 4] } },
  福缘: { 落点: '外物', 时机: '持有时', 必填: ['档'], 档选项: ['微福', '小福', '厚福', '洪福', '天眷'] },
  保命: { 落点: '外物', 时机: '持有时' },

  /* 招式与外物/使用两用 */
  反伤: { 落点: '两者', 时机: '被打中', 参数: { 比: [0, 1] } },
  恢复灵力: { 落点: '两者', 时机: '使用', 参数: { 点: [0, 9999], 比: [0, 1] } },

  /* 仅限使用（丹药 / 消耗品） */
  经验效率: { 落点: '使用', 时机: '使用', 参数: { 倍: [1, 2.1], 剩余: [1, 99] } },
  解毒: { 落点: '使用', 时机: '使用' },
})

export const 世界体量底线表 = Object.freeze({
  starter: {
    名: '轻快起步',
    职业: 3, 招式: 12, 特殊规则招式: 2, 功法: 4, 装备: 8, 道具: 6, 状态: 4, 人物: 4, 地点: 4, 事件: 4,
  },
  standard: {
    名: '标准冒险',
    职业: 5, 招式: 24, 特殊规则招式: 5, 功法: 8, 装备: 18, 道具: 12, 状态: 6, 人物: 8, 地点: 6, 事件: 8,
  },
  rich: {
    名: '丰富大世界',
    职业: 8, 招式: 48, 特殊规则招式: 10, 功法: 16, 装备: 36, 道具: 24, 状态: 8, 人物: 14, 地点: 10, 事件: 12,
  },
})

export const 特殊规则效果集合 = new Set([
  '禁疗', '清空回复', '无视增幅', '无视免疫', '天气', '场地', '换人',
  '护盾', '防御', '反伤', '自伤', '吸血', '连击', '固定追加', '百分比伤害',
  '一击必杀', '自爆', '阵法', '保命', '瞬移', '加速', '护盾系数',
])

/* ============================================================
   二、严格效果原子校验器（绝不做模糊近义替换，不合法明确报错）
   ============================================================ */
export function 校验单条效果(效果, 落点, 世界上下文 = {}) {
  const 错 = []
  if (!效果 || typeof 效果 !== 'object') {
    return ['效果条目必须是对象']
  }
  const 类型 = String(效果.类型 || '').trim()
  const 规 = 效果原子表[类型]
  if (!规) {
    return [`未知效果类型「${类型 || '(空)'}」：不在引擎已接线的 40 种效果原子白名单内，拒绝静默忽略`]
  }
  const 期望落点 = String(落点 || '招式')
  const 允许 = 规.落点 === 期望落点 ||
    (规.落点 === '两者' && (期望落点 === '招式' || 期望落点 === '外物' || 期望落点 === '使用'))
  if (!允许) {
    错.push(`效果「${类型}」的引擎落点是「${规.落点}」，不能绑在「${期望落点}」上`)
  }
  if (Array.isArray(规.必填)) {
    for (const k of 规.必填) {
      const v = 效果[k]
      if (v == null || (typeof v === 'string' && !v.trim()) || (typeof v === 'object' && !Object.keys(v).length)) {
        错.push(`效果「${类型}」缺少必填参数「${k}」`)
      }
    }
  }
  if (规.标签选项 && 效果.标签 && !规.标签选项.includes(效果.标签)) {
    错.push(`效果「${类型}」的标签「${效果.标签}」非法，仅允许：${规.标签选项.join('/')}`)
  }
  if (规.档选项 && 效果.档 && !规.档选项.includes(效果.档)) {
    错.push(`效果「${类型}」的档位「${效果.档}」非法，仅允许：${规.档选项.join('/')}`)
  }
  if (规.参数) {
    for (const [k, [min, max]] of Object.entries(规.参数)) {
      if (效果[k] === undefined || 效果[k] === null || 效果[k] === '') continue
      const n = Number(效果[k])
      if (!Number.isFinite(n) || n < min || n > max) {
        错.push(`效果「${类型}」的参数「${k}=${效果[k]}」超出引擎合法区间 [${min}, ${max}]`)
      }
    }
  }
  if (规.依赖 === '状态表' && 效果.状态) {
    const 状态集 = 世界上下文.状态集 instanceof Set ? 世界上下文.状态集 : new Set()
    if (状态集.size > 0 && !状态集.has(String(效果.状态).trim())) {
      错.push(`效果「${类型}」引用了未在世界状态表定义的状态「${效果.状态}」`)
    }
  }
  if (规.依赖 === '天气表' && 效果.天气) {
    const 天气集 = 世界上下文.天气集 instanceof Set ? 世界上下文.天气集 : new Set()
    if (!天气集.has(String(效果.天气).trim())) {
      错.push(`效果「天气」依赖世界定义中的天气表，当前世界未定义天气「${效果.天气}」`)
    }
  }
  if (规.依赖 === '场地表' && 效果.场地) {
    const 场地集 = 世界上下文.场地集 instanceof Set ? 世界上下文.场地集 : new Set()
    if (!场地集.has(String(效果.场地).trim())) {
      错.push(`效果「场地」依赖世界定义中的场地表，当前世界未定义场地「${效果.场地}」`)
    }
  }
  return 错
}

export function 校验世界与招式契约(草案, { 档位 = 'starter' } = {}) {
  const 严重错 = []
  const 提醒 = []
  const 世界 = 草案?.世界定义 || {}
  const 状态集 = new Set((Array.isArray(世界.状态们) ? 世界.状态们 : []).map(x => String(x?.名 || x?.id || '').trim()).filter(Boolean))
  const 天气集 = new Set((Array.isArray(世界.天气们) ? 世界.天气们 : []).map(x => String(x?.名 || x?.id || x || '').trim()).filter(Boolean))
  const 场地集 = new Set((Array.isArray(世界.场地们) ? 世界.场地们 : []).map(x => String(x?.名 || x?.id || x || '').trim()).filter(Boolean))
  const 上下文 = { 状态集, 天气集, 场地集 }

  const 招式们 = Array.isArray(草案?.招式们) ? 草案.招式们 : []
  let 特殊规则招式数 = 0
  for (const m of 招式们) {
    const 名 = String(m?.名 || m?.id || '未命名招式')
    const 效果们 = Array.isArray(m?.效果) ? m.效果 : []
    if (效果们.some(e => 特殊规则效果集合.has(String(e?.类型 || '')))) 特殊规则招式数++
    for (const e of 效果们) {
      for (const err of 校验单条效果(e, '招式', 上下文)) {
        严重错.push(`招式「${名}」：${err}`)
      }
    }
  }
  for (const g of (Array.isArray(草案?.装备们) ? 草案.装备们 : []).concat(Array.isArray(草案?.功法们) ? 草案.功法们 : [])) {
    const 名 = String(g?.名 || g?.id || '未命名外物')
    for (const e of (Array.isArray(g?.效果) ? g.效果 : [])) {
      for (const err of 校验单条效果(e, '外物', 上下文)) {
        严重错.push(`外物「${名}」：${err}`)
      }
    }
  }
  for (const it of (Array.isArray(草案?.道具们) ? 草案.道具们 : [])) {
    const 名 = String(it?.名 || it?.id || '未命名道具')
    for (const e of (Array.isArray(it?.效果) ? it.效果 : [])) {
      const 落点 = 效果原子表[String(e?.类型 || '')]?.落点 === '招式' ? '招式' : '使用'
      for (const err of 校验单条效果(e, 落点, 上下文)) {
        严重错.push(`道具「${名}」：${err}`)
      }
    }
  }

  const 底线 = 世界体量底线表[档位] || 世界体量底线表.starter
  const 统计 = {
    职业: (Array.isArray(世界.职业表) ? 世界.职业表.length : 0) || (Array.isArray(草案?.职业们) ? 草案.职业们.length : 0),
    招式: 招式们.length,
    特殊规则招式: 特殊规则招式数,
    功法: Array.isArray(草案?.功法们) ? 草案.功法们.length : 0,
    装备: Array.isArray(草案?.装备们) ? 草案.装备们.length : 0,
    道具: Array.isArray(草案?.道具们) ? 草案.道具们.length : 0,
    状态: 状态集.size,
    人物: Array.isArray(草案?.人物们) ? 草案.人物们.length : 0,
    地点: Array.isArray(草案?.地点们) ? 草案.地点们.length : 0,
    事件: Array.isArray(草案?.事件们) ? 草案.事件们.length : 0,
  }
  if (草案?.模式 === 'create_new_world') {
    for (const [k, minVal] of Object.entries(底线)) {
      if (k === '名') continue
      if (统计[k] < minVal) {
        提醒.push(`${底线.名}体量偏少：${k} 当前 ${统计[k]}，建议 ≥ ${minVal}`)
      }
    }
  }
  return { ok: 严重错.length === 0, 严重错, 提醒, 统计 }
}

/* ============================================================
   三、事务型断点状态机（jobId + generation + step + inputHash）
   ============================================================ */
export const 手机制卡步骤表 = Object.freeze([
  { id: 'world_decision', 序号: 1, 标题: '判定世界构筑策略', 说明: '分析原文/想法，判定复用相似世界观扩展或全新造一个世界' },
  { id: 'world_architect', 序号: 2, 标题: '世界总架构师定骨架', 说明: '确立核心法则、成长体系、属性派生、元素克制、职业与地理势力' },
  { id: 'combat_designer', 序号: 3, 标题: '战斗与数值师造体系', 说明: '生成招式、功法、装备、道具、状态表与引擎可运行特殊规则招式' },
  { id: 'narrative_writer', 序号: 4, 标题: '叙事编剧写活人开场', 说明: '编写队友/对手/NPC、可玩地点事件导图与第一屏沉浸开场白' },
  { id: 'council_review', 序号: 5, 标题: '世界评审会交叉质检', 说明: '独立交叉审校设定与数值冲突、强制校验 40 种效果原子落点' },
  { id: 'commit_project', 序号: 6, 标题: '写入工程并完成体检', 说明: '落盘独立工作台工程、绑定手机友好前端并完成成品打包准备' },
])

export function 算输入指纹(payload) {
  return createHash('sha256').update(JSON.stringify(payload || {})).digest('hex').slice(0, 16)
}

function 原子写JSON(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = filePath + '.tmp.' + process.pid + '.' + Date.now()
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
  renameSync(tmp, filePath)
}

export function 创建事务任务仓(storeFile) {
  let 正在写 = false

  function 读取() {
    try {
      if (!existsSync(storeFile)) return null
      const j = JSON.parse(readFileSync(storeFile, 'utf8'))
      return j && typeof j === 'object' ? j : null
    } catch {
      return null
    }
  }

  function 新建任务({ 输入, 世界模式 = 'auto', 卡型 = 'auto', 档位 = 'standard', 开启深度评审 = true, 内置场景包 = '', 模型信息 = null }) {
    const 旧 = 读取()
    const generation = (旧 && Number.isInteger(旧.generation) ? 旧.generation : 0) + 1
    const params = { 输入, 世界模式, 卡型, 档位, 开启深度评审, 内置场景包 }
    const inputHash = 算输入指纹(params)
    const job = {
      jobId: 'mw_' + randomBytes(6).toString('hex'),
      generation,
      inputHash,
      status: 'running',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      params,
      modelInfo: 模型信息,
      currentStep: 手机制卡步骤表[0].id,
      completedSteps: [],
      steps: Object.fromEntries(手机制卡步骤表.map(s => [s.id, {
        id: s.id, 序号: s.序号, 标题: s.标题, status: 'pending', error: null, output: null, updatedAt: null,
      }])),
      councilNotes: [],
      error: null,
      resultProject: null,
      importedCharacter: null,
    }
    原子写JSON(storeFile, job)
    return job
  }

  function 提交步骤(jobId, generation, stepId, { status, output = undefined, error = null, councilNote = '', 重置后续 = false }) {
    if (正在写) throw new Error('任务状态正被写入，请稍后重试')
    正在写 = true
    try {
      const cur = 读取()
      if (!cur || cur.jobId !== jobId || cur.generation !== generation) {
        return { accepted: false, reason: 'stale_generation' }
      }
      const st = cur.steps[stepId]
      if (!st) return { accepted: false, reason: 'unknown_step' }
      st.status = status
      st.error = error
      if (output !== undefined) st.output = output
      st.updatedAt = new Date().toISOString()
      if (councilNote) {
        cur.councilNotes = [...(cur.councilNotes || []), { stepId, 标题: st.标题, 摘要: councilNote, at: st.updatedAt }]
      }
      if (status === 'error' && 重置后续) {
        const 失效步骤 = 手机制卡步骤表.slice(st.序号 - 1).map(s => s.id)
        st.output = null
        for (const id of 失效步骤.slice(1)) {
          Object.assign(cur.steps[id], { status: 'pending', error: null, output: null, updatedAt: null })
        }
        cur.councilNotes = (cur.councilNotes || []).filter(note => !失效步骤.includes(note.stepId))
        cur.resultProject = null
      }
      cur.completedSteps = 手机制卡步骤表.filter(s => cur.steps[s.id]?.status === 'done').map(s => s.id)
      if (status === 'error') {
        cur.status = 'error'
        cur.currentStep = stepId
        cur.error = { stepId, 序号: st.序号, 标题: st.标题, ...(typeof error === 'object' && error ? error : { message: String(error || '步骤执行失败') }) }
      } else if (status === 'done') {
        if (stepId === 'commit_project') cur.resultProject = st.output
        cur.error = null
        const nextStep = 手机制卡步骤表.find(s => cur.steps[s.id]?.status !== 'done')
        if (nextStep) {
          cur.currentStep = nextStep.id
          cur.status = 'running'
        } else {
          cur.currentStep = null
          cur.status = 'done'
        }
      } else if (status === 'running') {
        cur.status = 'running'
        cur.currentStep = stepId
        cur.error = null
      }
      cur.updatedAt = new Date().toISOString()
      原子写JSON(storeFile, cur)
      return { accepted: true, job: cur }
    } finally {
      正在写 = false
    }
  }

  function 标记交付结果(jobId, generation, patch) {
    const cur = 读取()
    if (!cur || cur.jobId !== jobId || cur.generation !== generation) return null
    Object.assign(cur, patch, { updatedAt: new Date().toISOString() })
    原子写JSON(storeFile, cur)
    return cur
  }

  function 可续跑步骤列表(job, inputHash) {
    if (!job || job.inputHash !== inputHash) return []
    const ok = []
    for (const s of 手机制卡步骤表) {
      if (job.steps[s.id]?.status === 'done' && job.steps[s.id]?.output != null) ok.push(s.id)
      else break
    }
    return ok
  }

  return { 读取, 新建任务, 提交步骤, 标记交付结果, 可续跑步骤列表 }
}

/* ============================================================
   四、多角色提示词构造器与 JSON 提取器
   ============================================================ */
export function 提取JSON(text) {
  const s = String(text || '').trim()
  if (!s) throw new Error('模型返回内容为空')
  try { return JSON.parse(s) } catch {}
  const m = /```(?:json)?\s*([\s\S]*?)```/i.exec(s)
  if (m) {
    try { return JSON.parse(m[1].trim()) } catch {}
  }
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a >= 0 && b > a) {
    return JSON.parse(s.slice(a, b + 1))
  }
  throw new Error('模型输出未包含合法 JSON 对象')
}

export function 构造效果原子速查文本() {
  const 招式 = [], 外物 = [], 两者 = [], 使用 = []
  for (const [k, v] of Object.entries(效果原子表)) {
    if (v.隐藏) continue
    const desc = v.标签选项 ? `${k}(必填标签:${v.标签选项.join('/')})`
      : v.依赖 ? `${k}(需世界定义${v.依赖})`
      : k
    if (v.落点 === '招式') 招式.push(desc)
    else if (v.落点 === '外物') 外物.push(desc)
    else if (v.落点 === '两者') 两者.push(desc)
    else 使用.push(desc)
  }
  return [
    '【引擎真实效果原子白名单（严禁编造表外类型，严禁错放落点）】',
    `· 招式落点：${招式.join('、')}`,
    `· 外物（装备/功法）落点：${外物.join('、')}`,
    `· 招式/外物两用：${两者.join('、')}`,
    `· 使用（丹药/消耗品）落点：${使用.join('、')}`,
  ].join('\n')
}

export function 构造步骤提示词(stepId, ctx) {
  const { 输入, 世界模式, 卡型, 档位, 内置场景包 = '', 前置 = {} } = ctx
  const 底线 = 世界体量底线表[档位] || 世界体量底线表.standard
  const 原子表文 = 构造效果原子速查文本()
  const 场景包偏好 = 内置场景包 && 内置场景包 !== 'none'
    ? `用户选择了内置场景包「${内置场景包}」。原文地点照常保留，内置地图由工作台另行挂载。`
    : ''

  if (stepId === 'world_decision') {
    return {
      system: '你是【世界总架构师·立项组】。根据用户的故事/设想，准确决策应当复用相似世界观扩展还是全新造一个世界，严格只输出一个 JSON 对象，不要附加任何解释。',
      prompt: [
        `用户偏好：世界模式=${世界模式}（auto 表示由你判断，expand_similar 表示强制相似世界观扩展，create_new_world 表示强制全新造世界），卡型偏好=${卡型}，体量档位=${底线.名}。`,
        ...(场景包偏好 ? [场景包偏好] : []),
        `用户原文/想法：\n${输入.slice(0, 6000)}`,
        '',
        '请输出严格 JSON：',
        '{',
        '  "mode": "expand_similar" 或 "create_new_world",',
        '  "cardType": "generic"|"cultivation"|"galgame"|"pokemon"|"plain",',
        '  "baseArchetype": "修仙"|"通用战斗"|"现代校园Galgame"|"宝可梦"|"纯剧情"|"原创全新世界",',
        '  "workName": "简短好记的作品/角色卡名（2~12字）",',
        '  "tagline": "一句话卖点",',
        '  "reason": "为什么选扩展或全新创世（40~100字）",',
        '  "coreThemes": ["核心关键词1", "核心关键词2", "核心关键词3"]',
        '}',
      ].join('\n'),
    }
  }

  if (stepId === 'world_architect') {
    const 决策 = 前置.world_decision || {}
    return {
      system: '你是【世界总架构师】。负责确立清晰、自洽、可运行的世界法则与 eleckoi.free-world 骨架。严格只输出合法 JSON。',
      prompt: [
        `立项决策：${JSON.stringify(决策)}`,
        ...(场景包偏好 ? [场景包偏好] : []),
        `体量要求（${底线.名}）：职业 ≥ ${底线.职业}、状态 ≥ ${底线.状态}、地点 ≥ ${底线.地点}。`,
        `用户原文/想法：\n${输入.slice(0, 4000)}`,
        '',
        '输出严格 JSON：',
        '{',
        '  "summary": "世界总纲（200~400字，精炼可直接做常驻设定）",',
        '  "世界定义": {',
        '    "格式": "eleckoi.free-world", "版本": 1, "id": "world_slug", "名": "世界名", "一句话": "...",',
        '    "成长": { "方式": "等级", "下限": 1, "上限": 60, "段们": [{"名":"...","层":15}], "每级点数": 3 },',
        '    "属性们": [{"名":"力量","组":"核心","初值":10,"最小":1,"最大":9999,"说明":"..."}],',
        '    "派生们": [{"键":"生命","名":"生命","从":[{"属性":"体质","系数":10}]}],',
        '    "元素们": ["..."],',
        '    "克制们": [{"攻":"...","受":"...","倍":2}],',
        '    "状态们": [{"id":"...","名":"...","类型":"负面","每回合":{"固定":null,"比例":0.06,"递增":null},"属性乘":{},"禁行动":false,"可叠":true,"层上限":5,"可感知":"..."}],',
        '    "天气们": [{"id":"...","名":"...","说明":"..."}],',
        '    "场地们": [{"id":"...","名":"...","说明":"..."}],',
        '    "职业表": [{"名":"...","定位":"...","主属性":["..."],"说明":"..."}],',
        '    "品阶": [{"名":"普通"},{"名":"精良"},{"名":"稀有"},{"名":"史诗"}],',
        '    "红线": {"层数上限":5,"单回合掉血":0.3,"连控免疫":2,"属性乘":{"小":0.2,"大":3}}',
        '  },',
        '  "地点们": [{"id":"loc_1","名":"...","简介":"...","连通":["loc_2"]}],',
        '  "核心规则说明": "供玩家与后续编剧遵循的 3~5 条世界硬规则"',
        '}',
      ].join('\n'),
    }
  }

  if (stepId === 'combat_designer') {
    const 架构 = 前置.world_architect || {}
    const 实际卡型 = 前置.world_decision?.cardType || 卡型
    const 修仙 = 实际卡型 === 'cultivation'
    return {
      system: '你是【战斗与数值设计师】。你设计的每一条招式、功法、装备、道具都必须使用引擎真实效果原子与正确落点，严禁编造白名单外效果！严格只输出合法 JSON。',
      prompt: [
        `世界骨架摘要：${JSON.stringify({ 名: 架构.世界定义?.名, 元素们: 架构.世界定义?.元素们, 属性们: (架构.世界定义?.属性们 || []).map(x => x.名), 状态们: (架构.世界定义?.状态们 || []).map(x => x.名), 天气们: (架构.世界定义?.天气们 || []).map(x => x.名), 场地们: (架构.世界定义?.场地们 || []).map(x => x.名), 职业表: 架构.世界定义?.职业表 })}`,
        `体量底线（${底线.名}）：招式 ≥ ${底线.招式}（其中特殊规则类招式 ≥ ${底线.特殊规则招式}）、功法 ≥ ${底线.功法}、装备 ≥ ${底线.装备}、道具 ≥ ${底线.道具}。`,
        `本卡类型：${实际卡型}。Galgame、纯剧情和宝可梦的招式们、功法们、装备们、道具们全部输出空数组，以上战斗体量底线只用于通用战斗和修仙。`,
        ...(修仙 ? [
          `用户原文和设想：\n${输入.slice(0, 3000)}`,
          '修仙招式的正式元素为金、木、水、火、土。招式顶层「谁」填写获授该招式的具名战斗人物，名称与「战斗人物们」中的「名」完全一致；职业只能写在「所属职业」。只有作者明确要求所有角色共享该招式时可填「全体」。',
          '修仙输出「战斗人物们」，以原文角色与作品设定为准，列出需要注册的具名人物。示例姓名请按作品替换。效果对象的「目标」按具体效果填写（如负面状态填「敌方」），它与决定谁会使用招式的顶层「谁」无关。',
        ] : []),
        原子表文,
        '关键硬规则：',
        '1. 每条伤害型招式的 效果 数组中，若含 { "类型": "伤害" }，必须带 "标签"（物攻/特攻/物攻破法/特攻破体/真伤之一）与 "威力"、"命中"；',
        '2. 特殊规则招式用 禁疗/清空回复/无视增幅/无视免疫/护盾/防御/反伤/自伤/吸血/连击/固定追加/百分比伤害/换人/天气/场地 组合；',
        '3. 瞬移/加速/阵法/保命/护盾系数/属性加/属性乘/增伤/减伤/每回合回复/福缘 只能绑在 功法们 或 装备们（外物落点）上，绝不能放在 招式们 里；',
        '4. 附加状态 只能引用上面 世界骨架摘要 里已定义的 状态名。',
        '5. 通用战斗的世界若未登记灵力，用 0 消耗。复合招式在效果支持「目标」参数时填明「自身」或「敌方」。',
        '6. 修仙功法给出正式品阶、满层和「满层被动」对象，含名与说明。修仙武器给出武器种类。',
        '7. 物品可使用引擎的正式能力字段，例如 {"能力":"消耗回血","参":{"口径":"固定","点":30}}。',
        '',
        '输出严格 JSON：',
        '{',
        ...(修仙 ? [
          '  "战斗人物们": [{"名":"林遥"}],',
          '  "招式们": [{"id":"mv_1","名":"回风剑","谁":"林遥","所属职业":"剑修","元素":"金","品阶":"普通","消耗":0,"说明":"...","效果":[{"类型":"伤害","威力":65,"标签":"物攻","命中":100},{"类型":"附加状态","状态":"流血","概率":0.3,"目标":"敌方"}]}],',
        ] : ['  "招式们": [{"id":"mv_1","名":"...","所属职业":"...","元素":"...","品阶":"普通","消耗":0,"说明":"...","效果":[{"类型":"伤害","威力":65,"标签":"物攻","命中":100}]}],']),
        '  "功法们": [{"id":"art_1","名":"...","品阶":"精良","说明":"...","效果":[{"类型":"属性加","目标":"力量","点":8}]}],',
        '  "装备们": [{"id":"eq_1","名":"...","部位":"武器"|"防具"|"饰品","品阶":"精良","说明":"...","效果":[{"类型":"增伤","比例":0.15}]}],',
        '  "道具们": [{"id":"it_1","名":"...","类型":"恢复"|"战术"|"成长","说明":"...","效果":[{"类型":"恢复灵力","点":50,"比":0}]}]',
        '}',
      ].join('\n'),
    }
  }

  if (stepId === 'narrative_writer') {
    const 决策 = 前置.world_decision || {}
    const 架构 = 前置.world_architect || {}
    const 战斗 = 前置.combat_designer || {}
    return {
      system: '你是【叙事与活人编剧】。所有人物都不是复读设定的对话机器：写台词和开场前必须先入戏，保留口语呼吸感、真实情绪与克制留白，拒绝油滑金句腔与电报短句。所有世界观舞台、角色称呼举例、演法规则与输出格式例句必须 100% 使用当前作品自己的角色与时代设定，严禁照抄任何其他作品的人名、校名、社团或跨时代道具。严格只输出合法 JSON。',
      prompt: [
        `作品：${决策.workName || '未命名'}（${决策.tagline || ''}）`,
        `世界总纲：${架构.summary || ''}`,
        `地点清单：${JSON.stringify(架构.地点们 || [])}`,
        `已有流派/代表招式参考：${JSON.stringify((战斗.招式们 || []).slice(0, 8).map(m => m.名))}`,
        ...(决策.cardType === 'cultivation' ? [`已具名的战斗人物：${JSON.stringify(战斗.战斗人物们 || [])}。在「人物们」中逐一登记其确切姓名；若其中一人是已明确具名的玩家角色，可用「玩家名」登记。`] : []),
        `体量底线：核心人物/队友/对手 ≥ ${底线.人物}，可玩事件 ≥ ${底线.事件}。`,
        `用户原始素材：\n${输入.slice(0, 3500)}`,
        '',
        '输出严格 JSON：',
        '{',
        '  "简介": "吸引玩家的一段简介（80~180字）",',
        '  "玩家身份": "开局玩家扮演谁、身处何地、手头有什么",',
        ...(决策.cardType === 'cultivation' ? ['  "玩家名": "按作品明确给出的玩家角色姓名，未具名时留空",'] : []),
        '  "开场白": "默认主开场（350~650字，建立地点/人物/当下变化，最后留给玩家自由决定，末行附 @@O 行动一｜行动二｜行动三@@）",',
        '  "开场白列表": [{"标题":"主开场标题","正文":"同上完整第一屏沉浸开场（350~650字）"}],',
        '  "// 开场白数量原则": "按玩家需求与题材自然决定 1~3 条：单主角/明确单线精写 1 条即可；若玩家提到多种身份/路线/阵营、或属同人改编（如原著主角线+转校生线）/多线 Galgame / 开放世界 RPG，再设 2~3 条视角或切入点真正不同的开场白，绝不强凑同质化开场；建角页会在 >=2 条时自动展示开场选择器。",',
        '  "人物们": [{"名":"...","定位":"队友"|"对手"|"关键NPC","常驻地点":"...","关键词":["名","常驻地点"],"性格与顾虑":"...","代表台词":"...","正文":"150~260字完整人物设定"}],',
        '  "事件们": [{"id":"ev_1","名":"...","地点":"...","起因":"...","经过":"...","结果":"...","可选行动":["...","..."]}],',
        '  "变量们": [{"名":"当前地点","类型":"text","初值":"...","说明":"当前所在地点"},{"名":"金币","类型":"number","初值":100,"说明":"通用货币"}]',
        '}',
      ].join('\n'),
    }
  }

  if (stepId === 'council_review') {
    const 决策 = 前置.world_decision || {}
    const 架构 = 前置.world_architect || {}
    const 战斗 = 前置.combat_designer || {}
    const 叙事 = 前置.narrative_writer || {}
    const 草案 = {
      模式: 决策.mode,
      世界定义: 架构.世界定义,
      招式们: 战斗.招式们,
      功法们: 战斗.功法们,
      装备们: 战斗.装备们,
      道具们: 战斗.道具们,
      人物们: 叙事.人物们,
      地点们: 架构.地点们,
      事件们: 叙事.事件们,
    }
    const 硬检 = 校验世界与招式契约(草案, { 档位 })
    return {
      system: '你是【世界评审会质检官】。请对世界总架构师、战斗与数值设计师、叙事编剧的产出做独立交叉评审，指出设定与数值冲突并直接给出修正补丁。严格只输出合法 JSON。',
      prompt: [
        `程序硬体检结果：${JSON.stringify(硬检)}`,
        `架构师摘要：${架构.summary || ''}`,
        `人物概览：${JSON.stringify((叙事.人物们 || []).map(c => ({ 名: c.名, 定位: c.定位, 常驻地点: c.常驻地点 })))}`,
        ...(决策.cardType === 'cultivation' ? [
          `修仙招式：${JSON.stringify(战斗.招式们 || [])}`,
          `修仙玩家姓名：${叙事.玩家名 || '未具名'}。按上方叙事人物和玩家姓名核对每条招式的顶层「谁」。fixedMoves 只给需要修正的完整招式条目，保留原 id 和其他未修改字段，不擅自改为「全体」。`,
        ] : [`招式样本：${JSON.stringify((战斗.招式们 || []).slice(0, 12))}`]),
        `开场白前 300 字：${String(叙事.开场白 || '').slice(0, 300)}`,
        原子表文,
        '',
        '请输出严格 JSON：',
        '{',
        '  "verdict": "pass" | "patched",',
        '  "councilDiscussion": ["架构师与数值师对齐意见...", "编剧与质检官复核意见..."],',
        '  "fixedMoves": [],',
        '  "fixedOpening": "",',
        '  "extraNotes": "给作者的一句话建议"',
        '}',
        '提示：若程序硬体检 严重错 非空，必须在 fixedMoves 中给出修复后的完整招式对象（按 id 替换）；若开场白缺少 @@O 选项或显得生硬，在 fixedOpening 给出润色版，否则留空字符串。',
      ].join('\n'),
    }
  }

  throw new Error('未知步骤：' + stepId)
}
