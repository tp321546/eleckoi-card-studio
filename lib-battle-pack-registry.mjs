/* T-28 · 已登记战斗包的最小持久化适配器。
 *
 * 这里不定义新的包格式：每条记录仍是「新建战斗包」导出/导入使用的
 * `eleckoi.custom-battle-pack` 草稿（id / 名 / 版本 / 基于 / 包 / 改动 / 解锁）。
 * 注册表只是把这些草稿装进一个显式路径的 JSON 文件，供创建与切换共用目录读取。
 *
 * 本批刻意不给默认路径、不扫描 projects/：存放位置与写权限属于需要作者/官方
 * 决定的数据约定。调用方必须传入 path；未决定前不会偷偷写任何正式目录。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export const 注册表格式 = 'eleckoi.battle-pack-registry'
export const 注册表版本 = 1
/* 内置玩法 / 内置规则包的身份，与 lib-project-composition.mjs 的判据保持同一集合。
   作者包不能用这些 id，否则目录和组合档案会把内置包误判成自定义包。 */
const 内置ID = new Set([
  'none', 'generic', 'generic_default',
  'cultivation', 'xiuxian_five_elements', 'battle-pack.cultivation.json',
  'pokemon', 'pokemon-official', 'battle-pack.pokemon.json',
  'magic', 'battle-pack.magic.json',
])
function 是内置ID(id) {
  const 键 = String(id).trim()
  return !!键 && (内置ID.has(键) || /^battle-pack\.[^.\\/]+\.json$/i.test(键))
}

function 文(值) { return 值 == null ? '' : String(值).trim() }
function 是数组(值) { return Array.isArray(值) }
function 是对象(值) { return !!值 && typeof 值 === 'object' && !是数组(值) }
function 非空对象(值) {
  return 是对象(值) && Object.keys(值).length > 0
}

function 稳定串(值) {
  if (值 === undefined) return 'null'
  if (值 === null || typeof 值 !== 'object') return JSON.stringify(值)
  if (是数组(值)) return '[' + 值.map(稳定串).join(',') + ']'
  return '{' + Object.keys(值).sort().map(键 =>
    JSON.stringify(键) + ':' + 稳定串(值[键])
  ).join(',') + '}'
}

export function 记录指纹(记录) {
  const 项 = 规范记录(记录)
  return createHash('sha256').update(稳定串({
    id: String(项.id),
    版本: 项.版本,
    基于: 项.基于,
    包: 项.包,
  })).digest('hex')
}

export function 规范记录(原, 选项 = {}) {
  const 原始 = 是对象(原) && 是对象(原.草稿) ? 原.草稿 : 原
  if (!是对象(原始)) throw new TypeError('战斗包登记记录必须是对象')
  const 包 = 是对象(原始.包) ? 原始.包 :
    (文(原始.格式) === 'eleckoi.battle-pack' ? 原始 : null)
  if (!非空对象(包)) throw new TypeError('战斗包登记记录缺少非空 包')
  const id = 原始.id !== undefined && 原始.id !== null && 原始.id !== ''
    ? 原始.id : 包.id
  if (id === undefined || id === null || id === '') throw new TypeError('战斗包登记记录缺少 id')
  if (typeof id !== 'string' && typeof id !== 'number') throw new TypeError('战斗包 id 必须是字符串或数字')
  if (typeof id === 'number' && !Number.isFinite(id)) throw new TypeError('战斗包 id 不是有限数字')
  if (是内置ID(id)) throw new TypeError('内置战斗包 id 不能登记为作者包：' + String(id))
  const 版本值 = 原始.版本 !== undefined ? 原始.版本 : 包.版本
  const 版本 = 版本值 === undefined || 版本值 === null || 版本值 === '' ? 1 : 版本值
  const 记录 = JSON.parse(JSON.stringify(原始))
  记录.id = id
  记录.名 = 文(原始.名) || 文(包.名) || String(id)
  记录.版本 = 版本
  记录.基于 = 文(原始.基于) || 文(包.基于)
  记录.包 = JSON.parse(JSON.stringify(包))
  记录.启用 = 原始.启用 !== false
  /* 来源由服务端传入时优先：登记表记录的是「服务端当前工程」，
     客户端草稿里的来源不能冒充。读取 / 写入不带选项时仍保留原记录来源。 */
  记录.来源 = 文(选项.来源) || 文(原始.来源) || '作者登记'
  记录.登记时间 = 文(原始.登记时间) || 文(选项.登记时间) || new Date().toISOString()
  return 记录
}

