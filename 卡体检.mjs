#!/usr/bin/env node
/* ============================================================
   卡体检.mjs · 把「转换卡 / 修卡踩过的坑」变成可执行的检查
   ------------------------------------------------------------
   **这份脚本就是「问题清单」的机器版。**

   为什么要有它：文档写了几万字，但下一个 AI 不一定会读完，
   读完了也不一定每条都照着做。**流水线它一定会跑。**
   所以把清单变成断言，挂在流水线最后一步 ——
   跑一次就自动过一遍全部已知的坑。

   每条检查都带一个编号（A1 / B20 …），对应 `制卡问题详录.md` 里的那一节 ——
   报出来的时候能直接翻到解释。

   用法：
     node 卡体检.mjs <卡.json>            看一张
     node 卡体检.mjs <目录>               看一整个目录
     node 卡体检.mjs <卡.json> --安静      只报错

   退出码：有 ★ 就是 1（流水线据此判断要不要拦）
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { 查重复声明 } from './作用域扫描.mjs'
import { readCharacterBundle, validateCardResources } from './lib-character-bundle.mjs'
import { crc32 } from './lib-zip.mjs'

/* 1:1 对齐 ElecKoi app.asar 的 readZipEntries：走中央目录 + UTF-8 标志位 + CRC32 + 尺寸严验 */
function 极简解ZIP(buf) {
  const 越界 = (偏, 长) => {
    if (!Number.isSafeInteger(偏) || !Number.isSafeInteger(长) || 偏 < 0 || 长 < 0 || 偏 + 长 > buf.length) {
      throw new Error('ZIP 资源包中央目录、偏移或长度越界')
    }
  }
  const u16 = (偏) => { 越界(偏, 2); return buf.readUInt16LE(偏) }
  const u32 = (偏) => { 越界(偏, 4); return buf.readUInt32LE(偏) }
  const u64 = (偏) => {
    越界(偏, 8)
    const v = Number(buf.readBigUInt64LE(偏))
    if (!Number.isSafeInteger(v)) throw new Error('ZIP64 偏移超出安全整数')
    return v
  }
  let end = buf.length - 22
  for (; end >= Math.max(0, buf.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === buf.length) break
  }
  if (end < 0 || u32(end) !== 0x06054b50 || u16(end + 4) || u16(end + 6)) {
    throw new Error('ZIP 资源包缺少合法的中央目录结尾（EOCD）')
  }
  let count = u16(end + 10), offset = u32(end + 16)
  if (count === 0xffff || offset === 0xffffffff) {
    if (u32(end - 20) !== 0x07064b50 || u32(end - 16) || u32(end - 4) !== 1) throw new Error('ZIP64 定位记录无效')
    const rec = u64(end - 12)
    if (u32(rec) !== 0x06064b50 || u32(rec + 16) || u32(rec + 20)) throw new Error('ZIP64 中央目录记录无效')
    count = u64(rec + 32)
    offset = u64(rec + 48)
  }
  const 条目 = []
  const 已见 = new Set()
  for (let idx = 0; idx < count; idx++) {
    if (u32(offset) !== 0x02014b50) throw new Error('ZIP 中央目录签名无效')
    const flags = u16(offset + 8), method = u16(offset + 10), crc = u32(offset + 16)
    let 压长 = u32(offset + 20), 原长 = u32(offset + 24), local = u32(offset + 42)
    const 名长 = u16(offset + 28), 附长 = u16(offset + 30), 注长 = u16(offset + 32)
    越界(offset + 46, 名长 + 附长 + 注长)
    const 名切片 = buf.subarray(offset + 46, offset + 46 + 名长)
    const 路 = new TextDecoder((flags & 0x0800) ? 'utf-8' : 'latin1', { fatal: true }).decode(名切片)
    if ((flags & 1) || u16(offset + 34) || 已见.has(路)) throw new Error('ZIP 条目加密、分卷或重名：' + 路)
    已见.add(路)
    if (压长 === 0xffffffff || 原长 === 0xffffffff || local === 0xffffffff) {
      let found = false
      for (let ex = offset + 46 + 名长, lim = ex + 附长; ex + 4 <= lim;) {
        const tag = u16(ex), len = u16(ex + 2)
        越界(ex + 4, len)
        if (tag === 1) {
          let nx = ex + 4
          if (原长 === 0xffffffff) { 原长 = u64(nx); nx += 8 }
          if (压长 === 0xffffffff) { 压长 = u64(nx); nx += 8 }
          if (local === 0xffffffff) local = u64(nx)
          found = true
          break
        }
        ex += 4 + len
      }
      if (!found) throw new Error('ZIP64 扩展字段缺失：' + 路)
    }
    if (u32(local) !== 0x04034b50 || u16(local + 8) !== method || u16(local + 6) !== flags) {
      throw new Error('ZIP 本地文件头与中央目录标志或压缩方式不一致：' + 路)
    }
    const 本地名长 = u16(local + 26), 本地附长 = u16(local + 28)
    越界(local + 30, 本地名长 + 本地附长)
    if (!buf.subarray(local + 30, local + 30 + 本地名长).equals(名切片)) {
      throw new Error('ZIP 本地文件名与中央目录不一致：' + 路)
    }
    const 起 = local + 30 + 本地名长 + 本地附长
    越界(起, 压长)
    const 生 = buf.subarray(起, 起 + 压长)
    const 字节 = method === 0
      ? Buffer.from(生)
      : (method === 8 ? zlib.inflateRawSync(生, { maxOutputLength: Math.max(1, 原长) }) : null)
    if (!字节) throw new Error('不支持的 ZIP 压缩方式（method=' + method + '）：' + 路)
    if (字节.length !== 原长 || crc32(字节) !== crc) throw new Error('ZIP 条目大小或 CRC32 校验失败：' + 路)
    条目.push({ 路, 字节 })
    offset += 46 + 名长 + 附长 + 注长
  }
  return 条目
}

function 从PNG提取卡JSON(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4E || buf[3] !== 0x47) return null
  let pos = 8
  const 候选 = []
  const ekZaParts = []
  const 解串 = (s) => {
    const t = String(s || '').trim()
    if (!t) return null
    if (t[0] === '{') { try { return JSON.parse(t) } catch {} }
    const rawB64 = t.replace(/^ek1:/i, '')
    try {
      const rawBuf = Buffer.from(rawB64, 'base64')
      if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
        const ug = zlib.gunzipSync(rawBuf).toString('utf8').trim()
        if (ug[0] === '{') return JSON.parse(ug)
      }
      const b64 = rawBuf.toString('utf8').trim()
      if (b64[0] === '{') return JSON.parse(b64)
    } catch {}
    return null
  }
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii')
    const data = buf.subarray(pos + 8, pos + 8 + len)
    pos += 12 + len
    if (type === 'ekZa') {
      ekZaParts.push(data)
    } else if (type === 'tEXt') {
      const nul = data.indexOf(0)
      if (nul > 0) {
        const key = data.subarray(0, nul).toString('latin1')
        const obj = 解串(data.subarray(nul + 1).toString('utf8'))
        if (obj) 候选.push({ key, obj })
      }
    } else if (type === 'zTXt') {
      const nul = data.indexOf(0)
      if (nul > 0 && nul + 2 <= data.length) {
        try {
          const key = data.subarray(0, nul).toString('latin1')
          const txt = zlib.inflateSync(data.subarray(nul + 2)).toString('utf8')
          const obj = 解串(txt)
          if (obj) 候选.push({ key, obj })
        } catch {}
      }
    } else if (type === 'iTXt') {
      const nul = data.indexOf(0)
      if (nul > 0 && nul + 3 <= data.length) {
        try {
          const key = data.subarray(0, nul).toString('utf8')
          const compFlag = data[nul + 1]
          let p = nul + 3
          const n1 = data.indexOf(0, p); if (n1 < 0) continue; p = n1 + 1
          const n2 = data.indexOf(0, p); if (n2 < 0) continue; p = n2 + 1
          const payload = data.subarray(p)
          const txt = compFlag === 1 ? zlib.inflateSync(payload).toString('utf8') : payload.toString('utf8')
          const obj = 解串(txt)
          if (obj) 候选.push({ key, obj })
        } catch {}
      }
    } else if (type === 'IEND') break
  }
  if (ekZaParts.length) {
    return readCharacterBundle(极简解ZIP(Buffer.concat(ekZaParts)))
  }
  const 优先 = 候选.find(x => x.obj?.format === 'eleckoi.character-card') || 候选[0]
  return 优先 ? 优先.obj : null
}

function 读取待检卡(卡路) {
  const buf = fs.readFileSync(卡路)
  const pngObj = 从PNG提取卡JSON(buf)
  if (pngObj) return pngObj
  return JSON.parse(buf.toString('utf8'))
}

const 闭段 = String.fromCharCode(10)
const 参 = process.argv.slice(2).filter((x) => !x.startsWith('--'))
const 安静 = process.argv.includes('--安静')
const 目标 = 参[0]

/* ============================================================
   **照抄 ElecKoi 的围栏判据。**
   ------------------------------------------------------------
   从 app.asar 里 product-shared/src/foundation/richMessage.ts 抄的。
   **照抄源码，别照抄结论** —— 这条是上一轮最大的教训。
   ============================================================ */
const 富标记 = /<!--\s*eleckoi\s*:\s*rich\s*-->/i
const 页文档标记 = /(?:<!doctype\s+html\b|<(?:html|head|body)(?:\s|>))/is
const 脚本或样式块 = /<(script|style)(?:\s[^>]*)?>[\s\S]*?<\/\1\s*>/i
const 配对元素 = /<(div|section|article|main|header|footer|nav|aside|table|form|button|details|dialog|canvas|svg|iframe|ul|ol|pre|blockquote)(?:\s|\/?>)/i
const 带样式元素 = /<(?:a|abbr|address|b|blockquote|code|em|figure|h[1-6]|i|img|input|label|li|ol|p|pre|select|small|span|strong|summary|textarea|ul)(?:\s|\/?>)/i

