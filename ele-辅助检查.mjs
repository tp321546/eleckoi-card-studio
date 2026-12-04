/* ============================================================
   辅助任务体检 —— 卡里那些「附带的小功能」该怎么实现
   ============================================================

   为什么要有这一道：
   见 制卡问题详录.md 第三部分。一句话 ——

     **辅助任务不许住在主 agent 的脑子里。**

   卡里常带一些附带功能（生成微信记录、写公告、算数值、抽卡文案…）。
   它们如果做成「让主 agent 每轮顺手生成」，就会：
     · 每轮注入提示词，长期占注意力
     · 生成的内容进主对话上下文
     · 主线和辅助混在一个上下文里，两头都做不好

   正确的分派（按「谁触发」）：

     玩家点按钮  →  本地桥（酒馆API桥.mjs）  或 改成读变量
     AI 自己决定 →  子智能体（subagent）
     不用模型    →  正则 / 变量        ← 做卡的默认答案

   这个脚本扫出卡里的辅助任务，并给出建议。

   用法：
     node ele-辅助检查.mjs <卡.json>
     node ele-辅助检查.mjs --扫 <目录>
   ============================================================ */

import fs from 'node:fs'
import path from 'node:path'

/* 卡自己的 JS 里有没有在调外部模型 */
const 调模型 = [
  { 名: 'chat/completions', 样: /chat\/completions/g },
  { 名: 'apiKey / api_key', 样: /apiKey|api_key/g },
  { 名: 'Bearer', 样: /Bearer\s/g },
  { 名: '自建提示词', 样: /custom-?prompt|自定义提示/gi },
  { 名: '列模型', 样: /\/models\b/g }
]

/* ============================================================
   **判据宁紧勿松**（教训 A20：宽判据的假警报会把真问题淹掉）
   ------------------------------------------------------------
   要报的是「让 AI 每轮产出一份**额外的东西**」——
   就是那种跟主线扮演无关、单独一块的产物（聊天记录 / 公告 / 卡片…）。

   所以要**两个条件同时满足**：
     ① 有频率或强制性的话（每次/每轮/必须/强制）
     ② 有一个**具体的额外产物**（聊天记录 / 公告 / 文案 / 代码块 / 面板…）

   只满足一个的不报 —— 「每轮推进剧情」是主线，不是辅助任务。
   ============================================================ */
const 频率词 = /每次回复|每一?轮|每回合|强制生成|必须(?:每次)?(?:生成|输出|包含|插入)/
const 产物词 = /(?:聊天|对话|通讯|消息|微信|短信|邮件)(?:记录|历史|列表)|公告|通告|快报|论坛帖|卡片|图鉴|菜单|面板|代码块|HTML\s*代码|表格|清单|报表/
const 生成词 = { test: function (s) { return 频率词.test(s) && 产物词.test(s) } }

/* 哪些工具组是「辅助任务的工具」—— 理想情况下主 agent 不需要 */
const 多余组 = {
  'builtin:collaboration': '多代理协作（除非确实要用子智能体）',
  'builtin:workspace': '本地工作区（能改文件，不该给角色）',
  'builtin:web': '联网搜索',
  'builtin:mcp-resources': 'MCP 资源',
  'builtin:workflow': '任务与工作流',
  'builtin:plugin-discovery': '插件发现',
  'builtin:auto-illustration': '角色自动配图',
  'builtin:creator': '创作能力',
  'builtin:roleplay-workflow': '角色扮演计划'
}

