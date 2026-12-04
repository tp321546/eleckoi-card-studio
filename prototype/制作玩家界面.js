/* ============================================================
   制作玩家界面.js · 玩家侧「制作 / 工坊」面板（独立模块）
   ------------------------------------------------------------
   数据与算法全在 `制作.js` / `制作配置.js`；本文件只做三件事：
     ① 用 `制作配置.玩家清单` 画「可做 / 缺什么 / 成功率」
     ② 玩家点「制作」→ 二次确认 → 调 `制作配置.玩家制作`
     ③ 成功只落一次：材料 / 灵石 / 背包 / 战利 四个键一次写

   为什么不写进 `战斗页.js`：
     战斗页是 `.toString()` 拼进页面的巨型模板；这里单独进运行时包，
     页面只留一个「打开」和一个按钮，改制作不碰战斗主循环。

   堆叠：
     丹药 / 符 / 材料走 `背包` 同名加数；装备 / 阵法仍走战利唯一件。
     判定在 `制作配置.玩家制作` 的 `选项.背包` 分支，这里不写第二份。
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
  function 材() { return 根.材料 || null }
  function 灵() { return 根.灵石 || null }
  function 职() { return 根.职业 || null }
  function 绑() { return 根.物品绑定 || null }

  function 模组(ctx) {
    var c = (ctx && ctx.卡) || (根.CARDINFO) || {};
    return (c && c.战斗模组 && typeof c.战斗模组 === 'object') ? c.战斗模组 : {};
  }

  function 包id(ctx) { return 文((ctx && ctx.包id) || 模组(ctx).模式 || 'cultivation') }

  /** 玩家物品目录：产物只能来自这里（和作者下拉同一份）。 */
  function 目录(ctx) {
    var W = 绑(), m = 模组(ctx);
    if (!W || typeof W.列表 !== 'function') return [];
    try { return W.列表(m.物品绑定, 包id(ctx)) || [] } catch (e) { return [] }
  }

  function 账(ctx) { return (ctx && ctx.页 && ctx.页.账) || {} }

  function 材料库(ctx) {
    var M = 材(), v = 账(ctx)['材料_库存'];
    return M && typeof M.库 === 'function' ? M.库(v) : v;
  }

  function 灵石账(ctx) {
    var L = 灵(), v = 账(ctx)['灵石_账'];
    return L && typeof L.账 === 'function' ? L.账(v) : v;
  }

  /** 副职：四工艺正式键从 `职业.制作值` 取；没有人物档就给空对象。 */
  function 副职(ctx) {
    var Z = 职(), 页 = ctx && ctx.页, 档 = 页?.态?.我?.档 || null;
    if (!档 && Array.isArray(页?.队伍)) {
      var u = 页.队伍[0];
      档 = (u && (u.档 || u)) || null;
    }
    if (Array.isArray(页?.功法们)) 档 = Object.assign({}, 档, { 功法们: 页.功法们 });
    if (!Z || typeof Z.制作值 !== 'function' || !档) return {};
    var 包 = ctx?.取规则包?.(), 出 = {};
    Z.制作键们().forEach(function (k) {
      try { 出[k] = Z.制作值(档, k, 包) } catch (e) { 出[k] = 0 }
    });
    return 出;
  }

  function 背包(ctx) {
    var m = 模组(ctx);
    if (ctx && ctx.页 && ctx.页.态 && Array.isArray(ctx.页.态.背包)) return ctx.页.态.背包;
    var s = 账(ctx)['战斗_背包'];
    if (Array.isArray(s)) return s;
    if (typeof s === 'string' && s.trim()) {
      try { var x = JSON.parse(s); if (Array.isArray(x)) return x } catch (e) {}
    }
    return Array.isArray(m.背包) ? m.背包 : [];
  }

  function 有配方(ctx) {
    var P = 配();
    if (!P || typeof P.读 !== 'function') return false;
    try { return P.读((ctx && ctx.卡) || 根.CARDINFO).配方们.length > 0 } catch (e) { return false }
  }

  function 清单(ctx) {
    var P = 配();
    if (!P) return { 配方们: [], 坏: ['制作配置没装'] };
    return P.玩家清单((ctx && ctx.卡) || 根.CARDINFO, 材料库(ctx), 灵石账(ctx), 副职(ctx), 目录(ctx), 账(ctx)['进阶_段']);
  }

  function 材料摘要(ctx) {
    var M = 材();
    try { return M && typeof M.摘要 === 'function' ? M.摘要(材料库(ctx)) : '' } catch (e) { return '' }
  }

  function 灵石摘要(ctx) {
    var L = 灵(), a = 灵石账(ctx);
    if (!L || !a) return '';
    return (L.品们 || []).map(function (p) {
      var n = 数(a[p.键], 0);
      return n > 0 ? (p.名 + '×' + n) : '';
    }).filter(Boolean).join(' · ');
  }

  function 面板(ctx) {
    var r = 清单(ctx);
    var h = [];
    h.push('<p class="bt-hint" style="margin:0 0 6px">材料：' + esc(材料摘要(ctx) || '（空）') +
      '<br>灵石：' + esc(灵石摘要(ctx) || '（空）') + '</p>');
    if (!r.配方们.length) {
      h.push('<p>作者还没有配四工艺配方。</p>');
    } else {
      h.push('<div class="bt-craft-list">');
      r.配方们.forEach(function (x, i) {
        var 可 = !!x.可做;
        var 教学 = (!ctx.页?.态 || ctx.页.态.结束) && ctx.教学制作?.(账(ctx), x.配方);
        var 缺 = x.缺话 || (x.产物有落点 ? '' : x.产物因) || '';
        var 材话 = (x.配方 && x.配方.材 || []).map(function (m) { return m.名 + '×' + m.数 }).join(' ｜ ');
        h.push('<div class="bt-craft-card' + (可 ? ' bt-craft-ready' : '') + '" data-bt-filter-item="1" data-cat="' + esc(x.类 || '其他') + '" data-ready="' + (可 ? '1' : '0') + '">' +
          '<div class="bt-craft-head">' +
          '<b>' + esc(x.产物) + '</b>' +
          '<span class="bt-craft-tag">' + esc(x.类) + '</span>' +
          (x.配方.所需境界 ? '<span class="bt-craft-meta">需 ' + esc(x.配方.所需境界) + '</span>' : '') +
          '<span class="bt-craft-meta">' + (教学 ? '工位老师带做 · 首件必成' : '成功率 ' + esc(x.率) + '%') + '</span>' +
          '<button class="bt-btn' + (可 ? ' bt-btn-p' : '') + '" data-zbp-do="' + i + '"' + (可 ? '' : ' disabled') +
          ' title="' + esc(缺 || ('制作「' + x.产物 + '」')) + '">制作</button>' +
          '</div>' +
          '<div class="bt-craft-mat">材料：' + esc(材话 || '（无）') + '</div>' +
          (缺 ? '<div class="bt-craft-lack">' + esc(缺) + '</div>' : '') +
          '</div>');
      });
      h.push('</div>');
    }
    if (r.坏 && r.坏.length) {
      h.push('<p style="color:#c0392b;font-size:12px">有 ' + r.坏.length + ' 条配方解析不出，请作者回工作台改。</p>');
    }
    return h.join('');
  }

  var 最近ctx = null;
  var 进行中 = false;

  function 打开(ctx) {
    最近ctx = ctx || 最近ctx;
    if (!最近ctx) return;
    var 框 = 最近ctx.信息框;
    if (typeof 框 !== 'function') return;
    框('制作 / 工坊', 面板(最近ctx), true);
  }

  /** 二次确认：点「制作」不立刻扣料，先让玩家看见要花什么、成率多少。 */
  function 预备(ctx, i) {
    var r = 清单(ctx), x = r.配方们[i];
    if (!x) return;
    if (!x.可做) { try { ctx.信息框('材料不够', '<p>' + esc(x.缺话 || x.产物因 || '这条暂时做不了') + '</p>', true) } catch (e) {} return }
    var 教学 = (!ctx.页?.态 || ctx.页.态.结束) && ctx.教学制作?.(账(ctx), x.配方);
    var 材话 = (x.配方 && x.配方.材 || []).map(function (m) { return m.名 + '×' + m.数 }).join('、');
    var html = '<p>确认制作「<b>' + esc(x.产物) + '</b>」？</p>' +
      '<p style="font-size:13px">消耗：' + esc(材话) + '<br>' + (教学 ? '工位老师带做本次试制，首件必成' : '成功率：' + esc(x.率) + '%（失败材料全损，返还 30% 保底 1）') + '</p>' +
      '<button class="bt-btn bt-btn-p" data-zbp-confirm="' + i + '">确认制作</button>';
    try { ctx.信息框('确认制作', html, true) } catch (e) {}
  }

  /** 执行一次。成功后四个键一次写；页面状态只在写成功后更新。 */
  async function 做(ctx, i) {
    if (进行中) return { 好: false, 话: '上一次制作还在提交' };
    if (ctx?.可提交 && !ctx.可提交()) return { 好: false, 话: '请先完成当前操作' };
    var r = 清单(ctx), x = r.配方们[i];
    if (!x) return { 好: false, 话: '这条配方不见了' };
    if (!x.可做) return { 好: false, 话: x.缺话 || x.产物因 || '做不了' };
    if (typeof ctx.写变量 !== 'function') return { 好: false, 话: '这一页不能写变量' };
    var 页 = ctx.页, 原态 = 页?.态, 原值 = Object.assign({}, 页?.账), 锁 = {};
    进行中 = true;
    if (页) 页.制作忙 = 锁;
    try {
      var 会话 = ctx.取会话 ? await ctx.取会话() : '';
      if ((ctx.会话 && ctx.会话 !== 会话) || (页 && 页.态 !== 原态)) throw Error('当前会话或战斗已变化');
      if (x.配方.所需境界 && !会话) throw Error('当前会话无法核对境界');
      if (ctx.工艺核对) {
        var 现账 = await ctx.工艺核对();
        原值.进阶_事件 = 现账.进阶_事件;
        原值.进阶_段 = 现账.进阶_段;
      }
      var 教学 = (!原态 || 原态.结束) && ctx.教学制作?.(原值, x.配方);
      var 结 = 配().玩家制作(
        (ctx.卡) || 根.CARDINFO, x.配方,
        材料库(ctx), 灵石账(ctx), 副职(ctx),
        目录(ctx), ctx.页 && ctx.页.战利, (ctx.页 && ctx.页.态 && ctx.页.态.我 && ctx.页.态.我.档) || null,
        包id(ctx), 教学 ? function () { return 0 } : ctx.随机,
        { 背包: 背包(ctx), 进阶段: 原值['进阶_段'] }
      );
      if (!结 || !结.好) {
        var 话 = (结 && 结.话) || '制作失败';
        try { ctx.提示 ? ctx.提示(话) : (ctx.信息框 && ctx.信息框('制作失败', '<p>' + esc(话) + '</p>', true)) } catch (e) {}
        return 结 || { 好: false, 话: 话 };
      }
      /* 失败（掷骰没过）也要落材料账：`执行` 已把返还加回 `结.库存`。 */
      var 补 = {};
      var 加账 = function (k, v) {
        if (页 && !Object.prototype.hasOwnProperty.call(原值, k)) throw Error('存档尚未加载：' + k);
        补[k] = v;
      };
      if (结.库存 != null && 材()) 加账('材料_库存', 材().写(结.库存));
      if (结.灵石账 != null && 灵()) 加账('灵石_账', 灵().写(结.灵石账));
      if (Array.isArray(结.背包)) {
        加账('战斗_背包', JSON.stringify(结.背包));
        if (原态 && ctx.战斗背包存档) 加账('战斗_态', ctx.战斗背包存档(原态, 结.背包));
      }
      if (结.存档) 加账('战利_档', JSON.stringify(结.存档));
      if (教学 && 结.成 && 结.存档) 加账('修仙_奖励操作账', 教学.修仙_奖励操作账);
      if (!Object.keys(补).length) throw Error('制作结果没有可保存的变量');
      if (页 && 页.态 !== 原态) throw Error('当前战斗已变化');
      var 核对键 = 教学 ? ['当前节点','剧情_所在','剧情_选项提交凭据'] : undefined;
      if (x.配方.所需境界 || ctx.工艺核对) 核对键 = (核对键 || []).concat('进阶_段');
      if (ctx.工艺核对) 核对键.push('进阶_事件');
      await ctx.写变量(补, 会话 ? { 会话: 会话, 原值: 原值, 核对键: 核对键 } : undefined);
      if (Array.isArray(结.背包)) {
        var m = 模组(ctx); m.背包 = 深(结.背包);
        if (页?.态 && 页.态 === 原态) 页.态.背包 = 结.背包;
      }
      if (结.存档 && 页) 页.战利 = 结.存档;
      /* 写成功后同步页.账快照，重画背包 / 状态。 */
      try {
        if (ctx.页) {
          ctx.页.账 = ctx.页.账 || {};
          Object.keys(补).forEach(function (k) { ctx.页.账[k] = 补[k] });
        }
      } catch (e) {}
      if (页 && 页.制作忙 === 锁) delete 页.制作忙;
      try { if (typeof ctx.刷新 === 'function') ctx.刷新() } catch (e) {}
      var 成 = !!结.成;
      var 话 = 结.话 || (成 ? ('做成了「' + x.产物 + '」') : ('炸炉了「' + x.产物 + '」'));
      try { ctx.信息框('制作结果', '<p>' + esc(话) + '</p>', true) } catch (e) {}
      return 结;
    } catch (e) {
      var err = '无法确认制作保存：' + ((e && e.message) || e);
      try { ctx.提示 ? ctx.提示(err) : (ctx.信息框 && ctx.信息框('制作保存失败', '<p>' + esc(err) + '</p>', true)) } catch (_) {}
      return { 好: false, 话: err };
    } finally {
      if (页 && 页.制作忙 === 锁) delete 页.制作忙;
      进行中 = false;
    }
  }

  /* 事件：只认本模块的属性；按钮由 `信息框` 重画后仍可点。 */
  var 已挂 = false;
  function 挂() {
    if (已挂 || typeof document === 'undefined') return;
    已挂 = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var 确认 = t.closest('[data-zbp-confirm]');
      if (确认) {
        ev.preventDefault();
        var i = 数(确认.getAttribute('data-zbp-confirm'), -1);
        if (最近ctx) 做(最近ctx, i);
        return;
      }
      var 做钮 = t.closest('[data-zbp-do]');
      if (做钮) {
        ev.preventDefault();
        if (做钮.disabled) return;
        var j = 数(做钮.getAttribute('data-zbp-do'), -1);
        if (最近ctx) 预备(最近ctx, j);
        return;
      }
    }, false);
  }
  try { 挂(); } catch (e) {}

  var API = {
    有配方: 有配方, 清单: 清单, 面板: 面板,
    打开: 打开, 预备: 预备, 做: 做,
    目录: 目录, 副职: 副职, 背包: 背包,
    材料库: 材料库, 灵石账: 灵石账
  };
  try { if (根) 根.制作玩家界面 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API } catch (e) {}
})();
