import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const 列 = value => Array.isArray(value) ? value : []
const 文 = value => typeof value === 'string' ? value.trim() : ''
const 人类 = ['person_main', 'person_minor']
const 类型 = new Set(['人物', '势力', '生物', '玩家'])
const 战斗类别 = new Set(['招式', '功法', '装备', '天赋', '境界', '灵根'])
const 名称 = /^[^\s【】<>「」『』《》\r\n。！？；;]{2,40}$/u

export function 大世界实体分段(原文, 配置, 明确覆盖 = false) {
  if (配置?.呈现 !== 'normal' || !['generic', 'cultivation'].includes(配置.玩法)) return []
  const 段们 = 文(原文).split(/\r?\n\s*\r?\n/).map(文).filter(Boolean)
  // 多幕、人群密集的普通战斗作品需要覆盖核对。小故事沿用原稿流程。
  const 有具名群像 = 段 => (段.match(/男|女|弟子|先生|掌柜|船工|执事|师父|师傅|首领|成员|兵士|名叫|唤作|称作/gu) || []).length >= 3
  if (!明确覆盖 && (原文.replace(/\s/g, '').length < 1800 || 段们.filter(有具名群像).length < 4)) return []
  const 组们 = []
  let 本组 = ''
  for (const 段 of 段们) {
    const 短段们 = 段.match(/[^。！？\n]+[。！？]?/gu) || [段]
    for (const 短段 of 短段们.flatMap(x => x.length > 1100 ? (x.match(/[\s\S]{1,1100}/gu) || []) : [x])) {
      if (本组 && 本组.length + 短段.length > 850) { 组们.push(本组.trim()); 本组 = '' }
      本组 += 短段
    }
    本组 += '\n\n'
  }
  if (本组.trim()) 组们.push(本组.trim())
  return 组们.map((分段原文, i) => ({
    编号: i + 1, 原文: 分段原文, 前句: 组们[i - 1]?.slice(-220) || '', 后句: 组们[i + 1]?.slice(0, 180) || ''
  }))
}

const 查实体要求 = [
  '为互动普通战斗卡逐分句盘点本段原文中确实出现的每一个实名人物、明确组织势力、具名非人战斗生物，以及直接用「你是」等句式给出的玩家身份。',
  '只收本段具名原文。序号、主要次要、性别、组织不要推测；没有证据的单项留空。前后句仅帮助辨认简称或同一人物；把多位并列人名和「两个男子」「两名女先生」逐个输出，不只取代表，搜索别处再次出现的名字也不能跳过证据。',
  '组织势力包括宗门、商会、公会、民间社团、书院、营伍等实际集体；房屋、街巷和地点本身不是势力。原文证明书院或营伍有隶属人员时可记势力。交战兽用物种或个体的明确原名；同类称呼只有能确定为同一对象时才作别名。',
  '姓名抄原字，不带职衔。玩家只用原文里直接指人的短身份，去掉前置境界修饰；原文中能指向同一身份的简称可作别名。别把「你」「她」「他们」当别名。性别、所属分别逐字引用；同组两人都要找证据，可从群体职称往后引用到该人。势力的称呼在邻近场次时可填原文常用短称。',
  '战斗只抄实名人物已掌握或明确拥有的具名招式、功法、装备、天赋、境界、灵根。拟学、欲练、旁观、传闻、能力修辞都不当数值和已登记条目。每个字段只抄其原句，不拟战斗数值，不组阵营。',
  '每个出处是原文中逐字连续的片段，保留标点且含对象本名。关联势力用原文的简称即可，程序在全段合并后匹配。',
  '只返回 JSON {"实体":[{"类":"人物|势力|生物|玩家","名":"…","原句":"…","性别":"男|女|","性别依据":"…","势力":"…","势力依据":"…","别名":[{"名":"…","原句":"…"}],"战斗":[{"类":"招式|功法|装备|天赋|境界|灵根","值":"…","原句":"…"}]}]}。本段无实体时可给空数组。'
].join('\n')

function 取根据(整文, 行, 名, 键, 值 = '') {
  const 据 = 文(行[键])
  if (!据 || 据.length > 850 || !据.includes(名) || (值 && !据.includes(值))) return ''
  if (整文.includes(据)) return 据
  // 模型把较长的并列人物证据写成带省略号的短引句时，从同一原段回取完整原串。
  const 分 = 据.split(/(?:…+|\.{3,})/u)
  if (分.length < 2 || 分.some(x => !x.trim())) return ''
  const 安全 = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const 命中 = [...整文.matchAll(new RegExp(分.map(安全).join('[\\s\\S]{0,180}?'), 'gu'))]
  return 命中.length === 1 && 命中[0][0].length <= 850 ? 命中[0][0] : ''
}

