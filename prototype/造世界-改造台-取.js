/* ============================================================
   造世界 · AI 改造台 · 取值层（Q73 · 2026-10-31）
   ------------------------------------------------------------
   **为什么单独一个文件**：`造世界-改造台.js` 有 300 行的单文件纪律，
   而「这个世界有哪些名字」+「这一条现在是什么样」这两件事加起来就一百多行。
   拆法与 Q72 把装备 AI 从造世界页搬出去同一条理由：一个文件只能一个人改，
   越大越改不动。

   这一层**只读**：不认识按钮、不发请求、不写盘。
   它回答两个问题，就两件事：
     · `白名单(义)`        这个世界有哪些属性 / 等级 / 效果 / 招式 / 天赋 …
     · `取现条目(类, 名, 义)` 这一类这一条**现在是什么样**（原值的唯一来源）

   两条硬口径（判反了就是「全世界补丁都被退回」）：
     ① **全部防御式**：库没载上是常态（面板可能比库先挂上），这时给空数组、
        不抛错。空清单在 `改造台.校验补丁` 里的含义是「这一栏不判」——
        不是「全都不许」。
     ② **字段键全都要在**（没有就空串）：少了键等于「卡里没那一栏」，
        校验会把 AI 写的原值当编的退回去。**找不到这一条就回 null**，
        绝不编一个空的 —— 编了就等于让 AI 对着幻觉改。
   ============================================================ */
