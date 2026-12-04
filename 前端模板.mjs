/* 前端模板 · 单独导入导出
   ------------------------------------------------------------------
   用户：「前端模板数据包括状态栏等都要能单独导入导出」

   卡的容器（script_library）负责"一张卡带走全部"；
   这个工具负责另一件事：**模板数据本身能脱离卡单独导来导去** ——
   把自己调好的一个前端页/状态栏发给别人，或者从别人那儿拿一个进来。

   用法：
     node 前端模板.mjs 导出 <工程名> <输出.json>     把工程里的应用页导出成模板包
     node 前端模板.mjs 导入 <工程名> <模板包.json>   把模板包里的条目加进工程
     node 前端模板.mjs 看看 <模板包.json>            只看包里有什么
     node 前端模板.mjs 列                               列工程里的应用页
*/
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import vm from 'node:vm'

const 根 = process.cwd().replace(/\\\\/g, '/') + '/'
/* 从仓库根目录运行（node 前端模板.mjs …）；不写死作者本机路径 */
const 工程vault = (名) => 根 + 'projects/' + 名 + '/vault/'

/* ---- 把工作室的 apps.js 装进 vm，用来"按参数生成页面" ---- */
function 装载() {
  const ctx = {
    console,
    esc: (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
    STORE: { saveApps() {} }, window: {},
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, getElementById: () => null },
    VARS: { name: '', objects: [], variables: [] },
  }
  ctx.globalThis = ctx
  vm.createContext(ctx)
  vm.runInContext(readFileSync(根 + 'prototype/apps.js', 'utf8'), ctx)
  return ctx
}
const [模式, ...参] = process.argv.slice(2)

if (模式 === '导出') {
  const [工程, 出] = 参
  const ctx = 装载()
  const 路 = 工程vault(工程) + 'apps.json'
  if (!existsSync(路)) { console.log('✗ 没有这个工程的应用页：' + 路); process.exit(1) }
  const j = JSON.parse(readFileSync(路, 'utf8'))
  const 包 = {
    format: 'eleckoi-card-studio/frontend-templates',
    version: 1,
    exportedAt: new Date().toISOString(),
    来源工程: 工程,
    items: (j.items || []).map((it) => {
      const t = ctx.APP_模板.filter((x) => x.id === it.模板)[0]
      let html = ''
      try { html = String(t.生成(ctx.app参数({ 模板: it.模板, 参数: it.参数 || {} }))) } catch (e) { html = '' }
      return {
        id: it.id, 模板: it.模板, 标题: it.标题, 参数: it.参数 || {}, 开: it.开 !== false,
        模板名: t ? t.名 : it.模板,
        页面字节: html.length,
        /* **导出的是"数据"，不是成品页**：参数 + 模板 id 足够重建；
           另外附一份 html 供人直接看/复制（重建以参数为准）。 */
        html,
      }
    }),
  }
  writeFileSync(出, JSON.stringify(包, null, 2), 'utf8')
  console.log('✓ 导出 ' + 包.items.length + ' 个模板 → ' + 出)
  包.items.forEach((x) => console.log('   · ' + x.模板名 + '「' + (x.标题 || '') + '」参数 ' + Object.keys(x.参数).length + ' 项，页面 ' + Math.round(x.页面字节 / 1024) + ' KB'))
} else if (模式 === '导入') {
  const [工程, 入] = 参
  const 包 = JSON.parse(readFileSync(入, 'utf8'))
  if (包.format !== 'eleckoi-card-studio/frontend-templates') { console.log('✗ 不是模板包：' + 包.format); process.exit(1) }
  const 路 = 工程vault(工程) + 'apps.json'
  const j = existsSync(路) ? JSON.parse(readFileSync(路, 'utf8')) : { format: 'eleckoi-card-studio/apps', version: 1, items: [] }
  j.items = j.items || []
  let 加 = 0, 跳 = 0
  for (const x of 包.items || []) {
    /* 同一个「模板 + 标题」算重复，别导两次 */
    if (j.items.some((y) => y.模板 === x.模板 && String(y.标题 || '') === String(x.标题 || ''))) { 跳++; continue }
    j.items.push({ id: x.id || ('ap' + Date.now().toString(36) + 加), 模板: x.模板, 标题: x.标题, 参数: x.参数 || {}, 开: x.开 !== false })
    加++
  }
  writeFileSync(路, JSON.stringify(j, null, 2), 'utf8')
  console.log('✓ 导入 ' + 加 + ' 个模板（跳过重复 ' + 跳 + ' 个）→ ' + 路)
} else if (模式 === '看看') {
  const 包 = JSON.parse(readFileSync(参[0], 'utf8'))
  console.log('包：' + 包.format + ' v' + 包.version + '（来自 ' + (包.来源工程 || '?') + '，' + 包.exportedAt + '）')
  ;(包.items || []).forEach((x) => console.log('   · ' + x.模板名 + '「' + (x.标题 || '') + '」参数：' + Object.keys(x.参数 || {}).join('、')))
} else if (模式 === '列') {
  const [工程] = 参
  const 路 = 工程vault(工程) + 'apps.json'
  const j = JSON.parse(readFileSync(路, 'utf8'))
  console.log(工程 + ' 里有 ' + (j.items || []).length + ' 个应用页：')
  ;(j.items || []).forEach((x, i) => console.log('   ' + (i + 1) + '. ' + x.模板 + '「' + (x.标题 || '') + '」开=' + (x.开 !== false)))
} else {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 14).join('\n'))
}
