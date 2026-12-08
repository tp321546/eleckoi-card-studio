#!/usr/bin/env node
/* ============================================================
   装这个插件
   ------------------------------------------------------------
   用法：  node install.mjs                装到默认位置
           node install.mjs --dry          只看看会做什么
           node install.mjs --uninstall    卸掉（把 bundles 那行去掉）
           node install.mjs --root <工作室目录>  装完顺手写配置
           node install.mjs --help / -h    只看用法（不安装）

   环境变量（只给自动化测试用，平时不用管）：
           ELECKOI_PROFILE_DIR=<profile 目录>   装到指定的 profile（默认仍是 %APPDATA% 那个）
           ELECKOI_INSTALL_FAULT=copy           复制中途故意抛错（门禁 _devcheck/安装安全.mjs 用）

   **只改 profile 的 package.json，而且先备份。**
   插件本身是复制过去的，不删你原来 node_modules 里的东西。

   ============================================================
   **2026-10-31 事故：先清空后拷贝，中途死了就是「插件坏了」**
   ------------------------------------------------------------
   老代码是这么写的：
       rmSync(DEST, {recursive:true})      ← 先把已装目录整个删掉
       mkdirSync(DEST)
       cpSync(lib ...) / cpSync(工作室 ...)
   只要中间任何一步失败（或者进程直接死掉），DEST 就只剩半个，
   用户那边 ElecKoi 当场认为「插件没装/坏了」。

   2026-10-31 真踩到了：`node plugin/install.mjs` 打印完三条计划后
   以退出码 127 静默结束，DEST 只剩一个空的 lib/，工作室/ 整个没了。
   根因不在本脚本：Node v22.22.2 的 `fs.cpSync(dir, dest, {recursive:true})`
   在 Windows 上遇到**源路径含非 ASCII（中文）字符**时整进程段错误
   （G:/ElecKoi/02-代码/... 正好含「代码」）。
   `try/catch` 拦不住段错误 —— 进程当场没了，什么都不会打印。

   所以这里改成两件事，缺一不可：
   1. **不再用 cpSync**，自己用 readdirSync + copyFileSync 递归拷
      （逐文件拷贝在同一个 Node 上是好的，出错也是正常的可捕获异常）；
   2. **先拷到临时目录，全部成功后再换名替换**：
        复制 → 自检 → 旧目录改名 .bak → 临时目录改名成正式 → 删 .bak
      任何一步失败：把旧目录改回来，DEST 保持原样，打印清楚卡在哪一步。
   ============================================================ */
import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, readdirSync, rmSync, renameSync, statSync, lstatSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const NAME = 'eleckoi-card-runtime'
/* --help / -h：只打印用法，**绝不执行安装**。
   真机踩过：想查用法敲了 --help，脚本没识别，直接装了一遍（报告 O2 旁的建议 9）。 */
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log([
    'ElecKoi 卡制作器 · 插件安装',
    '',
    '用法：',
    '  node install.mjs                 装到默认位置（ElecKoi 的 desktop profile）',
    '  node install.mjs --dry           只看看会做什么，不改任何文件',
    '  node install.mjs --uninstall     卸掉（把 bundles / dependencies 那两行去掉）',
    '  node install.mjs --root <目录>   装完顺手写 eleckoi-card-runtime.json（工作室目录）',
    '  node install.mjs --help, -h      只看这一页，不安装',
    '',
    '装到哪里：%APPDATA%\\eleckoi-desktop\\dsh-runtime\\home\\profiles\\desktop',
    '装完记得重启 ElecKoi。'
  ].join(String.fromCharCode(10)))
  process.exit(0)
}
const 干跑 = process.argv.includes('--dry')
/* --root <工作室目录>：装完顺手把配置文件写好。
   **这是"双击就完事"的关键** —— 不然装完还要人自己去填那个 JSON。 */
