/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* ============================================================
   storymap-galgame.js · 导图页的 galgame 扩展（P0-3）
   ------------------------------------------------------------
   用户：「思维导图界面该加的功能要加，别忘了。」

   这一份**只在 galgame 模式下**往导图右侧详情面板里加东西；
   正常卡模式：一个字都不加（有断言钉着这一条）。

   加的东西（P0-3 清单）：
     属性（里程碑/错过型/必发生/可重入）· 规模 · 门槛（类型+变量+说明+EJS）·
     关联词条（从本工程条目里多选）· 可错过性+条件 · CG 标记 ·
     序号（标题前 ①，可自动编号）· 时间标记（明确/模糊/任意）· 章节 ·
     因果两栏（视图，以连线为准）· 变量后果（= 节点.关系影响）· 导图自查（红黄标）

   数据全部落进 vault/storymap.json（走现有 /api/storymap，**没有字段白名单**，所以新字段能存下来）：
     节点.属性[]　节点.规模　节点.门槛{类型,变量,说明,ejs}　节点.关联词条[]
     节点.可错过　节点.可错过条件　节点.cg{有,名}
     节点.标题（序号写在标题前）　节点.时间{标记,种类,说明,章节}
     节点.关系影响[]（= 变量后果；适配器会搬到 graph 的 关系影响）
   适配器 galgame前端项目/tools/图适配.mjs 已读 属性/规模/门槛/关联词条/cg/关系影响；
   本文件用到的时间.章节 与 节点.可错过条件，由适配器补两行（见该文件注释）。
   ============================================================ */
