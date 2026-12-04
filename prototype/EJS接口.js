/* EJS接口.js · 门槛/条件 EJS 的唯一真源（2026-10-20）
   · 比较 / 多条件 / 校验 / 档位填 / 给AI的片段；别处不再手拼 getvar 条件 */
(function () {
  /* `=` 排第一（2026-10-20 A4）：项目契约是「单等号」，实测 projects/111 里
     真实门槛写的就是 `getvar('旗_X') = 'true'`。原来符们里没有 `=`，
     调 比较('x','=',v) 会被 fallback 成 `===`，与卡里其它条件不一致。 */
  var 符们 = ['=', '===', '!==', '==', '!=', '>=', '<=', '>', '<'];
  function 字面(v) {
    if (v === null) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return "'" + String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  }
  function 比较(变量, 符, 值) {
    var v = String(变量 == null ? '' : 变量).trim();
    var f = String(符 == null ? '=' : 符).trim();
    if (符们.indexOf(f) < 0) f = '=';
    return "getvar('" + v + "') " + f + ' ' + 字面(值);
  }
  function 多条件(条件, 连接) {
    var 列 = (条件 || []).map(function (x) { return String(x == null ? '' : x).trim() }).filter(Boolean);
    if (!列.length) return 'true';
    if (列.length === 1) return 列[0];
    return 列.map(function (x) { return '(' + x + ')' }).join(连接 === '或' ? ' || ' : ' && ');
  }
  function 校验(文本) {
    var t = String(文本 == null ? '' : 文本).trim();
    var 问题 = [];
    if (!t) return { ok: false, 问题: ['条件为空'] };
    if (/;|\b(function|return|var|let|const|if|for|while)\b|=>|\[|\]|\{|\.|\$/.test(t)) 问题.push('只允许 getvar 三元组 / 字面量 / 比较 / && || / 括号，不能写语句、属性访问或函数');
    var 净 = t.replace(/getvar\s*\(\s*'[^']*'\s*\)/g, 'X').replace(/getvar\s*\(\s*"[^"]*"\s*\)/g, 'X').replace(/'[^']*'/g, 'S').replace(/"[^"]*"/g, 'S').replace(/-?\d+(\.\d+)?/g, 'N').replace(/\b(true|false|null)\b/g, 'B');
    if (/[^\s()!&|<>=XSNB]/.test(净)) 问题.push('有无法识别的字符：' + 净.replace(/\s+/g, '').slice(0, 30));
    var 开 = (t.match(/\(/g) || []).length, 闭 = (t.match(/\)/g) || []).length;
    if (开 !== 闭) 问题.push('括号不配对');
    return { ok: 问题.length === 0, 问题: 问题 };
  }
  function 档位填(角色, 档) {
    return "getvar('关系_" + String(角色 == null ? '' : 角色).trim() + "') = '" + String(档 == null ? '' : 档).trim() + "'";
  }
  function 给AI的片段() {
    /* 口径与《通用制卡接口规范》§5 对齐：单等号、只用 &&、禁 || 与 !（2026-10-20 A4）。
       校验侧仍兼容旧数据的 === / ||，只是不再教 AI 那样写。 */
    return ['【EJS 条件写法】', "只允许：getvar('变量名') 比较符 字面量（=  >  >=  <  <=）；多个条件只用 && 连接、每个原子加括号。", '例：' + 比较('好感度_林玥', '>=', 40) + ' && ' + 比较('旗_告白', '=', true), '禁止：|| 的或运算、! 取反、赋值、函数调用、属性访问、数组/对象、分号。'].join(String.fromCharCode(10));
  }
  var API = { 符们: 符们, 比较: 比较, 多条件: 多条件, 校验: 校验, 档位填: 档位填, 给AI的片段: 给AI的片段 };
  try { if (typeof window !== 'undefined') window.EJS接口 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
