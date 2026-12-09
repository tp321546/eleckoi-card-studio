#!/usr/bin/env node
/* ============================================================
   build-plugin.mjs · 把共享引擎同步进插件
   ------------------------------------------------------------
   插件和制作器必须用**同一份**计算逻辑。
   这里做单向同步：prototype/engine.js  →  plugin/lib/engine.js
   加 --check 只检查不写，用来在自检里防漂移。

   **说明书也一起管**：正本在 plugin/AI制卡说明书.md（跟着插件走），
   同步一份到工作室根目录 —— 帮作者做卡的 AI 往往是打开工作室目录干活的，
   根目录没有的话它看不见。AGENTS.md 同理。
   ============================================================ */
import { 工作室导出资源 } from './tools/工作室导出资源.mjs'
import { collectServerDependencies } from './tools/服务器依赖.mjs'
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, readdirSync, rmSync, copyFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
/* Q116：版本戳是**算出来的**，不再手写（详见 tools/刷版本号.mjs 开头那段） */
import { 算戳, 换戳, 校对, 取戳们 } from './tools/刷版本号.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = join(HERE, 'prototype', 'engine.js')
const DST = join(HERE, 'plugin', 'lib', 'engine.js')
const CHECK = process.argv.includes('--check')

/* ============================================================
   **只许在仓库根目录跑。**
   ------------------------------------------------------------
   `plugin/工作室/build-plugin.mjs` 是打包副本，它的 `HERE` 指向它自己
   → 在那儿跑 `--check` 会把 `plugin/工作室/plugin/` 当源头，刷出
   「缺 N 份文件」的假警报（文件其实全在），而人一看就以为工程坏了。

   守卫要硬：注释会被跳过，退出码不会。对 `--check` 与正常构建都拦 ——
   在副本里构建同样是错的，没必要留口子。
   ============================================================ */
if (HERE.includes('plugin') && HERE.includes('工作室')) {
  console.error('✗ 这是 plugin/工作室/ 里的打包副本，别在这儿跑。请在仓库根目录执行：node build-plugin.mjs --check')
  process.exit(1)
}

/* --force：**明确**说「就用 plugin 那份盖掉根目录那份」。 */
// Regenerate before version stamping and copying. --check must never repair files.
execFileSync(process.execPath,[join(HERE,'tools','生成战斗运行时.mjs'),...(CHECK?['--check']:[])],{cwd:HERE,stdio:'inherit',windowsHide:true})
execFileSync(process.execPath,[join(HERE,'tools','生成TRPG运行时.mjs'),...(CHECK?['--check']:[])],{cwd:HERE,stdio:'inherit',windowsHide:true})
const FORCE = process.argv.includes('--force')
let 坏 = false
const 被拦 = []   /* 因为根目录那份更新而没敢覆盖的文档 */

/* ============================================================
   **先刷版本戳**（Q116 · 2026-10-31）
   ------------------------------------------------------------
   `?v=` 原来靠手写：改完 js 忘了改，浏览器用缓存那份 —— 界面一点没变，还不报错。
   现在在**打包这一步**统一刷成「prototype 下所有 .js 的内容哈希」：
   改了任何一只 js，戳就变；没改，戳不变（不会每次 build 都产生 diff）。

   为什么放在 build 而不是起服务时：用户（ElecKoi）加载的是 `plugin/工作室/`
   那份，而它是 build 复制过去的 —— 只要复制前刷好，源和镜像就一致。
   `--check` 只核对、不改文件（否则「检查」会偷偷改源码）。
   ============================================================ */
{
  const 戳 = 算戳()
  const 页面 = join(HERE, 'prototype', 'index.html')
  const 原 = readFileSync(页面, 'utf8')
  const 错 = 校对(原, 戳)
  if (!错.length) {
    if (CHECK) console.log('✓ 版本戳是最新的（?v=' + 戳 + ' · ' + 取戳们(原).length + ' 种取值）')
  } else if (CHECK) {
    console.log('✗ 版本戳过期：页面里写着 ' + 错.map((x) => x.写的).join(' / ') + '，内容算出来应为 ' + 戳)
    坏 = true
  } else {
    const { 文, 处数 } = 换戳(原, 戳)
    writeFileSync(页面, 文, 'utf8')
    console.log('✓ 版本戳 ' + 错.map((x) => x.写的).join('/') + ' → ' + 戳 + '（' + 处数 + ' 处）')
  }
}

