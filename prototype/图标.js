/* 图标.js · 宝可梦/道具/状态图标的外部图源（2026-10-21）
   ============================================================================
   图源来自 PiuPiuCard（酒馆卡「宝可梦-战斗10.0」）里用的那几个公开 CDN，
   我们照抄地址，不下载图片 —— 理由：
     · 一张动图 20~60KB，1518 只全塞进卡里会多出几十 MB
     · 这几个 CDN 是社区长期在用的（PokemonShowdown / PokeAPI / pokesprite）
     · 加载失败也不影响功能：图标位是 background-image，加载不出来就是空框

   **必须知道的代价**：这三条都是外网地址，离线环境（没有网络的酒馆）会全空。
   所以 `状态栏` 支持 `图标.关掉()` —— 关掉之后不拼任何 URL，只用文字首字占位。

   三条地址：
     · 宝可梦动图  https://play.pokemonshowdown.com/sprites/ani/{名}.gif
     · 闪光动图    https://play.pokemonshowdown.com/sprites/ani-shiny/{名}.gif
     · 道具图标    https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/{名}.png
     · 特殊状态    https://raw.githubusercontent.com/msikma/pokesprite/master/misc/special-attribute/{名}.png
   ============================================================================ */
(function () {
  var 根 = typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this);

  function 文(x) { return x == null ? '' : String(x).trim() }

  var 开 = true;
  function 关掉() { 开 = false }
  function 打开() { 开 = true }
  function 能用() { return 开 }

  /* ---------------- 一、宝可梦 ---------------- */

  /**
   * 认名字：中文名 / 内部 id 都翻成 Showdown 的英文原名，已经是英文的原样返回。
   *
   * **为什么要有这一层**（2026-11-02 修）：`文件名()` 只压大小写、不翻译，
   * 所以 `宝可梦图('皮卡丘')` 拼出来是 `.../ani/皮卡丘.gif` —— 404，
   * 而图标位以前是 background-image，**加载失败就是空框，不报错**。
   * 而卡里、AI 写的、作者手填的基本都是中文名。静默空框看着像「图源挂了」，
   * 实际是名字没翻。图鉴里有原名，翻一下就好。
   *
   * 查不到（自造宝可梦 / 名字打错）就原样返回，交给 `文件名()` 走它原来的路 ——
   * 不在这里抛错，也不返回空（返回空会让「图源关掉」和「名字不认识」两种
   * 完全不同的原因长得一模一样，下次查错会查错方向）。
   *
   * `宝可梦数据.js` 排在 `图标.js` 之后载入，所以这里**必须懒取**。
   */
  function 认名字(名) {
    var s = 文(名);
    if (!s) return '';
    var D = (根 && 根.宝可梦数据) || null;
    if (D && D.查图鉴) {
      var g = D.查图鉴(s);
      if (g && 文(g.原名)) return 文(g.原名);
    }
    return s;
  }

  /**
   * 原名 → PokemonShowdown 的图标文件名。
   *
   * **这条规则不是猜的，是 PS 的 id 规则**：文件名 = `基础种` 的 id，
   * 有形态就再接 `-` + `形态` 的 id。id 的意思是「只留小写字母数字」——
   * 空格、句点、弯引号、重音符号、百分号**全都不算**。所以：
   *
   *   · `Mr. Mime`            → `mrmime`
   *   · `Farfetch’d`          → `farfetchd`
   *   · `Flabébé`             → `flabebe`       （重音先拆掉）
   *   · `Type: Null`          → `typenull`
   *   · `Mewtwo-Mega-X`       → `mewtwo-megax`  （形态段自己塌成 `megax`）
   *   · `Meowstic-F-Mega`     → `meowstic-fmega`
   *   · `Toxtricity-Low-Key`  → `toxtricity-lowkey`
   *   · `Urshifu-Rapid-Strike`→ `urshifu-rapidstrike`
   *   · `Zygarde-10%`         → `zygarde-10`
   *   · `Hakamo-o`            → `hakamoo`       （**连字符在种名里**，不是形态分隔）
   *   · `Ho-Oh`               → `hooh`          （同上）
   *   · `Nidoran-M`           → `nidoranm`
   *
   * **难点只有一个：哪一段是「种名里的连字符」，哪一段是「形态分隔」。**
   * `Charizard-Mega-X` 的连字符是形态，`Hakamo-o` 的连字符是名字本身 ——
   * 光看字符串分不出来，所以这里问数据：**取最长的、图鉴里真有的前缀**当种名。
   * 查得到 `Charizard` → 后面全是形态；查不到 `Hakamo` → 整串就是一句种名。
   * 这样不用维护任何名单，数据加了新形态也自动对。
   *
   * 没有图鉴可查时（极少数只装了图标模块的环境）退回老规则：
   * 按连字符分段，Mega-X / Mega-Y 合成一段。宁可拼错也不拼成空串 ——
   * 空串会让图标位显示占位字，看起来像「数据没配」。
   *
   * 拼完仍可能是 404（PS 只做了一部分超极巨、还有些是 PS 自己加的 Mega）：
   * 那一层由 `宝可梦状态栏` 的 `<img onerror>` 兜住 —— 它会把图换成占位字
   * 并在控制台报出地址。这里**不维护缺图名单**，那东西一定会过期。
   */
  var 名缓存 = {};

  function 去重音(s) {
    try { return s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s } catch (e) { return s }
  }

  /** id 化：只留小写字母数字（PS 的 toID 就是这个意思） */
  function 词(s) { return 文(s).toLowerCase().replace(/[^a-z0-9]/g, '') }

  /** 图鉴有没有挂上（`宝可梦数据.js` 排在 `图标.js` 之后载入，所以要懒查） */
  function 有图鉴表() {
    var D = (根 && 根.宝可梦数据) || null;
    return !!(D && typeof D.查图鉴 === 'function');
  }

  /** 图鉴里所有英文原名（小写）——第一次用到时建，1518 条只扫一遍 */
  var 原名集 = null;

  /**
   * 「这段是不是一个真的种名」——**必须精确相等**。
   * 用 `查图鉴()` 不行：它是给人查的，做了宽松匹配，`Hakamo` 这种半截名
   * 也会命中 `Hakamo-o`，于是 `Hakamo-o` 被当成「Hakamo + 形态 o」拆开，
   * 拼出 `hakamo-o.gif`（404）。这里要的是「图鉴里正好有这一条」。
   */
  function 有这只(名) {
    var D = (根 && 根.宝可梦数据) || null;
    var 表 = D && D.图鉴;
    if (!表 || !表.length) return false;
    if (!原名集) {
      原名集 = {};
      for (var i = 0; i < 表.length; i++) {
        var g = 表[i] || {};
        if (文(g.原名)) 原名集[文(g.原名).toLowerCase()] = 1;
      }
    }
    return !!原名集[文(名).toLowerCase()];
  }

  function 文件名(原名) {
    /* **先抹扩展名再翻名字**：反过来的话 `皮卡丘.gif` 查不到图鉴（带后缀的名字不在册），
       原样退回来，后面按 id 清字符会把中文全抹掉，返回空串。 */
    var 净 = 文(原名).replace(/\.(gif|png|jpg|jpeg|webp)$/i, '');
    var 原 = 文(认名字(净));
    if (!原) return '';
    var 有表 = 有图鉴表();
    /* 缓存要带上「当时有没有图鉴」：`图标.js` 先载入，第一次调用可能早于
       `宝可梦数据.js` —— 那时按老规则算的结果不能一直留着。 */
    var 键 = (有表 ? 'Y|' : 'N|') + 原.toLowerCase();
    if (名缓存[键] != null) return 名缓存[键];

    var s = 去重音(原.replace(/\.(gif|png|jpg|jpeg|webp)$/i, ''));
    var 段 = s.split('-');
    var 出;

    if (!有表) {
      /* 没有图鉴：按段拼（老规则），`-Mega-X` 先并成一段，
         单字母形态再和 Mega/Gmax 粘起来（和上面那条例外同一个道理） */
      var 老段 = s.replace(/-Mega-([XY])$/i, '-Mega$1').split('-').map(词).filter(Boolean);
      if (老段.length >= 2 && /^(mega|gmax)$/.test(老段[老段.length - 1]) &&
          老段[老段.length - 2].length === 1) {
        老段.splice(老段.length - 2, 2, 老段[老段.length - 2] + 老段[老段.length - 1]);
      }
      出 = 老段.join('-');
    } else {
      /* 找最长的、图鉴里真有的前缀 = 种名 */
      var 切 = 0;
      for (var i = 段.length - 1; i >= 1; i--) {
        if (有这只(段.slice(0, i).join('-'))) { 切 = i; break }
      }
      var 基段 = 段.slice(0, 切), 形段 = 段.slice(切);
      /* `Meowstic-F-Mega` 是个例外：图鉴里有 `Meowstic-F`，所以上面会把
         种名定成 `meowstic-f`、形态定成 `mega` → `meowstic-f-mega`（404）。
         PS 那边 `F` 属于形态（`F-Mega` → `fmega`），所以「单字母的末段 +
         单独的 Mega/Gmax」要把这个字母挪进形态里。 */
      if (形段.length === 1 && /^(mega|gmax)$/i.test(形段[0]) &&
          基段.length >= 2 && 词(基段[基段.length - 1]).length === 1) {
        形段 = [基段[基段.length - 1]].concat(形段);
        基段 = 基段.slice(0, -1);
      }
      出 = 切
        ? (基段.map(词).filter(Boolean).join('-') + '-' + 词(形段.join('-')))
        : 词(s);
    }
    名缓存[键] = 出;
    return 出;
  }

  /** 宝可梦动图地址。闪光是另一套目录（文件名相同）。中文名/带后缀的都能直接传 */
  function 宝可梦图(原名, 闪光) {
    if (!开) return '';
    /* 先抹后缀、再翻名字 —— 反过来的话 `皮卡丘.gif` 会查不到图鉴（带后缀的名字不在册），
       原样退回来，最后拼成 `皮卡丘.gif`：中文名这一层又白做了。 */
    var 净 = 文(原名).replace(/\.(gif|png|jpg|jpeg|webp)$/i, '');
    var n = 文件名(认名字(净));
    if (!n) return '';
    return (闪光 ? 'https://play.pokemonshowdown.com/sprites/ani-shiny/'
                 : 'https://play.pokemonshowdown.com/sprites/ani/') + n + '.gif';
  }

  /** 蛋统一用 mystery-egg */
  function 蛋图() {
    return 开 ? 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/mystery-egg.png' : '';
  }

  /* ---------------- 二、道具 ---------------- */

  /**
   * 常用道具的中文名 → PokeAPI 文件名。
   *
   * **为什么只做这一小批**：587 件道具里 90% 是 `中文缺失: true`（数据里只有英文），
   * 而状态栏的背包只需要十几种常见货。做全量要一张 587 行的表，
   * 维护成本远大于收益 —— 作者要加，往这张表里加一行就行。
   */
  var 道具表 = {
    '伤药': 'potion',
    '好伤药': 'super-potion',
    '厉害伤药': 'hyper-potion',
    '全满药': 'max-potion',
    '全复药': 'full-restore',
    '解毒药': 'antidote',
    '解麻药': 'paralyze-heal',
    '解眠药': 'awakening',
    '解烧药': 'burn-heal',
    '解冻药': 'ice-heal',
    '万能药': 'full-heal',
    '活力块': 'revive',
    '活力碎片': 'revive',
    'PP单项小补剂': 'pp-up',
    'PP单项全补剂': 'pp-max',
    '神奇糖果': 'rare-candy',
    '不变之石': 'everstone',
    '讲究头带': 'choice-band',
    '讲究眼镜': 'choice-specs',
    '讲究围巾': 'choice-scarf',
    '剩饭': 'leftovers',
    '气势披带': 'focus-sash',
    '吃剩的东西': 'leftovers',
    '生命宝珠': 'life-orb',
    '突击背心': 'assault-vest',
    '进化奇石': 'eviolite',
    'mega石': 'mega-stone',
    '学习装置': 'exp-share',
    '幸运蛋': 'lucky-egg',
    '磁铁': 'magnet',
    '木炭': 'charcoal',
    '神秘水滴': 'mystic-water',
    '奇迹种子': 'miracle-seed',
    '锐利鸟嘴': 'sharp-beak',
    '银粉': 'silver-powder',
    '硬石头': 'hard-stone',
    '黑带': 'black-belt',
    '毒针': 'poison-barb',
    '柔软沙子': 'soft-sand',
    '弯曲的汤匙': 'twisted-spoon',
    '丝绸围巾': 'silk-scarf',
    '黑色眼镜': 'black-glasses',
    '金属膜': 'metal-coat',
    '龙之牙': 'dragon-fang',
    '达人带': 'expert-belt',
    '光之黏土': 'light-clay',
    '广角镜': 'wide-lens',
    '先制之爪': 'quick-claw',
    '王者之证': 'kings-rock',
    '剧毒宝珠': 'toxic-orb',
    '火焰宝珠': 'flame-orb',
    '气球': 'air-balloon',
    '红线': 'red-card'
  };

  /** 精灵球的文件名（PokeAPI 里都叫 xxx-ball） */
  var 球表 = {
    '精灵球': 'poke-ball',
    '超级球': 'great-ball',
    '高级球': 'ultra-ball',
    '大师球': 'master-ball',
    '先机球': 'quick-ball',
    '计时球': 'timer-ball',
    '重复球': 'repeat-ball',
    '捕网球': 'net-ball',
    '潜水球': 'dive-ball',
    '巢穴球': 'nest-ball',
    '黑暗球': 'dusk-ball',
    '治愈球': 'heal-ball',
    '梦境球': 'dream-ball',
    '甜蜜球': 'love-ball',
    '月亮球': 'moon-ball',
    '诱饵球': 'lure-ball',
    '等级球': 'level-ball',
    '速度球': 'fast-ball',
    '友友球': 'friend-ball',
    '沉重球': 'heavy-ball',
    '纪念球': 'premier-ball',
    '豪华球': 'luxury-ball'
  };

  function 道具图(名或文件名) {
    if (!开) return '';
    var s = 文(名或文件名);
    if (!s) return '';
    var f = 道具表[s] || 球表[s] || s;
    /* 作者可以直接写英文文件名（`potion.png` / `potion`） */
    f = f.replace(/\.png$/i, '');
    if (!/^[a-z0-9-]+$/.test(f)) return '';   /* 中文且不在表里 → 没图，别拼出 404 */
    return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/' + f + '.png';
  }

  /* ---------------- 三、特殊状态 ---------------- */

  var 状态图 = {
    '闪光': 'shiny-stars.png',
    '头目': 'alpha-icon.png',
    '霸主': 'alpha-icon.png',
    '极巨化': 'gigantamax-icon.png',
    '超极巨化': 'gigantamax-icon.png',
    'mega': 'mega-evolution-sigil-hires.png',
    'Mega': 'mega-evolution-sigil-hires.png',
    '太晶化': 'terastal.png'
  };

  function 状态图标(状态) {
    if (!开) return '';
    var f = 状态图[文(状态)];
    if (!f) return '';
    /* terastal.png 在另一个仓库（sora-64/DS-Pokemon-Editor） */
    if (f === 'terastal.png') {
      return 'https://raw.githubusercontent.com/sora-64/DS-Pokemon-Editor/main/Resources/terastal.png';
    }
    return 'https://raw.githubusercontent.com/msikma/pokesprite/master/misc/special-attribute/' + f;
  }

  /* ---------------- 四、占位（没图时用） ---------------- */

  /**
   * 没图时显示什么：取名字第一个字，配一个由名字决定的底色。
   * 为什么不显示破图图标：一排红叉比没有图更难看，而且看起来像坏了。
   */
  function 占位字(名) {
    var s = 文(名);
    return s ? s.slice(0, 1) : '?';
  }

  var 底色们 = ['#A8A878', '#6890F0', '#78C850', '#F8D030', '#F08030',
    '#A040A0', '#B8A038', '#705898', '#C03028', '#98D8D8'];

  /** 同一个名字永远同一个色（不随机 —— 随机会让同一只怪每轮换颜色） */
  function 占位色(名) {
    var s = 文(名), h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return 底色们[h % 底色们.length];
  }

  /* ---------------- 五、自检 ---------------- */

  function 校验() {
    var 出 = [], 见 = {};
    Object.keys(道具表).forEach(function (k) { 见[k] = 1 });
    Object.keys(球表).forEach(function (k) {
      if (见[k]) 出.push({ 级别: '黄', 码: '道具重名', 话: '「' + k + '」在道具表和球表里都有 —— 球表优先' });
    });
    ['potion', 'poke-ball', 'rare-candy'].forEach(function (f) {
      if (!/^[a-z0-9-]+$/.test(f)) 出.push({ 级别: '红', 码: '文件名不合法', 话: f });
    });
    return 出;
  }

  var API = {
    文件名: 文件名, 宝可梦图: 宝可梦图, 蛋图: 蛋图,
    道具图: 道具图, 状态图标: 状态图标,
    占位字: 占位字, 占位色: 占位色,
    道具表: 道具表, 球表: 球表,
    关掉: 关掉, 打开: 打开, 能用: 能用,
    校验: 校验
  };
  if (根) 根.图标 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
