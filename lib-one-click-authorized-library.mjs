import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'

const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 键 = x => 文(x).normalize('NFKC').toLocaleLowerCase('zh-CN')
const 摘要 = bytes => createHash('sha256').update(bytes).digest('hex')
const 上限 = 96 * 1024 * 1024
const 前缀说明 = '授权素材库：'
const MIME = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', gif:'image/gif',
  mp3:'audio/mpeg', ogg:'audio/ogg', wav:'audio/wav', m4a:'audio/m4a', flac:'audio/flac', aac:'audio/aac' }

async function 读JSON(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch (e) { if (e.code === 'ENOENT') return null; throw e }
}

function 在目录内(根, 文件) {
  const r = relative(根, 文件)
  return !!r && !isAbsolute(r) && r !== '..' && !r.startsWith('..' + sep)
}

async function 读受限文件(媒体目录, 末路) {
  const 根 = await realpath(媒体目录)
  const 文件 = await realpath(resolve(根, 末路))
  if (!在目录内(根, 文件)) return null
  const s = await stat(文件)
  if (!s.isFile() || s.size <= 0 || s.size > 上限) return null
  const bytes = await readFile(文件)
  return bytes.length === s.size && bytes.length <= 上限 ? bytes : null
}

/* 固定的受信主机配置，不从任务、模型或素材说明读取授权。 */
export async function 读取授权素材配置(工作室根) {
  return await 读JSON(join(工作室根, '授权素材库.json')) || {}
}

export function 选择立绘备选(候选, 偏好 = {}) {
  if (候选.length > 1 && (!候选[0].身份 || 候选.some(x => x.身份 !== 候选[0].身份 || x.表情 !== 候选[0].表情))) {
    return { 身份不明: true }
  }
  const 见文件 = new Set()
  const 选项 = [...候选].sort((a,b) => {
    const 同套 = x => !!键(偏好.套组) && 键(x.套组) === 键(偏好.套组)
    const 同风格 = x => !!键(偏好.画风) && 键(x.画风) === 键(偏好.画风)
    return Number(同套(b)) - Number(同套(a)) || Number(同风格(b)) - Number(同风格(a)) ||
      (a.顺序键 < b.顺序键 ? -1 : a.顺序键 > b.顺序键 ? 1 : 0)
  }).filter(x => {
    if (x.摘要 && 见文件.has(x.摘要)) return false
    if (x.摘要) 见文件.add(x.摘要)
    return true
  })

  return { 选中: 选项[0], 备选: 选项.slice(1) }
}

function 匹配标注(标注, 需求, 节点) {
  if (标注.类别 !== 需求.类别) return false
  if (需求.类别 === '立绘') {
    return !!需求.词条ID && (标注.角色词条ID === 需求.词条ID || (!标注.角色词条ID && 标注.匹配同名新角色 === true && 文(标注.统一角色ID))) &&
      !!键(需求.角色) && 键(标注.角色) === 键(需求.角色) &&
      !!键(标注.表情) && 键(标注.表情) === 键(需求.表情 || '平静')
  }
  const 场景 = 键(节点?.场景 || 需求.场景)
  const 名义 = [需求.名称, 需求.用途, 节点?.标题].map(键).filter(Boolean)
  const 登记 = [标注.名称, 标注.用途, ...列(标注.别名)].map(键).filter(Boolean)
  if (标注.场景 && 键(标注.场景) !== 场景) return false
  if (需求.背景变体ID) return 键(标注.背景变体ID) === 键(需求.背景变体ID) ||
    (!!键(需求.名称) && 登记.includes(键(需求.名称)))
  // CG/BGM 仍需独立用途或标题，避免同场景的不同剧照和音乐串用。
  return 名义.some(x => 登记.includes(x)) || (需求.类别 === '背景' && !!场景 && 键(标注.场景) === 场景)
}

