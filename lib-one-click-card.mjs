import { createHash, randomUUID } from 'node:crypto'
import { closeSync, copyFileSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { 待返图像, 登记图像返还 } from './lib-one-click-image-return.mjs'
import { 规范作者首战 } from './lib-one-click-battle-plan.mjs'
import { 对账大世界作者实体, 合入大世界实体草稿, 提取大世界实体, 提取作者人物明细, 规范人物覆盖, 汇合人物覆盖原文,
  核对人物覆盖, 补齐人物覆盖登记, 仅补人物覆盖原文 } from './lib-one-click-studio-entities.mjs'

const 组合 = [
  { 呈现: 'normal', 玩法: 'none', 模板: 'normal-say', 名称: '普通' },
  { 呈现: 'galgame', 玩法: 'none', 模板: 'gal-say-single', 名称: 'AI Galgame' },
  { 呈现: 'pokemon', 玩法: 'pokemon', 模板: 'pokemon-journey-battle', 名称: '宝可梦战斗' },
  { 呈现: 'normal', 玩法: 'cultivation', 模板: 'normal-say', 名称: '修仙战斗' },
  { 呈现: 'normal', 玩法: 'generic', 模板: 'normal-say', 名称: '通用战斗' },
]
const 明确别名 = ['普通(?:聊天|卡)?', '(?:AI\\s*)?Galgame', '宝可梦(?:专用|战斗)?', '修仙战斗', '通用战斗']

// 首个非空行只有一个一级题名才可预填；章节仍交给原草稿命名。
export function 一键原文题名(原文) {
  const 行 = String(原文 || '').replace(/^\uFEFF/u, '').split(/\r?\n/u)
  const 标记 = /^[ \t]{0,3}#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/u
  const 题 = 行.find(s => s.trim())?.match(标记)?.[1]?.trim() || ''
  if (!题 || 题.length > 60 || 行.filter(s => 标记.test(s)).length !== 1) return ''
  if (/^(?:(?:第[\d０-９零〇一二两三四五六七八九十百千]+[章节幕回部卷篇集季话]|[章节幕部卷篇][\d０-９零〇一二两三四五六七八九十百千]+)|(?:chapter|part|episode|volume)(?:\s+(?:[\d０-９]+|[ivxlcdm]+)\b|$)|(?:序章|序言|前言|楔子|引子|尾声|后记|原文|正文|目录|草稿|标题|提纲)(?=$|[\s：:·、，。]))/iu.test(题)) return ''
  return 题
}

export function 一键草稿题名(草稿, { 现稿卡名, 工程名, 原文题名 }) {
  const 现名 = typeof 现稿卡名 === 'string' ? 现稿卡名.trim() : ''
  const 正文题 = typeof 原文题名 === 'string' && 原文题名.length <= 60 && !/[\p{Cc}]/u.test(原文题名) ? 原文题名.trim() : ''
  const 卡名 = (现名 && 现名 !== 工程名 ? 现名 : '') || 正文题
  return 卡名 ? { ...草稿, 卡名 } : 草稿
}

export function 选择作品配置(玩法偏好, 明确配置) {
  if (明确配置 != null) {
    const 匹配 = 组合.find(x => x.呈现 === 明确配置.呈现 && x.玩法 === 明确配置.玩法 && x.模板 === 明确配置.模板)
    if (!匹配) throw new Error('作品配置不在可用的一键成卡玩法中')
    return { ...匹配 }
  }
  const 命中 = new Set()
  const 偏好 = String(玩法偏好 || '').trim()
  for (const 子句 of 偏好.split(/[，,。；;\n！？!?]/)) {
    明确别名.forEach((名称, i) => {
      const 独立名称 = new RegExp('^' + 名称 + '$', 'iu')
      const 明确选择 = new RegExp('^\\s*(?:请\\s*)?(?:(?:玩法|作品类型)\\s*[:：]\\s*|(?:用|选择|制作|做成)\\s*)' + 名称 + '(?:\\s*卡)?(?:\\s*$|\\s*[:：])', 'iu')
      if (独立名称.test(偏好) || 明确选择.test(子句)) 命中.add(i)
    })
  }
  return 命中.size === 1 ? { ...组合[[...命中][0]] } : null
}

function 本机地址(地址) {
  const url = new URL(地址)
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.username || url.password) throw new Error('只允许本机制卡工作室')
  return url.origin
}

async function 请求(地址, 路线, 数据, 下载类型) {
  const response = await fetch(new URL(路线, 地址), {
    redirect: 'error',
    signal: AbortSignal.timeout(15 * 60_000),
    ...(数据 === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 地址 },
      body: JSON.stringify(数据),
    }),
  })
  if (下载类型 && response.ok && response.headers.get('content-type')?.startsWith(下载类型)) {
    return Buffer.from(await response.arrayBuffer())
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || body?.ok !== true || 下载类型) throw new Error(body?.error || body?.错 || body?.错误?.join?.('。') || 路线 + ' 返回异常（' + response.status + '）')
  return body
}

export function 原子写成卡文件(文件, 内容) {
  const 临时 = 文件 + '.' + randomUUID() + '.partial'
  writeFileSync(临时, 内容, { flag: 'wx' })
  renameSync(临时, 文件)
}

async function 可重复请求(操作) {
  try { return await 操作() }
  catch {
    await sleep(350)
    return 操作()
  }
}

const 执行中 = new Map()
const 交付文件 = new Set(['玩家候选.png', '可编辑工程.zip'])
const 批次有效 = 批 => typeof 批 === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(批)
const 成卡历史 = 任务 => Array.isArray(任务.历史导出) ? 任务.历史导出 : 任务.历史导出 ? [任务.历史导出] : []

function 盘面(根, 子 = '') {
  const 文件 = new Map()
  function 扫描(相对) {
    const 目录 = join(根, 相对)
    if (!existsSync(目录)) return
    for (const 项 of readdirSync(目录, { withFileTypes: true })) {
      const 路 = join(相对, 项.name)
      if (项.isDirectory()) 扫描(路)
      else if (项.isFile()) 文件.set(路, 指纹(join(根, 路)))
    }
  }
  扫描(子)
  return 文件
}
const 指纹 = 文件 => existsSync(文件) ? createHash('sha256').update(readFileSync(文件)).digest('hex') : null

