/* ============================================================
   人物设定.js · 「这个人打起来是什么样」的数据层（2026-10-29 · Q17）
   ------------------------------------------------------------
   规格：`ElecKoi-人物战斗属性-规格-20261028.md` §二
   落点：`ElecKoi-人物战斗设定-落点勘察-20261029.md`（每一行写进哪个键、谁读它）

   **为什么单独一个文件**：这一页的错法全在数据层 —— 写错键、写进不存在的条目、
   资质超出战斗属性数、双属性开关关着却存了两个。这些都要能不开浏览器就测。
   所以这里只有纯函数：给定 `设`（CARDINFO.战斗模组）和人名，读/写/夹/校验。
   DOM 在 `战斗模组页.人物战斗设定段()` 里，一行都不在这里。

   人物资料保存到 `设.人物战斗档[]`，按词条 ID 识别。
   旧作者队伍作为只读兼容来源；正式队伍和对手须另行编组。
     装备 / 天赋 / 招式 : 字符串数组（设定库里的词条名）
     功法              : 字符串数组（允许双属性时两本；`建()` 只让第一本生效）
     资质们            : { 战斗属性名: 0~100 }
     元素              : '火' 或 ['火','风']（单/双）
   ============================================================ */
(function () {
  'use strict';
  var 列表键们 = ['装备', '天赋', '招式', '功法'];
  var C = String.fromCharCode(10);
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 文(x) { return String(x == null ? '' : x).trim() }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d || 0) }
  function 深(o) { try { return JSON.parse(JSON.stringify(o)) } catch (e) { return o } }

  function 队伍(设) {
    if (!设 || typeof 设 !== 'object') return [];
    if (!是数组(设.队伍)) 设.队伍 = [];
    return 设.队伍;
  }
  function 是引用(x) { return !!x && typeof x === 'object' && !是数组(x) }
  function 引用名(x) { return 文(是引用(x) ? x.名 : x) }
  function 引用ID(x) { return 是引用(x) ? 文(x.词条ID) : '' }
  function 条ID(x) { return 文(x && x.词条ID) }
  function 同名们(设, 名) {
    var n = 文(名), 出 = [], 列 = (设 && 是数组(设.队伍)) ? 设.队伍 : [];
    if (!n) return 出;
    for (var i = 0; i < 列.length; i++) if (列[i] && 文(列[i].名) === n) 出.push(列[i]);
    return 出;
  }
  /* 兼容旧卡的读法，旧作者明确的队伍保持原字段和位置。 */
  function 解旧队伍(设, 引) {
    var n = 引用名(引), id = 引用ID(引);
    var 列 = (设 && 是数组(设.队伍)) ? 设.队伍 : [];
    var 同 = 同名们(设, n), i;
    if (id) {
      var 命中 = null;
      for (i = 0; i < 列.length; i++) {
        if (列[i] && 条ID(列[i]) === id) {
          if (命中) return { 条: null, 歧义: true };
          命中 = 列[i];
        }
      }
      if (命中) return { 条: 命中 };
      var 旧 = 同.filter(function (条) { return !条ID(条) });
      if (旧.length > 1 || (旧.length === 1 && 引.可认领旧名 !== true)) return { 条: null, 歧义: true };
      return { 条: 旧[0] || null };
    }
    return { 条: 同.length === 1 ? 同[0] : null, 歧义: 同.length > 1 };
  }

  function 人物档(设, id) {
    var 列 = 是数组(设 && 设.人物战斗档) ? 设.人物战斗档 : [];
    var 同 = 列.filter(function (x) { return x && 条ID(x) === id });
    return { 条: 同.length === 1 ? 同[0] : null, 歧义: 同.length > 1 };
  }
  function 找(设, 引) {
    var id = 引用ID(引);
    if (id) {
      var 档 = 人物档(设, id);
      if (档.条 || 档.歧义) return 档.条;
    }
    return 解旧队伍(设, 引).条;
  }
  function 确保(设, 引) {
    var id = 引用ID(引), 名 = 引用名(引);
    if (!设 || !名) return null;
    if (!id) return 解旧队伍(设, 引).条;
    var 档 = 人物档(设, id);
    if (档.歧义) return null;
    if (档.条) { 档.条.名 = 名; return 档.条; }
    var 旧 = 解旧队伍(设, 引);
    if (旧.歧义) return null;
    var 新 = Object.assign(旧.条 ? 深(旧.条) : { 等级: 1 }, { 名: 名, 词条ID: id });
    delete 新.人物档ID;
    if (!是数组(设.人物战斗档)) 设.人物战斗档 = [];
    设.人物战斗档.push(新);
    return 新;
  }

  function 找写(设, 引) { return 找(设, 引) ? 确保(设, 引) : null; }
  function 编入(设, 引, 栏) {
    if (栏 !== '队伍' && 栏 !== '敌') return { ok: false, 话: '请指定我方或敌方' };
    var 档 = 人物档(设, 引用ID(引)).条;
    if (!档) return { ok: false, 话: '请先保存这位人物的战斗档' };
    var 列 = 是数组(设[栏]) ? 设[栏] : [];
    var 对侧 = 设[栏 === '队伍' ? '敌' : '队伍'];
    function 同人(x) { return x && (文(x.人物档ID || x.词条ID) === 档.词条ID || 文(x.名) === 档.名); }
    if (是数组(对侧) && 对侧.some(同人)) return { ok: false, 话: '此人物已在另一方。请先移除原编组，再添加。' };
    var 命中 = 列.filter(同人);
    if (命中.length > 1) return { ok: false, 话: '同侧有多条同名记录，请先在阵容中确认身份' };
    if (命中.length === 1) {
      if (文(命中[0].人物档ID) === 档.词条ID) return { ok: false, 话: '这位人物已在该方阵容' };
      /* 原队伍显式字段仍有优先权，作者的旧数值不被资料覆盖。 */
      命中[0].人物档ID = 档.词条ID;
    } else {
      设[栏] = 列.concat([{ 名: 档.名, 人物档ID: 档.词条ID }]);
    }
    return { ok: true, 话: '已绑定到' + (栏 === '队伍' ? '默认我方' : '默认敌方') };
  }

  function 展开编组(设, 列) {
    if (!是数组(列)) return 列;
    return 列.map(function (行) {
      var id = 文(行 && 行.人物档ID);
      if (!id) return 行;
      var 档 = 人物档(设, id).条;
      if (!档 || !文(档.名)) throw new Error('找不到唯一人物战斗档：' + (文(行.名) || id));
      var 单位 = Object.assign({}, 档, 行, { 名: 档.名 });
      delete 单位.人物档ID;
      return 单位;
    });
  }

  function 名们(条, 键) { return (条 && 是数组(条[键])) ? 条[键].filter(Boolean).map(文) : [] }
  function 读(设, 引) {
    /* 只读，不建条目、不认领、不改名 —— 打开页面就偷偷往队伍里塞人是最难查的那种脏数据 */
    var 条 = 找(设, 引);
    var 出 = { 名: 引用名(引), 装备: [], 天赋: [], 招式: [], 功法: [], 资质们: {}, 元素: null };
    if (!条) return 出;
    列表键们.forEach(function (k) { 出[k] = 名们(条, k) });
    var g = 条.资质们;
    if (g && typeof g === 'object' && !是数组(g)) Object.keys(g).forEach(function (k) { 出.资质们[文(k)] = 数(g[k], 0) });
    出.元素 = 条.元素 == null ? null : (是数组(条.元素) ? 条.元素.slice() : 文(条.元素));
    return 出;
  }
  /* 列表写入：去空、去重、保序。返回写了几条 */
  function 写列表(设, 名, 键, 值们) {
    if (列表键们.indexOf(键) < 0) return { ok: false, 话: '不认识的键：' + 键 };
    var 条 = 确保(设, 名);
    if (!条) return { ok: false, 话: '得先选一个人' };
    var 见 = {}, 净 = [];
    (是数组(值们) ? 值们 : [值们]).forEach(function (x) {
      var v = 文(x);
      if (!v || 见[v]) return;
      见[v] = 1; 净.push(v);
    });
    条[键] = 净;
    return { ok: true, 条数: 净.length };
  }
  function 加(设, 名, 键, 值) {
    var v = 文(值);
    if (!v) return { ok: false, 话: '没选东西' };
    var 现 = 名们(找(设, 名), 键);
    if (现.indexOf(v) >= 0) return { ok: false, 话: '已经有了：' + v };
    return 写列表(设, 名, 键, 现.concat([v]));
  }
  function 删(设, 名, 键, 序号) {
    var 现 = 名们(找(设, 名), 键);
    var i = Number(序号) || 0;
    if (i < 0 || i >= 现.length) return { ok: false, 话: '没有这一条' };
    现.splice(i, 1);
    return 写列表(设, 名, 键, 现);
  }

  /* 资质行上限 = 世界战斗属性数；一个都没有时仍允许 1 行 */
  function 上限(元素们) { return Math.max(1, 是数组(元素们) ? 元素们.length : 0) }
  function 资质行数(设, 名) { return Object.keys(读(设, 名).资质们).length }
  function 写资质(设, 名, 项, 值) {
    var k = 文(项);
    if (!k) return { ok: false, 话: '资质项是空的' };
    var 条 = 确保(设, 名);
    if (!条) return { ok: false, 话: '得先选一个人' };
    if (!条.资质们 || typeof 条.资质们 !== 'object' || 是数组(条.资质们)) 条.资质们 = {};
    var n = Math.max(0, Math.min(100, Math.round(数(值, 0))));
    条.资质们[k] = n;
    return { ok: true, 值: n };
  }
  function 加资质行(设, 名, 项, 元素们) {
    var k = 文(项);
    if (!k) return { ok: false, 话: '先选一个战斗属性' };
    var 读果 = 读(设, 名);
    if (读果.资质们[k] != null) return { ok: false, 话: '这一项已经有了' };
    if (Object.keys(读果.资质们).length >= 上限(元素们)) return { ok: false, 话: '最多 ' + 上限(元素们) + ' 行（= 这个世界的战斗属性数）' };
    return 写资质(设, 名, k, 0);
  }
  function 删资质(设, 名, 项) {
    var k = 文(项), 条 = 找(设, 名);
    if (!条 || !条.资质们 || typeof 条.资质们 !== 'object') return { ok: false, 话: '没有这一行' };
    if (Object.keys(条.资质们).length <= 1) return { ok: false, 话: '至少留一行' };
    条 = 找写(设, 名);
    if (!条 || !条.资质们 || typeof 条.资质们 !== 'object') return { ok: false, 话: '没有这一行' };
    delete 条.资质们[k];
    return { ok: true };
  }
  /* 双属性：允许 → 最多两个；不允许 → 只留第一个（不报错，写的时候就夹住） */
  function 写元素(设, 名, 值们, 允许双) {
    var 条 = 确保(设, 名);
    if (!条) return { ok: false, 话: '得先选一个人' };
    var 见 = {}, 净 = [];
    (是数组(值们) ? 值们 : [值们]).forEach(function (x) {
      var v = 文(x);
      if (!v || 见[v]) return;
      见[v] = 1; 净.push(v);
    });
    if (!允许双) 净 = 净.slice(0, 1);
    else 净 = 净.slice(0, 2);
    条.元素 = 净.length === 0 ? null : (净.length === 1 ? 净[0] : 净);
    return { ok: true, 元素: 条.元素, 砍掉: 净.length < 2 && 允许双 ? '' : '' };
  }

  /* 关掉双属性时，把全队已经存了两个属性的人夹回一个 —— 开关关着、数据里还有两个，
     是最典型的「界面说不许、卡里还是那样」 */
  function 夹全部(设, 允许双) {
    var 夹了 = 0;
    ['人物战斗档', '队伍', '敌'].forEach(function (键) {
      (是数组(设 && 设[键]) ? 设[键] : []).forEach(function (u) {
        var 上限 = 允许双 ? 2 : 1;
        if (!u || !是数组(u.元素) || u.元素.length <= 上限) return;
        u.元素 = 上限 === 1 ? u.元素[0] : u.元素.slice(0, 上限);
        夹了++;
      });
    });
    return 夹了;
  }

  /* 显示用：行数夹在 1~上限（老数据可能超出，界面只显示前 N 行并给一句提醒） */
  function 夹(读果, 元素们) {
    var 出 = 深(读果 || {});
    var 上 = 上限(元素们);
    var 键 = Object.keys(出.资质们 || {});
    if (键.length > 上) {
      出.超额 = 键.length - 上;
      var 留 = {}; 键.slice(0, 上).forEach(function (k) { 留[k] = 出.资质们[k] });
      出.资质们 = 留;
    }
    return 出;
  }

  function 校验(设, 元素们, 允许双) {
    var 出 = [];
    var 列 = (是数组(设 && 设.队伍) ? 设.队伍 : []).concat(是数组(设 && 设.人物战斗档) ? 设.人物战斗档 : []);
    列.forEach(function (条) {
      if (!条) return;
      var 名 = 文(条.名);
      if (!名) { 出.push({ 级别: '红', 码: '无名', 话: '队伍里有一条没写名字' }); return }
      var r = 读({ 队伍: [条] }, 条ID(条) ? { 名: 名, 词条ID: 条ID(条) } : 名);
      var 键 = Object.keys(r.资质们);
      if (键.length > 上限(元素们)) 出.push({ 级别: '红', 码: '资质超行', 话: 名 + ' 的资质有 ' + 键.length + ' 行，超过这个世界的战斗属性数（' + 上限(元素们) + '）' });
      if (是数组(元素们) && 元素们.length) {
        键.forEach(function (k) {
          if (元素们.indexOf(k) < 0) 出.push({ 级别: '黄', 码: '资质项不存在', 话: 名 + ' 的资质「' + k + '」不在这个世界的战斗属性里' });
        });
        var 元 = 是数组(r.元素) ? r.元素 : (r.元素 ? [r.元素] : []);
        元.forEach(function (v) {
          if (元素们.indexOf(v) < 0) 出.push({ 级别: '黄', 码: '属性不存在', 话: 名 + ' 的属性「' + v + '」不在这个世界的战斗属性里' });
        });
      }
      if (是数组(r.元素) && r.元素.length > 1 && !允许双) 出.push({ 级别: '红', 码: '不许双属性', 话: 名 + ' 存了两个属性，但这个世界没开双属性' });
      r.功法.forEach(function (g) {
        if (!文(g)) 出.push({ 级别: '黄', 码: '功法空', 话: 名 + ' 的功法里有一条是空的' });
      });
    });
    return 出;
  }

  function 摘要(设, 名) {
    var r = 读(设, 名);
    return {
      名: r.名,
      装备: r.装备.length, 天赋: r.天赋.length, 招式: r.招式.length, 功法: r.功法.length,
      资质: Object.keys(r.资质们).length,
      属性: 是数组(r.元素) ? r.元素 : (r.元素 ? [r.元素] : [])
    };
  }

  /* ============================================================
     宝可梦那一套（2026-11-02）
     ------------------------------------------------------------
     模型不一样：**训练家不参战、宝可梦参战**。所以宝可梦卡的第四段不是
     「给一个人配装备/天赋/功法」，而是「配一支队伍」。

    存的仍然是 `设.队伍[]` —— 和修仙同一张表、同一个落点：
     `宝可梦卡.队伍档()` 与 `数据装配.装一只()` 读的都是它。
     **不新开 `设.宝可梦队伍`**：第二份真源 = 试打和出卡迟早各看一份
     （结果档那次就是这么错的：一边五档一边六档）。

     条目形状：
       { 名(中文物种), 原名(英文), 等级, 特性(中文),
         招式: ['','','',''], 携带道具, 血药,
         个体值: {生命…速度}, 努力值: {…}, 性格 }
     ============================================================ */
  var 六项 = ['生命', '攻击', '防御', '特攻', '特防', '速度'];
  var 宝字段们 = ['物种', '昵称', '等级', '特性', '招式', '携带道具', '血药', '个体值', '努力值', '性格'];

  function 全根() { return (typeof window !== 'undefined') ? window : (typeof global !== 'undefined' ? global : {}) }
  function 模块(名) { var r = 全根(); return (r && r[名]) || null }
  function 夹整(v, a, b) { var n = Math.round(数(v, a)); return n < a ? a : (n > b ? b : n) }

  function 图鉴条(名) {
    var D = 模块('宝可梦数据');
    if (!D || typeof D.查图鉴 !== 'function') return null;
    var s = 文(名);
    if (!s) return null;
    try { return D.查图鉴(s) } catch (e) { return null }
  }
  function 性格表() {
    var D = 模块('宝可梦数据');
    if (!D || typeof D.规则包 !== 'function') return [];
    try {
      var R = D.规则包();
      var 列 = (R && R.个体成长 && R.个体成长.性格);
      return 是数组(列) ? 列 : [];
    } catch (e) { return [] }
  }
  function 中性性格() {
    var 列 = 性格表();
    for (var i = 0; i < 列.length; i++) if (!文(列[i] && 列[i].升) && !文(列[i] && 列[i].降)) return 文(列[i].名);
    return '勤奋';
  }
  function 性格条(名) {
    var n = 文(名), 列 = 性格表();
    for (var i = 0; i < 列.length; i++) if (文(列[i] && 列[i].名) === n) return 列[i];
    return null;
  }
  /* 特性：图鉴里存的是英文原名（`Static`），界面和卡里要中文（`静电`）。
     只写「第一个」不够 —— 有的槽没有中文，那种要跳过往下找，不能拿英文冒充。 */
  function 特性中文(原) {
    var D = 模块('宝可梦数据');
    var s = 文(原);
    if (!s) return '';
    var x = (D && typeof D.查特性 === 'function') ? D.查特性(s) : null;
    return (x && 文(x.名)) ? 文(x.名) : s;
  }
  function 有中文特性(原) {
    var D = 模块('宝可梦数据');
    var x = (D && typeof D.查特性 === 'function') ? D.查特性(原) : null;
    return !!(x && 文(x.名) && 文(x.名) !== 文(原));
  }
  var 宝特性槽键 = ['普', '普2', '隐藏', '特殊'];
  function 首个特性(g) {
    var t = (g && g.特性) || {};
    var 首 = '';
    for (var i = 0; i < 宝特性槽键.length; i++) {
      var 原 = 文(t[宝特性槽键[i]]);
      if (!原) continue;
      if (!首) 首 = 原;
      if (有中文特性(原)) return 特性中文(原);
    }
    return 首 ? 特性中文(首) : '';
  }
  /** 这一只能有的特性（中文名，去重；没有中文的保留原名，界面上不能出现空格） */
  function 特性们(物种) {
    var g = 图鉴条(物种), t = (g && g.特性) || {};
    var 出 = [], 见 = {};
    宝特性槽键.forEach(function (k) {
      var 原 = 文(t[k]);
      if (!原) return;
      var n = 特性中文(原);
      if (!n || 见[n]) return;
      见[n] = 1; 出.push(n);
    });
    return 出;
  }
  function 写宝特性(条, 图, 名) {
    var 槽 = 宝特性槽键.findIndex(function (k) { return 特性中文(图?.特性?.[k]) === 名; }) + 1;
    if (!槽 || !名) return false;
    if (是数组(条.特性)) {
      if (!条.特性.some(function (x) { return Number(x?.序) === 槽 && 特性中文(x.名 || x.原名 || x.id) === 名; })) {
        条.特性 = 条.特性.filter(function (x) { return Number(x?.序) !== 槽; }).concat({ 序: 槽, 名: 名 });
      }
    } else {
      条.特性 = 名;
    }
    条.特性槽 = 槽;
    条.特性选中 = 槽;
    delete 条.特性生效;
    return true;
  }
  /** 招式池：和 NPC 配招同一个库（等级 + 物种），玩家队伍不许另开一套 */
  function 招式池(物种, 等级) {
    var P = 模块('敌方配招');
    if (!P || typeof P.池 !== 'function') return [];
    var 列 = [];
    try { 列 = P.池(数(等级, 5), {}, 文(物种)) || [] } catch (e) { 列 = [] }
    return 列.map(function (m) { return 文(m && m.名) }).filter(Boolean);
  }
  /** 物种下拉：图鉴全表（只取有名字的） */
  function 物种们() {
    var D = 模块('宝可梦数据');
    var 列 = (D && 是数组(D.图鉴)) ? D.图鉴 : [];
    var 出 = [], 见 = {};
    列.forEach(function (g) {
      var n = 文(g && g.名);
      if (!n || 见[n]) return;
      见[n] = 1; 出.push(n);
    });
    return 出;
  }
  function 道具们() {
    var D = 模块('宝可梦数据');
    var 列 = (D && 是数组(D.道具)) ? D.道具 : [];
    var 出 = [], 见 = {};
    列.forEach(function (x) {
      var n = 文(x && x.名);
      if (!n || 见[n]) return;
      见[n] = 1; 出.push(n);
    });
    return 出;
  }
  /** 血药 = 会回血的那一类（`吃.回复` 或说明里写明回复/痊愈）。
      不是把 587 条全塞进去 —— 那一列 90% 是进化石和树果，作者要在里面找「伤药」。 */
  function 血药们() {
    var D = 模块('宝可梦数据');
    var 列 = (D && 是数组(D.道具)) ? D.道具 : [];
    var 出 = [], 见 = {};
    列.forEach(function (x) {
      var n = 文(x && x.名);
      if (!n || 见[n]) return;
      var 吃 = x && x.吃;
      var 回 = (吃 && (是对象(吃.回复) || Number(吃.回复) > 0)) ||
        /回复|恢复|痊愈|治疗/.test(文(x && x.说明));
      if (!回) return;
      见[n] = 1; 出.push(n);
    });
    return 出;
  }
  function 是对象(x) { return x != null && typeof x === 'object' && !是数组(x) }

  function 规六(源, 缺) {
    var s = 是对象(源) ? 源 : {}, 出 = {};
    六项.forEach(function (k) { 出[k] = 夹整(s[k], 0, 缺 === undefined ? 31 : 缺) });
    return 出;
  }

  /** 一套合理默认：配招走 `敌方配招.配()`（和 NPC 同一套），特性取第一个有中文的，
      个体值/努力值给 0（作者不填就别凭空给加成），性格给中性。 */
  function 宝默认(物种, 等级) {
    var 名 = 文(物种) || '妙蛙种子';
    var g = 图鉴条(名);
    var 级 = 夹整(等级, 1, 100);
    var P = 模块('敌方配招'), 招 = [], 特 = '';
    if (g && P && typeof P.配 === 'function') {
      try {
        var r = P.配(g, { 等级: 级, 种子: 'ui|' + (文(g.原名) || 名) + '|' + 级 });
        招 = ((r && 是数组(r.招式)) ? r.招式 : []).map(function (m) { return 文(m && m.名) }).filter(Boolean).slice(0, 4);
        特 = 文(r && r.特性 && r.特性.名);
      } catch (e) { 招 = []; 特 = '' }
    }
    if (!特) 特 = 首个特性(g);
    while (招.length < 4) 招.push('');
    var iv = {}, ev = {};
    六项.forEach(function (k) { iv[k] = 0; ev[k] = 0 });
    return {
      名: (g && 文(g.名)) || 名,
      原名: (g && 文(g.原名)) || 名,
      等级: 级, 特性: 特, 招式: 招.slice(0, 4),
      携带道具: '', 血药: '',
      个体值: iv, 努力值: ev, 性格: 中性性格()
    };
  }

  function 宝数(设) { return 队伍(设).length }
  function 道具显示名(值) {
    var D = 模块('宝可梦数据');
    return 文(D?.查道具?.(值)?.名 || (是对象(值) ? 值.名 || 值.原名 || 值.id : 值));
  }
  function 招式显示名(值) { return 文(是对象(值) ? 值.名 || 值.原名 || 值.id : 值); }
  function 宝读(设, i) {
    var 条 = 队伍(设)[i];
    if (!条) return null;
    var 名 = 文(条.名), 原 = 文(条.原名);
    var g = 图鉴条(原 || 名);
    if (!名 && g) 名 = 文(g.名) || 文(g.原名);
    if (!原 && g) 原 = 文(g.原名);
    /* **空位要留着**：招式是四个固定格子，这里 filter 掉空串的话，
       第 2 格空着时第 3 格的招会自己往前挪一格，作者再选就把那一招覆盖了。 */
    var 招 = 是数组(条.招式) ? 条.招式.map(招式显示名) : [];
    while (招.length < 4) 招.push('');
    var 携 = 是数组(条.携带) ? 条.携带 : [];
    var 旧血药 = 条.血药 == null && 携[1] != null ? 道具显示名(携[1]) : '';
    var 性 = 文(条.性格);
    if (!性格条(性)) 性 = 中性性格();
    var 实特 = 模块('战斗模块')?.特性条?.(条, 'pokemon');
    var 原特 = 条.特性生效 || (是数组(条.特性)
      ? 条.特性.find(function (x) { return Number(x?.序) === Number(条.特性选中 || 条.特性槽 || 1); }) || 条.特性[0]
      : 条.特性);
    return {
      i: i, 名: 名, 原名: 原, 昵称: 文(条.昵称), 等级: 夹整(条.等级, 1, 100),
      特性: 实特?.名 || 特性中文(是对象(原特) ? 原特.名 || 原特.原名 || 原特.id : 原特) || 首个特性(g),
      招式: 招.slice(0, 4),
      携带道具: 道具显示名(条.携带道具 ?? 携[0]),
      血药: 道具显示名(条.血药 ?? (旧血药 && 血药们().includes(旧血药) ? 旧血药 : '')),
      个体值: 规六(条.个体值, 31), 努力值: 规六(条.努力值, 252),
      性格: 性, 钛晶属性: 文(条.钛晶属性), 图鉴: g
    };
  }
  function 宝们(设) {
    var 出 = [];
    for (var i = 0; i < 宝数(设); i++) { var r = 宝读(设, i); if (r) 出.push(r) }
    return 出;
  }
  function 个体ID表(设) {
    var 表 = Object.create(null)
    ;(队伍(设) || []).concat(盒列(设) || []).forEach(function (x) { if (x && x.个体ID) 表[String(x.个体ID)] = true })
    return 表
  }
  function 新个体ID(设) {
    var 已 = 个体ID表(设), n = 0, id = ''
    do {
      n += 1
      id = 'pk-author-' + Date.now().toString(36) + '-' + n.toString(36) + '-' + Math.random().toString(36).slice(2, 8)
    } while (已[id])
    return id
  }
  function 配个体ID(设, 条) {
    if (条 && !条.个体ID) 条.个体ID = 新个体ID(设)
    return 条
  }
  /* 已落盘的旧卡可能把同一种的多个条目写成同一个 `demo-pikachu`。
     保存时做一次归一：第一条保留原 ID，后面的重复项各自换新 ID。
     只处理缺失/重复；已有唯一 ID 原样不动，重开不再重生。 */
  function 规范个体ID(设) {
    var 见 = Object.create(null), 改 = 0
    var 归一列 = function (列) {
      (列 || []).forEach(function (条) {
        if (!条 || typeof 条 !== 'object') return
        var id = 文(条.个体ID)
        if (!id || 见[id]) { id = 新个体ID(设); 条.个体ID = id; 改 += 1 }
        见[id] = true
      })
    }
    归一列(队伍(设)); 归一列(盒列(设))
    return 改
  }
  function 宝加(设, 物种, 等级) {
    规范个体ID(设);
    var 条 = 配个体ID(设, 宝默认(物种, 等级));
    队伍(设).push(条);
    return 条;
  }
  function 盒列(设) {
    if (!是数组(设.盒子)) 设.盒子 = [];
    return 设.盒子;
  }
  function 宝盒数(设) { return 盒列(设).length }
  function 宝盒读(设, i) {
    var 条 = 盒列(设)[i];
    if (!条) return null;
    var 名 = 文(条.名), 原 = 文(条.原名), g = 图鉴条(原 || 名);
    return { i: i, 名: 名 || 文(g && g.名) || 原, 原名: 原 || 文(g && g.原名), 等级: 夹整(条.等级, 1, 100) };
  }
  function 宝盒们(设) {
    var 出 = [];
    for (var i = 0; i < 宝盒数(设); i++) { var r = 宝盒读(设, i); if (r) 出.push(r) }
    return 出;
  }
  /* 新建一只：出战未满 6 只就上队；满了就进盒子（后备），不丢个体。 */
  function 宝加入(设, 物种, 等级) {
    规范个体ID(设);
    var 条 = 配个体ID(设, 宝默认(物种, 等级));
    if (队伍(设).length < 6) {
      队伍(设).push(条);
      return { ok: true, 条: 条, 入盒: false };
    }
    盒列(设).push(条);
    return { ok: true, 条: 条, 入盒: true };
  }
  function 宝盒删(设, i) {
    var 列 = 盒列(设), n = Number(i);
    if (!isFinite(n) || n < 0 || n >= 列.length) return { ok: false, 话: '盒子里没有这一只' };
    列.splice(n, 1);
    return { ok: true };
  }
  function 宝盒移入队(设, i) {
    var 列 = 盒列(设), n = Number(i);
    if (!isFinite(n) || n < 0 || n >= 列.length) return { ok: false, 话: '盒子里没有这一只' };
    if (队伍(设).length >= 6) return { ok: false, 话: '出战队伍已满 6 只；先删一只或把盒中这只留在后备' };
    var 条 = 列.splice(n, 1)[0];
    队伍(设).push(条);
    return { ok: true, 条: 条 };
  }
  function 宝删(设, i) {
    var 列 = 队伍(设), n = Number(i);
    if (!isFinite(n) || n < 0 || n >= 列.length) return { ok: false, 话: '没有这一只' };
    列.splice(n, 1);
    return { ok: true };
  }
  /** 换物种：等级/个体值/努力值/性格/道具都留着，**特性和招式必须重配**
      —— 招式池是按物种筛的，留着上一只的招就是「喷火龙会十万伏特」。 */
  function 宝写(设, i, 键, 值, 子) {
    var 条 = 队伍(设)[i];
    if (!条) return { ok: false, 话: '没有这一只' };
    配个体ID(设, 条);
    if (键 === '物种') {
      var 图 = 图鉴条(值);
      if (!图) return { ok: false, 话: '图鉴里没有这一只' };
      var d = 宝默认(图.原名, 条.等级);
      条.名 = d.名; 条.原名 = d.原名; 条.特性 = d.特性; 条.招式 = d.招式;
      ['特性生效', '特性槽', '特性选中', '招式PP', '图鉴'].forEach(function (k) { delete 条[k]; });
      if (条.图 != null) 条.图 = d.原名;
      写宝特性(条, 图, d.特性);
      return { ok: true, 条: d };
    }
    if (键 === '昵称') {
      var 称呼 = 模块('宝可梦称呼');
      if (!称呼) return { ok: false, 话: '昵称校验未加载' };
      try {
        var 昵称 = 称呼.规范昵称(文(值) ? 值 : null);
        if (昵称 == null) delete 条.昵称;
        else 条.昵称 = 昵称;
        return { ok: true, 值: 昵称 || '' };
      } catch (e) {
        return { ok: false, 话: e.message };
      }
    }
    if (键 === '等级') { 条.等级 = 夹整(值, 1, 100); return { ok: true, 值: 条.等级 } }
    if (键 === '钛晶属性') {
      var 属性 = 文(值);
      if (属性 && !模块('特殊机制')?.系表().includes(属性)) return { ok: false, 话: '请从下拉框选择已登记的太晶属性' };
      if (属性) 条.钛晶属性 = 属性;
      else delete 条.钛晶属性;
      return { ok: true };
    }
    if (键 === '特性') {
      if (!写宝特性(条, 图鉴条(条.原名 || 条.名), 文(值))) return { ok: false, 话: '请从下拉框选择该物种的特性' };
      return { ok: true };
    }
    if (键 === '性格') {
      var 性 = 文(值);
      if (!性格条(性)) 性 = 中性性格();
      条.性格 = 性; return { ok: true, 值: 性 };
    }
    if (键 === '携带道具' || 键 === '血药') {
      var 道 = 道具显示名(值);
      var 候选 = 键 === '携带道具' ? 道具们() : 血药们();
      if (道 && 候选.indexOf(道) < 0) return { ok: false, 话: '请从下拉框选择已登记的道具' };
      if (是数组(条.携带)) {
        var 携 = 条.携带.slice();
        // 拆出导入时共用数组的血药位，保持两个下拉独立。
        if (条.血药 == null && 携.length > 1) {
          var 旧血药 = 道具显示名(携[1]);
          if (血药们().includes(旧血药)) {
            条.血药 = 旧血药;
            携.splice(1, 1);
          }
        }
        if (键 === '携带道具') {
          var 旧 = 道具显示名(条.携带道具 ?? 携[0]);
          携 = 携.filter(function (x, i) {
            var 名 = 道具显示名(x);
            return !(i === 0 && 条.携带道具 !== '') && 名 !== 旧 && 名 !== 道;
          });
          if (道) 携.unshift(道);
        }
        条.携带 = 携;
      }
      条[键] = 道;
      return { ok: true };
    }
    if (键 === '招式') {
      var j = 夹整(子, 0, 3);
      var 招 = 是数组(条.招式) ? 条.招式.slice() : [];
      var 招名 = 文(值), 旧名 = 招式显示名(招[j]);
      if (招名 === 旧名) return { ok: true };
      if (招名 && !招式池(条.原名 || 条.名, 条.等级).includes(招名)) return { ok: false, 话: '请从下拉框选择可学招式' };
      if (招名 && 招.some(function (m, i) { return i !== j && 招式显示名(m) === 招名; })) return { ok: false, 话: '这只宝可梦已配置这个招式' };
      while (招.length < 4) 招.push('');
      var 旧招 = 招[j];
      招[j] = 招名;
      条.招式 = 招;
      if (旧名 && 是对象(条.招式PP)) {
        var PP键 = function (m) { return 文(m?.复制PP键 || m?.原招名 || m?.原招 || 招式显示名(m)); };
        var 旧键 = PP键(旧招);
        if (!招.some(function (m) { return PP键(m) === 旧键; })) {
          条.招式PP = Object.assign({}, 条.招式PP);
          delete 条.招式PP[旧键];
        }
      }
      return { ok: true };
    }
    if (键 === '个体值' || 键 === '努力值') {
      var 顶 = 键 === '个体值' ? 31 : 252;
      var 表 = 规六(条[键], 顶);
      var k = 文(子);
      if (六项.indexOf(k) < 0) return { ok: false, 话: '没有这一项：' + k };
      表[k] = 夹整(值, 0, 顶);
      条[键] = 表;
      return { ok: true, 值: 表[k] };
    }
    return { ok: false, 话: '不认识的键：' + 键 };
  }
  /** 六维预览：和开战同一个公式（`养成值.六维`），页面只负责显示 */
  function 宝六维(设, i) {
    var r = 宝读(设, i), G = 模块('养成值');
    if (!r || !r.图鉴 || !G || typeof G.六维 !== 'function') return null;
    try { return G.六维(r.图鉴.种族值, r.等级, r.个体值, r.努力值, 性格条(r.性格), { 最高等级: 100 }) } catch (e) { return null }
  }

  /* ---- 训练家四格（名 / 金钱 / 徽章 / 可命令等级）----
     真源是卡里的四条变量 `训练家_*`（面板、`道馆战`、`养成值.训练家` 都读它们）。
     变量还没建（命令行 / 光有设置没有卡）时退回 `设.训练家`；两处都写，避免
     「界面改了、变量还是旧数」那种两边各说一套。 */
  var 训键们 = [
    ['名', '训练家_名'], ['金钱', '训练家_金钱'],
    ['徽章', '训练家_徽章'], ['可命令等级', '训练家_可命令等级']
  ];
  function 训夹(键, v) {
    if (键 === '名') return 文(v) || '训练家';
    if (键 === '金钱') return 夹整(v, 0, 99999999);
    if (键 === '徽章') return 夹整(v, 0, Number.MAX_SAFE_INTEGER);
    if (键 === '可命令等级') return 夹整(v, 0, 100);
    return v;
  }
  function 训变量(键) {
    var 根 = 全根(), V = 根.VARS;
    var 列 = (V && 是数组(V.variables)) ? V.variables : [];
    for (var i = 0; i < 列.length; i++) {
      var t = 文(列[i] && 列[i].title);
      for (var j = 0; j < 训键们.length; j++) if (t === 训键们[j][1] && 训键们[j][0] === 键) return 列[i];
    }
    return null;
  }
  function 训读(设) {
    var 存 = (设 && 设.训练家 && typeof 设.训练家 === 'object' && !是数组(设.训练家)) ? 设.训练家 : {};
    var 出 = { 名: '训练家', 金钱: 0, 徽章: 0, 可命令等级: 0 };
    训键们.forEach(function (p) {
      /* **变量优先**：卡里已经声明了 `训练家_*`，那才是玩家真正看到/被改的那一个数 */
      var v = 训变量(p[0]);
      if (v && 文(v.defaultValue) !== '') 出[p[0]] = 训夹(p[0], v.defaultValue);
      else if (存[p[0]] != null) 出[p[0]] = 训夹(p[0], 存[p[0]]);
    });
    return 出;
  }
  function 训写(设, 键, 值) {
    if (训键们.every(function (p) { return p[0] !== 键 })) return { ok: false, 话: '不认识的键：' + 键 };
    if (!设.训练家 || typeof 设.训练家 !== 'object' || 是数组(设.训练家)) 设.训练家 = {};
    var v = 训夹(键, 值);
    设.训练家[键] = v;
    var x = 训变量(键), 根 = 全根();
    if (x) {
      x.defaultValue = String(v);
      try { if (typeof 根.vSaveVars === 'function') 根.vSaveVars() } catch (e) { }
    }
    return { ok: true, 值: v };
  }

  /**
   * 训练家名字**写了没有**（返回写了的那个名字，没写返回空串）。
   *
   * 不能拿 `训读().名` 判：那个函数的兜底就是「训练家」——
   * 空卡也会返回四个字，于是「没写名字」永远判不出来。
   * 这里只认两处真源：卡上 `训练家_名` 变量的初值、`设.训练家.名`。
   * 体检那条「训练家没写名字」和 ④ 段第一格看的是同一处。
   */
  function 训名写了(设) {
    var v = 训变量('名');
    if (v && 文(v.defaultValue) !== '') return 文(v.defaultValue);
    var 存 = (设 && 设.训练家 && typeof 设.训练家 === 'object' && !是数组(设.训练家)) ? 设.训练家 : {};
    return 文(存.名);
  }

  /* ============================================================
     训练家与队伍（ELE-005 · W-01）：**作者的对手训练家**
     ------------------------------------------------------------
     真源是 `设.训练家档案`（= CARDINFO.战斗模组.训练家档案），**不新开第二个键**：
     出卡（战斗进卡.训练家条目）和前端（战斗页 摊队）读的都是这一份。
     作者只在这里写一次，设定库人物介绍和前端对手数据都由它生成。

     这一层只有纯数据（读/加/删/改/夹取），一行 DOM 都不碰 ——
     DOM 在 `战斗模组页.训练家与队伍段()`，和 人物设定 里其他段同一个分工。
     ============================================================ */
  var 训档上限 = 6;
  function 训档们(设) {
    if (!设 || typeof 设 !== 'object') return [];
    if (!是数组(设.训练家档案)) 设.训练家档案 = [];
    return 设.训练家档案;
  }
  function 训档数(设) { return 训档们(设).length }
  function 训档夹(v, a, b) { var n = Math.round(数(v, a)); return n < a ? a : (n > b ? b : n) }
  function 训档默认物种() {
    var 列 = 物种们();
    if (列.indexOf('皮卡丘') >= 0) return '皮卡丘';
    return 列.length ? 列[0] : '';
  }
  /* 新建一只队员：物种 → 特性 / 招式从这个物种的池里取（和 宝默认 同一个口径） */
  function 训档队员(物种, 等级) {
    var 物 = 文(物种) || 训档默认物种();
    var 级 = 训档夹(等级, 1, 100);
    var 特们 = 物 ? 特性们(物) : [];
    return { 物种: 物, 等级: 级, 特性: 特们.length ? 特们[0] : '', 招式: [], 持物: '' };
  }
  function 训档新(名) {
    return { 名: 文(名) || ('新训练家' + (Date.now() % 1000)), 身份: '', 等级: 30, 别名: [], 队伍: [训档队员('', 30)] };
  }
  /* 加一个训练家。同名不许加（唯一真源要求「重复姓名唯一」） */
  function 训档加(设, 名) {
    var 列 = 训档们(设);
    if (列.length >= 24) return { ok: false, 话: '训练家最多 24 个（再多 AI 也记不住）' };
    var n = 文(名);
    if (n && 列.some(function (a) { return 文(a && a.名) === n })) return { ok: false, 话: '已经有叫「' + n + '」的训练家了' };
    var 条 = 训档新(n);
    列.push(条);
    return { ok: true, 条: 条, i: 列.length - 1 };
  }
  function 训档删(设, i) {
    var 列 = 训档们(设), k = Number(i);
    if (!isFinite(k) || k < 0 || k >= 列.length) return { ok: false, 话: '没有这一条' };
    列.splice(k, 1);
    return { ok: true };
  }
  function 训档读(设, i) {
    var 列 = 训档们(设), k = Number(i);
    if (!isFinite(k) || k < 0 || k >= 列.length) return null;
    return 列[k];
  }
  function 训档写(设, i, 键, 值) {
    var a = 训档读(设, i);
    if (!a) return { ok: false, 话: '没有这一条' };
    if (键 === '名') {
      var n = 文(值);
      if (!n) return { ok: false, 话: '训练家必须有名字' };
      var 撞 = 训档们(设).some(function (x) { return x !== a && 文(x && x.名) === n });
      if (撞) return { ok: false, 话: '已经有叫「' + n + '」的训练家了 —— 重名队伍会互相覆盖' };
      a.名 = n; return { ok: true, 值: n };
    }
    if (键 === '身份') { a.身份 = 文(值); return { ok: true } }
    if (键 === '等级') { a.等级 = 训档夹(值, 1, 150); return { ok: true, 值: a.等级 } }
    if (键 === '别名') {
      a.别名 = 文(值).split(/[,，、]/).map(文).filter(Boolean).slice(0, 6);
      return { ok: true, 值: a.别名 };
    }
    if (键.indexOf('机制装备-') === 0) {
      var 装ID = 文(键.slice('机制装备-'.length));
      var 机 = 模块('宝可梦机制约束');
      if (!机 || typeof 机.合法训练家装备 !== 'function' || !机.合法训练家装备(装ID))
        return { ok: false, 话: '机制装备只支持极巨化 / 太晶化' };
      var 装列 = 是数组(a.机制装备) ? a.机制装备.slice() : [];
      if (值 === 'yes') { if (!装列.includes(装ID)) 装列.push(装ID) }
      else 装列 = 装列.filter(function (x) { return x !== 装ID });
      if (装列.length) a.机制装备 = 装列; else delete a.机制装备;
      return { ok: true, 值: 装列 };
    }
    return { ok: false, 话: '不认识的键：' + 键 };
  }
  function 训档宝加(设, i, 物种, 等级) {
    var a = 训档读(设, i);
    if (!a) return { ok: false, 话: '没有这个训练家' };
    if (!是数组(a.队伍)) a.队伍 = [];
    if (a.队伍.length >= 训档上限) return { ok: false, 话: '单打最多 ' + 训档上限 + ' 只' };
    a.队伍.push(训档队员(物种, 等级));
    return { ok: true, j: a.队伍.length - 1 };
  }
  function 训档宝删(设, i, j) {
    var a = 训档读(设, i);
    var k = Number(j);
    if (!a || !是数组(a.队伍) || !isFinite(k) || k < 0 || k >= a.队伍.length) return { ok: false, 话: '没有这一只' };
    a.队伍.splice(k, 1);
    return { ok: true };
  }
  function 训档宝写(设, i, j, 键, 值, 子) {
    var a = 训档读(设, i);
    var e = a && 是数组(a.队伍) ? a.队伍[Number(j)] : null;
    if (!e) return { ok: false, 话: '没有这一只' };
    if (键 === '物种') {
      var 物 = 文(值);
      if (!物) return { ok: false, 话: '物种不能空' };
      var g = 图鉴条(物);
      if (!g) return { ok: false, 话: '图鉴里没有「' + 物 + '」' };
      e.物种 = 文(g.名) || 物;
      /* 换物种必须重配特性和招式（招式池按物种筛的），否则「喷火龙会十万伏特」 */
      var 特们 = 特性们(e.物种);
      e.特性 = 特们.length ? 特们[0] : '';
      e.招式 = [];
      return { ok: true };
    }
    if (键 === '等级') { e.等级 = 训档夹(值, 1, 100); return { ok: true, 值: e.等级 } }
    if (键 === '特性') { e.特性 = 文(值); return { ok: true } }
    if (键 === '持物') { e.持物 = 文(值); return { ok: true } }
    if (键 === '机制') {
      var 机 = 模块('宝可梦机制约束');
      var 机ID = 文(子);
      if (!机 || typeof 机.规范 !== 'function' || !机.规范(机ID))
        return { ok: false, 话: '未知机制：' + 机ID };
      var 列 = 是数组(e.机制) ? e.机制.slice() : [];
      if (值 === 'yes') { if (!列.includes(机ID)) 列.push(机ID) }
      else 列 = 列.filter(function (x) { return x !== 机ID });
      if (列.length) e.机制 = 列; else delete e.机制;
      return { ok: true, 值: 列 };
    }
    if (键 === '招式') {
      var n = 训档夹(子, 0, 3);
      var 招 = 是数组(e.招式) ? e.招式.map(文) : [];
      while (招.length < 4) 招.push('');
      招[n] = 文(值);
      e.招式 = 招.slice(0, 4).filter(Boolean);
      return { ok: true };
    }
    return { ok: false, 话: '不认识的键：' + 键 };
  }
  /* 校验：真源是 战斗进卡.训练家档案问题（出卡用的是同一份判据） */
  function 训档校验(设) {
    var J = 模块('战斗进卡');
    var 列 = 训档们(设);
    if (J && typeof J.训练家档案问题 === 'function') {
      try { return J.训练家档案问题(列) || [] } catch (e) { /* 落到下面本地兜底 */ }
    }
    var 出 = [];
    var 见 = {};
    列.forEach(function (a, i) {
      var n = 文(a && a.名);
      if (!n) 出.push({ 级别: '红', 码: '训练家没名字', 话: '第 ' + (i + 1) + ' 条没写名字' });
      else if (见[n]) 出.push({ 级别: '红', 码: '训练家重名', 话: '「' + n + '」写了两条' });
      if (n) 见[n] = 1;
      if (!是数组(a && a.队伍) || !a.队伍.length) 出.push({ 级别: '红', 码: '队伍空', 话: '「' + n + '」一只都没有' });
    });
    return 出;
  }
  /* 预览：出卡会生成的那一条设定库条目（同一个函数，不是第二份文案） */
  function 训档预览(设, i) {
    var a = 训档读(设, i);
    if (!a) return null;
    var J = 模块('战斗进卡');
    if (J && typeof J.训练家条目 === 'function') { try { return J.训练家条目(a) } catch (e) { return null } }
    return null;
  }

  var API = {
    列表键们: 列表键们, 队伍: 队伍, 找: 找, 确保: 确保, 读: 读,
    写列表: 写列表, 加: 加, 删: 删,
    上限: 上限, 资质行数: 资质行数, 写资质: 写资质, 加资质行: 加资质行, 删资质: 删资质,
    写元素: 写元素, 夹: 夹, 夹全部: 夹全部, 校验: 校验, 摘要: 摘要, 编入: 编入, 展开编组: 展开编组,
    /* 宝可梦那一套：④ 段在这个包下面配的是队伍，不是一个人的装备 */
    训档上限: 训档上限, 训档们: 训档们, 训档数: 训档数, 训档读: 训档读,
    训档加: 训档加, 训档删: 训档删, 训档写: 训档写,
    训档宝加: 训档宝加, 训档宝删: 训档宝删, 训档宝写: 训档宝写, 训档队员: 训档队员,
    训档校验: 训档校验, 训档预览: 训档预览,
    六项: 六项, 宝字段们: 宝字段们,
    宝数: 宝数, 宝读: 宝读, 宝们: 宝们, 宝加: 宝加, 宝删: 宝删, 宝写: 宝写,
    宝加入: 宝加入, 规范个体ID: 规范个体ID, 宝盒数: 宝盒数, 宝盒读: 宝盒读, 宝盒们: 宝盒们,
    宝盒删: 宝盒删, 宝盒移入队: 宝盒移入队,
    宝默认: 宝默认, 宝六维: 宝六维,
    物种们: 物种们, 特性们: 特性们, 招式池: 招式池, 道具们: 道具们, 血药们: 血药们,
    性格表: 性格表, 性格条: 性格条, 中性性格: 中性性格,
    训键们: 训键们, 训读: 训读, 训写: 训写, 训名写了: 训名写了
  };
  if (typeof window === 'undefined') globalThis.人物设定 = API;
  else window.人物设定 = API;
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
