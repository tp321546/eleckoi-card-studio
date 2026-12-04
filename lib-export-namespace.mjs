/* ============================================================
   lib-export-namespace.mjs · 原生导出专用的「严格端口 + 随机命名空间」
   ------------------------------------------------------------
   背景（ELE-005 D-1/D-2）：
     · server.mjs 遇 EADDRINUSE 会静默换口 PORT+1..+20；
     · tools/导出原生样本.mjs 先 bind 探端口、关掉、再 spawn —— 有竞态。
     如果 7393 上正好是别人的工作台，导出器会先 POST /api/import 写进
     别人的工程，之后才靠 assert 报错。

   本模块只做纯判断（不碰磁盘、不起服务）：
     ① 命名空间：每次导出随机生成 32 位十六进制；严格模式只接受
        /_native_export/<nonce>/api/... —— 旧/别的实例根本不认这个路径，
        发过去的请求在它们那里是 404，不是可写的 /api/import；
     ② 严格模式配置：只有「未定义」命名空间才算没启用；显式空值/非法值
         一律拒绝。端口必须是规范十进制 1..65535，不许 0、空白、科学
         计数、十六进制或小数；
     ③ 启动错误决策：严格模式下端口不可用直接退出，绝不换口/复用实例。

   普通交互模式（没设 ELECKOI_NATIVE_EXPORT_NS）完全走原来的行为。
   ============================================================ */
import { randomBytes } from 'node:crypto'

export const 导出命名空间环境变量 = 'ELECKOI_NATIVE_EXPORT_NS'
export const 导出路由根 = '/_native_export'
const 命名空间格式 = /^[0-9a-f]{32}$/
const 前缀格式 = /^\/_native_export\/[0-9a-f]{32}$/

export function 导出命名空间合法(值) {
  return typeof 值 === 'string' && 命名空间格式.test(值)
}

export function 生成导出命名空间() {
  return randomBytes(16).toString('hex')
}

export function 导出请求前缀(命名空间) {
  if (!导出命名空间合法(命名空间)) throw new Error('导出命名空间不合法：' + JSON.stringify(命名空间))
  return 导出路由根 + '/' + 命名空间
}

/* 导出器只会调 /api/ 接口：不许相对路径、反斜杠、点段。
   查询串原样保留（/api/export?download=1 这类）。 */
export function 拼导出接口(前缀, 接口) {
  if (typeof 前缀 !== 'string' || !前缀格式.test(前缀)) {
    throw new Error('导出请求前缀不合法：' + JSON.stringify(前缀))
  }
  if (typeof 接口 !== 'string' || !接口.startsWith('/api/')) {
    throw new Error('导出器只允许调用 /api/ 接口：' + JSON.stringify(接口))
  }
  const u = new URL(接口, 'http://127.0.0.1')
  if (!u.pathname.startsWith('/api/') || u.pathname.includes('..') || u.pathname.includes('\\')) {
    throw new Error('导出接口路径不合法：' + JSON.stringify(接口))
  }
  return 前缀 + u.pathname + u.search
}

/* 严格模式的路由闸门：返回去掉前缀后的 /api/ 路径；否则给出拒绝状态。
   这个函数是纯的 —— server 只拿结果，不做别的判断。 */
export function 解析导出请求路径(前缀, pathname) {
  if (typeof 前缀 !== 'string' || !前缀格式.test(前缀)) {
    return { ok: false, 状态: 500, 错: '导出严格模式的前缀不合法' }
  }
  if (typeof pathname !== 'string' || !pathname.startsWith(前缀 + '/')) {
    return { ok: false, 状态: 403, 错: '导出严格模式：只接受本次随机命名空间下的请求' }
  }
  const 余 = pathname.slice(前缀.length)
  if (余.includes('..') || 余.includes('\\')) {
    return { ok: false, 状态: 403, 错: '导出严格模式：路径里不允许点段或反斜杠' }
  }
  if (!余.startsWith('/api/')) {
    return { ok: false, 状态: 403, 错: '导出严格模式：只接受 /api/ 接口' }
  }
  return { ok: true, 路径: 余 }
}

/* 严格模式的端口：只接受规范十进制整数 1..65535。
   '0'（随机端口）、' 7393'、'7393 '、'7e3'、'0x1ce1'、'07393'、'1.5'
   都不是作者写下的那个端口，必须拒绝 —— 否则严格模式会听在一个
   与导出器不同的端口上。 */
const 端口格式 = /^[1-9][0-9]*$/
export function 导出端口合法(值) {
  if (typeof 值 !== 'string' || !端口格式.test(值)) return false
  const 数 = Number(值)
  return Number.isSafeInteger(数) && 数 >= 1 && 数 <= 65535
}

