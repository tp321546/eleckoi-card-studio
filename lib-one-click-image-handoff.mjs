import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'

const 摘要 = x => createHash('sha256').update(x).digest('hex')
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 图类 = new Set(['立绘', '背景', 'CG'])

export function 图像素材位({ 工程, 仓, 范围 }, 项) {
  const { 类别 } = 项
  const 对象 = 类别 === '立绘' ? 文(项.词条ID) : 文(项.节点ID)
  if (!工程 || !仓 || !范围 || !图类.has(类别) || !对象) return ''
  const 表情 = 类别 === '立绘' ? 文(项.表情) || '平静' : ''
  const 位 = [工程, 仓, 范围, 类别, 对象, 表情]
  if (类别 === '背景' && 文(项.背景变体ID)) 位.push(文(项.背景变体ID))
  if (类别 === 'CG' && 文(项.条件素材槽)) 位.push(文(项.条件素材槽))
  return 摘要(JSON.stringify(位))
}

export function 生成图像待办(上下文, 缺项) {
  const 待办 = new Map()
  for (const { 需求, 需新图 } of 缺项) {
    if (!需新图 || !需求 || typeof 需求 !== 'object') continue
    const 素材位 = 图像素材位(上下文, 需求)
    if (!素材位) continue
    const 图片 = 需求.图片要求 || {}
    const 要求 = 文(图片.要求)
    const 透明背景 = typeof 图片.透明背景 === 'boolean' ? 图片.透明背景 : 需求.类别 === '立绘'
    const 尺寸 = [图片.宽, 图片.高].every(n => Number.isInteger(n) && n > 0) ? [图片.宽, 图片.高] : null
    const 人物参考 = Array.isArray(图片.人物参考) ? 图片.人物参考 : []
    const 任务指纹 = 摘要(JSON.stringify([素材位, 要求, 人物参考, 透明背景, 尺寸]))
    待办.set(素材位, {
      ...上下文, 素材位, 任务指纹, 类别: 需求.类别, 节点ID: 需求.节点ID, 词条ID: 需求.词条ID,
      角色: 文(需求.角色), 表情: 文(需求.表情), 背景变体ID: 文(需求.背景变体ID) || undefined,
      条件素材槽: 文(需求.条件素材槽) || undefined, 人物参考,
      要求, 透明背景, 尺寸, 执行入口: 'GPT 内置 image_gen',
      状态: 要求 ? '待主模型接单' : '待补图片要求'
    })
  }
  return [...待办.values()]
}

// 回执来自主模型的工具输出登记；不读取草稿提供的任意路径。
export function 创建图像回收({ 工程, 仓, 输出目录, 待办, 回执, 请求, 上传令牌 }) {
  const 任务表 = new Map(待办.map(x => [x.素材位, x]))
  const 回执表 = new Map(回执.map(x => [x.素材位, x]))
  return async ({ 需求, 范围 }) => {
    const 素材位 = 图像素材位({ 工程, 仓, 范围 }, 需求)
    const 任务 = 任务表.get(素材位)
    const 文件 = 回执表.get(素材位)
    const 当前要求 = 生成图像待办({ 工程, 仓, 范围 }, [{ 需新图: true, 需求 }])[0]
    if (!当前要求 || 当前要求.任务指纹 !== 任务?.任务指纹) return null
    if (!任务 || 任务.状态 !== '待主模型接单' || !文件 || 文件.工程 !== 工程 || 文件.仓 !== 仓 ||
        文件.范围 !== 范围 || 文件.任务指纹 !== 任务.任务指纹 || 文件.来源 !== 'GPT 内置 image_gen' || !文(文件.输出文件) ||
        !/^[a-f0-9]{64}$/.test(文件.摘要)) return null
    const 根 = await realpath(输出目录).catch(error => { if (error.code !== 'ENOENT') throw error })
    const 路 = await realpath(文件.输出文件).catch(error => { if (error.code !== 'ENOENT') throw error })
    if (!根 || !路) return null
    const 相对 = relative(根, 路)
    if (!相对 || isAbsolute(相对) || 相对 === '..' || 相对.startsWith('..' + sep)) return null
    const 信息 = await stat(路)
    if (!信息.isFile() || 信息.size < 33 || 信息.size > 96 * 1024 * 1024) return null
    const 字节 = await readFile(路)
    if (字节.length !== 信息.size || 摘要(字节) !== 文件.摘要 ||
        字节.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        字节.subarray(12, 16).toString('ascii') !== 'IHDR') return null
    if (任务.尺寸 && (字节.readUInt32BE(16) !== 任务.尺寸[0] || 字节.readUInt32BE(20) !== 任务.尺寸[1])) return null
    const 有透明确认 = 文件.透明背景已核对 === true && [4, 6].includes(字节[25])
    if (任务.透明背景 && !有透明确认) return null
    const 入库 = await 请求('/api/media', {
      scope: { project: 工程, vault: 仓, type: 'one-click-image-gen' },
      token: 上传令牌, name: 素材位.slice(0, 24) + '.png',
      dataUrl: 'data:image/png;base64,' + 字节.toString('base64')
    })
    if (入库?.ok !== true || 入库.bytes !== 字节.length || !/^media\//.test(文(入库.path))) return null
    return {
      文件: 入库.path, 哈希: 文件.摘要, 体积: 字节.length,
      来源: { 可用: true, 依据: 'GPT 内置 image_gen', 摘要: 文件.摘要, 素材位 }
    }
  }
}

