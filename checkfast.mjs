/* ============================================================
   checkfast.mjs · 快组：30~60 秒跑完所有「纯逻辑」门禁（2026-10-26）
   ------------------------------------------------------------
   **为什么要有这个文件**

   `checkall.mjs` 跑一遍要 **6 分半** —— 里面有真造卡、起服务、生成运行时。
   而今天抓到的问题（12 条恒真、`|| true`、`length >= 0`、三个门禁自身的 bug）
   **全部是「跑了才发现」的**。

   验证成本太高 → 没人验证 → 问题积压。这不是勤快不勤快的问题，是结构问题。

   所以：**平时改完代码跑这个**（半分钟），发版前跑 `checkall`。

   ------------------------------------------------------------
   **判据是「不连服务、不造卡、不 spawn」**（不是「文件大小」或「我觉得快」）：
     · 只跑 `_devcheck/*.mjs`
     · 排除会连 localhost 的（`要连服务` 那五个，和 checkall 里同一份名单）
     · 排除会 spawn 子进程的（原生卡往返 / 真机那两个）
     · 排除自陈「不是门禁」的（性能与token）

   实测这批每个 0.6~1.6 秒，加起来约 40 秒。

   跑法：node checkfast.mjs
        node checkfast.mjs --全 （连排除的也跑，等于粗略版 checkall）
   ============================================================ */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const 根 = dirname(fileURLToPath(import.meta.url))
const 目录 = join(根, '_devcheck')
const 全都跑 = process.argv.includes('--全')

/* 和 checkall 里同一份名单 —— 它会连 http://127.0.0.1 的检查服务 */
const 要连服务 = ['api-selftest.mjs', 'card-selftest.mjs', 'vault-audit.mjs', 'kwcheck.mjs', 'standalone-check.mjs']

/* 会 spawn 子进程 / 需要本机软件 / 自陈不是门禁 —— 理由见 checkall 里的注释 */
const 排除 = [
  /* 原生卡往返：已移到 tools/（它是探针不是门禁），不在这里列 */
  { 文件: '战斗页真机试跑.mjs', 因: '需要本机装 Edge' },
  { 文件: '真机全链路.mjs', 因: '需要本机装 Edge' },
  /* Q117（2026-10-31）：这条会**起服务 + 起 Edge**真点按钮（约 7 秒，判据全是浏览器里的
     details.open / 条数 / scrollTop）。它属于 `checkall`，不进快组 —— 快组的判据是
     「不连服务、不造卡、不 spawn」，它三条都占。 */
  { 文件: '折叠真点.mjs', 因: '需要本机装 Edge + 起本地服务' },
  { 文件: '性能与token.mjs', 因: '文件头自陈「体检报告，不是门禁」' },
  { 文件: '前端页取文件实验.mjs', 因: '实验脚本' },
  ...要连服务.map(function (f) { return { 文件: f, 因: '要连检查服务' } })
]
const 排除集 = new Set(排除.map((x) => x.文件))

const 文件们 = fs.readdirSync(目录).filter((f) => f.endsWith('.mjs')).sort()
const 要跑 = 全都跑 ? 文件们 : 文件们.filter((f) => !排除集.has(f))

console.log('快组：' + 要跑.length + ' 个门禁（共 ' + 文件们.length + ' 个，排除 ' + (文件们.length - 要跑.length) + ' 个）')
if (!全都跑 && 排除.length) {
  console.log('排除的：' + 排除.map((x) => x.文件.replace('.mjs', '')).join('、'))
}
console.log('')

/* 根目录那两个检查（不搬进 _devcheck，因为它们扫全仓，不是某个模块的门禁）。
   **2026-10-30 漏过一整批**：`csscheck` 只在 `checkall` 里，而批末闸跑的是快组，
   于是「JS 里用了、CSS 里没有」的类名攒了 17 个没人发现（界面全靠行内 style 撑着，
   换主题就塌）。两个都是纯静态、不连服务、不 spawn，放进快组合适。 */
const 根检查 = 全都跑 ? [] : ['csscheck.mjs', 'filecheck.mjs']

const 红 = []
const 慢 = []
const 开始 = Date.now()

for (const f of 要跑) {
  const 名 = f.replace(/\.mjs$/, '')
  const t0 = Date.now()
  let out = ''
  let ok = true
  try {
    out = execFileSync(process.execPath, [join(目录, f)], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
      env: Object.assign({}, process.env)
    })
  } catch (err) {
    ok = false
    out = String((err.stdout || '') + (err.stderr || ''))
  }
  const ms = Date.now() - t0
  const 末行 = out.trim().split('\n').filter(Boolean).slice(-1)[0] || '(无输出)'
  if (!ok) {
    红.push({ 名, 末行 })
    console.log('✗ ' + 名.padEnd(22, ' ') + 末行.slice(0, 80))
  } else {
    console.log('✓ ' + 名.padEnd(22, ' ') + 末行.slice(0, 80))
  }
  if (ms > 3000) 慢.push({ 名, ms })
}

/* 根目录那两个（样式类名 / 行尾与 BOM） */
for (const f of 根检查) {
  const 名 = f.replace(/\.mjs$/, '')
  const t0 = Date.now()
  let out = ''
  let ok = true
  try {
    out = execFileSync(process.execPath, [join(根, f)], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000
    })
  } catch (err) {
    ok = false
    out = String((err.stdout || '') + (err.stderr || ''))
  }
  const ms = Date.now() - t0
  const 末行 = out.trim().split('\n').filter(Boolean).slice(-1)[0] || '(无输出)'
  if (!ok) { 红.push({ 名, 末行 }); console.log('✗ ' + 名.padEnd(22, ' ') + 末行.slice(0, 80)) }
  else console.log('✓ ' + 名.padEnd(22, ' ') + 末行.slice(0, 80))
  if (ms > 3000) 慢.push({ 名, ms })
}

const 总 = ((Date.now() - 开始) / 1000).toFixed(1)
console.log('')
console.log('─'.repeat(56))
if (慢.length) console.log('超过 3 秒的：' + 慢.map((x) => x.名 + '(' + x.ms + 'ms)').join('、'))
if (红.length) {
  console.log('✗ 快组：' + 红.length + ' 个红 / 共 ' + 要跑.length + ' 个（' + 总 + ' 秒）')
  红.forEach(function (x) { console.log('   - ' + x.名 + '　' + x.末行.slice(0, 100)) })
  process.exit(1)
}
console.log('✓ 快组：' + 要跑.length + ' 个全过（' + 总 + ' 秒）—— 发版前再跑 node checkall.mjs')
