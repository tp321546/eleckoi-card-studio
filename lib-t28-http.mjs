/* T-28 · HTTP 适配层（不含路由注册、不启动服务）。
 *
 * server.mjs 只需在自己的请求分支里调用下面五个函数。它们统一返回
 * `{ status, body }`，不直接写 res，方便现有 json(res, status, body) 复用。
 *
 * 说明：登记表路径必须由调用方显式传入（`登记库路径`）。本批不替作者
 * 决定它放在哪个正式目录，也不在缺省时写任何文件。
 */
import { 取消, 登记, 列出 } from './lib-battle-pack-registry.mjs'
import {
  应用作品组合切换,
  创建作品工程,
  列出作品组合,
} from './lib-t28-composition-service.mjs'

function 失败(错误, 缺省状态 = 400) {
  const 码 = 错误 && 错误.code
  const 状态 = 码 === 'PROJECT_CHANGED' || 码 === 'VAULT_CHANGED' || 码 === 'TRANSACTION_BUSY' ? 409 :
    (码 === 'NO_ROOT' || 码 === 'NO_PROJECTS_ROOT' || 码 === 'NO_CODEC' || 码 === 'NO_DECODER' ? 500 : 缺省状态)
  const 体 = { ok: false, error: String((错误 && 错误.message) || 错误), code: 码 || null }
  /* T-28 接线补充：目录/创建校验在 TypeError 上挂了原 ID、原因与可用呈现。
     这些是作者界面显示“哪只包缺了/为什么不兼容”的具体信息，不能在 HTTP 层丢掉，
     否则会退化成“找不到”，作者只能猜。 */
  if (错误 && 错误.原ID !== undefined) 体.原ID = 错误.原ID
  if (错误 && 错误.原因 !== undefined) 体.原因 = 错误.原因
  if (错误 && 错误.可用呈现 !== undefined) 体.可用呈现 = 错误.可用呈现
  return { status: 状态, body: 体 }
}

function 读登记包(登记库路径) {
  if (!登记库路径) return []
  return 列出(登记库路径)
}

export function 目录响应({ 项目根, 登记库路径 = '', 模式 = null } = {}) {
  try {
    const 登记包 = 读登记包(登记库路径)
    return { status: 200, body: { ok: true, ...列出作品组合({ 项目根, 登记包, 模式 }) } }
  } catch (错误) {
    return 失败(错误)
  }
}

export function 登记响应({ 登记库路径 = '', 输入, 来源 = '作者登记' } = {}) {
  if (!登记库路径) {
    return { status: 501, body: { ok: false, error: '尚未决定战斗包登记表路径；本批不写默认位置' } }
  }
  try {
    const 结果 = 登记(登记库路径, 输入, { 来源 })
    return { status: 结果.ok ? 200 : 409, body: 结果 }
  } catch (错误) {
    return 失败(错误)
  }
}

export function 取消登记响应({ 登记库路径 = '', id } = {}) {
  if (!登记库路径) {
    return { status: 501, body: { ok: false, error: '尚未决定战斗包登记表路径；本批不写默认位置' } }
  }
  try {
    return { status: 200, body: 取消(登记库路径, id) }
  } catch (错误) {
    return 失败(错误)
  }
}

export function 切换响应({
  项目根,
  作品配置,
  当前工程,
  当前库,
  来源工程,
  来源库,
  登记库路径 = '',
  解码条目,
  编码条目,
} = {}) {
  try {
    const 登记包 = 读登记包(登记库路径)
    return {
      status: 200,
      body: 应用作品组合切换({
        项目根,
        作品配置,
        当前工程,
        当前库,
        来源工程,
        来源库,
        登记包,
        解码条目,
        编码条目,
      }),
    }
  } catch (错误) {
    return 失败(错误)
  }
}

export function 创建响应({
  projects根,
  名字,
  作品配置,
  作品标识,
  当前工程,
  当前库,
  来源工程,
  来源库,
  当前包 = [],
  登记库路径 = '',
  解码条目,
  编码条目,
  io,
} = {}) {
  try {
    const 登记包 = 读登记包(登记库路径)
    return {
      status: 200,
      body: 创建作品工程({
        projects根,
        名字,
        作品配置,
        作品标识,
        当前工程,
        当前库,
        来源工程,
        来源库,
        当前包,
        登记包,
        解码条目,
        编码条目,
        io,
      }),
    }
  } catch (错误) {
    return 失败(错误)
  }
}
