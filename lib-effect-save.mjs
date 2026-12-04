export function 撤下单项效果(应用, 正则, 请求) {
  const 同 = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const 错 = (状态, 文案) => Object.assign(new Error(文案), { status: 状态 })
  const { item, baseItem, baseRule } = 请求 || {}

  if (!item || typeof item !== 'object' || Array.isArray(item) ||
      typeof item.id !== 'string' || !item.id) {
    throw 错(400, 'item.id 无效')
  }
  if (!baseItem || typeof baseItem !== 'object' || Array.isArray(baseItem) ||
      baseItem.id !== item.id) {
    throw 错(409, 'baseItem 与目标不一致')
  }

  const 项表 = Array.isArray(应用)
    ? 应用
    : 应用 && Array.isArray(应用.items) ? 应用.items : null
  const 规表 = Array.isArray(正则)
    ? 正则
    : 正则 && Array.isArray(正则.rules) ? 正则.rules : null
  if (!项表 || !规表) throw 错(500, '页面效果数据格式不正确')

  const 项位集 = []
  项表.forEach((x, i) => {
    if (x && x.id === item.id) 项位集.push(i)
  })
  if (项位集.length > 1) throw 错(409, 'apps.items.id 重复')
  if (!项位集.length) throw 错(409, '页面效果已不存在，请刷新后重试')
  const 项位 = 项位集[0]
  const 原项 = 项表[项位]
  if (!原项 || typeof 原项 !== 'object' || Array.isArray(原项)) {
    throw 错(500, '页面效果数据格式不正确')
  }

  const 规则id = 'ap-' + item.id
  const 规位集 = []
  规表.forEach((x, i) => {
    if (x && (x.fromApp === item.id || x.id === 规则id)) 规位集.push(i)
  })
  if (规位集.length > 1) throw 错(409, '派生规则候选重复')
  const 规位 = 规位集.length ? 规位集[0] : -1
  const 原规 = 规位 >= 0 ? 规表[规位] : null
  if (原规 && 原规.fromApp != null && 原规.fromApp !== '' &&
      原规.fromApp !== item.id) {
    throw 错(409, '目标规则不是该效果派生的规则')
  }

  const 目标项 = Object.assign({}, baseItem)
  delete 目标项.规则id
  if (!原规) {
    const 旧规则id = 原项.规则id
    if (旧规则id === undefined || 旧规则id === null || 旧规则id === '') {
      const 现项 = Object.assign({}, 原项)
      delete 现项.规则id
      if (!同(现项, 目标项)) throw 错(409, '页面效果已被修改，请刷新后重试')
      return {
        应用,
        正则,
        item: 原项,
        rule: null,
        应用改了: false,
        正则改了: false
      }
    }
    const 可清 = 旧规则id === 规则id ||
      (baseRule && typeof baseRule === 'object' && !Array.isArray(baseRule) &&
       baseRule.id === 旧规则id && baseRule.fromApp === item.id)
    if (!可清 || !同(原项, baseItem)) {
      throw 错(409, '页面效果已被修改，请刷新后重试')
    }
    const 新项 = Object.assign({}, 原项)
    delete 新项.规则id
    const 新项表 = 项表.slice()
    新项表[项位] = 新项
    const 新应用 = Array.isArray(应用)
      ? 新项表
      : Object.assign({}, 应用, { items: 新项表 })
    return {
      应用: 新应用,
      正则,
      item: 新项,
      rule: null,
      应用改了: true,
      正则改了: false
    }
  }

  if (!baseRule || typeof baseRule !== 'object' || Array.isArray(baseRule)) {
    throw 错(409, 'baseRule 与目标不一致')
  }
  const 无来源 = 原规.fromApp === undefined || 原规.fromApp === null || 原规.fromApp === ''
  if (无来源 && (原规.id !== 规则id || baseItem.规则id !== 规则id)) {
    throw 错(409, '目标规则不是该效果派生的规则')
  }
  if (!同(原项, baseItem)) throw 错(409, '页面效果已被修改，请刷新后重试')
  if (!同(原规, baseRule)) throw 错(409, '派生规则已被修改，请刷新后重试')

  const 新项 = Object.assign({}, 原项)
  delete 新项.规则id
  const 新项表 = 项表.slice()
  新项表[项位] = 新项

  const 新规表 = 规表.slice()
  新规表.splice(规位, 1)

  const 新应用 = Array.isArray(应用)
    ? 新项表
    : Object.assign({}, 应用, { items: 新项表 })
  const 新正则 = Array.isArray(正则)
    ? 新规表
    : Object.assign({}, 正则, { rules: 新规表 })

  return {
    应用: 新应用,
    正则: 新正则,
    item: 新项,
    rule: null,
    应用改了: !同(应用, 新应用),
    正则改了: !同(正则, 新正则)
  }
}

