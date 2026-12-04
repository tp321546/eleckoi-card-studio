#!/usr/bin/env node
/* ============================================================
   api-selftest.mjs · 打一遍 HTTP 接口
   服务器没起就跳过（不算失败）。
   ============================================================ */
/* 这个文件里好几处要用 fs/path —— 顶部统一 import 一次。
   **别在 try 里 import**：那样出错时 fs0 是 undefined，
   收尾就静默跳过了（真发生过：回收站那段曾经这么写过）。 */
import fs0 from 'node:fs'
import p0 from 'node:path'
import { 验皮肤HTTP, 验现有皮肤表 } from './_devcheck/helpers/皮肤HTTP行为.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:7317'

/* ============================================================
   **探活要排在最前面。**
   ------------------------------------------------------------
   这里原来把 PROBE（挑一条真条目给下面用）写在探活之前 ——
   于是「服务器没起就跳过」根本跳不过去：PROBE 先 fetch，直接 ECONNREFUSED。
   （文件开头那句注释一直是这么写的，但没做到。）
   ============================================================ */
let up = false
let target
try {
  const response = await fetch(BASE + '/api/state')
  up = response.ok
  if (up) target = await response.json()
} catch {}
if (!up) {
  console.log('（服务器没起，跳过）')
  /* 设 exitCode，不要 process.exit() —— 见文件末尾那段说明 */
  process.exitCode = 0
} else {
  const testProject = process.env.CHECK_PROJECT || '.自检样本'
  const expected = p0.resolve(process.cwd(), 'projects', testProject)
  const local = file => {
    try { return fs0.realpathSync(file) } catch { return '' }
  }
  const realProject = local(expected)
  const realParent = local(p0.resolve(process.cwd(), 'projects'))
  if (target?.ok !== true || !testProject.startsWith('.') ||
      p0.dirname(expected) !== p0.resolve(process.cwd(), 'projects') ||
      !realProject || p0.dirname(realProject) !== realParent ||
      realProject !== local(target.project)) {
    throw new Error('HTTP 自检需要本工作区的隔离样本工程，已在任何写入前停止')
  }
/* 别写死条目号 —— 换个工程跑就全废了（这次就是这么炸的）。
   统一挑一条**真实存在**的，给下面几条测试用。 */
  const PROBE = (target.entries.find(e => e.board === 'concept' && e.sub === 'code') || target.entries[0]).short

  const fails = []
  async function T(name, fn) { try { await fn() } catch (e) { fails.push('  ✗ ' + name + '  →  ' + e.message) } }

  async function 保存自导入状态() {
    const state = await (await fetch(BASE + '/api/state')).json()
    const root = fs0.realpathSync(p0.join(process.cwd(), 'projects'))
    const vault = fs0.realpathSync(state.vault)
    if (p0.basename(vault) !== 'vault' || p0.dirname(p0.dirname(vault)) !== root) {
      throw new Error('自导入只能恢复当前工作区的工程 vault')
    }
    const 来源 = ['来源卡.json', '来源卡.meta.json'].map(name => {
      const file = p0.join(vault, name)
      if (!fs0.existsSync(file)) return { file, bytes: null }
      if (!fs0.lstatSync(file).isFile()) throw new Error('来源快照不是普通文件：' + name)
      return { file, bytes: fs0.readFileSync(file) }
    })
    const 原开场 = await (await fetch(BASE + '/api/openings')).json()
    const 原正则 = await (await fetch(BASE + '/api/regex')).json()
    if (!原开场.ok || !原正则.ok) throw new Error('自导入前读取开场或正则失败')
    return async () => {
      const 当前 = await (await fetch(BASE + '/api/state')).json()
      if (fs0.realpathSync(当前.vault) !== vault) throw new Error('自导入恢复前工程已切换')
      try { await 扫掉导入残留() } finally {
        for (const {file, bytes} of 来源) {
          if (bytes === null) fs0.rmSync(file, { force: true })
          else fs0.writeFileSync(file, bytes)
        }
        for (const [route, body] of [
          ['/api/openings', { openings: 原开场.openings || { defaultId: '', items: [] } }],
          ['/api/regex', { rules: 原正则.rules || [], force: true }]
        ]) {
          const r = await fetch(BASE + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
          if (!r.ok) throw new Error('自导入恢复 ' + route + ' 失败：' + (await r.text()).slice(0, 300))
        }
      }
    }
  }


  /* ============================================================
     **请求体不能被切坏。**
     ------------------------------------------------------------
     老写法 `let buf=''; req.on('data', c => buf += c)` 会对**每一个数据块**
     单独 toString()。一个中文字 3 字节，切在中间时前后两半各自解成 U+FFFD（「�」），
     于是正文**悄悄长字**，还不报错。

     实测：导入一张带 base64 素材的卡，第一轮就把「说伞是捡的」变成「说伞是捡��」。
     小请求通常只有一块，所以平时看不出来 —— 只有大请求才炸。

     这里发一个**大**请求（正文里塞满中文，够跨块），要求一字不改地回来。
   ============================================================ */
  await T('大请求里的中文不许被切成「�」', async () => {
    const 段 = '灯塔上的灯油还剩三成，风从北边来，浪打在礁石上。'
    const 长 = 段.repeat(3000)   /* 约 7.2 万字节 —— 必然跨块 */
    const r = await fetch(BASE + '/api/echo', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 文: 长 })
    })
    if (r.status === 404) return   /* 老服务没有这个接口，跳过 */
    const j = await r.json()
    if (j.文 !== 长) {
      const m = j.文 || ''
      let k = 0; while (k < Math.min(m.length, 长.length) && m[k] === 长[k]) k++
      throw new Error('发出去 ' + 长.length + ' 字，回来 ' + m.length +
        ' 字，第 ' + k + ' 字起对不上：收到 ' + JSON.stringify(m.slice(k, k + 12)))
    }
    if (m2(j.文).indexOf('\uFFFD') >= 0) throw new Error('收到了替换字符 U+FFFD —— 就是被切坏了')
  })
  function m2(x) { return String(x) }

  /* ============================================================
     **酒馆卡的六大字段一条都不能丢。**
     ------------------------------------------------------------
     以前只导 description，其余（性格 / 场景 / 对话示例 / 系统提示 / 后置指令）
     **全丢，而且一声不响** —— 拆卡的人以为搬完了，实际丢了一半。
     mes_example 尤其要命：它教 AI 这个角色怎么说话。
   ============================================================ */

  /* ============================================================
     **皮肤：图片存磁盘，能填进内置的槽。**
     ------------------------------------------------------------
     用户：「作者在外观处上传图片能保存起来，用于皮肤，
           制卡的默认皮肤为这 4 个」

     存 localStorage 三个毛病：按端口隔离（换个端口就没了）、
     清缓存就没、配额 5MB 一张图就可能塞满。所以图片本体进磁盘。

     **测完自己收尾** —— 只碰 skins/ 目录，不碰任何卡。
   ============================================================ */
  /* ============================================================
     **AI 那半边。**
     ------------------------------------------------------------
     用户：「能否做一个 ai 接口……点一下自动接入已经在 dsh 接好的 api」

     这里只测**不花钱**的部分（状态、规则整理、参数校验）。
     真去调模型的那两条不进测试 —— 一次几万 token，而且结果每次都不一样。
     ============================================================ */

  await T('一键整理：给建议、带理由、不写盘', async () => {
    const 前 = await (await fetch(BASE + '/api/state')).json()
    const r = await fetch(BASE + '/api/tidy', { method: 'POST' })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const d = await r.json()
    if (!d.ok) throw new Error(d.error)
    if (!Array.isArray(d.建议)) throw new Error('没回建议数组')
    if (d.看了 !== 前.entries.length) {
      throw new Error('说看了 ' + d.看了 + ' 条，实际有 ' + 前.entries.length + ' 条')
    }
    /* 每条建议都得说清楚凭什么 —— 界面上那句「为什么」全靠它 */
    const 没理由 = d.建议.filter((x) => !String(x.为什么 || '').trim())
    if (没理由.length) {
      throw new Error(没理由.length + ' 条建议没给理由 —— 作者没法判断该不该信它，比如「' +
        没理由[0].title + '」')
    }
    /* 板块和子板块必须是真的 */
    const 合法 = { entity: 1, event: 1, concept: 1 }
    const 坏 = d.建议.filter((x) => !合法[x.板])
    if (坏.length) throw new Error('建议里有不存在的板块：' + JSON.stringify(坏[0]))
    /* **一条都不许写盘** */
    const 后 = await (await fetch(BASE + '/api/state')).json()
    const 变 = 前.entries.filter((e, k) => 后.entries[k] && (后.entries[k].board !== e.board || 后.entries[k].sub !== e.sub))
    if (变.length) throw new Error('说好只看不写，结果动了 ' + 变.length + ' 条')
  })

  await T('列工程：每个都要有名字、条数、在不在跑', async () => {
    const r = await fetch(BASE + '/api/projects')
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const d = await r.json()
    if (!d.ok) throw new Error('接口不 ok')
    if (!Array.isArray(d.工程)) throw new Error('没回工程数组')
    const st0 = await (await fetch(BASE + '/api/state')).json()
    const 当前工程 = fs0.realpathSync(st0.project)
    const 工程根 = fs0.realpathSync(p0.join(process.cwd(), 'projects'))
    if (p0.dirname(当前工程) !== 工程根) throw new Error('接口未连接到本工作区的工程')
    const 现在名 = p0.basename(当前工程)
    if (!d.工程.length && !现在名.startsWith('.')) throw new Error('可见的当前工程没有被列出')
    const 现在 = d.工程.filter((p) => p.是现在这个)
    /* ============================================================
       **跑到隐藏样本上时，「现在这个」不在列表里 —— 那是对的。**
       ------------------------------------------------------------
       那套检查的被试卡是 `projects/.自检样本`（点开头），
       而 `列工程()` 特意不收点开头的（作者不该看见它）。
       所以那种情况下列表里**一个**「是现在这个」都没有，
       原来这条断言硬要「恰好 1 个」，会误报。

       现在：最多一个；而且**只有当当前工程确实在列表里时**才要求有一个。
       ============================================================ */
    const 当前在列表里 = d.工程.some((p) => p.名字 === 现在名)
    if (现在名.startsWith('.') === 当前在列表里) throw new Error('工程列表不符合当前工程的可见性')
    if (现在.length > 1) throw new Error('「是现在这个」不该超过一个，实际 ' + 现在.length + ' 个')
    if (当前在列表里 && 现在.length !== 1) {
      throw new Error('当前工程在列表里，却没有一个标着「是现在这个」')
    }
    if (现在.length && !当前在列表里) {
      throw new Error('标了「是现在这个」的工程不在列表里，而且不是当前那个：' + 现在[0].名字)
    }
    /* 端口报的必须是**真的**（不是 PORT 那个「打算用哪个」）。
       实测错过一次：起在 7318，却报 7317 —— 因为换端口时没同步。 */
    const st = await (await fetch(BASE + '/api/state')).json()
    if (!d.端口) throw new Error('没报端口')
    if (现在.length && String(st.project || '').indexOf(String(现在[0].名字)) < 0) {
      throw new Error('报的「现在这个」和 /api/state 对不上：' + 现在[0].名字)
    }
  })

  await T('开工程：名字不合法要挡住、不存在要 404、现在这个不重起', async () => {
    /* 用户：「这个怎么换端口，是否要做个网页版的一键切换？」
       —— 下面这几条就是这个按钮背后的规矩。 *
          **别让它顺手起一个新进程**（测试里不该留后台服务）。
          所以只测「不该起的那些」，不测真的起。 */
    const 发 = async (名) => {
      const r = await fetch(BASE + '/api/open-project', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 名 }) })
      return { 码: r.status, 果: await r.json() }
    }
    const 坏 = await 发('../tidewatch')
    if (坏.码 !== 400) throw new Error('路径穿越没被挡住（HTTP ' + 坏.码 + '）')
    const 斜 = await 发('a/b')
    if (斜.码 !== 400) throw new Error('带斜杠的名字没被挡住')
    const 没 = await 发('__一定没有这个工程__')
    if (没.码 !== 404) throw new Error('不存在的工程该回 404，实际 ' + 没.码)
    /* 现在这个：回一句「已经在跑」，**不许起第二个** */
    const 现在 = await fetch(BASE + '/api/state').then((r) => r.json())
    const 名 = String(现在.project || '').split(/[\\/]/).pop()
    const 本 = await 发(名)
    if (!本.果.ok) throw new Error('点自己反而不行：' + JSON.stringify(本.果))
    if (!本.果.已经在跑) throw new Error('点自己应该回「已经在跑」，别又起一个')
    if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(String(本.果.地址))) {
      throw new Error('回的地址不像个工作台地址：' + 本.果.地址 +
        '（原来这里是 `url`，被处理函数里的 `const url = new URL(req.url…)` 遮蔽过，' +
        '结果浏览器被开到 /api/open-project 上去了）')
    }
  })

  await T('读工作数据前要先说清「这是哪张卡的包」', async () => {
    /* ============================================================
       实测过：把「宝可梦」的工程数据倒在「潮汐灯塔」上 ——
       两个确认框里只有条数和卡名，**看不出那是另一张卡的东西**，
       内容看着还挺正常，一声不响就换掉了。

       包里的「工程」字段一直都有、服务端也一直回给界面，
       只是界面上从来没显示过。
       ============================================================ */
    const 包 = await (await fetch(BASE + '/api/bundle')).arrayBuffer()
    const zip = Buffer.from(包).toString('base64')
    const r = await fetch(BASE + '/api/bundle', { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ zip: zip, 方式: '预演' }) })
    const d = await r.json()
    if (!d.ok) throw new Error('预演失败：' + d.error)
    if (!d.预演) throw new Error('没走预演那条路 —— 会真写一次去探路')
    /* ① 包里是哪来的 */
    if (!d.工程) throw new Error('没报包里是哪个工程导出的')
    /* ② **现在开的是哪个** —— 这条是这次补的，缺了就没法提示「不是同一张卡」 */
    if (!d.当前工程) {
      throw new Error('没报「当前工程」—— 界面就说不清「这个包不是你现在开的那张卡」')
    }
    if (d.当前设定 === undefined) {
      throw new Error('没报当前有多少条设定 —— 覆盖前作者不知道会没掉什么')
    }
    /* ③ **预演一个字都不许写** */
    const 后 = await (await fetch(BASE + '/api/state')).json()
    if (后.entries.length !== d.当前设定) {
      throw new Error('预演说有 ' + d.当前设定 + ' 条，实际 ' + 后.entries.length + ' 条 —— 预演动了东西？')
    }
  })

  /* ============================================================
     **只导一块：设定库（含变量/EJS）/ 正则。**
     ------------------------------------------------------------
     用户：「加一个导出设定库+变量+ejs的功能。再加一个导出正则的功能。」

     和工作数据包的区别：那个是整个工程（连素材、制作记录一起），
     想单独把正则给群里的人试试的时候它太大了。
     ============================================================ */
  await T('只导一块：设定库 / 正则', async () => {
    for (const 哪 of ['settings', 'regex']) {
      const r = await fetch(BASE + '/api/export-part?part=' + 哪)
      if (!r.ok) throw new Error(哪 + ' 没导出来：' + r.status + ' ' + (await r.text()).slice(0, 120))
      const ct = String(r.headers.get('content-type') || '')
      if (ct.indexOf('zip') < 0) throw new Error(哪 + ' 不是 zip（' + ct + '）')
      /* **文件名要说清是哪张卡的哪一块** —— 下载下来一堆同名 zip 没法认 */
      const cd = String(r.headers.get('content-disposition') || '')
      if (cd.indexOf('attachment') < 0) throw new Error(哪 + ' 没有 attachment —— 浏览器会当页面打开')
      if (cd.indexOf('UTF-8') < 0) throw new Error(哪 + ' 文件名没有 UTF-8 标记 —— 中文名会乱码')
      const b = Buffer.from(await r.arrayBuffer())
      if (b.length < 200) throw new Error(哪 + ' 的包太小了（' + b.length + ' 字节）—— 大概是空的')
      /* zip 头（PK\x03\x04）—— 不是 zip 的话后面全白说 */
      if (!(b[0] === 0x50 && b[1] === 0x4b)) throw new Error(哪 + ' 不是 zip（头两个字节 ' + b[0] + ',' + b[1] + '）')
      /* ============================================================
         **拿 UTF-8 解全包来查文件名 —— 别用 latin1。**
         ------------------------------------------------------------
         第一版写的 `b.toString('latin1')`，结果中文文件名一个都查不到，
         红成「包里没有清单.json」。

         原因：`打一个包` 那一步把文件名按 **UTF-8** 编进去的
         （zip 头里那个 0x0800 标记就是干这个的），
         拿 latin1 解出来是乱码。

         （服务端那个包是**只存不压**的 —— 所以整包的字节里
           连着躺着文件名的原文，直接 utf8 解全包就能查到。）
         ============================================================ */
      const 文 = b.toString('utf8')
      /* 包里必须有清单 —— 收到的人得能自己看明白这是什么 */
      if (文.indexOf('清单.json') < 0) throw new Error(哪 + ' 包里没有清单.json —— 收到的人只能靠猜')
      if (哪 === 'settings') {
        if (文.indexOf('变量.json') < 0) throw new Error('设定库包里没有变量.json')
        if (文.indexOf('设定/') < 0) throw new Error('设定库包里没有「设定/」这一层')
      } else {
        if (文.indexOf('正则.json') < 0) throw new Error('正则包里没有正则.json')
      }
    }
    /* 不认的 part 要明确报错，不能发个空包 */
    const 坏 = await fetch(BASE + '/api/export-part?part=blah')
    if (坏.ok) throw new Error('part 写错了却给了 200 —— 会发出去一个空包')
    if (坏.status !== 400) throw new Error('part 写错了该 400，实际 ' + 坏.status)
  })

  await T('只导一块：清单里写清了是什么、有多少', async () => {
    /* 解 zip 太麻烦（服务端那个包是只存不压的）—— 直接在字节里找清单那段 JSON。
       **只存不压**，所以清单的原文连着躺在包里，能这么查。 */
    const b = Buffer.from(await (await fetch(BASE + '/api/export-part?part=settings')).arrayBuffer())
    const 文 = b.toString('utf8')
    if (文.indexOf('eleckoi.card-part') < 0) throw new Error('清单里没有 format 标记 —— 收到的人认不出这是什么')
    if (文.indexOf('"part": "settings"') < 0) throw new Error('清单里没写是哪一块')
    if (文.indexOf('导出于') < 0) throw new Error('清单里没写导出时间')
    if (文.indexOf('统计') < 0) throw new Error('清单里没有统计 —— 作者不知道带上了多少')
    /* **EJS 的条数要单独报** —— 用户点名要「设定库+变量+ejs」 */
    if (文.indexOf('其中EJS') < 0) throw new Error('统计里没单列 EJS —— 用户就是要确认这个带没带上')
  })

  await T('AI 状态：绝不下发 key', async () => {
    const r = await fetch(BASE + '/api/ai/status')
    const 文 = await r.text()
    const d = JSON.parse(文)
    if (!d.ok) throw new Error('接口不 ok')
    /* ---------------- **这条是安全线** ----------------
       服务端拿着 key 去调模型，浏览器只拿结果。
       一旦哪天顺手把 key 塞进响应，任何打开页面的人
       都能从 devtools 的 network 面板里把它抄走。 */
    if (/sk-[A-Za-z0-9_-]{10,}/.test(文)) {
      throw new Error('响应里出现了完整的 key —— 那打开页面的人就能抄走')
    }
    if (d.key !== undefined || d.钥匙 !== undefined) {
      throw new Error('响应里有 key 字段')
    }
    /* 只该露后四位 */
    if (d.只是尾巴 && String(d.只是尾巴).length > 8) {
      throw new Error('「只是尾巴」露得太多了：' + d.只是尾巴)
    }
    if (d.接上了 && !d.模型) throw new Error('说接上了却没说用哪个模型')
  })

  await T('AI 配置：模型名和地址都要挡住写错的', async () => {
    const 发 = async (体) => {
      const r = await fetch(BASE + '/api/ai/config', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify(体) })
      return { 码: r.status, 果: await r.json() }
    }
    /* 模型名认不出来时接口**不报错，会静默换成 flash** ——
       所以这里必须拦下，否则作者以为在用 A，实际在用 B。 */
    const 坏模型 = await 发({ model: 'deepseek-随便写的' })
    if (坏模型.码 !== 400) {
      throw new Error('乱写的模型名被放过了（HTTP ' + 坏模型.码 + '）——' +
        ' 它会静默回退成 flash，而且不报错')
    }
    const 坏地址 = await 发({ baseURL: 'ftp://x' })
    if (坏地址.码 !== 400) throw new Error('ftp:// 的地址被放过了')
    /* 好的那个要能过 */
    const 好 = await 发({ model: 'deepseek-v4-pro' })
    if (好.码 !== 200) throw new Error('正经模型名反而不让存：' + JSON.stringify(好.果))
    /* **收尾：把刚存的那份忘掉** —— 不然会污染后面的测试，
       也会覆盖作者手填的配置。 */
    await fetch(BASE + '/api/ai/forget', { method: 'POST' })
  })

  await T('素材：文件名带中文也要取得到（以前一律 404）', async () => {
    /* ============================================================
       用户：「之前导入酒馆卡的时候，看不到图片，进行修复」

       查出来两件事叠在一起：
         ① 酒馆导入压根没存图（另有一条测试钉着）
         ② 取图那条路由没做 URL 解码，所以文件名带中文就 404

         文件名  cover-宝可梦.png
         浏览器发  /media/cover-%E5%AE%9D%E5%8F%AF%E6%A2%A6.png
         服务端拿  path.slice(7)  ← 那串 %E5%AE%9D…
         去找文件  「cover-%E5%AE%9D….png」 ← 当然不存在 → 404

         `/skins/` 那条早就 decode 了，`/media/` 这条漏了。
         **文件明明在磁盘上，界面就是不显示。**
       ============================================================ */
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const up = await (await fetch(BASE + '/api/media', { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dataUrl: PNG, name: '中文名字的图.png' }) })).json()
    if (!up.ok) throw new Error('传不上去：' + up.error)
    let 路 = up.path
    try {
      /* 传上去就是中文名的话最好 —— 那正是要验的。 */
      if (路.indexOf('%') < 0 && !/[^\x00-\x7f]/.test(路)) {
        /* 服务端把名字洗成 ASCII 了 —— 那就手动造一个中文名的，
           反正要验的是「路由能不能取到带中文的文件」。 */
        const fs2 = await import('node:fs')
        const p2 = await import('node:path')
        const 目 = p2.dirname(p2.join(process.cwd(), 'projects', 'x', 路))
        /* 换个办法：直接把已存的那个文件改名成中文 */
        const 原 = p2.join(process.cwd(), 路.split('/').join(p2.sep))
        const 新 = p2.join(p2.dirname(原), '中文名字-' + p2.basename(原))
        if (fs2.existsSync(原)) { fs2.renameSync(原, 新); 路 = p2.dirname(路).split(p2.sep).join('/') + '/' + p2.basename(新) }
      }
    } catch (e) {}
    /* 关键：**用浏览器那种编码过的地址去取** */
    const r = await fetch(BASE + '/' + 路.split('/').map(encodeURIComponent).join('/'))
    if (!r.ok) {
      throw new Error('取不到 HTTP ' + r.status + '（路 ' + 路 + '）——' +
        ' 文件名带中文时，/media/ 要把 URL 解码再去找文件')
    }
    const b = Buffer.from(await r.arrayBuffer())
    if (b.length < 50) throw new Error('取回来的只有 ' + b.length + ' 字节')
    /* 收尾：删掉那张图 */
    try {
      const fs2 = await import('node:fs')
      const p2 = await import('node:path')
      fs2.unlinkSync(p2.join(process.cwd(), decodeURIComponent(路).split('/').join(p2.sep)))
    } catch (e) {}
  })

  await T('静态页：中文文件名也取得到（静态路径要做 URL 解码）', async () => {
    /* ============================================================
       **同一条坑，静态这条路也踩过。**
       ------------------------------------------------------------
       联调页原来放在 prototype/__ele/联调.html，浏览器发的是
       /__ele/%E8%81%94%E8%B0%83.html —— 服务端拿的是**编码后**的
       `url.pathname`，原样拼进路径去找文件 → 404。
       同目录换个 ASCII 名（debug.html）立刻 200。

       这条测试**真造一个中文名的文件再去取** ——
       不是去查代码里有没有那句 decodeURIComponent：
       那种断言在代码坏掉之后照样绿（这个项目抓到过好几条）。
       ============================================================ */
    const fs2 = await import('node:fs')
    const p2 = await import('node:path')
    const 名 = '中文自检-' + Date.now().toString(36) + '.html'
    const 文 = p2.join(process.cwd(), 'prototype', '__ele', 名)
    const 标记 = 'OK-' + 名
    fs2.writeFileSync(文, '<!doctype html><title>中文文件名自检</title>' + 标记, 'utf8')
    try {
      /* 关键：**用浏览器那种编码过的地址去取** */
      const 路 = '/__ele/' + encodeURIComponent(名)
      const r = await fetch(BASE + 路)
      if (!r.ok) {
        throw new Error('取不到 HTTP ' + r.status + '（' + 路 + '）——' +
          ' 文件名带中文时，静态路由要把 URL 解码再去找文件')
      }
      const t = await r.text()
      if (t.indexOf(标记) < 0) throw new Error('取回来了但不是那个文件：' + t.slice(0, 60))
    } finally {
      try { fs2.unlinkSync(文) } catch (e) {}
    }
    /* 顺带钉住另一半：解码之后那条「不许跑出 WEB_ROOT」的检查得还在。
       %2e%2e%2f 解出来是 ../ —— 越界必须被拦，不能把 package.json 端出去。 */
    const 越 = await fetch(BASE + '/%2e%2e%2f%2e%2e%2fpackage.json')
    if (越.ok) throw new Error('越界取到了 HTTP ' + 越.status + ' —— 解码之后那条 403 检查必须还在')
  })

  await T('皮肤：内置 4 套都在，而且是磁盘上的文件', async () => {
    const r = await fetch(BASE + '/api/skins')
    const d = await r.json()
    if (!d.ok) throw new Error('列不出来：' + d.error)
    const 内置 = (d.皮肤 || []).filter(x => x.内置)
    if (内置.length !== 4) throw new Error('内置该有 4 套，实际 ' + 内置.length)
    内置.forEach(s => {
      if (!s.文件) throw new Error('「' + s.名 + '」没给文件名 —— 作者不知道该放成什么')
      if (!s.配色) throw new Error('「' + s.名 + '」没配色 —— 「配主题」那个按钮就没用了')
    })
  })

  await T('皮肤：隔离HTTP上传、作者原图还原和有图反证', async () => {
    await 验皮肤HTTP()
  })

  await T('酒馆卡：六大字段全都要导进来', async () => {


    const 酒 = { spec: 'chara_card_v2', data: {
      name: '测试', description: '描述', personality: '性格', scenario: '场景',
      first_mes: '开场', mes_example: '示例', system_prompt: '系统',
      post_history_instructions: '后置',
      character_book: { entries: [{ keys: ['甲'], content: '世界书一条' }] }
    } }
    const r = await fetch(BASE + '/api/tavern', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: 酒 })
    })
    const j = await r.json()
    if (!j.ok) throw new Error('接口失败：' + j.error)
    const 标 = (j.preview || []).map(e => e.title)
    const 该有 = ['角色描述', '性格', '场景', '对话示例', '系统提示', '后置指令']
    const 缺 = 该有.filter(x => 标.indexOf(x) < 0)
    if (缺.length) throw new Error('这几个字段没导进来：' + 缺.join('、') + '（现有 ' + 标.join('、') + '）')
    /* 这六条必须都是常驻 —— 它们的关键词玩家永远说不出口，按关键词触发就是死条目 */
    const 六条 = (j.preview || []).filter(e => 该有.indexOf(e.title) >= 0)
    六条.forEach(e => {
      if (e.flags.indexOf('always') < 0) {
        throw new Error('「' + e.title + '」该是常驻，实际 ' + JSON.stringify(e.flags) +
          ' —— 它的关键词是条目名，玩家永远不会说，等于永远不出现')
      }
    })
  })

  /* ============================================================
     **开场白要写进 character —— 不然 ElecKoi 连切换箭头都不给。**
     ------------------------------------------------------------
     用户：「做出来的卡《道渊》v5.4.2(1)，没办法选择第二个开局。
            游玩过程没有向左向右的箭头。」

     查出来是这样：原卡的 character 里写着
       opening      <默认那段开场白的正文>
       show_opening true
     而我们导出的卡写的是 opening: '' + show_opening: false。

     ElecKoi 建一条对话时只看这两个字段（它自己导酒馆卡也这么写）——
     它认为「这张卡没有开场白」：开场白那一条不显示，
     挂在它上面的左右切换箭头自然也没有，2 段开场白一个都切不了。

     这里钉三样：开关是开的、正文就是默认那段的正文、段落数对得上。
     ============================================================ */
  /* ============================================================
     **酒馆正则：placement 要翻译成 targets。**
     ------------------------------------------------------------
     酒馆那边 placement 是个数字数组，说「这条正则管哪几种文本」。
     原来**写死 targets: ['AiOutput']** —— 一条「改玩家输入」的正则
     导进来会挂到 AI 输出上，看起来像「导入了但没生效」。

     那张编号表（0 显示 / 1 输入 / 2 输出 / 3 斜杠 / 5 世界书 / 6 思维链）
     是从酒馆自己的枚举抄的。4 没有定义，跳过。
     ============================================================ */
  await T('酒馆正则：placement 要翻成 targets（不是一律 AiOutput）', async () => {
    const 脚本 = [
      { scriptName: '输入', findRegex: '/a/g', replaceString: 'b', placement: [1] },
      { scriptName: '输出', findRegex: '/c/g', replaceString: 'd', placement: [2] },
      { scriptName: '两个', findRegex: '/e/g', replaceString: 'f', placement: [1, 2] },
      { scriptName: '只显示', findRegex: '/g/g', replaceString: 'h', placement: [0] },
      { scriptName: '世界书', findRegex: '/i/g', replaceString: 'j', placement: [5] },
      { scriptName: '思维链', findRegex: '/k/g', replaceString: 'l', placement: [6] },
      { scriptName: '斜杠', findRegex: '/m/g', replaceString: 'n', placement: [3] },
      { scriptName: '没写', findRegex: '/o/g', replaceString: 'p' },
      { scriptName: '未定义的4', findRegex: '/q/g', replaceString: 'r', placement: [4] }
    ]
    const r = await fetch(BASE + '/api/tavern-regex', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: 脚本 })
    })
    const j = await r.json()
    if (!j.ok) throw new Error('接口失败：' + j.error)
    const 期 = {
      '输入': ['UserInput'], '输出': ['AiOutput'], '两个': ['UserInput', 'AiOutput'],
      '只显示': ['AiOutput'], '世界书': ['SettingContent'], '思维链': ['Reasoning'],
      '斜杠': ['SlashCommand'], '没写': ['AiOutput'], '未定义的4': ['AiOutput']
    }
    const 错 = []
    ;(j.转出来 || []).forEach(x => {
      const 该是 = 期[x.name]
      if (!该是) { 错.push(x.name + ' 多出来一条'); return }
      if (JSON.stringify(x.targets) !== JSON.stringify(该是)) {
        错.push(x.name + ' → ' + JSON.stringify(x.targets) + '，该是 ' + JSON.stringify(该是))
      }
    })
    if (错.length) throw new Error('placement 翻错了：\n  ' + 错.join('\n  '))
    if ((j.转出来 || []).length !== 9) throw new Error('该转出 9 条，实际 ' + (j.转出来 || []).length)
    /* 「只显示」(placement [0]) 要顺带把 displayOnly 打开 ——
       它的意思就是「只在显示里改，别动发给 AI 的历史」。 */
    const 显 = (j.转出来 || []).filter(x => x.name === '只显示')[0]
    if (显 && 显.displayOnly !== true) throw new Error('placement [0] 该把 displayOnly 打开')
  })

  /* 这四个字段以前一个都不搬 —— 导进来的正则「少了半截行为」而没人知道 */
  await T('酒馆正则：trimStrings / minDepth / maxDepth / substituteRegex 要搬过来', async () => {
    const 脚本 = [{
      scriptName: '全套', findRegex: '/a/g', replaceString: 'b', placement: [2],
      trimStrings: ['甲', '乙'], minDepth: 3, maxDepth: 9, substituteRegex: 2
    }]
    const j = await (await fetch(BASE + '/api/tavern-regex', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: 脚本 })
    })).json()
    const x = (j.转出来 || [])[0]
    if (!x) throw new Error('没转出来')
    const 检 = [
      ['trimStrings', JSON.stringify(x.trimStrings), JSON.stringify(['甲', '乙'])],
      ['minDepth', x.minDepth, 3], ['maxDepth', x.maxDepth, 9], ['substituteRegex', x.substituteRegex, 2]
    ]
    const 坏 = 检.filter(c => JSON.stringify(c[1]) !== JSON.stringify(c[2]))
    if (坏.length) throw new Error('这几个没搬对：' + 坏.map(c => c[0] + '=' + JSON.stringify(c[1]) + '（该 ' + JSON.stringify(c[2]) + '）').join('、'))
  })

  await T('酒馆正则：三种输入形态都认，认不出来要说人话', async () => {
    const 脚本 = [{ scriptName: '一条', findRegex: '/a/g', replaceString: 'b', placement: [2] }]
    const 壳s = [脚本, { scripts: 脚本 }, { regex_scripts: 脚本 }, { data: { extensions: { regex_scripts: 脚本 } } }]
    for (let i = 0; i < 壳s.length; i++) {
      const j = await (await fetch(BASE + '/api/tavern-regex', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ json: 壳s[i] })
      })).json()
      if (!j.ok) throw new Error('第 ' + i + ' 种壳没认出来：' + j.error)
      if ((j.转出来 || []).length !== 1) throw new Error('第 ' + i + ' 种壳转出来 ' + (j.转出来 || []).length + ' 条')
    }
    /* 认不出来的时候要告诉人「认哪几种」，不能只说「失败」 */
    const 坏 = await (await fetch(BASE + '/api/tavern-regex', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ json: { 随便: 1 } })
    })).json()
    if (坏.ok) throw new Error('给了个没正则的对象，居然说成功')
    if (String(坏.error || '').indexOf('正则') < 0) throw new Error('错误提示没说要给什么：' + 坏.error)
  })

  await T('酒馆正则：空正则要挑出来说清楚，不能悄悄丢', async () => {
    const 脚本 = [
      { scriptName: '好的', findRegex: '/a/g', replaceString: 'b', placement: [2] },
      { scriptName: '空的', findRegex: '   ', replaceString: 'x', placement: [2] },
      { scriptName: '压根没有', replaceString: 'y' }
    ]
    const j = await (await fetch(BASE + '/api/tavern-regex', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ json: 脚本 })
    })).json()
    if ((j.转出来 || []).length !== 1) throw new Error('该只有 1 条能转，实际 ' + (j.转出来 || []).length)
    if ((j.没进来 || []).length !== 2) throw new Error('该有 2 条进不来，实际 ' + (j.没进来 || []).length)
    /* **每一条都要有理由。** 只说「2 条没进来」等于让人自己去猜。 */
    const 没理由 = (j.没进来 || []).filter(x => !x.为什么)
    if (没理由.length) throw new Error('这几条没说为什么没进来：' + 没理由.map(x => x.名).join('、'))
    if (j.共 !== 3) throw new Error('共该是 3，实际 ' + j.共)
  })

  await T('导出：开场白要写进 character（不然 ElecKoi 不给切换）', async () => {
    const j = await (await fetch(BASE + '/api/export')).json()
    const c = j.card || {}
    /* 开场白在**设定库**里那条 kind='opening' 的条目上 ——
       根文档原来还有个我们自己的 openings 键，删了（多余扩展，见 exportCard 里说明）。 */
    const lib = JSON.parse(c.setting_library || '{}')
    const 条 = (((lib.versions || [])[0] || {}).entries || []).filter(e => e.kind === 'opening')[0]
    if (!条) throw new Error('设定库里没有开场白条目 —— 玩家进去看不到开场白')
    const 开 = 条.opening_messages || []
    if (!开.length) throw new Error('这个工程没有开场白 —— 这条用例就测不到东西')
    if (!c.character) throw new Error('导出的卡里没有 character')
    if (c.character.show_opening !== true) {
      throw new Error('character.show_opening=' + JSON.stringify(c.character.show_opening) +
        ' —— 关着的话 ElecKoi 认为这张卡没有开场白：' +
        '开场白那一条和它上面的左右箭头都不会出现，几段开场白一个也切不了')
    }
    const 默认 = 开.filter(function (x) { return x.id === 条.default_opening_message_id })[0] || 开[0]
    if (String(c.character.opening || '') !== String(默认.content || '')) {
      throw new Error('character.opening 不是默认那段开场白的正文（' +
        String(c.character.opening || '').length + ' 字 vs ' + String(默认.content || '').length + ' 字）')
    }
  })

  await T('导卡：自己导出去的卡要能导回来（以前导不回来）', async () => {
    /* **开跑前先扫一遍。** 上一次可能被超时掐死，没收成尾。 */
    const 上次剩的 = await 扫掉导入残留()
    if (上次剩的) console.log('     （先扫掉上次留下的 ' + 上次剩的 + ' 条）')
    /* 用户报的：「怎么在用导入卡的时候，导不进去。」
       两条都断过：① 前端把 PNG 按文本读（前端那条测试钉着）；
       ② api/import 只解码不回写，接口叫 import 却什么都导不进去。
       这里钉 ② —— 而且要连插入位置一起验（那也曾是个真 bug）。 */
    /* ============================================================
       **把开场白和正则整份记下来。**
       ------------------------------------------------------------
       导入会往这两份里各追加几条。**收尾时得原样写回去** ——
       只删条目是不够的。

       这个错真犯过：这条测试第一次跑，往 tidewatch 里留下了
       10 条开场白和 7 条正则，作者自己导进来的东西混在一起，
       分都分不清哪条是谁的。

       「动过什么就原样还原什么」—— 和皮肤那条测试一个道理。
       ============================================================ */
    const 恢复 = await 保存自导入状态()
    const 出卡 = await (await fetch(BASE + '/api/export')).json()
    const card = 出卡.card
    if (!card || card.format !== 'eleckoi.character-card') {
      throw new Error('导出来的卡格式不对：' + (card && card.format))
    }
    const 原卡 = (await (await fetch(BASE + '/api/import', { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ card, 要全文: true }) })).json())
    const 前 = (await (await fetch(BASE + '/api/state')).json()).entries.length
    /* ============================================================
       **把编号换掉再导 —— 因为同编号的会被跳过。**
       ------------------------------------------------------------
       导入落盘现在按**作者的编号**认重：目标工程里已经有这个编号的条目，
       就跳过（不覆盖、不重命名、不换号）。这是为了治「同一张卡导两遍
       变成两份」（那张卡 680 条里 338 条重复）。

       但这条测试要验的恰恰是**写进去的那条路**（正文一字不差吗、
       触发档对吗、插入位置跟回来了吗）。而它导的就是当前工程自己
       刚导出的卡 —— 编号全撞，于是全被跳过，写进去 0 条。

       所以给它换一套新编号，当成「另一张卡」来导。
       不换的话这条测试会一直红，而红的原因不是功能坏了。
       ============================================================ */
    const 改号卡 = JSON.parse(JSON.stringify(card))
    const 库2 = JSON.parse(改号卡.setting_library)
    ;(库2.versions || []).forEach(function (v) {
      ;(v.entries || []).forEach(function (e) { e.id = 'imp-test-' + e.id })
    })
    改号卡.setting_library = JSON.stringify(库2)
    ;(改号卡.regex_rules || []).forEach(function (x, i) { x.id = 'imp-test-r' + i })
    try {
      const r = await (await fetch(BASE + '/api/import', { method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ card: 改号卡, commit: true }) })).json()
      if (!r.ok) throw new Error('导不进去：' + r.error)
      if (!r.written) throw new Error('回 ok 但一条都没写进去 —— 那还是「导不进去」')
      const 后 = (await (await fetch(BASE + '/api/state')).json()).entries
      if (后.length !== 前 + r.written) {
        throw new Error('说写了 ' + r.written + ' 条，条目只从 ' + 前 + ' 变成 ' + 后.length)
      }
      /* 逐条对：正文一字不差吗、触发档对吗 */
      let 坏 = []
      原卡.entries.forEach(function (o) {
        const 我 = 后.filter(function (e) { return e.title.indexOf(o.title) === 0 })
          .filter(function (e) { return e.body === o.全文 })[0]
        if (!我) { 坏.push(o.title + '（正文对不上）'); return }
        /* EJS 那几条回 ondemand 是对的 —— 出口会把 EJS 的 keyword 强制成 normal */
        const 要 = o.triggerMode === 'always' ? 'always'
          : ((o.agentReadStrategy === 'normal' || o.contentMode === 'ejs') ? 'ondemand' : 'keyword')
        if ((我.flags || []).indexOf(要) < 0) 坏.push(o.title + '（触发该是 ' + 要 + '，实际 ' + JSON.stringify(我.flags) + '）')
      })
      if (坏.length) throw new Error(坏.slice(0, 3).join('；'))
      /* **插入位置也要跟着回来。**
         它以前根本没存进文件 —— 作者改了位置，一刷新就回到板块默认值。 */
      const 带位置 = 原卡.entries.filter(function (o) { return o.position })[0]
      if (带位置) {
        const 我 = 后.filter(function (e) { return e.title.indexOf(带位置.title) === 0 && e.inject })[0]
        if (!我 || 我.inject.position !== 带位置.position) {
          throw new Error('插入位置丢了：卡里是 ' + 带位置.position + '，导回来是 ' +
            JSON.stringify(我 && 我.inject) + ' —— 这条以前就丢（模型里没这个字段）')
        }
      }
    } finally {
      /* ============================================================
         **收尾：把我导进去的都清掉。**
         ------------------------------------------------------------
         一个测试不该在作者的卡里留东西 —— 回收站里也不该。

         **这里踩过一次大的：**
         原来开场白/正则的还原写在 `for (const e of 我加的)` **里面**
         （收尾大括号的位置错了）—— 于是「我加的」为空时，还原一次都不跑。

         更糟的是：`finally` **扛不住进程被掐**。
         我连着几次把整套测试跑超时（外面 120 秒一刀切），node 被 kill 掉，
         finally 根本没机会跑 —— **每超时一次就往卡里灌 153 条**，
         名字还叠着「（导入）（导入）（导入）」。
         实测：pokemon 从 153 条涨到 1802 条。

         所以现在两头都扫：**开跑前先扫一遍上次留下的**，跑完再扫一遍。
         死在哪一步都不留东西。
         ============================================================ */
      await 恢复()
    }
  })

  /* ============================================================
     **vault 里的文件要能自报家门。**
     ------------------------------------------------------------
     方针 T2.1 / P5。别人要接我们，第一反应是读这几个文件；
     没有版本号，我们改格式那天别人的工具只会**静默读错**。
     ============================================================ */
  await T('vault 文件带 format / version（别人接得上）', async () => {
    const 目录 = (await (await fetch(BASE + '/api/state')).json()).vault
    if (!目录) throw new Error('state 没给 vault 目录')
    const 该有 = [['card.json', 'card'], ['openings.json', 'openings'],
      ['regex.json', 'regex'], ['variables.json', 'variables']]
    const 坏 = []
    for (const [文件, 名] of 该有) {
      const p = p0.join(目录, 文件)
      if (!fs0.existsSync(p)) continue
      let j = null
      try { j = JSON.parse(fs0.readFileSync(p, 'utf8')) } catch (e) { 坏.push(文件 + ' 解不开'); continue }
      if (Array.isArray(j)) { 坏.push(文件 + ' 还是裸数组，没版本头'); continue }
      if (j.format !== 'eleckoi-card-studio/' + 名) 坏.push(文件 + ' 的 format 是 ' + JSON.stringify(j.format))
      if (j.version !== 1) 坏.push(文件 + ' 的 version 是 ' + JSON.stringify(j.version))
    }
    if (坏.length) throw new Error(坏.join('；') + ' —— 没版本号，我们改格式那天别人的工具会静默读错')
  })

  await T('状态能读', async () => {
    const j = await (await fetch(BASE + '/api/state')).json()
    if (!j.ok || !Array.isArray(j.entries)) throw new Error('state 形状不对')
  })
  await T('update 缺 patch 要报 400，不能静默成功', async () => {
    const r = await fetch(BASE + '/api/update', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ short: PROBE, title: '我不该被这么改' }) })
    if (r.status !== 400) throw new Error('应该 400，实际 ' + r.status + '（这就是「返回 ok 但什么都没改」那个坑）')
    const j = await r.json()
    if (!j.error) throw new Error('400 却没给原因')
  })
  await T('update 传对了就真的改', async () => {
    const before = (await (await fetch(BASE + '/api/state')).json()).entries.filter(e => e.short === PROBE)[0]
    const r = await fetch(BASE + '/api/update', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ short: PROBE, patch: { digest: before.digest } }) })
    const j = await r.json()
    if (!j.ok) throw new Error('该成功却失败：' + JSON.stringify(j).slice(0, 80))
    const after = (await (await fetch(BASE + '/api/state')).json()).entries.filter(e => e.short === PROBE)[0]
    if (after.digest !== before.digest) throw new Error('正文/摘要被改坏了')
    if (after.title !== before.title) throw new Error('标题被改坏了')
  })
  await T('内容类型能存能读回来（曾经静默丢过）', async () => {
    /* 别写死条目号 —— 换个工程跑就没了。随便挑一条 concept/code 的。 */
    const all = (await (await fetch(BASE + '/api/state')).json()).entries
    const pick = all.filter(e => e.board === 'concept' && e.sub === 'code')[0] || all[0]
    if (!pick) throw new Error('这个工程一条条目都没有')
    const get = async () => (await (await fetch(BASE + '/api/state')).json()).entries.filter(e => e.short === pick.short)[0]
    const before = await get()
    if (!before) throw new Error('挑中的条目读不回来：' + pick.short)
    const bak = before.content
    for (const want of [{ mode: 'ejs', role: 'ejs_reference' }, { mode: 'ejs', role: 'standard' }, { mode: 'plain_text', role: 'standard' }]) {
      await fetch(BASE + '/api/update', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ short: pick.short, patch: { content: want } }) })
      const after = await get()
      if (after.content.mode !== want.mode || after.content.role !== want.role) {
        throw new Error('存 ' + JSON.stringify(want) + ' 后读回来是 ' + JSON.stringify(after.content))
      }
    }
    /* ============================================================
       **这里原来写错了 —— 是个真 bug。**
       原来写的是 `short: 'C7'` —— **写死的 C7**，而 bak 是从
       上面那条 `pick`（随便挑的 concept/code，也就是 C3）拿的。

       后果：
         · 上面那条的 content 没还原（停在最后一个测试值）
         · **C7 的 content 被覆盖成别人的** —— 作者的条目被静默改写

       真踩过：跑几轮检查之后，作者卡里的 C7「设定库自动维护」
       正文变成了 C3 状态栏的代码。

       正确写法是还原到 **pick.short**（它本来在改谁就还原谁）。
       ============================================================ */
    await fetch(BASE + '/api/update', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ short: pick.short, patch: { content: bak } }) })
  })
  await T('JSON 下载走查询参数，拿到的必须是卡本身不是包装', async () => {
    const r = await fetch(BASE + '/api/export?download=1')
    const j = await r.json()
    if (!r.ok) throw new Error('HTTP ' + r.status + '：' + j.error)
    if (!j.character) throw new Error('拿到的是包装对象：' + Object.keys(j).join(','))
    if (j.format !== 'eleckoi.character-card') throw new Error('format 不对')
    if (!/attachment/.test(r.headers.get('content-disposition') || '')) throw new Error('没有下载头')
  })
  /* ============================================================
     **导出联动（用户 2026-10-19 ③）**
     ------------------------------------------------------------
     前端页「装载」状态导出的是**以卡名为顶层目录的文件夹**：
       <卡名>/01-卡.json、02-前端包.zip、03-导入说明.md
     这里直接解 zip 的本地头验：顶层目录、序号、UTF-8 标志位。
     不带 ?装载=1 的老调用仍走原三件套（上面那条 JSON 下载没变）。
     ============================================================ */
  function 读本地头(buf) {
    const 名们 = []
    let i = 0
    while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
      const 旗 = buf.readUInt16LE(i + 6)
      const 压 = buf.readUInt32LE(i + 18)
      const 名长 = buf.readUInt16LE(i + 26)
      const 多长 = buf.readUInt16LE(i + 28)
      const 名 = buf.toString('utf8', i + 30, i + 30 + 名长)
      名们.push({ 名: 名, 旗: 旗 })
      i += 30 + 名长 + 多长 + 压
    }
    return 名们
  }
  await T('导出三件套（装载模式）：顶层目录 = 卡名，文件按 01/02/03 编号', async () => {
    const 卡 = await (await fetch(BASE + '/api/export?download=1')).json()
    const 卡名 = String((卡.character && 卡.character.name) || 'card')
    const r = await fetch(BASE + '/api/export-three?装载=1')
    if (!r.ok) throw new Error('HTTP ' + r.status + '：' + (await r.text()).slice(0, 200))
    if (!/attachment/i.test(r.headers.get('content-disposition') || '')) throw new Error('没有下载头')
    const buf = Buffer.from(await r.arrayBuffer())
    const 名们 = 读本地头(buf)
    const 期望 = [卡名 + '/01-卡.json', 卡名 + '/02-前端包.zip', 卡名 + '/03-导入说明.md']
    const 实际 = 名们.map(function (x) { return x.名 })
    if (JSON.stringify(实际) !== JSON.stringify(期望)) {
      throw new Error('文件夹里不是「卡名/01-卡.json、02-前端包.zip、03-导入说明.md」：' + JSON.stringify(实际))
    }
    名们.forEach(function (x) {
      if (!(x.旗 & 0x0800)) throw new Error('中文名没打 UTF-8 标志位（解压会乱码）：' + x.名)
    })
  })
  await T('PNG 和 JSON 两条下载路都对', async () => {
    const r1 = await fetch(BASE + '/api/export?format=png')
    if (r1.status !== 200) throw new Error('PNG 下载失败 ' + r1.status)
    const buf = Buffer.from(await r1.arrayBuffer())
    if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('PNG 头不对')
    const r2 = await fetch(BASE + '/api/export?download=1')
    if (r2.status !== 200) throw new Error('JSON 下载失败 ' + r2.status)
  })
  await T('运行文件是新鲜的', async () => {
    const j = await (await fetch(BASE + '/api/runtime-card')).json()
    if (!j.ok || !j.card) throw new Error('拿不到运行文件')
    if (j.card.format !== 'eleckoi-card-runtime') throw new Error('格式标记不对')
    if (!j.card.entries.length) throw new Error('运行文件里没有条目')
    const age = Date.now() - new Date(j.card.generatedAt).getTime()
    if (age > 10 * 60 * 1000) throw new Error('运行文件超过 10 分钟没更新了')
  })

  await T('create 要能带正文和 flags（以前全写死，玩法模板生成出来是空的）', async () => {
    const r = await fetch(BASE + '/api/create', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ board: 'concept', sub: 'rule', title: '自检·临时条目',
        body: '正文应该被带进来', digest: '摘要', flags: ['always', 'public'], importance: 7 }) })
    const j = await r.json()
    if (!j.ok) throw new Error('建失败：' + JSON.stringify(j).slice(0, 80))
    const e = (await (await fetch(BASE + '/api/state')).json()).entries.filter(x => x.short === j.entry.short)[0]
    try {
      if (e.body !== '正文应该被带进来') throw new Error('正文被丢了：' + JSON.stringify(e.body))
      if ((e.flags || []).indexOf('always') < 0) throw new Error('flags 被丢了：' + JSON.stringify(e.flags))
      if (e.importance !== 7) throw new Error('importance 不对：' + e.importance)
    } finally {
      /* ============================================================
         **删掉之后，还得把回收站里那份也清掉。**
         ------------------------------------------------------------
         `/api/delete` 不是真删 —— 它挪进 vault/.trash/。
         不收拾的话，每跑一次自检就在作者的卡里留一件
         「自检·临时条目」：实测跑了十几轮，yukata 的回收站里堆了 12 件。

         一个测试不该在作者的卡里留垃圾。
         ============================================================ */
      const 删 = await (await fetch(BASE + '/api/delete', { method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ short: j.entry.short }) })).json()
      const 档 = 删 && 删.trash ? String(删.trash).split(/[\\/]/).pop() : ''
      if (档) await fetch(BASE + '/api/trash', { method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 动作: '删掉', 文件: 档 }) })
    }
  })

  /* ============================================================
     整体覆盖型接口的护栏
     ------------------------------------------------------------
     这类接口拿"整份新数据"覆盖旧的，写法是 body.xxx || []。
     字段名传错时那个 || [] 会**静默把它清成空**，而且返回 ok ——
     一整份数据就这么没了。

     这个坑真踩过：用 { regex: { rules } } 去 POST，
     服务器读 body.rules 得到 undefined，3 条正则被清成 0 条，
     文件只剩 []，接口还回 {"ok":true}。
     ============================================================ */
  /* ============================================================
     **扫掉「导入」残留。**
     ------------------------------------------------------------
     导入测试会往卡里写 153 条、名字带「（导入）」后缀。
     正常收尾会删掉它们 —— 但**进程被掐时 finally 不跑**。

     实测：整套测试被外面超时 kill 掉几次之后，
     pokemon 从 153 条涨到 1802 条，全是
     `C858-流星之民（导入）（导入）（导入）.md` 这种东西。

     所以：**开跑前先扫一遍上次留下的**，跑完再扫一遍。

     **只认后缀，不认别的。** `/（导入[0-9]*）$/` 是导入那条路
     自己加的后缀 —— 作者不会这么给卡起名。
     （宁可漏扫也别误删：这个项目里删错过一次作者自己加的变量。）
     ============================================================ */
  async function 扫掉导入残留() {
    let 现 = []
    try { 现 = (await (await fetch(BASE + '/api/state')).json()).entries || [] } catch (e) { return 0 }
    const 我加的 = 现.filter(function (e) { return /（导入[0-9]*）$/.test(String(e.title)) })
    for (const e of 我加的) {
      try {
        const 删 = await (await fetch(BASE + '/api/delete', { method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ short: e.short }) })).json()
        const 档 = 删 && 删.trash ? String(删.trash).split(/[\\/]/).pop() : ''
        /* **回收站里也别留。** 作者翻回收站时会看到一堆不认识的条目。 */
        if (档) await fetch(BASE + '/api/trash', { method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ 动作: '删掉', 文件: 档 }) })
      } catch (e) {}
    }
    return 我加的.length
  }

  async function 覆盖型护栏(接口, 字段, 读法, 名) {
    const 前 = 读法(await (await fetch(BASE + 接口)).json())
    if (!前) return   /* 本来就是空的，这条没意义 */
    /* ① 字段名传错 */
    const r1 = await fetch(BASE + 接口, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 打错了的字段: [] }) })
    const j1 = await r1.json()
    if (j1.ok) throw new Error(名 + '：字段名传错居然成功了 —— 数据会被清空')
    /* ② 字段名对但内容空 */
    const r2 = await fetch(BASE + 接口, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ [字段]: Array.isArray(读法(await (await fetch(BASE + 接口)).json())) ? [] : {} }) })
    const j2 = await r2.json()
    if (j2.ok) throw new Error(名 + '：空的居然直接覆盖成功了')
    if (!/force/.test(j2.error || '')) throw new Error(名 + '：没说清怎么才能真清空：' + (j2.error || ''))
    /* ③ 数据没变 */
    const 后 = 读法(await (await fetch(BASE + 接口)).json())
    if (后 !== 前) throw new Error(名 + '：被挡了但数据还是变了 ' + 前 + '→' + 后)
  }
  await T('覆盖型接口：正则 —— 传错字段名/传空都要挡住', async () => {
    await 覆盖型护栏('/api/regex', 'rules', j => (j.rules || []).length, '正则')
  })
  await T('覆盖型接口：状态变量 —— 传错字段名/传空都要挡住', async () => {
    await 覆盖型护栏('/api/variables', 'vars',
      j => j.vars ? ((j.vars.objects || []).length + (j.vars.variables || []).length) : 0, '状态变量')
  })
  await T('覆盖型接口：开场白 —— 传错字段名/传空都要挡住', async () => {
    await 覆盖型护栏('/api/openings', 'openings',
      j => (j.openings && j.openings.items) ? j.openings.items.length : 0, '开场白')
  })

