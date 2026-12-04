#!/usr/bin/env node
/* ============================================================
   csscheck.mjs · 样式体检
   ------------------------------------------------------------
   这一类错**不报错、不崩**，只是「那个东西看起来不对」——
   而看起来不对的时候，我多半先怀疑逻辑、不会怀疑拼写：

     · JS 里写的类名，CSS 里没有 → 那一条掉样式（变成一段裸文字）
     · CSS 里 var(--x) 用了，可那个变量**哪都没定义** → 等于没写

   两条都是真踩过的：
     `phead-sub`（别处都写 `pcard-sub`）—— 那两个副标题于是又大又黑、
       还贴在标题上；
     `.kw-issue.info` 那一档根本没有样式 —— 引擎发的 `info` 提示
       渲染成没底色的纯文字，混在一堆彩色条里等于看不见。

   为什么会漏：**这两样都不影响「跑起来」，只影响「看得见」**，
   而测试验的是跑起来。

   2026-11-03：不再只收 styles.css 和几个旧 JS 里的样式数组。
   `宝可梦资料界面.js` 的 样式()（模板字串）和 `宝可梦-开局.js` 的
   样式()（数组 join）现在由 `_devcheck/独立样式收集.mjs` 在隔离 vm 里
   实际调用后收进来。**不是搜 JS 源码里的字符串**——源码里出现
   `.foo{` 不代表页面会输出它。
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { 收集独立样式 } from './_devcheck/独立样式收集.mjs'
import { 收集战斗页样式 } from './_devcheck/战斗页样式收集.mjs'

const 脚本目录 = path.dirname(fileURLToPath(import.meta.url))
export const 默认根目录 = path.join(脚本目录, 'prototype')

/* ============================================================
   **结构标记白名单：故意的，但每一条都要写用途。**
   ------------------------------------------------------------
   这些是**给 JS / 宿主用的标记**，本身没有独立视觉规则；
   它们总和别的类一起出现，样式在另一个类上。
   列在这儿是为了让扫描保持干净，而不是把整片前缀放行。

   每条都要求「源码里真的还在用」——不再使用的条目会被报成过期，
   不会永久躺在白名单里替不存在的类挡枪。
   ============================================================ */
export const 默认结构标记 = [
  { 类: 'vai', 用途: '变量识别区的外层标记；样式在 .vsec 上，.vai 只做区分' },
  { 类: 'vdetect', 用途: '变量检测区的外层标记；样式在 .vsec 上，.vdetect 只做区分' },
  { 类: 'pv-ta', 用途: '预览文本框的钩子；样式在 .pv-input textarea 上，.pv-ta 只给 JS 取节点' },
  { 类: 'message-flow-row', 用途: 'ElecKoi 自己的消息行类名；兼容层只读它，不拥有它的样式' },
  { 类: 'ap-step', 用途: '开场向导每一步的壳；切显示靠 hidden 属性，不靠样式' },
  { 类: 'ap-sum', 用途: '开场向导确认页的内容块；JS 往里塞清单，不单独设样式' },
  { 类: 'bt-badges', 用途: '战斗页徽章按钮的入口标记；同节点已有 .bt-mini，样式继承它，不需要独立 .bt-badges 规则' },
  { 类: 'pkdi-person', 用途: '个体资料页的根节点分区标记；同节点已有 .pkdi-root，样式由它负责，.pkdi-person 只做分区识别（并配合 aria-label）' },
  { 类: 'pkdi-keys', 用途: '关键库存页的根节点分区标记；同节点已有 .pkdi-root 和 aria-labelledby，.pkdi-keys 只做分区识别' },
  { 类: 'pkdi-badges', 用途: '徽章页的根节点分区标记；同节点已有 .pkdi-root 和 aria-labelledby，.pkdi-badges 只做分区识别' },
  { 类: 'pkdi-key-main', 用途: '道具行的内容外壳；布局由父级 .pkdi-key-row 的两列 grid 负责，.pkdi-key-main 只包左侧内容，无独立样式' }
]

function 标准化结构标记(列表) {
  if (!Array.isArray(列表)) throw new TypeError('结构标记必须是数组')
  return 列表.map((x) => {
    if (typeof x === 'string') return { 类: x, 用途: '（旧格式，未写用途）' }
    if (!x || typeof x.类 !== 'string' || !x.类.trim()) {
      throw new TypeError('结构标记每一项都要有 类 字段')
    }
    return { 类: x.类.trim(), 用途: String(x.用途 || '') }
  })
}