const src = readFileSync(SRC, 'utf8')
const banner = '/* 自动同步自 prototype/engine.js —— 别直接改这个文件，改那个再跑 build-plugin.mjs */\n'
const want = banner + src

if (CHECK) {
  const cur = existsSync(DST) ? readFileSync(DST, 'utf8') : ''
  if (cur !== want) {
    console.log('✗ 插件的 engine.js 和制作器的对不上了 —— 跑一下 node build-plugin.mjs')
    坏 = true
  } else {
    console.log('✓ 引擎同步正常（' + src.length + ' 字节）')
  }
} else {
  mkdirSync(dirname(DST), { recursive: true })
  writeFileSync(DST, want, 'utf8')
  console.log('✓ 已同步 prototype/engine.js → plugin/lib/engine.js（' + src.length + ' 字节）')
}

/* 说明书：plugin/ 是正本，根目录是副本 */
/* ============================================================
   **正本在 plugin/，根目录是副本。**
   ------------------------------------------------------------
   帮作者做卡的 AI 往往是打开**工作室目录**干活的，根目录没有的话它看不见；
   而跟着插件走的那份是正本（插件单独分发时也得是新的）。

   原来只列了 `AI制卡说明书.md` 和 `AGENTS.md` —— 结果 `制卡避坑.md`
   两份慢慢漂开了（根目录那份停在 8283 字节，插件那份已经 9908 字节）。
   **漏在清单外 = 迟早对不上**，所以补进来。
   ============================================================ */
