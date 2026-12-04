/* ============================================================
   宝可梦-开局.js · 两个开局的界面（2026-11-02 · p12）
   ----------------------------------------------------------------------------
   开局一（新手）：选地区 → 选御三家 → 写设定 → 保存
   开局二（冠军）：六只 100 级 + 最后一场（配置是只读的，界面上不改）

   **这一层只做「画」和「收输入」**：
     队伍 / 等级 / 招式 / 剧情词条全在 `宝可梦卡.js`（`开局一` / `开局二` /
     `配六招`）。这里再算一遍就是第二套口径 —— 而「界面上是 5 级、卡里是 1 级」
     这种错，玩家打完一场才发现。

   为什么不用 `制作区` 那套页面：那一套是 galgame 的六页流程（模板 / 立绘 /
   演出），和宝可梦的「选三只 → 打一场」不是一件事。硬塞进去会让两边互相牵制，
   而且 `apps.js` 那边是另一个人的战场。这里给出**一段可以挂进任意容器**的
   HTML + 一个 `挂载()`，宿主只要给一个 div。

   视觉：色值和 `宝可梦状态栏.js` 同一套 token（深底 / 橙强调 / 12px 圆角），
   不新造一套视觉体系 —— 同一张卡里出现两种风格，玩家会觉得是两个工具拼的。
   ============================================================ */
