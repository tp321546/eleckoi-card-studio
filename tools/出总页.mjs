/* ============================================================
   tools/出总页.mjs · 把「总页」打成 ElecKoi 认的前端包
   ============================================================
   为什么要有这一步（2026-10-25）：
   一张卡通吃三种玩法 → 只能有一个 root 页。这一页就是那个 root。

   包里的三样（和 `打包战斗前端.mjs` 同一个格式，别发明第二套）：
     eleckoi.frontend.json   清单（manifestVersion / sdkVersion / entryFile / bindings）
     index.html              自足总页（零外链）
     导入说明.md              两步 + 它是什么

   跑法：node tools/出总页.mjs
         node tools/出总页.mjs <卡目录 | card.json> [--出 <目录>]
   产物：dist/总页/前端包.zip + dist/总页/导入说明.md

   ------------------------------------------------------------
   **B50-3（2026-10-26）：战斗包要注进页面。**
   ------------------------------------------------------------
   病根：总页里的 `CARDINFO` 是空的，于是 `宝可梦卡.开战()` 一律回落
   宝可梦包（`prototype/宝可梦卡.js:468-469` 推 包id、`:507-511` 取规则包）——
   修仙/魔法卡在页面上「能打」，只是**按宝可梦规则算**，一句错都不报。

   光注 `CARDINFO.战斗模组.模式` 不够：模式只定 `包id`，
   真正决定公式的是 `o.包.规则包()`。不传包 → 规则包 null →
   `战斗模块` 兜「没有规则包 = 减法」、克制表退宝可梦属性系
   （`prototype/战斗模块.js:76-81`、`:2137-2151`）。

   所以这里在**出包这一层**把包解析好（和 `战斗进卡` / `战斗模组页` 同一个
   顺序），把整份包 JSON 注进页面 —— 页面只拿一份现成的，不再现编：
     ① 包覆盖（作者贴的整包）  ② 自造世界（自由包.翻译）
     ③ 模组.包（宝可梦数据.包按名）  ④ 模式（模式选择.取 → 包按名）
     显式未知模式或显式坏包报错；未填写模式的旧卡仍按宝可梦查内建包。
   为什么不把这段编译放页面里：卡里的运行时缺件是**静默降级**，
   而这里缺件是**打不出包**（`编总页` 直接抛），作者能看见。
   ============================================================ */
import fs from 'node:fs';
import vm from 'node:vm';
import { join, dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { 建包 } from '../lib-zip.mjs';
import { 拆分前端资源 } from './前端包资源拆分.mjs';
import { 卡战斗模组, 出战斗前端, 取全局变量名单, 读玩家战斗运行时 } from './出战斗前端.mjs';
import { 普通剧情凭据身份, 校验原生声明 } from './普通剧情配置.mjs';
import { 页面资源路径 } from './工作室导出资源.mjs';
import { 规范作品标识, 作品标识自卡, 作品标识入卡, 确保工程作品标识 } from '../lib-work-identity.mjs';
import { 装效果环境, 从路径, 默认效果库路径 } from './效果库导出.mjs';
import { 投影玩家战斗模组, 投影玩家战斗规则包 } from '../lib-player-png-projection.mjs';
import '../prototype/跑团判据.js';
import '../prototype/跑团内核.js';

const 根 = dirname(dirname(fileURLToPath(import.meta.url)));
const 源 = join(根, 'frontend/总页/index.html');
const 默认出 = join(根, 'dist/总页');
const 运行路 = join(根, 'prototype/data/战斗运行时.js');
const 内联标 = '/* __内联战斗页__ */';
const 包标 = '/* __战斗包__ */';

const 文 = (x) => (x == null ? '' : String(x).trim());

/* ============================================================
   T-33 七模板注册表：浏览器与 Node 共用同一份
   prototype/主题模板.js。这里用 vm 取 window.主题模板，避免
   再维护一份导出端名单（server.mjs 也从本文件转出）。
   ============================================================ */
let 主题模板桥 = null;
function 主题模板库() {
  if (主题模板桥) return 主题模板桥;
  const 沙 = { console };
  沙.window = 沙; 沙.globalThis = 沙;
  vm.createContext(沙);
  vm.runInContext(fs.readFileSync(join(根, 'prototype/主题模板.js'), 'utf8'), 沙, { filename: '主题模板.js' });
  if (!沙.主题模板 || typeof 沙.主题模板.规整皮肤 !== 'function') throw 编不出('prototype/主题模板.js 缺少注册表接口');
  主题模板桥 = 沙.主题模板;
  return 主题模板桥;
}

/** 玩家界面样式的合法值（与制作区下拉同源）。 */
export function 界面样式们() { return 主题模板库().皮肤们(); }
/** 按卡型可用的界面样式（普通卡不出 Gal 三套）。 */
export function 可用界面样式们(卡型) { return 主题模板库().可用皮肤们(卡型); }
/** 旧卡缺失 / 非法 / 卡型不适用 = 随作品。 */
export function 规整界面样式(值) { return 主题模板库().规整皮肤(值); }
/** 按卡型规整：普通卡存了雨幕等 Gal 样式时回落到随作品。 */
export function 规整界面样式按卡型(值, 卡型) {
  const s = 规整界面样式(值);
  return 可用界面样式们(卡型).indexOf(s) >= 0 ? s : '随作品';
}
/** 皮肤 → 主题描述（默认背景等）；「随作品」返回 null。 */
export function 主题信息(皮肤) { return 主题模板库().主题信息(皮肤); }
/** 皮肤 → 默认场景（源文件在插件内）；没有默认底图返回 null。 */
export function 默认场景(皮肤) { return 主题模板库().默认场景(皮肤); }

function 解析主题默认场景(默认背景) {
  if (!默认背景) return null;
  const 名0 = basename(默认背景);
  const 源0 = join(根, 'prototype', '主题资产', '场景', 名0);
  if (fs.existsSync(源0)) return { 源图: 源0, 路径: 默认背景 };
  if (/\.png$/i.test(名0)) {
    const 源webp = join(根, 'prototype', '主题资产', '场景', 名0.replace(/\.png$/i, '.webp'));
    if (fs.existsSync(源webp)) return { 源图: 源webp, 路径: String(默认背景).replace(/\.png$/i, '.webp') };
  }
  return null;
}

/** 导出用主题描述：只有默认场景图真的在插件里时才写进卡，避免指着缺图。 */
export function 主题信息带图(皮肤) {
  const t = 主题信息(皮肤);
  if (!t || !t.默认背景) return t;
  const 命 = 解析主题默认场景(t.默认背景);
  t.默认背景 = 命 ? 命.路径 : null;
  return t;
}

/** 模板 id → 导出用主题描述；默认场景图不存在时清空路径（不指着缺图）。 */
export function 主题信息带图按模板(id) {
  const t = 主题模板库().主题信息按模板(id);
  if (!t || !t.默认背景) return t;
  const 命 = 解析主题默认场景(t.默认背景);
  t.默认背景 = 命 ? 命.路径 : null;
  return t;
}

/* ============================================================
   按真实战斗模式取导出主题（T-33 审核订正 · 2026-11-26）
   ------------------------------------------------------------
   · pokemon：永远用注册表登记的 pokemon 专用空场 arena.png。
     宝可梦作者不需要、也不应该被要求改选「修仙山水」等皮肤；
     老卡即使残留别的界面样式，也以真实战斗包 id 为准。
   · cultivation / generic：作者显式选了同族皮肤才用皮肤主题，
     否则 cultivation 用模式登记的默认场景；generic 仍无图、也不凭空
     给旧卡加主题（没有显式皮肤就保持无主题）。
   · 没有战斗模式：维持旧卡口径，只按作者皮肤；「随作品」= null。
   ============================================================ */
export function 主题信息随模式(模式, 界面样式, 卡型) {
  const id = 文(模式);
  const 皮肤 = 规整界面样式按卡型(界面样式, 卡型 || 'normal');
  const 显式 = 皮肤 !== '随作品' ? 主题信息带图(皮肤) : null;
  if (id === 'pokemon') return 主题信息带图按模板('pokemon');
  if (id === 'cultivation') {
    const 皮肤模板 = 皮肤 !== '随作品' ? (主题模板库().按皮肤(皮肤)?.id || '') : '';
    return 皮肤模板 === 'cultivation' ? 显式 : 主题信息带图按模板('cultivation');
  }
  if (id === 'generic') {
    const 皮肤模板 = 皮肤 !== '随作品' ? (主题模板库().按皮肤(皮肤)?.id || '') : '';
    return 皮肤模板 === 'generic' ? 显式 : null;
  }
  return 显式;
}

/** 卡 + 解析结果 → { 有制作, 界面样式, 主题 }；导出与注入共用同一口径。 */
function 卡主题(卡, 解析, 卡型) {
  const 有制作 = !!(卡 && 卡.制作区 && typeof 卡.制作区 === 'object');
  const 界面样式 = 规整界面样式按卡型(有制作 ? 卡.制作区.界面样式 : '', 卡型 || 'normal');
  return { 有制作, 界面样式, 主题: 主题信息随模式(解析?.id || '', 界面样式, 卡型 || 'normal') };
}

/* 所有失败都带这两个词（「战斗」「前端」）：导出口要拿它给作者看，
   门禁也拿它判「不许静默退回 galgame」。 */
function 编不出(话) {
  return new Error('战斗前端编不出来：' + 话);
}

function 读运行时() {
  if (!fs.existsSync(运行路)) throw 编不出('没有 prototype/data/战斗运行时.js —— 先跑 node tools/生成战斗运行时.mjs');
  const s = fs.readFileSync(运行路, 'utf8');
  if (!s) throw 编不出('prototype/data/战斗运行时.js 是空的');
  return s;
}

/** 把 战斗页.js 载进沙箱，取那几个纯函数的源码 */
function 取战斗页函数() {
  const 沙 = {
    console, Math, JSON, Number, String, Boolean, Array, Object, isFinite, parseInt, parseFloat,
    Date, RegExp, Error, Set, Map,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }
  };
  沙.window = 沙; 沙.globalThis = 沙; 沙.global = 沙;
  vm.createContext(沙);
  vm.runInContext(fs.readFileSync(join(根, 'prototype/战斗页.js'), 'utf8'), 沙, { filename: '战斗页' });
  const B = 沙.战斗页;
  if (!B || typeof B.出招一次 !== 'function' || typeof B.还原态 !== 'function') {
    throw 编不出('战斗页.js 没有导出 出招一次 / 还原态（P3 的执行入口）');
  }
  /* **顺序不能反**：这些拼出来是 `var X = <函数表达式>`，不是提升的声明。
     `一行` 用 `状态名`、`队伍行` 用 `一行`、`出招一次` 用 `事件话`。 */
  const 序 = ['状态名', '一行', '队伍行', '瘦态', '事件话', '背包落回', '出招一次', '回填招式', '还原态'];
  const 缺 = 序.filter((k) => typeof B[k] !== 'function');
  if (缺.length) throw 编不出('战斗页.js 少了这些函数，总页拼不出来：' + 缺.join('、'));
  return 序.map((k) => '  var ' + k + ' = ' + B[k].toString() + ';').join('\n');
}

