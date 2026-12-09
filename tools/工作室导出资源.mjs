import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { collectServerDependencies } from './服务器依赖.mjs';
import { 初始玩法包文件 } from '../lib-initial-gameplay.mjs';

/* 页面资源的唯一读路径：开发仓库与安装包布局不同，按文件而不是按目录判断。
   开发仓库：galgame前端项目/页面/<文件>
   插件安装：galgame/页面/<文件>（工作室导出资源映射后的布局）
   目录存在不代表文件存在 —— 安装包只带 galgame前端项目/页面/引擎.js，
   用目录存在性会把玩家会话脚本指向缺文件的目录（2026-11-20 ENOENT）。 */
export function 页面资源路径(HERE, 文件名) {
  const 候选 = [
    join(HERE, 'galgame前端项目', '页面', 文件名),
    join(HERE, 'galgame', '页面', 文件名),
  ];
  const 命中 = 候选.find(p => existsSync(p));
  if (!命中) throw new Error('找不到 galgame 页面资源：' + 文件名 + '（找过：' + 候选.join('；') + '）');
  return 命中;
}

// 独立工作室与插件工作室共用动态导出资源，不把卡型/战斗规则合并。
export function 工作室导出资源(HERE) {
const galgame件 = []   /* [源相对路径, 目标相对路径] */
for (const f of ['编译.mjs', '节点声明.mjs', '图适配.mjs', '支线序列化.mjs', '引擎桥.mjs', '打包.mjs', '校验前端zip.mjs', '亲近边界.js']) {
  galgame件.push(['galgame前端项目/tools/' + f, 'galgame/tools/' + f])
}
galgame件.push(
  ['galgame前端项目/数值模型.mjs', 'galgame/数值模型.mjs'],
  ['galgame前端项目/galgame一键制卡·提示词规范.md', 'galgame/galgame一键制卡·提示词规范.md'],
  ['galgame前端项目/galgame变量与EJS·自动配置清单.md', 'galgame/galgame变量与EJS·自动配置清单.md'],
  ['词条内部清单.md', '词条内部清单.md']
)
for (const f of ['index.html', '引擎.js', '记录.js', '存档前情.js', 'replay-view.js', '跨窗.js', '导入说明.md', '玩家会话操作.js', '玩家会话菜单.js']) {
  galgame件.push(['galgame前端项目/页面/' + f, 'galgame/页面/' + f])
}
(function 收素材(目录, 前缀) {
  let 里 = []
  try { 里 = readdirSync(目录, { withFileTypes: true }) } catch (e) { return }
  for (const e of 里) {
    const 相 = 前缀 + '/' + e.name
    if (e.isDirectory()) { 收素材(join(目录, e.name), 相); continue }
    galgame件.push(['galgame前端项目/页面/assets' + 相, 'galgame/页面/assets' + 相])
  }
})(join(HERE, 'galgame前端项目', '页面', 'assets'), '')

/* ============================================================
   **总页模板 + 出包工具（B50-3 · 2026-10-26）**
   ------------------------------------------------------------
   插件版 server.mjs 的 `现编前端` 现在会分叉：卡上有战斗模组 →
   惰性 import `tools/出总页.mjs` 出「总页 + 战斗包」。
   这三份必须跟着插件走，否则**别人装的那份**一导战斗卡就报
   「没有总页模板」—— 开发机上永远复现不出来（E-058 那一类）。

   为什么保持同样的相对路径（frontend/总页、tools/）：
   `出总页.mjs` 用 `dirname(dirname(import.meta.url))` 当根，
   模板写的是 `frontend/总页/index.html` —— 换一个位置就要在工具里加分支。
   ============================================================ */
const 总页件 = [
  ...Object.values(初始玩法包文件).map(file => [file, file]),
  /* 通用默认世界（2026-11-25）：正式新建作品的默认世界源；
     创建工程时由 lib-project-setup 读取并用自由包编译，不发公共包。 */
  ['data/generic/世界定义.json', 'data/generic/世界定义.json'],
  ['frontend/总页/index.html', 'frontend/总页/index.html'],
  /* T29 普通页 adapter：tools/出总页.mjs 导出期直接读取（不是静态 import），
     干净构建必须随总页件复制；prototype/剧情事件.js 等核心依赖由 收集原型 复制。 */
  ['frontend/总页/剧情事件.js', 'frontend/总页/剧情事件.js'],
  ['frontend/总页/剧情媒体.js', 'frontend/总页/剧情媒体.js'],
  ['frontend/总页/普通回复.js', 'frontend/总页/普通回复.js'],
  ['frontend/总页/普通历史.js', 'frontend/总页/普通历史.js'],
  ['frontend/总页/普通场景音.js', 'frontend/总页/普通场景音.js'],
  ['frontend/总页/节点视频.js', 'frontend/总页/节点视频.js'],
  ['frontend/总页/玩家存档.js', 'frontend/总页/玩家存档.js'],
  ['frontend/总页/玩家开局.js', 'frontend/总页/玩家开局.js'],
  ['frontend/总页/跑团页.js', 'frontend/总页/跑团页.js'],
  ['tools/出总页.mjs', 'tools/出总页.mjs'],
  ['tools/出战斗前端.mjs', 'tools/出战斗前端.mjs'],
  ['tools/前端包资源拆分.mjs', 'tools/前端包资源拆分.mjs'],
  ['tools/生成TRPG运行时.mjs', 'tools/生成TRPG运行时.mjs'],
  /* 普通剧情配置静态导入及作者公开样本保留真源相对路径；galgame镜像不能替代这些路径。 */
  ['tools/普通剧情配置.mjs', 'tools/普通剧情配置.mjs'],
  ['galgame前端项目/tools/图适配.mjs', 'galgame前端项目/tools/图适配.mjs'],
  ['galgame前端项目/页面/引擎.js', 'galgame前端项目/页面/引擎.js'],
  ['tools/例子/普通剧情清晨.storymap.json', 'tools/例子/普通剧情清晨.storymap.json'],
  ['tools/普通剧情桥-作者JSON配置.md', 'tools/普通剧情桥-作者JSON配置.md'],
  /* Babel 解析器：独立工作室与插件包都需随附解析器本体、MIT 许可证与来源声明。 */
  ['vendor/babel-parser/index.cjs', 'vendor/babel-parser/index.cjs'],
  ['vendor/babel-parser/LICENSE', 'vendor/babel-parser/LICENSE'],
  ['vendor/babel-parser/provenance.json', 'vendor/babel-parser/provenance.json'],
]
const seen=new Set(总页件.map(p=>p[1]));
for(const file of collectServerDependencies(HERE,'tools/出总页.mjs')) { if(!seen.has(file)){总页件.push([file,file]);seen.add(file);} }
return {galgame件,总页件};
}
