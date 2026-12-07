/* 宝可梦状态栏.js · 双方战斗状态栏（2026-11-01）
   ============================================================================
   上：对手 / 下：我方 / 侧：回合·天气·场地·极巨余量·太晶。

   **它只是显示器。** 数字从 `宝可梦面板.解析()` 那一层来（或直接给态对象），
   这里除了「血条 / 经验条要算个百分比」之外**不做任何数值运算** —— 伤害、扣血、
   谁先倒，全在战斗结算那一层，这里连碰都不碰。（经验条的进度也不是这里发明的：
   它转 `养成值.上限` + `经验成长.升级到` 两个既有出口，本文件只乘 100 画宽度。）

   为什么不写进 状态栏.js：那个文件是「洛托姆手机」的整页面板（背包/附近/人际），
   数据来源是 `从战斗` / `从装配`；战斗里要的是**一眼看双方**的一条横带。
   两块东西的排版、字段、显示时机都不同，塞进同一个文件只会让两边互相牵制。

   颜色：全部走 token（见 样式() 顶部那一段）。理由和 状态栏.js 一模一样 ——
   面板要进卡，而宿主不给卡注入任何 CSS，颜色必须跟着面板走；
   但**规则体里一个十六进制都不许出现**，要改色只改 token 那一行。
   ============================================================================ */
