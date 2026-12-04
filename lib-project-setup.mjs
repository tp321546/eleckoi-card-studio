import { readFileSync } from 'node:fs'
import * as fs from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import vm from 'node:vm'
import {初始呈现格式} from './lib-initial-format.mjs'
import {初始玩法内容, 初始条目基线} from './lib-initial-gameplay.mjs'
import {新作品标识, 规范作品标识} from './lib-work-identity.mjs'
import {准备Gal默认配乐} from './lib-gal-default-music.mjs'

// 与浏览器读取同一份目录，服务端不相信客户端提交的组合。
const context = vm.createContext({ console })
context.window = context
context.global = context
vm.runInContext(readFileSync(new URL('./prototype/作品组合.js', import.meta.url), 'utf8'), context)
vm.runInContext(readFileSync(new URL('./prototype/制作区.js', import.meta.url), 'utf8'), context)
vm.runInContext(readFileSync(new URL('./prototype/模式选择.js', import.meta.url), 'utf8'), context)
/* T-28：目录里的「能不能跑」和「登记记录是否完整」直接复用既有校验，
   不在服务端再养第二套判据。两者都不依赖浏览器 DOM。 */
vm.runInContext(readFileSync(new URL('./prototype/战斗规则包.js', import.meta.url), 'utf8'), context)
vm.runInContext(readFileSync(new URL('./prototype/新建战斗包.js', import.meta.url), 'utf8'), context)
// 通用默认世界仍用现有「自由包」编译，不复制第二套战斗引擎。
vm.runInContext(readFileSync(new URL('./prototype/自由包.js', import.meta.url), 'utf8'), context)

/* 正式内置通用战斗的稳定 id。
   `玩法=generic` 不是 `custom:`，所以创建时不需要先造一张临时卡；
   `战斗模组.包` 只作身份，实际取包由 `世界` 现编译（不写 `包覆盖`，
   否则作者在「造世界」改完后会被旧整包覆盖）。 */
export const 内置通用包ID = 'generic_default'

let 通用默认世界缓存 = null
function 默认通用世界() {
  if (!通用默认世界缓存) {
    let 定义
    try {
      定义 = JSON.parse(readFileSync(new URL('./data/generic/世界定义.json', import.meta.url), 'utf8'))
    } catch (err) {
      throw new Error('读不到通用默认世界 data/generic/世界定义.json：' + String((err && err.message) || err))
    }
    if (!定义 || typeof 定义 !== 'object' || Array.isArray(定义)) throw new Error('通用默认世界不是对象')
    const 红 = (context.自由包.校验(定义) || []).filter(item => item && item.级别 === '红')
    if (红.length) throw new Error('通用默认世界校验失败：' + 红.map(item => item.话 || item.码).join('；'))
    const 包 = context.自由包.翻译(定义)
    if (!包 || !包.引擎 || !包.id) throw new Error('通用默认世界编译失败：编译结果不完整')
    通用默认世界缓存 = JSON.parse(JSON.stringify(定义))
  }
  return JSON.parse(JSON.stringify(通用默认世界缓存))
}

export function 解析创建配置(value, 来源 = []) {
  const result = context.作品组合.校验(value, 来源)
  if (!result.ok) {
    const 错误 = new TypeError(result.错误)
    错误.原ID = result.原ID
    错误.原因 = result.原因
    错误.可用呈现 = result.可用呈现
    throw 错误
  }
  return { ...result.配置, 初始化状态: '待初始化' }
}

/* 目录结果只给界面 / 接口需要的元数据，不把整包塞进响应。 */
export function 作品组合目录(来源 = []) {
  return JSON.parse(JSON.stringify(context.作品组合.目录(来源)))
}

export function 作品组合包(玩法, 来源 = []) {
  const 项 = context.作品组合.包(玩法, 来源)
  return 项 ? JSON.parse(JSON.stringify(项)) : null
}

// 自定义玩法在创建时取一份深拷草稿，之后修改来源列表不会影响工程。
function 取自定义草稿(配置, 来源) {
  const 玩法 = 配置 && 配置.玩法
  if (typeof 玩法 !== 'string' || !玩法.startsWith('custom:')) return null
  const 原id = 玩法.slice('custom:'.length)
  /* 用与下拉相同的目录取包：停用、缺依赖、同 ID 冲突、不可运行包
     在创建服务端也会被同一判据挡下，而不是只靠客户端少画一个选项。 */
  const 项 = context.作品组合.包(玩法, 来源)
  if (!原id || !项) throw new Error('未找到唯一可用的自定义玩法包：' + 玩法)
  const 草稿 = JSON.parse(JSON.stringify(项.记录))
  const 包 = 草稿.包
  if (!包 || typeof 包 !== 'object' || Array.isArray(包) || Object.keys(包).length === 0) throw new Error('自定义玩法包为空：' + 原id)
  return { 原id, 草稿 }
}

