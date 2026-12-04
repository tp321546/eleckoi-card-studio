#!/usr/bin/env node
/* ============================================================
   clearselftest.mjs · 「清空」和「工作数据」的自测
   ------------------------------------------------------------
   **为什么单独一个脚本，而且要拷一份工程。**

   清空是这界面上最危险的按钮 —— 按下去卡就没了。
   所以它必须有真测试；但真测试就意味着「真的清一遍」，
   不能拿作者的卡来试。

   做法：
     ① 把一个真工程整个拷成临时工程
     ② 给临时工程单起一个服务（自己的端口，不碰正跑着的那个）
     ③ 在那个工程上把整条路走完：
          打包 → 预演（不许动东西）
               → 不带确认令牌（不许清）
               → 带确认令牌（该清）
               → 拿刚才那个包覆盖还原（该一字不差）
     ④ 关服务、删临时工程

   **跑完不动任何真工程。** 中途失败也只脏那个临时目录。
   ============================================================ */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, rmSync, copyFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join, dirname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
/* ============================================================
   **从哪张卡拷一份来试「清空」。**
   ------------------------------------------------------------
   原来是 `yukata` —— 作者自己的一张卡。
   用户拍板「初始工程必须完全空白」之后，那些示例工程全删了。

   现在默认用那套检查的样本（`projects/.自检样本`）。
   `CLEAR_FROM=你的卡` 可以换。
   ============================================================ */
const { 挑被试 } = await import('./selfcheck-sample.mjs')
const 源工程名 = process.env.CLEAR_FROM || 挑被试(process.cwd())
const 源 = join(HERE, 'projects', 源工程名)
const 临时名 = '__cleartest__'
const 临时 = join(HERE, 'projects', 临时名)
const 端口 = Number(process.env.PORT || 7399)
const BASE = 'http://127.0.0.1:' + 端口