export function 校验原文实体批(答, 组) {
  if (!Array.isArray(答?.实体)) throw Error('实体盘点须返回「实体」数组，本段未登记')
  const 段们 = [组.原文, 组.前句, 组.后句]
  function 取据(行, 名, 键, 值) {
    return 段们.map(段 => 取根据(段, 行, 名, 键, 值)).find(Boolean) || ''
  }
  const 净 = [], 拒绝 = []
  for (const 行 of 答.实体) {
    const 原名 = 文(行?.名)
    const 截身份 = 行?.类 === '玩家' && /(?:境界|入门|初期|中期|后期|圆满|练气|炼气|引气|筑基|金丹)/u.test(原名)
    const 名 = 截身份 && 原名.includes('的') ? 原名.split('的').at(-1) : 原名
    const 据 = 取据(行 || {}, 名, '原句')
    if (!名称.test(名) || !类型.has(行?.类) || !据 || /^(?:你|玩家|主角|他们|她们|师父|弟子|女修|男修)$/u.test(名)) {
      拒绝.push({ 名, 类: 文(行?.类), 说明: '名称、类型或原句缺送入模型的原文依据' })
      continue
    }
    if (行.类 === '玩家' && !/(?:你|玩家|主角|扮演)/u.test(据)) {
      拒绝.push({ 名, 类: 行.类, 说明: '玩家身份缺同段称谓依据' })
      continue
    }
    const 记录 = { 类: 行.类, 名, 原句: 据, 别名: [], 战斗: [] }
    const 性别 = 文(行.性别)
    const 性别依据 = /^[男女]$/u.test(性别) && 取据(行, 名, '性别依据', 性别)
    if (性别依据 && !性别依据.includes(性别 === '男' ? '女' : '男')) Object.assign(记录, { 性别, 性别依据 })
    const 势力 = 文(行.势力)
    const 势力依据 = 名称.test(势力) && 取据(行, 名, '势力依据', 势力)
    if (势力依据) Object.assign(记录, { 势力, 势力依据 })
    记录.别名 = 列(行.别名).flatMap(x => {
      const 别 = 文(x?.名), 原句 = 取据(x || {}, 名, '原句', 别)
      return 名称.test(别) && 别 !== 名 && 原句 ? [{ 名: 别, 原句 }] : []
    })
    if (原名 !== 名 && 据.includes(原名)) 记录.别名.push({ 名: 原名, 原句: 据 })
    记录.战斗 = 列(行.战斗).flatMap(x => {
      const 值 = 文(x?.值), 原句 = 取据(x || {}, 名, '原句', 值)
      return 战斗类别.has(x?.类) && 名称.test(值) && 原句 ? [{ 类: x.类, 值, 原句 }] : []
    })
    净.push(记录)
  }
  return { 实体: 净, 拒绝 }
}

function 实体键(行) { return (行.类 === '玩家' ? '人物' : 行.类) + '\0' + 行.名 }

function 整理实体(结果) {
  const 合 = new Map()
  for (const 行 of 结果) {
    const 键 = 实体键(行)
    const 当前 = 合.get(键) || { ...行, 原句们: [], 性别们: [], 势力们: [], 战斗: [], 别名: [] }
    if (行.类 === '玩家') 当前.类 = '玩家'
    if (!当前.原句们.includes(行.原句)) 当前.原句们.push(行.原句)
    if (行.性别 && !当前.性别们.some(x => x.值 === 行.性别)) 当前.性别们.push({ 值: 行.性别, 原句: 行.性别依据 })
    if (行.势力 && !当前.势力们.some(x => x.值 === 行.势力)) 当前.势力们.push({ 值: 行.势力, 原句: 行.势力依据 })
    for (const x of 行.战斗) if (!当前.战斗.some(y => y.类 === x.类 && y.值 === x.值)) 当前.战斗.push(x)
    for (const x of 行.别名) if (!当前.别名.some(y => y.名 === x.名)) 当前.别名.push(x)
    合.set(键, 当前)
  }
  const 势力们 = [...合.values()].filter(x => x.类 === '势力')
  for (const 短 of 势力们.filter(x => x.名.length <= 3)) {
    const 全名 = 势力们.filter(x => x.名.length > 短.名.length && x.名.endsWith(短.名))
    if (全名.length !== 1) continue
    全名[0].别名.push({ 名: 短.名, 原句: 短.原句 })
    合.delete(实体键(短))
  }
  const 所有 = [...合.values()]
  const 正式势力 = 所有.filter(x => x.类 === '势力')
  for (const x of 所有) {
    const 同类 = 所有.filter(y => y !== x && y.类 === x.类)
    x.别名 = x.别名.filter(y => !同类.some(z => z.名 === y.名 || z.别名.some(别 => 别.名 === y.名)))
    x.绑定势力 = x.势力们.flatMap(y => {
      const 命中 = 正式势力.filter(z => z.名 === y.值 || z.别名.some(b => b.名 === y.值))
      return 命中.length === 1 ? [{ 名: 命中[0].名, 原句: y.原句 }] : []
    }).filter((v, i, all) => all.findIndex(x => x.名 === v.名) === i)
    x.待确认 = [
      ...(x.性别们.length > 1 ? ['同一姓名的性别依据冲突'] : []),
      ...x.势力们.filter(y => !x.绑定势力.some(z => z.原句 === y.原句)).map(y => '待确认所属「' + y.值 + '」')
    ]
  }
  return 所有
}

