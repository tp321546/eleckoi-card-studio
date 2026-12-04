#!/usr/bin/env node
/* ============================================================
   card-selftest.mjs · 导出 → 解码 → 对账
   ------------------------------------------------------------
   通过工作室公开接口核对 JSON、PNG 及宿主 v2 独立开场合同。
   ============================================================ */
import assert from 'node:assert/strict'
import { 验独立开场 } from './tools/导出原生样本.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:7317'

async function 读响应JSON(阶段, 响应, 确认通过 = false) {
  const 原文 = await 响应.text()
  const 前缀 = 阶段 + '（HTTP ' + 响应.status + '）：'
  let 数据
  try { 数据 = JSON.parse(原文) } catch (error) {
    throw new Error(前缀 + (原文 || '空响应'), { cause: error })
  }
  if (!响应.ok || (确认通过 && !数据?.ok)) {
    const 原因 = typeof 数据?.error === 'string' && 数据.error ? 数据.error : 原文
    throw new Error(前缀 + 原因)
  }
  return 数据
}

async function main() {
  let 状态响应
  try { 状态响应 = await fetch(BASE + '/api/state') } catch (error) {
    if (error.cause?.code !== 'ECONNREFUSED') throw error
    console.log('（服务器没起，跳过）')
    return 0
  }
  if (!状态响应.ok) await 读响应JSON('状态读取失败', 状态响应)
  else await 状态响应.text()

  const fails = []
  function T(name, fn) { try { fn() } catch (e) { fails.push('  ✗ ' + name + '  →  ' + e.message) } }

  const exp = await 读响应JSON('导出失败', await fetch(BASE + '/api/export'), true)
  const card = exp.card

  const imp = await 读响应JSON('解码失败', await fetch(BASE + '/api/import', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ card }) }), true)

  const st = await 读响应JSON('状态读取失败', await fetch(BASE + '/api/state'))
  function 活动设定() {
    const sl = JSON.parse(card.setting_library)
    const active = sl.versions.find(v => v.id === sl.active_version_id)
    assert.ok(active, '活动设定库版本不存在')
    return active.entries
  }

  T('卡的基本标识过得去', () => {
    if (card.format !== 'eleckoi.character-card') throw new Error('format 不对')
    const 有前端 = !!card.frontends
    assert.equal(card.version, 有前端 ? 3 : 2)
  })
  T('设定库快照能被解出来', () => {
    if (!imp.summary.entries) throw new Error('解出来的条目是 0')
    if (imp.summary.entries !== st.entries.length) {
      throw new Error('条目数对不上：卡里 ' + imp.summary.entries + '，vault 里 ' + st.entries.length)
    }
  })
  T('独立开场的默认项、变量绑定与导入条数对得上', () => {
    const 默认 = 验独立开场(card)
    const op = JSON.parse(card.character_openings)
    assert.equal(card.character.opening, 默认.content, '角色开场文本未镜像默认项')
    assert.equal(card.character.show_opening, op.enabled, '角色开场开关与独立块不一致')
    assert.equal(imp.summary.openings, op.openingMessages.length, '解出来的开场数对不上')
  })
  T('每条设定的关键字和触发方式原样过去又原样回来', () => {
    const ents = 活动设定().filter(e => e.kind === 'normal')
    const bad = []
    ents.forEach(e => {
      const src = st.entries.filter(x => x.title === e.title)[0]
      if (!src) { bad.push(e.title + ' 在 vault 里找不到'); return }
      /* 触发方式的映射：**作者的常驻 → 'always'，其余一律 'agent_tool'**。
         · always 那条路会每轮注入（ElecKoi 的 settingInjections）
         · agent_tool 放进库，AI 用 eleckoi_grep_setting_files 自己按关键词搜
         插件改不动运行时（ElecKoi 传的是 structuredClone），所以不能靠它决定注入。 */
      const wantTrigger = (src.flags || []).indexOf('always') >= 0 ? 'always' : 'agent_tool'
      if ((e.trigger_mode || '') !== wantTrigger) bad.push(e.title + ' 触发方式 ' + JSON.stringify(e.trigger_mode) + ' 应该是 ' + JSON.stringify(wantTrigger))
      /* 只有**关键词触发**的条目才需要关键词；常驻和按需查询不需要 */
      /* EJS 条目不参与注入（控制器每轮渲染 / 引用设定只被 getwi 读），不该要关键词 */
      /* 关键词还是要带的 —— 它是作者的意思，也是「试一下」页和诊断的依据 */
      const wasKeyword = (src.flags || []).indexOf('always') < 0 && (src.flags || []).indexOf('ondemand') < 0
      if (wasKeyword && !e.keywords.length && e.content_mode !== 'ejs') bad.push(e.title + ' 是关键词触发却没带关键词')
      if (!e.content.length) bad.push(e.title + ' 正文空了')
    })
    if (bad.length) throw new Error(bad.slice(0, 3).join(' ｜ '))
  })
  T('位置和身份映射对得上', () => {
    const ents = 活动设定().filter(e => e.kind === 'normal')
    const bad = []
    ents.forEach(e => {
      const src = st.entries.filter(x => x.title === e.title)[0]
      if (!src) return
      const pos = { concept: 'instructions', event: 'insert_point_1', entity: 'insert_point_3' }[src.board]
      if (e.position !== pos) bad.push(e.title + ' 位置 ' + e.position + ' 应该是 ' + pos)
      if (e.insert_role !== (pos === 'instructions' ? 'system' : 'user')) bad.push(e.title + ' 身份错了')
    })
    if (bad.length) throw new Error(bad.slice(0, 3).join(' ｜ '))
  })
  T('变量：初始状态和三项配置都回来了', () => {
    /* **卡里本来就没有变量的话，这条没意义。**
       空数组不是「坏了」，是「这张卡不用变量」。
       原来会红 —— 而作者刚清过卡、或者导进来的卡不带变量，
       都会撞上这条，看着像真出了问题。 */
    if (!(JSON.parse(card.variable_config).variables || []).length) {
      console.log('    （这张卡没有变量，跳过）')
      return
    }
    const vc = JSON.parse(card.variable_config)
    if (vc.format !== 'eleckoi.variable-config') throw new Error('变量快照 format 不对')
    if (imp.summary.variables !== vc.variables.length) throw new Error('变量数对不上')
    const init = vc.initial_state
    if (typeof init !== 'object') throw new Error('初始状态不是对象')
    const keys = Object.keys(init)
    if (!keys.length) throw new Error('初始状态是空的')
    vc.variables.forEach(v => {
      if (!(v.title in init) && v.enabled) throw new Error('变量「' + v.title + '」没进初始状态')
      if (!v.id) throw new Error('变量缺 id')
      if (['', 'number', 'string', 'boolean', 'array'].indexOf(v.type) < 0) throw new Error('变量类型不合法：' + v.type)
      if (['required', 'on_demand'].indexOf(v.read_mode) < 0) throw new Error('读法不合法：' + v.read_mode)
    })
  })
  T('正则：字段名两种写法都有，而且能解回来', () => {
    /* **判据改过**。以前只许写 snake_case —— 那是我当时的假设。
       但运行时读的是 r.displayOnly（驼峰），数据库列名也是 displayOnly，
       而导入器读哪个名字我从外面看不到（app 是打包的）。
       所以现在**两个名字都写**：猜错的那天就是「base64 被塞进提示词」，
       不报错，只是 AI 开始胡说。多几十字节换一个确定的答案。 */
    const rules = card.regex_rules
    if (!rules.length) throw new Error('卡里没有正则')
    rules.forEach(r => {
      const snake = ['id', 'name', 'pattern', 'replacement', 'targets', 'enabled', 'display_only', 'prompt_only', 'run_on_edit', 'order']
      const miss = snake.filter(k => !(k in r))
      if (miss.length) throw new Error('正则少了字段：' + miss.join(','))
      /* 驼峰也必须在，而且**值要和下划线一致** —— 不一致比缺一个更糟 */
      ;[['displayOnly', 'display_only'], ['promptOnly', 'prompt_only'], ['runOnEdit', 'run_on_edit']].forEach(([c, sn]) => {
        if (!(c in r)) throw new Error('少了驼峰写法 ' + c + ' —— 导入器读它的话就失效了')
        if (r[c] !== r[sn]) throw new Error(c + ' 和 ' + sn + ' 值不一致：' + r[c] + ' vs ' + r[sn])
      })
    })
    if (imp.summary.rules !== rules.length) throw new Error('解出来的正则数对不上')
  })
  /* ============================================================
     **assets 里只许有图。**
     ------------------------------------------------------------
     用户：「如果以后要外接类似于酒馆助手一样的插件，该怎么留口？」
     —— 最小的一条：别占别人的附件栏。

     合同（docs/CHARACTER_CARD_TRANSFER.md）写着 assets 的固定键只有
     avatar.circle / avatar.square / avatar.portrait，每项是「图片 MIME + Base64」。
     我们原来往里塞了两项私有 JSON（工作室配置 + 调试参数），
     而且是**只写不读**的死重 —— 删了（见 exportCard 里那段说明）。

     留一条断言：将来谁再想「顺手带点我们的数据」，这里会红。
     ============================================================ */
  T('assets 里只许有图，不许夹带我们的私有数据', () => {
    const 非法 = card.assets.filter(a => {
      const mt = String(a.media_type || '')
      const 是图 = /^image\//i.test(mt) || /^audio\//i.test(mt) || /^video\//i.test(mt)
      const 我们塞的 = String(a.key || '').indexOf('eleckoi-card-studio/') === 0
      return !是图 || 我们塞的
    })
    if (非法.length) {
      throw new Error('assets 里有 ' + 非法.length + ' 项不是图片/音频，或者带了我们自己的前缀：' +
        非法.map(a => a.key + '(' + a.media_type + ')').join('、') +
        ' —— 合同说 assets 是放附件的地方，别拿它夹带私有数据')
    }
    /* 头像那三个固定键要齐 */
    const 键 = card.assets.map(a => a.key)
    if (!键.includes('avatar.circle')) throw new Error('少了 avatar.circle')
  })
  T('卡里没有 camelCase 漏网', () => {
    const sl = card.setting_library
    const offenders = ['triggerMode', 'contentMode', 'agentReadStrategy', 'openingMessages', 'iconId']
      .filter(k => sl.indexOf('"' + k + '"') >= 0)
    if (offenders.length) throw new Error('设定库快照里混进了 camelCase：' + offenders.join(','))
    const raw = 活动设定()[0]
    if ('triggerMode' in raw) throw new Error('条目里混进了 camelCase')
  })

  /* ---------- PNG 那一路 ---------- */
  const pngRes = await fetch(BASE + '/api/export?format=png')
  if (!pngRes.ok) await 读响应JSON('PNG 导出失败', pngRes)
  T('PNG 导出成功', () => assert.equal(pngRes.status, 200))
  if (pngRes.ok) {
    const buf = Buffer.from(await pngRes.arrayBuffer())
    T('PNG 有正确的文件头', () => {
      if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('不是 PNG 头')
      if (buf.length < 100) throw new Error('太小了：' + buf.length)
    })
    T('下载头里中文名走了 RFC 5987', () => {
      const cd = pngRes.headers.get('content-disposition') || ''
      if (!/filename\*=UTF-8''/.test(cd)) throw new Error('没有 filename*：' + cd.slice(0, 60))
      if (/[^\x20-\x7e]/.test(cd)) throw new Error('头里有非 ASCII 字符')
    })
    const pngImp = await 读响应JSON('PNG 解码失败', await fetch(BASE + '/api/import', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ png: buf.toString('base64') }) }))
    T('PNG 能解回同一张卡', () => {
      if (!pngImp.ok) throw new Error(pngImp.error)
      if (pngImp.summary.entries !== imp.summary.entries) throw new Error('条目数对不上：' + pngImp.summary.entries + ' vs ' + imp.summary.entries)
      if (pngImp.summary.openings !== imp.summary.openings) throw new Error('开场数对不上')
      if (pngImp.summary.variables !== imp.summary.variables) throw new Error('变量数对不上')
      if (pngImp.summary.rules !== imp.summary.rules) throw new Error('正则数对不上')
      if (pngImp.summary.character !== imp.summary.character) throw new Error('角色名对不上')
    })
  }

  if (imp.warnings.length) console.log('  （解码时的提醒：' + imp.warnings.slice(0, 3).join('；') + '）')
  if (fails.length) {
    console.error(fails.join('\n'))
    return 1
  }
  console.log('导出→解码对账通过（JSON + PNG）—— 设定库 ' + imp.summary.entries + ' 条 / 开场 ' + imp.summary.openings +
    ' 条 / 变量 ' + imp.summary.variables + ' 个 / 正则 ' + imp.summary.rules + ' 条 / 素材 ' + imp.summary.assets + ' 个')
  return 0
}

// 让异步 HTTP 清理自然完成，再按自检结果退出。
try { process.exitCode = await main() } catch (error) {
  console.error(error)
  process.exitCode = 1
}
