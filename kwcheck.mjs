#!/usr/bin/env node
/* ============================================================
   kwcheck.mjs · 审真卡的关键词（任意卡都能跑）
   ------------------------------------------------------------
   两条线：
     ① 引擎那份 keywordIssuesCore —— 和界面上的提示**同一份代码**；
     ② 本文件新增的「独特长句关键词」判据。用户问的真问题：
        「关键词写得太独特，玩家游玩时会不会压根不触发？」
        答案是**会**：工作室的命中是子串匹配
        （prototype/engine.js  text.indexOf(k) >= 0），
        关键词写成一句解释（真样本：「只要提到吴旺、修表、青石镇街面上的人，
        或者他本人在场的时候」）就永远不会被玩家的话命中；
        而 ElecKoi 也不做关键词自动注入（标常驻才每轮注入，其余进库由 AI 按需搜）。
        后果：工作室模拟与插件投影里永远不出场，真机上只能赌 AI 想起来去搜。

   **判据只有一份**：导出成纯函数 `查关键词独特长句`，
   server.mjs 的生成后校验 import 的就是它 —— 别两边各写一套。

   跑法：node kwcheck.mjs [工程名]
         不给工程名 → 扫 projects/ 下所有有 vault/runtime-card.json 的工程（跳过点开头的）
         --summary → 同范围同判据，只展开错误，汇总非阻断提示，供全量检查使用
   退出码：只有「错(bad)」才置 1；黄标不影响。
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

/* ---------- 关键词口径（提示词与这里一致，改一处要一起改） ---------- */
export const 关键词口径 = { 最少: 3, 最多: 6, 单词最长: 12 }
const 连词 = /只要|或者|以及|的时候|的话|如果|要是|本人在场|提到/
const 切词 = /[、，,；;\/|]|只要|或者|以及|的时候|的话|如果|要是|本人在场|提到|和|与/

/** 从一句解释里挑出能当关键词的短词（2~6 字，去掉虚词与连词） */
export function 拆词建议(词, 最多) {
  const 出 = []
  const 段 = String(词 == null ? '' : 词).split(切词)
  for (let s of 段) {
    s = s.replace(/^[的了在是就都也又还]+/, '')
      .replace(/(的人|的事|这类|这些|那些)+$/, '')
      .replace(/[的了上里中边]+$/, '')
      .trim()
    if (s.length > 6) {   /* 长块：取「的/里/中」后面的尾巴（铁门上的划痕 → 划痕） */
      const 尾 = s.split(/[的里中]/).pop()
      if (尾 && 尾.length >= 2 && 尾.length <= 6) s = 尾
    }
    if (s.length < 2 || s.length > 6) continue
    if (连词.test(s)) continue
    if (出.indexOf(s) < 0) 出.push(s)
    if (出.length >= (最多 || 4)) break
  }
  return 出
}

/** 独特长句 / 解释性 / 只有一个 —— 三类都返回 {级别:'黄',词,话,建议} */
export function 查关键词独特长句(关键词) {
  const 词们 = (Array.isArray(关键词) ? 关键词 : [])
    .map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean)
  if (!词们.length) return []
  const 出 = []
  for (const 词 of 词们) {
    if (词.length > 关键词口径.单词最长) {
      出.push({ 级别: '黄', 词: 词,
        话: '这个关键词有 ' + 词.length + ' 字，像一句解释 —— 命中是子串匹配，玩家的话永远对不上它',
        建议: 拆词建议(词) })
      continue
    }
    if (连词.test(词)) {
      出.push({ 级别: '黄', 词: 词,
        话: '关键词里混进了连词/解释（「只要…」「或者…」「…的时候」）—— 玩家不会这么说，它就不会出场',
        建议: 拆词建议(词) })
    }
  }
  if (词们.length === 1) {
    出.push({ 级别: '黄', 词: 词们[0],
      话: '只有 1 个关键词 —— 玩家换个说法就匹配不上（口径：3~6 个，别名 + 口语说法都要）',
      建议: 拆词建议(词们[0]) })
  }
  return 出
}

