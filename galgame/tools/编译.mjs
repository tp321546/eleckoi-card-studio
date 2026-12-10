/**
 * galgame 编译器（G1 管线）
 * ----------------------------------------------------------------
 * 输入：工程目录下的 规格.json / 候选池.json / graph.json / 映射.json（可选）
 * 输出：卡（eleckoi.character-card v1）/ 页面用图 / 素材清单 / 编译报告
 *
 * 三条硬规矩：
 *   ① 单向：图 + 候选池 -> 卡；卡里的东西不许反过来改图
 *   ② 幂等：所有 id 由「类型 + 归一化标题」算出；时间戳只来自 graph.updated_at
 *      （所以同一份输入编译两次，字节完全一致）
 *   ③ 人工覆盖优先：映射.json 里标了 人工覆盖 的条目，编译时跳过并写进报告
 *
 * 用法：node 编译.mjs <工程目录> [--写出 <卡.json>] [--页面图 <json>] [--素材 <json>]
 */
import { 编译Gal默认配乐 } from '../../lib-gal-default-music.mjs'
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, statSync, copyFileSync, renameSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createContext, runInContext } from 'node:vm'
import { 图适配 } from './图适配.mjs'
import { Gal作者关系声明 } from '../../tools/Galgame玩家身份.mjs'
import '../../prototype/战斗模组判据.js'
import '../../prototype/演出素材.js'
import { 补作者变量, 页面支线节点字段, 页面支线连线字段 } from './支线序列化.mjs'
import { 节点声明 } from './节点声明.mjs'
/* T36 远程对话：复用关系阶段注入范围的既有正常化。
   同工程（galgame前端项目/tools）与插件工作室（工作室/galgame/tools）里
   这份 lib 都在上两级，静态导入两边都成立；不另抄一份判据。 */
