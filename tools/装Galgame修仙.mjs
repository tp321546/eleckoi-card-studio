import { 出战斗前端, 取全局变量名单 } from './出战斗前端.mjs';
import { 解析卡包 } from './出总页.mjs';

const 控件标记 = '<!-- galgame-cultivation-controls -->';
export const 修仙舞台资源 = Object.freeze(['cultivation/battle.css', 'cultivation/runtime.js', 'cultivation/battle.js']);
const 舞台样式 = `
  #galgame-cultivation { max-height: min(36vh, 320px); overflow: auto; }
  #galgame-cultivation #bt-root { max-height: none; }
  #galgame-cultivation :is(#bt-chat, #bt-gear, #bt-set) { display: none !important; }
  #galgame-cultivation-toggle { margin-bottom: 6px; }
`;

export function 装修仙舞台(html, 组件) {
  for (const marker of [控件标记, '</head>', '</body>']) {
    if (html.split(marker).length !== 2) throw new Error(`Galgame 舞台入口需要唯一的 ${marker} 标记`);
  }
  for (const key of ['骨架', '样式', '启动', '脚本']) {
    if (typeof 组件?.[key] !== 'string' || !组件[key].trim()) throw new Error(`修仙舞台组件缺少${key}`);
  }
  const controls = '<button type="button" id="galgame-cultivation-toggle" aria-controls="galgame-cultivation" hidden>修仙</button>' +
    '<section id="galgame-cultivation" aria-label="修仙操作" hidden>' + 组件.骨架 + '</section>';
  return {
    html: html.replace(控件标记, () => controls)
      .replace('</head>', '<link rel="stylesheet" href="cultivation/battle.css">\n</head>')
      .replace('</body>', '<script src="cultivation/runtime.js"></script>\n<script type="module" src="cultivation/battle.js"></script>\n</body>'),
    files: {
      [修仙舞台资源[0]]: 组件.样式 + 舞台样式,
      [修仙舞台资源[1]]: 组件.启动,
      [修仙舞台资源[2]]: 组件.脚本
    }
  };
}

export function 编修仙舞台(根, html, 卡) {
  const 模组 = 卡.战斗模组;
  const 解析 = 解析卡包(卡);
  if (!解析 || !['cultivation', 'generic'].includes(解析.id)) throw new Error('Galgame 舞台的战斗目前只支持修仙或通用玩法');
  if (解析.id === 'generic' && !解析.包) throw new Error('Galgame 通用战斗需要选中且已解析的规则包');
  const 声明 = typeof 卡.variable_config === 'string' ? JSON.parse(卡.variable_config).variables : 卡.variables;
  const 果 = 出战斗前端(根, {
    卡, Galgame舞台: true, 模式: 解析.id, 包: 解析.id,
    世界: 解析.id === 'cultivation' ? 模组.世界 : null,
    已解析包: 解析.id === 'generic' ? 解析.包 : null,
    内建覆盖包: 解析.id === 'cultivation' && 解析.内建覆盖 ? 解析.包 : null,
    队伍: 模组.队伍, 敌方: 模组.敌方队 || 模组.敌 || [],
    变量们: 取全局变量名单(声明)
  });
  if (果.错 || !果.组件) throw new Error(果.错 || '修仙战斗组件未生成');
  return { ...装修仙舞台(html, 果.组件), 战斗包: { 模式: 解析.id, 名: 解析.名, 来源: 解析.来源 } };
}
