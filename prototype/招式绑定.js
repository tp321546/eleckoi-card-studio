/* ============================================================
   招式绑定.js · 作者造招式的界面（2026-10-24）
   ============================================================================
   用户口径：

     「招式都是制卡者在之后制作卡片时自己添加的（把招式当成物品，自动设置好设定库的
       词条，变量，ejs，格式，等等，能绑定效果库里面的效果……）
       所以这个效果库做了没？绑定界面做了没？这两个是最关键的核心。
       特别是绑定时，要设定一些参数，比如绑定库里面绑定伤害效果，那么有很多种伤害效果，
       数值也可以额外设置。……这些数值类的绑定和效果库都要能在绑定时自动调整数值。
       也就是说，绑定库只涉及效果，有数值的可以在绑定时自行设定并且要验证是否有效。
       也就是说，主要是做好绑定界面。」

   ------------------------------------------------------------
   **这一层只做界面，不存盘**
   `段()` 出 HTML，`改()` / `动()` 返回**新的设置对象**，
   存盘由 `战斗模组页` 统一做（一处保存 = 不会有两份真源）。

   ------------------------------------------------------------
   **三级下拉就是用户要的那件事**
     大类（伤害 / 增幅 / 资源 / 状态 / 特殊）
       → 小类（基础伤害 / 段数 / 暴击 / 附加伤害 …）
         → 效果（基础伤害 / 连击 / 暴击率 +级 …）
           → 参数（威力 / 伤害标签 / 命中率 —— 每个都带范围和默认值）

   改大类会把小类和效果重置成第一项（不然会出现「伤害类 + 回灵的参数」这种错配）；
   改小类同理。**每一步都重新 `规范()`**，所以数值范围一定是合法的。
   ============================================================ */