const 公开作者流程 = [
  '分卡型制卡流程.md', '前端美化制作流程.md', '战斗模组分步制作流程.md', '跑团模组制作指南.md',
  '剧情变量分类与演出对照.md', '剧情交付、同行与程序演出.md', '开放世界制卡流程.md',
  '世界构筑与多AI协作制卡流程.md',
]
for (const f of ['AI制卡说明书.md', '制卡说明书.md', 'AGENTS.md', '制卡避坑.md', '更新日志.md',
  '插件说明.md', '傻瓜教程.md',
  /* **检查清单也要跟着走。**
     它是「载入制卡器」的那一份 —— server.mjs 的 /api/ai 会把它
     塞进系统提示词（只取第零部分），插件单独分发时也得是新的。 */
  '制卡问题详录.md',
  /* **给下一个 AI 的那一份也要跟着走。**
     它是「接手之前先看这一页」的入口，制作器的包里必须有 ——
     没有的话下一个 AI 会从 2800 行里自己找路，那是碰运气。 */
  /* **一句话作业手册也要跟着走。**
     作者在 ElecKoi 里对 AI 说一句「按 galgame 做这张卡」，
     那份手册就是它的作业流程 —— 插件单独分发时也得是新的。 */
  'galgame一句话制卡·AI作业手册.md',
  'galgame面板制作教程.md',
  ...公开作者流程,
  '给下一个AI.md', '给ElecKoi开发者的反馈.md',
  /* **做新东西之前的入口：关联地图。** 根目录与插件两份必须一字不差。 */
  '关联地图.md', '对照表.md',
  /* **世界构筑 Skill**：创作工作室与外部 AI 的标准创世/改卡技能书，同样双向一致。 */
  'skills/eleckoi-world-architect/SKILL.md',
  'skills/pokemon-card-architect/SKILL.md',
  'skills/galgame-anime-architect/SKILL.md',
  'skills/trpg-card-architect/SKILL.md',
  'skills/galgame-anime-architect/references/anime-character-archetypes.md',
  'skills/galgame-anime-architect/references/anime-galgame-patterns.md',
  'skills/living-character-narrative/SKILL.md',
  'skills/living-character-narrative/references/author-benchmarks.md',
  'skills/pure-instrumental-bgm/SKILL.md']) {
  const a = join(HERE, 'plugin', f)
  const c = join(HERE, f)
  if (!existsSync(a)) { console.log('·  plugin/' + f + ' 不在，跳过'); continue }
  const 内容 = readFileSync(a, 'utf8')
  const 同 = existsSync(c) && readFileSync(c, 'utf8') === 内容
  if (同) { if (CHECK) console.log('✓ ' + f + ' 和插件里的这份一致') ; continue }
  if (CHECK) {
    console.log('✗ ' + f + ' 和插件里的对不上 —— 跑一下 node build-plugin.mjs')
    坏 = true
  } else {
    /* **根目录那份被改新了 → 说明有人改错了地方。**
       ------------------------------------------------------------
       同步是**单向**的（plugin → 根目录）。我不知道这件事的时候，
       在根目录改了两份文档（`制卡问题详录.md`、`给下一个AI.md`），
       然后跑了一次 build-plugin —— **两份改动当场被覆盖回去**，
       而且一句提示都没有。

       判据：**两边内容不一样**，而**根目录那份比 plugin 那份新**。
       两边一样的时候不会触发 —— 所以「上一次同步把根目录刷成新的」
       这种正常情况不会误报。

       只**警告**、不拦（可能真的就想在根目录改）。但不说一声是不行的。 */
    /* ============================================================
       **2026-10-15：从「只警告」改成「拒绝覆盖」。**
       ------------------------------------------------------------
       上面那段注释（E-110 那次）加的是**警告**。可 10-15 那天
       我（AI）看见警告还是照样跑了 —— 两份文档当场被旧版盖回去，
       根目录那份 23079 字节的改动没了，只能翻上一会话的日志
       把 edit 的原文捞出来回放才恢复。

       E-110 自己就写着：「覆盖型的操作要能说『不对』，
       而不是只会说『完成』。」—— **只警告不算拦住。**

       所以：根目录那份更新 → **跳过这一份**（--check 还是会报不一致，
       不会变成「无声地丢东西」）。确实想盖掉：--force。
       ============================================================ */
    let 根新 = false
    try { 根新 = statSync(c).mtimeMs > statSync(a).mtimeMs + 2000 } catch (e) {}
    if (根新 && !FORCE) {
      console.log('')
      console.log('  ✗ ' + f + '：根目录那份比 plugin/ 那份新 —— **没覆盖它**。')
      console.log('     同步是单向的（plugin 到根目录）。要保留改动就改 plugin/' + f + '；')
      console.log('     确实要用 plugin 那份盖掉根目录那份：node build-plugin.mjs --force')
      console.log('')
      被拦.push(f)
      continue
    }
    mkdirSync(dirname(c), { recursive: true })
    writeFileSync(c, 内容, 'utf8')
    console.log('✓ 已同步 plugin/' + f + ' → ' + f)
  }
}

/* ============================================================
   **两个版本号必须一样。**
   ------------------------------------------------------------
   制作器的版本在根 `package.json`（唯一来源：--version / 启动那行 /
   界面右上角 / /api/state 都读它）。
   插件那份在 `plugin/package.json` —— ElecKoi 的插件中心显示的是它。

   两个不一样的时候，用户报问题我第一句就得问「你装的是哪个版本」，
   而那个数两边说的还不一样。**同一个东西一个版本号。**

   （插件和制作器本来就是一体的：插件的 engine.js 就是从 prototype/
     同步过来的，见本文件上面那段。）
   ============================================================ */
try {
  const 甲 = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')).version
  const 乙 = JSON.parse(readFileSync(join(HERE, 'plugin', 'package.json'), 'utf8')).version
  if (甲 !== 乙) {
    const 说 = '✗ 版本号对不上：根 package.json 是 ' + 甲 + '，插件那份是 ' + 乙 +
      ' —— 跑一下 node build-plugin.mjs'
    if (CHECK) { console.log(说); 坏 = true }
    else {
      /* **不自动改。** 版本号是人工决定的事（发版才动），
         写脚本去改它反而危险：谁跑一下构建就把版本带跑了。
         这里只报，让人自己对齐。 */
      console.log(说)
    }
  } else {
    console.log('✓ 两个版本号一致（' + 甲 + '）')
  }
} catch (e) { console.log('·  版本号读不到，跳过') }

if (被拦.length) {
  console.log('✗ 有 ' + 被拦.length + ' 份文档**没**同步（根目录那份比源头新）：' + 被拦.join('、'))
  坏 = true
}

