/* ============================================================
   酒馆读卡.mjs · 「把一张酒馆卡读成结构化数据」这件事，只在这里做一遍
   ------------------------------------------------------------
   **为什么要有这个文件：**

   这些函数原来住在 server.mjs 里。而做卡流水线（命令行那条路）
   也要读酒馆卡 —— 如果在那里再抄一份，就是**两份真本**：
   以后改了一处忘了另一处，行为会悄悄分叉，而且**不报错**。
   （LESSONS 的 E-065 就是踩了这个。）

   所以搬出来：server.mjs 和做卡流水线都 import 这一份。

   **内容是原样搬的，一个字没改** —— 只加了 export。

   包含：
     · loadScalar / indentOf / parseYaml        极简 YAML 解析（酒馆卡里到处是 YAML）
     · 认世界书 / tavernCardRoot / tavernEntries  认清「这坨 JSON 是什么形状」
     · 解析状态文本                              YAML 或 JSON，两种都吃
     · 抽Mvu来源                                从卡里把变量系统的**来源**捞出来
   ============================================================ */

function loadScalar(s) {
  s = s.trim()
  if (s === '' || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false
  if (s === '[]') return []
  /* ============================================================
     **内联数组 / 内联对象也要认。**
     ------------------------------------------------------------
     实测：手写 .md 的人很自然会把别名写成

       aliases: [甲, 乙]

     而这里原来只认 `s === '[]'` —— 于是它变成**字符串** `"[甲, 乙]"`。
     后果不是报错，是**整页崩**：

       keywordsOf → (e.aliases || []).forEach   ← 字符串没有 forEach
       TypeError: (e.aliases || []).forEach is not a function

     flags 也一样（`flags: [keyword, public]`），而且更阴 ——
     它不崩，只是 normalizeFlags 收到一个字符串，悄悄判错档位。

     这两种写法都是**合法 YAML**，作者没有理由知道我们只认块状写法。
     ============================================================ */
  if (s[0] === '[' && s[s.length - 1] === ']') {
    const 里 = s.slice(1, -1).trim()
    if (!里) return []
    /* 逗号切，但别切引号里面的逗号 */
    const 片 = []
    let 当前 = '', 引 = ''
    for (let k = 0; k < 里.length; k++) {
      const ch = 里[k]
      if (引) { if (ch === 引) 引 = ''; else 当前 += ch; continue }
      if (ch === '"' || ch === "'") { 引 = ch; continue }
      if (ch === ',') { 片.push(当前); 当前 = ''; continue }
      当前 += ch
    }
    片.push(当前)
    return 片.map(function (x) { return loadScalar(x) })
  }
  if (s[0] === '{' && s[s.length - 1] === '}') {
    try { return JSON.parse(s.replace(/([{,]\s*)([A-Za-z_][\w]*)\s*:/g, '$1"$2":')) } catch (e) { return s }
  }
  if (s === '{}') return {}
  if (/^-?\d+$/.test(s)) return parseInt(s, 10)
  if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s)
  if (s[0] === '"') { try { return JSON.parse(s) } catch { return s.slice(1, -1) } }
  if (s[0] === "'" && s[s.length - 1] === "'") return s.slice(1, -1)
  return s
}

function indentOf(line) { return line.length - line.replace(/^\s+/, '').length }

/* ============================================================
   **键可以是中文，也可以是纯数字。**
   ------------------------------------------------------------
   中文世界书就是这么写的：

     灯光:
       灯油: 80
     世界:
       当前时间: 2012-04-10, 星期二, 15:30

   而原来的键正则只认 `[A-Za-z_]` 开头 —— **中文键一个都匹配不上**，
   parseBlock 直接 break，整份 YAML 变成空对象。

   后果很实：拿这样的卡或世界书去导入，会说「没有变量 / 找不到 entries」，
   而文件明明是对的。（中文卡的中文键就是这种情况。）

   现在的判据：**不含空白、不含冒号**就算键。
     · `好感度` / `0` / `digest` 都认
     · `2012-04-10, 星期二` 这种值不会被当成键（它含空格）
     · `  - 甲` 列表项也不会（`-` 后面是空格）
   ============================================================ */
/* ============================================================
   **键可以是纯数字（历史说明，一并留着）。**
   ------------------------------------------------------------
   世界书的 YAML 长这样（酒馆导出、手写都是）：

     entries:
       0:
         comment: 波岛出海
         key: [出海]

   原来的键正则只认 `[A-Za-z_]` 开头 —— `0:` 匹配不上，
   parseBlock 直接 break，于是 entries 变成**空对象**。
   现象：拿 YAML 世界书去导入，报「这不像世界书：找不到 entries 字段」，
   而文件明明是对的。

   （纯数字才放开，不是 `\w`：`2012-04-10` 这种值不会被误当成键 ——
     它后面跟的是 `-` 不是 `:`。）
   ============================================================ */
function parseYaml(src) {
  const lines = src.split(/\r?\n/).filter(l => l.trim() !== '' && !l.trim().startsWith('#'))
  let i = 0

  function parseBlock(minIndent) {
    const obj = {}
    while (i < lines.length) {
      const line = lines[i]
      const ind = indentOf(line)
      if (ind < minIndent) break
      const m = /^\s*([^\s:]+):\s*(.*)$/.exec(line)
      if (!m) break
      if (m[2] !== '') { obj[m[1]] = loadScalar(m[2]); i++; continue }
      i++
      if (i < lines.length && indentOf(lines[i]) > ind) {
        const next = lines[i].trim()
        if (next === '[]' || next === '{}') {
          obj[m[1]] = next === '[]' ? [] : {}
          i++
        } else if (/^\s*-(\s|$)/.test(lines[i])) {
          obj[m[1]] = parseArray(indentOf(lines[i]))
        } else {
          obj[m[1]] = parseBlock(indentOf(lines[i]))
        }
      } else {
        obj[m[1]] = null
      }
    }
    return obj
  }

  function parseArray(ind) {
    const arr = []
    while (i < lines.length && indentOf(lines[i]) === ind && /^\s*-(\s|$)/.test(lines[i])) {
      const rest = lines[i].replace(/^\s*-\s*/, '')
      const kv = /^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/.exec(rest)
      if (kv) {
        const item = {}
        item[kv[1]] = kv[2] === '' ? null : loadScalar(kv[2])
        i++
        while (i < lines.length && indentOf(lines[i]) > ind && !/^\s*-(\s|$)/.test(lines[i])) {
          const c = /^\s*([^\s:]+):\s*(.*)$/.exec(lines[i])
          if (!c) break
          item[c[1]] = c[2] === '' ? null : loadScalar(c[2])
          i++
        }
        arr.push(item)
      } else {
        arr.push(loadScalar(rest))
        i++
      }
    }
    return arr
  }

  return parseBlock(0)
}

/* ============================================================
   **认一张「世界书」（也叫设定库 / lorebook）—— 它没有角色卡那层壳。**
   ------------------------------------------------------------
   用户：「加一个可以导入世界书或者说设定库的功能，
          就在制卡界面和设定库界面都要有这个入口。」

   世界书和角色卡的区别只有一个：**世界书只有条目，没有角色**。
   所以「认出来」之后照样走角色卡那条路 —— 只是角色相关的字段全是空的。

   认这几种形状：
     { entries: { '0': …, '1': … } }   酒馆导出的世界书（条目是对象）
     { entries: [ … ] }                条目是数组的写法
     [ … ]                             裸数组
     { worldbook: … } / { lorebook: … }  外面又包了一层
     { character_book: … }             酒馆角色卡内嵌的那种
   ============================================================ */
function 认世界书(obj) {
  if (!obj) return null
  /* **空的不算。** 空数组 / 空 entries 返回 null ——
     不然随便一个空 JSON 都会被当成「世界书，0 条」，
     界面会说「导入成功」而什么都没发生，比报错更难查。 */
  if (Array.isArray(obj)) return obj.length ? { character_book: { entries: obj } } : null
  if (typeof obj !== 'object') return null
  /* 外面又包了一层的话，拆开再看 */
  for (const k of ['worldbook', 'lorebook', 'world_info', 'worldInfo']) {
    if (obj[k] && typeof obj[k] === 'object') {
      const 里 = 认世界书(obj[k])
      if (里) return 里
    }
  }
  if (obj.character_book && typeof obj.character_book === 'object') return { character_book: obj.character_book }
  /* 条目是对象或数组，都算 */
  if (obj.entries && typeof obj.entries === 'object') {
    const n = Array.isArray(obj.entries) ? obj.entries.length : Object.keys(obj.entries).length
    if (n > 0) return { character_book: { entries: obj.entries, name: obj.name } }
  }
  return null
}

function tavernCardRoot(obj) {
  if (obj && obj.data) return obj.data                  /* 酒馆角色卡 */
  /* **已经在「根」形状上就别再包了。**
     这里原来写的是 `{ character_book: obj }` —— 而条件判的又是
     `obj.character_book`，于是**套了两层**：
       tavernEntries 拿到的 d.character_book 是 {character_book: …}，
       `.entries` 找不到 → **整份世界书一条都进不来**（静默，0 条）。
     （我加世界书导入时踩到的。条件写 `obj.data` 才对得上形状。） */
  if (obj && obj.character_book) return obj
  /* 不是角色卡 —— 那就试试世界书 */
  const 书 = 认世界书(obj)
  if (书) return 书
  throw new Error('这不像酒馆角色卡，也不像世界书：找不到 data / character_book / entries 字段')
}

function tavernEntries(book) {
  if (!book) return []
  const es = book.entries
  if (Array.isArray(es)) return es.filter(function (x) { return x && typeof x === 'object' })
  if (es && typeof es === 'object') {
    return Object.keys(es).sort(function (a, b) {
      const na = Number(a), nb = Number(b)
      return (isFinite(na) ? na : Number.MAX_SAFE_INTEGER) - (isFinite(nb) ? nb : Number.MAX_SAFE_INTEGER)
    }).map(function (k) { return es[k] }).filter(function (x) { return x && typeof x === 'object' })
  }
  return []
}

/* ============================================================
   **把酒馆卡里「变量系统」的那几种来源抽出来。**
   ------------------------------------------------------------
   用户：「不是要和卡对应，而是和酒馆的那套变量系统对应，
          不要说换了一张卡就不行了。」

   对。酒馆的变量系统（MVU）**是有约定的** —— 来源就那几种，
   不管哪张卡都在同样的地方。这是 ElecKoi 自己也认的那一套
   （见 dsh-product-data 里的 mvuImport.ts），我们照着认：

     ① extensions.tavern_helper.variables    显式初始值（对象）
     ② [InitVar] 世界书条目                   YAML 或 JSON 的初始值
     ③ registerMvuSchema(...) 脚本            zod 定义（结构/类型/说明）
     ④ [Mvu_update]…更新规则 条目              每个路径该怎么变
     ⑤ 开场白里的 <initvar> / <JSONPatch>      每段开场各自的初始值

   **②最容易被漏掉，原因很隐蔽：**
   那条 [InitVar] 在卡里通常是**禁用**的 —— 它只是给框架读的，
   不该进提示词。而导入那条路写着 `if (!enabled) { skipped++; return }`，
   于是它被整个跳过。以前也没人单独去捞它，所以：
   **一张标准 MVU 卡导进来，变量一个都不会有。**

   这里不判启用 —— 变量是配置，不是设定。
   ============================================================ */
function 抽Mvu来源(card, 跳过世界书行) {
  const d = tavernCardRoot(card)
  const ext = (d && d.extensions) || {}
  const helper = (ext.tavern_helper && typeof ext.tavern_helper === 'object') ? ext.tavern_helper : {}
  const 出 = {
    有没有: false,
    显式变量: null,
    initVar原文: '',
    initVar: null,
    schema原文: '',
    更新规则原文: '',
    开场内联: [],
    禁用基建: []
  }

  /* ---- ① tavern_helper.variables ---- */
  const hv = helper.variables
  if (hv && typeof hv === 'object') {
    if (Array.isArray(hv)) {
      /* 有的卡写成 [{ key, value }] 那种 */
      const o = {}
      hv.forEach(function (x) {
        if (x && typeof x === 'object' && x.key != null) o[String(x.key)] = x.value
      })
      if (Object.keys(o).length) 出.显式变量 = o
    } else if (Object.keys(hv).length) {
      出.显式变量 = hv
    }
  }

  /* ---- ②③④ 看世界书条目 ---- */
  /* ============================================================
     **②④ 看世界书条目 —— 中文卡里名字五花八门。**
     ------------------------------------------------------------
     before 只认两种标题：
       `[InitVar]…`（英文写法）和「变量列表 + format_message_variable」（ElecKoi 认的）

     实测栽了：《路人女主的养成方法》那张卡里，初始值那条**标题就叫
     「变量初始值」**，正文是规规矩矩的 YAML —— 不认的话：
     **导进来一个变量都没有**（原卡明明写着 7 个角色的好感度）。

     现在按「标题像 + 正文能解析」两条一起判。
     只看标题会误伤（有一条叫「变量说明」的散文也算进来），
     只看正文更糟（随便哪条正文里有个 `地点: X` 都会被当成初始值）。
     ============================================================ */
  /* ============================================================
     **标记词要「包含」，不是「开头」。**
     ------------------------------------------------------------
     原来写的是 `/^\[initvar\]/i` —— 要求标题**以 [InitVar] 开头**。
     实测栽的：《命定之诗与黄昏之歌》那张卡，条目叫

       [本体][变量][InitVar]世界初始设定
       [本体][变量][mvu_update]变量更新规则

     **中文卡包普遍这么前缀**（[本体][变量][DLC]…），开头压根不是标记词。
     于是两条都认不出来 —— 827 字的初始值、8939 字的更新规则，全被无视，
     最后只剩 `tavern_helper.variables` 里那 3 个地图编辑器状态。

     现在只要标题**含有**标记词就算。仍然要求正文能解析成对象（下面那条），
     所以不会把「[变量]说明」这种散文误收。
     ============================================================ */
  const 像初始值 = function (题) {
    const t = String(题 || '').trim()
    if (/\[initvar\]/i.test(t)) return true
    if (t === '变量列表') return true
    /* 中文常见叫法 —— **要整名相等**，不然「变量初始值说明」这种散文也会中 */
    return /^(变量初始值|初始变量|初始值|变量设置|初始状态|初始变量表|变量初始值表)$/.test(t)
  }
  const 像更新规则 = function (题) {
    const t = String(题 || '').trim()
    if (/\[mvu_update\]/i.test(t) && t.indexOf('更新规则') >= 0) return true
    return /^(更新规则|变量更新规则|变量更新|状态更新规则)$/.test(t)
  }
  /* **收着比，别先到先得。**
     这张卡里有**两套互不兼容的变量方案**：
       「好感度 / 世界 / 服装」（7 个角色，信息量大）
       「地点 / 任务」（两个字段）
     先到先得的话，谁排在前面就选谁 —— 顺序换了结果就变。
     改成**谁解析出来的顶层键多就选谁**（相同则取正文长的）。
     （用键数不用字数：字数会把「变量说明」那类长散文选上来。） */
  const 候选初始 = []
  const 候选更新 = []
  tavernEntries(d.character_book).forEach(function (it, i) {
    if (跳过世界书行?.has(i)) return
    const 题 = String(it.comment || it.name || '').trim()
    const 文 = String(it.content || '')
    if (!文.trim()) return
    /* 初值那条还有额外要求：**正文得真的能解析成对象** */
    if (像初始值(题)) {
      const 解 = 解析状态文本(文)
      if (解 && typeof 解 === 'object' && Object.keys(解).length) {
        const 键数 = Object.keys(解).length
        /* ElecKoi 那个写法（正文里有 format_message_variable）优先 —— 那是明说的 */
        const 明说 = 文.toLowerCase().indexOf('format_message_variable') >= 0
        候选初始.push({ 题: 题, 文: 文, 解: 解, 键数: 键数 + (明说 ? 1000 : 0) })
        出.禁用基建.push(题)
      }
    }
    if (像更新规则(题)) {
      候选更新.push({ 题: 题, 文: 文 })
      出.禁用基建.push(题)
    }
  })
  候选初始.sort(function (a, b) { return b.键数 - a.键数 || b.文.length - a.文.length })
  if (候选初始.length) 出.initVar原文 = 候选初始[0].文
  候选更新.sort(function (a, b) { return b.文.length - a.文.length })
  if (候选更新.length) 出.更新规则原文 = 候选更新[0].文

  /* ---- ③ registerMvuSchema 脚本 ---- */
  const 脚本们 = Array.isArray(helper.scripts) ? helper.scripts : []
  脚本们.forEach(function (s) {
    if (!s || s.enabled === false) return
    const 文 = String(s.content || '')
    if (!文) return
    if (文.indexOf('registerMvuSchema') >= 0 || /z\.object\s*\(/.test(文)) {
      if (!出.schema原文 || 文.length > 出.schema原文.length) 出.schema原文 = 文
    }
  })

  /* ---- ⑤ 开场白里的 <initvar> ---- */
  酒馆开场列表(d).forEach(function ({content: 文}, i) {
    const m = /<initvar(?:\s[^>]*)?>([\s\S]*?)<\/initvar>/i.exec(文)
    if (!m) return
    const o = 解析状态文本(m[1])
    if (o && Object.keys(o).length) 出.开场内联.push({ 第几段: i, 对象: o })
  })

  /* ---- ②的正文解析出来 ---- */
  if (出.initVar原文) 出.initVar = 解析状态文本(出.initVar原文)

  出.有没有 = !!(出.显式变量 || 出.initVar || 出.schema原文 || 出.更新规则原文 || 出.开场内联.length)
  return 出
}

export function 酒馆开场列表(d) {
  const mes = []
  if (typeof d.first_mes === 'string') mes.push({ title: '默认开场', content: d.first_mes })
  ;(Array.isArray(d.alternate_greetings) ? d.alternate_greetings : []).forEach(function (g, i) {
    if (typeof g === 'string') mes.push({ title: '备用开场 ' + (i + 1), content: g })
  })
  return mes
}

/* 解析一段「初始变量」文本：优先 JSON，其次 YAML。剥掉 ``` 围栏。 */
function 解析状态文本(src) {
  const t = String(src || '')
    .replace(/^```(?:yaml|yml|json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim()
  if (!t) return null
  if (t[0] === '{' || t[0] === '[') {
    try { const o = JSON.parse(t); return (o && typeof o === 'object') ? o : null } catch (e) {}
  }
  try {
    const o = parseYaml(t)
    return (o && typeof o === 'object' && Object.keys(o).length) ? o : null
  } catch (e) { return null }
}
export {
  indentOf, loadScalar, parseYaml,
  认世界书, tavernCardRoot, tavernEntries,
  解析状态文本, 抽Mvu来源,
}
