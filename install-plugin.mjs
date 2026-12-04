import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SRC = path.resolve('plugin')
const HOME = path.join(os.homedir(), 'AppData', 'Roaming', 'eleckoi-desktop', 'dsh-runtime', 'home')
const PROFILE = path.join(HOME, 'profiles', 'desktop')
const NAME = 'eleckoi-card-runtime'
const DEST = path.join(PROFILE, 'node_modules', NAME)
const PKG = path.join(PROFILE, 'package.json')

if (!fs.existsSync(PKG)) { console.log('找不到 profile：' + PKG); process.exit(1) }
if (!fs.existsSync(SRC)) { console.log('找不到插件源：' + SRC); process.exit(1) }

/* 只搬作者自己的工程 / 设置 / 效果库 / 模板库 / 战斗包登记表。
   效果库、模板库与战斗包登记表的默认根是 工作室/data/effect-library.json、
   工作室/data/template-library.json、工作室/data/battle-pack-registry.json
   （见 server.mjs 的 EFFECT_AUTHOR_LIB / TPL_AUTHOR_LIB / T28登记表路径）；
   data/ 下其它文件是随版本更新的程序资源，不能整目录当用户数据搬。
   ELECKOI_EFFECT_LIB / ELECKOI_TEMPLATE_LIB 覆盖到别处时不在 DEST 里，本安装器原样不碰。 */
const 用户数据 = [
  '工作室/projects', '工作室/skins', '工作室/prefs.json', '工作室/ai.json',
  '工作室/data/effect-library.json', '工作室/data/template-library.json',
  '工作室/data/battle-pack-registry.json'
]
function 是用户数据(相对) {
  return 用户数据.some(p => 相对 === p || 相对.startsWith(p + '/'))
}
function 存在含链接(路) {
  try { fs.lstatSync(路); return true } catch (e) { if (e.code === 'ENOENT') return false; throw e }
}
function 检查用户路径(相) {
  let 路 = DEST
  for (const 段 of ['', ...相.split('/')]) {
    if (段) 路 = path.join(路, 段)
    if (!存在含链接(路)) return
    if (fs.lstatSync(路).isSymbolicLink()) throw new Error('用户数据路径含链接，未替换旧安装目录：' + 路)
  }
}
function 复制(源, 目标) {
  const st = fs.lstatSync(源)
  if (st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) {
    throw new Error('用户数据包含链接或特殊文件，未替换旧安装目录：' + 源)
  }
  if (st.isDirectory()) {
    fs.mkdirSync(目标, { recursive: true })
    for (const 名 of fs.readdirSync(源)) 复制(path.join(源, 名), path.join(目标, 名))
  } else {
    fs.mkdirSync(path.dirname(目标), { recursive: true })
    fs.copyFileSync(源, 目标)
  }
}
function 有未知用户数据(目录, 相对 = '') {
  if (fs.lstatSync(目录).isSymbolicLink()) return true
  for (const 名 of fs.readdirSync(目录)) {
    const 相 = 相对 ? 相对 + '/' + 名 : 名
    if (是用户数据(相)) continue
    const 路 = path.join(目录, 名), st = fs.lstatSync(路), 新路 = path.join(SRC, ...相.split('/'))
    if (st.isSymbolicLink() || !fs.existsSync(新路)) return true
    const 新 = fs.lstatSync(新路)
    if (st.isDirectory()) { if (!新.isDirectory() || 有未知用户数据(路, 相)) return true }
    else if (!st.isFile() || !新.isFile()) return true
  }
  return false
}

const 原文 = fs.readFileSync(PKG, 'utf8')

/* ① 备份 package.json */
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const bak = PKG + '.bak-' + stamp
fs.copyFileSync(PKG, bak)
console.log('备份 package.json → ' + path.basename(bak))

/* ② 先复制到同级临时目录，再把白名单用户数据叠回去，全部成功后才换名。
      绝不先删 DEST：中途失败时旧安装仍然完整。 */
const 父 = path.dirname(DEST)
const 戳 = Date.now() + '-' + process.pid
const 临时 = path.join(父, '.eleckoi-install-tmp-' + 戳)
let 备份 = path.join(父, NAME + '.bak-' + 戳)
let 保留旧备份 = false
let 旧目录已挪走 = false
const 曾有旧目录 = fs.existsSync(DEST)
try {
  fs.mkdirSync(父, { recursive: true })
  for (const x of fs.readdirSync(父)) {
    if (x.indexOf('.eleckoi-install-tmp-') === 0) {
      try { fs.rmSync(path.join(父, x), { recursive: true, force: true }) } catch (e) {}
    }
  }
  复制(SRC, 临时)
  if (fs.existsSync(DEST)) {
    保留旧备份 = 有未知用户数据(DEST)
    if (保留旧备份) 备份 = path.join(父, NAME + '.user-backup-' + 戳)
    for (const 相 of 用户数据) {
      const 源 = path.join(DEST, 相)
      检查用户路径(相)
      if (!存在含链接(源)) continue
      const 目标 = path.join(临时, 相)
      if (fs.existsSync(目标)) fs.rmSync(目标, { recursive: true, force: true })
      复制(源, 目标)
    }
  }
} catch (e) {
  try { fs.rmSync(临时, { recursive: true, force: true }) } catch (e2) {}
  console.error('✗ 安装失败 —— 卡在：准备临时目录 / 保留用户数据')
  console.error('  原始错误：' + ((e && e.message) || e))
  process.exit(1)
}

