#!/usr/bin/env node
/* ============================================================
   startup-selftest.mjs · 启动时那两条「别替作者猜」
   ------------------------------------------------------------
   这两条都是踩出来的，而且第一条真的烧掉过东西。

   ① **工程名写错就停，别静默换成 stardust。**

      原来是 `(v && /^[\w.-]+$/.test(v)) ? v : 'stardust'` ——
      名字里带中文就被正则挡下，然后**悄悄换成 stardust**。

      于是 `node server.mjs --project 潮汐灯塔` 开起来的是另一张卡，
      而我以为在看潮汐灯塔，在上面做了清空 ——
      **作者的潮汐灯塔被清掉了**（后来从自动备份整个恢复，那是运气）。

   ② **端口上跑的是别的工程时，绝不把浏览器指过去。**

      原来是「7317 上有工作台 → 打开它」，不看是哪个工程。
      所以双击「宝可梦」的启动脚本，浏览器里出来的是潮汐灯塔，
      提示还写着「已经有一个在跑了，不用再开一个」——看起来完全正常。

   **两条都是「不能替作者猜他想要哪张卡」。**
   ============================================================ */
import { spawnSync, execFileSync } from 'node:child_process'
import { TextDecoder } from 'node:util'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync, existsSync, mkdirSync, rmSync, copyFileSync, statSync } from 'node:fs'
import { collectServerDependencies } from './tools/服务器依赖.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRV = join(HERE, 'server.mjs')

const STU = await import('./plugin/lib/studio.mjs')

const fails = []
function T(name, fn) {
  try { fn() } catch (e) { fails.push('  ✗ ' + name + '  →  ' + (e && e.message)) }
}

/* 用一个**空着的怪端口**跑，别撞上正在用的那些 */
/* `在哪` 默认是仓库根；传了就在那个目录里跑（首次运行那条测试用）。 */
function 起(参数, 端口, 等毫秒, 在哪) {
  return spawnSync(process.execPath, [在哪 ? join(在哪, 'server.mjs') : SRV, '--no-open', ...参数], {
    cwd: 在哪 || HERE, encoding: 'utf8', timeout: 等毫秒 || 6000,
    env: Object.assign({}, process.env, { PORT: String(端口) })
  })
}

T('名字不合法就停（不许静默换成别的工程）', () => {
  /* 原来是 `(v && /^[\w.-]+$/.test(v)) ? v : 'stardust'` ——
     名字里带中文就被正则挡下，然后**悄悄换成 stardust**。
     于是 `--project 潮汐灯塔` 开起来的是另一张卡，
     而我以为在看潮汐灯塔，在上面做了清空 ——
     **作者的潮汐灯塔被清掉了**（后来从自动备份整个恢复，那是运气）。

     现在名字不合法就直接退出，并把现有工程列出来。 */
  const r = 起(['--project', 'a/b'], 7377)
  const 输出 = String(r.stdout || '') + String(r.stderr || '')
  if (r.status !== 1) {
    throw new Error('带了斜杠的名字没被挡住（status=' + r.status + '）——' +
      ' 不合法时应该 exit 1，否则它会**静默开成别的卡**')
  }
  if (输出.indexOf('工程名不对') < 0) {
    throw new Error('退了，但没说是名字的问题。输出：' + 输出.slice(0, 200))
  }
})

T('工程名没打错但工程不存在 —— 也不许偷偷新建一个', () => {
  /* ============================================================
     原来是**打错一个字就静默建一个新工程**，还塞进 16 条示例卡
     （「星尘物语」）。作者会以为自己在改原来那张卡。

     实测 `--project __不存在的名字__`：
       已把示例卡「星尘物语」写入 vault（16 条）

     和「静默换成 stardust」同一类：**不能替作者猜他想要哪张卡。**
     ============================================================ */
  const 名 = '__绝不该被建出来__'
  const 目录 = join(HERE, 'projects', 名)
  if (existsSync(目录)) rmSync(目录, { recursive: true, force: true })
  try {
    const r = 起(['--project', 名], 7378)
    const 输出 = String(r.stdout || '') + String(r.stderr || '')
    if (r.status !== 1) {
      throw new Error('不存在的工程没被挡住（status=' + r.status + '）')
    }
    if (输出.indexOf('没有这个工程') < 0) {
      throw new Error('退了，但没说是「没有这个工程」。输出：' + 输出.slice(0, 200))
    }
    /* **最要紧的一条：不许留下目录。** */
    if (existsSync(目录)) {
      throw new Error('它把目录建出来了 —— 打错一个字就多一张示例卡，作者最容易看错')
    }
  } finally {
    if (existsSync(目录)) rmSync(目录, { recursive: true, force: true })
  }
})