import { relationStageScopeOf, relationStageNodes } from '../../lib-galgame-stage-inject.mjs'
import { 精简Schema代码, 评估注意力与Token体检 } from '../../lib-token-budget.mjs'
import { 读内置语音包, 匹配角色声型 } from '../../lib-tts-gateway.mjs'
import { join, dirname, resolve, basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const STUDIO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/* 上下限的唯一真源在 prototype/engine.js —— 这里只把桥引进来（别再写第二份） */
import * as 引擎 from './引擎桥.mjs'

/* 「每章次数」的数字**唯一真源**在 数值模型.mjs —— 这里只把常量引进来，不在本文件写第二份。
   （tools/测试.mjs ⑩ 会拿规格文档原文与这份常量交叉核对，把数字改错就报红。） */
import { 常量 as 数值常量 } from '../数值模型.mjs'

function 编译亲近边界(关系, 图, 定义, 变量们) {
  if (!Array.isArray(关系?.亲密边界?.情境) || !关系.亲密边界.情境.length) return null
  const 主路径 = join(import.meta.dirname, '亲近边界.js')
  const 心防路径 = join(import.meta.dirname, '..', '..', 'prototype', '心防.js')
  const 上下文 = createContext({})
  上下文.window = 上下文
  for (const 文件 of [主路径, 心防路径]) runInContext(readFileSync(文件, 'utf8'), 上下文, { filename: 文件 })
  const { Gal亲近边界: API, 心防 } = 上下文
  const 规则 = API.编译(关系, 图, 定义, 变量们, 数值常量.阶段.map(({ 名, 起 }) => ({ 名, 起 })),
    { 地板: 心防.默认选项.深度地板, 上限: 心防.档上限 })
  const 开场们 = new Set([图.起点, ...Object.values(图.事件开场 || {})])
  if (规则.声明节点.some(id => 开场们.has(id))) throw new Error('亲近事件或后果应绑定专用节点，不能绑定开场。')
  for (const { 对象 } of Object.values(规则.事件)) {
    const 名 = 对象 ? '厌恶_' + 对象 : ''
    if (名 && !变量们.some(v => v.名 === 名)) {
      变量们.push({ id: 'v-' + 名, 名, 值类型: 'number', 初值: 0, 最小: 0, 最大: 100,
        说明: '程序由已完成的边界事件结算。' })
    }
  }
  return { 规则 }
}

function 编译表白(关系, 图, 定义) {
  const 配置 = 关系?.表白
  if (!配置 || typeof 配置 !== 'object' || Array.isArray(配置)) return null
  const 角色们 = 关系.角色 || {}
  const 节点表 = new Map((图.节点 || []).map(n => [n.id, n]))
  const 结果 = Object.create(null)
  for (const [id, 项] of Object.entries(配置)) {
    const 角色 = 项?.角色
    const 名 = Object.hasOwn(角色们, 角色) && (角色们[角色].显示名 || 角色)
    const 前件 = 图.事件信号编号表?.[项?.私线]
    const 场所 = Array.isArray(项?.场所) ? [...new Set(项.场所.filter(x => typeof x === 'string' && x.trim()))] : []
    if (!名 || !定义[id] || !定义[项.私线] || !Number.isSafeInteger(前件) || 项.私线 === id ||
        !节点表.has(id) || id === 图.起点 || !场所.length) continue
    const 接受演法 = typeof 项.接受演法 === 'string' ? 项.接受演法.trim() : ''
    const 邀约原句 = typeof 项.邀约原句 === 'string' ? 项.邀约原句.trim() : ''
    结果[id] = { 角色, 名, 前件, 场所, 曲: typeof 项.曲 === 'string' ? 项.曲 : '',
      邀约原句: 邀约原句.length <= 80 && !/[<>\r\n]/.test(邀约原句) ? 邀约原句 : '',
      接受演法: 接受演法.length <= 48 && !/[<>\r\n]/.test(接受演法) ? 接受演法 : '' }
  }
  if (!Object.keys(结果).length) return null
  const 知心 = 数值常量.阶段.find(x => x.名 === '知心')
  if (!知心) return null
  const 心防路径 = join(import.meta.dirname, '..', '..', 'prototype', '心防.js')
  const 上下文 = createContext({})
  上下文.window = 上下文
  runInContext(readFileSync(心防路径, 'utf8'), 上下文, { filename: 心防路径 })
  return { 项: 结果, 好感下限: 知心.起,
    心墙上限: 关系.心墙压档 !== false ? 上下文.心防.上限('知心') : null }
}

function 导出开场标签(阶段, 节点们) {
  if (阶段?.日常?.启用 !== true) return null
  const 沙箱 = { console }
  沙箱.window = 沙箱
  const 上下文 = createContext(沙箱)
  for (const 名 of ['标签规范.js', '关系阶段.js']) {
    const 文件 = join(import.meta.dirname, '..', '..', 'prototype', 名)
    runInContext(readFileSync(文件, 'utf8'), 上下文, { filename: 名 })
  }
  const API = 沙箱.关系阶段
  const 日常 = API.规范日常(阶段.日常)
  const 人物 = new Set(节点们.flatMap(n => [
    ...(Array.isArray(n.人物) ? n.人物 : []).map(x => x?.角色 || x?.名 || x),
    ...(Array.isArray(n.远程对话) ? n.远程对话 : [])
  ]))
  const 角色 = Object.fromEntries(Object.entries(阶段.角色 || {})
    .filter(([名, r]) => 人物.has(名) || 人物.has(r?.显示名))
    .map(([名, r]) => [名, [...new Set(API.归标签(r?.标签))]]))
  const 本卡标签 = new Set(Object.values(角色).flat())
  const 是实配对 = ([a, b, 强度]) => 强度 > 0 && (本卡标签.has(a) || 本卡标签.has(b))
  const 契合 = 日常.契合.filter(是实配对), 冲突 = 日常.冲突.filter(是实配对)
  const 配对 = [...契合, ...冲突]
  const 可选 = API.主角可选(日常).filter(t => 配对.some(([a, b]) =>
    (t === a && 本卡标签.has(b)) || (t === b && 本卡标签.has(a))))
  const 默认 = 日常.主角标签.filter(t => 可选.includes(t)).slice(0, 日常.主角标签数)
  return { 可选, 上限: 日常.主角标签数, 默认, 契合, 冲突, 角色 }
}

/* ============================================================
   素材登记（P2 素材中心）—— 唯一真源在 prototype/素材登记.js
   ------------------------------------------------------------
   为什么不直接 import：根 package.json 是 type: module，那份文件在
   Node 眼里是 ESM、在浏览器里是经典脚本（和 engine.js 一模一样）——
   照 tools/引擎桥.mjs 的办法用 vm 跑一遍把接口取出来，逻辑只留一份。
   找不到那份文件（插件副本没同步）**不许崩**：退回「只用图.素材」的老行为，
   并在报告里说清楚。
   ============================================================ */
const 素材登记路径 = join(import.meta.dirname, '..', '..', 'prototype', '素材登记.js')
let 素材登记 = null, 素材登记哪来的 = ''
try {
  const 沙箱 = { console, Math, JSON, Number, String, Boolean, Array, Object, isFinite, isNaN, RegExp, Date, parseInt, parseFloat, Set, Map, Error, TypeError }
  沙箱.globalThis = 沙箱; 沙箱.window = 沙箱
  runInContext(readFileSync(素材登记路径, 'utf8'), createContext(沙箱), { filename: '素材登记.js' })
  素材登记 = 沙箱.素材登记 || null
  素材登记哪来的 = 素材登记 ? 'prototype/素材登记.js' : '素材登记.js 跑了但没挂 window.素材登记'
} catch (e) { 素材登记 = null; 素材登记哪来的 = '没读到：' + String((e && e.message) || e) }

/* ============================================================
   媒体 manifest（P25）—— 唯一真源在 prototype/媒体清单.js
   ------------------------------------------------------------
   同一个 vm 桥的办法（见上面素材登记那段）：经典脚本 + window.素材登记。
   媒体清单.js 依赖 素材登记.js 的用途解析/安全名，所以**同一个沙箱里先跑它**。
   读不到时不要崩：退回「没有媒体库」的老行为，并在报告里说清楚。
   ============================================================ */
const 媒体清单路径 = join(import.meta.dirname, '..', '..', 'prototype', '媒体清单.js')
let 媒体清单 = null, 媒体清单哪来的 = ''
try {
  const 沙箱 = { console, Math, JSON, Number, String, Boolean, Array, Object, isFinite, isNaN, RegExp, Date, parseInt, parseFloat, Set, Map, Error, TypeError }
  沙箱.globalThis = 沙箱; 沙箱.window = 沙箱
  const 上下文 = createContext(沙箱)
  runInContext(readFileSync(素材登记路径, 'utf8'), 上下文, { filename: '素材登记.js' })
  runInContext(readFileSync(join(import.meta.dirname, '..', '..', 'prototype', '战斗模组判据.js'), 'utf8'), 上下文, { filename: '战斗模组判据.js' })
  runInContext(readFileSync(媒体清单路径, 'utf8'), 上下文, { filename: '媒体清单.js' })
  媒体清单 = 沙箱.媒体清单 || null
  媒体清单哪来的 = 媒体清单 ? 'prototype/媒体清单.js' : '媒体清单.js 跑了但没挂 window.媒体清单'
} catch (e) { 媒体清单 = null; 媒体清单哪来的 = '没读到：' + String((e && e.message) || e) }

/* ============================================================
   AI Galgame 自动背景配置 —— 与作者工作台共用 prototype 那一份纯函数。
   只在 card.json 真有「自动背景」时导出；没有配置的老工程不添玩家字段。
   ============================================================ */
const 自动背景配置路径 = join(import.meta.dirname, '..', '..', 'prototype', '自动背景配置.js')
let 自动背景配置 = null, 自动背景配置哪来的 = ''
try {
  const 沙箱 = { console, Math, JSON, Number, String, Boolean, Array, Object, isFinite, isNaN, RegExp, Date, parseInt, parseFloat, Set, Map, Error, TypeError }
  沙箱.globalThis = 沙箱; 沙箱.window = 沙箱
  runInContext(readFileSync(自动背景配置路径, 'utf8'), createContext(沙箱), { filename: '自动背景配置.js' })
  自动背景配置 = 沙箱.自动背景配置 || null
  自动背景配置哪来的 = 自动背景配置 ? 'prototype/自动背景配置.js' : '自动背景配置.js 跑了但没挂接口'
} catch (e) { 自动背景配置 = null; 自动背景配置哪来的 = '没读到：' + String((e && e.message) || e) }

/* ============================================================
   自动背景提示协议 —— 随卡导出、被对话每轮读取的词条正文。
   只在 AI Galgame 卡且 vault/card.json 的「自动背景.启用」为真时生成；
   普通卡 / 未启用 / 没有配置一律返回空串，旧协议一个字不改。
   地点白名单只来自本卡「地点[]」里 !禁用 && 自动 的登记项，
   不搬预设目录；时段/天气白名单与播放器共用同一份。
   ============================================================ */
function 自动背景提示节(卡信息, 图, 选项) {
  if (!自动背景配置 || typeof 自动背景配置.提示协议节 !== 'function') return ''
  if (!图 || 图.模式 !== 'galgame') return ''
  const 原 = 卡信息 && 卡信息.自动背景
  if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return ''
  let 提示原 = 原
  try { 提示原 = 自动背景配置.吸收现有(自动背景配置.规范配置(原), 选项 || {}) } catch (e) { 提示原 = 原 }
  try { return String(自动背景配置.提示协议节(提示原, 选项?.按需地点 === true) || '') } catch (e) { return '' }
}

/* ============================================================
   卡数据 schema（唯一真源 prototype/卡schema.js）
   ------------------------------------------------------------
   编译链只做「软校验」：manifest / 布局 不符合 schema 时在报告里记一条黄，
   **不改字节**（导出链的行为保持原样）。读不到模块也不崩。
   ============================================================ */
const 卡schema路径 = join(import.meta.dirname, '..', '..', 'prototype', '卡schema.js')
let 卡schema = null, 卡schema哪来的 = ''
try {
  const 沙箱 = { console, Math, JSON, Number, String, Boolean, Array, Object, isFinite, isNaN, RegExp, Date, parseInt, parseFloat, Set, Map, Error, TypeError }
  沙箱.globalThis = 沙箱; 沙箱.window = 沙箱
  const 上下文 = createContext(沙箱)
  runInContext(readFileSync(join(import.meta.dirname, '..', '..', 'prototype', '常量.js'), 'utf8'), 上下文, { filename: '常量.js' })
  runInContext(readFileSync(卡schema路径, 'utf8'), 上下文, { filename: '卡schema.js' })
  卡schema = 沙箱.卡schema || null
  卡schema哪来的 = 卡schema ? 'prototype/卡schema.js' : '卡schema.js 跑了但没挂 window.卡schema'
} catch (e) { 卡schema = null; 卡schema哪来的 = '没读到：' + String((e && e.message) || e) }

/* ---------------- 基础工具 ---------------- */

export function 读json(p, 兜底) {
  try { return JSON.parse(readFileSync(p, 'utf8')) } catch (e) { return 兜底 }
}

/** 归一化：去空格标点、全角转半角、去虚词 —— 让同一条设定重跑时算出同一个 id */
export function 归一化(s) {
  let t = String(s == null ? '' : s).trim()
  t = t.replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0) })
  t = t.replace(/[\s\u3000]+/g, '')
  t = t.replace(/[·\-—_、,，.。:：;；!！?？"'“”‘’()（）\[\]【】<>《》]/g, '')
  t = t.replace(/[的了呢吧啊]/g, '')
  return t.toLowerCase()
}

const 前缀 = { 词条: 'w_', 变量: 'v_', EJS: 'e_', 开场白: 'o_', 节点: 'n_', 连线: 'l_', 里程碑: 'm_' }
export function 算id(类型, 标题) { return (前缀[类型] || 'x_') + 归一化(标题) }

/* ---------------- 条件：同一份对象编译到两边 ---------------- */

/** 条件对象 -> 卡侧 EJS 表达式 + 页面侧 JSON（同源，测试会核对两边一致） */
/** 条件归一：里程碑成员可以写节点 id（n_xxx），统一变成 flag_<节点标题> */
export function 归一条件(条件, 图) {
  if (!条件) return 条件
  if (条件.类型 === '事件状态' && Object.hasOwn(条件, '事件ID')) {
    return { ...条件, 事件编号: 图?.事件信号编号表?.[条件.事件ID] }
  }
  if (条件.类型 === '组合') return { ...条件, 甲: 归一条件(条件.甲, 图), 乙: 归一条件(条件.乙, 图) }
  if (条件.类型 === '里程碑') {
    const 组名 = 条件.里程碑
    if (!条件.成员 || !条件.成员.length) {
      /* 只写了组名：成员与宽严去里程碑声明里取（单一来源，不重复维护） */
      const m = ((图 && 图.里程碑) || []).filter(function (x) { return x.组名 === 组名 })[0]
      if (m) return Object.assign({}, 条件, { 成员: 归一成员(m.成员 || [], 图), 宽严: 条件.宽严 || m.宽严 })
      return 条件
    }
    return Object.assign({}, 条件, { 成员: 归一成员(条件.成员, 图) })
  }
  return 条件
}

function 归一成员(成员们, 图) {
  const 节点表 = {}
  for (const n of ((图 && 图.节点) || [])) 节点表[n.id] = n
  return 成员们.map(function (m) {
    if (/^n_/.test(String(m)) && 节点表[m]) return 'flag_' + 节点表[m].标题
    return m
  })
}

function 归一条件_旧(条件, 图) {
  if (条件.类型 === '里程碑' && 条件.成员) {
    const 节点表 = {}
    for (const n of ((图 && 图.节点) || [])) 节点表[n.id] = n
    return Object.assign({}, 条件, {
      成员: 条件.成员.map(function (m) {
        if (/^n_/.test(String(m)) && 节点表[m]) return 'flag_' + 节点表[m].标题
        return m
      }),
    })
  }
  return 条件
}

export function 编条件(条件) {
  const 本 = 编条件本体(条件)
  /* 导图那条路给的是「判断类型 + 说明 + ejs」，**没有结构化字段**（见 图适配.还原条件）。
     结构化认不出来时用现成的 ejs —— 不然卡里「分支：条件：无」、页面也没条件，
     导图上写的条件等于白写（2026-10-18 task-11 顺带修）。 */
  const 现成ejs = (条件 && typeof 条件.ejs === 'string' && 条件.ejs) ? 条件.ejs : null
  return { ejs: 本.ejs || 现成ejs, 页面: 本.页面, 读到的名字: 本.读到的名字, 判断类型: 判类型(条件), 说明: 说人话(条件, 本) }
}

/** 连线按 **EJS 判断类型** 划分（导图上用不同颜色/线型，作者一眼看出涉及哪些判断与变量） */
export const 判断类型表 = ['无条件', '数值比较', '数值区间', '档位判定', '布尔flag', '枚举状态', '组标签', '章节', '组合']

export function 判类型(条件) {
  if (!条件 || !条件.类型 || 条件.类型 === '无') return '无条件'
  if (条件.类型 === '里程碑') return '组标签'
  if (条件.类型 === '事件状态') return '枚举状态'
  if (条件.类型 === '组合') return '组合'
  if (条件.类型 === '是否解锁') return '布尔flag'
  if (条件.类型 === '变量比较') {
    if (/章节/.test(String(条件.变量))) return '章节'
    if (条件.区间) return '数值区间'
    if (条件.比较 === '=' || 条件.比较 === '==' || 条件.比较 === '!=') {
      return /^(flag_|是否|已)/.test(String(条件.变量)) ? '布尔flag' : '档位判定'
    }
    return '数值比较'
  }
  return '数值比较'
}

function 说人话(条件, 本) {
  if (!条件 || !条件.类型 || 条件.类型 === '无') return '无条件'
  if (条件.类型 === '里程碑') return '里程碑「' + 条件.里程碑 + '」' + (条件.宽严 === '严格' ? '（指定）' : '（任一）')
  if (条件.类型 === '事件状态') return '事件「' + (条件.事件 || 条件.事件ID) + '」= ' + 条件.状态
  if (条件.类型 === '变量比较') return 条件.变量 + ' ' + 条件.比较 + ' ' + 条件.值
  return 条件.类型
}

/* ============================================================
   **与门：同组入边的条件合成「且」**（2026-10-18，task-11）
   ------------------------------------------------------------
   导图对话框选「与门」时，两条入边被打上同一个 与门组（同一目标事件）。
   语义：这些前置**同时满足**才进目标。落到编译产物上：
     · 卡侧 ejs：成员各自的 ejs 用 && 连起来（事件本体「分支：」那行能看到，卡里 AI 也读得到）
     · 页面侧条件：成员的结构化条件用「组合/且」连起来（页面 引擎.求值() 用）
     · 节点「门槛」只是说明，不参与判定
   注意：页面 引擎.求值() 目前只认 变量比较/里程碑/事件状态/是否解锁；
   「组合」要等引擎补一条分支才会真的卡人（本文件先把结构与 ejs 备好，
   不补也不会更糟：认不出的条件本来就被放行）。
   ============================================================ */
export function 与门组索引(图) {
  const 按组 = {}
  for (const l of ((图 && 图.连线) || [])) {
    if (!l || l.门 !== '与' || !l.与门组) continue
    const 组 = 按组[l.与门组] || (按组[l.与门组] = [])
    组.push(l)
  }
  const 索引 = {}
  for (const gid of Object.keys(按组)) {
    /* 同组也可能连到不同目标（手改数据会这样）：按 到 拆开，只有 ≥2 条同一目标的才算真与门 */
    const 按到 = {}
    for (const l of 按组[gid]) (按到[l.到] = 按到[l.到] || []).push(l)
    for (const 到 of Object.keys(按到)) {
      const 们 = 按到[到]
      if (们.length < 2) continue
      const 合 = 合成与门条件(们, 图)
      const 项 = { 组: gid, 到: 到, 线们: 们.map(function (l) { return l.id }), ejs: 合.ejs, 页面: 合.页面, 说明: 合.说明 }
      for (const l of 们) 索引[l.id] = 项
    }
  }
  return 索引
}

function 合成与门条件(们, 图) {
  const ejs们 = [], 页面们 = [], 说明们 = []
  for (const l of 们) {
    const 原 = 归一条件(l.条件, 图)
    const c = 编条件(原)
    const e = c.ejs || (原 && 原.ejs) || l.ejs || null
    if (e) ejs们.push(e)
    if (c.页面) 页面们.push(c.页面)
    const 说 = String(c.说明 || (原 && 原.说明) || '').trim()
    if (说 && 说 !== '无条件') 说明们.push(说)
  }
  const ejs = ejs们.length ? ejs们.map(function (x) { return '(' + x + ')' }).join(' && ') : null
  let 页面 = null
  for (const p of 页面们) 页面 = 页面 ? { 类型: '组合', 关系: '且', 甲: 页面, 乙: p } : p
  const 说明 = '与门（' + (说明们.length ? 说明们.join(' 且 ') : '两条前置都满足') + '）'
  return { ejs: ejs, 页面: 页面, 说明: 说明 }
}

function 编条件本体(条件) {
  if (!条件 || !条件.类型 || 条件.类型 === '无') return { ejs: null, 页面: null, 读到的名字: [] }
  const 类型 = 条件.类型
  if (类型 === '变量比较') {
    const 名字 = String(条件.变量)
    const 值 = typeof 条件.值 === 'number' ? String(条件.值) : (typeof 条件.值 === 'boolean' ? String(条件.值) : "'" + String(条件.值) + "'")
    const 左 = /^(气血|关系_|好感|章节号|.*_等级)/.test(名字) ? "Number(getvar('" + 名字 + "'))" : "getvar('" + 名字 + "')"
    return { ejs: 左 + ' ' + 条件.比较 + ' ' + 值, 页面: { 类型: '变量比较', 变量: 名字, 比较: 条件.比较, 值: 条件.值 }, 读到的名字: [名字] }
  }
  if (类型 === '组合') {
    const 甲 = 编条件本体(条件.甲 || {}), 乙 = 编条件本体(条件.乙 || {})
    const 词 = 条件.关系 === '或' ? ' || ' : ' && '
    return {
      ejs: '(' + 甲.ejs + 词 + 乙.ejs + ')',
      页面: { 类型: '组合', 关系: 条件.关系 || '且', 甲: 甲.页面, 乙: 乙.页面 },
      读到的名字: 甲.读到的名字.concat(乙.读到的名字),
    }
  }
  if (类型 === '里程碑') {
    const 组 = 条件.里程碑
    const 成员 = 条件.成员 && 条件.成员.length ? 条件.成员 : ['flag_' + 归一化(组)]
    const 宽 = 条件.宽严 !== '严格'
    const ejs = 宽
      ? '(' + 成员.map(function (f) { return "getvar('" + f + "') === true" }).join(' || ') + ')'
      : "getvar('" + 成员[0] + "') === true"
    return { ejs: ejs, 页面: { 类型: '里程碑', 里程碑: 组, 宽严: 宽 ? '宽泛' : '严格', 成员: 成员 }, 读到的名字: 成员 }
  }
  if (类型 === '事件状态') {
    if (Object.hasOwn(条件, '事件ID')) {
      const 编号 = 条件.事件编号
      const 可核 = 条件.状态 === '已完成' && Number.isSafeInteger(编号) && 编号 > 0
      const ejs = 可核
        ? '(() => {try {const b=JSON.parse(getvar("_事件信号运行") || "{}"); const n=b?.版本===1 && b.完成?.[' + 编号 + ']; return Number.isSafeInteger(n) && n>0} catch {return false}})()'
        : 'false'
      return { ejs, 页面: { 类型, 事件ID: 条件.事件ID, 状态: 条件.状态 }, 读到的名字: [] }
    }
    const 名 = '事件_' + 条件.事件 + '_状态'
    return { ejs: "getvar('" + 名 + "') === '" + 条件.状态 + "'", 页面: { 类型: '事件状态', 事件: 条件.事件, 状态: 条件.状态 }, 读到的名字: [名] }
  }
  return { ejs: null, 页面: null, 读到的名字: [] }
}

/* ---------------- 卡里的条目形状（照 样板卡-原生卡.json 那份验过的卡） ---------------- */

/* 档位 → 卡侧真实字段（ElecKoi 只认 always / agent_tool 两种 trigger_mode；
   关键词与「AI 主动查」靠 agent_read_strategy 表达。写错了会被解码器静默变成 null＝条目废掉。） */
const 卡侧映射 = {
  always:   { trigger_mode: 'always',     agent_read_strategy: 'required', content_mode: 'plain_text', position: 'insert_point_5', prompt_position_id: 'hidden-tool-timeline' },
  keyword:  { trigger_mode: 'agent_tool', agent_read_strategy: 'keyword',  content_mode: 'plain_text', position: null, prompt_position_id: '' },
  ondemand: { trigger_mode: 'agent_tool', agent_read_strategy: 'normal',   content_mode: 'plain_text', position: null, prompt_position_id: '' },
  ejs:      { trigger_mode: 'agent_tool', agent_read_strategy: 'normal',   content_mode: 'ejs',        position: null, prompt_position_id: '' },
}

function 条目(o) {
  const 序 = Math.max(1, o.序 || 0)
  const 档 = 卡侧映射[o.档位] || 卡侧映射.always
  return {
    id: o.id, title: o.标题, icon_id: '', kind: 'normal', group_id: '',
    content: o.正文,
    agent_selection_hint: o.提示 || '',
    agent_read_strategy: 档.agent_read_strategy,
    dynamic_mode: 'standard',
    content_mode: o.内容模式 || 档.content_mode,
    keywords: o.关键词 || [],
    keyword_scan_depth: 1,
    condition_keywords: (o.条件 && o.条件.附加词) || [],
    keyword_condition: (o.条件 && o.条件.模式) || 'none',
    keyword_use_regex: false, keyword_ignore_case: true, keyword_whole_word: false, keyword_recursion_depth: 0,
    trigger_mode: 档.trigger_mode,
    enabled: true, position: 档.position, prompt_position_id: 档.prompt_position_id, insert_role: 'user',
    order: 序, view_order: 序, group_view_order: 0, tree_view_order: 序,
    created_at: o.时间, updated_at: o.时间,
  }
}

/* ---------------- 变量：schema + 上下限夹取 ----------------
   **这段逻辑已经搬到 prototype/engine.js（唯一真源）**，这里只转发。
   原来编译链自己写了一份、工作室那条路又完全没有 —— 同一张卡走两条路
   行为不一样（工作室导出的卡里 AI 写 12 就是 12，没有任何夹取）。
   改上下限的算法请改 engine.js，别在这里补第二份。 */
export function 编schema(变量们, 上限夹取) {
  return 引擎.编变量schema(变量们, 上限夹取)
}

/**
 * 就绪检查（导图体检）—— 把「该报的」都报出来，红=走不通，黄=建议改
 * 规则来自 17-变量上下限与合理性检查.md 第四节与 07 第七节
 */
/* ============================================================
   **硬判定：什么算「特殊好感事件」——符合的必须带齐四件套。**
   ------------------------------------------------------------
   缘由（2026-10-17 真机验证）：提示词原来只要求「至少 1 条」，
   7 条事件里只齐了 2 条。判定写死 + 这条黄标，作者才知道哪几条要补。
   ============================================================ */
export function 查特殊事件四件套(条目们, 图) {
  /* **只在 galgame-ish 的工程上报这条**（第0批-3 的附带修复）：
     普通卡与「不勾 galgame」的产出里不会有 旗_ / 好感度_（旧名 心轴_）这类标记，报告一字不变。
     单测直接调（不传 图）时按老口径照报，方便逐条断言。 */
  if (图 && !是galgame工程(图, 条目们)) return []
  const 命中词 = /秘密|真相|生死|牺牲|舍身|以身相护|表白|告白|决裂|和解|离别|永别|交心/
  const 四件套 = /旗_|\+ ?(3|5|8|15)\b|好感固定值|心墙扣|每章/
  const 可疑 = (条目们 || []).filter(function (e) {
    /* **两种形状都认。**
       原来这里只认 标题 / 正文 / 关键词，而编译主链路上的条目是**卡侧形状**
       （title / content / keywords）—— 取到的全是 undefined，于是这条黄标
       在真实产出上从来没点过名，是条假绿的护栏（LESSONS E-008 / E-048 那一类）。 */
    const 本 = 条目文本与键(e)
    const 是事件 = (e.板块 === 'event') || /^[①②③④⑤⑥⑦⑧⑨⑩]/.test(本.标题)
    if (!是事件) return false
    if (!命中词.test(本.文)) return false
    return !四件套.test(本.文)
  }).map(function (e) { return 条目文本与键(e).标题 })
  if (!可疑.length) return []
  return [{ 级别: '黄', 话: '这 ' + 可疑.length + ' 条事件命中「特殊好感事件」硬判定（涉秘密/生死/里程碑），但没有四件套：' + 可疑.join('、') + ' —— 补上好感值（3/5/8/15）+ 心墙扣 + 重复性（幂等旗标 或 计数+上限）+ 每章次数，否则结算不到', 位置: '事件' }]
}

/** galgame-ish：图里显式声明 galgame，或这批条目自带 galgame 标记（普通卡的产出不会有这些） */
export function 是galgame工程(图, 条目们) {
  if (图 && 图.模式 === 'galgame') return true
  return (条目们 || []).some(function (e) { return galgame标记词.test(条目文本与键(e).文) })
}

/* ============================================================
   **缺省补默认：特殊好感事件没写「每章次数」→ 按规格补上。**（第0批-3）
   ------------------------------------------------------------
   口径两处来源，数字都不在本文件里手写：
     · 小档 → 数值模型.mjs 的 常量.事件.每章上限（=2，唯一真源）
     · 中/大 → 制卡器galgame模式·规格.md ④.2「小 ≤2、中/大 ≤1」
   没标规模的一律按中/大档（=1，取严不取宽）。

   触发条件（沿用 查特殊事件四件套 那套硬判定的意图，但这里认得**卡侧字段名**：
   编译主链路上的条目是卡侧形状，字段叫 title / content / keywords，不叫 标题 / 正文 / 关键词）：
     ① 是事件：标题以 ①…⑩ 序号开头，或 板块 = event
     ② 命中「特殊好感事件」判定词（秘密 / 生死 / 表白 / 决裂 …）
     ③ 正文里**没写**每章次数（写了的原样不动 —— 不改作者的数）
     ④ 是 galgame 路径：图.模式 === 'galgame'，或这条正文自带 galgame 标记
        （旗_ / 好感度_ / 心轴_（旧名） / 心墙_ / 好感固定值 / 心墙扣）。
        普通卡的产出里不会有这些标记，所以**普通卡一字不变**
        （tools/测试.mjs ⑩ 拿例子工程的编译产物 sha256 基线钉着这一条）。

   补进去的是正文最后一行，给 AI 当闸门用；同时写进编译报告，
   作者在报告与命令行输出里都能看见「这条我按默认补了 N」。
   ============================================================ */
export const 每章次数_小档 = 数值常量.事件.每章上限   /* 2：数值模型的每章上限 */
export const 每章次数_大中型 = 1                        /* 规格 ④.2：中/大 ≤1 */
export const 每章次数默认 = { 小: 每章次数_小档, 中: 每章次数_大中型, 大: 每章次数_大中型, 里程碑: 每章次数_大中型 }
export const 每章次数默认_没标规模 = 每章次数_大中型


const 特殊事件判定词 = /秘密|真相|生死|牺牲|舍身|以身相护|表白|告白|决裂|和解|离别|永别|交心/
const galgame标记词 = /旗_|好感度_|心轴_|心墙_|好感固定值|心墙扣/   /* 好感度_ 是新名，心轴_ 是旧名：两套都认（P20） */
/* 「已经写了每章次数」的各种写法都认：写了就一个字都不动 */
const 已写每章次数 = /每章[^。；\n]{0,10}?(?:次数|≤|<\s*\d|\d\s*次|一\s*次|只\s*结)/

/* 卡侧 / 图侧两种形状都认（字段名在这三个地方是三个名字，见 AGENTS.md） */
function 条目文本与键(e) {
  const 用正文 = typeof e.正文 === 'string'
  const 标题 = String(e.标题 || e.title || '')
  const 正文 = 用正文 ? e.正文 : String(e.content || '')
  const 摘要 = String(e.摘要 || e.agent_selection_hint || '')
  const 词 = (e.关键词 || e.keywords || []).join(' ')
  return { 标题: 标题, 正文: 正文, 键: 用正文 ? '正文' : 'content', 文: [标题, 摘要, 正文, 词].join(' ') }
}

/** 补一批条目：返回补了哪些（不补的不进这个数组）。跳过id 里的条目一个字都不动（人工覆盖优先）。 */
export function 补每章次数默认(条目们, 图, 跳过id) {
  const 记录 = []
  const 跳 = 跳过id || {}
  for (const e of (条目们 || [])) {
    if (跳[e.id]) continue
    const 本 = 条目文本与键(e)
    if (!(e.板块 === 'event' || /^[①②③④⑤⑥⑦⑧⑨⑩]/.test(本.标题))) continue
    if (!特殊事件判定词.test(本.文)) continue
    if (已写每章次数.test(本.文)) continue
    if (!((图 && 图.模式 === 'galgame') || galgame标记词.test(本.文))) continue
    const 规模 = (本.文.match(/规模[：:]\s*(里程碑|小|中|大|标准)/) || [])[1] || ''
    const 档 = (规模 === '小' || 规模 === '中' || 规模 === '大') ? 规模 : ''
    const 次数 = 档 ? 每章次数默认[档] : 每章次数默认_没标规模
    const 说明 = 档 ? (档 + '档 ≤' + 次数) : ('没标规模，按中/大档 ≤' + 次数)
    e[本.键] = 本.正文 + '\n每章次数：' + 次数 + '（编译器按默认补：' + 说明 + '）'
    记录.push({ id: e.id, 条目: 本.标题, 规模: 档 || '未标', 每章次数: 次数, 话: '已按默认补 ' + 次数, 说明: 说明 })
  }
  return 记录
}

/* ============================================================
   重复性三态 · 程序闸（P7-A，2026-10-17）
   ------------------------------------------------------------
   用户第三问：「那会导致事件反复触发吗？有没有什么开关？」
   口径唯一来源：《词条内部清单》〇.4 的三态表 + 用户第四问。别另立一套。

     一次性（不可重入）   要 幂等旗标 旗_<人物>_<事件键>            缺 → 红
     可重复（上限 N）     建 次数_<事件键>（0~N）+ 门槛 次数_X < N   上限与停止都没有 → 红
     可重复但到某阶段停   上面那条门槛 + 停止条件（门槛附加项）      次数缺省补 → 黄

   节点字段（导图 / server / 编译器共用这一份，**别改形状**）：
     重复 = { 可:boolean, 上限:number|null, 停止:{ 类型:'无'|'第N章'|'变量'|'旗标', 参数 } }
   老数据：没有 重复 字段时，属性数组里有「可重入」→ {可:true,上限:null}，否则一次性。
   **不新增任何运行时机制** —— 全部落在现有 EJS + 变量上。

   停止条件编译成的 EJS（门槛附加项）：
     第N章 → Number(getvar('章节号')) < N

     变量  → Number(getvar('X')) < V（参数给 {变量,值}，或直接给一段表达式）
     旗标  → getvar('F') !== true
   ============================================================ */
export const 重复停止类型表 = ['无', '第N章', '变量', '旗标']
const 序号词 = /^[\s①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳·]+/

/** 节点标题 → 事件键（去掉序号与分隔符；旗标名、次数变量名都用它） */
export function 事件键(标题) {
  const t = String(标题 == null ? '' : 标题).replace(序号词, '').replace(/[·\s]/g, '')
  return t || '事件'
}

/** 读节点的重复性（两种数据形状都认；绝不抛） */
export function 读重复(n) {
  n = n || {}
  const r = n.重复
  if (r && typeof r === 'object' && typeof r.可 === 'boolean') {
    const 上限 = (typeof r.上限 === 'number' && isFinite(r.上限) && r.上限 > 0) ? Math.floor(r.上限) : null
    const 停 = (r.停止 && typeof r.停止 === 'object') ? r.停止 : {}
    const 类型 = (重复停止类型表.indexOf(停.类型) > 0) ? 停.类型 : '无'
    let 模式 = String(r.次数模式 || '')
    if (模式 !== '一次' && 模式 !== '不限' && 模式 !== '限定') {
      模式 = !r.可 ? '一次' : (上限 ? '限定' : '不限')
    }
    return {
      可: 模式 !== '一次',
      上限: 模式 === '限定' ? (上限 || 1) : null,
      模式: 模式,
      范围: r.范围 === '整局' ? '整局' : '每章',
      停止: { 类型: 类型, 参数: 停.参数 === undefined ? null : 停.参数 },
      来源: r.次数模式 ? '字段·' + 模式 : '字段'
    }
  }
  const 可重入 = (n.属性 || []).some(function (x) { return String(x) === '可重入' })
  return { 可: 可重入, 上限: null, 模式: 可重入 ? '不限' : '一次', 范围: '每章', 停止: { 类型: '无', 参数: null }, 来源: 可重入 ? '旧属性·可重入' : '缺省·一次性' }
}

/** 旗_<人物>_<事件键> 里的「事件键」那一段（旗_雨夜 → 雨夜；旗_林玥_雨夜 → 雨夜） */
function 旗尾(名) {
  const 段 = String(名).split('_')
  return 段.length >= 3 ? 段.slice(2).join('_') : (段.length === 2 ? 段[1] : '')
}

/** 这条节点该用的幂等旗标：置位 / 里程碑成员 / 变量表里 旗_… 且尾段对得上事件键 */
export function 找幂等旗标(图, n) {
  const 键 = 事件键(n && n.标题)
  const 看到 = []
  const 加 = function (f) { if (f && 看到.indexOf(f) < 0) 看到.push(f) }
  for (const f of ((n && n.置位) || [])) if (/^旗_/.test(String(f))) 加(String(f))
  for (const m of ((图 && 图.里程碑) || [])) {
    const 归 = 归一条件({ 类型: '里程碑', 组名: m.组名, 成员: m.成员 }, 图)
    for (const f of (归.成员 || [])) {
      if (!/^旗_/.test(String(f))) continue
      const 尾 = 旗尾(f), 组 = String(m.组名 || '')
      if ((组 && (键.indexOf(组) >= 0 || 组.indexOf(键) >= 0)) || (尾 && (尾 === 键 || 键.indexOf(尾) >= 0))) 加(String(f))
    }
  }
  for (const v of ((图 && 图.变量) || [])) {
    const 名 = String(v.名 || v.name || '')
    if (!/^旗_/.test(名)) continue
    const 尾 = 旗尾(名)
    if (尾 && (尾 === 键 || 键.indexOf(尾) >= 0)) 加(名)
  }
  return 看到.length ? 看到[0] : null
}

/** 建议的旗标名：旗_<主要人物>_<事件键>（没有人物就 旗_<事件键>） */
export function 建议旗标名(n) {
  const 键 = (n && n.标题) ? 事件键(n.标题) : String(n && n.事件键 || '事件')
  const 人 = ((n && n.人物) || []).map(function (p) { return p && (p.角色 || (typeof p === 'string' ? p : '')) }).filter(Boolean)
  return '旗_' + (人.length ? 人[0] + '_' : '') + 键
}

/** 重复闸的门槛附加项（EJS 字符串；没有闸就是 null） */
export function 重复闸EJS(重, 键) {
  if (!重 || !重.可) return null
  const 段 = []
  if (重.上限) 段.push("getvar('次数_" + 键 + "') < " + 重.上限)
  const 停 = 重.停止 || {}
  if (停.类型 === '旗标' && 停.参数) 段.push("getvar('" + String(停.参数) + "') !== true")
  else if (停.类型 === '变量' && 停.参数) {
    if (typeof 停.参数 === 'object') {
      const 名 = String(停.参数.变量 || '')
      const 值 = 停.参数.值
      if (名) 段.push('Number(getvar(' + "'" + 名 + "'" + ')) < ' + (typeof 值 === 'number' ? String(值) : "'" + String(值) + "'"))
    } else 段.push(String(停.参数))   /* 作者直接给了一段表达式 —— 原样用 */
  } else if (停.类型 === '第N章' && 停.参数 !== null && 停.参数 !== undefined) {
    段.push("Number(getvar('章节号')) < " + Number(停.参数))
  }
  return 段.length ? 段.join(' && ') : null
}

/** 停止条件说人话（写进正文那一行） */
export function 停止话(停) {
  停 = 停 || {}
  if (停.类型 === '第N章') return '；到第 ' + Number(停.参数) + ' 章之后不再发生'
  if (停.类型 === '变量') {
    if (停.参数 && typeof 停.参数 === 'object') return '；' + String(停.参数.变量 || '') + ' ≥ ' + String(停.参数.值) + ' 之后不再发生'
    return '；' + String(停.参数 || '') + ' 成立之后不再发生'
  }
  if (停.类型 === '旗标') return '；' + String(停.参数 || '') + ' 为真之后不再发生'
  return ''
}

/** 正文里那一行（固定行首锚点「重复性：」；改锚点要先改测试与文档） */
export function 重复性行(重, 键, 旗标名) {
  if (!重 || !重.可) return '重复性：只发生一次（幂等旗标 ' + (旗标名 || '旗_事件') + '）'
  const 停 = 停止话(重.停止)
  if (重.模式 === '不限' || !重.上限) return '重复性：可以重复，不限次数（次数_' + 键 + ' 只记次数' + 停 + '）'
  return '重复性：可以重复，' + (重.范围 === '整局' ? '整局' : '每章') + '最多 ' + 重.上限 + ' 次（门槛 次数_' + 键 + ' < ' + 重.上限 + 停 + '）'
}

/**
 * 这张图算不算 galgame 工程（判重复性闸用）。
 *   **普通卡必须一字不变** —— 测试.mjs ⑩ 拿例子工程的编译产物 sha256 基线钉着这条。
 *   所以除了显式声明（重复字段 / 老「可重入」属性）与 图.模式=galgame，
 *   还要看变量/里程碑里有没有 旗_/好感度_/心轴_（旧名）/心墙_/玩_ 这些 galgame 标记。
 */
export function 是galgame图(图, 条目们) {
  if (图 && 图.模式 === 'galgame') return true
  if (((图 && 图.节点) || []).some(function (n) {
    return (n && n.重复 && typeof n.重复.可 === 'boolean') ||
      (n.属性 || []).some(function (x) { return String(x) === '可重入' })
  })) return true
  const 名们 = []
  for (const v of ((图 && 图.变量) || [])) 名们.push(String(v.名 || v.name || ''))
  for (const m of ((图 && 图.里程碑) || [])) for (const f of (m.成员 || [])) 名们.push(String(f))
  if (名们.some(function (x) { return /^(旗_|好感度_|心轴_|心墙_|玩_)/.test(x) })) return true   /* 好感度_ 是新名，心轴_ 是旧名：两套都认 */
  return 是galgame工程(图, 条目们)
}

/* 旧名兼容（P20 术语统一）：好感度_ 是新名，心轴_ 是旧名 —— **两套都认**。
   老卡照跑；这个函数只用来在报告里提醒「这张卡还在用旧名」，判据别依赖它。 */
export function 查旧名变量(名们) {
  return (名们 || []).map(function (x) { return String(x == null ? '' : x) }).filter(function (x) { return /^心轴_/.test(x) })
}

/** 这条节点要不要出「重复性」那一行 / 那条检查（普通卡一个字都不动） */
export function 该报重复性(图, n, 条目们) {
  if (是galgame图(图, 条目们)) return true
  return 读重复(n).来源 !== '缺省·一次性'
}

/** 作者手写的那一行和导图对不对得上：认关键标识（旗标名 / 次数变量名 / 上限数字） */
export function 重复对得上(写的, 期望) {
  const 净 = function (s) { return String(s == null ? '' : s).replace(/[\s　]/g, '') }
  const a = 净(写的), b = 净(期望)
  if (a === b) return true
  const 标识 = String(期望).match(/旗_[^）)（(\s，。；、]+|次数_[^）)（(\s，。；、]+/g) || []
  const 上限 = String(期望).match(/最多\s*(\d+)\s*次/)
  if (!标识.length) return false
  return 标识.every(function (x) { return a.indexOf(净(x)) >= 0 }) && (!上限 || a.indexOf(上限[1]) >= 0)
}

/**
 * 逐条算重复性（**纯函数**，不改入参）。
 *   返回 { 逐条, 检查, 补变量, 表 }
 *   条目们 可给可不给（给了就把卡里写着的「每章次数」一起列出来）
 *   选项.已补 = 编译已经替它建过变量的那些名字（数组）→ 仍然点名（黄）
 */
export function 查重复性(图, 条目们, 变量们, 选项) {
  图 = 图 || {}
  选项 = 选项 || {}
  const 条目列 = 条目们 || []
  const 变量名表 = {}
  for (const v of (变量们 || [])) 变量名表[String(v.名 || v.name || '')] = true
  for (const v of (图.变量 || [])) 变量名表[String(v.名 || v.name || '')] = true
  const 已补 = {}
  for (const n of (选项.已补 || [])) 已补[String(n)] = true
  /* 卡里写着的每章次数（认卡侧与图侧两种形状） */
  const 找每章次数 = function (标题) {
    for (const e of 条目列) {
      const t = String(e.标题 || e.title || '')
      if (t !== 标题 && t !== 标题 + '·事件本体') continue
      const m = String(e.正文 || e.content || '').match(/每章[^。；\n]{0,10}?(?:次数|≤|\d\s*次)[^\d]{0,4}(\d+)/) || String(e.正文 || e.content || '').match(/每章次数[：:]\s*(\d+)/)
      if (m) return Number(m[1])
    }
    return null
  }
  const 逐条 = [], 检查 = [], 补变量 = [], 表 = []
  const 是GAL = 是galgame图(图, 条目们)
  for (const n of (图.节点 || [])) {
    const 键 = 事件键(n.标题)
    const 重 = 读重复(n)
    /* 普通卡（非 galgame、也没显式声明）→ 一条都不出：例子工程的 sha256 基线钉着这条 */
    if (!是GAL && 重.来源 === '缺省·一次性') continue
    const 旗 = 重.可 ? null : (找幂等旗标(图, n) || 建议旗标名(n))
    const 门槛 = 重复闸EJS(重, 键)
    const 行 = 重复性行(重, 键, 旗)
    const 缺 = []
    const 记红 = function (话) { 缺.push({ 级别: '红', 话: 话, 位置: n.id }) }
    const 记黄 = function (话) { 缺.push({ 级别: '黄', 话: 话, 位置: n.id }) }
    let 次数变量 = null
    if (重.可) {
      次数变量 = '次数_' + 键
      const 作者没写 = !变量名表[次数变量]
      if (作者没写) {
        const 限话 = 重.模式 === '限定' ? ('上限 ' + 重.上限) : '不限次数（变量上限 999 只是技术天花板）'
        补变量.push({ id: 'v-' + 归一化(次数变量), 名: 次数变量, 值类型: 'number', 最小: 0, 最大: 重.上限 || 999, 初值: 0, 说明: '事件「' + n.标题 + '」发生了几次（重复闸的计数；' + 限话 + '）' })
      }
      /* **编译器替作者补的，也要点名**（黄）。晚期那次 变量名表 里已经有补进去的名字了，
         所以判据不能只看 变量名表 —— 否则这条黄任何一处都不出现（silent drop）。 */
      if (作者没写 || 已补[次数变量]) 记黄('节点「' + n.标题 + '」是可重复事件，但变量表里没有 ' + 次数变量 + ' —— 编译已按 0~' + (重.上限 || 999) + ' 补上并写进门槛；要改次数设置就去导图那个开关改')
      if (重.模式 !== '不限' && !重.上限 && 重.停止.类型 === '无') {
        记黄('节点「' + n.标题 + '」勾了可重复，但既没写上限、也没有停止条件 —— 建议去导图写「上限 N 次」或选一个停止条件；不写的话它会在每章次数用尽之后继续重复，直到变量上限 999')
      } else if (重.模式 === '限定' && !重.上限) {
        记黄('节点「' + n.标题 + '」没写上限，靠停止条件收口（' + 停止话(重.停止).replace(/^；/, '') + '）—— 建议再写个上限，双保险')
      }
      const 停 = 重.停止 || {}
      if (停.类型 === '第N章' && !变量名表['章节号']) 记黄('节点「' + n.标题 + '」的停止条件是「到第 N 章」，但变量表里没有 章节号 —— 先建一个（页面推进章节时写它），否则这个条件永远不成立')
      if (停.类型 === '变量' && 停.参数 && typeof 停.参数 === 'object' && 停.参数.变量 && !变量名表[String(停.参数.变量)]) 记黄('节点「' + n.标题 + '」的停止条件引用了变量表里没有的变量：' + 停.参数.变量)
      if (停.类型 === '旗标' && 停.参数 && !变量名表[String(停.参数)]) 记黄('节点「' + n.标题 + '」的停止条件引用了变量表里没有的旗标：' + 停.参数)
    } else if (!找幂等旗标(图, n)) {
      记红('节点「' + n.标题 + '」是一次性事件（不可重入），但没有任何幂等旗标保证它只发生一次 —— 补一个 ' + 旗 + '（在里程碑或置位里用上它）')
    }
    检查.push(...缺)
    const 写的每章 = 找每章次数(String(n.标题 || ''))
    const 规模 = String(n.规模 || '')
    const 默认每章 = 每章次数默认[(规模 === '小' || 规模 === '中' || 规模 === '大') ? 规模 : '里程碑'] /* 没标规模 → 中/大档（取严） */
    const 显式每章 = 重.模式 === '不限' ? '不限' : (重.模式 === '限定' ? 重.上限 : null)
    const 行条 = {
      节点: n.id, 标题: n.标题, 事件键: 键, 可重入: !!重.可, 上限: 重.上限, 次数模式: 重.模式, 次数范围: 重.范围,
      停止类型: 重.停止.类型, 停止: 重.停止.类型 === '无' ? '无' : (停止话(重.停止).replace(/^；/, '') || '无'),
      停止参数: 重.停止.参数 === undefined ? null : 重.停止.参数,
      旗标: 重.可 ? null : 旗, 次数变量: 次数变量, 门槛: 门槛, 重复性行: 行,
      每章次数: 显式每章 !== null ? 显式每章 : (写的每章 === null ? 默认每章 : 写的每章),
      每章次数来源: 显式每章 !== null ? (重.模式 === '不限' ? '导图·不限' : '导图·限定') : (写的每章 === null ? '缺省' : '写的'),
      老数据: 重.来源 === '旧属性·可重入', 来源: 重.来源,
      级别: 缺.some(function (x) { return x.级别 === '红' }) ? '红' : (缺.length ? '黄' : '绿'),
      缺: 缺,
    }
    逐条.push(行条); 表[n.id] = 行条
  }
  /* 每章限次却全图没有章节标识 → 页面没有章可推进，实际只能按整局计数。
     这是真实阻碍，直接点名，不把「每章」当程序已经做到。 */
  const 有每章限次 = (图.节点 || []).some(function (n) {
    const 重 = 读重复(n)
    return 重.可 && 重.模式 === '限定' && 重.范围 === '每章'
  })
  const 有章节标识 = (图.节点 || []).some(function (n) {
    return !!(n && n.时间锚 && n.时间锚.章节显式)
  })
  if (有每章限次 && !有章节标识) {
    检查.push({ 级别: '黄', 话: '有「每章限次」的节点，但全图没有任何节点写「第几章」—— 页面没有章可推进，每章额度不会恢复，实际会按整局计数。去导图给节点填章节（时间.章节），或把范围改成「整局」', 位置: '章节' })
  }
  return { 逐条: 逐条, 检查: 检查, 补变量: 补变量, 表: 表 }
}

export function 就绪检查(图, 条目们, 变量们, 页面连线) {
  const 检查 = []
  const 红 = function (话, 位置) { 检查.push({ 级别: '红', 话: 话, 位置: 位置 || '' }) }
  const 黄 = function (话, 位置) { 检查.push({ 级别: '黄', 话: 话, 位置: 位置 || '' }) }
  const 节点们 = 图.节点 || []
  const 连线们 = 图.连线 || []
  const 节点id表 = {}
  for (const n of 节点们) {
    if (节点id表[n.id]) 红('节点 id 冲突：' + n.id + ' 出现两次', n.id)
    节点id表[n.id] = n
  }
  /* 标题重复 → 算出来的条目 id 会撞车 */
  const 标题表 = {}
  for (const n of 节点们) {
    const k = 归一化(n.标题)
    if (标题表[k]) 红('标题重复：两个节点都叫「' + n.标题 + '」，条目 id 会撞车', n.id)
    标题表[k] = n
  }
  if (!节点们.length) 黄('空图：一个节点都没有（纯设定卡可以这样，剧情卡不该）')
  if (!图.起点) 红('没有标起点：页面不知道从哪开始')
  else if (!节点id表[图.起点]) 红('起点指向不存在的节点：' + 图.起点)
  for (const l of 连线们) {
    if (!节点id表[l.从]) 红('连线起点指向不存在的节点：' + l.从, l.id || '')
    if (!节点id表[l.到]) 红('连线终点指向不存在的节点：' + l.到, l.id || '')
  }
  /* 出口：非结局节点必须有出口（用出边表，别每个节点都扫一遍连线） */
  const 出边表 = {}
  for (const l of 连线们) { 出边表[l.从] = (出边表[l.从] || 0) + 1 }
  for (const n of 节点们) {
    if (!出边表[n.id] && n.类型 !== '结局') {
      if (n.支线 && typeof n.支线 === 'object') 黄('支线节点没有出口：' + n.标题 + ' —— 玩家进入后回不到主线，可重复支线也无法再开。给该节点画一条回主线/回锚点的边（多时段可分开写条件）', n.id)
      else 黄('不是结局却没有出口：' + n.标题, n.id)
    }
  }
  /* 里程碑 */
  for (const m of (图.里程碑 || [])) {
    if (!m.成员 || !m.成员.length) 红('里程碑「' + m.组名 + '」没有成员：判定永远是 false')
  }
  /* 里程碑：成员必须有置位点（先建一张置位表） */
  const 置位表 = {}
  for (const n of 节点们) {
    置位表['flag_' + n.标题] = true
    for (const f of (n.置位 || [])) 置位表[f] = true
  }
  for (const m of (图.里程碑 || [])) {
    const 归 = 归一条件({ 类型: '里程碑', 组名: m.组名, 成员: m.成员 }, 图)
    for (const f of (归.成员 || [])) {
      const 有人置位 = !!置位表[f]
      if (!有人置位) 红('里程碑「' + m.组名 + '」的成员 ' + f + ' 没有任何地方置位 → 这个条件永远不成立')
    }
  }
  /* 关系档：覆盖 0~100，不许有洞或重叠 */
  for (const r of (图.关系 || [])) {
    const 档 = (r.档 || []).slice().sort(function (a, b) { return a.阈值[0] - b.阈值[0] })
    let 上一止 = -1
    for (const d of 档) {
      if (d.阈值[0] !== 上一止 + 1) 黄('关系「' + r.人物 + '」档位' + (d.阈值[0] > 上一止 + 1 ? '有空隙' : '有重叠') + '：' + d.名 + ' 从 ' + d.阈值[0] + ' 开始', r.变量 || r.人物)
      上一止 = d.阈值[1]
    }
    if (上一止 !== 100) 黄('关系「' + r.人物 + '」档位没盖满 0~100（最后到 ' + 上一止 + '）', r.变量 || r.人物)
  }
  /* 变量的「谁改 / 谁读」 */
  const 读 = {}, 改 = {}
  for (const l of 页面连线) for (const n of (l.涉及变量 || [])) 读[n] = (读[n] || 0) + 1
  /* EJS 条目正文里的 getvar('x') 也算读（静态扫描，认字面量；拼字符串的认不出来） */
  for (const e of 条目们) {
    const 文 = String(e.content || '')
    const re = /getvar\(\s*'([^']+)'\s*\)/g
    let m
    while ((m = re.exec(文))) 读[m[1]] = (读[m[1]] || 0) + 1
  }
  /* 图里声明由页面读的变量（例：当前节点，页面靠它跳转） */
  for (const x of (图.页面读 || [])) 读[x] = (读[x] || 0) + 1
  for (const n of 节点们) for (const d of (n.关系影响 || [])) 改[d.变量] = (改[d.变量] || 0) + 1
  for (const l of 连线们) for (const d of ((l.结果 && l.结果.Δ) || [])) 改[d.变量] = (改[d.变量] || 0) + 1
  /* 页面写的变量（当前节点由前端页面推进时写）也不算闲置 */
  改['当前节点'] = (改['当前节点'] || 0) + 1
  /* 支线运行账本：引擎在巡检/选择时读写，不是作者变量；别报「声明了没人用」 */
  if (变量们.some(function (v) { return v.名 === '_支线运行' })) {
    读['_支线运行'] = (读['_支线运行'] || 0) + 1
    改['_支线运行'] = (改['_支线运行'] || 0) + 1
  }
  /* 隐式写出者：事件自己写自己的状态；里程碑成员节点写自己的 flag */
  for (const n of 节点们) {
    改['事件_' + n.标题 + '_状态'] = (改['事件_' + n.标题 + '_状态'] || 0) + 1
    for (const f of (n.置位 || [])) 改[f] = (改[f] || 0) + 1
    for (const m of (图.里程碑 || [])) {
      const 归 = 归一条件({ 类型: '里程碑', 组名: m.组名, 成员: m.成员 }, 图)
      for (const f of (归.成员 || [])) if (f === 'flag_' + n.标题) 改[f] = (改[f] || 0) + 1
    }
  }
  /* 条件读到的名字必须在变量表里，而且得有人改 */
  const 变量名表 = {}
  for (const v of 变量们) 变量名表[v.名] = true
  for (const l of 页面连线) for (const n of (l.涉及变量 || [])) {
    if (!变量名表[n]) 红('条件引用了不存在的变量：' + n + '（连线 ' + l.id + '）', l.id)
    else if (!改[n]) 红('变量「' + n + '」被判定读取，但从没有任何地方改它 → 判定永远不成立', l.id)
  }
  /* ============================================================
     **节点的「门槛」必须是机器可判的。**（2026-10-17 用户第四问：条件不一定是数字行不行？）
     ------------------------------------------------------------
     行 —— 布尔旗标 / 数字 / 枚举文本 / 数组集合，EJS 都判得了；
     但**必须引用到东西**。写「等玩家成熟了」「等她原谅你」这种，
     EJS 层无从判断：那条事件要么永远进不去、要么每轮靠 AI 现编。
     所以：一个变量都没引用（也不是 EJS）＝红；引用了表里没有的＝黄。
     ============================================================ */
  for (const n of 节点们) {
    const 门 = n.门槛
    if (!门 || !门.类型 || 门.类型 === '无') continue
    const 找稳定前件 = 条件 => 条件?.类型 === '组合' ? [...找稳定前件(条件.甲), ...找稳定前件(条件.乙)]
      : (条件?.类型 === '事件状态' && Object.hasOwn(条件, '事件ID') ? [条件] : [])
    const 前件 = 找稳定前件(门)
    if (前件.length) {
      for (const 条 of 前件) {
        const 编号 = 图.事件信号编号表?.[条.事件ID]
        if (条.状态 !== '已完成' || !Number.isSafeInteger(编号) || 编号 <= 0 || 条.事件ID === n.id)
          红('节点「' + n.标题 + '」的稳定前件不存在或状态无效', n.id)
      }
      continue
    }
    let 名们 = Array.isArray(门.变量) ? 门.变量.slice() : (门.变量 ? [门.变量] : [])
    if (门.类型 === '里程碑') {
      /* 里程碑门槛指的是「成员旗标」，不是 变量 那一栏 */
      const 组 = ((图.里程碑 || []).filter(function (m) { return m.组名 === 门.里程碑 })[0] || {})
      名们 = 名们.concat(门.成员 || 组.成员 || [])
    }
    const 有EJS = !!(门.EJS || 门.ejs)
    if (!名们.length && !有EJS) {
      红('节点「' + n.标题 + '」的门槛没有引用任何变量 —— 这不是条件，是愿望：把判定结果落成变量或旗标再来引用', n.id)
      continue
    }
    for (const v of 名们) if (!变量名表[v]) 黄('节点「' + n.标题 + '」的门槛引用了变量表里没有的变量：' + v + '（把它登记进变量表，或者改用已有的变量）', n.id)
  }
  for (const n of Object.keys(改)) {
    if (!读[n]) 黄('变量「' + n + '」被改，但从没被任何判定读过（白改）', n)  
  }
  /* 闲置变量：声明了、既没人改也没人读 */
  for (const v of 变量们) {
    if (!读[v.名] && !改[v.名]) 黄('变量「' + v.名 + '」声明了但从没被用：既没人改，也没人读', v.名)
  }
  /* 条目 id 唯一 */
  const 已见 = {}
  for (const e of 条目们) {
    if (已见[e.id]) 红('条目 id 重复：' + e.id)
    已见[e.id] = true
  }
  /* 变量被改但从没被读 → 上面已报；这里补「图里没有的变量」 */
  return 检查
}

