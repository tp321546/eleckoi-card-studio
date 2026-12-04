import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'

const 固定分类 = [
  { id: 'galgame-general', 名称: '现代校园通用素材', 用途: '现代社会背景的校园题材通用素材' },
  { id: 'galgame-school', 名称: 'Galgame 校园风格素材', 用途: '现代校园的具体场所与风格素材' }
]
const 文 = 值 => typeof 值 === 'string' ? 值.trim() : ''
const 摘要 = 值 => createHash('sha256').update(值).digest('hex')
const 对象 = 值 => !!值 && typeof 值 === 'object' && !Array.isArray(值)
const 素材ID式 = /^(?:builtin:[a-z0-9_-]+|author:[a-f0-9]{64})$/
const 分类ID式 = /^(?:galgame-[a-z0-9-]+|group-[a-f0-9-]{36})$/
/* 固定分类是接口约定的两个默认组；其余内置组取内置分类成员.json 的 id、名称与用途。 */
const 库格式 = 'eleckoi.author-media-library'
function 介质(扩展) {
  if (/^(mp4|webm)$/i.test(扩展)) return '视频'
  if (/^(mp3|ogg|wav|m4a|aac|flac)$/i.test(扩展)) return '音频'
  return '图片'
}

function 读存储(文件) {
  try {
    const 库 = JSON.parse(readFileSync(文件, 'utf8'))
    if (库.格式 !== 库格式 || 库.版本 !== 1 || !Array.isArray(库.素材) || !Array.isArray(库.分类)) {
      throw new Error('作者素材分类库格式无法识别，请先恢复库文件。')
    }
    return 库
  } catch (错误) {
    if (错误.code === 'ENOENT') return { 格式: 库格式, 版本: 1, 素材: [], 分类: [] }
    throw 错误
  }
}

export function 打开作者素材分类(根, 内置素材, 内置分类) {
  const 路径 = join(根, 'library.json')
  const 原 = 读存储(路径)
  const 内置 = new Map(内置素材.map(项 => ['builtin:' + 项.id, 项]))
  const 全部素材 = new Map()
  for (const [id, 项] of 内置) {
    const 扩展 = extname(项.文件).slice(1).toLowerCase()
    全部素材.set(id, { id, 来源: '内置', 扩展, 介质: 介质(扩展), 内置ID: 项.id, 名称: 项.名称, 类别: 项.类别,
      角色: 项.角色, 表情: 项.表情, 预览: '/内置素材/' + encodeURIComponent(项.文件) })
  }
  for (const 项 of 原.素材) {
    if (!项 || !/^author:[a-f0-9]{64}$/.test(项.id) || !/^[a-f0-9]{64}$/.test(项.哈希) ||
        !/^[a-z0-9]+$/.test(项.扩展) || 全部素材.has(项.id)) {
      throw new Error('作者素材库中的素材身份无效，请先恢复库文件。')
    }
    const { 哈希, 扩展, 文件名, ...公开 } = 项
    全部素材.set(项.id, { ...公开, 来源: '作者', 扩展, 介质: 介质(扩展), 预览: '/api/author-media-library?preview=' + encodeURIComponent(项.id) })
  }
  const 登记表 = 内置分类?.版本 === 1 && Array.isArray(内置分类.分类) ? 内置分类.分类 : []
  const 定义 = new Map(固定分类.map(项 => [项.id, { ...项 }]))
  for (const 登记 of 登记表) {
    if (!登记 || !分类ID式.test(登记.id) || !文(登记.名称)) continue
    if (登记.成员 !== undefined && !Array.isArray(登记.成员)) continue
    const 固定 = 定义.get(登记.id)
    定义.set(登记.id, { id: 登记.id, 名称: 固定?.名称 || 文(登记.名称),
      用途: 文(登记.用途) || 固定?.用途 || '', 成员: 登记.成员 || [] })
  }
  const 默认 = new Map([...定义.values()].map(项 => {
    const 成员 = Array.isArray(项.成员) ? 项.成员.map(id => typeof id === 'string' ? 'builtin:' + id.trim() : '').filter(id => id && 内置.has(id)) : []
    return [项.id, { id: 项.id, 名称: 项.名称, 用途: 项.用途, 成员: [...new Set(成员)], 内置: true }]
  }))
  const 合 = new Map(默认)
  for (const 项 of 原.分类) {
    if (!项 || !分类ID式.test(项.id) || !文(项.名称) || (项.成员 !== undefined && !Array.isArray(项.成员))) {
      throw new Error('作者素材库中的分类记录无效，请先恢复库文件。')
    }
    const 原组 = 默认.get(项.id)
    合.set(项.id, { ...原组, id: 项.id, 名称: 项.名称,
      成员: [...new Set(项.成员 ?? 原组?.成员 ?? [])], 内置: !!原组 })
  }
  const 分类 = [...合.values()]
  const 素材 = [...全部素材.values()]
  const 内置人物 = new Map()
  for (const 分 of 默认.values()) for (const id of 分.成员) {
    const 项 = 内置.get(id)
    const 人物ID = 文(项.人物ID || 项.绑定?.人物ID || (项.绑定?.关联人物ID?.length === 1 && 项.绑定.关联人物ID[0]))
    const 名称 = 文(项.角色 || 项.绑定?.角色)
    if (!人物ID || !名称 || 介质(全部素材.get(id).扩展) !== '图片') continue
    const key = 'builtin-person-' + 摘要(JSON.stringify([分.id, 人物ID]))
    const 包 = 内置人物.get(key) || { id: key, 名称, 来源: '内置示例', 成员: [] }
    if (!包.成员.some(成员 => 成员.id === id)) 包.成员.push({ id, ...(项.绑定?.未自动接入 ? { 备选: true } : {}) })
    内置人物.set(key, 包)
  }
  const 作者人物 = Array.isArray(原.人物素材包) ? 原.人物素材包.filter(包 =>
    /^author-person-[a-f0-9]{64}$/.test(包?.id || '') && 文(包.名称) && Array.isArray(包.成员)) : []
  const 人物素材包 = [...作者人物, ...内置人物.values()].map(包 => ({ ...包, 成员: 包.成员.filter(项 => 全部素材.get(项?.id)?.介质 === '图片') }))
    .filter(包 => 包.成员.some(项 => 全部素材.get(项.id).类别 === '立绘'))
  const revision = 摘要(JSON.stringify({ 分类, 素材, 人物素材包 }))
  return { 根, 路径, 原, 默认, 内置, 全部素材, 分类, 素材, 人物素材包, revision }
}

