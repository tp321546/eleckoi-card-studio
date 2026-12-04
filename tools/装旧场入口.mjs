import { createHash } from 'node:crypto';
import { 旧场资源, 开战头, 防新战句, 经验基线件, 旧经验读, 新经验读, 队候选 } from './旧场配套.mjs';
import { 载入战斗, 守卫前缀 } from './旧场选择.mjs';

const 控制 = new Set(['cultivation/archive/70524c47/controller.js']);
const 运行 = 'cultivation/runtime.js';
const 载入 = 'cultivation/studio-battle-loader.js';
const 旧签 = ['battle.js'].map(入口 => `<script src="cultivation/runtime.js"></script>\n<script type="module" src="cultivation/${入口}"></script>`);
const 新签 = '<script type="module" src="cultivation/studio-battle-loader.js"></script>';
const 证明 = '00928ca12c9e811933631d181828b5e3f144865626fdeb6953eb5e104b80be3e';

const 文本 = f => Buffer.from(f.content, 'base64').toString(), 编码 = s => Buffer.from(s).toString('base64');
const 同 = (a, b) => a.encoding === b.encoding && a.content === b.content;
const 找 = (files, path) => files.find(f => f.path === path);
const 摘要 = s => createHash('sha256').update(s).digest('hex');

const 白行 = 文 => {
  const 前 = 'async function 写变量(补, 选项) {\n  const __白 = ', 位 = 文.indexOf(前);
  if (位 < 0 || 文.indexOf(前, 位 + 前.length) >= 0) return null;
  const 行始 = 位 + 前.length, 行终 = 文.indexOf('\n', 行始);
  if (行始 <= 0 || 行终 < 0) return null;
  const 行 = 文.slice(行始, 行终), 开 = 行.indexOf('['), 闭 = 行.lastIndexOf(']');
  if (开 !== 0 || 闭 < 开 || 行.slice(闭 + 1).trim() !== ';') return null;
  try {
    const 列 = JSON.parse(行.slice(0, 闭 + 1));
    return Array.isArray(列) && 列.every(x => typeof x === 'string') ? { 列, 行始, 闭 } : null;
  } catch { return null; }
};
const 已证 = (f, 旧列) => {
  const 原 = Buffer.from(f.content, 'base64'), 字 = 原.toString();
  if (!Buffer.from(字).equals(原)) return false;
  let 核 = 字.startsWith(守卫前缀) ? 字.slice(守卫前缀.length) : 字;
  const 战 = 核.indexOf(开战头);
  if (战 < 0 || 核.indexOf(开战头, 战 + 1) >= 0) return false;
  const 句 = 开战头 + 防新战句;
  if (核.startsWith(句, 战)) 核 = 核.slice(0, 战) + 开战头 + 核.slice(战 + 句.length);
  const 基线件 = 经验基线件(旧列);
  const 修数 = 核.split(基线件).length - 1, 新数 = 核.split(新经验读).length - 1;
  if (修数 || 新数) {
    if (修数 !== 1 || 新数 !== 1 || 核.includes(旧经验读)) return false;
    核 = 核.replace(基线件, '').replace(新经验读, 旧经验读);
  }
  const 旧白 = 白行(核);
  if (!旧白 || !Array.isArray(旧列) || JSON.stringify(旧白.列) !== JSON.stringify(旧列)) return false;
  return 摘要(核.slice(0, 旧白.行始) + '[]' + 核.slice(旧白.行始 + 旧白.闭 + 1)) === 证明;
};

const 载入组 = (哈希, 元) => {
  const 拼 = sep => `(${载入战斗.toString()})(${JSON.stringify(哈希)}${sep}${JSON.stringify(元)});\n`;
  return [拼(', '), 拼(','), 拼(', ').trimEnd(), 拼(',').trimEnd()];
};
const 认载入 = (文, 元) => {
  const 字 = 文.replace(/\r\n?/g, '\n');
  const 位 = 字.lastIndexOf(')("');
  if (!字.startsWith('(') || 位 < 1) return false;
  const 体 = 字.slice(1, 位), 尾 = 字.slice(位 + 2);
  const 末 = 尾.endsWith(');\n') ? 尾.length - 3 : 尾.endsWith(');') ? 尾.length - 2 : -1;
  if (末 < 0) return false;
  let 参;
  try { 参 = JSON.parse(`[${尾.slice(0, 末)}]`); } catch { return false; }
  if (!Array.isArray(参) || 参.length !== 2) return false;
  const [哈希, 元信息] = 参;
  if (typeof 哈希 !== 'string' || !/^[0-9a-fA-F]{64}$/.test(哈希)) return false;
  if (!元信息 || typeof 元信息 !== 'object' || Array.isArray(元信息)
    || Object.keys(元信息).sort().join(',') !== 'entry,version'
    || typeof 元信息.version !== 'string' || 元信息.version.toLowerCase() !== 元.version.toLowerCase()
    || !['battle.js', 'controller.js'].includes(元信息.entry)) return false;
  return 体 === 载入战斗.toString().replace(/\r\n?/g, '\n') || ['a3ee041794df743d128ca144ee8f92901ab7f39597045e85b53df499109fb096', 'ac53a3ad43b9f0ff31a9dad8a3cbc935416330a812e7b3e1c38802bb043c0e94'].includes(摘要(体));
};
const 是控 = path => path === 'controller.js' || path.endsWith('/controller.js');

