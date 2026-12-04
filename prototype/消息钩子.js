/* ============================================================
   消息钩子.js · **唯一一处**去宿主要「最新一条 AI 消息」
   ------------------------------------------------------------
   作者（2026-10-28 12:21）：
     「如果可以，那就按照你的意思去做。」—— 指的是把读消息这件事抽成一份。

   为什么必须只有一份：
     以前这段逻辑长在 `战斗页` 里。可「AI 说一句、程序落一笔」这条通道
     不止战斗要用 —— 中毒要能解（`@@C`）、好感要给信号、剧情五行要知道场景。
     三处各写一遍，宿主换个版本就会出现「战斗页还能收、HUD 收不到」这种半死状态，
     而界面上一点提示都没有。

   ------------------------------------------------------------
   ⚠️ **接口是猜的，这里把话说死**

   宿主到底有没有 `api.messages`、字段叫什么，**真机没验过**。
   所以这里只做一件事：把能试的都试一遍，拿到 `{id, 角色, 文本}` 就够；
   拿不到就返回 null，**不抛错、不假装成功**。

   验的时候看这一处就够 —— 全项目只有这里碰 `api.messages`。
   ============================================================ */
(function () {
  'use strict';

  function 文(x) { return x == null ? '' : String(x) }

  /**
   * 规整一条消息：不管宿主给什么形状，统一成「id、角色、文本」三样。
   * 认的写法（真机上到底用哪个还不知道，所以都收）：
   *   id:   id / messageId / sequence
   *   角色: role / author / sender / isUser
   *   文本: content(text|body) / text / body
   */
  function 规整消息(x) {
    if (!x || typeof x !== 'object') return null;
    var id = 文(x.id != null ? x.id : (x.messageId != null ? x.messageId : (x.sequence != null ? x.sequence : '')));
    var 角色 = 文(x.role || x.author || x.sender || (x.isUser ? 'user' : 'assistant'));
    var 内容 = x.content;
    if (内容 && typeof 内容 === 'object') 内容 = (内容.text != null ? 内容.text : 内容.body);
    if (内容 == null) 内容 = (x.text != null ? x.text : x.body);
    var 消息 = { id: id, 角色: 角色, 文本: 文(内容), 状态: 文(x.status) };
    if (Number.isSafeInteger(x.sequence) && x.sequence >= 0) 消息.序 = x.sequence;
    return 消息;
  }

  /** 把各种返回形状摊平成消息数组（数组 / {items} / {messages} 都认） */
  function 摊平(p, 列) {
    if (!p) return 列;
    if (Object.prototype.toString.call(p) === '[object Array]') return 列.concat(p);
    if (p.items && p.items.length) return 列.concat(p.items);
    if (p.messages && p.messages.length) return 列.concat(p.messages);
    return 列;
  }

  /**
   * 拉最新一条带文字的 AI 消息（用户那条跳过）。
   * @param api 宿主的 api 对象（页面里那个）
   * @returns {id, 角色, 文本} | null
   *
   * 三条路都试：`getPage`（分页）/ `list`（全量）/ `current`（当前那条）。
   * 哪条通了用哪条 —— 真机只会有其中一两个。
   */
  function 拉最新(api) {
    /* 外层不写 async：接口总表生成器只认 `function 名(`，写 async 它会漏掉这条说明。 */
    return (async function () {
    if (!api || !api.messages) return null;
    var 列 = [];
    try { if (api.messages.getPage) 列 = 摊平(await api.messages.getPage(), 列) } catch (e) {}
    try { if (!列.length && api.messages.list) 列 = 摊平(await api.messages.list(), 列) } catch (e) {}
    try { if (!列.length && api.messages.current) 列 = 摊平([await api.messages.current()], 列) } catch (e) {}
    var 规 = 列.map(规整消息).filter(function (x) { return x && x.id }) ;
    for (var i = 规.length - 1; i >= 0; i--) {
      if (规[i].角色 !== 'user' && 规[i].文本) return 规[i];
    }
    return null;
    })();
  }

  /**
   * 取一条**没吃过**的最新 AI 消息。
   * @param api   宿主 api
   * @param 已吃  上一次吃掉的 id
   * @returns { 消息, 已吃, 新: true|false }
   *
   * 为什么把去重也放这儿：吃了同一条消息两遍的后果很实在 ——
   * `@@G 买=药` 会买两次、`@@C 解=中毒` 会解两次（第二次报「已经没有了」）。
   * 所以「拿」和「去重」必须在一起，谁调都一样。
   */
  function 取新(api, 已吃) {
    return (async function () {
    var m = await 拉最新(api);
    if (!m || !m.id) return { 消息: null, 已吃: 已吃, 新: false };
    if (已吃 && 已吃 === m.id) return { 消息: m, 已吃: 已吃, 新: false };
    return { 消息: m, 已吃: m.id, 新: true };
    })();
  }

  /**
   * 从一段文字里抠出所有 `@@X …@@` 声明（不解析语义，只切块）。
   * 给「只想看看有没有某种声明」的地方用；真解析仍走 `输出协议.解析`。
   */
  function 切声明(文字) {
    var s = 文(文字), 出 = [], re = /@@([A-Z])([^@\n]{0,200}?)@@/g, m;
    while ((m = re.exec(s))) 出.push({ 码: m[1], 体: m[2] });
    return 出;
  }

  var API = { 规整消息: 规整消息, 拉最新: 拉最新, 取新: 取新, 切声明: 切声明 };

  if (typeof window !== 'undefined') window.消息钩子 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
