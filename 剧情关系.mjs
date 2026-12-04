import { isDeepStrictEqual } from 'node:util'

const 非事件门 = new Set(['无', '无条件'])
const 源数组 = x => Array.isArray(x) ? x : []
const 含手写门槛 = c => !!c && typeof c === 'object' &&
  (!!c.ejs || (c.类型 === '组合' && (含手写门槛(c.甲) || 含手写门槛(c.乙))))

export const 剧情关系提示 = [
  '先在内部核对作者原稿的事件起因、经过、结果；不要输出摘要。没有证据的段保留空处供交付后细调，不创造事实、变量或结果。',
  '只有后件确实需要前件已经发生，才提交前件组。每个成员逐字引用前件「结果」和后件「必须成立」；旧条目无此栏时可引用一般「起因」。仅供参考、地点、场景关键词和标题不能作为前件证据。按真实节点 ID 指向现有事件。',
  '前件组使用「任一组满足」的备选组格式，每个组内所有成员都要成立。A 和 C 同时需要就放同一组；A 或 C 任一个成立就分两组。',
  '完成只说明这段剧情真正收束。接受、婉拒、改期、成功救出、只得到线索是不同结果。当前件有多种结果，后件依赖其中一种时须标具体结果，并引用作者已声明且可核对的旗标。到地点、角色在场或节点名字不能证明结果。',
  '邀约后续以玩家实际提交的答复为准。行动建议和自由输入同等；未提交、犹豫和暂时旁观不作答复。只在实际查阅对应记录的事件中提供正文线索，环境或物件定位可独立出现。',
  '涉及战斗结果时参考战斗包提供的实际档位和程序回执。战前离开是未开战；战后撤退是已结算的独立结果。胜利条件应列出真实成功档，避免用「结果不为空」或排除少数失败名近似。',
  '探索、日常、支线可自由按需；不能因相邻时间、同地点、同角色强行相接。证据不足或玩法允许多解时写入未决，保持独立按需并附上可编辑说明，整卡继续生成。',
  '保留原选择、回流、循环和开放玩法。重复事件的本轮条件使用已有结果事实复核，不将前后循环转成互相永久闭锁。若新提议产生自等或互等，仅剔除相矛盾的候选组；保留能独立成立的备选。本阶段不生成自动跟进或程序副作用。',
  '对受管事件，门槛只用内置且／或、数值或布尔比较和前件状态。若既有门槛含手写 EJS，把该节点写入未决并建议作者手动改写为结构化条件，不添加前件、更不自动转换任意 EJS。',
  '只返回一个合法 JSON 对象，字段为前件组、自由按需、未决、战果分流，四项均为数组，缺项填空数组。不要 Markdown、代码围栏或额外文字。只列有证据支持的变动。前件组:[{后件ID,任一组:[[{前件ID,前件依据,后件依据,依赖具体结果,结果旗标}]]}]；自由按需:[{事件ID,依据}]；未决:[{事件ID,说明}]；战果分流:[{节点ID,成功线ID,未达标线ID,依据,采用节点映射}]。依赖具体结果和采用节点映射必须是 JSON 布尔值。战果分流只在已提供实际战斗档证据时填写。'
].join('\n')

function 合并(关系, 成员) {
  let 层 = 成员
  while (层.length > 1) {
    const 下层 = []
    for (let i = 0; i < 层.length; i += 2) {
      下层.push(层.length > i + 1 ? { 类型: '组合', 关系, 甲: 层[i], 乙: 层[i + 1] } : 层[i])
    }
    层 = 下层
  }
  return 层[0]
}

function 且成员(c) {
  return c.类型 === '组合' && c.关系 === '且' && c.甲 && c.乙 && Object.keys(c).length === 4
    ? [...且成员(c.甲), ...且成员(c.乙)] : [c]
}

function 并入前件(旧, 门) {
  if (!旧?.类型 || 非事件门.has(旧.类型)) return 门
  const 合并成员 = [...且成员(旧), ...且成员(门)]
  const 去重 = 合并成员.filter((c, i) => !合并成员.slice(0, i).some(p => isDeepStrictEqual(p, c)))
  return 去重.length === 合并成员.length ? 合并('且', [旧, 门]) : 合并('且', 去重)
}