/* ============================================================
   **short 撞上时，不许把别的条目删掉。**
   ------------------------------------------------------------
   `writeEntry` 原来是这么写的：

     const file = pathFor(e)          // 按 short+标题 拼新路径
     const old  = findFile(e.short)   // 按 short 找回**任意一条**
     if (old && resolve(old) !== resolve(file)) unlinkSync(old)   // 没有回收站

   正常情况（改标题 → 文件改名）没问题。
   但 `findFile` 是「第一个 short 相同的文件」——
   一旦有两条撞上，写一条就会**把另一条从磁盘上抹掉**。

   真发生过：作者的 `C8-铜币·状态栏.md` 就是这么没的，回收站里翻不到。
   （checkall 报的「条目数 16 → 15，不见了 C8-铜币·状态栏.md」就是它。）

   最日常的触发路径是**撤销删除**：删掉的那条如果 short 被别人接手了，
   一还原就把接手那条销毁。

   这条先造两条撞 short 的，再拿 /api/restore 塞第三条进去，
   看前两条是不是都还活着。
   ============================================================ */
await T('short 撞上时，写一条不许把另一条删掉', async () => {
  const fsMod = await import('node:fs')
  const pathMod = await import('node:path')
  /* ============================================================
     **清理路径要问服务端，不能写死。**
     ------------------------------------------------------------
     原来写的是 join(process.cwd(), 'projects', 'tidewatch', 'vault')。
     对默认工程跑没问题 —— 但拿 BASE 指向别的工程跑时：

       · 造的那几条**通过 HTTP 写进了那个工程**
       · finally 里删的却是 tidewatch 下的同名文件
       · 于是**垃圾留在了别人的卡里**，而测试报「全部通过」

     实测：拿 7327（yukata）跑完一轮，yukata 里多出一个「撞名丙」。
     它后来还被我打进工作数据包里了才发现。

     现在改成问服务端：/api/state 报的 project 是**绝对路径**。
   ============================================================ */
  const 服务端 = await (await fetch(BASE + '/api/state')).json()
  const VAULT = 服务端.project ? pathMod.join(服务端.project, 'vault') : pathMod.join(process.cwd(), 'projects', '.自检样本', 'vault')
  const A = pathMod.join(VAULT, 'entries', 'concept', 'code', 'CXX-撞名甲.md')
  const B = pathMod.join(VAULT, 'entries', 'concept', 'rule', 'CXX-撞名乙.md')

  /* **被强杀 / 被 shim `process.exit()` 时也要收尾**（2026-10-31 真踩到）。
     这个测试造的三条 `CXX-撞名*.md` 一直靠下面的 `finally` 删，但有两种情况跑不到：
       · safe-delete 的 shim 命中「一次删太多」→ 直接 `process.exit()`（**exit 钩子会跑，finally 不会**）
       · checkall 把超时步骤 SIGKILL（连 exit 钩子都不跑 —— 那种只能靠 checkall 下一轮开场扫）
     现场：`HTTP 接口` 这一步一边被标「跳过（环境不支持：一次删 60 个条目被拦）」，
     一边把 3 条留在了卡里；下一轮「卡的条目和基线对不上（该 16 条，现在 19 条）」红，
     **而红的地方离原因隔了一整个 run**。 */
  try {
    process.once('exit', function () {
      const 三条 = [
        ['entries', 'concept', 'code', 'CXX-撞名甲.md'],
        ['entries', 'concept', 'rule', 'CXX-撞名乙.md'],
        ['entries', 'concept', 'code', 'CXX-撞名丙.md']
      ]
      for (const 段 of 三条) {
        try { fsMod.unlinkSync(pathMod.join.apply(pathMod, [VAULT].concat(段))) } catch (e) {}
      }
    })
  } catch (e) {}
  const 造 = (标题, id, sub) => [
    '---', 'schema: 1', 'id: ' + id, 'short: CXX', 'board: concept', 'sub: ' + sub,
    'title: "' + 标题 + '"', 'importance: 5', 'visibility: public', 'status: null', 'aliases: []',
    "digest: ''", 'when: null', 'seq: null', 'flags:', '  - ondemand', '  - public',
    'overrides: null', 'condition: null', 'links: []', 'media: null',
    'content_type:', '  mode: ejs', '  role: standard',
    'created: "2026-10-11T00:00:00.000Z"', 'updated: "2026-10-11T00:00:00.000Z"',
    'scene_locations: []', '---', '', '内容', ''
  ].join(String.fromCharCode(10))
  fsMod.mkdirSync(pathMod.dirname(A), { recursive: true })
  fsMod.mkdirSync(pathMod.dirname(B), { recursive: true })
  fsMod.writeFileSync(A, 造('撞名甲', 'id-撞甲', 'code'), 'utf8')
  fsMod.writeFileSync(B, 造('撞名乙', 'id-撞乙', 'rule'), 'utf8')
  try {
    /* 塞第三条：short 一样、id 不一样 */
    const entry = { id: 'id-撞丙', short: 'CXX', board: 'concept', sub: 'code',
      title: '撞名丙', importance: 5, visibility: 'public', aliases: [],
      flags: ['ondemand', 'public'], body: '丙', ovr: {}, links: [], media: [] }
    const r = await fetch(BASE + '/api/restore', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entry }) })
    if (!r.ok) throw new Error('restore 没成功：' + r.status)
    if (!fsMod.existsSync(A) || !fsMod.existsSync(B)) {
      throw new Error('撞 short 的时候把别的条目删掉了（甲=' + fsMod.existsSync(A) +
        ' 乙=' + fsMod.existsSync(B) + '）—— 这种删除不进回收站，找不回来')
    }
  } finally {
    for (const p of [A, B]) { try { if (fsMod.existsSync(p)) fsMod.unlinkSync(p) } catch {} }
    const C = pathMod.join(VAULT, 'entries', 'concept', 'code', 'CXX-撞名丙.md')
    try { if (fsMod.existsSync(C)) fsMod.unlinkSync(C) } catch {}
  }

    /* **删完要确认真的扫干净了。**
       这条要是早写，上面那个「清错目录」的 bug 当时就会被抓住 ——
       而不是等它被打进工作数据包才被发现。 */
    const 剩下 = []
    const 扫 = function (d) {
      let 里 = []
      try { 里 = fsMod.readdirSync(d, { withFileTypes: true }) } catch (e) { return }
      for (const f of 里) {
        const p = pathMod.join(d, f.name)
        if (f.isDirectory()) { 扫(p); continue }
        if (f.name.indexOf('CXX-') === 0) 剩下.push(p)
      }
    }
    /* **要扫服务端那个工程，不是 VAULT。**
       第一版扫的是 VAULT —— 而 VAULT 正是「有可能指错」的那个变量。
       清理清到别的工程去时，扫描也跟着去那儿扫，两边一起错，
       于是这条断言永远绿。（破坏验证抓出来的。） */
    const 真仓库 = 服务端.project ? 服务端.project : pathMod.join(process.cwd(), 'projects', '.自检样本')
    扫(pathMod.join(真仓库, 'vault', 'entries'))
    if (剩下.length) {
      throw new Error('测试造的东西没扫干净，留在了卡里：' + 剩下.join('、') +
        '　（多半是清理路径和服务端的工程对不上）')
    }
})

