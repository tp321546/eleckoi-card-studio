import { isDeepStrictEqual } from 'node:util'

const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 名 = x => 文(typeof x === 'string' ? x : x?.名)
const 唯一 = x => x.length === 1 ? x[0] : null
const 裸名 = x => 文(x).replace(/^[「『《“](.+)[」』》”]$/u, '$1').trim()
const 转义 = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const 是对象 = x => !!x && typeof x === 'object' && !Array.isArray(x)
const 状态未定 = /^(?:待定|未知|未定|待补|暂无|无|不详|随机|任选|任意|可选|待确认)$|(?:暂不|不(?:装备|修习|学习|会用|使用|配置|登记)|不能|假如|如果|也许|可能|尚未|未确定|待确认)/u
const 直属字段 = '等级|境界|元素|战斗属性|属性|基础属性|资质们?|灵根们?|招式|功法|天赋|装备'
const 分句 = /[\r\n。！？]+/u
const 分项 = /[、，,｜|；;]/u
const 人物字段 = new Set(['属性', '资质们', '灵根们'])

function 人物们(快照) {
  return 列(快照.条目).filter(e => e?.enabled !== false && e.board === 'entity' && /^person(?:_|$)/.test(e.sub))
    .map(e => ({ id: 文(e.id), 名: 文(e.title).replace(/^人物[·：:]/, ''), 别名: 列(e.aliases).map(文) }))
    .filter(e => e.id && e.名)
}

function 标准字段(名) {
  if (名 === '基础属性') return '属性'
  if (名 === '战斗属性') return '元素'
  if (名 === '资质' || 名 === '灵根') return 名 + '们'
  if (名 === '境界') return '等级'
  return 名
}