function 收集类名(文本, 集合) {
  for (const m of 文本.matchAll(/\.([A-Za-z][A-Za-z0-9_-]*)/g)) 集合.add(m[1])
}

/* ============================================================
   主检查。导出是为了自检 / 夹具直接调用；
   命令行默认仍扫真实的 prototype。
   ============================================================ */
export function 样式体检(根目录 = 默认根目录, 选项 = {}) {
  const D = path.resolve(根目录)
  const 问题 = []

  if (!fs.existsSync(D) || !fs.statSync(D).isDirectory()) {
    问题.push('样式根目录不存在或不是目录：' + D)
    return { 问题, 定义: new Set(), 有类: new Set(), 用类: new Set(), 缺类: [], 独立: { 记录: [], 失败: [] }, 根目录: D }
  }

  if (选项._配置错误) 问题.push('样式夹具.json 读取失败：' + 选项._配置错误)

  const CSS = path.join(D, 'styles.css')
  let css = ''
  if (fs.existsSync(CSS)) {
    css = fs.readFileSync(CSS, 'utf8')
  } else {
    /* 显式给了根目录还找不到 styles.css，不能当成「跳过」——
       那通常意味着夹具写错路径，静默通过比报错更危险。 */
    问题.push('缺少 styles.css：' + CSS)
  }

  const themeFile = path.join(D, 'theme.js')
  const theme = fs.existsSync(themeFile) ? fs.readFileSync(themeFile, 'utf8') : ''

  /* **扫全部 prototype/*.js，不是一份手写的名单。**
     手写名单漏掉过九个文件 —— `phead-sub` 就是在那九个里用的。 */
  const 源 = fs.readdirSync(D).filter((f) => f.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(D, f), 'utf8')).join(String.fromCharCode(10))

  /* ---------- 0. 收「模块实际输出的 CSS」 ---------- */
  const 独立 = 收集独立样式(D, 选项)
  for (const x of 独立.失败) 问题.push('独立样式缺件：' + x)

  /* styles.css + 各模块实际输出，统一进类名 / 变量检查。 */
  const CSS源 = []
  if (css) CSS源.push({ 名: 'styles.css', 内容: css })
  /* 导图新布局的样式单独一份（S 系列）；不并进来，它用到的类会被误报成“CSS 里没有”。 */
  const 导图CSS = path.join(D, 'storymap-grid.css')
  if (fs.existsSync(导图CSS)) CSS源.push({ 名: 'storymap-grid.css', 内容: fs.readFileSync(导图CSS, 'utf8') })
  for (const r of 独立.记录) CSS源.push({ 名: r.文件, 内容: r.css })
  /* 实际卡片的全屏和旅途样式由 组() 追加。只检查样式的旧小夹具可不包含战斗模块。 */
  if (D === 默认根目录 || ['战斗页.js', '战斗移动布局.js'].some((名) => fs.existsSync(path.join(D, 名)))) {
    try {
      CSS源.push(...收集战斗页样式(D))
    } catch (原因) {
      问题.push('战斗页样式缺件：' + 原因.message)
    }
  }
  const 全部CSS = CSS源.map((x) => x.内容).join(String.fromCharCode(10))

  /* ---------- ① var(--x) 用了，变量哪都没定义 ---------- */
  const 定义 = new Set()
  for (const 段 of CSS源) {
    for (const m of 段.内容.matchAll(/(--[a-z0-9-]+)\s*:/g)) 定义.add(m[1])
  }
  for (const m of theme.matchAll(/["']?(--[a-z0-9-]+)["']?\s*:/g)) 定义.add(m[1])
  for (const m of theme.matchAll(/setProperty\(\s*["'](--[a-z0-9-]+)["']/g)) 定义.add(m[1])

  const 缺变 = {}
  for (const 段 of CSS源) {
    段.内容.split(String.fromCharCode(10)).forEach((l, n) => {
      for (const m of l.matchAll(/var\(\s*(--[a-z0-9-]+)\s*\)/g)) {
        if (!定义.has(m[1])) {
          (缺变[m[1]] = 缺变[m[1]] || []).push(段.名 + ' 第 ' + (n + 1) + ' 行')
        }
      }
    })
  }
  Object.keys(缺变).sort().forEach((v) => {
    问题.push('用了 ' + v + ' 但哪都没定义（' + 缺变[v].slice(0, 5).join('、') + '）')
  })

  /* ---------- ② JS 里拼出来的固定类名，CSS 里没有 ---------- */
  /* ============================================================
     **状态栏那套 CSS 不在这儿 —— 它在 regexlib.js 里。**
     ------------------------------------------------------------
     为什么搬过去：ElecKoi **不给卡注入任何自定义 CSS**
     （查过 `buildSharedFrontendDocument` / `useHtmlResources`，
     它只给 jquery-ui 和 fontawesome）。所以替换串必须自带 `<style>`，
     否则在工作室的「试一下」里好看、进 ElecKoi 就是个光板 div。

     那 CSS 就成了「正则库的一部分」，好在只有一份 ——
     这里把它捞出来一起算，别让这套类名变成「JS 用了 CSS 没有」。
     ============================================================ */
  let 库里CSS = ''
  {
    const 库 = path.join(D, 'regexlib.js')
    if (fs.existsSync(库)) {
      const 文 = fs.readFileSync(库, 'utf8')
      const 起 = 文.indexOf('var 状态栏CSS = [')
      const 止 = 起 >= 0 ? 文.indexOf('].join(', 起) : -1
      if (起 >= 0 && 止 > 起) 库里CSS = 文.slice(起, 止)
    }
  }
  /* ============================================================
     **应用页那套 CSS 也不在这儿 —— 它在 apps.js 里。**
     ------------------------------------------------------------
     一模一样的道理（见上面状态栏那段）：生成的页面要进 ElecKoi，
     而 ElecKoi 不给卡注入任何自定义 CSS —— 所以那些类名的样式
     必须跟着页面自己走，就成了 apps.js 里那个 app基础样式()。

     不捞出来的话，「.ap / .ap-t / .ap-mut」会全被报成
     「JS 里用了 CSS 里没有」—— 而它们是有的，只是住在别处。
     ============================================================ */
  let 应用页CSS = ''
  {
    const 库 = path.join(D, 'apps.js')
    if (fs.existsSync(库)) {
      const 文 = fs.readFileSync(库, 'utf8')
      const 起 = 文.indexOf('function app基础样式() {')
      const 止 = 起 >= 0 ? 文.indexOf('].join', 起) : -1
      if (起 >= 0 && 止 > 起) 应用页CSS = 文.slice(起, 止)
    }
  }
  /* ============================================================
     **galgame 套装那套 CSS 也不在这儿 —— 它在 galgame套件.js 里。**
     ------------------------------------------------------------
     一模一样的道理（见上面两段）：进卡页面的 CSS 必须跟着页面走
     （ElecKoi 不给卡注入自定义 CSS），所以类名的定义住在生成页面的
     那个文件里。不收进来的话，`.gh-` / `.gs-` / `.gc-` / `.gf-`
     会被整片误报成「JS 里用了 CSS 没有」。
     ============================================================ */
  let 套装CSS = ''
  {
    const 库 = path.join(D, 'galgame套件.js')
    if (fs.existsSync(库)) {
      const 文 = fs.readFileSync(库, 'utf8')
      const 起 = 文.indexOf('var GAL页面CSS = [')
      const 止 = 起 >= 0 ? 文.indexOf('].join', 起) : -1
      if (起 >= 0 && 止 > 起) 套装CSS = 文.slice(起, 止)
    }
  }
  /* ============================================================
     **一键制卡那套 CSS 也不在这儿 —— 它在 make.js 里。**
     ------------------------------------------------------------
     一模一样的道理（见上面三段）：体检条 / 徽标 / 红条那几个类名
     （.mk-health / .mk-badge / .mk-redbar / .mk-bad / .mk-redo1）是
     make.js 自己注入的 <style>（styles.css 归别的线，不往里加）。
     不收进来的话它们会被整片误报成「JS 里用了 CSS 没有」。
     ============================================================ */
  let 制卡CSS = ''
  {
    const 库 = path.join(D, 'make.js')
    if (fs.existsSync(库)) {
      const 文 = fs.readFileSync(库, 'utf8')
      const 起 = 文.indexOf('function 制卡样式() {')
      const 止 = 起 >= 0 ? 文.indexOf('].join', 起) : -1
      if (起 >= 0 && 止 > 起) 制卡CSS = 文.slice(起, 止)
    }
  }
  /* ============================================================
     **洛托姆状态栏与模式下拉条的 CSS 也不在这儿**（2026-10-21）
     ------------------------------------------------------------
     一模一样的道理（见上面五段）：面板要进卡，而 ElecKoi 不给卡注入 CSS，
     所以样式跟着 `状态栏.js` / `模式选择.js` 里的 `样式` 数组走。
     不收进来的话 `.psb .hd / .ms-opt` 这一批会被整片误报。
     ============================================================ */
  let 面板CSS = ''
  {
    /* 宝可梦状态栏.js（2026-11-01）：跟上面两条同一条理由 —— 双方战斗状态栏也要进卡，
       `.pkp-*` 那套 CSS 住在它的 `var 样式表 = [` 里。不捞出来就是几十条误报。 */
    for (const f of ['状态栏.js', '模式选择.js', '宝可梦状态栏.js']) {
      const p = path.join(D, f)
      if (!fs.existsSync(p)) continue
      const 文 = fs.readFileSync(p, 'utf8')
      const 头 = ['var 样式 = [', 'var 样式表 = ['].filter((s) => 文.indexOf(s) >= 0)[0] || ''
      const 起 = 头 ? 文.indexOf(头) : -1
      const 止 = 起 >= 0 ? 文.indexOf('].join', 起) : -1
      if (起 >= 0 && 止 > 起) 面板CSS += 文.slice(起, 止)
    }
  }

  const 有类 = new Set()
  for (const 段 of CSS源) 收集类名(段.内容, 有类)
  收集类名(库里CSS, 有类)
  收集类名(应用页CSS, 有类)
  收集类名(套装CSS, 有类)
  收集类名(制卡CSS, 有类)
  收集类名(面板CSS, 有类)

  /* ============================================================
     **模板自带的 <style> 也是「我们发出去的 CSS」。**
     ------------------------------------------------------------
     开场向导整套（.ap-step / .ap-chip / .ap-foot…）不写在 app基础样式() 里，
     而是跟着模板走（只有用得着它的模板才带这段）。
     原来这里只捞 app基础样式()，于是那套类名被报成「JS 用了 CSS 没有」——
     报了错，可 CSS 明明是有的，害人去找一个不存在的洞。

     判据收得很紧，宁可漏报：字符串要**以 . 或 [ 开头**、而且同时有 { 和 }，
     才算一段 CSS。JS 里那些普通字符串（路径、文案）不会中招。
     ============================================================ */
  {
    const appsPath = path.join(D, 'apps.js')
    if (fs.existsSync(appsPath)) {
      const 文 = fs.readFileSync(appsPath, 'utf8')
      for (const m of 文.matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
        const s = m[1]
        if (s.indexOf('{') < 0 || s.indexOf('}') < 0) continue
        if (!/^\s*[.\[]/.test(s)) continue
        收集类名(s, 有类)
      }
    }
  }

  /* ============================================================
     **模板制作页 / 两块扩展面板的 CSS 也不在这儿。**
     ------------------------------------------------------------
     同一模一样的道理（见上面四段）：模板制作.js 画页面时把 .tpl-* 那套
     CSS 拼在字符串里；gal面板扩展.js 的 gset-* / gcg-* 也一样。
     不收进来的话，styles.css 这份体检会把它们整片误报成「JS 用了 CSS 没有」
     （2026-10-19 加这两块模板时就这么报了一次）。
     ============================================================ */
  for (const 名 of ['模板制作.js', 'gal面板扩展.js']) {
    const p = path.join(D, 名)
    if (!fs.existsSync(p)) continue
    const 文 = fs.readFileSync(p, 'utf8')
    for (const m of 文.matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
      const s = m[1]
      if (s.indexOf('{') < 0 || s.indexOf('}') < 0) continue
      if (!/^\s*[.\[]/.test(s)) continue
      收集类名(s, 有类)
    }
  }

  const 用类 = new Set()
  /* 只认**静态**的 class="…"。带变量、带拼接的一律跳过 ——
     动态类名静态看本来就认不出来，**宁可漏报不要误报**。 */
  for (const m of 源.matchAll(/class=\\?"([a-z][a-z0-9 _-]*)\\?"/g)) {
    m[1].split(/ +/).forEach((x) => { if (x) 用类.add(x) })
  }

  /* ============================================================
     结构标记：只免「确无独立样式」的钩子。
     ------------------------------------------------------------
     真实根目录用内置表；夹具根目录默认不继承内置表（那些类名是
     真实工程的，套到夹具上只会制造过期项）。夹具可用
     `样式夹具.json` 或直接调用 样式体检(dir, {结构标记}) 声明自己的。
     ============================================================ */
  const 是真实根 = D === path.resolve(默认根目录)
  let 结构标记输入
  if (选项.结构标记 !== undefined) 结构标记输入 = 选项.结构标记
  else 结构标记输入 = 是真实根 ? 默认结构标记 : []
  const 结构标记 = 标准化结构标记(结构标记输入)
  const 允许 = new Set(结构标记.map((x) => x.类))

  const 过期结构标记 = 结构标记.filter((x) => !用类.has(x.类))
  if (过期结构标记.length) {
    问题.push('结构标记白名单已过期（源码里没再用到，不能永久放行）：' +
      过期结构标记.map((x) => x.类 + '（' + (x.用途 || '未写用途') + '）').join('、'))
  }

  const 缺类 = [...用类].filter((x) => !有类.has(x) && !允许.has(x)).sort()
  if (缺类.length) 问题.push('JS 里用了、CSS 里没有的类名：' + 缺类.join('、'))

  /* ---------- ③ 引擎会发的提示档位，每一档都要有样式 ---------- */
  /* 「发了某一档却没定义样式」正是 `.kw-issue.info` 那个洞。 */
  const 档位 = new Set()
  for (const m of 源.matchAll(/level: '([a-z]+)'/g)) 档位.add(m[1])
  const 无样式 = [...档位].filter((lv) => !全部CSS.includes('.kw-issue.' + lv)).sort()
  if (无样式.length) {
    问题.push('会发这几档提示，但 .kw-issue 没有对应样式（会渲染成没底色的裸文字）：' + 无样式.join('、'))
  }

  return {
    问题,
    定义,
    有类,
    用类,
    缺类,
    档位,
    结构标记,
    过期结构标记,
    独立,
    根目录: D
  }
}

/* 夹具可以放一份 `样式夹具.json`，目前只认 结构标记。
   真实根目录不需要它。 */
function 读夹具配置(D) {
  const p = path.join(D, '样式夹具.json')
  if (!fs.existsSync(p)) return {}
  try {
    const o = JSON.parse(fs.readFileSync(p, 'utf8'))
    return o && typeof o === 'object' ? o : {}
  } catch (e) {
    return { _配置错误: p + '：' + (e && e.message ? e.message : String(e)) }
  }
}

function 解析参数(argv) {
  const 结果 = { 根目录: 默认根目录, 显式: false, 帮助: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--root' || a === '--根') {
      if (argv[i + 1]) { 结果.根目录 = argv[++i]; 结果.显式 = true }
      else 结果.帮助 = true
    } else if (a.indexOf('--root=') === 0) {
      结果.根目录 = a.slice('--root='.length)
      结果.显式 = true
    } else if (a === '--help' || a === '-h') {
      结果.帮助 = true
    }
  }
  return 结果
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const 参数 = 解析参数(process.argv.slice(2))
  if (参数.帮助) {
    console.log('用法：node csscheck.mjs [--root <目录>]')
    console.log('  默认根目录：' + 默认根目录)
    console.log('  夹具根目录可放 样式夹具.json 声明结构标记。')
    process.exit(0)
  }

  const 选项 = 参数.显式 ? 读夹具配置(path.resolve(参数.根目录)) : {}
  const 结果 = 样式体检(参数.根目录, 选项)

  if (!结果.问题.length) {
    console.log('样式体检：✓ 对得上（变量 ' + 结果.定义.size + ' 个 · 类名 ' + 结果.有类.size +
      ' 个 · 提示档位 ' + [...结果.档位].sort().join('/') + '）')
    console.log('  独立样式模块：' + 结果.独立.记录.map((x) => x.文件).join('、'))
    process.exit(0)
  }
  console.log('样式体检：✗ ' + 结果.问题.length + ' 处')
  结果.问题.forEach((x) => console.log('  · ' + x))
  process.exitCode = 1
}