(function () {
  'use strict';

  var 根 = (typeof window !== 'undefined') ? window
    : (typeof global !== 'undefined' ? global : this);

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 是对象(x) { return !!x && typeof x === 'object' && !是数组(x) }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)) } catch (e) { return x } }
  function 逃(x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function 库() { return 根.效果库 || null }
  function 表() { return 根.招式表 || null }

  function 空() { return { 版本: 1, 表: [] } }

  /* ============================================================
     **必填参数空着的效果**（2026-11-01 · 作者：「伤害类型必须 2 选一，
     让作者在进行招式绑定效果时，不选就无法继续」）
     ------------------------------------------------------------
     判据**只从 `效果库` 的 `参[].必填` 现读** —— 这里不写「伤害要选类型」
     这种第二份知识：库里把 `必填` 去掉，这道拦截自己就消失。
     现在库里只有「基础伤害 · 伤害类型」一条标了必填，所以
     绑状态 / 回灵 / 增幅的作者**一点都碰不到这道门**。
     ============================================================ */
  function 必填缺(r) {
    var L = 库();
    if (!L || !r) return [];
    var 缺 = [];
    (r.效果 || []).forEach(function (e) {
      var 定 = L.取(e.类型);
      if (!定) return;
      (定.参 || []).forEach(function (p) {
        if (p.必填 !== true || p.型 !== '选') return;
        if (!文(e[p.键])) 缺.push({ 效果: e, 参: p });
      });
    });
    return 缺;
  }

  /** 拦住的话（同一句给提示行和按钮 title 用，免得两处说法漂开） */
  function 拦话(缺) {
    var 名 = (缺 && 缺[0] && 缺[0].参 && (缺[0].参.名 || 缺[0].参.键)) || '必填项';
    return '这一招还没选' + 名 + ' —— 选完才能继续';
  }

  function 从设(设) {
    var T = 表();
    if (!T) return 空();
    return T.规范表(设 && 设.招式表);
  }

  /* ============================================================
     一、渲染
     ============================================================ */
  function 段(设, 环境) {
    var o = 环境 || {};
    var T = 表(), L = 库();
    var 账 = 从设(设);
    var h = [];

    h.push('<p class="bp-hint"><b>招式不是从包里挑的，是你在这里造的。</b>' +
      '一招包含名称、使用者、元素和绑定效果。' +
      (o.资源名 ? '在这里设置每次使用消耗的'+逃(o.资源名)+'。' : '') +
      '<b>威力属于「基础伤害」这条效果的参数</b>，不是招式的固定字段 —— ' +
      '想要 40 就填 40，想要 200 就填 200；一条伤害都不绑就是变化招（只挂状态 / 加 buff）。</p>');

    if (!T || !L) {
      h.push('<p class="bp-hint bp-bad">招式表 / 效果库没加载 —— 这一块用不了（刷新一下工作台）。</p>');
      return h.join('');
    }

    var 门 = T.注入行(账);
    h.push('<div class="zs-bar">' +
      '<button class="bp-btn bp-btn-p" data-zs-do="加招">+ 新建一招</button>' +
      '<button class="bp-btn" data-zs-do="词条">生成设定库词条</button>' +
      '<span class="bp-hint">' + 账.表.length + ' 招 · ' +
      (门 ? '会生成一行注入给 AI' : '还没有启用的招式（AI 不会知道这些招存在）') + '</span>' +
      '</div>');

    if (!账.表.length) {
      h.push('<p class="bp-hint">还没有招式。点「+ 新建一招」—— 先填名字和元素，再往下加效果。</p>');
    }

    账.表.forEach(function (r, i) { h.push(一招(r, i, o)) });

    if (账.表.length) {
      h.push('<div class="zs-foot"><b>生成出来的注入行（只有这一行，不进变量）：</b>' +
        '<pre class="bp-preview">' + 逃(门 || '（没有启用的招式）') + '</pre>' +
        '<span class="bp-hint">注入行只给 AI 认名字（不含数值）。招式<b>默认不建变量、不进 EJS</b>：' +
        '伤害 / 状态 / 回灵全在前端算，AI 只负责演出。只有这一招真要在卡上记数、' +
        '或真带限制条件时，「绑进卡」才会额外建那一样。词条正文也不写数值 —— 改平衡只改这一张表。</span></div>');
    }
    return h.join('');
  }

  function 一招(r, i, 环境) {
    var T = 表();
    var 检 = T.校验(r, 环境);
    var h = [];
    var 级 = 检.级别 === '红' ? ' zs-move-bad' : (检.级别 === '黄' ? ' zs-move-warn' : '');
    h.push('<div class="zs-move' + 级 + '" data-zs-move="' + i + '">');

    /* —— 头：名字 / 谁 / 元素 / 耗灵 / 删 —— */
    h.push('<div class="zs-head">' +
      '<input class="bp-txt zs-name bp-c-name" data-zs="名" data-i="' + i + '" value="' + 逃(r.名) + '" placeholder="招式名（掠影剑）">' +
      '<label class="zs-mini">谁 <select class="bp-sel bp-c-el" data-zs="谁" data-i="' + i + '">' +
      ['全体'].concat(环境.队员们 || []).map(function (k) {
        return '<option value="' + 逃(k) + '"' + (文(k) === 文(r.谁) ? ' selected' : '') + '>' + 逃(k) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="zs-mini">元素 <select class="bp-sel bp-c-el" data-zs="元素" data-i="' + i + '">' +
      '<option value=""' + (r.元素 ? '' : ' selected') + '>（无）</option>' +
      (环境.元素们 || []).map(function (k) {
        return '<option value="' + 逃(k) + '"' + (文(k) === 文(r.元素) ? ' selected' : '') + '>' + 逃(k) + '</option>';
      }).join('') + '</select></label>' +
      (环境.资源名 ? '<label class="zs-mini">消耗' + 逃(环境.资源名) + ' <input class="bp-num bp-c-pow" type="number" min="0" max="999" data-zs="耗灵" data-i="' + i + '" value="' + 数(r.耗灵, 0) + '"></label>' : '') +
      '<label class="bp-chk"><input type="checkbox" data-zs="群体" data-i="' + i + '"' + (r.群体 ? ' checked' : '') + '><span>群攻</span></label>' +
      '<label class="bp-chk"><input type="checkbox" data-zs="启用" data-i="' + i + '"' + (r.启用 === false ? '' : ' checked') + '><span>启用</span></label>' +
      '<button class="bp-btn bp-btn-s" data-zs-do="删招" data-i="' + i + '">删</button>' +
      '</div>');

    /* —— 说明 —— */
    h.push('<input class="bp-txt zs-desc" data-zs="说明" data-i="' + i + '" value="' + 逃(r.说明) + '" placeholder="一句话：这一招长什么样 / 怎么来的（会进词条和注入，不写数值）">');

    /* —— 常驻那句（Q182）：作者问「各个效果的演出都做好了吗」——
       写了却没人告诉他在哪，他就会以为「配了效果 AI 就自动演得好看」。
       所以这句要一直在效果下拉上面：**演起来那句只是给他看的**。 —— */
    h.push('<p class="bp-hint">这一条条「演起来」的描述是给<b>你看</b>的，AI 不会收到它。' +
      '想让 AI 照你的想法演，把演法写进<b>这一招的说明</b>（上面那格）里 —— 那段才会进注入。</p>');

    /* —— 效果们 —— */
    h.push('<div class="zs-effs">');
    (r.效果 || []).forEach(function (e, j) { h.push(一效(e, i, j, r, 环境)) });
    h.push('</div>');

    if (!(r.效果 || []).length) {
      h.push('<p class="bp-hint">这一招还没有效果 —— 打出去什么都不会发生。' +
        '先加一条「伤害 · 基础伤害」，再按需要挂状态 / 回灵 / 增幅。</p>');
    }
    /* —— 已绑定（只读）：绑进卡那一次建了哪几样。**幂等就靠它** ——
       读的是 `环境.已绑`（`战斗模组页` 从 `CARDINFO.战斗模组.招式绑定` 取来），
       这一层只显示，不写。 */
    h.push(已绑HTML(环境 && 环境.已绑 ? 环境.已绑[文(r.名)] : null));

    /* **必填没选 → 继续动作挡死**（2026-11-01 · 作者：「不选就无法继续」）。
       挡的是「加一条效果」和「绑进卡」这两个往前走 / 落地的动作：
       按钮 disabled + 旁边一句人话，**不是**存下去再红 —— 存下去就已经晚了。
       别的效果（状态 / 回灵 / 增幅）没有必填项，`必填缺` 是空的，一步都不受影响。 */
    var 缺 = 必填缺(r);
    var 挡 = 缺.length ? (' disabled title="' + 逃(拦话(缺)) + '"') : '';
    h.push('<div class="bp-actions"><button class="bp-btn"' + 挡 + ' data-zs-do="加效果" data-i="' + i + '">+ 加一条效果</button>' +
      '<button class="bp-btn bp-btn-p"' + 挡 + ' data-zs-do="落地" data-i="' + i + '">绑进卡</button>' +
      '<span class="bp-hint">' +
      (缺.length
        ? '<b class="zs-bad">' + 逃(拦话(缺)) + '</b>（「加一条效果」和「绑进卡」先按下不动）'
        : '下拉是三级：<b>大类 → 小类 → 效果</b>，参数跟着效果自动换。') +
      '<b>点「绑进卡」只会建设定库词条 / 需要的变量 / 条件 EJS</b>；正则得去正则页手动建。</span></div>');

    /* —— 校验 + 人话预览 —— */
    if (检.问题.length) {
      h.push('<div class="zs-verdict">' + 检.问题.map(function (x) {
        return '<div class="' + (x.级别 === '红' ? 'zs-bad' : 'zs-warn') + '">' +
          (x.级别 === '红' ? '✗ ' : '! ') + 逃(x.话) + '</div>';
      }).join('') + '</div>');
    }
    h.push(预览HTML(r, 环境.资源名));

    h.push('</div>');
    return h.join('');
  }

  function 一效(e, i, j, 招式, 环境) {
    var L = 库();
    var 目 = L ? L.目录('招式') : [];
    var c = L ? L.分类(e.类型) : { 大类: '', 小类: '' };
    var 定 = L ? L.取(e.类型) : null;
    var h = [];

    h.push('<div class="zs-eff">');
    /* 三级下拉 */
    h.push('<div class="zs-eff-h">');
    h.push('<select class="bp-sel bp-c-el" data-zs="大类" data-i="' + i + '" data-j="' + j + '" title="效果大类">' +
      目.map(function (g) {
        return '<option value="' + 逃(g.大类) + '"' + (g.大类 === c.大类 ? ' selected' : '') + '>' + 逃(g.大类) + '</option>';
      }).join('') + '</select>');
    var 小们 = (目.filter(function (g) { return g.大类 === c.大类 })[0] || { 小类们: [] }).小类们;
    h.push('<select class="bp-sel bp-c-el" data-zs="小类" data-i="' + i + '" data-j="' + j + '" title="效果小类">' +
      小们.map(function (x) {
        return '<option value="' + 逃(x.小类) + '"' + (x.小类 === c.小类 ? ' selected' : '') + '>' + 逃(x.小类) + '</option>';
      }).join('') + '</select>');
    var 项们 = (小们.filter(function (x) { return x.小类 === c.小类 })[0] || { 项: [] }).项;
    h.push('<select class="bp-sel zs-eff-sel bp-c-name" data-zs="类型" data-i="' + i + '" data-j="' + j + '" title="效果">' +
      项们.map(function (x) {
        return '<option value="' + 逃(x.类型) + '"' + (x.类型 === e.类型 ? ' selected' : '') +
          '>' + 逃(x.名) + (x.已接 ? '' : '（未接）') + '</option>';
      }).join('') + '</select>');
    h.push('<button class="bp-btn bp-btn-s" data-zs-do="删效果" data-i="' + i + '" data-j="' + j + '">删</button>');
    h.push('</div>');

    /* 参数：跟着效果定义自动生成 */
    if (定) {
      h.push('<div class="zs-params">' + (定.参 || []).map(function (p) { return 一参(e, p, i, j, 环境) }).join('') + '</div>');
      /* 必填没选 → 这一行自己说一句人话（下拉也标红了，见 `一参`）。
         用 `zs-tip zs-bad` 两个现成的类，不新造样式。 */
      (定.参 || []).forEach(function (p) {
        if (p.必填 !== true || p.型 !== '选' || 文(e[p.键])) return;
        h.push('<div class="zs-tip zs-bad">这一招还没选' + 逃(p.名 || p.键) + ' —— 选完才能继续</div>');
      });
      /* 说明放一行小字：作者要知道「这个数管什么」 */
      var 说 = (定.说明 || '');
      if (说) h.push('<div class="zs-tip">' + 逃(说) + '</div>');
      /* 演起来（Q182）：库里每一类都写了这一句，可从来没人读 ——
         作者配了效果，却不知道自己配的这条「演出来是什么样」。
         **只显示，不进注入**（事件说明已经把「发生了什么」讲成事实了，
         再塞一层文学描述只会把上下文撑大）。
         限宽 + 允许折行：这几句有的挺长，不挡就会把这一行撑爆。 */
      if (定.演出) {
        h.push('<div class="zs-tip" style="max-width:46em;white-space:normal">' +
          '<b>演起来</b>：' + 逃(定.演出) + '</div>');
      }
    } else {
      h.push('<div class="zs-tip zs-bad">效果库里没有「' + 逃(e.类型) + '」—— 这条不会被解释，删掉重选。</div>');
    }
    h.push('</div>');
    return h.join('');
  }

  function 一参(e, p, i, j, 环境) {
    var v = e[p.键];
    var 值 = (v == null ? p.默认 : v);
    var 名 = p.名 || p.键;
    var 示 = p.说明 ? (' title="' + 逃(p.说明) + '"') : '';

    /* 下拉优先：
       · `目标` 用当前世界的属性名（修仙：灵根/神识/体质…）
       · `状态` 用这个包的狀態表
       · `元素` 用这个世界的属性系
       —— 属性名 / 状态名**绝不写死**（写死就会出现「下拉里没有神识」那种事）。 */
    var 选们 = null;
    if (p.型 === '选') 选们 = 是数组(p.选项) ? p.选项 : [];
    else if (p.键 === '目标' && 是数组(环境.属性们) && 环境.属性们.length) 选们 = 环境.属性们;
    else if (p.键 === '状态' && 是数组(环境.状态们) && 环境.状态们.length) 选们 = 环境.状态们;
    else if (p.键 === '元素' && 是数组(环境.元素们) && 环境.元素们.length) 选们 = [''].concat(环境.元素们);

    if (选们) {
      /* **必填的下拉第一项是空的**（2026-11-01 · 作者：「不选就无法继续」）：
         多一个 `value=""` 的「— 必选 —」当头，而且**不预选**任何一项 ——
         库里的 `默认` 已经是空的，所以刷出来就是空头项。
         `必填` 由 `效果库` 的 `参` 给，界面不自己判断哪一条是必填。 */
      var 必 = (p.必填 === true);
      if (必) 选们 = [''].concat(选们);
      var 空着 = 必 && !文(值);
      return '<label class="zs-p' + (空着 ? ' zs-bad' : '') + '"' + 示 + '><i>' + 逃(名) + '</i>' +
        '<select class="bp-sel bp-c-state" data-zs="参" data-k="' + 逃(p.键) + '" data-i="' + i + '" data-j="' + j + '">' +
        选们.map(function (x) {
          var val = String(x), lab = (val === '' ? (必 ? '— 必选 —' : '（都行）') : val);
          /* 必填的空头项**不写 selected**：浏览器本来就会显示第一项，
             写上去反而像「已经替你选了个空的」—— 一份 selected 都没有才叫「没预选」。 */
          var 选 = (必 && val === '') ? '' : (String(值) === val ? ' selected' : '');
          return '<option value="' + 逃(val) + '"' + 选 + '>' + 逃(lab) + '</option>';
        }).join('') + '</select></label>';
    }
    if (p.型 === '数') {
      var 范 = (p.小 != null ? ' min="' + p.小 + '"' : '') + (p.大 != null ? ' max="' + p.大 + '"' : '');
      return '<label class="zs-p"' + 示 + '><i>' + 逃(名) + '</i>' +
        '<input class="bp-num bp-c-pow" type="number" step="any"' + 范 + ' data-zs="参" data-k="' + 逃(p.键) + '" data-i="' + i + '" data-j="' + j + '" value="' + 逃(值) + '">' +
        (p.小 != null && p.大 != null ? '<em>' + p.小 + '~' + p.大 + '</em>' : '') + '</label>';
    }
    return '<label class="zs-p"' + 示 + '><i>' + 逃(名) + '</i>' +
      '<input class="bp-txt bp-c-trait" data-zs="参" data-k="' + 逃(p.键) + '" data-i="' + i + '" data-j="' + j + '" value="' + 逃(值) + '"></label>';
  }

  function 预览HTML(r, 资源名) {
    var T = 表();
    return '<div class="zs-preview"><b>打出去会怎样：</b>' +
      T.预览(r, 资源名).map(function (x) { return '<span>' + 逃(x) + '</span>' }).join('') + '</div>';
  }

  /* 「已绑定」只读一行。**这一层不去查库** —— 查库是落地那一层的事，
     这里再查一次就是第二份判据（两处迟早漂开）。 */
  function 已绑HTML(绑) {
    if (!是对象(绑)) {
      return '<p class="bp-hint">还没绑进卡 —— 设定库里没有这一招的词条。' +
        '点「绑进卡」一次建齐（已经建过的会跳过，不会重复建）。</p>';
    }
    var 段 = [];
    [['词条', 绑.词条], ['变量', 绑.变量], ['EJS', 绑.EJS]].forEach(function (x) {
      段.push(x[0] + ' ' + (是数组(x[1]) ? x[1].length : 0));
    });
    return '<p class="bp-hint">已绑定：<b>' + 段.join(' · ') + '</b>' +
      '（再点「绑进卡」只会跳过）</p>';
  }

  /* ============================================================
     二、改一格（返回新设置 + 要不要整页重画）
     ============================================================ */
  function 拷(设) {
    var o = {};
    Object.keys(设 || {}).forEach(function (k) { o[k] = 设[k] });
    o.招式表 = 由表到设(从设(设));
    return o;
  }
  function 由表到设(账) { return 深(账) }

  /**
   * 改一个控件。
   * @param {object} 设 设置对象（不会被改，内部先深拷）
   * @param {object} 动 {键, i, j, k, 值, 勾}
   */
  function 改(设, 动) {
    var T = 表();
    var o = 拷(设);
    var 账 = o.招式表;
    var i = 数(动.i, -1), j = 数(动.j, -1);
    var r = (i >= 0) ? 账.表[i] : null;
    if (!r) return { 设: o, 重画: false };

    var 要重画 = false;

    if (j < 0) {
      /* —— 招式本身的字段 —— */
      var k = 文(动.键);
      if (!k) return { 设: o, 重画: false };
      if (k === '群体' || k === '启用') r[k] = !!动.勾;
      else if (k === '耗灵') r.耗灵 = 数(动.值, 0);
      else r[k] = 文(动.值);
      账.表[i] = T.规范(r);
      /* 名字 / 谁 / 元素 会改变校验与人话预览，但不重画 —— 重画会把光标弄丢 */
      return { 设: o, 重画: 要重画 };
    }

    var e = (r.效果 || [])[j];
    if (!e) return { 设: o, 重画: false };
    var L = 库();

    if (动.键 === '大类' || 动.键 === '小类') {
      /* **换大类 / 小类 = 换一整条效果**（只改分类不换类型，会出现「伤害类 + 回灵参数」） */
      var 目 = L.目录('招式');
      var 大 = (动.键 === '大类') ? 文(动.值) : L.分类(e.类型).大类;
      var g = 目.filter(function (x) { return x.大类 === 大 })[0];
      if (!g) return { 设: o, 重画: false };
      var 小 = (动.键 === '小类') ? 文(动.值) : g.小类们[0].小类;
      var x2 = g.小类们.filter(function (y) { return y.小类 === 小 })[0] || g.小类们[0];
      var 项 = x2.项[0];
      r.效果[j] = L.规范({ 类型: 项.类型 }) || { 类型: 项.类型 };
      账.表[i] = T.规范(r);
      return { 设: o, 重画: true };     /* 参数整排换了，必须重画 */
    }

    if (动.键 === '类型') {
      var 新 = 文(动.值);
      if (!L.取(新)) return { 设: o, 重画: false };
      r.效果[j] = L.规范({ 类型: 新 }) || { 类型: 新 };
      账.表[i] = T.规范(r);
      return { 设: o, 重画: true };
    }

    if (动.键 === '参') {
      var 定 = L.取(e.类型);
      var p = 定 ? (定.参 || []).filter(function (x) { return x.键 === 文(动.k) })[0] : null;
      if (!p) return { 设: o, 重画: false };
      var 原 = {};
      Object.keys(e).forEach(function (x) { 原[x] = e[x] });
      if (p.型 === '数') 原[p.键] = 数(动.值, p.默认);
      else 原[p.键] = 文(动.值);
      r.效果[j] = L.规范(原) || 原;
      账.表[i] = T.规范(r);
      /* 数值**不重画**（会丢光标）；但越界会被 `规范` 夹住，作者看到的输入框还是原值 ——
         所以失焦后由 `失焦回填` 那一支整页重画一次，把夹过的值显示出来。 */
      return { 设: o, 重画: false };
    }
    return { 设: o, 重画: 要重画 };
  }

  /* ============================================================
     三、按钮
     ============================================================ */
  function 动(设, 动作, i, j) {
    var T = 表(), L = 库();
    var o = 拷(设);
    var 账 = o.招式表;
    var n = 数(i, -1), m = 数(j, -1);

    if (动作 === '加招') {
      /* **不许预设伤害类型**（2026-11-01）：新招只给一条空的「基础伤害」，
         伤害类型由作者亲口选 —— 这里写 `标签:'物攻'` 就等于替他选了。 */
      账.表.push(T.建({
        名: '新招式' + (账.表.length + 1),
        效果: [{ 类型: '伤害', 威力: 60, 标签: '', 命中: 100 }]
      }));
      return { 设: o, 重画: true };
    }
    if (动作 === '删招') {
      if (n >= 0) 账.表.splice(n, 1);
      return { 设: o, 重画: true };
    }
    if (动作 === '加效果' || 动作 === '落地') {
      var r挡 = 账.表[n];
      /* **必填没选就挡住**（2026-11-01）：界面那两个按钮是 disabled，
         但键盘 / 旧页面仍可能把动作送到这一层 —— 这里再挡一次，
         不然「不选也无法继续」只靠样式，一绕就绕过去了。 */
      var 缺 = 必填缺(r挡);
      if (缺.length) return { 设: o, 重画: false, 拦: 拦话(缺) };
    }
    if (动作 === '加效果') {
      var r = 账.表[n];
      if (r) {
        r.效果.push(L.规范({ 类型: '伤害' }) || { 类型: '伤害' });
        账.表[n] = T.规范(r);
      }
      return { 设: o, 重画: true };
    }
    if (动作 === '删效果') {
      var r2 = 账.表[n];
      if (r2 && m >= 0) { r2.效果.splice(m, 1); 账.表[n] = T.规范(r2) }
      return { 设: o, 重画: true };
    }
    /* ============================================================
       **绑进卡：这一层只返回意图，不写盘**（Q57 · 2026-10-31）
       ------------------------------------------------------------
       真建设定库词条 / 变量 / EJS 是 `绑定落地.js` 的事，存盘是
       `战斗模组页` 的事。这一层要是自己写，就变成两个写入口 ——
       以后谁改一处、另一处忘，卡上就会有两份真源（最难查的那种坏）。
       ============================================================ */
    if (动作 === '落地') {
      var r3 = 账.表[n];
      if (!r3) return { 设: o, 重画: false };
      return { 设: o, 重画: false, 落地: { i: n, 招式: 深(r3) } };
    }
    return { 设: o, 重画: false };
  }

  /* ============================================================
     四、词条（弹一段文本给作者复制 / 或写进备注）
     ============================================================ */
  function 词条们(设) {
    var T = 表();
    var 账 = 从设(设);
    return 账.表.map(function (r) { return T.生成词条(r) });
  }

  function 词条文(设) {
    return 词条们(设).map(function (x) {
      return '《' + x.题 + '》\n' + x.文;
    }).join('\n\n———\n\n');
  }

  /* ============================================================
     **就地刷新**：数值 / 说明这类改动**不整页重画**（会丢光标、跳回页顶），
     只把这一招的「打出去会怎样」和越界被夹回来的数字换掉。
     结构性的改动（换大类 / 小类 / 效果、加删）才重画。
     ============================================================ */
  function 就地刷新(容器, 设, 环境, i) {
    var el = (typeof 容器 === 'string') ? (根.document && 根.document.getElementById(容器)) : 容器;
    if (!el || !el.querySelector) return;
    var 盒 = el.querySelector('[data-zs-move="' + 数(i, -1) + '"]');
    if (!盒) return;
    var 账 = 从设(设);
    var r = 账.表[数(i, -1)];
    if (!r) return;
    var pv = 盒.querySelector('.zs-preview');
    if (pv) {
      var 新 = 根.document.createElement('div');
      新.innerHTML = 预览HTML(r, 环境?.资源名);
      新 = 新.firstChild;
      if (新) pv.parentNode.replaceChild(新, pv);
    }
    /* 被 `规范` 夹过的数：把输入框改回来，别让作者以为「填了 999 就真是 999」 */
    var 现 = 盒.querySelectorAll('[data-zs="参"]');
    for (var k = 0; k < 现.length; k++) {
      var t = 现[k];
      if (t.type !== 'number') continue;
      var j = 数(t.getAttribute('data-j'), -1), 键 = 文(t.getAttribute('data-k'));
      var e = (r.效果 || [])[j];
      if (e && e[键] != null && String(e[键]) !== String(t.value)) t.value = e[键];
    }
  }

  var API = {
    版本: 1,
    段: 段,
    改: 改,
    动: 动,
    就地刷新: 就地刷新,
    预览: function (r) { return 表().预览(r) },
    词条们: 词条们,
    词条文: 词条文,
    从设: 从设
  };
  try { if (typeof window !== 'undefined') window.招式绑定 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