/* ============================================================
   **这里原来直接 process.exit(1) —— 不行，退出码得等全部检查跑完再定。**
   ------------------------------------------------------------
   它当时的位置在「工作室自带」那一大段之前：于是后面那些检查
   （插件里有没有自带工作台、galgame 编译链副本对不对）报的红
   **从来不会让退出码变成 1** —— 一条永远绿的护栏，比没有还坏
   （错题本 E-048：失败的脚本不许在失败时还说没事）。
   现在：这里只记状态，真正的退出放在文件最后一行。
   ============================================================ */

/* ============================================================
   **把工作台运行时也同步进插件**（2026-10-16）
   ------------------------------------------------------------
   为什么：插件是给**别人**装的。别人没有你这个桌面目录，
   所以工作台（server.mjs + prototype）必须跟着插件走。

   带什么：server.mjs + 根目录所有 .mjs（**`__` 开头的调试脚本除外**）+ prototype 里运行时必需的 + 两份说明书
   不带什么：backups/ projects/ dist/ skins/ 截图 __ele/ tests/ 以及 __cdp* / __serve_*
   ============================================================ */
const 自带目录 = join(HERE, 'plugin', '工作室')
const 要带 = []
// 根目录 pack/packcheck 使用同一静态依赖收集器。
要带.push('tools/服务器依赖.mjs', 'tools/工作室导出资源.mjs')
要带.push('tools/插件安装一致性.mjs')
/* csscheck运行期静态依赖：带实际样式收集器，不打包整套开发门禁。 */
要带.push('_devcheck/独立样式收集.mjs', '_devcheck/战斗页样式收集.mjs')
/* api-selftest.mjs 的皮肤上传检查在独立工程运行，必须随同保留其静态依赖。 */
要带.push('_devcheck/helpers/皮肤HTTP行为.mjs')
/* 默认卡体检走当前原生合同；显式KA_DIR仍由已有原检查处理。 */
要带.push('_devcheck/当前卡体检.mjs', '_devcheck/helpers/当前原生卡体检.mjs', '_devcheck/helpers/回合尝试SDK.mjs', 'tools/导出原生样本.mjs')
for (const f of readdirSync(HERE)) {
  if (!f.endsWith('.mjs')) continue
  /* 开发期的调试脚本（__cdp* / __serve_* / 其它 __ 开头）不进插件包：
     它们只在本机连着浏览器时用，玩家装了插件永远用不到，白白多 7 个文件。
     server.mjs 与 prototype/ 里**没有任何地方引用它们**（2026-10-26 逐个核过）。 */
  if (f.startsWith('__')) continue
  要带.push(f)
}
/* **`md` 也要带**（2026-10-31）：`prototype/制卡知识目录.md` 是 AI 助手的知识库，
   `/api/kb` 直接读它。不带的话插件里查不到目录，只能退化成"扫源码"，
   作者问什么都得不到人话答案（实测过：装在插件里没有这个文件）。 */
const 原型后缀 = /\.(js|html|css|json|md|svg|woff2?|ttf|otf|png|jpg|jpeg|gif|webp|mp3|ogg|wav|mp4|webm)$/i
const 收集原型 = (目录, 前缀) => {
  for (const e of readdirSync(目录, { withFileTypes: true })) {
    const 全 = join(目录, e.name)
    if (e.isDirectory()) {
      if (e.name === '__ele') continue
      收集原型(全, 前缀 + '/' + e.name)
      continue
    }
    if (!原型后缀.test(e.name)) continue
    if (/^shot-/.test(e.name)) continue
    要带.push('prototype' + 前缀 + '/' + e.name)
  }
}
收集原型(join(HERE, 'prototype'), '')
/* package.json 也要 —— 工作台的版本号是从它读的（漏了会显示 0.0.0） */
要带.push('package.json')
for (const f of ['AI制卡说明书.md', '制卡问题详录.md', 'galgame一句话制卡·AI作业手册.md', 'galgame面板制作教程.md', ...公开作者流程]) 要带.push('plugin/' + f)