export function 创建授权素材检索({ 配置, 当前, 任务, 范围, 媒体API, 角色API, 请求, 上传令牌 }) {
  const 工程 = 当前.project, 仓 = 当前.vault
  const 库登记 = 列(配置.库).filter(x => x?.启用 === true && 文(x.ID) && isAbsolute(文(x.工程目录)))
  const 信任库 = new Map(库登记.map(x => [x.ID, x]))
  if (库登记.length !== 信任库.size) throw Error('授权素材库登记有重复 ID')
  const 一键新工程 = /^[0-9a-f-]{36}$/i.test(任务?.id || '') && basename(工程) === '一键制卡-' + 任务.id && 仓 === join(工程,'vault')
  const 许可 = 列(配置.授权).filter(x => x?.已核实 === true && x.允许成卡 === true &&
    ((x.工程 === 工程 && x.仓 === 仓) || (一键新工程 && x.用途 === '一键成卡新工程' && 文(x.发起工程) && x.发起工程 === 任务.来源工程)) &&
    [范围,'both'].includes(x.范围) &&
    ['工程媒体','角色素材'].includes(x.分类) && 信任库.has(x.来源库ID) && 文(x.ID) && /^[0-9a-f]{64}$/.test(x.摘要) && 文(x.依据))
  async function 载入(权) {
    const 根 = await realpath(信任库.get(权.来源库ID).工程目录)
    const 来源仓 = join(根, 'vault'), 媒体 = join(根, 'media')
    if (await realpath(工程) === 根) return null
    if (!在目录内(根, await realpath(来源仓)) || !在目录内(根, await realpath(媒体))) return null
    async function 库JSON(文件) {
      try { if (!在目录内(根, await realpath(文件))) return null }
      catch (e) { if (e.code === 'ENOENT') return null; throw e }
      return 读JSON(文件)
    }
    if (权.分类 === '角色素材') {
      const 原 = await 库JSON(join(来源仓,'来源卡.json'))
      for (const 名 of ['native-assets.json','native-videos.json']) {
        try { if (!在目录内(根, await realpath(join(来源仓,'media',名)))) return null }
        catch (e) { if (e.code !== 'ENOENT') throw e }
      }
      const 状态 = 角色API.读取角色素材(来源仓, 媒体, 原?.format === 'eleckoi.character-card' ? 原 : null)
      const 条 = 状态.items.get(权.ID)
      if (!条 || 条.hash !== 权.摘要 || ![范围,'both'].includes(条.scope) || 条.size > 上限) return null
      const MIME值 = 条.mimeType === 'audio/mp4' ? 'audio/m4a' : 条.mimeType
      if (!Object.values(MIME).includes(MIME值)) return null
      return { 名称: 条.name, MIME值, 读字节: async () => {
        if (条.blob || 条.legacy) return 读受限文件(媒体, 条.blob ? join('native-assets',条.blob) : 条.legacy)
        return 角色API.读角色素材字节(状态, 条)
      } }
    }
    const 清单 = await 库JSON(join(来源仓, 'media', 'manifest.json'))
    if (!清单) return null
    const 条 = 媒体API.规范清单(清单).条目.find(x => x.id === 权.ID)
    if (!条 || 条.类型 !== 'file' || 条.哈希 !== 权.摘要 || !媒体API.媒体适合当前卡(条, 范围)) return null
    const 路 = 文(条.文件).replaceAll('\\', '/')
    const 前缀 = ['media/', 'vault/media/'].find(x => 路.startsWith(x))
    const 末路 = 前缀 && 路.slice(前缀.length)
    const mime = MIME[条.扩展]
    if (!末路 || !mime || 媒体API.本地路径错('media/' + 末路)) return null
    const 标注 = { ...条, ...权.标注, 类别: 条.类别, 角色: 条.角色, 表情: 条.表情 }
    const 文件目录 = 前缀 === 'vault/media/' ? join(来源仓, 'media') : 媒体
    if (!在目录内(根, await realpath(文件目录))) return null
    return { 名称: 条.名称, MIME值: mime, 标注, 读字节: () => 读受限文件(文件目录, 末路) }
  }

  async function 查找授权素材({ 需求, 节点, 偏好 }) {
    const 命中 = []
    for (const 权 of 许可) {
      if (权.分类 === '角色素材' && !匹配标注(权.标注 || {},需求,节点)) continue
      let 实际
      try { 实际 = await 载入(权) }
      catch (e) { if (['ENOENT','ENOTDIR','EACCES'].includes(e.code)) continue; throw e }
      if (!实际 || (权.分类 === '工程媒体' && !匹配标注(实际.标注,需求,节点))) continue
      if (!实际.MIME值.startsWith(需求.类别 === 'BGM' ? 'audio/' : 'image/')) continue
      let bytes
      try { bytes = await 实际.读字节() } catch (e) {
        if (['ENOENT','ENOTDIR','EACCES'].includes(e.code)) continue
        throw e
      }
      if (!bytes?.length || bytes.length > 上限 || 摘要(bytes) !== 权.摘要) continue
      const 标注 = 实际.标注 || 权.标注 || {}
      命中.push({ 权, 实际, 摘要: 权.摘要, 顺序键: 权.来源库ID + '/' + 权.ID,
        身份: 标注.统一角色ID || 标注.角色词条ID, 表情: 键(标注.表情 || '平静'),
        套组: 文(标注.套组), 画风: 文(标注.画风) })
    }
    if (!命中.length) return null
    let 选中 = 命中[0], 备选 = []
    if (需求.类别 === '立绘') {
      const 结果 = 选择立绘备选(命中, 偏好)
      if (结果.身份不明) return { 身份不明: true }
      ;({ 选中, 备选 } = 结果)
    } else if (new Set(命中.map(x => x.摘要)).size > 1) return { 歧义: true }
    const { 权, 实际 } = 选中
    const bytes = await 实际.读字节()
    if (!bytes?.length || bytes.length > 上限 || 摘要(bytes) !== 权.摘要) return null
    const r = await 请求('/api/media', {
      scope: { project: 工程, vault: 仓, type: 'one-click-card' }, token: 上传令牌,
      name: 实际.名称, dataUrl: 'data:' + 实际.MIME值 + ';base64,' + bytes.toString('base64')
    })
    if (r?.ok !== true || r.bytes !== bytes.length || !文(r.path).startsWith('media/')) return null
    return {
      文件: r.path, 哈希: 权.摘要, 体积: bytes.length, 名称: 实际.名称,
      来源: { 可用:true, 分类:权.分类, 库ID:权.来源库ID, 素材ID:权.ID, 摘要:权.摘要, 依据:权.依据,
        套组: 选中.套组, 画风: 选中.画风,
        备选: 备选.map(x => ({ 库ID:x.权.来源库ID, 素材ID:x.权.ID, 摘要:x.摘要, 套组:x.套组, 画风:x.画风 })) }
    }
  }

  const 保留来源 = ({ 条目, 来源 }) => {
    if (!文(条目?.说明).startsWith(前缀说明)) {
      if (!来源?.可用 || !来源.摘要) return 来源
      const 角色ID = /^角色素材库 ([a-f0-9-]+)$/i.exec(文(条目?.说明))?.[1]
      const 权 = 列(配置.授权).find(x => !x.来源库ID && x.工程 === 工程 && x.仓 === 仓 &&
        [范围,'both'].includes(x.范围) && x.已核实 === true && x.允许成卡 === true && x.摘要 === 来源.摘要 &&
        ((x.分类 === '工程媒体' && x.ID === 条目.id) || (x.分类 === '角色素材' && x.ID === 角色ID)))
      return 权 ? { ...来源, 套组: 文(权.标注?.套组), 画风: 文(权.标注?.画风) } : 来源
    }
    if (!来源?.可用 || !来源.摘要) return null
    let 保存的
    try { 保存的 = JSON.parse(条目.说明.slice(前缀说明.length)) } catch { return null }
    const 权 = 许可.find(x => x.来源库ID === 保存的.库ID && x.ID === 保存的.素材ID && x.分类 === 保存的.分类 && x.摘要 === 来源.摘要)
    return 权 ? { 可用: true, 分类: 权.分类, 库ID: 权.来源库ID, 素材ID: 权.ID, 摘要: 权.摘要, 依据: 权.依据,
      套组: 文(权.标注?.套组), 画风: 文(权.标注?.画风) } : null
  }
  const 登记来源说明 = 来源 => 前缀说明 + JSON.stringify({ 库ID: 来源.库ID, 素材ID: 来源.素材ID, 分类: 来源.分类, 摘要: 来源.摘要 })
  function 读角色偏好(需求) {
    const 项 = 列(配置.角色偏好).find(x => x?.已核实 === true &&
      ((x.工程 === 工程 && x.仓 === 仓 && x.角色词条ID === 需求.词条ID) ||
       (一键新工程 && x.发起工程 === 任务.来源工程 && 键(x.角色) === 键(需求.角色))))
    return { 套组: 文(项?.套组), 画风: 文(项?.画风) }
  }
  return { 查找授权素材, 保留来源, 登记来源说明, 读角色偏好 }
}
