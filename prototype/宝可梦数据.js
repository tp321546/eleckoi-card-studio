/* ============================================================
   宝可梦数据.js · 前端数据的唯一入口
   ------------------------------------------------------------
   数据在 `data/pk-*.js`（生成物，源头是 data/pokemon/battle-pack.json）。
   这里只做三件事：
     ① **查**：名字 / 原名 / id 三种写法都能查到同一条
     ② **自检**：条数对不对、id 有没有重、必备字段缺不缺
     ③ **给 AI 的那一小撮**：种类 + 技能名，**不带任何数值**

   为什么不把数据直接写在这份文件里：
     1.69MB 的 JSON 塞进一个文件，作者想改「十万伏特威力 90→95」得滚十分钟。
     拆成 pk-招式.js 之后，那一行就在那儿。

   为什么查询要建索引而不每次 find：
     图鉴 1518 条、招式 954 条。一次战斗里查几十次，
     每次 find 是 1500×50 = 7.5 万次比较 —— 玩家的手机不该为这个发热。
     建索引是一次性的，之后是哈希查表。
   ============================================================ */
(function () {
  if (typeof window === 'undefined') window = globalThis;
  var 根 = window;
  var D = 根.宝可梦数据 || {};
  根.宝可梦数据 = D;

  /* ---------------- 工具 ---------------- */

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }

  /**
   * 名字归一：**查表用，显示不用**。
   * 归一掉的东西：首尾空格、全角空格、大小写（英文）、连字符与下划线。
   * 为什么不归一中文字符：`急冻鸟` 和 `急冻鳥` 是两条不同的数据，
   * 归一它们会让「繁体补丁」和「官方数据」悄悄串味。
   */
  function 归一(x) {
    return 文(x).replace(/[\s\u3000]+/g, '').replace(/[-_]/g, '').toLowerCase();
  }

  /* ---------------- 索引（惰性） ---------------- */

  var 索引表 = {};   /* 类名 → { 归一名 → 条目 } */

  var 类 = {
    图鉴: '图鉴', 招式: '招式', 特性: '特性', 道具: '道具', 状态: '状态'
  };

  function 建索引(类名) {
    if (索引表[类名]) return 索引表[类名];
    var 列 = D[类名];
    if (!是数组(列)) 列 = [];
    var m = Object.create(null);
    列.forEach(function (x) {
      if (!x) return;
      /* 三种键都指向同一条：中文名优先（玩家和作者都用中文），原名与 id 兜底。
         **同名不覆盖**：先到先得。官方数据里确实有同名形态（`Mewtwo-Mega-X`），
         它们的「名」字段不同，不会撞；真撞了说明数据有问题，由 校验() 报出来。 */
      [x.名, x.原名, x.id].forEach(function (k) {
        var n = 归一(k);
        if (n && !m[n]) m[n] = x;
      });
    });
    索引表[类名] = m;
    return m;
  }

  /** 查一条。找不到返回 null，**不抛错**（AI 与玩家都会写错名字）。 */
  function 条目(类名, 名) {
    if (!名) return null;
    var m = 建索引(类名);
    return m[归一(名)] || null;
  }

  function 招式(名) { return 条目('招式', 名) }
  /**
   * 编号 = 图鉴数组里的位次（1 起）。
   *
   * **为什么用位次而不是全国图鉴号**：包里没有全国编号字段（只有 `id` 和名字）。
   * 位次是唯一能自洽的编号：`%%敌 号=025%%` 里的 025 就是第 25 只。
   *
   * ⚠ 代价：**数据重排会改编号**。所以 `_devcheck/数据清单.mjs` 里有一条「编号指纹」，
   * 重排之后指纹会变、门禁会红 —— 那时候要么把数据顺序改回去，要么让作者重新对号。
   */
  function 按号(n) {
    var i = Math.round(Number(n));
    if (!isFinite(i) || i < 1) return null;
    var 列 = D.图鉴 || [];
    return 列[i - 1] || null;
  }

  /** 这只的编号（1 起）；查不到返回 0 */
  function 编号(x) {
    var 列 = D.图鉴 || [];
    if (!x) return 0;
    for (var i = 0; i < 列.length; i++) { if (列[i] === x) return i + 1 }
    return 0;
  }

  /**
   * **区域形态**（2026-11-02）：`阿罗拉九尾` / `伽勒尔喵喵` / `洗翠风速狗`。
   *
   * 为什么需要这一层：地区形态在图鉴里是**独立条目**，靠 `原名` 后缀分
   * （`Ninetales-Alola`），但 `名` 字段和普通形态**一模一样**（都叫「九尾」）。
   * 所以按中文名查「阿罗拉九尾」永远查不到，而查「九尾」会拿到**普通形态**。
   *
   * 后者比查不到更坏：AI 写「阿罗拉九尾」，程序给一只**火系九尾**——
   * 属性、克制、招池全错，而且一句错都不报。玩家只会觉得「这游戏打起来怪怪的」。
   *
   * 口径（三条，别改）：
   *   ① **只认这几个前缀**（不要「任意中文词开头就剥」，那会误伤正常名字）
   *   ② **只在原查失败时才走**（`图鉴()` 里先调 `条目`，这里只做兜底）
   *   ③ **找不到就返回 null**，不猜「最像的那条」——猜错比查不到更坏
   */
  var 区域前缀 = [['阿罗拉', 'Alola'], ['伽勒尔', 'Galar'], ['洗翠', 'Hisui']];
  function 区域形态(s) {
    var 名 = 文(s);
    if (!名) return null;
    for (var i = 0; i < 区域前缀.length; i++) {
      var 中 = 区域前缀[i][0], 英 = 区域前缀[i][1];
      if (名.indexOf(中) !== 0) continue;
      var 基名 = 名.slice(中.length).trim();
      if (!基名) return null;
      /* 基名本身要查得到，否则拿不到它的英文原名，也就没法拼后缀 */
      var 基 = 条目('图鉴', 基名);
      if (!基 || !文(基.原名)) return null;
      var 要 = 文(基.原名) + '-';
      var 列 = D.图鉴;
      if (!是数组(列)) return null;
      var 英小 = ('-' + 英).toLowerCase();
      for (var j = 0; j < 列.length; j++) {
        var x = 列[j];
        if (!x || !文(x.原名)) continue;
        var 原 = 文(x.原名);
        /* 前缀匹配用「基名原名 + '-'」——`Ninetales-Alola` / `Ninetales-Alola-Something`
           都认；**不要写死 `=== 基名 + '-Alola'`**，三段式的会漏。 */
        if (原.indexOf(要) !== 0) continue;
        if (原.toLowerCase().indexOf(英小) < 0) continue;
        return x;
      }
      return null;
    }
    return null;
  }

  /**
   * 查图鉴。**纯数字按编号查**，其余按 中文名 / 英文原名 / id 查。
   *
   * 为什么要把数字单独接出来：AI 被教了「报编号」，它就会写 `号=025`。
   * 不认数字的话，每一次敌方登场都会走到「查不到 → 只会平A」，
   * 而**不报错** —— 玩家只会觉得「怎么对方的怪从来不放招」。
   */
  function 图鉴(名) {
    var s = 文(名);
    if (/^\d+$/.test(s)) {
      var 中 = 按号(s);
      if (中) return 中;
    }
    /* **先按原来的三把键查**，查不到才试区域形态（见 `区域形态` 那段注释）。
       顺序不能反：正常名字本来就能查到，先走归一会多一次查找；
       而且归一逻辑万一有 bug，会把本来对的也弄坏。 */
    return 条目('图鉴', 名) || 区域形态(s);
  }
  function 特性(名) { return 条目('特性', 名) }
  /** 官方物品与额外馈赠共享查询；不改写官方数组及统计。 */
  function 物品表() {
    var 列 = 是数组(D.道具) ? D.道具.slice() : [];
    ((D.馈赠 || {}).神兽 || []).forEach(function(g) { 列 = 列.concat(g.普通 || [], g.高级 || []) });
    return 列;
  }
  function 物品键(值) {
    if (值 && typeof 值 === 'object') 值 = Object.prototype.hasOwnProperty.call(值,'id') ? 值.id : Object.prototype.hasOwnProperty.call(值,'原名') ? 值.原名 : Object.prototype.hasOwnProperty.call(值,'名') ? 值.名 : '';
    if (typeof 值 !== 'string' || ['__proto__','prototype','constructor'].indexOf(值.trim()) >= 0) return '';
    return 值.trim();
  }
  var 背包补充表 = [
    { id: 'it_potion', 名: '伤药', 原名: 'Potion', 分类: ['isMedicine'], 非战斗可用: true, 描述: '恢复伙伴 20 点体力。' },
    { id: 'it_superpotion', 名: '好伤药', 原名: 'Super Potion', 分类: ['isMedicine'], 非战斗可用: true, 描述: '恢复伙伴 60 点体力。' },
    { id: 'it_hyperpotion', 名: '厉害伤药', 原名: 'Hyper Potion', 分类: ['isMedicine'], 非战斗可用: true, 描述: '恢复伙伴 120 点体力。' },
    { id: 'it_maxpotion', 名: '全满药', 原名: 'Max Potion', 分类: ['isMedicine'], 非战斗可用: true, 描述: '将伙伴体力完全恢复。' },
    { id: 'it_fullrestore', 名: '全复药', 原名: 'Full Restore', 分类: ['isMedicine'], 非战斗可用: true, 描述: '完全恢复伙伴体力并治愈所有异常状态。' },
    { id: 'it_revive', 名: '活力碎片', 原名: 'Revive', 分类: ['isMedicine'], 非战斗可用: true, 描述: '让昏厥的伙伴醒来并恢复一半体力。' },
    { id: 'it_maxrevive', 名: '活力块', 原名: 'Max Revive', 分类: ['isMedicine'], 非战斗可用: true, 描述: '让昏厥的伙伴醒来并恢复全部体力。' },
    { id: 'it_fullheal', 名: '万灵药', 原名: 'Full Heal', 分类: ['isMedicine'], 非战斗可用: true, 描述: '治愈伙伴身上的所有异常状态。' },
    { id: 'it_antidote', 名: '解毒药', 原名: 'Antidote', 分类: ['isMedicine'], 非战斗可用: true, 描述: '治愈中毒与剧毒状态。' },
    { id: 'it_paralyzeheal', 名: '解麻药', 原名: 'Paralyze Heal', 分类: ['isMedicine'], 非战斗可用: true, 描述: '治愈麻痹状态。' },
    { id: 'it_burnheal', 名: '灼伤药', 原名: 'Burn Heal', 分类: ['isMedicine'], 非战斗可用: true, 描述: '治愈灼伤状态。' },
    { id: 'it_iceheal', 名: '解冻药', 原名: 'Ice Heal', 分类: ['isMedicine'], 非战斗可用: true, 描述: '治愈冰冻状态。' },
    { id: 'it_awakening', 名: '清醒药', 原名: 'Awakening', 分类: ['isMedicine'], 非战斗可用: true, 描述: '唤醒睡眠状态。' },
    { id: 'it_rarecandy', 名: '神奇糖果', 原名: 'Rare Candy', 分类: ['isCandy'], 非战斗可用: true, 描述: '蕴含满满能量的糖果，让伙伴等级直接提升 1 级。' },
    { id: 'it_expcandys', 名: '经验糖果S', 原名: 'Exp. Candy S', 分类: ['isCandy'], 非战斗可用: true, 描述: '给予伙伴 800 点成长经验。' },
    { id: 'it_expcandym', 名: '经验糖果M', 原名: 'Exp. Candy M', 分类: ['isCandy'], 非战斗可用: true, 描述: '给予伙伴 3000 点成长经验。' },
    { id: 'it_expcandyl', 名: '经验糖果L', 原名: 'Exp. Candy L', 分类: ['isCandy'], 非战斗可用: true, 描述: '给予伙伴 10000 点成长经验。' },
    { id: 'it_expcandyxl', 名: '经验糖果XL', 原名: 'Exp. Candy XL', 分类: ['isCandy'], 非战斗可用: true, 描述: '给予伙伴 30000 点成长经验。' },
    { id: 'it_linkingcord', 名: '联系绳', 原名: 'Linking Cord', 分类: ['isEvoItem'], 非战斗可用: true, 描述: '传递奇妙羁绊能量的绳结，可触发通信进化宝可梦完成进化。' },
    { id: 'it_abilitycapsule', 名: '特性胶囊', 原名: 'Ability Capsule', 分类: ['isTraining'], 非战斗可用: true, 描述: '在拥有两种常规特性的伙伴之间切换特性。' },
    { id: 'it_abilitypatch', 名: '特性膏药', 原名: 'Ability Patch', 分类: ['isTraining'], 非战斗可用: true, 描述: '激发潜藏血脉，将伙伴特性切换为稀有隐藏特性。' },
    { id: 'it_adamantmint', 名: '固执薄荷', 原名: 'Adamant Mint', 分类: ['isMint'], 性格: '固执', 非战斗可用: true, 描述: '调整伙伴成长方向为「固执」（升攻击、降特攻）。' },
    { id: 'it_jollymint', 名: '爽朗薄荷', 原名: 'Jolly Mint', 分类: ['isMint'], 性格: '爽朗', 非战斗可用: true, 描述: '调整伙伴成长方向为「爽朗」（升速度、降特攻）。' },
    { id: 'it_modestmint', 名: '内敛薄荷', 原名: 'Modest Mint', 分类: ['isMint'], 性格: '内敛', 非战斗可用: true, 描述: '调整伙伴成长方向为「内敛」（升特攻、降攻击）。' },
    { id: 'it_timidmint', 名: '胆小薄荷', 原名: 'Timid Mint', 分类: ['isMint'], 性格: '胆小', 非战斗可用: true, 描述: '调整伙伴成长方向为「胆小」（升速度、降攻击）。' },
    { id: 'it_boldmint', 名: '大胆薄荷', 原名: 'Bold Mint', 分类: ['isMint'], 性格: '大胆', 非战斗可用: true, 描述: '调整伙伴成长方向为「大胆」（升防御、降攻击）。' },
    { id: 'it_impishmint', 名: '淘气薄荷', 原名: 'Impish Mint', 分类: ['isMint'], 性格: '淘气', 非战斗可用: true, 描述: '调整伙伴成长方向为「淘气」（升防御、降特攻）。' },
    { id: 'it_calmmint', 名: '温和薄荷', 原名: 'Calm Mint', 分类: ['isMint'], 性格: '温和', 非战斗可用: true, 描述: '调整伙伴成长方向为「温和」（升特防、降攻击）。' },
    { id: 'it_carefulmint', 名: '慎重薄荷', 原名: 'Careful Mint', 分类: ['isMint'], 性格: '慎重', 非战斗可用: true, 描述: '调整伙伴成长方向为「慎重」（升特防、降特攻）。' },
    { id: 'it_bravemint', 名: '勇敢薄荷', 原名: 'Brave Mint', 分类: ['isMint'], 性格: '勇敢', 非战斗可用: true, 描述: '调整伙伴成长方向为「勇敢」（升攻击、降速度）。' },
    { id: 'it_quietmint', 名: '冷静薄荷', 原名: 'Quiet Mint', 分类: ['isMint'], 性格: '冷静', 非战斗可用: true, 描述: '调整伙伴成长方向为「冷静」（升特攻、降速度）。' },
    { id: 'it_seriousmint', 名: '认真薄荷', 原名: 'Serious Mint', 分类: ['isMint'], 性格: '认真', 非战斗可用: true, 描述: '调整伙伴成长方向为「认真」（均衡无升降）。' }
  ];
  var 道具俗称别名表 = {
    '网纹球': '捕网球', '纪念精灵球': '纪念球',
    '剩饭': '吃剩的东西', '命玉': '生命宝珠', '气腰': '气势披带', '气势腰带': '气势披带',
    '凹凸头盔': '凸凸头盔', '头盔': '凸凸头盔', '黑淤泥': '黑色污泥', '辉石': '进化奇石',
    '弱策': '弱点保险', '剧毒珠': '剧毒宝珠', '火焰珠': '火焰宝珠',
    '速度围巾': '讲究围巾', '特攻眼镜': '讲究眼镜', '攻击头带': '讲究头带', '背心': '突击背心',
    '超级伤药': '好伤药', '高级伤药': '厉害伤药', '满血药': '全满药',
    '元气碎片': '活力碎片', '元气块': '活力块', '万能药': '万灵药',
    '奇异甜食': '神奇糖果', '稀有糖果': '神奇糖果', '联机绳': '联系绳',
    '银冠': '银色王冠', '金冠': '金色王冠'
  };
  function 道具(值) {
    var n = 物品键(值); if (!n) return null;
    if (Object.prototype.hasOwnProperty.call(道具俗称别名表, n)) n = 道具俗称别名表[n];
    if (!索引表.物品) {
      var m = Object.create(null);
      物品表().concat(背包补充表).forEach(function(x) { [x.id,x.名,x.原名].forEach(function(k) { var key=归一(物品键(k)); if(key && !m[key])m[key]=x; }) });
      索引表.物品 = m;
    }
    return 索引表.物品[归一(n)] || null;
  }
  function 状态(名) { return 条目('状态', 名) }

  /* ---------------- 学习表（谁能学什么） ---------------- */

  var 学缓存 = {};

  /**
   * 这一只能学哪些招。返回 `{ 招式中文名: 等级 }`：
   *   · 等级 > 0 → 升级到这个等级就会
   *   · 等级 = 0 → 机器 / 教学 / 遗传，**不看等级**
   *
   * 三种「没有」要分清楚，混成一个 `{}` 会让配招静默变瞎：
   *   · 返回 null       → 没这张表（数据没带 / 作者删了·自制包）→ 调用方退回门槛表
   *   · 返回 null       → 图鉴里没这只 → 同样是「查不到」
   *   · 返回 {}         → 有这只，但它的学习表是空的（理论上不该发生）
   */
  function 学招(图鉴名) {
    var L = D.学习;
    if (!L || !L.按物种) return null;
    var g = 图鉴(图鉴名);
    if (!g) return null;
    var 键 = 文(g.id).replace(/^pk_/, '') || 文(g.原名);
    if (学缓存[键]) return 学缓存[键];
    var 串 = L.按物种[键];
    if (串 == null) return null;
    var 出 = {}, 招表 = D.招式 || [];
    String(串).split(',').forEach(function (段) {
      var a = 段.split(':');
      var i = Math.round(Number(a[0]));
      var 级 = Math.round(Number(a[1]));
      var m = 招表[i];
      if (!m || !文(m.名)) return;
      出[文(m.名)] = isFinite(级) ? 级 : 0;
    });
    学缓存[键] = 出;
    return 出;
  }

  /** 这一只能不能学这一招：`null` = 不知道（没有学习表），布尔 = 明确的答案 */
  function 会(图鉴名, 招名) {
    var 表 = 学招(图鉴名);
    if (!表) return null;
    return Object.prototype.hasOwnProperty.call(表, 文(招名));
  }

  /** 显示名：中文缺失时退回原名 —— 界面上不能出现空白格 */
  function 显示名(x) {
    if (!x) return '';
    return 文(x.名) || 文(x.原名) || 文(x.id);
  }

  /* ---------------- 规则包 ---------------- */

  /** 组装成 `战斗规则包` 能直接吃的形状（大表也带上，方便一次交出去） */
  function 规则() {
    var r = D.规则 || {};
    var 包 = {};
    Object.keys(r).forEach(function (k) { 包[k] = r[k] });
    /* 两份大表从各自文件里取 —— 规则段里留的是空数组占位，
       目的是让「包」的形状稳定：读的人不必知道哪份表放在哪个文件。 */
    包.技能 = D.招式 || [];
    包.状态 = D.状态 || [];
    包.扩展 = 包.扩展 || {};
    包.扩展.图鉴 = D.图鉴 || [];
    包.扩展.特性 = D.特性 || [];
    包.扩展.道具 = D.道具 || [];
    return 包;
  }

  /* ---------------- 给 AI 的那一小撮 ---------------- */

  /**
   * 一只宝可梦「AI 该知道的」全部内容。
   *
   * **只有名字，没有数字**（用户 2026-10-20 定的）：
   *   种类、元素、特性名、招式名。
   * 伤害多少、血多少、经验多少，都由程序算 —— 写进上下文只会让 AI 复述数字，
   * 而复述出来的数字和程序算的永远对不上。
   *
   * **例外：特性带一句效果说明**（2026-10-21 加的）。
   * 这不是数字，是「这个词是什么意思」。以前只给英文名，AI 看到 `Rock Head`
   * 只能猜 —— 它猜「坚硬脑袋 = 头很硬」，于是写「你的头撞上去毫发无伤」，
   * 而实际规则是「反作用力招式不受伤」。道具/招式靠名字能猜，特性不能。
   * 带 `已算` 标记，是为了让 AI 知道**这一条不用它再算一遍**。
   */
  function 给AI的(图鉴名, 招式名们) {
    var g = 图鉴(图鉴名);
    var 出 = {
      种类: 显示名(g) || 文(图鉴名),
      元素: g ? [].concat(g.类型 || []).filter(Boolean) : [],
      特性: [], 招式: []
    };
    if (g && g.特性) {
      /* 特性槽顺序 = 官方 ①②③，**标号取的是槽位号不是序号**：
         只有「普 / 隐藏」两只槽的宝可梦，隐藏标 ③（不是 ②）。
         这和 `单位档案.特性槽` 必须一致 —— 不一致的话，作者填 `特性槽: 3`
         在对战注入里会显示成另一个标号，现场没人分得清谁对。 */
      var 标 = ['①', '②', '③', '④'];
      ['普', '普2', '隐藏', '特殊'].forEach(function (k, i) {
        if (!g.特性[k]) return;
        var 原 = 文(g.特性[k]);
        var 条 = 特性(原);
        /* 名字用**特性表里的中文名**，不是图鉴里存的英文原名。
           图鉴存的是 Showdown 的 `Blaze`，直接显示就是「特性 Blaze」——
           玩家在游戏里从来没见过这个词，AI 也会把它当成一个普通英文单词。 */
        var 名 = (条 && 条.名) ? 条.名 : 原;
        var 项 = { 名: 名, 标: 标[i] || '' };
        if (条 && 条.说明) 项.说明 = 条.说明;
        if (条 && 条.自动) 项.已算 = true;
        出.特性.push(项);
      });
    }
    (招式名们 || []).forEach(function (n) {
      var m = 招式(n);
      出.招式.push(m ? 显示名(m) : 文(n));
    });
    return 出;
  }

  /**
   * 一行文本：`喷火龙（火/飞行）｜特性 猛火（残血时火招 +50%，程序已算）｜招式 喷射火焰/空气斩`
   * 说明只截一小段 —— 注入是 token 预算的大头，一句话写到 30 字就够 AI 演了。
   */
  function 一行(图鉴名, 招式名们) {
    var a = 给AI的(图鉴名, 招式名们);
    var 段 = [a.种类];
    if (a.元素.length) 段[0] += '（' + a.元素.join('/') + '）';
    if (a.特性.length) {
      段.push('特性 ' + a.特性.map(function (t) {
        return t.名 + (t.说明 ? '（' + t.说明 + (t.已算 ? '，程序已算' : '') + '）' : '');
      }).join('、'));
    }
    if (a.招式.length) 段.push('招式 ' + a.招式.join('/'));
    return 段.join(' ｜ ');
  }

  /* ---------------- 神兽 / 馈赠（转发，不重复存名单） ---------------- */

  function 神兽(名) {
    var A = 根.神兽档案;
    return A && A.分类 ? A.分类(名) : null;
  }
  function 是神兽(名) {
    var A = 根.神兽档案;
    return !!(A && A.是传说 && A.是传说(名));
  }
  /**
   * 某只神兽的馈赠（普通 2 件 + 高级 2 件）。
   * 数据在 `data/神兽-馈赠.js`，源头是 `神兽馈赠.js` 的 批量()。
   * 找的是**传说**，不是幻兽 —— 幻兽走「永久全 buff」，没有馈赠。
   */
  function 查馈赠(神兽名) {
    var 包 = D.馈赠;
    if (!包 || !是数组(包.神兽)) return null;
    var n = 归一(神兽名);
    for (var i = 0; i < 包.神兽.length; i++) {
      var g = 包.神兽[i];
      if (归一(g.名) === n || 归一(g.原名) === n) return g;
    }
    return null;
  }
  function 神兽名们() {
    var A = 根.神兽档案;
    if (!A) return [];
    return (A.传说们 || []).map(function (x) { return x.名 });
  }

  /* ---------------- 统计与自检 ---------------- */

  function 统计() {
    var o = {};
    Object.keys(类).forEach(function (k) {
      var 列 = 是数组(D[k]) ? D[k] : [];
      o[k] = {
        条数: 列.length,
        中文缺失: 列.filter(function (x) { return x && x.中文缺失 }).length,
        id唯一: (function () {
          var 见 = {}, 重 = 0;
          列.forEach(function (x) {
            var id = x && x.id;
            if (!id) return;
            if (见[id]) 重++;
            见[id] = 1;
          });
          return 重 === 0;
        })()
      };
    });
    return o;
  }

  /**
   * 数据自检。**给制作器一键体检用**，也进 selftest。
   * 判定原则跟别处一致：数据缺了是红（会静默算错），数据不完美是黄（能跑）。
   */
  function 校验() {
    var 出 = [], s = 统计();

    Object.keys(类).forEach(function (k) {
      var 列 = D[k];
      if (!是数组(列) || !列.length) {
        出.push({ 级别: '红', 码: '数据没加载', 话: '「' + k + '」一条都没有 —— 多半是 data/pk-*.js 没引进来（或加载顺序错了）' });
        return;
      }
      if (!s[k].id唯一) {
        出.push({ 级别: '红', 码: 'id 重复', 话: '「' + k + '」里有重复 id —— 按 id 查会永远命中同一条' });
      }
      if (s[k].中文缺失 > 0) {
        出.push({
          级别: '黄', 码: '中文缺失',
          话: '「' + k + '」有 ' + s[k].中文缺失 + ' 条没有中文名（会显示英文原名）',
          修: '补 data/*.json 的 名 字段，或在界面上接受英文'
        });
      }
    });

    var 规 = D.规则;
    if (!规) {
      出.push({ 级别: '红', 码: '规则段缺失', 话: '没有规则段（pk-规则.js 没加载）—— 引擎参数全取默认值，玩家会觉得「跟设定不一样」' });
    } else {
      /* ⚠ 包里有两个「项」，形状**不一样**：
           `属性.项`   = [{ 名:'生命', 组:'战斗', 最小, 最大 … }]
           `属性系.项` = ['一般','火','水' …]        ← 纯字符串
         只按对象数组读，会把 18 个元素全判成「未登记」，然后所有招式的克制倍率恒为 1。
         这个 bug 不会报错、不会崩，只会让玩家觉得「克制怎么没了」。 */
      var 元列 = (规.属性系 && 规.属性系.项) || [];
      var 元名 = function (x) { return 文(x && x.名 != null ? x.名 : x) };
      var 矩 = (规.属性系 && 规.属性系.克制矩阵) || [];
      if (元列.length && 矩.length !== 元列.length) {
        出.push({ 级别: '红', 码: '矩阵尺寸', 话: '克制矩阵 ' + 矩.length + ' 行，但属性有 ' + 元列.length + ' 个 —— 多出来的那一行永远不会被查' });
      }
      矩.forEach(function (行, i) {
        if (!是数组(行) || 行.length !== 元列.length) {
          出.push({ 级别: '红', 码: '矩阵不是方阵', 话: '第 ' + (i + 1) + ' 行有 ' + (是数组(行) ? 行.length : 0) + ' 列，应为 ' + 元列.length });
        }
      });
      var 招元 = {}, 已登 = {};
      元列.forEach(function (x) { 已登[归一(元名(x))] = 1 });
      var 坏 = [], 坏数 = 0;
      (D.招式 || []).forEach(function (m) {
        if (!m || !m.元素) return;
        if (!已登[归一(m.元素)]) { 招元[m.元素] = (招元[m.元素] || 0) + 1; 坏数++; if (坏.length < 6) 坏.push(显示名(m)) }
      });
      var 未知 = Object.keys(招元);
      if (未知.length) {
        出.push({
          级别: '红', 码: '招式元素未登记',
          话: '有招式写了没登记的元素：' + 未知.join('/') + '（共 ' + 坏数 + ' 条，如 ' + 坏.join('、') + '）—— 这些招式的克制倍率会恒为 1',
          修: '把元素补进 属性系.项，或把招式改成已登记的元素'
        });
      }
    }

    return 出;
  }

  /**
   * 种族值 + 等级 → 六维。**这是「六只队伍」第一次真的有差别的地方。**
   *
   * 以前造卡产出「名字 + 等级 + 招式」，一个数值都没有 ——
   * 于是 立() 走 面板() 的兜底，全队都是 100 血、攻击 100：
   * 卡比兽和皮卡丘打起来一模一样，而卡上写着「六只不同的宝可梦」。
   *
   * 公式是官方的（个体值 31、努力值 0、性格中性）：
   *   生命 = ⌊(2×种族+31)×等级/100⌋ + 等级 + 10
   *   其余 = ⌊(2×种族+31)×等级/100⌋ + 5
   * 为什么取 31 而不是 0：这是「一只普通的、练到这一级的」宝可梦，
   * 个体值 0 是「天生残缺」，那不该是默认值。
   */
  function 六维(图鉴名, 等级, 选项) {
    var g = 图鉴(图鉴名);
    if (!g || !g.种族值) return null;
    /* 等级顶跟着 `养成值.等级上限()` 走，**不再写死 100**：
       主角可突破到 150，而经验门槛按 150 算完之后六维还夹在 100 的话，
       L101~L150 升级等于白升（数字一点不变，还不报错）。
       调用方要给非主角的顶（NPC 100）就显式传 `选项.上限`。 */
    var o = 选项 || {};
    var 顶 = Math.round(数(o.上限, 0));
    if (!(顶 > 0)) {
      var G = (typeof window !== 'undefined' && window.养成值) || null;
      顶 = (G && typeof G.等级上限 === 'function') ? 数(G.等级上限({}).NPC上限, 100) : 100;
    }
    顶 = Math.max(1, 顶);
    var 级 = Math.max(1, Math.min(顶, Math.round(数(等级, 50))));
    var 出 = {};
    ['生命', '攻击', '防御', '特攻', '特防', '速度'].forEach(function (k) {
      var 基 = 数(g.种族值[k], 0);
      var 核 = Math.floor((2 * 基 + 31) * 级 / 100);
      出[k] = k === '生命' ? 核 + 级 + 10 : 核 + 5;
    });
    return 出;
  }

  /* ---------------- 导出 ---------------- */

  D.条目 = 条目;
  D.查招式 = 招式;
  D.查图鉴 = 图鉴;
  D.六维 = 六维;
  D.按号 = 按号;
  D.编号 = 编号;
  D.查特性 = 特性;
  D.查道具 = 道具;
  D.物品表 = 物品表;
  D.物品键 = 物品键;
  D.查状态 = 状态;
  D.学招 = 学招;
  D.会 = 会;
  D.显示名 = 显示名;
  D.归一 = 归一;
  D.规则包 = 规则;

  /**
   * 按名字取包：`修仙` / `宝可梦`（也认文件名 `battle-pack.cultivation.json`）。
   * 魔法在 2026-11-01 下线（作者：库里只收修仙 + 宝可梦），这里不再有它的分支。
   *
   * 为什么要有这一层：中文名、包 id、文件名是**三套叫法**，
   * 每个调用方自己 if 一遍必漏（漏了就是「选了修仙还是宝可梦的公式」）。
   * 取不到返回 null —— 调用方自己回落到默认包，不抛错。
   */
  D.包按名 = function (名) {
    var s = 文(名);
    if (!s) return null;
    if (/修仙|cultivation/i.test(s)) return D.修仙包 || null;
    if (/宝可梦|pokemon|gen5/i.test(s)) return 规则();
    return null;
  };
  /* 2026-11-01：**只许两条**（宝可梦 / 修仙）。这张名单是「库里有几个模组」的
     第三个落点，必须和 `模式选择.模式们`、`战斗模组库.库` 同时是 2 ——
     留着魔法那条，`_devcheck/三包一致` 与 `战斗模组库.校验()` 就会各说各话。 */
  D.包名们 = function () {
    return [{ 名: '宝可梦', 包: 规则() }, { 名: '修仙', 包: D.修仙包 || null }]
      .filter(function (x) { return x.包 });
  };
  D.给AI的 = 给AI的;
  D.一行 = 一行;
  D.神兽 = 神兽;
  D.是神兽 = 是神兽;
  D.神兽名们 = 神兽名们;
  D.查馈赠 = 查馈赠;
  D.统计 = 统计;
  D.校验 = 校验;
  D.类们 = function () { return Object.keys(类) };
  D.重索引 = function () { 索引表 = {} };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
})();
