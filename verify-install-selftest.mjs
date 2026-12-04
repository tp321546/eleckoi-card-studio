#!/usr/bin/env node
/* ============================================================
   verify-install-selftest.mjs · verify-install.mjs 第 4 步的自检
   ------------------------------------------------------------
   构造 projected=0 的几种真实原因（strict 过滤 / 缺 byCharacter /
   工程名不存在 / 配置路径），跑**真的 verify-install.mjs** ——
   只把 USERPROFILE 指到临时目录，所以不碰用户配置，也不碰作者工程。

   断言四件事：
     · 不再抛 TypeError
     · 退出码非 0（第 4 步失败）
     · 前 3 步照常打印
     · 输出里点名原因（strict 过滤 / 缺 byCharacter / 工程名不存在 / 配置路径）

   正常投影场景用**真的插件 + tests/sample-project 的运行文件**，必须
   仍然走原逻辑：退出 0、打印「我投进去的 N 条」和样例。

   用法：node verify-install-selftest.mjs
   ============================================================ */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const 被试 = path.join(HERE, 'verify-install.mjs')
const 插件源 = path.join(HERE, 'plugin', 'lib')
const 样本卡 = path.join(HERE, 'tests', 'sample-project', 'vault', 'runtime-card.json')

/* 这个自检必须用 node 跑。在 Electron 宿主里 process.execPath 是
   应用本体，拿它 spawn 会再开一个 DSH 实例（真踩过一次）。 */
const NODE = (function () {
  const 名 = path.basename(process.execPath).toLowerCase()
  if (名 === 'node' || 名 === 'node.exe') return process.execPath
  throw new Error('这个自检要用 node 跑（当前 process.execPath=' + process.execPath + '）')
})()

/* 临时目录必须是绝对路径（E-106：进程环境空时 os.tmpdir() 会给相对路径）。 */
function 临时根() {
  const 候选 = [os.tmpdir(), path.join(os.homedir(), 'AppData', 'Local', 'Temp')]
  for (const b of 候选) {
    if (!b || !path.isAbsolute(b)) continue
    try { fs.mkdirSync(b, { recursive: true }); return b } catch (e) {}
  }
  throw new Error('找不到可用的绝对临时目录')
}
const TMP_ROOT = 临时根()
const BASE = fs.mkdtempSync(path.join(TMP_ROOT, 'verify-install-selftest-'))
if (!path.isAbsolute(BASE) || BASE.startsWith(HERE + path.sep)) {
  throw new Error('临时目录落进了仓库：' + BASE)
}
console.log('临时环境：' + BASE)

let 条数 = 0
const fails = []
function T(名, fn) {
  条数++
  try {
    fn()
    console.log('✓ ' + 名)
  } catch (e) {
    fails.push('  ✗ ' + 名 + '  →  ' + ((e && e.message) || e))
    console.log(fails[fails.length - 1])
  }
}
function 断言(条件, 话) { if (!条件) throw new Error(话) }
function 含(文, 词, 场景) {
  断言(文.indexOf(词) >= 0, 场景 + '：输出里没有「' + 词 + '」')
}
function 断言没崩(文) {
  断言(文.indexOf('TypeError') < 0, '还是抛了 TypeError：\n' + 文)
  断言(文.indexOf('Cannot read properties of undefined') < 0, '还是空注入崩了：\n' + 文)
}
function 断言前三步(文) {
  ;['=== 1.', '=== 2.', '=== 3.'].forEach(function (k) { 含(文, k, '前 3 步') })
}

/* 造一个假的 DSH home：里面装的是**仓库里真插件**的副本，
   这样 resolveProject / prepare 走的都是真逻辑。 */
function 造环境(名) {
  const 根 = path.join(BASE, 名)
  const 用户目录 = path.join(根, 'user')
  const HOME = path.join(用户目录, 'AppData', 'Roaming', 'eleckoi-desktop', 'dsh-runtime', 'home')
  const 插件 = path.join(HOME, 'profiles', 'desktop', 'node_modules', 'eleckoi-card-runtime')
  fs.mkdirSync(path.join(插件, 'lib'), { recursive: true })
  for (const f of fs.readdirSync(插件源)) {
    if (!/\.(js|mjs)$/i.test(f) || /\.bak/i.test(f)) continue
    fs.copyFileSync(path.join(插件源, f), path.join(插件, 'lib', f))
  }
  fs.writeFileSync(path.join(插件, 'package.json'), JSON.stringify({
    name: 'eleckoi-card-runtime',
    version: '0.0.0-selftest',
    main: 'lib/index.js',
    type: 'module',
    dsh: { bundle: { patch: './cordis.patch.yml' } }
  }, null, 2), 'utf8')

  const 工程根 = path.join(根, 'studio')
  return {
    根: 根,
    用户目录: 用户目录,
    HOME: HOME,
    工程根: 工程根,
    写配置: function (cfg) {
      fs.mkdirSync(HOME, { recursive: true })
      fs.writeFileSync(path.join(HOME, 'eleckoi-card-runtime.json'), JSON.stringify(cfg, null, 2), 'utf8')
    },
    建工程: function (工程名) {
      const d = path.join(工程根, 'projects', 工程名)
      fs.mkdirSync(path.join(d, 'vault'), { recursive: true })
      fs.copyFileSync(样本卡, path.join(d, 'vault', 'runtime-card.json'))
      return d
    }
  }
}