/* ============================================================
   **server.mjs 运行期要的、扩展名却不在「原型后缀」里的两份（2026-10-17 补）。**
   ------------------------------------------------------------
   原型后缀只收 js/html/css/json/svg/字体/图片/音视频 ——
   **.mjs 与 .txt 都不在里面**。而 server.mjs 顶部是静态 import：
       import { 设置覆盖表, 生效数值设置 } from './prototype/数值设置.mjs'
   少这一份 = 插件版工作台**启动即 ERR_MODULE_NOT_FOUND**（错题本 E-058 那一类：
   开发机上一切正常，别人装了就起不来）。
   galgame提示词.txt 是 /api/ai 的 galgame 提示词生成物，缺了那边报「生成物缺失」。

   实测过：这两份**现在就在** plugin/工作室/prototype/ 里 ——
   但它们是早先手工/旧清单弄进去的，而 rmSync + 按清单重拷 之后就会被删掉。
   所以显式列进 要带（**不**把 mjs 加进 原型后缀：那会把 prototype/ 下
   所有 .mjs 都收进来，包括只在开发时用的那种）。
   ============================================================ */
const 原型运行期件 = [
  'prototype/数值设置.mjs',
  'prototype/galgame提示词.txt',
  'prototype/内置语音包/本地服务/galgame_api_server.py',
  'prototype/内置语音包/本地服务/launch_galgame_api.py',
  'prototype/内置语音包/本地服务/一键启动本地语音(8088).bat',
]
for (const f of 原型运行期件) 要带.push(f)

/* ============================================================
   **galgame 前端编译链 + 页面模板：也要跟着插件走（2026-10-17）。**
   ------------------------------------------------------------
   为什么：工作台的「导出三件套」要**按当前工程现编**前端 ZIP
   （server.mjs 的 现编前端() 惰性 import 打包.mjs）。而生产环境的工作台
   是从 plugin/工作室/ 跑的 —— 编译链要是不在里面，作者机上就编不出来
   （开发机正常、别人装了才坏，错题本 E-058 记的就是这一类）。

   为什么镜像在**工作台根目录**的 galgame/ 下、而不是 prototype/galgame/：
     编译链里的相对路径必须原样解开，而它们是写死的：
       · 编译.mjs   →  import './图适配.mjs' / './引擎桥.mjs' / '../数值模型.mjs'
       · 引擎桥.mjs →  join(HERE, '..', '..', 'prototype', 'engine.js')
     第二条是关键：工具目录的**上两级**必须正好是「有 prototype/engine.js 的那一层」。
     开发仓库里那是仓库根（galgame前端项目/tools → 根/prototype/engine.js）；
     插件里对应的就是工作台根 plugin/工作室/ —— 所以镜像成：
       galgame前端项目/tools/X.mjs   →  galgame/tools/X.mjs
       galgame前端项目/数值模型.mjs  →  galgame/数值模型.mjs
     放进 prototype/galgame/ 会**多出一层**，引擎桥就找不到 engine.js
     （实测报 ENOENT: …\prototype\prototype\engine.js）——
     照这个镜像走，编译链一行都不用改。
     顺带：它不在 prototype/ 下，也就不会被工作台的静态路由当成页面发出去。

   为什么连页面模板（index.html / 引擎.js / 记录.js / 导入说明.md / assets）
   也带：打包.mjs 的第二個参数就是一个「页面目录」，没有它就编不出 ZIP。
   页面模板里的 assets/ 全收 —— 模板自带的占位素材是「工程里还没有素材」时的壳，
   三份编译产物（graph/manifest/卡.json）每次现编都会被覆盖。
   ============================================================ */
const { galgame件, 总页件 } = 工作室导出资源(HERE)

/* ============================================================
   **镜像里不允许存在的陈旧副本**（2026-11-30）
   ------------------------------------------------------------
   判据：它不在任何同步清单里（`galgame件` / `总页件` / `工作台件`），
   却有内容 —— 那就只能是历史残留。照这样点名单挑，构建时删、`--check` 时报红，
   两条路都堵上，免得下次又被人手工拷回去。
   `galgame前端项目/页面/引擎.js` **在**清单里（总页件），必须保留，别一起清掉。
   ============================================================ */
const 陈旧镜像件 = ['galgame前端项目/页面/index.html']
const 清单目标 = new Set([...galgame件, ...总页件].map((p) => p[1]))
for (const 残 of 陈旧镜像件) {
  if (清单目标.has(残)) {
    console.error('✗ ' + 残 + ' 既在最陈旧名单里、又在同步清单里 —— 自相矛盾的配置，先改 build-plugin.mjs')
    process.exit(1)
  }
}

