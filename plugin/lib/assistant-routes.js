const ATTACHMENT_KEYS = new Set([
  'image', 'images', 'attachment', 'attachments',
  'file', 'files', 'audio', 'video',
])
const ATTACHMENT_TYPES = new Set([
  'image', 'image_url', 'input_image', 'file', 'document', 'audio', 'video',
])

export function createAssistantRoutes({
  getLlm,
  getNative,
  sessionId = 'eleckoi-studio:workbench:assistant',
  bodyLimit = 8 * 1024 * 1024,
}) {
  const fail = (status, message) => {
    const error = new Error(message)
    error.status = status
    return error
  }

  const sanitizeErrorMessage = raw => String(raw || '')
    .replace(/Bearer\s+[A-Za-z0-9._\-]{8,}/gi, 'Bearer ***')
    .replace(/\bsk-[A-Za-z0-9._\-]{8,}/g, 'sk-***')
    .replace(/(api[_-]?key|token|secret)\s*[:=]\s*["']?[A-Za-z0-9._\-]{8,}["']?/gi, '$1=***')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220)

  const publicFailure = (error, fallback) => {
    const status = Number.isInteger(error?.status) ? error.status : 502
    const clean = sanitizeErrorMessage(error?.message || error?.cause?.message || '')
    if (clean) {
      try { console.error('[卡运行][助手]', status, clean) } catch {}
    }
    if (status < 500 || status === 503) {
      return { status, message: clean || fallback }
    }
    if (clean && /模型|思考|超时|限流|429|401|403|400|502|503|504|rate|quota|timeout|aborted|overloaded|context|token|reasoning|ECONN|ENOTFOUND|socket|fetch failed/i.test(clean)) {
      return { status, message: clean.startsWith(fallback) ? clean : `${fallback}：${clean}` }
    }
    return { status, message: clean ? `${fallback}（${clean}）` : fallback }
  }

  function idOf(value, kind) {
    if (typeof value === 'string' && value) return value
    if (!value || typeof value !== 'object') return null
    for (const key of ['id', kind, 'name']) {
      if (typeof value[key] === 'string' && value[key]) return value[key]
    }
    return null
  }

  function labelOf(value, fallback) {
    if (typeof value === 'string') return value
    if (value && typeof value === 'object') {
      for (const key of ['label', 'name', 'title']) {
        if (typeof value[key] === 'string' && value[key]) return value[key]
      }
    }
    return fallback
  }

  function sourceOf(provider, model) {
    if (provider && typeof provider.source === 'string' && provider.source) return provider.source
    if (model && typeof model.source === 'string' && model.source) return model.source
    return 'host'
  }

  function listOf(value, key) {
    if (Array.isArray(value)) return value
    if (value && Array.isArray(value[key])) return value[key]
    return null
  }

  function directoryUnavailable() {
    return {
      ok: false,
      code: 'ASSISTANT_CATALOG_UNAVAILABLE',
      error: '宿主模型目录暂不可用，请稍后重试',
    }
  }

  async function readWithTimeout(read, timeoutMs) {
    let timer
    try {
      return await Promise.race([
        Promise.resolve().then(read),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(fail(503, directoryUnavailable().error)), timeoutMs)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  async function readDirectory(read, key, timeoutMs) {
    const entries = listOf(await readWithTimeout(read, timeoutMs), key)
    if (!entries) throw fail(503, directoryUnavailable().error)
    return entries
  }

  function normalizeEffortId(value) {
    if (value == null) return ''
    const v = String(value).trim()
    return v.length > 64 ? v.slice(0, 64) : v
  }

  function formatThinkingMeta(reasoning) {
    if (!reasoning || !Array.isArray(reasoning.efforts) || reasoning.efforts.length === 0) {
      return {
        supportsThinking: false,
        defaultThinking: '',
        thinkingOptions: [],
        reasoning: null,
      }
    }
    const opts = []
    if (reasoning.defaultEffort === undefined || reasoning.defaultEffort === null || reasoning.defaultEffort === '') {
      opts.push({ id: '', label: '默认' })
    }
    for (const ef of reasoning.efforts) {
      if (!ef || typeof ef.id !== 'string' || !ef.id) continue
      opts.push({
        id: ef.id,
        label: (typeof ef.name === 'string' && ef.name) ? ef.name : ef.id,
        ...(typeof ef.description === 'string' && ef.description ? { description: ef.description } : {}),
      })
    }
    const defaultThinking = typeof reasoning.defaultEffort === 'string' ? reasoning.defaultEffort : ''
    return {
      supportsThinking: opts.length > 0,
      defaultThinking,
      thinkingOptions: opts,
      reasoning: {
        ...(defaultThinking ? { defaultEffort: defaultThinking } : {}),
        efforts: reasoning.efforts.map(e => ({
          id: e.id,
          name: e.name || e.id,
          ...(e.description ? { description: e.description } : {}),
        })),
      },
    }
  }

  function detectFallbackThinking(model) {
    if (model && typeof model === 'object' && model.reasoning && Array.isArray(model.reasoning.efforts)) {
      return formatThinkingMeta(model.reasoning)
    }
    return {
      supportsThinking: false,
      defaultThinking: '',
      thinkingOptions: [],
      reasoning: null,
    }
  }

  // 每次请求都重新读取目录，不缓存、不信任前端指定的 provider/model。
  // 优先调用宿主原生 bound.resolveModelInfo(providerId, modelId) 读取每个模型在 DSH 中的真实 reasoning efforts！
  async function listCatalog(bound) {
    if (!bound
      || typeof bound.listProviders !== 'function'
      || typeof bound.listModels !== 'function') {
      throw fail(503, '当前宿主未提供模型服务')
    }

    const providers = await readDirectory(() => bound.listProviders(), 'providers', 4000)

    const seen = new Set()
    const rawEntries = []

    /* 并发拉取各提供方模型列表，避免多提供方串行叠加导致 15s 超时退回兼容直连模式 */
    const providerPairs = providers
      .map(provider => ({ provider, providerId: idOf(provider, 'provider') }))
      .filter(x => !!x.providerId)

    const fetched = await Promise.all(providerPairs.map(async ({ provider, providerId }) => {
      try {
        const models = await readDirectory(() => bound.listModels(providerId), 'models', 4000)
        return { provider, providerId, models }
      } catch {
        return { provider, providerId, models: null }
      }
    }))

    const unavailableProviders = []
    for (const { provider, providerId, models } of fetched) {
      if (!models) {
        unavailableProviders.push(providerId)
        continue
      }
      for (const model of models) {
        const modelId = idOf(model, 'model')
        if (!modelId) continue

        const key = JSON.stringify([providerId, modelId])
        if (seen.has(key)) continue
        seen.add(key)

        rawEntries.push({ provider, providerId, model, modelId })
      }
    }

    const canResolve = typeof bound.resolveModelInfo === 'function'
    const resolvedInfos = new Array(rawEntries.length).fill(null)
    if (canResolve && rawEntries.length) {
      /* 总墙钟预算 4s：中转站暴露 100~300 个模型时也不拖爆宿主桥超时，超预算的条目平滑降级到 detectFallbackThinking */
      const deadline = Date.now() + 4000
      const batchSize = 20
      for (let start = 0; start < rawEntries.length; start += batchSize) {
        const left = deadline - Date.now()
        if (left <= 150) break
        const perTimeout = Math.min(1200, left)
        const slice = rawEntries.slice(start, start + batchSize)
        const batch = await Promise.all(slice.map(async ({ providerId, modelId }) => {
          try {
            return await readWithTimeout(() => bound.resolveModelInfo(providerId, modelId), perTimeout)
          } catch {
            return null
          }
        }))
        for (let j = 0; j < batch.length; j++) resolvedInfos[start + j] = batch[j]
      }
    }

    const result = []
    for (let i = 0; i < rawEntries.length; i++) {
      const { provider, providerId, model, modelId } = rawEntries[i]
      const info = resolvedInfos[i]
      const caps = info && typeof info === 'object'
        ? formatThinkingMeta(info.reasoning)
        : detectFallbackThinking(model)
      result.push({
        provider: providerId,
        model: modelId,
        label: (info && typeof info.name === 'string' && info.name) || labelOf(model, modelId),
        providerLabel: labelOf(provider, providerId),
        source: sourceOf(provider, model),
        supportsThinking: caps.supportsThinking,
        defaultThinking: caps.defaultThinking,
        thinkingOptions: caps.thinkingOptions,
        reasoning: caps.reasoning,
      })
    }

    return { models: result, unavailableProviders }
  }

  function hasAttachment(value, depth = 0) {
    if (depth > 20) throw fail(400, '工作台助手请求结构过深')
    if (!value || typeof value !== 'object') return false
    if (Array.isArray(value)) {
      return value.some(item => hasAttachment(item, depth + 1))
    }
    if (ATTACHMENT_TYPES.has(value.type)) return true

    for (const [key, child] of Object.entries(value)) {
      if (ATTACHMENT_KEYS.has(key) && child != null
        && (!Array.isArray(child) || child.length > 0)) {
        return true
      }
      if (child && typeof child === 'object' && hasAttachment(child, depth + 1)) {
        return true
      }
    }
    return false
  }

  function getPrompt(input) {
    if (input.prompt != null && input.messages != null) {
      throw fail(400, 'prompt 与 messages 只能提供一个')
    }

    let prompt
    if (typeof input.prompt === 'string') {
      prompt = input.prompt
    } else if (Array.isArray(input.messages)) {
      if (input.messages.length !== 1) {
        throw fail(400, '文本桥只接受单条用户消息')
      }
      const message = input.messages[0]
      if (!message || message.role !== 'user') {
        throw fail(400, '文本桥只接受用户消息')
      }
      if (typeof message.content === 'string') {
        prompt = message.content
      } else if (Array.isArray(message.content) && message.content.length) {
        if (!message.content.every(part =>
          part && part.type === 'text' && typeof part.text === 'string')) {
          throw fail(400, '文本桥只接受文本内容')
        }
        prompt = message.content.map(part => part.text).join('')
      } else {
        throw fail(400, '用户消息缺少文本内容')
      }
    } else {
      throw fail(400, '缺少 prompt 或单条用户 messages')
    }

    if (!prompt.trim()) throw fail(400, '文本内容不能为空')
    if (input.system != null && typeof input.system !== 'string') {
      throw fail(400, 'system 必须是字符串')
    }

    return {
      prompt,
      system: typeof input.system === 'string' ? input.system : undefined,
    }
  }

  async function readJson(request) {
    const chunks = []
    let size = 0

    for await (const chunk of request) {
      size += chunk.length
      if (size > bodyLimit) throw fail(413, '工作台助手请求超过上限')
      chunks.push(chunk)
    }

    let value
    try {
      value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      throw fail(400, '工作台助手请求不是有效 JSON')
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw fail(400, '工作台助手请求格式无效')
    }
    return value
  }

  async function models(send) {
    const bound = getLlm()
    if (!bound) {
      return send(503, { ok: false, error: '当前宿主未提供模型服务' })
    }

    try {
      return send(200, { ok: true, ...await listCatalog(bound) })
    } catch (error) {
      const { status, message } = publicFailure(error, '读取宿主模型目录失败')
      return send(status, { ...directoryUnavailable(), error: message })
    }
  }

  async function generate(request, response, send) {
    const bound = getLlm()
    if (!bound) {
      return send(503, { ok: false, error: '当前宿主未提供模型服务' })
    }

    let input
    try {
      input = await readJson(request)
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 400
      return send(status, { ok: false, error: error.message || '请求无效' })
    }

    let controller = null
    const abort = () => controller?.abort()

    try {
      // 没有原生图片 block 支持时必须拒绝，不能静默剔除附件。
      if (hasAttachment(input)) {
        return send(415, {
          ok: false,
          error: '当前文本桥不支持图片或文件附件，未丢弃附件',
        })
      }

      const { prompt, system } = getPrompt(input)
      controller = new AbortController()
      request.once('aborted', abort)
      response.once('close', abort)
      if (response.destroyed) abort()
      controller.signal.throwIfAborted()

      let provider
      let model
      try {
        const providers = await readDirectory(() => bound.listProviders(), 'providers', 4000)
        provider = providers.find(p => idOf(p, 'provider') === input.provider)
        if (provider) {
          const models = await readDirectory(() => bound.listModels(input.provider), 'models', 5000)
          model = models.find(m => idOf(m, 'model') === input.model)
        }
      } catch {
        if (controller.signal.aborted) return
        return send(503, directoryUnavailable())
      }

      controller.signal.throwIfAborted()
      if (!model) {
        return send(400, { ok: false, error: '所选模型不在宿主允许目录中' })
      }

      let info = null
      if (typeof bound.resolveModelInfo === 'function') {
        try {
          info = await readWithTimeout(() => bound.resolveModelInfo(input.provider, input.model), 1800)
        } catch {}
      }
      const caps = info && typeof info === 'object'
        ? formatThinkingMeta(info.reasoning)
        : detectFallbackThinking(model)
      const selected = {
        provider: input.provider,
        model: input.model,
        label: (info && typeof info.name === 'string' && info.name) || labelOf(model, input.model),
        source: sourceOf(provider, model),
        ...caps,
      }

      controller.signal.throwIfAborted()
      const native = getNative()
      if (!native
        || typeof native.createUserMessages !== 'function'
        || typeof native.readText !== 'function') {
        return send(503, { ok: false, error: '当前宿主未提供文本生成适配器' })
      }

      const reqThinking = normalizeEffortId(input.reasoningEffort !== undefined ? input.reasoningEffort : input.thinking)
      const allowedIds = new Set((selected.thinkingOptions || []).map(x => typeof x === 'string' ? x : x.id))
      let effectiveEffort = ''
      if (selected.supportsThinking) {
        if (reqThinking && allowedIds.has(reqThinking)) {
          effectiveEffort = reqThinking
        } else if (reqThinking === '' && allowedIds.has('')) {
          effectiveEffort = ''
        } else {
          effectiveEffort = selected.defaultThinking || ''
        }
      }
      const effectiveSessionId = (typeof input.sessionId === 'string' && /^[\w:.-]{1,120}$/.test(input.sessionId))
        ? input.sessionId
        : sessionId

      const preparePayload = {
        provider: selected.provider,
        model: selected.model,
        ...(effectiveEffort ? { reasoningEffort: effectiveEffort } : {}),
      }
      const call = await bound.prepareCall(
        preparePayload,
        controller.signal,
      )
      if (!call || typeof call.stream !== 'function') {
        throw fail(502, '模型调用配置无效')
      }

      const messages = await native.createUserMessages(prompt)
      if (!Array.isArray(messages) || messages.length === 0) {
        throw fail(502, '模型消息构造失败')
      }

      const streamOpts = {
        ...(call.config || {}),
        messages,
        system,
        sessionId: effectiveSessionId,
        signal: controller.signal,
      }
      const appliedThinking = (call.config && typeof call.config.reasoningEffort === 'string')
        ? call.config.reasoningEffort
        : effectiveEffort

      controller.signal.throwIfAborted()
      const stream = call.stream(streamOpts)

      const text = await native.readText(stream, controller.signal)
      if (controller.signal.aborted) return
      if (typeof text !== 'string' || !text.trim()) {
        throw fail(502, '模型未返回可展示文本')
      }

      return send(200, {
        ok: true,
        text,
        provider: selected.provider,
        model: selected.model,
        label: selected.label,
        source: selected.source,
        requestedThinking: reqThinking,
        appliedThinking,
        supportsThinking: selected.supportsThinking,
      })
    } catch (error) {
      if (controller?.signal.aborted) return
      const { status, message } = publicFailure(error, '模型生成失败')
      return send(status, { ok: false, error: message })
    } finally {
      if (controller) {
        request.removeListener('aborted', abort)
        response.removeListener('close', abort)
      }
    }
  }

  return { models, generate }
}