function 普通条件深度可用(c, 深度 = 0) {
  return 深度 <= 4 && (c?.类型 !== '组合' || (普通条件深度可用(c.甲, 深度 + 1) && 普通条件深度可用(c.乙, 深度 + 1)))
}

function 已有依赖(c) {
  if (c?.类型 === '组合') {
    const 甲 = 已有依赖(c.甲), 乙 = 已有依赖(c.乙)
    return c.关系 === '或' ? 甲.filter(id => 乙.includes(id)) : [...甲, ...乙]
  }
  return c?.类型 === '事件状态' && c.状态 === '已完成' && typeof c.事件ID === 'string' ? [c.事件ID] : []
}

function 会互相等待(依赖, 后, 前) {
  const 待检查 = [前], 查过 = new Set()
  while (待检查.length) {
    const id = 待检查.pop()
    if (id === 后) return true
    if (查过.has(id)) continue
    查过.add(id)
    待检查.push(...依赖.get(id) || [])
  }
  return false
}

function 结果档建议(样本, 证据, 节点, 连线, 含依据) {
  if (!证据 || !节点 || !含依据 || !Array.isArray(证据.结果档) || 证据.结果档.length !== 6) return null
  const 档 = 证据.结果档
  if (档.some(x => typeof x !== 'string' || !x.trim()) || new Set(档).size !== 6 ||
      证据.口径 !== '战斗模块六槽' || typeof 证据.结果变量 !== 'string' || !证据.结果变量.trim()) return null
  if (样本.采用节点映射 === true) {
    const 战斗 = 节点.战斗
    if (!战斗?.启用 || 战斗.结果变量 !== 证据.结果变量 || 战斗.结果映射 ||
        !['胜', '败', '退'].every(x => 源数组(战斗.关闭结果).includes(x)) ||
        !['胜', '败', '退'].every(值 => 连线.some(l => l.从 === 节点.id &&
          源数组(l.条件们).some(c => c.变量 === 战斗.结果变量 && c.比较 === '=' && c.值 === 值)))) return null
    const 结果映射 = Object.fromEntries(档.map((x, i) => [x, i < 3 ? '胜' : i === 4 ? '退' : '败']))
    return [{ 类: '节点', id: 节点.id, 字段: '战斗', 旧: 战斗, 新: { ...战斗, 结果映射 } }]
  }
  if (证据.结果变量 !== '战斗_结果' || 样本.成功线ID === 样本.未达标线ID) return null
  const 找线 = id => 连线.find(l => l.id === id && l.从 === 节点.id && l.选项)
  const 成 = 找线(样本.成功线ID), 失 = 找线(样本.未达标线ID)
  if (![成, 失].every(l => l && !l.ejs && !l.ejs手写 && !l.事件ID && !l.恢复条件 &&
      源数组(l.条件们).length && l.条件们.every(c => c.变量 === 证据.结果变量))) return null
  return [[成, 档.slice(0,3)], [失, 档.slice(3)]].map(([线, 值们]) => ({
    类: '连线', id: 线.id, 字段: '条件们', 旧: 线.条件们,
    新: 值们.map(值 => ({ 变量: 证据.结果变量, 比较: '=', 值, 逻辑: '或' }))
  }))
}