async function 补原文归属(原文, 实体, 使用阶段, 生成) {
  const 势力 = 实体.filter(x => x.类 === '势力')
  const 缺人 = 实体.filter(x => x.类 === '人物' && !x.绑定势力.length)
  const 仍待 = new Set(缺人.map(x => x.名))
  const 段们 = 文(原文).split(/\r?\n\s*\r?\n/).map(文).filter(Boolean)
  for (let i = 0; i < 段们.length; i++) {
    const 段 = 段们[i]
    const 人物 = [...仍待].filter(名 => 段.includes(名))
    if (!人物.length) continue
    const 名册 = 势力.flatMap(行 => {
      const 称呼 = [行.名, ...行.别名.map(x => x.名)].filter(名 => 段.includes(名))
      return 称呼.length ? [{ 正名: 行.名, 原文称呼: 称呼 }] : []
    })
    if (!名册.length) continue
    const 上下文 = { 编号: '归属-' + (i + 1), 原文: 段, 人物, 势力: 名册 }
    const 项 = await 使用阶段('原文归属:' + (i + 1), { 版本: 1, 上下文 }, async () => {
      const 草 = await 生成({ 上下文, 提示:
        '仅补当前已核实名人物的明确组织归属。仔细读本段群像前文，一个组织之下并列列出多人时逐个核清；只接触、合作、对立、拜访、受教都不是隶属。只填给定人物和组织正名。原句逐字连续，须包含该姓名与段内实际的组织称呼；组织在段首而姓名在后时，引用从段首次称呼到人物姓名的整段跨度，最长850字，不截去中间字。证据欠缺用空数组。输出 JSON {归属:[{名,势力,原句}]}。' })
      if (!Array.isArray(草?.归属)) throw Error('组织归属核对没有返回数组，本批可继续')
      return 草.归属.flatMap(行 => {
        const 名 = 文(行?.名), 组织 = 名册.find(x => x.正名 === 文(行?.势力))
        if (!人物.includes(名) || !组织) return []
        const 原句 = 组织.原文称呼.map(称呼 => 取根据(段, 行, 名, '原句', 称呼)).find(Boolean)
        return 原句 ? [{ 名, 组织: 组织.正名, 原句 }] : []
      })
    })
    for (const 人 of 缺人) {
      if (!仍待.has(人.名)) continue
      const 依据 = 项.filter(x => x.名 === 人.名)
      const 值 = [...new Set(依据.map(x => x.组织))]
      if (值.length !== 1) continue
      人.绑定势力 = [{ 名: 值[0], 原句: 依据[0].原句 }]
      仍待.delete(人.名)
    }
  }
  for (const 人 of 缺人.filter(x => 仍待.has(x.名))) {
    人.组织联系 = 段们.flatMap(段 => {
      const 位 = 段.indexOf(人.名)
      if (位 < 0) return []
      const 开头 = 段.match(/^[^。！？\n]{1,100}[。！？]/u)?.[0] || ''
      const 场所组织 = 势力.filter(组 => [组.名, ...组.别名.map(x => x.名)].some(名 => 开头.includes(名)))
      if (场所组织.length !== 1) return []
      const 原句 = 段.slice(0, Math.max(开头.length, 位 + 人.名.length))
      return 原句.length <= 850 ? [{ 名: 场所组织[0].名, 场所原文: 开头, 原句 }] : []
    }).filter((x, i, all) => all.findIndex(y => x.名 === y.名 && x.场所原文 === y.场所原文) === i)
    if (人.组织联系.length)
      人.待确认.push('同段有组织联系和场所线索，请确认是否隶属')
  }
}

export async function 提取大世界实体({ 原文, 配置, 使用阶段, 生成 }) {
  const 组们 = 大世界实体分段(原文, 配置)
  const 结果 = [], 拒绝 = []
  if (!组们.length) return null
  for (const 组 of 组们) {
    const 项 = await 使用阶段('原文实体:' + 组.编号, { 版本: 2, 组 }, async () =>
      校验原文实体批(await 生成({ 提示: 查实体要求, 上下文: 组 }), 组))
    结果.push(...项.实体)
    拒绝.push(...项.拒绝.map(x => ({ ...x, 批: 组.编号 })))
  }
  const 实体 = 整理实体(结果)
  if (实体.filter(x => x.类 === '人物').length < 12 || 实体.filter(x => x.类 === '势力').length < 3) return null
  await 补原文归属(原文, 实体, 使用阶段, 生成)
  return { 批数: 组们.length, 实体, 拒绝 }
}

function 身份类型(行) {
  if (行.类 === '势力') return 'org'
  if (行.类 === '生物') return 'creature'
  return 'person_minor'
}
function 正文(行) {
  const 性别 = 行.性别们.length === 1 ? 行.性别们[0].值 : ''
  const 原文 = [...new Set([...行.原句们, ...行.绑定势力.map(x => x.原句), ...行.战斗.map(x => x.原句)])]
  return [
    ...(行.类 === '玩家' ? ['玩家扮演：' + 行.名 + '。'] : []),
    ...(性别 ? ['性别：' + 性别 + '。'] : []),
    ...(行.绑定势力.length ? ['所属：' + 行.绑定势力.map(x => x.名).join('、') + '。'] : []),
    ...列(行.组织联系).map(x => '组织联系及场所原文（所属待确认）：' + x.名 + '。' + x.场所原文),
    ...原文.map(x => '原文：' + x)
  ].join('\n')
}

function 对号(条, 行) {
  if (条.板块 !== 'entity') return false
  const 类 = 身份类型(行)
  return (人类.includes(类) ? 人类.includes(条.子板块) : 条.子板块 === 类) &&
    (条.标题 === 行.名 || 行.别名.some(别 => 别.名 === 条.标题))
}

export function 合入大世界实体草稿(草稿, 清册) {
  if (!清册) return 草稿
  const 原条 = 列(草稿?.条目)
  const 实体 = 清册.实体
  const 留 = 原条.filter(x => !(x.板块 === 'entity' && (人类.includes(x.子板块) || x.子板块 === 'org' ||
    (x.子板块 === 'creature' && 实体.some(e => 对号(x, e))))))
  const 添 = 实体.map(行 => {
    const 原 = 原条.find(x => 对号(x, 行))
    const 原稿 = 文(原?.正文)
    const 原有人物块 = /<性格(?:\s[^>]*)?>[\s\S]+?<\/性格>/u.test(原稿) &&
      /<喜恶(?:\s[^>]*)?>[\s\S]+?<\/喜恶>/u.test(原稿)
    const 子板块 = 人类.includes(身份类型(行)) && 原?.子板块 === 'person_main' && 原有人物块
      ? 'person_main' : 身份类型(行)
    const 人物表现 = 子板块 === 'person_main' ? 原稿 : ''
    return {
      标题: 行.名, 板块: 'entity', 子板块, 重要度: 原?.重要度 || (子板块 === 'person_main' ? 7 : 5),
      出场: 'ondemand', 别名: 行.别名.map(x => x.名), 关键词: [],
      摘要: (行.类 === '玩家' ? '玩家身份：' : '') + 行.原句.slice(0, 100),
      正文: [正文(行), 人物表现].filter(Boolean).join('\n\n'),
      ...(子板块 === 'creature' ? { 原文依据: 行.原句 } : {}),
      内容类型: 'plain_text', EJS角色: 'standard', 为什么: ''
    }
  })
  const 计 = { entity: 0, event: 0, concept: 0 }
  const 前缀 = { entity: 'I', event: 'E', concept: 'C' }
  return { ...草稿, 条目: [...添, ...留].map(x => 前缀[x.板块] ?
    { ...x, 临时号: 前缀[x.板块] + ++计[x.板块] } : x) }
}