// 这里只建立作者实际可编辑的基础设置；格式词条、变量和前端生成仍须另行完成。
export function 创建基础内容(名字, value, 来源 = []) {
  const 配置 = 解析创建配置(value, 来源)
  const card = { format: 'eleckoi-card-studio/card', version: 1, name: 名字, portrait: '', note: '' }
  if (配置.呈现 !== 'pokemon') card.每轮剧情候选 = true
  const graph = { format: 'eleckoi-card-studio/storymap', version: 1,
    模式: 配置.呈现 === 'galgame' ? 'galgame' : 'normal', 起点: '', 时间轴: [], 节点: [], 连线: [] }
  if (配置.呈现 !== 'pokemon') {
    const 模板 = context.制作区.找模板(配置.模板)
    if (!模板 || 模板.卡型 !== 配置.呈现) throw new Error('作品模板与呈现方式不一致')
    card.输出窗口模式 = 模板.窗口
    card.制作区 = { 模板: 模板.id, 参数: context.制作区.默认参数(模板.id),
      确定: false, 时间: 0, 窗口: 模板.窗口, 记住的形态: {}, 参数提示: [],
      /* 作者选择的视觉样式名；与模板/参数分开存，旧卡缺失 = 随作品。 */
      界面样式: '随作品' }
  }
  if (配置.玩法 !== 'none') {
    const 自定义 = 取自定义草稿(配置, 来源)
    if (配置.玩法 === 'generic' && !自定义) {
      /* 正式通用战斗：只写世界，不写包覆盖。
         取包顺序是「包覆盖 > 世界 > 模组.包」；写包覆盖会让作者在造世界
         保存后的修改被旧的整包盖住。让 `自由包.翻译` 每次从世界现编译。 */
      card.战斗模组 = { 版本: 1, 模式: 'generic', 包: 内置通用包ID,
        世界: { 版本: 1, 定义: 默认通用世界(), 改于: Date.now() },
        启用: true, 队伍: [], 敌: [] }
    } else if (自定义) {
      // 自定义包必须保留真实草稿数组与覆盖对象，由 generic 规则引擎读取。
      card.战斗模组 = { 版本: 1, 模式: 'generic', 包: 自定义.原id, 自定义包: [自定义.草稿],
        包覆盖: 自定义.草稿.包, 启用: true, 队伍: [], 敌: [] }
    } else {
      const mode = context.模式选择.取(配置.玩法)
      if (!mode || !mode.规则包) throw new Error('作品玩法缺少规则包')
      // 不复制宝可梦默认配置到修仙，也不替作者生成示例队伍。
      card.战斗模组 = { 版本: 1, 模式: mode.id, 包: mode.规则包, 启用: true, 队伍: [], 敌: [] }
    }
  }
  return JSON.parse(JSON.stringify({ card, graph, 配置 }))
}

