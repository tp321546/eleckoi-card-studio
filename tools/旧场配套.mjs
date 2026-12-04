import { createHash } from 'node:crypto';

const 老程序 = '70524c47c23be7e0d3b4b118a613f7b688a4d1e69da38c0bc78baf3a7f4f1ee1';
const 旧版 = 老程序.slice(0, 8);
const 目录 = `cultivation/archive/${旧版}`;
const 指纹 = {
  'runtime.js': '37ab272977940de978c550879a6edcacd969b7f39e96c95da64896f1d4bd349d',
  'battle.js': '79a74d63e041943ab0c0a48f8b6fe3a059b4a05ccb140a02dcfa99c063d8066d',
  'battle.css': 'a67fee1668368558c9d354d30cbbdb63a0678b02186923f9dfe00afef436bd97',
};
const 摘要 = 数据 => createHash('sha256').update(数据).digest('hex');
const 原生 = 文件 => Buffer.from(文件.content, 'base64');
const 文本 = 文件 => 文件.encoding === 'base64'
  ? Buffer.from(文件.content, 'base64').toString('utf8')
  : String(文件.content);

export const 开战头 = 'async function 开战() {';
export const 旧经验读 = 'const v = 基线 || await 读变量();';
export const 新经验读 = 'const v = await __旧场经验基线(态, 基线 || await 读变量());';
export const 经验基线件 = 列 => `async function __旧场经验基线(态, 实) {
  if (!态 || !(态.结束 === '击杀' || 态.结束 === '投降') || (态.选项 && 态.选项.模式 === 'pokemon')) return 实;
  if (!实 || typeof 实 !== 'object' || Array.isArray(实)) throw new Error('旧场经验基线：基线不可读');
  const 白 = new Set(${JSON.stringify(列.filter(名 => 名.startsWith('经验_')))});
  const 名 = [];
  for (const u of Array.isArray(态.我方队) ? 态.我方队 : []) {
    const n = u && typeof u.名 === 'string' ? u.名 : '';
    const k = n ? '经验_' + n : '';
    if (k && 白.has(k) && !Object.hasOwn(实, k) && !名.includes(k)) 名.push(k);
  }
  if (!名.length) return 实;
  const 绑定 = window.galgameBattleRecovery;
  const 核对 = async () => {
    const 场 = await 桥.context.current();
    return !!绑定 && 绑定.archived === true && window.galgameBattleRecovery === 绑定 &&
      typeof 绑定.characterId === 'string' && typeof 绑定.conversationId === 'string' &&
      场 && 场.scope === 'current-character' && 场.surface === 'character-frontend' &&
      场.characterId === 绑定.characterId && 场.conversationId === 绑定.conversationId;
  };
  if (!(await 核对())) throw new Error('当前角色或对话已变化，旧战斗进度没有载入。');
  const 配置 = await 桥.variables.getConfig();
  if (!(await 核对())) throw new Error('当前角色或对话已变化，旧战斗进度没有保存。');
  if (!配置 || typeof 配置.activeVersionId !== 'string' || !配置.activeVersionId || !Array.isArray(配置.variables)) throw new Error('旧场经验基线：配置声明不可读');
  let 初 = 配置.initialStateJson;
  if (typeof 初 === 'string') {
    try { 初 = JSON.parse(初); } catch (e) { throw new Error('旧场经验基线：initialStateJson 不可读'); }
  }
  if (!初 || typeof 初 !== 'object' || Array.isArray(初)) throw new Error('旧场经验基线：initialStateJson 形状错误');
  const 基 = { ...实 };
  for (const k of 名) {
    const 项 = 配置.variables.filter(x => x && (x.id === k || x.title === k));
    if (项.length !== 1) throw new Error('旧场经验基线：声明不唯一 ' + k);
    const 声 = 项[0], 数文 = 声.defaultValue;
    if (声.id !== k || 声.title !== k || 声.enabled !== true || 声.objectId !== '' || 声.type !== 'number' || typeof 数文 !== 'string' || !/^[0-9]+$/.test(数文) || (数文.length > 1 && 数文[0] === '0')) throw new Error('旧场经验基线：声明不可用 ' + k);
    const 数 = Number(数文);
    if (!Number.isSafeInteger(数) || !Object.hasOwn(初, k) || typeof 初[k] !== 'number' || !Number.isSafeInteger(初[k]) || 初[k] !== 数) throw new Error('旧场经验基线：初值不一致 ' + k);
    基[k] = 数;
  }
  return 基;
}

`;
export const 防新战句 = '\n  return 动作提示("要开始新战斗，请先打开角色列表，再回到这段对话。");';

