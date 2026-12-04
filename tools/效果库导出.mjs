/* ============================================================
   tools/效果库导出.mjs · 把「效果库 + 效果实例库」装进导出沙箱
   ============================================================
   2026-11-23 · 修仙/通用效果导出链修复

   病根：作者预览时 `效果实例库` / `效果库` 都在页面上，`自由包.翻译`
   能把「系效果」翻进包；而 Node 导出环境只载了 `自由包.js`，
   `模('效果实例库')` 恒为 null → 包里没有 `系效果`、没有实例参，
   玩家只读包，效果就丢了（预览正常、成品没有）。

   做法：导出前把两份 JSON 喂给真正的 `效果实例库.js`：
     · 作者级共享库（ELECKOI_EFFECT_LIB 或 <工作室>/data/effect-library.json）
     · 当前工程「显式应用」的快照（<工程>/vault/effect-library.json）
   不复制它的筛选/继承/规范逻辑 —— 仍然调用模块自己的 `载()`，
   只是把 server 的 fetch 换成一次同步响应，让同步的导出链也能用。

   不改 `效果实例库.js` 本身：它属于共享效果库前端/server 那一段。
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';

function 读条目(路) {
  if (!路) return [];
  try {
    const j = JSON.parse(fs.readFileSync(路, 'utf8'));
    if (Array.isArray(j)) return j;
    if (j && Array.isArray(j.条目们)) return j.条目们;
    if (j && Array.isArray(j.条目)) return j.条目;
    return [];
  } catch (e) {
    return [];
  }
}

/** 读作者级共享库 + 工程快照（两份都可能不存在，不存在就是空） */
export function 取效果库数据(作者路, 快照路) {
  return { 条目们: 读条目(作者路), 快照条目们: 读条目(快照路) };
}

/** 从 `{作者, 快照}` 路径读；给 null 就是空库 */
export function 从路径(路) {
  return 取效果库数据(路 && 路.作者, 路 && 路.快照);
}

/**
 * 默认路径：作者库按环境变量/工作室根取；快照按工程目录取。
 * @param {string} 工作室根
 * @param {string} [工程目录] 工程根（其下有 vault/effect-library.json）
 */
export function 默认效果库路径(工作室根, 工程目录) {
  return {
    作者: process.env.ELECKOI_EFFECT_LIB || path.join(工作室根, 'data', 'effect-library.json'),
    快照: 工程目录 ? path.join(工程目录, 'vault', 'effect-library.json') : ''
  };
}

/* 同步 thenable：让 `效果实例库.载()` 里的 `.then(...).then(...)` 当场跑完。
   `载()` 只关心响应体（`ok / 条目们 / 快照条目们 / revision`），不碰真实网络。 */
function 同步(值) {
  if (值 && 值.__同步) return 值;
  return {
    __同步: true,
    then(fn) {
      try { return 同步(typeof fn === 'function' ? fn(值) : 值) }
      catch (e) { return 同步(undefined) }
    },
    catch() { return this }
  };
}

/**
 * 把效果库装进一个已经 `vm.createContext()` 的沙箱。
 * 已经载过 `效果库` / `效果实例库` 时只做数据注入，不重复执行模块。
 * @param {object} 沙
 * @param {string} 工作室根
 * @param {{条目们?:any[],快照条目们?:any[]}} [数据]
 * @param {(源:string, 文件名:string)=>void} 执行脚本 在调用方上下文里跑脚本
 */
export function 装效果环境(沙, 工作室根, 数据, 执行脚本) {
  if (!沙 || typeof 执行脚本 !== 'function') return null;
  function 装(名) {
    if (沙[名]) return true;
    try {
      const 文件 = path.join(工作室根, 'prototype', 名 + '.js');
      if (!fs.existsSync(文件)) return false;
      执行脚本(fs.readFileSync(文件, 'utf8'), 名 + '.js');
      return !!沙[名];
    } catch (e) {
      return false;
    }
  }
  if (!装('效果库')) return null;
  if (!装('效果实例库')) return null;

  const d = 数据 && typeof 数据 === 'object' ? 数据 : { 条目们: [], 快照条目们: [] };
  const 响应 = {
    ok: true,
    revision: '',
    条目们: Array.isArray(d.条目们) ? d.条目们 : [],
    快照条目们: Array.isArray(d.快照条目们) ? d.快照条目们 : []
  };
  const 旧STORE = 沙.STORE;
  const 旧fetch = 沙.fetch;
  try {
    沙.STORE = Object.assign({}, 旧STORE || {}, { live: true });
    沙.fetch = function () { return 同步({ json: function () { return 同步(响应) } }) };
    if (沙.效果实例库 && typeof 沙.效果实例库.载 === 'function') 沙.效果实例库.载();
  } catch (e) {
    /* 注不进数据也不能让整条导出断掉：退回「空库」，行为和修复前一样 */
  } finally {
    沙.STORE = 旧STORE;
    if (旧fetch !== undefined) 沙.fetch = 旧fetch; else { try { delete 沙.fetch } catch (e) { 沙.fetch = undefined } }
  }
  return 沙.效果实例库;
}
