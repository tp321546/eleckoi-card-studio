/**
 * 校验：前端 ZIP ←→ 页面/ 源文件，逐文件逐字节比（sha256）
 *   node tools/校验前端zip.mjs [zip路径] [源目录]
 *   默认：zip = ../页面/galgame-前端.zip   源 = ../页面
 *
 * 为什么要有它（本轮 0-1 的验收判据）：
 *   ZIP 是 2026-10-16 07:58 打的，而 页面/记录.js 是 10-17 09:12 改的 ——
 *   包里的还是旧版。可「打过一次」这件事没有任何痕迹，
 *   谁也不知道手上这个包对应哪一版源码。
 *   所以：**打一次，就比一次**；比不过就当没打成。
 *
 * 判据三条：
 *   ① ZIP 里每个来自 页面/ 的文件，sha256 与源文件**逐个相等**
 *   ② 记录.js 必须在包里（回看那套的落盘实现，漏了整块回看失效）
 *   ③ 源目录里「该进包」的文件一个都不能少（少 = 手里的包是旧版）
 *   多出来的那个 eleckoi.frontend.json 不算错 —— 它是打包时生成的清单。
 *
 * **收文件规则只有一处**：打包.mjs 从这个文件 import 收文件()，
 * 所以「哪些文件该进包」两边永远同一份 —— 不会各说各话（历史上这种漂移最难查）。
 */
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { createHash } from 'node:crypto'

/* ---------- 收页面工程里的文件（打包与校验共用这一份） ---------- */
export const 跳过 = new Set(['截图', 'node_modules', '.git'])
export function 收文件(目录, 前缀 = '') {
  const 出 = []
  for (const 名 of readdirSync(目录).sort()) {
    if (跳过.has(名) || /^测试.*\.mjs$/.test(名) || 名 === 'galgame-前端.zip' || 名 === '测试宿主.html') continue
    const 全 = join(目录, 名), 相对 = 前缀 ? 前缀 + '/' + 名 : 名
    if (statSync(全).isDirectory()) 出.push(...收文件(全, 相对))
    else 出.push([相对, readFileSync(全)])
  }
  return 出
}

function 指纹(buf) { return createHash('sha256').update(buf).digest('hex') }

/* ---------- 读 ZIP（认 store 与 deflate 两种；名字是 UTF-8） ---------- */
export function 读zip(buf) {
  const 出 = []
  let i = 0
  while (i + 30 <= buf.length) {
    if (buf.readUInt32LE(i) !== 0x04034b50) break      /* 走到中央目录就停 */
    const 法 = buf.readUInt16LE(i + 8)
    const 压长 = buf.readUInt32LE(i + 18)
    const 名长 = buf.readUInt16LE(i + 26)
    const 附长 = buf.readUInt16LE(i + 28)
    const 名 = buf.slice(i + 30, i + 30 + 名长).toString('utf8')
    const 起 = i + 30 + 名长 + 附长
    const 生 = buf.slice(起, 起 + 压长)
    let 数
    if (法 === 0) 数 = 生
    else if (法 === 8) 数 = inflateRawSync(生)
    else throw new Error('认不出的压缩方式 ' + 法 + '（条目 ' + 名 + '）')
    出.push({ 名: 名, 字节: 数 })
    i = 起 + 压长
  }
  if (!出.length) throw new Error('这个文件里没读到 zip 条目 —— 是不是空的／不是 zip？')
  return 出
}