const rootAt = process.argv.indexOf('--root')
const 工作室 = rootAt >= 0 ? process.argv[rootAt + 1] : ''
const 卸 = process.argv.includes('--uninstall')

function 找profile() {
  const 候选 = []
  if (process.env.DSH_PROFILE_DIR) 候选.push(process.env.DSH_PROFILE_DIR)
  if (process.env.DSH_HOME) {
    for (const p of ['android', 'mobile', 'desktop', 'default']) {
      候选.push(path.join(process.env.DSH_HOME, 'profiles', p))
    }
  }
  /* 安卓 ElecKoi / DSH 手机版默认路径 */
  候选.push(
    '/data/user/0/com.eleckoi.app/no_backup/unified-runtime/home/profiles/android',
    '/data/data/com.eleckoi.app/no_backup/unified-runtime/home/profiles/android',
    path.join(os.homedir(), 'profiles', 'android'),
    path.join(os.homedir(), 'profiles', 'mobile'),
    /* 桌面版默认路径 */
    path.join(os.homedir(), 'AppData', 'Roaming', 'eleckoi-desktop', 'dsh-runtime', 'home', 'profiles', 'desktop'),
    path.join(os.homedir(), 'Library', 'Application Support', 'eleckoi-desktop', 'dsh-runtime', 'home', 'profiles', 'desktop'),
    path.join(os.homedir(), '.config', 'eleckoi-desktop', 'dsh-runtime', 'home', 'profiles', 'desktop'),
    path.join(os.homedir(), '.dsh', 'profiles', 'default')
  )
  return 候选.filter(d => d && existsSync(path.join(d, 'package.json')))[0] || 候选.filter(existsSync)[0] || null
}

/* 默认还是自动找；只有显式给了 ELECKOI_PROFILE_DIR 或 DSH_PROFILE_DIR 才改道（门禁靠它把目标指到临时目录，
   这样测试永远不会碰到真实的那份已装目录）。 */
const PROFILE = process.env.ELECKOI_PROFILE_DIR || process.env.DSH_PROFILE_DIR || 找profile()
if (!PROFILE) {
  console.log('找不到 ElecKoi 的 profile 目录。')
  console.log('请确认 ElecKoi 装过、而且至少启动过一次。')
  console.log('找过这些地方：')
  console.log('  ' + path.join(os.homedir(), 'AppData', 'Roaming', 'eleckoi-desktop', 'dsh-runtime', 'home', 'profiles', 'desktop'))
  process.exit(1)
}
const PKG = path.join(PROFILE, 'package.json')
const DEST = path.join(PROFILE, 'node_modules', NAME)

console.log('profile：' + PROFILE)
console.log(干跑 ? '（干跑，不会真的改东西）' : '')

if (卸) {
  if (existsSync(PKG)) {
    const j = JSON.parse(readFileSync(PKG, 'utf8'))
    const 前 = (j.dsh?.profile?.bundles || []).length
    /* **依赖那行也要删。** 只删 bundles 的话，卸载后 package.json 里
       还留着一行指向已经不存在的包 —— 我沙箱测出来的（装→卸一轮，dependencies 没还原）。 */
    if (j.dependencies) delete j.dependencies[NAME]
    if (j.dsh?.profile?.bundles) j.dsh.profile.bundles = j.dsh.profile.bundles.filter(x => x !== NAME)
    copyFileSync(PKG, PKG + '.bak-' + Date.now())
    if (!干跑) writeFileSync(PKG, JSON.stringify(j, null, 2) + '\n', 'utf8')
    console.log('bundles：' + 前 + ' → ' + (j.dsh?.profile?.bundles || []).length + '（' + NAME + ' 已去掉）')
  }
  console.log('node_modules 里的文件夹留着了 —— 想彻底删就自己删 ' + DEST)
  console.log('重启 ElecKoi 生效。')
  process.exit(0)
}