/* ---------------- 素材登记表（P2） ---------------- */

/** 素材登记.js 的接口（浏览器里是 window.素材登记；没读到 = null）。测试与体检面板用得到。 */
export function 素材登记接口() { return 素材登记 }

/**
 * 读工程的素材登记表。
 *   存在哪：工程 vault/card.json 的「素材登记」字段（理由见 prototype/素材登记.js 头部）。
 *   没有 / 老工程 / 读坏了 → 空表（不迁移、不报错）。
 */
export function 读登记表(工程目录) {
  if (!素材登记) return { format: 'eleckoi.asset-registry', version: 1, 条目: [] }
  const 卡 = 读json(join(工程目录, 'vault', 'card.json'), null)
  return 素材登记.规范登记(卡 && 卡.素材登记)
}

/**
 * 落素材(页面目录, 果, 选项?) —— 把登记表里的文件拷进 <页面>/assets/
 *   返回 { 目标目录, 已拷[], 覆盖[], 缺[], 外链[] }
 *
 * 为什么这一步在编译侧：打包.mjs 管的是「页面工程 → ZIP」（它只管收文件），
 * 而「哪些素材要跟着走、落到哪个路径」是编译侧的知识（登记表 + 用途→路径）。
 * 调用方两处：
 *   · 命令行：node tools/编译.mjs <工程> --页面 <页面目录>
 *   · 打包.mjs：《报告》里给了那一行挂钩（工作台的「导出三件套」走那条）
 */
export function 落素材(页面目录, 果, 选项) {
  选项 = 选项 || {}
  const 要 = (果 && 果.素材文件) || []
  const 工程 = (果 && 果.工程目录) || ''
  const 报 = { 目标目录: join(页面目录, 'assets'), 已拷: [], 覆盖: [], 缺: [], 外链: [] }
  for (const f of 要) {
    if (f.外链) { 报.外链.push(f.用途); continue }
    const 源 = join(工程, f.源)
    if (!existsSync(源)) { 报.缺.push({ 用途: f.用途, 源: f.源 }); continue }
    const 目标 = join(页面目录, 'assets', f.目标)
    mkdirSync(dirname(目标), { recursive: true })
    const 早有 = existsSync(目标)
    copyFileSync(源, 目标)
    if (早有) 报.覆盖.push(f.目标); else 报.已拷.push(f.目标)
  }
  return 报
}

/* ============================================================
   布局（舞台百分比）—— P23 消费端的第一半：编译落地
   ------------------------------------------------------------
   契约（见 页面/index.html 的「布局覆盖」那一块，两处规则必须一致）：
     { "format": "eleckoi.gal-layout", "version": 1,
       "缩放": { "值": 1, "最小": 0.6, "最大": 1.6 },   —— 可选：UI 缩放；缺省 = 不缩放
       "区域": { "stage"|"hud"|"dlg"|"choices"|"sprite": { x, y, w, h } },
       "隐藏": ["navrow"] }
   数字都是相对 #root 的百分比（x/y 左上角，w/h 宽高）。
   编译侧只做三件事：校验 -> 夹取 -> 写 <页面>/assets/布局.json。

   判据（越界/坏数据一律「夹或忽略」，绝不把页面搞崩）：
     · format 不是 eleckoi.gal-layout -> 整份忽略（写了:false）
     · 区域只认 stage/hud/dlg/choices/sprite；未知键忽略
     · 一个区域的 x/y/w/h 必须都是有限数字；缺一个或非数字 -> 整块忽略
     · 数字夹到 0~100，保留两位小数
     · w < 8 或 h < 8 -> 整块忽略（这么小的框放不下东西）
     · 隐藏只认 navrow 与五个区域键；未知项忽略、重复只留一次
     · 缩放：可选；值非数字按 1 兜底后夹到 [最小,最大]；最小/最大非法 → 0.6/1.6 兜底；
       最小>=最大 → 用默认 0.6/1.6；没给缩放 → 文件里**不写** 缩放 键（= 不缩放，老文件照旧）
   没给 布局 选项时：一个字节都不写，报告只说 写了:false（老工程/预构建 ZIP 照旧）。
   ============================================================ */
export const 布局区域键 = ['stage', 'hud', 'dlg', 'choices', 'sprite']
export const 布局可隐藏键 = ['navrow', 'stage', 'hud', 'dlg', 'choices', 'sprite']

function 布局数字(v) {
  if (typeof v !== 'number' || !isFinite(v)) return null
  return Math.round(Math.max(0, Math.min(100, v)) * 100) / 100
}

export const 缩放默认 = { 最小: 0.6, 最大: 1.6 }
function 有限数(v) { return (typeof v === 'number' && isFinite(v)) ? v : null }
function 缩放数(v) { const n = 有限数(v); return n === null ? null : Math.round(n * 100) / 100 }

/** 夹取「UI 缩放」（舞台百分比布局的附加项）。没给/不是对象 → null（= 不缩放）。
 *  值非数字 → 按 1 兜底再夹；越界 → 夹到 [最小,最大]；最小/最大也非法 → 0.6/1.6 兜底。 */
export function 规范缩放(原) {
  if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return null
  let 最小 = 缩放数(原.最小), 最大 = 缩放数(原.最大)
  if (最小 === null || 最小 <= 0 || 最小 > 10) 最小 = 缩放默认.最小
  if (最大 === null || 最大 <= 0 || 最大 > 10) 最大 = 缩放默认.最大
  if (最小 >= 最大) { 最小 = 缩放默认.最小; 最大 = 缩放默认.最大 }   /* 上下限反了/相等 → 用默认那一对 */
  let 值 = 有限数(原.值)
  if (值 === null) 值 = 1
  值 = Math.round(Math.max(最小, Math.min(最大, 值)) * 100) / 100
  return { 值: 值, 最小: 最小, 最大: 最大 }
}


/** 校验 + 夹取一份布局。返回 { ok:true, 布局 } 或 { ok:false, 原因 }。纯函数，不改入参。 */
export function 规范布局(原) {
  if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return { ok: false, 原因: '布局不是对象' }
  if (原.format !== 'eleckoi.gal-layout') return { ok: false, 原因: 'format 不是 eleckoi.gal-layout' }
  const 源区 = (原.区域 && typeof 原.区域 === 'object' && !Array.isArray(原.区域)) ? 原.区域 : {}
  const 区域 = {}
  for (const k of 布局区域键) {
    const r = 源区[k]
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue
    const x = 布局数字(r.x), y = 布局数字(r.y), w = 布局数字(r.w), h = 布局数字(r.h)
    if (x === null || y === null || w === null || h === null) continue
    if (w < 8 || h < 8) continue
    区域[k] = { x: x, y: y, w: w, h: h }
  }
  const 隐藏 = []
  for (const v of (Array.isArray(原.隐藏) ? 原.隐藏 : [])) {
    const 键 = String(v)
    if (布局可隐藏键.indexOf(键) >= 0 && 隐藏.indexOf(键) < 0) 隐藏.push(键)
  }
  const 缩放 = 规范缩放(原.缩放)
  if (!Object.keys(区域).length && !隐藏.length && !缩放) return { ok: false, 原因: '没有可用的区域/隐藏项/缩放（全被忽略）' }
  const 布局 = { format: 'eleckoi.gal-layout', version: 1 }
  if (缩放) 布局.缩放 = 缩放   /* 没给缩放就不写这个键：老文件/老卡一个字都不变 */
  布局.区域 = 区域
  /* 扩展两块面板的配置（task-33）：格式对了才放行，只带已知两段 */
  if (原.面板 && typeof 原.面板 === 'object' && !Array.isArray(原.面板)) {
    const 面板 = {}
    for (const k of ['设置', '图鉴']) {
      const v = 原.面板[k]
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue
      try {
        const t = JSON.stringify(v)
        if (t.length <= 200000) 面板[k] = JSON.parse(t)
      } catch (e) {}
    }
    if (Object.keys(面板).length) 布局.面板 = 面板
  }
  布局.隐藏 = 隐藏
  return { ok: true, 布局: 布局 }
}

/** 把布局写进 <页面目录>/assets/布局.json（目录不存在就建）。返回 报告.布局 那一份。 */
export function 写布局文件(页面目录, 原) {
  if (原 === undefined || 原 === null) return { 写了: false, 原因: '没给布局（老工程 / 预构建 ZIP 照旧）', 缩放: null }
  if (!页面目录) return { 写了: false, 原因: '给了布局但没给页面目录，没地方写', 缩放: null }
  const 规 = 规范布局(原)
  if (规 && 规.ok && 卡schema && typeof 卡schema.校验 === 'function') {
    try { const 布校 = 卡schema.校验(规.布局, '布局'); if (!布校.ok) console.warn('布局不符合卡schema（不拦导出）：' + 布校.错.slice(0, 3).join('；')) } catch (e) {}
  }
  if (!规.ok) return { 写了: false, 原因: 规.原因, 缩放: null }
  const 文件 = join(页面目录, 'assets', '布局.json')
  mkdirSync(dirname(文件), { recursive: true })
  writeFileSync(文件, JSON.stringify(规.布局, null, 2), 'utf8')
  return { 写了: true, 区域数: Object.keys(规.布局.区域).length, 缩放: 规.布局.缩放 || null }
}
/* ============================================================
   节点静态 CG 名归一（正式导出编译处 · 2026-11-25）
   ------------------------------------------------------------
   导图右栏「节点内演出」里选的是已登记素材名（进入节点/两者），
   但节点自己的 cg 字段可能还留着内部 id（如 cg1）或旧写法。
   页面只认 assets/manifest.json 的 cg 键：键对不上 → 一进节点就是空舞台。
   这里只在「本节点自己的 cg 名不在页面清单里」时做一次归一：
     · 手填且有效的名字 / 旧字符串 → 原样保留；
     · 名字本身是媒体库里的 id/代号/用途/旧名 → 换成它的页面名；
     · 媒体库查不到 → 用本节点 进入节点/两者 的 CG 演出值反查已登记名；
     · 都查不到 → 一个字都不改（不猜、不丢作者输入）。
   不写死工程/节点/序号：节点按自己的 id 取演出，素材按媒体清单查。
   ============================================================ */
function 归一节点CG(页面节点, 素材清单, 故事图, 媒体api, 媒体清单内容) {
  const 已登记 = (素材清单 && 素材清单.cg && typeof 素材清单.cg === 'object' && !Array.isArray(素材清单.cg)) ? 素材清单.cg : null
  if (!已登记) return []
  const 有 = function (名) { return !!名 && Object.prototype.hasOwnProperty.call(已登记, 名) }
  const 演出表 = {}
  for (const n of ((故事图 && 故事图.节点) || [])) {
    if (!n || n.id === undefined || n.id === null) continue
    演出表[String(n.id)] = Array.isArray(n.演出) ? n.演出 : []
  }
  /* 一个演出值 → 页面清单里的 CG 名。认三种写法：直接是页面键 / 媒体名称 / 代号或用途 */
  const 查名 = function (值) {
    const s = String(值 === undefined || 值 === null ? '' : 值).trim()
    if (!s) return ''
    if (有(s)) return s
    if (!媒体api || typeof 媒体api.查媒体 !== 'function' || !媒体清单内容) return ''
    let 条 = null
    try { 条 = 媒体api.查媒体(媒体清单内容, s) } catch (e) { return '' }
    if (!条) return ''
    const 类 = String(条.类别 || '').trim()
    if (类 && 类 !== 'CG') return ''
    const 名 = String(条.名称 || '').trim()
    if (有(名)) return 名
    const 用途 = String(条.用途 || '').trim()
    return 有(用途) ? 用途 : ''
  }
  const 改过 = []
  for (const pn of (页面节点 || [])) {
    if (!pn) continue
    const 原 = pn.cg
    const 是对象 = !!(原 && typeof 原 === 'object' && !Array.isArray(原))
    if (是对象 && 原.有 !== true) continue
    const 原名 = String(是对象 ? (原.名 === undefined || 原.名 === null ? '' : 原.名) : (typeof 原 === 'string' ? 原 : '')).trim()
    if (!原名 || 有(原名)) continue
    /* ① 名字本身能在媒体库里对上（内部 id / 代号 / 用途 / 旧名）→ 用它的页面名 */
    let 新名 = 查名(原名)
    /* ② 媒体库也对不上（内部 id 缺对应媒体）→ 用本节点 进入节点/两者 的 CG 演出反查 */
    if (!新名) {
      for (const 演 of (演出表[String(pn.id)] || [])) {
        if (!演 || typeof 演 !== 'object') continue
        if (String(演.类型 || '') !== 'CG') continue
        if (String(演.时机 || '进入节点') === '剧情中') continue
        for (const 值 of [演.值, 演.素材, 演.代号, 演.code]) {
          const 名 = 查名(值)
          if (名) { 新名 = 名; break }
        }
        if (新名) break
      }
    }
    if (!新名 || 新名 === 原名) continue
    if (是对象) pn.cg = Object.assign({}, 原, { 名: 新名 })
    else pn.cg = 新名
    改过.push({ 节点: pn.id, 从: 原名, 到: 新名 })
  }
  return 改过
}
/* ============================================================
   节点 BGM 落地（导出侧兜底，2026-11-26）
   ------------------------------------------------------------
   图适配.mjs 的 并节点演出() 已经把
   演出[类型=BGM，时机=进入节点/两者] 的「值」并进 音乐.bgm。
   这里只补两种真实差额：
     · 旧 graph 没写，但 storymap 同一节点有进入 BGM 演出；
     · 演出只登记了 素材/代号（#A1），没有 值。
   只认页面音频表（素材清单.audio.bgm）里已有路径的键；短号 / 媒体名
   经 媒体清单.查媒体 换成页面键。没有已登记素材就保持原样，不猜、不补曲库。
   节点已写明的 音乐.bgm 优先；变量触发里的条件曲、剧情中演出不在这里提取，
   它们由页面在进入节点时按运行时条件播（默认曲与条件曲可以并存）。
   作者显式停止走 变量触发.动作.类型=停止BGM；音乐.bgm=null 表示沿用当前轨。
   ============================================================ */
function 清文本(x) { return String(x === undefined || x === null ? '' : x).trim() }

function 是进入BGM演出(x) {
  if (!x || typeof x !== 'object') return false
  if (清文本(x.类型).toUpperCase() !== 'BGM') return false
  const 时机 = 清文本(x.时机) || '进入节点'
  return 时机 === '进入节点' || 时机 === '两者'
}

/* 一个引用（曲名 / 短号 / 媒体名）→ 页面音频表里真正能播的键。 */
function 页BGM键(引用, 素材清单, 媒体api, 媒体清单内容) {
  const s = 清文本(引用)
  const 表 = 素材清单 && 素材清单.audio && 素材清单.audio.bgm
  if (!s || !表 || typeof 表 !== 'object') return ''
  if (Object.prototype.hasOwnProperty.call(表, s) && 清文本(表[s])) return s
  let 条 = null
  try {
    if (媒体api && typeof 媒体api.查媒体 === 'function' && 媒体清单内容) 条 = 媒体api.查媒体(媒体清单内容, s)
  } catch (e) { 条 = null }
  if (!条 || typeof 条 !== 'object') return ''
  const 类 = 清文本(条.类别).toUpperCase()
  const 轨 = 清文本(条.轨道).toLowerCase()
  if ((类 && 类 !== 'BGM') || (轨 && 轨 !== 'bgm')) return ''
  for (const k of [条.名称, 条.用途, 条.code]) {
    const 键 = 清文本(k)
    if (键 && Object.prototype.hasOwnProperty.call(表, 键) && 清文本(表[键])) return 键
  }
  return ''
}

/* 场景音频只引用已进玩家素材表的轨道。 */
function 导出场景音频(原, 页面图, 素材清单, 原始媒体) {
  if (原 == null) return null
  if (typeof 原 !== 'object' || Array.isArray(原) || typeof 原.启用 !== 'boolean') throw new Error('场景音频需要配置对象及启用开关')
  if (!原.启用) return null
  if (!Array.isArray(原.规则)) throw new Error('场景音频.规则必须是数组')
  const 地点 = new Set((页面图.自动背景?.地点 || []).map(项 => 项.id))
  const 节点 = new Set(页面图.节点.map(项 => 项.id))
  const 天气 = new Set((自动背景配置?.天气表 || []).filter(项 => 项 !== '基础'))
  const 已用 = new Set()
  function 媒体键(引用, 表, 类别) {
    const 原值 = typeof 引用 === 'string' ? 引用 : 引用?.代号
    const 名 = 清文本(原值)
    if (!名) return ''
    const 条 = 媒体清单?.查媒体(原始媒体, 名)
    const 候选 = [名]
    if (条?.类别 === 类别) 候选.push(条.名称, 条.用途, 条.code)
    return 候选.map(清文本).find(键 => 键 && Object.hasOwn(表 || {}, 键) && 清文本(表[键])) || ''
  }
  function 音频键(引用, 轨道) {
    return 媒体键(引用, 素材清单.audio?.[轨道], 轨道 === 'bgm' ? 'BGM' : '环境音')
  }
  const 规则 = 原.规则.map((项, i) => {
    const 报错 = 说明 => { throw new Error('场景音频第 ' + (i + 1) + ' 条规则：' + 说明) }
    const 目标 = 项?.目标
    let 值 = typeof 项?.值 === 'string' ? 项.值.trim() : ''
    if (目标 === 'CG') 值 = 媒体键(项.值, 素材清单.cg, 'CG')
    else if (!(目标 === '地点' ? 地点 : 目标 === '节点' ? 节点 : 目标 === '天气' ? 天气 : null)?.has(值)) 值 = ''
    if (!值) 报错('目标须引用本卡登记的地点、天气、节点或 CG')
    const 唯一键 = 目标 + ':' + 值
    if (已用.has(唯一键)) 报错('已为此目标配置规则')
    已用.add(唯一键)
    if (项.主曲 != null && (typeof 项.主曲 !== 'object' || Array.isArray(项.主曲))) 报错('主曲必须是对象')
    const 动作 = 项.主曲?.动作 ?? '保持'
    if (!['保持', '停止', '切换'].includes(动作)) 报错('主曲动作只支持保持、停止和切换')
    const 主曲 = { 动作 }
    if (动作 === '切换') {
      主曲.素材 = 音频键(项.主曲.素材, 'bgm')
      if (!主曲.素材) 报错('主曲须引用已登记的 BGM')
    }
    const 原层 = 项.音层 ?? []
    if (!Array.isArray(原层)) 报错('音层必须是数组')
    const 音层 = 原层.map(层 => {
      const 轨道 = 层?.轨道
      if (!['ambient', 'bgm'].includes(轨道)) 报错('音层只支持环境音或 BGM')
      const 素材 = 音频键(层.素材, 轨道)
      if (!素材) 报错('音层须引用所选轨道的已登记素材')
      const 音量 = 层.音量 ?? 100, 循环 = 层.循环 ?? true
      if (!Number.isFinite(音量) || 音量 < 0 || 音量 > 100) 报错('音层音量须为 0–100 的数字')
      if (typeof 循环 !== 'boolean') 报错('音层循环须为布尔值')
      return { 轨道, 素材, 音量, 循环 }
    })
    return { 目标, 值, 主曲, 音层 }
  })
  return 规则.length ? { 启用: true, 规则 } : null
}

/* 只改 音乐.bgm：节点已写明的曲优先；空着才从 进入/两者 的演出里补。 */
function 补节点音乐(页面节点, 故事图, 素材清单, 媒体api, 媒体清单内容) {
  const 故事节点表 = {}
  for (const n of ((故事图 && 故事图.节点) || [])) {
    if (!n || n.id === undefined || n.id === null) continue
    故事节点表[String(n.id)] = n
  }
  for (const pn of (页面节点 || [])) {
    if (!pn || pn.id === undefined || pn.id === null) continue
    const 音 = (pn.音乐 && typeof pn.音乐 === 'object' && !Array.isArray(pn.音乐)) ? pn.音乐 : {}
    const 原 = 清文本(音.bgm)
    if (原) {
      const 键 = 页BGM键(原, 素材清单, 媒体api, 媒体清单内容)
      if (键 && 键 !== 原) pn.音乐 = Object.assign({}, 音, { bgm: 键 })
      continue
    }
    const 故事节点 = 故事节点表[String(pn.id)] || {}
    const 演出 = (Array.isArray(故事节点.演出) ? 故事节点.演出 : []).filter(是进入BGM演出)
    /* 和图适配同口径：先认第一条有「值」的进入演出；都没有值才用素材/代号反查。 */
    const 有值 = 演出.find(function (x) { return 清文本(x.值) })
    const 有码 = 演出.find(function (x) { return 清文本(x.素材) || 清文本(x.代号) || 清文本(x.code) })
    const 引们 = 有值 ? [有值.值] : (有码 ? [有码.素材, 有码.代号, 有码.code] : [])
    let 键 = ''
    for (const 引 of 引们) {
      键 = 页BGM键(引, 素材清单, 媒体api, 媒体清单内容)
      if (键) break
    }
    if (键) pn.音乐 = Object.assign({}, 音, { bgm: 键 })
  }
}
/* ---------------- 主编译 ---------------- */


const 事件正文规范 = (() => {
  const 沙箱 = {}
  沙箱.window = 沙箱
  runInContext(readFileSync(join(import.meta.dirname, '..', '..', 'prototype', '事件正文规范.js'), 'utf8'), createContext(沙箱))
  return 沙箱.事件正文规范
})()

export const 事件叙事说明 = 事件正文规范.叙事说明
export function 事件正文档案(条目, 分组 = 条目.group_id) {
  return { ...条目, group_id: 分组, enabled: false, trigger_mode: null, position: null, prompt_position_id: '',
    content_mode: 'plain_text', dynamic_mode: 'standard', agent_read_strategy: 'normal',
    agent_selection_hint: '', agent_read_condition: '', keywords: [], condition_keywords: [],
    keyword_condition: 'none', keyword_recursion_depth: 0 }
}
export const 事件关键词线索正文 = '当前话题碰到一条剧情线索。请核对事件控制条目，按可见的起因判断；只有程序批准开始后才演出。'
export function Gal事件阅读提示(标题) {
  return '有受管事件线索或正在推进受管事件时，读「' + 标题 + '」。若返回路径，只查与本轮行动相符的条目。' +
    '满足条目条件才原样抄本轮给出的编号信号，独立放在台词、旁白之后、选项行之前。不要编事件标签、编号或另写事件总结。'
}

const Gal输出表情段 = /\n*<!-- studio-gal-moods:start -->[\s\S]*?<!-- studio-gal-moods:end -->/g

const 本场目标占位 = 'ELECKOI_STUDIO_GAL_CURRENT_GOALS_V1'
const 本场目标编号 = 'studio-gal-current-goals'
const 本场目标标记 = 'eleckoi-studio-gal-current-goals:v1'
const 本场目标EJS = `<%# ${本场目标标记} %><%
try {
  var 场 = JSON.parse(getvar("_演出素材现场") || "{}");
  var 目标 = 场.本场目标;
  if (场.版本 === 1 && 场.回合凭据 && 场.节点 && 场.节点 === getvar("当前节点") &&
      目标?.失效 > Date.now() && Array.isArray(目标.项) && 目标.项.length) {
%>【本场开放目标｜可选提议】 <%- JSON.stringify(目标.项) %>
只有本轮可见正文已经由指定角色或旁白完整演出全部证据时，才另写一行可选提议。示例：
【目标提议】{"id":"实际目标ID","证据位":[{"位":"声明里的证据位","msgId":"$current","片段":"本轮可见正文里逐字的片段"}]}
不替玩家决定，不将证据写进选项或元数据；没有完整证据时省略整行。<% } } catch (_) {} %>`