export function 队候选(队) {
  if (typeof 队 === "string") {
    try { const 解 = JSON.parse(队); if (typeof 解 === "string" || (解 && typeof 解 === "object")) 队 = 解; } catch {}
  }
  return ["经验话", ...(Array.isArray(队) ? 队 : [队]).flatMap(x => {
    const 名 = typeof x === "string" ? x : x && typeof x === "object" && typeof x.名 === "string" ? x.名 : "";
    return 名 ? ["等级_" + 名, "经验_" + 名] : [];
  })];
}

export function 旧场资源(旧文件, 新文件, 当前队伍, 守卫前缀) {
  if (typeof 守卫前缀 !== "string") throw new Error("守卫前缀必须是字符串");
  const 一 = (池, 路径) => {
    const 中 = 池.filter(x => x && x.path === 路径);
    if (中.length !== 1) throw new Error("文件必须唯一");
    return 中[0];
  };
  const 版文 = 文本(一(新文件, "cultivation/runtime.js"));
  const 版 = 版文.match(/根\.__战斗程序版本\s*=\s*(?:\\?)"([0-9a-fA-F]{64})(?:\\?)"\s*;/);
  const 新版本 = 版 && 版[1];
  if (!新版本 || 新版本.toLowerCase() === 老程序.toLowerCase()) return null;
  const 名 = ["runtime.js", "battle.js", "battle.css"];
  const 验 = d => {
    try {
      const 组 = 名.map(n => 一(旧文件, `${d}/${n}`));
      return 名.every((n, i) => 摘要(原生(组[i])).toLowerCase() === 指纹[n].toLowerCase()) ? 组 : null;
    } catch { return null; }
  };
  const 旧组 = 验("cultivation") || 验(目录);
  if (!旧组) return null;
  const 列表 = /(async function 写变量\(补, 选项\) \{\r?\n  const __白 = )(\[[^\r\n]*\]);/;
  const 取名单 = 源 => {
    if ((源.match(new RegExp(列表.source, "g")) || []).length !== 1) throw new Error("名单前缀必须唯一");
    const m = 列表.exec(源), 列 = JSON.parse(m[2]);
    if (!Array.isArray(列) || 列.some(x => typeof x !== "string")) throw new Error("名单格式错误");
    return {列, m};
  };
  const 旧源码 = 文本(旧组[1]), 旧抽 = 取名单(旧源码);
  const 新源码 = 文本(一(新文件, "cultivation/battle.js")), 新抽 = 取名单(新源码);
  const 合 = 旧抽.列.slice();
  for (const x of 队候选(当前队伍)) if (新抽.列.includes(x) && !合.includes(x)) 合.push(x);
  const m = 旧抽.m, 起 = m.index + m[1].length;
  const 控制源 = 旧源码.slice(0, 起) + JSON.stringify(合) + 旧源码.slice(起 + m[2].length);
  if (控制源.split(开战头).length !== 2) throw new Error("开战头必须唯一");
  const 文件 = 名.map((n, i) => ({path: `${目录}/${n}`, content: 旧组[i].content, encoding: "base64"}));
  if (控制源.split(旧经验读).length !== 2) throw new Error('经验读取必须唯一');
  const 正文 = 控制源
    .replace(旧经验读, 新经验读)
    .replace(开战头, 经验基线件(合) + 开战头 + 防新战句);
  文件.push({path: `${目录}/controller.js`, content: Buffer.from(守卫前缀 + 正文, "utf8").toString("base64"), encoding: "base64"});
  return {files: 文件, version: 老程序, entry: "controller.js"};
}

