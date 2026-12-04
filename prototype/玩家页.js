/* ============================================================
   玩家页.js · 美化页顶部那一块「玩家页」（B38 · 2026-10-27）
   ------------------------------------------------------------
   作者 2026-10-25 21:0x 原话（《ElecKoi-玩家页-问题与改法-20261025.md》）：
     「这个在非 galgame 模式里面有什么用？怎么用？这几个勾选也太小了吧？」
     「那个状态栏不勾选，就没有，这么重要的功能，你居然藏在这么小一个地方？」
     「普通卡的背景怎么换？bgm 有相应格式吗？怎么切换？」
     「这里怎么没有一键全装 …… 还有点了能否一键卸载？」
     「这里写个新建页面，这个新建页面在哪？这布局乱来的吗？也太不明显了。」
     「这个地方的新建页面怎么没做在一起？」

   这一块只做一件事：**把"玩家点开看到什么"摆在最前面，能点的都能点。**

   ------------------------------------------------------------
   四块，从上到下：
     ① 顶部一排：＋ 新建页面（大按钮）/ ＋ 新建 ▾（四种）/ ⚡ 全装所有组 / 计数
     ② 三张开关大卡：状态栏 · 背景 · 音频。每张写清「普通卡里是什么」
        「galgame 里是什么」，关掉变灰并说**少什么**。
        —— 参数仍然存在「制作区」那一份（`CARDINFO.制作区.参数`），
           这一块只是把它换成能看懂的样子，不另存一份（两处真源 = 迟早对不上）。
     ③ 背景 / BGM 直连：就在卡里选图、选音频、试看试听，并写明支持格式。
     ④ 小白 DIY 三档：开关层 → 选图改字层 → 拼块层，每档都有「试」。

   ------------------------------------------------------------
   **三条硬规矩（作者定的，违反等于白做）**：
     · 改不了的东西**不许**显示成能改 —— 当前模板没有这一项时，画成一块
       灰底说明，而不是一个能点的开关；
     · 不静默 —— 点了没反应、格式不收、这层还写不进卡，都要有一句话；
     · 文案是人话，不用 emoji 当功能图标（这一块用 ▤ ▣ ♪ 这几个字符）。
   ============================================================ */
