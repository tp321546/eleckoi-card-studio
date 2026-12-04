/* ============================================================
   条目角色.js · 这条 EJS 是「给 AI 的指令」还是「给 getwi 读的数据」（2026-10-29 · 清单 B-22）
   ------------------------------------------------------------
   作者在 §24 R2 里点的风险：
     「注入是**请求级**的，文档没有『按 agent 角色隔离』这回事」——
     同一份注入会同时进叙事模型和工具型 agent 的眼里。

   平台的解法是条目的 `dynamic_mode`：
     · `standard`      → 渲染结果**直接进上下文**（当正文指令读）
     · `ejs_reference` → **不注入**，只给控制器 `getwi(标题)` 读

   所以判断标准只有一条：
     **这段内容是「对正文的要求」，还是「一份数据」？**
       · 洛托姆面板那种：`<% var _p = getvar('栏_HTML'); if (_p) { %>[PSB_CSS]<%- _p %><% } %>`
         —— 字面只剩一个标记，吐出去的全是 HTML/数字。它每轮进上下文，
         除了烧字，还会让模型以为自己该「演」一段 HTML。→ 应标 reference
       · 战斗·每轮注入那种：满篇「你只负责演」「不报数字」
         —— 这是指令，标成 reference 就等于把说明书藏起来，AI 演不出来。→ 必须 standard

   本模块**只判、只给建议，不改卡**：
   角色是作者的决定（`app.js` 里有那排按钮），程序替他改错了更麻烦。
   ============================================================ */
