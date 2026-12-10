/* ============================================================
   pack.mjs · 打成一个别人能装的包
   ------------------------------------------------------------
   用户：「检查各个部分，检查bug，没问题后打包整理成别人可以安装
          的插件文件。」「插件文件用 exe 的格式」

   产物：
     dist/ElecKoi卡制作器/           文件夹版（看得见里面是什么）
     dist/ElecKoi卡制作器-安装.exe    单文件版（双击就解压+安装）

   exe 是 C# 现编译的（Windows 自带 csc，不用装东西）。
   源码在 tools/*.cs，用 UTF-8 读写 —— **不能用 PowerShell 直接改**。
   ============================================================ */

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, statSync, copyFileSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { 建包 } from './lib-zip.mjs'
import { 贴负载, 验证单文件 } from './lib-exe.mjs'
import { collectServerDependencies } from './tools/服务器依赖.mjs'
import { 工作室导出资源 } from './tools/工作室导出资源.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(ROOT, 'dist')
const 名 = 'ElecKoi卡制作器'
/* **版本号也是文件名的名字的一部分。**
   用户要「在压缩包外面标注好版本号和名字」—— 别人在 QQ 群里一眼就能看出
   这是哪一版，不用先下载再打开看。
   注意：**压缩包里面那一层文件夹名不能加版本号** ——
   exe-install.cs 里 `Path.Combine(dir, "ElecKoi卡制作器", "安装.exe")` 是写死的。 */
const 版本 = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version
const 带版本 = 名 + '-v' + 版本
const OUT = path.join(DIST, 带版本)
const BUILD = path.join(DIST, '.build')

const 说 = (s) => console.log(s)