(function () {
  var 根 = typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this);

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(文(x)); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 模(n) { return (根 && 根[n]) || null }
  function 转义(s) {
    return 文(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ============================================================
     一、图标：协议里只有文件名，前缀在这一层拼
     ------------------------------------------------------------
     `我方_图: pikachu` → 图标.宝可梦图('pikachu') → 完整地址。
     老写法带扩展名（`charizard.gif`，照抄酒馆卡来的）也认，先把后缀抹掉 ——
     不然拼出来是 `charizard.gif.gif`，图全裂，而且不报错。

     **闪光走第二条参数**（2026-11-02）：`ani/` 与 `ani-shiny/` 是两套目录，
     文件名一样。谁闪光由 `宝可梦面板态` 的 `闪光` 那一格说了算 ——
     这一层**不自己读 `档.闪光`**：`画宝可梦()` 每次重画都会重调面板态，
     再读一次 `档` 就是第二个真源，两边一旦不一致就是
     「面板显示闪光、别处显示普通」，最难查的那种。
     ============================================================ */
  function 图地址(文件名, 闪光) {
    var s = 文(文件名).replace(/\.(gif|png|jpg|webp)$/i, '');
    if (!s) return '';
    var G = 模('图标');
    /* **只认 `=== true`**，不写真值判断：老卡压根没有这一格（`undefined`），
       写成 `闪光 ? …` 的话，将来谁塞个 `'false'` 字符串进来也会命中闪着目录。 */
    return (G && G.宝可梦图) ? G.宝可梦图(s, 闪光 === true) : '';
  }

  /**
   * 图标位。
   *
   * **为什么是 `<img>` 不是背景图**（2026-11-02）：
   * 图源是外网 CDN，总有取不到的时候（PS 只有一部分超极巨、钛晶压根没有、
   * 离线环境整条挂掉）。`background-image` **没有失败事件** —— 加载不出来
   * 就是一个空框，既不报错也不降级，看起来像「面板坏了」。
   * `<img onerror>` 是唯一能知道「这张图没了」的时机：一失败就换成占位字，
   * 并在控制台留一条带地址的日志。作者一眼能看出是哪一只缺图。
   *
   * 占位字 / 底色仍走 `图标.占位字` / `占位色`（同一个名字永远同一个色）。
   *
   * `闪光` 一路传到底（`图地址` 的第二参数）—— 闪光图取不到时走的是**同一条**
   * `onerror` 兜底，不另写一套：`ani-shiny/` 的图比 `ani/` 少，缺得更频繁。
   */
  function 图标位(文件名, 名, 闪光) {
    var url = 图地址(文件名, 闪光);
    var G = 模('图标');
    var 色 = (G && G.占位色) ? G.占位色(名) : '';
    /* `占位色` 万一是空的（图标模块没装），别把 style 拼成空值 —— 空值等于没写样式 */
    var 字 = (G && G.占位字) ? G.占位字(名) : 文(名).slice(0, 1);
    var 占位 = '<i class="pkp-ph"' + (色 ? ' style="background:' + 转义(色) + '"' : '') + '>' +
      转义(字 || '?') + '</i>';
    if (!url) return '<span class="pkp-ico pkp-nofig">' + 占位 + '</span>';
    /* 失败时：藏图 → 父格加 `pkp-nofig`（那一下占位字才浮上来）→ 控台报一条。
       脚本里**只用单引号**：整个串会被 `转义()` 塞进双引号属性，双引号会把属性截断。 */
    var 失败 = "this.style.display='none';this.parentNode.classList.add('pkp-nofig');" +
      "this.parentNode.title='PS 没有这张 gif（已降级成文字占位）';" +
      "try{console.warn('[宝可梦状态栏] 这张 gif 取不到（PS 没有这个形态的动图，已降级成文字占位）：'+this.getAttribute('src'))}catch(e){}";
    return '<span class="pkp-ico"><img class="pkp-img" alt="" src="' + 转义(url) +
      '" onerror="' + 转义(失败) + '">' + 占位 + '</span>';
  }

  /* ============================================================
     一·补、没有官方 gif 的形态：钛晶 / 极巨
     ------------------------------------------------------------
     PS 的 ani 目录只有 `{名}.gif` 和 `{名}-gmax.gif` —— **没有钛晶、也没有普通极巨**。
     这两态如果什么都不做，面板上就还是原来那张图：玩家看不出它已经是钛晶 / 极巨，
     比不显示更误导（也正是作者说的「不许静默用旧图」）。

     所以这里只做两件事，都不需要新图：
       · 钛晶 → 水晶效果（渐变高光 + 亮边）
       · 极巨 → 放大（+ 光晕）
     并且**在那一行上加一格文字**，明说「没有官方 gif，用的是效果代替」。

     只认 `宝可梦面板态` 已经搬过来的两个键（`太晶` / `极巨余量`），
     不在这里读 `档.形态` —— 那会造出第二个真源。
     ============================================================ */
  var 已报 = {};

  function 形态层(态) {
    if (!态) return null;
    var 太 = 文(态.太晶);
    if (太) {
      报一次('钛晶|' + 太);
      return { 类: 'pkp-tera', 提示: '钛晶 · 无官方 gif（水晶效果代替）' };
    }
    if (!文(态.极巨余量)) return null;
    /* 已经有超极巨图的（原名本身就是 `-Gmax`）就不用放大顶替 —— 那是真图。
       **注意**：战斗里极巨化**不改 `档.原名`**（`极巨变()` 只翻倍血 + 换招），
       所以这里只会命中「作者自己把某只配成了 Charizard-Gmax」那种情况。 */
    if (/-gmax$/i.test(文(态.我方 && 态.我方.图))) return { 类: '', 提示: '超极巨' };
    报一次('极巨|' + 文(态.我方 && 态.我方.名));
    return { 类: 'pkp-dyna', 提示: '极巨 · 无官方 gif（放大效果代替）' };
  }

  /** 同一种形态只报一次 —— 每次重画都 `console.warn` 一遍会把控制台刷满 */
  function 报一次(键) {
    if (已报[键]) return;
    已报[键] = 1;
    try {
      console.warn('[宝可梦状态栏] ' + 键.replace('|', ' · ') +
        '：这个形态 PS 没有官方 gif，面板用 CSS 效果代替（不是图没换）。');
    } catch (e) {}
  }

  /* ============================================================
     二、血条
     ------------------------------------------------------------
     百分比**只用来画宽度**。宽度算不出来（上限空 / 上限 0 / 不是数）就是 0，
     不许 NaN%——浏览器会把整条忽略掉，表现是「血条不见了」而不是报错。
     ============================================================ */
  function 百分(当, 上限) {
    var a = Number(文(当)), b = Number(文(上限));
    if (!isFinite(a) || !isFinite(b) || b <= 0) return 0;
    var p = a / b * 100;
    return p < 0 ? 0 : (p > 100 ? 100 : p);
  }

  function 血条(当, 上限) {
    var p = 百分(当, 上限);
    var 档 = p <= 0 ? ' pkp-dead' : (p < 20 ? ' pkp-low' : (p < 50 ? ' pkp-mid' : ''));
    return '<div class="pkp-bar' + 档 + '"><i style="width:' + p.toFixed(1) + '%"></i></div>';
  }

  /** 血量数字：只有数字，别的什么都不加（面板块里不许夹解释） */
  function 血量字(当, 上限) {
    var a = 文(当), b = 文(上限);
    if (!a && !b) return '—';
    return 转义(a || '?') + '/' + 转义(b || '?');
  }

  /* ---------- 状态：一段文字拆成几个标签 ---------- */
  function 状态们(s) {
    var t = 文(s);
    if (!t || t === '无' || t === '-') return [];
    return t.split(/[,，、\/|;；]+/).map(文).filter(function (x) { return x && x !== '无' });
  }

  function 状态标签(s) {
    return 状态们(s).map(function (名) {
      var G = 模('图标');
      var url = (G && G.状态图标) ? G.状态图标(名) : '';
      var 图 = url ? '<i class="pkp-si" style="background-image:url(&quot;' + 转义(url) + '&quot;)"></i>' : '';
      return '<span class="pkp-tag">' + 图 + 转义(名) + '</span>';
    }).join('');
  }

  /* ============================================================
     三、经验条（**只画我方**）
     ------------------------------------------------------------
     整条横带里唯一一处「算数」，算法不在这里发明，只转两个既有出口：

       顶   = 养成值.上限(是否主角, {})                       ← 主角 / NPC 两个顶
       判   = 经验成长.升级到(经验_<名>, 等级_<名>, { 上限: 顶 })
       宽%  = 判.进度 * 100

     **三个会静默错的坑，改之前先读：**

     ① **必须显式传 `上限`**。`经验成长.升级到` 漏传时退回宝可梦预设顶 100，
        而主角的顶默认 150（`养成值.等级上限().主角上限`）—— 漏传的后果是
        100 级那一只永远画成「满级 + 满条」，可它其实还能升。
        不报错，只是数字从此不动。

     ② **只画我方**。`从战斗().一只(u, 前缀)` 是敌我共用的一份代码，
        `状态栏.js` 里那行 `经验: [0, 100]` 对敌方也照样生效 ——
        不按 `前缀 = '我'` 分流，敌方就会多一条永远 0% 的空条
        （玩家会以为对面也在攒经验）。这里用**调用方开关**（`参.经验`）
        而不是在这里猜侧别：`渲染()` 只给我方那一侧传 true。

     ③ **满级不写 `0/0`**。满级那一级 `下一门槛 - 本级门槛` 是 0，
        照公式算出来是 0/0 → `NaN%`（浏览器整条忽略，表现是「条不见了」）。
        `判.满级` 为真时画满条 + 「已满级」。
     ============================================================ */

  /** 读卡上变量。先问 `状态栏.读变量`（酒馆里走 getvar），取不到再看制卡器那一份快照 */
  function 变量(名) {
    var S = 模('状态栏');
    if (S && typeof S.读变量 === 'function') {
      var v = S.读变量(名);
      if (v !== '' && v != null) return v;
    }
    /* 制卡器战斗页没有 `getvar`，变量那一份快照挂在 `__战斗页.页.账`
       （和 `写回` 读的是同一份）—— 两处都取不到就空着，不编数。 */
    try {
      var Y = 根.__战斗页;
      var 账 = Y && Y.页 && Y.页.账;
      if (账 && 账[名] != null) return 账[名];
    } catch (e) {}
    return '';
  }

  /** 判 → 这一侧的进度（0~1）。顶 / 门槛 / 夹取**同一个顶**，由 `升级到` 一次算完 */
  function 经验判(累, 级) {
    var C = 模('经验成长'), Y = 模('养成值');
    if (!C || typeof C.升级到 !== 'function') return null;
    if(typeof 累!=='number' || !Number.isFinite(累) || 累<0)return null;
    var 顶 = (Y && typeof Y.上限 === 'function') ? 数(Y.上限(true, {})) : 0;
    var 判 = null;
    try {
      /* 坑①：上限**显式传**。`顶` 拿不到时宁可走 `升级到` 自己的默认，也不传 0
         （传 0 会被它夹成 1 级，满条变成 0%）。 */
      判 = C.升级到(累, 级, 顶 > 0 ? { 上限: 顶 } : {});
    } catch (e) { return null }
    return 判;
  }

  function 经验行(o) {
    var 名 = 文(o && o.名);
    if (!名) return '';
    if(!文(o && o.个体ID))return '';
    var 累文 = o.经验, 级文 = o.等级;
    /* 卡上根本没有这两条变量（非宝可梦卡 / 老卡）→ 不画。画一条 0% 的空条
       等于告诉玩家「它在攒经验」，而它压根没有这本账。 */
    if (累文 === '' && 级文 === '') return '';
    var 级 = 级文 === '' ? 数(o.等级) : 数(级文);
    var 判 = 经验判(累文, 级);
    if (!判) return '';
    /* 坑③：满级画满条 + 「已满级」，不写 0/0 */
    var p = 判.满级 ? 100 : (function () {
      var v = 数(判.进度) * 100;
      return v < 0 ? 0 : (v > 100 ? 100 : v);
    })();
    return '<div class="pkp-exp"><div class="pkp-expbar"><i style="width:' + p.toFixed(1) + '%"></i></div>' +
      (判.满级 ? '<span class="pkp-exptx">已满级</span>' : '') + '</div>';
  }

  /* ============================================================
     四、一侧（对手 / 我方）
     ============================================================ */

  function 一侧(侧, 标, 选项) {
    var o = 侧 || {}, 参 = 选项 || {};
    var 名 = 文(o.名);
    /* 形态（钛晶 / 极巨）：整行的类名换效果、标签里加一句说明。
       **不改 `o.图`** —— 图还是那张基础图，效果是叠在上面的。 */
    var 形 = 参.形态 || null;
    var h = '<div class="pkp-row pkp-' + 标 + (形 && 形.类 ? ' ' + 形.类 : '') + '">';
    /* 闪光：只读 `宝可梦面板态` 搬过来的那一格（`o.闪光`），不读 `档`。
       老卡没有这一格 → `undefined` → `=== true` 为假 → 普通图，和改动前一模一样。 */
    h += 图标位(o.图, 名, o.闪光 === true);
    h += '<div class="pkp-main">';
    h += '<div class="pkp-hd">';
    h += '<b class="pkp-nm">' + (名 ? 转义(名) : '—') + '</b>';
    if (o.闪光 === true) h += '<span class="pkp-shiny" title="异色（闪光）宝可梦" style="color:#d97706;font-weight:700;font-size:.82em;margin-left:4px">✨闪光</span>';
    if (文(o.等级)) h += '<span class="pkp-lv">Lv.' + 转义(o.等级) + '</span>';
    if (文(o.训练家级)) h += '<span class="pkp-meta">训练家 ' + 转义(o.训练家级) + '</span>';
    h += '</div>';
    h += 血条(o.HP, o.HP上限);
    h += '<div class="pkp-num">' + 血量字(o.HP, o.HP上限) + '</div>';
    /* 经验条**只在我方那一侧出现**（`参.经验` 由 `渲染()` 单独打开）：
       敌我共用本函数，这里不放侧别判断，免得再来一处「敌方也有」。 */
    if (参.经验) h += 经验行(o);
    var 标签 = 状态标签(o.状态);
    if (o.光墙 === true) 标签 += '<span class="pkp-tag">光墙</span>';
    /* 特性格：**协议里只有 `我方_特性` 这一格**（`宝可梦面板.预设`），所以只给我方画 ——
       和「招式 / 可换」同一个道理，`渲染()` 用 `参.特性` 单独打开。
       名字只从 `态.我方.特性` 来：**供数在 `宝可梦面板态`**，它走 `战斗模块.特性条(档)`
       这个唯一出口，所以 Mega / 羁绊变身之后同回合就是新特性。
       这一层不自己去取 `档`、也不读变量 —— 谁再开第二个来源，就会出现
       「面板新特性、横带旧特性」，那种不同步比原 bug 更难查。
       空着就整格不画：画一个空的「特性」比不画更像坏了。 */
    var 特 = 参.特性 ? 文(o.特性) : '';
    if (特) 标签 += '<span class="pkp-tag pkp-ab">特性 ' + 转义(特) + '</span>';
    if (文(o.持物)) 标签 += '<span class="pkp-tag pkp-hold">' + 转义(o.持物) + '</span>';
    /* 形态说明放最后：它是「这一格为什么还是那张图」的解释，不是属性 */
    if (形 && 形.提示) 标签 += '<span class="pkp-tag pkp-form">' + 转义(形.提示) + '</span>';
    if (标签) h += '<div class="pkp-tags">' + 标签 + '</div>';
    /* 我方多两行：正在打哪一招 / 手边还有谁。**对手没有这两行** —— 那是玩家不该看到的东西 */
    if (参.招式 && 文(o.招式)) h += '<div class="pkp-line"><b>招式</b>' + 转义(o.招式) + '</div>';
    /* ============================================================
       可换 = **一排按钮**，不是一行字（2026-11-02 作者口径）
       ------------------------------------------------------------
       作者原话：「这里的可换的按钮呢？各种按钮呢？」
       以前这一行是纯文本「可换 喷火龙 38 / 妙蛙花 36」——
       玩家看见了，但点不了；要说一句「换喷火龙」才生效。

       现在每只替补一个 `<button data-swap="名字">`，
       由 `战斗页` 的事件委托接住，调 `战斗模块.换人()`。
       名字和等级都留在按钮字面上（玩家要知道换上来的是几级），
       `data-swap` 只放名字 —— `换人()` 按名字在队里找。

       **只在我方那一侧画**（`参.替补` 由 `渲染()` 单独打开），
       对手的队伍是玩家不该看到的信息。
       ============================================================ */
    if (参.替补 && 文(o.替补)) {
      var 替们 = String(o.替补).split('/').map(function (s) {
        var t = String(s).trim();
        if (!t) return '';
        /* 「喷火龙 38」→ 名字 `喷火龙`；去掉尾巴上的等级（可能是 `Lv.38` / `Lv38` / `38`） */
        var 名 = t.replace(/\s*Lv\.?\s*\d+\s*$/i, '').replace(/\s+\d+\s*$/, '').trim() || t;
        return '<button type="button" class="pkp-swap" data-swap="' + 转义(名) + '" title="换上' + 转义(名) + '"' +
          (o.换人限制 ? ' disabled' : '') + '>' + 转义(t) + '</button>';
      }).join('');
      h += '<div class="pkp-line pkp-swaps"><b>' + (o.换人限制 ? '后备' : '可换') + '</b>' + 替们 +
        (o.换人限制 ? '<span role="status">' + 转义(o.换人限制) + '，不能主动换人</span>' : '') + '</div>';
    }
    h += '</div></div>';
    return h;
  }

  /* ============================================================
     五、侧栏（回合 / 天气 / 场地 / 极巨余量 / 太晶）
     ------------------------------------------------------------
     空值也占位（画一个破折号），不整块消失 ——
     行位跳动比「有一格是空的」更让人分心。
     ============================================================ */
  var 侧键 = [
    { 键: '回合', 名: '回合' },
    { 键: '天气', 名: '天气' },
    { 键: '场地', 名: '场地' },
    { 键: '极巨余量', 名: '极巨余量' },
    { 键: '太晶', 名: '太晶' }
  ];

  function 侧栏(态) {
    return 侧键.map(function (x) {
      var v = 文(态 && 态[x.键]);
      return '<span class="pkp-chip"><b>' + 转义(x.名) + '</b><u>' + (v ? 转义(v) : '—') + '</u></span>';
    }).join('');
  }

  /* ============================================================
     六、出口
     ============================================================ */

  /**
   * 态（或一段文本）→ 面板 HTML。**空态也给得出面板**（全破折号）；
   * 传进来的是文本但它里面没有块（解析 null）→ 返回空串：这时候不该拿面板顶掉正文。
   */
  function 渲染(态) {
    var t = 态;
    if (typeof t === 'string') {
      var P = 模('宝可梦面板');
      t = P ? P.解析(t) : null;
    }
    if (!t) return '';
    var 形 = 形态层(t);
    var h = '<div class="pkp">';
    h += '<div class="pkp-rows">';
    h += 一侧(t.敌方, 'foe', {});
    h += 一侧(t.我方, 'mine', { 招式: true, 替补: true, 经验: true, 特性: true, 形态: 形 });
    h += '</div>';
    h += '<div class="pkp-side">' + 侧栏(t) + '</div>';
    h += '</div>';
    return h;
  }

  /**
   * 样式表。**token 只在这里定义一次**，下面每条规则都用 var()。
   * 色值取的是 战斗页.js / 状态栏.js 已经在用的那几档，不新造视觉体系。
   */
  var 样式表 = [
    '.pkp{--pkp-bg:#1c1c24;--pkp-bg2:#22222c;--pkp-bd:#3c3c4a;--pkp-hd:#2c2c3a;',
    '--pkp-tx:#e3e3ec;--pkp-tx2:#a9a9c0;--pkp-tx3:#8b8ba3;--pkp-accent:#e07a2f;',
    '--pkp-hp-h:#54c07e;--pkp-hp-m:#e0b04a;--pkp-hp-l:#e0604f;--pkp-dead:#6b6b7c;',
    '--pkp-exp:#5a9bd5;',
    /* 钛晶 / 极巨两套效果的色（规则体里不写十六进制，只在这里出现一次） */
    '--pkp-tera-a:#7fd7ff;--pkp-tera-b:#c79bff;--pkp-dyna-g:#e0b04a;',
    '--pkp-foe:#b03528;--pkp-mine:#3d9a63}',
    '.pkp{display:grid;grid-template-columns:1fr 128px;gap:10px;box-sizing:border-box;',
    'padding:10px;border:1px solid var(--pkp-bd);border-radius:12px;background:var(--pkp-bg);',
    'color:var(--pkp-tx);font-size:13px;line-height:1.5;max-width:640px;margin:10px auto}',
    '.pkp *{box-sizing:border-box}',
    '@media(max-width:520px){.pkp{grid-template-columns:1fr}}',
    '.pkp-rows{display:flex;flex-direction:column;gap:8px;min-width:0}',
    '.pkp-row{display:flex;align-items:flex-start;gap:9px;padding:8px 9px;border-radius:10px;',
    'background:var(--pkp-bg2);border:1px solid var(--pkp-bd);border-left-width:3px}',
    '.pkp-foe{border-left-color:var(--pkp-foe)}',
    '.pkp-mine{border-left-color:var(--pkp-mine)}',
    /* 不写 overflow:hidden：极巨那一下是 `scale()` 放大，裁掉就等于「放大后缺一块」。
       动图本身是透明底，不裁也看不出方角。 */
    '.pkp-ico{position:relative;flex:0 0 44px;width:44px;height:44px;border-radius:8px;',
    'display:flex;align-items:center;justify-content:center;color:var(--pkp-tx);font-weight:700;',
    'background-color:var(--pkp-hd);transition:transform .2s}',
    '.pkp-img{width:100%;height:100%;object-fit:contain;object-position:center;display:block;border-radius:8px}',
    /* 占位字：没图（或图 404）时才有。`pkp-nofig` 由 onerror 加上去 */
    '.pkp-ph{display:none;width:100%;height:100%;align-items:center;justify-content:center;',
    'font-style:normal;font-size:15px;border-radius:8px}',
    '.pkp-ico.pkp-nofig .pkp-img{display:none}',
    '.pkp-ico.pkp-nofig .pkp-ph{display:flex}',
    /* 钛晶：叠一层水晶高光 —— PS 没有钛晶动图，靠这一层让玩家看出「它现在是钛晶」 */
    '.pkp-tera .pkp-ico{box-shadow:0 0 0 1px var(--pkp-tera-a),0 0 9px var(--pkp-tera-b)}',
    '.pkp-tera .pkp-ico::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:8px;',
    'background:linear-gradient(135deg,var(--pkp-tera-a),transparent 42%,transparent 58%,var(--pkp-tera-b));',
    'opacity:.38;mix-blend-mode:screen}',
    /* 极巨：放大 + 光晕 —— 同样没有官方图 */
    '.pkp-dyna .pkp-ico{transform:scale(1.16);box-shadow:0 0 10px var(--pkp-dyna-g)}',
    '.pkp-main{flex:1;min-width:0}',
    '.pkp-hd{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap;margin-bottom:4px}',
    '.pkp-nm{font-size:14px;font-weight:700;color:var(--pkp-tx)}',
    '.pkp-lv{font-size:11px;color:var(--pkp-tx2);font-variant-numeric:tabular-nums}',
    '.pkp-meta{font-size:11px;color:var(--pkp-tx3)}',
    '.pkp-bar{height:8px;border-radius:999px;background:var(--pkp-hd);overflow:hidden;margin:3px 0}',
    '.pkp-bar>i{display:block;height:100%;border-radius:999px;background:var(--pkp-hp-h);transition:width .25s}',
    '.pkp-bar.pkp-mid>i{background:var(--pkp-hp-m)}',
    '.pkp-bar.pkp-low>i{background:var(--pkp-hp-l)}',
    '.pkp-bar.pkp-dead>i{background:var(--pkp-dead)}',
    '.pkp-num{font-size:11px;color:var(--pkp-tx2);text-align:right;font-variant-numeric:tabular-nums}',
    /* 经验条：比血条细一档、蓝一档 —— 两条同宽同高会被看成「两管血」 */
    '.pkp-exp{display:flex;align-items:center;gap:6px;margin-top:2px}',
    '.pkp-expbar{flex:1;min-width:0;height:4px;border-radius:999px;background:var(--pkp-hd);overflow:hidden}',
    '.pkp-expbar>i{display:block;height:100%;border-radius:999px;background:var(--pkp-exp);transition:width .25s}',
    '.pkp-exptx{flex:0 0 auto;font-size:10px;color:var(--pkp-tx3)}',
    '.pkp-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}',
    '.pkp-tag{display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:0 7px;',
    'border-radius:999px;border:1px solid var(--pkp-bd);color:var(--pkp-tx2);background:var(--pkp-hd)}',
    '.pkp-hold{border-style:dashed;color:var(--pkp-accent);border-color:var(--pkp-accent)}',
    '.pkp-ab{color:var(--pkp-tx)}',
    /* 形态说明格：虚线 + 这一态的主色，一眼能认出「这不是普通形态」 */
    '.pkp-form{border-style:dashed;color:var(--pkp-tera-a);border-color:var(--pkp-tera-a)}',
    '.pkp-dyna .pkp-form{color:var(--pkp-dyna-g);border-color:var(--pkp-dyna-g)}',
    '.pkp-si{width:12px;height:12px;flex:0 0 12px;background-repeat:no-repeat;',
    'background-position:center;background-size:contain}',
    '.pkp-line{display:flex;gap:6px;font-size:11px;color:var(--pkp-tx2);margin-top:4px;',
    'border-top:1px dashed var(--pkp-bd);padding-top:4px}',
    '.pkp-line b{flex:0 0 auto;color:var(--pkp-tx3);font-weight:400}',
    /* 可换：一排小按钮（2026-11-02）。行本身允许换行 —— 队里 5 只替补时横排会溢出 */
    '.pkp-swaps{flex-wrap:wrap;align-items:center}',
    '.pkp-swap{flex:0 0 auto;font:inherit;font-size:11px;line-height:1.5;padding:2px 9px;',
    'border-radius:999px;border:1px solid var(--pkp-bd);background:var(--pkp-hd);',
    'color:var(--pkp-tx);cursor:pointer;transition:.15s}',
    '.pkp-swap:hover{border-color:var(--pkp-acc,#e07a2f);color:var(--pkp-acc,#e07a2f)}',
    '.pkp-swap:active{transform:translateY(1px)}',
    '.pkp-side{display:flex;flex-direction:column;gap:5px;min-width:0}',
    '.pkp-chip{display:flex;align-items:baseline;gap:6px;font-size:11px;padding:2px 8px;',
    'border-radius:8px;border:1px solid var(--pkp-bd);background:var(--pkp-hd);overflow:hidden}',
    '.pkp-chip b{flex:0 0 auto;color:var(--pkp-tx3);font-weight:400}',
    '.pkp-chip u{flex:1;min-width:0;text-decoration:none;color:var(--pkp-tx);text-align:right;',
    'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}'
  ].join('');

  function 样式() { return 样式表 }

  /** 整页：进卡 / 酒馆正则替换那一侧用（自带 <style>，宿主不给注入 CSS） */
  function 整页(态) {
    var 身 = 渲染(态);
    if (!身) return '';
    return '<style>' + 样式() + '</style>' + 身;
  }

  var API = {
    渲染: 渲染, 整页: 整页, 样式: 样式,
    百分: 百分, 图地址: 图地址, 状态们: 状态们, 侧键: 侧键
  };
  if (根) 根.宝可梦状态栏 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
