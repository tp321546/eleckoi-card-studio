const 列 = x => Array.isArray(x) ? x : []
const 集 = x => new Set(x)
const 交 = (a, b) => a === null ? b : b === null ? a : 集([...a].filter(x => b.has(x)))
const 并 = (a, b) => a === null || b === null ? null : 集([...a, ...b])

function 必要地点(门) {
  if (门?.类型 === '组合') {
    if (门.关系 === '且') return 交(必要地点(门.甲), 必要地点(门.乙))
    if (门.关系 === '或') return 并(必要地点(门.甲), 必要地点(门.乙))
  }
  return 门?.类型 === '变量比较' && 门.变量 === '当前节点' && ['=', '==', '==='].includes(门.比较) &&
    typeof 门.值 === 'string' ? 集([门.值]) : null
}

function 必要状态(门, 稳定状态, 需要完成) {
  if (门?.类型 === '组合') {
    const a = 必要状态(门.甲, 稳定状态, 需要完成), b = 必要状态(门.乙, 稳定状态, 需要完成)
    if (门.关系 === '且') return 并(a, b)
    if (门.关系 === '或') return 交(a, b)
  }
  const 比较 = 需要完成 ? ['=', '==', '==='] : ['!=', '!==', '≠']
  return 稳定状态.has(门?.变量) && 门.类型 === '变量比较' && 门.值 === '已完成' && 比较.includes(门.比较)
    ? 集([门.变量]) : new Set()
}

const 节点效果 = x => 列(x?.关系影响).concat(列(x?.结算?.关系影响), 列(x?.结果?.关系影响))
const 非关系写入 = x => [x, x?.结果, x?.结算].flatMap(y => y ? [
  ...Object.keys(y.变更 || {}), ...列(y.置位),
  ...列(y.次数).map(d => typeof d === 'string' ? d : d?.变量 || d?.名),
  y.布尔赋值?.路径?.at(-1) || y.布尔赋值?.变量ID || y.布尔赋值?.变量 || y.布尔赋值?.名,
] : [])

function 关系效果(效果, 好感键, 心墙键) {
  let 加好感 = false, 减心墙 = 0, 不确定 = false
  for (const x of 效果) {
    if (x?.变量 !== 好感键 && x?.变量 !== 心墙键) continue
    const 符 = ['+', '+='].includes(x.方向) ? 1 : ['-', '-='].includes(x.方向) ? -1 : 0
    if (!符 || !Number.isFinite(x.幅度)) { 不确定 = true; continue }
    const 变化 = 符 * x.幅度
    if (x.变量 === 好感键 && 变化 > 0) 加好感 = true
    if (x.变量 === 心墙键 && 变化 < 0) 减心墙 -= 变化
  }
  return { 加好感, 减心墙, 不确定 }
}

function 拓扑(图) {
  const 节点 = new Map(列(图.节点).map(n => [n.id, n]))
  const 边 = 列(图.连线)
  const 入 = new Map([...节点.keys()].map(id => [id, 边.filter(e => e.到 === id)]))
  const 到 = new Map([...节点.keys()].map(id => [id, new Set()]))
  const 动态入口 = new Set()
  const 机会点 = [...节点.values()].filter(n => 列(n.机会点).length).map(n => n.id)
  for (const e of 边) 到.get(e.从)?.add(e.到)
  // 主动联系送达后，接受入口可能从别处进入。路径上必须保守纳入。
  for (const n of 节点.values()) {
    if (!n.支线) continue
    const 主动 = n.支线.主动联系 || n.支线.频率?.主动 === true || n.支线.频率?.主动 === 'true'
    const 锚点 = 列(n.支线.锚点)
    if (主动 || !锚点.length || n.支线.独立 !== false) 动态入口.add(n.id)
    for (const id of 锚点.concat(机会点)) 到.get(id)?.add(n.id)
  }
  const 原图对象 = [...节点.values(), ...边]
  const 直接写入 = 集(原图对象.flatMap(非关系写入))
  const 显式影响 = 集([...直接写入, ...原图对象.flatMap(节点效果).map(x => x?.变量)])
  const 稳定状态 = 集([...节点.values()].filter(n => n.状态变量 && !显式影响.has(n.状态变量) &&
    !n.重复?.可 && !n.支线 && !列(入.get(n.id)).length && !边.some(e => e.从 === n.id)).map(n => n.状态变量))
  return { 节点, 入, 到, 动态入口, 稳定状态, 直接写入 }
}

function 累加次数(n) {
  if (!n.重复?.可) return 1
  const 上限 = n.重复.上限
  return n.重复.范围 === '整局' && Number.isSafeInteger(上限) && 上限 > 0 ? 上限 : Infinity
}