/* ---------- ① 清场 ---------- */
rmSync(OUT, { recursive: true, force: true })
rmSync(BUILD, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
mkdirSync(BUILD, { recursive: true })

/* ---------- ② 拷工作室 ---------- */
const 工 = path.join(OUT, '工作室')
mkdirSync(工, { recursive: true })
// 服务端版本从工作室根 package.json 读取，不能只让安装 EXE 带版本。
copyFileSync(path.join(ROOT, 'package.json'), path.join(工, 'package.json'))
/* ============================================================
   **server.mjs 引了哪些同目录的模块，这里就得跟着拷。**
   ------------------------------------------------------------
   踩过的：把「读酒馆卡」那几个函数搬去 `酒馆读卡.mjs` 之后，
   server.mjs 顶上多了一句 import —— 而这里只拷了它自己。
   后果是**别人装完打开工作室，起不来**（ERR_MODULE_NOT_FOUND）。
   （`startup-selftest.mjs` 里的最小仓库也踩了同一个坑，两边一起补的。）

   从实际静态 import 递归收集，包含跨目录与传递依赖。
   ============================================================ */
const 服务器模块 = collectServerDependencies(ROOT)
copyFileSync(path.join(ROOT, 'image-reply.mjs'), path.join(工, 'image-reply.mjs'))
for (const f of 服务器模块) {
  const p = path.join(ROOT, f)
  if (!existsSync(p)) { console.error('✗ 少了一个服务器模块：' + f); process.exit(1) }
  mkdirSync(path.dirname(path.join(工, f)), { recursive: true })
  copyFileSync(p, path.join(工, f))
}
/* **不带 seed.json。** 它原来是「首次运行灌进去的示例卡」——
   现在首次运行建的是一张空卡（server.mjs 的 bootstrapIfEmpty），
   这个文件运行时没人读了。留着的话：包里带一份 16 条「星尘物语」的正文，
   而那是作者不该看见的东西。 */
/* ============================================================
   **带上给 AI 看的那几份说明书。**
   ------------------------------------------------------------
   用户要求：「打包里面要有 ai 转换卡、制作卡等等详细说明，
   把遇到的所有有关问题和解决手段都放进去，当作下一次 ai 制作的参考。」

   放哪儿：和「傻瓜教程」并列，一份一个名字，谁都一眼知道该看哪个 ——

     AI制卡说明书.md    **制作**新卡（从零做/大改）怎么写
     制卡问题详录.md     **转换**别人的卡会踩的坑，一条一条带「怎么查出来的」
     给下一个AI.md      **接手顺序**：先读哪几页、按症状去哪儿查
     制卡避坑.md        做卡时最容易做错的（简短版）

   为什么要打进包里：帮作者做卡的往往是**另一个 AI**，
   而它打开的是解压出来的那个文件夹 —— 根目录的文档它看不见。
   ============================================================ */
for (const f of ['傻瓜教程.md', 'AI制卡说明书.md', '制卡避坑.md',
  '制卡问题详录.md', '给下一个AI.md', '给ElecKoi开发者的反馈.md',
   'galgame一句话制卡·AI作业手册.md', 'galgame面板制作教程.md',
   '制卡说明书.md', '分卡型制卡流程.md', '前端美化制作流程.md', '战斗模组分步制作流程.md', '跑团模组制作指南.md',
   '剧情变量分类与演出对照.md', '剧情交付、同行与程序演出.md', '开放世界制卡流程.md',
   '世界构筑与多AI协作制卡流程.md',
   'skills/eleckoi-world-architect/SKILL.md',
   'skills/pokemon-card-architect/SKILL.md',
   'skills/galgame-anime-architect/SKILL.md',
   'skills/trpg-card-architect/SKILL.md',
   'skills/galgame-anime-architect/references/anime-character-archetypes.md',
   'skills/galgame-anime-architect/references/anime-galgame-patterns.md',
   'skills/living-character-narrative/SKILL.md',
   'skills/living-character-narrative/references/author-benchmarks.md',
   'skills/pure-instrumental-bgm/SKILL.md']) {
  const p = path.join(ROOT, f)
  if (!existsSync(p)) { console.error('✗ 少了一份文档：' + f); process.exit(1) }
  mkdirSync(path.dirname(path.join(工, f)), { recursive: true })
  copyFileSync(p, path.join(工, f))
}
const 原P = path.join(ROOT, 'prototype')
const 新P = path.join(工, 'prototype')
mkdirSync(新P, { recursive: true })
let 拷了几 = 0
/* ============================================================
   **必须递归。**（2026-10-22 夜）
   ------------------------------------------------------------
   这里以前只拷 `prototype/` **顶层**，`data/` 子目录整个漏掉 ——
   而 index.html 引了 9 个 `data/pk-*.js`，所以别人拿到手的包
   **打开就是白屏**（`packcheck` 的「工作室缺这些文件」就是这条）。

   为什么以前没发现：打包只在发版时跑，开发机上一切正常；
   而 `packcheck` 那条判据一直红着被当成「老包已知」。
   **「已知」不等于「不会伤人」。**

   后缀白名单和 `build-plugin.mjs` 的 `收集原型` 保持一致 ——
   两处各写一份，迟早分叉（这次就是）。
   排除 `__ele`（运行时缓存）与 `shot-*.png`（截图）。
   ============================================================ */
const 原型后缀 = /\.(js|mjs|css|html|json|md|txt|py|bat|svg|woff2?|ttf|otf|png|jpg|jpeg|gif|webp|mp3|ogg|wav|mp4|webm)$/i
const 收原型 = (目录, 相) => {
  for (const e of readdirSync(目录, { withFileTypes: true })) {
    if (e.name === '__ele') continue
    if (/^shot-/.test(e.name)) continue
    const 全 = path.join(目录, e.name)
    const 相对 = 相 ? 相 + '/' + e.name : e.name
    if (e.isDirectory()) { 收原型(全, 相对); continue }
    if (!原型后缀.test(e.name)) continue
    mkdirSync(path.dirname(path.join(新P, 相对)), { recursive: true })
    copyFileSync(全, path.join(新P, 相对))
    拷了几++
  }
}
收原型(原P, '')
// 作者一键制卡读取运行时生成的 Gal 提示词。
const Gal提示词 = 'galgame提示词.txt'
copyFileSync(path.join(原P, Gal提示词), path.join(新P, Gal提示词))
拷了几++
const 导出资源 = 工作室导出资源(ROOT)
for (const [source, target] of [...导出资源.galgame件, ...导出资源.总页件]) {
  mkdirSync(path.dirname(path.join(工, target)), { recursive: true })
  copyFileSync(path.join(ROOT, source), path.join(工, target))
}
说('工作室：prototype ' + 拷了几 + ' 个文件 + server.mjs + ' + 服务器模块.length + ' 个模块')
mkdirSync(path.join(工, 'projects'), { recursive: true })

/* ---------- ④ 带上那 4 张默认皮肤图 ---------- */
/* **用户说「把那四张图片上传作为默认图片」—— 那就必须随包发。**
   不带的话，别人装完打开外观页，四个格子全是「还没放图」。 */
const 原S = path.join(ROOT, 'skins')
const 新S = path.join(工, 'skins')
if (existsSync(原S)) {
  mkdirSync(新S, { recursive: true })
  let 皮肤数 = 0
  for (const f of readdirSync(原S)) {
    /* 只带内置那四张（1…4）和那张表。**作者自己传的不带** ——
       那是他的东西，不该跟着包发给别人。 */
    if (!/^[1-4]\.(png|jpg|jpeg|webp|gif)$/i.test(f)) continue
    copyFileSync(path.join(原S, f), path.join(新S, f))
    皮肤数++
  }
  说('默认皮肤：' + 皮肤数 + ' 张')
}

/* ---------- ③ 拷插件 ---------- */
const 插 = path.join(OUT, '插件')
/* 运行期作者数据不随包分发：battle-pack-registry.json 由 T-28 在作者本机生成，
   template-library.json / effect-library.json 同属作者级库。和安装器的
   「用户数据」白名单同一口径 —— 安装时保留，发布包里不带。 */
/* PC 安装包同级目录已包含完整「工作室/」，install.mjs 安装时自动复用同级工作室，
   不再在「插件/工作室/」重复打包第二份（直省 50% 体积；安卓/独立 .tgz 仍完整自带）。 */
const 不随包分发 = new Set([
  '工作室',
  '工作室/data/battle-pack-registry.json',
  '工作室/data/template-library.json',
  '工作室/data/effect-library.json',
])
const 深拷 = (从, 到, 相对 = '') => {
  mkdirSync(到, { recursive: true })
  for (const f of readdirSync(从)) {
    const 相 = 相对 ? 相对 + '/' + f : f
    if (不随包分发.has(相)) continue
    const p = path.join(从, f)
    if (statSync(p).isDirectory()) { 深拷(p, path.join(到, f), 相); continue }
    copyFileSync(p, path.join(到, f))
  }
}
深拷(path.join(ROOT, 'plugin'), 插)
说('插件：' + readdirSync(插).length + ' 项')

/* ---------- ④ 写文档 ---------- */
writeFileSync(path.join(OUT, '先看我.md'), 先看(), 'utf8')
writeFileSync(path.join(OUT, '使用说明.md'), 说明(), 'utf8')
说('文档写好了')

function 先看 () {
  return [
    '# 先看我',
    '',
    '## 怎么装',
    '',
    '    ① 把整个文件夹解压到任意位置（桌面、D 盘都行）',
    '    ② 双击「安装.exe」',
    '    ③ 等它跑完，看到「装完了」',
    '    ④ 重启 ElecKoi',
    '',
    '**完事。** 之后启动 ElecKoi，**左边那列图标的最下面**会多一个蓝色的「做卡」，',
    '点它就打开做卡界面。（不点就不弹浏览器 —— 想玩游戏就玩游戏。）',
    '',
    '## 包里有什么',
    '',
    '| 文件 | 干什么的 |',
    '|---|---|',
    '| **安装.exe** | **双击这个** |',
    '| **做卡.exe** | 不想装插件时，双击这个也能做卡 |',
    '| **卸载.exe** | 不想要了就双击这个 |',
    '| **使用说明.md** | 详细的（**出问题了看这份**） |',
    '| **工作室/** | 写卡工作台本体。**你的卡就存在这里面** |',
    '| └ 傻瓜教程.md | **做卡从零开始 —— 第一次做卡看这份** |',
    '| └ 给下一个AI.md | **让 AI 帮你做卡 —— 把这一份发给它**（接手顺序 + 按症状怎么查）|',
    '| └ AI制卡说明书.md | 做一张新卡怎么写（给人看也能看懂）|',
    '| └ [制卡说明书.md](工作室/制卡说明书.md) | 按卡型、界面美化和战斗模组分别打开制作教程 |',
    '| └ 制卡问题详录.md | 转换别人的卡会踩的坑，一条一条写清了「怎么发现的」|',
    '| **插件/** | ElecKoi 插件（安装的时候用） |',
    '',
    '## 三件事记住就行',
    '',
    '1. **做卡界面在浏览器里**，不在 ElecKoi 窗口里',
    '2. **带「可不用」标签的格子都能空着**',
    '3. **十有八九选「提到才想起来」**，别什么都设成常驻',
    '',
    '## 想让 AI 帮你做卡',
    '',
    '把这一句连同 `工作室/给下一个AI.md` 一起发过去：',
    '',
    '    照「给下一个AI.md」做。源卡在 <路径>，做完放 <路径>。',
    '',
    '它自己会知道先读哪几页、按什么顺序跑、检查怎么过。',
    '**别只说「帮我转这张卡」** —— 那样它会把作者的界面重写一遍。',
    '',
    '## 要先装 Node.js',
    '',
    '工作台是用 Node 跑的。去 https://nodejs.org 下那个「LTS」版，',
    '一路下一步。装完**重启一下电脑**，再双击「安装.exe」。',
    '',
    '没装的话「安装.exe」会告诉你去哪儿下，**不会闪一下就没**。',
    ''
  ].join('\n')
}

function 说明 () {
  return [
    '# ElecKoi 卡制作器 · 使用说明',
    '',
    '## 装：解压，双击，重启',
    '',
    '    ① 解压到任意位置（桌面、D 盘都行）',
    '    ② 双击「安装.exe」',
    '    ③ 等它跑完，看到「装完了」',
    '    ④ 重启 ElecKoi',
    '',
    '## 装完怎么用（ElecKoi 0.3.9）',
    '',
    'PC 工作区：',
    '',
    '    ① 启动 ElecKoi，打开工作区',
    '    ② 在左侧栏「新会话」和「工作区」之间找到「做卡」/制卡器',
    '    ③ 点它 → 浏览器弹出做卡界面',
    '    ④ 关掉 ElecKoi → 工作台跟着关',
    '',
    '安卓：',
    '',
    '    ① 打开 ElecKoi 的产品导航',
    '    ② 在导航里点「做卡」/制卡器',
    '    ③ 进入同一个工作台；公共素材库与本卡素材的规则和 PC 相同',
    '',
    '## 素材库怎么分',
    '',
    '- **公共素材库**：所有卡共用，按分类找素材；在这里整理分类不会自动改任何卡。',
    '- **本卡素材**：只属于当前工程；从公共库选入后，在本卡改名、绑定或删除，不影响其他卡。',
    '- **现代校园组**：内置的现代校园题材分类（通用、校园、四季自然、现代城镇、体育训练、校园配乐）与晴窗示例包。创建卡或选择 Galgame 玩法不会自动把整组塞进卡。',
    '- **作者自定义包**：作者自己新建的分类，可改名、增删成员、跨分类复用；只保存组织关系，同样不会自动进卡。',
    '- 分类整组「全部添加到本卡」只在 Galgame 制作流程开放；普通 / 战斗卡按模板槽位单选。已有素材会标成复用，不会重复复制。',
    '',
    '## 出问题了',
    '',
    '| 现象 | 怎么办 |',
    '|---|---|',
    '| 双击安装.exe 闪一下就没了 | 没装 Node.js。去 nodejs.org 装 LTS 版 |',
    '| 重启了还是没那个按钮 | 关掉 ElecKoi 再开一次。还不行就再双击一次安装.exe |',
    '| 点按钮没反应 | 看 ElecKoi 的日志里有没有「[工作台]」。工作台起不来不影响卡本身 |',
    '| 弹「找不到应用程序」 | **你系统的默认浏览器坏了**（记录指向一个不存在的程序）——',
    '变通：日志里会写它挑中了哪个浏览器。想固定用某个，配置文件里写',
    '`"studio": { "browser": "那个浏览器的完整路径" }` |',
    '| 做卡界面打不开 | 用「做卡.exe」直接起，它会把原因打在窗口里 |',
    '| 界面上的东西点了没反应 | 先按 F5 刷新。还不行就说一声 |',
    '',
    '## 你的东西都在哪',
    '',
    '    工作室/projects/<工程名>/vault/    ← 卡在这里（一条设定一个 .md 文件）',
    '    工作室/skins/                      ← 你放进去的皮肤图',
    '    工作室/prefs.json                  ← 外观设置（主题、字号）',
    '',
    '**想备份就整个拷走「工作室」文件夹。**',
    ''
  ].join('\n')
}

/* ---------- ⑤ 编译三个 exe ---------- */
/* **源码不能有非 ASCII 的问题**：tools/*.cs 是 UTF-8，
   这里用 Get-Content -Raw -Encoding UTF8 读 —— PS 5.1 默认按 ANSI 读，
   那样中文会全变乱码（这个坑项目里踩过）。 */
const 共用源 = readFileSync(path.join(ROOT, 'tools', 'exe-shared.cs'), 'utf8')

/* ============================================================
   **编译前先塞一段程序集元数据 —— 让 exe 有版本号。**
   ------------------------------------------------------------
   用户报的：右键安装包 → 属性 → 详细信息，版本是 `0.0.0.0`。
   发给别人的东西顶着 0.0.0.0 不好看，也没法一眼认出是哪一版。

   `Add-Type` 默认不写这些（它只管编译，不管元数据），
   但**认 assembly 属性** —— 实测 `-OutputAssembly` 编出来的 exe，
   FileVersion / ProductVersion / ProductName 都会照属性写。

   版本号从 `package.json` 现读 —— 单一来源，不做第二份。
   ============================================================ */
const 版本段 = function (名子) {
  const 四段 = /^\d+\.\d+\.\d+$/.test(版本) ? (版本 + '.0') : 版本
  return [
    /* **别再写 `using System.Reflection;`** —— exe-shared.cs 里那行
       就在标记上面。两处都写会报「命名空间 System.Reflection 已存在」。 */
    '[assembly: AssemblyVersion("' + 四段 + '")]',
    '[assembly: AssemblyFileVersion("' + 四段 + '")]',
    '[assembly: AssemblyInformationalVersion("' + 版本 + '")]',
    '[assembly: AssemblyProduct("ElecKoi 卡制作器")]',
    '[assembly: AssemblyTitle("' + 名子 + '")]',
    '[assembly: AssemblyDescription("一个工程 = 一张卡")]',
    '[assembly: AssemblyCompany("tp321546")]',
    '[assembly: AssemblyCopyright("Copyright (c) 2026 tp321546")]',
    ''
  ].join(String.fromCharCode(10))
}

function 编译 (入口, 出exe, 名子) {
  /* **替换标记，不是拼在最前面。**
     C# 要求所有 `using` 排在 assembly 属性之前 ——
     拼在最前面会报「using 子句必须位于…之前」。 */
  const 标 = '/* __版本属性__ */'
  if (共用源.indexOf(标) < 0) throw new Error('exe-shared.cs 里的版本标记没了 —— 编出来的 exe 会没有版本号')
  const 共用 = 共用源.split(标).join(版本段(名子))
  const 源 = 共用 + '\n' + readFileSync(path.join(ROOT, 'tools', 入口), 'utf8')
  const cs = path.join(BUILD, 名子 + '.cs')
  writeFileSync(cs, 源, 'utf8')
  if (existsSync(出exe)) rmSync(出exe, { force: true })
  const 令 = "Add-Type -TypeDefinition (Get-Content -Raw -Encoding UTF8 '" + cs +
    "') -OutputAssembly '" + 出exe + "' -OutputType ConsoleApplication -ErrorAction Stop"
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 令],
    { encoding: 'utf8', windowsHide: true, timeout: 180000 })
  if (!existsSync(出exe)) {
    throw new Error(名子 + ' 编译失败：' + String((r.stdout || '') + (r.stderr || '')).trim().slice(0, 800))
  }
  return statSync(出exe).size
}

