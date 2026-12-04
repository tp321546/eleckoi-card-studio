#!/usr/bin/env node
/* ============================================================
   plugin-sync.mjs · 检查「装到 ElecKoi 的那份」和工作区是不是一致
   ------------------------------------------------------------
   **为什么要有这个文件。**

   插件是**复制安装**的：install.mjs 把 plugin/ 整个拷到
     %APPDATA%\eleckoi-desktop\dsh-runtime\home\profiles\desktop\node_modules\eleckoi-card-runtime
   然后在 profile 的 package.json 里挂个 bundles 项。

   所以「改工作区的代码」和「ElecKoi 里跑起来」是**两件事**。
   用户报的那个「需要重启 ElecKoi 才能用网页制卡」我修过一轮
   （换成真 node + 加看门狗 + 修端口误判），但**那次修复从没装进去** ——
   已装的那份还是 10/9 的，于是问题照旧，而我以为修好了。
   用户为此报了三遍。

   这个脚本就是拦这个：比一比，不一样就红着脸告诉你跑 install.mjs。
   ============================================================ */
import { existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { comparePluginInstall } from './tools/插件安装一致性.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const NAME = 'eleckoi-card-runtime'

function 找profile() {
  const 候选 = [
    path.join(os.homedir(), 'AppData', 'Roaming', 'eleckoi-desktop', 'dsh-runtime', 'home', 'profiles', 'desktop'),
    path.join(os.homedir(), 'Library', 'Application Support', 'eleckoi-desktop', 'dsh-runtime', 'home', 'profiles', 'desktop'),
    path.join(os.homedir(), '.config', 'eleckoi-desktop', 'dsh-runtime', 'home', 'profiles', 'desktop'),
    /* 普通 DSH 那边也认一下 */
    path.join(os.homedir(), '.dsh', 'profiles', 'desktop')
  ]
  return 候选.filter(existsSync)[0] || null
}

const PROFILE = 找profile()
if (!PROFILE) {
  console.log('没找到 profile 目录 —— 说明这个插件没装过。' +
    '（没装的话不影响卡怎么跑，只是没有自动工作台。）')
  process.exit(0)
}

const DEST = path.join(PROFILE, 'node_modules', NAME)
if (!existsSync(DEST)) {
  console.log('✗ profile 找到了（' + PROFILE + '），但 node_modules 里没有 ' + NAME + '。' +
    ' 跑一下：node plugin/install.mjs')
  process.exit(1)
}

// 以当前构建产物为准，核对核心插件及随包工作台；不枚举或修改用户项目。
const 核对 = comparePluginInstall(path.join(HERE, 'plugin'), DEST)
const 原因 = { 'source-missing':'工作区没有', 'source-link':'工作区链接不支持', 'installed-missing':'没装', 'installed-not-file':'目标不是普通文件', different:'内容不同' }
const 不一致 = 核对.issues.map(x => x.path + '（' + 原因[x.reason] + '）')

if (不一致.length) {
  console.log('✗ 装到 ElecKoi 的那份和工作区**不一样**：')
  for (const f of 不一致) console.log('    · ' + f)
  console.log('')
  console.log('  装在：' + DEST)
  console.log('')
  console.log('  **你改的代码现在跑的不是这一份。** 跑一下：')
  console.log('      node plugin/install.mjs')
  console.log('  然后重启 ElecKoi。')
  process.exit(1)
}
console.log('插件安装文件一致（' + 核对.checked + ' 个文件）—— 仍须另验宿主已重载与实际卡运行')
