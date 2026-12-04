/* ============================================================
   战斗模组判据.js · 「这张卡到底有没有战斗模组」的**唯一实现**（2026-11-02）
   ============================================================================
   判据是「**真有内容**」，不是「是不是对象」。

   为什么：`战斗模组页.写设置()` 会把整份默认设置写回卡（`默认设置()`
   那一批键全在），于是**作者只是进那一页看一眼**，卡上就多出
   `{ 版本:1, 模式:'pokemon', 队伍:[], 敌:[], 可改:{}, … }` ——
   它当然是对象。导出链路原来拿「是对象」当判据，于是普通卡被当成
   战斗卡走总页：总页不写 `assets/制作.json`、不落媒体 →
   状态栏 / 头像 / 背景 / 音频全白配，而且一句错都不报。

   什么叫有内容（作者真的配过战斗才算）：
     · 队伍 / 敌 至少一只
     · 世界（自造世界：`定义` 里有键）
     · 包（点名某个规则包）/ 包覆盖（整包 JSON）
     · 模式不是默认的 'pokemon'（作者真选了修仙/通用，就算还没填队伍）
     · 招式表.表 / 功法书 / 背包 / 结果档 / 自定义包 至少一条
     · 物品绑定.表 / 槽位.槽 至少一条
     · 战前预设.表 至少一条
     · 进阶 里至少一关是开着的
     · 技能伤 / 可改 至少一个键
     · 实力 / 曲线 / 公式 已算出来
   不算内容（都是 `默认设置()` 的出厂值，作者没动过也会被写出来）：
     版本 1 / 模式 'pokemon' / 注入预算 1000 / 状态栏 true /
     属性档 '普通' / 品阶配置 9·6 / 各种空数组与空对象。

   ----------------------------------------------------------------------------
   **为什么单独一个文件**（2026-11-02 第三次复检）
   ------------------------------------------------------------
   判据上一版写在 `tools/出战斗前端.mjs` 里。那个文件要 `fs` / `vm`
   才跑得起来，**浏览器侧 import 不到** —— 于是 `格式规范` /
   `galgame套件` / `制卡依赖表` 三处各自沿用「是对象就算有」，
   判据实际只有一半生效：空壳卡在导出时被正确判成「没有」，
   在体检 / 导出提示 / 依赖表里却仍被当成「有」，同一条卡两套说法。

   所以真源搬到这里：**零依赖**（不 import fs / vm / node 任何东西），
   任何一侧都能取。谁想判「有没有战斗模组」，只能调这一份。

   **形态说明**：本文件是经典脚本（IIFE + 挂 `window.战斗模组判据`），
   因为 `index.html` 里的 `格式规范.js` / `制卡依赖表.js` / `galgame套件.js`
   都是经典 script 标签（带 `src` 属性）加载的，拿不到 ESM 的具名导出。
   `tools/出战斗前端.mjs` 用副作用 import 转发（`import '../prototype/战斗模组判据.js'`），
   那边**没有第二份实现**。改判据只改这里。
   ============================================================================ */