export function 装旧场入口(同步项目, 旧项目, 旧队伍, 当前队伍) {
  let 档案;
  try {
    档案 = 旧场资源(旧项目.files, 同步项目.files, 当前队伍, 守卫前缀);
  } catch {
    return 同步项目;
  }
  if (!档案 || !Array.isArray(档案.files)) return 同步项目;
  const 原表 = new Map(同步项目.files.map(f => [f.path, f]));
  const 档案表 = new Map();
  for (const f of 档案.files) {
    if (!f || typeof f.path !== 'string' || 档案表.has(f.path)) return 同步项目;
    档案表.set(f.path, f);
    if (!控制.has(f.path) && 原表.has(f.path) && !同(原表.get(f.path), f)) return 同步项目;
    if (是控(f.path) && !控制.has(f.path)) return 同步项目;
  }
  let files = [...同步项目.files];
  for (const f of 档案.files) {
    if (控制.has(f.path)) {
      const 旧控 = 原表.get(f.path);
      if (!旧控) files.push(f);
      else if (!同(旧控, f)) {
        const 签战 = 档案.files.find(x => x.path === "cultivation/archive/70524c47/battle.js");
        const 旧战 = 找(旧项目.files, 'cultivation/battle.js');
        const 签白 = 签战 && 白行(文本(签战)), 旧白 = 旧战 && 白行(文本(旧战));
        if (!签白 || !旧白) return 同步项目;
        const 旧列 = 签白.列.slice();
        for (const x of 队候选(旧队伍)) if (旧白.列.includes(x) && !旧列.includes(x)) 旧列.push(x);
        if (!已证(旧控, 旧列)) return 同步项目;
        files = files.map(x => x === 旧控 ? f : x);
      }
    } else if (!原表.has(f.path)) files.push(f);
  }
  if (new Set(files.map(f => f.path)).size !== files.length) return 同步项目;

  const 运行文件 = 找(files, 运行);
  const 匹配 = 运行文件 && 文本(运行文件).match(/__战斗程序版本\s*=\s*\\?["']([0-9a-fA-F]{64})\\?["']/);
  if (!匹配) return 同步项目;
  const 元 = { version: 档案.version, entry: 档案.entry };
  const 新载入 = 载入组(匹配[1], 元)[0], 旧载入 = 找(files, 载入);
  if (!旧载入) files.push({ path: 载入, encoding: 'base64', content: 编码(新载入) });
  else {
    const 旧文 = 文本(旧载入);
    if (旧文 !== 新载入 && !认载入(旧文, 元)) return 同步项目;
    if (旧文 !== 新载入) files = files.map(x => x === 旧载入 ? { ...x, content: 编码(新载入) } : x);
  }

  const 索引 = 找(files, 'index.html'), 索引文 = 索引 && 文本(索引);
  const 旧行 = [...new Set(旧签.flatMap(s => s.split('\n')))];
  if (!索引) return 同步项目;
  const 旧 = 旧签.find(s => 索引文.split(s).length === 2);
  if (旧) {
    if (索引文.includes(新签) || 旧行.some(t => 索引文.split(t).length !== (旧.split('\n').includes(t) ? 2 : 1))) return 同步项目;
    files = files.map(x => x === 索引 ? { ...x, content: 编码(索引文.replace(旧, 新签)) } : x);
  } else if (索引文.split(新签).length !== 2 || 旧行.some(t => 索引文.split(t).length !== 1)) return 同步项目;
  const 战 = 找(files, 'cultivation/battle.js');
  if (战) {
    const 战文 = 文本(战);
    if (!战文.startsWith(守卫前缀))
      files = files.map(x => x === 战 ? { ...x, content: 编码(守卫前缀 + 战文), encoding: "base64" } : x);
  }
  return { ...同步项目, files };
}