export function 转换剧情关系({ 图, 条目们, 变量设置, 模型草稿, 解析事件正文, 战斗证据 = [], 结果旗标证据 = [], 保留门槛 = new Set() }) {
  const 节点 = new Map(源数组(图?.节点).map(n => [n.id, n]))
  const 连线 = 源数组(图?.连线)
  const 条目 = 源数组(条目们).filter(e => e.board === 'event')
  const 布尔变量 = new Set(源数组(变量设置?.variables)
    .filter(v => v.enabled !== false && v.type === 'boolean').map(v => v.title))
  const 有编号 = id => Object.hasOwn(图?.事件信号编号表 || {}, id)
    && Number.isSafeInteger(图.事件信号编号表[id]) && 图.事件信号编号表[id] > 0
  const 原文 = id => {
    const n = 节点.get(id)
    if (!n) return {}
    const 关联 = 源数组(n.关联词条)
    const matched = n.匹配词条 ? 条目.filter(e => e.id === n.匹配词条)
      : 条目.filter(e => 关联.includes(e.id) || 关联.includes(e.title) || 关联.includes(e.short))
    return matched.length === 1 && typeof 解析事件正文 === 'function' ? 解析事件正文(matched[0].body) || {} : {}
  }
  const 包含 = (s, quote) => typeof s === 'string' && typeof quote === 'string' && quote.trim() && s.includes(quote.trim())
  const 依赖 = new Map([...节点].map(([id,n]) => [id, 已有依赖(n.门槛)]))
  const 入边门 = new Map()
  for (const l of 连线) if (!l.选项 && l.事件ID === l.从 && l.状态 === '已完成' && 依赖.has(l.到)) {
    const 组 = 入边门.get(l.到) || new Map()
    const 键 = l.与门组 ? '与:' + l.与门组 : l.门 === '与' ? '与' : '或:' + l.id
    组.set(键, [...组.get(键) || [], l.从])
    入边门.set(l.到, 组)
  }
  for (const [id, 组] of 入边门) {
    const [首, ...其余] = 组.values()
    依赖.get(id).push(...首.filter(前 => 其余.every(成员 => 成员.includes(前))))
  }
  const 关系建议 = [], 待确认 = [], 重整 = []
  const 手写提示 = '受管事件的开始候选不执行手写 EJS；请先用内置且／或、变量比较或前件完成和结果旗标改写旧门槛'
  for (const n of 节点.values()) {
    const 拍 = 原文(n.id)
    if (!有编号(n.id) || !拍.起因 || !拍.经过 || !拍.结果 || !含手写门槛(n.门槛)) continue
    待确认.push({ 提议: { 后件ID: n.id }, 说明: 手写提示 })
  }
  for (const 提议 of 源数组(模型草稿?.前件组)) {
    const 后 = 节点.get(提议?.后件ID)
    if (保留门槛.has(后?.id)) {
      待确认.push({ 提议, 说明: '保留作者已确定的入口门槛；新增前件请在预览中确认' })
      continue
    }
    const 组 = 源数组(提议?.任一组).filter(成员们 => {
      const 冲突 = 后 && 源数组(成员们).some(x => 节点.has(x?.前件ID) && 会互相等待(依赖, 后.id, x.前件ID))
      if (冲突) 重整.push({ 事件ID: 后.id, 剔除前件组: 成员们, 说明: '剔除会永久互等的新候选组，保留其余关系和原玩法' })
      return !冲突
    })
    const 后文 = 后 ? 原文(后.id) : {}
    const 条件组 = 组.map(成员们 => 源数组(成员们).map(m => {
      const id = m?.前件ID, 前 = 节点.get(id), 前文 = 原文(id)
      if (!前 || !后 || !有编号(id) || !有编号(后.id) ||
          !包含(前文.结果, m.前件依据) || !包含(后文.必须成立 || 后文.起因, m.后件依据) ||
          typeof m.依赖具体结果 !== 'boolean' ||
          (m.依赖具体结果 && !布尔变量.has(m.结果旗标))) return null
      const 完成 = { 类型: '事件状态', 事件ID: id, 状态: '已完成' }
      return m.依赖具体结果 ? { 类型: '组合', 关系: '且', 甲: 完成, 乙: { 类型: '是否解锁', 项: m.结果旗标 } } : 完成
    }))
    if (!后 || 后.id === 图.起点 || !条件组.length || 条件组.some(g => !g.length || g.includes(null)) ||
        关系建议.some(x => x.改动.some(p => p.类 === '节点' && p.id === 后.id && p.字段 === '门槛'))) {
      待确认.push({ 提议, 说明: '前件证据、稳定编号、结果旗标、启动路径或循环需要作者确认' })
      continue
    }
    if (组.flat().some(x => x.依赖具体结果 && !源数组(结果旗标证据).some(e =>
        e.事件ID === x.前件ID && e.结果旗标 === x.结果旗标 && e.逐次核验 === true))) {
      待确认.push({ 提议, 说明: '旗标已存在；请作者确认它由对应结果写入，并在使用前核对旧档与循环的时效' })
      continue
    }
    const 门 = 合并('或', 条件组.map(g => 合并('且', g)))
    const 旧 = 后.门槛
    if (含手写门槛(旧)) {
      if (!待确认.some(x => x.提议.后件ID === 后.id && x.说明 === 手写提示)) 待确认.push({ 提议, 说明: 手写提示 })
      continue
    }
    const 新 = 并入前件(旧, 门)
    if (isDeepStrictEqual(新, 旧)) continue
    if (图.普通剧情桥?.启用 === true && !普通条件深度可用(新)) {
      待确认.push({ 提议, 说明: '普通剧情桥的条件嵌套超过四层，请作者缩减或拆分' })
      continue
    }
    关系建议.push({ 提议, 改动: [{ 类: '节点', id: 后.id, 字段: '门槛', 旧, 新 }] })
    依赖.set(后.id, [...依赖.get(后.id), ...已有依赖(门)])
  }

  for (const 提议 of 源数组(模型草稿?.战果分流)) {
    const n = 节点.get(提议?.节点ID), 证据 = 源数组(战斗证据).find(e => e.节点ID === n?.id)
    const 含依据 = n && (包含(原文(n.id).结果, 提议.依据) || 包含(n.进行时, 提议.依据))
    const 改动 = 结果档建议(提议, 证据, n, 连线, 含依据)
    const 重复 = 改动 && 关系建议.some(x => x.改动.some(a => 改动.some(b => a.类 === b.类 && a.id === b.id && a.字段 === b.字段)))
    if (改动 && !重复) 关系建议.push({ 提议, 改动 })
    else 待确认.push({ 提议, 说明: '需要核对战斗包的实际六档、现有出边与结果变量，处理前保持原图' })
  }

  for (const 提议 of 源数组(模型草稿?.自由按需)) 待确认.push({ 提议, 说明: '保持现有按需行为，保留原选择和回流' })
  for (const 提议 of 源数组(模型草稿?.未决)) 待确认.push({ 提议, 说明: '暂不加门槛' })
  return { 关系建议: structuredClone(关系建议), 待确认: structuredClone(待确认), 重整: structuredClone(重整) }
}

