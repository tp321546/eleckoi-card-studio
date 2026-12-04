/* ============================================================
   克制表界面.js · 属性系克制矩阵的可视化编辑器（2026-10-20 · 待补 1.2）
   ------------------------------------------------------------
   用户的原话是「给小白制卡者用」。这条要求落到界面上只有一件事：
   **他不知道「攻方/守方」是什么，也不该知道。**

   所以这里做了几个很具体的取舍（都能在上面的推演文档 §三 找到出处）：
     · 左上角必须写「攻 \ 守」—— 矩阵最常犯的错就是方向搞反，
       而且反了不报错，只是所有伤害都算错。
     · 格子只能点，不能填。7 个离散值循环切换，填不出 1.2345，
       自然也不需要事后体检去抓脏数据。
     · 悬停不是显示「×1.5」，是显示「木系的招式打火系，伤害多一半」——
       说后果，不说术语。
     · 对角线是否锁死由包声明（克制表.对角线规则）：
       必须为1 → 置灰不给点（通用战斗，自己打自己恒 1 倍，比校验报错更省事）
       自由     → 可点可改（宝可梦那 11 个系打自己不是 1 倍，锁死等于算错）

   为什么矩阵不在这里存：`克制表.js` 是唯一真源。这个文件只负责
   「把点击翻译成 克制表.设/整行设/扩项/删项/改名」，然后交出新表。
   表是不可变的 —— 每次改动都是新对象，这样家长（页面）能撤销、能对比，
   也不会出现「界面上显示 A、实际存的是 B」这种静默分叉。
   ============================================================ */
