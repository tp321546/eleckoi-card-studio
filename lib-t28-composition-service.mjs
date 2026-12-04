/* T-28 · 创建作品 / 更换作品组合的非 UI 服务层。
 *
 * 目标只有一个：让「创建」和「切换」共用同一份目录与同一份服务端预检，
 * 并把现存工程的两步切换收敛成一次文件事务：
 *   - 组合计划来自 lib-project-composition.mjs（先算完整结果，不写盘）；
 *   - 落盘来自 lib-project-composition-storage.mjs（先写 journal，失败回滚）。
 *
 * 本模块不启动 HTTP、不碰 DOM、不跑测试；server 路由只需把现有
 * parseEntryFile / entryToModel / modelToData / serializeEntry 作为回调传进来。
 */
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { 创建工程骨架, 作品组合包, 作品组合目录 } from './lib-project-setup.mjs'
import {
  当前工程包清单,
  计划作品配置,
} from './lib-project-composition.mjs'
import {
  恢复未完成组合事务,
  保存作品组合计划,
  读取作品组合快照,
} from './lib-project-composition-storage.mjs'

export class T28服务错误 extends Error {
  constructor(消息, 码 = 'T28_ERROR') {
    super(消息)
    this.name = 'T28服务错误'
    this.code = 码
  }
}

function 文(值) { return 值 == null ? '' : String(值).trim() }

function 检查归属({ 当前工程, 当前库, 来源工程, 来源库 } = {}) {
  if (来源工程 !== undefined && 来源工程 !== null && String(来源工程) !== String(当前工程)) {
    throw new T28服务错误('当前工程已切换，请回到原工程后重新发起', 'PROJECT_CHANGED')
  }
  if (来源库 !== undefined && 来源库 !== null && String(来源库) !== String(当前库)) {
    throw new T28服务错误('当前内容库已切换，请回到原工程后重新发起', 'VAULT_CHANGED')
  }
}

function 读取JSON文件(路径, 缺省) {
  if (!existsSync(路径)) return 缺省
  try { return JSON.parse(readFileSync(路径, 'utf8')) } catch (err) {
    throw new T28服务错误('读不出工程文件 ' + 路径 + '：' + String((err && err.message) || err), 'PROJECT_FILE')
  }
}

/* 只读当前工程的 card.json 与组合档案，得到「当前工程自己的包」。
   已登记包由调用方从显式注册表路径读取，绝不在这里扫 projects/。 */
export function 读取当前工程包(项目根) {
  const vault = join(resolve(项目根), 'vault')
  const card = 读取JSON文件(join(vault, 'card.json'), null)
  const archive = 读取JSON文件(join(vault, 'composition-profiles.json'), null)
  return 当前工程包清单(card, archive)
}

export function 列出作品组合({ 项目根, 当前包, 登记包 = [], 模式 = null } = {}) {
  const 来源 = {
    当前包: 当前包 !== undefined ? 当前包 : (项目根 ? 读取当前工程包(项目根) : []),
    登记包,
    ...(模式 ? { 模式 } : {}),
  }
  return 作品组合目录(来源)
}

export function 读取条目行(项目根, 解码条目) {
  const root = resolve(项目根)
  const vault = join(root, 'vault')
  const entries = join(vault, 'entries')
  if (!existsSync(entries)) throw new T28服务错误('工程没有 vault/entries，不能读取条目', 'NO_ENTRIES')
  if (typeof 解码条目 !== 'function') throw new T28服务错误('缺少条目解码回调', 'NO_DECODER')

  const 行 = []
  function 走(目录) {
    for (const 名 of readdirSync(目录)) {
      const 全 = join(目录, 名)
      const 状 = lstatSync(全)
      if (状.isSymbolicLink()) throw new T28服务错误('条目目录不能包含符号链接：' + 全, 'SYMLINK')
      if (状.isDirectory()) { 走(全); continue }
      if (!状.isFile() || !名.endsWith('.md')) continue
      const 文本 = readFileSync(全, 'utf8')
      const 相对 = relative(vault, 全).split(sep).join('/')
      if (!/^entries\/[^/]+\/[^/]+\/[^/]+\.md$/.test(相对)) {
        throw new T28服务错误('条目路径不在 entries/<板>/<子板>/<文件>.md：' + 相对, 'BAD_ENTRY_PATH')
      }
      const 解 = 解码条目(文本, 相对)
      const 项 = 解 && 解.entry ? 解 : { entry: 解, path: 相对, text: 文本 }
      if (!项 || !项.entry || typeof 项.entry !== 'object' ||
          !项.entry.id || !项.entry.board || !项.entry.sub || !项.entry.short) {
        throw new T28服务错误('条目解码结果缺少 id/board/sub/short：' + 相对, 'BAD_ENTRY')
      }
      行.push({
        entry: 项.entry,
        path: 项.path || 相对,
        text: typeof 项.text === 'string' ? 项.text : 文本,
      })
    }
  }
  走(entries)
  行.sort((a, b) => a.path.localeCompare(b.path))
  return 行
}

