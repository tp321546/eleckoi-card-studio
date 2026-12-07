/* 支线序列化（2026-11-25）
   ============================================================
   只做三件纯数据事：
     1. 从 graph / storymap 的节点、连线、支线定义里收集「运行时会读到的变量名」；
     2. 把 vault/variables.json 里这些作者变量补进 图.变量（编译再统一带进页面图）；
     3. 给页面图节点/连线提供支线字段的稳定形状。
   不跑测试、不碰 UI、不改三卡。字段名一律用现有中文 schema，不另造 DSL。
   ============================================================ */

function 是对象(v) { return !!v && typeof v === 'object' && !Array.isArray(v) }
function 文本(v) { return String(v == null ? '' : v).trim() }

/* 从字符串里认两类写法：
   · getvar("旗_X") / getvar('次数_X')
   · 机会点条件里的裸变量：旗_X == false、次数_X < 2、事件_主线_03_状态 != '' */
export function 文中变量们(s) {
  const 出 = []
  const 见 = new Set()
  const 加 = n => { const x = 文本(n); if (x && !见.has(x)) { 见.add(x); 出.push(x) } }
  const 文 = String(s == null ? '' : s)
  let m
  const re1 = /getvar\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  while ((m = re1.exec(文))) 加(m[1])
  const re2 = /([A-Za-z_$\u4e00-\u9fa5][A-Za-z0-9_$\u4e00-\u9fa5]*)\s*(?:===|!==|==|!=|>=|<=|>|<|=|≥|≤|≠)/g
  while ((m = re2.exec(文))) {
    const n = m[1]
    if (/^(true|false|null|undefined|Number|String|Boolean|getvar|取变量)$/.test(n)) continue
    加(n)
  }
  return 出
}

function 变量名(v) {
  return 是对象(v) ? 文本(v.title || v.name || v.名) : ''
}

function 初值(v, 初始, type) {
  const k = 变量名(v)
  if (k && 初始 && Object.prototype.hasOwnProperty.call(初始, k)) return 初始[k]
  const raw = v.defaultValue != null ? v.defaultValue
    : (v.initial_value != null ? v.initial_value
      : (v.initial != null ? v.initial : v.初值))
  if (type === 'boolean') {
    if (raw === true) return true
    if (raw === false) return false
    const s = 文本(raw).toLowerCase()
    if (s === 'true' || s === '是') return true
    if (s === 'false' || s === '否' || s === '') return false
    return !!raw
  }
  if (type === 'number') {
    const n = Number(raw)
    return isFinite(n) ? n : 0
  }
  if (type === 'array') {
    if (Array.isArray(raw)) return raw
    try { const x = JSON.parse(String(raw == null ? '[]' : raw)); return Array.isArray(x) ? x : [] } catch (e) { return [] }
  }
  return raw == null ? '' : String(raw)
}

/* 补作者变量(图, 变量文件, 已有名们)
   - 只补「图/节点/连线/支线/机会点/结算」真正引用到的变量；
   - 已有名们 = 编译前面已经算出的关系/里程碑/事件状态/当前节点，避免同名重复；
   - 直接改 图.变量（数组），返回本次新增条目。 */