(function () {
  var 根 = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 模(n) { return (根 && 根[n]) || null }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }

  function 转义(s) {
    return 文(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ============================================================
     一、状态：三步的选择 + 两个开关
     ------------------------------------------------------------
     状态**放在模块里**而不是塞进 DOM：宿主重画整块时（`apps.js` 的 `render`）
     DOM 会没了，但玩家的选择不该跟着没 —— 所以画的时候从这份状态重建。
     ============================================================ */
  var 态 = {
    模式: '新手',        // 新手 / 冠军
    步骤: 1,             // 1 地区 · 2 御三家 · 3 设定
    地区: '',
    御三家: '',          // 图鉴原名
    玩家名: '',
    玩家性别: '男',
    设定: '',
    等级: 5,
    伙伴亲密: 70, // 当前作者模板的明示预设，不是官方默认。
    世界资料: [],
    保存中: false,
    保存待核对: false,
    话: '',              // 状态行那一句话（报错 / 已保存）
    话级: '',            // '' | '红' | '黄' | '绿'
    冠军: null           // 缓存：冠军开局只算一次（六只 + 六只，配招要跑一遍学习表）
  };
  var 已初始化 = false;
  var 保存事务 = null;
  function 编辑锁定() { return 态.保存中 || 态.保存待核对 }
  function 草稿快照() {
    var x = {};
    ['模式', '步骤', '地区', '御三家', '玩家名', '玩家性别', '设定', '等级', '伙伴亲密'].forEach(function (k) { x[k] = 态[k] });
    x.世界资料 = 态.世界资料.slice();
    return x;
  }

  function 复位() {
    if (编辑锁定()) return false;
    态.步骤 = 1; 态.地区 = ''; 态.御三家 = ''; 态.世界资料 = []; 态.伙伴亲密 = 70; 态.话 = ''; 态.话级 = '';
  }

  function 说(话, 级) { 态.话 = 文(话); 态.话级 = 级 || '' }

  /* ============================================================
     二、数据：全部转给 `宝可梦卡`，这里不自己查图鉴
     ============================================================ */
  function 卡模块() { return 模('宝可梦卡') }

  function 亲密预设() {
    var F = 模('亲密度');
    if (!F || typeof F.规范预设 !== 'function') throw new Error('伙伴亲密模块尚未就绪');
    return F.规范预设({ 值: 态.伙伴亲密, 配置ID: (态.模式 === '冠军' ? 'author-champion-friendship-' : 'author-starter-friendship-') + String(态.伙伴亲密) });
  }
  function 伙伴亲密行() {
    var 说明 = '当前作者模板预设为70，不是官方默认。只初始化新个体；已经记录的亲密和来源不会因以后修改预设而重置。';
    var 问号 = 根 && typeof 根.问 === 'function' ? 根.问(说明) : '<span class="q" title="' + 转义(说明) + '">?</span>';
    return '<label class="pko-row"><span>伙伴亲密 ' + 问号 + '</span><input data-pko-in="伙伴亲密" type="number" step="1" min="0" max="255" value="' + 转义(态.伙伴亲密) + '"></label>';
  }

  function 资料目录() {
    var M = 模('宝可梦世界资料');
    return M && typeof M.目录 === 'function' ? M.目录() : [];
  }
  function 资料区() {
    var U = 模('宝可梦世界资料界面'), M = 模('宝可梦世界资料');
    if (!M || typeof M.目录 !== 'function' || !U || typeof U.界面 !== 'function') return '';
    return (typeof U.样式 === 'function' ? '<style>' + U.样式() + '</style>' : '') + U.界面(资料目录(), 态.世界资料.slice());
  }

  /**
   * 地区那一排：**用 `配对清单()` 一次铺完**（用户点的做法）。
   *
   * 为什么不用写死的 9 个字面量：这份清单是「每地区一个可用的劲敌」，
   * 它和地区表同源 —— 少一个地区，这里就少一格，不会出现「点了没反应」。
   * 顺序仍按 `地区们`（世代序），因为作者是按代找的，不是按配对表的顺序。
   */
  function 地区格() {
    var K = 卡模块(), Y = 模('宝可梦御三家');
    var 地区们 = K ? K.开局地区们() : [];
    var 配对 = (Y && typeof Y.配对清单 === 'function') ? Y.配对清单() : [];
    var 有 = {};
    配对.forEach(function (x) { 有[文(x.地区)] = x });
    return 地区们.map(function (r) {
      var p = 有[r] || null;
      return {
        地区: r,
        劲敌: p ? 文(p.名) : '',
        待核: p ? false : true,
        有配对: !!p
      };
    });
  }

  function 当前三只() {
    var K = 卡模块();
    return (K && 态.地区) ? K.开局三只(态.地区) : [];
  }

  /** 图标位：首字先显示；图加载成功才盖住，失败或等待都保留占位。 */
  function 图标位(图地址, 名) {
    var G = 模('图标'), url = 文(图地址);
    var 色 = (G && G.占位色) ? G.占位色(名) : '';
    var 字 = (G && G.占位字) ? G.占位字(名) : 文(名).slice(0, 1);
    var 占位 = '<i class="pko-ph"' + (色 ? ' style="background:' + 转义(色) + '"' : '') + '>' + 转义(字 || '?') + '</i>';
    if (!url) return '<span class="pko-ico pko-nofig">' + 占位 + '</span>';
    var 成功 = "this.parentNode.classList.remove('pko-nofig');this.parentNode.classList.add('pko-hasfig');";
    var 失败 = "this.parentNode.classList.remove('pko-hasfig');this.parentNode.classList.add('pko-nofig');";
    return '<span class="pko-ico">' + 占位 + '<img class="pko-img" alt="" onload="' + 转义(成功) +
      '" onerror="' + 转义(失败) + '" src="' + 转义(url) + '"></span>';
  }

  function 类型片(类型们) {
    return (是数组(类型们) ? 类型们 : []).map(function (t) {
      return '<span class="pko-ty" data-ty="' + 转义(t) + '">' + 转义(t) + '</span>';
    }).join('');
  }

  /* ============================================================
     三、三步的界面
     ============================================================ */
  function 步骤条() {
    var 名 = ['选地区', '选御三家', '写设定'];
    return '<div class="pko-steps">' + 名.map(function (n, i) {
      var 号 = i + 1, 类 = 'pko-step' + (态.步骤 === 号 ? ' pko-on' : '') + (态.步骤 > 号 ? ' pko-done' : '');
      return '<span class="' + 类 + '"><b>' + 号 + '</b>' + 转义(n) + '</span>';
    }).join('') + '</div>';
  }

  function 地区页() {
    var 格们 = 地区格();
    var h = '<div class="pko-hd">这一步定的是世界：地区决定你能挑哪三只，也决定劲敌是谁。</div>';
    h += '<div class="pko-grid pko-grid-3">';
    格们.forEach(function (g) {
      var 选 = (态.地区 === g.地区);
      h += '<button class="pko-card pko-region' + (选 ? ' pko-sel' : '') + '" data-pko-act="地区" data-v="' + 转义(g.地区) + '">';
      h += '<b class="pko-nm">' + 转义(g.地区) + '</b>';
      h += '<span class="pko-sub">' + (g.有配对 ? ('劲敌 ' + 转义(g.劲敌)) : '劲敌待补') + '</span>';
      h += '</button>';
    });
    h += '</div>';
    h += '<div class="pko-foot"><span class="pko-hint pko-' + (态.话级 || 'none') + '">' + 转义(态.话 || (格们.length ? (格们.length + ' 个地区') : '没读到地区表 —— 检查 宝可梦-御三家.js 有没有加载')) + '</span>' +
      '<button class="pko-btn" data-pko-act="下一步"' + (态.地区 ? '' : ' disabled') + '>下一步 · 选御三家</button></div>';
    return h;
  }

  function 御三家页() {
    var 三 = 当前三只();
    var h = '<div class="pko-hd">' + 转义(态.地区 || '还没选地区') + ' 的三只。选中的那只就是你的第一只，等级 ' + 数(态.等级, 5) + '。</div>';
    if (!三.length) return h + '<div class="pko-empty">这个地区没有可选的御三家。</div>' + 底栏(false, true);
    h += '<div class="pko-grid pko-grid-3">';
    三.forEach(function (x) {
      var 选 = (态.御三家 === x.原名);
      h += '<button class="pko-card pko-mon' + (选 ? ' pko-sel' : '') + (x.命中 ? '' : ' pko-bad') + '" data-pko-act="御三家" data-v="' + 转义(x.原名) + '">';
      h += 图标位(x.图, x.名);
      h += '<b class="pko-nm">' + 转义(x.名) + '</b>';
      h += '<span class="pko-en">' + 转义(x.原名) + '</span>';
      h += '<span class="pko-tys">' + 类型片(x.类型) + '</span>';
      if (!x.命中) h += '<span class="pko-warn">图鉴里查不到</span>';
      h += '</button>';
    });
    h += '</div>';
    h += 底栏(!!态.御三家, false);
    return h;
  }

  function 设定页() {
    var K = 卡模块();
    var 我 = null;
    if (K) 我 = (K.开局三只(态.地区) || []).filter(function (x) { return x.原名 === 态.御三家 })[0] || null;
    var h = '<div class="pko-hd">最后一步：写下你自己的设定。这段会进卡，AI 拿它认人。</div>';
    h += '<div class="pko-form">';
    h += '<label class="pko-row"><span>名字</span><input data-pko-in="玩家名" type="text" value="' + 转义(态.玩家名) + '" placeholder="训练家"></label>';
    h += '<div class="pko-row"><span>性别</span><div class="pko-seg">' +
      ['男', '女', '其他'].map(function (g) {
        return '<button class="' + (态.玩家性别 === g ? 'pko-on' : '') + '" data-pko-act="性别" data-v="' + g + '">' + g + '</button>';
      }).join('') + '</div></div>';
    h += '<label class="pko-row"><span>等级</span><input data-pko-in="等级" type="number" min="1" max="100" value="' + 数(态.等级, 5) + '"></label>';
    h += 伙伴亲密行();
    h += '<label class="pko-row pko-col"><span>设定</span><textarea data-pko-in="设定" rows="5" placeholder="出身、性格、为什么出发、想成为什么样的训练家……">' + 转义(态.设定) + '</textarea></label>';
    h += '</div>';
    h += 资料区();
    h += '<div class="pko-preview">' + 预览块(我) + '</div>';
    h += 底栏(true, false);
    return h;
  }

  /** 预览：把「将要发生的那一场」摆出来 —— 玩家在保存前能看到劲敌是谁 */
  function 预览块(我) {
    var K = 卡模块();
    if (!K || !态.地区 || !态.御三家) return '<span class="pko-hint">选完地区与御三家，这里会出现开局那一场。</span>';
    var 活 = K.开局一({ 地区: 态.地区, 御三家: 态.御三家, 玩家名: 态.玩家名, 玩家性别: 态.玩家性别, 设定: 态.设定, 等级: 态.等级 });
    if (活.错) return '<span class="pko-warn">' + 转义(活.错) + '</span>';
    var 敌 = 活.劲敌 && 活.劲敌.宝可梦;
    var h = '<div class="pko-pv">';
    h += '<div class="pko-pvside"><span class="pko-pvk">你</span>' + 图标位(我 && 我.图, 我 && 我.名) +
      '<b>' + 转义(我 ? 我.名 : '') + '</b><i>Lv.' + 数(活.等级, 5) + '</i></div>';
    h += '<div class="pko-vs">VS</div>';
    h += '<div class="pko-pvside"><span class="pko-pvk">劲敌 ' + 转义(活.劲敌 && 活.劲敌.名) + '（' + 转义(活.劲敌 && 活.劲敌.性别) + '）</span>' +
      图标位(敌 && 敌.图, 敌 && 敌.名) + '<b>' + 转义(敌 ? 敌.名 : '') + '</b><i>Lv.' + 数(活.等级, 5) + '</i></div>';
    h += '</div>';
    h += '<div class="pko-hint">第一场只有一只 · 双方等级相同 · 这一战推不掉</div>';
    (活.问题 || []).filter(function (q) { return q.级别 === '红' }).forEach(function (q) {
      h += '<div class="pko-warn">' + 转义(q.话) + '</div>';
    });
    return h;
  }

  function 底栏(可下一步, 可上一步) {
    var h = '<div class="pko-foot">';
    h += '<button class="pko-btn ghost" data-pko-act="上一步">上一步</button>';
    h += '<span class="pko-hint pko-' + (态.话级 || 'none') + '">' + 转义(态.话) + '</span>';
    if (态.步骤 < 3) h += '<button class="pko-btn" data-pko-act="下一步"' + (可下一步 ? '' : ' disabled') + '>下一步</button>';
    else h += '<button class="pko-btn pko-go" data-pko-act="保存"' + (可下一步 && !态.保存中 ? '' : ' disabled') + '>' + (态.保存中 ? '保存中…' : '保存本局') + '</button>';
    h += '</div>';
    return h;
  }

  /* ---------------- 冠军页（只读的六只） ---------------- */

  function 冠军数据() {
    var K = 卡模块();
    if (!K) return null;
    if (态.冠军) return 态.冠军;
    var 活 = K.开局二({ 玩家名: 态.玩家名 || '训练家', 玩家性别: 态.玩家性别, 地区: 态.地区 || '', 种子: 'ui' });
    态.冠军 = 活;
    return 活;
  }

  function 冠军页() {
    var 活 = 冠军数据();
    if (!活) return '<div class="pko-warn">没加载 宝可梦卡 —— 开局二出不来</div>';
    var h = '<div class="pko-hd">你已经是冠军：训练家 8 级、全队 100 级。这是最后一场 —— 六对六，对手是 ' +
      转义(活.劲敌 && 活.劲敌.名) + '（' + 转义(活.劲敌 && 活.劲敌.性别) + '）。</div>';
    h += 伙伴亲密行();
    h += '<div class="pko-team">';
    (活.队伍 || []).forEach(function (u) {
      h += '<div class="pko-tm">';
      h += '<div class="pko-tmhd">' + 图标位((模('图标') && 模('图标').宝可梦图) ? 模('图标').宝可梦图(u.图) : '', u.名) +
        '<b>' + 转义(u.名) + '</b><i>Lv.' + 数(u.等级, 100) + '</i></div>';
      var 机 = (u.机制 || []).join('/');
      h += '<div class="pko-tmtags"><span class="pko-ty">' + 转义(机 || '无机制') + '</span>';
      if (u.说明) h += '<span class="pko-ty">' + 转义(u.说明) + '</span>';
      if (u.携带 && u.携带.length) h += '<span class="pko-ty pko-hold">' + 转义(u.携带.join('、')) + '</span>';
      if (u.钛晶属性) h += '<span class="pko-ty">钛晶 ' + 转义(u.钛晶属性) + '</span>';
      h += '</div>';
      h += '<ol class="pko-ms">' + (u.配招 || []).map(function (m) {
        return '<li><b>' + 转义(m.名) + '</b><em>' + 转义(m.元素) + '·' + 转义(m.类型) +
          (m.威力 ? ' ' + m.威力 : '') + '</em><u>' + 转义(m.为何) + '</u></li>';
      }).join('') + '</ol>';
      h += '</div>';
    });
    h += '</div>';
    h += 资料区();
    var 红 = (活.问题 || []).filter(function (q) { return q.级别 === '红' });
    h += '<div class="pko-foot"><span class="pko-hint pko-' + (态.话级 || 'none') + '">' + 转义(态.话 || (((活.敌方队 || []).length) + ' 只对手 · ' +
      (红.length ? (红.length + ' 条红') : '配置通过'))) + '</span>' +
      '<button class="pko-btn pko-go" data-pko-act="保存二"' + (红.length || 态.保存中 ? ' disabled' : '') + '>' + (态.保存中 ? '保存中…' : '生成本局') + '</button></div>';
    if (红.length) h += '<div class="pko-warn">' + 红.map(function (q) { return 转义(q.话) }).join('；') + '</div>';
    return h;
  }

  /* ============================================================
     四、出口：界面 / 挂载
     ============================================================ */

  /**
   * 整块 HTML（不含 <style>）。宿主自己决定放哪儿。
   * @param 选项 { 模式:'新手'|'冠军', 玩家名, 玩家性别, 地区, 等级 }
   */
  function 界面(选项) {
    var o = 选项 || {};
    if (!编辑锁定() && o.模式 && o.模式 !== 态.模式) { 态.模式 = o.模式; 复位(); 态.冠军 = null }
    if (!已初始化 && !编辑锁定()) {
      ['玩家名', '玩家性别', '地区', '等级'].forEach(function (k) {
        if (o[k] != null && o[k] !== '') 态[k] = o[k];
      });
      if (是数组(o.世界资料)) 态.世界资料 = o.世界资料.slice();
      已初始化 = true;
    }
    var h = '<div class="pko" aria-busy="' + (态.保存中 ? 'true' : 'false') + '"><fieldset class="pko-fields"' + (编辑锁定() ? ' disabled' : '') + '>';
    if (态.模式 === '冠军') {
      h += '<div class="pko-title">开局 · 冠军决战</div>';
      h += 冠军页();
    } else {
      h += '<div class="pko-title">开局 · 新手</div>';
      h += 步骤条();
      if (态.步骤 === 1) h += 地区页();
      else if (态.步骤 === 2) h += 御三家页();
      else h += 设定页();
      /* 状态那一句在 `底栏` 里（`.pko-hint`）；这里不再画第二行 ——
         同一句话出现两次，玩家会以为是两个不同的问题。 */
    }
    h += '</fieldset>';
    if (态.保存待核对) h += '<div class="pko-foot"><button class="pko-btn pko-go" data-pko-act="核对"' + (态.保存中 ? ' disabled' : '') + '>' + (态.保存中 ? '核对中…' : '核对保存结果') + '</button></div>';
    h += '</div>';
    return h;
  }

  /**
   * 造卡并交给宿主落库。
   *
   * 「进美化模组库」这件事**不在这里做**：落库要写卡、写正则、写设定库，
   * 全在 `apps.js` 的 `STORE` 那一侧。这一层只负责造出一张**通过出门校验**的卡，
   * 然后按三条路交出去（宿主挑一条）：
   *   ① `选项.保存(卡)` 回调 —— 宿主显式接
   *   ② `window.__宝可梦开局落库(卡)` —— 宿主自己挂一个全局
   *   ③ 派发事件 `宝可梦开局:保存` —— 谁想接就听
   * 三条都没有时**不假装成功**：返回 `{ ok:false, 因:'没有人接这张卡' }`，
   * 界面照实说 —— 假成功会让作者以为卡已经进库了。
   */
  function 落库(卡, 选项) {
    var o = 选项 || {};
    if (!卡 || 卡.错) return { ok: false, 因: (卡 && 卡.错) || '卡没造出来' };
    var 红 = (是数组(卡.对账) ? 卡.对账 : []).filter(function (q) { return q && q.级别 === '红' });
    if (红.length) {
      return { ok: false, 因: '卡没通过出门校验：' + 红.slice(0, 3).map(function (q) { return q.码 + '／' + q.话 }).join('；'), 红: 红 };
    }
    function 失败(e) { return { ok: false, 因: '保存失败，草稿已保留：' + ((e && e.message) || e) } }
    function 确认(r) {
      if (r && r.ok === true) return { ok: true, 因: r.因 || '已保存', 回: r };
      if (r && r.结果不确定 === true) return { ok: false, 结果不确定: true, 因: '保存结果待核对；请核对保存结果', 回: r };
      return { ok: false, 明确失败: !!(r && r.ok === false), 因: ((r && r.因) || (r && r.error) || '未收到明确的保存成功回执') + '；草稿已保留', 回: r };
    }
    var 保存 = typeof o.保存 === 'function' ? o.保存 : 根.__宝可梦开局落库;
    if (typeof 保存 === 'function') {
      try {
        var 回 = 保存(卡);
        if (回 && typeof 回.then === 'function') return Promise.resolve(回).then(确认, 失败);
        return 确认(回);
      } catch (e) { return 失败(e) }
    }
    try {
      if (根 && typeof 根.dispatchEvent === 'function' && typeof 根.CustomEvent === 'function') {
        根.dispatchEvent(new 根.CustomEvent('宝可梦开局:保存', { detail: { 卡: 卡 } }));
        return { ok: false, 已交付: true, 因: '已交付保存事件，未收到持久保存回执；草稿已保留' };
      }
    } catch (e) {}
    return { ok: false, 因: '没有人接这张卡：给 挂载() 传 保存(卡) 回调，或挂 window.__宝可梦开局落库' };
  }

  function 附成果(r, 卡, 活) {
    function 附(x) { x.卡 = 卡; x.活 = 活; return x }
    return r && typeof r.then === 'function' ? r.then(附) : 附(r);
  }

  /** 新手开局：校验 → 造卡 → 落库 */
  function 保存新手(选项) {
    if (态.保存待核对) return { ok: false, 结果不确定: true, 因: '请核对本次保存结果' };
    var K = 卡模块();
    if (!K) return { ok: false, 因: '没加载 宝可梦卡' };
    var 亲密; try { 亲密 = 亲密预设(); } catch (e) { return { ok: false, 因: (e && e.message) || String(e) }; }
    var 活 = K.开局一({ 地区: 态.地区, 御三家: 态.御三家, 玩家名: 态.玩家名, 玩家性别: 态.玩家性别, 设定: 态.设定, 等级: 态.等级 });
    var 红 = (K.校验开局(活) || []).filter(function (q) { return q.级别 === '红' });
    if (红.length) return { ok: false, 因: 红.map(function (q) { return q.话 }).join('；'), 活: 活 };
    var 卡 = K.开局一卡({ 地区: 态.地区, 御三家: 态.御三家, 玩家名: 态.玩家名, 玩家性别: 态.玩家性别, 设定: 态.设定, 等级: 态.等级, 世界资料: 态.世界资料.slice(), 亲密预设: 亲密 });
    卡.开局包 = 活;
    return 附成果(落库(卡, 选项), 卡, 活);
  }

  /** 冠军开局：同一套，只是数据源换成 `开局二` */
  function 保存冠军(选项) {
    if (态.保存待核对) return { ok: false, 结果不确定: true, 因: '请核对本次保存结果' };
    var K = 卡模块();
    if (!K) return { ok: false, 因: '没加载 宝可梦卡' };
    var 亲密; try { 亲密 = 亲密预设(); } catch (e) { return { ok: false, 因: (e && e.message) || String(e) }; }
    var 活 = K.开局二({ 玩家名: 态.玩家名 || '训练家', 玩家性别: 态.玩家性别, 地区: 态.地区 || '', 种子: 'ui' });
    var 红 = (K.校验开局(活) || []).filter(function (q) { return q.级别 === '红' });
    if (红.length) return { ok: false, 因: 红.map(function (q) { return q.话 }).join('；'), 活: 活 };
    var 卡 = K.开局二卡({ 玩家名: 态.玩家名 || '训练家', 玩家性别: 态.玩家性别, 地区: 态.地区 || '', 种子: 'ui', 世界资料: 态.世界资料.slice(), 亲密预设: 亲密 });
    卡.开局包 = 活;
    return 附成果(落库(卡, 选项), 卡, 活);
  }

  /**
   * 挂到容器上（委托点击 / 输入）。
   *
   * 每次都**整块重画**，不做局部更新：三步之间的依赖是「地区 → 三只 → 预览」，
   * 局部更新要记一堆边界（换地区要清御三家、换御三家要重算预览），
   * 而整块重画只有一处状态（`态`）—— 这个规模下重画的代价可以忽略。
   */
  function 挂载(容器, 选项) {
    var o = 选项 || {};
    if (!容器 || !容器.addEventListener) return null;
    var 句柄 = { 重画: 重画, 状态: 态 };
    function 重画() { 容器.innerHTML = 界面(选项) }
    function 报(r) {
      说(r.ok === true ? (r.因 || '已保存') : (r.因 || '没保存，草稿已保留'), r.ok === true ? '绿' : (r.已交付 || r.结果不确定 ? '黄' : '红'));
      重画();
      if (typeof o.变化 === 'function') { try { o.变化(r) } catch (e) {} }
    }
    function 提交(办法, 核对) {
      if (态.保存中 || (态.保存待核对 && !核对)) return;
      if (核对 && !保存事务) return;
      if (!核对) 保存事务 = { 草稿: 草稿快照(), 选项: Object.assign({}, o, { 保存: typeof o.保存 === 'function' ? o.保存 : 根.__宝可梦开局落库 }) };
      态.保存中 = true; 说('保存中…', '黄'); 重画();
      function 完成(r) {
        态.保存中 = false;
        if (核对 && r.ok !== true && r.明确失败 !== true) {
          r.结果不确定 = true; r.因 = '保存结果仍待核对；请核对保存结果';
        }
        if (r.结果不确定 === true && r.ok !== true) {
          态.保存待核对 = true;
          if (r.卡) 保存事务.卡 = r.卡;
          if (r.活) 保存事务.活 = r.活;
        } else {
          态.保存待核对 = false;
          保存事务 = null;
          if (r.ok === true) 复位();
        }
        报(r);
        return r;
      }
      function 失败(e) { return 完成({ ok: false, 因: '保存失败，草稿已保留：' + ((e && e.message) || e) }) }
      try {
        var r = 核对 ? 附成果(落库(保存事务.卡, 保存事务.选项), 保存事务.卡, 保存事务.活) : 办法(保存事务.选项);
        if (r && typeof r.then === 'function') return Promise.resolve(r).then(完成, 失败);
        return 完成(r);
      } catch (e) { return 失败(e) }
    }
    容器.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-pko-act]') : null;
      if (!el || !容器.contains(el)) return;
      var 动作 = el.getAttribute('data-pko-act'), v = el.getAttribute('data-v');
      if (动作 === '核对' && 态.保存待核对 && !el.disabled) return 提交(null, true);
      if (编辑锁定() || el.disabled) return;
      if (动作 === '资料') {
        if (!模('宝可梦世界资料') || !模('宝可梦世界资料界面') || !资料目录().some(function (r) { return r.id === v; })) { 说('无法识别地区资料：' + v, '红'); 重画(); return; }
        var i = 态.世界资料.indexOf(v);
        if (i < 0) 态.世界资料.push(v); else 态.世界资料.splice(i, 1);
        态.话 = ''; 态.话级 = ''; 重画(); return;
      }
      if (动作 === '地区') { 态.地区 = v; 态.御三家 = ''; 态.话 = ''; 重画(); return }
      if (动作 === '御三家') { 态.御三家 = v; 态.话 = ''; 重画(); return }
      if (动作 === '性别') { 态.玩家性别 = v; 重画(); return }
      if (动作 === '上一步') { if (态.步骤 > 1) 态.步骤--; 重画(); return }
      if (动作 === '下一步') {
        if (态.步骤 === 1 && !态.地区) { 说('先选一个地区', '黄'); 重画(); return }
        if (态.步骤 === 2 && !态.御三家) { 说('先选一只', '黄'); 重画(); return }
        if (态.步骤 < 3) 态.步骤++;
        重画(); return;
      }
      if (动作 === '保存') {
        return 提交(保存新手);
      }
      if (动作 === '保存二') return 提交(保存冠军);
    });
    容器.addEventListener('input', function (e) {
      var el = e.target;
      if (编辑锁定()) return;
      if (!el || !el.getAttribute) return;
      var k = el.getAttribute('data-pko-in');
      if (!k) return;
      if (k === '等级') 态.等级 = Math.max(1, Math.min(100, Math.round(数(el.value, 5))));
      else if (k === '伙伴亲密') 态.伙伴亲密 = el.value === '' ? '' : Number(el.value);
      else 态[k] = el.value;
      /* 输入不整块重画：重画会把光标踢出去。只有预览那块单独刷。
         找不到预览块就什么都不做（不是错）。 */
      var 框 = 容器.querySelector('.pko-preview');
      if (框 && 态.模式 === '新手') {
        var K = 卡模块();
        var 我 = K ? ((K.开局三只(态.地区) || []).filter(function (x) { return x.原名 === 态.御三家 })[0] || null) : null;
        框.innerHTML = 预览块(我);
      }
    });
    重画();
    return 句柄;
  }

  /* ============================================================
     五、样式：token 与 `宝可梦状态栏.js` 同一档
     ------------------------------------------------------------
     不写 `#fff` 这种字面量 —— 要改色只改这一段。宿主不给卡注入 CSS，
     所以样式必须是**自带的一份字符串**（`样式()` 由宿主塞进 <style>）。
     ============================================================ */
  var 样式表 = [
    '.pko{--pko-bg:#1c1c24;--pko-bg2:#22222c;--pko-bd:#3c3c4a;--pko-hd:#2c2c3a;',
    '--pko-tx:#e3e3ec;--pko-tx2:#a9a9c0;--pko-tx3:#8b8ba3;--pko-accent:#e07a2f;',
    '--pko-ok:#3d9a63;--pko-bad:#b03528;--pko-warn:#e0604f;--pko-cau:#e0b04a;--pko-good:#54c07e;',
    'background:var(--pko-bg);border:1px solid var(--pko-bd);border-radius:12px;',
    'color:var(--pko-tx);font-size:13px;line-height:1.6;padding:12px;box-sizing:border-box}',
    '.pko *{box-sizing:border-box}',
    '.pko-fields{border:0;padding:0;margin:0;min-width:0}',
    '.pko-title{font-size:15px;font-weight:700;margin:0 0 10px}',
    '.pko-steps{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}',
    '.pko-step{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--pko-tx3);',
    'border:1px solid var(--pko-bd);border-radius:999px;padding:2px 10px;background:var(--pko-bg2)}',
    '.pko-step b{font-weight:700;color:var(--pko-tx2)}',
    '.pko-step.pko-on{color:var(--pko-tx);border-color:var(--pko-accent)}',
    '.pko-step.pko-on b{color:var(--pko-accent)}',
    '.pko-step.pko-done{color:var(--pko-tx2)}',
    '.pko-hd{font-size:12px;color:var(--pko-tx2);margin-bottom:10px}',
    '.pko-grid{display:grid;gap:8px}',
    '.pko-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}',
    '@media(max-width:520px){.pko-grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}}',
    '.pko-card{display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 8px;',
    'border:1px solid var(--pko-bd);border-radius:10px;background:var(--pko-bg2);color:inherit;',
    'font:inherit;cursor:pointer;text-align:center;transition:border-color .15s,background .15s}',
    '.pko-card:hover{border-color:var(--pko-tx3)}',
    '.pko-card.pko-sel{border-color:var(--pko-accent);background:var(--pko-hd)}',
    '.pko-card.pko-bad{opacity:.6;border-style:dashed}',
    '.pko-nm{font-size:14px;font-weight:700}',
    '.pko-sub,.pko-en{font-size:11px;color:var(--pko-tx3)}',
    '.pko-ico{position:relative;width:56px;height:56px;border-radius:8px;background-color:var(--pko-hd);',
    'display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;overflow:hidden}',
    '.pko-img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:center;display:block;',
    'border-radius:8px;opacity:0;pointer-events:none}',
    '.pko-ico.pko-hasfig .pko-img{opacity:1}',
    '.pko-ico.pko-nofig .pko-img{display:none}',
    '.pko-ph{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-style:normal;border-radius:8px}',
    '.pko-ico.pko-hasfig .pko-ph{visibility:hidden}',
    '.pko-tys,.pko-tmtags{display:flex;gap:4px;flex-wrap:wrap;justify-content:center}',
    '.pko-ty{font-size:11px;padding:0 7px;border-radius:999px;border:1px solid var(--pko-bd);',
    'color:var(--pko-tx2);background:var(--pko-hd)}',
    '.pko-hold{border-style:dashed;color:var(--pko-accent);border-color:var(--pko-accent)}',
    '.pko-warn{color:var(--pko-warn);font-size:12px;margin-top:6px}',
    '.pko-hint{color:var(--pko-tx3);font-size:12px}',
    /* 状态那一句跟着级别变色：红＝存不了 / 黄＝提醒 / 绿＝已保存 */
    '.pko-hint.pko-红{color:var(--pko-warn)}',
    '.pko-hint.pko-黄{color:var(--pko-cau)}',
    '.pko-hint.pko-绿{color:var(--pko-good)}',
    '.pko-empty{color:var(--pko-tx3);font-size:12px;padding:14px 0}',
    '.pko-foot{display:flex;align-items:center;gap:8px;margin-top:12px;border-top:1px dashed var(--pko-bd);padding-top:10px}',
    '.pko-foot .pko-hint{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}',
    '.pko-btn{border:1px solid var(--pko-bd);background:var(--pko-hd);color:var(--pko-tx);',
    'border-radius:9px;padding:6px 14px;font:inherit;cursor:pointer}',
    '.pko-btn:disabled{opacity:.45;cursor:not-allowed}',
    '.pko-btn.pko-go{border-color:var(--pko-accent);color:var(--pko-accent)}',
    '.pko-btn.ghost{background:transparent;color:var(--pko-tx2)}',
    '.pko-form{display:flex;flex-direction:column;gap:8px}',
    '.pko-row{display:flex;align-items:center;gap:10px}',
    '.pko label.pko-row,#make .pko label.pko-row{display:flex;align-items:center;gap:10px;height:auto;min-height:34px}',
    '.pko-row>span{flex:0 0 44px;color:var(--pko-tx3);font-size:12px}',
    '.pko-row.pko-col,#make .pko label.pko-row.pko-col{align-items:flex-start}',
    '.pko-row input,.pko-row textarea{flex:1;min-width:0;background:var(--pko-bg2);border:1px solid var(--pko-bd);',
    'border-radius:8px;color:var(--pko-tx);font:inherit;padding:6px 9px;resize:vertical}',
    '.pko-row textarea,#make .pko label.pko-row textarea{height:auto}',
    '.pko-seg{display:flex;gap:6px}',
    '.pko-seg button{border:1px solid var(--pko-bd);background:var(--pko-bg2);color:var(--pko-tx2);',
    'border-radius:8px;padding:4px 12px;font:inherit;cursor:pointer}',
    '.pko-seg button.pko-on{border-color:var(--pko-accent);color:var(--pko-accent)}',
    '.pko-preview{margin-top:12px}',
    '.pko-pv{display:flex;align-items:center;gap:10px;justify-content:center;flex-wrap:wrap}',
    '.pko-pvside{display:flex;flex-direction:column;align-items:center;gap:3px;min-width:80px}',
    '.pko-pvk{font-size:11px;color:var(--pko-tx3)}',
    '.pko-pvside b{font-size:13px}',
    '.pko-pvside i{font-size:11px;color:var(--pko-tx2);font-style:normal}',
    '.pko-vs{color:var(--pko-accent);font-weight:700;font-size:13px}',
    '.pko-team{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}',
    '@media(max-width:640px){.pko-team{grid-template-columns:1fr}}',
    '.pko-tm{border:1px solid var(--pko-bd);border-radius:10px;background:var(--pko-bg2);padding:8px}',
    '.pko-tmhd{display:flex;align-items:center;gap:8px;margin-bottom:6px}',
    '.pko-tmhd .pko-ico{width:40px;height:40px;font-size:15px}',
    '.pko-tmhd b{font-size:13px}',
    '.pko-tmhd i{font-style:normal;font-size:11px;color:var(--pko-tx2)}',
    '.pko-ms{margin:6px 0 0;padding-left:16px;font-size:12px;color:var(--pko-tx2)}',
    '.pko-ms li{margin-bottom:2px}',
    '.pko-ms b{color:var(--pko-tx);font-weight:600}',
    '.pko-ms em{font-style:normal;color:var(--pko-tx3);margin-left:5px}',
    '.pko-ms u{display:block;text-decoration:none;font-size:11px;color:var(--pko-tx3)}'
  ].join('');

  function 样式() { return 样式表 }

  var API = {
    界面: 界面, 挂载: 挂载, 样式: 样式,
    保存新手: 保存新手, 保存冠军: 保存冠军, 落库: 落库,
    复位: 复位, 状态: function () { return 态 },
    地区格: 地区格, 当前三只: 当前三只, 亲密预设: 亲密预设
  };
  try { if (根) 根.宝可梦开局 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