T('一个工程都没有时（别人刚拿到包）要能自己建 —— 否则首次运行就卡死', () => {
  /* ============================================================
     **这条是真炸过的。**
     ------------------------------------------------------------
     打包发出去的工作室里不带 projects/。别人双击打开时，
     磁盘上一个工程都没有 —— 而「名字不存在就停」那条会把它卡死：

       没有这个工程：\"stardust\"
       现有工程：（空的）

     packcheck 那一步就是这么红的（包里的工作室起不来）。

     所以分成两种：
       **已经有别的工程** → 名字对不上就是打错了，停
       **一个都没有**     → 首次运行，建

     **怎么测：** 不能真把 projects/ 搬走（里面有作者的卡）。
     往临时目录里复制一份最小的仓库（server.mjs + 空 projects/），
     在那儿跑 —— 跑完整个删掉。
     ============================================================ */
  const 沙 = join(HERE, '.startup-selftest-tmp')
  try { rmSync(沙, { recursive: true, force: true }) } catch (e) {}
  mkdirSync(join(沙, 'projects'), { recursive: true })
  // 服务器静态依赖和启动时读取的源码资源。
  for (const 模块 of [...collectServerDependencies(HERE), 'prototype/普通剧情桥.js', 'prototype/engine.js']) {
    mkdirSync(dirname(join(沙, 模块)), { recursive: true })
    copyFileSync(join(HERE, 模块), join(沙, 模块))
  }
  try {
    const r = 起(['--no-open', '--project', '我的卡'], 7386, 8000, 沙)
    const 输出 = String(r.stdout || '') + String(r.stderr || '')
    if (输出.indexOf('没有这个工程') >= 0) {
      throw new Error('一个工程都没有时也被挡住了 —— 别人拿到包打开就是这个样子，' +
        ' 界面会直接卡死在这儿')
    }
    /* 该把目录建出来（**空卡**，不再灌示例内容） */
    const 条目 = join(沙, 'projects', '我的卡', 'vault', 'entries')
    if (!existsSync(条目)) throw new Error('没建出工程目录。输出：' + 输出.slice(0, 1200))
  } finally {
    try { rmSync(沙, { recursive: true, force: true }) } catch (e) {}
  }
})

T('真要新建，加 --new 就该给建', () => {
  const 名 = '__临时新建__'
  const 目录 = join(HERE, 'projects', 名)
  if (existsSync(目录)) rmSync(目录, { recursive: true, force: true })
  try {
    const r = 起(['--project', 名, '--new'], 7379, 9000)
    const 输出 = String(r.stdout || '') + String(r.stderr || '')
    if (输出.indexOf('没有这个工程') >= 0) {
      throw new Error('加了 --new 还被挡住 —— 那 CLI 就没法新建了')
    }
    if (!existsSync(目录)) {
      throw new Error('加了 --new 却没建出目录。输出：' + 输出.slice(0, 200))
    }
  } finally {
    if (existsSync(目录)) rmSync(目录, { recursive: true, force: true })
  }
})