/* ---- 装 ---- */
if (!existsSync(PKG)) {
  console.log('profile 里没有 package.json —— ElecKoi 可能还没正常启动过。')
  process.exit(1)
}
const 原文 = readFileSync(PKG, 'utf8')
let j
try { j = JSON.parse(原文) } catch (e) { console.log('package.json 解不开：' + e.message); process.exit(1) }

j.dependencies = j.dependencies || {}
j.dependencies[NAME] = 'file:./node_modules/' + NAME
j.dsh = j.dsh || {}
j.dsh.profile = j.dsh.profile || {}
j.dsh.profile.bundles = j.dsh.profile.bundles || []
if (j.dsh.profile.bundles.indexOf(NAME) < 0) j.dsh.profile.bundles.push(NAME)

console.log('会做这些事：')
console.log('  1. 把插件复制到 ' + DEST)
console.log('  2. 备份 package.json')
console.log('  3. dependencies 加一行、bundles 加一行')
console.log('  （先复制到同目录的临时文件夹，全部成功后才换掉旧目录 —— 中途失败旧目录原样不动）')
if (干跑) { console.log('（干跑到此为止）'); process.exit(0) }

/* ============================================================
   失败就**说人话**：哪一步、哪个路径、原始错误。
   老版本只打印三条计划就静默退出，用户完全不知道该修什么。
   ============================================================ */
function 报错退出(步骤, 路径, e) {
  console.error('')
  console.error('✗ 安装失败 —— 卡在：' + 步骤)
  if (路径) console.error('  路径：' + 路径)
  console.error('  原始错误：' + ((e && (e.code ? e.code + ' ' : '') + (e.message || String(e))) || '(没有错误信息)'))
  process.exit(1)
}

/* ---- 递归复制（**不用 fs.cpSync**，见文件头 2026-10-31 事故说明） ---- */
let 复制计数 = 0
function 递归复制(源, 目标) {
  const st = statSync(源)
  if (st.isDirectory()) {
    mkdirSync(目标, { recursive: true })
    for (const ent of readdirSync(源, { withFileTypes: true })) {
      const s = path.join(源, ent.name)
      const d = path.join(目标, ent.name)
      if (ent.isDirectory()) 递归复制(s, d)
      else if (ent.isFile()) { copyFileSync(s, d); 数一个() }
      /* 符号链接/其它特殊文件不跟着走：插件里没有，跟着走反而会把外部目录拖进来 */
    }
  } else if (st.isFile()) {
    mkdirSync(path.dirname(目标), { recursive: true })
    copyFileSync(源, 目标)
    数一个()
  }
}
function 数一个() {
  /* 门禁用：复制到第三个文件时故意抛错，验证「中途失败旧目录不动」。
     不设这个环境变量就永远不会触发。 */
  if (process.env.ELECKOI_INSTALL_FAULT === 'copy' && ++复制计数 >= 3) {
    throw new Error('注入故障：模拟复制中途失败（ELECKOI_INSTALL_FAULT=copy，门禁用）')
  }
}

/* ============================================================
   装完自检清单
   ------------------------------------------------------------
   2026-10-21 真发生过：`lib` 拷完、`工作室` 那步挂了，
   `package.json` / `cordis.patch.yml` / `locale` 全缺 ——
   没有 package.json，ElecKoi 根本认不出这是个包。
   所以拷完必须回来看一眼，缺一个就红着退出，别报「装好了」。

   （2026-10-31 起这份清单改成查两次：先在临时目录查，
    查过了才允许换上去 —— 残缺的东西不会再落到正式目录。）
   ============================================================ */
const 源包 = JSON.parse(readFileSync(path.join(HERE, 'package.json'), 'utf8'))
const 旧安装范围 = ['lib', 'locale', '工作室', 'cordis.patch.yml', 'README.md', '插件说明.md', '傻瓜教程.md',
  'AI制卡说明书.md', 'AGENTS.md', '制卡避坑.md', '更新日志.md']