/** 装一份「卡内运行时」：解析包要用它自己的数据层（宝可梦数据 / 战斗规则包 / 模式选择 / 自由包） */
function 载沙箱(选项) {
  const o = 选项 || {};
  const 沙 = {
    console, Math, JSON, Number, String, Boolean, Array, Object, isFinite, parseInt, parseFloat,
    Date, RegExp, Error, Set, Map, Promise, setTimeout,
    CONFIG: {}, CARDINFO: {},
    document: {
      getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
      addEventListener: () => {}, body: { insertAdjacentHTML: () => {} }
    },
    location: { hash: '' }
  };
  沙.window = 沙; 沙.globalThis = 沙; 沙.global = 沙;
  vm.createContext(沙);
  /* 运行时是「先赋值一个大字符串，再执行它」两步（和页面 `__按需运行时` 一样） */
  vm.runInContext(读运行时(), 沙, { filename: '战斗运行时.js' });
  if (!沙.__战斗运行时) throw 编不出('战斗运行时.js 里没有 window.__战斗运行时（文件被改坏了？）');
  vm.runInContext(沙.__战斗运行时, 沙, { filename: '战斗运行时（内容）' });
  /* 这两个不在运行时包里（运行时是「卡里需要的」，这两个是「出包时需要的」）：
       · 模式选择：模式 id → 规则包文件名
       · 自由包：作者自造世界的编译器（页面里不跑编译器，见 出战斗前端 那段说明） */
  for (const f of ['prototype/模式选择.js', 'prototype/自由包.js']) {
    const p = join(根, f);
    if (!fs.existsSync(p)) throw 编不出('没有 ' + f + '（解析战斗包要用）');
    vm.runInContext(fs.readFileSync(p, 'utf8'), 沙, { filename: f });
  }
  /* 效果库 + 效果实例库：作者预览里它们在页面上，`自由包.翻译` 才能把
     「系效果」和实例参翻进包。导出环境必须补上同一份，否则玩家只读包、
     预览与成品两套结果（2026-11-23 修复）。缺文件/缺数据不拦导出。 */
  const 效果数据 = o.效果库数据 || (o.效果库路径 ? 从路径(o.效果库路径) : null);
  try {
    装效果环境(沙, 根, 效果数据, (源, 名) => vm.runInContext(源, 沙, { filename: 名 }));
  } catch (e) { /* 效果库是可选增强：注不进就退回修复前行为，不让整张卡出不来 */ }
  if (!沙.宝可梦数据 || typeof 沙.宝可梦数据.包按名 !== 'function') {
    throw 编不出('运行时里没有 宝可梦数据.包按名（解析战斗包要用）');
  }
  return 沙;
}

/* ============================================================
   **卡 → 这一场该用哪个包**（唯一一处解析）
   ------------------------------------------------------------
   顺序照 `战斗进卡.计划` / `战斗模组页.当前包` 的口径合并，冲突时以
   先确认玩法，再按整包覆盖 > 自造世界 > 点名包 > 内建模式取规则。
   `可改` 最后套（和 `战斗进卡` 一致：作者改的参数要落进真正结算的那个包）。
   ============================================================ */
/** 这张卡要不要走「总页 + 战斗包」（唯一的判据，server.mjs 的分叉也用它） */
export function 有战斗包(卡) {
  return !!卡战斗模组(卡);
}

// 默认修仙包只封入当前战斗配置实际引用的实例。
function 绑定实例(模组, 自由包) {
  const id们 = new Set();
  const 名们 = new Set();
  function 收(对象) {
    if (!对象 || typeof 对象 !== 'object') return;
    if (Array.isArray(对象.效果们)) {
      for (const 条 of 对象.效果们) {
        if (!条 || !条.类 || 条.类型) continue;
        const id = 文(条.效果id);
        const 名 = 文(条.效果名 || 条.名);
        if (id) id们.add(id);
        else if (名) 名们.add(名 + '\u0000' + 文(条.类));
      }
    }
    for (const 子 of Object.values(对象)) 收(子);
  }
  收(模组);
  if (!id们.size && !名们.size) return [];
  return 自由包.效果实例快照({ 模式: 'cultivation' }, 条 =>
    id们.has(条.id) || 名们.has(条.名 + '\u0000' + 条.类));
}

