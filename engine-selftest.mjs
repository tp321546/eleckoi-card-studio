#!/usr/bin/env node
/* ============================================================
   engine-selftest.mjs · 引擎必须是「纯」的
   ------------------------------------------------------------
   在**空的 vm 沙箱**里加载 engine.js —— 沙箱里没有任何浏览器全局。
   任何一个函数偷偷用了 CARD / STATE / OPENINGS / ELE_POSITIONS 之类的
   界面侧东西，这里立刻就会炸。

   加这条测试的原因：我连着两次在引擎里留下
   「typeof 某个浏览器全局 === ...」的检查，
   浏览器里看不出问题，在 Node（插件和导出）里却静默走错分支。
   ============================================================ */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import assert from 'node:assert/strict'

const HERE = dirname(fileURLToPath(import.meta.url))
const box = {}
vm.createContext(box)
vm.runInContext(readFileSync(join(HERE, 'prototype', 'engine.js'), 'utf8'), box, { filename: 'engine.js' })

const fails = []
function T(name, fn) { try { fn() } catch (e) { fails.push('  ✗ ' + name + '  →  ' + (e && e.message)) } }

/* 沙箱里到底有没有被污染 */
T('沙箱里没有界面全局', () => {
  for (const n of ['CARD', 'STATE', 'CTX', 'RUNTIME', 'STORE', 'OPENINGS', 'VARS', 'window', 'document']) {
    if (box[n] !== undefined) throw new Error('沙箱里居然有 ' + n)
  }
})

const E = { short: 'A1', id: 'a1', title: '星尘剑', board: 'entity', sub: 'item_key', importance: 7,
  visibility: 'public', status: null, aliases: ['星辰之刃'], digest: '一把剑', body: '剑身嵌星辰砂',
  flags: ['keyword', 'public'], ovr: {}, cond: { mode: 'none', keywords: [] },
  links: [], media: [], content: { mode: 'plain_text', role: 'standard' },
  scene_anchor: { locations: [], anchor: '' } }
const CTX = { turn: 5, storyTime: 5, scene: { location: '' }, inDegree: () => 0 }

T('normalizeFlags / positionOf / roleOf', () => {
  if (box.normalizeFlags(['keyword', 'public']).trigger !== 'keyword') throw new Error('flags 解析错')
  if (box.positionOf(E) !== 'insert_point_3') throw new Error('位置错')
  if (box.roleOf(E) !== 'user') throw new Error('角色错')
  if (box.eleTriggerOf('ondemand') !== 'agent_tool') throw new Error('触发映射错')
})

T('deriveParams / decayFactor', () => {
  const d = box.deriveParams(E, CTX)
  if (!d || !d.sub) throw new Error('没返回参数')
  const f = box.decayFactor(d, 3, 3)
  if (!(f > 0 && f <= 1)) throw new Error('衰减系数不合理：' + f)
})

T('simulateCore', () => {
  const rows = box.simulateCore([E], '我拔出星尘剑', 'narrator', CTX, {})
  if (rows.length !== 1) throw new Error('行数不对')
  if (rows[0].assigned === undefined) throw new Error('没定档')
})

T('projectLibraryCore（含开场白分支）', () => {
  const rows = box.simulateCore([E], '星尘剑', 'narrator', CTX, {})
  const lib = box.projectLibraryCore(rows, { openings: { defaultId: 'o1', items: [{ id: 'o1', title: '开场', content: '你好', vars: {} }] } })
  if (!lib.entries.length) throw new Error('没投影出东西')
  const op = lib.entries.filter(x => x.kind === 'opening')[0]
  if (!op) throw new Error('开场白条目没进去 —— 这就是那个 typeof 检查的坑')
  if (op.openingMessages.length !== 1) throw new Error('开场消息数不对')
})

T('projectEntryCore', () => {
  const p = box.projectEntryCore(E)
  /* 关键词触发 → 'agent_tool'：放进库，AI 用 eleckoi_grep_setting_files 自己搜。
     插件**改不动**运行时的设定库（ElecKoi 传的是 structuredClone），
     所以「插件每轮重算档位再注回去」这条路走不通。 */
  if (p.triggerMode !== 'agent_tool') throw new Error('关键词触发该投影成 agent_tool，实际 ' + p.triggerMode)
  if (p.position !== 'insert_point_3') throw new Error('位置错')
  if (!p.keywords.length) throw new Error('关键词没带上')
})

