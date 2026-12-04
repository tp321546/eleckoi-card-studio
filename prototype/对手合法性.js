/* ============================================================
   对手合法性.js · PK23-BATTLE P2（2026-11-26）
   ------------------------------------------------------------
   职责：只读校验「未登记 / AI 内联 / 程序生成」的敌方阵容。
   不做的：
     · 不改写入参（不换物种、不补招式、不补等级、不换特性）；
     · 不改作者登记数据（程序遭遇 / 训练家档案 / 遇敌表由作者侧校验）；
     · 不建战斗态、不结算、不写变量。

   复用（唯一实现，不在本文件重抄规则）：
     · 物种 / 招式对象      宝可梦数据.查图鉴 / 查招式
     · 等级顶              神兽档案.分类
     · 进化阶段            进化链.合法吗
     · 特性候选            人物设定.特性们（并保留图鉴原名）
     · 招式合法池          宝可梦遭遇配置.招式候选 → 敌方配招.池
     · 招式等级约束        敌方配招.能不能
     · 持物目录            人物设定.道具们
     · 机制名              宝可梦机制约束.规范

   返回：
     { 好, 问题:[{级别,码,话,字段,只}], 警告:[...], 只:[...] }
   红 = 拒绝建场；黄 = 可继续但必须留日志；蓝 = 仅提示。
   ============================================================ */
