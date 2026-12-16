#!/usr/bin/env node
/* ============================================================
   test-dsh-rc2-system-prompt.mjs
   ------------------------------------------------------------
   针对 ElecKoi 0.3.17（DSH 0.3.0-rc.2 / Cordis 4.2.0）的回归门禁：
   1. 复刻 @deepseek-ai/dsh-util-values 的 walkJsonValue / snapshotJsonValue
      与 @deepseek-ai/dsh-system-prompt 的 comparePromptSections / appendSection，
      验证所有 system-prompt/assemble 产出的 system/message 事件 100% 通过无损 JSON 校验
      （杜绝 `session event "system/message" carries non-JSON-serializable data`）；
   2. 验证会话隔离边界：普通对话、带 `eleckoi:creator-tools` 的角色对话、
      设定正文含「创作工作室/制作角色卡」字样的角色对话一律 0 注入（0% 参与游玩）；
      仅真正的 AI 创作工作室根会话、工作室子智能体与旧版工作室签名会话才注入创作流程总纲；
   3. 验证 plugin/package.json 对 DSH 0.3.0-rc.2 与 @deepseek-ai/cordis 4.2.0 兼容。
   ============================================================ */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/* --- 精确复刻 @deepseek-ai/dsh-util-values@0.3.0-rc.2 的无损 JSON 校验器 --- */
function isIntrinsicObjectPrototype(v) {
  return v === Object.prototype || (Object.getPrototypeOf(v) === null && v?.constructor?.name === 'Object')
}
function hasPlainArrayPrototype(v) {
  return Object.getPrototypeOf(v) === Array.prototype
}
function hasPlainObjectPrototype(v) {
  const proto = Object.getPrototypeOf(v)
  return proto === null || (typeof proto === 'object' && isIntrinsicObjectPrototype(proto))
}
function enumerableStringKeys(v) {
  const keys = Reflect.ownKeys(v)
  if (keys.some(k => typeof k !== 'string' || !Object.prototype.propertyIsEnumerable.call(v, k))) return undefined
  return keys
}
function snapshotJsonValue(value) {
  const seen = new Set()
  function walk(cur) {
    if (cur === null || typeof cur === 'boolean' || typeof cur === 'string') return cur
    if (typeof cur === 'number') {
      if (!Number.isFinite(cur) || Object.is(cur, -0)) return undefined
      return cur
    }
    if (typeof cur !== 'object') return undefined
    if (seen.has(cur)) return undefined
    seen.add(cur)
    try {
      if (Array.isArray(cur)) {
        if (!hasPlainArrayPrototype(cur)) return undefined
        if (Reflect.ownKeys(cur).length !== cur.length + 1) return undefined
        const arr = []
        for (let i = 0; i < cur.length; i++) {
          if (!Object.prototype.hasOwnProperty.call(cur, i)) return undefined
          const item = walk(cur[i])
          if (item === undefined) return undefined
          arr.push(item)
        }
        return arr
      }
      if (!hasPlainObjectPrototype(cur)) return undefined
      const keys = enumerableStringKeys(cur)
      if (keys === undefined) return undefined
      const obj = {}
      for (const k of keys) {
        const item = walk(cur[k])
        if (item === undefined) return undefined
        obj[k] = item
      }
      return obj
    } finally {
      seen.delete(cur)
    }
  }
  return walk(value)
}