T('projectVariablesCore', () => {
  const pv = box.projectVariablesCore({
    name: '测试', schemaCode: '', objects: [], expanded: {},
    variables: [
      { id: 'v1', title: '血量', type: 'number', defaultValue: '100', readMode: 'required', writers: [], gates: [] },
      { id: 'v2', title: '名字', type: 'string', defaultValue: '凌霜', readMode: 'on_demand', writers: [], gates: [] }
    ]
  }, '某张卡')
  const init = JSON.parse(pv.initialStateJson)
  if (init['血量'] !== 100) throw new Error('数字没转：' + JSON.stringify(init))
  if (init['名字'] !== '凌霜') throw new Error('文字没转')
  if (pv.variables.length !== 2) throw new Error('变量数不对')
})

T('旧工程根变量与未填写的分组', () => {
  const source = { name: '旧工程', schemaCode: 'author-schema', variables: [{ title: '信任', type: 'number', defaultValue: '3' }] }
  const projected = box.projectVariablesCore(source, '测试')
  assert.equal(projected.name, source.name)
  assert.equal(projected.schemaCode, source.schemaCode)
  assert.deepEqual(JSON.parse(projected.initialStateJson), { 信任: 3 })
  assert.equal(projected.objects.length, 0)
  assert.equal(projected.variables[0].objectId, '')
  assert.equal(box.projectVariablesCore({ objects: [] }, '测试').variables.length, 0)
  assert.throws(() => box.projectVariablesCore({ variables: [], objects: {} }), /必须是数组/)
})

T('EJS 分析', () => {
  if (!box.ejsIsController('<% x %>')) throw new Error('EJS 判定错')
  const t = box.ejsLiteralTargets('getwi("苍城")')
  if (t[0] !== '苍城') throw new Error('getwi 没抠出来')
  /* ============================================================
     0.3.5 / DSH 0.2.2-rc.5：settingReferenceIndex 收录所有普通设定，
     getwi 按 title 或完整 path 读取，不再只认 ejs_reference。
     所以普通设定也必须算成一条有效引用，且不能报「不是引用设定」。
     ============================================================ */
  const 控制器 = { short: 'K1', title: '条', body: '<% getwi("星尘剑") %>', flags: [], links: [], content: { mode: 'ejs', role: 'standard' } }
  const a = box.analyzeCode([E, 控制器])
  if (!a.controllers.length) throw new Error('没识别出控制器')
  if (!a.byShort.A1.readBy.length) throw new Error('普通设定应能被 getwi 读到')
  if (a.issues.some((i) => i.msg.indexOf('不是引用设定') >= 0)) throw new Error('普通设定被误报成不能读')

  /* 旧卡里的 ejs_reference 仍可导入，也不该因此产生错误。 */
  const 引用 = Object.assign({}, E, { content: { mode: 'plain_text', role: 'ejs_reference' } })
  const b = box.analyzeCode([引用, 控制器])
  if (!b.byShort.A1.readBy.length) throw new Error('旧引用设定仍应可读')
  if (b.issues.some((i) => i.msg.indexOf('不是引用设定') >= 0)) throw new Error('旧引用设定被误报')
})

/* ============================================================
   性能：不许再有 O(n³)
   ------------------------------------------------------------
   用户：「大型卡（150 多条词条），导入后，切换不通标签页，会很卡，
          甚至卡死，想尽一切办法优化。」

   量出来设定库那一页 **50 秒**（153 条）。两处：
     · orderWithMMR 每挑一条就把整池重算一遍 —— O(n³)，
       153³ = 358 万次 similarity，每次又重建上千个 bigram。
     · analyzeLinks 在内层循环里重算 keywordsOf(b)，
       还把**整段正文** toLocaleLowerCase 了 11 万次。

   现在：233 条 3 秒内跑完。

   **这条测试是「护栏」不是「跑分」** —— 阈值放得很宽
   （慢机器、CI 上都不会误报），只拦住「又变回 n³」那种量级的事。
   350 条是故意的：真卡的 n³ 在这种规模上要几十秒。
   ============================================================ */
function 造条目(n, 正文字数) {
  var 出 = []
  for (var i = 0; i < n; i++) {
    出.push({
      short: 'S' + i, title: '设定' + i + '号', aliases: ['别名' + i, 'SET' + i],
      digest: '第 ' + (i % 25) + ' 类内容',
      body: '这一段提到了「设定' + ((i + 3) % n) + '号」和「别名' + ((i + 7) % n) + '」。' +
        '填充文字。'.repeat(40),
      body: '这一段提到了「设定' + ((i + 3) % n) + '号」。' + '填充文字。'.repeat(Math.round((正文字数 || 220) / 5)),
      links: [], media: [], content: { mode: 'plain_text', role: 'standard' },
      scene_anchor: { locations: [], carriers: [] }, cond: { mode: 'none', keywords: [] }, ovr: {}
    })
  }
  return 出
}