/* 切换：读快照 → 算完整计划 → 一次事务落盘。
   失败发生在算计划阶段时一个字节都不写；失败发生在落盘阶段时由 storage
   的 journal 回滚。调用方不需要（也不应该）再分两步调 设卡类型 / 切玩法。 */
export function 应用作品组合切换({
  项目根,
  作品配置,
  当前工程,
  当前库,
  来源工程,
  来源库,
  登记包 = [],
  解码条目,
  编码条目,
}) {
  检查归属({ 当前工程, 当前库, 来源工程, 来源库 })
  if (!文(项目根)) throw new T28服务错误('缺少工程根目录', 'NO_ROOT')
  if (!作品配置 || typeof 作品配置 !== 'object' || Array.isArray(作品配置)) {
    throw new T28服务错误('作品配置必须是对象', 'BAD_COMPOSITION')
  }
  if (typeof 编码条目 !== 'function') throw new T28服务错误('缺少条目编码回调', 'NO_ENCODER')

  const root = resolve(项目根)
  const vault = join(root, 'vault')
  if (!恢复未完成组合事务(root) || !恢复未完成组合事务(vault)) {
    throw new T28服务错误('工程有另一个进程未完成的作品组合事务，请稍后重试', 'TRANSACTION_BUSY')
  }
  const entries = 读取条目行(root, 解码条目)
  const snapshot = 读取作品组合快照(vault, entries)
  const 计划结果 = 计划作品配置({
    ...snapshot,
    登记包: Array.isArray(登记包) ? 登记包 : [],
  }, 作品配置, 编码条目)

  if (!计划结果.changed) {
    return { ok: true, changed: false, 当前: 计划结果.计划.当前, 目标: 计划结果.计划.目标 }
  }
  保存作品组合计划(vault, snapshot, 计划结果)
  return {
    ok: true,
    changed: true,
    当前: 计划结果.计划.当前,
    目标: 计划结果.计划.目标,
    暂存: 计划结果.计划.暂存,
    恢复: 计划结果.计划.恢复,
    提醒: 计划结果.计划.提醒,
  }
}

/* 创建：目录预检与切换共用 作品组合；已登记包只从调用方传入的列表取。
   传入 source 身份时先核对，防止表单打开后工程/库已切换。 */
export function 创建作品工程({
  projects根,
  名字,
  作品配置,
  作品标识,
  当前工程,
  当前库,
  来源工程,
  来源库,
  当前包 = [],
  登记包 = [],
  编码条目,
  解码条目,
  io,
}) {
  检查归属({ 当前工程, 当前库, 来源工程, 来源库 })
  if (!文(projects根)) throw new T28服务错误('缺少 projects 根目录', 'NO_PROJECTS_ROOT')
  if (!文(名字)) throw new T28服务错误('缺少作品名称', 'NO_NAME')
  if (typeof 编码条目 !== 'function' || typeof 解码条目 !== 'function') {
    throw new T28服务错误('创建工程需要条目编码与解码回调', 'NO_CODEC')
  }
  const 来源 = {
    当前包: Array.isArray(当前包) ? 当前包 : [],
    登记包: Array.isArray(登记包) ? 登记包 : [],
  }
  const 目标包 = 作品配置 && typeof 作品配置.玩法 === 'string' &&
    作品配置.玩法.startsWith('custom:') ? 作品组合包(作品配置.玩法, 来源) : null
  const 路径 = 创建工程骨架({
    父目录: projects根,
    名字,
    创建配置: 作品配置,
    作品标识,
    包来源: 来源,
    编码条目,
    解码条目,
    ...(io ? { io } : {}),
  })
  return {
    ok: true,
    路径,
    目标包: 目标包 ? {
      id: 目标包.id,
      名: 目标包.名,
      版本: 目标包.版本,
      来源: 目标包.来源,
      来源名: 目标包.来源名,
    } : null,
  }
}