/* ============================================================
   **删工程：预演 → 确认 → 还原 → 抹掉，一条真路走一遍。**
   ------------------------------------------------------------
   用户：「工程也全都删掉 …… 里面的工程没有删除选项，制作一个删除选项」

   这条**自己造一个临时工程**来删 —— 绝不碰真卡。
   名字带时间戳，跑完在 finally 里清干净（连坟场里那份一起）。

   要盯的是几件「错了很贵」的事：
     · 预演**真的不动盘**（否则「先问一句」是假的）
     · 路径穿越（`../`、`a/b`、`.`、`.trash-工程`）被挡住
     · 确认之后是**移走**，不是抹掉 —— 目录还在，只是换了地方
     · 还原回来连里面的条目一起回来
     · 抹掉之后坟场里那份才真的没了
   ============================================================ */
await T('删工程：预演不动盘 / 确认才移走 / 能还原 / 能抹掉', async () => {
  /* **别用别的测试块里的变量。** 原来写的是 `服务端.project` ——
     那个 `服务端` 是另一个 `T()` 块里的 const，作用域出不来，
     整条测试一进去就 ReferenceError（跑出来是「服务端 is not defined」）。 */
  /* `fsMod` / `pathMod` 是**别的测试块里** import 的，作用域出不来（踩过两次：
     先是 `服务端 is not defined`，改完又变成 `pathMod is not defined`）。
     这里自己 import 一份 —— 一行的事，不用去猜作用域。 */
  const fsMod = await import('node:fs')
  const pathMod = await import('node:path')
  const 我 = await (await fetch(BASE + '/api/state')).json()
  const 根 = 我.project ? pathMod.dirname(我.project) : pathMod.join(process.cwd(), 'projects')
  const 名 = '__删除自检__' + Date.now().toString(36)
  const 目录 = pathMod.join(根, 名)
  const 坟场 = pathMod.join(根, '.trash-工程')
  const 邮 = (路, 体) => fetch(BASE + 路, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(体) })
  let 项名 = ''
  try {
    /* 造一个最小但**像真的**工程：里面真有一条条目 */
    const 条路 = pathMod.join(目录, 'vault', 'entries', 'concept', 'rule', 'C1-临时.md')
    fsMod.mkdirSync(pathMod.dirname(条路), { recursive: true })
    fsMod.writeFileSync(条路, ['---', 'short: C1', 'board: concept', 'sub: rule', 'title: 临时', '---', '', '正文', ''].join('\n'), 'utf8')

    /* ① 预演 —— 不许动盘 */
    const 预 = await (await 邮('/api/delete-project', { 名字: 名 })).json()
    if (!预.ok) throw new Error('预演就报错了：' + 预.error)
    if (预.预演 !== true) throw new Error('没标出这是预演')
    if (!fsMod.existsSync(目录)) throw new Error('**预演就把工程删了** —— 那「先问一句」是假的')
    if (预.条数 !== 1) throw new Error('条数报错了（该是 1）：' + 预.条数)

    /* ② 名字该挡的都挡住 */
    for (const 坏 of ['../坏', 'a/b', '.', '..', '.trash-工程']) {
      const r = await 邮('/api/delete-project', { 名字: 坏, 确认: true })
      if (r.status !== 400 && r.status !== 404) {
        throw new Error('工程名 ' + JSON.stringify(坏) + ' 没被挡住：HTTP ' + r.status)
      }
    }
    if (!fsMod.existsSync(目录)) throw new Error('挡名字的时候把这个工程也弄没了')

    /* ③ 确认 —— 这时候才移走 */
    const 删 = await (await 邮('/api/delete-project', { 名字: 名, 确认: true })).json()
    if (!删.ok) throw new Error('删报错了：' + 删.error)
    if (fsMod.existsSync(目录)) throw new Error('确认了却没移走')
    const 项 = (删.删掉的 || []).filter(x => x.名字 === 名)[0]
    if (!项) throw new Error('删掉了，回收站里却没有它 —— 那就是真删了，找不回来')
    项名 = 项.项
    if (项.条数 !== 1) throw new Error('回收站里把条数读错了：' + 项.条数)

    /* ④ 还原 —— 连里面的条目一起回来 */
    const 还 = await (await 邮('/api/restore-project', { 项: 项名 })).json()
    if (!还.ok) throw new Error('还原报错了：' + 还.error)
    if (!fsMod.existsSync(条路)) throw new Error('还原回来的工程里，条目不见了')
    项名 = ''

    /* ⑤ 再删一次，这次抹掉 —— 这一步才真的动盘 */
    const 删2 = await (await 邮('/api/delete-project', { 名字: 名, 确认: true })).json()
    const 项2 = (删2.删掉的 || []).filter(x => x.名字 === 名)[0]
    if (!项2) throw new Error('第二次删完，回收站里没有')
    项名 = 项2.项
    const 抹J = await (await fetch(BASE + '/api/delete-project', { method: 'PUT',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 项: 项名 }) })).json()
    if (!抹J.ok) throw new Error('抹掉报错了：' + 抹J.error)
    if (fsMod.existsSync(pathMod.join(坟场, 项名))) throw new Error('抹掉了，坟场里那份还在')
    项名 = ''
  } finally {
    /* **一定要收干净。** 造出来的、删出来的，一样都不许留在这个仓库里。 */
    try { if (项名) await fetch(BASE + '/api/delete-project', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 项: 项名 }) }) } catch (e) {}
    try { if (fsMod.existsSync(目录)) fsMod.rmSync(目录, { recursive: true, force: true }) } catch (e) {}
    try {
      for (const d of fsMod.readdirSync(坟场, { withFileTypes: true })) {
        if (d.isDirectory() && d.name.indexOf(名 + '@') === 0) fsMod.rmSync(pathMod.join(坟场, d.name), { recursive: true, force: true })
      }
    } catch (e) {}
  }
})

