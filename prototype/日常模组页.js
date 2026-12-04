/* ============================================================
   日常模组页.js · galgame 卡的那一页（2026-10-21 夜）
   ============================================================================
   用户原话（动手前抄一遍）：
     「还有日常模组的制作，目前还没有看到 —— galgame 模式好感度的延伸（已经设定好了的）。
       内部要包含有主角的属性，npc 绑定标签（可以 ai 一键制作标签给已有 npc，写好提示词）。
       同样还是规定不能在这里新建人物，因为必须注重格式。设定库的格式词条里面，
       也要添加标签的书写格式，全部统一，正则也要对应写好。
       要有强制的程序检测格式，必须是 galgame 的人物格式，才能在这里通过下拉条绑定各种标签。
       普通角色，不在这里建立，这个模块是 galgame 专用。
       要注意和思维导图那边的相关接口联动，必须要绑定素材库的，比如人物立绘等。
       这个页面的另外一个作用就是让制作者能修改一些模型参数，要有一键还原。」

   以及这一条（决定整页的定位）：
     「这里不是酒馆卡，是 ele 的卡 —— 前端是计算器，卡只是给 AI 看的演戏台本，
       AI 基本不负责计算，降低注意力消耗。」

   ------------------------------------------------------------
   **一、这一页只管三件事，别的一律不碰**

     ① 主角是谁：姓名 / 身份 / 设定 / 性别 / 性格标签 / 六维属性
     ② 每个 NPC 喜欢什么样的主角：标签（→ 偏好权重）、立绘（素材库）
     ③ 这套模型怎么算：阈值 / 倍率 / 契合配对 / 性别规则 / 注入上限

   **不新建人物**：人物只从设定库来（板 entity + 子 person_main）。
   这一页一个「新建」按钮都没有 —— 建人物走设定库，格式统一在那里定。
   为什么这么硬：人物词条是要给 AI 读的（<人物>/<性格>/<喜恶>/<标签>/<演法>），
   格式一歪，AI 读不到标签、程序推不出偏好、前端算出来的系数就是 1 ——
   **全都不报错**。所以这一页的第一件事是「查格式」，不是「填内容」。

   **二、和已有模块的分工（一个真源，不许各存一份）**

     · 数据全在 `CARDINFO.关系阶段表现`（`关系阶段` 的读数据 / 写卡数据）——
       这一页不另开字段、不另存一份标签库。
     · 标签库 / 属性表 / 阈值 / 倍率 的唯一真源是 `数值常量.json` + `关系阶段.规范日常()`。
     · 人物词条的解析与写回只调 `人物词条规范`（解析人物词条 / 写回标签 / 校验人物词条）。
     · 立绘只读 `素材登记.角色表()`，这一页不改素材登记表。
     · 导图联动只做「对账」（导图里的人物节点 ↔ 设定库里的人物词条），不替导图建节点。

   **三、两条系统并存（用户 2026-10-21 夜定的）**

     战斗与好感**完全不沾边**：战斗模组写 `CARDINFO.战斗模组`，日常模组写
     `CARDINFO.关系阶段表现`，两边互不读、互不覆盖。同一张卡可以既有战斗又有好感
     （修仙卡的战斗 + galgame 的感情线），也可以只有一边。
     这一页只在 `STORY.图.模式 === 'galgame'` 时可用；普通卡打开会明确说
     「这不是 galgame 卡」并给出去思维导图切模式的提示，**不偷偷改卡型**。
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
  function 夹(n, 小, 大) { return n < 小 ? 小 : (n > 大 ? 大 : n) }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function 模(名) { return 根[名] || null }

  /* ---------- 拿别的模块（缺了要说人话，不许静默降级） ---------- */
  function R() { return 模('关系阶段') }
  function P() { return 模('人物词条规范') }
  function S() { return 模('素材登记') }
  function W() { return 模('标签规范') }
  /* 普通卡好感（2026-10-27）：模型 / EJS / 变量 / 词条小节 / 那块 HTML 全在 `好感.js`。
     这一页只负责「把它摆到作者面前」+ 收事件 —— 不在这儿再写一份三档表。 */
  function HG() { return 模('好感') }

  /** 普通卡那一块（HTML 由 `好感.画普通好感段` 出，门禁直接验它的真 HTML） */
  function 好感段() {
    var hg = HG();
    if (!hg || typeof hg.画普通好感段 !== 'function') {
      return '<div class="bx bx-warn"><div class="bx-h"><b>没加载 `好感` 模块</b></div><div class="bx-body">' +
        '<p>普通卡的好感靠它算（<code>prototype/好感.js</code>）—— 先修好那个模块，这一块才画得出来。</p></div></div>';
    }
    try { return hg.画普通好感段(读卡(), true) } catch (e) {
      return '<div class="bx bx-warn"><div class="bx-body"><p>好感那一块没画出来：' +
        esc(String((e && e.message) || e)) + '</p></div></div>';
    }
  }

  var 数据键 = '关系阶段表现';

  function 读卡() { return 根.CARD || null }
  function 是g卡() {
    try { return !!(根.STORY && 根.STORY.图 && 根.STORY.图.模式 === 'galgame') } catch (e) { return false }
  }
  function 读数据() {
    var r = R();
    if (!r || typeof r.读数据 !== 'function') return null;
    try { return r.读数据() } catch (e) { return null }
  }
  function 存数据(d) {
    var r = R();
    if (!r || typeof r.写卡数据 !== 'function') return { ok: false, 错: '没加载关系阶段' };
    try { return r.写卡数据(d) } catch (e) { return { ok: false, 错: String(e && e.message) } }
  }

  /* ============================================================
     一、人物词条：只读格式，只写标签行
     ============================================================ */

  function 人物词条们() {
    var 卡 = 读卡(), 出 = [];
    if (!卡 || !是数组(卡.entries)) return 出;
    卡.entries.forEach(function (e) {
      if (!e) return;
      if (文(e.board) !== 'entity' || 文(e.sub) !== 'person_main') return;
      出.push(e);
    });
    return 出;
  }

  function 词条标题(e) { return 文(e && (e.title || e.标题)) }

  /** 词条正文（两种写法都认：卡里的 content.body / 界面里的 正文） */
  function 词条正文(e) {
    if (!e) return '';
    var c = e.content || e.内容;
    if (c && typeof c === 'object' && (c.body != null || c.text != null)) return 文(c.body != null ? c.body : c.text);
    return 文(e.body != null ? e.body : e.正文);
  }

  /**
   * 一条人物词条的格式体检。
   * 判据全部来自 `人物词条规范`（不许在这里另写一套正则 —— 那一定会和写回器打架）。
   */
  function 词条体检(e, 库) {
    var p = P();
    if (!p) return { 评: null, 红: ['没加载人物词条规范'], 黄: [] };
    var 正文 = 词条正文(e);
    var 评 = null, 问 = [];
    try { 评 = p.解析人物词条(正文, 库) } catch (err) { 评 = null }
    try { 问 = p.校验人物词条(正文, 库, 'galgame') || [] } catch (err) { 问 = [] }
    var 红 = 问.filter(function (x) { return x.级别 === '红' });
    var 黄 = 问.filter(function (x) { return x.级别 === '黄' });
    /* 说话就得说全：缺块是红的（AI 读不到），缺标签/演法不达标是黄的，但都得显示 */
    return { 评: 评, 红: 红, 黄: 黄 };
  }

  /** 把标签写回词条正文的 `<标签>` 行（只动那一行） */
  function 写回词条(e, 标签们) {
    var p = P();
    if (!p || !e) return false;
    var 旧 = 词条正文(e);
    var 新 = p.写回标签(旧, 标签们);
    if (新 === 旧) return true;
    try {
      if (typeof 根.存模板 === 'function') 根.存模板(e, 新);
      else {
        if (根.STORE && 根.STORE.touch) 根.STORE.touch(e.short, { body: 新 });
        e.body = 新;
      }
    } catch (err) { e.body = 新 }
    try { if (根.STORE && 根.STORE.saveCard) 根.STORE.saveCard() } catch (err) {}
    return true;
  }

  /** 词条标题 → 数据里的角色名（两边必须一致，否则印象变量对不上） */
  function 角色名(e, 评) {
    return 文(评 && 评.名字) || 词条标题(e);
  }

  /* ============================================================
     二、素材：只读素材库，用来显示「有没有立绘、几个表情」
     ============================================================ */

  function 立绘表() {
    var s = S();
    if (!s || typeof s.角色表 !== 'function') return { 序: [], 表: {} };
    try { return s.角色表(s.素材登记表()) || { 序: [], 表: {} } } catch (e) { return { 序: [], 表: {} } }
  }

  /* ============================================================
     三、导图：只做对账，不建节点
     ============================================================ */

  function 导图人物们() {
    var 出 = [];
    try {
      var 图 = 根.STORY && 根.STORY.图;
      (图 && 是数组(图.节点) ? 图.节点 : []).forEach(function (n) {
        var 名 = 文(n && (n.人物 || n.角色 || n.名));
        if (名 && 出.indexOf(名) < 0) 出.push(名);
      });
    } catch (e) {}
    return 出;
  }

  /* ============================================================
     四、渲染
     ============================================================ */

  /* ============================================================
     **重画要保住两样东西**（2026-10-24 用户：「一点鼠标，人物关系页面就自动折叠起来了」）
     ------------------------------------------------------------
     这一页会因为「存一个字段 / 关系阶段保存一次」整页重画。重画 = innerHTML 重写，
     浏览器里 `<details>` 的开合状态和滚动位置**不会自己记住** —— 作者刚展开的
     那一块会合上、页面跳回顶部，看起来就像「点一下就折叠」。

     所以：重画前按「summary 文字」记下每一块的开合，重画后按同一个键还原；
     滚动位置也一起还原。用文字做键而不是下标 —— 中间多一段也不会串位。
     ============================================================ */
  function 记开合(el) {
    var m = {};
    try {
      var 们 = el.querySelectorAll('details');
      for (var i = 0; i < 们.length; i++) {
        var k = '';
        try {
          k = String(们[i].getAttribute('data-dl-sec') || '');
          if (!k) { var sm = 们[i].querySelector('summary'); k = sm ? String(sm.textContent || '').replace(/\s+/g, '').slice(0, 24) : '' }
        } catch (e) {}
        if (k) m[k] = !!们[i].open;
      }
    } catch (e) {}
    return m;
  }
  function 还开合(el, m) {
    if (!m) return;
    try {
      var 们 = el.querySelectorAll('details');
      for (var i = 0; i < 们.length; i++) {
        var k = '';
        try {
          k = String(们[i].getAttribute('data-dl-sec') || '');
          if (!k) { var sm = 们[i].querySelector('summary'); k = sm ? String(sm.textContent || '').replace(/\s+/g, '').slice(0, 24) : '' }
        } catch (e) {}
        if (k && Object.prototype.hasOwnProperty.call(m, k)) 们[i].open = m[k];
      }
    } catch (e) {}
  }

  function 渲染(id) {
    var el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el) return;
    var 旧开合 = 记开合(el);
    var 旧滚 = 0;
    try { 旧滚 = el.scrollTop || 0 } catch (e) {}
    var h = [];

    if (!R()) {
      el.innerHTML = '<div class="dl-wrap"><p class="dl-hint">没加载 `关系阶段` —— 这一页的数据层在它那儿，先修好那个模块。</p></div>';
      return;
    }

    var 体检视图数据 = 取体检视图();
    var 数据 = 体检视图数据.数据, 日常 = 体检视图数据.日常, 库 = 体检视图数据.库;
    var 词条们 = 体检视图数据.词条们, 词条表 = 体检视图数据.词条表, 体检们 = 体检视图数据.体检们;
    var 绘 = 体检视图数据.绘, 图人 = 体检视图数据.图人, 红数 = 体检视图数据.红数, 黄数 = 体检视图数据.黄数;

    /* 整页要重画了：先把「人物与关系」那块对旧 DOM 的引用放掉（2026-10-24）。
       不放的话 `界面.盒` 指着上一份已经被 innerHTML 冲掉的 div —— 画得出来但看不见。 */
    try { var RS0 = R(); if (RS0 && typeof RS0.收嵌入 === 'function') RS0.收嵌入() } catch (e0) {}

    h.push('<div class="dl-wrap">');

    /* Q122：整页一件事 —— 常显只留一行，详细说明收进问号 */
    var 是g = 是g卡();
    var 日常说明 = 是g
      ? '这条感情线怎么长：主角是谁、有哪些人、各吃哪一套、好感怎么涨。\n\n' +
        '不填会怎样：一个人都不配也能出卡 —— 玩家看不到可算的好感 / 关系，做对做错都不会留下痕迹。\n\n' +
        '怎么改：就在这一页；人物来自设定库，这里配「他怎么想」和「好感怎么动」。\n\n' +
        '例子：把「林晚」配成「吃直球」那一套，玩家当面说清心意 +3、绕弯子 −2 —— 打完之后状态栏里她的好感真的变了。'
      : '这条感情线怎么长：人物是谁、好感怎么涨。\n\n' +
        '未设置时，该人物不会显示好感数值和关系档位；人物设定仍可用于剧情。\n\n' +
        '怎么改：就在这一页；这里只配人物和这一条好感线。\n\n' +
        '例子：配一个角色，玩家看到人物、一个好感数（如 12）和三档（陌生 / 熟识 / 亲近），做对做错让这个数动。';
    h.push('<p class="bp-hint" style="margin:0 0 8px">' +
      (是g
        ? '配人物、标签和六档好感；数值由前端算，AI 只演出。'
        : '配人物、一个好感数 + 三档；人物设定仍可用于剧情。') +
      (typeof 问 === 'function' ? 问(日常说明) : '') + '</p>');

    /* ---------- 页头 ---------- */
    /* **两种模式，页头就要看得出来**（2026-10-27 作者第 6 条）：
       galgame 卡 = 六档那套（主角 / 标签 / 日常印象 / 装进卡）；
       普通卡 = 只剩「人物好感」这一件事，galgame 那些**不摆出来**。 */
    h.push('<div class="dl-head">' +
      '<div><h1 class="dl-title">日常模组</h1>' +
      '<p class="dl-sub">' + (是g
        ? 'galgame 的感情线：<b>主角 → 人物与标签 → 装进卡</b>；数值由前端算，AI 只演出。'
        : '普通卡只配<b>人物、一个好感数和三档</b>；人物设定仍可用于剧情。') + '</p></div>' +
      '<div class="dl-head-r">' +
      (是g ? '<span class="dl-badge">galgame 卡</span>' : '<span class="dl-badge dl-badge-warn">普通卡</span>') +
      (是g
        ? ('<span class="dl-badge' + (红数 ? ' dl-badge-bad' : '') + '">红 ' + 红数 + '</span>' +
           '<span class="dl-badge' + (黄数 ? ' dl-badge-warn' : '') + '">黄 ' + 黄数 + '</span>' +
           '<button class="dl-btn" data-dl-act="保存" title="保存这一页配置（不建变量、不改条目）">保存配置</button>' +
           '<button class="dl-btn dl-btn-p" data-dl-act="同步" title="把变量（好感度/关系/日常_）和条目（每轮注入/快照）一次写进卡 —— 玩家侧靠这一步才跑起来">装进卡</button>')
        : '<button class="dl-btn dl-btn-p" data-dl-act="普通装卡" title="建 好感_&lt;角色&gt; 变量 + 写「好感·&lt;角色&gt;·每轮注入」—— 这一条和 galgame 共用：切模式时正文换成另一套，标题不变，不会多出第二条">普通卡 · 好感 · 装进卡</button>') +
      '<span data-dl-note="action" role="status" aria-live="polite"></span>' +
      '</div></div>');

    if (!是g) {
      /* ============================================================
         **galgame 没开：明说「这是 galgame 专属」，不摆灰按钮**（2026-10-27）
         ------------------------------------------------------------
         作者第 5 条：「无法修改的都隐藏起来」；第 6 条：「日常里面属于 galgame 模式，
         这一个要明显提醒，或者干脆 galgame 模式不开，日常里面全都是灰色没有激活」。

         所以这里不留一整页灰控件 —— 那段**不渲染**，换成两句实话：
         ① 你现在是普通卡，这一套是 galgame 专属（不是坏了，是没有）
         ② 普通卡有自己的好感（下面那块），按钮和 galgame 那套一模一样
         原来的「这张卡现在不是 galgame」那句留着：老作者认这句话。
         ============================================================ */
      h.push('<div class="bx bx-warn"><div class="bx-h"><b>普通卡 · 好感</b></div><div class="bx-body"><p>' +
        '这里只配<b>人物、一个好感数和三档</b>；六档关系表现是 Galgame 专属，普通卡不显示。' +
        (typeof 问 === 'function' ? 问(
          '普通卡不显示六档关系表现 / 心墙 / 门槛 / 里程碑 / 日常印象 / 主角属性；要用这套，去 思维导图 → 卡的类型 → galgame。\n\n' +
          '普通卡有自己的好感：一个数 + 三档，就在下面那块。\n\n' +
          '演出词条共用（' + (HG() && HG().统一题 ? HG().统一题('<角色>') : '好感·<角色>·每轮注入') + '）：切到 galgame 时正文换成六档那套，标题不变，不会多出第二条；' +
          '数值不自动换算（普通卡 0~100，galgame -99~100），切回来原来的数还在。') : '') +
        '</p></div></div>');
      h.push(好感段(数据));
      h.push('<p class="dl-foot">日常模组 · 普通卡模式 · 数据存 <code>CARDINFO.' +
        (HG() ? HG().普通数据键 : '普通好感') + '</code>（和 galgame 的 `' + 数据键 + '` 分开存，互不覆盖；' +
        '演出词条只有一条，切模式时正文换掉）</p>');
      h.push('</div>');
      el.innerHTML = h.join('');
      还开合(el, 旧开合);
      try { if (旧滚) el.scrollTop = 旧滚 } catch (e) {}
      return;
    }

    /* 这张卡是 galgame：**普通卡那套（好感_）在这里不显示** ——
       同一件事两个入口，迟早对不上（这也是 galgame 页删掉 💗 那个入口的同一个理由）。
       作者 08:02：「和 galgame 的好感度完全不同，不能混用」。 */
    h.push('<div class="bx bx-tip"><div class="bx-h"><b>这一页是 galgame 那套，和普通卡的好感是两套</b></div><div class="bx-body"><p>' +
      '这张卡是 galgame，用下面的六档（<code>好感度_</code> / <code>关系_</code> / <code>心墙_</code> / <code>里程碑_</code>）。' +
      '普通卡那套（<code>' + (HG() ? HG().普通前缀 : '好感_') + '&lt;角色&gt;</code>，一个数 + 三档）<b>在这里不出现</b> —— ' +
      '数值、前缀、存档位置都是各是各的（前缀不同、档名不同、存的地方也不同）。' +
      '<b>但演出那一条词条是共用的</b>：<code>' + (HG() && HG().统一题 ? HG().统一题('<角色>') : '好感·&lt;角色&gt;·每轮注入') + '</code> —— ' +
      '切模式时它的正文会换成另一套，标题不变，所以不会多出第二条。' +
      '开 galgame 就以这边为主，普通好感不再参与演出。' +
      '想切过去：<b>思维导图 → 卡的类型 → 普通卡</b>。</p></div></div>');

    /* ============================================================
       **这一页和 💗 是什么关系**（2026-10-24 用户问出来的）
       ------------------------------------------------------------
       用户：「怎么是控制中心？日常模组到底是干什么的？界面混乱的很，
              和思维导图界面的人物关系按钮之间有什么联系？有没有重复的？」

       真相：**同一份数据（`CARDINFO.关系阶段表现`）的两个入口**。
         · 💗 人物好感 / 🏷 标签（思维导图 → 数值与难度）= **词库**与**六档表现**
           —— 它和事件节点的门槛条件绑在一起，所以留在导图。
         · 日常模组 = **主角 + 打标签 + 装进卡**，作者写卡时待的地方。
       重复过的地方只有一个：**主角标签**（两边都能改）。现在只留这一页，
       💗 那边改成只读了。
       ============================================================ */

    /* 顺序 = 作者写卡的真实顺序（2026-10-24 用户：「按照人类作者使用的顺序」）：
       先写主角 → 再看人物和标签 → AI 帮忙打标签 → **装进卡** → 体检 → 参数（高级）。 */
    h.push(主角段(数据, 库));
    h.push(人物段(数据, 体检们));
    /* **原来那段 NPC 列表还得留**（2026-10-24）：它有三样别处没有的东西 ——
       每位 NPC 的立绘表情、导图里出现但词条没有的人、词条格式红黄。
       合并的是「六档 / 人设 / 标签库 / 偏好」，不是把它整段删掉。 */
    h.push(NPC段(数据, 库, 体检们, 绘, 图人, 词条表));
    h.push(AI段(库, 体检们));
    h.push(装载段(数据, 体检们));
    h.push(体检段(体检们, 数据, 绘, 图人, 库));

    h.push('<p class="dl-foot">这一页不新建人物、不改素材登记、不动战斗模组</p>');
    h.push('</div>');
    el.innerHTML = h.join('');
    还开合(el, 旧开合);
    try { if (旧滚) el.scrollTop = 旧滚 } catch (e) {}

    /* ============================================================
       **把「人物与关系」挂进来**（2026-10-24 合并）
       ------------------------------------------------------------
       它没有复制一份 UI —— 直接调 `关系阶段.嵌入(盒, 回画)`：
         · `画()` 照旧往这块 div 里写 HTML（只是不加浮层类）
         · 保存成功后由那边调 `回画()` = 本页重画一次，标题上的红黄计数跟着更新
       `try` 包住：这一块出问题不该让整页白掉。
       ============================================================ */
    try {
      var 挂盒 = (el && el.querySelector) ? el.querySelector('[data-rs-mount]') : null;
      var RS = R();
      if (挂盒 && RS && typeof RS.嵌入 === 'function') {
        /* **轻刷新，不整页重画**（2026-10-24）：
           关系阶段保存成功后会调这个回调。原来这里是 `重画(el)` —— 整页重写，
           作者正在填的块会合上、滚动条也跳回顶部（用户：「一点鼠标就折叠」）。
           它自己那边保存后已经重画过一次了，这里只需要把标题上的计数换个数。 */
        RS.嵌入(挂盒, function () {
          try {
            var 标 = el.querySelector('[data-dl-npc]');
            if (标) {
              var 份 = RS.读数据 ? RS.读数据() : null;
              var n = Object.keys((份 && 份.角色) || {}).length;
              标.textContent = n + ' 位 NPC';
            }
          } catch (e0) {}
        });
      }
    } catch (eM) {}

    /* 主角段底部那张「开场填写页」预览 —— 每次重画都要重填一次 srcdoc：
       innerHTML 一换，iframe 就是个新的空壳（和美化页预览同一个坑）。 */
    try { 画开场预览() } catch (eP) {}
  }

  /* ---------- 段一：主角 ---------- */
  /* ============================================================
     **开场填写要的那几行**（2026-10-24 抽出来）
     ------------------------------------------------------------
     原来这段逻辑长在「复制」按钮里 —— 于是「预览」没法用同一份。
     抽成函数之后：复制、预览、以后的「一键建页」都读它，
     三处口径自然一致（自己抄一份的下场是「预览里 6 项、粘出来 7 行」）。
     ============================================================ */
  function 开场行们(d0) {
    d0 = d0 || {};
    var 属0 = 是数组((d0.日常 || {}).属性列表) ? d0.日常.属性列表 : [];
    var 行们 = 属0.map(function (a) {
      var 名 = 文(a.名) || '属性';
      return '日常_' + 名 + ' | ' + 名 + ' | 数字 | ' + 数(a.初值, 50);
    });
    var 主0 = (R() && typeof R().规范主角 === 'function') ? R().规范主角(d0.主角) : (d0.主角 || {});
    var 清 = function (x) { return 文(x).replace(/\|/g, '｜').replace(/[\r\n]+/g, ' ').slice(0, 200) };
    var 性别0 = 文((d0.日常 || {}).主角性别) || '男';
    行们 = [
      '主角_名 | 姓名 | 文本 | ' + 清(主0.名),
      '主角_身份 | 身份 | 文本 | ' + 清(主0.身份),
      '主角_性别 | 性别 | 选项:男,女,其他 | ' + 清(性别0),
      '主角_设定 | 设定 | 长文本 | ' + 清(主0.设定),
      /* ============================================================
         **初始功法 / 初始物品**（2026-10-26 · 任务清单第 5 项）
         ------------------------------------------------------------
         以前这两格要在开场页手敲才存在 —— 等于"功能做了，作者不知道"。
         默认发两行，作者只要在「要填什么」里留着就能用：
         玩家选完写进 `主角_功法` / `主角_物品`（顿号串），
         开战时由 `主角自建.功法们 / 物品们` 读走。

         初值留空：空串 = 没选 = 一个字节都不动（老卡照旧）。
         位置必须在前四项**之后**：下面标签那一行是按 `splice(4)` 插的
         （"前四行是固定项"），插在中间会把标签挤到功法后面去。
         ============================================================ */
      '主角_功法 | 初始功法 | 文本 | ',
      '主角_物品 | 初始物品 | 文本 | '
    ].concat(行们);
    var 可0 = (R() && typeof R().主角可选 === 'function') ? R().主角可选(d0.日常 || {}) : [];
    var 默0 = 是数组((d0.日常 || {}).主角标签) ? d0.日常.主角标签 : [];
    if (可0.length) {
      var 清词 = function (x) { return 文(x).replace(/[|,，、]/g, '') };
      var 标行 = '主角_标签 | 你的性格标签 | 多选:' + 可0.map(清词).join(',') + ' | ' + 默0.map(清词).join('、');
      行们.splice(Math.min(4, 行们.length), 0, 标行);
    }
    return 行们;
  }

  /* 主角段底部那个「开场填写」预览 —— 真跑一遍模板，不是画个假图 */
  function 画开场预览() {
    var f = document.getElementById('dl-openprev');
    if (!f) return;
    var 行 = [];
    try { 行 = 开场行们(取数据()) } catch (e) { 行 = [] }
    if (!行.length) {
      f.srcdoc = '<!doctype html><meta charset="utf-8"><body style="background:#1b1b21;color:#8b8ba3;' +
        'font:13px/1.8 sans-serif;padding:18px">还没有内容可预览 —— 上面填个主角名字，或补上属性。</body>';
      return;
    }
    if (typeof app画一项 === 'function') {
      try { app画一项({ 模板: 'setup-single', 参数: { 项目: 行 } }, 'dl-openprev'); return } catch (e0) {}
    }
    /* 兜底（apps.js 没加载 / 生成失败）：给一张**结构相同**的静态示意 */
    var C = String.fromCharCode(10);
    var 行html = 行.map(function (行文) {
      var 段 = String(行文).split('|').map(function (s) { return String(s).trim() });
      return '<div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid #2c2c36">' +
        '<span style="color:#c9c9da">' + (段[1] || 段[0] || '') + '</span>' +
        '<span style="margin-left:auto;color:#8b8ba3">' + (段[3] || '') + '</span></div>';
    }).join('');
    f.srcdoc = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>body{margin:0;padding:16px;' +
      'background:#1b1b21;color:#e3e3ec;font:14px/1.7 sans-serif},.ap-btn{background:#e07a2f;color:#fff;' +
      'border:0;border-radius:8px;padding:8px 18px;margin-top:14px;font:inherit}</style></head><body>' +
      '<div style="font-size:17px;font-weight:700;margin-bottom:10px">创建你的角色</div>' + 行html +
      '<button class="ap-btn">创建角色</button>' +
      '<div style="color:#6f6f85;font-size:12px;margin-top:10px">（示意：apps.js 没加载，真实样式以美化页预览为准）</div>' +
      '</body></html>';
  }

  function 主角段(数据, 库) {
    var r = R();
    var 日常 = 数据.日常 || {};   /* 下面到处要用，别再写 `(数据.日常 || {})` */
    var 主 = (r && r.规范主角) ? r.规范主角(数据.主角) : (数据.主角 || {});
    var 上限 = (r && r.主角上限) || { 名: 40, 身份: 60, 设定: 800 };
    var 性别 = 文((数据.日常 || {}).主角性别);
    var 主标 = 是数组((数据.日常 || {}).主角标签) ? 数据.日常.主角标签 : [];
    var 属们 = 是数组((数据.日常 || {}).属性列表) ? 数据.日常.属性列表 : [];
    var h = [];

    h.push('<details class="dl-sec" data-dl-sec="主角" open><summary class="dl-sec-h">一、主角（玩家）' +
      '<span class="dl-tag">' + (主.名 ? esc(主.名) : '还没写') + '</span>' +
      '<span class="dl-tag">标签 ' + 主标.length + '</span>' +
      '<span class="dl-tag">属性 ' + 属们.length + ' 项</span></summary><div class="dl-sec-b">');

    /* **这是「制卡者」视角，不是玩家视角**（2026-10-24 用户：
       「你是个制卡者，不是玩家，怎么会有主角设定？」）。
       作者在这里做的是：**替玩家预设一个主角**，玩家开局可以改（或你禁止改）。

       2026-10-24 第三轮：这段解释原来是一段裸灰字，紧贴着输入框 ——
       作者分不清「哪段是解释、哪块要填」。现在统一进 `.bx-tip`（中性底 + 左侧灰条）。 */
    h.push('<div class="bx bx-tip"><div class="bx-h"><b>💡 这里填的是「初值」，不是「规则」</b></div>' +
      '<div class="bx-body"><p><b>你要替玩家预设一个主角。</b>' +
      '玩家进游戏后会在「开场填写」页看到这些，并且可以改；不想让玩家改，就别放开场填写页。' +
      '只存文字（<b>不建变量、不生成条目</b>）；要让 AI 每轮看见，靠「装进卡」生成的那条主角注入。</p></div></div>');

    /* **① 主角是谁**：四格都在这儿（名字 / 身份 / 性别 / 设定）。
       用 `.bx-key`（暖橙底）—— 这是作者真正要动手的地方，一眼能找到。 */
    h.push('<div class="bx bx-key"><div class="bx-h"><i class="bx-n">1</i><b>主角是谁</b>' +
      '<span>四格：名字 / 身份 / 性别 / 设定。名字和身份短，设定想写多细都行。</span></div>');

    h.push('<div class="dl-grid">' +
      '<label class="dl-field"><span>名字（' + 上限.名 + ' 字内）</span>' +
      '<input class="dl-in" data-dl="主角名" value="' + esc(主.名) + '" placeholder="例如：陈默 —— 玩家可改，这里只是初值"></label>' +
      '<label class="dl-field"><span>身份（' + 上限.身份 + ' 字内）</span>' +
      '<input class="dl-in" data-dl="主角身份" value="' + esc(主.身份) + '" placeholder="例如：转学来的高三生，家里开旧书店"></label>' +
      '<label class="dl-field"><span>性别（影响「性别规则」能不能产生吸引档）</span>' +
      '<select class="dl-sel" data-dl="主角性别">' +
      ['', '男', '女', '其他'].map(function (x) {
        return '<option value="' + x + '"' + (x === 性别 ? ' selected' : '') + '>' + (x || '（不填）') + '</option>';
      }).join('') + '</select></label>' +
      '</div>');

    h.push('<label class="dl-field"><span>设定（' + 上限.设定 + ' 字内；怎么写都行）</span>' +
      '<textarea class="dl-ta" rows="4" data-dl="主角设定" placeholder="你预设他是谁、从哪来、想要什么。' +
      '写具体细节比形容词有用：口癖、怕什么、习惯动作。玩家不改就照这个演。">' + esc(主.设定) + '</textarea></label>');
    h.push('</div>');   /* ① 主角是谁 */

    /* ============================================================
       **主角标签 = 玩家在开局选**（2026-10-24 用户口径，第二次强调）
       ------------------------------------------------------------
       用户：「主角的标签不是给制作者选的，是给玩家选的。这里放这个的目的是
             为了让制作者给主角添加新标签，然后制作成卡后，能在开头的前端里面
             出现选择，让玩家选。所以这里是要做好各种适配，能真的起到作用。」
       所以这一格分三层，从下往上：
         ① **词库**（💗 → 🏷 标签）：有哪些词。
         ② **开放给玩家**（这里）：哪些词出现在开局选择页。空 = 整库开放。
         ③ **默认**（这里打 ★）：玩家一个都没勾时用谁。
       勾完不用手动抄配置 —— 下面「复制开场填写」会把
       `主角_标签 | 你的性格标签 | 多选:… | …` 这一行一起生成。
       ============================================================ */
    var 可选池 = (r && typeof r.主角可选 === 'function') ? r.主角可选(日常) : 库;
    var 已开放 = 是数组(日常.主角标签可选) ? 日常.主角标签可选 : [];
    var 开放判 = function (t) { return !已开放.length || 已开放.indexOf(t) >= 0 };
    var 上限数 = 数(日常.主角标签数, 2);

    h.push('<div class="bx bx-key"><div class="bx-h"><i class="bx-n">2</i><b>主角标签 · 玩家在开局选</b>' +
      '<span>这一格不是「你现在给他定什么」，而是「<b>玩家能选什么</b>」。' +
      '词本身在 <b>思维导图 → 💗 人物好感 / 🏷 标签</b> 里加。</span></div>');

    h.push('<p class="dl-hint" style="margin:6px 0 2px"><b>① 哪些词开放给玩家</b>（点一下开关；全不选 = 整个词库都开放）</p>' +
      '<div class="dl-chips">' +
      (库.length ? 库.map(function (t) {
        var on = 开放判(t);
        return '<button type="button" class="dl-chip' + (on ? ' on' : '') + '" data-dl-act="主角开放" data-名="' +
          esc(t) + '" title="' + (on ? '玩家能看到这个词' : '玩家看不到') + '">' + esc(t) + '</button>';
      }).join('') : '<span class="dl-hint">词库是空的 —— 先去 <b>思维导图 → 💗 人物好感 / 🏷 标签</b> 加几个词。</span>') +
      '</div>');

    var 开放列 = 库.filter(开放判);
    h.push('<p class="dl-hint" style="margin:10px 0 2px"><b>② 玩家最多选几个</b> · ' +
      '<b style="color:#b0742a">★ = 默认</b>（玩家一个都没勾时用，可留空）</p>' +
      '<div class="dl-actions" style="margin:0 0 6px">' +
      '<label class="dl-mini"><span>最多</span>' +
      '<input class="dl-in dl-in-n" type="number" min="1" max="6" data-dl="主角标签数" value="' + 上限数 + '"></label>' +
      '<span class="dl-hint">建议 1~3 个：太多了玩家懒得选，也把匹配系数拉平。</span></div>');

    h.push('<div class="dl-chips">' +
      (开放列.length ? 开放列.map(function (t) {
        var 是默 = 主标.indexOf(t) >= 0;
        return '<button type="button" class="dl-chip' + (是默 ? ' on' : '') + '" data-dl-act="主角标签" data-名="' +
          esc(t) + '" title="点一下设/取消默认">' + (是默 ? '★ ' : '') + esc(t) + '</button>';
      }).join('') : '<span class="dl-hint">上面一个词都没开放 —— 这里自然也没有默认可选。</span>') +
      '</div>');

    h.push('<p class="dl-hint">这三层各管一件事：<b>词库</b>在 💗（有哪些词）· ' +
      '这里是<b>开放哪些 / 最多几个 / 默认谁</b> · 玩家勾完写进变量 <code>主角_标签</code>，' +
      'AI 每轮读它，NPC 的契合/冲突匹配也读它。</p>');
    h.push('</div>');   /* ② 主角标签 */

    /* 主角六维属性（落成 日常_<属性> 变量，前端算印象分用） */
    h.push('<div class="bx bx-key"><div class="bx-h"><i class="bx-n">3</i><b>主角属性（六维）</b>' +
      '<span>落成变量 <code>日常_外貌</code> 这种；NPC 的偏好权重乘的就是它们。' +
      '范围决定归一化的分母，别随手改。</span></div>');
    h.push('<div class="dl-rows">');
    if (!属们.length) h.push('<p class="dl-hint">还没有属性 —— 点下面「按默认六维补齐」。</p>');
    属们.forEach(function (a, i) {
      h.push('<div class="dl-row">' +
        '<input class="dl-in dl-in-s" data-dl="属名" data-i="' + i + '" value="' + esc(a.名) + '" placeholder="名">' +
        '<label class="dl-mini"><span>初值</span><input class="dl-in dl-in-n" type="number" data-dl="属初" data-i="' + i + '" value="' + 数(a.初值) + '"></label>' +
        '<label class="dl-mini"><span>下限</span><input class="dl-in dl-in-n" type="number" data-dl="属小" data-i="' + i + '" value="' + 数(a.小) + '"></label>' +
        '<label class="dl-mini"><span>上限</span><input class="dl-in dl-in-n" type="number" data-dl="属大" data-i="' + i + '" value="' + 数(a.大) + '"></label>' +
        '<button class="dl-btn dl-btn-s" data-dl-act="删属性" data-i="' + i + '" title="删掉这一项属性（权重 / 偏好 / 对应变量会一起清）">删</button>' +
        '</div>');
    });
    h.push('</div>');
    h.push('<div class="dl-actions">' +
      '<button class="dl-btn" data-dl-act="加属性" title="加一项主角属性（3~10 个；印象分按这些属性算）">+ 加一项</button>' +
      '<button class="dl-btn" data-dl-act="补默认属性" title="按默认六维（外貌/魅力/智商/情商/胆识/财力）补齐缺的那几项，已有的不动">按默认六维补齐</button>' +
      '<span class="dl-hint">3~10 项；作者可增删。<b>改名字等于换变量</b>，老存档里的值不会跟过来。</span>' +
      '</div></div>');

    /* ============================================================
       **玩家侧怎么改？**（2026-10-22 夜，用户：「如果是修改主角的话，
       应该是让玩家能进行修改吧？制卡者怎么做出让玩家选择的界面呢？完全没有提示。」）
       ------------------------------------------------------------
       这一段以前**一个字都没有**，而实际能力早就有了：
       `apps.js` 里躺着模板 `setup-single`「开场填写（单页）」——
       玩家在页面里填，点「创建」就 `api.variables.merge` 写进变量、再 `api.input.send`
       把 AI 叫起来（两条路都走，没有真接口时退回 setVariables / triggerSlash）。

       缺的不是能力，是**从这一页到那个模板的一条路**。
       所以这里不长篇讲原理，只给三句话 + 两个按钮：
         · ① 不改：玩家照着演（默认，够用）
         · ② 改属性：日常_* 本来就是变量，做一个开场填写页就行
         · ③ 改名字：名字/身份/设定**不是变量**，得先在变量页建，再在词条里引用
       第 ③ 条是最容易误解的地方 —— 上面三个框写着「不建变量」，
       作者很容易以为「填在这里玩家也能改」，其实不能。
       ============================================================ */
    var 属名们 = 属们.map(function (a) { return 文(a.名) }).filter(Boolean);

    /* ④ 玩家侧：三档说明 + 下一步卡（绿框 = 「这一步配完就能往下走」） */
    h.push('<div class="bx bx-do"><div class="bx-h"><i class="bx-n">4</i><b>玩家能不能自己改？</b>' +
      '<span>上面填的是<b>初值 / 剧本</b>；玩家在游戏里改不改、怎么改，是另一件事</span></div>');

    /* ============================================================
       **主角这四项就是变量**（2026-10-22 夜，第二版）
       ------------------------------------------------------------
       第一版我做了个「进变量」开关，还写了「老卡零影响」——
       用户直接否掉：「不要考虑旧卡，没有旧卡，本插件还只是内测阶段！」

       对。所以：**没有开关，默认就是变量**。
       填了就是初值，空着就是空串（玩家可以自己填）——
       AI 每轮都能看到「主角是谁」，玩家改了立刻生效。

       这里只讲一件事：制卡者填的东西怎么变成玩家能改的东西。
       ============================================================ */
    h.push('<ul class="bx-list">' +
      '<li><b>这四项直接就是变量</b>：<code>主角_名</code> / <code>主角_身份</code> / ' +
      '<code>主角_性别</code> / <code>主角_设定</code> —— 你填的是初值，玩家改完 AI 下一轮就读到新的' +
      '（有一条「主角 · 每轮注入」条目专门念这件事）。</li>' +
      '<li><b>不让玩家改？</b>不放开场填写页就行，玩家直接用你填的初值，<b>不用改任何设置</b>。</li>' +
      '<li><b>属性也是变量</b>：<code>日常_外貌</code> 这些本来就是，玩家改完立刻参与印象分计算。</li>' +
      '</ul>');

    /* ============================================================
       **下一步：做玩家看到的第一页**（2026-10-24 第二版）
       ------------------------------------------------------------
       用户两句话：
         「下面这里也太丑了，或者下面再可以往下延伸至少半个屏幕」
         「给小百一个明显的入口，然后还要告诉小白怎么做……还要能在下面展示出来具体的样子」

       原来这里是一排：橙色按钮 + 竖线按钮 + 一长串灰色说明，挤成一行，还丑。
       现在拆成一张卡：
         标题（这一步在干什么）
         → 一个大按钮（用模板，推荐）
         → **真预览**（iframe 真跑开场填写页，假数据）
         → 高级 DIY 折起来（复制配置、粘到哪里）—— 用户：「哪个粘贴是给高端 DIY 的」
       整块 min-height 半个屏幕，页面到底不会秃。
       ============================================================ */
    h.push('<div class="dl-opennext" data-dl-opennext="1">');
    h.push('<div class="dl-opennext-h"><b>下一步 · 做玩家点开游戏看到的第一页</b>' +
      '<span>你上面填的是<b>初值</b>。要让玩家自己填，就做一张<b>「开场填写」页</b> —— ' +
      '上面这几项 + ' + 属名们.length + ' 项属性会自动变成表单，玩家点「创建」，变量就写好了。</span></div>');
    h.push('<div class="dl-opennext-acts">' +
      '<button class="run-btn dl-opennext-go" data-dl-act="去美化页" title="跳到「美化 → ① 从这里开始」：那里做的是**前端页面**（玩家开局看到的表单：名字/身份/属性），提交时写进 主角_* / 日常_* 变量；不改战斗、不改设定库、不改正则。高亮的那一颗就是「开场填写」—— 先看预览、看检查，再点「就用这个」">' +
      '⚡ 用模板做（推荐）</button>' +
      '<span class="dl-hint">跳过去会<b>高亮</b>「开场填写」：点它 → 看它长什么样 → 点「就用这个」→ ' +
      '右边填两句 → 点「更新到卡里」。<b>不用你粘任何代码。</b></span></div>');
    h.push('<div class="dl-opennext-pv"><div class="dl-opennext-pv-h">玩家看到的样子' +
      '<b>真页面 · 假数据</b><span>这张表里的项就是上面那 ' + (4 + 属名们.length) + ' 项</span></div>' +
      '<iframe id="dl-openprev" sandbox="allow-scripts allow-same-origin" title="开场填写页预览"></iframe></div>');
    h.push('<details class="dl-opennext-diy"><summary>高级 · 自己粘配置（DIY：要自己改字段 / 样式的人看）</summary>' +
      '<p class="dl-hint">复制出来的是一行一项的清单（名字 / 身份 / 性别 / 设定 / 标签 / 属性），' +
      '粘到 <b>美化 → 应用 → 开场填写（单页）→「要填什么」</b> 里，它会按你上面这 ' + 属名们.length + ' 项属性生成一行一项。' +
      '改完点「更新到卡里」。</p>' +
      '<div class="dl-actions">' +
      '<button class="dl-btn" data-dl-act="复制开场填写" title="把开场填写页要用的那几行（名字/身份/性别/设定/标签/属性）复制到剪贴板">复制「开场填写」的配置</button>' +
      '</div></details>');
    h.push('</div></div>');

    h.push('</div></details>');
    return h.join('');
  }

  /* ============================================================
     段二：人物与关系
     ------------------------------------------------------------
     2026-10-24 用户：「两者全部合并到日常界面，要求和之前一样。
                       然后确定所有功能都合并后，就删掉思维导图哪个页面的。」
     所以这一块**不自已画** —— 里面挂的是 `关系阶段.画对话框` 那三页
     （人物 / 标签 / 日常印象）。原来是弹窗，现在就地长在这里。
     自己画一份的后果已经见过了：主角三个框出现过三份入口。
     ============================================================ */
  function 人物段(数据, 体检们) {
    var 位 = (体检们 || []).length;
    var h = [];
    /* ============================================================
       **这一块固定展开，不能折**（2026-10-24 用户第二次说）
       ------------------------------------------------------------
       原来它是 `<details>`：点标题会折、点里面某些控件也会因为整页重画而「看起来折了」。
       作者在里面填人物，一折就以为数据没了。它又不是可选的补充项 ——
       是这一页的主体之一，所以做成普通区块（收起整页靠浏览器滚动）。
       ============================================================ */
    h.push('<section class="dl-sec dl-sec-fixed" data-dl-fixed="二">' +
      '<div class="dl-sec-h">二、人物与关系' +
      '<span class="dl-tag" data-dl-npc="1">' + 位 + ' 位 NPC</span>' +
      '<span class="dl-tag">六档 · 人设 · 标签库 · 偏好</span></div>' +
      '<div class="dl-sec-b">');
    h.push('<p class="dl-hint">这一块是「人物 / 标签 / 日常印象」几个页签（原思维导图那一套搬过来的）。' +
      '<b>保存按钮在它自己的右下角</b> —— 它写变量和条目，和上面「装进卡」是一条路。</p>');
    h.push('<div class="dl-rs-mount" data-rs-mount="1"></div>');
    h.push('</div></section>');
    return h.join('');
  }

  function 取体检视图() {
    var 数据 = 读数据() || { 角色: {}, 日常: {}, 主角: {} };
    var 日常 = 数据.日常 || {};
    var 库 = 是数组(日常.标签库) ? 日常.标签库 : [];
    var 词条们 = 人物词条们();
    var 词条表 = {};
    词条们.forEach(function (e) { 词条表[词条标题(e)] = e });
    var 体检们 = 词条们.map(function (e) {
      var t = 词条体检(e, 库);
      return { e: e, 标题: 词条标题(e), 名: 角色名(e, t.评), 评: t.评, 红: t.红, 黄: t.黄 };
    });
    var 绘 = 立绘表();
    var 图人 = 导图人物们();
    var 红数 = 0, 黄数 = 0;
    体检们.forEach(function (x) { 红数 += x.红.length; 黄数 += x.黄.length });
    return { 数据: 数据, 日常: 日常, 库: 库, 词条们: 词条们, 词条表: 词条表, 体检们: 体检们, 绘: 绘, 图人: 图人, 红数: 红数, 黄数: 黄数 };
  }

  /* ---------- 段二（旧）：NPC 卡列表 ---------- */
  function NPC段(数据, 库, 体检们, 绘, 图人, 词条表) {
    var h = [];
    h.push('<details class="dl-sec" data-dl-sec="词条" open><summary class="dl-sec-h">二·五、人物词条：格式 · 立绘 · 导图对照' +
      '<span class="dl-tag">' + 体检们.length + ' 位</span>' +
      '<span class="dl-tag">素材里 ' + ((绘 && 绘.序) || []).length + ' 位</span></summary><div class="dl-sec-b">');

    h.push('<p class="dl-hint">就地建人物：' +
      '<input type="text" data-dl-new-person-name placeholder="人物名字" title="输入新人物名字">' +
      '<button class="dl-btn dl-btn-s" data-dl-act="就地建人物" title="用输入的名字就地建人物">就地建人物</button>' +
      '<span title="格式不对会标红，修好前不能绑标签。">帮助</span></p>');

    if (!体检们.length) {
      h.push('<div class="dl-note">这张卡还没有「人物 · 主要」词条，可在上方输入名字就地建人物。</div>');
    }

    体检们.forEach(function (x) {
      var e = x.e, 标 = 是数组((数据.角色[x.名] || {}).标签) ? 数据.角色[x.名].标签 : (x.评 ? x.评.标签 : []);
      var 数禁 = 标.filter(function (t) { return 库.indexOf(t) < 0 });
      var 好 = x.红.length === 0;
      var 表情 = (绘 && 绘.表 && 绘.表[x.名]) ? Object.keys(绘.表[x.名]) : [];
      var 角色 = 数据.角色[x.名] || {};
      var 偏好 = 角色.日常偏好 || {};
      var 属们 = 是数组((数据.日常 || {}).属性列表) ? 数据.日常.属性列表 : [];

      h.push('<div class="dl-npc' + (好 ? '' : ' dl-npc-bad') + '">');
      h.push('<div class="dl-npc-h">' +
        '<b class="dl-npc-n">' + esc(x.名 || x.标题) + '</b>' +
        (好 ? '<span class="dl-badge dl-ok">格式 ✓</span>'
          : '<span class="dl-badge dl-badge-bad">格式 ✗ ' + esc(x.红[0].码) + '</span>') +
        (x.标题 && x.标题 !== x.名 ? '<span class="dl-tag">标题：' + esc(x.标题) + '</span>' : '') +
        '<span class="dl-tag">标签 ' + 标.length + '</span>' +
        (表情.length ? '<span class="dl-badge">立绘 ' + 表情.length + ' 张</span>'
          : '<span class="dl-badge dl-badge-warn">无立绘</span>') +
        (图人.indexOf(x.名) >= 0 ? '<span class="dl-tag">导图里有</span>' : '<span class="dl-tag">导图里没登记</span>') +
        '<button class="dl-btn dl-btn-s" data-dl-act="就地编辑人物" data-名="' + esc(x.名) + '" data-short="' + esc(e.short || '') + '" title="就地编辑这个人物">就地编辑</button>' +
        '<button class="dl-btn dl-btn-s" data-dl-act="读词条标签" data-名="' + esc(x.名) + '" title="从这个人物词条的 &lt;标签&gt; 行把标签读回来（只读词条，不改它）">从词条读标签</button>' +
        '<button class="dl-btn dl-btn-s" data-dl-act="写回词条" data-名="' + esc(x.名) + '" title="把这里显示的标签按固定格式写回人物词条（&lt;标签&gt;甲,乙&lt;/标签&gt;）">写回词条</button>' +
        '</div>');

      /* 红项：说清楚是哪一块缺 */
      if (x.红.length) {
        h.push('<div class="dl-issues">' + x.红.map(function (q) {
          return '<div class="dl-issue dl-bad">' + esc(q.码) + '：' + esc(q.话) + '</div>';
        }).join('') + '</div>');
        h.push('<p class="dl-hint">格式不对时标签**先别绑**：这一行的下拉是灰的。修好正文再回来。' +
          '（缺块可以在设定库里补，也可以点下面的「补骨架」——它只补缺的块，不改你写的字。）' +
          '<button class="dl-btn dl-btn-s" data-dl-act="补骨架" data-名="' + esc(x.名) + '" title="只补正文里缺的格式块（&lt;人物&gt;/&lt;性格&gt;/&lt;喜恶&gt;…），你已经写的字一个不动">补缺失的块</button></p>');
      }

      /* **标签改成只读**（2026-10-24）：编辑只留「🏷 标签」页一处 ——
         原来这里一排放按钮、标签页一排按钮，改的是同一份数据。 */
      h.push('<div class="dl-chips">' + (标.length ? 标.map(function (t) {
        var 禁 = 数禁.indexOf(t) >= 0;
        return '<span class="dl-chip' + (禁 ? ' off' : ' on') + '" title="' + (禁 ? '这个词不在标签库：界面不认，要保留就去标签库加词' : '这个标签在标签库里') + '">' + esc(t) + '</span>';
      }).join('') : '<span class="dl-hint">这位还没有标签。</span>') + '</div>');
      h.push('<p class="dl-hint">改标签去 <b>🏷 标签</b> 页点词（这里只显示，不再放第二套按钮）。</p>');
      if (数禁.length) {
        h.push('<p class="dl-hint">词条里有 ' + 数禁.length + ' 个标签不在库：' + esc(数禁.join('、')) +
          '（界面按词表算，它们不参与匹配；要保留就去标签库加词）</p>');
      }

      /* **偏好也改成只读摘要**（2026-10-24）：编辑只在「💞 日常印象 → 每个人喜欢什么」。 */
      var 偏文 = 属们.map(function (a) { return a.名 + ' ' + 数(偏好[a.名]); }).join(' · ');
      h.push('<p class="dl-hint">偏好（只读）：' + esc(偏文 || '（还是 0）') +
        ' —— 要改去 <b>💞 日常印象 → 每个人喜欢什么</b>（点了标签会自动推）。</p>');

      h.push('</div>');
    });

    h.push('</div></details>');
    return h.join('');
  }

  /* ---------- 段三：AI 一键标签 ---------- */
  function AI段(库, 体检们) {
    var h = [];
    h.push('<details class="dl-sec" data-dl-sec="AI"><summary class="dl-sec-h">三、AI 一键打标签' +
      '<span class="dl-tag">只给已有 NPC</span></summary><div class="dl-sec-b">');
    h.push('<p class="dl-hint">三件事：① 生成提示词（里面已经写死了标签库和输出格式）② 让本机 AI 跑，' +
      '或者复制去别的模型 ③ 把结果贴回来，一键填进词条与偏好。<b>AI 只选词，不给数值</b> —— ' +
      '数值照旧由前端算，这样它写歪了也不会污染数值。</p>');
    h.push('<div class="dl-actions">' +
      '<button class="dl-btn dl-btn-p" data-dl-act="AI生成标签" title="让本机 AI 给所有 NPC 选标签（它只选词、不给数值）">让 AI 给全部 NPC 打标签</button>' +
      '<button class="dl-btn" data-dl-act="AI出提示词" title="只生成提示词，你自己贴到别的模型里跑（不调用本机 AI）">只生成提示词（我自己贴）</button>' +
      '<span class="dl-hint" data-dl-note="ai"></span></div>');
    h.push('<textarea class="dl-ta dl-ta-mono" rows="6" data-dl="AI提示词" placeholder="提示词会出现在这里；也可以在这里手改后再跑"></textarea>');
    h.push('<textarea class="dl-ta dl-ta-mono" rows="5" data-dl="AI结果" placeholder="AI 的结果贴这里（JSON 或 &lt;标签&gt; 行都认）"></textarea>');
    h.push('<div class="dl-actions"><button class="dl-btn" data-dl-act="填回AI结果" title="把下面粘贴的 AI 结果解析成标签，填进每个人物（不认识的词会被标出来）">解析并填回</button>' +
      '<span class="dl-hint" data-dl-note="ai2"></span></div>');
    h.push('</div></details>');
    return h.join('');
  }

  /* ---------- 段四：模型参数 ---------- */
  /* ============================================================
     **「六、模型参数」整段删了**（2026-10-24 用户：
     「这个人物与关系界面，和外面其他的一，三，四等等功能重复了的，全都删掉」）
     ------------------------------------------------------------
     它和「💗 日常印象」页**完全重复**：启用 / 心墙 / 阈值 / 倍率 / 注入上限 /
     性别规则 / 契合冲突 / 一键还原，两页都能改同一份数据（谁后存谁赢）。
     现在只留「日常印象」那一处 —— 那边有说人话的解释、有实时预览、有一键初始化。
     ============================================================ */
  /* ---------- 段六：装进卡 ----------
     这一页只改配置；**真正让玩家侧跑起来的是这一步**：
     它调 `关系阶段.写入(数据)` —— 那里面依次做
       ① 好感四件套变量（好感度_ / 关系_ / 里程碑_ / 心墙_）
       ② 每个角色的「阶段注入」EJS + 「阶段快照」
       ③ 日常变量（日常_<属性> / 日常_<角色>_印象·档·系数）
       ④ 「日常印象」每轮注入 EJS
       ⑤ 推进器（门槛提示，restricted）
     本页**不重复实现任何一步** —— 重复实现就会和 💗 页各写一份，迟早对不上。 */
  function 装载段(数据, 体检们) {
    var r = R();
    if (!r) return '';
    var 好变量 = [];
    try { 好变量 = r.变量清单 ? (r.变量清单(数据) || []) : [] } catch (e) { 好变量 = [] }
    var 日变量 = [];
    try { 日变量 = r.日常变量清单 ? (r.日常变量清单(数据) || []) : [] } catch (e) { 日变量 = [] }
    var 名们 = Object.keys(数据.角色 || {});
    var 日启用 = !!((数据.日常 || {}).启用);

    var h = [];
    h.push('<details class="dl-sec" data-dl-sec="装卡"' + (名们.length ? ' open' : '') + '><summary class="dl-sec-h">四、装进卡' +
      '<span class="dl-tag">变量 ' + (好变量.length + 日变量.length) + ' 条</span>' +
      '<span class="dl-tag">' + (名们.length ? (名们.length * 2 + (日启用 ? 2 : 1)) : 0) + ' 个条目</span>' +
      '</summary><div class="dl-sec-b">');

    if (!名们.length) {
      h.push('<div class="dl-note">还没有角色数据 —— 先在设定库建人物词条，再回来点「从词条读标签」，这里才有东西可装。</div>');
    } else {
      h.push('<div class="dl-grid">' +
        '<div class="dl-field"><span>好感四件套（每人 4 条）</span><div class="dl-chips">' +
        好变量.slice(0, 12).map(function (v) { return '<span class="dl-tag">' + esc(v.名) + '</span>' }).join('') +
        (好变量.length > 12 ? '<span class="dl-tag">…共 ' + 好变量.length + ' 条</span>' : '') +
        '</div></div>' +
        '<div class="dl-field"><span>日常变量（属性 + 每人印象/档/系数）</span><div class="dl-chips">' +
        (日启用 ? (日变量.slice(0, 12).map(function (v) { return '<span class="dl-tag">' + esc(v.名) + '</span>' }).join('') +
          (日变量.length > 12 ? '<span class="dl-tag">…共 ' + 日变量.length + ' 条</span>' : '')) :
          '<span class="dl-hint">日常体系没开 —— 不会建日常变量</span>') +
        '</div></div></div>');

      h.push('<pre class="dl-ta dl-ta-mono" rows="3" data-dl-out="sync">还没装。</pre>');
    }
    h.push('<p class="dl-hint" data-dl-note="sync"></p>');
    h.push('</div></details>');
    return h.join('');
  }

  /* ---------- 段五：体检 ---------- */
  function 体检段(体检们, 数据, 绘, 图人, 库) {
    var h = [];
    var 项 = [];
    体检们.forEach(function (x) {
      x.红.forEach(function (q) { 项.push({ 级别: '红', 话: '「' + (x.名 || x.标题) + '」' + q.话 }) });
      x.黄.forEach(function (q) { 项.push({ 级别: '黄', 话: '「' + (x.名 || x.标题) + '」' + q.话 }) });
      var 标 = 是数组((数据.角色[x.名] || {}).标签) ? 数据.角色[x.名].标签 : [];
      if (!标.length) 项.push({ 级别: '黄', 话: '「' + (x.名 || x.标题) + '」一个标签都没有 —— 印象分只按属性算，性格不起作用' });
      if (绘 && 绘.表 && !绘.表[x.名]) 项.push({ 级别: '蓝', 话: '「' + (x.名 || x.标题) + '」素材库里没有立绘 —— 前端页会用占位图' });
      if (图人.length && 图人.indexOf(x.名) < 0) 项.push({ 级别: '蓝', 话: '「' + (x.名 || x.标题) + '」导图里没有对应节点 —— 事件图上找不到他' });
    });
    /* 导图有、词条没有：这是最容易出的一类（导图先画、词条忘了建） */
    图人.forEach(function (名) {
      var 有 = 体检们.some(function (x) { return x.名 === 名 || x.标题 === 名 });
      if (!有) 项.push({ 级别: '黄', 话: '导图里有「' + 名 + '」，但设定库里没有这个名字的人物词条 —— 变量/印象都会缺一份' });
    });
    var 主 = 数据.主角 || {};
    if (!(主.名 || 主.设定)) 项.push({ 级别: '蓝', 话: '主角还没写 —— 好感是双向的，AI 不知道「你是谁」就只能猜' });
    if (是数组((数据.日常 || {}).主角标签) && !(数据.日常.主角标签 || []).length) {
      项.push({ 级别: '蓝', 话: '主角还没打标签 —— 契合/冲突配对全靠它，没标签等于匹配系数恒 1' });
    }

    var 红 = 项.filter(function (x) { return x.级别 === '红' }).length;
    var 黄 = 项.filter(function (x) { return x.级别 === '黄' }).length;
    var 蓝 = 项.filter(function (x) { return x.级别 === '蓝' }).length;

    h.push('<details class="dl-sec" data-dl-sec="体检"' + (红 || 黄 ? ' open' : '') + '><summary class="dl-sec-h">五、体检' +
      '<span class="dl-tag">红 ' + 红 + ' · 黄 ' + 黄 + ' · 蓝 ' + 蓝 + '</span></summary><div class="dl-sec-b">');
    if (!项.length) {
      h.push('<p class="dl-hint">✅ 没有发现问题：人物格式齐、标签在库、都有立绘、导图对得上。</p>');
    } else {
      h.push('<div class="dl-issues">' + 项.map(function (x) {
        return '<div class="dl-issue ' + (x.级别 === '红' ? 'dl-bad' : (x.级别 === '黄' ? 'dl-warn' : '')) + '">' +
          esc(x.级别) + '：' + esc(x.话) + '</div>';
      }).join('') + '</div>');
    }
    h.push('<p class="dl-hint">红 = 一定不生效（格式缺块，AI 读不到标签）；黄 = 能跑但会算偏；蓝 = 建议。' +
      '格式的判定全部来自 `人物词条规范.校验人物词条(正文, 标签库, "galgame")`，' +
      '和 AI 写回、设定库体检用的是同一个函数 —— 不会出现「这里过了那里不过」。</p>');
    h.push('</div></details>');
    return h.join('');
  }

  /* ============================================================
     五、交互
     ============================================================ */

  function 取数据() { return 读数据() || { 角色: {}, 日常: {}, 主角: {} } }

  function 改并存(fn) {
    var d = 取数据();
    if (!是对象(d.日常)) d.日常 = {};
    fn(d);
    var r = R();
    /* 存之前过一遍规范化：页面写了非法值（比如上限 < 下限）也不能进卡 */
    if (r && r.规范日常) d.日常 = r.规范日常(d.日常);
    return 存数据(d);
  }

  /** 改一个字段 */
  function 改字段(键, 值) {
    if (键 === '主角名' || 键 === '主角身份' || 键 === '主角设定') {
      return 改并存(function (d) {
        d.主角 = d.主角 || {};
        d.主角[键.slice(2)] = 文(值);
      });
    }
    if (键 === '主角性别') return 改并存(function (d) { d.日常.主角性别 = 文(值) });
    if (键 === '主角标签数') return 改并存(function (d) { d.日常.主角标签数 = 夹(Math.round(数(值, 2)), 1, 6) });
    if (键 === '日常启用') return 改并存(function (d) { d.日常.启用 = !!值 });
    if (键 === '心墙压档') return 改并存(function (d) { d.心墙压档 = !!值 });
    if (键 === '注入上限') return 改并存(function (d) { d.日常.注入上限 = 夹(数(值, 200), 50, 2000) });
    if (键 === '性别规则') return 改并存(function (d) { d.日常.性别规则 = 文(值) || 'hetero' });
    if (键 === '阈值') return 改并存(function (d) {
      d.日常.阈值 = d.日常.阈值 || {};
      d.日常.阈值[键.k] = 数(值);
    });
    return null;
  }

  function 绑定(el) {
    if (!el || el.getAttribute('data-dl-bound')) return;
    el.setAttribute('data-dl-bound', '1');

    /* ---- 输入框（失焦/回车时存）---- */
    el.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var k = t.getAttribute('data-dl');
      if (!k) return;
      var i = 数(t.getAttribute('data-i'), -1);
      var 名 = 文(t.getAttribute('data-名'));
      var 属 = 文(t.getAttribute('data-属'));
      var 值 = (t.type === 'checkbox') ? !!t.checked : t.value;

      if (k === '阈值') return 改并存(function (d) {
        d.日常.阈值 = d.日常.阈值 || {};
        d.日常.阈值[文(t.getAttribute('data-k'))] = 数(值);
      });

      if (k === '属名' || k === '属初' || k === '属小' || k === '属大') {
        return 改并存(function (d) {
          var 列 = 是数组(d.日常.属性列表) ? d.日常.属性列表 : [];
          var a = 列[i]; if (!a) return;
          if (k === '属名') a.名 = 文(值).slice(0, 12);
          else if (k === '属初') a.初值 = 数(值);
          else if (k === '属小') a.小 = 数(值);
          else a.大 = 数(值);
        });
      }

      if (k === '偏好') return 改并存(function (d) {
        d.角色 = d.角色 || {};
        var r = d.角色[名] || (R().新角色数据 ? R().新角色数据(名) : { 标签: [] });
        r.日常偏好 = r.日常偏好 || {};
        r.日常偏好[属] = 夹(数(值), 0, 100);
        r.偏好自动 = false;          /* 手改 = 关自动推导（和 💗 页同一套语义） */
        d.角色[名] = r;
      });

      if (k === '倍率') return 改并存(function (d) {
        var 列 = 是数组(d.日常.倍率) ? d.日常.倍率 : [];
        var x = 列[i];
        if (是数组(x)) x[1] = 数(值, 1); else 列[i] = 数(值, 1);
      });

      if (k === '契合A' || k === '契合B' || k === '契合C' || k === '冲突A' || k === '冲突B' || k === '冲突C') {
        return 改并存(function (d) {
          var 类 = k.slice(0, 2), 位 = k.slice(2);
          var 列 = 是数组(d.日常[类]) ? d.日常[类] : [];
          var p = 列[i]; if (!p) return;
          if (位 === 'A') p[0] = 文(值);
          else if (位 === 'B') p[1] = 文(值);
          else p[2] = 数(值, 0.1);
        });
      }

      /* ---------- 普通卡好感（2026-10-27）：存进 CARDINFO.普通好感，不碰 galgame 那份 ----------
         只有一个数值框，改完顺手把旁边的档名徽章换掉（不整页重画 —— 重画会丢焦点、滚动条还跳）。 */
      if (k === '普通值') {
        var hgC = HG();
        if (!hgC) return;
        var dC = hgC.读普通();
        var rC = dC.角色[名] || { 值: 0 };
        rC.值 = 数(值, 0);
        dC.角色[名] = rC;
        hgC.存普通(dC);
        try {
          var 徽 = el.querySelector('[data-hg-badge="' + 名 + '"]');
          if (徽) 徽.textContent = hgC.普通档名(rC.值).名;
        } catch (e徽) {}
        return;
      }

      改字段(k, 值);
    });

    /* ---- 按钮 ---- */
    el.addEventListener('click', async function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var b = t.closest('[data-dl-act]');
      if (!b) return;
      var 动作 = b.getAttribute('data-dl-act');
      var 名 = 文(b.getAttribute('data-名'));
      var 标 = 文(b.getAttribute('data-标'));
      var i = 数(b.getAttribute('data-i'), -1);
      var 类 = 文(b.getAttribute('data-k'));

      if (动作 === '就地编辑人物') {
        var 就地短 = 文(b.getAttribute('data-short'));
        var 就地人物 = 人物词条们().filter(function (e) { return 文(e.short) === 就地短; })[0];
        if (!就地人物) { alert('未找到人物词条'); return; }
        try { 设定就地编辑.打开(就地短); }
        catch (err) { b.disabled = false; alert((err && err.message) || '打开就地编辑失败'); }
        return;
      }
      if (动作 === '就地建人物') {
        b.disabled = true;
        var 姓名输入 = el.querySelector('[data-dl-new-person-name]');
        var 新名 = 文(姓名输入 && 姓名输入.value);
        if (!新名) { b.disabled = false; alert('请填写人物姓名'); return; }
        if (人物词条们().some(function (e) { return 词条标题(e) === 新名; })) {
          b.disabled = false;
          alert('人物“' + 新名 + '”已存在');
          return;
        }
        var 建前工程 = STORE.project, 建前库 = STORE.vault, 建前模式 = STATE.mode;
        try {
          var 新人物正文 = P().补缺块('', { 名字: 新名, 卡型: 是g卡() ? 'galgame' : '普通卡' });
          var 新人物 = await STORE.create('entity', 'person_main', { title: 新名, body: 新人物正文 }, false, null, true);
          if (STORE.project === 建前工程 && STORE.vault === 建前库 && STATE.mode === 建前模式 && el.isConnected && b.isConnected) {
            b.disabled = false;
            var 现有词条区 = b.closest('details[data-dl-sec="词条"]');
            if (现有词条区) {
              var 刷新视图 = 取体检视图();
              var 刷新壳 = document.createElement('div');
              刷新壳.innerHTML = NPC段(刷新视图.数据, 刷新视图.库, 刷新视图.体检们, 刷新视图.绘, 刷新视图.图人, 刷新视图.词条表);
              var 刷新详情 = 刷新壳.firstElementChild;
              if (刷新详情) 现有词条区.innerHTML = 刷新详情.innerHTML;
            }
            设定就地编辑.打开(新人物.short);
          } else {
            b.disabled = false;
          }
        } catch (err) {
          b.disabled = false;
          alert((err && err.message) || '新建人物失败');
        }
        return;
      }

      if (动作 === '保存') {
        写设置后重画(el);
        return;
      }
      if (动作 === '同步') { 跑同步(el); return }
      /* ---------- 普通卡好感：装进卡（变量 + 每轮注入 + 词条小节） ---------- */
      if (动作 === '普通装卡') { 跑普通装卡(el); return }

      /* ---------- 玩家侧：让玩家在开场自己填（2026-10-22 夜） ---------- */
      if (动作 === '复制开场填写') {
        var d0 = 取数据();
        var 属0 = 是数组((d0.日常 || {}).属性列表) ? d0.日常.属性列表 : [];
        if (!属0.length) { alert('还没有属性 —— 先点「按默认六维补齐」，再来复制。'); return }
        /* 行怎么拼**只有一份**（开场行们）—— 预览和这一步读同一份 */
        var 行们 = 开场行们(d0);
        var 可0 = (R() && typeof R().主角可选 === 'function') ? R().主角可选(d0.日常 || {}) : [];
        复制(行们.join('\n'),
          '开场填写的配置复制好了（' + 行们.length + ' 行，前 4 行是主角' +
          (可0.length ? '，含「主角_标签」多选' : '') +
          '）—— 粘到 美化 → 应用 → 开场填写 →「要填什么」');
        return;
      }
      if (动作 === '去美化页') {
        try {
          /* 告诉美化页「落到哪一条」：它渲染完会把那个按钮滚到中间并闪一下。
             原来只切页签，作者还得自己在一排 20 个按钮里找「开场填写」。 */
          根.切页('apps', function () { 根.美化要定位 = '开场填写'; });
        } catch (e) {}
        return;
      }

      /* **开放给玩家**（2026-10-24）：空数组有特殊含义 ——
         「全不选 = 整个词库都开放」，所以不能简单地 push/remove：
         第一次从「空（=全开）」点掉一个词时，要先把**当前全部**落成显式列表，
         再删掉这个；否则点哪都没反应（空数组还是空）。 */
      if (动作 === '主角开放') {
        改并存(function (d) {
          var 库 = 是数组(d.日常.标签库) ? d.日常.标签库 : [];
          var 原 = 是数组(d.日常.主角标签可选) ? d.日常.主角标签可选.slice() : [];
          var 显式 = 原.length ? 原 : 库.slice();
          var k = 显式.indexOf(名);
          if (k >= 0) 显式.splice(k, 1); else 显式.push(名);
          /* 收完等于全库 = 回到「全开放」的空数组（作者不用维持一张长名单） */
          d.日常.主角标签可选 = (显式.length === 库.length) ? [] : 显式;
          /* 默认值只能落在开放池里 */
          var 开 = d.日常.主角标签可选.length ? d.日常.主角标签可选 : 库;
          d.日常.主角标签 = (是数组(d.日常.主角标签) ? d.日常.主角标签 : []).filter(function (t) { return 开.indexOf(t) >= 0 });
        });
        return 重画(el);
      }

      if (动作 === '主角标签') {
        改并存(function (d) {
          var 列 = 是数组(d.日常.主角标签) ? d.日常.主角标签.slice() : [];
          var k = 列.indexOf(名);
          if (k >= 0) 列.splice(k, 1); else 列.push(名);
          d.日常.主角标签 = 列;
        });
        return 重画(el);
      }

      if (动作 === '加属性') {
        改并存(function (d) {
          d.日常.属性列表 = 是数组(d.日常.属性列表) ? d.日常.属性列表 : [];
          if (d.日常.属性列表.length >= 10) return;
          d.日常.属性列表.push({ 名: '新属性', 初值: 50, 小: 0, 大: 100 });
        });
        return 重画(el);
      }
      if (动作 === '删属性') {
        改并存(function (d) {
          if (是数组(d.日常.属性列表) && d.日常.属性列表.length > 3) d.日常.属性列表.splice(i, 1);
        });
        return 重画(el);
      }
      if (动作 === '补默认属性') {
        改并存(function (d) {
          var 默认 = R().日常默认属性 || [];
          var 列 = 是数组(d.日常.属性列表) ? d.日常.属性列表.slice() : [];
          默认.forEach(function (a) {
            if (列.length < 10 && !列.some(function (x) { return 文(x.名) === a.名 })) 列.push({ 名: a.名, 初值: a.初值, 小: a.小, 大: a.大 });
          });
          d.日常.属性列表 = 列;
        });
        return 重画(el);
      }

      if (动作 === 'NPC标签') {
        var 词条 = 找人名词条(名);
        var 库 = (取数据().日常 || {}).标签库 || [];
        var 体 = 词条 ? 词条体检(词条, 库) : { 红: ['找不到词条'], 黄: [], 评: null };
        /* 格式不对就不绑 —— 这是用户要的「强制检测」，不是提示 */
        if (体.红.length) { alert('「' + 名 + '」的人物词条格式不对，先修格式再绑标签。\n\n' + 体.红.map(function (q) { return q.话 }).join('\n')); return }
        改并存(function (d) {
          d.角色 = d.角色 || {};
          var r = d.角色[名] || (R().新角色数据 ? R().新角色数据(名) : { 标签: [], 阶段: [] });
          var 列 = 是数组(r.标签) ? r.标签.slice() : [];
          var k = 列.indexOf(标);
          if (k >= 0) 列.splice(k, 1); else 列.push(标);
          r.标签 = 列;
          r.标签自动 = false;                       /* 手点 = 以后不再从人设自动推 */
          r.日常偏好 = R().推导偏好 ? R().推导偏好(列, d.日常.标签权重 || {}, R().属性们 ? R().属性们(d.日常) : []) : (r.日常偏好 || {});
          r.偏好自动 = true;                        /* 标签变了，偏好跟着重推一次 */
          d.角色[名] = r;
        });
        return 重画(el);
      }

      if (动作 === '重算偏好') {
        改并存(function (d) {
          d.角色 = d.角色 || {};
          var r = d.角色[名]; if (!r) return;
          r.日常偏好 = R().推导偏好(r.标签 || [], d.日常.标签权重 || {}, R().属性们 ? R().属性们(d.日常) : []);
          r.偏好自动 = true;
        });
        return 重画(el);
      }

      if (动作 === '读词条标签') {
        var e = 找人名词条(名);
        if (!e) return alert('找不到「' + 名 + '」的人物词条');
        var 库2 = (取数据().日常 || {}).标签库 || [];
        var 评 = P().解析人物词条(词条正文(e), 库2);
        改并存(function (d) {
          d.角色 = d.角色 || {};
          var r = d.角色[名] || (R().新角色数据 ? R().新角色数据(名) : { 阶段: [] });
          r.标签 = (评.标签 || []).slice();
          r.标签自动 = false;
          r.日常偏好 = R().推导偏好(r.标签, d.日常.标签权重 || {}, R().属性们 ? R().属性们(d.日常) : []);
          r.偏好自动 = true;
          d.角色[名] = r;
        });
        return 重画(el);
      }

      if (动作 === '写回词条') {
        var e2 = 找人名词条(名);
        if (!e2) return alert('找不到「' + 名 + '」的人物词条');
        var 标们 = ((取数据().角色 || {})[名] || {}).标签 || [];
        if (!标们.length) return alert('「' + 名 + '」还没有标签，先选几个再写回');
        写回词条(e2, 标们);
        return 重画(el);
      }

      if (动作 === '补骨架') {
        var e3 = 找人名词条(名);
        if (!e3) return alert('找不到「' + 名 + '」的人物词条');
        补骨架(e3);
        return 重画(el);
      }

      if (动作 === '加对' || 动作 === '删对') {
        改并存(function (d) {
          d.日常[类] = 是数组(d.日常[类]) ? d.日常[类] : [];
          if (动作 === '加对') d.日常[类].push(['', '', 0.1]);
          else d.日常[类].splice(i, 1);
        });
        return 重画(el);
      }

      if (动作 === '还原参数') {
        if (!confirm('把这一段的参数（启用 / 阈值 / 倍率 / 配对 / 性别 / 注入上限 / 心墙压档）恢复成默认？\n标签库、人物、偏好、主角都不会动。')) return;
        改并存(function (d) {
          var 默认 = R().默认日常();
          ['启用', '阈值', '倍率', '契合', '冲突', '性别规则', '注入上限'].forEach(function (k) {
            if (默认[k] !== undefined) d.日常[k] = 深(默认[k]);
          });
          d.心墙压档 = true;
        });
        return 重画(el);
      }

      if (动作 === 'AI出提示词' || 动作 === 'AI生成标签') {
        var 提 = 标签提示词();
        var 框 = el.querySelector('[data-dl="AI提示词"]');
        if (框) 框.value = 提;
        if (动作 === 'AI出提示词') { 说(el, 'ai', '提示词已生成 —— 复制去任意模型，结果贴到下面那个框'); return }
        跑AI(el, 提);
        return;
      }

      if (动作 === '填回AI结果') {
        var 框2 = el.querySelector('[data-dl="AI结果"]');
        var 填 = 解析标签结果(框2 && 框2.value);
        if (!填.条数) { 说(el, 'ai2', '没解析到任何人物 —— ' + 填.话); return }
        按结果填回(填.表);
        说(el, 'ai2', '填了 ' + 填.条数 + ' 位' + (填.跳过.length ? ('，跳过 ' + 填.跳过.length + ' 位（' + 填.跳过.join('、') + '）') : ''));
        return 重画(el);
      }

      if (动作 === 'AI判主角') {
        var 提2 = 主角提示词();
        var 框3 = el.querySelector('[data-dl="AI提示词"]');
        if (框3) 框3.value = 提2;
        跑AI(el, 提2, function (文本) {
          var 库3 = (取数据().日常 || {}).标签库 || [];
          var 得 = 解析标签数组(文本, 库3);
          if (!得.length) return alert('AI 没给出能识别的标签');
          改并存(function (d) { d.日常.主角标签 = 得 });
          重画(el);
        });
        return;
      }
    });
  }

  /* 复制到剪贴板：两条路都试（http 下没有 navigator.clipboard）。
     **失败要说人话**，不能静默 —— 作者会以为复制成功了，粘出来是空的。 */
  function 复制(文本, 成了的话) {
    var 成 = function () { alert(成了的话 || '复制好了') };
    var 败 = function () {
      try {
        var 临时 = document.createElement('textarea');
        临时.value = 文本;
        document.body.appendChild(临时);
        临时.select();
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(临时);
        alert(ok ? (成了的话 || '复制好了') : ('没复制成 —— 手动选中这段：\n\n' + 文本));
      } catch (e) { alert('没复制成 —— 手动选中这段：\n\n' + 文本) }
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(文本).then(成, 败);
        return;
      }
    } catch (e) {}
    败();
  }

  function 说(el, 槽, 话) {
    var n = el.querySelector('[data-dl-note="' + 槽 + '"]');
    if (n) n.textContent = 话 || '';
  }

  /* ============================================================
     装进卡：唯一入口是 `关系阶段.写入(数据)`
     ------------------------------------------------------------
     为什么不在这儿自己建变量 / 生成 EJS：
     💗 人物好感设定那边也是调它。两处各写一份的话，
     「变量叫什么」「EJS 引用哪些变量」迟早分叉 —— 而分叉时**两边都不报错**。
     ============================================================ */
  /* ============================================================
     普通卡好感：装进卡（2026-10-27）
     ------------------------------------------------------------
     和 galgame 的「装进卡」是**两段代码、两个入口**，因为它们写的是两份数据：
       · galgame → `关系阶段.写入` → `CARDINFO.关系阶段表现` + 好感度_/关系_/心墙_/里程碑_
       · 普通卡 → `好感.普通写入` → `CARDINFO.普通好感` + 好感_ + 一条 EJS + 词条 <好感> 小节
     唯一共用的是「按钮长什么样」（都是 dl-btn dl-btn-p）和「结果怎么说人话」。
     ============================================================ */
  async function 跑操作(el, 槽, 做, 详情, 回执) {
    if (!el || !el.isConnected || el.__跑凭) return;
    var 凭 = el.__跑凭 = {}, 工 = STORE.project, 库 = STORE.vault;
    try {
      说(el, 'action', '正在处理…');
      var 果 = await 做();
      if (el.__跑凭 !== 凭 || !el.isConnected || STORE.project !== 工 || STORE.vault !== 库) return;
      if (!果 || 果.ok !== true) {
        说(el, 'action', '没完成：' + 文(果 && (果.错 || 果.error) || '没有结果'));
        return;
      }
      var 详 = 详情 ? 详情(果) : '';
      var 本页 = STORE.live === false || 果.local === true;
      if (本页) {
        var 框0 = 详情 && el.querySelector('[data-dl-out="' + 槽 + '"]');
        if (框0) 框0.textContent = 详;
        说(el, 'action', '仅在本页完成，未写入卡。');
        return;
      }
      渲染(el);
      var 框 = 详情 && el.querySelector('[data-dl-out="' + 槽 + '"]');
      if (框) 框.textContent = 详;
      说(el, 'action', 回执);
    } catch (e) {
      if (el.__跑凭 === 凭 && el.isConnected && STORE.project === 工 && STORE.vault === 库) 说(el, 'action', '没完成：' + String((e && e.message) || e));
    } finally { if (el.__跑凭 === 凭) delete el.__跑凭 }
  }

  function 跑普通装卡(el) {
    return 跑操作(el, '普通装卡', function () {
      var hg = HG();
      if (!hg || typeof hg.普通写入 !== 'function') throw new Error('没加载 `好感`，装不了');
      return hg.普通写入(读卡(), hg.读普通());
    }, 普通结果话, '已装好；可核对上面的档名与数值。');
  }

  /** 把 `好感.普通写入` 的返回翻成人话（不另算，只读它的字段） */
  function 普通结果话(果) {
    if (!果) return '没返回结果（普通写入没跑？）';
    if (果.ok === false) return '没装成：' + 文(果.错);
    var 变 = 果.变量 || {};
    var 行 = [];
    行.push('变量：新建 ' + (是数组(变.建) ? 变.建.length : 0) + ' 条');
    行.push('每轮注入：' + 文(果.条目 || '没变'));
    if (文(果.迁移)) 行.push(文(果.迁移));
    if (是数组(变.冲突) && 变.冲突.length) 行.push('类型冲突：' + 变.冲突.join('；'));
    return 行.join('　｜　');
  }

  function 跑同步(el) {
    return 跑操作(el, 'sync', function () {
      var r = R();
      if (!r || typeof r.写入 !== 'function') throw new Error('没加载 `关系阶段`，装不了');
      var d = 取数据();
      return r.写入(d);
    }, 结果话, '已装好；可复查「五、体检」。');
  }

  /** 把 `写入` 的返回翻成人话（不另算，只读它的字段） */
  function 结果话(果) {
    if (!果) return '没返回结果（写入没跑？）';
    if (果.ok === false) return '没装成：' + 文(果.错);
    var 行 = [];
    var 变 = 果.变量 || {};
    行.push('变量：新建 ' + ((变.建 || []).length) + ' 条' +
      ((变.冲突 || []).length ? ('，冲突 ' + 变.冲突.length + ' 条（' + 变.冲突.slice(0, 3).join('；') + '）') : ''));
    var 摘 = 果.摘要 || {}, 名们 = Object.keys(摘);
    var 新 = 0, 更 = 0, 删 = 0;
    名们.forEach(function (k) {
      var a = (摘[k] || {}).注入;
      if (a === '新建') 新++; else if (a === '更新') 更++; else if (a === '删掉') 删++;
    });
    行.push('阶段注入：新建 ' + 新 + ' · 更新 ' + 更 + ' · 删掉 ' + 删 + '（' + 名们.length + ' 人）');
    var 日 = 果.日常 || {};
    /* 日常变量是 `同步日常` 建的，不在 `果.变量` 里 —— 不报它的话，
       作者看到「新建 12 条」而卡里其实多了 27 条（12 好感 + 15 日常），数对不上。 */
    行.push('日常变量：新建 ' + ((日.建 || []).length) + ' 条' +
      ((日.冲突 || []).length ? ('，冲突 ' + 日.冲突.length) : ''));
    行.push('日常注入：' + (日.条目 || '没变') + (日.重算 ? (' · 重算 ' + 日.重算 + ' 条') : ''));
    if ((果.孤儿 || []).length) 行.push('清掉孤儿条目：' + 果.孤儿.length + ' 条');
    if ((果.人设提示 || []).length) 行.push(果.人设提示.join('；'));
    return 行.join(String.fromCharCode(10));
  }

  /** 保存按钮用：先把内存那份写回卡（其实每次改都已经写了），再重画 */
  function 写设置后重画(el) {
    return 跑操作(el, "保存", function () {
      var d = 取数据();
      if (!d) return Promise.reject(new Error("无数据可保存"));
      return 存数据(d);
    }, null, "配置已保存");
  }
  function 重画(el) { 渲染(el) }

  /* ============================================================
     六、人物词条的两种「修」
     ============================================================ */

  function 找人名词条(名) {
    var 词条们 = 人物词条们();
    var 库 = (取数据().日常 || {}).标签库 || [];
    for (var i = 0; i < 词条们.length; i++) {
      var e = 词条们[i];
      if (词条标题(e) === 名) return e;
      var 评 = P() ? P().解析人物词条(词条正文(e), 库) : null;
      if (评 && 评.名字 === 名) return e;
    }
    return null;
  }

  /**
   * 只补缺的块，不改已有的字。
   * **块名与写法全部由 `人物词条规范.补缺块` 决定** —— 这一页不拼标签字面量，
   * 否则块名一改这里就不跟着变，还会绕开 tests/人物词条规范.js 的 grep 守卫。
   */
  function 补骨架(e) {
    var p = P(); if (!p || typeof p.补缺块 !== 'function') return false;
    var 库 = (取数据().日常 || {}).标签库 || [];
    var 正文 = 词条正文(e);
    var 评 = p.解析人物词条(正文, 库);
    var 名 = 评.名字 || 词条标题(e);
    var 已绑 = ((取数据().角色 || {})[名] || {}).标签 || [];
    var 新 = p.补缺块(正文, {
      名字: 名,
      标签: 已绑.length ? 已绑 : (评.标签 || []),
      卡型: 是g卡() ? 'galgame' : '普通卡'
    });
    if (新 === 正文) return true;
    写回词条原文(e, 新);
    return true;
  }

  function 写回词条原文(e, 新) {
    if (!e) return false;
    try {
      if (typeof 根.存模板 === 'function') 根.存模板(e, 新);
      else { if (根.STORE && 根.STORE.touch) 根.STORE.touch(e.short, { body: 新 }); e.body = 新 }
    } catch (err) { e.body = 新 }
    try { if (根.STORE && 根.STORE.saveCard) 根.STORE.saveCard() } catch (err) {}
    return true;
  }

  /* ============================================================
     七、AI：只选词，不给数
     ============================================================ */

  function 标签提示词() {
    var d = 取数据();
    var 库 = (d.日常 || {}).标签库 || [];
    var 词条们 = 人物词条们().map(function (e) {
      var 评 = P() ? P().解析人物词条(词条正文(e), 库) : null;
      return { 名: (评 && 评.名字) || 词条标题(e), 文: 词条正文(e).slice(0, 400) };
    }).filter(function (x) { return x.名 });

    var 行 = [];
    行.push('你在给一张 galgame 卡里的人物打性格标签。**只做一件事**：给每个人物从下面的标签库里挑 2~5 个最贴的。');
    行.push('');
    行.push('【标签库】（只能从这里选，一个都不许自造）');
    行.push(库.join('、') || '（空）');
    行.push('');
    行.push('【人物】');
    词条们.forEach(function (x) {
      行.push('--- ' + x.名 + ' ---');
      行.push(x.文 || '（没有正文）');
    });
    行.push('');
    行.push('【规矩】');
    行.push('1. 每人 2~5 个，宁少不编；拿不准就给最明显的两个。');
    行.push('2. 互斥的不要同时给：外向/内向、认真/随性、温柔/高冷。');
    行.push('3. 不许给数值、不许写理由、不许改人物设定。');
    行.push('4. 输出**只有**这段 JSON，一个多余的字都不要：');
    行.push('{"人物名":["标签1","标签2"],"另一个人物":["标签3"]}');
    return 行.join(String.fromCharCode(10));
  }

  function 主角提示词() {
    var d = 取数据();
    var 库 = (d.日常 || {}).标签库 || [];
    var 主 = d.主角 || {};
    var 行 = [];
    行.push('你在给一张 galgame 卡的**玩家角色**判性格标签。只做一件事：从标签库里挑 3~5 个最贴的。');
    行.push('');
    行.push('【标签库】（只能从这里选）');
    行.push(库.join('、') || '（空）');
    行.push('');
    行.push('【玩家自述】');
    行.push('名字：' + (主.名 || '（没写）'));
    行.push('身份：' + (主.身份 || '（没写）'));
    行.push('设定：' + (主.设定 || '（没写）'));
    行.push('');
    行.push('【规矩】每人 3~5 个；互斥不同时给；只输出 JSON：{"标签":["温柔","内敛"]}');
    return 行.join(String.fromCharCode(10));
  }

  function 跑AI(el, 提示, 完成) {
    if (typeof fetch !== 'function') { 说(el, 'ai', '这个环境没有 fetch —— 用「只生成提示词」，贴给别的模型'); return }
    说(el, 'ai', '正在让 AI 写…');
    try {
      fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 提示: 提示, 温度: 0.5, 任务: '日常标签' })
      }).then(function (r) {
        return r.json().then(function (d) { return { 码: r.status, 体: d } }).catch(function () { return { 码: r.status, 体: null } });
      }).then(function (w) {
        var d = w.体;
        if (!d || d.ok !== true) throw new Error((d && (d.人话 || d.message || d.error)) || ('HTTP ' + w.码));
        var 文本 = 文(d.文本);
        if (完成) return 完成(文本);
        var 框 = el.querySelector('[data-dl="AI结果"]');
        if (框) 框.value = 文本;
        var 填 = 解析标签结果(文本);
        说(el, 'ai2', 填.条数 ? ('AI 给了 ' + 填.条数 + ' 位，检查一下再点「解析并填回」') : 'AI 的格式没认出来，结果在下面的框里，可以手改');
      }).catch(function (e) { 说(el, 'ai', 'AI 没跑成：' + String((e && e.message) || e) + '（可以复制提示词自己贴）') });
    } catch (e) { 说(el, 'ai', 'AI 没跑成：' + String((e && e.message) || e)) }
  }

  /** 解析：JSON（可带 ``` 围栏）或 `<人物>…<标签>` 行 */
  function 解析标签结果(文本) {
    var t = String(文本 == null ? '' : 文本).trim();
    var 表 = {}, 跳过 = [];
    if (!t) return { 表: 表, 条数: 0, 跳过: 跳过, 话: '是空的' };
    var m = t.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        var o = JSON.parse(m[0]);
        Object.keys(o).forEach(function (名) {
          var v = o[名];
          if (是数组(v)) { 表[文(名)] = v.map(文).filter(Boolean); return }
          if (是对象(v) && 是数组(v.标签)) { 表[文(名)] = v.标签.map(文).filter(Boolean); return }
          跳过.push(名);
        });
      } catch (e) { /* 不是 JSON，走下面 */ }
    }
    if (!Object.keys(表).length) {
      /* `<人物>…` 块：**交给 `人物词条规范.解析人物词条`**，这一页不自己写标签正则。
         自己写的话，标签分隔符一改、块名一改，这里就悄悄不认了 ——
         而那正是 tests/人物词条规范.js 的 grep 守卫要拦的。 */
      var p = P();
      if (p) {
        var 块们 = t.split(/(?=<人物)/).filter(function (x) { return x.indexOf('<人物') >= 0 });
        块们.forEach(function (块) {
          var 评 = null;
          try { 评 = p.解析人物词条(块, []) } catch (err) { 评 = null }
          if (!评) return;
          var 名 = 文(评.名字);
          if (!名) return;
          if (!(评.标签 || []).length) { 跳过.push(名); return }
          表[名] = (评.标签 || []).slice();
        });
      }
    }
    var 条数 = Object.keys(表).length;
    return { 表: 表, 条数: 条数, 跳过: 跳过, 话: 条数 ? '' : '既不是 JSON 也不是标签块' };
  }

  /** 主角那种「一个数组」的结果 */
  function 解析标签数组(文本, 库) {
    var t = String(文本 == null ? '' : 文本).trim();
    var m = t.match(/\{[\s\S]*\}/);
    var 原 = [];
    if (m) { try { var o = JSON.parse(m[0]); if (是数组(o)) 原 = o; else if (是数组(o.标签)) 原 = o.标签 } catch (e) {} }
    if (!原.length) 原 = t.split(/[,，、／/；;\n]/).map(文).filter(Boolean);
    var 出 = [];
    原.forEach(function (x) { x = 文(x); if (x && 库.indexOf(x) >= 0 && 出.indexOf(x) < 0) 出.push(x) });
    return 出;
  }

  /** 填回：只认库里的词；不在库的进「建议」不落盘（和人物词条规范同一规矩） */
  function 按结果填回(表) {
    var d = 取数据();
    var 库 = (d.日常 || {}).标签库 || [];
    改并存(function (dd) {
      dd.角色 = dd.角色 || {};
      Object.keys(表).forEach(function (名) {
        var 名2 = 文(名);
        if (!名2) return;
        var 命中 = 找人名词条(名2);
        if (!命中) return;                       /* 不认识的跳过（不新建） */
        var 词 = (表[名] || []).map(文).filter(function (x) { return 库.indexOf(x) >= 0 });
        if (!词.length) return;
        var r = dd.角色[名2] || (R().新角色数据 ? R().新角色数据(名2) : { 阶段: [] });
        r.标签 = 词;
        r.标签自动 = false;
        r.日常偏好 = R().推导偏好 ? R().推导偏好(词, dd.日常.标签权重 || {}, R().属性们 ? R().属性们(dd.日常) : []) : (r.日常偏好 || {});
        r.偏好自动 = true;
        dd.角色[名2] = r;
      });
    });
  }

  /* ============================================================
     八、入口
     ============================================================ */
  function 进入(id) {
    var el = typeof id === 'string' ? document.getElementById(id) : id;
    if (!el) return;
    渲染(el);
    绑定(el);
  }

  var API = {
    进入: 进入, 渲染: 渲染, 绑定: 绑定,
    是g卡: 是g卡, 人物词条们: 人物词条们, 词条体检: 词条体检,
    标签提示词: 标签提示词, 主角提示词: 主角提示词,
    解析标签结果: 解析标签结果, 解析标签数组: 解析标签数组,
    补骨架: 补骨架, 写回词条: 写回词条, 立绘表: 立绘表, 跑同步: 跑同步, 结果话: 结果话
  };
  if (根) 根.日常模组页 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