export function 查辅助(卡, 文件名 = '') {
  const 全 = JSON.stringify(卡)
  const 报 = { 调模型: [], 设定库可疑: [], 工具组: [], 建议: [] }

  /* ① 卡自己的 JS 在调外部模型吗 */
  for (const x of 调模型) {
    const n = (全.match(x.样) || []).length
    if (n) 报.调模型.push({ 项: x.名, 次数: n })
  }
  if (报.调模型.length) {
    报.建议.push('★ 这张卡自己会调外部模型 —— 用「本地桥」（酒馆API桥.mjs）。'
      + '桥是独立进程，不注册工具、不写对话、不碰变量，主 agent 完全不知道它在。'
      + '也可以看看能不能改成读变量（道渊的玉简就是这种）。')
  }

  /* ② 设定库里有没有「每轮注入 + 让 AI 生成东西」的条目 */
  let 值 = null
  try { 值 = typeof 卡.setting_library === 'string' ? JSON.parse(卡.setting_library) : 卡.setting_library } catch (e) {}
  for (const v of (值 && 值.versions) || []) {
    for (const e of v.entries || []) {
      if (!e || e.enabled === false) continue
      const 标题 = String(e.title || '')
      const 正文 = String(e.content || '')
      /* 只挑「自动进提示词」的 —— 那是会占注意力的那种 */
      const 自动进 = e.trigger_mode === 'always' || e.trigger_mode == null
      if (!自动进) continue
      /* 我自己注入的那两条不算 —— 它们是**变量机制**，不是辅助任务 */
      if (/^【ElecKoi·/.test(标题)) continue
      if (/变量更新方式|变量输出格式|变量更新规则|mvu_update/i.test(标题)) continue
      if (!生成词.test(标题 + '\n' + 正文.slice(0, 4000))) continue
      报.设定库可疑.push({ 标题: 标题.slice(0, 44), 位置: String(e.position || '(空)'), 字: 正文.length })
    }
  }
  /* ============================================================
     **这一段故意只列不判。**
     ------------------------------------------------------------
     试过用正则自动判「这条是不是辅助任务」—— **判不准**：

       报对的：「每次回复必须在末尾生成一段微信聊天记录」  ✓
       报错的：「每一轮推进剧情，注意起承转合」            ✗（这是主线）
               「战斗引擎」「COT思维链」「角色描述」        ✗（这是内容）

     两类的用词一模一样（都有频率词 + 都有产出物）。
     **正则分不清「主线内容」和「附带任务」** —— 那要靠读懂它。

     所以这一段只把「每轮都注入的条目」列出来，**不下结论**，
     由人扫一眼。真正可靠的判据在下面第 ④ 段（结构性的）。
     ============================================================ */
  void 报.设定库可疑

  /* ④ 结构性判据：卡的前端 JS 里有没有「生成后塞进页面」的痕迹
     —— 这个比读内容准，因为它看的是**行为**不是**措辞**。 */
  const 前端行为 = [
    { 名: '调外部模型', 样: /chat\/completions/ },
    { 名: '要玩家填 key', 样: /apiKey|api_key|apiKeyEnv/ },
    { 名: '自建提示词输入框', 样: /custom-?prompt|自定义提示|prompt-input/i },
    { 名: '定期轮询', 样: /setInterval\s*\(/ },
  ]
  const 行为 = 前端行为.filter(function (x) { return x.样.test(全) })
  报.前端行为 = 行为.map(function (x) { return x.名 })

  /* ③ 有没有把辅助任务的指令写进开场白/正文 */
  const 正文字段 = ['first_mes', 'mes_example', 'description', 'personality', 'scenario']
  const 命中 = 正文字段.filter(function (k) { const t = 卡[k] || (卡.character && 卡.character[k]); return t && 生成词.test(String(t)) })
  if (命中.length) 报.建议.push('★ 卡正文的 ' + 命中.join('/') + ' 里提到「每轮生成」这类要求 —— 正文是给 AI 的，会常驻上下文，同样占注意力。')

  return 报
}

/* ---------- 命令行 ---------- */
const 直接跑 = process.argv[1] && /辅助检查\.mjs$/.test(process.argv[1])
if (直接跑) {
  const 参 = process.argv.slice(2)
  const 文件们 = 参[0] === '--扫'
    ? fs.readdirSync(参[1]).filter(function (f) { return f.endsWith('.json') }).sort().map(function (f) { return path.join(参[1], f) })
    : 参.filter(function (x) { return !x.startsWith('--') })

  let 有问题的 = 0
  console.log('══ 确定要处理的（卡的前端 JS 自己在调外部模型）══')
  for (const p of 文件们) {
    let 卡
    try { 卡 = JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { console.log('  ★ ' + path.basename(p) + '　读不了：' + String(e.message).slice(0, 60)); continue }
    const 报 = 查辅助(卡, p)
    const 名 = path.basename(p).replace(/\.json$/, '')
    /* **只有「卡自己调外部模型」才算确定要处理。**
       设定库那些命中只是候选（正则分不清主线内容和附带任务），走下面低置信那档。 */
    if (!报.调模型.length) continue
    有问题的 += 1
    console.log('  ★ ' + 名.padEnd(26) + (报.调模型.length ? '调外部模型：' + 报.调模型.map(function (x) { return x.项 + '×' + x.次数 }).join(' ') : ''))
    if (报.调模型.length) {
      console.log('        → 用「本地桥」（酒馆API桥.mjs）。桥是独立进程，')
      console.log('          不注册工具 / 不写对话 / 不碰变量 —— 主 agent 不知道它在。')
      console.log('          也可以先看看能不能改成读变量（更彻底）。')
    }
  }
  console.log('')

  /* 低置信那一档单独列，说清楚「只供扫一眼」 */
  const 要看的 = []
  for (const p of 文件们) {
    let 卡
    try { 卡 = JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { continue }
    const 报 = 查辅助(卡, p)
    if (报.设定库可疑.length) 要看的.push({ 名: path.basename(p).replace(/\.json$/, ''), 条: 报.设定库可疑 })
  }
  if (要看的.length) {
    console.log('以下只是「每轮都注入的条目」清单 —— **不一定是问题**，请自己扫一眼：')
    console.log('（正则分不清「主线内容」和「附带任务」，所以这里不替你下结论）')
    console.log('')
    for (const x of 要看的) {
      console.log('  ' + x.名)
      x.条.forEach(function (e) { console.log('      · 「' + e.标题 + '」位置 ' + e.位置 + '　' + e.字 + ' 字') })
    }
    console.log('')
    console.log('  判据：「这条是让 AI 产出一份**跟主线扮演无关的额外东西**吗？」')
    console.log('        是 → 挪出去（玩家触发走桥 / AI 触发走子智能体）')
    console.log('        不是（是世界观、战斗规则、文风、格式协议）→ 留在原地')
  }
  console.log('')
  console.log(有问题的 ? '★ ' + 有问题的 + ' 张卡**确定**要处理（卡自己调外部模型）' : '✓ 没有卡在调外部模型')
}
