/* 宝可梦品阶.js · 宝可梦道具品阶的独立纯计算
 * ------------------------------------------------------------
 * 只做三件事：判定类别、按档位缩放“额外加成”、给结果打投影标记。
 * 不调用 道具品阶（legacy）或 境界压制，也不读取任何界面/存档。
 *
 * 档位 0/1/2/3/4 = 白/绿/蓝/紫/金。倍率是“额外加成”的缩放系数：
 * 原倍率 1.2 分别得到 1.1 / 1.2 / 1.25 / 1.3 / 1.4。
 *
 * 限制（故意不做）：
 *   · 只处理下面白名单里的顶层字段；效果[]、反伤/掉血/否则掉血、锁招、
 *     限制、触发、条件、ID/名字以及未知字段一律原样保留。
 *   · 高级馈赠与规则固定金、消耗固定绿；它们的效果不缩放。
 *   · 非 pokemon 模式或本场未生效 mod_item_tier 时，原样返回入参。
 *   · 已带本模块投影的对象只允许同档重入；换档必须传基础定义，防二次放大。
 */
(function (根) {
  'use strict';

  /* 白 / 绿 / 蓝 / 紫 / 金 对“额外加成”的缩放系数。 */
  var 倍率表 = Object.freeze([0.5, 1, 1.25, 1.5, 2]);

  var 规则分类 = ['isChoice', 'isMegaStone', 'isPrimalOrb', 'isZ'];
  var 消耗分类 = ['isBerry', 'isGem', 'isPokeball'];
  var 规则ID = ['it_airballoon', 'it_choiceband', 'it_choicespecs', 'it_choicescarf'];
  var 自身毒烧 = ['tox', 'brn', '剧毒', '灼烧'];
  var 危险键 = ['__proto__', 'prototype', 'constructor'];

  function 是对象(x) { return x != null && typeof x === 'object' && !Array.isArray(x); }
  function 安全键(k) { return 危险键.indexOf(k) < 0; }
  function 有(o, k) { return 是对象(o) && Object.prototype.hasOwnProperty.call(o, k); }
  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 是数(x) { return typeof x === 'number' && isFinite(x); }

  function 含(值, 表) {
    if (!Array.isArray(值)) return false;
    for (var i = 0; i < 值.length; i++) {
      if (表.indexOf(文(值[i])) >= 0) return true;
    }
    return false;
  }

  function 两对象(基础, 元数据) {
    var 出 = [];
    if (是对象(基础)) 出.push(基础);
    if (是对象(元数据)) 出.push(元数据);
    return 出;
  }

  /** 类别只认字段，不靠品阶===4：品阶是结果，不是高级馈赠的判据。 */
  function 类别(基础, 元数据) {
    var 们 = 两对象(基础, 元数据), i, o;
    for (i = 0; i < 们.length; i++) {
      o = 们[i];
      if (o.馈赠 === '高级' || o.馈赠档 === '高级') return '高级馈赠';
    }
    for (i = 0; i < 们.length; i++) {
      o = 们[i];
      if (o.类 === '规则' || o.规则类 === true) return '规则';
      if (Array.isArray(o.规则) && o.规则.length) return '规则';
      if (含(o.分类, 规则分类)) return '规则';
      if (规则ID.indexOf(文(o.id)) >= 0) return '规则';
    }
    for (i = 0; i < 们.length; i++) {
      o = 们[i];
      if (o.类 === '消耗' || o.消耗 === true || o.一次性 === true) return '消耗';
      if (含(o.分类, 消耗分类)) return '消耗';
    }
    return '数值';
  }

  function 取档位(档位) {
    if (档位 === undefined) return 1;
    if (typeof 档位 !== 'number' || !Number.isInteger(档位) || 档位 < 0 || 档位 > 4) {
      throw new Error('宝可梦品阶档位必须是 0～4 的数值整数（白0/绿1/蓝2/紫3/金4），不接受字符串、空串或小数');
    }
    return 档位;
  }

  function 读投影档位(基础) {
    if (!有(基础, '宝可梦品阶投影')) return null;
    var p = 基础.宝可梦品阶投影;
    if (!是对象(p) || p.版本 !== 1 || !Number.isInteger(p.档位) || p.档位 < 0 || p.档位 > 4 ||
        !是数(p.倍率)) return -1;
    return p.档位;
  }

  function 克隆(基础) {
    try { return JSON.parse(JSON.stringify(基础)); }
    catch (e) { throw new Error('宝可梦品阶投影需要可 JSON 克隆的基础定义，不能含循环引用或不可序列化值'); }
  }

  /* 倍率类：只缩放“超过 1 的那部分”；小于 1 的代价原样。 */
  function 额外乘(v, 倍) {
    if (!是数(v) || v < 1) return v;
    return 1 + (v - 1) * 倍;
  }

  /* 加法/比例/回复/反伤类：只放大正数；0 与负数原样。 */
  function 正乘(v, 倍) {
    if (!是数(v) || v <= 0) return v;
    return v * 倍;
  }

  /* 概率/减伤：正值按倍率放大，封顶 1；非正值原样。 */
  function 概率乘(v, 倍) {
    if (!是数(v) || v <= 0) return v;
    return Math.min(1, v * 倍);
  }

  function 缩属性乘(表, 倍) {
    if (!是对象(表)) return;
    Object.keys(表).forEach(function (k) {
      if (安全键(k)) 表[k] = 额外乘(表[k], 倍);
    });
  }

  function 缩正数表(表, 键们, 倍) {
    if (!是对象(表)) return;
    键们.forEach(function (k) {
      if (安全键(k) && 有(表, k)) 表[k] = 正乘(表[k], 倍);
    });
  }

  /** 只缩放白名单字段；其它字段一个都不碰。 */
  function 缩数值(d, 档) {
    var 倍 = 倍率表[档];

    if (是对象(d.属性乘)) 缩属性乘(d.属性乘, 倍);
    if (是对象(d.属性加)) 缩正数表(d.属性加, Object.keys(d.属性加), 倍);

    ['增伤通用', '物理增伤', '特殊增伤', '克制增伤', '命中倍'].forEach(function (k) {
      if (有(d, k)) d[k] = 额外乘(d[k], 倍);
    });
    ['会心加', '回复', '回复点', '接触反伤'].forEach(function (k) {
      if (有(d, k)) d[k] = 正乘(d[k], 倍);
    });

    if (是对象(d.增伤) && 有(d.增伤, '比例')) d.增伤.比例 = 正乘(d.增伤.比例, 倍);
    if (是对象(d.每回合)) 缩正数表(d.每回合, ['回复', '回复点'], 倍);

    ['概率', '减伤'].forEach(function (k) {
      if (有(d, k)) d[k] = 概率乘(d[k], 倍);
    });

    /* 只处理自身毒/灼烧。目标写成“对手”的、以及其它状态一律不动。 */
    if (Array.isArray(d.开局状态)) {
      d.开局状态.forEach(function (s) {
        if (!是对象(s) || 自身毒烧.indexOf(文(s.状态)) < 0) return;
        if (文(s.目标) === '对手') return;

        if (!有(s, '层数')) {
          s.层数 = Math.max(0, 1 + 档 - 1);
        } else if (Number.isInteger(s.层数)) {
          s.层数 = Math.max(0, s.层数 + 档 - 1);
        }
        if (有(s, '持续') && Number.isInteger(s.持续)) {
          s.持续 = Math.max(1, s.持续 + 档 - 1);
        }
      });
    }

    /* 顶层自我状态只给下游一个层数提示，不臆测其它状态。 */
    if (typeof d.自我状态 === 'string' && 自身毒烧.indexOf(文(d.自我状态)) >= 0) {
      d.自我状态层数 = Math.max(0, 1 + 档 - 1);
    }
  }

  /**
   * 投影(基础, 档位, 选项)
   *   选项 = { 模式, mod配置, 元数据 }
   *   模式非 pokemon，或 Mod层.本场生效(mod配置,'mod_item_tier') 非 true：返回原对象。
   *   启用时档位缺省 1，只接受 0～4 的数值整数。
   */
  function 投影(基础, 档位, 选项) {
    var 选 = 选项 && typeof 选项 === 'object' ? 选项 : {};
    if (选.模式 !== 'pokemon') return 基础;

    var M = 根 && 根.Mod层;
    if (!M || typeof M.本场生效 !== 'function' || M.本场生效(选.mod配置, 'mod_item_tier') !== true) return 基础;

    if (!是对象(基础)) throw new Error('宝可梦品阶投影的基础必须是非数组对象');

    var 请求档 = 取档位(档位);
    var 类 = 类别(基础, 选.元数据);
    var 档 = 类 === '高级馈赠' || 类 === '规则' ? 4 : (类 === '消耗' ? 1 : 请求档);

    var 已档 = 读投影档位(基础);
    if (已档 === -1) throw new Error('对象带有无法识别的宝可梦品阶投影；请传基础定义重新投影');
    if (已档 !== null) {
      if (已档 === 档) return 基础;
      throw new Error('对象已按第 ' + (已档 + 1) + ' 档投影，不能再按第 ' + (档 + 1) +
        ' 档投影；请传不带宝可梦品阶投影的基础定义重新投影，避免二次放大');
    }

    var 出 = 克隆(基础);
    if (!是对象(出)) throw new Error('宝可梦品阶投影的基础必须是可 JSON 克隆的普通对象');
    if (类 === '数值') 缩数值(出, 档);
    /* 高级馈赠/规则固定金、消耗固定绿：效果保持原样，只附投影。 */
    出.宝可梦品阶投影 = Object.freeze({ 版本: 1, 档位: 档, 倍率: 倍率表[档] });
    return 出;
  }

  var API = { 倍率表: 倍率表, 类别: 类别, 投影: 投影 };
  if (根) 根.宝可梦品阶 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
