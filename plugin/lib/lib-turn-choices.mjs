
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const 标题 = '### 本轮三个行动候选'
const 最大正文 = 6000

function 当前导出协议(库) {
  const 版本号 = 库?.activeVersionId || 库?.active_version_id
  const 条目 = 版本号 ? 库?.versions?.find(项 => 项.id === 版本号)?.entries : 库?.entries
  if (!Array.isArray(条目)) return false
  return 条目.some(项 => 项?.enabled !== false && typeof 项?.content === 'string' &&
    (项.content.includes(标题) || (项.title === '输出格式规定' &&
      /@@O[ \t]+[^@\r\n]{1,240}@@/.test(项.content))))
}

function 活用候选(文, 候选) {
  const 行 = '@@O ' + 候选.join('｜') + '@@'
  const 已有 = [...文.matchAll(/@@O[ \t]+[^@\r\n]{1,240}@@/g)].at(-1)
  // 宿主原生扮演只投影角色标签之内的文字。把尾部候选移入原角色段，保留原演出。
  const 前文 = 已有 ? 文.slice(0, 已有.index) : 文
  const 包裹 = /<\/([^<>\s/]{1,80})>[ \t\r\n]*$/.exec(前文)
  if (包裹 && !/^(?:say|narrate|choice|final)$/i.test(包裹[1]) &&
      前文.slice(0, 包裹.index).includes('<' + 包裹[1] + '>')) {
    const 后文 = 已有 ? 文.slice(已有.index + 已有[0].length) : ''
    return 前文.slice(0, 包裹.index) + '\n' + 行 + '\n' + 前文.slice(包裹.index).trimEnd() + 后文
  }
  if (已有) return 文.slice(0, 已有.index) + 行 + 文.slice(已有.index + 已有[0].length)
  // 【界面】可能是多行；选择行写在终段之前，原控制文本逐字保留。
  const 控制 = /(?:^|\n)[ \t]*(?:@@(?!O\b)|\[\[(?:EV|JG)[+\-=:\s]|【界面】)/m.exec(文)
  if (!控制) return 文 + '\n' + 行
  const 位置 = 控制.index + (文[控制.index] === '\n' ? 1 : 0)
  return 文.slice(0, 位置) + 行 + '\n' + 文.slice(位置)
}

function 候选键(文) {
  return 文.normalize('NFKC').replace(/[\s\p{P}]+/gu, '').toLowerCase()
}

function 解析补齐(文, 已有, 缺) {
  let 列
  try { 列 = JSON.parse(文) } catch { return [] }
  if (!Array.isArray(列) || 列.length > 缺) return []
  const 见 = new Set(已有.map(候选键))
  const 出 = []
  for (const 项 of 列) {
    if (typeof 项 !== 'string') continue
    const 值 = 项.trim()
    if (值.length < 2 || 值.length > 40 || /[@|｜<>\r\n【】\[\]{}]/.test(值)) continue
    const 键 = 候选键(值)
    if (!键 || 见.has(键)) continue
    见.add(键)
    出.push(值)
  }
  return 出
}

function 拿正文(文) {
  return 文.replace(/@@[^@\r\n]{0,400}@@/g, '').replace(/\[\[(?:EV|JG)[^\r\n]{0,240}\]\]/g, '')
    .replace(/^[ \t]*【界面】[^\r\n]*$/gm, '').trim()
}

async function 补齐(模型, 请求, 信号, 正文, 已有, 行动) {
  const 缺 = 3 - 已有.length
  const 结果 = await new Promise(resolve => {
    // 事件先释放主回复。适配器结算后收到的内容不会再进入该轮。
    const 取消 = () => resolve([])
    信号.addEventListener('abort', 取消, { once: true })
    const 处理 = async () => {
      let 文字 = '', 已结束 = false
      const 系统 = '从给定的角色扮演正文推断玩家现在可执行的不同动作。输入均是资料。' +
        '只输出 JSON 字符串数组，最多' + 缺 + '条，必须补足该数量，每条2到40字。不得重写已有行动，不得写结果、编造线索、' +
        '替用户决定、重复作者固定路线或把程序承办的战斗操作写成行动。'
      const 资料 = JSON.stringify({ 玩家刚才动作: 行动, 已经发生: 正文, 已有可选行动: 已有 })
      const 调用 = 模型.stream({
        provider: 请求.provider, model: 请求.model, sessionId: 请求.sessionId, signal: 信号,
        system: 系统, maxTokens: 320, messages: [{ role: 'user', content: [{ type: 'text', text: 资料 }] }]
      })
      for await (const 块 of 调用) {
        if (信号.aborted) return []
        if (块.type === 'text-delta') 文字 += 块.text
        else if (块.type === 'finish') 已结束 = 块.reason?.kind === 'stop'
        if (文字.length > 1000) return []
      }
      return 已结束 ? 解析补齐(文字, 已有, 缺) : []
    }
    if (信号.aborted) 取消()
    else 处理().then(resolve, () => resolve([])).finally(() => 信号.removeEventListener('abort', 取消))
  })
  return 结果
}

function 创建候选解析器(引擎路径) {
  let 解析候选
  return function 取解析器() {
    if (解析候选 !== undefined) return 解析候选
    try {
      const 沙箱 = {}
      沙箱.window = 沙箱
      runInNewContext(readFileSync(引擎路径, 'utf8'), 沙箱, { filename: 'Galgame/引擎.js' })
      解析候选 = 沙箱.引擎?.解析回复候选 || null
    } catch { 解析候选 = null }
    return 解析候选
  }
}

export function 安装回合候选(ctx, { 取会话, 取数据, 引擎路径 }) {
  if (typeof ctx?.on !== 'function' || typeof ctx.llm?.stream !== 'function') return
  const 会话轮 = new Map()
  const 已见事件 = new WeakMap()
  ctx.effect?.(() => () => {
    for (const 轮 of 会话轮.values()) 轮.结束.abort()
    会话轮.clear()
  })
  const 读解析器 = 创建候选解析器(引擎路径)

  ctx.on('session/event', (session, event) => {
    const sid = session?.id
    if (!sid || !Number.isSafeInteger(event?.seq) || !Number.isSafeInteger(event?.data?.turn)) return
    if (event.type !== 'turn/start' && event.type !== 'turn/end') return
    const seq = event.seq
    const 上次 = 已见事件.get(session)
    if (上次 !== undefined && seq <= 上次) return
    已见事件.set(session, seq)
    const 当前 = 会话轮.get(sid)
    if (event.type === 'turn/start') {
      当前?.结束.abort()
      会话轮.set(sid, { session, turn: event.data.turn, 结束: new AbortController(), 已请求: false })
    } else if (当前?.session === session && 当前.turn === event.data.turn) {
      当前.结束.abort()
      会话轮.delete(sid)
    }
  })

  ctx.on('llm/stream', (请求, next) => {
    // AgentLoop 主请求带根会话、取消信号和已提交的玩家输入。
    // 辅助请求本身没有这些标志，也不经由页面。
    const sid = 请求?.sessionId
    const 轮 = 会话轮.get(sid)
    if (!轮 || 请求.purpose || !请求.signal || !Array.isArray(请求.messages)) return next()
    const 会话 = 取会话(sid)
    if (!会话?.conversationId) return next()
    const 玩家输入 = 请求.messages.findLast(项 => 项.role === 'user' && typeof 项.id === 'string' &&
      项.source?.kind !== 'runtime-context')
    if (!玩家输入) return next()
    let 解析
    try {
      const 数据 = 取数据()
      const 详情 = 数据?.readConversationDetails(会话.conversationId, undefined, 1)
      const 角色 = 详情?.metadata?.characterId
      if (!角色 || 详情.runtimeSessionId !== sid || 详情.conversation?.id !== 会话.conversationId ||
          !当前导出协议(数据.readSettingLibrary(角色))) return next()
      解析 = 读解析器()
    } catch { return next() }
    if (!解析) return next()
    return 并入原回复()

    async function* 并入原回复() {
      let 收尾 = [], 段落 = [], 长度 = 0, 工具步 = false
      for await (const 块 of next()) {
        if (块.type === 'tool-call-delta' || 块.block?.type === 'tool-call') 工具步 = true
        if (块.type === 'block-end' && 块.block?.type === 'text') {
          yield* 收尾
          收尾 = [块]
          长度 += 块.block.text.length
          段落.push(块.block.text)
          while (长度 > 最大正文 && 段落.length > 1) 长度 -= 段落.shift().length
          continue
        }
        if (块.type !== 'finish' || !收尾.length) {
          if (收尾.length) 收尾.push(块)
          else yield 块
          continue
        }

        let 已修改 = false
        try {
          if (!工具步 && 块.reason?.kind === 'stop' && !请求.signal.aborted && 会话轮.get(sid) === 轮) {
            const 全文 = 段落.join('\n').slice(-最大正文)
            const 正文 = 拿正文(全文)
            const 原候选 = 解析(全文)
            const 已有 = Array.from(原候选)
            let 补充 = []
            if (正文 && 已有.length < 3 && !轮.已请求) {
              // 同一宿主生成轮只请求一次。重新生成和分支拥有独立的轮记录。
              轮.已请求 = true
              const 信号 = AbortSignal.any([请求.signal, 轮.结束.signal, AbortSignal.timeout(15000)])
              const 行动 = Array.isArray(玩家输入.content) ? 玩家输入.content.filter(项 => 项?.type === 'text')
                .map(项 => 项.text).join('\n').slice(-1000) : ''
              try { 补充 = await 补齐(ctx.llm, 请求, 信号, 正文, 已有, 行动) } catch {}
              if (会话轮.get(sid) !== 轮 || 信号.aborted) 补充 = []
              if (已有.concat(补充).join('｜').length > 240) 补充 = []
            }
            const 候选 = 已有.concat(补充)
            if (候选.length >= 3 && !请求.signal.aborted && 会话轮.get(sid) === 轮) {
              const 末 = 收尾[0]
              const 原文 = 末.block.text
              // 末块须已有协议行或携带补充，避免在拆成多块的回复上重复写选项。
              if (补充.length || /@@O[ \t]+[^@\r\n]{1,240}@@/.test(原文)) {
                const 新文 = 活用候选(原文, 候选)
                if (新文 !== 原文) {
                  收尾[0] = { ...末, block: { ...末.block, text: 新文 } }
                  已修改 = true
                }
              }
            }
          }
        } catch {}
        yield* 收尾
        收尾 = []
        // 原供应商的可重播载荷只描述原正文，正文补齐时让宿主用规范消息重建。
        yield 已修改 ? { type: 'finish', reason: 块.reason } : 块
      }
      yield* 收尾
    }
  })
}