export function 解析卡包(卡, 选项) {
  const 模组 = 卡战斗模组(卡);
  if (!模组) return null;
  const 沙 = 载沙箱(选项);
  const D = 沙.宝可梦数据;
  const M = 沙.模式选择;
  const Z = 沙.自由包;
  const R = 沙.战斗规则包;
  const 原模式 = 文(模组.模式);
  const 判能力 = 沙.战斗包?.判能力;
  if (typeof 判能力 !== 'function') throw 编不出('缺少中央战斗模式判据');
  // 保留旧卡未填模式时现有的宝可梦查包口径。显式模式不能落入该分支。
  const 卡模式 = 原模式 ? 判能力({ 模式: 模组.模式 }).模式 : 'pokemon';
  if ((模组.模式 != null && typeof 模组.模式 !== 'string') || !卡模式) {
    throw 编不出('不支持战斗模组.模式「' + 原模式 + '」，请重新选择玩法');
  }
  const 世界原模式 = globalThis.战斗模组判据.世界战斗模式(模组);
  const 世界模式 = 世界原模式 === undefined ? null : 判能力({ 模式: 世界原模式 }).模式;
  if (世界原模式 !== undefined && (typeof 世界原模式 !== 'string' || !世界模式)) {
    throw 编不出('不支持世界的战斗模式「' + 文(世界原模式) + '」，请回到造世界重新选择');
  }
  if (世界模式 && 原模式 && (世界模式 === 'pokemon') !== (卡模式 === 'pokemon')) {
    throw 编不出('世界的战斗模式与当前卡不属于同一体系，请为宝可梦与修仙／通用分别使用对应的世界');
  }
  const id = 世界模式 || 卡模式;

  const 内建覆盖 = !!(世界模式 || 原模式) && id !== 'generic' && (模组.包覆盖 != null || 模组.世界 != null);
  let 包, 来源;
  if (模组.包覆盖 != null) {
    包 = 模组.包覆盖;
    来源 = '卡上的整包覆盖';
    验规则包(包, 来源);
  } else if (模组.世界 != null) {
    const 世 = 模组.世界?.定义 ?? 模组.世界;
    if (!世 || typeof 世 !== 'object' || Array.isArray(世)) throw 编不出('战斗模组.世界定义必须是对象');
    来源 = '自造世界（自由包.翻译）';
    try {
      const 问题 = Z.校验(世);
      const 红 = 问题.filter(x => x.级别 === '红');
      if (红.length) throw new Error(红.map(x => x.话 || x.码).join('；'));
      包 = Z.翻译(世);
    } catch (e) { throw 编不出('战斗模组.世界定义不可用：' + e.message); }
    验规则包(包, 来源);
  } else {
    const 点名 = 文(模组.包);
    const 默认名 = M.取(id)?.规则包;
    if (模组.包 != null && typeof 模组.包 !== 'string') throw 编不出('战斗模组.包必须是规则包名');
    if (点名) {
      包 = D.包按名(点名);
      if (!包) throw 编不出('认不出战斗模组.包「' + 点名 + '」');
      if (原模式 && 默认名 && D.包按名(默认名)?.id !== 包.id) {
        throw 编不出('战斗模组.包「' + 点名 + '」与模式「' + id + '」不匹配');
      }
      来源 = '模组.包 = ' + 模组.包;
    } else {
      if (!默认名) throw 编不出('模式「' + id + '」必须提供可用的规则包或自造世界');
      包 = D.包按名(默认名);
      来源 = '模式 ' + id + ' → ' + 默认名;
    }
  }
  if (!包) throw 编不出('认不出这张卡的战斗包（模式 ' + id + '）');
  包 = 投影玩家战斗规则包(包, id);
  if (id === 'cultivation' && 模组.世界 == null && 模组.包覆盖 == null) {
    const 实例 = 绑定实例(模组, Z);
    if (实例.length) 包 = { ...包, 效果实例: 实例 };
  }
  if (R && typeof R.可改应用 === 'function') {
    try {
      const 应用 = R.可改应用(包, 模组.可改 || {});
      if (应用 && 应用.包) 包 = 应用.包;
    } catch (e) { /* 可改套不上不该让整张卡出不来；默认参数照样能打 */ }
  }
  /* 世界级结果档 > 卡级可改（2026-11-20）：卡里那份 `可改['战斗.结果档']`
     是页面写回时保留的旧值；有效配置在世界。导出必须先取世界，
     再套卡级可改，否则作者在世界里改的五档会被卡级旧六档反盖。 */
  if (模组.世界 != null) {
    const 世 = 模组.世界?.定义 ?? 模组.世界;
    const 世规 = 世 && 世.战斗规则;
    if (Array.isArray(世规?.结果档) && 世规.结果档.length) {
      包 = Object.assign({}, 包, {
        引擎: Object.assign({}, 包.引擎 || {}, {
          结果档: 世规.结果档.map(文).filter(Boolean)
        })
      });
    }
  }
  if (内建覆盖) {
    const 内建 = D.包按名(M.取(id)?.规则包)?.引擎;
    if (!内建 || 包.引擎?.数值管线 !== 内建.数值管线 || 包.引擎?.伤害公式 !== 内建.伤害公式) {
      const 字段 = 模组.包覆盖 != null ? '包覆盖' : '世界';
      throw 编不出('战斗模组.' + 字段 + '的数值管线或伤害公式与模式「' + id + '」不匹配');
    }
    验规则包(包, '内建玩法的整包覆盖');
  }
  if (id === 'generic') {
    const 宝可梦包 = D.包按名(M.取('pokemon')?.规则包);
    if (包.id === 宝可梦包.id || 包.引擎?.数值管线 === 宝可梦包.引擎.数值管线 ||
        包.引擎?.伤害公式 === 宝可梦包.引擎.伤害公式) {
      throw 编不出('通用模式不能使用宝可梦规则包或宝可梦数值管线与伤害公式');
    }
  }
  return { id, 世界模式, 名: 文(包.名) || 文(包.id) || id, 来源, 包, 内建覆盖 };

  function 验规则包(规则, 路径) {
    if (!规则 || typeof 规则 !== 'object' || Array.isArray(规则)
        || !Array.isArray(规则.属性系?.项) || !规则.属性系.项.length) {
      throw 编不出(路径 + '缺少有效的规则包或属性系');
    }
    const 红 = R.校验(规则).filter(x => x.级别 === '红');
    if (红.length) throw 编不出(路径 + '不可用：' + 红.map(x => x.话 || x.码).join('；'));
  }
}