/* 只用转换器生成并经作者选中的建议。返回副本，保存走正式接口。 */
export function 应用剧情关系(图, 选中的关系建议) {
  const 副本 = structuredClone(图)
  for (const { 改动 } of 选中的关系建议) for (const { 类, id, 字段, 旧, 新 } of 改动) {
    const 目标 = (类 === '节点' ? 副本.节点 : 副本.连线).find(x => x.id === id)
    if (!目标 || !isDeepStrictEqual(目标[字段], 旧)) throw new Error('关系预览已变化，请重新生成 ' + id)
    目标[字段] = structuredClone(新)
  }
  return 副本
}

/* 无人编排根据作者稿与真实配置采纳安全改动；存疑关系留在可编辑说明。 */
export function 无人编排剧情关系(输入) {
  const 图 = 输入.图
  const 桥 = 图?.普通剧情桥
  const 勘误 = 桥?.作者地图补充?.纠正公共入口 || {}
  // 旧作者勘误可以用缺省门槛表示开放；显式「无」同样是作者已经保存的决定。
  const 保留门槛 = new Set(图?.模式 === 'normal' && 桥?.启用 === true ? 源数组(图.节点)
    .filter(n => 非事件门.has(n.门槛?.类型) || (Object.hasOwn(勘误, n.id) && 勘误[n.id]?.来源 === '作者勘误'))
    .map(n => n.id) : [])
  const { 关系建议, 待确认, 重整 } = 转换剧情关系({ ...输入, 保留门槛 })
  return {
    图: 应用剧情关系(图, 关系建议),
    采纳: 关系建议,
    重整,
    可编辑说明: 待确认.map(({ 提议, 说明 }) => ({
      事件ID: 提议?.后件ID || 提议?.事件ID || 提议?.节点ID || '',
      处理: '保持原有关系或独立按需',
      说明,
      说明,
      草稿: 提议
    }))
  }
}