/* 槽位可为空，也允许作者自行上传；有图标志必须与真实文件及HTTP一致。 */
await T('皮肤：四槽保留，缺图与作者上传均按真实文件返回', async () => {
  await 验现有皮肤表(BASE)
})


/* ============================================================
   **请求体上限：按端点分档，口径对齐 ElecKoi。**
   ------------------------------------------------------------
   用户：「有一张卡，叫做道渊，无法载入，因为卡太大，超过 20m，
          能不能解除这个限制？」「尽量扩大导入的限制，要和 ele 匹配」

   实测那张卡：`《道渊》v5.4.2.png` 22.83 MB → base64 30.44 MB，
   被原来的 `2e7` 一道挡下，报「请求过大（图片请压到 20MB 以内）」，
   而卡本身是好的（标准 eleckoi.character-card v1，353 条设定）。

   **这条测试真的发 48 MB 过去。** 为什么挑 48：
     旧的统一上限是 20 MB —— 小
     新分档：普通 32 MB、收文件 160 MB、工程包 320 MB
   48 落在「普通档之上、文件档之下」，正好把两档分开：
     打 /api/import（文件档）→ 该**放行**，走到解码那步才报错
     打 /api/update（普通档）→ 该**被挡**
   只发 48 MB 一次来回，比发 160 MB 快得多。
   ============================================================ */
