import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { Gal一键表情键 } from './lib-one-click-gal-staging.mjs'

const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 键 = x => 文(x).normalize('NFKC').toLowerCase()
const 哈希 = x => createHash('sha256').update(x).digest('hex')
const 晴窗作品 = 'eleckoi.work.v1:9203d304-1ea4-422b-b148-fef2ddc25b4c'
const 晴窗人物 = new Map([['I1', 'ent-qx-linqing'], ['I2', 'ent-qx-shencheng'], ['I3', 'ent-qx-yexian']])
const 可选类别 = new Set(['BGM', 'CG', '立绘'])

function 原样引用(条, 引用) {
  return !!引用 && [条.id, 条.名称, 条.原始代号, 条.原mediaId, ...列(条.别名)]
    .some(值 => 键(值) === 引用)
}

function 选素材({ 目录, 作品, 人物, 需求, 节点, 原条目 }) {
  const { 类别 } = 需求
  if (!可选类别.has(类别)) return []
  const 标记 = 列(原条目?.作者素材来源).filter(x => typeof x === 'string' && x.startsWith('builtin:'))
  const 引用 = 键(需求.媒体 || 需求.名称)
  const 同原作 = 作品 === 晴窗作品
  return 目录.filter(条 => {
    if (条.类别 !== 类别 || 条.绑定?.未自动接入 === true || 条.绑定?.未登记 === true) return false
    if (原条目 && (条.sha256 !== 原条目.哈希 || !标记.includes('builtin:' + 条.id))) return false
    if (类别 === '立绘') {
      const 角色 = 人物.get(需求.词条ID)
      return 同原作 && !!角色 && 晴窗人物.get(条.人物ID) === 角色.id && 角色.short === 条.人物ID &&
        角色.title === 需求.角色 && ![...人物.values()].some(x => x.id !== 角色.id && x.title === 角色.title) &&
        Gal一键表情键(条.表情) === Gal一键表情键(需求.表情 || '平静') &&
        (!需求.媒体 || 原样引用(条, 键(需求.媒体)))
    }
    if (!节点?.id || (!原条目 && !原样引用(条, 引用))) return false
    if (类别 === 'CG') {
      if (条.选型 !== '剧情CG' || 条.场景 !== '晴窗广播部' || !同原作) return false
      return 列(条.绑定?.节点).includes(节点.id) ||
        列(条.绑定?.事件).some(id => 列(节点.关联词条).includes(id) || 节点.匹配词条 === id)
    }
    const 标签 = 列(条.标签)
    return !标签.includes('OP') && !标签.includes('主题歌') &&
      (!标签.includes('单次') || 需求.仅登记条件素材 === true)
  })
}

async function 同文件(根, 文件, 条) {
  if (!文(文件) || !/^[^\\/:*?"<>|]+$/.test(文件) || 文件 === '.' || 文件 === '..') return false
  try {
    const 目录 = await realpath(根)
    const 路径 = await realpath(resolve(目录, 文件))
    if (dirname(路径) !== 目录) return false
    const 字节 = await readFile(路径)
    return 字节.length > 0 && (!条.字节 || 条.字节 === 字节.length) && 哈希(字节) === 条.sha256
  } catch {
    return false
  }
}

// 与手工导入共用媒体清单。作者已有的有效媒体先由通用规划器读取。
export function 创建内置演出素材绑定({ 目录, 作品, 词条, 工程, 仓, 范围, 请求, 媒体API, 内置素材根, 保存清单 }) {
  const 索引 = 列(目录).filter(条 => /^[a-z0-9_-]+$/.test(条?.id || '') &&
    /^[a-f0-9]{64}$/.test(条.sha256 || '') && 文(条.名称))
  const 人物列 = 列(词条).filter(条 => 条.board === 'entity' && ['person_main', 'person_minor'].includes(条.sub))
  const 人物表 = new Map(人物列.map(条 => [条.id, 条]))
  return async function 内置演出素材({ 需求, 节点, 清单, 原条目, 偏好 }) {
    const { 类别 } = 需求
    const 引用 = 文(需求.媒体)
    const 套组 = '内置立绘 · ' + 需求.词条ID
    if (!原条目 && 类别 === '立绘' && (偏好?.画风 || (偏好?.套组 && 偏好.套组 !== 套组))) {
      return { 原因:'保留当前角色已选定的立绘套组或画风' }
    }
    if (!原条目 && 需求.仅登记条件素材 !== true && 类别 === 'BGM' &&
        Object.hasOwn(节点?.音乐 || {}, 'bgm') && (!引用 || 节点.音乐.bgm !== 引用)) return { 跳过: true }
    const 候选 = 选素材({ 目录:索引, 作品, 人物:人物表, 需求, 节点, 原条目 })
    if (候选.length !== 1) return { 原因: 候选.length ? '内置目录存在多个同用途资源，待作者明确' : '内置目录没有对应的可用素材' }
    const 条 = 候选[0]
    const 情 = Gal一键表情键(需求.表情 || '平静')
    const 来源 = { 可用:true, 分类:'内置素材', 素材ID:条.id, 摘要:条.sha256,
      依据:'受信内置素材目录 ' + 条.id + '（' + 条.名称 + '）sha256:' + 条.sha256 }
    if (类别 === '立绘') 来源.套组 = 套组
    const 同用途 = x => x?.类别 === 类别 && x.哈希 === 条.sha256 &&
      (类别 !== '立绘' || (x.角色 === 需求.角色 && x.表情 === 情 &&
        (!x.人物素材绑定 || (x.人物素材绑定.人物ID === 需求.词条ID && !x.人物素材绑定.备选)))) &&
      媒体API.媒体适合当前卡(x, 范围)
    const 工程有实物 = x => 同用途(x) && x.文件?.startsWith('media/') &&
      同文件(join(工程, 'media'), x.文件.slice(6), 条)
    const 现有 = 原条目 || 列(清单?.条目).find(x => 同用途(x) && 列(x.作者素材来源).includes('builtin:' + 条.id))
    if (现有) return await 工程有实物(现有) ? { 条目:现有, 来源 } : { 错误:'工程内同源素材与目录指纹不符' }
    if (!await 同文件(内置素材根, 条.文件, 条)) return { 错误:'内置文件与目录指纹不符' }

    await 保存清单(清单)
    let 写
    try {
      写 = await 请求('/api/author-media', {
        工程, 仓, 内置ID:条.id, 类别, 名称:条.名称,
        ...(类别 === '立绘' ? { 角色:需求.角色, 表情:情 } : {})
      })
    } catch (原因) {
      const 读 = await 请求('/api/media-manifest')
      return { 清单:读.清单, 错误:原因.message }
    }
    const 读 = await 请求('/api/media-manifest')
    const 回读 = 列(读?.清单?.条目).find(x => x.id === 写?.条目?.id && x.code === 写?.条目?.code)
    if (!写?.ok || !await 工程有实物(回读) || !列(回读.作者素材来源).includes('builtin:' + 条.id)) {
      return { 清单:读.清单, 错误:'内置素材未能按正式代号回读同用途文件' }
    }
    return { 条目:回读, 清单:读.清单, 来源 }
  }
}
