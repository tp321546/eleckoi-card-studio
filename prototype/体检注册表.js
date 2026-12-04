/* ============================================================
   体检注册表.js · 唯一真源（2026-10-20 · 统一接口三期）
   ------------------------------------------------------------
   体检项与一键修的注册中心：
     项 = { id, 名称, 级别:'red|yellow|blue', 分类, 检查(卡数据)->问题[]|null, 修法?(卡数据,问题)->{改了,提示}, 文案 }
   规矩：新写的体检项**必须注册到这里**，不许再在别处手拼 {级别,话,修} 对象；
   旧文件（关系阶段 / storymap-linked / storymap-galgame / 素材触发 / 变量演出）
   在整体迁完之前带「体检注册表-过渡期白名单」注释，由 跑旧() 兼容。
   级别对外统一用英文 red/yellow/blue；旧代码的 红/黄/蓝 由 跑旧() 换回去。
   ============================================================ */
(function (根) {
  'use strict';
  var 版本 = 1;
  var 级别们 = ['red', 'yellow', 'blue'];
  var 级序 = { red: 0, yellow: 1, blue: 2 };
  var 级别别名 = { red: 'red', yellow: 'yellow', blue: 'blue', 红: 'red', 黄: 'yellow', 蓝: 'blue', 错: 'red', 警: 'yellow', 提: 'blue' };
  var 反级别 = { red: '红', yellow: '黄', blue: '蓝' };
  var 表 = {}, 注册序 = [];

  function 文(x) { return String(x == null ? '' : x).trim() }
  function 深冻(x) {
    /* 数组里装的也是对象（全部()/快照 返回的就是），只冻外壳等于没冻 —— 名字叫深冻就得真深 */
    if (Array.isArray(x)) { x = x.map(深冻); Object.freeze(x); return x }
    if (x && typeof x === 'object') { var o = {}; Object.keys(x).forEach(function (k) { o[k] = 深冻(x[k]) }); Object.freeze(o); return o }
    return x;
  }
  function 规范级别(v) { var s = 文(v); return 级别别名[s] || (级别别名[s.toLowerCase()] || 'yellow') }
  function 复制(x) { try { return JSON.parse(JSON.stringify(x)) } catch (e) { return x } }
  function 检查项(项) {
    if (!项 || typeof 项 !== 'object') throw new Error('体检项必须是对象');
    var id = 文(项.id);
    if (!id) throw new Error('体检项缺 id');
    if (表[id]) throw new Error('体检项 id 重复：' + id);
    if (!文(项.名称)) throw new Error('体检项「' + id + '」缺 名称');
    if (!文(项.分类)) throw new Error('体检项「' + id + '」缺 分类');
    if (typeof 项.检查 !== 'function') throw new Error('体检项「' + id + '」缺 检查()');
    if (项.修法 != null && typeof 项.修法 !== 'function') throw new Error('体检项「' + id + '」的 修法 必须是函数');
    项.级别 = 规范级别(项.级别);
    return id;
  }
  function 注册(项) {
    var id = 检查项(项);
    表[id] = 项; 注册序.push(id);
    return 深冻({ id: id, 名称: 项.名称, 级别: 项.级别, 分类: 项.分类, 有修法: !!项.修法 });
  }
  function 全部(筛) {
    筛 = 筛 || {};
    var 出 = 注册序.map(function (id) { return 表[id] }).filter(function (项) {
      if (!项) return false;
      if (筛.分类 && 文(筛.分类) !== 项.分类) return false;
      if (筛.级别 && 规范级别(筛.级别) !== 项.级别) return false;
      return true;
    }).sort(function (a, b) { return (级序[a.级别] - 级序[b.级别]) || (注册序.indexOf(a.id) - 注册序.indexOf(b.id)) });
    return 深冻(出.map(function (项) { return { id: 项.id, 名称: 项.名称, 级别: 项.级别, 分类: 项.分类, 有修法: !!项.修法 } }));
  }
  function 找(id) { return 表[文(id)] || null }
  function 规范问题(问题, 项) {
    var 原 = (问题 && typeof 问题 === 'object') ? 问题 : { 话: String(问题 == null ? '' : 问题) };
    return {
      项id: 项 ? 项.id : '', 名称: 项 ? 项.名称 : '', 分类: 项 ? 项.分类 : '',
      级别: 规范级别(原.级别), 话: 文(原.话 || 原.文案 || 原.message),
      原始: 复制(原), 能自动修: !!(项 && 项.修法)
    };
  }
  /* 跑全部注册项（同步）：返回 { 问题们, 计数, 出错 } */
  function 跑(卡数据, 筛) {
    筛 = 筛 || {};
    var 问题们 = [], 出错 = [];
    全部(筛).forEach(function (信息) {
      var 项 = 表[信息.id];
      var 结果 = null;
      try { 结果 = 项.检查(卡数据) } catch (e) { 出错.push({ 项id: 项.id, 错: String((e && e.message) || e) }); return }
      if (!结果) return;
      (Array.isArray(结果) ? 结果 : [结果]).forEach(function (p) { if (!p) return; 问题们.push(规范问题(p, 项)) });
    });
    问题们.sort(function (a, b) { return 级序[a.级别] - 级序[b.级别] });
    var 计数 = { red: 0, yellow: 0, blue: 0 };
    问题们.forEach(function (p) { 计数[p.级别]++ });
    return { 问题们: 问题们, 计数: 计数, 出错: 出错 };
  }
  /* 兼容层：跑注册项 + 把问题换回旧形状（级别 红/黄/蓝、话、能自动修、修、来源…），
     旧文件（storymap-linked 跑体检）可以先接这一层，再分批把检查本身迁进来。 */
  function 跑旧(卡数据, 筛) {
    var r = 跑(卡数据, 筛);
    return r.问题们.map(function (p) {
      var 出 = p.原始 || {};
      出.级别 = 反级别[p.级别] || '黄';
      出.话 = p.话 || 出.话 || '';
      出.来源 = 出.来源 || p.名称;
      出.项id = p.项id;
      出.能自动修 = (出.能自动修 != null) ? 出.能自动修 : p.能自动修;
      return 出;
    });
  }
  /* 修一项：项.修法(卡数据, 问题) → 统一 {ok, 改了, 提示} */
  function 修(卡数据, id, 问题) {
    var 项 = 找(id);
    if (!项) return { ok: false, 改了: [], 提示: '没有这个体检项：' + id };
    if (typeof 项.修法 !== 'function') return { ok: false, 改了: [], 提示: '这一项没有一键修法：' + 项.名称 };
    var 原 = (问题 && 问题.原始) ? 问题.原始 : 问题;
    var 果;
    try { 果 = 项.修法(卡数据, 原) } catch (e) { return { ok: false, 改了: [], 提示: '修的时候出错：' + String((e && e.message) || e) } }
    if (!果) return { ok: true, 改了: [], 提示: 项.名称 + '：已处理' };
    if (果.ok === false) return { ok: false, 改了: 果.改了 || [], 提示: 文(果.话 || 果.提示 || 果.error) || (项.名称 + '：没修成') };
    return { ok: true, 改了: 果.改了 || 果.改动 || [], 提示: 文(果.提示 || 果.话) || (项.名称 + '：已修') };
  }
  function 注册表快照() {
    return 深冻(注册序.map(function (id) { return { id: id, 名称: 表[id].名称, 级别: 表[id].级别, 分类: 表[id].分类, 有修法: !!表[id].修法 } }));
  }
  function 规范文本() {
    var 行 = ['## 体检注册表（唯一真源：prototype/体检注册表.js）', '', '级别：red / yellow / blue（旧代码 红/黄/蓝 由 跑旧() 兼容）。已注册：'];
    注册表快照().forEach(function (x) { 行.push('- `' + x.id + '` · ' + x.名称 + '（' + x.分类 + '，' + x.级别 + (x.有修法 ? '，可一键修' : '') + '）') });
    行.push('', '迁移批次（分批迁，每批跑门禁）：');
    迁移批次.forEach(function (b) { 行.push('- 批次 ' + b.批次 + '：' + b.文件.join('、') + ' —— ' + b.状态) });
    return 行.join(String.fromCharCode(10));
  }

  /* ---------- 内置适配（过渡期：判据还在各模块里，注册后统一从这一层跑/修） ---------- */
  var 内置们 = [
    { id: 'rs.关系阶段', 名称: '人物与关系（关系阶段）', 分类: '人物与关系', 级别: 'yellow',
      文案: '结构化 关系阶段表现 / 每轮注入 / 变量 / 快照词条 是否齐、是否和阶段表对得上。判据真源在 关系阶段.js（体检项），这里只登记。',
      检查: function () { try { return (typeof window !== 'undefined' && typeof window.关系阶段体检项 === 'function') ? window.关系阶段体检项() : [] } catch (e) { return [] } },
      修法: function (卡数据, 问题) { try { return (typeof window !== 'undefined' && typeof window.关系阶段修一项 === 'function') ? window.关系阶段修一项(问题) : { ok: false, 话: '关系阶段模块没挂上' } } catch (e) { return { ok: false, 话: String((e && e.message) || e) } } } },
    { id: 'galgame.导图自查', 名称: 'galgame 导图自查', 分类: '导图', 级别: 'blue',
      文案: 'galgame 专属字段自查（演出/场景/立绘/音乐等）—— 只提示，不改数据。判据真源在 storymap-galgame.js 自查()。',
      检查: function () { try { return (typeof window !== 'undefined' && window.GAL导图 && typeof window.GAL导图.自查 === 'function') ? window.GAL导图.自查() : [] } catch (e) { return [] } } }
  ];
  内置们.forEach(function (项) { try { if (!找(项.id)) 注册(项) } catch (e) {} });

  /* ============================================================
     台词写法：尖括号 say（2026-11-02）
     ------------------------------------------------------------
     普通卡只为 `【say 角色 心情】台词【/say】` 生成正则（媒体清单.对话格式规则）；
     尖括号 `<say who="…">` 只有 galgame 引擎在入口归一里认，普通卡没有那一层 ——
     所以「教 AI 这么写」的地方要是留着尖括号，标签会原样出到玩家眼前。

     查的不是「生成对不对」，而是**卡里所有会被 AI 照着抄的文本**：
     设定库条目的标题与正文（台本 / 正文 / `输出格式规定` / 演出规定都住在这里）
     + 卡级的提示词字段。判据不在这里重写一份 —— 直接调
     `媒体清单.台词写法体检()`，否则「说明书那份」和「卡这份」早晚漂成两套。

     级别黄：不改也能玩，只是标签直出；所以不拦出卡。
     ============================================================ */
  var 提示词字段们 = ['提示词', '格式提示词', '演出提示词', '前言'];
  function 台词段们(卡数据) {
    if (typeof 卡数据 === 'string' || Array.isArray(卡数据)) return 卡数据;
    if (!卡数据 || typeof 卡数据 !== 'object') return [];
    var 出 = [];
    var 条们 = Array.isArray(卡数据.entries) ? 卡数据.entries : [];
    条们.forEach(function (e, i) {
      if (!e || typeof e !== 'object') return;
      var 题 = 文(e.title || e.名);
      var 体 = (e.body != null) ? e.body : ((e.正文 != null) ? e.正文 : e.content);
      if (题) 出.push({ 名: '第 ' + (i + 1) + ' 条的标题（' + 题 + '）', 正文: 题 });
      if (体 != null && 文(体)) 出.push({ 名: 题 || ('第 ' + (i + 1) + ' 条'), 正文: String(体) });
    });
    提示词字段们.forEach(function (k) {
      var v = 卡数据[k];
      if (typeof v === 'string' && 文(v)) 出.push({ 名: k, 正文: v });
    });
    return 出;
  }
  try {
    if (!找('台词.尖括号写法')) {
      注册({
        id: '台词.尖括号写法', 名称: '台词写法（尖括号 say 会直出）', 分类: '台词与格式', 级别: 'yellow',
        文案: '卡里教 AI 怎么写台词的地方（台本 / 正文 / 输出格式规定 / 提示词）不许出现尖括号 <say …>：' +
          '普通卡只认 【say 角色 心情】台词【/say】，尖括号没有正则接，会原样出给玩家。判据真源在 媒体清单.台词写法体检()。',
        检查: function (卡数据) {
          var 清单 = null;
          try { 清单 = 根.媒体清单 } catch (e) { 清单 = null }
          if (!清单 || typeof 清单.台词写法体检 !== 'function') return [];
          var 果 = 清单.台词写法体检(台词段们(卡数据));
          return ((果 && 果.问题) || []).map(function (p) {
            var 位 = 文(p && p.位置);
            return { 级别: '黄', 来源: '台词写法', 位置: 位, 话: (位 ? '「' + 位 + '」' : '') + 文(p && p.话) };
          });
        }
      });
    }
  } catch (e) {}

  /* 批次与白名单（迁移进度只在这里写；守卫测试读它） */
  var 白名单标记 = '体检注册表-过渡期白名单';
  var 迁移批次 = [
    { 批次: 1, 文件: ['关系阶段.js'], 状态: '已注册适配项 rs.关系阶段（检查/修法暂时还在模块里，由 跑旧/修 统一路由）' },
    { 批次: 1, 文件: ['storymap-linked.js'], 状态: '跑体检已改走 体检注册表.跑旧；体检修开头已接 体检注册表.修；导图自查本体待批次 2 迁入' },
    { 批次: 1, 文件: ['storymap-galgame.js'], 状态: '已注册适配项 galgame.导图自查（只读自查，无修法）' },
    { 批次: 2, 文件: ['storymap-linked.js（导图自带检查）', '素材触发.js', '变量演出.js', '制作区.js', '演出素材.js', '事件正文规范.js', '人物词条规范.js'], 状态: '待迁：逐项改注册（每批 ≤3 文件，迁完跑门禁）' }
  ];
  function 白名单文件们() { return 深冻([]); } /* 当前没有「已完全迁完、应移除标记」的文件 */
  function 迁移批次表() { return 深冻(迁移批次); }

  var API = {
    版本: 版本, 级别们: 深冻(级别们), 规范级别: 规范级别, 注册: 注册, 全部: 全部, 找: 找,
    跑: 跑, 跑旧: 跑旧, 修: 修, 注册表快照: 注册表快照, 规范文本: 规范文本, 深冻: 深冻,
    白名单标记: 白名单标记, 白名单文件们: 白名单文件们, 迁移批次表: 迁移批次表
  };
  根.体检注册表 = API;
  if (typeof module !== 'undefined' && module.exports) { try { module.exports = API } catch (e) {} }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