export function 提交成卡草稿({ 工程, 库, id, 草稿, 写暂存 }) {
  const 根 = join(工程, '.one-click-write', id)
  const 收据 = join(根, '提交.json')
  const 草稿签名 = createHash('sha256').update(JSON.stringify(草稿)).digest('hex')
  let 事务
  if (existsSync(收据)) {
    事务 = JSON.parse(readFileSync(收据, 'utf8'))
    if (事务.草稿签名 !== 草稿签名) throw new Error('提交指纹不符，保留当前工程')
    if (事务.完成) return 事务.结果
  } else {
    mkdirSync(根, { recursive: true })
    const 暂存 = join(根, randomUUID())
    mkdirSync(join(暂存, 'entries'), { recursive: true })
    const 原始 = 盘面(库, 'entries')
    const 文档 = ['card.json', 'variables.json', 'openings.json', 'ai-notes.json']
    for (const 份 of 文档) {
      原始.set(份, 指纹(join(库, 份)))
      if (原始.get(份)) copyFileSync(join(库, 份), join(暂存, 份))
    }
    const 结果 = 写暂存(暂存)
    const 新值 = 盘面(暂存)
    const 变更 = [...新值].filter(([路径, 后]) => 后 !== (原始.get(路径) ?? null))
      .map(([路径, 后]) => ({ 路径, 后, 前: 原始.get(路径) ?? null }))
    事务 = { 草稿签名, 暂存, 变更, 结果 }
    原子写成卡文件(收据, JSON.stringify(事务))
  }
  for (const { 路径, 前, 后 } of 事务.变更) {
    const 当前 = 指纹(join(库, 路径))
    if ((当前 !== 前 && 当前 !== 后) || 指纹(join(事务.暂存, 路径)) !== 后) {
      throw new Error('作者文件或暂存已变化，保留修改：' + 路径)
    }
  }
  for (const { 路径, 后 } of 事务.变更) {
    const 文件 = join(库, 路径)
    if (指纹(文件) === 后) continue
    mkdirSync(dirname(文件), { recursive: true })
    原子写成卡文件(文件, readFileSync(join(事务.暂存, 路径)))
  }
  原子写成卡文件(收据, JSON.stringify({ ...事务, 完成: true }))
  return 事务.结果
}