function 扫描人物原文(快照, 原文) {
  const 人物 = 人物们(快照)
  const 属性名 = 列(快照.卡?.战斗模组?.世界?.定义?.属性们).map(名).filter(Boolean)
  const 字段名 = [直属字段, ...属性名.map(转义)].join('|')
  const 开始字段 = new RegExp('^(?:' + 字段名 + ')(?=[：:=\\s\\d一二三四五六七八九十零〇为是]|$)', 'u')
  const 同行字段 = new RegExp('^(?:' + 字段名 + '|战斗档|战斗设定|出战档|出战配置)', 'u')
  const 称呼 = [...new Set(人物.flatMap(x => [x.名, ...x.别名]).filter(Boolean))].sort((a, b) => b.length - a.length)
  const 识别 = 列(原文?.split?.(分句)).map(文).filter(Boolean)
  const 结果 = []
  let 当前人 = '', 标题 = ''
  for (const 出处 of 识别) {
    const 行 = 出处.replace(/^(?:#{1,6}|[-*])\s+/u, '')
    const 标 = 行.match(/^(?:【(?:人物)?(?:战斗档|战斗设定|出战档)】\s*[:：]?\s*|(?:人物)?(?:战斗档|战斗设定|出战档)\s*[:：]\s*)([^:：，,；;]+)(?:[:：，,；;]\s*(.*))?$/u) ||
      行.match(/^([^:：，,；;。]{1,36}?)(?:的)?(?:战斗档|战斗设定|出战档)\s*[:：]\s*(.*)$/u)
    if (标) {
      当前人 = 裸名(标[1]); 标题 = 出处
      结果.push({ 出处, 人物名: 当前人, 内容: 文(标[2]), 标题 })
      continue
    }
    const 主语 = 称呼.find(候 => {
      const 命中 = 行.match(new RegExp('^[「『《“]?' + 转义(候) + '[」』》”]?(?:的)?(?:[：:，,、\\s]+|(?=' + 同行字段.source.slice(1) + '))', 'u'))
      return !!命中 && 同行字段.test(行.slice(命中[0].length))
    })
    if (主语) {
      const 内容 = 行.replace(new RegExp('^[「『《“]?' + 转义(主语) + '[」』》”]?(?:的)?[：:，,、\\s]*', 'u'), '')
      结果.push({ 出处, 人物名: 主语, 内容 })
      当前人 = ''; 标题 = ''
    } else if (当前人 && (开始字段.test(行) || /^(?:招式|功法|天赋|装备|元素|战斗属性|属性|资质|灵根)/u.test(行))) {
      结果.push({ 出处, 人物名: 当前人, 内容: 行, 标题 })
    } else {
      当前人 = ''; 标题 = ''
    }
  }
  return { 人物, 结果 }
}

function 原文人物字段(快照, 实体, 原文) {
  const 名单 = 人物们(快照)
  const 结果 = []
  for (const 行 of 列(实体)) {
    if (!['人物', '玩家'].includes(行?.类)) continue
    const 词 = 名单.filter(x => x.id === 行.词条ID && x.名 === 文(行.词条名))
    const 人 = 唯一(词)
    if (!人) continue
    for (const 字段 of 列(行.战斗)) {
      if (!['招式', '功法', '装备', '天赋', '境界', '灵根'].includes(字段?.类) ||
          !文(字段.值) || !文(字段.原句) || !原文.includes(字段.原句) ||
          !字段.原句.includes(行.名) || !字段.原句.includes(字段.值)) continue
      结果.push({ 出处: 字段.原句, 人物名: 人.名, 词条ID: 人.id, 内容: 字段.类 + '：' + 字段.值,
        原文候选: { 项目: '原文人物战斗档', 人物: 人.名, 词条ID: 人.id, 字段: 字段.类, 值: 字段.值, 出处: 字段.原句 } })
    }
  }
  return 结果
}

export function 发现人物战斗请求(快照, 原文, 玩法, 原文实体, 原始作品 = 原文) {
  if (!['generic', 'cultivation'].includes(玩法) || 快照.呈现 === 'galgame' || 快照.图?.模式 === 'galgame') return []
  return [...new Set([...扫描人物原文(快照, 原文).结果, ...原文人物字段(快照, 原文实体, 原始作品)].map(x => x.出处))]
}

function 取目录(快照, 包, box, 玩法) {
  const 模组 = 快照.卡.战斗模组
  const 条目 = 列(快照.条目).filter(e => e?.enabled !== false && 文(e.id) && 文(e.title))
  function 引用(e, 规则ID) {
    return { 名: 名(e) || 文(e?.title), id: 文(规则ID) || 文(e?.id), 别名: 列(e?.别名 || e?.aliases).map(文) }
  }
  const 招式 = new Map()
  for (const x of [...列(包.技能), ...列(模组.招式表?.表)]) if (x?.启用 !== false && 文(x?.id) && 名(x)) {
    const r = 引用(x)
    const 已 = 招式.get(r.id)
    if (招式.has(r.id) && (!已 || 已.名 !== r.名)) { 招式.set(r.id, null); continue }
    招式.set(r.id, 已 ? { ...r, 别名: [...new Set([...已.别名, ...r.别名])] } : r)
  }
  function 绑定(类们) {
    return 列(模组.物品绑定?.表).filter(x => x?.启用 !== false && 类们.includes(x.类) && (!x.用法 || x.用法 === '装备'))
      .flatMap(x => {
        const 同词条 = 条目.filter(e => x.词条ID ? e.id === x.词条ID : e.title === x.词条)
        const e = 唯一(同词条)
        return e && (!x.词条 || x.词条 === e.title) ? [引用(e)] : []
      })
  }
  const 功法 = 列(模组.功法书).filter(x => x?.启用 !== false && 名(x)).flatMap(x => {
    const e = 唯一(条目.filter(e => e.title === 名(x) && ['item_key', 'item_plain'].includes(e.sub)))
    const r = 引用(x, x.id || e?.id)
    return r.id ? [{ ...r, 别名: [...new Set([...r.别名, ...列(e?.aliases).map(文)])] }] : []
  })
  return {
    招式: [...招式.values()].filter(Boolean), 功法, 装备: 绑定(['装备', '法宝']), 天赋: 绑定(['天赋']),
    元素: 列(包.属性系?.项).map(x => 引用(x)).filter(x => x.名),
    属性: 列(包.属性?.项).filter(x => 名(x)),
    等级: { 下限: 包.成长?.下限 ?? 1, 上限: 包.成长?.上限 ?? (玩法 === 'cultivation' ? 36 : 60) },
    境界: 模组.世界?.定义?.成长?.段们 || 包.成长?.段们 || box?.修为?.取段们?.() || [],
    容许双属性: (模组.世界?.定义?.战斗规则?.允许双属性 ?? 模组.允许双属性) === true
  }
}

function 整数(词) {
  const t = 文(String(词)).normalize('NFKC')
  if (/^-?\d+$/.test(t)) return Number(t)
  const 单 = '零一二三四五六七八九'
  const 项 = c => c === '两' ? 2 : 单.indexOf(c)
  if (t.length === 1 && 项(t) >= 0) return 项(t)
  const 十 = t.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/u)
  return 十 ? (十[1] ? 项(十[1]) : 1) * 10 + (十[2] ? 项(十[2]) : 0) : NaN
}

function 确认等级(原值, 目录) {
  const t = 文(原值).replace(/^[为是]\s*/u, '')
  const 等级 = 整数(t.replace(/^第/u, '').replace(/级$/u, ''))
  if (Number.isSafeInteger(等级)) return 等级
  let 前层 = 0
  for (const 段 of 目录.境界) {
    if (!Number.isSafeInteger(段.层) || 段.层 < 1) return NaN
    const m = t.match(new RegExp('^' + 转义(名(段)) + '\\s*(?:第)?([0-9０-９零一二两三四五六七八九十]+)\\s*层$', 'u'))
    if (m) {
      const 层 = 整数(m[1])
      return 层 >= 1 && 层 <= 段.层 ? 前层 + 层 : NaN
    }
    前层 += 段.层
  }
  return NaN
}

function 逐字段(行, 目录, 玩法) {
  const 属性名 = 目录.属性.map(名).sort((a, b) => b.length - a.length)
  const 字段名 = [直属字段, ...属性名.map(转义)].join('|')
  const 具名 = new RegExp('(?:^|[，,；;、])\\s*(' + 字段名 + ')\\s*(?:[：:=]|为|是)?\\s*', 'gu')
  const 内容 = 行.内容.replace(/^(?:战斗档|战斗设定|出战档|出战配置)[：:,，\s]*/u, '')
  const 字段 = [...内容.matchAll(具名)]
  const 结果 = []
  const 问题 = []
  const 记录 = (键, 值, 项, 规则ID) => 结果.push({ 字段: 键, ...(项 ? { 项 } : {}), 值, 出处: 行.出处,
    ...(行.标题 && 行.标题 !== 行.出处 ? { 标题出处: 行.标题 } : {}), ...(规则ID ? { 规则ID } : {}) })
  const 缺 = (键, 值) => 问题.push(`${键}「${值 || '空白'}」无法从原句与当前登记共同核准`)
  for (let i = 0; i < 字段.length; i++) {
    const 找到 = 字段[i]
    const 原键 = 找到[1], 键 = 标准字段(原键)
    const 值 = 内容.slice(找到.index + 找到[0].length, 字段[i + 1]?.index).trim().replace(/[；;，,、]$/u, '').trim()
    if (属性名.includes(原键)) {
      const a = 目录.属性.find(x => 名(x) === 原键)
      const n = 整数(值.replace(/点$/u, ''))
      if (值 && Number.isSafeInteger(n) && n >= (a.最小 ?? 0) && n <= (a.最大 ?? 9999)) 记录('属性', n, 原键)
      else 缺(原键, 值)
      continue
    }
    if (!值 && 键 === '属性') continue
    if (!值 || 状态未定.test(值)) { 缺(原键, 值); continue }
    if (键 === '等级') {
      const n = 确认等级(值, 目录)
      if (Number.isSafeInteger(n) && n >= 目录.等级.下限 && n <= 目录.等级.上限) 记录(键, n)
      else 缺(原键, 值)
      continue
    }
    if (人物字段.has(键) && !(原键 === '属性' && !/[:：=\d０-９]/u.test(值))) {
      for (const 项文 of 值.split(分项).map(文).filter(Boolean)) {
        const m = 项文.match(/^([^:：=\d０-９]+?)\s*[：:=]?\s*(-?[0-9０-９]+)\s*点?$/u)
        const 项 = 文(m?.[1]), n = 整数(m?.[2])
        const 范围 = 键 === '属性' ? 目录.属性.find(x => 名(x) === 项) :
          (目录.元素.some(x => x.名 === 项) && (键 !== '灵根们' || (玩法 === 'cultivation' && /^[金木水火土]$/u.test(项))) ? { 最小: 0, 最大: 100 } : null)
        if (范围 && Number.isSafeInteger(n) && n >= (范围.最小 ?? 0) && n <= (范围.最大 ?? 9999)) 记录(键, n, 项)
        else 缺(原键, 项文)
      }
      continue
    }
    const 列表键 = 原键 === '属性' ? '元素' : 键
    const 可用 = 目录[列表键]
    if (!Array.isArray(可用)) { 缺(原键, 值); continue }
    const 称呼 = 值.split(分项).map(裸名).filter(Boolean)
    const 匹配 = 称呼.map(v => 唯一(可用.filter(x => x.名 === v || x.id === v || x.别名.includes(v))))
    if (!匹配.length || 匹配.some(x => !x) || new Set(匹配.map(x => x.名)).size !== 匹配.length ||
        (列表键 === '元素' && 匹配.length > (目录.容许双属性 ? 2 : 1))) { 缺(原键, 值); continue }
    const 值们 = 匹配.map(x => x.名), 关联ID = 匹配.map(x => x.id).filter(Boolean)
    记录(列表键, 列表键 === '元素' && 值们.length === 1 ? 值们[0] : 值们, null, 关联ID.length ? 关联ID : null)
  }
  return { 结果, 问题 }
}

function 当前条值(旧, f) {
  if (!旧 || !Object.hasOwn(旧, f.字段)) return undefined
  return f.项 ? (Object.hasOwn(旧[f.字段] || {}, f.项) ? 旧[f.字段][f.项] : undefined) : 旧[f.字段]
}

export async function 编人物战斗档({ 快照, 原文, 玩法, 请求, 生成, box, 包, 新建阵营 = [], 原文实体, 原始作品 = 原文 }) {
  const 原卡 = 快照.卡, 依据 = [], 缺项 = [], 待作者确认 = []
  if (!列(请求).length || !原卡?.战斗模组 || !包 || !['generic', 'cultivation'].includes(玩法) ||
      快照.呈现 === 'galgame' || 快照.图?.模式 === 'galgame') return { 卡: 原卡, 依据, 缺项 }
  const { 人物, 结果 } = 扫描人物原文(快照, 原文)
  const 允许 = new Set(请求)
  const 分组 = new Map()
  const 问题 = (人, 说明) => 缺项.push({ 项目: '人物战斗档', 说明: `${人}：${说明}` })
  for (const 行 of [...结果, ...原文人物字段(快照, 原文实体, 原始作品)]) {
    if (!允许.has(行.出处)) continue
    const 人 = 唯一(人物.filter(x => 行.词条ID ? x.id === 行.词条ID : x.名 === 行.人物名 || x.别名.includes(行.人物名)))
    if (!人 || 人物.filter(x => x.id === 人.id).length !== 1) {
      问题(行.人物名, '请先在设定库确认唯一的人物及其正式词条')
      continue
    }
    if (!分组.has(人.id)) 分组.set(人.id, { 人, 行们: [] })
    分组.get(人.id).行们.push(行)
  }
  const 目录 = 取目录(快照, 包, box, 玩法)
  const 卡 = structuredClone(原卡), 模组 = 卡.战斗模组
  for (const { 人, 行们 } of 分组.values()) {
    const 归并 = new Map()
    let 有字段 = false
    for (const 行 of 行们) {
      const { 结果, 问题: 待解决 } = 逐字段(行, 目录, 玩法)
      有字段 ||= !!(结果.length || 待解决.length)
      if (行.原文候选) {
        for (const 说明 of 待解决) 待作者确认.push({ ...行.原文候选, 说明 })
      } else for (const x of 待解决) 问题(人.名, x)
      for (const f of 结果) {
        if (行.原文候选) f.来源 = '原文人物档';
        const 键 = JSON.stringify([f.字段, f.项])
        if (!归并.has(键)) 归并.set(键, [])
        归并.get(键).push(f)
      }
    }
    if (!有字段) { 问题(人.名, '原文已请求人物战斗档，尚缺可核准的明确字段'); continue }
    const 已有 = 列(模组.人物战斗档).filter(x => x?.词条ID === 人.id)
    if (已有.length > 1 || (已有[0] && 已有[0].名 !== 人.名)) { 问题(人.名, '已有档身份冲突，保留原档'); continue }
    const 原档 = 已有[0]
    const 候选 = []
    const 已核 = []
    for (const 同键 of 归并.values()) {
      const f = 同键[0]
      if (同键.some(x => !isDeepStrictEqual(x.值, f.值))) { 问题(人.名, `原文对${f.项 || f.字段}给出不同值，请作者确认`); continue }
      if (f.项 && 原档 && Object.hasOwn(原档, f.字段) && !是对象(原档[f.字段])) {
        问题(人.名, `已有${f.字段}结构与原文冲突，保留原值`)
        continue
      }
      const 原值 = 当前条值(原档, f)
      if (原值 === undefined && 同键.some(x => x.来源 === '原文人物档')) 已核.push(f)
      else if (原值 === undefined) 候选.push(f)
      else if (isDeepStrictEqual(原值, f.值)) 已核.push(f)
      else 问题(人.名, `已有${f.项 || f.字段}与原文冲突，保留原值`)
    }
    if (候选.length) {
      const 草 = typeof 生成 === 'function' ? await 生成({ 阶段: `人物战斗档:${人.id}`,
        提示: '核对同一人物原文明示的战斗字段。只返回 JSON {字段:[{字段,项?,值,出处}]}。值须使用经规则登记核准的写法，每个出处逐字照原句。遗漏、猜测、推定参战、改阵营、改程序变量和新建词条均不允许。',
        上下文: { 人物: { 名: 人.名, 词条ID: 人.id }, 原句: [...new Set(行们.map(x => x.出处))], 核准字段: 候选 } }) : null
      for (const f of 候选) {
        const 答 = 列(草?.字段).filter(x => x?.字段 === f.字段 && 文(x.项) === (f.项 || ''))
        if (答.length === 1 && 答[0].出处 === f.出处 && isDeepStrictEqual(答[0].值, f.值)) 已核.push(f)
        else 问题(人.名, `${f.项 || f.字段}仍缺一致的逐字段原文回执`)
      }
    }
    if (!已核.length) continue
    const 档 = 原档 || { 词条ID: 人.id, 名: 人.名 }
    for (const f of 已核) {
      if (f.项) 档[f.字段] = { ...档[f.字段], [f.项]: f.值 }
      else 档[f.字段] = f.值
      依据.push({ 项目: '人物战斗档', 人物: 人.名, 词条ID: 人.id, ...f })
    }
    if (!原档) 模组.人物战斗档 = [...列(模组.人物战斗档), 档]
    for (const 阵营 of ['队伍', '敌']) {
      if (!新建阵营.includes(阵营)) continue
      const 行 = 唯一(列(模组[阵营]).filter(x => 名(x) === 人.名))
      if (!行 || (行.人物档ID && 行.人物档ID !== 人.id) || (行.词条ID && 行.词条ID !== 人.id)) continue
      行.人物档ID = 人.id
      for (const f of 已核) {
        if (f.项 && 是对象(行[f.字段])) 行[f.字段] = { ...行[f.字段], [f.项]: f.值 }
        else if (!f.项) delete 行[f.字段]
      }
    }
  }
  return { 卡: isDeepStrictEqual(卡, 原卡) ? 原卡 : 卡, 依据, 缺项, 待作者确认 }
}
