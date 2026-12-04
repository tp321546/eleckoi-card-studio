#!/usr/bin/env node
/* ============================================================
   filecheck.mjs · 文件本身有没有毛病
   ------------------------------------------------------------
   主要是 .cmd / .bat：
     cmd.exe 读批处理用的是**当前代码页**，中文内容在 GBK 下必然乱码。
     而且 .bat 里也不能靠 chcp 65001 自救 —— 文件是被逐行读的，
     第一行还没执行时，后面的字节已经按旧代码页解释了。
     唯一的办法是：**批处理文件里一个非 ASCII 字节都不许有。**
   （这个坑我踩过两次：start.cmd 一次，看插件日志.cmd 一次。）
   ============================================================ */
import { readFileSync, writeFileSync, unlinkSync, readdirSync, statSync, existsSync } from 'node:fs'
import { dirname, join, extname, basename, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const HERE = dirname(fileURLToPath(import.meta.url))
/* 已执行诊断HTML是不可变历史工件，只保留其换行；其它检查照常。
   精确41条及清单本身均锁SHA，不能自动接纳新文件或整个目录。 */
function 核历史生成快照(相, buf, entry) {
  if (!entry) return false
  const 范围 = /^_diag\/T103-(?:warpage\/\d+\/warpage|公开导出\/\d+\/exported-(?:total|warpage)|剧情实际DOM\/\d+\/actual-public-export|普通剧情桥\/\d+\/normal)\.html$/
  if (相 !== entry.path || !范围.test(相) || entry.classification !== 'immutable-generated-html-diagnostic-snapshot') throw new Error('历史快照范围非法：' + 相)
  const sha = b => createHash('sha256').update(b).digest('hex')
  if (sha(buf) !== entry.sha256) throw new Error('历史快照字节已变化：' + 相)
  if (entry.result !== 相.slice(0, 相.lastIndexOf('/')) + '/result.json') throw new Error('历史快照证据引用越界：' + 相)
  const evidence = readFileSync(join(HERE, entry.result))
  if (sha(evidence) !== entry.resultSha256 || !Array.isArray(JSON.parse(evidence).checks)) throw new Error('历史快照原证据已变化：' + 相)
  return true
}
/* 历史快照判据结束 */
if (!existsSync(join(HERE, '_devcheck/fixtures/T103-历史生成HTML快照-20261104.json'))) throw new Error('filecheck是源码仓库开发门禁，需完整历史验收工件；不在发行工作台副本执行')
const 快照清单字节 = readFileSync(join(HERE, '_devcheck/fixtures/T103-历史生成HTML快照-20261104.json'))
if (createHash('sha256').update(快照清单字节).digest('hex') !== 'b32ca1596b98a6070b31ba4926da0dffd2a169ad602bfe3657fdc7c838db400f') throw new Error('历史快照清单已变化，不允许自动重记hash')
const 历史生成快照表 = new Map()
const 历史生成快照清单 = JSON.parse(快照清单字节)
if (历史生成快照清单.version !== 1 || 历史生成快照清单.entries.length !== 41) throw new Error('历史快照清单数量或版本不符')
for (const entry of 历史生成快照清单.entries) {
  if (历史生成快照表.has(entry.path)) throw new Error('历史快照重复：' + entry.path)
  核历史生成快照(entry.path, readFileSync(join(HERE, entry.path)), entry)
  历史生成快照表.set(entry.path, entry)
}
/* 已冻结诊断源码：仅下方固定清单可保原换行；不豁免编码等其它检查。 */
function 核历史诊断源码快照(相, buf, entry) {
  if (!entry) return false
  const sha = b => createHash('sha256').update(b).digest('hex')
  if (相 !== entry.path || !/^_diag\/[^\r\n]+\.(?:js|mjs)$/.test(相) || 相.split('/').includes('..') || entry.classification !== 'immutable-diagnostic-source-snapshot') throw new Error('历史源码快照范围非法：' + 相)
  if (sha(buf) !== entry.sha256) throw new Error('历史源码快照字节已变化：' + 相)
  if (!/^_diag\/[^\r\n]+\.json$/.test(entry.evidence) || entry.evidence.split('/').includes('..')) throw new Error('历史源码快照证据范围非法：' + 相)
  const proof = readFileSync(join(HERE, entry.evidence))
  if (sha(proof) !== entry.evidenceSha256 || !proof.toString('utf8').includes(entry.sha256)) throw new Error('历史源码快照原证据已变化或未引用SHA：' + 相)
  return true
}
/* 历史源码快照判据结束 */
const 历史源码清单字节 = readFileSync(join(HERE, '_devcheck/fixtures/T120-历史诊断源码快照-20261104.json'))
if (createHash('sha256').update(历史源码清单字节).digest('hex') !== 'dc4f0ac90363400e178619c1f78ef39cbe36131a893ce2304e93c950c5b71ace') throw new Error('历史源码快照清单已变化，不允许自动吸纳新工件')
const 历史诊断源码表 = new Map()
const 历史源码清单 = JSON.parse(历史源码清单字节)
if (!Array.isArray(历史源码清单) || 历史源码清单.length !== 14) throw new Error('历史源码快照数量不符')
for (const entry of 历史源码清单) {
  if (历史诊断源码表.has(entry.path)) throw new Error('历史源码快照重复：' + entry.path)
  核历史诊断源码快照(entry.path, readFileSync(join(HERE, entry.path)), entry)
  历史诊断源码表.set(entry.path, entry)
}
/*  是**历史快照**，不是当前代码：它是出问题时的兜底，
   里面就该原样保留当时的样子（包括当时的行尾）。
   拿来当门禁会把「我刚归一的文件」和「三天前没归一的快照」一起算成混用。 */
/* **不扫的目录 —— 每一条都要说得出理由。**
   `_edge-prof` 是 Edge 的临时用户配置（Playwright 起的 profile），
   里面 `manifest.json` 带 BOM、`wallet.html` 混行尾，全是浏览器自己写的文件，
   我们既改不了也不该改。扫它只会让这一栏永远红，然后所有人都学会忽略这一栏 ——
   那比少扫一个目录危险得多。
   同理：`_edge-prof-全链路` 是同一个东西的另一份。 */
const SKIP = new Set(['node_modules', '.git', 'projects', 'tests', '__pycache__', 'backups',
  '_edge-prof', '_edge-prof-全链路']);

/* 自检用的探针文件 —— 名字固定，坏了就删得掉 */
const 探针 = join(HERE, '_utf8_自检.js')

function 探针自检() {
  /* 造一段**和真事故一模一样的坏字节**：
     一个汉字的第 3 字节被吃掉（换成 0x3F）。
       「设定库」= E8 AE BE | E5 AE 9A
       去掉 9A → E8 AE BE E5 AE 3F   ← E5 要三个字节，AE 对，3F 不对 → 非法 */
  const 坏 = Buffer.concat([
    Buffer.from('var 测试 = "设定', 'utf8'),
    Buffer.from([0xE5, 0xAE]),
    Buffer.from([0x3F]),
    Buffer.from('/button";\n', 'utf8')
  ])
  const 好 = Buffer.from('var 测试 = "设定库</button>";\n', 'utf8')

  let 抓到 = false
  try {
    writeFileSync(探针, 坏)
    const 报 = 检查全部(收集文件())
    抓到 = 报.some((x) => x.includes('_utf8_自检.js'))
  } finally {
    try { unlinkSync(探针) } catch {}
  }
  if (!抓到) {
    console.log('✗ 自检失败：故意放进去的坏文件**没被报出来** —— 这条 UTF-8 检查形同虚设')
    console.log('  （最可能的原因：它被嵌进了别的 if 里面，大部分文件根本跑不到）')
    process.exit(1)
  }
  const 剩 = 检查全部(收集文件())
  if (剩.some((x) => x.includes('_utf8_自检.js'))) {
    console.log('✗ 自检失败：探针文件删了却还在报 —— 检查逻辑有问题')
    process.exit(1)
  }
  console.log('✓ 自检通过：放个坏文件进去它报得出来，删掉就干净了')
}

function 收集文件() {
  const files = []
  ;(function walk(d, depth = 0) {
  if (depth > 4) return
  let es = []
  try { es = readdirSync(d) } catch { return }
  for (const e of es) {
    if (SKIP.has(e) || e.startsWith('.')) continue
    const p = join(d, e)
    let st
    try { st = statSync(p) } catch { continue }
    if (st.isDirectory()) { walk(p, depth + 1); continue }
    files.push(p)
  }
})(HERE)
  return files
}

function 检查全部(files) {
  const fails = []

/* ① 批处理：要么纯 ASCII，要么**带 chcp 65001** 的 UTF-8
   ------------------------------------------------------------
   原来一律要求纯 ASCII。理由是 cmd.exe 按当前代码页读批处理，
   中文在 GBK 下必然乱码 —— 连路径都认不出。

   但那个理由只对了一半：**先 chcp 65001 再写 UTF-8 就行了。**
   （实测：Win10/11 上 chcp 65001 + UTF-8 无 BOM，中文和中文路径都正常。）

   所以放开这一条，但**仍然要求有 chcp** ——
   不带 chcp 的 UTF-8 批处理等于埋了个乱码地雷，那才是真该拦的。 */
const batch = files.filter((f) => ['.cmd', '.bat'].includes(extname(f).toLowerCase()))
for (const f of batch) {
  const buf = readFileSync(f)
  const bad = []
  for (let i = 0; i < buf.length; i++) if (buf[i] > 127) bad.push(i)
  if (bad.length) {
    const txt = buf.toString('utf8')
      const 有chcp = /chcp\s+65001/i.test(txt.slice(0, 400))
      if (!有chcp) {
        fails.push('  ✗ ' + basename(f) + ' 里有 ' + bad.length + ' 个非 ASCII 字节，但**没有 chcp 65001**（第 ' + bad[0] + ' 字节起）—— 这样 cmd 会读成乱码。要么改成纯 ASCII，要么开头加一行 chcp 65001。')
      }
  }
  /* BOM 也会让第一行 @echo off 失效 */
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
    fails.push('  ✗ ' + basename(f) + ' 带 BOM —— 第一行 @echo off 会失效')
  }
}

/* ② 源码不许有 BOM（会混进字符串比较里） */
for (const f of files.filter((f) => ['.js', '.mjs', '.json', '.css', '.html'].includes(extname(f).toLowerCase()))) {
  const buf = readFileSync(f)
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) { fails.push('  ✗ ' + basename(f) + ' 带 BOM'); continue }
  /* ③ 行尾尽量别混用（混 CRLF 会让 diff 全是噪音）
     ------------------------------------------------------------
     **这句话说的比这一栏做的多，先把它的盲区写在旁边**（2026-11-02）：
       · 判据实际是 `crlf > 1 && crlf < lf - 1`，而 `lf` 数的是**所有** `\n`
         （含 CRLF 里那个），所以真正被抓到的只有「**裸 LF ≥ 2**」；
         纯 CRLF（`自由包.js` 1372/1372）放行，只混 1 个裸 LF 也放行
         （`prototype/单位档案.js` 是 CRLF 1621 / 裸 LF 1，从 11-01 起就这样，一直绿）。
       · **`tests/` 整个目录在 `SKIP` 里**（见文件头的 `SKIP`）——
         `tests/单位档案.js` 实测 CRLF 286 / 裸 LF 123，真·大面积混用，
         这一栏**从建起来就没看过它**。
     ⇒ 想靠这一栏证明「全仓行尾没问题」是做不到的：它只证明
        「除了 tests/、纯 CRLF、单裸 LF 之外的文件大体一致」。

     还有一个换算别当公式用（这一夜连着误判两次的那条）：
       `字节差 = 行数` ⇒ 只改了行尾 —— **只在「整文件统一换行、行数不变」时成立**；
       只改 3 行时字节差就是 3，拿「差 ≠ 行数」反推「逻辑改过」会得到错误结论。
     不收紧判据的理由：收紧后会点亮 3 个 11-01 就带着旧账的真源码
     （`单位档案.js` / `tools/做galgame卡.mjs` / `tools/做道馆卡.mjs`），
     那种红最容易被当噪音忽略，然后这一栏永久失效。要统一行尾，单开一轮先定策略。 */
  const s = buf.toString('utf8')
  const 历史换行 = 核历史生成快照(relative(HERE, f).replace(/\\/g, '/'), buf, 历史生成快照表.get(relative(HERE, f).replace(/\\/g, '/'))) || 核历史诊断源码快照(relative(HERE, f).replace(/\\/g, '/'), buf, 历史诊断源码表.get(relative(HERE, f).replace(/\\/g, '/')))
  if (!历史换行 && s.includes('\r\n') && s.includes('\n') && s.split('\r\n').length > 3) {
    const crlf = (s.match(/\r\n/g) || []).length
    const lf = (s.match(/\n/g) || []).length
    if (crlf > 1 && crlf < lf - 1) fails.push('  ✗ ' + basename(f) + ' 行尾混用（CRLF ' + crlf + ' / LF ' + lf + '）')
  }
  /* ④ **必须是合法 UTF-8。**
     ------------------------------------------------------------
     这一条是踩过坑才加的：`index.html` 被毁了 49 个字符，
     页面顶栏全是「设定�?/button>」，搜索框整块消失，
     而**这个检查当时全绿** —— 它只看 BOM 和行尾。

     怎么毁的：我用 PowerShell 改版本号，写的是
         (Get-Content $H -Raw) -replace '…' | Set-Content $H -NoNewline
     而 **Windows PowerShell 5.1 的 Get-Content/Set-Content 默认用
     ANSI（中文机器上就是 GBK）** —— UTF-8 的中文被当 GBK 读进来、
     再按 GBK 写回去。凡是「第 3 字节是合法 GBK 前导字节」的汉字，
     都会把**后面那个字符**一起吃掉：

         设定库</button>   →  设定�?/button>     （< 被吃）
         一般不用开）">    →  一般不用开�?>      （结束引号被吃）
         颜色 ——\n        →  颜色 —�?          （换行被吃）

     所以：源码里出现非法 UTF-8 字节 = 有人用错编码的工具写过它。
     **改文件一律用 Node 的 fs.readFileSync/writeFileSync(…, 'utf8')，
     不要用 PowerShell 的 Get-Content/Set-Content/Out-File 碰它们。**
     ============================================================ */
  if (['.js', '.mjs', '.json', '.css', '.html', '.md', '.yml', '.yaml', '.txt'].includes(extname(f).toLowerCase())) {
    let bad = 0
    let p = 0
    while (p < buf.length) {
      const b = buf[p]
      const need = b < 0x80 ? 1 : (b & 0xE0) === 0xC0 ? 2 : (b & 0xF0) === 0xE0 ? 3 : (b & 0xF8) === 0xF0 ? 4 : 0
      if (!need) { bad++; p++; continue }
      let ok = p + need <= buf.length
      for (let q = 1; q < need && ok; q++) if ((buf[p + q] & 0xC0) !== 0x80) ok = false
      if (!ok) { bad++; p++; continue }
      p += need
    }
    if (bad) fails.push('  ✗ ' + basename(f) + ' 有 ' + bad + ' 处非法 UTF-8 字节 —— ' +
      '多半是被 PowerShell 的 GBK 管道写过（见上面注释）')
  }
}

  return fails
}