export function 补作者变量(图, 变量文件, 已有名们, 额外变量 = []) {
  if (!是对象(图)) return []
  const 文件变量 = Array.isArray(变量文件) ? 变量文件
    : (Array.isArray(变量文件 && 变量文件.variables) ? 变量文件.variables
      : (Array.isArray(变量文件 && 变量文件.items) ? 变量文件.items : []))
  const 初始 = (变量文件 && 是对象(变量文件.initialState)) ? 变量文件.initialState : {}
  const 表 = new Map()
  for (const v of 文件变量) {
    const k = 变量名(v)
    if (k) 表.set(k, v)
  }

  const 已有 = new Set()
  for (const v of (Array.isArray(图.变量) ? 图.变量 : [])) {
    const n = 文本(v && (v.名 != null ? v.名 : v.title))
    if (n) 已有.add(n)
  }
  for (const n of (已有名们 || [])) { const s = 文本(n); if (s) 已有.add(s) }

  const 需要 = new Set()
  const 加名 = n => { const s = 文本(n); if (s) 需要.add(s) }
  const 加文 = s => { for (const n of 文中变量们(s)) 加名(n) }
  for (const 名 of 额外变量) 加名(名)

  const 收组 = g => {
    if (!是对象(g)) return
    加文(g.手写ejs)
    for (const x of (Array.isArray(g.条件们) ? g.条件们 : [])) if (是对象(x)) 加名(x.变量)
  }
  const 收条件 = c => {
    if (!是对象(c)) return
    if (Array.isArray(c.变量)) for (const n of c.变量) 加名(n)
    else 加名(c.变量)
    加文(c.ejs)
    收组(c)
  }
  const 收结算 = x => {
    if (!是对象(x)) return
    if (Array.isArray(x.置位)) for (const n of x.置位) 加名(n)
    for (const d of (Array.isArray(x.次数) ? x.次数 : [])) if (是对象(d)) 加名(d.变量 || d.名)
    if (是对象(x.变更)) for (const n of Object.keys(x.变更)) 加名(n)
    if (Array.isArray(x.关系影响)) for (const d of x.关系影响) if (是对象(d)) 加名(d.变量)
    if (是对象(x.布尔赋值)) 加名(x.布尔赋值.变量ID || (Array.isArray(x.布尔赋值.路径) ? x.布尔赋值.路径[0] : ''))
  }
  const 收结果 = r => {
    if (!是对象(r)) return
    if (Array.isArray(r.置位)) for (const n of r.置位) 加名(n)
    for (const d of (Array.isArray(r.次数) ? r.次数 : [])) if (是对象(d)) 加名(d.变量 || d.名)
    if (是对象(r.变更)) for (const n of Object.keys(r.变更)) 加名(n)
    if (Array.isArray(r.关系影响)) for (const d of r.关系影响) if (是对象(d)) 加名(d.变量)
    if (是对象(r.布尔赋值)) 加名(r.布尔赋值.变量ID || (Array.isArray(r.布尔赋值.路径) ? r.布尔赋值.路径[0] : ''))
  }

  for (const r of (Array.isArray(图.关系) ? 图.关系 : [])) {
    if (是对象(r)) 加名(r.变量 || ('关系_' + r.人物))
  }
  for (const m of (Array.isArray(图.里程碑) ? 图.里程碑 : [])) {
    if (是对象(m) && Array.isArray(m.成员)) for (const n of m.成员) 加名(n)
  }

  for (const n of (Array.isArray(图.节点) ? 图.节点 : [])) {
    if (!是对象(n)) continue
    if (Array.isArray(n.置位)) for (const f of n.置位) 加名(f)
    for (const d of (Array.isArray(n.关系影响) ? n.关系影响 : [])) if (是对象(d)) 加名(d.变量)
    收条件(n.门槛)
    收结算(n.结算)
    for (const o of (Array.isArray(n.机会点) ? n.机会点 : [])) {
      if (!是对象(o)) continue
      for (const s of (Array.isArray(o.开启条件) ? o.开启条件 : [])) 加文(s)
      if (Array.isArray(o.在场)) for (const x of o.在场) 加名(x)
    }
    const a = n.支线
    if (是对象(a)) {
      const 变 = 是对象(a.变量) ? a.变量 : {}
      for (const k of ['好感', '关系', '旗', '次数', '状态']) 加名(变[k])
      if (Array.isArray(变.锚点旗)) for (const f of 变.锚点旗) 加名(f)
      if (是对象(a.条件) && Array.isArray(a.条件.额外旗标)) for (const f of a.条件.额外旗标) 加名(f)
      收条件(a.条件)
      收组(a.收束)
      if (是对象(a.内容) && Array.isArray(a.内容.分流们)) {
        for (const x of a.内容.分流们) if (是对象(x)) 收组(x)
      }
    }
    const 重 = n.重复
    if (是对象(重) && 是对象(重.停止)) {
      if (重.停止.类型 === '旗标') 加名(重.停止.参数)
      else if (重.停止.类型 === '变量') {
        if (是对象(重.停止.参数)) 加名(重.停止.参数.变量)
        else 加文(重.停止.参数)
      }
    }
  }

  for (const l of (Array.isArray(图.连线) ? 图.连线 : [])) {
    if (!是对象(l)) continue
    收条件(l.条件)
    收条件(l.条件们)
    加文(l.ejs)
    收结果(l.结果)
    收结果(l)
  }

  const 新加 = []
  for (const n of 需要) {
    if (!n || 已有.has(n)) continue
    const v = 表.get(n)
    if (!v) continue
    const type = 文本(v.type || v.值类型) || 'string'
    const 条 = {
      id: v.id || ('v-' + n),
      名: n,
      值类型: type,
      初值: 初值(v, 初始, type),
      说明: 文本(v.description || v.说明)
    }
    const 小 = v.最小 != null ? Number(v.最小) : (v.min != null ? Number(v.min) : null)
    const 大 = v.最大 != null ? Number(v.最大) : (v.max != null ? Number(v.max) : null)
    if (小 != null && isFinite(小)) 条.最小 = 小
    if (大 != null && isFinite(大)) 条.最大 = 大
    if (Array.isArray(v.固定选项)) 条.固定选项 = v.固定选项.slice()
    if (!Array.isArray(图.变量)) 图.变量 = []
    图.变量.push(条)
    已有.add(n)
    新加.push(条)
  }
  return 新加
}

/* 页面图节点/连线的支线字段（编译器只调用这两个，别在别处散落判断） */
export function 页面支线节点字段(n) {
  n = 是对象(n) ? n : {}
  const 果 = {
    支线: 是对象(n.支线) ? n.支线 : null,
    置位: Array.isArray(n.置位) ? n.置位 : [],
    机会点: Array.isArray(n.机会点) ? n.机会点 : [],
    结算: 是对象(n.结算) ? n.结算 : null,
    可错过: 文本(n.可错过) || '必发生',
    可错过条件: 文本(n.可错过条件)
  }
  /* 首回合只回应：只有作者写了这个键才透传；旧卡不补空字段。 */
  if (n.首轮回应 !== undefined) 果.首轮回应 = (是对象(n.首轮回应) || Array.isArray(n.首轮回应)) ? n.首轮回应 : null
  if (是对象(n.支线末屏候选)) 果.支线末屏候选 = n.支线末屏候选
  return 果
}
export function 页面支线连线字段(l) {
  l = 是对象(l) ? l : {}
  return {
    结果: 是对象(l.结果) ? l.结果 : null,
    布尔赋值: 是对象(l.布尔赋值) ? l.布尔赋值 : null
  }
}