export function 解析登记输入(输入, 选项 = {}) {
  let 值 = 输入
  if (typeof 值 === 'string') {
    try { 值 = JSON.parse(值) } catch (err) {
      throw new TypeError('登记内容不是合法 JSON：' + String((err && err.message) || err))
    }
  }
  if (是数组(值)) return 值.map(项 => 规范记录(项, 选项))
  if (!是对象(值)) throw new TypeError('登记内容必须是对象、数组或 JSON 文本')
  if (值.类型 === 'eleckoi.custom-battle-pack' && 是对象(值.草稿)) {
    return [规范记录(值.草稿, 选项)]
  }
  if (值.格式 === 注册表格式 && 是数组(值.包)) {
    return 值.包.map(项 => 规范记录(项, 选项))
  }
  if (是数组(值.包)) return 值.包.map(项 => 规范记录(项, 选项))
  return [规范记录(值, 选项)]
}

export function 空注册表() {
  return { 格式: 注册表格式, 版本: 注册表版本, 包: [] }
}

export function 读取(路径) {
  const 文件 = resolve(文(路径))
  if (!文(路径)) throw new TypeError('读取战斗包登记表需要显式 path')
  if (!existsSync(文件)) return 空注册表()
  let 原
  try { 原 = JSON.parse(readFileSync(文件, 'utf8')) } catch (err) {
    throw new TypeError('战斗包登记表不是合法 JSON：' + String((err && err.message) || err))
  }
  const 列表 = 是数组(原) ? 原 : (是对象(原) && 是数组(原.包) ? 原.包 : [原])
  if (!是数组(列表)) throw new TypeError('战斗包登记表缺少 包 数组')
  return {
    格式: 注册表格式,
    版本: 注册表版本,
    包: 列表.map((项, i) => {
      try { return 规范记录(项) } catch (err) {
        throw new TypeError('战斗包登记表第 ' + (i + 1) + ' 条无效：' + String((err && err.message) || err))
      }
    }),
  }
}

export function 写入(路径, 记录们) {
  if (!文(路径)) throw new TypeError('写入战斗包登记表需要显式 path')
  const 文件 = resolve(文(路径))
  const 列表 = (是数组(记录们) ? 记录们 : []).map(项 => 规范记录(项))
  const 文本 = JSON.stringify({ 格式: 注册表格式, 版本: 注册表版本, 包: 列表 }, null, 2) + '\n'
  mkdirSync(dirname(文件), { recursive: true })
  const 临时 = 文件 + '.' + process.pid + '.' + Date.now() + '.tmp'
  try {
    writeFileSync(临时, 文本, { encoding: 'utf8', flag: 'wx' })
    renameSync(临时, 文件)
  } finally {
    if (existsSync(临时)) {
      try { unlinkSync(临时) } catch {}
    }
  }
  return { ok: true, 数量: 列表.length, 路径: 文件 }
}

export function 列出(路径) {
  return 读取(路径).包
}

export function 登记(路径, 输入, 选项 = {}) {
  const 新记录们 = 解析登记输入(输入, 选项)
  const 注册表 = 读取(路径)
  const 结果 = []
  for (const 新 of 新记录们) {
    const 旧 = 注册表.包.find(项 => String(项.id) === String(新.id))
    if (!旧) {
      注册表.包.push(新)
      结果.push({ id: 新.id, 新增: true, 覆盖: false })
      continue
    }
    if (记录指纹(旧) !== 记录指纹(新)) {
      const 话 = '同 ID 的已登记包内容或版本不同，请先在包管理入口解决冲突'
      return {
        ok: false,
        冲突: true,
        conflict: true,
        code: 'ID_CONFLICT',
        id: 新.id,
        现有: { 名: 旧.名, 版本: 旧.版本, 基于: 旧.基于, 来源: 旧.来源 },
        新: { 名: 新.名, 版本: 新.版本, 基于: 新.基于, 来源: 新.来源 },
        error: 话,
        话,
      }
    }
    const 位 = 注册表.包.indexOf(旧)
    /* 同 ID 同内容只更新元数据（启用 / 名称等）：来源保留第一次登记的身份。
       真正换包必须显式新版本并走冲突判据，不能靠重登记改掉原包身份。 */
    if (文(旧.来源)) 新.来源 = 旧.来源
    注册表.包[位] = 新
    结果.push({ id: 新.id, 新增: false, 覆盖: true })
  }
  写入(路径, 注册表.包)
  return { ok: true, 结果, 数量: 注册表.包.length, 路径: resolve(文(路径)) }
}

export function 取消(路径, id) {
  const 注册表 = 读取(路径)
  const 前 = 注册表.包.length
  注册表.包 = 注册表.包.filter(项 => String(项.id) !== String(id))
  const 删了 = 前 - 注册表.包.length
  if (删了) 写入(路径, 注册表.包)
  return { ok: 删了 > 0, 删了, 数量: 注册表.包.length }
}