function 最多破墙(墙, 项们, 结构) {
  if (墙 === 0) return { 可能地点: null, 候选: [] }
  const 扣墙 = 项们.filter(x => x.减心墙 > 0)
  const 最大扣墙 = 扣墙.reduce((和, x) => 和 + x.减心墙 * x.次数, 0)
  if (最大扣墙 < 墙) return { 可能地点: new Set(), 候选: [], 最大扣墙, 不可破墙: true }
  // 仅在零余量时判定各次扣墙都已耗尽。存在余量时保留所有后续来源。
  if (最大扣墙 !== 墙) return { 可能地点: null, 候选: 扣墙 }
  const { 节点, 到, 动态入口, 稳定状态 } = 结构
  const 必经完成 = x => {
    const 本节点 = 必要状态(x.n.门槛, 稳定状态, true)
    const 位置 = 必要地点(x.n.门槛)
    if (!位置?.size) return 本节点
    const 汇 = [...位置].map(id => 必要状态(节点.get(id)?.门槛, 稳定状态, true))
    return 并(本节点, 汇.reduce(交))
  }
  const 候选 = 扣墙.filter(x => {
    const 禁止在先 = 必要状态(x.n.门槛, 稳定状态, false)
    return !扣墙.some(y => y !== x && [...必经完成(y)].some(键 => 禁止在先.has(键)))
  })
  const 队列 = []
  for (const x of 候选) {
    const 位置 = 必要地点(x.n.门槛)
    if (!位置?.size) return { 可能地点: null, 候选 }
    队列.push(...位置)
    if (列(结构.入.get(x.n.id)).length) 队列.push(x.n.id)
  }
  if (!队列.length) return { 可能地点: null, 候选 }
  const 扫路 = 起点 => {
    const 待 = [...起点], 已到 = 集(待)
    for (const id of 待) {
      for (const 后 of 到.get(id) || []) {
        if (!已到.has(后)) { 已到.add(后); 待.push(后) }
      }
    }
    return 已到
  }
  return { 可能地点: 扫路(队列.concat([...动态入口])), 显式地点: 扫路(队列), 候选, 最大扣墙, 扣墙用尽: true }
}

export function 核对Gal关系可达(图, 数值) {
  const 阈值 = 图?.表白?.好感下限, 上限 = 数值?.好感度?.破壁前上限
  const 邀约们 = Object.entries(图?.表白?.项 || {})
  const 结果 = { 阻断: [], 待核对: [] }
  if (!邀约们.length || Number.isFinite(阈值) && Number.isFinite(上限) && 阈值 <= 上限) return 结果
  if (!Number.isFinite(阈值) || !Number.isFinite(上限) || !图?.事件信号定义) {
    结果.待核对.push({ 说明: '没有读到正式关系邀约阈值、规则上限或事件信号图。' })
    return 结果
  }
  const 结构 = 拓扑(图)
  const 变量 = new Map(列(图.变量).map(v => [v.名, v]))
  for (const [id, 邀约] of 邀约们) {
    const 角色 = 邀约.角色, 好感键 = '好感度_' + 角色, 心墙键 = '心墙_' + 角色
    const 好 = 变量.get(好感键), 墙 = 变量.get(心墙键), 目标 = 结构.节点.get(id)
    const 项 = { 角色, 邀约: 目标?.标题 || id, 好感下限: 阈值, 心墙上限: 图.表白.心墙上限 }
    const 初值明确 = [好, 墙].every(x => x?.类型 === 'number' && Number.isFinite(x.初值))
    if (!角色 || !目标 || !初值明确 || 好.初值 > 上限 || 图.亲密边界?.声明节点?.length ||
        [好感键, 心墙键, '当前节点'].some(键 => 结构.直接写入.has(键)) ||
        !列(图.关系).some(x => x.变量 === 好感键)) {
      结果.待核对.push({ ...项, 说明: '数值声明、自定义写入、亲近事件或起始值超出可静态证明的范围。' }); continue
    }
    const 来源 = [...结构.节点.values()].map(n => {
      const 关系 = 关系效果(节点效果(n).concat(列(结构.入.get(n.id)).flatMap(节点效果)), 好感键, 心墙键)
      const 在场 = 列(n.人物).map(x => x?.角色 || x?.名 || x).concat(列(n.远程对话))
      const 可结算 = !!图.事件信号定义[n.id] && !!n.场景 && 在场.includes(角色)
      return { n, 次数: 累加次数(n), 可结算, ...关系 }
    })
    if (来源.some(x => x.不确定 || !x.可结算 && (x.加好感 || x.减心墙))) {
      结果.待核对.push({ ...项, 说明: '存在静态分析不能覆盖的直接关系变化或赋值。' }); continue
    }
    const 破墙 = 最多破墙(墙.初值, 来源, 结构)
    const 增长 = 来源.filter(x => x.加好感 && x.n.id !== id)
    const 可留到破墙后 = 地点 => 增长.filter(x => {
      if (破墙.扣墙用尽 && x.减心墙) return false
      if (地点 === null) return true
      const 位置 = 必要地点(x.n.门槛)
      if (位置 !== null) return [...位置].some(id => 地点.has(id))
      if (结构.入.get(x.n.id)?.length || x.n.支线) return 地点.has(x.n.id)
      // 没显式来路的作者事件可能脱离其图面位置触发。
      return true
    })
    const 可能来源 = 可留到破墙后(破墙.可能地点)
    if (破墙.不可破墙 || !可能来源.length) {
      const 原因 = 破墙.不可破墙 ? `心墙初值 ${墙.初值}，已登记扣减至多 ${破墙.最大扣墙}` :
        '把心墙降到 0 的那次先按事前心墙结算，之后没有尚可生效的正向关系事件'
      结果.阻断.push({ ...项, 好感上界: 上限, 破墙事件: 破墙.候选.map(x => x.n.标题 || x.n.id),
        说明: `${角色}「${项.邀约}」需要好感 ≥ ${阈值}。${原因}，好感最高 ${上限}。可让可达事件先将心墙降到 0，再安排一次能实际结算的正向事件。` })
    } else {
      const 仅靠动态 = 破墙.显式地点 && !可留到破墙后(破墙.显式地点).length
      const 说明 = 仅靠动态
        ? `「${项.邀约}」需要好感 ≥ ${阈值}。显式路线破墙后没有可结算的正向事件，仍须核对动态入口能否接回旧事件。`
        : `「${项.邀约}」需要好感 ≥ ${阈值}。现有规则允许潜在的后续加分，仍需核实能否触发。`
      结果.待核对.push({ ...项, 说明, 可能来源: 可能来源.map(x => x.n.标题 || x.n.id) })
    }
  }
  return 结果
}
