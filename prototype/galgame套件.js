/* ============================================================
   galgame套件.js · 美化页「galgame 套装」
   ------------------------------------------------------------
   用户：「美化里面，是否要做个专用的 galgame 的前端（包括状态栏）
          的模板，让玩家直接能做选择」

   这一块回答四件事（都在美化页里，和上面那 13 个通用模板同一套机制）：

     前端页      一键导出「卡 + 前端 ZIP + 导入说明」（走既有的 export-three 路由）
     状态栏      HUD：好感度条 / 心墙条 + 阶段名 + story_day（只读变量）
     场景切换    背景 + BGM（点了切场景窗、放音乐、替玩家发一句）
     选项块      每次正常回复 3 或 4 条 AI 候选

   **进卡的 CSS 一律跟着页面走**（下面那份 GAL页面CSS）。工作室这一块的样式：
     · 尽量用现成的类（pcard / rcard / rsave…）+ 少量行内样式；
     · 2026-10-18 用户要求「需要的新类必须登记 styles.css，否则 csscheck 红」——
       场景背景那几个类（.gal-sc-head / .gal-sc-rows / .gal-fin-scenebg…）
       已经登记在 styles.css 末尾；
     · 这一页**不再新增**行内写死的长样式串（新东西先加类再登记）；
     · **进卡页面的 CSS 跟页面走**（下面那份 GAL页面CSS，由生成的页面自带
       style 块）—— 和 regexlib.js 的状态栏 CSS 一个道理：ElecKoi 不给卡
       注入任何自定义 CSS，替换串必须自己带。

   **数字从哪来（用户定的硬规矩）。**
     状态栏里的每一个阈值都不许写死在这儿 —— 一律取生成物：
       prototype/数值常量.json（好感度 / 阶段 / 心墙 / 地板 / 恢复，
       由 galgame前端项目/tools/生成数值常量.mjs 产出）。
     本文件只搬字段名。取不到生成物时页面显示「—」并把话说清楚，
     绝不拿一份手抄的表顶上（手抄的表早晚会和模型对不上）。
   ============================================================ */

/* ============================================================
   进卡页面的 CSS —— 跟着页面走，不写进 styles.css。
   类名的定义就在这儿；csscheck.mjs 会把这一段也收进「有类」，
   所以页面里用的类名和这儿是一一对应的。
   ============================================================ */
var GAL页面CSS = [
  /* 通用 */
  '[hidden]{display:none!important}',
  /* 「卡片展示」会把样板正文和 ```html 围栏一起塞进这个文档（那两行是 body 的直接文本节点，
     不在 .ap 里）—— 给 body 一个 0 字号把它们压没，再给 .ap 显式字号还回来。
     真进卡时整个文档只有这一块面板，所以这条不影响卡里。 */
  'body{font-size:0}',
  '.ap{font-size:14px}',
  /* 状态栏（HUD） */
  '.gal-hud{display:flex;flex-direction:column;gap:8px;max-width:380px}',
  '.gh-h{display:flex;align-items:center;gap:8px;font-size:14px;color:#fff}',
  '.gh-stage{padding:1px 9px;border-radius:999px;font-size:12px;border:1px solid #4a4a5c;color:#c9c9da;background:rgba(255,255,255,.05)}',
  '.gh-stage.on{border-color:#e07a2f;color:#ffc38a;background:rgba(224,122,47,.14)}',
  /* 阶段升级提示：跨档时阶段名闪一下（2026-10-19 用户要的「跨档 HUD 闪一下」） */
  '.gh-stage.up{animation:gh-up .95s ease 1}',
  '@keyframes gh-up{0%{transform:scale(1)}28%{transform:scale(1.22);box-shadow:0 0 0 5px rgba(224,122,47,.28)}100%{transform:scale(1)}}',
  /* 玩家侧关系面板：每个角色只显示当前阶段名（一个数字都不露） */
  '.gh-rel{display:flex;gap:6px;flex-wrap:wrap;margin:1px 0 2px}',
  '.gh-rel:empty{display:none}',
  '.gh-rel-i{display:inline-flex;align-items:baseline;gap:4px;padding:1px 8px;border-radius:999px;border:1px solid #4a4a5c;background:rgba(255,255,255,.04)}',
  '.gh-rel-i b{font-size:11px;color:#c9c9da;font-weight:600}',
  '.gh-rel-i i{font-style:normal;font-size:11px;color:#ffc38a}',
  '.gf-hud .gh-rel{display:none}',
  '.gh-row{display:flex;align-items:center;gap:9px}',
  '.gh-k{flex:0 0 2.6em;font-size:12px;color:#a9a9c0}',
  '.gh-bar{position:relative;flex:1;height:9px;border-radius:5px;background:rgba(255,255,255,.09);overflow:hidden}',
  '.gh-bar>i{position:absolute;left:0;top:0;bottom:0;border-radius:5px;background:linear-gradient(90deg,#c2416a,#ff9db3);transition:width .35s}',
  '.gh-wall>i{background:linear-gradient(90deg,#3f6fb5,#7fb2ff)}',
  '.gh-day{font-size:12px;color:#8b8ba3}',
  /* 场景切换 */
  '.gs-stage{height:84px;border-radius:10px;border:1px solid #33333e;background:#12121a center/cover no-repeat;margin:2px 0 9px;transition:background .3s}',
  '.gs-row{display:flex;flex-wrap:wrap;gap:6px}',
  '.gs-btn{display:inline-block;padding:7px 13px;border:1px solid #3c3c4a;border-radius:9px;background:#22222c;color:#e3e3ec;cursor:pointer;font:inherit;transition:.15s}',
  '.gs-btn:hover{background:#2c2c3a;border-color:#e07a2f}',
  '.gs-btn.on{border-color:#e07a2f;background:rgba(224,122,47,.16);color:#ffc38a}',
  /* 选项块 */
  '.gc-btn{display:block;width:100%;box-sizing:border-box;text-align:left;margin:6px 0;padding:10px 13px;border:1px solid #3c3c4a;border-radius:10px;background:#22222c;color:#e3e3ec;cursor:pointer;font:inherit;transition:.15s}',
  '.gc-btn:hover{background:#2c2c3a;border-color:#e07a2f}',
  '.gc-btn[disabled]{opacity:.5;cursor:default}',
  '.gc-btn.on{border-color:#e07a2f;background:rgba(224,122,47,.16)}',
  /* 前端页示意图（工作室里跑不了真前端，画一张同骨架的示意图） */
  '.gf-mock{position:relative;height:100%;min-height:170px;border-radius:10px;overflow:hidden;background:#0c0b10}',
  '.gf-stage{position:absolute;left:0;right:0;top:0;bottom:0;background:radial-gradient(120% 90% at 50% 0%,rgba(224,122,47,.22),transparent 62%),linear-gradient(180deg,#2a2338,#12101a)}',
  '.gf-hud{position:absolute;top:9px;right:9px;width:142px;padding:7px 9px;border:1px solid #3a3a48;border-radius:10px;background:rgba(12,12,18,.74)}',
  '.gf-hud .gh-h{font-size:12px}',
  '.gf-hud .gh-stage{font-size:11px;padding:0 7px}',
  '.gf-hud .gh-bar{height:6px}',
  '.gf-hud .gh-k{font-size:11px;flex:0 0 2.2em}',
  '.gf-choices{position:absolute;left:9px;right:auto;width:56%;bottom:76px;display:flex;flex-direction:column;gap:6px}',
  '.gf-c{padding:8px 12px;border:1px solid #3c3c4a;border-radius:10px;background:rgba(34,34,44,.94);font-size:12px;color:#e3e3ec}',
  '.gf-dlg{position:absolute;left:9px;right:9px;bottom:9px;padding:9px 12px;border:1px solid #33333e;border-radius:12px;background:rgba(18,18,24,.94)}',
  '.gf-name{font-size:12px;color:#ffc38a;margin-bottom:4px}',
  '.gf-line{font-size:12px;color:#e3e3ec;line-height:1.7}'
].join(String.fromCharCode(10));

window.GAL套件 = (function () {
  /* ------------------------------------------------------------
     小工具
     ------------------------------------------------------------ */
  function 说(文) { try { if (typeof 说一句 === 'function') 说一句(文) } catch (e) {} }
  function 逃(s) { try { if (typeof esc === 'function') return esc(s) } catch (e) {} return String(s == null ? '' : s) }
  function 内嵌(x) { return JSON.stringify(x == null ? null : x).replace(/</g, '\\u003c') }
  function 抄(x) { return JSON.parse(JSON.stringify(x)) }
  /* 作者可见的报错出口：出错别静默吞掉（这一步就是为了诊断"点了没反应"） */
  function 报错给作者(话, e) {
    var 文 = 话 + (e ? ('：' + ((e && e.message) || e)) : '');
    try { console.error('[galgame套装] ' + 文, e) } catch (x) {}
    try {
      var b = document.getElementById('errbar');
      if (b) { b.textContent = 文; b.className = ''; }
    } catch (x) {}
  }

  function 重画() {
    try { if (typeof STATE !== 'undefined' && STATE.mode === 'apps' && typeof render === 'function') render() } catch (e) {}
  }

  /* ============================================================
     生成物：prototype/数值常量.json
     ------------------------------------------------------------
     它由 node galgame前端项目/tools/生成数值常量.mjs 产出，源是
     galgame前端项目/数值模型.mjs。这里读**全量**那份：好感度 / 阶段 /
     心墙 / 地板 / 恢复都在里面，而 数值参数.js（客户端子集）里
     只有 事件/冲击/单轮/门槛/心墙/成长/契合/事件密度 —— 没有好感度与阶段。

     工作台的静态根就是 prototype/（server.mjs 的 WEB_ROOT），
     所以 /数值常量.json 直接取得到。
     ============================================================ */
  var 桥 = null, 读错 = '', 在读 = false, 待载 = [];
  /* 把生成物装进来（载入成功走这儿；测试也可以直接塞一份进来）。
     正在读的时候又点了装载 / 导出：把那次动作排进 待载，读回来一起放行 ——
     以前 在读 直接 return，那些点击就永远不重试（状态栏 / 场景 / 选项块像没反应）。 */
  function 装生成物(d) {
    桥 = (d && d.数值) ? d : null;
    读错 = '';
    var 等 = 待载; 待载 = [];
    for (var i = 0; i < 等.length; i++) { try { 等[i]() } catch (e) {} }
  }

  function 载入(然后) {
    if (桥) { if (然后) 然后(); return }
    if (在读) { if (然后) 待载.push(然后); return }
    if (typeof fetch !== 'function') { 读错 = '这个环境没有 fetch'; return }
    在读 = true;
    fetch('/数值常量.json', { cache: 'no-store' })
      .then(function (r) { if (!r || !r.ok) throw new Error('HTTP ' + ((r && r.status) || '?')); return r.json() })
      .then(function (d) {
        if (!d || !d.数值 || !Array.isArray(d.数值.阶段)) throw new Error('形状不对 —— 里面没有 数值.阶段');
        装生成物(d);
      })
      .catch(function (e) { 读错 = String((e && e.message) || e) })
      .then(function () { 在读 = false; if (桥 && 然后) 然后(); 重画() });
  }

  function 数() { return (桥 && 桥.数值) ? 桥.数值 : null }
  /* 这块面板生成页面要不要数值生成物：内建 HUD / 场景 / 选项块要；
     扩展（设置 / CG）与前端页不要。和 模板制作.交付模板 的 要数 同一口径。 */
  function 面板要数(面板) {
    var 类 = String((面板 && 面板.类型) || '');
    return !!类 && 类 !== 'custom' && 类 !== 'frontpage';
  }
  /* 数还没回来就开读，读回后自动重跑 做；返回 true = 现在就能做。 */
  function 等数值再做(做) {
    if (数()) return true;
    if (读错) { 说('读不到数值生成物（prototype/数值常量.json）：' + 读错 + ' —— 状态栏 / 场景 / 选项块都要它'); return false }
    说('正在读数值生成物…');
    载入(做);
    return false;
  }
  function 轴域() { var n = 数(); return (n && n.好感度) ? n.好感度 : null }
  function 墙域() { var n = 数(); return (n && n.心墙) ? n.心墙 : null }
  function 阶段表() { var n = 数(); return (n && Array.isArray(n.阶段)) ? n.阶段 : [] }
  /** 心墙地板表：[{ 好感度起, 值 }]，按 `好感度起` 降序。数据是 `数值常量.地板`。 */
  function 地板表() { var n = 数(); return (n && Array.isArray(n.地板)) ? n.地板 : [] }
  /** 数值门槛：[{ 上限, 需 }]（好感撞到上限时需要发生过对应档的事件）。数据是 `数值常量.门槛`。 */
  function 门槛表() { var n = 数(); return (n && Array.isArray(n.门槛)) ? n.门槛 : [] }
  /* 心墙的下限（0）不单独写死 —— 就是那几档「心墙起」里最小的那个 */
  function 墙底() {
    var w = 墙域(); if (!w) return null;
    if (Array.isArray(w.阶段系数) && w.阶段系数.length) {
      var 底 = null;
      w.阶段系数.forEach(function (x) { if (x && typeof x.心墙起 === 'number' && (底 == null || x.心墙起 < 底)) 底 = x.心墙起 });
      if (底 != null) return 底;
    }
    return null;
  }
  function 阶段名(v) {
    var 表 = 阶段表();
    if (v == null || typeof v !== 'number' || !表.length) return '—';
    for (var i = 0; i < 表.length; i++) {
      var s = 表[i];
      if (s && typeof s.起 === 'number' && typeof s.止 === 'number' && v >= s.起 && v <= s.止) return String(s.名 || '—');
    }
    return '—';
  }
  /* 值 → 条的宽度（百分比）：好感度按 下限~上限 铺满，心墙按 0~上限。 */
  function 轴宽(v, 域) {
    if (v == null || typeof v !== 'number' || !域) return 0;
    var d = Number(域.上限) - Number(域.下限);
    if (!d) return 0;
    return Math.max(0, Math.min(100, Math.round((v - Number(域.下限)) / d * 100)));
  }
  function 墙宽(v, 域) {
    if (v == null || typeof v !== 'number' || !域) return 0;
    var 满 = Number(域.上限); if (!满) return 0;
    return Math.max(0, Math.min(100, Math.round(v / 满 * 100)));
  }
  /* 示例值：只决定「条画多长」，数字本身也取生成物 ——
     好感度取门槛表里最高的那个上限（破壁前会卡住的位置），
     心墙取第一档阶段系数的心墙起。 */
  function 示例轴() {
    var n = 数(); if (!n) return null;
    if (Array.isArray(n.门槛) && n.门槛.length) {
      var 最 = null;
      n.门槛.forEach(function (k) { if (k && typeof k.上限 === 'number' && (最 == null || k.上限 > 最)) 最 = k.上限 });
      if (最 != null) return 最;
    }
    if (n.好感度 && typeof n.好感度.破壁前上限 === 'number') return n.好感度.破壁前上限;
    return null;
  }
  function 示例墙() {
    var w = 墙域(); if (!w) return null;
    if (Array.isArray(w.阶段系数) && w.阶段系数.length && typeof w.阶段系数[0].心墙起 === 'number') return w.阶段系数[0].心墙起;
    return (typeof w.初值 === 'number') ? w.初值 : null;
  }

  /* ------------------------------------------------------------
     卡里的人物：从变量名认（好感度_<人物>）
     ------------------------------------------------------------ */
  function 探测角色() {
    var 果 = [];
    try {
      var 们 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : [];
      们.forEach(function (v) {
        var m = /^好感度_(.+)$/.exec(String((v && v.title) || ''));
        if (m && m[1] && 果.indexOf(m[1]) < 0) 果.push(m[1]);
      });
    } catch (e) {}
    return 果;
  }
  function 预览角色() { var r = 探测角色(); return r[0] || '她' }
  /* 预览用的假变量：照真变量那棵树的样子（组/名），值是上面那两个示例 */
  function 假变量() {
    var 角们 = 探测角色();
    var 用 = 角们.length ? 角们 : [预览角色()];
    var 盒 = {};
    用.forEach(function (角) {
      盒['好感度_' + 角] = 示例轴();
      盒['心墙_' + 角] = 示例墙();
    });
    return { galgame: 盒 };
  }

  /* ------------------------------------------------------------
     组装：把「页面三段」（html / css / js）拼成一张完整页面。
     ------------------------------------------------------------
     所有面板 —— 内建的三个、自定义的、以及从套装包导入的 —— 都走这一条，
     所以「导出套装」拆得出三段、「导入套装」也拼得回去（往返一致）。
     ------------------------------------------------------------ */
  function 组装(名, 组) {
    var g = 组 || {};
    var css = String(g.css || '').trim();
    return app外壳(String(名 || '面板'), (css ? ('<style>' + css + '</style>') : '') + String(g.html || ''), String(g.js || ''));
  }

  /* ============================================================
     模板 1 · 状态栏（HUD）
     ------------------------------------------------------------
     只读变量：好感度条 / 心墙条 / 阶段名 / story_day。
     正文里一个数字都不出现（《数值与吸引力·总表》②⑨）——
     阶段名与条由页面自己按变量算，具体分数只在悬停时浮出。
     ============================================================ */
  function HUD组(p) {
    var 角 = String((p && p.角色) || '').trim();
    var 轴 = 轴域(), 墙 = 墙域();
    var 样轴 = 示例轴(), 样墙 = 示例墙();
    var 名 = 阶段名(样轴);
    var 常 = { 轴域: 轴, 阶段: 阶段表(), 墙域: 墙, 地板: 地板表(), 门槛: 门槛表() };
    var html =
      '<div class="ap gal-hud" id="ap-root">' +
        '<div class="gh-h"><b id="gh-name">' + 逃(角 || '状态') + '</b>' +
          '<span class="gh-stage" id="gh-stage">' + 逃(名) + '</span></div>' +
        '<div class="gh-rel" id="gh-rel"></div>' +
        '<div class="gh-row" id="gh-axis">' +
          '<span class="gh-k">好感度</span>' +
          '<span class="gh-bar"><i id="gh-axis-i" style="width:' + 轴宽(样轴, 轴) + '%"></i></span></div>' +
        '<div class="gh-row" id="gh-wall">' +
          '<span class="gh-k">心墙</span>' +
          '<span class="gh-bar gh-wall"><i id="gh-wall-i" style="width:' + 墙宽(样墙, 墙) + '%"></i></span></div>' +
        '<div class="gh-day" id="gh-day">第 <b id="gh-day-n">—</b> 天</div>' +
      '</div>';
    /* ============================================================
       **脚本正文搬到 `prototype/日常HUD.js`**（B36 · 2026-10-26）
       ------------------------------------------------------------
       内嵌版（导卡即用）和总页版（root 前端）必须**同一份源码**，
       否则迟早漂：改了一边、另一边没改，表现是「卡里对了、总页里不对」。
       ============================================================ */
    var 脚本 = (function () {
      var H = (typeof 日常HUD !== 'undefined' && 日常HUD) ||
        (typeof globalThis !== 'undefined' && globalThis.日常HUD) || null;
      if (!H || typeof H.源码 !== 'function') throw new Error('缺少 日常HUD 模块（prototype/日常HUD.js）');
      return H.源码({ 角: 角, 常: 常 });
    })();
    return { html: html, css: GAL页面CSS, js: 脚本 };
  }
  /* 套上外壳 → 一整张页面（进卡的就是它）。 */
  function HUD页(p) {
    var 角 = String((p && p.角色) || '').trim();
    return 组装(角 ? ('状态栏 · ' + 角) : '状态栏', HUD组(p));
  }

  /* ============================================================
     模板 2 · 场景切换（背景 + BGM）
     ------------------------------------------------------------
     「绑节点」那半边归导图与编译链（P2 素材中心）；这一版是**卡里的
     场景窗**：一排场景按钮，点了换这块面板自己的背景、放 BGM、
     替玩家发那句话。
     聊天窗本身的背景 ElecKoi 不给接口 —— 说明里写清楚，别让人以为坏了。
     ============================================================ */
  function 拆线(行) { return String(行 == null ? '' : 行).split('|').map(function (s) { return String(s).trim() }) }
  function 解析场景(v) {
    return (Array.isArray(v) ? v : []).map(拆线).filter(function (a) { return a[0] || a[1] }).map(function (a) {
      return { 名: a[0] || a[1], 景: a[1] || '', 乐: a[2] || '', 话: a[3] || '' };
    });
  }
  /* ============================================================
     背景值：三种写法都认（2026-10-18 用户反馈①）
     ------------------------------------------------------------
     用户：「一般作者以为『做背景 = 上传一张图片』，现在只能填渐变色」。
       · linear-gradient(...) / 纯色 #112233 —— 原样用（工作室里先看形状）
       · 媒体代号 #B3 —— 生成页面时已经换成真文件路径（见 场景线()）
       · media/xxx.png —— 直接当 url()
     代号没换出文件时**不硬拼**（页面上会是一个坏 url）：退回 none。
     地址进 url() **不带引号** —— 带引号会被 esc() 转成 &#39;，属性里看着像坏的。
     ============================================================ */
  function 是渐变(s) { return /^(linear|radial|conic)-gradient\(/i.test(String(s || '').trim()) }
  function 纯色值(s) { return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(String(s || '').trim()) }
  function 是代号(s) { return /^#[A-Za-z][0-9]{1,4}$/.test(String(s == null ? '' : s).trim()) }
  function 图地址(u) {
    return String(u == null ? '' : u).replace(/[\s'"]/g, '_').replace(/\(/g, '%28').replace(/\)/g, '%29');
  }
  function 背景值(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return 'none';
    if (是渐变(s) || 纯色值(s)) return s;
    if (是代号(s)) return 'none';
    return 'url(' + 图地址(s) + ')';
  }
  /* ============================================================
     场景行 + 「背景」换图（2026-10-18 用户反馈③）
     ------------------------------------------------------------
     一行一个场景；「背景」那一格除了渐变 / 纯色，现在也能是一张图：
     背景写素材代号（#B3，从媒体库复制）或渐变
     （用途 背景_<场景名>，名称撞名就加 _2）→ 这一行的背景值写成
     那个素材的 #代号（没登记成 / 没媒体库时退回 media 文件路径）。
     #代号 只存在套装库里：**生成页面时换成真文件路径** —— 卡里那份
     页面没有 manifest，看见 #B3 只会画出一个坏 url。
     ============================================================ */
  function 模板默认场景() {
    var t = 找模板('gal-scene');
    var 字 = null, 列 = (t && t.字段) || [];
    for (var i = 0; i < 列.length; i++) if (列[i] && 列[i].键 === '场景') { 字 = 列[i]; break }
    return 解析场景(字 ? 字.默认 : []);
  }
  function 场景覆盖(面板id) {
    var 库 = 读库();
    var 全 = (库 && 库.场景图 && typeof 库.场景图 === 'object') ? 库.场景图 : {};
    var 一 = 全[String(面板id || '')];
    return (一 && typeof 一 === 'object' && !Array.isArray(一)) ? 一 : {};
  }
  function 存场景覆盖(面板id, 表) {
    var 库 = 读库();
    if (!库.场景图 || typeof 库.场景图 !== 'object' || Array.isArray(库.场景图)) 库.场景图 = {};
    if (表 && Object.keys(表).length) 库.场景图[String(面板id || '')] = 表;
    else delete 库.场景图[String(面板id || '')];
    return 存库(库);
  }
  function 场景行们(面板) {
    /* B15：场景预览只给一个本地克隆面板塞一行真场景；
       不写 场景覆盖，也不会改到别的场景。 */
    if (面板 && 面板.__第五步场景预览) {
      var 预览行 = 面板.__第五步场景预览;
      return [{
        名: String(预览行.名 == null ? '' : 预览行.名),
        景: String(预览行.景 == null ? '' : 预览行.景),
        乐: 预览行.乐,
        话: 预览行.话,
        文件: String(预览行.文件 || '')
      }];
    }
    var 覆 = 场景覆盖(面板 && 面板.id);
    return 模板默认场景().map(function (s) {
      var o = 覆[s.名];
      if (!o) return { 名: s.名, 景: s.景, 乐: s.乐, 话: s.话, 文件: '' };
      return { 名: s.名, 景: (o.景 == null ? s.景 : String(o.景)), 乐: s.乐, 话: s.话, 文件: String(o.文件 || '') };
    });
  }
  /* 媒体代号 → 真文件（媒体库 manifest 是唯一真源；没读出来就用场景行记下的兜底） */
  function 代号文件(码, 兜底) {
    var k = String(码 || '').trim().toUpperCase(), 出 = '';
    try {
      var 清 = (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单) ? 媒体库.清单 : null;
      var 条们 = (清 && Array.isArray(清.条目)) ? 清.条目 : [];
      for (var i = 0; i < 条们.length; i++) {
        if (条们[i] && String(条们[i].code || '').toUpperCase() === k) { 出 = String(条们[i].文件 || ''); break }
      }
    } catch (e) {}
    return 出 || String(兜底 || '');
  }
  /* 这一行的背景该怎么画：{ 原, 是图, 图 } */
  function 场景行背景(行) {
    var v = String((行 && 行.景) || '').trim();
    if (!v) return { 原: '', 是图: false, 图: '' };
    if (是渐变(v) || 纯色值(v)) return { 原: v, 是图: false, 图: '' };
    var 图 = 是代号(v) ? 代号文件(v, 行 && 行.文件) : v;
    return { 原: v, 是图: !!图, 图: 图 };
  }
  /* 模板里的「一行一个」：代号换成真文件（卡里那份页面没有 manifest） */
  function 场景线(面板) {
    return 场景线_从行(场景行们(面板));
  }
  /* 行 → 「名 | 背景 | BGM | 点了发什么」（#代号换成真文件） */
  function 场景线_从行(行们) {
    return (行们 || []).map(function (r) {
      var b = 场景行背景(r);
      return [r.名, (b.是图 ? b.图 : r.景), r.乐, r.话].join(' | ');
    });
  }
  /* 换模板时把作者传过的背景图按场景名叠上去（素材不跟着模板丢） */
  function 合并场景覆盖(行们, 面板id) {
    var 覆 = 场景覆盖(面板id);
    return (行们 || []).map(function (r) {
      var o = 覆[String(r.名 || '')];
      if (!o || typeof o !== 'object') return r;
      return { 名: r.名, 景: (o.景 == null ? r.景 : String(o.景)), 乐: r.乐, 话: r.话, 文件: String(o.文件 || '') };
    });
  }
  function 场景首景(面板) {
    var 们 = 场景行们(面板);
    return 们.length ? 场景行背景(们[0]) : null;
  }

  function 场景组(p) {
    var 标题 = String((p && p.标题) || '场景').trim() || '场景';
    var 们 = 解析场景(p && p.场景);
    var 首 = 们[0] || null;
    var html =
      '<div class="ap" id="ap-root">' +
        '<div class="ap-t">' + 逃(标题) + '</div>' +
        '<div class="gs-stage" id="gs-stage"' + (首 ? ' style="background-image:' + 逃(背景值(首.景)) + '"' : '') + '></div>' +
        '<div class="gs-row" id="gs-row">' + 们.map(function (s, i) {
          return '<button class="gs-btn' + (i === 0 ? ' on' : '') + '" data-i="' + i + '">' + 逃(s.名) + '</button>';
        }).join('') + '</div>' +
        '<div class="ap-mut" id="gs-hint" style="margin-top:7px">' +
          (们.length ? '点了就切到这个场景' : '还没有场景 —— 上面「场景」那一栏一行一个：名 ｜ 背景 ｜ BGM ｜ 点了发什么') +
        '</div>' +
      '</div>';
    var 脚本 = [
      'const 们 = ' + 内嵌(们) + ';',
      'const 有真接口 = !!(window.ElecKoiReady && typeof window.ElecKoiReady.then === "function");',
      'const 有兼容层 = (typeof window.setVariables === "function") || (typeof window.triggerSlash === "function");',
      'const 预览 = !有真接口 && !有兼容层;',
      '/* 两条路都走（条例第三条）：路 A 原生接口，路 B 卡里嵌的兼容层。 */',
      'async function 发消息(文) {',
      '  if (有真接口) { if (api.input.append) await api.input.append(文); return api.input.send(); }',
      '  if (typeof window.triggerSlash === "function") return window.triggerSlash("/send " + 文);',
      '  return null;',
      '}',
      'function 背景值(v) {',
      '  const s = String(v == null ? "" : v).trim();',
      '  if (!s) return "none";',
      '  if (/^(linear|radial|conic)-gradient\\(/i.test(s)) return s;',
      '  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)) return s;',
      '  if (/^#[A-Za-z][0-9]{1,4}$/.test(s)) return "none";',
      '  return "url(" + s.replace(/[\\s\'"]/g, "_") + ")";',
      '}',
      'function 提(文) { const e = document.getElementById("gs-hint"); if (e) e.textContent = 文; }',
      'function 按钮们() { return Array.from(document.querySelectorAll("[data-i]")); }',
      'function 画(到) {',
      '  const 台 = document.getElementById("gs-stage");',
      '  const s = 们[到];',
      '  if (台 && s) 台.style.backgroundImage = 背景值(s.景);',
      '  按钮们().forEach(function (b) {',
      '    if (Number(b.getAttribute("data-i")) === 到) b.classList.add("on"); else b.classList.remove("on");',
      '  });',
      '}',
      'async function 选(i) {',
      '  const s = 们[i]; if (!s) return;',
      '  画(i);',
      '  try {',
      '    if (s.乐 && 有真接口) await api.audio.play({ url: s.乐, channel: "bgm" });',
      '    if (s.话) await 发消息(s.话);',
      '    提(预览 ? ("已切到「" + s.名 + "」（预览环境：没发消息、没放音乐）") : ("已切到「" + s.名 + "」"));',
      '  } catch (e) { 提("切换失败：" + String((e && e.message) || e)); }',
      '}',
      '按钮们().forEach(function (b) { b.onclick = function () { 选(Number(b.getAttribute("data-i"))); }; });'
    ].join('\n');
    return { html: html, css: GAL页面CSS, js: 脚本 };
  }
  function 场景页(p) {
    var 标题 = String((p && p.标题) || '场景').trim() || '场景';
    return 组装(标题, 场景组(p));
  }

  /* ============================================================
     模板 3 · 选项块
     ------------------------------------------------------------
     最多摆 4 条（《前端交互与设置规范》①：选项 2~4 条竖排）。
     点了：先按「当前值 ± 增量」把变量写成**确定值**，再替玩家发那句话。
     ============================================================ */
  function 选项组(p) {
    var 标题 = String((p && p.标题) || '选择').trim() || '选择';
    var html = '<div class="ap" id="ap-root"><div class="ap-t">' + 逃(标题) + '</div>' +
      '<div id="gc-list"></div><div class="ap-mut" id="gc-hint">请使用剧情界面的本轮选项或自由输入</div></div>';
    var js = [
      'if (!window.ElecKoiReady) {',
      '  const list = document.getElementById("gc-list");',
      '  for (const text of ["接过她递来的伞", "问她要不要一起走", "先看看雨要不要停"]) {',
      '    const button = document.createElement("button"); button.className = "gc-btn"; button.type = "button";',
      '    button.textContent = text; button.disabled = true; list.appendChild(button);',
      '  }',
      '  document.getElementById("gc-hint").textContent = "示例：实际候选由当轮 AI 提供";',
      '}'
    ].join('\n');
    return { html: html, css: GAL页面CSS, js: js };
  }
  function 选项页(p) {
    var 标题 = String((p && p.标题) || '选择').trim() || '选择';
    return 组装(标题, 选项组(p));
  }

  /* ============================================================
     前端页 · 示意图 + 一键导出
     ------------------------------------------------------------
     工作台里跑不了真的前端页（它要 ElecKoi 的接口 + 这张卡的图与素材），
     所以这里放一张**同骨架的示意图**：立绘位 / 对话框 / 选项 / HUD 的
     位置与尺寸跟 《制作模板》§3.1 的五层一致。
     真东西在导出的 ZIP 里 —— 导出走既有的 export-three 路由：
     卡 + galgame-frontend.zip + 导入说明，一次拿齐。
     ============================================================ */
  /* 前端页的「模板内容」＝这张同骨架示意图的 html/css。
     单独抽出来是为了让「⬆ 导入模板 / ⬇ 导出模板」对前端页也成立
     （页面导出成 {html,css,js}，和另外三块同一条路）；真 ZIP 仍走 export-three。 */
  function 前端页组() {
    var 角 = 逃(预览角色());
    var 轴 = 轴域(), 墙 = 墙域();
    var 样轴 = 示例轴(), 样墙 = 示例墙();
    return {
      html: [
        '<div class="gf-mock">',
        '<div class="gf-stage"></div>',
        '<div class="gf-hud">',
        '<div class="gh-h"><b>' + 角 + '</b><span class="gh-stage on">' + 逃(阶段名(样轴)) + '</span></div>',
        '<div class="gh-row"><span class="gh-k">好感度</span><span class="gh-bar"><i style="width:' + 轴宽(样轴, 轴) + '%"></i></span></div>',
        '<div class="gh-row"><span class="gh-k">心墙</span><span class="gh-bar gh-wall"><i style="width:' + 墙宽(样墙, 墙) + '%"></i></span></div>',
        '<div class="gh-day">第 — 天</div>',
        '</div>',
        '<div class="gf-choices">',
        '<div class="gf-c">接过伞，道声谢</div>',
        '<div class="gf-c">摇头：我自己走</div>',
        '<div class="gf-c">问她为什么在这儿</div>',
        '</div>',
        '<div class="gf-dlg"><div class="gf-name">' + 角 + '</div>',
        '<div class="gf-line">……雨下大了，她把手里的伞往你这边偏了偏。</div></div>',
        '</div>'
      ].join(''),
      css: GAL页面CSS,
      js: ''
    };
  }
  function 前端页文档() {
    var 组 = 前端页组();
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<style>html,body{margin:0;height:100%;background:#0c0b10}' + 组.css + '</style></head>' +
      '<body>' + 组.html + '</body></html>';
  }

  /* ============================================================
     套装面板列表：内建四个 + 自定义（动态）
     ------------------------------------------------------------
     用户：「可以自己添加，后面肯定不能只有这么几个面板。」
     所以列表不再写死 —— 内建这四个从模板生成，自定义的存在本机
     （localStorage['eleckoi.gal套装']），顺序也一起存。
     ============================================================ */
  var 库键 = 'eleckoi.gal套装';
  var 套装格式 = 'eleckoi/gal-套装';
  var 套装版本 = 1;

  function 空依赖() { return { 变量: [], 正则: [], 设定库: [] } }

  function 内建面板们() {
    return [
      { id: 'front', 类型: 'frontpage', 名: '前端页', 副: '卡 + 前端 ZIP + 导入说明', 内建: true, 模板: '',
        说明: '整个 galgame 前端（逐字 / 选项 / BGM / HUD / 回看 / 设置）打成 ZIP，和这张卡配套。导出走既有的交付包：卡 JSON + galgame-frontend.zip + 导入说明.md，按当前工程现编；编不了会退回预构建那份并在清单.json 里写明。装的时候记得在 ElecKoi 里「启用」这个前端 —— 只导入不启用，进去还是普通聊天。' },
      { id: 'gal-hud', 类型: 'hud', 名: '状态栏（HUD）', 副: '好感度 / 心墙条 + 阶段名 + story_day', 内建: true, 模板: 'gal-hud',
        说明: '只读变量、不写变量：好感度条、心墙条、阶段名、story_day 全从卡里的变量算出来。阶段名和条宽按生成物里的阶段表与值域算，具体分数只在鼠标停上去时浮出。按总表的口径：正文里一个数字都不出现。' },
      { id: 'gal-scene', 类型: 'scene', 名: '场景切换（背景+BGM）', 副: '点了换场景窗、放 BGM、发一句', 内建: true, 模板: 'gal-scene',
        说明: '一行一个场景：名 ｜ 背景 ｜ BGM ｜ 点了发什么。背景有两种写法：素材代号（#B3 这种，从媒体库「复制」来，需已登记成「背景」用途）、渐变（linear-gradient(...) / 纯色）。标题下面那两个「导入模板 / 导出模板」动的是模板 JSON，不是图片。点了会换这块面板自己的背景、放 BGM、并替玩家发那句话。聊天窗本身的背景 ElecKoi 不给接口，换不了 —— 换的是面板里的场景窗。' },
      { id: 'gal-choice', 类型: 'choice', 名: '选项块', 副: '本轮 AI 生成 3 或 4 项 · 可自由输入', 内建: true, 模板: 'gal-choice',
        说明: '模板只预览本轮候选样式；真实行动在玩家剧情页面提交。',
        依赖: { 变量: [], 正则: [], 设定库: [{ 标题: '应用页 · galgame 选项块', 正文: '正常 Gal 回复给三或四项本轮 AI 候选，单独输出一行闭合的 @@O 协议；自由输入始终作为备选。候选不代表事实，只有玩家真实提交并实际发生的行动才按正式事件信号报告。' }] } }
    ].concat(扩展内建面板());
  }
  /* gal面板扩展.js 提供的两块面板（设置菜单 / CG 图鉴库）；没加载就什么都不加 */
  function 扩展() { try { return (typeof GAL面板扩展 !== 'undefined' && GAL面板扩展) ? GAL面板扩展 : null } catch (e) { return null } }
  function 扩展内建面板() {
    var g = 扩展();
    if (!g || typeof g.内建面板 !== 'function') return [];
    var 出 = [];
    try { 出 = g.内建面板() || [] } catch (e) { return [] }
    return 出.map(function (p) {
      /* 扩展面板是工具的「内建面板」，不是作者自建的自定义面板 ——
         去掉自定义标记，卡片上就不会出现 编辑 / 复制 / 删除 三个按钮。 */
      var q = 抄(p);
      q.自定义 = false; q.内建 = true;
      return q;
    });
  }

  function 读库() {
    var 空 = { 面板: [], 顺序: [] };
    try {
      var s = localStorage.getItem(库键);
      if (!s) return 空;
      var o = JSON.parse(s);
      if (!o || !Array.isArray(o.面板)) return 空;
      var 出 = {
        面板: o.面板.filter(function (x) { return x && x.id && x.页面 && typeof x.页面 === 'object' }),
        顺序: Array.isArray(o.顺序) ? o.顺序 : [],
        /* **布局也要读回来。** 只认 面板/顺序 的话，一存就把别处写进去的
           布局（还有以后加的键）整个丢掉 —— 这类「白名单式读库」踩过好几次。 */
        布局: (o.布局 && typeof o.布局 === 'object' && !Array.isArray(o.布局)) ? o.布局 : {}
      };
      /* 以后新加的键也原样带回去（别让读库变成「只认识今天这几个键」的白名单） */
      Object.keys(o).forEach(function (k) { if (!(k in 出)) 出[k] = o[k] });
      return 出;
    } catch (e) { return 空 }
  }
  function 存库(o) {
    try { localStorage.setItem(库键, JSON.stringify(o)); return true }
    catch (e) { 说('这件面板没存住：' + ((e && e.message) || e)); return false }
  }
  function 自定义对象(行) {
    return { id: String(行.id), 类型: 'custom', 名: String(行.名 || '自定义面板'), 副: String(行.副 || '自定义面板'),
      内建: false, 模板: 'gal-custom', 自定义: true,
      页面: { html: String((行.页面 && 行.页面.html) || ''), css: String((行.页面 && 行.页面.css) || ''), js: String((行.页面 && 行.页面.js) || '') },
      依赖: (行.依赖 && typeof 行.依赖 === 'object') ? 行.依赖 : 空依赖(),
      /* 整套导入带进来的面板（下次整套导入会先清掉它；作者自己建的空着） */
      来源套装: String(行.来源套装 || ''),
      说明: String(行.说明 || '自己写的面板。套用时按同样的机制写进卡里：一条围栏正则 + 可选的一节格式规定。') };
  }
  function 面板们() {
    var 库 = 读库();
    var 全部 = 内建面板们().concat(库.面板.map(自定义对象));
    /* 模板制作 会把两块扩展面板镜像进 库.面板；内建面板已经包含同 id。
       同一 id 只留先出现的（内建那份），避免套装区/交付下拉出现重复卡。 */
    var 见 = {};
    全部 = 全部.filter(function (p) {
      if (!p || p.id == null) return false;
      var k = String(p.id);
      if (见[k]) return false;
      见[k] = 1;
      return true;
    });
    if (库.顺序.length) {
      var 序 = {};
      库.顺序.forEach(function (id, i) { 序[String(id)] = i });
      全部.sort(function (a, b) {
        var x = 序[a.id], y = 序[b.id];
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return x - y;
      });
    }
    return 全部;
  }
  function 找面板(id) {
    var 们 = 面板们();
    for (var i = 0; i < 们.length; i++) if (们[i].id === id) return 们[i];
    return null;
  }
  function 新面板id() { return 'gp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }

  /* ============================================================
     套装包：面板 → { 类型, 名, 参数, 页面:{html,css,js}, 依赖:{…} }
     ------------------------------------------------------------
     内建面板的「页面」直接从模板的 组() 拿（和进卡的那张一模一样）；
     自定义面板本来就是这个形状。所以导出/导入是同一条路，
     往返之后页面不会变样。
     ============================================================ */
  /* ============================================================
     面板模板覆盖（用户 2026-10-18：「可随时换模板」）
     ------------------------------------------------------------
     面板上的「⬆ 导入模板」和套装上的「⬆ 导入套装」都往套装库写一条：
       覆盖[面板id] = { 名, 参数, 页面, 依赖, 时间, 来源 }
     读的时候**整份取用，不和旧模板合并** —— 换模板之后旧模板的页面 /
     参数一个字都不残留；卡片上的「↺ 卸载该模板（回内置）」就是删掉这一条。
     **只换 UI 模板**：素材（媒体库.清单）和演出（STORY.图）都不在这条路上。
     ============================================================ */
  function 全部覆盖() {
    var 库 = 读库();
    return (库 && 库.覆盖 && typeof 库.覆盖 === 'object' && !Array.isArray(库.覆盖)) ? 库.覆盖 : {};
  }
  function 面板覆盖(面板) {
    if (!面板 || !面板.id) return null;
    var 一 = 全部覆盖()[String(面板.id)];
    return (一 && typeof 一 === 'object' && !Array.isArray(一)) ? 一 : null;
  }
  function 存面板覆盖(id, 覆) {
    var 库 = 读库();
    if (!库.覆盖 || typeof 库.覆盖 !== 'object' || Array.isArray(库.覆盖)) 库.覆盖 = {};
    if (覆 && typeof 覆 === 'object') 库.覆盖[String(id)] = 抄(覆);
    else delete 库.覆盖[String(id)];
    return 存库(库);
  }
  function 清面板覆盖(id) {
    var 库 = 读库();
    if (库.覆盖 && 库.覆盖[String(id)]) { delete 库.覆盖[String(id)]; return 存库(库) }
    return false;
  }
  /* ============================================================
     前端页模板轮播（用户 2026-10-18）
     ------------------------------------------------------------
     模板来源 = 内置那份（前端页组）+ 套装库里的 前端模板（作者导入 / 新建）。
     当前用哪一份记在 覆盖.front.模板id（刷新保持）；内置 = 没有覆盖。
     **只换 UI 模板**：素材 / 演出 / 接口一个字节都不动。
     ============================================================ */
  function 页规范(p) {
    p = (p && typeof p === 'object') ? p : {};
    return { html: String(p.html || ''), css: String(p.css || ''), js: String(p.js || '') };
  }
  function 空页(p) {
    var 页 = 页规范(p);
    return !页.html && !页.css && !页.js;
  }
  /* ============================================================
     空白前端页模板（用户 2026-10-18 第四轮）
     ------------------------------------------------------------
     「＋ 新建模板」建出来的那一格没有页面、也不带面板；上传的 JSON 也可能
     没有 面板 字段。这两种都算「空白模板」—— 下面三块（状态栏 / 选项块 /
     场景切换）要一起进「空白模板·未附带面板」占位，不能残留上一套预览。

     **旧模板不能误判**：老数据没有 面板 字段，但页面是实打实的。
     所以判据是「页面为空 + 没带有效面板」—— 页面有内容的一律按老口径
     （不动那三块），绝不能因为缺 面板 就把画面清空。
     ============================================================ */
  function 前端模板空白(项) {
    if (!项 || 项.内置) return false;
    if (!空页(前端模板页(项))) return false;
    return !规范自带面板(项.面板).length;
  }
  function 当前前端项() {
    var 列 = 前端模板们(), id = 前端当前id();
    for (var i = 0; i < 列.length; i++) if (String(列[i].id) === String(id)) return 列[i];
    return 列[0] || null;
  }
  function 当前前端空白() { return 前端模板空白(当前前端项()) }
  /* 套装区下面那三块内建面板（空白模板时要一起进占位） */
  function 是三块内建(id) {
    return ['gal-hud', 'gal-choice', 'gal-scene'].indexOf(String(id || '')) >= 0;
  }
  function 前端模板页(项) {
    if (!项) return { html: '', css: '', js: '' };
    if (项.内置) {
      try { return 页规范(前端页组()) } catch (e) { return { html: '', css: '', js: '' } }
    }
    return 页规范(项.页面);
  }
  /* 前端页是整屏页面：预览外壳必须把 html/body 撑满 iframe，
     否则用户模板里 height:100% 的一层只画到内容高度，下面留一条黑边。 */
  function 前端预览文档(名, 页) {
    var s = 组装(名, 页);
    return String(s).replace('</head>', '<style>html,body{margin:0;height:100%}</style></head>');
  }
  /* 切换时**新建**当前格里的 iframe，而不是改旧 iframe 的 srcdoc ——
     目标格在切换前停在视口外，浏览器不会画它的内容；直接改 srcdoc 再挪进来
     仍然是一片黑（真浏览器截图验过）。新建的 iframe 落进当前格就会画。 */
  function 重建前端帧(活片, 项) {
    if (!活片 || !项) return null;
    var 页 = 前端模板页(项);
    if (空页(页)) return null;
    var 旧 = null;
    try { 旧 = 活片.querySelector('[data-gal-front-pv]') } catch (e) {}
    var 框 = null;
    try { 框 = document.createElement('iframe') } catch (e) { return null }
    if (!框) return null;
    框.className = 'apf-frame gal-front-frame';
    try {
      框.setAttribute('data-gal-front-pv', String(项.id));
      框.setAttribute('sandbox', 'allow-scripts');
      框.setAttribute('style', 'height:340px');
      框.setAttribute('title', String(项.名 || '前端页') + ' 预览');
    } catch (e) {}
    if (旧) {
      try { 旧.remove() } catch (e) {}
    } else {
      /* 从「空模板占位」切到有内容的模板：先把占位框拿掉，否则新 iframe 被挤到 340px 下面 */
      try { 活片.innerHTML = '' } catch (e) {}
    }
    活片.appendChild(框);
    框.srcdoc = 注假数据(前端预览文档(项.名, 页), 假变量());
    return 框;
  }
  /* 前端模板自带的面板（用户 2026-10-18）：
     ------------------------------------------------------------
     换前端页模板时，状态栏 / 选项块 / 场景切换要**跟着一起换** —— 模板
     除了自己那份页面，还能带这三块的面板（页面 + 参数 + 依赖）。
       · 面板 === undefined（老数据 / 没写这条）= 不动那三块
       · 面板 === []                            = 这份模板不带那三块，
                                                  切过来时它们回到自带版
     带头的那几块写进套装库时标 来源='前端模板' + 来源模板=<模板 id>，
     删模板 / 切回内置时只撤这一种来路的覆盖（作者单块导入的不动）。 */
  function 自带面板类(x) {
    var 类 = String((x && x.类型) || '');
    if (类 === 'hud' || 类 === 'choice' || 类 === 'scene') return 类;
    var id = String((x && x.id) || '');
    if (id === 'gal-hud') return 'hud';
    if (id === 'gal-choice') return 'choice';
    if (id === 'gal-scene') return 'scene';
    if (id === 'gal-settings') return 'settings';
    if (id === 'gal-cgdex' || id === 'gal-gallery') return 'gallery';
    return '';
  }
  function 自带面板id(类) {
    if (类 === 'hud') return 'gal-hud';
    if (类 === 'choice') return 'gal-choice';
    if (类 === 'scene') return 'gal-scene';
    if (类 === 'settings') return 'gal-settings';
    if (类 === 'gallery') return 'gal-cgdex';
    return '';
  }
  function 规范自带面板(列) {
    var 出 = [];
    (Array.isArray(列) ? 列 : []).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var 类 = 自带面板类(x);
      if (!类) return;
      if (出.some(function (y) { return y.类型 === 类 })) return;
      出.push({
        类型: 类, 名: String(x.名 || ''),
        页面: 页规范(x.页面),
        参数: (x.参数 && typeof x.参数 === 'object') ? 抄(x.参数) : {},
        依赖: 项依赖(x)
      });
    });
    return 出;
  }
  function 前端模板们() {
    var 库 = 读库();
    var 出 = [{ id: 'builtin', 名: '内置前端页', 内置: true, 页面: 前端模板页({ 内置: true }), 参数: {}, 依赖: 空依赖(), 面板: [], 时间: 0, 来源: '内置' }];
    (Array.isArray(库.前端模板) ? 库.前端模板 : []).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var id = String(x.id || '');
      if (!id || 出.some(function (y) { return y.id === id })) return;
      出.push({
        id: id, 名: String(x.名 || '前端模板'), 页面: 页规范(x.页面),
        参数: (x.参数 && typeof x.参数 === 'object') ? 抄(x.参数) : {},
        依赖: (x.依赖 && typeof x.依赖 === 'object') ? 抄(x.依赖) : 空依赖(),
        /* 老模板没有 面板 这条：留 undefined = 「别动别的三块」 */
        面板: Array.isArray(x.面板) ? 规范自带面板(x.面板) : undefined,
        时间: Number(x.时间) || 0, 来源: String(x.来源 || ''), 内置: false
      });
    });
    /* 卡上那份覆盖如果不在列表里（旧的单面板导入 / 整套导入），也当成一格 ——
       否则轮播里找不到「现在用的是哪一份」。 */
    var 覆 = 全部覆盖()['front'];
    if (覆 && typeof 覆 === 'object') {
      var 覆id = String(覆.模板id || '');
      if (!覆id) {
        var 覆页 = 覆页面(覆);
        if (覆页) 出.push({ id: '__当前', 名: String(覆.名 || '当前模板'), 页面: 覆页,
          参数: (覆.参数 && typeof 覆.参数 === 'object') ? 抄(覆.参数) : {},
          依赖: (覆.依赖 && typeof 覆.依赖 === 'object') ? 抄(覆.依赖) : 空依赖(),
          面板: Array.isArray(覆.面板) ? 规范自带面板(覆.面板) : undefined,
          时间: Number(覆.时间) || 0, 来源: String(覆.来源 || ''), 内置: false, 当前: true });
      } else if (!出.some(function (y) { return y.id === 覆id })) {
        出.push({ id: 覆id, 名: String(覆.名 || '当前模板'), 页面: 页规范(覆.页面),
          参数: (覆.参数 && typeof 覆.参数 === 'object') ? 抄(覆.参数) : {},
          依赖: (覆.依赖 && typeof 覆.依赖 === 'object') ? 抄(覆.依赖) : 空依赖(),
          面板: Array.isArray(覆.面板) ? 规范自带面板(覆.面板) : undefined,
          时间: Number(覆.时间) || 0, 来源: String(覆.来源 || ''), 内置: false, 当前: true });
      }
    }
    return 出;
  }
  function 前端当前id() {
    var 覆 = 全部覆盖()['front'];
    if (覆 && typeof 覆 === 'object') {
      if (覆.模板id) return String(覆.模板id);
      /* 老覆盖没有 模板id：有页面就当成「当前」那一格；
         页面是空的就回到内置（面板组也是这么回退的，别让轮播和预览对不上）。 */
      return 覆页面(覆) ? '__当前' : 'builtin';
    }
    var 库 = 读库();
    return String(库.前端当前 || 'builtin');
  }
  function 前端当前下标(们) {
    var 列 = 们 || 前端模板们();
    var id = 前端当前id();
    for (var i = 0; i < 列.length; i++) if (String(列[i].id) === id) return i;
    return 0;
  }
  /* 前端页现在是不是「装载着」一份模板（不是内置那一版）。
     **判据只有一个**：当前模板不是 builtin。覆盖对象存在但页面是空的
     （老数据 / 空模板）不算装载 —— 那和 前端当前id() 的回退口径一致，
     否则按钮说「已装载」、预览却是内置页。 */
  function 前端已装载() {
    try { return String(前端当前id()) !== 'builtin' } catch (e) { return false }
  }
  /* 把一份前端模板定为「现在用的这份」。
     **换模板 = 连同它自带的三块一起换**（用户 2026-10-18）：
     写覆盖之后接着调 套用自带面板；真的换了哪几块记在 界面.换过 里，
     画分区 / 更新三块卡 拿它打 0.26s 的切换动画。 */
  function 存前端当前(id, 选项) {
    var 选 = (选项 && typeof 选项 === 'object') ? 选项 : {};
    var 只记 = 选.只记 === true;   /* 只记「现在是这一份」，不把自带三块再套一遍 */
    var 列 = 前端模板们(), 项 = null;
    for (var i = 0; i < 列.length; i++) if (String(列[i].id) === String(id)) { 项 = 列[i]; break }
    if (!项) return false;
    var 旧id = 前端当前id();   /* 换过去之前，先记住现在用的是哪一份（布局快照按它存） */
    var 库 = 读库();
    if (!库.覆盖 || typeof 库.覆盖 !== 'object' || Array.isArray(库.覆盖)) 库.覆盖 = {};
    if (项.内置) {
      delete 库.覆盖.front;
      库.前端当前 = 'builtin';
    } else {
      库.覆盖.front = {
        名: 项.名, 参数: 抄(项.参数 || {}), 页面: 页规范(项.页面),
        依赖: 抄(项.依赖 || 空依赖()),
        面板: (Array.isArray(项.面板) ? 抄(项.面板) : undefined),
        时间: Date.now(),
        来源: 项.来源 || '前端模板', 模板id: 项.id
      };
      库.前端当前 = 项.id;
    }
    var 好 = 存库(库);
    if (!好) return false;
    if (只记) return true;
    /* **装载 / 切换前端页 = 界面调整一起换**（用户 2026-10-18 第四轮）：
       先把旧模板当前的布局记下来，再把新模板自己那份套进界面调整。
       没有快照的模板不套 —— 保持现状，绝不清空 / 重置。 */
    if (String(旧id) !== String(项.id)) {
      存前端布局快照(旧id);
      套用前端布局快照(项.id);
    }
    var 动 = 套用自带面板(项);
    if (动.length) 界面.换过 = { 模板: String(项.id || ''), 名: String(项.名 || ''), 面板: 动, 时间: Date.now() };
    return true;
  }
  /* 模板自带的三块 → 套装库覆盖。
     返回真的换掉的那几块面板 id（轮播切换后要拿它播动画 / 更新卡面）。 */
  function 套用自带面板(项) {
    var 动 = [];
    if (!项 || 项.内置) {
      /* 内置 = 那三块回到工具自带版（只撤「从前端模板来」的覆盖） */
      var 库0 = 读库(), 撤0 = false;
      if (库0.覆盖 && typeof 库0.覆盖 === 'object') {
        ['gal-hud', 'gal-choice', 'gal-scene'].forEach(function (pid) {
          var 覆 = 库0.覆盖[pid];
          if (覆 && typeof 覆 === 'object' && String(覆.来源 || '') === '前端模板') { delete 库0.覆盖[pid]; 撤0 = true; 动.push(pid) }
        });
      }
      if (撤0) 存库(库0);
      return 动;
    }
    /* 空白模板（新建的那一格 / 没有附带面板）：三块面板**不进也不清** ——
       画面按「空白模板·未附带面板」占位显示；原来的覆盖留着，
       切回带面板的模板时直接恢复（用户 2026-10-18 第四轮）。 */
    if (前端模板空白(项)) return 动;
    var 列 = Array.isArray(项.面板) ? 项.面板 : null;
    if (!列) return 动;   /* 老模板：没带面板信息，别动别的三块 */
    var 有 = {};
    列.forEach(function (板) {
      var pid = 自带面板id(板.类型);
      var 面板 = pid ? 找面板(pid) : null;
      if (!面板) return;
      var 页 = 页规范(板.页面);
      if (空页(页)) return;   /* 自带的这块是空的：回自带版（下面统一撤） */
      有[pid] = true;
      var 好 = 存面板覆盖(pid, {
        名: String(板.名 || (面板.名 + ' · 随前端页')),
        参数: 抄(板.参数 || {}), 页面: 页, 依赖: 抄(板.依赖 || 空依赖()),
        时间: Date.now(), 来源: '前端模板', 来源模板: String(项.id || '')
      });
      if (好) 动.push(pid);
    });
    /* 模板明确说不带的那几块：回自带版（只撤「从前端模板来」的覆盖） */
    var 库 = 读库(), 撤 = false;
    if (库.覆盖 && typeof 库.覆盖 === 'object') {
      ['gal-hud', 'gal-choice', 'gal-scene'].forEach(function (pid) {
        if (有[pid]) return;
        var 覆 = 库.覆盖[pid];
        if (覆 && typeof 覆 === 'object' && String(覆.来源 || '') === '前端模板') { delete 库.覆盖[pid]; 撤 = true; 动.push(pid) }
      });
    }
    if (撤) 存库(库);
    return 动;
  }
  function 加前端模板(名, 页, 参数, 依赖, 来源, 面板们) {
    var 库 = 读库();
    if (!Array.isArray(库.前端模板)) 库.前端模板 = [];
    var 名2 = String(名 || '').trim() || '前端模板';
    var 页2 = 页规范(页);
    /* 带了 面板们 才写进模板（undefined = 老调用方，不写这条键）；
       新模板一律写数组 —— 空数组 = 「这份模板不带那三块」。 */
    var 带 = (面板们 === undefined) ? undefined : 规范自带面板(面板们);
    var 已有 = null;
    for (var i = 0; i < 库.前端模板.length; i++) {
      var x = 库.前端模板[i];
      if (x && String(x.名 || '') === 名2) { 已有 = x; break }
    }
    if (已有) {
      已有.页面 = 页2;
      已有.参数 = (参数 && typeof 参数 === 'object') ? 抄(参数) : (已有.参数 || {});
      已有.依赖 = (依赖 && typeof 依赖 === 'object') ? 抄(依赖) : (已有.依赖 || 空依赖());
      if (带 !== undefined) 已有.面板 = 带;
      已有.时间 = Date.now();
      已有.来源 = String(来源 || 已有.来源 || '');
      存库(库);
      return 已有;
    }
    var id = 'gf' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    var 已 = {};
    库.前端模板.forEach(function (y) { if (y && y.id) 已[String(y.id)] = 1 });
    while (已[id]) id = 'gf' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    var 项 = { id: id, 名: 名2, 页面: 页2,
      参数: (参数 && typeof 参数 === 'object') ? 抄(参数) : {},
      依赖: (依赖 && typeof 依赖 === 'object') ? 抄(依赖) : 空依赖(),
      面板: (带 === undefined ? [] : 带),
      时间: Date.now(), 来源: String(来源 || '') };
    库.前端模板.push(项);
    存库(库);
    return 项;
  }
  function 删前端模板(id) {
    var 库 = 读库(), 有 = false;
    库.前端模板 = (Array.isArray(库.前端模板) ? 库.前端模板 : []).filter(function (x) {
      if (x && String(x.id) === String(id)) { 有 = true; return false }
      return true;
    });
    if (!有) return false;
    if (String(库.前端当前 || '') === String(id)) 库.前端当前 = 'builtin';
    if (库.覆盖 && String((库.覆盖.front || {}).模板id || '') === String(id)) delete 库.覆盖.front;
    var 好 = 存库(库);
    /* 模板没了，它那份布局快照也别留着 */
    if (好) 删前端布局快照(id);
    return 好;
  }
  /* 「🗑 删除整个模板」（用户 2026-10-18）：
     删这份前端模板 + 它自带的三块面板模板；当前用的就是它 → 退回内置。
     删之前问一句；媒体素材 / 演出数据 / 卡里的变量一个都不动。 */
  function 删整个前端模板(id) {
    var 列 = 前端模板们(), 项 = null;
    for (var i = 0; i < 列.length; i++) if (String(列[i].id) === String(id)) { 项 = 列[i]; break }
    if (!项) { 说('没有这份前端页模板'); return false }
    if (项.内置) { 说('内置前端页删不掉 —— 它是工具自带的那一版'); return false }
    var C = String.fromCharCode(10);
    var 话 = '删除整个前端页模板「' + 项.名 + '」？' + C + C +
      '它自带的面板模板（状态栏 / 选项块 / 场景切换）也会一起删掉；' + C +
      '如果当前用的就是这一份，会退回内置前端页。' + C +
      '媒体素材、演出数据、卡里的变量一个都不动。';
    /* 用户 2026-10-19：ElecKoi 里原生 confirm 不弹/直接被拦，改成「点两次」确认（见点击处理）。 */
    var 库 = 读库(), 撤 = [], 是当前 = (String(库.前端当前 || '') === String(项.id));
    if (库.覆盖 && typeof 库.覆盖 === 'object') {
      ['gal-hud', 'gal-choice', 'gal-scene'].forEach(function (pid) {
        var 覆 = 库.覆盖[pid];
        if (覆 && typeof 覆 === 'object' && String(覆.来源模板 || '') === String(项.id)) { delete 库.覆盖[pid]; 撤.push(pid) }
      });
      if (库.覆盖.front && String(库.覆盖.front.模板id || '') === String(项.id)) { delete 库.覆盖.front; 是当前 = true }
    }
    库.前端模板 = (Array.isArray(库.前端模板) ? 库.前端模板 : []).filter(function (x) { return !(x && String(x.id) === String(项.id)) });
    if (是当前 || !String(库.前端当前 || '')) 库.前端当前 = 'builtin';
    存库(库);
    删前端布局快照(项.id);
    /* 退回内置时也把内置那份布局恢复回来（有快照才套，没有就保持现状） */
    if (是当前) 套用前端布局快照('builtin');
    说('删了整个模板「' + 项.名 + '」' + (撤.length ? ('，它自带的面板也一起删了（' + 撤.join('、') + '）') : '') +
      (是当前 ? ' —— 已退回内置前端页' : ''));
    重画();
    return true;
  }
  function 更新前端轮播(下, 列, 锚) {
    var 车 = null;
    try { if (锚 && 锚.closest) 车 = 锚.closest('[data-gal-front-carousel]') } catch (e) {}
    if (!车) { try { 车 = document.querySelector('[data-gal-front-carousel="1"]') } catch (e) {} }
    if (!车 || !车.querySelector) { 重画(); return false }
    try {
      var 位移 = 'translateX(-' + (下 * 100) + '%)';
      var 轨 = 车.querySelector('[data-gal-front-track="1"]');
      if (轨 && 轨.style) 轨.style.transform = 位移;
      if (轨 && 轨.setAttribute) { try { 轨.setAttribute('style', 'transform:' + 位移) } catch (e) {} }
      var 片们 = 车.querySelectorAll('[data-gal-front-slide]') || [];
      for (var i = 0; i < 片们.length; i++) {
        var 活 = (i === 下);
        try { 片们[i].setAttribute('data-gal-front-active', 活 ? '1' : '0') } catch (e) {}
        try { 片们[i].setAttribute('aria-hidden', 活 ? 'false' : 'true') } catch (e) {}
        if (片们[i].classList) { if (活) 片们[i].classList.add('on'); else 片们[i].classList.remove('on') }
      }
      var 点们 = 车.querySelectorAll('[data-gal-front-dot]') || [];
      for (var j = 0; j < 点们.length; j++) {
        var 亮 = (j === 下);
        try { 点们[j].setAttribute('aria-current', 亮 ? 'true' : 'false') } catch (e) {}
        if (点们[j].classList) { if (亮) 点们[j].classList.add('on'); else 点们[j].classList.remove('on') }
      }
      var 计 = 车.querySelector('[data-gal-front-count]');
      if (计) 计.textContent = (下 + 1) + ' / ' + 列.length;
      if (车.setAttribute) 车.setAttribute('data-gal-front-idx', String(下));
      var 卡 = null;
      try { 卡 = 车.closest('[data-gal-suite-card]') } catch (e) {}
      var 名 = 卡 ? 卡.querySelector('[data-gal-front-name]') : null;
      if (名) 名.textContent = String(列[下].名 || '前端模板');
      var 记 = 卡 ? 卡.querySelector('[data-gal-tpl-mark="front"]') : null;
      if (记) {
        var 记b = 记.querySelector('b');
        if (记b) 记b.textContent = 列[下].内置 ? '内置前端页' : String(列[下].名 || '前端模板');
        if (记.style) 记.style.display = 列[下].内置 ? 'none' : '';
      }
      /* 卸载按钮在原地跟着变（不整页重画）：内置时 disabled、文字是常态；装载着时可点 */
      var 卸钮 = 卡 ? 卡.querySelector('[data-gal-unload="front"]') : null;
      if (卸钮) {
        try {
          if (列[下].内置) { if (卸钮.setAttribute) 卸钮.setAttribute('disabled', '') }
          else { if (卸钮.removeAttribute) 卸钮.removeAttribute('disabled') }
          if (卸钮.textContent != null) 卸钮.textContent = 卸载按钮字('front', true);
          if (卸钮.className != null) 卸钮.className = 'rbtn tiny gal-unload' + (卸载确认中('front') ? ' armed' : '');
        } catch (e) {}
      }
      var 活片 = null;
      try { 活片 = 车.querySelector('[data-gal-front-slide="' + String(列[下].id) + '"]') } catch (e) {}
      if (!活片) {
        var 片们2 = 车.querySelectorAll('[data-gal-front-slide]') || [];
        if (片们2[下]) 活片 = 片们2[下];
      }
      if (活片) 重建前端帧(活片, 列[下]);
    } catch (e) {}
    return true;
  }
  /* 换前端页时把三块附属卡拉进同一拍（用户 2026-10-18）：
     ① 面板内容已经由 存前端当前 → 套用自带面板 写进套装库；
     ② 这里只做「眼前这一屏」：更新三块卡的预览与模板标记，并打
        0.26s 的切换动画（和前端页轨道同一条时间轴）。
     整页重画时动画标记也在（见 画面板卡 的 data-gal-swap）。 */
  function 更新三块卡(项) {
    var 动 = (界面.换过 && Array.isArray(界面.换过.面板)) ? 界面.换过.面板 : [];
    try {
      var 空 = 前端模板空白(项);
      /* 页面上可能不止一屏（测试探针 / 旧页面还在 DOM 里）—— **全都更新**。
         只取第一个匹配的话，命中的可能是另一屏的旧卡，眼前这屏反而不动。 */
      var 卡们 = [];
      try { 卡们 = document.querySelectorAll('[data-gal-suite-card]') || [] } catch (e) { 卡们 = [] }
      for (var c = 0; c < 卡们.length; c++) {
        var 卡 = 卡们[c];
        var pid = '';
        try { pid = String(卡.getAttribute('data-gal-suite-card') || '') } catch (e) { pid = '' }
        if (!pid) continue;
        var 是动 = 动.indexOf(pid) >= 0;
        var 是三 = 是三块内建(pid);
        /* 空白模板：三块建卡不管这次有没有换自带面板，都要跟着进 / 出占位 */
        if (!是动 && !是三) continue;
        if (是动 && 卡.setAttribute) {
          try { 卡.setAttribute('data-gal-swap', '1') } catch (e) {}
          try { 卡.setAttribute('data-gal-swap-from', String((项 && 项.id) || '')) } catch (e) {}
        }
        if (是动) {
          try {
            var 类 = String(卡.className || '').replace(/\s*gal-suite-swap/g, '');
            卡.className = (类 ? (类 + ' ') : '') + 'gal-suite-swap';
          } catch (e) {}
        }
        /* 三块建卡：进 / 出「空白模板·未附带面板」占位（CSS 靠 data-gal-blank 切显示）。
           进占位时把旧预览的 srcdoc 清掉 —— 不能残留在后端。 */
        if (是三) {
          try { if (卡.setAttribute) 卡.setAttribute('data-gal-blank', 空 ? '1' : '0') } catch (e) {}
          if (空) {
            var 旧框 = null;
            try { 旧框 = 卡.querySelector ? 卡.querySelector('[data-gal-pv="' + pid + '"]') : null } catch (e) {}
            if (旧框) { try { 旧框.srcdoc = '' } catch (e) {} }
          }
        }
        /* 卡片上那条「模板：…」跟着换名字 / 亮起来 */
        try {
          var 面板 = 找面板(pid);
          var 覆 = 面板 ? 面板覆盖(面板) : null;
          var 记 = 卡.querySelector ? 卡.querySelector('[data-gal-tpl-mark="' + pid + '"]') : null;
          if (记) {
            if (记.style) 记.style.display = 覆 ? '' : 'none';
            var b = 记.querySelector ? 记.querySelector('b') : null;
            if (b) b.textContent = 覆 ? String(覆.名 || '导入的模板') : '内置前端页的面板';
          }
          var 卸钮 = 卡.querySelector ? 卡.querySelector('[data-gal-unload="' + pid + '"]') : null;
          if (卸钮) {
            try {
              if (覆) { if (卸钮.removeAttribute) 卸钮.removeAttribute('disabled') }
              else { if (卸钮.setAttribute) 卸钮.setAttribute('disabled', '') }
              if (卸钮.textContent != null) 卸钮.textContent = 卸载按钮字(pid, false);
              if (卸钮.className != null) 卸钮.className = 'rbtn tiny gal-unload' + (卸载确认中(pid) ? ' armed' : '');
            } catch (e) {}
          }
        } catch (e) {}
      }
      /* 三块卡的 iframe 内容当场换掉（不整页重画，轮播那边不会跳回第一格） */
      画预览们();
    } catch (e) {}
    return 动;
  }
  /* 用户 2026-10-19：轮播切模板不整页重画（要留动画），但工具栏按钮必须跟着换——
     否则停在「内置」时禁用着的「删除整个模板」切到自定义模板后还是禁用的，得刷新才亮。 */
  function 刷新前端工具栏(项) {
    try {
      var 内置 = !!(项 && 项.内置);
      var 删 = document.querySelector('[data-gal-front-del]');
      if (删) {
        if (内置) 删.setAttribute('disabled', ''); else 删.removeAttribute('disabled');
        if (删.classList) 删.classList.remove('armed');
        删.setAttribute('title', 内置 ? '内置前端页删不掉 —— 它是工具自带的那一版' : '删除整个模板：这份前端页 + 它自带的状态栏 / 选项块 / 场景切换（要点两次确认）');
        删.textContent = '🗑 删除整个模板';
      }
      var 名 = document.querySelector('[data-gal-front-name]');
      if (名 && 项) 名.textContent = String(项.名 || '前端模板');
      var 记 = document.querySelector('[data-gal-tpl-mark="front"]');
      if (记) {
        var 覆2 = 面板覆盖(找面板('front'));
        if (记.style) 记.style.display = 覆2 ? '' : 'none';
        var b2 = 记.querySelector ? 记.querySelector('b') : null;
        if (b2 && 覆2) b2.textContent = String(覆2.名 || '导入的模板');
      }
    } catch (eT) {}
  }
  function 切前端模板(步, 锚) {
    var 列 = 前端模板们();
    if (列.length <= 1) return false;
    var 当 = 前端当前下标(列);
    var 到 = (当 + (Number(步) || 0) + 列.length) % 列.length;
    if (到 === 当) return false;
    if (!存前端当前(列[到].id)) return false;
    更新前端轮播(到, 列, 锚);
    更新三块卡(列[到]);
    界面.删待 = null;
    刷新前端工具栏(列[到]);
    同步第五步预览选择器();
    刷新第五步预览(true);
    return true;
  }
  /* 覆盖里的那份页面有没有真内容（前端页导出的包页面本来就是空的，不算「换了页面」） */
  function 覆页面(覆) {
    var p = (覆 && 覆.页面) || null;
    if (!p || typeof p !== 'object') return null;
    var html = String(p.html || ''), css = String(p.css || ''), js = String(p.js || '');
    if (!html && !css && !js) return null;
    return { html: html, css: css, js: js };
  }
  function 抄进(目标, 源) {
    if (!源 || typeof 源 !== 'object') return 目标;
    Object.keys(源).forEach(function (k) {
      try { 目标[k] = 抄(源[k]) } catch (e) { 目标[k] = 源[k] }
    });
    return 目标;
  }
  function 面板参数(面板) {
    if (!面板) return {};
    if (面板.类型 === 'frontpage') return {};
    var 覆 = 面板覆盖(面板);
    /* 扩展面板（设置菜单 / CG 图鉴库）的 类型 也是 custom，但参数真源在
       模板制作 的 模板们；必须先于 custom 分支处理，否则导出包只剩「标题」，
       跨工程导入后参数全丢（2026-11-21 定向复验）。 */
    var 扩 = 扩展();
    if (扩 && typeof 扩.是扩展面板 === 'function' && 扩.是扩展面板(面板)) {
      var 扩参 = { 标题: String(面板.名 || '') };
      if (面板.参数 && typeof 面板.参数 === 'object') 抄进(扩参, 面板.参数);
      if (覆 && 覆.参数 && typeof 覆.参数 === 'object') 抄进(扩参, 覆.参数);
      return 扩参;
    }
    if (面板.类型 === 'custom') {
      var 自 = { 标题: 面板.名 };
      if (覆 && 覆.参数 && typeof 覆.参数 === 'object') 抄进(自, 覆.参数);
      return 自;
    }
    var p = 默认参数(面板.模板, 预览角色());
    if (覆 && 覆.参数 && typeof 覆.参数 === 'object') {
      抄进(p, 覆.参数);
      /* 场景这一块：换模板只换「行」；作者传过的背景图仍按场景名挂在
         套装库的 场景图 里（换回来 / 同名场景照样生效），素材一个都不删。 */
      if (面板.类型 === 'scene' && Array.isArray(p.场景)) {
        p.场景 = 场景线_从行(合并场景覆盖(解析场景(p.场景), 面板.id));
      }
    }
    /* 只有第五步克隆面板带这一行；只改本次预览的参数，不写场景覆盖。 */
    if (面板.类型 === 'scene' && 面板.__第五步场景预览) {
      p.场景 = 场景线_从行(场景行们(面板));
    }
    return p;
  }
  function 面板组(面板) {
    if (!面板) throw new Error('面板不存在');
    /* 换过模板的一律用覆盖里那份（整份，不合并）—— 旧模板内容不会残留 */
    var 覆 = 面板覆盖(面板);
    var 页 = 覆页面(覆);
    if (页) {
      if (面板.id === "gal-choice" && 页.html.includes('id="gc-list"') &&
          页.js.includes('await 写变量(盒);') &&
          页.js.trimEnd().endsWith('键们().forEach(function (b) { b.onclick = function () { 选(Number(b.getAttribute("data-i"))); }; });'))
        return 选项组(覆.参数);
      return 页;
    }
    /* 前端页：作者在轮播里选的那份（含「空模板」）就是这一块的脸；
       没有覆盖 / 老套装覆盖没有 模板id 时才回到内置示意图。 */
    if (面板.类型 === 'frontpage') {
      if (覆 && 覆.模板id) return 页规范(覆.页面);
      return 前端页组();
    }
    var 扩组 = 扩展();
    /* 扩展面板仍是 custom 类型，但页面要按当前模板参数现算；
       先于 custom 分支返回，避免参数改了、页面还是建面板时的旧那份。 */
    if (扩组 && typeof 扩组.是扩展面板 === 'function' && 扩组.是扩展面板(面板)) {
      if (typeof 扩组.面板组 === 'function') return 扩组.面板组(面板);
      if (面板.页面 && (面板.页面.html || 面板.页面.css || 面板.页面.js)) return 页规范(面板.页面);
      return { html: '', css: '', js: '' };
    }
    if (面板.类型 === 'custom') return 抄(面板.页面);
    if (!数()) throw new Error('数值生成物还没读回来（刷新一次，或者跑一遍 tools/生成数值常量.mjs）');
    var p = 面板参数(面板);
    if (面板.类型 === 'hud') return HUD组(p);
    if (面板.类型 === 'scene') return 场景组(p);
    if (面板.类型 === 'choice') return 选项组(p);
    throw new Error('这个面板没有页面生成器：' + 面板.类型);
  }
  function 面板页面(面板) {
    var g = 面板组(面板);
    return { html: String(g.html || ''), css: String(g.css || ''), js: String(g.js || '') };
  }
  function 面板依赖(面板) {
    if (!面板) return 空依赖();
    var 覆 = 面板覆盖(面板);
    if (覆 && 覆.依赖 && typeof 覆.依赖 === 'object') {
      var 覆依 = 覆.依赖;
      return { 变量: 抄(覆依.变量 || []), 正则: 抄(覆依.正则 || []), 设定库: 抄(覆依.设定库 || []) };
    }
    var 扩依 = 扩展();
    if (扩依 && typeof 扩依.是扩展面板 === 'function' && 扩依.是扩展面板(面板)) {
      if (typeof 扩依.面板依赖 === 'function') return 扩依.面板依赖(面板);
      var 扩d = 面板.依赖 || 空依赖();
      return { 变量: 抄(扩d.变量 || []), 正则: 抄(扩d.正则 || []), 设定库: 抄(扩d.设定库 || []) };
    }
    if (面板.类型 === 'frontpage') return 空依赖();
    if (面板.类型 === 'custom') {
      var d = 面板.依赖 || 空依赖();
      return { 变量: 抄(d.变量 || []), 正则: 抄(d.正则 || []), 设定库: 抄(d.设定库 || []) };
    }
    var 变 = [];
    if (面板.类型 === 'hud' && 数()) {
      var 角 = String((面板参数(面板).角色) || '').trim() || 预览角色();
      var 轴 = 轴域(), 墙 = 墙域(), 寻常 = null;
      阶段表().forEach(function (s) { if (s && s.名 === '寻常') 寻常 = s });
      变.push({ 名: '好感度_' + 角, 类型: 'number',
        默认: 寻常 ? Math.round((Number(寻常.起) + Number(寻常.止)) / 2) : '',
        最小: 轴 ? 轴.下限 : null, 最大: 轴 ? 轴.上限 : null,
        说明: 'HUD 好感度：' + 角 + ' 对玩家的好感连续值（阶段名由它算）' });
      变.push({ 名: '心墙_' + 角, 类型: 'number',
        默认: 墙 ? 墙.初值 : '', 最小: 墙底(), 最大: 墙 ? 墙.上限 : null,
        说明: 'HUD 心墙：' + 角 + ' 的心防值（到下限就是破壁）' });
    }
    var 词 = [];
    var t = 找模板(面板.模板);
    var 格 = (t && typeof t.格式 === 'function') ? t.格式(面板参数(面板)) : null;
    if (格 && String(格.格式正文 || '').trim()) {
      词.push({ 标题: String(格.格式标题 || ('应用页 · ' + 面板.名)), 正文: String(格.格式正文) });
    }
    return { 变量: 变, 正则: [], 设定库: 词 };
  }
  function 面板到包项(面板) {
    return { id: String(面板.id), 类型: 面板.类型, 名: 面板.名, 参数: 面板参数(面板), 页面: 面板页面(面板), 依赖: 面板依赖(面板) };
  }
  /* ============================================================
     接口清单条（用户 2026-10-18）
     ------------------------------------------------------------
     「各面板装载时会接哪些接口」那一条横条，和「✓ 装载」真正去建的
     那些接口，**都从这一组函数算**（单一真源：不然清单说一套、装载做一套，
     作者永远对不上）。
       · 面板接口要点()   —— 一块面板要用的变量 / 正则 / 媒体代号
       · 面板接口清单()   —— 按卡面分组（正则规则 id / 变量名 / 媒体代号 /
                             格式词条 / HUD 配置 / 选项数量上限 / 场景表）
       · 接装载接口()     —— 真的去接：只补缺的，已有的一个字都不改
     ============================================================ */
  function 媒体api() {
    try { return (typeof 媒体清单 !== 'undefined' && 媒体清单) ? 媒体清单 : null } catch (e) { return null }
  }
  function 媒体清单现在() {
    try { return (typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单) ? 媒体库.清单 : null } catch (e) { return null }
  }
  /* 从任意文本里抽媒体代号（媒体清单.js 的 提取引用 是唯一真源；没加载时兜底正则） */
  function 抽媒体(文) {
    var s = String(文 == null ? '' : 文);
    var api = 媒体api();
    if (api && typeof api.提取引用 === 'function') {
      try {
        var r = api.提取引用(s) || {};
        return { 引用: (r.引用 || []).slice(), 停止: (r.停止 || []).slice() };
      } catch (e) {}
    }
    /* 兜底也走唯一真源 */
    if (typeof 媒体规范 !== 'undefined' && 媒体规范 && typeof 媒体规范.提取引用 === 'function') return 媒体规范.提取引用(s);
    return { 引用: [], 停止: [] };
  }
  function 页媒体(页, 参数) {
    var s = [String((页 && 页.html) || ''), String((页 && 页.css) || ''), String((页 && 页.js) || '')].join(String.fromCharCode(10));
    try { if (参数 && typeof 参数 === 'object') s += String.fromCharCode(10) + JSON.stringify(参数) } catch (e) {}
    return 抽媒体(s);
  }
  function 媒体规则id们(码们, 停们) {
    var 出 = { ids: [], 未登记: [] };
    var api = 媒体api(), 清 = 媒体清单现在();
    if (api && typeof api.生成媒体规则 === 'function' && 清 && Array.isArray(清.条目) && 清.条目.length) {
      try {
        var r = api.生成媒体规则(清, { 引用: 码们 || [], 停止: 停们 || [] }, {});
        (r.规则 || []).forEach(function (x) { if (x && x.id && 出.ids.indexOf(String(x.id)) < 0) 出.ids.push(String(x.id)) });
        出.未登记 = (r.未登记 || []).map(String);
      } catch (e) {}
    }
    if (!出.ids.length) {
      (媒体规范.规则id们(码们 || [], 停们 || []) || []).forEach(function (id) { if (出.ids.indexOf(id) < 0) 出.ids.push(id) });
    }
    return 出;
  }
  /* 这块面板会引用到的媒体代号：页面 + 覆盖参数 + 场景覆盖 + 场景行 */
  function 面板媒体码(面板) {
    var 码 = [], 停 = [];
    var 收 = function (r) {
      (r.引用 || []).forEach(function (c) { if (码.indexOf(c) < 0) 码.push(c) });
      (r.停止 || []).forEach(function (c) { if (停.indexOf(c) < 0) 停.push(c) });
    };
    try { var 页 = 面板页面(面板); 收(抽媒体(页.html)); 收(抽媒体(页.css)); 收(抽媒体(页.js)) } catch (e) {}
    try {
      var 覆 = 面板覆盖(面板);
      if (覆 && 覆.参数) 收(抽媒体(JSON.stringify(覆.参数)));
    } catch (e) {}
    if (String((面板 && 面板.类型) || '') === 'scene') {
      try {
        var 表 = 场景覆盖(面板.id);
        Object.keys(表 || {}).forEach(function (k) { 收(抽媒体((表[k] || {}).景)); 收(抽媒体((表[k] || {}).乐)) });
      } catch (e) {}
      try { (模板默认场景() || []).forEach(function (行) { 收(抽媒体(行.景)); 收(抽媒体(行.乐)) }) } catch (e) {}
      try {
        var 参 = 面板参数(面板);
        (解析场景(参 && 参.场景) || []).forEach(function (行) { 收(抽媒体(行.景)); 收(抽媒体(行.乐)) });
      } catch (e) {}
    }
    return { 码: 码, 停: 停 };
  }
  /* 一块面板要用的接口（变量 / 正则 / 媒体 + 场景表） */
  function 面板接口要点(面板) {
    var 扩要 = 扩展();
    if (扩要 && typeof 扩要.是扩展面板 === 'function' && 扩要.是扩展面板(面板) && typeof 扩要.接口要点 === 'function') {
      try { return 扩要.接口要点(面板) } catch (e) {}
    }
    var 类 = String((面板 && 面板.类型) || '');
    var 出 = { 变量: [], 正则: [], 媒体: [], 场景表: [] };
    var 见 = { 变: {}, 规: {}, 媒: {} };
    var 变 = function (文, 说) {
      var s = String(文 == null ? '' : 文);
      if (!s || 见.变[s]) return;
      见.变[s] = 1; 出.变量.push({ 文: s, 说: String(说 || ''), 态: '' });
    };
    var 规 = function (文, 说) {
      var s = String(文 == null ? '' : 文);
      if (!s || 见.规[s]) return;
      见.规[s] = 1; 出.正则.push({ 文: s, 说: String(说 || ''), 态: '' });
    };
    var 媒 = function (文, 说) {
      var s = String(文 == null ? '' : 文);
      if (!s || 见.媒[s]) return;
      见.媒[s] = 1; 出.媒体.push({ 文: s, 说: String(说 || ''), 态: '' });
    };
    var 依 = { 变量: [], 正则: [], 设定库: [] };
    try {
      var d = 面板依赖(面板);
      依 = { 变量: d.变量 || [], 正则: d.正则 || [], 设定库: d.设定库 || [] };
    } catch (e) {}
    依.变量.forEach(function (v) {
      var n = String((v && (v.名 != null ? v.名 : v.name)) || '');
      变(n, (v && v.说明) || '模板声明的变量（装载时缺就建）');
    });
    依.正则.forEach(function (r) {
      var n = String((r && (r.id || r.名 || r.name)) || '');
      规(n, (r && (r.说明 || r.名)) || '模板声明的正则（装载时缺就建）');
    });
    if (类 === 'hud') {
      var 角 = '';
      try { 角 = String((面板参数(面板) || {}).角色 || '').trim() } catch (e) { 角 = '' }
      if (!角) { try { 角 = String(探测角色()[0] || '') } catch (e) { 角 = '' } }
      var 谁 = 角 || '<角色>';
      变('好感度_' + 谁, 'HUD 好感度条（初值取生成物的「寻常」档；装载时缺就建）');
      变('心墙_' + 谁, 'HUD 心墙条（初值 / 下限取生成物；装载时缺就建）');
      变('关系_' + 谁, '关系档位（六档：' + ((typeof 常量 !== 'undefined') ? 常量.好感六档().join('/') : '死敌/仇视/寻常/交好/信任/知心') + '）—— 卡里有就复用，没有也不新建；旧卡五档值按映射兼容');
      变('阶段（好感度算出来的，不单独建变量）', '阶段名按生成物的阶段表算出来，正文里一个数字都不出现');
    } else if (类 === 'choice') {
      try {
        var 参2 = 面板参数(面板);
        (Array.isArray(参2 && 参2.选项) ? 参2.选项 : []).forEach(function (行) {
          var a = 拆线(行);
          var 后 = String(a[2] || '');
          var re = /([A-Za-z_\u4e00-\u9fa5][\w\u4e00-\u9fa5]*)\s*(?:[+\-=]|＝)/g, m;
          while ((m = re.exec(后)) !== null) 变(m[1], '选项「' + String(a[0] || '') + '」点了会写这个变量（装载时缺就建）');
        });
      } catch (e) {}
    } else if (类 === 'scene') {
      try {
        var 参3 = 面板参数(面板);
        (解析场景(参3 && 参3.场景) || []).forEach(function (行) {
          if (行.名 && 出.场景表.indexOf(行.名) < 0) 出.场景表.push(String(行.名));
        });
      } catch (e) {}
    }
    var mm = 面板媒体码(面板);
    mm.码.forEach(function (c) { 媒(c, '页面 / 参数里引用的媒体代号（没登记进媒体库的会标出来）') });
    mm.停.forEach(function (c) { 媒(c, '页面 / 参数里引用的停止码') });
    var 规id = 媒体规则id们(mm.码, mm.停);
    规id.ids.forEach(function (id) { 规(id, '媒体代号按「引用即生成」现算出来的规则（装载时缺就建）') });
    return 出;
  }
  /* 按卡面分组的那一份清单（横条与问号都用它） */
  function 面板接口清单(面板) {
    var 扩清 = 扩展();
    if (扩清 && typeof 扩清.是扩展面板 === 'function' && 扩清.是扩展面板(面板) && typeof 扩清.接口清单 === 'function') {
      try {
        var 扩r = 扩清.接口清单(面板);
        if (Object.prototype.toString.call(扩r) === '[object Array]') {
          return { id: String(面板.id || ''), 名: String(面板.名 || ''), 类: String(面板.类型 || ''),
            组: 扩r, 说: '装载这一块 = 用这份面板模板，并把它的变量 / 媒体 / 格式词条接上（缺的才建，已有的复用）。' };
        }
        return 扩r;
      } catch (e) {}
    }
    var 类 = String((面板 && 面板.类型) || '');
    var id = String((面板 && 面板.id) || '');
    var 名 = String((面板 && 面板.名) || id || '面板');
    var 要 = { 变量: [], 正则: [], 媒体: [], 场景表: [] };
    try { 要 = 面板接口要点(面板) } catch (e) {}
    var 组 = [];
    var 推 = function (键, 名2, 说, 项) { 组.push({ 键: 键, 名: 名2, 说: 说, 项: 项 || [] }) };
    if (类 === 'frontpage') {
      var 列 = 前端模板们(), 当 = 前端当前下标(列), 项 = 列[当] || null;
      (项 && Array.isArray(项.面板) ? 项.面板 : []).forEach(function (板) {
        var p = 找面板(自带面板id(板.类型));
        if (!p) return;
        var 子 = 面板接口要点(p);
        ['变量', '正则', '媒体'].forEach(function (k) {
          子[k].forEach(function (x) {
            if (!要[k].some(function (y) { return y.文 === x.文 })) 要[k].push(x);
          });
        });
      });
      推('变量', '变量名', '装载这块前端页时，它自带的三块面板要用的变量（缺的才建，已有的复用）', 要.变量);
      推('正则', '正则规则 id', '媒体代号按「引用即生成」现算成 mdc-*；停止码是 mstop-*。装载时缺哪条补哪条，作者自己的规则一条不动', 要.正则);
      推('媒体', '媒体代号', '页面 / 场景行里引用到的代号（#B3 这种）。没登记进媒体库的会标出来', 要.媒体);
      var 词条们 = [
        { 文: '输出格式规定', 说: 'AI 每轮照着写的输出格式：这几块面板的格式节会拼进同一条词条（卡里只有一条，不会互相打架）' },
        { 文: '输出格式规定（新窗口）', 说: 'galgame 多窗口时第二窗口用的格式词条（「输出格式规定」旁边那一条）' }
      ];
      (项 && Array.isArray(项.面板) ? 项.面板 : []).forEach(function (板) {
        var p = 找面板(自带面板id(板.类型));
        if (!p) return;
        var 格 = null;
        try { 格 = 面板格式文本(面板到包项(p)) } catch (e) {}
        if (格 && 格.标题 && !词条们.some(function (x) { return x.文 === 格.标题 })) {
          词条们.push({ 文: 格.标题, 说: '「' + p.名 + '」那一段格式（写进「输出格式规定」里的分节）' });
        }
      });
      推('词条', '格式词条', '装载时把这几条格式词条接上（缺的才建；已有的一字不改）', 词条们);
    } else if (类 === 'hud') {
      推('变量', '变量名', '好感度_ / 心墙_ / 关系_ 这几类变量；阶段名不是变量，是算出来的', 要.变量);
      推('正则', '正则', 'HUD 自己的规则 + 页面里媒体代号现算的 mdc-* / mstop-*', 要.正则);
      推('HUD配置', 'HUD 配置', '阈值一个都不写死：全取 prototype/数值常量.json 的生成物', [
        { 文: '阶段表（数值常量.json）', 说: '阶段名与档位区间' },
        { 文: '心墙地板 / 初值', 说: '心墙条的起点与破壁下限' },
        { 文: '面板参数.角色', 说: '留空 = 自动认卡里第一个 好感度_<人物>' },
        { 文: '条宽按值域现算', 说: '好感度条 / 心墙条按上下限算百分比' }
      ]);
    } else if (类 === 'choice') {
      推('正则', '正则', '模板声明的规则与既有媒体规则', 要.正则);
      推('上限', '本轮行动候选', '正常完整回复三或四项；无候选时保留自由输入', [{ 文: '@@O', 说: '只显示本轮真实 AI 候选' }]);
    } else if (类 === 'scene') {
      推('媒体', '媒体代号（背景/BGM）', '场景行「背景 / BGM」里引用的代号；没登记进媒体库的会标出来', 要.媒体);
      推('正则', '正则', '这些代号按「引用即生成」现算成 mdc-* 规则（装载时缺就建）', 要.正则);
      推('场景表', '场景表', '装载时写进卡里的那一排场景（名 ｜ 背景 ｜ BGM ｜ 点了发什么）', (要.场景表 || []).map(function (n) { return { 文: String(n), 说: '' } }));
    } else {
      推('变量', '变量', '自定义面板声明要用的变量', 要.变量);
      推('正则', '正则', '自定义面板声明 / 现算的正则', 要.正则);
      推('媒体', '媒体代号', '页面里引用的媒体代号', 要.媒体);
    }
    /* 媒体代号标一下「登记了没有」 */
    var api = 媒体api(), 清 = 媒体清单现在();
    组.forEach(function (g) {
      if (g.键 !== '媒体') return;
      g.项.forEach(function (x) {
        var 码 = String(x.文 || '');
        if (!/^#[A-Za-z][0-9]{1,4}$/.test(码) && !/^#X0[BASV]$/i.test(码)) return;
        var 有 = null;
        try { if (api && api.查媒体 && 清) 有 = api.查媒体(清, 码) } catch (e) {}
        if (!有) x.态 = '未登记';
        else x.说 = String(x.说 || '') + '（已登记：' + String(有.名称 || 有.用途 || '') + '）';
      });
    });
    return { id: id, 名: 名, 类: 类, 组: 组,
      说: (类 === 'frontpage'
        ? '这一块是总卡：装载它 = 用这份前端页，并把它自带的状态栏 / 选项块 / 场景切换一起装上、接上接口。'
        : '装载这一块 = 用这份面板模板，并把它的变量 / 正则 / 媒体 / 格式词条接上（缺的才建）。') };
  }
  /* 这一块模板的「格式词条」正文：优先用它依赖里带的设定库节，
     没有就按内建模板的 格式() 现算（状态栏 / 选项块 / 场景切换都有）。 */
  function 面板格式文本(项) {
    if (!项 || typeof 项 !== 'object') return null;
    var 依 = 项依赖(项);
    var 词 = (依.设定库 || []).filter(function (x) { return x && String(x.标题 || '').trim() && String(x.正文 || '').trim() });
    if (词.length) {
      var C0 = String.fromCharCode(10);
      return { 标题: String(词[0].标题), 正文: 词.map(function (x) { return String(x.正文) }).join(C0 + C0) };
    }
    var 类 = String(项.类型 || '');
    var tid = 类 === 'hud' ? 'gal-hud'
      : (类 === 'choice' ? 'gal-choice'
        : (类 === 'scene' ? 'gal-scene' : (类 === 'custom' ? 'gal-custom' : String(项.id || ''))));
    var 模 = 找模板(tid);
    if (!模 || typeof 模.格式 !== 'function') return null;
    try {
      var 格 = 模.格式(项.参数 || {});
      if (格 && String(格.格式正文 || '').trim()) {
        return { 标题: String(格.格式标题 || ('应用页 · ' + String(项.名 || ''))), 正文: String(格.格式正文) };
      }
    } catch (e) {}
    return null;
  }
  function 已有规则(键) {
    var k = String(键 == null ? '' : 键);
    try {
      var 们 = (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) ? REGEX_RULES : [];
      for (var i = 0; i < 们.length; i++) if (们[i] && (String(们[i].id) === k || String(们[i].name) === k)) return true;
    } catch (e) {}
    return false;
  }
  /* 找这块面板的应用项；没有就建一个（有覆盖页 → gal-custom 内联页面） */
  function 确保应用项(项) {
    if (typeof APPS === 'undefined' || !APPS || !Array.isArray(APPS.items)) return -1;
    var 类 = String(项.类型 || ''), id = String(项.id || ''), 名 = String(项.名 || '');
    var 位 = -1;
    for (var i = 0; i < APPS.items.length; i++) {
      var it = APPS.items[i];
      if (!it) continue;
      if (类 === 'custom' ? (String(it.模板) === 'gal-custom' && String(it.标题) === 名)
        : (String(it.模板) === id || (String(it.模板) === 'gal-custom' && String(it.标题) === 名))) { 位 = i; break }
    }
    if (位 >= 0) return 位;
    if (typeof app新增 !== 'function') return -1;
    var 页 = 页规范(项.页面), 有页 = !空页(页);
    /* 内建三块（状态栏 / 选项块 / 场景切换）一律用它们自己的模板 id：
       「✦ 一键套用」按 模板 === id 认这一条，走 gal-custom 会变成两块。
       换过模板的页面是 workshop 那份脸（套装 JSON / 预览用），进卡仍走应用页。 */
    var 内建 = (类 === 'hud' || 类 === 'choice' || 类 === 'scene');
    var 目 = app新增(内建 ? id : 'gal-custom');
    目.标题 = 名 || id;
    if (!内建 && 有页) 目.参数 = { 标题: 目.标题, 页面html: 页.html, 页面css: 页.css, 页面js: 页.js };
    else {
      try { 目.参数 = 默认参数(id, 探测角色()[0] || '') } catch (e) { 目.参数 = {} }
    }
    APPS.items.push(目);
    return APPS.items.length - 1;
  }
  /* 换过模板的那块面板：把覆盖里的参数也写进卡里的应用项 ——
     「使用这份模板」= 参数一起用（场景行 / 选项行 / HUD 角色都在这儿）。 */
  function 同步面板参数到卡(面板) {
    var 覆 = 面板覆盖(面板);
    if (!覆 || !覆.参数 || typeof 覆.参数 !== 'object') return false;
    if (typeof APPS === 'undefined' || !APPS || !Array.isArray(APPS.items)) return false;
    var id = String((面板 && 面板.id) || '');
    for (var i = 0; i < APPS.items.length; i++) {
      var it = APPS.items[i];
      if (!it) continue;
      var 命中 = (String(面板.类型 || '') === 'custom')
        ? (String(it.模板) === 'gal-custom' && String(it.标题) === String(面板.名))
        : (String(it.模板) === id || (String(it.模板) === 'gal-custom' && String(it.标题) === String(面板.名)));
      if (!命中) continue;
      if (!it.参数 || typeof it.参数 !== 'object') it.参数 = {};
      Object.keys(覆.参数).forEach(function (k) {
        if (k === '场景' && String(面板.类型 || '') === 'scene') { it.参数[k] = 场景线(面板); return }
        try { it.参数[k] = 抄(覆.参数[k]) } catch (e) { it.参数[k] = 覆.参数[k] }
      });
      try { if (typeof app导出 === 'function') app导出(i, true) } catch (e) {}
      return true;
    }
    return false;
  }
  function 装载话(记) {
    if (!记) return '';
    var 段 = [];
    if ((记.变量 || []).length) 段.push('变量 ' + 记.变量.length + ' 个');
    if ((记.正则 || []).length) 段.push('正则 ' + 记.正则.length + ' 条');
    if ((记.媒体 || []).length) 段.push('媒体规则 ' + 记.媒体.length + ' 条');
    if ((记.词条 || []).length) 段.push('格式词条 ' + 记.词条.length + ' 条');
    var 话 = 段.length ? ('接了 ' + 段.join('、')) : '接口都齐（已有的直接复用，一个都没多建）';
    if ((记.未登记 || []).length) 话 += '；这些媒体代号还没登记进媒体库：' + 记.未登记.join('、');
    return 话;
  }
  /* ============================================================
     ✓ 装载：真的把接口接上（只补缺的）
     ------------------------------------------------------------
     变量 / 正则 ← 包里的依赖声明（缺才建）；
     媒体代号   ← 页面 / 场景行里引用的 #代号 → mdc-* / mstop-*（缺才建，
                  没登记的代号只报不建）；
     格式词条   ← 这块模板的格式节写进应用项（缺应用项就先建）。
     ============================================================ */
  function 接装载接口(封, 记, 面板们) {
    记 = 记 || { 变量: [], 正则: [], 媒体: [], 词条: [], 未登记: [], 跳过: [] };
    记.变量 = 记.变量 || []; 记.正则 = 记.正则 || []; 记.媒体 = 记.媒体 || [];
    记.词条 = 记.词条 || []; 记.未登记 = 记.未登记 || []; 记.跳过 = 记.跳过 || [];
    if (!封 || !Array.isArray(封.面板)) return 记;
    /* ① 变量 / 正则：按包里声明的接口对一遍，只补缺的 */
    var 对 = null;
    try { 对 = 接口对齐(封) } catch (e) { 记.跳过.push('接口对不上：' + ((e && e.message) || e)) }
    if (对 && 对.缺.length) {
      try {
        var 补 = 补接口(封, 对);
        记.变量 = 记.变量.concat(补.变量 || []);
        记.正则 = 记.正则.concat(补.正则 || []);
        记.跳过 = 记.跳过.concat(补.跳过 || []);
      } catch (e) { 记.跳过.push('补接口没成：' + ((e && e.message) || e)) }
    }
    /* ② 媒体代号 → mdc-* / mstop-*（引用即生成；只补缺的） */
    var 码 = [], 停 = [];
    var 收 = function (r) {
      (r.引用 || []).forEach(function (c) { if (码.indexOf(c) < 0) 码.push(c) });
      (r.停止 || []).forEach(function (c) { if (停.indexOf(c) < 0) 停.push(c) });
    };
    封.面板.forEach(function (项) { try { 收(页媒体(面板页(项), 项.参数)) } catch (e) {} });
    (面板们 || []).forEach(function (p) {
      try {
        var m = 面板媒体码(p);
        (m.码 || []).forEach(function (c) { if (码.indexOf(c) < 0) 码.push(c) });
        (m.停 || []).forEach(function (c) { if (停.indexOf(c) < 0) 停.push(c) });
      } catch (e) {}
    });
    if (码.length || 停.length) {
      var api = 媒体api(), 清 = 媒体清单现在();
      if (!api || typeof api.生成媒体规则 !== 'function') 记.跳过.push('媒体清单.js 没加载 —— 媒体规则这次没接');
      else if (!清 || !Array.isArray(清.条目) || !清.条目.length) 记.跳过.push('媒体库还没读回来 —— 媒体规则这次没接（刷新后再装载一次）');
      else {
        var r = null;
        try { r = api.生成媒体规则(清, { 引用: 码, 停止: 停 }, {}) } catch (e) { 记.跳过.push('媒体规则算不出来：' + ((e && e.message) || e)) }
        if (r) {
          记.未登记 = (r.未登记 || []).map(String);
          (r.规则 || []).forEach(function (规) {
            if (!规 || !规.id) return;
            if (已有规则(规.id)) return;
            if (typeof 正则改动前 === 'function') 正则改动前();
            try { REGEX_RULES.push(规); 记.媒体.push(String(规.id)) } catch (e) {}
          });
          if (记.媒体.length) { try { if (typeof STORE !== 'undefined' && STORE && STORE.saveRegex) STORE.saveRegex() } catch (e) {} }
        }
      }
    }
    /* ③ 格式词条：写进应用项（缺应用项就先建） */
    var 写 = [];
    封.面板.forEach(function (项) {
      if (!项 || String(项.类型 || '') === 'frontpage') return;
      var 格 = null;
      try { 格 = 面板格式文本(项) } catch (e) {}
      if (!格) return;
      var 位 = 确保应用项(项);
      if (位 < 0) { 记.跳过.push('「' + String(项.名 || '') + '」的应用项没建成（应用页还没读回来？）'); return }
      var C1 = String.fromCharCode(10);
      var 键 = 块键(项.名 || 项.id);
      var 基 = 写块(String(APPS.items[位].格式正文 || ''), 键, '### ' + 格.标题 + C1 + 格.正文);
      try { 存应用格式(位, 基, 格.标题) } catch (e) { 记.跳过.push('「' + String(项.名 || '') + '」的格式词条没写进去：' + ((e && e.message) || e)) }
      if (写.indexOf(格.标题) < 0) 写.push(格.标题);
    });
    记.词条 = 写;
    return 记;
  }
  function 面板装载包(面板) {
    var 项 = 面板到包项(面板);
    return { 格式: 套装格式, 版本: 套装版本, 名: String(面板.名 || ''),
      面板: [项], meta: { 名: String(面板.名 || ''), 接口: 接口声明([项]) } };
  }
  /* 前端页的装载包：自己 + 自带的三块（接口按这四块一起算） */
  function 前端装载包(项) {
    var 页 = 前端模板页(项);
    var 前项 = { id: 'front', 类型: 'frontpage', 名: String(项.名 || '前端页'),
      参数: 抄(项.参数 || {}), 页面: 页, 依赖: 项依赖({ 依赖: 项.依赖 }) };
    var 项们 = [前项];
    (Array.isArray(项.面板) ? 项.面板 : []).forEach(function (板) {
      var pid = 自带面板id(板.类型);
      var 面板 = pid ? 找面板(pid) : null;
      if (!面板) return;
      项们.push({ id: pid, 类型: String(板.类型), 名: String(板.名 || 面板.名),
        参数: 抄(板.参数 || {}), 页面: 页规范(板.页面), 依赖: 项依赖(板) });
    });
    return { 格式: 套装格式, 版本: 套装版本, 名: String(项.名 || ''),
      面板: 项们, meta: { 名: String(项.名 || ''), 接口: 接口声明(项们) } };
  }
  /* 「✓ 装载该模板」（另外三块卡）：用这份面板模板 + 接上接口 + 装进卡 */
  function 装载面板(id) {
    var 面板 = 找面板(id);
    var 记 = { 好: false, 名: 面板 ? 面板.名 : '', 变量: [], 正则: [], 媒体: [], 词条: [], 未登记: [], 跳过: [] };
    if (!面板) { 说('没有这块面板'); return 记 }
    if (String(面板.类型 || '') === 'frontpage') return 装载前端页(前端当前id());
    var 扩载 = 扩展();
    if (扩载 && typeof 扩载.是扩展面板 === 'function' && 扩载.是扩展面板(面板) && typeof 扩载.装载 === 'function') {
      try { return 扩载.装载(面板) } catch (e) { 记.跳过.push('装载出错：' + ((e && e.message) || e)); return 记 }
    }
    /* 内建三块装载要现算页面（阈值 / 场景 / 选项），数值生成物没回来就先读完再重来；
       否则 面板装载包 会抛错，接接口整段被跳过（选项变量 / 媒体正则都漏建）。 */
    if (面板要数(面板) && !等数值再做(function () { 装载面板(id) })) return 记;
    /* ① 用这份模板：有待预览的单面板模板就先落库（和「套用这个模板」同一条路） */
    var 单 = 界面.单模板;
    if (单 && String(单.id) === String(面板.id) && 单.项) {
      if (String(单.级别 || '') === '红') {
        记.错 = '这份模板有红项（语法或安全）—— 不许装载，先修好';
        说(记.错);
        return 记;
      }
      var 好 = 存面板覆盖(面板.id, {
        名: String(单.名 || '面板模板'),
        参数: (单.项.参数 && typeof 单.项.参数 === 'object') ? 抄(单.项.参数) : {},
        页面: 面板页(单.项), 依赖: 项依赖(单.项),
        时间: Date.now(), 来源: '单面板'
      });
      if (!好) { 记.错 = '模板没存进套装库（本机存储满了？）'; 说(记.错); return 记 }
      记.模板 = String(单.名 || '');
      界面.单模板 = null;
    }
    记.好 = true;
    /* ② 接接口（变量 / 正则 / 媒体 / 格式词条，只补缺的） */
    try { 接装载接口(面板装载包(面板), 记, [面板]) } catch (e) { 记.跳过.push('接接口出错：' + ((e && e.message) || e)) }
    /* ③ 当前卡生效：把这一块装进卡（应用项 + 格式词条；和「✦ 一键套用」同一条路） */
    try {
      if (typeof APPS !== 'undefined' && APPS && Array.isArray(APPS.items)) { 套用(面板.id); 同步面板参数到卡(面板); 记.装进卡 = true }
      else 记.跳过.push('应用页还没读回来 —— 这次只接了接口，没装进卡');
    } catch (e) { 记.跳过.push('没装进卡：' + ((e && e.message) || e)) }
    说('✓ 已装载「' + 面板.名 + '」' + (记.模板 ? ('（模板「' + 记.模板 + '」）') : '') + ' —— ' + 装载话(记));
    重画();
    return 记;
  }
  /* 「✓ 装载该前端页」：用这份前端页 + 自带三块一起装上 + 接接口，当前卡生效 */
  function 装载前端页(id) {
    var 列 = 前端模板们(), 项 = null;
    for (var i = 0; i < 列.length; i++) if (String(列[i].id) === String(id)) { 项 = 列[i]; break }
    if (!项) 项 = 列[前端当前下标(列)] || null;
    var 记 = { 好: false, 名: 项 ? 项.名 : '', 变量: [], 正则: [], 媒体: [], 词条: [], 未登记: [], 跳过: [] };
    if (!项) { 说('没有这份前端页模板'); return 记 }
    if (!存前端当前(项.id)) { 记.错 = '当前模板没存进套装库（本机存储满了？）'; 说(记.错); return 记 }
    记.好 = true;
    /* 装载这一份 = 把它自己那份布局快照套进「界面调整」（没有快照就保持现状）。
       已经在当前这一格时也要套一次 —— 作者可能刚在别的模板上调过布局。 */
    套用前端布局快照(项.id);
    var 封 = 前端装载包(项);
    var 板们 = [找面板('front')];
    (Array.isArray(项.面板) ? 项.面板 : []).forEach(function (板) {
      var p = 找面板(自带面板id(板.类型));
      if (p) 板们.push(p);
    });
    try { 接装载接口(封, 记, 板们) } catch (e) { 记.跳过.push('接接口出错：' + ((e && e.message) || e)) }
    /* 当前卡生效：自带的三块各装进卡一份 */
    var 装 = [];
    (Array.isArray(项.面板) ? 项.面板 : []).forEach(function (板) {
      var p = 找面板(自带面板id(板.类型));
      if (!p) return;
      try {
        if (typeof APPS !== 'undefined' && APPS && Array.isArray(APPS.items)) { 套用(p.id); 同步面板参数到卡(p); 装.push(p.名) }
      } catch (e) { 记.跳过.push('「' + p.名 + '」没装进卡：' + ((e && e.message) || e)) }
    });
    说('✓ 已装载前端页「' + 项.名 + '」' +
      (前端模板空白(项) ? '（空白模板·未附带面板 —— 状态栏 / 选项块 / 场景切换先空着）' :
        (装.length ? ('，并装上了 ' + 装.join('、') + '（当前卡生效）') : '')) +
      ' —— ' + 装载话(记));
    重画();
    return 记;
  }

  /* ============================================================
     统一接口声明（用户 2026-10-18）
     ------------------------------------------------------------
     套装 JSON 的 meta.接口 声明这套模板要用到哪些东西：
       正则: 规则 id 列表（没有 id 的老包用规则名）
       变量: 变量名列表
       面板: 面板 id 列表
       版本: 接口表的版本号
     导入时拿它跟当前卡对一遍 → 「需要补的接口」清单（见 接口对齐）。
     ============================================================ */
  var 接口版本 = 1;
  function 接口声明(项们) {
    var 变 = [], 规 = [], 板 = [];
    (项们 || []).forEach(function (项) {
      if (!项 || typeof 项 !== 'object') return;
      var id = (项.id == null) ? '' : String(项.id);
      if (id && 板.indexOf(id) < 0) 板.push(id);
      var 依 = (项.依赖 && typeof 项.依赖 === 'object') ? 项.依赖 : {};
      (Array.isArray(依.变量) ? 依.变量 : []).forEach(function (v) {
        var 名 = String((v && v.名 != null) ? v.名 : (v && v.name != null ? v.name : ''));
        if (名 && 变.indexOf(名) < 0) 变.push(名);
      });
      (Array.isArray(依.正则) ? 依.正则 : []).forEach(function (r) {
        var 键 = String((r && (r.id || r.名 || r.name)) || '');
        if (键 && 规.indexOf(键) < 0) 规.push(键);
      });
    });
    return { 版本: 接口版本, 正则: 规, 变量: 变, 面板: 板 };
  }
  function 打包套装(选中, 元) {
    var 项们 = 选中.map(面板到包项);
    var 名 = String((元 && 元.名) || ''), 作者 = String((元 && 元.作者) || ''), 说明 = String((元 && 元.说明) || '');
    return {
      格式: 套装格式, 版本: 套装版本,
      名: 名, 作者: 作者, 说明: 说明,
      /* 老读法留着（顶格的 名/作者/说明 不动）；新读法看 meta.接口 */
      meta: { 名: 名, 作者: 作者, 说明: 说明, 接口: 接口声明(项们) },
      面板: 项们
    };
  }
  function 解包套装(文) {
    var o = 文;
    if (typeof 文 === 'string') {
      try { o = JSON.parse(文) } catch (e) { return { 好: false, 错: '不是合法 JSON：' + ((e && e.message) || e) } }
    }
    if (!o || typeof o !== 'object') return { 好: false, 错: '不是一个对象' };
    if (o.格式 !== 套装格式) return { 好: false, 错: '格式标记不对：期望「' + 套装格式 + '」，收到 ' + JSON.stringify(o.格式) };
    if (Number(o.版本) > 套装版本) return { 好: false, 错: '版本比这份工具新（' + o.版本 + ' > ' + 套装版本 + '）—— 先升级工具' };
    if (!Array.isArray(o.面板) || !o.面板.length) return { 好: false, 错: '包里一个面板都没有' };
    if (o.meta != null && (typeof o.meta !== 'object' || Array.isArray(o.meta))) return { 好: false, 错: 'meta 不是一个对象' };
    return { 好: true, 包: o };
  }

  /* ============================================================
     安全与语法（导入前一定要看）
     ============================================================ */
  function 扫安全(页面) {
    var 问题 = [];
    var js = String((页面 && 页面.js) || ''), css = String((页面 && 页面.css) || ''), html = String((页面 && 页面.html) || '');
    function 加(级别, 说) { 问题.push({ 级别: 级别, 说: 说 }) }
    if (/\beval\s*\(/.test(js)) 加('红', 'JS 里有 eval( —— 拒绝自动套用');
    if (/\bnew\s+Function\s*\(/.test(js)) 加('红', 'JS 里有 new Function( —— 拒绝自动套用');
    if (/\bfetch\s*\(/.test(js) || /XMLHttpRequest/.test(js)) 加('红', 'JS 要联网（fetch / XMLHttpRequest）—— 卡里拿不到，还可能把玩家数据送出去');
    if (/document\.write/.test(js)) 加('红', 'JS 里有 document.write');
    if (/@import/.test(css)) 加('红', 'CSS 里有 @import（外链样式）');
    if (/https?:\/\//.test(css) || /url\(\s*['"]?https?:/i.test(css)) 加('黄', 'CSS 里有外链资源（图片 / 字体），能内联就内联');
    if (/(^|[^a-zA-Z_$])(top|parent)\s*\./.test(js)) 加('黄', 'JS 想访问外层窗口（top / parent）—— 卡里跑不通');
    if (/localStorage|sessionStorage/.test(js)) 加('黄', 'JS 用了浏览器存储（卡里可能被隔离）');
    if (/https?:\/\//.test(html)) 加('黄', 'HTML 里有外链地址（图片 / 音视频会被拦成整块错误框）');
    return 问题;
  }
  /* 语法：先按普通函数体编译，再按 async 包裹试一次（页面脚本是 module，允许顶层 await）。 */
  function 看语法(js) {
    var s = String(js || '');
    if (!s.trim()) return '';
    try { new Function(s); return '' } catch (e) {}
    try { new Function('return (async () => {' + String.fromCharCode(10) + s + String.fromCharCode(10) + '})'); return '' }
    catch (e) { return String((e && e.message) || e) }
  }
  function 汇总依赖(项们, 类) {
    var 果 = {};
    项们.forEach(function (项) {
      var 列 = (项.依赖 && 项.依赖[类]) || [];
      if (!Array.isArray(列)) return;
      列.forEach(function (x) {
        if (!x) return;
        var 名 = String(类 === '设定库' ? (x.标题 || '') : (x.名 || x.name || ''));
        if (名) 果[名] = x;
      });
    });
    return 果;
  }
  function 找变量(名) {
    try {
      var 们 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : [];
      for (var i = 0; i < 们.length; i++) if (们[i] && String(们[i].title) === String(名)) return 们[i];
    } catch (e) {}
    return null;
  }
  function 变量不合(卡, 新) {
    if (!卡) return '';
    if (String(卡.type || '') !== String(新.类型 || 'number')) return '类型不同（卡里 ' + (卡.type || '?') + '，包里 ' + (新.类型 || '?') + '）';
    var 卡小 = (卡.最小 == null ? null : Number(卡.最小)), 卡大 = (卡.最大 == null ? null : Number(卡.最大));
    var 新小 = (新.最小 == null ? null : Number(新.最小)), 新大 = (新.最大 == null ? null : Number(新.最大));
    if (新小 != null && 卡小 != null && 新小 !== 卡小) return '最小值不同（卡里 ' + 卡小 + '，包里 ' + 新小 + '）';
    if (新大 != null && 卡大 != null && 新大 !== 卡大) return '最大值不同（卡里 ' + 卡大 + '，包里 ' + 新大 + '）';
    return '';
  }
  /* ============================================================
     接口对齐（用户 2026-10-18）
     ------------------------------------------------------------
     包里 meta.接口 声明的东西，跟「当前这张卡」对一遍：
       已存在 → 复用（一个字都不改）
       缺失   → 进「需要补的接口」清单，由作者决定建不建
       包里声明了、内容没带 → 报成冲突（坏包）
     老包没有 meta.接口 时按面板依赖现算一份，并标明「现算的」。
     ============================================================ */
  function 接口列(x) {
    var 出 = [];
    var 加 = function (v) { var s = String(v == null ? '' : v).trim(); if (s && 出.indexOf(s) < 0) 出.push(s) };
    if (Array.isArray(x)) {
      x.forEach(function (v) {
        if (v && typeof v === 'object') 加(v.id != null ? v.id : (v.名 != null ? v.名 : v.name));
        else 加(v);
      });
    } else if (x && typeof x === 'object') Object.keys(x).forEach(加);
    else if (x != null) 加(x);
    return 出;
  }
  function 规范化接口(x) {
    var o = (x && typeof x === 'object' && !Array.isArray(x)) ? x : {};
    return {
      版本: Number(o.版本) || 接口版本,
      正则: 接口列(o.正则),
      变量: 接口列(o.变量),
      面板: 接口列(o.面板)
    };
  }
  function 当前变量名们() {
    var 出 = [];
    try {
      var 们 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : [];
      们.forEach(function (v) { var n = String((v && v.title) || ''); if (n && 出.indexOf(n) < 0) 出.push(n) });
    } catch (e) {}
    return 出;
  }
  function 当前正则键们() {
    var 出 = [];
    try {
      var 们 = (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) ? REGEX_RULES : [];
      们.forEach(function (r) {
        [r && r.id, r && r.name].forEach(function (v) { var s = String(v == null ? '' : v); if (s && 出.indexOf(s) < 0) 出.push(s) });
      });
    } catch (e) {}
    return 出;
  }
  function 当前面板id们() {
    var 出 = [];
    try {
      面板们().forEach(function (p) { var s = String((p && p.id) || ''); if (s && 出.indexOf(s) < 0) 出.push(s) });
    } catch (e) {}
    return 出;
  }
  function 当前接口现状() {
    return { 变量: 当前变量名们(), 正则: 当前正则键们(), 面板: 当前面板id们() };
  }
  function 接口对齐(包, 现状) {
    var 项们 = (包 && Array.isArray(包.面板)) ? 包.面板 : [];
    var 有声明 = !!(包 && 包.meta && 包.meta.接口);
    var 声明 = 有声明 ? 规范化接口(包.meta.接口) : 接口声明(项们);
    var 现 = 现状 || 当前接口现状();
    var 现变 = Array.isArray(现.变量) ? 现.变量.map(String) : 当前变量名们();
    var 现规 = Array.isArray(现.正则) ? 现.正则.map(String) : 当前正则键们();
    var 现板 = Array.isArray(现.面板) ? 现.面板.map(String) : 当前面板id们();
    var 在 = function (列, v) {
      var s = String(v == null ? '' : v).toLowerCase();
      for (var i = 0; i < 列.length; i++) if (String(列[i]).toLowerCase() === s) return true;
      return false;
    };
    var 有 = [], 缺 = [], 冲突 = [], 新面板 = [];
    声明.变量.forEach(function (名) {
      if (在(现变, 名)) 有.push({ 类: '变量', 键: 名, 说: '变量「' + 名 + '」卡里已有，直接复用' });
      else 缺.push({ 类: '变量', 键: 名, 说: '变量「' + 名 + '」' });
    });
    声明.正则.forEach(function (键) {
      if (在(现规, 键)) 有.push({ 类: '正则', 键: 键, 说: '正则「' + 键 + '」卡里已有，直接复用' });
      else 缺.push({ 类: '正则', 键: 键, 说: '正则「' + 键 + '」' });
    });
    var 有id项 = 项们.some(function (x) { return x && x.id != null && String(x.id) !== '' });
    声明.面板.forEach(function (id) {
      var 在包 = false;
      for (var i = 0; i < 项们.length; i++) if (项们[i] && 项们[i].id != null && String(项们[i].id) === String(id)) { 在包 = true; break }
      if (!在包 && !有id项) 在包 = true;   /* 老包没有 id：声明本来就是现算的，不算坏包 */
      if (!在包) { 冲突.push('包里声明了面板「' + id + '」，但没带它的内容（包不完整）'); return }
      if (!在(现板, id)) 新面板.push({ 键: String(id), 说: '面板「' + id + '」套装里还没有 —— 加载时新增' });
    });
    /* 依赖里有、meta.接口 里没声明的 → 只提醒，不当错误 */
    var 实 = 接口声明(项们);
    var 未声明 = [];
    实.变量.forEach(function (n) { if (声明.变量.indexOf(n) < 0) 未声明.push('变量「' + n + '」') });
    实.正则.forEach(function (n) { if (声明.正则.indexOf(n) < 0) 未声明.push('正则「' + n + '」') });
    var 清单 = 缺.map(function (x) { return x.说 });
    return {
      版本: 声明.版本, 声明: 声明, 有: 有, 缺: 缺, 冲突: 冲突, 新面板: 新面板, 未声明: 未声明,
      清单: 清单, 来自声明: 有声明,
      说明: 缺.length ? ('需要补 ' + 缺.length + ' 个接口：' + 清单.join('、')) : '接口齐了（都能复用）'
    };
  }
  function 分析套装(包) {
    var 报 = { 面板数: 包.面板.length, 项: [], 变量: {}, 正则: {}, 设定库: {}, 冲突: [], 红: false, 黄: false };
    包.面板.forEach(function (项, i) {
      var 页面 = 项.页面 || {};
      var 安全 = 扫安全(页面);
      var 语法 = 看语法(页面.js);
      var 级别 = 语法 ? '红' : (安全.some(function (x) { return x.级别 === '红' }) ? '红' : (安全.length ? '黄' : '绿'));
      if (级别 === '红') 报.红 = true;
      if (级别 === '黄') 报.黄 = true;
      报.项.push({
        i: i, 名: String(项.名 || ('面板' + (i + 1))), 类型: String(项.类型 || 'custom'),
        语法: 语法, 安全: 安全, 级别: 级别,
        图标: 级别 === '红' ? '🔴' : (级别 === '黄' ? '🟡' : '✅'),
        依赖数: { 变量: ((项.依赖 && 项.依赖.变量) || []).length, 正则: ((项.依赖 && 项.依赖.正则) || []).length, 设定库: ((项.依赖 && 项.依赖.设定库) || []).length }
      });
      (项.依赖 && 项.依赖.变量 || []).forEach(function (v) {
        var 名 = String((v && v.名) || '');
        if (!名) return;
        var 有 = 报.变量[名];
        if (有) {
          var 差 = (String(有.类型) !== String(v.类型)) || (String(有.最小) !== String(v.最小)) || (String(有.最大) !== String(v.最大));
          if (差) 报.冲突.push('变量「' + 名 + '」在这个包里有两套定义（' + JSON.stringify(有.最小) + '~' + JSON.stringify(有.最大) + ' vs ' + JSON.stringify(v.最小) + '~' + JSON.stringify(v.最大) + '）');
        } else 报.变量[名] = v;
        var 卡 = 找变量(名);
        if (卡) {
          var 不 = 变量不合(卡, v);
          if (不) 报.冲突.push('变量「' + 名 + '」卡里已有，' + 不 + '（自动落地会跳过它，不覆盖）');
          else 报.冲突.push('变量「' + 名 + '」卡里已有（一致，直接复用）');
        }
      });
      (项.依赖 && 项.依赖.正则 || []).forEach(function (r) {
        var 名 = String((r && (r.名 || r.name)) || '');
        if (名) 报.正则[名] = r;
      });
      (项.依赖 && 项.依赖.设定库 || []).forEach(function (r) {
        var 名 = String((r && r.标题) || '');
        if (名) 报.设定库[名] = r;
      });
      var 已存在 = false;
      try {
        已存在 = 面板们().some(function (x) { return x.名 === String(项.名 || '') }) ||
          (typeof APPS !== 'undefined' && APPS && (APPS.items || []).some(function (it) { return it && String(it.标题) === String(项.名 || '') }));
      } catch (e) {}
      if (已存在) 报.冲突.push('面板「' + String(项.名 || '') + '」已经存在 —— 会新增一块，不会覆盖原来那块');
    });
    报.依赖数 = { 变量: Object.keys(报.变量).length, 正则: Object.keys(报.正则).length, 设定库: Object.keys(报.设定库).length };
    return 报;
  }

  /* ============================================================
     **块标记：一格面板一格标记，别再用「整段快照还原」。**
     ------------------------------------------------------------
     踩过的坑：取消套用原来是「把格式正文还原成套用前那份快照」——
     先套 A、再套 B、再取消 A，还原成 A 套用前那版，**B 那段也一起没了**。
     （格式正文是几条面板共用的一个格子，快照是整格的，不按面板分。）

     现在每条面板写进去的那一段自己带标记：
       <!-- gal:<面板块键>:start -->
       ### 这一节标题
       正文……
       <!-- gal:<面板块键>:end -->

       套用     = 原地替换自己那块（有就换，没有就追加在末尾）
       取消     = 只删自己那块（别人那几块一个字都不动）
       换模板   = 同样走「替换自己那块」

     标记是 HTML 注释，在 Markdown 里不显示；它就是要能原样留在设定库正文里。
     （P23 可视化布局编辑器要靠它做到「一台面板一块、互不覆盖」。）
     ============================================================ */
  function 块键(名) {
    return String(名 == null ? '' : 名).replace(/[^\w\u4e00-\u9fa5.-]+/g, '_').replace(/^_+|_+$/g, '') || 'panel';
  }
  function 块开始(键) { return '<!-- gal:' + 键 + ':start -->' }
  function 块结束(键) { return '<!-- gal:' + 键 + ':end -->' }
  /* 找这块：{ 起, 止, 内容 }（内容含两端换行，替换时整段重写，不用它再拼） */
  function 读块(文, 键) {
    var s = String(文 == null ? '' : 文);
    var 起 = 块开始(键), 止 = 块结束(键);
    var i = s.indexOf(起), j = s.indexOf(止);
    if (i < 0 || j < 0 || j < i) return null;
    return { 起: i, 止: j + 止.length, 内容: s.slice(i + 起.length, j) };
  }
  function 有gal块(文) { return String(文 == null ? '' : 文).indexOf('<!-- gal:') >= 0 }
  /* 写进去：有这块就原地换，没有就追加在末尾（别人的字一个都不动） */
  function 写块(文, 键, 内容) {
    var s = String(文 == null ? '' : 文);
    var c = String(内容 == null ? '' : 内容).replace(/^\n+/, '').replace(/\s+$/, '');
    var 块 = 块开始(键) + '\n' + c + '\n' + 块结束(键);
    var r = 读块(s, 键);
    if (r) return s.slice(0, r.起) + 块 + s.slice(r.止);
    if (!s.trim()) return 块;
    return s.replace(/\s+$/, '') + '\n\n' + 块 + '\n';
  }
  /* 只删这块（连带它前后多出来的空行）；删空了就返回 ''＝回落到模板自动那份 */
  function 删块(文, 键) {
    var s = String(文 == null ? '' : 文);
    var r = 读块(s, 键);
    if (!r) return s;
    var 前 = s.slice(0, r.起).replace(/\s+$/, '');
    var 后 = s.slice(r.止).replace(/^\s+/, '');
    if (!前) return 后;
    if (!后) return 前;
    return 前 + '\n\n' + 后;
  }

  /* ============================================================
     接口：建一条变量 / 一条正则（只有缺的时候才建）
     ------------------------------------------------------------
     已存在的一律直接返回 ''（调用方算「复用」）—— 绝不覆盖作者数据。
     ============================================================ */
  function 已正则(名) {
    try {
      var 们 = (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES)) ? REGEX_RULES : [];
      for (var i = 0; i < 们.length; i++) {
        if (们[i] && (String(们[i].name) === String(名) || String(们[i].id) === String(名))) return true;
      }
    } catch (e) {}
    return false;
  }
  function 建变量条目(名, d) {
    名 = String(名 == null ? '' : 名);
    if (!名 || 找变量(名)) return '';
    if (typeof newVarItem !== 'function') return '';
    if (typeof VARS === 'undefined' || !VARS || !Array.isArray(VARS.variables)) return '';
    var 定 = d || {};
    var v = newVarItem();
    v.title = 名;
    v.type = String(定.类型 || 'number');
    v.defaultValue = (定.默认 == null ? '' : String(定.默认));
    if (定.最小 != null && !isNaN(Number(定.最小))) v.最小 = Number(定.最小);
    if (定.最大 != null && !isNaN(Number(定.最大))) v.最大 = Number(定.最大);
    if (v.最小 != null || v.最大 != null) v.下限策略 = '固定';
    v.readMode = 'on_demand';
    v.description = String(定.说明 || '由 galgame 套装导入');
    v.order = VARS.variables.length;
    VARS.variables.push(v);
    return v.id;
  }
  function 建正则条目(名, d) {
    名 = String(名 == null ? '' : 名);
    if (!名 || 已正则(名)) return '';
    if (typeof REGEX_RULES === 'undefined' || !Array.isArray(REGEX_RULES)) return '';
    var 定 = d || {};
    /* 包里声明了 id 的就照那个 id 建 —— meta.接口 记的是「正则规则 id」，
       下一次导入还要按同一个 id 认回来（换了 id 就等于每导一次多一条）。
       只在没被占用时用；占用了（作者自己建过同 id）就当已有，直接复用。 */
    var 声id = String(定.id == null ? '' : 定.id).trim();
    var 用id = '';
    if (声id) {
      var 被占 = false;
      for (var i = 0; i < REGEX_RULES.length; i++) if (REGEX_RULES[i] && String(REGEX_RULES[i].id) === 声id) { 被占 = true; break }
      if (被占) return '';
      用id = 声id;
    }
    var 规 = {
      id: 用id || ('gal' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
      name: 名,
      /* 说明里要写清「从哪来的、该怎么删」—— 作者在正则页看到这条时，
         不该去手删（删了设定库那一节还在，下次套用又回来）。 */
      desc: '由 galgame 套装生成 —— 要删请回「美化 › galgame 套装」点「✕ 取消套用」',
      pattern: String(定.查找 || 定.pattern || '/^[\\s\\S]*$/'),
      replacement: String(定.替换 || 定.replacement || ''),
      targets: ['UserInput', 'AiOutput'], enabled: true,
      displayOnly: false, promptOnly: false, runOnEdit: true, order: 800
    };
    if (typeof 正则改动前 === 'function') 正则改动前();
    REGEX_RULES.push(规);
    return 规.id;
  }
  function 找依赖项(列, 键) {
    var k = String(键 == null ? '' : 键);
    for (var i = 0; i < (列 || []).length; i++) {
      var x = 列[i];
      if (!x || typeof x !== 'object') continue;
      var id = String(x.id == null ? '' : x.id);
      var 名 = String(x.名 != null ? x.名 : (x.name != null ? x.name : ''));
      if (id === k || 名 === k) return x;
    }
    return null;
  }
  function 问建接口(对) {
    try {
      if (typeof confirm !== 'function') return false;
      var C = String.fromCharCode(10);
      return !!confirm('这套模板要用到的接口，卡里还没有：' + C + C + (对.清单 || []).join(C) + C + C +
        '现在补上吗？（只建缺的；已经有的一个字都不改）');
    } catch (e) { return false }
  }
  /* ============================================================
     加载套装（用户 2026-10-18）
     ------------------------------------------------------------
     套装级「⬆ 导入套装」= 一次性把整包换成当前这一套 UI 模板：
       · 四个内建面板按 包里的 id / 类型 各装一份（整份覆盖，旧内容不残留）；
       · 上一次整套导入带来的自定义面板先清掉（作者自己建的不清）；
       · 包里有、套装里没有的面板 → 新增一块（标「来源套装」）；
       · 然后跟卡对齐接口：已有的复用，缺的**问一句**再建，绝不覆盖作者数据。
     **只换 UI 模板**：素材（媒体库.清单）与演出（STORY.图）这条路上一个字都不写。
     ============================================================ */
  function 面板页(项) {
    var p = (项 && 项.页面) || {};
    return { html: String(p.html || ''), css: String(p.css || ''), js: String(p.js || '') };
  }
  function 项依赖(项) {
    var d = (项 && 项.依赖 && typeof 项.依赖 === 'object') ? 项.依赖 : {};
    return {
      变量: Array.isArray(d.变量) ? 抄(d.变量) : [],
      正则: Array.isArray(d.正则) ? 抄(d.正则) : [],
      设定库: Array.isArray(d.设定库) ? 抄(d.设定库) : []
    };
  }
  function 项名(项, i) {
    return String((项 && (项.名 || 项.id)) || ('导入面板' + ((i || 0) + 1)));
  }
  function 按项找面板(项, 板们, 已用) {
    var id = String((项 && 项.id) || '');
    var i;
    if (id) {
      for (i = 0; i < 板们.length; i++) if (String(板们[i].id) === id) return 板们[i];
    }
    var 类 = String((项 && 项.类型) || '');
    if (类 && 类 !== 'custom') {
      for (i = 0; i < 板们.length; i++) {
        var p = 板们[i];
        if (!p.内建) continue;
        if (String(p.类型) === 类 && (已用 || []).indexOf(String(p.id)) < 0) return p;
      }
    }
    return null;
  }
  function 加载套装(包, 选项) {
    var 选 = (选项 && typeof 选项 === 'object') ? 选项 : {};
    var 项们 = (包 && Array.isArray(包.面板)) ? 包.面板 : [];
    if (!项们.length) { 说('包里一个面板都没有'); return null }
    var 模 = String((包.meta && 包.meta.名) || 包.名 || '导入的套装');
    var 库 = 读库();
    var 记 = { 名: 模, 面板: [], 替换: [], 保留: [], 新增: [], 移除: [], 接口: null,
      变量: [], 正则: [], 词条: [], 应用: [], 跳过: [], 前库: 抄(库) };
    /* ① 先清上一次整套导入留下的（旧模板内容不残留） */
    var 保 = [];
    (Array.isArray(库.面板) ? 库.面板 : []).forEach(function (x) {
      if (x && x.来源套装) 记.移除.push(String(x.id)); else 保.push(x);
    });
    库.面板 = 保;
    库.顺序 = (Array.isArray(库.顺序) ? 库.顺序 : []).filter(function (id) { return 记.移除.indexOf(String(id)) < 0 });
    if (!库.覆盖 || typeof 库.覆盖 !== 'object' || Array.isArray(库.覆盖)) 库.覆盖 = {};
    记.移除.forEach(function (id) { delete 库.覆盖[String(id)] });
    /* ② 先算计划：已有模板 / 自定义面板 = 有内容，**不静默覆盖**。
       整包替换前问一句；作者说保留就保留原内容，只装缺的那几块。 */
    var 板们 = 内建面板们().concat(库.面板.map(自定义对象));
    var 已用 = [];
    var 计划 = [];
    项们.forEach(function (项, i) {
      if (!项 || typeof 项 !== 'object') return;
      var 目标 = 按项找面板(项, 板们, 已用);
      var 页 = 面板页(项), 依 = 项依赖(项);
      var 覆 = {
        名: 项名(项, i),
        参数: (项.参数 && typeof 项.参数 === 'object') ? 抄(项.参数) : {},
        页面: 页, 依赖: 依, 时间: Date.now(), 来源: '套装'
      };
      var 有内容 = false;
      if (目标) {
        已用.push(String(目标.id));
        /* **上一次套装导入留下的覆盖不算「作者的模板」**——再导一套就该整包换掉；
           单面板导入过 / 自定义面板里已有页面 = 作者的内容，才需要问一句。 */
        var 旧覆 = 库.覆盖[String(目标.id)];
        if (旧覆 && String(旧覆.来源 || '') !== '套装') 有内容 = true;
        if (!有内容) {
          for (var j = 0; j < 库.面板.length; j++) {
            if (库.面板[j] && String(库.面板[j].id) === String(目标.id)) { 有内容 = true; break }
          }
        }
      }
      计划.push({ 项: 项, i: i, 目标: 目标, 页: 页, 依: 依, 覆: 覆, 有内容: 有内容 });
    });
    var 要换 = 计划.filter(function (x) { return x.目标 && x.有内容 });
    var 换不换 = 选.替换已有;
    if (换不换 == null) {
      if (!要换.length) 换不换 = true;
      else if (typeof confirm === 'function') {
        try {
          var C = String.fromCharCode(10);
          换不换 = !!confirm('这套模板里有 ' + 要换.length + ' 块面板在套装里已经有模板 / 是自定义面板：' + C +
            要换.map(function (x) { return '· ' + x.目标.名 }).join(C) + C + C +
            '用包里的版本替换它们吗？' + C +
            '（选「取消」= 保留现在的模板，只装缺的面板；素材绑定与演出数据在任何情况下都不会动）');
        } catch (e) { 换不换 = false }
      } else 换不换 = false;
    }
    if (换不换 !== true) {
      计划.forEach(function (x) {
        if (x.目标 && x.有内容) {
          x.保留 = true;
          记.保留.push(String(x.目标.id));
          记.跳过.push('保留已有模板「' + x.目标.名 + '」（没覆盖）');
        }
      });
    }
    /* ③ 一块一块装（整份覆盖，不和旧模板合并；保留的那几块一根手指都不碰） */
    计划.forEach(function (x) {
      if (x.保留) return;
      var 目标 = x.目标, 页 = x.页, 依 = x.依, 覆 = x.覆;
      if (目标) {
        var 目标id = String(目标.id);
        库.覆盖[目标id] = 覆;
        记.面板.push({ id: 目标id, 名: 目标.名, 模板: 覆.名, 有页: !!(页.html || 页.css || 页.js) });
        记.替换.push(目标id);
        return;
      }
      /* 套装里没有这块面板 → 新增（页面直接落在行上） */
      var 新id = 新面板id();
      while (板们.some(function (y) { return String(y.id) === 新id }) || 库.面板.some(function (y) { return String(y.id) === 新id })) 新id = 新面板id();
      库.面板.push({ id: 新id, 名: 覆.名, 副: '套装模板 · ' + 模, 页面: 页,
        依赖: 依, 来源套装: 模, 说明: '由套装「' + 模 + '」带进来的面板。' });
      库.顺序 = (库.顺序 || []).concat([新id]);
      记.面板.push({ id: 新id, 名: 覆.名, 模板: 覆.名, 有页: !!(页.html || 页.css || 页.js) });
      记.新增.push(新id);
    });
    存库(库);
    /* ②·五 套装里带了前端页 → 收进轮播（用户 2026-10-18）：
       前端页模板要**自带另外三块**，这样以后在 ◀ ▶ 里切一格就是整套换，
       而不是换了一张皮、另外三块还留在上一套。 */
    try {
      var 前项 = null;
      项们.forEach(function (x) {
        if (前项 || !x) return;
        if (String(x.类型 || '') === 'frontpage' || String(x.id || '') === 'front') 前项 = x;
      });
      if (前项) {
        var 带 = 项们.filter(function (x) { return x && x !== 前项 && 自带面板类(x) });
        var 前名 = String((前项.名 || 模 || '前端页'));
        var 记前 = 加前端模板(前名, 面板页(前项),
          (前项.参数 && typeof 前项.参数 === 'object') ? 抄(前项.参数) : {},
          项依赖(前项), '套装', 带);
        if (记前 && 存前端当前(记前.id, { 只记: true })) 记.前端模板 = String(记前.id);
        else if (记前) 记.跳过.push('前端页模板进了库，但没设成当前那一格');
      }
    } catch (e) { 记.跳过.push('前端页模板没进轮播：' + ((e && e.message) || e)) }
    /* ③ 接口对齐：已有的复用，缺的按作者的选择建 */
    var 对 = 接口对齐(包);
    记.接口 = 对;
    if (对.缺.length) {
      var 建 = false;
      if (选.建缺 === true) 建 = true;
      else if (选.建缺 === false) 建 = false;
      else 建 = 问建接口(对);
      if (建) {
        var 补 = 补接口(包, 对);
        记.变量 = 补.变量; 记.正则 = 补.正则;
        记.跳过 = 记.跳过.concat(补.跳过);
      } else {
        记.跳过.push('接口没建：' + 对.清单.join('、'));
      }
    }
    记.后库 = 读库();
    return 封收据(记);
  }
  /* 只建「缺的」接口；已经在卡里的原样复用（绝不覆盖作者数据） */
  function 补接口(包, 对齐) {
    var 记 = { 变量: [], 正则: [], 跳过: [] };
    var 项们 = (包 && Array.isArray(包.面板)) ? 包.面板 : [];
    var 对 = 对齐 || 接口对齐(包);
    var 变列 = [], 规列 = [];
    项们.forEach(function (项) { var d = 项依赖(项); 变列 = 变列.concat(d.变量); 规列 = 规列.concat(d.正则) });
    (对.缺 || []).forEach(function (x) {
      if (!x) return;
      if (x.类 === '变量') {
        if (找变量(x.键)) { 记.跳过.push('变量 ' + x.键 + '（卡里已有，复用）'); return }
        var d = 找依赖项(变列, x.键);
        if (!d) { 记.跳过.push('变量 ' + x.键 + '（包里没带定义）'); return }
        var id = 建变量条目(x.键, d);
        if (id) 记.变量.push(id); else 记.跳过.push('变量 ' + x.键 + '（这个环境建不了）');
        return;
      }
      if (x.类 === '正则') {
        if (已正则(x.键)) { 记.跳过.push('正则 ' + x.键 + '（卡里已有，复用）'); return }
        var r = 找依赖项(规列, x.键);
        if (!r) { 记.跳过.push('正则 ' + x.键 + '（包里没带定义）'); return }
        var rid = 建正则条目(x.键, r);
        if (rid) 记.正则.push(rid); else 记.跳过.push('正则 ' + x.键 + '（这个环境建不了）');
      }
    });
    if (记.变量.length) { try { if (typeof vSaveVars === 'function') vSaveVars() } catch (e) {} }
    if (记.正则.length) { try { if (typeof STORE !== 'undefined' && STORE.saveRegex) STORE.saveRegex() } catch (e) {} }
    return 封收据(记);
  }

  /* ============================================================
     自动落地（一键套用）：变量 / 正则 / 设定库词条
     ------------------------------------------------------------
     设定库那一节复用 data-ap-fmt-save 那条路（存应用格式 → 安排同步格式），
     不另起一套 —— 所以两边的行为一字不差。
     落地记录留着，能「撤销本次导入」。
     ============================================================ */
  function 落地套装(包, 选中下标) {
    var 记 = { 变量: [], 正则: [], 词条: [], 应用: [], 跳过: [] };
    var 项们 = 包.面板.filter(function (x, i) { return !选中下标 || 选中下标.indexOf(i) >= 0 });
    项们.forEach(function (项, k) {
      var 目 = app新增('gal-custom');
      目.来源面板id = '';
      目.标题 = String(项.名 || ('导入面板' + (k + 1)));
      目.参数 = {
        标题: 目.标题,
        页面html: String((项.页面 && 项.页面.html) || ''),
        页面css: String((项.页面 && 项.页面.css) || ''),
        页面js: String((项.页面 && 项.页面.js) || '')
      };
      APPS.items.push(目);
      记.应用.push({ id: 目.id, 名: 目.标题 });
    });
    var 要变 = 汇总依赖(项们, '变量');
    Object.keys(要变).forEach(function (名) {
      var id = 建变量条目(名, 要变[名]);
      if (id) 记.变量.push(id);
      else 记.跳过.push('变量 ' + 名 + (找变量(名) ? '（卡里已有）' : '（这个环境建不了）'));
    });
    var 要规 = 汇总依赖(项们, '正则');
    Object.keys(要规).forEach(function (名) {
      var id = 建正则条目(名, 要规[名]);
      if (id) 记.正则.push(id);
      else 记.跳过.push('正则 ' + 名 + (已正则(名) ? '（同名已有）' : '（这个环境建不了）'));
    });
    /* ============================================================
       **每一块面板的「设定库」那一段写进它自己那块应用项，而且带块标记。**
       ------------------------------------------------------------
       原来是「把所有面板的设定库节全拼成一段，塞进第一块应用项的格式正文」——
       于是取消其中一块时只能整段快照还原，别人那几段被一起冲掉
       （先套 A 再套 B 再取消 A → B 没了）。
       现在：一块面板一个应用项、一段格式、一对块标记，各删各的。
       ============================================================ */
    if (记.应用.length) {
      var C = String.fromCharCode(10);
      var 首目 = APPS.items.length - 记.应用.length;
      项们.forEach(function (项, k) {
        var 要词 = 汇总依赖([项], '设定库');
        var 名们 = Object.keys(要词);
        if (!名们.length) return;
        var i目 = 首目 + k;
        var it = APPS.items[i目];
        if (!it) return;
        var 键 = 块键(项.名);
        var 段 = 名们.map(function (名) { return '### ' + 名 + C + String(要词[名].正文 || '') }).join(C + C);
        var 题 = (名们.length === 1) ? 名们[0] : ('导入的 galgame 套装（' + 名们.length + ' 节）');
        var 基 = 写块(String(it.格式正文 || ''), 键, 段);
        记.词条.push({ id: it.id, 键: 键, 题: 题 });
        try { 存应用格式(i目, 基, 题) } catch (e) { 记.跳过.push('格式规定没写进去：' + ((e && e.message) || e)) }
      });
    }
    记.应用.forEach(function (x) {
      var k = -1;
      for (var i = 0; i < APPS.items.length; i++) if (APPS.items[i] && APPS.items[i].id === x.id) { k = i; break }
      if (k < 0) return;
      try { app导出(k, true) } catch (e) { 记.跳过.push('「' + x.名 + '」没导出：' + ((e && e.message) || e)) }
    });
    try { if (typeof vSaveVars === 'function') vSaveVars() } catch (e) {}
    try { if (typeof STORE !== 'undefined' && STORE.saveRegex) STORE.saveRegex() } catch (e) {}
    try { if (typeof STORE !== 'undefined' && STORE.saveApps) STORE.saveApps() } catch (e) {}
    try { if (typeof 安排同步格式 === 'function') 安排同步格式() } catch (e) {}
    return 封收据(记);
  }
  /* 这块面板现在在卡里吗？（按 名 在 APPS / REGEX 里找 —— 不额外存状态，
     刷新后照样能认出来，避免"记录丢了就取消不掉"。） */
  /* 自定义应用稳定归属：来源面板id === 本地面板.id。
     字段缺失=旧数据；空串=明确无本地归属（外部包落地）。 */
  function 应用来源id(it) {
    if (!it || !Object.prototype.hasOwnProperty.call(it, '来源面板id')) return null;
    return it.来源面板id == null ? '' : String(it.来源面板id);
  }
  function 应用id相同(a, b) {
    return a != null && b != null && String(a) === String(b);
  }
  function 同名自定义应用(名) {
    var 出 = [];
    try {
      if (typeof APPS !== 'undefined' && APPS && APPS.items) {
        for (var i = 0; i < APPS.items.length; i++) {
          var it = APPS.items[i];
          if (it && it.模板 === 'gal-custom' && String(it.标题) === String(名)) 出.push(it);
        }
      }
    } catch (e) {}
    return 出;
  }
  function 同名自定义面板们(名) {
    try {
      if (typeof 当前完整面板们 !== 'function') return [];
      var 列 = 当前完整面板们();
      if (!Array.isArray(列)) {
        if (列 && Array.isArray(列.items)) 列 = 列.items;
        else return [];
      }
      return 列.filter(function (p) {
        return p && p.类型 === 'custom' && String(p.名) === String(名);
      });
    } catch (e) { return [] }
  }
  function 识别面板应用(面板) {
    var 结果 = { 精确: [], 旧: null, 有歧义: false, 错误: '' };
    if (!面板) return 结果;
    var 项们 = [];
    try {
      if (typeof APPS !== 'undefined' && APPS && APPS.items) 项们 = APPS.items;
    } catch (e) {}
    if (面板.类型 !== 'custom') {
      for (var i = 0; i < 项们.length; i++) {
        var 项 = 项们[i];
        if (项 && 应用id相同(项.模板, 面板.id)) 结果.精确.push(项);
      }
      return 结果;
    }
    var 同名 = 同名自定义应用(面板.名);
    for (var j = 0; j < 项们.length; j++) {
      var it = 项们[j];
      if (!it || it.模板 !== 'gal-custom') continue;
      var 源 = 应用来源id(it);
      /* 已标记时只按 id 认，标题不再参与。 */
      if (源 !== null && 应用id相同(源, 面板.id)) 结果.精确.push(it);
    }
    if (结果.精确.length) return 结果;
    /* 旧数据无来源字段：全应用唯一，且当前完整面板里同名 custom 唯一并 id 对得上。 */
    if (同名.length === 1 && 应用来源id(同名[0]) === null) {
      var 面板们 = 同名自定义面板们(面板.名);
      if (面板们.length === 1 && 应用id相同(面板们[0].id, 面板.id)) {
        结果.旧 = 同名[0];
        return 结果;
      }
    }
    if (同名.length) {
      结果.有歧义 = true;
      结果.错误 = 同名.length > 1
        ? '多个同名自定义应用项无法判断归属；已保留全部内容'
        : '同名应用项无法唯一归属到本面板（同名本地面板不唯一或来源标记不符）；已保留全部内容';
    }
    return 结果;
  }
  function 已套用(面板) {
    if (!面板) return false;
    var 扩装 = 扩展();
    if (扩装 && typeof 扩装.是扩展面板 === 'function' && 扩装.是扩展面板(面板) && typeof 扩装.已套用 === 'function') {
      try { return !!扩装.已套用(面板) } catch (e) {}
    }
    try {
      var 认 = 识别面板应用(面板);
      return 认.精确.length > 0 || !!认.旧;
    } catch (e) {}
    return false;
  }

  /* 取消这一块面板：把它写进卡里的 正则 / 应用项 / 格式规定 全撤掉，
     变量不删（可能别处还在用），并在公示里说一句。 */
  var 取消套用待重试 = Object.create(null);

  function 取消套用收据键(id) {
    return JSON.stringify([STORE.project,STORE.vault,id]);
  }
  function 落取消套用(键, 记) {
    var 收据 = 取消套用待重试[键];
    if (!收据) {
      收据 = 封收据(记);
      取消套用待重试[键] = 收据;
    }
    function 收束(r) {
      if (!r || r.ok === true || r.完成 || r.服务已接受 !== true) delete 取消套用待重试[键];
      return r;
    }
    function 失败(e) {
      if (!e || e.服务已接受 !== true) delete 取消套用待重试[键];
      throw e;
    }
    var 结果;
    try { 结果 = 撤销落地(收据); }
    catch (e) { return 失败(e); }
    return 结果 && typeof 结果.then === 'function' ? 结果.then(收束, 失败) : 收束(结果);
  }

  function 取消套用面板(id) {
    var 面板 = 找面板(id);
    if (!面板) return {ok:false,因为:'找不到这块面板'};
    var 键 = 取消套用收据键(id);
    if (取消套用待重试[键]) return 落取消套用(键);
    var 扩卸 = 扩展();
    if (扩卸 && typeof 扩卸.是扩展面板 === 'function' && 扩卸.是扩展面板(面板) && typeof 扩卸.取消套用 === 'function') {
      var 结果 = 扩卸.取消套用(面板);
      function 已取消(r) { return r?.ok === false || r === false || 已套用(面板) ? {ok:false,因为:r?.因为 || '面板仍在使用'} : {ok:true}; }
      return 结果?.then ? 结果.then(已取消) : 已取消(结果);
    }
    var 名 = String(面板.名 || '');
    var 认 = 识别面板应用(面板);
    if (!认.精确.length && !认.旧 && 认.有歧义)
      return {ok:false,因为:认.错误 || '无法判断应用项归属；未删除任何内容'};
    var 命中们 = 认.精确.length ? 认.精确 : (认.旧 ? [认.旧] : []);
    var 记 = { 变量: [], 正则: [], 应用: [], 词条: [] };
    for (var i = 0; i < 命中们.length; i++) {
      var it = 命中们[i];
      记.应用.push({ id: it.id, 名: 名 });
      if (it.格式标题 || it.格式正文) 记.词条.push({ id: it.id, 键: 块键(名) });
    }
    return 落取消套用(键, 记);
  }

  function 撤回导入库(记) {
    function 有(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
    function 取值(o, k) { return 有(o, k) ? o[k] : undefined; }
    function 普通对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
    function 抄(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
    function 编号(x) { return x && x.id !== undefined && x.id !== null ? String(x.id) : null; }
    function 同(a, b) {
      if (a === b) return true;
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
      if (Array.isArray(a) !== Array.isArray(b)) return false;
      var ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      return ka.every(function (k) { return 有(b, k) && 同(a[k], b[k]); });
    }

    function 表型(x) {
      if (Array.isArray(x)) return '数组';
      if (普通对象(x)) return '对象';
      return null;
    }
    function 表id集(x) {
      var 出 = new Set();
      if (Array.isArray(x)) {
        x.forEach(function (v) {
          var k = 编号(v);
          if (k !== null) 出.add(k);
        });
      } else if (普通对象(x)) {
        Object.keys(x).forEach(function (k) { 出.add(k); });
      }
      return 出;
    }
    function 表差(现, 终) {
      var a = 表id集(现), b = 表id集(终), 删 = [], 添 = [];
      a.forEach(function (k) { if (!b.has(k)) 删.push(k); });
      b.forEach(function (k) { if (!a.has(k)) 添.push(k); });
      return { 删: 删, 添: 添 };
    }
    function 表索引(x) {
      var 出 = new Map();
      if (Array.isArray(x)) {
        x.forEach(function (v) {
          var k = 编号(v);
          if (k !== null && !出.has(k)) 出.set(k, v);
        });
      } else if (普通对象(x)) {
        Object.keys(x).forEach(function (k) { 出.set(k, x[k]); });
      }
      return 出;
    }

    function 插回(列, 待, 前表, 前索引) {
      var 在 = 表id集(列), 位 = new Map();
      前表.forEach(function (x, i) {
        var k = 编号(x);
        if (k !== null && !位.has(k)) 位.set(k, i);
      });
      待.forEach(function (k) {
        if (在.has(k) || !前索引.has(k)) return;
        var i = 位.has(k) ? 位.get(k) : -1;
        var at = -1, j, kk, pos;
        if (i >= 0) {
          for (j = i - 1; j >= 0; j--) {
            kk = 编号(前表[j]);
            if (kk !== null && 在.has(kk)) {
              pos = 列.findIndex(function (x) { return 编号(x) === kk; });
              if (pos >= 0) at = pos + 1;
              break;
            }
          }
          if (at < 0) {
            for (j = i + 1; j < 前表.length; j++) {
              kk = 编号(前表[j]);
              if (kk !== null && 在.has(kk)) {
                pos = 列.findIndex(function (x) { return 编号(x) === kk; });
                if (pos >= 0) at = pos;
                break;
              }
            }
          }
        }
        if (at < 0) at = 列.length;
        列.splice(at, 0, 抄(前索引.get(k)));
        在.add(k);
      });
    }

    function 并数组(前, 后, 现) {
      var 前索引 = 表索引(前), 后索引 = 表索引(后), 现索引 = 表索引(现);
      var 出 = [], 已 = new Set();

      现.forEach(function (x) {
        var k = 编号(x);
        if (k === null) { 出.push(抄(x)); return; }
        if (已.has(k)) return;
        已.add(k);
        if (!后索引.has(k)) { 出.push(抄(x)); return; }
        var q = 后索引.get(k);
        if (!同(x, q)) { 出.push(抄(x)); return; }
        if (前索引.has(k)) 出.push(抄(前索引.get(k)));
      });

      var 待 = [];
      前.forEach(function (x) {
        var k = 编号(x);
        if (k !== null && !后索引.has(k) && !现索引.has(k) && 待.indexOf(k) < 0) 待.push(k);
      });
      插回(出, 待, 前, 前索引);
      return 出;
    }

    function 并对象(前, 后, 现) {
      var 出 = {};
      Object.keys(现).forEach(function (k) {
        if (有(后, k)) {
          if (同(后[k], 现[k])) {
            if (有(前, k)) 出[k] = 抄(前[k]);
          } else {
            出[k] = 抄(现[k]);
          }
        } else {
          出[k] = 抄(现[k]);
        }
      });
      Object.keys(前).forEach(function (k) {
        if (!有(后, k) && !有(现, k) && !有(出, k)) 出[k] = 抄(前[k]);
      });
      return 出;
    }

    function 合并实体表(前, 后, 现, 有前, 有后, 有现) {
      function 成(有无, 值) {
        var 差 = 表差(现, 有无 ? 值 : undefined);
        return { 有: 有无, 值: 值, 删: 差.删, 添: 差.添 };
      }

      if (!有后) {
        if (!有现) return 有前 ? 成(true, 抄(前)) : 成(false);
        return 成(true, 抄(现));
      }
      if (!有现) return 成(false);
      if (同(后, 现)) return 有前 ? 成(true, 抄(前)) : 成(false);

      var 后型 = 表型(后), 现型 = 表型(现);
      if (!后型 || !现型 || 后型 !== 现型) return 成(true, 抄(现));

      if (!有前) {
        var 空 = 后型 === '数组' ? [] : {};
        var 无前 = 后型 === '数组' ? 并数组(空, 后, 现) : 并对象(空, 后, 现);
        return 成(true, 无前);
      }

      var 前型 = 表型(前);
      if (!前型 || 前型 !== 后型) return 成(true, 抄(现));

      var 终 = 后型 === '数组' ? 并数组(前, 后, 现) : 并对象(前, 后, 现);
      return 成(true, 终);
    }

    function 合并字段(前, 后, 现, 有前, 有后, 有现) {
      if (有后) {
        if (!有现) return { 有: false };
        if (同(后, 现)) return 有前 ? { 有: true, 值: 抄(前) } : { 有: false };
        if (!有前) return { 有: true, 值: 抄(现) };

        if (普通对象(前) && 普通对象(后) && 普通对象(现)) {
          var 出 = 抄(现), 键 = {};
          Object.keys(前).forEach(function (k) { 键[k] = 1; });
          Object.keys(后).forEach(function (k) { 键[k] = 1; });
          Object.keys(键).forEach(function (k) {
            var r = 合并字段(取值(前, k), 取值(后, k), 取值(现, k), 有(前, k), 有(后, k), 有(现, k));
            if (r.有) 出[k] = r.值; else delete 出[k];
          });
          return { 有: true, 值: 出 };
        }
        return { 有: true, 值: 抄(现) };
      }

      if (!有现) return 有前 ? { 有: true, 值: 抄(前) } : { 有: false };
      return { 有: true, 值: 抄(现) };
    }

    function 三路单值(前, 后, 现, 有前, 有后, 有现) {
      if (有后) {
        if (!有现) return { 有: false };
        if (同(后, 现)) return 有前 ? { 有: true, 值: 抄(前) } : { 有: false };
        return { 有: true, 值: 抄(现) };
      }
      if (!有现) return 有前 ? { 有: true, 值: 抄(前) } : { 有: false };
      return { 有: true, 值: 抄(现) };
    }

    function 序id(x) {
      if (x && typeof x === 'object') return 编号(x);
      return x === undefined || x === null ? null : String(x);
    }
    function 序id列(x) {
      var 出 = [], 见 = new Set();
      (Array.isArray(x) ? x : []).forEach(function (v) {
        var k = 序id(v);
        if (k !== null && !见.has(k)) { 见.add(k); 出.push(k); }
      });
      return 出;
    }
    function 序相对同(后, 现) {
      var a = 序id列(后), b = 序id列(现);
      var a集 = new Set(a), b集 = new Set(b);
      var a投 = a.filter(function (k) { return b集.has(k); });
      var b投 = b.filter(function (k) { return a集.has(k); });
      if (a投.length !== b投.length) return false;
      for (var i = 0; i < a投.length; i++) if (a投[i] !== b投[i]) return false;
      return true;
    }

    function 合并顺序(前, 后, 现, 有前, 有后, 有现, 信息) {
      var 前表 = Array.isArray(前) ? 前 : null;
      var 后表 = Array.isArray(后) ? 后 : null;

      function 有效(k) {
        return k !== null && (信息.终id.has(k) || !信息.全id.has(k));
      }
      function 找位(表, k) {
        for (var i = 0; i < 表.length; i++) if (序id(表[i]) === k) return i;
        return -1;
      }
      function 过滤当前(表) {
        var 出 = [], 见 = new Set();
        表.forEach(function (x) {
          var k = 序id(x);
          if (k !== null) {
            if (见.has(k)) return;
            if (信息.全id.has(k) && !信息.终id.has(k)) return;
          }
          出.push(抄(x));
          if (k !== null) 见.add(k);
        });
        return 出;
      }
      function 插序(出, 待, 锚) {
        var 在 = new Set(), 位 = new Map(), 原 = new Map(), 已待 = new Set();
        出.forEach(function (x) {
          var k = 序id(x);
          if (k !== null) 在.add(k);
        });
        var 锚表 = Array.isArray(锚) ? 锚 : [];
        锚表.forEach(function (x, i) {
          var k = 序id(x);
          if (k !== null && !位.has(k)) { 位.set(k, i); 原.set(k, x); }
        });
        待.forEach(function (k) {
          if (k === null || 在.has(k) || 已待.has(k)) return;
          已待.add(k);
          var i = 位.has(k) ? 位.get(k) : -1;
          var at = -1, j, kk, p;
          if (i >= 0) {
            for (j = i - 1; j >= 0; j--) {
              kk = 序id(锚表[j]);
              if (kk !== null && 在.has(kk)) {
                p = 找位(出, kk);
                if (p >= 0) at = p + 1;
                break;
              }
            }
            if (at < 0) {
              for (j = i + 1; j < 锚表.length; j++) {
                kk = 序id(锚表[j]);
                if (kk !== null && 在.has(kk)) {
                  p = 找位(出, kk);
                  if (p >= 0) at = p;
                  break;
                }
              }
            }
          }
          if (at < 0) at = 出.length;
          出.splice(at, 0, 抄(原.has(k) ? 原.get(k) : k));
          在.add(k);
        });
        return 出;
      }
      function 并固定(目标, 固定, 当前) {
        var 出 = 目标.slice(), 在 = new Set();
        出.forEach(function (x) {
          var k = 序id(x);
          if (k !== null) 在.add(k);
        });
        固定.forEach(function (x) {
          var k = 序id(x);
          if (k !== null && 在.has(k)) return;
          var idx = 当前.indexOf(x), at = -1, j, kk, p;
          if (idx >= 0) {
            for (j = idx - 1; j >= 0; j--) {
              kk = 序id(当前[j]);
              if (kk !== null && 在.has(kk)) {
                p = 找位(出, kk);
                if (p >= 0) at = p + 1;
                break;
              }
            }
            if (at < 0) {
              for (j = idx + 1; j < 当前.length; j++) {
                kk = 序id(当前[j]);
                if (kk !== null && 在.has(kk)) {
                  p = 找位(出, kk);
                  if (p >= 0) at = p;
                  break;
                }
              }
            }
            if (at < 0) at = Math.min(idx, 出.length);
          } else {
            at = 出.length;
          }
          出.splice(at, 0, 抄(x));
          if (k !== null) 在.add(k);
        });
        return 出;
      }
      function 加列(已出, 现id集, 含前) {
        var 加 = [], 见 = new Set();
        var 后id集 = new Set(序id列(后表));
        已出.forEach(function (x) {
          var k = 序id(x);
          if (k !== null) 见.add(k);
        });
        function 可加(k) {
          return k !== null && 有效(k) && !见.has(k) && !现id集.has(k);
        }
        if (含前 && 前表) {
          前表.forEach(function (x) {
            var k = 序id(x);
            if (!可加(k)) return;
            if (后id集.has(k) && !信息.添.has(k)) return;
            加.push(k); 见.add(k);
          });
        }
        信息.添.forEach(function (k) {
          if (可加(k)) { 加.push(k); 见.add(k); }
        });
        return 加;
      }

      if (!有现) {
        if (有后) return { 有: false };
        if (!有前) return { 有: false };
        if (!Array.isArray(前)) return { 有: true, 值: 抄(前) };

        var 复原 = [], 见复 = new Set();
        前.forEach(function (x) {
          var k = 序id(x);
          if (k === null) { 复原.push(抄(x)); return; }
          if (见复.has(k) || !有效(k)) return;
          见复.add(k);
          复原.push(抄(x));
        });
        var 补 = [];
        信息.添.forEach(function (k) {
          if (有效(k) && !见复.has(k)) { 补.push(k); 见复.add(k); }
        });
        插序(复原, 补, 前);
        return { 有: true, 值: 复原 };
      }

      if (!Array.isArray(现)) return { 有: true, 值: 抄(现) };

      if (!有后 || !Array.isArray(后)) {
        var 作者序 = 过滤当前(现);
        var 现id集 = new Set(序id列(现));
        var 作者补 = 加列(作者序, 现id集, false);
        插序(作者序, 作者补, 前表);
        return { 有: true, 值: 作者序 };
      }

      var 后ids = new Set(序id列(后));
      var 现ids = new Set(序id列(现));
      var 基 = 过滤当前(现);
      var 改序 = !序相对同(后, 现);
      var 出;

      if (改序) {
        出 = 基;
        var 重排补 = 加列(出, 现ids, true);
        插序(出, 重排补, 前表);
      } else {
        var 前基 = [], 见前 = new Set();
        if (前表) {
          前表.forEach(function (x) {
            var k = 序id(x);
            if (k === null || 见前.has(k) || !有效(k)) return;
            if (!现ids.has(k) && 后ids.has(k) && !信息.添.has(k)) return;
            见前.add(k);
            前基.push(抄(x));
          });
        }

        var 前基id = new Set();
        前基.forEach(function (x) {
          var k = 序id(x);
          if (k !== null) 前基id.add(k);
        });
        var 固定 = [];
        基.forEach(function (x) {
          var k = 序id(x);
          if (k === null || !前基id.has(k)) 固定.push(x);
        });

        出 = 并固定(前基, 固定, 基);
        var 顺补 = 加列(出, 现ids, false);
        插序(出, 顺补, 前表);
      }

      if (出.length) return { 有: true, 值: 出 };
      if (同(后, 现)) {
        if (!有前) return { 有: false };
        return { 有: true, 值: Array.isArray(前) ? [] : 抄(前) };
      }
      return { 有: true, 值: 出 };
    }

    if (!记 || !有(记, '前库') || !有(记, '后库')) {
      throw new Error('撤回导入库：缺少导入记录里的前库或后库。');
    }
    var 前库 = 记.前库, 后库 = 记.后库;
    if (!普通对象(前库) || !普通对象(后库)) {
      throw new Error('撤回导入库：导入记录里的前库或后库无效。');
    }

    var 现库;
    try {
      现库 = 读库();
    } catch (e) {
      throw new Error('撤回导入库：读取当前库失败。' + (e && e.message ? ' ' + e.message : ''));
    }
    if (!普通对象(现库)) throw new Error('撤回导入库：当前库无效。');

    var 新库 = 抄(现库) || {}, 键 = {};
    [前库, 后库, 现库].forEach(function (o) {
      Object.keys(o).forEach(function (k) { 键[k] = 1; });
    });

    var 面板结果 = null, 模板结果 = null;

    Object.keys(键).forEach(function (k) {
      if (k === '顺序' || k === '前端当前') return;

      var 前 = 取值(前库, k), 后 = 取值(后库, k), 现 = 取值(现库, k);
      var 有前 = 有(前库, k), 有后 = 有(后库, k), 有现 = 有(现库, k);
      var r;

      if (k === '面板') {
        r = 合并实体表(前, 后, 现, 有前, 有后, 有现);
        面板结果 = r;
      } else if (k === '前端模板') {
        r = 合并实体表(前, 后, 现, 有前, 有后, 有现);
        模板结果 = r;
      } else if (k === '覆盖') {
        if (表型(前) || 表型(后) || 表型(现)) {
          r = 合并实体表(前, 后, 现, 有前, 有后, 有现);
        } else {
          r = 合并字段(前, 后, 现, 有前, 有后, 有现);
        }
      } else {
        r = 合并字段(前, 后, 现, 有前, 有后, 有现);
      }

      if (r.有) 新库[k] = r.值; else delete 新库[k];
    });

    var 终面板值 = 有(新库, '面板') ? 新库['面板'] : undefined;
    var 终面板id = 表id集(终面板值);
    var 面板全id = new Set();
    [表id集(取值(前库, '面板')), 表id集(取值(后库, '面板')),
     表id集(取值(现库, '面板')), 终面板id].forEach(function (集) {
      集.forEach(function (k) { 面板全id.add(k); });
    });

    var 终模板值 = 有(新库, '前端模板') ? 新库['前端模板'] : undefined;
    var 终模板id = 表id集(终模板值);
    var 模板全id = new Set();
    [表id集(取值(前库, '前端模板')), 表id集(取值(后库, '前端模板')),
     表id集(取值(现库, '前端模板')), 终模板id].forEach(function (集) {
      集.forEach(function (k) { 模板全id.add(k); });
    });

    if (有(前库, '顺序') || 有(后库, '顺序') || 有(现库, '顺序')) {
      var 顺序信息 = {
        终id: 终面板id,
        全id: 面板全id,
        添: new Set(面板结果 ? 面板结果.添 : [])
      };
      var 顺序结果 = 合并顺序(
        取值(前库, '顺序'), 取值(后库, '顺序'), 取值(现库, '顺序'),
        有(前库, '顺序'), 有(后库, '顺序'), 有(现库, '顺序'),
        顺序信息
      );
      if (顺序结果.有) 新库['顺序'] = 顺序结果.值; else delete 新库['顺序'];
    }

    if (有(前库, '前端当前') || 有(后库, '前端当前') || 有(现库, '前端当前')) {
      var 前指针有 = 有(前库, '前端当前'), 后指针有 = 有(后库, '前端当前'), 现指针有 = 有(现库, '前端当前');
      var 前指针 = 取值(前库, '前端当前'), 后指针 = 取值(后库, '前端当前'), 现指针 = 取值(现库, '前端当前');
      var 指针结果 = 三路单值(前指针, 后指针, 现指针, 前指针有, 后指针有, 现指针有);

      function 指针id(v) {
        if (v && typeof v === 'object') return 编号(v);
        return v === undefined || v === null ? null : String(v);
      }
      function 指针有效(v) {
        var id = 指针id(v);
        if (id === null) return true;
        if (终模板id.has(id)) return true;
        if (!模板全id.has(id)) return true;
        if (前指针有 && 同(v, 前指针) && !表id集(取值(前库, '前端模板')).has(id)) return true;
        return false;
      }

      if (指针结果.有 && !指针有效(指针结果.值)) {
        if (前指针有 && 指针有效(前指针)) {
          指针结果 = { 有: true, 值: 抄(前指针) };
        } else if (后指针有 && 指针有效(后指针)) {
          指针结果 = { 有: true, 值: 抄(后指针) };
        } else if (现指针有 && 指针有效(现指针)) {
          指针结果 = { 有: true, 值: 抄(现指针) };
        } else {
          指针结果 = { 有: false };
        }
      }

      if (指针结果.有) 新库['前端当前'] = 指针结果.值;
      else delete 新库['前端当前'];
    }

    if (同(新库, 现库)) return false;
    if (!存库(新库)) throw new Error('撤回导入库：撤回后的库没存住。');
    return true;
  }

  function 撤销同ID(a, b) {
    return a !== undefined && a !== null && b !== undefined && b !== null &&
      String(a) === String(b);
  }

  function 撤销收据ID(x) {
    if (x && typeof x === 'object') {
      if (x.id !== undefined && x.id !== null) return String(x.id);
      return '';
    }
    return x === undefined || x === null ? '' : String(x);
  }

  function 撤销冻结(x) {
    try {
      var s = JSON.stringify(x);
      return typeof s === 'undefined' ? 'null' : s;
    } catch (e) {
      return '!' + String(x);
    }
  }

  function 撤销表列(类) {
    if (类 === '变量') {
      return (typeof VARS !== 'undefined' && VARS && Array.isArray(VARS.variables))
        ? VARS.variables : [];
    }
    if (类 === '正则') {
      return (typeof REGEX_RULES !== 'undefined' && Array.isArray(REGEX_RULES))
        ? REGEX_RULES : [];
    }
    return (typeof APPS !== 'undefined' && APPS && Array.isArray(APPS.items))
      ? APPS.items : [];
  }

  /* 按实际表匹配；应用只按 id 匹配，不读 ap-ID，也不用 fromApp 猜。 */
  function 撤销找目标(列, x) {
    var id = 撤销收据ID(x);
    if (!id) return -1;
    for (var i = 0; i < (列 || []).length; i++) {
      if (撤销收据ID(列[i]) === id) return i;
    }
    return -1;
  }

  function 撤销ID集(列) {
    var 集 = Object.create(null);
    (列 || []).forEach(function (x) {
      var id = 撤销收据ID(x);
      if (id) 集[id] = true;
    });
    return 集;
  }

  function 撤销结果错(x) {
    if (Array.isArray(x)) {
      for (var i = 0; i < x.length; i++) {
        var e = 撤销结果错(x[i]);
        if (e) return e;
      }
      return '';
    }
    if (x && x.ok === false) {
      return String(x.说明 || x.因为 || x.error || x.message || '操作失败');
    }
    return '';
  }

  function 撤销检查结果(x) {
    var e = 撤销结果错(x);
    if (e) throw Error(e);
    return x;
  }

  function 撤销等前序(规尾) {
    if (typeof 规尾 === 'function') 规尾 = 规尾();

    var 等 = [];
    var 早错 = '';

    function 加(x) {
      var e = 撤销结果错(x);
      if (e) {
        if (!早错) 早错 = e;
        return;
      }
      if (x && typeof x.then === 'function') 等.push(Promise.resolve(x));
    }

    if (typeof 套装相关保存 !== 'undefined' && 套装相关保存 && 套装相关保存.forEach) {
      套装相关保存.forEach(加);
    }
    if (typeof 应用来源 !== 'undefined' && 应用来源) 加(应用来源.保存);
    if (typeof STORE !== 'undefined' && STORE) 加(STORE.正则载入);
    加(规尾);

    if (早错) return Promise.reject(Error(早错));

    return Promise.all(等).then(function (值) {
      for (var i = 0; i < 值.length; i++) 撤销检查结果(值[i]);
    });
  }

  function 撤销工程一致(记) {
    return !!(
      typeof STORE !== 'undefined' && STORE && 记 &&
      记.工程 !== undefined && 记.工程 !== null &&
      记.仓 !== undefined && 记.仓 !== null &&
      记.工程 === STORE.project && 记.仓 === STORE.vault
    );
  }

  /* 套装库只走撤回导入库；词条不是库，不能拿它当需库条件。 */
  function 撤销需库(记) {
    return !!(记 && (记.前库 || 记.库));
  }

  function 撤销词条合法(记) {
    var 列 = 记 && 记.词条 ? 记.词条 : [];
    for (var i = 0; i < 列.length; i++) {
      var x = 列[i];
      if (!x || typeof x !== 'object' || !撤销收据ID(x)) return false;
      if (x.键 === undefined || x.键 === null || x.键 === '') return false;
    }
    return true;
  }

  /*
   * 在导入真正返回前调用。
   * 只快照本收据目标及其派生正则；不碰无关草稿。
   * 应用快照包含“保留应用”的格式块目标，但不会把应用写进删除数组。
   */
  function 封收据(记) {
    if (!记) return 记;

    var S = (typeof STORE !== 'undefined' && STORE) ? STORE : null;
    var 表 = {
      变量: Object.create(null),
      正则: Object.create(null),
      应用: Object.create(null)
    };

    function 拍(类, x) {
      var id = 撤销收据ID(x);
      if (!id) return;
      var 列 = 撤销表列(类);
      var k = 撤销找目标(列, x);
      表[类][id] = k >= 0 ? 撤销冻结(列[k]) : null;
    }

    (记.变量 || []).forEach(function (x) { 拍('变量', x); });
    (记.正则 || []).forEach(function (x) { 拍('正则', x); });
    (记.应用 || []).forEach(function (x) { 拍('应用', x); });
    (记.词条 || []).forEach(function (x) { 拍('应用', x); });

    /* 删除应用时还会删 fromApp / ap-<appId> 派生正则，这里一起进快照。 */
    var 删应用ID = Object.keys(撤销ID集(记.应用));
    var 规列 = 撤销表列('正则');

    for (var i = 0; i < 规列.length; i++) {
      var 规 = 规列[i];
      if (!规) continue;
      var 规ID = 撤销收据ID(规);
      var 命中 = false;
      for (var j = 0; j < 删应用ID.length; j++) {
        var 应ID = 删应用ID[j];
        if (撤销同ID(规.fromApp, 应ID) || 规ID === 'ap-' + 应ID) {
          命中 = true;
          break;
        }
      }
      if (命中) 拍('正则', 规);
    }

    /* 现在没有、但以后若出现同名 ap-<appId> 正则，也应视为目标后改动。 */
    for (var k = 0; k < 删应用ID.length; k++) {
      var 键 = 'ap-' + 删应用ID[k];
      if (!Object.prototype.hasOwnProperty.call(表.正则, 键)) 表.正则[键] = null;
    }

    记.工程 = S ? S.project : undefined;
    记.仓 = S ? S.vault : undefined;
    记.导入后 = 表;
    return 记;
  }

  function 撤销目标改动(记, 限定类) {
    if (!记.导入后) return '收据未封存';

    var 类们 = 限定类 || ['变量', '正则', '应用'];
    for (var a = 0; a < 类们.length; a++) {
      var 类 = 类们[a];
      var 表 = 记.导入后[类];
      if (!表) continue;

      var 列 = 撤销表列(类);
      var 键们 = Object.keys(表);
      for (var i = 0; i < 键们.length; i++) {
        var id = 键们[i];
        var k = 撤销找目标(列, id);
        if (k < 0) continue;

        var 原 = 表[id];
        if (原 === null || typeof 原 === 'undefined') return 类 + ' ' + id;
        if (撤销冻结(列[k]) !== 原) return 类 + ' ' + id;
      }
    }
    return '';
  }

  /* 保留应用也按块键删格式，绝不整段恢复前文。 */
  function 撤销删格式(记) {
    var 词条们 = 记.词条 || [];
    for (var i = 0; i < 词条们.length; i++) {
      var x = 词条们[i];
      var id = 撤销收据ID(x);
      if (!id || x.键 === undefined || x.键 === null || x.键 === '') {
        throw Error('撤销收据的格式词条缺少块键');
      }
      if (typeof 删块 !== 'function') throw Error('缺少删块，无法撤销格式块');

      var 列 = 撤销表列('应用');
      var k = 撤销找目标(列, x);
      if (k < 0) continue;
      /* 原删块可能原地修改，也可能返回新正文；两种都按原语义接。 */
      var 新正文 = 删块(列[k].格式正文, x.键);
      if (新正文 !== false && typeof 新正文 !== 'undefined' && typeof 新正文 !== 'boolean') {
        列[k].格式正文 = 新正文;
      }
    }
  }

  function 撤销删内存(记) {
    var 变量集 = 撤销ID集(记.变量);
    var 正则集 = 撤销ID集(记.正则);
    var 应用集 = 撤销ID集(记.应用);

    /* 先删格式；失败时后面的数组改动还没开始。 */
    撤销删格式(记);

    var 变列 = 撤销表列('变量');
    for (var i = 变列.length - 1; i >= 0; i--) {
      var 变ID = 撤销收据ID(变列[i]);
      if (变ID && 变量集[变ID]) 变列.splice(i, 1);
    }

    var 规列 = 撤销表列('正则');
    var 规删 = [];

    for (var j = 0; j < 规列.length; j++) {
      var 规 = 规列[j] || {};
      var 规ID = 撤销收据ID(规);
      var 命中 = !!(规ID && 正则集[规ID]);

      if (!命中) {
        for (var 应ID in 应用集) {
          if (!Object.prototype.hasOwnProperty.call(应用集, 应ID)) continue;
          if (撤销同ID(规.fromApp, 应ID) || 规ID === 'ap-' + 应ID) {
            命中 = true;
            break;
          }
        }
      }
      if (命中) 规删.push(j);
    }

    if (规删.length) {
      if (typeof 正则改动前 === 'function') 正则改动前();
      for (var q = 规删.length - 1; q >= 0; q--) 规列.splice(规删[q], 1);
    }

    var 应列 = 撤销表列('应用');
    for (var p = 应列.length - 1; p >= 0; p--) {
      var 应ID2 = 撤销收据ID(应列[p]);
      if (应ID2 && 应用集[应ID2]) 应列.splice(p, 1);
    }
  }

  /*
   * 实际只有格式同步定时这个定时变量；取消后在直接同步前等待格式同步队尾。
   */
  function 撤销取消格式定时() {
    if (typeof 格式同步定时 !== 'undefined' && 格式同步定时 !== null) {
      clearTimeout(格式同步定时);
    }
  }

  async function 撤销同步格式直做() {
    var 取消回 = 撤销取消格式定时();
    var 取错 = 撤销结果错(取消回);
    if (取错) throw Error('取消格式定时失败：' + 取错);

    if (typeof 格式同步队尾 !== 'undefined' && 格式同步队尾 &&
        typeof 格式同步队尾.then === 'function') {
      await 格式同步队尾;
    }

    if (typeof 同步格式条目 !== 'function') throw Error('缺少同步格式条目');

    var 回 = await 同步格式条目();
    if (!回 || 回.ok !== true) {
      var 因 = 回 && (回.说明 || 回.因为 || 回.error || 回.message);
      throw Error('格式同步失败：' + (因 || '未返回 ok:true'));
    }
    return 回;
  }

  /* 只带当前接口原有的 project/vault/receipt；不新增服务端 options 字段。 */
  /* 出卡实际使用规则行的第一项；本地防编辑签名仍保留整行 JSON。 */
  function 撤销出卡规则(row) {
    return Array.isArray(row) ? row[0] : row;
  }

  function 撤销服务正则快照(记) {
    var 表 = 记 && 记.导入后 && 记.导入后.正则;
    if (!表) return null;

    var 出 = Object.create(null);
    Object.keys(表).forEach(function (id) {
      var 冻 = 表[id];
      if (冻 === null || typeof 冻 === 'undefined') {
        出[id] = 冻;
        return;
      }
      try {
        出[id] = 撤销冻结(撤销出卡规则(JSON.parse(冻)));
      } catch (e) {
        出[id] = 冻;
      }
    });
    return 出;
  }

  function 撤销服务收据(记) {
    var 收 = {
      变量: 记.变量 || [],
      正则: 记.正则 || [],
      应用: 记.应用 || [],
      词条: 记.词条 || []
    };
    if (记.导入后) {
      收.导入后 = {};
      for (var 类 in 记.导入后) {
        if (!Object.prototype.hasOwnProperty.call(记.导入后, 类)) continue;
        收.导入后[类] = 记.导入后[类];
      }
      var 规快 = 撤销服务正则快照(记);
      if (规快) 收.导入后.正则 = 规快;
    }
    return 收;
  }

  /*
   * 离线：同步改完内存后立即返回普通对象。
   * 初始 ok 只代表内存撤销成功；套装修复的最终结果在“完成”上。
   * 这里不调用 vSaveVars / saveRegex / saveApps / 存库 / app撤回。
   */
  function 撤销离线(记) {
    try {
      if (!记.本地已撤) {
        if (!记.本地开始) {
          var 改 = 记.导入后 ? 撤销目标改动(记) : '';
          if (改) {
            return { ok: false, 说明: '目标已在收据后被编辑，已保留：' + 改 };
          }
          记.本地开始 = true;
        }
        撤销删内存(记);
        记.本地已撤 = true;
      }
    } catch (e) {
      return { ok: false, 说明: String((e && (e.message || e.因为)) || e) };
    }

    var 完成 = { ok: true };
    if (撤销需库(记) && !记.库已撤) {
      try {
        /* 旧接口是同步的；false 只表示无变化，同样算成功。 */
        var 库回 = 撤回导入库(记);
        if (库回 !== false) 撤销检查结果(库回);
        记.库已撤 = true;
      } catch (e) {
        完成 = {
          ok: false,
          本地: true,
          说明: String((e && (e.message || e.因为)) || e)
        };
      }
    }

    return { ok: true, 本地: true, 完成: 完成 };
  }

  /*
   * 在线：永远返回 Promise，错误以 {ok:false} 返回，不向 UI 抛出。
   * 服务接受后失败可复用同一个“记”重试：
   * - 已接受则跳过重复 POST；
   * - 应用读回失败：本地还没进入删除阶段，重试会重新 loadApps；
   * - 格式同步失败：本地已删完，重试直接取消定时器并再次同步。
   */
  async function 撤销在线(记, 规尾) {
    try {
      if (记.工程 === undefined || 记.工程 === null ||
          记.仓 === undefined || 记.仓 === null) {
        throw Error('在线撤销收据未绑定工程/仓库');
      }
      if (!记.导入后) throw Error('导入收据未封存');
      if (!撤销词条合法(记)) throw Error('导入收据的格式词条缺少块键');
      if ((记.词条 || []).length && typeof 删块 !== 'function') {
        throw Error('缺少删块，拒绝格式撤销');
      }
      if (typeof STORE.loadApps !== 'function') throw Error('缺少 STORE.loadApps，无法读回应用');
      if (typeof 同步格式条目 !== 'function') throw Error('缺少同步格式条目');
      if (撤销需库(记) && typeof 撤回导入库 !== 'function') {
        throw Error('缺少撤回导入库，拒绝部分撤销');
      }

      await 撤销等前序(规尾);
      if (!撤销工程一致(记)) throw Error('工程/仓库已切换，拒绝撤销');

      if (!记.服务已接受) {
        var 改 = 撤销目标改动(记);
        if (改) {
          throw Error('目标已在收据后被编辑，已保留：' + 改);
        }

        var 响应 = await fetch('/api/galgame-undo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project: 记.工程,
            vault: 记.仓,
            receipt: 撤销服务收据(记)
          })
        });

        var 数据;
        try {
          数据 = await 响应.json();
        } catch (e) {
          throw Error('撤销服务返回无法解析（HTTP ' + 响应.status + '）');
        }

        if (!响应.ok || !数据 || 数据.ok !== true) {
          var 服务因 = 数据 && (数据.说明 || 数据.因为 || 数据.error);
          throw Error('撤销服务未确认：' + (
            服务因 || (响应.ok ? '未返回 ok:true' : ('HTTP ' + 响应.status))
          ));
        }
        if (数据.project !== 记.工程 || 数据.vault !== 记.仓) {
          throw Error('撤销服务返回的工程/仓库与收据不一致');
        }

        记.服务已接受 = true;

        /* 服务若已有同步格式结果，先检查；失败后仍可按同一收据重试本地格式同步。 */
        if (Object.prototype.hasOwnProperty.call(数据, '同步格式')) {
          撤销检查结果(数据.同步格式);
        }
      }

      if (!撤销工程一致(记)) throw Error('工程/仓库在撤销期间已切换，未改当前内存');

      if (!记.应用已读) {
        if (!记.本地开始) {
          var 后改 = 撤销目标改动(记);
          if (后改) {
            throw Error('判断收据期间目标被编辑，已保留：' + 后改);
          }
        }

        var 读 = await STORE.loadApps();
        if (!读 || 读.ok !== true) {
          var 读因 = 读 && (读.说明 || 读.error || 读.因为);
          if (!读因 && 读 && 读.stale) 读因 = '应用读回已过期，请重试';
          throw Error('应用读回失败：' + (读因 || '未知'));
        }
        记.应用已读 = true;
      }

      /* loadApps 会合并已接受的应用；这里只复查变量/正则，避免误报应用冲突。 */
      if (!记.本地已撤) {
        var 读后改 = 撤销目标改动(记, ['变量', '正则']);
        if (读后改) {
          throw Error('应用读回后变量/正则被原地编辑，已保留：' + 读后改);
        }
      }

      if (!撤销工程一致(记)) throw Error('工程/仓库在应用读回后已切换，未改当前内存');

      if (!记.本地已撤) {
        记.本地开始 = true;
        撤销删内存(记);
        记.本地已撤 = true;
      }

      if (!撤销工程一致(记)) throw Error('工程/仓库在撤销内存后已切换');

      if (撤销需库(记) && !记.库已撤) {
        var 库回 = 撤回导入库(记);
        if (库回 && typeof 库回.then === 'function') 库回 = await 库回;
        /* 旧接口返回 false 只表示库无变化，同样算成功。 */
        if (库回 !== false) 撤销检查结果(库回);
        记.库已撤 = true;
      }

      if (!撤销工程一致(记)) throw Error('工程/仓库在撤回库后已切换');

      /* 取消待办定时器，直接执行并检查 ok/说明。 */
      await 撤销同步格式直做();

      记.完成 = true;
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        说明: String((e && (e.message || e.因为)) || e),
        服务已接受: !!记.服务已接受
      };
    }
  }

  function 撤销落地(记, 规尾) {
    if (!记) return { ok: false, 说明: '缺少导入收据' };

    if (typeof STORE === 'undefined' || !STORE) {
      return { ok: false, 说明: '缺少 STORE，拒绝撤销' };
    }

    var 离线 = STORE.live === false;
    if (!离线 &&
        (记.工程 === undefined || 记.工程 === null ||
         记.仓 === undefined || 记.仓 === null ||
         记.工程 !== STORE.project || 记.仓 !== STORE.vault)) {
      return { ok: false, 说明: '在线撤销收据未绑定当前工程/仓库，拒绝撤销' };
    }

    if (!离线 && !记.导入后) {
      return { ok: false, 说明: '在线撤销收据未封存，拒绝撤销' };
    }
    if (!撤销词条合法(记)) {
      return { ok: false, 说明: '导入收据的格式词条缺少块键，拒绝撤销' };
    }
    if ((记.词条 || []).length && typeof 删块 !== 'function') {
      return { ok: false, 说明: '缺少删块，拒绝格式撤销' };
    }
    if (撤销需库(记) && typeof 撤回导入库 !== 'function') {
      return { ok: false, 说明: '缺少撤回导入库，拒绝部分撤销' };
    }

    if (规尾 === undefined && typeof 正则读取 !== 'undefined') 规尾 = 正则读取;

    /* 断网不是离线模式：只有 STORE.live === false 才走离线旧接口。 */
    if (离线) return 撤销离线(记);
    return 撤销在线(记, 规尾);
  }

  /* ------------------------------------------------------------
     导出 / 复制
     ------------------------------------------------------------ */
  function 下载JSON(名, 文) {
    try {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([文], { type: 'application/json' }));
      a.download = 名;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        try { document.body.removeChild(a) } catch (e) {}
        try { URL.revokeObjectURL(a.href) } catch (e) {}
      }, 3000);
      return true;
    } catch (e) { 说('下载没成：' + ((e && e.message) || e)); return false }
  }
  function 复制文本(文, 成句) {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(文).then(function () { 说(成句 || '已复制到剪贴板'); return true; },
          function () { 说('复制没成（浏览器没给剪贴板权限）—— 用「生成并下载」吧'); return false; });
      }
    } catch (e) {}
    说('这个环境没有剪贴板接口 —— 用「生成并下载」吧');
    return false;
  }

  /* ============================================================
     工作室这一块：面板列表 + 导出 / 导入 / 自定义
     ============================================================ */
  /* 关掉这一块里所有展开着的编辑器 / 导入区（测试收尾用；作者点「收起」也是同一条路） */
  function 关界面() {
    界面.单模板 = null; 界面.导入开 = false; 界面.导出开 = false; 界面.编辑 = null;
    界面.报告 = null; 界面.包 = null; 界面.对齐 = null; 界面.导入选 = 0; 界面.导入从 = '';
    界面.说明开 = false; 界面.接口开 = false; 界面.换过 = null; 界面.卸待 = null; 界面.删待 = null;
  }
  var 界面 = {
    导出开: false, 导入开: false, 编辑: null, 导入文: '', 报告: null, 包: null,
    导入选: 0, 导入从: '', 导出选: null, 元: { 名: '', 作者: '', 说明: '' }, 上次: null,
    /* 顶部总栏的「说明」：收起时总栏只有一行四个动作，点开才展开一段说明 */
    说明开: false,
    /* 三块卡正下方那条「各面板装载时会接哪些接口」：默认收起 */
    接口开: false,
    /* 刚换过前端页的那三块：{ 模板, 名, 面板:[id], 时间 } —— 只给「刚换完那一屏」播 0.26s 动画 */
    换过: null,
    /* 卸载按钮的「点两次」确认：{ id, at }。原生 confirm 在 ElecKoi WebView 里不可靠，
       所以所有卸载都走这个状态（9 秒内再点一次才真的撤）。 */
    卸待: null,
    /* 「🗑 删除整个模板」的确认（同一套点两次；9 秒内有效）。 */
    删待: null,
    /* 单面板「⬆ 导入模板」：{ id, 文, 项, 名, 级别, 安全, 错 } —— 关掉/套用完就清空 */
    单模板: null,
    /* 套装包跟当前卡对出来的接口清单（画导入区用） */
    对齐: null
  };

  /* ============================================================
     面板卡：场景面板多两样东西（2026-10-18 用户反馈②③）
     ------------------------------------------------------------
     ② 「更多」里的 导入 / 导出 容易被误会成「导入图片」——
        拆成**头部横排两个按钮**：⬆ 导入模板 / ⬇ 导出模板，
        名字里写明是模板（JSON），而且不再藏在「更多」里。
     ③ 每个场景行「背景」值右边一个「🖼 导入图片」——
        选本地图 → 上传进媒体库 → 登记一条背景素材 → 这一行的
        背景值换成那个素材的 #代号（原名那句渐变就被盖掉了）。
     ============================================================ */
  /* 每张面板卡都走这一个头：横排「⬆ 导入模板 / ⬇ 导出模板」，大小一致 */
  function 模板头(面板) {
    var id = 逃(面板.id);
    var 提示 = (typeof 问 === 'function')
      ? 问('这三个按钮动的是这块面板的模板 JSON（页面 + 参数 + 依赖），不是图片。'
        + '导入 = 先预览、再点「套用这个模板」；「✓ 装载该模板」= 直接使用这一份，并把它的变量 / 正则 / 媒体 / 格式词条接上（只补缺的），当前卡立刻生效；导出只导出这一块。'
        + '素材（媒体库里的文件与绑定）和演出数据不在模板里，换模板不会动它们。')
      : '';
    return '<div class="gal-sc-head" data-gal-panel-head="' + id + '">' +
      '<button class="rbtn gal-sc-big" data-gal-panel-in="' + id + '" title="读一份面板模板 JSON（面板模板，不是图片）">⬆ 导入模板</button>' +
      '<button class="rbtn gal-sc-big gal-load-btn" data-gal-load="' + id + '" title="使用这份面板模板，并把变量 / 正则 / 媒体 / 格式词条接上（只补缺的），当前卡立刻生效">✓ 装载该模板</button>' +

      提示 + '</div>';
  }
  function 场景头(面板) { return 模板头(面板); }
  function 场景行条(面板) {
    /* 用户 2026-10-18：这块「每个场景的背景」列表没用（露出原始渐变 CSS），整块撤掉 */
    return '';
  }
  /* 模板位为空（作者新建了空白模板 / 还没上传）：带边框的占位框 + 上传入口，
     不让预览区空成一片。上传复用已有的「⬆ 导入模板」那一条路。 */
  function 画前端空位() {
    /* 用户 2026-10-18 第四轮：点「⬆ 上传模板」**直接弹文件选择**（.json），
       读完就导入 / 装载 —— 不再在卡下方展开内联的「导入模板 · 前端页」预览区。 */
    return '<div class="gal-front-empty" data-gal-front-empty="1">' +
      '<div class="gal-front-empty-t">上传模板</div>' +
      '<button class="rbtn" data-gal-front-upload="1" type="button" title="选一份 .json 前端页模板，读完直接导入并装载（只问一次）">⬆ 上传模板</button>' +
      '</div>';
  }
  /* 前端页模板的文件选择框：每个轮播一个（data-gal-front-file），上传按钮直接点它。
     放轮播根上而不是占位框里 —— 占位框会随轮播重建，框不能跟着丢。 */
  function 前端文件框() {
    return '<input type="file" id="gal-front-file" data-gal-front-file="1"' +
      ' accept=".json,application/json" style="display:none" aria-hidden="true">';
  }
  /* 前端页轮播：整条轨道一起 translateX，切一格滑一格（260ms）。
     内置 + 套装库里的用户模板都在这里；只有 1 格时箭头 disabled。 */
  function 画前端轮播(面板, 列, 当) {
    var n = 列.length;
    if (!n) return '<div class="gal-front-carousel" data-gal-front-carousel="1" data-gal-front-idx="0" data-gal-front-n="0">' + 前端文件框() + 画前端空位() + '</div>';
    var 片 = [];
    for (var i = 0; i < n; i++) {
      var 项 = 列[i];
      var 页 = 前端模板页(项);
      var 空 = 空页(页);
      片.push('<div class="gal-front-slide" data-gal-front-slide="' + 逃(项.id) + '" data-gal-front-i="' + i + '"' +
        ' data-gal-front-active="' + (i === 当 ? '1' : '0') + '" aria-hidden="' + (i === 当 ? 'false' : 'true') + '">' +
        (空 ? 画前端空位() :
          '<iframe class="apf-frame gal-front-frame" data-gal-front-pv="' + 逃(项.id) + '" sandbox="allow-scripts"' +
          ' style="height:340px" title="' + 逃(项.名) + ' 预览"></iframe>') +
        '</div>');
    }
    var 点 = [];
    for (var j = 0; j < n; j++) {
      点.push('<button class="gal-front-dot" data-gal-front-dot="' + j + '" type="button"' +
        ' aria-label="第 ' + (j + 1) + ' 个模板：' + 逃(列[j].名) + '" aria-current="' + (j === 当 ? 'true' : 'false') + '"' +
        ' title="' + 逃(列[j].名) + '"></button>');
    }
    return '<div class="gal-front-carousel" data-gal-front-carousel="1" data-gal-front-idx="' + 当 + '" data-gal-front-n="' + n + '">' +
      前端文件框() +
      '<div class="gal-front-stage">' +
        '<div class="gal-front-viewport" data-gal-front-viewport="1">' +
          '<div class="gal-front-track" data-gal-front-track="1" style="transform:translateX(-' + (当 * 100) + '%)">' + 片.join('') + '</div>' +
        '</div>' +
        '<button class="gal-front-arrow prev" data-gal-front-prev="1" type="button" aria-label="上一个前端页模板" title="上一个模板（第一个再往前 = 最后一个）"' + (n <= 1 ? ' disabled' : '') + '>◀</button>' +
        '<button class="gal-front-arrow next" data-gal-front-next="1" type="button" aria-label="下一个前端页模板" title="下一个模板（最后一个再往后 = 第一个）"' + (n <= 1 ? ' disabled' : '') + '>▶</button>' +
      '</div>' +
      '<div class="gal-front-dots" data-gal-front-dots="1">' + 点.join('') +
        '<span class="gal-front-count" data-gal-front-count="1">' + (当 + 1) + ' / ' + n + '</span></div>' +
      '</div>';
  }
  /* 前端页的卡（用户 2026-10-18 最新口径）：
     ------------------------------------------------------------
     · 卡上**不再有**「⬆ 导入模板 / ⬇ 导出模板」——那两颗只属于另外三块卡；
       前端页要导入模板，走空白模板占位框里的「⬆ 上传模板」那一条路。
     · 底部三栏：**左下**「去制卡页出卡」（指路，2026-10-26：出卡只留两个口）、
       **正中间**「✓ 装载该前端页 / ＋ 新建模板 / 重新预览」、
       **右下**「🗑 删除整个模板」。
     · 「✓ 装载该前端页」= 用这一份前端页，把它自带的状态栏 / 选项块 /
       场景切换一起装上，并接上各接口（正则 / 变量 / 媒体 / 格式词条），
       当前卡立刻生效。 */
  /* ============================================================
     B15 第五步单一预览控制器
     值约定：suite / panel:<id> / scene:<行.名>，默认 suite。
     Kimi 负责选择器、[data-gal-unified-preview] 容器与卡片展示；
     这里只提供选项、值、内容，并处理 change 与原地刷新。
     ============================================================ */
  var 第五步_引 = String.fromCharCode(34);
  var 第五步_刷新锁 = false;
  var 第五步_刷新排队 = false;
  var 第五步_事件已装 = false;

  function 第五步_属性(名, 值) {
    return ' ' + String(名) + '=' + 第五步_引 + 逃(String(值 == null ? '' : 值)) + 第五步_引;
  }

  function 第五步_全部面板() {
    try {
      if (typeof 面板们 !== 'function') return [];
      var 们 = 面板们();
      if (!们) return [];
      if (Object.prototype.toString.call(们) === '[object Array]') return 们.slice();
      return Array.prototype.slice.call(们);
    } catch (e) { return []; }
  }

  function 第五步_找面板(id) {
    id = String(id == null ? '' : id);
    if (!id) return null;
    try {
      if (typeof 找面板 === 'function') {
        var 面 = 找面板(id);
        if (面) return 面;
      }
    } catch (e) {}
    var 们 = 第五步_全部面板();
    for (var i = 0; i < 们.length; i++) {
      if (们[i] && String(们[i].id || '') === id) return 们[i];
    }
    return null;
  }

  function 第五步_是场景面板(面) {
    if (!面) return false;
    var 类 = String(面.类型 || '');
    var id = String(面.id || '');
    if (类 === 'scene' || id === 'gal-scene' || id === 'scene') return true;
    try {
      if (typeof 布局类 === 'function' && 布局类(面) === 'scene') return true;
    } catch (e) {}
    return false;
  }

  function 第五步_场景面板() {
    var 们 = 第五步_全部面板();
    var 候 = null, 已 = null;
    for (var i = 0; i < 们.length; i++) {
      var 面 = 们[i];
      if (!第五步_是场景面板(面)) continue;
      if (!候) 候 = 面;
      try {
        if (typeof 已套用 === 'function' && 已套用(面)) { 已 = 面; break; }
      } catch (e) {}
    }
    if (已) return 已;
    if (候) return 候;
    try {
      if (typeof 找面板 === 'function') {
        var 兜 = 找面板('gal-scene');
        if (兜) return 兜;
      }
    } catch (e) {}
    return null;
  }

  function 第五步_场景行信息(名) {
    var 场 = 第五步_场景面板();
    if (!场) return null;
    var 行们 = [];
    try { if (typeof 场景行们 === 'function') 行们 = 场景行们(场) || []; } catch (e) { 行们 = []; }
    for (var i = 0; i < 行们.length; i++) {
      var 行名 = 行们[i] && 行们[i].名;
      if (String(行名 == null ? '' : 行名) === String(名)) return { 面板: 场, 行: 行们[i] };
    }
    return null;
  }

  function 第五步_克隆面板(面) {
    var 出 = {};
    if (!面) return 出;
    for (var k in 面) {
      if (Object.prototype.hasOwnProperty.call(面, k)) 出[k] = 面[k];
    }
    return 出;
  }

  function 第五步预览归属() {
    var 出 = ['', '', ''];
    try {
      if (typeof STORE !== 'undefined' && STORE) {
        if (STORE.project != null) 出[0] = String(STORE.project);
        if (STORE.vault != null) 出[1] = String(STORE.vault);
      }
    } catch (e) {}
    try {
      var 项 = 当前前端项();
      出[2] = (项 && 项.id != null) ? String(项.id) : '';
    } catch (e) {}
    return JSON.stringify(出);
  }

  function 第五步_选项们() {
    var 出 = [{ 值: 'suite', 名: '整套' }];
    var 见 = { suite: 1 };
    var 面们 = 第五步_全部面板();
    for (var i = 0; i < 面们.length; i++) {
      var 面 = 面们[i];
      if (!面) continue;
      var id = String(面.id || '');
      if (!id || 见['p:' + id]) continue;
      见['p:' + id] = 1;
      出.push({ 值: 'panel:' + id, 名: String(面.名 || 面.name || id) });
    }
    var 场 = 第五步_场景面板();
    if (场) {
      var 行们 = [];
      try { if (typeof 场景行们 === 'function') 行们 = 场景行们(场) || []; } catch (e) { 行们 = []; }
      for (var j = 0; j < 行们.length; j++) {
        var 名 = 行们[j] && 行们[j].名;
        名 = String(名 == null ? '' : 名);
        if (!名 || 见['s:' + 名]) continue;
        见['s:' + 名] = 1;
        出.push({ 值: 'scene:' + 名, 名: 名 });
      }
    }
    return 出;
  }

  function 第五步_有选项(值, 出) {
    var 们 = 出 || 第五步_选项们();
    var v = String(值 == null ? '' : 值);
    for (var i = 0; i < 们.length; i++) {
      if (String(们[i] && 们[i].值) === v) return true;
    }
    return false;
  }

  function 取第五步预览选项() {
    var 归 = 第五步预览归属();
    var 出 = 第五步_选项们();
    try {
      var 状 = 界面.第五步预览;
      if (!状 || typeof 状 !== 'object') 状 = { 归属: 归, 值: 'suite' };
      if (状.归属 !== 归) {
        状.归属 = 归;
        if (!第五步_有选项(状.值, 出)) 状.值 = 'suite';
      }
      var v = String(状.值 == null ? 'suite' : 状.值);
      if (!第五步_有选项(v, 出)) v = 'suite';
      状.值 = v;
      状.归属 = 归;
      界面.第五步预览 = 状;
    } catch (e) {}
    return 出;
  }

  function 第五步预览值() {
    var 出 = 取第五步预览选项();
    var 状 = 界面 && 界面.第五步预览;
    var v = String(状 && 状.值 != null ? 状.值 : 'suite');
    if (!第五步_有选项(v, 出)) {
      v = 'suite';
      if (状) { 状.值 = v; 界面.第五步预览 = 状; }
    }
    return v;
  }

  function 设第五步预览值(值) {
    var 出 = 第五步_选项们();
    var v = String(值 == null ? 'suite' : 值);
    if (!第五步_有选项(v, 出)) v = 'suite';
    界面.第五步预览 = { 归属: 第五步预览归属(), 值: v };
    return v;
  }

  function 第五步_错误文档(e) {
    var 文 = (e && e.message) ? e.message : e;
    return '<!doctype html><meta charset=' + 第五步_引 + 'utf-8' + 第五步_引 + '><body style=' + 第五步_引 + 'background:#1b1b21;color:#8b8ba3;font:13px sans-serif;padding:14px' + 第五步_引 + '>这块组件现在画不出来：' + 逃(文) + '</body>';
  }

  function 第五步_错误块(e) {
    var 文 = (e && e.message) ? e.message : e;
    return '<div' + 第五步_属性('class', 'gal-unified-error') + 第五步_属性('style', 'padding:14px;color:#8b8ba3;font:13px sans-serif') + '>第五步预览画不出来：' + 逃(文) + '</div>';
  }

  function 第五步_提示(文字) {
    return '<div' + 第五步_属性('class', 'gal-unified-note') + 第五步_属性('style', 'padding:14px;color:#8b8ba3;font:13px sans-serif') + '>' + 逃(文字) + '</div>';
  }

  function 第五步_组件文档(面板) {
    if (!面板) throw new Error('找不到组件');
    var 覆页 = null;
    try {
      if (typeof 覆页面 === 'function' && typeof 面板覆盖 === 'function') {
        覆页 = 覆页面(面板覆盖(面板));
      }
    } catch (e) { 覆页 = null; }

    if (面板.id === "gal-cgdex") {
      var 图鉴模板 = document.createElement('template');
      var 原组 = 覆页 || 面板组(面板);
      图鉴模板.innerHTML = 原组.html;
      var 图鉴根 = 图鉴模板.content.querySelector('.gcg-root');
      if (!图鉴根) {
        return 注假数据(组装(面板.名, 原组), 假变量());
      }
      var 图鉴清单;
      var 图鉴新版 = 图鉴根.getAttribute('data-CG图鉴条目');
      if (!图鉴新版 && 面板.参数 && Array.isArray(面板.参数.清单)) {
        图鉴新版 = JSON.stringify(面板.参数.清单);
        图鉴根.setAttribute('data-CG图鉴条目', 图鉴新版);
      }
      if (图鉴新版) {
        try { 图鉴清单 = JSON.parse(图鉴新版); } catch (忽略图鉴数据) {}
      }
      if (!Array.isArray(图鉴清单)) {
        图鉴清单 = 面板.参数 && Array.isArray(面板.参数.清单) ? 面板.参数.清单 : [];
      }
      var 图鉴媒体 = 媒体清单现在();
      var 图鉴素材 = (图鉴媒体 && Array.isArray(图鉴媒体.条目) ? 图鉴媒体.条目 : []).filter(function(素材) {
        return 素材 && 素材.类别 === 'CG';
      });
      var 图鉴缩略图 = 图鉴根.querySelectorAll('.gcg-pic');
      var 图鉴可预览数 = 0;
      var 图鉴不显示缩略图 = !!(面板.参数 && 面板.参数.不显示缩略图);
      Array.prototype.forEach.call(图鉴缩略图, function(图) {
        图.classList.add('off');
      });
      if (!图鉴不显示缩略图) {
        图鉴清单.forEach(function(条目, 序号) {
          var 图 = 图鉴缩略图[序号];
          if (!图 || !条目) return;
          var 候选 = 条目.代号 ? 图鉴素材.filter(function(素材) {
            return 素材.code === 条目.代号;
          }) : [];
          if (!候选.length && 条目.名) {
            候选 = 图鉴素材.filter(function(素材) {
              return 素材.名称 === 条目.名;
            });
          }
          if (候选.length !== 1) return;
          var 地址 = 候选[0].文件 ? mediaSrc(候选[0].文件) : 候选[0].外链;
          if (!地址) return;
          地址 = String(地址);
          var 安全地址 = 地址.replace(/[\u0000-\u001f\u007f\\"]/g, function(字) {
            if (字 === '\\') return '\\\\';
            if (字 === '"') return '\\"';
            return '\\' + 字.charCodeAt(0).toString(16) + ' ';
          });
          图.style.backgroundImage = 'url("' + 安全地址 + '")';
          图.classList.remove('off');
          var 卡 = 图.closest('.gcg-c');
          var 名字 = 卡 ? 卡.querySelector('.gcg-n') : null;
          if (名字) 名字.textContent = 条目.名 == null ? '' : String(条目.名);
          图鉴可预览数++;
        });
      }
      var 图鉴计数 = 图鉴根.querySelectorAll('.gcg-h > span');
      Array.prototype.forEach.call(图鉴计数, function(节点) {
        节点.textContent = String(图鉴可预览数) + ' / ' + String(图鉴清单.length);
      });
      var 组 = Object.assign({}, 原组, { html: 图鉴模板.innerHTML });
      return 注假数据(组装(面板.名, 组), 假变量());
    }

    if (覆页) {
      var 覆文 = 组装(String(面板.名 || 面板.id || ''), 覆页);
      var 覆假 = 假变量();
      var 场行 = (面板.类型 === 'scene' && 面板.__第五步场景预览) ? 场景行们(面板)[0] : null;
      if (场行) {
        var 覆假2 = {};
        if (覆假 && typeof 覆假 === 'object') 抄进(覆假2, 覆假);
        覆假 = 覆假2;
        /* 「场景」是本工程场景参数；只在本预览里注入选中行，不落库。 */
        覆假.场景 = 场景线_从行([场行]);
      }
      var 覆读场 = false;
      try {
        覆读场 = /(?:ElecKoiReady|setVariables|triggerSlash|api\.(?:input|audio|variables)|__预览变量)/.test(
          [覆页 && 覆页.html, 覆页 && 覆页.css, 覆页 && 覆页.js].join('\n')
        );
      } catch (e) {}
      return 注假数据(覆文, 覆假, (场行 && !覆读场) ? '自定义模板没有读取场景接口，预览只显示模板本身，不能切换场景。' : '');
    }
    var 类 = String(面板.类型 || '');
    var id = String(面板.id || '');
    if (类 === 'frontpage' || 类 === 'front' || id === 'front') {
      return 前端页文档();
    }
    return 注假数据(组装(String(面板.名 || id), 面板组(面板)), 假变量());
  }

  function 第五步_组件框(面, 值, 文) {
    var id = String((面 && 面.id) || '');
    var 名 = String((面 && (面.名 || 面.name)) || id || '组件');
    return '<iframe' +
      第五步_属性('class', 'apf-frame gal-unified-preview-frame') +
      第五步_属性('data-gal-unified-preview-frame', '1') +
      第五步_属性('data-gal-unified-value', 值) +
      第五步_属性('data-gal-pv', id) +
      第五步_属性('sandbox', 'allow-scripts') +
      第五步_属性('title', 名) +
      第五步_属性('style', 'width:100%;height:100%;min-height:320px;border:0;display:block;background:#111') +
      第五步_属性('srcdoc', 文) +
      '></iframe>';
  }

  function 第五步_css图(图) {
    var s = String(图 == null ? '' : 图);
    s = s.split(String.fromCharCode(10)).join('').split(String.fromCharCode(13)).join('');
    s = s.split(String.fromCharCode(92)).join('%5C');
    s = s.split(第五步_引).join('%22');
    return 'url(' + 第五步_引 + s + 第五步_引 + ')';
  }

  function 第五步_背景样式(背) {
    if (背 && 背.是图 && 背.图) {
      return 'background-image:' + 第五步_css图(背.图) + ';background-size:cover;background-position:center;background-repeat:no-repeat;';
    }
    if (背 && 背.原) return 'background:' + String(背.原) + ';';
    return '';
  }

  function 第五步_场景内容(名) {
    var 信 = 第五步_场景行信息(名);
    if (!信) return 第五步_提示('找不到场景：' + 名);
    var 场 = 信.面板;
    var 行 = 信.行;
    var 替 = 第五步_克隆面板(场);
    替.__第五步场景预览 = 行;
    var 面们 = 第五步_全部面板();
    var 合 = [];
    for (var i = 0; i < 面们.length; i++) {
      if (面们[i] && String(面们[i].id || '') === String(场.id || '')) 合.push(替);
      else 合.push(面们[i]);
    }
    var 层 = '';
    try { 层 = 画最终效果(合); } catch (e) { 层 = 第五步_错误块(e); }
    var 背 = { 是图: false, 图: '', 原: '' };
    try { if (typeof 场景行背景 === 'function') 背 = 场景行背景(行) || 背; } catch (e) {}
    var 底 = 第五步_背景样式(背);
    var 根样式 = 'position:relative;isolation:isolate;overflow:hidden;border-radius:12px;' + 底;
    var 底样式 = 'position:absolute;top:0;right:0;bottom:0;left:0;z-index:0;pointer-events:none;' + 底;
    var 名文 = String(行 && 行.名 != null ? 行.名 : 名);
    return '<div' +
      第五步_属性('class', 'gal-unified-scene') +
      第五步_属性('data-gal-unified-preview-kind', 'scene') +
      第五步_属性('data-gal-unified-scene', 名文) +
      第五步_属性('data-gal-unified-scene-panel', String(场.id || '')) +
      第五步_属性('style', 根样式) +
      '>' +
      '<div' + 第五步_属性('class', 'gal-unified-scene-bg') + 第五步_属性('aria-hidden', 'true') + 第五步_属性('style', 底样式) + '></div>' +
      '<div' + 第五步_属性('class', 'gal-unified-scene-layers') + 第五步_属性('style', 'position:relative;z-index:1') + '>' + 层 + '</div>' +
      '<style>.gal-unified-scene .gal-final{background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important}.gal-unified-scene .gal-final>.pcard-title{display:none!important}.gal-unified-scene .gal-fin-stage{background:transparent!important}.gal-unified-scene .gal-fin-msg{display:none!important}</style>' +
      '</div>';
  }

  function 第五步预览内容(值) {
    if (值 && typeof 值 === 'object' && 值.值 != null) 值 = 值.值;
    var 选;
    if (值 == null) 选 = 第五步预览值();
    else {
      选 = String(值);
      if (!第五步_有选项(选)) 选 = 'suite';
    }
    try {
      if (选 === 'suite') return 画最终效果(第五步_全部面板());
      if (选.indexOf('panel:') === 0) {
        var id = 选.slice(6);
        var 面 = 第五步_找面板(id);
        if (!面) return 第五步_提示('找不到组件：' + id);
        var 文 = '';
        try { 文 = 第五步_组件文档(面); } catch (e) { 文 = 第五步_错误文档(e); }
        return 第五步_组件框(面, 选, 文);
      }
      if (选.indexOf('scene:') === 0) return 第五步_场景内容(选.slice(6));
    } catch (e) {
      return 第五步_错误块(e);
    }
    return 画最终效果(第五步_全部面板());
  }

  function 第五步_填预览框(框, 盒) {
    if (!框) return;
    var id = '';
    try { id = String(框.getAttribute('data-gal-pv') || 框.getAttribute('data-gal-pv2') || ''); } catch (e) { id = ''; }
    if (!id) return;
    try {
      if (typeof 当前前端空白 === 'function' && 当前前端空白() && typeof 是三块内建 === 'function' && 是三块内建(id)) {
        框.srcdoc = '';
        return;
      }
    } catch (e) {}
    var 面 = 第五步_找面板(id);
    if (!面) return;
    var 用 = 面;
    try {
      var 景盒 = (框.closest ? 框.closest('[data-gal-unified-preview-kind=scene]') : null);
      if (景盒) {
        var 场 = 第五步_场景面板();
        if (场 && String(场.id || '') === String(id)) {
          var 名 = 景盒.getAttribute('data-gal-unified-scene') || '';
          var 信 = 第五步_场景行信息(名);
          if (信) {
            用 = 第五步_克隆面板(面);
            用.__第五步场景预览 = 信.行;
          }
        }
      }
    } catch (e) {}
    try { 框.srcdoc = 第五步_组件文档(用); } catch (e) { 框.srcdoc = 第五步_错误文档(e); }
  }

  function 第五步_填充容器预览(盒) {
    if (!盒) return;
    var 框们 = [];
    try {
      if (typeof 收集预览框 === 'function') 框们 = 收集预览框(盒) || [];
    } catch (e) { 框们 = []; }
    if (!框们.length) {
      try { 框们 = 盒.querySelectorAll('[data-gal-pv], [data-gal-pv2]') || []; } catch (e2) { 框们 = []; }
    }
    for (var i = 0; i < 框们.length; i++) 第五步_填预览框(框们[i], 盒);
  }

  function 第五步_整套签名() {
    var 段 = [];
    try { if (typeof 当前前端空白 === 'function') 段.push(当前前端空白() ? '空' : '满'); } catch (e) {}
    try { 段.push('缩:' + String(typeof 取缩放 === 'function' ? 取缩放() : '')); } catch (e) {}
    try { 段.push('高:' + String(typeof 取舞台高 === 'function' ? 取舞台高() : '')); } catch (e) {}
    try {
      var 面们 = 第五步_全部面板();
      var 用 = [];
      for (var i = 0; i < 面们.length; i++) {
        var 面 = 面们[i];
        if (!面) continue;
        var 是 = true;
        try { if (typeof 已套用 === 'function') 是 = !!已套用(面); } catch (e) { 是 = true; }
        if (是 && String(面.类型 || '') !== 'frontpage') 用.push(String(面.id || ''));
      }
      用.sort();
      段.push('用:' + 用.join(','));
    } catch (e) {}
    try {
      var 场 = 第五步_场景面板();
      if (场) {
        var 行们 = 场景行们(场) || [];
        var 景 = [];
        for (var j = 0; j < 行们.length; j++) {
          var b = 场景行背景(行们[j]);
          景.push(String(行们[j].名 || '') + ':' + String(b.图 || b.原 || ''));
        }
        段.push('景:' + 景.join('|'));
      }
    } catch (e) {}
    return 段.join('§');
  }

  function 刷新第五步预览(强) {
    if (typeof document === 'undefined' || 第五步_刷新锁) return;
    var 盒们 = [];
    try { 盒们 = document.querySelectorAll('[data-gal-unified-preview]') || []; } catch (e) { 盒们 = []; }
    if (!盒们.length) return;
    var 值 = 第五步预览值();
    if (值.indexOf('panel:') === 0) {
      if (!第五步_找面板(值.slice(6))) 值 = 设第五步预览值('suite');
    } else if (值.indexOf('scene:') === 0) {
      if (!第五步_场景行信息(值.slice(6))) 值 = 设第五步预览值('suite');
    }
    if (值.indexOf('panel:') !== 0 && 值.indexOf('scene:') !== 0) 值 = 'suite';
    var 类 = 值 === 'suite' ? 'suite' : (值.indexOf('panel:') === 0 ? 'panel' : 'scene');
    var id = 值.indexOf('panel:') === 0 ? 值.slice(6) : '';
    var 名 = 值.indexOf('scene:') === 0 ? 值.slice(6) : '';
    var 签 = 第五步_整套签名();
    第五步_刷新锁 = true;
    try {
      for (var i = 0; i < 盒们.length; i++) {
        var 盒 = 盒们[i];
        try {
          var 旧值 = '';
          var 旧类 = '';
          try {
            旧值 = String(盒.getAttribute('data-gal-unified-preview-value') || '');
            旧类 = String(盒.getAttribute('data-gal-unified-preview-kind') || '');
          } catch (e0) {}
          if (类 === 'suite') {
            var 需整 = !!强 || 旧类 !== 'suite' || 旧值 !== 'suite' || String(盒.getAttribute('data-gal-unified-signature') || '') !== 签 || !盒.querySelector('[data-gal-final]');
            if (需整) 盒.innerHTML = 第五步预览内容('suite');
            第五步_填充容器预览(盒);
          } else if (类 === 'panel') {
            var 面 = 第五步_找面板(id);
            var 文 = 第五步_错误文档(new Error('找不到组件'));
            try { if (面) 文 = 第五步_组件文档(面); } catch (e1) { 文 = 第五步_错误文档(e1); }
            var 框 = null;
            try { 框 = 盒.querySelector('[data-gal-unified-preview-frame]'); } catch (e2) {}
            if (!框 || 旧类 !== 'panel') {
              盒.innerHTML = 第五步_组件框(面, 值, 文);
            } else {
              try {
                框.setAttribute('data-gal-pv', String((面 && 面.id) || id));
                框.setAttribute('data-gal-unified-value', 值);
                框.setAttribute('title', String((面 && (面.名 || 面.name)) || id || '组件'));
                框.srcdoc = 文;
              } catch (e3) {
                try { 框.setAttribute('srcdoc', 逃(文)); } catch (e4) {}
              }
            }
          } else {
            var 需景 = !!强 || 旧类 !== 'scene' || 旧值 !== 值 || String(盒.getAttribute('data-gal-unified-signature') || '') !== 签 || !盒.querySelector('[data-gal-unified-scene]');
            if (需景) 盒.innerHTML = 第五步_场景内容(名);
            第五步_填充容器预览(盒);
          }
          try {
            盒.setAttribute('data-gal-unified-preview-value', 值);
            盒.setAttribute('data-gal-unified-preview-kind', 类);
            盒.setAttribute('data-gal-unified-signature', 签);
          } catch (e5) {}
        } catch (e6) {
          try { 盒.innerHTML = 第五步_错误块(e6); } catch (e7) {}
        }
      }
    } finally {
      第五步_刷新锁 = false;
    }
  }

  function 同步第五步预览选择器() {
    var 选 = null;
    try { 选 = document.querySelector('[data-gal-preview-target]'); } catch (e) {}
    if (!选) return;
    var 项们 = [];
    var 值 = '';
    try { 项们 = 取第五步预览选项() || []; } catch (e1) { 项们 = []; }
    try { var 当前 = 第五步预览值(); 值 = String(当前 == null ? '' : 当前); } catch (e2) {}
    try {
      var 文 = 选.ownerDocument || document;
      var 片 = 文.createDocumentFragment();
      for (var i = 0; i < 项们.length; i++) {
        var 项 = 项们[i] || {};
        var 项值 = String(项.值 == null ? '' : 项.值);
        var 子 = 文.createElement('option');
        子.value = 项值;
        子.textContent = String(项.名 == null ? 项值 : 项.名);
        片.appendChild(子);
      }
      选.textContent = '';
      选.appendChild(片);
      if (值) 选.value = 值;
    } catch (e3) {}
  }

  function 装第五步预览事件() {
    if (第五步_事件已装 || typeof document === 'undefined') return;
    第五步_事件已装 = true;
    try {
      if (typeof window !== 'undefined') {
        if (window.__gal第五步预览事件) return;
        window.__gal第五步预览事件 = true;
      }
    } catch (e) {}
    try {
      document.addEventListener('change', function (ev) {
        var t = ev && ev.target;
        try {
          if (!t || !t.matches || !t.matches('[data-gal-preview-target]')) return;
        } catch (e0) { return; }
        var 值 = 设第五步预览值(t.value);
        try { if (String(t.value == null ? '' : t.value) !== 值) t.value = 值; } catch (e1) {}
        try { 同步第五步预览选择器(); } catch (e2) {}
        try { 刷新第五步预览(true); } catch (e3) {}
      });
      document.addEventListener('click', function (ev) {
        var t = ev && ev.target;
        var 按 = null;
        try { 按 = t && t.closest ? t.closest('[data-gal-preview-pick]') : null; } catch (e0) {}
        if (!按) return;
        var 原 = '';
        try { 原 = String(按.getAttribute('data-gal-preview-pick') || ''); } catch (e1) {}
        if (!原) {
          try {
            var 选0 = document.querySelector('[data-gal-preview-target]');
            if (选0) 原 = String(选0.value == null ? '' : 选0.value);
          } catch (e2) {}
        }
        var 值 = 设第五步预览值(原);
        try {
          var 选 = document.querySelector('[data-gal-preview-target]');
          if (选 && String(选.value == null ? '' : 选.value) !== 值) 选.value = 值;
        } catch (e3) {}
        try { 同步第五步预览选择器(); } catch (e4) {}
        try { 刷新第五步预览(true); } catch (e5) {}
      });
    } catch (e) {}
  }

  try {
    if (typeof window !== 'undefined') {
      window.取第五步预览选项 = 取第五步预览选项;
      window.第五步预览值 = 第五步预览值;
      window.第五步预览内容 = 第五步预览内容;
      window.刷新第五步预览 = 刷新第五步预览;
    }
  } catch (e) {}
  try {
    if (typeof document !== 'undefined') {
      装第五步预览事件();
    }
  } catch (e) {}

  function 画前端页卡(面板) {
    var 覆 = 面板覆盖(面板);
    var 列 = 前端模板们();
    var 当 = 前端当前下标(列);
    var 项 = 列[当] || { 名: '前端模板', 内置: true };
    var 说明 = (typeof 问 === 'function') ? 问(面板.说明 || '') : '';
    var 内置 = !!项.内置;
    /* 装载按钮的三态（O2）：内置 = 已经在用；当前这份 = 已装载；其它 = 可装载。
       以前内置页点「装载」什么都不变，作者以为没生效。 */
    var 这份在用 = 内置 ? true : (String(前端当前id()) === String(项.id));
    var 装载字 = 内置 ? '✓ 内置前端页（已生效）' : (这份在用 ? '✓ 已装载这份前端页' : '✓ 装载该前端页');
    var 装载提示 = 内置
      ? '内置前端页就是工具自带的那一版，已经在用 —— 不需要装载；「导出前端包（含卡数据）」会自动带上它'
      : (这份在用 ? '这份前端页已经在用；再点一次会把自带的状态栏 / 选项块 / 场景切换重新套一遍' : '使用这一份前端页：把它自带的三块面板一起装上，并接上正则 / 变量 / 媒体 / 格式词条（只补缺的），当前卡立刻生效');
    return '<div class="rcard gal-suite-card gal-suite-main gal-suite-front" data-gal-suite-card="front" data-gal-suite-role="main">' +
      '<div class="rcard-head"><b>' + 逃(面板.名) + '</b>' +
        '<span class="gal-suite-role">总卡</span>' +
        '<span class="gal-front-name" data-gal-front-name="1" title="当前模板">' + 逃(项.名 || '前端模板') + '</span>' +
        说明 + '</div>' +
      画前端轮播(面板, 列, 当) +
      /* 前端页卡下方**不再展开**「导入模板 · 前端页」内联区（用户 2026-10-18 第四轮）：
         导入走占位框里的「⬆ 上传模板」→ 文件选择 → 读完直接装载。 */
      /* 这条标记一直在 DOM 里（没换模板时藏起来）—— 轮播在 DOM 上原地切换，
         切换后这里也跟着改，免得还写着上一份模板的名字。 */
      '<div class="gal-front-tplmark gal-suite-tplmark" data-gal-tpl-mark="front"' + (覆 ? '' : ' style="display:none"') + '>' +
        '<span>模板：<b>' + 逃(覆 ? (覆.名 || '导入的模板') : '内置前端页') + '</b></span>' +
        '<span class="gal-tpl-state">' + (覆 ? '装载中 · 可卸载' : '内置版 · 已生效（导出会带上前端）') + '</span></div>' +
      '<div class="gal-front-tools" data-gal-front-tools="1">' +
        '<div class="gal-front-foot" data-gal-front-foot-row="1">' +
          '<div class="gal-front-foot-l" data-gal-front-foot="l" aria-hidden="true"></div>' +
          /* 正中间：装载 / 新建 / 重新预览 */
          '<div class="gal-front-foot-c" data-gal-front-foot="c">' +
            '<button class="rsave gal-front-load' + (这份在用 ? ' on' : '') + '" data-gal-front-load="1" type="button"' + (内置 ? ' data-gal-front-builtin="1"' : '') + ' title="' + 逃(装载提示) + '">' + 逃(装载字) + '</button>' +
            /* 卸载：当前不是内置时才能点；点两次确认（原生 confirm 在 ElecKoi WebView 里不可靠） */
            '<button class="rbtn tiny gal-unload' + (卸载确认中('front') ? ' armed' : '') + '" data-gal-unload="front" data-gal-tpl-restore="front" type="button"' + (前端已装载() ? '' : ' disabled') +
              ' title="' + (前端已装载() ? '卸载这份前端页：撤掉模板覆盖、切回内置前端页，并恢复内置布局快照（卡里的数据不动；点两次确认）' : '现在就是内置前端页，没有可卸载的模板') + '">' +
              卸载按钮字('front', true) + '</button>' +
            '<button class="rbtn tiny ghost gal-front-preview" data-gal-preview-pick="panel:front" type="button" title="在中央预览中查看当前前端页">在中央预览查看</button>' +
            '<button class="rbtn tiny ghost gal-front-new" data-gal-front-new="1" type="button" title="新建一份空白前端页模板（之后在占位框里上传模板）">＋ 新建模板</button>' +
            '<button class="rbtn tiny ghost gal-front-refresh" data-gal-refresh="front" type="button">重新预览</button>' +
          '</div>' +
          /* 右下：删整个模板（连同它自带的三块） */
          '<div class="gal-front-foot-r" data-gal-front-foot="r">' +
            '<button class="rbtn tiny gal-front-del' + (!内置 && 界面.删待 && 界面.删待.id === String(项.id) ? ' armed' : '') + '" data-gal-front-del="1" type="button"' + (内置 ? ' disabled' : '') +
              ' title="' + (内置 ? '内置前端页删不掉 —— 它是工具自带的那一版' : '删除整个模板：这份前端页 + 它自带的状态栏 / 选项块 / 场景切换（要点两次确认）') + '">' + (!内置 && 界面.删待 && 界面.删待.id === String(项.id) ? '⚠ 再点一次确认删除' : '🗑 删除整个模板') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '</div>';
  }
  function 画面板卡(面板) {
    if (面板 && (String(面板.id) === 'front' || String(面板.类型) === 'frontpage')) return 画前端页卡(面板);
    var 装了 = 已套用(面板) || !!取消套用待重试[取消套用收据键(面板.id)];
    var 是场景 = (String(面板.类型) === 'scene' || String(面板.id) === 'gal-scene');
    /* 用户口径（2026-10-18）：前端页是**总卡**（左上、最多半宽 1fr:1fr、
       模板轮播预览 340px），状态栏 / 选项块 / 场景切换是**附属卡**（右侧与下方、更小）。 */
    var 是主 = (String(面板.id) === 'front' || String(面板.类型) === 'frontpage');
    var 覆 = 面板覆盖(面板);
    /* 当前前端页是空白模板时，这三块一起进「空白模板·未附带面板」占位。
       占位块和 iframe 都留在 DOM 里，靠卡上的 data-gal-blank 切显示 ——
       轮播原地切换时只翻这个属性，不用重建卡片（用户 2026-10-18 第四轮）。 */
    var 空白 = 是三块内建(面板.id) && 当前前端空白();
    /* 换前端页时这几块跟着换：这一次渲染带上 animation 标记（0.26s），
       下一次渲染就不再带 —— 只让「刚换完那一屏」有切换动画。 */
    var 换 = !!(界面.换过 && Array.isArray(界面.换过.面板) && 界面.换过.面板.indexOf(String(面板.id)) >= 0);
    var 换标 = 换 ? (' data-gal-swap="1" data-gal-swap-from="' + 逃(界面.换过.模板) + '"') : '';
    var 主 = (装了
        ? '<button class="rsave" data-gal-unapply="' + 逃(面板.id) + '" title="移除这块面板及其显示规则，保留已有变量。"' +
          (正在撤回?.面板id === 面板.id ? ' disabled aria-busy="true">取消中…' : '>✕ 取消套用') + '</button>'
        : '<button class="rsave" data-gal-apply="' + 逃(面板.id) + '">✦ 一键套用</button>');
    var 更多 = [];
    /* 用户 2026-10-18：所有面板都要有横排「导入模板 / 装载 / 导出模板」，不只场景面板 */
    if (面板.自定义) {
      更多.push('<button class="rbtn tiny ghost" data-gal-edit="' + 逃(面板.id) + '">✎ 编辑</button>');
      更多.push('<button class="rbtn tiny ghost" data-gal-dup="' + 逃(面板.id) + '">复制</button>');
    }
    /* **↑/↓ 已取消（P23）**：层级改由「最终效果」里拖到哪 / 置顶决定 ——
       顺序按钮和可视化布局是两套说法，留着会互相打架。 */
    if (面板.自定义) 更多.push('<button class="rmv" data-gal-del="' + 逃(面板.id) + '" title="删掉这个面板">×</button>');
    return '<div class="rcard gal-suite-card' + (是主 ? ' gal-suite-main' : ' gal-suite-sub') + (是场景 ? ' gal-sc-card' : '') + (面板.自定义 ? ' gal-suite-custom' : '') + (换 ? ' gal-suite-swap' : '') + '"' +
      ' data-gal-suite-card="' + 逃(面板.id) + '" data-gal-suite-role="' + (是主 ? 'main' : 'sub') + '"' +
      ' data-gal-blank="' + (空白 ? '1' : '0') + '"' + 换标 + '>' +
      '<div class="rcard-head"><b>' + 逃(面板.名) + '</b>' +
        '<span class="gal-suite-role">' + (是主 ? '总卡' : '附属卡') + '</span>' +
        '<span class="rrep-hint">' + 逃(面板.副 || '') + '</span>' +
        (typeof 问 === 'function' ? 问(面板.说明 || '') : '') + '</div>' +
      /* 「模板：…」这条一直在 DOM 里（没换模板时藏着）—— 轮播换前端页时
         三块卡是**原地**更新的，这里能当场改名字，不用整页重画。 */
      '<div class="gal-suite-tplmark" data-gal-tpl-mark="' + 逃(面板.id) + '"' + (覆 ? '' : ' style="display:none"') + '>' +
        '<span>模板：<b>' + 逃(覆 ? (覆.名 || '导入的模板') : '内置') + '</b></span>' +
        '<span class="gal-tpl-state">' + (覆 ? '装载中 · 可卸载' : '内置版') + '</span></div>' +
      模板头(面板) +
      '<button class="rbtn tiny ghost gal-panel-preview" data-gal-preview-pick="panel:' + 逃(面板.id) + '" type="button" title="在中央预览中查看' + 逃(面板.名) + '">在中央预览查看</button>' +
      (是三块内建(面板.id)
        ? '<div class="gal-front-empty gal-panel-blank" data-gal-panel-blank="' + 逃(面板.id) + '">' +
            '<div class="gal-front-empty-t">空白模板·未附带面板</div>' +
            '<div class="gal-front-empty-s">当前前端页模板没有带这一块；切回带面板的模板就恢复。</div>' +
          '</div>'
        : '') +
      (是场景 ? 场景行条(面板) : '') +
      (function () {
        var g = 扩展();
        if (!g || typeof g.是扩展面板 !== 'function' || !g.是扩展面板(面板) || typeof g.卡内区 !== 'function') return '';
        try { return g.卡内区(面板) } catch (e) { return '' }
      })() +
      (界面.单模板 && String(界面.单模板.id) === String(面板.id) ? 画单模板区(面板) : '') +
      '<div style="display:flex;align-items:center;gap:8px;margin-top:9px;flex-wrap:wrap">' + 主 +
        /* 卸载（回内置）：装载过模板才能点；点两次确认 */
        '<button class="rbtn tiny gal-unload' + (卸载确认中(面板.id) ? ' armed' : '') + '" data-gal-unload="' + 逃(面板.id) + '" data-gal-tpl-restore="' + 逃(面板.id) + '"' +
          (覆 ? '' : ' disabled') +
          ' title="' + (覆 ? '卸载这份面板模板，回到工具自带的那一版（只撤模板覆盖，卡里的数据不动；点两次确认）' : '这一块现在就是工具自带的那版，没有可卸载的模板') + '">' +
          卸载按钮字(面板.id, false) + '</button>' +
        '<button class="rbtn tiny ghost" data-gal-refresh="' + 逃(面板.id) + '">重新预览</button>' +
        (更多.length
          ? '<details class="apf-adv" style="margin:0"><summary>更多</summary>' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">' + 更多.join('') + '</div></details>'
          : '') +
      '</div></div>';
  }

  /* ============================================================
     背景图：上传 → 登记媒体库 → 写回场景行（用户反馈③）
     ------------------------------------------------------------
     上传走 STORE.uploadMedia（最后落到 /api/media，和媒体库同一个口）；
     登记走 媒体清单.js（类别「背景」、用途 背景_<场景名>）+ 媒体库写
     （POST /api/media-manifest）。两个都没有时**退回 media 文件路径** ——
     功能不能因为媒体库没读出来就整块不动。
     **不许无限等**：媒体库没读回来时自己拉一次，失败就直接退回路径。
     ============================================================ */
  var 场景图目标 = null;   /* { 面板, 名 } —— 选完文件回来才知道这一张给哪一行 */
  function 存媒体清单(清) {
    try {
      if (typeof 媒体库写 === 'function') return Promise.resolve(媒体库写(清)).then(function () { return 清 });
    } catch (e) {}
    try { if (typeof 媒体库 !== 'undefined' && 媒体库) 媒体库.清单 = 清 } catch (e) {}
    return Promise.resolve(清);
  }
  /* 登记一条「背景」素材：用途 背景_<场景名>；同一个场景再导一次只换文件（代号冻结） */
  function 登记背景素材(场景名, 路, 字节, 原始文件名) {
    var 名 = String(场景名 || '').trim();
    var api = (typeof 媒体清单 !== 'undefined' && 媒体清单) ? 媒体清单 : null;
    var 库 = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库 : null;
    if (!api || !库) return Promise.resolve('');
    var 做 = function (清) {
      if (!清) return '';
      var 用途 = '背景_' + 名;
      var 已有 = null;
      try { 已有 = api.查媒体(清, 用途) } catch (e) {}
      if (已有 && 已有.code) {
        var 改 = null;
        try { 改 = api.改媒体(清, 已有.code, { 文件: 路, 体积: 字节, 原始文件名: 原始文件名 }) } catch (e) {}
        if (改 && 改.ok) 存媒体清单(改.清单);
        return 已有.code;
      }
      var 基 = '';
      try { 基 = api.名称清洗(名 || '背景') } catch (e) { 基 = '背景_' + Date.now().toString(36) }
      var 占 = {};
      ((清 && 清.条目) || []).forEach(function (x) { if (x && x.名称) 占[String(x.名称)] = 1 });
      var 取 = 基, n = 2;
      while (占[取] && n < 200) { 取 = 基 + '_' + n; n++ }
      var r = null;
      try {
        r = api.新增媒体(清, {
          类别: '背景', 名称: 取, 用途: 用途, 文件: 路, 体积: 字节,
          原始文件名: String(原始文件名 || 名), 类型: 'file'
        });
      } catch (e) {
        r = { ok: false, 错误: ['登记背景素材出错：' + ((e && e.message) || e)] };
      }
      if (r && r.ok && r.条目 && r.条目.code) {
        if (!r.复用) 存媒体清单(r.清单);
        return r.条目.code;
      }
      try { console.warn('[galgame套装] 背景素材没登记成：' + ((r && r.错误) || []).join('；')) } catch (e) {}
      return '';
    };
    return new Promise(function (好) {
      if (库.清单) { 好(做(库.清单)); return }
      var 了 = false;
      var 收 = function (v) { if (!了) { 了 = true; 好(v) } };
      try {
        if (typeof fetch !== 'function') { 收(''); return }
        fetch('/api/media-manifest').then(function (r) { return r.json() }).then(function (d) {
          if (d && d.ok && d.清单) { 库.清单 = api.规范清单(d.清单); 收(做(库.清单)) }
          else 收('');
        }).catch(function () { 收('') });
      } catch (e) { 收('') }
    });
  }
  /* 背景换了之后：已经套用的话，把那块应用项的参数一起换掉并重新导出进卡 */
  function 同步场景到卡(面板) {
    if (!面板) return false;
    if (typeof APPS === 'undefined' || !APPS || !APPS.items) return false;
    var 线 = 场景线(面板), 动过 = false;
    for (var i = 0; i < APPS.items.length; i++) {
      var it = APPS.items[i];
      if (!it || String(it.模板) !== 'gal-scene') continue;
      if (!it.参数 || typeof it.参数 !== 'object') it.参数 = {};
      it.参数.场景 = 线;
      动过 = true;
      try { if (typeof STORE !== 'undefined' && STORE && STORE.saveApps) STORE.saveApps() } catch (e) {}
      try { if (typeof app导出 === 'function') app导出(i, true) }
      catch (e) { 报错给作者('背景换了，但没写进卡里 —— 去应用页点「更新卡里」', e) }
    }
    return 动过;
  }
  function 导入场景图(面板id, 场景名, file) {
    var 名 = String(场景名 || '').trim();
    var 面板 = 找面板(面板id);
    if (!面板) { 说('这块面板不在列表里了'); return Promise.resolve(false) }
    if (!名) { 说('这一行没有场景名 —— 「场景」那一栏要写成「名 ｜ 背景 ｜ BGM ｜ 点了发什么」'); return Promise.resolve(false) }
    if (typeof STORE === 'undefined' || !STORE || typeof STORE.uploadMedia !== 'function') {
      说('这个环境不能上传文件（STORE 没挂）'); return Promise.resolve(false)
    }
    var 原名 = String((file && file.name) || 名);
    说('正在上传「' + 原名 + '」…');
    return Promise.resolve().then(function () {
      return STORE.uploadMedia(file, 名);
    }).then(function (d) {
      var 路 = String((d && d.path) || '');
      if (!路) throw new Error('上传没返回文件路径');
      return 登记背景素材(名, 路, (d && d.bytes) || 0, 原名).then(function (码) {
        return { 码: String(码 || ''), 路: 路 };
      });
    }).then(function (r) {
      var 表 = 场景覆盖(面板id);
      表[名] = { 景: (r.码 || r.路), 文件: r.路 };
      存场景覆盖(面板id, 表);
      同步场景到卡(面板);
      说('「' + 名 + '」的背景换成图片了：' + (r.码 ? (r.码 + ' · ') : '') + r.路 + (r.码 ? '' : '（没登记进媒体库，先用文件路径）'));
      重画();
      return true;
    }).catch(function (e) {
      报错给作者('背景图没换成', e);
      重画();
      return false;
    });
  }
  function 选背景图(面板id, 场景名) {
    var 面板 = 找面板(面板id);
    if (!面板) { 说('这块面板不在列表里了'); return }
    /* 先在这块面板自己的卡里找 —— 全局 querySelector 会拿到别处（或上一版渲染留下的）那个框 */
    var 盒 = null, 输 = null;
    try { 盒 = document.querySelector('[data-gal-scrows="' + String(面板id || '').replace(/"/g, '') + '"]') } catch (e) {}
    try { 输 = 盒 ? 盒.querySelector('[data-gal-scf]') : null } catch (e) {}
    if (!输) { try { 输 = document.querySelector('[data-gal-scf]') } catch (e) {} }
    if (!输) { 说('没找到选文件的那个框 —— 刷新一下再试'); return }
    场景图目标 = { 面板: String(面板id), 名: String(场景名 || '') };
    try { 输.value = '' } catch (e) {}
    try { 输.click() } catch (e) {}
  }

  var 正在撤回 = null;
  async function 点撤回(按钮, 面板id) {
    var 工程 = typeof STORE !== 'undefined' && STORE.project, 仓 = typeof STORE !== 'undefined' && STORE.vault;
    var 记 = 界面.上次;
    if ((!面板id && !记) || (正在撤回 && 正在撤回.工程 === 工程 && 正在撤回.仓 === 仓)) return;
    var 操作 = 正在撤回 = {工程:工程, 仓:仓, 记:记, 面板id:面板id};
    function 当前() { return 正在撤回 === 操作 && (typeof STORE === 'undefined' || (STORE.project === 工程 && STORE.vault === 仓)); }
    按钮.disabled = true;
    按钮.setAttribute('aria-busy','true');
    按钮.textContent = 面板id ? '取消中…' : '撤销中…';
    try {
      var 结果 = await (面板id ? 取消套用面板(面板id) : 撤销落地(记));
      if (!当前()) return;
      if (结果?.完成 && typeof 结果.完成 === 'object') 结果 = await 结果.完成;
      if (!结果 || 结果.ok !== true) throw new Error(结果?.说明 || 结果?.因为 || '请再试一次');
      if (!面板id && 界面.上次 === 记) 界面.上次 = null;
      说(面板id ? '已取消套用' : '已撤销本次导入');
    } catch (错) {
      if (当前()) 说((面板id ? '取消' : '撤销') + '失败，可重试。' + String(错.message || 错));
    } finally {
      var 要重画 = 当前();
      if (正在撤回 === 操作) 正在撤回 = null;
      if (要重画) 重画();
    }
  }

  function 画公示(记) {
    var 忙 = 正在撤回 && 正在撤回.记 === 记 && !正在撤回.面板id;
    var n = { 变量: (记.变量 || []).length, 正则: (记.正则 || []).length, 词条: (记.词条 || []).length, 应用: (记.应用 || []).length };
    var 换 = (记.面板 || []).filter(function (x) { return x && x.模板 }).length;
    return '<div class="apx" style="margin:0 0 12px;border-color:var(--ok-line)">' +
      '<div class="apx-flow"><b>' + (换 ? '已换模板' : '已自动写入') + '</b>：' +
      (换 ? ('面板 ' + 换 + ' 块' + (记.新增 && 记.新增.length ? ('（新增 ' + 记.新增.length + '）') : '') + '　·　') : '') +
      '变量 ' + n.变量 + ' 个 / 正则 ' + n.正则 + ' 条 / 设定库词条 ' + n.词条 +
      ' 条　·　面板 ' + n.应用 + ' 块' +
      ((记.跳过 || []).length ? '　（跳过：' + 逃(记.跳过.join('；')) + '）' : '') + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">' +
        '<button class="rbtn tiny ghost" data-gal-undo="1" title="移除这次导入的内容。例如，导入前已有的变量会保留。"' + (忙 ? ' disabled aria-busy="true">撤销中…' : '>撤销本次导入') + '</button>' +
        '<button class="rbtn tiny ghost" data-gal-undo-hide="1"' + (忙 ? ' disabled' : '') + '>知道了</button>' +
      '</div></div>';
  }

  function 画导出区(们) {
    var 选 = 界面.导出选 || 们.map(function (x) { return x.id });
    var h = '<div class="apx" style="margin:0 0 12px;border-color:var(--accent)">';
    h += '<div class="apx-flow"><b>导出套装</b>　勾选要装进包里的面板；包里带页面（html/css/js）与依赖（变量 / 正则 / 设定库那一节）</div>';
    /* meta.接口：这套模板要用到哪些正则 / 变量 / 面板（导入时按它对一遍卡） */
    h += '<div class="rrep-hint" data-gal-exp-iface="1" style="margin-top:4px">' + (function () {
      try {
        var 项们 = 们.filter(function (p) { return 选.indexOf(p.id) >= 0 }).map(面板到包项);
        var 口 = 接口声明(项们);
        return '包里带 meta.接口（版本 ' + 口.版本 + '）：正则 ' + 口.正则.length + ' 条 / 变量 ' + 口.变量.length +
          ' 个 / 面板 ' + 口.面板.length + ' 块 —— 导入时会拿它跟当前卡对一遍。';
      } catch (e) { return '接口声明没算出来：' + ((e && e.message) || e); }
    })() + '</div>';
    h += '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:8px 0">' +
      '<label class="rfld" style="margin:0"><span>套装名</span><input class="apf-in" data-gal-meta="名" value="' + 逃(界面.元.名) + '" placeholder="例如：我的 galgame 四件套"></label>' +
      '<label class="rfld" style="margin:0"><span>作者</span><input class="apf-in" data-gal-meta="作者" value="' + 逃(界面.元.作者) + '"></label>' +
      '<label class="rfld" style="margin:0"><span>说明</span><input class="apf-in" data-gal-meta="说明" value="' + 逃(界面.元.说明) + '"></label>' +
      '</div>';
    h += '<div class="apx-tags">' + 们.map(function (p) {
      return '<label class="apx-tag" style="cursor:pointer"><input type="checkbox" data-gal-pick="' + 逃(p.id) + '"' +
        (选.indexOf(p.id) >= 0 ? ' checked' : '') + '> ' + 逃(p.名) + '</label>';
    }).join('') + '</div>';
    h += '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' +
      '<button class="rbtn" data-gal-exp-do="1">生成并下载 .gal套装.json</button>' +
      '<button class="rbtn ghost" data-gal-exp-copy="1">复制 JSON</button>' +
      '<button class="rbtn ghost" data-gal-exp-close="1">收起</button>' +
      '</div></div>';
    return h;
  }

  function 画报告(R) {
    var h = '<div style="line-height:2">';
    h += '<b>分析报告</b>　面板 ' + R.面板数 + ' 个　·　依赖：变量 ' + R.依赖数.变量 + ' / 正则 ' + R.依赖数.正则 + ' / 设定库词条 ' + R.依赖数.设定库 +
      '　·　' + (R.红 ? '<span style="color:var(--bad-tx,#c0392b)">有红项，不许自动套用</span>' : (R.黄 ? '<span style="color:var(--warn-tx,#8a6d1f)">有黄项（可套用，看清楚再点）</span>' : '<span style="color:var(--ok-tx,#2e7d32)">全部通过</span>'));
    h += '<div style="margin-top:6px">' + R.项.map(function (x) {
      var 线 = x.图标 + ' <b>' + 逃(x.名) + '</b>（' + 逃(x.类型) + '）　依赖：变量 ' + x.依赖数.变量 + ' / 正则 ' + x.依赖数.正则 + ' / 词条 ' + x.依赖数.设定库;
      if (x.语法) 线 += '<br>　<span style="color:var(--bad-tx,#c0392b)">语法错误：' + 逃(x.语法) + '</span>';
      x.安全.forEach(function (s) { 线 += '<br>　<span style="color:' + (s.级别 === '红' ? 'var(--bad-tx,#c0392b)' : 'var(--warn-tx,#8a6d1f)') + '">' + (s.级别 === '红' ? '🔴 ' : '🟡 ') + 逃(s.说) + '</span>' });
      return '<div>' + 线 + '</div>';
    }).join('') + '</div>';
    if (Object.keys(R.变量).length) h += '<div style="margin-top:6px">变量：' + 逃(Object.keys(R.变量).join('、')) + '</div>';
    if (Object.keys(R.正则).length) h += '<div>正则：' + 逃(Object.keys(R.正则).join('、')) + '</div>';
    if (Object.keys(R.设定库).length) h += '<div>设定库词条：' + 逃(Object.keys(R.设定库).join('、')) + '</div>';
    if (R.冲突.length) h += '<div style="margin-top:6px;color:var(--warn-tx,#8a6d1f)">冲突与提醒：<br>　' + R.冲突.map(逃).join('<br>　') + '</div>';
    h += '</div>';
    return h;
  }

  function 画导入区() {
    var h = '<div class="apx" style="margin:0 0 12px;border-color:var(--accent)">';
    h += '<div class="apx-flow"><b>导入套装</b>　先分析（不落地）→ 看报告 / 预览 / 接口清单 → 才「加载这套模板」' +
      (界面.导入从 ? '　<span class="rrep-hint">（从「' + 逃(界面.导入从) + '」那个位置导入）</span>' : '') + '</div>';
    h += '<label class="rfld" style="margin:8px 0 6px"><span>粘贴 .gal套装.json（也可以从文件读）</span>' +
      '<textarea class="apf-box" data-gal-imp-ta rows="5" spellcheck="false">' + 逃(界面.导入文) + '</textarea></label>';
    h += '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="rbtn" data-gal-imp-file="1">选一个 .json 文件</button>' +
      '<button class="rbtn" data-gal-imp-ana="1">分析</button>' +
      '<button class="rbtn ghost" data-gal-imp-clear="1">清空</button>' +
      '<button class="rbtn ghost" data-gal-imp-close="1">收起</button>' +
      '<input type="file" id="gal-imp-file" accept=".json,application/json,text/plain" style="display:none">' +
      '</div>';
    if (界面.报告) {
      h += '<div style="margin-top:10px">' + 画报告(界面.报告) + '</div>';
      /* 统一接口：包里 declare 了什么、卡里缺什么（缺的才问要不要建） */
      h += 画接口对齐(界面.对齐);
      h += '<div style="margin-top:8px"><b style="font-size:var(--fs-sm)">预览（沙箱里渲染，只读）</b>' +
        '<div class="apx-tags" style="margin:7px 0">' + 界面.报告.项.map(function (x, i) {
          return '<button class="rbtn tiny' + (i === 界面.导入选 ? '' : ' ghost') + '" data-gal-imp-pick="' + i + '">' + 逃(x.名) + '</button>';
        }).join('') + '</div>' +
        '<div class="apf-h" style="margin:4px 0 6px">' + (function () {
          var x = 界面.报告.项[界面.导入选] || 界面.报告.项[0];
          if (!x) return '';
          if (x.级别 === '红') return '<b style="color:var(--bad-tx,#c0392b)">这一块要跑脚本，已按只读展示（不执行）</b> —— 确认安全再导入。';
          if (x.级别 === '黄') return '<b style="color:var(--warn-tx,#8a6d1f)">注意：这一块用了外链或浏览器存储，预览会真的执行它的脚本。</b>';
          return '预览会执行这块面板的脚本（沙箱里，碰不到工作台）。';
        })() + '</div>' +
        '<iframe class="apf-frame" data-gal-imp-pv="1" sandbox="allow-scripts" style="height:210px" title="导入预览"></iframe></div>';
      h += '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' +
        '<button class="rsave" data-gal-land="1"' + (界面.报告.红 ? ' disabled' : '') + '>✓ 加载这套模板（四块面板立即生效）</button>' +
        '<button class="rbtn ghost" data-gal-land-card="1"' + (界面.报告.红 ? ' disabled' : '') + ' title="旧玩法：把每块面板写成应用项 / 正则 / 格式词条">套用进卡（写应用项 / 正则 / 词条）</button>' +
        '<span class="rrep-hint">' + (界面.报告.红
          ? '有红项（语法或安全）—— 拒绝加载，先修好'
          : ('加载会换掉这几块面板的界面（' + (界面.报告.面板数) + ' 块）；接口按上面的清单来，已有的不动')) +
        '</span></div>';
    }
    h += '</div>';
    return h;
  }

  function 画编辑区() {
    var e = 界面.编辑;
    var h = '<div class="apx" style="margin:0 0 12px;border-color:var(--accent)">';
    h += '<div class="apx-flow"><b>' + (e.id ? '编辑面板' : '新建面板') + '</b>　' +
      '<input class="apf-in" style="max-width:260px" data-gal-ed-name="1" value="' + 逃(e.名) + '" placeholder="面板名">' +
      '<button class="rbtn tiny" data-gal-ed-save="1">保存进套装</button>' +
      '<button class="rbtn tiny ghost" data-gal-ed-pv="1">刷新预览</button>' +
      '<button class="rbtn tiny ghost" data-gal-ed-close="1">取消</button></div>';
    h += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:9px">' +
      '<label class="rfld" style="margin:0"><span>HTML（正文结构；外壳给你 #ap-root 和 api）</span>' +
      '<textarea class="apf-box" data-gal-ed-html rows="7" spellcheck="false">' + 逃(e.html) + '</textarea></label>' +
      '<label class="rfld" style="margin:0"><span>CSS（只在这块面板里生效）</span>' +
      '<textarea class="apf-box" data-gal-ed-css rows="7" spellcheck="false">' + 逃(e.css) + '</textarea></label>' +
      '</div>';
    h += '<label class="rfld" style="margin:9px 0 0"><span>JS（模块脚本；可用 api / $ / $$ / 安 / 写）</span>' +
      '<textarea class="apf-box" data-gal-ed-js rows="6" spellcheck="false">' + 逃(e.js) + '</textarea></label>';
    h += '<iframe class="apf-frame" data-gal-ed-pv="1" sandbox="allow-scripts" style="height:190px;margin-top:9px" title="编辑预览"></iframe>';
    h += '<div class="apf-h">保存后它就进面板列表，可以预览 / 套用 / 导出 / 排序。套用时进卡的是「自定义面板」那一块（一条围栏正则 + 可选一节格式规定）。</div>';
    h += '</div>';
    return h;
  }

  /* ============================================================
     **可视化布局编辑器（P23）**
     ------------------------------------------------------------
     用户：「最终效果升级为可视化布局编辑器（拖拽/缩放 → 百分比坐标写入前端、
     取消 ↑/↓）」。

     做法：
       · 已套用的每块面板是舞台上一格：**拖标题条挪位置、拖右下角改大小**；
       · 坐标一律存**百分比**（相对舞台宽高）—— 换窗口大小、换分辨率都不变形；
       · 存进套装库（localStorage['eleckoi.gal套装'].布局），刷新还在；
       · 导出前端页时一起带给前端（页面/assets/布局.json），前端按它摆位；
       · **上下移按钮取消** —— 层级由「拖到哪 / 置顶」决定，不再靠列表顺序。

     坐标系约定（前端页那边同一套）：x/y 是左上角，w/h 是宽高，
     都是舞台的百分比（0~100，两位小数）；z 是层级。
     ============================================================ */
  var 布局默认 = {
    scene: { x: 0, y: 0, w: 100, h: 100, z: 0 },
    hud: { x: 68, y: 3, w: 29, h: 26, z: 5 },
    /* 选项区放在对话框上方：原来 y58 h30（58~88）和 dlg y70 h22（70~92）叠了 18%，
       导出后选项把正文整段盖住（2026-10-19 真机截图确认）。40~66 与 70 起不重叠。 */
    choice: { x: 4, y: 40, w: 44, h: 26, z: 6 },
    /* 玩家侧前端页的两块：对话框 / 立绘 —— 它们不是「面板」，没有套用一说，
       但位置要能从这儿调（P23「坐标写入前端页参数」）。 */
    dlg: { x: 2, y: 70, w: 96, h: 22, z: 3 },
    sprite: { x: 34, y: 8, w: 32, h: 60, z: 1 },
    /* 扩展两块（task-33）：模态类面板 —— 位置给「盖住舞台」的默认，层级写死成
       主界面 0 < CG 图鉴库 10 < 设置界面 20（和 页面/index.html 的 z-index 同一口径）。 */
    settings: { x: 8, y: 6, w: 84, h: 78, z: (typeof 常量 !== 'undefined' ? 常量.面板层级('设置') : 20) },
    gallery: { x: 5, y: 5, w: 90, h: 84, z: (typeof 常量 !== 'undefined' ? 常量.面板层级('CG图鉴') : 10) },
    wide: { x: 4, y: 26, w: 92, h: 34, z: 4 }
  };
  function 布局类(p) {
    var id = String((p && p.id) || ''), t = String((p && p.类型) || '');
    if (t === 'frontdlg' || id === '__dlg') return 'dlg';
    if (t === 'frontsprite' || id === '__sprite') return 'sprite';
    if (id.indexOf('scene') >= 0 || t === 'scene') return 'scene';
    if (id === 'gal-settings' || t === 'settings') return 'settings';
    if (id === 'gal-cgdex' || id === 'gal-gallery' || t === 'gallery') return 'gallery';
    if (id.indexOf('hud') >= 0) return 'hud';
    if (id.indexOf('choice') >= 0) return 'choice';
    return 'wide';
  }
  function 一数(v, 兜底) { var n = Number(v); return isFinite(n) ? n : 兜底 }
  /* 夹进 0~100：太小的块看不见，越界的块会被裁掉 —— 两种都要挡住（E-039/E-042 那类） */
  function 夹布局(g) {
    var o = {
      x: 一数(g && g.x, 0), y: 一数(g && g.y, 0),
      w: 一数(g && g.w, 30), h: 一数(g && g.h, 20),
      z: 一数(g && g.z, 1)
    };
    o.w = Math.max(8, Math.min(100, o.w));
    o.h = Math.max(6, Math.min(100, o.h));
    o.x = Math.max(0, Math.min(100 - o.w, o.x));
    o.y = Math.max(0, Math.min(100 - o.h, o.y));
    o.z = Math.max(0, Math.round(o.z));
    /* 百分比留两位就够 —— 拖出来的 37.4391% 存进卡里没意义 */
    o.x = Math.round(o.x * 100) / 100; o.y = Math.round(o.y * 100) / 100;
    o.w = Math.round(o.w * 100) / 100; o.h = Math.round(o.h * 100) / 100;
    return o;
  }
  function 取布局(p) {
    var 库 = 读库();
    var 存 = (库.布局 && p && 库.布局[String(p.id)]) || null;
    var 底 = 布局默认[布局类(p)] || 布局默认.wide;
    return 夹布局(存 || 底);
  }
  function 存格布局(id, g) {
    if (!id) return false;
    var 库 = 读库();
    库.布局 = 库.布局 || {};
    库.布局[String(id)] = 夹布局(g);
    var 好 = 存库(库);
    /* 作者拖完 / 重置完，当前这份前端页模板的布局快照跟着更新 */
    if (好) 记当前前端布局快照();
    return 好;
  }
  function 清格布局(id) {
    var 库 = 读库();
    if (库.布局 && 库.布局[String(id)]) { delete 库.布局[String(id)]; if (存库(库)) 记当前前端布局快照() }
  }
  function 清全部布局() { var 库 = 读库(); 库.布局 = {}; if (存库(库)) 记当前前端布局快照() }
  /* ============================================================
     前端页模板的「布局快照」（用户 2026-10-18 第四轮）
     ------------------------------------------------------------
     用户口径：**装载前端页 = 界面调整一起换**。每份前端页模板在套装库里
     存一份布局快照：舞台里各面板的 x / y / 宽 / 高 百分比 + 层级 + UI 缩放
     + 舞台高度。装载 / 轮播切到这一份时套进界面调整；作者拖动 / 缩放 /
     改 UI 缩放后，这份模板的快照跟着更新（存格 / 存缩放 / 存舞台高时顺手
     记一笔）；切回旧模板时恢复它自己那份，**绝不重置**。

     存放：套装库.前端布局[模板id] = { 布局, 缩放, 舞台高, 时间 }
     读库不做白名单，所以这个键会原样带回来（见 读库 的「以后新加的键」）。
     ============================================================ */
  function 前端布局表() {
    var 库 = 读库();
    var t = 库.前端布局;
    return (t && typeof t === 'object' && !Array.isArray(t)) ? t : {};
  }
  function 取前端布局快照(id) {
    var 键 = String(id || '');
    if (!键) return null;
    var 快 = 前端布局表()[键];
    return (快 && typeof 快 === 'object' && !Array.isArray(快)) ? 快 : null;
  }
  function 存前端布局快照(id) {
    var 键 = String(id || '').trim();
    if (!键) return false;
    var 库 = 读库();
    var 源 = (库.布局 && typeof 库.布局 === 'object' && !Array.isArray(库.布局)) ? 库.布局 : {};
    var 布 = {};
    Object.keys(源).forEach(function (k) { 布[k] = 夹布局(源[k]) });
    库.布局 = 布;
    if (!库.前端布局 || typeof 库.前端布局 !== 'object' || Array.isArray(库.前端布局)) 库.前端布局 = {};
    库.前端布局[键] = {
      布局: 布,
      缩放: 取缩放(),
      舞台高: 取舞台高(),
      时间: Date.now()
    };
    return 存库(库);
  }
  function 套用前端布局快照(id) {
    var 快 = 取前端布局快照(id);
    if (!快) return false;
    var 库 = 读库();
    var 源 = (快.布局 && typeof 快.布局 === 'object' && !Array.isArray(快.布局)) ? 快.布局 : {};
    var 布 = {};
    Object.keys(源).forEach(function (k) { 布[k] = 夹布局(源[k]) });
    库.布局 = 布;
    var 缩 = Number(快.缩放);
    库.缩放 = isFinite(缩) && 缩 > 0
      ? Math.round(Math.max(缩放范围.最小, Math.min(缩放范围.最大, 缩)) * 100) / 100
      : 缩放范围.默认;
    var 高 = Number(快.舞台高);
    库.舞台 = (库.舞台 && typeof 库.舞台 === 'object') ? 库.舞台 : {};
    库.舞台.高 = isFinite(高) && 高 > 0 ? Math.round(Math.max(380, Math.min(1600, 高))) : 舞台默认高;
    return 存库(库);
  }
  function 记当前前端布局快照() {
    try { return 存前端布局快照(前端当前id()) } catch (e) { return false }
  }
  function 删前端布局快照(id) {
    var 库 = 读库(), 键 = String(id || '');
    if (!键 || !库.前端布局 || typeof 库.前端布局 !== 'object' || !库.前端布局[键]) return false;
    delete 库.前端布局[键];
    return 存库(库);
  }
  /* **舞台高度**（用户：「整个方框拉伸的按钮太小，根本看不到」+「拉长了，一点中间那些模块就缩回去」）：
     把「舞台本身」做成可拉高的容器，高度存套装库 —— 重画后不会回到默认。
     默认 560px，夹在 380~1600。 */
  var 舞台默认高 = 560;
  function 取舞台高() {
    try {
      var 库 = 读库();
      var n = Number(库.舞台 && 库.舞台.高);
      if (!isFinite(n) || n <= 0) return 舞台默认高;
      return Math.round(Math.max(380, Math.min(1600, n)));
    } catch (e) { return 舞台默认高 }
  }
  function 存舞台高(v) {
    var n = Number(v);
    if (!isFinite(n)) return false;
    try {
      var 库 = 读库();
      库.舞台 = 库.舞台 || {};
      库.舞台.高 = Math.round(Math.max(380, Math.min(1600, n)));
      var 好 = 存库(库);
      if (好) 记当前前端布局快照();
      return 好;
    } catch (e) { return false }
  }
  /* 当前最高层：**要算上没存过布局的面板默认 z**。
     只数库存过的那几格的话，拖第一块时 最高层()=0 → z=1，
     反而被别的面板（默认 z 5/6）压到下面去 —— 拖到最上面却不显示在最上面。 */
  function 最高层() {
    var m = 0, 库 = 读库(), 布 = 库.布局 || {};
    var 算 = function (id, 类) {
      var g = 布[String(id)];
      var z = Number(g && g.z != null ? g.z : ((布局默认[类] || 布局默认.wide).z));
      if (isFinite(z) && z > m) m = z;
    };
    try {
      面板们().forEach(function (p) {
        if (!已套用(p)) return;
        算(p.id, 布局类(p));
      });
    } catch (e) {}
    Object.keys(布).forEach(function (k) { 算(k, 布局类({ id: k })) });
    算('__dlg', 'dlg'); 算('__sprite', 'sprite');
    return m;
  }
  function 布局文(g) { return g.x + '% · ' + g.y + '% · ' + g.w + '% × ' + g.h + '%' }

  /* ============================================================
     **UI 缩放（P23 追加）**：玩家侧整套 UI 的大小比例。
     ------------------------------------------------------------
     用户口径：「作者拖完看到的最终界面 = 玩家看到的界面，所以坐标和 UI 缩放比例
     都要存进前端」。缩放**只影响 UI 元素尺寸**，不改变舞台百分比坐标系
     （所以前端用根字号 / CSS 变量乘，不用 transform:scale —— 那会连坐标系一起缩、
     也会把字糊掉）。夹在 0.6 ~ 1.6，默认 1。
     ============================================================ */
  var 缩放范围 = { 最小: 0.6, 最大: 1.6, 默认: 1 }
  function 取缩放() {
    var 库 = 读库();
    var n = Number(库.缩放);
    if (!isFinite(n) || n <= 0) return 缩放范围.默认;
    return Math.round(Math.max(缩放范围.最小, Math.min(缩放范围.最大, n)) * 100) / 100;
  }
  function 存缩放(v) {
    var 库 = 读库();
    var n = Number(v);
    库.缩放 = isFinite(n) && n > 0 ? Math.round(Math.max(缩放范围.最小, Math.min(缩放范围.最大, n)) * 100) / 100 : 缩放范围.默认;
    if (存库(库)) 记当前前端布局快照();
    return 库.缩放;
  }

  /* 一格：标题条（拖它挪位置）+ 预览 iframe + 右下角把手（拖它改大小） */
  function 画格(p, 当背景) {
    var g = 取布局(p);
    var 头 = 当背景 ? '' : '<div class="gal-lay-head" data-gal-drag="' + 逃(p.id) + '">' +
      '<b>' + 逃(p.名) + '</b>' +
      '<span class="gal-lay-num">' + 布局文(g) + '</span>' +
      '<span class="gal-lay-act">' +
        '<button class="rbtn tiny ghost" data-gal-top="' + 逃(p.id) + '" title="把这块放到最上面">置顶</button>' +
        '<button class="rbtn tiny ghost" data-gal-layreset="' + 逃(p.id) + '" title="回到默认位置与大小">重置这块</button>' +
      '</span></div>';
    /* 玩家侧那两块（对话框 / 立绘）不是 iframe，画成占位样块 —— 让作者一眼看出
       「这一格是前端页的对话区」而不是又一块面板。 */
    var 类 = String((p && p.类型) || '');
    var 内容 = (类 === 'frontdlg')
      ? '<div class="gal-fin-dlgmock">……雨下大了，她把手里的伞往你这边偏了偏。<b>（对话框 · 玩家侧）</b></div>'
      : (类 === 'frontsprite')
        ? '<div class="gal-fin-spritemock">立绘<b>（玩家侧）</b></div>'
        : '<iframe class="gal-fin-frame" data-gal-pv2="' + 逃(p.id) + '" sandbox="allow-scripts" title="' + 逃(p.名) + '"></iframe>';
    /* ============================================================
       场景层：背景是**图**（#代号 换出来的真文件 / media/xxx.png）时，
       舞台里铺一层 background-image 并 cover；是渐变就保持原样
       （渐变由场景面板自己的 .gs-stage 画，这里不再叠一层）。
       （用户反馈④）
       ============================================================ */
    var 底图 = '';
    if (当背景 && 类 === 'scene') {
      var 景 = null;
      try { 景 = 场景首景(p) } catch (e) {}
      if (景 && 景.是图) {
        var 源 = String(景.图 || '');
        try { if (typeof mediaSrc === 'function') 源 = mediaSrc(源) } catch (e) {}
        底图 = '<div class="gal-fin-scenebg" data-gal-scenebg="1" style="background-image:url(' + 图地址(源) + ');background-size:cover;background-position:center"></div>';
      }
    }
    return '<div class="gal-lay-box' + (当背景 ? ' gal-lay-bg' : '') + '" data-gal-box="' + 逃(p.id) + '"' +
      ' style="left:' + g.x + '%;top:' + g.y + '%;width:' + g.w + '%;height:' + g.h + '%;z-index:' + g.z + '">' +
      头 + 底图 + 内容 +
      (当背景 ? '' : '<i class="gal-lay-resize" data-gal-resize="' + 逃(p.id) + '" title="拖我改大小"></i>') +
      '</div>';
  }

  /* ------------------------------------------------------------
     **最终效果** = 布局编辑器的舞台（玩家在卡里看到的样子）。
     ------------------------------------------------------------ */
  function 画最终效果(全们) {
    var 示例 = '……雨下大了，她把手里的伞往你这边偏了偏。';
    var 空前 = 当前前端空白();
    var 们 = (全们 || []).filter(function (p) {
      try {
        if (!已套用(p) || p.类型 === 'frontpage') return false;
        /* 空白前端页模板：状态栏 / 选项块 / 场景切换不参与界面调整（不能残留上一套） */
        if (空前 && 是三块内建(p.id)) return false;
        return true;
      } catch (e) { return false }
    });
    if (!们.length) {
      return '<div class="pcard gal-final"><div class="pcard-title">界面调整<span class="pcard-sub">现在看到的界面，就是最后游玩的界面</span>' +
        '<span class="pcard-sub">' + (空前 ? '空白模板·未附带面板' : '还没有套用任何面板') + '</span></div>' +
        '<div class="gal-fin-stage"><div class="gal-fin-msg">' +
        (空前
          ? '当前前端页是空白模板（未附带面板）—— 切回带面板的模板，状态栏 / 选项块 / 场景切换就会回到这里。'
          : '点上面任意一块的「✦ 一键套用」，套进来的面板会出现在这里；点「✕ 取消套用」就会从这里和卡里一起消失。') +
        '</div></div></div>';
    }
    /* **场景是背景层，不是一块面板**（用户：那个蓝框不该铺满一块，应该在最下层当背景） */
    var 布景们 = 们.filter(function (p) { return 布局类(p) === 'scene' });
    var 其余 = 们.filter(function (p) { return 布局类(p) !== 'scene' });
    var 底 = 布景们.slice(0, 1).map(function (p) { return 画格(p, true) }).join('');
    var 块 = 其余.slice(0, 8).map(function (p) { return 画格(p, false) }).join('');
    /* 玩家侧前端页的两块（不是面板，永远在）：对话框 / 立绘 —— 位置同样可拖、可缩放，
       导出前端页时写进「前端页参数」。 */
    var 伪块 = [
      { id: '__sprite', 名: '立绘（玩家侧）', 类型: 'frontsprite' },
      { id: '__dlg', 名: '对话框（玩家侧）', 类型: 'frontdlg' }
    ].map(function (p) { return 画格(p, false) }).join('');
    return '<div class="pcard gal-final" data-gal-final="1">' +
      '<div class="pcard-title">界面调整' +
        '<span class="pcard-sub">现在看到的界面，就是最后游玩的界面</span>' +
        (typeof 问 === 'function' ? 问('这一块就是玩家在卡里看到的样子（现在看到的界面，就是最后游玩的界面）：每块面板都能拖能缩放，位置按舞台的百分比记下来（x / y / 宽 / 高），导出前端页时一起带过去，前端按同一套坐标摆。拖标题条挪位置、拖右下角改大小、坐标存百分比（换窗口不变形）、层级靠「拖到哪 / 置顶」；' +
          + ' 场景面板在最底层当背景。上下移按钮已经取消了 —— 想换层级就把那块拖一下（或者点「置顶」）。') : '') +
        '<span style="margin-left:auto;display:flex;align-items:center;gap:10px">' +
          '<span class="gal-uiscale" title="玩家侧整套 UI 的大小（只影响 UI 元素尺寸，不改舞台百分比坐标）">' +
            '<span>UI 缩放</span>' +
            '<input type="range" min="' + Math.round(缩放范围.最小 * 100) + '" max="' + Math.round(缩放范围.最大 * 100) +
              '" step="5" data-gal-uiscale="1" value="' + Math.round(取缩放() * 100) + '" aria-label="UI 缩放">' +
            '<b data-gal-uiscalev="1">' + Math.round(取缩放() * 100) + '%</b>' +
          '</span>' +
          '<button class="rbtn tiny ghost" data-gal-layoutreset="1" title="所有面板回到默认位置与大小">重置布局</button>' +
        '</span></div>' +
      '<div class="gal-fin-stage" data-gal-stage="1" data-gal-stage-h="' + 取舞台高() + '" style="--界面缩放:' + 取缩放() + ';height:' + 取舞台高() + 'px">' + 底 + 块 + 伪块 +
      '<i class="gal-stage-resize" data-gal-stresize="1" title="拖我改舞台高度（整个最终效果区域会变高；重画后保持）"></i>' +
      '</div>' +
      (其余.length > 8 ? '<div class="apf-h" style="margin-top:6px">只画前 8 块（卡里也是这个上限）</div>' : '') +
      '</div>';
  }

  /* ============================================================
     套装区布局（用户 2026-10-18）
     ------------------------------------------------------------
      · 最外面一个带边框的长方体（.gal-suite-frame）= 「一套」；
      · 第一行：套装总栏（⬆ 导入套装 / ⬇ 导出套装 / ＋ 新建面板 / 一句话说明），横跨整行；
      · 第二行起：前端页是总卡（左上、最多半宽 1fr:1fr、模板轮播预览 340px），
       状态栏 / 选项块 / 场景切换是附属卡（右侧与下方、更小）；
       窄屏 <1100px 单列且前端页排最上（见 styles.css）；
      · 每张卡头部横排「⬆ 导入模板 / ⬇ 导出模板」，大小一致、边框统一。
     卡片的排列顺序 = 用户 2026-10-18 的口径：**前端页是总卡**（容器左上角，
     最多半宽，见 styles.css 的 1fr:1fr 网格），状态栏 / 选项块 / 场景切换是
     附属卡（右侧与下方，尺寸更小）；窄屏 <1100px 回退单列，前端页仍排第一个。
     自定义面板排在四块之后（.gal-suite-grid 自动换行）。
     ============================================================ */
  var 网格顺序 = ['gal-hud', 'front', 'gal-choice', 'gal-scene', 'gal-settings', 'gal-cgdex'];
  function 网格面板们() {
    var 全 = 面板们();
    var 出 = [];
    网格顺序.forEach(function (id) {
      for (var i = 0; i < 全.length; i++) if (String(全[i].id) === id) { 出.push(全[i]); break }
    });
    全.forEach(function (p) { if (出.indexOf(p) < 0) 出.push(p) });
    return 出;
  }
  function 画套装总栏() {
    return '<div class="gal-suite-bar" data-gal-suite-bar="1">' +
      '<div class="gal-suite-bar-t"><b>galgame 套装</b>' +
        '<span class="pcard-sub">四个面板算一套 · 每块能单独换模板 · 整套能一起导入导出</span>' +
        (typeof 问 === 'function' ? 问('这一块管的是「面板长什么样」：状态栏 / 前端页 / 选项块 / 场景切换各是一块模板。'
          + '每块卡上的「⬆ 导入模板」＝ 先预览、再点「套用这个模板」，立即生效；'
          + '顶栏的「⬆ 导入套装」＝ 一次把整包四块换掉，并且跟这张卡对一遍接口（正则 / 变量）：'
          + '已有的直接复用，缺的问你一句再建 —— 绝不覆盖作者的数据。'
          + '换模板只换界面；素材绑定与演出数据在素材库 / 导图里，这一块一根手指都不碰。') : '') +
      '</div>' +
      '<div class="gal-suite-bar-a" data-gal-suite-acts="1">' +
      '<button class="rbtn" data-gal-imp-open="1" title="导入套装 = 只导入 UI 模板（四块面板 + 依赖声明），不会覆盖卡数据/素材/演出；已有同名模板会先问">⬆ 导入套装（UI 模板）</button>' +

        '<button class="rbtn ghost" data-gal-new="1">＋ 新建面板</button>' +
        '<button class="rbtn ghost" data-gal-suite-help="1" aria-expanded="' + (界面.说明开 ? 'true' : 'false') + '">' +
          (界面.说明开 ? '收起说明' : '说明') + '</button>' +
      '</div>' +
      /* 这句说明一直留在 DOM 里（测试与「说明」按钮都认它）；默认收起，
         点「说明」才展开 —— 收起时总栏保持干净的一行。 */
      '<div class="gal-suite-bar-s" data-gal-suite-note="1"' + (界面.说明开 ? '' : ' hidden') + '>' +
        '一句话说明：这一套 = 前端页（总卡，左上、最多半宽；模板轮播 ◀ ▶ 切换）+ 状态栏 / 选项块 / 场景切换（附属卡，右侧与下方、更小）。' +
        '每张卡的「⬆ 导入模板」先预览、再点「套用这个模板」立即生效；顶栏「⬆ 导入套装」一次换完整包四块，' +
        '并按 meta.接口 对一遍正则 / 变量：已有的复用，缺的才问要不要建，不静默覆盖。' +
        '换模板只换界面模板；素材绑定与演出数据在素材库 / 导图里，这里一根手指都不碰。' +
      '</div>' +
      '</div>';
  }

  /* ============================================================
     接口清单条（用户 2026-10-18）
     ------------------------------------------------------------
     三块卡正下方一条**可折叠的横条**：列出每块面板装载时会接哪些接口。
     默认收起；点标题展开。清单来自 面板接口清单() —— 和「✓ 装载」
     真正去建的接口是**同一份来源**（E-098 的教训：别两处各说各话）。
     说明都收进问号里，横条本身只留标题 + 计数 + 展开/收起。
     ============================================================ */
  function 画接口清单条() {
    var 们 = [];
    try {
      们 = [找面板('front'), 找面板('gal-hud'), 找面板('gal-choice'), 找面板('gal-scene'),
      找面板('gal-settings'), 找面板('gal-cgdex')].filter(Boolean);
    } catch (e) { 们 = [] }
    var 开 = !!界面.接口开;
    var h = '<div class="gal-iface" data-gal-iface-bar="1">' +
      '<button class="gal-iface-h" data-gal-iface-toggle="1" type="button" aria-expanded="' + (开 ? 'true' : 'false') + '"' +
        ' title="装载一块面板模板时，工具会顺带把这些接口接上（只补缺的，已有的一个字都不改）">' +
        '<b>各面板装载时会接哪些接口</b>' +
        '<span class="gal-iface-sub">' + 们.length + ' 块面板 · 正则 / 变量 / 媒体 / 格式词条</span>' +
        '<span class="gal-iface-x" data-gal-iface-x="1">' + (开 ? '收起' : '展开') + '</span>' +
        (typeof 问 === 'function'
          ? 问('「✓ 装载该模板 / ✓ 装载该前端页」不只是换一张皮：它会把这（几）块面板要用的变量、正则规则（含 mdc-* / mstop-* 媒体规则）、媒体代号、格式词条一起接上 —— 缺的才建，已有的复用，绝不覆盖作者的数据。这一条列的就是那份清单。')
          : '') +
      '</button>' +
      '<div class="gal-iface-b" data-gal-iface-body="1"' + (开 ? '' : ' hidden') + '>' +
        '<div class="gal-iface-grid" data-gal-iface-grid="1">' + 们.map(画接口清单卡).join('') + '</div>' +
        '<div class="gal-iface-note">装载只补缺的：已有的变量 / 正则 / 词条一个字都不改；媒体代号要先去媒体库登记（没登记的会在清单里标出来）。</div>' +
      '</div>' +
      '</div>';
    return h;
  }
  /* 用户 2026-10-18：接口清单显示「通用占位名」，不要本工程的具体人物 —— 模板要能换卡 */
  function 通用接口名(文) {
    var t = String(文 == null ? '' : 文);
    t = t.replace(/好感度_[^\s·（(、，,/\|]+/g, '好感度_<角色>');
    t = t.replace(/心墙_[^\s·（(、，,/\|]+/g, '心墙_<角色>');
    t = t.replace(/关系_[^\s·（(、，,/\|]+/g, '关系_<角色>');
    t = t.replace(/旗_[^\s·（(、，,/\|]+_[^\s·（(、，,/\|]+/g, '旗_<角色>_<事件>');
    return t;
  }
  function 画接口清单卡(面板) {
    var 清 = 面板接口清单(面板);
    var h = '<div class="gal-iface-card" data-gal-iface-panel="' + 逃(清.id) + '">' +
      '<div class="gal-iface-t"><b>' + 逃(清.名) + '</b>' +
        (typeof 问 === 'function' ? 问(清.说 || '') : '') + '</div>';
    (清.组 || []).forEach(function (组) {
      var 项 = (组.项 || []).map(function (x) {
        var 态 = String(x.态 || '');
        return '<span class="gal-iface-tag' + (态 === '缺' ? ' off' : (态 === '未登记' ? ' warn' : '')) + '"' +
          (x.说 ? ' title="' + 逃(x.说) + '"' : '') + '>' + 逃(通用接口名(x.文)) + '</span>';
      }).join('');
      h += '<div class="gal-iface-g" data-gal-iface-group="' + 逃(组.键) + '">' +
        '<span class="gal-iface-k">' + 逃(组.名) + '</span>' +
        '<span class="gal-iface-v">' + (项 || '<span class="gal-iface-tag gal-iface-none">—</span>') + '</span></div>';
    });
    h += '</div>';
    return h;
  }

  /* ============================================================
     单面板「⬆ 导入模板」：预览 + 「套用这个模板」→ 立即生效
     ------------------------------------------------------------
     以前点它只是把套装级的导入区打开（语义含糊：到底导给谁？）。
     现在：读一份面板模板（贴 JSON 或选文件）→ 沙箱预览 →
     点「套用这个模板」写进套装库的 覆盖，重画后这块卡立刻换样。
     ============================================================ */
  /* ============================================================
     前端页「⬆ 上传模板」直连（用户 2026-10-18 第四轮）
     ------------------------------------------------------------
     点按钮 → 直接弹 .json 文件选择 → 读完解析 → 一次确认 →
     直接导入并装载该模板。**不再在卡下方展开内联的「导入模板 · 前端页」预览区。**
     空白模板那一格（新建出来的那一格）会被这份上传的模板填上，不再多出一格空模板。
     ============================================================ */
  function 打开前端模板文件(锚) {
    var 框 = null;
    try {
      var 车 = (锚 && 锚.closest) ? 锚.closest('[data-gal-front-carousel]') : null;
      if (车) 框 = 车.querySelector('[data-gal-front-file]');
    } catch (e) {}
    if (!框) { try { 框 = document.querySelector('[data-gal-front-file]') } catch (e) {} }
    if (!框) { try { 框 = document.getElementById('gal-front-file') } catch (e) {} }
    if (!框) { 说('找不到文件选择框 —— 刷新一下页面再试'); return false }
    try { 框.value = '' } catch (e) {}
    try {
      if (框.click) { 框.click(); return true }
    } catch (e) { 报错给作者('打开文件选择出错', e); return false }
    说('这个浏览器不让打开文件选择');
    return false;
  }
  function 读前端模板文件(框) {
    var f = (框 && 框.files && 框.files[0]) ? 框.files[0] : null;
    if (!f) return false;
    var 收 = function (文) {
      try { 应用前端模板文(文) } catch (e) { 报错给作者('导入前端页模板出错', e) }
    };
    try {
      if (typeof FileReader === 'function') {
        var r = new FileReader();
        r.onload = function () { 收(String(r.result == null ? '' : r.result)) };
        r.onerror = function () { 说('文件读不出来：' + (f.name || '')) };
        r.readAsText(f, 'utf-8');
        return true;
      }
    } catch (e) { 报错给作者('读文件出错', e); return false }
    if (f && typeof f.text === 'function') {
      try { f.text().then(收, function () { 说('文件读不出来：' + (f.name || '')) }); return true } catch (e) {}
    }
    说('这个浏览器读不了本地文件 —— 换一个浏览器再试');
    return false;
  }
  /* 读到 JSON 之后的那一步：校验 → 一次确认 → 填进当前空白格（或新增一格）→ 直接装载 */
  function 应用前端模板文(文) {
    var 原 = String(文 == null ? '' : 文);
    if (!原.trim()) { 说('文件是空的，没有可导入的模板'); return false }
    var 解 = 解包套装(原);
    if (!解.好) { 说('模板读不了：' + 解.错); return false }
    var 项 = (解.包 && Array.isArray(解.包.面板)) ? 解.包.面板[0] : null;
    if (!项 || typeof 项 !== 'object') { 说('包里第一块不是面板'); return false }
    var 页 = 面板页(项);
    if (空页(页)) { 说('这份模板的页面是空的 —— 没有可装载的东西'); return false }
    var 语法 = 看语法(页.js);
    if (语法) { 说('这份模板有语法错误，不许装载：' + 语法); return false }
    var 安全 = 扫安全(页);
    if (安全.some(function (x) { return x.级别 === '红' })) { 说('这份模板有红项（安全）—— 不许装载，先修好'); return false }
    var 名 = String(项.名 || (解.包.meta && 解.包.meta.名) || '上传的前端页');
    var 参 = (项.参数 && typeof 项.参数 === 'object') ? 抄(项.参数) : {};
    var 依 = 项依赖(项);
    var 带 = 单模板自带面板({ 项: 项, 包: 解.包 });
    var 话 = '导入并装载前端页模板「' + 名 + '」？' + String.fromCharCode(10) + String.fromCharCode(10) +
      '读完直接设为当前前端页，并把它声明的变量 / 正则 / 媒体 / 格式词条接上（只补缺的）；' +
      '素材、演出数据和卡里已有的内容一个都不动。';
    if (typeof confirm === 'function') {
      var 行 = false;
      try { 行 = !!confirm(话) } catch (e) { 行 = false }
      if (!行) { 说('没导入（' + 名 + '）'); return false }
    }
    /* 空白模板那一格：就填这一格，别再并进一格空模板 */
    var 当前 = 当前前端项();
    var 目标id = '';
    if (当前 && !当前.内置 && 前端模板空白(当前)) {
      var 库 = 读库(), 改过 = false;
      (Array.isArray(库.前端模板) ? 库.前端模板 : []).forEach(function (x) {
        if (!x || String(x.id) !== String(当前.id)) return;
        x.名 = 名; x.页面 = 页规范(页); x.参数 = 参; x.依赖 = 依;
        x.面板 = 带; x.时间 = Date.now(); x.来源 = '上传';
        改过 = true;
      });
      if (改过 && 存库(库)) 目标id = String(当前.id);
    }
    if (!目标id) {
      var 新 = 加前端模板(名, 页, 参, 依, '上传', 带);
      if (新) 目标id = String(新.id || '');
    }
    if (!目标id) { 说('模板没存进套装库（本机存储满了？）'); return false }
    if (!存前端当前(目标id)) { 说('模板存了，但没设成当前（本机存储满了？）'); return false }
    /* 直接装载：自带的三块 + 接口一起上（和「✓ 装载该前端页」同一条路） */
    装载前端页(目标id);
    return true;
  }
  function 打开单模板(id) {
    var 面板 = 找面板(id);
    if (面板 && String(面板.类型 || '') === 'frontpage') {
      /* 前端页不再有内联导入区：直接弹文件选择（用户 2026-10-18 第四轮） */
      打开前端模板文件();
      return;
    }
    界面.单模板 = { id: String(id), 文: '', 项: null, 名: '', 级别: '', 安全: [], 语法: '', 错: '' };
    重画();
  }
  function 关闭单模板() { 界面.单模板 = null; 重画(); }
  function 读单模板(文) {
    var s = 界面.单模板;
    if (!s) return null;
    if (文 != null) s.文 = String(文);
    if (!String(s.文 || '').trim()) {
      var ta = null;
      try { ta = document.querySelector('[data-gal-tpl-ta]') } catch (e) {}
      if (ta) s.文 = String(ta.value == null ? '' : ta.value);
    }
    var 原 = String(s.文 || '');
    s.错 = ''; s.项 = null; s.名 = ''; s.级别 = ''; s.安全 = []; s.语法 = '';
    if (!原.trim()) { s.错 = '还没有内容 —— 把面板模板 JSON 贴上面，或者点「选一个 .json」'; 重画(); return s }
    var 解 = 解包套装(原);
    if (!解.好) { s.错 = 解.错; 重画(); return s }
    var 项 = 解.包.面板[0];
    if (!项 || typeof 项 !== 'object') { s.错 = '包里第一块不是面板'; 重画(); return s }
    var 页面 = 项.页面 || {};
    s.项 = 项;
    /* 整包留着：前端页模板可能还带着状态栏 / 选项块 / 场景切换（用户 2026-10-18） */
    s.包 = 解.包;
    s.名 = String(项.名 || (解.包.meta && 解.包.meta.名) || '面板模板');
    s.安全 = 扫安全(页面);
    s.语法 = 看语法(页面.js);
    s.级别 = s.语法 ? '红' : (s.安全.some(function (x) { return x.级别 === '红' }) ? '红' : (s.安全.length ? '黄' : '绿'));
    重画();
    return s;
  }
  /* 单面板模板包里除自己以外的那几块（只认状态栏 / 选项块 / 场景切换） */
  function 单模板自带面板(s) {
    var 包 = (s && s.包 && Array.isArray(s.包.面板)) ? s.包.面板 : [];
    var 出 = [];
    包.forEach(function (x) {
      if (!x || x === s.项) return;
      var 类 = 自带面板类(x);
      if (!类) return;
      if (出.some(function (y) { return 自带面板类(y) === 类 })) return;
      出.push(x);
    });
    return 出;
  }
  function 套用单模板() {
    var s = 界面.单模板;
    if (!s || !s.项) { 说('先读一份模板（贴 JSON 或选文件），看过预览再套用'); return }
    if (s.级别 === '红') { 说('这份模板有红项（语法或安全）—— 不许直接套用'); return }
    var 面板 = 找面板(s.id);
    if (!面板) { 说('要装的那块面板已经不在了'); return }
    /* 前端页：导入的模板先收进「套装库 › 前端模板」，再设为当前那一格 ——
       这样它就出现在轮播里（内置 + 用户模板），以后随时能切回来。 */
    if (面板.类型 === 'frontpage') {
      /* 包里如果还带着另外三块（前端页模板自带面板），一起收进这一格 */
      var 带 = 单模板自带面板(s);
      var 前项 = 加前端模板(s.名, 面板页(s.项),
        (s.项.参数 && typeof s.项.参数 === 'object') ? 抄(s.项.参数) : {}, 项依赖(s.项), '单面板', 带);
      if (!前项 || !存前端当前(前项.id)) { 说('模板没存进套装库（本机存储满了？）'); return }
      界面.单模板 = null;
      说('「' + 面板.名 + '」换成模板「' + s.名 + '」了' + (带.length ? ('（还带了 ' + 带.length + ' 块面板，一起换上了）') : '') +
        ' —— 立即生效；用 ◀ ▶ 切换，或点「⏏ 卸载该前端页（回内置）」');
      重画();
      return;
    }
    var 旧覆 = null;
    try { var 现覆 = 面板覆盖(面板); if (现覆) 旧覆 = 抄(现覆) } catch (e0) {}
    var 扩写 = null;
    try { 扩写 = 扩展() } catch (e0) {}
    var 是扩 = !!(扩写 && typeof 扩写.是扩展面板 === 'function' && 扩写.是扩展面板(面板));
    var 参 = null;
    if (是扩) {
      参 = {};
      try {
        if (typeof 模板制作 !== 'undefined' && 模板制作 && typeof 模板制作.读模板 === 'function') {
          var 基 = 模板制作.读模板(面板.id);
          if (基 && 基.参数 && typeof 基.参数 === 'object') 参 = 抄(基.参数);
        }
      } catch (e0) {}
      var 包参 = (s.项.参数 && typeof s.项.参数 === 'object') ? s.项.参数 : {};
      Object.keys(包参).forEach(function (k) { 参[k] = 抄(包参[k]) });
    }
    var 好 = 存面板覆盖(面板.id, {
      名: s.名,
      参数: (s.项.参数 && typeof s.项.参数 === 'object') ? 抄(s.项.参数) : {},
      页面: 面板页(s.项), 依赖: 项依赖(s.项),
      时间: Date.now(), 来源: '单面板'
    });
    if (!好) { 说('模板没存进套装库（本机存储满了？）'); return }
    /* 两块扩展面板的可见参数编辑器读的是 模板制作.模板们。
       导入包把参数带进来了，就同步进模板真源；否则编辑器显示旧值，
       作者改完保存也只会改到模板，盖不过刚导入的覆盖（2026-11-21 定向复验）。
       这里必须等真实保存回执：落盘失败就撤掉刚存的面板覆盖，不能仍说「立即生效」。 */
    if (是扩) {
      var T = null;
      try { T = (typeof 模板制作 !== 'undefined' && 模板制作) ? 模板制作 : null } catch (e0) {}
      if (!T || typeof T.写模板持久 !== 'function') {
        try { 存面板覆盖(面板.id, 旧覆) } catch (e0) {}
        说('模板保存接口没加载，已撤回这次套用；原模板 / 面板覆盖保持不变');
        return;
      }
      界面.单模板 = null;
      return T.写模板持久(面板.id, 参, { 来源: '面板整包', 依赖: 项依赖(s.项) }).then(function (r) {
        if (!r || r.ok !== true) {
          try { 存面板覆盖(面板.id, 旧覆) } catch (e0) {}
          var 因 = (r && (r.错 || r.话)) || '模板保存失败';
          说('模板没有落盘，已撤回这次套用：' + 因);
          重画();
          return false;
        }
        说('「' + 面板.名 + '」换成模板「' + s.名 + '」了 —— 立即生效；不喜欢点「↺ 卸载该模板（回内置）」');
        重画();
        return true;
      }, function (e) {
        try { 存面板覆盖(面板.id, 旧覆) } catch (e0) {}
        说('模板没有落盘，已撤回这次套用：' + ((e && e.message) || e));
        重画();
        return false;
      });
    }
    界面.单模板 = null;
    说('「' + 面板.名 + '」换成模板「' + s.名 + '」了 —— 立即生效；不喜欢点「↺ 卸载该模板（回内置）」');
    重画();
  }
  /* ============================================================
     **卸载（用户 2026-10-19）**
     ------------------------------------------------------------
     以前只有「✓ 装载」，想回内置版得去点藏在「模板：…」小字里的
     「↺ 恢复自带模板」，而且一点就撤、没有确认。现在：

       · 三块卡：装载过模板时给「↺ 卸载该模板（回内置）」
       · 前端页：不是内置时给「⏏ 卸载该前端页（回内置）」
       · **两条都走「点两次」确认**（ElecKoi WebView 里原生 confirm 不可靠）
       · 只撤「模板覆盖」；卡里的变量 / 正则 / 应用项一个都不动；
         套装库里的**其它模板**也一个都不删（删整个模板是另一颗按钮）
       · 前端页卸载 = 撤 front 覆盖 + 切回 builtin + 恢复内置布局快照，
         并把「从这份前端模板带进来的」三块面板覆盖一起撤掉
         （作者自己单块导入的覆盖不动）
     ============================================================ */
  function 卸载确认中(id) {
    var k = String(id || '');
    return !!(界面.卸待 && 界面.卸待.id === k && (Date.now() - 界面.卸待.at) < 9000);
  }
  function 卸载按钮字(id, 是前端) {
    if (卸载确认中(id)) return '⚠ 再点一次确认卸载';
    return 是前端 ? '⏏ 卸载该前端页（回内置）' : '↺ 卸载该模板（回内置）';
  }
  /* 真的撤。返回有没有撤掉。 */
  function 卸载面板模板(id) {
    var 面板 = 找面板(id);
    if (!面板) return false;
    if (面板.类型 === 'frontpage') {
      if (!前端已装载()) { 说('前端页现在就是内置版，不用卸载'); return false }
      var 库 = 读库();
      var 旧id = 前端当前id();
      var 有覆 = !!(库.覆盖 && 库.覆盖.front);
      if (库.覆盖) delete 库.覆盖.front;
      库.前端当前 = 'builtin';
      var 好 = 存库(库);
      if (!好) { 说('卸载没存住（本机存储满了？）'); return false }
      /* 先把这份模板当前布局记进它自己的快照，再恢复内置那份；
         没有内置快照就保持现状（套用函数会自己退避）。 */
      if (有覆) 存前端布局快照(旧id);
      try { 套用自带面板({ 内置: true }) } catch (e) { 报错给作者('卸载前端页时撤三块面板出错', e) }
      套用前端布局快照('builtin');
      说('⏏ 卸载了前端页模板「' + String(前端模板名(旧id) || '') + '」—— 已回到内置前端页' +
        (有覆 ? '，内置布局快照也恢复了' : '') + '；卡里的数据没动，套装库里的模板也都还在');
      重画();
      return true;
    }
    if (清面板覆盖(id)) {
      说('↺ 卸载了「' + 面板.名 + '」的模板 —— 回到工具自带的那版（卡里的数据没动）');
      重画();
      return true;
    }
    说('这一块现在就是内置版，不用卸载');
    return false;
  }
  /* 卸载入口：第一下只亮确认，第二下（9 秒内）才真的撤。 */
  function 点卸载模板(id) {
    var 面板 = 找面板(id);
    if (!面板) { 说('这块面板已经不在了'); return false }
    var 是前端 = String(面板.类型 || '') === 'frontpage';
    var 有 = 是前端 ? 前端已装载() : !!面板覆盖(面板);
    if (!有) { 说(是前端 ? '前端页现在就是内置版，不用卸载' : '这一块现在就是内置版，不用卸载'); return false }
    var 键 = String(id);
    if (卸载确认中(键)) {
      界面.卸待 = null;
      return 卸载面板模板(键);
    }
    界面.卸待 = { id: 键, at: Date.now() };
    说('再点一次「' + (是前端 ? '⏏ 卸载该前端页（回内置）' : '↺ 卸载该模板（回内置）') +
      '」确认卸载（9 秒内有效；只撤模板覆盖，不动卡里的数据）');
    重画();
    return false;
  }
  /* 注意：本文件里已经有一个 项名(项, i)（套装包里的面板名）。
     这里查的是「前端模板 id → 名字」，**不能用同名函数** —— 函数声明会
     互相覆盖，加载套装时面板名会全变成「导入的模板」。 */
  function 前端模板名(id) {
    var 列 = 前端模板们();
    for (var i = 0; i < 列.length; i++) if (String(列[i].id) === String(id)) return 列[i].名;
    return '';
  }
  /* 老名字保留：程序里直接调用时立刻撤（按钮那条路走 点卸载模板 的两次确认）。 */
  function 恢复面板模板(id) { return 卸载面板模板(id) }
  function 画单模板区(面板) {
    var s = 界面.单模板 || {};
    var h = '<div class="gal-suite-tpl" data-gal-tpl="' + 逃(面板.id) + '">';
    h += '<div class="gal-suite-bar-t"><b>导入模板 · ' + 逃(面板.名) + '</b>' +
      '<span class="pcard-sub">只换这一块；看过预览再点「套用这个模板」</span>' +
      '<button class="rbtn tiny ghost gal-suite-tpl-x" data-gal-tpl-close="1">收起</button></div>';
    h += '<label class="rfld gal-suite-tpl-ta"><span>面板模板 JSON（.gal面板.json，或 .gal套装.json 的第一块）</span>' +
      '<textarea class="apf-box" data-gal-tpl-ta="1" rows="4" spellcheck="false">' + 逃(s.文) + '</textarea></label>';
    h += '<div class="gal-suite-tpl-row">' +
      '<button class="rbtn tiny" data-gal-tpl-read="1">预览</button>' +
      '<button class="rbtn tiny ghost" data-gal-tpl-file="1">选一个 .json</button>' +
      '<input type="file" id="gal-tpl-file" accept=".json,application/json,text/plain" style="display:none">' +
      (s.错 ? '<span class="rrep-hint">' + 逃(s.错) + '</span>' : '') +
      '</div>';
    if (s.项) {
      h += '<div class="apx-flow gal-suite-tpl-meta">模板：<b>' + 逃(s.名) + '</b>　类型 ' + 逃(s.项.类型) +
        '　·　变量 ' + ((s.项.依赖 && s.项.依赖.变量) || []).length +
        ' / 正则 ' + ((s.项.依赖 && s.项.依赖.正则) || []).length +
        ' / 设定库 ' + ((s.项.依赖 && s.项.依赖.设定库) || []).length + '</div>';
      (s.安全 || []).forEach(function (x) {
        h += '<div class="gal-suite-tpl-warn" style="color:' + (x.级别 === '红' ? '#c0392b' : '#8a6d1f') + '">' +
          (x.级别 === '红' ? '🔴 ' : '🟡 ') + 逃(x.说) + '</div>';
      });
      if (s.语法) h += '<div class="gal-suite-tpl-warn" style="color:#c0392b">语法错误：' + 逃(s.语法) + '</div>';
    }
    /* **预览框和「套用」按钮一打开就在**：没有内容时预览是空的、按钮 disabled，
       但作者一眼能看出下一步是「贴 JSON → 看预览 → 套用」。 */
    var 可套 = !!(s.项) && s.级别 !== '红';
    h += '<iframe class="apf-frame gal-suite-tpl-pv" data-gal-tpl-pv="1" sandbox="allow-scripts" title="模板预览"></iframe>';
    h += '<div class="gal-suite-tpl-row">' +
      '<button class="rsave" data-gal-tpl-apply="1"' + (可套 ? '' : ' disabled') + '>✓ 套用这个模板（立即生效）</button>' +
      '<span class="rrep-hint">' + (!s.项
        ? '先贴一份模板 / 选文件，看过预览再套用'
        : (s.级别 === '红'
          ? '有红项（语法或安全）—— 拒绝套用，先修好'
          : '套用只换这一块面板的界面；素材 / 演出数据不动')) + '</span></div>';
    h += '</div>';
    return h;
  }

  /* ============================================================
     接口对齐清单（用户 2026-10-18）
     ------------------------------------------------------------
     导入套装时先算一份：包里声明的正则 / 变量，卡里有哪些、缺哪些。
     缺的列成「需要补的接口」，作者点「现在补上」才建；已有的一律复用。
     ============================================================ */
  function 画接口对齐(对) {
    if (!对) return '';
    var h = '<div class="gal-suite-need" data-gal-need="1">';
    h += '<div class="apx-flow"><b>需要补的接口</b>　' +
      (对.缺.length ? ('缺 ' + 对.缺.length + ' 项') : '一个都不缺') +
      '　·　已有的 ' + 对.有.length + ' 项直接复用' +
      (对.来自声明 ? '' : '　·　<span class="rrep-hint">包里没有 meta.接口（老包），这份清单是按面板依赖现算的</span>') +
      '</div>';
    if (对.缺.length) {
      h += '<div class="gal-suite-need-l" data-gal-need-list="1">' + 对.缺.map(function (x) {
        return '<span class="apx-tag gal-suite-need-t" data-gal-need-item="' + 逃(x.类 + ':' + x.键) + '">' + 逃(x.说) + '</span>';
      }).join('') + '</div>';
      h += '<div class="gal-suite-tpl-row">' +
        '<button class="rbtn tiny" data-gal-need-make="1">现在补上（只建缺的，不覆盖已有的）</button>' +
        '<span class="rrep-hint">不补也能加载面板，只是脚本读不到这些接口</span></div>';
    }
    if ((对.冲突 || []).length) {
      h += '<div class="gal-suite-tpl-warn" style="color:#8a6d1f">' + 对.冲突.map(逃).join('<br>') + '</div>';
    }
    if ((对.未声明 || []).length) {
      h += '<div class="rrep-hint">包里带了、但 meta.接口 没声明的：' + 逃(对.未声明.join('、')) + '</div>';
    }
    h += '</div>';
    return h;
  }

  /* 第五步只保留这一套中央预览。目标值始终使用真实的 panel:<id>，
     下拉与面板卡入口由同一套接线更新 [data-gal-unified-preview]。 */
  function 画统一预览() {
    var 列 = 取第五步预览选项() || [];
    var 当 = String(第五步预览值());
    return '<div class="gal-final gal-unified" data-gal-final="1">' +
      '<div class="apf-h">最终效果 · 示例预览</div>' +
      '<label class="gal-preview-target"><span>预览目标</span>' +
        '<select class="rsel" data-gal-preview-target="1">' +
          列.map(function (项) {
            var 值 = String(项.值);
            return '<option value="' + 逃(值) + '"' + (值 === 当 ? ' selected' : '') + '>' + 逃(项.名) + '</option>';
          }).join('') +
        '</select></label>' +
      '<div class="rnote">这里仅核对示例效果；第六步「真机试玩」用于真实设备环境验证。</div>' +
      '<div data-gal-unified-preview="1">' + 第五步预览内容() + '</div>' +
      '</div>';
  }

  function 画分区() {
    /* **失败过就别在每次渲染时重试** —— 否则 fetch 一直失败（文件缺失 / selftest 沙箱里
       fetch 直接 reject）时，会变成：画 → 载入 → reject → 重画 → 画 → … 的无限循环，
       把事件循环饿死（selftest 就是这么卡住的，看着像「测试永远跑不完」）。
       重试只留给「重新读一次」那颗按钮（它先清 读错 再载入）。 */
    if (!数() && !读错 && !在读) 载入();
    var 们 = 网格面板们();
    /* 外框：一个带边框的长方体 = 「一套」（.gal-suite-frame，样式在 styles.css 里） */
    var h = '<div class="pcard gal-suite-frame" data-gal-suite="1">';
    /* 第一行：套装总栏，横跨整行 */
    h += 画套装总栏();
    if (!数()) {
      h += '<div class="rnote gal-suite-note" style="margin:10px 0 0">' +
        (读错 ? ('读不到数值生成物（prototype/数值常量.json）：' + 逃(读错) + ' —— 状态栏的阶段名与条、以及导出套装都要它。')
              : '正在读数值生成物（prototype/数值常量.json）…') +
        '<button class="rbtn tiny ghost" data-gal-again="1" style="margin-left:8px">重新读一次</button></div>';
    }
    if (界面.上次) h += 画公示(界面.上次);
    if (界面.导出开) h += 画导出区(们);
    if (界面.导入开) h += 画导入区();
    if (界面.编辑) h += 画编辑区();
    /* 第二行起：前端页总卡左上（最多半宽、模板轮播）+ 三块附属卡右侧/下方（窄屏单列，总卡最上） */
    h += '<div class="gal-suite-grid" data-gal-suite-grid="1">' + 们.map(画面板卡).join('') + '</div>';
    /* 三块卡正下方：接口清单条（默认收起，点标题展开） */
    h += 画接口清单条();
    /* 用户 2026-10-19：所有美化完成后的统一确认按钮 —— 放在接口条和界面调整之间 */
    try { if (typeof window !== 'undefined' && typeof window.更新到卡横条 === 'function') h += window.更新到卡横条(); } catch (e) {}
    h += 画统一预览();
    if (数() && !探测角色().length) {
      h += '<div class="apf-h" style="margin-top:9px">卡里还没有 <code>好感度_</code> 变量 —— 预览用的是示例角色「' + 逃(预览角色()) +
        '」。套用「状态栏」时会自动认角色；卡里一个都没有就先到变量页建一个，或者用「一键制卡」产出。</div>';
    }
    h += '</div>';
    /* 切换动画只挂在「刚换完那一屏」：这一屏的 HTML 已经带上 data-gal-swap 了，
       下一次整页重画就不再带（否则每点一次按钮三块卡都重播一遍动画）。 */
    try { 界面.换过 = null } catch (e) {}
    return h;
  }
  function 注假数据(html, 假, 提示) {
    var 垫 = '<script>window.__预览变量=' + 内嵌(假) + ';window.__预览条目={entries:[]};<' + '/script>';
    if (提示) 垫 += '<div style="position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;padding:6px 8px;background:#fff8e1;color:#5a4300;border:1px solid #e8cf8a;border-radius:6px;font:12px/1.45 sans-serif;pointer-events:none">' + 逃(提示) + '</div>';
    var s = String(html == null ? '' : html);
    var i = s.indexOf('<body>');
    if (i < 0) return s;
    return s.slice(0, i + 6) + 垫 + s.slice(i + 6);
  }
  /* ------------------------------------------------------------
     导入预览：红项**不执行脚本**，只给静态 markup。
     ------------------------------------------------------------
     分析里判了红的（eval / new Function / fetch / XMLHttpRequest /
     document.write / @import），连预览都不许跑 —— 一跑就等于先把
     别人的脚本执行了一遍，再问你要不要导入。红的只渲染静态结构，
     配一句「已按只读展示」；黄的（外链 / 浏览器存储）可以跑，
     但预览上方挂一条黄条提示。
     ------------------------------------------------------------ */
  function 预览文档(项, 级别) {
    var 页 = (项 && 项.页面) || {};
    var 红 = (String(级别 || '') === '红');
    return 组装(String((项 && 项.名) || '导入预览'), {
      html: String(页.html || ''),
      css: String(页.css || ''),
      js: 红 ? '' : String(页.js || '')
    });
  }

  /* ============================================================
     **收集要画的面板框。**
     ------------------------------------------------------------
     两个选择器分开查（逗号列表在测试桩里不认；真浏览器里等价）。
     **不能直接在 querySelectorAll 的结果上 .concat** —— 真浏览器给的是
     NodeList（没有 concat），一调就抛 TypeError；外面的 catch 一吞，
     整块预览一个都不画，界面上就是四块纯黑。测试桩给的是数组，
     所以这条只在真浏览器里炸（2026-10-19 用户报「预览全黑」的根因）。
     ============================================================ */
  function 收集预览框(doc) {
    var d = doc || document;
    var 甲 = [], 乙 = [];
    try { 甲 = d.querySelectorAll('[data-gal-pv]') || [] } catch (e) { 甲 = [] }
    try { 乙 = d.querySelectorAll('[data-gal-pv2]') || [] } catch (e) { 乙 = [] }
    return Array.prototype.slice.call(甲).concat(Array.prototype.slice.call(乙));
  }
  function 画预览们() {
    /* B15：先让第五步统一预览按当前选择原地刷新；
       容器里的框下面会跳过，避免场景预览被这一轮改成第一景。 */
    try { 同步第五步预览选择器(); } catch (e) {}
    try { 刷新第五步预览(true); } catch (e) {}
    var 们 = 收集预览框(document);
    for (var i = 0; i < 们.length; i++) {
      var f = 们[i], id = '';
      try { id = String(f.getAttribute('data-gal-pv') || f.getAttribute('data-gal-pv2') || '') } catch (e) {}
      /* B15：统一预览容器里的框由 刷新第五步预览 自己填（场景要按选中行）。 */
      try {
        if (f.closest && f.closest('[data-gal-unified-preview]')) continue;
      } catch (e) {}
      /* 空白前端页模板：三块建卡显示占位，绝不把上一套模板的预览再画回去 */
      if (当前前端空白() && 是三块内建(id)) { try { f.srcdoc = '' } catch (e) {} continue }
      var 面板 = 找面板(id);
      if (!面板) continue;
      try {
        /* 换过模板的（含前端页那块）就画模板自己那份；没有才画工具自带的 */
        var 覆页 = 覆页面(面板覆盖(面板));
        if (覆页) { f.srcdoc = 注假数据(组装(面板.名, 覆页), 假变量()); continue }
        if (面板.类型 === 'frontpage') { f.srcdoc = 前端页文档(); continue }
        f.srcdoc = 注假数据(组装(面板.名, 面板组(面板)), 假变量());
      } catch (e) {
        f.srcdoc = '<!doctype html><meta charset="utf-8"><body style="background:#1b1b21;color:#8b8ba3;font:13px sans-serif;padding:14px">这块面板现在画不出来：' + 逃((e && e.message) || e) + '</body>';
      }
    }
    /* 导入预览：报告里选中的那一块（沙箱里跑，只读） */
    var ip = null;
    try { ip = document.querySelector('[data-gal-imp-pv]') } catch (e) {}
    if (ip && 界面.报告 && 界面.包) {
      var 项 = 界面.包.面板[界面.导入选] || 界面.包.面板[0];
      var 线 = (界面.报告.项[界面.导入选] || 界面.报告.项[0]) || null;
      try { ip.srcdoc = 注假数据(预览文档(项, 线 ? 线.级别 : '绿'), 假变量()) }
      catch (e) { ip.srcdoc = '' }
    }
    /* 单面板模板预览：先看再套（红项不执行脚本，和导入预览同一条规矩） */
    var tp = null;
    try { tp = document.querySelector('[data-gal-tpl-pv]') } catch (e) {}
    if (tp && 界面.单模板 && 界面.单模板.项) {
      try { tp.srcdoc = 注假数据(预览文档(界面.单模板.项, 界面.单模板.级别), 假变量()) }
      catch (e) { tp.srcdoc = '' }
    }
    /* 编辑器预览：直接读三个框里的内容 */
    var ep = null;
    try { ep = document.querySelector('[data-gal-ed-pv]') } catch (e) {}
    if (ep && 界面.编辑) {
      try { ep.srcdoc = 注假数据(组装(界面.编辑.名, { html: 界面.编辑.html, css: 界面.编辑.css, js: 界面.编辑.js }), 假变量()) } catch (e) {}
    }
    /* 前端页轮播：一格一个模板，各自 srcdoc（不是四块卡那套 data-gal-pv） */
    var 轮框 = [];
    try { 轮框 = document.querySelectorAll('[data-gal-front-pv]') } catch (e) { 轮框 = [] }
    if (轮框 && 轮框.length) {
      var 列模 = 前端模板们();
      for (var q = 0; q < 轮框.length; q++) {
        var 框 = 轮框[q], 模id = '';
        try { 模id = String(框.getAttribute('data-gal-front-pv') || '') } catch (e) {}
        if (!模id) continue;
        var 模 = null;
        for (var w = 0; w < 列模.length; w++) if (String(列模[w].id) === 模id) { 模 = 列模[w]; break }
        if (!模) continue;
        var 页模 = 前端模板页(模);
        try { 框.srcdoc = 空页(页模) ? '' : 注假数据(前端预览文档(模.名, 页模), 假变量()) } catch (e) { 框.srcdoc = '' }
      }
    }
  }


  function 找模板(id) {
    for (var i = 0; i < 模板们.length; i++) if (模板们[i] && 模板们[i].id === id) return 模板们[i];
    return null;
  }
  function 默认参数(id, 角) {
    var t = 找模板(id), p = {};
    (t && t.字段 || []).forEach(function (f) { p[f.键] = 抄(f.默认) });
    if (id === 'gal-hud') p.角色 = String(角 || '');
    /* 场景：模板那两行是默认；作者导过背景图的行要盖掉它（存在套装库里），
       而且**代号换成真文件路径**再写进页面（卡里那份页面没有 manifest） */
    if (id === 'gal-scene') p.场景 = 场景线(找面板(id));
    return p;
  }
  function 默认标题(id, 角) {
    if (id === 'gal-hud') return 角 ? ('状态栏 · ' + 角) : '状态栏';
    var t = 找模板(id);
    return (t && t.名) || '应用页';
  }

  /* ============================================================
     一键套用
     ------------------------------------------------------------
     和上面那 13 个模板走同一条路：
       建一条应用项（参数预填）→ app导出() 写进「正则」页 → 「卡片展示」看得见。
     套用「状态栏」时，顺手问一句要不要把 好感度_ / 心墙_ 建进卡里 ——
     初值与上下限也全取生成物（story_day 不建：数值生成物里没有它的口径，
     见《galgame变量与EJS清单》).
     ============================================================ */
  function 套用(id) {
    var 面板 = 找面板(id);
    if (!面板) return;
    var 扩套 = 扩展();
    if (扩套 && typeof 扩套.是扩展面板 === 'function' && 扩套.是扩展面板(面板) && typeof 扩套.套用 === 'function') {
      try { return 扩套.套用(面板) } catch (e) { 报错给作者('套用扩展面板出错', e); return false }
    }
    /* 2026-10-26：frontpage 不再通向出卡（出卡只留两个口）——
       这里给一句指路，别让「一键套用」变成第三条暗路。 */
    if (面板.类型 === 'frontpage') { 说('出卡只在制卡页和整张卡预览两处 —— 那两处会自动把卡和前端一起打，这里单独导容易漏东西'); return }
    if (typeof APPS === 'undefined' || !APPS || !APPS.items) { 说('应用页还没读回来，等一下再点'); return }
    if (面板.类型 !== 'custom' && !数()) {
      if (读错) { 说('读不到数值生成物（prototype/数值常量.json）：' + 读错 + ' —— 状态栏的阈值全靠它，先修好再套用'); return }
      说('正在读数值生成物…');
      载入(function () { 套用(id) });
      return;
    }
    var 角 = 探测角色()[0] || '';
    var 认 = 识别面板应用(面板);
    var 位 = -1, 建了 = [], 旧歧义 = false;
    if (认.精确.length) {
      位 = APPS.items.indexOf(认.精确[0]);
    } else if (认.旧) {
      /* 旧工程且本地面板、应用项两侧都唯一：补来源标记，沿用原应用项。 */
      认.旧.来源面板id = String(面板.id);
      位 = APPS.items.indexOf(认.旧);
    } else if (认.有歧义) {
      旧歧义 = true;
    }
    if (位 < 0) {
      var 新目 = app新增(面板.类型 === 'custom' ? 'gal-custom' : id);
      if (面板.类型 === 'custom') {
        新目.来源面板id = String(面板.id);
        新目.参数 = { 标题: 面板.名, 页面html: 面板.页面.html, 页面css: 面板.页面.css, 页面js: 面板.页面.js };
        新目.标题 = 面板.名;
      } else {
        新目.参数 = 默认参数(id, 角);
        新目.标题 = 默认标题(id, 角);
      }
      APPS.items.push(新目);
      位 = APPS.items.length - 1;
      if (id === 'gal-hud' && 角) 建了 = 补变量(角);
    }
    APPS_选 = 位;
    try { APP_预览签 = '' } catch (e) {}
    try { if (typeof STORE !== 'undefined' && STORE.saveApps) STORE.saveApps() } catch (e) {}
    var 成 = (typeof app导出 === 'function') ? app导出(位, true) : false;
    /* 这块面板自己带的「设定库」节 —— 也写进去（带块标记，换模板就整块换掉）。
       内建四块没有设定库依赖，所以这一步对它们是空操作。 */
    if (成) { try { 写面板设定库(面板, 位) } catch (e) { 报错给作者('设定库那一节没写进去', e) } }
    重画();
    if (!成) { 说('套用没成 —— 这条模板生成失败了，看右栏那条的报错'); return }
    说('已套用「' + 面板.名 + '」' + (建了.length ? ('，并建了变量 ' + 建了.join('、')) : '') +
       (旧歧义 ? '；同名应用项归属不明确，已新建独立项，原有内容未动' : '') +
       ' —— 到「卡片展示」第 ③ 节看效果（在「应用页」右栏也能改参数）');
  }


  /* 把一块面板自己带的「设定库」节写进它那块应用项的格式正文（带块标记）。 */
  function 写面板设定库(面板, 位) {
    if (!面板) return false;
    var 词们 = 汇总依赖([{ 依赖: (面板.依赖 || 空依赖()) }], '设定库');
    var 名们 = Object.keys(词们);
    if (!名们.length) return false;
    var it = (typeof APPS !== 'undefined' && APPS && APPS.items) ? APPS.items[位] : null;
    if (!it) return false;
    var C = String.fromCharCode(10);
    var 键 = 块键(面板.名);
    var 段 = 名们.map(function (名) { return '### ' + 名 + C + String(词们[名].正文 || '') }).join(C + C);
    var 题 = (名们.length === 1) ? 名们[0] : ('galgame 套装（' + 名们.length + ' 节）');
    var 基 = 写块(String(it.格式正文 || ''), 键, 段);
    存应用格式(位, 基, 题);
    return true;
  }

  /* 把 HUD 要用的变量建进卡里（初值与上下限全取生成物）。重名跳过，不覆盖。 */
  function 补变量(角) {
    if (!角 || typeof VARS === 'undefined' || !VARS || !Array.isArray(VARS.variables)) return [];
    if (typeof newVarItem !== 'function') return [];
    var 轴 = 轴域(), 墙 = 墙域();
    var 寻常 = null, 表 = 阶段表();
    表.forEach(function (s) { if (s && s.名 === '寻常') 寻常 = s });
    var 要 = [];
    if (轴 && typeof 轴.下限 === 'number' && typeof 轴.上限 === 'number') {
      要.push({ 名: '好感度_' + 角, 初: 寻常 ? Math.round((Number(寻常.起) + Number(寻常.止)) / 2) : null,
        小: 轴.下限, 大: 轴.上限, 说: 'HUD 好感度：' + 角 + ' 对玩家的好感连续值（阶段名由它算）' });
    }
    if (墙 && typeof 墙.上限 === 'number') {
      要.push({ 名: '心墙_' + 角, 初: (typeof 墙.初值 === 'number' ? 墙.初值 : null),
        小: 墙底(), 大: 墙.上限, 说: 'HUD 心墙：' + 角 + ' 的心防值（到下限就是破壁）' });
    }
    var 有 = {};
    VARS.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = true });
    var 建 = 要.filter(function (x) { return !有[x.名] });
    if (!建.length) return [];
    var 话 = '要把这几个变量也建进卡里吗？（照生成物填初值与上下限，重名跳过）\n\n' +
      建.map(function (x) { return '· ' + x.名 + '　初值 ' + (x.初 == null ? '（留空）' : x.初) + '　' + x.小 + ' ~ ' + x.大 }).join('\n') +
      '\n\n（story_day 不在这儿建 —— 数值生成物里没有它的口径，见《galgame变量与EJS清单》第 25 行。）';
    if (typeof confirm === 'function' && !confirm(话)) return [];
    建.forEach(function (x) {
      var v = newVarItem();
      v.title = x.名;
      v.type = 'number';
      v.defaultValue = x.初 == null ? '' : String(x.初);
      v.最小 = x.小;
      v.最大 = x.大;
      v.下限策略 = '固定';
      v.readMode = 'on_demand';
      v.description = x.说;
      v.order = VARS.variables.length;
      VARS.variables.push(v);
    });
    try {
      if (typeof vSaveVars === 'function') vSaveVars();
      else if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars();
    } catch (e) { 说('变量建好了但没存住：' + ((e && e.message) || e)) }
    return 建.map(function (x) { return x.名 });
  }

  /* ============================================================
     **前端页参数：把「最终效果」里摆好的百分比坐标打成一份布局包。**
     ------------------------------------------------------------
     契约（和页面/assets/布局.json 一字不差）：
       { format:'eleckoi.gal-layout', version:1,
         区域: { stage|hud|choices|dlg|sprite: {x,y,w,h}, … },
         隐藏: ['navrow'] }
     数字都是相对 #root 的百分比（0~100，两位小数）。
     内置面板 → 前端区域：状态栏→hud、选项块→choices、场景→stage；
     对话框/立绘两块是「玩家侧」的，直接取 __dlg / __sprite 那两格。
     ============================================================ */
  /* 导出时直接读原始套装库：读库() 的兼容回退会把损坏数据藏成“无布局”。 */
  function 导出布局库() {
    if (typeof localStorage === 'undefined') return null;
    var 文 = localStorage.getItem(库键);
    if (!文) return null;
    var 库;
    try { 库 = JSON.parse(文) } catch (e) { throw new Error('套装库布局读取失败：' + ((e && e.message) || e)) }
    if (!库 || typeof 库 !== 'object' || Array.isArray(库)) throw new Error('套装库布局数据形状无效');
    return 库;
  }
  function 有显式Gal布局(库) {
    if (!库) return false;
    var 布 = 库.布局;
    if (Object.prototype.hasOwnProperty.call(库, '布局')) {
      if (!布 || typeof 布 !== 'object' || Array.isArray(布) || Object.keys(布).length) return true;
    }
    if (Object.prototype.hasOwnProperty.call(库, '缩放')) {
      var 数 = Number(库.缩放);
      if (!isFinite(数) || 数 <= 0 || 数 !== 1) return true;
    }
    return false;
  }
  function 校验显式Gal布局(库) {
    var 布 = 库.布局;
    if (布 !== undefined && (!布 || typeof 布 !== 'object' || Array.isArray(布))) throw new Error('套装库布局数据形状无效');
    Object.keys(布 || {}).forEach(function (id) {
      var g = 布[id];
      if (!g || typeof g !== 'object' || Array.isArray(g)) throw new Error('布局「' + id + '」数据形状无效');
      ['x', 'y', 'w', 'h'].forEach(function (k) {
        if (typeof g[k] !== 'number' || !isFinite(g[k])) throw new Error('布局「' + id + '」的 ' + k + ' 不是有效数字');
      });
      if (g.z !== undefined && (typeof g.z !== 'number' || !isFinite(g.z))) throw new Error('布局「' + id + '」的层级不是有效数字');
    });
    if (Object.prototype.hasOwnProperty.call(库, '缩放')) {
      var 数 = 库.缩放;
      if (typeof 数 !== 'number' || !isFinite(数) || 数 <= 0) throw new Error('布局 UI 缩放不是有效数字');
    }
  }
  function 前端布局包() {
    var 库 = 读库(), 布 = (库.布局 && typeof 库.布局 === 'object') ? 库.布局 : {};
    var 区域 = {};
    var 取格 = function (id, 类) {
      var g = 布[String(id)];
      return 夹布局(g ? g : (布局默认[类] || 布局默认.wide));
    };
    /* 已套用的内置面板才写进去（没套用就按默认） */
    var 已 = {};
    try {
      面板们().forEach(function (p) {
        if (!已套用(p)) return;
        var 类 = 布局类(p);
        if (类 === 'hud') 已.hud = p.id;
        else if (类 === 'choice') 已.choices = p.id;
        else if (类 === 'scene') 已.stage = p.id;
      });
    } catch (e) {}
    区域.stage = 已.stage ? 取格(已.stage, 'scene') : 夹布局(布局默认.scene);
    区域.hud = 已.hud ? 取格(已.hud, 'hud') : 夹布局(布局默认.hud);
    区域.choices = 已.choices ? 取格(已.choices, 'choice') : 夹布局(布局默认.choice);
    区域.dlg = 取格('__dlg', 'dlg');
    区域.sprite = 取格('__sprite', 'sprite');
    区域.settings = 取格('gal-settings', 'settings');
    区域.gallery = 取格('gal-cgdex', 'gallery');
    var 包 = { format: 'eleckoi.gal-layout', version: 1, 区域: 区域 };
    /* 默认 1 不写：避免仅仅打开过套装页就给老卡强注一份虚拟布局。 */
    if (Object.prototype.hasOwnProperty.call(库, '缩放') && 取缩放() !== 1) {
      包.缩放 = { 值: 取缩放(), 最小: 缩放范围.最小, 最大: 缩放范围.最大 };
    }
    /* 两块扩展面板的配置 + 层级（task-33）：前端 页面/index.html 按它渲染设置项 / CG 库；
       没有这两块就一个字节都不加（老 ZIP / 普通卡完全不受影响）。 */
    try {
      var 面板配置 = 面板导出配置();
      if (面板配置) { 包.面板 = 面板配置; 包.层级 = 常量.导出层级(); }
    } catch (e) {}
    return 包;
  }
  /* 扩展两块面板 → 前端认的 面板 配置（页面/index.html 的 应用面板配置 消费它）：
       设置 = { 层, 显示:[设置项键], 默认:{...} }
       图鉴 = { 层, 显示模式, 允许大图, 显示未解锁数量, 图集:[{名,代号,变量,条件们,关系}] }
     参数来自「模板制作」页（窗口.模板制作.读模板 → 扩展.参数），没装模板就是默认值。 */
  function 面板导出配置() {
    var g = 扩展();
    if (!g || typeof g.参数 !== 'function') return null;
    var 数夹0 = function (v, 小, 大, 兜) { var n = Number(v); if (!isFinite(n)) n = 兜; return Math.max(小, Math.min(大, n)) };
    var 出 = {};
    try {
      var 设 = g.参数('gal-settings') || {};
      var 显 = (设.显示项 && typeof 设.显示项 === 'object') ? 设.显示项 : {};
      var 全 = ['速度', '自动', '音量BGM', '音量SE', '音量语音', '字号', '瞬间直出', '转场'];
      var 显示 = 全.filter(function (k) {
        if (k === '速度') return 显.文本速度 !== false;
        if (k === '音量BGM' || k === '音量SE' || k === '音量语音') return 显.音量 !== false;
        return true;
      });
      var 默认 = {
        速度: 数夹0(设.文本速度, 8, 120, 32), 自动: 0,
        音量BGM: 数夹0(设.音量, 0, 100, 50), 音量SE: 数夹0(设.音量, 0, 100, 50), 音量语音: 数夹0(设.音量, 0, 100, 50),
        字号: '中', 瞬间直出: false, 转场: true
      };
      出.设置 = { 层: 数夹0(设.层级, 0, 99, (typeof 常量 !== 'undefined') ? 常量.面板层级('设置') : 20), 显示: 显示, 默认: 默认 };
      var cg = g.参数('gal-cgdex') || {};
      var 清 = Array.isArray(cg.清单) ? cg.清单 : [];
      var cg显 = (cg.显示项 && typeof cg.显示项 === 'object') ? cg.显示项 : {};
      出.图鉴 = {
        层: 数夹0(cg.层级, 0, 99, (typeof 常量 !== 'undefined') ? 常量.面板层级('CG图鉴') : 10),
        显示模式: (cg显.未解锁剪影 === false) ? '问号' : '剪影',
        允许大图: true,
        显示未解锁数量: cg显.进度 !== false,
        图集: 清.map(function (x) {
          /* 这里原来调了一个叫「文(…)」的局部函数 —— 套件里根本没有它（别处那个「文」只是拼消息用的局部变量），
             于是真实浏览器里 面板导出配置() 抛 ReferenceError、被 catch 吞成 null：
             布局.json 里永远没有「面板 / 层级」，前端 设置项 / CG 图集成了空配置。
             2.00.1 修：直接 String(...)，不依赖任何全局。 */
          var 名 = String((x && x.名) || '');
          return { 名: 名, 代号: String((x && x.代号) || ''), 变量: 词条命名.CG解锁变量(名), 条件们: [], 关系: '且' };
        }).filter(function (x) { return x.名 })
      };
    } catch (e) { return null }
    return (出.设置 || 出.图鉴) ? 出 : null;
  }

  /* ============================================================
     **交付包：制卡页「导出卡」与美化页「⬇ 导出前端包」共用这一条。**
     ------------------------------------------------------------
     用户 2026-10-19 的口径：
       · 前端页**没装载** → 只导卡（/api/export 那份 JSON，和「导出卡」一字不差）
       · 前端页**装载着**   → 导一个文件夹：<卡名>/01-卡.json、
                              02-前端包.zip、03-导入说明.md
     判断只能在前端做（「装没装」存在浏览器 localStorage 的套装库里，
     服务端不知道），所以两条路都先问 交付包地址()，再走同一个 中转下载。
     ============================================================ */
  function 布局参数() {
    try {
      var 库 = 导出布局库();
      if (!有显式Gal布局(库)) return '';
      校验显式Gal布局(库);
      if (typeof btoa !== 'function') throw new Error('当前浏览器没有 base64 编码能力');
      var 包 = 前端布局包();
      var 文 = JSON.stringify(包);
      if (!文) throw new Error('布局序列化结果为空');
      /* base64url 放 query：JSON 里有中文键，直接塞 URL 会被编码层折腾 */
      return btoa(unescape(encodeURIComponent(文))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {
      throw new Error('作者布局导出失败，本次已中止：' + ((e && e.message) || e));
    }
  }
  /* ============================================================
     **有前端页 → 文件夹交付包**（2026-10-19 · O2；2026-10-26 去掉卡型门）
     ------------------------------------------------------------
     以前这里用「前端已装载()」（当前模板不是 builtin）判断：内置页永远
     builtin，于是点了「导出前端包（含卡数据）」只导 card.json，文案却像
     有前端包；点「装载」内置页也不会变「已装载」。
     **内置页也是前端页** —— galgame 卡默认就跑内置那一版，交付包必须带上
     它（server 的 现编前端 本来就是拿当前页面模板现编，内置/自定义同一路）。
     2026-10-26：普通卡也有前端页（服务端 `现编前端` 走 `规整制作` 会给 normal
     写状态栏配置）。
     以前这里按卡型拦，导致普通卡只导一份 JSON —— 与「导卡 = 卡 + 前端包」冲突。
     ============================================================ */
  function 有前端页() {
    /* 恒真：两种卡都出交付包（卡 + 前端包 + 导入说明）。
       留成函数是为了以后万一又有卡型真不需要前端 —— 改这一处就够。 */
    return true
  }
  /* 有前端页 → 文件夹交付包的地址。
     保留这道判断是为了以后万一又有卡型不需要前端。 */
  function 交付包地址() {
    if (!有前端页()) return '';
    var 路 = '/api/export-three?装载=1';
    var b64 = 布局参数();
    if (b64) 路 += '&布局=' + b64;
    return 路;
  }
  /* 制作区的模板定了没有。没定 → 前端按默认模板跑（assets/制作.json 不写）。
     取不到这个模块（老环境 / 测试里没桩）就当「定了」—— 别凭空吓人。 */
  function 模板没定() {
    try {
      if (typeof 制作区 === 'undefined' || !制作区) return false;
      if (typeof 制作区.冻结原因 === 'function') return !!制作区.冻结原因();
      if (typeof 制作区.已确定 === 'function') return !制作区.已确定();
    } catch (e) {}
    return false;
  }
  /* ============================================================
     **出卡前的硬闸（2026-11-02）**
     ------------------------------------------------------------
     实测：空故事直接点导出 → 207KB 的空卡包，**一个检查都没有**
     （三角色模拟制卡 A09）。所以这一层壳在真正打包之前先问 app.js
     的 出卡前把关()：没条目 / 正文全空 / 战斗缺包 → 拦住并说清缺什么；
     有黄条提醒 → 问一次「还有 N 条提醒，仍要导出吗」；全绿 → 直接导。

     **判定不了就照旧导** —— 门禁沙箱（_devcheck/出卡口）里没有 CARD，
     不许因为「查不了」把导出这条路堵死；那种情况下行为和以前完全一样。
     ============================================================ */
  function 导出交付包() {
    if (typeof 出卡前把关 === 'function') {
      出卡前把关(function () { 导出交付包_直接() });
      return true;
    }
    导出交付包_直接();
    return true;
  }
  function 导出交付包_直接() {
    /* 离线模式导不了（和制卡页原来的 #ch-export 一样），别把一句「没反应」甩给作者 */
    try {
      if (typeof STORE !== 'undefined' && STORE && STORE.live === false) {
        说('离线模式导不了 —— 导出要服务端生成');
        return false;
      }
    } catch (e) {}
    var 路;
    try { 路 = 交付包地址() } catch (e) {
      报错给作者('布局导出失败，本次交付包已中止', e);
      return false;
    }
    if (typeof 中转下载 !== 'function') {
      说('这个版本没有下载器（中转下载）—— 直接打开 ' + 路 + ' 自己存');
      return false;
    }
    if (!路) {
      /* 兜底：正常走不到这儿（有前端页() 现在恒真，地址一定有）。
         真回空串就退回只导卡，别让按钮点了没反应。 */
      var 导卡 = function () { 中转下载('/api/export?download=1', '正在导出卡（这次没拿到交付包地址，只导卡）') };
      if (typeof 导出前查体积 === 'function') 导出前查体积(导卡); else 导卡();
      return true;
    }
    /* ============================================================
       **模板没定 → 前端按默认模板跑：提示一句，照样导。**（2026-10-26 作者定）
       ------------------------------------------------------------
       软提示、**不阻断** —— 口一 / 口二一直就是在没闸的情况下导的，
       加硬闸会打断作者既有流程；但也不能静默：模板参数没进
       assets/制作.json，不说这一句作者会以为它进包了。
       **不许把这里改成 return / 弹确认框。**
       ============================================================ */
    var 未定 = 模板没定();
    var 说明 = 前端已装载()
      ? '正在打包交付文件夹（卡 + 前端包 + 导入说明）'
      : '正在打包交付文件夹（卡 + 内置前端包 + 导入说明）';
    if (未定) 说明 += ' · 模板还没定，前端会用默认模板';
    if (中转下载(路, 说明) === false) return false;
    if (未定) 说('还没定模板：这次导出的前端会用默认模板。');
    return true;
  }
  /* 2026-10-26：原来这里有一个 导出前端页() 别名（转调 导出交付包）。
     出卡只剩制卡页 / 整张卡预览两个口之后没人用它了 —— 删掉，
     少一条「看着能出卡」的暗路。 */

  /* ------------------------------------------------------------
     点击：这一块自己的按钮（不碰 apps.js 那几个处理器）
     ------------------------------------------------------------ */
  /* ------------------------------------------------------------
     套装：导出 / 导入 / 自定义 的动作
     ------------------------------------------------------------ */
  function 选中面板们() {
    var 们 = 面板们();
    if (!界面.导出选) return 们;
    return 们.filter(function (x) { return 界面.导出选.indexOf(x.id) >= 0 });
  }
  function 套装数据() {
    var 全 = 面板们();
    var 选 = 选中面板们();
    var 元 = 界面.元 || {};
    return {
      面板: 全.map(function (p) { return { id: p.id, 名: p.名 }; }),
      已选: 选.map(function (p) { return p.id; }),
      元: {
        名: String(元.名 == null ? '' : 元.名),
        作者: String(元.作者 == null ? '' : 元.作者),
        说明: String(元.说明 == null ? '' : 元.说明)
      }
    };
  }
  function 套装(ids, 元, 方式) {
    if (方式 !== '文件' && 方式 !== '复制') return false;
    if (!Array.isArray(ids) || !ids.length) return false;
    var 全 = 面板们();
    var 选 = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (ids.indexOf(id) !== i) return false;
      var 命中 = null;
      for (var j = 0; j < 全.length; j++) {
        if (全[j].id === id) { 命中 = 全[j]; break }
      }
      if (!命中) return false;
      选.push(命中);
    }
    if (选.length !== ids.length) return false;
    /* 这套里含状态栏 / 场景 / 选项块时，页面必须现算；数值生成物没回来就等一次。
       第六步「Galgame 面板套装 JSON」是公开入口，不能因 数() 未载入直接失败。 */
    if (选.some(面板要数) && !数()) {
      if (读错) { 说('读不到数值生成物（prototype/数值常量.json）：' + 读错 + ' —— 套装里的状态栏 / 场景 / 选项块不能导出'); return false }
      说('正在读数值生成物…');
      return new Promise(function (完成) {
        var 收 = false;
        var 计 = setTimeout(function () { if (收) return; 收 = true; 完成(false) }, 8000);
        载入(function () {
          if (收) return; 收 = true; clearTimeout(计);
          if (!数()) { 完成(false); return }
          var 成 = false;
          try { 成 = (套装(ids, 元, 方式) === true) } catch (e) { 成 = false }
          完成(成);
        });
      });
    }
    var 元输入 = 元 && typeof 元 === 'object' ? 元 : {};
    var 新元 = {
      名: String(元输入.名 == null ? '' : 元输入.名),
      作者: String(元输入.作者 == null ? '' : 元输入.作者),
      说明: String(元输入.说明 == null ? '' : 元输入.说明)
    };
    var 旧选 = 界面.导出选;
    var 旧元 = 界面.元;
    界面.导出选 = 选.map(function (p) { return p.id; });
    界面.元 = 新元;
    try {
      return 导出套装(方式 === '文件');
    } finally {
      界面.导出选 = 旧选;
      界面.元 = 旧元;
    }
  }
  function 导出套装(下载) {
    var 选 = 选中面板们();
    if (!选.length) { 说('先勾一个面板再导出'); return false }
    /* 第五步「导出套装」同一口径：含内建三块时等数值生成物，读完自动重来。 */
    if (选.some(面板要数) && !数()) {
      if (读错) { 说('读不到数值生成物（prototype/数值常量.json）：' + 读错 + ' —— 套装里的状态栏 / 场景 / 选项块不能生成'); return false }
      说('正在读数值生成物…');
      载入(function () { 导出套装(下载) });
      return false;
    }
    var 包;
    try { 包 = 打包套装(选, 界面.元) } catch (e) { 说('打包失败：' + ((e && e.message) || e)); return false }
    var 文 = JSON.stringify(包, null, 2);
    if (!下载) return 复制文本(文, '套装 JSON 已复制（' + 选.length + ' 个面板）');
    var 名 = (String(界面.元.名 || '').trim() || 'gal套装') + '.gal套装.json';
    var 成 = 下载JSON(名, 文);
    if (成) 说('导出了 ' + 名 + '（' + 选.length + ' 个面板 · ' + Math.round(文.length / 1024) + ' KB）');
    return 成;
  }
  function 导出单面板(id) {
    var 面板 = 找面板(id);
    if (!面板) return false;
    /* 四块卡都走同一条「导出模板」：前端页也导出模板 JSON。
       这颗只管模板（.gal套装.json），不是出卡 —— 出卡只在制卡页 / 整张卡预览两处。 */
    var 包;
    try { 包 = 打包套装([面板], { 名: 面板.名, 作者: 界面.元.作者, 说明: '单个面板' }) }
    catch (e) { 说('打包失败：' + ((e && e.message) || e)); return false }
    if (!包) return false;
    var 文 = JSON.stringify(包, null, 2);
    var 名 = String(面板.名 || '面板').replace(/[\\/:*?"<>|]/g, '') + '.gal面板.json';
    var 成功 = !!下载JSON(名, 文);
    if (成功) 说('导出了 ' + 名 + '（一个面板）');
    return 成功;
  }
  function 分析导入() {
    var 文 = String(界面.导入文 || '');
    if (!文.trim()) {
      var ta = null;
      try { ta = document.querySelector('[data-gal-imp-ta]') } catch (e) {}
      if (ta) 文 = String(ta.value || '');
    }
    界面.导入文 = 文;
    var 解 = 解包套装(文);
    if (!解.好) { 界面.报告 = null; 界面.包 = null; 说('导入包读不了：' + 解.错); 重画(); return }
    界面.包 = 解.包;
    界面.报告 = 分析套装(解.包);
    /* 统一接口：先跟当前卡对一遍，缺什么摆在报告下面 */
    界面.对齐 = 接口对齐(解.包);
    界面.导入选 = 0;
    说('分析完了：面板 ' + 界面.报告.面板数 + ' 个，' + (界面.报告.红 ? '有红项 —— 不许自动套用' : (界面.报告.黄 ? '有黄项，看清楚再点' : '全部通过')) +
      (界面.对齐.缺.length ? ('；需要补 ' + 界面.对齐.缺.length + ' 个接口') : '；接口齐了'));
    重画();
  }
  /* 套装级导入：一次性加载整包（四块面板 + 接口对齐）—— 只换 UI 模板 */
  function 加载导入() {
    if (!界面.包 || !界面.报告) { 说('先分析一次'); return }
    if (界面.报告.红) { 说('分析里有红项（语法或安全）—— 拒绝加载'); return }
    var 选 = {};
    /* 缺接口时由 加载套装 里的 问建接口() 问一句（测试可传 建缺） */
    if (界面.对齐 && 界面.对齐.缺.length) 选.建缺 = '问';
    var 记 = 加载套装(界面.包, 选);
    if (!记) return;
    界面.上次 = 记;
    界面.导入开 = false;
    界面.报告 = null;
    界面.包 = null;
    界面.对齐 = null;
    界面.导入从 = '';
    说('已加载套装「' + 记.名 + '」：换了 ' + 记.面板.length + ' 块面板（整个套装区已重画）' +
      (记.新增.length ? ('，新增 ' + 记.新增.length + ' 块') : '') +
      (记.变量.length || 记.正则.length ? ('；补了接口：变量 ' + 记.变量.length + ' / 正则 ' + 记.正则.length) : '') +
      ((记.跳过 || []).length ? ('；' + 记.跳过.join('；')) : ''));
    重画();
  }
  /* 旧玩法：把每块面板写成应用项 / 正则 / 格式词条（写进卡里） */
  function 落地导入() {
    if (!界面.包 || !界面.报告) { 说('先分析一次'); return }
    if (界面.报告.红) { 说('分析里有红项（语法或安全）—— 拒绝自动套用'); return }
    var 记 = 落地套装(界面.包);
    界面.上次 = 记;
    界面.导入开 = false;
    说('已自动写入：变量 ' + 记.变量.length + ' / 正则 ' + 记.正则.length + ' / 设定库词条 ' + 记.词条.length + '（面板 ' + 记.应用.length + ' 块）');
    重画();
  }
  /* 只补「需要补的接口」（缺的才建，已有的复用） */
  function 补接口导入() {
    if (!界面.包) { 说('先分析一次'); return }
    var 对 = 界面.对齐 || 接口对齐(界面.包);
    if (!对.缺.length) { 说('接口齐了，没有要补的'); return }
    var 记 = 补接口(界面.包, 对);
    界面.上次 = 记;
    界面.对齐 = 接口对齐(界面.包);
    说('补接口：变量 ' + 记.变量.length + ' / 正则 ' + 记.正则.length + (记.跳过.length ? ('（' + 记.跳过.join('；') + '）') : ''));
    重画();
  }
  function 从编辑框读() {
    if (!界面.编辑) return;
    function 值(sel) { try { var e = document.querySelector(sel); return e ? String(e.value == null ? '' : e.value) : null } catch (e) { return null } }
    var 名 = 值('[data-gal-ed-name]'); if (名 != null) 界面.编辑.名 = 名;
    var h = 值('[data-gal-ed-html]'); if (h != null) 界面.编辑.html = h;
    var c = 值('[data-gal-ed-css]'); if (c != null) 界面.编辑.css = c;
    var j = 值('[data-gal-ed-js]'); if (j != null) 界面.编辑.js = j;
  }
  function 保存编辑() {
    if (!界面.编辑) return;
    从编辑框读();
    var e = 界面.编辑;
    var 名 = String(e.名 || '').trim() || '我的面板';
    var 库 = 读库();
    if (e.id) {
      var 改过 = false;
      库.面板 = 库.面板.map(function (x) {
        if (x.id !== e.id) return x;
        改过 = true;
        return { id: x.id, 名: 名, 副: x.副 || '自定义面板', 页面: { html: e.html, css: e.css, js: e.js }, 依赖: x.依赖 || 空依赖(), 说明: x.说明 };
      });
      if (!改过) { 说('这块面板已经不在列表里了'); 界面.编辑 = null; 重画(); return }
    } else {
      var id = 新面板id();
      库.面板.push({ id: id, 名: 名, 副: '自定义面板', 页面: { html: e.html, css: e.css, js: e.js }, 依赖: 空依赖() });
      库.顺序 = (库.顺序 || []).concat([id]);
    }
    存库(库);
    界面.编辑 = null;
    说('面板存进套装了：' + 名);
    重画();
  }
  function 复制面板(id) {
    var 面板 = 找面板(id);
    if (!面板) return;
    var 库 = 读库();
    var 新id = 新面板id();
    库.面板.push({ id: 新id, 名: 面板.名 + ' 副本', 副: '自定义面板', 页面: 抄(面板.页面), 依赖: 抄(面板.依赖 || 空依赖()) });
    库.顺序 = (库.顺序 || []).concat([新id]);
    存库(库);
    说('复制了一份：' + 面板.名 + ' 副本');
    重画();
  }
  function 删面板(id) {
    var 面板 = 找面板(id);
    if (!面板) return;
    if (typeof confirm === 'function' && !confirm('删掉面板「' + 面板.名 + '」？' + String.fromCharCode(10) + String.fromCharCode(10) + '（只从套装列表里删；已经套进卡里的那块应用不受影响）')) return;
    var 库 = 读库();
    库.面板 = 库.面板.filter(function (x) { return x.id !== id });
    库.顺序 = (库.顺序 || []).filter(function (x) { return x !== id });
    存库(库);
    说('删掉了：' + 面板.名);
    重画();
  }
  // 第六步的单一交付入口通过公开的导出交付包调用，不再注册旧按钮捕获器。
  /* ------------------------------------------------------------
     点击：这一块自己的按钮（不碰 apps.js 那几个处理器）
     ------------------------------------------------------------ */
  function 处理点击(ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    var el = t.closest('[data-gal-apply]');
    if (el) { try { 套用(el.getAttribute('data-gal-apply')) } catch (e) { 报错给作者('套用出错', e) } return }
    el = t.closest('[data-gal-refresh]');
    if (el) { 画预览们(); 说('重新画了'); return }
    el = t.closest('[data-gal-again]');
    if (el) { 读错 = ''; 载入(function () { 说('数值生成物读回来了') }); 重画(); return }
    /* ---- 顶部总栏的「说明」：不点开时总栏保持单独一行 ---- */
    el = t.closest('[data-gal-suite-help]');
    if (el) { 界面.说明开 = !界面.说明开; 重画(); return }
    /* ---- 导出 / 导入 / 自定义 ---- */
    el = t.closest('[data-gal-exp-open]');
    if (el) { 界面.导出开 = !界面.导出开; 重画(); return }
    el = t.closest('[data-gal-exp-close]');
    if (el) { 界面.导出开 = false; 重画(); return }
    el = t.closest('[data-gal-exp-do]');
    if (el) { 导出套装(true); return }
    el = t.closest('[data-gal-exp-copy]');
    if (el) { 导出套装(false); return }
    el = t.closest('[data-gal-imp-close]');
    if (el) { 界面.导入开 = false; 界面.报告 = null; 界面.包 = null; 界面.对齐 = null; 重画(); return }
    el = t.closest('[data-gal-imp-open]');
    if (el) { 界面.导入开 = !界面.导入开; 重画(); return }
    el = t.closest('[data-gal-imp-file]');
    if (el) { var fi = document.getElementById('gal-imp-file'); if (fi) fi.click(); return }
    el = t.closest('[data-gal-imp-ana]');
    if (el) { 分析导入(); return }
    el = t.closest('[data-gal-imp-clear]');
    if (el) { 界面.导入文 = ''; 界面.报告 = null; 界面.包 = null; 界面.对齐 = null; 重画(); return }
    el = t.closest('[data-gal-imp-pick]');
    if (el) { 界面.导入选 = parseInt(el.getAttribute('data-gal-imp-pick'), 10) || 0; 重画(); return }
    el = t.closest('[data-gal-land]');
    if (el) { 加载导入(); return }
    el = t.closest('[data-gal-land-card]');
    if (el) { 落地导入(); return }
    el = t.closest('[data-gal-need-make]');
    if (el) { 补接口导入(); return }
    /* ---- 前端页模板轮播：◀ ▶ / 圆点 —— 点了真的换 active（写套装库覆盖） ---- */
    el = t.closest('[data-gal-front-prev]');
    if (el) { try { 切前端模板(-1, el) } catch (e) { 报错给作者('切换前端页模板出错', e) } return }
    el = t.closest('[data-gal-front-next]');
    if (el) { try { 切前端模板(1, el) } catch (e) { 报错给作者('切换前端页模板出错', e) } return }
    el = t.closest('[data-gal-front-dot]');
    if (el) {
      try {
        var 点i = parseInt(el.getAttribute('data-gal-front-dot'), 10);
        var 列0 = 前端模板们(), 当0 = 前端当前下标(列0);
        if (点i >= 0 && 点i < 列0.length && 点i !== 当0) 切前端模板(点i - 当0, el);
      } catch (e) { 报错给作者('切换前端页模板出错', e) }
      return
    }
    /* ---- 前端页：装载该前端页 / 删除整个模板（用户 2026-10-18） ---- */
    el = t.closest('[data-gal-front-load]');
    if (el) {
      /* 内置页不算「没装载」，也不该假装装载成功（O2）。 */
      if (el.getAttribute('data-gal-front-builtin') === '1') {
        说('内置前端页已经在用 —— 不需要装载；导出交付包会自动带上它');
        return;
      }
      try { 装载前端页(前端当前id()) } catch (e) { 报错给作者('装载前端页出错', e) }
      return;
    }
    el = t.closest('[data-gal-front-del]');
    if (el) {
      var 当删 = String(前端当前id() || '');
      if (界面.删待 && 界面.删待.id === 当删 && (Date.now() - 界面.删待.at) < 9000) {
        界面.删待 = null;
        try { 删整个前端模板(当删) } catch (e) { 报错给作者('删前端页模板出错', e) }
      } else {
        界面.删待 = { id: 当删, at: Date.now() };
        说('再点一次「🗑 删除整个模板」确认删除（9 秒内有效；会连它自带的三块面板一起删）');
        重画();
      }
      return
    }
    /* ---- 空白模板占位框：「⬆ 上传模板」直接弹文件选择（不再展开内联导入区） ---- */
    el = t.closest('[data-gal-front-upload]');
    if (el) { try { 打开前端模板文件(el) } catch (e) { 报错给作者('打开模板文件选择出错', e) } return }
    el = t.closest('[data-gal-iface-toggle]');
    if (el) { 界面.接口开 = !界面.接口开; 重画(); return }
    /* ---- 另外三块卡：「✓ 装载该模板」= 用这份模板 + 接上接口 ---- */
    el = t.closest('[data-gal-load]');
    if (el) { try { 装载面板(el.getAttribute('data-gal-load')) } catch (e) { 报错给作者('装载面板模板出错', e) } return }
    el = t.closest('[data-gal-front-new]');
    if (el) {
      try {
        var 新名 = '新建模板 ' + (前端模板们().length);
        var 空项 = 加前端模板(新名, { html: '', css: '', js: '' }, {}, 空依赖(), '新建', []);
        if (空项 && 存前端当前(空项.id)) { 说('新建了模板「' + 空项.名 + '」—— 在占位框里点「⬆ 上传模板」导入页面'); 重画() }
        else 说('模板没存进套装库（本机存储满了？）');
      } catch (e) { 报错给作者('新建模板出错', e) }
      return
    }
    /* 单面板「⬆ 导入模板」：预览 → 「套用这个模板」→ 立即生效 */
    el = t.closest('[data-gal-tpl-close]');
    if (el) { 关闭单模板(); return }
    el = t.closest('[data-gal-tpl-read]');
    if (el) { 读单模板(); return }
    el = t.closest('[data-gal-tpl-file]');
    if (el) { var 模板文件 = document.getElementById('gal-tpl-file'); if (模板文件) 模板文件.click(); return }
    el = t.closest('[data-gal-tpl-apply]');
    if (el) { 套用单模板(); return }
    /* 卸载：新按钮走「点两次」；老属性 data-gal-tpl-restore 只是兼容标记，
       不再直接恢复（直接恢复的入口留给程序调用的 恢复面板模板）。 */
    el = t.closest('[data-gal-unload]');
    if (el) {
      if (el.hasAttribute && el.hasAttribute('disabled')) return;
      try { 点卸载模板(el.getAttribute('data-gal-unload')) } catch (e) { 报错给作者('卸载模板出错', e) }
      return
    }
    el = t.closest('[data-gal-tpl-restore]');
    if (el) { try { 点卸载模板(el.getAttribute('data-gal-tpl-restore')) } catch (e) { 报错给作者('卸载模板出错', e) } return }
    el = t.closest('[data-gal-undo]');
    if (el) { 点撤回(el); return }
    el = t.closest('[data-gal-undo-hide]');
    if (el) { if (正在撤回 && 正在撤回.记 === 界面.上次) return; 界面.上次 = null; 重画(); return }
    el = t.closest('[data-gal-new]');
    if (el) {
      界面.编辑 = { id: '', 名: '我的面板',
        html: '<div class="ap" id="ap-root"><div class="ap-t">我的面板</div><div class="ap-mut">在这里写内容。</div></div>',
        css: '', js: '' };
      重画(); return;
    }
    el = t.closest('[data-gal-edit]');
    if (el) {
      var 编 = 找面板(el.getAttribute('data-gal-edit'));
      if (编) 界面.编辑 = { id: 编.id, 名: 编.名, html: 编.页面.html, css: 编.页面.css, js: 编.页面.js };
      重画(); return;
    }
    el = t.closest('[data-gal-ed-close]');
    if (el) { 界面.编辑 = null; 重画(); return }
    el = t.closest('[data-gal-ed-pv]');
    if (el) { 从编辑框读(); 画预览们(); 说('重新画了'); return }
    el = t.closest('[data-gal-ed-save]');
    if (el) { 保存编辑(); return }
    el = t.closest('[data-gal-dup]');
    if (el) { 复制面板(el.getAttribute('data-gal-dup')); return }
    el = t.closest('[data-gal-del]');
    if (el) { 删面板(el.getAttribute('data-gal-del')); return }
    el = t.closest('[data-gal-unapply]');
    if (el) { 点撤回(el, el.getAttribute('data-gal-unapply')); return }
    /* 布局编辑器（P23）：置顶 / 重置这一块 / 重置全部 */
    el = t.closest('[data-gal-top]');
    if (el) {
      var 顶id = el.getAttribute('data-gal-top');
      var 顶p = 找面板(顶id);
      if (顶p) { var 顶g = 取布局(顶p); 顶g.z = 最高层() + 1; 存格布局(顶id, 顶g); 说('「' + 顶p.名 + '」放到最上面了'); 重画() }
      return
    }
    el = t.closest('[data-gal-layreset]');
    if (el) { 清格布局(el.getAttribute('data-gal-layreset')); 说('这一块回到默认位置了'); 重画(); return }
    el = t.closest('[data-gal-layoutreset]');
    if (el) { 清全部布局(); 说('所有面板回到默认位置与大小了'); 重画(); return }
    el = t.closest('[data-gal-panel-out]');
    if (el) { 导出单面板(el.getAttribute('data-gal-panel-out')); return }
    el = t.closest('[data-gal-panel-in]');
    if (el) {
      /* 语义明确：这块卡的「导入模板」= 给这一块换模板（预览 → 套用 → 立即生效），
         不跟套装级的「导入套装」混在一起。 */
      打开单模板(el.getAttribute('data-gal-panel-in'));
      return;
    }
    /* 模板区不放导入图片入口（用户 2026-10-18） */
  }
  /* ============================================================
     **拖拽 / 缩放（布局编辑器）**
     ------------------------------------------------------------
     按下：标题条（挪）或右下角把手（缩放）——
     移动/松开挂 **window** 上：鼠标拖出舞台、拖出窗口边也要继续跟手。
     （selftest 的桩只有 window 上派发的 mousemove 收得到，和真浏览器一条路。）
     拖的过程中只改这一格的 style（不重画，否则元素没了、拖拽断掉）；
     松手才落库 + 重画。
     ============================================================ */
  var 拖态 = null;
  function 按(ev) {
    var t = ev && ev.target;
    if (!t || !t.closest) return;
    var 头 = t.closest('[data-gal-drag]'), 把 = t.closest('[data-gal-resize]');
    var 台 = t.closest('[data-gal-stresize]');
    if (台) {
      var 舞0 = t.closest('[data-gal-stage]');
      var 高0 = 舞0 ? Math.round(舞0.getBoundingClientRect().height) : 取舞台高();
      拖态 = { id: '__stage', 模式: 'stage', 框: null, 起: { h: 高0 }, 现: null, x0: 0, y0: Number(ev.clientY) || 0, 盒: 舞0, 号: null };
      if (ev.preventDefault) ev.preventDefault();
      return;
    }
    if (!头 && !把) return;
    var id = 头 ? 头.getAttribute('data-gal-drag') : 把.getAttribute('data-gal-resize');
    var p = (typeof 找面板 === 'function') ? 找面板(id) : null;
    /* 玩家侧两块是伪面板（不在套装库里）：给个壳，布局仍按 id（__dlg/__sprite）存。 */
    if (!p && String(id || '').indexOf('__') === 0) p = { id: id, 名: (id === '__dlg' ? '对话框（玩家侧）' : '立绘（玩家侧）'), 类型: (id === '__dlg' ? 'frontdlg' : 'frontsprite') };
    if (!p) return;
    /* **舞台要从点到的这一格往上找** —— 页面里可能不止一块舞台
       （旧的一页还留在容器里），按 document 全局搜会量错框、换算全歪。 */
    var 舞 = null;
    try { 舞 = (t.closest ? t.closest('[data-gal-stage]') : null) } catch (e) {}
    if (!舞) { try { 舞 = document.querySelector('[data-gal-stage]') } catch (e) {} }
    if (!舞 || typeof 舞.getBoundingClientRect !== 'function') return;
    var 框 = 舞.getBoundingClientRect();
    if (!框 || !框.width || !框.height) return;
    var g = 取布局(p);
    if (头) { g.z = 最高层() + 1; 存格布局(id, g) }
    拖态 = {
      id: id, 模式: 头 ? 'move' : 'size', 框: 框, 起: g, 现: null,
      x0: Number(ev.clientX) || 0, y0: Number(ev.clientY) || 0, 盒: null, 号: null
    };
    try {
      拖态.盒 = (头 || 把).closest('[data-gal-box]');
      if (!拖态.盒) 拖态.盒 = document.querySelector('[data-gal-box="' + id + '"]');
      if (拖态.盒) {
        拖态.盒.className = (String(拖态.盒.className || '').replace(/\s*gal-lay-drag/g, '')) + ' gal-lay-drag';
        拖态.号 = 拖态.盒.querySelector('.gal-lay-num');
      }
    } catch (e) {}
    if (ev.preventDefault) ev.preventDefault();
  }
  function 动(ev) {
    if (!拖态) return;
    /* **松手后还在拉**：有的宿主把 mouseup 吞掉（或拖出窗口），这里每帧验一次按键，
       没按就当场收尾。下面还补了 capture/pointerup/blur 三个收尾。 */
    if (ev && ev.buttons === 0) { 松(ev); return; }
    if (拖态.模式 === 'stage') {
      var 新高 = Math.round(Math.max(380, Math.min(1600, 拖态.起.h + ((Number(ev.clientY) || 0) - 拖态.y0))));
      拖态.现 = { 高: 新高 };
      try { if (拖态.盒 && 拖态.盒.style) { 拖态.盒.style.height = 新高 + 'px'; 拖态.盒.setAttribute('data-gal-stage-h', 新高) } } catch (e) {}
      return;
    }
    var dx = ((Number(ev.clientX) || 0) - 拖态.x0) / 拖态.框.width * 100;
    var dy = ((Number(ev.clientY) || 0) - 拖态.y0) / 拖态.框.height * 100;
    var g = { x: 拖态.起.x, y: 拖态.起.y, w: 拖态.起.w, h: 拖态.起.h, z: 拖态.起.z };
    if (拖态.模式 === 'move') { g.x += dx; g.y += dy } else { g.w += dx; g.h += dy }
    g = 夹布局(g);
    拖态.现 = g;
    try {
      var 盒 = 拖态.盒;
      if (盒 && 盒.style) {
        盒.style.left = g.x + '%'; 盒.style.top = g.y + '%';
        盒.style.width = g.w + '%'; 盒.style.height = g.h + '%';
        盒.setAttribute('data-gal-live', 布局文(g));
      }
      if (拖态.号) 拖态.号.textContent = 布局文(g);
    } catch (e) {}
  }
  function 松(ev) {
    if (!拖态) return;
    var d = 拖态; 拖态 = null;
    if (d.模式 === 'stage') {
      if (d.现) { 存舞台高(d.现.高); 说('舞台高度记下了：' + d.现.高 + 'px（重画后保持）') }
      重画();
      return;
    }
    if (d.现) {
      存格布局(d.id, d.现);
      说('位置记下了：' + 布局文(d.现) + '（百分比，换窗口不变形）');
    }
    重画();
  }
  /* UI 缩放拉条：拖动时只更新数字（不重画，免得拉条自己跳掉）；值进套装库 */
  try {
    document.addEventListener('input', function (ev) {
      var t = ev && ev.target;
      if (!t || !t.getAttribute) return;
      if (!t.getAttribute('data-gal-uiscale')) return;
      var v = 存缩放(Number(t.value) / 100);
      try {
        var b = document.querySelector('[data-gal-uiscalev]');
        if (b) b.textContent = Math.round(v * 100) + '%';
      } catch (e) {}
    });
  } catch (e) {}

  try { document.addEventListener('mousedown', 按) } catch (e) {}
  try { window.addEventListener('mousemove', 动) } catch (e) {}
  try { window.addEventListener('mouseup', 松) } catch (e) {}
  try { document.addEventListener('mouseup', 松, true) } catch (e) {}
  try { window.addEventListener('pointerup', 松) } catch (e) {}
  try { window.addEventListener('pointercancel', 松) } catch (e) {}
  try { window.addEventListener('blur', 松) } catch (e) {}

  /* 上传模板直连：文件选完 → 读出 JSON → 直接导入 / 装载（一次确认） */
  try {
    document.addEventListener('change', function (ev) {
      var t = ev && ev.target;
      if (!t || !t.getAttribute) return;
      if (!t.getAttribute('data-gal-front-file')) return;
      try { 读前端模板文件(t) } catch (e) { 报错给作者('读取前端页模板出错', e) }
    });
  } catch (e) {}
  try { document.addEventListener('click', 处理点击) } catch (e) {}
/* 捕获阶段：抢在 apps.js / app.js 的冒泡处理器之前把交付导出接走 */

  /* 勾选面板（导出用）—— 不重画，免得丢焦点 */
  try {
    document.addEventListener('change', function (ev) {
      var t = ev && ev.target;
      if (!t || !t.getAttribute) return;
      var 文件id = String(t.getAttribute('id') || '');
      if ((文件id === 'gal-imp-file' || 文件id === 'gal-tpl-file') && t.files && t.files[0]) {
        try {
          var 是单块 = (文件id === 'gal-tpl-file');
          var fr = new FileReader();
          fr.onload = function () {
            if (是单块) { 读单模板(String(fr.result || '')); return }
            界面.导入文 = String(fr.result || ''); 分析导入();
          };
          fr.onerror = function () { 说('那个文件读不了') };
          fr.readAsText(t.files[0], 'utf-8');
        } catch (e) { 说('这个环境读不了文件：' + ((e && e.message) || e)) }
        return;
      }
      var gid = t.getAttribute('data-gal-pick');
      if (gid && t.type === 'checkbox') {
        var 全 = 面板们().map(function (x) { return x.id });
        var 选 = 界面.导出选 || 全;
        if (t.checked) { if (选.indexOf(gid) < 0) 选 = 选.concat([gid]) }
        else 选 = 选.filter(function (x) { return x !== gid });
        界面.导出选 = 选;
      }
    });
  } catch (e) {}
  /* 打字：套装元信息 / 导入框 / 三个编辑框 */
  try {
    document.addEventListener('input', function (ev) {
      var t = ev && ev.target;
      if (!t || !t.getAttribute) return;
      var m = t.getAttribute('data-gal-meta');
      if (m) { 界面.元[m] = String(t.value == null ? '' : t.value); return }
      if (t.getAttribute('data-gal-imp-ta') !== null) { 界面.导入文 = String(t.value == null ? '' : t.value); return }
      if (t.getAttribute('data-gal-tpl-ta') !== null) { if (界面.单模板) 界面.单模板.文 = String(t.value == null ? '' : t.value); return }
      if (!界面.编辑) return;
      if (t.getAttribute('data-gal-ed-name') !== null) 界面.编辑.名 = String(t.value == null ? '' : t.value);
      else if (t.getAttribute('data-gal-ed-html') !== null) 界面.编辑.html = String(t.value == null ? '' : t.value);
      else if (t.getAttribute('data-gal-ed-css') !== null) 界面.编辑.css = String(t.value == null ? '' : t.value);
      else if (t.getAttribute('data-gal-ed-js') !== null) 界面.编辑.js = String(t.value == null ? '' : t.value);
    });
  } catch (e) {}

  /* ============================================================
     三件模板 —— 和 apps.js 里那 13 个同一个形状：
       id / 名 / 一句 / 接口 / 字段 / 生成 / 格式
     ============================================================ */
  var 模板们 = [
    {
      id: 'gal-hud',
      名: '状态栏（HUD）',
      一句: 'galgame 的状态栏：好感度条 / 心墙条 + 阶段名 + story_day，只读变量，正文零数字。',
      接口: ['variables.getState', 'events.on'],
      字段: [
        { 键: '角色', 标签: '显示谁', 类型: 'text', 默认: '',
          说明: '留空 = 自动认卡里第一个 好感度_<人物>' }
      ],
      格式: function (p) {
        var 角 = String((p && p.角色) || '').trim();
        return { 格式标题: '应用页 · galgame 状态栏' + (角 ? ('（' + 角 + '）') : ''), 触发: 'always',
          格式正文: '状态栏读取程序状态。好感、心墙、阶段和天数按实际剧情及既定更新规则处理；正文只写人物表现和剧情。' };
      },
      生成: HUD页
    },
    {
      id: 'gal-scene',
      名: '场景切换（背景+BGM）',
      一句: '一排场景，点了换背景、放 BGM、替玩家发那句话。',
      接口: ['audio.play', 'input.send'],
      字段: [
        { 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '场景' },
        { 键: '场景', 标签: '场景', 类型: 'lines', 默认: [
          '雨夜书棚 | linear-gradient(160deg,#2e4a6b,#0d1220) |  | 我推门走进雨里',
          '午后教室 | linear-gradient(160deg,#7a5a34,#1d1610) |  | 我在靠窗的位置坐下'
        ],
          说明: '一行一个：名 ｜ 背景 ｜ BGM ｜ 点了发什么。背景填图片（媒体库里「背景」素材的 #代号，或 media 路径），或先填 linear-gradient(...) 看形状。' }
      ],
      格式: function () {
        return { 格式标题: '应用页 · galgame 场景切换', 触发: 'keyword',
          格式正文: '按角色真实抵达的地点推进。场景与本轮行动格式沿用设定库中的通用规则。' };
      },
      生成: 场景页
    },
    {
      id: 'gal-choice',
      名: '选项块',
      一句: '本轮 AI 生成 3 或 4 项 · 可自由输入。',
      接口: [],
      字段: [{ 键: '标题', 标签: '面板标题', 类型: 'text', 默认: '选择' }],
      格式: function () {
        return { 格式标题: '应用页 · galgame 选项块', 触发: 'keyword',
          格式正文: '正常 Gal 回复给三或四项本轮 AI 候选，单独输出一行闭合的 @@O 协议；自由输入始终作为备选。候选不代表事实，只有玩家真实提交并实际发生的行动才按正式事件信号报告。' };
      },
      生成: 选项页
    },
    {
      id: 'gal-custom',
      名: '自定义面板',
      一句: '自己写的面板：html / css / js 三段，套进卡里就是一块可交互的面板。',
      接口: ['（随你）'],
      字段: [
        { 键: '标题', 标签: '面板名', 类型: 'text', 默认: '我的面板' },
        /* **默认给一个「能点得动」的骨架**（2026-10-24 用户：
           「这个自定义面板没任何可以互动的东西，你怎么叫自定义？」）
           原来默认只有一个标题 —— 预览区一片黑，看着像坏了。
           现在默认是一个真能跑的最小面板：按钮点了会数数。
           作者建完就有一个可运行的样子，改它比从零写容易。 */
        { 键: '页面html', 标签: 'HTML', 类型: 'area',
          默认: '<div class="ap" id="ap-root">' +
            '<div class="ap-t">我的面板</div>' +
            '<p class="ap-mut">下面这颗按钮是<b>示意</b>：点一下会数数，证明这块面板能跑。把它换成你要的东西。</p>' +
            '<button class="ap-btn" id="ap-go">点我一下</button>' +
            '<p class="ap-mut" id="ap-out">还没点。</p>' +
            '</div>',
          说明: '写进 body 的那一段。外壳会给 #ap-root、api、$ / $ / 安 / 写。默认这份是能点的骨架，改它就等于改界面。' },
        { 键: '页面css', 标签: 'CSS', 类型: 'area', 进阶: true, 默认: '',
          说明: '可选。这块面板自己的样式（进卡时会跟着页面走）。' },
        { 键: '页面js', 标签: 'JS（模块脚本）', 类型: 'area', 进阶: true,
          默认: 'const 出 = $("#ap-out");' + String.fromCharCode(10) +
            'let n = 0;' + String.fromCharCode(10) +
            '$("#ap-go").addEventListener("click", function () {' + String.fromCharCode(10) +
            '  n++;' + String.fromCharCode(10) +
            '  出.textContent = "点了 " + n + " 下 —— 这块骨架是活的，把这里换成你自己的逻辑。";' + String.fromCharCode(10) +
            '});',
          说明: '可选。$ / $ / api 都能用；写进这里就是这块面板自己的脚本。' }
      ],
      生成: function (p) {
        return 组装(String((p && p.标题) || '我的面板'), {
          html: String((p && p.页面html) || ''),
          css: String((p && p.页面css) || ''),
          js: String((p && p.页面js) || '')
        });
      }
    }
  ];

  /* 注册进应用页那张表（apps.js 的 APP_模板）。加载顺序：apps.js 在本文件之前。 */
  try {
    if (typeof APP_模板 !== 'undefined' && Array.isArray(APP_模板)) {
      模板们.concat((function () { var g = 扩展(); return (g && typeof g.模板们 === 'function') ? g.模板们() : [] })()).forEach(function (t) {
        var 有 = false;
        for (var i = 0; i < APP_模板.length; i++) if (APP_模板[i] && APP_模板[i].id === t.id) 有 = true;
        if (!有) APP_模板.push(t);
      });
    }
  } catch (e) {}

  return {
    装生成物: 装生成物,
    /* 内部件的门禁出口（2026-10-21）：HUD 的「补地板」要真跑一遍才验得出来，
       而 `生成` 会去调 `app外壳`（依赖 apps.js）—— 门禁里没有那层。
       导出 `HUD组` 就能单拿到 {html, css, js}，不用整页组装。 */
    地板表: 地板表,
    门槛表: 门槛表,
    HUD组: HUD组,
    载入: 载入,
    数: 数,
    轴域: 轴域,
    墙域: 墙域,
    墙底: 墙底,
    阶段表: 阶段表,
    阶段名: 阶段名,
    轴宽: 轴宽,
    墙宽: 墙宽,
    示例轴: 示例轴,
    示例墙: 示例墙,
    探测角色: 探测角色,
    假变量: 假变量,
    模板: 模板们,
    画分区: 画分区,
    画预览们: 画预览们,
    收集预览框: 收集预览框,
    套用: 套用,
    页面CSS: GAL页面CSS,

    /* 套装：包 / 分析 / 落地（测试直接用这几个纯函数） */
    套装格式: 套装格式,
    /* 统一接口（用户 2026-10-18）：声明 / 对齐 / 只补缺的 */
    接口版本: 接口版本,
    接口声明: 接口声明,
    规范化接口: 规范化接口,
    接口对齐: 接口对齐,
    当前接口现状: 当前接口现状,
    补接口: 补接口,
    /* 加载整套 / 只补接口 / 旧落地 */
    加载套装: 加载套装,
    加载导入: 加载导入,
    落地导入: 落地导入,
    补接口导入: 补接口导入,
    /* 面板模板覆盖（每块卡「⬆ 导入模板」→ 套用 → 立即生效） */
    关界面: 关界面,
    全部覆盖: 全部覆盖,
    面板覆盖: 面板覆盖,
    存面板覆盖: 存面板覆盖,
    清面板覆盖: 清面板覆盖,
    覆页面: 覆页面,
    /* 前端页模板轮播（2026-10-18）：内置 + 套装库里的用户模板 */
    前端模板们: 前端模板们,
    前端模板页: 前端模板页,
    前端当前id: 前端当前id,
    前端当前下标: 前端当前下标,
    前端已装载: 前端已装载,
    /* 交付包：制卡页「导出卡」与整张卡预览页同一条逻辑（两个口，一份实现） */
    有前端页: 有前端页,
    交付包地址: 交付包地址,
    导出交付包: 导出交付包,
    存前端当前: 存前端当前,
    加前端模板: 加前端模板,
    删前端模板: 删前端模板,
    切前端模板: 切前端模板,
    /* 空白模板 / 上传直连（用户 2026-10-18 第四轮） */
    前端模板空白: 前端模板空白,
    当前前端项: 当前前端项,
    当前前端空白: 当前前端空白,
    是三块内建: 是三块内建,
    打开前端模板文件: 打开前端模板文件,
    读前端模板文件: 读前端模板文件,
    应用前端模板文: 应用前端模板文,
    /* 前端页模板的布局快照：装载 / 切换时一起换，切回恢复 */
    前端布局表: 前端布局表,
    取前端布局快照: 取前端布局快照,
    存前端布局快照: 存前端布局快照,
    套用前端布局快照: 套用前端布局快照,
    记当前前端布局快照: 记当前前端布局快照,
    删前端布局快照: 删前端布局快照,
    /* 加载前端页 / 删除整个模板（用户 2026-10-18）：自带三块面板一起换 */
    套用自带面板: 套用自带面板,
    删整个前端模板: 删整个前端模板,
    装载前端页: 装载前端页,
    装载面板: 装载面板,
    前端装载包: 前端装载包,
    /* 接口清单条：清单与「✓ 装载」同一份来源 */
    面板接口清单: 面板接口清单,
    面板接口要点: 面板接口要点,
    接装载接口: 接装载接口,
    画接口清单条: 画接口清单条,
    画前端轮播: 画前端轮播,
    画前端页卡: 画前端页卡,
    画前端空位: 画前端空位,
    前端文件框: 前端文件框,
    空页: 空页,
    页规范: 页规范,
    打开单模板: 打开单模板,
    读单模板: 读单模板,
    套用单模板: 套用单模板,
    恢复面板模板: 恢复面板模板,
    卸载面板模板: 卸载面板模板,
    点卸载模板: 点卸载模板,
    卸载按钮字: 卸载按钮字,
    画单模板区: 画单模板区,
    画接口对齐: 画接口对齐,
    交付套装数据: 套装数据,
    交付套装: 套装,
    画套装总栏: 画套装总栏,
    前端页组: 前端页组,
    前端页文档: 前端页文档,
    网格顺序: 网格顺序,
    网格面板们: 网格面板们,
    面板们: 面板们,
    导出单面板: 导出单面板,
    找面板: 找面板,
    内建面板们: 内建面板们,
    读库: 读库,
    存库: 存库,
    打包套装: 打包套装,
    解包套装: 解包套装,
    面板到包项: 面板到包项,
    分析套装: 分析套装,
    扫安全: 扫安全,
    看语法: 看语法,
    落地套装: 落地套装,
    撤销落地: 撤销落地,
    /* 块标记（P23 的前置）：一格面板一块，各删各的 */
    已套用: 已套用,
    取消套用面板: 取消套用面板,
    /* 场景行 / 背景图（2026-10-18 用户反馈①③④）：模板默认 + 套装库里的覆盖 */
    模板默认场景: 模板默认场景,
    场景行们: 场景行们,
    面板页面: 面板页面,
    场景行背景: 场景行背景,
    场景线: 场景线,
    场景首景: 场景首景,
    场景覆盖: 场景覆盖,
    存场景覆盖: 存场景覆盖,
    是代号: 是代号,
    纯色值: 纯色值,
    背景值: 背景值,
    登记背景素材: 登记背景素材,
    导入场景图: 导入场景图,
    选背景图: 选背景图,
    同步场景到卡: 同步场景到卡,
    /* 布局编辑器（P23）：坐标是舞台百分比，存套装库 */
    画最终效果: 画最终效果,
    取舞台高: 取舞台高, 存舞台高: 存舞台高,
    布局默认: 布局默认,
    布局类: 布局类,
    夹布局: 夹布局,
    取布局: 取布局,
    存格布局: 存格布局,
    清格布局: 清格布局,
    清全部布局: 清全部布局,
     前端布局包: 前端布局包,
     布局参数: 布局参数,
     缩放范围: 缩放范围,
    取缩放: 取缩放,
    存缩放: 存缩放,
    块键: 块键,
    块开始: 块开始,
    块结束: 块结束,
    读块: 读块,
    写块: 写块,
    删块: 删块,
    有gal块: 有gal块,
    组装: 组装,
    预览文档: 预览文档,
  };
})();

/* 战斗标签后续接入点（2026-10-20）：战斗页面的标签库与效果合计统一走 标签规范.js */
try { window.战斗标签接入 = function (标签表) { return (typeof 标签规范 !== 'undefined') ? 标签规范.按作用域(标签表 || 标签规范.标签库默认(), '战斗') : []; } } catch (e) {}

/* 战斗提示接入点（2026-10-20）：战斗页实装后，AI 提示统一从 提示词片段.js 取，别另写 */
try { window.战斗提示接入 = function () { return (typeof 提示词片段 !== 'undefined') ? (提示词片段.战斗触发() + String.fromCharCode(10) + 提示词片段.必触发战斗()) : ''; }; } catch (e) {}

try { window.战斗系统接入 = function (角色, 装备, 功法) {
  var 出 = { 提示: (typeof 提示词片段 !== 'undefined') ? (提示词片段.战斗触发() + String.fromCharCode(10) + 提示词片段.必触发战斗()) : '', 四基础: null, 校验: [] };
  if (typeof 战斗模型 !== 'undefined') { 出.四基础 = 战斗模型.四基础(角色, 装备, 功法, (角色 && 角色.天赋) || []); 出.校验 = 战斗模型.校验(角色 || {}, { 装备: 装备, 功法: 功法 }); }
  if (typeof 成长模型 !== 'undefined') 出.成长 = 成长模型.导出({ 上限: 60, 每级点: 3, 总经验: 1000000, 曲线: '指数' });
  if (typeof 天赋总表 !== 'undefined') 出.天赋 = 天赋总表.校验((角色 && 角色.天赋) || []);
  return 出;
}; } catch (e) {}
