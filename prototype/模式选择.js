/* 模式选择.js · 战斗模式（世界观 / 战斗模型 / 界面）三件套切换（2026-10-21）
   ============================================================================
   用户要的：「战斗模式切换，给个非常明显和美观的下拉条，能让制卡者选择，
   选择不同的就是不同的世界观、风格、战斗模型等。」

   一个「模式」不是一个下拉值，是**三件绑在一起的东西**：

     世界观 → 进设定库的那条 `concept/rule` 词条（AI 读它才知道这是个什么世界）
     战斗模型 → 用哪个规则包（伤害公式 / 数值管线 / 回合粒度 / 先手）
     风格 → 界面主题色 + 状态栏日夜

   为什么绑在一起：作者选了「修仙」，却还用着 gen5 的六维伤害公式，
   那算出来的是宝可梦的数，套着修仙的名 —— 玩家一眼就看出来不对。
   **选一个，三样一起换**；想混搭的走「自定义」，那是作者的自由。

   世界观词条有**字数与边界限制**（见 `世界观规范`）：
   不写秘密、不写只有某地才有的东西、不留结局 —— 留白比写完更有用。
   ============================================================================ */
(function () {
  var 根 = typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this);

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 字(s) { return 文(s).length }

  /* ============================================================
     一、世界观规范（给作者看的硬边界）
     ============================================================ */

  var 世界观规范 = {
    最少: 200,
    最多: 600,
    硬上限: 900,
    段落: ['世界是什么', '力量从哪来', '人们怎么生活', '留一句未知'],
    禁止: ['阿尔宙斯', '创世', '神造', '真实身份是', '其实是', '最终boss', '结局'],
    允许: '世界怎么运转 · 力量从哪来 · 普通人怎么过 · 一句「还有很多说不清的」',
    说明: '标准版不写秘密、不写只有某地才有的东西、不留结局。' +
      '作者想写得更细是自由，但**写得越细，玩家能自己脑补的就越少**。'
  };

  /* ============================================================
     二、两个模式（2026-11-01 起只有修仙 + 宝可梦；魔法 / 通用已下线）
     ============================================================ */

  var 模式们 = [
    {
      id: 'cultivation', 名: '修仙', 短: '修仙',
      图标: '⛩', 主色: '#2E7D6B', 辅色: '#C9A227', 渐变: 'linear-gradient(135deg,#2E7D6B,#1B4B41 60%,#C9A227)',
      一句: '境界森严，一击定生死',
      标签: ['减法公式', '九境 36 层', '境界压制'],
      单位: '层', 顶: 36, 每场回合: 4, 每层加点: 5,
      规则包: 'battle-pack.cultivation.json',
      引擎: { 数值管线: '属性转化', 伤害公式: '减法', 回合粒度: '逐回合', 先手: '境界' },
      属性: ['金', '木', '水', '火', '土'],
      状态栏主题: 'night',
      世界观:
        '这是一个以「气」为根基的世界。天地间流转着稀薄的灵气，能引气入体的人被称为修士。\n\n' +
        '修士的路被分成九个境界，从炼气到真仙境，每个大境又分四层。境界的差距是实的——高境者对低境者，力道、速度、感知都成倍碾压，跨两境以上往往连还手的余地都没有。\n\n' +
        '修士靠功法修炼，靠丹药突破，靠法宝护身。功法有品阶，仙品可遇不可求；丹药分上中下，能洗髓的少，能吃死人的多。宗门、世家、散修各成一路，坊市是唯一不分出身的地方。\n\n' +
        '普通人日出而作，一辈子见不到一次御剑。他们知道有仙人，也知道仙人不管凡人的事。\n\n' +
        '这个世界里有很多说不清的东西：为什么有的地方灵气浓、有的地方枯竭，上古的洞府是谁留下的，飞升之后去了哪里。有人穷尽一生去问，都没有答案。'
    },
    {
      id: 'pokemon', 名: '宝可梦', 短: '宝可梦',
      图标: '◉', 主色: '#3B82C4', 辅色: '#F6C445', 渐变: 'linear-gradient(135deg,#3B82C4,#1E4E7A 60%,#F6C445)',
      一句: '八道馆、四天王、地区冠军',
      标签: ['官方 gen5', '十八属性', '六维成长'],
      单位: '级', 顶: 100, 每场回合: 3.5, 每级加点: 3,
      规则包: 'battle-pack.pokemon.json',
      引擎: { 数值管线: '种族值', 伤害公式: 'gen5', 回合粒度: '逐回合', 先手: '速度' },
      属性: ['一般', '火', '水', '草', '电', '冰', '格斗', '毒', '地面', '飞行',
        '超能', '虫', '岩石', '幽灵', '龙', '恶', '钢', '妖精'],
      状态栏主题: 'day',
      世界观:
        '这是一个人类与宝可梦共同生活的世界。宝可梦遍布野外、城市与海洋，人们捕捉、培育、与它们并肩作战。\n\n' +
        '孩子到十岁可以领取自己的第一只宝可梦，出发旅行。旅行的主线通常是挑战八座道馆，集齐徽章，再去挑战四天王与地区冠军——这是联盟定下的官方路径，也是大多数训练家的目标。\n\n' +
        '宝可梦的强弱靠等级、属性与配合。属性之间有相克，这是每个人都从小学的东西。等级高的一方天然占优，但属性、招式与判断能翻盘，所以道馆战从来不是谁级高谁赢。\n\n' +
        '绝大多数宝可梦对人类没有恶意。野生的会躲避、会试探、也会因为被打扰而反击。传说中有些存在着远超常理的力量，见过的人说法不一。\n\n' +
        '这个世界仍有许多未知的奥秘 —— 它们不在任何一本书里，只能自己去看。'
    }
  ];

  /* ============================================================
     三、取与切换
     ============================================================ */

  var 当前 = 'pokemon';

  function 取(id) {
    var k = 文(id);
    for (var i = 0; i < 模式们.length; i++) if (模式们[i].id === k) return 模式们[i];
    return null;
  }

  /* 2026-11-01：删魔法 / 通用后**不能再按下标兜底** ——
     `模式们[2]` 会变成 undefined，`当前模式()` 返回 undefined，
     所有调它的地方（战斗模组页 / 词条产出）全炸。按 id 取，取不到才退第一条。 */
  function 当前模式() { return 取(当前) || 取('pokemon') || 模式们[0] }

  function 选(id) {
    var m = 取(id);
    if (!m) return { 成了: false, 话: '没有这个模式：' + 文(id) };
    当前 = m.id;
    return {
      成了: true, 模式: m,
      话: '已切到「' + m.名 + '」：世界观 / 战斗模型 / 界面三样一起换',
      要做的: [
        '战斗规则换成 ' + m.规则包,
        m.id === 'pokemon' ? '世界观词条换成「概念·宝可梦世界」' : '世界观词条换成「世界观·' + m.名 + '」',
        '属性表换成 ' + m.属性.length + ' 个（' + m.属性.slice(0, 4).join('/') + (m.属性.length > 4 ? '…' : '') + '）',
        '状态栏主题 ' + m.状态栏主题
      ]
    };
  }

  function 全部() { return 模式们.map(function (m) { return { id: m.id, 名: m.名, 一句: m.一句, 图标: m.图标, 主色: m.主色 } }) }

  /* ============================================================
     四、渲染：大卡片式下拉（不用原生 select）
     ============================================================ */

  var 样式 = [
    '.ms-bar{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;margin:0 0 10px;position:relative;z-index:40}',
    '.ms-trigger{display:flex;align-items:center;gap:12px;width:100%;padding:10px 14px;border-radius:12px;',
    'border:2px solid #ffffff22;cursor:pointer;color:#fff;text-align:left;',
    'box-shadow:0 4px 16px #0003,inset 0 1px 0 #ffffff24;transition:transform .12s,box-shadow .2s;',
    'background-size:200% 200%}',
    '.ms-trigger:hover{transform:translateY(-1px);box-shadow:0 6px 22px #0005,inset 0 1px 0 #ffffff30}',
    '.ms-trigger:active{transform:translateY(0)}',
    '.ms-ico{font-size:1.6rem;line-height:1;filter:drop-shadow(0 1px 2px #0006);width:34px;text-align:center}',
    '.ms-main{flex:1;min-width:0}',
    '.ms-name{font-size:1.05rem;font-weight:700;letter-spacing:.5px;display:flex;align-items:center;gap:8px}',
    '.ms-name small{font-weight:400;font-size:.72rem;opacity:.75;letter-spacing:0;border:1px solid #ffffff44;',
    'border-radius:6px;padding:1px 6px}',
    '.ms-sub{font-size:.78rem;opacity:.82;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ms-caret{font-size:.85rem;opacity:.9;transition:transform .22s}',
    '.ms-bar.open .ms-caret{transform:rotate(180deg)}',
    '.ms-panel{position:absolute;left:0;right:0;top:calc(100% + 8px);background:#1A202C;border:1px solid #ffffff1f;',
    'border-radius:14px;padding:8px;box-shadow:0 18px 48px #000a;display:none;max-height:72vh;overflow:auto}',
    '.ms-bar.open .ms-panel{display:block}',
    '.ms-opt{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:10px;cursor:pointer;',
    'border:2px solid transparent;color:#E2E8F0;transition:background .15s,border-color .15s;position:relative}',
    '.ms-opt:hover{background:#ffffff12}',
    '.ms-opt.on{background:#ffffff18;border-color:#ffffff40}',
    '.ms-opt .ms-ico{font-size:1.5rem}',
    '.ms-opt-main{flex:1;min-width:0}',
    '.ms-opt-name{font-weight:700;font-size:.95rem;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.ms-opt-sub{font-size:.76rem;opacity:.7;margin-top:3px}',
    '.ms-tags{display:flex;gap:5px;flex-wrap:wrap;margin-top:5px}',
    '.ms-tag{font-size:.68rem;padding:1px 7px;border-radius:20px;background:#ffffff16;border:1px solid #ffffff20;opacity:.9}',
    '.ms-check{color:#68D391;font-weight:700;font-size:1rem}',
    '.ms-hint{font-size:.72rem;opacity:.55;padding:6px 12px 2px;line-height:1.5}',
    '.ms-empty{padding:14px;font-size:.85rem;opacity:.6}',
    /* ---- 平铺（嵌在别页里用）--------------------------------------
       为什么要有这一套：下拉面板是 `position:absolute` 的浮层，
       而战斗模组页的每个段落 `.bp-sec` 都写了 `overflow:hidden` ——
       浮层一进去就被裁掉，只能看见第一张半卡；点一下又整块收回，
       看着像「整个折叠了」。平铺不浮，全部摊开，谁都不裁谁。 */
    '.ms-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;margin:0 0 10px}',
    '.ms-card{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;cursor:pointer;',
    'text-align:left;border:2px solid #ffffff26;color:#fff;background-size:200% 200%;min-height:62px;width:100%;',
    'box-shadow:0 3px 12px #0002,inset 0 1px 0 #ffffff24;transition:transform .12s,box-shadow .2s,border-color .2s}',
    '.ms-card:hover{transform:translateY(-1px);box-shadow:0 6px 20px #0004,inset 0 1px 0 #ffffff30}',
    '.ms-card.on{border-color:#ffffffe0;box-shadow:0 0 0 3px #ffffff2e,0 6px 20px #0004}',
    '.ms-card-main{flex:1;min-width:0}',
    '.ms-card-name{font-weight:700;font-size:.92rem;display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
    '.ms-card-unit{font-weight:400;font-size:.66rem;opacity:.82;border:1px solid #ffffff59;border-radius:5px;padding:0 5px}',
    '.ms-card-say{font-size:.72rem;opacity:.86;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ms-card-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}',
    '.ms-card-tags .ms-tag{font-size:.62rem;padding:0 6px}'
  ].join('');

  function 触发条(m) {
    return '<button type="button" class="ms-trigger" style="background:' + m.渐变 + '"' +
      ' onclick="var b=this.closest(\'.ms-bar\');b.classList.toggle(\'open\')">' +
      '<span class="ms-ico">' + m.图标 + '</span>' +
      '<span class="ms-main"><span class="ms-name">' + m.名 + '<small>' + m.单位 + ' · 顶 ' + m.顶 + '</small></span>' +
      '<span class="ms-sub">' + m.一句 + '</span></span>' +
      '<span class="ms-caret">▼</span></button>';
  }

  function 选项条(m, 选中) {
    return '<div class="ms-opt' + (选中 ? ' on' : '') + '" data-mode="' + m.id + '"' +
      ' onclick="var b=this.closest(\'.ms-bar\');b.querySelectorAll(\'.ms-opt\').forEach(function(x){x.classList.remove(\'on\')});' +
      'this.classList.add(\'on\');b.querySelector(\'.ms-trigger\').style.background=this.getAttribute(\'data-bg\');' +
      'b.querySelector(\'.ms-ico\').textContent=this.getAttribute(\'data-ico\');' +
      'b.querySelector(\'.ms-name\').childNodes[0].nodeValue=this.getAttribute(\'data-name\');' +
      'b.querySelector(\'.ms-name small\').textContent=this.getAttribute(\'data-unit\');' +
      'b.querySelector(\'.ms-sub\').textContent=this.getAttribute(\'data-say\');' +
      'b.classList.remove(\'open\');' +
      'if(window.模式选择&&window.模式选择.选)window.模式选择.选(this.getAttribute(\'data-mode\'))"' +
      ' data-bg="' + m.渐变 + '" data-ico="' + m.图标 + '" data-name="' + m.名 + '"' +
      ' data-unit="' + m.单位 + ' · 顶 ' + m.顶 + '" data-say="' + m.一句 + '">' +
      '<span class="ms-ico" style="color:' + m.辅色 + '">' + m.图标 + '</span>' +
      '<span class="ms-opt-main"><span class="ms-opt-name">' + m.名 +
      (选中 ? '<span class="ms-check">✓</span>' : '') + '</span>' +
      '<span class="ms-opt-sub">' + m.一句 + '</span>' +
      '<span class="ms-tags">' + m.标签.map(function (t) { return '<span class="ms-tag">' + t + '</span>' }).join('') + '</span>' +
      '</span></div>';
  }

  /** 平铺卡：不浮、不裁，全部摊开（嵌在战斗模组页里用这个） */
  function 平铺卡(m, 选中) {
    /* **平铺卡不再用深色渐变当底**（2026-10-24 用户：「战斗模组的 ui 也要改一下」）：
       白/暖主题下那四块深绿深紫特别突兀。现在把识别色挪到**顶带**（--msc），
       卡片本体走主题变量 —— 色还在，但跟着主题走。 */
    var 色 = (String(m.渐变 || '').match(/#[0-9a-fA-F]{3,8}/) || [''])[0];
    return '<button type="button" class="ms-card' + (选中 ? ' on' : '') + '" data-mode="' + m.id + '"' +
      ' style="--msc:' + 色 + '" title="' + m.名 + ' · ' + m.一句 + '">' +
      '<span class="ms-ico">' + m.图标 + '</span>' +
      '<span class="ms-card-main">' +
      '<span class="ms-card-name">' + m.名 +
      '<span class="ms-card-unit">' + m.单位 + ' · 顶 ' + m.顶 + '</span>' +
      (选中 ? '<span class="ms-check">✓</span>' : '') + '</span>' +
      '<span class="ms-card-say">' + m.一句 + '</span>' +
      '<span class="ms-card-tags">' + m.标签.map(function (t) { return '<span class="ms-tag">' + t + '</span>' }).join('') + '</span>' +
      '</span></button>';
  }

  /**
   * 原生下拉框。固定值来自模式目录，由宿主页统一处理 change 与保存。
   * 未登记值显示待选择状态，不悄悄显示另一种玩法。
   */
  function 渲染(id, 选项) {
    var 选Id = 文(id) || 当前;
    var m = 取(选Id);
    function 转义(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    }
    return '<label class="bp-row">玩法 <select class="bp-select" data-bp-gameplay="1">' +
      (m ? '' : '<option value="" selected disabled>请选择玩法</option>') +
      模式们.map(function (x) {
        return '<option value="' + 转义(x.id) + '"' + (m && x.id === m.id ? ' selected' : '') + '>' + 转义(x.名) + '</option>';
      }).join('') + '</select></label>' +
      '<p class="bp-hint">' + (m ? 转义(m.一句) : '当前配置不在内置玩法中，请核对规则包。') + '</p>';
  }

  /* ============================================================
     五、词条产出
     ============================================================ */

  /** 世界观词条（进设定库用）。`concept/rule` + 常驻 */
  function 世界观词条(id) {
    var m = 取(id) || 当前模式();
    if (m.id === 'pokemon') {
      var C = 根.设定库概念;
      if (!C || typeof C.条目们 !== 'function') throw new Error('缺少设定库概念：不能生成宝可梦世界观');
      var 世界 = C.条目们().filter(function(x){return x.标题 === '概念·宝可梦世界' && x.flags.indexOf('always') >= 0;});
      if (世界.length !== 1) throw new Error('宝可梦世界观真源不唯一');
      return Object.assign({}, 世界[0], { flags: 世界[0].flags.slice(), 内容: Object.assign({}, 世界[0].内容), 别名: (世界[0].别名 || []).slice(), 字数: 字(世界[0].正文) });
    }
    var 正文 = '【' + m.名 + ' · 世界观】\n\n' + m.世界观 +
      '\n\n—— 以上是世界的底色。具体的事件、人物与地点，看设定库里对应的词条。';
    return {
      标题: '世界观·' + m.名,
      正文: 正文,
      板: 'concept', 子: 'rule',
      flags: ['always', 'public'],
      内容: { mode: 'plain_text', role: 'standard' },
      别名: [m.名, m.名 + '世界观', '这个世界'].concat(m.属性.slice(0, 3)),
      字数: 字(正文),
      hint: '常驻。作者可以改，改完记得跑 `模式选择.校验世界观()`。'
    };
  }

  /** 规则词条（告诉 AI 这一套怎么算，**只给结论不给公式**） */
  function 规则词条(id) {
    var m = 取(id) || 当前模式();
    if (m.id === 'pokemon') {
      var P = 根.战斗进卡;
      if (!P || typeof P.宝可梦叙事协议 !== 'function') throw new Error('缺少宝可梦叙事协议：不能生成运行格式');
      var 正文 = P.宝可梦叙事协议('一般');
      // 单条接口只预览运行格式；完整进卡仍由计划附带两条按需阶段格式。
      return { 标题: '战斗规则·宝可梦运行格式', 正文: 正文, 板: 'concept', 子: 'rule', flags: ['always', 'public'], 内容: { mode: 'plain_text', role: 'standard' }, 别名: [], 字数: 字(正文), hint: '运行格式预览；完整卡须由战斗计划附带开战与行动格式。' };
    }
    var 段 = [];
    段.push('【' + m.名 + ' · 战斗规则】');
    段.push('');
    段.push('成长：' + m.单位 + '，最高 ' + m.顶 + '。一场同级战斗约 ' + m.每场回合 + ' 回合。');
    /* **不给算式，只给结论。**
       写成「攻 × 系数 − 防御 × 0.5」的话，AI 会拿它去估一个数字写进正文 ——
       而那个数一定和程序算的对不上（AI 不知道装备加成、克制倍率、状态修正）。
       所以这里只说「按什么结算」，数字一律交给程序。 */
    段.push('伤害：' + (m.引擎.伤害公式 === 'gen5'
      ? '按等级、威力、攻防、本系与属性克制结算'
      : (m.引擎.伤害公式 === '简化-乘法'
        ? '按攻击与元素抗性结算（抗性相乘，最高减伤九成）'
        : '按攻击与防御结算')) + '，具体数值由程序执行。');
    段.push('先手：' + (m.引擎.先手 === '境界' ? '先比境界，同境再比敏捷'
      : (m.引擎.先手 === '速度' ? '比速度' : '看规则')) + '。');
    段.push('属性：' + m.属性.join('、') + '。');
    段.push('');
    段.push('**数值全部由程序算，你只写正文**。不要自己报伤害、血量、经验。');
    return {
      标题: '战斗规则·' + m.名,
      正文: 段.join('\n'),
      板: 'concept', 子: 'rule',
      flags: ['ondemand', 'public'],
      内容: { mode: 'plain_text', role: 'standard' },
      别名: ['战斗规则', m.名 + '规则', '怎么打'],
      字数: 字(段.join('\n')),
      hint: '按需查询。开打前 AI 会读它。'
    };
  }


  /* ============================================================
     六、跨模式兼容检查
     ------------------------------------------------------------
     用户的要求：「战斗用的词条、变量、ejs、正则，要和（除了其他战斗模式外）
     其他的地方兼容，比如普通卡模式或 galgame 模式。」

     三条判据，都是「会不会打架」：
       ① 板子（board/sub）必须是通用卡也认的那几个 —— 否则设定库页看不见
       ② 变量必须有前缀 —— `战斗_` / `经验_` / `神兽_`，不然和 galgame 的好感度撞
       ③ 正则必须只匹配自己的标签 —— 两个正则匹配同一段，后跑的那个永远不生效
     ============================================================ */

  /** 通用卡与 galgame 都认的板子（多一个都会让词条在设定库页「消失」） */
  var 合法板子 = ['concept/rule', 'concept/code', 'concept/power', 'concept/world',
    'entity/person_main', 'entity/person_minor', 'entity/item'];

  /* 「羁绊_」是 2026-10-21 加的：它**必须**和「好感度_」分开 ——
     人和人是好感，人和宝可梦是羁绊。共用一个前缀的话，
     玩家跟 NPC 刷好感会顺手把宝可梦练成神。 */
  var 变量前缀 = ['战斗_', '经验_', '神兽_', '战绩_', '羁绊_', '亲密_', '好感_'];

  function 兼容检查(产物, 选项) {
    var o = 选项 || {}, 出 = [];
    var 词条们 = (产物 && 产物.词条) || [];
    var 变量们 = (产物 && 产物.变量) || [];
    var 正则们 = (产物 && 产物.正则) || [];

    /* ① 板子 */
    词条们.forEach(function (e) {
      var 键 = 文(e.板) + '/' + 文(e.子);
      if (合法板子.indexOf(键) < 0) {
        出.push({
          级别: '红', 码: '板子通用卡不认',
          话: '「' + 文(e.标题) + '」放在 ' + 键 + ' —— 设定库页不会显示它，AI 也检索不到',
          修: '改成 ' + 合法板子.slice(0, 3).join(' / ') + ' 之一'
        });
      }
      if (!文(e.标题)) 出.push({ 级别: '红', 码: '词条没标题', 话: '有一条词条没有标题，导入后会变成「未命名」' });
    });

    /* 标题不能重（同标题会互相覆盖） */
    var 见标 = {};
    词条们.forEach(function (e) {
      var t = 文(e.标题);
      if (!t) return;
      if (见标[t]) 出.push({ 级别: '红', 码: '标题重复', 话: '「' + t + '」出现了两次 —— 后一条会覆盖前一条' });
      见标[t] = 1;
    });

    /* ② 变量前缀 */
    变量们.forEach(function (v) {
      var n = 文(v.名);
      if (!n) { 出.push({ 级别: '红', 码: '变量没名', 话: JSON.stringify(v).slice(0, 60) }); return }
      var 有 = 变量前缀.some(function (p) { return n.indexOf(p) === 0 });
      if (!有) {
        出.push({
          级别: '红', 码: '变量没前缀',
          话: '「' + n + '」不在 ' + 变量前缀.join(' / ') + ' 里 —— 普通卡或 galgame 用同名变量会互相覆盖',
          修: '加前缀，比如 战斗_' + n
        });
      }
      if (v.类型 === 'number' && typeof v.初值 !== 'number') {
        出.push({ 级别: '黄', 码: 'number 初值不是数字', 话: n + ' 的初值是 ' + JSON.stringify(v.初值) + ' —— 首轮比较会出错' });
      }
    });

    /* ③ 正则只匹配自己的标签 */
    正则们.forEach(function (r, i) {
      var f = 文(r.find);
      if (!f) { 出.push({ 级别: '红', 码: '正则空', 话: '第 ' + (i + 1) + ' 条没有 find' }); return }
      /* 过宽的写法：只有 . 或 .* ，会吃掉整段正文 */
      if (/^\.\*$/.test(f) || f === '/.*/g' || f === '/[\s\S]*/g') {
        出.push({ 级别: '红', 码: '正则太宽', 话: '第 ' + (i + 1) + ' 条「' + 文(r.名) + '」会匹配整段正文 —— 玩家会看到正文消失' });
      }
      /* 必须有自己的锚点标签 */
      if (f.indexOf('_始') < 0 && f.indexOf('_末') < 0) {
        出.push({ 级别: '黄', 码: '正则缺锚点', 话: '第 ' + (i + 1) + ' 条「' + 文(r.名) + '」没有 _始/_末 锚点 —— 容易和其他模式的正则撞' });
      }
    });

    /* ④ 模式之间不许混用（用户定过：三要素不同不能混） */
    /* 只看「同时启用了几个」，不看有没有传 模式 —— 传 模式 是本函数不关心的东西，
       拿它当前置条件会让这条检查永远静默跳过（踩过：第一次写就是这样）。 */
    if (o.同时启用 && o.同时启用.length > 1) {
      出.push({
        级别: '红', 码: '同时开了多个战斗模式',
        话: '同时启用 ' + o.同时启用.join(' / ') + ' —— 伤害公式与数值量纲不同，一场战斗只能用一个包',
        修: '只留一个；想换世界观就整个切过去'
      });
    }

    return 出;
  }

  /* ============================================================
     七、校验
     ============================================================ */

  function 校验世界观(正文, 选项) {
    var o = 选项 || {};
    var s = 文(正文), 出 = [], n = 字(s);
    var 低 = 数(o.最少, 世界观规范.最少), 高 = 数(o.最多, 世界观规范.最多);
    var 硬 = 数(o.硬上限, 世界观规范.硬上限);

    if (!n) return [{ 级别: '黄', 码: '世界观是空的', 话: '这张卡没有世界观 —— AI 只能靠玩家的话推', 修: '选一个模式自动带出，或自己写四段' }];
    if (n < 低) 出.push({ 级别: '黄', 码: '太短', 话: '只有 ' + n + ' 字（建议 ≥' + 低 + '）—— AI 可能抓不到世界的底色', 修: '补一句「普通人怎么生活」' });
    if (n > 硬) 出.push({ 级别: '红', 码: '太长', 话: n + ' 字，超过硬上限 ' + 硬 + ' —— 常驻词条是每轮都要付的 token', 修: '删到 ' + 高 + ' 字以内' });
    else if (n > 高) 出.push({ 级别: '黄', 码: '偏长', 话: n + ' 字（建议 ≤' + 高 + '）', 修: '砍掉举例，留骨架' });

    (世界观规范.禁止).forEach(function (w) {
      if (s.indexOf(w) >= 0) {
        出.push({
          级别: '黄', 码: '写死了秘密', 话: '出现了「' + w + '」—— 世界观里写死设定，作者以后想改就被卡住了',
          修: '删掉，留一句「这些说法都没被证实」'
        });
      }
    });
    if (s.indexOf('未知') < 0 && s.indexOf('说不清') < 0 && s.indexOf('没有定论') < 0 && s.indexOf('没有答案') < 0) {
      出.push({ 级别: '蓝', 码: '没有留白', 话: '整篇都写实了 —— 建议留一句「还有很多说不清的」', 修: '加在最后一段' });
    }
    return 出;
  }

  function 校验() {
    var 出 = [], 见 = {};
    模式们.forEach(function (m) {
      if (见[m.id]) 出.push({ 级别: '红', 码: 'id 重了', 话: m.id });
      见[m.id] = 1;
      if (!文(m.名) || !文(m.一句)) 出.push({ 级别: '红', 码: '缺字段', 话: m.id + ' 缺名字或一句话' });
      if (!/^#[0-9A-Fa-f]{6}$/.test(m.主色)) 出.push({ 级别: '红', 码: '主色不合法', 话: m.id + '：' + m.主色 });
      if (!m.属性.length) 出.push({ 级别: '红', 码: '没属性', 话: m.id });
      /* 2026-11-01：通用模式已删，这条豁免跟着没了 ——
         现在**每一个**模式都必须过世界观校验（留白 / 字数 / 禁写秘密）。 */
      校验世界观(m.世界观).forEach(function (q) {
        if (q.级别 === '红' || q.级别 === '黄') 出.push({ 级别: q.级别, 码: m.id + '·' + q.码, 话: m.名 + '：' + q.话 });
      });
    });
    return 出;
  }

  var API = {
    模式们: 模式们, 全部: 全部, 取: 取, 当前: 当前模式, 选: 选,
    渲染: 渲染, 样式: 样式,
    世界观词条: 世界观词条, 规则词条: 规则词条, 世界观规范: 世界观规范,
    校验: 校验, 校验世界观: 校验世界观, 兼容检查: 兼容检查, 合法板子: 合法板子, 变量前缀: 变量前缀
  };
  if (根) 根.模式选择 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
