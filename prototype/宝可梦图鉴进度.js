/* 宝可梦图鉴进度.js · 见过 / 收服 两档（2026-11-01）
   ============================================================================
   作者要求：图鉴进度「要有」。

   两档，只两档：
     `见`  见过（登场 / 遇过 / 图鉴上认过）
     `收`  收服（进队 / 抓到 / 进化得到）—— **收服的必然见过**，记 `收` 会顺手记 `见`

   存在哪：走卡里现成的**变量表**（`变量接口` 那一套），一条 string：
     `图鉴进度` = `见:1,4,7|收:1,4`
       为什么不是「一只一条变量」：图鉴 1518 只，就是 1518 条变量 ——
       卡一开就要读 1518 个键，玩家的手机不该为这个发热，作者的表也翻不动。
       为什么不是 localStorage：卡跑在 iframe 里，存档只有变量表一份，
       写 localStorage 换个设备就没了，而且和「卡内不许有工具痕迹」冲突。
     读写一对固定：`存()` 出字符串给变量，`取(串)` 从变量读回来。别手改那个串。

   **对外不给数字**：AI 只看 `说()` 那一句档位话（如「图鉴收了三成」）。
   `统计()` 出的是数字，给程序和作者界面用，不进提示词。
   ============================================================================ */
(function () {
  var 根 = typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this);

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 模(名) { return 根[名] || null }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }

  /** 图鉴键 → 1，见过；收服另存一张。键统一成「图鉴编号」，查不到数据时退回名字 */
  var 见过 = {};
  var 收过 = {};

  /** 变量名（`变量表()` 与调用方共用这一份，别处不许再拼一遍） */
  var 变量名 = '图鉴进度';

  /**
   * 把「编号 / 名字」归一成一个键。
   *
   * 为什么优先编号：AI 一会儿写 `25`、一会儿写 `皮卡丘`，同一只不能记成两条。
   * `宝可梦数据.编号()` 要的是**条目对象**不是名字，所以先 `查图鉴` 再取号。
   * 数据没载入 / 查不到这只 → 退回名字本身（宁可按名字记，也别丢这一笔）。
   */
  function 键(x) {
    var s = 文(x);
    if (!s) return '';
    var D = 模('宝可梦数据');
    if (D && typeof D.查图鉴 === 'function') {
      var g = null;
      try { g = D.查图鉴(s) } catch (e) { g = null }
      if (g) {
        var n = 0;
        try { n = Math.round(数(D.编号(g), 0)) } catch (e2) { n = 0 }
        if (n > 0) return String(n);
        var 名 = 文(g.名);
        if (名) return 名;
      }
    }
    if (/^\d+$/.test(s)) return String(Math.round(Number(s)));
    return s;
  }

  /** 档位归一：认「收服」的各种写法，认不出返回空串（不猜） */
  function 档位(档) {
    var s = 文(档);
    if (!s) return '';
    if (/收|捕|抓|捉|get/i.test(s)) return '收';
    if (/见|遇|看|认|see/i.test(s)) return '见';
    return '';
  }

  /**
   * 记一笔。
   * @param 键或名 图鉴编号（数字 / 数字串）或宝可梦名
   * @param 档     `'见'` / `'收'`（也认「收服」「见过」，见 `档位()`）
   * @return 这一只记完以后的状态 `{见, 收}`；输入坏了返回 null（**不抛错**）
   */
  function 记(键或名, 档) {
    var k = 键(键或名);
    var d = 档位(档);
    if (!k || !d) return null;
    见过[k] = 1;
    if (d === '收') 收过[k] = 1;
    return 查(k);
  }

  /**
   * 这一只的档案：两个布尔值（见过 / 收服）。没记过就是两个 false。
   */
  function 查(键或名) {
    var k = 键(键或名);
    if (!k) return { 见: false, 收: false };
    return { 见: !!见过[k], 收: !!收过[k] };
  }

  /** 图鉴总条数（数据没载入就是 0，调用方自己按 0 处理） */
  function 总() {
    var D = 模('宝可梦数据');
    var 列 = D && D.图鉴;
    return 是数组(列) ? 列.length : 0;
  }

  /**
   * 见过的几只、收服的几只、图鉴总数（数字）。
   * 给作者界面和程序用，**不进提示词** —— AI 只看 `说()` 那一句。
   */
  function 统计() {
    return { 见: Object.keys(见过).length, 收: Object.keys(收过).length, 总: 总() };
  }

  /** 0~9999 的中文写法。`说()` 里一个阿拉伯数字都不许有（那是给 AI 的句子） */
  function 中文数(n) {
    var x = Math.max(0, Math.round(数(n, 0)));
    if (x === 0) return '零';
    var 字 = '零一二三四五六七八九';
    var 位 = ['', '十', '百', '千'];
    var s = String(x), 出 = '', 补零 = false;
    for (var i = 0; i < s.length; i++) {
      var d = Number(s[i]), p = s.length - 1 - i;
      if (d === 0) { if (出) 补零 = true; continue }
      if (补零) { 出 += '零'; 补零 = false }
      出 += 字[d] + 位[p];
    }
    if (出.indexOf('一十') === 0) 出 = 出.slice(1);
    return 出 || '零';
  }

  /**
   * 一句档位话（**给 AI 的，只有中文数字**）。
   *
   * 为什么用「成」不用「收了 2 只」：作者要的是「进度感」。
   * 1518 只的图鉴里收 2 只，说「两成」是撒谎，说「两只」是噪音 ——
   * 所以不足一成时**不报成数**，只说见过多少、还没开张。
   */
  function 说() {
    var t = 统计();
    if (!t.见 && !t.收) return '图鉴还空着，一只都没见过';
    if (!t.总) return '图鉴见过' + 中文数(t.见) + '只，收服' + 中文数(t.收) + '只';
    var 成 = Math.round(t.收 / t.总 * 10);
    if (成 >= 10) return '图鉴收齐了';
    if (成 <= 0) {
      return t.收
        ? '图鉴刚开张，见过' + 中文数(t.见) + '只，收服' + 中文数(t.收) + '只'
        : '图鉴见过' + 中文数(t.见) + '只，一只还没收服';
    }
    return '图鉴收了' + 中文数(成) + '成，见过' + 中文数(t.见) + '只';
  }

  /** 排序：编号在前按大小，名字在后按字典序（只影响存出来的串好不好看） */
  function 排序键们(表) {
    var 号 = [], 名 = [];
    Object.keys(表).forEach(function (k) { (/^\d+$/.test(k) ? 号 : 名).push(k) });
    号.sort(function (a, b) { return Number(a) - Number(b) });
    名.sort();
    return 号.concat(名);
  }

  /** 编码成一条字符串，给变量 `图鉴进度` */
  function 存() {
    return '见:' + 排序键们(见过).join(',') + '|收:' + 排序键们(收过).join(',');
  }

  /**
   * 从变量串读回来。**空串 / 坏串都只是清空，不抛错** ——
   * 变量被作者手改坏的时候，卡该照常打得开，只是图鉴从头算。
   */
  function 取(串) {
    见过 = {}; 收过 = {};
    var s = 文(串);
    if (!s) return 统计();
    s.split('|').forEach(function (段) {
      var p = 段.split(':');
      if (p.length < 2) return;
      var d = 档位(p[0]);
      if (!d) return;
      p[1].split(',').forEach(function (k) {
        k = 文(k);
        if (!k) return;
        见过[k] = 1;
        if (d === '收') 收过[k] = 1;
      });
    });
    /* 串里写了 `收` 却没写 `见` 的（手改过）—— 收服的必然见过 */
    Object.keys(收过).forEach(function (k) { 见过[k] = 1 });
    return 统计();
  }

  function 清空() { 见过 = {}; 收过 = {}; return 统计() }

  /**
   * 变量表声明。`变量接口.ensure(卡数据, 宝可梦图鉴进度.变量表())` 就能建这条变量；
   * 值由 `存()` 写、`取()` 读 —— 本模块自己**不碰 VARS**（读写都在卡里那一层）。
   */
  function 变量表() {
    return [{
      名: 变量名, 类型: 'string', 初值: '',
      说明: '图鉴进度（见过 / 收服）。由 宝可梦图鉴进度.存() 写入、取() 读回；手改会让这一档从头算'
    }];
  }

  var API = {
    变量名: 变量名, 变量表: 变量表,
    记: 记, 查: 查, 统计: 统计, 总: 总, 说: 说,
    存: 存, 取: 取, 清空: 清空, 中文数: 中文数
  };
  if (根) 根.宝可梦图鉴进度 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