export async function 对账大世界作者实体({ 清册, 当前, 请求, 已绑定 = [] }) {
  if (!清册) return null
  const 工程 = await 请求('/api/state')
  if (工程.project !== 当前.project || 工程.vault !== 当前.vault || !Array.isArray(工程.entries))
    throw Error('原文实体核对时项目身份或设定库变更')
  const 条目 = 工程.entries.filter(x => x?.board === 'entity')
  const 正式 = [], 待作者确认 = []
  const 绑定 = new Map(已绑定.map(x => [x.名, x.词条ID]))
  for (const 提取 of 清册.实体) {
    const 原ID = 提取.类 === '人物' ? 绑定.get(提取.名) : null
    const 匹配 = 原ID ? 条目.filter(x => x.id === 原ID && 正式人物(x)) :
      条目.filter(x => 对号({ 板块: x.board, 子板块: x.sub, 标题: x.title }, 提取))
    if (原ID && !匹配.length || 匹配.length > 1 || 匹配.some(x => x.enabled === false || x.visibility === 'restricted')) {
      待作者确认.push({ 名: 提取.名, 说明: '同名实体需要确认归属或参与状态；保留已有条目' })
      continue
    }
    const [原] = 匹配
    const 词条 = 原 || (await 请求('/api/create', {
      project: 当前.project, vault: 当前.vault, stableKey: 'one-click-source-entity/' + 实体键(提取).replace('\0', '/'),
      board: 'entity', sub: 身份类型(提取), title: 提取.名, body: 正文(提取),
      digest: 提取.原句.slice(0, 100), aliases: 提取.别名.map(x => x.名), flags: ['ondemand']
    }))?.entry
    if (!词条?.id || !原ID && 词条.title !== 提取.名 && !提取.别名.some(x => x.名 === 词条.title)) throw Error('原文实体正式登记回执不符：' + 提取.名)
    正式.push({
      名: 提取.名, 词条名: 词条.title, 词条ID: 词条.id, 类: 提取.类, 性别: 提取.性别们.length === 1 ? 提取.性别们[0] : null,
      组织: 提取.绑定势力, 组织联系: 列(提取.组织联系), 别名: 提取.别名, 原句: 提取.原句, 战斗: 提取.战斗
    })
    for (const 说明 of 提取.待确认) 待作者确认.push({ 名: 提取.名, 说明 })
  }
  const 读回 = await 请求('/api/state')
  if (读回.project !== 当前.project || 读回.vault !== 当前.vault ||
      !正式.every(记录 => 列(读回.entries).some(x => x.id === 记录.词条ID && x.title === 记录.词条名)))
    throw Error('原文实体完成后未读到全部已保存的原生词条')
  const 组织ID = new Map(正式.filter(x => x.类 === '势力').map(x => [x.名, x.词条ID]))
  for (const 人 of 正式) {
    for (const x of 人.组织.filter(x => !组织ID.has(x.名)))
      待作者确认.push({ 名: 人.名, 说明: '所属「' + x.名 + '」缺唯一公开正式组织词条' })
    人.组织 = 人.组织.filter(x => 组织ID.has(x.名)).map(x => ({ ...x, 词条ID: 组织ID.get(x.名) }))
    人.组织联系 = 人.组织联系.filter(x => 组织ID.has(x.名)).map(x => ({ ...x, 词条ID: 组织ID.get(x.名) }))
  }
  return { 批数: 清册.批数, 正式, 待作者确认, 拒绝: 清册.拒绝 }
}

export function 规范人物覆盖(输入) {
  if (输入 === undefined) return undefined
  const 无效 = '请填写至少人数、男女下限或已确认的实名名单'
  if (!输入 || Object.getPrototypeOf(输入) !== Object.prototype ||
      ![undefined, true, false].includes(输入.按原文补齐)) throw Error(无效)
  const 下限 = {}
  for (const 键 of ['至少', '男至少', '女至少']) {
    const 值 = 输入[键] ?? 0
    if (!Number.isSafeInteger(值) || 值 < 0) throw Error('人物覆盖下限须为非负整数')
    下限[键] = 值
  }
  if (输入.名单 !== undefined && (!Array.isArray(输入.名单) || 输入.名单.length > 600)) throw Error('请提交有效的实名名单（最多600人）')
  const 已见 = new Set()
  const 名单 = 列(输入.名单).map(行 => {
    const 名 = 文(行?.名), 性别 = 行?.性别 ?? ''
    if (!名称.test(名) || /[,，:：\u0000-\u001f\u007f]/u.test(名) || 通用人称.test(名) || 已见.has(名) || !['', '男', '女'].includes(性别)) {
      throw Error('实名须唯一。每行填写姓名，或填「姓名，男」／「姓名，女」')
    }
    已见.add(名)
    return { 名, 性别 }
  })
  if (!名单.length && !Object.values(下限).some(Boolean)) throw Error(无效)
  return { ...下限, 名单, 按原文补齐: 输入.按原文补齐 === true }
}

