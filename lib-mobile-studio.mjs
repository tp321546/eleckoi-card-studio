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

import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
  效果原子表,
  世界体量底线表,
  手机制卡步骤表,
  校验世界与招式契约,
  校验单条效果,
  创建事务任务仓,
  算输入指纹,
  提取JSON,
  构造效果原子速查文本,
  构造步骤提示词,
} from './lib-world-council.mjs'
import { 评估注意力与Token体检, 手机端无损瘦身 } from './lib-token-budget.mjs'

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
  if (/(?:invalid|unexpected|parse|syntax).{0,20}json|json.{0,20}(?:解析|格式|错误|syntax|error)|模型返回.{0,10}格式|解析失败/.test(low)) {
    return { code: 'BAD_JSON', category: '模型返回格式异常', message: msg, hint: '直接点「重试当前步骤」，或换一个更稳的模型。' }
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
    createAndSwitchProject,
    importCardIntoNewProject,
    exportCurrentProjectAsNativeZip,
    副本名,
    writeCharacterBundle,
    mountBuiltinSeasonalPack,
  } = deps

  const prefsPath = join(HERE, 'mobile-ai-prefs.json')
  const jobStore = 创建事务任务仓(join(HERE, 'mobile-world-job.json'))
  let activeRunPromise = null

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

  function 写偏好(patch) {
    const cur = 读偏好()
    const modelChanged = (patch.provider !== undefined && String(patch.provider || '').trim() !== cur.provider)
      || (patch.model !== undefined && String(patch.model || '').trim() !== cur.model)
    const rawThink = patch.reasoningEffort !== undefined ? patch.reasoningEffort : patch.thinking
    const next = {
      provider: patch.provider !== undefined ? String(patch.provider || '').trim() : cur.provider,
      model: patch.model !== undefined ? String(patch.model || '').trim() : cur.model,
      thinking: rawThink !== undefined ? 规范思考档(rawThink) : (modelChanged ? '' : cur.thinking),
    }
    writeFileSync(prefsPath, JSON.stringify(next, null, 2) + '\n', 'utf8')
    return next
  }

  async function 拉取可用模型清单() {
    const hostList = []
    let hostOk = false
    let hostError = ''
    try {
      const r = await 读原生助手目录()
      if (r && r.ok && Array.isArray(r.models)) {
        hostOk = true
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
            if (hostList.some(x => (x.provider === c.名 && x.model === mid) || (hostOk && x.model === mid))) continue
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
    const pref = 读偏好()
    /* 宿主原生目录可用时优先命中宿主通道（防止曾因偶发超时记住旧 direct provider 而持续停留在兼容直连模式） */
    let selected = hostList.find(x => x.provider === pref.provider && x.model === pref.model)
      || (hostOk && pref.model ? hostList.find(x => x.model === pref.model) : null)
      || all.find(x => x.provider === pref.provider && x.model === pref.model)
      || all[0]
      || null
    const matched = 匹配模型思考档(selected, pref.thinking)
    return {
      ok: true,
      hostOk,
      hostError,
      models: all.map(({ key, baseURL, 要会话头, ...pub }) => pub),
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

  async function 调用已选模型({ system, prompt, sessionId, override = null, maxTokens = 8000, timeoutMs = 180000 }) {
    const cat = await 拉取可用模型清单()
    const pref = 读偏好()
    const wantProvider = override?.provider || pref.provider || cat.selected?.provider
    const wantModel = override?.model || pref.model || cat.selected?.model
    const wantThinking = 规范思考档(override?.reasoningEffort ?? override?.thinking ?? pref.thinking)

    const target = cat._rawModels.find(x => x.provider === wantProvider && x.model === wantModel && x.channel === 'host')
      || (cat.hostOk && wantModel ? cat._rawModels.find(x => x.model === wantModel && x.channel === 'host') : null)
      || cat._rawModels.find(x => x.provider === wantProvider && x.model === wantModel)
      || (!override?.provider && !override?.model ? cat._rawModels[0] : null)
    if (!target) {
      throw new Error('未找到已选模型，请先在 ElecKoi「模型」页配置并启用至少一个可用模型')
    }
    const { appliedThinking: effectiveThinking } = 匹配模型思考档(target, wantThinking)
    const isHeavyThinking = /^(medium|high|max|xhigh)$/i.test(effectiveThinking)
    const effectiveTimeoutMs = isHeavyThinking ? Math.max(timeoutMs, 300000) : Math.max(timeoutMs, 180000)

    if (target.channel === 'host') {
      let lastErr = null
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const resp = await 调角色资产桥('/assistant-generate', {
            provider: target.provider,
            model: target.model,
            prompt: String(prompt || ''),
            system: String(system || ''),
            thinking: effectiveThinking,
            reasoningEffort: effectiveThinking,
            sessionId: sessionId || ('eleckoi-mobile:' + Date.now()),
          }, effectiveTimeoutMs)
          if (!resp || resp.ok !== true || !String(resp.text || '').trim()) {
            throw new Error(String(resp?.error || '宿主模型调用失败或返回空内容'))
          }
          return {
            text: String(resp.text),
            provider: target.provider,
            model: target.model,
            appliedThinking: resp.appliedThinking || effectiveThinking,
            channel: 'host',
          }
        } catch (err) {
          const rawMsg = String(err?.message || err || '')
          const isTimeout = err?.name === 'TimeoutError' || /aborted due to timeout|timed?\s*out|超时/i.test(rawMsg)
          if (isTimeout) {
            throw new Error(`模型响应超时（已等待 ${Math.round(effectiveTimeoutMs / 1000)} 秒，思考等级：${effectiveThinking || '默认'}）。建议将思考等级调至「默认」或「Low/High」后重试。`)
          }
          lastErr = err
          const retryable = attempt === 1 && !/401|403|400|invalid|token|key|不在宿主允许目录|仅输出了思考过程/i.test(rawMsg)
          if (retryable) {
            await new Promise(r => setTimeout(r, 1200))
            continue
          }
          throw err
        }
      }
      throw lastErr || new Error('宿主模型调用失败')
    }

    // Fallback direct channel (never silently switches to a different provider)
    const msgs = system
      ? [{ role: 'system', content: String(system) }, { role: 'user', content: String(prompt) }]
      : [{ role: 'user', content: String(prompt) }]
    const out = await 调模型({
      baseURL: target.baseURL,
      key: target.key,
      model: target.model,
      要会话头: target.要会话头,
      精确模型: true,
      thinking: effectiveThinking,
    }, msgs, 0.3, maxTokens, effectiveTimeoutMs)
    const text = String(out?.文本 || out?.text || '').trim()
    if (!text) throw new Error('模型返回空内容')
    return {
      text,
      provider: target.provider,
      model: target.model,
      appliedThinking: effectiveThinking,
      channel: 'direct',
    }
  }

  function 写入世界成品到工程(前置, 请求档位, 请求场景包 = '') {
    const 决策 = 前置.world_decision || {}
    const 架构 = 前置.world_architect || {}
    const 战斗 = 前置.combat_designer || {}
    const 叙事 = 前置.narrative_writer || {}
    const 评审 = 前置.council_review || {}

    let 招式们 = Array.isArray(战斗.招式们) ? 战斗.招式们.slice() : []
    if (Array.isArray(评审.fixedMoves) && 评审.fixedMoves.length) {
      const byId = new Map(招式们.map(m => [m.id || m.名, m]))
      for (const fm of 评审.fixedMoves) {
        if (fm && (fm.id || fm.名)) byId.set(fm.id || fm.名, fm)
      }
      招式们 = [...byId.values()]
    }

    const workName = String(决策.workName || 架构.世界定义?.名 || '新建世界卡').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 40) || '新建世界卡'
    const projInfo = createAndSwitchProject(workName, {
      cardType: 决策.cardType || 'generic',
      name: workName,
      summary: 叙事.简介 || 决策.tagline || 架构.summary || '',
    })

    const ctx = getProjectContext()
    const data = loadCardData(ctx.VAULT)
    data.card = Object.assign({}, data.card, {
      name: workName,
      description: 叙事.简介 || 决策.tagline || '',
      tagline: 决策.tagline || '',
      worldMode: 决策.mode || 'create_new_world',
      baseArchetype: 决策.baseArchetype || '',
      每轮剧情候选: 决策.cardType !== 'pokemon',
    })

    const openingListRaw = Array.isArray(叙事.开场白列表) ? 叙事.开场白列表 : []
    const openingItems = []
    const seenOpTitle = new Set()
    for (let i = 0; i < openingListRaw.length; i++) {
      const it = openingListRaw[i]
      const content = String(it?.正文 || it?.content || '').trim()
      if (!content) continue
      const title = String(it?.标题 || it?.title || (i === 0 ? '默认开场' : `备选开场 ${i + 1}`)).trim()
      if (seenOpTitle.has(title)) continue
      seenOpTitle.add(title)
      openingItems.push({
        id: i === 0 ? 'opening-main' : `opening-alt-${i + 1}`,
        title,
        content,
        isDefault: i === 0,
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
    }

    const entries = []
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
      ].join('\n').trim(),
    })

    for (const [i, ch] of (Array.isArray(叙事.人物们) ? 叙事.人物们 : []).entries()) {
      const kws = Array.from(new Set([ch.名, ch.常驻地点, ...(Array.isArray(ch.关键词) ? ch.关键词 : [])].filter(Boolean)))
      entries.push({
        id: 'npc-' + (i + 1),
        title: `${ch.名 || '人物' + (i + 1)}（${ch.定位 || '角色'}）`,
        category: '人物',
        mode: 'ondemand',
        keywords: kws,
        content: [
          `定位：${ch.定位 || '关键NPC'}｜常驻地点：${ch.常驻地点 || '待定'}`,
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

    saveCardData(ctx.VAULT, data)

    // Persist world definition & combat catalog as engine data (never pollutes constant lorebook)
    const worldDef = Object.assign({}, 架构.世界定义 || {}, {
      格式: 'eleckoi.free-world',
      版本: 1,
      技能们: 招式们,
    })
    writeFileSync(join(ctx.VAULT, '世界定义.json'), JSON.stringify(worldDef, null, 2) + '\n', 'utf8')
    writeFileSync(join(ctx.VAULT, 'world-council-pack.json'), JSON.stringify({
      模式: 决策.mode,
      基座: 决策.baseArchetype,
      招式们,
      功法们: 战斗.功法们 || [],
      装备们: 战斗.装备们 || [],
      道具们: 战斗.道具们 || [],
      地点们: 架构.地点们 || [],
      评审意见: 评审.councilDiscussion || [],
    }, null, 2) + '\n', 'utf8')

    const 校验 = 校验世界与招式契约({
      模式: 决策.mode,
      世界定义: worldDef,
      招式们,
      功法们: 战斗.功法们 || [],
      装备们: 战斗.装备们 || [],
      道具们: 战斗.道具们 || [],
      人物们: 叙事.人物们 || [],
      地点们: 架构.地点们 || [],
      事件们: 叙事.事件们 || [],
    }, { 档位: 请求档位 || 决策.targetTier || 'standard' })

    const tokenAudit = 评估注意力与Token体检({
      条目们: entries,
      变量们: data.variables,
      档位: 请求档位 || 决策.targetTier || 'standard',
    })

    // 若一键制卡启用了高自由度内置四季自由场景包（且当前处于含离线图库的 PC/完整版工作台），自动无损挂载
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
      projectName: projInfo.projectName,
      workName,
      mode: 决策.mode,
      baseArchetype: 决策.baseArchetype,
      stats: 校验.统计,
      contractOk: 校验.ok,
      contractErrors: 校验.严重错,
      contractWarnings: 校验.提醒,
      ...(builtinScenes ? { builtinScenes } : {}),
      tokenAudit: {
        统计: tokenAudit.统计,
        摘要胶囊: tokenAudit.摘要胶囊,
        提醒: tokenAudit.提醒.slice(0, 4),
      },
    }
  }

  async function 跑世界构筑流水线(jobId, generation) {
    const job0 = jobStore.读取()
    if (!job0 || job0.jobId !== jobId || job0.generation !== generation) return
    const { 输入, 世界模式, 卡型, 档位, 开启深度评审, 内置场景包 } = job0.params

    const 前置 = {}
    for (const s of 手机制卡步骤表) {
      const cur = jobStore.读取()
      if (!cur || cur.jobId !== jobId || cur.generation !== generation) return
      if (cur.steps[s.id]?.status === 'done' && cur.steps[s.id]?.output != null) {
        前置[s.id] = cur.steps[s.id].output
        continue
      }

      const mark = jobStore.提交步骤(jobId, generation, s.id, { status: 'running' })
      if (!mark.accepted) return

      try {
        if (s.id === 'commit_project') {
          const out = 写入世界成品到工程(前置, 档位, 内置场景包)
          const sceneNote = out.builtinScenes?.ok && out.builtinScenes.新增地点数 > 0
            ? ` · 已挂载内置四季场景 ${out.builtinScenes.新增地点数} 处`
            : ''
          jobStore.提交步骤(jobId, generation, s.id, {
            status: 'done',
            output: out,
            councilNote: `已写入工程「${out.projectName}」：职业 ${out.stats.职业} · 招式 ${out.stats.招式}（特殊规则 ${out.stats.特殊规则招式}）· 功法 ${out.stats.功法} · 装备 ${out.stats.装备} · 道具 ${out.stats.道具} · 人物 ${out.stats.人物}${sceneNote}`,
          })
          jobStore.标记交付结果(jobId, generation, { resultProject: out })
          continue
        }

        if (s.id === 'council_review' && !开启深度评审) {
          const 硬检 = 校验世界与招式契约({
            模式: 前置.world_decision?.mode,
            世界定义: 前置.world_architect?.世界定义,
            招式们: 前置.combat_designer?.招式们,
            功法们: 前置.combat_designer?.功法们,
            装备们: 前置.combat_designer?.装备们,
            道具们: 前置.combat_designer?.道具们,
            人物们: 前置.narrative_writer?.人物们,
            地点们: 前置.world_architect?.地点们,
            事件们: 前置.narrative_writer?.事件们,
          }, { 档位 })
          const out = { verdict: 硬检.ok ? 'pass' : 'warnings', councilDiscussion: ['已按轻快档完成程序硬契约校验'], fixedMoves: [], fixedOpening: '', 硬检 }
          前置[s.id] = out
          jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: out, councilNote: '程序契约硬校验完成（未开启独立 AI 复审）' })
          continue
        }

        const { system, prompt } = 构造步骤提示词(s.id, { 输入, 世界模式, 卡型, 档位, 前置 })
        const res = await 调用已选模型({
          system,
          prompt,
          sessionId: `mobile-world:${jobId}:g${generation}:${s.id}`,
          maxTokens: s.id === 'combat_designer' ? 12000 : 8000,
          timeoutMs: 240000,
        })
        const parsed = 提取JSON(res.text)
        前置[s.id] = parsed

        let note = ''
        if (s.id === 'world_decision') {
          note = `判定：${parsed.mode === 'create_new_world' ? '全新造一个世界' : '相似世界观扩展'}（${parsed.baseArchetype || parsed.cardType}）—— ${parsed.reason || ''}`
        } else if (s.id === 'world_architect') {
          note = `确立世界「${parsed.世界定义?.名 || ''}」：${(parsed.世界定义?.属性们 || []).length} 属性 / ${(parsed.世界定义?.元素们 || []).length} 元素 / ${(parsed.世界定义?.职业表 || []).length} 职业 / ${(parsed.地点们 || []).length} 地点`
        } else if (s.id === 'combat_designer') {
          note = `生成招式 ${(parsed.招式们 || []).length} · 功法 ${(parsed.功法们 || []).length} · 装备 ${(parsed.装备们 || []).length} · 道具 ${(parsed.道具们 || []).length}`
        } else if (s.id === 'narrative_writer') {
          note = `完成开场白与 ${(parsed.人物们 || []).length} 位活人角色、${(parsed.事件们 || []).length} 个剧情节点`
        } else if (s.id === 'council_review') {
          note = (Array.isArray(parsed.councilDiscussion) ? parsed.councilDiscussion.join('；') : '') || '四角色评审会定稿通过'
        }

        const done = jobStore.提交步骤(jobId, generation, s.id, { status: 'done', output: parsed, councilNote: note })
        if (!done.accepted) return
      } catch (err) {
        jobStore.提交步骤(jobId, generation, s.id, { status: 'error', error: 分类错因(err) })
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
    if (!openings.length || !String(openings[0]?.content || '').trim()) {
      critical.push({ id: 'hard-no-opening', title: '缺少有效开场白', detail: '开场白为空，玩家进入聊天会直接空白。', fixPrompt: '请结合已有角色与世界设定，写一段 400 字左右有画面感、带当下变化与末行 @@O 三选一建议的沉浸式第一屏开场白。' })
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

    const arch = String(data.card?.baseArchetype || '').toLowerCase()
    const varsArr = Array.isArray(data.variables) ? data.variables : []
    const isGalOrStory = arch === 'galgame' || arch === 'story' || arch === 'pure-story'
      || varsArr.some(v => /好感度_|心墙_|外壳_|破壁_|Gal关系/.test(String(v?.title || v?.name || '')))
      || entries.some(e => /Gal关系|好感阶梯|心防五态|攻略角色|开场分流/.test(String(e?.title || '') + String(e?.content || '').slice(0, 200)))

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
    } else if (!isGalOrStory) {
      enhancements.push({ id: 'hard-add-world', title: '可为其扩展专属招式/装备/世界体系', detail: '当前卡未附带独立战斗世界定义，可按需一键扩充招式、功法、装备与特殊规则机制。', fixPrompt: '请保持原角色设定不变，为其扩展一套贴合世界观的职业、12 个招式（含 3 个特殊规则类招式）、6 件装备与 6 种道具。' })
    }

    return {
      cardName: name || '未命名角色',
      entryCount: entries.length,
      constChars,
      openingCount: openings.length,
      variableCount: (Array.isArray(data.variables) ? data.variables : []).length,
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
        const next = 写偏好({
          provider: body?.provider,
          model: body?.model,
          thinking: body?.thinking,
          reasoningEffort: body?.reasoningEffort,
        })
        const cat = await 拉取可用模型清单()
        const { _rawModels, ...pub } = cat
        json(res, 200, { ...pub, saved: next })
        return true
      }

      if (path === '/api/mobile/world-job' && req.method === 'GET') {
        const job = jobStore.读取()
        json(res, 200, {
          ok: true,
          job,
          stepsMeta: 手机制卡步骤表,
          tiersMeta: 世界体量底线表,
          running: !!activeRunPromise,
        })
        return true
      }

      if (path === '/api/mobile/world-job/reset' && req.method === 'POST') {
        const job = jobStore.新建任务({ 输入: '', 世界模式: 'auto', 卡型: 'auto', 档位: 'standard', 开启深度评审: true })
        jobStore.标记交付结果(job.jobId, job.generation, { status: 'idle', currentStep: null })
        json(res, 200, { ok: true, job: jobStore.读取() })
        return true
      }

      if (path === '/api/mobile/world-job/start' && req.method === 'POST') {
        if (activeRunPromise) {
          json(res, 409, { ok: false, error: '当前已有制卡任务在运行中，请等待当前步骤完成' })
          return true
        }
        const 输入 = String(body?.input || '').trim()
        if (输入.length < 6) {
          json(res, 400, { ok: false, error: '请至少输入一段 6 字以上的文章、设定或想法思路' })
          return true
        }
        const 世界模式 = ['auto', 'expand_similar', 'create_new_world'].includes(body?.worldMode) ? body.worldMode : 'auto'
        const 卡型 = ['auto', 'generic', 'cultivation', 'galgame', 'pokemon', 'plain'].includes(body?.cardType) ? body.cardType : 'auto'
        const 档位 = ['starter', 'standard', 'rich'].includes(body?.tier) ? body.tier : 'standard'
        const 开启深度评审 = body?.enableCouncil !== false
        const 内置场景包 = ['campus_town_seasons', 'campus', 'town', 'nature_seasons', 'none', ''].includes(String(body?.builtinScenePack || ''))
          ? String(body?.builtinScenePack || '')
          : ''
        const cat = await 拉取可用模型清单()
        if (!cat.selected) {
          json(res, 503, { ok: false, error: '未检测到可用 AI 模型，请先在手机 ElecKoi 底部「模型」页配置模型' })
          return true
        }
        const job = jobStore.新建任务({ 输入, 世界模式, 卡型, 档位, 开启深度评审, 内置场景包, 模型信息: cat.selected })
        activeRunPromise = 跑世界构筑流水线(job.jobId, job.generation).finally(() => { activeRunPromise = null })
        json(res, 200, { ok: true, job })
        return true
      }

      if (path === '/api/mobile/world-job/retry' && req.method === 'POST') {
        if (activeRunPromise) {
          json(res, 409, { ok: false, error: '当前任务正在运行中，请稍候' })
          return true
        }
        const cur = jobStore.读取()
        if (!cur || !cur.params?.输入) {
          json(res, 400, { ok: false, error: '没有可重试的任务，请先输入想法开始制卡' })
          return true
        }
        const expectedHash = 算输入指纹(cur.params)
        if (cur.inputHash !== expectedHash) {
          json(res, 409, { ok: false, error: '任务输入参数已变更，请点「全部重来」启动新代次' })
          return true
        }
        activeRunPromise = 跑世界构筑流水线(cur.jobId, cur.generation).finally(() => { activeRunPromise = null })
        json(res, 200, { ok: true, job: jobStore.读取() })
        return true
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
        const dir = await 调角色资产桥('/characters', {}, 15000)
        const target = (dir?.items || []).find(x => x.id === characterId)
        const rb = await 调角色资产桥('/native-readback', { characterId, asFile: true }, 180000)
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
              sourceName: target?.name || '角色卡',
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
            sourceName: target?.name || '角色卡',
          })
          const backupDir = join(imported.projectDir, 'backups')
          mkdirSync(backupDir, { recursive: true })
          writeFileSync(join(backupDir, 'original-source.zip'), zipBuf)
        }
        writeFileSync(join(imported.vaultDir, 'source-origin.json'), JSON.stringify({
          sourceCharacterId: characterId,
          sourceName: target?.name || imported.cardName,
          sourceSha256,
          loadedAt: new Date().toISOString(),
          nonDestructive: true,
        }, null, 2) + '\n', 'utf8')

        const hardCheck = 本地角色硬体检(imported.vaultDir)
        json(res, 200, {
          ok: true,
          projectName: imported.projectName,
          sourceCharacterId: characterId,
          sourceName: target?.name || imported.cardName,
          sourceSha256,
          hardCheck,
        })
        return true
      }

      if (path === '/api/mobile/characters/diagnose' && req.method === 'POST') {
        const ctx = getProjectContext()
        const hardCheck = 本地角色硬体检(ctx.VAULT)
        const data = loadCardData(ctx.VAULT)
        let aiDiag = null
        let aiError = ''
        if (body?.useAI !== false) {
          try {
            const allOpenings = Array.isArray(data.openings) ? data.openings : []
            const openingsSummary = allOpenings.map((o, idx) => ({
              index: idx,
              id: o?.id || `open_${idx + 1}`,
              title: String(o?.title || (idx === 0 ? '默认开场' : `备选开场 ${idx + 1}`)),
              isDefault: Boolean(o?.isDefault || idx === 0),
              hasVarVersion: Boolean(o?.variableVersionId || (o?.vars && Object.keys(o.vars).length)),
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
              defaultValue: v?.defaultValue !== undefined ? v.defaultValue : (v?.initialValue !== undefined ? v.initialValue : ''),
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

            const resp = await 调用已选模型({
              system: [
                '你是【ElecKoi 角色卡资深诊断官】。结合程序硬体检与卡内容，输出简洁、可执行、直击痛点的诊断报告 JSON。严格只输出一个 JSON 对象。',
                '【诊断铁律——严禁误报】：',
                '1. 下面提供给你的所有 excerpt 字段仅为诊断工具为节省上下文自动截取的前 180~260 字片段（真实完整长度见 fullLength），原卡正文并没有被截断！严禁以「excerpt/preview 被截断或结尾不完整」作为问题报错！',
                '2. 必须通读「全部开场白总览」（注意该卡可能已有多个开场，如转校生线/穿越线/原著主角线，且各自绑定 hasVarVersion 独立初始变量版本）与「作者变量总览」；严禁只看第 0 个开场就误报「唯一开场冲突」或「未初始化玩家身份变量」！',
                '3. 若是校园恋爱 Galgame 或纯剧情卡，不要强行建议添加战斗招式、功法、装备数值系统。',
                '4. 若卡片本身结构严谨、无真实致命冲突，critical 数组可以为空 []，绝不为凑数而编造严重缺陷！',
              ].join('\n'),
              prompt: [
                `角色名：${data.card?.name || '未命名'}`,
                `卡型标记：${data.card?.baseArchetype || '未显式标注'}`,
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
              maxTokens: 4000,
              timeoutMs: 240000,
            })
            aiDiag = 提取JSON(resp.text)
          } catch (e) {
            aiError = e.message || 'AI 深度诊断暂不可用，已展示程序硬体检结果'
          }
        }
        json(res, 200, {
          ok: true,
          hardCheck,
          diagnosis: {
            summary: aiDiag?.summary || `已完成程序体检：严重项 ${hardCheck.critical.length} · 建议 ${hardCheck.warnings.length} · 可扩展 ${hardCheck.enhancements.length}`,
            worldType: aiDiag?.worldType || data.card?.baseArchetype || '通用角色卡',
            critical: [...hardCheck.critical, ...(Array.isArray(aiDiag?.critical) ? aiDiag.critical : [])],
            warnings: [...hardCheck.warnings, ...(Array.isArray(aiDiag?.warnings) ? aiDiag.warnings : [])],
            enhancements: [...hardCheck.enhancements, ...(Array.isArray(aiDiag?.enhancements) ? aiDiag.enhancements : [])],
          },
          aiError,
        })
        return true
      }

      if (path === '/api/mobile/characters/chat-edit' && req.method === 'POST') {
        const instruction = String(body?.instruction || '').trim()
        if (!instruction) {
          json(res, 400, { ok: false, error: '请输入你想修改或扩充的内容' })
          return true
        }
        const ctx = getProjectContext()
        const data = loadCardData(ctx.VAULT)

        // Automatic non-destructive undo snapshot
        const snapDir = join(ctx.PROJECT, 'backups')
        mkdirSync(snapDir, { recursive: true })
        const worldFile = join(ctx.VAULT, '世界定义.json')
        const packFile = join(ctx.VAULT, 'world-council-pack.json')
        const snapshot = {
          at: new Date().toISOString(),
          data,
          worldDef: existsSync(worldFile) ? readFileSync(worldFile, 'utf8') : null,
          pack: existsSync(packFile) ? readFileSync(packFile, 'utf8') : null,
        }
        writeFileSync(join(snapDir, 'mobile-last-undo.json'), JSON.stringify(snapshot), 'utf8')

        const editOpeningsInfo = (Array.isArray(data.openings) ? data.openings : []).map((o, i) => ({
          index: i, id: o?.id || `open_${i + 1}`, title: o?.title || (i === 0 ? '默认开场' : `备选开场 ${i + 1}`),
          fullLength: String(o?.content || '').length, excerpt: String(o?.content || '').slice(0, 220),
        }))
        const resp = await 调用已选模型({
          system: '你是【ElecKoi 角色卡精准改卡师】。只修改用户要求改的部分，严禁删改无关字段！若用户要求加招式/功法/装备/道具，必须严格使用引擎 40 种效果原子白名单与正确落点。严格只输出一个 JSON 对象。',
          prompt: [
            `当前角色：${data.card?.name || '未命名'}`,
            `现有条目名（共 ${(data.entries || []).length} 条）：${JSON.stringify((data.entries || []).slice(0, 40).map(e => ({ id: e.id, title: e.title, mode: e.mode })))}`,
            `现有开场白列表（共 ${editOpeningsInfo.length} 个）：${JSON.stringify(editOpeningsInfo)}`,
            构造效果原子速查文本(),
            '',
            `用户的修改要求：${instruction}`,
            '',
            '输出严格 JSON（不需要改的字段留 null 或空数组）：',
            '{',
            '  "reply": "用人话向玩家汇报改了什么（60~150字）",',
            '  "changes": ["改动点1", "改动点2"],',
            '  "cardPatch": { "name": null, "description": null },',
            '  "openingIndex": 0,',
            '  "openingContent": null,',
            '  "upsertEntries": [{"id":"...","title":"...","category":"人物"|"世界观"|"剧情事件","mode":"ondemand"|"constant","keywords":["..."],"content":"..."}],',
            '  "addMoves": [],',
            '  "addArts": [],',
            '  "addGear": [],',
            '  "addItems": []',
            '}',
          ].join('\n'),
          sessionId: `mobile-edit:${ctx.PROJ_NAME}:${Date.now()}`,
          maxTokens: 8000,
          timeoutMs: 240000,
        })

        const patch = 提取JSON(resp.text)
        const changes = Array.isArray(patch.changes) ? patch.changes.slice() : []
        const validationWarnings = []

        if (patch.cardPatch && typeof patch.cardPatch === 'object') {
          if (typeof patch.cardPatch.name === 'string' && patch.cardPatch.name.trim()) {
            data.card.name = patch.cardPatch.name.trim()
            changes.push('更新角色名称：' + data.card.name)
          }
          if (typeof patch.cardPatch.description === 'string' && patch.cardPatch.description.trim()) {
            data.card.description = patch.cardPatch.description.trim()
            changes.push('更新角色简介')
          }
        }
        if (typeof patch.openingContent === 'string' && patch.openingContent.trim()) {
          const targetIdx = Number.isInteger(patch.openingIndex) && patch.openingIndex >= 0 ? patch.openingIndex : 0
          if (!Array.isArray(data.openings) || !data.openings.length) {
            data.openings = [{ id: 'opening-main', title: '默认开场', content: patch.openingContent.trim(), isDefault: true }]
          } else if (data.openings[targetIdx]) {
            data.openings[targetIdx].content = patch.openingContent.trim()
          } else {
            data.openings.push({ id: `opening-alt-${data.openings.length + 1}`, title: `备选开场 ${data.openings.length + 1}`, content: patch.openingContent.trim() })
          }
          changes.push(`已更新第 ${targetIdx + 1} 个开场白`)
        }
        if (Array.isArray(patch.upsertEntries) && patch.upsertEntries.length) {
          const list = Array.isArray(data.entries) ? data.entries.slice() : []
          for (const ue of patch.upsertEntries) {
            if (!ue || !ue.title || !ue.content) continue
            const idx = list.findIndex(x => (ue.id && x.id === ue.id) || x.title === ue.title)
            const item = {
              id: ue.id || ('ai_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6)),
              title: String(ue.title),
              category: String(ue.category || '设定'),
              mode: ue.mode === 'constant' ? 'constant' : 'ondemand',
              keywords: Array.isArray(ue.keywords) ? ue.keywords.map(String) : [String(ue.title)],
              content: String(ue.content),
            }
            if (idx >= 0) list[idx] = Object.assign({}, list[idx], item)
            else list.push(item)
          }
          data.entries = list
          changes.push(`新增/更新 ${patch.upsertEntries.length} 条设定条目`)
        }
        saveCardData(ctx.VAULT, data)

        // Validate & append any newly added moves/arts/gear/items into world-council-pack + 世界定义.json
        const hasCombatAdds = ['addMoves', 'addArts', 'addGear', 'addItems'].some(k => Array.isArray(patch[k]) && patch[k].length)
        if (hasCombatAdds) {
          const worldDef = existsSync(worldFile) ? JSON.parse(readFileSync(worldFile, 'utf8')) : { 格式: 'eleckoi.free-world', 版本: 1, id: 'custom_expanded', 名: data.card?.name || '扩展世界', 技能们: [], 状态们: [] }
          const pack = existsSync(packFile) ? JSON.parse(readFileSync(packFile, 'utf8')) : { 招式们: [], 功法们: [], 装备们: [], 道具们: [] }
          const 状态集 = new Set((worldDef.状态们 || []).map(x => String(x?.名 || x?.id || '')))
          const 天气集 = new Set((worldDef.天气们 || []).map(x => String(x?.名 || x?.id || x || '')))
          const 场地集 = new Set((worldDef.场地们 || []).map(x => String(x?.名 || x?.id || x || '')))
          const 上下文 = { 状态集, 天气集, 场地集 }

          const filterValid = (arr, 落点, label) => {
            const ok = []
            for (const item of (Array.isArray(arr) ? arr : [])) {
              const errs = []
              for (const ef of (Array.isArray(item?.效果) ? item.效果 : [])) {
                errs.push(...校验单条效果(ef, 落点, 上下文))
              }
              if (errs.length) validationWarnings.push(`${label}「${item?.名 || '未命名'}」被契约拦截：${errs[0]}`)
              else ok.push(item)
            }
            return ok
          }
          const validMoves = filterValid(patch.addMoves, '招式', '招式')
          const validArts = filterValid(patch.addArts, '外物', '功法')
          const validGear = filterValid(patch.addGear, '外物', '装备')
          const validItems = filterValid(patch.addItems, '使用', '道具')

          worldDef.技能们 = [...(worldDef.技能们 || []), ...validMoves]
          pack.招式们 = [...(pack.招式们 || []), ...validMoves]
          pack.功法们 = [...(pack.功法们 || []), ...validArts]
          pack.装备们 = [...(pack.装备们 || []), ...validGear]
          pack.道具们 = [...(pack.道具们 || []), ...validItems]
          writeFileSync(worldFile, JSON.stringify(worldDef, null, 2) + '\n', 'utf8')
          writeFileSync(packFile, JSON.stringify(pack, null, 2) + '\n', 'utf8')
          if (validMoves.length || validArts.length || validGear.length || validItems.length) {
            changes.push(`新增引擎校验通过项：招式 +${validMoves.length}、功法 +${validArts.length}、装备 +${validGear.length}、道具 +${validItems.length}`)
          }
        }

        json(res, 200, {
          ok: true,
          reply: String(patch.reply || '已按你的要求完成修改。'),
          changes,
          validationWarnings,
          undoAvailable: true,
        })
        return true
      }

      if (path === '/api/mobile/characters/undo' && req.method === 'POST') {
        const ctx = getProjectContext()
        const undoFile = join(ctx.PROJECT, 'backups', 'mobile-last-undo.json')
        if (!existsSync(undoFile)) {
          json(res, 404, { ok: false, error: '没有可撤销的上一轮改动' })
          return true
        }
        const snap = JSON.parse(readFileSync(undoFile, 'utf8'))
        saveCardData(ctx.VAULT, snap.data)
        if (snap.worldDef != null) writeFileSync(join(ctx.VAULT, '世界定义.json'), snap.worldDef, 'utf8')
        if (snap.pack != null) writeFileSync(join(ctx.VAULT, 'world-council-pack.json'), snap.pack, 'utf8')
        json(res, 200, { ok: true, restoredAt: snap.at })
        return true
      }

      if (path === '/api/mobile/characters/import-new' && req.method === 'POST') {
        // STRICTLY non-destructive: NEVER calls /native-update-*, ONLY calls /native-import and verifies brand-new characterId!
        const ctx = getProjectContext()
        const dir = await 调角色资产桥('/characters', {}, 10000)
        if (!Array.isArray(dir?.items)) {
          json(res, 503, { ok: false, error: '无法读取手机 ElecKoi 角色目录，请确认插件已连接' })
          return true
        }
        const baselineIds = new Set(dir.items.map(x => x.id))
        const originFile = join(ctx.VAULT, 'source-origin.json')
        const origin = existsSync(originFile) ? JSON.parse(readFileSync(originFile, 'utf8')) : null

        const bundle = await exportCurrentProjectAsNativeZip()
        const rawWantedName = String(body?.customName || '').trim()
        const baseName = rawWantedName || (origin ? `${bundle.card.character.name || origin.sourceName}（改）` : (bundle.card.character.name || '新角色卡'))
        const finalName = 副本名(baseName, dir.items)
        bundle.card.character.name = finalName
        const finalZip = writeCharacterBundle(bundle.card)
        const displayName = finalName.replace(/[\\/\u0000-\u001f]/g, '_').trim().slice(0, 180) + '.zip'
        const tempZip = join(tmpdir(), `eleckoi-bridge-imp-${randomUUID()}.zip`)
        writeFileSync(tempZip, finalZip)
        let result
        try {
          result = await 调角色资产桥('/native-import', {
            displayName,
            zipPath: tempZip,
          }, 180000)
        } finally {
          try { unlinkSync(tempZip) } catch {}
        }

        if (!result || result.ok !== true || !result.characterId) {
          json(res, 502, { ok: false, error: result?.error || '导入新角色失败，原角色未受影响' })
          return true
        }
        const verifiedNew = !baselineIds.has(result.characterId)
        if (!verifiedNew) {
          json(res, 409, { ok: false, error: '宿主返回了已存在的角色编号，已标记异常供核对', characterId: result.characterId })
          return true
        }
        const curJob = jobStore.读取()
        if (curJob && curJob.resultProject?.projectName === ctx.PROJ_NAME) {
          jobStore.标记交付结果(curJob.jobId, curJob.generation, {
            importedCharacter: { characterId: result.characterId, name: result.name || finalName, at: new Date().toISOString() },
          })
        }
        json(res, 200, {
          ok: true,
          characterId: result.characterId,
          name: result.name || finalName,
          warnings: result.warnings || [],
          verifiedNew: true,
          originalUntouched: true,
        })
        return true
      }

      json(res, 404, { ok: false, error: '未知手机工作台接口：' + path })
      return true
    } catch (err) {
      json(res, 500, { ok: false, error: err?.message || String(err), detail: 分类错因(err) })
      return true
    }
  }
}
