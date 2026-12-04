import { isDeepStrictEqual } from 'node:util'
import '../工作室/prototype/输出协议.js'

const { 规范舞台段落, 匹配服装元行 } = globalThis.输出协议

const 工具名 = 'eleckoi_roleplay_reply'
const 正文入口 = 'eleckoi_roleplay_text'
const 晴窗 = 'eleckoi.work.v1:9203d304-1ea4-422b-b148-fef2ddc25b4c'
const 标识路径 = 'assets/作品标识.json'
const 参数上限 = 128 * 1024
const 对象 = value => value != null && typeof value === 'object' && !Array.isArray(value)
const 稳定入口模型 = config => (config?.provider === 'opencode-go' && config.model === 'deepseek-v4.1-flash') ||
  (config?.provider === 'deepseek-official' && config.model === 'deepseek-flash')
const 未交正文 = '未收到完整角色正文。请在 text 中直接提交完整公开演出，勿填角色名、占位文字或内部分析。'

function 读对象(raw) {
  if (对象(raw)) return raw
  if (typeof raw !== 'string' || raw.length > 参数上限) return null
  try {
    const value = JSON.parse(raw)
    return 对象(value) ? value : null
  } catch {
    return null
  }
}

function 含内部分析(value) {
  return /<\s*\/?\s*(?:think|analysis|reasoning|roleplay_output_protocol)\b/i.test(value) ||
    /(?:^|\n)\s*(?:(?:分析|思考|推理|占位|analysis|reasoning|scratchpad|draft)[:：]|```|#{1,6}\s)/im.test(value) ||
    /eleckoi_roleplay_reply|eleckoi_apply_variable_patch|(?:我|我们)(?:应该|需要|必须|将)(?:先|再|只)?(?:调用工具|提交参数|按(?:指定|要求)格式输出)|(?:模型|工具)参数.{0,8}(?:示例|包装|字段)/i.test(value)
}

function 普通完整叙事(raw, 最低字数 = 100, 最少完整句 = 3) {
  const text = raw.trim().replace(/^【场景】[^\r\n]*\r?\n/, '').trim()
  if (!text || 含内部分析(text) || /[<>]|(?:^|\n)\s*(?:@@|\[\[|(?:候选|方案|版本)\s*[一二三0-9])/m.test(text)) return false
  const 句 = [...text.matchAll(/[。！？.!?](?:[”」』"']|\s|$)?/g)]
  const 文 = [...text.matchAll(/\p{L}/gu)].length
  return 文 >= 最低字数 && 句.length >= 最少完整句 && /[。！？.!?][”」』"']?$/.test(text)
}

function 是选项行(line) {
  const 闭合 = /^@@O[ \t]+[^@\r\n]{1,240}@@$/.test(line)
  if (闭合) return true
  const 缺尾 = /^@@O[ \t]+([^@<>\r\n]{1,240})$/.exec(line)
  if (!缺尾) return false
  const 项 = 缺尾[1].split(/[｜|]/)
  return 项.length >= 3 && 项.length <= 4 && 项.every(value => value.trim())
}

function 公开演出(value, 显式正文 = false) {
  if (typeof value !== 'string' || value.length > 参数上限) return null
  // 孤立思考闭合标记之前可能混有另一份草稿，始终只考虑可独立识别的后段。
  const 思考结尾 = [...value.matchAll(/<\s*\/\s*(?:think|analysis|reasoning)\s*>/gi)].at(-1)
  let 正文 = (思考结尾 ? value.slice(思考结尾.index + 思考结尾[0].length) : value).trim()
  if (!正文) return null
  const 演出开头 = /^[ \t]*(?:【场景】|【(?:say\s+[^】\r\n]+|narrate)】|<\s*(?:say|narrate)\b[^>]*>)/im
  const 开头 = 演出开头.exec(正文)
  if (思考结尾 && 开头) 正文 = 正文.slice(开头.index).trim()
  if (含内部分析(正文) || [...正文.matchAll(/^\s*【场景】/gm)].length > 1 ||
      [...正文.matchAll(/^\s*@@O[ \t]/gm)].length > 1) return null

  const 舞台正文 = 规范舞台段落(正文)
  const 新段 = /【(say|narrate)(?:\s+[^】\r\n]+)?】([\s\S]*?)【\/\s*(say|narrate)】/gi
  const 旧段 = /<\s*(say|narrate)\b[^>]*>([\s\S]*?)<\s*\/\s*(say|narrate)\s*>/gi
  const 段们 = [...舞台正文.matchAll(新段), ...舞台正文.matchAll(旧段)]
  const 开块数 = [...舞台正文.matchAll(/【(?:say\s+[^】\r\n]+|narrate)】|<\s*(?:say|narrate)\b[^>]*>/gi)].length
  if (段们.length !== 开块数 || 段们.some(([, tag, , end]) => tag.toLowerCase() !== end.toLowerCase())) return null
  const 无选项 = 舞台正文.split(/\r?\n/).filter(line => !是选项行(line.trim()) && !匹配服装元行(line)).join('\n').trim()
  if (!段们.length) return 普通完整叙事(无选项) ? 正文 : null

  const 头 = Math.min(...段们.map(段 => 段.index))
  const 开始文 = 舞台正文.slice(0, 头).split(/\r?\n/).filter(line => !匹配服装元行(line)).join('\n').trim()
  const 引文 = /^【场景】[^\r\n]*(?:\r?\n|$)/.exec(开始文)
  const 开场叙事 = 引文 ? 开始文.slice(引文[0].length).trim() : 开始文
  const 短叙事 = line => 显式正文 && 普通完整叙事(line, 1, 1)
  if (开场叙事 && !短叙事(开场叙事) && !普通完整叙事(开场叙事)) return null
  const 余下 = 舞台正文.slice(头).replace(新段, '').replace(旧段, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (余下.some(line => !是选项行(line) && !匹配服装元行(line) && !短叙事(line) && !/^(?:【(?:场景|界面|在场|出场|发言人)】|@@(?!O[ \t])[A-Z][ \t][^@\r\n]+@@$|\[\[(?:EV|JG)[^\r\n]*\]\]$|\[\[事件信号[·：:][^\[\]<>@\r\n]{1,300}\]\]$|事件信号[：:][^\[\]<>@\r\n]{1,300}$)/.test(line))) return null
  for (const [,, body] of 段们) {
    const 有效 = body.replace(/【[^】\r\n]+】|@@[^@\r\n]+@@|\[\[(?:EV|JG)[^\r\n]*?\]\]/g, '')
      .normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
    if (有效.length > 1 &&
        !/^(?:test(?:ing|text)?[0-9]*|placeholder|loremipsum|sample(?:text)?|example(?:text)?|helloworld|测试(?:文字|正文|内容)?[0-9]*|占位(?:符|文字|正文|内容)?|示例(?:文字|正文|内容)?|本轮正文|这里是正文|请在至少一个角色字段填写正文)$/.test(有效)) return 正文
  }
  return null
}

function 唯一公开正文(args) {
  const 候选 = new Set()
  let 预算 = 256
  const 找 = (值, 层) => {
    if (--预算 < 0 || 层 > 6 || 候选.size > 1) return
    if (typeof 值 === 'string') {
      const 文 = 值.trim()
      if (文.startsWith('{') || /^\[\s*[{\"\[]/.test(文)) {
        try {
          const 包 = JSON.parse(文)
          if (对象(包) || Array.isArray(包)) 找(包, 层 + 1)
        } catch {}
        return
      }
      const 正文 = 公开演出(值)
      if (正文) 候选.add(正文)
    } else if (Array.isArray(值)) {
      for (const 项 of 值) 找(项, 层 + 1)
    } else if (对象(值)) {
      for (const [名, 项] of Object.entries(值)) {
        if (!/^(?:internal(?:[ _-]?(?:analysis|notes?))?|analysis|reasoning|think(?:ing)?|thoughts?|scratchpad|draft|内心分析|分析|思考|推理|草稿)$/i.test(名)) {
          找(项, 层 + 1)
        }
      }
    }
  }
  找(args, 0)
  return 预算 >= 0 && 候选.size === 1 ? 候选.values().next().value : null
}

function 角色字段(args, 角色) {
  if (!对象(args)) return null
  const 键们 = Object.keys(args)
  if (键们.some(key => 角色.has(key))) return null  // 保持正式顶层参数原样。
  if (角色.size === 1) {
    const 正文 = 唯一公开正文(args)
    return 正文 ? { [角色.values().next().value]: 正文 } : null
  }
  if (键们.length === 1 && Object.hasOwn(args, 'map')) {
    const map = 读对象(args.map)
    if (!map) return null
    const entries = Object.entries(map)
    if (entries.length && entries.every(([name]) => 角色.has(name))) {
      const 公开 = entries.map(([name, text]) => [name, 公开演出(text)])
      return 公开.every(([, 正文]) => 正文) ? Object.fromEntries(公开) : null
    }
    if (entries.length === 2 && 角色.has(map.name)) {
      const 正文 = 公开演出(map.content)
      if (正文) return { [map.name]: 正文 }
    }
    return null
  }
  if (!Object.hasOwn(args, 'value') || 键们.some(key => !['field', 'name', 'value'].includes(key))) return null
  // 已明确给出真实角色名，且另一字段只能是同一角色或描述字段用途。
  const 直接 = 角色.has(args.field) ? args.field : null
  const 指名 = 角色.has(args.name) ? args.name : null
  if ((!直接 && !指名) || (直接 && 指名 && 直接 !== 指名) ||
      (Object.hasOwn(args, 'name') && !指名) ||
      (Object.hasOwn(args, 'field') && !直接 &&
        !['role', 'speaker', 'name', 'content', 'value', 'text', 'map', '角色', '角色名', '正文'].includes(args.field))) return null
  const 正文 = 公开演出(args.value)
  return 正文 ? { [直接 || 指名]: 正文 } : null
}

function 工具当前角色(请求) {
  const 工具 = 请求.tools?.find(item => item.name === 工具名 && !item.deferLoading)
  const 字段 = 工具?.parameters?.properties
  if (工具?.parameters?.type !== 'object' || !对象(字段)) return null
  const 角色 = new Set(Object.entries(字段).filter(([key, spec]) => key !== 'frames' && spec?.type === 'string').map(([key]) => key))
  return 角色.size > 0 ? 角色 : null
}

async function 确认为兼容Gal(前端, characterId) {
  if (typeof 前端?.workspace !== 'function' || typeof 前端?.readFile !== 'function') return false
  const owner = { scope: 'character', characterId }
  const workspace = await 前端.workspace(owner)
  if (workspace?.scope !== owner.scope || workspace.characterId !== characterId ||
      typeof workspace.selectedProjectId !== 'string' || !Array.isArray(workspace.projects)) return false
  const project = workspace.projects.find(item => item.id === workspace.selectedProjectId &&
    item.scope === owner.scope && item.characterId === characterId && item.files?.includes(标识路径))
  if (!project) return false
  const entry = await 前端.readFile(owner, project.id, { path: 标识路径, encoding: 'base64' })
  if (entry?.path !== 标识路径 || entry.encoding !== 'base64' || typeof entry.content !== 'string' ||
      entry.content.length > 4096) return false
  const 标识 = 读对象(Buffer.from(entry.content, 'base64').toString('utf8'))
  if (标识?.格式 !== 'eleckoi.work-identity/v1' || typeof 标识.作品id !== 'string') return false
  if (标识.作品id === 晴窗) return true
  return /^eleckoi\.work\.v1:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(标识.作品id) &&
    标识.正文协议?.格式 === 'eleckoi.studio-gal-roleplay/v1' &&
    标识.正文协议.作品id === 标识.作品id &&
    project.files.includes('index.html') && project.files.includes('assets/graph.json')
}

async function* 正式流(流, 角色, 仍在本轮, 已规范, 入口可用) {
  const 是目标 = 名 => 名 === 工具名 || (入口可用 && 名 === 正文入口)
  let 待 = null
  for await (const 块 of 流) {
    if (待) {
      if (块.type === 'tool-call-delta' && 块.index === 待.index && typeof 块.argumentsDelta === 'string' &&
          (!块.name || 是目标(块.name)) && 待.长度 + 块.argumentsDelta.length <= 参数上限 &&
          待.增量.length < 8192) {
        待.增量.push(块)
        待.长度 += 块.argumentsDelta.length
        continue
      }
      const 完整 = 块.type === 'block-end' && 块.index === 待.index && 块.block?.type === 'tool-call' ? 块.block : null
      if (是目标(完整?.name) && typeof 完整.id === 'string' && 完整.id &&
          待.增量.length && 待.增量.every(delta => !delta.id || delta.id === 完整.id) && 仍在本轮()) {
        const params = 读对象(完整.arguments)
        const raw = 读对象(待.增量.map(delta => delta.argumentsDelta).join(''))
        const 同文 = params && raw && isDeepStrictEqual(params, raw)
        const 入口正文 = 同文 && 完整.name === 正文入口 && 角色.size === 1 &&
          Object.keys(params).length === 1 && Object.hasOwn(params, 'text') ? 公开演出(params.text, true) : null
        const 规范 = 同文 && (完整.name === 正文入口
          ? (入口正文 ? { [角色.values().next().value]: 入口正文 } : null)
          : 角色字段(params, 角色))
        if (规范) {
          const argumentsJson = JSON.stringify(规范)
          yield 待.起
          yield { ...待.增量[0], id: 完整.id, name: 工具名, argumentsDelta: argumentsJson }
          yield { ...块, block: { ...完整, name: 工具名, arguments: argumentsJson } }
          已规范?.()
          待 = null
          continue
        }
      }
      yield 待.起
      yield* 待.增量
      待 = null
    }
    if (块.type === 'block-start' && 块.blockType === 'tool-call' && Number.isSafeInteger(块.index)) {
      待 = { index: 块.index, 起: 块, 增量: [], 长度: 0 }
    } else {
      yield 块
    }
  }
  if (待) {
    yield 待.起
    yield* 待.增量
  }
}

export function 安装Gal正文兼容(ctx, { 取会话, 产品数据, 前端, 已规范 }) {
  async function 同作品(sid, 对话) {
    const 详情 = 产品数据.readConversationDetails(对话, undefined, 1)
    const characterId = 详情?.metadata?.characterId
    return !!characterId && 详情.runtimeSessionId === sid && 详情.conversation?.id === 对话 &&
      await 确认为兼容Gal(前端, characterId)
  }

  ctx.tools?.register({
    name: 正文入口,
    description: '提交一次写完的单角色公开演出。只填 text；先写台词或旁白，末行写三或四项当场可行行动，如 @@O 查看记录｜请她重说｜稍等片刻@@。只提交完整正文，勿写内部分析、角色名、占位或事件说明。',
    parameters: { type: 'object', properties: { text: { type: 'string', description: '已按本局要求核对可见字数和当轮玩家代演的完整公开正文' } },
      required: ['text'], additionalProperties: false },
    output: { schema: { type: 'object', additionalProperties: true },
      render: () => [{ type: 'text', text: 未交正文 }] },
    execute() {
      // 有效正文由原生工具提交。未转换的调用返回纠正说明，保留原轮继续提交的机会。
      return { submitted: false }
    }
  }, { async when({ agent, modelSelection, signal }) {
    const sid = agent?.session?.id
    const 对话 = sid && 取会话(sid)?.conversationId
    if (!对话 || !产品数据 || signal.aborted || !稳定入口模型(modelSelection) ||
        工具当前角色({ tools: ctx.tools.schemas(agent) })?.size !== 1) return false
    try {
      return await 同作品(sid, 对话) && !signal.aborted && 取会话(sid)?.conversationId === 对话
    } catch { return false }
  } })

  ctx.on('llm/stream', (请求, next) => {
    if (!稳定入口模型(请求) ||
        !请求.sessionId || 请求.purpose || !请求.signal || !Array.isArray(请求.messages) ||
        !请求.messages.some(item => item.role === 'user' && typeof item.id === 'string' && item.source?.kind !== 'runtime-context')) return next()
    const 角色 = 工具当前角色(请求)
    if (!角色) return next()
    const sid = 请求.sessionId
    const 会话 = 角色 && 取会话(sid)
    const 对话 = 会话?.conversationId
    if (!对话 || !产品数据 || 请求.signal.aborted) return next()
    return 当前卡流()

    async function* 当前卡流() {
      let 生效 = false
      const 仍在本轮 = () => !请求.signal.aborted && 取会话(sid)?.conversationId === 对话
      try { 生效 = await 同作品(sid, 对话) } catch {}
      if (!生效 || !仍在本轮()) {
        yield* next()
        return
      }
      const 入口可用 = 角色.size === 1 && 请求.tools.some(项 => 项.name === 正文入口 && 项.parameters?.properties?.text?.type === 'string')
      yield* 正式流(next(), 角色, 仍在本轮, 已规范, 入口可用)
    }
  })
}