T('名字合法就正常起（别误伤）', () => {
  /* ============================================================
     **别用 `demo` —— 那是别人的工程名，而且这条测试建了不收拾。**
     ------------------------------------------------------------
     原来写死 `--project demo`：
       · 作者真有个叫 demo 的工程 → 这条测试开在他那张卡上
       · 作者没有 → 服务端建一个，然后它**一直留在工程列表里**
     （工程列表里那个 demo 就是这么来的，和 `stardust` 一个道理。）

     现在用一个自报家门的名字，跑完在 finally 里删掉。
     ============================================================ */
  const 名 = '__名字合法__'
  const 目录 = join(HERE, 'projects', 名)
  try {
    if (existsSync(目录)) rmSync(目录, { recursive: true, force: true })
    /* **要带 `--new`。** 不带的话「名字不存在就停」那条会挡住它 ——
       而这里要验的正是「合法名字不该被挡」，不是「能不能凭空新建」。 */
    const r = 起(['--project', 名, '--new'], 7378, 9000)
    const 输出 = String(r.stdout || '') + String(r.stderr || '')
    /* 起来了就会被超时掐掉 —— status 是 null；只要没报「工程名不对」就算过 */
    if (输出.indexOf('工程名不对') >= 0) {
      throw new Error('中文加下划线是个正经工程名，不该被挡住：' + 输出.slice(0, 200))
    }
    if (输出.indexOf(join('projects', 名)) < 0 && 输出.indexOf('写卡工作台已启动') < 0) {
      throw new Error('没起起来，也没报错原因：' + 输出.slice(0, 300))
    }
  } finally {
    if (existsSync(目录)) rmSync(目录, { recursive: true, force: true })
  }


})
T('路径穿越的名字也挡住（.. 和 . 不行）', () => {
  for (const 坏 of ['..', '.']) {
    const r = 起(['--project', 坏], 7379)
    if (r.status !== 1) throw new Error(JSON.stringify(坏) + ' 没被挡住（status=' + r.status + '）')
  }
})

T('中文工程名要能开（服务端建得出来的，它自己必须打得开）', () => {
  /* ============================================================
     用户：「放进去了。新工程：宝可梦-战斗10.0-3 ……
            这个怎么换端口？」

     **这是最讽刺的一个 bug：服务端能建出一个它自己打不开的工程。**

       建工程那条路用 `safeName` —— 它只挡文件系统非法字符
       （\ / : * ? " < > |），**不挡中文**，所以目录建得出来。

       而开工程这条路的正则原来只收 `\w`（字母数字下划线）加点加横杠,
       **不收中文** —— 于是界面提示的那句

           node server.mjs --project 宝可梦-战斗10.0-3

       照着敲得到「工程名不对」。而那段提示还会把现有工程列出来，
       里面明明白白印着那个名字 —— 等于说「它存在，但你不能打开它」。

     **两条路必须用同一把尺子。** 这条测试就是在钉这件事：
     ① 中文名要能开（不报「名字不对」）
     ② 文件系统非法字符还是要挡（不然建出来的目录名和以为的不一样）
     ============================================================ */
  /* ① 中文名 —— 目录真的存在，才测得准 */
  const 中文 = '__中文测试__'
  const 中文目录 = join(HERE, 'projects', 中文)
  const 建过吗 = !existsSync(中文目录)
  try {
    if (建过吗) mkdirSync(中文目录, { recursive: true })
    const r = 起(['--project', 中文], 7381, 9000)
    const 输出 = String(r.stdout || '') + String(r.stderr || '')
    if (输出.indexOf('工程名不对') >= 0) {
      throw new Error('中文工程名被挡住了 —— 可服务端自己建得出来这种目录。' +
        ' 界面还会提示「node server.mjs --project ' + 中文 + '」，照着敲打不开。')
    }
  } finally {
    if (建过吗) { try { rmSync(中文目录, { recursive: true, force: true }) } catch (e) {} }
  }
})

T('文件系统不认的字符还是要挡（别为了收中文把这道门也开了）', () => {
  /* 这些字符建不出目录，或者建出来的名字不是作者以为的那个。
     `safeName` 会把它们换成下划线 —— 所以开工程这条路也不该收。 */
  for (const 坏 of ['a/b', 'a\\b', 'a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a>b', 'a|b', '结尾点.', '结尾空格 ']) {
    const r = 起(['--project', 坏], 7382)
    if (r.status !== 1) {
      throw new Error(JSON.stringify(坏) + ' 没被挡住（status=' + r.status + '）——' +
        ' 这个字符建不出目录，或者建出来的名字不是作者以为的那个')
    }
  }
})


