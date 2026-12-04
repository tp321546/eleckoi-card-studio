#!/usr/bin/env node
/* ============================================================
   语法检查.mjs · 每个脚本都 `node --check` 一遍
   ------------------------------------------------------------
   **为什么要有这一步。**

   我写注释时顺手写出过「星号接斜杠」的形状（在讲通配符路径、
   正则、URL 的时候特别容易），那个序列会被当成**块注释的收尾** ——
   注释提前结束，后面的文字变成代码，语法直接不过。**踩过五次**
   （LESSONS 的 E-003 / E-068 / E-069 / E-078 / E-080）。

   每次的症状都一样：页面白屏 / 按钮没反应，控制台只有一行
   「Invalid left-hand side」或者「Unexpected identifier」，
   而**离出错的那一行隔着几百行**。

   每次的根子也都一样：**写完没跑 `node --check` 就往下走了。**
   注释体检.mjs 只认那一个形状；这个脚本认**所有**语法错。
   两个都留着 —— 前者快到能顺手跑，后者是兜底。

   `--selftest`：往目录里放一个故意写坏的文件，看它报不报。
   （没有破坏验证的检查器不能信 —— 全绿可能只是它没在查。）
   ============================================================ */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/* 不看的目录。**projects 是作者的卡，不是我们的代码** ——
   里面的 .js 是卡的前端，用的可能是浏览器专有语法或者干脆是片段。 */
const 跳过 = new Set(['node_modules', '.git', 'dist', 'projects', '.trash', 'data', 'vault', 'backups', '__ele'])
/* 备份 / 诊断目录也不是源码：里面有整份旧副本和一次性脚本，
   `node --check` 它们既慢（几千个文件）又没有任何意义。
   2026-10-22：这一条把 checkall 的语法步骤从「4 分钟没跑完」压回十几秒。 */
const 跳过前缀 = ['prototype.bak', 'prototype.new', 'prototype.prev', 'prototype.stable', '_diag', '_bisect', '_edge-prof']

function 找(根, 起) {
  const 果 = []
  const 走 = (d) => {
    let 们 = []
    try { 们 = fs.readdirSync(d, { withFileTypes: true }) } catch (e) { return }
    for (const e of 们) {
      if (跳过.has(e.name) || 跳过前缀.some((p) => e.name.startsWith(p))) continue
      const p = join(d, e.name)
      if (e.isDirectory()) { 走(p); continue }
      if (/\.(mjs|cjs|js)$/i.test(e.name)) 果.push(p)
    }
  }
  走(根)
  return 果.sort()
}

const 直跑 = process.argv[1] && /语法检查\.mjs$/.test(process.argv[1])
if (直跑) {
  const 自测 = process.argv.indexOf('--selftest') >= 0
  const 自己 = dirname(fileURLToPath(import.meta.url))
  const 根 = 自己

  /* ── 破坏验证：写一个注定过不了的文件，看它报不报 ── */
  if (自测) {
    const 坑 = join(根, '__语法检查自测.js')
    fs.writeFileSync(坑, 'var a = 1; /* **' + '/' + 'x** 的写法 */' + String.fromCharCode(10) + 'var = oops' + String.fromCharCode(10), 'utf8')
    let 报 = false
    try { execFileSync(process.execPath, ['--check', 坑], { stdio: 'ignore' }) } catch (e) { 报 = true }
    fs.rmSync(坑, { force: true })
    if (!报) {
      console.log('★ 破坏验证没过 —— 故意写坏的文件居然说没问题，这个检查器不能信')
      process.exitCode = 1
    } else {
      console.log('✓ 破坏验证过了 —— 故意写坏的文件它抓得到')
    }
  }

  const 文件们 = 找(根, 根)
  const 坏 = []
  for (const f of 文件们) {
    try {
      execFileSync(process.execPath, ['--check', f], { stdio: 'ignore' })
    } catch (e) {
      /* 报错信息只要那一行 —— 全文太吵 */
      坏.push({ 文件: relative(根, f), 话: String(e.stderr || e.message || '').split(/\r?\n/).filter((x) => /SyntaxError|Error/.test(x))[0] || '不过' })
    }
  }
  if (!坏.length) {
    console.log('✓ 语法全过（' + 文件们.length + ' 个脚本）')
  } else {
    console.log('★ ' + 坏.length + ' 个脚本语法不过（一共查了 ' + 文件们.length + ' 个）')
    坏.slice(0, 12).forEach((x) => console.log('    ' + x.文件 + '　' + x.话.trim().slice(0, 96)))
    if (坏.length > 12) console.log('    …还有 ' + (坏.length - 12) + ' 个')
    process.exitCode = 1
  }
}
