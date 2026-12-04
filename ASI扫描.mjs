#!/usr/bin/env node
/* ============================================================
   ASI扫描.mjs · 找出「少一个分号意思就变了」的地方
   ------------------------------------------------------------
   踩过一次，代价特别大（E-093）：

     function 接(名, fn) {
       if (typeof 名 !== 'string' || typeof fn !== 'function') return 解包(function () {})
       (事件[名] = 事件[名] || []).push(fn)      ← 上一行结尾没分号
     }

   JavaScript 的「自动补分号」不会在这两行之间生效：
   第二行以 ( 开头，于是它被当成第一行那个返回值的调用参数。
   结果那行 push 只在参数不合法时才执行 ——
   卡的每一个 eventOn 都静默失效，一个监听都没注册上。
   不报错、界面照跑，就是该响应的地方永远不响应。

   人眼看不出来（我看了三遍没看见），只能靠机器扫。

   判据取窄，宁漏不误报（E-087）：
     只报「上一行像一条语句写完了，下一行以 ( 或 [ 开头」。
   别的情形（} 结尾、+/- 开头）先不报 —— 多数是正常写法，
   报了全是假警报，检查器就没人看了。
   （} 结尾是已知的漏报：块结尾最常见，光看一行分不清，就不报。）
   ============================================================ */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { 扫 } from './注释体检.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const 换行 = String.fromCharCode(10)
const Q1 = String.fromCharCode(39)
const Q2 = String.fromCharCode(34)
const BT = String.fromCharCode(96)
const 反斜 = String.fromCharCode(92)
const 跳过 = new Set(['node_modules', '.git', 'dist', 'projects', '.trash', 'data', 'vault', 'backups', '__ele'])

/* ============================================================
   **复用「注释体检」里那个扫描器。**
   ------------------------------------------------------------
   第一版自己写了个简版脱壳器（碰到引号就吞到配对的引号），
   全库扫出 22 处 —— **全是假警报**。因为简版没处理两件事：

     · **正则字面量**：正则里的引号被当成字符串的开头，
       状态从那以后整条歪掉；
     · **模板里嵌表达式**：进了表达式又出来，括号层级对不上。

   歪掉的后果是「本来在注释或字符串里的字被当成代码」，
   于是中文说明、正则源码全成了「可疑语句」。

   而 注释体检.mjs 里那个扫描器**已经把这两件都处理过了**
   （它要判断「注释有没有收尾」，就必须先分得清字符串和正则）。
   **同一件事不要写第二遍** —— 直接 import 过来用。

   （扫描器自己说「配平失败」的时候，它的状态就是可疑的，
     那时候**不报** —— 宁可漏，也不放一堆假警报出去。）
   ============================================================ */
function 脱壳(文) {
  const 行们 = String(文).split(/\r?\n/)
  let 位 = null
  try {
    const r = 扫(文)
    if (!r.平衡) return 行们.join(换行)
    位 = r.位
  } catch (e) { return 行们.join(换行) }
  return 行们.map((l, y) => {
    const 行位 = 位[y] || []
    let 出2 = ''
    for (let x = 0; x < l.length; x += 1) 出2 += 行位[x] ? l[x] : ' '
    return 出2
  }).join(换行)
}
const 起头危险 = (t) => t.charAt(0) === '(' || t.charAt(0) === '['
const 是字 = (c) => /[A-Za-z0-9_$]/.test(c) || c.charCodeAt(0) > 127

/* 这一行看起来「一条语句写完了」吗 */
/* 这一行看起来「调用/分组写完了」吗 */
function 算写完(t) {
  if (!t) return false
  /* **只认以 ) 结尾的。**
     一开始还放行「以字母数字结尾」和「以 ] } 引号结尾」，
     结果全库扫出 22 处**全是假警报** —— 因为模板字符串里的中文、
     正则源码、`[object Promise]` 这类东西也满足那几条，
     而我的脱壳器碰到「模板里嵌 ${}」就顶不住。
     **假警报比漏报坏**（E-087）：这 22 处如果留在输出里，
     以后真的报出来也没人看了。
     收窄到「上一行以 ) 结尾」之后，假警报是 0，真 bug 照样抓到。 */
  return t.charAt(t.length - 1) === ')'
}