function 遮围栏(源) {
  let 出 = '', 围栏 = '', 长 = 0, 行起 = 0
  const s = String(源)
  while (行起 < s.length) {
    const 换 = s.indexOf(闭段, 行起)
    const 行末 = 换 < 0 ? s.length : 换
    const 行 = s.slice(行起, 行末)
    let 前 = 0
    while (前 < 行.length && 前 < 3 && /[ \t]/.test(行[前])) 前 += 1
    const 剩 = 行.slice(前)
    const 符 = 剩[0] || ''
    const 符长 = (符 === '`' || 符 === '~') ? ((剩.match(new RegExp('^\\' + 符 + '+')) || [''])[0].length) : 0
    if (!围栏 && 符长 >= 3) { 围栏 = 符; 长 = 符长; 出 += ' '.repeat(行.length) }
    else if (围栏 && 符 === 围栏 && 符长 >= 长 && !剩.slice(符长).trim()) { 围栏 = ''; 长 = 0; 出 += ' '.repeat(行.length) }
    else 出 += 围栏 ? ' '.repeat(行.length) : 行
    if (换 >= 0) { 出 += 闭段; 行起 = 换 + 1 } else 行起 = s.length
  }
  return 出
}
function 单层围栏内容(源) {
  const t = String(源).trim()
  const 一 = t.indexOf(闭段)
  if (一 < 0) return null
  const 开 = t.slice(0, 一).trimStart()
  const 符 = 开[0]
  if (符 !== '`' && 符 !== '~') return null
  const 长 = (开.match(new RegExp('^\\' + 符 + '+')) || [''])[0].length
  if (长 < 3) return null
  const 末起 = t.lastIndexOf(闭段) + 1
  if (末起 <= 一) return null
  const 闭 = t.slice(末起).trim()
  const 闭长 = (闭.match(new RegExp('^\\' + 符 + '+')) || [''])[0].length
  if (闭长 < 长 || 闭.slice(闭长).trim()) return null
  return t.slice(一 + 1, 末起).trim()
}
function 认富文档类型(s) {
  if (!s.includes('<') || !s.includes('>')) return null
  const c = String(s).trim()
  if (!c) return null
  if (富标记.test(c)) return '片段'
  if (页文档标记.test(c)) return '整页'
  if (脚本或样式块.test(c) || 配对元素.test(c) || 带样式元素.test(c)) return '片段'
  return null
}
/* **这就是 ElecKoi 真正会拿去渲染的那份东西。**
   第一行是围栏 → 只取里面；否则看整份像不像富文档。 */
function 真渲染内容(替) {
  const 内 = 单层围栏内容(替)
  if (内 && 认富文档类型(内)) return { 用: 内, 走: '围栏内' }
  if (认富文档类型(替)) return { 用: String(替), 走: '整份' }
  return { 用: null, 走: '(不是富文档)' }
}

function 建检查器() {
  const 果 = { 过: 0, 坏: [], 提: [] }
  const 过 = (编号, 话) => { 果.过 += 1; if (!安静) console.log('  ✓ [' + 编号 + '] ' + 话) }
  const 坏 = (编号, 话, 提示) => {
    果.坏.push({ 编号, 话, 提示 })
    console.log('  ★ [' + 编号 + '] ' + 话 + (提示 ? 闭段 + '         → ' + 提示 : ''))
  }
  const 提 = (编号, 话) => { 果.提.push({ 编号, 话 }); console.log('  · [' + 编号 + '] ' + 话) }
  /* **「要作者决定」单独一档。**
     有些 ★ 是我们能修的（重跑一遍就好），有些是**卡本身就坏的**
     ——比如界面指向一个 CDN 上已经不存在的文件（B30）。
     后者不该让整条流水线变红（那不是我们没做好），
     但也不能装作没看见 —— 所以单独一档，交付时说清楚。
     （**不乱猜替代品**：猜错的话玩家看到别人的东西，而且没人知道错了。） */
  const 需作者 = (编号, 话, 提示) => {
    果.需作者 = 果.需作者 || []
    果.需作者.push({ 编号, 话, 提示 })
    console.log('  ▲ [' + 编号 + '] ' + 话 + (提示 ? 闭段 + '         → ' + 提示 : ''))
  }
  return { 果, 过, 坏, 提, 需作者 }
}

/* ============================================================
   **一张卡的体检。** 分五层：读得懂 → 转换没留坑 → 富消息那半边 → 咬不咬自己。
   ============================================================ */