(function () {
  'use strict';

  /* 点一下走一格。这个顺序是刻意的：
     先往上加（1→1.5→2→3），再往下掉（0.5→0.7→0），最后回到 1。
     不按数值大小排，是因为「3 之后是 0」在数值上很突兀，
     但它是「点过头了，再点一下回到免疫」的最短路径。 */
  var 档序 = [1, 1.5, 2, 3, 0.5, 0.7, 0];

  /* 档位 → 后果。写「伤害减半」，不写「倍率 0.5」。 */
  var 后果 = {
    '免疫': '完全打不动，伤害是 0',
    '被克': '伤害减半',
    '微抗': '伤害打七折',
    '普通': '就是普通伤害',
    '微克': '伤害多一半',
    '克制': '伤害翻倍',
    '强克': '三倍伤害，很危险，慎用'
  };

  function 数(x, 默) { var n = Number(x); return isFinite(n) ? n : 默 }
  function 文(x) { return String(x == null ? '' : x).trim() }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 逃(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : '&quot;'));
    });
  }
  /** 值 → 给人看的数字：1.5000000000000002 这种浮点尾巴不许露出来。 */
  function 值文(v) { return String(Math.round(数(v, 1) * 100) / 100) }

  function 拿表() {
    try { if (typeof window !== 'undefined' && window.克制表) return window.克制表 } catch (e) {}
    try { if (typeof 克制表 !== 'undefined' && 克制表) return 克制表 } catch (e) {}
    return null;
  }

  /* ---------------- 纯逻辑（不碰 DOM，测试主要靠它） ---------------- */

  /**
   * 当前值 → 下一档。
   * 模板里可能有 1.3 / 1.4 这种非标准值（「阴阳互克」就是）。
   * 这种情况不能直接跳回 1 —— 作者会以为「点了没反应」。
   * 做法：先找最接近的一档，再从它往后走一格。
   */
  function 循环值(当前) {
    var v = 数(当前, 1);
    var i = 档序.indexOf(v);
    if (i < 0) {
      var 最 = 0, 差 = Infinity;
      for (var k = 0; k < 档序.length; k++) {
        var d = Math.abs(档序[k] - v);
        if (d < 差) { 差 = d; 最 = k }
      }
      i = 最;
    }
    return 档序[(i + 1) % 档序.length];
  }

  /** 值 → 七档之一。非标准值按区间归档，保证界面上总有一个人话名字。 */
  function 档文案(值) {
    /* **先按显示精度收一次，再比档位**（2026-10-31 · Q100）
       ------------------------------------------------------------
       `值文()` 显示时已经把 `1.5000000000000002` 抹成 `×1.5`，可这里原来拿**原始值**
       去比 `v <= 1.5` —— 假 → 归到「克制」。于是界面写着「×1.5（克制）」：
       **数字和文案对不上，而且不报错、不影响计算**（正是最难查的那类）。
       收成两位之后，显示和分档用的是同一个数。
       边界不变：1.5 仍是「微克」（`<=`），1.51 才是「克制」。 */
    var v = Math.round(数(值, 1) * 100) / 100;
    if (v <= 0) return '免疫';
    if (v < 1) return v <= 0.6 ? '被克' : '微抗';
    if (v === 1) return '普通';
    if (v <= 1.5) return '微克';
    if (v <= 2.5) return '克制';
    return '强克';
  }

  /**
   * 一格的完整说明。这是整个界面里最重要的一句文案：
   * 「木 打 火 ×0.5（被克）—— 木系的招式打火系，伤害减半」
   * 前半句给已经懂的人对账，破折号后面给不懂的人解释。
   */
  function 格说(攻, 守, 值) {
    var a = 文(攻), d = 文(守), v = 数(值, 1), 档 = 档文案(v);
    return a + ' 打 ' + d + ' ×' + 值文(v) + '（' + 档 + '）—— ' +
      a + '系的招式打' + d + '系，' + (后果[档] || 后果['普通']);
  }

  /** 某个系「挨打时」的摘要：怕谁、抗谁、免疫谁。 */
  function 摘要行(表, 系) {
    var k = 拿表();
    var 名 = 文(系);
    var 段 = function (标, 列) {
      return 标 + ' ' + (列 && 列.length ? 列.join('、') : '无');
    };
    if (!k) return 名 + '：怕 无 ｜ 抗 无 ｜ 免疫 无';
    var s = k.守方摘要(表, 名);
    return 名 + '：' + 段('怕', s.弱) + ' ｜ ' + 段('抗', s.抗) + ' ｜ ' + 段('免疫', s.免);
  }

  /** 整行设值。行可以是名字，也可以是下标（下拉/菜单两处都用得上）。 */
  function 批量设行(表, 行, 值) {
    var k = 拿表();
    if (!k || !表) return 表;
    var 名 = 行;
    if (typeof 行 === 'number') 名 = (表.项 && 表.项[行] != null) ? 表.项[行] : 行;
    return k.整行设(表, 名, 值);
  }

  /* ---------------- 渲染 ---------------- */

  function 渲染(容器, 表, 选项) {
    if (!容器) throw new Error('克制表界面.渲染 需要一个容器元素');
    var k = 拿表();
    if (!k) throw new Error('克制表界面 依赖 克制表.js，请先加载它');

    var o = 选项 || {};
    var 只读 = !!o.只读;
    var 当前 = 规整(表);
    var 加系中 = false;
    var 菜单行 = '';
    var 待说明 = '';
    var 已销毁 = false;

    /** 外部传进来的表可能缺项/缺矩阵（规则包还没填完）。缺就补，不让界面炸。 */
    function 规整(t) {
      if (!t || !是数组(t.项)) return k.建项([]);
      /* 项还在、矩阵缺了：保留作者写的名字，配一张全 1 矩阵。
         不丢名字，是因为「重名/空名」该由 校验 指出来，而不是被界面悄悄删掉。 */
      if (!是数组(t.矩阵)) return { 项: t.项.slice(), 矩阵: k.空矩阵(t.项.length) };
      return k.克隆(t);
    }

    function 当前值(攻, 守) { return k.查(当前, 攻, 守) }

    function 默认说明() {
      if (只读) return '只读模式：能看不能改。把鼠标放到格子上，这里会说明这一格影响什么。';
      return '行 = 攻方（出招的），列 = 守方（挨打的）。鼠标放到格子上看含义；点一下按 1 → 1.5 → 2 → 3 → 0.5 → 0.7 → 0 循环，点系名可以改名。';
    }

    function 写信息(话) {
      var el = 容器.querySelector ? 容器.querySelector('[data-kz-info]') : null;
      if (el) el.textContent = 文(话) || 默认说明();
    }

    /** 所有「提醒」都走这里：页面给了提示函数就用页面的（能弹 toast），没给就写信息栏。 */
    function 提示(话) {
      if (typeof o.提示 === 'function') {
        try { o.提示(话); return } catch (e) {}
      }
      写信息(话);
    }

    function 确认(话) {
      try {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') return !!window.confirm(话);
      } catch (e) { return false }
      try {
        if (typeof confirm === 'function') return !!confirm(话);
      } catch (e) { return false }
      /* 没有确认框就别动手 —— 「覆盖整张表」这种操作宁可做不成，也不能默默做掉。 */
      提示('这个环境不支持确认框。为了不误删数据，这次操作没有执行');
      return false;
    }

    /** 值 → 色阶类名。数字对上七档；1.3/1.4 这种走红/蓝的浅档。 */
    function 值类(v) {
      v = 数(v, 1);
      if (v === 0) return 'kz-v0';
      if (v === 0.5) return 'kz-v05';
      if (v === 0.7) return 'kz-v07';
      if (v === 1) return 'kz-v1';
      if (v === 1.5) return 'kz-v15';
      if (v === 2) return 'kz-v2';
      if (v === 3) return 'kz-v3';
      return v > 1 ? 'kz-vx kz-vx-hot' : 'kz-vx kz-vx-cold';
    }

    function 画() {
      var 项 = 当前.项 || [], n = 项.length;
      var h = [];
      h.push('<div class="kz-wrap" data-kz-ro="' + (只读 ? '1' : '0') + '">');

      /* ---- ① 系名 + 加一系 ---- */
      h.push('<div class="kz-head"><div class="kz-head-l"><span class="kz-title">属性系</span><span class="kz-chips">');
      项.forEach(function (名) {
        h.push('<span class="kz-chip">' +
          '<button type="button" class="kz-chip-name" data-kz-rename="' + 逃(名) + '"' + (只读 ? ' disabled' : '') +
          ' title="点一下改名。格子里的数一个都不会动">' + 逃(名) + '</button>' +
          (只读 ? '' : '<button type="button" class="kz-chip-x" data-kz-del="' + 逃(名) + '" title="删掉「' + 逃(名) + '」这个系">×</button>') +
          '</span>');
      });
      h.push('</span></div>');
      if (只读) h.push('<span class="kz-ro">只读</span>');
      else h.push('<button type="button" class="kz-btn kz-add" data-kz-act="add" title="加一个新的属性系，矩阵会同步多一行一列">+ 加一系</button>');
      h.push('</div>');

      /* ---- ② 模板 / 全 1 / 导入导出 ---- */
      h.push('<div class="kz-bar">');
      h.push('<span class="kz-lab">模板</span>');
      h.push('<select class="kz-sel kz-tpl" data-kz-tpl="1"' + (只读 ? ' disabled' : '') + '>');
      h.push('<option value="">（选一个模板）</option>');
      k.模板名们().forEach(function (名) {
        h.push('<option value="' + 逃(名) + '">' + 逃(名) + '</option>');
      });
      h.push('</select>');
      h.push('<span class="kz-tplnote">套模板会覆盖整张表，选完会先问你一次</span>');
      h.push('<span class="kz-sp"></span>');
      h.push('<button type="button" class="kz-btn" data-kz-act="all1"' + (只读 ? ' disabled' : '') + '>一键全 1</button>');
      h.push('<button type="button" class="kz-btn" data-kz-act="export">导出</button>');
      h.push('<button type="button" class="kz-btn" data-kz-act="import"' + (只读 ? ' disabled' : '') + '>导入</button>');
      h.push('<input class="kz-file" type="file" accept=".json,application/json" data-kz-file="1">');
      h.push('</div>');

      /* ---- ③ 加系的小输入框（默认收起，避免一进来就有一堆控件） ---- */
      h.push('<div class="kz-dialog" data-kz-dialog="1"' + (加系中 ? '' : ' hidden') + '>');
      h.push('<span class="kz-dialog-t">新属性系的名字：</span>');
      h.push('<input class="kz-input kz-rename" data-kz-newtype="1" maxlength="8" placeholder="例如：雷">');
      h.push('<button type="button" class="kz-btn" data-kz-act="new-ok">加上去</button>');
      h.push('<button type="button" class="kz-btn kz-ghost" data-kz-act="new-cancel">取消</button>');
      h.push('<span class="kz-err" data-kz-newerr="1"></span>');
      h.push('</div>');

      /* ---- ④ 矩阵 ---- */
      /* 对角线锁不锁，看包自己声明的规则（见 克制表.对角线规则）：
         通用战斗「必须为1」，锁；宝可梦这类「自由」——恶打恶 0.5、龙打龙 2 是真数据，必须能改。 */
      var 角自由 = !!(k.对角线自由 && k.对角线自由(当前));
      h.push('<div class="kz-tablewrap"><table class="kz-table"><thead><tr>');
      h.push('<th class="kz-corner" title="行 = 攻方（出招的），列 = 守方（挨打的）">攻 \\ 守</th>');
      项.forEach(function (名) {
        /* 表头也能改名：小白最先点的一定是表格里的名字，不是上面的小胶囊。 */
        h.push('<th class="kz-h"><button type="button" class="kz-hname" data-kz-rename="' + 逃(名) + '"' +
          (只读 ? ' disabled' : '') + ' title="点一下改名（这是守方，挨打的那一列）">' + 逃(名) + '</button></th>');
      });
      h.push('</tr></thead><tbody>');
      项.forEach(function (攻, i) {
        h.push('<tr>');
        h.push('<th class="kz-h kz-rowh" data-kz-row="' + 逃(攻) + '">' +
          /* 行头的名字不做「点击改名」：这里要留给右键 / 长按开整行菜单。
             手机上点一下和长按很容易串，宁可让用户去点上面的胶囊或列头。 */
          '<span class="kz-hname" title="这一行 = 攻方（出招的）；点右边 ⋯ 可以整行设置">' + 逃(攻) + '</span>' +
          (只读 ? '' : '<button type="button" class="kz-rowmenu" data-kz-rowmenu="' + 逃(攻) + '" title="整行设置（右键点这一格也行）">⋯</button>') +
          '</th>');
        项.forEach(function (守, j) {
          var v = (当前.矩阵[i] && 当前.矩阵[i][j] != null) ? 当前.矩阵[i][j] : 1;
          var 角 = (i === j);
          var 锁角 = 角 && !角自由;   /* 只有「必须为1」的包才锁对角线 */
          var 说明 = 锁角 ? '自己打自己永远是 1 倍，改不了'
            : (角 ? '同系对打 ×' + v + '（这个包允许同系不是 1 倍，可以点）' : 格说(攻, 守, v));
          h.push('<td class="kz-td"><button type="button" class="kz-c ' + 值类(v) + (角 ? ' kz-diag' : '') + '"' +
            ' data-kz-a="' + 逃(攻) + '" data-kz-d="' + 逃(守) + '"' + (锁角 ? ' data-kz-lock="1"' : '') +
            ' title="' + 逃(说明) + '"' +
            (锁角 || 只读 ? ' aria-disabled="true"' : '') + '>' + 值文(v) + '</button></td>');
        });
        h.push('</tr>');
      });
      h.push('</tbody></table></div>');

      /* ---- ⑤ 悬停说明 ---- */
      h.push('<div class="kz-info"><span class="kz-info-ico">ⓘ</span><span data-kz-info="1">' +
        逃(待说明 || 默认说明()) + '</span></div>');

      /* ---- ⑥ 弱点摘要（作者填表时最常问「这个系怕什么」） ---- */
      h.push('<div class="kz-sum"><div class="kz-sum-h">弱点摘要' +
        '<span class="kz-sum-sub">每行 = 这个系挨打时怕什么、抗什么、免疫什么</span></div>');
      项.forEach(function (名) {
        h.push('<div class="kz-sum-row">' + 逃(摘要行(当前, 名)) + '</div>');
      });
      h.push('</div>');

      /* ---- ⑦ 校验：问题原文来自 克制表.校验，那边已经写到「第几行第几列」 ---- */
      var 问题 = k.校验(当前);
      var 红数 = 0;
      问题.forEach(function (q) { if (q && q.级别 === '红') 红数++ });
      h.push('<div class="kz-check"><div class="kz-check-h">校验</div>');
      if (!红数) h.push('<div class="kz-ok">✓ ' + (问题.length ? '没有硬错误' : '无问题') + '</div>');
      问题.forEach(function (q) {
        var 红 = q && q.级别 === '红';
        h.push('<div class="kz-issue ' + (红 ? 'kz-bad' : 'kz-note') + '">' +
          (红 ? '✗ ' : 'ⓘ ') + 逃(q && q.话) + '</div>');
      });
      h.push('</div>');

      /* ---- ⑧ 行菜单（默认藏着，右键 / ⋯ 才出来） ---- */
      h.push('<div class="kz-menu" data-kz-menu="1" hidden>');
      h.push('<div class="kz-menu-t">整行设为…<span class="kz-menu-row" data-kz-menu-row="1"></span></div>');
      [['1', '普通（1）'], ['1.5', '微克（1.5）'], ['2', '克制（2）'], ['0.5', '被克（0.5）']].forEach(function (对) {
        h.push('<button type="button" class="kz-menu-item" data-kz-setrow="' + 对[0] + '">' + 对[1] + '</button>');
      });
      h.push('<div class="kz-menu-sep"></div>');
      h.push('<button type="button" class="kz-menu-item" data-kz-setrow="1" data-kz-clear="1">清空本行（全 1）</button>');
      h.push('</div>');

      h.push('</div>');
      return h.join('');
    }

    /* ---------------- 画完 → 绑事件 ---------------- */

    function 画整块() {
      容器.innerHTML = 画();
      var 本次说明 = 待说明;
      待说明 = '';
      if (本次说明) 写信息(本次说明);
      绑定();
    }

    /** 唯一的写入口。表不可变：先拿新表，再重画，最后通知外面。 */
    function 更新(新表, 说明) {
      if (已销毁) return;
      当前 = k.克隆(新表 || 当前);
      if (说明 != null) 待说明 = 说明;
      画整块();
      if (typeof o.onChange === 'function') {
        try { o.onChange(k.克隆(当前)) } catch (e) {}
      }
    }

    function 绑定() {
      /* 格子：悬停解释、点击循环。 */
      var 格们 = 容器.querySelectorAll('.kz-c');
      for (var i = 0; i < 格们.length; i++) {
        (function (钮) {
          var 攻 = 钮.getAttribute('data-kz-a');
          var 守 = 钮.getAttribute('data-kz-d');
          var 锁 = 钮.getAttribute('data-kz-lock') === '1';
          var 讲 = function () {
            写信息(锁 ? '自己打自己永远是 1 倍，改不了' : 格说(攻, 守, 当前值(攻, 守)));
          };
          钮.addEventListener('mouseenter', 讲);
          钮.addEventListener('focus', 讲);
          钮.addEventListener('mouseleave', function () { 写信息(默认说明()) });
          钮.addEventListener('blur', function () { 写信息(默认说明()) });
          钮.addEventListener('click', function () {
            if (只读) { 提示('只读模式：能看不能改'); return }
            if (锁) { 提示('自己打自己永远是 1 倍，改不了'); return }
            var 新值 = 循环值(当前值(攻, 守));
            更新(k.设(当前, 攻, 守, 新值), 格说(攻, 守, 新值));
          });
        })(格们[i]);
      }

      /* 所有显示系名的地方（顶部胶囊、行头、列头）都能点开改名。
         只绑胶囊的话，小白会去点表格里更大的那个名字，然后以为坏了。 */
      var 名钮 = 容器.querySelectorAll('[data-kz-rename]');
      for (var a = 0; a < 名钮.length; a++) {
        (function (钮) {
          钮.addEventListener('click', function () {
            if (只读) return;
            开始改名(钮.getAttribute('data-kz-rename'), 钮);
          });
        })(名钮[a]);
      }
      var 删钮 = 容器.querySelectorAll('.kz-chip-x');
      for (var b = 0; b < 删钮.length; b++) {
        (function (钮) {
          钮.addEventListener('click', function (ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            删系(钮.getAttribute('data-kz-del'));
          });
        })(删钮[b]);
      }

      /* 顶部按钮统一按 data-kz-act 分派，加按钮时只改 执行()。 */
      var 动作钮 = 容器.querySelectorAll('[data-kz-act]');
      for (var c = 0; c < 动作钮.length; c++) {
        (function (钮) {
          钮.addEventListener('click', function (ev) {
            if (ev && ev.preventDefault) ev.preventDefault();
            执行(钮.getAttribute('data-kz-act'));
          });
        })(动作钮[c]);
      }

      var 下拉 = 容器.querySelector('[data-kz-tpl]');
      if (下拉) {
        下拉.addEventListener('change', function () {
          var 名 = 下拉.value;
          下拉.value = '';
          if (名) 套模板(名);
        });
      }

      var 文件 = 容器.querySelector('[data-kz-file]');
      if (文件) {
        文件.addEventListener('change', function () {
          var f = 文件.files && 文件.files[0];
          导入文件(f);
          try { 文件.value = '' } catch (e) {}
        });
      }

      var 新入 = 容器.querySelector('[data-kz-newtype]');
      if (新入) {
        新入.addEventListener('keydown', function (ev) {
          if (!ev) return;
          if (ev.key === 'Enter') { if (ev.preventDefault) ev.preventDefault(); 加系确定() }
          else if (ev.key === 'Escape') { 关加系() }
        });
      }

      /* 行头：右键 / 长按 / ⋯ 三个入口都开同一个菜单。 */
      var 行头们 = 容器.querySelectorAll('.kz-rowh');
      for (var d = 0; d < 行头们.length; d++) {
        (function (头) {
          var 名 = 头.getAttribute('data-kz-row');
          var 计 = null;
          头.addEventListener('contextmenu', function (ev) {
            if (只读) return;
            if (ev && ev.preventDefault) ev.preventDefault();
            开菜单(名, 头);
          });
          头.addEventListener('touchstart', function () {
            if (只读) return;
            计 = setTimeout(function () { 计 = null; 开菜单(名, 头) }, 500);
          });
          ['touchend', 'touchmove', 'touchcancel'].forEach(function (t) {
            头.addEventListener(t, function () { if (计) { clearTimeout(计); 计 = null } });
          });
        })(行头们[d]);
      }

      var 行钮 = 容器.querySelectorAll('.kz-rowmenu');
      for (var e = 0; e < 行钮.length; e++) {
        (function (钮) {
          钮.addEventListener('click', function (ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            开菜单(钮.getAttribute('data-kz-rowmenu'), 钮);
          });
        })(行钮[e]);
      }

      var 菜项 = 容器.querySelectorAll('[data-kz-setrow]');
      for (var f = 0; f < 菜项.length; f++) {
        (function (钮) {
          钮.addEventListener('click', function (ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            设整行(数(钮.getAttribute('data-kz-setrow'), 1), !!钮.getAttribute('data-kz-clear'));
          });
        })(菜项[f]);
      }
    }

    /* ---------------- 具体动作 ---------------- */

    function 开始改名(旧名, 钮) {
      /* 胶囊要连 × 一起换掉，行头要连 ⋯ 一起换掉 —— 统一换整格，提交后重画就恢复了。
         不用 replaceWith：那个 API 在测试桩里没有，改了这里就验不了。 */
      var 壳 = null;
      try {
        if (钮.closest) 壳 = 钮.closest('.kz-chip') || 钮.closest('.kz-h') || null;
      } catch (e) {}
      if (!壳 && 钮.parentNode) 壳 = 钮.parentNode;
      if (!壳) return;
      壳.innerHTML = '<input class="kz-input kz-rename" value="' + 逃(旧名) + '">';
      var 入 = 壳.querySelector ? 壳.querySelector('.kz-rename') : null;
      if (!入) return;
      try { 入.focus(); 入.select() } catch (e) {}
      var 完 = false;
      function 提交() {
        if (完) return;
        完 = true;
        var 新 = 文(入.value);
        if (!新 || 新 === 旧名) { 画整块(); return }
        if (k.索引(当前, 新) >= 0) { 提示('已经有一个叫「' + 新 + '」的系了，换一个名字'); 画整块(); return }
        var 新表 = k.改名(当前, 旧名, 新);
        更新(新表, '「' + 旧名 + '」改名为「' + 新 + '」，格子里的数一个没动');
      }
      入.addEventListener('keydown', function (ev) {
        if (!ev) return;
        if (ev.key === 'Enter') { if (ev.preventDefault) ev.preventDefault(); 提交() }
        else if (ev.key === 'Escape') { 完 = true; 画整块() }
      });
      入.addEventListener('blur', 提交);
    }

    function 删系(名) {
      if (当前.项.length <= k.最少项) { 提示('至少要 ' + k.最少项 + ' 个属性系，现在删不掉'); return }
      if (!确认('删掉「' + 名 + '」会把它那一行和一列一起删掉，确定？')) return;
      var 新 = k.删项(当前, 名);
      if (新.项.length === 当前.项.length) { 提示('没删掉，可能是名字对不上'); return }
      更新(新, '删掉了「' + 名 + '」');
    }

    function 开加系() {
      if (当前.项.length >= k.最多项) { 提示('最多 ' + k.最多项 + ' 个属性系，已经加不下了'); return }
      加系中 = true;
      画整块();
      var 入 = 容器.querySelector('[data-kz-newtype]');
      if (入 && 入.focus) { try { 入.focus() } catch (e) {} }
    }

    function 关加系() { 加系中 = false; 画整块() }

    function 加系错(话) {
      提示(话);
      var 错 = 容器.querySelector('[data-kz-newerr]');
      if (错) 错.textContent = 话;
    }

    function 加系确定() {
      var 入 = 容器.querySelector('[data-kz-newtype]');
      var 名 = 文(入 && 入.value);
      if (!名) { 加系错('名字不能空着 —— 写一个字也行'); return }
      if (k.索引(当前, 名) >= 0) { 加系错('已经有一个叫「' + 名 + '」的系了，不能重名'); return }
      if (当前.项.length >= k.最多项) { 加系错('最多 ' + k.最多项 + ' 个系，已经满了'); return }
      var 新 = k.扩项(当前, 名);
      if (新.项.length === 当前.项.length) { 加系错('没加上，换个名字再试'); return }
      加系中 = false;
      更新(新, '加上了「' + 名 + '」。它打别人、别人打它，现在都是 1 倍 —— 记得去填');
    }

    function 套模板(名) {
      if (!名) return;
      if (!确认('套用模板「' + 名 + '」会覆盖当前矩阵，确定？')) return;
      var 说明 = k.模板说明(名);
      更新(k.用模板(名), '已套用「' + 名 + '」' + (说明 ? '：' + 说明 : ''));
    }

    function 全设1() {
      if (!确认('把所有倍率清成 1？现在填的克制关系会全部消失。')) return;
      更新(k.建项(当前.项), '所有格子都变成 1 了（全 1 = 打谁都是普通伤害）');
    }

    function 导出() {
      var 文本 = JSON.stringify(k.序列化(当前), null, 2);
      var 名 = '克制表.json';
      var 成功 = false;
      try {
        if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL && typeof document !== 'undefined' && document.createElement) {
          var 包 = new Blob([文本], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(包);
          a.download = 名;
          if (document.body && document.body.appendChild) document.body.appendChild(a);
          a.click();
          setTimeout(function () {
            try { URL.revokeObjectURL(a.href) } catch (e) {}
            if (a.remove) { try { a.remove() } catch (e) {} }
          }, 1000);
          成功 = true;
        }
      } catch (e) { 成功 = false }
      if (成功) { 提示('已导出「' + 名 + '」，可以在别的卡里「导入」'); return }
      try {
        if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
          window.prompt('浏览器不让直接下载，复制下面这段 JSON 存成 .json 文件：', 文本);
          return;
        }
      } catch (e) {}
      提示('导出失败：这个环境既不能下载，也不能复制');
    }

    function 导入文件(f) {
      if (!f) return;
      var 收下 = function (txt) {
        var 原 = null;
        try { 原 = JSON.parse(String(txt || '')) } catch (e) { 提示('这个文件不是 JSON，读不出来'); return }
        var 新表 = k.解析(原, { 归正: true });
        if (!新表.项 || !新表.项.length) { 提示('文件里没有属性系，可能是别的东西'); return }
        if (!确认('导入会覆盖当前矩阵，确定？')) return;
        更新(新表, '已导入 ' + 新表.项.length + ' 个属性系的克制表');
      };
      try {
        var 读 = new FileReader();
        读.onload = function () { 收下(读.result) };
        读.onerror = function () { 提示('读文件失败了，换个文件试试') };
        读.readAsText(f);
      } catch (e) {
        提示('这个环境不让读文件，试试把 JSON 直接贴给制卡器');
      }
    }

    function 设整行(v, 是清空) {
      if (!菜单行) return;
      var 名 = 菜单行;
      关菜单();
      更新(批量设行(当前, 名, v),
        '已把「' + 名 + '」这一行' + (是清空 ? '清成 1' : '全部设为 ×' + 值文(v)) + '（自己打自己还是 1）');
    }

    function 开菜单(名, 锚) {
      if (只读) return;
      菜单行 = 名;
      var m = 容器.querySelector('.kz-menu');
      if (!m) return;
      var 标 = m.querySelector('[data-kz-menu-row]');
      if (标) 标.textContent = '「' + 名 + '」这一行';
      m.hidden = false;
      var 壳 = 容器.querySelector('.kz-wrap');
      if (!壳 || !锚 || !锚.getBoundingClientRect) return;
      try {
        var 外 = 壳.getBoundingClientRect();
        var 内 = 锚.getBoundingClientRect();
        var 左 = 内.left - 外.left;
        var 上 = 内.bottom - 外.top + 4;
        if (左 + 200 > 外.width) 左 = Math.max(4, 外.width - 204);
        if (左 < 4) 左 = 4;
        if (上 < 4) 上 = 4;
        m.style.left = 左 + 'px';
        m.style.top = 上 + 'px';
      } catch (e) {}
    }

    function 关菜单() {
      菜单行 = '';
      var m = 容器.querySelector('.kz-menu');
      if (m) m.hidden = true;
    }

    function 执行(动) {
      if (动 === 'add') 开加系();
      else if (动 === 'new-ok') 加系确定();
      else if (动 === 'new-cancel') 关加系();
      else if (动 === 'all1') 全设1();
      else if (动 === 'export') 导出();
      else if (动 === 'import') {
        var 文件 = 容器.querySelector('[data-kz-file]');
        if (文件 && 文件.click) { try { 文件.click() } catch (e) {} }
      }
    }

    /* 点到菜单外面就收起来。挂在 document 上只挂一次，销毁时摘掉。 */
    function 外部点击() { if (菜单行) 关菜单() }
    try {
      if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('click', 外部点击);
    } catch (e) {}

    /* 首次绘制 */
    画整块();

    return {
      刷新: function (新表) {
        if (已销毁) return;
        当前 = 规整(新表);
        待说明 = '';
        画整块();
      },
      拿到表: function () { return k.克隆(当前) },
      销毁: function () {
        if (已销毁) return;
        已销毁 = true;
        try {
          if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('click', 外部点击);
        } catch (e) {}
        try { 容器.innerHTML = '' } catch (e) {}
      }
    };
  }

  var API = {
    渲染: 渲染,
    纯逻辑: {
      循环值: 循环值,
      档文案: 档文案,
      /* `值文` 也导出去（2026-10-31 · Q100）：门禁要证明「显示值」和「档名」用的是同一个数，
         在门禁里另写一份 `Math.round` 就是第二份公式 —— 迟早和这里对不上。 */
      值文: 值文,
      格说: 格说,
      摘要行: 摘要行,
      批量设行: 批量设行
    }
  };
  try { if (typeof window !== 'undefined') window.克制表界面 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
