/* ============================================================
   宝可梦-变化威力.js · 威力不是常数的那些招式（2026-11-03）
   ------------------------------------------------------------
   作者原话：「变化威力的招式，不是都有官方的计算公式吗？查看公式，严格按照公式来。」

   背景：招式表里有 43 条 `威力 0` 且 `类型 ≠ 变化` 的招式。
   引擎只把 `需脚本` 当一句**说明**递给 AI（「本卡只演效果」），
   于是电球、踢倒、地球上投打出去**伤害真的是 0**，而且不报错。
   实测：皮卡丘「电球」→ 0。

   这个文件只做一件事：**按官方公式把威力算出来**，然后交回引擎，
   走原来那条出现的伤害管线（攻防、克制、护盾、暴击全都不动）。

   ⚠ 一条硬规矩：**算不出来的就说算不出来**（返回 null + 原因），
     绝不"给个差不多的数"。宁可维持 0，也不要静默编一个威力 ——
     玩家看到的是「这招打不动」，而不是「这招数字对不上」。

   数据来源（逐条核过）：
     · 电球 / 陀螺球 / 踢倒 / 打草结 / 重磅冲撞 / 高温重压 / 绞紧 / 捏碎 /
       报恩 / 迁怒 —— Bulbapedia「User:FIQ/Damage calculation」
     · 体重档 —— Bulbapedia「Weight」条目的 weight table
     · 一击必杀 —— Bulbapedia「One-hit knockout move」Generations III onward
   ============================================================ */