(function (根) {
  'use strict';

  /* 卡上那份设置。`CARDINFO.战斗模组` 是命令行 / 门禁把卡挂在根上时的兜底
     （和 `训练/出总页` 取卡的口径一致）。 */
  function 取模组(卡) {
    try {
      const c = 卡 || {};
      const m = c.战斗模组 || (c.CARDINFO && c.CARDINFO.战斗模组) || null;
      return (m && typeof m === 'object' && !Array.isArray(m)) ? m : null;
    } catch (e) { return null }
  }
  function 有项(x) { return Array.isArray(x) && x.length > 0 }
  function 有键(x) { return !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length > 0 }
  function 有字(x) { return String(x == null ? '' : x).trim() !== '' }

  function 世界战斗模式(模组) {
    const 世 = 模组 && 模组.世界;
    const 定义 = 世 && (世.定义 || 世);
    const 模式 = 定义 && 定义.战斗规则 && 定义.战斗规则.模式;
    if (模式 == null || (typeof 模式 === 'string' && !模式.trim())) return undefined;
    return 模式;
  }

  function 有战斗模组(卡) {
    const m = 取模组(卡);
    if (!m || m.启用 === false) return false;
    if (有项(m.队伍) || 有项(m.敌)) return true;
    const 世 = m.世界;
    if (世 && typeof 世 === 'object') {
      const d = (世.定义 && typeof 世.定义 === 'object') ? 世.定义 : 世;
      if (Object.keys(d).length) return true;
    }
    if (有字(m.包)) return true;
    if (m.包覆盖 && typeof m.包覆盖 === 'object') return true;
    const 模式 = String(m.模式 == null ? '' : m.模式).trim();
    if (模式 && 模式 !== 'pokemon') return true;
    if (m.招式表 && 有项(m.招式表.表)) return true;
    if (有项(m.功法书) || 有项(m.背包) || 有项(m.结果档) || 有项(m.自定义包)) return true;
    if (m.物品绑定 && 有项(m.物品绑定.表)) return true;
    if (m.槽位 && 有键(m.槽位.槽)) return true;
    if (m.战前预设 && 有键(m.战前预设.表)) return true;
    if (m.进阶 && Array.isArray(m.进阶.关卡们) &&
      m.进阶.关卡们.some(function (x) { return !!(x && x.开 === true) })) return true;
    if (有键(m.技能伤) || 有键(m.可改)) return true;
    if (m.实力 || m.曲线 || m.公式) return true;
    return false;
  }

  // 浏览器作者入口与命令行共用。队伍/敌方保留调用方数组引用。
  /* ============================================================
     **首胜 OP（2026-11-10 · ELE-005 R8）**
     ------------------------------------------------------------
     战斗页.画宝可梦首胜OP() 读的是 CARDINFO.战斗模组.首胜OP，而
     造战斗模组() 从来不写这个键 —— 于是「首战胜利加载 B 站视频」这条
     链路在生成侧从来没接上，卡里永远没有配置。

     **地址只由作者给**：URL 留空 / 不是 B 站 player.html 就写
     「不启用 + 空地址」，绝不内置任何外链，也绝不默认加载外部内容。
     ============================================================ */
  var 首胜OP事件前缀 = 'pokemon:first-victory-op';
  function 首胜OP地址类型(地址) {
    if (/^asset:\/\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(String(地址 || '').trim())) return 'asset';
    try {
      var u = new URL(String(地址 || '').trim());
      if (u.protocol !== 'https:' || u.username || u.password) return '';
      if (u.hostname === 'player.bilibili.com' && /\/player\.html$/i.test(u.pathname))
        return u.port ? '' : 'bilibili';
      return /\.(mp4|webm)$/i.test(u.pathname) ? 'video' : '';
    } catch (e) { return ''; }
  }

  function 首胜OP配置(原) {
    if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return null;
    var url = String(原.嵌入地址 || 原.embedUrl || 原.url || '').trim();
    var 启用 = 原.启用 === true || 原.开启 === true;
    var 合法 = !!首胜OP地址类型(url);
    return {
      版本: 1,
      启用: !!(启用 && 合法),
      嵌入地址: 合法 ? url : '',
      事件前缀: String(原.事件前缀 || '').trim() || 首胜OP事件前缀,
      视频时长秒: Math.max(0, Math.min(3600, Number(原.视频时长秒) || 0)),
      提前结束秒: Math.max(0, Math.min(600, Number(原.提前结束秒) || 0)),
      自动关闭秒: Math.max(0, Math.min(3600, Number(原.自动关闭秒) || 0)),
      屏蔽视频链接: 原.屏蔽视频链接 !== false
    };
  }

  // 浏览器作者入口与命令行共用。队伍/敌方保留调用方数组引用。
  function 造战斗模组(模式, 队伍, 敌, 选项) {
    var 队 = Array.isArray(队伍) ? 队伍 : [];
    var 敌队 = Array.isArray(敌) ? 敌 : [];
    if (!队.length && !敌队.length) return null;
    var 模 = {版本:1,模式:String(模式 == null ? '' : 模式).trim() || 'pokemon',队伍:队,敌:敌队};
    if (模.模式 === 'pokemon') 模.机制规则 = {装备门槛:{gmax:'获得',tera:'获得'}};
    var OP = 模.模式 === 'pokemon' ? 首胜OP配置(选项 && 选项.首胜OP) : null;
    /* 没给就**不写这个键**：老卡打开时不会凭空多一个空配置（与战斗模组页同口径）。 */
    if (OP) 模.首胜OP = OP;
    return 模;
  }

  // 所有非宝可梦卡默认由 AI 按当下情景主动生成三项互异行动建议（Gal 必要时可扩至四项），不锁死剧情路线，始终保留自由输入。
  function 剧情候选规格(模式, 卡型, 有普通剧情图) {
    const Gal = 卡型 === 'galgame' && 模式 !== 'pokemon' && 模式 !== '宝可梦';
    const 最少 = 3;
    const 最多 = Gal ? 4 : 3;
    const 数词 = Gal ? '三或四' : '三';
    const 协议 = '@@O 行动一｜行动二｜行动三@@';
    const 数量规则 = Gal ? '，需要时可在闭合标记前加第四项，给' + 数词 : '，恰好' + 数词;
    const 战斗行 = '正式叙事回复由模型依当下情景主动生成 `' + 协议 + '` 给' + 数词 + '项互异的可行行动，不照搬剧情节点，不重复程序按钮。';
    const 提示 = Gal
      ? '每条完整剧情回复附一行 ' + 协议 + '，由模型依当下情景主动生成三或四项不同且此刻可行的行动，每项不超过 20 字，不得用固定剧情路线锁死走向；玩家也可随时自由输入。只承接实际提交且已发生的行动，按语义判断，假设、否定、尚未提交的建议都不算。先闭合每个 say 或 narrate 段，选项、事件信号各自独立成行，事件信号至多一条。若工具列表有 eleckoi_roleplay_text，只在 text 字段提交一次完整正文与尾行；其他情况按宿主正式角色工具提交。'
      : '每条完整剧情回复附一行 ' + 协议 + 数量规则 + '项、由模型依当下情景主动生成、互不相同且此刻可行的行动建议，每项不超过 20 字；不足时在同一回复内补齐，不得照搬预设剧情节点或强推主线。候选供玩家点选，玩家亦可随时自由输入任意行动；尚未提交的建议不是已发生事实。只有玩家实际提交、且本轮确实发生的行动，才可由模型语义判断后按已有正式事件信号报告；不要要求复述按钮措辞，也不得把否定、假设当作已发生。候选不代替程序招式；程序交接信号仍按原格式放最后。';
    return { 最少, 最多, 数词, 战斗行, 提示 };
  }

  var API = { 有战斗模组: 有战斗模组, 世界战斗模式: 世界战斗模式, 造战斗模组: 造战斗模组, 首胜OP配置: 首胜OP配置, 首胜OP地址类型: 首胜OP地址类型, 剧情候选规格: 剧情候选规格 };

  /* 浏览器：经典脚本按 script 标签的顺序执行，挂在 window 上即可（page 里在
     格式规范.js 之前加载）。Node：`tools/出战斗前端.mjs` 用副作用 import，
     取的就是这个 globalThis。 */
  try { if (根) 根.战斗模组判据 = API } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