/** JSON → 能安全放进 `<script>` 的一行（`</script`、U+2028/2029 都会提前截断脚本） */
function 安全JSON(x) {
  return JSON.stringify(x)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/* 同一张卡跨宿主的便携作品标识：导出时算一次，写进页面给 玩家存档.js 读。
   前端不重算，避免每台机器各算一份而与存档不一致。 */
function 注入作品标识(页文, 标识) {
  if (!标识 || !标识.作品id) return 页文;
  const 标 = '<script>window.__ElecKoiCardIdentity = ' + 安全JSON(标识) + ';</script>\n';
  if (页文.indexOf('<head>') >= 0) return 页文.replace('<head>', '<head>\n' + 标);
  const m = /<head\b[^>]*>/i.exec(页文);
  if (m) return 页文.slice(0, m.index + m[0].length) + '\n' + 标 + 页文.slice(m.index + m[0].length);
  return 页文;
}

export function 生成剧情素材脚本(媒体, 隐藏 = [], 普通消息 = false) {
  const 源 = fs.readFileSync(join(根, 'frontend/总页/剧情媒体.js'), 'utf8');
  const 表 = 安全JSON(媒体.表);
  const 规则 = 安全JSON(媒体.附件规则 || []);
  return { 名: 'story-media.js', 据: Buffer.from(源 +
    '\nwindow.剧情媒体 = window.制作素材显示.创建(' + 表 + ', new Set(' + 安全JSON(隐藏) + '), ' + 规则 + ', ' + !!普通消息 + ');\n') };
}

/* ============================================================
   玩家存读档（非 Gal 入口 · 2026-11-23）
   ------------------------------------------------------------
   普通消息流/总页与自动战斗页共用同一套玩家会话面板：
     · 存档前情.js 负责历史摘要（不改）
     · 玩家存档.js 只把「当前卡 + 当前会话」的变量/消息/可恢复界面快照收成单文件
     · 玩家会话操作.js / 玩家会话菜单.js 是既有共享面板
   宝可梦自动战斗页自己会挂共享面板，所以这里只给脚本、不再挂第二次；
   修仙/通用自动战斗页与普通消息流由下面这段启动器挂一次。
   ============================================================ */
function 读玩家存档资源() {
  const 列表 = [
    ['存档前情.js', 页面资源路径(根, '存档前情.js')],
    ['玩家存档.js', join(根, 'frontend/总页/玩家存档.js')],
    ['玩家会话操作.js', 页面资源路径(根, '玩家会话操作.js')],
    ['玩家会话菜单.js', 页面资源路径(根, '玩家会话菜单.js')]
  ];
  return 列表.map(([名, 路]) => {
    if (!fs.existsSync(路)) throw 编不出('找不到玩家存读档依赖：' + 名 + '（' + 路 + '）');
    return { 名, 据: fs.readFileSync(路) };
  });
}

function 生成玩家存档启动(自动战斗, 跑团) {
  const 战 = !!自动战斗;
  /* 00153：自动战斗页开场/日常没有战斗。战斗页每帧 画() 会把
     window.__普通战斗进行中 写成明确布尔值；这里只认明确的 false
     为可操作，属性未写入/不可读时仍按战斗中保护。
     普通消息流没有战斗页，维持既有 false。 */
  return [
    '(function(){',
    '  "use strict";',
    '  var 已挂 = false;',
    '  function 报(话) { try { window.__玩家存档启动错误 = String(话); } catch (e) {} try { console.warn("[玩家存档] " + 话); } catch (e) {} }',
    '  function 菜单位() {',
    '    var n = document.getElementById("player-save-nav");',
    '    if (n && n.isConnected) return n;',
    '    var 锚 = document.querySelector("#bt-shell .bt-v2-head") ||',
    '      document.querySelector("#bt-shell .bt-v2-bottom") ||',
    '      document.getElementById("top") || document.body;',
    '    n = document.createElement("div");',
    '    n.id = "player-save-nav";',
    '    n.className = "player-save-nav";',
    '    n.style.display = "inline-flex";',
    '    n.style.alignItems = "center";',
    '    if (锚 && 锚.appendChild) 锚.appendChild(n);',
    '    return n;',
    '  }',
    '  function 上次回复() {',
    '    if (' + 战 + ') {',
    '      var 列 = document.querySelectorAll("#bt-chat > .bt-msg");',
    '      var 末 = 列[列.length - 1];',
    '      return 末 && 末.classList && 末.classList.contains("bt-msg-ai") ? 末 : null;',
    '    }',
    '    var 消息 = document.querySelectorAll("#msgs .m.ai");',
    '    return 消息.length ? 消息[消息.length - 1] : null;',
    '  }',
    '  function 输入位() {',
    '    return ' + (战 ? 'document.getElementById("bt-say-row")' : 'document.getElementById("bar")') + ';',
    '  }',
    '  function 普通消息过滤(msg) {',
    '    var 原文 = String(msg && msg.content || "");',
    '    var 文 = 原文.replace(/@@O[\\s\\S]*?@@/g, "").trim();',
    '    if (!文) return false;',
    '    if (window.存档前情 && window.存档前情.标记 && 原文.indexOf(window.存档前情.标记) === 0) return false;',
    '    if (原文.includes("@@") || 原文.includes("%%") || 原文.includes("％％") || (window.输出协议 && typeof window.输出协议.取声明 === "function" && window.输出协议.取声明(原文).length > 0)) return false;',
    '    return true;',
    '  }',
    '  function 起() {',
    '    if (已挂 || !window.ElecKoiReady || !window.玩家会话操作 || !window.玩家会话菜单) return;',
    '    window.ElecKoiReady.then(function (api) {',
    '      if (已挂) return;',
    '      var 操作;',
    '      try { 操作 = window.玩家会话操作.创建(api, 普通消息过滤); }',
    '      catch (e) { 报("会话操作不可用：" + ((e && e.message) || e)); return; }',
    '      var 宿主 = {',
    '        输入: 输入位,',
    '        上次回复: 上次回复,',
    ...(战 ? ['        读档后刷新: function (会话ID) { return window.__战斗页.读档后刷新(会话ID); },'] : []),
    ...(跑团 ? ['        跑团读档: function (会话ID, 变量, 读消息, 写入) { return window.跑团前端.导入存档(api, 会话ID, 变量, 读消息, 写入); },'] : []),
    '        战斗中: function () { return ' + (战 ? 'window.__普通战斗进行中 !== false' : 'false') + '; }',
    '      };',
    '      try {',
    '        window.玩家会话菜单.挂载(操作, 菜单位, 输入位, api, 宿主);',
    '        已挂 = true;',
    '      } catch (e) { 报("会话面板挂载失败：" + ((e && e.message) || e)); }',
    '    }).catch(function (e) { 报("等待宿主接口失败：" + ((e && e.message) || e)); });',
    '  }',
    '  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", 起, { once: true });',
    '  else 起();',
    '})();'
  ].join('\n');
}

function 挂玩家存读档(页文, 选项) {
  const o = 选项 || {};
  const 资源 = 读玩家存档资源();
  if (页文.indexOf('<head>') < 0) throw 编不出('页面没有 <head>，玩家存读档脚本挂不上');
  /* 内联而不是 `<script src>`：自动战斗页的既有门禁要求正式 route 页面
     在拆分资源前不出现外链脚本；`拆分前端资源` 会按同一顺序把内联段
     拆成 zip 内的独立脚本，依赖仍然随包走。 */
  const 载入 = 资源.map(r => '<script>\n' +
    r.据.toString('utf8').replace(/<\/script/gi, '<\\/script') + '\n</script>').join('\n');
  页文 = 页文.replace('<head>', '<head>\n' + 载入);
  /* 宝可梦自动战斗页自己会挂共享面板；再挂一次就是两套 UI。 */
  const 需要启动 = !(o.自动战斗 && o.模式 === 'pokemon');
  if (需要启动) {
    if (!/(<\/body>\s*<\/html>\s*)$/i.test(页文)) throw 编不出('页面末尾没有 </body></html>，玩家存读档启动器挂不上');
    const 启动 = 生成玩家存档启动(!!o.自动战斗, !!o.跑团).replace(/<\/script/gi, '<\\/script');
    页文 = 页文.replace(/(<\/body>\s*<\/html>\s*)$/i, function (m) {
      return '<script>' + 启动 + '</script>\n' + m;
    });
  }
  return { 页文, 资源: [] };
}

/* ============================================================
   注入段：页面读它（`frontend/总页/index.html` 的 `装卡包()`）
     window.CARDINFO   —— 战斗模组（`开战()` 已经从 `根.CARDINFO` 读 模式/物品绑定）
     window.__战斗包   —— 编译好的整包（页面注册进 `战斗包` 再开战）
   为什么两样都要：`模式` 决定 `包id`（物品绑定按 id 查表），
   整包决定公式；只给一样就是「看着按修仙、算着按宝可梦」。
   包覆盖 / 世界 已经编译进 `__战斗包`，CARDINFO 里删掉 —— 不然同一份包
   在页面里存两遍（包覆盖可能几十万字）。

   T-33：没有战斗、但有 `制作区.界面样式` 的普通卡也要注入 CARDINFO
   （否则作者皮肤在无战斗普通卡上静默丢失）。这种情况只合并 制作区，
   不写 战斗模组，也不写 __战斗包，宿主已有的 CARDINFO 键原样保留。
   ⚠ 自动战斗页不要调用本函数（它会写 __战斗包）；用下面的 制作注入段。
   ============================================================ */
/* ============================================================
   剧情收服 / 物品获赠（T29）的纯剧情输入
   ------------------------------------------------------------
   纯剧情卡没有战斗包，也没有 `__战斗包`。这里只认作者显式配置的
   `剧情事件`；没有配置的旧卡一个字节都不动（不注入、不扫描）。
   ============================================================ */
function 取剧情配置(卡) {
  if (!卡) return null;
  let 配 = 卡.剧情事件;
  if (!配 && 卡.战斗模组) 配 = 卡.战斗模组.剧情事件;
  return 配 && typeof 配 === 'object' && !Array.isArray(配) ? 配 : null;
}

function 取剧情物品绑定(卡) {
  if (!卡) return null;
  const 绑 = 卡.物品绑定 || (卡.战斗模组 && 卡.战斗模组.物品绑定);
  return 绑 && typeof 绑 === 'object' && !Array.isArray(绑) ? 绑 : null;
}

function 取剧情队伍(卡) {
  if (!卡) return null;
  const 队 = 卡.队伍 || (卡.战斗模组 && 卡.战斗模组.队伍);
  return Array.isArray(队) ? 队 : null;
}

function 卡模式id(卡) {
  const m = 卡 && (卡.战斗模组 || (卡.CARDINFO && 卡.CARDINFO.战斗模组));
  return 文(m && m.模式).toLowerCase();
}

function 是宝可梦卡(卡) {
  const m = 卡模式id(卡);
  if (m === 'pokemon' || m === '宝可梦') return true;
  const 配 = 取剧情配置(卡);
  const j = 文(配 && (配.包id || 配.模式)).toLowerCase();
  return j === 'pokemon' || j === '宝可梦';
}

/* 纯剧情页只装合法类型需要的最小既有依赖：物品目录 / 战利 / 灵石 / 材料。
   不把整份战斗运行时塞进普通卡；缺件时导出直接报错，避免页面上线后
   才变成“每个合法请求都暂缓”。 */
function 读剧情依赖() {
  const 清单 = [
    ['物品绑定', 'prototype/物品绑定.js'],
    ['战利', 'prototype/战利.js'],
    ['灵石', 'prototype/灵石.js'],
    ['材料', 'prototype/材料.js']
  ];
  const 出 = 清单.map(([名, 相对]) => {
    const 路 = join(根, 相对);
    if (!fs.existsSync(路)) throw 编不出('剧情事件缺少依赖：' + 名 + '（' + 相对 + '）');
    return fs.readFileSync(路, 'utf8');
  });
  /* 术语是灵石改名的既有映射（资源.货币.*）。有就带上，让合法别名也能认；
     没有不算缺件，canonical 名仍可用。 */
  const 术语路 = join(根, 'prototype/术语.js');
  if (fs.existsSync(术语路)) 出.push(fs.readFileSync(术语路, 'utf8'));
  return 出;
}

function 注入段(卡, 解析) {
  const { 有制作, 界面样式, 主题 } = 卡主题(卡, 解析, 'normal');
  /* 纯剧情卡没有战斗模组，也可能需要作者的剧情事件配置（T29）。
     它不依赖战斗包，所以单独注入到 CARDINFO.剧情事件 / 物品绑定 / 队伍。 */
  const 剧情配 = 取剧情配置(卡);
  const 剧情开 = !!(剧情配 && 剧情配.启用 !== false && !是宝可梦卡(卡));
  if (!卡 || (!解析 && !有制作 && !剧情开)) return '';
  const 模组 = { ...投影玩家战斗模组(卡战斗模组(卡) || {}, 解析?.id) };
  delete 模组.包覆盖;
  delete 模组.世界;
  /* 作者选的视觉样式（可选稳定字段）：随 CARDINFO 一起注入总页/战斗页。
     只传样式名与主题描述，不把整份制作区搬进页面；缺省 = 随作品。
     主题按真实包 id / 模式取：pokemon 自动用 arena.png，不要求作者改皮肤。 */
  const 卡信息 = {};
  if (解析) 卡信息.战斗模组 = 解析.世界模式 ? { ...模组, 模式: 解析.id } : 模组;
  if (剧情开) {
    卡信息.剧情事件 = 剧情配;
    /* 纯剧情卡没有 `战斗模组` 可挂目录；把作者目录和单位模板放到
       CARDINFO 顶层，核心的 `取目录` / `单位档` 直接读这一份。
       有战斗包时目录已经在 `战斗模组` 里，不重复塞。 */
    if (!解析) {
      const 绑 = 取剧情物品绑定(卡);
      if (绑) 卡信息.物品绑定 = 绑;
      const 队 = 取剧情队伍(卡);
      if (队) 卡信息.队伍 = 队;
    }
  }
  if (有制作 || 主题) {
    卡信息.制作区 = { 界面样式 };
    if (主题) 卡信息.制作区.主题 = 主题;
  }
  const 头 = 解析 ? [
    '/* ============================================================',
    '   战斗包（B50-3 · 由 tools/出总页.mjs 注入，别手改）',
    '   ------------------------------------------------------------',
    '   模式：' + 解析.id,
    '   包名：' + 解析.名,
    '   来源：' + 解析.来源,
    '   ============================================================ */'
  ] : [
    '/* ============================================================',
    '   制作区主题（T-33 · 由 tools/出总页.mjs 注入，别手改）',
    '   ============================================================ */'
  ];
  return [
    '',
    ...头,
    // 保留配置中的稳定引用，由播放器在当前角色上下文解析。宿主装配 HTML 时也会扫描字面引用。
    'window.CARDINFO = Object.assign({}, window.CARDINFO || {}, ' +
      安全JSON(卡信息).replace(/asset:\/\//gi, 'asset:\\u002f\\u002f') + ');',
    ...(解析 ? ['window.__战斗包 = ' + 安全JSON({ id: 解析.id, 名: 解析.名, 来源: 解析.来源, 包: 解析.包 }) + ';'] : []),
    ''
  ].join('\n');
}

/* ============================================================
   自动战斗页专用注入（T-33 审核订正 · 2026-11-26）
   ------------------------------------------------------------
   自动战斗页在自身启动脚本里已经写入了 `战斗模组` 和编译好的包。
   这里只补作者界面样式与默认主题：
     · 绝不写 `__战斗包`；
     · 绝不重写 `CARDINFO.战斗模组`；
     · 注入点在 `<head>`，UI 在自身启动时就能读到；
     · 同时给出 `data-electheme` / `data-elc-theme` /
       `--elc-theme-bg` / `--author-scene-image`，UI 可直接消费。
   旧的 `</body>` 前整段注入会重写战斗包/全局，且要等页面启动后才生效。
   ============================================================ */
function 主题CSS值(路径) {
  return 'url(' + JSON.stringify(String(路径 || '')) + ')';
}
function 模式主题名(模式) {
  return 模式 === 'cultivation' ? 'xiuxian'
    : (模式 === 'generic' ? 'generic' : (模式 === 'pokemon' ? 'pokemon' : ''));
}
function 作者皮肤名(界面样式) {
  return ({
    修仙山水: 'cultivation',
    通用港口: 'generic',
    雨幕: 'rain',
    夏纸: 'summer',
    雪境: 'snow'
  })[界面样式] || '';
}
function 制作注入段(卡, 解析) {
  const { 有制作, 界面样式, 主题 } = 卡主题(卡, 解析, 'normal');
  const 模式 = 解析?.id || '';
  if (!有制作 && !主题) return '';
  const 卡信息 = { 制作区: { 界面样式 } };
  if (主题) 卡信息.制作区.主题 = 主题;
  const 主题数据 = {
    模式,
    模板: 主题?.模板 || '',
    界面样式,
    皮肤: 主题?.皮肤 || '',
    默认背景: 主题?.默认背景 || null,
    场景名: 主题?.场景名 || '',
    默认人物: false
  };
  const 主题色 = 模式主题名(模式);
  /* 宝可梦只认 data-electheme=pokemon；残留的作者皮肤不再挂到它身上。
     修仙 / 通用也只挂同族皮肤，避免 data-author-skin 与真实模式打架。 */
  const 皮肤原 = 模式 === 'pokemon' ? '' : 作者皮肤名(界面样式);
  const 皮肤 = (!模式 || (模式 === 'cultivation' && 皮肤原 === 'cultivation')
    || (模式 === 'generic' && 皮肤原 === 'generic')) ? 皮肤原 : '';
  return [
    '',
    '/* ============================================================',
    '   T-33 自动战斗页主题（由 tools/出总页.mjs 注入，别手改）',
    '   只补 制作区 / 主题；不写 战斗模组，也不写 __战斗包。',
    '   ============================================================ */',
    'window.CARDINFO = Object.assign({}, window.CARDINFO || {}, ' +
      安全JSON(卡信息).replace(/asset:\/\//gi, 'asset:\\u002f\\u002f') + ');',
    '(function(){',
    '  var 主题 = ' + 安全JSON(主题数据).replace(/asset:\/\//gi, 'asset:\\u002f\\u002f') + ';',
    '  try { window.__ElecKoiTheme = Object.assign({}, window.__ElecKoiTheme || {}, 主题); } catch (e) {}',
    '  var 根 = document.documentElement;',
    '  if (!根) return;',
    '  try {',
    ...(主题色 ? ['    根.setAttribute("data-electheme", "' + 主题色 + '");'] : []),
    ...(主题?.模板 ? ['    根.setAttribute("data-elc-theme", "' + 主题.模板 + '");'] : []),
    ...(皮肤 ? ['    根.setAttribute("data-author-skin", "' + 皮肤 + '");'] : ['    根.removeAttribute("data-author-skin");']),
    '    if (主题.默认背景) {',
    '      根.style.setProperty("--elc-theme-bg", ' + 安全JSON(主题CSS值(主题数据.默认背景)) + ');',
    '      根.style.setProperty("--author-scene-image", ' + 安全JSON(主题CSS值(主题数据.默认背景)) + ');',
    '      根.style.setProperty("--elc-theme-bg-file", ' + 安全JSON(主题数据.默认背景) + ');',
    '    } else {',
    '      根.style.removeProperty("--elc-theme-bg");',
    '      根.style.removeProperty("--author-scene-image");',
    '      根.style.removeProperty("--elc-theme-bg-file");',
    '    }',
    '  } catch (e) {}',
    '})();',
    ''
  ].join('\n');
}

function 说明文(解析) {
  const 是宝可梦 = !!解析 && 解析.id === 'pokemon';

  return [
    '# 导入角色与界面',
    '',
    '角色尚未导入，从「角色」导入配套角色卡或原生角色 ZIP。',
    '角色已有想用的界面就直接玩，也可保留普通聊天。',
    '切换时，在该角色的前端列表选已有项目；',
    '找不到所需项目，才导入配套的完整前端 ZIP，再选中它。',
    '别拆 ZIP。',
    '',
    ...(解析 ? [
      '## 战斗',
      '',
      `- 玩法：\`${解析.id}\`；规则包：${解析.名}（${解析.来源}）`,
      '',
      '可直接输入，或点按钮开战、换人。',
      '演完并保存后才计算正式消耗和奖励。',
      '取消得到确认后可补台词重演或改选动作；',
      '正式提交后不能撤销。',
      '发送结果不明先核对；',
      '仅保存失败重试提交。',
      '换人要选完。',
      '伤害由程序结算。'
    ] : [
      '## 普通对话',
      '',
      '输入消息或点选项继续，可以查看最近消息和状态。'
    ]),
    ...(是宝可梦 ? [
      '',
      '## 手机输入与操作',
      '',
      '小屏中点招式抽屉查看四招；',
      '输入框聚焦后，顶部显示编辑/完成。'
    ] : []),
    ''
  ].join('\n');
}

/* ============================================================
   编总页：**唯一实现**（CLI 与 server.mjs 的 export-three 共用）
   ------------------------------------------------------------
   选项 = { 卡?: card.json 对象, 源文?: 覆盖模板源码（门禁造错用）, 出目录?: 写到哪,
            写?: false → 只算不落盘 }
   返回 = { 页文, 包, 清单, 说明, 注入, 解析, 大小 }
   ⚠ 失败一律 throw `战斗前端编不出来：…` —— 调用方**不许**吞掉退回 galgame。
   ============================================================ */
export function 编总页(选项) {
  const o = 选项 || {};
  const 跑团 = !!(globalThis.跑团判据 && globalThis.跑团判据.有跑团模组(o.卡)) && o.跑团模式 !== false;
  if (跑团 && 有战斗包(o.卡)) throw 编不出('跑团模组与战斗模组互斥，请先关闭其中一项');
  if (o.自动开战 === true && o.卡?.战斗模组?.启用 === false) throw 编不出('战斗模组已关闭，不能导出可建场的战斗前端；请先在作者配置中明确启用');
  if (有战斗包(o.卡) && o.自动开战 !== true) throw 编不出('旧总页战斗入口已停用；含战斗模组请使用实际战斗页的正式战斗前端（自动开战:true），由完整AI信号进入战斗');
  const 出 = o.出目录 ? resolve(o.出目录) : 默认出;
  const 源文 = (o.源文 != null) ? String(o.源文)
    : (fs.existsSync(源) ? fs.readFileSync(源, 'utf8') : null);
  if (源文 == null) throw 编不出('没有总页模板 ' + 源);

  /* 占位符必须在（源里那两个是"待填"，不是漏写）——
     找不到就说明有人把占位符删了，那注入会静默失败，页面还能开（更难查）。 */
  if (源文.indexOf('__运行时__') < 0) throw 编不出('index.html 里没有 `__运行时__` 占位符 —— 3 MB 运行时注不进去');
  if (源文.indexOf(内联标) < 0) throw 编不出('index.html 里没有 `' + 内联标 + '` 占位符 —— 出招函数注不进去');
  if (源文.indexOf(包标) < 0) throw 编不出('index.html 里没有 `' + 包标 + '` 占位符 —— 战斗包注不进去');
  const 普通剧情图 = o.普通剧情图 || null;
  const 信号图 = o.普通信号图 || null;
  if (普通剧情图) {
    if (!o.卡) throw 编不出('普通剧情图必须有配套原生卡');
    if (有战斗包(o.卡) && !o.自动开战) throw 编不出('含战斗图必须保持实际战斗页，不能切换页面或静默丢图');
    校验原生声明(o.卡, 普通剧情图);
  }
  const 普通剧情凭据 = 普通剧情图 ? 普通剧情凭据身份(o.卡) : null;
  if (o.卡 && !跑团 && !有战斗包(o.卡) && !普通剧情图 && !o.普通状态栏 && !o.媒体?.附件规则?.length && !o.普通消息流) {
    throw 编不出('这张卡没有战斗模组（没有战斗模组的卡应该走 galgame 页面，不该出总页）');
  }

  const 协议显示标 = '<script src="../../prototype/输出协议.js" data-protocol-display></script>';
  if (!源文.includes(协议显示标)) throw 编不出('总页缺少同源协议显示清理入口');
  const 内联 = 取战斗页函数();
  /* 效果实例快照：编包前先读作者库 + 当前工程快照。
     显式给 `效果库数据` 优先；其次 `效果库路径`。都没有 = 空库，
     行为与修复前一致（不让可选数据把导出卡死）。 */
  const 效果库数据 = o.效果库数据 || (o.效果库路径 ? 从路径(o.效果库路径) : null);
  const 解析 = o.卡 && 有战斗包(o.卡) ? 解析卡包(o.卡, { 效果库数据 }) : null;
  const 协议路径 = o.卡 && 解析?.id !== 'pokemon' ? 'prototype/data/输出协议-玩家.js' : 'prototype/输出协议.js';
  const 协议显示源 = fs.readFileSync(join(根, 协议路径), 'utf8').replace(/<\/script/gi, '<\\/script');
  const 运行时 = !o.自动开战 && (!o.卡 || 解析) ? 读玩家战斗运行时(根, 解析?.id) : '';
  const 注入 = 注入段(o.卡 || null, 解析);
  const 剧情标 = '/* __普通剧情桥__ */';
  if (!源文.includes(剧情标)) throw 编不出('普通剧情桥加载占位符缺失');
  const 剧情源 = 普通剧情图 ? [
    'window.__普通剧情凭据声明=true;window.__普通剧情凭据身份='+安全JSON(普通剧情凭据)+';',
    'window.__普通剧情图 = '+安全JSON(普通剧情图)+';',
    o.普通短程同行?.length ? 'window.__普通短程同行 = '+安全JSON(o.普通短程同行)+';' : '',
    fs.readFileSync(页面资源路径(根,'引擎.js'),'utf8'),
    'window.__普通剧情条件 = window.引擎;',
    fs.readFileSync(join(根,'prototype/动作提交.js'),'utf8'),
    fs.readFileSync(join(根,'prototype/普通剧情桥.js'),'utf8')].join('\n').replace(/<\/script/gi,'<\\/script') : '';

  /* `<script type="text/plain">` 也认 `</script` 为结束标记，所以先转义一遍。
     运行时里目前没有这七个字节，转义是给以后加的保险（加上去也无害）。 */
  const 运行逃 = 运行时.replace(/<\/script/gi, '<\\/script');
  /* ⚠ 内联那一段要**连同注释壳一起**换掉：`/* __内联战斗页__ *\/` 整个替换。
     只换中间那七个字的话，拼进来的函数会落在外层 `/* … *\/` 注释里 ——
     而函数自己的 JSDoc 里有 `*\/`，注释会提前闭合，页面直接语法错
     （2026-10-26 踩过：`总页` 一打开就白屏，Node 报 `Unexpected token ';'`）。 */
  const 跑团标 = '<script>/* __跑团注入__ */</script>';
  let 跑团标签串 = '';
  const 跑团资源 = [];
  if (跑团) {
    const 跑团配置 = o.卡.跑团模组;
    const 门禁 = globalThis.跑团内核.校验全部(跑团配置, Array.isArray(o.条目们) ? o.条目们 : []);
    if (!门禁.ok) {
      throw 编不出('跑团门禁未通过：' + 门禁.issues.filter(x => x.level === 'red').map(x => x.msg).join('；'));
    }
    const 归一包 = globalThis.跑团内核.规范化别名(跑团配置).pack;
    const 跑团运行路 = join(根, 'prototype/data/跑团运行时.js');
    const 跑团页路 = join(根, 'frontend/总页/跑团页.js');
    if (!fs.existsSync(跑团运行路)) throw 编不出('缺少跑团运行时产物 prototype/data/跑团运行时.js（请先运行 node tools/生成TRPG运行时.mjs）');
    if (!fs.existsSync(跑团页路)) throw 编不出('缺少跑团前端控制器 frontend/总页/跑团页.js');
    跑团资源.push({ 名: 'trpg-runtime.js', 据: fs.readFileSync(跑团运行路) });
    跑团资源.push({ 名: 'trpg-ui.js', 据: fs.readFileSync(跑团页路) });
    跑团标签串 = '<script>window.__TRPG_PACK = ' + 安全JSON(归一包).replace(/asset:\/\//gi, 'asset:\\u002f\\u002f') + ';</script>\n' +
      '<script src="trpg-runtime.js"></script>\n<script src="trpg-ui.js"></script>';
  }
  let 页文 = 源文
    .replace('__运行时__', () => 运行逃)
    .replace(内联标, () => 内联)
    .replace(包标, () => 注入)
    .replace(剧情标, () => 剧情源)
    .replace(跑团标, () => 跑团标签串)
    .replace(协议显示标, () => '<script>' + 协议显示源 + '</script>');
  // 正式导出复用消息、首发和自动开战页面；总页手动试打可以独立使用。
  if (o.自动开战) {
    const 模组 = 卡战斗模组(o.卡);
    if (!模组 || !Array.isArray(模组.队伍)) throw 编不出('自动战斗前端需要已登记的队伍');
    let 变量们 = o.卡.variables || [];
    if (o.卡.variable_config) 变量们 = JSON.parse(o.卡.variable_config).variables || [];
    const 有空档 = 名 => 变量们.some(v => v && (v.title || v.名) === 名 && v.enabled !== false && !v.object_id &&
      v.type === 'string' && (v.defaultValue ?? v.default_value) === '[]');
    const 可另配开场队伍 = Object.values(模组.宝可梦开场 || {}).some(x => ['空队', '指定'].includes(x.队伍));
    const 新手待入队 = ['pokemon', '宝可梦'].includes(模组.模式) &&
      (可另配开场队伍 || (模组.空队开局 === true && 有空档('队伍_档') && 有空档('盒子_档')));
    if (!模组.队伍.length && !新手待入队) throw 编不出('自动战斗前端需要已登记的队伍');
    const 自动 = 出战斗前端(根,{
      卡:o.卡, 普通剧情图, 普通短程同行:o.普通短程同行,
      剧情信号:!!信号图, 名:o.卡.character?.name || o.卡.name || o.卡.名称 || '对话与战斗', 队伍:模组.队伍,
      敌方:模组.敌方队 || 模组.敌 || [], 包:解析.id, 世界:模组.世界,
      模式: 解析.id,
       规则招式: 解析.包.技能,
       已解析包: 解析.id === 'generic' ? 解析.包 : null,
       内建覆盖包: 解析.内建覆盖 || (解析.id === 'cultivation' && 解析.包.效果实例?.length) ? 解析.包 : null,
       效果库数据,
       变量们:取全局变量名单(变量们)
    });
    if (自动.错 || !自动.html) throw 编不出(自动.错 || '自动战斗前端没有生成页面');
    页文 = 自动.html;
    /* T-33 审核订正（2026-11-26）：自动战斗页已经用自己的启动脚本写入
       `战斗模组` 和编译好的包。这里只补 `制作区` / `主题`，并注入到
       `<head>`，保证 UI 在自身启动时就能读到；不再走整段 `注入段`
       （它会重写 `__战斗包` / `战斗模组`，而且只能在页面启动后才执行）。 */
    const 制作注入 = 制作注入段(o.卡, 解析);
    if (制作注入) {
      const 片段 = '<script>' + 制作注入.replace(/<\/script/gi, '<\\/script') + '</script>';
      const 尾 = /<\/head\s*>/i.exec(页文);
      if (!尾) throw 编不出('自动战斗页没有 </head>，主题字段挂不上');
      页文 = 页文.slice(0, 尾.index) + 片段 + '\n' + 页文.slice(尾.index);
    }
  }
  if (!o.自动开战) {
    const 开局源 = fs.readFileSync(join(根, 'frontend/总页/玩家开局.js'), 'utf8');
    页文 = 页文.replace('</head>', () => '<script>' + 开局源 + '</script>\n</head>');
  }
  const 媒体 = o.媒体 || {表:{},文件:[]};
  const 剧情节点场景 = Object.fromEntries(((普通剧情图?.节点) || [])
    .filter(n => n && n.id != null && String(n.id).trim())
    .map(n => [String(n.id), String(n.场景 || '')]));
  const 剧情节点背景 = 媒体.节点背景 && typeof 媒体.节点背景 === 'object' && !Array.isArray(媒体.节点背景)
    ? 媒体.节点背景 : {};
  const 普通状态栏 = 解析?.id === 'pokemon' ? null : o.普通状态栏;
  const 普通消息流 = 解析?.id !== 'pokemon' && (o.普通消息流 || 普通状态栏 || 普通剧情图);
  const 媒体资源 = [...跑团资源];
  if (跑团 && Object.keys(媒体.表).length) {
    媒体资源.push({ 名: 'trpg-media.js', 据: Buffer.from('window.__TRPG_MEDIA = ' + 安全JSON(媒体.表) + ';\n') });
    页文 = 页文.replace('</head>', () => '<script src="trpg-media.js"></script>\n</head>');
  }
  const 场景音表 = !跑团 && 普通消息流 && 普通状态栏?.音频 !== false
    ? Object.fromEntries(Object.entries(媒体.表).filter(([,条]) => ['BGM', '环境音'].includes(条.类别))) : {};
  const 场景音码 = Object.keys(场景音表);
  if (场景音码.length) {
    const 音频源 = fs.readFileSync(join(根, 'frontend/总页/普通场景音.js'), 'utf8');
    const 引擎源 = 普通状态栏 || 普通剧情图 ? '' : fs.readFileSync(页面资源路径(根,'引擎.js'),'utf8') + ';\n';
    媒体资源.push({ 名:'normal-scene-audio.js', 据:Buffer.from(引擎源 + 音频源 +
      '\nwindow.建立普通场景音 = 锚 => window.普通场景声.创建(锚, ' + 安全JSON(场景音表) + ');\n') });
    页文 = 页文.replace('<head>', () => '<head>\n<script src="normal-scene-audio.js"></script>');
  }
  /* 事件视频（2026-11-23）：导图节点 n.视频演出 在普通卡总页也按真实节点 id 播。
     自动战斗页（含宝可梦）不套普通消息流，但同样要拿到同一份播放器与视频表；
     战斗中的拦截由页面设置 __普通战斗进行中，播放器不抢输入。
     视频表走同一份媒体表；没有视频时一个字都不加。
  角色库原片（asset://UUID）不进媒体表，由播放器按引用直拼 assets/op/；
  所以只要有节点引用了原片，也要把播放器挂上（否则 manifest 里没有视频就整段不注入）。 */
  const 视频表 = Object.fromEntries(Object.entries(媒体.表).filter(([,条]) => 条 && 条.类别 === '视频'));
  const 有原生节点视频 = (普通剧情图?.节点 || []).some(n => n && n.视频演出 && /^asset:\/\//i.test(String(n.视频演出.引用 || '')));
  if ((普通消息流 || o.自动开战 === true) && (Object.keys(视频表).length || 有原生节点视频)) {
    const 视频源 = fs.readFileSync(join(根, 'frontend/总页/节点视频.js'), 'utf8');
    媒体资源.push({ 名: 'normal-node-video.js', 据: Buffer.from(视频源 +
      '\nwindow.__普通视频表 = ' + 安全JSON(视频表) + ';\n') });
    页文 = 页文.replace('<head>', () => '<head>\n<script src="normal-node-video.js"></script>');
  }
  /* 剧情收服 / 物品获赠（T29）：只给作者显式配置了“剧情事件”的
     非宝可梦纯普通剧情页注入。没有配置的旧卡：不加载、不扫描、原入口不变。
     自动战斗页不注入 —— 战斗页自己接同一份 剧情事件.处理（G 与 J 只写一次）；
     旧生成页若仍带着适配层，适配层运行时会按 __剧情事件战斗页 / 战斗页 /
     #bt-shell 自检跳过（普通页的 __战斗包 / __战斗运行时不算）。
     宝可梦模式不注入，确保不碰专属剧情交接与账本。
     依赖只装合法获赠类型需要的最小模块（物品绑定 / 战利 / 灵石 / 材料），
     不塞整份战斗运行时。 */
  const 剧情配 = 取剧情配置(o.卡);
  const 剧情开 = !!(剧情配 && 剧情配.启用 !== false && !是宝可梦卡(o.卡) && 解析?.id !== 'pokemon');
  if (信号图 || (剧情开 && 普通消息流 && o.自动开战 !== true)) {
    const 核心源 = fs.readFileSync(join(根, 'prototype/剧情事件.js'), 'utf8');
    const 协议路 = join(根, 'prototype/入队协议.js');
    const 协议源 = fs.existsSync(协议路) ? fs.readFileSync(协议路, 'utf8') : '';
    const 适配源 = fs.readFileSync(join(根, 'frontend/总页/剧情事件.js'), 'utf8');
    const 依赖源 = 剧情开 && o.自动开战 !== true ? 读剧情依赖() : [];
    const 信号源 = [];
    if (信号图) {
      const { 事件信号编号表, 事件信号定义, 事件开场, 事件完成布尔表, 节点, 连线, 起点, 模式 } = 信号图;
      const 图 = {
        起点, 模式, 事件信号编号表, 事件开场, 事件完成布尔表,
        ...(o.普通事件路径 && 解析?.id !== 'pokemon' ? { 事件按需条目: o.普通事件路径 } : {}),
        事件信号定义: Object.fromEntries(Object.entries(事件信号定义).map(([id, 项]) => [id, {
          起因: 项.起因, 必须成立: 项.必须成立, 经过: 项.经过, 结果: 项.结果
        }])),
        节点: 节点.map(n => {
          const { id, 标题, 场景, 门槛, 重复, 状态变量, 次数变量, 类型, 支线, 主动联系, 联系, 人物, 机会点, 属性, 设定库独立事件 } = n;
          return { id, 标题, 场景, 门槛, 重复, 状态变量, 次数变量, 类型, 支线, 主动联系, 联系, 人物, 机会点, 属性, 设定库独立事件 };
        }),
        连线: (连线 || []).map(l => {
          const { id, 从, 到, 选项, 条件, 前件线, 门, 与门组, 错过型, ejs手写, 闪回, 穿越, 完成自动跟进, 延迟回复数 } = l;
          return { id, 从, 到, 选项, 条件, 前件线, 门, 与门组, 错过型, ejs手写, 闪回, 穿越, 完成自动跟进, 延迟回复数 };
        })
      };
      信号源.push(fs.readFileSync(页面资源路径(根, '引擎.js'), 'utf8'),
        'window.__普通事件引擎 = window.引擎;',
        'window.__普通事件信号图 = ' + 安全JSON(图) + ';',
        'window.__普通旧剧情事件 = ' + JSON.stringify(剧情开 && o.自动开战 !== true) + ';');
    }
    媒体资源.push({
      名: 'normal-story-event.js',
      据: Buffer.from([...信号源, ...依赖源, 核心源, 协议源, 适配源].join('\n') + '\n')
    });
    页文 = 页文.replace('<head>', () => '<head>\n<script src="normal-story-event.js"></script>');
  }
  if (普通消息流) {
    const 历史源 = fs.readFileSync(join(根, 'frontend/总页/普通历史.js'), 'utf8');
    媒体资源.push({ 名: 'normal-history.js', 据: Buffer.from(历史源 +
      '\ndocument.documentElement.setAttribute("data-normal-feed", "");\n') });
    页文 = 页文.replace('<head>', () => `<head>
<script src="normal-history.js"></script>
<style id="normal-history-style">
  html[data-normal-feed], html[data-normal-feed] body {height:auto;min-height:0}
  html[data-normal-feed] #app {height:auto;min-height:0}
  html[data-normal-feed] #msgs, html[data-normal-feed] #bt-chat {min-height:0;max-height:none;overflow:visible}
  html[data-normal-feed] .bt-shell {height:auto;max-height:none}
  .normal-history-tools {display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px;padding:6px 0}
  .normal-history-tools[hidden], .normal-history-tools [hidden] {display:none}
  .normal-history-tools button {font:inherit;font-size:.87em;color:inherit;background:transparent;border:1px solid var(--line,var(--sk-bd,#aaa));border-radius:6px;padding:6px 10px;cursor:pointer}
  .normal-scene-audio {display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:4px 10px}
  .normal-scene-audio[hidden], .normal-scene-audio [role="status"]:empty {display:none}
  .normal-scene-audio button {font:inherit;font-size:.86em;color:inherit;background:transparent;border:1px solid var(--line,var(--sk-bd,#aaa));border-radius:6px;padding:4px 9px;cursor:pointer}
</style>`);
  }
  if (普通状态栏 || Object.keys(媒体.表).length) {
    const 入口标 = '<head>';
    if (!页文.includes(入口标)) throw 编不出('剧情素材缺少页面加载位置');
    const 引用 = '<script src="story-media.js"></script>' +
      (普通状态栏 ? '<script src="normal-reply.js"></script>' : '') +
      '<style id="story-media-style">.story-media{display:block;max-width:100%;margin:8px 0}' +
      'img.story-media,video.story-media{height:auto;max-height:min(54vh,420px);object-fit:contain}' +
      'audio.story-media{width:min(100%,26rem)}video.story-media::-webkit-media-controls-fullscreen-button{display:none}' + (媒体.图片规则 || '') + '</style>';
    页文 = 页文.replace(入口标, () => 入口标 + '\n' + 引用);
    媒体资源.push(生成剧情素材脚本(媒体, 场景音码, 普通消息流), ...媒体.文件);
    if (普通状态栏) {
      const 引擎 = fs.readFileSync(页面资源路径(根,'引擎.js'),'utf8');
      const 普通源 = fs.readFileSync(join(根,'frontend/总页/普通回复.js'),'utf8');
      const 设置 = '\nwindow.普通回复 = window.制作普通回复.创建(' + 安全JSON(普通状态栏) + ', ' + 安全JSON(媒体.表) +
        ', ' + 安全JSON(媒体.附件规则 || []) + ', ' + 安全JSON(场景音码) + ', ' + 安全JSON(剧情节点场景) +
        ', ' + 安全JSON(剧情节点背景) + ');\n';
      媒体资源.push({名:'normal-reply.js',据:Buffer.from(引擎 + ';\n' + 普通源 + 设置)});
      页文 = 页文.replace(入口标, () => 入口标 + `
<style id="normal-reply-style">
  .normal-reply-state {display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-top:10px;padding-top:7px;border-top:1px solid var(--line,var(--sk-bd,#aaa));font-size:.86em;white-space:normal}
  .normal-reply-value {overflow-wrap:anywhere}
  .normal-reply-state .normal-reply-avatar {display:grid;place-items:center;width:24px;height:24px;border-radius:50%;object-fit:cover}
  .normal-reply-state [data-name-style="徽章"] {padding:1px 6px;border:1px solid currentColor;border-radius:6px}
  .normal-reply-state [data-name-style="下划线"] {text-decoration:underline;text-underline-offset:3px}
</style>`);
    }
  }
  /* 非 Gal 入口：普通消息流、修仙/通用自动战斗、宝可梦自动战斗都带同一套
     共享玩家会话面板；存档适配器只导出当前卡+当前会话。 */
  /* 只用导出时固化的工程身份；这里不按内容现算。 */
  const 作品标识 = 规范作品标识(o.作品标识) || 作品标识自卡(o.卡 || null);
  if (作品标识) 页文 = 注入作品标识(页文, 作品标识);
  const 存档挂 = 挂玩家存读档(页文, { 自动战斗: !!o.自动开战, 模式: 解析?.id || '', 跑团 });
  页文 = 存档挂.页文;
  媒体资源.push(...存档挂.资源);
  // 生成物统一LF；模板和内联函数的原始行尾不能混入同一HTML。
  页文 = 页文.replace(/\r\n/g, '\n');
  const 清单 = {
    manifestVersion: 1,
    sdkVersion: '0.1.0',
    scope: 'character',
    entryFile: 'index.html',
    bindings: [{ target: 'root', entryFile: 'index.html', view: 'chat' }]
  };
  const 说明 = 说明文(解析);
  const 页 = Buffer.from(页文, 'utf8');
  const 拆分 = 拆分前端资源(页);
  const 资源 = [...拆分.资源, ...媒体资源];
  /* T-33：默认场景随真实包 id / 模式取，作者不选皮肤也要有图。
     - pokemon → arena.png；cultivation → mountains.png；generic → 无图；
     - 作者已绑定同名媒体（如自己的 assets/主题/arena.png）时优先作者文件，
       这里不覆盖；页面只在没有作者真实场景 / CG / 透明立绘时兜底。 */
  const 主题 = 卡主题(o.卡, 解析, 'normal').主题;
  if (主题 && 主题.默认背景) {
    const 命 = 解析主题默认场景(主题.默认背景);
    if (命 && !资源.some(r => r.名 === 命.路径)) {
      主题.默认背景 = 命.路径;
      资源.push({ 名: 命.路径, 据: fs.readFileSync(命.源图) });
    }
  }
  const 包 = 建包([
    { 名: 'eleckoi.frontend.json', 据: Buffer.from(JSON.stringify(清单, null, 2), 'utf8') },
    { 名: 'index.html', 据: 拆分.入口 },
    ...资源,
    { 名: '导入说明.md', 据: Buffer.from(说明, 'utf8') }
  ]);

  if (o.写 !== false) {
    fs.mkdirSync(出, { recursive: true });
    fs.writeFileSync(join(出, '前端包.zip'), 包);
    fs.writeFileSync(join(出, '导入说明.md'), 说明, 'utf8');
    /* 摊开的那一份也留一份：`_devcheck/总页.mjs` 的 P3 组要**真跑打包后的页面**
       （源里那两个东西是占位符，跑不出招式盘）；也方便出问题时直接用浏览器打开看。 */
    /* **统一成 CRLF 再落盘**（2026-10-26）：源是 LF、内联进去的运行时是 CRLF，
       混着写出来会让 filecheck 报「行尾混用」。产物是给作者双击打开的，
       统一 CRLF 最省事（Windows 记事本也认）。 */
    fs.writeFileSync(join(出, 'index.html'), 拆分.入口);
    for (const r of 资源) {
      const 文件 = join(出,r.名);
      fs.mkdirSync(dirname(文件),{recursive:true});
      fs.writeFileSync(文件,r.据);
    }
  }

  return {
    页文, 页, 包, 清单, 说明, 注入, 解析, 作品标识, 出目录: 出, 入口:拆分.入口, 资源, 资源统计:拆分.统计,
    大小: {
      源: Buffer.byteLength(源文, 'utf8'),
      运行时: Buffer.byteLength(运行时, 'utf8'),
      内联: Buffer.byteLength(内联, 'utf8'),
      注入: Buffer.byteLength(注入, 'utf8')
    }
  };
}

/* ---------- 命令行 ---------- */
function 读卡(路) {
  let p = resolve(路);
  try { if (fs.statSync(p).isDirectory()) p = join(p, 'card.json') } catch (e) { /* 不存在 → 下面报 */ }
  if (!fs.existsSync(p)) {
    const 备 = [join(resolve(路), 'vault', 'card.json'), join(resolve(路), '01-卡.json')];
    const 有 = 备.filter((x) => fs.existsSync(x))[0];
    if (!有) throw 编不出('找不到卡：' + 路 + '（目录里要有 card.json；给具体的 .json 文件路径也行）');
    p = 有;
  }
  let j = null;
  try { j = JSON.parse(fs.readFileSync(p, 'utf8')) } catch (e) { throw 编不出('卡读不出来：' + p + ' —— ' + e.message) }
  if (!j || typeof j !== 'object') throw 编不出('卡不是一个 JSON 对象：' + p);
  return { 卡: j, 路: p };
}

function 命令行() {
  const 参 = process.argv.slice(2);
  let 卡路 = '', 出目录 = 默认出;
  for (let i = 0; i < 参.length; i++) {
    const a = 参[i];
    if (a === '--出') { 出目录 = resolve(参[++i] || 默认出); continue }
    if (a.indexOf('--出=') === 0) { 出目录 = resolve(a.slice(4)); continue }
    if (!卡路) 卡路 = a;
  }
  try {
    let 卡 = null, 卡源 = '', 作品标识 = null, 效果库路径 = null;
    if (卡路) {
      const r = 读卡(卡路);
      卡 = r.卡; 卡源 = r.路;
      作品标识 = 作品标识自卡(卡);
      /* 传的是工程内的 vault/card.json 时，工程身份文件才是真源；
         已有文件就沿用，没有才补发一次。 */
      if (!作品标识 && basename(dirname(卡源)) === 'vault') {
        作品标识 = 确保工程作品标识(dirname(dirname(卡源)));
      }
      if (作品标识) 卡 = 作品标识入卡(卡, 作品标识);
      /* 效果实例快照：卡在 <工程>/vault 下就取该工程的快照；
         作者级共享库按环境变量 / 工作室根取（和 server 同一条口径）。 */
      const 卡目录 = dirname(卡源);
      const 工程目录 = basename(卡目录) === 'vault' ? dirname(卡目录) : 卡目录;
      效果库路径 = 默认效果库路径(根, 工程目录);
    }
    let 条目们 = Array.isArray(卡 && 卡.entries) ? 卡.entries : (Array.isArray(卡 && 卡.setting_library && 卡.setting_library.entries) ? 卡.setting_library.entries : []);
    const 果 = 编总页({ 卡, 条目们, 作品标识, 出目录, 效果库路径 });
    console.log('✓ 写了 ' + join(果.出目录, '前端包.zip') + '（' + (果.包.length / 1024).toFixed(1) + ' KB）');
    console.log('✓ 页面 ' + (果.页.length / 1024).toFixed(1) + ' KB（源 ' + (果.大小.源 / 1024).toFixed(1) +
      ' KB + 运行时 ' + (果.大小.运行时 / 1024).toFixed(1) + ' KB + 内联函数 ' +
      (果.大小.内联 / 1024).toFixed(1) + ' KB + 战斗包 ' + (果.大小.注入 / 1024).toFixed(1) +
      ' KB）· 清单 entryFile=' + 果.清单.entryFile);
    if (果.解析) {
      console.log('✓ 战斗包 ' + 果.解析.名 + '（模式 ' + 果.解析.id + ' · ' + 果.解析.来源 +
        '）← ' + 卡源);
    } else {
      console.log('· 没有传卡：页面按「不带战斗包」出（老行为）');
    }
  } catch (e) {
    console.log('❌ ' + ((e && e.message) || e));
    process.exit(1);
  }
}

/* 只有直接 `node tools/出总页.mjs` 才跑命令行；被 import 时一个副作用都没有 */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) 命令行();
