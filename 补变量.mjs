#!/usr/bin/env node
/* ============================================================
   补变量.mjs · 把源卡的变量系统装进已经转好的 ElecKoi 卡
   ------------------------------------------------------------
   **为什么需要它：**

   变量是**分开的三步**，第②步一直没人做：

     ① 读源卡 → 抽出变量系统的**来源**            ✓ 抽Mvu来源
     ② 来源 → mv转换 → variable_config           ✗ **就是这步缺**
     ③ 导出 → 把 variable_config 写进卡

   走界面导入卡的时候三步都跑（导入时存 .tavern-mvu.json，
   点「认出变量」，导出时拼进去）。
   而做卡流水线（命令行那条路）**一步都没跑** ——

     于是十张卡里五张的变量全没了：
       baokemeng / 龙族 / 道渊 / 命定之诗 / 租借男友
     它们的 variable_config 都是空壳（schema 只有 27 个字的
     \`const Schema = z.object({})\`）。玩家进去状态栏一片空，
     AI 写 \`<UpdateVariable>\` 标签**没有任何作用** ——
     而「变量更新协议」那条设定也因为「卡里没有变量」不会生成。

   这个脚本补上第②步：源卡 + 转好的卡 → 卡里带上变量。

   用法：
     node 补变量.mjs <源卡.png|json> <目标卡.json>
     node 补变量.mjs --看 <源卡.png|json>        只看源卡里认得出什么，不写
   ============================================================ */

import fs from 'node:fs'
import path from 'node:path'
import { 抽Mvu来源, tavernCardRoot } from './酒馆读卡.mjs'
import { 认出变量, 拼variables文件, 取引擎 } from './认变量.mjs'

/* ---------- 读源卡 ---------- */
/* 酒馆卡两种形状都收：PNG（数据塞在 tEXt 的 chara 块里）和纯 JSON。 */
function 读源卡(路) {
  const buf = fs.readFileSync(路)
  const 是PNG = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
  if (!是PNG) return JSON.parse(buf.toString('utf8'))
  /* PNG：走 chunk，找 tEXt 里 name === 'chara' 的那块 */
  let i = 8, 文 = ''
  while (i < buf.length - 8) {
    const 长 = buf.readUInt32BE(i)
    const 类 = buf.toString('latin1', i + 4, i + 8)
    if (!Number.isFinite(长) || 长 < 0 || i + 12 + 长 > buf.length) break
    if (类 === 'tEXt') {
      const 原 = buf.subarray(i + 8, i + 8 + 长)
      const 零 = 原.indexOf(0)
      if (零 > 0 && 原.toString('latin1', 0, 零) === 'chara') {
        文 = Buffer.from(原.toString('latin1', 零 + 1).replace(/\s+/g, ''), 'base64').toString('utf8')
        break
      }
    }
    i += 12 + 长
  }
  if (!文) throw new Error('这张 PNG 里没有 chara 数据块 —— 它不是酒馆卡？')
  return JSON.parse(文)
}

/* ============================================================
   **拼 variable_config。**
   ------------------------------------------------------------
   这份字段映射和 server.mjs 的 \`variableConfigSnapshot\` 是同一套
   （那边是给界面用的）。**形状以那边为准** —— 这里只做一件事：
   在没有工程、没有界面的情况下，把同样的一份拼出来。

   字段名两边都对过了（拿 \`projects/地球号：再寻故乡/vault/来源卡.json\`
   当对照样本）：顶层 12 个键、对象 11 个字段、变量 15 个字段。

   哪天那边改了字段，这里的「自检」会当场红 —— 别让它悄悄分叉。
   ============================================================ */