const 三个 = []
三个.push(['安装.exe', 编译('exe-install.cs', path.join(OUT, '安装.exe'), '安装')])
三个.push(['做卡.exe', 编译('exe-start.cs', path.join(OUT, '做卡.exe'), '做卡')])
三个.push(['卸载.exe', 编译('exe-uninstall.cs', path.join(OUT, '卸载.exe'), '卸载')])
三个.forEach((x) => 说('  ' + String(x[0]).padEnd(12) + Math.round(Number(x[1]) / 1024) + ' KB'))

/* ---------- ⑥ 打 zip ---------- */
const 条 = []
const 收 = (d, 相) => {
  for (const f of readdirSync(d)) {
    const p = path.join(d, f)
    if (statSync(p).isDirectory()) { 收(p, 相 + f + '/'); continue }
    条.push({ 名: 名 + '/' + 相 + f, 据: readFileSync(p) })
  }
}
收(OUT, '')
const zip = 建包(条, { 压缩: true })
const zip路 = path.join(DIST, 带版本 + '.zip')
writeFileSync(zip路, zip)
说('')
说('文件夹版：' + zip路)
说('  ' + 条.length + ' 个文件，' + (zip.length / 1024 / 1024).toFixed(1) + ' MB')

/* ---------- ⑦ 单文件版 ---------- */
/* **每次都用这一次刚编译出来的「安装.exe」+ 这一次刚打出来的 zip 重新拼。**
   ① 模板 exe：上面 ⑤ 每次都 rmSync + 重新 csc 编译，不读上一次的 exe；
   ② 尾巴：lib-exe.贴负载() 按 模板 + PKPAYLOAD1 + int32LE(zip.length) + zip
      重写一遍（长度是这一次 zip.length，不是沿用旧的）；
   ③ 写完立刻**读回来校验**：找回的负载必须和 zip 逐字节一致、且长度字段
      正好接到文件尾 —— 对不上就删掉产物并报错，绝不把坏包留在 dist。 */