T('性能：互引扫描不许变回「每次现降大小写」的写法', function () {
  /* **自校准**：同一次运行里跟「朴素实现」比。
     不设毫秒阈值 —— 那种数在别人的机器上会误报，
     而且我按合成数据设阈值的时候就把标准设歪过一次（合成正文太短，
     真写法慢了 200 倍也一样跑得过去）。 */
  var 条目 = 造条目(160, 900)
  var t0 = Date.now()
  var 快 = box.analyzeLinks(条目)
  var 快ms = Math.max(1, Date.now() - t0)

  /* 朴素版：逐字照抄优化之前那份 */
  var t1 = Date.now()
  var out = {}, into = {}
  条目.forEach(function (e) { out[e.short] = []; into[e.short] = [] })
  条目.forEach(function (a) {
    var body = String(a.body || '')
    if (!body.trim()) return
    条目.forEach(function (b) {
      if (a.short === b.short) return
      var 词 = box.keywordsOf(b).map(function (k) { return k && k.word ? k.word : String(k || '') })
      var 中 = 词.filter(function (k) { return box.textHitsKeyword(body, k, true) })
      if (!中.length) return
      out[a.short].push({ short: b.short, title: b.title, 词: 中 })
      into[b.short].push({ short: a.short, title: a.title, 词: 中 })
    })
  })
  var 慢ms = Math.max(1, Date.now() - t1)

  /* 结果还得一样 */
  var a1 = JSON.stringify(快.out) + '|' + JSON.stringify(快.into)
  var a2 = JSON.stringify(out) + '|' + JSON.stringify(into)
  if (a1 !== a2) throw new Error('优化后扫出来的互引和朴素版对不上 —— 快不能换来不一样的结果')

  /* **必须明显更快。** 3 倍是很宽的下限：真回退了就是几十倍。 */
  if (快ms * 3 > 慢ms) {
    throw new Error('互引扫描没快多少：快版 ' + 快ms + 'ms，朴素版 ' + 慢ms + 'ms ——' +
      '（keywordsOf 或 toLocaleLowerCase 又被放回内层循环了？）')
  }
})