function 跑(环境) {
  const r = spawnSync(NODE, [被试], {
    cwd: HERE,
    encoding: 'utf8',
    timeout: 120000,
    env: Object.assign({}, process.env, {
      USERPROFILE: 环境.用户目录,
      HOMEDRIVE: '',
      HOMEPATH: '',
      DSH_CARD_NO_STUDIO: '1'
    })
  })
  if (r.error) throw new Error('verify-install 跑不起来：' + r.error.message)
  const 文 = String(r.stdout || '') + String(r.stderr || '')
  return { 码: r.status, 文: 文 }
}

try {
  T('projected=0 · strict=true 且缺 byCharacter（当前用户配置的形状）', function () {
    const e = 造环境('strict')
    e.建工程('111')
    e.写配置({ root: e.工程根, project: '111', strict: true })
    const { 码, 文 } = 跑(e)
    断言没崩(文)
    断言(码 === 1, '退出码该是 1，实际 ' + 码 + '\n' + 文)
    断言前三步(文)
    含(文, '第 4 步失败', '失败标记')
    含(文, 'strict 过滤', '原因')
    含(文, '缺 byCharacter', '原因')
    含(文, 'project     = 111', '配置清单')
    含(文, 'strict      = true', '配置清单')
    含(文, 'byCharacter = （没有这一项）', '配置清单')
    含(文, '修复建议', '修复建议')
  })

  T('projected=0 · 工程名不存在（strict=false 时退回默认工程）', function () {
    const e = 造环境('project-missing')
    e.写配置({ root: e.工程根, project: '不存在的工程', strict: false })
    const { 码, 文 } = 跑(e)
    断言没崩(文)
    断言(码 === 1, '退出码该是 1，实际 ' + 码 + '\n' + 文)
    断言前三步(文)
    含(文, '第 4 步失败', '失败标记')
    含(文, '工程名不存在', '原因')
    含(文, '不存在的工程', '原因里要带工程名')
    含(文, 'runtime-card.json', '原因里要带期望路径')
    含(文, '修复建议', '修复建议')
  })

  T('projected=0 · 配置路径（root 指向的目录不存在）', function () {
    const e = 造环境('root-missing')
    const 不存在的根 = path.join(e.根, '没有这个目录')
    e.写配置({ root: 不存在的根, project: '111', strict: false })
    const { 码, 文 } = 跑(e)
    断言没崩(文)
    断言(码 === 1, '退出码该是 1，实际 ' + 码 + '\n' + 文)
    断言前三步(文)
    含(文, '配置路径', '原因')
    含(文, 'root 指向的目录不存在', '原因')
    含(文, 不存在的根, '配置路径要原样打出来')
    含(文, '修复建议', '修复建议')
  })

  T('projected=0 · strict=true 且 byCharacter 里没有这个角色', function () {
    const e = 造环境('bycharacter-miss')
    e.建工程('111')
    e.写配置({
      root: e.工程根, project: '111', strict: true,
      byCharacter: { '别的角色': { root: e.工程根, project: '111' } }
    })
    const { 码, 文 } = 跑(e)
    断言没崩(文)
    断言(码 === 1, '退出码该是 1，实际 ' + 码 + '\n' + 文)
    含(文, 'strict 过滤', '原因')
    含(文, '缺 byCharacter', '原因')
    含(文, 'byCharacter 里有 1 条', '要说清 byCharacter 不是空的，只是没这个角色')
  })

  T('projected=0 · 配置文件不存在（配置路径）', function () {
    const e = 造环境('config-missing')
    const { 码, 文 } = 跑(e)
    断言没崩(文)
    断言(码 === 1, '退出码该是 1，实际 ' + 码 + '\n' + 文)
    断言前三步(文)
    含(文, '配置路径', '原因')
    含(文, '配置文件不存在或读不了', '原因')
    含(文, path.join(e.HOME, 'eleckoi-card-runtime.json'), '配置路径要原样打出来')
  })

  T('正常投影 · 真的插件 + tests/sample-project 仍走原逻辑并退出 0', function () {
    const e = 造环境('normal')
    e.建工程('sample')
    e.写配置({
      root: e.工程根, project: 'sample', strict: true,
      byCharacter: { '星尘物语': { root: e.工程根, project: 'sample' } }
    })
    const { 码, 文 } = 跑(e)
    断言(码 === 0, '正常投影该退出 0，实际 ' + 码 + '\n' + 文)
    断言没崩(文)
    含(文, 'projected 条目数 =', '原逻辑的投影计数')
    含(文, '我投进去的 ', '原逻辑的条目清单')
    含(文, '样例：', '原逻辑的样例')
    含(文, 'S 记账写了吗 = true', '原逻辑的 afterSave 检查')
    含(文, '✓ 装好的那份能加载、能注册、能算出投影', '原逻辑的收尾')
    const m = 文.match(/我投进去的 (\d+) 条/)
    断言(m && Number(m[1]) > 0, '正常投影却一条都没投进去：' + 文)
    const 状态 = path.join(e.HOME, 'eleckoi-card-runtime', 'conv-probe.json')
    断言(!fs.existsSync(状态), '探针状态文件没清掉：' + 状态)
  })
} finally {
  try {
    const 绝对 = path.resolve(BASE)
    if (绝对.startsWith(path.resolve(TMP_ROOT) + path.sep)) {
      fs.rmSync(绝对, { recursive: true, force: true })
    }
  } catch (e) {}
}

console.log('')
if (fails.length) {
  console.log(fails.join(String.fromCharCode(10)))
  console.log('verify-install 第 4 步自检：' + fails.length + ' 项没过 · 共 ' + 条数 + ' 条')
  process.exitCode = 1
} else {
  console.log('verify-install 第 4 步自检全部通过（' + 条数 + ' 条）—— 空投影不崩 / 原因点明 / 退出码非 0 / 正常投影照旧')
}