const 安装exe = readFileSync(path.join(OUT, '安装.exe'))
if (安装exe.length < 2000 || 安装exe[0] !== 0x4d || 安装exe[1] !== 0x5a) {
  throw new Error('单文件版：模板不是刚编译出来的真 PE —— 拒绝拼包（' + 安装exe.length + ' 字节）')
}
const 单 = 贴负载(安装exe, zip)
const 单路 = path.join(DIST, 带版本 + '-安装.exe')
writeFileSync(单路, 单)
const 读回 = readFileSync(单路)
const 验 = 验证单文件(读回, zip)
if (!验.ok) {
  try { rmSync(单路, { force: true }) } catch (e) {}
  throw new Error('单文件版写完校验失败：' + 验.错误.join('；') + '（产物已删除）')
}
const 单sha = createHash('sha256').update(读回).digest('hex')
说('')
说('单文件版：' + 单路)
说('  ' + (单.length / 1024 / 1024).toFixed(1) + ' MB　（就发这一个文件给人）')
说('  负载 ' + 验.长度 + ' 字节 · 模板 ' + 安装exe.length + ' 字节 · 校验通过 · sha256 ' + 单sha.slice(0, 16) + '…')

rmSync(BUILD, { recursive: true, force: true })
说('')
说('好了。')