T('性能：MMR 的赋值结果和那一批被选中的，必须和朴素版逐字一样', function () {
  /* ============================================================
     这条原来是「整份排序逐字对账」。
     ------------------------------------------------------------
     用户：「有些卡会出现 2000 个条目……至少要能动。」

     2000 条时原来的 n² 是 **400 万次 similarity，实测 14 秒**。
     所以加了个剪枝：配额是 `quota_full 2 + digest 5 + index 30 = 37`，
     **挑够 37 条「档位不是 dormant」的之后，剩下的注定全是 dormant** ——
     它们之间的先后不影响赋值，就按卡里的原顺序接在后面。

     于是「整份排序」不再逐字一样了（尾部那 1900 多条）。
     **但真正要紧的两样必须一样：**
       · 谁拿到什么档（赋值结果）—— 语义的根
       · 配额那一段的顺序 —— 真正会被注入 AI 的就是这一段
     这两样逐字对账，改了剪枝判据就会红。
     （尾部顺序为什么不追了：那一段全是 dormant，
       而且实测「按原序」和「按 P 降序」离朴素版一样远 ——
       说明尾部顺序本质上是启发式噪声，追不回来。）
     ============================================================ */
  var 条目 = 造条目(110, 300)
  var mk = function () {
    return 条目.map(function (e, i) {
      return { e: e, P: 0.2 + (i % 17) * 0.05, tier: box.tierOf(0.2 + (i % 17) * 0.05), forced: (i % 11 === 0) ? 'full' : null }
    })
  }

  var t0 = Date.now()
  var 快排 = box.orderWithMMR(mk(), 0.7)
  var 快ms = Math.max(1, Date.now() - t0)

  /* 朴素版：老老实实三重循环（优化之前那份） */
  var rows = mk()
  var t1 = Date.now()
  var forced = rows.filter(function (r) { return !!r.forced })
  var pool = rows.filter(function (r) { return !r.forced })
  var out = forced.slice()
  while (pool.length) {
    var bi = 0, bv = -Infinity, bp = 0
    for (var i = 0; i < pool.length; i++) {
      var sim = 0
      for (var j = 0; j < out.length; j++) {
        var s = box.similarity(pool[i].e, out[j].e)
        if (s > sim) sim = s
      }
      var v = pool[i].P - 0.7 * sim
      if (v > bv) { bv = v; bi = i; bp = sim }
    }
    var picked = pool.splice(bi, 1)[0]
    picked.mmrPenalty = bp
    picked.mmrScore = bv
    out.push(picked)
  }
  var 慢ms = Math.max(1, Date.now() - t1)

  if (快排.length !== out.length) throw new Error('排完条数对不上：' + 快排.length + ' vs ' + out.length)

  /* ---- ① 逐条跑真实那段赋值（级联降档），比语义结果 ---- */
  var 赋值 = function (x) {
    var quota = { full: box.CONFIG.quota_full, digest: box.CONFIG.quota_digest, index: box.CONFIG.quota_index }
    var used = { full: 0, digest: 0, index: 0 }
    var r = {}
    x.forEach(function (row) {
      var want = row.forced || box.tierOf(row.P).id
      if (want === 'dormant') { r[row.e.short] = 'dormant'; return }
      var isStub = (row.e.flags || []).indexOf('stub') >= 0
      if (want === 'full' && isStub) want = 'digest'
      if (want === 'full' && used.full >= quota.full) want = 'digest'
      if (want === 'digest' && used.digest >= quota.digest) want = 'index'
      if (want === 'index' && used.index >= quota.index) want = 'dormant'
      used[want] = (used[want] || 0) + 1
      r[row.e.short] = want
    })
    return r
  }
  var 甲 = 赋值(快排), 乙 = 赋值(out)
  var 不同 = Object.keys(乙).filter(function (k) { return 甲[k] !== 乙[k] })
  if (不同.length) {
    throw new Error('有 ' + 不同.length + ' 条的档位和朴素版不一样，第一条：' + 不同[0] +
      ' 快版=' + 甲[不同[0]] + ' 朴素版=' + 乙[不同[0]] +
      ' —— 剪枝的前提是「挑够配额之后剩下的注定 dormant」，判据错了就会这样')
  }

  /* ---- ② 配额那一段的顺序逐字对账（这一段是真的会被注入的） ---- */
  var 要挑够 = box.CONFIG.quota_full + box.CONFIG.quota_digest + box.CONFIG.quota_index
  var 计 = 0, 截 = out.length
  for (var m2 = 0; m2 < out.length; m2++) {
    if (out[m2].forced || box.tierOf(out[m2].P).id !== 'dormant') { 计++; if (计 >= 要挑够) { 截 = m2 + 1; break } }
  }
  var a1 = 快排.slice(0, 截).map(function (r) { return r.e.short + ':' + r.mmrPenalty + ':' + r.mmrScore }).join(',')
  var a2 = out.slice(0, 截).map(function (r) { return r.e.short + ':' + r.mmrPenalty + ':' + r.mmrScore }).join(',')
  if (a1 !== a2) {
    var p = a1.split(','), q = a2.split(',')
    var 哪 = ''
    for (var k = 0; k < Math.max(p.length, q.length); k++) {
      if (p[k] !== q[k]) { 哪 = '第 ' + k + ' 个：' + p[k] + ' vs ' + q[k]; break }
    }
    throw new Error('配额那一段的顺序/罚分和朴素版对不上（' + 哪 + '）—— 快不能换来不一样的结果')
  }

  if (快ms * 3 > 慢ms) {
    throw new Error('MMR 没快多少：快版 ' + 快ms + 'ms，朴素版 ' + 慢ms + 'ms ——' +
      '（「每挑一条就把整池重算一遍」那个 O(n³) 又回来了？）')
  }
})


/* ============================================================
   **收尾必须放在最后。**
   ------------------------------------------------------------
   原来这段在文件中间（EJS 那条测试之后）。我往末尾加了三条性能测试，
   于是：**它们跑了，但没人检查结果** ——
   `fails` 早就打印完了，后面再 push 也没人看，
   最后那行「引擎是纯的」还照打不误。

   现象：故意把 O(n³) 改回去，测试照样全绿。
   （我把两处优化分别改坏验了一次，两次都没报 —— 才找到这里。）
   ============================================================ */
if (fails.length) { console.log(fails.join('\n')); process.exitCode = 1   /* 让进程自己退 —— process.exit 会撞 libuv 断言 */ }
if (!fails.length) console.log('引擎是纯的 —— 空沙箱里跑完 normalize/simulate/project/变量/EJS 全部分支')