T('端口上跑的是别的工程时，不许把浏览器指过去', () => {
  /* ============================================================
     这条**不真起两个服务器**（那要好几秒，而且端口容易打架）。
     查的是源码里那两句在不在 ——
     一个「先问清楚是谁」，一个「比对工程路径」。

     这两句就是这条行为的全部实现，被删掉就等于行为没了。
     ============================================================ */
  const 文 = readFileSync(SRV, 'utf8')
  if (文.indexOf('function 谁在跑(port) {') < 0) {
    throw new Error('没有 谁在跑() —— 没法知道端口上是哪个工程')
  }
  if (文.indexOf("const 同一个工程 = 占着.是 && resolve(占着.工程) === resolve(PROJECT)") < 0) {
    throw new Error('没有比对工程路径 —— 端口被别的工程占着时会把浏览器开错地方')
  }
  if (文.indexOf("if (!err || err.code !== 'EADDRINUSE')") < 0) {
    throw new Error('error 处理里没有 EADDRINUSE 的早退 —— 别的错误会被当成端口占用')
  }
})

T('报告地址必须跟着实际端口走', () => {
  /* 换端口起的时候，url 得跟着改。
     不改的话：控制台说「起在 7318」，下一行打印「地址： 7317」，
     而且 openBrowser 会把浏览器开到别人那张卡上去。实测就是这么错的。 */
  const 文 = readFileSync(SRV, 'utf8')
  /* 变量名从 `url` 改成 `本机地址` 了 —— 请求处理函数里有个
     `const url = new URL(req.url, …)`，会把外层的 `url` **遮蔽**掉。
     实测后果：点「打开现在这个工程」时，浏览器被开到
     `http://127.0.0.1/api/open-project` 去了（那是请求地址，不是工作台地址）。 */
  if (文.indexOf("let 本机地址 = 'http://127.0.0.1:' + PORT + '/'") < 0) {
    throw new Error('本机地址 是 const（或改名了）—— 换端口时改不了，' +
      ' 控制台和浏览器都会指到旧端口')
  }
  if (文.indexOf("本机地址 = 'http://127.0.0.1:' + 试 + '/'") < 0) {
    throw new Error('换端口那里没有更新本机地址')
  }
  /* **别让它被遮蔽。** 处理函数里那个是请求地址，两个不能同名。 */
  if (/const url = new URL\(req\.url/.test(文) && /let 本机地址/.test(文)) {
    /* 这正是我们想要的 —— 两不相干 */
  } else {
    throw new Error('找不到请求地址那句，或者本机地址没改名 —— 两者同名时外层会被遮蔽')
  }
})


/* ============================================================
   **跑完把测试自己造的东西清掉。**
   ------------------------------------------------------------
   每条测试里都有 finally，正常失败也收得掉。
   但**进程被超时掐掉时 finally 不会跑** —— 实测就留下过
   `__中文测试__`、`a`、`潮汐灯塔` 三个假工程，混在真工程里。
   （`潮汐灯塔` 那条最坑：测试名字写错了，反而把它建出来了。）

   所以再兜一道：凡是名字长得像测试的，一律扫掉。
   **只认前缀——绝不碰作者起的名字。**
   ============================================================ */
try {
  const 根 = join(HERE, 'projects')
  for (const f of readdirSync(根)) {
    if (/^__(中文测试|绝不该被建出来|临时新建|big|sorttest|mediatest|cleartest|guardtest|imptest|名字合法)__$/.test(f)) {
      try { rmSync(join(根, f), { recursive: true, force: true }); console.log('  · 清掉测试残留：' + f) } catch (e) {}
    }
  }
} catch (e) {}

/* ============================================================
   **③ 切换工程不许「抢浏览器」。**
   ------------------------------------------------------------
   用户报的：「我一点切换工程就自动换到了微软的那个浏览器」。

   前端拿到 `跳过去` 之后自己 `location.href = 跳过去` ——
   **同一个标签页就换过去了。** 而服务端那边又 `openBrowser` 一次，
   等于另开一个浏览器：人在火狐里干活，一点就被甩到 Edge 去。

   （这一条是「自己找浏览器」那次改出来的 —— 原来 openBrowser 只会
     `cmd /c start`，坏掉就静默失败；改成自己找之后它真的会开一个，
     于是这个多余调用从「没什么用」变成了「有害」。）
   ============================================================ */
T('切换工程：服务端不许再开一个浏览器', () => {
  const s = readFileSync(SRV, 'utf8')
  /* 把 /api/open-project 那一段抠出来看 */
  const 起 = s.indexOf("path === '/api/open-project'")
  if (起 < 0) throw new Error('找不到 /api/open-project —— 路径名改了？这条测试要跟着改')
  /* 到下一段 path 判断为止 */
  const 下一个 = s.indexOf("path === '/api/", 起 + 10)
  const 段 = s.slice(起, 下一个 > 0 ? 下一个 : 起 + 6000)
  if (段.indexOf('openBrowser(') >= 0) {
    throw new Error('这一段里还有 openBrowser —— 点「切换工程」会另开一个浏览器，把人从当前浏览器里甩出去')
  }
})

/* ============================================================
   **④ 导出不许静默。**
   ------------------------------------------------------------
   用户报的：「导出 png 时，没反应。」

   老写法是 `window.location.href = '/api/export?…'` —— 整件事甩给
   浏览器，页面上一个字都不说。浏览器拦了/取消了/弹了保存框，
   作者看到的都是「没反应」，而且**没有任何线索**能往下查。

   （同一台机器上实测：火狐正常下载，Edge 那条是「0 字节/已中断/
     连保存路径都没生成」—— 而页面上两边表现一模一样。）
   ============================================================ */
T('导出：两个按钮都走「取了字节再存」，而且不许再静默跳转', () => {
  const a = readFileSync(join(HERE, 'prototype', 'app.js'), 'utf8')
  if (a.indexOf('function 中转下载') < 0) throw new Error('没有 中转下载() —— 导出又会变成「点了没反应」')
  /* 两个按钮都得用它 */
  const 用 = (a.match(/中转下载\('/g) || []).length
  if (用 < 2) throw new Error('只有 ' + 用 + ' 处在用 中转下载 —— JSON 和 PNG 两个按钮都要走它')
  /* **不许再有那种静默跳转。**
     **先去掉注释再查** —— 上面那段说明里就写着老代码长什么样，
     直接全文搜会搜到自己写的注释，变成假红（第一次就中招了）。 */
  const 去注释 = a.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
  const 静默 = /location\.href\s*=\s*['"]\/api\/export/.exec(去注释)
  if (静默) throw new Error('还有静默跳转：' + 静默[0] + ' —— 成没成页面上都看不出来')
  /* 出问题要把地址给出来，不然作者没招 */
  if (a.indexOf('可以直接打开这个地址自己存') < 0) {
    throw new Error('导出失败时没把地址给出来 —— 那就只剩一句「没成」了')
  }
})
/* ============================================================
   **⑤ 切换工程：在当前标签页里换，不另开浏览器。**
   ------------------------------------------------------------
   用户：「不要跳到微软浏览器，就留在火狐的。」

   原来是靠服务端 openBrowser 开一个新窗口，然后前端印一句
   「浏览器开过去了」—— 人在火狐里干活，一点就被甩到 Edge，
   而当前标签页还留在原地，两头不着。

   现在服务端不开（谁在跑、想用哪个，它猜不着），前端 `location.href`。
   ============================================================ */
T('切换工程：前端要在当前标签页里换过去', () => {
  const p = readFileSync(join(HERE, 'prototype', 'projects.js'), 'utf8')
  if (p.indexOf('location.href = d.跳过去') < 0) {
    throw new Error('没在当前标签页里跳 —— 那就只能靠服务端另开一个浏览器了')
  }
  /* 服务端那边也不许再开 */
  const s = readFileSync(SRV, 'utf8')
  const 起 = s.indexOf("path === '/api/open-project'")
  const 下一个 = s.indexOf("path === '/api/", 起 + 10)
  if (s.slice(起, 下一个 > 0 ? 下一个 : 起 + 6000).indexOf('openBrowser(') >= 0) {
    throw new Error('/api/open-project 里又出现 openBrowser —— 点「切换工程」会另开一个浏览器')
  }
})

/* ============================================================
   **⑥ 浏览器偏好：正在跑的那个排前面。**
   ------------------------------------------------------------
   用户：「不要跳到微软浏览器，就留在火狐的。」

   光看「系统默认」不够 —— 默认可能是 Edge，而人一直在用火狐。
   **他手里开着哪个，就说明他想用哪个。**
   ============================================================ */
T('浏览器偏好：正在跑的那个排最前面', () => {
  const { 挑浏览器, 浏览器候选 } = STU
  /* 造一份名单：一只在跑、一只没跑，看排序 */
  const 假名单 = [
    { 路: 'C:\\a\\没跑.exe', 来源: '甲的' },
    { 路: 'C:\\b\\在跑.exe', 来源: '乙的' }
  ]
  /* 直接测那个重排逻辑：用真名单不方便（要看手里这台机器），
     所以这里测「两个都在候选表里时，挑出来的是排第一个的那个」。 */
  const 选 = 挑浏览器(假名单, () => true)
  if (!选 || 选.路 !== 'C:\\a\\没跑.exe') throw new Error('挑浏览器该按顺序挑第一个')
  /* 候选表本身：不管有没有在跑的，都得是**一大串**（不能因为认不出进程就空了） */
  const 单 = 浏览器候选(null, { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: '' })
  if (单.length < 6) throw new Error('候选表只剩 ' + 单.length + ' 个 —— 认进程那一步把候选吃掉了')
})

/* ============================================================
   **⑧ 一键制卡写盘时，不许把作者粘的故事抹掉。**
   ------------------------------------------------------------
   这一条只能按源码查 —— 抹故事那句在「写盘」的回调里，
   测试沙箱够不到（要等网络）。

   注意**跳过注释**：说明里就写着老代码长什么样，全文搜会搜到自己
   写的注释，变成假红（这一轮已经中过一次）。
   ============================================================ */
T('一键制卡：写盘那一段不许抹掉故事', () => {
  const m = readFileSync(join(HERE, 'prototype', 'make.js'), 'utf8')
  const 起 = m.indexOf('function 一键制卡写')
  if (起 < 0) throw new Error('找不到 一键制卡写 —— 名字改了？这条测试要跟着改')
  const 段 = m.slice(起, m.indexOf('function renderMakeCard', 起))
  const 去注释 = 段.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1')
  if (/MAKE\.故事\s*=\s*''/.test(去注释)) {
    throw new Error('写盘时把故事抹了 —— 作者粘进来的原文，页面会退回空白看着像全没了')
  }
})
/* ============================================================
   **⑨ 开浏览器：先看系统默认，再兜底。**
   ------------------------------------------------------------
   用户报的：「不要再用微软的浏览器了，就用我目前常用的浏览器。」

   查下来 `server.mjs` 那个清单**把 Edge 排在第一**，理由是
   「Windows 一定带着它，最不容易扑空」—— 那是**保证能开**的思路，
   完全不看「用户平常用哪个」。于是默认是火狐，工作台还是拉 Edge。

   （插件那边顺序是对的，所以点界面按钮是对、双击启动脚本是错 ——
     **两边不一样**，这也是为什么这毛病看着时有时无。）
   ============================================================ */
T('开浏览器：系统默认要排在常见位置前面', () => {
  const s = readFileSync(SRV, 'utf8')
  const 起 = s.indexOf('function 找浏览器exe(')
  if (起 < 0) throw new Error('找不到 找浏览器exe —— 名字改了？这条测试要跟着改')
  const 止 = s.indexOf('function openBrowser(url)', 起)
  const 段 = s.slice(起, 止 > 0 ? 止 : 起 + 4000)
  const i默认 = 段.indexOf('注册表里的默认浏览器()')
  const i常见 = 段.indexOf('const 单 = [')
  if (i默认 < 0) {
    throw new Error('没读系统默认 —— 用户默认是火狐，工作台还是会开 Edge')
  }
  if (i常见 < 0) throw new Error('常见位置那份兜底没了')
  if (i默认 > i常见) {
    throw new Error('系统默认排在常见位置后面 —— 那等于没读，Edge 还是先被挑中')
  }
  /* **配置里点名的必须排在最前。** 明确指定 > 一切猜测。 */
  const i配置 = 段.indexOf('cfg.studio.browser')
  if (i配置 < 0) throw new Error('没读 studio.browser —— 用户想钉死一个都不行')
  if (i配置 > i默认) throw new Error('配置指定的排在系统默认后面 —— 明确指定该优先')
})

/* ============================================================
   **⑩ 挑出来的那个 exe 必须真的能用。**
   ------------------------------------------------------------
   这条是**行为**测试，不是查源码：真读一次注册表、真挑一个，
   再确认那个文件在、而且是个文件。

   为什么值得测：注册表里**可能写着一个已经被卸掉的浏览器** ——
   这台机器上真的发生过（三条火狐记录里有两条指向不存在的目录）。
   挑到那种，spawn 会失败，而失败是**静默的**（catch 掉就走系统默认）。
   ============================================================ */
/* ============================================================
   **⑩ 挑出来的必须就是「系统默认」那一只（不是「随便一只」）。**
   ------------------------------------------------------------
   这条第一版写的是**「挑出来的是个真文件就行」** —— 结果一条都没抓到：
   我把读注册表那步弄坏，它会退回常见位置挑到 Edge，
   而 Edge **确实存在**，于是测试照样绿。
   **「挑了个能用的」和「挑了你常用的」是两件事。**

   现在这样验（**通用，不写死任何浏览器**）：
     ① 先算出机器上的系统默认是哪只（读注册表）
     ② 再让 `找浏览器exe(null)` 挑一次
     ③ 有默认 → 挑出来的**必须**是它；没默认 → 才允许兜底

   那台机器默认是火狐、这台是 Chrome、别人是 Edge —— 都照样对，
   因为比的不是具体名字，是「和系统默认一致吗」。
   ============================================================ */
/* ============================================================
   **独立算一次「这台机器的系统默认浏览器」。**
   ------------------------------------------------------------
   **不能拿被测代码去算它。** 我第一版就是这么写的：

     ① 调 server.mjs 里的 `注册表里的默认浏览器()` 当「应该是谁」
     ② 再调 `找浏览器exe()` 看「实际挑了谁」

   把①那段弄坏，**两边一起坏成同一个答案**（都退回 Edge），
   比较永远相等 —— 破坏验证报「没抓到」。

   **量尺和被测物分开，这是基本要求。**

   所以这里自己读一遍注册表（同一个机制，但**是另一段代码**）。
   通用：不假设是哪只浏览器，谁在这台机器上是默认就算谁。
   ============================================================ */
function 独立算系统默认() {
  try {
    const 读 = (键, 值) => {
      const 参 = ['query', 键]
      if (值) 参.push('/v', 值); else 参.push('/ve')
      const buf = execFileSync('reg', 参, { timeout: 8000, windowsHide: true })
      let 文 = buf.toString('utf8')
      if (文.indexOf('\uFFFD') >= 0) 文 = new TextDecoder('gbk').decode(buf)
      return 文
    }
    const 头 = 读('HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', 'ProgId')
    const pid = (/ProgId\s+REG_SZ\s+(.+)/.exec(头) || [])[1]
    if (!pid) return ''
    const m = /REG_(?:SZ|EXPAND_SZ)\s+(.+)/.exec(读('HKCR\\' + pid.trim() + '\\shell\\open\\command'))
    if (!m) return ''
    const p = /^\s*"([^"]+)"/.exec(m[1]) || /^\s*([^\s]+)/.exec(m[1])
    const 路 = p ? p[1].trim() : ''
    if (路 && /\.exe$/i.test(路) && existsSync(路)) return 路
    return ''
  } catch (e) { return '' }
}

T('开浏览器：挑出来的就是系统默认那一只', () => {
  const s = readFileSync(SRV, 'utf8')
  const 起 = s.indexOf('function 注册表里的默认浏览器()')
  const 止 = s.indexOf('function openBrowser(url)')
  if (起 < 0 || 止 < 0) throw new Error('抠不出发那段代码 —— 结构变了')
  const 段 = s.slice(起, 止)
  /* **用 new Function 在本地跑，不起子进程、不写临时文件。**
     ------------------------------------------------------------
     第一版是 `spawnSync(node, ['-e', 码])` —— **跑出来是空的**：
     同样的代码写成文件能跑，走 `-e` 就不执行（连 console.log 都不出，
     而退出码还是 0，最难查）。换成 new Function 之后干净又快。

     段里用到的东西从外面传进去（`process` 是全局的，不用传）。 */
  const 建 = (d) => new Function('execFileSync', 'TextDecoder', 'existsSync', 'statSync',
    d + String.fromCharCode(10) + 'return { 挑中: 找浏览器exe(null) }')
  const 参 = [execFileSync, TextDecoder, existsSync, statSync]
  const 果 = 建(段).apply(null, 参)
  const 路 = String(果.挑中 || '').trim()
  /* **量尺在被测物之外。**（见上面那段说明 —— 第一版拿它自己当尺，
     于是破坏之后两边一起错、比较永远相等。） */
  const 默认 = 独立算系统默认()

  if (!路) throw new Error('这台机器上一个浏览器都没挑出来 —— 会退回系统默认，那条路的成败看不见')
  if (!existsSync(路)) throw new Error('挑出来的这个不存在：' + 路 + ' —— spawn 会静默失败')
  if (!statSync(路).isFile()) throw new Error('挑出来的不是文件：' + 路)

  /* **关键的一条。** 有系统默认就必须挑它 ——
     这条一加，上面那个「退回 Edge」的破坏才抓得到。

     没默认（或默认指向一个已经被卸掉的）就跳过：
     那种情况本来就应该兜底，不该强求。 */
  if (默认) {
    if (路.toLowerCase() !== 默认.toLowerCase()) {
      throw new Error('系统默认是 ' + 默认 + '，却挑了 ' + 路 +
        ' —— 用户平常用哪个就该开哪个，不是「随便挑一个能用的」')
    }
  }
})
/* ============================================================
   **⑪ 不认识的参数要当场停下 —— 而且这个文件真的能跑起来。**
   ------------------------------------------------------------
   今天踩的：我写了一个 `node server.mjs --selftest`（顺手写的，
   以为是 `--test` 的别名）。它**不是**。

   后果：这行命令被当成**普通启动** —— 用默认工程名建了一个空工程
   「我的卡」（作者没建过的东西），然后占住一个端口一直跑，
   **安安静静地**，看起来像「自检卡住了」。

   加参数检查的时候又踩了第二个：我把检查包成
   `(function(){…})()`，而上一行 `const HERE = dirname(...)` **没分号**，
   于是被解析成 `dirname(...)(...)` —— 报「dirname(...) is not a function」，
   **整个文件跑不起来**。

   最要命的是：**`node --check` 是过的**（语法合法，运行期才炸）。
   所以这条测试**真的把进程跑一遍** —— 只查语法抓不到这类错。
   ============================================================ */
T('不认识的参数：停下，而且说清认识的都有哪些', () => {
  const r = spawnSync(process.execPath, [SRV, '--selftest'], { encoding: 'utf8', timeout: 20000, cwd: HERE })
  const 合 = String(r.stdout || '') + String(r.stderr || '')
  if (r.status === 0) {
    throw new Error('不认识 --selftest 却当成正常启动跑了（退出 0）—— 会静默建一个空工程并占住端口')
  }
  if (合.indexOf('不认识的参数') < 0) throw new Error('没说清是参数不认识：' + 合.slice(0, 160))
  if (合.indexOf('--selftest') < 0) throw new Error('没把那个错的参数打出来')
  /* **要把正确的列出来** —— 只报错不给出路，作者还是得翻源码 */
  if (合.indexOf('--project') < 0 || 合.indexOf('--test') < 0) {
    throw new Error('没列出认识的参数 —— 报了错但没给出路')
  }
})

T('这个文件真的能跑起来（--check 抓不到的那类错）', () => {
  /* **只查语法是不够的。** 上面那个 `dirname(...)(...)` 就是例证：
     `node --check` 绿灯，而文件一跑就炸。所以这里真跑一次。 */
  const r = spawnSync(process.execPath, [SRV, '--version'], { encoding: 'utf8', timeout: 20000, cwd: HERE })
  if (r.status !== 0) {
    throw new Error('--version 都没跑起来（退出 ' + r.status + '）：' + (String(r.stderr || '')).slice(0, 200))
  }
  const v = String(r.stdout || '').trim()
  if (!/^\d+\.\d+\.\d+/.test(v)) throw new Error('--version 打出来的不是版本号：' + JSON.stringify(v.slice(0, 60)))
})
if (fails.length) {
  console.log(fails.join('\n'))
  process.exitCode = 1
} else {
  console.log('启动那几条规矩都在 —— 名字写错会停、中文名能开、不替作者猜是哪张卡')
}