(function () {
  'use strict';

  var 根 = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d == null ? 0 : d); }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]'; }
  function 模(名) { return 根[名] || null; }
  function 去重(列) {
    var 出 = [], 见 = {};
    (是数组(列) ? 列 : []).forEach(function (x) {
      var v = 文(x);
      if (!v || 见[v]) return;
      见[v] = 1; 出.push(v);
    });
    return 出;
  }
  function 问题(码, 话, 字段, 只, 级别) {
    return { 级别: 级别 || '红', 码: 文(码) || 'LINEUP', 话: 文(话), 字段: 文(字段), 只: 只 == null ? null : 文(只) };
  }

  function 查图鉴(名, 选项) {
    var n = 文(名);
    if (!n) return null;
    if (选项 && typeof 选项.查图鉴 === 'function') {
      try {
        var a = 选项.查图鉴(n);
        /* 调用方可能传「有没有」的布尔判断；只有图鉴条目才算查图鉴。 */
        if (a && typeof a === 'object') return a;
      } catch (e) {}
    }
    var D = 模('宝可梦数据');
    if (D && typeof D.查图鉴 === 'function') {
      try { return D.查图鉴(n); } catch (e) { return null; }
    }
    return null;
  }

  function 等级顶(名, 图) {
    var A = 模('神兽档案');
    if (A && typeof A.分类 === 'function') {
      try {
        var 原 = 文(图 && 图.原名) || 文(名);
        var c = A.分类(原);
        if (c && c.类 !== '普通' && c.等级) return Math.max(1, Math.round(数(c.等级, 100)));
      } catch (e) {}
    }
    return 100;
  }

  function 特性候选(物种, 图) {
    var 出 = [], R = 模('人物设定');
    if (R && typeof R.特性们 === 'function') {
      try { 出 = 出.concat(R.特性们(物种) || []); } catch (e) {}
    }
    var t = (图 && 图.特性) || {};
    ['普', '普2', '隐藏', '特殊'].forEach(function (k) {
      var 原 = 文(t[k]);
      if (!原) return;
      出.push(原);
      var D = 模('宝可梦数据');
      if (D && typeof D.查特性 === 'function') {
        try { var x = D.查特性(原); if (x && 文(x.名)) 出.push(文(x.名)); } catch (e) {}
      }
    });
    return 去重(出);
  }

  function 招式对象(名) {
    var n = 文(名);
    if (!n) return null;
    var D = 模('宝可梦数据');
    if (D && typeof D.查招式 === 'function') {
      try { var x = D.查招式(n); if (x) return x; } catch (e) {}
    }
    var P = 模('敌方配招');
    if (P && typeof P.全池 === 'function') {
      try {
        var 列 = P.全池({}) || [];
        for (var i = 0; i < 列.length; i++) {
          var m = 列[i];
          if (m && (文(m.名) === n || 文(m.原名) === n || 文(m.id) === n)) return m;
        }
      } catch (e) {}
    }
    return null;
  }

  /* 招式合法池：先作者侧精确候选（含前身学习表），再退回运行时配招池。
     返回 { 池, 有数据 }。`有数据:false` = 当前运行时没有表，不能据此判红。 */
  function 招式池(图, 等级, 选项) {
    var C = 模('宝可梦遭遇配置');
    if (C && typeof C.招式候选 === 'function' && 图) {
      try {
        var a = C.招式候选(图, 等级);
        if (是数组(a)) return { 池: 去重(a.map(文).filter(Boolean)), 有数据: true };
      } catch (e) {}
    }
    var P = 模('敌方配招');
    if (P && typeof P.池 === 'function' && 图) {
      try {
        var b = P.池(等级, (选项 && 选项.配招选项) || {}, 文(图.原名) || 文(图.名));
        if (是数组(b)) return {
          池: 去重(b.map(function (m) { return 文(m && m.名); }).filter(Boolean)),
          有数据: true
        };
      } catch (e) {}
    }
    return { 池: [], 有数据: false };
  }

  function 道具目录() {
    var R = 模('人物设定');
    if (R && typeof R.道具们 === 'function') {
      try {
        var a = R.道具们();
        if (是数组(a) && a.length) return 去重(a);
      } catch (e) {}
    }
    var D = 模('宝可梦数据');
    if (D && 是数组(D.道具)) {
      return 去重(D.道具.map(function (x) { return 文(x && x.名); }).filter(Boolean));
    }
    return null;
  }

  function 机制名们(只) {
    var 值 = 只 && (只.机制 == null ? 只.标签 : 只.机制);
    if (是数组(值)) return 去重(值.map(文).filter(Boolean));
    return 去重(文(值).split(/[,，、;；\s]+/).filter(Boolean));
  }

  function 校验一只(只, 选项) {
    var o = 选项 || {};
    var 问题们 = [], 警告们 = [];
    var 名 = 文(只 && (只.名 || 只.物种 || 只.图鉴));
    if (!名) {
      return { 好: false, 问题: [问题('NO_SPECIES', '敌方阵容里有一只没有写物种', '名')], 警告: [] };
    }
    var 图 = 查图鉴(名, o);
    if (!图) {
      return { 好: false, 问题: [问题('SPECIES_MISSING', '图鉴里没有「' + 名 + '」—— 换真实物种名或英文原名', '名', 名)], 警告: [] };
    }
    var 物种 = 文(图.原名) || 文(图.名) || 名;
    var 级 = 数(只 && 只.等级, 0);
    var 顶 = 等级顶(名, 图);
    if (!Number.isInteger(级) || 级 < 1 || 级 > 顶) {
      问题们.push(问题('LEVEL_ILLEGAL', '「' + 名 + '」等级 ' + 级 + ' 越界（1~' + 顶 + '）', '等级', 名));
    }

    /* 进化阶段：不自动推形态；已解析且不合法才红，未知只黄。 */
    var E = 模('进化链');
    if (E && typeof E.合法吗 === 'function') {
      try {
        var q = E.合法吗(物种, 级);
        if (q && q.可 === false) {
          问题们.push(问题('EVOLUTION_ILLEGAL', '「' + 名 + '」在 ' + 级 + ' 级不合法：' + 文(q.因), '等级', 名));
        } else if (q && q.已解析 === false) {
          警告们.push(问题('EVOLUTION_UNKNOWN', '「' + 名 + '」的进化等级条件未知，本次不硬拦：' + 文(q.因), '等级', 名, '黄'));
        }
      } catch (e) {}
    }

    /* 特性：显式写了才查；不写由程序按合法槽位定。 */
    var 特 = 文(只 && (只.特性 && typeof 只.特性 === 'object' ? 只.特性.名 : 只.特性));
    var 槽 = 数(只 && (只.特性槽 != null ? 只.特性槽 : (只.特性 && typeof 只.特性 === 'object' ? 只.特性.槽 : 0)), 0);
    if (特) {
      var 可特 = 特性候选(物种, 图);
      if (可特.length && 可特.indexOf(特) < 0) {
        问题们.push(问题('ABILITY_ILLEGAL', '「' + 名 + '」没有特性「' + 特 + '」', '特性', 名));
      } else if (!可特.length) {
        警告们.push(问题('ABILITY_UNKNOWN', '「' + 名 + '」的特性表未载入，无法核对「' + 特 + '」', '特性', 名, '黄'));
      }
    }
    if (槽 > 0) {
      var 槽键 = ['普', '普2', '隐藏', '特殊'][槽 - 1];
      if (!槽键 || !文(图.特性 && 图.特性[槽键])) {
        问题们.push(问题('ABILITY_SLOT_MISSING', '「' + 名 + '」没有第 ' + 槽 + ' 个特性槽', '特性槽', 名));
      }
    }

    /* 招式：≤4、不重复、必须在当前等级合法池；不自动删招/换招。 */
    var 招们 = (是数组(只 && 只.招式) ? 只.招式 : []).map(function (m) {
      return 文(m && typeof m === 'object' ? (m.名 || m.原名 || m.id) : m);
    }).filter(Boolean);
    if (招们.length > 4) {
      问题们.push(问题('MOVES_TOO_MANY', '「' + 名 + '」写了 ' + 招们.length + ' 条招，最多 4 条', '招式', 名));
    }
    if (new Set(招们).size !== 招们.length) {
      问题们.push(问题('MOVES_DUPLICATE', '「' + 名 + '」的招式有重复，必须逐条写唯一招式', '招式', 名));
    }
    if (招们.length) {
      var 池判 = 招式池(图, 级, o);
      var P = 模('敌方配招');
      招们.forEach(function (招名) {
        var 招 = 招式对象(招名);
        if (!招) {
          问题们.push(问题('MOVE_MISSING', '「' + 名 + '」的招式「' + 招名 + '」不在招式库', '招式', 名));
          return;
        }
        if (池判.有数据) {
          if (池判.池.indexOf(招名) < 0) {
            问题们.push(问题('MOVE_ILLEGAL_LEVEL', '「' + 名 + '」在 ' + 级 + ' 级不能使用「' + 招名 + '」—— 越级招或不在该物种学习表', '招式', 名));
          }
        } else if (P && typeof P.能不能 === 'function') {
          var 可 = false;
          try { 可 = !!P.能不能(招, 级, (o && o.配招选项) || {}, 物种); } catch (e) { 可 = false; }
          if (!可) {
            问题们.push(问题('MOVE_ILLEGAL_LEVEL', '「' + 名 + '」在 ' + 级 + ' 级不能使用「' + 招名 + '」', '招式', 名));
          }
        } else {
          警告们.push(问题('MOVE_POOL_UNKNOWN', '「' + 名 + '」的招式学习表未载入，无法核对「' + 招名 + '」', '招式', 名, '黄'));
        }
      });
    }

    /* 持物：在目录内；目录未载入时只黄，不误杀。 */
    var 持 = 文(只 && (只.持物 || 只.携带道具));
    if (持) {
      var 目录 = 道具目录();
      if (目录 && 目录.length) {
        if (目录.indexOf(持) < 0) {
          问题们.push(问题('ITEM_ILLEGAL', '「' + 名 + '」的持物「' + 持 + '」不在道具目录', '持物', 名));
        }
      } else {
        警告们.push(问题('ITEM_CATALOG_UNKNOWN', '道具目录未载入，无法核对「' + 名 + '」的持物「' + 持 + '」', '持物', 名, '黄'));
      }
    }

    /* 机制：只核对名字是否合法；具体资格仍由战斗页/机制约束在真实使用时判。 */
    var 机们 = 机制名们(只);
    if (机们.length) {
      var M = 模('宝可梦机制约束');
      if (M && typeof M.规范 === 'function') {
        机们.forEach(function (机) {
          if (!M.规范(机)) {
            问题们.push(问题('MECHANISM_ILLEGAL', '「' + 名 + '」的机制「' + 机 + '」不认识', '机制', 名));
          }
        });
      } else {
        警告们.push(问题('MECHANISM_UNKNOWN', '机制约束模块未载入，无法核对「' + 名 + '」的机制', '机制', 名, '黄'));
      }
    }

    return { 好: !问题们.length, 问题: 问题们, 警告: 警告们,
      只: { 名: 名, 物种, 原名: 文(图.原名), 等级: 级, 图鉴: 图 } };
  }

  function 校验队伍(队, 选项) {
    var o = 选项 || {};
    var 列 = 是数组(队) ? 队 : [];
    var 问题们 = [], 警告们 = [], 只们 = [];
    if (!列.length) {
      return { 好: false, 问题: [问题('TEAM_EMPTY', '敌方阵容是空的', '队')], 警告: [], 只: [] };
    }
    if (列.length > 6) {
      问题们.push(问题('TEAM_TOO_MANY', '敌方阵容有 ' + 列.length + ' 只，最多 6 只', '队'));
    }
    if (o.野生 === true && 列.length !== 1) {
      问题们.push(问题('WILD_TEAM', '野生遭遇只能 1 只，现在 ' + 列.length + ' 只', '队'));
    }
    列.forEach(function (只, i) {
      var r = 校验一只(只, o);
      只们.push(r.只 || null);
      (r.问题 || []).forEach(function (q) { 问题们.push(Object.assign({}, q, { 序号: i + 1 })); });
      (r.警告 || []).forEach(function (q) { 警告们.push(Object.assign({}, q, { 序号: i + 1 })); });
    });
    return { 好: !问题们.length, 问题: 问题们, 警告: 警告们, 只: 只们 };
  }

  var API = {
    /* 唯一入口：整队校验；不修改输入。 */
    校验队伍: 校验队伍,
    校验阵容: 校验队伍,
    /* 给接线方/门禁复用的纯函数。 */
    校验一只: 校验一只,
    等级顶: 等级顶,
    特性候选: 特性候选,
    招式对象: 招式对象,
    招式池: 招式池,
    道具目录: 道具目录
  };

  if (根) 根.对手合法性 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