await T('大请求：导卡那条路放行，普通端点照样挡', async () => {
  const 大 = 'A'.repeat(48 * 1024 * 1024)
  /* ① 导卡那条路：不该被体积挡。
        'A' 不是 PNG，服务端会解不开 —— 但那句错必须来自**解码**，
        不是「请求过大」。这就是「有没有收下」的判据。 */
  const r1 = await fetch(BASE + '/api/import', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ png: 大 }) })
  const j1 = await r1.json().catch(() => ({}))
  const e1 = String(j1.error || '')
  if (/请求过大|太大了|上限/.test(e1)) {
    throw new Error('48 MB 的导卡请求还被体积挡着：' + e1.slice(0, 160))
  }
  if (!/PNG/.test(e1)) {
    throw new Error('导卡那条路没走到解码那步（错里没提 PNG）：' + e1.slice(0, 160))
  }
  /* ② /api/media 同理：48 MB 的 dataUrl 该走到「认不出格式」，不是被体积挡 */
  const r2 = await fetch(BASE + '/api/media', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dataUrl: 'x'.repeat(48 * 1024 * 1024) }) })
  const j2 = await r2.json().catch(() => ({}))
  if (/请求过大|太大了/.test(String(j2.error || ''))) {
    throw new Error('48 MB 的素材请求还被体积挡着：' + String(j2.error).slice(0, 160))
  }
  /* ③ **普通端点必须照样挡。**
        放开的只是收文件那几条路 —— 不然谁写错一行都能让服务端吃满内存。

        **打的是一个不存在的接口。** 原来打的是 /api/update，
        而那条路通过校验后会**真写盘** —— 破坏验证时（我把普通档
        放开到 160 MB 试这条测试灵不灵）它把 48 MB 的 'A' 灌进了
        被试卡的 I8-酒馆老板.md，把样本写坏了。
        测试不该依赖「服务端会拦下来」才不破坏东西。
        不存在的接口放行了也只会回 404，什么都不写。 */
  const r3 = await fetch(BASE + '/api/__体上限自检__', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ x: 大 }) })
  const t3 = await r3.text()
  if (!/请求过大|太大了|上限/.test(t3)) {
    throw new Error('48 MB 打到普通档的接口上没被挡 —— 普通端点也该有上限。' +
      ' 它回的是：' + t3.slice(0, 160))
  }
})



/* ============================================================
   **导出前量体积：卡不能大过 ElecKoi 收得下的。**
   ------------------------------------------------------------
   导入那一面刚对齐（96 MB），这一面是**反过来**的坑：
   本机导出成功、拖进 ElecKoi 才被拒，而且拒的时候不说哪里超。
   `/api/card-size` 就是给界面在导出前问一句用的。

   这条钉两件事：
     ① 报的数**和真的导出的那份对得上**（不是另算一套）
     ② 判据自洽 —— 素材真超了，`超了` 里就必须有话
   ② 是能破坏验证的：把阈值调小，它必须变红。
   ============================================================ */
await T('导出前量体积：数的来源和导出那一份是同一个', async () => {
  const j = await (await fetch(BASE + '/api/card-size')).json()
  if (!j.ok) throw new Error('接口不 ok：' + j.error)
  if (!(j.卡 > 0)) throw new Error('卡的大小是 ' + j.卡 + ' —— 没量到')
  if (!Array.isArray(j.超了)) throw new Error('没回「超了」数组')
  /* 和导出那一份对账 —— 两处各算一套的话迟早分叉 */
  const exp = await (await fetch(BASE + '/api/export')).json()
  const 真 = Buffer.byteLength(JSON.stringify(exp.card), 'utf8')
  if (j.卡 !== 真) throw new Error('量出来的卡大小和导出的对不上：' + j.卡 + ' vs ' + 真)
  /* 判据自洽 */
  if (j.素材 > j.上限.素材 && !j.超了.length) {
    throw new Error('素材 ' + j.素材 + ' 已经超过上限 ' + j.上限.素材 + ' 了，却没说超')
  }
  if (j.卡 > j.上限.卡 && !j.超了.length) {
    throw new Error('卡 ' + j.卡 + ' 已经超过上限 ' + j.上限.卡 + ' 了，却没说超')
  }
  if (j.上限.素材 !== 48 * 1024 * 1024) throw new Error('素材上限该和 ElecKoi 一样是 48 MB')
  if (j.上限.卡 !== 96 * 1024 * 1024) throw new Error('卡的上限该和 ElecKoi 一样是 96 MB')
})

/* ============================================================
   **新建工程 / 导入到新工程。**
   ------------------------------------------------------------
   用户：「关键是怎么新建工程，导入新卡似乎没有自动新建，
          也不提示是否重叠」

   实测到的：他的「我的卡」本来 342 条，导了一次《道渊》变成 680 条 ——
   因为他只有「加到当前工程」这一条路，而且导之前没人告诉他。

   这一节钉三件事：
     ① `/api/new-project` 建出来的是**空卡**（不灌示例内容）
     ② 导入的预演**必须报出当前工程有多少条** —— 那是唯一依据
     ③ `到哪:'新工程'` 真的**一个字节都不碰当前工程**
   ============================================================ */
await T('新建工程：建出来是空的，重名和非法名都挡住', async () => {
  const 名 = '__新建自检__' + Date.now().toString(36)
  const r = await fetch(BASE + '/api/new-project', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 名 }) })
  const j = await r.json().catch(() => ({}))
  if (!j.ok) throw new Error('建不了：' + j.error)
  const 目录 = p0.join(process.cwd(), 'projects', 名)
  try {
    if (!fs0.existsSync(目录)) throw new Error('说建好了，目录却不在：' + 目录)
    for (const d of ['vault/entries', 'vault/params', 'runtime', 'media']) {
      if (!fs0.existsSync(p0.join(目录, d))) throw new Error('目录没建全，缺 ' + d)
    }
    /* **要是空卡。** 首次运行不灌示例，建工程更不该灌。 */
    if (fs0.readdirSync(p0.join(目录, 'vault', 'entries')).length) {
      throw new Error('新工程的 entries 里有东西 —— 建出来必须是一条都没有')
    }
    if (fs0.existsSync(p0.join(目录, 'vault', 'card.json'))) {
      throw new Error('新工程带着 card.json —— 卡名该是空的（空卡）')
    }
    /* 重名挡住 */
    const r2 = await fetch(BASE + '/api/new-project', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 名 }) })
    if ((await r2.json()).ok) throw new Error('重名居然又建了一个')
    /* 点开头的挡住（那是内部名，不能让你随手建） */
    for (const 坏 of ['.藏着的', 'a/b', '']) {
      const r3 = await fetch(BASE + '/api/new-project', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 坏 }) })
      if ((await r3.json()).ok) throw new Error('这个名字该被挡住：' + JSON.stringify(坏))
    }
  } finally { fs0.rmSync(目录, { recursive: true, force: true }) }
})