if (!existsSync(源)) {
  console.log('（找不到可当源的工程，跳过）')
  process.exitCode = 0
} else {
const 拷 = function (d, 到) {
  mkdirSync(到, { recursive: true })
  for (const f of readdirSync(d)) {
    if (f === '.trash' || f === 'runtime' || f.indexOf('.backup-') === 0) continue
    const p = join(d, f)
    if (statSync(p).isDirectory()) { 拷(p, join(到, f)); continue }
    copyFileSync(p, join(到, f))
  }
}
const 收 = function (d, 相, 收进) {
  for (const f of readdirSync(d)) {
    if (f === '.trash' || f === 'runtime' || f.indexOf('.backup-') === 0) continue
    /* **runtime-card.json 不算。**
       它是**算出来的**（每次保存都重新生成，带了时间戳）——
       打包那边也不收它。第一版这里没排掉，于是还原后报「不一样」，
       而其实还原是好的。（假警报和假通过一样费时间。） */
    if (f === 'runtime-card.json') continue
    /* **接口速查.md 也不算。** 它是保存工程后整份重写的派生物（带「生成于」时间），
       和工作数据包那边同一条口径；不排掉的话，还原一比字节就报「不一样」。 */
    if (f === '接口速查.md') continue
    const p = join(d, f)
    const 他 = 相 ? 相 + '/' + f : f
    if (statSync(p).isDirectory()) { 收(p, 他, 收进); continue }
    收进[他] = readFileSync(p)
  }
  return 收进
}

let 服务 = null
const fails = []
const T = async function (名, fn) {
  try { await fn(); console.log('  ✓ ' + 名) }
  catch (e) { fails.push(名 + '  →  ' + (e && e.message || e)); console.log('  ✗ ' + 名 + '  →  ' + (e && e.message || e)) }
}

try {
  rmSync(临时, { recursive: true, force: true })
  拷(源, 临时)
  const 原样 = 收(临时, '', {})
  const 原件数 = Object.keys(原样).length
  if (原件数 < 3) throw new Error('临时工程里只有 ' + 原件数 + ' 个文件 —— 拷失败了')

  服务 = spawn(process.execPath, [join(HERE, 'server.mjs'), '--no-open', '--project', 临时名],
    { stdio: 'ignore', env: Object.assign({}, process.env, { PORT: String(端口) }) })
  let 起来了 = false
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 500))
    try { const r = await fetch(BASE + '/api/state'); if (r.ok) { await r.text(); 起来了 = true; break } } catch {}
  }
  if (!起来了) throw new Error('临时服务起不来（端口 ' + 端口 + '）')

  /* ============================================================
     **动手之前，先确认自己在跟谁说话。**
     ------------------------------------------------------------
     这个脚本对 BASE 干的第一件破坏性的事就是 `/api/clear` ——
     **带确认令牌，一按下去那张卡就没了。**

     BASE 是 `http://127.0.0.1:` + (`process.env.PORT` || 7399)。
     所以只要环境里有个 PORT（或者这个端口被别的服务占着，
     而我们只检查了「有人应声」），这一整套就会**打在作者的卡上**：
       · 清空它
       · 再用刚才从**同一个地方**打出来的包覆盖还原
       · 于是「一字不差」那条断言照样过 —— 一路全绿，卡已经洗过一遍

     实测出过一次：tidewatch 被清空（留下了 clear 自动做的备份，
     靠那个备份才救回来）。所以现在**多一句确认**：
     问它「你是哪个工程」，名字对不上就立刻停。
     ============================================================ */
  const 谁 = await (await fetch(BASE + '/api/state')).json()
  const 它 = String(谁.project || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop()
  if (它 !== 临时名) {
    throw new Error('端口 ' + 端口 + ' 上跑的是「' + 它 + '」，不是临时工程「' + 临时名 + '」——' +
      '**停手，什么都不做。**（再往下就是 /api/clear，会清掉那张真卡）' +
      '　多半是环境里有 PORT，或者这个端口被别的服务占了。')
  }
  console.log('  · 确认过：端口 ' + 端口 + ' 上确实是临时工程「' + 它 + '」')

  const 问 = async function (路, 体) {
    const r = await fetch(BASE + 路, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(体 || {}) })
    return { 码: r.status, 果: await r.json() }
  }
  const 状态 = async function () { return await (await fetch(BASE + '/api/state')).json() }

  /* ---------- ① 打包 ---------- */
  let 包 = null
  await T('工作数据能打包，而且是个 zip', async function () {
    const r = await fetch(BASE + '/api/bundle')
    if (!r.ok) throw new Error('打包失败 HTTP ' + r.status)
    if ((r.headers.get('content-type') || '').indexOf('zip') < 0) throw new Error('给的不是 zip：' + r.headers.get('content-type'))
    包 = Buffer.from(await r.arrayBuffer())
    if (包[0] !== 0x50 || 包[1] !== 0x4b) throw new Error('不是 zip 开头（该是 PK）：' + 包[0] + ',' + 包[1])
    if (包.length < 500) throw new Error('包太小了（' + 包.length + ' 字节）')
  })

  /* ---------- ② 预演：报数，但一个字都不许写 ---------- */
  await T('预演列清单，而且不动任何东西', async function () {
    const 前 = await 状态()
    const { 果 } = await 问('/api/clear', { 工程: 临时名 })
    if (!果.预演) throw new Error('没走预演那条路')
    if (!果.统计 || !果.统计.设定) throw new Error('没报「会没掉什么」—— 那作者在放弃什么都不知道')
    if (果.统计.设定 !== 前.entries.length) {
      throw new Error('报的条数（' + 果.统计.设定 + '）和实际（' + 前.entries.length + '）对不上')
    }
    const 后 = await 状态()
    if (后.entries.length !== 前.entries.length) throw new Error('预演把东西动了 —— 它只能看不能碰')
  })

  /* ---------- ③ 没有确认令牌 → 不许清 ---------- */
  await T('不带确认令牌，不许清', async function () {
    for (const 体 of [{}, { 确认: '是' }, { 确认: 1 }, { 确认: false }, { 确认: null }]) {
      const { 果 } = await 问('/api/clear', Object.assign({ 工程: 临时名 }, 体))
      if (!果.预演) throw new Error('传 ' + JSON.stringify(体) + ' 就真清了 —— 手滑一次卡就没了')
    }
    const 后 = await 状态()
    if (!后.entries.length) throw new Error('条目被清了')
  })

  /* ---------- ③.5 报错名字 → 一个字节都不许动 ---------- */
  await T('报的工程名不对，就不许清', async function () {
    const 前 = await 状态()
    for (const 谁 of ['', 'tidewatch', '随便什么', '__cleartest__错']) {
      const { 果 } = await 问('/api/clear', { 确认: true, 工程: 谁 })
      if (果.预演 || 果.ok) {
        throw new Error('报「' + 谁 + '」居然就清了 —— 那「说清你动的是哪张」这道门是假的')
      }
    }
    const 后 = await 状态()
    if (后.entries.length !== 前.entries.length) {
      throw new Error('被拒之后条目还是变了：' + 前.entries.length + ' → ' + 后.entries.length)
    }
  })


  /* ---------- ④ 真清 ---------- */
  let 备份名 = ''
  await T('带确认令牌就清，而且先备份', async function () {
    const { 果 } = await 问('/api/clear', { 确认: true, 工程: 临时名 })
    if (!果.ok) throw new Error('清失败：' + 果.error)
    if (!果.备份) throw new Error('没说备份在哪 —— 真出事了作者找不到')
    备份名 = 果.备份
    if (!existsSync(join(临时, 备份名))) throw new Error('说要备份，但目录不在：' + 果.备份)
    const 后 = await 状态()
    if (后.entries.length !== 0) throw new Error('清完还有 ' + 后.entries.length + ' 条')
    const v = await (await fetch(BASE + '/api/variables')).json()
    const vv = ((v.vars && v.vars.variables) || [])
    if (vv.length) throw new Error('变量没清：' + vv.length + ' 个')
  })

  /* ---------- ⑤ 从包里还原 ---------- */
  await T('拿刚才那个包覆盖还原，一字不差', async function () {
    const { 果 } = await 问('/api/bundle', { zip: 包.toString('base64'), 方式: '覆盖' })
    if (!果.ok) throw new Error('还原失败：' + 果.error)
    const 现在 = 收(临时, '', {})
    const 缺 = Object.keys(原样).filter(k => !现在[k])
    if (缺.length) throw new Error('还原后少了：' + 缺.slice(0, 5).join('、'))
    const 差 = Object.keys(原样).filter(k => 现在[k] && Buffer.compare(原样[k], 现在[k]) !== 0)
    if (差.length) throw new Error('还原后不一样：' + 差.slice(0, 5).join('、'))
  })

  /* ---------- ⑥ 覆盖之前也得先备份 ---------- */
  await T('覆盖还原也要先备份（不然覆盖就没退路了）', async function () {
    var 前 = readdirSync(临时).filter(f => f.indexOf('.backup-') === 0)
    const { 果 } = await 问('/api/bundle', { zip: 包.toString('base64'), 方式: '覆盖' })
    if (!果.ok) throw new Error('覆盖失败：' + 果.error)
    if (!果.备份) throw new Error('覆盖了却没说备份在哪 —— 那覆盖就是不可逆的')
    if (!existsSync(join(临时, 果.备份))) throw new Error('说要备份，目录却不在：' + 果.备份)
    var 后 = readdirSync(临时).filter(f => f.indexOf('.backup-') === 0)
    if (后.length <= 前.length) throw new Error('备份目录数量没增加（' + 前.length + ' → ' + 后.length + '）')
    /* 光看数量不够 —— 目录在但里面是空的也是白搭 */
    let n = 0
    ;(function 走(x) { for (const f of readdirSync(x)) { const p = join(x, f); if (statSync(p).isDirectory()) { 走(p); continue } n++ } })(join(临时, 果.备份))
    if (n < 3) throw new Error('新备份目录里只有 ' + n + ' 个文件 —— 等于没备')
  })

  /* ---------- ⑦ 备份目录里真有东西 ---------- */
  await T('备份里装着清空前的卡', async function () {
    const d = join(临时, 备份名)
    if (!existsSync(d)) throw new Error('备份目录没了')
    let n = 0
    const 走 = function (x) { for (const f of readdirSync(x)) { const p = join(x, f); if (statSync(p).isDirectory()) { 走(p); continue } n++ } }
    走(d)
    if (n < 3) throw new Error('备份里只有 ' + n + ' 个文件')
  })
} catch (e) {
  fails.push('整体：' + (e && e.message || e))
  console.log('  ✗ 整体：' + (e && e.message || e))
} finally {
  if (服务) { try { 服务.kill() } catch (e) {} }
  await new Promise(r => setTimeout(r, 400))
  try { rmSync(临时, { recursive: true, force: true }) } catch (e) {}
}

/* 临时工程不许留下 */
if (existsSync(临时)) { console.log('  ✗ 临时工程没删掉：' + 临时); fails.push('临时工程没删掉') }

if (fails.length) {
  console.log('清空/工作数据自测没过：')
  fails.forEach(f => console.log('  ' + f))
  process.exitCode = 1
} else {
  console.log('清空和工作数据全部通过 —— 打包 / 预演不动 / 没令牌不清 / 先备份 / 能还原 / 临时工程清干净')
}
}