/* --- 复刻 @deepseek-ai/dsh-system-prompt@0.3.0-rc.2 的段落组装与 system/message 落盘校验 --- */
function compareNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}
function comparePromptSections(a, b) {
  return a.order - b.order || compareNames(a.name, b.name)
}
function simulateDshSystemPromptCommit(transformed) {
  assert.ok(Array.isArray(transformed?.sections), 'transformed.sections must be an array')
  for (const s of transformed.sections) {
    assert.equal(typeof s.name, 'string', 'section.name must be string')
    assert.ok(s.name.length > 0, 'section.name must be non-empty')
    assert.equal(typeof s.order, 'number', `section "${s.name}" order must be number, got ${typeof s.order}`)
    assert.ok(Number.isFinite(s.order) && !Object.is(s.order, -0), `section "${s.name}" order must be finite non--0 number`)
    assert.equal(typeof s.text, 'string', `section "${s.name}" text must be string`)
  }
  const sorted = [...transformed.sections].sort(comparePromptSections)
  const names = new Set()
  const content = []
  const metaSections = []
  for (const s of sorted) {
    assert.ok(!names.has(s.name), `duplicate prompt section "${s.name}"`)
    names.add(s.name)
    if (!s.text.trim()) continue
    const contentIndex = content.length
    content.push({ type: 'text', text: s.text.trim() })
    metaSections.push({
      name: s.name,
      order: s.order,
      state: 'active',
      contentIndex,
    })
  }
  const eventPayload = {
    turn: 1,
    step: 1,
    message: {
      id: 'msg-test-1',
      role: 'system',
      content,
      source: {
        kind: 'system-prompt',
        sections: metaSections,
      },
    },
  }
  const snap = snapshotJsonValue(eventPayload)
  if (snap === undefined) {
    throw new Error('session event "system/message" carries non-JSON-serializable data')
  }
  return { sorted, snap }
}

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'eleckoi-dsh-rc2-'))
process.env.DSH_HOME = tmpHome
process.env.DSH_CARD_NO_STUDIO = '1'