(function () {
  'use strict';
  var 根 = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 模(名) { return 根[名] || null }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 是对象(x) { return !!x && typeof x === 'object' && !是数组(x) }
  function 名们(列) {
    return (是数组(列) ? 列 : []).map(function (x) {
      return 文(typeof x === 'string' ? x : (x && x.名))
    }).filter(Boolean);
  }
  function 试列(f) { try { var v = f(); return 是数组(v) ? v : [] } catch (e) { return [] } }

  /** 制卡器级库（装备库 / 功法库 / 天赋库 / 效果实例库）的条目：一律 `全部(内存())` */
  function 册(模名) {
    var K = 模(模名);
    if (!K || typeof K.全部 !== 'function') return [];
    var 库 = null;
    try { 库 = (typeof K.内存 === 'function') ? K.内存() : null } catch (e) { 库 = null }
    return 试列(function () { return K.全部(库) });
  }
  function 册找(模名, 名) {
    var 列 = 册(模名), n = 文(名);
    for (var i = 0; i < 列.length; i++) if (文(列[i] && 列[i].名) === n) return 列[i];
    return null;
  }
  /** 人物在卡里的落点：`CARDINFO.战斗模组.队伍[]`（`人物设定.js` 的同一处） */
  function 队伍们() {
    var C = 根.CARDINFO;
    var 设 = (C && 是对象(C.战斗模组)) ? C.战斗模组 : null;
    return (设 && 是数组(设.队伍)) ? 设.队伍 : [];
  }
  function 队伍找(名) {
    var n = 文(名), 列 = 队伍们();
    for (var i = 0; i < 列.length; i++) if (文(列[i] && 列[i].名) === n) return 列[i];
    return null;
  }
  function 卡找(标题) {
    var 卡 = 根.CARD, n = 文(标题);
    var 列 = (卡 && 是数组(卡.entries)) ? 卡.entries : [];
    for (var i = 0; i < 列.length; i++) if (列[i] && 文(列[i].title) === n) return 列[i];
    return null;
  }

  /* ============================================================
     一、白名单（喂给 AI 的清单，也是事后判它的白名单）
     ============================================================ */
  function 白名单(义) {
    var w = 是对象(义) ? 义 : {};
    var 出 = {};
    /* 人物那三栏的「属性」是**战斗属性**（元素），世界没配元素时才退回属性表 */
    出.属性们 = 名们(w.元素们);
    if (!出.属性们.length) 出.属性们 = 名们(w.属性们);
    /* 等级三处兜底：成长.段们（造世界页真存的那份）> 境界.段们 > 压制.大境们 */
    出.等级们 = 名们(是对象(w.成长) ? w.成长.段们 : null);
    if (!出.等级们.length) 出.等级们 = 名们(是对象(w.境界) ? w.境界.段们 : null);
    if (!出.等级们.length) 出.等级们 = 名们(是对象(w.压制) ? w.压制.大境们 : null);
    出.效果名们 = 名们(册('效果实例库'));
    出.招式们 = 名们(w.技能们);
    出.天赋们 = 名们(w.天赋们);
    if (!出.天赋们.length) 出.天赋们 = 名们(册('天赋库'));
    出.装备名们 = 名们(册('装备库'));
    出.功法名们 = 名们(册('功法库'));
    出.品阶们 = 名们(w.品阶);
    出.功法属性们 = 名们(w.功法属性们);
    出.人物们 = 名们(队伍们());
    var L = 模('灵根');
    出.资质档名们 = (L && 是数组(L.十档)) ? 名们(L.十档) : [];
    return 出;
  }

  /* ============================================================
     二、这一条现在是什么样（原值唯一来源）
     ------------------------------------------------------------
     `名` 参数是作者在界面上写的那个名字。资质那一栏写 `人物名 / 资质条名`
     （不写后半段就用他第一条资质），因为资质的点数是按「人 × 条」存的。
     ============================================================ */
  function 拆两段(s) {
    var a = 文(s).split(/[\/／]/);
    return { 人: 文(a[0]), 条: 文(a[1]) };
  }

  function 取现条目(键, 名, 义) {
    var n = 文(名), o = null, i;
    if (!n) return null;

    if (键 === '道具') {
      o = 册找('装备库', n);
      if (!o) return null;
      return { 名: 文(o.名), 品阶: 文(o.品阶), 效果: 名们(o.效果们).join('、'), 描述: 文(o.说明) || 文(o.特点) };
    }
    if (键 === '功法') {
      o = 册找('功法库', n);
      if (!o) return null;
      var 被 = o.满层被动;
      return {
        名: 文(o.名), 品阶: 文(o.品阶), 属性: 名们(o.属性).join('、'),
        带招: 名们(o.带招).join('、'),
        被动: 文(typeof 被 === 'string' ? 被 : (被 && 被.名))
      };
    }
    if (键 === '人物') {
      o = 队伍找(n);
      if (!o) return null;
      return { 属性: 名们(o.元素).join('、'), 天赋: 名们(o.天赋).join('、'), 装备: 名们(o.装备).join('、') };
    }
    if (键 === '资质') {
      var 段 = 拆两段(n);
      var 人 = 队伍找(段.人);
      if (!人 || !是对象(人.资质们)) return null;
      var 条名 = 段.条 || Object.keys(人.资质们)[0] || '';
      if (!条名) return null;
      var 点 = Number(人.资质们[条名]);
      var A = 模('资质'), L = 模('灵根'), 档 = '';
      if (A && typeof A.档名 === 'function') { try { 档 = 文(A.档名(点, 义)) } catch (e) { 档 = '' } }
      if (!档 && L && typeof L.档名 === 'function') { try { 档 = 文(L.档名(点)) } catch (e) { 档 = '' } }
      return { 点数: isFinite(点) ? String(点) : '0', 档位: 档, 描述: '' };
    }
    if (键 === 'EJS') {
      o = 卡找(n);
      if (!o) return null;
      var 关 = (o.cond && 是数组(o.cond.keywords)) ? 名们(o.cond.keywords).join('、') : '';
      return { 条件: 关 };
    }
    if (键 === '格式' || 键 === '词条') {
      o = 卡找(n);
      if (!o) return null;
      return { 名: 文(o.title), 正文: 文(o.body) || 文(o.正文) };
    }
    if (键 === '变量') {
      var V = 根.VARS, vs = (V && 是数组(V.variables)) ? V.variables : [];
      for (i = 0; i < vs.length; i++) {
        if (文(vs[i] && vs[i].title) === n) {
          return { 名: 文(vs[i].title), 类型: 文(vs[i].type) || 'string', 初值: 文(vs[i].defaultValue) };
        }
      }
      return null;
    }
    if (键 === '正则') {
      var R = 是数组(根.REGEX_RULES) ? 根.REGEX_RULES : [];
      for (i = 0; i < R.length; i++) {
        if (文(R[i] && (R[i].name || R[i].名)) === n) {
          return { 匹配: 文(R[i].pattern), 替换: 文(R[i].replacement) };
        }
      }
      return null;
    }
    return null;
  }

  var API = { 版本: 1, 白名单: 白名单, 取现条目: 取现条目, 册: 册, 册找: 册找, 卡找: 卡找 };
  根.造世界改造台取 = API;
  if (typeof module !== 'undefined' && module && module.exports) module.exports = API;
})();