const 通用人称 = /^(?:你|玩家|主角|他们|她们|师父|弟子|女修|男修|掌柜|路人|商贩|守卫|村民|船工|NPC)\d*$/iu

const 人物明细标题 = /^(?:#{1,6}[ \t]*)?(?:[零一二两三四五六七八九十百千\d]+[ \t]*名[ \t]*(?:独立|实名)[ \t]*(?:NPC|人物|角色)|(?:(?:作者)?(?:已确认|确认)(?:的)?[ \t]*)?(?:独立)?(?:NPC|人物|角色)(?:实名)?(?:名单|名册|明细|清单|表))(?=[、：:，,。 \t]|$)/iu
const 人物明细行 = /^(?:[-*][ \t]+)?(?:([A-Z]\d{1,6})(?:[.．、)])?[ \t]+)?([\p{L}·]{2,40})(?:（([男女])）|\(([男女])\))(?=[ \t]*(?:[｜|]|$))/iu

// 名册是作者原文中的显式登记，普通叙述仍使用既有候补。表头核验身份与性别，同行其余分隔段作有出处的原文明细保留。
export function 提取作者人物明细(原文) {
  const 分批 = []
  let 本批 = null
  for (const 原行 of String(原文 || '').split(/\r?\n/u)) {
    const 行 = 文(原行)
    if (人物明细标题.test(行)) {
      本批 = { 标题: 行, 行们: [] }
      分批.push(本批)
      continue
    }
    if (!本批) continue
    if (!行 && !本批.行们.length) continue
    const 命中 = 行.match(人物明细行)
    if (!命中) { 本批 = null; continue }
    const [原句, 编号, 名, 全角, 半角] = 命中
    if (通用人称.test(名)) continue
    const 尾 = 行.slice(原句.length).trim()
    const 明细段 = 尾 ? 尾.split(/[｜|]/u).map(文).filter(Boolean) : []
    本批.行们.push({
      类: '人物', 名, 原句, 性别: 全角 || 半角, 性别依据: 原句, 编号, 作者明细: true,
      ...(明细段.length ? { 明细原行: 行, 明细段 } : {})
    })
  }
  const 冲突名 = new Set()
  for (const 批 of 分批) {
    const 同号 = new Map()
    for (const { 名, 编号 } of 批.行们) {
      if (编号) 同号.set(编号, new Set([...(同号.get(编号) || []), 名]))
    }
    for (const 名们 of 同号.values()) if (名们.size > 1) for (const 名 of 名们) 冲突名.add(名)
  }
  const 行们 = 分批.flatMap(x => x.行们)
  const 编号实名 = new Map()
  for (const { 名, 编号 } of 行们) {
    if (编号) 编号实名.set(名, new Set([...(编号实名.get(名) || []), 编号]))
  }
  for (const [名, 号] of 编号实名) if (号.size > 1) 冲突名.add(名)
  const 实体 = 行们.filter(x => !冲突名.has(x.名))
  const 核对 = 分批.filter(x => x.行们.length).map((批, i) =>
    '原文明细第 ' + (i + 1) + ' 批，接纳 ' + 批.行们.filter(x => !冲突名.has(x.名)).length + ' 条人物证据')
  for (const 名 of 冲突名) 核对.push('原文明细中的「' + 名 + '」与名册编号的对应不唯一，请核对身份')
  return { 实体, 核对 }
}

function 核对原文明细(原文, 名, 行) {
  const 源 = String(原文 || '')
  const 原行 = 文(行?.明细原行)
  const 段们 = 列(行?.明细段).map(文).filter(Boolean)
  if (!原行 || !段们.length || !原行.includes(名) || !源.includes(原行)) return null
  const 出 = []
  for (const 段 of 段们) {
    if (原行.includes(段) && !出.includes(段)) 出.push(段)
  }
  return 出.length ? { 明细原行: 原行, 明细段: 出 } : null
}

function 缺原文明细段(正文, 明细段) {
  const 文稿 = String(正文 || '')
  return 列(明细段).filter(段 => 段 && !文稿.includes(段))
}

function 合并人物覆盖正文(原正文, 性别前缀, 缺段们) {
  let 主体 = String(原正文 || '')
  if (性别前缀) 主体 = 性别前缀 + 主体
  const 净段 = 列(缺段们).filter(段 => 段 && !主体.includes(段))
  if (!净段.length) return 主体
  const 已有块 = /(?:^|\n)原文明细：\s*(?:\n|$)/u.test(主体)
  const 行们 = 净段.map(段 => '- ' + 段).join('\n')
  if (已有块) return 主体.replace(/\s+$/u, '') + '\n' + 行们
  const 去尾 = 主体.replace(/\s+$/u, '')
  return (去尾 ? 去尾 + '\n\n' : '') + '原文明细：\n' + 行们
}

