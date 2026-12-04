/* ============================================================
   入口接引.js · 首页「今天做哪种卡？」+ 做卡四步 + 三句话原则
   （B41-1 / B41-6，2026-10-27）
   ------------------------------------------------------------
   作者走查原话（《ElecKoi-入口地图-小白找得到吗-20261025.md》）：
     「你按照这些顺序做，这些按钮和地点，明显吗？在一起吗？小白怎么寻找？」
   结论：**不明显，也不在一起** —— 一条 galgame 卡的主流程拆在 6 个页签里，
   而且每一步做完，**没有任何一句「下一步去哪」**。

   这一块就回答两个问题（摆在制卡页最上面，也就是打开工具第一眼的地方）：
     ① 今天做哪种卡？—— 三条路选一条
     ② 那条路要走哪几步？—— 每步给一个「去做」，做完打勾、下一步亮起来

   **三件不做的事**（作者的硬规矩）：
     · 不假装：判不出完成的步（出卡）就不给勾，明说「工具不记账」；
     · 不静默：点了没反应的路，至少说一句话；
     · 不重复实现：立绘那段借 apps.js 的 预选插入素材；卡型那段**直接调
       storymap.js 的 设卡类型()**（三处开关共用的那一个），这里不另造一套。

   ------------------------------------------------------------
   **选路 = 也把卡型对齐**（Q101，作者 2026-10-30 指出）
     「点了纯聊天卡，后面的 galgame 模式怎么没关掉？」
   原来 `需GAL` 这个字段只拿来显示一句提示，卡型那个开关一动不动。
   现在选路时真的去拨它，规则「往下走自动、往上走确认」：
     · 选普通卡的路（chat / battle）+ 卡是 galgame → **自动**切回普通卡
       （复杂 → 简单不丢东西：撤掉的是第二个格式词条）
     · 选 galgame 路 + 卡是普通 → **先问一句**（会建第二个格式词条、
       把体检提到 galgame 格式，已有事件可能大片报红）
     · 卡型本来就对 → 什么都不做、也不多说一句（点来点去看一眼不改卡）

   用在什么地方：制卡页顶部（index.html 的 #首页接引，只在 STATE.mode==='author' 时显示）。
   怎么改：改文案 / 加一条路，只改下面 路径表 与 步表；改「点了去哪」改 去()。
   改了影响什么：只有这一块界面。不碰 CARD、不碰素材、不写盘 ——
                 唯一会写的是「上次选了哪条路」（localStorage，按卡名分）。
   ============================================================ */
