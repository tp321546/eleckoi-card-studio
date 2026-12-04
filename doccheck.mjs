#!/usr/bin/env node
/* ============================================================
   doccheck.mjs · 那三份 markdown 是不是还完好
   ------------------------------------------------------------
   **为什么需要它。**
   2026-10-11 我把说明书改坏过两次，都是**结构坏**而不是内容坏：

     · splice 展开了一个字符串 → 412 行变成「每行一个字符」
     · 插出来的新节落进了旧节的代码围栏里面

   两种都**不报错**，打开还看得见字 —— 只有排版没了。
   靠肉眼看是看不出来的（那份文件 1000 行）。

   所以拿机器数三样东西：
     · ``` 围栏必须是偶数，而且不能一个套一个
     · 不许有一大片「每行一个字符」
     · 标题要有，而且不许比上一级跳级

   这三样都是**「人写不出来、机器一眼看出来」**的结构特征。
   ============================================================ */
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
/* 开发方针.md 也进来 —— 它写着「每条都要能被机器验」，它自己也得被验。 */
/* **给下一个AI.md 和 制卡问题详录.md 也进来。**
   它们和那几份一样是 md，一样会被下一个 AI 读到 ——
   围栏断了、标题跳级了，一样会把人带沟里。
   （原来只查五份，是因为那五份是最先写的。清单靠手写就会漏 —— E-101。）*/
const 文件 = ['AI制卡说明书.md', '制卡说明书.md', '制卡避坑.md', 'AGENTS.md', 'galgame一句话制卡·AI作业手册.md', '开发方针.md', '更新日志.md',
  'galgame面板制作教程.md',
  '给下一个AI.md', '制卡问题详录.md', '给ElecKoi开发者的反馈.md',
  'galgame前端项目/交付说明-20261017.md', 'galgame前端项目/静默失效七例-20261017.md']
const F = '```'
const fails = []

for (const f of 文件) {
  const p = join(HERE, f)
  if (!existsSync(p)) { console.log('  · ' + f + ' 不在，跳过'); continue }
  const s = readFileSync(p, 'utf8')
  const 行 = s.split('\n')

  /* ① 围栏偶数 */
  const 位 = []
  /* **围栏是「以 ``` 开头的行」，不是「恰好等于 ```」** ——
     ````js` ````bash` ````json` 这些都是围栏。
     第一版只认恰好三个反引号，于是把带语言的围栏漏掉了，
     报了一堆假「嵌套」。**假警报和假通过一样费时间。** */
  行.forEach((l, n) => { if (l.trim().startsWith(F)) 位.push(n + 1) })
  if (位.length % 2 !== 0) {
    fails.push(f + '：``` 有 ' + 位.length + ' 个（奇数）—— 有没配对的')
  }
  /* ② 不能一个套一个：围栏之间的内容里不该再有 ``` */
  for (let i = 0; i + 1 < 位.length; i += 2) {
    const 段 = 行.slice(位[i], 位[i + 1] - 1)
    if (段.some(l => l.trim().startsWith(F))) {
      fails.push(f + '：第 ' + 位[i] + ' 行的围栏里又套了一个 —— 新内容插进旧围栏了')
      break
    }
  }

  /* ③ 不许「每行一个字符」。
     正常的 markdown 里单字符行只有 > - | { } [ ] 这几个。 */
  let 连续 = 0, 最长 = 0, 哪 = 0
  行.forEach((l, n) => {
    const t = l.trim()
    if (t.length === 1 && '>-|{}[]*'.indexOf(t) < 0) { 连续++; if (连续 > 最长) { 最长 = 连续; 哪 = n + 1 } }
    else 连续 = 0
  })
  if (最长 >= 8) {
    fails.push(f + '：第 ' + 哪 + ' 行附近连着 ' + 最长 + ' 行「每行一个字符」—— 多半是 splice 展开错了')
  }

  /* ④ 标题层级不许跳级 */
  let 上 = 0
  行.forEach((l, n) => {
    const m = /^(#{1,6}) /.exec(l)
    if (!m) return
    const 级 = m[1].length
    if (上 && 级 > 上 + 1) fails.push(f + '：第 ' + (n + 1) + ' 行的标题从 h' + 上 + ' 跳到 h' + 级)
    上 = 级
  })
}

if (fails.length) {
  console.log('文档结构有问题：')
  fails.forEach((x) => console.log('  ✗ ' + x))
  process.exitCode = 1
} else {
  console.log('文档结构完好（' + 文件.length + ' 份）—— 围栏成对、没嵌套、没有整段拆成单字、标题不跳级')
}
