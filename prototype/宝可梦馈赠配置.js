/* 宝可梦馈赠配置.js · 馈赠登记 → 奖励配置 + 程序遭遇 纯编译器
 * 只编译作者登记；来源/概率/高级资格/跨地区冲突交给 宝可梦奖励.登记馈赠 严格核验。
 * 不生成商店、道馆、训练家装备或初始库存，也不改动传入对象。
 */
(function (根) {
  function 建立(根) {
    var 允许行字段 = ['id', '名', '地区', '来源神兽原名', '普通概率', '高级', '高级概率', '敌方队', '普通馈赠ID列表', '高级馈赠ID列表'];
    var 危险键 = ['__proto__', 'prototype', 'constructor'];

    function 有(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
    function 名(x) { return typeof x === 'string' ? x.trim() : ''; }
    function 安全ID(x) {
      return typeof x === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(x) && 危险键.indexOf(x) < 0;
    }
    /* 可选馈赠ID列表：提供时才复制，防止与输入/草稿共用数组；
       非数组原样交给 宝可梦奖励.登记馈赠 的最终校验报错，不在这里静默过滤。 */
    function 可选列表(v) { return Array.isArray(v) ? v.slice() : v; }

    function 取奖励() {
      var R = 根 && 根.宝可梦奖励;
      if (!R && typeof require === 'function') {
        try { R = require('./宝可梦奖励.js'); } catch (e) { R = null; }
      }
      return R;
    }

    /* 只接受 JSON 普通数据；遇到 accessor 不读取、直接拒绝。 */
    function 克隆(x, 栈) {
      if (x === null) return null;
      var t = typeof x;
      if (t === 'string' || t === 'boolean') return x;
      if (t === 'number') {
        if (!Number.isFinite(x)) throw Error('输入含非有限数值');
        return x;
      }
      if (t === 'undefined') throw Error('输入含 undefined');
      if (t !== 'object') throw Error('输入含非 JSON 普通数据');
      if (栈.indexOf(x) >= 0) throw Error('输入存在循环引用');
      栈.push(x);

      var 结果;
      if (Array.isArray(x)) {
        if (Object.getOwnPropertySymbols(x).length) throw Error('输入含符号键');
        Object.getOwnPropertyNames(x).forEach(function (k) {
          if (k === 'length') return;
          if (!/^(0|[1-9]\d*)$/.test(k) || Number(k) >= x.length) throw Error('数组含额外字段');
        });
        结果 = [];
        for (var i = 0; i < x.length; i++) {
          var d = Object.getOwnPropertyDescriptor(x, String(i));
          if (!d) throw Error('数组含空位');
          if (d.get || d.set) throw Error('输入含 accessor');
          结果.push(克隆(d.value, 栈));
        }
      } else {
        var p = Object.getPrototypeOf(x);
        if (p !== Object.prototype && p !== null) throw Error('输入含非普通对象');
        if (Object.getOwnPropertySymbols(x).length) throw Error('输入含符号键');
        结果 = {};
        Object.getOwnPropertyNames(x).forEach(function (k) {
          if (危险键.indexOf(k) >= 0) throw Error('输入含危险字段');
          var d = Object.getOwnPropertyDescriptor(x, k);
          if (d.get || d.set) throw Error('输入含 accessor');
          结果[k] = 克隆(d.value, 栈);
        });
      }

      栈.pop();
      return 结果;
    }

    function 编译(o) {
      if (o === null || typeof o !== 'object' || Array.isArray(o)) throw Error('输入必须是普通对象');

      /* 先判模式，再看其它字段；模式本身也不允许是 getter。 */
      var 模式描述 = Object.getOwnPropertyDescriptor(o, '模式');
      if (!模式描述 || 模式描述.get || 模式描述.set) throw Error('仅支持 pokemon 模式');
      if (模式描述.value !== 'pokemon') throw Error('仅支持 pokemon 模式');

      var 入 = 克隆(o, []);
      var R = 取奖励();
      if (!R || typeof R.登记馈赠 !== 'function' || typeof R.配置 !== 'function') {
        throw Error('宝可梦奖励模块未加载');
      }

      if (!Array.isArray(入.登记)) throw Error('登记需要数组');
      if (!Array.isArray(入.馈赠组)) throw Error('馈赠组需要数组');

      var 基础遭遇 = 有(入, '程序遭遇') ? 入.程序遭遇 : [];
      if (!Array.isArray(基础遭遇)) throw Error('程序遭遇需要数组');

      var 基础ID = Object.create(null);
      基础遭遇.forEach(function (e) {
        if (e && typeof e.id === 'string') 基础ID[e.id] = true;
      });

      var 源们 = [];
      var 源组 = Object.create(null);
      入.馈赠组.forEach(function (g) {
        if (!g || typeof g.原名 !== 'string' || !名(g.原名)) return;
        if (源们.indexOf(g.原名) < 0) 源们.push(g.原名);
        if (!源组[g.原名]) 源组[g.原名] = g;
      });

      var 已遇ID = Object.create(null);
      var 已个体ID = Object.create(null);
      var 登记行 = [];
      var 待建 = [];

      入.登记.forEach(function (r) {
        if (!r || typeof r !== 'object' || Array.isArray(r)) throw Error('登记行必须是普通对象');
        Object.keys(r).forEach(function (k) {
          if (允许行字段.indexOf(k) < 0) throw Error('登记行含未允许字段：' + k);
        });

        var id = r.id;
        if (!安全ID(id) || !名(r.名) || !名(r.地区) || !名(r.来源神兽原名)) {
          throw Error('登记行身份、地区或来源无效');
        }
        if (基础ID[id] || 已遇ID[id]) throw Error('登记ID与程序遭遇或其它登记重复');
        已遇ID[id] = true;

        if (!Array.isArray(r.敌方队) || r.敌方队.length < 1 || r.敌方队.length > 6) {
          throw Error('每行敌方队需要1到6只');
        }

        var 队 = r.敌方队.map(function (u) {
          if (!u || typeof u !== 'object' || Array.isArray(u)) throw Error('敌方队条目必须是普通对象');
          if (!安全ID(u.个体ID)) throw Error('敌方队个体ID必须安全且非空');
          if (已个体ID[u.个体ID]) throw Error('敌方队个体ID全局重复');
          已个体ID[u.个体ID] = true;
          if (有(u, '野生') && u.野生 !== true) throw Error('敌方队不接受野生false');
          if (!名(u.原名)) throw Error('敌方队原名必须非空');
          var 只 = {};
          Object.keys(u).forEach(function (k) { 只[k] = u[k]; });
          只.野生 = true;
          return 只;
        });

        if (!队.some(function (u) { return u.原名 === r.来源神兽原名; })) {
          throw Error('敌方队缺少本行来源神兽原名');
        }

        var 行 = { id: id, 名: r.名, 地区: r.地区, 来源神兽原名: r.来源神兽原名, 普通概率: r.普通概率 };
        if (有(r, '高级')) 行.高级 = r.高级;
        if (有(r, '高级概率')) 行.高级概率 = r.高级概率;
        if (有(r, '普通馈赠ID列表')) 行.普通馈赠ID列表 = 可选列表(r.普通馈赠ID列表);
        if (有(r, '高级馈赠ID列表')) 行.高级馈赠ID列表 = 可选列表(r.高级馈赠ID列表);
        登记行.push(行);
        待建.push({ 行: 行, 队: 队 });
      });

      var 基础奖励 = (有(入, '奖励配置') && 入.奖励配置 != null) ? 入.奖励配置 : R.配置();
      var 奖励配置 = R.登记馈赠({ 配置: 基础奖励, 馈赠组: 入.馈赠组, 登记: 登记行 });

      var 程序遭遇 = 基础遭遇.slice();
      待建.forEach(function (x) {
        var g = 源组[x.行.来源神兽原名];
        if (!g) throw Error('来源神兽原名未登记');
        程序遭遇.push({
          id: x.行.id,
          名: x.行.名,
          地区: x.行.地区,
          野生: true,
          来源神兽原名: g.原名,
          主神兽: g.主神兽,
          敌方队: x.队.map(function (u) {
            var 只 = {};
            Object.keys(u).forEach(function (k) { 只[k] = u[k]; });
            只.野生 = true;
            return 只;
          })
        });
      });

      return { 奖励配置: 奖励配置, 程序遭遇: 程序遭遇 };
    }

    function 编译作者(o) {
      var 模式 = o && Object.getOwnPropertyDescriptor(o, '模式');
      if (!模式 || 模式.get || 模式.set || 模式.value !== 'pokemon') throw Error('仅支持 pokemon 模式');
      var 入 = 克隆(o, []), 模组 = 入.模组, 组 = 入.馈赠组, 地区们 = 入.地区们;
      if (!模组 || !Array.isArray(入.行们) || !Array.isArray(组) || !Array.isArray(地区们)) throw Error('作者馈赠配置缺少输入');
      var 奖励 = 取奖励();
      if (!奖励) throw Error('宝可梦奖励模块未加载');
      var 上次 = 模组.馈赠登记 == null ? [] : 模组.馈赠登记;
      var 遭遇 = 模组.程序遭遇 == null ? [] : 模组.程序遭遇;
      if (!Array.isArray(上次) || !Array.isArray(遭遇)) throw Error('已存馈赠登记或程序遭遇无效');
      if (!上次.length && !入.行们.length) return null;
      var 配置 = 奖励.配置(模组.奖励配置, 组), 旧 = new Map();
      上次.forEach(function (r) {
        if (!r || !安全ID(r.id) || 旧.has(r.id)) throw Error('已存馈赠登记身份无效');
        var a = 配置.遭遇表.find(function (x) { return x.id === r.id; });
        var p = 遭遇.filter(function (x) { return x.id === r.id; });
        if (!a || p.length !== 1 || a.地区 !== r.地区 || a.来源神兽原名 !== r.来源神兽原名 ||
            p[0].地区 !== r.地区 || p[0].来源神兽原名 !== r.来源神兽原名) {
          throw Error('已存馈赠登记与生成结果冲突，请重新读取卡片');
        }
        /* 旧卡可能只改了作者来源名称，派生遭遇/奖励仍保留旧名。
           地区、来源、id 仍严格一致，且派生两份彼此同名时，才把名称
           视为可修复漂移；派生两份彼此不一致仍按并发冲突拒绝。 */
        if (a.名 !== p[0].名) throw Error('已存馈赠登记与生成结果冲突，请重新读取卡片');
        旧.set(r.id, a);
      });
      var 基础遭遇 = 遭遇.filter(function (x) { return !旧.has(x.id); });
      var 已用名 = new Set(基础遭遇.map(function (x) { return 名(x.名); }));
      var 行们 = 入.行们.map(function (r) {
        var g = r && 组.find(function (x) { return x.原名 === r.来源神兽原名; });
        if (!g || !安全ID(r.id) || !名(r.名) || 地区们.indexOf(r.地区) < 0 ||
            !Number.isInteger(r.等级) || r.等级 < 1 || r.等级 > 150) throw Error('请填写来源神兽、有效地区、遭遇称呼和 1～150 的整数等级');
        var 名称 = 名(r.名);
        if (已用名.has(名称)) throw Error('遭遇称呼与现有登记重复：' + 名称);
        已用名.add(名称);
        var old = 旧.get(r.id);
        if (old && (old.地区 !== r.地区 || old.来源神兽原名 !== r.来源神兽原名))
          throw Error('已保存来源的地区和物种不可更改，以保留已获道具来源');
        var 行 = { id:r.id, 名:名称, 地区:r.地区, 来源神兽原名:g.原名, 等级:r.等级, 普通概率:r.普通概率, 高级:r.高级 === true };
        if (行.高级) 行.高级概率 = r.高级概率;
        if (有(r, '普通馈赠ID列表')) 行.普通馈赠ID列表 = 可选列表(r.普通馈赠ID列表);
        if (有(r, '高级馈赠ID列表')) 行.高级馈赠ID列表 = 可选列表(r.高级馈赠ID列表);
        return 行;
      });
      var 结果 = 编译({
        模式:'pokemon', 馈赠组:组, 程序遭遇:基础遭遇,
        奖励配置:Object.assign({}, 配置, {遭遇表:配置.遭遇表.filter(function (x) { return !旧.has(x.id); })}),
        登记:行们.map(function (r) {
          var 登记 = Object.assign({}, r);
          delete 登记.等级;
          var g = 组.find(function (x) { return x.原名 === r.来源神兽原名; });
          登记.敌方队 = [{个体ID:r.id+'-source', 原名:g.原名, 名:g.名, 等级:r.等级}];
          return 登记;
        })
      });
      // 撤销的是未来遭遇或掉落，历史领取仍需借此核验实际来源。
      旧.forEach(function (r, id) {
        var 当前 = 结果.奖励配置.遭遇表.find(function (x) { return x.id === id; });
        if (!当前) {
          当前 = Object.assign({}, r, {关键奖励:[]});
          结果.奖励配置.遭遇表.push(当前);
        }
        var 已有 = new Set(当前.关键奖励.map(function (x) { return x.道具ID; }));
        r.关键奖励.forEach(function (x) {
          if (!已有.has(x.道具ID)) 当前.关键奖励.push(Object.assign({}, x, {概率:0}));
        });
      });
      结果.奖励配置 = 奖励.配置(结果.奖励配置, 组);
      结果.馈赠登记 = 行们;
      return 结果;
    }

    return { 编译: 编译, 编译作者: 编译作者 };
  }

  var API = 建立(根);
  API.源码 = function () { return 'window.宝可梦馈赠配置=(' + 建立.toString() + ')(window);'; };
  if (根) 根.宝可梦馈赠配置 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