export const Gal本场目标现场变量 = [
  { id: 'v-studio-stage-media', 名: '_演出素材现场', 类型: 'string', 初值: '', 说明: '程序维护的当前回合演出现场。' },
  { id: 'v-studio-gal-goal-ledger', 名: '_Gal目标回执', 类型: 'string', 初值: '', 说明: '程序维护的已提交目标回执。' },
]
export function 有Gal本场目标(图) {
  return Array.isArray(图?.节点) && 图.节点.some(节点 => Array.isArray(节点?.目标) && 节点.目标.length)
}
export function 是Gal本场目标条目(项) {
  return /^studio-gal-current-goals(?:-\d+)?$/.test(项?.id) &&
    (项?.content === 本场目标占位 || 项?.body === 本场目标占位)
}
export function 是Gal本场目标规则(项) {
  return 项?.targets?.includes('SettingContent') && 项.pattern === '^' + 本场目标占位 + '$' &&
    typeof 项.replacement === 'string' && 项.replacement.startsWith('<%# ' + 本场目标标记 + ' %>')
}
function 本场目标可用编号(占用) {
  const 已占 = new Set(占用.map(项 => 项?.id))
  let id = 本场目标编号
  for (let 序 = 2; 已占.has(id); 序++) id = 本场目标编号 + '-' + 序
  return id
}
export function Gal本场目标条目(占用) {
  return { id: 本场目标可用编号(占用), 标题: '本场开放目标', 正文: 本场目标占位 }
}
export function Gal本场目标规则(占用) {
  return { id: 本场目标可用编号(占用), name: '本场开放目标（原生）', pattern: '^' + 本场目标占位 + '$',
    replacement: 本场目标EJS.split('$').join('$$'), targets: ['SettingContent'], enabled: true,
    prompt_only: true, promptOnly: true, display_only: false, displayOnly: false, order: 0 }
}

export function 写入Gal公共格式(条目们, 新建, 有换装, 有好感关系 = false) {
  const mood = 'mood 仅选一项：' + 素材登记.Gal立绘表情.join('/')
  const 旧场景 = '首次建立或实际换景时，在新场第一句前写【场景】标准地名。短地名建议2–8字，已有长专名照原名。'
  const 场景 = '首次建立或实际换景时，在新场第一句前写【场景】地名。' + globalThis.演出素材.场景命名规则()
  const 好感提示 = '本轮互动若确实触动或疏远了在场角色，可在正文末尾控制区单独附一行 @@H 角色名 +小/+中/+大 简短原因@@（疏远用 -小/-中/-大，只写档位不写具体数字；寻常寒暄无明显波动则省略）。'
  const 格式 = 条目们.filter(词条 => /^输出格式规定(?:（新窗口）)?$/.test(词条?.title || '') &&
    词条.content_mode === 'plain_text' && typeof 词条.content === 'string')
  for (const 词条 of 格式) 词条.content = 词条.content.replace(Gal输出表情段, '').replaceAll(旧场景, 场景)
  const 主 = 格式.find(词条 => 词条.title === '输出格式规定' && 词条.enabled !== false && 词条.trigger_mode === 'always')
  let 已有场景规则 = false
  if (主) {
    主.content = 主.content.replace(
      /<!-- gal:场景切换_背景_BGM:start -->[\s\S]*?<!-- gal:场景切换_背景_BGM:end -->/g,
      块 => {
        const 规整 = 块.replace('场景首次建立或实际切换时，在新场第一句前写【场景】地点。', 场景)
        if (规整.includes(场景)) 已有场景规则 = true
        return 规整
      })
  }
  const 受管 = 已有场景规则 || 主?.content.includes(场景) ? [] : [场景]
  if (有换装) 受管.push('写换装指令前核对「本场人物」的登记候选；实际换装必须先写【服装】角色｜登记服装名，再写剧情；只在正文描述不算换装。服装、表情各选一个已登记名称，同义词归一；服装未写则沿用。')
  if (有好感关系 && (!主 || !主.content.includes('@@H '))) 受管.push(好感提示)
  if (!主 || !主.content.split(/\r?\n/).some(行 => 行.trim() === mood)) 受管.unshift(mood)
  if (!受管.length) return 条目们
  const 段 = '<!-- studio-gal-moods:start -->\n' + 受管.join('\n') + '\n<!-- studio-gal-moods:end -->'
  if (主) 主.content = 主.content.trimEnd() + '\n\n' + 段
  else 条目们.push(新建(段))
  return 条目们
}