// install.mjs 是发行包的安装入口，已安装包由 lib/index.js 加载。
const 发布范围 = 源包.files
if (发布范围 !== undefined && (!Array.isArray(发布范围) || !发布范围.every(f =>
  typeof f === 'string' && !/[\\:*?"<>|\[\]]/.test(f) && f.split('/').every(x => x && x !== '.' && x !== '..')))) {
  报错退出('读取插件发布清单', path.join(HERE, 'package.json'), new Error('files 必须为明确的包内相对路径'))
}
const 安装范围 = [...new Set(['package.json', ...(发布范围 || 旧安装范围)])].filter(f => f !== 'install.mjs')

const 必需 = [
  'package.json',            /* 没有它就不是 npm 包，插件直接消失 */
  'cordis.patch.yml',        /* 挂载声明 —— 没有它不会被 insert */
  'lib/index.js',            /* main 指向的入口 */
  'lib/client.js',           /* exports["./client"] */
  'locale/zh.json',          /* 插件中心里的中文名 */
  '工作室/server.mjs',       /* 工作台本体 */
  '工作室/prototype/index.html',
  ...(发布范围 === undefined ? [] : 安装范围)
]
function 查缺件(目录) {
  return 必需.filter((f) => !existsSync(path.join(目录, f)))
}

/* 工作台明确写入的用户目录/配置；只复制，不解析或输出内容。profile 外配置不在替换范围内。
   效果库 / 模板库 / 战斗包登记表的默认根分别是 工作室/data/effect-library.json、
   工作室/data/template-library.json、工作室/data/battle-pack-registry.json
   （server.mjs 的 EFFECT_AUTHOR_LIB / TPL_AUTHOR_LIB / T28登记表路径）。
   data/ 下其余文件（pokemon/、cultivation/ 等）是随版本更新的程序资源，不能整目录搬；
   ELECKOI_EFFECT_LIB / ELECKOI_TEMPLATE_LIB 覆盖到别处时不在 DEST 内，安装器原样不碰。 */
const 用户数据 = [
  '工作室/projects', '工作室/skins', '工作室/prefs.json', '工作室/ai.json',
  '工作室/data/effect-library.json', '工作室/data/template-library.json',
  '工作室/data/battle-pack-registry.json'
]
/* PC 瘦身安装包将重复的「插件/工作室」去重，安装时自动复用同级「../工作室」或 --root 指向的工作室目录；
   安卓/独立 .tgz 插件包仍自带 HERE/工作室，优先使用内置版。 */
const 内置工作室 = path.join(HERE, '工作室')
const 源工作室 = existsSync(path.join(内置工作室, 'server.mjs'))
  ? 内置工作室
  : ([工作室 ? path.resolve(工作室) : '', path.resolve(HERE, '..', '工作室')]
      .find(d => d && existsSync(path.join(d, 'server.mjs')) && existsSync(path.join(d, 'prototype', 'index.html'))) || 内置工作室)
function 取源路径(相) {
  if (相 === '工作室') return 源工作室
  if (相.startsWith('工作室/')) return path.join(源工作室, ...相.slice(4).split('/'))
  return path.join(HERE, ...相.split('/'))
}
function 递归复制跳过用户数据(源, 目标, 相对 = '') {
  const st = statSync(源)
  if (st.isDirectory()) {
    mkdirSync(目标, { recursive: true })
    for (const ent of readdirSync(源, { withFileTypes: true })) {
      const 相 = 相对 ? 相对 + '/' + ent.name : ent.name
      if (是用户数据(相)) continue
      const s = path.join(源, ent.name)
      const d = path.join(目标, ent.name)
      if (ent.isDirectory()) 递归复制跳过用户数据(s, d, 相)
      else if (ent.isFile()) { copyFileSync(s, d); 数一个() }
    }
  } else if (st.isFile()) {
    mkdirSync(path.dirname(目标), { recursive: true })
    copyFileSync(源, 目标)
    数一个()
  }
}
function 是用户数据(相对) {
  return 用户数据.some(p => 相对 === p || 相对.startsWith(p + '/'))
}
function 有未分类数据(目录, 相对 = '') {
  if (lstatSync(目录).isSymbolicLink()) return true
  for (const 名 of readdirSync(目录)) {
    const 相 = 相对 ? 相对 + '/' + 名 : 名
    const 旧路 = path.join(目录, 名)
    const st = lstatSync(旧路)
    // 已知用户数据也不能由「清理旧备份」删除：旧备份未参与本次迁移。
    if (是用户数据(相) || st.isSymbolicLink()) return true
    const 新路 = 取源路径(相)
    if (!existsSync(新路)) return true
    const 新 = lstatSync(新路)
    if (st.isDirectory()) {
      if (!新.isDirectory() || 有未分类数据(旧路, 相)) return true
    } else if (!st.isFile() || !新.isFile()) return true
  }
  return false
}
function 存在含链接(路) {
  try { lstatSync(路); return true } catch (e) { if (e.code === 'ENOENT') return false; throw e }
}
function 检查用户路径(相) {
  let 路 = DEST
  for (const 段 of ['', ...相.split('/')]) {
    if (段) 路 = path.join(路, 段)
    if (!存在含链接(路)) return
    if (lstatSync(路).isSymbolicLink()) throw new Error('用户数据路径含链接，未替换旧安装目录：' + 路)
  }
}
function 复制用户数据(源, 目标) {
  const st = lstatSync(源)
  // 普通复制不能精确保留链接/特殊文件；明确失败，旧目录保持原样，禁止静默漏项。
  if (st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) throw new Error('用户数据包含链接或特殊文件，未替换旧安装目录：' + 源)
  if (st.isDirectory()) {
    mkdirSync(目标, { recursive: true })
    for (const 名 of readdirSync(源)) 复制用户数据(path.join(源, 名), path.join(目标, 名))
  } else {
    mkdirSync(path.dirname(目标), { recursive: true })
    copyFileSync(源, 目标)
  }
}
function 有未知用户数据(目录, 相对 = '') {
  if (lstatSync(目录).isSymbolicLink()) return true
  for (const 名 of readdirSync(目录)) {
    const 相 = 相对 ? 相对 + '/' + 名 : 名
    if (是用户数据(相)) continue
    const 路 = path.join(目录, 名), st = lstatSync(路), 新路 = 取源路径(相)
    if (st.isSymbolicLink() || !existsSync(新路)) return true
    const 新 = lstatSync(新路)
    if (st.isDirectory()) { if (!新.isDirectory() || 有未知用户数据(路, 相)) return true }
    else if (!st.isFile() || !新.isFile()) return true
  }
  return false
}
const 父目录 = path.dirname(DEST)
const 戳 = Date.now() + '-' + process.pid
const 临时目录 = path.join(父目录, '.eleckoi-install-tmp-' + 戳)
let 备份目录 = path.join(父目录, NAME + '.bak-' + 戳)

/* 1) 建 node_modules（同级），顺手清掉上次留下的垃圾：
      · `.eleckoi-install-tmp-*`：上一轮复制到一半被打断的临时夹，**无条件删**；
      · `名字.bak-*`：上一轮装成功后没删掉的旧备份（ElecKoi 正开着会锁文件）。
        这个**不能无条件删** —— 万一上一轮「旧目录已改名成 .bak、临时夹还没改名成正式」
        那一瞬间崩了，`.bak` 就是**全世界唯一一份完整插件**，删了就真没了。
        所以只在「正式目录确实是完整的一份」时才清（`lib/` 存在且非空）。
        正式目录不完整而备份还在 → 不删，并且**说出来**（这是救命的那一份）。 */
try {
  mkdirSync(父目录, { recursive: true })
  let 正式是完整的 = false
  try {
    正式是完整的 = existsSync(path.join(DEST, 'lib')) && readdirSync(path.join(DEST, 'lib')).length > 0
  } catch (e) { 正式是完整的 = false }
  for (const x of readdirSync(父目录)) {
    if (x.indexOf('.eleckoi-install-tmp-') === 0) {
      try { rmSync(path.join(父目录, x), { recursive: true, force: true }) } catch (e) {}
      continue
    }
    if (x.indexOf(NAME + '.bak-') === 0) {
      const 旧备份 = path.join(父目录, x)
      if (有未分类数据(旧备份)) {
        // 永久脱离自动清理命名空间；以后发行包新增同名文件也不能将其重新归类删除。
        const 留存 = path.join(父目录, x.replace(NAME + '.bak-', NAME + '.user-backup-'))
        if (existsSync(留存)) throw new Error('用户备份目标已存在，停止清理：' + 留存)
        renameSync(旧备份, 留存)
        console.log('  ⚠ 旧备份含用户数据，已永久保留，没删：' + 留存)
      } else if (正式是完整的) {
        try { rmSync(旧备份, { recursive: true, force: true }) } catch (e) {}
      } else {
        console.log('  ⚠ 旧备份可能是唯一一份完整插件，没删：' + 旧备份)
      }
    }
  }
} catch (e) { 报错退出('准备 node_modules 目录', 父目录, e) }

/* 2) 复制到临时目录（此时**旧目录一点没动**） */
try {
  for (const f of 安装范围) {
    if (f === '工作室') {
      if (existsSync(源工作室)) 递归复制跳过用户数据(源工作室, path.join(临时目录, '工作室'), '工作室')
      continue
    }
    const s = path.join(HERE, f)
    if (f === 'lib' || existsSync(s)) 递归复制(s, path.join(临时目录, f))
  }
} catch (e) {
  try { rmSync(临时目录, { recursive: true, force: true }) } catch (e2) {}
  报错退出('复制插件文件', HERE + ' → ' + 临时目录, e)
}
/* 到这里旧目录仍然是完好的，临时目录已经齐了 */

/* 3) 换成正式目录之前，先在临时目录里自检 */
const 临时缺件 = 查缺件(临时目录)
if (临时缺件.length) {
  try { rmSync(临时目录, { recursive: true, force: true }) } catch (e) {}
  console.error('')
  console.error('✗ 安装失败 —— 卡在：装完自检（复制的文件不全）')
  console.error('  缺：' + 临时缺件.join('、'))
  console.error('  临时目录：' + 临时目录)
  console.error('  已装目录**没有被改动**，ElecKoi 那边还是原来那份。')
  console.error('  多半是 plugin/ 里本身就缺文件 —— 先跑 node build-plugin.mjs 重新生成。')
  process.exit(1)
}

/* 旧用户数据优先于发布包样例。只搬白名单里的工程 / 设置 / 效果库 / 模板库 /
   战斗包登记表，先完整复制到临时目录，成功才允许替换；data/ 下新版程序资源照发行包保留。 */
let 保留旧备份 = false
try {
  if (existsSync(DEST)) {
    保留旧备份 = 有未知用户数据(DEST)
    if (保留旧备份) 备份目录 = path.join(父目录, NAME + '.user-backup-' + 戳)
    for (const 相 of 用户数据) {
      const 源 = path.join(DEST, 相)
      检查用户路径(相)
      if (!存在含链接(源)) continue
      const 目标 = path.join(临时目录, 相)
      if (existsSync(目标)) rmSync(目标, { recursive: true, force: true })
      复制用户数据(源, 目标)
    }
  }
} catch (e) {
  try { rmSync(临时目录, { recursive: true, force: true }) } catch (e2) {}
  报错退出('保留工作台用户数据', DEST, e)
}
/* 4) 换名替换：旧目录 → .bak，临时目录 → 正式；任何一步失败都改回来 */
let 旧目录已挪走 = false
try {
  if (existsSync(DEST)) {
    renameSync(DEST, 备份目录)
    旧目录已挪走 = true
  }
  if (process.env.ELECKOI_INSTALL_FAULT === 'replace') throw new Error('注入故障：旧目录换名后失败')
  renameSync(临时目录, DEST)
} catch (e) {
  let 回滚ok = true
  if (旧目录已挪走) {
    try {
      if (existsSync(DEST)) rmSync(DEST, { recursive: true, force: true })
      renameSync(备份目录, DEST)
    } catch (e2) { 回滚ok = false }
  }
  try { rmSync(临时目录, { recursive: true, force: true }) } catch (e2) {}
  console.error('')
  console.error('✗ 安装失败 —— 卡在：把新目录换成正式目录')
  console.error('  目标：' + DEST)
  console.error('  原始错误：' + ((e && (e.code ? e.code + ' ' : '') + (e.message || String(e))) || '(没有错误信息)'))
  if (回滚ok) console.error('  已回滚，旧目录原样还在（ElecKoi 那边不受影响）。')
  else console.error('  ⚠ 回滚也失败了！旧目录留在：' + 备份目录 + ' —— 请手工把它改回 ' + DEST)
  process.exit(1)
}
const 有备份 = 旧目录已挪走

/* 5) 写 package.json（先备份）。写坏了就把插件目录也回滚回去，别留一半。 */
const 配置备份 = PKG + '.bak-' + 戳
try {
  copyFileSync(PKG, 配置备份)
  if (process.env.ELECKOI_INSTALL_FAULT === 'package') throw new Error('注入故障：写profile配置前失败')
  writeFileSync(PKG, JSON.stringify(j, null, 2) + '\n', 'utf8')
  if (process.env.ELECKOI_INSTALL_FAULT === 'package-after-write') throw new Error('注入故障：profile配置写入后失败')
} catch (e) {
  let 目录已恢复 = false, 配置已恢复 = false
  try {
    rmSync(DEST, { recursive: true, force: true })
    if (有备份) renameSync(备份目录, DEST)
    目录已恢复 = true
  } catch (e2) {}
  try { writeFileSync(PKG, 原文, 'utf8'); 配置已恢复 = true } catch (e2) {}
  console.error('')
  console.error('✗ 安装失败 —— 卡在：写 profile 的 package.json')
  console.error('  路径：' + PKG)
  console.error('  原始错误：' + ((e && (e.code ? e.code + ' ' : '') + (e.message || String(e))) || '(没有错误信息)'))
  console.error(目录已恢复 ? (有备份 ? '  插件目录已回滚成装之前的那份。' : '  插件目录已撤掉。') : '  ⚠ 插件目录回滚失败，旧目录备份：' + 备份目录)
  console.error(配置已恢复 ? '  profile配置已回滚成原文。' : '  ⚠ profile配置恢复失败，原始备份：' + 配置备份)
  process.exit(1)
}

/* 6) 落到正式目录上再查一遍（防御：万一 rename 之后出事） */
const 缺件 = 查缺件(DEST)
if (缺件.length) {
  console.error('')
  console.error('✗ 安装失败 —— 卡在：装完自检')
  console.error('  缺：' + 缺件.join('、'))
  console.error('  目录：' + DEST)
  console.error('  插件现在是残缺的。**别重启 ElecKoi**；')
  if (有备份) console.error('  装之前的那份还留着：' + 备份目录)
  process.exit(1)
}

/* 7) 成功了才删 .bak（删不掉只是留个垃圾，不算失败）
      删不掉最常见的原因是 **ElecKoi 正开着**，插件文件被锁。不用管：
      下一次安装开头会再清一遍（那条只在「正式目录完整」时才删，见第 1 步）。 */
if (有备份 && 保留旧备份) {
  console.log('  ⚠ 旧目录含未分类用户数据，整份备份已保留，不会自动删除：')
  console.log('    ' + 备份目录)
} else if (有备份) {
  try { rmSync(备份目录, { recursive: true, force: true }) } catch (e) {
    console.log('  ⚠ 旧的备份目录这次没删掉（多半是 ElecKoi 正开着、文件被锁）')
    console.log('    不影响使用；下次安装会自动清。想现在删就关掉 ElecKoi 再删这个目录：')
    console.log('    ' + 备份目录)
  }
}

console.log('')
console.log('装好了。')
console.log('')
console.log('================ 最后一步 ================')
console.log('')
/* ---- 顺手写配置（严禁把 Temp / 压缩软件临时预览目录写进 root，防止清理丢卡） ---- */
function 是临时解压目录(r) {
  const s = String(r || '').replace(/\//g, '\\')
  if (!s) return false
  return /\\AppData\\Local\\Temp\\/i.test(s)
    || /360zip\$Temp|Rar\$|7zO[0-9A-Fa-f]+|WinRAR|Bandizip\\Temp|\\Temp\\pk\d+/i.test(s)
}
const CFG = path.join(path.dirname(path.dirname(PROFILE)), 'eleckoi-card-runtime.json')
if (工作室 || existsSync(CFG)) {
  try {
    let 旧 = null
    try { 旧 = JSON.parse(readFileSync(CFG, 'utf8')) } catch (e) {}
    const 传入是临时 = 工作室 && 是临时解压目录(工作室)
    const 旧是临时 = 旧 && typeof 旧.root === 'string' && 是临时解压目录(旧.root)
    let 安全根 = 传入是临时 ? '' : (工作室 || (旧 && !旧是临时 ? 旧.root : '') || '')
    if (传入是临时) {
      console.log('⚠️  检测到你在压缩软件临时目录中直接运行安装（' + 工作室 + '）')
      console.log('   已自动改用插件自带的持久工作室目录（root 置空），防止临时文件清理导致丢卡。')
    } else if (旧是临时 && !工作室) {
      console.log('⚠️  检测到旧配置指向临时目录（' + 旧.root + '），已自动清理为插件自带持久工作室目录。')
    }
    /* **合并不覆盖** —— 人家可能已经配好了 byCharacter。
       整个覆盖会把那些映射冲掉，表现是「玩 A 卡却读了 B 卡的设定」，而且不报错。 */
    const 新配 = Object.assign({}, 旧 || {}, {
      root: 安全根,
      strict: true,
      studio: Object.assign({ autoStart: true, openBrowser: false, port: 7317, maxRestarts: 3 }, (旧 && 旧.studio) || {})
    })
    if (!新配.project && 安全根) {
      let 挑 = ''
      try {
        const ps = readdirSync(path.join(安全根, 'projects'))
        挑 = ps.filter(function (x) { return existsSync(path.join(安全根, 'projects', x, 'vault', 'card.json')) })[0] || ps[0] || ''
      } catch (e) {}
      新配.project = 挑
    }
    writeFileSync(CFG, JSON.stringify(新配, null, 2) + '\n', 'utf8')
    console.log('配置写好了：' + CFG)
    console.log('   工作室目录：' + (安全根 || '（自动使用插件自带持久工作室目录）'))
    console.log('   默认工程：' + (新配.project || '(自动选择)'))
  } catch (e) {
    console.error('')
    console.error('✗ 插件装好了，但**写配置失败** —— 卡在：写 ' + CFG)
    console.error('  原始错误：' + ((e && (e.code ? e.code + ' ' : '') + (e.message || String(e))) || '(没有错误信息)'))
    console.error('  插件本身是好的；配置请手工填：{ "root": "", "project": "", "strict": true }')
    process.exit(1)
  }
} else {
  console.log('**还差一步：写配置文件**')
  console.log('   ' + CFG)
  console.log('')
  console.log('   { "root": "", "project": "", "strict": true }')
}
console.log('')
console.log('然后【重启 ElecKoi】。')