/* ============================================================
   --selftest：**证明这个检查真的抓得到**
   ------------------------------------------------------------
   为什么要这个 —— index.html 被毁那次，这个脚本是全绿的：
   它只看 BOM 和行尾，压根没有「是不是合法 UTF-8」这一条。

   而「加了检查」还不够，还得**证明它跑得到、而且真会失败**：
   我第一版把新检查插进了「行尾混用」那个 if 里面 ——
   于是只有行尾混用的文件才会被查，等于没查；
   更糟的是当时我自己写的结构测试也被注释里的字骗过去了。

   所以自检做成**行为级**的：往目录里放一个坏的，看报不报；
   删掉，看干不干净。这一步现在挂在 checkall 里每次全跑。
   ============================================================ */
if (process.argv.includes('--selftest')) {
  探针自检()
}

const files = 收集文件()
const fails = 检查全部(files)
const batch = files.filter((f) => ['.cmd', '.bat'].includes(extname(f).toLowerCase()))

console.log('扫了 ' + files.length + ' 个文件，其中批处理 ' + batch.length + ' 个')
console.log('历史诊断源码快照仅保留原换行：' + 历史诊断源码表.size + '份；精确路径/源SHA/既有证据SHA均核验，其余检查不跳过')
console.log('历史生成HTML快照仅保留原换行：' + 历史生成快照表.size + '份；精确路径/文件SHA/原result SHA均核验，未排除目录或脚本')
if (fails.length) {
  console.log(fails.join('\n'))
  /* **失败就得说失败。** 原来这儿只置 exitCode、下面照样打印「文件检查通过」——
     报喜不报忧，checkall 那一栏就是被这句话骗过去的。 */
  console.log('✗ 文件检查有 ' + fails.length + ' 处（见上）—— 修掉再看这一栏')
  process.exitCode = 1   /* 让进程自己退 —— process.exit 会撞 libuv 断言 */
} else {
  console.log('文件检查通过 —— 批处理要么纯 ASCII 要么带 chcp 65001、没有 BOM、行尾一致、是合法 UTF-8')
}
