/* ============================================================
   引擎桥 —— 把 prototype/engine.js 里那几个「唯一真源」的函数拿给编译链用
   ------------------------------------------------------------
   为什么不直接 import：
     · 根 package.json 是 type: module —— engine.js 在 Node 眼里是 ESM；
       而它在浏览器里是**经典脚本**（var/function 挂全局、一个 export 都没有）
     · 所以这里在 vm 里按「经典脚本」跑一遍，再把要的那几个函数取出来
       （实测：engine.js 在没有 DOM 的沙箱里能跑通；它顶部只有数据）

   **engine.js 仍是唯一真源**：上下限怎么算只改那一份，工作室与编译链同时生效。
   别把这里的函数抄第二份 —— 抄了就又回到「两条路行为不一样」的老毛病。
   ============================================================ */
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const 引擎路径 = join(HERE, '..', '..', 'prototype', 'engine.js')
const 沙箱 = { console, Math, JSON, Number, String, Boolean, Array, Object, isFinite, isNaN, RegExp, Date, parseInt, parseFloat, Set, Map, Error, TypeError }
沙箱.globalThis = 沙箱
沙箱.window = 沙箱
runInContext(readFileSync(引擎路径, 'utf8'), createContext(沙箱), { filename: 'engine.js' })

export const 编变量schema = 沙箱.编变量schema
export const 单变量schema = 沙箱.单变量schema
export const 变量限 = 沙箱.变量限
export const 变量要夹吗 = 沙箱.变量要夹吗
export const 变量schema后缀 = 沙箱.变量schema后缀
export const 变量夹取句 = 沙箱.变量夹取句
export const 变量符号 = 沙箱.变量符号

/* 桥本身的体检：engine.js 里少一个函数就当场报，别等编译到一半才崩 */
for (const [名, 值] of Object.entries({ 编变量schema, 单变量schema, 变量限, 变量要夹吗, 变量schema后缀, 变量夹取句, 变量符号 })) {
  if (typeof 值 !== 'function') throw new Error('引擎桥：engine.js 里没有 ' + 名 + ' —— 唯一真源被改坏了？')
}