(function () {
  'use strict';

  var 根 = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 文(x) { return x == null ? '' : String(x).trim() }

  /* 判定「这段字面是在对正文提要求」的词。
     **宁可漏判，不可误判**：误报一次，作者就再也不看这条提示了。
     所以只收真正只出现在指令里的词，不收「他」「说」这种正文常用字。 */
  var 指令词 = /你|您|请|不要|必须|应该|禁止|务必|记住|保持|语气|口吻|人称|扮演|演出|正文|台词|规则|优先|不得|只能|视作|当作/;

  /** 去掉 EJS 标签、HTML 标签、HTML 注释后剩下的「字面」—— 指令只可能藏在这里 */
  function 字面(body) {
    var s = String(body == null ? '' : body);
    s = s.replace(/<%[\s\S]*?%>/g, ' ');          /* EJS 标签整段去掉 */
    s = s.replace(/<!--[\s\S]*?-->/g, ' ');        /* HTML 注释 */
    s = s.replace(/<[^>]{0,200}>/g, ' ');          /* HTML 标签 */
    s = s.replace(/&[a-z#0-9]{2,8};/gi, ' ');      /* 实体 */
    return s.replace(/\s+/g, ' ').trim();
  }

  /** 有没有「读变量」的动作（`getvar('x')` / `getwi('x')`） */
  function 有读(body) { return /get(?:var|wi)\s*\(/.test(String(body == null ? '' : body)) }

  /**
   * 判一条：`{纯, 建议, 级别, 话, 字面长}`。
   *   · 纯数据 + 现在 standard → 建议 `ejs_reference`，级别 `提示`（省字，不是错）
   *   · 有指令 + 现在 reference → 建议 `standard`，级别 `bad`（AI 收不到，演不出来）
   */
  function 判(条) {
    var e = 条 || {};
    var c = (e.content && typeof e.content === 'object') ? e.content : {};
    var mode = c.mode === 'ejs' ? 'ejs' : 'plain_text';
    var role = c.role === 'ejs_reference' ? 'ejs_reference' : 'standard';
    var body = String(e.body == null ? '' : e.body);
    var 出 = { 纯: false, 建议: role, 级别: '', 话: '', 字面长: 0, 模式: mode, 角色: role };

    /* 非 EJS：正文就是死文字，按设定读 —— 不在这一条的射程内 */
    if (mode !== 'ejs') return 出;

    var 面 = 字面(body);
    出.字面长 = 面.length;
    var 有指令 = 指令词.test(面);
    var 是纯 = 有读(body) && !有指令 && 面.replace(/[\s·|｜\-—:：,，。.!！?？[\]【】()（）]/g, '').length <= 40;
    出.纯 = 是纯;

    if (是纯 && role !== 'ejs_reference') {
      出.建议 = 'ejs_reference';
      出.级别 = '提示';
      出.话 = '这条 EJS 看起来是**纯数据**（字面只剩标记，读的是变量）—— 现在标「动态控制器」，' +
        '它每轮都进 AI 上下文。若只有控制器 / 工具读它，改成「引用设定」可省一份注入；' +
        '若 AI 需要亲眼看这份数据，就别改。';
      return 出;
    }
    if (!是纯 && role === 'ejs_reference') {
      出.建议 = 'standard';
      出.级别 = 'bad';
      出.话 = '这条 EJS 里有**对正文的要求**，却标成了「引用设定」—— 引用设定不注入，' +
        'AI 根本收不到它，这段演出要求等于没写。改回「动态控制器」，或者把指令挪到别的条目。';
      return 出;
    }
    return 出;
  }

  /** 整卡扫一遍：`{条们:[{id,标题,建议,级别,话}], 统计:{ejs条数, reference数, 纯数据未标, 藏了指令}}` */
  function 查(卡) {
    var 条们 = [];
    try { 条们 = (卡 && Array.isArray(卡.entries)) ? 卡.entries : [] } catch (e) { 条们 = [] }
    var 出 = [], 统计 = { ejs条数: 0, reference数: 0, 纯数据未标: 0, 藏了指令: 0 };
    条们.forEach(function (e) {
      if (!e) return;
      var c = (e.content && typeof e.content === 'object') ? e.content : {};
      if (c.mode !== 'ejs') return;
      统计.ejs条数++;
      if (c.role === 'ejs_reference') 统计.reference数++;
      var q = 判(e);
      if (!q.级别) return;
      if (q.建议 === 'ejs_reference') 统计.纯数据未标++;
      if (q.建议 === 'standard') 统计.藏了指令++;
      出.push({ id: 文(e.id || e.short), 标题: 文(e.title), 建议: q.建议, 级别: q.级别, 话: q.话 });
    });
    return { 条们: 出, 统计: 统计 };
  }

  /** 自检：四种典型（HUD / 指令 / 藏起来的指令 / 非 EJS） */
  function 自检() {
    var 错 = [];
    var hud = { title: '面板', content: { mode: 'ejs' }, body: "<% var _p = getvar('栏_HTML'); if (_p) { %>[PSB_CSS]<%- _p %><% } %>" };
    var a = 判(hud);
    if (!a.纯 || a.建议 !== 'ejs_reference') 错.push('纯数据 EJS 没被判成 reference 建议');
    var 战 = { title: '注入', content: { mode: 'ejs' }, body: '<% if (getvar("战斗_回合")) { %>\n【第 <%- getvar("战斗_回合") %> 回合】\n<% } %>你只负责演，不报数字' };
    var b = 判(战);
    if (b.纯 || b.建议 !== 'standard') 错.push('带指令的 EJS 被误判成纯数据');
    var 藏 = { title: '藏', content: { mode: 'ejs', role: 'ejs_reference' }, body: '<% var x = getvar("a") %>你必须照着演，不要报数字' };
    var c2 = 判(藏);
    if (c2.级别 !== 'bad' || c2.建议 !== 'standard') 错.push('reference 里藏指令没报 bad');
    var d = 判({ title: '死文字', content: { mode: 'plain_text' }, body: '他站在门口' });
    if (d.级别) 错.push('非 EJS 不该出建议');
    return 错;
  }

  var API = { 判: 判, 查: 查, 字面: 字面, 有读: 有读, 自检: 自检 };
  根.条目角色 = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
