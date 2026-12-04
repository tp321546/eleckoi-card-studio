import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sha = b => createHash('sha256').update(b).digest('hex')
const 指纹 = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x)
const 列 = x => Array.isArray(x) ? x : []
const 上限 = 20 * 1024 * 1024
const 拒绝 = (message, status = 409) => { throw Object.assign(new Error(message), { status }) }

export function 待返图像(任务) {
  const 收据 = 列(任务.图像附件?.回执)
  const 当前 = 列(任务.交付检查?.素材?.生图交接).map(x => ({
    ...x, 状态: 收据.some(r => r.素材位 === x.素材位 && r.任务指纹 === x.任务指纹)
      ? '已收真实文件，待正式绑定' : x.状态
  }))
  for (const {工程,仓,范围,素材位,任务指纹} of 收据) {
    if (!当前.some(x => x.素材位 === 素材位 && x.任务指纹 === 任务指纹)) {
      当前.push({工程,仓,范围,素材位,任务指纹,状态:'已收，已离开本轮待办'})
    }
  }
  return 当前
}

export function 登记图像返还({ 任务, 输出目录, 输入, 执行中, 保存, 继续 }) {
  if (![输入?.素材位, 输入?.任务指纹, 输入?.摘要].every(指纹) ||
      typeof 输入?.png !== 'string' || 输入.png.length > Math.ceil(上限 / 3) * 4) 拒绝('缺少图像任务指纹或有效 PNG', 400)
  const 旧 = 任务.图像附件 || {}
  const 收据 = 列(旧.回执)
  const 同位 = x => x.素材位 === 输入.素材位 && x.任务指纹 === 输入.任务指纹
  const 已收 = 收据.find(同位)
  const 待办 = 待返图像(任务).find(同位)
  const 核验 = 已收 || 待办
  if (!核验 || 核验.工程 !== 输入.工程 || 核验.仓 !== 输入.仓 || 核验.范围 !== 输入.范围) 拒绝('图像槽位已过期或工程不符')
  const 字节 = Buffer.from(输入.png, 'base64')
  if (字节.length < 33 || 字节.length > 上限 || 字节.toString('base64') !== 输入.png ||
      sha(字节) !== 输入.摘要 || 字节.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      字节.readUInt32BE(8) !== 13 || 字节.subarray(12, 16).toString('ascii') !== 'IHDR') 拒绝('PNG 或摘要无效', 400)
  if (已收) {
    if (已收.摘要 !== 输入.摘要 || sha(readFileSync(已收.输出文件)) !== 已收.摘要) 拒绝('同槽位已有另一份文件')
    return { id: 任务.id, 已收: true, 重复: true, ...(!执行中 && 任务.状态 !== '已完成'
      ? 继续(任务.id) : { 已运行: 执行中, 已完成: 任务.状态 === '已完成' }) }
  }
  if (执行中) 拒绝('任务正在保存，请等本轮结束再返图')
  if (任务.状态 === '已完成' || 待办.状态 !== '待主模型接单') 拒绝('当前槽位未等待返图')
  if (待办.尺寸 && (字节.readUInt32BE(16) !== 待办.尺寸[0] || 字节.readUInt32BE(20) !== 待办.尺寸[1])) 拒绝('图片尺寸不符',400)
  if (待办.透明背景 && (输入.透明背景已核对 !== true || ![4, 6].includes(字节[25]))) 拒绝('需要透明 PNG 与主模型的实际确认',400)
  mkdirSync(输出目录, { recursive: true })
  const 输出文件 = join(输出目录, [输入.素材位, 输入.任务指纹, 输入.摘要].join('-') + '.png')
  try { writeFileSync(输出文件, 字节, { flag: 'wx' }) }
  catch (e) {
    if (e.code !== 'EEXIST' || sha(readFileSync(输出文件)) !== 输入.摘要) throw e
  }
  const { 工程, 仓, 范围, 素材位, 任务指纹 } = 待办
  const 回执 = { 工程, 仓, 范围, 素材位, 任务指纹, 来源: 'GPT 内置 image_gen',
    输出文件, 摘要: 输入.摘要, 透明背景已核对: 输入.透明背景已核对 === true }
  保存(任务, { 执行中: true, 图像附件: { 输出目录, 待办: [...列(旧.待办), 待办], 回执: [...收据, 回执] } })
  return { id: 任务.id, 已收: true, ...继续(任务.id) }
}