/* ---------- 校验本体（不打印，只回结果） ---------- */
export function 校验(zip路径, 源目录) {
  const 源 = 收文件(源目录)
  const 包里 = 读zip(readFileSync(zip路径))
  const 包表 = new Map(包里.map(function (x) { return [x.名, x] }))
  const 源表 = new Map(源.map(function (x) { return [x[0], 指纹(x[1])] }))
  const 不一致 = [], 缺 = [], 多 = [], 一致 = []
  for (const [名, 印] of 源表) {
    const 条 = 包表.get(名)
    if (!条) { 缺.push(名); continue }
    const 包印 = 指纹(条.字节)
    if (包印 !== 印) 不一致.push({ 名: 名, 包: 包印, 源: 印, 包字节: 条.字节.length, 源字节: 源.find(function (x) { return x[0] === 名 })[1].length })
    else 一致.push(名)
  }
  for (const x of 包里) if (!源表.has(x.名)) 多.push(x.名)
  /* 记录.js 单独断言（它是本轮的由头，也是回看的落盘实现） */
  const 记录 = {
    在源里: 源表.has('记录.js'),
    在包里: 包表.has('记录.js'),
    相同: false, 包印: '', 源印: 源表.get('记录.js') || '',
  }
  if (记录.在源里 && 记录.在包里) {
    记录.包印 = 指纹(包表.get('记录.js').字节)
    记录.相同 = 记录.包印 === 记录.源印
  }
  const 过 = 不一致.length === 0 && 缺.length === 0 && 记录.在源里 && 记录.在包里 && 记录.相同
  return { 过: 过, zip: resolve(zip路径), 源目录: resolve(源目录), N: 包里.length, M: 不一致.length,
    一致: 一致, 不一致: 不一致, 缺: 缺, 多: 多, 记录: 记录, 源N: 源.length }
}

/* ---------- 打印（打包.mjs 与命令行共用） ---------- */
export function 打印(检) {
  const 行 = []
  行.push('校验：' + 检.zip)
  行.push('  ←→ ' + 检.源目录)
  行.push('ZIP ' + 检.N + ' 个文件 / 不一致 ' + 检.M)
  if (检.记录.在源里 && 检.记录.在包里 && 检.记录.相同) {
    行.push('  ✓ 记录.js 在 ZIP 里，逐字节等于 页面/记录.js（sha256 ' + 检.记录.包印.slice(0, 16) + '）')
  } else if (!检.记录.在源里) {
    行.push('  ✗ 源目录里没有 记录.js —— 这个目录不是页面工程？')
  } else if (!检.记录.在包里) {
    行.push('  ✗ 记录.js 不在 ZIP 里（这样的包是旧版：回看那套的落盘实现没跟着走）')
  } else {
    行.push('  ✗ 记录.js 两边 sha256 不一样：包 ' + 检.记录.包印.slice(0, 16) + ' / 源 ' + 检.记录.源印.slice(0, 16))
  }
  行.push('  对照：ZIP ' + 检.N + ' = 源 ' + 检.源N + ' 个里对上的 ' + 检.一致.length + ' 个 + 打包生成的清单 ' + 检.多.length + ' 个')
  for (const x of 检.不一致) {
    行.push('  ✗ ' + x.名 + ' —— ZIP 与源文件的 sha256 不一样（包 ' + x.包字节 + ' 字节 / 源 ' + x.源字节 + ' 字节）')
    行.push('      包 ' + x.包.slice(0, 16) + '…   源 ' + x.源.slice(0, 16) + '…')
  }
  for (const 名 of 检.缺) 行.push('  ✗ ' + 名 + ' —— 源目录里有，ZIP 里没有（这样的包是旧版）')
  for (const 名 of 检.多) 行.push('  · 额外：' + 名 + '（打包时生成的，不算错）')
  if (检.过) 行.push('✓ 逐字节一致：' + 检.一致.length + ' 个文件逐个比过 sha256')
  else 行.push('✗ 校验没过：' + 检.M + ' 个不一致 / ' + 检.缺.length + ' 个缺失' + (检.记录.相同 ? '' : ' / 记录.js 不对'))
  const 文 = 行.join(String.fromCharCode(10))
  console.log(文)
  return 文
}

export function 跑一遍(zip路径, 源目录) {
  const 检 = 校验(zip路径, 源目录)
  打印(检)
  return 检.过
}

/* ---------- 命令行 ---------- */
function 主() {
  const 页面 = resolve(import.meta.dirname, '..', '页面')
  const zip = resolve(process.argv[2] || join(页面, 'galgame-前端.zip'))
  const 源 = resolve(process.argv[3] || 页面)
  let 过 = false
  try { 过 = 跑一遍(zip, 源) } catch (e) {
    console.log('✗ 校验跑不起来：' + ((e && e.message) || e))
  }
  if (!过) process.exitCode = 1
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/校验前端zip.mjs')) 主()