export function 解析导出端口(值) {
  if (值 === undefined) {
    return { ok: false, 错: '严格模式必须显式给 PORT（不许落到默认端口）' }
  }
  if (!导出端口合法(值)) {
    return { ok: false, 错: '严格模式 PORT 必须是规范十进制整数 1..65535：' + JSON.stringify(值) }
  }
  return { ok: true, 值: Number(值) }
}

/* 从进程环境解析导出配置。
   只有「未定义」命名空间 = { 模式:false }（普通交互模式）。
   显式空值/非法命名空间、缺 PORT 或 PORT 不合法 = { 模式:true, 错 }，
   调用方必须启动即失败。 */
export function 解析导出配置(env) {
  const 原 = env && env[导出命名空间环境变量]
  if (原 === undefined) return { 模式: false, 命名空间: '', 前缀: '', 错: '' }
  if (!导出命名空间合法(原)) {
    return { 模式: true, 命名空间: '', 前缀: '', 错: '命名空间必须是 32 位小写十六进制（显式空值不等于未启用）：' + JSON.stringify(原) }
  }
  const 端口 = 解析导出端口(env.PORT)
  if (!端口.ok) {
    return { 模式: true, 命名空间: 原, 前缀: 导出请求前缀(原), 错: 端口.错 }
  }
  return { 模式: true, 命名空间: 原, 前缀: 导出请求前缀(原), 错: '' }
}

/* ============================================================
   **导出 IPC 父通道门禁（ELE-005 生命周期修复）。**
   ------------------------------------------------------------
   导出器用 stdio 的 ipc 通道持有服务；父进程被强杀时，通道会断，
   服务必须当场退出，不能留下孤儿监听端口。

   标志规则（故意不放宽）：
     · 未定义          = 旧的独立严格服务用法（真实 network-probe 还要用），
                         不要求 IPC，不改变现有启动行为；
     · '1'             = 本导出器启动的服务：必须是严格 nonce 模式，
                         且真实 IPC 已连接，否则在任何 bootstrap/写盘前拒绝；
     · 其它任何值      = 显式非法，启动即拒绝（空串也不等于“没设”）。
   ============================================================ */
export const 导出IPC环境变量 = 'ELECKOI_NATIVE_EXPORT_IPC'

export function 解析导出IPC标志(值) {
  if (值 === undefined) return { ok: true, 模式: false, 错: '' }
  if (值 === '1') return { ok: true, 模式: true, 错: '' }
  return { ok: false, 模式: true, 错: '只允许未定义或字符串 "1"（显式空值/其它值一律拒绝）：' + JSON.stringify(值) }
}

/* 运行事实由调用方传入，避免这个纯模块直接依赖 process。
   hasIpc: typeof process.send === 'function'
   connected: process.connected === true */
export function 导出IPC门禁(env, 运行 = {}) {
  const 标志 = 解析导出IPC标志(env && env[导出IPC环境变量])
  if (!标志.ok) return { ok: false, 模式: true, 退出码: 2, 错: '导出 IPC 标志不合法：' + 标志.错 }
  if (!标志.模式) return { ok: true, 模式: false, 退出码: 0, 错: '', 命名空间: '', 前缀: '' }

  const 配置 = 解析导出配置(env)
  if (!配置.模式) {
    return { ok: false, 模式: true, 退出码: 2, 错: '导出 IPC 模式必须同时设置 ' + 导出命名空间环境变量 + '（严格 nonce 模式）' }
  }
  if (配置.错) return { ok: false, 模式: true, 退出码: 2, 错: '导出 IPC 模式配置不合法：' + 配置.错 }
  if (运行.hasIpc !== true || 运行.connected !== true) {
    return { ok: false, 模式: true, 退出码: 3, 错: '导出 IPC 模式要求真实 IPC 通道已连接（父进程必须用 stdio ipc 启动）' }
  }
  return { ok: true, 模式: true, 退出码: 0, 错: '', 命名空间: 配置.命名空间, 前缀: 配置.前缀 }
}

/* 启动错误（listen error）的决策：
   普通模式保持原行为（EADDRINUSE 才换口，其它退出 1）；
   严格模式一律退出 2 —— 不试 PORT+1，也不复用同工程的别的实例。 */
export function 启动错误决策(导出模式, 错误码) {
  if (导出模式) return { 动作: '退出', 退出码: 2, 原因: '导出严格模式：端口不可用即失败' }
  if (错误码 !== 'EADDRINUSE') return { 动作: '退出', 退出码: 1, 原因: '启动失败' }
  return { 动作: '换口', 退出码: 0, 原因: '' }
}