export function 汇合人物覆盖原文(原文, ...批次) {
  const 合 = new Map()
  for (const 行 of 批次.flatMap(列)) {
    const 名 = 文(行?.名), 原句 = 取根据(原文, 行 || {}, 名, '原句')
    if (!名称.test(名) || 通用人称.test(名) || !原句 || !类型.has(行.类)) continue
    const 键 = 实体键(行)
    const 人 = 合.get(键) || { 名, 原句, 类: 行.类, 别名: [], 性别们: [] }
    if (行.类 === '玩家') 人.类 = '玩家'
    if (行.作者明细 === true && 行.类 === '人物') 人.作者明细 = true
    const 验细 = 核对原文明细(原文, 名, 行)
    if (验细) {
      if (!人.明细原行) 人.明细原行 = 验细.明细原行
      人.明细段 = 列(人.明细段)
      for (const 段 of 验细.明细段) if (!人.明细段.includes(段)) 人.明细段.push(段)
    }
    for (const 别 of 列(行.别名)) {
      if (取根据(原文, 别, 名, '原句', 别.名) && !人.别名.some(x => x.名 === 别.名)) 人.别名.push(别)
    }
    for (const 据 of 行.性别们 || (行.性别 ? [typeof 行.性别 === 'object' ? 行.性别 : { 值: 行.性别, 原句: 行.性别依据 }] : [])) {
      if (/^[男女]$/u.test(据.值) && 取根据(原文, 据, 名, '原句', 据.值) &&
          !据.原句.includes(据.值 === '男' ? '女' : '男') && !人.性别们.some(x => x.值 === 据.值)) 人.性别们.push(据)
    }
    合.set(键, 人)
  }
  return [...合.values()]
}

const 人称 = 人 => [人.名, ...列(人.别名).map(x => x.名)]
const 正式人物 = 条 => 条?.board === 'entity' && 人类.includes(条.sub)
const 已声明玩家 = 条 => /^(?:[-*]\s*)?玩家(?:扮演|身份)\s*[:：]/mu.test(文(条?.body))
const 公开人物 = 条 => 正式人物(条) && 条.visibility !== 'restricted' && 条.enabled !== false &&
  条.status !== 'disabled' && !已声明玩家(条)

let 人物词条规范
function 取正式性别(条) {
  if (!人物词条规范) {
    const 沙箱 = { window: {} }
    runInNewContext(readFileSync(new URL('./prototype/人物词条规范.js', import.meta.url), 'utf8'), 沙箱)
    人物词条规范 = 沙箱.window.人物词条规范
  }
  const 正文 = 文(条?.body)
  const 结构值 = 人物词条规范.解析人物词条(正文).性别
  const 旧值 = [...正文.matchAll(/^(?:[-*]\s*)?性别[ \t]*[:：][ \t]*([^\r\n。；;]+)/gmu)].map(x => x[1].trim())
  const 声明 = [...(结构值 ? [结构值] : []), ...旧值]
  const 值 = [...new Set(声明.map(x => ({ 他: '男', 她: '女' }[人物词条规范.代词(x)])))]
  return { 值: 值.length === 1 ? 值[0] : undefined, 已写: 声明.length > 0, 冲突: 值.length > 1 }
}

function 覆盖候选(设置, 原文依据, 正式匹配) {
  const 非人物 = new Set(原文依据.filter(x => x.类 !== '人物').flatMap(人称))
  const 人物 = 原文依据.filter(x => x.类 === '人物' && !非人物.has(x.名))
  const 别名归属 = new Map()
  for (const 人 of 人物) for (const 别 of 人.别名) {
    if (!非人物.has(别.名)) 别名归属.set(别.名, 列(别名归属.get(别.名)).concat(人.名))
  }
  const 独有的别名 = 人 => 人.别名.filter(x => 别名归属.get(x.名)?.length === 1)
  const 候选 = 人物.filter(x => !别名归属.has(x.名)).map(人 => ({
    ...人, 别名: 独有的别名(人), 作者名单: []
  }))
  for (const 授 of 设置.名单) {
    if (非人物.has(授.名)) continue
    let 人 = 候选.find(x => 人称(x).includes(授.名))
    if (!人) {
      const 条们 = 正式匹配({ 名: 授.名 })
      if (条们.length === 1) {
        const 同ID = 候选.filter(x => 正式匹配(x).some(条 => 条.id === 条们[0].id))
        if (同ID.length === 1) 人 = 同ID[0]
      }
    }
    if (!人 && 别名归属.has(授.名)) continue
    人 ||= { 名: 授.名, 别名: [], 性别们: [], 作者名单: [] }
    if (!人.作者名单.length && !人.原句) 候选.push(人)
    人.作者名单.push(授)
  }
  return 候选
}

function 预期性别(人) {
  const 确认 = [...new Set(人.作者名单.map(x => x.性别).filter(Boolean))]
  const 原文 = 人.性别们.map(x => x.值)
  const 依据 = 确认.length ? 确认 : 原文
  const 冲突 = new Set([...确认, ...原文]).size > 1
  return { 值: !冲突 && 依据.length === 1 ? 依据[0] : undefined, 冲突,
    来源: 确认.length ? '作者实名确认' : '原句' }
}