export function 拼变量配置(果, characterId, 卡名) {
  const now = new Date().toISOString()
  /* ============================================================
     **schema 和初始值都交给引擎算 —— 别在这儿自己拼。**
     ------------------------------------------------------------
     引擎里有 \`projectVariablesCore\`，它干两件事（界面导出时用的就是它）：

       schemaCode       作者写了就用他的；没写就 \`生成schema\` 照变量表生成
       initialStateJson \`变量树\` —— 按 objectId / parentId 把平铺的变量**真的嵌套起来**

     第二件特别重要：变量表是**平铺**的，同名变量很多
     （\`队伍1/HP\` 和 \`队伍2/HP\` 都叫 HP）。按标题查初始值的话
     后一个会盖掉前一个 —— 实测把「盒子1~4」全变成了同一个值。
     所以这块**必须**走引擎，不能自己按标题贴。

     **为什么不能只用 \`果.schema\`：**
     纯 [InitVar] 的卡（没有 registerMvuSchema）走的是「状态转配置」那条路，
     它返回的 schema 是**空的** —— 实测《命定之诗》就是 0 字。
     而 schema_code 空着 = ElecKoi 认不出任何变量路径，
     AI 调 eleckoi_read_variables 拿回 \`not_found\`，然后瞎猜数字。
     （这条实测记在 engine.js 里：宝可梦 145 字 → 生效；潮汐灯塔 0 字 → 不生效。）
     ============================================================ */
  const 沙 = 取引擎()
  const 变量表 = 拼variables文件(果, 卡名)
  const pv = (typeof 沙.projectVariablesCore === 'function') ? 沙.projectVariablesCore(变量表, 卡名) : null
  if (!pv) throw new Error('引擎里没有 projectVariablesCore —— 拿不到 schema')
  /* 和 variableConfigSnapshot 一样的优先级：
     变量表里存的初始值优先（那是卡带来的、开场那一刻的真状态），
     没有才用引擎按变量表推出来的。 */
  const 存的初 = (变量表.initialState && typeof 变量表.initialState === 'object' && Object.keys(变量表.initialState).length)
    ? 变量表.initialState : null
  let 推的初 = {}
  try { 推的初 = JSON.parse(pv.initialStateJson) } catch (e) { 推的初 = {} }
  return {
    format: 'eleckoi.variable-config',
    version: 1,
    character_id: String(characterId || ('card-' + 卡名)),
    name: String(变量表.name || ('') || (卡名 + ' 的状态')),
    active_version_id: 'v1',
    updated_at: now,
    initial_state: 存的初 || 推的初,
    schema_code: String(变量表.schemaCode || '').trim() || (pv ? pv.schemaCode : '') || '',
    objects: (果.对象们 || []).map(function (o, i) {
      return {
        id: o.id, name: o.name, parent_id: o.parentId || '', enabled: o.enabled !== false,
        description: o.description || '', update_rule: o.updateRule || '', dynamic_key: !!o.dynamicKey,
        order: Math.max(1, Number(o.order) || (i + 1)),
        tree_view_order: Math.max(1, Number(o.treeViewOrder) || Number(o.order) || (i + 1)),
        created_at: now, updated_at: now,
      }
    }),
    variables: (果.变量们 || []).map(function (x, i) {
      return {
        id: x.id, title: x.title, object_id: x.objectId || '', enabled: x.enabled !== false,
        type: x.type || '', default_value: String(x.defaultValue == null ? '' : x.defaultValue),
        description: x.description || '', update_rule: x.updateRule || '',
        read_mode: x.readMode || 'required',
        order: Math.max(1, Number(x.order) || (i + 1)),
        tree_view_order: Math.max(1, Number(x.treeViewOrder) || Number(x.order) || (i + 1)),
        created_at: now, updated_at: now,
      }
    }),
    expanded_object_ids: [],
    versions: [],
  }
}

/* ---------- 自检：拼出来的东西字段齐不齐 ----------
   字段名写错是**最不容易发现**的一类错 —— 它不报错，
   只是 ElecKoi 读不到、或者变量页显示不出来。所以在这儿当场点名。 */
export function 检查配置(v) {
  const 缺 = []
  const 顶 = ['format', 'version', 'character_id', 'name', 'active_version_id', 'updated_at',
    'initial_state', 'schema_code', 'objects', 'variables', 'expanded_object_ids', 'versions']
  for (const k of 顶) if (!(k in v)) 缺.push('顶层缺 ' + k)
  if (v.format !== 'eleckoi.variable-config') 缺.push('format 不对：' + v.format)
  const 对象字段 = ['id', 'name', 'parent_id', 'enabled', 'description', 'update_rule',
    'dynamic_key', 'order', 'tree_view_order', 'created_at', 'updated_at']
  for (const o of (v.objects || []).slice(0, 3)) {
    for (const k of 对象字段) if (!(k in o)) 缺.push('对象缺 ' + k)
    if (o.parent_id && !(v.objects || []).some((x) => x.id === o.parent_id)) 缺.push('对象 ' + o.name + ' 的 parent_id 指不到东西')
  }
  const 变量字段 = ['id', 'title', 'object_id', 'enabled', 'type', 'default_value', 'description',
    'update_rule', 'read_mode', 'order', 'tree_view_order', 'created_at', 'updated_at']
  for (const x of (v.variables || []).slice(0, 3)) {
    for (const k of 变量字段) if (!(k in x)) 缺.push('变量缺 ' + k)
    if (x.object_id && !(v.objects || []).some((o) => o.id === x.object_id)) 缺.push('变量 ' + x.title + ' 的 object_id 指不到东西')
  }
  /* schema 和 initial_state 顶层键要对得上 —— 对不上 AI 就是「能读 A 读不到 B」。
     这是两边各算一遍最容易出的错，所以当场比。 */
  try {
    const 在schema = [...String(v.schema_code || '').matchAll(/"([^"]+)":/g)].length
    const 在状态 = Object.keys(v.initial_state || {}).length
    if (v.schema_code && 在状态 && 在schema < 在状态) 缺.push('schema 里的键（' + 在schema + '）比 initial_state（' + 在状态 + '）少')
  } catch (e) {}
  return 缺
}