(function () {
  'use strict';

  function 是g() { return !!(typeof STORY !== 'undefined' && STORY.图 && STORY.图.模式 === 'galgame') }
  function 节点们() { return (typeof STORY !== 'undefined' && STORY.图 && STORY.图.节点) || [] }
  function 连线们() { return (typeof STORY !== 'undefined' && STORY.图 && STORY.图.连线) || [] }
  function 当前() {
    if (!STORY.选中 || typeof 找节点 !== 'function') return null;
    return 找节点(STORY.选中);
  }
  function 存() { if (typeof 存导图 === 'function') 存导图() }
  function 重画() { if (typeof renderStorymap === 'function') renderStorymap() }
  function 提(话) { if (typeof 说一句 === 'function') 说一句(话) }
  /* 兜底必须是**真转义**，不是删字符（2026-10-20 A3）。
     原来 `.replace(/[&<>"]/g, '')` 会把 A&B<C 变成 ABC，标题里的符号静默消失。 */
  function 逃(s) {
    var t = String(s == null ? '' : s);
    if (typeof storyEsc === 'function') return storyEsc(t);
    return t.replace(/[&<>"]/g, function (c) { return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : '&quot;')) });
  }
  function 问号(s) { return (typeof 问 === 'function') ? 问(s) : '' }

  /* ---------------- 序号 ---------------- */
  /* 圈号表：唯一真源是 storymap.js 的 STORY_圈号（1~50）；这里只兜底 */
  var 圈 = (typeof STORY_圈号 === 'string' && STORY_圈号.length >= 50) ? STORY_圈号 : '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚㉛㉜㉝㉞㉟㊱㊲㊳㊴㊵㊶㊷㊸㊹㊺㊻㊼㊽㊾㊿';
  function 序号字(n) { return n >= 1 && n <= 圈.length ? 圈.charAt(n - 1) : '(' + n + ')' }
  function 读序号(标题) {
    var s = String(标题 == null ? '' : 标题);
    /* **走 拆序号 这一条**：它认 ㉑…㊿、㊿①（=51）和 `51.` `(51)`。
       只认 ①–⑳ 的话，「㊿① 偏殿记路」的净名会连前缀一起留着 ——
       点一次「自动编号」就变成「(21) ㊿① 偏殿记路」，前缀越叠越多。 */
    try {
      if (typeof 拆序号 === 'function') {
        var r = 拆序号(s);
        return { 有: r.号 != null, 号: r.号 || 0, 净: r.号 != null ? String(r.名 || '') : s.trim() };
      }
    } catch (e) {}
    var i = 圈.indexOf(s.charAt(0));
    return { 有: i >= 0, 号: i >= 0 ? i + 1 : 0, 净: i >= 0 ? s.slice(1).trim() : s.trim() };
  }
  /* 排段：用的就是导图自己的时间轴顺序（段 id → 段序），段内按布局用的 _段 偏移或数组顺序 */
  function 段序表() {
    var 轴 = (STORY.图 && STORY.图.时间轴) || [];
    var 表 = {};
    for (var i = 0; i < 轴.length; i++) 表[轴[i].id] = i;
    return 表;
  }
  function 自动编号() {
    if (!是g()) { 提('只有 galgame 卡才排序号'); return }
    var 序 = 段序表(), 们 = 节点们();
    var 排 = 们.slice().sort(function (a, b) {
      var sa = (a.时间 && a.时间.段 && 序[a.时间.段] != null) ? 序[a.时间.段] : 999;
      var sb = (b.时间 && b.时间.段 && 序[b.时间.段] != null) ? 序[b.时间.段] : 999;
      if (sa !== sb) return sa - sb;
      return (a._段 || 0) - (b._段 || 0);
    });
    var i = 1;
    for (var k = 0; k < 排.length; k++) {
      var n = 排[k];
      if (!String(n.标题 || '').trim()) continue;
      var 读 = 读序号(n.标题);
      n.标题 = 序号字(i) + 读.净;
      i++;
    }
    存(); 重画(); 提('排好了：' + (i - 1) + ' 个事件按时间轴顺序编号（序号只给程序读，不进正文）');
  }
  function 改序号(n, 原) {
    var 读 = 读序号(原);
    n.标题 = 读.有 ? (读.净 || 原) : 原;
  }

  /* ---------------- 时间标记 ---------------- */
  function 时间种类(n) {
    var t = (n && n.时间) || {};
    if (t.种类 === '明确' || t.种类 === '模糊' || t.种类 === '任意') return t.种类;
    if (t.任意) return '任意';
    return '';
  }
  function 标记句(n) {
    var t = (n && n.时间) || {};
    var 种 = 时间种类(n);
    if (种 === '任意') return '【时间：*】';
    if (!种) return '';
    var 说 = String(t.说明 || t.标记 || '').trim();
    if (!说) return '';
    return 种 === '明确' ? ('【时间：' + 说 + '】') : ('【时间：' + 说 + '】');
  }

  /* ---------------- 小控件 ---------------- */
  function 钮(标签, 键, 值, 开, 额外) {
    return '<button class="run-btn' + (开 ? '' : ' ghost') + '" data-gfg="' + 逃(键) + '" data-gfv="' + 逃(值) + '"' +
      (额外 ? ' title="' + 逃(额外) + '"' : '') + '>' + 逃(标签) + '</button>';
  }
  function 行(标签, 内, 说明) {
    var 标 = 逃(标签 || '');
    var 问徽 = 问号(说明 || '');
    /* 空标签的行（如素材挑选）不画空胶囊，问号放在内容后面 —— 免得出现一排只有「?」的空框（用户 2026-10-18） */
    if (!标) return '<div class="st-kv st-kv-nolabel"><b style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' + 内 + 问徽 + '</b></div>';
    return '<div class="st-kv"><span>' + 标 + 问徽 + '</span><b style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' + 内 + '</b></div>';
  }
  /* 单选字段：用下拉，不再排一排按钮（用户 2026-10-18：「太复杂，最好做下拉条」）。
     走现成的 data-gfi change 委托 → 写输入(键, 值) + 重画，后端逻辑一行不用改。 */
  /* 大模块：把一组字段包进有标题条的厚框里（用户 2026-10-18：「事件和事件分一组，大模块包裹」） */
  function 组(标题, 内, 说明) {
    if (!String(内 || '').trim()) return '';
    /* 标题尾部括号里的徽标词（只读 / 选填 / 程序判定 / 给 AI 看）→ inline pill，
       而不是一行随标题跑的长文字（界面精修 2026-10-19）。 */
    var 题 = String(标题 || ''), 徽 = '';
    var 括 = /[（(]([^）)]*)[）)]\s*$/.exec(题);
    if (括 && ['只读', '选填', '程序判定', '给 AI 看'].indexOf(括[1]) >= 0) {
      题 = 题.replace(/[（(][^）)]*[）)]\s*$/, '');
      徽 = '<i class="st-opp-tag ' + ((括[1] === '只读' || 括[1] === '选填') ? 'read' : 'prog') + '">' + 逃(括[1]) + '</i>';
    }
    return '<section class="st-group"><div class="st-group-h">' + 逃(题) + 徽 + 问号(说明 || '') + '</div><div class="st-group-b">' + 内 + '</div></section>';
  }
  function 选(键, 值们, 现, 说明) {
    return '<select data-gfi="' + 逃(键) + '" class="apf-in" title="' + 逃(说明 || '') + '" style="min-width:10em">' +
      值们.map(function (x) {
        var 中 = (x === 现) || (String(x) === String(现 === undefined ? '' : 现));
        return '<option' + (中 ? ' selected' : '') + '>' + 逃(x) + '</option>';
      }).join('') + '</select>';
  }
  function 输(键, 值, 占位, 宽) {
    return '<input class="st-in" data-gfi="' + 逃(键) + '" value="' + 逃(值) + '" placeholder="' + 逃(占位 || '') + '" style="flex:1;min-width:0' + (宽 ? ';width:' + 宽 : '') + '">';
  }
  /* 带类名的输入框：**不给内联 flex / min-width**（用户 2026-10-19 验收）。
     输() 内联的 min-width:0 会盖掉样式表里的 min-width —— 演出行 / 后果行那个「说明」
     就是这么被挤成 65px 一条缝的（内联 > 选择器，!important 都救不回来）。
     这里把宽窄整个交给 CSS（.st-yc-note / .st-fx-note）。 */
  function 输类(键, 值, 占位, 类) {
    return '<input class="st-in' + (类 ? ' ' + 类 : '') + '" data-gfi="' + 逃(键) + '" value="' + 逃(值) + '" placeholder="' + 逃(占位 || '') + '">';
  }
  /* ============================================================
     素材选一（P2 素材中心的挂钩 2）：从「媒体库 manifest」里挑一个
     ------------------------------------------------------------
     键 = data-gfi 的路径（'场景' / '人物.0.表情' / '音乐.bgm'）——
     **变更处理一个字都不用改**：现成的 change 委托走 写输入(键, 值) + 挖()，
     而 挖() 认 '人物.0.表情' 这种数组路径。

     2026-10-19（O1）：原来只读旧的 CARDINFO.素材登记，媒体库登记完素材后
     这里还是空的 —— 节点铺景设不了、导出的 graph 里 场景/人物/cg 全是空。
     现在**先读媒体库 manifest 里「已绑定 + 适用当前卡型」的条目**（和演出下拉
     用同一份候选），旧登记表仍然兜底（老工程没 manifest 时不至于空）。
     值的口径跟页面 manifest 对齐：
       · 背景 / CG / BGM = 名称（页面 素材路() 查 manifest.scene / cg / audio 的键）
       · 立绘 = 表情（页面 chars[角色].表情 的键）
     不在候选里的当前值（作者手填的老数据）也摆一项 —— 别把人写的东西吞掉。
     ============================================================ */
  function 媒体清单此刻() {
    try {
      var 库 = (typeof window !== 'undefined') ? window.媒体库 : null;
      return (库 && 库.清单) ? 库.清单 : null;
    } catch (e) { return null }
  }
  function 媒体清单API2() {
    try { return (typeof window !== 'undefined' && window.媒体清单) ? window.媒体清单 : null } catch (e) { return null }
  }
  /* manifest 里能选的条目：类别匹配 + 已绑定 + 适用当前卡型。
     返回 [{ 值, 显, 条 }]，顺序保持 manifest 顺序。 */
  function 媒体候选(类别, 角色) {
    var 出 = [];
    var 清 = 媒体清单此刻(), api = 媒体清单API2();
    if (!清 || !api || !Array.isArray(清.条目)) return 出;
    var 卡 = 是g() ? 'galgame' : 'normal';
    var 范围 = api.素材范围(卡, typeof CARDINFO === 'undefined' ? null : CARDINFO?.战斗模组) || 卡;
    for (var i = 0; i < 清.条目.length; i++) {
      var 条 = 清.条目[i];
      if (!条 || String(条.类别) !== String(类别)) continue;
      if (!(条.关联 && 条.关联.length)) continue;                 /* 未绑定不生成正则，选了也白选 */
      if (!api.媒体适合当前卡(条, 范围)) continue;
      if (类别 === '立绘') {
        if (!条.角色 || (角色 && String(条.角色) !== String(角色))) continue;
        var 情 = String(条.表情 || '平静').trim() || '平静';
        出.push({ 值: 情, 显: String(条.code || '') + ' · ' + 情, 条: 条 });
      } else {
        var 名 = String(条.名称 || '').trim();
        if (!名) continue;
        出.push({ 值: 名, 显: String(条.code || '') + ' · ' + 名, 条: 条 });
      }
    }
    return 出;
  }
  function 旧候选(类别, 角色) {
    var 出 = [];
    try {
      var 素 = (typeof window !== 'undefined') ? window.素材登记 : null;
      var 登 = (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO.素材登记 : null;
      if (!素 || typeof 素.筛 !== 'function' || typeof 素.解析用途 !== 'function') return 出;
      var 条 = 素.筛(登, 类别) || [];
      for (var i = 0; i < 条.length; i++) {
        var 解 = 素.解析用途(条[i] && 条[i].用途);
        if (!解) continue;
        if (类别 === '立绘' && 角色 && String(解.角色) !== String(角色)) continue;
        var 值 = (类别 === '立绘') ? 解.表情 : 解.名;
        if (!值) continue;
        出.push({ 值: 值, 显: 值, 条: 条[i] });
      }
    } catch (e) { }
    return 出;
  }
  /* 目标奖励 BGM：优先存媒体条目的 code；没有 code 的旧登记仍按名称候选。 */
  function 奖励BGM选一(键, 当前值) {
    return 素材选一(键, 当前值, 'BGM', '', true);
  }
  function 素材选一(键, 当前值, 类别, 角色, 值优先代码) {
    var 现 = String(当前值 == null ? '' : 当前值).trim();
    读媒体库一次();   /* 媒体库第一次打开时拉一次；失败不在这里反复重试（E-076） */
    var 候 = 媒体候选(类别, 角色).concat(旧候选(类别, 角色));
    if (值优先代码) {
      候 = 候.map(function (x) {
        var 码 = String((x.条 && x.条.code) || '').trim();
        if (!码) return x;
        var 名 = String((x.条 && x.条.名称) || x.值 || '').trim();
        return { 值: 码, 显: 码 + (名 ? ' · ' + 名 : ''), 条: x.条 };
      });
    }
    /* 立绘：素材库里没登记过的标准表情也列出来 —— 否则一个角色常常只剩「平静」一项（用户 2026-10-18） */
    if (类别 === '立绘') {
      var 底表 = ['高兴', '伤心', '微妙', '微笑', '难过', '悲伤', '哭泣', '害羞', '平静', '惊讶', '生气', '无语'];
      for (var bi = 0; bi < 底表.length; bi++) 候.push({ 值: 底表[bi], 显: 底表[bi], 条: null });
    }
    var 见 = {}, 选 = [];
    for (var k = 0; k < 候.length; k++) {
      if (!候[k].值 || 见[候[k].值]) continue;
      见[候[k].值] = true; 选.push(候[k]);
    }
    var 有现 = 现 && !!见[现];
    return '<select data-gfi="' + 逃(键) + '"' + (角色 ? ' title="' + 逃(类别 + '：' + 角色) + '"' : '') + '>' +
      '<option value=""' + (现 ? '' : ' selected') + '>（不选）</option>' +
      选.map(function (x) { return '<option value="' + 逃(x.值) + '"' + (x.值 === 现 ? ' selected' : '') + '>' + 逃(x.显) + '</option>' }).join('') +
      (现 && !有现 ? '<option value="' + 逃(现) + '" selected>' + 逃(现) + '（不在媒体库）</option>' : '') +
      '</select>';
  }
  /* 这一条事件身上要点名的素材（背景 / 立绘表情 / 音乐）—— 从登记表里挑，也能手填 */
  function 画背景行(n) {
    return 行('背景', 素材选一('场景', n.场景 || '', '背景'), '从媒体库「已绑定 + 适用这张卡」的背景里挑（显示 #代号 · 名称，存的是名称，页面据此查图）；旧登记表里的也还在。手填的会留在下拉最后一项。');
  }
  /* manifest 里有立绘、但 n.人物 还没列出来的角色 —— 右栏补一行，
     选一个表情就把他/她加进这条事件（O1：人物为空时立绘下拉根本没法用）。
     返回 [{ 角色, 有现 }]，有现 = 已经在 n.人物 里。 */
  function 补立绘角色(n) {
    var 已 = {};
    (Array.isArray(n.人物) ? n.人物 : []).forEach(function (p) {
      var 角 = (typeof p === 'string') ? p : (p && (p.角色 || p.名字));
      if (角) 已[String(角)] = 1;
    });
    var 出 = [], 见 = {};
    var 候 = 媒体候选('立绘');
    for (var i = 0; i < 候.length; i++) {
      var 角 = String((候[i].条 && 候[i].条.角色) || '');
      if (!角 || 见[角]) continue;
      见[角] = 1;
      if (!已[角]) 出.push({ 角色: 角, 有现: false });
    }
    return 出;
  }
  function 画立绘块(n) {
    var 人 = Array.isArray(n.人物) ? n.人物 : [];
    var 立 = 人.map(function (p, i) {
      if (typeof p === 'string') p = { 角色: p };
      var 角 = (p && (p.角色 || p.名字)) || '';
      var 现 = (p && p.表情) || '平静';
      return 行(角 || '（没人名）', 素材选一('人物.' + i + '.表情', 现, '立绘', 角), '');
    }).join('');
    /* 人物名单里还没有、但媒体库里有立绘的角色：给一行「点选即加入」 */
    var 补 = 补立绘角色(n).map(function (x) {
      return 行(x.角色, 素材选一('人物表情.' + x.角色, '', '立绘', x.角色), '媒体库里有这个角色的立绘；选一个表情就会把它加进这条事件的人物名单。');
    }).join('');
    var 头 = '<div class="st-sub">立绘表情' + 问号('每个角色挑一张立绘（默认「平静」）。人物名单写在事件上，这里挑的是用哪张差分 —— 候选来自媒体库「已绑定 + 适用这张卡」的立绘，显示 #代号 · 表情，存的是表情名（页面 chars[角色].表情 的键）。媒体库里有立绘、人物名单还没有的角色会单独列一行，选表情就加进名单。') + '</div>';
    return 头 + (立 || 补 ? (立 + 补) : '<div class="st-li dim">（这条事件还没写人物 —— 去「制卡」页加，或者让 AI 生成）</div>');
  }
  function 画音乐行(n) {
    return 行('音乐', 素材选一('音乐.bgm', (n.音乐 && n.音乐.bgm) || '', 'BGM'), '这条事件配哪首 BGM（从媒体库已绑定的 BGM 里挑，显示 #代号 · 名称；旧登记表也能选，手填的留在最后一项）。');
  }
  function 画插入行(n) {
    /* 用户 2026-10-19：「插入素材点了怎么全都是跳转？原地插入不行吗？」
       → **原地展开**（不跳页）：类别 / 绑定词条 / 表情 / 名字 / 文件 / 从媒体库选 / 上传并绑定 / ✓ 确定并登记，
         全在这张卡里完成；用的是美化页同一套控件、同一份登记表。
       同一天用户还说「没有意义的、可以不填的都尽量省略」——所以那行长解释收进 title，只留按钮。 */
    var 插开 = !!STORY.插素材开;
    var 插体 = '';
    if (插开) {
      try {
        var 素API4 = (typeof 素材登记API === 'function') ? 素材登记API() : null;
        if (素API4 && typeof 插入素材控件HTML === 'function') 插体 = 插入素材控件HTML(素API4);
        else 插体 = '<div class="st-li dim">素材登记接口还没就绪 —— 先去「美化」页看一眼媒体库，再回来。</div>';
      } catch (eIns) { 插体 = '<div class="st-li dim">插入素材控件没画出来：' + 逃((eIns && eIns.message) || eIns) + '</div>' }
      插体 = '<div class="st-ins-inplace">' + 插体 +
        '<div class="apf-h" id="gal-ins-msg">' + 逃((typeof 美化插入话 !== 'undefined' && 美化插入话) || '选好类别 / 词条，填文件或链接，点「✓ 确定并登记」。') + '</div>' +
        '</div>';
    }
    return 行('新增素材',
      '<button class="run-btn' + (插开 ? '' : ' ghost') + '" data-gfg="插素材折" title="在这里直接插入素材（不跳页）：上传本地文件或填外链 → 登记进媒体库（拿 #代号）→ 绑定到本卡（生成 / 更新「素材词条」，CG 还会自动建 解锁_CG_<名> 变量，并生成对应正则）。和「美化页 / 素材中心」用的是同一份登记表：一处登记或改名，三处一起变。">🖼 ' + (插开 ? '插入素材　▴ 收起' : '＋ 插入素材（整卡共享）') + '</button>' + 插体,
      '');
  }
  function 画素材(n) {
    return 画背景行(n) + 画立绘块(n) + 画音乐行(n) + 画插入行(n);
  }
  function 多行(键, 值, 占位) {
    return '<textarea data-gfi="' + 逃(键) + '" rows="2" placeholder="' + 逃(占位 || '') + '" style="width:100%">' + 逃(值) + '</textarea>';
  }

  /* ---------------- 各块 ---------------- */
  function 画属性(n) {
    var 选 = Array.isArray(n.属性) ? n.属性 : [];
    var 全 = ['里程碑', '错过型', '必发生'];   /* 「可重入」搬去下面的「重复」开关了（老数据照旧认） */
    var 内 = 全.map(function (x) { return 钮((选.indexOf(x) >= 0 ? '✓ ' : '') + x, '属性', x, 选.indexOf(x) >= 0) }).join('');
    /* 用户 2026-10-19 验收：这一排原来挂在 .st-sub 下面、贴着组左边 ——
       和「规模 / 门槛类型」那一列的控件左边缘不在一条线上。改走 行()，进两列网格。 */
    return 行('属性', 内, '里程碑＝这条改变局面；错过型＝不满足条件就永远遇不到；必发生＝剧情一定经过。三者可多选。**「可重入」搬到下面的「重复」开关了** —— 它回答的是「能不能反复发生」，混在属性里看不出来。');
  }
  function 画规模(n) {
    var 有 = ['小', '中', '大'], 现 = n.规模 || '标准';
    /* 用户 2026-10-19：「这个规模又是干啥的？要说清楚效果」
       —— 当时它只有两个作用：兜每章次数的默认值、不参与任何数值。
       用户 2026-10-21：「数值门槛怎么设置事件？联动思维导图」——
       于是 `规模` 多了一个身份：**它就是事件档位**（和《总纲》里
       「特殊事件 小 +3 ／ 中 +5 ／ 大 +8」的小/中/大是同一个东西）。

       程序仍然拿不到「档位」这个东西去算好感 —— 运行时只有变量。
       所以真正生效的写法是：事件在「变量后果」里写 `里程碑_<人物> = 1`（中）/ `2`（大）。
       这里的说明必须把这件事说透，否则作者选了「中」却什么都没发生。 */
    var 内 = 选('规模', ['小', '中', '大', '标准'], 现,
      '两个作用：①「每章最多几次」的默认值（小 2 / 中·大 1 / 标准＝不表态）；' +
      '②**数值门槛的档位** —— 好感 50 要有一次「中」、好感 80 要有一次「大」。' +
      '所以：选「中」的事件，记得在下面的「变量后果」里写 里程碑_<人物> = 1；选「大」写 = 2。' +
      '写「小」等于没发生（不顶门槛）。');
    return 行('规模', 内,
      '每章次数的默认值（写清上限则以上限为准）：小 2 / 中·大 1 / 标准＝不表态。' +
      '**同时是门槛档位**：中事件写 里程碑_<人物> = 1，大事件写 = 2，否则好感会在 50 / 80 卡住。');
  }
  function 画事件现场(n) {
    var 配置 = n.事件现场 || {};
    return 行('实际现场地点', 输('事件现场.地点', 配置.地点 || '', '与舞台地点同名，可留空'),
      '只在指定实际地点投放、开始和完成正式事件。留空不限地点。') +
      行('要求与谁独处', 输('事件现场.独处角色', 配置.独处角色 || '', '正式在场角色名，可留空'),
        '填入后，在场角色名单必须只有此人。留空不限在场名单。');
  }
  function 画门槛(n) {
    var k = n.门槛 || {}, 类 = k.类型 || '无';
    var 型 = ['无', '需变量', '需旗标', '需前置事件'];
    var 内 = 选('门槛类型', 型, 类, '「进不进得来」的条件类型');
    /* **类型这一条也做成一整行**（用户 2026-10-19 验收）：
       原来它是个裸的 flex 容器，下拉条被拉满整行（实测 697px），
       旁边「规模」「可错过性」只有 12em —— 一排控件宽窄不一，看着就不齐。
       套进 行() 之后和别的字段同列同宽。 */
    /* 用户 2026-10-19：三种手段分门别类，每块都写清「效果 / 怎么填 / 联动什么」 */
    var 出 = ['<div class="st-sub">① 门槛 · 进不进得来<i class="st-opp-tag prog">程序判定</i>' + 问号('【效果】条件不满足 → 这个事件进不来（AI 不会把它排进剧情）。' +
      ' 【怎么填】先选类型：需变量＝某个变量达到要求；需旗标＝某个旗标已置位；需前置事件＝必须先发生过某个事件（从下拉选，不用手打标题）。' +
      ' 【联动】变量必须先登记进变量表（否则体检报黄）；填了 EJS 才会编译进卡、AI 每轮都读；前置事件那条要有一条对应连线，体检会检查。') + '</div>',
      行('类型', 内, '「进不进得来」的条件类型：需变量 / 需旗标 / 需前置事件。')];
    /* 用户 2026-10-19 立的规矩：「以后所有必须规范填写的字段一律不许用自由文本框；
       就算给，也必须写明只能怎么填 —— 除非明确标注是给高级制作者用的」。这里照做：
       · 涉及变量 → 只能填变量表里已有的变量名（datalist 下拉 + 写明后果）；
       · 条件说明 → 标「给 AI 看」（程序不解析）；
       · EJS → 标「高级 · 程序读」并给出唯一允许的写法。 */
    /* ============================================================
       用户 2026-10-19：「三种手段都要有，物尽其用；要分门别类、说明效果和怎么填；严禁一锅端。」
       ------------------------------------------------------------
       ① 门槛（进不进得来）—— **程序判定**：变量/旗标/前置事件 → 编译成条件词条；EJS 是高级字段。
       ② 分支（往哪走）—— 连线上的判断类型 / 条件说明 / 不满足；条件不满足就按「不满足」处理。
       ③ 记录（已经发生过）—— 置位旗标：本事件发生时把某个旗标置真，别的门槛/连线就能引用它。
       每一块都写清：效果 / 怎么填 / 联动什么（见各块的问号与下面那行小字）。
       ============================================================ */
    var 变名单2 = (function () {
      var o = [];
      try { ((STORY.变量表 && STORY.变量表.variables) || []).forEach(function (v) { var t = String((v && v.title) || ''); if (t && o.indexOf(t) < 0) o.push(t) }) } catch (eV9) {}
      return o.slice(0, 80);
    })();
    var 旗名单 = 变名单2.filter(function (t) { return t.indexOf('旗') === 0 });
    var 下拉框 = function (id, 单) { return '<datalist id="' + id + '">' + 单.map(function (t) { return '<option value="' + 逃(t) + '"></option>' }).join('') + '</datalist>' };
    if (类 !== '无') {
      if (类 === '需变量') {
        出.push('<div class="st-kv"><span>变量</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
          输('门槛.变量', (k.变量 || []).join ? (k.变量 || []).join('、') : (k.变量 || ''), '从变量表里选（多个用、隔开）').replace('<input', '<input list="st-gate-vars"') + 下拉框('st-gate-vars', 变名单2) +
          '<span class="st-li dim" style="flex:1 1 100%">只能填**变量表里已有的变量名**（下拉最稳，多个用「、」隔开）。手写新名字要先到「变量」页建同名变量，否则体检报黄、编译不认。</span></b></div>');
      }
      if (类 === '需旗标') {
        出.push('<div class="st-kv"><span>旗标</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
          输('门槛.变量', (k.变量 || []).join ? (k.变量 || []).join('、') : (k.变量 || ''), '从变量表里选布尔旗标').replace('<input', '<input list="st-gate-flags"') + 下拉框('st-gate-flags', 旗名单) +
          '<span class="st-li dim" style="flex:1 1 100%">只能是**布尔旗标**：命名约定 旗_<人物>_<事件键>，初值 false；一般由别的事件「置位」（见下面第 ③ 块）。</span></b></div>');
      }
      if (类 === '需前置事件') {
        var 点们 = ((STORY.图 && STORY.图.节点) || []).filter(function (x) { return x && x.id !== n.id });
        出.push('<div class="st-kv"><span>前置事件</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
          '<select class="apf-in" data-gfi="门槛.前置">' + ['<option value="">（选一个必须先发生的事件）</option>'].concat(点们.map(function (x) {
            return '<option value="' + 逃(x.标题) + '"' + ((k.前置 === x.标题) ? ' selected' : '') + '>' + 逃(x.标题) + '</option>';
          })).join('') + '</select>' +
          '<span class="st-li dim" style="flex:1 1 100%">只能选**本图里已有的事件**（不用手打标题）。它等价于「那个事件置位的旗标为真」——体检会检查两者之间有没有连线，缺线会提示补一条「布尔flag」线。</span></b></div>');
      }
      出.push('<div class="st-kv"><span>条件说明<i class="st-opp-tag ai">给 AI 看</i><button type="button" data-st="help-open" aria-label="打开条件说明教程">?</button></span><b style="display:flex;gap:6px;flex-wrap:wrap">' + 输('门槛.说明', k.说明 || '', '用自然语言写给 AI 的条件提示，例如玩家已经找到关键线索') + '</b></div>');
      出.push('<details class="st-adv"><summary>高级：EJS<i class="st-opp-tag prog">程序判定</i><i class="st-opp-tag ai">不填只给 AI 参考</i></summary>' +
        '<div class="st-kv"><span>EJS</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
        输('门槛.ejs', k.ejs || '', '如 getvar("好感度_洛芬") >= 40', '18em') +
        '<span class="st-li dim" style="flex:1 1 100%">**高级字段**：只允许 getvar("变量名") 比较符 字面量；多条件写 (getvar("A") >= 1) && (getvar("B") == true)。禁止裸变量名、函数、||、!。填了＝编译进卡、AI 每轮都读；留空＝不生效。</span></b></div>' +
        /* 一键填：从关系阶段的阶段表与角色清单里取（数据同一份；界面在家「日常模组 → 二、人物与关系」） */
        (function () {
          try {
            var 关 = (typeof window !== 'undefined' && window.关系阶段) ? window.关系阶段 : null;
            if (!关 || !关.阶段表) return '';
            var 表 = 关.阶段表() || [];
            if (!表.length) return '';
            var 角色们 = (关.角色清单 ? 关.角色清单() : []) || [];
            if (!角色们.length) return '';
            return '<div class="st-kv"><span>一键填</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<select class="apf-in" data-rs-gate-role>' + 角色们.map(function (r) { return '<option value="' + 逃(r) + '">' + 逃(r) + '</option>' }).join('') + '</select>' +
              '<select class="apf-in" data-rs-gate-stage">' + (function () {
                var 项们 = [];
                try { 项们 = 关.门槛档选项(角色们[0]) || [] } catch (e0) { 项们 = [] }
                if (!项们.length) 项们 = 表.map(function (s) { return { 名: s.名, 区间: 关.区间文 ? 关.区间文(s) : '' } });
                return 项们.map(function (x) { return '<option value="' + 逃(x.名) + '">' + 逃(x.名) + '（' + 逃(x.区间 || '') + '）</option>' }).join('');
              })() + '</select>' +
              '<button class="rbtn tiny" data-rs-gate-fill="1" title="按「角色 + 阶段」写一条可判定的 EJS（只含 getvar 比较 字面量）填进上面的 EJS 框 —— 用于门槛 / 连线条件">💗 按角色当前阶段填 EJS</button>' +
              '<span class="st-li dim" style="flex:1 1 100%">条件例：' + (typeof EJS接口 !== 'undefined' ? EJS接口.比较('好感度_X', '>= ', 40) : 'getvar("好感度_X") >= 40') + '</span>' +
              '<span class="st-li dim" style="flex:1 1 100%">角色和档位来自「日常模组 → 二、人物与关系」（只对 galgame 卡有；拆了表现子档就是 6~12 档）。换角色会自动换这一位当前的档位。点一下只是**填进上面的框**，存不存还是你说了算。</span></b></div>';
          } catch (e) { return '' }
        })() + '</details>');
    }
    /* ② 分支（连线）：只读列出 + 一键去改，改的入口还是连线对话框（不在这一锅端） */
    var 出线 = ((STORY.图 && STORY.图.连线) || []).filter(function (l) { return String(l.从) === String(n.id) });
    出.push('<div class="st-sub">分支 · 往哪走（连线）' + 问号('这里只列出这个事件的出边，改还是去连线对话框改（保持一套入口）。' +
      ' 效果：条件不满足时按每条的「不满足」处理 —— 隐藏＝这条选项不出现；灰显＝出现但点不了。'
      + ' 怎么填：判断类型（无条件/数值比较/布尔flag/枚举状态…）+ 条件说明（人话，含变量名）+ 不满足；要程序生效就填 EJS。'
      + ' 联动：变量表（涉及变量必须已登记）、条件词条（编译生成）、体检（无条件线但目标门槛依赖置位旗标 → 会提示改成布尔flag）。') + '</div>');
    if (!出线.length) 出.push('<div class="st-li dim">这个事件还没有出边 —— 连一条线才有「往哪走」。</div>');
    else 出线.forEach(function (l) {
      var 到 = '';
      try { var m = (STORY.图.节点 || []).filter(function (x) { return String(x.id) === String(l.到) })[0]; 到 = m ? m.标题 : l.到 } catch (eM) {}
      出.push('<div class="st-li">→ ' + 逃(到) + '　<em>' + 逃(l.判断类型 || '无条件') + '</em>　' + 逃(l.条件说明 || l.条件 || '') +
        (l.ejs ? '　<code>' + 逃(l.ejs) + '</code>' : '　<span class="dim">（没 EJS：只给 AI 参考）</span>') +
        '　不满足＝' + 逃(l.不满足 || '隐藏') +
        '　<button class="rbtn tiny ghost" data-gfg="改线" data-gfv="' + 逃(l.id) + '">改这条线</button></div>');
    });
    /* ③ 记录（置位旗标）：本事件发生 → 把旗标置真，供别人引用 */
    var 置们2 = Array.isArray(n.置位) ? n.置位.slice() : [];
    出.push('<div class="st-sub">记录 · 已经发生过（置位旗标）' + 问号('效果：本事件发生时把某个布尔旗标置成 true —— 别的节点的「门槛 · 需旗标」和连线的「布尔flag」就能引用它，' +
      '玩家走过的路就被记住了。' + ' 怎么填：从下拉里选一个旗标（命名 旗_<人物>_<事件键>）；没有就先点「＋ 用本事件建旗标」，它会按本事件自动起名并登记进变量表。' +
      ' 联动：变量表（自动登记）、体检（引用了旗标却没连线 → 提示补一条「前提」线）、编译（置位写进正文的变量后果行）。') + '</div>');
    if (置们2.length) 出.push('<div class="st-kv"><span>置位</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
      置们2.map(function (f) { return '<button class="st-mini on" data-gfg="置位删" data-gfv="' + 逃(f) + '" title="点一下去掉这个置位">' + 逃(f) + ' ✕</button>' }).join('') + '</b></div>');
    出.push('<div class="st-kv"><span>加一个</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<input class="st-in" list="st-set-flags" data-gfi="置位.新" placeholder="选/填一个旗标名" style="width:16em">' + 下拉框('st-set-flags', 旗名单) +
      '<button class="run-btn ghost" data-gfg="置位加">＋ 置位这个旗标</button>' +
      '<button class="run-btn ghost" data-gfg="置位建旗" title="按本事件自动起一个旗标名（旗_<人物>_<事件键>），登记进变量表并置位">＋ 用本事件建旗标</button>' +
      '<span class="st-li dim" style="flex:1 1 100%">一次事件一般置位 1 个旗标就够；要写进正文的变量后果行（如 旗_X = 1）就别在这里重复。</span></b></div>');
    return 出.join('');
  }
  function 条目名们() {
    var 出 = [];
    try {
      if (typeof CARD !== 'undefined' && CARD.entries && CARD.entries.length) {
        CARD.entries.forEach(function (e) { if (e && e.标题) 出.push(e.标题) });
      }
    } catch (err) {}
    return 出;
  }
  function 画关联(n) {
    var 选 = Array.isArray(n.关联词条) ? n.关联词条 : [];
    var 有 = 条目名们();
    if (!有.length) return 行('关联词条', '<span class="st-li dim">（这个工程还没有词条）</span>', '这条事件牵扯到哪几个词条（人物/地点/物…）。');
    var 头片 = 有.slice(0, 6).map(function (x) { return 钮((选.indexOf(x) >= 0 ? '✓ ' : '') + x, '关联词条', x, 选.indexOf(x) >= 0) }).join('');
  var 余片 = 有.slice(6, 40).map(function (x) { return 钮((选.indexOf(x) >= 0 ? '✓ ' : '') + x, '关联词条', x, 选.indexOf(x) >= 0) }).join('');
  var 内 = 头片 + (余片 ? '<details style="flex-basis:100%;margin-top:2px"><summary style="cursor:pointer;font-size:var(--fs-sm)">还有 ' + (Math.min(40, 有.length) - 6) + ' 个关联（展开）</summary><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">' + 余片 + '</div></details>' : '');
    return 行('关联词条', 内, '这条事件牵扯到哪几个词条（人物/地点/物…），可多选。');
  }
  function 画可错过(n) {
    var 现 = n.可错过 === '错过型' ? '错过型' : '必发生';
    /* 用户 2026-10-19 验收：属性 / 可错过性 / 重复开关 三处要做成同一套胶囊 ——
       原来这里是个下拉，旁边两处是按钮胶囊，一排里两种控件两样大小。 */
    var 内 = ['必发生', '错过型'].map(function (x) { return 钮(x, '可错过', x, 现 === x) }).join('');
    /* 用户 2026-10-19：「这个错过条件只是给 AI 看的？有没有程序化方案？如果只是给 AI 看，就要写清楚」
       —— 事实：错过条件只是**文本字段**，会随 graph.json 一起给 AI（node.可错过条件），
          程序不解析它、不生成任何判定。所以这里明确打上「给 AI 看」标记，并给出程序化替代：
          ① 节点「门槛」的 EJS（变量 + 比较 + 值）→ 编译成条件词条，AI 每轮读得到，是确定判定；
          ② 连线的「判断类型 + 条件说明 + 不满足（隐藏/灰显）」→ 真正的分支控制；
          ③ 想记「已经错过」就建旗标变量 旗_<人物>_<事件键>_错过，之后在门槛里排除。 */
    var 出 = [行('可错过性', 内, '必发生＝剧情一定经过；错过型＝条件不满足就永远遇不到（要写清什么条件）。')];
    /* 用户 2026-10-19：这一格是**文本字段**，只随 graph.json 给 AI 看，程序不解析。
       所以：① 打「给 AI 看」标签（放在 label 里会被 行() 转义成源码 —— 这里手写行，不塞 HTML 进 label）；
             ② 只有选「错过型」时才显示这一格；③ 下面写明三条程序化替代。 */
    if (现 === '错过型') {
      出.push('<div class="st-kv"><span>错过条件<i class="st-opp-tag ai">给 AI 看</i><button type="button" data-st="help-open" aria-label="打开错过条件教程">?</button></span>' +
        '<b style="display:flex;gap:6px;flex-wrap:wrap">' +
        '<input class="st-in" data-gfi="可错过条件" value="' + 逃(n.可错过条件 || '') + '" placeholder="什么条件下就再也遇不到（例如：入镇后第二天还没去茶馆）" style="flex:1 1 18em">' +
        '<span class="st-li dim" style="flex:1 1 100%">这段说明只给 AI 看，程序条件需另行设置。</span></b></div>');
    }
    return 出.join('');
  }
  /* ============================================================
     重复：能不能反复发生（用户第三/第五问）
     ------------------------------------------------------------
     固定接口 重复:{ 可, 上限, 停止:{类型,参数} }；老标记「可重入」＝可重复（不迁移、不报错）。
     写回时只要动了这个开关，就把属性里的老标记一起清掉（免得两处打架）。
     ============================================================ */
  function 画重复(n) {
    var 重 = 取重复性(n);
    var 出 = [];
    出.push('<div class="st-sub">重复' + 问号('这件事能不能反复发生。否＝一次性（一局只结算一次，靠幂等旗标 旗_<人物>_<事件键>，缺了会反复结算）；是＝可重复：上限留空＝不限次数，填了数＝限定次数（计数变量 次数_<事件键> + 门槛「次数_X < 上限」）。还能再加一个停止条件（到第几章 / 某变量 / 某旗标之后不再发生）。**出场档位（常驻 / 关键词 / 按需）不防重复** —— 那只决定什么时候把这条端上桌。') + '</div>');
    出.push('<div class="st-kv"><span>能不能重复</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
      '<button class="run-btn' + (重.可 ? ' ghost' : '') + '" data-gfg="重复可" data-gfv="0">否（一次性）</button>' +
      '<button class="run-btn' + (重.可 ? '' : ' ghost') + '" data-gfg="重复可" data-gfv="1">是</button>' +
      (重.可 ? '<input class="st-in" data-gfi="重复.上限" value="' + 逃((n.重复 && n.重复.上限 != null) ? n.重复.上限 : '') + '" placeholder="上限（留空 = 不限次数）" style="width:11em">' : '') +
      '</b></div>');
    if (重.可 && 重.模式 === '限定') {
      出.push('<div class="st-kv"><span>限次范围</span><b>' + 选('重复.范围', ['每章', '整局'], 重.范围,
        '每章＝进入新章恢复额度；整局＝这一局总共最多这么多次。') + '</b></div>');
      出.push('<div class="st-li dim">玩家影响：每章＝每进新章恢复一次额度；整局＝整局共用同一个次数上限。</div>');
    }
    /* 老标记：**只提示、不静默迁移、不报错** */
    if (Array.isArray(n.属性) && n.属性.indexOf('可重入') >= 0) {
      出.push('<div class="st-li st-li-老标记">属性里还留着老标记「可重入」—— 它等于「可重复」；点一下上面的开关就会把这个老标记清掉。</div>');
    }
    if (重.可) {
      var 停 = (n.重复 && n.重复.停止) || { 类型: '无' };
      var 类型们 = ['无', '第N章', '变量', '旗标'];
      var 名表 = { '无': '不停', '第N章': '到第几章', '变量': '变量到', '旗标': '旗标为真' };
      出.push('<div class="st-kv"><span>停止条件</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
        类型们.map(function (t) {
          return '<button class="run-btn' + ((停.类型 || '无') === t ? '' : ' ghost') + '" data-gfg="停止类型" data-gfv="' + 逃(t) + '">' + 逃(名表[t]) + '</button>';
        }).join('') + '</b></div>');
      var 参 = 停.参数 || {};
      if (停.类型 === '第N章') 出.push('<div class="st-kv"><span>第几章之后</span><b>' + 输('重复.停止.参数.章', 参.章 != null ? 参.章 : '', '例如 3', '5em') + '</b></div>');
/* 停止条件的两个输入都改成「变量表下拉 + 可手写」（详见下面注释） */
      /* 用户 2026-10-19：「这个气质不能说具体某张卡里的，要说清能填什么、能不能随意写、格式是否定死；
         定死的话最好做成下拉条」—— 名字确实是**定死的约定**（旗_<人物>_<事件键>，布尔，初值 false），
         所以这里改成**从变量表里选**（datalist 可下拉、也可手写）：
           · 只能填「变量表里已有的布尔变量」，名字以 旗_ 开头；
           · 手写新名字也行，但要先去「变量」页建同名布尔变量，否则体检报黄、编译不认；
           · 下拉里的候选取自变量表里的 旗_* + 本图各节点推导出的旗标名。 */
      var 旗候选 = (function () {
        var 集 = {}, 出 = [];
        try {
          ((STORY.变量表 && STORY.变量表.variables) || []).forEach(function (v) {
            var t = String((v && v.title) || '');
            if (t && t.indexOf('旗') === 0 && !集[t]) { 集[t] = 1; 出.push(t) }
          });
        } catch (eV) {}
        try {
          ((STORY.图 && STORY.图.节点) || []).forEach(function (nd) {
            var t2 = '';
            try { t2 = 取旗标名(nd) } catch (e2) {}
            if (t2 && !集[t2]) { 集[t2] = 1; 出.push(t2) }
          });
        } catch (eN) {}
        return 出.slice(0, 60);
      })();
      var 变候选 = (function () {
        var 出 = [];
        try { ((STORY.变量表 && STORY.变量表.variables) || []).forEach(function (v) { var t = String((v && v.title) || ''); if (t && 出.indexOf(t) < 0) 出.push(t) }) } catch (eV2) {}
        return 出.slice(0, 80);
      })();
      var 下拉 = function (id, 单) {
        return '<datalist id="' + id + '">' + 单.map(function (t) { return '<option value="' + 逃(t) + '"></option>' }).join('') + '</datalist>';
      };
      if (停.类型 === '变量') 出.push('<div class="st-kv"><span>变量至少到</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
        输('重复.停止.参数.变量', 参.变量 || '', '从变量表里选（或手写）', '9em').replace('<input', '<input list="st-stop-vars"') +
        输('重复.停止.参数.值', 参.值 != null ? 参.值 : '', '到多少', '6em') + 下拉('st-stop-vars', 变候选) +
        '<span class="st-li dim" style="flex:1 1 100%">填**变量表里已有的变量名**（下拉选最稳）；手写新名字要先在「变量」页建同名变量，否则体检报黄。</span></b></div>');
      if (停.类型 === '旗标') 出.push('<div class="st-kv"><span>旗标为真</span><b style="display:flex;gap:6px;flex-wrap:wrap">' +
        输('重复.停止.参数.变量', 参.变量 || '', '从变量表里选布尔旗标（或手写）', '14em').replace('<input', '<input list="st-stop-flags"') +
        下拉('st-stop-flags', 旗候选) +
        '<span class="st-li dim" style="flex:1 1 100%">名字是**定死的约定**：旗_<人物>_<事件键>（布尔，初值 false，除 旗_ 外只用中文/字母/数字/下划线）。' +
        '下拉里是本卡已有的旗标变量 —— 选它最稳；手写新名字也可以，但要先去「变量」页建同名布尔变量（否则编译不认、体检报黄）。</span></b></div>');
    }
    出.push('<div class="st-li dim">卡里会写成：' + 逃(说重复行(n)) + '</div>');
    出.push('<div class="st-li dim">幂等旗标 ' + 逃(取旗标名(n)) + '　·　计数变量 ' + 逃(取次数名(n)) + '</div>');
    return 出.join('');
  }

  /* ============================================================
     **CG 专用口子**（用户特别强调：CG 出现一定要在导图里设专门的口子）
     ------------------------------------------------------------
     ① 独立一行：选择器（素材中心 CG_*，最近登记的排前）+「上传」+「用链接」
     ② 缩略图预览（没有就占位 + 去素材中心补）；空值 = 这个节点没有 CG
     ③ 出现时机：进入节点（默认）/ 剧情中触发 / 结局才出
     ④ 勾了 CG 自动建 解锁_CG_<键>（boolean，初值 false；已存在就跳过并说一声）
     ⑤ 缺素材**走既有判据**：字段仍旧写成 n.cg = {有, 名} ——
        素材登记.节点要的素材() 自己会读它（素材登记.js:495-500），体检的「缺素材」那一路照旧报黄，
        这里**不新写一套**。（素材中心的 CG 键/文件也全部走 window.素材登记 的 API。）
     ============================================================ */
  function CG解锁名(n) {
    var cg = n.cg || {};
    var 键 = String(cg.名 || '').trim() || 取事件键(n);
    return 键 ? ('解锁_CG_' + 键) : '';
  }
  function CG键们() {
    /* 2026-10-19（O1）：媒体库 manifest 已绑定的 CG 优先；旧登记表兜底。
       返回的是「名称」—— graph 的 n.cg.名 和页面 manifest.cg 的键都用它。 */
    读媒体库一次();
    var 出 = [];
    var 候 = 媒体候选('CG').concat(旧候选('CG'));
    for (var i = 0; i < 候.length; i++) if (候[i].值 && 出.indexOf(候[i].值) < 0) 出.push(候[i].值);
    return 出;
  }
  function CG文件(n) {
    var 键 = String((n.cg && n.cg.名) || '').trim();
    if (!键) return '';
    /* manifest 优先：按名称找已绑定的 CG 条目 */
    try {
      var 清 = 媒体清单此刻(), api = 媒体清单API2();
      if (清 && api && Array.isArray(清.条目)) {
        for (var i = 0; i < 清.条目.length; i++) {
          var 条 = 清.条目[i];
          if (!条 || String(条.类别) !== 'CG') continue;
          if (String(条.名称 || '').trim() === 键) return String(条.文件 || '');
        }
      }
    } catch (e) { }
    try {
      var 素 = (typeof window !== 'undefined') ? window.素材登记 : null;
      var 登 = (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO.素材登记 : null;
      if (素 && 素.找) { var 条2 = 素.找(登, 'CG_' + 键); return (条2 && 条2.文件) || '' }
    } catch (e) { }
    return '';
  }
  /* ============================================================
     **节点内「演出」子图**（2026-10-17 晚，用户要求）
     ------------------------------------------------------------
     用户：「右边的详细信息里直接插入 —— 达成/进行这个事件时（或两者都有），
     出现某个 CG、人物立绘更改、BGM、链接展示等；相当于导图内部一个子导图。
     为了不给外面添乱，这些子导图不画在图上，但必须联动设定库/格式/正则/EJS，不能省。」

     所以：演出存在节点自己的 n.演出 数组里（不生成节点），右栏可加/删/改；
     真正进卡靠一段**严格格式的设定库条文**（生成器：演出规定文本()）：
       · 时机「进入节点」→ 要求 AI 在该事件第一屏原样输出 【界面】{JSON}
       · 时机「剧情中」 → 要求 AI 在剧情走到那一点时原样输出
       · 时机「两者」   → 两处都写清
       · 有门槛 → 附 EJS 条件（getvar(...) …），条件不满足就不输出
       · 链接展示这类【界面】块不支持的 → 明确写「需要面板/正则」，不许静默丢
     写进卡：那颗「⬇ 写进设定库」会把条文建/更新成 CARD 里一条固定标题的设定。
     ============================================================ */
  /* 类型顺序 = 下拉顺序（设计 §二.4：先选类型 → 再出现该类型的「已绑定素材」）。
     「链接展示」是旧键，照认（不改盘）；新写入统一用「链接」。
     类别 → 媒体类别的映射与校验在 演出素材.js（那边是纯函数，测试直接调）。 */
  var 演出类表 = [
    { 键: 'CG',    说明: '换一张 CG（【界面】{"cg":"键"}）', 素材: 'CG', 字段: 'cg' },
    { 键: '背景',  说明: '换背景（【界面】{"场景":"名"}）', 素材: '背景', 字段: '场景' },
    { 键: '立绘',  说明: '换立绘/表情（【界面】{"立绘":"角色","表情":"…"}）', 素材: '立绘', 字段: '立绘' },
    { 键: 'BGM',   说明: '换 BGM（【界面】{"bgm":"名"}）', 素材: 'BGM', 字段: 'bgm' },
    { 键: '环境音', 说明: '环境音（【界面】{"ambient":"名"}）', 素材: '环境音', 字段: 'ambient' },
    { 键: '音效',  说明: '音效（【界面】{"sfx":"名"}）', 素材: '音效', 字段: 'sfx' },
    { 键: '视频',  说明: '放视频（【界面】{"视频":"名"}）', 素材: '视频', 字段: '视频' },
    { 键: '链接',  说明: '点开看链接/网页 —— 【界面】块不支持，需要面板或正则', 素材: '', 字段: '' }
  ];
  function 规整演出类型(键) {
    var s = String(键 == null ? '' : 键);
    return s === '链接展示' ? '链接' : s;
  }
  function 演出类(键) {
    var s = 规整演出类型(键);
    for (var i = 0; i < 演出类表.length; i++) if (演出类表[i].键 === s) return 演出类表[i];
    return 演出类表[0];
  }
  function 素模块() { return (typeof window !== 'undefined' && window.演出素材) ? window.演出素材 : null }
  /* 媒体库还没读出来时**只自动读一次**（E-076：失败过就等作者点「重新读」，别在渲染里反复重试）。
     测试 / 离线打开（file:）一律不读 —— 那边的 fetch 会直接 reject。 */
  function 读媒体库一次() {
    try {
      if (typeof location !== 'undefined' && String(location.protocol).indexOf('http') !== 0) return;
      var 库 = (typeof window !== 'undefined') ? window.媒体库 : null;
      if (!库 || 库.清单 || 库.读中 || 库.已试) return;
      if (typeof 媒体库读 === 'function') 媒体库读();
    } catch (e) {}
  }
  function 演出列表(n) { return Array.isArray(n && n.演出) ? n.演出 : []; }
  /* 一条演出行的「已绑定素材」下拉：只列这个类型下、已经绑定过的条目。
     当前值不在候选里（没绑定 / 类型不符 / 已删）也摆一项并说明原因 —— 别把人写的东西吞掉。 */
  function 素材下拉(键, 类键, 当前码) {
    var 素 = 素模块();
    var 清 = 素 ? 素.清单() : null;
    var 候 = 素 ? 素.候选(清, 类键) : [];
    var 现 = String(当前码 || '').toUpperCase();
    var 有现 = false, 选 = [];
    for (var i = 0; i < 候.length; i++) {
      var 条 = 候[i], 码 = String(条.code || '');
      if (!码) continue;
      if (码 === 现) 有现 = true;
      选.push('<option value="' + 逃(码) + '"' + (码 === 现 ? ' selected' : '') + '>' + 逃(码 + ' · ' + (素 ? 素.显示名(条) : (条.名称 || ''))) + '</option>');
    }
    var 额外 = '';
    if (现 && !有现) {
      var 判 = 素 ? 素.校验(类键, 清, 现) : null;
      额外 = '<option value="' + 逃(现) + '" selected>' + 逃(现) + '（' + 逃(判 && 判.错误 ? 判.错误 : '不在已绑定列表里') + '）</option>';
    }
    var 空句 = 现 || 候.length ? '（不选）' : '（还没绑定素材 · 去素材库绑）';
    return '<select data-gfi="' + 逃(键) + '" class="apf-in st-yc-asset" title="已绑定素材（只列已绑定的；未绑定的不会生成正则）">' +
      '<option value=""' + (现 ? '' : ' selected') + '>' + 逃(空句) + '</option>' + 选.join('') + 额外 + '</select>';
  }
  /* 缩略图 / 播放器：选完素材当场能看见（图片直接显示；音频/视频给原生控件；链接给一条可点文字） */
  function 素材预览(条) {
    var 素 = 素模块();
    if (!条 || !素) return '';
    var p = 素.预览(条);
    if (!p || !p.源) return '';
    var 址 = (typeof mediaSrc === 'function') ? mediaSrc(p.源) : p.源;
    if (p.种 === 'link') return '<a href="' + 逃(址) + '" target="_blank" rel="noreferrer" style="font-size:var(--fs-sm);color:var(--accent,#c07a2f)">🔗 ' + 逃(p.名 || 址) + '（点开看）</a>';
    if (p.种 === 'img') return '<img src="' + 逃(址) + '" alt="" style="height:56px;width:auto;max-width:12em;object-fit:cover;border-radius:10px;border:1px solid var(--line);vertical-align:middle">';
    if (p.种 === 'video') return '<video src="' + 逃(址) + '" controls preload="metadata" style="height:56px;max-width:18em;border-radius:10px;border:1px solid var(--line);vertical-align:middle"></video>';
    return '<audio src="' + 逃(址) + '" controls preload="none" style="height:34px;max-width:18em;vertical-align:middle"></audio>';
  }
  function 画演出(n) {
    var 列 = 演出列表(n);
    var 素 = 素模块();
    var 清 = 素 ? 素.清单() : null;
    读媒体库一次();
    var 出 = ['<div class="st-sub">节点内演出（子图，不画在图上）' + 问号('这些是「这个事件里会发生的小演出」：进 CG、换立绘、切 BGM、放视频……'
      + ' 它们不生成节点、不占外面的版面，但会写成一条严格格式的设定库条文（告诉 AI 在什么时机原样输出【界面】块），'
      + ' 并自动把「say 对话协议 + 立绘映射」写进设定库的格式规定词条。'
      + ' 先选类型，再选这个类型下「已绑定素材」；只列已绑定的 —— 没绑定的不会生成正则，玩家会看到代号本身。'
      + ' 时机「进入节点」= 这个事件第一屏就出；「剧情中」= 演到那一点才出；「两者」= 都写。'
      + ' 链接展示【界面】块不支持，会明确标成「需要面板/正则」，不会静默丢。') + '</div>'];
    if (!列.length) 出.push('<div class="st-li dim">还没有演出 —— 点下面「＋ 加一条演出」。</div>');
    /* 用户 2026-10-19：灰/空的时候要给说明，别让人对着空下拉不知道去哪 */
    try {
      var 冻0 = (typeof 制作区 !== 'undefined' && 制作区 && typeof 制作区.冻结原因 === 'function') ? 制作区.冻结原因() : '';
      if (冻0) 出.push('<div class="st-li" style="color:#8a5a22">⚠ 素材绑定冻结：' + 逃(冻0) + ' —— 先定制作模板，再去媒体库绑定素材；这里下拉暂时是空的。</div>');
    } catch (eF0) {}
    if (素 && !清) 出.push('<div class="st-li dim">媒体库还没读出来 —— 先去美化页「媒体库 → 重新读」，这里才能选素材。</div>');
    列.forEach(function (x, i) {
      var 类键 = 规整演出类型(x.类型);
      var 类 = 演出类(类键);
      var 码 = String(x.素材 || '').trim();
      var 判 = (素 && 码) ? 素.校验(类键, 清, 码) : null;
      var 类型选 = '<select data-gfi="演出.' + i + '.类型" title="演出类型（先选它，再选素材）" class="apf-in st-yc-type">' +
        演出类表.map(function (c) { return '<option value="' + 逃(c.键) + '"' + (c.键 === 类键 ? ' selected' : '') + '>' + 逃(c.键) + '</option>' }).join('') + '</select>';
      var 值的控件 = '';
      /* 用户 2026-10-19：「这个手填值（旧数据）是干什么的？」——
         它是**早期版本留下的自由文本**：不生成正则、不进卡、玩家看不到。
         现在只在这条演出确实带着旧值时才画出来，并且把「想生效该怎么做」写在旁边；
         空的时候不显示（少一个看不懂的框）。 */
      var 旧值框 = function (宽, 例) {
        var 有旧 = !!String(x.值 || '').trim();
        if (!有旧) return '';
        return 输('演出.' + i + '.值', x.值 || '', 例, 宽) +
          '<span class="st-li dim st-oldval-note" title="旧数据：导出不会带它、玩家看不到。想生效请在上面选一条「已绑定素材」——那才会自动生成正则。">⚠ 旧数据，不生效（想生效 → 上面选一条已绑定素材）</span>';
      };
      if (类键 === '链接') {
        /* 链接演出只认链接型素材；手填 URL 只当旧数据保留 */
        值的控件 = 素材下拉('演出.' + i + '.素材', '链接', 码);
        if (!码) 值的控件 += 旧值框('16em', '旧的手填链接');
      } else if (类.素材) {
        值的控件 = 素材下拉('演出.' + i + '.素材', 类键, 码);
        if (!码) 值的控件 += 旧值框('14em', '旧的手填值');
      } else {
        值的控件 = 输('演出.' + i + '.值', x.值 || '', '名字', '10em');
      }
      var 预 = '';
      if (判 && 判.ok) 预 = 素材预览(判.条);
      else if (!码 && x.值) 预 = '<span class="st-li dim">旧值：' + 逃(x.值) + '（没有代号，导出不会带素材）</span>';
      var 坏 = '';
      if (判 && !判.ok) 坏 = '<div class="st-li" class="st-li st-row-note" style="color:#c0442f">⚠ ' + 逃(判.错误) + '</div>';
      else if (!码 && 类.素材) 坏 = '<div class="st-li dim st-row-note">还没选素材 —— 从上面的「已绑定素材」里挑一条。</div>';
      出.push('<div class="st-kv" data-演出行="' + i + '"><span>' + (i + 1) + '</span><b>' +
        类型选 + 值的控件 + 预 +
        '<select data-gfi="演出.' + i + '.时机" title="什么时候出" class="apf-in st-yc-when">' + ['进入节点', '剧情中', '两者'].map(function (t) { return '<option' + ((x.时机 || '进入节点') === t ? ' selected' : '') + '>' + t + '</option>' }).join('') + '</select>' +
        输类('演出.' + i + '.说明', x.说明 || '', '一句触发说明（比如：说到旧照片时）', 'st-yc-note') +
        '<button class="run-btn ghost st-del" data-gfa="演出del" data-i="' + i + '" title="删掉这条演出">×</button>' +
        '</b></div>');
      出.push('<div class="st-li dim st-row-note">' + 逃(类.说明) + (类键 === '链接' ? '（会标成「需要面板/正则」）' : '')
        + (判 && 判.ok && 码 ? ('　·　素材 ' + 逃(码)) : '') + '</div>');
      出.push(坏);
    });
    var 格式态 = (素 && 素.落库状态) ? 素.落库状态() : '';
    出.push('<div class="st-acts"><button class="run-btn ghost" data-gfa="演出add">＋ 加一条演出</button>' +
      '<button class="run-btn" data-gfa="演出落库" title="点一下＝保存：把导图里所有节点的演出写成一条严格格式的「设定库」条文（建/更新固定标题那一条）。写了才会进卡、AI 才看得到">💾 点击保存（写入设定库）</button>' +
      '<span class="st-li dim">' + (演出落库状态()) + '</span></div>');
    if (格式态) 出.push('<div class="st-li dim">格式词条：' + 逃(格式态) + '</div>');
    return 出.join('');
  }
  /* ============================================================
     **演出 → 格式词条：自动写（插入 / 更新演出之后）**
     ------------------------------------------------------------
     只在真工作台里落盘（STORE.live）。测试 / 离线不写 —— 免得夹具卡被自动建词条污染。
     700ms 防抖：连续改类型 / 值时只写一次。
     ============================================================ */
  var 演出格式钟 = null;
  function 自动写演出格式(立刻) {
    try {
      if (typeof STORE === 'undefined' || !STORE || !STORE.live) return;
      var 素 = 素模块();
      if (!素 || typeof 素.同步 !== 'function') return;
      if (演出格式钟) { clearTimeout(演出格式钟); 演出格式钟 = null; }
      var 跑 = function () {
        演出格式钟 = null;
        try {
          素.同步().then(function (报) {
            if (报 && 报.错误 && 报.错误.length) { STORY.提示 = '格式词条：' + 报.错误.join('；'); 重画(); }
          }).catch(function () {});
        } catch (e) {}
      };
      if (立刻) 跑(); else 演出格式钟 = setTimeout(跑, 700);
    } catch (e) {}
  }

  /* ============================================================
     **演出规定文本（纯函数）**：严格格式，一条设定库条文吃下所有节点的演出。
     ============================================================ */
  var 演出条文标题 = '演出与界面规定（导图自动生成）';
  function 演出规定文本(图) {
    var 节点们 = (图 && 图.节点) || [];
    var 有演出的 = 节点们.filter(function (n) { return n && 演出列表(n).length; });
    var 有入队的 = 节点们.filter(function (n) { return 入队开(n) });
    if (!有演出的.length && !有入队的.length) return '';
    var L = [];
    L.push('## 演出与界面规定（导图自动生成 · 不要手改这一条）');
    L.push('');
    if (有演出的.length) {
      L.push('这一条由「思维导图 → 节点 → 节点内演出」自动生成，**只做一件事**：告诉你在什么时机原样输出 `【界面】{JSON}`。');
      L.push('硬规矩：只输出下文逐字给出的那一行；JSON 只能是合法 JSON；不要在正文里解释这些行；不要改键名。');
      L.push('');
      有演出的.forEach(function (n, k) {
        var 列 = 演出列表(n);
        L.push('### ' + (k + 1) + '. ' + String(n.标题 || n.id || '未命名事件'));
        var 门槛 = (n.门槛 && (n.门槛.说明 || (Array.isArray(n.门槛.变量) ? n.门槛.变量.join(' 且 ') : n.门槛.变量))) || '';
        if (门槛) L.push('条件（条件不满足就整段不输出）：' + String(门槛));
        if (n.门槛 && n.门槛.ejs) L.push('条件（EJS）：`' + String(n.门槛.ejs) + '`');
        列.forEach(function (x, i) {
          var 类 = 演出类(x.类型);
          var 值 = String(x.值 || x.素材 || '').trim();
          var 说明 = String(x.说明 || '').trim();
          var 时机 = x.时机 || '进入节点';
          var 码注 = x.素材 ? ('　（素材 ' + String(x.素材) + '）') : '';
          if (!值) { L.push('- ⚠ 第 ' + (i + 1) + ' 条演出没选素材 / 没填值（' + 类.键 + '）—— 导图里补上，否则这条不生效。'); return }
          if (规整演出类型(x.类型) === '链接') {
            L.push('- ' + 时机 + '：**链接展示不能用【界面】块**（页面不支持）。做法：把链接做成一个面板「链接按钮」或一条围栏正则，或用「界面块」里已有字段替代。链接：' + 值 + 码注);
            return;
          }
          var 块 = {};
          if (规整演出类型(x.类型) === '立绘') {
            var 解 = (typeof 素材登记 !== 'undefined' && 素材登记 && 素材登记.解析用途) ? 素材登记.解析用途(值) : null;
            块['立绘'] = 解 ? 解.角色 : 值;
            if (解) 块['表情'] = 解.表情;
            块['位置'] = '中';
          } else 块[类.字段] = 值;
          var 行 = '【界面】' + JSON.stringify(块);
          if (时机 === '进入节点') L.push('- 这个事件的**第一屏**，原样输出：`' + 行 + '`' + (说明 ? '（' + 说明 + '）' : '') + 码注);
          else if (时机 === '剧情中') L.push('- 剧情走到这里时' + (说明 ? '（' + 说明 + '）' : '') + '，原样输出：`' + 行 + '`' + 码注);
          else L.push('- **两者都算**：第一屏原样输出一次；剧情走到这里时（' + (说明 || '见正文') + '）再输出一次：`' + 行 + '`' + 码注);
        });
        L.push('');
      });
    }
    /* 入队事件并进同一条条文（不新开通道）—— 没入队节点的卡到这里一个字都不多 */
    if (有入队的.length) {
      L.push(入队规定文本(图));
      L.push('');
    }
    L.push('—— 以上由制卡器自动生成。改了导图里的演出' + (有入队的.length ? ' / 入队事件' : '') + '之后，回「写进设定库」更新这一条。');
    return L.join(String.fromCharCode(10));
  }
  function 演出落库状态() {
    try {
      if (typeof CARD === 'undefined' || !CARD.entries) return '';
      var 有 = CARD.entries.filter(function (e) { return e && e.title === 演出条文标题; })[0];
      if (!有) return '还没保存（未写入设定库）';
      var 最新 = 演出规定文本(STORY.图);
      return String(有.body || '') === 最新 ? '✓ 设定库里是最新的' : '设定库里那条不是最新的 —— 点「写进设定库」更新';
    } catch (e) { return '' }
  }
  function 写演出进设定库(然后) {
    var 文 = 演出规定文本(STORY.图);
    var 完 = function (话) { if (然后) 然后(话); };
    /* 条文和格式词条是两件事：写条文时顺手把 say 协议 / 立绘映射也同步进格式词条（同一个动作起来的，别让作者点两次） */
    自动写演出格式(true);
    if (!文) { STORY.提示 = '还没有演出要写'; renderStorymap(); 完('还没有演出要写'); return }
    try {
      if (typeof CARD === 'undefined' || !CARD.entries) { 完('卡还没载入'); return }
      var 有 = CARD.entries.filter(function (e) { return e && e.title === 演出条文标题 })[0];
      if (有) {
        if (String(有.body || '') === 文) { STORY.提示 = '设定库那条已经是最新的了'; renderStorymap(); 完('已经是最新的'); return }
        if (typeof STORE !== 'undefined' && STORE.save) STORE.save(有.short, { body: 文 });
        有.body = 文;
        STORY.提示 = '已更新设定库条文「' + 演出条文标题 + '」';
        renderStorymap(); 完('已更新');
        return;
      }
      if (typeof STORE === 'undefined' || !STORE.create) { 完('存不了（离线）'); return }
      STORE.create('concept', 'code', {
        title: 演出条文标题,
        digest: '导图节点内演出的【界面】指令（自动生成，别手改）',
        body: 文,
        flags: ['always', 'public'],
        importance: 5,
        aliases: []
      }, true).then(function () { STORY.提示 = '已写进设定库：' + 演出条文标题; renderStorymap(); 完('已新建') })
        .catch(function (e) { STORY.提示 = '写设定库没成：' + ((e && e.message) || e); renderStorymap(); 完('失败') });
    } catch (e) { STORY.提示 = '写设定库出错：' + ((e && e.message) || e); renderStorymap(); 完('出错') }
  }
  /* 测试与其它模块要直接调这几个（文件是 IIFE，顶格写会被「顶格函数必须全局」那条测试抓到） */
  try {
    if (typeof window !== 'undefined') {
      window.演出类表 = 演出类表;
      window.演出类 = 演出类;
      window.演出列表 = 演出列表;
      window.画演出 = 画演出;
      window.演出规定文本 = 演出规定文本;
      window.演出条文标题 = 演出条文标题;
      window.演出落库状态 = 演出落库状态;
      window.写演出进设定库 = 写演出进设定库;
    }
  } catch (e) {}

  /* ============================================================
     **入队事件（B52-5 的最后一步）**：节点上设「谁 / 什么条件 / 绑不绑主线」
     ------------------------------------------------------------
     作者原话：「我们制作插件的，要引导到思维导图那里，让玩家创建一个入队事件，
     然后让制卡者可以选择绑定或者不绑定主线，并给出入队的条件。」

     存在节点自己身上（n.入队），形状：
       { 开: true, 人物: '林玥',
         条件: { 类型: '好感'|'旗标'|'物品', 名: '…', 值: 60 },
         绑主线: true }
       · 人物 = **名字**（从设定库人物条目里选，去掉「人物·」前缀）——
         手打错一个字就永远不触发，而且一句错都不报；
       · 好感型的变量名固定 好感度_<名字>，作者不用起名（两边对不上的坑）；
       · 绑主线 = 只在这个事件里算；不绑 = 主线/支线里条件满足都算。

     进卡只走现成的一条通道：并进「演出规定文本」→ 点「写进设定库」
     （和节点内演出同一条条文，flags always/public，AI 每轮读得到），
     AI 走到这里、条件满足时自己演 `@@J 名字@@`。**页面上不做判定。**
     入队判定() 只给面板做「按变量表现值会不会触发」的预览。
     ============================================================ */
  var 入队条件类型 = ['好感', '旗标', '物品'];
  function 名字尾(题) { return String(题 == null ? '' : 题).split(/[·・]/).pop().trim() }
  function 入队开(n) { return !!(n && n.入队 && n.入队.开 === true) }
  function 规整入队(x) {
    var o = (x && typeof x === 'object') ? x : {};
    var 条 = (o.条件 && typeof o.条件 === 'object') ? o.条件 : {};
    var 型 = 入队条件类型.indexOf(String(条.类型 || '')) >= 0 ? String(条.类型) : '好感';
    var 原 = 条.值;
    var 值 = (原 === null || 原 === undefined || String(原).trim() === '') ? null : Number(原);
    return {
      开: o.开 === true,
      人物: 名字尾(o.人物),
      条件: { 类型: 型, 名: String(条.名 == null ? '' : 条.名).trim(), 值: 值 },
      绑主线: o.绑主线 === true
    };
  }
  /* 设定库里的人物 / 关键道具 —— 只能从这儿选。板块 entity + 子板块 person_* / item_*。 */
  function 条目候选(前缀) {
    var 出 = [];
    try {
      var 们 = (typeof CARD !== 'undefined' && CARD.entries) ? CARD.entries : [];
      们.forEach(function (e) {
        if (!e || String(e.board || '') !== 'entity') return;
        if (String(e.sub || '').indexOf(前缀) !== 0) return;
        var 名 = 名字尾(e.title);
        if (名 && 出.indexOf(名) < 0) 出.push(名);
      });
    } catch (e) {}
    return 出;
  }
  function 人物候选() { return 条目候选('person_') }
  function 物品候选() { return 条目候选('item_') }
  function 旗标候选() {
    var 出 = [];
    try {
      ((STORY.变量表 && STORY.变量表.variables) || []).forEach(function (v) {
        var t = String((v && v.title) || '');
        if (t.indexOf('旗_') === 0 && 出.indexOf(t) < 0) 出.push(t);
      });
    } catch (e) {}
    return 出;
  }
  /* 好感型的变量名是算出来的，不存 —— 存了就会在改人物之后对不上。 */
  function 入队变量名(y) {
    var 规 = 规整入队(y);
    if (规.条件.类型 === '好感') return '好感度_' + 规.人物;
    /* 物品：卡里没有统一约定（查过变量接口的前缀表，没有 物品_ 这一条）——
       所以按 物品_<名字> 认，判定时再兼容几种常见写法。 */
    if (规.条件.类型 === '物品') return '物品_' + 名字尾(规.条件.名);
    return 规.条件.名;
  }
  function 校验入队(x) {
    var y = 规整入队(x), 问题 = [];
    if (!y.人物) 问题.push('还没选谁入队 —— 从设定库里选一个人物（这里不许手打名字）');
    if (y.条件.类型 === '好感') {
      if (y.条件.值 === null) 问题.push('好感要到多少还没填');
      else if (!isFinite(y.条件.值)) 问题.push('好感那条只能填数字（现在填的不是数字）');
      else if (y.条件.值 < 0 || y.条件.值 > 100) 问题.push('好感只能是 0~100 的数字（现在填的是 ' + y.条件.值 + '）');
      else if (Math.round(y.条件.值) !== y.条件.值) 问题.push('好感要填整数（现在填的是 ' + y.条件.值 + '）');
    } else if (y.条件.类型 === '旗标') {
      if (!y.条件.名) 问题.push('还没选是哪个旗标（从变量表的 旗_… 里选）');
      else if (y.条件.名.indexOf('旗_') !== 0) 问题.push('旗标只能选「旗_」开头的布尔变量（现在写的是 ' + y.条件.名 + '）');
    } else {
      if (!y.条件.名) 问题.push('还没选是哪件物品（从设定库的关键道具里选）');
    }
    return { ok: 问题.length === 0, 问题: 问题 };
  }
  /* 走到这个节点时到底会不会触发（纯函数，面板用它做预览；出卡不靠它判定） */
  function 入队判定(n, 环境) {
    if (!n || !n.入队 || !入队开(n)) return { 触发: false, 原因: '这个节点不是入队事件（没开「是」）' };
    var y = 规整入队(n.入队), 验 = 校验入队(y);
    var 题 = String(n.标题 || n.id || '这个事件');
    if (!验.ok) return { 触发: false, 原因: '条件还没填全：' + 验.问题[0] };
    var 环 = 环境 || {}, 变 = 环.变量 || {};
    if (y.绑主线 && String(环.走到 == null ? '' : 环.走到) !== String(n.id)) {
      return { 触发: false, 原因: '绑了主线：只有走到「' + 题 + '」才算（现在在别的事件里）' };
    }
    var 名 = 入队变量名(y);
    var 有这条 = Object.prototype.hasOwnProperty.call(变, 名);
    if (y.条件.类型 === '好感') {
      var 现 = 有这条 ? Number(变[名]) : 0;
      if (!isFinite(现)) 现 = 0;
      if (!(现 >= y.条件.值)) {
        return {
          触发: false,
          原因: 名 + ' 现在是 ' + 现 + '，还没到 ' + y.条件.值 + (有这条 ? '' : '（变量表里还没登记这个变量，按 0 算）')
        };
      }
      return { 触发: true, 原因: 名 + ' 现在是 ' + 现 + '，已经到 ' + y.条件.值 };
    }
    if (y.条件.类型 === '旗标') {
      if (变[名] !== true) return { 触发: false, 原因: 名 + ' 还没置位（那件事还没发生）' };
      return { 触发: true, 原因: 名 + ' 已经置位' };
    }
    /* 物品没有统一命名约定（变量接口里没有 物品_ 前缀），所以几种常见写法都认：
       物品_旧钥匙 / 物品·旧钥匙 / 旧钥匙 —— 认不出就明说「还没有这件东西」，不静默。 */
    var 尾 = 名字尾(y.条件.名);
    var 候们 = [名, y.条件.名, 尾, '物品·' + 尾];
    var 有物 = false;
    for (var ci = 0; ci < 候们.length; ci++) {
      var c = 候们[ci];
      if (!c) continue;
      if (变[c] === true || Number(变[c]) >= 1 || (环.物品 || []).indexOf(c) >= 0) { 有物 = true; break }
    }
    if (!有物) return { 触发: false, 原因: '卡里还没有「' + 尾 + '」这件东西（认 物品_' + 尾 + ' 为真 / 数量 ≥ 1）' };
    return { 触发: true, 原因: '卡里已经有「' + 尾 + '」' };
  }
  /* 条文：写进设定库那一节（和节点内演出同一条） */
  function 入队规定文本(图) {
    var 节 = ((图 && 图.节点) || []).filter(function (n) { return 入队开(n) });
    if (!节.length) return '';
    var L = [];
    L.push('## 入队事件（导图自动生成 · 这一节也是制卡器写的，别手改）');
    L.push('');
    L.push('下面每个人「什么条件下可以加入队伍」。条件没满足就一个字都别提入队；满足了就按每条写的方式，让她自己开口。');
    L.push('');
    节.forEach(function (n, k) {
      var y = 规整入队(n.入队), 验 = 校验入队(y);
      L.push('### ' + (k + 1) + '. ' + String(n.标题 || n.id || '未命名事件') + '（' + (y.人物 || '没选人') + '）');
      if (!验.ok) {
        L.push('- ⚠ 这条还没填好：' + 验.问题.join('；') + ' —— 去导图补上，这一条先不要执行。');
        L.push('');
        return;
      }
      if (y.条件.类型 === '好感') L.push('- 条件（程序写在变量里）：' + 入队变量名(y) + ' ≥ ' + y.条件.值);
      else if (y.条件.类型 === '旗标') L.push('- 条件（程序写在变量里）：' + 入队变量名(y) + ' 为 true（那件事真的发生过）');
      else L.push('- 条件（程序写在变量里）：卡里已经有「' + 名字尾(y.条件.名) + '」这件东西（' + 入队变量名(y) + ' 为真，或数量 ≥ 1）');
      if (y.绑主线) L.push('- 什么时候算：**只在这个事件里算**（绑了主线）。别的支线或路过的事件里，不要让她入队。');
      else L.push('- 什么时候算：不限事件（没绑主线）—— 主线或支线里，只要上面条件满足都可以发生。');
      L.push('- 条件满足：让' + y.人物 + '自己开口答应跟你走，并在同一条正文里写 `@@J ' + y.人物 + '@@`（一行，只写一次）。');
      L.push('- 条件不满足：不要提「入队 / 加入队伍」这件事，也不要输出 `@@J ...@@`；等条件满足的那一轮再写。');
      L.push('');
    });
    return L.join(String.fromCharCode(10)).replace(/\s+$/, '');
  }
  /* 按变量表的「初值」造一份环境 —— 只用来预览「现在会不会触发」 */
  function 入队现环境(n) {
    var 变 = {};
    try {
      ((STORY.变量表 && STORY.变量表.variables) || []).forEach(function (v) {
        if (!v || !v.title) return;
        变[String(v.title)] = (v.defaultValue === undefined ? 0 : v.defaultValue);
      });
    } catch (e) {}
    return { 走到: (n && n.id) || '', 变量: 变, 物品: [] };
  }
  /* 带空选项的下拉：空选项写 value=""（选它 = 没选），**不写文字当值** ——
     选() 是按 option 文本当值的，空标签会变成「选了一个空白」，改名还会对不上。 */
  function 值下拉(键, 值们, 现, 空句) {
    var 有现 = 现 && 值们.indexOf(现) >= 0;
    return '<select class="apf-in" data-gfi="' + 逃(键) + '">' +
      '<option value=""' + (现 ? '' : ' selected') + '>' + 逃(空句) + '</option>' +
      值们.map(function (x) { return '<option value="' + 逃(x) + '"' + (x === 现 ? ' selected' : '') + '>' + 逃(x) + '</option>' }).join('') +
      (现 && !有现 ? '<option value="' + 逃(现) + '" selected>' + 逃(现) + '（这一条现在不在名单里）</option>' : '') +
      '</select>';
  }
  function 画入队(n) {
    var y = 规整入队(n && n.入队);
    var 出 = [];
    /* 作者要的三件事：用在什么地方 / 怎么改 / 改了影响什么 —— 人话，不放术语 */
    var 说明 = '用在什么地方：这个事件里，谁会在满足条件时加入队伍。出卡后是 AI 走到这里、条件满足了，才会让她自己开口说要跟你走。<br>' +
      '怎么改：下面三个下拉选完就自动存进导图；要真进卡，先点本窗口「✓ 确定修改」，再点下面这个「写进设定库」（入队规定和演出规定是同一条条文，点一次一起更新）。<br>' +
      '改了影响什么：只影响这一个事件，别的事件一个字都不变；选「不是」= 这里完全不管入队（没有这个字段的老卡，行为一点不变）。';
    出.push('<div class="st-li">' + 说明 + '</div>');
    出.push(行('是不是入队事件', 选('入队.开', ['不是', '是'], y.开 ? '是' : '不是', '选「是」才会往下问谁、什么条件、绑不绑主线'),
      '只有选「是」，这个节点才会写进入队规定。'));
    if (!y.开) return 出.join('');

    /* ① 谁入队 —— 只能从设定库选 */
    var 人们 = 人物候选();
    var 人控 = '<select class="apf-in" data-gfi="入队.人物" title="从设定库里选一个人物（不能手打名字）">' +
      '<option value=""' + (y.人物 ? '' : ' selected') + '>' + (人们.length ? '（选一个人物）' : '（设定库里还没有人物）') + '</option>' +
      人们.map(function (x) { return '<option value="' + 逃(x) + '"' + (x === y.人物 ? ' selected' : '') + '>' + 逃(x) + '</option>' }).join('') +
      (y.人物 && 人们.indexOf(y.人物) < 0 ? '<option value="' + 逃(y.人物) + '" selected>' + 逃(y.人物) + '（设定库里没有这个名字）</option>' : '') +
      '</select>';
    出.push(行('谁入队', 人控, '只能从设定库里选，不手打 —— 名字差一个字，这个入队就永远不会发生，而且一句错都不报。'));
    if (!人们.length) 出.push('<div class="st-li" style="color:#8a5a22">设定库里还没有人物条目：先去「设定库」新建一条（板块选人物），这里才有得选。现在这一格改不了。</div>');
    else if (y.人物 && 人们.indexOf(y.人物) < 0) 出.push('<div class="st-li" style="color:#c0442f">设定库里已经没有「' + 逃(y.人物) + '」这个名字了（可能改名或删了）—— 从上面重选一个，否则这个入队永远不会触发。</div>');

    /* ② 条件 —— 三选一，数字有范围 */
    var 类 = y.条件.类型;
    出.push(行('入队条件', 选('入队.条件.类型', 入队条件类型, 类, '好感到多少 / 某个旗标 / 某件物品 —— 三选一'), '条件是「程序写在变量里」的：这里选的会写成一句话给 AI，具体数值由下面的变量表决定。'));
    if (类 === '好感') {
      var 值框 = '<input type="number" min="0" max="100" step="1" class="st-in" data-gfi="入队.条件.值" value="' +
        (y.条件.值 === null ? '' : 逃(y.条件.值)) + '" placeholder="0~100" style="width:7em" title="好感要到多少才入队：0~100 的整数">';
      出.push(行('好感到多少', 值框 + '<span class="st-li dim">变量名固定是「好感度_' + 逃(y.人物 || '某人') + '」，不用自己起名</span>',
        '填 0~100 的整数。填 60 = 好感 60 才入队；超出范围会当场报错，不会悄悄存下来。'));
      /* 变量不存在 → AI 永远读到 0，这条入队永远不触发，而且一句错都不报（必须当场说） */
      var 好名 = 入队变量名(y);
      var 好有 = false;
      try { 好有 = ((STORY.变量表 && STORY.变量表.variables) || []).some(function (v) { return v && v.title === 好名 }) } catch (eH) {}
      if (y.人物 && !好有) 出.push('<div class="st-li" style="color:#8a5a22">⚠ 变量表里还没有「' + 逃(好名) + '」—— 去「变量」页新建一个（数字，初值 0），不然这条入队永远按好感 0 算、永远不会触发。这里不会替你建。</div>');
    } else if (类 === '旗标') {
      var 旗们 = 旗标候选();
      var 旗控 = 旗们.length
        ? 值下拉('入队.条件.名', 旗们, y.条件.名, '（选一个旗标）')
        : '<span class="st-li" style="color:#8a5a22">变量表里还没有 旗_ 开头的布尔变量 —— 先去「变量」页建一个（初值 false），这里才有得选。</span>' +
          '<input class="st-in" value="' + 逃(y.条件.名) + '" disabled placeholder="（先建旗标）" style="width:12em">';
      出.push(行('哪个旗标', 旗控, '旗标 = 「那件事真的发生过」。只能选变量表里已有的（旗_<人物>_<事件键>），手写不算。'));
    } else {
      var 物们 = 物品候选();
      var 物控 = 物们.length
        ? 值下拉('入队.条件.名', 物们, y.条件.名, '（选一件物品）')
        : '<span class="st-li" style="color:#8a5a22">设定库里还没有关键道具 —— 先去「设定库」新建一条（板块选物品/关键道具），这里才有得选。</span>' +
          '<input class="st-in" value="' + 逃(y.条件.名) + '" disabled placeholder="（先建物品）" style="width:12em">';
      出.push(行('哪件物品', 物控 + '<span class="st-li dim">程序认「物品_' + 逃(名字尾(y.条件.名) || 'X') + '」这个变量（为真 ＝ 有，数字 ≥ 1 ＝ 数量）。卡里若用别的名字记它，要么去「变量」页把名字对上，要么改用「旗标」条件。</span>', '只能选设定库里已有的关键道具；手打的名字跟卡里对不上，就永远判不到。'));
    }

    /* ③ 绑不绑主线 */
    出.push(行('绑不绑主线',
      选('入队.绑主线', ['绑主线（走到这个事件才算）', '不绑（支线里也能发生）'], y.绑主线 ? '绑主线（走到这个事件才算）' : '不绑（支线里也能发生）',
        '绑 = 只有走到这个事件才可能入队；不绑 = 主线或支线里条件满足都算'),
      '绑主线：把入队锁在这个事件上，玩家没走到这里就永远不会入队。<br>不绑：条件一满足，主线或支线里都可以发生 —— 适合「好感够了随时可以邀请」的写法。'));

    /* ④ 校验 + 预览（按变量表现值） */
    var 验 = 校验入队(y);
    if (!验.ok) 出.push('<div class="st-li" style="color:#c0442f">⚠ ' + 验.问题.map(逃).join('；') + '</div>');
    var 判 = 入队判定(n, 入队现环境(n));
    出.push('<div class="st-li dim">按「变量」页现在的初值试算：' + (判.触发 ? '会触发 —— ' : '现在不会触发 —— ') + 逃(判.原因) + '</div>');
    出.push('<div class="st-acts"><button class="run-btn" data-gfa="入队落库" title="把导图里所有「入队事件」写成设定库那条条文（和节点内演出是同一条，点一次一起更新）">写进设定库（入队 + 演出同一条）</button>' +
      '<span class="st-li dim">' + 逃(演出落库状态() || '还没保存（未写入设定库）') + '</span></div>');
    return 出.join('');
  }
  try {
    if (typeof window !== 'undefined') {
      window.入队事件 = {
        类型们: 入队条件类型, 开: 入队开, 规整: 规整入队, 校验: 校验入队, 判定: 入队判定,
        变量名: 入队变量名, 规定文本: 入队规定文本, 人物候选: 人物候选, 物品候选: 物品候选, 旗标候选: 旗标候选, 画: 画入队
      };
    }
  } catch (eJoin) {}

  function 画CG(n) {
    var cg = (n.cg && typeof n.cg === 'object') ? n.cg : {};
    var 现 = String(cg.名 || '').trim();
    var 有 = cg.有 === true || !!现;
    var 键们 = CG键们();
    var 出 = ['<div class="st-sub">CG 标记（插图）' + 问号('这条事件会不会出一张 CG。填了键名 = 这条有 CG：编译时按素材中心里的 CG_<键> 找图，并自动建一个解锁变量 解锁_CG_<键>（boolean，初值 false）。出现时机决定它什么时候出。留空 = 这条事件没有 CG。缺素材会在体检里报黄，去素材中心登记 CG_<键> 就行。') + '</div>'];
    var 选 = '<select data-gfi="cg.名">' +
      '<option value=""' + (有 ? '' : ' selected') + '>（没有 CG）</option>' +
      键们.map(function (v) { return '<option value="' + 逃(v) + '"' + (v === 现 ? ' selected' : '') + '>' + 逃(v) + '</option>' }).join('') +
      (现 && 键们.indexOf(现) < 0 ? '<option value="' + 逃(现) + '" selected>' + 逃(现) + '（素材库里没有）</option>' : '') +
      '</select>';
    var 图 = '';
    var 文2 = CG文件(n);
    if (文2) {
      var 址 = (typeof mediaSrc === 'function') ? mediaSrc(文2) : 文2;
      图 = '<img src="' + 逃(址) + '" alt="" style="height:48px;width:auto;border-radius:var(--r-1,10px);border:1px solid var(--line);vertical-align:middle">';
    } else if (有) {
      图 = '<span class="st-li dim">（还没图 —— 去素材中心补）</span>';
    }
    出.push('<div class="st-kv"><span>CG</span><b style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' + 选 +
      /* 用户 2026-10-19：「上传/用链接不要跳转；上传这名字不对，叫『绑定素材』；
         素材库空就直接说清并能就地选；用链接原来弹到弹窗底层看不见 —— 改成**就地输入**，不再叠窗。 */
      '<button class="run-btn ghost" data-gfg="cg绑定折" title="在这里直接绑定素材库里的 CG（不跳页）。素材库为空会说清楚，并指向下面的「＋ 插入素材」。">📚 绑定素材</button>' +
      '<button class="run-btn ghost" data-gfg="cg链接折" title="就地填一个网络链接（不再弹窗，避免被挡在底下）">🔗 用链接</button>' +
      图 + '</b></div>');
    /* 就地选素材：把素材库里 CG 类的候选直接摊开（有缩略图），素材库空就明说 */
    if (STORY.cg绑定开) {
      var 体 = '';
      try {
        var 素5 = (typeof 素模块 === 'function') ? 素模块() : null;
        var 清5 = 素5 ? 素5.清单() : null;
        var 候5 = (素5 && typeof 素5.候选 === 'function') ? 素5.候选(清5, 'CG') : [];
        if (!候5.length) {
          体 = '<div class="st-li">素材库里**还没有可用的 CG** —— 你有两条路：<br>' +
            '· 在下面「新增素材 → ＋ 插入素材（整卡共享）」里上传一张（或填外链），它会进素材库并绑定；<br>' +
            '· 或者先去「美化」页的素材库上传并绑定，再回来点这里。</div>';
        } else {
          体 = '<div class="st-cg-pick">' + 候5.map(function (t) {
            var 码5 = String(t.code || ''), 名5 = 素5 ? 素5.显示名(t) : (t.名称 || '');
            var 预5 = '';
            try { var p5 = 素5.预览(t); if (p5 && p5.源 && p5.种 === 'img') 预5 = '<img src="' + 逃((typeof mediaSrc === 'function') ? mediaSrc(p5.源) : p5.源) + '" alt="">' } catch (eP5) {}
            return '<button class="st-cg-card" data-gfg="cg选码" data-gfv="' + 逃(码5) + '" title="点一下＝把这条 CG 绑到这个事件">' + 预5 +
              '<b>' + 逃(码5) + ' · ' + 逃(名5) + '</b></button>';
          }).join('') + '</div>';
          体 += '<div class="st-li dim">点一张 = 绑定到这条事件（会自动建解锁变量）。没有合适的就先去下面「＋ 插入素材」上传。</div>';
        }
      } catch (eCG5) { 体 = '<div class="st-li dim">素材库还没读出来 —— 稍等或去「美化」页看一眼媒体库。</div>' }
      出.push('<div class="st-cg-panel">' + 体 + '</div>');
    }
    /* 就地填链接：不弹窗（原来弹窗被压在底层看不见） */
    if (STORY.cg链接开) {
      出.push('<div class="st-cg-panel"><div class="st-li">填一个网络链接（图片）：</div>' +
        '<input class="st-in" data-gfi="cg.链接" value="' + 逃(cg.链接 || '') + '" placeholder="https://…（图片直链）" style="width:100%">' +
        '<div class="st-li dim">填完点下面「✓ 确定修改（写进卡）」即可；写进卡后玩家看到的就是这张图（不进素材库，也不生成正则）。</div></div>');
    }
    if (有) {
      var 机 = ['进入节点', '剧情中触发', '结局才出'];
      var 现机 = 机.indexOf(cg.时机) >= 0 ? cg.时机 : '进入节点';
      出.push('<div class="st-kv"><span>出现时机</span><b style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' +
        '<select data-gfi="cg.时机">' + 机.map(function (x) { return '<option' + (x === 现机 ? ' selected' : '') + '>' + x + '</option>' }).join('') + '</select>' +
        '<span class="st-li dim">' + (现机 === '进入节点' ? '一进这条事件就出' : (现机 === '剧情中触发' ? '由 AI 发【界面】块 / 设定库条目点名时才出' : '走到结局才出')) + '</span>' +
        '</b></div>');
      if (cg.链接) 出.push('<div class="st-kv"><span>链接</span><b>' + 输('cg.链接', cg.链接, 'https://…') + '</b></div>');
      var 名 = CG解锁名(n);
      var 已 = false;
      try { 已 = !!(STORY.变量表 && (STORY.变量表.variables || []).filter(function (v) { return v && v.title === 名 }).length) } catch (e) { }
      出.push('<div class="st-li dim">' + (已 ? ('解锁变量 ' + 逃(名) + ' 已经有了（不会再建一次）') : ('会在卡里自动建 ' + 逃(名) + '（boolean，初值 false）')) + '</div>');
    } else {
      出.push('<div class="st-li dim">没填 = 这条事件没有 CG。</div>');
    }
    return 出.join('');
  }

  /* 只修改候选表，由统一变量保存入口在服务端确认后更新两个视图。 */
  async function CG建解锁变量(n, 回调) {
    var 名 = CG解锁名(n);
    var 工程 = STORE.project, 库 = STORE.vault, 图 = STORY.图;
    function 返回(状态, 说明) {
      if (回调 && STORE.project === 工程 && STORE.vault === 库 &&
          STORY.图 === 图 && CG解锁名(n) === 名) 回调(状态, 说明);
      return 状态;
    }
    if (!名 || !STORY.变量表 || !Array.isArray(STORY.变量表.variables)) return 返回('没表', '变量表尚未加载');
    if (JSON.stringify(STORY.变量表) !== JSON.stringify(VARS)) return 返回('失败', '变量表已变化，请重新加载后核对');
    if (VARS.variables.some(function (v) { return v && v.title === 名 })) return 返回('已有');
    var 表 = JSON.parse(JSON.stringify(VARS));
    表.objects = (表.objects && 表.objects.length) ? 表.objects : [{ id: 'o1', title: '导图生成' }];
    var 新号 = 表.variables.length + 1;
    var 已有ID = new Set(表.variables.map(function (v) { return v.id }));
    while (已有ID.has('v' + 新号)) 新号++;
    表.variables.push({
      id: 'v' + 新号, title: 名, objectId: 表.objects[0].id || 'o1', enabled: true,
      type: 'boolean', defaultValue: false,
      description: '导图 CG 口子带出来的 —— 这张 CG 解锁了没', updateRule: '', readMode: 'required'
    });
    var 结果 = await STORE.saveVarsCandidate(表);
    return 结果.ok === true ? 返回('建了') : 返回('失败', 结果.error);
  }
  function 提示CG解锁变量(n) {
    var 选中 = STORY.选中;
    return CG建解锁变量(n, function (状态, 说明) {
      if (STORY.选中 !== 选中) return;
      var 名 = CG解锁名(n);
      STORY.提示 = 状态 === '已有' ? '解锁变量 ' + 名 + ' 已经有了' :
        状态 === '建了' ? '已自动建 ' + 名 : '解锁变量 ' + 名 + ' 未确认保存：' + 说明;
      renderStorymap();
    });
  }
  function 画因果(n) {
    var 入 = 连线们().filter(function (l) { return l.到 === n.id }).map(function (l) { var m = (typeof 找节点 === 'function') ? 找节点(l.从) : null; return (m ? m.标题 : l.从) });
    var 出边 = 连线们().filter(function (l) { return l.从 === n.id }).map(function (l) { var m = (typeof 找节点 === 'function') ? 找节点(l.到) : null; return (m ? m.标题 : l.到) });
    return '<div class="st-sub">因果' + 问号('因果＝两栏 + 一条连线，**以连线为准**：这里是它的视图。要加/去因果，请直接连/删线（拖节点右边缘到另一个节点）。') + '</div>' +
      '<div class="st-kv"><span>前提事件</span><b>' + (入.length ? 逃(入.join('、')) : '（空 = 开局就能触发）') + '</b></div>' +
      '<div class="st-kv"><span>后续影响</span><b>' + (出边.length ? 逃(出边.join('、')) : '（还没接下去）') + '</b></div>';
  }
  function 画变量后果(n) {
    var 列 = Array.isArray(n.关系影响) ? n.关系影响 : [];
    /* 用户 2026-10-19 验收：这一块原来每行是个裸 .st-li（内联 flex），
       五个控件既不在控件列上、宽窄也各写各的（幅度那个还内联 height:32px）。
       现在每行走 .st-kv 两列网格：左边序号（和演出行同一个徽标），右边五件一排。 */
    var 出 = [];
    if (!列.length) 出.push('<div class="st-li dim">（还没写）—— 点下面「＋ 加一条后果」。</div>');
    for (var i = 0; i < 列.length; i++) {
      var r = 列[i] || {};
      出.push('<div class="st-kv" data-后果行="' + i + '"><span>' + (i + 1) + '</span><b>' +
        (function () {
           var 变们 = [];
           try { var 原 = (typeof 变量名清单 === 'function') ? 变量名清单() : []; 变们 = Array.isArray(原) ? 原.slice() : Object.keys(原 || {}); } catch (e0) {}
           var 现 = String(r.变量 || '');
           var 选项 = '<option value="">（选变量）</option>' + 变们.map(function (v) { return '<option value="' + 逃(v) + '"' + (v === 现 ? ' selected' : '') + '>' + 逃(v) + '</option>' }).join('');
           if (现 && 变们.indexOf(现) < 0) 选项 += '<option value="' + 逃(现) + '" selected>' + 逃(现) + '（未登记）</option>';
           if (!变们.length) 选项 += '<option value="" selected>变量表还是空的，先去变量页建</option>';
           return '<select class="apf-in st-fx-var" data-gfi="关系影响.' + i + '.变量" title="哪一条变量">' + 选项 + '</select>';
         })() +
        (function () {
           var 现向 = String(r.方向 || '+');
           var 向 = [['+', '＋ 加'], ['-', '－ 减'], ['=', '＝ 设为']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === 现向 ? ' selected' : '') + '>' + o[1] + '</option>' }).join('');
           return '<select class="apf-in st-fx-dir" data-gfi="关系影响.' + i + '.方向" title="+=增加，-=减少，==设为">' + 向 + '</select>';
         })() +
        '<input type="number" step="1" class="st-in st-fx-num" data-gfi="关系影响.' + i + '.幅度" value="' + 逃(r.幅度 == null ? '' : r.幅度) + '" placeholder="数值" title="加/减多少，或设成多少">' +
        输类('关系影响.' + i + '.说明', r.说明 || '', '为什么（写清理由）', 'st-fx-note') +
        '<button class="run-btn ghost st-del" data-gfa="del" data-i="' + i + '" title="删掉这一条">×</button></b></div>');
    }
    出.push('<div class="st-acts"><button class="run-btn ghost" data-gfa="add">＋ 加一条后果</button></div>');
    return 出.join('');
  }

  /* ---------------- 导图自查 ----------------
     **数据源只有一处**：体检()（storymap-linked.js 里的纯函数）。
     面板 / 顶栏 GAL 标 / 这里三处都读它 —— 加一条新检查，三处同时变。
     （这一份只取「来源 = 自查」的那些；变量/时间/AI 三类也进了同一份清单。） */
  function 体检项们() {
    var 检 = (typeof 跑体检 === 'function') ? 跑体检() : { 清单: [] };
    return (检.清单 || []).map(function (x) {
      return { 级: x.级别, 话: x.话, 节点: x.节点, 线: x.线, 来源: x.来源 };
    });
  }
  function 自查() {
    return 体检项们().filter(function (x) { return x.来源 === '自查' });
  }
  /* ============================================================
     本节点体检（用户 2026-10-19）
     ------------------------------------------------------------
     · 只显示**当前选中这个节点**（以及连着它的线）的问题；
     · 全局问题（没挂节点的）归「看全部体检」，不在这里刷屏；
     · 可折叠；修好后体检重跑，列表自动消失。
     ============================================================ */
  function 本节点体检项(n) {
    var 全部 = 体检项们();
    if (!n) return 全部;
    var id = String(n.id);
    var 线们2 = [];
    try { 线们2 = 连线们().filter(function (l) { return String(l.从) === id || String(l.到) === id }) } catch (e) {}
    return 全部.filter(function (x) {
      if (x.节点) return String(x.节点) === id;
      if (x.线) return 线们2.some(function (l) { return String(l.id) === String(x.线) });
      return false;
    });
  }
  function 画自查() {
    var 当前n = null;
    try { 当前n = 当前() } catch (e0) {}
    var 果 = 本节点体检项(当前n);
    var 全部 = 体检项们();
    var 红 = 果.filter(function (x) { return x.级 === '红' }).length;
    var 黄 = 果.filter(function (x) { return x.级 === '黄' }).length;
    var 蓝 = 果.filter(function (x) { return x.级 === '蓝' }).length;
    var 计 = (红 ? '🔴 ' + 红 + ' ' : '') + (黄 ? '🟡 ' + 黄 + ' ' : '') + (蓝 ? '💡 ' + 蓝 + ' ' : '');
    var 出 = ['<details class="st-node-health"' + (果.length ? ' open' : '') + '>' +
      '<summary>本节点体检' + 问号('这里只列**当前这个节点**（含与它相连的线）的问题；改好一条这里就少一条，全好了自动收起。整张图的全部问题点「看全部体检」。') +
      '<span class="st-nh-count">' + (果.length ? 计 : '全过 ✓') + '</span>' +
      '<button class="run-btn ghost" data-st2="health" title="打开整张图的体检面板（含没挂在节点上的全局问题）">看全部体检（' + 全部.length + '）</button>' +
      '</summary>'];
    if (!果.length) 出.push('<div class="st-li dim">这个节点没发现问题。</div>');
    else 果.slice(0, 8).forEach(function (x) {
      var 色 = (typeof 体检色 === 'function') ? 体检色(x.级) : (x.级 === '红' ? '#d9534f' : '#b8860b');
      var 全i = 全部.indexOf(x);
      出.push('<div class="st-li" style="color:' + 色 + '">' + (x.级 === '红' ? '🔴 ' : (x.级 === '黄' ? '🟡 ' : '💡 ')) + 逃(x.话) +
        (x.能自动修 ? (' <button class="st-hb-fix" data-st5="health-fix" data-i="' + (全i >= 0 ? 全i : 0) + '" title="点一下就修好这一条（会先存导图）">一键修</button>') : '') +
        '</div>');
    });
    if (果.length > 8) 出.push('<div class="st-li dim">…还有 ' + (果.length - 8) + ' 条 —— 点「看全部体检」一条条处理</div>');
    出.push('</details>');
    return 出.join('');
  }
  /* ---------------- 组装 ---------------- */
  function 类型骨架提示(n) {
    var 型 = String((n && n.类型) || '事件');
    var 要 = [];
    if (型.indexOf('事件') >= 0 || 型.indexOf('主干') >= 0) 要 = ['因（起因）', '事 / 要点（经过）', '果（结果）', '时间【时间：…】', '人物'];
    else if (型.indexOf('状态') >= 0) 要 = ['状态变量（如 事件_X_状态）', '取值与切换条件'];
    else if (型.indexOf('里程碑') >= 0) 要 = ['置位旗标 旗_<人物>_<事件键>', '达成条件'];
    else if (型.indexOf('分支') >= 0) 要 = ['分支条件（门槛.说明 或 EJS）', '两个去向的连线'];
    else 要 = ['是什么 / 怎么运作 / 影响'];
    return '<div class="st-group"><div class="st-group-h">' + 逃(型) + ' · 该写什么' + 问号('不同节点类型要填的东西不一样：基础字段（标题/场景/人物/关联词条）都一样，附加字段按类型。') + '</div><div class="st-group-b"><div class="st-li">按这个类型要写：' + 要.join(' ／ ') + '</div></div></div>';
  }
  /* ============================================================
     右栏「成果 + 弹窗」（用户 2026-10-19）
     ------------------------------------------------------------
     原来数据区/美化区几十个控件全堆在左栏，又长又挤。
     现在：右栏只显示**最终成果**（只读摘要 + 因果/关联），
     改动收进两个弹窗：⚙ 数据调整（数值/结构）、🎨 美化调整（CG/立绘/素材/演出）。
     弹窗内容常驻 DOM（隐藏时也渲染），改一下立刻重画 —— 打开状态存在 STORY.节点弹窗。
     ============================================================ */
  function 只读行(标, 值, 色) {
    return '<div class="st-kv"><span>' + 逃(标) + '</span><b' + (色 ? (' style="color:' + 色 + '"') : '') + '>' + 逃(值 == null || 值 === '' ? '（未设）' : 值) + '</b></div>';
  }
  function 成果摘要数据(n) {
    var 属 = Array.isArray(n.属性) ? n.属性 : [];
    var 后 = Array.isArray(n.关系影响) ? n.关系影响 : [];
    var 出 = [];
    出.push(只读行('属性', 属.length ? 属.join('、') : '（无）'));
    出.push(只读行('规模', n.规模 || ''));
    出.push(只读行('门槛', (n.门槛 && (n.门槛.类型 || n.门槛.说明)) || ''));
    出.push(只读行('可错过性', n.可错过 || ''));
    /* 入队事件：右栏速览也要看得到（不然改了只在弹窗里，一关就忘） */
    try {
      if (入队开(n)) {
        var y入 = 规整入队(n.入队), 判入 = 校验入队(y入);
        出.push(只读行('入队事件', (y入.人物 || '（没选人）') + ' · ' +
          (y入.条件.类型 === '好感' ? ('好感 ≥ ' + (y入.条件.值 == null ? '?' : y入.条件.值)) :
            (y入.条件.类型 === '旗标' ? ('旗标 ' + (y入.条件.名 || '?')) : ('物品 ' + (名字尾(y入.条件.名) || '?')))) +
          ' · ' + (y入.绑主线 ? '绑主线' : '不绑主线') + (判入.ok ? '' : ' ⚠ 没填全')));
      } else 出.push(只读行('入队事件', '（不是 / 这个事件不管入队）'));
    } catch (e入) {}
    try { 出.push(只读行('重复性', 说重复行(n))); } catch (e0) {}
    try { 出.push('<div class="st-li dim">幂等旗标 ' + 逃(取旗标名(n)) + '　·　计数变量 ' + 逃(取次数名(n)) + '</div>'); } catch (e1) {}
    if (后.length) {
      出.push('<div class="st-sub">变量后果</div>');
      后.forEach(function (r) { 出.push('<div class="st-li">' + 逃((r.变量 || '?') + ' ' + (r.方向 || '+') + (r.幅度 == null ? '' : r.幅度) + (r.说明 ? '　' + r.说明 : '')) + '</div>') });
    } else 出.push(只读行('变量后果', '（还没写）'));
    return '<div class="st-zone-b st-sum-b">' + 出.join('') + '</div>';
  }
  function 成果摘要美化(n) {
    var 出 = [];
    var cg = n.cg || {};
    出.push(只读行('CG', cg.有 ? ((cg.名 || '') + (cg.时机 ? '（' + cg.时机 + '）' : '')) : ''));
    var 人 = Array.isArray(n.人物) ? n.人物 : [];
    出.push(只读行('立绘', 人.length ? 人.map(function (x) { return (x && x.角色 ? x.角色 : '') + (x && x.表情 ? '·' + x.表情 : '') }).join('、') : ''));
    出.push(只读行('背景', n.场景 || ''));
    var 乐 = n.音乐 || {};
    出.push(只读行('音乐', 乐.bgm || 乐.环境音 || ''));
    var 演 = Array.isArray(n.演出) ? n.演出 : [];
    出.push(只读行('演出', 演.length ? (演.length + ' 条：' + 演.map(function (x) { return (x.类型 || '') + (x.素材 ? ' ' + x.素材 : (x.值 ? ' ' + x.值 : '')) }).join('、')) : ''));
    try {
      if (typeof window !== 'undefined' && window.节点视频 && window.节点视频.有(n)) {
        出.push(只读行('事件视频', window.节点视频.显示名(n)));
      }
    } catch (eNV) {}
    return '<div class="st-zone-b st-sum-b">' + 出.join('') + '</div>';
  }
  /* ============================================================
     右栏最上面的两个主操作（用户 2026-10-19）
     ------------------------------------------------------------
     数据调整 / 素材调整 要「一眼看到」，所以放在右栏最顶上；
     下面那两个只读速览降级成小折叠（不重要，不抢眼）。
     ============================================================ */
  function 导图节点操作条(n) {
    if (!是g()) return '';
    try {
      var 板0 = (typeof 节点板块 === 'function') ? String(节点板块(n)) : '事件';
      if (板0 === '概念' || 板0 === '人物' || 板0 === '实体') return '';
    } catch (e0) {}
    /* **一句话定位**（2026-10-26 B41-4）：
       作者在这一屏改了半天，常以为「改了要再去设定库建词条」。其实不用——
       节点上设的就是玩家玩的时候看到的那一下。说清它，能省掉一半“我改了为什么没生效”的疑问。 */
    return '<div class="st-node-ops">' +
      '<div class="st-node-hint" title="节点 = 玩家走到这里时看到的那一下。' +
        '这里设的画面 / 声音 / 在场人物，出卡后由前端直接读，不需要再去设定库建一条词条。">' +
        '<b>这一格 = 玩家走到这里看到的那一下</b>' +
        '<span>在这里设置这场戏的人物、画面、音乐和达成条件。</span></div>' +
      '<button class="st-op-btn st-op-data" data-gfg="节点弹窗" data-gfv="data" title="改数值与结构：属性 / 规模 / 门槛 / 可错过 / 重复 / 变量后果">剧情条件与人物目标</button>' +
      '<button class="st-op-btn st-op-media" data-gfg="节点弹窗" data-gfv="look" title="改画面与声音：CG / 立绘 / 背景 / 音乐 / 演出（图片、音频、视频、链接都在这）">CG、立绘与音乐</button>' +
      '<button class="st-op-btn st-op-media" data-gfg="节点场景天气" title="带着当前节点修改进入背景 / 时段 / 天气">场景与天气</button>' +
      '<button class="st-op-btn" data-gfg="节点弹窗" data-gfv="look:条件演出">条件演出</button>' +
      '<button class="st-op-btn" data-gfg="节点弹窗" data-gfv="data:人物目标">人物目标</button>' +
      '</div>';
  }
  try { if (typeof window !== 'undefined') window.导图节点操作条 = 导图节点操作条; } catch (eOpW) {}

  function 画成果与弹窗(n, 数据内, 美化内) {
    var 开 = String(STORY.节点弹窗 || '');
    var 出 = [];
    /* 只读速览：降级成小折叠（上面已经有主按钮了，这里只用来核对） */
    出.push('<details class="st-sum-fold"><summary>数据速览（只读）</summary>' + 成果摘要数据(n) + '</details>');
    出.push('<details class="st-sum-fold"><summary>素材速览（只读）</summary>' + 成果摘要美化(n) + '</details>');
    出.push(画因果(n));
    出.push(画关联(n));
    出.push('<div class="st-modal" data-st-modal="data" style="display:' + (开 === 'data' ? 'flex' : 'none') + '">' +
      '<div class="st-modal-box"><div class="st-modal-h">⚙ 数据调整 · 改数值 / 结构' +
      '<button class="run-btn ghost" data-gfg="节点弹窗关" title="✕ 关掉＝不保存到卡：字段改动只留在导图里，卡里还是旧的（没词条 / 没变量 / 没演出）；要写进卡请点右边的「✓ 确定修改」。">✕ 关掉（不保存到卡）</button></div>' +
      '<div class="st-modal-b st-polished">' + 数据内 + '</div>' +
      '<div class="st-modal-foot"><button class="run-btn st-modal-go" data-gfg="节点提交" title="把这次改动真的写进卡：设定库词条 / 变量 / EJS 条件 / 时间 / 演出（会先存导图）">✓ 确定修改（写进卡：设定库 / 变量 / EJS）</button>' +
      '<span class="st-li dim">单项改动也会即时存进导图；这里负责把它们同步成卡数据。</span></div>' +
      '</div></div>');
    出.push('<div class="st-modal" data-st-modal="look" style="display:' + (开 === 'look' ? 'flex' : 'none') + '">' +
      '<div class="st-modal-box"><div class="st-modal-h">🎬 素材调整 · 立绘 / CG / 背景 / 音乐 / 演出' +
      '<button class="run-btn ghost" data-gfg="节点弹窗关" title="✕ 关掉＝不保存到卡：字段改动只留在导图里，卡里还是旧的（没词条 / 没变量 / 没演出）；要写进卡请点右边的「✓ 确定修改」。">✕ 关掉（不保存到卡）</button></div>' +
      '<div class="st-modal-b st-polished">' + 美化内 + '</div>' +
      '<div class="st-modal-foot"><button class="run-btn st-modal-go" data-gfg="节点提交" title="把这次改动真的写进卡：设定库词条 / 变量 / EJS 条件 / 时间 / 演出（会先存导图）">✓ 确定修改（写进卡：设定库 / 变量 / EJS）</button>' +
      '<span class="st-li dim">演出会写进格式词条；素材要先生成/绑定才会进正则。</span></div>' +
      '</div></div>');
    return 出.join('');
  }

  /* ============================================================
     弹窗必须挂到 body（用户 2026-10-19：弹窗跑到右边看不见、界面卡死）
     ------------------------------------------------------------
     导图面板是 floating 的，祖先带 transform/filter 时 position:fixed 的参照物
     就变成那个小面板 —— 弹窗只有一条缝且挡住点击。挂到 body 才是真正的全屏居中。
     ============================================================ */
  /* ============================================================
     **只留这一帧的弹窗，上一帧的删掉。**
     ------------------------------------------------------------
     弹窗挂在 body 上（fixed 才不会被导图小面板框住），可 renderStorymap
     每重画一次就新造一份 —— 旧的没人删，就一直叠在上面。真浏览器里实测：
       开一次弹窗  → body 下 1 层开着
       改一个字段  → 3 层开着（每层遮罩 0.42 叠起来，越改越黑）
       点「✕ 关掉」→ 只把最新那份设成 display:none，底下两层还开着，
                     **弹窗压根关不掉**（验收第 6 条就是这么挂的）。
     判据：这一帧新造的那几个此刻还在 #story 里（马上才搬到 body），
     不在 #story 里的 [data-st-modal] 全是旧的，先删干净。
     ============================================================ */
  function 清旧弹窗(全部, 留) {
    var 保 = [];
    for (var i = 0; i < (留 || []).length; i++) 保.push(留[i]);
    var 删 = 0;
    for (var j = (全部 || []).length - 1; j >= 0; j--) {
      var m = 全部[j];
      if (保.indexOf(m) >= 0) continue;
      if (m && m.parentNode && typeof m.parentNode.removeChild === 'function') m.parentNode.removeChild(m);
      else if (m && typeof m.remove === 'function') m.remove();
      删++;
    }
    return 删;
  }
  try { if (typeof window !== 'undefined') window.清旧弹窗 = 清旧弹窗; } catch (eQC) {}
  function 挂节点弹窗() {
    try {
      var 盒 = document.getElementById('story');
      var 们 = document.querySelectorAll('[data-st-modal]');
      var 这帧 = [];
      if (盒) {
        for (var k = 0; k < 们.length; k++) {
          var p = 们[k];
          while (p && p !== 盒) p = p.parentNode;
          if (p === 盒) 这帧.push(们[k]);
        }
        清旧弹窗(们, 这帧);
      } else {
        这帧 = 们;   /* 连 #story 都没有：别删（旧行为照旧） */
      }
      /* 这一帧一个弹窗都没有（没选节点 / 选的是设定资料 / 已经挂好了）——
         没什么可搬的，也不能清：清就会把刚挂上去的那份删掉。
         真正的清理在上面：只有「这一帧的弹窗还在 #story 里」时才动。 */
      if (!这帧.length) return;
      var 有开 = false;
      for (var i = 0; i < 这帧.length; i++) {
        var m = 这帧[i];
        if (m.parentNode !== document.body) {
          if (typeof document.body.appendChild === 'function') document.body.appendChild(m);
        }
        var d = m.getAttribute('style') || '';
        if (d.indexOf('flex') >= 0) 有开 = true;
      }
      try { document.body.style.overflow = 有开 ? 'hidden' : ''; } catch (eL) {}
      if (!document.__stModalBound) {
        document.__stModalBound = true;
        document.addEventListener('click', function (ev) {
          var t = ev.target;
          if (t && t.classList && t.classList.contains('st-modal')) {
            STORY.节点弹窗 = '';
            if (typeof renderStorymap === 'function') renderStorymap();
          }
        }, true);
        document.addEventListener('keydown', function (ev) {
          if (ev && (ev.key === 'Escape' || ev.keyCode === 27) && STORY.节点弹窗) {
            STORY.节点弹窗 = '';
            if (typeof renderStorymap === 'function') renderStorymap();
          }
        });
      }
    } catch (e) {}
  }
  try { if (typeof window !== 'undefined') window.挂节点弹窗 = 挂节点弹窗; } catch (eW) {}
  function GAL详情() {
    if (!是g()) return '';
    var n = 当前();
    if (!n) return '<div class="st-sub">galgame 卡</div>' + 画自查();
    /* 概念 / 人物是「设定资料」，不是剧情环节：详情页只给关联词条，不显示时间/规模/门槛/重复/CG/立绘/演出那些事件字段（用户 2026-10-18） */
    var 板 = (typeof 节点板块 === 'function') ? String(节点板块(n)) : '事件';
    if (板 === '概念' || 板 === '人物' || 板 === '实体') {
      return 组('设定资料', '<div class="st-li">这类节点是设定 / 人物资料，<b>不参与剧情连线与时间轴</b>。正文去「设定库」写；在事件里用「关联词条」引用它。</div>' + 画关联(n) + (function () {
        try {
          var 题 = String(n.标题 || '').trim(); if (!题) return '';
          var 用 = ((STORY.图 && STORY.图.节点) || []).filter(function (e) { return e.id !== n.id && Array.isArray(e.关联词条) && e.关联词条.indexOf(题) >= 0; });
          if (!用.length) return '<div class="st-li dim">还没有事件引用它 —— 可在事件的「关联词条」里选它。</div>';
          return '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:var(--fs-sm)">被 ' + 用.length + ' 个事件引用（展开）</summary><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">' + 用.map(function (e) { return '<button class="rbtn tiny ghost" data-资料事件="' + storyEsc(e.id) + '" title="看这个事件">' + storyEsc(e.标题 || e.id) + '</button>' }).join('') + '</div></details>';
        } catch (e) { return '' }
      })(), '概念 / 人物只作为资料被引用。') + 画自查();
    }
    var 读 = 读序号(n.标题);
    var 出 = ['<div class="st-sub">galgame · 事件字段' + 问号('这些字段只在 galgame 卡显示。填完自动保存（走 /api/storymap）。') + '</div>'];
    /* 序号 + 自动编号 */
    出.push('<div class="st-card"><div class="st-card-h">事件字段 · 序号 / 时间标记 / 章节</div>');
    出.push('<div class="st-kv"><span>序号</span><b>' + (读.有 ? 序号字(读.号) : '（没编号）') +
      ' <button class="run-btn ghost" data-gfa="autonum" title="按时间轴顺序把整张图重排一遍">自动编号</button></b></div>');
    /* 时间标记 */
    var 种 = 时间种类(n), t = n.时间 || {};
    出.push(行('时间标记', 选('时间种类', ['明确', '模糊', '任意'], 种, '这条事件的时间标记：明确＝写死时间；模糊＝大概时段；任意＝不锁'), '明确＝有确切日期；模糊＝「启航前夜」这种先后；任意＝* 任何时间都能触发。全卡同一种说法。') );
    if (种 === '明确' || 种 === '模糊') 出.push('<div class="st-kv"><span>时间写法</span><b style="display:flex;gap:6px">' + 输('时间.说明', t.说明 || '', 种 === '明确' ? '2066-01-01 至 2066-01-02' : '启航前夜') + '</b></div>');
    if (种) 出.push('<div class="st-li dim">卡里的写法：' + 逃(标记句(n)) + '</div>');
    /* 章节 */
    出.push('<div class="st-kv"><span>章节</span><b style="display:flex;gap:6px">' + 输('时间.章节', t.章节 == null ? '' : t.章节, '第几章（数字，可空）', '5em') + '</b></div>');
    出.push('</div>');
    /* 两大区：上面数据区（改数值/结构）、下面美化区（立绘/CG/素材/演出）—— 用户 2026-10-18 */
    var 数据内 = '';
    数据内 += 组('事件', 画属性(n) + 画规模(n) + 画门槛(n) + 画事件现场(n) + 画可错过(n) + 画重复(n), '事件的属性、规模、门槛、可错过性、重复性 —— 会改变卡里的判定与结构。');
    /* 入队事件（B52-5 · 2026-10-26）：作者要的「谁 / 条件 / 绑不绑主线」三件都在这里 */
    数据内 += 组('入队事件（谁会跟你走）', 画入队(n), '这个事件里谁会在满足条件时加入队伍。不选「是」这里就不管入队；老卡没有这个字段，行为一点不变。');
    /* 文案按小白口径改（2026-10-26）：原文「变量后果 / 这条事件触发的变量加减 / 旗标置位」
       全是术语。用户对小白的要求是「看不懂太晦涩的话，但简单的专业名词还是懂的」——
       「变量」「旗标」不算简单名词，他只会跳过这一块。
       换成他自己能说出口的话：这段剧情之后，什么东西会变。 */
    数据内 += 组('自愿目标', 画目标(n), '玩家可以自愿完成的目标：名称 / id、角色、要观察的证据，以及完成后的成就与 CG。已有前置条件原样保留。');
    数据内 += 组('这段剧情结束后会改变什么', 画变量后果(n), '比如「某人好感 +10」，或者「记下这件事 —— 后面解锁角色/剧情要用」。不填就是什么都不变。');
    数据内 += 组('数据汇总（只读）', 画因果(n) + 画关联(n), '因果前提 / 关联词条：只读汇总，要改去事件页 / 设定库。');
    /* 用户 2026-10-19：数据/美化不再全堆在左栏 —— 右栏只展示「最终成果」，
       改动收进两个弹窗（⚙ 数据调整 / 🎨 美化调整），弹窗内容常驻 DOM（隐藏），改完即刷新。 */
    var 美化内 = '';
    美化内 += 组('CG · 插图', 画CG(n), '这条事件触发哪张 CG；也可以直接用链接或上传。');
    美化内 += 组('人物 · 立绘', 画立绘块(n), '这场戏里每个角色用哪张立绘差分（默认「平静」）。');
    美化内 += 组('素材 · 背景 / 音乐', 画背景行(n) + 画音乐行(n) + 画插入行(n), '这条事件的背景、BGM，以及从整卡素材库插入新素材。');
    美化内 += 组('演出 · 子图', 画演出(n), '节点内演出（子图）：只在这里写，不画到导图画布上。');
    /* 变量触发演出（2026-10-19）：条件满足时由前端自己演，不靠 AI 输出。
       实现独立在 prototype/变量演出.js；这里只挂一节 + 路由输入/按钮。 */
    美化内 += 组('🔀 变量触发演出', (function () {
      try { return (typeof window !== 'undefined' && window.变量演出) ? window.变量演出.画(n) : '<div class="st-li dim">变量演出模块没加载</div>' } catch (eV) { return '<div class="st-li dim">变量演出画不出来：' + 逃((eV && eV.message) || eV) + '</div>' }
    })(), '条件满足时前端自己演：CG / 立绘 / 背景 / BGM / 音效 / 视频（程序判定，不依赖 AI 输出）。');
    出.push(画成果与弹窗(n, 数据内, 美化内));
        出.push(画自查());
    return 出.join('');
  }

  /* ---------------- 自愿目标：直接编辑节点自己的 n.目标[] ---------------- */
  function 目标条件文(c) {
    if (c == null || c === '') return '（空条件）';
    if (typeof c !== 'object') return String(c);
    if (Array.isArray(c)) return c.map(目标条件文).join(' 且 ');
    var 出 = [];
    Object.keys(c).forEach(function (k) {
      var v = c[k];
      if (v == null || v === '') return;
      出.push(k + '：' + 目标条件文(v));
    });
    return 出.join('；') || '（已保留的空条件）';
  }
  function 目标草稿列(n) {
    if (!n || typeof n !== 'object') return [];
    var 簿 = 目标草稿列.草稿 || (目标草稿列.草稿 = new WeakMap());
    if (簿.has(n)) return 簿.get(n).列;
    function 克(x) {
      return x === undefined ? x : JSON.parse(JSON.stringify(x));
    }
    目标草稿列.克 = 克;
    var 原 = Array.isArray(n.目标) ? n.目标 : [], 列 = 克(原);
    簿.set(n, { 列: 列, 原: 原 });
    return 列;
  }
  function 目标还原(n) {
    var 簿 = 目标草稿列.草稿;
    if (簿 && n && typeof n === 'object') 簿.delete(n);
  }
  async function 目标确认(n) {
    function 错(话) {
      if (typeof STORY.提示 === 'function') STORY.提示(话); else STORY.提示 = 话;
      重画();
      return false;
    }
    if (!n || typeof n !== 'object') return 错('没有找到要保存目标的节点。');
    var 克 = 目标草稿列.克;
    var 簿 = 目标草稿列.草稿, 录 = 簿 && 簿.get(n);
    var 列 = 录 ? 录.列 : 目标草稿列(n), 原 = 录 ? 录.原 : (Array.isArray(n.目标) ? n.目标 : []);
    克 = 目标草稿列.克;
    var 型们 = Object.create(null), 有键 = Object.prototype.hasOwnProperty;
    function 记(v) {
      var 名 = String(v.title == null ? '' : v.title).trim();
      var 型 = v.type || v.类型 || v.kind || '', 值;
      if (有键.call(v, 'value')) 值 = v.value; else if (有键.call(v, '值')) 值 = v.值;
      if (!型 && 值 !== undefined) 型 = typeof 值;
      型 = String(型).toLowerCase();
      型 = /number|int|float|数字|数值/.test(型) ? 'number' : /boolean|bool|布尔/.test(型) ? 'boolean' : /string|text|字符串|文本/.test(型) ? 'string' : '';
      型们[名] = 型;
    }
    try {
      var 变量们 = (STORY.变量表 && Array.isArray(STORY.变量表.variables) ? STORY.变量表.variables : []).filter(function (v) {
        return v && v.enabled !== false && String(v.title == null ? '' : v.title).trim();
      });
      var 名数 = Object.create(null);
      变量们.forEach(function (v) {
        var 名 = String(v.title).trim();
        名数[名] = (名数[名] || 0) + 1;
      });
      变量们.forEach(function (v) {
        if (名数[String(v.title).trim()] === 1) 记(v);
      });
    } catch (e变量) {}
    function 名单(v) {
      if (v == null || v === '') return [];
      var a = typeof v === 'string' ? v.split(/[\n,，;；]+/) : Array.isArray(v) ? v : null;
      return a && a.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(Boolean);
    }
    var 出 = [], 见 = Object.create(null);
    for (var i = 0; i < 列.length; i++) {
      var 草稿目 = 列[i];
      if (!草稿目 || typeof 草稿目 !== 'object' || Array.isArray(草稿目)) return 错('第 ' + (i + 1) + ' 个目标不是有效对象，尚未保存。');
      var g = 克(草稿目);
      var id = String(g.id == null ? '' : g.id).trim(), 角色 = String(g.角色 == null ? '' : g.角色).trim();
      if (!id || 见[id]) return 错('目标 id 不能为空或重复，请检查第 ' + (i + 1) + ' 个目标。');
      if (!角色) return 错('目标「' + id + '」还没有填写角色。');
      if (!Array.isArray(g.证据位) || !g.证据位.length) return 错('目标「' + id + '」至少需要一个证据位。');
      var 位见 = Object.create(null), 位们 = [];
      for (var q = 0; q < g.证据位.length; q++) {
        var 位 = String(g.证据位[q] == null ? '' : g.证据位[q]).trim();
        if (!位 || 位见[位]) return 错('目标「' + id + '」的证据位不能为空或重复。');
        位见[位] = true; 位们.push(位);
      }
      if (!Array.isArray(g.前置条件)) return 错('目标「' + id + '」的前置条件格式不正确。');
      var 旧目 = 原.filter(function (x) { return x && String(x.id) === id; })[0];
      var 旧列 = 旧目 && Array.isArray(旧目.前置条件) ? 旧目.前置条件 : [], 条件 = [], 旧用 = [];
      for (var p = 0; p < g.前置条件.length; p++) {
        var 前 = g.前置条件[p], 旧序 = -1;
        for (var j = 0; j < 旧列.length; j++) {
          if (!旧用[j] && JSON.stringify(前) === JSON.stringify(旧列[j])) { 旧序 = j; break; }
        }
        if (旧序 >= 0) { 旧用[旧序] = true; 条件.push(旧列[旧序]); continue; }
        if (!前 || 前.类型 !== '变量比较') return 错('目标「' + id + '」新增或修改的条件必须是变量比较。');
        var 名键 = 有键.call(前, '变量') || !有键.call(前, '变量名') ? '变量' : '变量名';
        var 名 = String(前[名键] == null ? '' : 前[名键]).trim(), 类型 = typeof 前.值;
        if (!名 || !有键.call(型们, 名)) return 错('目标「' + id + '」使用了无法识别的变量裸名。');
        if (['=', '==', '!=', '>', '>=', '<', '<='].indexOf(前.比较) < 0) return 错('变量「' + 名 + '」的比较方式不受支持。');
        if (['number', 'string', 'boolean'].indexOf(类型) < 0 || (类型 === 'number' && !isFinite(前.值))) return 错('变量「' + 名 + '」的比较值类型不正确。');
        if ((型们[名] && 型们[名] !== 类型) || (/[<>]/.test(前.比较) && 类型 !== 'number')) return 错('变量「' + 名 + '」的比较值与变量类型不符。');
        前[名键] = 名; 条件.push(前);
      }
      var 成就原 = g.奖励 && g.奖励.成就, CG原 = g.奖励 && g.奖励.CG, BGM原 = g.奖励 && g.奖励.BGM;
      var 成就 = 名单(成就原), CG = 名单(CG原);
      if (BGM原 != null && typeof BGM原 !== 'string') return 错('目标「' + id + '」的奖励 BGM 必须是素材代号、曲名或用途文本。');
      var BGM = String(BGM原 == null ? '' : BGM原).trim();
      if (!成就 || !CG || (!成就.length && !CG.length && !BGM)) return 错('目标「' + id + '」至少要声明一个成就、CG 或 BGM 奖励。');
      var 奖励 = {};
      if (成就.length) 奖励.成就 = typeof 成就原 === 'string' ? 成就原.trim() : 成就;
      if (CG.length) 奖励.CG = typeof CG原 === 'string' ? CG原.trim() : CG;
      if (BGM) 奖励.BGM = BGM;
      g.id = id; g.角色 = 角色; g.证据位 = 位们; g.前置条件 = 条件; g.奖励 = 奖励;
      见[id] = true; 出.push(g);
    }
    if (STORY.卡内剧情) {
      if (typeof 提交卡内剧情候选 !== 'function') return 错('卡内剧情提交函数缺失，目标草稿已保留。');
      var 候选图 = 克(STORY.图), 候选节点 = (候选图.节点 || []).filter(function (x) { return x && String(x.id) === String(n.id); })[0];
      if (!候选节点) return 错('卡内剧情中找不到这个节点，目标草稿已保留。');
      候选节点.目标 = 克(出);
      try {
        var 回 = await 提交卡内剧情候选(候选图);
        if (回 !== true) return 错(回 && 回.原因 || '卡内剧情尚未保存，目标草稿已保留。');
      } catch (e提交) { return 错('卡内剧情保存失败，目标草稿已保留。'); }
    } else { n.目标 = 出; 存(); }
    目标还原(n); 重画(); return true;
  }
  function 目标新id(列) {
    var 序 = 列.length + 1, id;
    do { id = 'goal-' + 序++; } while (列.some(function (g) { return g && String(g.id) === id }));
    return id;
  }
  function 画目标(n) {
    var 列 = 目标草稿列(n);
    var 出 = ['<div class="st-li dim">自愿目标是玩家可以主动完成的事；编辑后点「保存目标」生效，点「放弃修改」恢复上次保存的内容。</div>'];
    var 变们 = [];
    try {
      var 变量们 = (STORY.变量表 && Array.isArray(STORY.变量表.variables) ? STORY.变量表.variables : []).filter(function (v) {
        return v && v.enabled !== false && String(v.title == null ? '' : v.title).trim();
      });
      var 名数 = Object.create(null);
      变量们.forEach(function (v) {
        var 名 = String(v.title).trim();
        名数[名] = (名数[名] || 0) + 1;
      });
      变量们.forEach(function (v) {
        var 名 = String(v.title).trim();
        if (名数[名] === 1) 变们.push(名);
      });
    } catch (eGV) {}
    if (!列.length) 出.push('<div class="st-li dim">还没有自愿目标。旧卡不填就照旧，不会有目标。</div>');
    列.forEach(function (g, i) {
      if (!g || typeof g !== 'object') return;
      var 名键 = Object.prototype.hasOwnProperty.call(g, '名称') ? '名称' : (Object.prototype.hasOwnProperty.call(g, '名') ? '名' : '名称');
      var 奖 = (g.奖励 && typeof g.奖励 === 'object') ? g.奖励 : {};
      var 证 = Array.isArray(g.证据位) ? g.证据位 : [];
      var 前 = Array.isArray(g.前置条件) ? g.前置条件 : [];
      var 条件HTML = 前.map(function (c, j) {
        if (!c || typeof c !== 'object' || c.类型 !== '变量比较') {
          return '<div class="st-li" style="margin:5px 0"><b>其他条件 ' + (j + 1) + '（原样保留）</b><br>' + 逃(目标条件文(c)) + '</div>';
        }
        var 基 = '目标.' + i + '.前置条件.' + j;
        var 名键 = Object.prototype.hasOwnProperty.call(c, '变量') || !Object.prototype.hasOwnProperty.call(c, '变量名') ? '变量' : '变量名';
        var 算键 = Object.prototype.hasOwnProperty.call(c, '比较') || (!Object.prototype.hasOwnProperty.call(c, '运算') && !Object.prototype.hasOwnProperty.call(c, '操作符')) ? '比较' : (Object.prototype.hasOwnProperty.call(c, '运算') ? '运算' : '操作符');
        var 值键 = Object.prototype.hasOwnProperty.call(c, '值') || !Object.prototype.hasOwnProperty.call(c, '目标值') ? '值' : '目标值';
        var 名 = c[名键] == null ? '' : String(c[名键]);
        var 算 = String(c[算键] || '==');
        var 值 = c[值键], 值类 = typeof 值;
        if (值类 !== 'number' && 值类 !== 'boolean' && 值类 !== 'string') 值类 = 'string';
        var 值文 = 值 == null ? '' : String(值);
        var 名单 = 'st-goal-vars-' + i + '-' + j;
        var 名框 = 输(基 + '.变量', 名, '从变量表选择，或输入变量名', '12em').replace('<input', '<input list="' + 名单 + '"') + '<datalist id="' + 逃(名单) + '">' + 变们.map(function (t) { return '<option value="' + 逃(t) + '"></option>'; }).join('') + '</datalist>';
        var 算框 = '<select class="st-in" data-gfi="' + 基 + '.比较" title="比较运算">' +
          (值类 === 'number' ? ['>=', '<=', '>', '<', '=', '==', '!='] : ['=', '==', '!=']).map(function (op) { return '<option value="' + op + '"' + (算 === op ? ' selected' : '') + '>' + op + '</option>' }).join('') + '</select>';
        var 值框;
        if (值类 === 'boolean') {
          值框 = '<select class="st-in" data-gfi="' + 基 + '.值"><option value="true"' + (值 === true ? ' selected' : '') + '>true</option><option value="false"' + (值 === false ? ' selected' : '') + '>false</option></select>';
        } else {
          值框 = 输(基 + '.值', 值文, 值类 === 'number' ? '例如：51' : '字符串目标值', '8em');
          if (值类 === 'number') 值框 = 值框.replace('<input', '<input type="number" step="any"');
        }
        var 类框 = '<select class="st-in" data-gfi="' + 基 + '.值类型" title="目标值的数据类型">' +
          [['number', '数值'], ['boolean', '布尔'], ['string', '字符串']].map(function (t) { return '<option value="' + t[0] + '"' + (值类 === t[0] ? ' selected' : '') + '>' + t[1] + '</option>' }).join('') + '</select>';
        return '<div class="st-kv" style="margin:6px 0"><span>变量比较 ' + (j + 1) + '</span><b style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
          名框 + 算框 + 值框 + 类框 +
          '<button class="run-btn ghost" data-gfg="目标条件删" data-gfv="' + i + ':' + j + '" title="只删除这一条变量比较">删除此行</button></b></div>';
      }).join('');
      出.push('<div class="st-card" style="margin:8px 0;padding:8px">' +
        '<div class="st-card-h" style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span>自愿目标 ' + (i + 1) + '</span>' +
        '<button class="run-btn ghost" data-gfg="目标删" data-gfv="' + i + '" title="只删除这一条自愿目标">删除此目标</button></div>' +
        行('目标名称', 输('目标.' + i + '.' + 名键, g[名键] || '', '例如：找出失踪者'), '') +
        行('目标 id', 输('目标.' + i + '.id', g.id || '', '本卡内用来识别目标的 id'), '') +
        行('角色', 输('目标.' + i + '.角色', g.角色 || '', '这个目标属于谁'), '') +
        行('需观察的证据', 多行('目标.' + i + '.证据位', 证.join('\n'), '每行一条证据文本'), '每行一条，按顺序写进「证据位」数组。') +
        行('奖励成就', 输('目标.' + i + '.奖励.成就', 奖.成就 || '', '完成后给的成就（可空）'), '') +
        行('奖励 CG', 素材选一('目标.' + i + '.奖励.CG', 奖.CG || '', 'CG'), '从现有已绑定 CG 里选；旧数据的手填值也会保留。') +
        行('达成时播放', 奖励BGM选一('目标.' + i + '.奖励.BGM', 奖.BGM || ''), '可选；从本卡媒体 BGM 里选，默认留空，优先保存 code。') +
        '<details class="st-adv"><summary>前置条件（' + 前.length + ' 条；变量比较可编辑）</summary>' +
        (前.length ? 条件HTML : '<div class="st-li dim">没有前置条件。</div>') +
        '<div class="st-acts"><button class="run-btn ghost" data-gfg="目标条件增" data-gfv="' + i + '">＋ 添加变量比较</button></div>' +
        '<div class="st-li dim">例：好感度_某人 ≥ 51、心墙_某人 ≤ 40；天数用数值，支线旗标用布尔。组合、事件状态等其他类型只读展示并原样保留。</div></details></div>');
    });
    出.push('<div class="st-acts"><button class="run-btn ghost" data-gfg="目标增">＋ 新增自愿目标</button><button class="run-btn ghost" data-gfg="目标确认">保存目标</button><button class="run-btn ghost" data-gfg="目标还原">放弃修改</button></div>');
    return 出.join('');
  }

  /* ---------------- 写入 ---------------- */
  function 记属性(n, 值) {
    var 列 = Array.isArray(n.属性) ? n.属性.slice() : [];
    var i = 列.indexOf(值);
    if (i >= 0) 列.splice(i, 1); else 列.push(值);
    n.属性 = 列;
  }
  function 点字段(键, 值) {
    var n = 当前();
    if (!n) return;
    /* 弹窗开关（用户 2026-10-19）：右栏只读，改东西进弹窗 */
    if (键 === '节点弹窗') {
      var 弹窗值 = String(值 || '');
      var 跳转 = 弹窗值 === 'look:条件演出' ? { 类型: 'look', 标题: '变量触发演出' } :
        弹窗值 === 'look:收信配乐' ? { 类型: 'look', 标题: '变量触发演出', 收信配乐: true } :
        弹窗值 === 'data:人物目标' ? { 类型: 'data', 标题: '自愿目标' } : null;
      STORY.节点弹窗 = 跳转 ? 弹窗值.slice(0, 弹窗值.indexOf(':')) : 弹窗值;
      重画();
      if (跳转) {
        requestAnimationFrame(function () {
          var 选择器 = 跳转.类型 === 'look' ? '[data-st-modal="look"]' : '[data-st-modal="data"]';
          var 弹窗列 = document.body.querySelectorAll(选择器);
          var 活动弹窗 = null;
          for (var i = 0; i < 弹窗列.length; i++) {
            if (弹窗列[i].style.display !== 'none') { 活动弹窗 = 弹窗列[i]; break; }
          }
          if (!活动弹窗) return;
          /* 来信向导只定位已有的正式音乐规则；没有时仍落到标题，由作者自行新增。 */
          if (跳转.收信配乐) {
            var 时机列 = 活动弹窗.querySelectorAll('select[data-gfi^="变量触发."][data-gfi$=".时机"]');
            for (var k = 0; k < 时机列.length; k++) {
              if (String(时机列[k].value || '') !== '收到来信') continue;
              var 规则 = 时机列[k].closest ? 时机列[k].closest('.st-vev') : null;
              var 音乐项 = 规则 ? 规则.querySelector('select[data-gfi$=".动作.类型"]') : null;
              if (!音乐项 || (音乐项.value !== 'BGM' && 音乐项.value !== '停止BGM')) continue;
              音乐项.scrollIntoView({ block: 'center' });
              音乐项.focus({ preventScroll: true });
              return;
            }
          }
          var 标题列 = 活动弹窗.querySelectorAll('.st-group-h');
          for (var j = 0; j < 标题列.length; j++) {
            if ((标题列[j].textContent || '').indexOf(跳转.标题) === -1) continue;
            标题列[j].tabIndex = -1;
            标题列[j].scrollIntoView({ block: 'start' });
            标题列[j].focus({ preventScroll: true });
            break;
          }
        });
      }
      return;
    }
    if (键 === '节点场景天气') {
      try {
        if (typeof window.打开场景与天气 !== 'function') throw new Error('window.打开场景与天气 未定义');
        Promise.resolve(window.打开场景与天气(n.id)).catch(function (err) {
          STORY.提示 = '场景与天气打开失败：' + String((err && err.message) || err || '未知原因');
          重画();
        });
      } catch (err) {
        STORY.提示 = '场景与天气打开失败：' + String((err && err.message) || err || '未知原因');
        重画();
      }
      return;
    }
    if (键 === '节点弹窗关') { STORY.节点弹窗 = ''; 重画(); return }
    if (键 === '目标增') {
      var 目草 = 目标草稿列(n);
      目草.push({ id: 目标新id(目草), 名称: '', 角色: '', 证据位: [], 前置条件: [], 奖励: { 成就: '', CG: '' } });
      重画(); return;
    }
    if (键 === '目标删') {
      var 目草删 = 目标草稿列(n);
      var 删目 = Number(值);
      if (isFinite(删目) && Math.floor(删目) === 删目 && 删目 >= 0 && 删目 < 目草删.length) 目草删.splice(删目, 1);
      重画(); return;
    }
    if (键 === '目标条件增' || 键 === '目标条件删') {
      var 目列 = 目标草稿列(n);
      if (键 === '目标条件增') {
        var 增目 = Number(值), 增目标 = 目列[增目];
        if (增目标 && typeof 增目标 === 'object') {
          增目标.前置条件 = Array.isArray(增目标.前置条件) ? 增目标.前置条件 : [];
          增目标.前置条件.push({ 类型: '变量比较', 变量: '', 比较: '>=', 值: 0 });
        }
      } else {
        var 删位 = /^(\d+):(\d+)$/.exec(String(值 || ''));
        var 删目标 = 删位 ? 目列[Number(删位[1])] : null;
        var 前列 = 删目标 && Array.isArray(删目标.前置条件) ? 删目标.前置条件 : [];
        var 删序 = 删位 ? Number(删位[2]) : -1;
        if (前列[删序] && 前列[删序].类型 === '变量比较') 前列.splice(删序, 1);
      }
      重画(); return;
    }
    if (键 === '目标确认') { 目标确认(n); 重画(); return; }
    if (键 === '目标还原') { 目标还原(n); 重画(); return; }
    /* 用户 2026-10-19：弹窗里的「✓ 确定修改」= 真写进卡（设定库 / 变量 / EJS / 时间 / 演出） */
    if (键 === '节点提交') {
      try { if (typeof window !== 'undefined' && typeof window.节点提交到卡 === 'function') window.节点提交到卡(n); else 重画() } catch (eT) { 重画() }
      return;
    }
    if (键 === '属性') 记属性(n, 值);
    else if (键 === '规模') n.规模 = 值;
    else if (键 === '时间种类') {
      n.时间 = n.时间 || {};
      n.时间.种类 = 值;
      n.时间.任意 = (值 === '任意');
      if (值 === '任意') n.时间.说明 = '*';
    }
    else if (键 === '门槛类型') { n.门槛 = n.门槛 || {}; n.门槛.类型 = 值; }
    else if (键 === '关联词条') {
      var 列 = Array.isArray(n.关联词条) ? n.关联词条.slice() : [];
      var j = 列.indexOf(值);
      if (j >= 0) 列.splice(j, 1); else 列.push(值);
      n.关联词条 = 列;
    }
    else if (键 === '可错过') {
      n.可错过 = 值;
      /* **和属性互镜**：适配器把「错过型/必发生」当属性搬进卡，所以这里跟着改，
         免得作者在可错过性里选了错过型、属性里却没有（两处打架）。 */
      var 属 = Array.isArray(n.属性) ? n.属性.slice() : [];
      var 去掉 = 值 === '错过型' ? '必发生' : '错过型';
      var 加 = 值 === '错过型' ? '错过型' : '必发生';
      属 = 属.filter(function (x) { return x !== 去掉 });
      if (属.indexOf(加) < 0) 属.push(加);
      n.属性 = 属;
    }
    else if (键 === '重复可') {
      n.重复 = n.重复 || { 可: false, 上限: null, 停止: { 类型: '无' } };
      n.重复.可 = (值 === '1');
      if (!n.重复.可) { n.重复.上限 = null; n.重复.次数模式 = '一次'; }
      else if (n.重复.次数模式 !== '限定' && n.重复.次数模式 !== '不限') n.重复.次数模式 = n.重复.上限 ? '限定' : '不限';
      if (!n.重复.停止) n.重复.停止 = { 类型: '无' };
      /* **只要动了这个开关，就把属性里的老标记清掉** —— 两处留着会打架（老数据先照旧认） */
      if (Array.isArray(n.属性)) n.属性 = n.属性.filter(function (x) { return x !== '可重入' });
    }
    else if (键 === '停止类型') {
      n.重复 = n.重复 || { 可: true, 上限: null, 停止: { 类型: '无' } };
      n.重复.可 = true;
      if (n.重复.次数模式 !== '限定' && n.重复.次数模式 !== '不限') n.重复.次数模式 = n.重复.上限 ? '限定' : '不限';
      var 旧 = n.重复.停止 || {};
      var 旧参 = (旧.类型 === 值) ? (旧.参数 || {}) : {};
      n.重复.停止 = { 类型: 值, 参数: 旧参 };
    }
    else if (键 === 'cg有') { n.cg = n.cg || {}; n.cg.有 = (值 === '1'); }
    else if (键 === 'cg绑定折' || 键 === 'cg链接折') {
    if (键 === 'cg绑定折') { STORY.cg绑定开 = !STORY.cg绑定开; STORY.cg链接开 = false }
    else { STORY.cg链接开 = !STORY.cg链接开; STORY.cg绑定开 = false }
    重画();   /* 不关弹窗：renderStorymap 会按新状态重画弹窗并重新挂到 body（用户 2026-10-19：点一下就退出对话框） */
    return true;
  }
  else if (键 === 'cg选码') {
    var ndC = STORY.选中 ? 找节点(STORY.选中) : null;
    if (!ndC) return true;
    ndC.cg = ndC.cg || {};
    ndC.cg.有 = true;
    ndC.cg.名 = String(值 || '');
    STORY.cg绑定开 = false;
    try { 存导图() } catch (eCG2) {}
    STORY.提示 = '已绑定 CG ' + 值;
    重画();
    提示CG解锁变量(ndC);
    return true;
  }
  else if (键 === '改线') {
    /* 分支：跳到连线对话框（保持一套入口，不在这里重复实现） */
    var 线id = 值;
    var 线 = ((STORY.图 && STORY.图.连线) || []).filter(function (l) { return String(l.id) === String(线id) })[0];
    if (线 && typeof 打开连线对话框 === 'function') 打开连线对话框(线.从, 线.到, 线.id);
    return true;
  }
  else if (键 === '置位加' || 键 === '置位建旗') {
    /* ③ 记录：置位旗标（建旗＝按本事件自动起名并登记） */
    var nd = STORY.选中 ? 找节点(STORY.选中) : null;
    if (!nd) { STORY.提示 = '先选中一个事件'; 重画(); return true }
    var 名0 = '';
    if (键 === '置位建旗') { try { 名0 = 取旗标名(nd) } catch (eF) {} }
    else {
      var inp = document.querySelector('[data-gfi="置位.新"]');
      名0 = inp ? String(inp.value || '').trim() : '';
    }
    if (!名0) { STORY.提示 = '先在下拉里选一个旗标，或点「用本事件建旗标」自动起名'; 重画(); return true }
    nd.置位 = Array.isArray(nd.置位) ? nd.置位 : [];
    if (nd.置位.indexOf(名0) < 0) nd.置位.push(名0);
    try { if (typeof 导图扫影响 === 'function') 导图扫影响() } catch (eS) {}
    try { 存导图() } catch (eW) {}
    STORY.提示 = '已置位 ' + 名0 + '（记得它会写进正文的变量后果行；别的门槛/连线可以引用它）';
    重画();
    return true;
  }
  else if (键 === '置位删') {
    var nd2 = STORY.选中 ? 找节点(STORY.选中) : null;
    if (nd2 && Array.isArray(nd2.置位)) {
      nd2.置位 = nd2.置位.filter(function (x) { return String(x) !== String(值) });
      try { 存导图() } catch (eW2) {}
      STORY.提示 = '去掉了置位 ' + 值;
      重画();
    }
    return true;
  }
  else if (键 === '插素材折') {
    /* 用户 2026-10-19：插入素材**原地展开**（不跳页） */
    STORY.插素材开 = !STORY.插素材开;
    重画();   /* 同上：只刷内容，不关闭对话框 */
    return true;
  }
  else if (键 === '去素材') {
      /* 插入素材：跳到素材中心；当前节点关联的词条会自动打开 */
      try {
        if (typeof 去素材中心 === 'function') {
          var 关0 = Array.isArray(n.关联词条) ? n.关联词条[0] : '';
          var 名0 = 关0 ? (typeof 关0 === 'string' ? 关0 : String(关0.标题 || '')) : '';
          去素材中心({ 条目: 名0 || undefined });
          return;
        }
      } catch (e) {}
      return;
    }
    else return;
    存(); 重画();
  }
  function 挖(键) {
    var n = 当前();
    if (!n) return null;
    var 路 = String(键).split('.');
    var 盒 = n;
    for (var i = 0; i < 路.length - 1; i++) { if (!盒[路[i]] || typeof 盒[路[i]] !== 'object') 盒[路[i]] = {}; 盒 = 盒[路[i]] }
    return { 盒: 盒, 末: 路[路.length - 1] };
  }
  function 写输入(键, 值) {
    var n = 当前();
    if (!n) return;
    /* 入队事件：三个字段各有各的类型（开关/绑主线是布尔，好感是数字）——
       走普通 挖() 会全存成字符串，"false" 在判定里是 truthy，入队会永远开着。 */
    if (String(键 || '').indexOf('入队.') === 0) {
      var 路 = String(键).slice(3).split('.');
      n.入队 = (n.入队 && typeof n.入队 === 'object') ? n.入队 : {};
      var 输入值 = (值 === null || 值 === undefined) ? '' : 值;
      if (路[0] === '开') {
        n.入队.开 = String(输入值) === '是';
        /* 关掉就没什么可留的：清干净，判定与条文立刻跟着消失（不要求作者再点一次） */
        if (!n.入队.开) { n.入队 = { 开: false }; 存(); return }
        存(); return;
      }
      if (路[0] === '绑主线') {
        n.入队.绑主线 = String(输入值).indexOf('绑主线') === 0;
        存(); return;
      }
      if (路[0] === '人物') { n.入队.人物 = String(输入值).trim(); 存(); return }
      if (路[0] === '条件' && 路[1] === '类型') {
        var 新型 = String(输入值).trim();
        n.入队.条件 = (n.入队.条件 && typeof n.入队.条件 === 'object') ? n.入队.条件 : {};
        n.入队.条件.类型 = 新型;
        /* 换类型就把上一个类型的答案清掉：留着「好感度_林玥」当旗标，校验会红但作者看不出为什么 */
        n.入队.条件.名 = '';
        n.入队.条件.值 = null;
        存(); return;
      }
      if (路[0] === '条件' && 路[1] === '名') {
        n.入队.条件 = (n.入队.条件 && typeof n.入队.条件 === 'object') ? n.入队.条件 : {};
        n.入队.条件.名 = String(输入值).trim();
        存(); return;
      }
      if (路[0] === '条件' && 路[1] === '值') {
        n.入队.条件 = (n.入队.条件 && typeof n.入队.条件 === 'object') ? n.入队.条件 : {};
        var 文值 = String(输入值).trim();
        n.入队.条件.值 = 文值 === '' ? null : Number(文值);
        存(); return;
      }
      存(); return;
    }
    /* 自愿目标：只写指定目标与指定字段，前置条件等其他作者数据原样保留。 */
    var 目m = /^目标\.(\d+)\.(.+)$/.exec(String(键 || ''));
    if (目m) {
      var 目列 = 目标草稿列(n);
      var 目i = Number(目m[1]), 目 = 目列[目i];
      if (!目 || typeof 目 !== 'object') return;
      var 目路 = 目m[2].split('.');
      if (目路[0] === '前置条件' && 目路.length === 3 && /^\d+$/.test(目路[1])) {
        var 前条 = Array.isArray(目.前置条件) ? 目.前置条件[Number(目路[1])] : null;
        if (!前条 || typeof 前条 !== 'object' || 前条.类型 !== '变量比较') return;
        var 前键 = 目路[2], 有键 = Object.prototype.hasOwnProperty;
        var 前名键 = 有键.call(前条, '变量') || !有键.call(前条, '变量名') ? '变量' : '变量名';
        var 前算键 = 有键.call(前条, '比较') || (!有键.call(前条, '运算') && !有键.call(前条, '操作符')) ? '比较' : (有键.call(前条, '运算') ? '运算' : '操作符');
        var 前值键 = 有键.call(前条, '值') || !有键.call(前条, '目标值') ? '值' : '目标值';
        if (['变量', '变量名', '运算', '比较', '操作符', '值', '目标值', '值类型'].indexOf(前键) < 0) return;
        var 前名 = 前条[前名键], 前算 = 前条[前算键], 前值 = 前条[前值键];
        前条.变量 = 前名 == null ? '' : String(前名);
        前条.比较 = String(前算 || '==');
        前条.值 = 前值;
        delete 前条.变量名; delete 前条.运算; delete 前条.操作符; delete 前条.目标值;
        if (前键 === '变量' || 前键 === '变量名') {
          前条.变量 = String(值 == null ? '' : 值);
        } else if (前键 === '运算' || 前键 === '比较' || 前键 === '操作符') {
          前条.比较 = String(值 == null ? '' : 值);
        } else if (前键 === '值' || 前键 === '目标值') {
          var 前文 = String(值 == null ? '' : 值), 前类 = typeof 前条.值;
          if (前类 === 'boolean') 前条.值 = 前文 === 'true';
          else if (前类 === 'number') {
            var 前数 = Number(前文);
            前条.值 = 前文 === '' ? '' : (isFinite(前数) ? 前数 : 前文);
          } else 前条.值 = 前文;
        } else if (前键 === '值类型') {
          var 原值 = 前条.值, 新型 = String(值 == null ? '' : 值);
          if (新型 === 'number') {
            var 新数 = (原值 === '' || 原值 == null) ? 0 : Number(原值);
            前条.值 = isFinite(新数) ? 新数 : 0;
          } else if (新型 === 'boolean') {
            前条.值 = 原值 === true || 原值 === 'true' || (typeof 原值 === 'number' && 原值 !== 0);
          } else if (新型 === 'string') {
            前条.值 = 原值 == null ? '' : String(原值);
          } else return;
        }
      } else if (目路[0] === '证据位' && 目路.length === 1) {
        目.证据位 = String(值 == null ? '' : 值).split(/\r?\n/).map(function (s) { return s.trim() }).filter(Boolean);
      } else if (目路[0] === '奖励' && 目路.length === 2 && (目路[1] === '成就' || 目路[1] === 'CG' || 目路[1] === 'BGM')) {
        目.奖励 = (目.奖励 && typeof 目.奖励 === 'object' && !Array.isArray(目.奖励)) ? 目.奖励 : {};
        目.奖励[目路[1]] = String(值 == null ? '' : 值);
      } else if (目路.length === 1 && (目路[0] === 'id' || 目路[0] === '名称' || 目路[0] === '名' || 目路[0] === '角色')) {
        目[目路[0]] = String(值 == null ? '' : 值);
      }
      return;
    }
    /* 变量触发演出：路径 变量触发.i.* —— 交给变量演出模块，写完照常存盘重画 */
    if (String(键 || '').indexOf('变量触发.') === 0 && typeof window !== 'undefined' && window.变量演出) {
      try { window.变量演出.写输入(键, 值, n); 存(); 重画(); return } catch (eV0) { STORY.提示 = '变量触发演出写不进去：' + ((eV0 && eV0.message) || eV0); 重画(); return }
    }
    /* 节点内演出：n.演出 是数组，普通 挖() 会把数字当对象键 —— 这里单独写 */
    var 演m = /^演出\.(\d+)\.(.+)$/.exec(String(键));
    if (演m) {
      n.演出 = Array.isArray(n.演出) ? n.演出 : [];
      var 序 = Number(演m[1]) || 0;
      n.演出[序] = n.演出[序] || { 类型: 'CG', 值: '', 时机: '进入节点', 说明: '' };
      var 字 = String(演m[2] || '');
      var 项 = n.演出[序];
      if (字 === '素材') {
        /* 选了「已绑定素材」：校验类型匹配 → 写 素材=代号、值=用途名/名称 → 自动写格式词条。
           类型不匹配 / 没绑定就**报错、不写**（设计 §八：不匹配的代号不生成规则）。 */
        var 素M = 素模块();
        var 码0 = String(值 == null ? '' : 值).trim();
        if (!码0) { 项.素材 = ''; 存(); 重画(); 自动写演出格式(); return }
        var 判0 = 素M ? 素M.校验(项.类型, 素M.清单(), 码0) : { ok: true, 条: null, 码: 码0 };
        if (!判0.ok) {
          STORY.提示 = '这条素材不能用在「' + 规整演出类型(项.类型) + '」演出里：' + 判0.错误;
          重画();
          return;
        }
        项.素材 = 判0.码 || 码0;
        项.值 = 素M && 判0.条 ? 素M.取值(判0.条) : String(项.值 || '');
        STORY.提示 = '演出已选素材 ' + 项.素材 + '（' + 规整演出类型(项.类型) + '）';
        存(); 重画(); 自动写演出格式();
        return;
      }
      if (字 === '类型') {
        项.类型 = 规整演出类型(值);
      } else {
        项[字] = String(值 == null ? '' : 值);
      }
      存(); 重画();
      /* 类型 / 值变了就重写一次格式词条（防抖；素材选择那条分支已经自己调过） */
      if (字 === '类型' || 字 === '值') 自动写演出格式();
      return;
    }
    /* 立绘：媒体库里有、人物名单还没有的角色 —— 选表情时把人一起加进 n.人物 */
    var 人m = /^人物表情\.(.+)$/.exec(String(键));
    if (人m) {
      var 角0 = String(人m[1] || '').trim();
      var 情0 = String(值 == null ? '' : 值).trim();
      if (角0 && 情0) {
        n.人物 = Array.isArray(n.人物) ? n.人物 : [];
        var 有0 = null;
        for (var qi = 0; qi < n.人物.length; qi++) {
          var q0 = n.人物[qi];
          var q角 = (typeof q0 === 'string') ? q0 : (q0 && (q0.角色 || q0.名字));
          if (String(q角 || '') === 角0) { 有0 = q0; break }
        }
        if (!有0) n.人物.push({ 角色: 角0, 主次: '次', 表情: 情0 });
        else if (typeof 有0 === 'string') n.人物[n.人物.indexOf(有0)] = { 角色: 角0, 主次: '次', 表情: 情0 };
        else 有0.表情 = 情0;
        存(); 重画();
      }
      return;
    }
    if (键 === '事件现场.地点' || 键 === '事件现场.独处角色') {
      var 现场键 = 键.split('.')[1], 现场值 = String(值 || '').trim();
      if (现场值) (n.事件现场 ||= {})[现场键] = 现场值;
      else if (n.事件现场) {
        delete n.事件现场[现场键];
        if (!Object.keys(n.事件现场).length) delete n.事件现场;
      }
      存(); return;
    }
    var p = 挖(键);
    if (!p) return;
    /* 关系影响.i.字段 —— 数组元素 */
    var m = /^关系影响\.(\d+)\.(.+)$/.exec(键);
    if (m) {
      n.关系影响 = Array.isArray(n.关系影响) ? n.关系影响 : [];
      var r = n.关系影响[Number(m[1])] || (n.关系影响[Number(m[1])] = {});
      r[m[2]] = (m[2] === '幅度') ? (值 === '' ? null : Number(值)) : 值;
      存(); return;
    }
    if (键 === 'cg.名') {
      var 值2 = String(值 == null ? '' : 值).trim();
      n.cg = (n.cg && typeof n.cg === 'object') ? n.cg : {};
      n.cg.名 = 值2;
      n.cg.有 = !!值2;
      if (值2 && !n.cg.时机) n.cg.时机 = '进入节点';
      存();
      if (值2) 提示CG解锁变量(n);
      return;
    }
    if (键 === '重复.上限') {
      var 空 = String(值).trim() === '';
      p.盒[p.末] = 空 ? null : (parseInt(值, 10) || null);
      n.重复 = n.重复 || { 可: true, 上限: null, 停止: { 类型: '无' } };
      n.重复.次数模式 = 空 ? '不限' : '限定';
      存(); return;
    }
    if (键 === '重复.停止.参数.章') {
      p.盒[p.末] = (String(值).trim() === '') ? '' : (parseInt(值, 10) || null);
      存(); return;
    }
    /* 时间标记 / 门槛类型：界面上是 data-gfi，走的是 挖() 的单层键 ——
       直接写会落成 n.时间种类 / n.门槛类型（体检读的是 n.时间.种类 / n.门槛.类型，
       于是作者选了「明确」体检还报缺时间标记）。这里按 点字段() 的口径落到嵌套位置。 */
    if (键 === '时间种类') {
      n.时间 = n.时间 || {};
      n.时间.种类 = 值;
      n.时间.任意 = (值 === '任意');
      if (值 === '任意') n.时间.说明 = '*';
      存(); return;
    }
    if (键 === '门槛类型') {
      n.门槛 = n.门槛 || {};
      n.门槛.类型 = 值;
      存(); return;
    }
    if (键 === '门槛.变量') {
      p.盒[p.末] = String(值).split(/[、,，]/).map(function (s) { return s.trim() }).filter(Boolean);
    } else if (键 === '时间.章节') {
      p.盒[p.末] = (String(值).trim() === '') ? null : (parseInt(值, 10) || null);
    } else {
      p.盒[p.末] = 值;
    }
    存();
  }
  function 后果动作(命, i) {
    var n = 当前();
    if (!n) return;
    n.关系影响 = Array.isArray(n.关系影响) ? n.关系影响 : [];
    if (命 === 'add') n.关系影响.push({ 变量: '', 方向: '+', 幅度: null, 说明: '' });
    if (命 === 'del') n.关系影响.splice(Number(i), 1);
    存(); 重画();
  }

  /* ---------------- 事件 ---------------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var 字 = t.closest('[data-gfg]');
    if (字) { 点字段(字.getAttribute('data-gfg'), 字.getAttribute('data-gfv')); return }
    var 动 = t.closest('[data-gfa]');
    if (动) {
      var 命 = 动.getAttribute('data-gfa');
      if (命 === 'autonum') { 自动编号(); return }
      if (命 === 'add' || 命 === 'del') { 后果动作(命, 动.getAttribute('data-i')); return }
      if (命 === '演出add') {
        var n0 = 当前();
        if (!n0) return;
        n0.演出 = Array.isArray(n0.演出) ? n0.演出 : [];
        n0.演出.push({ 类型: 'CG', 素材: '', 值: '', 时机: '进入节点', 说明: '' });
        存(); 重画(); 自动写演出格式(); return;
      }
      if (命 === '演出del') {
        var n1 = 当前();
        if (!n1 || !Array.isArray(n1.演出)) return;
        n1.演出.splice(Number(动.getAttribute('data-i')) || 0, 1);
        存(); 重画(); 自动写演出格式(); return;
      }
      if (命 === '演出落库') { 写演出进设定库(function () { 重画() }); return }
      /* 入队事件的「写进设定库」= 同一条条文（入队 + 演出），不另开一条 */
      if (命 === '入队落库') { 写演出进设定库(function () { 重画() }); return }
      /* 变量触发演出：加规则 / 删 / 上下移 / 加删条件 —— 交给独立模块 */
      if (String(命).indexOf('VEV') === 0) {
        var nV = 当前();
        if (!nV) return;
        try {
          if (window.变量演出 && window.变量演出.点(命, 动, nV)) { 存(); 重画() }
        } catch (eV1) { STORY.提示 = '变量触发演出操作失败：' + ((eV1 && eV1.message) || eV1); 重画() }
        return;
      }
    }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    var 键 = t.getAttribute('data-gfi');
    if (键) { 写输入(键, t.value); 重画(); }
  });

  /* ---------------- 挂到导图的扩展点上 ---------------- */
  var 导图详情 = (typeof window !== 'undefined' && typeof window.导图详情 === 'function') ? window.导图详情 : null;
  var 旧详情 = 导图详情;
  导图详情 = function () { return (旧详情 ? 旧详情() : '') + GAL详情() };
  if (typeof window !== 'undefined') window.导图详情 = 导图详情;
  var 导图按钮扩展 = (typeof window !== 'undefined' && typeof window.导图按钮扩展 === 'function') ? window.导图按钮扩展 : null;
  var 旧按钮 = 导图按钮扩展;
  导图按钮扩展 = function (e) {
    var t = e && e.target && e.target.closest ? e.target.closest('[data-gfg],[data-gfa]') : null;
    if (t) return true;                 /* 由本文件上面那两个监听器处理 */
    return 旧按钮 ? 旧按钮(e) : false;
  };
  /* 顶栏常驻 GAL 标记（只在 galgame 模式）+ 红黄计数 */
  var 旧模式条 = (typeof 画模式条 === 'function') ? 画模式条 : null;
  if (旧模式条) {
    画模式条 = function () {
      看到模式();
      旧模式条();
      var 条 = document.getElementById('st-modebar');
      if (!条) return;
      var 旧 = document.getElementById('st-galbadge');
      if (旧 && 旧.parentNode) 旧.parentNode.removeChild(旧);
      浮到面板上(document.getElementById('story'));   /* 普通卡也要：条本身得浮到 fixed 面板上面 */
      /* **普通卡要把数值面板/体检清掉再 return**（用户报的 bug：切回正常卡后
         「数值与难度」还挂着。原来清面板写在 return 后面，永远走不到）。 */
      if (!是g()) {
        var 旧板们 = (document.querySelectorAll ? document.querySelectorAll('#st-galnum, #st-galphys, .st-num, .st-numwrap, [data-st-numwrap]') : []);
        for (var q0 = 旧板们.length - 1; q0 >= 0; q0--) { if (旧板们[q0].parentNode) 旧板们[q0].parentNode.removeChild(旧板们[q0]) }
        if (typeof 只导图页显示 === 'function') 只导图页显示();
        return;
      }
      var 计 = (typeof 跑体检 === 'function' ? (跑体检().计数 || {}) : { 红: 0, 黄: 0, 蓝: 0, 总: 0 });
      /* 用户 2026-10-19：「下面数值与难度里已经有 🔴/🟡/💡 三灯了，右上角这颗多余」——
         不再往卡的类型条右侧挂体检计数徽标（体检入口在上方工具条，本来就一直在）。 */
      /* 旧面板要**全部**清掉 —— 按 id 只拿第一个的话，多出来的会一层层叠起来
         （真机截图里数值体检叠了三份）。 */
      var 旧们 = (document.querySelectorAll ? document.querySelectorAll('#st-galnum, #st-galphys') : []);
      for (var q = 0; q < 旧们.length; q++) if (旧们[q].parentNode) 旧们[q].parentNode.removeChild(旧们[q]);
      /* 用户 2026-10-19：**非 galgame 时「数值与难度」要整块消失**，不许留空框。
         清掉所有壳（.st-num / .st-numwrap / #st-galnum / #st-galphys）后再决定要不要画。 */
      (function () {
        try {
          var 壳们 = document.querySelectorAll ? document.querySelectorAll('#st-galnum, #st-galphys, .st-num, .st-numwrap, [data-st-numwrap]') : [];
          for (var q = 0; q < 壳们.length; q++) if (壳们[q].parentNode) 壳们[q].parentNode.removeChild(壳们[q]);
        } catch (e壳) {}
      })();
      var 板 = 画参数面板();
      /* 桩里没有 insertAdjacentHTML（真机有）—— 没有就退到标准做法，两边都不炸。 */
      if (板) {
        if (typeof 条.insertAdjacentHTML === 'function') 条.insertAdjacentHTML('afterend', 板);
        else if (条.parentNode && typeof 条.parentNode.insertBefore === 'function' && typeof document.createElement === 'function') {
          var 壳 = document.createElement('div');
          壳.innerHTML = 板;
          条.parentNode.insertBefore(壳, 条.nextSibling || null);
        }
      }
      浮到面板上(document.getElementById('story'));   /* 面板 + 体检都插好了，重新量高度 */
      只导图页显示();                                  /* 刚画出来：按当前页决定给不给看 */
    };
  } else {
    画模式条 = function () { 看到模式() };
  }

  /* ============================================================
     **这三块只属于导图页。**（2026-10-17 真机反馈）
     ------------------------------------------------------------
     #st-modebar（卡的类型）由 storymap.js 插在 #story **前面** —— 它是 body 级的
     兄弟节点；数值面板 / 体检又跟在它后面。而切页只隐藏 [data-mode] 那几段，
     于是切到「一键制卡」时这三块还留在屏幕上（用户截图：一键制卡页上挂着
     「数值与难度」「数值体检」，切回去也一样）。
     做法：按当前页决定它们的显示；渲染后 / 点击后 / 载入后各刷一次。
     ============================================================ */
  function 只导图页显示() {
    try {
      var 在导图页 = (typeof STATE !== 'undefined' && STATE && STATE.mode === 'story');
      var 名们 = ['st-modebar', 'st-galnum', 'st-galphys'];
      for (var i = 0; i < 名们.length; i++) {
        var e = document.getElementById(名们[i]);
        if (e && e.style) e.style.display = 在导图页 ? '' : 'none';
      }      /* 切到导图页时如果模式条还没画出来（applyMode 先清空再渲染的时序），这里补画一次；
         已有就不再重画，避免和 画模式条 的收尾互相调用。 */
      if (在导图页 && !document.getElementById('st-modebar') && typeof 画模式条 === 'function') 画模式条();
    } catch (e) { }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    /* 冒泡阶段：app.js 那个 .mode-btn 监听器先注册、先跑，STATE.mode 这时已经换好了 */
    document.addEventListener('click', function () { setTimeout(只导图页显示, 0) });
    document.addEventListener('DOMContentLoaded', 只导图页显示);
    /* 数据是异步拉的，导图条可能晚一点才画出来 —— 再补两次 */
    setTimeout(只导图页显示, 300);
    setTimeout(只导图页显示, 1200);
  }

  /* ============================================================
     **数值与难度参数面板（galgame 模式，「卡的类型」条下面）**
     ------------------------------------------------------------
     用户定的方针：难度交给作者自己调，我们只给默认值、区间、一句「调它会怎样」。
     面板里**一个数字都不手写** —— 全部来自 window.数值参数（生成物，源头是 数值模型.mjs）。
     实时预览按模型算好的「预览网格」取最近一格，标注「估算」（真值要跑模型）。
     ============================================================ */
  function 参() { return (typeof window !== 'undefined' && window.数值参数) ? window.数值参数 : null }
  function 参数表() { var o = 参(); return (o && o.参数表) ? o.参数表 : [] }
  function 深(o) { return JSON.parse(JSON.stringify(o)) }
  function 默认设置() { var 设 = {}, 表 = 参数表(); for (var i = 0; i < 表.length; i++) 设[表[i].键] = 深(表[i].默认); return 设 }
  function 当前设置() {
    var o = (STORY.图 && STORY.图.数值设置) || null, 设 = 默认设置();
    if (o && typeof o === 'object') {
      for (var k in 设) if (o[k] !== undefined && o[k] !== null) 设[k] = o[k];
      /* 不是参数表里的键（例如「难度选择已弹」那个戳）原样带过去 ——
         不然作者动一下任何一项参数，戳就被抹掉，「只弹一次」下个会话又弹一次。 */
      for (var m in o) if (设[m] === undefined) 设[m] = o[m];
    }
    return 设;
  }
  function 存设置(设) { STORY.图.数值设置 = 设; 存() }
  function 找格(设) {
    var 网 = (参() && 参().预览网格) || []; if (!网.length) return null;
    var 下 = Number(设.契合夹[0]), 上 = Number(设.契合夹[1]), 密 = Number(设.事件密度), 最 = null, 距 = 1e9;
    for (var i = 0; i < 网.length; i++) {
      var g = 网[i];
      var d = Math.abs(g.密度 - 密) * 2 + Math.abs(g.夹[0] - 下) * 100 + Math.abs(g.夹[1] - 上) * 100;
      if (d < 距) { 距 = d; 最 = g }
    }
    return 最;
  }
  function 预览文案(设) {
    var g = 找格(设);
    if (!g) return '预览数据缺失 —— 重跑 node galgame前端项目/tools/生成数值常量.mjs';
    return '当前设置（估算，取最近一格 夹[' + g.夹[0].toFixed(2) + ',' + g.夹[1].toFixed(2) + '] 密度' + g.密度 + '）：'
      + '好感度到 60约 ' + g.精准到60 + ' 轮（错配玩家 ' + g.错配到60 + ' 轮）｜ 好感度到 80约 ' + g.精准到80
      + ' 轮 ｜ 性格影响倍数 ' + g.倍数;
  }
  function 默认字样(项) {
    var d = 项.默认, 文 = Array.isArray(d) ? '[' + d[0] + ', ' + d[1] + ']' : String(d);
    var 范 = 项.区间 ? '（范围 ' + 项.区间[0] + '~' + 项.区间[1] + '）' : '';
    return '默认 ' + 文 + 范;
  }
  /* ---------- 预览：一小排指标块（用户：「不允许出现大面积文字」）---------- */
  function 指标块们(设) {
    var g = 找格(设);
    if (!g) return '<span class="st-metric st-metric-warn">预览数据缺失</span>';
    return '<span class="st-metric"><i>好感度到 60</i><b>' + g.精准到60 + ' 轮</b></span>' +
      '<span class="st-metric"><i>好感度到 80</i><b>' + g.精准到80 + ' 轮</b></span>' +
      '<span class="st-metric"><i>性格影响</i><b>×' + g.倍数 + '</b></span>';
  }
  /* 滑杆 + 数字：min/max/step 全来自生成物的区间/步进（界面不手写数字） */
  function 画滑杆(键, 值, 项) {
    var 区 = 项.区间 || [0, 100], 步 = 项.步进 || 1;
    return '<input type="range" class="st-range" data-gfp="' + 逃(键) + '" min="' + 区[0] + '" max="' + 区[1] +
      '" step="' + 步 + '" value="' + 值 + '">' +
      '<b class="st-num-val" data-val="' + 逃(键) + '">' + 值 + '</b>';
  }
  /* 一行 = 名字 + 控件 + 问号。默认值/区间/说明**全收进问号**（用户：文字只留必要说明） */
  function 画参数行(项, 设) {
    var 键 = 项.键, 内 = '';
    if (键 === '难度档') {
      var 选们 = 项.选项 || [];
      内 = 选们.map(function (选) {
        var 中 = (String(设[键]) === String(选));
        return '<button class="st-cap' + (中 ? ' on' : '') + '" data-gfp="' + 逃(键) + '" data-gfv="' + 逃(选) + '">' +
          逃(选) + (中 ? ' ✓' : '') + '</button>';
      }).join('');
    } else if (键 === '契合夹') {
      var 夹 = 设[键] || 项.默认;
      内 = 画滑杆(键 + '.0', 夹[0], 项) + '<span class="st-tilde">~</span>' + 画滑杆(键 + '.1', 夹[1], 项);
    } else {
      内 = 画滑杆(键, 设[键], 项);
    }
    var 短名 = String(项.名 || 键).replace(/（[^）]*）/g, '').trim() || 键;
    return '<div class="st-num-row"><span class="st-num-name">' + 逃(短名) + 问号(默认字样(项) + '。' + (项.说明 || '')) +
      '</span><span class="st-num-ctl">' + 内 + '</span></div>';
  }
  var 数值面板开 = false;
  function 画参数面板() {
    if (!是g() || !参数表().length) return '';
    var 设 = 当前设置(), 表 = 参数表(), h = '', i;
    h += '<div id="st-galnum" class="st-num">';
    /* 用户 2026-10-18：数值与难度开局折叠；标题行保留关键指标，点开才看六个滑杆 */
    h += '<details class="st-num-fold" data-st-numfold="1"' + (数值面板开 ? ' open' : '') + '>';
    h += '<summary class="st-num-head"><b>数值与难度</b>' +
      问号('只对 galgame 卡生效：数值来自数值模型，改动立刻存进本工程。指标块是「取最近一格」的估算 —— 右边数值体检会说清是实测还是估算。六项的默认值、区间与说明都收在每一项的问号里。') +
      '<span class="st-num-metrics">' + 指标块们(设) + '</span>' +
      '<span class="st-num-foldtip">' + (数值面板开 ? '收起' : '展开调参') + '</span></summary>';
    for (i = 0; i < 表.length; i++) h += 画参数行(表[i], 设);
    h += '</details></div>';
    /* ============================================================
       **入口已搬走**（2026-10-24 用户）：
       「两者全部合并到日常界面……确认所有功能都合并后，就删掉思维导图那个页面的。」
       所以这里的 `💗 人物与关系` 按钮删掉了 —— 六档表现 / 详细人设 / 标签库 /
       偏好权重 / 日常印象 全部在「日常模组 → 二、人物与关系」里（同一份 UI、
       同一份数据 `CARDINFO.关系阶段表现`）。
       这里只留一行指路，因为导图的「门槛」还要用到当前档位 ——
       作者点到这里会想知道「那我上哪配六档」。
       ============================================================ */
    h += '<div class="st-rs-entry">' +
      '<span class="st-rs-note">六档表现 / 详细人设 / 标签库 已搬到 <b>日常模组 → 二、人物与关系</b>；' +
      '这里只读当前档位。</span>' +
      '</div>';
    h += 体检面板(设);
    return h;
  }
  function 写参数(路, 值) {
    var 设 = 当前设置(), n = Number(值);
    if (路 === '契合夹.0' || 路 === '契合夹.1') {
      var i = (路.slice(-1) === '0') ? 0 : 1;
      设.契合夹 = [Number(设.契合夹[0]), Number(设.契合夹[1])];
      if (isNaN(n)) return;
      设.契合夹[i] = n;
      if (设.契合夹[0] > 设.契合夹[1]) 设.契合夹[i] = 设.契合夹[1 - i];   /* 别让上下限打架 */
    } else if (路 === '难度档') {
      设.难度档 = String(值);
      var 预 = (参().难度预设 || {})[String(值)];
      if (预) { 设.事件密度 = 预.事件密度; 设.契合夹 = 深(预.契合夹) }   /* 选档 = 一键套用那一档的参数 */
    } else {
      if (isNaN(n)) return;
      设[路] = n;
    }
    var 表 = 参数表();
    for (var k = 0; k < 表.length; k++) {
      var 项 = 表[k];
      if (项.键 !== '契合夹' && 项.键 !== '难度档' && 项.区间 && typeof 设[项.键] === 'number') {
        设[项.键] = Math.min(项.区间[1], Math.max(项.区间[0], 设[项.键]));
      }
    }
    存设置(设); 重画();
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var 钮 = (t && t.closest) ? t.closest('[data-gfp][data-gfv]') : null;
    if (!钮) return;
    ev.preventDefault();
    写参数(钮.getAttribute('data-gfp'), 钮.getAttribute('data-gfv'));
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    var 框 = (t && t.closest) ? t.closest('input[data-gfp]') : null;
    if (!框) return;
    写参数(框.getAttribute('data-gfp'), 框.value);
  });
  /* 拖滑杆时只挪旁边那个数字（不重画、不写盘）—— 松手才落参数，拖起来才不卡 */
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    if (String(t.type || '') !== 'range') return;
    var 键 = t.getAttribute('data-gfp');
    if (!键) return;
    try {
      var 显 = document.querySelector('[data-val="' + 键 + '"]');
      if (显) 显.textContent = String(t.value);
    } catch (e) { }
  });

  /* ============================================================
     **首次进 galgame：弹一次难度选择（功能总规划 1-7）**
     ------------------------------------------------------------
     用户定的：切到 galgame 那一刻弹一次，选完就不再弹；「先跳过」= 保守档。
     戳打在这个工程的**既有字段**里（vault/storymap.json 的 数值设置.难度选择已弹）——
     不新开文件，服务端也只按参数表取那六项，不认这个键，所以只是个小戳。

     **老工程（没有这个字段）算「没弹过」，但只在切到 galgame 那一刻弹**：
     「第一次看到这个模式」不算切换 —— 打开一个本来就是 galgame 的工程时不弹。
     ============================================================ */
  var 上次模式 = null, 本次弹过 = false;
  function 已弹过() {
    var s = (STORY.图 && STORY.图.数值设置) || null;
    return !!(s && s.难度选择已弹);
  }
  function 记已弹() {
    if (!STORY.图) return;
    STORY.图.数值设置 = STORY.图.数值设置 || {};
    STORY.图.数值设置.难度选择已弹 = true;
    存();
  }
  /* 纯判据（单测直接用）：现在的模式 / 上一次看到的模式 / 盘上弹过没有 */
  function 该弹难度选择(现模式, 上, 已弹) {
    if (已弹 || 本次弹过) return false;
    if (现模式 !== 'galgame') return false;
    return 上 === 'normal';     /* 第一次看到（上 === null）不算切换 */
  }
  function 看到模式() {
    var 现 = 是g() ? 'galgame' : 'normal';
    var 旧框 = typeof document !== 'undefined' && document.getElementById('st-diffpick');
    if (旧框 && typeof 旧框.仍属当前 === 'function' && !旧框.仍属当前()) 旧框.remove();
    var 上 = 上次模式;
    上次模式 = 现;
    if (该弹难度选择(现, 上, 已弹过())) 弹难度选择();
  }
  /* 选了某一档（名 = null 表示「先跳过」= 默认档，也就是保守） */
  function 应用难度选择(名) {
    var o = 参();
    var 档 = 名 || (o && o.默认档) || '保守';
    写参数('难度档', 档);   /* 一键套用这一档（它自己会存一次） */
    记已弹();               /* 写参数会把「数值设置」换成新对象，戳要补在它之后 */
    return 档;
  }
  function 弹难度选择() {
    var 原图 = STORY.图;
    var 原工程 = typeof STORE !== 'undefined' ? STORE.project : '';
    var 原库 = typeof STORE !== 'undefined' ? STORE.vault : '';
    function 仍属当前() {
      return STORY.图 === 原图 && 是g() &&
        (typeof STORE === 'undefined' || (STORE.project === 原工程 && STORE.vault === 原库));
    }
    var o = 参(), 表 = 参数表(), 档项 = null, i;
    for (i = 0; i < 表.length; i++) if (表[i].键 === '难度档') 档项 = 表[i];
    var 选项 = (档项 && 档项.选项) || Object.keys((o && o.难度预设) || {});
    /* 没有界面（测试桩/极端情况）就当「先跳过」—— 别把这场选择吞掉 */
    if (typeof document === 'undefined' || !document.createElement || !document.body) {
      应用难度选择(null);
      return null;
    }
    var 遮 = document.createElement('div');
    遮.className = 'dlg-mask';
    遮.id = 'st-diffpick';
    遮.仍属当前 = 仍属当前;
    var 盒 = document.createElement('div');
    盒.className = 'dlg-box';
    盒.id = 'st-diffpick-box';
    var 头 = document.createElement('div');
    头.className = 'dlg-h';
    头.innerHTML = '先定一个难度' + 问号('切到 galgame 卡时只弹这一次：三个预设点一下，就把「事件密度 + 契合夹」一起套好（保守＝难度不动；均衡＝事件更密、节奏快一点；性格优先＝性格影响最大、也最容易）。不选也行，点「先跳过」就按保守档走；以后在导图的「数值与难度」面板里随时能改。');
    盒.appendChild(头);
    var 体 = document.createElement('div');
    体.className = 'dlg-b';
    体.innerHTML = '<div style="opacity:.75">选完存进这张卡（vault/storymap.json 的数值设置），不会再弹。</div>';
    盒.appendChild(体);
    var 底 = document.createElement('div');
    底.className = 'dlg-f';
    盒.appendChild(底);
    遮.appendChild(盒);   /* 盒要挂进遮罩里 —— 少了这一句界面就是一片空白（测试抓到的） */
    var 收了口 = false;
    function 收摊(值) {
      if (收了口) return;
      收了口 = true;
      if (!仍属当前()) {
        if (遮.parentNode) 遮.parentNode.removeChild(遮);
        return;
      }
      应用难度选择(值);
      try { if (遮.parentNode) 遮.parentNode.removeChild(遮) } catch (err) {}
      重画();
      提(值 ? ('难度：' + 值) : '难度：按保守档走（想改就在数值与难度面板里调）');
    }
    for (i = 0; i < 选项.length; i++) {
      (function (名) {
        var b = document.createElement('button');
        b.className = 'run-btn';
        b.type = 'button';
        b.setAttribute('data-st-diff', 名);
        b.textContent = 名 + ((o && o.默认档 === 名) ? '（默认）' : '');
        b.onclick = function () { 收摊(名) };
        底.appendChild(b);
      })(选项[i]);
    }
    var 跳 = document.createElement('button');
    跳.className = 'run-btn ghost';
    跳.type = 'button';
    跳.setAttribute('data-st-diff', 'skip');
    跳.textContent = '先跳过（按保守档）';
    跳.onclick = function () { 收摊(null) };
    底.appendChild(跳);
    /* 先记「弹过了」再挂上去 —— 没答完就重画也不会再弹第二次；戳同时落盘 */
    本次弹过 = true;
    记已弹();
    document.body.appendChild(遮);
    return 盒;
  }

  /* ============================================================
     **把「卡的类型」条和数值面板浮到 fixed 面板之上（真机截图抓出来的）**
     ------------------------------------------------------------
     #story 这些页是 .params：position:fixed + z-index:40，把顶栏以下整块盖住。
     而 storymap.js 把「卡的类型」条插在 body 里、数值面板跟在它后面 ——
     都是**普通流里的兄弟**，于是整条（连带模式开关按钮）被压在 fixed 面板底下：
     DOM 里有、脚本点得到，**人眼看不见、鼠标点不到**。
     这里把它们浮上去（relative + z-index 41，比 .params 高一层），
     并把导图内容往下让出它们的高度 —— 不然浮上来的那块会盖住导图第一屏。
     （只动我自己这份文件碰得到的东西；条本身还是 storymap.js 在造。）
     ============================================================ */
  function 浮到面板上(盒) {
    if (typeof document === 'undefined' || !document.getElementById) return 0;
    var 条 = document.getElementById('st-modebar');
    if (!条) return 0;
    var 块们 = [条, document.getElementById('st-galnum'), document.getElementById('st-galphys')];
    /* 搬进 #story（滚动区）：跟着内容滚动；被 renderStorymap 的 innerHTML 冲掉时，
       storymap.js 渲染尾部会重建并再调一次本函数（2026-10-18 修版）。 */
    if (盒 && 盒.insertBefore) {
      for (var q0 = 块们.length - 1; q0 >= 0; q0--) {
        var z0 = 块们[q0];
        if (!z0 || z0.parentNode === 盒) continue;
        try { 盒.insertBefore(z0, 盒.firstChild) } catch (e0) {}
      }
    }
    var 在页面里 = !!(盒 && 条.parentNode === 盒);
    var 高 = 0, i;
    for (i = 0; i < 块们.length; i++) {
      var e = 块们[i];
      if (!e) continue;
      if (e.style) {
        e.style.position = 'relative'; e.style.zIndex = '41';
        /* **必须不透明。** 面板本身没写背景色，导图内容会从底下透出来，
           两层字叠在一起（第一版真机截图就是这样）。 */
        if (!e.style.background) e.style.background = 'var(--bg, #ffffff)';
      }
      if (e.getBoundingClientRect) { var r = e.getBoundingClientRect(); if (r && r.height) 高 += r.height }
    }
    if (盒 && 盒.style && 高 > 0 && !在页面里) 盒.style.paddingTop = Math.round(高 + 16) + 'px';
    if (在页面里 && 盒 && 盒.style) 盒.style.paddingTop = '';
    return 高;
  }

  /* ============================================================
     **规整图 会把「它不认识」的字段丢掉 —— 这里兜住。**
     ------------------------------------------------------------
     真机上抓到的：载入导图走 STORY.图 = 规整图(d.图)，而 规整图 是**新建一个对象**
     （只有 format/version/起点/节点/连线/时间轴），于是：
       · 「模式」（galgame）一刷新就丢 —— 打开 galgame 卡看着像正常卡；
       · 「数值设置」（作者调的六项 + 「难度选择已弹」那个戳）一刷新就丢，
         而且**下一次存图会把它们从文件里一起抹掉**（存导图 发的是内存里这份）；
       · 「直线」（作者选的走线风格）同理。
     这里包一层：规整完之后，把原对象里多出来的键原样带回去。
     挂钩只做「别丢字段」，不改 规整图 原本的任何一条处理。
     （storymap.js 不在本线写入范围，所以修在自己这份里 —— 见交付报告。）
     ============================================================ */
  var 旧规整图 = (typeof 规整图 === 'function') ? 规整图 : null;
  if (旧规整图) {
    规整图 = function (g) {
      var 图 = 旧规整图(g);
      if (g && typeof g === 'object' && 图 && typeof 图 === 'object') {
        for (var k in g) if (图[k] === undefined) 图[k] = g[k];
      }
      return 图;
    };
  }


  /* ---------- 数值体检（功能总规划 1-8）：挂在参数面板下面 ---------- */
  function 体检面板(设) {
    try {
      var t = (typeof window !== 'undefined' && window.数值体检) ? window.数值体检 : null;
      if (!t || typeof t.面板 !== 'function') return '';
      return t.面板(设 || 当前设置());
    } catch (err) {
      return '<div class="st-li" style="color:#d9534f">数值体检算不出来：' + 逃(String(err && err.message || err)) + '</div>';
    }
  }

  /* 给测试用的出口（页面里也用得上：其余模块可以调） */
  var GAL导图 = {
    是galgame: 是g, 自查: 自查, 自动编号: 自动编号, 序号字: 序号字, 读序号: 读序号,
    时间种类: 时间种类, 标记句: 标记句, 点字段: 点字段, 写输入: 写输入, 后果动作: 后果动作,
    详情: GAL详情, 参数面板: 画参数面板, 当前设置: 当前设置, 写参数: 写参数, 预览文案: 预览文案,
    体检面板: 体检面板, 看到模式: 看到模式, 该弹难度选择: 该弹难度选择,
    素材选一: 素材选一, 画素材: 画素材,
    画CG: 画CG, 画演出: 画演出, 演出规定文本: 演出规定文本, 演出落库状态: 演出落库状态, 写演出进设定库: 写演出进设定库, CG解锁名: CG解锁名, CG建解锁变量: CG建解锁变量, CG键们: CG键们,
    画入队: 画入队, 入队规定文本: 入队规定文本,
    入队: (typeof window !== 'undefined' && window.入队事件) ? window.入队事件 : null,
    应用难度选择: 应用难度选择, 弹难度选择: 弹难度选择, 已弹过: 已弹过, 浮到面板上: 浮到面板上
  };
  try { if (typeof window !== 'undefined') window.GAL导图 = GAL导图; } catch (err) {}
})();
/* 资料详情「被哪些事件引用」→ 点事件名直接选中它 */
try { document.addEventListener('click', function (ev) { var b = ev.target && ev.target.closest ? ev.target.closest('[data-资料事件]') : null; if (!b) return; STORY.选中 = b.getAttribute('data-资料事件'); try { renderStorymap() } catch (e) {} }); } catch (e) {}

try {
  document.addEventListener('toggle', function (ev) {
    var d = ev.target;
    if (d && d.matches && d.matches('details[data-st-numfold]')) 数值面板开 = !!d.open;
  }, true);
} catch (e) {}