export function 核对人物覆盖({ 设置, 原文依据 = [], 已绑定 = [], 词条 }) {
  const 正式 = [], 待核对 = [], 待补 = []
  const 人物 = 列(词条).filter(正式人物)
  const 非人物名 = new Set(列(词条).filter(x => x?.board === 'entity' &&
    (['creature', 'org'].includes(x.sub) || 已声明玩家(x))).map(x => x.title))
  const 绑定 = new Map(已绑定.map(x => [x.名, x.词条ID]))
  const 正式匹配 = 人 => {
    const id = 人称(人).map(名 => 绑定.get(名)).find(Boolean)
    if (id) return 人物.filter(x => x.id === id)
    return 人物.filter(x => [x.title, ...列(x.aliases)].some(称 => 人称(人).includes(称)))
  }
  const 候选 = 覆盖候选(设置, 原文依据, 正式匹配)
  const 待查 = 候选.map(人 => ({ 人, 条们: 正式匹配(人) }))
  const 名单结果 = new Map()
  for (const { 人, 条们 } of 待查) {
    const [条] = 条们
    const 性别 = 预期性别(人)
    let 说明, 已登记
    if (人称(人).some(名 => 非人物名.has(名))) {
      说明 = '正式工程中与玩家、势力或生物身份重合，需作者核对'
    } else if (!条) {
      const 原ID = 人称(人).map(名 => 绑定.get(名)).find(Boolean)
      说明 = 原ID ? '原绑定词条失效，请在作者工程核对 ' + 原ID : 性别.冲突 ? '原文和作者确认的性别冲突' : '缺实际人物词条'
      if (!原ID && !性别.冲突 && (设置.按原文补齐 || 人.作者名单.length)) 待补.push({ 人, 性别 })
    } else if (条们.length !== 1 || !条.id || 列(词条).filter(x => x?.id === 条.id).length !== 1 || !公开人物(条) ||
        待查.some(另 => 另.人 !== 人 && 另.条们.some(x => x.id === 条.id))) {
      说明 = '正式人物身份不唯一、停用、受限或属于玩家'
    } else {
      const 已写 = 取正式性别(条)
      const 总明细 = 列(人.明细段)
      const 缺明细 = 缺原文明细段(条.body, 总明细)
      const 需补性别 = !已写.已写 && !!性别.值 && (设置.按原文补齐 || 人.作者名单.some(x => x.性别))
      const 需补明细 = 缺明细.length > 0 && (设置.按原文补齐 || 人.作者名单.length > 0)
      if (性别.冲突 || 已写.冲突 || 已写.已写 && 性别.值 && 已写.值 !== 性别.值) 说明 = '性别依据冲突，需作者核对'
      else if (!性别.值 || !已写.值) {
        说明 = '缺已登记且可核证的性别'
        if (需补性别 || 需补明细) 待补.push({ 人, 性别, 条, 缺性别: 需补性别, 缺明细 })
      } else if (需补明细) {
        待补.push({ 人, 性别, 条, 缺性别: false, 缺明细 })
      }
      已登记 = { 名: 人.名, 词条名: 条.title, 词条ID: 条.id, 身份来源: 人.原句 ? '原句' : '作者实名确认',
        ...(说明 ? {} : { 性别: 性别.值, 性别来源: 性别.来源 }),
        ...(总明细.length ? { 原文明细段数: 总明细.length, 已存原文明细段数: 总明细.length - 缺明细.length } : {}) }
      正式.push(已登记)
      if (!说明 && 缺明细.length) 待核对.push({ 名: 人.名, 说明: '原文人物明细有 ' + 缺明细.length + ' 项待写入词条正文' })
    }
    if (说明) 待核对.push({ 名: 人.名, 说明 })
    for (const [i, 授] of 人.作者名单.entries()) 名单结果.set(授.名, i === 0 ? { 已登记, 说明 } :
      { 说明: '和「' + 人.作者名单[0].名 + '」属于同一人物，请确认名单' })
  }
  const 实际 = { 人数: 正式.length, 男: 正式.filter(x => x.性别 === '男').length, 女: 正式.filter(x => x.性别 === '女').length }
  实际.性别待核 = 实际.人数 - 实际.男 - 实际.女
  const 差额 = { 人数: Math.max(0, 设置.至少 - 实际.人数), 男: Math.max(0, 设置.男至少 - 实际.男), 女: Math.max(0, 设置.女至少 - 实际.女) }
  const 缺项 = Object.entries(差额).filter(([, 缺]) => 缺).map(([项, 缺]) => 项 + '还缺 ' + 缺 + '（实计 ' + 实际[项] + '）')
  for (const 授 of 设置.名单) {
    const 行 = 名单结果.get(授.名)
    if (!行?.已登记 || 授.性别 && 行.已登记.性别 !== 授.性别) {
      缺项.push(授.名 + '：' + (行?.说明 || '原文身份有歧义或不属于人物名单，需作者核对'))
    }
  }
  const 明细实名 = new Set(原文依据.filter(x => x.作者明细 === true).map(x => x.名))
  const 已登记明细 = 正式.filter(x => 明细实名.has(x.名))
  const 已登名 = new Set(已登记明细.map(x => x.名))
  const 含明细实名 = new Set(原文依据.filter(x => x.作者明细 === true && 列(x.明细段).length).map(x => x.名))
  const 已存明细 = 已登记明细.filter(x => 含明细实名.has(x.名) && x.已存原文明细段数 === x.原文明细段数)
  const 待补文字明细 = [...含明细实名].filter(名 => !已存明细.some(x => x.名 === 名))
  const 原文明细 = 明细实名.size ? {
    原文实名: 明细实名.size, 已登记: 已登记明细.length,
    男: 已登记明细.filter(x => x.性别 === '男').length, 女: 已登记明细.filter(x => x.性别 === '女').length,
    缺失实名: [...明细实名].filter(名 => !已登名.has(名)),
    ...(含明细实名.size ? {
      原文含明细: 含明细实名.size,
      已存文字明细: 已存明细.length,
      待补文字明细,
      程序绑定说明: '已保存文字明细仅保留原文出处的作者人物设定，不自动代造独立人物战斗档、招式/功法/天赋绑定、三档好感变量或导图在场节点；仍缺的程序绑定请分别核对。'
    } : {})
  } : undefined
  return { 报告: { 完成: 缺项.length === 0, 实际, 差额, 缺项, 正式, 待核对, ...(原文明细 ? { 原文明细 } : {}) }, 待补 }
}