/* 要带的东西合并成一张表：[源, 目标] —— 顶层那份保持原样（目标=源去掉 plugin/ 前缀），
   galgame 那份是显式映射（见上面那段说明），总页那份也是。 */
const 工作台件 = [...new Set([...要带, ...collectServerDependencies(HERE)])]
  .map(f => [f, f.replace(/^plugin[\\/]/, '')])
const 全部件 = 工作台件.concat(galgame件, 总页件)
const 自带字节 = 全部件.reduce((n, p) => n + (existsSync(join(HERE, p[0])) ? statSync(join(HERE, p[0])).size : 0), 0)
if (CHECK) {
  const 有 = existsSync(join(自带目录, 'server.mjs')) && existsSync(join(自带目录, 'prototype', 'index.html'))
  if (!有) { console.log('✗ 插件里没有自带的工作台 —— 跑一下 node build-plugin.mjs'); 坏 = true }
  else console.log('✓ 插件自带工作台在（该带 ' + 全部件.length + ' 个文件）')
  /* ============================================================
     **galgame 编译链也要比一比 —— 和 engine.js 同款。**
     ------------------------------------------------------------
     不比的话：真源改了、副本没跟上，插件版工作台编出来的前端 ZIP
     和开发机上那份**悄悄不一样**（而且只有别人机器上才看得到）。
     ============================================================ */
  let 缺链 = 0, 不同 = 0
  /* 原型里那两份「后缀不在清单里」的也一起比 —— 它们陈旧是启动级故障 */
  for (const 相对 of 原型运行期件) {
    const 源 = join(HERE, 相对), 目标 = join(自带目录, 相对)
    if (!existsSync(源)) continue
    if (!existsSync(目标)) { 缺链++; console.log('✗ 插件里缺这份：' + 相对 + '（server.mjs 启动就要它）'); continue }
    if (readFileSync(源).equals(readFileSync(目标))) continue
    不同++
    console.log('✗ ' + 相对 + ' 和真源对不上（改动没同步 —— 插件版工作台会启动失败或跑旧提示词）')
  }
  for (const [源相对, 目标相对] of galgame件) {
    const 源 = join(HERE, 源相对), 目标 = join(自带目录, 目标相对)
    if (!existsSync(源)) continue
    if (!existsSync(目标)) { 缺链++; console.log('✗ 插件里缺这份：' + 目标相对); continue }
    if (readFileSync(源).equals(readFileSync(目标))) continue
    不同++
    console.log('✗ ' + 目标相对 + ' 和真源对不上（' + 源相对 + '）')
  }
  if (缺链 || 不同) {
    console.log('✗ galgame 编译链/页面模板：缺 ' + 缺链 + ' 份、内容不同 ' + 不同 + ' 份 —— 跑一下 node build-plugin.mjs')
    坏 = true
  } else {
    console.log('✓ galgame 编译链与页面模板同步正常（' + galgame件.length + ' 个文件逐字节比过）')
  }
  /* 陈旧副本：`--check` 必须报红，否则「删过了」这件事没人守得住。 */
  let 残数 = 0
  for (const 残 of 陈旧镜像件) {
    if (!existsSync(join(自带目录, 残))) continue
    残数++
    console.log('✗ 插件里有多余的陈旧副本：plugin/工作室/' + 残 + '（不在任何同步清单里）—— 跑一下 node build-plugin.mjs')
  }
  if (残数) 坏 = true
  else console.log('✓ 没有陈旧镜像副本（' + 陈旧镜像件.join('、') + ' 都不存在）')

  /* ============================================================
     **工作台本体也要逐字节比**（2026-10-22 夜）
     ------------------------------------------------------------
     查「点哪个标签都变成造世界」时顺手发现的：
     `plugin/工作室/prototype/` 里 117 个 js，但**没有 `造世界页.js`** ——
     别人装的插件里，那一页是空的（点进去白屏），而这条 `--check`
     当时是**绿的**：它只比 2 个运行期件 + galgame 链，
     剩下 250 多个文件一个都没比。

     这条判据的意义：「少一个文件」和「内容旧一版」在开发机上永远看不出来，
     只有别人装了插件才会看到。**光数文件个数不算验过**（E-212 那个老毛病）。
     ============================================================ */
  let 工件缺 = 0, 工件旧 = 0
  const 对比工作台件 = 工作台件.concat(总页件)
  for (const [源相对, 目标相对] of 对比工作台件) {
    const 源 = join(HERE, 源相对), 目标 = join(自带目录, 目标相对)
    if (!existsSync(源)) continue
    if (!existsSync(目标)) { 工件缺++; console.log('✗ 插件工作台缺文件：' + 目标相对); continue }
    if (readFileSync(源).equals(readFileSync(目标))) continue
    工件旧++
    if (工件旧 <= 12) console.log('✗ 插件工作台是旧版：' + 目标相对)
  }
  if (工件缺 || 工件旧) {
    console.log('✗ 工作台文件：缺 ' + 工件缺 + ' 份、旧 ' + 工件旧 + ' 份 —— 跑一下 node build-plugin.mjs')
    坏 = true
  } else {
    console.log('✓ 工作台 ' + 对比工作台件.length + ' 个文件逐字节一致')
  }
} else {
  /* 2026-10-27：原来这里是 `rmSync(自带目录, {recursive:true})` 再重建。
     273 个条目一次性删除会被环境的批量删除保护拦下（`SAFE_DELETE_BULK_CONFIRM_REQUIRED`），
     整个打包直接失败 —— 而且报错在删除那一步，看起来像"打包坏了"。
     **改成不删目录、逐文件覆盖**：校验那一支本来就是逐字节比对源与目标，
     不依赖目录是否干净；残留的旧文件不影响任何判据（真要多出来，校验会报"缺/旧"而不是静默过）。 */
  mkdirSync(自带目录, { recursive: true })
  /* ============================================================
     **清陈旧副本**（2026-11-30）
     ------------------------------------------------------------
     逐文件覆盖**不会删掉上游已经消失的文件** —— 于是旧版镜像会一直躺在
     `plugin/工作室/` 里。已经踩到的一次：
       `plugin/工作室/galgame前端项目/页面/index.html`（743070 字节）
     它不在任何清单里（页面模板的真源走 `galgame/页面/index.html`），
     是早先手工拷进去的**陈旧壳**：真实的 引擎.js 和它同目录，
     但那份 index.html 是旧版，谁要是按目录去读就会拿到过期的整页。
     残留的旧文件正是「开发机上看不出来、别人装了才看到」的那一类
     （错题本 E-058 / E-212）。这里显式点名删除，防它再被拷回来。
     ============================================================ */
  for (const 残 of 陈旧镜像件) {
    const 全 = join(自带目录, 残)
    if (!existsSync(全)) continue
    rmSync(全, { force: true })
    console.log('✓ 已清陈旧镜像副本：plugin/工作室/' + 残)
  }
  let 拷 = 0
  for (const [源相对, 目标相对] of 全部件) {
    const 源 = join(HERE, 源相对)
    if (!existsSync(源)) { console.log('· ' + 源相对 + ' 不在，跳过'); continue }
    const 目标 = join(自带目录, 目标相对)
    mkdirSync(dirname(目标), { recursive: true })
    copyFileSync(源, 目标)
    拷++
  }
  writeFileSync(join(自带目录, '这是自动生成的.md'), [
    '# 这份工作台是自动同步进来的，别在这里改',
    '',
    '正本在仓库根目录（server.mjs / prototype / 根目录的 .mjs）。',
    '改完跑 node build-plugin.mjs（会重新同步这一份）。',
    '',
    '为什么要有它：插件是给别人装的，别人没有你的桌面目录 ——',
    '工作台必须跟着插件走，否则装完只有图标、点开什么都没有。',
    '',
  ].join(String.fromCharCode(10)), 'utf8')
  console.log('✓ 已同步插件自带的工作台：' + 拷 + ' 个文件 / ' + (自带字节 / 1024 / 1024).toFixed(2) + ' MB → plugin/工作室/')
}

/* **退出码只在最后这一处定** —— 上面任何一段报红都要能传出去。 */
if (坏) process.exit(1)