await T('导入到新工程：当前工程一条都不动', async () => {
  const 前 = await (await fetch(BASE + '/api/state')).json()
  const exp = await (await fetch(BASE + '/api/export')).json()
  /* ① 预演必须报出「当前工程有多少条」 */
  const pv = await (await fetch(BASE + '/api/import', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ card: exp.card }) })).json()
  if (!pv.ok) throw new Error('预演失败：' + pv.error)
  if (!pv.当前 || pv.当前.条数 !== 前.entries.length) {
    throw new Error('预演没报清「当前工程有多少条」（报的是 ' + JSON.stringify(pv.当前) + '）——' +
      ' 那是决定「要不要新建一个」的唯一依据，不报出来就又变成默默堆上去')
  }
  /* ② 导进新工程 */
  const c = await (await fetch(BASE + '/api/import', { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ card: exp.card, commit: true, 到哪: '新工程' }) })).json()
  if (!c.ok) throw new Error('导入失败：' + c.error)
  if (!c.新工程 || !c.工程) throw new Error('说了到新工程，却没建：' + JSON.stringify(c).slice(0, 160))
  const 目录 = p0.join(process.cwd(), 'projects', c.工程)
  try {
    if (!fs0.existsSync(目录)) throw new Error('说建了「' + c.工程 + '」，目录却不在')
    /* ③ **当前工程一个字节都不该动** */
    const 后 = await (await fetch(BASE + '/api/state')).json()
    if (后.entries.length !== 前.entries.length) {
      throw new Error('导到新工程，当前工程却变了：' + 前.entries.length + ' → ' + 后.entries.length)
    }
    /* 新工程该真有内容 */
    let 数 = 0
    const 走 = (d) => { for (const f of fs0.readdirSync(d, { withFileTypes: true })) { const q = p0.join(d, f.name); if (f.isDirectory()) { 走(q); continue } if (f.name.endsWith('.md')) 数++ } }
    走(p0.join(目录, 'vault', 'entries'))
    if (数 !== c.written) throw new Error('新工程里 ' + 数 + ' 条，接口说写了 ' + c.written + ' 条')
  } finally { fs0.rmSync(目录, { recursive: true, force: true }) }
})

 await T('页面戳：服务端换得了，页面自己跟得上', async () => {
   /* ============================================================
      **用户报的：「我 Ctrl+F5 没效果，就是单纯刷新」。**
      ------------------------------------------------------------
      查下来静态那条路本来就带 no-store，服务端发的也是新的 ——
      问题是**老页面已经在浏览器里了**。所以补了三件事：

        ① /api/stamp —— 问你手上那份前端是什么时候的
        ② 发 index.html 时把里面的 ?v= 换成当前戳（再也不用人工维护）
        ③ index.html 末尾那段：戳不一样就自己刷一次

      这条钉的是①②（③在外壳测试里钉）。
      ============================================================ */
   const s1 = await (await fetch(BASE + '/api/stamp')).json()
   if (!s1.ok || !s1.stamp) throw new Error('/api/stamp 没给出戳：' + JSON.stringify(s1))
   /* ① state 里也要有 —— 界面上右上角显示的就是它 */
   const st = await (await fetch(BASE + '/api/state')).json()
   if (st.戳 !== s1.stamp) {
     throw new Error('state.戳（' + st.戳 + '）和 /api/stamp（' + s1.stamp + '）不一致')
   }
   /* ② 发出去的 index.html 里，?v= 应该**全被换成同一个值** */
   const h = await (await fetch(BASE + '/index.html')).text()
   /* ============================================================
      **只数「属性里的」?v=。**
      ------------------------------------------------------------
      我第一版数的是整份 HTML 里所有 `?v=` —— 于是把**内联脚本自己**
      那两处也算进去了（注释里写着一个、正则字面量里一个）。
      那时候它能过，恰恰是因为脚本**已经被换坏了、那两处没了** ——
      等我把替换修好、那两处又出现，这条立刻从「通过」变成「三种取值」。

      **一条测试因为被测的东西坏掉而通过，是最坏的那种通过。**
      所以判据收到属性上：`src="…"` / `href="…"` 里面的才算。
      ============================================================ */
   const 属性戳 = []
   for (const m of h.matchAll(/(?:src|href)="([^"]*)"/g)) {
     const u = m[1]
     if (/^https?:/.test(u)) continue
     const v = /[?&]v=([^&"']*)/.exec(u)
     if (v) 属性戳.push(v[1])
   }
   const 戳们 = [...new Set(属性戳)]
   if (!属性戳.length) throw new Error('index.html 的属性里一个 ?v= 都没有 —— 换不到')
   if (戳们.length !== 1) {
     throw new Error('index.html 属性里的 ?v= 有 ' + 戳们.length + ' 种取值（' + 戳们.join('、') +
       '）—— 该只剩一个（服务端统一换掉）')
   }
   if (戳们[0] !== s1.stamp) {
     throw new Error('index.html 属性里的戳是 ' + 戳们[0] + '，而 /api/stamp 说 ' + s1.stamp +
       ' —— 那样页面会以为自己旧了、反复刷新')
   }
   /* ============================================================
      **发出去的那份，内联脚本必须编译得过。**
      ------------------------------------------------------------
      用户报的「脚本错误 / return not in function」就是这个 ——
      服务端改写 `?v=` 的时候把内联脚本剪断了，正则没闭合，
      整个内联脚本作废（所以自动刷新也没了）。

      **光看「换了没有」不够，得真编译一遍。**
      ============================================================ */
   /* ============================================================
      切「内联脚本段」：先剥掉 `type="text/plain"` 的运行时块，再按标签切
      ------------------------------------------------------------
      **真正的修法在源码侧**：运行时块里装的是十几个模块的源码，谁在注释里
      写一个标签字面量，按标签切段的取法就会把半句注释当成一段脚本
      （`格式规范.js` 那条「缺的是页面里那一行 script 标签」踩过一次，
      已经改成不带尖括号的写法）。这里是**兜底**。

      顺便记住：这条要连服务，快组（checkfast）跑不到它 ——
      它此前一直没红，不是没事，是没被跑到。
      ============================================================ */
   const 取脚本 = (页文) => [...String(页文)
     .replace(/<script[^>]*type="text\/plain"[^>]*>[\s\S]*?<\/script>/g, '')
     .matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
   const 段们 = 取脚本(h)
   if (!段们.length) throw new Error('index.html 里没有内联脚本 —— 那多半是正则没匹配上')
   const { default: vm } = await import('node:vm')
   for (let i = 0; i < 段们.length; i++) {
     try { new vm.Script(段们[i], { filename: 'index.html 内联' + (i + 1) }) }
     catch (e) {
       throw new Error('服务端发出去的内联脚本第 ' + (i + 1) + ' 段编译不过：' +
         ((e && e.message) || e) + ' —— 多半是改写 ?v= 的时候剪断了它')
     }
   }
 })

 await T('同一张卡导两遍，不许变成两份', async () => {
   /* ============================================================
      **用户报的就是这个：「那张卡 680 条里 338 条重复」。**
      ------------------------------------------------------------
      根因：导入落盘时那条 `(e.原id && !已用id[e.原id]) ? e.原id : newId()`
      —— id 撞了就换一个新号**照样写**。同一张卡导第二次，
      每条都换号重写一遍，标题被改成「xx（导入2）」。
      （正则 concat、开场白 push，同样翻倍。）

      **所以这条要钉的是「条目数不变」，不是「标题不重复」** ——
      标题会被改名，所以从标题看不出重复（我第一次就是这么被骗过去的：
      破坏验证时看到「重复标题 0 个」还以为没事，其实条目从 16 变成了 32）。
      ============================================================ */
   /* ============================================================
      **动过什么就原样还原什么。**
      ------------------------------------------------------------
      这条测试如果**失败**（或者被 120 秒掐死），它导进去的那份就留下了：
      实测开场白从 4 段涨到 8 段，而且再跑一次变 16 段 —— 越滚越多。
      和边上那条老测试一个道理（它当初往 tidewatch 里留了 10 条开场白）。
      ============================================================ */
   const 恢复 = await 保存自导入状态()
    try {
    const 前 = await (await fetch(BASE + '/api/state')).json()
    const exp = await (await fetch(BASE + '/api/export')).json()
    const 卡里条目数 = JSON.parse(exp.card.setting_library).versions[0].entries
      .filter(function (e) { return e.kind !== 'opening' }).length
    const c = await (await fetch(BASE + '/api/import', { method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ card: exp.card, commit: true, 到哪: '当前工程' }) })).json()
    if (!c.ok) throw new Error('导入失败：' + c.error)
    const 后 = await (await fetch(BASE + '/api/state')).json()
    if (后.entries.length !== 前.entries.length) {
      throw new Error('同一张卡导第二遍，条目从 ' + 前.entries.length + ' 变成了 ' + 后.entries.length +
        ' —— 重复了（这就是那 338 条）')
    }
    if (c.written) throw new Error('明明一条都不该写，却写了 ' + c.written + ' 条')
    if (!c.跳过 || c.跳过.条目 !== 卡里条目数) {
      throw new Error('跳过的条数没报对：卡里 ' + 卡里条目数 + ' 条，报的是 ' +
        JSON.stringify(c.跳过) + ' —— 不说清楚，作者只会以为没导进去')
    }
    /* 正则和开场白也不能翻倍。
       **导完之后重新导出一遍来比条数** —— 只看接口报的「跳过」不够：
       那是工具自己说的；重新导出是真从盘上读回来的。 */
    if (c.跳过.正则 === undefined || c.跳过.开场白 === undefined) {
      throw new Error('正则/开场白的跳过数没报出来：' + JSON.stringify(c.跳过))
    }
    const exp2 = await (await fetch(BASE + '/api/export')).json()
    const 正1 = (exp.card.regex_rules || []).length, 正2 = (exp2.card.regex_rules || []).length
    if (正2 !== 正1) throw new Error('正则从 ' + 正1 + ' 条变成 ' + 正2 + ' 条 —— 导第二遍时又拼进去一遍')
    /* **数的是「开场白段数」，不是「开场白条目数」** —— 后者永远是 1。
       第一版就是那么写的，于是「去掉开场白的跳过」这个破坏验证**没抓到**。 */
    const 开场段数 = function (x) {
      return JSON.parse(x.card.setting_library).versions[0].entries
        .filter(function (e) { return e.kind === 'opening' })
        .reduce(function (a, e) { return a + (e.opening_messages || []).length }, 0)
    }
    const 开1 = 开场段数(exp), 开2 = 开场段数(exp2)
    if (!开1) throw new Error('这个工程一段开场白都没有 —— 这条用例测不到东西')
    if (开2 !== 开1) throw new Error('开场白从 ' + 开1 + ' 段变成 ' + 开2 + ' 段 —— 导第二遍时又推了一遍')
    } finally {
      /* ============================================================
         **收尾：条目、开场白、正则三份都还原。**
         ------------------------------------------------------------
         这里必须是 finally —— 第一版写成「断言之后按顺序执行」，
         于是断言一抛后面一行都不跑。实测：破坏验证跑完，样本工程的
         开场白从 4 段变成 8 段，再跑一次变 16 段，越滚越多。
         **一个测试不该在卡里留东西。**
         ============================================================ */
      await 恢复()
    }
  })

  /* ============================================================
     **规模：一次导几千条不能变成 n²。**
     ------------------------------------------------------------
     实测（《绝区零》5312 条世界书）：导入跑到 5 分钟还没完，被超时杀掉。

     根因：每条要 walk(ENTRIES) **两遍**（nextShort 一遍、
     writeEntry 里的 findFile 又一遍），每遍把每个文件读出来解析。
     写第 k 条时要扫 k 个文件 → 约 n² 次文件读。
     5312 条 ≈ 5600 万次。修完 5312 条 **2.2 秒**。

     这条测试用 600 条，预算给得很宽（**15 秒**）：
       · 走快路：约 0.3 秒 —— 绿
       · 退回 n²：约 30 秒 —— 红

     为什么不测「几毫秒」：那会把一台慢机器的正常表现判成失败。
     要抓的是「**复杂度变了**」，不是「快了几微秒」。

     **导到新工程里去测** —— 一个字节都不碰当前这张卡。
     ============================================================ */
  await T('规模：一次导 600 条要在预算内跑完（别退化成 n²）', async () => {
    const fsMod = await import('node:fs')
    const pathMod = await import('node:path')
    const 我 = await (await fetch(BASE + '/api/state')).json()
    const 根 = 我.project ? pathMod.dirname(我.project) : pathMod.join(process.cwd(), 'projects')
    /* 拿这个工程导出的真卡当模板 —— 不自己造形状，免得造得不真 */
    const exp = await (await fetch(BASE + '/api/export')).json()
    const 卡 = exp.card
    if (!卡 || !卡.setting_library) throw new Error('导不出卡，测不了')
    const 库 = JSON.parse(卡.setting_library)
    const 版 = (库.versions || [])[0]
    if (!版 || !(版.entries || []).length) throw new Error('导出的卡里一条设定都没有，测不了')

    /* 拿模板那条复制出 600 条，标题各不相同（免得撞名逻辑干扰计数） */
    const 样板 = 版.entries.filter(function (e) { return e.kind !== 'opening' })[0] || 版.entries[0]
    const 要数 = 600
    const 条们 = []
    for (let i = 0; i < 要数; i++) {
      const 条 = JSON.parse(JSON.stringify(样板))
      条.title = '__规模自检' + String(i).padStart(4, '0')
      条.id = '__规模自检_' + i
      /* 内容留短一点 —— 这条测的是**条数**，不是字节数 */
      条.content = { mode: 'plain_text', role: 'standard', text: '正文 ' + i }
      条们.push(条)
    }
    版.entries = 条们
    const 假卡 = JSON.parse(JSON.stringify(卡))
    假卡.setting_library = JSON.stringify(库)
    const 名牌 = '__规模自检__' + Date.now().toString(36)
    if (假卡.character) 假卡.character.name = 名牌

    let 工程名 = '', 项名 = ''
    try {
      const t0 = Date.now()
      const 果 = await (await fetch(BASE + '/api/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ card: 假卡, commit: true, 到哪: '新工程' })
      })).json()
      const 秒 = (Date.now() - t0) / 1000
      if (!果.ok) throw new Error('导入报错了：' + 果.error)
      工程名 = String(果.工程 || '')
      if (!工程名) throw new Error('没报出新建的工程名')
      if (果.written !== 要数) throw new Error('该写 ' + 要数 + ' 条，实际 ' + 果.written + ' 条')

      /* 落盘也要真对得上 —— 快路最容易出的事是「快是快了，少写几条」 */
      const 条目录 = pathMod.join(根, 工程名, 'vault', 'entries')
      const 文件们 = []
      const 走 = function (d) {
        for (const f of fsMod.readdirSync(d, { withFileTypes: true })) {
          const q = pathMod.join(d, f.name)
          if (f.isDirectory()) 走(q); else if (/\.md$/.test(f.name)) 文件们.push(f.name)
        }
      }
      走(条目录)
      if (文件们.length !== 要数) throw new Error('接口说写了 ' + 要数 + ' 条，盘上只有 ' + 文件们.length + ' 个文件')
      /* 编号不许重 —— 索引发号最怕的就是撞号 */
      const 号 = 文件们.map(function (f) { return (/^([IEC]\d+)-/.exec(f) || [])[1] }).filter(Boolean)
      if (new Set(号).size !== 号.length) {
        throw new Error('编号撞了：' + 号.length + ' 个文件只有 ' + new Set(号).size + ' 个不同编号')
      }

      if (秒 > 15) {
        throw new Error('导 ' + 要数 + ' 条用了 ' + 秒.toFixed(1) + ' 秒（预算 15 秒）。' +
          '多半是「每个文件都全盘扫一遍」那条老路回来了 —— ' +
          '查 nextShort 有没有收到索引、writeEntry 有没有传「新的」。')
      }

      const 删 = await (await fetch(BASE + '/api/delete-project', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 工程名, 确认: true }) })).json()
      const 项 = (删.删掉的 || []).filter(function (x) { return x.名字 === 工程名 })[0]
      项名 = 项 ? 项.项 : ''
      工程名 = ''
    } finally {
      try {
        if (工程名) {
          const 删 = await (await fetch(BASE + '/api/delete-project', { method: 'POST',
            headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 工程名, 确认: true }) })).json()
          const 项 = (删.删掉的 || []).filter(function (x) { return x.名字 === 工程名 })[0]
          if (项) 项名 = 项.项
        }
      } catch (e) {}
      try { if (项名) await fetch(BASE + '/api/delete-project', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 项: 项名 }) }) } catch (e) {}
      try { if (工程名) fsMod.rmSync(pathMod.join(根, 工程名), { recursive: true, force: true }) } catch (e) {}
    }
  })

  /* ============================================================
     **「这条是从哪儿来的」真的写进文件了吗。**
     ------------------------------------------------------------
     这个字段原来是**死的**：写入端在写、读的那头没接，
     所以它到不了界面（用户的原话是「分不清哪些是导进来的」）。

     **导到一个新工程里去测** —— 一个字节都不碰当前这张卡。
     测完把那个工程删掉、抹掉。
     ============================================================ */
  await T('来源标记：导进来的会连版本和时间一起写进文件', async () => {
    const fsMod = await import('node:fs')
    const pathMod = await import('node:path')
    const 我 = await (await fetch(BASE + '/api/state')).json()
    const 根 = 我.project ? pathMod.dirname(我.project) : pathMod.join(process.cwd(), 'projects')
    /* 拿这个工程导出的一张真卡当素材 —— 不自己造，免得造得不真 */
    const 源卡 = (await (await fetch(BASE + '/api/export')).json()).card
    if (!源卡) throw new Error('导不出卡，测不了')
    const 名牌 = '__来源自检__' + Date.now().toString(36)
    if (源卡.character) 源卡.character.name = 名牌
    let 工程名 = '', 项名 = ''
    try {
      const 果 = await (await fetch(BASE + '/api/import', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ card: 源卡, commit: true, 到哪: '新工程' })
      })).json()
      if (!果.ok) throw new Error('导入报错了：' + 果.error)
      工程名 = String(果.工程 || '')
      if (!工程名) throw new Error('没报出新建的工程名')
      const 条目录 = pathMod.join(根, 工程名, 'vault', 'entries')
      const 文件们 = []
      const 走 = function (d) {
        for (const f of fsMod.readdirSync(d, { withFileTypes: true })) {
          const p = pathMod.join(d, f.name)
          if (f.isDirectory()) 走(p)
          else if (/\.md$/.test(f.name)) 文件们.push(p)
        }
      }
      走(条目录)
      if (!文件们.length) throw new Error('导进新工程，却一条条目都没落盘')
      const 没有 = [], 不是记录 = [], 版本不对 = []
      for (const p of 文件们) {
        const 文 = fsMod.readFileSync(p, 'utf8')
        const 块 = /^---\r?\n([\s\S]*?)\r?\n---/.exec(文)
        const fm = 块 ? 块[1] : ''
        const 名 = pathMod.basename(p)
        if (fm.indexOf('_from:') < 0) { 没有.push(名); continue }
        /* **得是记录，不是光字符串。** 光字符串是老数据的形状，
           新导的必须有版本和时间 —— 那正是这次要补的东西。 */
        if (!/^\s+src:\s*\S/m.test(fm) || fm.indexOf('_from: ElecKoi') >= 0) {
          不是记录.push(名 + '（' + (/^_from:.*/m.exec(fm) || [''])[0].slice(0, 30) + '）')
          continue
        }
        const 版 = /^\s+ver:\s*(\S+)/m.exec(fm)
        if (!版 || 版[1] !== 我.版本) 版本不对.push(名 + '：' + (版 ? 版[1] : '没有 ver'));
        if (!/^\s+at:\s*\S/m.test(fm)) 没有.push(名 + '（没有时间）');
      }
      if (没有.length) throw new Error('这些条目没写来源：' + 没有.slice(0, 3).join('、') + '（共 ' + 没有.length + ' 条）')
      if (不是记录.length) throw new Error('来源写成了光字符串（新数据该带版本和时间）：' + 不是记录.slice(0, 3).join('、'))
      if (版本不对.length) throw new Error('版本号不对（该是 ' + 我.版本 + '）：' + 版本不对.slice(0, 3).join('、'))
      /* 落进回收站的是「移走」，不是抹掉 —— 下面 finally 里抹掉 */
      const 删 = await (await fetch(BASE + '/api/delete-project', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 工程名, 确认: true }) })).json()
      const 项 = (删.删掉的 || []).filter(function (x) { return x.名字 === 工程名 })[0]
      项名 = 项 ? 项.项 : ''
      工程名 = ''
    } finally {
      /* **一定要收干净。** 造出来的工程、回收站里那一份，一样都不许留。 */
      try {
        if (工程名) {
          const 删 = await (await fetch(BASE + '/api/delete-project', { method: 'POST',
            headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 名字: 工程名, 确认: true }) })).json()
          const 项 = (删.删掉的 || []).filter(function (x) { return x.名字 === 工程名 })[0]
          if (项) 项名 = 项.项
        }
      } catch (e) {}
      try {
        if (项名) await fetch(BASE + '/api/delete-project', { method: 'PUT',
          headers: { 'content-type': 'application/json' }, body: JSON.stringify({ 项: 项名 }) })
      } catch (e) {}
      try { if (工程名) fsMod.rmSync(pathMod.join(根, 工程名), { recursive: true, force: true }) } catch (e) {}
    }
  })

  /* ============================================================
     **媒体 manifest：读 / 写 / 校验护栏 / 旧登记迁移 / 坏文件不崩。**
     ------------------------------------------------------------
     P25 B 方案：manifest 是媒体库唯一真源，存在工程 vault/media/manifest.json。
     这几条会**真的写这份文件**，所以先备份、最后无论对错都还原 ——
     一个测试不该在卡里留垃圾，也不该把已有的媒体库冲掉。
     迁移那两条要往 vault/card.json 塞一份旧「素材登记」当夹具，同样还原。
     ============================================================ */
  {
    const st = { 路: '', 卡路: '', 原: null, 卡原: null, 就绪: false }
    const 备好 = async () => {
      const 目 = await (await fetch(BASE + '/api/state')).json()
      if (!目.vault || !目.project) throw new Error('state 没给 project / vault 目录，测不了媒体 manifest')
      st.路 = p0.join(目.vault, 'media', 'manifest.json')
      st.卡路 = p0.join(目.vault, 'card.json')
      try { st.原 = fs0.readFileSync(st.路, 'utf8') } catch (e) { st.原 = null }
      try { st.卡原 = fs0.readFileSync(st.卡路, 'utf8') } catch (e) { st.卡原 = null }
      fs0.rmSync(st.路, { force: true })
      fs0.rmSync(st.路 + '.tmp', { force: true })
      st.就绪 = true
    }
    const 还原 = () => {
      if (!st.就绪) return
      try {
        if (st.原 === null) {
          fs0.rmSync(st.路, { force: true })
          fs0.rmSync(st.路 + '.tmp', { force: true })
          try { fs0.rmdirSync(p0.dirname(st.路)) } catch (e) {}   /* 只删空目录 */
        } else {
          fs0.mkdirSync(p0.dirname(st.路), { recursive: true })
          fs0.writeFileSync(st.路, st.原, 'utf8')
        }
      } catch (e) {}
      try {
        if (st.卡原 === null) fs0.rmSync(st.卡路, { force: true })
        else fs0.writeFileSync(st.卡路, st.卡原, 'utf8')
      } catch (e) {}
    }
    const GET媒体 = async () => await (await fetch(BASE + '/api/media-manifest')).json()
    const POST媒体 = async (体) => await (await fetch(BASE + '/api/media-manifest', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(体)
    })).json()
    const 样例 = () => ({
      format: 'eleckoi.media-manifest', version: 1,
      条目: [{ id: 'm1', code: '#B1', 名称: '旧校舍', 类别: '背景', 类型: 'file',
        文件: 'vault/media/背景_旧校舍.png', 用途: '背景_旧校舍', 体积: 1024 }]
    })
    const 有旧登记 = () => {
      try { return !!(JSON.parse(st.卡原 || '{}').素材登记) } catch (e) { return false }
    }
    try {
      await T('媒体 manifest：准备（备份现场，测完还原）', 备好)

      await T('媒体 manifest：没有文件时 GET 说「还没有」、形状齐全', async () => {
        if (!st.就绪) throw new Error('现场没备份好（见上一条）')
        const j = await GET媒体()
        if (j.ok !== true) throw new Error('GET 该 ok：' + JSON.stringify(j).slice(0, 120))
        if (j.有 !== false) throw new Error('没有文件时 有 该是 false，实际 ' + JSON.stringify(j.有))
        if (j.路径 !== 'vault/media/manifest.json') throw new Error('返回的路径不对：' + JSON.stringify(j.路径))
        if (!j.清单 || j.清单.format !== 'eleckoi.media-manifest') throw new Error('清单格式不对：' + JSON.stringify(j.清单 && j.清单.format))
        if (!Array.isArray(j.清单.条目) || j.清单.条目.length) throw new Error('空工程该给空条目数组')
        if (!j.统计 || j.统计.条数 !== 0) throw new Error('统计不对：' + JSON.stringify(j.统计))
        if (!j.校验 || j.校验.ok !== true || (j.校验.错误 || []).length) throw new Error('空清单不该有校验错误：' + JSON.stringify(j.校验))
        if (!有旧登记() && j.迁移 !== null) throw new Error('这张卡没有旧「素材登记」，迁移该是 null：' + JSON.stringify(j.迁移).slice(0, 100))
      })

      await T('媒体 manifest：合法清单 POST 真落盘、GET 回来一致（原子写不留 .tmp）', async () => {
        if (!st.就绪) throw new Error('现场没备份好（见上一条）')
        const 存 = await POST媒体({ 清单: 样例() })
        if (!存.ok) throw new Error('合法清单被拒：' + (存.错误 || []).join('；'))
        if (存.路径 !== 'vault/media/manifest.json') throw new Error('返回路径不对：' + JSON.stringify(存.路径))
        if (!fs0.existsSync(st.路)) throw new Error('说存好了，盘上没有 vault/media/manifest.json')
        if (fs0.existsSync(st.路 + '.tmp')) throw new Error('留下了 .tmp —— 原子写没收尾')
        const 盘 = JSON.parse(fs0.readFileSync(st.路, 'utf8'))
        if (盘.format !== 'eleckoi.media-manifest' || !Array.isArray(盘.条目) || 盘.条目.length !== 1) throw new Error('盘上的内容不对：' + JSON.stringify(盘).slice(0, 120))
        if (!存.清单 || 存.清单.条目[0].code !== '#B1') throw new Error('代号被改坏了：' + JSON.stringify(存.清单 && 存.清单.条目[0] && 存.清单.条目[0].code))
        const 回 = await GET媒体()
        if (回.有 !== true) throw new Error('文件写了，GET 还说没有')
        if (!回.统计 || 回.统计.条数 !== 1) throw new Error('GET 统计不对：' + JSON.stringify(回.统计))
        if (回.清单.条目[0].文件 !== 'vault/media/背景_旧校舍.png') throw new Error('GET 回来的文件路径对不上')
        if (!回.校验.ok) throw new Error('合法清单校验不该报错：' + JSON.stringify(回.校验).slice(0, 150))
      })

      await T('媒体 manifest：校验不过绝不写盘（超 20MB / 代号重复）', async () => {
        if (!st.就绪) throw new Error('现场没备份好（见上一条）')
        const 前 = fs0.readFileSync(st.路, 'utf8')
        const 大 = { format: 'eleckoi.media-manifest', version: 1, 条目: [{ id: 'm9', code: '#B9',
          名称: '超大图', 类别: '背景', 类型: 'file', 文件: 'vault/media/背景_超大图.png',
          用途: '背景_超大图', 体积: 21 * 1024 * 1024 }] }
        const 存1 = await POST媒体({ 清单: 大 })
        if (存1.ok !== false) throw new Error('单个文件超过 20MB 竟然让存了')
        if (!(存1.错误 || []).some(x => String(x).indexOf('20MB') >= 0)) throw new Error('拒绝理由里没提 20MB：' + JSON.stringify(存1.错误).slice(0, 150))
        const 重 = { format: 'eleckoi.media-manifest', version: 1, 条目: [
          { id: 'm1', code: '#B9', 名称: '测甲', 类别: '背景', 类型: 'file', 文件: 'vault/media/背景_测甲.png', 用途: '背景_测甲', 体积: 1024 },
          { id: 'm2', code: '#B9', 名称: '测乙', 类别: '背景', 类型: 'file', 文件: 'vault/media/背景_测乙.png', 用途: '背景_测乙', 体积: 1024 }
        ] }
        const 存2 = await POST媒体({ 清单: 重 })
        if (存2.ok !== false) throw new Error('代号重复竟然让存了')
        if (!(存2.错误 || []).some(x => String(x).indexOf('代号重复') >= 0)) throw new Error('拒绝理由里没提代号重复：' + JSON.stringify(存2.错误).slice(0, 150))
        if (fs0.readFileSync(st.路, 'utf8') !== 前) throw new Error('被拒的请求改动了磁盘上的 manifest —— 校验不过绝不能写盘')
      })

      await T('媒体 manifest：没有旧登记时「迁移」要明确拒绝、不写盘', async () => {
        if (!st.就绪) throw new Error('现场没备份好（见上一条）')
        if (有旧登记()) return   /* 这张卡本来就有旧登记：这条没意义，下面迁移那条照样测 */
        const 前 = fs0.readFileSync(st.路, 'utf8')
        const 存 = await POST媒体({ 动作: '迁移旧登记' })
        if (存.ok !== false) throw new Error('没有旧登记竟然迁移成功')
        if (!(存.错误 || []).some(x => String(x).indexOf('没有旧「素材登记」') >= 0)) throw new Error('拒绝理由不对：' + JSON.stringify(存.错误).slice(0, 150))
        if (fs0.readFileSync(st.路, 'utf8') !== 前) throw new Error('被拒的迁移改动了磁盘上的 manifest')
      })

      await T('媒体 manifest：旧「素材登记」迁移（GET 只算不写 → POST 动作才落盘）', async () => {
        if (!st.就绪) throw new Error('现场没备份好（见上一条）')
        let 卡 = {}
        try { 卡 = JSON.parse(fs0.readFileSync(st.卡路, 'utf8')) } catch (e) { 卡 = {} }
        卡.素材登记 = { format: 'eleckoi.asset-registry', version: 1,
          条目: [{ 用途: '背景_旧校舍', 文件: 'vault/media/背景_旧校舍.png', 说明: '自检迁移用' }] }
        fs0.mkdirSync(p0.dirname(st.卡路), { recursive: true })
        fs0.writeFileSync(st.卡路, JSON.stringify(卡, null, 2), 'utf8')
        fs0.rmSync(st.路, { force: true })
        const 干 = await GET媒体()
        if (干.有 !== false) throw new Error('文件不在时 有 该是 false')
        if (干.迁移 === null || !干.迁移.报告) throw new Error('有旧登记，GET 该给 dry-run 迁移报告')
        if (干.迁移.报告.迁移 !== 1) throw new Error('dry-run 该算出 1 条，实际 ' + JSON.stringify(干.迁移.报告.迁移))
        if (fs0.existsSync(st.路)) throw new Error('GET 只是 dry-run，居然把文件写了 —— 只算不写')
        const 存 = await POST媒体({ 动作: '迁移旧登记' })
        if (!存.ok) throw new Error('迁移动作失败：' + (存.错误 || []).join('；'))
        if (!存.迁移 || 存.迁移.迁移 !== 1) throw new Error('迁移报告不对：' + JSON.stringify(存.迁移 && 存.迁移.迁移))
        if (!fs0.existsSync(st.路)) throw new Error('迁移说成功，盘上没有 vault/media/manifest.json')
        const 回 = await GET媒体()
        if (回.有 !== true || !回.统计 || 回.统计.条数 !== 1) throw new Error('迁移后 GET 不对：' + JSON.stringify(回.统计))
        const 条 = 回.清单.条目[0]
        if (条.用途 !== '背景_旧校舍' || 条.文件 !== 'vault/media/背景_旧校舍.png') throw new Error('迁移出来的条目不对：' + JSON.stringify(条).slice(0, 160))
      })

      await T('媒体 manifest：文件坏了不许崩（ok:true，原因放进 校验.错误）', async () => {
        if (!st.就绪) throw new Error('现场没备份好（见上一条）')
        fs0.mkdirSync(p0.dirname(st.路), { recursive: true })
        fs0.writeFileSync(st.路, '这不是 manifest 的 JSON {{{', 'utf8')
        const r = await fetch(BASE + '/api/media-manifest')
        if (!r.ok) throw new Error('坏文件把接口打成了 HTTP ' + r.status)
        const j = await r.json()
        if (j.ok !== true) throw new Error('坏文件该回 ok:true（提醒放在校验里），实际 ' + JSON.stringify(j).slice(0, 120))
        if (!j.校验 || !(j.校验.错误 || []).length) throw new Error('校验.错误 里没说明文件坏在哪')
        if (!(j.校验.错误 || []).some(x => String(x).indexOf('manifest 读不出来') >= 0)) throw new Error('错误里没说是 manifest 读不出来：' + JSON.stringify(j.校验.错误).slice(0, 150))
        if (!j.清单 || !Array.isArray(j.清单.条目) || j.清单.条目.length) throw new Error('坏文件时该回空清单')
      })
    } finally {
      还原()
    }
  }

  /* ============================================================
     **媒体上传：视频（mp4）能传、text html 这类一律拒。**
     ------------------------------------------------------------
     P2 媒体库要直传视频，可 /api/media 的 dataURL 白名单原来只收
     image/audio —— 前端传 mp4 被拒。修完这里钉两条：
       · video/mp4 能落盘，扩展名按 MIME 给 .mp4；
       · 白名单没放开：text html / svg 这类仍然 400（别给自己开 XSS 口子）。
     传完把文件删掉，不给工程留垃圾。
     ============================================================ */
  await T('媒体上传：视频 mp4 能传，落盘扩展名是 .mp4', async () => {
    const 视频 = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDE='
    const 原字节 = Buffer.from(视频.slice(视频.indexOf(',') + 1), 'base64')
    const 发 = await fetch(BASE + '/api/media', { method: 'POST',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dataUrl: 视频, name: '自检视频.mp4' }) })
    if (!发.ok) throw new Error('传视频回了 HTTP ' + 发.status + '（视频白名单没加？）')
    const j = await 发.json()
    if (!j.ok) throw new Error('传视频被拒：' + j.error)
    if (!String(j.path || '').endsWith('.mp4')) throw new Error('落盘扩展名不是 .mp4：' + j.path)
    const 我 = await (await fetch(BASE + '/api/state')).json()
    const 文件 = p0.join(我.project, j.path)
    try {
      if (!fs0.existsSync(文件)) throw new Error('接口说存好了，盘上没有：' + 文件)
      const 大 = fs0.statSync(文件).size
      if (大 !== 原字节.length) throw new Error('落盘字节数不对：' + 大 + ' != ' + 原字节.length)
    } finally {
      try { fs0.unlinkSync(文件) } catch (e) {}
    }
  })

  await T('媒体上传：text html / svg 这类一律拒（白名单不能放开）', async () => {
    const 坏们 = [
      'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
      'data:image/svg+xml;base64,PHN2Zy8+'
    ]
    for (const 坏 of 坏们) {
      const r = await fetch(BASE + '/api/media', { method: 'POST',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dataUrl: 坏, name: 'x' }) })
      if (r.status !== 400) throw new Error('该 400，实际 ' + r.status + '：' + 坏.slice(0, 30))
      const j = await r.json()
      if (j.ok !== false) throw new Error('该拒绝却 ok：' + 坏.slice(0, 30))
    }
  })

  /* ============================================================
     **普通卡导出也要接媒体 manifest（P25 · P2 后段）。**
     ------------------------------------------------------------
     媒体库的真源是 vault/media/manifest.json；galgame 那条链（编译.mjs）
     早就按它生成代号规则了，普通卡的 exportCard 原来还只认条目挂的附件 ——
     媒体库里登记的东西进不了普通卡。这几条钉四件事：
       ① 条目正文里**引用到的**代号真的生成了规则（id = mdc-<代号小写>）；
       ② 规则里的 src 是**本机能打开的地址**（不看字符串，真 GET 一次）；
       ③ 没被引用的代号**不生成**（引用即生成，和编译链一个口径）；
       ④ 没有媒体库 → 一条 mdc- 规则都不加，其余正则一字不变（老工程行为不变）。

     **不碰作者的条目**：代号引用写进一条临时条目（/api/create 建，跑完
     连回收站里那份一起清）。会临时写 vault/media/manifest.json —— 先备份，
     无论对错都还原；那张 1×1 PNG 也一样删掉。
     ============================================================ */
  {
    const 场 = { manifest路: '', 原清单: null, 条目short: '', 上传路: '', 文件: '', 就绪: false }
    const 代号 = '#B1'
    const 未用 = '#C9'
    const 标 = '自检·媒体导出'
    const 写清单 = async () => await (await fetch(BASE + '/api/media-manifest', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 清单: { format: 'eleckoi.media-manifest', version: 1, 条目: [
        { id: 'm1', code: 代号, 名称: '自检导出', 类别: '背景', 类型: 'file',
          文件: 场.文件, 用途: '背景_自检导出', 体积: 1024 },
        { id: 'm2', code: 未用, 名称: '自检未用', 类别: 'CG', 类型: 'file',
          文件: 场.文件, 用途: 'CG_自检未用', 体积: 1024 }
      ] } })
    })).json()
    const 导出规则 = async () => {
      const j = await (await fetch(BASE + '/api/export')).json()
      if (!j || j.ok !== true || !j.card) throw new Error('导出接口没给卡：' + JSON.stringify(j).slice(0, 120))
      return Array.isArray(j.card.regex_rules) ? j.card.regex_rules : []
    }
    const 备好 = async () => {
      const 目 = await (await fetch(BASE + '/api/state')).json()
      if (!目.vault || !目.project) throw new Error('state 没给 project / vault 目录，测不了导出接媒体')
      场.manifest路 = p0.join(目.vault, 'media', 'manifest.json')
      try { 场.原清单 = fs0.readFileSync(场.manifest路, 'utf8') } catch (e) { 场.原清单 = null }
      /* ① 真素材：1×1 PNG 存进工程 media/ —— 地址能不能打开要真 GET，不靠字符串 */
      const 图 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
      const 发 = await (await fetch(BASE + '/api/media', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dataUrl: 图, name: '自检导出.png' }) })).json()
      if (!发.ok) throw new Error('传自检图片被拒：' + 发.error)
      场.文件 = String(发.path || '').replace(/\\/g, '/')
      if (!/^media\//.test(场.文件)) throw new Error('上传回来的路径不是 media/ 下：' + 发.path)
      场.上传路 = p0.join(目.project, 场.文件)
      /* ② 引用：真建一条条目，正文里写代号（导出只为被引用到的代号生成规则） */
      const 建 = await (await fetch(BASE + '/api/create', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ board: 'concept', sub: 'code', title: 标,
          body: '这条是自检写的，用来看普通卡导出有没有把媒体代号接上：' + 代号, digest: '自检用' }) })).json()
      if (!建.ok) throw new Error('建临时条目失败：' + JSON.stringify(建).slice(0, 120))
      场.条目short = 建.entry && 建.entry.short
      if (!场.条目short) throw new Error('建了条目却没回 short：' + JSON.stringify(建).slice(0, 120))
      场.就绪 = true
      const 存 = await 写清单()
      if (!存.ok) throw new Error('登记媒体被拒：' + (存.错误 || []).join('；'))
    }
    const 还原 = async () => {
      /* 临时条目：删掉，**回收站里那份也清**（不然每跑一次自检就在卡里留一件） */
      if (场.条目short) {
        try {
          const 删 = await (await fetch(BASE + '/api/delete', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ short: 场.条目short }) })).json()
          const 档 = 删 && 删.trash ? String(删.trash).split(/[\\/]/).pop() : ''
          if (档) await fetch(BASE + '/api/trash', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ 动作: '删掉', 文件: 档 }) })
        } catch (e) {}
      }
      try {
        if (场.manifest路) {
          if (场.原清单 === null) {
            fs0.rmSync(场.manifest路, { force: true })
            fs0.rmSync(场.manifest路 + '.tmp', { force: true })
            try { fs0.rmdirSync(p0.dirname(场.manifest路)) } catch (e) {}   /* 只删空目录 */
          } else {
            fs0.writeFileSync(场.manifest路, 场.原清单, 'utf8')
          }
        }
      } catch (e) {}
      try { if (场.上传路) fs0.rmSync(场.上传路, { force: true }) } catch (e) {}
    }
    try {
      await T('导出接媒体 manifest：准备（登记两条媒体 + 建一条写着代号的条目）', 备好)

      await T('导出接媒体 manifest：引用到的代号生成规则，src 对应角色前端里的实物', async () => {
        if (!场.就绪) throw new Error('准备那条没过（见上）')
        const 规 = await 导出规则()
        const r = 规.filter(function (x) { return x && x.id === 'mdc-' + 代号.slice(1).toLowerCase() })[0]
        if (!r) throw new Error('没有为 ' + 代号 + ' 生成规则 —— 普通卡导出还没接媒体 manifest（现有：' + 规.map(function (x) { return x.id }).join('、') + '）')
        if (r.display_only !== true || r.displayOnly !== true) throw new Error('媒体规则该是 display_only（只换显示、不进提示词）')
        if (!(r.targets || []).some(function (t) { return t === 'AiOutput' })) throw new Error('媒体规则该挂在 AiOutput 上：' + JSON.stringify(r.targets))
        if (!new RegExp(r.pattern).test('正文里提到 ' + 代号 + ' 就该换成图')) throw new Error('规则匹配不到代号本身：' + r.pattern)
        if (String(r.replacement).indexOf('data-code="' + 代号 + '"') < 0) throw new Error('替换出来的元素没带 data-code：' + String(r.replacement).slice(0, 140))
        const 址 = (/src="([^"]+)"/.exec(String(r.replacement)) || [])[1] || ''
        if (!/^assets\/(?:studio-)?media\/[^/]+\.png$/i.test(址)) throw new Error('src 应指向前端内的图片文件：' + 址)
        const { card } = await (await fetch(BASE + '/api/export')).json()
        const 项目 = card?.frontends?.projects.find(p => p.id === card.frontends.selectedProjectId)
        const 文件 = 项目?.files.find(f => f.path === 址)
        if (!文件 || !Buffer.from(文件.content,'base64').equals(fs0.readFileSync(场.上传路))) {
          throw new Error('前端素材和源文件不一致：' + 址)
        }
      })

      await T('导出接媒体 manifest：没被引用的代号不生成规则（引用即生成）', async () => {
        if (!场.就绪) throw new Error('准备那条没过（见上）')
        const 规 = await 导出规则()
        const 号 = 未用.slice(1).toLowerCase()
        const 多 = 规.filter(function (x) {
          return x && (x.id === 'mdc-' + 号 || String(x.replacement || '').indexOf(未用) >= 0)
        })
        if (多.length) throw new Error('没被引用的 ' + 未用 + ' 也生成了规则：' + 多.map(function (x) { return x.id }).join('、'))
        const 媒 = 规.filter(function (x) { return /^md(c|stop)-/.test(String(x && x.id)) })
        if (媒.length !== 1) throw new Error('该只有 1 条媒体规则（就是被引用那条），实际 ' + 媒.length + ' 条：' + 媒.map(function (x) { return x.id }).join('、'))
      })

      await T('导出接媒体 manifest：没有媒体库时一条 mdc- 规则都不加（老工程行为不变）', async () => {
        if (!场.就绪) throw new Error('准备那条没过（见上）')
        const 前 = (await 导出规则()).map(function (x) { return String(x && x.id) })
        fs0.rmSync(场.manifest路, { force: true })
        const 后 = (await 导出规则()).map(function (x) { return String(x && x.id) })
        const 剩 = 后.filter(function (id) { return /^mdc-|^mstop-/.test(id) })
        if (剩.length) throw new Error('没有媒体库却还在生成媒体规则：' + 剩.join('、'))
        const 该一样 = 前.filter(function (id) { return !/^mdc-|^mstop-/.test(id) })
        if (该一样.join('|') !== 后.join('|')) throw new Error('去掉媒体库之后，其它正则该一字不变：前 ' + 该一样.length + ' 条 / 后 ' + 后.length + ' 条')
      })
    } finally {
      await 还原()
    }
  }

  /* ============================================================
     **接口速查（task-23）：GET 只读 + 刷新后真的落盘。**
     ------------------------------------------------------------
     文件是 vault/接口速查.md（工具生成的，不是作者内容）。
     测完把「原来那份」放回去 / 原来没有就删掉 —— 不留测试残留。
     ============================================================ */
  await T('接口速查：GET /api/接口速查 回 markdown，带当前卡的变量名', async () => {
    const r = await fetch(BASE + '/api/接口速查')
    if (r.status !== 200) throw new Error('HTTP ' + r.status)
    const 类型 = String(r.headers.get('content-type') || '')
    if (类型.indexOf('text/markdown') < 0) throw new Error('类型不对：' + 类型)
    const 文 = await r.text()
    ;['AI 接口速查', '词条', '素材', '变量', 'EJS', '导图', '制作区', 'meta.接口', '正则', '前端运行时'].forEach((k) => {
      if (文.indexOf(k) < 0) throw new Error('返回的 markdown 里没有「' + k + '」')
    })
    const v = await (await fetch(BASE + '/api/variables')).json()
    const 变量们 = (v.vars && Array.isArray(v.vars.variables)) ? v.vars.variables : []
    if (变量们.length) {
      变量们.slice(0, 5).forEach((x) => {
        if (x && x.title && 文.indexOf(String(x.title)) < 0) throw new Error('没带当前卡的变量「' + x.title + '」')
      })
      if (文.indexOf(String(变量们[0].title)) < 0) throw new Error('当前卡的变量一个都没进去')
    }
  })

  await T('接口速查：刷新后写进 vault/接口速查.md，内容与 GET 一致（测完还原）', async () => {
    const st = await (await fetch(BASE + '/api/state')).json()
    const 路 = p0.join(String(st.vault), '接口速查.md')
    const 原来 = fs0.existsSync(路) ? fs0.readFileSync(路, 'utf8') : null
    try {
      const r = await fetch(BASE + '/api/接口速查', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
      })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const d = await r.json()
      if (!d.ok) throw new Error('刷新失败：' + (d.错 || d.error))
      if (!fs0.existsSync(路)) throw new Error('说刷新成功了，盘上没有 ' + 路)
      const 盘 = fs0.readFileSync(路, 'utf8')
      if (盘.indexOf('AI 接口速查') < 0) throw new Error('盘上那份不是接口速查：' + 盘.slice(0, 60))
      const 网 = await (await fetch(BASE + '/api/接口速查')).text()
      if (盘 !== 网) throw new Error('盘上和 GET 回来的不是同一份（保存后没重写 / GET 读了旧的？）')
    } finally {
      try {
        if (原来 === null) fs0.rmSync(路, { force: true })
        else fs0.writeFileSync(路, 原来, 'utf8')
      } catch (e) {}
    }
  })

  /* **上面那几条真的跑过了再说「通过」。**
     我第一版把测试插到了 else 分支里（「没有失败才走」那一支），
     于是它失败了也照样打印「接口全部通过」—— 静默失效。 */
  if (fails.length) {
  console.log(fails.join('\n'))
  process.exitCode = 1
} else {

    console.log('接口全部通过 —— state / update 校验 / runtime-card / 覆盖型护栏 / 撞名不误删')

  }
}