export async function 补齐人物覆盖登记({ 设置, 原文依据, 已绑定, 当前, 请求, 信号 }) {
  const 读 = async () => {
    const 工程 = await 请求('/api/state')
    if (工程.project !== 当前.project || 工程.vault !== 当前.vault || !Array.isArray(工程.entries))
      throw Error('人物覆盖核对时工程或设定库已变化')
    return 工程.entries
  }
  const { 待补 } = 核对人物覆盖({ 设置, 原文依据, 已绑定, 词条: await 读() })
  const 写入待确认 = []
  for (const { 人, 性别, 条, 缺性别, 缺明细 } of 待补) {
    if (信号?.aborted) break
    const 补性别 = (条 ? 缺性别 !== false : true) && !!性别.值
    const 证词 = 补性别 ? '性别：' + 性别.值 + '。\n' : ''
    try {
      if (条) {
        if (!条.short || 条.locked || (条.content?.mode && 条.content.mode !== 'plain_text')) throw Error('请在原条目核对已锁定或高级正文')
        const 基准 = { body: 条.body, title: 条.title, board: 条.board, sub: 条.sub, content: 条.content,
          enabled: 条.enabled, visibility: 条.visibility, locked: 条.locked, status: 条.status, aliases: 条.aliases }
        const 新正文 = 合并人物覆盖正文(条.body, 证词, 缺明细)
        if (新正文 !== 条.body) {
          await 请求('/api/update', { project: 当前.project, vault: 当前.vault, short: 条.short, entryId: 条.id,
            basePatch: 基准, patch: { ...基准, body: 新正文 } })
        }
      } else {
        const 根正文 = 证词 + (人.原句 ? '原文：' + 人.原句 : '人物身份由作者在本任务确认。')
        await 请求('/api/create', { project: 当前.project, vault: 当前.vault, stableKey: 'one-click-source-entity/人物/' + 人.名,
          board: 'entity', sub: 'person_minor', title: 人.名, flags: ['ondemand'], aliases: 人.别名.map(x => x.名),
          body: 合并人物覆盖正文(根正文, '', 列(人.明细段)) })
      }
    } catch (error) { 写入待确认.push({ 名: 人.名, 说明: error.message }) }
  }
  const { 报告 } = 核对人物覆盖({ 设置, 原文依据, 已绑定, 词条: await 读() })
  return { ...报告, 写入待确认 }
}

export async function 仅补人物覆盖原文({ 原文, 配置, 读当前, 读阶段, 使用阶段, 生成, 信号, 进度, 落段 }) {
  const 源段 = 大世界实体分段(原文, 配置, true)
  const 待查 = 源段.filter(组 => !读阶段('人物覆盖候补:' + 组.编号))
  let 已查 = 源段.length - 待查.length
  const 结束 = (状态, 说明) => ({ 状态, 说明, 总段: 源段.length, 已查 })
  const 查性别 = 报告 => 报告.差额.男 || 报告.差额.女 ? 报告.正式.filter(x => !x.性别).map(x => x.名) : []
  进度({ 总段: 源段.length, 已查, 本次批: 0 })
  for (let 批 = 1; 待查.length; 批++) {
    const 待性别 = 查性别(读当前().报告)
    const 性别命中 = 组 => 待性别.filter(名 => 组.原文.includes(名)).length
    待查.sort((a, b) => 性别命中(b) - 性别命中(a) || a.编号 - b.编号)
    const 本批 = 待查.splice(0, 2)
    for (const 组 of 本批) {
      if (信号?.aborted) return 结束('已暂停', '作者已暂停，保留已经核过的分段')
      const { 报告, 原文依据 } = 读当前()
      if (报告.完成) return 结束('达标', '当前正式人物登记已达到确认目标')
      if (!Object.values(报告.差额).some(Boolean)) return 结束('待作者核对', '剩余为实名确认项，请核对对应人物')
      const 本段性别 = 查性别(报告).filter(名 => 组.原文.includes(名))
      const 已知姓名 = 原文依据.flatMap(人称).filter(名 => 组.原文.includes(名) && !本段性别.includes(名))
      const 阶段 = '人物覆盖候补:' + 组.编号
      const 开始 = Date.now()
      进度({ 当前段: 组.编号, 本次批: 批 })
      try {
        const 回件 = await 使用阶段(阶段, { 版本: 1, 组, 待性别: 本段性别, 已知姓名 }, async () => {
          const 结果 = 校验原文实体批(await 生成({ 上下文: { ...组, 待性别: 本段性别, 本段已有的名字: 已知姓名 }, 信号,
            提示: 查实体要求 + '\n' +
              '本轮只查当前段遗漏的实名和「待性别」中确有依据的性别。已有姓名无须重复，不增加组织或战斗字段；如本段出现尚未识别的玩家身份或生物，只标类型以防误计。不要按目标人数编造名字或性别。' }), 组)
          return { 实体: 结果.实体.filter(x => x.类 !== '势力' && !已知姓名.includes(x.名)), 拒绝: 结果.拒绝 }
        })
        已查++
        await 落段(回件.实体, { 源段: 组.编号, 批, 用时毫秒: Date.now() - 开始, 状态: '完成',
          人物证据: 回件.实体.filter(x => x.类 === '人物').length, 拒绝: 回件.拒绝.length }, 已查)
      } catch (error) {
        const 状态 = 信号?.aborted ? '已暂停' : '待重试'
        const 说明 = 信号?.aborted ? '作者已暂停，保留已经核过的分段' : '第 ' + 组.编号 + ' 段未完成：' + error.message
        进度({}, { 源段: 组.编号, 批, 用时毫秒: Date.now() - 开始, 状态, 说明 })
        return 结束(状态, 说明)
      }
    }
  }
  if (信号?.aborted) return 结束('已暂停', '作者已暂停，保留已经核过的分段')
  return 读当前().报告.完成 ? 结束('达标', '当前正式人物登记已达到确认目标')
    : 结束('原文已查完', '已查完本次授权原文，剩余缺口等待作者提供证据或确认实名')
}
