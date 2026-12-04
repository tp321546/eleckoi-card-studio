/* ============================================================
   商店配置.js · 作者侧「商店」唯一入口（2026-11-20）
   ------------------------------------------------------------
   为什么单独一份：商店只属于商人，不重写「物品与效果」整段。
   `战斗模组页.js` 只负责在「五、物品与效果 → ③ 背包」后面
   调一次 `商店配置.段()`，并把 change / click 转给它。

   数据真源：`CARDINFO.战斗模组.商人`
     兼容三种老写法：`true` / `[…]` / `{店们:[…]}`。
     存回去统一成 `{店们:[…]}`；店里的 `商品` 是作者给**单件**写的
     买价 / 卖价 / 库存，`商人.开张` 直接按这三格上架。

   固定候选取自作者当前的「② 绑定表」：
     买价留空 = 回落到物品价（`基础价` → 具名报价 → 产线×品阶表价）；
     三档都没有价时这件**不会上架**，所以行内会提示填买价或回绑定表定价。
     指定买价与指定卖价都会再乘本店「地点系数」；
     指定卖价**只对还挂在本店货架（有库存）的那件**生效，售罄/下架后
     回参考价 × 0.35。同城卖回「拒收」= 本店一律不收任何物品。
     所以「单件价格可填」与「成交读它」是同一份数据，不另存一份价。

   本模块只出 HTML / 改 `设.商人`，保存与读回由 `战斗模组页` 的
   `写设置 / 读设置` 走同一份 `CARDINFO.战斗模组`（不在卡上新建变量）。
   ============================================================ */