/* 导出玩家卡时自动剥离旧卡「输出格式规定」里附带的制卡期 <人物>/<演法> 模板段（仅属制卡期规范，不占运行期常驻 Token） */
export function 剥离制卡期人物词条段(原文) {
  return String(原文 || '')
    .replace(/\r?\n*### 人物词条与标签\r?\n[\s\S]*?【人物词条统一格式[\s\S]*?(?=\r?\n## |\r?\n### |$)/g, '')
    .trimEnd()
}
export function 整理Gal输出格式(原文, 示例角色 = '', 含沈澄 = false) {
  const 替换角 = String(示例角色 || '').trim() || '角色名'
  let 文本 = 剥离制卡期人物词条段(原文)
  if (!含沈澄) {
    文本 = 文本
      .replace(/<say\s+who="沈澄"/g, '<say who="' + 替换角 + '"')
      .replace(/<narrate>沈澄摘下一侧耳机。<\/narrate>/g, '<narrate>' + 替换角 + '停下脚步，轻轻侧过头。</narrate>')
      .replace(/【say\s+沈澄\s+/g, '【say ' + 替换角 + ' ')
      .replace(/【narrate】沈澄摘下一侧耳机。【\/narrate】/g, '【narrate】' + 替换角 + '停下脚步，轻轻侧过头。【/narrate】')
  }
  return 文本.replace(/\n*<!-- gal:选项块:start -->\s*([\s\S]*?)\s*<!-- gal:选项块:end -->/g, (块, 段) => {
    if (段.startsWith('### 应用页 · galgame 选项块') && (段.includes('就把候选交给这块选项板') || 段.includes('正常 Gal 回复给三或四项本轮 AI 候选'))) return ''
    if (段.startsWith('正文末行写三或四个不同且当下可行的动作。') && 段.endsWith('@@O 行动一｜行动二｜行动三@@')) return ''
    return 块
  })
    .replace(/\n*<!-- gal:(?:设置菜单|CG_图鉴库|状态栏_HUD|场景切换_背景_BGM):start -->[\s\S]*?<!-- gal:(?:设置菜单|CG_图鉴库|状态栏_HUD|场景切换_背景_BGM):end -->/g, '')
    .replace(/(?:^|\r?\n)### [1-5]\. (?:输出格式规定（(?:设置菜单|CG 图鉴库)）|应用页 · galgame (?:状态栏|选项块|场景切换))(?=\r?\n|$)/g, '')
    .replace(/^(## 对话与立绘格式（say 协议 · 导图演出自动生成）\r?\n(?:\r?\n)*### 台词怎么写（每轮都照这个来）\r?\n)((?:(?:· [^\r\n]*| {2}【say[^\r\n]*|### 立绘怎么切)(?:\r?\n|$))+)/gm,
      (原, 小标题, 旧段) => 旧段.includes('格式：【say 角色 心情】')
        ? 小标题 + globalThis.演出素材.台词怎么写行(替换角).join('\n') + '\n'
        : 原)
    .replace(/^.*?。每条完整剧情回复在正文末行单独写（若用角色外层标签，写在其闭合标签之前） `@@O [^\r\n]*?(?=\r?$)/gm,
      行 => 行.slice(0, 行.indexOf('。每条完整剧情回复') + 1))
    .replace(/^(?:### 本轮行动候选\r?\n)?每条完整剧情回复附一行 @@O .*?(?:\r?\n|$)/gm, '')
    .replace(/^(有受管事件线索或正在推进受管事件时，读「([^」\r\n]+)」。)([^\r\n]*)(?:\r?\n|$)/gm,
      (行, 旧句, 标题, 续句) => !续句 || 旧句 + 续句 === Gal事件阅读提示(标题) ? '' : 行)
    .replace(/^(?:按触发条件使用下列格式；本轮未发生的变化省略。\r?\n)?(?:\r?\n---\r?\n)+(?=\r?\n*## )/m, '')
    .replace(/(?:\r?\n---\r?\n){2,}/g, '\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()
}
export function 事件线索签名(线索, 包含关键词 = false) {
  const 略过 = new Set(['id', 'title', 'created_at', 'updated_at', 'order', 'view_order', 'group_view_order', 'tree_view_order'])
  if (!包含关键词) 略过.add('keywords')
  return JSON.stringify(Object.keys(线索).filter(k => !略过.has(k)).sort().map(k => [k, 线索[k]]))
}
export function 合并事件关键词线索(线索们) {
  const 组 = new Map()
  for (const 线索 of 线索们) {
    const 键 = 事件线索签名(线索)
    const 旧 = 组.get(键)
    if (旧) 旧.keywords = [...new Set([...旧.keywords, ...线索.keywords])]
    else 组.set(键, { ...线索 })
  }
  return [...组.values()]
}
export function 事件召回关键词(e) {
  const flags = Array.isArray(e?.flags) ? e.flags : []
  if (!flags.includes('keyword') || flags.includes('ondemand') || flags.includes('always')) return []
  return [...new Set((Array.isArray(e.aliases) ? e.aliases : [])
    .filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()))]
}

export function 仅作者设定(条) {
  return 条?.visibility === 'restricted' || 条?.flags?.includes?.('restricted')
}

export function 事件词条骨干(e) {
  if (e?.board !== 'event' || e.enabled === false || e.kind === 'opening' ||
      e.content?.mode === 'ejs' || !e.id || !String(e.title || '').trim()) return null
  const { 起因, 经过, 结果 } = 事件正文规范.解析(e.body)
  const 原因 = 事件正文规范.起因分项(起因)
  if (!Object.values(原因).some(Boolean) || !经过 || !结果) return null
  const 关键词 = 事件召回关键词(e)
  const 查阅提示 = e.hintUse !== false && typeof e.hint === 'string' ? e.hint.trim() : ''
  return { ...原因, 经过, 结果, 条目ID: e.id,
    ...(查阅提示 && 查阅提示 !== 'null' ? { 查阅提示 } : {}), ...(关键词.length ? { 召回关键词: 关键词 } : {}) }
}

function 安全信号号(n) { return Number.isSafeInteger(n) && n > 0 }
const 非事件节点 = /^(?:概念|人物|实体|规则|结构|汇合|分流|连接|占位)(?:节点|点)?$/

export function 事件节点配对(n, 条目, 记录ID) {
  if (!n || n.结构节点 === true || 非事件节点.test(String(n.类型 || '').trim())) return null
  const 明示 = typeof n.匹配词条 === 'string' && n.匹配词条
  if (明示) return 条目.find(e => e.id === 明示) || null
  const 引用 = (Array.isArray(n.关联词条) ? n.关联词条 : []).map(x => typeof x === 'string' ? x : x?.id || x?.标题)
  const 只一条 = a => a.length === 1 ? a[0] : null
  const 按ID = 条目.filter(e => 引用.includes(e.id))
  // 作者当前明确关联的词条 ID 优先；旧登记可帮助区分多个仍关联的事件。
  if (按ID.length) return 只一条(按ID) || 按ID.find(e => e.id === 记录ID) || null
  const 旧绑定 = 记录ID && 条目.find(e => e.id === 记录ID)
  if (旧绑定) return 旧绑定
  const 按引用 = 条目.filter(e => 引用.includes(e.title))
  if (按引用.length) return 只一条(按引用)
  return 只一条(条目.filter(e => e.title === n.标题))
}

export function 登记设定库事件(库, 图, 条目们) {
  const 路 = join(库, 'event-signal-index.json')
  const 原 = existsSync(路) ? JSON.parse(readFileSync(路, 'utf8')) : {}
  const 词 = (条目们 || []).filter(e => e?.board === 'event')
  const 编号 = Object.assign(Object.create(null), 原.条目编号 || {})
  const 绑定 = Object.assign(Object.create(null), 原.图节点条目 || {})
  const 图号 = 图?.事件信号编号表 || {}
  let 序号 = Math.max(安全信号号(原.序号) ? 原.序号 : 0, 安全信号号(图?.事件信号序号) ? 图.事件信号序号 : 0)
  for (const n of Object.values(图号).concat(Object.values(编号))) if (安全信号号(n)) 序号 = Math.max(序号, n)
  const 保留号 = new Set(Object.values(编号).filter(安全信号号))
  for (const n of 图?.节点 || []) {
    const e = 事件节点配对(n, 词, 绑定[n.id])
    if (!e || !事件词条骨干(e)) continue
    绑定[n.id] = e.id
    const 号 = 图号[n.id]
    if (!安全信号号(编号[e.id]) && 安全信号号(号) && !保留号.has(号)) {
      编号[e.id] = 号
      保留号.add(号)
    }
  }
  for (const e of 词) {
    if (!事件词条骨干(e) || 安全信号号(编号[e.id])) continue
    if (序号 >= Number.MAX_SAFE_INTEGER) throw new Error('事件编号已超出可分配范围')
    编号[e.id] = ++序号
  }
  const 候 = { 序号, 条目编号: 编号, 图节点条目: 绑定 }
  if (Object.keys(编号).length && JSON.stringify(原) !== JSON.stringify(候)) {
    const 临时 = 路 + '.' + randomUUID() + '.tmp'
    try {
      writeFileSync(临时, JSON.stringify(候, null, 2) + '\n', 'utf8')
      renameSync(临时, 路)
    } finally { rmSync(临时, { force: true }) }
  }
  return 候
}

export function 设定库事件运行图(图, 条目们, 登记) {
  const 条目 = (条目们 || []).filter(e => e?.board === 'event')
  const 绑定 = 登记?.图节点条目 || {}, 编号 = 登记?.条目编号 || {}
  const 已配 = new Set(), 已号 = new Set()
  const 表 = Object.create(null)
  const 节点 = (图?.节点 || []).map(n => {
    const e = 事件节点配对(n, 条目, 绑定[n.id])
    if (!e || !事件词条骨干(e) || 已配.has(e.id)) return n
    const 号 = 编号[e.id] || 图?.事件信号编号表?.[n.id]
    if (!安全信号号(号) || 已号.has(号)) return n
    表[n.id] = 号
    已配.add(e.id)
    已号.add(号)
    return { ...n, 匹配词条: e.id, 关联词条: [e.id].concat(n.关联词条 || []) }
  })
  for (const e of 条目) {
    const 号 = 编号[e.id]
    if (!安全信号号(号) || 已号.has(号) || 已配.has(e.id) || !事件词条骨干(e)) continue
    let id = 'studio-library-event-' + 号
    while (节点.some(n => n.id === id)) id += '-'
    节点.push({ id, 标题: e.title, 类型: '事件', 关联词条: [e.id], 设定库独立事件: true })
    表[id] = 号
    已号.add(号)
  }
  let 起点 = 图?.起点 || ''
  if (!起点 && Object.keys(表).length) {
    起点 = 'studio-free-talk-origin'
    while (节点.some(n => n.id === 起点)) 起点 += '-'
    节点.unshift({ id: 起点, 标题: '自由对话', 类型: '结构', 结构节点: true })
  }
  return { ...图, 节点, 起点, 连线: 图?.连线 || [], 事件信号编号表: 表,
    事件信号序号: Math.max(图?.事件信号序号 || 0, 登记?.序号 || 0) }
}

export function 导图事件信号定义(图, 条目们) {
  const 定义 = Object.create(null)
  const 条目 = (条目们 || []).filter(e => e?.board === 'event')
  for (const n of (图?.节点 || [])) {
    const 编号 = 图.事件信号编号表?.[n.id]
    if (!Number.isSafeInteger(编号) || 编号 <= 0) continue
    const 词条 = 事件节点配对(n, 条目)
    const 骨干 = 事件词条骨干(词条)
    if (!骨干) continue
    const 图起因 = 事件正文规范.起因分项(n.因)
    定义[n.id] = {
      ...骨干,
      必须成立: [...new Set([骨干.必须成立, 图起因.必须成立].filter(Boolean))].join('\n'),
      仅供参考: [...new Set([骨干.仅供参考, 图起因.仅供参考].filter(Boolean))].join('\n'),
      // 入场用图的绑定保持不变。词条登记的实际场所可用于玩家核对进场。
      ...(!仅作者设定(词条) && 词条.scene_anchor?.locations?.length ?
        { 核对场所: 词条.scene_anchor.locations } : {})
    }
  }
  return 定义
}
export function 事件完成布尔表(图, 定义) {
  const 表 = Object.create(null)
  for (const n of (图?.节点 || [])) {
    if (!Object.hasOwn(定义 || {}, n.id)) continue
    const 完成 = Object.create(null)
    const 写 = (名, 值) => {
      if (typeof 名 === 'string' && 名 && !/^(?:当前节点$|剧情_|_)/.test(名) && typeof 值 === 'boolean') 完成[名] = 值
    }
    for (const 名 of (n.置位 || [])) 写(名, true)
    for (const 名 of (n.结算?.置位 || [])) 写(名, true)
    for (const [名, 值] of Object.entries(n.结算?.变更 || {})) 写(名, 值)
    for (const x of [...(n.关系影响 || []), ...(n.结算?.关系影响 || [])]) {
      if (['', '=', '==', '设'].includes(x?.方向 || '')) 写(x?.变量, x?.幅度)
    }
    if (Object.keys(完成).length) 表[n.id] = 完成
  }
  return 表
}
function 读取作者事件条目(工程目录, 板块 = 'event') {
  const 条目 = []
  function 扫描(目录) {
    for (const 项 of readdirSync(目录, { withFileTypes: true })) {
      const 路径 = join(目录, 项.name)
      if (项.isDirectory()) {
        扫描(路径)
      } else if (项.isFile() && 项.name.endsWith('.md')) {
        const 文 = readFileSync(路径, 'utf8')
        const 头 = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(文)
        if (!头) continue
        const 取字段 = 名 => {
          const 值 = (new RegExp('^' + 名 + ':[ \\t]*(.*)$', 'm').exec(头[1]) || [])[1]?.trim()
          if (!值 || !值.startsWith('"')) return 值 || ''
          try { return JSON.parse(值) } catch { return '' }
        }
        if (板块 === 'entity') {
          if (['person_main', 'person_minor'].includes(取字段('sub'))) 条目.push({ id: 取字段('id'), title: 取字段('title') })
          continue
        }
        // 和作者文件中的 content_type 对象同口径；兼容旧 content 对象和内联写法。
        const 类型块 = /^(content_type|content):[ \t]*([^\r\n]*)(?:\r?\n((?:[ \t]+[^\r\n]*(?:\r?\n|$))*))?/gm
        const 类型们 = Array.from(头[1].matchAll(类型块))
        const 类型 = 类型们.find(x => x[1] === 'content_type') || 类型们.find(x => x[1] === 'content')
        const 行内 = 类型?.[2]?.trim() || ''
        const 模式 = /^[ \t]+mode:[ \t]*["']?([\w-]+)/m.exec(类型?.[3] || '')?.[1] ||
          (行内.startsWith('{') ? /(?:\{|,)\s*["']?mode["']?\s*:\s*["']?([\w-]+)/.exec(行内)?.[1] : '') ||
          (行内 === 'ejs' ? 'ejs' : '') || (!类型 ? 取字段('content_mode') : '')
        const 取词表 = (名, 范围 = 头[1]) => {
          const 单行 = (new RegExp('^' + 名 + ':[ \\t]*(.*)$', 'm').exec(范围) || [])[1]?.trim() || ''
          if (单行.startsWith('[')) {
            try { const 表 = JSON.parse(单行); if (Array.isArray(表)) return 表 } catch (e) {}
          }
          const 块 = new RegExp('^' + 名 + ':[ \\t]*\\r?\\n((?:[ \\t]+-[ \\t]+[^\\r\\n]+(?:\\r?\\n|$))+)', 'm').exec(范围)?.[1]
          return 块 ? 块.split(/\r?\n/).filter(Boolean).map(x => {
            const 值 = x.replace(/^[ \t]*-[ \t]+/, '').trim()
            if (值.startsWith('"')) { try { return JSON.parse(值) } catch (e) { return '' } }
            return 值
          }) : []
        }
        const 条件块 = (/^condition:[ \t]*\r?\n((?:[ \t]+[^\r\n]+(?:\r?\n|$))+)/m.exec(头[1])?.[1] || '').replace(/^  /gm, '')
        const 条件模式 = /^mode:[ \t]*["']?(any|all|not_any)\b/m.exec(条件块)?.[1]
        const 线索条件 = 条件模式 ? { 模式: 条件模式, 附加词: 取词表('keywords', 条件块) } : null
        const 线索递归 = Math.max(0, Math.min(3, Number(取字段('keyword_recursion_depth')) || 0))
        条目.push({ id: 取字段('id'), title: 取字段('title'), board: 'event', sub: 取字段('sub'), body: 文.slice(头[0].length),
          enabled: 取字段('enabled') !== 'false', kind: 取字段('kind'), content: { mode: 模式 },
          hint: 取字段('selection_hint') || 取字段('hint'), hintUse: 取字段('selection_hint_use') !== 'false',
          visibility: 取字段('visibility'), flags: 取词表('flags'), aliases: 取词表('aliases'),
          scene_anchor: { locations: 取词表('scene_locations') }, 线索条件, 线索递归 })
      }
    }
  }
  const 目录 = join(工程目录, 'vault', 'entries', 板块)
  if (existsSync(目录)) 扫描(目录)
  return 条目
}
function 事件前置线(l) {
  return !l.选项 && l.条件?.类型 === '事件状态' && l.条件.状态 === '已完成' && l.条件.事件ID === l.从
}
export function 事件信号提示正文(定义) {
  if (!Object.keys(定义 || {}).length) return ''
  return `<% try {
var 轮 = JSON.parse(getvar("_事件信号运行") || "{}").本轮;
var 现场 = JSON.parse(getvar("_演出素材现场") || "{}");
// 已绑定本轮现场的提示随原输入快照重放，不因等待网络或重试超过五分钟而丢失。
// 旧卡没有现场凭据时仍保留短时有效期；节点与下方输入签名始终必须匹配。
var 绑定本轮 = !!轮?.标记 && 现场?.回合凭据 === 轮.标记 && 现场.节点 === 轮.节点;
if (轮?.标记 && 轮.节点 === getvar("当前节点") && (绑定本轮 || (!现场?.回合凭据 && Date.now() <= 轮.失效))) {
var 串 = [getChatMessage(-1, "user"), getChatMessage(-2, "user")].map(s => String(s || "").trim()).join("\\x01"), 签 = 2166136261;
for (var i = 0; i < 串.length; i++) 签 = Math.imul(签 ^ 串.charCodeAt(i), 16777619);
if (轮.签 === 签) {
var 出 = Array.isArray(轮.项) ? 轮.项.map(项 => 项[1] + (项[3] ? "｜" + 项[3] : "")).join("\\n") : 轮.文;
if (typeof 轮.表白演法 === "string") 出 = [出, 轮.表白演法].filter(Boolean).join("\\n");
if (typeof 出 === "string") {
%><%- 出 %><% } } } } catch (e) {} %>`
}
export function 目标CG发布身份(节点们, 媒体api, 媒体, 范围) {
  const 身份 = Object.create(null)
  const 条目 = (媒体?.条目 || []).filter(条 => 条.类别 === 'CG' && 条.code &&
    媒体api?.媒体适合当前卡(条, 范围) && 媒体api.已绑(条))
  for (const 节点 of 节点们 || []) {
    for (const 目标 of Array.isArray(节点.目标) ? 节点.目标 : []) {
      const 原 = 目标?.奖励?.CG
      for (const 值 of Array.isArray(原) ? 原 : [原]) {
        const 名 = typeof 值 === 'string' ? 值.trim() : ''
        if (!名 || ['__proto__', 'constructor', 'prototype'].includes(名)) continue
        const 按码 = 条目.find(条 => 条.code === 名)
        const 候选 = 按码 ? [按码] : 条目.filter(条 => 条.名称 === 名 || 条.用途 === 名)
        const 匹配 = 候选.length === 1 ? 候选[0] : null
        身份[名] = 匹配 ? { 名: 匹配.名称 || 匹配.用途 || 匹配.code, 码: 匹配.code } : { 名, 码: '' }
      }
    }
  }
  return 身份
}

function 收编译图(工程目录, 卡信息名) {
  const 导图文件 = join(工程目录, 'vault', 'storymap.json')
  const 图文件 = join(工程目录, 'graph.json')
  if (!existsSync(导图文件)) return { 故事图: null, 原图: 读json(图文件, null), 图文件, 需写: false }
  try {
    const 故事图 = JSON.parse(readFileSync(导图文件, 'utf8'))
    const 旧图 = existsSync(图文件) ? JSON.parse(readFileSync(图文件, 'utf8')) : null
    const 期旧 = !旧图 || statSync(导图文件).mtimeMs > statSync(图文件).mtimeMs
    const 缺运行字段 = !!旧图 && (故事图.节点 || []).some(sn => {
      if (!sn?.id) return false
      const gn = (旧图.节点 || []).find(x => x?.id === sn.id)
      return gn && ((sn.支线 && !gn.支线) ||
        (Array.isArray(sn.机会点) && sn.机会点.length && !(Array.isArray(gn.机会点) && gn.机会点.length)))
    })
    const 编号变化 = !!旧图 && (旧图.事件信号序号 !== 故事图.事件信号序号 ||
      JSON.stringify(旧图.事件信号编号表) !== JSON.stringify(故事图.事件信号编号表))
    const 需写 = 期旧 || 缺运行字段 || 编号变化
    const 原图 = 需写 ? 图适配(故事图, 卡信息名 ? { 卡名: 卡信息名 } : {}) : 旧图
    return { 故事图, 原图, 图文件, 需写 }
  } catch (e) {
    throw new Error('图适配：' + String(e?.message || e).replace(/^图适配：/, ''))
  }
}

function 自动背景本卡地点(卡信息, 图, 原始媒体) {
  if (图?.模式 !== 'galgame' || !卡信息.自动背景?.启用 || !自动背景配置) return []
  return 媒体清单?.卡内地点(自动背景配置.吸收现有(自动背景配置.规范配置(卡信息.自动背景), {
    媒体api: 媒体清单, 媒体清单: 原始媒体, 卡型: 'galgame'
  })) || []
}

function 装配自动背景(原, 图, 故事图, 登记, 原始媒体, 本卡地点, 页面图) {
  if (!自动背景配置) throw new Error('自动背景配置存在，但编译链没读到 prototype/自动背景配置.js（' + 自动背景配置哪来的 + '）')
  if (typeof 原 !== 'object' || Array.isArray(原)) throw new Error('自动背景配置：vault/card.json 的「自动背景」必须是对象')
  const 中文地点匹配 = 本卡地点.length > 0
  const 导出 = 自动背景配置.导出配置(原, {
    媒体api: 媒体清单, 媒体清单: 原始媒体, 故事图, 玩家发布: true,
    素材api: 素材登记, 素材登记: 登记, 页面素材: 图.素材 || {},
    卡型: 图.模式 === 'galgame' ? 'galgame' : 'normal', 中文地点匹配
  })
  页面图.自动背景 = 中文地点匹配 ? { ...导出.配置, 中文地点匹配: true, 仅确认地点: true } : 导出.配置
  for (const pn of 页面图.节点) {
    if (pn?.id && 导出.节点背景[pn.id]) pn.背景配置 = 导出.节点背景[pn.id]
  }
  return 导出
}

let 预览玩家引擎
function 取预览玩家引擎() {
  if (预览玩家引擎) return 预览玩家引擎
  const 沙箱 = createContext({ console })
  const 路 = join(import.meta.dirname, '..', '页面', '引擎.js')
  runInContext(readFileSync(路, 'utf8'), 沙箱, { filename: 路 })
  if (typeof 沙箱.引擎?.自动背景决策 !== 'function') throw new Error('玩家自动背景决策不可用')
  预览玩家引擎 = 沙箱.引擎
  return 预览玩家引擎
}

/* 遍历真实算法的并列分支，每次重跑纯决策，不取代正式随机源。 */
export function 预览作者自动背景(工程目录, 请求 = {}) {
  const 卡 = 读json(join(工程目录, 'vault', 'card.json'), {}) || {}
  const 配置 = Object.hasOwn(请求, '配置') ? 请求.配置 : 卡.自动背景
  if (!配置 || typeof 配置 !== 'object' || Array.isArray(配置)) throw new Error('请提供当前卡的自动背景配置。')
  const { 故事图, 原图 } = 收编译图(工程目录, String(卡.name || '').trim())
  if (!原图 || 原图.模式 !== 'galgame') throw new Error('请先保存 Galgame 剧情导图，再预览地点匹配。')
  const 媒体文件 = join(工程目录, 'vault', 'media', 'manifest.json')
  const 原始媒体 = existsSync(媒体文件) ? JSON.parse(readFileSync(媒体文件, 'utf8')) : null
  const 节点 = String(请求.节点 ?? 原图.起点 ?? '').trim()
  if (节点 && !(原图.节点 || []).some(n => n?.id === 节点)) throw new Error('所选节点不在当前 Galgame 导图。')
  const 页面图 = { 节点: (原图.节点 || []).map(n => ({ ...n, 场景: n.场景 || null })) }
  const 登记 = 读登记表(工程目录)
  const 地点索引 = 自动背景本卡地点({ ...卡, 自动背景: 配置 }, 原图, 原始媒体)
  const 装配 = 装配自动背景(配置, 原图, 故事图, 登记, 原始媒体, 地点索引, 页面图)
  const 试报 = 请求.已发生 ?? {}
  if (!试报 || typeof 试报 !== 'object' || Array.isArray(试报)) throw new Error('已发生应为地点、时段、天气或季节对象。')
  const 已发生 = { 已确认: true }
  for (const 键 of ['地点', '时段', '天气', '季节']) {
    if (!Object.hasOwn(试报, 键)) continue
    const 值 = 试报[键]
    const 短字 = x => typeof x === 'string' && x.length <= 200
    if (!(短字(值) || (键 === '天气' && Array.isArray(值) && 值.length <= 24 && 值.every(短字)))) {
      throw new Error('请使用有效的预览' + 键 + '。')
    }
    已发生[键] = 值
  }
  const 引擎 = 取预览玩家引擎()
  const 待试 = [[]], 已排 = new Set(['[]']), 候选 = new Map()
  const 上限 = 64
  let 截断 = false, 次数 = 0
  while (待试.length && 次数 < 上限) {
    const 路径 = 待试.shift(), 已选 = [], 并列 = []
    let 地点匹配 = null, 选图匹配 = null
    const 决策 = 引擎.自动背景决策({
      图: 页面图, 节点, 变量: 请求.变量, 当前: 请求.当前, 已发生,
      预览原色: 请求.预览原色 === true,
      观察地点: 记录 => { 地点匹配 = 记录 },
      观察选图: 记录 => { 选图匹配 = 记录 },
      选并列: (数, 类型) => {
        const 深 = 已选.length, 选择 = 路径[深] ?? 0
        已选.push(选择)
        if (数 > 1) 并列.push({ 类型: 类型 || '候选', 总数: 数, 序号: 选择 + 1 })
        if (深 >= 路径.length) {
          for (let i = 1; i < 数; i++) {
            if (次数 + 待试.length >= 上限 - 1) { 截断 = true; break }
            const 新 = 已选.slice(0, -1).concat(i), 键 = JSON.stringify(新)
            if (!已排.has(键)) { 已排.add(键); 待试.push(新) }
          }
        }
        return 选择
      }
    })
    次数++
    const 键 = JSON.stringify([决策.地点ID, 决策.地址, 决策.代号, 决策.规则ID, 决策.动作, 决策.方式, 地点匹配?.层级])
    if (!候选.has(键)) 候选.set(键, { 决策, 地点匹配, 选图匹配, 并列 })
  }
  return { ok: true, 节点, 候选: [...候选.values()], 截断: 截断 || !!待试.length, 决策次数: 次数,
    配置问题: 装配.问题, 仅预览: true }
}

export function 编译(工程目录, 选项) {
  const 规格 = 读json(join(工程目录, '规格.json'), {})
  const 池 = 读json(join(工程目录, '候选池.json'), { 候选: [] })
  const 映射 = 读json(join(工程目录, '映射.json'), { 人工覆盖: [] })
  /* **先把导图转过来（P0-1）。**
     工作室画的是 vault/storymap.json，编译器要的是 graph.json ——
     作者不该手动导一遍。只在「能拿到 storymap 且 graph.json 缺失或更旧」时才适配，
     老工程（没有 vault/storymap.json）行为完全不变。 */
  let 图适配说明 = '没需要适配（没有 vault/storymap.json，或 graph.json 已经是新的）'
  /* ============================================================
     **卡名绝不能写「未命名」**（2026-10-19 · O5）
     ------------------------------------------------------------
     导图（storymap.json）本身不存卡名；图适配以前只认 故事图.卡名，
     于是导出的 graph.json 卡名永远是「未命名」，前端标题页也跟着叫未命名。
     这里按「工程 vault/card.json 的卡名 → 故事图.卡名 → 工程目录名」依次取，
     既传给图适配，也在复用旧 graph.json 时把它补正（老工程不用重画导图）。
     ============================================================ */
  const 卡信息 = 读json(join(工程目录, 'vault', 'card.json'), null) || {}
  const 卡信息名 = String(卡信息.name || '').trim()
  const 卡名给 = 卡信息名 || basename(工程目录)
  /* 自动背景与媒体正则共用同一份工程媒体库读取，不另拉一份素材表。 */
  const 媒体文件 = join(工程目录, 'vault', 'media', 'manifest.json')
  const 原始媒体 = existsSync(媒体文件) ? 读json(媒体文件, null) : null
  let 选用媒体 = 原始媒体
  const { 故事图, 原图, 图文件, 需写 } = 收编译图(工程目录, 卡信息名)
  if (需写) {
    writeFileSync(图文件, JSON.stringify(原图, null, 2), 'utf8')
    图适配说明 = '已从导图生成 graph.json'
    console.log('图适配：已从导图生成 graph.json（' + 图文件 + '）')
  }
  const 作者事件 = 读取作者事件条目(工程目录)
  const 事件登记 = 登记设定库事件(join(工程目录, 'vault'), 故事图 || 原图, 作者事件)
  const 信号图 = 设定库事件运行图(故事图 || 原图, 作者事件, 事件登记)
  const 有信号 = Object.keys(信号图.事件信号编号表).length > 0
  const 图 = 原图 || (有信号 ? 图适配({ 起点: 信号图.起点,
    节点: 信号图.节点.filter(n => n.id === 信号图.起点), 连线: [] }, { 卡名: 卡名给 }) : null)
  if (!图) throw new Error('读不到 graph.json')
  if (有信号 && (!故事图?.起点 && (!原图?.起点 || 故事图))) {
    图.起点 = 信号图.起点
    if (!图.节点.some(n => n.id === 图.起点)) {
      const 锚 = 信号图.节点.find(n => n.id === 图.起点)
      图.节点.unshift(图适配({ 起点: 锚.id, 节点: [锚], 连线: [] }).节点[0])
    }
  }
  /* 旧 graph.json（图适配这次没跑，或本来就是手写的）卡名可能是空的 / 未命名 ——
     复用旧图时也要把卡名补上，否则前端标题页还是「未命名」。 */
  if (!String(图.卡名 || '').trim() || String(图.卡名).trim() === '未命名') 图.卡名 = 卡名给
  /* ============================================================
     **卡根上的 关系 声明不能被导图的空 关系 覆盖。**
     ------------------------------------------------------------
     关系阶段落的是卡根 `关系`（人物 → 好感度_<角色>），而图适配只搬
     故事图的 `关系`。作者只建了人物和选项后果、没在导图里另画关系时，
     故事图里就是 `关系: []` —— 编译出来的 graph 变量表里没有
     好感度_<角色>，前端 节点关系补丁() 找不到数值声明，选项的 +2 静默跳过。
     这里按变量名去重后补齐：图里已经声明的不动，只补卡根有、图里没有的。
     ============================================================ */
  const 卡关系 = Array.isArray(卡信息.关系) ? 卡信息.关系 : []
  if (卡关系.length) {
    if (!Array.isArray(图.关系)) 图.关系 = []
    const 已有关系 = new Set(图.关系.map(function (r) { return r && (r.变量 || ('关系_' + r.人物)) }))
    for (const r of 卡关系) {
      if (!r || typeof r !== 'object') continue
      const 名 = r.变量 || ('关系_' + r.人物)
      if (!名 || 名 === '关系_undefined' || 已有关系.has(名)) continue
      图.关系.push(r)
      已有关系.add(名)
    }
  }
  /* ============================================================
     **关系阶段表现 → 页面图.关系 的六档（同一阈值，供 HUD / 页面同步注入）**
     ------------------------------------------------------------
     卡根 关系 只有旧的一档（初识），HUD 会显示「22 · 初识」，
     而阶段注入按 关系阶段表现 的六档算成「交好」——两边阈值不一致。
     这里把 关系阶段表现.角色.<角色>.阶段 映射成六档。
     短语六档的态度只走人物 EJS，HUD 保留档名、阈值和既有旧字段。
     ============================================================ */
  const 阶段补建关系 = []
  const 阶段角色 = (卡信息.关系阶段表现 && typeof 卡信息.关系阶段表现 === 'object')
    ? 卡信息.关系阶段表现.角色 : null
  if (阶段角色 && typeof 阶段角色 === 'object') {
    if (!Array.isArray(图.关系)) 图.关系 = []
    for (const [人物, 资料] of Object.entries(阶段角色)) {
      const 阶段们 = (资料 && Array.isArray(资料.阶段)) ? 资料.阶段 : []
      if (!阶段们.length) continue
      const 变量名 = '好感度_' + 人物
      const 短语六档 = 图.模式 === 'galgame' && 阶段们.length === 数值常量.阶段.length &&
        数值常量.阶段.every(s => 阶段们.some(x => x?.名 === s.名 && String(x.行为 || '').trim() &&
          !x.称呼 && !x.台词 && !x.边界 && x.子档?.开 !== true && !x.子档?.length))
      const 档 = 数值常量.阶段.map(function (s) {
        const 表现 = 阶段们.find(function (x) { return x && String(x.名) === String(s.名) }) || {}
        return { 名: s.名, 阈值: [s.起, s.止], 门槛: null,
          ...(!短语六档 ? { 行为: 表现.行为 || '' } : {}),
          称呼: 表现.称呼 || '', 台词: 表现.台词 || '', 边界: 表现.边界 || '' }
      })
      const 条 = 图.关系.find(function (r) { return r && (r.变量 === 变量名 || (!r.变量 && r.人物 === 人物)) })
      if (条) {
        条.档 = 档
        if (!条.变量) 条.变量 = 变量名
        if (!条.人物) 条.人物 = 人物
      } else {
        const 补建 = { 人物, 变量: 变量名, 初值: 0, 说明: '关系阶段表现（六档）', 档 }
        图.关系.push(补建)
        阶段补建关系.push(补建)
      }
    }
  }
  const 时间 = 图.updated_at || '2026-01-01T00:00:00.000Z'
  const 人工覆盖 = 映射.人工覆盖 || []
  const 报告 = { 卡名: 图.卡名 || '未命名', 条目: [], 变量: [], 跳过: [], 未使用候选: [], 缺口: [], 连线分类: {}, 涉及变量: {}, 检查: [],
    图适配: { 说明: 图适配说明, 错: '', 用的哪份图: 'graph.json' } }
  /* 与门：先把同组入边找出来（编本体 / 页面连线 两边都要用同一份合成条件） */
  const 与门表 = 与门组索引(图)
  const 与门组们 = []
  for (const k of Object.keys(与门表)) if (与门组们.indexOf(与门表[k]) < 0) 与门组们.push(与门表[k])
  if (与门组们.length) 报告.与门 = 与门组们.map(function (x) { return { 组: x.组, 到: x.到, 线: x.线们, ejs: x.ejs, 说明: x.说明 } })

  const 候选表 = {}
  for (const c of (池.候选 || [])) 候选表[c.id] = c

  /* --- 变量：关系 + 里程碑 + 事件状态 + 图里额外声明的 --- */
  const 变量们 = []
  const 夹取 = []
  for (const r of (图.关系 || [])) {
    const 名 = r.变量 || ('关系_' + r.人物)
    const 低 = r.下限 || { 策略: '不锁死' }
    let 下限表达式 = null
    if (低.策略 === '固定') 下限表达式 = String(低.值)
    if (低.策略 === '里程碑解锁') 下限表达式 = '(o.flag_' + 归一化(低.里程碑) + ' === true ? ' + 低.值 + ' : ' + (低.未达成值 || 0) + ')'
    const 档下限 = Array.isArray(r.档)
      ? Math.min(0, ...r.档.map(d => (Array.isArray(d?.阈值) && Number.isFinite(Number(d.阈值[0]))) ? Number(d.阈值[0]) : 0))
      : 0
    const 关系初值 = r.初值 === undefined ? 0 : r.初值
    const 关系最小 = typeof r.最小 === 'number' ? r.最小
      : (typeof r.min === 'number' ? r.min : Math.min(0, Number.isFinite(Number(关系初值)) ? Number(关系初值) : 0, 档下限))
    const 关系最大 = typeof r.最大 === 'number' ? r.最大 : (typeof r.max === 'number' ? r.max : 100)
    变量们.push({ id: 'v-' + 归一化(名), 名: 名, 值类型: 'number', 最小: 关系最小, 最大: 关系最大, 初值: 关系初值, 说明: r.说明 || '' })
    if (下限表达式) 夹取.push({ 名: 名, 下限表达式: 下限表达式, 最大: 关系最大 })
  }
  for (const m of (图.里程碑 || [])) {
    const 归 = 归一条件({ 类型: '里程碑', 组名: m.组名, 成员: m.成员, 宽严: m.宽严 }, 图)
    for (const f of (归.成员 || [])) {
      if (!变量们.some(function (v) { return v.名 === f })) 变量们.push({ id: 'v-' + 归一化(f), 名: f, 值类型: 'boolean', 初值: false, 说明: '里程碑「' + m.组名 + '」的达成标记' })
    }
  }
  for (const n of (图.节点 || [])) 变量们.push({ id: 'v-事件_' + 归一化(n.标题) + '_状态', 名: '事件_' + n.标题 + '_状态', 值类型: 'string', 初值: '未发生', 说明: '事件状态' })
  /* 「当前节点」：页面推进节点时写它，卡侧条目也能读到它（谁都不用猜现在演到哪） */
  变量们.push(节点声明(图.起点))
  /* 作者变量：被图/支线/边/机会点/结算真正引用到的 vault 变量带进页面图。
     旧 graph 不带 变量；不能把整张变量表灌进来，只补引用到的。 */
  try {
    const 变量文件 = 读json(join(工程目录, 'vault', 'variables.json'), null)
    if (变量文件) {
      for (const r of 阶段补建关系) {
        const 作者 = Gal作者关系声明(变量文件, r.变量, r.人物)
        if (作者?.初值 != null) {
          r.初值 = 作者.初值
          变量们.find(v => v.名 === r.变量).初值 = 作者.初值
        }
      }
      const 关系 = 卡信息.关系阶段表现
      const 边界 = 关系?.亲密边界
      const 边界变量 = []
      for (const r of (图.关系 || [])) {
        const 好名 = String(r?.变量 || '').trim()
        const 后缀 = /^好感度_(.+)$/.exec(好名)?.[1] || String(r?.人物 || '').trim()
        if (后缀) 边界变量.push('好感度_' + 后缀, '心墙_' + 后缀, '关系_' + 后缀)
      }
      if (图.模式 === 'galgame') for (const 项 of Object.values(关系?.表白 || {})) {
        if (typeof 项?.角色 === 'string') 边界变量.push('好感度_' + 项.角色, '心墙_' + 项.角色)
      }
      if (图.模式 === 'galgame' && 边界?.启用 === true && 边界.主角成年 === true &&
          Array.isArray(边界.情境) && 边界.情境.length) {
        for (const [名, r] of Object.entries(关系.角色 || {})) {
          if (r?.亲密边界?.成年 === true) 边界变量.push('好感度_' + 名, '心墙_' + 名)
        }
        for (const 情境 of 边界.情境) {
          for (const 条件 of [情境?.表达条件, 情境?.压力条件, 情境?.适宜条件]) {
            边界变量.push(typeof 条件 === 'string' ? 条件 : 条件?.变量)
          }
        }
      }
      补作者变量(图, 变量文件, 变量们.map(v => v.名), 边界变量)
    }
  } catch (e) {
    报告.检查.push({ 级别: '黄', 话: '读取 vault/variables.json 失败：' + String((e && e.message) || e), 位置: '变量' })
  }
  for (const v of (图.变量 || [])) 变量们.push(v)
  const 原定义 = 有信号 ? 导图事件信号定义(信号图, 作者事件) : {}
  const 受限作者事件 = new Set(作者事件.filter(仅作者设定).map(条 => 条.id))
  const 受限节点 = new Set(Object.entries(原定义).filter(([,定义]) => 受限作者事件.has(定义.条目ID)).map(([id]) => id))
  const 信号定义 = Object.fromEntries(Object.entries(原定义).filter(([id]) => !受限节点.has(id)))
  const 关系配置 = 卡信息.关系阶段表现
  const 表白候选 = { ...信号定义 }
  if (图.模式 === 'galgame') for (const [id, 项] of Object.entries(关系配置?.表白 || {})) {
    if (!受限节点.has(id) || !Object.hasOwn(信号定义, 项?.私线)) continue
    // 经过明确登记的邀约只使用公示运行事实，标题和正文均从不读取作者原稿。
    表白候选[id] = { 受管邀请: true, 起因: '当前角色和场合已具备由本人表达关系意愿的资格。',
      经过: '让当前角色亲自说明关系意愿，并留出空间等玩家答复。' }
  }
  const 表白 = 图.模式 === 'galgame' ? 编译表白(关系配置, 信号图, 表白候选) : null
  for (const [id, 项] of Object.entries(表白?.项 || {})) {
    if (!受限节点.has(id)) continue
    信号定义[id] = 表白候选[id]
    项.邀约原句 = ''
    项.接受演法 = ''
  }
  for (const n of (信号图.节点 || [])) {
    if (!Object.hasOwn(信号定义, n.id) || !事件正文规范.包含手写门槛(n.门槛)) continue
    报告.检查.push({ 级别: '红', 位置: '事件「' + (n.标题 || n.id) + '」', 话: 事件正文规范.受管门槛提示 })
  }
  const 开场配置 = 读json(join(工程目录, 'vault', 'openings.json'), null)
  if (Array.isArray(开场配置?.items)) {
    图.事件开场 = Object.fromEntries(开场配置.items
      .filter(x => typeof x?.id === 'string' && x.id && Object.hasOwn(信号定义, x.开场事件))
      .map(x => [x.id, x.开场事件]))
  }
  const 卡型素材范围 = 媒体清单?.素材范围(图.模式 === 'galgame' ? 'galgame' : 'normal', 卡信息.战斗模组)
  const 目标受控 = 目标CG发布身份(图.节点, 媒体清单, 原始媒体, 卡型素材范围)
  const 目标短号 = Object.values(目标受控).map(x => x.码).filter(Boolean)
  const 词典 = (媒体清单?.卡内词典(原始媒体, 卡型素材范围) || []).filter(x => !目标短号.includes(x.代号))
  const 原节点表 = new Map((故事图?.节点 || []).filter(Boolean).map(n => [n.id, n]))
  const 素材图 = { 节点: (信号图.节点?.length ? 信号图.节点 : 图.节点 || []).map(n => ({ ...n, 演出: 原节点表.get(n.id)?.演出 || n.演出 })) }
  const 素材分配 = 媒体清单?.词典分配(词典, 素材图) || {}
  const 事件CG门控 = 媒体清单?.事件CG门控(素材分配, 信号定义, 目标短号) || []
  const 本卡地点 = 自动背景本卡地点(卡信息, 图, 原始媒体)
  const 素材范围正文 = 图.模式 === 'galgame' ? 媒体清单?.演出范围正文(词典, 素材分配, 信号定义, false, '地点CG', 本卡地点) || '' : ''
  const 本场人物正文 = 图.模式 === 'galgame' && 词典.length
    ? 媒体清单?.演出范围正文(词典, 素材分配, 信号定义, false, '人物') || '' : ''
  const 有关系演法 = Object.values(关系配置?.角色 || {}).some(角色 => Array.isArray(角色?.阶段) && 角色.阶段.length > 0)
  const 须本场目标 = 图.模式 === 'galgame' && 有Gal本场目标(图)
  if (图.模式 === 'galgame' && (素材范围正文 || 本场人物正文 || 表白 || 有关系演法 || 须本场目标) &&
      !变量们.some(v => v.名 === '_演出素材现场')) {
    变量们.push({ id: 'v-studio-stage-media', 名: '_演出素材现场', 值类型: 'string', 初值: '',
      说明: '玩家页面管理的演出现场，只供卡内演出词典筛选。', read_mode: 'on_demand' })
  }
  const 亲近 = 图.模式 === 'galgame' ? 编译亲近边界(卡信息.关系阶段表现, { ...信号图, 事件开场: 图.事件开场 }, 信号定义, 变量们) : null
  const 亲近节点 = new Set(亲近?.规则.声明节点 || [])
  const 页面事件定义 = Object.fromEntries(Object.entries(信号定义).filter(([id]) =>
    !亲近节点.has(id) || Object.hasOwn(亲近.规则.事件, id)))
  if (须本场目标) for (const 声明 of Gal本场目标现场变量) {
    if (!变量们.some(v => v.名 === 声明.名)) 变量们.push({ ...声明, 值类型: 声明.类型 })
  }
  const 信号提示 = 事件信号提示正文(页面事件定义)
  const 信号词条 = new Set(Object.values(信号定义).map(定义 => 定义.条目ID).filter(Boolean))
  const 信号标题 = new Set((图.节点 || []).filter(n => 信号定义[n.id]).map(n => n.标题))
  const 受管事件词条 = c => 信号词条.has(c.id) || (c.板块 === 'event' && 信号标题.has(c.标题))
  const 事件分组 = []
  if (信号提示 && !变量们.some(v => v.名 === '_事件信号运行')) {
    变量们.push({ id: 'v-事件信号运行', 名: '_事件信号运行', 值类型: 'string', 初值: '', 说明: '本分支事件运行账本，仅由玩家前端写入' })
  }
  if (信号提示 && Object.keys(图.事件开场 || {}).length && !变量们.some(v => v.名 === '_事件开场ID')) {
    变量们.push({ id: 'v-story-event-opening-id', 名: '_事件开场ID', 值类型: 'string', 初值: '', 说明: '玩家所选开场的稳定 ID，仅由玩家前端写入' })
  }
  /* 支线运行账本（2026-11-26 T36）：引擎把节点状态/回执/冷却写进 `_支线运行`。
     它必须在变量表里声明，否则宿主 `variables.merge` 对未声明键静默不生效，
     重载/读档后会把「进行中 / 已结束」丢掉，表现为支线可重复进入或永久收束丢失。
     只在图里真的有支线节点时补，普通卡不多个内部变量。 */
  if ((图.节点 || []).some(function (n) { return n && n.支线 && typeof n.支线 === 'object' }) &&
      !变量们.some(function (v) { return v.名 === '_支线运行' })) {
    变量们.push({ id: 'v-支线运行', 名: '_支线运行', 值类型: 'string', 初值: '', 说明: '内部支线运行账本（JSON）：记录节点状态 / 回执 / 冷却；由页面维护，请勿手改' })
  }
  /* 程序侧章节标识：只有作者显式写了「每章限次」或「到第 N 章」才补 章节号（默认 1）。
     页面换节点时用它判断进新章；进入新章才恢复每章计数。普通卡不会多这个变量。 */
  const 需章节号 = ((图.节点 || []).some(function (n) {
    const 重 = 读重复(n)
    return (重.可 && 重.模式 === '限定' && 重.范围 === '每章') || (重.停止 && 重.停止.类型 === '第N章')
  }))
  if (需章节号 && !变量们.some(function (v) { return v.名 === '章节号' })) {
    变量们.push({ id: 'v-章节号', 名: '章节号', 值类型: 'number', 最小: 0, 最大: 999, 初值: 1, 说明: '当前故事章节（每章限次进入新章时恢复；整局限次不恢复）' })
  }
  /* --- 重复性闸（P7-A）：可重复的事件要一个计数变量 —— 缺就补（补了在报告里点名） --- */
  const 重复早 = 查重复性(图, null, 变量们)
  for (const v of 重复早.补变量) if (!变量们.some(function (x) { return x.名 === v.名 })) 变量们.push(v)

  /* --- 全局层（常驻条目） --- */
  const 档位映射 = { '每轮都在': 'always', '提到才出现': 'keyword', '很少用到': 'ondemand' }
  let 序 = 1
  const 条目们 = []
  const 注入范围 = relationStageScopeOf(卡信息)
  const 舞台们 = 图.模式 === 'galgame' ? relationStageNodes(图, 注入范围) : []
  const 开场标签 = 图.模式 === 'galgame' ? 导出开场标签(卡信息.关系阶段表现, 舞台们.map(n => ({
    人物: n.physical, 远程对话: 注入范围.启用 ? n.remote : []
  }))) : null
  if (开场标签?.可选.length) {
    if (!变量们.some(v => v.名 === '主角_标签')) {
      变量们.push({ id: 'v-主角标签', 名: '主角_标签', 值类型: 'string', 初值: 开场标签.默认.join('、'), 说明: '玩家在开场选择的日常关系标签' })
    }
    条目们.push(条目({ id: 'gal_player_daily_traits', 标题: '玩家性格标签', 档位: 'ejs', 序: 序++, 时间,
      正文: '<% var 标签 = getvar("主角_标签"); if (typeof 标签 === "string" && 标签) { %>玩家选择的性格标签：<%= 标签 %>。保留玩家此刻的选择与行动。<% } %>' }))
  }
  if (信号提示) {
    const 演出关系 = (图.关系 || []).some(r => /^好感度_/.test(r?.变量 || ''))
      ? '\n关系演出只用当前参与人的文字阶段和本轮已放行的事实。由程序结算关系；不要查读关系结算变量、阈值、增减量，也不要把这些数字写进对白、旁白或选项。' : ''
    const 性格说明 = 开场标签?.可选.length ? '\n需要参考玩家已选性格时，读取「玩家性格标签」。' : ''
    if (图.模式 !== 'galgame') 条目们.push(条目({ id: 'gal_event_signal_read', 标题: '事件规程', 正文: '每轮先读取「事件信号」工具条目。它仅提供本轮可判断的起因或已放行的经过。' + 演出关系 + 性格说明,
      档位: 'always', 序: 序++, 时间: 时间 }))
    条目们.push(条目({ id: 'gal_event_signal_protocol', 标题: '事件信号', 正文: 信号提示, 提示: '当前事件的起因、获准动作或完成判据。',
      档位: 'ejs', 序: 序++, 时间: 时间 }))
    const 档案组 = new Map([['g-event', ['事件', '']]])
    for (const 原 of 作者事件) {
      if (!信号词条.has(原.id) || 条目们.some(e => e.id === 原.id)) continue
      const 名 = 原.sub === 'main' ? '主线' : 原.sub === 'side' ? '支线' : ''
      const 分组 = 名 ? 'g-event-' + 原.sub : 'g-event'
      if (名) 档案组.set(分组, [名, 'g-event'])
      条目们.push(事件正文档案(条目({ id: 原.id, 标题: 原.title, 正文: 原.body, 序: 序++, 时间 }), 分组))
    }
    for (const [id, [name, parent_id]] of 档案组) {
      const order = 事件分组.length + 1
      事件分组.push({ id, name, parent_id, order, tree_view_order: order, created_at: 时间, updated_at: 时间 })
    }
    const 线索们 = []
    for (const [id, e] of Object.entries(信号定义)) {
      if (!e.召回关键词?.length || 亲近节点.has(id)) continue
      const 号 = 信号图.事件信号编号表[id]
      const 条 = 作者事件.find(x => x.id === e.条目ID)
      线索们.push({ ...条目({ id: 'studio-event-keyword-' + 号, 标题: '剧情关键词线索',
        正文: 事件关键词线索正文, 关键词: e.召回关键词, 条件: 条?.线索条件, 档位: 'keyword', 序, 时间 }),
        keyword_recursion_depth: 条?.线索递归 ?? 0 })
    }
    for (const 线索 of 合并事件关键词线索(线索们)) {
      const 位 = 序++
      条目们.push({ ...线索, title: '剧情关键词线索 ' + 位, order: 位, view_order: 位, tree_view_order: 位 })
    }
  }
  const 用过的候选 = {}
  for (const g of (图.全局层 || [])) {
    const c = 候选表[g.候选]
    if (!c) { 报告.缺口.push('全局层引用了不存在的候选：' + g.候选); continue }
    if (受管事件词条(c)) continue
    用过的候选[g.候选] = true
    const id = 'gal_global_' + c.id
    /* code 候选默认当 EJS；但「呈现: 文本」的规则类条目要走 always（ElecKoi 里 EJS 只允许 agent_tool 档） */
    const 是EJS = c.小模块 === 'code' && (c.字段 || {}).呈现 !== '文本'
    const 提示 = 是EJS ? ('每轮或需要时读它：' + (c.字段 && c.字段.作用 ? c.字段.作用 : c.标题)) : ''
    var 正文文 = 正文(规格, c)
    if (c.字段 && c.字段.自动附素材名) 正文文 = 正文文 + '\n\n' + 素材名清单(图)
    条目们.push(条目({ id: id, 标题: c.标题, 正文: 正文文, 档位: 是EJS ? 'ejs' : (档位映射[c.建议档位] || 'always'), 内容模式: 是EJS ? 'ejs' : 'plain_text', 提示: 提示, 关键词: c.关键词 || [], 序: 序++, 时间: 时间 }))
    报告.条目.push({ id: id, 来自: '全局层', 候选: c.id })
  }

  /* ============================================================
     **远程对话（T36）：作者在 关系阶段表现.注入范围 里按节点明示的远端角色。**
     ------------------------------------------------------------
     只给「范围已启用 + 该节点确有纯远程角色」的 Gal 页面节点附一份可读名单。
     名单直接来自作者数据，不写死任何角色或节点；现场名单仍只认 n.人物，
     远程不并入 人物（不抢立绘、不算亲自见面），也不改时间锚 / 场景。
     现场与远程重叠是作者的显式配置：保留 n.人物 原定义，名单里只留纯远程者。
     普通卡 / 未启用 / 空名单 / 全是现场角色的节点：一个字段都不加，旧产物不变。
     ============================================================ */
  const 远程对话表 = Object.create(null)
  if (注入范围.启用) {
    for (const 舞台 of 舞台们) {
      const 纯远程 = 舞台.remote.filter(function (名) { return 舞台.physical.indexOf(名) < 0 })
      if (纯远程.length) 远程对话表[舞台.id] = 纯远程
    }
  }

  /* --- 自动纠偏可重入节点自门槛里的孤儿计数别名（如手写 次数_S_xx 而实际递增 次数_<事件键>，连带下游来信/后置门槛一并对齐） --- */
  const 实际次数集 = new Set(Object.values(重复早.表 || {}).map(r => r && r.次数变量).filter(Boolean))
  const 孤儿次数重映射 = new Map()
  if (实际次数集.size > 0) {
    const 收集孤儿次数 = (c, 集) => {
      if (!c || typeof c !== 'object') return
      if (Array.isArray(c)) { c.forEach(x => 收集孤儿次数(x, 集)); return }
      const v = typeof c.变量 === 'string' ? c.变量.trim() : ''
      if (v.startsWith('次数_') && !实际次数集.has(v)) 集.add(v)
      for (const sub of Object.values(c)) if (sub && typeof sub === 'object') 收集孤儿次数(sub, 集)
    }
    const 冲突孤儿 = new Set()
    for (const n of (图.节点 || [])) {
      const 实名 = (重复早.表[n.id] || {}).次数变量
      if (!实名 || !n?.门槛) continue
      const 本点孤儿 = new Set()
      收集孤儿次数(n.门槛, 本点孤儿)
      if (本点孤儿.size === 1) {
        const 旧名 = [...本点孤儿][0]
        if (孤儿次数重映射.has(旧名) && 孤儿次数重映射.get(旧名) !== 实名) {
          冲突孤儿.add(旧名)
          孤儿次数重映射.delete(旧名)
        } else if (!冲突孤儿.has(旧名)) {
          孤儿次数重映射.set(旧名, 实名)
        }
      }
    }
  }
  function 对齐门槛孤儿次数(原门槛, 节点标, 节点id) {
    if (!孤儿次数重映射.size || !原门槛 || typeof 原门槛 !== 'object') return 原门槛
    let 命中记录 = []
    const 递归改 = (c) => {
      if (!c || typeof c !== 'object') return c
      if (Array.isArray(c)) return c.map(递归改)
      const 拷 = {}
      for (const [k, val] of Object.entries(c)) {
        if (k === '变量' && typeof val === 'string' && 孤儿次数重映射.has(val.trim())) {
          const 旧 = val.trim(), 新 = 孤儿次数重映射.get(旧)
          拷[k] = 新
          命中记录.push(旧 + ' → ' + 新)
        } else if (val && typeof val === 'object') {
          拷[k] = 递归改(val)
        } else {
          拷[k] = val
        }
      }
      return 拷
    }
    const 新门槛 = 递归改(原门槛)
    if (!命中记录.length) return 原门槛
    报告.检查.push({
      级别: '黄',
      话: '节点「' + 节点标 + '」门槛引用了未绑定递增的孤儿计数名，编译已自动对齐为实际递增变量：' + Array.from(new Set(命中记录)).join('、'),
      位置: 节点id || ''
    })
    return 新门槛
  }

  /* --- 每个节点：外皮 + 本体 --- */
  const 页面节点 = []
  for (const n of (图.节点 || [])) {
    const 外皮id = 'gal_out_' + n.id
    const 本体id = 'gal_core_' + n.id
    const 边界事件 = 亲近节点.has(n.id)
    if (边界事件 && !Object.hasOwn(亲近.规则.事件, n.id)) continue
    const 节点id = String(n.id == null ? '' : n.id).trim()
    const 本节点远程 = 远程对话表[节点id] || null
    const 仅作者 = 受限节点.has(n.id)
    const 运行标题 = 仅作者 ? (信号定义[n.id]?.受管邀请 ? '关系邀约 · ' + 表白.项[n.id].名 : '剧情节点 ' + 信号图.事件信号编号表[n.id]) : n.标题
    const 摘要 = n.要点 ? String(n.要点).split(/[。；\n]/)[0].slice(0, 60) : n.标题
    const 关键词 = [n.标题]
    /* 挂到节点上的候选：既进关键词，也自己成为一条条目（提到才出现） */
    for (const 词 of (仅作者 ? [] : n.关联词条 || [])) {
      if (受限作者事件.has(词)) continue
      const c = 候选表[词]
      if (!c) { 报告.缺口.push('节点 ' + n.id + ' 引用了不存在的候选：' + 词); continue }
      关键词.push(c.标题)
      if (!边界事件 && !用过的候选[词] && !受管事件词条(c) && !(信号定义[n.id] && c.板块 === 'event')) {
        用过的候选[词] = true
        const cid = 'gal_cand_' + c.id
        条目们.push(条目({ id: cid, 标题: c.标题, 正文: 正文(规格, c), 档位: 档位映射[c.建议档位] || 'keyword', 关键词: [c.标题], 序: 序++, 时间: 时间 }))
        报告.条目.push({ id: cid, 来自: '节点挂载', 候选: c.id, 节点: n.id })
      }
    }
    if (!边界事件 && !仅作者) 条目们.push(条目({ id: 外皮id, 标题: n.标题,
      正文: 信号定义[n.id] ? '事件线索：' + n.标题 + '。按事件信号规程判断起因。' : 摘要 + '\n\n（细节读：' + n.标题 + '·事件本体）',
      档位: 'keyword', 关键词: 关键词, 序: 序++, 时间: 时间 }))
    报告.检查.push(...目标核(n))
    if (!仅作者 && !信号定义[n.id]) {
      const b = 编本体(n, 图, 规格, 与门表)
      条目们.push(条目({ id: 本体id, 标题: n.标题 + '·事件本体', 正文: b.正文, 档位: 'ejs', 内容模式: 'ejs', 提示: b.提示, 序: 序++, 时间: 时间 }))
      报告.条目.push({ id: 本体id, 来自: '节点本体', 节点: n.id })
    }
    if (!仅作者) 报告.条目.push({ id: 外皮id, 来自: '节点外皮', 节点: n.id })
    if (n.旧档补初值 && (n.类型 !== '事件' || n.设定库独立事件 !== true ||
         !读重复(n).可 || !重复早.表[n.id]?.次数变量 || !n.门槛?.类型 || n.门槛.类型 === '无' ||
         n.id === 图.起点 || (图.连线 || []).some(线 => 线.从 === n.id || 线.到 === n.id))) {
       throw new Error('旧档补初值只能用于有门槛且无剧情连线的独立可重复事件：' + n.标题)
     }
    页面节点.push({
      id: n.id, 标题: 运行标题, 类型: n.类型 || '主干', 属性: n.属性 || [], 规模: n.规模 || 规格.事件规模默认 || '标准',
        ...(n.设定库独立事件 === true ? { 设定库独立事件: true } : {}),
        ...(n.旧档补初值 ? { 旧档补初值: n.旧档补初值 } : {}),
        ...(n.事件现场 ? { 事件现场: n.事件现场 } : {}),
        场景: n.场景 || null, 人物: n.人物 || [],
        /* 纯远程名单只标给玩家页；不并进 人物，也不改场景/时间。 */
        ...(本节点远程 ? { 远程对话: 本节点远程 } : {}),
        音乐: n.音乐 || {}, cg: n.cg || null,
        /* 变量触发演出：作者规则原样进页面图；页面只认数组，缺省用空数组。 */
        变量触发: Array.isArray(n.变量触发) ? n.变量触发 : [],
        /* 语义开放目标：作者声明的真实字段（含前置/奖励）原样进页面图；
           旧卡没有这个键就不注入，避免凭空多出一个空数组。 */
        ...(n.目标 !== undefined ? { 目标: n.目标 } : {}),
        /* 事件视频（2026-11-23）：程序按节点 id 播；保留旧舞台视频三键。 */
       视频演出: n.视频演出 || null, 视频: n.视频 || '',
       视频铺满: n.视频铺满 !== false, 视频声音: n.视频声音 === true,
       时间锚: n.时间锚 || null, 关系影响: n.关系影响 || [], 门槛: 对齐门槛孤儿次数(n.门槛 || { 类型: '无' }, n.标题 || n.id, n.id),
      状态变量: '事件_' + n.标题 + '_状态',
      /* 重复性三态（P7-A）：页面/HUD 拿这份结构化数据，别自己去解析正文那一行 */
      重复: 读重复(n),
      重复闸: (重复早.表[n.id] || {}).门槛 || null,
      每章次数: (重复早.表[n.id] || {}).每章次数 === undefined ? null : 重复早.表[n.id].每章次数,
      /* 章节推进（每章限次的运行时契约）：只有作者在导图里显式写的章节才进页面；
         次数变量由编译同一份重复闸算出，页面换节点时用它恢复每章额度。 */
       章节: (n.时间锚 && n.时间锚.章节显式) ? Number(n.时间锚.章节[0]) : null,
       次数变量: (重复早.表[n.id] || {}).次数变量 || null,
       /* 支线运行字段：支线定义 / 置位 / 机会点 / 结算 / 可错过 —— 原样进页面图 */
       ...页面支线节点字段(n),
     })
  }

  /* --- 连线：条件两边同源 --- */
  const 页面连线 = []
  const 分类统计 = {}
  const 涉及变量 = {}
  for (const l of (图.连线 || [])) {
    if ((亲近节点.has(l.从) && !Object.hasOwn(亲近.规则.事件, l.从)) ||
        (亲近节点.has(l.到) && (!Object.hasOwn(亲近.规则.事件, l.到) || !事件前置线(l)))) continue
    const c = 编条件(归一条件(l.条件, 图))
    /* 与门：同组的每条入边都挂**合并后**的条件（两条都要满足），页面按下发的那份求值。
       合并条件里的 ejs/结构化条件来自组内全部成员；涉及变量仍只算自己那条
       （就绪检查按条报「引用了没登记的变量」，别把搭档的变量记到别人头上）。 */
    const 合 = 与门表[l.id] || null
    const 判断类型 = 合 ? '组合' : c.判断类型
    分类统计[判断类型] = (分类统计[判断类型] || 0) + 1
    for (const n of c.读到的名字) 涉及变量[n] = (涉及变量[n] || 0) + 1
    const 页线 = {
      id: l.id || ('l_' + l.从 + '__' + l.到), 从: l.从, 到: l.到, 选项: l.选项,
      ...(事件前置线(l) ? { 前件线: true, 门: l.门, 与门组: l.与门组 } : {}),
      判断类型: 判断类型, 涉及变量: c.读到的名字,
      条件说明: 合 ? (合.说明 || c.说明) : c.说明,
      ejs: 合 ? (合.ejs || c.ejs) : c.ejs,
       条件: 合 ? (合.页面 || c.页面) : c.页面,
       不满足: l.不满足 || '隐藏', 错过型: !!l.错过型,
       ...(l.完成自动跟进 === true && !l.ejs手写 && !l.闪回 && !l.穿越 ?
         { 完成自动跟进: true, 延迟回复数: l.延迟回复数 } : {}),
       /* 选择结果：结果 / 布尔赋值 —— Gal 运行时在同一个存档事务里执行 */
       ...页面支线连线字段(l),
     }
    if (合) 页线.与门组 = 合.组
    页面连线.push(页线)
  }
  报告.连线分类 = 分类统计
  报告.涉及变量 = 涉及变量

  /* --- 人工覆盖：映射.json 里标了的条目，用作者那一份，编译不许改回去 --- */
  for (const id of 人工覆盖) {
    const 条 = 条目们.filter(function (x) { return x.id === id })[0]
    const 作者那份 = (映射.覆盖正文 || {})[id]
    if (条 && typeof 作者那份 === 'string') { 条.content = 作者那份; 报告.跳过.push(id + '（用作者那份）') }
    else 报告.跳过.push(id + '（作者改过，本次保持生成值）')
  }

  /* ============================================================
     重复性闸（P7-A）：逐条列出来 + 作者手写那一行对不对得上导图
     ------------------------------------------------------------
     · 逐条表（报告.重复闸）就是 server.mjs 的 查事件重复闸() 用的那份数据
     · 作者手写的那一行**绝不覆盖**：只报「按导图改齐」（黄）
     · 两行以上 = 红（两个闸打架，AI 不知道该听哪条）
     ============================================================ */
  const 重复晚 = 查重复性(图, 条目们, 变量们, { 已补: 重复早.补变量.map(function (v) { return v.名 }) })
  报告.重复闸 = 重复晚.逐条
  报告.检查 = 报告.检查 || []
  报告.检查.push(...重复晚.检查)
  报告.重复性手写 = []
  for (const e of 条目们) {
    const 标 = String(e.title || '')
    if (!/·事件本体$/.test(标)) continue
    const 节 = (图.节点 || []).filter(function (n) { return String(n.标题) + '·事件本体' === 标 })[0]
    if (!节) continue
    const 应 = (重复晚.表[节.id] || {}).重复性行
    const 行们 = String(e.content || '').split('\n').filter(function (l) { return /^重复性\s*[:：]/.test(String(l).trim()) })
    if (行们.length > 1) {
      报告.检查.push({ 级别: '红', 话: '节点「' + 节.标题 + '」的正文里有 ' + 行们.length + ' 行「重复性：」—— 两个闸打架，AI 会不知道该听哪一条；只留一行', 位置: 节.id })
    } else if (应 && 行们.length === 1 && !重复对得上(行们[0], 应)) {
      报告.重复性手写.push({ 节点: 节.id, 标题: 节.标题, 写的: String(行们[0]).trim(), 导图: 应 })
      报告.检查.push({ 级别: '黄', 话: '节点「' + 节.标题 + '」正文里手写的「' + String(行们[0]).trim() + '」和导图不一致（导图现在是：' + 应 + '）—— 按导图改齐；编译不覆盖你写的那一行', 位置: 节.id })
    }
  }

  /* --- 缺省补默认（第0批-3）---
     人工覆盖优先：映射.json 标了人工覆盖、又给了作者正文的条目，一个字都不动。
     必须排在 --- 卡 --- 之前：卡是在下面那一段把 库 = { versions: [ entries ] }
     序列化进 setting_library 的，补晚了就进不了卡。 */
  const 作者那份的 = {}
  for (const id of 人工覆盖) if (typeof (映射.覆盖正文 || {})[id] === 'string') 作者那份的[id] = true
  /* **四件套黄标要在补默认之前判。**
     补进去的「每章次数」会让 查特殊事件四件套 的判定词（/旗_|值|心墙扣|每章/）命中，
     补完再判，正好把「一件都没写」的条目放过 —— 那是拿自己的补丁把自己的护栏堵上。 */
  const 四件套检查 = 查特殊事件四件套(条目们, 图)
  报告.每章次数补默认 = 补每章次数默认(条目们, 图, 作者那份的)

  /* --- 开场白 --- */
  const 开 = 图.开场白 && 候选表[图.开场白.候选]
  const 开场文本 = 开 ? 正文(规格, 开) : (图.开场白 && 图.开场白.文本) || ''
  if (图.开场白) 用过的候选[图.开场白.候选] = true

  /* --- 未使用候选（枚举清单，不静默丢） --- */
  for (const c of (池.候选 || [])) {
    if (c.勾选 === '不要') continue
    if (!用过的候选[c.id]) 报告.未使用候选.push(c.id)
  }

  /* ============================================================
     自动背景提示协议：编译期写进随卡导出的词条。
     ------------------------------------------------------------
     · 已启用自动背景的 AI Galgame 卡：优先并入同一条「输出格式规定」
       （它本来就是 always，每轮随卡注入），避免再占一条必读条目；
       没有那条时才补一条 always。
     · 普通卡 / 未启用 / 没有配置：这里一个字都不加，旧协议原样。
     · 正文由 自动背景配置.提示协议节() 生成；地点只取本卡已登记
       且允许自动切换的名称/别名，不把预设目录带进模型上下文。
     ============================================================ */
  const 自动背景提示 = 自动背景提示节(卡信息, 图, { 媒体api: 媒体清单, 媒体清单: 原始媒体, 卡型: 'galgame', 按需地点: 本卡地点.length > 0 })
  if (自动背景提示) {
    const 提示标记 = '### 自动背景·已发生'
    const 格式条 = 条目们.filter(function (e) { return e && e.title === '输出格式规定' && String(e.id || '').indexOf('gal_global_') === 0 && e.trigger_mode === 'always' && e.content_mode !== 'ejs' })[0]
    if (格式条) {
      if (String(格式条.content || '').indexOf(提示标记) < 0) {
        const 旧文 = String(格式条.content || '').replace(/\s+$/, '')
        格式条.content = 旧文 ? (旧文 + '\n\n' + 自动背景提示) : 自动背景提示
      }
      报告.自动背景提示 = { 注入: '输出格式规定', 标记: 提示标记 }
    } else {
      条目们.push(条目({
        id: 'gal_auto_bg_protocol', 标题: '自动背景·已发生', 正文: 自动背景提示,
        档位: 'always', 内容模式: 'plain_text', 关键词: [], 序: 序++, 时间: 时间,
        提示: '每轮只在本屏人物真的抵达、时段或天气真的改变时，按本卡登记用【界面】已发生报告'
      }))
      报告.自动背景提示 = { 注入: '自动背景·已发生', 标记: 提示标记 }
    }
  }

  const 战斗判据 = globalThis.战斗模组判据
  const 模组 = 卡信息.战斗模组
  const 战斗模式 = 模组?.启用 === false ? '' : (战斗判据.世界战斗模式(模组) ?? 模组?.模式)
  const 候选 = 战斗判据.剧情候选规格(战斗模式, 图.模式,
    (故事图 || 图)?.普通剧情桥?.启用 === true)
  const 候选正文 = 候选.提示 + (图.模式 === 'galgame' && 信号提示 ? '\n' + Gal事件阅读提示('事件信号') : '')
  if (图.模式 === 'galgame') {
    const 候选人物 = []
    for (const 项 of 原始媒体?.条目 || []) {
      if (项?.类别 === '立绘' && String(项.角色 || '').trim()) 候选人物.push(String(项.角色).trim())
    }
    for (const 项 of 词典 || []) {
      if (项?.类别 === '立绘' && String(项.角色 || '').trim()) 候选人物.push(String(项.角色).trim())
    }
    for (const 节点 of 图?.节点 || []) {
      for (const 人 of 节点?.人物 || []) if (String(人 || '').trim()) 候选人物.push(String(人).trim())
    }
    const 含沈澄 = 候选人物.includes('沈澄') || 条目们.some(t => String(t?.title || '').trim() === '沈澄')
    const 示例角 = 候选人物[0] || ''
    for (const 词条 of 条目们) {
      if (词条?.title === '输出格式规定' && 词条.content_mode === 'plain_text') 词条.content = 整理Gal输出格式(词条.content, 示例角, 含沈澄)
    }
  }
  if ((图.模式 === 'galgame' || 卡信息.每轮剧情候选 === true) &&
      !条目们.some(e => e?.enabled !== false && e.trigger_mode === 'always' && e.content_mode === 'plain_text' &&
        typeof e.content === 'string' && e.content.includes(候选正文))) {
    const 格式条 = 条目们.find(e => e?.title === '输出格式规定' && e.enabled !== false &&
      e.trigger_mode === 'always' && e.content_mode === 'plain_text')
    const 正文 = '### 本轮行动候选\n' + 候选正文
    if (格式条) {
      if (!格式条.content.includes('### 本轮行动候选')) 格式条.content += '\n\n' + 正文
    } else {
      const 占ID = new Set(条目们.map(e => e.id))
      const 基础ID = 'studio-turn-action-choices'
      let id = 基础ID
      for (let n = 2; 占ID.has(id); n++) id = 基础ID + '-' + n
      条目们.push(条目({ id, 标题: '本轮行动候选', 正文, 档位: 'always', 序: 序++, 时间: 时间 }))
    }
  }

  if (本场人物正文 || 素材范围正文 || Object.keys(信号定义).some(id => 素材分配[id]?.CG)) {
    const 现有标题 = new Set(条目们.map(e => e.title))
    const 避重名 = 基名 => {
      let 标题 = 基名
      for (let n = 2; 现有标题.has(标题); n++) 标题 = 基名 + '·' + n
      return 标题
    }
    const 词典名 = 素材范围正文 ? 避重名('本轮地点与事件素材') : ''
    条目们.push(条目({ id: 'gal_media_format', 标题: 避重名('演出素材格式'),
      正文: 媒体清单.演出格式节(词典名, 本卡地点, {
        自动背景: !!卡信息.自动背景?.启用, 立绘: 词典.some(x => x.类别 === '立绘'),
        CG: Object.values(素材分配).some(x => !!x.CG)
      }), 档位: 'always', 序: 序++, 时间: 时间 }))
    if (本场人物正文) 条目们.push(条目({ id: 'gal_media_cast', 标题: 避重名('本场人物'),
      正文: 本场人物正文, 档位: 'ejs', 提示: '需要确认实际在场名单、本人表情或登记服装时读取。', 序: 序++, 时间: 时间 }))
    if (素材范围正文) 条目们.push(条目({ id: 'gal_media_dictionary', 标题: 词典名,
      正文: 素材范围正文, 档位: 'ejs', 提示: '确认本场中文地点、准备换景或本轮事件 CG 时读取。', 序: 序++, 时间: 时间 }))
  }

  /* --- 卡 --- */
  if (图.模式 === 'galgame') 写入Gal公共格式(条目们, 正文 => {
    const 已占 = new Set(条目们.map(项 => 项.id))
    let id = 'studio-gal-public-format'
    for (let i = 2; 已占.has(id); i++) id = 'studio-gal-public-format-' + i
    return 条目({ id, 标题: '输出格式规定', 正文, 档位: 'always', 序: 序++, 时间: 时间 })
  }, 媒体清单?.有Gal换装素材?.(原始媒体, 卡型素材范围, 路 => existsSync(join(工程目录, 路))),
  (图.关系 || []).some(r => /^好感度_/.test(r?.变量 || '')))
  if (须本场目标) 条目们.push(条目({ ...Gal本场目标条目(条目们), 档位: 'always', 序: 序++, 时间: 时间 }))
  const 初态 = {}
  for (const v of 变量们) 初态[v.名] = v.初值
  const 库 = {
    format: 'eleckoi.setting-library-snapshot', version: 1, active_version_id: 'v1',
    versions: [{ id: 'v1', name: '默认版本', entries: 库条目(条目们, 开场文本, 时间, 开场配置, 初态), groups: 事件分组, prompt_positions: [], list_all_expanded: true, expanded_group_ids: [], created_at: 时间, updated_at: 时间 }],
  }
  /* ============================================================
     **read_mode：默认按需（on_demand），只有「每轮真的要用」的才 required。**
     ------------------------------------------------------------
     原来这里写死 'required' —— 与《词条内部清单》§五「默认 on_demand」不一致，
     而且不管用不用得上，每轮都把变量全塞进上下文（白花的预算）。
     白名单三条（任一命中 → required，其余一律 on_demand）：
       ① 变量自己带了 read_mode / readMode（作者在变量页/图里显式指定）
       ② 变量名出现在「状态栏」类条目的正文里（每轮要读它才画得出状态）
       ③ 变量名写在 图.必读变量 里（作者手写的小名单）
     上限 3 条由下面的就绪检查盯着 —— 那是上下文预算，不是随便能加的。
     ============================================================ */
  const 状态栏文本 = 条目们.filter(function (e) { return /状态/.test(String(e.标题 || '')) })
    .map(function (e) { return String(e.正文 || '') }).join('\n')
  const 手写必读 = (图 && Array.isArray(图.必读变量)) ? 图.必读变量.map(String) : []
  const 变量该必读 = function (v) {
    if (v.read_mode) return v.read_mode === 'required'
    if (v.readMode) return v.readMode === 'required'
    const 名 = String(v.名 || '')
    if (!名) return false
    if (手写必读.indexOf(名) >= 0) return true
    return !!(状态栏文本 && 状态栏文本.indexOf(名) >= 0)
  }
  const 变量表 = 变量们.map(function (v, i) {
    const t = { id: v.id, title: v.名, object_id: '', enabled: true, type: v.值类型, default_value: String(v.初值), description: v.说明 || '', update_rule: '', read_mode: 变量该必读(v) ? 'required' : 'on_demand', order: i + 1, tree_view_order: i + 1 }
    if (v.名 === '_事件信号运行' || v.名 === '_事件开场ID') t.update_rule = '程序维护。模型不得改动，只能提交事件信号。'
    if (v.值类型 === 'array') { if (!Array.isArray(v.初值)) throw new Error('列表初值必须是数组：' + v.名); t.default_value = JSON.stringify(v.初值, function (k, x) { if (typeof x === 'undefined' || typeof x === 'function' || typeof x === 'symbol' || typeof x === 'bigint' || (typeof x === 'number' && !Number.isFinite(x))) throw new Error('列表初值必须是有效JSON：' + v.名); return x }) }
    if(Object.prototype.hasOwnProperty.call(v,'固定选项')&&v.固定选项!==undefined){const choices=v.固定选项;const type=v.值类型;if((type!=='string'&&type!=='number')||!Array.isArray(choices)||!choices.length)throw new Error('固定选项配置无效：'+v.名);const seen=[];for(const x of choices){if(typeof x!==type||(type==='number'&&!Number.isFinite(x))||(type==='string'&&!x.trim())||seen.indexOf(x)!==-1)throw new Error('固定选项配置无效：'+v.名);seen.push(x);}if(choices.indexOf(v.初值)===-1)throw new Error('初值必须属于固定选项：'+v.名);t.固定选项=choices.slice();}
    /* ============================================================
       **上下限也要进卡。**（2026-10-17 冒烟测试 冒烟.mjs 抓到的洞）
       ------------------------------------------------------------
       上下限原来只写在 schema 里（编schema → .min()/.max()）：引擎确实会夹，
       但**卡里没有这两个字段** → 卡体检 A21 永远说「不适用」、A22 永远误报
       「没有上下限」，界面也不显示。作者以为设了，其实只在一个人看得见的地方。
       ============================================================ */
    if (typeof v.最小 === 'number') t.最小 = v.最小
    if (typeof v.最大 === 'number') t.最大 = v.最大
    if (v.下限策略) t.下限策略 = v.下限策略
    if (v.下限表达式) t.下限表达式 = v.下限表达式
    return t
  })
  /* 报告里说清哪几个是每轮必读 —— 别让作者猜（也方便黄标指认） */
  报告.必读变量 = 变量表.filter(function (x) { return x.read_mode === 'required' }).map(function (x) { return x.title })
  报告.按需变量 = 变量表.filter(function (x) { return x.read_mode !== 'required' }).map(function (x) { return x.title })
  报告.read_mode口径 = '默认 on_demand；只有「显式指定 / 状态栏读到 / 写进图.必读变量」的才是 required'
  const 卡 = {
    format: 'eleckoi.character-card', version: 1,
    character: { name: 图.卡名 || '未命名卡', group: 图.分组 || '', opening: 开场文本, show_opening: true, frontend_beauty_enabled: true },
    assets: [],
    /* 这两个字段 ElecKoi 认的是「JSON 字符串」，不是对象 —— 写成对象卡体检直接 ★ */
    setting_library: JSON.stringify(库),
    variable_config: JSON.stringify(变量容器(图.卡名, 初态, 变量表, 编schema(变量们, 夹取))),
    regex_rules: 须本场目标 ? [Gal本场目标规则([])] : [],
    ejs_display_templates: { enabled: false, templates: [] },
  }

  报告.变量 = 变量们.map(function (v) { return v.名 })

  /* 旧名提醒（P20 术语统一）：这张卡还在用旧名 心轴_ —— **两套都认、老卡照跑**，
     但新卡请用新名 好感度_。只提一条黄，不拦编译。 */
  const 旧名变量 = 查旧名变量(报告.变量)
  if (旧名变量.length) {
    报告.检查 = 报告.检查 || []
    报告.检查.push({ 级别: '黄', 话: '这张卡用的是旧名 心轴_（新名 好感度_）：' + 旧名变量.join('、') + '；编译两套都认，新建变量请用新名', 位置: '变量' })
  }
  const 页面图 = { ...(图.模式 === 'galgame' && 事件CG门控.length ? { 事件CG门控 } : {}), 版本: 1, 卡名: 图.卡名, 起点: 图.起点, 判断类型表: 判断类型表, 节点: 页面节点, 连线: 页面连线, 关系: 图.关系 || [], 里程碑: 图.里程碑 || [], 变量: 变量们.map(function (v) { return { 名: v.名, 类型: v.值类型, 初值: v.初值, 范围: [v.最小, v.最大] } }) }
  if (开场标签) 页面图.开场标签 = 开场标签
  if (亲近?.规则.声明节点.length) 页面图.亲密边界 = 亲近.规则
  if (表白) 页面图.表白 = 表白
  if (有信号) 页面图.事件信号编号表 = 信号图.事件信号编号表
  else if (图.事件信号编号表) 页面图.事件信号编号表 = 图.事件信号编号表
  if (信号提示) {
    页面图.事件信号定义 = 页面事件定义
    页面图.事件完成布尔表 = 事件完成布尔表(信号图, 页面事件定义)
    const 既有节点 = new Set(页面节点.map(n => n.id))
    页面图.节点.push(...信号图.节点.filter(n => n.设定库独立事件 === true &&
      !既有节点.has(n.id) && Object.hasOwn(页面事件定义, n.id)).map(n => ({
      id: n.id, 标题: n.标题, 类型: n.类型, 设定库独立事件: true,
      规模: n.规模 || 规格.事件规模默认 || '标准',
      场景: n.场景 || null,
      人物: Array.isArray(n.人物) ? n.人物 : [],
      ...(Array.isArray(n.关系影响) && n.关系影响.length ? { 关系影响: n.关系影响 } : {}),
      门槛: n.门槛 || { 类型: '无' }
    })))
  }
  if (信号提示 && 图.事件开场) 页面图.事件开场 = 图.事件开场
  if (有信号) 页面图.事件信号序号 = 信号图.事件信号序号
  else if (Number.isSafeInteger(图.事件信号序号)) 页面图.事件信号序号 = 图.事件信号序号
  报告.检查 = (报告.检查 || []).concat(就绪检查(图, 条目们, 变量们, 页面连线))   /* 别覆盖前面 push 的（重复闸/手写冲突） */
  /* 每轮必读 ≤3：超了黄标（上下文预算，与《词条内部清单》§五同口径） */
  if ((报告.必读变量 || []).length > 3) {
    报告.检查 = 报告.检查 || []
    报告.检查.push({ 级别: '黄', 话: '每轮必读的变量有 ' + 报告.必读变量.length + ' 个（' + 报告.必读变量.join('、') + '）—— 上限 3 条，多了每轮都白吃上下文', 位置: '变量' })
  }
  /* ============================================================
  /* 硬判定：命中「特殊好感事件」判定却没有四件套的 → 黄标点名（逻辑抽成导出函数，便于单测） */
  报告.检查 = 报告.检查 || []
  报告.检查.push(...四件套检查)
  /* 省 Token 与注意力软体检（仅作优化提醒，绝不阻断导出或强制设硬上限） */
  try {
    const 软检 = 评估注意力与Token体检({ 条目们, 变量们, 导图: 图, 档位: 'rich' })
    报告.注意力参考 = 软检.统计
    for (const 话 of 软检.提醒) {
      报告.检查.push({ 级别: '提示', 话: '[注意力建议] ' + 话, 位置: '注意力参考' })
    }
  } catch (_) {}

  /* ============================================================
     **缺省补默认要报出来。**（第0批-3）
     ------------------------------------------------------------
     作者得看见「哪几条我没写、编译器替我补了几次」——补进去的那行就在条目正文里，
     报告与命令行输出各说一遍，免得他以为卡里本来就有。
     ============================================================ */
  if ((报告.每章次数补默认 || []).length) {
    const 小档的 = 报告.每章次数补默认.filter(function (x) { return x.每章次数 === 每章次数_小档 })
    const 大档的 = 报告.每章次数补默认.filter(function (x) { return x.每章次数 !== 每章次数_小档 })
    const 段 = []
    if (小档的.length) 段.push('小档 ≤' + 每章次数_小档 + ' 的 ' + 小档的.map(function (x) { return x.条目 }).join('、'))
    if (大档的.length) 段.push('中·大档 ≤' + 每章次数_大中型 + ' 的 ' + 大档的.map(function (x) { return x.条目 }).join('、'))
    报告.检查.push({
      级别: '黄',
      话: '这 ' + 报告.每章次数补默认.length + ' 条特殊好感事件没写「每章次数」—— 已按默认补 ' + 报告.每章次数补默认.length + ' 条：' +
        段.join('；') + '（默认值来自 数值模型 常量.事件.每章上限 与 规格 ④.2；要覆盖就在条目里自己写明「每章次数」）',
      位置: '事件'
    })
  }
  /* ============================================================
     **任务二：每轮必读的「条目」也要 ≤3。**
     ------------------------------------------------------------
     《词条内部清单》〇里有这条规矩，但以前只查了变量那条 —— 条目这条一直没人管。
     例子工程 tools/例子/茶棚初见 自带 4 条 always（那是测试基线，**不许动它**），
     所以这里给的是**黄标提醒**，不是硬拦。
     ============================================================ */
  ;(function () {
    const 必读条 = 条目们.filter(function (e) { return e.trigger_mode === 'always' })
    报告.必读条目 = 必读条.map(function (e) { return 条目文本与键(e).标题 })   /* 卡侧字段叫 title，不叫 标题 —— 原来这里打出的是「（、、、）」 */
    if (必读条.length > 3) {
      报告.检查 = 报告.检查 || []
      报告.检查.push({
        级别: '黄',
        话: '每轮必读（always）的条目有 ' + 必读条.length + ' 条（' + 报告.必读条目.join('、') +
          '）—— 上限 3 条：always 每轮都进上下文，多了会把正文挤掉。建议把不常用的改成「提到才出现」或「很少用到」',
        位置: '条目'
      })
    }
  })()

  /* ============================================================
     **工程里的「数值与难度」设置（导图页那块面板调的）。**
     ------------------------------------------------------------
     面板调了却没人读 = 白调。这里让编译**真的读到它**：
       · 缺字段/老工程 → 按默认值（不迁移、不报错）
       · 写进 报告.数值设置 与 页面图.数值设置（产物跟着变，可对账）
       · galgame 工程一次都没设过 → 黄标提醒一句
     ============================================================ */
  const 数值默认 = { 难度档: '保守', 事件密度: 12, 契合夹: [0.85, 1.40], 成长总量: 8, 每章成长上限: 3, 单轮好感上限: 10 }
  const 工程数值 = (图 && 图.数值设置 && typeof 图.数值设置 === 'object') ? 图.数值设置 : null
  const 数值设置 = Object.assign({}, 数值默认, 工程数值 || {})
  报告.数值设置 = 数值设置
  报告.数值设置来源 = 工程数值 ? '工程设置' : '默认值（这个工程没设过）'
  页面图.数值设置 = 数值设置
  if (图 && 图.模式 === 'galgame' && !工程数值) {
    报告.检查 = 报告.检查 || []
    报告.检查.push({
      级别: '黄',
      话: '这是 galgame 工程，但「数值与难度」还没设过 —— 现在按默认走：难度档 ' + 数值设置.难度档 +
        ' / 事件密度 ' + 数值设置.事件密度 + ' 轮 / 契合夹 [' + 数值设置.契合夹[0] + ',' + 数值设置.契合夹[1] + ']。去导图页那块面板调一次就存下了',
      位置: '数值'
    })
  }

  /* 关系/好感类变量按需 = 有风险：AI 可能不主动读当前值就去加减。
     这里**不擅自把它们设成必读**（那是作者的口径），只提醒一句怎么做。 */
  (function () {
    const 该必读的 = ['好感度_', '心轴_', '关系_']   /* 心轴_ 是旧名，两套都认（P20） */
    const 漏的 = (报告.按需变量 || []).filter(function (n) {
      return 该必读的.some(function (头) { return String(n).indexOf(头) === 0 })
    })
    if (!漏的.length) return
    报告.检查 = 报告.检查 || []
    报告.检查.push({ 级别: '黄', 话: '这几个关系/好感类变量现在是「按需」（' + 漏的.join('、') + '）—— 如果 AI 每轮都要更新它们，把它们写进 图.必读变量（或显式 read_mode: required），否则它可能不主动读当前值', 位置: '变量' })
  })()
  /* ============================================================
     素材（P2 素材中心）
     ------------------------------------------------------------
     两份来源，合成一份 manifest：
       ① 图.素材            —— 导图/schema 里手写的那份（老路子，照旧认）
       ② 素材登记表（P2）    —— 素材中心按**逻辑名**登记的那份
     同名按登记表走（作者刚在素材中心点过的那份更新）。
     缺口、缺文件、同名冲突、外链 —— 全部写进报告，一条都不瞒。
     ============================================================ */
  const 登记 = 读登记表(工程目录)
  const 登记清单 = 素材登记 ? 素材登记.素材清单(登记) : { base: 'assets/' }
  const 素材清单 = 素材登记
    ? 素材登记.并清单(Object.assign({ base: 'assets/' }, 图.素材 || {}), 登记清单)
    : Object.assign({ base: 'assets/' }, 图.素材 || { chars: {}, scene: {}, cg: {}, audio: { bgm: {}, ambient: {}, sfx: {} } })
  报告.检查 = 报告.检查 || []
  const 素材文件 = 素材登记 ? 素材登记.素材文件(登记) : []
  const 素材报 = {
    来源: 素材登记哪来的, 登记数: 登记.条目.length, 生效: [], 冲突: [], 非法: [], 缺文件: [], 外链: [], 缺素材: [], 要拷: 素材文件.length,
  }
  if (素材登记) {
    素材报.冲突 = 素材登记.同名冲突(登记)
    素材报.非法 = 素材登记.非法条目(登记)
  }
  for (const f of 素材文件) {
    if (f.外链) { 素材报.外链.push(f); continue }
    素材报.生效.push(f.用途)
    if (!existsSync(join(工程目录, f.源))) 素材报.缺文件.push(f)
  }
  /* 缺素材黄标：图点名了、素材库里没有（登记表 与 图.素材 都算数） */
  if (素材登记) {
    const 缺的 = 素材登记.缺素材清单(图, 登记, 素材清单)
    for (const x of 缺的) 报告.检查.push({ 级别: x.级别 || '黄', 话: x.话, 位置: x.节点id || '' })
    素材报.缺素材 = 缺的.map(function (x) { return x.用途 })
  } else {
    报告.检查.push({ 级别: '黄', 话: '没读到素材登记（' + 素材登记哪来的 + '）—— 这次只用图里那份 素材；素材中心要 prototype/素材登记.js 跟着插件走', 位置: '素材' })
  }
  for (const c of 素材报.冲突) 报告.检查.push({ 级别: '红', 话: '素材登记表里「' + c.用途 + '」有两份文件（' + c.文件.join('、') + '）—— 一个用途只能留一份，去素材中心删掉多余的那条', 位置: '素材' })
  for (const f of 素材报.缺文件) 报告.检查.push({ 级别: '红', 话: '素材登记表里的文件不在了：' + f.源 + '（用途 ' + f.用途 + '）—— 补回来，或者重新登记一份', 位置: '素材' })
  for (const f of 素材报.外链) 报告.检查.push({ 级别: '黄', 话: '「' + f.用途 + '」记的是一条网络链接（' + f.源 + '）—— 它不拷进前端 ZIP，靠玩家那边联网加载：可能被墙 / 图床挂掉 / 防盗链，换台机器就没了。要紧的东西换成本地上传的那一份', 位置: '素材' })
  for (const x of 素材报.非法) 报告.检查.push({ 级别: '黄', 话: '素材登记表里有写法不对的一条：' + x.用途 + ' —— ' + x.为什么, 位置: '素材' })
  报告.素材登记 = 素材报

  /* ============================================================
     AI Galgame 自动背景：作者 card.json 配置 → assets/graph.json
     ------------------------------------------------------------
     没有「自动背景」字段时整段跳过，老卡的节点/背景行为一个字节不改。
     有配置时复用现有媒体库/旧素材登记/图素材，导出完整地点与规则，
     并在每个已绑定节点附「背景配置」；原「场景」字段保留给旧播放器。
     配置无效直接失败，不静默丢字段、不拿错误地点冒充目标场景。
     ============================================================ */
  let 自动背景导出 = null
  if (Object.prototype.hasOwnProperty.call(卡信息, '自动背景') && 卡信息.自动背景 !== null) {
    自动背景导出 = 装配自动背景(卡信息.自动背景, 图, 故事图, 登记, 原始媒体, 本卡地点, 页面图)
    报告.自动背景 = {
      状态: 'ok', 来源: 'vault/card.json.自动背景', 启用: !!自动背景导出.配置.启用,
      地点数: 自动背景导出.配置.地点.length, 规则数: 自动背景导出.配置.规则.length,
      绑定数: 自动背景导出.配置.绑定.length, 节点落景数: Object.keys(自动背景导出.节点背景).length,
      素材数: 自动背景导出.素材条目.length
    }
    for (const 问 of 自动背景导出.问题) 报告.检查.push({ 级别: 问.级别 || '黄', 话: 问.话, 位置: '自动背景' })
  }

  /* ============================================================
     **媒体代号自动正则（P25-P1）。**
     ------------------------------------------------------------
     媒体 manifest 是唯一真源（vault/media/manifest.json）；这里只做三件事：
       ① 收集**实际引用**到的代号（条目正文 / 节点演出 / 图里的演出）；
       ② 现算规则塞进 卡.regex_rules —— 只为引用到的生成，没引用就不生成
          （删引用后规则自然消失，不落盘、不用清理）；
       ③ 未登记的代号 / 正则编译不过 / AI 输出体检问题 → 写进报告（黄/红）。
     旧工程没有 manifest（或没同步 媒体清单.js）→ 一个字节都不改，行为与以前一致。
     ============================================================ */
  try {
    if (!existsSync(媒体文件)) {
      报告.媒体 = { 状态: '没有媒体库（vault/media/manifest.json 不存在）—— 没有生成媒体正则' }
    } else if (!媒体清单) {
      报告.媒体 = { 状态: '媒体清单.js 没读到（' + 媒体清单哪来的 + '），跳过媒体正则' }
      报告.检查 = 报告.检查 || []
      报告.检查.push({ 级别: '黄', 话: '媒体库文件在，但编译链没读到 prototype/媒体清单.js —— 媒体代号不会被替换（插件里少了这份？）', 位置: '媒体' })
    } else {
      const 清单 = 原始媒体 ? 媒体清单.规范清单(原始媒体) : 媒体清单.新清单()
      /* 导出前强制短号检查：原始重复代号 / 规范化后重复或非法代号一律标红并记录 报告.媒体短号错误 */
      报告.检查 = 报告.检查 || []
      const 原始码检 = (原始媒体 && typeof 媒体清单.原始短号预检 === 'function')
        ? 媒体清单.原始短号预检(原始媒体)
        : { ok: true, 错误: [], 警告: [] }
      const 码检 = (typeof 媒体清单.短号检查 === 'function')
        ? 媒体清单.短号检查(清单)
        : { ok: true, 错误: [], 警告: [] }
      const 短号错误 = [...new Set([...(原始码检.错误 || []), ...(码检.错误 || [])])]
      if (短号错误.length) {
        报告.媒体短号错误 = 短号错误
        for (const e of 短号错误) 报告.检查.push({ 级别: '红', 话: '媒体短号检查不通过：' + e, 位置: '媒体' })
      }
      for (const w of (原始码检.警告 || [])) {
        报告.检查.push({ 级别: '黄', 话: w, 位置: '媒体' })
      }
      for (const w of (码检.警告 || [])) {
        报告.检查.push({ 级别: '黄', 话: w, 位置: '媒体' })
      }
      /* 软校验：字段/类型/版本 不符合 schema → 报告里记黄，不拦编译 */
      if (卡schema && typeof 卡schema.校验 === 'function') {
        try {
          const 校 = 卡schema.校验(清单, '媒体')
          if (!校.ok) 报告.检查.push({ 级别: '黄', 话: '媒体 manifest 不符合卡schema：' + 校.错.slice(0, 3).join('；'), 位置: '媒体' })
        } catch (e) {}
      }
      /* task-21：按卡型过滤「素材适用」（manifest 条目的 适用 = galgame / normal / both） */
      const 卡型 = (图 && 图.模式 === 'galgame') ? 'galgame' : 'normal'
      const 范围 = 媒体清单.素材范围(卡型, 卡信息.战斗模组) || 卡型
      const 表白曲 = Object.values(表白?.项 || {}).map(x => x.曲).filter(Boolean)
      const 来源 = { 条目们, 图, 故事图, 页面图, 卡: 卡信息, 文本们: [开场文本, ...表白曲] }
      if (清单.条目.some(项 => 项.人物素材绑定)) 来源.人物素材名册 = 读取作者事件条目(工程目录, 'entity')
      const 收 = 媒体清单.收集引用(来源, 清单, { 范围 })
      const 发布 = 媒体清单.玩家发布计划(清单, 来源, { 范围, 引用: 收 })
      选用媒体 = { ...清单, 条目: 发布.条目 }
      const 规 = 媒体清单.生成媒体规则(清单, 收, { 范围, 禁直出短号: 事件CG门控.map(x => x.代号).concat(目标短号, 表白曲) })
      if (规.规则.length) 卡.regex_rules = (卡.regex_rules || []).concat(规.规则)
      /* ============================================================
         **普通卡状态栏素材：把新 manifest 并进页面清单。**
         ------------------------------------------------------------
         旧「素材登记」只认 立绘_/背景_/CG_ 用途名；媒体库 manifest 是另一份真源。
         这里把「已绑定 + 适用当前卡型」的条目转成页面 manifest 形状（chars / scene / cg /
         audio / video），并把文件加进 素材文件，打包.mjs 会按它拷进 assets/media/。
         没有 manifest 的老工程 → 这一段一条都不加（普通卡 sha256 基线不动）。
         ============================================================ */
      try {
        const CG默认 = 卡信息?.CG进退场 || 卡信息?.制作区?.参数?.CG进退场 || null
        const 前端表 = 媒体清单.前端媒体表(清单, 范围, CG默认, 发布)
        const 有媒体 = 前端表 && (Object.keys(前端表.codes || {}).length || Object.keys(前端表.scene || {}).length ||
          Object.keys(前端表.cg || {}).length || Object.keys(前端表.video || {}).length || Object.keys(前端表.chars || {}).length)
        if (有媒体) {
          素材清单.chars = 素材清单.chars || {}
          素材清单.scene = 素材清单.scene || {}
          素材清单.cg = 素材清单.cg || {}
          素材清单.video = 素材清单.video || {}
          素材清单.audio = 素材清单.audio || { bgm: {}, ambient: {}, sfx: {}, voice: {} }
          素材清单.codes = Object.assign({}, 素材清单.codes || {}, 前端表.codes || {})
          Object.assign(素材清单.scene, 前端表.scene)
          Object.assign(素材清单.cg, 前端表.cg)
          Object.assign(素材清单.video, 前端表.video)
          /* G17：进退场只作为附加数据进 assets/manifest.json；旧页面忽略未知键，
             旧节点 转场 仍由 graph.json 的 n.转场 / 界面.转场 决定。 */
          if (前端表.CG进退场) 素材清单.CG进退场 = 前端表.CG进退场
          if (前端表.cg效果) 素材清单.cg效果 = Object.assign({}, 素材清单.cg效果 || {}, 前端表.cg效果)
          for (const 角 of Object.keys(前端表.chars || {})) {
            const 新 = 前端表.chars[角], 旧 = 素材清单.chars[角]
            if (!旧) { 素材清单.chars[角] = 新; continue }
            旧.base = 新.base || 旧.base || ''
            旧.表情 = Object.assign({}, 旧.表情 || {}, 新.表情 || {})
            if (新.服装) 旧.服装 = { ...旧.服装, ...新.服装 }
          }
          for (const 轨 of ['bgm', 'ambient', 'sfx', 'voice']) {
            素材清单.audio[轨] = Object.assign({}, 素材清单.audio[轨] || {}, (前端表.audio || {})[轨] || {})
          }
          if (图.模式 === 'galgame' && 卡信息.场景音频?.启用 === true) {
            Object.assign(素材清单.audio.ambient, 前端表.audio?.amb || {})
          }
          /* 新 manifest 的文件也要进 assets/media/ */
          for (const 条 of 发布.条目) {
            if (条.类型 === 'link') continue
            let 存名 = ''
            try { 存名 = 媒体清单.规范存储名(条) } catch (e) { continue }
            if (!存名) continue
            素材文件.push({ 源: join(工程目录, String(条.文件 || '')), 目标: 'media/' + 存名, 用途: 条.用途 || 条.名称, 外链: false })
          }
        }
        报告.前端媒体 = 有媒体 ? '已并入' : '没有可用素材'
      } catch (e) {
        报告.前端媒体 = '失败：' + ((e && e.message) || e)
      }
      /* 节点静态 CG 名归一：手填有效名保留；内部 id 按本节点演出映射到已登记素材名 */
      const CG归一 = 归一节点CG(页面节点, 素材清单, 故事图, 媒体清单, 清单)
      if (CG归一.length) 报告.节点CG归一 = CG归一
      const 规体检 = 媒体清单.规则体检(规.规则)
      const 输出体检 = 媒体清单.媒体输出体检(条目们, 清单)
      报告.媒体 = {
        状态: 'ok', manifest: 'vault/media/manifest.json', 前端媒体: 报告.前端媒体 || '',
        清单条数: 清单.条目.length, 选用: 发布.统计,
        引用代号: 收.引用, 未登记代号: 收.未登记, 不适用代号: 收.不适用 || [],
        生成规则数: 规.规则.length,
        规则体检: 规体检.ok ? 'ok' : 规体检.坏,
        输出体检: 输出体检.汇总
      }
      报告.检查 = 报告.检查 || []
      for (const 码 of 收.未登记) {
        报告.检查.push({ 级别: '黄', 话: '媒体代号「' + 码 + '」被引用了，但媒体库里没有登记 —— 去媒体库登记，或把引用删掉（未登记代号不会被替换，玩家会看到原文 ' + 码 + '）', 位置: '媒体' })
      }
      for (const 码 of (收.不适用 || [])) {
        报告.检查.push({ 级别: '黄', 话: '媒体代号「' + 码 + '」只给另一种卡型用（去媒体库改「适用」，或把引用删掉）—— 这张卡里不会替换', 位置: '媒体' })
      }
      for (const 坏 of 规体检.坏) {
        报告.检查.push({ 级别: '红', 话: '媒体正则「' + 坏.id + '」编译不过：' + 坏.为什么 + '（这张卡会被 ElecKoi 拒收）', 位置: '媒体' })
      }
      for (const 问 of 输出体检.问题) {
        报告.检查.push({ 级别: 问.级别 || '黄', 话: 问.话, 位置: 问.位置 || '媒体' })
      }
    }
  } catch (e) {
    报告.媒体 = { 状态: '媒体段失败：' + ((e && e.message) || e) }
    报告.检查 = 报告.检查 || []
    报告.检查.push({ 级别: '黄', 话: '媒体自动正则那一步失败：' + ((e && e.message) || e), 位置: '媒体' })
  }

  /* 作者自动背景点名的素材也进包：即使它尚未绑定词条，玩家图已直接引用其地址。
     仍沿用原 规范存储名/目标路径 与 assets/media 或 assets/scene 语义，不另存一份。 */
  if (自动背景导出) {
    素材清单.scene = 素材清单.scene || {}
    var 已拷目标 = {}
    for (const f of 素材文件) 已拷目标[f.目标] = true
    for (const x of 自动背景导出.素材条目) {
      if (x.外链) continue
      if (x.名称) 素材清单.scene[x.名称] = String(x.地址 || '').replace(/^assets\//, '')
      if (!x.源 || !x.目标 || 已拷目标[x.目标]) continue
      var 源文件 = join(工程目录, x.源)
      if (!existsSync(源文件)) {
        报告.检查.push({ 级别: '红', 话: '自动背景引用的素材文件不在了：' + x.源 + '（' + (x.名称 || x.目标) + '）', 位置: '自动背景' })
        continue
      }
      素材文件.push({ 源: 源文件, 目标: x.目标, 用途: x.条目.用途 || x.名称 || x.目标, 外链: false })
      已拷目标[x.目标] = true
    }
    素材报.要拷 = 素材文件.length
    if (自动背景导出.素材条目.length) 报告.前端媒体 = '已并入（含自动背景引用）'
  }

  /* ============================================================
     节点 BGM 落地（仅 Gal）。
     图适配已经把 演出[进入节点/两者] 的 值 并进 音乐.bgm；
     这里只补「旧 graph 没写 / 演出只有 素材 没有 值」，
     并把短号 / 媒体名归一成页面音频表里能播的键。
     节点已写明的曲优先；条件曲、剧情中演出不在编译期提取。
     ============================================================ */
  if (图 && 图.模式 === 'galgame') {
    for (const 项 of Object.values(表白?.项 || {})) {
      const 条 = 媒体清单?.查媒体(选用媒体, 项.曲)
      项.曲 = 条?.类别 === 'BGM' && [条.名称, 条.用途, 条.code].find(键 => Object.hasOwn(素材清单.audio?.bgm || {}, 键)) || ''
    }
    const 场景音频 = 导出场景音频(卡信息.场景音频, 页面图, 素材清单, 选用媒体)
    if (场景音频) 页面图.场景音频 = 场景音频
    try {
      补节点音乐(页面节点, 故事图, 素材清单, 媒体清单, 原始媒体)
      const 素材范围 = 媒体清单?.素材范围('galgame', 卡信息.战斗模组) || 'galgame'
      const CG身份 = 目标CG发布身份(页面节点, 媒体清单, 原始媒体, 素材范围)
      if (Object.keys(CG身份).length) 页面图.目标CG身份 = CG身份
      for (const n of 页面节点) {
        if (!Array.isArray(n.目标)) continue
        n.目标 = n.目标.map(g => {
          if (typeof g?.奖励?.BGM !== "string") return g
          const { BGM, ...奖励 } = g.奖励
          const 键 = 页BGM键(BGM, 素材清单, 媒体清单, 原始媒体)
          if (键) 奖励.BGM = 键
          else {
            报告.检查 = 报告.检查 || []
            报告.检查.push({ 级别: "黄", 位置: "目标奖励", 话: "目标 " + g.id + " 的 BGM 未绑定：" + BGM })
          }
          return { ...g, 奖励 }
        })
      }
      // 只把作者明确选中的标题曲放入页面资源，不要求剧情触发。
      const 制作区 = 卡信息.制作区
      const 标题码 = 制作区?.确定 === true && typeof 制作区.参数?.开场配乐 === 'string'
        ? 制作区.参数.开场配乐.trim() : ''
      let 作者标题曲 = ''
      if (标题码) {
        const 条 = 原始媒体 && 媒体清单?.查媒体(原始媒体, 标题码)
        const 范围 = 媒体清单?.素材范围('galgame', 卡信息.战斗模组) || 'galgame'
        if (条?.code === 标题码 && 条.类别 === 'BGM' && (!条.轨道 || 条.轨道 === 'bgm') &&
            媒体清单.媒体适合当前卡(条, 范围)) {
          let 地址 = 素材清单.codes?.[标题码] || ''
          if (!地址 && 条.类型 === 'link') {
            地址 = 条.文件
          } else if (!地址 && 条.类型 === 'file') {
            const 源 = join(工程目录, 条.文件)
            if (existsSync(源)) {
              地址 = 'audio/gal-title-bgm/' + 条.code.slice(1) + extname(媒体清单.规范存储名(条))
              if (!素材文件.some(f => f.目标 === 地址)) {
                素材文件.push({ 源, 目标: 地址, 用途: 条.用途 || 条.名称, 外链: false })
                素材报.要拷 = 素材文件.length
              }
            }
          }
          if (地址) {
            素材清单.audio ||= {}
            素材清单.audio.bgm ||= {}
            // 同名素材仍按作者选中的稳定码定位。
            素材清单.audio.bgm[标题码] = 地址
            作者标题曲 = 标题码
          }
        }
        if (!作者标题曲) 报告.检查.push({ 级别: '黄', 话: '开场配乐不可用，已按起点与模板顺序回退：' + 标题码, 位置: '开场配乐' })
      }
      const 默认配乐 = 编译Gal默认配乐(素材清单, 选用媒体, 故事图 || 图, 页面节点, 作者标题曲)
      if (默认配乐) 页面图.默认配乐 = 默认配乐
    } catch (e) {
      报告.检查 = 报告.检查 || []
      报告.检查.push({ 级别: '黄', 话: '节点 BGM 兜底失败：' + String((e && e.message) || e), 位置: '节点BGM' })
    }
  }

  /* 布局（舞台百分比）：给了就校验/夹取后写进 <页面>/assets/布局.json；没给一个字节都不写。
     页面读到它才套样式；读到 404 / format 不对就整份忽略（老卡照旧）。 */
  报告.布局 = 写布局文件((选项 && 选项.页面目录) || null, 选项 && 选项.布局)
  if (图.模式 === 'galgame' && 素材登记?.Gal立绘别名) {
    素材清单.Gal立绘别名 = Object.fromEntries(素材登记.Gal立绘表情.map(词 => [词,
      Object.keys(素材登记.Gal立绘别名).filter(别 => 素材登记.Gal立绘别名[别] === 词)]))
    const 本地资源 = new Map()
    for (const 文件 of 素材文件) {
      if (文件.外链) continue
      const 路 = String(文件.目标 || '').replace(/\\/g, '/')
      本地资源.set(路, 本地资源.get(路) || existsSync(resolve(工程目录, 文件.源)))
    }
    for (const 角色 of Object.values(素材清单.chars || {})) {
      for (const 组 of [角色, ...Object.values(角色?.服装 || {})]) {
        if (!组 || typeof 组 !== 'object') continue
        for (const [表情, 路] of Object.entries(组.表情 || {})) {
          if (本地资源.get(路) === false) delete 组.表情[表情]
        }
        if (本地资源.get(组.base) === false) 组.base = 组.表情?.平静 || Object.values(组.表情 || {})[0] || ''
      }
    }
  }
  /* 零 Token 前端角色声线卡（写入 assets/manifest.json.voiceCards，绝不进入设定库） */
  if (图.模式 === 'galgame') {
    try {
      const 内置包 = 读内置语音包(STUDIO_ROOT)
      const 声线表 = Array.isArray(内置包?.voices) ? 内置包.voices : []
      const 声配源列表 = [卡信息?.角色语音, (故事图 || 图)?.角色语音, 图?.角色语音]
        .filter((x) => x && typeof x === 'object' && !Array.isArray(x))
      const 原始声配 = Object.assign({}, ...声配源列表)
      const 保留顶层键 = new Set(['enabled', '默认开启', 'provider', 'baseUrl', 'apiKey', 'lang', 'speakProtagonist', '主角配音', 'speakNarrator', '旁白配音', 'narratorVoice', 'characters', '角色', 'bindings', 'version'])
      const 作者声设 = Object.assign({}, 素材清单?.voiceCards || {})
      for (const 源 of 声配源列表) {
        for (const 容器 of [源.characters, 源.角色, 源.bindings, 源]) {
          if (!容器 || typeof 容器 !== 'object' || Array.isArray(容器)) continue
          for (const [k, v] of Object.entries(容器)) {
            if (保留顶层键.has(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue
            作者声设[k] = Object.assign({}, 作者声设[k] || {}, v)
          }
        }
      }
      const voiceDefaults = {}
      if (typeof (原始声配.enabled ?? 原始声配.默认开启) === 'boolean') voiceDefaults.enabled = !!(原始声配.enabled ?? 原始声配.默认开启)
      if (typeof 原始声配.provider === 'string' && 原始声配.provider.trim()) voiceDefaults.provider = 原始声配.provider.trim()
      if (typeof 原始声配.lang === 'string' && 原始声配.lang.trim()) voiceDefaults.lang = 原始声配.lang.trim()
      if (typeof (原始声配.speakProtagonist ?? 原始声配.主角配音) === 'boolean') voiceDefaults.speakProtagonist = !!(原始声配.speakProtagonist ?? 原始声配.主角配音)
      if (typeof (原始声配.speakNarrator ?? 原始声配.旁白配音) === 'boolean') voiceDefaults.speakNarrator = !!(原始声配.speakNarrator ?? 原始声配.旁白配音)
      if (typeof 原始声配.narratorVoice === 'string' && 原始声配.narratorVoice.trim()) voiceDefaults.narratorVoice = 原始声配.narratorVoice.trim()
      if (Object.keys(voiceDefaults).length) 素材清单.voiceDefaults = voiceDefaults
      const 仓词条原 = 读json(join(工程目录, 'vault', 'entries.json'), null)
      const 仓词条表 = Array.isArray(仓词条原)
        ? 仓词条原
        : (Array.isArray(仓词条原?.entries) ? 仓词条原.entries : (Array.isArray(仓词条原?.items) ? 仓词条原.items : []))
      const 条目表 = [
        ...(Array.isArray(库?.versions) ? 库.versions.flatMap((v) => Array.isArray(v?.entries) ? v.entries : []) : []),
        ...仓词条表,
        ...(Array.isArray(池?.候选) ? 池.候选 : []),
        ...(Array.isArray(池?.条目) ? 池.条目 : []),
      ]
      const 角色名池 = []
      const 收名 = (raw) => {
        const s = String(raw || '').trim()
        if (s && s !== '旁白' && s !== '系统' && s !== '主角' && s !== '玩家' && !角色名池.includes(s)) 角色名池.push(s)
      }
      Object.keys(作者声设).forEach(收名)
      Object.keys(素材清单?.chars || {}).forEach(收名)
      ;(Array.isArray(页面图?.关系) ? 页面图.关系 : []).forEach((r) => 收名(r?.人物))
      Object.keys(((故事图 || 图)?.关系 && !Array.isArray((故事图 || 图).关系) && (故事图 || 图).关系.角色) || {}).forEach(收名)
      for (const 节点列表 of [页面图?.节点, 图?.节点, 故事图?.节点]) {
        ;(Array.isArray(节点列表) ? 节点列表 : []).forEach((n) => {
          ;(Array.isArray(n?.人物) ? n.人物 : []).forEach((p) => 收名(typeof p === 'string' ? p : (p?.名 || p?.角色)))
        })
      }

      /* 先锁定显式指定了声型的角色，避免自动分配撞车抢走显式声线 */
      const 已占 = new Set()
      const 排序角色 = 角色名池.slice().sort((a, b) => {
        const ha = !!(作者声设[a]?.archetype || 作者声设[a]?.voiceId)
        const hb = !!(作者声设[b]?.archetype || 作者声设[b]?.voiceId)
        return (hb ? 1 : 0) - (ha ? 1 : 0)
      })
      const voiceCards = {}
      for (const 名 of 排序角色) {
        const 手配 = (作者声设[名] && typeof 作者声设[名] === 'object') ? 作者声设[名] : {}
        const 匹配条 = 条目表.find((e) => {
          const t = String(e?.title ?? e?.标题 ?? e?.name ?? '').trim()
          if (!t) return false
          const 去前 = t.replace(/^(?:人物|角色|人设|档案|同伴|伙伴)[·：:\s\-_/]+/, '').trim()
          const 主名 = 去前.split(/[·（(：:\s]/)[0]
          return t === 名 || 去前 === 名 || 主名 === 名
            || t.startsWith(名 + '·') || t.startsWith(名 + ' ') || t.startsWith(名 + '（') || t.startsWith(名 + '(')
            || t.endsWith('·' + 名) || t.endsWith('：' + 名) || t.includes('【' + 名 + '】')
        })
        const 正文摘 = String(匹配条?.content ?? 匹配条?.正文 ?? '')
          .replace(/<%[\s\S]*?%>/g, ' ')
          .replace(/[#*`>\-\r\n]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
        const 简述 = String(手配.brief || 手配.简述 || '').trim()
          || 正文摘.slice(0, 90)
        const 配果 = 匹配角色声型({
          name: 名,
          gender: 手配.gender || 手配.性别 || '',
          ageBand: 手配.ageBand || 手配.年龄段 || '',
          archetype: 手配.archetype || 手配.voiceId || '',
          brief: 简述,
        }, 已占, 声线表)
        voiceCards[名] = {
          gender: 配果.gender,
          ageBand: 配果.ageBand,
          archetype: 配果.archetype,
          archetypeName: 配果.archetypeName || '',
          brief: 简述.slice(0, 72),
          playback_speed: Number(手配.playback_speed) || 配果.playback_speed || 1.0,
          clarity_eq: Number.isFinite(Number(手配.clarity_eq)) ? Number(手配.clarity_eq) : (配果.clarity_eq || 0),
        }
      }
      if (Object.keys(voiceCards).length) 素材清单.voiceCards = voiceCards
    } catch {}
  }
  /* 省 Token 与注意力软体检（100% 软提醒，绝不阻断导出，常驻仅按字数/Token 评估） */
  try {
    const 体检条 = Array.isArray(库?.versions)
      ? 库.versions.flatMap((v) => Array.isArray(v?.entries) ? v.entries : [])
      : []
    const 体检变 = Array.isArray(变量表) ? 变量表 : []
    let 已编变配 = null
    try { 已编变配 = typeof 卡?.variable_config === 'string' ? JSON.parse(卡.variable_config) : 卡?.variable_config } catch {}
    报告.注意力参考 = 评估注意力与Token体检({
      条目们: 体检条,
      变量们: 体检变,
      导图: 故事图 || 图,
      schemaCode: 已编变配?.schema_code || 已编变配?.schemaCode || '',
    })
  } catch {}
  const 果 = { 卡: 卡, 模式: 图.模式, 页面图: 页面图, 素材清单: 素材清单, 报告: 报告, 映射: 映射, 工程目录: resolve(工程目录), 素材文件: 素材文件 }
  /* 给了页面目录就把素材文件真拷进去（CLI 的 --页面；打包.mjs 加一行也一样） */
  if (选项 && 选项.页面目录) 果.落素材 = 落素材(选项.页面目录, 果)
  return 果
}

