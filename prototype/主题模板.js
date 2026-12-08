/* ============================================================
   主题模板.js · T-33 七模板注册表（2026-11-26）
   ------------------------------------------------------------
   这里只登记「是哪七套 / 各自管哪一页 / 作者怎么选 / 导出成什么」，
   **不画 UI、不写卡、不复制文件**。真源仍分别是：

     · 作者工作台外观：theme.js（本机偏好，不进卡）
     · 玩家界面样式：制作区.界面样式 → data-author-skin
     · 卡型主题：data-electheme（gal / xiuxian / generic / pokemon）
     · 美术：主题资产/场景/*.png（由 T-33 资产包复制进插件）

   固定七套（不增不减）：
     studio      作者主工作台  —— 固定给工作台用，不进玩家卡
     pokemon     宝可梦        —— 按战斗模组自动套 data-electheme=pokemon
     cultivation 修仙          —— 制作区.界面样式 = 修仙山水
     generic     通用          —— 制作区.界面样式 = 通用港口
     gal-rain    雨幕          —— Gal 卡，制作区.界面样式 = 雨幕
     gal-summer  夏纸          —— Gal 卡，制作区.界面样式 = 夏纸
     gal-snow    雪境          —— Gal 卡，制作区.界面样式 = 雪境

   默认无人：所有默认场景都不内置固定人物；作者立绘仍走
   媒体库 / 素材绑定，页面「素材」式本地选择不写回卡。
   ============================================================ */
