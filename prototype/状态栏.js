/* 状态栏.js · 洛托姆手机式面板（2026-10-21）
   ============================================================================
   视觉与交互参考 PiuPiuCard「宝可梦-战斗10.0」的常驻状态栏（酒馆卡）：
   日夜双主题 · 手机壳外框 · 可折叠分区 · 队伍卡（图标/血条/经验条/属性徽章）
   · 背包分类 · 附近宝可梦 · 人际关系。

   **我们改的是数据来源，不是外观。**
   那张卡让 AI 在正文末尾直接写：
       [训练家信息]
       金钱: 3000
       徽章: 0
       [/训练家信息]
   于是 AI 想给多少给多少 —— 玩家打赢一场，它顺手写「金钱: 99999」。

   我们这边：
     · **程序算，状态栏只是显示器**（`从战斗` / `从装配` 两个入口）
     · AI 输出里**只有一条占位符**，不含任何数字（`占位()`）
     · `解析()` 留着只为「读回作者手改的面板」，不是主路径

   两种输出：
     · `渲染(数据)`      → 完整 HTML 文档（酒馆正则替换用，能跑脚本）
     · `内嵌(数据)`      → 只有 body 内容 + style（制卡器内预览用）
   ============================================================================ */
(function () {
  var 根 = typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this);

  function 文(x) { return x == null ? '' : String(x).trim() }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺) }
  function 夹(v, 低, 高) { return v < 低 ? 低 : (v > 高 ? 高 : v) }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 转义(s) {
    return 文(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function 模(n) { return (根 && 根[n]) || null }

  /* 本页上一次写出去的那一整份面板。为什么要留一份：`写回` 每回合要「在旧面板上盖」，
     而页面里读变量的那一份（`页.账`）是异步刷的，来不及。见 `写变量` / `合面板`。 */
  var 上次 = null;

  /* ============================================================
     **模组背包：战斗里能用的东西**（2026-10-27）
     ------------------------------------------------------------
     数据契约（作者侧 / 引擎侧是同一份，**形状不许改**）：
       CARDINFO.战斗模组.背包 = [{ 名: '伤药', 数: 3 }]
       名 = 物品绑定表里那一行的「词条」，一字不差
       数 = 剩余份数（整数 ≥ 0）
     老卡没有这个键 = 空背包，行为一个字节都不变。

     **为什么每次渲染都现读、不缓存成静态文本**：
     引擎那边用掉一份就把 数 减 1、减到 0 整条移除。要是这里把
     「伤药 ×3」编译死进那段 HTML，玩家吃掉一颗，头上还写着 3 ——
     这种错不报错，只会让人以为「吃了没用」，然后再吃一颗。
     ============================================================ */
  function 整数(v) {
    var n = Number(v);
    if (!isFinite(n)) return 0;
    n = Math.floor(n);
    return n < 0 ? 0 : n;
  }

  /** 三种来源都收成 [{名, 数}]：契约数组 / 手写对象 `{伤药:3}` / 别的 → 空 */
  function 模组背包(源) {
    var 出 = [];
    function 收(名, 数) {
      var n = 文(名);
      if (!n) return;
      var 份 = 整数(数);
      var 已 = null;
      出.forEach(function (r) { if (r.名 === n) 已 = r });
      if (已) 已.数 += 份; else 出.push({ 名: n, 数: 份 });
    }
    if (是数组(源)) {
      源.forEach(function (x) {
        收(x && (x.名 != null ? x.名 : x.词条), x && (x.数 != null ? x.数 : x.份数));
      });
    } else if (源 && typeof 源 === 'object') {
      Object.keys(源).forEach(function (k) { 收(k, 源[k]) });
    }
    /* 份数 0 不占位置：引擎「减到 0 就移除」，万一没移除也不该写「伤药 ×0」 */
    return 出.filter(function (r) { return r.数 > 0 });
  }

  /**
   * 面板上的背包从哪来，顺序只有这一条：
   *   ① `面板.背包`（**数组**）—— 战斗页每回合递进来的，引擎算过的那一份
   *      空数组也算数：那是「真用光了」，不许回落到卡上那份
   *   ② `CARDINFO.战斗模组.背包` —— 卡上那份（制卡器预览 / 卡内常驻状态栏）
   * **现读，不缓存。**
   */
  function 取背包(面板) {
    var 源 = 面板 && 面板.背包;
    if (是数组(源)) return 模组背包(源);
    try {
      var C = 根 && 根.CARDINFO;
      if (C && C.战斗模组) return 模组背包(C.战斗模组.背包);
    } catch (e) { /* 没有 CARDINFO（玩家侧）就是空背包，不抛错 */ }
    return [];
  }

  /* 18 属性色（照抄那张卡，它就是官方的属性配色） */
  var 属性色 = {
    '一般': '#A8A878', '格斗': '#C03028', '飞行': '#A890F0', '毒': '#A040A0',
    '地面': '#E0C068', '岩石': '#B8A038', '虫': '#A8B820', '幽灵': '#705898',
    '钢': '#B8B8D0', '火': '#F08030', '水': '#6890F0', '草': '#78C850',
    '电': '#F8D030', '超能': '#F85888', '超能力': '#F85888', '冰': '#98D8D8',
    '龙': '#7038F8', '恶': '#705848', '妖精': '#EE99AC'
  };

  /* ============================================================
     一、数据模型
     ============================================================ */

  /** 空面板：第一次打开、或者还没开始战斗时用 */
  function 空白(选项) {
    var o = 选项 || {};
    return {
      theme: o.theme === 'night' ? 'night' : 'day',
      训练家: {
        名: 文(o.玩家名) || '训练家',
        金钱: 数(o.金钱, 3000),
        徽章: 数(o.徽章, 0),
        可命令等级: 数(o.可命令等级, 10),
        PP: null
      },
      /* ============================================================
         **身家 / 随身**（2026-10-30 · Q37）
         ------------------------------------------------------------
         只在调用方**真的给了钱 / 东西**时才有一行 —— 老卡什么都没给，
         两行都不画（「不显示空行」是验收条之一）。
         给的形状见 `钱档()` / `随身()`：灵石账 JSON、现金一个数、
         `[{名,数}]`、`{名:数}`、战利存档 `{加,失}` 都收。
         ============================================================ */
      身家: 钱档(o.灵石账 != null ? o.灵石账
        : (o.钱档 != null ? o.钱档 : (o.金钱 != null ? o.金钱 : null)), o.义),
      随身: 随身(o.随身 != null ? o.随身 : (o.背包 != null ? o.背包 : o.战利)),
      队伍: [],
      附近: [],
      背包: { 道具: {}, 精灵球: {}, 重要物品: {} },
      盒子: {},
      关系: [],
      标题: 文(o.标题) || '洛托姆手机'
    };
  }

  /**
   * 训练家那四格（名字 / 金钱 / 徽章 / 可命令等级）的形状归整。
   *
   * **故意不给默认值**：缺一个就给 0 / 空串，和以前 `数(undefined)` 的结果
   * 逐字节相同 —— 老卡不该因为这一版多出「₽0」「Lv.0」以外的东西。
   * 真正的初值在 `训练家变量()`（造卡时写进卡里），这里只负责形状。
   */
  function 训练家们(源) {
    var s = (源 && typeof 源 === 'object') ? 源 : {};
    return {
      名: 文(s.名),
      金钱: 数(s.金钱, 0),
      徽章: 数(s.徽章, 0),
      可命令等级: 数(s.可命令等级, 0),
      PP: s.PP == null ? null : 数(s.PP)
    };
  }

  /**
   * 面板上那一行特性名。**唯一出口是 `战斗模块.特性条(档)`**（2026-11-02）。
   *
   * 为什么不能写 `u.特性.名`：`u.特性` 是 `单位档案.特性槽()` 产出的**数组**
   * （`{序,键,名,原名,标}`），数组没有 `.名` —— 取出来恒 `undefined`，
   * 于是 `一只卡()` 里那个 `if (p.特性)` 永远不成立，**整行特性根本不渲染**，
   * 而且一句错都不报（作者只会觉得「我填了特性，面板上怎么没有」）。
   *
   * `特性条(档)` 比「按槽号取数组元素」多两件事：多认 `档.特性生效`
   * （作者显式指定的那一槽，优先级最高）、自带越界回落。
   * 所以**特性名只许走 `特性条(档)`，谁再写 `档.特性[选中-1]` 就是第三个口径**。
   *
   * `兜底` 只收**不是槽数组**的老形状：一整行名字（字符串），或 `{名}` 这样的单体对象。
   * 数组一律不在这里挑槽 —— 挑槽就是第二个口径。
   */
  function 特性名(档, 兜底) {
    var B = 模('战斗模块');
    var 条 = (B && typeof B.特性条 === 'function') ? B.特性条(档) : null;
    if (条 && 文(条.名)) return 文(条.名);
    if (typeof 兜底 === 'string') return 文(兜底);
    if (兜底 && typeof 兜底 === 'object' && !是数组(兜底)) return 文(兜底.名);
    return '';
  }

  /**
   * 从**装配结果**生成面板（`数据装配.装()` 的返回）。
   * 这是「作者在制卡器里预览」的路径 —— 不涉及战斗状态。
   */
  function 从装配(装好, 选项) {
    var o = 选项 || {}, r = 装好 || {};
    var 面板 = 空白(o);
    var 队 = 是数组(r.队伍) ? r.队伍 : [];
    面板.队伍 = 队.map(function (u) {
      var 图 = u.图鉴 || {};
      var 级 = 数(u.等级, 5);
      var 六 = u.六维 || {};
      var 最大 = 数(六.生命, 100);
      return {
        名: 文(u.名) || 文(图.名) || '？',
        英文名: 文(图.原名),
        等级: 级,
        性别: 文(u.性别) || '',
        闪光: u.闪光 === true,
        HP: [最大, 最大],           /* 非战斗时按满血显示 —— 假血条比空血条更误导 */
        经验: [数(u.经验, 0), 数(u.经验到下一级, 100)],
        属性: (是数组(图.类型) ? 图.类型 : (图.类型 ? [图.类型] : [])).slice(0, 2),
        技能: (是数组(u.招式) ? u.招式 : []).map(function (m) { return 文(m && m.名 ? m.名 : m) }).slice(0, 12),
        性格: 文(u.性格 && u.性格.名),
        /* 装配出来的 `u.特性` 是**数组**（`单位档案.特性槽` 的产物），
           所以走 `特性名()` 这个唯一出口，不在这里点 `.名`。 */
        特性: 特性名(u.档 || u, u.特性),
        道具: 文(u.携带 && u.携带.名),
        亲密: 数(u.亲密, 70),
        状态: []
      };
    });
    if (r.玩家) {
      面板.训练家.名 = 文(r.玩家.名) || 面板.训练家.名;
      面板.训练家.徽章 = 数(r.玩家.徽章, 面板.训练家.徽章);
    }
    return 面板;
  }

  /**
   * 从**战斗状态**生成面板（`战斗模块.建()` / `行动().态`）。
   * 这是「打起来之后」的路径：血量、状态、等级都是程序算出来的真值。
   *
   * ⚠ 战斗态里只有敌我两个「单位」，没有「队伍六只」——
   *   所以这里只填「在场那一只」+ 训练家信息，队伍其余位置留给 `从装配` 的结果补齐。
   */
  function 从战斗(态, 选项) {
    var o = 选项 || {};
    var 面板 = o.面板 ? o.面板 : 空白(o);
    if (!态) return 面板;

    function 一只(u, 前缀) {
      if (!u) return null;
      var 图 = (u.档 && u.档.图鉴) || {};
      var 英文 = 文(图.原名) || 文(u.原名);
      var 属性 = 是数组(图.类型) ? 图.类型.slice(0, 2)
        : (图.类型 ? [图.类型] : (u.元素 ? [].concat(u.元素) : []));
      var 状 = [];
      try {
        var Z = 模('状态');
        if (Z && Z.描述全 && u.状态表) 状 = [Z.描述全(u, { 表: 态.状态表 })].filter(Boolean);
      } catch (e) { 状 = []; }
      return {
        名: 文(u.名) || 前缀,
        英文名: 英文,
        /* **等级在读 `档` 里**（2026-10-26 实测）：`态.我` 上没有 `等级`，
           它在 `态.我.档.等级`。只读 `u.等级` 的话面板永远显示 Lv.50 ——
           写卡时明明填了 60 级，打起来面板写「Lv.50」，而且不报错。 */
        等级: 数(u.等级 != null ? u.等级 : (u.档 && u.档.等级), 50),
        性别: 文(u.性别),
        闪光: u.闪光 === true,
        HP: [Math.max(0, 数(u.当前生命)), Math.max(1, 数(u.最大生命))],
        经验: (function(){var d=u.档 || u,G=模('经验成长');if(!d.个体ID || typeof d.经验!=='number' || !G || !G.升级到)return null;var Y=模('养成值'),top=Y && Y.等级上限 ? Y.等级上限({}).主角上限 : 100;var q=G.升级到(d.经验,Number(d.等级)||1,{上限:top});return q.满级?[1,1]:[Math.max(0,d.经验-q.本级门槛),Math.max(1,q.下一门槛-q.本级门槛)];})(),
        属性: 属性,
        技能: [],
        性格: '', 特性: 特性名(u.档 || u, u.特性), 道具: '',
        亲密: 0,
        状态: 状,
        在场: true
      };
    }

    面板.我 = 一只(态.我, '我方');
    面板.敌 = 一只(态.敌, '敌方');
    面板.回合 = 数(态.刚结束回合 != null ? 态.刚结束回合 : 态.回合, 0);
    面板.结束 = 文(态.结果档) || 文(态.结束) || '';
    if (面板.敌) 面板.敌.在场 = true;
    return 面板;
  }

  /* ============================================================
     二、渲染
     ============================================================ */

  var 样式 = [
    ':root{--f:\'DotGothic16\',ui-monospace,monospace;',
    '--day-bg:#E0F0E8;--day-win:#90C8D8;--day-bd:#407888;--day-hd:#50A8B8;',
    '--day-tx:#333;--day-tx2:#555;--day-exp:#88C8F8;--day-box:#D0E0E8;--day-boxbd:#70A0B0;',
    '--night-bg:#1A202C;--night-win:#2D3748;--night-bd:#4A5568;--night-hd:#1A365D;',
    '--night-tx:#E2E8F0;--night-tx2:#A0AEC0;--night-exp:#5A9BD5;--night-box:#2D3748;--night-boxbd:#4A5568;',
    '--hp-h:#32CD32;--hp-m:#FFD700;--hp-l:#FF4500}',
    '.psb{font-family:var(--f);width:100%;max-width:450px;margin:10px auto;border-radius:8px;',
    'padding:5px;image-rendering:pixelated;box-sizing:border-box;transition:background-color .3s}',
    '.psb.day{background:var(--day-bg);color:var(--day-tx)}',
    '.psb.night{background:var(--night-bg);color:var(--night-tx)}',
    '.psb *{box-sizing:border-box}',
    '.psb .top{display:flex;justify-content:space-between;align-items:center;padding:0 4px 8px}',
    '.psb .tog{cursor:pointer;font-size:1rem;padding:3px 10px;border-radius:6px;border:2px solid;user-select:none}',
    '.psb.day .tog{background:var(--day-win);border-color:var(--day-bd)}',
    '.psb.night .tog{background:var(--night-win);border-color:var(--night-bd);color:var(--night-tx)}',
    '.psb .win{border:4px solid;border-radius:6px;margin-bottom:10px;overflow:hidden;transition:all .3s}',
    '.psb.day .win{background:var(--day-win);border-color:var(--day-bd)}',
    '.psb.night .win{background:var(--night-win);border-color:var(--night-bd)}',
    '.psb .hd{padding:4px 10px;font-weight:bold;font-size:1.05rem;border-bottom:3px solid;',
    'display:flex;justify-content:space-between;align-items:center;cursor:pointer;user-select:none}',
    '.psb.day .hd{background:var(--day-hd);border-color:var(--day-bd);color:#fff}',
    '.psb.night .hd{background:var(--night-hd);border-color:var(--night-bd);color:var(--night-tx)}',
    '.psb .win.coll .hd{border-bottom-width:0}',
    '.psb .win.coll .bd{max-height:0;padding-top:0;padding-bottom:0}',
    '.psb .bd{padding:8px;max-height:2000px;overflow:hidden;transition:max-height .3s,padding .2s}',
    '.psb .arrow{font-size:.9rem;transition:transform .3s}',
    '.psb .win.coll .arrow{transform:rotate(-90deg)}',
    '.psb .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;padding:2px}',
    '.psb .it{display:flex;justify-content:space-between;font-size:.88rem}',
    '.psb .it b{font-weight:bold}',
    '.psb .pk{display:flex;align-items:flex-start;margin-bottom:10px}',
    '.psb .ico{width:68px;height:68px;margin-right:8px;flex:0 0 68px;background-repeat:no-repeat;',
    'background-position:center;background-size:contain;border-radius:6px;display:flex;',
    'align-items:center;justify-content:center;font-size:1.6rem;color:#fff;text-shadow:1px 1px 2px #0008}',
    '.psb .info{flex:1;min-width:0}',
    '.psb .nl{display:flex;justify-content:space-between;font-weight:bold;margin-bottom:4px;flex-wrap:wrap;gap:5px}',
    '.psb .m{color:#6890F0;font-weight:bold;margin-left:3px}',
    '.psb .f{color:#F85888;font-weight:bold;margin-left:3px}',
    '.psb .hpbg{background:#0005;border-radius:5px;height:12px;padding:2px;border:1px solid #0006}',
    '.psb .hpfg{height:100%;border-radius:3px;transition:width .5s}',
    '.psb .expbg{background:#0005;border-radius:5px;height:8px;padding:1px;border:1px solid #0006;margin-top:4px}',
    '.psb .expfg{height:100%;border-radius:2px;transition:width .5s}',
    '.psb.day .expfg{background:var(--day-exp)}',
    '.psb.night .expfg{background:var(--night-exp)}',
    '.psb .tys{display:flex;gap:5px;margin-top:5px;flex-wrap:wrap}',
    '.psb .tb{color:#fff;padding:1px 8px;border-radius:10px;font-size:.75rem;',
    'text-shadow:1px 1px 1px #0008;border:1px solid #0003}',
    '.psb .mv{font-size:.78rem;margin-top:5px;line-height:1.4;opacity:.85}',
    '.psb .dt{font-size:.78rem;margin-top:5px;line-height:1.5;border-top:1px dashed #8886;padding-top:4px;opacity:.85}',
    '.psb .dt div{display:flex;justify-content:space-between}',
    '.psb .st{display:inline-block;font-size:.7rem;padding:0 6px;border-radius:8px;background:#00000030;margin-left:4px}',
    '.psb .bag h4{margin:6px 0 3px;font-size:.85rem;opacity:.8}',
    '.psb .bag ul{list-style:none;margin:0;padding:0}',
    '.psb .bag li{display:flex;justify-content:space-between;align-items:center;font-size:.85rem;padding:2px 0}',
    '.psb .bag .ii{display:flex;align-items:center;gap:6px}',
    '.psb .bag .im{width:26px;height:26px;background-repeat:no-repeat;background-position:center;',
    'background-size:contain;border-radius:4px}',
    '.psb .rel li{display:flex;justify-content:space-between;font-size:.85rem;padding:3px 2px;border-bottom:1px solid #8883}',
    '.psb .rel li:last-child{border-bottom:none}',
    '.psb .empty{font-size:.8rem;opacity:.6;padding:4px 0}',
    /* 身家 / 随身 两行（Q37）：整行宽，一个「什么 ×几」一个小块 */
    '.psb .ln{display:flex;gap:6px;align-items:baseline;font-size:.85rem;padding:4px 2px;',
    'border-top:1px dashed #8886;flex-wrap:wrap;line-height:1.5}',
    '.psb .ln b{flex:0 0 auto;opacity:.85;margin-right:2px}',
    '.psb .ln .w{background:#00000018;border-radius:8px;padding:0 6px;margin:0 4px 2px 0;white-space:nowrap}',
    '.psb .ln .wq{opacity:.65}',
    '.psb .row{display:flex;gap:8px;margin-bottom:8px}',
    '.psb .row .win{flex:1;margin-bottom:0}',
    '@media(max-width:400px){.psb .grid{grid-template-columns:1fr;gap:4px}}'
  ].join('');

  function 属性徽章(属性们) {
    return (属性们 || []).map(function (t) {
      var c = 属性色[文(t)] || '#888';
      return '<span class="tb" style="background:' + c + '">' + 转义(t) + '</span>';
    }).join('');
  }

  function 血条(hp) {
    var 当 = 数(hp && hp[0]), 最 = Math.max(1, 数(hp && hp[1], 1));
    var 百 = 夹(当 / 最 * 100, 0, 100);
    var 色 = 百 < 20 ? 'var(--hp-l)' : (百 < 50 ? 'var(--hp-m)' : 'var(--hp-h)');
    var 已倒 = 当 <= 0;
    return '<div class="hpbg"><div class="hpfg" style="width:' + 百.toFixed(1) + '%;background:' +
      (已倒 ? '#555' : 色) + '"></div></div>';
  }

  function 经验条(经验) {
    var 当 = 数(经验 && 经验[0]), 总 = Math.max(1, 数(经验 && 经验[1], 100));
    var 百 = 夹(当 / 总 * 100, 0, 100);
    return '<div class="expbg"><div class="expfg" style="width:' + 百.toFixed(1) + '%"></div></div>';
  }

  /** 图标位：先保留首字与底色，仅加载成功的图片覆盖占位。 */
  function 图标位(名, 英文名, 闪光, 尺寸) {
    var G = 模('图标');
    var url = G ? G.宝可梦图(英文名, 闪光) : '';
    var w = 尺寸 || 68;
    var 色 = G ? G.占位色(名) : '#888';
    var 字 = G ? G.占位字(名) : '?';
    var 占位 = '<span>' + 转义(字) + '</span>';
    var 图片 = url ? '<img alt="" src="' + 转义(url) + '" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:none" onload="this.style.display=\'block\';this.previousElementSibling.style.visibility=\'hidden\';this.parentNode.style.background=\'transparent\'" onerror="this.remove()">' : '';
    return '<div class="ico" style="position:relative;width:' + w + 'px;height:' + w + 'px;flex:0 0 ' + w +
      'px;background:' + 色 + '">' + 占位 + 图片 + '</div>';
  }

  function 一只卡(p) {
    if (!p) return '';
    var 名 = 转义(p.名);
    var 性 = p.性别 === '♂' ? '<span class="m">♂</span>' : (p.性别 === '♀' ? '<span class="f">♀</span>' : '');
    var 闪 = p.闪光 ? '<span class="st">✦闪光</span>' : '';
    var 态 = (p.状态 || []).map(function (s) { return '<span class="st">' + 转义(s) + '</span>' }).join('');
    var 段 = [];
    段.push('<div class="pk">' + 图标位(p.名, p.英文名, p.闪光));
    段.push('<div class="info"><div class="nl"><span>' + 名 + 性 + 闪 + 态 + '</span><span>Lv.' + 数(p.等级) + '</span></div>');
    段.push(血条(p.HP));
    if (p.经验 && 数(p.经验[0]) >= 0 && 数(p.经验[1]) > 0) 段.push(经验条(p.经验));
    var 徽 = 属性徽章(p.属性);
    if (徽) 段.push('<div class="tys">' + 徽 + '</div>');
    if ((p.技能 || []).length) 段.push('<div class="mv"><b>技能:</b> ' + 转义(p.技能.join(' / ')) + '</div>');
    var 详 = [];
    if (p.性格) 详.push('<div><b>性格</b><span>' + 转义(p.性格) + '</span></div>');
    if (p.特性) 详.push('<div><b>特性</b><span>' + 转义(p.特性) + '</span></div>');
    if (p.道具) 详.push('<div><b>道具</b><span>' + 转义(p.道具) + '</span></div>');
    if (数(p.亲密) > 0) 详.push('<div><b>亲密</b><span>' + 数(p.亲密) + '</span></div>');
    if (详.length) 段.push('<div class="dt">' + 详.join('') + '</div>');
    段.push('</div></div>');
    return 段.join('');
  }

  function 背包块(面板, 物资) {
    var G = 模('图标');
    var 出 = [];
    /* ============================================================
       **① 战斗模组的「物资」放最前**（2026-10-27）
       ------------------------------------------------------------
       这些是**会用掉**的东西（伤药 ×3 · 飞镖 ×2），每打一场就可能变；
       下面那三个分类是老卡的静态道具表（精灵球 / 重要物品），基本不变。
       把会变的放最前：玩家点开面板就是想看「我还剩几份」。

       写法是 `伤药 ×3` **一整串**，不拆成「名字在左、数字在右」——
       拆开以后小屏上数字会飘到右边很远，反而要去找。
       ============================================================ */
    var 料 = 是数组(物资) ? 物资 : [];
    if (料.length) {
      出.push('<h4>物资</h4><ul>');
      料.forEach(function (r) {
        var url = G ? G.道具图(r.名) : '';
        var 图 = url ? '<div class="im" style="background-image:url(\'' + 转义(url) + '\')"></div>'
          : '<div class="im" style="background:' + (G ? G.占位色(r.名) : '#888') + '"></div>';
        出.push('<li><div class="ii">' + 图 + '<span>' + 转义(r.名) + ' ×' + 整数(r.数) + '</span></div></li>');
      });
      出.push('</ul>');
    }
    var 分类 = [['道具', 面板.背包 && 面板.背包.道具], ['精灵球', 面板.背包 && 面板.背包.精灵球], ['重要物品', 面板.背包 && 面板.背包.重要物品]];
    分类.forEach(function (对) {
      var 名 = 对[0], 表 = 对[1] || {};
      var 键 = Object.keys(表);
      if (!键.length) return;
      出.push('<h4>' + 名 + '</h4><ul>');
      键.forEach(function (k) {
        var url = G ? G.道具图(k) : '';
        var 图 = url ? '<div class="im" style="background-image:url(\'' + 转义(url) + '\')"></div>'
          : '<div class="im" style="background:' + (G ? G.占位色(k) : '#888') + '"></div>';
        出.push('<li><div class="ii">' + 图 + '<span>' + 转义(k) + '</span></div><span>x' + 转义(表[k]) + '</span></li>');
      });
      出.push('</ul>');
    });
    return 出.join('');
  }

  function 窗口(标题, 内容, 折叠) {
    return '<div class="win' + (折叠 ? ' coll' : '') + '">' +
      '<div class="hd" onclick="this.parentNode.classList.toggle(\'coll\')">' +
      '<span>' + 转义(标题) + '</span><span class="arrow">▼</span></div>' +
      '<div class="bd">' + (内容 || '<div class="empty">（空）</div>') + '</div></div>';
  }

  /** 只要 body 内容（不含 html/head/style 之外的框架） */
  function 内嵌(面板) {
    var p = 面板 || 空白();
    var t = p.theme === 'night' ? 'night' : 'day';
    var 出 = ['<div class="psb ' + t + '">'];
    出.push('<div class="top"><span>' + 转义(p.标题 || '洛托姆手机') + '</span>' +
      '<span class="tog" onclick="var b=this.closest(\'.psb\');b.classList.toggle(\'day\');' +
      'b.classList.toggle(\'night\');this.textContent=b.classList.contains(\'night\')?\'☀ 白天\':\'🌙 夜晚\'">' +
      (t === 'night' ? '☀ 白天' : '🌙 夜晚') + '</span></div>');

    /* 战斗中：敌我在场，横排两张卡 */
    if (p.我 || p.敌) {
      var 行 = [];
      if (p.我) 行.push('<div class="win"><div class="hd"><span>我方</span><span></span></div><div class="bd">' + 一只卡(p.我) + '</div></div>');
      if (p.敌) 行.push('<div class="win"><div class="hd"><span>敌方</span><span></span></div><div class="bd">' + 一只卡(p.敌) + '</div></div>');
      出.push('<div class="row">' + 行.join('') + '</div>');
      if (p.回合) 出.push('<div class="win"><div class="bd" style="text-align:center;font-size:.85rem">' +
        '第 ' + 数(p.回合) + ' 回合' + (p.结束 ? (' · ' + 转义(p.结束)) : '') + '</div></div>');
    }

    /* 训练家 */
    var T = 训练家们(p.训练家);
    /* 身家 / 随身（Q37）：**钱按档、东西按件**。取不到就是空，两行都不画。 */
    var 钱 = 是数组(p.身家) ? p.身家 : [];
    if (!钱.length) 钱 = 钱档(卡上钱源());
    var 物 = 是数组(p.随身) ? p.随身 : 卡上随身();
    var 格 = [['名字', 转义(T.名)]];
    /* 有「身家」这一行时，「金钱」那一格让位 —— 同一笔钱不画两遍。
       老卡（没传钱）走的还是原来那一格，一个字节都没动。 */
    if (!钱.length) 格.push(['金钱', '₽' + 数(T.金钱)]);
    格.push(['徽章', 数(T.徽章) + ' 枚']);
    格.push(['可命令', 'Lv.' + 数(T.可命令等级)]);
    if (T.PP != null) 格.push(['PP', 数(T.PP)]);
    出.push(窗口('训练家信息', '<div class="grid">' + 格.map(function (x) {
      return '<div class="it"><b>' + x[0] + '</b><span>' + x[1] + '</span></div>';
    }).join('') + '</div>' +
      钱物行('身家', 钱.map(钱片)) + 钱物行('随身', 随身片(物))));

    /* 队伍 */
    var 队 = (p.队伍 || []).map(一只卡).join('');
    出.push(窗口('当前队伍', 队));

    /* 附近 */
    var 近 = (p.附近 || []).map(function (n) {
      var 标 = 图标位(n.名, n.英文名, n.状态 === '闪光', 40);
      return '<div class="pk">' + 标 + '<div class="info"><div class="nl"><span>' +
        转义(n.名) + (n.数量 > 1 ? ' ×' + 数(n.数量) : '') +
        (n.状态 && n.状态 !== '普通' ? '<span class="st">' + 转义(n.状态) + '</span>' : '') +
        '</span></div></div></div>';
    }).join('');
    if (近 || true) 出.push(窗口('附近宝可梦', 近));

    /* 背包：**空就整块不画**（2026-10-27）——
       不占地方，也不刷「背包（空）」这种噪音。物资每次现读，见 `取背包()`。 */
    var 包 = 背包块(p, 取背包(p));
    if (包) 出.push(窗口('背包', 包));

    /* 盒子 */
    var 盒键 = Object.keys(p.盒子 || {});
    if (盒键.length) {
      var 盒 = 盒键.map(function (k) {
        return '<h4>盒子 ' + 转义(k) + '</h4>' + (p.盒子[k] || []).map(function (x) {
          return '<div class="pk">' + 图标位(x.名, x.英文名, x.闪光, 40) +
            '<div class="info"><div class="nl"><span>' + 转义(x.名) + '</span><span>Lv.' + 数(x.等级) + '</span></div>' +
            '<div class="tys">' + 属性徽章(x.属性) + '</div></div></div>';
        }).join('');
      }).join('');
      出.push(窗口('宝可梦盒子', 盒));
    }

    /* 关系 */
    var 关 = (p.关系 || []).map(function (r) {
      return '<li><span>' + 转义(r.名) + '</span><span>' + 数(r.好感) + '</span></li>';
    }).join('');
    出.push(窗口('人际关系', 关 ? '<ul class="rel" style="list-style:none;margin:0;padding:0">' + 关 + '</ul>' : ''));

    出.push('</div>');
    return 出.join('');
  }

  /** 完整 HTML 文档（酒馆正则替换用） */
  function 渲染(面板) {
    return '<!DOCTYPE html>\n<html><head><meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1.0">' +
      '<link rel="preconnect" href="https://fonts.googleapis.com">' +
      '<link href="https://fonts.googleapis.com/css2?family=DotGothic16&display=swap" rel="stylesheet">' +
      '<style>html,body{margin:0;padding:0;background:transparent}' + 样式 + '</style></head><body>' +
      内嵌(面板) + '</body></html>';
  }

  /* ============================================================
     三、AI 侧：只一条占位符
     ============================================================ */

  /**
   * 给 AI 的占位符 —— **不含任何数字**。
   *
   * 那张卡让 AI 每次输出整块 INI（约 600 token，且数字由它编）。
   * 我们只要它写这一行，正文里位置对了就行，渲染时整段替换成面板。
   *
   * 为什么还要占位符：替换需要锚点。没有锚点，正则不知道该把面板插在哪。
   */
  function 占位(选项) {
    var o = 选项 || {};
    var 标签 = 文(o.标签) || '宝可梦状态栏';
    return '[' + 标签 + '_始][' + 标签 + '_末]';
  }

  /** 酒馆正则用的 find 串（跟 `占位()` 配套） */
  function 正则(选项) {
    var o = 选项 || {};
    var 标签 = 文(o.标签) || '宝可梦状态栏';
    return '/' + '\\[' + 标签 + '_始\\][\\s\\S]*?\\[' + 标签 + '_末\\]' + '/g';
  }

  /* ============================================================
     四、解析（兼容那张卡的老格式）
     ============================================================ */

  /**
   * 把 `[块名] key: value [/块名]` 解析成对象。
   *
   * **保留它是为了兼容**：作者可能从那张卡搬过来一段现成的状态栏，
   * 或者玩家手上已经有老存档。主路径仍然是程序生成，不走这里。
   */
  function 解析INI(文本) {
    var s = 文(文本), 出 = {};
    var re = /\[([^\]]+)\]([\s\S]*?)\[\/\1\]/g, m;
    while ((m = re.exec(s))) {
      var 块 = 文(m[1]), 体 = m[2];
      if (块 === '宝可梦状态栏_始' || 块 === '宝可梦状态栏_末') continue;
      var 项 = {};
      体.split('\n').forEach(function (行) {
        var t = 行.trim();
        if (!t || t.indexOf('//') === 0) return;
        var i = t.indexOf(':');
        if (i <= 0) return;
        项[文(t.slice(0, i))] = 文(t.slice(i + 1));
      });
      出[块] = 项;
    }
    return 出;
  }

  /** 老格式的 INI → 我们的数据模型（能读多少读多少，读不出的用默认） */
  function 从INI(文本, 选项) {
    var o = 选项 || {};
    var 块 = 解析INI(文本);
    var 面板 = 空白(o);

    var cfg = 块['config'] || {};
    if (文(cfg.theme) === 'night') 面板.theme = 'night';

    var T = 块['训练家信息'] || {};
    if (T['名字']) 面板.训练家.名 = T['名字'];
    if (T['金钱'] != null) 面板.训练家.金钱 = 数(String(T['金钱']).split('|')[0].replace(/[^\d.-]/g, ''));
    /* 老格式里真有「金钱」这一行 → 身家那一行也跟着出来（Q37；
       没这一行就不画，免得凭空写一个 ₽3000） */
    if (T['金钱'] != null) 面板.身家 = 钱档(面板.训练家.金钱);
    if (T['徽章'] != null) 面板.训练家.徽章 = 数(String(T['徽章']).replace(/[^\d.-]/g, ''));
    if (T['可命令等级'] != null) 面板.训练家.可命令等级 = 数(String(T['可命令等级']).replace(/[^\d.-]/g, ''));

    var 队 = 块['队伍状态'] || {};
    for (var i = 1; i <= 6; i++) {
      var 名 = 文(队['队伍' + i + '_名字']);
      if (!名 || 名 === '空') continue;
      var hp = 文(队['队伍' + i + '_HP']).split('/');
      面板.队伍.push({
        名: 名, 英文名: 文(队['队伍' + i + '_图标']).replace(/\.gif$/i, ''),
        等级: 数(队['队伍' + i + '_等级'], 5),
        性别: 文(队['队伍' + i + '_性别']),
        闪光: 文(队['队伍' + i + '_是否闪光']) === '是',
        HP: [数(hp[0], 1), 数(hp[1], 1)],
        经验: (function () { var e = 文(队['队伍' + i + '_经验']).split('/'); return [数(e[0]), 数(e[1], 100)] })(),
        属性: [文(队['队伍' + i + '_属性1']), 文(队['队伍' + i + '_属性2'])].filter(function (x) { return x && x !== '无' }),
        技能: 文(队['队伍' + i + '_技能']).replace(/"/g, '').split(/[,，]/).map(文).filter(Boolean),
        性格: 文(队['队伍' + i + '_性格']), 特性: 文(队['队伍' + i + '_特性']),
        道具: 文(队['队伍' + i + '_携带道具']), 亲密: 数(队['队伍' + i + '_亲密度']),
        状态: []
      });
    }

    var 非宝可梦包 = !!(根 && 根.__已打包战斗模式);
    var 近 = (!非宝可梦包 && 块['附近宝可梦']) || {};
    for (var j = 1; j <= 8; j++) {
      var n = 文(近['附近' + j + '_名字']);
      if (!n) continue;
      面板.附近.push({
        名: n, 英文名: 文(近['附近' + j + '_图标']).replace(/\.gif$/i, ''),
        数量: 数(近['附近' + j + '_数量'], 1),
        状态: 文(近['附近' + j + '_状态']) || '普通'
      });
    }

    [['道具', '背包_道具'], ['精灵球', '背包_精灵球'], ['重要物品', '背包_重要物品']].forEach(function (对) {
      if (非宝可梦包 && 对[0] === '精灵球') return;
      var 块体 = 块[对[1]] || {};
      Object.keys(块体).forEach(function (k) {
        if (!k) return;
        var v = 文(块体[k]).split(',')[0].trim();
        面板.背包[对[0]][k] = 数(v.replace(/[^\d]/g, ''), 1);
      });
    });

    var 关 = 块['人际关系'] || {};
    Object.keys(关).forEach(function (k) {
      if (!k) return;
      面板.关系.push({ 名: k, 好感: 数(文(关[k]).replace(/[^\d.-]/g, '')) });
    });

    return 面板;
  }

  /* ============================================================
     五、自检
     ============================================================ */

  function 校验(面板) {
    var 出 = [], p = 面板 || {};
    if (!p.训练家 || !文(p.训练家.名)) 出.push({ 级别: '黄', 码: '没训练家名', 话: '面板上「名字」是空的', 修: '填 训练家.名' });
    (p.队伍 || []).forEach(function (u, i) {
      if (!文(u.名)) 出.push({ 级别: '红', 码: '队伍空名', 话: '第 ' + (i + 1) + ' 只在队伍里但没有名字' });
      if (!u.HP || u.HP.length < 2) 出.push({ 级别: '黄', 码: '没血量', 话: (u.名 || ('第' + (i + 1) + '只')) + ' 没有 HP，血条会显示空' });
      else if (数(u.HP[0]) > 数(u.HP[1])) 出.push({ 级别: '红', 码: '血超上限', 话: (u.名 || '') + ' 当前 ' + u.HP[0] + ' > 最大 ' + u.HP[1] });
    });
    if ((p.队伍 || []).length > 6) 出.push({ 级别: '黄', 码: '队伍超 6', 话: '队伍有 ' + p.队伍.length + ' 只 —— 面板只显示 6 只' });
    return 出;
  }

  /* ============================================================
     六、进卡：让面板在**玩家那边**真的显示出来
     ------------------------------------------------------------
     以前只有 `占位()` 一句 `[宝可梦状态栏_始][宝可梦状态栏_末]` 进卡，
     配一条「替换成渲染好的 HTML」的正则 —— 而正则的替换串是**死的**：
     出卡那一刻面板长什么样，以后就永远什么样。玩起来血条不动、金钱不变。
     （那张原卡是另一个极端：让 AI 每轮输出整块 INI，数字由它编。）

     现在拆成三件，各管一段：

       ① 变量 `栏_HTML`    ← 程序每回合写（`写变量()` 给它赋值）
       ② EJS 条目          ← 只做一件事：把变量原样吐进正文（两行）
       ③ 正则 `[PSB_CSS]`  ← 换成 `<style>`（样式约 4.5 KB）

     **为什么样式走正则，不写进 EJS 模板：**
     EJS 条目的**源码**是要进上下文的（AI 看得见）。4.5 KB 样式约 1500 token，
     常驻等于每轮白烧一次。正则只在**显示**时替换，AI 一个字节都看不到。

     **为什么数据走变量，不走 EJS 里现算：**
     EJS 里现算就得把「哪只血多少 / 属性配色 / 经验条」整段逻辑抄进模板，
     抄一份就是第二套真源，而且酒馆里没有 `单位档案` 可查。
     变量由程序（ElecKoi 前端 / 酒馆脚本）写，EJS 只负责让它出现。
     ============================================================ */

  /** 样式块：给正则的替换串用（`<style>` 包一层） */
  function 样式块() { return '<style>' + 样式 + '</style>' }

  /**
   * 酒馆正则条目。字段照 ElecKoi 卡格式（id/name/pattern/replacement/targets/enabled/order）。
   *
   * find 只认 `[PSB_CSS]` 这个锚点 —— 不碰正文别的东西，也不依赖 AI 写对什么。
   * `targets: ['AiOutput']`：只在 AI 输出上替换，不改玩家自己说的话。
   */
  /* 锚点**单一真源**（2026-10-30 · Q104 联动审计查出来的）
     ------------------------------------------------------------
     原来正则写 `'\\[PSB_CSS\\]'`、正文直接拼 `[PSB_CSS]` —— **两处各一份字面量**。
     换锚点（或给第二套状态栏换锚点）要记得改两处，漏一处就是：
     正则匹配不到 → `<style>` 那 4.5KB 不注入 → **玩家看到一坨裸 HTML，一句错都不报**。
     现在两处都拼这个常量。联动审计第 ⑳ 条钉的就是「PSB_CSS 在代码里只出现 1 次」。 */
  var PSB锚点 = 'PSB_CSS';

  function 正则条目(选项) {
    var o = 选项 || {};
    return {
      id: 'eleckoi-psb-css',
      name: '洛托姆状态栏·样式',
      pattern: '\\[' + PSB锚点 + '\\]',
      replacement: 样式块(),
      targets: ['AiOutput'],
      enabled: true,
      /* 下划线三件套：ElecKoi 导入只认这个（见 战斗进卡.剥声明正则 那段注释） */
      display_only: true,
      prompt_only: false,
      run_on_edit: true,
      order: 90
    };
  }

  /**
   * 卡里那条 EJS 的正文。
   *
   * 只有两行 —— 重活都在变量（数据）和正则（样式）里。
   * `_p` 为空就一个字都不输出：普通卡没有 `栏_HTML` 时是空串，
   * 所以同一张卡「日常走 galgame、打架走战斗」不会互相污染。
   */
  function EJS正文() {
    return "<% var _p = getvar('栏_HTML'); if (_p) { %>[" + PSB锚点 + "]<%- _p %><% } %>";
  }

  /** 卡里要建的那条变量（初值 = 空白面板，一进卡就有东西看） */
  function 变量(面板) {
    return {
      名: '栏_HTML', 类型: 'string',
      初值: 内嵌(面板 || 空白()),
      说明: '洛托姆状态栏的 HTML（程序写；AI 只让 EJS 把它吐出来，不自己编）'
    };
  }

  /* ============================================================
     **面板整块存一份 JSON**（2026-11-02）
     ------------------------------------------------------------
     为什么要它：`写回` 打一场只覆盖「我 / 敌 / 回合 / 结束 / 背包」，
     其余九个键（训练家 / 身家 / 随身 / 队伍 / 附近 / 盒子 / 关系 / 标题 / theme）
     卡里**没有第二个落点** —— 只活在 `栏_HTML` 那段 HTML 里，
     而 HTML 是渲染结果，反解不回来。于是刷新一次页面，那些键就没了，
     下一次 `写回` 合并时无从合并（这正是「打完一场徽章变 0」的根）。
     存成 JSON 之后：面板 = 可读可合的数据，HTML 只是它的渲染结果。
     ============================================================ */
  function 面板变量(面板) {
    return {
      名: '栏_面板', 类型: 'string',
      初值: 面板文(面板 || 空白()),
      说明: '洛托姆面板的整块数据（JSON；程序写，写回时按它合并）。AI 不读'
    };
  }

  /** 面板 → JSON 文本（存变量用）。坏掉就空串，绝不抛。 */
  function 面板文(面板) {
    try { return JSON.stringify(面板 || 空白()) } catch (e) { return '' }
  }

  /** 程序侧：一回合结束后刷面板，返回要写进变量的那一条 */
  function 写变量(面板) {
    var p = 面板 || 空白();
    /* 顺手记一份：同一页里下一次 `写回` 直接拿它当「现在那份面板」，
       不用等变量读回来（页面里 `页.账` 是异步刷的）。 */
    上次 = p;
    return { 名: '栏_HTML', 值: 内嵌(p) };
  }

  /** 本页上一次写出去的那一整份面板（没有就是 null） */
  function 上次面板() { return 上次 }

  /**
   * **合并面板：只覆盖传进来的那几格，别的原样带过去**。
   *
   * 为什么不再整块重建：`写回` 以前是「拼一个只有我/敌/回合/结束的新面板」，
   * 等于把 `空白()` 的默认值当成真值 —— 卡里那九个非战斗键第一次写回就没了。
   * 现在以「旧面板」为底，只盖战斗那几格；旧面板来自
   *   ① 本页上一次写出的（内存）
   *   ② 卡里的 `栏_面板`（刷新后还在）
   * 两条都取不到才退回 `空白()`。
   *
   * `训练家` **单独定，不吃旧快照**：那四格的真源是变量
   * （`训练家_名 / 金钱 / 徽章 / 可命令等级`），玩家改变量、面板就该跟着变。
   * 变量读不到才退回旧面板里那一份 —— 这样「显示的数 = 变量 = 可改的数」成立。
   */
  function 合面板(旧, 新, 训练家) {
    var 出 = {};
    [旧, 新].forEach(function (源) {
      if (!源 || typeof 源 !== 'object') return;
      Object.keys(源).forEach(function (k) {
        if (k === '训练家') return;      /* 最后单独算，免得被快照盖回去 */
        出[k] = 源[k];
      });
    });
    var T = 训练家 || (新 && 新.训练家) || (旧 && 旧.训练家) || null;
    出.训练家 = 训练家们(T);
    return 出;
  }

  /**
   * 训练家四格的**变量声明**（造卡时写进卡）。
   *
   * 为什么这四个要是变量：以前面板上「7 枚」是 `栏_HTML` 初值里的一段静态串，
   * 打完一场 `写回` 一盖就变 0 枚 —— 而且玩家想改也没地方改。
   * 现在「显示的数 = 变量 = 可改的数」三件事同源。
   * 收面板、也收裸的训练家对象（`做道馆卡` 两样都方便）。
   */
  function 训练家变量(面板) {
    var T = 训练家们((面板 && 面板.训练家) ? 面板.训练家 : 面板);
    return [
      { 名: '训练家_名', 类型: 'string', 初值: T.名,
        说明: '训练家名字（状态栏「训练家信息」第一格）。玩家可改，程序只读' },
      { 名: '训练家_金钱', 类型: 'number', 初值: T.金钱, 小: 0, 大: 99999999,
        说明: '训练家的钱（状态栏上那个数）。买卖由程序改，AI 不许自己写' },
      { 名: '训练家_徽章', 类型: 'number', 初值: T.徽章, 小: 0, 大: Number.MAX_SAFE_INTEGER,
        说明: '跨地区累计徽章数。道馆战强度按既有进度档位计算' },
      { 名: '训练家_可命令等级', 类型: 'number', 初值: T.可命令等级, 小: 0, 大: 100,
        说明: '能指挥到几级（状态栏「可命令 Lv.」那一格）' }
    ];
  }

  /* ============================================================
     七、钱与物：身家 / 随身 / 账本 / 买卖（2026-10-30 · Q37）
     ------------------------------------------------------------
     作者的问法只有一句：「状态栏里看不到我身上有什么。」

     三件事，一条链：
       ① **看得见** —— 面板上两行：`身家`（钱按档）/ `随身`（东西几件）
       ② **卡得住** —— 买卖先过三道闸：钱够不够 / 装不装得下 / 收不收
       ③ **说得清** —— 每笔进出留一条「谁 · 什么 · 多少」，可回查

     **状态栏是给玩家看的，不是给作者看的**：
       只写「有什么、多少」，内部 id / 变量名一个都不许漏（门禁钉这条）。
       未鉴定的东西连名字都不写 —— 写「未鉴 ×2」，不写「玄天残卷（未鉴）」。

     **钱不合并**（作者口径：灵石 / 训练家金钱各归各的世界）：
       · 修仙：`灵石_账`（四品，JSON）。买卖只动 `下品` 那一档，
         价目与折扣全走 `商人`（唯一真源），这里不抄第二份价表。
       · 宝可梦：现金一个数。**不折算成灵石、也不并进灵石账。**
       `钱袋()` 就是这条分界的唯一实现：给 `灵石账` 就是灵石世界，
       给 `现金` 就是现金世界 —— 两边各算各的，谁也不会把谁吃掉。

     **为什么买卖的入口在 `状态栏` 而不是 `商人`**：
       `商人` 只管「货架 / 报价 / 一手交钱一手交货」，它不知道玩家身上
       装了几件、也不知道要记账 —— 那两样是「面板」这一层的事。
       所以这里**只加闸和账，不加价**：价还是 `商人.开张` 报的那一份。
     ============================================================ */

  /* ---------- 7.1 钱：分档，不只有总数 ---------- */

  /** 这个世界把某一档钱叫什么（术语改了名就跟着叫；取不到退回灵石表原名） */
  function 币名(义, 键) {
    try {
      var T = 模('术语');
      if (T && typeof T.货币名 === 'function') {
        var n = 文(T.货币名(义, 键));
        if (n) return n;
      }
    } catch (e) {}
    var 列 = 灵石品们();
    for (var i = 0; i < 列.length; i++) if (文(列[i].键) === 文(键)) return 文(列[i].名);
    return 文(键);
  }

  function 灵石品们() {
    var L = 模('灵石');
    if (L && 是数组(L.品们) && L.品们.length) return L.品们;
    /* 没有灵石模块（老页面 / 只装了状态栏）时的兜底表 —— 口径同 `灵石.品们` */
    return [{ 键: '下品', 名: '下品灵石', 价: 1 }, { 键: '中品', 名: '中品灵石', 价: 10 },
      { 键: '上品', 名: '上品灵石', 价: 100 }, { 键: '极品', 名: '极品灵石', 价: 1000 }];
  }

  /**
   * 钱 → `[{名, 数, 值, 键}]`，**有哪几档就出哪几档**（0 枚的不占位置）。
   * 收：灵石账（JSON / 对象）/ 现金（一个数）/ 已经排好的档表。
   */
  function 钱档(源, 义) {
    if (源 == null || 源 === '') return [];
    /* 数字 = 现金（宝可梦那一套）。只有一档，但**也走这张表** ——
       面板那边就不用为两个世界写两套画法。 */
    if (typeof 源 === 'number' || /^-?\d+(?:\.\d+)?$/.test(文(源))) {
      var 现金 = Math.max(0, Math.round(数(源, 0)));
      return 现金 > 0 ? [{ 名: '现金', 数: 现金, 值: 现金, 键: '现金' }] : [];
    }
    if (是数组(源)) {
      var 排好 = [];
      源.forEach(function (x) {
        if (!x) return;
        var n = Math.max(0, Math.round(数(x.数 != null ? x.数 : x.值, 0)));
        var 单价 = Math.max(0, 数(x.价, 1));
        if (n > 0) 排好.push({ 名: 文(x.名) || '钱', 数: n, 值: n * (单价 || 1), 键: 文(x.键) });
      });
      return 排好;
    }
    var a = {};
    try {
      var L = 模('灵石');
      if (L && typeof L.账 === 'function') a = L.账(源);
      else {
        var o = 源;
        if (typeof o === 'string') { try { o = JSON.parse(o || '{}') } catch (e) { o = {} } }
        a = (o && typeof o === 'object') ? o : {};
      }
    } catch (e2) { a = {} }
    var 列 = [];
    灵石品们().forEach(function (p) {
      var n = Math.max(0, Math.round(数(a[p.键], 0)));
      if (n > 0) 列.push({ 名: 币名(义, p.键), 数: n, 值: n * Math.max(0, 数(p.价, 1)), 键: p.键 });
    });
    return 列;
  }

  /** 身家合计（折成最低那一档）。**只给「总额」用**，显示仍按档 */
  function 身家值(档) {
    return (是数组(档) ? 档 : []).reduce(function (s, x) { return s + 数(x && x.值, 0) }, 0);
  }

  /** 一档钱在面板上怎么写：现金 `₽3000`，灵石 `中品灵石 ×12` */
  function 钱片(x) {
    if (!x) return '';
    var n = 整数(x.数);
    if (!(n > 0)) return '';
    return 文(x.名) === '现金' ? '₽' + n : 文(x.名) + ' ×' + n;
  }

  /* ---------- 7.2 随身：有什么、几件、认不认得 ---------- */

  /** 这件东西**还没鉴定**吗（认不出 = 玩家不该看到它的名字） */
  function 未鉴定(x) {
    if (!x || typeof x !== 'object') return false;
    if (x.未鉴 === true || x.鉴 === false || x.已鉴 === false || x.鉴定 === false) return true;
    return /^未鉴/.test(文(x.名 != null ? x.名 : x.词条));
  }

  /**
   * 收成 `[{名, 数, 未鉴}]`。四种来源都认：
   *   `[{名,数}]`（战斗模组背包）/ `['伤药']`（携带：名字数组，一件算一个）
   *   `{伤药:3}`（手写对象）/ `{加:[{类,名}],失:[…]}`（战利存档）
   * **功法 / 天赋 / 灵根 / 职业不是背包里的东西**，不进随身。
   */
  function 随身(源) {
    var 出 = [], 见 = {};
    function 收(名, 数2, 未) {
      var n = 文(名);
      if (!n) return;
      var 份 = 整数(数2);
      if (!(份 > 0)) return;
      var k = (未 ? '?' : '') + n;
      if (见[k] != null) { 出[见[k]].数 += 份; return }
      见[k] = 出.length;
      出.push({ 名: n, 数: 份, 未鉴: !!未 });
    }
    if (是数组(源)) {
      源.forEach(function (x) {
        if (x == null) return;
        if (typeof x === 'string') { 收(x, 1, 未鉴定({ 名: x })); return }
        var 份 = (x.数 != null ? x.数 : x.份数);
        收(x.名 != null ? x.名 : x.词条, 份 == null ? 1 : 份, 未鉴定(x));
      });
    } else if (源 && typeof 源 === 'object') {
      if (是数组(源.加) || 是数组(源.失)) {
        var 计 = {}, 序 = [];
        function 记(列, 符) {
          (是数组(列) ? 列 : []).forEach(function (x) {
            if (!x) return;
            var 类 = 文(x.类);
            if (类 === '功法' || 类 === '天赋' || 类 === '灵根' || 类 === '职业' || 类 === '见闻') return;
            var 名 = 文(x.名);
            if (!名) return;
            var un = 未鉴定(x), k = (un ? '?' : '') + 名;
            if (计[k] == null) { 计[k] = { 名: 名, 数: 0, 未鉴: un }; 序.push(k) }
            计[k].数 += 符;
          });
        }
        记(源.加, 1); 记(源.失, -1);
        序.forEach(function (k) { var r = 计[k]; if (r.数 > 0) 收(r.名, r.数, r.未鉴) });
      } else {
        Object.keys(源).forEach(function (k) { 收(k, 源[k], false) });
      }
    }
    return 出;
  }

  /** 两份随身合起来（买完就是「原来那些 + 新买的」） */
  function 合随身(a, b) {
    var 出 = 随身(a), 见 = {};
    出.forEach(function (r) { 见[(r.未鉴 ? '?' : '') + r.名] = r });
    (是数组(b) ? b : []).forEach(function (r) {
      var n = 整数(r && r.数);
      if (!(n > 0)) return;
      var 名 = 文(r.名), k = (r.未鉴 ? '?' : '') + 名;
      if (!名) return;
      if (见[k]) { 见[k].数 += n; return }
      见[k] = { 名: 名, 数: n, 未鉴: !!r.未鉴 };
      出.push(见[k]);
    });
    return 出.filter(function (r) { return r.数 > 0 });
  }

  /** 材料库存 → 随身（用玩家的叫法：`中品药材`，不写 `药材.中品`） */
  function 材料随身(源) {
    var M = 模('材料'), 出 = [];
    if (!M || typeof M.库 !== 'function' || !源) return 出;
    var 库 = M.库(源);
    (是数组(M.类们) ? M.类们 : []).forEach(function (类) {
      var 桶 = 库[类] || {};
      Object.keys(桶).forEach(function (品) {
        var n = 整数(桶[品]);
        if (n > 0) 出.push({ 名: 文(品) + 文(类), 数: n, 未鉴: false });
      });
    });
    var 特 = 库[M.特殊 || '特殊'] || {};
    Object.keys(特).forEach(function (名) {
      var n = 整数(特[名]);
      if (n > 0) 出.push({ 名: 文(名), 数: n, 未鉴: false });
    });
    return 出;
  }

  /** 读卡上的变量（酒馆里才有 getvar；制卡器预览取不到就当空，不抛错） */
  function 读变量(名) {
    try {
      var g = 根 && 根.getvar;
      if (typeof g === 'function') {
        var v = g(名);
        return v == null ? '' : v;
      }
    } catch (e) {}
    return '';
  }

  /** 卡上那份钱（修仙卡才有 `灵石_账`；宝可梦卡的现金得由调用方递进来） */
  function 卡上钱源() { return 读变量('灵石_账') }

  /**
   * 卡上那份「身上有什么」：战利存档 + 材料库存。
   * **不读 `战斗模组.背包`** —— 那份已经由「背包 · 物资」那一块画过，
   * 再画一遍就是同一瓶药写两次。
   */
  function 卡上随身() {
    return 合随身(随身(读变量('战利_档')), 材料随身(读变量('材料_库存')));
  }

  /* ---------- 7.3 装得下吗（栏位 = 几种；负重 = 几件） ---------- */
  var 栏规 = { 栏位: 12, 负重: 60 };

  /* Q37（2026-10-30）：**必须叫 `栏占` 不能叫 `占位`** —— 文件上部已有一个
     `占位(选项)` 返回占位符字符串，同名会把它覆盖掉（自检「占位符里一个数字都没有」
     报 `s.indexOf is not a function`：拿到的是 `{种类,件数}` 不是字符串）。 */
  function 栏占(列) {
    var 种 = 0, 件 = 0;
    (是数组(列) ? 列 : []).forEach(function (r) {
      var n = 整数(r && r.数);
      if (n > 0) { 种 += 1; 件 += n }
    });
    return { 种类: 种, 件数: 件 };
  }

  /**
   * 再加 `名 × 份` 装得下吗。**同名不占新栏位**（第 13 瓶伤药不多占一格）。
   * 拒的时候必须有一句人话 —— 只说「买不了」，玩家不知道是差钱还是装不下。
   */
  function 装得下(列, 名, 份, 选项) {
    var o = 选项 || {};
    var 上限 = { 栏位: Math.max(1, 整数(o.栏位上限) || 栏规.栏位),
      负重: Math.max(1, 整数(o.负重上限) || 栏规.负重) };
    var 现 = 栏占(列), 名2 = 文(名), 份2 = Math.max(1, 整数(份) || 1);
    var 已有 = (是数组(列) ? 列 : []).some(function (r) {
      return 文(r && r.名) === 名2 && !r.未鉴;
    });
    var 新种 = 现.种类 + (已有 ? 0 : 1), 新件 = 现.件数 + 份2;
    if (新种 > 上限.栏位) {
      return { 好: false, 种类: 现.种类, 件数: 现.件数, 上限: 上限,
        话: '装不下了：随身 ' + 现.种类 + '/' + 上限.栏位 + ' 种，先卖掉或存起来再买「' + 名2 + '」' };
    }
    if (新件 > 上限.负重) {
      return { 好: false, 种类: 现.种类, 件数: 现.件数, 上限: 上限,
        话: '背不动了：随身 ' + 现.件数 + '/' + 上限.负重 + ' 件，再塞 ' + 份2 + ' 件「' + 名2 + '」走不动' };
    }
    return { 好: true, 话: '', 种类: 新种, 件数: 新件, 上限: 上限 };
  }

  /* ---------- 7.4 账本：谁 · 什么 · 多少 ---------- */
  var 账本条上限 = 40;

  function 账本空() { return [] }

  /** 存档（字符串 / 数组 / 空）→ 干净的账；只留最近 `上限` 条 */
  function 账本规(源, 选项) {
    var o = 选项 || {}, 顶 = Math.max(1, 整数(o.上限) || 账本条上限);
    var 列 = 源;
    if (typeof 列 === 'string') { try { 列 = JSON.parse(列 || '[]') } catch (e) { 列 = [] } }
    if (!是数组(列)) return [];
    var 出 = [];
    列.forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var 名 = 文(x.名);
      if (!名) return;
      出.push({
        谁: 文(x.谁) || '玩家', 动: 文(x.动) === '卖' ? '卖' : '买', 名: 名,
        数: Math.max(1, 整数(x.数) || 1), 钱: 整数(x.钱), 币: 文(x.币), 余: 整数(x.余)
      });
    });
    return 出.slice(Math.max(0, 出.length - 顶));
  }

  function 账本记(源, 条, 选项) {
    var 列 = 账本规(源, 选项);
    if (条 && 文(条.名)) 列.push(条);
    return 账本规(列, 选项);
  }

  /** 一行账：`小茜 · 买中品药材 ×2 · 付 60 下品灵石（余 940）` */
  function 账本行(条) {
    if (!条) return '';
    var 动 = 文(条.动) === '卖' ? '卖' : '买';
    var 币 = 文(条.币);
    /* 钱的写法要读着顺：灵石只写一次单位（`付 60 下品灵石（余 940）`），
       ₽ 是前缀、省不掉（余额光写 100，玩家会当成「100 个别的东西」）。 */
    function 钱字(v) { return 币 === '₽' ? ('₽' + v) : (v + (币 ? ' ' + 币 : '')) }
    function 余字(v) { return 币 === '₽' ? ('₽' + v) : String(v) }
    var 钱 = Math.abs(整数(条.钱));
    return 文(条.谁) + ' · ' + 动 + 文(条.名) + ' ×' + 整数(条.数) + ' · ' +
      (动 === '买' ? '付 ' : '得 ') + 钱字(钱) + '（余 ' + 余字(整数(条.余)) + '）';
  }

  /** 最近 N 条（回查用）；N 不传 = 5 */
  function 账本最近(源, n) {
    var 列 = 账本规(源), 要 = Math.max(0, 整数(n) || 5);
    return 列.slice(Math.max(0, 列.length - 要)).map(账本行);
  }

  function 账本写(源) { return JSON.stringify(账本规(源)) }

  /* ---------- 7.5 钱袋：灵石 / 现金，各归各的世界（**不换算**） ---------- */
  function 钱袋(o) {
    var x = o || {}, L = 模('灵石');
    if (x.灵石账 != null) {
      var 有 = 0;
      try { 有 = (L && typeof L.取 === 'function') ? 数(L.取(x.灵石账, '下品灵石'), 0) : 0; } catch (e) { 有 = 0 }
      return { 类: '灵石', 账: x.灵石账, 名: 币名(x.义, '下品'), 有: Math.max(0, Math.round(有)) };
    }
    var 现金 = Math.max(0, Math.round(数(x.现金 != null ? x.现金 : x.金钱, 0)));
    return { 类: '现金', 账: 现金, 名: '₽', 有: 现金 };
  }

  /** 钱在话里怎么写：`60 枚下品灵石` / `₽60`（两个世界各自的写法，不混） */
  function 话钱(袋, n) {
    var v = Math.max(0, Math.round(数(n, 0)));
    return 袋.类 === '灵石' ? (v + ' 枚' + 袋.名) : ('₽' + v);
  }

  function 拒(x, 话) {
    var 袋 = 钱袋(x);
    var 出 = { 好: false, 话: 文(话) || '这笔做不成', 随身: 随身(x.随身), 账本: 账本规(x.账本) };
    if (袋.类 === '灵石') 出.灵石账 = x.灵石账; else 出.现金 = 袋.账;
    return 出;
  }

  function 找货(货, 名) {
    var 列 = 是数组(货) ? 货 : ((货 && 是数组(货.货)) ? 货.货 : []);
    var 条 = null;
    列.forEach(function (x) { if (!条 && x && 文(x.名) === 名) 条 = x });
    return 条;
  }

  /* ---------- 7.6 买 ---------- */
  function 买一单(x, 名, 份) {
    var L = 模('灵石');
    var 条 = 找货(x.货, 名);
    var 单价 = 条 ? 数(条.价, 0) : 数(x.价, 0);
    if (!(单价 > 0)) return 拒(x, '「' + 名 + '」还没报价 —— 先问价再买');
    if (条 && 条.库存 != null && 数(条.库存, 0) < 份) {
      return 拒(x, '只剩 ' + 数(条.库存, 0) + ' 份，买不了 ' + 份 + ' 份');
    }

    /* 闸一：装不装得下（**在扣钱之前** —— 扣了钱再拒，等于白扣） */
    var 列 = 随身(x.随身);
    var 装 = 装得下(列, 名, 份, x);
    if (!装.好) return 拒(x, 装.话);

    /* 闸二：钱够不够 */
    var 袋 = 钱袋(x), 总 = 单价 * 份;
    if (袋.有 < 总) {
      return 拒(x, '钱不够：要 ' + 话钱(袋, 总) + '，你只有 ' + 话钱(袋, 袋.有) + '（去换开 / 攒够了再来）');
    }

    var 新账 = 袋.账;
    if (袋.类 === '灵石') {
      新账 = (L && typeof L.加 === 'function') ? L.加(袋.账, '下品灵石', -总) : 袋.账;
    } else {
      新账 = Math.max(0, 袋.账 - 总);
    }
    var 余 = 袋.类 === '灵石'
      ? Math.max(0, Math.round(数((L && L.取) ? L.取(新账, '下品灵石') : 0, 0)))
      : 新账;
    var 账 = 账本记(x.账本, {
      谁: 文(x.谁) || '玩家', 动: '买', 名: 名, 数: 份, 钱: 总,
      币: 袋.类 === '灵石' ? 袋.名 : '₽', 余: 余
    }, x);

    var 出 = {
      好: true, 话: '买了 ' + 名 + ' ×' + 份 + '，花 ' + 话钱(袋, 总) + '（余 ' + 话钱(袋, 余) + '）',
      随身: 合随身(列, [{ 名: 名, 数: 份, 未鉴: false }]), 账本: 账, 花了: 总, 余: 余
    };
    if (袋.类 === '灵石') 出.灵石账 = 新账; else 出.现金 = 新账;
    return 出;
  }

  /* ---------- 7.7 卖：价按品阶，算法还在 `商人` 里 ---------- */
  /**
   * 每份卖价。**不自己编数**，三个来源按这个顺序问：
   *   ① 同城 → 不收（这条是规则不是价，先说，口径同 `商人.卖`）
   *   ② 作者点过名的价（`价表[名]`）—— 作者说了算
   *   ③ 材料 → 交给 `商人.卖`（价目按品阶 + 悟性加成都在那里）
   * 三样都没有 = **没人收**，不猜（猜出来的价，第二天就会和商店对不上）。
   */
  function 算卖价(名, 份, x) {
    var 商 = 模('商人'), M = 模('材料');
    if (x.同城) return { 每份: 0, 得: 0, 因: '', 话: '这东西就是从我们这条街出去的 —— 不收' };
    var 表 = x.价表 || {};
    if (表[名] != null && 数(表[名], 0) > 0) {
      var 每 = Math.max(1, Math.round(数(表[名], 0)));
      return { 每份: 每, 得: 每 * 份, 因: '价表' };
    }
    if (商 && typeof 商.卖 === 'function' && M && typeof M.认 === 'function' && M.认(名)) {
      /* 没上价目表的具名东西（价名 = 0）不算「有人收」 —— 否则会 1 文钱卖掉 */
      var 参考 = (typeof 商.价名 === 'function') ? 数(商.价名(名), 0) : 0;
      if (!(参考 > 0)) return { 每份: 0, 得: 0, 因: '' };
      var 库 = (typeof M.加 === 'function' && typeof M.空库 === 'function') ? M.加(M.空库(), 名, 份) : null;
      if (库) {
        var r = 商.卖(名, 份, { 灵石账: {}, 材料库: 库, 悟性: x.悟性, 同城: false, 义: x.义 });
        if (r && r.好) {
          var 得 = Math.max(0, Math.round(数(r.得了, 0)));
          return { 每份: Math.max(1, Math.round(得 / 份)), 得: 得, 因: '商人' };
        }
        if (r && !r.好 && 文(r.话)) return { 每份: 0, 得: 0, 因: '', 话: r.话 };
      }
    }
    return { 每份: 0, 得: 0, 因: '' };
  }

  function 卖一单(x, 名, 份) {
    var L = 模('灵石');
    var 列 = 随身(x.随身), 件 = null;
    列.forEach(function (r) { if (!件 && 文(r.名) === 名) 件 = r });
    if (!件) return 拒(x, '身上没有「' + 名 + '」');
    /* 没鉴定就不知道是什么 —— 连名字都不该让玩家看见，更不该卖得掉 */
    if (件.未鉴) return 拒(x, '这件东西还没鉴定 —— 不知道是什么，没人收（先鉴定再卖）');
    if (件.数 < 份) return 拒(x, '只有 ' + 件.数 + ' 件「' + 名 + '」，卖不了 ' + 份 + ' 件');

    var 价 = 算卖价(名, 份, x);
    if (!(价.每份 > 0)) return 拒(x, 价.话 || ('「' + 名 + '」没人收（没定价）'));

    var 袋 = 钱袋(x), 得 = 价.得;
    var 新账 = 袋.账;
    if (袋.类 === '灵石') {
      新账 = (L && typeof L.加 === 'function') ? L.加(袋.账, '下品灵石', 得) : 袋.账;
    } else {
      新账 = 袋.账 + 得;
    }
    var 余 = 袋.类 === '灵石'
      ? Math.max(0, Math.round(数((L && L.取) ? L.取(新账, '下品灵石') : 0, 0)))
      : 新账;
    var 新列 = 合随身(列.map(function (r) {
      if (文(r.名) !== 名) return r;
      return { 名: r.名, 数: r.数 - 份, 未鉴: r.未鉴 };
    }), []);
    var 账 = 账本记(x.账本, {
      谁: 文(x.谁) || '玩家', 动: '卖', 名: 名, 数: 份, 钱: 得,
      币: 袋.类 === '灵石' ? 袋.名 : '₽', 余: 余
    }, x);

    var 出 = {
      好: true, 话: '卖了 ' + 名 + ' ×' + 份 + '，得 ' + 话钱(袋, 得) + '（余 ' + 话钱(袋, 余) + '）',
      随身: 新列, 账本: 账, 得了: 得, 余: 余
    };
    if (袋.类 === '灵石') 出.灵石账 = 新账; else 出.现金 = 新账;
    return 出;
  }

  /**
   * 一次买卖。`动` = `'买'` / `'卖'`。
   * `o` = `{ 名, 数, 货, 价, 灵石账 | 现金, 随身, 账本, 谁, 悟性, 同城, 义, 价表, 栏位上限, 负重上限 }`
   * @returns `{ 好, 话, 灵石账|现金, 随身, 账本, 花了|得了, 余 }` —— **纯函数**，不改入参
   */
  function 买卖(动, o) {
    var x = o || {}, 名 = 文(x.名), 份 = Math.max(1, 整数(x.数) || 1);
    if (!名) return 拒(x, '没说是什么东西');
    if (文(动) === '买') return 买一单(x, 名, 份);
    if (文(动) === '卖') return 卖一单(x, 名, 份);
    return 拒(x, '只认「买」和「卖」，收到的是「' + 文(动) + '」');
  }

  /* ---------- 7.8 面板上的两行 ---------- */

  /** 一行（标签 + 一排小块）。**空就一个字节都不输出** */
  function 钱物行(标, 片) {
    var 列 = (是数组(片) ? 片 : []).filter(function (t) { return 文(t) });
    if (!列.length) return '';
    return '<div class="ln"><b>' + 转义(标) + '</b><span>' + 列.map(function (t) {
      return '<span class="w">' + 转义(t) + '</span>';
    }).join('') + '</span></div>';
  }

  /** 随身 → 面板上的小块。**未鉴定的并成一块「未鉴 ×N」**（名字不外泄） */
  function 随身片(列) {
    var 片 = [], 未鉴数 = 0;
    (是数组(列) ? 列 : []).forEach(function (r) {
      var n = 整数(r && r.数);
      if (!(n > 0)) return;
      if (r.未鉴) { 未鉴数 += n; return }
      片.push(文(r.名) + ' ×' + n);
    });
    if (未鉴数 > 0) 片.push('未鉴 ×' + 未鉴数);
    return 片;
  }

  var API = {
    空白: 空白, 从装配: 从装配, 从战斗: 从战斗,
    模组背包: 模组背包, 取背包: 取背包,
    /* 钱与物（Q37）：身家 / 随身 / 栏位 / 账本 / 买卖 */
    钱档: 钱档, 身家值: 身家值, 随身: 随身, 合随身: 合随身, 卡上随身: 卡上随身,
    读变量: 读变量, 占位: 占位, 装得下: 装得下, 未鉴定: 未鉴定,
    账本: { 空: 账本空, 规整: 账本规, 记: 账本记, 行: 账本行, 最近: 账本最近, 写: 账本写, 条上限: 账本条上限 },
    买卖: 买卖, 算卖价: 算卖价, 钱袋: 钱袋, 栏规: 栏规,
    随身片: 随身片, 钱片: 钱片, 钱物行: 钱物行,
    渲染: 渲染, 内嵌: 内嵌,
    占位: 占位, 正则: 正则,
    正则条目: 正则条目, EJS正文: EJS正文, 样式块: 样式块, 变量: 变量, 写变量: 写变量,
    /* 面板整块（2026-11-02）：训练家四格与「合并」的那一套 */
    训练家们: 训练家们, 训练家变量: 训练家变量, 合面板: 合面板,
    面板变量: 面板变量, 面板文: 面板文, 上次面板: 上次面板,
    解析INI: 解析INI, 从INI: 从INI,
    属性色: 属性色, 样式: 样式, 校验: 校验
  };
  if (根) 根.状态栏 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
