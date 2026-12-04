#!/usr/bin/env node
/* ============================================================
   做卡流水线.mjs · 酒馆卡 → ElecKoi 能跑的卡，一条龙
   ------------------------------------------------------------
    五步，顺序不能换：

      ⓪ ASI扫描.mjs         **先验兼容层本身**（见下面那段）
      ① 转成ele卡.mjs      PNG/酒馆 JSON → ElecKoi 的 eleckoi.character-card
      ② 外链内联.mjs        把外链拉平（拉平不了就删）
      ③ 修卡.mjs            拆围栏收成一组 + 插酒馆兼容层
      ④ 卡体检.mjs          **过一遍已知的坑**（清单的机器版）

    为什么⓪要在最前面：兼容层是**塞进每一张卡里的同一份代码**，
    它坏了就是每一张卡都坏。而且有一种坏法**不报错、界面照跑** ——
    比如「少一个分号」让事件系统整条失效（E-093）。
    一张卡跑完要几分钟，等到体检才发现，白等。

     ① 转成ele卡.mjs      PNG/酒馆 JSON → ElecKoi 的 eleckoi.character-card
     ② 外链内联.mjs        把外链拉平（拉平不了就删）
     ③ 修卡.mjs            拆围栏收成一组 + 插酒馆兼容层
     ④ 卡体检.mjs          **过一遍已知的坑**（清单的机器版）

   为什么②必须在③前面：内联会改替换文本的长度和内容，
   而③的「围栏拆分组」判断是按文本算的 —— 先内联再判组才对得上。

   用法：node 做卡流水线.mjs <源目录(有png)> <输出目录>
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { 内联外链 } from './外链内联.mjs'
import { 修卡 } from './修卡.mjs'

const 这里 = path.dirname(fileURLToPath(import.meta.url))
const 源 = process.argv[2]
const 出 = process.argv[3] || path.join(这里, 'out-卡')
const 中间 = path.join(这里, 'projects', '.流水线中间')
fs.mkdirSync(出, { recursive: true })

/* ---------- ⓪ 先验兼容层 ----------
   兼容层是**同一份代码塞进每一张卡**，它出问题就是全部卡出问题。
   放最前面：几秒钟就能做完，省得等几分钟才在体检那一步发现。 */
console.log('⓪ 验兼容层…')
const 扫0 = spawnSync(process.execPath, [path.join(这里, 'ASI扫描.mjs'), path.join(这里, 'prototype', 'tavern-compat.js')], {
  cwd: 这里, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 24,
})
const 扫0出 = String(扫0.stdout || '').trim()
console.log('   ' + 扫0出.split('\n').join('\n   '))
if (扫0.status) {
  console.log('')
  console.log('★ 兼容层本身有问题 —— **先修它再出卡**。')
  console.log('  不然做出来的每一张卡都带着这个毛病（而且它可能完全不报错）。')
  process.exit(1)
}

/* ---------- ① 转格式 ---------- */
console.log('① 转成 ElecKoi 格式…')
const 转 = spawnSync(process.execPath, [path.join(这里, '转成ele卡.mjs'), 源, 中间], {
  cwd: 这里, encoding: 'utf8', maxBuffer: 1 << 26, windowsHide: true,
})
if (转.error) { console.error('转格式跑不起来：' + 转.error.message); process.exit(1) }
const 转果 = String(转.stdout || '').split('\n').filter((l) => l.trim() && l.trim() !== '---')
const 好的 = []
for (const l of 转果) {
  try { const j = JSON.parse(l); if (j.好) 好的.push(j.存成); else console.log('   ★ ' + JSON.stringify(j).slice(0, 160)) } catch (e) {}
}
console.log('   转好 ' + 好的.length + ' 张')

/* ---------- ② 内联 + ③ 修 ---------- */
console.log('② 拉平外链…')
for (const 名 of 好的) {
  const 路 = path.join(中间, 名)
  const 卡 = JSON.parse(fs.readFileSync(路, 'utf8'))
  let 总
  try { 总 = await 内联外链(卡) } catch (e) { console.log('   ★ ' + 名 + ' 内联抛了：' + e.message); continue }
  fs.writeFileSync(路, JSON.stringify(卡), 'utf8')
  console.log('   ' + 名.replace(/\.json$/, '').padEnd(28) + '内联 ' + 总.内联了 + '　去掉 ' + 总.删了)
}

console.log('③ 修渲染 + 插兼容层…')
for (const 名 of 好的) {
  const 路 = path.join(中间, 名)
  const 卡 = JSON.parse(fs.readFileSync(路, 'utf8'))
  const 报 = 修卡(卡)
  fs.writeFileSync(path.join(出, 名), JSON.stringify(卡, null, 2), 'utf8')
  const KB = Math.round(fs.statSync(path.join(出, 名)).size / 1024)
  console.log('   ' + 名.replace(/\.json$/, '').padEnd(28) + '围栏组 ' + 报.围栏组.length + '　插兼容层 ' + 报.插了几处 + '　' + KB + 'KB')
  报.围栏组.forEach((g) => console.log('        · ' + g.头 + ' → ' + g.尾 + '（' + g.几条 + ' 条）'))
}

/* ---------- ④ 体检（**这一步就是那份「问题清单」的机器版**） ----------
   前 ①②③ 是「把卡做出来」，这一步是「做出来的卡有没有踩已知的坑」。
   清单在 制卡问题详录.md，断言在 卡体检.mjs，两边编号一一对应。 */
console.log('④ 体检…')
const 健 = spawnSync(process.execPath, [path.join(这里, '卡体检.mjs'), 出], {
  cwd: 这里, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 25,
})
console.log(String(健.stdout || '').split('\n').map((l) => '   ' + l).join('\n'))
if (健.status) {
  console.log('')
  console.log('★ 有要处理的（上面带 ★ 的那些）。编号能直接翻到 制卡问题详录.md 的对应节。')
  console.log('  能自动修的先跑一遍：node 修卡.mjs <卡.json> --写出 <新路径>')
  console.log('  （修卡是幂等的，多跑几遍不会越修越坏。）')
}

/* 清掉中间目录 */
try { fs.rmSync(中间, { recursive: true, force: true }) } catch (e) {}
console.log('搞定 → ' + 出)