/**
 * 变量容器：两套形状都要有 ——
 *   ① versions[]：ElecKoi 认的是这个（开场白绑的版本要在里面找得到）
 *   ② 平铺镜像（顶层 variables / initial_state / schema_code）：卡体检与旧路径读的是这个；
 *      少了它，卡体检会以为「这张卡没有变量」，把 A1 / B20 / B48 全跳过 —— 那是假绿。
 */
function 变量容器(卡名, 初态, 变量表, schema) {
  const 精简 = 精简Schema代码(schema) || schema
  return {
    format: 'eleckoi.variable-config', version: 1, name: (卡名 || '卡') + '变量', active_version_id: 'v1',
    initial_state: 初态, schema_code: 精简, variables: 变量表,
    versions: [{ id: 'v1', name: '开局', initial_state: 初态, schema_code: 精简, objects: [], variables: 变量表 }],
  }
}

/* 可用素材名（从图的素材清单来）：写进格式条目，免得 AI 编出不存在的名字 */
function 素材名清单(图) {
  const m = 图.素材 || {}
  const 行 = ['可用素材名（只能用这些；写别的没有图、没有声音）：']
  const 立 = Object.keys(m.chars || {})
  if (立.length) 行.push('  立绘：' + 立.map(function (k) { const v = m.chars[k]; const 表 = v && v.表情 ? Object.keys(v.表情) : []; return k + (表.length ? '（表情：' + 表.join('、') + '）' : '') }).join('；'))
  const 场 = Object.keys(m.scene || {})
  if (场.length) 行.push('  场景：' + 场.join('、'))
  const cg = Object.keys(m.cg || {})
  行.push('  CG：' + (cg.length ? cg.join('、') : '（还没有）'))
  const 音 = m.audio || {}
  for (const 频 of ['bgm', 'ambient', 'sfx']) {
    const 名 = Object.keys(音[频] || {})
    行.push('  ' + 频 + '：' + (名.length ? 名.join('、') : '（还没有）'))
  }
  return 行.join('\n')
}

