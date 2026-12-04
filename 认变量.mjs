#!/usr/bin/env node
/* ============================================================
   认变量.mjs · 把酒馆卡的变量系统转成工作室的 variables.json
   ------------------------------------------------------------
   **为什么需要这个：**

   工作室导卡时，变量是**分开的两步**，中间那一步一直没人做：

     ① /api/tavern 导入 → 顺手把变量来源存进 vault/.tavern-mvu.json ✓
     ② ???              → 把来源转成 vault/variables.json          ✗ 缺这一步
     ③ /api/export 导出 → 读 variables.json 拼成 variable_config

   第②步在界面里是「认出变量」那个按钮 —— 它跑在**浏览器**里
   （engine.js 的 mv转换）。所以走命令行/脚本导入的卡，
   变量永远是空的：initial_state 是 {}，玩家进去状态栏一片 ???。

   这个脚本就是补上第②步：把 engine.js 载进 Node 直接调用它的 mv转换。

   **engine.js 是纯函数**（实测：整个文件零 window / document /
   localStorage / fetch 引用），所以能原样在 Node 里跑，不用改一行。

   用法：
     node 认变量.mjs <工程目录>           就地写 variables.json
     node 认变量.mjs --看 <mvu.json>      只打印认得的结果
   ============================================================ */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const 这里 = path.dirname(fileURLToPath(import.meta.url))

/* ---------- 载 engine.js ---------- */
let _引擎 = null
export function 取引擎() {
  if (_引擎) return _引擎
  const 文 = fs.readFileSync(path.join(这里, 'prototype', 'engine.js'), 'utf8')
  /* engine.js 里用 var/function 声明，跑完就挂在这个上下文上 */
  const 沙 = { console, JSON, Math, Date, String, Number, Boolean, Array, Object, RegExp, Error, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent }
  沙.globalThis = 沙
  vm.createContext(沙)
  vm.runInContext(文, 沙, { filename: 'engine.js' })
  _引擎 = 沙
  return _引擎
}

/* ---------- 认出变量 ---------- */
export function 认出变量(酒馆变量) {
  const 沙 = 取引擎()
  const f = 沙.mv转换
  if (typeof f !== 'function') throw new Error('engine.js 里没找到 mv转换')
  return f(酒馆变量 || {})
}

/* ---------- 拼成 variables.json 的格式 ----------
   看看 /api/variables 收的是什么：
     带格式('variables', { name, schemaCode, objects, variables })
   而 mv转换 返回 { 初始状态, schema, 对象们, 变量们, 出处 }
   —— 字段名对一下就行。 */
export function 拼variables文件(果, 名) {
  return {
    name: String(名 || ''),
    schemaCode: String(果.schema || ''),
    objects: Array.isArray(果.对象们) ? 果.对象们 : [],
    variables: Array.isArray(果.变量们) ? 果.变量们 : [],
    /* 初始状态 —— projectVariablesCore 会用它推初始值树 */
    initialState: 果.初始状态 && typeof 果.初始状态 === 'object' ? 果.初始状态 : {},
    expanded: {},
    handOpen: false,
    handText: '',
    出处: String(果.出处 || '')
  }
}

/* ============================================================
   命令行
   ============================================================ */
const 直跑 = process.argv[1] && /认变量\.mjs$/.test(process.argv[1])
if (直跑) {
  const 参 = process.argv.slice(2)
  if (参[0] === '--看') {
    const 源 = JSON.parse(fs.readFileSync(参[1], 'utf8'))
    const 果 = 认出变量(源)
    console.log('出处：' + 果.出处)
    console.log('对象 ' + (果.对象们 || []).length + '　变量 ' + (果.变量们 || []).length)
    console.log('schema ' + String(果.schema || '').length + ' 字')
    console.log('初始状态 ' + Object.keys(果.初始状态 || {}).length + ' 个顶层键')
    console.log('')
    console.log('顶层键：' + Object.keys(果.初始状态 || {}).join('　'))
    ;(果.对象们 || []).slice(0, 12).forEach((o) => console.log('  对象 ' + o.id + '　' + o.name))
    ;(果.变量们 || []).slice(0, 15).forEach((v) => console.log('  变量 ' + String(v.title).padEnd(16) + String(v.type).padEnd(10) + JSON.stringify(v.defaultValue).slice(0, 40)))
    process.exit(0)
  }
  const 工程 = 参[0]
  const mvu路 = path.join(工程, 'vault', '.tavern-mvu.json')
  if (!fs.existsSync(mvu路)) { console.log('这张卡没有变量来源（没有 ' + mvu路 + '）'); process.exit(0) }
  const 源 = JSON.parse(fs.readFileSync(mvu路, 'utf8'))
  const 果 = 认出变量(源)
  if (!(果.对象们 || []).length && !(果.变量们 || []).length) {
    console.log('认出来 0 个变量（这张卡没有标准酒馆变量来源）')
    process.exit(0)
  }
  const 文件 = 拼variables文件(果, path.basename(工程))
  fs.writeFileSync(path.join(工程, 'vault', 'variables.json'), JSON.stringify(文件, null, 2), 'utf8')
  console.log('写出 variables.json：对象 ' + 文件.objects.length + '　变量 ' + 文件.variables.length +
    '　schema ' + 文件.schemaCode.length + ' 字　初始状态 ' + Object.keys(文件.initialState).length + ' 键')
  console.log('出处：' + 果.出处)
}
