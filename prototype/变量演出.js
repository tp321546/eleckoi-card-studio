/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* ============================================================
   变量演出.js · 「🔀 变量触发演出」（2026-10-19）
   ------------------------------------------------------------
   放在思维导图节点弹窗（🎬 素材调整）里的一节：
   条件（变量 + 比较 + 值，多条固定「且」）→ 动作（CG / 立绘 / 背景 / BGM /
   停止 BGM / 音效 / 视频·链接 MV）→ 素材（按动作类型过滤媒体库）→
   时机（进入节点 / 下一屏 / 条件满足后立即一次 / 每 N 屏）→
   重复（一次性 = 触发后置内部标记；可重复 = 满足即再触发，可设冷却秒数）。
   数据存进节点 n.变量触发[]，随导图导出 graph.json 的节点字段，
   前端每屏自己检查变量并执行 —— **程序判定，不依赖 AI 输出**。
   ============================================================ */
(function () {
  'use strict';
  var C = String.fromCharCode(10);
  function 逃(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : '&quot;')) }) }
  function 问号(s) { return (typeof 问 === 'function') ? 问(s) : '' }
  function 说(话) { try { if (typeof 说一句 === 'function') 说一句(话) } catch (e) {} }
  function 深(o) { try { return JSON.parse(JSON.stringify(o)) } catch (e) { return o } }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }

  /* ---------------- 口径表 ---------------- */
  function 动作表() {
    return [
      { 键: 'CG', 名: '显示 CG', 类别: 'CG', 可链接: false },
      { 键: '立绘', 名: '立绘换表情（同时让角色进场）', 类别: '立绘', 可链接: false },
      { 键: '背景', 名: '切换背景', 类别: '背景', 可链接: false },
      { 键: 'BGM', 名: '播放 BGM', 类别: 'BGM', 可链接: false },
      { 键: '停止BGM', 名: '停止 BGM', 类别: '', 可链接: false },
      { 键: '音效', 名: '播放音效', 类别: '音效', 可链接: false },
      { 键: '视频', 名: '播放视频 / 链接 MV', 类别: '视频', 可链接: true }
    ];
  }
  function 动作(键) { var 表 = 动作表(); for (var i = 0; i < 表.length; i++) if (表[i].键 === 键) return 表[i]; return null }
  function 时机表() { return ['进入节点', '下一屏', '条件满足后立即一次', '每 N 屏', '收到来信']; }
  function 比较表() { return ['=', '≠', '≥', '≤', '>', '<', '包含', '不包含']; }
  function 重复方式们() { return ['一次性', '可重复']; }

  /* ---------------- 外部数据 ---------------- */
  function 变量名单() {
    var 出 = [];
    try {
      if (typeof 变量名清单 === 'function') {
        var x = 变量名清单();
        出 = 是数组(x) ? x.slice() : Object.keys(x || {});
      }
    } catch (e) {}
    if (!出.length) {
      try {
        var 表 = (typeof STORY !== 'undefined' && STORY) ? STORY.变量表 : null;
        if (是数组(表)) 出 = 表.map(function (v) { return (v && (v.title || v.名 || v.name)) || '' });
        else if (表 && typeof 表 === 'object') 出 = Object.keys(表);
      } catch (e2) {}
    }
    return 出.filter(Boolean);
  }
  function 变量表() {
    try { var 表 = (typeof STORY !== 'undefined' && STORY) ? STORY.变量表 : null; if (是数组(表)) return 表; } catch (e) {}
    return [];
  }
  function 变量类型(名) {
    var 表 = 变量表();
    for (var i = 0; i < 表.length; i++) {
      var v = 表[i] || {};
      if (String(v.title || v.名 || v.name || '') === String(名 || '')) return String(v.type || v.类型 || '');
    }
    return '';
  }
  function 媒体库清() {
    try { if (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单 && 是数组(媒体库.清单.条目)) return 媒体库.清单.条目 } catch (e) {}
    return null;
  }
  function 媒体候选(动作类型) {
    var 动 = 动作(动作类型);
    if (!动 || !动.类别) return [];
    var 清 = 媒体库清();
    if (!清) return [];
    var 类 = String(动.类别 || '');
    return 清.filter(function (b) {
      if (!b || !b.代号) return false;
      var 条类 = String(b.类别 || '');
      if (!(条类 === 类 || 条类.indexOf(类) === 0 || 类.indexOf(条类) === 0)) return false;
      if (String(b.状态 || '') === '缺') return false;
      return true;
    }).map(function (b) {
      return { 代号: String(b.代号), 名称: String(b.名称 || b.用途名 || ''), 用途: String(b.用途名 || b.用途 || b.名称 || ''), 类别: String(b.类别 || ''), 文件: String(b.文件 || '') };
    });
  }
  function 立绘角色表情(用途) {
    var s = String(用途 || '');
    if (s.indexOf('立绘_') !== 0) return null;
    var 体 = s.slice(3);
    var i = 体.lastIndexOf('_');
    if (i <= 0) return null;
    return { 角色: 体.slice(0, i), 表情: 体.slice(i + 1) };
  }

  /* ---------------- 规整 ---------------- */
  function 规整条件(c) {
    c = (c && typeof c === 'object') ? c : {};
    var 比较 = String(c.比较 || '≥');
    if (比较表().indexOf(比较) < 0) 比较 = '≥';
    return { 变量: String(c.变量 || ''), 比较: 比较, 值: String(c.值 == null ? '' : c.值) };
  }
  function 规整动作(a) {
    a = (a && typeof a === 'object') ? a : {};
    var 类型 = String(a.类型 || 'CG');
    if (!动作(类型)) 类型 = 'CG';
    return {
      类型: 类型,
      名称: String(a.名称 || ''),
      代号: String(a.代号 || ''),
      链接: String(a.链接 || ''),
      角色: String(a.角色 || ''),
      表情: String(a.表情 || '')
    };
  }
  function 规整规则(r) {
    r = (r && typeof r === 'object') ? r : {};
    var 条件 = 是数组(r.条件) ? r.条件.map(规整条件) : [];
    var 时机 = String(r.时机 || '进入节点');
    if (时机表().indexOf(时机) < 0) 时机 = '进入节点';
    var 重 = (r.重复 && typeof r.重复 === 'object') ? r.重复 : {};
    var 方式 = String(重.方式 || '一次性');
    if (重复方式们().indexOf(方式) < 0) 方式 = '一次性';
    var 冷 = Number(重.冷却);
    if (!isFinite(冷) || 冷 < 0) 冷 = 0;
    var 屏 = Number(r.每屏数);
    if (!isFinite(屏) || 屏 < 1) 屏 = 1;
    return {
      条件: 条件,
      动作: 规整动作(r.动作),
      时机: 时机,
      每屏数: Math.max(1, Math.min(99, Math.round(屏))),
      重复: { 方式: 方式, 冷却: Math.min(600, 冷) },
      说明: String(r.说明 || '')
    };
  }
  function 规整(n) {
    if (!n || typeof n !== 'object') return [];
    n.变量触发 = (是数组(n.变量触发) ? n.变量触发 : []).map(规整规则);
    return n.变量触发;
  }
  function 规则们(n) { return (n && 是数组(n.变量触发)) ? n.变量触发 : []; }

  /* ---------------- 画（节点弹窗里的一节） ---------------- */
  function 第一个变量(前缀) {
    var 名单 = 变量名单();
    for (var i = 0; i < 名单.length; i++) if (名单[i].indexOf(前缀) === 0) return 名单[i];
    return 名单[0] || '';
  }
  function 小字(文) { return '<div class="st-li dim" style="font-size:var(--fs-xs);flex:1 1 100%;min-width:0;line-height:1.6">' + 逃(文) + '</div>' }
  /* ① 条件 → ② 这时做什么 → ③ 用哪个素材 → ④ 什么时候检查 → ⑤ 一次还是可重复
     五步编号排版；每步一行一句话，控件旁带小字示例。字段名用中文口语，不写 EJS。 */
  function 步(号, 标题, 行们) {
    return '<div class="st-vev-step" data-vev-step="' + 号 + '" style="margin:10px 0 0;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg-soft)">' +
      '<div style="font-weight:700;color:var(--tx);margin-bottom:6px">' + 号 + ' ' + 标题 + '</div>' +
      '<div style="display:flex;flex-direction:column;gap:6px;min-width:0">' + 行们.join('') + '</div></div>';
  }
  function 画第1步(规, i) {
    var 条件 = 是数组(规.条件) ? 规.条件 : [];
    var 行 = [];
    行.push('<div class="st-li dim" style="font-size:var(--fs-xs)">当下面的变量满足条件时（多条之间是「并且」，也就是 &amp;&amp;）</div>');
    for (var j = 0; j < 条件.length; j++) {
      var c = 条件[j] || {};
      var 名单 = 变量名单();
      var 现 = String(c.变量 || '');
      var 选 = '<option value="">（选一个变量）</option>' + 名单.map(function (v) { return '<option value="' + 逃(v) + '"' + (v === 现 ? ' selected' : '') + '>' + 逃(v) + '</option>' }).join('');
      if (现 && 名单.indexOf(现) < 0) 选 += '<option value="' + 逃(现) + '" selected>' + 逃(现) + '（变量表里没有，先去变量页建）</option>';
      if (!名单.length) 选 += '<option value="" selected>变量表还是空的，先去变量页建</option>';
      行.push('<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        '<select class="apf-in" data-gfi="变量触发.' + i + '.条件.' + j + '.变量" title="只能选变量表里已有的变量（下拉，不许手打）">' + 选 + '</select>' +
        '<select class="apf-in" data-gfi="变量触发.' + i + '.条件.' + j + '.比较">' + 比较表().map(function (m) { return '<option value="' + 逃(m) + '"' + (m === c.比较 ? ' selected' : '') + '>' + 逃(m) + '</option>' }).join('') + '</select>' +
        '<input class="st-in" data-gfi="变量触发.' + i + '.条件.' + j + '.值" value="' + 逃(c.值 == null ? '' : c.值) + '" placeholder="比较值" style="width:8em">' +
        小字('例：' + (现 || '好感度_林玥') + ' ' + (c.比较 || '≥') + ' ' + (c.值 || '60')) +
        (条件.length > 1 ? '<button class="run-btn ghost" data-gfa="VEV删条件" data-i="' + i + '" data-j="' + j + '" title="删掉这个条件">×</button>' : '') +
        '</div>');
    }
    行.push('<div class="st-acts"><button class="run-btn ghost" data-gfa="VEV加条件" data-i="' + i + '">＋ 再加一个条件（并且）</button></div>');
    return 步('①', '条件', 行);
  }
  function 画第2步(规, i) {
    var 表 = 动作表();
    var 类型 = String((规.动作 || {}).类型 || 'CG');
    var 动项 = 表.map(function (o) { return '<option value="' + 逃(o.键) + '"' + (o.键 === 类型 ? ' selected' : '') + '>' + 逃(o.名) + '</option>' }).join('');
    return 步('②', '这时做什么', [
      '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><select class="apf-in" data-gfi="变量触发.' + i + '.动作.类型" title="条件满足时程序要做的事">' + 动项 + '</select>' + 小字('例：显示 CG / 切换背景 / 切 BGM / 播放视频') + '</div>'
    ]);
  }
  function 画第3步(规, i) {
    var 动 = 规.动作 || {};
    var 类型 = String(动.类型 || 'CG');
    if (类型 === '停止BGM') return 步('③', '用哪个素材', ['<div class="st-li dim">「停止 BGM」不用素材：条件一满足就把当前 BGM 停掉。</div>']);
    var 候 = 媒体候选(类型);
    var 现 = String(动.名称 || '');
    var 选 = '<option value="">（选一个素材）</option>' + 候.map(function (m) { return '<option value="' + 逃(m.用途) + '"' + ((m.用途 === 现 || m.名称 === 现) ? ' selected' : '') + '>' + 逃(m.代号 + ' · ' + m.用途) + '</option>' }).join('');
    if (现 && !候.some(function (m) { return m.用途 === 现 || m.名称 === 现 })) 选 += '<option value="' + 逃(现) + '" selected>' + 逃(现) + '（媒体库里没有，先绑定）</option>';
    var 行 = ['<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
      '<select class="apf-in" data-gfi="变量触发.' + i + '.动作.名称" title="媒体代号（按动作类型过滤媒体库已绑定素材）" style="min-width:14em">' + 选 + '</select>' +
      小字(候.length ? ('例：' + 候.slice(0, 3).map(function (m) { return m.代号 + ' ' + m.用途 }).join(' / ')) : '媒体库里还没有这类已绑定素材 —— 先去「美化 → 媒体库」绑一个') +
      '</div>'];
    if (类型 === '视频') 行.push('<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input class="st-in" data-gfi="变量触发.' + i + '.动作.链接" value="' + 逃(动.链接 || '') + '" placeholder="也可以直接填视频链接（只收 http:// 或 https://）" style="flex:1;min-width:14em">' + 小字('例：https://example.com/mv.mp4（外链只收 http/https）') + '</div>');
    return 步('③', '用哪个素材', 行);
  }
  function 画第4步(规, i) {
    var 行 = ['<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><select class="apf-in" data-gfi="变量触发.' + i + '.时机">' + 时机表().map(function (m) { return '<option value="' + 逃(m) + '"' + (m === 规.时机 ? ' selected' : '') + '>' + 逃(m) + '</option>' }).join('') + '</select>' +
      小字('进入节点在玩家赴约后生效；收到来信在玩家决定前生效，只支持播放或停止 BGM。') + '</div>'];
    if (规.时机 === '每 N 屏') 行.push('<div style="display:flex;gap:6px;align-items:center"><span class="st-li">每</span><input type="number" min="1" max="99" class="st-in" style="width:5em" data-gfi="变量触发.' + i + '.每屏数" value="' + 逃(规.每屏数) + '"><span class="st-li">屏查一次</span>' + 小字('例：每 3 屏查一次') + '</div>');
    return 步('④', '什么时候检查', 行);
  }
  function 画第5步(规, i) {
    var 行 = ['<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><select class="apf-in" data-gfi="变量触发.' + i + '.重复.方式">' + 重复方式们().map(function (m) { return '<option value="' + 逃(m) + '"' + (m === 规.重复.方式 ? ' selected' : '') + '>' + 逃(m) + '</option>' }).join('') + '</select>' +
      小字(规.重复.方式 === '一次性' ? '触发后记一个内部标记，本局不再触发（例：CG 只弹一次）' : '满足就再触发；可设冷却，避免每屏都播（例：每 30 秒最多一次）') + '</div>'];
    if (规.重复.方式 === '可重复') 行.push('<div style="display:flex;gap:6px;align-items:center"><span class="st-li">冷却</span><input type="number" min="0" max="600" class="st-in" style="width:5em" data-gfi="变量触发.' + i + '.重复.冷却" value="' + 逃(规.重复.冷却) + '"><span class="st-li">秒</span>' + 小字('例：30 秒内最多播一次') + '</div>');
    return 步('⑤', '只做一次还是可重复', 行);
  }
  function 示例按钮们() {
    return '<div class="st-acts" style="flex-wrap:wrap;gap:6px">' +
      '<button class="run-btn ghost" data-gfa="VEV示例" data-k="A">点一下填示例 A：好感 ≥ 60 → 切 BGM</button>' +
      '<button class="run-btn ghost" data-gfa="VEV示例" data-k="B">点一下填示例 B：旗标 = true → 弹 CG</button>' +
      '<button class="run-btn ghost" data-gfa="VEV示例" data-k="C">点一下填示例 C：进节点且好感 ≥ N → 播放视频 / 链接 MV</button>' +
      '</div>';
  }
  function 画(n) {
    var 列 = 规整(n);
    var 出 = [];
    出.push('<div class="st-li" style="font-weight:700;color:var(--accent)">当某个变量满足条件时，不用 AI 写代号，程序自动给你播素材。</div>');
    出.push('<div class="st-li dim">比如：好感度 ≥ 60 自动换 BGM；看到某个旗标后自动弹 CG。' + 问号('条件只能选变量表里已有的变量；多条条件之间是「并且」（&&）。数据存进节点 变量触发[]，随导图进 graph.json，前端每屏自己判定执行 —— 程序判定，不依赖 AI 输出。') + '</div>');
    出.push(示例按钮们());
    if (!列.length) 出.push('<div class="st-li dim">（还没写）—— 点上面三个示例之一，或点下面「＋ 加一条变量触发演出」从空规则开始。</div>');
    for (var i = 0; i < 列.length; i++) {
      var 规 = 列[i];
      出.push('<div class="st-card st-vev" data-vev="' + i + '"><div class="st-card-h">规则 ' + (i + 1) +
        ' <button class="run-btn ghost" data-gfa="VEV上" data-i="' + i + '" title="上移">↑</button>' +
        ' <button class="run-btn ghost" data-gfa="VEV下" data-i="' + i + '" title="下移">↓</button>' +
        ' <button class="run-btn ghost" data-gfa="VEV删规则" data-i="' + i + '" title="删掉这条">× 删</button></div>');
      出.push(画第1步(规, i));
      出.push(画第2步(规, i));
      出.push(画第3步(规, i));
      出.push(画第4步(规, i));
      出.push(画第5步(规, i));
      出.push('</div>');
    }
    出.push('<div class="st-acts"><button class="run-btn ghost" data-gfa="VEV加">＋ 加一条变量触发演出</button></div>');
    出.push('<div class="st-li dim" style="margin-top:4px">保存后进卡；体检会查变量有没有登记、代号存不存在；和「演出 · 子图」的区别：那边靠 AI 输出代号，这边靠程序判定变量。</div>');
    return 出.join('');
  }
  /* ---------------- 写 ---------------- */
  function 找规则(n, i) { if (!是数组(n.变量触发)) n.变量触发 = []; 规整(n); return n.变量触发[Number(i) || 0] || null }
  function 写输入(键, 值, n) {
    if (!n) return;
    规整(n);
    var m = /^变量触发\.(\d+)\.(.+)$/.exec(String(键 || ''));
    if (!m) return;
    var i = Number(m[1]) || 0, 字 = String(m[2] || '');
    var 规 = n.变量触发[i];
    if (!规) return;
    var s = (值 == null) ? '' : String(值);
    var cm = /^条件\.(\d+)\.(变量|比较|值)$/.exec(字);
    if (cm) {
      var j = Number(cm[1]) || 0;
      规.条件[j] = 规整条件(规.条件[j]);
      规.条件[j][cm[2]] = s;
      return;
    }
    var am = /^动作\.(类型|名称|链接|代号|角色|表情)$/.exec(字);
    if (am) {
      var 字段 = am[1];
      if (字段 === '类型') {
        var 旧 = 规.动作;
        规.动作 = 规整动作({ 类型: s });
        if (旧) { 规.动作.名称 = ''; 规.动作.代号 = ''; 规.动作.角色 = ''; 规.动作.表情 = ''; 规.动作.链接 = ''; }
      } else if (字段 === '链接') {
        规.动作.链接 = s;
      } else if (字段 === '名称') {
        var 候 = 媒体候选(规.动作.类型);
        var 条 = 候.filter(function (x) { return x.用途 === s || x.名称 === s || x.代号 === s })[0] || null;
        规.动作.名称 = 条 ? 条.用途 : s;
        规.动作.代号 = 条 ? 条.代号 : '';
        if (规.动作.类型 === '立绘') {
          var 解 = 条 ? 立绘角色表情(条.用途) : null;
          规.动作.角色 = 解 ? 解.角色 : '';
          规.动作.表情 = 解 ? 解.表情 : '';
        } else {
          规.动作.角色 = ''; 规.动作.表情 = '';
        }
      } else {
        规.动作[字段] = s;
      }
      return;
    }
    if (字 === '时机') { 规.时机 = s; return }
    if (字 === '每屏数') { 规.每屏数 = Math.max(1, Math.min(99, parseInt(s, 10) || 1)); return }
    var rm = /^重复\.(方式|冷却)$/.exec(字);
    if (rm) { 规.重复[rm[1]] = (rm[1] === '冷却') ? Math.max(0, Math.min(600, Number(s) || 0)) : s; return }
  }
  /* 一键填示例（A/B/C）—— 用真的变量表与媒体库填，作者只改数字/换素材 */
  function 填示例(k, n) {
    if (!n) return false;
    规整(n);
    var kk = String(k || 'A').toUpperCase();
    var 好 = 第一个变量('好感度_');
    var 旗 = 第一个变量('旗_');
    var 条B = 媒体候选('BGM')[0];
    var 条P = 媒体候选('CG')[0];
    var 条V = 媒体候选('视频')[0];
    var 规 = null;
    if (kk === 'A') {
      规 = 规整规则({ 条件: [{ 变量: 好, 比较: '≥', 值: '60' }], 动作: { 类型: 'BGM', 名称: 条B ? 条B.用途 : '' }, 时机: '下一屏', 重复: { 方式: '可重复', 冷却: 0 } });
    } else if (kk === 'B') {
      规 = 规整规则({ 条件: [{ 变量: 旗, 比较: '=', 值: 'true' }], 动作: { 类型: 'CG', 名称: 条P ? 条P.用途 : '' }, 时机: '条件满足后立即一次', 重复: { 方式: '一次性', 冷却: 0 } });
    } else {
      规 = 规整规则({ 条件: [{ 变量: 好, 比较: '≥', 值: '60' }], 动作: { 类型: '视频', 名称: 条V ? 条V.用途 : '', 链接: 条V ? '' : 'https://example.com/mv.mp4' }, 时机: '进入节点', 重复: { 方式: '一次性', 冷却: 0 } });
    }
    n.变量触发.push(规);
    return true;
  }

  function 点(命, el, n) {
    if (!n) return false;
    规整(n);
    var i = (el && el.getAttribute) ? Number(el.getAttribute('data-i')) : 0;
    var j = (el && el.getAttribute) ? Number(el.getAttribute('data-j')) : 0;
    if (命 === 'VEV加') { n.变量触发.push(规整规则({ 条件: [{ 变量: 变量名单()[0] || '', 比较: '≥', 值: '' }], 动作: { 类型: 'CG' }, 时机: '进入节点', 重复: { 方式: '一次性', 冷却: 0 } })); return true }
    if (命 === 'VEV删规则') { n.变量触发.splice(i, 1); return true }
    if (命 === 'VEV上') { if (i > 0) { var a = n.变量触发[i - 1]; n.变量触发[i - 1] = n.变量触发[i]; n.变量触发[i] = a } return true }
    if (命 === 'VEV下') { if (i < n.变量触发.length - 1) { var b = n.变量触发[i + 1]; n.变量触发[i + 1] = n.变量触发[i]; n.变量触发[i] = b } return true }
    if (命 === 'VEV示例') { return 填示例((el && el.getAttribute) ? el.getAttribute('data-k') : 'A', n) }
    if (命 === 'VEV加条件') { var 规 = n.变量触发[i]; if (!规) return false; 规.条件 = 是数组(规.条件) ? 规.条件 : []; 规.条件.push({ 变量: 变量名单()[0] || '', 比较: '≥', 值: '' }); return true }
    if (命 === 'VEV删条件') { var 规2 = n.变量触发[i]; if (!规2 || !是数组(规2.条件)) return false; 规2.条件.splice(j, 1); return true }
    return false;
  }

  /* ---------------- 体检 / 一键修 ---------------- */
  function 媒体存在(清, 名称, 类别) {
    if (!清) return true;
    var 类 = String(类别 || '');
    return 清.some(function (b) {
      if (!b) return false;
      var 条类 = String(b.类别 || '');
      if (类 && !(条类 === 类 || 条类.indexOf(类) === 0 || 类.indexOf(条类) === 0)) return false;
      return String(b.名称 || '') === 名称 || String(b.用途名 || '') === 名称 || String(b.用途 || '') === 名称 || String(b.代号 || '') === 名称;
    });
  }
  function 体检项(图, 媒体清, 变量表入参) {
    /* 媒体库清单传进来可能是 { 条目:[] }，也可能是数组 —— 两种都收 */
    if (媒体清 && !是数组(媒体清) && 是数组(媒体清.条目)) 媒体清 = 媒体清.条目;
    if (媒体清 && !是数组(媒体清)) 媒体清 = null;
    var 出 = [];
    if (!图 || !是数组(图.节点)) return 出;
    var 名单 = [];
    try {
      if (是数组(变量表入参)) 名单 = 变量表入参.map(function (v) { return (v && (v.title || v.名 || v.name)) || '' });
      else if (变量表入参 && typeof 变量表入参 === 'object') 名单 = Object.keys(变量表入参);
    } catch (e) {}
    if (!名单.length) 名单 = 变量名单();
    图.节点.forEach(function (n) {
      if (!n || !是数组(n.变量触发) || !n.变量触发.length) return;
      var 标题 = String(n.标题 || n.id || '');
      n.变量触发.forEach(function (r, i) {
        var 原 = (r && typeof r === 'object') ? r : {};
        var 规 = 规整规则(r);
        /* 语法检查要看**原始值**（规整会把非法值悄悄改成合法值，那样就测不出错了） */
        var 原条件们 = 是数组(原.条件) ? 原.条件 : [];
        var 原时机 = String(原.时机 || '');
        var 前 = '节点「' + 标题 + '」的变量触发 ' + (i + 1) + '：';
        /* 条件 */
        if (!规.条件.length) 出.push({ 级别: '红', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '空条件', 节点: n.id, 节点2: '', 线: '', 话: 前 + '没有任何条件 —— 永远不会触发' });
        (原条件们.length ? 原条件们 : 规.条件).forEach(function (c0, j) {
          var c = 规整条件(c0);
          if (!c.变量) { 出.push({ 级别: '黄', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: j, _类: '未选变量', 节点: n.id, 节点2: '', 线: '', 话: 前 + '条件 ' + (j + 1) + ' 没选变量' }); return }
          if (名单.indexOf(c.变量) < 0) 出.push({ 级别: '红', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: j, _类: '变量未登记', 节点: n.id, 节点2: '', 线: '', 话: 前 + '变量「' + c.变量 + '」没在变量表登记 —— 前端读不到它，条件永远不成立' });
          var 原比较 = String((c0 && c0.比较) || '');
          if (比较表().indexOf(原比较 || '≥') < 0) 出.push({ 级别: '红', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: j, _类: '比较符错', 节点: n.id, 节点2: '', 线: '', 话: 前 + '条件 ' + (j + 1) + ' 的比较符「' + 原比较 + '」不认识' });
          if (String(c.值).trim() === '') 出.push({ 级别: '红', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: j, _类: '缺值', 节点: n.id, 节点2: '', 线: '', 话: 前 + '条件 ' + (j + 1) + ' 没有比较值' });
        });
        /* 动作 */
        var 动 = 规.动作 || {};
        var 原类型 = String((原.动作 && 原.动作.类型) || '');
        var 动表 = 动作(原类型);
        if (!动表) 出.push({ 级别: '红', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '动作未知', 节点: n.id, 节点2: '', 线: '', 话: 前 + '动作类型「' + 原类型 + '」不认识' });
        else if (动.类型 !== '停止BGM') {
          if (!String(动.名称 || '').trim() && !String(动.链接 || '').trim()) 出.push({ 级别: '黄', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '缺素材', 节点: n.id, 节点2: '', 线: '', 话: 前 + '动作「' + 动表.名 + '」没选素材（也没填链接）' });
          if (String(动.名称 || '').trim() && 媒体清 && !媒体存在(媒体清, 动.名称, 动表.类别)) 出.push({ 级别: '红', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '素材不存在', 节点: n.id, 节点2: '', 线: '', 话: 前 + '素材「' + 动.名称 + '」在媒体库里不存在或类型不符（动作要 ' + 动表.类别 + '）' });
        }
        if (动.链接 && !/^https?:\/\//i.test(String(动.链接))) 出.push({ 级别: '红', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '链接非法', 节点: n.id, 节点2: '', 线: '', 话: 前 + '链接 MV 只收 http:// 或 https:// 开头的地址' });
        /* 时机 / 重复 */
        if (原时机 && 时机表().indexOf(原时机) < 0) 出.push({ 级别: '黄', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '时机未知', 节点: n.id, 节点2: '', 线: '', 话: 前 + '时机「' + 原时机 + '」不认识' });
        if (规.时机 === '每 N 屏' && !(规.每屏数 >= 1)) 出.push({ 级别: '黄', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '每屏数错', 节点: n.id, 节点2: '', 线: '', 话: 前 + '「每 N 屏」的 N 必须是 1 以上的整数' });
        if (规.重复.方式 === '可重复' && !(规.重复.冷却 >= 0)) 出.push({ 级别: '黄', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '冷却错', 节点: n.id, 节点2: '', 线: '', 话: 前 + '冷却秒数不能是负数' });
        /* 与「演出 · 子图」重复：同类型 + 同素材 + 时机都覆盖进入节点 */
        try {
          var 同 = (是数组(n.演出) ? n.演出 : []).filter(function (x) {
            if (!x) return false;
            var 类 = String(x.类型 || '');
            var 值 = String(x.值 || x.素材 || '');
            var 时机 = String(x.时机 || '进入节点');
            if (时机 === '剧情中') return false;
            return 类 === String(动.类型) && 值 && (值 === 动.名称 || 值 === 动.代号);
          });
          if (同.length) 出.push({ 级别: '黄', 来源: '变量演出', 能自动修: true, 修: '变量演出', _节点: n.id, _规: i, _条: -1, _类: '与演出重复', 节点: n.id, 节点2: '', 线: '', 话: 前 + '和「演出 · 子图」里已有的「' + 同[0].类型 + ' · ' + (同[0].值 || 同[0].素材) + '」重复了 —— 二选一' });
        } catch (eDu) {}
      });
    });
    return 出;
  }
  function 修一项(x) {
    var 图 = (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null;
    if (!图 || !是数组(图.节点)) return { ok: false, 话: '没有导图' };
    var n = 图.节点.filter(function (e) { return e && e.id === x._节点 })[0];
    if (!n) return { ok: false, 话: '找不到那个节点' };
    if (!是数组(n.变量触发)) n.变量触发 = [];
    var i = Number(x._规) || 0, j = Number(x._条);
    /* 先规整（会重建数组），再取那条 —— 否则改的是旧对象，写完被规整覆盖掉 */
    规整(n);
    var 规 = n.变量触发[i];
    if (!规) return { ok: false, 话: '找不到那条规则' };
    var 类 = String(x._类 || '');
    if (类 === '空条件') 规.条件 = [{ 变量: 变量名单()[0] || '', 比较: '≥', 值: '' }];
    else if (类 === '未选变量') { if (规.条件[j]) 规.条件[j].变量 = 变量名单()[0] || '' }
    else if (类 === '变量未登记') { if (规.条件[j]) 规.条件[j].变量 = 变量名单().filter(function (v) { return v === 规.条件[j].变量 })[0] || 变量名单()[0] || '' }
    else if (类 === '比较符错') { if (规.条件[j]) 规.条件[j].比较 = '≥' }
    else if (类 === '缺值') { if (规.条件[j]) 规.条件[j].值 = '0' }
    else if (类 === '动作未知') 规.动作 = 规整动作({ 类型: 'CG' });
    else if (类 === '缺素材' || 类 === '素材不存在') {
      var 候 = 媒体候选(规.动作.类型);
      if (候.length) {
        规.动作.名称 = 候[0].用途;
        规.动作.代号 = 候[0].代号;
        var 解 = 立绘角色表情(候[0].用途);
        规.动作.角色 = 解 ? 解.角色 : '';
        规.动作.表情 = 解 ? 解.表情 : '';
      } else {
        /* 媒体库里一份同类素材都没有 → 删掉这条规则，别留一条永远不放的 */
        n.变量触发.splice(i, 1);
      }
    }
    else if (类 === '链接非法') 规.动作.链接 = '';
    else if (类 === '时机未知') 规.时机 = '进入节点';
    else if (类 === '每屏数错') 规.每屏数 = 1;
    else if (类 === '冷却错') 规.重复.冷却 = 0;
    else if (类 === '与演出重复') n.变量触发.splice(i, 1);
    else 规整(n);
    规整(n);
    return { ok: true, 话: '已修：' + (类 || '变量演出') };
  }
  function 一键修(图) {
    var 媒体清 = 媒体库清();
    var 修了 = 0;
    /* 修一条可能带出下一条（例如清掉坏素材后报「缺素材」）—— 多轮直到没有可修项 */
    for (var 轮 = 0; 轮 < 5; 轮++) {
      var 列 = 体检项(图, 媒体清, null).filter(function (x) { return x.能自动修 });
      if (!列.length) break;
      var 本 = 0;
      for (var k = 列.length - 1; k >= 0; k--) {
        var r = 修一项(列[k]);
        if (r && r.ok) { 修了++; 本++ }
      }
      if (!本) break;
    }
    return { ok: true, 修了: 修了, 话: 修了 ? ('修好 ' + 修了 + ' 条变量触发演出问题') : '变量触发演出没有要修的' };
  }

  /* ---------------- 前端数据（给文档/测试对照） ---------------- */
  function 前端数据(图) {
    if (!图 || !是数组(图.节点)) return [];
    /* 导图里可能留着一个空节点（删到一半的残留）—— 这里只做对照输出，不许为它整块崩 */
    return 图.节点.filter(function (n) { return n && typeof n === 'object' }).map(function (n) {
      return { id: n.id, 标题: n.标题 || '', 变量触发: 规整(深(n)).map(function (r) {
        return { 条件们: r.条件.map(function (c) { return { 变量: c.变量, 比较: c.比较, 值: c.值 } }), 动作: r.动作, 时机: r.时机, 每屏数: r.每屏数, 重复: r.重复 };
      }) };
    });
  }
  var API = {
    动作表: 动作表, 动作: 动作, 时机表: 时机表, 比较表: 比较表, 重复方式们: 重复方式们,
    变量名单: 变量名单, 媒体库清: 媒体库清, 媒体候选: 媒体候选, 立绘角色表情: 立绘角色表情,
    规整: 规整, 规整规则: 规整规则, 规整条件: 规整条件, 规则们: 规则们,
    画: 画, 写输入: 写输入, 点: 点, 填示例: 填示例,
    体检项: 体检项, 修一项: 修一项, 一键修: 一键修, 前端数据: 前端数据
  };
  try { if (typeof window !== 'undefined') window.变量演出 = API } catch (e) {}
})();
