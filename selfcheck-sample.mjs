/* ============================================================
   自检样本 · 那套检查用的被试卡
   ------------------------------------------------------------
   用户：「初始工程必须是什么都没有的，不要带什么星辰物语这种，
          就是完全的空白卡，其他的能删的删，不能删的隐藏」

   所以：
     · 作者首次打开 → 建一张**空卡**（server.mjs 的 bootstrapIfEmpty）
     · 那套检查要的**有内容的**被试卡 → 藏在这儿，作者看不见

   样本长什么样：`tests/sample-project/`（16 条设定 + 4 条开场白 +
   3 条正则 + 3 个变量 + 10 张极小的图）。它是**模板** ——
   不在 projects/ 里，所以工作台的工程列表里永远看不到它。

   跑检查时把它复制成 `projects/.自检样本`（点开头 = 列工程不收），
   检查完就留在那儿（隐藏的），下次直接复用。

   为什么用「复制模板」而不是「程序生成」：条目在磁盘上是一份
   YAML front-matter 的 .md，而模型对象转成它要过 server.mjs 那层
   序列化。（以前有个 `seed.json` 干这事 —— 那是「首次运行灌示例卡」
   时代的产物，已经删了。）复制整份模板不用重写那个，
   也不会因为两边格式漂了而对不上。
   ============================================================ */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'

/* 点开头 —— `列工程()` 那条「点开头的不是工程」会把它挡在列表外，
   而 server.mjs 的 `内部工程名()` 让 CLI 点名打得开。 */
export const 样本名 = '.自检样本'
export const 模板目录 = 'tests/sample-project'

function 拷(从, 到) {
  mkdirSync(到, { recursive: true })
  for (const f of readdirSync(从, { withFileTypes: true })) {
    const a = join(从, f.name)
    const b = join(到, f.name)
    if (f.isDirectory()) { 拷(a, b); continue }
    copyFileSync(a, b)
  }
}

/* 样本在不在（有 vault/entries 就算在） */
export function 样本在(根) {
  return existsSync(join(根, 'projects', 样本名, 'vault', 'entries'))
}

/* ============================================================
   **确保样本在那儿。**
   ------------------------------------------------------------
   在 → 原样返回（**不动它**：那里面积着基线，删了就得重记）
   不在 → 从模板复制一份
   模板也没了 → 返回空字符串，调用方自己报错（别硬撑）
   ============================================================ */
export function 确保样本(根) {
  const 目标 = join(根, 'projects', 样本名)
  if (样本在(根)) return 目标
  const 模板 = join(根, 模板目录)
  if (!existsSync(join(模板, 'vault', 'entries'))) return ''
  try { rmSync(目标, { recursive: true, force: true }) } catch (e) {}
  拷(模板, 目标)
  return 目标
}

/* ============================================================
   **挑一张被试卡。**
   ------------------------------------------------------------
   优先样本；样本建不出来就退回「第一个有条目的工程」。
   两个都没有 → 空字符串（调用方该报错，而不是拿空白卡测）。

   为什么允许退回：别人可能自己建了张测试卡，或者样本被删了 ——
   那时候只要有一张有内容的卡，这套检查就还能跑。
   ============================================================ */
/* ============================================================
   **样本漂了要能看见。**
   ------------------------------------------------------------
   被试样本是从 `tests/sample-project/` 铺出来的。
   但**铺完之后它是活的** —— 检查会往里写东西（建条目再删、导一遍对账）。
   我一个破坏验证没收拾干净，样本就变成了「16 条但开场白 8 条」——
   而所有检查照样绿，因为没人比对过它和模板。

   这里只**报个数**，不改任何东西：跑 checkall 时一眼能看出漂没漂。
   （条目数不一样是正常的 —— 检查会临时建了又删；
     开场白和正则只增不减，对不上就是脏了。）
   ============================================================ */
export function 样本对不上(根) {
  const 读 = function (p, 取) { try { return 取(JSON.parse(readFileSync(p, 'utf8'))) } catch (e) { return -1 } }
  const a = join(根, 'projects', 样本名, 'vault')
  const b = join(根, 模板目录, 'vault')
  const 项 = function (p) { return 读(p, function (x) { return (x.items || []).length }) }
  const 则 = function (p) { return 读(p, function (x) { return Array.isArray(x) ? x.length : (x.rules || []).length }) }
  const 差 = []
  if (项(a + '/openings.json') !== 项(b + '/openings.json')) {
    差.push('开场白 ' + 项(a + '/openings.json') + '（模板 ' + 项(b + '/openings.json') + '）')
  }
  if (则(a + '/regex.json') !== 则(b + '/regex.json')) {
    差.push('正则 ' + 则(a + '/regex.json') + '（模板 ' + 则(b + '/regex.json') + '）')
  }
  return 差
}

/* ============================================================
   **样本里必须带 runtime-card.json。**
   ------------------------------------------------------------
   那个文件是**服务端运行时生成**的（`writeRuntimeCard()`），
   铺样本的逻辑不会做它。

   原来就靠「先跑过 checkall（它起服务，顺手生成一份）」兜着 ——
   一旦把 `projects/.自检样本` 删掉，`plugin-selftest` 立刻红一片
   「读不到运行文件」「星尘剑没进设定库」。
   （我清工程的时候踩到了：测试顺序变成 plugin-selftest 在前、
     checkall 在后，于是它拿不到那份文件。）

   现在模板里直接带一份（`tests/sample-project/vault/runtime-card.json`），
   铺出来就有，不依赖跑的先后。
   **改样本条目之后要重生成那一份**（跑一次 checkall 就刷新了）。
   ============================================================ */
export function 样本缺运行卡(根) {
  const p = join(根, 'projects', 样本名, 'vault', 'runtime-card.json')
  return !existsSync(p)
}

export function 挑被试(根) {
  if (确保样本(根)) return 样本名
  let 们 = []
  try { 们 = readdirSync(join(根, 'projects'), { withFileTypes: true }) } catch (e) { return '' }
  for (const d of 们) {
    if (!d.isDirectory() || d.name.charAt(0) === '.') continue
    const 条 = join(根, 'projects', d.name, 'vault', 'entries')
    if (!existsSync(条)) continue
    let 数 = 0
    const 走 = (q) => {
      for (const f of readdirSync(q, { withFileTypes: true })) {
        const p = join(q, f.name)
        if (f.isDirectory()) { 走(p); continue }
        if (f.name.endsWith('.md')) 数++
      }
    }
    try { 走(条) } catch (e) {}
    if (数) return d.name
  }
  return ''
}

/* ============================================================
   **把样本从模板重铺一遍。**
   ------------------------------------------------------------
   检查会往样本里写东西（这是故意的 —— 要验真的读写）。
   偶尔会收拾不干净（我一个破坏验证就把它留成了「16 条但开场 8 条」）。
   那种时候跑这个就干净了：

       node selfcheck-sample.mjs --重置

   注意：**基线文件也一起没** —— 下次 checkall 会重记一份。
   ============================================================ */
if (process.argv.includes('--重置')) {
  const 根 = process.cwd()
  const 目标 = join(根, 'projects', 样本名)
  rmSync(目标, { recursive: true, force: true })
  const 做出来 = 确保样本(根)
  console.log(做出来 ? ('样本重铺好了：' + 做出来) : '模板不在，铺不出来（看 ' + 模板目录 + '）')
  process.exitCode = 做出来 ? 0 : 1
}