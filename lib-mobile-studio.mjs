/* ============================================================
   lib-mobile-studio.mjs · 手机极简 AI 工作台服务端路由模块
   ------------------------------------------------------------
   涵盖全部 /api/mobile/* 路由（全部强制本机同源鉴权）：
     1. 模型与思考：GET /api/mobile/models · POST /api/mobile/models/select
     2. 事务型世界构筑：GET /api/mobile/world-job · POST /api/mobile/world-job/{start,retry,reset}
     3. 已有卡无损读卡诊断与对话改卡：
        GET  /api/mobile/characters
        POST /api/mobile/characters/{load,diagnose,chat-edit,undo,import-new}
   绝不暴露 /native-update-*，绝不覆盖原角色卡！
   ============================================================ */

import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256')
    const s = createReadStream(filePath)
    s.on('data', chunk => h.update(chunk))
    s.on('error', reject)
    s.on('end', () => resolve(h.digest('hex')))
  })
}
import {
  世界体量底线表,
  手机制卡步骤表,
  手机制卡步骤元数据,
  校验世界与招式契约,
  自动修复世界与招式契约,
  创建事务任务仓,
  算输入指纹,
  剥离思考块,
  提取JSON,
  构造效果原子速查文本,
  构造步骤提示词,
  判定题材演法,
  是否需要战斗数值设计,
  加载跑团模块,
  自动纠偏与构建跑团包,
} from './lib-world-council.mjs'
import { 评估注意力与Token体检, 手机端无损瘦身 } from './lib-token-budget.mjs'
import { buildMobileCombatPatch, buildMobileGeneratedCombat } from './lib-mobile-combat.mjs'
import { 读内置语音包, 匹配角色声型, 校验配声卡年龄性别 } from './lib-tts-gateway.mjs'

const 改卡文件 = ['card.json', 'openings.json', 'variables.json', '世界定义.json', 'world-council-pack.json']

function 读可选原文(路径) {
  try { return readFileSync(路径, 'utf8') }
  catch (err) { if (err.code !== 'ENOENT') throw err; return null }
}

function 写原文(路径, 原文) {
  if (原文 === null) {
    try { unlinkSync(路径) } catch (err) { if (err.code !== 'ENOENT') throw err }
    return
  }
  const 临时 = 路径 + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(临时, 原文, 'utf8')
    renameSync(临时, 路径)
  } finally {
    if (existsSync(临时)) unlinkSync(临时)
  }
}

function 写JSON(路径, 对象) {
  写原文(路径, JSON.stringify(对象, null, 2) + '\n')
}

function 变量初值(v) {
  for (const 键 of ['initialValue', 'defaultValue', 'initial', 'default_value', 'initial_value', '初值']) {
    if (Object.hasOwn(v, 键)) return v[键]
  }
  return undefined
}

function 规范思考档(v) {
  if (v == null) return ''
  const s = String(v).trim()
  return s.length > 64 ? s.slice(0, 64) : s
}

function 规范思考选项列表(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  for (const item of raw) {
    if (typeof item === 'string') {
      const id = item.trim()
      if (seen.has(id)) continue
      seen.add(id)
      out.push({ id, label: id === '' ? '默认' : id })
    } else if (item && typeof item === 'object' && typeof item.id === 'string') {
      const id = item.id.trim()
      if (seen.has(id)) continue
      seen.add(id)
      out.push({
        id,
        label: (typeof item.label === 'string' && item.label) ? item.label : (id === '' ? '默认' : id),
        ...(typeof item.description === 'string' && item.description ? { description: item.description } : {}),
      })
    }
  }
  return out
}

function 匹配模型思考档(modelInfo, requested) {
  if (!modelInfo || !modelInfo.supportsThinking || !Array.isArray(modelInfo.thinkingOptions) || !modelInfo.thinkingOptions.length) {
    return { appliedThinking: '', appliedThinkingLabel: '' }
  }
  const opts = modelInfo.thinkingOptions
  const req = 规范思考档(requested)
  const hit = opts.find(o => o.id === req)
    || opts.find(o => o.id === (modelInfo.defaultThinking ?? ''))
    || opts[0]
  return {
    appliedThinking: hit ? hit.id : '',
    appliedThinkingLabel: hit ? hit.label : '',
  }
}

function 判直连兜底思考能力() {
  // 直连 OpenAI/Anthropic 兼容通道无宿主 resolveModelInfo，提供标准兼容思考档位；
  // 若上游端点不识别 reasoning_effort / thinking，server.mjs 调模型() 会自动剥离并无缝重试
  return {
    supportsThinking: true,
    defaultThinking: '',
    thinkingSource: 'compat',
    thinkingOptions: [
      { id: '', label: '默认' },
      { id: 'off', label: '关闭' },
      { id: 'low', label: 'Low' },
      { id: 'medium', label: 'Medium' },
      { id: 'high', label: 'High' },
      { id: 'max', label: 'Max' },
    ],
  }
}

function 挑降级思考档(modelInfo, currentThinking = '') {
  const 候选 = ['off', 'none', 'disabled', '', 'minimal', 'low']
  if (!modelInfo || !modelInfo.supportsThinking || !Array.isArray(modelInfo.thinkingOptions) || !modelInfo.thinkingOptions.length) {
    return ''
  }
  const opts = modelInfo.thinkingOptions
  for (const id of 候选) {
    if (opts.some(o => o.id === id) && id !== currentThinking) return id
  }
  const hit = 候选.find(id => opts.some(o => o.id === id))
  return hit !== undefined ? hit : (opts[0]?.id ?? '')
}

function 分类错因(err) {
  const msg = String(err?.message || err || '未知错误')
  const low = msg.toLowerCase()
  if (/429|rate|quota|额度|限流/.test(low)) {
    return { code: 'RATE_LIMIT', category: '额度不足或限流', message: msg, hint: '稍等片刻点「重试当前步骤」，或切到另一个模型。' }
  }
  if (/timeout|abort|超时/.test(low)) {
    return { code: 'TIMEOUT', category: '模型响应超时', message: msg, hint: '点「重试当前步骤」续跑，或把体量档调轻一档 / 降低思考强度。' }
  }
  if (/eacces|eperm|enoent|enospc|ebusy|erofs|emfile|permission denied|syscall|\blink\s+'|\brename\s+'/.test(low)) {
    return { code: 'FS_ERROR', category: '本地文件写入异常', message: msg, hint: '这是本机存储或权限写入报错，不是模型问题；请更新到最新版插件后点「重试当前步骤」。' }
  }
  if (/401|403|auth|api[_ ]?key|钥匙|未配置提供方/.test(low)) {
    return { code: 'AUTH', category: '模型凭据或权限异常', message: msg, hint: '请去手机 ElecKoi 底部「模型」页确认已填入有效 API Key 并启用该模型。' }
  }
  if (err?.code === 'THINKING_TRUNCATED' || /仅输出了思考过程|思考过程未结束/.test(msg)) {
    return { code: 'THINKING_LIMIT', category: '思考过长未输出正文', message: msg, hint: '可在顶部模型栏将思考档位调为「关闭 / Low / 默认」，或直接点「重试当前步骤」（重试会自动压缩思考）。' }
  }
  if (err?.code === 'BAD_JSON' || /(?:invalid|unexpected|parse|syntax).{0,24}json|json.{0,24}(?:解析|格式|错误|对象|缺少|syntax|error)|未包含合法\s*json|模型返回(?:内容)?为空|模型返回空内容|模型返回.{0,12}格式|解析失败/.test(low)) {
    return { code: 'BAD_JSON', category: '模型返回格式异常', message: msg, hint: '点「重试当前步骤」自动按降级思考续跑，或在顶部切换另一个模型。' }
  }
  if (/效果|落点|红线|契约/.test(low)) {
    return { code: 'CONTRACT', category: '引擎契约校验未通过', message: msg, hint: '点「重试当前步骤」让 AI 自动按引擎白名单修正。' }
  }
  return { code: 'STEP_ERROR', category: '执行出错', message: msg, hint: '点「重试当前步骤」从当前步续跑，或点「全部重来」。' }
}