function 找危险(文) {
  const L = 脱壳(文).split(换行)
  const 出 = []
  for (let i = 0; i < L.length - 1; i += 1) {
    const t = String(L[i]).trim()
    if (!t || t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) continue
    if (!算写完(t)) continue
    /* 结尾是运算符的，明显还要接着写 */
    if ('=,:&|?+-*/<>!~^'.indexOf(t.charAt(t.length - 1)) >= 0) continue
    let p = i + 1
    while (p < L.length && String(L[p]).trim() === '') p += 1
    if (p >= L.length) continue
    const 下 = String(L[p]).trim()
    if (!起头危险(下)) continue
    出.push({ 行: p + 1, 上: t.slice(-70), 下: 下.slice(0, 70) })
  }
  return 出
}

/* ---------- 破坏验证：该报的报、该放的放 ---------- */
function 自检() {
  const C = 换行
  const 样本 = [
    ['原来那个 bug（该报）', 'function f() {' + C + '  if (a) return g(function () {})' + C + '  (M[x] = []).push(y)' + C + '}', true],
    ['补了分号（该放）', 'function f() {' + C + '  if (a) return g(function () {});' + C + '  (M[x] = []).push(y)' + C + '}', false],
    ['块结尾后面接 ( （该放）', 'if (a) {' + C + '  b()' + C + '}' + C + '(c || []).forEach(function () {})', false],
    ['字符串里的假象（该放）', 'const s = ' + Q2 + '东西)' + Q2 + C + 'ok()', false],
    ['注释里的假象（该放）', '// 说明：(x).push(y)' + C + 'ok()', false],
    ['多行调用写完（该放）', 'const a = foo(' + C + '  1,' + C + '  2' + C + ')' + C + 'bar()', false],
    ['下一行是下标（该报）', 'const y = f()' + C + '[1, 2].forEach(z)', true],
    ['上一行还带运算符（该放）', 'const y = f() +' + C + '(z)', false],
  ]
  let 过 = 0
  for (const [名, 文, 该报] of 样本) {
    const 有点 = 找危险(文).length > 0
    const 好 = 有点 === 该报
    console.log((好 ? '  OK ' : '  XX ') + 名 + '  报=' + 有点 + ' 该报=' + 该报)
    if (好) 过 += 1
  }
  console.log(过 + '/' + 样本.length)
  return 过 === 样本.length
}

const 是直跑 = process.argv[1] && /ASI扫描[.]mjs$/.test(process.argv[1])
if (是直跑) {
  if (process.argv.includes('--selftest')) {
    process.exitCode = 自检() ? 0 : 1
  } else {
    const 参数 = process.argv[2] && process.argv[2].charAt(0) !== '-' ? process.argv[2] : HERE
    const 文件们 = []
    const 走 = (d, 深) => {
      if (深 > 3 || !existsSync(d)) return
      let 项 = []
      try { 项 = readdirSync(d, { withFileTypes: true }) } catch (e) { return }
      for (const e of 项) {
        if (跳过.has(e.name) || /^(__|out-)/.test(e.name)) continue
        const q = join(d, e.name)
        if (e.isDirectory()) { 走(q, 深 + 1); continue }
        const 尾 = extname(e.name)
        if (尾 !== '.mjs' && 尾 !== '.cjs' && 尾 !== '.js') continue
        if (e.name === 'ASI扫描.mjs') continue
        文件们.push(q)
      }
    }
    /* 给的是单个文件就直接查它（做卡流水线就是这么调的） */
    let 是文件 = false
    try { 是文件 = statSync(参数).isFile() } catch (e) {}
    if (是文件) 文件们.push(参数)
    else 走(参数, 0)
    let 总 = 0
    for (const f of 文件们) {
      let 源 = ''
      try { 源 = readFileSync(f, 'utf8') } catch (e) { continue }
      const 出 = 找危险(源)
      if (!出.length) continue
      console.log('XX ' + relative(参数, f))
      for (const x of 出) {
        console.log('   第 ' + x.行 + ' 行' + 换行 + '     上一行：' + JSON.stringify(x.上) + 换行 + '     这一行：' + JSON.stringify(x.下))
      }
      总 += 出.length
    }
    console.log(总 ? 'XX 共 ' + 总 + ' 处（每一处都可能是一整类功能静默失效）' : 'OK ' + 文件们.length + ' 个文件，没有「少分号变意思」的地方')
    process.exitCode = 总 ? 1 : 0
  }
}

export { 找危险, 自检 }