/* 候选 -> 条目正文（按模板拼；空字段跳过） */
function 正文(规格, c) {
  /* concept/code 条目：正文就是 EJS 代码，不拼「键：值」 */
  if (c.小模块 === 'code' && (c.字段 || {}).代码) return String(c.字段.代码)
  const 字 = c.字段 || {}
  const 行 = []
  for (const k of Object.keys(字)) {
    const v = 字[k]
    if (v === null || v === undefined || v === '') continue
    if (Array.isArray(v)) { if (v.length) 行.push(k + '：' + v.join('、')) }
    else 行.push(k + '：' + v)
  }
  return 行.join('\n')
}

/* ============================================================
   开放目标声明（§7.17.8.4）：作者只写声明，AI 只提议证据。
   ------------------------------------------------------------
   编译仅报告不合法声明。运行时从当前权威节点选择可演目标；
   奖励和前置由页面引擎核对。
   ============================================================ */
function 目标核(n) {
  const 问题 = []
  if (!n || n.目标 === undefined) return 问题
  const 标 = String(n.标题 == null ? '' : n.标题) || String(n.id == null ? '' : n.id) || '?'
  if (!Array.isArray(n.目标)) {
    问题.push({ 级别: '红', 话: '节点「' + 标 + '」的 目标 不是数组，已跳过', 位置: n.id || '' })
    return 问题
  }
  n.目标.forEach(function (x, i) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) {
      问题.push({ 级别: '红', 话: '节点「' + 标 + '」的目标第 ' + (i + 1) + ' 项不是对象，已跳过', 位置: n.id || '' })
      return
    }
    const id = String(x.id == null ? '' : x.id).trim()
    const 角色 = String(x.角色 == null ? '' : x.角色).trim()
    const 证据 = x.证据位
    const 证据好 = Array.isArray(证据) && 证据.length > 0 && 证据.every(function (q) { return typeof q === 'string' && q.trim() })
    if (!id || !角色 || !证据好) {
      const 缺 = []
      if (!id) 缺.push('id')
      if (!角色) 缺.push('角色')
      if (!证据好) 缺.push('证据位（须为非空字符串数组）')
      问题.push({ 级别: '红', 话: '节点「' + 标 + '」的目标第 ' + (i + 1) + ' 项缺 ' + 缺.join('、') + '，已跳过', 位置: n.id || '' })
    }
  })
  return 问题
}