function 体检卡(卡路) {
  const { 果, 过, 坏, 提, 需作者 } = 建检查器()
  let 卡 = null
  try { 卡 = 读取待检卡(卡路) } catch (e) {
    坏('结构', '读不出来 / 不是合法 JSON 或角色卡 PNG：' + String(e.message).slice(0, 140))

    return 果
  }
  const 名 = path.basename(卡路).replace(/\.(?:json|png)$/i, '')
  if (!安静) console.log('')
  console.log('══ ' + 名 + ' ══')

  /* ---------- 第 1 层 · 结构 ---------- */
  if (卡.format !== 'eleckoi.character-card') 坏('结构', 'format 不对：' + 卡.format)
  else 过('结构', 'format 对')
  if (Array.isArray(卡.assets) || Array.isArray(卡.library_assets) || 卡.frontends !== undefined) {
    try {
      validateCardResources(卡)
      过('A0', '角色资源包（头像 / 库资产 / 前端工程）摘要与引用完整')
    } catch (e) {
      坏('A0', '角色资源包校验不通过（导入 PC/安卓 ElecKoi 会直接报错）：' + String(e.message).slice(0, 140),
        '请使用 writeCharacterBundle / 制卡器官方导出链重新封装，确保 manifest.json SHA-256、library_assets hash 与 frontends.projects 文件列表完全同步')
    }
  }
  const 角 = 卡.character || {}
  if (!String(角.name || '').trim()) 坏('结构', 'character.name 是空的 —— ElecKoi 里会显示「未命名」')
  else 过('结构', '卡名「' + 角.name + '」')
  let 库 = null, 变量配 = null
  try { 库 = JSON.parse(卡.setting_library || '{}') } catch (e) { 坏('结构', 'setting_library 不是合法 JSON') }
  try { 变量配 = JSON.parse(卡.variable_config || '{}') } catch (e) { 坏('结构', 'variable_config 不是合法 JSON') }
  const 条目们 = ((库 && 库.versions) || []).flatMap((v) => v.entries || [])
  const 变量们 = (变量配 && 变量配.variables) || []
  const 初态 = (变量配 && 变量配.initial_state) || {}
  const 正则们 = 卡.regex_rules || []
  const 读变量最小 = (v) => (typeof v?.最小 === 'number' && Number.isFinite(v.最小)) ? v.最小 : ((typeof v?.min === 'number' && Number.isFinite(v.min)) ? v.min : null)
  const 读变量最大 = (v) => (typeof v?.最大 === 'number' && Number.isFinite(v.最大)) ? v.最大 : ((typeof v?.max === 'number' && Number.isFinite(v.max)) ? v.max : null)
  过('结构', '设定库 ' + 条目们.length + ' 条 · 变量 ' + 变量们.length + ' 个 · 正则 ' + 正则们.length + ' 条')

  /* ---------- 第 2 层 · 转换管线留下的坑 ---------- */
  /* A1：有变量但初值是空的 → 玩家进去一片 ??? */
  if (变量们.length) {
    if (!Object.keys(初态).length) {
      坏('A1', '有 ' + 变量们.length + ' 个变量，但 initial_state 是空的 —— 玩家进去状态栏会是一片 ???',
        '这一步只在界面上有，命令行要显式补：跑 认变量.mjs 或 补变量.mjs')
    } else 过('A1', '变量初值在（' + Object.keys(初态).length + ' 个顶层键）')

/* A21：变量上下限本身不能是坏的（2026-10-16 加）
   ------------------------------------------------------------
   上下限是「AI 写飞了也不会滚雪球」的那道防线，所以它自己得先是对的：
     · 最小 > 最大 —— 定义就错了，导出成 zod 会直接抛
     · 初值落在范围外 —— 玩家一进去就是个被夹过的数，作者却以为初值是他写的 */
const 带限的 = 变量们.filter((v) => 读变量最小(v) !== null || 读变量最大(v) !== null)
if (带限的.length) {
  const 坏限 = []
  for (const v of 带限的) {
    const 名 = v.title || v.name
    const 小 = 读变量最小(v)
    const 大 = 读变量最大(v)
    if (小 != null && 大 != null && 小 > 大) { 坏限.push(名 + '：最小 ' + 小 + ' 大于最大 ' + 大); continue }
    const 初 = 初态[名]
    if (typeof 初 === 'number' && isFinite(初)) {
      if (小 != null && 初 < 小) 坏限.push(名 + '：初值 ' + 初 + ' 小于最小值 ' + 小)
      else if (大 != null && 初 > 大) 坏限.push(名 + '：初值 ' + 初 + ' 大于最大值 ' + 大)
    }
  }
  if (坏限.length) 坏('A21', '变量上下限有问题（' + 坏限.length + ' 个）：' + 坏限.join('；'), '去「变量」页改那条变量的最小/最大值，或者改初值')
  else 过('A21', '变量上下限都对得上（' + 带限的.length + ' 个带范围）')
} else 过('A21', '没有变量设上下限（不适用）')

/* A22：数值系统的关键变量必须有上下限（黄）
   ------------------------------------------------------------
   玩_ / 好感度_（旧名 心轴_） / 心墙_ 是 AI 每轮都在改的那几个 —— 没有硬夹的话，
   一次写飞（比如 +50）就再也回不来了。这条只提醒，不拦交付。 */
const 该有上限的 = 变量们.filter((v) => /^(玩_|好感度_|心轴_|心墙_)/.test(String(v.title || v.name || '')))   /* 好感度_ 是新名，心轴_ 是旧名：两套都认（P20） */
const 漏限的 = 该有上限的.filter((v) => 读变量最小(v) === null && 读变量最大(v) === null)
if (漏限的.length) 提('A22', '这几个数值系统变量没有上下限（' + 漏限的.map((v) => v.title || v.name).join('、') + '）—— AI 写飞了没有硬夹兜底')
else if (该有上限的.length) 过('A22', '数值系统变量都有上下限（' + 该有上限的.length + ' 个）')
else 过('A22', '没有数值系统变量（不适用）')

/* A23：旧名提醒（P20 术语统一）—— 好感度_ 是新名，心轴_ 是旧名。
   两套都认（老卡照跑、上下限照查），这里只提醒一句：新卡别再用旧名。只提黄，不拦交付。 */
const 旧名变量们 = 变量们.filter((v) => /^心轴_/.test(String(v.title || v.name || '')))
if (旧名变量们.length) 提('A23', '这张卡用的是旧名 心轴_（新名 好感度_）：' + 旧名变量们.map((v) => v.title || v.name).join('、') + '；编译两套都认，新建变量请用新名')
  } else 过('A1', '这张卡没有变量（不适用）')

  /* A2：外链残留（离线打不开） */
  const 全部替 = 正则们.map((r) => String(r.replacement || ''))
  const 外链 = []
  for (const t of 全部替) for (const m of t.matchAll(/https?:\/\/[^\s"'\\)\]]+/g)) 外链.push(m[0])
  const 留的0 = [...new Set(外链.filter((u) => !/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u)))]
  /* **`.load()` 加载的页面单独判 —— 那条可能要命。**
     别的外链多半是字体、图片、音乐：加载不上是「少点东西」。
     而 `$('body').load(CDN地址)` 加载的是**整个界面** —— 加载不上就是一片空白。
     转换的时候 外链内联.mjs 会把它们抓下来放进「本地页」盒子里，
     运行期由兼容层接管（tavern-compat.js 里的「本地页缓存」）。
     所以这里查两件事：① 是不是还没有盒子；② 盒子里的地址全不全。 */
  const 页面要 = new Map()      /* 规则下标 → Set(地址) */
   const 盒子里 = new Set()
   const 缺口里 = new Set()
   正则们.forEach((r, k) => {
     const t = String(r.replacement || '')
     const 集 = new Set()
     for (const m of t.matchAll(/\.load\(\s*(['"])(https?:\/\/[^'"]+)\1/gi)) {
       /* **作者自己的开发地址不算。** 实测 租借男友 里同时有两条：
            https://cdn.jsdelivr.net/gh/…/租借男友/index.html   ← 真的要内联
            http://localhost:5500/dist/租借男友/index.html      ← 作者本机，谁也拉不到
          报出来只会是假警报。 */
       if (/^https?:\/\/(127\.0\.0\.1|localhost)([:\/]|$)/i.test(m[2])) continue
       集.add(m[2])
     }
     if (集.size) 页面要.set(k, 集)
     const b2 = /id=["']eleckoi-本地页["'][^>]*>([\s\S]*?)<\/script>/i.exec(t)
     if (b2) { try { for (const k2 of Object.keys(JSON.parse(b2[1]) || {})) 盒子里.add(k2) } catch (e) {} }
     /* 「试过、拉不到」的地址记在另一个盒子里（外链内联.mjs 写的）。
        它和「还没去拉」必须分开 —— 前者要作者决定，后者是我们的流程没跑完。 */
     const b3 = /id=["']eleckoi-本地页缺["'][^>]*>([\s\S]*?)<\/script>/i.exec(t)
     if (b3) { try { for (const k3 of JSON.parse(b3[1]) || []) 缺口里.add(k3) } catch (e) {} }
   })
   if (页面要.size) {
     const 没拉 = [], 拉不到 = []
     for (const [k, 集] of 页面要) {
       for (const u of 集) {
         if (盒子里.has(u)) continue
         const 条 = { 名: String(正则们[k].name), 址: u }
         if (缺口里.has(u)) 拉不到.push(条); else 没拉.push(条)
       }
     }
     if (没拉.length) {
       坏('A2', '有 ' + 没拉.length + ' 个「整块界面」的页面**还没去拉**：' + 没拉.slice(0, 2).map((x) => x.址.slice(-44)).join('  '),
         '跑 外链内联.mjs')
     }
     if (拉不到.length) {
       需作者('A2', '有 ' + 拉不到.length + ' 个「整块界面」的页面**试过了、拉不到**（CDN 上是 404）：' + 拉不到.slice(0, 2).map((x) => x.址.slice(-44)).join('  '),
         '这不是我们能修的 —— **要作者决定**（别自己挑个替代品：猜错的话玩家看到的是别人的界面）')
     }
     if (!没拉.length && !拉不到.length) 过('A2', 页面要.size + ' 处「界面靠 CDN」的页面都进了本地页盒子（' + 盒子里.size + ' 个）')
   } else 过('A2', '没有 $().load(外链) 这种「整块界面靠 CDN」的加载')
  /* 已经进「本地页」盒子的地址不用再列一遍 —— 它已经被接管了。
     （不剔掉的话，租借男友那张卡会一直报「还留着 1 个外链」，
       而那个外链正是盒子里那份的钥匙，属于正常。） */
  const 留的 = 留的0.filter((u) => !盒子里.has(u))
  if (留的.length) 提('A2', '还留着 ' + 留的.length + ' 个外链（字体/图片/音乐这类，离线时打不开）：' + 留的.slice(0, 3).map((u) => u.slice(0, 48)).join('  '))
  else 过('A2', '正则里没有别的外部链接（离线也能跑）')

  /* A5：酒馆那套「运行期宏」—— ElecKoi 一个都不认。
     ------------------------------------------------------------
     **从源码读出来的硬事实**（product-shared/src/foundation/characterCardMacros.ts）：
     ElecKoi 的宏表里**只有 `{{user}}` 和 `{{char}}`**（`/\{\{\s*(user|char)\s*\}\}/gi`），
     别的 `{{…}}` 它一概不动 —— 原样留着当文字。

     所以「残留宏」分两种，只有第一种是真问题：

       ① **运行期宏**（`{{random:}}` `{{pick:}}` `{{roll:}}`）——
          酒馆会在跑的时候换成结果，ElecKoi 不换 → 玩家看到的是那串源码。
          `修卡.mjs` 的 宏安全化 会把它们改写成「（随机取其一：…）」这种文字。
       ② 别的 `{{…}}`（`{{true/false}}`、`{{1号位宝可梦}}`）—— **无害**。
          它们本来就是「模板里的占位示例」，留着当文字是对的。
          （第一版按「凡是 {{x}} 都算残留」报，把这类占位全报了出来 —— 假警报。）

     另外：走**提示词路**的规则里，任何 `{{…}}` 都会被 AI 照抄，
     所以那一路还要兜底摘掉（这一条由 修卡.mjs 的 摘野宏 负责）。
     ============================================================ */
  const 运行期宏 = /\{\{\s*(random|pick|roll)\s*[:：]/gi
  const 残留 = new Set()
  for (const t of 全部替) for (const m of String(t).matchAll(运行期宏)) 残留.add(m[0].slice(0, 16))
  if (残留.size) 坏('A5', '正则里还留着酒馆的运行期宏 ' + 残留.size + ' 处：' + [...残留].slice(0, 4).join(' '), 'ElecKoi 不会把它们换成结果，玩家会看到源码 —— 跑 修卡.mjs 的宏安全化')
  else 过('A5', '没有残留的运行期宏（random / pick / roll）')
  /* 提示词路上的野宏 —— 会被 AI 照抄 */
  const 提示路 = 正则们.filter((r) => r.promptOnly || (!r.displayOnly && !r.promptOnly))
  const 野宏 = new Set()
  for (const r of 提示路) {
    for (const m of String(r.pattern || '').concat(String(r.replacement || '')).matchAll(/\{\{([^{}]{1,60})\}\}/g)) {
      if (!/^\s*(user|char)\s*$/i.test(m[1])) 野宏.add(m[0].slice(0, 20))
    }
  }
  if (野宏.size) 提('A5', 提示路.length + ' 条走提示词路的规则里还有 ' + 野宏.size + ' 种 {{…}}：' + [...野宏].slice(0, 3).join(' ') + '（AI 会照抄；修卡会自动摘掉）')
  else 过('A5', '提示词路上没有野宏')

  /* A20：要 AI 按格式写原文的正则，必须有「输出格式规定」接着 */
  const 要格式 = 正则们.filter((r) => {
    const t = String(r.replacement || '')
    if (t.includes('$&')) return false                 /* 接在原文后面显示的，不用 AI 写 */
    const 内 = 真渲染内容(t)
    if (内.用) return false                            /* 重前端，也不用 */
    return /【|\[状态|<状态>|```/.test(t)
  })
  const 有原生前端 = Array.isArray(卡.frontends?.projects) && 卡.frontends.projects.length > 0
  const 启用正则们 = 正则们.filter((r) => r && r.enabled !== false)
  const 要格式启用 = 启用正则们.filter((r) => {
    const t = String(r.replacement || '')
    if (t.includes('$&')) return false
    const 内 = 真渲染内容(t)
    if (内.用) return false
    return /【|\[状态|<状态>|```/.test(t)
  })
  const 有格式条 = 条目们.some((e) => /输出格式规定|对话与立绘格式|开战格式|回合说明/.test(String(e.title || '')))
  if (要格式启用.length && !有格式条) 坏('A20', '有 ' + 要格式启用.length + ' 条正则要 AI 按格式写原文，但设定库里没有「输出格式规定」—— AI 不会写，正则永远不命中', '去「正则」页点「建起来」')
  else if (要格式启用.length) 过('A20', 要格式启用.length + ' 条要 AI 写格式的，都有输出格式条目接着')
  else 过('A20', '没有需要 AI 配合写格式的启用正则（不适用）')

  /* B20：有变量就必须有一条讲「变量怎么改」的（或由原生 frontends 程序结算） */
  if (变量们.length) {
    const 有 = 有原生前端 || 条目们.some((e) => /变量更新|事件回执|开战格式|回合说明/.test(String(e.title || '')) || /eleckoi_apply_variable_patch|变量更新必须用工具|@@K|@@G|事件回执/.test(String(e.content || '')))
    if (!有) 坏('B20', '有变量，但设定库里没有一条讲「变量怎么改」—— AI 回复了变量也不会动', '跑 修卡.mjs 的 变量更新协议')
    else 过('B20', 有原生前端 ? '由原生前端程序结算变量' : '有「变量更新」约定条目')
  } else 过('B20', '没有变量（不适用）')

  /* B21：不能教 AI 用酒馆那套变量协议。
     ------------------------------------------------------------
     **判据要收窄。** 我们自己的「变量更新必须用工具」那一条**故意**把
     `<UpdateVariable>` / `<JSONPatch>` 列出来说「这三个在本环境作废」——
     那是正确的写法，拿它去报就是假警报。
     （第一版就报了 4 张卡，全是这一条。）

     所以：内容里同时出现「这些标签」和「作废 / 不解析 / 必须用工具」的，
     算已经交代清楚了，放过。
   ============================================================ */
  const 死标签 = /<UpdateVariable>|<JSONPatch>|json_patch/
  const 已交代 = /作废|不解析|必须用工具|一字不认|全都作废/
  const 死格式 = 条目们.filter((e) => {
    const c = String(e.content || '')
    return 死标签.test(c) && !已交代.test(c)
  })
  if (死格式.length) {
    const 话 = 死格式.length + ' 条设定在教 AI 用酒馆那套变量协议（<UpdateVariable> / <JSONPatch>）—— ElecKoi 一个字都不认'
    if (变量们.length) 坏('B21', 话, '跑 变量格式.mjs（它只在有变量的卡上生效）')
    else 提('B21', 话 + '（这张卡没有变量，所以不影响；留着不动也行）')
  } else 过('B21', '没有教 AI 用酒馆变量协议的条目')

  /* ---------- 第 3 层 · 富消息那半边 ---------- */
  const 带层 = 启用正则们.filter((r) => String(r.replacement || '').includes('eleckoi-tavern-shim'))
  const 重前端 = 启用正则们.filter((r) => {
    const 内 = 真渲染内容(String(r.replacement || ''))
    return !!内.用 && /<script|<style/i.test(内.用)
  })
  if (!带层.length) {
    /* 原生页（带 <meta name="eleckoi-author-api"> 或卡自带 frontends.projects）**不需要**兼容层 —— 文档：
       「此入口不加载兼容脚本、浏览器库或旧全局对象」。判据要认得它，否则每张原生卡都被误报。 */
    const 是原生页 = 重前端.filter((r) => /eleckoi-author-api/.test(String(r.replacement || '')))
    const 还要兼容层的 = 有原生前端 ? [] : 重前端.filter((r) => !/eleckoi-author-api/.test(String(r.replacement || '')))
    if (还要兼容层的.length) 坏('A8', '有 ' + 还要兼容层的.length + ' 条重前端正则，但一条都没插兼容层', '跑 修卡.mjs')
    else if (有原生前端 || 是原生页.length) 过('A8', 有原生前端 ? '使用原生前端工程（frontends.projects，不需要旧正则兼容层）' : ('有 ' + 是原生页.length + ' 条**原生页**（自带 SDK 声明，不需要兼容层）'))
    else 过('A8', '没有重前端（不适用）')
  } else {
    /* B24：盒子必须在 ElecKoi 真取到的那份内容里 —— 「改了没效果」的头号原因 */
    let 盒丢 = 0, 围栏没认出 = 0
    for (const r of 带层) {
      const 原 = String(r.replacement || '')
      const 内 = 真渲染内容(原)
      /* **两条都要验。** 只验「盒在不在」不够 ——
         踩过的：盒子插进去了，但**粘在收尾围栏那一行上**，
         于是围栏认不出、ElecKoi 退到「整份当 HTML」，
         那三行反引号会当正文显示。
         而只查 `includes('eleckoi-原文')` 时它是**绿的**（全串里当然有）。 */
      const 首行是栏 = /^(?: {0,3})(`{3,}|~{3,})/.test(原.trim())
      if (首行是栏 && 内.走 !== '围栏内') 围栏没认出 += 1
      if (!内.用 || !内.用.includes('eleckoi-原文')) 盒丢 += 1
    }
    if (围栏没认出) 坏('B24', 围栏没认出 + ' 处「首行是围栏，但收尾围栏认不出来」—— ElecKoi 会退到「整份当 HTML」，三行反引号会显示成正文',
      '多半是插东西的时候把收尾围栏粘到了别的行尾上（块的两头都要有换行）')
    if (盒丢) 坏('B24', 盒丢 + ' 处兼容层没进到 ElecKoi 真渲染的那份内容里 —— **改了也不会有任何效果**', '看 B24（围栏：ElecKoi 只取围栏里面的内容）')
    if (!围栏没认出 && !盒丢) 过('B24', '兼容层都在 ElecKoi 会取到的那份内容里，而且围栏认得出（' + 带层.length + ' 处）')
    /* ============================================================
       **卡里那份兼容层，是不是磁盘上这一份。**
       ------------------------------------------------------------
       兼容层是**同一份代码塞进每一张卡**。改了磁盘那份、忘了重出卡，
       卡就一直是旧的 —— 而且**看不出来**（界面照跑，只是某个功能不生效）。
       这次就这样踩了：修好了 shim，13 张卡还是旧的，白测半天。

       判据：把卡里那份和磁盘那份各取一段指纹比一下。
       不一样就报 ★（附带「跑 node 修卡.mjs 重出一遍」的提示）。

       磁盘那份读不到就跳过 —— 卡体检也可能被单独拿去用（比如别人只拷了卡）。
       ============================================================ */
    try {
      const 磁盘路 = path.join(path.dirname(fileURLToPath(import.meta.url)), 'prototype', 'tavern-compat.js')
      if (fs.existsSync(磁盘路)) {
        const 磁盘文 = fs.readFileSync(磁盘路, 'utf8')
        const 短 = (s) => { let h = 0; for (let k = 0; k < s.length; k += 1) { h = (h * 31 + s.charCodeAt(k)) | 0 } return (h >>> 0).toString(36) }
        for (const r of 带层) {
          const mt = /atob\("([A-Za-z0-9+/=]{500,})"\)/.exec(String(r.replacement || ''))
          if (!mt) continue
          const 卡里文 = Buffer.from(mt[1], 'base64').toString('utf8')
          if (卡里文 === 磁盘文) { 过('B37', '卡里的兼容层和磁盘上那份一致（' + 短(卡里文) + '）') }
          else {
            坏('B37', '卡里的兼容层不是磁盘上这一份（卡里 ' + 短(卡里文) + ' vs 磁盘 ' + 短(磁盘文) + '）—— **改了兼容层但没重出卡**，卡跑的还是旧的',
              'node 修卡.mjs <卡.json> --写出 <卡.json>　（幂等，重出一遍就好）')
          }
          break
        }
      }
    } catch (e) { console.log('  · [B37] 查不了：' + e.message) }
  }

  /* ---------- 第 4 层 · 兼容层本身（能不能跑） ---------- */
  if (带层.length) {
    const 全 = 正则们.map((r) => String(r.replacement || '')).join('')
    const m = /atob\("([A-Za-z0-9+/=]{200,})"\)/.exec(全)
    if (!m) 坏('A9', '兼容层里找不到 base64 正文 —— 层是空壳，跑不起来')
    else {
      let s = ''
      try { s = Buffer.from(m[1], 'base64').toString('utf8') } catch (e) { 坏('A9', 'base64 解不出来：' + e.message) }
      if (s) {
        if (s.includes('\uFFFD')) 坏('A9', '解出来的中文是乱码 —— base64 解码没走 UTF-8（TextDecoder）')
        else 过('A9', '兼容层解出来 ' + s.length + ' 字，中文正常')
        /* 能力清单：这些是「卡里那个界面能不能活」的必需品 */
        const 要会 = [
          ['跨帧采集', 'eleckoi-原文', '从父窗口读整段聊天（不读就只有「等待剧情内容」）'],
          ['同步楼层号', '楼层数缓', 'getLastMessageId 必须同步返回数字'],
          ['范围查询', 'function 掐范围', 'getChatMessages("2-5") 这种区间写法'],
          ['高度反打架', '默认高', '不和 ElecKoi 自己那套量法互相顶'],
          ['事件解包', 'function 解包', 'eventOn 的返回值要能 .stop()'],
          ['跨帧变量', '跨帧变量', '玩家填过的东西下一条消息还记得'],
        ]
        for (const [名2, 针, 为] of 要会) {
          if (s.includes(针)) 过(名2, '兼容层带「' + 名2 + '」')
          else 坏(名2, '兼容层缺「' + 名2 + '」—— ' + 为, '兼容层是 prototype/tavern-compat.js，改完必须重跑 修卡.mjs')
        }
        /* E-086：同一个作用域里重复的 var 声明会把前面读到的值清空 */
        /* E-086：同一个函数里 `var` 了同一个名字 → 后面那句把前面那处的值清空。
           **必须真的算作用域** —— 不同函数里同名是家常便饭，
           按「文件里出现过两次」报会出一堆假警报（第一版就是那样，一张卡报 30 个名字）。 */
        const 重名 = 查重复声明(s)
        if (重名.length) {
          const 列 = [...new Set(重名.map((x) => x.名))]
          坏('E-086', '兼容层里有 ' + 重名.length + ' 处「同一个函数里 var 了同一个名字」：' + 列.slice(0, 6).join(' '),
            '后面那句会把前面读到的值清空 —— 不报错、不崩，只是「值莫名其妙是空的」')
        } else 过('E-086', '兼容层里没有重复声明（按函数域算的）')
        const 裸尾 = new RegExp('<' + '/' + 'script', 'i')
        if (裸尾.test(s)) 坏('注入', '兼容层正文里有裸的脚本收尾标签 —— 原样注入时会被 HTML 截断（要写成转义形式）')
        else 过('注入', '兼容层正文里没有裸的收尾标签')
      }
    }
  } else 过('A9', '没有兼容层（不适用）')

  /* ---------- 第 5 层 · 会不会咬到自己 ---------- */
  /* 条目正文里的收尾标签：原样注入会截断 */
  const 咬的 = 条目们.filter((e) => new RegExp('<' + '/' + 'script', 'i').test(String(e.content || '')))
  if (咬的.length) 提('注入', 咬的.length + ' 条设定正文里有脚本收尾标签 —— 如果这条会被原样注入 HTML，会当场截断')
  else 过('注入', '设定条目正文干净')

  /* A17：文件名里的换行 / 怪异字符 */
  if (/[\r\n\t]/.test(名)) 坏('A17', '卡名里有换行/制表符 —— 存盘和导入都会出怪事')
  else 过('A17', '卡名干净')

    /* ============================================================
       **单条设定超过 4 万字 —— 内容会被 ElecKoi 静默丢掉。**
       ------------------------------------------------------------
       判据来自 ElecKoi 自己的源码：
         settingInjections(context) …
           content: entry.content.slice(0, 40_000),
       **不报错、不提示**，作者只会发现「AI 好像忘了我写的后半段」。
       实测《异世界重生录》[重制版] 的「角色描述」47,701 字 → 丢 7,701 字。
       **报 ▲ 不报 ★**：这不是卡的毛病，是 ElecKoi 这个客户端的限制 ——
       卡拿到别的客户端可能一点事没有。拆不拆、怎么拆，作者自己判断。
       （界面上那条提示在「设定库预览」页最上面，带一个会讲的拆卡按钮。
         脚本这一条是给**流水线**看的 —— 转完卡就该知道有没有这么一条。）
       ============================================================ */
    const 上限 = (typeof 单条注入上限 === 'number') ? 单条注入上限 : 40000
    /* **字段名两边不一样**：导出的卡里叫 `content`，工作室内存里叫 `body`。
       这里读的是导出后的卡，所以取 content（body 那个留作兜底）。 */
    const 超长 = 条目们.filter(function (e) { return String(e.content || e.body || e.digest || '').length > 上限 })
    if (超长.length) {
      const 丢 = 超长.reduce(function (n, e) { return n + (String(e.content || e.body || e.digest || '').length - 上限) }, 0)
      需作者('B38', 超长.length + ' 条设定超过 ElecKoi 的单条 ' + 上限.toLocaleString() + ' 字上限，一共会丢掉 ' + 丢.toLocaleString() + ' 字：' +
        超长.slice(0, 3).map(function (e) { return String(e.title || e.id) + ' ' + String(e.content || '').length + ' 字' }).join('　'),
        '这不是卡的毛病（是 ElecKoi 的限制）。要么不管，要么在工作室「设定库预览」页点「帮我拆开这一条」—— 那儿把关键词/关系/变量/正则的影响都写清楚了')
    } else 过('B38', '没有超过 4 万字的设定')

  /* ============================================================
     第 6 层 · 富消息前端（B39~B48）
     ------------------------------------------------------------
     规矩写在 `ElecKoi制卡器-前端与状态栏-条例.md` 第二十四条，
     编号一对一。改这里的时候**条例那张表也要跟着改**。
     ============================================================ */
  const 去层 = (s) => String(s || '').replace(/atob\(\s*"([A-Za-z0-9+/=]{200,})"\s*\)/g, '⟨兼容层⟩')
  const 页面们 = 正则们.map((r, i) => ({ i, 名: String(r.name || i), 文: 去层(r.replacement) }))
    .filter((x) => /<html|<body|<script|<div|<!doctype/i.test(x.文))
  const 页面文 = 页面们.map((x) => x.文).join('\n')

  /* ---------- B39 · 卡的正文外壳（界面靠它切正文） ---------- */
  /* 这是 2026-10-15 栽过的那次：协议里一句「正文里只能有剧情」被 AI 扩大解释，
     把卡的 `<content>` 外壳丢了 → 界面切不出正文 → 一片空白。
     外壳从**开场白**里认 —— 开场白一定是按卡的格式写的。 */
  const 认壳 = () => {
    const 试 = (文) => {
      const s = String(文 || '')
      const m = s.match(/^\s*<([^\s/>]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/)
      if (!m) return ''
      if (m[1].length > 20) return ''
      if (/open|start|first|开场|首页|序章/i.test(m[1])) return ''   /* 开场专用标记，不是每轮的外壳 */
      if (String(m[2]).trim().length < 80) return ''                /* 壳里没正文 = 占位标记 */
      const 尾 = s.replace(/(\s*<[^\s/>]+\/>\s*)+$/, '').trimEnd()
      const 名2 = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (!new RegExp('</' + 名2 + '\\s*>$').test(尾)) return ''
      return m[1]
    }
    let 壳 = 试(角.opening)
    if (壳) return 壳
    for (const e of 条目们) for (const o of e.opening_messages || []) { 壳 = 试(o.content); if (壳) return 壳 }
    return ''
  }
  const 本壳 = 认壳()
  /* ============================================================
     **认不出就不报 —— 这条是刻意「宁可不查」的。**
     ------------------------------------------------------------
     试过两版更「积极」的判据，全是噪音：
       第一版：有富消息页面就报   → 10/12 张卡都报（自给自足的界面根本不需要外壳）
       第二版：卡里有非标准收尾标签就报 → 还是 10/12 张
              （`</title>` `</Principle>` `</RotomStatusBlock>` 那些是 **AI 输出格式标记**，
                不是界面外壳 —— 静态上分不出来）

     **假警报比不查更坏**：作者看两次就不看这一栏了，真问题反而被淹掉。
     （这条我们自己踩过，记在「制卡改造总账」里。）

     所以 B39 只报**认出来了**这一种情况；真正会把卡弄坏的那条路
     由 **B40**（协议 vs 外壳）拦 —— 那一条是精确的，不会误报。
     ============================================================ */
  if (本壳) 过('B39', '卡片正文外壳『<' + 本壳 + '>』——从开场白里认出来的（协议里要点名写它）')
  else 过('B39', '开场白里没有正文外壳（界面自给自足，不适用）')
  /* **协议条要挑对。** 卡里可能有两处都含 `eleckoi_apply_variable_patch`：
     酒馆原卡那条 `[mvu_update]变量输出格式`，和 ElecKoi 这份 `【ElecKoi·…】`。
     要判的是**后者** —— 它是工作室生成、也是真正给 AI 下命令的那一条。 */
  const 协议条 = 条目们.find((e) => /ELECKOIVARPROTO/i.test(String(e.id || '')) || String(e.title || '').includes('ElecKoi'))
    || 条目们.find((e) => String(e.content || '').includes('eleckoi_apply_variable_patch'))

  /* ---------- B40 · 协议和外壳有没有打架 ---------- */
  if (协议条) {
    const 正文 = String(协议条.content || '')
    /* 概括式禁止：只点了「变量更新」那三个标签，却说「正文里」怎么怎么样。
       模型会把它扩大解释成「正文不许有任何标记」。 */
    const 概括禁 = /正文(?:里|中)?(?:只|不能)(?:能)?(?:有|放|写)[^。\n]{0,12}(?:剧情|文字|正文)(?![^。\n]*<(?:UpdateVariable|JSONPatch))/.test(正文)
    if (概括禁) {
      坏('B40', '变量更新协议里有一句概括式禁止（「正文里只能有…」）—— AI 会扩大解释成「正文不许有任何标记」，把卡自己的正文外壳一起丢掉，界面就是一片空白',
        '把它改成点名说清：「作废的只有 <UpdateVariable>/<JSONPatch>/json_patch 这三种」，并紧跟一句「这张卡自己的正文格式一个字都不能少」。修法见 修卡.mjs 的 变量更新协议()')
    } else if (本壳 && !正文.includes('正文外壳')) {
      需作者('B40', '这张卡的正文外壳是 <' + 本壳 + '>，但协议里没有点名要求 AI 每轮都包这层壳 —— 它可能自己丢掉，界面就切不出正文',
        '协议里加一句「正文要包在 <' + 本壳 + '> … </' + 本壳 + '> 里」。修卡.mjs 的 认正文本壳() 会自动认出来并写进去 —— 重跑一遍 修卡.mjs 就好')
    } else if (本壳) {
      过('B40', '协议点名了正文外壳 <' + 本壳 + '>（和开场白一致）')
    } else {
      过('B40', '协议没有概括式禁止')
    }
  } else if (本壳) {
    过('B40', '没有变量更新协议（不适用）')
  }

  /* ---------- B41 · replacement 里写了 EJS ---------- */
  /* **必须排掉「正则字面量里的 EJS」。**
     第一版直接 `<%=?…%>` 一扫就报 —— 结果命定之诗的 `战斗&生产制作美化` 中招，
     打开一看是 **lodash 模板编译器自带的那三个正则**：

         kt=/<%-([\s\S]+?)%>/g, Ot=/<%([\s\S]+?)%>/g, It=/<%=([\s\S]+?)%>/g

     那是库的源码，不是卡写的 EJS。判据：**前面紧跟 `/` 的 = 正则字面量，跳过**；
     正文里真正会显示给玩家的 EJS 长这样：`<div><%= getvar("潮位") %></div>`。 */
  {
    const 有EJS = []
    for (const x of 页面们) {
      for (const m of x.文.matchAll(/<%=?[\s\S]{0,200}?%>/g)) {
        const 前 = x.文.slice(Math.max(0, m.index - 3), m.index)
        if (/\/\s*$/.test(前)) continue                       /* 正则字面量（lodash 那三个）*/
        if (/\[\\s\\S\]|\.\*\?|\[\^/.test(m[0])) continue      /* 内容像正则，不像模板表达式 */
        有EJS.push(x.名)
        break
      }
    }
    const 名s = [...new Set(有EJS)]
    if (名s.length) {
      坏('B41', '正则替换里有 EJS（' + 名s.slice(0, 3).join(' ') + '）—— 玩家那条路上不执行 EJS，会原样显示源码给玩家看',
        '换成 {{get_message_variable::路径}}（只能填值，不能判分支）。要判分支/算派生量就得用 iframe + JS')
    } else 过('B41', '正则替换里没有 EJS')
  }

  /* ---------- B42 · {{get_message_variable::X}} 的路径存不存在 ---------- */
  {
    const 路径s = new Set()
    for (const t of 全部替) {
      for (const m of String(t).matchAll(/\{\{\s*(?:get|format)_message_variable\s*::\s*([^}]+?)\s*\}\}/g)) 路径s.add(m[1])
    }
    const 顶层 = new Set(Object.keys(初态 || {}))
    for (const v of 变量们) { const p = String(v.path || v.name || v.key || '').split('.')[0]; if (p) 顶层.add(p) }
    const 缺 = [...路径s].filter((p) => {
      const 头 = String(p).split('.')[0]
      return 头 && 头 !== 'stat_data' && !顶层.has(头)
    })
    if (!路径s.size) 过('B42', '没有用 {{…_message_variable::…}}（不适用）')
    else if (缺.length) {
      需作者('B42', '有 ' + 缺.length + ' 个宏读的变量在卡里找不到：' + 缺.slice(0, 5).join(' '),
        '取不到会原样显示成 null。可能写在别处（局部变量/别的地方种的），也可能真的写错了 —— 打开工作室的变量页对一下')
    } else 过('B42', '宏读的变量路径都在（' + 路径s.size + ' 个）')
  }

  /* ---------- B43 · 富消息页面缺错误兜底 ---------- */
  /* **兼容层自己带兜底**（prototype/tavern-compat.js 里有 window.addEventListener('error')），
     所以带兼容层的页面不算「没有兜底」—— 第一版没算这个，整片假警报。
     另外 `.load(CDN)` 那种一行加载器也不算「页面自己的脚本」，
     真正的错误发生在被加载的那个页面里，在这儿加兜底也没用。
     判据：**去兼容层之后还有 ≥200 字的内联脚本**，才算「页面自己有逻辑」。 */
  {
    const 有兜底 = (文) => /addEventListener\(\s*['"]error['"]/.test(文)
      || /onerror\s*=/.test(文)
      || /eleckoi-tavern-shim/.test(文)
    const 实质脚本 = (文) => {
      const 净 = 文.replace(/eleckoi-tavern-shim[\s\S]{0,800}?\}\)\(\)/g, '⟨层⟩')
      let 长 = 0
      for (const m of 净.matchAll(/<script(?![^>]*type\s*=\s*["'](?:text\/plain|application\/json)["'])[^>]*>([\s\S]*?)<\/script>/gi)) {
        长 = Math.max(长, m[1].trim().length)
      }
      return 长 >= 200
    }
    const 差 = 页面们.filter((x) => 实质脚本(x.文) && !有兜底(x.文))
    if (差.length) {
      坏('B43', '有 ' + 差.length + ' 份页面带脚本但**没有错误兜底**（' + 差.map((x) => x.名).slice(0, 3).join(' ') + '）—— 宿主的行为是「脚本一抛错，整块界面换成错误框」',
        '页面里加 window.addEventListener("error", …) 和 addEventListener("unhandledrejection", …)。应用页的 脚本体() 里已经有这两行，照抄')
    } else 过('B43', '带脚本的页面都有错误兜底' + (页面们.length ? '' : '（没有带脚本的页面）'))
  }

  /* ---------- B44 · 外链媒体没拉平 ---------- */
  {
    const 漏 = []
    for (const x of 页面们) {
      for (const m of x.文.matchAll(/<(img|audio|video|source)\b[^>]*\bsrc\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
        if (/^https?:\/\/(127\.0\.0\.1|localhost)([:\/]|$)/i.test(m[2])) continue
        漏.push(x.名 + ' → ' + m[2].slice(0, 60))
      }
    }
    if (漏.length) {
      坏('B44', '有 ' + 漏.length + ' 个外链媒体没内联：' + 漏.slice(0, 3).join('　'),
        '宿主的行为是「一个资源加载失败 → 整块界面变错误框」。跑 外链内联.mjs 把它们抓下来内联（小图/短音效直接内联）')
    } else 过('B44', '没有残留的外链媒体')
  }

  /* ---------- B45 · 多页跳转 ---------- */
  {
    const 跳 = 页面们.filter((x) => /\blocation\s*\.\s*(?:href\s*=|replace\s*\(|assign\s*\()/.test(x.文))
    if (跳.length) {
      坏('B45', '页面里有跳转（' + 跳.map((x) => x.名).slice(0, 3).join(' ') + '）—— 宿主每个文档只发一次 frontend-ready、**从不重发**，一跳转界面可能永久空白',
        '改成单页多步：步骤用 JS 切，不重新加载文档')
    } else 过('B45', '页面里没有跳转（单页）')
  }

  /* ---------- B46 · 自己写了高度逻辑 ---------- */
  {
    const 自己量 = []
    for (const x of 页面们) {
      if (/new\s+ResizeObserver/.test(x.文) && /height|Height/.test(x.文)) 自己量.push(x.名 + '(ResizeObserver)')
      else if (/setInterval\s*\([^)]{0,120}(?:scrollHeight|offsetHeight|clientHeight)/.test(x.文)) 自己量.push(x.名 + '(定时量高)')
    }
    if (自己量.length) {
      坏('B46', '页面在自己写高度逻辑（' + 自己量.slice(0, 3).join(' ') + '）—— 会和兼容层那套打架',
        '高度一律交给兼容层：**一行都别自己写**。2026-10 那两个「每 3 秒跳一次」就是这么来的（缩探 + 死区报旧值）')
    } else 过('B46', '页面没有自己写高度逻辑')
  }

  /* ---------- B47 · 体积超软线 ---------- */
  {
    const 软卡 = 30 * 1024 * 1024, 软媒体 = 20 * 1024 * 1024
    let 卡字节 = 0, 媒体字节 = 0
    try { 卡字节 = fs.statSync(卡路).size } catch (e) {}
    for (const a of 卡.assets || []) 媒体字节 += Number(a.bytes || 0) || Math.round(String(a.data || '').length * 0.75)
    const 话 = []
    if (卡字节 > 软卡) 话.push('卡 ' + (卡字节 / 1048576).toFixed(1) + 'MB > 软线 30MB')
    if (媒体字节 > 软媒体) 话.push('媒体 ' + (媒体字节 / 1048576).toFixed(1) + 'MB > 软线 20MB')
    if (话.length) {
      提('B47', 话.join(' · ') + ' —— 导入导出会变慢、玩家下载也慢',
        '硬上限是卡 96MB / 媒体 48MB（ElecKoi 与工作室同一把尺子），所以不会导不进；但能压就压')
    } else 过('B47', '体积在校内（卡 ' + (卡字节 / 1048576).toFixed(1) + 'MB，媒体 ' + (媒体字节 / 1048576).toFixed(1) + 'MB）')
  }

  /* ---------- B48 · 状态栏：变量有没有人更新 ---------- */
  /* 状态栏读的是**变量**。变量没人更新，就是一排「—」。
     而「每轮更新」这件事只能靠一条 always 档的设定规定着。（条例 第二十一条） */
  if (变量们.length) {
    const 常驻 = 条目们.filter((e) => {
      const t = String(e.trigger_mode || e.triggerMode || '').toLowerCase()
      if (t === 'always') return true
      return Array.isArray(e.flags) && e.flags.includes('always')
    })
    if (!常驻.length) {
      需作者('B48', '这张卡有 ' + 变量们.length + ' 个变量，但**没有一条「每轮都在」的设定**去规定 AI 更新它们 —— 状态栏读的就是变量，没人更新就是一排「—」',
        '补一条 always 档的「输出格式规定」，写明每轮必须更新哪些变量。工作室的应用页会自动生成这一节')
    } else 过('B48', '有 ' + 常驻.length + ' 条常驻设定（状态栏的变量有人管）')
  } else 过('B48', '这张卡没有变量（不适用）')

  /* B49 按这份原生卡实际导出的值检查关键词窗口。 */
  {
    const 键触 = 条目们.filter((e) => {
      if (e?.enabled === false) return false
      const t = String(e.trigger_mode || e.triggerMode || '').toLowerCase()
      if (t === 'always' || t === 'agent_tool' || t === 'ondemand' || t === 'manual') return false
      if (t === 'keyword') return true
      const 键 = e.keywords || e.keys || e.cond || e.condition || e.triggers
      if (Array.isArray(键) && 键.length) return true
      return !!(键 && typeof 键 === 'object' && ((键.keywords || []).length || (键.keys || []).length))
    })
    if (!条目们.length) 过('B49', '没有设定库条目（不适用）')
    else if (键触.length) {
      const 短窗口 = 键触.filter(e => (e.keyword_scan_depth ?? e.keywordScanDepth ?? 1) <= 1)
      if (短窗口.length) {
        const 名 = 短窗口.slice(0, 3).map(e => String(e.title || e.id || '?').slice(0, 16)).join('、')
        需作者('B49', '有 ' + 短窗口.length + ' 条关键词条目的扫描深度为 0、1 或缺省（如 ' + 名 + (短窗口.length > 3 ? ' 等' : '') + '）',
          '核对关键设定是否需要在关键词出现在较早消息时仍可用')
      } else 过('B49', '关键词条目均显式设置大于 1 的扫描深度（' + 键触.length + ' 条）')
    } else 过('B49', '条目都不靠关键词触发（不适用）')
  }

  /* A24～A26：冗余变量瘦身、多开场编号一致性与好感面板黑话/负值漏档软诊断（仅提黄，不拦老卡交付） */
  {
    const 全文池 = [
      String(角.opening || ''),
      ...条目们.map(e => String(e?.content || '')),
      ...正则们.map(r => String(r?.replacement || '')),
    ].join('\n')
    if (变量们.length) {
      const 有受管事件 = 变量们.some(v => /^事件_.+_状态$/.test(String(v?.title || v?.name || '')))
      const 冗余旗 = 变量们
        .map(v => String(v?.title || v?.name || ''))
        .filter(n => n && (
          (有受管事件 && /^旗_M\d+_完成$/.test(n)) ||
          ((/^解锁_CG_/.test(n) || /^外壳_/.test(n)) && !全文池.includes(n))
        ))
      if (冗余旗.length) {
        提('A24', '检测到可瘦身的冗余/未引用状态变量（' + 冗余旗.slice(0, 6).join('、') + (冗余旗.length > 6 ? ' 等 ' + 冗余旗.length + ' 个' : '') + '）—— 事件状态与前端 CG 已自动维护，清理后可减少变量 Schema Token')
      }
    }
    let 开场列表 = Array.isArray(卡.openings?.items)
      ? 卡.openings.items
      : (Array.isArray(卡.openings?.openingMessages) ? 卡.openings.openingMessages : [])
    if (!开场列表.length && 卡.character_openings) {
      try {
        const co = typeof 卡.character_openings === 'string' ? JSON.parse(卡.character_openings) : 卡.character_openings
        开场列表 = Array.isArray(co?.openingMessages) ? co.openingMessages : (Array.isArray(co?.items) ? co.items : [])
      } catch {}
    }
    if (开场列表.length >= 2) {
      const 最大字母 = String.fromCharCode(64 + Math.min(26, 开场列表.length))
      const 越界引用 = []
      for (const m of 全文池.matchAll(/开场\s*([A-H])\b/g)) {
        if (m[1] > 最大字母 && !越界引用.includes('开场' + m[1])) 越界引用.push('开场' + m[1])
      }
      if (开场列表.length === 3 && /双开场/.test(全文池)) 越界引用.push('实有3个开场却仍写「双开场」')
      if (越界引用.length) {
        提('A25', '多开场编号引用与实际开场数（' + 开场列表.length + ' 个）不一致：' + 越界引用.join('、'))
      }
    }
    /* A28：五态性格锁 EJS「好感 30~50 × 心墙 ≤ 30」掉回强锁状态空洞检测 */
    {
      const 空洞条目 = []
      for (const e of 条目们) {
        if (e?.enabled === false) continue
        const 文 = String(e?.content || '')
        if (!文.includes('试探') || !文.includes('裂隙')) continue
        if (/(?:wall|墙|心墙\w*)\s*>\s*30\s*&&\s*(?:wall|墙|心墙\w*)\s*<=\s*50/i.test(文) ||
            /30\s*<\s*(?:wall|墙|心墙\w*)\s*&&\s*(?:wall|墙|心墙\w*)\s*<=\s*50/i.test(文)) {
          空洞条目.push(String(e?.title || e?.name || e?.id || '未命名条目'))
        }
      }
      if (空洞条目.length) {
        提('A28', '五态性格锁 EJS 存在「好感 30~50 且 心墙 ≤ 30 掉回强锁」状态空洞（' + 空洞条目.slice(0, 6).join('、') + (空洞条目.length > 6 ? ' 等 ' + 空洞条目.length + ' 条' : '') + '）—— 请将「试探」置于「裂隙」之后并改为 好感 >= 30 && 心墙 <= 50')
      }
    }
    /* A29：开场白 <say> 纯标点无声空台词与 >75 字超长单句（TTS 木桶效应）检测 */
    {
      const 开场样本 = 开场列表.length
        ? 开场列表.map((o, idx) => ({ 名: String(o?.title || o?.name || ('开场' + (idx + 1))), 文: String(o?.content || o?.text || o?.greeting || '') }))
        : (角?.opening ? [{ 名: '默认开场', 文: String(角.opening) }] : [])
      const 空台词 = []
      const 超长台词 = []
      for (const 项 of 开场样本) {
        if (!项.文 || !/<say\b/i.test(项.文)) continue
        for (const m of 项.文.matchAll(/<say\b[^>]*>([\s\S]*?)<\/say\s*>/gi)) {
          const 净 = String(m[1] || '').replace(/<[^>]+>/g, '').trim()
          if (!/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7afA-Za-z0-9]/.test(净)) {
            空台词.push(项.名 + '「' + (净 || '空').slice(0, 8) + '」')
          } else if (净.length > 75) {
            超长台词.push(项.名 + '(' + 净.length + '字)')
          }
        }
      }
      if (空台词.length) {
        提('A29', '开场白含无可发音文字的纯标点空 <say>（会导致 TTS 空转，沉默描写请改用 <narrate>）：' + 空台词.slice(0, 5).join('、'))
      }
      if (超长台词.length) {
        提('A29', '开场白含 >75 字超长单句 <say>（易引起本地语音首句木桶效应延迟，建议在停顿处插 <narrate> 切为 20~45 字呼吸句）：' + 超长台词.slice(0, 5).join('、'))
      }
    }
    /* A30：EJS 动态条目调用 getvar / __ekGalGet 读取未声明变量名检测 */
    if (变量们.length > 0 || Object.keys(初态 || {}).length > 0) {
      const 合法变量集 = new Set([
        '*Gal关系结算', '_演出素材现场', '_事件信号运行', '_事件开场ID', '_支线运行', '_战斗现场',
        '玩家名', '玩家称呼', '__玩家称呼', 'user', 'char',
      ])
      for (const k of Object.keys(初态 || {})) if (k) 合法变量集.add(String(k).trim())
      for (const v of 变量们) {
        const vn = String(v?.title || v?.name || '').trim()
        if (vn) 合法变量集.add(vn)
      }
      for (const ver of (Array.isArray(变量配?.versions) ? 变量配.versions : [])) {
        for (const k of Object.keys(ver?.initial_state || {})) if (k) 合法变量集.add(String(k).trim())
        for (const v of (ver?.variables || [])) {
          const vn = String(v?.title || v?.name || '').trim()
          if (vn) 合法变量集.add(vn)
        }
        for (const o of (ver?.objects || [])) {
          const on = String(o?.name || o?.title || '').trim()
          if (on) 合法变量集.add(on)
        }
      }
      for (const o of (变量配?.objects || [])) {
        const on = String(o?.name || o?.title || '').trim()
        if (on) 合法变量集.add(on)
      }
      const 未声明调用 = []
      for (const e of 条目们) {
        if (e?.enabled === false) continue
        const 正文 = String(e?.content || '')
        if (e?.content_mode !== 'ejs' && !/<%[\s\S]*?%>/.test(正文)) continue
        const 代码串 = [...正文.matchAll(/<%[\s\S]*?%>/g)].map(m => m[0]).join('\n')
        for (const m of 代码串.matchAll(/\b(?:getvar|__ekGalGet)\(\s*(['"])([^'"\\]+)\1\s*\)/g)) {
          const 名 = String(m[2] || '').trim()
          if (!名) continue
          const 根名 = 名.split(/[.[\]]/)[0]
          if (!合法变量集.has(名) && !合法变量集.has(根名)) {
            未声明调用.push(String(e?.title || e?.name || e?.id || '未命名条目') + '→' + 名)
          }
        }
      }
      if (未声明调用.length) {
        提('A30', 'EJS 条目读取了未在变量表声明的变量名（运行时恒返回 undefined，请核对变量名或改读 _演出素材现场.地点 / 当前节点）：' + Array.from(new Set(未声明调用)).slice(0, 8).join('、'))
      }
    }
    /* A31：按需条目 agent_selection_hint 机械截断残句 / 括号未闭合检测 */
    {
      const 残句提示 = []
      const 括号对 = [['（', '）'], ['(', ')'], ['【', '】'], ['「', '」']]
      for (const e of 条目们) {
        if (e?.enabled === false) continue
        const 提示文 = String(e?.agent_selection_hint || '').trim()
        if (!提示文) continue
        let 括号失衡 = false
        for (const [左, 右] of 括号对) {
          if ((提示文.split(左).length - 1) > (提示文.split(右).length - 1)) {
            括号失衡 = true
            break
          }
        }
        const 尾部残断 = /[\/｜|、，,：:（(【「]$/.test(提示文)
        if (括号失衡 || 尾部残断) {
          残句提示.push(String(e?.title || e?.name || e?.id || '未命名条目') + '「' + 提示文.slice(-14) + '」')
        }
      }
      if (残句提示.length) {
        提('A31', '设定库 agent_selection_hint 存在机械截断残句或括号未闭合（会影响 AI 按需检索判断，请人工浓缩完整短句勿直接 .slice 截断）：' + 残句提示.slice(0, 6).join('、'))
      }
    }
    /* A32：开场白与设定库示例中的空白 <say>/<narrate> 标签或无台词空【屏】检测 */
    {
      const 空标签问题 = []
      const 待检开场 = []
      if (typeof 卡.character?.opening === 'string' && 卡.character.opening.trim()) {
        待检开场.push(['默认开场', 卡.character.opening])
      }
      const 开场集 = typeof 卡.character_openings === 'string'
        ? (() => { try { return JSON.parse(卡.character_openings) } catch { return null } })()
        : 卡.character_openings
      for (const op of (开场集?.openingMessages || [])) {
        if (op?.content) 待检开场.push([String(op.title || op.id || '多开场'), String(op.content)])
      }
      for (const [名, 文] of 待检开场) {
        for (const m of 文.matchAll(/<\s*(say|narrate)\b[^>]*>([\s\S]*?)<\s*\/\s*\1\s*>/gi)) {
          const 净 = String(m[2] || '').replace(/[\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, '').trim()
          if (!净 || /^["'“”‘’「」『』\s]+$/.test(净)) {
            空标签问题.push(名 + '含空<' + m[1] + '>')
          }
        }
        const 屏段 = 文.split(/【\s*(?:屏|界面)\s*】[^\r\n]*/)
        if (屏段.length > 1) {
          屏段.forEach((段, idx) => {
            const 段净 = String(段 || '').replace(/^\s*\{[\s\S]*?\}\s*/, '').trim()
            if (!段净) return
            const 有正文 = /<\s*(?:say|narrate)\b[^>]*>[\s\S]*?\S[\s\S]*?<\s*\/\s*(?:say|narrate)\s*>/i.test(段净) ||
              段净.split(/\r?\n/).some(ln => {
                const t = ln.trim()
                return t && !/^【(?:场景|地点|在场|出场|服装)】/.test(t) && !/^@@/.test(t) && !/^\[\[?EV/.test(t)
              })
            if (!有正文) 空标签问题.push(名 + '第' + (idx + 1) + '屏仅含元数据无台词')
          })
        }
      }
      if (空标签问题.length) {
        提('A32', '开场白存在空白台词标签或无台词空【屏】（易在切屏时造成空白停顿，请删除空标签或将【场景】/【在场】与首句台词合并同屏）：' + Array.from(new Set(空标签问题)).slice(0, 6).join('、'))
      }
    }
    try {
      let 图数据 = null
      const 卡目录 = path.dirname(卡路)
      for (const 候选图 of [path.join(卡目录, 'storymap.json'), path.join(卡目录, 'vault', 'storymap.json'), path.join(卡目录, 'graph.json')]) {
        if (!fs.existsSync(候选图)) continue
        图数据 = JSON.parse(fs.readFileSync(候选图, 'utf8'))
        break
      }
      if (!图数据 && Array.isArray(卡.frontends?.projects)) {
        for (const proj of 卡.frontends.projects) {
          const 图文件 = (proj?.files || []).find(f => /^(?:assets\/)?(?:graph|storymap)\.json$/i.test(String(f?.path || '')))
          if (图文件 && typeof 图文件.content === 'string') {
            图数据 = JSON.parse(Buffer.from(图文件.content, 'base64').toString('utf8'))
            break
          }
        }
      }
      const 关系们 = Array.isArray(图数据?.关系) ? 图数据.关系 : []
      if (关系们.length) {
        const 黑话角色 = []
        const 负值漏档 = []
        for (const r of 关系们) {
          const 档们 = Array.isArray(r?.档) ? r.档 : []
          if (档们.some(d => /^(?:强锁|弱锁|裂隙|破壁)$/.test(String(d?.名 || '').trim()))) {
            黑话角色.push(r.人物 || r.变量 || '?')
          }
          const 变量名 = String(r?.变量 || ('好感度_' + (r?.人物 || '')))
          const 对应变 = 变量们.find(v => String(v?.title || v?.name || '') === 变量名)
          const 初 = Number(初态[变量名] ?? r?.初值 ?? 0)
          const 最小限 = 对应变 ? 读变量最小(对应变) : null
          const 最低档 = 档们.length ? Math.min(...档们.map(d => {
            const 区间 = Array.isArray(d?.阈值) ? d.阈值 : (Array.isArray(d?.范围) ? d.范围 : [d?.最小 ?? d?.min ?? 0])
            return Number(区间[0]) || 0
          })) : 0
          if (((Number.isFinite(初) && 初 < 0) || (最小限 !== null && 最小限 < 0)) && 最低档 >= 0) {
            负值漏档.push(r.人物 || 变量名)
          }
        }
        if (黑话角色.length) {
          提('A26', '关系面板档位含内部机制黑话（' + 黑话角色.join('、') + '：强锁/裂隙/破壁）—— 建议换为面向玩家的自然关系词（如 疏离/熟识/信赖/交心、师生、亲近/至亲）')
        }
        if (负值漏档.length) {
          提('A26', '关系变量存在负值区间但好感档位从 0 起步（' + 负值漏档.join('、') + '）—— 建议补齐 [-100, -1] 负值档位')
        }
        const 图节点们 = Array.isArray(图数据?.节点) ? 图数据.节点 : []
        const 图连线们 = Array.isArray(图数据?.连线) ? 图数据.连线 : []
        const 是Gal好感图 = 图数据?.模式 === 'galgame' || 关系们.some(r => /^好感度_/.test(String(r?.变量 || '')))
        if (是Gal好感图 && 图节点们.length >= 2) {
          const 全部影响 = [
            ...图节点们.flatMap(n => [
              ...(Array.isArray(n?.关系影响) ? n.关系影响 : []),
              ...(Array.isArray(n?.结算?.关系影响) ? n.结算.关系影响 : []),
            ]),
            ...图连线们.flatMap(l => [
              ...(Array.isArray(l?.关系影响) ? l.关系影响 : []),
              ...(Array.isArray(l?.结果?.关系影响) ? l.结果.关系影响 : []),
              ...(Array.isArray(l?.结算?.关系影响) ? l.结算.关系影响 : []),
            ]),
          ].filter(e => e && typeof e === 'object')
          const 有好感结算 = 全部影响.some(e => /^好感度_/.test(String(e.变量 || '')))
            || 图连线们.some(l => l?.结果?.变更 && Object.keys(l.结果.变更).some(k => /^好感度_/.test(k)))
          if (!有好感结算) {
            提('A27', '导图声明了角色好感度关系，但全图 ' + 图节点们.length + ' 个节点与连线均未配置任何 好感度_* 关系影响 —— 局内演完事件好感度将永远不会变化')
          }
          const 非法规模 = []
          const 漏参与人 = []
          const 漏心墙声明 = new Set()
          const 卡变量名集 = new Set(变量们.map(v => String(v?.title || v?.name || '').trim()).filter(Boolean))
          const 图变量表 = Array.isArray(图数据?.变量)
            ? new Set(图数据.变量.map(v => String(v?.名 || v?.title || v?.name || '').trim()).filter(Boolean))
            : null
          for (const n of 图节点们) {
            const 规模值 = String(n?.规模 || '').trim()
            if (规模值 && !['小', '中', '大', '标准', '里程碑'].includes(规模值)) {
              非法规模.push((n?.标题 || n?.id || '?') + '=' + 规模值)
            }
            const 节点影响 = [
              ...(Array.isArray(n?.关系影响) ? n.关系影响 : []),
              ...(Array.isArray(n?.结算?.关系影响) ? n.结算.关系影响 : []),
            ].filter(e => e && typeof e === 'object')
            if (!节点影响.length || !String(n?.场景 || '').trim()) continue
            const 参与 = new Set([
              ...(Array.isArray(n?.人物) ? n.人物 : []).map(x => String(x?.角色 || x?.名 || x || '').trim()),
              ...(Array.isArray(n?.远程对话) ? n.远程对话 : []).map(x => String(x || '').trim()),
            ].filter(Boolean))
            for (const ef of 节点影响) {
              const vName = String(ef?.变量 || '').trim()
              const m = /^(?:好感度|心墙)_(.+)$/.exec(vName)
              if (!m) continue
              const 后缀 = m[1]
              const 关系项 = 关系们.find(r => String(r?.变量 || '') === ('好感度_' + 后缀) || String(r?.人物 || '') === 后缀)
              const 角色全名 = String(关系项?.人物 || 后缀).trim()
              if (!参与.has(后缀) && !参与.has(角色全名)) {
                漏参与人.push((n?.标题 || n?.id || '?') + '→' + 角色全名)
              }
              if (vName.startsWith('心墙_')) {
                if (!卡变量名集.has(vName) || (图变量表 && 图变量表.size > 0 && !图变量表.has(vName))) {
                  漏心墙声明.add(vName)
                }
              }
            }
          }
          if (非法规模.length) {
            提('A27', '导图节点规模含未识别枚举（' + 非法规模.slice(0, 5).join('、') + '）—— 仅支持 小 / 中 / 大（或 标准 / 里程碑）')
          }
          if (漏参与人.length) {
            提('A27', '节点配置了角色关系影响但未将该角色列入本节点「人物/远程对话」（结算会被引擎跳过）：' + Array.from(new Set(漏参与人)).slice(0, 6).join('、'))
          }
          if (漏心墙声明.size) {
            提('A27', '导图关系影响引用了未在变量表或页面图变量声明的心墙变量：' + [...漏心墙声明].join('、'))
          }
          const 信号表 = (图数据?.事件信号定义 && typeof 图数据.事件信号定义 === 'object')
            ? 图数据.事件信号定义
            : ((图数据?.页面图?.事件信号定义 && typeof 图数据.页面图.事件信号定义 === 'object') ? 图数据.页面图.事件信号定义 : null)
          if (信号表) {
            const 元术语结果 = []
            for (const [eid, def] of Object.entries(信号表)) {
              const resTxt = String(def?.结果 || '').trim()
              if (resTxt && /(?:进入对应三出口|只向下游传递|抽象结果旗标|向下游传递抽象)/.test(resTxt)) {
                const 节点名 = 图节点们.find(x => x?.id === eid)?.标题 || def?.标题 || eid
                元术语结果.push(节点名)
              }
            }
            if (元术语结果.length) {
              提('A27', '事件信号「结果」含制卡架构元术语占位句（模型无法判定何时结项发出 [[EV-N]]）：' + 元术语结果.slice(0, 6).join('、'))
            }
          }
          const 实际次数集 = new Set(图节点们.map(n => String(n?.次数变量 || '').trim()).filter(Boolean))
          if (实际次数集.size) {
            const 死次数门槛 = []
            const 扫门槛 = (c, 标题) => {
              if (!c || typeof c !== 'object') return
              if (Array.isArray(c)) { c.forEach(x => 扫门槛(x, 标题)); return }
              const v = String(c.变量 || '').trim()
              if (v.startsWith('次数_') && !实际次数集.has(v)) 死次数门槛.push(标题 + '→' + v)
              for (const sub of Object.values(c)) if (sub && typeof sub === 'object') 扫门槛(sub, 标题)
            }
            for (const n of 图节点们) 扫门槛(n?.门槛, n?.标题 || n?.id || '?')
            for (const e of 条目们) {
              if (e?.enabled === false) continue
              const 正文 = String(e?.content || '')
              if (e?.content_mode !== 'ejs' && !/<%[\s\S]*?%>/.test(正文)) continue
              const 代码串 = [...正文.matchAll(/<%[\s\S]*?%>/g)].map(m => m[0]).join('\n')
              for (const m of 代码串.matchAll(/\b(?:getvar|__ekGalGet)\(\s*(['"])(次数_[^'"\\]+)\1\s*\)/g)) {
                const v = String(m[2] || '').trim()
                if (v && !实际次数集.has(v)) 死次数门槛.push('词条「' + String(e?.title || e?.id || '?') + '」→' + v)
              }
            }
            if (死次数门槛.length) {
              提('A27', '导图节点门槛或 EJS 词条引用了从不被任何节点递增的孤儿次数变量（会导致重复上限失效或后置来信永远不触发）：' + Array.from(new Set(死次数门槛)).slice(0, 6).join('、'))
            }
          }
          const 档名总集 = new Set(关系们.flatMap(r => (Array.isArray(r?.档) ? r.档 : []).map(d => String(d?.名 || '').trim())).filter(Boolean))
          if (档名总集.size) {
            const 死关系档 = []
            const 扫关系档 = (c, 标题) => {
              if (!c || typeof c !== 'object') return
              if (Array.isArray(c)) { c.forEach(x => 扫关系档(x, 标题)); return }
              const req = String(c.关系 || '').trim()
              if (req && !/^(?:且|或|and|or)$/i.test(req) && !Array.isArray(c.条件) && !Array.isArray(c.条件们)) {
                const 净 = req.replace(/(?:以上|以下|及以上|及以下|\+)$/, '').trim()
                if (净 && !档名总集.has(净)) 死关系档.push(标题 + '「' + req + '」')
              }
              for (const sub of Object.values(c)) if (sub && typeof sub === 'object') 扫关系档(sub, 标题)
            }
            for (const n of 图节点们) 扫关系档(n?.门槛, n?.标题 || n?.id || '?')
            if (死关系档.length) {
              提('A27', '导图节点关系门槛使用了不在当前关系阶段表（' + [...档名总集].join('/') + '）内的档名（将永远无法触发）：' + Array.from(new Set(死关系档)).slice(0, 6).join('、'))
            }
          }
        }
      }
      /* A33：前端 manifest.voiceCards 年龄段/性别错配软检测（如奶奶/爷爷配了少年少女声） */
      let 清单声 = null
      for (const proj of (卡.frontends?.projects || [])) {
        const mf = (proj?.files || []).find(f => /^(?:assets\/)?manifest\.json$/i.test(String(f?.path || '')))
        if (mf && typeof mf.content === 'string') {
          try {
            const mj = JSON.parse(Buffer.from(mf.content, 'base64').toString('utf8'))
            if (mj?.voiceCards && typeof mj.voiceCards === 'object') { 清单声 = mj.voiceCards; break }
          } catch {}
        }
      }
      if (清单声) {
        const 错配声 = []
        const 老年声 = new Set(['F09_kind_grandma', 'M07_wise_elder'])
        const 幼童声 = new Set(['F10_sweet_child_girl', 'M08_lively_child_boy', 'M11_clear_child_boy'])
        for (const [角色, cfg] of Object.entries(清单声)) {
          if (!cfg || typeof cfg !== 'object') continue
          const arch = String(cfg.archetype || '').trim()
          if (!arch) continue
          const 上下 = 角色 + ' ' + String(cfg.brief || '')
          if (/(?:奶奶|老奶奶|婆婆|祖母|外婆|老太太|爷爷|老爷爷|外公|老伯|老先生|老翁|老者|太上长老)/.test(上下) && !老年声.has(arch)) {
            错配声.push(角色 + '→' + arch + '(应配老年声)')
          } else if (/(?:小女孩|小男孩|幼童|孩童|女童|男童|小学生|幼儿园|萝莉|正太)/.test(上下) && !幼童声.has(arch)) {
            错配声.push(角色 + '→' + arch + '(应配幼童声)')
          }
        }
        if (错配声.length) {
          提('A33', '前端 voiceCards 存在老年/幼童角色错配年轻声线（请使用内置 36 声型库中的全年龄声线 F09/F10/F11/M07/M08/M09/M11）：' + 错配声.slice(0, 6).join('、'))
        }
      }
    } catch {}
    const 大WAV = []
    for (const a of (卡.library_assets || [])) {
      const 名2 = String(a?.name || a?.filename || a?.id || '')
      const 大小 = Number(a?.size) || (typeof a?.data === 'string' ? Math.floor(a.data.length * 0.75) : 0)
      if ((/\.wav$/i.test(名2) || /audio\/(?:x-)?wav/i.test(String(a?.media_type || a?.mime_type || ''))) && 大小 > 2 * 1024 * 1024) {
        大WAV.push((名2 || '库音频') + '(' + (大小 / 1048576).toFixed(1) + 'MB)')
      }
    }
    for (const proj of (卡.frontends?.projects || [])) {
      for (const f of (proj?.files || [])) {
        const 路2 = String(f?.path || '')
        const 大小 = typeof f?.content === 'string' ? Math.floor(f.content.length * 0.75) : 0
        if (/\.wav$/i.test(路2) && 大小 > 2 * 1024 * 1024) {
          大WAV.push(path.basename(路2) + '(' + (大小 / 1048576).toFixed(1) + 'MB)')
        }
      }
    }
    if (大WAV.length) {
      提('B47', '卡内含 ' + 大WAV.length + ' 个超 2MB 的未压缩 WAV 音频（' + 大WAV.slice(0, 4).join('、') + (大WAV.length > 4 ? ' 等' : '') + '）—— 建议在工作台压为 128kbps MP3（可瘦身约 90%）')
    }
  }

  return 果
}

export { 体检卡, 单层围栏内容, 真渲染内容, 遮围栏 }

/* ============================================================
   **直接跑：批量 + 汇总。**
   ============================================================ */
const 直跑 = process.argv[1] && /卡体检\.mjs$/.test(process.argv[1])
if (直跑) {
  if (!目标) { console.log('用法：node 卡体检.mjs <卡.json / 卡.png 或 目录> [--安静]'); process.exit(0) }
  const st = fs.statSync(目标)
  const 文件们 = st.isDirectory()
    ? fs.readdirSync(目标).filter((f) => /\.(?:json|png)$/i.test(f)).sort().map((f) => path.join(目标, f))
    : [目标]
  let 总坏 = 0, 总要作者 = 0
  for (const f of 文件们) {
    const r = 体检卡(f)
    总坏 += r.坏.length
    总要作者 += (r.需作者 || []).length
  }
  console.log('')
  if (总坏) console.log('★ 合计 ' + 总坏 + ' 处要处理（' + 文件们.length + ' 张卡）')
  else console.log('✓ ' + 文件们.length + ' 张卡全部通过')
  if (总要作者) console.log('▲ 另有 ' + 总要作者 + ' 处要作者决定（见上面带 ▲ 的）')
  process.exitCode = 总坏 ? 1 : 0
}
