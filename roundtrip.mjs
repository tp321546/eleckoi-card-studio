/* ============================================================
   **往返保真：别人的卡过我们一手，一个字段都不许少。**
   ------------------------------------------------------------
   方针（开发方针.md）P1：别人的格式是合同，不是素材 —— 只做读、存、还。
   T1.2 就是这条的机器验收。

   官方合同（docs/CHARACTER_CARD_TRANSFER.md）写着这是 Android 与 Desktop 的
   交换合同，共同验收第 3 条是「四次导入后逐项比较角色资料、三套图片、设定库
   全部版本与活动版本、变量配置全部版本与活动版本、角色正则与启用状态」。

   **判据（想清楚了再改）：**
     · 源卡里**有的**，往返之后必须原值还在 —— 少了报错，值变了报错
     · 源卡里**没有的**、我们加的 —— 允许（P2：加可以，改不行），但要报出来

   为什么这么定：合同要求必导那 11 个 character 字段，
   所以我们会补空值；但**不能**借此把作者原有字段改掉或删掉。

   夹具是**官方给的**（packages/examples/native-author/example.character.json，
   官方合成内容），不是自己编的 —— 自造的用例只能验自己的理解（P7）。

   跑法：node roundtrip.mjs [卡文件]
   ============================================================ */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, existsSync, rmSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { 验独立开场 } from './tools/导出原生样本.mjs'

const 根 = import.meta.dirname
/* 不给参数就把 fixtures 下两份都跑一遍（官方那份 + 带未来字段那份）。 */
const 给的 = process.argv[2]
const 夹具们 = 给的 ? [给的] : [
  join(根, 'tests', 'fixtures', 'official-example.character.json'),
  join(根, 'tests', 'fixtures', 'future-fields.character.json')
]
const 工程根 = resolve(根, 'projects')

async function 空闲端口() {
  const probe = createServer()
  await new Promise((done, fail) => { probe.once('error', fail); probe.listen(Number(process.env.RT_PORT || 0), '127.0.0.1', done) })
  const port = probe.address().port
  await new Promise((done, fail) => probe.close(error => error ? fail(error) : done()))
  return port
}

export async function 用临时工程(run, prepare) {
  const name = '.t148-' + randomUUID()
  const dir = join(工程根, name)
  mkdirSync(dir)
  try {
    mkdirSync(join(dir,'vault','entries'),{recursive:true})
    await prepare?.(dir)
    const port = await 空闲端口(), base = 'http://127.0.0.1:' + port
    const child = spawn(process.execPath, ['server.mjs', '--no-open', '--project', name], {
      cwd: 根, windowsHide: true, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe']
    })
    let log = '', startError
    child.on('error', error => { startError = error })
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { log = (log + chunk).slice(-6000) })
    const closed = new Promise(done => child.once('close', done))
    try {
      for (let i = 0; i < 120; i++) {
        if (startError || child.exitCode !== null) throw Error('独立服务无法启动：' + (startError || log))
        let state
        try {
          state = await (await fetch(base + '/api/state', {signal:AbortSignal.timeout(1200)})).json()
        } catch {}
        if (state?.ok) {
          assert.equal(resolve(state.project), dir, '只允许连接本次独立工程')
          return await run({base, port, name, dir})
        }
        await delay(100)
      }
      throw Error('独立服务未就绪：' + log)
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      await closed
    }
  } finally {
    assert.equal(dirname(dir), 工程根)
    assert.equal(realpathSync(dir), join(realpathSync(工程根), name), '只删除本次创建的独立工程')
    rmSync(dir, {recursive:true, force:true, maxRetries:5, retryDelay:100})
  }
}

export async function 请求(base, route, body) {
  const response = await fetch(base + route, { ...(body ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)} : {}), signal:AbortSignal.timeout(120000) })
  return { status:response.status, body:await response.json() }
}

