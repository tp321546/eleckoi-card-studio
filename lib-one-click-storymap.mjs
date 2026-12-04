import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { isDeepStrictEqual } from 'node:util'
import { 剧情关系提示, 无人编排剧情关系 } from './剧情关系.mjs'

const 列 = x => Array.isArray(x) ? x : []
const 是角色条目 = e => e.board === 'entity' && /^person(?:_|$)/.test(e.sub || '')

function 确认归属(当前, 读到) {
  if (!当前?.project || !当前.vault || 当前.project !== 读到?.project || 当前.vault !== 读到?.vault) {
    throw new Error('剧情关系读取时工作室工程已切换')
  }
}

async function 读取工作室({ 当前, 请求 }) {
  const 前 = await 请求('/api/state')
  确认归属(当前, 前)
  const [导图, 卡, 变量] = await Promise.all([
    请求('/api/storymap'), 请求('/api/card'), 请求('/api/variables')
  ])
  确认归属(当前, 卡)
  const 后 = await 请求('/api/state')
  确认归属(当前, 后)
  if (导图?.坏了 || (导图?.有没有 && (!Array.isArray(导图.图?.节点) || !Array.isArray(导图.图?.连线) || !导图.图保存标识))) {
    throw new Error('无法读取可保存的作者导图')
  }
  return {
    图: 导图.图 || null,
    图保存标识: 导图.图保存标识,
    卡: 卡.card,
    卡修订: 卡.revision,
    条目们: 列(后.entries).filter(e => e.board === 'event' || 是角色条目(e)),
    变量设置: 变量.vars
  }
}

async function 工作室解析器(根) {
  const window = {}
  const 源 = await readFile(join(根, 'prototype', '事件正文规范.js'), 'utf8')
  runInNewContext(源, { window }, { filename: '事件正文规范.js' })
  const 规范 = window.事件正文规范
  if (typeof 规范?.解析 !== 'function' || typeof 规范.起因分项 !== 'function') throw new Error('当前工作室缺少事件正文规范')
  return 正文 => {
    const 三段 = 规范.解析(正文)
    return { ...三段, ...规范.起因分项(三段.起因) }
  }
}

async function 解析实际战斗(根, 卡) {
  const { 解析卡包 } = await import(pathToFileURL(join(根, 'tools', '出总页.mjs')).href)
  const 已解析 = 解析卡包(卡)
  if (!已解析) return null
  // 只给实际跑战斗模块六槽的通用包建立固定槽位证据。修仙等专属结果另审核。
  if (已解析.id !== 'generic') return { 模式: 已解析.id, 来源: 已解析.来源, 档: [] }
  const 源 = await readFile(join(根, 'prototype', '战斗模块.js'), 'utf8')
  const 表 = 源.split('\n').find(行 => 行.trimStart().startsWith('var 默认结果档 = '))
  const 默认 = [...(表 || '').matchAll(/'([^']+)'/g)].map(x => x[1])
  if (默认.length !== 6) throw new Error('当前战斗引擎的六档定义不可读')
  const 定制 = 列(已解析.包?.引擎?.结果档).map(v => String(v ?? '').trim()).slice(0, 6)
  const 档 = 定制.every(Boolean) ? [...定制, ...默认.slice(定制.length)] : 默认
  return { 模式: 已解析.id, 来源: 已解析.来源, 档 }
}

function 节点战斗证据(图, 配置, 变量字典) {
  if (图.普通剧情桥?.启用 !== true || 配置?.档.length !== 6 || new Set(配置.档).size !== 6) return []
  return 图.节点.flatMap(节点 => {
    const 战斗 = 节点.战斗
    const 结果变量 = 战斗?.启用 === true ? 战斗.结果变量 || '战斗_结果' : '战斗_结果'
    if (变量字典.get(结果变量)?.type !== 'string') return []
    const 边 = 图.连线.filter(l => l.从 === 节点.id)
    const 已用 = 边.some(l => 列(l.条件们).some(c => c.变量 === 结果变量))
    if (!已用 || (战斗 && 战斗.启用 !== true)) return []
    return [{ 节点ID: 节点.id, 结果变量, 口径: '战斗模块六槽', 结果档: 配置.档 }]
  })
}

function 能循环返回(图, 起, 止) {
  const 待查 = [起], 查过 = new Set()
  while (待查.length) {
    const id = 待查.pop()
    if (id === 止) return true
    if (查过.has(id)) continue
    查过.add(id)
    for (const l of 图.连线) if (l.从 === id) 待查.push(l.到)
  }
  return false
}