/* ---------- 命令行 ---------- */
const 直跑 = process.argv[1] && /补变量\.mjs$/.test(process.argv[1])
if (直跑) {
  const 参 = process.argv.slice(2)
  const 看 = 参[0] === '--看'
  const 源路 = 看 ? 参[1] : 参[0]
  const 卡路 = 看 ? null : 参[1]
  if (!源路) {
    console.error('用法：node 补变量.mjs <源卡.png|json> <目标卡.json>')
    console.error('      node 补变量.mjs --看 <源卡.png|json>')
    process.exit(2)
  }
  const 源卡 = 读源卡(源路)
  const 源 = 抽Mvu来源(源卡)
  if (!源.有没有) {
    console.log('这张源卡没有酒馆变量系统（tavern_helper / [InitVar] / registerMvuSchema 都没有）—— 不用补')
    process.exit(0)
  }
  console.log('  来源：' + (源.显式变量 ? 'tavern_helper ' : '') + (源.initVar ? '[InitVar] ' : '') +
    (源.schema原文 ? 'schema ' + 源.schema原文.length + ' 字 ' : '') +
    (源.更新规则原文 ? '更新规则 ' + 源.更新规则原文.length + ' 字 ' : '') +
    (源.开场内联.length ? '开场内联 ' + 源.开场内联.length + ' 段' : ''))
  const 果 = 认出变量(源)
  if (!果) { console.log('  ★ 转换返回空 —— 来源里没有能用的东西'); process.exit(0) }
  console.log('  认出来：对象 ' + (果.对象们 || []).length + '　变量 ' + (果.变量们 || []).length +
    '　schema ' + String(果.schema || '').length + ' 字　初始状态 ' + Object.keys(果.初始状态 || {}).length + ' 个顶层键')
  console.log('  出处：' + 果.出处)
  if (看) {
    console.log('  顶层键：' + Object.keys(果.初始状态 || {}).join('　'))
    ;(果.对象们 || []).slice(0, 14).forEach((o) => console.log('    对象 ' + o.id + '　' + o.name))
    ;(果.变量们 || []).slice(0, 16).forEach((v) => console.log('    变量 ' + String(v.title).padEnd(18) + String(v.type).padEnd(9) + JSON.stringify(v.defaultValue).slice(0, 40)))
    process.exit(0)
  }
  if (!(果.对象们 || []).length && !(果.变量们 || []).length) {
    console.log('  ★ 认出来 0 个变量 —— 不写进卡（免得把原来的配置覆盖成空的）')
    process.exit(0)
  }

  const 目标 = JSON.parse(fs.readFileSync(卡路, 'utf8'))
  const 旧 = (function () { try { return JSON.parse(目标.variable_config || '{}') } catch (e) { return {} } })()
  const 旧有 = (旧.objects || []).length + (旧.variables || []).length
  const 卡名 = String((目标.character && 目标.character.name) || path.basename(卡路, '.json'))
  const 新 = 拼变量配置(果, 旧.character_id, 卡名)
  const 缺 = 检查配置(新)
  if (缺.length) { console.log('  ★ 自检没过，不写：' + 缺.slice(0, 5).join(' ｜ ')); process.exit(1) }
  if (!新.schema_code) console.log('  ⚠ schema_code 还是空的 —— AI 读变量会拿回 not_found')

  目标.variable_config = JSON.stringify(新)
  fs.writeFileSync(卡路, JSON.stringify(目标), 'utf8')
  console.log('  ✓ 写进 ' + path.basename(卡路) +
    '　对象 ' + 新.objects.length + '　变量 ' + 新.variables.length +
    '　schema ' + 新.schema_code.length + ' 字' +
    (旧有 ? '　（原来有 ' + 旧有 + ' 个，覆盖掉了）' : ''))
}