/* 节点 -> 事件本体（固定六段 + 规模 / 人物 / 主次 / 分支 / EJS 状态块） */
function 编本体(n, 图, 规格, 与门表) {
  const 段 = []
  段.push('【事件】' + n.标题)
  段.push('状态变量：事件_' + n.标题 + '_状态   未发生 / 进行中 / 已完成 / 已失败')
  段.push('规模：' + (n.规模 || 规格.事件规模默认 || '标准'))
  const 锚 = n.时间锚 || {}
  段.push('时间：' + (锚.故事时间 || '未定') + '   章节：第 ' + ((锚.章节 && 锚.章节[0]) || '?') + '~' + ((锚.章节 && 锚.章节[1]) || '?') + ' 章')
  const 主 = [], 次 = [], 群 = []
  for (const p of (n.人物 || [])) { if (p.主次 === '主') 主.push(p.角色); else if (p.主次 === '次') 次.push(p.角色); else 群.push(p.角色) }
  段.push('人：主 ' + (主.join('、') || '—') + ' ｜ 次 ' + (次.join('、') || '—') + ' ｜ 群像 ' + (群.join('、') || '—'))
  段.push('物：' + ((n.关联词条 || []).join('、') || '—'))
  段.push('因：' + (n.因 || '（未填）'))
  段.push('事：' + (n.要点 || '（未填）'))
  段.push('果：' + (n.果 || '（未填）'))
  const 置位 = (n.置位 || []).slice()
  for (const m of (图.里程碑 || [])) {
    const 归 = 归一条件({ 类型: '里程碑', 组名: m.组名, 成员: m.成员 }, 图)
    for (const f of (归.成员 || [])) {
      if (f === 'flag_' + n.标题 && 置位.indexOf(f) < 0) 置位.push(f)
    }
  }
  if (置位.length) 段.push('完成时置位：' + 置位.map(function (f) { return f + ' = true' }).join('、') +
    (图.事件信号编号表?.[n.id] ? '（正式完成信号经程序核对后写入）' : '（用变量工具写）'))
  /* ============================================================
     **重复性那一行：固定行首锚点 `重复性：`，编译时生成。**
     判据只有一份 —— 用的是 读重复()/事件键()/重复性行()/重复闸EJS()
     （与变量、门槛同源）；作者在导图上改开关、重新编译这一行就自动跟着变。
     **普通卡一个字都不注入**（图.模式 不是 galgame、节点也没有显式重复性时跳过）。
     ============================================================ */
  if (图.模式 === 'galgame' || 读重复(n).来源 !== '缺省·一次性') (function () {
    const 重 = 读重复(n)
    const 键 = 事件键(n.标题)
    const 旗 = 重.可 ? null : (找幂等旗标(图, n) || 建议旗标名(n))
    段.push(重复性行(重, 键, 旗))
    const 闸 = 重复闸EJS(重, 键)
    if (闸) 段.push('重复闸：' + 闸)
    if (重.可) {
      const 引 = String.fromCharCode(39)
      段.push('计数：结算这条事件时写 次数_' + 键 + ' = getvar(' + 引 + '次数_' + 键 + 引 + ') + 1')
    }
  })()
  const 出 = (图.连线 || []).filter(function (l) { return l.从 === n.id })
  段.push('分支：')
  if (!出.length) 段.push('  · （无出口）')
  for (const l of 出) {
    const c = 编条件(归一条件(l.条件, 图))
    /* 与门的两条入边：卡里也写「合并后」的条件（两条都要满足），别只写自己那半句 */
    const 合 = (与门表 && 与门表[l.id]) || null
    const 条件文 = (合 && 合.ejs) ? 合.ejs : (c.ejs || '无')
    段.push('  · ' + l.选项 + ' → 条件：' + 条件文 + ' → 结果：' + ((l.结果 && l.结果.状态) ? ('事件→' + l.结果.状态) : '（无）') + (合 ? '（与门）' : ''))
  }
  段.push('')
  段.push("<% if (getvar('事件_" + n.标题 + "_状态') === '未发生') { %>")
  段.push('（还没发生：' + (n.未发生时 || '只是听说过这件事。') + '）')
  段.push("<% } else if (getvar('事件_" + n.标题 + "_状态') === '进行中') { %>")
  段.push('（正在进行：' + (n.进行时 || '现在就在眼前。') + '）')
  段.push('<% } else { %>')
  段.push('（已经过去了：' + (n.结束后 || '只留下痕迹。') + '）')
  段.push('<% } %>')
  /* 重复性那一行：固定行首锚点「重复性：」。
     作者自己写了（写在字段里 / 人工覆盖里）→ **一个字都不覆盖**，交给后面的冲突检查报黄；
     没有就补在自己固定的位置上 —— 任何时候都只有一行，不会留两份。 */
  if (该报重复性(图, n)) {
    const 重 = 读重复(n)
    const 键 = 事件键(n.标题)
    const 期望行 = 重复性行(重, 键, 重.可 ? null : (找幂等旗标(图, n) || 建议旗标名(n)))
    const 已有 = 段.filter(function (x) { return /^重复性\s*[:：]/.test(String(x).trim()) })
    if (!已有.length) 段.splice(2, 0, 期望行)
  }
  const 提 = '在' + (n.场景 || '当前场景') + '、提到' + (主.concat(次).join('、') || n.标题) + '，或推进「' + n.标题 + '」的时候读它'
  return { 正文: 段.join('\n'), 提示: 提 }
}

/* 库条目：开场白单独一条（kind=opening），支持 vault/openings.json 多开场白，其余照普通条目 */
function 库条目(条目们, 开场文本, 时间, 开场配置, 底初) {
  const 出 = 条目们.slice()
  const 多项 = Array.isArray(开场配置?.items)
    ? 开场配置.items.filter(x => x && typeof x.content === 'string' && x.content.trim())
    : []
  const openingMessages = 多项.length >= 2
    ? 多项.map((x, idx) => {
        let initStr = ''
        if (typeof x.initialVariableStateJson === 'string' && x.initialVariableStateJson.trim()) {
          initStr = x.initialVariableStateJson
        } else if (typeof x.initialVariableState === 'string' && x.initialVariableState.trim()) {
          initStr = x.initialVariableState
        } else if (x.vars && typeof x.vars === 'object' && !Array.isArray(x.vars) && Object.keys(x.vars).length) {
          initStr = JSON.stringify(Object.assign({}, 底初 || {}, x.vars), null, 2)
        }
        return {
          id: String(x.id || ('gal_opening_' + (idx + 1))),
          title: String(x.title || ('开场 ' + (idx + 1))),
          content: String(x.content),
          variable_version_id: String(x.variableVersionId || x.variable_version_id || 'v1'),
          initial_variable_state: initStr,
        }
      })
    : [{ id: 'gal_opening_1', title: '开场', content: 开场文本, variable_version_id: 'v1', initial_variable_state: '' }]
  const 默认ID = (开场配置?.defaultId && openingMessages.some(m => m.id === 开场配置.defaultId))
    ? 开场配置.defaultId
    : openingMessages[0].id
  const 主文 = (openingMessages.find(m => m.id === 默认ID) || openingMessages[0]).content || 开场文本
  出.push({
    id: 'gal_opening', title: '开场白', icon_id: '', kind: 'opening', group_id: '',
    content: 主文,
    opening_messages: openingMessages,
    default_opening_message_id: 默认ID,
    agent_selection_hint: '', agent_read_strategy: 'normal', dynamic_mode: 'standard', content_mode: 'plain_text',
    keywords: [], keyword_scan_depth: 1, condition_keywords: [], keyword_condition: 'none',
    keyword_use_regex: false, keyword_ignore_case: true, keyword_whole_word: false, keyword_recursion_depth: 0,
    trigger_mode: null, enabled: true, position: null, prompt_position_id: '', insert_role: 'assistant',
    order: 条目们.length + 1, view_order: 条目们.length + 1, group_view_order: 0, tree_view_order: 条目们.length + 1, created_at: 时间, updated_at: 时间,
  })
  return 出
}

/** 连线清单（Markdown）：图例 + 每条连线一行 —— 让作者一眼看出有哪些 EJS 与变量 */
export function 连线清单(果) {
  const 行 = []
  行.push('# 连线清单 · ' + 果.报告.卡名)
  行.push('')
  行.push('> 连线的**颜色/线型按 EJS 判断类型划分**（下面是图例）；每条线后面跟着它涉及哪些变量。')
  行.push('')
  行.push('## 图例（判断类型）')
  行.push('')
  行.push('| 判断类型 | 条数 | 导图画法 |')
  行.push('|---|---|---|')
  const 画法 = { 无条件: '灰实线', 数值比较: '蓝实线 + 数值徽章', 数值区间: '蓝虚线', 档位判定: '青实线', 布尔flag: '紫实线 + 旗标', 枚举状态: '橙实线 + 状态徽章', 组标签: '金实线 + 菱形', 章节: '绿实线 + 章节徽章', 组合: '双色描边' }
  for (const t of 判断类型表) 行.push('| ' + t + ' | ' + (果.报告.连线分类[t] || 0) + ' | ' + (画法[t] || '—') + ' |')
  行.push('')
  行.push('## 每条连线')
  行.push('')
  行.push('| 从 → 到 | 选项 | 判断类型 | 条件 | 涉及变量 |')
  行.push('|---|---|---|---|---|')
  for (const l of 果.页面图.连线) {
    行.push('| ' + l.从 + ' → ' + l.到 + ' | ' + l.选项 + ' | **' + l.判断类型 + '** | ' + l.条件说明 + ' | ' + (l.涉及变量.length ? l.涉及变量.join('、') : '—') + ' |')
  }
  行.push('')
  行.push('## 变量汇总（谁在判定里被读）')
  行.push('')
  for (const k of Object.keys(果.报告.涉及变量)) 行.push('- ' + k + '：' + 果.报告.涉及变量[k] + ' 条连线在判定它')
  return 行.join('\n')
}

/* ---------------- CLI ---------------- */

function 主() {
  const 参 = process.argv.slice(2)
  const 工程 = 参[0]
  if (!工程) { console.log('用法：node 编译.mjs <工程目录> [--写出 <卡.json>] [--页面图 <json>] [--素材 <json>] [--页面 <页面目录>]'); process.exit(2) }
  const 取 = function (名) { const i = 参.indexOf(名); return i > 0 ? 参[i + 1] : null }
  const 页面路径 = 取('--页面')
  const 果 = 编译(工程, 页面路径 ? { 页面目录: 页面路径 } : undefined)
  const 卡路径 = 取('--写出')
  if (卡路径) { mkdirSync(dirname(resolve(卡路径)), { recursive: true }); writeFileSync(卡路径, JSON.stringify(果.卡, null, 2), 'utf8') }
  const 图路径 = 取('--页面图'); if (图路径) writeFileSync(图路径, JSON.stringify(果.页面图, null, 2), 'utf8')
  const 材路径 = 取('--素材'); if (材路径) writeFileSync(材路径, JSON.stringify(果.素材清单, null, 2), 'utf8')
  console.log('卡名：' + 果.报告.卡名)
  console.log('条目：' + 果.报告.条目.length + ' 条（开场白 1 + 全局层 ' + 果.报告.条目.filter(function (x) { return x.来自 === '全局层' }).length + ' + 节点 ' + 果.报告.条目.filter(function (x) { return x.来自 !== '全局层' }).length + '）')
  console.log('变量：' + 果.报告.变量.length + ' 个（' + 果.报告.变量.join('/') + '）')
  console.log('连线：' + 果.页面图.连线.length + ' 条，按判断类型：' + Object.keys(果.报告.连线分类).map(function (k) { return k + ' ' + 果.报告.连线分类[k] }).join(' / '))
  console.log('涉及的变量：' + Object.keys(果.报告.涉及变量).map(function (k) { return k + '（' + 果.报告.涉及变量[k] + ' 条线）' }).join('、'))
  console.log('未使用候选：' + (果.报告.未使用候选.length ? 果.报告.未使用候选.join('、') : '无'))
  const 清单路径 = 取('--清单')
  if (清单路径) writeFileSync(清单路径, 连线清单(果), 'utf8')
  console.log('缺口：' + (果.报告.缺口.length ? 果.报告.缺口.join('；') : '无'))
  const 补默认的 = 果.报告.每章次数补默认 || []
  console.log('每章次数：已按默认补 ' + 补默认的.length + ' 条' + (补默认的.length ? '（' + 补默认的.map(function (x) { return x.条目 + ' → ' + x.每章次数 }).join('、') + '）' : ''))
  const 材 = 果.报告.素材登记 || {}
  console.log('素材：登记 ' + (材.登记数 || 0) + ' 条' + ((材.生效 && 材.生效.length) ? '（' + 材.生效.join('、') + '）' : '') +
    ((材.缺素材 && 材.缺素材.length) ? '　缺素材 ' + 材.缺素材.length + ' 个：' + 材.缺素材.join('、') : '') +
    ((材.缺文件 && 材.缺文件.length) ? '　文件不在 ' + 材.缺文件.length + ' 个' : ''))
  if (果.落素材) console.log('素材文件：已拷 ' + 果.落素材.已拷.length + ' 个 / 覆盖 ' + 果.落素材.覆盖.length + ' 个 / 缺 ' + 果.落素材.缺.length + ' 个 → ' + 果.落素材.目标目录)
  const 重条 = 果.报告.重复闸 || []
  if (重条.length) {
    const 红条 = 重条.filter(function (x) { return x.级别 === '红' })
    console.log('重复性：' + 重条.length + ' 个节点（一次性 ' + 重条.filter(function (x) { return !x.可重入 }).length +
      ' / 可重复 ' + 重条.filter(function (x) { return x.可重入 }).length + '）' +
      (红条.length ? '　红 ' + 红条.length + ' 个：' + 红条.map(function (x) { return x.标题 }).join('、') : '　都说得清'))
  }
  const 红 = (果.报告.检查 || []).filter(function (x) { return x.级别 === '红' })
  const 黄 = (果.报告.检查 || []).filter(function (x) { return x.级别 === '黄' })
  console.log('就绪检查：红 ' + 红.length + ' / 黄 ' + 黄.length)
  for (const x of 红.slice(0, 6)) console.log('  红 ' + x.话)
  for (const x of 黄.slice(0, 6)) console.log('  黄 ' + x.话)
  if (卡路径) console.log('已写出：' + 卡路径)
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/编译.mjs')) 主()