function 已有结果旗标证据(图, 变量字典, 战斗证据) {
  if (图.普通剧情桥?.启用 !== true) return []
  const 出 = []
  for (const [名, v] of 变量字典) {
    if (v.type !== 'boolean' || v.objectId || v.defaultValue !== false || 列(v.writers).length ||
        图.节点.some(n => n.战斗?.关闭变量 === 名)) continue
    const 写方 = 图.连线.filter(l => l.布尔赋值?.变量ID === v.id || l.布尔赋值?.路径?.[0] === 名)
    if (写方.length !== 1 || 写方[0].布尔赋值.值 !== true) continue
    const l = 写方[0], 路径 = l.布尔赋值.路径
    if (路径 && (路径.length !== 1 || 路径[0] !== 名)) continue
    const 证据 = 战斗证据.find(e => e.节点ID === l.从)
    if (!证据 || 能循环返回(图, l.到, l.从)) continue
    const 胜档 = 证据.结果变量 === '战斗_结果' ? 证据.结果档.slice(0, 3) : ['胜']
    const 门 = 列(l.条件们)
    if (!门.length || l.ejs || l.ejs手写 || !门.every(c => c.变量 === 证据.结果变量 && c.比较 === '=' && 胜档.includes(c.值))) continue
    if (证据.结果变量 !== '战斗_结果') {
      const 映射 = 图.节点.find(n => n.id === l.从)?.战斗?.结果映射
      if (!证据.结果档.every((档,i) => 映射?.[档] === (i < 3 ? '胜' : i === 4 ? '退' : '败'))) continue
    }
    出.push({ 事件ID: l.从, 结果旗标: 名, 逐次核验: true })
  }
  return 出
}

async function 组装输入(工作室根, 快照) {
  const { 图, 卡, 条目们, 变量设置 } = 快照
  const 解析事件正文 = await 工作室解析器(工作室根)
  const 已启用 = 列(变量设置?.variables).filter(v => v.enabled !== false)
  const 变量字典 = new Map(已启用.filter(v => 已启用.filter(x => x.title === v.title).length === 1).map(v => [v.title, v]))
  let 战斗 = null, 战斗说明 = ''
  try { 战斗 = await 解析实际战斗(工作室根, 卡) }
  catch (error) { 战斗说明 = error.message }
  const 战斗证据 = 节点战斗证据(图, 战斗, 变量字典)
  const 结果旗标证据 = 已有结果旗标证据(图, 变量字典, 战斗证据)
  const 角色 = [...new Set([...Object.keys(卡?.角色 || {}),
    ...条目们.filter(是角色条目).map(e => e.title), ...图.节点.flatMap(n => 列(n.人物)).filter(x => typeof x === 'string')])]
  const 事件 = 条目们.filter(e => e.board === 'event')
  return {
    输入: { 图, 条目们: 事件, 变量设置, 解析事件正文, 战斗证据, 结果旗标证据 },
    上下文: {
      工程玩法: 图.模式,
      角色,
      节点: 图.节点.map(({ id, 标题, 类型, 匹配词条, 关联词条, 人物, 进行时 }) => (
        { id, 标题, 类型, 匹配词条, 关联词条, 人物, 进行时, 事件编号: 图.事件信号编号表?.[id] }
      )),
      现有连线: 图.连线.map(({ id, 从, 到, 选项, 条件们, 事件ID, 状态, 门, 与门组 }) => (
        { id, 从, 到, 选项, 条件们, 事件ID, 状态, 门, 与门组 }
      )),
      事件: 事件.map(e => ({ id: e.id, short: e.short, 标题: e.title, ...解析事件正文(e.body) })),
      变量: [...变量字典.values()].map(({ title, type, description }) => ({ 名: title, 类型: type, 说明: description })),
      战斗, 战斗证据, 结果旗标证据
    },
    战斗说明
  }
}

export async function 工作室剧情关系({ 工作室根, 当前, 请求, 生成关系草稿 }) {
  const 起初 = await 读取工作室({ 当前, 请求 })
  if (!起初.图) return { 完成: true, 采纳: [], 重整: [], 可编辑说明: [
    { 处理: '保留独立按需', 说明: '工作室尚无作者导图，已保留事件词条的独立按需用法' }
  ], 保存: false }
  const 起输入 = await 组装输入(工作室根, 起初)
  const 模型草稿 = await 生成关系草稿({ 提示: 剧情关系提示, 上下文: 起输入.上下文 })
  const 提交前 = await 读取工作室({ 当前, 请求 })
  if (起初.图保存标识 !== 提交前.图保存标识 || 起初.卡修订 !== 提交前.卡修订 ||
      !isDeepStrictEqual(起初.条目们, 提交前.条目们) || !isDeepStrictEqual(起初.变量设置, 提交前.变量设置)) {
    throw new Error('生成期间剧情原稿、角色卡或变量已改变，请重新生成关系')
  }
  const { 图, 采纳, 重整, 可编辑说明 } = 无人编排剧情关系({ ...起输入.输入, 模型草稿 })
  if (起输入.战斗说明) 可编辑说明.push({ 处理: '保留现有战果分支', 说明: 起输入.战斗说明 })
  let 保存 = false
  if (采纳.length) {
    const 回执 = await 请求('/api/storymap', {
      project: 当前.project, vault: 当前.vault, 图, 期望图保存标识: 提交前.图保存标识,
      核验玩家剧情选择: 图.普通剧情桥?.启用 === true
    })
    确认归属(当前, 回执)
    if (回执.ok !== true || !回执.图保存标识) throw new Error('正式剧情导图未确认保存')
    保存 = 回执.图保存标识
  }
  return { 完成: true, 采纳, 重整, 可编辑说明, 保存 }
}