(function () {
  'use strict';
  var 根 = (typeof window !== 'undefined') ? window : globalThis;

  /* ---------------- 三条路（今天做哪种卡） ----------------
     名字统一成「普通卡（纯聊天）」：全仓只有一个叫法 —— 卡型只有两档，
     **不是 galgame 就是普通卡**（`gal-switch` 的 tooltip 也这么写）。
     `需GAL` 不再只是提示用：选路时按它去拨 设卡类型()。 */
  var 路径表 = [
    { 键: 'chat', 名: '普通卡（纯聊天）', 一句: '只聊天，不打也不选路线',
      步: ['人物', '设定', '出卡'], 需GAL: false },
    { 键: 'battle', 名: '聊天 + 战斗', 一句: '平时是普通聊天，打起来才切进战斗模组（卡型仍是普通卡）',
      步: ['人物', '战斗', '出卡'], 需GAL: false },
    { 键: 'galgame', 名: 'galgame 剧情卡', 一句: '有立绘、有 CG、能分支的剧情卡',
      步: ['人物', '立绘', '剧情', '出卡'], 需GAL: true }
  ];

  /* ---------------- 每一步：叫什么 / 干什么 / 按钮写什么 / 到那儿做什么 ---------------- */
  var 步表 = {
    人物: {
      名: '建人物', 什么: '先有「谁」—— 剧情里才有人可写',
      钮: '去建人物', 去: '左栏「＋ 新增条目」→ 选「人物 · 主要」，填个名字和一句话就够了'
    },
    立绘: {
      名: '传立绘', 什么: '一个人一张图，可按需添加多种表情；没有图，剧情里他就是一个空槽',
      钮: '去传立绘', 去: '跳到「美化 → 插入素材」—— 类别和人物已经帮你选好，你只要挑表情、传图'
    },
    剧情: {
      名: '排剧情', 什么: '什么时候放什么图、走哪条线 —— 这一段谁在场、放哪张 CG',
      钮: '去排剧情', 去: '进思维导图：点一格 → 右栏「🎬 素材调整」→ 选 CG / 背景 / BGM，不用写格式'
    },
    设定: {
      名: '写设定', 什么: '地点、规矩、世界观 —— AI 说话的依据',
      钮: '去写设定', 去: '左栏「＋ 新增条目」：地点选「实体 · 地点」，规矩选「概念」'
    },
    战斗: {
      名: '装战斗', 什么: '打起来时切进战斗模组（战斗规则 / 队伍 / 数值）',
      钮: '去装战斗', 去: '进「战斗模组」：先挑战斗规则，再填本卡队伍'
    },
    出卡: {
      名: '出卡', 什么: '把卡 + 前端打成包，导入 ElecKoi 就能玩',
      钮: '去出卡', 去: '点左栏最上面那颗「⬇ 导出交付包（卡 + 前端）」；导之前先看「美化 → 出卡前自检」'
    }
  };

  /* ---------------- 三句话原则（B41-6） ----------------
     和「插入素材」那张带路卡说的是同一件事（apps.js 里那份）。
     两处都留：一处在**入口**（还不知道这工具怎么分工的时候看），
     一处在**插入素材**（已经站在那一屏、正纠结放哪儿的时候看）。 */
  var 三句话 = [
    ['角色 / 物品', '设定库', '要进卡的东西（谁、什么地方、什么规矩）'],
    ['什么时候放什么图 / 什么音乐', '思维导图', '节奏和画面 —— 不用写任何格式'],
    ['美术文件本身（立绘 / 背景 / CG）', '插入素材', '登记一次，两边都能用']
  ];

  function 文(x) { return x == null ? '' : String(x); }
  function 逃(s) {
    s = 文(s);
    try { if (typeof 根.esc === 'function') return 根.esc(s) } catch (e) {}
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function 说(话) {
    try { if (typeof 根.说一句 === 'function') { 根.说一句(话); return } } catch (e) {}
    try { if (根.console && 根.console.log) 根.console.log(话) } catch (e2) {}
  }
  function 是GAL() {
    try { if (typeof 根.是GAL卡 === 'function') return !!根.是GAL卡() } catch (e) {}
    return false;
  }

  /* ============================================================
     卡型：选路时真去拨那个开关
     ------------------------------------------------------------
     卡型只有一个真源：`STORY.图.模式`（存 storymap.json）。
     `设卡类型()`（storymap.js）已经把五件事做全了 —— 切模式 / 同步 MAKE /
     建或撤第二个格式词条 / 制作区换模板 / 重渲染 + 说一句。
     **这里只决定「要不要拨」「先问不问」，绝不重写一遍。**
     ============================================================ */
  function 导图在() {
    try { return !!(根.STORY && 根.STORY.图) } catch (e) { return false }
  }
  var 选路忙 = false;
  /* 切卡型要 await 设卡类型；await 期间作者可能换了工程 / 卡 ——
     先把这两样和导图记下来，回来对不上就当这张卡没切，绝不往另一张卡写路径。 */
  function 上下文() {
    try {
      return {
        STORE: 根.STORE,
        project: (根.STORE && 根.STORE.project) || null,
        vault: (根.STORE && 根.STORE.vault) || null,
        CARD: 根.CARD,
        卡名: 卡名(),
        CARDINFO: 根.CARDINFO,
        图: 根.STORY && 根.STORY.图
      }
    } catch (e) { return null }
  }
  function 同上下文(前) {
    if (!前) return false;
    try {
      return 前.STORE === 根.STORE &&
        前.project === ((根.STORE && 根.STORE.project) || null) &&
        前.vault === ((根.STORE && 根.STORE.vault) || null) &&
        前.CARD === 根.CARD &&
        前.卡名 === 卡名() &&
        前.CARDINFO === 根.CARDINFO &&
        前.图 === (根.STORY && 根.STORY.图);
    } catch (e) { return false }
  }
  /* 拨开关。返回 true = 真的切成了（r.ok 且不是本地降级）；
     false = 没切成 —— moved / busy 由调用方当作「没切」处理，不额外提示。 */
  async function 切卡型(要) {
    if (!导图在()) {
      /* 设卡类型 自己的前提就是「图不在就什么都不做」——这里别让它白跑一趟，
         也别假装切好了：直说卡型存在导图里、现在拨不动。 */
      说('这张卡的导图还没载入 —— 卡型存在导图里，现在切不了。等导图载入（或先去「思维导图」页看一眼）再点一次这条路。');
      return false;
    }
    if (typeof 根.设卡类型 !== 'function') {
      说('切卡型那个开关没载入 —— 卡型没改。去「美化」页顶部那个 galgame 开关手动切。');
      return false;
    }
    var 前 = 上下文();
    var r;
    try {
      r = await 根.设卡类型(!!要);
    } catch (e) {
      if (!同上下文(前)) return false;
      说('切卡型出错：' + ((e && e.message) || e));
      return false;
    }
    if (!同上下文(前)) return false;
    return !!(r && r.ok === true && !r.local);
  }
  /* 问一句。没有 confirm（无头 / 自检环境）就当「没同意」——
     不替作者改他的卡，下面那块 hg-note 仍然给一个能点的按钮。 */
  function 问同意(话) {
    try { if (typeof 根.confirm === 'function') return !!根.confirm(话) } catch (e) {}
    return false;
  }
  function 往上走的话() {
    return '把这张卡切成 galgame 卡？\n\n' +
      '切了会：① 按窗口设置同步对应格式；② 体检按 galgame 格式要求，已有的事件可能大片报红；' +
      '③ 美化页和思维导图的开关一起变。\n\n' +
      '不想了就再选回「普通卡（纯聊天）」—— 切回去是安全的。';
  }
  function 卡名() {
    try { return 文(根.CARD && 根.CARD.name) || 'untitled' } catch (e) { return 'untitled' }
  }

  /* ---------------- 上次选了哪条路（按卡名分） ---------------- */
  var 存键 = function (后) { return 'eleckoi.首页.' + 后 + '.' + 卡名() };
  function 存(键, 值) { try { 根.localStorage.setItem(存键(键), 值) } catch (e) {} }
  function 取(键) { try { return 根.localStorage.getItem(存键(键)) || '' } catch (e) { return '' } }

  /* 默认 = 这张卡的卡型（不猜：galgame 卡就摆 galgame 那条路） */
  function 当前路径() {
    var 存过 = 取('路径');
    if (存过 && 路径表.some(function (x) { return x.键 === 存过 })) return 存过;
    return 是GAL() ? 'galgame' : 'chat';
  }
  function 设路径(键) {
    var 有 = 路径表.some(function (x) { return x.键 === 键 });
    if (!有) return false;
    存('路径', 键);
    return true;
  }
  function 收起着() { return 取('收起') === '1' }
  function 设收起(值) { 存('收起', 值 ? '1' : '0') }

  /* ============================================================
     选一条路 —— 卡型对齐（确认后成功）→ 记住 → 重画（Q101）
     ------------------------------------------------------------
     顺序：先验路径存在；需要切型时先确认并等切成功，再记路径，最后重画。
     卡型本来就对 → **一次 设卡类型 都不调、一句多余的话都不说**（幂等）：
     作者只是点一下看看这条路要走哪几步，不该因此改他的卡。
     ============================================================ */
  async function 选路(键) {
    if (选路忙 || 根.设卡类型忙 === true) { 说('正在切换卡型 —— 等切换结束再选。'); return false }
    var 有 = 路径表.some(function (x) { return x.键 === 键 });
    if (!有) { 说('这条路线不认识（' + 键 + '）—— 换一条试试。'); return false }
    var 路 = 一条路(键);
    /* 卡型存在导图里：图没载入时既判不出来、也切不动 —— 说一句实话，不假装 */
    if (!导图在()) {
      说('这张卡的导图还没载入 —— 判不出卡型，也切不了。等导图载入（或先去「思维导图」页看一眼）再点一次这条路。');
      return false;
    }
    var 现在 = 是GAL();
    if (!!路.需GAL === 现在) {
      /* 幂等：不动卡型，只记路径 + 重画 */
      if (!设路径(键)) return false;
      画();
      return true;
    }
    /* 往上走（简单 → 复杂）：先说清代价，同意了才切；往下走自动，不问 */
    if (路.需GAL && !问同意(往上走的话())) return false;
    选路忙 = true;
    try {
      var 前 = 上下文();
      var 成 = await 切卡型(!!路.需GAL);
      /* 失败 / moved / busy / 切换期间换了卡：都不把新路线当成已选 */
      if (!成) return false;
      if (!同上下文(前)) return false;
      if (是GAL() !== !!路.需GAL) return false;
      if (!设路径(键)) return false;
      画();
      return true;
    } finally {
      选路忙 = false;
    }
  }

  /* ============================================================
     现状 —— 只读。判不出来的返回 可判:false（宁可不给勾，也不给假勾）
     ============================================================ */
  function 人物们() {
    var 出 = [];
    try {
      (根.CARD && 根.CARD.entries || []).forEach(function (e) {
        if (!e || e.enabled === false) return;
        if (文(e.board) !== 'entity') return;
        var 子 = 文(e.sub);
        if (子 !== 'person_main' && 子 !== 'person_minor') return;
        出.push(e);
      });
    } catch (e) {}
    return 出;
  }

  /* 立绘齐不齐 —— **借出卡自检那一份判据**（同一个真源，不另写一套） */
  function 立绘现状() {
    var 人 = 人物们();
    var 出 = { 可判: false, 人物数: 人.length, 立绘数: 0, 缺们: [], 缺表情数: 0 };
    try {
      var 自 = 根.出卡自检;
      if (!自 || typeof 自.扫描 !== 'function') return 出;
      var d = (typeof 自.取数据 === 'function') ? 自.取数据() : null;
      var 词条们 = d ? d.词条们 : (根.CARD && 根.CARD.entries) || [];
      var 素材们 = d ? d.素材们 : [];
      var 果 = 自.扫描(词条们, 素材们, { 可查绑定: !(d && d.可查绑定 === false), 卡型: 'galgame' });
      出.可判 = true;
      出.人物数 = 果.统计.人物;
      出.立绘数 = 果.统计.立绘;
      出.缺们 = 果.问题.filter(function (x) { return x.类 === '立绘' }).map(function (x) { return 文(x.参) });
      出.缺表情数 = 果.问题.filter(function (x) { return x.类 === '表情' }).length;
    } catch (e) {}
    return 出;
  }

  function 剧情现状() {
    var 出 = { 可判: false, 格: 0 };
    try {
      var 图 = 根.STORY && 根.STORY.图;
      if (图 && Array.isArray(图.节点)) { 出.格 = 图.节点.length; 出.可判 = true }
    } catch (e) {}
    return 出;
  }
  function 非人物数() {
    var n = 0;
    try {
      (根.CARD && 根.CARD.entries || []).forEach(function (e) {
        if (!e || e.enabled === false) return;
        if (文(e.board) === 'entity' && /^person_/.test(文(e.sub))) return;
        n++;
      });
    } catch (e) {}
    return n;
  }

  /* 每一步的完成情况：{ 成: true/false/null, 话: '…' }   null = 判不出来 */
  function 步状态(键) {
    if (键 === '人物') {
      var n = 人物们().length;
      return { 成: n > 0, 话: n ? (n + ' 个人物') : '还没有人物' };
    }
    if (键 === '立绘') {
      var 立 = 立绘现状();
      if (!立.可判) return { 成: null, 话: '立绘在「美化 → 插入素材」里看' };
      if (!立.人物数) return { 成: false, 话: '先建人物' };
      if (!立.立绘数) return { 成: false, 话: '一张立绘都没有' };
      if (立.缺们.length) return { 成: false, 话: 立.缺们.length + ' 个人还没有立绘：' + 立.缺们.slice(0, 3).join('、') };
      if (立.缺表情数) return { 成: true, 话: 立.立绘数 + ' 张立绘（还有 ' + 立.缺表情数 + ' 个人缺表情，不算没做）' };
      return { 成: true, 话: 立.立绘数 + ' 张立绘，齐了' };
    }
    if (键 === '剧情') {
      var 剧 = 剧情现状();
      if (!剧.可判) return { 成: null, 话: '导图还没读出来' };
      return { 成: 剧.格 > 0, 话: 剧.格 ? (剧.格 + ' 格剧情') : '导图还是空的' };
    }
    if (键 === '设定') {
      var m = 非人物数();
      return { 成: m > 0, 话: m ? (m + ' 条设定') : '还没有别的设定' };
    }
    /* 战斗 / 出卡：判不出来就给 null —— 不编一个勾 */
    return { 成: null, 话: 键 === '出卡' ? '导出包直接下载到你的下载目录，工具不记账' : '看「战斗模组」页里装了几包' };
  }

  /* ============================================================
     画
     ============================================================ */
  function 一条路(路) { return 路径表.filter(function (x) { return x.键 === 路 })[0] || 路径表[0] }

  function 选路HTML(当前) {
    return 路径表.map(function (p) {
      var 开 = (p.键 === 当前);
      /* tooltip 写清「选它会不会动卡型」—— 别再说「不改这张卡的类型」（那是旧的谎） */
      var 卡型话 = p.需GAL
        ? '选它会把整张卡切成 galgame —— 会先问你一句'
        : '选它会把 galgame 卡自动切回普通卡（往下走是安全的）；卡型本来就对就不动';
      return '<button class="hg-pick' + (开 ? ' on' : '') + '" data-home-pick="' + 逃(p.键) + '"' +
        ' title="' + 逃(p.名 + '：' + p.一句 + '（' + 卡型话 + '）') + '">' +
        '<b>' + 逃(p.名) + '</b><em>' + 逃(p.一句) + '</em></button>';
    }).join('');
  }

  function 步骤HTML(路) {
    var 步们 = 路.步;
    /* 「下一步」= 第一个没做完的；以后的全是待办 */
    var 下一 = -1;
    for (var i = 0; i < 步们.length; i++) {
      if (步状态(步们[i]).成 !== true) { 下一 = i; break }
    }
    var h = '<ol class="hg-steps">';
    步们.forEach(function (键, i) {
      var 定 = 步表[键] || { 名: 键, 什么: '', 钮: '去做', 去: '' };
      var 状 = 步状态(键);
      var 类 = 状.成 === true ? ' hg-done' : (i === 下一 ? ' hg-next' : ' hg-todo');
      h += '<li data-home-step="' + 逃(键) + '" class="hg-step' + 类 + '">' +
        '<i>' + (i + 1) + '</i>' +
        '<b>' + 逃(定.名) + '</b>' +
        '<span class="hg-what">' + 逃(定.什么) + '</span>' +
        '<em class="hg-state">' + (状.成 === true ? '✓ ' : (状.成 === null ? '· ' : '')) + 逃(状.话) + '</em>' +
        '<button class="hg-go" data-home-go="' + 逃(键) + '"' +
        ' title="' + 逃(定.钮 + ' → ' + 定.去) + '">' + 逃(定.钮) + '</button>' +
        '</li>';
    });
    h += '</ol>';
    return h;
  }

  function 规矩HTML() {
    return '<div class="hg-rule">' +
      '<b>记不住放哪儿就看这三行</b>' +
      三句话.map(function (r) {
        return '<div><span>' + 逃(r[0]) + '</span> → <strong>' + 逃(r[1]) + '</strong>' +
          '<em>' + 逃(r[2]) + '</em></div>';
      }).join('') +
      '</div>';
  }

  function 首页HTML(喂) {
    喂 = 喂 || {};
    var 路 = 一条路(喂.路径 || 当前路径());
    var gal = 是GAL();

    /* 收起时只留一条：一眼知道「做卡四步」在这，点开就有 */
    if (收起着()) {
      return '<section class="hg hg-folded" data-home-guide="1">' +
        '<div class="hg-foldrow">' +
        '<b>做一张卡：' + 逃(路.步.map(function (k) { return (步表[k] || {}).名 || k }).join(' → ')) + '</b>' +
        '<button class="hg-fold" data-home-fold="0" title="展开：今天做哪种卡 + 每步一个「去做」">展开</button>' +
        '</div></section>';
    }

    var h = '<section class="hg" data-home-guide="1">';
    h += '<div class="hg-head">' +
      '<b>今天做哪种卡？</b>' +
      '<span>选一条，下面就按那条路给你排好步骤。做完一步点「去做」—— 不用记它在哪个页签。</span>' +
      '<button class="hg-fold" data-home-fold="1" title="收起来，只留一条「做一张卡：建人物 → 传立绘 → …」；想看再点展开">收起 ▾</button>' +
      '</div>';
    h += '<div class="hg-picks">' + 选路HTML(路.键) + '</div>';

    /* 选的路和卡型还是对不上 —— 只有两种可能：选 galgame 时你点了「取消」，
       或者导图 / 切卡型开关还没载入、根本拨不动。这里给一句实话 + 一个能点的
       开关（和「美化」页顶部那个是同一个），**不假装已经切好了**。 */
    if (路.需GAL && !gal) {
      h += '<div class="hg-note">这张卡现在是<b>普通卡</b> —— 上面这条 galgame 的路要先切成 galgame 卡才会真的生效' +
        '（立绘 / CG / 好感度都是 galgame 才有的）。' +
        '<button class="hg-switch" data-gal-switch="1" title="切换整张卡的类型（和「美化」页顶部那个是同一个开关）">切成 galgame 卡</button>' +
        '<em>没切是因为你点了取消、或导图还没载入。切了会改整张卡的类型，不是只改这一块。</em></div>';
    } else if (!路.需GAL && gal) {
      h += '<div class="hg-note">这张卡还是 <b>galgame 卡</b> —— 没自动切回普通卡（导图还没载入，或切卡型的开关没载入）。' +
        '下面这条是普通卡的路。' +
        '<button class="hg-switch" data-gal-switch="1" title="切换整张卡的类型（和「美化」页顶部那个是同一个开关）">切成普通卡</button></div>';
    }

    h += 步骤HTML(路);
    h += 规矩HTML();
    h += '</section>';
    return h;
  }

  /* ============================================================
     去 —— 每一步真的送到该去的地方
     ------------------------------------------------------------
     顺序不能反（和 B41-2 同一个坑）：**先预选，再切页**。
     切页里 render() 一跑就照那几个值画下拉；反过来先切再赋值，
     作者看到的还是上一次的类别。
     ============================================================ */
  function 切(页, 之后) {
    根.切页(页, 之后);
  }
  function 滚到(id) {
    try {
      根.setTimeout(function () {
        try {
          var el = 根.document.getElementById(id);
          if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        } catch (e) {}
      }, 90);
    } catch (e) {}
  }
  /* 去新增条目：切到制卡页，把左栏那个「＋ 新增条目」点开（不然还得自己找） */
  function 去新增(说一句什么) {
    切('author', function () {
      try {
        根.setTimeout(function () {
          try { var b = 根.document.getElementById('add-entry'); if (b && b.click) b.click() } catch (e) {}
          滚到('add-entry');
        }, 90);
      } catch (e) {}
    });
    if (说一句什么) 说(说一句什么);
  }

  function 该传给谁() {
    var 人 = 人物们();
    if (!人.length) return '';
    var 缺 = 立绘现状().缺们 || [];
    for (var i = 0; i < 人.length; i++) if (缺.indexOf(文(人[i].title)) >= 0) return 文(人[i].title);
    return 文(人[0].title);
  }

  function 去(步) {
    步 = 文(步);
    if (步 === '人物') { 去新增(步表.人物.去); return }
    if (步 === '设定') { 去新增(步表.设定.去); return }
    if (步 === '立绘') {
      var 谁 = 该传给谁();
      if (!谁) { 说('还没有人物条目 —— 先建一个人物（这一步就是「建人物」），再回来传立绘。'); return }
      try {
        if (typeof 根.预选插入素材 === 'function') {
          根.预选插入素材({ 类: '立绘', 绑定: 谁, 表情: '', 清空文件: true });
        }
      } catch (e) {}
      切('apps', function () { 滚到('ins-anchor') });
      说('已经帮你选好「立绘 + ' + 谁 + '」—— 到那边只挑表情、传图。');
      return;
    }
    if (步 === '剧情') {
      切('story');
      说('导图是空的就先点「＋ 加一个事件」建一格；点中那一格，右栏「🎬 素材调整」里选 CG / 背景 / 音乐。');
      return;
    }
    if (步 === '战斗') { 切('battle'); return }
    if (步 === '出卡') {
      说('导出之前先看「美化 → 出卡前自检」：谁没立绘、缺哪些表情、哪些 CG 没绑，点「去补」补完再导。');
      切('author', function () { 滚到('ch-export') });
      return;
    }
    /* 认不出的步：不静默 */
    说('这一步还没接好（' + 步 + '）—— 现在只能自己去上面的标签栏找。');
  }

  /* ============================================================
     挂到页面上
     ------------------------------------------------------------
     只在制卡页显示（那是打开工具的地方）。别的页整块收掉 ——
     它讲的是「做卡的顺序」，摆在变量页 / 正则页只是噪声。
     ============================================================ */
  function 该显示() {
    try {
      if (根.document && 根.document.getElementById && 根.document.getElementById('maker-workbench-root')) return false
    } catch (e0) {}
    try { return !!(根.STATE && 根.STATE.mode === 'author') } catch (e) { return false }
  }
  function 画() {
    var 盒 = null;
    try { 盒 = 根.document.getElementById('首页接引') } catch (e) {}
    if (!盒) return;
    if (!该显示()) { 盒.className = 'entry-home hidden'; 盒.innerHTML = ''; return }
    盒.className = 'entry-home';
    盒.innerHTML = 首页HTML();
  }

  /* ---------------- 点击 ----------------
     和 出卡自检.js 一样挂在 document 上（渲染会整块换掉 innerHTML，
     挂在按钮上会随重画丢监听器）。 */
  try {
    if (根.document && 根.document.addEventListener) {
      根.document.addEventListener('click', function (ev) {
        var t = ev && ev.target;
        if (!t || !t.closest) return;
        var 折 = t.closest('[data-home-fold]');
        if (折) { 设收起(文(折.getAttribute('data-home-fold')) === '1'); 画(); return }
        var 选 = t.closest('[data-home-pick]');
        if (选) {
          /* 禁用态不响应（有的控件是 div，不会自己吞掉点击） */
          if (选.disabled || 选.hasAttribute('disabled') || 选.getAttribute('aria-disabled') === 'true') return;
          选路(文(选.getAttribute('data-home-pick'))); return;
        }
        var 走 = t.closest('[data-home-go]');
        if (走) {
          if (选路忙) { 说('正在切换卡型 —— 等切换结束再走。'); return }
          去(走.getAttribute('data-home-go') || ''); return;
        }
      });
    }
  } catch (e) {}

  根.入口接引 = {
    版本: 1,
    路径表: 路径表,
    步表: 步表,
    三句话: 三句话,
    首页HTML: 首页HTML,
    画: 画,
    去: function (步) {
      /* 选路切型期间不跳页：等切换结束再走（导航映射不变） */
      if (选路忙) { 说('正在切换卡型 —— 等切换结束再走。'); return false }
      return 去(步);
    },
    当前路径: 当前路径,
    设路径: 设路径,
    选路: 选路,
    切卡型: 切卡型,
    步状态: 步状态,
    立绘现状: 立绘现状,
    剧情现状: 剧情现状,
    该传给谁: 该传给谁
  };
})();
