/* ============================================================
   文档仓在哪 —— **唯一真源**
   ------------------------------------------------------------
   为什么要有这个文件（2026-10-24 踩的，见 E-284）：

   文档 2026-10-24 从桌面搬到了 `G:/ElecKoi/01-文档`，
   但三个脚本各自**写死了旧路径**：
     · `_devcheck/错题本体检.mjs`   join(根, '..', 'ElecKoi-文档-20261020')
     · `tools/生成错题索引.mjs`     同上
     · `tools/生成接口总表.mjs`     C:/Users/Admin/Desktop/ElecKoi-文档-20261020
   搬家之后三个**全部静默失效** —— 报的是「找不到错题本」，
   而门禁里那条红被当成「环境问题」混过去了。
   于是「每次开工前先看错题本」这条规矩，实际上空转了一整轮。

   同一个路径抄三份，改一次漏两次 —— 所以收成这一个文件。
   **新脚本要用文档仓，就 import 这里，别再自己拼路径。**

   用法：
     import { 文档仓, 错题本源, 错题本源们, 错题本索引, 方案清单 } from '../文档仓.mjs';
     （文档仓.mjs 在仓库根；从 tools/ 或 _devcheck/ 引都是 '../文档仓.mjs'）
     · `错题本源`  = 入口页 `LESSONS.md`
     · `错题本源们` = 条目所在的三份分册（要读条目就遍历它）

   换位置 / 换机器：设环境变量 `ELECKOI_DOCS` 指到文档仓即可，
   不用改代码。找不到时会把**试过的每一个路径**打出来。
   ============================================================ */

import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const 本目录 = fileURLToPath(new URL('.', import.meta.url));

/* 按「新位置 → 旧位置」顺序试。加新位置就往前面加，别改后面的 ——
   老机器上还可能是旧布局，留着不用花钱。 */
const 候选 = [
  process.env.ELECKOI_DOCS,
  join(本目录, '..', '..', '01-文档'),             /* G:/ElecKoi/01-文档（2026-10-24 起） */
  join(本目录, '..', 'ElecKoi-文档-20261020'),      /* 旧：与仓库同级 */
  join(本目录, '..', '..', 'ElecKoi-文档-20261020'),/* 旧：与 02-代码 同级 */
  join(homedir(), 'Desktop', 'ElecKoi-文档-20261020') /* 旧：桌面 */
].filter(Boolean).map((p) => resolve(p));

const 是新目录 = (p) => {
  try { return fs.statSync(p).isDirectory(); } catch (e) { return false; }
};

const 像文档仓 = (p) => 是新目录(join(p, '05-原始依据')) && 是新目录(join(p, '01-方案与清单'));

const 找到 = 候选.find(像文档仓);

if (!找到) {
  console.error('✗ 找不到文档仓。判据：目录下要有 `05-原始依据/` 和 `01-方案与清单/`。');
  console.error('  试过：');
  候选.forEach((p) => console.error('    ' + p));
  console.error('  文档仓换了位置的话，设 `ELECKOI_DOCS=<新路径>`，或改 文档仓.mjs 的候选表。');
  process.exit(1);
}

export const 文档仓 = 找到;
export const 原始依据 = join(文档仓, '05-原始依据');
/* 错题本 2026-10-25 按主题拆成三份（每份都要 < 320 KB / < 240 条），
   `错题本源` 仍是**入口页** `LESSONS.md`（查证入口 + 运行前必读 + 三份链接），
   条目在 `错题本源们` 这三份里。要用条目（索引、体检）就遍历 `错题本源们`。 */
export const 错题本源 = join(文档仓, '05-原始依据', 'LESSONS.md');
export const 错题本源们 = [
  join(文档仓, '05-原始依据', 'LESSONS-宿主与前端.md'),
  join(文档仓, '05-原始依据', 'LESSONS-战斗引擎.md'),
  join(文档仓, '05-原始依据', 'LESSONS-工具与流程.md')
];
export const 错题本索引 = join(文档仓, '05-原始依据', '错题本-按重要程度.md');
export const 方案清单 = join(文档仓, '01-方案与清单');

export default { 文档仓, 原始依据, 错题本源, 错题本源们, 错题本索引, 方案清单 };