export function 创建手机工作台路由(deps) {
  const {
    HERE,
    json,
    T28本机请求,
    读原生助手目录,
    读ElecKoi模型解析,
    调角色资产桥,
    调模型,
    getProjectContext,
    loadCardData,
    saveCardData,
    captureMobileEntries,
    restoreMobileEntries,
    getProjectRevision,
    verifyMobileImport,
    createAndSwitchProject,
    importCardIntoNewProject,
    exportCurrentProjectAsNativeZip,
    保存跑团一键交付,
    下载跑团一键交付,
    副本名,
    writeCharacterBundle,
    mountBuiltinSeasonalPack,
  } = deps

  const prefsPath = join(HERE, 'mobile-ai-prefs.json')
  const jobStore = 创建事务任务仓(join(HERE, 'mobile-world-job.json'))
  let activeRun = null
  let loadingCharacter = false
  const busyProjects = new Set()

  function 当前匹配项目(名称, 原工程 = null, 实例 = 原工程?.projectInstance) {
    const ctx = getProjectContext()
    if (typeof 名称 !== 'string' || !名称 || 名称 !== ctx.PROJ_NAME || 实例 !== ctx.projectInstance || !existsSync(ctx.VAULT)
      || (原工程 && (ctx.VAULT !== 原工程.VAULT || ctx.generation !== 原工程.generation))) {
      const err = new Error('当前工程已切换，请重新载入目标工程')
      err.httpStatus = 409
      throw err
    }
    return ctx
  }

  function 工程忙() {
    const err = new Error('该工程正在改卡、撤销或另存，请稍后重试')
    err.httpStatus = 409
    throw err
  }

  function 捕获改卡原文(ctx) {
    return {
      files: Object.fromEntries(改卡文件.map(名称 => [名称, 读可选原文(join(ctx.VAULT, 名称))])),
      entries: captureMobileEntries(ctx.VAULT),
    }
  }

  function 恢复改卡原文(ctx, 原文, internalRollback = false) {
    if (!Array.isArray(原文?.entries) || !改卡文件.every(名称 => 原文?.files?.[名称] === null || typeof 原文?.files?.[名称] === 'string')) {
      throw new Error('撤销原文记录缺失或不完整')
    }
    for (const 名称 of 改卡文件) {
      const 路径 = join(ctx.VAULT, 名称)
      if (读可选原文(路径) !== 原文.files[名称]) 写原文(路径, 原文.files[名称])
    }
    restoreMobileEntries(ctx.VAULT, 原文.entries, internalRollback)
  }

  function 改卡指纹(原文) {
    return createHash('sha256').update(JSON.stringify(原文)).digest('hex')
  }

  function 工程指纹(ctx) {
    return getProjectRevision?.(ctx) ?? 改卡指纹(捕获改卡原文(ctx))
  }

  function 检查工程未改(ctx, 指纹) {
    当前匹配项目(ctx.PROJ_NAME, ctx)
    if (工程指纹(ctx) !== 指纹) {
      const err = new Error('工程内容在等待期间已变更，请核对当前内容后重试')
      err.httpStatus = 409
      throw err
    }
  }

  function 撤销路径(ctx) {
    return join(ctx.PROJECT, 'backups', 'mobile-last-undo.json')
  }

  function 可撤销(ctx) {
    const 原文 = 读可选原文(撤销路径(ctx))
    if (原文 === null) return false
    let snap
    try { snap = JSON.parse(原文) } catch { return false }
    return snap?.version === 2 && snap.afterHash === 改卡指纹(捕获改卡原文(ctx))
  }

  function 拟改正文(data, patch, entryIndex) {
    const changes = []
    const warnings = []
    const update = {}
    // 节选只支持原文唯一匹配的局部替换。不得把节选误当整段正文写回。
    function 改文(原文, 新文, 已展示, 局部, 标题) {
      if (局部 != null) {
        const { from, to } = 局部
        if (typeof from === 'string' && from && typeof to === 'string' && 已展示?.includes(from)
          && 原文.indexOf(from) === 原文.lastIndexOf(from)) return 原文.replace(from, () => to)
        warnings.push(标题 + '的替换片段无法唯一定位，已保留原文。')
        return null
      }
      if (typeof 新文 !== 'string') return null
      if (原文 && 原文 !== 已展示) {
        warnings.push(标题 + '仅提供了节选，已阻止整段覆盖。请指定需要替换的原句。')
        return null
      }
      return 新文
    }
    const card = { ...data.card }
    for (const [键, 标签] of [['name', '角色名称'], ['description', '角色简介']]) {
      const value = 键 === 'description'
        ? 改文(String(card.description || ''), patch.cardPatch?.description, String(card.description || '').slice(0, 1400), patch.descriptionReplace, 标签)
        : patch.cardPatch?.[键]
      if (typeof value !== 'string' || (键 === 'name' && !value.trim()) || value.trim() === (card[键] || '')) continue
      card[键] = value.trim()
      update.card = card
      changes.push('更新' + 标签)
    }

    const openings = Array.isArray(data.openings) ? data.openings.slice() : []
    const content = typeof patch.openingContent === 'string' ? patch.openingContent.trim() : ''
    if (content || patch.openingReplace) {
      const byId = typeof patch.openingId === 'string' && patch.openingId ? openings.findIndex(o => o.id === patch.openingId) : null
      const byIndex = patch.openingIndex ?? null
      const index = byId ?? byIndex ?? (openings.length === 1 ? 0 : -1)
      if (!openings.length && content && byId === null && (byIndex === null || byIndex === 0)) {
        update.openings = [{ id: 'opening-main', title: '默认开场', content, isDefault: true }]
        changes.push('新增默认开场白')
      } else if (!Number.isInteger(index) || !openings[index] || (byId !== null && byIndex !== null && byId !== byIndex)) {
        warnings.push('开场目标不明确或已不存在，请明确开场名称后重试。')
      } else {
        const old = String(openings[index].content || '')
        const next = 改文(old, content, old.slice(0, 1400), patch.openingReplace, '开场白')
        if (next?.trim() && next !== old) {
          openings[index] = { ...openings[index], content: next }
          update.openings = openings
          changes.push('更新开场白「' + (openings[index].title || index + 1) + '」')
        }
      }
    }

    if (patch.newOpening && typeof patch.newOpening === 'object') {
      const title = typeof patch.newOpening.title === 'string' ? patch.newOpening.title.trim() : ''
      const content = typeof patch.newOpening.content === 'string' ? patch.newOpening.content.trim() : ''
      if (title && content && !openings.some(o => o.title === title)) {
        const items = update.openings || openings
        update.openings = [...items, { id: 'opening-' + randomUUID(), title, content, ...(!items.length ? { isDefault: true } : {}) }]
        changes.push(`新增开场白「${title}」`)
      } else {
        warnings.push('新增开场白需要不同的标题和有效正文。')
      }
    }

    const originals = data.entries || []
    const changedEntries = []
    const touched = new Set()
    for (const item of Array.isArray(patch.upsertEntries) ? patch.upsertEntries : []) {
      if (!item || typeof item !== 'object') continue
      const title = typeof item.title === 'string' ? item.title.trim() : ''
      const content = typeof item.content === 'string' ? item.content : null
      const id = typeof item.id === 'string' ? item.id.trim() : ''
      const matches = originals.filter(e => id ? (e.id === id || e._raw?.id === id) : e.title === title)
      if (matches.length > 1 || (id && !matches.length)) {
        warnings.push(`设定条目「${title || id}」的目标不存在或不唯一。`)
        continue
      }
      const previous = matches[0]
      const key = previous?.file || previous?.short || title
      if (touched.has(key)) {
        warnings.push(`设定条目「${title || id}」有重复改动，已保留第一项。`)
        continue
      }
      if (!previous && (!title || !content?.trim())) continue
      const updated = previous ? { id: previous.id, short: previous.short, file: previous.file, title: previous.title } : { title }
      if (title) updated.title = title
      const next = previous ? 改文(previous.content, content,
        entryIndex.find(e => e.id === previous.id)?.excerpt, item.replace, '条目「' + previous.title + '」') : content
      if (next !== null) updated.content = next
      if (['constant', 'ondemand'].includes(item.mode)) updated.mode = item.mode
      if (Array.isArray(item.keywords) && item.keywords.every(k => typeof k === 'string')) updated.keywords = item.keywords
      if (!previous && typeof item.category === 'string') updated.category = item.category
      if (previous && updated.title === previous.title && (next === null || next === previous.content)
        && (updated.mode === undefined || updated.mode === previous.mode)
        && (updated.keywords === undefined || JSON.stringify(updated.keywords) === JSON.stringify(previous.keywords))) continue
      changedEntries.push(updated)
      touched.add(key)
      changes.push(`${previous ? '更新' : '新增'}设定条目「${updated.title}」`)
    }
    if (changedEntries.length) update.entries = changedEntries
    return { update, changes, warnings }
  }

  function 读偏好() {
    try {
      if (!existsSync(prefsPath)) return { provider: '', model: '', thinking: '' }
      const j = JSON.parse(readFileSync(prefsPath, 'utf8'))
      return {
        provider: String(j?.provider || ''),
        model: String(j?.model || ''),
        thinking: 规范思考档(j?.reasoningEffort !== undefined ? j.reasoningEffort : j?.thinking),
      }
    } catch {
      return { provider: '', model: '', thinking: '' }
    }
  }

  function 合并偏好(patch) {
    const cur = 读偏好()
    const modelChanged = (patch.provider !== undefined && String(patch.provider || '').trim() !== cur.provider)
      || (patch.model !== undefined && String(patch.model || '').trim() !== cur.model)
    const rawThink = patch.reasoningEffort !== undefined ? patch.reasoningEffort : patch.thinking
    const next = {
      provider: patch.provider !== undefined ? String(patch.provider || '').trim() : cur.provider,
      model: patch.model !== undefined ? String(patch.model || '').trim() : cur.model,
      thinking: rawThink !== undefined ? 规范思考档(rawThink) : (modelChanged ? '' : cur.thinking),
    }
    return next
  }

  async function 拉取可用模型清单(pref = 读偏好()) {
    const hostList = []
    let hostOk = false
    let hostError = ''
    let hostDefault = null
    let unavailableProviders = []
    try {
      const r = await 读原生助手目录()
      unavailableProviders = Array.isArray(r?.unavailableProviders) ? r.unavailableProviders : []
      if (r && r.ok && Array.isArray(r.models)) {
        hostOk = true
        hostDefault = r.default
        for (const m of r.models) {
          const opts = 规范思考选项列表(m.thinkingOptions)
          const supportsThinking = !!m.supportsThinking && opts.length > 0
          const defaultThinking = typeof m.defaultThinking === 'string'
            ? m.defaultThinking
            : (opts[0]?.id ?? '')
          hostList.push({
            provider: m.provider,
            model: m.model,
            label: m.label || m.model,
            providerLabel: m.providerLabel || m.provider,
            channel: 'host',
            supportsThinking,
            defaultThinking: supportsThinking ? defaultThinking : '',
            thinkingOptions: supportsThinking ? opts : [],
            reasoning: m.reasoning || null,
          })
        }
      } else {
        hostError = String(r?.原因 || '宿主模型目录未就绪')
      }
    } catch (e) {
      hostError = e.message || '读取宿主模型失败'
    }

    const directList = []
    try {
      const parsed = 读ElecKoi模型解析(true)
      if (parsed && Array.isArray(parsed.候选)) {
        for (const c of parsed.候选) {
          if (!c.baseURL || !c.key) continue
          const models = (Array.isArray(c.模型) && c.模型.length ? c.模型 : (c.默认模型 ? [c.默认模型] : []))
          for (const mid of models) {
            const caps = 判直连兜底思考能力()
            directList.push({
              provider: c.名,
              model: mid,
              label: mid,
              providerLabel: c.显示名 || c.名,
              channel: 'direct',
              baseURL: c.baseURL,
              key: c.key,
              要会话头: !!c.要会话头,
              ...caps,
            })
          }
        }
      }
    } catch {}

    const all = [...hostList, ...directList]
    const visibleModels = [...hostList, ...directList.filter(item =>
      !hostList.some(host => host.provider === item.provider && host.model === item.model))]
    const selected = pref.provider || pref.model
      ? all.find(item => item.provider === pref.provider && item.model === pref.model)
      : hostList.find(item => item.provider === hostDefault?.provider && item.model === hostDefault?.model) || all[0]
    const matched = 匹配模型思考档(selected, pref.thinking)
    return {
      ok: true,
      hostOk,
      hostError,
      unavailableProviders,
      models: visibleModels.map(({ key, baseURL, 要会话头, ...pub }) => pub),
      _rawModels: all,
      selected: selected ? {
        provider: selected.provider,
        model: selected.model,
        label: selected.label,
        providerLabel: selected.providerLabel,
        channel: selected.channel,
        supportsThinking: selected.supportsThinking,
        defaultThinking: selected.defaultThinking,
        thinkingOptions: selected.thinkingOptions,
        requestedThinking: pref.thinking,
        appliedThinking: matched.appliedThinking,
        appliedThinkingLabel: matched.appliedThinkingLabel,
      } : null,
    }
  }

  async function 调用已选模型({ system, prompt, sessionId, override = null, downgradeThinking = false, preferNoThinking = false, maxTokens = 8000, timeoutMs = 180000, signal }) {
    signal?.throwIfAborted()
    const pref = 读偏好()
    if (Boolean(override?.provider) !== Boolean(override?.model)) {
      throw new Error('选择模型需要同时指定提供方和模型')
    }
    const cat = await 拉取可用模型清单(pref)
    signal?.throwIfAborted()
    const wantProvider = override?.provider || pref.provider || cat.selected?.provider
    const wantModel = override?.model || pref.model || cat.selected?.model
    const wantThinking = 规范思考档(override?.reasoningEffort ?? override?.thinking ?? pref.thinking)
    const target = cat._rawModels.find(item =>
      item.provider === wantProvider && item.model === wantModel
      && (!override?.channel || item.channel === override.channel))
    if (!target) {
      if (cat.unavailableProviders.includes(wantProvider) || (!cat.hostOk && cat.hostError && wantProvider)) {
        throw new Error('所选提供方的宿主模型目录暂不可用，请稍后重试')
      }
      throw new Error(wantProvider || wantModel
        ? '所选模型暂不可用，请确认该提供方仍启用此模型，或手动另选'
        : '未找到可用模型，请先在 ElecKoi「模型」页配置并启用模型')
    }
    const { appliedThinking: matchedThinking } = 匹配模型思考档(target, wantThinking)
    const effectiveThinking = downgradeThinking ? 挑降级思考档(target, matchedThinking) : matchedThinking
    const isHeavyThinking = /^(medium|high|max|xhigh)$/i.test(effectiveThinking)
    const effectiveTimeoutMs = isHeavyThinking ? Math.max(timeoutMs, 300000) : Math.max(timeoutMs, 180000)

    if (target.channel === 'host') {
      let lastErr = null
      let curThinking = effectiveThinking
      for (let attempt = 1; attempt <= 2; attempt++) {
        signal?.throwIfAborted()
        try {
          const baseSession = sessionId || ('eleckoi-mobile:' + Date.now())
          const resp = await 调角色资产桥('/assistant-generate', {
            provider: target.provider,
            model: target.model,
            prompt: String(prompt || ''),
            system: String(system || ''),
            thinking: curThinking,
            reasoningEffort: curThinking,
            sessionId: attempt > 1 ? `${baseSession}:r${attempt}` : baseSession,
          }, effectiveTimeoutMs, signal)
          signal?.throwIfAborted()
          if (!resp || resp.ok !== true || !String(resp.text || '').trim()) {
            throw new Error(String(resp?.error || '宿主模型调用失败或返回空内容'))
          }
          return {
            text: String(resp.text),
            provider: target.provider,
            model: target.model,
            requestedThinking: wantThinking,
            appliedThinking: resp.appliedThinking ?? curThinking ?? '',
            channel: 'host',
          }
        } catch (err) {
          signal?.throwIfAborted()
          const rawMsg = String(err?.message || err || '')
          const catalogUnavailable = err?.code === 'ASSISTANT_CATALOG_UNAVAILABLE'
          const isTimeout = !catalogUnavailable && (err?.name === 'TimeoutError' || /aborted due to timeout|timed?\s*out|超时/i.test(rawMsg))
          if (isTimeout) {
            throw new Error(`模型响应超时（已等待 ${Math.round(effectiveTimeoutMs / 1000)} 秒，思考等级：${curThinking || '默认'}）。建议选择「默认」或更低的思考档位后重试。`)
          }
          lastErr = err
          const thinkingExhausted = /仅输出了思考过程|模型未返回可展示文本|返回空内容/i.test(rawMsg)
          if (attempt === 1 && thinkingExhausted) {
            curThinking = 挑降级思考档(target, curThinking)
            await new Promise(r => setTimeout(r, 600))
            continue
          }
          const retryable = attempt === 1 && (catalogUnavailable
            || !/401|403|400|invalid|token|key|不在宿主允许目录/i.test(rawMsg))
          if (retryable) {
            await new Promise(r => setTimeout(r, 1200))
            continue
          }
          throw err
        }
      }
      throw lastErr || new Error('宿主模型调用失败')
    }

    const msgs = system
      ? [{ role: 'system', content: String(system) }, { role: 'user', content: String(prompt) }]
      : [{ role: 'user', content: String(prompt) }]
    const stream = target.provider === 'opencode-go' && target.model === 'deepseek-v4.1-flash' &&
      /^https:\/\/opencode\.ai(?:\/|$)/i.test(target.baseURL)
    const deepSeekToggle = stream || (/^https:\/\/api\.deepseek\.com(?:\/|$)/i.test(target.baseURL) &&
      /^deepseek-(?:flash|v4(?:\.1)?-(?:flash|pro))$/i.test(target.model))
    const directThinking = preferNoThinking && deepSeekToggle && !wantThinking ? 'off' : effectiveThinking
    let out = await 调模型({
      baseURL: target.baseURL,
      key: target.key,
      model: target.model,
      要会话头: target.要会话头,
      精确模型: true,
      thinking: directThinking,
      兼容DeepSeek思考: deepSeekToggle,
      流式: stream,
      sessionId,
    }, msgs, 0.3, maxTokens, effectiveTimeoutMs, signal)
    signal?.throwIfAborted()
    let text = String(out?.文本 || out?.text || '').trim()
    if (!text && directThinking && !/^(?:off|none|disabled)$/.test(directThinking)) {
      out = await 调模型({
        baseURL: target.baseURL,
        key: target.key,
        model: target.model,
        要会话头: target.要会话头,
        精确模型: true,
        thinking: 'off',
        兼容DeepSeek思考: deepSeekToggle,
        流式: stream,
        sessionId,
      }, msgs, 0.3, Math.max(maxTokens, 12000), effectiveTimeoutMs, signal)
      signal?.throwIfAborted()
      text = String(out?.文本 || out?.text || '').trim()
    }
    const usage = out?.用量 || {}
    const tokenUse = [
      ['输入', usage.prompt_tokens ?? usage.input_tokens],
      ['输出', usage.completion_tokens ?? usage.output_tokens],
      ['推理', usage.completion_tokens_details?.reasoning_tokens],
    ].filter(([, count]) => Number.isSafeInteger(count) && count >= 0).map(([label, count]) => label + ' token ' + count)
    if (!text) {
      const finish = /^[a-z0-9_-]{1,48}$/i.test(out?.结束原因 || '') ? out.结束原因 : ''
      const meta = []
      if (Number.isInteger(out?.HTTP)) meta.push('HTTP ' + out.HTTP)
      if (out?.传输 === 'JSON' || out?.传输 === 'SSE') meta.push(out.传输)
      if (finish) meta.push('结束原因 ' + finish)
      meta.push(...tokenUse)
      throw Object.assign(new Error('模型返回空内容' + (meta.length ? '（' + meta.join('，') + '）' : '')), {
        code: finish === 'length' || finish === 'max_tokens' ? 'THINKING_TRUNCATED' : 'BAD_JSON',
      })
    }
    return {
      text,
      provider: target.provider,
      model: target.model,
      requestedThinking: wantThinking,
      appliedThinking: out.appliedThinking ?? '',
      channel: 'direct',
      tokenUse,
    }
  }

  async function 调用并提取JSON({ 必填键 = [], 允许截断抢救 = false, ...callOpts }) {
    const 校验字段 = obj => {
      if (!必填键.length) return obj
      if (必填键.some(k => obj[k] !== undefined)) return obj
      throw Object.assign(
        new Error(`模型输出的 JSON 对象缺少当前步骤必需结构（需含 ${必填键.join(' / ')}）`),
        { code: 'BAD_JSON' }
      )
    }
    let firstText = ''
    try {
      const res1 = await 调用已选模型(callOpts)
      firstText = res1.text
      const parsed1 = 校验字段(提取JSON(res1.text, { 允许截断抢救: false }))
      return { parsed: parsed1, res: res1 }
    } catch (err1) {
      callOpts.signal?.throwIfAborted()
      const msg1 = String(err1?.message || err1 || '')
      const isJsonOrThinkingIssue = err1?.code === 'BAD_JSON'
        || err1?.code === 'THINKING_TRUNCATED'
        || /未包含合法\s*JSON|模型返回(?:内容)?为空|模型返回空内容|仅输出了思考过程|思考过程未结束|unexpected token|json/i.test(msg1)
      if (!isJsonOrThinkingIssue) throw err1

      // 优先 0-Token 截断抢救：若首轮已输出完整结构仅末尾被截断，直接抢救绝不白烧第二次模型调用！
      if (允许截断抢救 && firstText) {
        try {
          const salvaged1 = 校验字段(提取JSON(firstText, { 允许截断抢救: true }))
          return { parsed: salvaged1, res: { text: firstText } }
        } catch {}
      }

      // 若本次已是用户手动点击重试，不再暗中叠加第二次重复调用，直接暴露清晰报错省额度
      if (callOpts.禁止隐式重调) throw err1

      // 自动自愈重试一次：降级思考档位 + 独立新 sessionId + 明确纠偏只输出 JSON 对象
      const 摘录 = firstText ? 剥离思考块(firstText).净文.slice(0, 1200).trim() : ''
      const 纠偏附言 = 摘录
        ? `\n\n【格式纠偏重试】你上一轮回复未能解析为合法 JSON 对象（原因：${msg1}）。上一轮回复摘录：\n${摘录}\n\n请不要反问、不要寒暄、不要输出任何说明文字，立即将结果整理并严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象！`
        : `\n\n【格式纠偏重试】上一轮因思考过长或未给正文未能输出合法 JSON（${msg1}）。本轮请压缩思考、不要任何铺垫解释，立即以 { 开头、以 } 结尾直接输出完整合法的 JSON 对象！`
      try {
        const res2 = await 调用已选模型({
          ...callOpts,
          prompt: String(callOpts.prompt || '') + 纠偏附言,
          downgradeThinking: true,
          sessionId: (callOpts.sessionId || ('eleckoi-mobile:' + Date.now())) + ':jsonfix',
          maxTokens: Math.max(callOpts.maxTokens || 8000, 12000),
        })
        const parsed2 = 校验字段(提取JSON(res2.text, { 允许截断抢救 }))
        return { parsed: parsed2, res: res2 }
      } catch (err2) {
        callOpts.signal?.throwIfAborted()
        if (允许截断抢救 && firstText) {
          try {
            const salvaged = 校验字段(提取JSON(firstText, { 允许截断抢救: true }))
            return { parsed: salvaged, res: { text: firstText } }
          } catch {}
        }
        throw err2
      }
    }
  }

  function 写入世界成品到工程(前置, 请求档位, 请求场景包 = '', 请求跑团框架 = '') {
    const 决策 = 前置.world_decision || {}
    const 架构 = 前置.world_architect || {}
    const 战斗 = 前置.combat_designer || {}
    const 叙事 = 前置.narrative_writer || {}
    const 评审 = 前置.council_review || {}

    let 招式们 = Array.isArray(战斗.招式们) ? 战斗.招式们.slice() : []
    if (Array.isArray(评审.fixedMoves) && 评审.fixedMoves.length) {
      const byId = new Map(招式们.filter(Boolean).map(m => [m.id || m.名, m]))
      for (const fm of 评审.fixedMoves) {
        if (fm && (fm.id || fm.名)) byId.set(fm.id || fm.名, fm)
      }
      招式们 = [...byId.values()]
    }
    const 合并修正表 = (原表, 修正表) => {
      const 列表 = Array.isArray(原表) ? 原表.slice() : []
      if (!Array.isArray(修正表) || !修正表.length) return 列表
      const byId = new Map(列表.filter(Boolean).map(x => [x.id || x.名, x]))
      for (const fx of 修正表) {
        if (fx && (fx.id || fx.名)) byId.set(fx.id || fx.名, fx)
      }
      return [...byId.values()]
    }
    const 功法们 = 合并修正表(战斗.功法们, 评审.fixedPassives)
    const 装备们 = 合并修正表(战斗.装备们, 评审.fixedEquipment)
    const 道具们 = 合并修正表(战斗.道具们, 评审.fixedItems)

    const workName = String(决策.workName || 架构.workName || 叙事.workName || 架构.世界定义?.名 || '新建世界卡').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 40) || '新建世界卡'
    const 演法 = 判定题材演法({
      cardType: 决策.cardType || 'generic',
      baseArchetype: 决策.baseArchetype,
      coreThemes: 决策.coreThemes,
      input: 架构.summary || 叙事.简介 || '',
      styleGenre: 决策.styleGenre,
    })
    /* 0-Token 自动为生成人物按性别×年龄段匹配 36 声型统一全年龄配声卡（默认走 26 通用池，写入 card.角色语音，绝不占常驻 Token） */
    const 角色语音映射 = {}
    try {
      const 内置包 = 读内置语音包(HERE)
      const 声线表 = Array.isArray(内置包?.voices) ? 内置包.voices : []
      const 已占声 = new Set()
      for (const ch of (Array.isArray(叙事.人物们) ? 叙事.人物们 : [])) {
        const nm = String(ch?.名 || '').trim()
        if (!nm) continue
        const 简 = [ch.定位, ch.性格与顾虑, ch.正文].filter(Boolean).join(' ').slice(0, 90)
        const 配 = 匹配角色声型({
          name: nm,
          gender: ch.性别 || '',
          ageBand: ch.年龄段 || '',
          brief: 简,
        }, 已占声, 声线表)
        角色语音映射[nm] = {
          gender: 配.gender,
          ageBand: 配.ageBand,
          archetype: 配.archetype,
          archetypeName: 配.archetypeName || '',
          brief: 简.slice(0, 72),
          playback_speed: 配.playback_speed || 1.0,
          clarity_eq: 配.clarity_eq || 0,
        }
      }
    } catch {}
    const 卡片 = {
      cardType: 决策.cardType || 'generic',
      styleGenre: 演法.id,
      name: workName,
      description: 叙事.简介 || 决策.tagline || 架构.summary || '',
      tagline: 决策.tagline || '',
      worldMode: 决策.mode || 'create_new_world',
      baseArchetype: 决策.baseArchetype || '',
      每轮剧情候选: 决策.cardType !== 'pokemon',
      ...(Object.keys(角色语音映射).length ? { 角色语音: { version: 2, characters: 角色语音映射 } } : {}),
    }
    const data = { card: 卡片 }

    const openingListRaw = Array.isArray(叙事.开场白列表) ? 叙事.开场白列表 : []
    const openingItems = []
    const openingRoutes = {}
    const seenOpTitle = new Set()
    for (let i = 0; i < openingListRaw.length; i++) {
      const it = openingListRaw[i]
      const content = String(it?.正文 || it?.content || '').trim()
      if (!content) continue
      const title = String(it?.标题 || it?.title || (i === 0 ? '默认开场' : `备选开场 ${i + 1}`)).trim()
      if (seenOpTitle.has(title)) continue
      seenOpTitle.add(title)
      const openingId = !openingItems.length ? 'opening-main' : `opening-alt-${openingItems.length + 1}`
      if (决策.trpgOneClickMode && typeof it?.sceneId === 'string' && it.sceneId.trim()) openingRoutes[openingId] = it.sceneId.trim()
      openingItems.push({
        id: openingId,
        title,
        content,
        isDefault: !openingItems.length,
        ...(it?.初始变量 && typeof it.初始变量 === 'object' ? { vars: it.初始变量 } : {}),
      })
    }
    const fixedOpening = String(评审.fixedOpening || '').trim()
    const fallbackOpening = String(叙事.开场白 || '').trim()
    if (openingItems.length) {
      if (fixedOpening) openingItems[0].content = fixedOpening
      data.openings = openingItems
    } else if (fixedOpening || fallbackOpening) {
      data.openings = [{ id: 'opening-main', title: '默认开场', content: fixedOpening || fallbackOpening, isDefault: true }]
    } else {
      throw Object.assign(new Error('引擎契约校验失败：世界作品缺少有效开场白'), { retryStep: 'narrative_writer' })
    }

    const entries = []
    if (卡片.cardType === 'trpg') {
      const trpgRes = 自动纠偏与构建跑团包(
        决策.trpgFramework || 请求跑团框架 || 'coc7e',
        { ...决策, workName },
        架构,
        Object.keys(openingRoutes).length ? { ...叙事, trpgPatch: { ...叙事.trpgPatch, openingRoutes } } : 叙事,
        评审,
        战斗.trpgPatch,
      )
      if (!trpgRes.check.ok) {
        const redMsgs = trpgRes.check.issues.filter(x => x.level === 'red').map(x => x.msg).slice(0, 6)
        throw Object.assign(new Error('跑团静态门禁未通过：' + redMsgs.join('；')), {
          retryStep: 'narrative_writer',
          resetSteps: 决策.trpgOneClickMode ? ['council_review', 'commit_project'] : ['commit_project'],
        })
      }
      const trpgEntries = trpgRes.plan.entries.map(en => ({
        id: en.id,
        title: en.title,
        board: en.board,
        sub: en.sub,
        flags: Array.isArray(en.flags) ? en.flags : ['ondemand', 'public'],
        contentMode: en.content?.mode || 'plain_text',
        contentRole: en.content?.role || 'standard',
        hint: en.hint || '',
        hintUse: !!en.hintUse,
        aliases: Array.isArray(en.aliases) ? en.aliases : [],
        importance: en.importance ?? 3,
        content: String(en.body || ''),
      }))
      const summaryBody = [
        String(架构.summary || '').replace(/[0-9０-９]+/g, ''),
        '',
        '【核心规则】',
        String(架构.核心规则说明 || '').replace(/[0-9０-９]+/g, ''),
        '',
        '【玩家开局身份】',
        String(叙事.玩家身份 || '').replace(/[0-9０-９]+/g, ''),
      ].join('\n').trim()
      if (summaryBody && !决策.trpgOneClickMode) {
        trpgEntries.push({
          id: 'trpg-world-lore',
          title: '跑团风物·世界总纲与规则基调',
          board: 'concept',
          sub: 'lore',
          flags: ['always', 'public'],
          contentMode: 'plain_text',
          contentRole: 'standard',
          hint: '',
          hintUse: false,
          aliases: [],
          importance: 4,
          content: summaryBody,
        })
      }
      data.entries = trpgEntries
      if (决策.trpgOneClickMode) {
        const publicTexts = [...trpgRes.plan.entries,
          ...data.openings.map(en => ({ title: en.title, body: en.content })),
          { title: '作品公开简介', body: data.card.description }]
        const check = 加载跑团模块().跑团内核.校验全部(trpgRes.pack, publicTexts, { strictExport: true })
        if (!check.ok) {
          const errors = check.issues.filter(x => x.level === 'red')
          const storyIssue = errors.some(issue => issue.gate === 5)
          throw Object.assign(new Error(errors.map(x => x.msg).slice(0, 6).join('；')), storyIssue ? {
            retryStep: 'narrative_writer', resetSteps: ['council_review', 'commit_project'],
          } : {})
        }
      }
      data.variables = trpgRes.plan.variables.map((v, idx) => ({
        id: v.id || ('trpg-var-' + (idx + 1)),
        name: v.title || v.名,
        title: v.title || v.名,
        type: 'string',
        initial: '',
        defaultValue: '',
        description: v.说明 || '',
        updateRule: v.updateRule || '',
        updateRuleManual: true,
        readMode: 'on_demand',
      }))
      data.regex = trpgRes.plan.regexes
      /* P0-C 铁律：跑团模块宿主 cardType 严守 'normal'，绝不写入战斗模组 / 世界定义.json */
      data.card = Object.assign({}, 卡片, {
        cardType: 'normal',
        每轮剧情候选: false,
        跑团模组: trpgRes.pack,
      })
      const trpgTokenAudit = 评估注意力与Token体检({
        条目们: data.entries.map(e => ({ ...e, mode: e.flags?.includes('always') ? 'constant' : 'ondemand' })),
        变量们: data.variables,
        档位: 请求档位 || 决策.targetTier || 'standard',
      })
      const projInfo = createAndSwitchProject(workName, {
        cardType: 'normal',
        name: workName,
        summary: data.card.description,
      }, ({ vaultDir }) => {
        saveCardData(vaultDir, data)
      })
      return {
        isTrpg: true,
        projectName: projInfo.projectName,
        projectInstance: projInfo.projectInstance,
        workName,
        mode: 决策.mode,
        baseArchetype: '跑团TRPG(' + trpgRes.pack.框架 + ')',
        stats: {
          职业: 0, 招式: 0, 特殊规则招式: 0, 功法: 0, 装备: 0, 道具: trpgRes.pack.道具?.length || 0,
          状态: trpgRes.pack.标签?.length || 0, 人物: trpgRes.pack.人物?.length || 0,
          地点: trpgRes.pack.场景?.length || 0, 事件: trpgRes.pack.线索?.length || 0,
          跑团场景: trpgRes.pack.场景?.length || 0, 跑团线索: trpgRes.pack.线索?.length || 0,
          跑团人物: trpgRes.pack.人物?.length || 0, 跑团商铺: trpgRes.pack.商店?.length || 0,
        },
        contractOk: trpgRes.check.ok,
        contractErrors: [],
        contractWarnings: [
          ...trpgRes.check.issues.filter(x => x.level === 'yellow').map(x => x.msg),
          ...trpgRes.repairLog.slice(0, 8),
        ],
        tokenAudit: {
          统计: trpgTokenAudit.统计,
          摘要胶囊: trpgTokenAudit.摘要胶囊,
          提醒: trpgTokenAudit.提醒.slice(0, 4),
        },
      }
    }
    entries.push({
      id: 'world-core-summary',
      title: '世界总纲与核心法则',
      category: '世界观',
      mode: 'constant',
      keywords: [],
      content: [
        架构.summary || '',
        '',
        '【核心规则】',
        架构.核心规则说明 || '',
        '',
        '【玩家开局身份】',
        叙事.玩家身份 || '',
        '',
        '【地点连通总览】',
        (Array.isArray(架构.地点们) ? 架构.地点们 : []).map(l => `- ${l.名}：${l.简介 || ''}（连通：${(l.连通 || []).join('、') || '自由通行'}）`).join('\n'),
        '',
        演法.正文,
      ].join('\n').trim(),
    })

    for (const [i, ch] of (Array.isArray(叙事.人物们) ? 叙事.人物们 : []).entries()) {
      const kws = Array.from(new Set([ch.名, ch.常驻地点, ...(Array.isArray(ch.关键词) ? ch.关键词 : [])].filter(Boolean)))
      const 性别龄 = [ch.性别, ch.年龄段].filter(Boolean).join('·')
      entries.push({
        id: 'npc-' + (i + 1),
        title: `${ch.名 || '人物' + (i + 1)}（${ch.定位 || '角色'}）`,
        category: '人物',
        mode: 'ondemand',
        keywords: kws,
        content: [
          `定位：${ch.定位 || '关键NPC'}${性别龄 ? `（${性别龄}）` : ''}｜常驻地点：${ch.常驻地点 || '待定'}`,
          ch.性格与顾虑 ? `性格与顾虑：${ch.性格与顾虑}` : '',
          ch.代表台词 ? `说话风格例句：「${ch.代表台词}」` : '',
          ch.正文 || '',
        ].filter(Boolean).join('\n'),
      })
    }

    for (const [i, ev] of (Array.isArray(叙事.事件们) ? 叙事.事件们 : []).entries()) {
      entries.push({
        id: ev.id || ('ev-' + (i + 1)),
        title: `事件·${ev.名 || '节点' + (i + 1)}`,
        category: '剧情事件',
        mode: 'ondemand',
        keywords: [ev.名, ev.地点].filter(Boolean),
        content: [
          `地点：${ev.地点 || '任意'}`,
          `起因：${ev.起因 || ''}`,
          `经过：${ev.经过 || ''}`,
          `结果：${ev.结果 || ''}`,
          Array.isArray(ev.可选行动) && ev.可选行动.length ? `可选行动：${ev.可选行动.join(' / ')}` : '',
        ].filter(Boolean).join('\n'),
      })
    }

    // Step 6 纯代码无损整理：消歧同姓共用单姓、清洗冗余查阅套话（0 模型耗时，绝不删条目）
    手机端无损瘦身(entries)
    data.entries = entries
    data.variables = (Array.isArray(叙事.变量们) && 叙事.变量们.length ? 叙事.变量们 : [
      { 名: '当前地点', 类型: 'text', 初值: 架构.地点们?.[0]?.名 || '起始地', 说明: '当前所在地点' },
      { 名: '金钱', 类型: 'number', 初值: 100, 说明: '通用货币' },
    ]).map((v, idx) => ({
      id: 'var_' + (idx + 1),
      name: v.名 || v.name || ('变量' + (idx + 1)),
      type: v.类型 || v.type || 'text',
      initial: v.初值 ?? v.initial ?? '',
      description: v.说明 || v.description || '',
    }))

    const 世界 = Object.assign({}, 架构.世界定义 || {}, {
      格式: 'eleckoi.free-world',
      版本: 1,
      技能们: 招式们,
    })
    const 战斗玩法 = ['generic', 'cultivation'].includes(卡片.cardType)
    const 自动纠偏日志 = []
    if (战斗玩法) {
      const 纠偏 = 自动修复世界与招式契约({
        世界定义: 世界,
        招式们,
        功法们,
        装备们,
        道具们,
      })
      if (纠偏?.修复日志?.length) 自动纠偏日志.push(...纠偏.修复日志)
    }
    const 评审包 = {
      模式: 决策.mode,
      基座: 决策.baseArchetype,
      招式们,
      功法们,
      装备们,
      道具们,
      地点们: 架构.地点们 || [],
      评审意见: 评审.councilDiscussion || [],
    }

    const 叙事数据 = {
      人物们: 叙事.人物们 || [],
      地点们: 架构.地点们 || [],
      事件们: 叙事.事件们 || [],
    }
    const 档位选项 = { 档位: 请求档位 || 决策.targetTier || 'standard' }
    function 带原子(条目) {
      return Array.isArray(条目) ? 条目.filter(Boolean).map(item => ({
        ...item,
        效果: Array.isArray(item.效果) ? item.效果.filter(effect => !effect?.能力) : [],
      })) : []
    }
    if (战斗玩法) {
      const 草稿硬检 = 校验世界与招式契约({
        世界定义: 世界,
        招式们,
        功法们,
        装备们: 带原子(装备们),
        道具们: 带原子(道具们),
      }, 档位选项)
      if (!草稿硬检.ok) {
        throw Object.assign(new Error('引擎契约校验失败：' + 草稿硬检.严重错.slice(0, 6).join('；')), {
          retryStep: 'combat_designer',
          resetSteps: ['commit_project'],
        })
      }
    }
    let generated
    try {
      generated = buildMobileGeneratedCombat({ card: 卡片, worldDef: 世界, pack: 评审包, characters: 叙事.人物们, playerName: 叙事.玩家名 })
    } catch (err) {
      throw Object.assign(new Error('引擎契约校验失败：' + err.message), {
        retryStep: 'world_architect',
        resetSteps: ['commit_project'],
      })
    }
    const { card, worldDef, pack, validationWarnings } = generated
    if (战斗玩法 && 招式们.length && !pack?.招式们?.length) {
      const detail = validationWarnings.slice(0, 4).join('；')
      throw Object.assign(new Error('引擎契约校验失败：计划中的招式均未登记' + (detail ? '。' + detail : '')), {
        retryStep: 'combat_designer',
        resetSteps: ['commit_project'],
      })
    }
    if (战斗玩法 && pack) {
      const 终修 = 自动修复世界与招式契约({
        世界定义: worldDef,
        招式们: pack.招式们,
        功法们: pack.功法们,
        装备们: pack.装备们,
        道具们: pack.道具们,
      })
      if (终修?.修复日志?.length) 自动纠偏日志.push(...终修.修复日志)
    }
    const 校验 = 校验世界与招式契约({
      模式: 战斗玩法 ? 决策.mode : undefined,
      世界定义: 战斗玩法 ? worldDef : {},
      招式们: pack?.招式们,
      功法们: pack?.功法们,
      装备们: 带原子(pack?.装备们),
      道具们: 带原子(pack?.道具们),
      ...叙事数据,
    }, 档位选项)
    if (!校验.ok) {
      throw Object.assign(new Error('引擎契约校验失败：' + 校验.严重错.slice(0, 6).join('；')), {
        retryStep: 'combat_designer',
        resetSteps: ['commit_project'],
      })
    }
    data.card = card

    const tokenAudit = 评估注意力与Token体检({
      条目们: entries,
      变量们: data.variables,
      档位: 请求档位 || 决策.targetTier || 'standard',
    })

    const projInfo = createAndSwitchProject(workName, {
      cardType: card.cardType,
      name: workName,
      summary: card.description,
    }, ({ vaultDir }) => {
      saveCardData(vaultDir, data)
      if (战斗玩法 && worldDef != null) 写JSON(join(vaultDir, '世界定义.json'), worldDef)
      if (pack != null) 写JSON(join(vaultDir, 'world-council-pack.json'), pack)
    })

    // 若一键制卡启用了内置场景包，挂载到刚提交的工程。
    let builtinScenes = null
    const 场景包预设 = String(请求场景包 || '').trim()
    if (场景包预设 && 场景包预设 !== 'none' && typeof mountBuiltinSeasonalPack === 'function') {
      try {
        const mounted = mountBuiltinSeasonalPack(projInfo.projectDir, { 预设: 场景包预设, 附雨天环境音: true })
        builtinScenes = {
          ok: !!mounted?.ok,
          本地可用: !!mounted?.本地可用,
          新增地点数: mounted?.新增地点数 || 0,
          总地点数: mounted?.总地点数 || 0,
          说明: mounted?.说明 || mounted?.error || '',
        }
      } catch (e) {
        builtinScenes = { ok: false, 本地可用: false, 新增地点数: 0, 说明: String(e?.message || e) }
      }
    }

    return {
      projectName: projInfo.projectName, projectInstance: projInfo.projectInstance,
      workName,
      mode: 决策.mode,
      baseArchetype: 决策.baseArchetype,
      stats: 校验.统计,
      contractOk: 校验.ok,
      contractErrors: 校验.严重错,
      contractWarnings: [...校验.提醒, ...validationWarnings, ...自动纠偏日志.slice(0, 8)],
      ...(builtinScenes ? { builtinScenes } : {}),
      tokenAudit: {
        统计: tokenAudit.统计,
        摘要胶囊: tokenAudit.摘要胶囊,
        提醒: tokenAudit.提醒.slice(0, 4),
      },
    }
  }

  function 读取可见任务() {
    const job = jobStore.读取()
    if (!activeRun && job?.status === 'running') {
      const stepId = job.currentStep || 手机制卡步骤表.find(step => job.steps?.[step.id]?.status !== 'done')?.id
      if (stepId) {
        return jobStore.提交步骤(job.jobId, job.generation, stepId, {
          status: 'error',
          error: { code: 'INTERRUPTED', category: '制卡任务已中断', message: '工作台重启或任务已停止，已完成的步骤可继续使用。', hint: '点「重试当前步骤」继续。' },
        }).job || job
      }
    }
    if (job?.status === 'done') {
      const result = job.resultProject || job.steps?.commit_project?.output
      if (result?.contractOk === false) {
        return jobStore.提交步骤(job.jobId, job.generation, 'combat_designer', {
          status: 'error',
          error: 分类错因(new Error('引擎契约校验失败：' + (result.contractErrors || []).slice(0, 6).join('；'))),
          仅重置步骤: ['commit_project'],
        }).job || job
      }
      if (!job.resultProject && result?.projectName) {
        return jobStore.标记交付结果(job.jobId, job.generation, { resultProject: result }) || job
      }
    }
    return job
  }

  function 开始运行(job, run) {
    activeRun = run
    void 跑世界构筑流水线(job.jobId, job.generation, run).catch(err => {
      console.error('[手机制卡] 流水线状态写入失败：', err.message)
    }).finally(() => {
      if (activeRun === run) activeRun = null
    })
  }

  async function 调用跑团制作块(stepId, ctx, job, run) {
    const { system, prompt } = 构造步骤提示词(stepId, ctx)
    const model = job.modelInfo
    const 续做原因 = job.error?.stepId === stepId ? job.error.message : ''
    const required = stepId === 'world_architect' ? ['workName', '地点们', 'compactBrief']
      : stepId === 'combat_designer' ? ['trpgPatch'] : (ctx.跑团一键模式 === 'simple' ? ['workName', '开场白', 'trpgPatch'] : ['开场白', 'trpgPatch'])
    const { parsed, res } = await 调用并提取JSON({
      system, prompt: 续做原因 ? prompt + '\n仅修正本块上次错误：' + 续做原因 : prompt,
      override: model ? { provider: model.provider, model: model.model, reasoningEffort: model.requestedThinking ?? model.appliedThinking, channel: model.channel } : null,
      signal: run.controller.signal,
      sessionId: `mobile-world:${job.jobId}:g${job.generation}:${stepId}:t${Date.now()}`,
      preferNoThinking: ctx.跑团一键模式 === 'simple',
      maxTokens: stepId === 'world_architect' ? 5200 : (ctx.跑团一键模式 === 'simple' ? 6200 : 7800),
      timeoutMs: 240000, 必填键: required, 允许截断抢救: true, 禁止隐式重调: true,
    })
    if (stepId === 'world_architect' && (!Array.isArray(parsed.地点们) || !parsed.地点们.length || !String(parsed.compactBrief || '').trim())) {
      throw new Error('跑团场景与人物块缺少地点或后续创作摘要')
    }
    if (stepId === 'narrative_writer') {
      const patch = parsed.trpgPatch
      if (!String(parsed.开场白 || '').trim() || !Array.isArray(patch?.addClues) || !patch.addClues.length ||
        !Array.isArray(patch?.addScenes) || !patch.addScenes.some(sc => Array.isArray(sc?.hotzones) && sc.hotzones.length) ||
        !Array.isArray(patch?.addEndings) || !patch.addEndings.some(e => typeof e?.when === 'string' && e.when.trim())) {
        throw new Error('跑团谜团与事件块需要有效开场、可操作热点、线索和一个按条件达成的结局')
      }
    }
    const name = res.model || model?.model
    const details = [name, res.appliedThinking === 'off' ? '普通正文模式' : '', ...(res.tokenUse || [])].filter(Boolean).join('，')
    return { parsed, note: details ? `已完成独立上下文的本块创作（${details}）` : '已完成本块创作' }
  }

  async function 跑世界构筑流水线(jobId, generation, run) {
    const job0 = jobStore.读取()
    if (!job0 || job0.jobId !== jobId || job0.generation !== generation) return
    const { 输入, 世界模式, 卡型, 跑团框架 = '', 跑团一键模式, 跑团主题, 档位, 开启深度评审, 内置场景包 } = job0.params
    const 跑团提示上下文 = { 输入, 世界模式, 卡型, 跑团框架, 跑团一键模式, 档位, 内置场景包 }

    const 前置 = {}
    for (const s of 手机制卡步骤表) {
      const cur = jobStore.读取()
      if (activeRun !== run || !cur || cur.jobId !== jobId || cur.generation !== generation) return
      if (cur.steps[s.id]?.status === 'done' && cur.steps[s.id]?.output != null) {
        前置[s.id] = cur.steps[s.id].output
        continue
      }

      const mark = jobStore.提交步骤(jobId, generation, s.id, { status: 'running' })
      if (!mark.accepted) return

      try {
        if (跑团一键模式 && s.id === 'world_decision') {
          const out = { cardType: 'trpg', mode: 世界模式 === 'expand_similar' ? 世界模式 : 'create_new_world',
            trpgFramework: 跑团框架, trpgTheme: 跑团主题, trpgOneClickMode: 跑团一键模式 }
          前置[s.id] = out
          jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: out, councilNote: '已按作者所选框架立项，无模型调用' })
          continue
        }
        if (跑团一键模式 === 'simple' && s.id === 'world_architect') {
          const out = { reused: true }
          前置[s.id] = out
          jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: out, councilNote: '复用规则框架，将原文只交给模组写作' })
          continue
        }
        if (跑团一键模式 === 'deep' && s.id === 'combat_designer') {
          const blocks = [s.id]
          if (cur.steps.narrative_writer?.status !== 'done') {
            blocks.push('narrative_writer')
            jobStore.提交步骤(jobId, generation, 'narrative_writer', { status: 'running' })
          }
          const ctx = { ...跑团提示上下文, 前置: { ...前置 } }
          const settled = await Promise.allSettled(blocks.map(async id => {
            const { parsed, note } = await 调用跑团制作块(id, ctx, job0, run)
            if (activeRun !== run) return
            前置[id] = parsed
            jobStore.提交步骤(jobId, generation, id, { status: 'done', output: parsed, councilNote: note })
          }))
          if (activeRun !== run) return
          for (let i = settled.length - 1; i >= 0; i--) {
            if (settled[i].status === 'rejected') jobStore.提交步骤(jobId, generation, blocks[i], { status: 'error', error: 分类错因(settled[i].reason) })
          }
          if (settled.some(result => result.status === 'rejected')) return
          continue
        }
        if (跑团一键模式 && (s.id === 'world_architect' || s.id === 'narrative_writer')) {
          const { parsed, note } = await 调用跑团制作块(s.id, { ...跑团提示上下文, 前置 }, job0, run)
          if (activeRun !== run) return
          前置[s.id] = parsed
          jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: parsed, councilNote: note })
          continue
        }
        if (s.id === 'commit_project') {
          const out = (跑团一键模式 && cur.pendingProject) || 写入世界成品到工程(前置, 档位, 内置场景包, 跑团框架)
          if (跑团一键模式) {
            if (!jobStore.标记交付结果(jobId, generation, { pendingProject: out })) return
            out.deliverables = await 保存跑团一键交付(out.projectName, out.projectInstance, jobId)
            if (activeRun !== run) return
          }
          const sceneNote = out.builtinScenes?.ok && out.builtinScenes.新增地点数 > 0
            ? ` · 已挂载内置四季场景 ${out.builtinScenes.新增地点数} 处`
            : ''
          const summaryMsg = out.isTrpg
            ? `已写入跑团工程「${out.projectName}」${out.deliverables ? '并生成玩家 PNG 与可编辑工程 ZIP' : ''}：场景 ${out.stats.跑团场景} · 线索 ${out.stats.跑团线索} · 人物 ${out.stats.跑团人物}`
            : `已写入工程「${out.projectName}」：职业 ${out.stats.职业} · 招式 ${out.stats.招式}（特殊规则 ${out.stats.特殊规则招式}）· 功法 ${out.stats.功法} · 装备 ${out.stats.装备} · 道具 ${out.stats.道具} · 人物 ${out.stats.人物}${sceneNote}`
          jobStore.提交步骤(jobId, generation, s.id, {
            status: 'done',
            output: out,
            councilNote: summaryMsg,
          })
          continue
        }

        if (s.id === 'combat_designer') {
          const 实际卡型 = 前置.world_decision?.cardType || 卡型
          if (!是否需要战斗数值设计(实际卡型)) {
            const out = { 招式们: [], 功法们: [], 装备们: [], 道具们: [], skipped: true, reason: `非通用/修仙战斗卡（${实际卡型}）` }
            前置[s.id] = out
            jobStore.提交步骤(jobId, generation, s.id, {
              status: 'done',
              output: out,
              councilNote: `非通用/修仙战斗卡（${实际卡型}），已 0 Token 自动跳过战斗数值生成`,
            })
            continue
          }
        }

        if (s.id === 'council_review' && !开启深度评审) {
          const curCardType = 前置.world_decision?.cardType || 卡型
          if (curCardType === 'trpg') {
            const trpgRes = 自动纠偏与构建跑团包(
              前置.world_decision?.trpgFramework || 跑团框架 || 'coc7e',
              前置.world_decision,
              前置.world_architect,
              前置.narrative_writer,
              {},
              前置.combat_designer?.trpgPatch,
            )
            const out = { verdict: trpgRes.check.ok ? 'pass' : 'warnings', councilDiscussion: ['已按轻快档完成跑团 6 项静态门禁校验'], fixedMoves: [], fixedOpening: '', trpgCheck: trpgRes.check }
            前置[s.id] = out
            jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: out, councilNote: '跑团静态门禁校验完成（未开启独立 AI 复审）' })
            continue
          }
          const 要战斗 = 是否需要战斗数值设计(curCardType)
          const 硬检 = 校验世界与招式契约({
            模式: 要战斗 ? 前置.world_decision?.mode : undefined,
            世界定义: 要战斗 ? 前置.world_architect?.世界定义 : {},
            招式们: 要战斗 ? 前置.combat_designer?.招式们 : [],
            功法们: 要战斗 ? 前置.combat_designer?.功法们 : [],
            装备们: 要战斗 ? 前置.combat_designer?.装备们 : [],
            道具们: 要战斗 ? 前置.combat_designer?.道具们 : [],
            人物们: 前置.narrative_writer?.人物们,
            地点们: 前置.world_architect?.地点们,
            事件们: 前置.narrative_writer?.事件们,
          }, { 档位 })
          const out = { verdict: 硬检.ok ? 'pass' : 'warnings', councilDiscussion: ['已按轻快档完成程序硬契约校验'], fixedMoves: [], fixedOpening: '', 硬检 }
          前置[s.id] = out
          jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: out, councilNote: '程序契约硬校验完成（未开启独立 AI 复审）' })
          continue
        }

        const { system, prompt } = 构造步骤提示词(s.id, { ...跑团提示上下文, 前置 })
        const model = job0.modelInfo
        const 上轮契约失败 = job0.error?.stepId === s.id && job0.error?.code === 'CONTRACT' ? job0.error.message : ''
        const 上轮格式失败 = job0.error?.stepId === s.id && ['BAD_JSON', 'THINKING_LIMIT'].includes(job0.error?.code) ? job0.error.message : ''
        const 是步骤重试 = job0.error?.stepId === s.id
        const curTrpg = (前置.world_decision?.cardType || 卡型) === 'trpg'
        const 步骤必填键 = {
          world_decision: ['mode', 'cardType'],
          world_architect: curTrpg ? ['地点们'] : ['世界定义'],
          combat_designer: ['招式们'],
          narrative_writer: curTrpg ? ['开场白'] : ['开场白', '开场白列表', '人物们'],
          council_review: ['verdict', 'councilDiscussion'],
        }[s.id] || []
        let 步提示 = prompt
        if (上轮契约失败) 步提示 += '\n上一轮程序契约拒绝：' + 上轮契约失败 + '\n请按当前步骤职责修正，严格只输出合法 JSON 对象。'
        if (上轮格式失败) 步提示 += '\n上一轮因格式或思考过长失败（' + 上轮格式失败 + '）。本轮严禁输出任何解释、反问或 Markdown 清单，立即以 { 开头、以 } 结尾只输出该 JSON 对象！'
        const { parsed } = await 调用并提取JSON({
          system,
          prompt: 步提示,
          override: model ? { provider: model.provider, model: model.model, reasoningEffort: model.requestedThinking ?? model.appliedThinking, channel: model.channel } : null,
          downgradeThinking: Boolean(上轮格式失败),
          signal: run.controller.signal,
          sessionId: 是步骤重试
            ? `mobile-world:${jobId}:g${generation}:${s.id}:t${Date.now()}`
            : `mobile-world:${jobId}:g${generation}:${s.id}`,
          maxTokens: s.id === 'combat_designer' ? 14000 : (s.id === 'narrative_writer' ? 12000 : 8000),
          timeoutMs: 240000,
          必填键: 步骤必填键,
          允许截断抢救: s.id === 'combat_designer' || s.id === 'narrative_writer' || s.id === 'council_review',
          禁止隐式重调: 是步骤重试,
        })
        if (activeRun !== run) return
        /* 第 3 步战斗数值落盘前立即做 0-Token 自动纠偏 + 硬契约预检，避免拖到第 5/6 步才翻车 */
        let autoHealCount = 0
        if (s.id === 'combat_designer') {
          const 世界草 = 前置.world_architect?.世界定义
          const 纠偏 = 自动修复世界与招式契约({
            世界定义: 世界草,
            招式们: parsed.招式们,
            功法们: parsed.功法们,
            装备们: parsed.装备们,
            道具们: parsed.道具们,
          })
          autoHealCount = 纠偏?.修复日志?.length || 0
          if (世界草 && 前置.world_architect) {
            jobStore.提交步骤(jobId, generation, 'world_architect', { status: 'done', output: 前置.world_architect })
          }
          const 预检 = 校验世界与招式契约({
            世界定义: 世界草 || {},
            招式们: parsed.招式们,
            功法们: parsed.功法们,
            装备们: parsed.装备们,
            道具们: parsed.道具们,
          }, { 档位 })
          if (!预检.ok) {
            throw new Error('引擎契约校验失败：' + 预检.严重错.slice(0, 6).join('；'))
          }
        }
        前置[s.id] = parsed

        let note = ''
        if (s.id === 'world_decision') {
          note = `判定：${parsed.mode === 'create_new_world' ? '全新造一个世界' : '相似世界观扩展'}（${parsed.baseArchetype || parsed.cardType}）—— ${parsed.reason || ''}`
        } else if (s.id === 'world_architect') {
          const locCount = (parsed.地点们 || []).length
          note = (parsed.世界定义?.属性们?.length)
            ? `确立世界「${parsed.世界定义?.名 || ''}」：${(parsed.世界定义?.属性们 || []).length} 属性 / ${(parsed.世界定义?.元素们 || []).length} 元素 / ${(parsed.世界定义?.职业表 || []).length} 职业 / ${locCount} 地点`
            : `确立跑团舞台「${parsed.世界定义?.名 || 前置.world_decision?.workName || '未命名'}」：${locCount} 个连通场景`
        } else if (s.id === 'combat_designer') {
          note = `生成招式 ${(parsed.招式们 || []).length} · 功法 ${(parsed.功法们 || []).length} · 装备 ${(parsed.装备们 || []).length} · 道具 ${(parsed.道具们 || []).length}${autoHealCount ? `（0-Token 自动纠偏 ${autoHealCount} 处小笔误）` : ''}`
        } else if (s.id === 'narrative_writer') {
          note = `完成开场白与 ${(parsed.人物们 || []).length} 位活人角色、${(parsed.事件们 || []).length} 个剧情节点`
        } else if (s.id === 'council_review') {
          note = (Array.isArray(parsed.councilDiscussion) ? parsed.councilDiscussion.join('；') : '') || '四角色评审会定稿通过'
        }

        const done = jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: parsed, councilNote: note })
        if (!done.accepted) return
      } catch (err) {
        const targetStep = err.retryStep || s.id
        /* 精确失活：绝不误删已完成的叙事开场白（narrative_writer）与前置步骤 */
        const resetList = Array.isArray(err.resetSteps)
          ? err.resetSteps
          : (err.retryStep ? ['commit_project'] : [])
        jobStore.提交步骤(jobId, generation, targetStep, {
          status: 'error',
          error: 分类错因(err),
          仅重置步骤: resetList,
        })
        return
      }
    }
  }

  function 本地角色硬体检(vaultDir) {
    const data = loadCardData(vaultDir)
    const critical = []
    const warnings = []
    const enhancements = []

    const name = String(data.card?.name || '').trim()
    if (!name) critical.push({ id: 'hard-no-name', title: '缺少角色/作品名称', detail: '角色卡尚未填写名称。', fixPrompt: '请根据现有设定为这张卡起一个贴合题材的作品/角色名称。' })
    const openings = Array.isArray(data.openings) ? data.openings : []
    const defaultOpening = openings.find(o => o.id === data.defaultOpeningId) || openings.find(o => o.isDefault) || openings[0]
    if (data.openingsEnabled !== false && !String(defaultOpening?.content || '').trim()) {
      critical.push({ id: 'hard-no-opening', title: '缺少有效默认开场白', detail: '当前默认开场正文为空。', fixPrompt: '请给当前默认开场补一段约 400 字的正文，保留其他开场。' })
    }
    const entries = Array.isArray(data.entries) ? data.entries : []
    const constChars = entries.filter(e => e.mode === 'constant').reduce((sum, e) => sum + String(e.content || '').length, 0)
    const tokenAudit = 评估注意力与Token体检({
      条目们: entries,
      变量们: Array.isArray(data.variables) ? data.variables : [],
      档位: 'standard',
    })
    for (const [ti, tip] of tokenAudit.提醒.slice(0, 4).entries()) {
      enhancements.push({
        id: 'token-tip-' + ti,
        title: '省 Token 与注意力优化建议',
        detail: tip,
        fixPrompt: `请只针对这条注意力优化建议做最小范围精简，不破坏剧情和人物核心设定：${tip}`,
      })
    }
    if (entries.length < 3) {
      enhancements.push({ id: 'hard-thin-world', title: '世界观与人物条目偏单薄', detail: `当前仅有 ${entries.length} 条设定。可以补充世界法则、队友/对手与可玩事件。`, fixPrompt: '请基于这张卡的题材，扩展 4 位有血有肉的队友/对手人物条目、2 个可探索地点与 3 个可玩支线事件。' })
    }

    const arch = String(data.card?.cardType || data.card?.制作区?.卡型 || data.card?.baseArchetype || '').toLowerCase()
    const varsArr = Array.isArray(data.variables) ? data.variables : []
    const isTrpg = !!(data.card?.跑团模组?.启用)
    const isGalOrStory = isTrpg || ['galgame', 'story', 'plain', 'normal', 'pure-story', 'pokemon'].includes(arch)
      || ['pokemon', '宝可梦'].includes(data.card?.战斗模组?.模式)
      || varsArr.some(v => /好感度_|心墙_|外壳_|破壁_|Gal关系/.test(String(v?.title || v?.name || '')))
      || entries.some(e => /Gal关系|好感阶梯|心防五态|攻略角色|开场分流/.test(String(e?.title || '') + String(e?.content || '').slice(0, 200)))

    if (isTrpg) {
      try {
        const { 跑团内核: K } = 加载跑团模块()
        const trpgEntries = entries.map(e => ({
          id: e.id || e.short,
          short: e.short,
          title: e.title,
          board: e._raw?.board || (e.category === '剧情事件' ? 'event' : 'entity'),
          sub: e._raw?.sub || e.category,
          flags: e._raw?.flags || [e.mode === 'constant' ? 'always' : 'ondemand', 'public'],
          content: e._raw?.content || { mode: 'plain_text', role: 'standard' },
          body: String(e.content || ''),
          hint: e._raw?.hint || '',
        }))
        const tChk = K.校验全部(data.card.跑团模组, trpgEntries, { strictExport: true })
        for (const [ti, iss] of (tChk.issues || []).entries()) {
          const item = {
            id: `hard-trpg-${iss.gate}-${ti}`,
            title: `跑团 ${iss.gate} 号门禁异常`,
            detail: iss.msg,
            fixPrompt: `请修复跑团 ${iss.gate} 号门禁问题（保持零剧透与零数字契约红线）：${iss.msg}`,
          }
          if (iss.level === 'red') critical.push(item)
          else warnings.push(item)
        }
        const varNames = new Set(varsArr.map(v => String(v?.title || v?.name || '').trim()))
        const missVars = (K.TRPG_VARS || []).filter(vn => !varNames.has(vn))
        if (missVars.length) {
          critical.push({
            id: 'hard-trpg-missing-vars',
            title: '缺少跑团契约/检查点变量',
            detail: `当前跑团卡缺少 ${missVars.join('、')} 变量定义。`,
            fixPrompt: '请通过跑团板块「写入进卡」补齐 7 个跑团契约与检查点变量。',
          })
        }
        const hasContractEjs = trpgEntries.some(e => e.content?.mode === 'ejs' && e.body.includes('契约_动作'))
        if (!hasContractEjs) {
          warnings.push({
            id: 'hard-trpg-missing-ejs',
            title: '缺少跑团演出契约 EJS 条目',
            detail: '未检测到读取「契约_动作」的 EJS 条目，AI 将无法按骰点契约演出。',
            fixPrompt: '请补回「跑团·本轮演出契约」EJS 条目。',
          })
        }
      } catch (err) {
        warnings.push({ id: 'hard-trpg-check-err', title: '跑团门禁体检跳过', detail: err.message, fixPrompt: '请核对跑团模组配置是否损坏。' })
      }
    }

    const worldPath = join(vaultDir, '世界定义.json')
    if (existsSync(worldPath)) {
      try {
        const w = JSON.parse(readFileSync(worldPath, 'utf8'))
        const packPath = join(vaultDir, 'world-council-pack.json')
        const pack = existsSync(packPath) ? JSON.parse(readFileSync(packPath, 'utf8')) : {}
        const chk = 校验世界与招式契约({
          模式: 'expand_similar',
          世界定义: w,
          招式们: w.技能们 || pack.招式们 || [],
          功法们: pack.功法们 || [],
          装备们: pack.装备们 || [],
          道具们: pack.道具们 || [],
        })
        for (const [i, err] of chk.严重错.slice(0, 6).entries()) {
          critical.push({ id: 'hard-world-' + i, title: '世界/招式引擎契约异常', detail: err, fixPrompt: `请修复这条引擎契约错误并确保使用真实效果原子与正确落点：${err}` })
        }
      } catch (e) {
        critical.push({ id: 'hard-world-json', title: '世界定义 JSON 损坏', detail: e.message, fixPrompt: '请按 eleckoi.free-world 格式重建合法的世界定义 JSON。' })
      }
    } else if (!isGalOrStory && !data.card?.战斗模组?.包) {
      enhancements.push({ id: 'hard-add-world', title: '可为其扩展专属招式/装备/世界体系', detail: '当前卡未附带独立战斗世界定义，可按需一键扩充招式、功法、装备与特殊规则机制。', fixPrompt: '请保持原角色设定不变，为其扩展一套贴合世界观的职业、12 个招式（含 3 个特殊规则类招式）、6 件装备与 6 种道具。' })
    }

    /* === 0-Token 全量实战硬检（A27~A33 / B47 WAV / 违常识雪景 / 36声型年龄错配 / 去AI味演法精简） === */
    const 启用条 = entries.filter(e => e && e.enabled !== false)
    const 声明变量集 = new Set([
      '*Gal关系结算', '_演出素材现场', '_事件信号运行', '_事件开场ID', '_支线运行', '_战斗现场',
      '玩家名', '玩家称呼', '__玩家称呼', 'user', 'char', '当前节点',
    ])
    for (const v of varsArr) {
      const vn = String(v?.title || v?.name || '').trim()
      if (vn) 声明变量集.add(vn)
    }

    // 1) A28 五态性格锁状态空洞 + A30 EJS 未声明变量 + A31 agent_selection_hint 残句
    const a28List = []
    const a30List = []
    const a31List = []
    const 括号对 = [['（', '）'], ['(', ')'], ['【', '】'], ['「', '」']]
    for (const e of 启用条) {
      const title = String(e.title || e.id || '未命名条目')
      const body = String(e.content || '')
      if (body.includes('试探') && body.includes('裂隙') &&
          (/(?:wall|墙|心墙\w*)\s*>\s*30\s*&&\s*(?:wall|墙|心墙\w*)\s*<=\s*50/i.test(body) ||
           /30\s*<\s*(?:wall|墙|心墙\w*)\s*&&\s*(?:wall|墙|心墙\w*)\s*<=\s*50/i.test(body))) {
        a28List.push(title)
      }
      if (varsArr.length > 0 && (e.content_mode === 'ejs' || /<%[\s\S]*?%>/.test(body))) {
        const 代码串 = [...body.matchAll(/<%[\s\S]*?%>/g)].map(m => m[0]).join('\n')
        for (const m of 代码串.matchAll(/\b(?:getvar|__ekGalGet)\(\s*(['"])([^'"\\]+)\1\s*\)/g)) {
          const vn = String(m[2] || '').trim()
          const 根名 = vn.split(/[.[\]]/)[0]
          if (vn && !声明变量集.has(vn) && !声明变量集.has(根名)) a30List.push(`${title}→${vn}`)
        }
      }
      const hint = String(e.agent_selection_hint || e.selection_hint || '').trim()
      if (hint) {
        const 括号失衡 = 括号对.some(([l, r]) => (hint.split(l).length - 1) > (hint.split(r).length - 1))
        if (括号失衡 || /[\/｜|、，,：:（(【「]$/.test(hint)) a31List.push(`${title}「${hint.slice(-12)}」`)
      }
    }
    if (a28List.length) {
      critical.push({
        id: 'hard-a28-lock-hole',
        title: 'A28 五态性格锁存在状态空洞',
        detail: `条目「${a28List.slice(0, 4).join('、')}」把「试探」写成了 wall > 30 && wall <= 50，导致心墙打低至 ≤30 时反而掉回强锁。`,
        fixPrompt: `请修复条目 ${a28List.slice(0, 4).join('、')} 中的五态性格锁条件：把「试探」放在「裂隙」之后并改为 好感 >= 30 && 心墙 <= 50。`,
      })
    }
    if (a30List.length) {
      warnings.push({
        id: 'hard-a30-undeclared-var',
        title: 'A30 EJS 读取了未声明变量',
        detail: `动态条目调用 getvar 读取了变量表中不存在的键（运行时恒返回 undefined）：${Array.from(new Set(a30List)).slice(0, 6).join('、')}。`,
        fixPrompt: `请核对并修复 EJS 未声明变量引用（如改用已声明变量或 _演出素材现场.地点 / 当前节点）：${Array.from(new Set(a30List)).slice(0, 6).join('、')}。`,
      })
    }
    if (a31List.length) {
      warnings.push({
        id: 'hard-a31-hint-truncated',
        title: 'A31 按需检索提示存在截断残句',
        detail: `以下条目的查阅提示括号未闭合或尾部截断：${a31List.slice(0, 5).join('、')}。`,
        fixPrompt: `请将以下按需条目的查阅提示人工浓缩为括号闭合、语义完整的 15~30 字短句：${a31List.slice(0, 5).join('、')}。`,
      })
    }

    // 2) A29 + A32 开场白 <say> 语音友好度与空标签/空【屏】检测
    const a29Empty = []
    const a29Long = []
    const a32Blank = []
    for (const [oi, op] of openings.entries()) {
      const oname = String(op?.title || (oi === 0 ? '默认开场' : `开场${oi + 1}`))
      const otxt = String(op?.content || '')
      if (!otxt) continue
      for (const m of otxt.matchAll(/<\s*(say|narrate)\b[^>]*>([\s\S]*?)<\s*\/\s*\1\s*>/gi)) {
        const tag = m[1].toLowerCase()
        const raw = String(m[2] || '').replace(/[\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, '').trim()
        if (!raw || /^["'“”‘’「」『』\s]+$/.test(raw)) {
          a32Blank.push(`${oname}含空<${tag}>`)
          continue
        }
        if (tag === 'say') {
          const 净 = raw.replace(/<[^>]+>/g, '').trim()
          if (!/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7afA-Za-z0-9]/.test(净)) a29Empty.push(`${oname}「${净.slice(0, 8)}」`)
          else if (净.length > 75) a29Long.push(`${oname}(${净.length}字)`)
        }
      }
      const 屏段 = otxt.split(/【\s*(?:屏|界面)\s*】[^\r\n]*/)
      if (屏段.length > 1) {
        屏段.forEach((段, idx) => {
          const 段净 = String(段 || '').replace(/^\s*\{[\s\S]*?\}\s*/, '').trim()
          if (!段净) return
          const 有正文 = /<\s*(?:say|narrate)\b[^>]*>[\s\S]*?\S[\s\S]*?<\s*\/\s*(?:say|narrate)\s*>/i.test(段净) ||
            段净.split(/\r?\n/).some(ln => {
              const t = ln.trim()
              return t && !/^【(?:场景|地点|在场|出场|服装)】/.test(t) && !/^@@/.test(t) && !/^\[\[?EV/.test(t)
            })
          if (!有正文) a32Blank.push(`${oname}第${idx + 1}屏仅元数据无台词`)
        })
      }
    }
    if (a32Blank.length) {
      warnings.push({
        id: 'hard-a32-blank-tag',
        title: 'A32 开场白含空白标签或无台词空【屏】',
        detail: `易在切屏时造成对话框空白停顿：${Array.from(new Set(a32Blank)).slice(0, 5).join('、')}。`,
        fixPrompt: `请清理开场白中的空白 <say>/<narrate> 标签，并将【场景】/【在场】与首句台词合并同屏：${Array.from(new Set(a32Blank)).slice(0, 5).join('、')}。`,
      })
    }
    if (a29Empty.length || a29Long.length) {
      const 细 = [
        a29Empty.length ? `纯标点空台词：${a29Empty.slice(0, 4).join('、')}` : '',
        a29Long.length ? `>75字超长单句（影响本地语音首句速度）：${a29Long.slice(0, 4).join('、')}` : '',
      ].filter(Boolean).join('；')
      warnings.push({
        id: 'hard-a29-tts-say',
        title: 'A29 开场白 <say> 语音流畅度提醒',
        detail: 细,
        fixPrompt: `请优化开场白 <say>：把纯标点沉默描写改为 <narrate>，将超过 75 字的长独白在自然停顿处拆成 20~45 字呼吸句。`,
      })
    }

    // 3) A27 导图关系闭环 / 孤儿次数 / 关系档名死锁（如「普通以上」vs「寻常」） + 春夏秋雪违背常识检测
    const projDir = dirname(vaultDir)
    const graphPath = [join(vaultDir, 'storymap.json'), join(projDir, 'storymap.json'), join(vaultDir, 'graph.json')].find(p => existsSync(p))
    if (graphPath) {
      try {
        const g = JSON.parse(readFileSync(graphPath, 'utf8'))
        const 关系们 = Array.isArray(g?.关系) ? g.关系 : []
        const 节点们 = Array.isArray(g?.节点) ? g.节点 : []
        const 连线们 = Array.isArray(g?.连线) ? g.连线 : []
        const 是Gal图 = g?.模式 === 'galgame' || 关系们.some(r => /^好感度_/.test(String(r?.变量 || '')))
        if (是Gal图 && 节点们.length >= 2) {
          const 全部影响 = [
            ...节点们.flatMap(n => [...(Array.isArray(n?.关系影响) ? n.关系影响 : []), ...(Array.isArray(n?.结算?.关系影响) ? n.结算.关系影响 : [])]),
            ...连线们.flatMap(l => [...(Array.isArray(l?.关系影响) ? l.关系影响 : []), ...(Array.isArray(l?.结果?.关系影响) ? l.结果.关系影响 : [])]),
          ].filter(e => e && typeof e === 'object')
          const 有好感结算 = 全部影响.some(e => /^好感度_/.test(String(e.变量 || '')))
            || 连线们.some(l => l?.结果?.变更 && Object.keys(l.结果.变更).some(k => /^好感度_/.test(k)))
          if (!有好感结算) {
            critical.push({
              id: 'hard-a27-no-affection',
              title: 'A27 Gal 导图缺少好感度结算（好感永不动）',
              detail: `导图声明了角色好感度关系，但全图 ${节点们.length} 个节点与连线均未配置任何 好感度_* 关系影响。`,
              fixPrompt: '请为关键与支线导图节点补齐合理的好感度_* 与 心墙_* 关系影响，并确认受影响角色已列入节点参与人物。',
            })
          }
          const 档名集 = new Set(关系们.flatMap(r => (Array.isArray(r?.档) ? r.档 : []).map(d => String(d?.名 || '').trim())).filter(Boolean))
          const 次数写集 = new Set(节点们.map(n => String(n?.次数变量 || '').trim()).filter(Boolean))
          const 孤儿次数 = []
          const 死关系档 = []
          const 扫门槛项 = (c, 标题) => {
            if (!c || typeof c !== 'object') return
            if (Array.isArray(c)) { c.forEach(x => 扫门槛项(x, 标题)); return }
            const vn = String(c.变量 || '').trim()
            if (vn.startsWith('次数_') && 次数写集.size > 0 && !次数写集.has(vn)) 孤儿次数.push(`${标题}→${vn}`)
            const relReq = String(c.关系 || '').trim()
            if (relReq && !/^(?:且|或|and|or)$/i.test(relReq) && !Array.isArray(c.条件) && !Array.isArray(c.条件们) && 档名集.size > 0) {
              const 净档 = relReq.replace(/(?:以上|以下|及以上|及以下|\+)$/, '').trim()
              if (净档 && !档名集.has(净档)) 死关系档.push(`${标题}「${relReq}」`)
            }
            for (const sub of Object.values(c)) if (sub && typeof sub === 'object') 扫门槛项(sub, 标题)
          }
          for (const n of 节点们) 扫门槛项(n?.门槛, n?.标题 || n?.id || '?')
          if (孤儿次数.length) {
            critical.push({
              id: 'hard-a27-orphan-count',
              title: 'A27 导图存在孤儿次数门槛（事件死锁）',
              detail: `门槛引用了从不被任何节点递增的次数变量：${Array.from(new Set(孤儿次数)).slice(0, 5).join('、')}。`,
              fixPrompt: `请把以下孤儿次数门槛对齐到实际被节点递增的 次数_* 变量名：${Array.from(new Set(孤儿次数)).slice(0, 5).join('、')}。`,
            })
          }
          if (死关系档.length) {
            critical.push({
              id: 'hard-a27-dead-rel-gate',
              title: 'A27 节点关系门槛写错档名（永远无法触发）',
              detail: `门槛要求的关系档不在当前关系阶段表（${[...档名集].join('/')}）内：${Array.from(new Set(死关系档)).slice(0, 5).join('、')}。`,
              fixPrompt: `请把以下节点门槛的关系档位名改为当前关系表中的合法档名（${[...档名集].join('/')}）：${Array.from(new Set(死关系档)).slice(0, 5).join('、')}。`,
            })
          }
        }
        // 春/夏/秋·雪天违背常识场景检测
        const 文本图 = JSON.stringify(g?.自动背景 || g?.场景与天气 || '')
        if (/(?:春|夏|秋)[^"\n]{0,8}(?:雪|暴雪|初雪|飘雪)/.test(文本图)) {
          warnings.push({
            id: 'hard-absurd-snow',
            title: '场景规则含违背常识的春/夏/秋雪天',
            detail: '检测到自动换景规则中存在春季/夏季/秋季配雪天的不合理组合，白占包体且出戏。',
            fixPrompt: '请清理自动换景中的春/夏/秋雪天规则与对应冗余背景，仅保留冬季雪景或切用精简场景包 campus_urban_compact。',
          })
        }
      } catch {}
    }

    // 4) B47 工程未压缩大 WAV 音频检测
    const 大WAV = []
    const 扫目录WAV = (dir, depth = 0) => {
      if (depth > 3 || !existsSync(dir)) return
      try {
        for (const ent of readdirSync(dir, { withFileTypes: true })) {
          const fp = join(dir, ent.name)
          if (ent.isDirectory()) 扫目录WAV(fp, depth + 1)
          else if (/\.wav$/i.test(ent.name)) {
            const sz = statSync(fp).size
            if (sz > 2 * 1024 * 1024) 大WAV.push(`${ent.name}(${(sz / 1048576).toFixed(1)}MB)`)
          }
        }
      } catch {}
    }
    扫目录WAV(join(projDir, 'assets'))
    扫目录WAV(join(vaultDir, 'media'))
    if (大WAV.length) {
      warnings.push({
        id: 'hard-b47-wav',
        title: 'B47 含超 2MB 未压缩 WAV 音频',
        detail: `发现 ${大WAV.length} 个未压缩 WAV（${大WAV.slice(0, 4).join('、')}），建议在工作台压为 128kbps MP3（可瘦身 ~90%）。`,
        fixPrompt: '',
      })
    }

    // 5) 36 声型全年龄配声卡年龄/性别错配检测
    const 原始声 = data.card?.角色语音?.characters || data.card?.角色语音?.角色 || data.card?.voiceCards || null
    if (原始声 && typeof 原始声 === 'object') {
      const 人物简述 = {}
      for (const e of 启用条) {
        const nm = String(e.title || '').replace(/^(?:人物|角色)[·：\s]+/, '').split(/[（(·：\s]/)[0]
        if (nm) 人物简述[nm] = String(e.content || '').slice(0, 120)
      }
      const 错配 = 校验配声卡年龄性别(原始声, 人物简述)
      if (错配.length) {
        warnings.push({
          id: 'hard-voice-age-mismatch',
          title: '角色语音声线年龄段/性别错配',
          detail: 错配.slice(0, 4).map(x => `${x.原因}（${x.建议}）`).join('；'),
          fixPrompt: '',
        })
      }
    }

    // 6) 常驻「去 AI 味」演法体检（防长篇说教烧 Token，也提醒无演法时补 1 套 ~110 字精简版）
    const 常驻全文 = 启用条.filter(e => e.mode === 'constant' || e.trigger_mode === 'always').map(e => String(e.content || '')).join('\n')
    const 演法段匹配 = 常驻全文.match(/(?:【演法】|去\s*AI\s*味|活人[声道演法]|写作规范|文风要求)[\s\S]{0,1200}/)
    if (演法段匹配 && 演法段匹配[0].length > 360) {
      enhancements.push({
        id: 'hard-slop-prompt-fat',
        title: '常驻「去 AI 味」演法偏冗长（可省数百常驻 Token）',
        detail: `检测到常驻写作/去 AI 味说明约 ${演法段匹配[0].length} 字，建议压缩为对应题材的 110 字（~85 Token）极简演法（二次元/现代国内都市/修仙/西幻四选一）。`,
        fixPrompt: '请把常驻词条中冗长的写作/去AI味规范精简压缩为贴合本题材的 110 字极简【演法】（约 85 Token），不改其他设定。',
      })
    } else if (!/【演法】|去\s*AI\s*味|活人|禁抖机灵|翻译腔/.test(常驻全文) && 启用条.length > 0) {
      const 建议演法 = 判定题材演法({ cardType: arch, baseArchetype: data.card?.baseArchetype, input: String(data.card?.description || '') + '\n' + 常驻全文.slice(0, 600) })
      enhancements.push({
        id: 'hard-slop-prompt-add',
        title: `可补 1 条「${建议演法.名}」极简去 AI 味演法（仅 ~85 Token）`,
        detail: `当前常驻设定未含精简演法约束，补入对应题材的 110 字【演法】可显著减少 AI 腔且几乎不占常驻预算。`,
        fixPrompt: `请在常驻核心总纲或输出格式规定的末尾补充以下 110 字极简演法（保留其余原文不动）：\n${建议演法.正文}`,
      })
    }

    return {
      cardName: name || '未命名角色',
      entryCount: entries.length,
      constChars,
      openingCount: openings.length,
      variableCount: varsArr.length,
      critical,
      warnings,
      enhancements,
    }
  }

  return async function handleMobileRoute(req, res, path, url, body) {
    if (!path.startsWith('/api/mobile/')) return false
    if (!T28本机请求(req)) {
      json(res, 403, { ok: false, error: '手机工作台接口仅允许本机同源访问' })
      return true
    }

    try {
      if (path === '/api/mobile/models' && req.method === 'GET') {
        const cat = await 拉取可用模型清单()
        const { _rawModels, ...pub } = cat
        json(res, 200, pub)
        return true
      }

      if (path === '/api/mobile/models/select' && req.method === 'POST') {
        const next = 合并偏好({
          provider: body?.provider,
          model: body?.model,
          thinking: body?.thinking,
          reasoningEffort: body?.reasoningEffort,
        })
        const cat = await 拉取可用模型清单(next)
        if (!cat.selected) {
          const unavailable = cat.unavailableProviders.includes(next.provider) || !cat.hostOk
          json(res, unavailable ? 503 : 400, { ok: false, error: unavailable
            ? '提供方暂时无法返回模型目录，请稍后重试' : '所选模型不在该提供方目录中，请重新选择' })
          return true
        }
        写JSON(prefsPath, next)
        const { _rawModels, ...pub } = cat
        json(res, 200, { ...pub, saved: next })
        return true
      }

      if (path === '/api/mobile/world-job' && req.method === 'GET') {
        const job = 读取可见任务()
        json(res, 200, {
          ok: true,
          job,
          stepsMeta: 手机制卡步骤元数据(job?.params),
          tiersMeta: 世界体量底线表,
          running: !!activeRun,
        })
        return true
      }

      if (path === '/api/mobile/world-job/output' && req.method === 'GET') {
        const job = jobStore.读取()
        const type = url.searchParams.get('type')
        const result = job?.resultProject
        if (job?.status !== 'done' || job.jobId !== url.searchParams.get('jobId') || !result?.isTrpg ||
          !result.deliverables || !['player', 'author'].includes(type)) {
          json(res, 404, { ok: false, error: '本次跑团成品尚未就绪或任务已变更' })
        } else {
          await 下载跑团一键交付(res, result, job.jobId, type)
        }
        return true
      }

      if (path === '/api/mobile/world-job/reset' && req.method === 'POST') {
        const job = jobStore.新建任务({ 输入: '', 世界模式: 'auto', 卡型: 'auto', 档位: 'standard', 开启深度评审: true })
        jobStore.标记交付结果(job.jobId, job.generation, { status: 'idle', currentStep: null })
        activeRun?.controller.abort()
        activeRun = null
        json(res, 200, { ok: true, job: jobStore.读取() })
        return true
      }

      if (path === '/api/mobile/world-job/start' && req.method === 'POST') {
        if (activeRun) {
          json(res, 409, { ok: false, error: '当前已有制卡任务在运行中，请等待当前步骤完成' })
          return true
        }
        const 输入 = String(body?.input || '').trim()
        if (输入.length < 6) {
          json(res, 400, { ok: false, error: '请至少输入一段 6 字以上的文章、设定或想法思路' })
          return true
        }
        const 世界模式 = ['auto', 'expand_similar', 'create_new_world'].includes(body?.worldMode) ? body.worldMode : 'auto'
        const 卡型 = ['auto', 'generic', 'cultivation', 'galgame', 'pokemon', 'trpg', 'plain'].includes(body?.cardType) ? body.cardType : 'auto'
        const 跑团框架 = ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery'].includes(body?.trpgFramework) ? body.trpgFramework : 'coc7e'
        const 跑团一键模式 = 卡型 === 'trpg' ? (body?.trpgOneClickMode === 'deep' ? 'deep' : 'simple') : ''
        const 跑团主题 = 跑团一键模式 && 加载跑团模块().跑团规则库.主题列表().some(x => x.id === body?.trpgTheme) ? body.trpgTheme : ''
        if (跑团一键模式 && 输入.length > 24000) {
          json(res, 400, { ok: false, error: '本次跑团一键制卡最多读取 24000 字，请先保留与玩家可玩主线直接相关的原文' })
          return true
        }
        const 档位 = ['starter', 'standard', 'rich'].includes(body?.tier) ? body.tier : 'standard'
        const 开启深度评审 = 跑团一键模式 !== 'simple' && body?.enableCouncil !== false
        const 内置场景包 = ['campus_urban_compact', 'campus_town_seasons', 'campus', 'town', 'nature_seasons', 'none', ''].includes(String(body?.builtinScenePack || ''))
          ? String(body?.builtinScenePack || '')
          : ''
        const run = { controller: new AbortController() }
        activeRun = run
        try {
          const cat = await 拉取可用模型清单()
          if (activeRun !== run) {
            json(res, 409, { ok: false, error: '制卡任务已重置，请重新开始' })
            return true
          }
          if (!cat.selected) {
            json(res, 503, { ok: false, error: '未检测到可用 AI 模型，请先在手机 ElecKoi 底部「模型」页配置模型' })
            return true
          }
          const job = jobStore.新建任务({ 输入, 世界模式, 卡型, 跑团框架, 跑团一键模式, 跑团主题, 档位, 开启深度评审, 内置场景包, 模型信息: cat.selected })
          开始运行(job, run)
          run.started = true
          json(res, 200, { ok: true, job })
          return true
        } finally {
          if (!run.started && activeRun === run) activeRun = null
        }
      }

      if (path === '/api/mobile/world-job/retry' && req.method === 'POST') {
        if (activeRun) {
          json(res, 409, { ok: false, error: '当前任务正在运行中，请稍候' })
          return true
        }
        let cur = 读取可见任务()
        if (!cur || !cur.params?.输入) {
          json(res, 400, { ok: false, error: '没有可重试的任务，请先输入想法开始制卡' })
          return true
        }
        const expectedHash = 算输入指纹(cur.params)
        if (cur.inputHash !== expectedHash) {
          json(res, 409, { ok: false, error: '任务输入参数已变更，请点「全部重来」启动新代次' })
          return true
        }
        if (cur.status !== 'error') {
          json(res, 409, { ok: false, error: '当前制卡任务没有失败的步骤可重试' })
          return true
        }
        const run = { controller: new AbortController() }
        activeRun = run
        try {
          // 同步最新模型与思考档位选择，确保用户在报错后切换模型或调低思考档位点「重试当前步骤」能立即生效
          const cat = await 拉取可用模型清单().catch(() => null)
          if (activeRun !== run) {
            json(res, 409, { ok: false, error: '制卡任务已重置，请重新开始' })
            return true
          }
          if (cat?.selected) {
            cur = jobStore.标记交付结果(cur.jobId, cur.generation, { modelInfo: cat.selected }) || cur
          }
          开始运行(cur, run)
          run.started = true
          json(res, 200, { ok: true, job: jobStore.读取() })
          return true
        } finally {
          if (!run.started && activeRun === run) activeRun = null
        }
      }

      if (path === '/api/mobile/world-job/skip-review' && req.method === 'POST') {
        if (activeRun) {
          json(res, 409, { ok: false, error: '当前任务正在运行中，请稍候' })
          return true
        }
        const cur = 读取可见任务()
        if (!cur || !cur.steps?.narrative_writer || cur.steps.narrative_writer.status !== 'done') {
          json(res, 400, { ok: false, error: '第 1～4 步尚未全部完成，暂不可跳过第 5 步评审' })
          return true
        }
        const skipOut = {
          verdict: 'pass',
          councilDiscussion: ['用户跳过 AI 交叉复审，改由 0-Token 程序自动纠偏与硬契约校验直接落盘'],
          fixedMoves: [],
          fixedOpening: '',
          skippedByUser: true,
        }
        const mark = jobStore.提交步骤(cur.jobId, cur.generation, 'council_review', {
          status: 'done',
          output: skipOut,
          councilNote: '已跳过 AI 交叉复审（0 Token 消耗），直接进入第 6 步写入工程',
        })
        if (!mark.accepted) {
          json(res, 409, { ok: false, error: '任务状态已变更，请刷新后重试' })
          return true
        }
        const run = { controller: new AbortController() }
        activeRun = run
        try {
          开始运行(mark.job, run)
          run.started = true
          json(res, 200, { ok: true, job: jobStore.读取() })
          return true
        } finally {
          if (!run.started && activeRun === run) activeRun = null
        }
      }

      if (path === '/api/mobile/characters' && req.method === 'GET') {
        try {
          const [dir, cap] = await Promise.all([
            调角色资产桥('/characters', {}, 10000),
            调角色资产桥('/native-import-status', {}, 10000).catch(() => null),
          ])
          json(res, 200, {
            ok: true,
            items: Array.isArray(dir?.items) ? dir.items : [],
            canReadback: !!cap?.readbackAvailable,
            canImportNew: !!cap?.available,
          })
        } catch (e) {
          json(res, 200, { ok: true, items: [], canReadback: false, canImportNew: false, bridgeError: e.message })
        }
        return true
      }

      if (path === '/api/mobile/characters/load' && req.method === 'POST') {
        const characterId = String(body?.characterId || '').trim()
        if (!/^[\w-]{1,200}$/.test(characterId)) {
          json(res, 400, { ok: false, error: '角色编号无效' })
          return true
        }
        if (loadingCharacter) 工程忙()
        loadingCharacter = true
        try {
          const rb = await 调角色资产桥('/native-readback', { characterId, asFile: true, includePortraitRefs: false }, 180000)
          if (!rb || rb.ok !== true || (!rb.zipPath && !rb.base64)) {
            json(res, 502, { ok: false, error: rb?.error || '读回角色卡包失败' })
            return true
          }
          let sourceSha256 = ''
          let imported = null
          if (rb.zipPath) {
            try {
              sourceSha256 = await sha256File(rb.zipPath)
              imported = await importCardIntoNewProject(rb.zipPath, {
                sourceCharacterId: characterId,
                sourceName: rb.name,
              })
              // Keep untouched original ZIP backup & origin receipt for non-destructive proof (zero-buffer copy)
              const backupDir = join(imported.projectDir, 'backups')
              mkdirSync(backupDir, { recursive: true })
              copyFileSync(rb.zipPath, join(backupDir, 'original-source.zip'))
            } finally {
              try { unlinkSync(rb.zipPath) } catch {}
            }
          } else {
            const zipBuf = Buffer.from(rb.base64, 'base64')
            sourceSha256 = createHash('sha256').update(zipBuf).digest('hex')
            imported = await importCardIntoNewProject(zipBuf, {
              sourceCharacterId: characterId,
              sourceName: rb.name,
            })
            const backupDir = join(imported.projectDir, 'backups')
            mkdirSync(backupDir, { recursive: true })
            writeFileSync(join(backupDir, 'original-source.zip'), zipBuf)
          }
          writeFileSync(join(imported.vaultDir, 'source-origin.json'), JSON.stringify({
            sourceCharacterId: characterId,
            sourceName: rb.name || imported.cardName,
            sourceSha256,
            loadedAt: new Date().toISOString(),
            nonDestructive: true,
          }, null, 2) + '\n', 'utf8')

          const hardCheck = 本地角色硬体检(imported.vaultDir)
          json(res, 200, {
            ok: true,
            projectName: imported.projectName, projectInstance: imported.projectInstance,
            sourceCharacterId: characterId,
            sourceName: rb.name || imported.cardName,
            sourceSha256,
            hardCheck,
            undoAvailable: false,
          })
          return true
        } finally { loadingCharacter = false }
      }

      if (path === '/api/mobile/characters/diagnose' && req.method === 'POST') {
        const ctx = 当前匹配项目(body?.projectName, null, body?.projectInstance)
        const revision = 工程指纹(ctx)
        const hardCheck = 本地角色硬体检(ctx.VAULT)
        const data = loadCardData(ctx.VAULT)
        let aiDiag = null
        let aiError = ''
        let model = null
        if (body?.useAI !== false) {
          try {
            const allOpenings = Array.isArray(data.openings) ? data.openings : []
            const defaultOpening = allOpenings.find(o => o.id === data.defaultOpeningId) || allOpenings.find(o => o.isDefault) || allOpenings[0]
            const openingsSummary = allOpenings.map((o, idx) => ({
              index: idx,
              id: o?.id || `open_${idx + 1}`,
              title: String(o?.title || (idx === 0 ? '默认开场' : `备选开场 ${idx + 1}`)),
              isDefault: o === defaultOpening,
              hasVarVersion: Boolean(o?.variableVersionId),
              initialOverview: o?.initialOverview,
              fullLength: String(o?.content || '').length,
              excerpt: String(o?.content || '').slice(0, 260),
            }))

            const allVars = Array.isArray(data.variables) ? data.variables : []
            const varPriority = v => {
              const nm = String(v?.title || v?.name || '')
              if (/身份|姓名|主角|知情|开场|模式|篇章|日期|时段|在场|路线/.test(nm)) return 0
              if (/好感|心墙|外壳|破壁|关系/.test(nm)) return 1
              return 2
            }
            const sortedVars = allVars.slice().sort((a, b) => varPriority(a) - varPriority(b))
            const varsSummary = sortedVars.slice(0, 48).map(v => ({
              name: String(v?.title || v?.name || ''),
              type: String(v?.type || ''),
              defaultValue: v && typeof v === 'object' ? 变量初值(v) : undefined,
              desc: String(v?.description || '').slice(0, 48),
            }))
            const remainingVarNames = sortedVars.slice(48).map(v => String(v?.title || v?.name || '')).filter(Boolean)

            const allEntries = Array.isArray(data.entries) ? data.entries : []
            const entryIndex = allEntries.map(e => ({
              title: String(e.title || ''),
              mode: e.mode,
              fullLength: String(e.content || '').length,
            }))
            const prioritizedEntries = [
              ...allEntries.filter(e => e.mode === 'constant'),
              ...allEntries.filter(e => e.mode !== 'constant'),
            ]
            const sampleEntries = prioritizedEntries.slice(0, 16).map(e => ({
              title: e.title,
              mode: e.mode,
              fullLength: String(e.content || '').length,
              excerpt: String(e.content || '').slice(0, 180),
            }))

            const { parsed: diagParsed, res: resp } = await 调用并提取JSON({
              system: [
                '你是【ElecKoi 角色卡资深诊断官】。结合程序硬体检与卡内容，输出简洁、可执行、直击痛点的诊断报告 JSON。严格只输出一个以 { 开头、以 } 结尾的 JSON 对象。',
                '【诊断铁律——严禁误报与重复】：',
                '1. 程序硬体检（hardCheck）已全自动扫描结构、变量、引擎契约、A27~A32、WAV体积、声线年龄错配与常驻Token；**严禁把 hardCheck 里已列出的条目换个说法重复报一遍**！你只专注深挖程序查不出来的【人物活人度与OOC风险、对白AI味/翻译腔、开场白抓力、分支节奏与玩法闭环、跨卡串味】。',
                '2. 下面提供给你的所有 excerpt 字段仅为诊断工具为节省上下文自动截取的前 180~260 字片段（真实完整长度见 fullLength），原卡正文并没有被截断！严禁以「excerpt/preview 被截断或结尾不完整」作为问题报错！',
                '3. 通读全部开场白总览与作者变量总览，区分默认开场、变量版本与每个开场的初值。initialOverview 只展示摘选的初值，未展示某项不能据此判定变量缺失。若作者禁用独立开场，请尊重设置。',
                '4. 若是校园恋爱 Galgame 或纯剧情卡，不要强行建议添加战斗招式、功法、装备数值系统。',
                '5. 若卡片本身结构严谨、无真实致命冲突，critical 数组可以为空 []，绝不为凑数而编造严重缺陷！每组最多输出 3 条高含金量建议。',
              ].join('\n'),
              prompt: [
                `角色名：${data.card?.name || '未命名'}`,
                `卡型标记：${data.card?.cardType || data.card?.制作区?.卡型 || data.card?.baseArchetype || '未显式标注'}`,
                `开场是否启用：${data.openingsEnabled !== false}`,
                `简介：${String(data.card?.description || '').slice(0, 400)}`,
                `全部开场白总览（共 ${allOpenings.length} 个；excerpt 为工具节选，非原卡截断）：${JSON.stringify(openingsSummary)}`,
                `作者变量总览（共 ${allVars.length} 个，已展示核心前 ${varsSummary.length} 个）：${JSON.stringify(varsSummary)}`,
                remainingVarNames.length ? `其余变量名清单（${remainingVarNames.length} 个）：${remainingVarNames.slice(0, 120).join('、')}` : '',
                `全部条目完整目录（共 ${allEntries.length} 条）：${JSON.stringify(entryIndex)}`,
                `重点条目节选（前 ${sampleEntries.length} 条；excerpt 为工具节选，非原卡截断）：${JSON.stringify(sampleEntries)}`,
                `程序硬体检已发现：${JSON.stringify({ critical: hardCheck.critical, warnings: hardCheck.warnings })}`,
                '',
                '请输出严格 JSON：',
                '{',
                '  "summary": "一句话客观总评（含最值得先改的点）",',
                '  "worldType": "当前识别的世界观/卡型",',
                '  "critical": [{"id":"ai-c1","title":"...","detail":"...","fixPrompt":"给改卡AI的明确指令"}],',
                '  "warnings": [{"id":"ai-w1","title":"...","detail":"...","fixPrompt":"..."}],',
                '  "enhancements": [{"id":"ai-e1","title":"...","detail":"...","fixPrompt":"..."}]',
                '}',
              ].filter(Boolean).join('\n'),
              sessionId: `mobile-diag:${ctx.PROJ_NAME}:${Date.now()}`,
              maxTokens: 6000,
              timeoutMs: 240000,
              必填键: ['summary', 'critical', 'warnings', 'enhancements'],
            })
            aiDiag = diagParsed
            model = {
              provider: resp.provider,
              model: resp.model,
              channel: resp.channel,
              requestedThinking: resp.requestedThinking,
              appliedThinking: resp.appliedThinking,
            }
          } catch (e) {
            aiError = e.message || 'AI 深度诊断暂不可用，已展示程序硬体检结果'
          }
        }
        检查工程未改(ctx, revision)
        json(res, 200, {
          ok: true,
          projectName: ctx.PROJ_NAME, projectInstance: ctx.projectInstance,
          undoAvailable: 可撤销(ctx),
          hardCheck,
          diagnosis: {
            summary: aiDiag?.summary || `已完成程序体检：严重项 ${hardCheck.critical.length} · 建议 ${hardCheck.warnings.length} · 可扩展 ${hardCheck.enhancements.length}`,
            worldType: aiDiag?.worldType || data.card?.baseArchetype || '通用角色卡',
            critical: [...hardCheck.critical, ...(Array.isArray(aiDiag?.critical) ? aiDiag.critical : [])],
            warnings: [...hardCheck.warnings, ...(Array.isArray(aiDiag?.warnings) ? aiDiag.warnings : [])],
            enhancements: [...hardCheck.enhancements, ...(Array.isArray(aiDiag?.enhancements) ? aiDiag.enhancements : [])],
          },
          aiError,
          model,
        })
        return true
      }

      if (path === '/api/mobile/characters/chat-edit' && req.method === 'POST') {
        const instruction = String(body?.instruction || '').trim()
        if (!instruction) {
          json(res, 400, { ok: false, error: '请输入你想修改或扩充的内容' })
          return true
        }
        const ctx = 当前匹配项目(body?.projectName, null, body?.projectInstance)
        if (busyProjects.has(ctx.VAULT)) 工程忙()
        busyProjects.add(ctx.VAULT)
        try {
          const data = loadCardData(ctx.VAULT)
          const before = 捕获改卡原文(ctx)
          const revision = 工程指纹(ctx)
          const editOpeningsInfo = (data.openings || []).map((o, index) => ({
            index, id: o.id, title: o.title,
            isDefault: o.id === data.defaultOpeningId || (!data.defaultOpeningId && index === 0),
            fullLength: String(o.content || '').length,
            excerpt: String(o.content || '').slice(0, 1400),
          }))
          const mentioned = e => !!e.title && instruction.includes(e.title)
          let budget = 12000
          const entryIndex = [...(data.entries || [])].sort((a, b) => Number(mentioned(b)) - Number(mentioned(a)))
            .slice(0, 120).map(e => {
              const excerpt = e.content.slice(0, Math.min(budget, mentioned(e) ? 1400 : 160))
              budget -= excerpt.length
              return { id: e.id, title: e.title, mode: e.mode, fullLength: e.content.length, excerpt }
            })
          const { parsed: patch } = await 调用并提取JSON({
            system: '你是 ElecKoi 角色卡精准改卡师。只修改本轮明确指定的内容，其他字段省略。多个开场时需要提供准确的 openingId 或 openingIndex。原文为工具节选时避免把未展示的正文覆盖掉。严格只输出一个以 { 开头、以 } 结尾的 JSON 对象。',
            prompt: [
              '角色：' + (data.card?.name || '未命名') + '，简介：' + String(data.card?.description || '').slice(0, 1400),
              '卡型与战斗模式：' + JSON.stringify([data.card?.cardType, data.card?.制作区?.卡型, data.card?.战斗模组?.模式]),
              '现有条目名：' + JSON.stringify(entryIndex),
              '现有开场（excerpt 为节选）：' + JSON.stringify(editOpeningsInfo),
              构造效果原子速查文本(),
              '复杂招式需给明确队员或全体。功法、道具和装备必须有当前战斗模式的正式落点，纯剧情、Galgame、宝可梦不附加通用战斗体系。',
              '作者本轮要求：' + instruction,
              '条目或开场 excerpt 短于 fullLength 时，只允许局部替换。开场用 openingReplace，条目用 upsertEntries 内的 replace，简介用 descriptionReplace，结构均为 {"from":"能唯一定位的原句","to":"替换文字"}。保留其余原文。',
              '只输出这组键里实际要改的值。新增条目省略 id，更新现有条目精确引用 id，只在明确要求时改 mode 或 keywords。',
              '{"cardPatch":{"name":null,"description":null},"openingId":null,"openingIndex":null,"openingContent":null,',
              '"newOpening":{"title":"标题","content":"正文"},',
              '"upsertEntries":[{"id":"已有条目ID","title":"标题","category":"人物/世界观/剧情事件","mode":"ondemand/constant","keywords":["关键词"],"content":"正文"}],',
              '"addMoves":[],"addArts":[],"addGear":[],"addItems":[]}',
            ].join('\n'),
            sessionId: 'mobile-edit:' + ctx.PROJ_NAME + ':' + randomUUID(),
            maxTokens: 10000,
            timeoutMs: 240000,
          })

          检查工程未改(ctx, revision)
          const { update, changes, warnings: validationWarnings } = 拟改正文(data, patch, entryIndex)
          let combat = null
          if (['addMoves', 'addArts', 'addGear', 'addItems'].some(k => Array.isArray(patch[k]) && patch[k].length)) {
            combat = buildMobileCombatPatch({
              card: update.card || data.card,
              worldDef: JSON.parse(before.files['世界定义.json']),
              pack: JSON.parse(before.files['world-council-pack.json']),
              patch,
            })
            validationWarnings.push(...combat.validationWarnings)
            if (combat.changed) {
              update.card = combat.card
              changes.push(...combat.changes)
            }
          }

          if (Object.keys(update).length) {
            mkdirSync(join(ctx.PROJECT, 'backups'), { recursive: true })
            try {
              saveCardData(ctx.VAULT, update)
              if (combat?.changed) {
                if (combat.worldDef != null) 写JSON(join(ctx.VAULT, '世界定义.json'), combat.worldDef)
                if (combat.pack != null) 写JSON(join(ctx.VAULT, 'world-council-pack.json'), combat.pack)
              }
              const afterHash = 改卡指纹(捕获改卡原文(ctx))
              if (afterHash !== 改卡指纹(before)) {
                写JSON(撤销路径(ctx), { version: 2, at: new Date().toISOString(), before, afterHash })
              } else {
                changes.length = 0
              }
            } catch (err) {
              恢复改卡原文(ctx, before)
              throw err
            }
          }
          json(res, 200, {
            ok: true,
            projectName: ctx.PROJ_NAME, projectInstance: ctx.projectInstance,
            reply: changes.length ? '已将以下改动保存到当前工程。' : '本轮没有保存任何改动。',
            changes,
            validationWarnings,
            undoAvailable: 可撤销(ctx),
          })
          return true
        } finally {
          busyProjects.delete(ctx.VAULT)
        }
      }

      if (path === '/api/mobile/characters/undo' && req.method === 'POST') {
        const ctx = 当前匹配项目(body?.projectName, null, body?.projectInstance)
        if (busyProjects.has(ctx.VAULT)) 工程忙()
        const undoFile = 撤销路径(ctx)
        const undoText = 读可选原文(undoFile)
        if (undoText === null) {
          json(res, 404, { ok: false, error: '没有可撤销的上一轮改动' })
          return true
        }
        const snap = JSON.parse(undoText)
        const current = 捕获改卡原文(ctx)
        if (snap?.version !== 2 || snap.afterHash !== 改卡指纹(current)) {
          json(res, 409, { ok: false, error: '此撤销记录已过期。请核对当前工程内容。' })
          return true
        }
        try {
          恢复改卡原文(ctx, snap.before)
        } catch (err) {
          恢复改卡原文(ctx, current, true)
          throw err
        }
        // 恢复已提交。快照清理失败时，afterHash 仍会阻止二次撤销。
        try { unlinkSync(undoFile) } catch (err) { console.warn('[手机撤销] 旧快照待清理', err.code) }
        json(res, 200, { ok: true, projectName: ctx.PROJ_NAME, projectInstance: ctx.projectInstance, undoAvailable: false, restoredAt: snap.at })
        return true
      }

      if (path === '/api/mobile/characters/import-new' && req.method === 'POST') {
        const ctx = 当前匹配项目(body?.projectName, null, body?.projectInstance)
        if (busyProjects.has(ctx.VAULT)) 工程忙()
        busyProjects.add(ctx.VAULT)
        try {
          const revision = 工程指纹(ctx)
          const receiptDir = join(ctx.PROJECT, 'backups')
          const receiptPath = join(receiptDir, 'mobile-last-import.json')
          const receiptRaw = 读可选原文(receiptPath)
          const previous = JSON.parse(receiptRaw)
          const requestedName = String(body?.customName || '').trim()
          const directory = await 调角色资产桥('/characters', {}, 10000)
          当前匹配项目(body.projectName, ctx)
          if (!Array.isArray(directory?.items)) {
            json(res, 503, { ok: false, error: '无法读取 ElecKoi 角色目录，请确认插件已连接' })
            return true
          }

          function 回已确认(result) {
            const curJob = jobStore.读取()
            if (curJob?.resultProject?.projectName === ctx.PROJ_NAME && curJob.resultProject.projectInstance === ctx.projectInstance) {
              jobStore.标记交付结果(curJob.jobId, curJob.generation, {
                importedCharacter: { characterId: result.characterId, name: result.name, at: result.at, verifiedNew: true },
              })
            }
            json(res, 200, {
              ok: true,
              status: 'verified',
              projectName: ctx.PROJ_NAME, projectInstance: ctx.projectInstance,
              characterId: result.characterId,
              name: result.name,
              warnings: result.warnings || [],
              verifiedNew: true,
              originalUntouched: true,
            })
            return true
          }

          function 回待核对(result) {
            json(res, 409, {
              ok: false,
              status: result.status === 'committed' ? 'committed' : 'uncertain',
              pending: true,
              projectName: ctx.PROJ_NAME, projectInstance: ctx.projectInstance,
              characterId: result.characterId || undefined,
              name: result.name,
              error: result.error || '上次导入的宿主回执尚未确认，请核对 ElecKoi 角色目录。',
            })
            return true
          }

          if (previous && ['sending', 'committed', 'uncertain'].includes(previous.status)) {
            const baseline = new Set(previous.baseline || [])
            const candidate = directory.items.find(item => !baseline.has(item.id) && (
              previous.characterId ? item.id === previous.characterId : item.name === previous.name
            ))
            const verified = candidate && await verifyMobileImport?.(candidate.id, previous.operationId).catch(() => false)
            当前匹配项目(body.projectName, ctx)
            if (verified) {
              const result = { ...previous, characterId: candidate.id, name: candidate.name, status: 'verified', error: undefined }
              写JSON(receiptPath, result)
              return 回已确认(result)
            }
            if (body?.clearPendingImport === true) {
              unlinkSync(receiptPath)
              json(res, 200, { ok: true, status: 'cleared', projectName: ctx.PROJ_NAME, projectInstance: ctx.projectInstance })
              return true
            }
            return 回待核对(previous)
          }
          if (body?.clearPendingImport === true) {
            json(res, 200, { ok: true, status: 'cleared', projectName: ctx.PROJ_NAME, projectInstance: ctx.projectInstance })
            return true
          }

          检查工程未改(ctx, revision)
          if (previous?.status === 'verified' && previous.revision === revision
            && previous.requestedName === requestedName && directory.items.some(item => item.id === previous.characterId)) {
            return 回已确认(previous)
          }

          const operationId = randomUUID()
          const source = JSON.parse(读可选原文(join(ctx.VAULT, 'source-origin.json')))
          const bundle = await exportCurrentProjectAsNativeZip(ctx.PROJ_NAME, operationId)
          检查工程未改(ctx, revision)
          const baseName = requestedName || (source
            ? (bundle.card.character.name || source.sourceName || '角色卡') + '（改）'
            : (bundle.card.character.name || '新角色卡'))
          const name = 副本名(baseName, directory.items)
          bundle.card.character.name = name
          const displayName = name.replace(/[\\/\u0000-\u001f]/g, '_').trim().slice(0, 180) + '.zip'
          const tempZip = join(tmpdir(), 'eleckoi-bridge-imp-' + operationId + '.zip')
          const receipt = {
            operationId,
            revision,
            requestedName,
            name,
            baseline: directory.items.map(item => item.id),
            at: new Date().toISOString(),
            status: 'sending',
          }
          mkdirSync(receiptDir, { recursive: true })
          let result
          try {
            writeFileSync(tempZip, writeCharacterBundle(bundle.card))
            写JSON(receiptPath, receipt)
            try {
              result = await 调角色资产桥('/native-import', { displayName, zipPath: tempZip, operationId }, 180000)
            } catch {
              result = { status: 'uncertain', error: '未收到宿主导入回执，请先核对角色目录。' }
            }
          } finally {
            try { unlinkSync(tempZip) } catch {}
          }

          if (result?.status === 'rejected' || result?.status === 'busy') {
            写原文(receiptPath, receiptRaw)
            当前匹配项目(body.projectName, ctx)
            json(res, result.status === 'busy' ? 409 : 422, {
              ok: false, status: result.status, error: result.error || '宿主未接受这个角色包',
            })
            return true
          }

          const isNew = typeof result?.characterId === 'string' && !!result.characterId && !receipt.baseline.includes(result.characterId)
          const confirmed = isNew && result?.status === 'verified'
          const attempted = {
            ...receipt,
            status: confirmed ? 'verified' : isNew && result?.status === 'committed' ? 'committed' : 'uncertain',
            characterId: isNew ? result.characterId : undefined,
            name: result?.name || name,
            warnings: Array.isArray(result?.warnings) ? result.warnings : [],
            error: confirmed ? undefined : result?.error || '宿主尚未确认新增角色，请核对角色目录。',
          }
          写JSON(receiptPath, attempted)
          当前匹配项目(body.projectName, ctx)
          return confirmed ? 回已确认(attempted) : 回待核对(attempted)
        } finally {
          busyProjects.delete(ctx.VAULT)
        }
      }

      json(res, 404, { ok: false, error: '未知手机工作台接口：' + path })
      return true
    } catch (err) {
      json(res, err?.httpStatus || 500, { ok: false, error: err?.message || String(err), detail: 分类错因(err) })
      return true
    }
  }
}