export function 创建成卡编排({ 记录根, 工作室, 来源工程, 交付检查, 核对交付现稿, 核对Gal玩家关系, 推荐配置, 扩写故事, 读交付源版本, 读人物标签库,
  读模型选择, 生成原文实体, 按模型运行 = (_选择, 执行) => 执行() }) {
  const 地址 = 本机地址(工作室)
  const 根 = resolve(记录根)
  mkdirSync(根, { recursive: true })

  function 状态路径(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('任务 ID 不合法')
    return join(根, id, '编排.json')
  }
  function 保存(任务, patch) {
    Object.assign(任务, patch)
    原子写成卡文件(状态路径(任务.id), JSON.stringify(任务, null, 2))
  }
  function 状态(id) {
    const 文件 = 状态路径(id)
    if (!existsSync(文件)) return null
    return JSON.parse(readFileSync(文件, 'utf8'))
  }
  function 读取产物(id, 文件, 批次, 最大字节) {
    const 任务 = 状态(id)
    if (!任务 || !交付文件.has(文件)) return null
    const 历史 = typeof 批次 === 'string' && 成卡历史(任务).find(记录 => 记录.批次 === 批次)
    const 当前批次 = 历史 ? 历史.批次 : 任务.导出批次
    const 旧版位置 = 历史 ? 历史.旧版位置 === true : !当前批次
    if ((批次 !== null && 批次 !== 当前批次) || (!旧版位置 && !批次有效(当前批次))) return null
    const 记录 = (历史 ? 历史.文件 : 任务.文件).find(x => x.文件 === 文件)
    if (!记录) return null
    const 路 = 旧版位置 ? join(根,id,文件) : join(根,id,当前批次,文件)
    let 内容
    if (最大字节 === undefined) 内容 = readFileSync(路)
    else {
      // 作者报告只读受预算约束的字节。以已打开的文件为准，避免文件增长导致无界读取。
      const fd = openSync(路, 'r')
      try {
        const 信息 = fstatSync(fd)
        if (!信息.isFile() || 信息.size !== 记录.字节) throw new Error('候选文件与该次导出的大小不符')
        if (信息.size > 最大字节) throw new Error('可编辑工程 ZIP 文件超过工作台回编上限')
        内容 = Buffer.allocUnsafe(信息.size)
        let 偏移 = 0
        while (偏移 < 内容.length) {
          const 读到 = readSync(fd, 内容, 偏移, 内容.length - 偏移, 偏移)
          if (!读到) throw new Error('候选文件在读取期间发生变化')
          偏移 += 读到
        }
        if (fstatSync(fd).size !== 内容.length) throw new Error('候选文件在读取期间发生变化')
      } finally { closeSync(fd) }
    }
    if (内容.length !== 记录.字节 || createHash('sha256').update(内容).digest('hex') !== 记录.SHA256) {
      throw new Error('候选文件与该次导出的指纹不符')
    }
    return { 内容, 历史: !!历史, 批次: 当前批次 || null }
  }
  async function 推荐({ 故事, 玩法偏好 = '' }) {
    if (typeof 故事 !== 'string' || !故事.trim() || 故事.trim().length > 60000) throw Error('请提供 1 至 60000 字原文')
    if (!推荐配置) throw Error('工作室未接入 AI 玩法推荐')
    const 建议 = await 按模型运行(读模型选择?.() || null, () => 推荐配置({
      故事: 故事.trim(), 玩法偏好: String(玩法偏好).slice(0, 1000), 选项: 组合
    }))
    if (typeof 建议?.理由 !== 'string' || !建议.理由.trim() || !建议.作品配置) throw Error('推荐资料不完整，可手动选择玩法')
    return { 配置: 选择作品配置('', 建议.作品配置), 推荐理由: 建议.理由.trim().slice(0, 500) }
  }
  function 校验作者补充(配置, 已授战斗, { 允许拟补剧情通路, 作者破境补充, 人物补缺模型, 人物覆盖 }) {
    const 普通战斗 = 配置?.呈现 === 'normal' && ['generic', 'cultivation'].includes(配置.玩法)
    if (人物覆盖 !== undefined && !普通战斗) throw new Error('请在修仙或通用战斗的故事任务中确认人物覆盖')
    if (允许拟补剧情通路 !== undefined && (!普通战斗 || typeof 允许拟补剧情通路 !== 'boolean')) {
      throw new Error('请在普通战斗任务中明确确认是否允许拟补剧情通路')
    }
    if (人物补缺模型 !== undefined && (!普通战斗 || 已授战斗 !== true || 人物补缺模型?.来源 !== 'ElecKoi')) {
      throw new Error('请为已获授权的人物设计选用已连接的候补模型')
    }
    if (作者破境补充 !== undefined && (!普通战斗 || 配置.玩法 !== 'cultivation' ||
        作者破境补充?.来源 !== '作者补充' || typeof 作者破境补充.目标境界 !== 'string' || !作者破境补充.目标境界.trim())) {
      throw new Error('请在修仙任务中载入标明作者补充和目标境界的正式配置')
    }
  }

  function 开始({ 故事, 作品配置, 玩法偏好 = '', 让AI推荐 = false, 使用内置素材, 保留现有素材, 允许补充战斗设计,
    允许拟定制作参数, 首战确认, 选用人物素材包 = false, 沿用当前人物标签库 = false,
    允许拟补剧情通路, 作者破境补充, 人物补缺模型, 人物覆盖 }) {
    if (typeof 故事 !== 'string' || !故事.trim() || 故事.trim().length > 60_000) {
      throw new Error('请输入非空的故事或作品构想，最多 60000 字')
    }
    const 配置 = 选择作品配置(玩法偏好, 作品配置)
    if (!配置 && 让AI推荐 !== true) return { 状态: '选择玩法', 选项: 组合.map(x => ({ ...x })) }
    校验作者补充(配置, 允许补充战斗设计, { 允许拟补剧情通路, 作者破境补充, 人物补缺模型, 人物覆盖 })
    const 覆盖 = 规范人物覆盖(人物覆盖)
    const 确认 = 允许补充战斗设计 === true && (!配置 || ['generic', 'cultivation'].includes(配置.玩法))
      ? 规范作者首战(首战确认) : undefined
    const 人物标签库 = 沿用当前人物标签库 === true && (!配置 || 配置.呈现 === 'normal')
      ? 读人物标签库?.() : null
    const 模型选择 = 读模型选择?.() || null
    const id = randomUUID()
    mkdirSync(join(根, id))
    const 工程 = '一键制卡-' + id
    保存({ id }, { 工程, 来源工程, 故事: 故事.trim(), 玩法偏好: String(玩法偏好).slice(0, 1000), 配置, 模型选择, 状态: '待创建', 文件: [],
      ...((!配置 || 配置.呈现 === 'galgame') && typeof 使用内置素材 === 'boolean' ? { 使用内置素材, 保留现有素材: 保留现有素材 === true } : {}),
      ...((!配置 || ['generic', 'cultivation'].includes(配置.玩法)) && typeof 允许补充战斗设计 === 'boolean' ? { 允许补充战斗设计 } : {}),
      ...(配置?.玩法 === 'cultivation' && 允许拟定制作参数 === true ? { 允许拟定制作参数: true } : {}),
      ...(允许拟补剧情通路 !== undefined ? { 允许拟补剧情通路 } : {}),
      ...(作者破境补充 !== undefined ? { 作者破境补充 } : {}),
      ...(人物补缺模型 !== undefined ? { 人物补缺模型 } : {}),
      ...(覆盖 ? { 人物覆盖: 覆盖 } : {}),
      ...(确认 ? { 首战确认: 确认 } : {}),
      ...(人物标签库?.length ? { 人物标签库 } : {}),
      ...(选用人物素材包 === true ? { 选用人物素材包: true } : {}) })
    继续(id)
    return { id, 工程, 状态: '待创建', 配置, 模型选择, 执行中: true, ...(确认 ? { 首战确认: 确认 } : {}) }
  }

  function 继续(id, { 打开人物素材选择 = false, 人物素材选择, 保留现有素材, 补全当前作品 = false, 允许拟定制作参数,
    允许拟补剧情通路, 作者破境补充, 人物补缺模型, 人物覆盖 } = {}) {
    const key = 状态路径(id)
    if (执行中.has(key)) return { id, 已运行: true }
    const 任务 = 状态(id)
    if (!任务) throw new Error('没有该成卡任务')
    if (补全当前作品 !== false && (补全当前作品 !== true || !任务.写入 || 任务.来源工程 !== 来源工程 ||
        任务.配置?.呈现 !== 'normal' || !['generic', 'cultivation'].includes(任务.配置.玩法) ||
        (任务.状态 === '已完成' && 人物覆盖 === undefined))) {
      throw new Error('请在原一键制卡任务中补全未完成的修仙或通用战斗作品')
    }
    if (允许拟定制作参数 !== undefined && (typeof 允许拟定制作参数 !== 'boolean' || !补全当前作品 || 任务.配置.玩法 !== 'cultivation')) {
      throw new Error('请在本修仙任务中单独确认是否允许拟定制作参数')
    }
    if (!补全当前作品 && [允许拟补剧情通路, 作者破境补充, 人物补缺模型, 人物覆盖].some(x => x !== undefined)) {
      throw new Error('请从原任务的「补全并继续」确认作者补充')
    }
    校验作者补充(任务.配置, 任务.允许补充战斗设计, { 允许拟补剧情通路, 作者破境补充, 人物补缺模型, 人物覆盖 })
    const 覆盖 = 规范人物覆盖(人物覆盖)
    const 暂停后续批 = 任务.人物覆盖?.按原文补齐 === true &&
      ['人物覆盖已暂停', '人物覆盖待重试'].includes(任务.状态)
    const 仅核人物覆盖 = !!(覆盖 || 任务.仅核人物覆盖 || 暂停后续批) &&
      [允许拟定制作参数, 允许拟补剧情通路, 作者破境补充, 人物补缺模型].every(x => x === undefined)
    if (任务.状态 === '已完成' && 覆盖 && !仅核人物覆盖) throw Error('已完成任务只能单独重新核对人物覆盖')
    if (保留现有素材 !== undefined && typeof 保留现有素材 !== 'boolean') throw new Error('请明确选择本次是否自动补作素材')
    if (打开人物素材选择 || 人物素材选择 !== undefined || 保留现有素材 !== undefined) {
      if (任务.来源工程 !== 来源工程 || 任务.配置?.呈现 !== 'galgame' || !任务.写入) throw new Error('请在原一键制卡任务中确认已生成的 Galgame 素材')
    }
    const 素材更新 = {}
    if (保留现有素材 !== undefined) 素材更新.保留现有素材 = 保留现有素材
    if (打开人物素材选择) {
      素材更新.选用人物素材包 = true
      素材更新.人物素材选择 = null
    } else if (人物素材选择 !== undefined) {
      const 候选 = 任务.人物素材候选
      if (任务.状态 !== '选择人物素材' || !候选 || !Array.isArray(人物素材选择) || 人物素材选择.length > 候选.人物.length) {
        throw new Error('请从本任务的现有人物及素材包选择')
      }
      const 已选 = new Set()
      素材更新.人物素材选择 = 人物素材选择.map(项 => {
        if (!候选.人物.some(人 => 人.id === 项?.人物ID) || !候选.包.some(包 => 包.id === 项?.包ID) || 已选.has(项.人物ID)) {
          throw new Error('人物或素材包已失效，或同一人物被重复选择')
        }
        已选.add(项.人物ID)
        return { 人物ID: 项.人物ID, 包ID: 项.包ID }
      })
    } else if (任务.状态 === '选择人物素材' && !Array.isArray(任务.人物素材选择)) {
      if (任务.执行中) 保存(任务, { 执行中: false })
      return { id, 执行中: false, 状态: 任务.状态 }
    }
    if (任务.状态 === '已完成' && !覆盖 && !打开人物素材选择 && 保留现有素材 !== false) return { id, 已完成: true }
    const 历史导出 = 成卡历史(任务)
    if (任务.文件.length) {
      const 批次 = 任务.导出批次 || '上一版候选'
      if (!历史导出.some(记录 => 记录.批次 === 批次)) 历史导出.push({ 批次, 旧版位置: !任务.导出批次,
        源版本: 任务.导出源版本 || null, 文件: 任务.文件 })
    }
    const 模型选择 = 任务.模型选择 === undefined ? (读模型选择?.() || null) : 任务.模型选择
    保存(任务, { ...素材更新, 执行中:true, 历史导出, 模型选择, 导出错误:{},
      ...(仅核人物覆盖 ? { 状态:'核对人物覆盖' } : { 文件:[], 导出批次:null, 导出源版本:null }),
      ...(补全当前作品 ? { 补全当前作品: true } : {}),
      ...(允许拟定制作参数 !== undefined ? { 允许拟定制作参数 } : {}),
      ...(允许拟补剧情通路 !== undefined ? { 允许拟补剧情通路 } : {}),
      ...(人物补缺模型 !== undefined ? { 人物补缺模型 } : {}),
      ...(覆盖 ? { 人物覆盖: 覆盖 } : {}),
      仅核人物覆盖: 仅核人物覆盖 || undefined,
      ...(作者破境补充 !== undefined ? { 作者破境补充 } : {}) })
    const 控制 = new AbortController()
    执行中.set(key, { 任务, 控制 })
    Promise.resolve().then(() => 按模型运行(模型选择, () => 编排(任务, 控制.signal))).catch(error => {
      保存(任务, { 错误: error.message, ...(仅核人物覆盖 ? { 状态:'人物覆盖待重试' } : {}) })
    }).finally(() => {
      try { 保存(任务, { 执行中: false }) } finally { 执行中.delete(key) }
    })
    return { id, 已运行: true, 执行中: true }
  }

  function 暂停人物覆盖(id) {
    const 活动 = 执行中.get(状态路径(id))
    const 任务 = 活动?.任务
    const 扫描 = 任务?.人物覆盖扫描
    if (!任务 || 任务.来源工程 !== 来源工程 || !['进行中', '暂停中'].includes(扫描?.状态)) {
      throw Error('原人物覆盖续批当前没有在运行')
    }
    if (扫描.状态 !== '暂停中') {
      保存(任务, { 人物覆盖扫描: { ...扫描, 状态: '暂停中', 说明: '作者已请求暂停',
        用时毫秒: Date.now() - Date.parse(扫描.开始) } })
      活动.控制.abort()
    }
    return { id, 已请求暂停: true }
  }

  async function 编排(任务, 信号) {
    保存(任务, { 错误: null })
    if (!任务.配置) {
      if (!推荐配置) throw new Error('工作室未接入 AI 玩法推荐')
      const 建议 = await 推荐配置({ 故事: 任务.故事, 玩法偏好: 任务.玩法偏好, 选项: 组合 })
      if (!建议?.理由?.trim() || !建议.作品配置) throw new Error('AI 没有返回可用的玩法推荐及理由')
      const 配置 = 选择作品配置('', 建议.作品配置)
      保存(任务, { 配置, 推荐理由: 建议.理由.trim().slice(0, 500),
        ...(配置.呈现 !== 'galgame' ? { 使用内置素材: undefined, 保留现有素材: undefined, 选用人物素材包: undefined } : {}),
        ...(!['generic', 'cultivation'].includes(配置.玩法) ? { 允许补充战斗设计: undefined, 首战确认: undefined } : {}) })
    }
    if (!任务.制卡故事) {
      let 制卡故事 = 任务.故事
      if (制卡故事.length < 200) {
        if (!扩写故事) throw new Error('工作室未接入短构想扩写')
        const 扩写 = String(await 扩写故事({ 构想: 制卡故事, 配置: 任务.配置, 玩法偏好: 任务.玩法偏好 }) || '').trim()
        制卡故事 += '\n\n' + 扩写
        if (!扩写 || 制卡故事.length < 200 || 制卡故事.length > 60_000) throw new Error('扩写结果不足或超过制卡长度')
      }
      保存(任务, { 制卡故事 })
    }
    const { 呈现, 玩法, 模板 } = 任务.配置
    const galgame = 呈现 === 'galgame'
    if (!任务.工程路径) {
      const 建 = await 可重复请求(() => 请求(地址, '/api/new-project', { 名字: 任务.工程, 作品配置: { 呈现, 玩法, 模板 }, 一键编排: 任务.id }))
      if (!建.路径 || basename(建.路径) !== 任务.工程) throw new Error('新工程回执身份不符')
      保存(任务, { 工程路径: 建.路径, 状态: '生成草稿' })
    }
    const 开 = await 请求(地址, '/api/open-project', { 名字: 任务.工程 })
    const 子地址 = 本机地址(开.地址 || 开.跳过去)
    const 身份 = async () => {
      const 目标 = await 请求(子地址, '/api/state')
      if (resolve(目标.project) !== resolve(任务.工程路径) ||
          resolve(目标.vault) !== resolve(任务.工程路径, 'vault')) throw new Error('新工程或设定仓身份已变化')
      return 目标
    }
    await 身份()
    const 工程作品 = JSON.parse(readFileSync(join(任务.工程路径, 'vault', '作品标识.json'), 'utf8'))
    if (工程作品.作品id !== 'eleckoi.work.v1:' + 任务.id) throw new Error('目标工程作品标识不属于此任务')
    const 阶段建议 = 字段 => async (阶段, 原稿, 获取) => {
      const 签名 = createHash('sha256').update(JSON.stringify(原稿)).digest('hex')
      const 批 = 任务[字段]?.[阶段]
      if (批?.签名 === 签名) return 批.建议
      保存(任务, { 正在处理: 阶段 })
      const 建议 = await 获取()
      保存(任务, { 正在处理: '', [字段]: { ...任务[字段], [阶段]: { 签名, 建议 } } })
      return 建议
    }
    const 读取实体清册 = () => typeof 生成原文实体 === 'function'
      ? 提取大世界实体({ 原文: 任务.故事, 配置: 任务.配置, 生成: 生成原文实体, 使用阶段: 阶段建议('实体阶段') })
      : null
    let 清册
    if (!任务.写入) {
      const 看草稿 = () => 可重复请求(() => 请求(子地址, '/api/ai/make-card'))
      let 草 = await 看草稿()
      if (草.故事 && 草.故事 !== 任务.制卡故事) throw new Error('新工程里有另一份成卡任务')
      if (呈现 === 'normal' && 任务.人物标签库?.length && !草.故事) {
        const { card, project, vault, revision } = await 请求(子地址, '/api/card')
        const 关系 = card.关系阶段表现 || {}
        const 日常 = 关系.日常 || {}
        // 只种一次。保留这之后作者在目标作品独立设定的词表。
        if (!Array.isArray(日常.标签库)) {
          await 请求(子地址, '/api/card', {
            card: { ...card, 关系阶段表现: { ...关系, 日常: { ...日常, 标签库: 任务.人物标签库 } } },
            expectedProject: project, expectedVault: vault, expectedRevision: revision
          })
        }
      }
      if (!草.故事 || (草.状态 !== 'running' && !草.批次计划?.length && !草.草稿)) {
        await 请求(子地址, '/api/ai/make-card', { 故事: 任务.制卡故事, galgame, 模型选择: 任务.模型选择 })
        草 = await 看草稿()
      }
      let 补跑 = false
      while (true) {
        if ((草.状态 === 'done' || (任务.状态 === '补草稿' && 草.状态 !== 'running')) && !草.剩余批次?.length && !草.跳过批次?.length && 草.草稿?.条目?.length) break
        if (草.状态 !== 'running') {
          if (补跑 || !草.可继续 || !草.剩余批次?.length) throw new Error(草.错 || '草稿批次未全部完成')
          await 请求(子地址, '/api/ai/make-card', { 继续: true, 模型选择: 任务.模型选择 })
          补跑 = true
        }
        await sleep(1800)
        草 = await 看草稿()
      }

      const 查格式 = () => 请求(子地址, '/api/ai/make-card-check', { 草稿: 草.草稿, galgame })
      const 有开场 = () => 草.草稿.开场白?.some?.(x => String(x?.正文 || '').trim())
      const 补齐结果 = {}
      if (!有开场()) {
        保存(任务, { 状态: '补草稿' })
        try {
          await 请求(子地址, '/api/ai/make-card-fill', { 类型: '开场白', 模型选择: 任务.模型选择 })
          草 = await 看草稿()
        } catch (error) { 补齐结果.开场白 = error.message }
      }
      let { 检查, 长卡 } = await 查格式()
      const 标题们 = 检查.逐条.filter(x => x.级别 === '红' && x.标题).map(x => x.标题)
      if (标题们.length) {
        保存(任务, { 状态: '补草稿' })
        try {
          await 请求(子地址, '/api/ai/make-card-redo', { 标题们 })
          草 = await 看草稿()
          ;({ 检查, 长卡 } = await 查格式())
        } catch (error) { 补齐结果.格式 = error.message }
      }
      const 缺项 = []
      if (检查.红 !== 0) 缺项.push('定向重做后仍有制卡格式红项')
      if (!有开场()) 缺项.push('补齐后仍没有实际开场正文')
      保存(任务, { 检查, 长卡, 补齐结果, 缺项, 状态: 缺项.length ? '草稿待补齐' : '写入工程' })
      if (缺项.length) return

      清册 = await 读取实体清册()
      const 待写草稿 = 合入大世界实体草稿(草.草稿, 清册)
      if (清册) {
        const { 检查: 合入检查 } = await 请求(子地址, '/api/ai/make-card-check', { 草稿: 待写草稿, galgame })
        if (合入检查.红) throw new Error('按原文补充实体后仍有格式红项，保留原草稿供作者核对')
      }
      const 写前 = await 身份()
      const 记录 = await 可重复请求(async () => {
        const 写入 = await 请求(子地址, '/api/ai/make-card-write', { 草稿: 待写草稿, 到哪: '当前工程',
          project: 写前.project, vault: 写前.vault, 一键编排: 任务.id, 原文题名: 一键原文题名(任务.故事) })
        if (写入.新工程 || 写入.工程 !== 任务.工程 || !写入.条目?.length) throw new Error('写入返回的工程或条目不符')
        const { 初始作者图, ...收据 } = 写入
        if (初始作者图) {
          await 请求(子地址, '/api/storymap', { project: 写前.project, vault: 写前.vault, ...初始作者图 })
        }
        return 收据
      })
      保存(任务, { 写入: 记录, 状态: '交付检查' })
    }

    const 当前 = await 身份()
    if (清册 === undefined && !任务.仅核人物覆盖 && (任务.补全当前作品 || 任务.实体阶段)) 清册 = await 读取实体清册()
    if (清册) {
      const 原文实体 = await 对账大世界作者实体({ 清册, 当前, 已绑定: 任务.人物覆盖绑定,
        请求: (route, data) => 请求(子地址, route, data) })
      保存(任务, { 原文实体 })
    }
    let 人物覆盖检查
    let 人物扫描终态
    if (任务.人物覆盖) {
      const 设置 = 任务.人物覆盖
      const 已绑定 = [...(任务.原文实体?.正式 || []).filter(x => x.类 === '人物'), ...(任务.人物覆盖绑定 || [])]
      const 工程范围 = { 设置, 已绑定, 当前, 请求: (route, data) => 请求(子地址, route, data) }
      const 明细 = 设置.按原文补齐 ? 提取作者人物明细(任务.故事) : null
      let 原文依据 = 汇合人物覆盖原文(任务.故事, 明细?.实体, 任务.人物覆盖原文, 任务.原文实体?.正式, 清册?.实体,
        ...Object.entries(任务.实体阶段 || {}).filter(([阶段]) => 阶段.startsWith('原文实体:') || 阶段.startsWith('人物覆盖候补:'))
          .map(([, 批]) => 批.建议?.实体))
      保存(任务, { 人物覆盖原文: 原文依据 })
      人物覆盖检查 = await 补齐人物覆盖登记({ ...工程范围, 原文依据 })
      if (!人物覆盖检查.完成 && 设置.按原文补齐 && typeof 生成原文实体 === 'function') {
        const 开始 = Date.now()
        保存(任务, { 人物覆盖扫描: { 状态: '进行中', 开始: new Date(开始).toISOString(),
          记录: 任务.人物覆盖扫描?.记录 || [] }, 人物覆盖检查 })
        const 进度 = (更新, 记录) => 保存(任务, { 人物覆盖扫描: { ...任务.人物覆盖扫描, ...更新,
          用时毫秒: Date.now() - 开始,
          ...(记录 ? { 记录: [...任务.人物覆盖扫描.记录, 记录].slice(-256) } : {}) } })
        try {
          人物扫描终态 = await 仅补人物覆盖原文({ 原文: 任务.故事, 配置: 任务.配置, 信号, 进度,
            读当前: () => ({ 原文依据, 报告: 人物覆盖检查 }),
            读阶段: 阶段 => 任务.实体阶段?.[阶段], 使用阶段: 阶段建议('实体阶段'), 生成: 生成原文实体,
            落段: async (实体, 记录, 已查) => {
              if (实体.length) {
                原文依据 = 汇合人物覆盖原文(任务.故事, 原文依据, 实体)
                保存(任务, { 人物覆盖原文: 原文依据 })
                人物覆盖检查 = await 补齐人物覆盖登记({ ...工程范围, 原文依据, 信号 })
                保存(任务, { 人物覆盖检查 })
              }
              进度({ 已查 }, 记录)
            } })
        } catch (error) {
          人物扫描终态 = 信号.aborted ? { 状态: '已暂停', 说明: '作者已暂停' }
            : { 状态: '待重试', 说明: error.message }
        }
        进度({ ...人物扫描终态, 当前段: null })
        人物覆盖检查.原文候补 = [人物扫描终态.说明]
      }
      if (明细?.核对.length) 人物覆盖检查.原文明细来源 = 明细.核对
      const 绑定 = new Map([...已绑定, ...人物覆盖检查.正式].map(x => [x.名, { 名:x.名, 词条ID:x.词条ID }]))
      保存(任务, { 人物覆盖检查, 人物覆盖绑定: [...绑定.values()] })
      if (['已暂停', '待重试'].includes(人物扫描终态?.状态)) {
        保存(任务, { 正在处理: '', 状态: 人物扫描终态.状态 === '已暂停' ? '人物覆盖已暂停' : '人物覆盖待重试' })
        return
      }
    }
    if (galgame && 任务.选用人物素材包 === true) {
      const 路线 = '/api/author-media-library'
      if (!Array.isArray(任务.人物素材选择)) {
        const 库 = await 请求(子地址, 路线)
        const 人物 = 库.本卡人物 || []
        const 包 = (库.人物素材包 || []).map(({ id, 名称, 作品, 来源, 成员 }) => ({ id, 名称, 作品, 来源, 张数: 成员.length }))
        保存(任务, { 人物素材候选: { 人物, 包 }, 状态: '选择人物素材' })
        return
      }
      if (任务.人物素材选择.length) 保存(任务, { 状态: '绑定人物素材' })
      for (const 项 of 任务.人物素材选择) {
        if (任务.人物素材回执?.some(原 => 原.人物ID === 项.人物ID && 原.包ID === 项.包ID)) continue
        const 库 = await 请求(子地址, 路线)
        if (!库.本卡人物.some(人 => 人.id === 项.人物ID) || !库.人物素材包.some(包 => 包.id === 项.包ID)) {
          throw new Error('人物或素材包已变化，请重新打开人物素材选择')
        }
        const 收 = await 请求(子地址, 路线, { ...项, 动作: '绑定人物素材包', 工程: 当前.project, 仓: 当前.vault, revision: 库.revision })
        保存(任务, { 人物素材回执: [...(任务.人物素材回执 || []), { ...项, 张数: 收.总数 }] })
      }
      保存(任务, { 状态: '交付检查' })
    }
    if (任务.补全当前作品) 保存(任务, { 状态: '补全现有工程' })
    const 交付前基准 = 任务.仅核人物覆盖 ? await 读交付源版本(await 身份()) : null
    if (任务.仅核人物覆盖 && !核对交付现稿) throw Error('当前工作室没有接通现稿交付核对')
    const 检查 = 任务.仅核人物覆盖 ? await 核对交付现稿({ 任务, 当前, 请求: (route, data) => 请求(子地址, route, data) }) : 交付检查 && await 交付检查({
      任务: { id: 任务.id, 配置: 任务.配置, 来源工程: 任务.来源工程, 图像附件: 任务.图像附件,
        故事: 任务.故事, 使用内置素材: 任务.使用内置素材, 允许补充战斗设计: 任务.允许补充战斗设计,
        首战确认: 任务.首战确认, 原文实体: 任务.原文实体, 补全当前作品: 任务.补全当前作品 === true,
        允许拟定制作参数: 任务.允许拟定制作参数 === true, 允许拟补剧情通路: 任务.允许拟补剧情通路 === true,
        作者破境补充: 任务.作者破境补充, 人物补缺模型: 任务.人物补缺模型,
        保留现有素材: 任务.保留现有素材 === true },
      当前, 请求: (route, data) => 请求(子地址, route, data),
      使用素材建议: 阶段建议('素材建议'), 使用模型阶段: 阶段建议('模型阶段'),
      读取待重试路径回件: () => 任务.交付检查?.路径?.完成 === false ? 任务.模型阶段?.普通原文路径?.建议 : null,
      读取待重试开放路径回件: () => {
        const 回件 = 任务.模型阶段?.普通路径可达性补齐?.建议
        return 任务.交付检查?.路径?.开放路线?.完成 === false &&
          回件?.允许拟补剧情通路 === (任务.允许拟补剧情通路 === true) ? 回件 : null
      },
      读取待重试核心路径回件: () => 任务.允许拟补剧情通路 === true && 任务.交付检查?.路径?.开放路线?.完成 === false
        ? 任务.模型阶段?.普通路径核心缺项续补?.建议 : null,
      读取原首战草稿: () => 任务.允许补充战斗设计 === true && 任务.模型阶段?.首战阵容?.建议?.HTTP === 200 &&
        任务.模型阶段.首战阵容.建议.结束原因 === 'stop' ? 任务.模型阶段.首战阵容.建议.正文 : null,
      读人物阶段: 阶段 => {
        if (!阶段.startsWith('大世界人物战斗设计:')) return null
        const 回件 = 任务.模型阶段?.[阶段]?.建议
        return 回件?.HTTP === 200 && 回件.结束原因 === 'stop' && Array.isArray(回件.正文?.人物) ? 回件.正文 : null
      },
    })
    const 媒体 = await 请求(子地址, '/api/media-manifest').catch(error => ({ 错误: error.message }))
    const 条目 = 媒体.清单?.条目 || []
    const 已登记 = 媒体.有 === true && 媒体.校验?.ok === true
    const 已绑定 = 已登记 ? 条目.filter(x => x.状态 !== '待绑定' && x.文件 && x.关联?.length).map(x => x.code) : []
    const 素材状态 = {
      状态: 媒体.错误 ? '登记不可读' : 已绑定.length ? '有已绑定记录' : 已登记 && 条目.length ? '已登记待绑定' : '尚无可用登记',
      已绑定, 记录数: 条目.length, 指纹: 媒体.指纹 || null,
    }
    const 缺项 = []
    const 覆盖交付基准 = 人物覆盖检查 ? (交付前基准 ?? await 读交付源版本(await 身份())) : null
    if (人物覆盖检查) {
      const 现稿 = await 身份()
      if (!Array.isArray(现稿.entries)) throw Error('交付时没有读到正式人物词条')
      const { 报告 } = 核对人物覆盖({ 设置: 任务.人物覆盖, 原文依据: 任务.人物覆盖原文,
        已绑定: 任务.人物覆盖绑定, 词条: 现稿.entries })
      保存(任务, { 人物覆盖检查: { ...报告, 原文明细来源: 人物覆盖检查.原文明细来源,
        原文候补: 人物覆盖检查.原文候补, 写入待确认: 人物覆盖检查.写入待确认 } })
      缺项.push(...报告.缺项.map(项 => '人物覆盖 · ' + 项))
    }
    if (检查?.素材?.完成 !== true) 缺项.push('尚未生成、绑定及校验实际素材')
    if (检查?.关系?.完成 !== true) 缺项.push('尚未写入及校验实际事件关系')
    if (检查?.现稿缺项?.length) 缺项.push(...检查.现稿缺项)
    const 需战斗配置 = 玩法 === 'cultivation' || 玩法 === 'generic'
    const 战斗缺项 = 检查?.战斗?.缺项 || []
    const 仅候补人物 = 检查?.战斗?.已确认首战?.通过 === true && 战斗缺项.length &&
      战斗缺项.every(项 => 项.项目 === '大世界人物战斗档')
    const 等战斗确认 = 需战斗配置 && 检查?.战斗?.完成 !== true && !仅候补人物
    if (仅候补人物) 缺项.push('部分人物正式战斗档仍待核对，首战与基础程序已经单独校验')
    const 等路线确认 = 需战斗配置 && (检查?.路径?.完成 === false || !!检查?.路径?.待补首战)
    if (等路线确认) 缺项.push(检查?.路径?.待补首战 || 检查?.路径?.说明 || '原文的玩家地图路线未通过正式保存和可达校验')
    if (检查?.路径?.开放路线?.缺项?.length) 缺项.push('部分地图条件及路线仍待核对，详见地图路线缺项')
    if (检查?.战斗?.经济?.缺项?.length) 缺项.push('部分原文工艺、功法或后继效果仍待作者核对，详见制作参数待核对')
    if (玩法 !== 'none' && 检查?.战斗?.完成 !== true) 缺项.push(检查?.战斗?.待作者确认阵容
      ? '首战阵容待作者确认。请在生成工程的「规则与玩法 → 战斗规则」确认我方和敌方，保存后继续本任务。'
      : 检查?.战斗?.待作者确认修仙
        ? '修仙教习或试炼待作者确认。请在「规则与玩法」打开修仙学招或造世界的突破关卡，按原文核对后继续本任务。'
        : 检查?.战斗?.待作者确认工艺
          ? '修仙配方、成品效果或商货待作者确认。请在生成工程的「战斗模组 → 五、物品与效果」核对配方、物品和商人，保存后继续本任务。'
          : 检查?.战斗?.战斗阶段?.some(项 => 项.缺项.length)
            ? '请在原工程核对战斗资料下列缺项，保存后继续本任务。'
            : '尚未校验该玩法的实际战斗内容')
    // 仅复用已通过消费端校验的回件，继续时重新请求未被接受的阶段。
    const 模型阶段 = { ...任务.模型阶段 }
    function 重取(名称) {
      if (任务.仅核人物覆盖) return
      for (const key of Object.keys(模型阶段)) {
        if (key === 名称 || key.startsWith(名称 + ':')) delete 模型阶段[key]
      }
    }
    const 战斗 = 检查?.战斗
    if (战斗?.待作者确认阵容 || (玩法 === 'pokemon' && 战斗?.完成 === false)) 重取('首战阵容')
    if (战斗?.待作者确认修仙) 重取('修仙原文提取')
    if (战斗?.待作者确认工艺) 重取('修仙工艺原文提取')
    if (检查?.关系?.完成 === false) 重取('剧情关系')
    for (const 项 of 战斗?.战斗阶段 || []) {
      if (!项.缺项?.length) continue
      if (项.名称 === '物品与装备') 重取('物品装备原文提取')
      if (项.名称 === '功法书') 重取('修仙功法书原文提取')
      if (项.名称 === '人物战斗档') 重取('人物战斗档')
      if (项.名称 === 'AI 补充战斗设计') {
        重取('AI首战设计')
        重取('AI人物战斗设计')
      }
    }
    const 设计依据 = [...(任务.设计依据 || [])]
    for (const 项 of 检查?.战斗?.战斗阶段 || []) {
      for (const 行 of 项.依据 || []) {
        if (['AI补充战斗设计', '作者首战确认'].includes(行.来源) && !设计依据.some(x => JSON.stringify(x) === JSON.stringify(行))) 设计依据.push(行)
      }
    }
    保存(任务, { 正在处理: '', 模型阶段, 设计依据, 缺项, 素材状态, 交付检查: 检查 || null, 状态: '导出候选' })
    const query = new URLSearchParams({ expectedProject: 当前.project, expectedVault: 当前.vault })
    const 产物 = [
      ...(!等战斗确认 && !等路线确认 ? [{ 文件: '玩家候选.png', 路线: '/api/export?format=png&' + query, 类型: 'image/png' }] : []),
      { 文件: '可编辑工程.zip', 路线: '/api/bundle?' + query, 类型: 'application/zip' },
    ]
    const 导出错误 = {}, 文件记录 = []
    let Gal关系可达
    const 导出批次 = randomUUID()
    const 本批目录 = join(根, 任务.id, 导出批次)
    mkdirSync(本批目录)
    const 导出源版本 = await 读交付源版本(当前)
    if (覆盖交付基准 !== null && 导出源版本 !== 覆盖交付基准) throw Error('核对到导出之间作者工程已变化，请重试同一任务')
    for (const { 文件, 路线, 类型 } of 产物) {
      try {
        await 身份()
        const 数据 = await 请求(子地址, 路线, undefined, 类型)
        await 身份()
        if (galgame && 文件 === '玩家候选.png' && 核对Gal玩家关系) {
          Gal关系可达 = await 核对Gal玩家关系(数据, 当前)
        }
        原子写成卡文件(join(本批目录, 文件), 数据)
        文件记录.push({ 文件, 字节: 数据.length, SHA256: createHash('sha256').update(数据).digest('hex') })
      } catch (error) { 导出错误[文件] = error.message }
    }
    if (await 读交付源版本(await 身份()) !== 导出源版本) {
      导出错误.源工程 = '导出期间作者数据已变化，请按当前版本重新导出'
      文件记录.length = 0
    }
    const 导出缺项 = 文件记录.length !== 产物.length
    if (导出缺项 && 任务.仅核人物覆盖) {
      保存(任务, { 导出错误, 状态:'人物覆盖待重试' })
      return
    }
    if (!导出缺项) 缺项.push(...(Gal关系可达?.阻断 || []).map(项 => 项.说明))
    保存(任务, { 导出批次, 导出源版本, 导出错误, 文件: 文件记录, 缺项,
      ...(galgame ? { Gal关系可达: 导出缺项 ? undefined : Gal关系可达 } : {}), 补全当前作品: undefined, 仅核人物覆盖: undefined,
      状态: 导出缺项 ? '导出缺项'
        : 等战斗确认 ? '作者工程已导出，待确认战斗后出玩家卡'
          : 等路线确认 ? '作者工程已导出，待确认地图后出玩家卡'
          : 缺项.length ? '已导出候选，交付未完成' : '已完成' })
  }

  function 恢复运行中() {
    for (const 项 of readdirSync(根, { withFileTypes: true })) {
      if (!项.isDirectory() || !/^[a-f0-9-]{36}$/.test(项.name)) continue
      try {
        const 任务 = 状态(项.name)
        if (!任务?.执行中 || 任务.来源工程 !== 来源工程) continue
        if (任务.人物覆盖扫描?.状态 === '暂停中') {
          保存(任务, { 执行中: false, 正在处理: '', 状态: '人物覆盖已暂停',
            人物覆盖扫描: { ...任务.人物覆盖扫描, 状态: '已暂停', 当前段: null } })
        } else 继续(项.name)
      } catch (error) {
        console.error('[一键成卡] 恢复任务失败', 项.name, error.message)
      }
    }
  }

  function 本机图像任务(id) {
    const 任务 = 状态(id)
    if (!任务 || 任务.来源工程 !== 来源工程) throw Object.assign(new Error('任务不属于当前作者工作室'), { status: 404 })
    return 任务
  }
  function 图像待办(id) { return 待返图像(本机图像任务(id)) }
  function 图像返还(id, 输入) {
    const 任务 = 本机图像任务(id)
    return 登记图像返还({
      任务, 输入, 输出目录: join(根, id, 'image-return'),
      执行中: 执行中.has(状态路径(id)), 保存, 继续
    })
  }
  return { 推荐, 开始, 状态, 继续, 暂停人物覆盖, 恢复运行中, 图像待办, 图像返还, 读取产物 }
}