export function 保存单项效果(应用, 正则, 请求) {
  if (请求 && 请求.action === 'withdraw') return 撤下单项效果(应用, 正则, 请求)
  const 同 = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const 错 = (状态, 文案) => Object.assign(new Error(文案), { status: 状态 })
  const { item, rule, baseItem, baseRule } = 请求 || {}

  if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) {
    throw 错(400, 'item.id 无效')
  }
  if (!rule || typeof rule !== 'object' ||
      rule.id !== 'ap-' + item.id || rule.fromApp !== item.id) {
    throw 错(400, '规则必须属于当前效果')
  }
  if (baseItem != null && (!baseItem || baseItem.id !== item.id)) {
    throw 错(409, 'baseItem 与目标不一致')
  }
  if (baseRule != null &&
      (!baseRule || baseRule.id !== rule.id || baseRule.fromApp !== item.id)) {
    throw 错(409, 'baseRule 与目标不一致')
  }

  const 项表 = Array.isArray(应用)
    ? 应用
    : 应用 && Array.isArray(应用.items) ? 应用.items : null
  const 规表 = Array.isArray(正则)
    ? 正则
    : 正则 && Array.isArray(正则.rules) ? 正则.rules : null
  if (!项表 || !规表) throw 错(500, '页面效果数据格式不正确')

  const 项位 = 项表.findIndex((x) => x && x.id === item.id)
  const 原项 = 项位 >= 0 ? 项表[项位] : null
  const 新项 = (原项 && typeof 原项 === 'object' && !Array.isArray(原项))
    ? Object.assign({}, 原项, item)
    : item
  const 项同 = 原项 !== null && 同(原项, 新项)
  const 项可写 = 原项 === null ? baseItem == null : 同(原项, baseItem)
  if (!项同 && !项可写) throw 错(409, '页面效果已被修改，请刷新后重试')

  let 规位 = 规表.findIndex((x) => x && x.fromApp === item.id)
  const 同位 = 规表.findIndex((x) => x && x.id === rule.id)
  if (规位 >= 0 && 同位 >= 0 && 规位 !== 同位) {
    throw 错(409, '规则来源与规则 ID 冲突')
  }
  if (规位 < 0) 规位 = 同位
  if (规位 >= 0) {
    const 候 = 规表[规位]
    if (!候 || 候.id !== rule.id || 候.fromApp !== item.id) {
      throw 错(409, '目标规则不是该效果派生的规则')
    }
  }

  const 原规 = 规位 >= 0 ? 规表[规位] : null
  const 新规 = (原规 && typeof 原规 === 'object' && !Array.isArray(原规))
    ? Object.assign({}, 原规, rule)
    : rule
  const 规同 = 原规 !== null && 同(原规, 新规)
  const 规可写 = 原规 === null ? baseRule == null : 同(原规, baseRule)
  if (!规同 && !规可写) throw 错(409, '派生规则已被修改，请刷新后重试')

  const 新项表 = 项表.slice()
  if (项位 >= 0) 新项表[项位] = 新项
  else 新项表.push(新项)

  const 新规表 = 规表.slice()
  if (规位 >= 0) 新规表[规位] = 新规
  else 新规表.push(新规)

  const 新应用 = Array.isArray(应用)
    ? 新项表
    : Object.assign({}, 应用, { items: 新项表 })
  const 新正则 = Array.isArray(正则)
    ? 新规表
    : Object.assign({}, 正则, { rules: 新规表 })

  return {
    应用: 新应用,
    正则: 新正则,
    item: 新项,
    rule: 新规,
    应用改了: !同(应用, 新应用),
    正则改了: !同(正则, 新正则)
  }
}