function 写状态(库) {
  mkdirSync(库.根, { recursive: true })
  const 暂存 = 库.路径 + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(暂存, JSON.stringify(库.原, null, 2) + '\n', { flag: 'wx' })
    renameSync(暂存, 库.路径)
  } finally {
    try { unlinkSync(暂存) } catch {}
  }
}

function 写分类(库, 项) {
  const 位 = 库.原.分类.findIndex(旧 => 旧.id === 项.id)
  if (位 < 0) 库.原.分类.push(项)
  else 库.原.分类[位] = 项
}

export function 保存素材分类(库, 输入) {
  const id = 文(输入.分类ID) || ('group-' + randomUUID())
  const 原 = 库.分类.find(项 => 项.id === id)
  if (输入.分类ID && !原) throw new Error('这项分类不存在，请刷新。')
  const 名称 = 文(输入.名称) || 原?.名称
  if (!名称 || 名称.length > 60 || /[\r\n\u0000-\u001f]/.test(名称)) throw new Error('请输入有效的分类名称（最多 60 字）。')
  if (库.分类.some(项 => 项.id !== id && 项.名称 === 名称)) throw new Error('作者库已有同名分类。')
  let 成员 = 库.原.分类.find(项 => 项.id === id)?.成员
  if (输入.成员 !== undefined) {
    if (!Array.isArray(输入.成员) || 输入.成员.some(键 => !素材ID式.test(键) ||
        (!库.全部素材.has(键) && !原?.成员.includes(键)))) throw new Error('成员必须使用作者库可确认的素材 ID。')
    成员 = [...new Set(输入.成员)]
  }
  写分类(库, { id, 名称, ...(成员 ? { 成员 } : {}) })
  写状态(库)
  return id
}

export function 归档作者素材(库, 输入, 素材, 暂存 = false) {
  if (!对象(素材) || !Buffer.isBuffer(素材.字节) || !素材.字节.length || !/^[a-z0-9]+$/.test(素材.扩)) {
    throw new Error('没有可归档的本地文件。')
  }
  const 卡类 = 文(素材.类别), 名称 = 文(素材.名称), 角色 = 文(素材.角色), 表情 = 文(素材.表情)
  if (!卡类 || !名称 || 名称.length > 200 || (卡类 === '立绘' && (!角色 || !表情))) throw new Error('请填写有效的素材名称和类别。')
  const 组 = 输入.分类ID ? 库.分类.find(项 => 项.id === 输入.分类ID) : null
  if (输入.分类ID && !组) throw new Error('这项分类不存在，请刷新。')
  const 哈希 = 摘要(素材.字节)
  const id = 'author:' + 摘要(JSON.stringify([哈希, 卡类, 名称, 角色, 表情]))
  const 扩展 = 素材.扩
  const 路 = join(库.根, '素材', 哈希 + '.' + 扩展)
  mkdirSync(join(库.根, '素材'), { recursive: true })
  try { writeFileSync(路, 素材.字节, { flag: 'wx' }) }
  catch (错误) {
    if (错误.code !== 'EEXIST' || 摘要(readFileSync(路)) !== 哈希) throw 错误
  }
  if (!库.原.素材.some(项 => 项.id === id)) {
    库.原.素材.push({ id, 名称, 类别: 卡类, ...(角色 ? { 角色 } : {}), ...(表情 ? { 表情 } : {}),
      哈希, 扩展, 体积: 素材.字节.length, 文件名: basename(文(素材.文件名).replace(/\\/g, '/')) })
  }
  if (组 && !组.成员.includes(id)) 写分类(库, { id: 组.id, 名称: 组.名称, 成员: 组.成员.concat(id) })
  if (!暂存) 写状态(库)
  return id
}

export function 收录作者人物素材包(库, 人物, 图片们) {
  const id = 'author-person-' + 摘要(JSON.stringify([人物.作品ID, 人物.id]))
  const 成员 = 图片们.map(({ 备选, ...素材 }) => ({ id: 归档作者素材(库, {}, 素材, true), ...(备选 ? { 备选: true } : {}) }))
  const 包 = { id, 名称: 人物.名称, 来源: '作者工程', 作品: 人物.作品, 成员: [...new Map(成员.map(项 => [项.id, 项])).values()] }
  const 原包们 = Array.isArray(库.原.人物素材包) ? 库.原.人物素材包 : []
  库.原.人物素材包 = [...原包们.filter(原 => 原.id !== id), 包]
  写状态(库)
  return 包
}

export function 取归档作者素材(库, id) {
  const 项 = 库.原.素材.find(候选 => 候选.id === id)
  if (!项) return null
  const 字节 = readFileSync(join(库.根, '素材', 项.哈希 + '.' + 项.扩展))
  if (摘要(字节) !== 项.哈希) throw new Error('作者库素材文件不完整，请重新归档。')
  return { ...项, 字节, 扩: 项.扩展 }
}

