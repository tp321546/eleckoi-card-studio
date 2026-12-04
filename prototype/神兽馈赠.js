/* ============================================================
   神兽馈赠.js · 每只神兽的「本命道具」
   ------------------------------------------------------------
   用户定的规则（2026-10-20）：
     · 每只神兽 **2 件普通馈赠**
     · **主神兽额外 2 件高级馈赠**；一般神兽只给普通馈赠
     · 普通馈赠：效果**只能从下拉里选**（池子 = 原版非消耗道具的效果），
       可以挂 2 个；「效果按神兽特点设计，或者让制作者自己增加」
     · 高级馈赠：也是 2 个效果，但**都按金色档（×2）**算

   所以这一层的定位是「**生成默认值**」，不是「定死内容」：
   程序按神兽的种族值和属性推一组最像它的效果，作者在界面上换下拉即可。
   **推导只有一张表，改起来看得见** —— 生成逻辑一复杂，作者就不知道该改哪儿。

   道具的形状必须能被 `四基础` 直接吃掉（见 道具品阶.js 顶部注释），
   否则「馈赠」只是好看的 JSON，进战斗一点用没有。
   ============================================================ */
(function () {
  'use strict';

  function 数(x, 默) { var n = Number(x); return isFinite(n) ? n : 默 }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 克隆(x) { try { return JSON.parse(JSON.stringify(x)) } catch (e) { return x } }

  /* ------------------------------------------------------------
     效果池 —— **下拉框里的选项就是这些**。
     每个条目都注明「原版哪件道具」，作者一眼能对上。
     `需脚本: true` 的意思是：数据齐了，但引擎还没接线（说了就别说成能用）。
     ------------------------------------------------------------ */
  var 池 = [
    { id: 'band', 向: '攻击', 名: '攻击强化', 原版: '讲究头带', 适合: '攻', 需脚本: false,
      乘: { 攻击: 0.2 }, 限制: ['只能使用同一个招式'], 说明: '攻击 +20%；代价是锁招' },

    { id: 'muscle', 向: '攻击', 名: '力量', 原版: '力量头带', 适合: '攻', 需脚本: false,
      乘: { 攻击: 0.1 }, 加: { 防御: 6 }, 说明: '攻击 +10%，防御 +6' },

    { id: 'specs', 向: '特攻', 名: '术法强化', 原版: '讲究眼镜', 适合: '特攻', 需脚本: false,
      乘: { 特攻: 0.2 }, 限制: ['只能使用同一个招式'], 说明: '特攻 +20%；代价是锁招' },

    { id: 'lens', 向: '特攻', 名: '洞察', 原版: '博识眼镜', 适合: '特攻', 需脚本: false,
      乘: { 特攻: 0.1 }, 属性加: { 特攻: 6 }, 说明: '特攻 +10%，额外特攻 +6' },

    { id: 'vest', 向: '防御', 名: '厚甲', 原版: '突击背心', 适合: '防', 需脚本: false,
      乘: { 防御: 0.25 }, 说明: '防御 +25%' },

    { id: 'rocky', 向: '防御', 名: '不朽石', 原版: '进化奇石', 适合: '防', 需脚本: false,
      乘: { 防御: 0.15, 特防: 0.15 }, 说明: '防御与特防各 +15%' },

    { id: 'cloak', 向: '特防', 名: '静幕', 原版: '进化奇石（特防向）', 适合: '特防', 需脚本: false,
      乘: { 特防: 0.25 }, 说明: '特防 +25%' },

    { id: 'calm', 向: '特防', 名: '定心', 原版: '清净坠饰', 适合: '特防', 需脚本: false,
      乘: { 特防: 0.15 }, 属性乘: { 特攻: 0.1 }, 说明: '特防 +15%，特攻 +10%' },

    { id: 'scarf', 向: '速度', 名: '疾行', 原版: '讲究围巾', 适合: '速', 需脚本: false,
      乘: { 速度: 0.2 }, 限制: ['只能使用同一个招式'], 说明: '速度 +20%；代价是锁招' },

    { id: 'wind', 向: '速度', 名: '风痕', 原版: '广角镜', 适合: '速', 需脚本: false,
      乘: { 速度: 0.1 }, 属性加: { 速度: 8 }, 说明: '速度 +10%，额外速度 +8' },

    { id: 'shell', 向: '生命', 名: '厚壳', 原版: '吃剩的东西', 适合: '生命', 需脚本: false,
      乘: { 生命: 0.15 }, 说明: '最大生命 +15%' },

    { id: 'leftover', 向: '生命', 名: '余粮', 原版: '吃剩的东西', 适合: '生命', 需脚本: true,
      每回合: { 回复: 0.0625 }, 说明: '每回合回 1/16 最大生命（需战斗模块处理道具回合效果）' },

    { id: 'orb_tox', 向: '生命', 名: '剧毒珠', 原版: '剧毒宝珠', 适合: '生命', 需脚本: true,
      开局状态: [{ 状态: 'tox', 层数: 1, 目标: '自身' }], 说明: '开局自带剧毒（层数随品阶：白 0 / 绿 1 / 蓝 2 / 紫 3 / 金 4）' },

    { id: 'orb_brn', 向: '攻击', 名: '火焰珠', 原版: '火焰宝珠', 适合: '攻', 需脚本: true,
      开局状态: [{ 状态: 'brn', 层数: 1, 目标: '自身' }], 说明: '开局自带灼烧（层数随品阶）' },

    { id: 'focus_band', 向: '特攻', 名: '凝神', 原版: '焦点镜', 适合: '特攻', 需脚本: true,
      属性加: { 暴击率: 0.1 }, 说明: '暴击率 +10%（暴击判定由 AI 声明，这条是给它一个数）' },

    { id: 'big_root', 向: '生命', 名: '盘根', 原版: '大根茎', 适合: '生命', 需脚本: true,
      每回合: { 回复: 0.04 }, 加: { 生命: 20 }, 说明: '每回合回 1/25，生命 +20' }
  ];

  /* 属性 → 专属效果。神兽的「味道」主要来自这一列。 */
  var 共鸣 = {
    火: 'band', 水: 'cloak', 草: 'shell', 电: 'wind', 冰: 'rocky', 格斗: 'muscle',
    毒: 'orb_tox', 地面: 'shell', 飞行: 'wind', 超能: 'lens', 虫: 'vest',
    岩石: 'rocky', 幽灵: 'specs', 龙: 'band', 恶: 'muscle', 钢: 'vest',
    妖精: 'calm', 一般: 'shell'
  };

  /* 种族值最高的那一项 → 「本命」效果 */
  var 本命 = { 攻击: 'band', 特攻: 'specs', 防御: 'vest', 特防: 'cloak', 速度: 'scarf', 生命: 'shell' };

  /* 名字词根：按本命方向取两个不重复的字 */
  var 词表 = {
    攻击: ['锋牙', '怒角'], 特攻: ['辉光', '咒印'], 防御: ['铁壁', '重甲'],
    特防: ['静幕', '霜幔'], 速度: ['疾影', '风痕'], 生命: ['长息', '血脉']
  };
  var 尊词 = {
    攻击: ['战冠', '裂冕'], 特攻: ['灵冠', '星冕'], 防御: ['磐冠', '守冕'],
    特防: ['静冠', '幕冕'], 速度: ['风冠', '疾冕'], 生命: ['生冠', '永冕']
  };

  /* 高级馈赠专属池：都是「金色档」底子，且必须是四基础吃得下的乘区 */
  var 高级池 = [
    { id: 'apex_atk', 名: '锋极', 乘: { 攻击: 0.25, 速度: 0.1 }, 说明: '攻击 +25%，速度 +10%' },
    { id: 'apex_spa', 名: '灵极', 乘: { 特攻: 0.25, 特防: 0.1 }, 说明: '特攻 +25%，特防 +10%' },
    { id: 'apex_def', 名: '壁极', 乘: { 防御: 0.3 }, 加: { 生命: 40 }, 说明: '防御 +30%，生命 +40' },
    { id: 'apex_spd', 名: '风极', 乘: { 速度: 0.3 }, 属性加: { 速度: 20 }, 说明: '速度 +30%，额外速度 +20' },
    { id: 'apex_bal', 名: '衡极', 乘: { 攻击: 0.1, 特攻: 0.1, 防御: 0.1, 特防: 0.1, 速度: 0.1 }, 说明: '五项各 +10%' },
    { id: 'apex_vit', 名: '生极', 乘: { 生命: 0.3 }, 每回合: { 回复: 0.0625 }, 需脚本: true, 说明: '生命 +30%，每回合回 1/16' }
  ];

  /* ------------------------------------------------------------
     神兽名单：按 Showdown 原名登记。用名字而不是 id 是因为 id 带形态后缀，
     而「超梦」和「超梦-MegaX」在馈赠这件事上是同一只神兽。
     ------------------------------------------------------------ */
  var 主神兽们 = [
    'Mewtwo', 'Lugia', 'Ho-Oh',
    'Kyogre', 'Groudon', 'Rayquaza',
    'Dialga', 'Palkia', 'Giratina', 'Arceus',
    'Reshiram', 'Zekrom', 'Kyurem',
    'Xerneas', 'Yveltal', 'Zygarde',
    'Solgaleo', 'Lunala', 'Necrozma',
    'Zacian', 'Zamazenta', 'Eternatus', 'Calyrex',
    'Koraidon', 'Miraidon', 'Terapagos'
  ];

  var 一般神兽们 = [
    /* 一世代 */
    'Articuno', 'Zapdos', 'Moltres', 'Mew',
    /* 二世代 */
    'Raikou', 'Entei', 'Suicune', 'Celebi',
    /* 三世代 */
    'Regirock', 'Regice', 'Registeel', 'Latias', 'Latios', 'Jirachi', 'Deoxys',
    /* 四世代 */
    'Uxie', 'Mesprit', 'Azelf', 'Heatran', 'Regigigas', 'Cresselia',
    'Phione', 'Manaphy', 'Darkrai', 'Shaymin',
    /* 五世代 */
    'Victini', 'Cobalion', 'Terrakion', 'Virizion', 'Tornadus', 'Thundurus',
    'Landorus', 'Keldeo', 'Meloetta', 'Genesect',
    /* 六世代 */
    'Diancie', 'Hoopa', 'Volcanion',
    /* 七世代 */
    'Type: Null', 'Silvally', 'Tapu Koko', 'Tapu Lele', 'Tapu Bulu', 'Tapu Fini',
    'Cosmog', 'Cosmoem', 'Nihilego', 'Buzzwole', 'Pheromosa', 'Xurkitree',
    'Celesteela', 'Kartana', 'Guzzlord', 'Poipole', 'Naganadel', 'Stakataka',
    'Blacephalon', 'Magearna', 'Marshadow', 'Zeraora', 'Meltan', 'Melmetal',
    /* 八世代 */
    'Kubfu', 'Urshifu', 'Zarude', 'Regieleki', 'Regidrago',
    'Glastrier', 'Spectrier', 'Enamorus',
    /* 九世代 */
    'Wo-Chien', 'Chien-Pao', 'Ting-Lu', 'Chi-Yu',
    'Okidogi', 'Munkidori', 'Fezandipiti', 'Ogerpon',
    'Gouging Fire', 'Raging Bolt', 'Iron Boulder', 'Iron Crown', 'Pecharunt'
  ];

  function 在册(名, 表) {
    var s = 文(名);
    for (var i = 0; i < 表.length; i++) {
      if (s === 表[i]) return true;
      if (s.indexOf(表[i] + '-') === 0) return true;   /* 形态：Mewtwo-Mega-X */
    }
    return false;
  }

  /* 真正的名单在 `神兽档案.js` 里（71 传说 / 幻兽 / 异兽 三类分明）。
     这里的两个数组只是**它没加载时的兜底**，不是第二份真源。
     用户定过：幻兽不算传说 —— 所以 `是神兽()` 现在只认传说，
     幻兽和异兽走「永久全 buff」，不给馈赠。 */
  function 档案() {
    if (typeof window !== 'undefined' && window.神兽档案) return window.神兽档案;
    if (typeof 神兽档案 !== 'undefined') return 神兽档案;
    return null;
  }
  function 是主神兽(原名) {
    var A = 档案();
    if (A && A.是传说) { var c = A.分类(原名); return c.类 === '传说' && c.主 }
    return 在册(原名, 主神兽们);
  }
  function 是神兽(原名) {
    var A = 档案();
    if (A && A.是传说) return A.是传说(原名);
    return 在册(原名, 主神兽们) || 在册(原名, 一般神兽们);
  }

  /** 画像：本命方向 = 种族值最高的一项（并列时按 攻 > 特攻 > 速 > 防 > 特防 > 生命） */
  function 画像(兽) {
    var r = (兽 && 兽.种族值) || {};
    var 序 = ['攻击', '特攻', '速度', '防御', '特防', '生命'];
    var 最高 = 序[0], 值 = -1;
    序.forEach(function (k) { if (数(r[k], 0) > 值) { 值 = 数(r[k], 0); 最高 = k } });
    var 类型 = Array.isArray(兽 && 兽.类型) ? 兽.类型 : [];
    return { 方向: 最高, 最高值: 值, 主类型: 类型[0] || '一般', 类型: 类型 };
  }

  function 取池(id) {
    for (var i = 0; i < 池.length; i++) if (池[i].id === id) return 池[i];
    return null;
  }
  function 取高级(id) {
    for (var i = 0; i < 高级池.length; i++) if (高级池[i].id === id) return 高级池[i];
    return null;
  }

  /**
   * 把池里的一条效果摊进道具（合并四张表 + 状态 + 每回合）。
   * **两个效果挂同一件道具时，同类数值相加、不同类各走各的** ——
   * 相乘会爆炸（1.2 × 1.2 = 1.44 还看不出来，挂五个就是 2.5 倍）。
   */
  function 并入(道具, 条) {
    ['加', '乘', '属性加', '属性乘'].forEach(function (k) {
      if (!条[k]) return;
      道具[k] = 道具[k] || {};
      Object.keys(条[k]).forEach(function (f) {
        if (k === '乘' || k === '属性乘') {
          /* 这里的值是 **delta**（0.2 = +20%），不是倍率 ——
             `四基础` 算的是 `自身 × (1 + 乘和)`，所以两条 +20% 要合成 +44%，
             不是 0.2 × 0.2 = 0.04。写成倍率的连乘会让两件馈赠一起挂等于没挂。 */
          var a = 数(道具[k][f], 0), b = 数(条[k][f], 0);
          道具[k][f] = Math.round(((1 + a) * (1 + b) - 1) * 10000) / 10000;
        } else {
          道具[k][f] = Math.round((数(道具[k][f], 0) + 数(条[k][f], 0)) * 10000) / 10000;
        }
      });
    });
    if (条.每回合) {
      道具.每回合 = 道具.每回合 || {};
      Object.keys(条.每回合).forEach(function (k) {
        道具.每回合[k] = Math.round((数(道具.每回合[k], 0) + 数(条.每回合[k], 0)) * 10000) / 10000;
      });
    }
    if (Array.isArray(条.开局状态)) {
      道具.开局状态 = (道具.开局状态 || []).concat(条.开局状态.map(克隆));
    }
    if (Array.isArray(条.限制)) {
      道具.限制 = (道具.限制 || []).concat(条.限制.map(function (x) { return { 话: x } }));
    }
    if (条.需脚本) 道具.需脚本 = true;
    道具.来源 = (道具.来源 || []).concat([条.原版 || 条.名 || 条.id]);
    return 道具;
  }

  /** 物种身份只认登记英文原名；形态按最长登记前缀归属，Ho-Oh不截断。 */
  function 基础原名(兽) {
    var n = 文(兽 && 兽.原名), A = 档案();
    var 列 = A && A.传说们 ? A.传说们.map(function(x) { return 文(x.原名) }) : 主神兽们.concat(一般神兽们);
    var 命中 = 列.filter(function(k) { return n === k || n.indexOf(k + '-') === 0 }).sort(function(a,b) { return b.length-a.length });
    if (!命中.length) throw new Error('馈赠缺登记物种原名：' + n);
    return 命中[0];
  }
  function 物品ID(原名, 档, 槽) {
    if (!/^[A-Za-z0-9 :'-]+$/.test(原名) || ['normal','advanced'].indexOf(档) < 0 || [1,2].indexOf(槽) < 0) throw new Error('馈赠身份无效');
    return 'gift_' + 原名.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') + '_' + 档 + '_' + 槽;
  }
  function 身份(兽, 档, 槽) {
    var 原 = 基础原名(兽);
    return { id:物品ID(原,档,槽), 来源神兽原名:原, 馈赠槽位:槽 };
  }

  /**
   * 生成一只神兽的馈赠。
   * 返回 { 主, 方向, 普通:[2], 高级:[2] } —— 高级为空数组表示「一般神兽，没有」。
   */
  function 生成(兽, 选项) {
    var o = 选项 || {};
    var 画 = 画像(兽);
    var 名 = 文(兽 && (兽.名 || 兽.原名)) || '神兽';
    var 主 = o.主 != null ? !!o.主 : 是主神兽(兽 && 兽.原名);

    var 本命id = 本命[画.方向] || 'shell';
    var 共鸣id = 共鸣[画.主类型] || 'shell';
    /* 「本命」和「共鸣」撞了同一个效果时，第二件换成同方向的备选，否则两只馈赠一模一样 */
    if (共鸣id === 本命id) 共鸣id = (画.方向 === '攻击' ? 'muscle' : 画.方向 === '特攻' ? 'lens' : 画.方向 === '防御' ? 'rocky' : 画.方向 === '特防' ? 'calm' : 画.方向 === '速度' ? 'wind' : 'leftover');

    var 普通 = [];
    /* 名字跟着**效果**的方向走，不跟着神兽走 ——
       否则会出现「洛奇亚·霜幔」却挂着超能加成的怪名字。 */
    function 取名(条, 第几) {
      var 向 = (条 && 条.向) || 画.方向;
      var w = 词表[向] || 词表[画.方向] || ['长息', '血脉'];
      return 名 + '·' + w[第几 % 2];
    }

    var 条甲 = 取池(本命id), 条乙 = 取池(共鸣id);
    var 甲 = 并入(Object.assign(身份(兽,'normal',1), { 名: 取名(条甲, 0), 类: '数值', 馈赠: '普通', 主: 主 }), 条甲);
    普通.push(甲);

    var 乙 = 并入(Object.assign(身份(兽,'normal',2), { 名: 取名(条乙, 1), 类: '数值', 馈赠: '普通', 主: 主 }), 条乙);
    普通.push(乙);

    var 高级 = [];
    if (主) {
      var 尊 = 尊词[画.方向] || ['冠', '冕'];
      var 高级择 = 主方向高级(画.方向);
      高级择.forEach(function (id, i) {
        var 条 = 取高级(id);
        if (!条) return;
        var 件 = 并入(Object.assign(身份(兽,'advanced',i+1), { 名: 名 + '·' + 尊[i], 类: '数值', 馈赠: '高级', 主: true }), 条);
        件.品阶 = 4;    /* 高级馈赠按金色档算，不需要再走一遍品阶缩放 */
        件.品阶名 = '传说'; 件.品阶色 = '金'; 件.倍率 = 2;
        高级.push(件);
      });
    }

    return { 主: 主, 方向: 画.方向, 主类型: 画.主类型, 普通: 普通, 高级: 高级 };
  }

  /** 主神兽的高级馈赠：两件，一件本命方向、一件均衡 */
  function 主方向高级(方向) {
    var 表 = { 攻击: ['apex_atk', 'apex_bal'], 特攻: ['apex_spa', 'apex_bal'], 防御: ['apex_def', 'apex_bal'],
               特防: ['apex_def', 'apex_bal'], 速度: ['apex_spd', 'apex_bal'], 生命: ['apex_vit', 'apex_bal'] };
    return 表[方向] || ['apex_bal', 'apex_bal'];
  }

  /** 批量：给一整份图鉴生成（同一只神兽的多种形态只留基础形态） */
  function 批量(图鉴, 选项) {
    var o = 选项 || {};
    var 出 = [], 见过 = {};
    (图鉴 || []).forEach(function (兽) {
      if (!兽 || !兽.原名 || !是神兽(兽.原名)) return;
      var 基 = 基础原名(兽);
      if (见过[基]) return;
      见过[基] = true;
      var 果 = 生成(兽, o);
      果.原名 = 兽.原名;
      果.图鉴id = 兽.id;
      出.push(果);
    });
    return 出;
  }

  /** 校验：馈赠必须挂得上、名字不许重、主神兽必须有高级馈赠 */
  function 校验(果们) {
    var 问题 = [], 名集 = {}, ID集 = Object.create(null);
    (果们 || []).forEach(function (g) {
      if (!g || !g.普通 || !g.普通.length) { 问题.push({ 级别: '红', 码: '没有普通馈赠', 话: '有神兽没生成普通馈赠' }); return }
      if (g.主 && (!g.高级 || g.高级.length !== 2)) {
        问题.push({ 级别: '红', 码: '主神兽缺高级馈赠', 话: 文(g.普通[0] && g.普通[0].名) + ' 是主神兽，但高级馈赠不是 2 件' });
      }
      if (!g.主 && g.高级 && g.高级.length) {
        问题.push({ 级别: '红', 码: '一般神兽有高级馈赠', 话: 文(g.普通[0] && g.普通[0].名) + ' 是一般神兽，不该有高级馈赠' });
      }
      (g.普通 || []).concat(g.高级 || []).forEach(function (d) {
        if (名集[d.名]) 问题.push({ 级别: '黄', 码: '馈赠重名', 话: '「' + d.名 + '」重复了，玩家分不清' });
        名集[d.名] = 1;
        if (!/^gift_[a-z0-9_]+_(normal|advanced)_[12]$/.test(d.id || '') || ID集[d.id]) 问题.push({级别:'红',码:'馈赠身份无效',话:'缺失或重复ID：'+d.名});
        ID集[d.id] = true;
      });
    });
    return 问题;
  }

  var API = {
    池: function () { return 池.slice() }, 高级池: function () { return 高级池.slice() },
    共鸣: 共鸣, 本命: 本命, 词表: 词表,
    主神兽们: 主神兽们, 一般神兽们: 一般神兽们,
    是主神兽: 是主神兽, 是神兽: 是神兽, 画像: 画像,
    生成: 生成, 批量: 批量, 校验: 校验, 并入: 并入, 基础原名:基础原名, 物品ID:物品ID
  };
  try { if (typeof window !== 'undefined') window.神兽馈赠 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module.exports) module.exports = API } catch (e) {}
})();