/* ---------- 扫卡 ---------- */
/* ---------- 再扫一遍「作者手写的源」 ----------
   为什么两处都扫：卡里那份是**导出后的 keywords** —— 常驻(always)条目
   导出时关键词会被清空（ElecKoi 的规矩），而作者真正写的地方是
   vault/entries 底下每个 .md 的 condition.keywords。用户举的那个例子就在那儿。
   ------------------------------------------------------------ */
export function 取md关键词(文) {
  const 行 = String(文 || '').split(/\r?\n/)
  let 在条件 = false
  const 出 = []
  for (const l of 行) {
    if (/^condition:/.test(l)) {
      在条件 = true
      /* 行内写法：condition: { mode: any, keywords: ["甲", "乙"] } */
      const 方 = l.match(/keywords:\s*\[([^\]]*)\]/)
      if (方) 方[1].split(',').forEach(function (s) { const v = s.replace(/["']/g, '').trim(); if (v) 出.push(v) })
      continue
    }
    if (在条件 && /^[A-Za-z_][A-Za-z0-9_]*:/.test(l)) break   /* 下一个顶层字段：结束 */
    if (!在条件) continue
    const m = /^\s*-\s*(.+?)\s*$/.exec(l)
    if (m) { const v = m[1].replace(/^["']|["']$/g, '').trim(); if (v) 出.push(v) }
  }
  return 出
}
function 扫源(工程根, 名) {
  const 出 = []
  const 根 = path.join(工程根, 名, 'vault', 'entries')
  const 走 = function (d) {
    let 里 = []
    try { 里 = fs.readdirSync(d, { withFileTypes: true }) } catch (e) { return }
    for (const f of 里) {
      const p = path.join(d, f.name)
      if (f.isDirectory()) { 走(p); continue }
      if (!/\.md$/.test(f.name)) continue
      let 文 = ''
      try { 文 = fs.readFileSync(p, 'utf8') } catch (e) { continue }
      const 词 = 取md关键词(文)
      if (!词.length) continue
      const 判 = 查关键词独特长句(词)
      if (!判.length) continue
      出.push({ 文件: p.slice(根.length + 1), 标题: (文.match(/^title:\s*(.+)$/m) || [])[1] || f.name, 词: 词, 判: 判 })
    }
  }
  走(根)
  return 出
}

function 主() {
  const 摘要 = process.argv.includes('--summary')
  const 参 = process.argv.slice(2).filter(function (x) { return String(x).indexOf('--') !== 0 })
  const 工程根 = path.join(HERE, 'projects')
  let 名单 = []
  if (参[0]) 名单 = [参[0]]
  else {
    try {
      名单 = fs.readdirSync(工程根).filter(function (n) {
        /* 测试夹具工程（回归- 或 原生往返专项- 开头）不是作者真卡：扫它们只会把夹具里的旧数据
     当成真卡缺陷报。真卡/作者工程照常扫。 */
  if (/^(回归-|原生往返专项-)/.test(n)) return false
  return !/^\./.test(n) && fs.existsSync(path.join(工程根, n, 'vault', 'runtime-card.json'))
      })
    } catch (e) { 名单 = [] }
  }
  if (!名单.length) { console.log('（没有找到可查的工程 —— 跑法：node kwcheck.mjs [工程名]）'); return }

  const box = {}
  vm.createContext(box)
  vm.runInContext(fs.readFileSync(path.join(HERE, 'prototype', 'engine.js'), 'utf8'), box, { filename: 'engine.js' })
  const tag = { bad: '✗', warn: '!', tip: '→', info: 'i' }
  let 查了 = 0, 总条 = 0, 总错 = 0, 总黄 = 0
  const 非阻断 = { warn: 0, tip: 0, info: 0 }
  for (const 名 of 名单) {
    const p = path.join(工程根, 名, 'vault', 'runtime-card.json')
    if (!fs.existsSync(p)) { console.log('（' + 名 + '：还没有运行文件，跳过）'); continue }
    let card = null
    try { card = JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { console.log('（' + 名 + '：运行文件读不动：' + e.message + '）'); continue }
    const all = card.entries || []
    查了++
    const 条 = all.filter(function (e) { return box.normalizeFlags(e.flags).trigger === 'keyword' })
    总条 += 条.length
    const rows = []
    条.forEach(function (e) {
      const r = box.keywordIssuesCore(e, all)
      const 分组 = { bad: [], warn: [], tip: [], info: [] }
      r.issues.forEach(function (i) { (分组[i.level] || 分组.info).push(i) })
      const 长句 = 查关键词独特长句(e.keywords)
      if (!分组.bad.length && !分组.warn.length && !分组.tip.length && !分组.info.length && !长句.length) return
      rows.push({ title: e.title, aliases: (e.aliases || []), 分组: 分组, 长句: 长句 })
    })
    if (!摘要 || rows.some(r => r.分组.bad.length)) console.log('【' + 名 + '】关键词触发 ' + 条.length + ' 条' + (rows.length ? '，要看 ' + rows.length + ' 条' : '，没发现问题'))
    const t = { bad: 0, warn: 0, tip: 0, info: 0, 黄: 0 }
    rows.forEach(function (r) {
      if (!摘要 || r.分组.bad.length) console.log('  ' + r.title + (摘要 ? '' : '（' + (r.aliases.length ? r.aliases.join('、') : '没有别名') + '）'))
      ;['bad', 'warn', 'tip', 'info'].forEach(function (lv) {
        r.分组[lv].forEach(function (i) {
          t[lv]++
          if (!摘要 || lv === 'bad') console.log('      ' + tag[lv] + ' [' + i.word + '] ' + String(i.msg).replace(/<[^>]+>/g, ''))
        })
      })
      r.长句.forEach(function (i) {
        t.黄++
        if (!摘要) console.log('      ! [' + i.词 + '] ' + i.话 + (i.建议.length ? '　→ 建议拆成：' + i.建议.join('、') : ''))
      })
    })
    if (rows.length && (!摘要 || t.bad)) console.log('  合计：错 ' + t.bad + ' · 警告 ' + t.warn + ' · 建议 ' + t.tip + ' · 提醒 ' + t.info + ' · 长句/单关键词 ' + t.黄)
    for (const lv of Object.keys(非阻断)) 非阻断[lv] += t[lv]
    总错 += t.bad; 总黄 += t.黄
    /* ---- 源文件那一遍：作者手写的 condition.keywords ---- */
    const 源问题 = 扫源(工程根, 名)
    if (源问题.length) {
      if (!摘要) console.log('  ── 源文件（vault/entries/*.md 的 condition.keywords）：' + 源问题.length + ' 条')
      for (const s of 源问题) {
        if (!摘要) console.log('     ' + s.文件 + '（' + s.标题 + '）')
        for (const j of s.判) {
          总黄++
          if (!摘要) console.log('        ! [' + j.词 + '] ' + j.话 + (j.建议.length ? '　→ 建议拆成：' + j.建议.join('、') : ''))
        }
      }
    }
  }
  console.log('')
  if (摘要) console.log('非阻断汇总：警告 ' + 非阻断.warn + ' · 建议 ' + 非阻断.tip + ' · 提醒 ' + 非阻断.info + '（完整明细：去掉 --summary）')
  console.log('关键词体检：查了 ' + 查了 + ' 张卡 / 关键词触发 ' + 总条 + ' 条 ｜ 错 ' + 总错 + ' · 长句/单关键词 ' + 总黄)
  if (总错) process.exitCode = 1
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/kwcheck.mjs')) 主()