/* ---------- 深度比：源卡有的必须原值活着 ---------- */
function 比较(源卡, 新卡) {
const 丢 = [], 变 = [], 多 = []
const 走 = (a, b, 路) => {
  if (a === null || typeof a !== 'object') {
    if (JSON.stringify(a) !== JSON.stringify(b)) 变.push(路 + ' = ' + String(JSON.stringify(a)).slice(0, 46) + ' → ' + String(JSON.stringify(b)).slice(0, 46))
    return
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b)) { 丢.push(路 + ' 整个没了（该是数组）'); return }
    /* ============================================================
       **带 id 的数组按 id 比，不按位置。**
       ------------------------------------------------------------
       按位置比会误报：我们往设定库里**加**自己的分组（板块/子板块），
       以及给工作室新建的条目发新编号 —— 那些都是加，不是改。
       按 id 比只问一句：作者原来那条，还在不在、还是不是原值。
       （顺序不在这里查；每条自己的 order 字段照常逐字段比。）
       ============================================================ */
    const 带id = a.length > 0 && a.every(x => x && typeof x === 'object' && x.id)
    if (带id) {
      const 表 = new Map()
      b.forEach(x => { if (x && x.id) { if (表.has(x.id)) 变.push(路 + ' 重复 id=' + x.id); 表.set(x.id, x) } })
      a.forEach(x => {
        if (!表.has(x.id)) { 丢.push(路 + ' 里作者那条 id=' + x.id + ' 没了'); return }
        走(x, 表.get(x.id), 路 + '[' + x.id + ']')
      })
      const 原编号 = new Set(a.map(x => x.id))
      b.forEach((x, i) => { if (!原编号.has(x?.id)) 多.push(路 + '[' + (x?.id || i) + ']') })
      return
    }
    if (a.length !== b.length) { 丢.push(路 + ' 长度 ' + a.length + ' → ' + b.length); return }
    a.forEach((x, i) => 走(x, b[i], 路 + '[' + i + ']'))
    return
  }
  if (typeof b !== 'object' || !b || Array.isArray(b)) { 丢.push(路 + ' 整个没了（该是对象）'); return }
  for (const k of Object.keys(a)) {
    if (!Object.hasOwn(b, k)) { 丢.push(路 + '.' + k); continue }
    走(a[k], b[k], 路 + '.' + k)
  }
  for (const k of Object.keys(b)) if (!Object.hasOwn(a, k)) 多.push(路 + '.' + k)
}
  assert.ok([1, 2].includes(源卡.version), '源卡必须有合法版本 1 或 2')
  assert.equal(新卡.format, 源卡.format)
  const 默认 = 验独立开场(新卡)
  const 开场 = JSON.parse(新卡.character_openings)
  assert.equal(新卡.character.opening, 默认.content, '默认开场与角色开场正文一致')
  assert.equal(新卡.character.show_opening, 开场.enabled, '开场启用状态一致')
  if (源卡.version === 1) {
    const 旧库 = JSON.parse(源卡.setting_library)
    const 旧版 = 旧库.versions.find(v => v.id === 旧库.active_version_id)
    assert.ok(旧版, '旧卡活动设定库版本存在')
    const 旧开场 = 旧版.entries.filter(e => e.kind === 'opening')
    const 旧消息 = 旧开场.flatMap(e => e.opening_messages)
    if (旧消息.length) {
      const 活动变量版本 = JSON.parse(源卡.variable_config).active_version_id
      const 转换 = 旧消息.map(m => ({id:m.id,title:m.title,content:m.content,variableVersionId:m.variable_version_id || 活动变量版本}))
      assert.deepEqual(开场.openingMessages.map(({id,title,content,variableVersionId})=>({id,title,content,variableVersionId})), 转换, 'v1 原开场身份、标题、正文、顺序和变量版本完整迁入 v2')
      assert.equal(开场.defaultOpeningMessageId, 旧开场[0].default_opening_message_id || 旧消息[0].id, 'v1 默认项迁入 v2')
    }
  } else {
    验独立开场(源卡)
    const 原开场 = JSON.parse(源卡.character_openings)
    assert.deepEqual(开场.openingMessages.map(m => m.id), 原开场.openingMessages.map(m => m.id), 'v2 开场顺序保真')
  }
  for (const k of Object.keys(源卡)) {
    if (k === 'format' || k === 'version') continue
    /* setting_library / variable_config 是**内嵌 JSON 字符串** ——
       要解开按结构比，按字符串比只会比出「两串都不相等」。 */
    if (['setting_library','variable_config','character_openings'].includes(k) && typeof 源卡[k] === 'string') {
      let a = null, b = null
      try { a = JSON.parse(源卡[k]) } catch (e) {}
      try { b = JSON.parse(新卡[k] || '') } catch (e) {}
      if (!a) 丢.push(k + '（源卡解不开，跳过）')
      else if (!b) 丢.push(k + ' 整个没了（导出的解不开）')
      else 走(a, b, k)
      continue
    }
    走(源卡[k], 新卡[k], k)
  }
  for (const k of Object.keys(新卡)) if (!Object.hasOwn(源卡, k)) 多.push(k)
  return {丢,变,多,禁止:查禁止清单(JSON.stringify(新卡)),版本:[源卡.version,新卡.version],开场:开场.openingMessages.map(m=>({id:m.id,variableVersionId:m.variableVersionId})),默认:默认.id}
}