export function 创建工程骨架({ 父目录, 名字, 创建配置, 作品标识, 编码条目, 解码条目, 自定义包列表 = [], 包来源 = null }, io = fs) {
  const parent = resolve(父目录)
  const target = resolve(parent, 名字)
  if (!名字 || dirname(target) !== parent || target === parent) throw new TypeError('工程目录不合法')
  const 来源 = 包来源 !== null && 包来源 !== undefined ? 包来源 : 自定义包列表
  const 基础 = 创建配置 ? 创建基础内容(名字, 创建配置, 来源) : null
  const 格式条目 = 基础 && 编码条目 ? 初始呈现格式(基础.card, 基础.graph, 基础.配置) : []
  const 玩法 = 基础 && 编码条目 ? 初始玩法内容(基础.card, 基础.配置) : null
  if (玩法 && typeof 解码条目 !== 'function') throw new Error('玩法初始化缺少条目读回接口，未创建工程')
  const 条目们 = [...格式条目, ...(玩法 ? 玩法.entries : [])]
  const 格式文件 = 条目们.map(entry => {
    if (![entry.board, entry.sub, entry.short].every(value => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value))) throw new Error('初始条目目录无效')
    return ['entries/' + entry.board + '/' + entry.sub + '/' + entry.short + '.md', 编码条目(entry)]
  })
  if (格式条目.length) {
    基础.card.制作区.确定 = true
    基础.配置.已完成阶段 = ['基础配置', '呈现格式']
  }
  if (玩法) {
    基础.card.战斗模组.选项 = 玩法.options
    基础.card.战斗模组.环境 = 玩法.environment
    // 基线按真实写入文本的读取模型登记，包含规范化字段与工程相对路径。
    const 写后条目 = 格式文件.filter((file, index) => 条目们[index].mod === '战').map(([file, text]) => 解码条目(text, join('vault', file)))
    基础.card.战包基线 = 初始条目基线(写后条目)
    基础.配置.已完成阶段 = [...(基础.配置.已完成阶段 || ['基础配置']), '玩法规则与变量', '玩法显示正则']
  }
  io.mkdirSync(parent, { recursive: true })
  // 独占建立顶层目录，已有工程从不进入清理分支。
  const directories = ['vault', 'vault/entries', 'vault/params', 'vault/.trash', 'runtime', 'media']
  let 默认配乐 = null
  if (基础?.配置.呈现 === 'galgame') {
    for (const 文件 of ['素材登记.js', '媒体清单.js']) {
      if (!context[文件.replace('.js', '')]) vm.runInContext(readFileSync(new URL('./prototype/' + 文件, import.meta.url), 'utf8'), context)
    }
    默认配乐 = 准备Gal默认配乐(context.媒体清单)
    directories.push('vault/media')
  }
  for (const entry of 条目们) {
    for (const relative of ['vault/entries/' + entry.board, 'vault/entries/' + entry.board + '/' + entry.sub]) if (!directories.includes(relative)) directories.push(relative)
  }
  io.mkdirSync(target)
  const createdFiles = []
  let fd
  try {
    directories.forEach(relative => io.mkdirSync(join(target, relative)))
    // 作品标识是工程级持久身份：新建工程发一个，重开、导出、导入都沿用。
    const 标识路径 = join(target, 'vault', '作品标识.json')
    const 标识内容 = JSON.stringify(规范作品标识(作品标识) || 新作品标识(), null, 2) + '\n'
    fd = io.openSync(标识路径, 'wx')
    createdFiles.push(标识路径)
    io.writeFileSync(fd, 标识内容, 'utf8')
    io.closeSync(fd)
    fd = undefined
    if (io.readFileSync(标识路径, 'utf8') !== 标识内容) throw new Error('工程作品标识保存核对失败')
    if (基础) {
      const 数据文件 = [['card.json', 基础.card], ['storymap.json', 基础.graph], ...(玩法 ? [['variables.json', 玩法.vars], ['regex.json', 玩法.regex]] : []), ['creation.json', 基础.配置]]
      const 文件们 = [...格式文件, ...数据文件.map(([file, value]) => [file, JSON.stringify(value, null, 2)])]
      for (const [file, content] of 文件们) {
        const filePath = join(target, 'vault', file)
        fd = io.openSync(filePath, 'wx')
        createdFiles.push(filePath)
        io.writeFileSync(fd, content, 'utf8')
        io.closeSync(fd)
        fd = undefined
        if (io.readFileSync(filePath, 'utf8') !== content) throw new Error('工程基础内容保存核对失败：' + file)
      }
    }
    if (默认配乐) {
      const 文件们 = [...默认配乐.文件, ['vault/media/manifest.json', JSON.stringify(默认配乐.清单, null, 2)]]
      for (const [file, data] of 文件们) {
        const filePath = join(target, file)
        fd = io.openSync(filePath, 'wx')
        createdFiles.push(filePath)
        io.writeFileSync(fd, data)
        io.closeSync(fd)
        fd = undefined
      }
    }
    return target
  } catch (error) {
    if (fd !== undefined) { try { io.closeSync(fd) } catch {} }
    createdFiles.reverse().forEach(file => { try { io.unlinkSync(file) } catch {} })
    // 只移除本次创建的空目录，不递归清理；出现其它文件时保留现场。
    directories.slice().reverse().forEach(relative => { try { io.rmdirSync(join(target, relative)) } catch {} })
    try { io.rmdirSync(target) } catch {}
    if (io.existsSync(target)) error.message += '；工程目录有残留，已保留，请检查后重试'
    throw error
  }
}