(function () {
  'use strict';

  var 根 = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined') ? globalThis : this;

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d == null ? 0 : d) }
  function 整(x, d) { return Math.round(数(x, d)) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 是对象(x) { return !!x && typeof x === 'object' && !是数组(x) }
  function esc(x) {
    return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function 问(说明) {
    try { if (根 && typeof 根.问 === 'function') return 根.问(说明) } catch (e) {}
    return '<span class="q" title="' + esc(说明) + '">?</span>';
  }
  function 商人() { try { return 根.商人 || null } catch (e) { return null } }
  function 物品() { try { return 根.物品绑定 || null } catch (e) { return null } }

  var 品全部 = ['凡品', '下品', '中品', '上品', '极品', '仙品'];
  var 价档 = [
    { 键: '凡~中', 名: '凡品 ~ 中品', 品阶: ['凡品', '下品', '中品'] },
    { 键: '凡~上', 名: '凡品 ~ 上品', 品阶: ['凡品', '下品', '中品', '上品'] },
    { 键: '全部', 名: '全部六阶', 品阶: 品全部.slice() },
    { 键: '仅凡品', 名: '只卖凡品', 品阶: ['凡品'] },
    { 键: '下~中', 名: '下品 ~ 中品', 品阶: ['下品', '中品'] }
  ];

  function 默认店() {
    return {
      头: '新商店', 类: '', 件数: 6,
      品阶: ['凡品', '下品', '中品'],
      固定: [], 商品: [],
      地点系数: 1, 上限: 3, 允许砍: true, 同城: false, 种子: ''
    };
  }

  function 规范商品(it) {
    it = 是对象(it) ? it : {};
    return {
      名: 文(it.名 || it.词条),
      买价: Math.max(0, 整(it.买价 != null ? it.买价 : it.价, 0)),
      卖价: Math.max(0, 整(it.卖价, 0)),
      库存: Math.max(0, 整(it.库存, 0))
    };
  }
  function 规范店(s) {
    s = 是对象(s) ? s : {};
    return {
      头: 文(s.头 || s.名) || '店铺',
      类: 文(s.类),
      件数: Math.max(1, Math.min(24, 整(s.件数, 6))),
      品阶: (是数组(s.品阶) ? s.品阶 : []).map(文).filter(Boolean),
      固定: (是数组(s.固定) ? s.固定 : []).map(文).filter(Boolean),
      商品: (是数组(s.商品) ? s.商品 : []).map(规范商品),
      地点系数: (function () { var n = 数(s.地点系数, 1); return n > 0 ? n : 1 })(),
      上限: Math.max(1, Math.min(20, 整(s.上限, 3))),
      允许砍: s.允许砍 !== false,
      同城: !!s.同城,
      种子: 文(s.种子),
      ...(文(s.柜台节点) ? { 柜台节点: 文(s.柜台节点) } : {})
    };
  }

  /** 卡上那份 → `{店们:[…]}`（永远可写；认不出就空表） */
  function 规范(源) {
    var o = 源;
    if (typeof o === 'string') { try { o = JSON.parse(o) } catch (e) { o = null } }
    if (o === true) o = { 店们: [] };
    if (是数组(o)) o = { 店们: o };
    if (!是对象(o)) o = { 店们: [] };
    var 店们 = (是数组(o.店们) ? o.店们 : []).map(规范店);
    return { 店们: 店们 };
  }
  function 取(设) { return 规范(设 && 设.商人) }
  function 存(设, 配) { if (设 && typeof 设 === 'object') 设.商人 = 规范(配) }

  /** 当前店选中的品阶档（认不出时按默认「凡~中」） */
  function 选中档(店) {
    var 列 = (店 && 是数组(店.品阶) && 店.品阶.length) ? 店.品阶 : ['凡品', '下品', '中品'];
    for (var i = 0; i < 价档.length; i++) {
      if (价档[i].品阶.length === 列.length && 价档[i].品阶.every(function (p, k) { return p === 列[k] })) return 价档[i].键;
    }
    return '凡~中';
  }

  /** 作者「② 绑定表」里的物品名（固定候选；取不到就空） */
  function 物品名们(设, 包id) {
    var W = 物品();
    if (!W || typeof W.列表 !== 'function') return [];
    try {
      return (W.列表(设 && 设.物品绑定, 文(包id)) || [])
        .map(function (r) { return 文(r && r.词条) }).filter(Boolean);
    } catch (e) { return [] }
  }

  /** ②绑定表里那一行（价格三格：产线 / 品阶 / 基础价）；取不到就 null */
  function 绑定行(设, 包id, 名) {
    var n = 文(名);
    if (!n) return null;
    var W = 物品();
    if (!W || typeof W.规范 !== 'function') return null;
    try {
      var b = W.规范(设 && 设.物品绑定, 文(包id));
      var 列 = (b && b.表) || [];
      for (var i = 0; i < 列.length; i++) if (列[i] && 文(列[i].词条) === n) return 列[i];
    } catch (e) {}
    return null;
  }

  /** 「买价留空」时商人会回落到哪个价：基础价 → 具名报价 → 产线×品阶表价；查不到 0 */
  function 保底买价(设, 包id, 名) {
    var n = 文(名);
    if (!n) return 0;
    var 行 = 绑定行(设, 包id, n);
    var S = 商人();
    if (S && typeof S.价名 === 'function') {
      try { return Math.max(0, 数(S.价名(n, 行), 0)) } catch (e) {}
    }
    return 行 ? Math.max(0, 数(行.基础价, 0)) : 0;
  }

  function 系数值(店) {
    var n = 数(店 && 店.地点系数, 1);
    return n > 0 ? n : 1;
  }

  /** 指定商品行的就近提示：只写玩家真正会遇到的后果（上架 / 实付 / 回收 / 未定价） */
  function 行提示HTML(it, 保, 系) {
    var 名 = 文(it && it.名);
    if (!名) {
      return '<div class="bp-hint" data-bp-shop-tip="1" style="margin-top:2px">' +
        '先从②绑定表选一件；选好后这里会写玩家实付 / 卖回会得多少。</div>';
    }
    var 填买 = Math.max(0, 整(it && it.买价, 0));
    var 填卖 = Math.max(0, 整(it && it.卖价, 0));
    var 买 = 填买 > 0 ? 填买 : 保;
    var 卖底 = 保 > 0 ? Math.max(1, Math.round(保 * 0.35)) : 0;
    var 行 = [];
    if (买 > 0) {
      行.push('买：' + (填买 > 0 ? ('填 ' + 填买) : ('留空按物品价 ' + 保)) +
        ' × 地点系数 ' + 系 + ' → 玩家实付 ' + Math.round(买 * 系));
    } else {
      行.push('未定价：买价留空时这件<b>不会上架</b>。要卖它，就在买价填一个数，' +
        '或回②绑定表给「' + esc(名) + '」填基础价 / 产线+品阶。');
    }
    if (填卖 > 0) {
      行.push('卖：只在这件还挂在本店货架时，按填 ' + 填卖 + ' × 地点系数 ' + 系 +
        ' = ' + Math.round(填卖 * 系) + ' 回收；售罄 / 下架后回参考价×0.35（约 ' +
        (卖底 > 0 ? 卖底 : '—') + '）。');
    } else {
      行.push('卖：留空按参考价×0.35' + (卖底 > 0 ? ('（约 ' + 卖底 + '）') : '（物品未定价则无从回收）') +
        '；写了指定卖价也只对仍在货架上的那件生效。');
    }
    var 警告 = !(买 > 0);
    return '<div class="bp-hint" data-bp-shop-tip="1" style="margin-top:2px' +
      (警告 ? ';color:#b7791f' : '') + '">' + 行.join('<br>') + '</div>';
  }

  function 店提示话(店) {
    var 系 = 系数值(店);
    return '本店成交价 = 填入价 × 地点系数 ' + 系 +
      '（普通货、指定商品买价与指定卖价都乘一次）。卖回本店：' +
      (店.同城
        ? '<b>一律不收</b> —— 玩家在本店卖任何东西都会被拒，不只这条街买走的那件。'
        : '允许；指定卖价只对还在本店货架上的那件生效，售罄/下架后回参考价×0.35。');
  }

  function 段包id(t) {
    try {
      var sec = t.closest('[data-bp-shop-sec]');
      return 文(sec && sec.getAttribute('data-bp-shop-pkg'));
    } catch (e) { return '' }
  }

  function 选项HTML(名们, 当前) {
    var 出 = ['<option value="">（选物品…）</option>'];
    var 见 = {};
    名们.forEach(function (n) {
      if (!n || 见[n]) return;
      见[n] = 1;
      出.push('<option value="' + esc(n) + '"' + (n === 当前 ? ' selected' : '') + '>' + esc(n) + '</option>');
    });
    if (当前 && !见[当前]) {
      出.push('<option value="' + esc(当前) + '" selected>' + esc(当前) + '（不在②绑定表里）</option>');
    }
    return 出.join('');
  }

  function 商品行HTML(设, 包id, 店, i, j, 名们) {
    var it = (店.商品 && 店.商品[j]) || 规范商品({});
    var 保 = 保底买价(设, 包id, it.名);
    var 系 = 系数值(店);
    return '<tr data-bp-shop-item-row="' + j + '">' +
      '<td><select class="bp-sel" style="width:100%" data-bp-shop-item="名" data-i="' + i + '" data-j="' + j + '"' +
        ' title="从②绑定表里挑一件；买价 / 卖价留空就回落到这件东西自己的价（基础价 → 具名报价 → 产线×品阶表价）">' +
        选项HTML(名们, it.名) + '</select>' +
        行提示HTML(it, 保, 系) + '</td>' +
      '<td><input class="bp-num" type="number" min="0" step="1" style="width:78px" data-bp-shop-item="买价" data-i="' + i + '" data-j="' + j + '"' +
        ' value="' + (it.买价 > 0 ? it.买价 : '') + '" placeholder="自动" title="玩家实付 = 这个数 × 本店地点系数。留空 = 物品价（基础价/具名/表价）× 系数；物品也没定价时这件不会上架。"></td>' +
      '<td><input class="bp-num" type="number" min="0" step="1" style="width:78px" data-bp-shop-item="卖价" data-i="' + i + '" data-j="' + j + '"' +
        ' value="' + (it.卖价 > 0 ? it.卖价 : '') + '" placeholder="自动" title="玩家卖回 = 这个数 × 地点系数，但只在这件还挂在本店货架时生效；留空或已售罄/下架 = 参考价 × 0.35（悟性另算）。"></td>' +
      '<td><input class="bp-num" type="number" min="0" step="1" style="width:64px" data-bp-shop-item="库存" data-i="' + i + '" data-j="' + j + '"' +
        ' value="' + (it.库存 > 0 ? it.库存 : '') + '" placeholder="1" title="这一件一开始有几份；0/空 = 1，卖光后从本店货架移除"></td>' +
      '<td><button class="bp-btn bp-btn-s" type="button" data-bp-shop-item-del data-i="' + i + '" data-j="' + j + '" title="从货架移除这一件">×</button></td>' +
      '</tr>';
  }

  function 店HTML(设, 包id, 店, i, 名们) {
    var 档 = 选中档(店);
    var 品 = 是数组(店.品阶) && 店.品阶.length ? 店.品阶 : ['凡品', '下品', '中品'];
    var S = 商人();
    var 产线们 = (S && typeof S.产线们 === 'function') ? S.产线们() : ['药材', '炼器材料', '阵法材料', '画符材料'];
    var 组合顶 = (店.类 ? 1 : 产线们.length) * 品.length;
    var h = '<details class="bp-sec bp-sec-in" open data-bp-shop-card="' + i + '">' +
      '<summary class="bp-sec-h"><i class="fold-caret" aria-hidden="true"></i>' +
      esc(店.头 || '商店') + '<span class="bp-tag">' + (店.商品 || []).length + ' 件指定商品</span>' +
      '<button class="bp-btn bp-btn-s" type="button" data-bp-shop-del data-i="' + i + '" title="删掉这家店（只删配置，不动绑定表 / 词条）">删店</button>' +
      问('店名 / 产线 / 品阶范围决定普通货架；「货架件数」是普通货的随机补位目标：先逐行把全部指定商品摆上架（不受这个数截断），普通货再把货架补到这个件数；指定商品多于件数时整张货架会比它多。指定商品买价留空时回落到物品价（基础价 → 具名报价 → 产线×品阶表价）；都没有时这件不会上架。买价与指定卖价都会被本店地点系数乘一次。指定卖价只对还挂在本店货架上的那件生效，售罄/下架后回参考价×0.35。砍价「不允许」= 玩家不能讲价；同城卖回「拒收」= 本店一律不收任何物品（不只这条街买走的），玩家只能卖到别家。') +
      '</summary><div class="bp-sec-b">' +
      '<div class="bp-grid">' +
      '<label class="bp-hint">店名 <input class="bp-txt" type="text" data-bp-shop="头" data-i="' + i + '" value="' + esc(店.头) + '"></label>' +
      '<label class="bp-hint">产线 <select class="bp-sel" data-bp-shop="类" data-i="' + i + '">' +
        '<option value=""' + (店.类 ? '' : ' selected') + '>全部产线</option>' +
        产线们.map(function (k) { return '<option value="' + esc(k) + '"' + (k === 店.类 ? ' selected' : '') + '>' + esc(k) + '</option>' }).join('') +
      '</select></label>' +
      '<label class="bp-hint" title="普通货的随机补位目标：先逐行把全部指定商品摆上架（不受这个数截断），普通货再把货架补到这个件数；指定商品多于件数时整张货架会比它多。">货架件数（随机补位目标） <input class="bp-num" type="number" min="1" max="24" step="1" data-bp-shop="件数" data-i="' + i + '" value="' + 店.件数 + '"></label>' +
      '<label class="bp-hint">品阶范围 <select class="bp-sel" data-bp-shop="品阶档" data-i="' + i + '">' +
        价档.map(function (x) { return '<option value="' + esc(x.键) + '"' + (x.键 === 档 ? ' selected' : '') + '>' + esc(x.名) + '</option>' }).join('') +
      '</select></label>' +
      '<label class="bp-hint" title="成交价倍数：普通货、指定商品买价、指定卖价都乘它；卖回参考价×0.35 不乘。">地点系数 <input class="bp-num" type="number" min="0.1" step="0.1" data-bp-shop="地点系数" data-i="' + i + '" value="' + 店.地点系数 + '"></label>' +
      '<label class="bp-hint">在场上限 <input class="bp-num" type="number" min="1" max="20" step="1" data-bp-shop="上限" data-i="' + i + '" value="' + 店.上限 + '"></label>' +
      '<label class="bp-hint">砍价 <select class="bp-sel" data-bp-shop="允许砍" data-i="' + i + '">' +
        '<option value="1"' + (店.允许砍 ? ' selected' : '') + '>允许</option>' +
        '<option value="0"' + (店.允许砍 ? '' : ' selected') + '>不允许</option>' +
      '</select></label>' +
      '<label class="bp-hint" title="本店回收开关：选「拒收」后玩家在本店卖任何东西都会被拒，不只这条街买走的那件；不是只拦同城。">同城卖回 <select class="bp-sel" data-bp-shop="同城" data-i="' + i + '">' +
        '<option value="0"' + (店.同城 ? '' : ' selected') + '>允许</option>' +
        '<option value="1"' + (店.同城 ? ' selected' : '') + '>拒收（一律不收）</option>' +
      '</select></label>' +
      '</div>' +
      '<p class="bp-hint" data-bp-shop-store-tip="1" style="margin:6px 0 2px">' + 店提示话(店) + '</p>' +
      '<p class="bp-hint" style="margin:6px 0 2px">普通货：' + esc(品.join(' / ')) + '，最多 ' + 组合顶 + ' 种（产线 × 品阶），随机补到「货架件数」；指定商品逐行全部上架，不受这件数截断。</p>' +
      '<table class="bp-mem" style="width:100%;border-collapse:collapse;margin:2px 0 8px">' +
        '<thead><tr><th style="text-align:left">指定商品</th><th>买价（覆盖）</th><th>卖价（覆盖）</th><th>库存</th><th></th></tr></thead>' +
        '<tbody>' + (店.商品 || []).map(function (it, j) { return 商品行HTML(设, 包id, 店, i, j, 名们) }).join('') + '</tbody>' +
      '</table>' +
      '<div class="bp-actions"><button class="bp-btn" type="button" data-bp-shop-item-add data-i="' + i + '">＋ 加指定商品</button>' +
      (名们.length ? '' : '<span class="bp-hint" style="margin:0">②绑定表还没有物品 —— 先在上面绑一件，这里才选得到。</span>') +
      '</div>' +
      '</div></details>';
    return h;
  }

  /** 作者页里那一段（`战斗模组页` 只调这一个） */
  function 段(设, 包id) {
    var 配 = 取(设);
    var 名们 = 物品名们(设, 包id);
    var h = '<details class="bp-sec bp-sec-in" open data-bp-shop-sec="1" data-bp-shop-pkg="' + esc(文(包id)) + '">' +
      '<summary class="bp-sec-h"><i class="fold-caret" aria-hidden="true"></i>③.5 商店（商人）' +
      '<span class="bp-tag">' + 配.店们.length + ' 家</span>' +
      问('只配货架：普通货与指定商品在同一家店同一份配置里。普通货按「产线 × 品阶范围」随机，补到「货架件数」这个目标；指定商品逐行全部上架、不被这个数截断，指定商品多于件数时整张货架会比它多。价格不另存第二份：指定买价留空回落到物品价（基础价 → 具名报价 → 产线×品阶表价），都没有时这件不会上架；买价与指定卖价都会再乘本店地点系数。指定卖价只对还挂在本店货架上的那件生效，售罄/下架后回参考价×0.35（悟性另算）。同城卖回「拒收」= 本店一律不收任何物品。') +
      '</summary><div class="bp-sec-b">';
    if (!配.店们.length) {
      h += '<p class="bp-hint">还没有商店。点下面「＋ 加商店」，再「＋ 加指定商品」挑一件、填买价 / 卖价即可；买价不填且物品也没定价时不会上架。</p>';
    } else {
      h += 配.店们.map(function (店, i) { return 店HTML(设, 包id, 店, i, 名们) }).join('');
    }
    h += '<div class="bp-actions"><button class="bp-btn bp-btn-p" type="button" data-bp-shop-add="1">＋ 加商店</button></div>' +
      '</div></details>';
    return h;
  }

  /** change 事件：只改 `设.商人`，保存交给调用方 */
  function 改控件(设, t) {
    if (!t || !t.getAttribute) return false;
    var 配 = 取(设);
    var 键 = t.getAttribute('data-bp-shop');
    if (键) {
      var i = 整(t.getAttribute('data-i'), -1), 店 = 配.店们[i];
      if (!店) return false;
      var v = t.value;
      if (键 === '头') 店.头 = 文(v) || '店铺';
      else if (键 === '类') 店.类 = 文(v);
      else if (键 === '件数') 店.件数 = Math.max(1, Math.min(24, 整(v, 6)));
      else if (键 === '地点系数') 店.地点系数 = (function () { var n = 数(v, 1); return n > 0 ? n : 1 })();
      else if (键 === '上限') 店.上限 = Math.max(1, Math.min(20, 整(v, 3)));
      else if (键 === '允许砍') 店.允许砍 = 文(v) !== '0';
      else if (键 === '同城') 店.同城 = 文(v) === '1';
      else if (键 === '品阶档') {
        for (var k = 0; k < 价档.length; k++) if (价档[k].键 === 文(v)) { 店.品阶 = 价档[k].品阶.slice(); break }
      } else return false;
      存(设, 配);
      /* 单格改完不整段重画（否则正在填的框会失焦），只把这一店的就近提示换成
         新的实际后果：地点系数影响全店每行，同城只影响店头那句。 */
      try {
        var 卡 = t.closest('[data-bp-shop-card]');
        if (卡) {
          var 提 = 卡.querySelector('[data-bp-shop-store-tip]');
          if (提) 提.innerHTML = 店提示话(店);
          if (键 === '地点系数') {
            var 包号 = 段包id(t);
            var 行们 = 卡.querySelectorAll('[data-bp-shop-item-row]');
            for (var r = 0; r < 行们.length; r++) {
              var 选 = 行们[r].querySelector('[data-bp-shop-item="名"]');
              var jj = 选 ? 整(选.getAttribute('data-j'), -1) : -1;
              var 件 = (jj >= 0 && 店.商品) ? 店.商品[jj] : null;
              var 提行 = 行们[r].querySelector('[data-bp-shop-tip]');
              if (件 && 提行) 提行.outerHTML = 行提示HTML(件, 保底买价(设, 包号, 件.名), 系数值(店));
            }
          }
        }
      } catch (e) {}
      return true;
    }
    var 键2 = t.getAttribute('data-bp-shop-item');
    if (键2) {
      var i2 = 整(t.getAttribute('data-i'), -1), j2 = 整(t.getAttribute('data-j'), -1);
      var 店2 = 配.店们[i2], it = 店2 && 店2.商品 && 店2.商品[j2];
      if (!it) return false;
      var v2 = t.value;
      if (键2 === '名') it.名 = 文(v2);
      else if (键2 === '买价') it.买价 = Math.max(0, 整(v2, 0));
      else if (键2 === '卖价') it.卖价 = Math.max(0, 整(v2, 0));
      else if (键2 === '库存') it.库存 = Math.max(0, 整(v2, 0));
      else return false;
      存(设, 配);
      /* 改物品名 / 买价 / 卖价后，立刻把这一行提示换成新的实际后果（未定价 / 实付 / 回收）。 */
      try {
        var 行 = t.closest('[data-bp-shop-item-row]');
        if (行) {
          var 提示 = 行.querySelector('[data-bp-shop-tip]');
          if (提示) 提示.outerHTML = 行提示HTML(it, 保底买价(设, 段包id(t), it.名), 系数值(店2));
        }
      } catch (e) {}
      return true;
    }
    return false;
  }

  /** click 事件：加 / 删店、加 / 删指定商品 */
  function 点(设, t) {
    if (!t || !t.closest) return false;
    var 配 = 取(设);
    var 加店 = t.closest('[data-bp-shop-add]');
    if (加店) { 配.店们.push(默认店()); 存(设, 配); return true }
    var 删店 = t.closest('[data-bp-shop-del]');
    if (删店) {
      var i = 整(删店.getAttribute('data-i'), -1);
      if (i >= 0 && i < 配.店们.length) 配.店们.splice(i, 1);
      存(设, 配); return true;
    }
    var 加品 = t.closest('[data-bp-shop-item-add]');
    if (加品) {
      var i2 = 整(加品.getAttribute('data-i'), -1), 店 = 配.店们[i2];
      if (店) 店.商品.push(规范商品({ 库存: 1 }));
      存(设, 配); return true;
    }
    var 删品 = t.closest('[data-bp-shop-item-del]');
    if (删品) {
      var i3 = 整(删品.getAttribute('data-i'), -1), j3 = 整(删品.getAttribute('data-j'), -1);
      var 店3 = 配.店们[i3];
      if (店3 && j3 >= 0 && j3 < 店3.商品.length) 店3.商品.splice(j3, 1);
      存(设, 配); return true;
    }
    return false;
  }

  function 自检() {
    var 错 = [];
    var 配 = 规范(true);
    if (!是数组(配.店们)) 错.push('true 应规范成 {店们:[]}');
    var 圆 = 规范([{ 头: 'A', 商品: [{ 名: '青锋剑', 买价: 7, 卖价: 3, 库存: 2 }] }]);
    if (圆.店们.length !== 1 || 圆.店们[0].商品[0].买价 !== 7) 错.push('数组应规范成店表');
    var 对 = 规范({ 店们: [{ 头: 'B', 品阶: ['凡品'] }] });
    if (选中档(对.店们[0]) !== '仅凡品') 错.push('品阶档认错');
    return 错;
  }

  var API = {
    规范: 规范, 取: 取, 存: 存, 段: 段, 改控件: 改控件, 点: 点,
    价档: 价档.map(function (x) { return { 键: x.键, 名: x.名, 品阶: x.品阶.slice() } }),
    默认店: 默认店, 物品名们: 物品名们, 选中档: 选中档, 自检: 自检
  };
  try { if (根) 根.商店配置 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API } catch (e) {}
})();