(function () {
  'use strict';
  var 根 = typeof window !== 'undefined' ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 文(x) { return String(x == null ? '' : x).trim() }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)) } catch (e) { return x } }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }

  /* ------------------------------------------------------------
     七套登记
     · 卡型：这套模板能落在哪种卡上（normal / galgame）
     · 玩法：这套模板对应的玩法（pokemon / cultivation / generic）；
             空数组 = 不按玩法过滤
     · 皮肤：制作区.界面样式 的合法值；null = 固定模板，作者不选
     · 皮肤适用：哪些卡型可以在「玩家界面样式」下拉里看到它
     · 默认场景：主题资产/场景 下的默认场景文件（不内置固定人物）；null = 无默认底图
     · 进卡：是否进入玩家能导入的卡/前端
     ------------------------------------------------------------ */
  var 全部 = [
    {
      id: 'studio',
      名: '作者主工作台',
      范围: '作者工作台',
      设计: '01-文档/UI设计/前端模板-20261125/studio.html',
      页面: 'prototype/index.html',
      卡型: [], 玩法: [],
      皮肤: null, 皮肤适用: [],
      默认场景: 'rain-platform.webp', 场景名: '雨夜站台', 默认人物: false,
      进卡: false, 导出目标: '工作台', 导出字段: null, 自动: true,
      说明: '固定给作者主工作台；换背景 / 透明人物图 / 界面样式仍走现有媒体库与制作区。'
    },
    {
      id: 'pokemon',
      名: '宝可梦·原野回合确认台',
      范围: '玩家',
      设计: '01-文档/UI设计/前端模板-20261125/pokemon.html',
      页面: 'prototype/战斗页.js',
      卡型: ['normal'], 玩法: ['pokemon'],
      皮肤: null, 皮肤适用: [],
      默认场景: 'arena.webp', 场景名: '青草原野赛场', 默认人物: false,
      进卡: true, 导出目标: '总页 / 战斗页', 导出字段: 'data-electheme=pokemon', 自动: true,
      说明: '宝可梦卡按 CARDINFO.战斗模组.模式 自动套用，不走制作区下拉；不内置固定宝可梦。'
    },
    {
      id: 'cultivation',
      名: '修仙·剧情战斗同轴卷轴',
      范围: '玩家',
      设计: '01-文档/UI设计/前端模板-20261125/cultivation.html',
      页面: 'frontend/总页/index.html + galgame前端项目/页面/index.html + prototype/战斗页.js',
      卡型: ['normal', 'galgame'], 玩法: ['cultivation'],
      皮肤: '修仙山水', 皮肤适用: ['normal', 'galgame'],
      默认场景: 'mountains.webp', 场景名: '山居山水卷轴', 默认人物: false,
      进卡: true, 导出目标: '总页 / Gal', 导出字段: '制作区.界面样式', 自动: false,
      说明: '普通修仙逐条正文；Gal 修仙仍走 Gal 舞台。默认底图只是空景，立绘由作者媒体库提供。'
    },
    {
      id: 'generic',
      名: '通用·叙事舞台',
      范围: '玩家',
      设计: '01-文档/UI设计/前端模板-20261125/generic.html',
      页面: 'frontend/总页/index.html + galgame前端项目/页面/index.html + prototype/战斗页.js',
      卡型: ['normal', 'galgame'], 玩法: ['generic', '无战斗'],
      皮肤: '通用港口', 皮肤适用: ['normal', 'galgame'],
      默认场景: null, 场景名: '', 默认人物: false,
      进卡: true, 导出目标: '总页 / Gal', 导出字段: '制作区.界面样式', 自动: false,
      说明: '中性基线；不加强制舞台 / 队伍 / 四招 / 境界。没有默认底图，保持初始空白。'
    },
    {
      id: 'gal-rain',
      名: 'Gal·雨幕',
      范围: '玩家',
      设计: '01-文档/UI设计/前端模板-20261125/gal.html?t=rain',
      页面: 'galgame前端项目/页面/index.html',
      卡型: ['galgame'], 玩法: [],
      皮肤: '雨幕', 皮肤适用: ['galgame'],
      默认场景: 'rain-platform.webp', 场景名: '雨夜车站', 默认人物: false,
      进卡: true, 导出目标: 'Gal', 导出字段: '制作区.界面样式', 自动: false,
      说明: 'Gal 三套表示层之一；默认场景无人，人物由作者媒体库 / 透明立绘提供。'
    },
    {
      id: 'gal-summer',
      名: 'Gal·夏纸',
      范围: '玩家',
      设计: '01-文档/UI设计/前端模板-20261125/gal.html?t=summer',
      页面: 'galgame前端项目/页面/index.html',
      卡型: ['galgame'], 玩法: [],
      皮肤: '夏纸', 皮肤适用: ['galgame'],
      默认场景: 'summer-club.webp', 场景名: '海边社团', 默认人物: false,
      进卡: true, 导出目标: 'Gal', 导出字段: '制作区.界面样式', 自动: false,
      说明: 'Gal 三套表示层之一；默认场景无人，人物由作者媒体库 / 透明立绘提供。'
    },
    {
      id: 'gal-snow',
      名: 'Gal·雪境',
      范围: '玩家',
      设计: '01-文档/UI设计/前端模板-20261125/gal.html?t=snow',
      页面: 'galgame前端项目/页面/index.html',
      卡型: ['galgame'], 玩法: [],
      皮肤: '雪境', 皮肤适用: ['galgame'],
      默认场景: 'snow-shrine.webp', 场景名: '雪夜神社', 默认人物: false,
      进卡: true, 导出目标: 'Gal', 导出字段: '制作区.界面样式', 自动: false,
      说明: 'Gal 三套表示层之一；默认场景无人，人物由作者媒体库 / 透明立绘提供。'
    }
  ];

  function 全部模板() { return 深(全部) }

  /** 按 id / 名称 / 皮肤名取；找不到返回 null，不猜。 */
  function 取(键) {
    var k = 文(键);
    if (!k) return null;
    for (var i = 0; i < 全部.length; i++) {
      var t = 全部[i];
      if (t.id === k || t.名 === k || (t.皮肤 && t.皮肤 === k)) return 深(t);
    }
    return null;
  }

  function 按范围(范围) {
    var r = 文(范围);
    return 全部.filter(function (t) { return !r || t.范围 === r }).map(深);
  }

  /** 作者可选的玩家界面样式（含「随作品」）；顺序稳定。 */
  function 皮肤们() {
    var 出 = ['随作品'];
    全部.forEach(function (t) {
      if (t.皮肤 && 出.indexOf(t.皮肤) < 0) 出.push(t.皮肤);
    });
    return 出;
  }

  /** 某卡型可用的界面样式：普通卡只有修仙山水 / 通用港口；Gal 三套都可用。 */
  function 可用皮肤们(卡型) {
    var k = 文(卡型).toLowerCase();
    if (!k) return 皮肤们();
    var 出 = ['随作品'];
    全部.forEach(function (t) {
      if (!t.皮肤) return;
      if (是数组(t.皮肤适用) && t.皮肤适用.indexOf(k) >= 0 && 出.indexOf(t.皮肤) < 0) 出.push(t.皮肤);
    });
    return 出;
  }

  function 规整皮肤(值) {
    var s = 文(值);
    return 皮肤们().indexOf(s) >= 0 ? s : '随作品';
  }

  function 按皮肤(皮肤) {
    var s = 文(皮肤);
    if (!s || s === '随作品') return null;
    for (var i = 0; i < 全部.length; i++) {
      if (全部[i].皮肤 === s) return 深(全部[i]);
    }
    return null;
  }

  /** 登记条目 → 默认场景；没有默认底图返回 null。源路径在插件里由静态路由提供。 */
  function 条目默认场景(t) {
    if (!t || !t.默认场景) return null;
    return {
      模板: t.id,
      文件: t.默认场景,
      源: '主题资产/场景/' + t.默认场景,
      场景名: t.场景名,
      默认人物: false
    };
  }

  /** 皮肤 → 默认场景；没有默认底图返回 null。 */
  function 默认场景(皮肤) {
    return 条目默认场景(按皮肤(皮肤));
  }

  /** 模板 id → 默认场景。宝可梦没有作者皮肤，只能按模板 id / 真实模式取。 */
  function 默认场景按模板(id) {
    return 条目默认场景(取(id));
  }

  /** 登记条目 → 卡内主题描述。默认背景写成卡内相对路径 assets/主题/<文件>。 */
  function 条目主题信息(t) {
    if (!t) return null;
    var 场 = 条目默认场景(t);
    return {
      模板: t.id,
      名称: t.名,
      皮肤: t.皮肤,
      默认背景: 场 ? 'assets/主题/' + 场.文件 : null,
      场景名: 场 ? 场.场景名 : '',
      默认人物: false
    };
  }

  /** 导出用：皮肤 → 卡内主题描述。 */
  function 主题信息(皮肤) {
    return 条目主题信息(按皮肤(皮肤));
  }

  /** 导出用：模板 id → 卡内主题描述（pokemon / cultivation / generic 按真实模式取）。 */
  function 主题信息按模板(id) {
    return 条目主题信息(取(id));
  }

  function 工作台模板() { return 取('studio') }

  var API = {
    全部: 全部模板,
    取: 取,
    按范围: 按范围,
    皮肤们: 皮肤们,
    可用皮肤们: 可用皮肤们,
    规整皮肤: 规整皮肤,
    按皮肤: 按皮肤,
    默认场景: 默认场景,
    默认场景按模板: 默认场景按模板,
    主题信息: 主题信息,
    主题信息按模板: 主题信息按模板,
    工作台模板: 工作台模板,
    默认人物: false
  };
  try { if (根) 根.主题模板 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API } catch (e) {}
})();
