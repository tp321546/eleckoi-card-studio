/* ============================================================
   制作配置界面.js · 四工艺配方的作者可见控件（独立模块）
   ------------------------------------------------------------
   分工：
     · `制作.js`       只算数（解析 / 判料 / 扣料 / 掷骰 / 返还）
     · `制作配置.js`   统一读写 `卡.战斗模组.配方们`（作者 / 玩家同一套）
     · 本文件          只画「配方」这一段，并把控件写回上面那一份

   为什么单独一个文件：
     作者页 `战斗模组页.js` 只留一个挂载点（五、物品与效果里追加 `作者段`），
     不重写绑定段、不碰商店 / 功法 / 导出关系阶段。

   控件口径（用户 2026-11-20）：
     · 产物只从 `物品绑定.列表()` 里选（受控下拉），不自由造无落点的名字
     · 材料只从四产线 × 六品阶 + 灵石四档里选（受控下拉）
     · 可增删配方、可增删材料、可调份数（成本）
     · 所需境界为可选准入条件；词条数及基础成功率由品阶下限推导
   ============================================================ */
(function () {
  'use strict';
  var 根 = typeof window !== 'undefined' ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d == null ? 0 : d) }
  function esc(x) {
    return String(x == null ? '' : x)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function 深(o) { try { return JSON.parse(JSON.stringify(o)) } catch (e) { return o } }

  function 配() { return 根.制作配置 || null }
  function 制() { return 根.制作 || null }
  function 绑() { return 根.物品绑定 || null }
  function 卡() { return 根.CARDINFO || null }
  function 模组() { var c = 卡(); return (c && c.战斗模组 && typeof c.战斗模组 === 'object') ? c.战斗模组 : null }

  /** 当前玩法。四工艺只给修仙 / 通用；宝可梦的物品与学习书是另一套，不画这一段。 */
  function 适用玩法() {
    var m = 模组();
    if (!m) return '';
    var 模式 = '';
    try {
      var 判 = 根.战斗模组判据;
      var 世模 = (判 && typeof 判.世界战斗模式 === 'function') ? 判.世界战斗模式(m) : null;
      模式 = 文(世模 != null && 文(世模) ? 世模 : m.模式);
    } catch (e) { 模式 = 文(m.模式) }
    return /^(宝可梦|pokemon)$/i.test(模式) ? 'pokemon' : 模式;
  }

  /** 当前包的物品目录（产物只能从这里选）。 */
  function 目录() {
    var W = 绑(), m = 模组();
    if (!W || !m || typeof W.列表 !== 'function') return [];
    try { return W.列表(m.物品绑定, 文(m.模式) || 'cultivation') || [] } catch (e) { return [] }
  }

  function 产物条们() {
    var P = 配();
    if (!P) return [];
    return P.受控产物条们(目录());
  }

  function 材料条们() {
    var P = 配();
    return P ? P.受控材料们() : [];
  }

  function 正文们() {
    var P = 配();
    if (!P || !卡()) return [];
    return P.读(卡()).配方们.map(function (x) { return x.正文 });
  }

  function 读条们() {
    var P = 配();
    if (!P || !卡()) return { 配方们: [], 坏: ['没有连上卡'] };
    return P.读(卡());
  }

  function 材写(r) {
    if (!r) return '';
    /* 从控件读回来的那份保留原 `写`（`灵石.下`）；解析出来的配方没有 `写`，再按品阶倒。 */
    if (文(r.写)) return 文(r.写);
    if (r.是灵石) return '灵石.' + 文(r.品).charAt(0);
    return 文(r.名 || (r.品 + r.类));
  }

  function 生成正文(配菜) {
    var x = 配菜 || {};
    var 行 = ['【清单】' + 文(x.产物)];
    var 段 = ['类=' + 文(x.类), '品阶下限=' + 文(x.品阶下限 || '凡品'), '词条数=按品阶'];
    if (文(x.所需境界)) 段.push('所需境界=' + 文(x.所需境界));
    if (x.属性们 && x.属性们.length) 段.push('属性=' + x.属性们.join('/'));
    行.push(段.join(' | '));
    var 材 = (x.材 || []).map(function (r) { return 材写(r) + ':' + Math.max(1, Math.round(数(r.数, 1))) });
    行.push('材=' + 材.join(' | '));
    if (x.特殊) 行.push('特殊=可注入');
    return 行.join('\n');
  }

  function 落盘() {
    try {
      if (根.STORE && typeof 根.STORE.saveCard === 'function') { 根.STORE.saveCard(); return }
      if (根.STORE && typeof 根.STORE.saveParams === 'function') 根.STORE.saveParams();
    } catch (e) {}
  }

  function 存(列) {
    var P = 配(), c = 卡();
    if (!P || !c) return false;
    P.写(c, 列);
    落盘();
    重画自己();
    return true;
  }

  function 换条(i, 新正文) {
    var 列 = 正文们();
    if (i < 0 || i >= 列.length) return;
    列[i] = 新正文;
    存(列);
  }

  function 删条(i) {
    var 列 = 正文们();
    if (i < 0 || i >= 列.length) return;
    列.splice(i, 1);
    存(列);
  }

  function 加条() {
    var 列 = 正文们();
    var 产 = 产物条们()[0];
    列.push(生成正文({
      产物: 产 ? 产.词条 : '新物件',
      类: 产 && /符/.test(产.类) ? '画符'
        : 产 && /阵/.test(产.类) ? '阵法'
        : 产 && /丹/.test(产.类) || 产 && /药/.test(产.类) ? '炼丹'
        : '炼器',
      品阶下限: '凡品',
      材: [{ 名: '下品药材', 类: '药材', 品: '下品', 数: 1 }]
    }));
    存(列);
  }

  /** 从一张配方的 DOM 卡上读回所有字段（只改这一条）。 */
  function 收卡(i) {
    var 根节 = document.querySelector('[data-zb-root]');
    var 盒 = 根节 && 根节.querySelector('[data-zb-card="' + i + '"]');
    if (!盒) return null;
    var 原列 = 读条们().配方们;
    var 原 = (原列[i] && 原列[i].配方) || {};
    var 类 = (盒.querySelector('[data-zb-field="类"]') || {}).value || 原.类 || '炼器';
    var 产物 = (盒.querySelector('[data-zb-field="产物"]') || {}).value || 原.产物 || '新物件';
    var 品阶 = (盒.querySelector('[data-zb-field="品阶下限"]') || {}).value || 原.品阶下限 || '凡品';
    var 所需境界 = 盒.querySelector('[data-zb-field="所需境界"]')?.value ?? 原.所需境界;
    var 材 = [];
    盒.querySelectorAll('[data-zb-mat]').forEach(function (s) {
      var j = 数(s.getAttribute('data-j'), -1);
      if (j < 0) return;
      var n = 盒.querySelector('[data-zb-num="' + j + '"]');
      材.push({ 写: 文(s.value), 名: 文(s.value), 数: Math.max(1, Math.round(数(n && n.value, 1))) });
    });
    /* 材料下拉的 value 是「写」形态（灵石.下 / 下品药材）；解析回来靠 制作.拆字段。 */
    var 样 = 制() ? 制().解析(生成正文({
      产物: 产物, 类: 类, 品阶下限: 品阶,
      属性们: 原.属性们, 特殊: 原.特殊,
      材: 材.map(function (r) {
        var 是灵 = /^灵石[.·]/.test(r.写);
        return { 名: r.写, 写: r.写, 数: r.数, 是灵石: 是灵, 类: 是灵 ? '灵石' : '', 品: 是灵 ? '' : '' };
      })
    })) : null;
    /* `制作.解析` 会把材料名再认一遍；认不出的就会丢——这里不静默，原样保留写形态。 */
    var 新材 = 样 && 样.材 && 样.材.length === 材.length ? 样.材 : 材.map(function (r) {
      var 是灵 = /^灵石[.·]/.test(r.写);
      return { 名: r.写, 写: r.写, 数: r.数, 是灵石: 是灵, 类: 是灵 ? '灵石' : '', 品: 是灵 ? '' : '' };
    });
    return 生成正文({
      产物: 产物, 类: 类, 品阶下限: 品阶, 所需境界: 所需境界,
      属性们: 原.属性们, 特殊: 原.特殊, 材: 新材
    });
  }

  function 选项(列, 值, 空话) {
    var 有 = false;
    var h = (列 || []).map(function (x) {
      var v = 文(typeof x === 'string' ? x : (x && x.值));
      var t = 文(typeof x === 'string' ? x : (x && x.名));
      if (v === 值) 有 = true;
      return '<option value="' + esc(v) + '"' + (v === 值 ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('');
    if (!有 && 值) h = '<option value="' + esc(值) + '" selected>' + esc(值) + '（未在目录里）</option>' + h;
    if (!h) h = '<option value="">' + esc(空话 || '（没有可选项）') + '</option>';
    return h;
  }

  function 卡段(项, i) {
    var 配菜 = 项.配方 || {};
    var P = 制();
    var 率 = P ? P.率算(配菜, 0) : 0;
    var 目录有 = false;
    try { 目录有 = !!(P && P.校验产物(配菜, 目录()).好) } catch (e) { 目录有 = false }
    var 产物列 = 产物条们().map(function (x) { return { 值: x.词条, 名: x.词条 + (x.类 ? '（' + x.类 + '）' : '') } });
    var 材列 = 材料条们().map(function (x) { return { 值: x.写, 名: x.名 + (x.是灵石 ? '（钱）' : '') } });
    var h = [];
    h.push('<div class="bp-row" data-zb-card="' + i + '" style="display:block;border:1px solid var(--line-soft,#e5e5e5);border-radius:12px;padding:8px 10px;margin:6px 0;background:#fffdf8">');
    h.push('<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px">');
    h.push('<b>' + esc(配菜.产物 || '（未命名）') + '</b>');
    h.push('<span class="bp-tag">' + esc(配菜.类 || '—') + '</span>');
    h.push('<span class="bp-tag">' + esc(配菜.品阶下限 || '凡品') + '</span>');
    h.push('<span class="bp-tag">成功率 ' + esc(率) + '%</span>');
    h.push(目录有
      ? '<span class="bp-tag bp-tag-on" title="产物已经在物品目录里，做出来有落点">产物已绑定</span>'
      : '<span class="bp-tag" style="color:#c0392b" title="产物不在物品目录里，做出来没有落点">产物未绑定</span>');
    h.push('<button class="bp-btn bp-btn-s" data-zb-del="1" data-i="' + i + '" title="删掉这条配方（物品词条不受影响）" style="margin-left:auto">删配方</button>');
    h.push('</div>');
    h.push('<div class="bp-actions" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">');
    h.push('<label class="bp-hint" style="margin:0">类 <select class="bp-sel" data-zb-field="类" data-i="' + i + '">' +
      选项(制() ? 制().产线们() : [], 配菜.类, '（挑一类）') + '</select></label>');
    h.push('<label class="bp-hint" style="margin:0">产物 <select class="bp-sel" data-zb-field="产物" data-i="' + i + '" title="只能挑物品目录里已有的词条；去「物品与效果」先建/绑">' +
      选项(产物列, 配菜.产物, '（先去物品与效果里建词条）') + '</select></label>');
    h.push('<label class="bp-hint" style="margin:0">品阶下限 <select class="bp-sel" data-zb-field="品阶下限" data-i="' + i + '">' +
      选项(制() ? 制().品阶们 : [], 配菜.品阶下限 || '凡品', '凡品') + '</select></label>');
    var 境界们 = 配()?.境界名们(卡()) || [];
    if (境界们.length || 配菜.所需境界) {
      h.push('<label class="bp-hint" style="margin:0">所需境界 <select class="bp-sel" data-zb-field="所需境界" data-i="' + i + '">' +
        '<option value="">不限境界</option>' + 选项(境界们, 配菜.所需境界 || '') + '</select></label>');
    }
    h.push('<span class="bp-hint" style="margin:0" title="词条数与成功率由品阶表倒出，作者只调品阶">词条 ' + esc(配菜.词条数 || 0) + ' · 只读</span>');
    h.push('</div>');
    /* 材料（成本） */
    h.push('<div class="bp-hint" style="margin:2px 0 4px">材料（做完扣这些，失败返还 30% 保底 1）</div>');
    h.push('<div class="bp-actions" style="flex-wrap:wrap;gap:4px">');
    var 材们 = 配菜.材 || [];
    if (!材们.length) h.push('<span class="bp-hint" style="margin:0">还没有材料 —— 点下面「＋ 加材料」。</span>');
    材们.forEach(function (r, j) {
      h.push('<span style="display:inline-flex;gap:3px;align-items:center;border:1px solid var(--line-soft,#e5e5e5);border-radius:9px;padding:2px 4px">');
      h.push('<select class="bp-sel" data-zb-mat="1" data-i="' + i + '" data-j="' + j + '" title="材料只能从四产线 + 灵石里选">' +
        选项(材列, 材写(r), '（挑材料）') + '</select>');
      h.push('<input class="bp-num" type="number" min="1" step="1" value="' + esc(Math.max(1, Math.round(数(r.数, 1)))) +
        '" data-zb-num="1" data-i="' + i + '" data-j="' + j + '" style="width:56px" title="份数（成本）">');
      h.push('<button class="bp-btn bp-btn-s" data-zb-mat-del="1" data-i="' + i + '" data-j="' + j + '" title="删掉这份材料">×</button>');
      h.push('</span>');
    });
    h.push('<button class="bp-btn" data-zb-mat-add="1" data-i="' + i + '" title="加一份材料">＋ 加材料</button>');
    h.push('</div>');
    /* 一行话（作者核对用） */
    var P行 = 制() ? 制().一行(配菜) : '';
    if (P行) h.push('<div class="bp-hint" style="margin:6px 0 0">' + esc(P行) + '</div>');
    h.push('</div>');
    return h.join('');
  }

  /** 作者段：整块「配方」。返回空串 = 没加载制作配置 / 当前是宝可梦（不适用）。 */
  function 作者段() {
    if (适用玩法() === 'pokemon') return '';
    var P = 配();
    if (!P) return '<p class="bp-hint">没加载 `制作配置`，配方这一段出不来。</p>';
    var r = 读条们();
    var h = [];
    h.push('<details class="bp-sec bp-sec-in" data-zb-root="1"><summary class="bp-sec-h"' +
      ' title="四工艺配方：作者在这里定「做什么、要什么料、用多少」。玩家侧同一份数据读，不另存一份。">' +
      '配方（四工艺 · 炼器 / 炼丹 / 画符 / 阵法）' +
      '<span class="bp-tag">适用：修仙 / 通用</span>' +
      '<span class="bp-tag">' + r.配方们.length + ' 条</span>' +
      (r.坏 && r.坏.length ? '<span class="bp-tag" style="color:#c0392b">坏 ' + r.坏.length + '</span>' : '') +
      '</summary><div class="bp-sec-b">');
    h.push('<p class="bp-hint">产物先在上面「物品与效果」里建好并绑定，这里才能选；' +
      '没绑的产物做出来没有落点，会当场拒。材料只能从四产线 × 六品阶 + 灵石四档里选。</p>');
    if (!卡()) {
      h.push('<p class="bp-hint">没有连上卡（命令行模式），配方只能读不能存。</p>');
    }
    if (!产物条们().length) {
      h.push('<p class="bp-hint" style="color:#c0392b">物品目录还是空的 —— 先去「① 物品词条」建一件' +
        '（丹药 / 符 / 装备 / 阵法），回来这里才有产物可挑。</p>');
    }
    if (r.坏 && r.坏.length) {
      h.push('<div class="bp-issues">' + r.坏.map(function (x) {
        return '<div class="bp-issue bp-bad">解析不出配方：<code>' + esc(x) + '</code></div>';
      }).join('') + '</div>');
    }
    if (!r.配方们.length) {
      h.push('<p class="bp-hint">还没有配方 —— 点下面「＋ 加一条配方」。</p>');
    } else {
      r.配方们.forEach(function (项, i) { h.push(卡段(项, i)) });
    }
    h.push('<div class="bp-actions"><button class="bp-btn bp-btn-p" data-zb-add="1"' +
      ' title="加一条空配方，再用上面的受控下拉选产物和材料。">＋ 加一条配方</button>' +
      '<span class="bp-hint" style="margin:0">改完立即写回卡（`战斗模组.配方们`），并保存工程。</span></div>');
    h.push('</div></details>');
    return h.join('');
  }

  function 重画自己() {
    try {
      var 节 = document.querySelector('[data-zb-root]');
      if (节) 节.outerHTML = 作者段();
    } catch (e) {}
  }

  /** 给「作者页」一个显式的重画入口（目前只重画自己这一块）。 */
  function 重画() { 重画自己() }

  /* ---------------- 事件：只认自己的属性，挂在 document 上一次 ---------------- */
  var 已挂 = false;
  function 挂事件() {
    if (已挂 || typeof document === 'undefined') return;
    已挂 = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest || !t.closest('[data-zb-root]')) return;
      var 加 = t.closest('[data-zb-add]');
      if (加) { ev.preventDefault(); 加条(); return }
      var 删 = t.closest('[data-zb-del]');
      if (删) { ev.preventDefault(); 删条(数(删.getAttribute('data-i'), -1)); return }
      var 材加 = t.closest('[data-zb-mat-add]');
      if (材加) {
        ev.preventDefault();
        var i = 数(材加.getAttribute('data-i'), -1);
        var 正文 = 收卡(i);
        if (正文 == null) return;
        var 列 = 正文们(); 列[i] = 正文 + '\n' + '材=下品药材:1';
        /* 追加材料要真的多一条，不能靠再写一行 `材=`（解析只认最后一个键），
           所以直接在原正文的 `材=` 行后面补一段。 */
        var 样 = 读条们().配方们[i] && 读条们().配方们[i].配方;
        if (样) 列[i] = 生成正文({ 产物: 样.产物, 类: 样.类, 品阶下限: 样.品阶下限,
          属性们: 样.属性们, 特殊: 样.特殊, 所需境界: 样.所需境界,
          材: (样.材 || []).concat([{ 名: '下品药材', 写: '下品药材', 类: '药材', 品: '下品', 数: 1, 是灵石: false }]) });
        存(列);
        return;
      }
      var 材删 = t.closest('[data-zb-mat-del]');
      if (材删) {
        ev.preventDefault();
        var ii = 数(材删.getAttribute('data-i'), -1), jj = 数(材删.getAttribute('data-j'), -1);
        var 样2 = 读条们().配方们[ii] && 读条们().配方们[ii].配方;
        if (!样2) return;
        var 新材 = (样2.材 || []).filter(function (x, k) { return k !== jj });
        if (!新材.length) return;
        var 列2 = 正文们();
        列2[ii] = 生成正文({ 产物: 样2.产物, 类: 样2.类, 品阶下限: 样2.品阶下限,
          属性们: 样2.属性们, 特殊: 样2.特殊, 所需境界: 样2.所需境界, 材: 新材 });
        存(列2);
        return;
      }
    }, false);
    document.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.closest || !t.closest('[data-zb-root]')) return;
      if (!t.matches('[data-zb-field],[data-zb-mat],[data-zb-num]')) return;
      var 卡盒 = t.closest('[data-zb-card]');
      if (!卡盒) return;
      var i = 数(卡盒.getAttribute('data-zb-card'), -1);
      var 正文 = 收卡(i);
      if (正文 != null) 换条(i, 正文);
    }, false);
  }

  /* 模块一加载就挂一次；数据操作由页面渲染时调 `作者段()`。 */
  try { 挂事件(); } catch (e) {}

  var API = {
    作者段: 作者段, 重画: 重画,
    目录: 目录, 产物条们: 产物条们, 材料条们: 材料条们,
    生成正文: 生成正文
  };
  try { if (根) 根.制作配置界面 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API } catch (e) {}
})();