async function 往返一次(card) {
  return 用临时工程(async ({base, name}) => {
    const {body:导入} = await 请求(base, '/api/import', {card,commit:true,到哪:'当前工程'})
    assert.ok(导入.ok && 导入.committed, '导不进去：' + (导入.error || 导入.因))
    assert.equal(导入.工程, name, '只允许导入独立工程')
    const {body:导出} = await 请求(base, '/api/export')
    assert.ok(导出.ok, '导不出来：' + 导出.error)
    const 比对 = 比较(card, 导出.card)
    assert.equal(导入.openings, 比对.开场.length, '正式导入开场数量与导出一致')
    return {card:导出.card,比对}
  })
}

/* ============================================================
   **T1.3：合同「共同验收」第 5 条的机器版。**
   ------------------------------------------------------------
   导出的 JSON 里**不许出现**这些东西（合同「明确禁止导出」那节）：
     聊天背景、会话分支覆盖、会话运行时变量状态、聊天记录、
     用户资料、全局/预设正则。
   它们长什么样不知道，但名字是合同点名的 —— 按名字搜。
   ============================================================ */
const 禁词 = ['chat_background', 'chatBackground', 'conversation_setting_changes',
  'chat_session_variable_states', 'chatSessionVariableStates',
  'global_regex_rules', 'globalRegexRules', 'user_profile', 'userProfile',
  'chat_sessions', 'chatSessions', 'agent_responses', 'agent_turns',
  'chara', 'ccv3', 'chara_card_v2', 'chara_card_v3']
function 查禁止清单(文本) {
  const 中 = []
  禁词.forEach(function (k) {
    /* 用带引号的精确匹配 —— 光搜字符串会把正文里恰好提到的词也算进来 */
    if (文本.indexOf('"' + k + '"') >= 0) 中.push(k)
  })
  return 中
}

function 验保真(r) {
  assert.deepEqual(r.丢, [], '源卡字段丢失')
  assert.deepEqual(r.变, [], '源卡字段改写')
  assert.deepEqual(r.禁止, [], '导出含禁止字段')
}

async function main() {
  const evidence = join(根, '_diag/T148-导出合同', '往返-' + Date.now())
  mkdirSync(evidence, {recursive:true})
  const results = []
  for (const file of 夹具们) {
    const 名 = file.split(/[\\/]/).pop(), row = {file}
    results.push(row)
    try {
      const source = JSON.parse(readFileSync(file, 'utf8'))
      assert.ok([1,2].includes(source.version),'缺少或未知源卡版本')
      if(source.version===2)验独立开场(source)
      const first = await 往返一次(source)
      row.first = first.比对
      验保真(row.first)
      const second = await 往返一次(first.card)
      row.second = second.比对
      验保真(row.second)
      assert.deepEqual(row.second.多, [], 'v2 再导入导出不再新增字段')
      const missing = structuredClone(second.card)
      delete missing.character_openings
      assert.throws(()=>比较(first.card,missing),/缺 v2 独立开场白/)
      const invalid = structuredClone(second.card), opens = JSON.parse(invalid.character_openings)
      opens.openingMessages[0].variableVersionId = '__不存在的变量版本__'
      invalid.character_openings = JSON.stringify(opens)
      assert.throws(()=>比较(first.card,invalid),/开场白变量版本未绑定或不存在/)
      row.mutations = ['缺独立开场白','错误开场变量版本']
      if(Object.hasOwn(source.character,'某个新字段')){
        const altered = structuredClone(second.card)
        altered.character.某个新字段 = '被改写'
        assert.throws(()=>验保真(比较(first.card,altered)),/源卡字段改写/)
        row.mutations.push('改写真实未知字段')
      }
      console.log('  ✓ 往返保真 + 没有禁物（' + 名 + '）' + `，${row.first.版本.join('→')}、2→2，开场 ${row.first.开场.length} 条`)
    } catch(error) {
      row.error = String(error.stack || error)
      console.error('  ✗ ' + 名 + '：' + row.error)
    }
  }
  writeFileSync(join(evidence,'结果.json'),JSON.stringify(results,null,2)+'\n','utf8')
  console.log('证据：' + evidence)
  if(results.some(row=>row.error))process.exitCode=1
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main()