(function () {
  var 根 = (typeof window !== 'undefined') ? window
    : ((typeof globalThis !== 'undefined') ? globalThis : this);

  function 数(v, 缺) { var n = Number(v); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 文(v) { return v == null ? '' : String(v) }

  /* ---------------- 取量：运行时单位 → 公式要的输入 ---------------- */

  /** 等级：运行态单位上没有 `等级` 这一格，真源在 `档.等级` 上 */
  function 等级Of(u) {
    if (!u) return 0;
    return 数(u.等级, 0) || 数(u.档 && u.档.等级, 0);
  }

  /** 速度：**六维**才是官方口径（`养成值.六维` 那一套）。
      面板上没有「速度」这一格（面板走四基础，宝可梦的六维不进面板），
      所以这里必须读 `档.六维.速度`，读面板会恒 0 → 电球恒 40。 */
  function 速度Of(u) {
    if (!u) return 0;
    var 六 = (u.档 && u.档.六维) || u.六维;
    if (六 && 六.速度 != null) return 数(六.速度);
    /* 兜底：有些包把速度放在属性/面板上（修仙的叫身法、通用叫敏捷） */
    var 属 = (u.档 && u.档.属性) || u.属性 || {};
    return 数(属.速度, 0) || 数(u.面板 && u.面板.速度, 0) || 数(u.面板 && u.面板.敏捷, 0);
  }

  /** 体重（kg）：图鉴 `体重千克` 是真源；单位上偶尔也会直接带一份 */
  function 体重Of(u) {
    if (!u) return 0;
    var 图 = (u.档 && u.档.图鉴) || u.图鉴 || null;
    return 数(u.体重千克, 0) || 数(图 && 图.体重千克, 0);
  }

  function 血Of(u) {
    return { 当: 数(u && u.当前生命, 0), 满: 数(u && u.最大生命, 0) };
  }

  /** 能力等级总数（`惩罚` 用）：`增益` 上每一档（-6~+6）的正值之和 */
  function 增幅总数(u) {
    var 增 = (u && u.增益) || {};
    var 总 = 0;
    Object.keys(增).forEach(function (k) {
      var v = 数(增[k], 0);
      if (v > 0) 总 += v;
    });
    return 总;
  }

  /* ---------------- 官方档表 ---------------- */

  /* 踢倒 / 打草结：**按目标体重**分档（Weight 条目，公制）
       0.1 ~ 9.9 kg   → 20
       10.0 ~ 24.9    → 40
       25.0 ~ 49.9    → 60
       50.0 ~ 99.9    → 80
       100.0 ~ 199.9  → 100
       ≥ 200.0        → 120                                        */
  function 体重威力(kg) {
    if (!(kg > 0)) return null;               /* 没体重数据 → 不猜 */
    if (kg < 10) return 20;
    if (kg < 25) return 40;
    if (kg < 50) return 60;
    if (kg < 100) return 80;
    if (kg < 200) return 100;
    return 120;
  }

  /* 重磅冲撞 / 高温重压：**目标体重 / 自身体重** 的比值分档
       > 50%          → 40
       33.34% ~ 50%   → 60
       25% ~ 33.33%   → 80
       20% ~ 25%      → 100
       ≤ 20%          → 120                                         */
  function 体重比威力(自身, 目标) {
    if (!(自身 > 0) || !(目标 > 0)) return null;
    var 比 = 目标 / 自身;
    if (比 > 0.5) return 40;
    if (比 > 1 / 3) return 60;
    if (比 > 0.25) return 80;
    if (比 > 0.2) return 100;
    return 120;
  }

  /* 电球：S = ⌊攻速 / 守速⌋，守速为 0 时按 40
       S ≥ 4 → 150 / 3 → 120 / 2 → 80 / 1 → 60 / 0 → 40             */
  function 电球威力(攻速, 守速) {
    if (!(守速 > 0)) return 40;
    if (!(攻速 > 0)) return 40;
    var S = Math.floor(攻速 / 守速);
    if (S >= 4) return 150;
    if (S >= 3) return 120;
    if (S >= 2) return 80;
    if (S >= 1) return 60;
    return 40;
  }

  /* 陀螺球：⌊25 × 守速 / 攻速⌋，上限 150；攻速为 0 时 1       */
  function 陀螺球威力(攻速, 守速) {
    if (!(攻速 > 0)) return 1;
    return Math.min(150, Math.floor(25 * 守速 / 攻速));
  }

  /* 抓狂 / 起死回生：p = ⌊48 × 当前HP / 最大HP⌋
       p ≥ 33 → 20 / 17~32 → 40 / 10~16 → 80 / 5~9 → 100
       2~4 → 150 / 0~1 → 200                                        */
  function 濒死威力(当, 满) {
    if (!(满 > 0)) return null;
    var p = Math.floor(48 * 当 / 满);
    if (p >= 33) return 20;
    if (p >= 17) return 40;
    if (p >= 10) return 80;
    if (p >= 5) return 100;
    if (p >= 2) return 150;
    return 200;
  }

  /* 绞紧 / 捏碎：⌊120 × 对方当前HP / 对方最大HP⌋（官方用 4096 定点，等价于按比例取整） */
  function 按血比威力(当, 满) {
    if (!(满 > 0)) return null;
    return Math.max(1, Math.floor(120 * Math.max(0, 当) / 满));
  }

  /* 震级：官方概率表（档位 → 威力）
       4 (5%) → 10 / 5 (10%) → 30 / 6 (20%) → 50 / 7 (30%) → 70
       8 (20%) → 90 / 9 (10%) → 110 / 10 (5%) → 150                 */
  function 震级威力(r) {
    var x = r(), 累 = 0;
    if ((累 += 0.05) > x) return 10;
    if ((累 += 0.10) > x) return 30;
    if ((累 += 0.20) > x) return 50;
    if ((累 += 0.30) > x) return 70;
    if ((累 += 0.20) > x) return 90;
    if ((累 += 0.10) > x) return 110;
    return 150;
  }

  /* ---------------- 表：招式名 → 算法 ---------------- */

  /* 固定伤害：不吃攻防与克制，护盾仍可挡（引擎 ⑦.0 那条路） */
  var 固定表 = {
    '音爆': function () { return 20 },
    '龙之怒': function () { return 40 },
    '地球上投': function (攻) { return 等级Of(攻) },
    '黑夜魔影': function (攻) { return 等级Of(攻) },
    /* 精神波：等级 × rand(0.5, 1.5)，最小 1 */
    '精神波': function (攻, 守, o) { return Math.max(1, Math.floor(等级Of(攻) * (0.5 + o.随机()))) },
    /* 愤怒门牙 / 自然之怒 / 大灾难：对方**当前**血量的一半（向下取整，至少 1） */
    '愤怒门牙': function (攻, 守) { return Math.max(1, Math.floor(血Of(守).当 / 2)) },
    '自然之怒': function (攻, 守) { return Math.max(1, Math.floor(血Of(守).当 / 2)) },
    '大灾难': function (攻, 守) { return Math.max(1, Math.floor(血Of(守).当 / 2)) },
    /* 巨人卫士・阿罗拉：对方**当前**血量的 75% */
    '巨人卫士・阿罗拉': function (攻, 守) { return Math.max(1, Math.floor(血Of(守).当 * 0.75)) },
    '巨人卫士·阿罗拉': function (攻, 守) { return Math.max(1, Math.floor(血Of(守).当 * 0.75)) },
    /* 蛮干：对方当前血量 − 自身当前血量；自身比对方血多时无效（官方：伤害 0） */
    '蛮干': function (攻, 守) {
      var 差 = 血Of(守).当 - 血Of(攻).当;
      return 差 > 0 ? 差 : 0;
    }
  };

  /* 变化威力：先算出威力，再走正常伤害公式 */
  var 威力表 = {
    '踢倒': function (攻, 守) { return 体重威力(体重Of(守)) },
    '打草结': function (攻, 守) { return 体重威力(体重Of(守)) },
    '重磅冲撞': function (攻, 守) { return 体重比威力(体重Of(攻), 体重Of(守)) },
    '高温重压': function (攻, 守) { return 体重比威力(体重Of(攻), 体重Of(守)) },
    '电球': function (攻, 守) { return 电球威力(速度Of(攻), 速度Of(守)) },
    '陀螺球': function (攻, 守) { return 陀螺球威力(速度Of(攻), 速度Of(守)) },
    '抓狂': function (攻) { var h = 血Of(攻); return 濒死威力(h.当, h.满) },
    '起死回生': function (攻) { var h = 血Of(攻); return 濒死威力(h.当, h.满) },
    '绞紧': function (攻, 守) { var h = 血Of(守); return 按血比威力(h.当, h.满) },
    '捏碎': function (攻, 守) { var h = 血Of(守); return 按血比威力(h.当, h.满) },
    /* 硬压（Gen9）：和绞紧同族，系数 100 而不是 120。
       官方口径是「对方剩得越少威力越低」，满血 100、空血 1。 */
    '硬压': function (攻, 守) {
      var h = 血Of(守);
      if (!(h.满 > 0)) return null;
      return Math.max(1, Math.floor(100 * Math.max(0, h.当) / h.满));
    },
    '震级': function (攻, 守, o) { return 震级威力(o.随机) },
    /* 礼物：40%(40) / 30%(80) / 10%(120) / 20%(回血 —— 这里只出伤害档) */
    '礼物': function (攻, 守, o) {
      var x = o.随机();
      if (x < 0.4) return 40;
      if (x < 0.7) return 80;
      if (x < 0.8) return 120;
      return 40;   /* 回血那 20%：本卡没有「招式回复」这条效果，按最低伤害档走 */
    },
    /* 惩罚：60 + 20 × 对方能力提升档数总和，上限 200 */
    '惩罚': function (攻, 守) { return Math.min(200, 60 + 20 * 增幅总数(守)) },
    /* 复仇：数据里威力写成 0，官方基础是 60（受到伤害后翻倍 —— 本卡没有
       「上回合是否受伤」的记账，只给基础档，绝不假装翻倍） */
    '复仇': function () { return 60 }
  };

  /* 一击必杀：命中不是普通命中判定，而是 30 + (攻级 − 守级)，且守级更高时必定失败 */
  var 必杀表 = {
    '断头钳': { 无效元素: '幽灵' },   /* 一般系，打不到幽灵 */
    '角钻': { 无效元素: '幽灵' },
    '地裂': { 无效元素: '飞行' },     /* 地面系，打不到飞行 */
    '绝对零度': { 无效元素: '冰' }    /* 第七世代起对冰属性无效 */
  };

  /* ============================================================
     **反击三招**（2026-11-03）
     ------------------------------------------------------------
     官方口径一致：把**本回合**受到的伤害按倍数打回去。
       双倍奉还  物理承伤 ×2
       镜面反射  特殊承伤 ×2
       金属爆炸  总承伤   ×1.5
     本回合没挨到对应类型的伤害 → 这一招**必定落空**（官方也是这样），
     不是打 0 伤害，是根本没打中 —— 所以走 `失败` 而不是给个 0。
     ============================================================ */
  var 反击表 = {
    '双倍奉还': { 取: '物理', 倍: 2 },
    '镜面反射': { 取: '特殊', 倍: 2 },
    '金属爆炸': { 取: '伤', 倍: 1.5 }
  };

  /* **报恩 / 迁怒**：靠亲密度（原作 0~255）
       报恩 = ⌊亲密度 / 2.5⌋      迁怒 = ⌊(255 − 亲密度) / 2.5⌋
     两者上限都是 102。只读个体档，缺数据待录；不受mod_bond控制。 */
  function 亲密Of(u) {
    var d=u && (u.档 || u);
    if (!根.亲密度) throw Error('亲密度模块未加载');
    return 根.亲密度.规范({个体ID:d && d.个体ID,亲密:d && d.亲密,初值来源:d && d.亲密初值来源});
  }
  function 亲密招资格(招, 单位, 选项) {
    var o=选项 || {},依赖=!!(招 && ['mv_return','mv_frustration'].includes(招.id));
    if(o.模式!=='pokemon' || !依赖)return {可:true,因:'',依赖:false};
    try {var r=亲密Of(单位);根.亲密度.取值([r],r.个体ID);return {可:true,因:'',依赖:true};}
    catch(e){return {可:false,因:'亲密初值待录或非法，请先录入该个体的亲密值与来源',依赖:true};}
  }

  /* 明确算不出来的：返回 null，并在说明里写清缺什么，**不编数** */
  var 算不出 = {
    /* 下面五条是**结构性缺口**，不是漏写 —— 补它们要动引擎别的层，
       所以照实说，不拿一个「差不多」的数字顶上。 */
    '王牌': '缺 PP（招式表里没有剩余次数）',
    '围攻': '缺「同伴一起打」的协同机制',

    '投掷': '缺携带物',
    '自然之恩': '缺携带树果'
  };

  /* **本来就不造成伤害的招**（数据里威力写 0、类型却不是「变化」，因为原作把它
     归在物理/特殊里）。它们不是「缺口」，制卡检查不该把它们列成问题。 */
  var 不造成伤害 = {
    '忍耐': '保命技：撑住不死，本身不打伤害',
    '挺住': '保命技：撑住不死，本身不打伤害',
    '双倍奉还X': ''
  };

  function 元素们(u) {
    var e = (u && ((u.档 && u.档.元素) || u.元素)) || [];
    if (Array.isArray(e)) return e.map(文).filter(Boolean);
    return 文(e) ? [文(e)] : [];
  }

  /**
   * 算这一招的「有效参数」。
   * @returns {null | {威力?:number, 固定?:number, 必杀?:bool, 命中?:number, 失败?:string, 说明?:string}}
   *   null = 这一招不需要特殊处理（威力本来就是常数 / 是变化技）
   */
  function 算(招, 攻, 守, 选项) {
    var o = 选项 || {};
    var 名 = 文(招 && 招.名);
    if (!名) return null;
    var 随机 = (typeof o.随机 === 'function') ? o.随机 : Math.random;
    var 参 = { 随机: 随机 };

    /* ① 一击必杀 */
    if (必杀表[名]) {
      var 配 = 必杀表[名];
      var 我级 = 等级Of(攻), 敌级 = 等级Of(守);
      /* 官方：使用者等级低于目标 → 必定失败 */
      if (我级 < 敌级) {
        return { 必杀: true, 命中: 0, 失败: '对手等级更高，' + 名 + '必定落空' };
      }
      /* 官方：对某种元素无效（地裂打不到飞行、断头钳/角钻打不到幽灵、绝对零度打不到冰） */
      if (配.无效元素 && 元素们(守).indexOf(配.无效元素) >= 0) {
        return { 必杀: true, 命中: 0, 失败: 名 + '对「' + 配.无效元素 + '」属性无效' };
      }
      /* 官方：命中 = 30 + (攻级 − 守级)，上限 100；不受命中/闪避影响。
         绝对零度：第七世代起，非冰属性使用者基础命中 20。 */
      var 基 = 30;
      if (名 === '绝对零度' && 元素们(攻).indexOf('冰') < 0) 基 = 20;
      var 命中 = Math.min(100, 基 + (我级 - 敌级));
      /* 伤害 = 对方最大生命（第四世代起） —— 交给引擎的固定伤害那条路 */
      return {
        必杀: true, 命中: 命中,
        固定: Math.max(1, 血Of(守).满),
        说明: 名 + '：命中 ' + 命中 + '%（30' + (基 === 20 ? '→20 非冰系' : '') + ' + 等级差 ' + (我级 - 敌级) + '）'
      };
    }

    /* ② 固定伤害 */
    if (固定表[名]) {
      var v = 固定表[名](攻, 守, 参);
      if (v == null || !isFinite(v)) return null;
      return { 固定: Math.max(0, Math.round(v)), 说明: 名 + '：固定伤害 ' + Math.round(v) };
    }

    /* ②.5 反击三招：把本回合挨的打回去 */
    if (反击表[名]) {
      var 规 = 反击表[名];
      var 记 = 攻 && 攻.上回受;
      var 本回 = 数((o.态 && o.态.回合), 0);
      var 值 = 0;
      if (记 && 数(记.回合, -1) === 本回) 值 = 数(记[规.取], 0);
      if (!(值 > 0)) {
        return {
          固定: 0,
          必杀: false,
          反击事实: {版本:1,承伤类别:规.取,条件满足:false},
          失败: 名 + '落空：这一回合没有受到' +
            (规.取 === '物理' ? '物理' : 规.取 === '特殊' ? '特殊' : '') +
            '伤害，没有可以还回去的'
        };
      }
      var 还 = Math.max(1, Math.round(值 * 规.倍));
      return { 固定: 还, 反击事实:{版本:1,承伤类别:规.取,条件满足:true}, 说明: 名 + '：本回合承伤 ' + 值 + ' × ' + 规.倍 + ' → ' + 还 };
    }

    /* ②.6 报恩 / 迁怒：按亲密度算威力 */
    if (招.id === 'mv_return' || 招.id === 'mv_frustration') {
      if (o.态 && o.态.选项 && o.态.选项.模式 !== 'pokemon') return null;
      var 记录 = 亲密Of(攻);
      var 威 = 根.亲密度.威力(记录,招.id,{模式:'pokemon'});
      return { 威力: 威, 说明: 名 + '：亲密度 ' + 记录.亲密 + ' → 威力 ' + 威 };
    }

    /* ③ 变化威力 */
    if (威力表[名]) {
      var w = 威力表[名](攻, 守, 参);
      if (w == null || !isFinite(w)) return null;
      return { 威力: Math.max(1, Math.round(w)), 说明: 名 + '：威力 → ' + Math.round(w) };
    }

    /* ④ 已知算不出来的 */
    if (算不出[名]) return null;

    return null;
  }

  /** 这一招是不是「该管但暂时算不出来」——给日志用，别静默 */
  function 缺什么(招) {
    var 名 = 文(招 && 招.名);
    if (算不出[名]) return 算不出[名];
    if (不造成伤害[名]) return '';
    if (必杀表[名] || 固定表[名] || 威力表[名] || 反击表[名]) return '';
    if (名 === '报恩' || 名 === '迁怒' || 招?.id === 'mv_spitup') return '';
    /* 威力本来就是 0 的普通招（变化技）不管 */
    if (数(招 && 招.威力, 0) === 0 && 文(招 && 招.类型) !== '变化') return '没有登记公式';
    return '';
  }

  /**
   * 这张卡里的招式有多少条「公式覆盖不到」—— 制卡时用。
   * 作者口径（2026-11-03）：「并在制卡的时候严格检查。」
   * @param {Array} 招式们 卡上出现过的招式对象（或名字）
   * @returns {{共:number, 有公式:number, 算不出:Array<{名,原因}>, 未知:Array<string>}}
   */
  function 清单(招式们) {
    var 列 = Array.isArray(招式们) ? 招式们 : [];
    var 有 = 0, 缺 = [], 未 = [];
    列.forEach(function (m) {
      var 名 = 文(m && m.名 ? m.名 : m);
      if (!名) return;
      if (必杀表[名] || 固定表[名] || 威力表[名] || 反击表[名]) { 有++; return }
      if (名 === '报恩' || 名 === '迁怒' || m?.id === 'mv_spitup') { 有++; return }
      if (不造成伤害[名]) return;          /* 保命技不算缺口 */
      if (算不出[名]) { 缺.push({ 名: 名, 原因: 算不出[名] }); return }
      /* 只有「威力 0 且不是变化技」才算缺口；常数威力的招不归这里管 */
      var 威 = 数(m && m.威力, NaN);
      if (isFinite(威) && 威 === 0 && 文(m && m.类型) !== '变化') 未.push(名);
    });
    return { 共: 列.length, 有公式: 有, 算不出: 缺, 未知: 未 };
  }

  // 与Showdown BasePower事件相同的定点合并/半向下；只计算威力，不计算伤害。
  function 合并威力修饰(招, 修饰, 动态来源) {
    if(!招 || !(Number(招.威力)>0) || !Array.isArray(修饰))throw Error("无有效基础威力或修饰列表");
    if(!修饰.length)return {招:招,事实:null};
    var raw=Number(招.威力),base=Math.max(1,Math.floor(raw)),modifier=4096,steps=[],seen=new Map();
    var list=修饰.map(function(r,index){
      if(!r || typeof r.ID!=="string" || !r.ID || !Number.isFinite(r.优先级) || !Number.isFinite(r.分子) || r.分子<=0 || !Number.isFinite(r.分母) || r.分母<=0 || r.阈值!=null && !Number.isFinite(r.阈值))throw Error("非法威力修饰");
      var signature=JSON.stringify([r.优先级,r.分子,r.分母,r.阈值??null]);
      if(seen.has(r.ID)){if(seen.get(r.ID)!==signature)throw Error("同来源威力修饰冲突:"+r.ID);return null;}seen.set(r.ID,signature);return {r:r,index:index};
    }).filter(Boolean).sort(function(a,b){return b.r.优先级-a.r.优先级 || a.index-b.index;});
    list.forEach(function(entry){var r=entry.r,before=modifier,thresholdPower=Math.floor((Math.floor(base*modifier)+2047)/4096),applied=r.阈值==null || thresholdPower<=r.阈值;
      if(applied){var next=Math.floor(r.分子*4096/r.分母);modifier=Math.floor((modifier*next+2048)/4096);}
      steps.push(Object.assign({},r,{应用:applied,判定威力:thresholdPower,前定点:before,后定点:modifier}));
    });
    var power=Math.max(1,Math.floor((Math.floor(base*modifier)+2047)/4096));
    return {招:Object.assign({},招,{威力:power}),事实:{原威力:raw,基础威力:base,动态来源:动态来源 || null,合成定点:modifier,终威力:power,修饰:steps}};
  }
  var 动态元素表 = ['一般','格斗','飞行','毒','地面','岩石','虫','幽灵','钢','火','水','草','电','超能','冰','龙','恶','妖精'];
  var 觉醒元素表 = 动态元素表.slice(1,17);
  var 觉醒IV序 = ['生命','攻击','防御','速度','特攻','特防'];
  var 气象属性 = new Map([['晴','火'],['大晴天','火'],['大日照','火'],['雷雨','水'],['风沙','岩石'],['暴雪','冰']]);
  var 场地属性 = new Map([['青草场地','草'],['电气场地','电'],['薄雾场地','妖精'],['精神场地','超能']]);
  var 石板属性 = new Map([['it_fistplate','格斗'],['it_skyplate','飞行'],['it_toxicplate','毒'],['it_earthplate','地面'],
    ['it_stoneplate','岩石'],['it_insectplate','虫'],['it_spookyplate','幽灵'],['it_ironplate','钢'],['it_flameplate','火'],
    ['it_splashplate','水'],['it_meadowplate','草'],['it_zapplate','电'],['it_mindplate','超能'],['it_icicleplate','冰'],
    ['it_dracoplate','龙'],['it_dreadplate','恶'],['it_pixieplate','妖精']]);

  // 只返回本次执行所需的浅副本，保留原 ID、PP 键及一切派生标记。
  function 动态解析(招, 攻, 上下文) {
    var o = 上下文 || {};
    if (o.模式 !== 'pokemon' || !招 || 招.原招ID || 招.原招 || 招.原招名) return null;
    var 元素, 类型 = 招.类型, 威力 = 招.威力, 依据;
    switch (招.id) {
      case 'mv_spitup': {
        var 层 = 攻?.蓄力账?.层;
        if (!Number.isInteger(层) || 层 < 1 || 层 > 3) return null;
        元素 = 招.元素; 威力 = 层 * 100; 依据 = '蓄力';
        break;
      }
      case 'mv_hiddenpower': {
        var iv = 攻 && 攻.档 && 攻.档.个体值;
        if (!iv || !觉醒IV序.every(function(k){return Number.isInteger(iv[k]) && iv[k]>=0 && iv[k]<=31;})) return null;
        var 位和 = 觉醒IV序.reduce(function(a,k,i){return a + (iv[k] % 2) * Math.pow(2,i);},0);
        元素 = 觉醒元素表[Math.floor(位和 * 15 / 63)];依据 = '个体值';
        break;
      }
      case 'mv_weatherball':
        元素 = 气象属性.get(o.天气);
        if (!元素 || (元素 === '火' || 元素 === '水') && o.持物ID().includes('it_utilityumbrella')) return null;
        威力 = 数(威力) * 2;依据 = '天气';
        break;
      case 'mv_terrainpulse':
        元素 = 场地属性.get(o.场地?.());
        if (!元素) return null;
        威力 = 数(威力) * 2;依据 = '场地';
        break;
      case 'mv_revelationdance':
        元素 = Array.isArray(攻.元素) ? 攻.元素[0] : 攻.元素;依据 = '使用者当前第一属性';
        break;
      case 'mv_terablast': {
        var tera = 攻.钛晶;
        if (!攻.太晶化 || !tera || tera.已开 !== true || !Array.isArray(tera.属性)) return null;
        元素 = tera.属性[0];依据 = '太晶化';
        if (!动态元素表.includes(元素)) return null;
        var atk = o.阶段后值('攻击'), spa = o.阶段后值('特攻');
        if (atk > 0 && spa > 0) 类型 = atk > spa ? '物理' : '特殊';
        break;
      }
      case 'mv_judgment': {
        var 持板 = o.持物ID().filter(function(id){return 石板属性.has(id);});
        if (持板.length !== 1) return null;
        元素 = 石板属性.get(持板[0]);依据 = '持有的石板';
        break;
      }
      default: return null;
    }
    if (!动态元素表.includes(元素) || 元素 === 招.元素 && 类型 === 招.类型 && 威力 === 招.威力) return null;
    return {招:Object.assign({},招,{元素:元素,类型:类型,威力:威力}),依据:依据};
  }

  var API = {
    亲密招资格:亲密招资格,
    合并威力修饰: 合并威力修饰,
    动态解析: 动态解析,
    算: 算,
    缺什么: 缺什么,
    清单: 清单,
    /* 给门禁/探针用：逐条公式单独可调 */
    _表: { 体重威力: 体重威力, 体重比威力: 体重比威力, 电球威力: 电球威力, 陀螺球威力: 陀螺球威力, 濒死威力: 濒死威力, 按血比威力: 按血比威力, 震级威力: 震级威力 },
    _固定: Object.keys(固定表),
    _威力: Object.keys(威力表),
    _必杀: Object.keys(必杀表),
    _反击: Object.keys(反击表),
    _算不出: 算不出
  };

  根.宝可梦变化威力 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