function 回滚目录() {
  try {
    if (曾有旧目录 && !旧目录已挪走) return true
    if (fs.existsSync(DEST)) fs.rmSync(DEST, { recursive: true, force: true })
    if (旧目录已挪走) fs.renameSync(备份, DEST)
    return true
  } catch (e) { return false }
}

try {
  if (fs.existsSync(DEST)) { fs.renameSync(DEST, 备份); 旧目录已挪走 = true }
  if (process.env.ELECKOI_INSTALL_FAULT === 'replace') throw new Error('注入故障：旧目录换名后失败')
  fs.renameSync(临时, DEST)
} catch (e) {
  const 回滚ok = 回滚目录()
  try { fs.rmSync(临时, { recursive: true, force: true }) } catch (e2) {}
  console.error('✗ 安装失败 —— 卡在：把新目录换成正式目录')
  console.error('  原始错误：' + ((e && e.message) || e))
  console.error(回滚ok ? '  已回滚，旧目录原样还在。' : '  ⚠ 回滚失败，旧目录备份：' + 备份)
  process.exit(1)
}
console.log('复制插件 → ' + DEST)

/* ③ 改 package.json；写配置失败也把插件目录和配置一起回滚。 */
try {
  const pkg = JSON.parse(原文)
  pkg.dependencies = pkg.dependencies || {}
  pkg.dependencies[NAME] = 'file:./node_modules/' + NAME
  pkg.dsh = pkg.dsh || {}
  pkg.dsh.profile = pkg.dsh.profile || {}
  const bundles = pkg.dsh.profile.bundles = pkg.dsh.profile.bundles || []
  if (bundles.indexOf(NAME) < 0) bundles.push(NAME)
  if (process.env.ELECKOI_INSTALL_FAULT === 'package') throw new Error('注入故障：写 profile 配置前失败')
  fs.writeFileSync(PKG, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
  if (process.env.ELECKOI_INSTALL_FAULT === 'package-after-write') throw new Error('注入故障：profile 配置写入后失败')
  /* **只在没有的时候**写默认配置 —— 以前是无条件覆盖，
     结果每重装一次就把作者配好的 byCharacter 抹掉一次。 */
  const CFG = path.join(HOME, 'eleckoi-card-runtime.json')
  const DEFAULT_CFG = {
    root: process.cwd().replace(/\\/g, '/'),
    project: '',
    strict: true,
    byCharacter: {}
  }
  let cfg = DEFAULT_CFG
  let existed = false
  try {
    const old = JSON.parse(fs.readFileSync(CFG, 'utf8'))
    cfg = Object.assign({}, DEFAULT_CFG, old)
    existed = true
  } catch (e) {}
  fs.writeFileSync(CFG, JSON.stringify(cfg, null, 2) + '\n', 'utf8')
  console.log(existed ? '（配置已存在，保留原样）' : '（写了默认配置）')
} catch (e) {
  try { fs.writeFileSync(PKG, 原文, 'utf8') } catch (e2) {}
  const 回滚ok = 回滚目录()
  console.error('✗ 安装失败 —— 卡在：写 profile 配置')
  console.error('  原始错误：' + ((e && e.message) || e))
  console.error(回滚ok ? '  已回滚，旧目录与配置原样还在。' : '  ⚠ 回滚失败，旧目录备份：' + 备份)
  process.exit(1)
}

if (旧目录已挪走 && 保留旧备份) {
  console.log('  ⚠ 旧目录含未分类用户数据，整份备份已保留，不会自动删除：')
  console.log('    ' + 备份)
} else if (旧目录已挪走) {
  try { fs.rmSync(备份, { recursive: true, force: true }) } catch (e) {
    console.log('  ⚠ 旧备份这次没删掉（多半是 ElecKoi 正开着），下次安装会再清：' + 备份)
  }
}

const files = []
;(function walk(d, rel) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name), r = rel ? rel + '/' + e.name : e.name
    if (e.isDirectory()) walk(p, r); else files.push(r + ' (' + fs.statSync(p).size + 'B)')
  }
})(DEST, '')
console.log('  ' + files.join('\n  '))
console.log('回滚办法：把 ' + path.basename(bak) + ' 覆盖回 package.json，再删掉 ' + DEST)
console.log('正式升级入口：在 plugin/ 目录运行 node install.mjs（本脚本只作独立安装/救援入口）。')