(function (根) {
  'use strict';

  var 版本 = 1;

  /* ------------------------------------------------------------
     支持格式（B38-6）
     ------------------------------------------------------------
     判据写死在这里、界面上的说明也从**这一份**拼出来 ——
     两处各写一份，改了格式说明却没改判断，作者会以为"收下了其实没进卡"。
     jpeg 是 jpg 的别名，收；gif / bmp / svg 不收（前端包按 <img> 直接显示，
     gif 会动、svg 能带脚本，两个都不适合当底图）。
     ------------------------------------------------------------ */
  var 图格式 = ['png', 'jpg', 'jpeg', 'webp'];
  var 音格式 = ['mp3', 'ogg', 'm4a', 'wav'];
  var 名字样式们 = ['徽章', '下划线', '纯文字'];

  /* ------------------------------------------------------------
     三张开关卡（B38-1 / B38-2）
     ------------------------------------------------------------
     每一张都要答两个问题：**普通卡里它是什么**、**galgame 里它是什么**。
     作者问「这个在非 galgame 模式里面有什么用？」—— 答案必须写在卡面上，
     不能塞进悬停里让他去猜（悬停照样给一份，两处都有）。
     ------------------------------------------------------------ */
  var 开关卡表 = [
    {
      键: '状态栏', 符号: '▤', 名: '状态栏',
      一句: '聊天里那一小块：谁在说话、他的头像、你要盯的变量。',
      普通卡: '普通卡里：聊天窗上方一条「头像 + 名字 + 变量」；这一项就是它的总开关。',
      galgame: 'galgame 里：状态栏是「套装 → 状态栏」那一块单独做的，这里不掌它。',
      少什么: '聊天里不会出现头像与名字条 —— 玩家只能从正文猜这句话是谁说的。'
    },
    {
      键: '背景', 符号: '▣', 名: '背景 / CG',
      一句: '聊天窗的底图，以及剧情里插的那一张 CG。',
      普通卡: '普通卡里：按【场景】换底图、按【界面】的 cg 显示一张 CG —— 就在正文底下那一层。',
      galgame: 'galgame 里：背景由场景窗换，这一项只管普通卡那段聊天。',
      少什么: '聊天里不会有背景图，也不会显示 CG —— 只剩文字和状态栏。'
    },
    {
      键: '音频', 符号: '♪', 名: '音频',
      一句: '背景音乐、环境音、音效。',
      普通卡: '普通卡里：【界面】写了 bgm / ambient / sfx 就播，玩家听得见。',
      galgame: 'galgame 里：音乐走「音乐盒」面板，这一项不管它。',
      少什么: '整张卡一段音乐都不播（也不会去停）—— 玩家那边一直安静。'
    }
  ];

  /* 三张卡直接对应「制作区」普通卡模板里的字段 —— 名字必须一字不差 */
  function 卡可用(键) {
    var t = 制作区模板();
    if (!t) return { 可用: false, 为什么: '请先选择本页上方的界面模板' };
    var 有 = false;
    (t.字段 || []).forEach(function (f) { if (f && f.键 === 键) 有 = true });
    if (!有) {
      return { 可用: false, 为什么: '现在选的模板「' + 文(t.名) + '」没有这一项 —— 这三张卡属于「普通卡 · 正常输出」，切到普通卡模板才有' };
    }
    return { 可用: true, 为什么: '' };
  }
  function 制作区模板() {
    try { if (根.制作区 && typeof 根.制作区.当前模板 === 'function') return 根.制作区.当前模板() } catch (e) {}
    return null;
  }
  function 当前参() {
    try { if (根.制作区 && typeof 根.制作区.当前参数 === 'function') return 根.制作区.当前参数() || {} } catch (e) {}
    return {};
  }

  /* ------------------------------------------------------------
     小工具
     ------------------------------------------------------------ */
  function 文(x) { return String(x === null || x === undefined ? '' : x).trim() }
  function 数组(x) { return Array.isArray(x) ? x : [] }
  function 转义(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function 说(话) { try { if (typeof 根.说一句 === 'function') 根.说一句(话) } catch (e) {} }
  function 重画() { try { if (typeof 根.render === 'function') 根.render() } catch (e) {} }
  function 问(说明) { try { return (typeof 根.问 === 'function') ? 根.问(说明) : '' } catch (e) { return '' } }
  function 卡信息() { try { return (根.CARDINFO && typeof 根.CARDINFO === 'object') ? 根.CARDINFO : null } catch (e) { return null } }
  function 是GAL卡() { try { return !!(根.是GAL卡 && 根.是GAL卡()) } catch (e) { return false } }
  function 模板全() {
    try { if (typeof 根.可用模板 === 'function') return 数组(根.可用模板()) } catch (e) {}
    var 全 = 数组(根.APP_模板);
    return 是GAL卡() ? 全 : 全.filter(function (t) { return String(t && t.id).indexOf('gal-') !== 0 });
  }
  function 模板在表(id) {
    var 全 = 数组(根.APP_模板), s = 文(id);
    for (var i = 0; i < 全.length; i++) if (全[i] && 文(全[i].id) === s) return 全[i];
    return null;
  }
  function 页面们() {
    try { if (根.APPS && Array.isArray(根.APPS.items)) return 根.APPS.items } catch (e) {}
    return [];
  }
  function 页面可用(id) {
    var t = 模板在表(id);
    if (!t) return { 可用: false, 为什么: '模板表里没有「' + 文(id) + '」—— 刷新一下页面再试' };
    var 在 = false;
    模板全().forEach(function (x) { if (x && 文(x.id) === 文(id)) 在 = true });
    if (!在) return { 可用: false, 为什么: '「' + 文(t.名) + '」只有 galgame 卡能用 —— 先在顶部切成 galgame 卡，再来建' };
    return { 可用: true, 为什么: '', 模板: t };
  }
  function 媒体们(类别) {
    var 列 = [];
    try { 列 = 数组(根.媒体库 && 根.媒体库.清单 && 根.媒体库.清单.条目) } catch (e) { 列 = [] }
    return 列.filter(function (x) { return x && 文(x.类别) === 类别 });
  }

  /* ============================================================
     ① 顶部一排（B38-4 / B38-7 / B38-3 的「全装所有组」）
     ============================================================ */
  /* 「＋ 新建 ▾」里的四种。键 = 应用页模板 id —— 状态栏 / 场景栏 / 音乐盒
     本来就是「一页」，和前端页同一套东西；这里只是把入口收到一处。 */
  var 新建四种 = [
    { 键: 'blank', 名: '前端页', 说: '一张白纸，自己写内容' },
    { 键: 'gal-hud', 名: '状态栏', 说: '聊天边上的头像 / 名字 / 变量' },
    { 键: 'gal-scene', 名: '场景栏', 说: '几个能点的场景按钮' },
    { 键: 'audio', 名: '音乐盒', 说: '一排曲目，点了放背景音乐' }
  ];

  function 顶部HTML() { return ''; }

  /* ============================================================
     ② 三张开关大卡
     ============================================================ */
  function 开关HTML(参) {
    参 = 参 || 当前参();
    var h = '<div class="b38-swgrid" data-b38-swgrid="1">';
    开关卡表.forEach(function (卡) {
      var 判 = 卡可用(卡.键);
      var 悬停 = 卡.一句 + ' ｜ ' + 卡.普通卡 + ' ｜ ' + 卡.galgame;
      if (!判.可用) {
        /* **改不了的，不画成能改的。** 灰底 + 一句为什么，没有开关。 */
        h += '<div class="b38-sw b38-col b38-sw-na" data-b38-sw="' + 转义(卡.键) + '" title="' + 转义(悬停) + '">' +
          '<div class="b38-swhead"><span class="b38-sym" aria-hidden="true">' + 卡.符号 + '</span>' +
            '<b class="b38-sw-t">' + 转义(卡.名) + '</b></div>' +
          '<p class="b38-sw-d">' + 转义(卡.一句) + '</p>' +
          '<p class="b38-why">现在这个模板没有这一项 —— ' + 转义(判.为什么) + '</p>' +
          '</div>';
        return;
      }
      var 开 = 参[卡.键] !== false;
      h += '<div class="b38-sw b38-col' + (开 ? '' : ' b38-sw-off') + '" data-b38-sw="' + 转义(卡.键) + '"' +
        ' data-b38-on="' + (开 ? '1' : '0') + '" title="' + 转义(悬停) + '">' +
        '<label class="b38-swhead">' +
          '<span class="b38-sym" aria-hidden="true">' + 卡.符号 + '</span>' +
          '<b class="b38-sw-t">' + 转义(卡.名) + '</b>' +
          '<input type="checkbox" data-b38-tgl="' + 转义(卡.键) + '"' + (开 ? ' checked' : '') + '>' +
          '<span class="b38-sw-s">' + (开 ? '开' : '关') + '</span>' +
        '</label>' +
        '<p class="b38-sw-d">' + 转义(卡.一句) + '</p>' +
        '<p class="b38-sw-tc" data-b38-tc="普通卡">' + 转义(卡.普通卡) + '</p>' +
        '<p class="b38-sw-tc" data-b38-tc="galgame">' + 转义(卡.galgame) + '</p>' +
        (开 ? '' : '<p class="b38-why">关掉会少什么：' + 转义(卡.少什么) + '</p>') +
        '</div>';
    });
    h += '</div>';
    return h;
  }

  /** 点开关：写回「制作区」那一份参数（不另存一份） */
  function 切开关(键, 值) {
    var 判 = 卡可用(键);
    if (!判.可用) return { ok: false, 话: 判.为什么 };
    var Z = 根.制作区;
    if (!Z || typeof Z.改参数 !== 'function') return { ok: false, 话: '「制作区」没装上 —— 这个开关存不进卡，先刷新页面' };
    var r = Z.改参数(键, !!值);
    重画();
    if (!r || !r.ok) return { ok: false, 话: (r && r.话) || '没改成' };
    return { ok: true, 话: '「' + 键 + '」已' + (值 ? '打开' : '关掉') + ' —— ' + (值 ? '页面会照这一项画' : '页面不会再画它（出卡后立刻生效）') };
  }

  /* ============================================================
     ③ 背景 / BGM 直连（B38-6）
     ------------------------------------------------------------
     以前作者要换一张底图 / 换一首 BGM，得先想明白「媒体库 → 类别 →
     用途名」，再从别处回来。现在就在这张卡里点「选一张图」。
     选完做两件事：上传进媒体库 + 登记一条（背景 / BGM，用途名自动起），
     并把**代号**告诉他 —— 【场景】里写 `场景名 ｜ #B3 ｜ …` 就能用。
     ------------------------------------------------------------ */
  function 支持图格式() { return 'png / jpg / webp' }
  function 支持音格式() { return 'mp3 / ogg / m4a / wav' }

  /** 这个文件收不收（拒收要说清为什么、该换什么） */
  function 收不收(类别, 文件名) {
    var 名 = 文(文件名), m = 名.match(/\.([A-Za-z0-9]+)\s*$/);
    var 扩 = m ? m[1].toLowerCase() : '';
    var 音 = (类别 === 'BGM');
    var 表 = 音 ? 音格式 : 图格式;
    if (!扩) return { ok: false, 因: '这个文件没有扩展名，看不出是什么 —— ' + (音 ? '请换成 ' + 支持音格式() : '请换成 ' + 支持图格式()) };
    if (表.indexOf(扩) < 0) {
      return { ok: false, 因: '「.' + 扩 + '」不收 —— 只收 ' + (音 ? 支持音格式() : 支持图格式()) +
        (音 ? '（浏览器能直接放的就这几种）' : '（gif / bmp / svg 会动或能带脚本，当底图会出事）') };
    }
    return { ok: true, 因: '' };
  }

  function 直连HTML(参) {
    参 = 参 || 当前参();
    var 图们 = 媒体们('背景'), 音们 = 媒体们('BGM');
    var h = '<div class="b38-media" data-b38-media="背景" data-b38-col="1">' +
      '<div class="b38-media-h"><b>背景 / CG 的图</b>' +
        '<span class="b38-fmt" data-b38-fmt="背景">支持 ' + 支持图格式() + '</span></div>' +
      '<div class="b38-mrow">' +
        '<button class="b38-pick" data-b38-pick="背景" type="button" title="' +
          转义('传一张图当底图：会存进媒体库并登记一条「背景」，当场告诉你代号；【场景】里写 场景名 ｜ #代号 就换上了。') +
          '">＋ 选一张图当背景</button>' +
        '<input type="file" data-b38-file="背景" accept=".png,.jpg,.jpeg,.webp" style="display:none">' +
        '<button class="b38-play" data-b38-play="背景" type="button"' + (图们.length ? '' : ' disabled') +
          ' title="' + 转义(图们.length ? '看一眼这张图在聊天里当底图的样子' : '媒体库里还没有「背景」素材 —— 先点左边「选一张图当背景」') + '">试看</button>' +
        '<span class="b38-note" data-b38-has="背景">' +
          (图们.length ? ('媒体库里已有 ' + 图们.length + ' 张背景：' + 图们.slice(0, 3).map(function (x) { return 文(x.code) + ' ' + 文(x.名称) }).join('、')) :
            '还没传过背景图 —— 不传也能玩，聊天窗就是纯色底。') + '</span>' +
      '</div>' +
      '<div class="b38-mrow" data-b38-shot="背景"></div>' +
      '</div>';

    h += '<div class="b38-media" data-b38-media="BGM" data-b38-col="1">' +
      '<div class="b38-media-h"><b>背景音乐（BGM）</b>' +
        '<span class="b38-fmt" data-b38-fmt="BGM">支持 ' + 支持音格式() + '</span></div>' +
      '<div class="b38-mrow">' +
        '<button class="b38-pick" data-b38-pick="BGM" type="button" title="' +
          转义('传一段音乐：存进媒体库并登记一条「BGM」，当场告诉你代号；【界面】里写 {"bgm":"#A2"} 就能放。') +
          '">＋ 选一段音乐</button>' +
        '<input type="file" data-b38-file="BGM" accept=".mp3,.ogg,.m4a,.wav" style="display:none">' +
        '<button class="b38-play" data-b38-play="BGM" type="button"' + (音们.length ? '' : ' disabled') +
          ' title="' + 转义(音们.length ? '当场听一遍这段音乐' : '媒体库里还没有「BGM」素材 —— 先点左边「选一段音乐」') + '">试听</button>' +
        '<span class="b38-note" data-b38-has="BGM">' +
          (音们.length ? ('媒体库里已有 ' + 音们.length + ' 段音乐：' + 音们.slice(0, 3).map(function (x) { return 文(x.code) + ' ' + 文(x.名称) }).join('、')) :
            '还没传过音乐 —— 不传也行，只是这张卡一直安静。') + '</span>' +
        '<audio data-b38-audio="BGM" controls style="display:none"></audio>' +
      '</div>' +
      '<details class="b38-note"><summary>手写素材调用格式</summary><p class="b38-why">换背景：在【场景】中写 <b>场景名 ｜ #代号 ｜ BGM 代号</b>；' +
        '临时插一张 CG = 写【界面】<b>{"cg":"#代号"}</b>；换 BGM = 写【界面】<b>{"bgm":"#代号"}</b>。' +
        '页面按代号读取素材。</p></details>' +
      '</div>';
    return h;
  }

  /* ============================================================
     ④ 分组 + 一键全装 / 全卸（B38-3）
     ------------------------------------------------------------
     「组」就是开始区里那三行：⚡ 一整套 / ★ 单独用一个 / 其他页面。
     以前只能一条一条点「就用这个」，装完发现多了一页，也只能一页页删。
     ------------------------------------------------------------ */
  function 分组们() {
    var 全 = 模板全();
    var 名 = {}; 全.forEach(function (t) { if (t && t.id) 名[文(t.id)] = t });
    function 取(名单) { return 数组(名单).filter(function (id) { return !!名[文(id)] }) }
    var 整套 = 取(根.APP_整套 || ['setup-single', 'gal-hud', 'gal-scene', 'gal-choice']);
    var 星 = 取(根.APP_星模板 || ['setup-single', 'gal-hud', 'bars', 'gal-scene']);
    var 高级 = 数组(根.APP_高级模板 || ['raw', 'blank']);
    var 其他 = 全.filter(function (t) {
      var id = 文(t.id);
      return 星.indexOf(id) < 0 && 高级.indexOf(id) < 0;
    }).map(function (t) { return 文(t.id) });
    return [
      { 键: '整套', 名: '⚡ 一整套', 说: '四页一次建齐就能玩', 模板们: 整套 },
      { 键: '星', 名: '★ 单独用一个', 说: '每页自己就能用，不装整套也行', 模板们: 星 },
      { 键: '其他', 名: '其他页面', 说: '不常用，做特定效果时再挑', 模板们: 其他 }
    ];
  }
  function 找组(键) {
    var s = 文(键);
    var 列 = 分组们();
    if (s === '*') return { 键: '*', 名: '全部分组', 模板们: Array.from(new Set(列.reduce(function (a, g) { return a.concat(g.模板们); }, []))) };
    for (var i = 0; i < 列.length; i++) if (列[i].键 === s) return 列[i];
    return null;
  }
  /** 这一组建了几页（按模板去重，同一模板建两条也只算一格） */
  function 组计数(键) {
    var g = 找组(键);
    if (!g) return { 已建: 0, 共: 0, 满: false };
    var 建 = {};
    页面们().forEach(function (it) { if (it && it.模板) 建[文(it.模板)] = true });
    var 已 = g.模板们.filter(function (id) { return !!建[文(id)] }).length;
    return { 已建: 已, 共: g.模板们.length, 满: g.模板们.length > 0 && 已 === g.模板们.length };
  }
  /** 组头那条：计数 + 两颗按钮（画在开始区每一组的标题行上） */
  function 组条HTML(键) {
    var 计 = 组计数(键);
    return '<span class="b38-grp" data-b38-grp="' + 转义(键) + '">' +
      '<span class="b38-grpn" data-b38-grpn="' + 转义(键) + '">已建 ' + 计.已建 + ' / ' + 计.共 + '</span>' +
      '<button class="b38-allin" data-b38-allin="' + 转义(键) + '" type="button" title="' +
        转义('把这一组还没建的页面一次建齐（已经有的不重复建）') + '">⚡ 一键全装</button>' +
      '<button class="b38-allout" data-b38-allout="' + 转义(键) + '" type="button" title="' +
        转义('把这一组已建的页面从卡里撤掉 —— 模板本身还在，随时能再装；卸完可以点「撤销」') + '">⚡ 一键全卸</button>' +
      '</span>';
  }

  /* 撤销栈：只留最后一次全卸（多留几层会让「撤销」到底撤哪次说不清） */
  var 撤销栈 = null;

  function 新一行(id) {
    if (typeof 根.app新增 === 'function') {
      try {
        var item = 根.app新增(id), t = 模板在表(id);
        item.标题 = t ? 文(t.名) : 文(id);
        if (typeof 根.app参数 === 'function') item.参数 = 根.app参数(item);
        return item;
      } catch (e) {}
    }
    return { id: 'ap' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      模板: id, 标题: '', 参数: {}, 规则id: '', 开: true, 格式正文: '', 格式标题: '', 触发: '' };
  }
  /* 改完页面列表要落盘，不然刷新一下就没 —— 和「＋ 新建模板」同一个口。
     注意 `STORE.saveApps` 自己不写「标题和参数都空」的页（工具不把空白页塞进工程），
     所以下面那句提示里要写明「先填字」，不然作者会以为丢了。 */
  function 存页() {
    try { if (根.STORE && typeof 根.STORE.saveApps === 'function') 根.STORE.saveApps() } catch (e) {}
  }

  function 装一组(g) {
    var 建 = {};
    页面们().forEach(function (it) { if (it && it.模板) 建[文(it.模板)] = true });
    var 新 = 0;
    g.模板们.forEach(function (id) {
      if (建[文(id)]) return;
      var 判 = 页面可用(id);
      if (!判.可用) return;
      页面们().push(新一行(id));
      新++;
    });
    return 新;
  }

  async function 全装(键) {
    if (批量保存中) return { ok: false, 话: '正在保存上一次批量操作，请稍候。' };
    if (!根.STORE || !根.STORE.live) return { ok: false, 话: '请先连接工程，再批量添加页面。' };
    var 是全部 = (文(键) === '*');
    var 组们 = 是全部 ? 分组们() : [找组(键)];
    if (!组们.length || !组们[0]) return { ok: false, 话: '没有这一组：' + 文(键) };
    var 新 = 0, 名字 = [];
    组们.forEach(function (g) { 新 += 装一组(g); if (g.模板们.length) 名字.push(g.名) });
    /* 去重：同一个模板在两组里都算一次（「整套」和「单独用」本来就交叉） */
    if (新) {
      var 保存结果 = await 保存批量变更(根.STORE.project, 根.STORE.vault, false);
      if (!保存结果.ok) return 保存结果;
    }
    重画();
    if (!新) {
      return { ok: true, 新建: 0, 话: (是全部 ? '所有组' : '「' + 组们[0].名 + '」') +
        ' 的页面本来都建过了 —— 没动，免得重复建同一页' };
    }
    return { ok: true, 新建: 新, 话: (是全部 ? '所有组' : '「' + 组们[0].名 + '」') + ' 已添加：新建 ' + 新 + ' 页' +
      (是全部 ? '（三组一起）' : '') + ' —— 下面列表里就能一页页改参数' };
  }

  var 批量保存中 = false;
  async function 保存批量变更(工程, 仓, 允许清空, 卸下ID) {
    批量保存中 = true;
    if (typeof 根.页面模板刷新 === 'function') 根.页面模板刷新();
    var 同工程 = function () { return 根.STORE.project === 工程 && 根.STORE.vault === 仓; };
    try {
      for (var 方法 of ['saveApps', 'saveRegex']) {
        if (!同工程()) throw new Error('工程已变化，未继续保存');
        if (typeof 根.STORE[方法] !== 'function') throw new Error('保存接口不可用：' + 方法);
        var 保存参数 = 方法 === 'saveRegex' ? 允许清空 === true : (Array.isArray(卸下ID) && 卸下ID.length ? 卸下ID : undefined);
        var 果 = await 根.STORE[方法](保存参数);
        if (!果 || !果.ok || 果.local) throw new Error((果 && (果.因为 || 果.error)) || '未收到保存成功结果');
      }
      if (!同工程()) throw new Error('工程已变化，未继续同步格式');
      var 同步 = await 根.同步格式条目();
      if (!同步 || !同步.ok) throw new Error((同步 && 同步.说明) || '格式未同步');
      return { ok: true };
    } catch (e) {
      if (同工程() && 根.待应用) 根.待应用.记('apps', '批量页面变更尚未完整保存，请重试应用', function () { return 保存批量变更(工程, 仓, 允许清空, 卸下ID).then(function (r) { return r.ok; }); });
      return { ok: false, 话: '批量操作尚未完整保存：' + String(e.message || e) + '。配置保留在当前工程草稿中，请重试保存。' };
    } finally { 批量保存中 = false; if (同工程()) 重画(); }
  }

  async function 全卸(键) {
    if (批量保存中) return { ok: false, 话: '正在保存上一次批量操作，请稍候。' };
    if (!根.STORE || !根.STORE.live) return { ok: false, 话: '请先连接工程，再卸载页面。' };
    var g = 找组(键);
    if (!g) return { ok: false, 话: '没有这一组：' + 文(键) };
    if (!g.模板们.length) return { ok: false, 话: '「' + g.名 + '」这一组现在是空的（当前卡型没有它的模板）' };
    var 页 = 页面们();
    var 留 = [], 卸 = [];
    页.forEach(function (it, i) {
      if (it && g.模板们.indexOf(文(it.模板)) >= 0) 卸.push({ 位置: i, 项: it });
      else 留.push(it);
    });
    if (!卸.length) return { ok: true, 卸下: 0, 话: '「' + g.名 + '」一页都没建过 —— 没有可卸的' };
    var 卸下ID = 卸.map(function (x) { return x.项 && x.项.id; }).filter(function (id) { return id !== undefined && id !== null; });
    var 关联规则 = (根.REGEX_RULES || []).map(function (r, i) { return { 项: r, 位置: i }; }).filter(function (x) { return 卸.some(function (u) { return x.项 && (x.项.fromApp === u.项.id || x.项.id === 'ap-' + u.项.id); }); });
    撤销栈 = { 规则: 关联规则, 组: g.键, 组名: g.名, 卸: 卸, 工程: 根.STORE && 根.STORE.project, 仓: 根.STORE && 根.STORE.vault };
    try {
      var 新列 = 留.slice(0);
      根.APPS.items = 新列;
      根.REGEX_RULES = (根.REGEX_RULES || []).filter(function (r) { return !关联规则.some(function (x) { return x.项 === r; }); });
      根.APPS_选 = Math.max(0, Math.min(根.APPS_选, 新列.length - 1));
    } catch (e) {}
    var 保存结果 = await 保存批量变更(撤销栈.工程, 撤销栈.仓, true, 卸下ID);
    if (!保存结果.ok) return 保存结果;
    重画();
    return { ok: true, 卸下: 卸.length, 话: '「' + g.名 + '」已卸下 ' + 卸.length + ' 页 —— 模板本身还在，随时能再装；想反悔就点「撤销」' };
  }

  async function 撤销全卸() {
    if (批量保存中) return { ok: false, 话: '正在保存上一次批量操作，请稍候。' };
    if (!根.STORE || !根.STORE.live) return { ok: false, 话: '请先连接工程，再撤销卸载。' };
    if (撤销栈 && 根.STORE && (撤销栈.工程 !== 根.STORE.project || 撤销栈.仓 !== 根.STORE.vault)) 撤销栈 = null;
    if (!撤销栈 || !撤销栈.卸.length) return { ok: false, 话: '没有可撤销的（上一次全卸已经撤过，或者还没卸过）' };
    var 页 = 页面们();
    if (撤销栈.卸.some(function (x) { return 页.some(function (p) { return p.id === x.项.id; }); }) || (撤销栈.规则 || []).some(function (x) { return (根.REGEX_RULES || []).some(function (r) { return r.id === x.项.id; }); })) return { ok: false, 话: '页面或规则已经变化，未覆盖现有内容；请先检查当前配置。' };
    var 回 = 0;
    撤销栈.卸.forEach(function (x) {
      if (!x || !x.项) return;
      var 位 = Math.max(0, Math.min(页.length, Number(x.位置) || 0));
      页.splice(位, 0, x.项);
      回++;
    });
    (撤销栈.规则 || []).forEach(function (x) { 根.REGEX_RULES.splice(Math.min(x.位置, 根.REGEX_RULES.length), 0, x.项); });
    var 名 = 撤销栈.组名, 原栈 = 撤销栈;
    撤销栈 = null;
    var 保存结果 = await 保存批量变更(原栈.工程, 原栈.仓);
    if (!保存结果.ok) return 保存结果;
    重画();
    return { ok: true, 回: 回, 话: '已把「' + 名 + '」的 ' + 回 + ' 页放回来（位置和刚才一样）' };
  }

  /* ============================================================
     新建页面 / 导入 JSON（B38-4 / B38-5）
     ============================================================ */
  function 新建页面(id) {
    var 判 = 页面可用(id);
    if (!判.可用) return { ok: false, 话: 判.为什么 };
    var 页 = 页面们();
    var 条 = 新一行(文(id));
    页.push(条);
    try { 根.APPS_选 = 页.length - 1 } catch (e) {}
    存页();
    重画();
    return { ok: true, 下标: 页.length - 1, 模板: 文(id),
      话: '已在下面就地加了一页「' + 文(判.模板 && 判.模板.名 || id) + '」—— 没有跳走，右边就能填标题和内容；' +
        '（空白页工具不会存进工程 —— 先填两个字，再点「应用当前效果」）' };
  }

  /** 空态：说清为什么空 + 给两条路（不要只说「还没有」） */
  function 空态HTML() {
    return '<div class="b38-empty" data-b38-empty="1">还没有页面效果。请在本页「添加页面效果」选择模板，或导入已有页面模板。</div>';
  }

  /** 读一份页面 JSON（{模板, 标题, 参数} 或 [ … ] 取第一条）→ 变成一页 */
  function 导入页面JSON(文2) {
    var 原 = String(文2 == null ? '' : 文2);
    if (!原.trim()) return { ok: false, 话: '文件是空的 —— 没有可导入的页面' };
    var 解 = null;
    try { 解 = JSON.parse(原) } catch (e) {
      return { ok: false, 话: '这份文件读不懂（不是合法 JSON）：' + ((e && e.message) || e) + ' —— 确认是「导出模板」存的 .json 吗' };
    }
    if (Array.isArray(解)) 解 = 解[0];
    if (解 && 解.items && Array.isArray(解.items)) 解 = 解.items[0];
    if (!解 || typeof 解 !== 'object') return { ok: false, 话: '这份 JSON 里没有一页（第一层不是对象）' };
    /* 两份东西长得很像，别让作者传错了还以为是坏了：
       「面板模板」是 galgame 套装那四块（{面板:[…]}），不是这里的页面。 */
    if (Array.isArray(解.面板)) {
      return { ok: false, 话: '这是「面板模板」（galgame 套装那四块），不是页面模板 —— ' +
        '去「galgame 套装」那块的「⬆ 导入套装 / ⬆ 导入模板」用；这里要的是页面 JSON（带 模板 / id 的那种）' };
    }
    /* 认两种写法：应用页的 {模板, 参数} 和模板的 {id, 字段} */
    var id = 文(解.模板 || 解.id || 解.模板id);
    if (!id) return { ok: false, 话: '这份 JSON 没写模板（缺 模板 / id 这一项）—— 不知道要建哪种页面' };
    var 判 = 页面可用(id);
    if (!判.可用) return { ok: false, 话: 判.为什么 };
    var 条 = 新一行(id);
    if (解.标题 && 文(解.标题).trim()) 条.标题 = 文(解.标题);
    if (解.参数 && typeof 解.参数 === 'object') 条.参数 = 解.参数;
    var 页 = 页面们();
    页.push(条);
    try { 根.APPS_选 = 页.length - 1 } catch (e) {}
    重画();
    var 保存回执;
    if (!根.STORE) {
      保存回执 = Promise.resolve({ ok: true, local: true });
    } else {
      try {
        保存回执 = Promise.resolve(根.STORE.saveApps()).catch(function () { return { ok: false }; });
      } catch (e) {
        保存回执 = Promise.resolve({ ok: false });
      }
    }
    return { ok: true, 话: '已从 JSON 建出一页「' + 文(判.模板.名) + '」—— 在下面列表里，右边能接着改', 保存回执: 保存回执 };
  }

  /* ============================================================
     ⑤ 小白 DIY 三档（B38-8）
     ------------------------------------------------------------
     三层递进，**每层都能当场「试」**。要紧的是「试出来的 = 出卡后的」：
     预览不吃自己那份设置，直接读「制作区」的参数（出卡写进
     `assets/制作.json` 的也是这一份）—— 两处各存一份，迟早对不上。
     ------------------------------------------------------------ */
  var DIY档表 = [
    { 键: '开关层', 名: '第一档 · 开关层',
      说: '三张开关 + 换一张图 / 一段音乐。不写一行代码，日常 80% 的活到这儿就够了。',
      能改: '状态栏 / 头像 / 背景 / 音频 四个是开是关，底图和 BGM 换成哪一张、哪一段' },
    { 键: '选图改字层', 名: '第二档 · 选图改字层',
      说: '状态栏换个样子、改完点「试」立刻看到。',
      能改: '名字样式（徽章 / 下划线 / 纯文字）—— 名字和标签是**从角色和变量里取的**，不是写死的字：' +
        '这一档改的是"长什么样"，改不了名字本身（要改名字去设定库改人物）' },
    { 键: '拼块层', 名: '第三档 · 拼块层',
      说: '头像、名字、好感条、心墙条、天数 这些块，排顺序、调大小。',
      能改: '块的顺序与大小 —— **这一层现在只能预览**，原因写在下面，不糊弄' }
  ];

  function DIY档们() { return DIY档表.map(function (x) { return x }) }

  var 预览模式 = '开关层';
  function DIYHTML(参) {
    if (!卡可用('状态栏').可用) return '';
    return 根.页面预览界面.HTML({ 模式: 预览模式, 展开: true,
      预览HTML: DIY预览HTML(预览模式, 拼块设置()) });
  }
  function 刷新预览() {
    var el = document.querySelector('[data-page-preview]');
    if (!el) return;
    var id = el.contains(document.activeElement) ? document.activeElement.id : '';
    el.outerHTML = DIYHTML();
    var next = id && document.getElementById(id);
    if (next) next.focus({ preventScroll: true });
  }

  /** 名字样式只认卡里那三种 —— 别的值不许在预览里"画出来"骗人 */
  function 状态栏规格(参) {
    参 = 参 || {};
    var 样 = 文(参.名字样式);
    var 认 = 名字样式们.indexOf(样) >= 0;
    return { 开: 参.状态栏 !== false, 头像: 参.状态栏头像 !== false,
      名字样式: 认 ? 样 : '徽章', 背景: 参.背景 !== false, 音频: 参.音频 !== false,
      样式不认识: !认, 原样式: 样 };
  }
  function 规格键() { return ['开', '头像', '名字样式', '背景', '音频'] }

  /**
   * 「试」出来的预览
   * 设置 = 在卡参数之上盖一层（当场试，不写盘）
   */
  function DIY预览HTML(档键, 设置) {
    var 参 = {};
    var 基 = 当前参();
    Object.keys(基).forEach(function (k) { 参[k] = 基[k] });
    Object.keys(设置 || {}).forEach(function (k) { 参[k] = 设置[k] });
    var 规 = 状态栏规格(参);
    var 名 = 文((设置 || {}).名字) || '阿棠';
    var 档 = 文(档键);

    var 头 = '<div class="b38-pv" data-b38-pv="' + 转义(档) + '">';

    if (档 === '拼块层') {
      var 序 = 数组((设置 || {}).块序);
      if (!序.length) 序 = ['头像', '名字', '好感条', '心墙条', '天数'];
      var 有 = { 头像: 规.头像, 名字: true, 好感条: false, 心墙条: false, 天数: false };
      return 头 +
        '<div class="b38-hud" data-b38-hud="1" data-hud-on="' + (规.开 ? '1' : '0') + '" data-hud-av="' + (规.头像 ? '1' : '0') + '">' +
          序.map(function (块) {
            var 亮 = 有[块];
            return '<span class="b38-blk' + (亮 ? ' on' : '') + '" data-b38-blk="' + 转义(块) + '">' + 转义(块) +
              (亮 ? '' : '<em>（普通卡这一版没有它）</em>') + '</span>';
          }).join('') +
        '</div>' +
        '<p class="b38-line">……雨下大了，她把手里的伞往你这边偏了偏。</p>' +
        '<p class="b38-note" data-b38-honest="1">普通卡当前支持头像和名字；其他块仅用于布局示意。</p>' +
        '</div>';
    }

    /* 开关层 / 选图改字层：同一块聊天窗，按规格摆 */
    var 样式不看 = 规.样式不认识
      ? ('<p class="b38-note">卡里没有「' + 转义(规.原样式) + '」这种名字样式 —— 只有 ' + 名字样式们.join(' / ') +
        ' 三种，现在按「徽章」显示（要做条状 / 卡片得先让导出的页面认新的名字样式，这一轮没做）。</p>')
      : '';
    return 头 +
      '<div class="b38-pvstage">' +
        (规.开
          ? ('<div class="b38-hud" data-b38-hud="1" data-hud-on="1" data-hud-av="' + (规.头像 ? '1' : '0') + '"' +
              ' data-hud-name="' + 转义(规.名字样式) + '" data-hud-bg="' + (规.背景 ? '1' : '0') + '">' +
              (规.头像 ? '<span class="b38-av">' + 转义(名.slice(0, 1)) + '</span>' : '') +
              '<b class="b38-nm">' + 转义(名) + '</b>' +
              '<span class="b38-tagline">稻荷村 · 第 3 天</span>' +
            '</div>')
          : '<div class="b38-hud" data-b38-hud="1" data-hud-on="0"><span class="b38-nm">（状态栏关掉了 —— 聊天里不会出现头像与名字条）</span></div>') +
        '<p class="b38-line">……雨下大了，她把手里的伞往你这边偏了偏。</p>' +
        (规.背景 ? '' : '<p class="b38-note">背景关掉了：这一屏只有底色。</p>') +
        (规.音频 ? '' : '<p class="b38-note">音频关掉了：这一屏不放音乐。</p>') +
      '</div>' +
      样式不看 +
      '<p class="b38-note">当前设置示意，实际效果以「试玩与交付」中的试玩为准。</p>' +
      '</div>';
  }

  /* ============================================================
     整块（美化页挂这一行）
     ============================================================ */
  function 画分区() {
    var 内容 = DIYHTML(当前参());
    return 内容 ? '<div class="pcard b38" data-b38="1">' + 内容 + '</div>' : '';
  }

  /* ============================================================
     选文件 → 上传 → 登记（背景 / BGM）
     ------------------------------------------------------------
     走的是媒体库同一条路（STORE.uploadMedia + 媒体库登记项），
     所以传进来的东西在「媒体库」里也看得见，不会变成两份。
     ============================================================ */
  function 选文件(类别) {
    var 框 = null;
    try { 框 = document.querySelector('[data-b38-file="' + 类别 + '"]') } catch (e) {}
    if (!框) { 说('找不到文件选择框 —— 刷新一下页面再试'); return false }
    try { 框.value = '' } catch (e) {}
    try { if (框.click) { 框.click(); return true } } catch (e) {}
    说('这个浏览器不让打开文件选择'); return false;
  }

  function 收文件(类别, 文件) {
    if (!文件) return;
    var 判 = 收不收(类别, 文件.name);
    if (!判.ok) { 说(判.因); return }        /* 不收就说清为什么，不静默吞掉 */
    var 名 = 文(文件.name).replace(/\.[A-Za-z0-9]+$/, '').replace(/[\\/:*?"<>|#【】\s]/g, '_').slice(0, 30);
    if (!名 || 名.length < 2) 名 = (类别 === 'BGM' ? 'BGM_' : '背景_') + Date.now().toString(36);
    var ST = 根.STORE;
    if (!ST || typeof ST.uploadMedia !== 'function') {
      说('这个环境不能上传文件（STORE 没挂）—— 去「插入素材」那张卡里传，或者用「🔗 用链接」');
      return;
    }
    var 类名 = (类别 === 'BGM') ? 'BGM' : '背景';
    var 用途 = (类名 === 'BGM' ? 'BGM_' : '背景_') + 名;
    说('正在上传「' + 文(文件.name) + '」…');
    ST.uploadMedia(文件, 名).then(function (d) {
      var 路 = d && d.path ? String(d.path) : '';
      if (!路) { 说('上传没返回文件路径 —— 换个文件再试'); return }
      if (typeof 根.媒体库登记项 !== 'function') { 说('媒体库没装上（媒体清单.js 没加载）—— 刷新页面再试'); return }
      /* **必须带 关联**：媒体库里没绑的条目不会进卡（`前端媒体表` 只收已绑的），
         只传不绑 = 作者以为换上了、出卡后什么都没有 —— 那是最坏的一种「看起来成功了」。
         带 关联 会顺带生成一条卡内「素材词条」，所以把这件事也说一句。 */
      return Promise.resolve(根.媒体库登记项({
        类别: 类名, 名称: 名, 用途: 用途,
        文件: 路, 体积: (d && d.bytes) || 0, 原始文件名: 文(文件.name), 类型: 'file',
        关联: [用途]
      }, true)).then(function () {
        说('已登记并绑进这张卡：「' + 名 + '」（' + 类名 + '）—— 卡里多了一条素材词条「' + 用途 + '」，' +
          '底图 / 音乐按它取文件；' + (类名 === 'BGM' ? '【界面】写 {"bgm":"#代号"} 就放' : '【场景】写 场景名 ｜ #代号 就换上'));
        重画();
      });
    }).catch(function (e) { 说('上传失败：' + ((e && e.message) || e)) });
  }

  function 试看试听(类别) {
    var 条们 = 媒体们(类别);
    if (!条们.length) {
      return { ok: false, 话: '媒体库里还没有「' + 类别 + '」素材 —— 先点「' + (类别 === 'BGM' ? '选一段音乐' : '选一张图当背景') + '」' };
    }
    var 路 = 文(条们[0].文件);
    if (!路) return { ok: false, 话: '这条素材没有文件路径（可能是外链）—— 去媒体库点「试听/试看」看它' };
    if (类别 === 'BGM') {
      var 声 = null;
      try { 声 = document.querySelector('[data-b38-audio="BGM"]') } catch (e) {}
      if (声) {
        声.style.display = '';
        声.src = 路;
        try { 声.play() } catch (e1) {}
      }
      return { ok: true, 话: '正在放「' + 文(条们[0].名称) + '」—— 玩家进卡里听到的就是这一段' };
    }
    var 盒 = null;
    try { 盒 = document.querySelector('[data-b38-shot="背景"]') } catch (e) {}
    if (盒) 盒.innerHTML = '<img class="b38-thumb" alt="背景试看" src="' + 转义(路) + '">';
    return { ok: true, 话: '这就是底图（聊天窗会在正文下面铺它）' };
  }

  /* ============================================================
     交互（一律挂在文件末尾，别插进别人的监听器里 —— E-081）
     ============================================================ */
  /* 「试」展开哪一档：只记一个键，重画后还开着 */



  try {
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('click', function (ev) {
        var t = ev.target;
        if (!t || !t.closest) return;

        if (t.closest('[data-b38-newpage]')) {
          var r0 = 新建页面('blank');
          说(r0.话);
          return;
        }
        var 新 = t.closest('[data-b38-new]');
        if (新) {
          if (新.disabled) { 说('这一项现在建不了 —— 原因写在按钮上（普通卡没有 galgame 的那几块）'); return }
          var r1 = 新建页面(新.getAttribute('data-b38-new'));
          说(r1.话);
          return;
        }
        var 装 = t.closest('[data-b38-allin]');
        if (装) { 全装(装.getAttribute('data-b38-allin')).then(function (r) { 说(r.话); }); return }
        var 卸 = t.closest('[data-b38-allout]');
        if (卸) { 全卸(卸.getAttribute('data-b38-allout')).then(function (r) { 说(r.话); }); return }
        if (t.closest('[data-b38-undo]')) { 撤销全卸().then(function (r) { 说(r.话); }); return }

        var 选 = t.closest('[data-b38-pick]');
        if (选) { 选文件(选.getAttribute('data-b38-pick')); return }
        var 放 = t.closest('[data-b38-play]');
        if (放) { if (放.disabled) return; var r5 = 试看试听(放.getAttribute('data-b38-play')); 说(r5.话); return }

        if (t.closest('[data-b38-uploadjson]')) {
          var 框 = document.querySelector('[data-b38-jsonfile]');
          if (框 && 框.click) 框.click();
          return;
        }
        var 预 = t.closest('[data-b38-preset]');
        if (预) {
          var 样 = 预.getAttribute('data-b38-preset');
          var r6 = 切样式(样);
          说(r6.话);
          刷新预览();
          return;
        }

        var 块 = t.closest('[data-b38-blk]');
        if (块) {
          var 名 = 块.getAttribute('data-b38-blk');
          块设置 = 挪块(块设置, 名);
          刷新预览();
          return;
        }
      });

      document.addEventListener('change', function (ev) {
        var t = ev.target;
        if (!t || !t.getAttribute) return;
        if (t.id === 'page-preview-mode') {
          if (['开关层', '选图改字层', '拼块层'].indexOf(t.value) >= 0) { 预览模式 = t.value; 刷新预览(); }
          return;
        }
        var 开 = t.getAttribute('data-b38-tgl');
        if (开) { var r = 切开关(开, !!t.checked); 说(r.话); 刷新预览(); return }
        var 类 = t.getAttribute('data-b38-file');
        if (类) { 收文件(类, t.files && t.files[0]); 刷新预览(); return }
        if (t.getAttribute('data-b38-jsonfile')) {
          var f = t.files && t.files[0];
          if (!f) return;
          try {
            var 文件STORE = 根.STORE,
                文件工程 = 根.STORE && 根.STORE.project,
                文件仓 = 根.STORE && 根.STORE.vault,
                文件live = 根.STORE && 根.STORE.live;
            var 同状态 = function () {
              var S = 根.STORE;
              return S === 文件STORE && (!S || (S.project === 文件工程 && S.vault === 文件仓 && S.live === 文件live));
            };
            var rd = new FileReader();
            rd.onload = function () {
              if (!同状态()) return;
              var r = 导入页面JSON(String(rd.result == null ? '' : rd.result));
              if (!r || !r.ok) { 说(r && r.话); return; }
              Promise.resolve(r.保存回执).then(function (回执) {
                if (回执 && 回执.stale) return;
                if (!同状态()) return;
                if (!回执 || 回执.ok !== true) { 说('保存失败，已保留草稿。'); return; }
                if (回执.local) { 说('仅保留在当前页面草稿中。'); return; }
                说('JSON 模板导入成功。');
              });
            };
            rd.onerror = function () { 说('文件读不出来：' + 文(f.name)) };
            rd.readAsText(f, 'utf-8');
          } catch (e) { 说('这个浏览器读不了本地文件 —— 换一个再试') }
          return;
        }
      });
    }
  } catch (e) {}

  /** 第二档：换名字样式 = 直接写进卡（不是只改预览） */
  function 切样式(样) {
    var s = 文(样);
    if (名字样式们.indexOf(s) < 0) return { ok: false, 话: '卡里没有「' + s + '」这种名字样式' };
    var Z = 根.制作区;
    if (!Z || typeof Z.改参数 !== 'function') return { ok: false, 话: '「制作区」没装上 —— 改不了' };
    var r = Z.改参数('名字样式', s);
    重画();
    return { ok: r && r.ok, 话: (r && r.话) || ('名字样式已换成「' + s + '」') };
  }

  /* 拼块层的块序：只在这一屏里生效（见 DIY预览HTML 里那句实话） */
  var 块设置 = { 块序: ['头像', '名字', '好感条', '心墙条', '天数'] };
  function 拼块设置() { return { 块序: 块设置.块序.slice(0) } }
  function 挪块(设置, 块名) {
    var 序 = 数组(设置 && 设置.块序).slice(0);
    var i = 序.indexOf(块名);
    if (i < 0) 序.push(块名);
    else { 序.splice(i, 1); 序.push(块名); }
    return { 块序: 序 };
  }
  function 设块序(列) { 块设置 = { 块序: 数组(列).slice(0) }; return 拼块设置() }

  /* ------------------------------------------------------------
     试开状态（直接预览用）
     ------------------------------------------------------------
     设试开(键) 记住当前「试」的是哪一档，直接预览读 试开着。
     这里补回声明：缺了它，下面导出对象求值时 设试开 未定义，
     整块玩家页在启动阶段就 ReferenceError。
     ------------------------------------------------------------ */
  var 试开着 = '';
  function 设试开(键) { 试开着 = 文(键); return 试开着; }

  /* ------------------------------------------------------------
     对外
     ------------------------------------------------------------ */
  根.玩家页 = {
    版本: 版本,
    开关卡们: 开关卡表, 开关HTML: 开关HTML, 卡可用: 卡可用, 切开关: 切开关,
    图格式: 图格式, 音格式: 音格式, 支持图格式: 支持图格式, 支持音格式: 支持音格式, 收不收: 收不收,
    直连HTML: 直连HTML, 试看试听: 试看试听, 收文件: 收文件, 选文件: 选文件,
    新建四种: 新建四种, 顶部HTML: 顶部HTML, 新建页面: 新建页面, 导入页面JSON: 导入页面JSON,
    分组们: 分组们, 组计数: 组计数, 组条HTML: 组条HTML,
    全装: 全装, 全卸: 全卸, 撤销全卸: 撤销全卸, 全装所有组: function () { return 全装('*'); },
    批量忙: function () { return 批量保存中; },
    可撤销全卸: function () { return !!(撤销栈 && 撤销栈.卸.length && 根.STORE && 撤销栈.工程 === 根.STORE.project && 撤销栈.仓 === 根.STORE.vault); },
    空态HTML: 空态HTML,
    DIY档们: DIY档们, DIYHTML: DIYHTML, DIY预览HTML: DIY预览HTML,
    规格键: 规格键, 状态栏规格: 状态栏规格,
    切样式: 切样式, 设块序: 设块序, 拼块设置: 拼块设置,
    设试开: 设试开, 当前参: 当前参,
    画分区: 画分区
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