try {
  const pluginIndexUrl = pathToFileURL(path.join(ROOT, 'plugin', 'lib', 'index.js')).href
  const mod = await import(pluginIndexUrl)
  const { __internals } = mod

  /* 1. 单元测试：规范段落序号 & 造提示词段 */
  assert.equal(__internals.规范段落序号(undefined, 100), 100)
  assert.equal(__internals.规范段落序号(NaN, 100), 100)
  assert.equal(__internals.规范段落序号(Infinity, 100), 100)
  assert.ok(!Object.is(__internals.规范段落序号(-0, 100), -0))
  assert.equal(__internals.规范段落序号(-0, 100), 0)

  for (const [name, ord] of [
    ['eleckoi-card-runtime:workflow-guide', 100],
    ['eleckoi-card-runtime:reply-preferences', 110],
    ['eleckoi-card-runtime:relation-stage', 120],
    ['eleckoi-card-runtime:bad-order', undefined],
    ['eleckoi-card-runtime:neg-zero', -0],
  ]) {
    const sec = __internals.造提示词段(name, '测试段落正文', ord)
    assert.notEqual(snapshotJsonValue(sec), undefined, `造提示词段(${name}) 必须通过无损 JSON 校验`)
    const { snap } = simulateDshSystemPromptCommit({ sections: [sec], contexts: [], variables: {} })
    assert.equal(snap.message.source.sections.length, 1)
  }

  /* 2. 挂载真实 apply(ctx)（默认纯制卡模式，0% 参与游玩） */
  const listeners = new Map()
  const disposes = []
  const roleplayIds = new Set(['sess-roleplay-1', 'sess-roleplay-tools', 'sess-roleplay-lore'])
  const studioSessions = new WeakSet()

  const fakeServices = {
    eleckoiRuntimeContexts: {
      has: (sid) => roleplayIds.has(sid),
    },
    sessionProjections: {
      stateOf: (session, key) => {
        if (key === 'eleckoiCreatorStudio' && studioSessions.has(session)) {
          return { presetId: 'creator-preset-1', characterId: '' }
        }
        return null
      },
    },
  }

  const fakeCtx = {
    effect(fn) {
      const d = fn()
      if (typeof d === 'function') disposes.push(d)
    },
    inject() {},
    provide() {},
    get(name) {
      return fakeServices[name]
    },
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(handler)
      return () => {}
    },
  }

  mod.apply(fakeCtx)
  const assembleHandlers = listeners.get('system-prompt/assemble') || []
  assert.equal(assembleHandlers.length, 1, '默认纯制卡模式应只注册 1 个创作工作室提示词监听器')

  async function runWaterfall(initialSections, context) {
    let idx = -1
    const base = { sections: initialSections, contexts: [], variables: {} }
    async function dispatch(i) {
      if (i >= assembleHandlers.length) return base
      assert.ok(i > idx, 'next() called multiple times')
      idx = i
      return assembleHandlers[i](base, context, () => dispatch(i + 1))
    }
    return dispatch(0)
  }

  /* 场景 A：普通 DSH 对话 / 通用助手对话 -> 绝不注入 */
  {
    const session = { header: { id: 'sess-general', agentPreset: 'cordis' }, snapshotEvents: () => [] }
    const out = await runWaterfall([
      { name: 'harness:identity', order: -1000, text: 'You are an AI agent powered by DeepSeek Harness.', interpolate: false },
      { name: 'tool:bash', order: 1000, text: 'Bash tool instructions.', interpolate: false },
    ], { session, agent: { id: 'sess-general', session } })
    assert.equal(out.sections.length, 2, '普通 DSH 对话不许注入创作流程总纲')
    simulateDshSystemPromptCommit(out)
  }

  /* 场景 B：ElecKoi 0.3.17 角色对话勾选了创作工具（含 eleckoi:creator-tools 段） -> 绝不误判为创作工作室！ */
  {
    const session = { header: { id: 'sess-roleplay-tools', agentPreset: 'eleckoi-active' }, snapshotEvents: () => [] }
    const outEvenWithoutRc = await runWaterfall([
      { name: 'eleckoi:session-instructions', order: 0, text: 'Start each turn by checking <roleplay_output_protocol>.', interpolate: false },
      { name: 'eleckoi:creator-tools', order: 10, text: '创作能力可调用 character.list 发现角色。', interpolate: false },
    ], { session, agent: { id: 'sess-not-in-rc', session } })
    assert.equal(outEvenWithoutRc.sections.length, 2, '带 eleckoi:creator-tools 的角色扮演会话绝不能误判为创作工作室')
    simulateDshSystemPromptCommit(outEvenWithoutRc)
  }

  /* 场景 C：角色卡或助手卡人设正文里恰好写了「创作工作室 / 制作角色卡 / 角色卡作者」 -> 绝不误注入！ */
  {
    const session = { header: { id: 'sess-roleplay-lore', agentPreset: 'eleckoi-active' }, snapshotEvents: () => [] }
    const loreSections = [
      {
        name: 'eleckoi:session-instructions',
        order: 0,
        text: '你是一位温柔的二次元角色卡作者学姐，喜欢在社团创作工作室里教玩家怎么制作角色卡与创建角色卡。',
        interpolate: false,
      },
    ]
    const out1 = await runWaterfall(loreSections, { session, agent: { id: 'sess-roleplay-lore', session } })
    assert.equal(out1.sections.length, 1, '已登记在 eleckoiRuntimeContexts 的角色对话绝不注入')
    const out2 = await runWaterfall(loreSections, { session, agent: { id: 'sess-untracked-chat', session } })
    assert.equal(out2.sections.length, 1, '无工作室投影且无官方结构签名的普通人设词句绝不误触发注入')
    simulateDshSystemPromptCommit(out1)
  }

  /* 场景 D：ElecKoi 0.3.17 官方 AI 创作工作室根会话 -> 准确注入 + order=100 + 无损 JSON 100% 通过 + 幂等 */
  {
    const studioSession = {
      header: { id: 'sess-studio-root', agentPreset: 'eleckoi-creator-active' },
      snapshotEvents: () => [{ type: 'eleckoi/creator-studio', data: { presetId: 'creator-1', characterId: '' } }],
    }
    studioSessions.add(studioSession)
    const baseSections = [
      { name: 'harness:identity', order: -1000, text: 'You are an AI agent powered by DeepSeek Harness.', interpolate: false },
      {
        name: 'eleckoi:session-instructions',
        order: 0,
        text: '创作工作室可以把用户发来的酒馆角色卡转换为 ElecKoi 角色卡。\n\n当前编辑目标：未选择角色。',
        interpolate: false,
      },
      { name: 'tool:bash', order: 1000, text: 'Bash tool instructions.', interpolate: false },
    ]
    const out = await runWaterfall(baseSections, { session: studioSession, agent: { id: 'sess-studio-root', session: studioSession } })
    assert.equal(out.sections.length, 4, 'AI 创作工作室根会话必须注入创作流程总纲')
    const injected = out.sections.find(s => s.name === 'eleckoi-card-runtime:workflow-guide')
    assert.ok(injected, '必须包含 eleckoi-card-runtime:workflow-guide 段')
    assert.equal(injected.order, 100, '创作流程总纲必须带数值 order: 100')
    assert.equal(injected.interpolate, false)
    assert.match(injected.text, /v2\.01\.00337/)
    const { sorted } = simulateDshSystemPromptCommit(out)
    assert.deepEqual(
      sorted.map(s => s.name),
      ['harness:identity', 'eleckoi:session-instructions', 'eleckoi-card-runtime:workflow-guide', 'tool:bash'],
      '创作流程总纲排序应紧随 eleckoi:session-instructions 且位于工具说明之前'
    )
    // 幂等性校验
    const outAgain = await runWaterfall(out.sections, { session: studioSession, agent: { id: 'sess-studio-root', session: studioSession } })
    assert.equal(outAgain.sections.length, 4, '重复经过 waterfall 时不得重复注入同名段')
    simulateDshSystemPromptCommit(outAgain)
  }

  /* 场景 E：AI 创作工作室派生的子智能体（origin=subagent，带 eleckoi/creator-studio 事件） -> 准确注入 + 无损 JSON 通过 */
  {
    const subSession = {
      header: { id: 'sess-studio-sub', origin: 'subagent', parentSession: 'sess-studio-root' },
      snapshotEvents: () => [{ type: 'eleckoi/creator-studio', data: { presetId: 'creator-1', characterId: 'char-1' } }],
    }
    const out = await runWaterfall([
      { name: 'harness:identity', order: -1000, text: 'You are an AI agent powered by DeepSeek Harness.', interpolate: false },
    ], { session: subSession, agent: { id: 'sess-studio-sub', session: subSession } })
    assert.equal(out.sections.length, 2, '创作工作室子智能体应同步获得创作流程总纲')
    simulateDshSystemPromptCommit(out)
  }

  /* 场景 F：无 session 对象的旧版宿主回退判定（官方当前编辑目标结构签名） -> 准确注入 + 无损 JSON 通过 */
  {
    const out = await runWaterfall([
      { name: 'eleckoi:session-instructions', order: 0, text: '预设说明\n\n当前编辑目标：{"id":"c1","name":"测试卡"}', interpolate: false },
    ], {})
    assert.equal(out.sections.length, 2, '旧版无 session 对象但含官方「当前编辑目标：」签名的工作室应正常注入')
    simulateDshSystemPromptCommit(out)
  }

  /* 3. 校验 plugin/package.json 与根 package.json 版本及 Cordis 4.2.0 依赖范围 */
  const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  const pluginPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin', 'package.json'), 'utf8'))
  assert.equal(rootPkg.version, pluginPkg.version, '根 package.json 与 plugin/package.json 版本号必须一致')
  assert.equal(pluginPkg.engines?.dsh, '>=0.2.1-rc.3 <0.4.0')
  assert.equal(pluginPkg.peerDependencies?.['@deepseek-ai/cordis'], '>=4.0.4 <5.0.0', '必须兼容 ElecKoi 0.3.17 的 @deepseek-ai/cordis@4.2.0')

  for (const d of disposes.reverse()) {
    try { d() } catch {}
  }
  console.log('✓ ElecKoi 0.3.17 / DSH 0.3.0-rc.2 / Cordis 4.2.0 无损 JSON 与会话隔离回归测试全部通过（8 大场景全绿）')
} finally {
  try { fs.rmSync(tmpHome, { recursive: true, force: true }) } catch {}
}
