/* 体检注册表-过渡期白名单：本文件里还有手拼的体检项/一键修对象，分批迁入 prototype/体检注册表.js；迁移完成前守卫测试放行。 */
/* ============================================================
   关系阶段.js · galgame「人物好感设定」（2026-10-19）
   ------------------------------------------------------------
   用户（2026-10-19）：「想要『人物好感设定』。每个角色六档表现，
   程序每轮按阶段表算当前阶段，把那一节自动塞进提示词 —— 不靠 AI 去设定库检索。」

   双轨设计（Lead 2026-10-19 修正后）：
     ① **真源 = 结构化卡内数据**：CARDINFO.关系阶段表现（vault/card.json）
        { 角色: { 性格, 优缺点, 爱好, 阶段: [{名,行为,称呼,台词,边界}×六档], 条目{注入,快照} } }
        对话框直接读写它；导出/换数据都跟着卡走。
     ② **运行时自动注入**：保存时自动生成一条「每轮注入」EJS 条目
        （触发方式 = 按需查询：ElecKoi 每轮都会渲染它，渲染结果进「必读设定」——
         AI 不检索也必须看到）。EJS 里按阶段表比较 getvar('好感度_<角色>')，
        当前是哪一档就只输出那一档那一节。**不靠 AI 记忆、不靠检索。**
     ③ **设定库快照词条 = 可选视图**：默认同时生成一条只读快照
        「<角色>·关系阶段表现」（六档全文 + 每档判定条件 + 关键词 = 角色名 + 各阶段名），
        内容随结构化数据更新；作者可以在对话框里关掉。
     ④ 变量自动补齐：好感度_<角色>（数字 -99~100）、关系_<角色>（枚举六档，初值第一档）。
     ⑤ 体检：缺档 / 缺变量 / 注入条目缺失或过期 / 快照关键词漏阶段名 → 黄红项 + 一键修。

   **只对 galgame 卡生效**（Lead 2026-10-19 补）：按钮只在 galgame 的「数值与难度」
   面板里出现；普通卡下不开对话框、不生成变量/EJS/条目、体检一条都不报。
   （入口在 storymap-galgame.js 的 画参数面板，那里本来就 是g() 守着。）

   现有设施复用：GAL套件.阶段表()（数值常量.json 生成物，唯一真源）、
   STORE.create/save/saveVars/saveCard、CARD.entries、VARS、体检框架（storymap-linked）。
   ============================================================ */
(function () {
  'use strict';

  var 数据键 = '关系阶段表现';


  var C0 = String.fromCharCode(10);
  var 注入标记 = '<%# 由「💗 人物好感设定」自动生成';
  /* 反引号：避免在生成器/测试里被多层字符串转义搞坏，统一由字符码拼 */
  var 反引 = String.fromCharCode(96);

  function 逃(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : '&quot;'));
    });
  }
  function 问号(s) { return (typeof 问 === 'function') ? 问(s) : ''; }
  function 说(话) { try { if (typeof 说一句 === 'function') 说一句(话); else console.log(话) } catch (e) {} }
  function 深(o) { try { return JSON.parse(JSON.stringify(o)) } catch (e) { return o } }
  function 读CARDINFO() { try { return (typeof CARDINFO !== 'undefined' && CARDINFO) ? CARDINFO : null } catch (e) { return null } }
  function 读VARS() { try { return (typeof VARS !== 'undefined' && VARS) ? VARS : null } catch (e) { return null } }
  function 读CARD() { try { return (typeof CARD !== 'undefined' && CARD) ? CARD : null } catch (e) { return null } }
  function 是g卡() {
    try { return !!(typeof STORY !== 'undefined' && STORY && STORY.图 && STORY.图.模式 === 'galgame') } catch (e) { return false }
  }
  function 套件() { try { return (typeof GAL套件 !== 'undefined' && GAL套件) ? GAL套件 : null } catch (e) { return null } }
  function 演法模块() { try { return (typeof 演法 !== 'undefined' && 演法) ? 演法 : null } catch (e) { return null } }

  /* ============================================================
     关系阶段注入范围（2026-11-26 · 独审范围修复）
     ------------------------------------------------------------
     卡字段：关系阶段表现.注入范围 = {
       启用: true,
       远程对话: { "节点id": ["角色A", "角色B"] }
     }
     现场只认 storymap 节点作者已经填好的「场景 / 人物」；当前节点只认
      宿主变量「当前节点」。远程双方必须是作者按节点 id 明示的名单。
      不扫聊天字词、不按好感或进度推断在场；缺证据时新卡整条不注入。
      未启用时整条注入保持老行为；但角色自己的「情境提示」不跟着豁免：
      生成时另用独立在场守卫，按当前图现场 / 作者明示远程包住提示。
      全局开关开着时复用整条注入已有的外层，不再套第二层。
      K3.1 的显眼控件消费下面的规范/诊断 API。
      ============================================================ */
  function 对象(value) { return !!(value && typeof value === 'object' && !Array.isArray(value)) }
  function 净名(value) { return String(value == null ? '' : value).trim() }
  function 唯一们(rows) {
    var out = [];
    (Array.isArray(rows) ? rows : []).forEach(function (row) {
      var name = 净名(row);
      if (name && out.indexOf(name) < 0) out.push(name);
    });
    return out;
  }
  function 人物名(value) {
    if (typeof value === 'string') return 净名(value);
    if (!对象(value)) return '';
    return 净名(value.角色 || value.名字);
  }
  function 规范远程名单(value) {
    if (Array.isArray(value)) return 唯一们(value.map(人物名));
    if (!对象(value)) return [];
    return 唯一们((Array.isArray(value.人物) ? value.人物 : []).map(人物名));
  }
  function 规范注入范围(original) {
    var source = 对象(original) ? original : {};
    var remote = Object.create(null), raw = 对象(source.远程对话) ? source.远程对话 : {};
    Object.keys(raw).forEach(function (key) {
      var id = 净名(key);
      if (id) remote[id] = 规范远程名单(raw[key]);
    });
    return { 启用: source.启用 === true, 远程对话: remote };
  }
  function 当前图() { try { return (typeof STORY !== 'undefined' && STORY && STORY.图) ? STORY.图 : null } catch (e) { return null } }
  function 关系节点们(graph, scope) {
    var range = 规范注入范围(scope), out = [];
    if (!对象(graph) || !Array.isArray(graph.节点)) return out;
    graph.节点.forEach(function (raw) {
      if (!对象(raw)) return;
      var id = 净名(raw.id);
      if (!id) return;
      var scene = 净名(raw.场景);
      var physical = 唯一们((Array.isArray(raw.人物) ? raw.人物 : []).map(人物名));
      var remote = (range.远程对话[id] || []).slice();
      var participants = 唯一们(physical.concat(remote));
      out.push({
        id: id, 标题: 净名(raw.标题), 场景: scene,
        现场: physical, 远程: remote, 参与人: participants,
        可确认: !!scene && participants.length > 0,
        缺场景: !scene, 缺参与人: !!scene && participants.length === 0
      });
    });
    return out;
  }
  function EJS字串(value) {
    return JSON.stringify(String(value == null ? '' : value)).replace(/[<>&!\u2028\u2029]/g, function (c) {
      return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4);
    });
  }
  /* 原生正则路径没有插件过滤，靠这段生成期守卫读取同一个「当前节点」。
     _e 前缀是关系 EJS 既有的程序中间量规矩；不用 || / !，也不复制阶段正文。 */
  function 在场节点计(角色, options) {
    var o = options || {};
    var range = 规范注入范围(o.注入范围 === undefined ? 读数据().注入范围 : o.注入范围);
    var graph = o.图 === undefined ? 当前图() : o.图;
    var 显示名 = 净名(o.关系配置?.角色?.[角色]?.显示名 || o.显示名) || 角色;
    var 有图 = 对象(graph) && Array.isArray(graph.节点);
    var nodes = 有图 ? 关系节点们(graph, range).filter(function (node) {
      return node.可确认 && (node.参与人.includes(角色) || node.参与人.includes(显示名));
    }) : [];
    return { range: range, graph: graph, 有图: 有图, nodes: nodes };
  }
  function 生成在场守卫(角色, options) {
    var 计 = 在场节点计(角色, options);
    if (!计.range.启用) return null;
    var lines = [
      '<%# 在场范围：只认当前节点的人物与作者明示的远程双方；缺场景或参与人不注入 %>',
      '<% var _e在场 = false; %>'
    ];
    计.nodes.forEach(function (node) {
      lines.push('<% if (getvar(\'当前节点\') === ' + EJS字串(node.id) + ') { _e在场 = true; } %>');
    });
    lines.push('<% if (_e在场 === true) { %>');
    return { 头: lines.join(C0), 尾: '<% } %>' };
  }
  /* 情境提示自己的在场守卫（2026-11-26 · T36 独审整改）：
     它不读全局「注入范围.启用」：情境提示是作者写的私下经历，只要卡里配了，
     就必须按当前图的现场 / 作者明示远程证明角色在场；缺图、缺场景或没有
     任何可确认参与节点时整段不生成，宁可不输出也不漏给未参与者。
     标记/中间量都跟 lib-galgame-stage-inject 的整词条机器守卫分开：
     原生导出只认那一套外层标记，不能把这段误当整条守卫去替换而留下旧条件。
     导出侧目前只重建整词条外层守卫；本段独立守卫在导图变更后的刷新属于
     共享文件接线，需单独交接（见 lib-galgame-stage-inject 的换在场守卫）。 */
  var 情境守卫标记 = '<%# 情境提示独立在场：只认当前节点作者填的场景/人物与明示远程；缺图或缺参与人不输出 %>';
  var 情境守卫头 = '<% var _e情境在场 = false; %>';
  var 情境守卫开 = '<% if (_e情境在场 === true) { %>';
  var 情境守卫闭 = '<% } %>';
  function 生成情境在场守卫(角色, options) {
    var 计 = 在场节点计(角色, options);
    if (!计.有图 || !计.nodes.length) return null;
    var lines = [情境守卫标记, 情境守卫头];
    计.nodes.forEach(function (node) {
      lines.push('<% if (getvar(\'当前节点\') === ' + EJS字串(node.id) + ') { _e情境在场 = true; } %>');
    });
    lines.push(情境守卫开);
    return { 头: lines.join(C0), 尾: 情境守卫闭 };
  }
  function 读注入范围() { return 规范注入范围(读数据().注入范围) }
  function 注入范围诊断(data, graph) {
    var d = data || 读数据(), g = graph === undefined ? 当前图() : graph;
    var range = 规范注入范围(d.注入范围), nodes = 关系节点们(g, range);
    var ready = nodes.filter(function (node) { return node.可确认 });
    var ids = nodes.map(function (node) { return node.id });
    var roles = Object.keys((d && d.角色) || {});
    return {
      启用: range.启用,
      缺图: !对象(g) || !Array.isArray(g.节点),
      可确认节点: ready.map(function (node) { return node.id }),
      缺场景: nodes.filter(function (node) { return node.缺场景 }).map(function (node) { return node.id || node.标题 }),
      缺参与人: nodes.filter(function (node) { return node.缺参与人 }).map(function (node) { return node.id || node.标题 }),
      未知远程节点: Object.keys(range.远程对话).filter(function (id) { return ids.indexOf(id) < 0 }),
      角色无确认节点: roles.filter(function (role) {
        var 显示名 = 净名(d.角色[role]?.显示名) || role;
        return !ready.some(function (node) { return node.参与人.includes(role) || node.参与人.includes(显示名); });
      })
    };
  }
  /* K3.1 作者控件/API 的真实保存入口：仍走关系阶段写入与 STORE.saveCard，
     同时重生成每轮 EJS，避免只存开关但旧条目继续全角色注入。 */
  function 保存注入范围(range) {
    var d = 当前卡数据();
    d.注入范围 = 规范注入范围(range);
    if (草稿) 草稿 = d;
    return 写入(d).then(function (result) {
      if (!result || result.ok !== true) return result;
      return { ok: true, 话: '关系阶段注入范围已保存；每轮注入已按当前节点参与人重生成。', 数据: result.数据 };
    });
  }

  /* ============================================================
     **末尾两句：笔法 + 防抄**（2026-10-29 · 清单 B-16）
     ------------------------------------------------------------
     作者（2026-10-28）：「在这些所有 ejs 注入里面，都要强调一句话……」
     所以 galgame 这一串每轮注入（日常印象 / 角色 / 推进 / 主角）每条末尾
     都要这两句，**文案只在 `演法.js`**，这里只调。

     为什么放**最后**：模型对靠近输出位的指令更当回事（同一理由见 `数据装配`）。
     为什么本文件不自己写一句：十处各写一套就会互相矛盾，而作者看不出是哪句
     在打架 —— 真源只有一个（门禁 `演法` B 组钉住）。

     参数 `版`：`'galgame'` 用日常三步（起/接/落）与「演法指引」框；
     其它值用战斗三步（出手/接触/结果）与「事实」框。
     ============================================================ */
  function 挂演法(行, 版) {
    var Y = 演法模块();
    if (!Y || !行) return 行;
    var 日常 = (版 === 'galgame');
    var 笔 = 日常 && typeof Y.总则演法 === 'function' ? Y.总则演法()
      : (typeof Y.总则 === 'function' ? Y.总则() : '');
    var 抄 = 日常 && typeof Y.防抄演法 === 'function' ? Y.防抄演法()
      : (typeof Y.防抄 === 'function' ? Y.防抄() : '');
    if (笔) 行.push(笔);
    if (抄) 行.push(抄);
    return 行;
  }


  /* ============================================================
     **每轮注入那一条的标题：和普通卡共用**（2026-10-28 · 作者口径）
     ------------------------------------------------------------
     作者：「普通卡的好感度阶段和 galgame 的好感度阶段可以共用一个格式，
           一个设定库词条……只不过切换的时候注意内部的插入内容切换过来就行。」

     所以标题**不带模式名**：`好感·<角色>·每轮注入`。
     真源在 `好感.统一题`（那边先载入），这里只做一次转发 + 兜底 ——
     两处各拼一份标题，迟早在分隔符或词序上分叉，而分叉时两边都不报错。

     兜底为什么写死同一个形状：`好感` 没载入时（比如只跑这一页的门禁）
     也必须拿到**同一个标题**，否则又会建出第二条。
     ============================================================ */
  function 注入题(角色) {
    try {
      if (typeof 好感 !== 'undefined' && 好感 && typeof 好感.统一题 === 'function') {
        var t = 好感.统一题(角色);
        if (t) return t;
      }
    } catch (e) {}
    return 页名('好感', 角色, '每轮注入');
  }

  /* ---------------- 阶段表（唯一真源：数值常量.json 生成物） ---------------- */
  function 阶段表() {
    var k = 套件();
    if (!k || typeof k.阶段表 !== 'function') return [];
    var 表 = [];
    try { 表 = k.阶段表() || [] } catch (e) { return [] }
    if (!Array.isArray(表)) return [];
    return 表.filter(function (s) {
      return s && typeof s.起 === 'number' && typeof s.止 === 'number' && String(s.名 == null ? '' : s.名).trim();
    }).slice().sort(function (a, b) { return Number(a.起) - Number(b.起) });
  }
  /* 导图页不一定先去过「美化页」—— 数值生成物可能还没载入。
     这里按需让 GAL套件 读一次 /数值常量.json，读完再让对话框重画。 */
  function 载入阶段表(然后) {
    if (阶段表().length) { if (然后) 然后(true); return }
    var k = 套件();
    if (!k || typeof k.载入 !== 'function') { if (然后) 然后(false); return }
    try {
      k.载入(function () { if (然后) 然后(阶段表().length > 0) });
    } catch (e) { if (然后) 然后(false) }
  }
  function 档名们(表) { return (表 || 阶段表()).map(function (s) { return String(s.名) }) }
  function 区间文(s) { return s ? (String(s.起) + ' ~ ' + String(s.止)) : '' }
  function 范围文(表) { 表 = 表 || 阶段表(); return 表.length ? (String(表[0].起) + ' ~ ' + String(表[表.length - 1].止)) : '' }

  /* 六档每一档要写的四项（键 = 数据里的键，值 = 界面上的字样） */
  function 字段们() { return [['行为', '行为'], ['称呼', '称呼'], ['台词', '台词倾向'], ['边界', '亲密边界']] }

  /* ---------------- 角色清单（变量表 + 本卡角色条目 + 已有结构数据） ---------------- */
  function 角色清单() {
    var 出 = [], 有 = {};
    function 加(x) {
      x = String(x == null ? '' : x).trim();
      if (!x || 有[x]) return;
      有[x] = true; 出.push(x);
    }
    var V = 读VARS();
    try { ((V && V.variables) || []).forEach(function (v) { var m = /^(?:好感度|关系)_(.+)$/.exec(String((v && v.title) || '')); if (m) 加(m[1]) }) } catch (e) {}
    var C = 读CARD();
    try { ((C && C.entries) || []).forEach(function (e) { if (e && e.board === 'entity') 加(e.title) }) } catch (e) {}
    var d = 读数据();
    Object.keys(d.角色 || {}).forEach(加);
    return 出.sort(function (a, b) { try { return a.localeCompare(b, 'zh') } catch (e) { return a < b ? -1 : 1 } });
  }

  /* ---------------- 结构化数据：读 / 规范 / 写 ---------------- */
  function 空档(名) { return { 名: String(名 || ''), 行为: '', 称呼: '', 台词: '', 边界: '', 子档: null } }
  function 规范子档(x) {
    x = (x && typeof x === 'object') ? x : {};
    return {
      名: String(x.名 == null ? '' : x.名),
      起: isFinite(Number(x.起)) ? Math.round(Number(x.起)) : null,
      止: isFinite(Number(x.止)) ? Math.round(Number(x.止)) : null,
      行为: String(x.行为 == null ? '' : x.行为),
      称呼: String(x.称呼 == null ? '' : x.称呼),
      台词: String(x.台词 == null ? '' : x.台词),
      边界: String(x.边界 == null ? '' : x.边界)
    };
  }
  function 规范阶段性格变化(原, 标签们) {
    var 出 = Object.create(null);
    if (!对象(原) || !Array.isArray(标签们)) return 出;
    标签们.forEach(function (标签) {
      if (!Object.prototype.hasOwnProperty.call(原, 标签)) return;
      var 句 = typeof 原[标签] === 'string' ? 原[标签].trim() : '';
      if (句 && 句.length <= 48 && !/[<>\r\n\u2028\u2029]/.test(句)) 出[标签] = 句;
    });
    return 出;
  }
  function 规范一档(x, 标签们) {
    x = (x && typeof x === 'object') ? x : {};
    var 档 = {
      名: String(x.名 == null ? '' : x.名),
      行为: String(x.行为 == null ? '' : x.行为),
      称呼: String(x.称呼 == null ? '' : x.称呼),
      台词: String(x.台词 == null ? '' : x.台词),
      边界: String(x.边界 == null ? '' : x.边界),
      子档: null
    };
    if (x.子档 && typeof x.子档 === 'object' && x.子档.开 === true) {
      档.子档 = { 开: true, 档们: (Array.isArray(x.子档.档们) ? x.子档.档们 : []).map(规范子档) };
    }
    var 偏 = 规范阶段性格变化(x.性格变化, 标签们);
    if (Object.keys(偏).length) 档.性格变化 = 偏;
    return 档;
  }
  /* 系统自动生成的两个子档区间：父档从中点剖开，无缝、无重叠、不越界 */
  function 自动子档(父) {
    父 = 父 || {};
    var 起 = Number(父.起), 止 = Number(父.止);
    if (!isFinite(起) || !isFinite(止) || 起 > 止) return [];
    var 中 = Math.floor((起 + 止) / 2);
    return [
      { 名: String(父.名) + '·前', 起: 起, 止: 中, 行为: '', 称呼: '', 台词: '', 边界: '' },
      { 名: String(父.名) + '·后', 起: 中 + 1, 止: 止, 行为: '', 称呼: '', 台词: '', 边界: '' }
    ];
  }
  /* 给父档拆子档：区间一律系统生成；作者写过的文字按位置保留 */
  function 拆父档(父, 旧) {
    var 制 = 自动子档(父), 旧们 = (旧 && Array.isArray(旧.档们)) ? 旧.档们 : [];
    制.forEach(function (s, i) {
      var o = 旧们[i] || {};
      var 名 = String(o.名 == null ? '' : o.名).trim();
      if (名) s.名 = 名;
      ['行为', '称呼', '台词', '边界'].forEach(function (k) { s[k] = String(o[k] == null ? '' : o[k]) });
    });
    return { 开: true, 档们: 制 };
  }
  function 子档开(父档数据) { return !!(父档数据 && 父档数据.子档 && 父档数据.子档.开 === true) }
  /* 子档体检：越界 / 空洞 / 重叠 / 缺档 —— 返回 null 或 {类, 说} */
  function 子档问题(父, 父档数据) {
    var 子们 = (父档数据 && 父档数据.子档 && Array.isArray(父档数据.子档.档们)) ? 父档数据.子档.档们 : null;
    if (!子们 || 子们.length !== 2) return { 类: '缺档', 说: '拆了子档但不是两个（实际 ' + (子们 ? 子们.length : 0) + ' 个）' };
    var a = 子们[0], b = 子们[1];
    if (!isFinite(a.起) || !isFinite(a.止) || !isFinite(b.起) || !isFinite(b.止)) return { 类: '缺档', 说: '子档区间没填全' };
    var 父起 = Number(父.起), 父止 = Number(父.止);
    var 类们 = [];
    if (a.起 < 父起 || b.止 > 父止 || a.止 > 父止 || b.起 < 父起) 类们.push('越界');
    if (a.止 >= b.起) 类们.push('重叠');
    else if (a.止 + 1 !== b.起) 类们.push('空洞');
    if (a.起 !== 父起 || b.止 !== 父止) 类们.push('空洞');
    if (!类们.length) return null;
    var 用 = [];
    类们.forEach(function (x) { if (用.indexOf(x) < 0) 用.push(x) });
    return { 类: 用.join('/'), 说: 用.join(' / ') };
  }

  /* ============================================================
     详细人设（2026-10-19 · 用户要求）
     ------------------------------------------------------------
     每位 NPC 一组**选填**的普通资料，存 关系阶段表现.角色.<名>.人设{...}；
     空着没关系；导出 / 导入原样透传。
     ============================================================ */
  var 人设字段们 = [
    ['年龄设定', '年龄设定（仅记录）'], ['外貌', '外貌'], ['性格', '性格'],
    ['说话风格', '说话风格 / 口癖'], ['喜好', '喜好'], ['忌讳', '忌讳'],
    ['背景经历', '背景经历'], ['秘密', '秘密 / 暗线'], ['互动边界', '互动边界（可接受 / 拒绝）']
  ];
  function 规范人设(原) {
    原 = (原 && typeof 原 === 'object' && !Array.isArray(原)) ? 原 : {};
    var 出 = {};
    人设字段们.forEach(function (f) { 出[f[0]] = String(原[f[0]] == null ? '' : 原[f[0]]); });
    /* 九项之外的自定义条目：纯文本，名字 + 内容（内容 ≤500 字） */
    出.自定义 = (Array.isArray(原.自定义) ? 原.自定义 : []).map(function (x) {
      x = (x && typeof x === 'object') ? x : { 名: String(x == null ? '' : x) };
      return {
        名: String(x.名 == null ? '' : x.名).trim().slice(0, 40),
        内容: String(x.内容 == null ? '' : x.内容).trim().slice(0, 自定义内容上限)
      };
    }).filter(function (x) { return x.名 || x.内容; });
    return 出;
  }
  /* ---------- 人物词条里的「详细人设」受控小节（方案 B） ----------
     不新增独立词条：保存时只替换该角色人物词条里这一段；
     标记外的正文一个字都不动。格式固定（作者 / AI / 体检都认它）。 */
  var 自定义内容上限 = 500;      /* 每条自定义条目的纯文本上限（用户要求 ≤500 字） */
  var 自定义摘要条数 = 3;        /* 作者接口沿用历史的预览条数设置 */
  var 角色名规则 = /^[\u4e00-\u9fa5A-Za-z0-9_]+$/;
  var 公开人设字段 = ['外貌', '性格', '互动边界', '说话风格', '喜好', '忌讳', '年龄设定'];
  var 人设小节起 = '<!-- 详细人设:自动生成，请勿手改 -->';
  var 人设公开标记 = '<!-- 详细人设:公开投影 -->';
  var 人设小节止 = '<!-- /详细人设 -->';
  var 人设小节标题 = '## 详细人设（自动生成）';
  function 新人物词条说明(角色) {
    /* 「在哪」要说对（2026-10-24 合并之后，入口搬到日常模组了）：
       旧文案写的是「💗 人物好感设定 → 📋 详细人设」—— 作者照着找不到。 */
    return '（这条人物词条由「日常模组 → 二、人物与关系 → 详细人设」维护。末尾「' +
      人设小节标题.slice(3) + '」取你填写的公开内容，请勿手改。）';
  }
  /* 生成小节文本；九项全空（= 没有详细人设）返回 '' */
  function 生成人设小节(角色数据, 选项) {
    选项 = 选项 || {};
    var r = 规范角色数据('', 角色数据 || {});
    var 人 = 规范人设(r.人设);
    var 行 = [人设小节起, 人设公开标记, 人设小节标题, ''];
    var 有几项 = 0;
    公开人设字段.forEach(function (键) {
      var v = String(人[键] || '').trim();
      if (!v && !选项.骨架) return;
      有几项++;
      行.push('- ' + 键 + '：' + v);
    });
    if (!有几项) return '';
    行.push('', 人设小节止);
    return 行.join(C0);
  }
  function 提取人设小节(正文) {
    var t = String(正文 == null ? '' : 正文);
    var i = t.indexOf(人设小节起);
    if (i < 0) return '';
    var j = t.indexOf(人设小节止, i);
    if (j < 0) return '';
    return t.slice(i, j + 人设小节止.length);
  }
  /* 只替换标记之间；标记外原样保留。小节传 '' = 删掉这一段（接缝处多余空行收掉） */
  function 替换人设小节(正文, 小节) {
    var t = String(正文 == null ? '' : 正文);
    var i = t.indexOf(人设小节起), j = t.indexOf(人设小节止);
    if (i >= 0 && j > i) {
      var 前 = t.slice(0, i), 后 = t.slice(j + 人设小节止.length);
      if (!小节) {
        前 = 前.replace(/\n+$/, ''); 后 = 后.replace(/^\n+/, '');
        return 前 + (前 && 后 ? C0 + C0 : '') + 后;
      }
      return 前 + 小节 + 后;
    }
    if (!小节) return t;
    var 基 = t.replace(/\s+$/, '');
    return (基 ? 基 + C0 + C0 : '') + 小节;
  }
  /* 人物词条分类：board=entity；子为空兼容旧卡，明确的非 person_main 子类不碰。 */
  function 是人物词条(e) {
    if (!e || e.board !== 'entity') return false;
    var 子 = String(e['子'] == null ? (e.sub == null ? '' : e.sub) : e['子']).trim();
    return !子 || 子 === 'person_main' || 子 === 'person_minor';
  }
  function 人物词条ID(条) {
    if (!条) return '';
    var id = 条.short == null ? 条.id : 条.short;
    return String(id == null ? '' : id).trim();
  }
  function 角色词条ID(角色数据) {
    if (!角色数据 || typeof 角色数据 !== 'object') return '';
    var id = 角色数据.词条ID == null ? 角色数据.人物词条ID : 角色数据.词条ID;
    return String(id == null ? '' : id).trim();
  }
  function 记角色词条(角色数据, 条) {
    var id = 人物词条ID(条);
    if (角色数据 && typeof 角色数据 === 'object' && id) 角色数据.词条ID = id;
    return id;
  }
  /* 解析写回目标：已绑定只按 ID；旧卡只在“已识别人物”里唯一同名时补绑定。
     返回 状态：已绑定 / 绑定失效 / 没匹配 / 歧义 / 无ID。 */
  function 解析人名词条(名, 角色数据) {
    var C = 读CARD();
    var 名文 = String(名 == null ? '' : 名).trim();
    if (!名文 || !C || !Array.isArray(C.entries)) return { 状态: '没匹配', 条: null };
    var r = 角色数据 || null;
    if (!r) {
      try {
        var 数据 = 草稿 || 读数据();
        if (数据 && 数据.角色 && 数据.角色[名文]) r = 数据.角色[名文];
      } catch (e) {}
    }
    var 绑定 = 角色词条ID(r);
    if (绑定) {
      var 已绑 = null;
      C.entries.some(function (e) {
        if (!是人物词条(e) || 人物词条ID(e) !== 绑定) return false;
        已绑 = e;
        return true;
      });
      return 已绑 ? { 状态: '已绑定', 条: 已绑, 绑定: 绑定 } : { 状态: '绑定失效', 条: null, 绑定: 绑定 };
    }
    var 候选 = C.entries.filter(function (e) {
      if (!是人物词条(e)) return false;
      var 键 = [e.title].concat(Array.isArray(e.aliases) ? e.aliases : [], Array.isArray(e['关联']) ? e['关联'] : []);
      return 键.some(function (x) { return String(x == null ? '' : x).trim() === 名文 });
    });
    if (候选.length === 1 && 人物词条ID(候选[0])) {
      记角色词条(r, 候选[0]);
      return { 状态: '已绑定', 条: 候选[0], 绑定: 人物词条ID(候选[0]) };
    }
    if (候选.length === 1) return { 状态: '无ID', 条: null };
    return { 状态: 候选.length ? '歧义' : '没匹配', 条: null };
  }
  /* 找该角色的人物词条：只认人物分类；已绑定走 ID，旧卡仅唯一同名时补绑定。 */
  function 找人名词条(名, 角色数据) {
    return 解析人名词条(名, 角色数据).条;
  }
  /* 旧机制清理：删掉本工具早先生成的独立「<角色>·详细人设」只读快照（靠正文标记认，作者的词条不动） */
  async function 清理旧人设快照(名) {
    var C = 读CARD();
    if (!C || !Array.isArray(C.entries)) return 0;
    var 删 = 0;
    var 旧们 = C.entries.slice();
    for (var i = 0; i < 旧们.length; i++) {
      var e = 旧们[i];
      if (!e) continue;
      if (String(e.title == null ? '' : e.title) !== String(名) + '·详细人设') continue;
      if (String(e.body || '').indexOf('自动生成 · 只读快照') < 0) continue;
      if (await 删条目(e)) 删++;
    }
    return 删;
  }
  function 当前卡数据() {
    if (草稿 && 界面.盒 && 草稿.角色 && typeof 草稿.角色 === 'object') return 草稿;
    return 读数据();
  }

  /* ---------- 人物词条格式唯一真源：prototype/人物词条规范.js ----------
     本文件不写 <人物>/<标签>/<性格>/<演法> 字面模板；解析 / 写回 / 校验一律调模块。 */
  function 规范模块() { try { return (typeof 人物词条规范 !== 'undefined' && 人物词条规范) ? 人物词条规范 : null } catch (e) { return null } }
  function 条目模块() { try { return (typeof 词条接口 !== 'undefined' && 词条接口) ? 词条接口 : null } catch (e) { return null } }
  function 变量模块() { try { return (typeof 变量接口 !== 'undefined' && 变量接口) ? 变量接口 : null } catch (e) { return null } }
  function 页名() {
    var m = 条目模块();
    var 们 = Array.prototype.slice.call(arguments).filter(function (x) { return x !== null && x !== undefined && String(x) !== '' });
    return m ? m.页名(们[0], 们[1], 们[2]) : 们.join('\u00b7');
  }
  function 图谱库() { try { return 规范日常((草稿 || 读数据()).日常).标签库 } catch (e) { return [] } }
  function 归一标签逗号(s) { var m = 规范模块(); return m ? m.标签归一(s) : String(s == null ? '' : s) }
  function 解析人物词条(文本, 库) {
    var m = 规范模块();
    if (m) return m.解析人物词条(文本, 库 || 图谱库());
    return { 名字: '', 性别: '', 标签: [], 建议标签: [], 性格文本: '', 喜恶: '', 演法: '', 有标签行: false, 来源: '无', 问题: [] };
  }
  function 写回标签行(正文, 标签们, 待确认标签) {
    var m = 规范模块();
    if (!m) return String(正文 == null ? '' : 正文);
    return m.写回标签(正文, (标签们 || []).concat((待确认标签 || []).map(function (x) { return String(x) + '?' })));
  }
  function 校验词条(文本, 库, 卡型) { var m = 规范模块(); return m ? m.校验人物词条(文本, 库 || 图谱库(), 卡型) : [] }

  /* ---------- 标签识别（词条正文 / 人设文字 / AI 返回共用） ----------
     规则：标签库名称出现即命中；常见同义词（嘴硬/心软…）出现时把「原词」当建议标签。
     词条里的 <性格>/<喜恶>/<演法> 只取标签内文本与属性值，不把整篇正文扫进去。 */
  function 从文本识标签(文本, 库) {
    库 = Array.isArray(库) ? 库 : 日常默认标签库;
    var t = String(文本 == null ? '' : 文本);
    var 出 = [];
    function 加(x) { x = String(x == null ? '' : x).trim().slice(0, 12); if (x && 出.indexOf(x) < 0) 出.push(x) }
    库.forEach(function (x) { if (x && t.indexOf(x) >= 0) 加(x) });
    Object.keys(日常标签同义).forEach(function (k) { if (k && t.indexOf(k) >= 0) 加(k) });
    return 出;
  }
  /* 把识别到的标签登记进标签库（不认识的给 0 权重，可去标签页调） */
  function 注册标签(数据, 标签们) {
    if (!数据 || !Array.isArray(标签们)) return [];
    var d = 规范日常(数据.日常);
    数据.日常 = d;
    var 加 = [];
    标签们.forEach(function (t) {
      t = String(t == null ? '' : t).trim().slice(0, 12);
      if (!t) return;
      if (d.标签库.indexOf(t) < 0) {
        d.标签库.push(t);
        d.标签权重[t] = {};
        属性们(d).forEach(function (a) { d.标签权重[t][a] = 标签默认权重(t, a) });
        加.push(t);
      }
    });
    return 加;
  }
  function 收标签(数据, 角色名, 标签们) {
    if (!数据 || !数据.角色 || !数据.角色[角色名]) return { ok: false, 标签: [] };
    var r = 数据.角色[角色名];
    var 库 = 规范日常(数据.日常).标签库;
    var 新 = [], 待 = [];
    (标签们 || []).forEach(function (t) {
      t = String(t == null ? '' : t).replace(/[?？]+$/, '').trim().slice(0, 12);
      if (!t) return;
      if (库.indexOf(t) < 0) { if (待.indexOf(t) < 0) 待.push(t); return }
      if ((r.标签 || []).indexOf(t) < 0 && 新.indexOf(t) < 0) 新.push(t);
    });
    if (待.length) {
      r.待确认标签 = (r.待确认标签 || []).slice();
      待.forEach(function (t) { if (r.待确认标签.indexOf(t) < 0) r.待确认标签.push(t) });
    }
    if ((r.标签 || []).length === 0 && 新.length === 0) return { ok: true, 标签: r.标签 || [], 待确认: r.待确认标签 || [] };
    r.标签 = (r.标签 || []).concat(新);
    r.标签自动 = false;
    var d = 规范日常(数据.日常);
    if (r.偏好自动 !== false) r.日常偏好 = 推导偏好(r.标签, d.标签权重, 属性们(d));
    return { ok: true, 标签: r.标签, 新: 新, 待确认: r.待确认标签 || [] };
  }

  /* ---------- 人物词条标签解析（A1 一致性 / B4 导入共用） ---------- */
  function 解析人设标签(正文) {
    var t = String(正文 == null ? '' : 正文);
    function 取(tag, attr) {
      var m = new RegExp('<' + tag + '[^>]*' + attr + '="([^"]*)"').exec(t);
      return m ? String(m[1]).trim() : '';
    }
    function 取文(tag) {
      var m = new RegExp('<' + tag + '[^>]*>([^<]*)</' + tag + '>').exec(t);
      return m ? String(m[1]).trim() : '';
    }
    return {
      性格: 取('性格', '核心').split('|')[0].trim(),
      外貌: 取('外貌', '特征') || 取文('外貌'),
      喜好: 取('喜恶', '喜欢').split('|')[0].trim(),
      忌讳: 取('喜恶', '讨厌').split('|')[0].trim(),
      秘密: 取('喜恶', '软肋').split('|')[0].trim(),
      说话风格: 取('说话', '风格') || 取('性格', '口癖') || 取文('演法'),
      背景经历: 取文('背景') || 取('背景', '经历'),
      互动边界: 取('边界', '可接受') || 取文('边界')
    };
  }
  function 说法冲突(人设值, 词条值) {
    function 词(x) { return String(x == null ? '' : x).split(/[|、,，;；\/\s]+/).map(function (v) { return v.trim() }).filter(Boolean) }
    var A = 词(人设值), B = 词(词条值);
    if (!A.length || !B.length) return false;
    return !A.some(function (a) { return B.some(function (b) { return a.indexOf(b) >= 0 || b.indexOf(a) >= 0 }) });
  }
  /* A1：人设 vs 人物词条正文（标签）—— 只报两边都写了、说法对不上的字段 */
  function 一致性冲突(角色) {
    var 数据 = 当前卡数据();
    var r = 数据.角色 && 数据.角色[角色];
    if (!r) return [];
    var 人 = 规范人设(规范角色数据(角色, r).人设);
    var 源们 = [];
    var 条 = 找人名词条(角色, r);
    if (条) 源们.push({ 来源: '人物词条', 标: 解析人设标签(条.body) });
    /* 相关事件正文：标题或正文提到这位角色、且带同一套标签的，也算一个说法来源 */
    var C = 读CARD();
    ((C && C.entries) || []).forEach(function (e) {
      if (!e || e.board === 'entity') return;
      var 题 = String(e.title || ''), 文 = String(e.body || '');
      if (题.indexOf(角色) < 0 && 文.indexOf(角色) < 0) return;
      var 标 = 解析人设标签(文);
      if (标.性格 || 标.喜好 || 标.忌讳 || 标.互动边界) 源们.push({ 来源: '事件「' + 题 + '」', 标: 标 });
    });
    var 出 = [];
    源们.forEach(function (源) {
      [['性格', 人.性格, 源.标.性格], ['喜好', 人.喜好, 源.标.喜好], ['忌讳', 人.忌讳, 源.标.忌讳], ['互动边界', 人.互动边界, 源.标.互动边界]]
        .forEach(function (x) {
          if (!说法冲突(x[1], x[2])) return;
          出.push({ 字段: x[0], 人设: x[1], 词条: x[2], 来源: 源.来源 });
        });
    });
    return 出;
  }
  function 用词条修人设(角色) {
    var 数据 = 当前卡数据();
    var r = 数据.角色 && 数据.角色[角色];
    if (!r) return Promise.resolve({ ok: false, 话: '没有这位角色的数据' });
    var 条 = 找人名词条(角色, r);
    if (!条) return Promise.resolve({ ok: false, 话: '找不到人物词条' });
    var 标 = 解析人设标签(条.body);
    var 人 = 规范人设(r.人设), 改 = 0;
    [['性格', 标.性格], ['喜好', 标.喜好], ['忌讳', 标.忌讳], ['互动边界', 标.互动边界], ['外貌', 标.外貌], ['秘密', 标.秘密], ['说话风格', 标.说话风格], ['背景经历', 标.背景经历]].forEach(function (x) {
      if (x[1] && (说法冲突(人[x[0]], x[1]) || !String(人[x[0]] || '').trim())) { 人[x[0]] = x[1]; 改++; }
    });
    r.人设 = 人;
    if (!String(r.性格 || '').trim() && 人.性格) r.性格 = 人.性格;
    return 同步人设小节(角色, r).then(function () {
      return 写卡数据(数据).then(function () { return { ok: true, 话: 改 ? ('已用人物词条的说法更新 ' + 改 + ' 项人设；人物词条正文没动') : '两边说法一致，不用改' } });
    });
  }
  function 用我写的修词条(角色) {
    var 数据 = 当前卡数据();
    var r = 数据.角色 && 数据.角色[角色];
    if (!r) return Promise.resolve({ ok: false, 话: '没有这位角色的数据' });
    var 条 = 找人名词条(角色, r);
    if (!条) return Promise.resolve({ ok: false, 话: '找不到人物词条' });
    var 人 = 规范人设(r.人设), 文 = String(条.body || ''), 改 = 0;
    var 格起 = '<' + '性' + '格', 恶起 = '<' + '喜' + '恶';
    if (人.性格 && 文.indexOf(格起) >= 0) 文 = 文.replace(new RegExp('(' + 格起 + '[^>]*核心=")[^"]*(")'), function (m, a, b) { 改++; return a + 人.性格 + b });
    if (文.indexOf(恶起) >= 0) {
      if (人.喜好) 文 = 文.replace(new RegExp('(' + 恶起 + '[^>]*喜欢=")[^"]*(")'), function (m, a, b) { 改++; return a + 人.喜好 + b });
      if (人.忌讳) 文 = 文.replace(new RegExp('(' + 恶起 + '[^>]*讨厌=")[^"]*(")'), function (m, a, b) { 改++; return a + 人.忌讳 + b });
    }
    if (人.互动边界 && 文.indexOf('<边界') >= 0) 文 = 文.replace(/(<边界[^>]*可接受=")[^"]*(")/, function (m, a, b) { 改++; return a + 人.互动边界 + b });
    var 新文 = 替换人设小节(文, 生成人设小节(r));
    if (新文 !== 文) 改++;
    if (!改) return Promise.resolve({ ok: true, 话: '人物词条里没有可写的标签（不改）' });
    try {
      if (typeof mutateEntry === 'function') mutateEntry(条.short, { body: 新文 }, { quiet: true });
      else if (typeof STORE !== 'undefined' && STORE.save) STORE.save(条.short, { body: 新文 });
      else 条.body = 新文;
    } catch (e) { return Promise.resolve({ ok: false, 话: '写不进人物词条：' + ((e && e.message) || e) }) }
    return 写卡数据(数据).then(function () { return { ok: true, 话: '已按你写的人设更新人物词条里的标签（正文其它字没动）' } });
  }
  /* B4：一键从人物词条导入人设 → 只填空字段；没人设的角色顺手建好角色数据 */
  function 从人物词条导入人设() {
    var 数据 = 当前卡数据();
    数据.角色 = (数据.角色 && typeof 数据.角色 === 'object') ? 数据.角色 : {};
    var C = 读CARD();
    var 条们 = ((C && C.entries) || []).filter(function (e) { return 是人物词条(e) && String(e.title || '').trim() });
    var 新建 = 0, 补 = 0, 角色们 = [], 标签位 = 0, 未识别 = [];
    条们.forEach(function (e) {
      var 名 = String(e.title).trim();
      var 标 = 解析人设标签(e.body);
      var r = 数据.角色[名];
      if (!r) { r = 数据.角色[名] = 新角色数据(名); 新建++; }
      var 规 = 规范角色数据(名, r);
      /* 人物词条里的 <标签> 优先，没有则退回 <性格> 关键词（统一解析器） */
      if (!(规.标签 || []).length) {
        var 词析 = 解析人物词条(e.body, 规范日常(数据.日常).标签库);
        var 词标 = (词析.标签 || []).concat(词析.待确认标签 || []);
        if (词标.length) {
          收标签(数据, 名, 词标);
          规 = 规范角色数据(名, 数据.角色[名], 规范日常(数据.日常));
          标签位++;
          if (角色们.indexOf(名) < 0) 角色们.push(名);
        } else {
          未识别.push(名);
        }
      }
      var 人 = 规范人设(规.人设), 有 = 0;
      [['性格', 标.性格], ['外貌', 标.外貌], ['喜好', 标.喜好], ['忌讳', 标.忌讳], ['秘密', 标.秘密], ['说话风格', 标.说话风格], ['背景经历', 标.背景经历], ['互动边界', 标.互动边界]].forEach(function (x) {
        if (x[1] && !String(人[x[0]] || '').trim()) { 人[x[0]] = x[1]; 补++; 有++; }
      });
      if (有) {
        规.人设 = 人;
        if (!String(规.性格 || '').trim() && 人.性格) 规.性格 = 人.性格;
        数据.角色[名] = 规;
        if (角色们.indexOf(名) < 0) 角色们.push(名);
      }
    });
    if (草稿) 草稿 = 数据;
    return 写卡数据(数据).then(function () {
      var 话 = (补 || 新建) ? ('从人物词条导入：建好 ' + 新建 + ' 位角色数据、补了 ' + 补 + ' 项人设（只填空字段，已有的不动）') : '人物词条里没有可导入的人设标签（或已经齐了）';
      if (标签位) 话 += '；为 ' + 标签位 + ' 位角色自动打了标签';
      if (未识别.length) 话 += '；未从词条识别到标签：' + 未识别.slice(0, 4).join('、') + (未识别.length > 4 ? '…' : '') + '（可手动选）';
      return { ok: true, 导入: 新建, 补: 补, 标签位: 标签位, 未识别: 未识别, 角色们: 角色们, 话: 话 };
    });
  }

  /* ---------- 新建角色（2026-10-19 用户要求） ----------
     点「＋ 新建角色」→ 填名字（必填，中文/字母/数字/下划线）+ 可选别名/关键词：
     自动建 好感度_<名> / 关系_<名>、人物词条《<名>》（正文只有九项空骨架 + 一句说明）、
     关系阶段表现.角色.<名> 六档空数据；撞名（变量 / 词条已存在）只切过去、不重复建。 */
  function 解析别名(x) {
    return String(x == null ? '' : x).split(/[、,，;；\s]+/).map(function (t) { return t.trim() }).filter(function (t, i, a) { return t && a.indexOf(t) === i });
  }
  function 建角色骨架词条(名, 别名, 人设, 介绍) {
    var 人 = 规范人设(人设 || {});
    var 有内容 = 人设字段们.some(function (f) { return String(人[f[0]] || '').trim() });
    /* 正文三块：一句说明（这条词条由谁维护）→ 作者写的一句话介绍 → 九项小节。
       有内容就按「真数据」写（不再塞空骨架）；一项没填才用骨架占位。 */
    var 正文 = 新人物词条说明(名) +
      (String(介绍 || '').trim() ? (C0 + C0 + String(介绍).trim()) : '') +
      C0 + C0 + 生成人设小节({ 人设: 人 }, { 骨架: !有内容 });
    return 建条目({
      标题: String(名), 正文: 正文, 板: 'entity', 子: 'person_main',
      flags: ['keyword', 'public'], 内容: { mode: 'plain_text', role: 'standard' },
      别名: [String(名)].concat(别名 || [])
    });
  }
  function 新建角色(名0, 别名0, 人设0, 介绍0) {
    var 名 = String(名0 == null ? '' : 名0).trim();
    if (!名) return Promise.resolve({ ok: false, 话: '角色名必填' });
    if (!角色名规则.test(名)) return Promise.resolve({ ok: false, 话: '角色名只能中文 / 字母 / 数字 / 下划线（不要空格和符号）' });
    if (!读CARDINFO()) return Promise.resolve({ ok: false, 话: '卡数据还没读回来，等一下再试' });
    var 数据 = 当前卡数据();
    数据.角色 = (数据.角色 && typeof 数据.角色 === 'object') ? 数据.角色 : {};
    var 别名 = 解析别名(别名0);
    var V = 读VARS();
    var 有变 = false;
    try { ((V && V.variables) || []).forEach(function (v) { if (v && (String(v.title) === '好感度_' + 名 || String(v.title) === '关系_' + 名)) 有变 = true }) } catch (e) {}
    var 有词 = !!找人名词条(名, 数据.角色[名]);
    var 有数据 = !!数据.角色[名];
    var 已存在 = 有变 || 有词 || 有数据;
    var 建变 = [];
    if (!已存在) {
      try { 建变 = (确保变量([名]) || {}).建 || [] } catch (e) {}
    }
    if (!有数据) {
      数据.角色[名] = 新角色数据(名);
      /* 作者在新建表单里填的九项：直接落进结构数据，卡片上就能看见 */
      if (人设0 && typeof 人设0 === 'object') {
        var 填了 = 规范人设(人设0);
        var 非空 = 人设字段们.some(function (f) { return String(填了[f[0]] || '').trim() });
        if (非空) 数据.角色[名].人设 = 填了;
      }
    }
    /* 新建时「关系_<角色>」初值按用户要求是「寻常」（变量清单默认取阶段表第一档） */
    if (!已存在) {
      try {
        var V2 = 读VARS();
        ((V2 && V2.variables) || []).forEach(function (v) {
          if (v && String(v.title) === '关系_' + 名) {
            v.defaultValue = '寻常';
            if (V2 && typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars();
          }
        });
      } catch (eV) {}
    }
    var 建词 = false;
    if (!有词 && !已存在) 建词 = true;
    var 收尾 = function () {
      if (草稿) 草稿 = 数据;
      try { 写卡数据(数据) } catch (e) {}
      return {
        ok: true, 已存在: 已存在, 角色: 名, 变量: 建变, 词条: 建词,
        话: 已存在
          ? ('「' + 名 + '」已存在，已直接切过去' + (有数据 ? '' : '（补上了六档空数据）'))
          : ('已新建角色「' + 名 + '」：变量 ' + (建变.length ? 建变.join('、') : '（已有）') +
            '；人物词条' + (建词 ? '已建（格式自动写好，不用手动加）' : '已有') + '；六档空数据已建')
      };
    };
    if (!建词) return Promise.resolve(收尾());
    return 建角色骨架词条(名, 别名, 人设0, 介绍0).then(function (e) {
      建词 = !!e;
      if (e && 数据 && 数据.角色 && 数据.角色[名]) 解析人名词条(名, 数据.角色[名]);
      return 收尾();
    }, function (err) {
      建词 = false;
      var r = 收尾();
      r.词条失败 = String((err && err.message) || err);
      return r;
    });
  }

  /* ---------- 删除角色（D11）：二选一，禁止半删 ----------
     '仅删人设' = 删 关系阶段表现.角色.<名> + 人物词条里的自动小节（变量 / 人物词条正文都留着）；
     '连变量与词条一起删' = 再删 好感度_/关系_ 变量 + 人物词条（注入/快照条目由清理孤儿带走）。 */
  async function 删除角色(名, 方式) {
    var 名文 = String(名 == null ? '' : 名).trim();
    if (!名文) return Promise.resolve({ ok: false, 话: '没有指定角色' });
    var 数据 = 当前卡数据();
    var 记录 = 数据.角色 && 数据.角色[名文];
    var 词条 = 找人名词条(名文, 记录);
    if (数据.角色) delete 数据.角色[名文];
    if (方式 === '连变量与词条一起删') {
      try {
        var V = 读VARS();
        if (V && Array.isArray(V.variables)) {
          V.variables = V.variables.filter(function (v) {
            var t = String((v && v.title) || '');
            return !(t === '好感度_' + 名文 || t === '关系_' + 名文);
          });
          if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars();
        }
      } catch (e) {}
      if (词条) await 删条目(词条);
    } else {
      /* 仅删人设：把词条里的自动小节去掉（正文其余保留），变量/人物词条本身不动 */
      if (词条) {
        try {
          var 新文 = 替换人设小节(String(词条.body || ''), '');
          if (typeof mutateEntry === 'function') mutateEntry(词条.short, { body: 新文 }, { quiet: true });
          else if (typeof STORE !== 'undefined' && STORE.save) STORE.save(词条.short, { body: 新文 });
          else 词条.body = 新文;
        } catch (e2) {}
      }
    }
    if (草稿) 草稿 = 数据;
    return 写卡数据(数据).then(async function () {
      var 删了 = await 清理孤儿(数据);
      return 同步日常(数据).then(function () {
      return 写卡数据(数据).then(function () {
      var 词 = [
        方式 === '连变量与词条一起删'
          ? ('已删「' + 名文 + '」的人设、好感度_/关系_ 变量、人物词条' + (删了 ? ('，清掉注入/快照 ' + 删了 + ' 条') : ''))
          : ('已删「' + 名文 + '」的人设与人物词条里的自动小节；变量与人物词条正文都留着')
      ];
      return { ok: true, 方式: 方式 || '仅删人设', 词条删了: !!词条, 话: 词.join('') };
      });
      });
    });
  }

  /* 保存时幂等写回人物词条的 <标签> 行（标签行固定半角逗号；AI 建议词带 ? 并附注释） */
  /* 同步专用：等真实写回成功后再改内存并记原 undo；失败不落内存。 */
  function 写回条目补丁(条, patch) {
    if (!条) return Promise.reject(new Error('没有可写回的条目'));
    var 前 = {};
    Object.keys(patch).forEach(function (k) { 前[k] = (typeof clone === 'function') ? clone(条[k]) : 条[k]; });
    var 写时 = (typeof STORE !== 'undefined') ? STORE : null;
    var 写;
    try {
      if (写时 && 写时.save) 写 = 写时.save(条.short, patch);
      else {
        Object.keys(patch).forEach(function (k) { 条[k] = patch[k]; });
        return Promise.resolve(true);
      }
    } catch (e) { return Promise.reject(e); }
    return Promise.resolve(写).then(function (r) {
      if (!r || r.ok !== true) throw new Error((r && r.error) || '保存失败');
      if (写时 && typeof STORE !== 'undefined' && STORE === 写时 && 写时.push) {
        写时.push({ kind: 'update', short: 条.short, before: 前 });
      }
      Object.keys(patch).forEach(function (k) { 条[k] = patch[k]; });
      return true;
    });
  }
  function 同步词条标签行(名, 角色数据) {
    var 条 = 找人名词条(名, 角色数据);
    if (!条) return Promise.resolve({ 动作: '没词条' });
    var 数据 = 草稿 || 读数据();
    var r = 规范角色数据(名, 角色数据, 规范日常(数据.日常));
    var 标 = (r.标签 || []), 待 = (r.待确认标签 || []);
    if (!标.length && !待.length) return Promise.resolve({ 动作: '没标签' });
    var 旧文 = String(条.body == null ? '' : 条.body);
    var 新文 = 写回标签行(旧文, 标, 待);
    if (新文 === 旧文) return Promise.resolve({ 动作: '没变' });
    return 写回条目补丁(条, { body: 新文 }).then(function () {
      return { 动作: '标签行更新' };
    }, function (e) {
      throw new Error('「' + 名 + '」的标签行没写进去：' + ((e && e.message) || e));
    });
  }

  /* 保存时同步一节：按绑定 ID 只换小节；旧卡仅唯一同名时补绑定，没有目标就保留草稿不写回。 */
  function 同步人设小节(名, 角色数据) {
    var 小节 = 生成人设小节(角色数据);
    var 解 = 解析人名词条(名, 角色数据);
    var 条 = 解.条;
    if (!条) {
      if (!小节) return Promise.resolve({ 动作: '没词条' });
      var 原因 = 解.状态 === '歧义' ? '有多个同名人物词条，无法确定写哪一条' :
        (解.状态 === '绑定失效' ? '绑定的人物词条已不存在' :
          (解.状态 === '无ID' ? '同名人物词条没有可绑定的 ID' : '没有可绑定的人物词条'));
      return Promise.resolve({ 动作: '没词条', 提示: '「' + 名 + '」' + 原因 + ' —— 人设草稿已保留，这次没有写回人物词条。' });
    }
    var 旧文 = String(条.body == null ? '' : 条.body);
    var 新文 = 替换人设小节(旧文, 小节);
    var 人物规范 = 规范模块();
    if (人物规范?.同步作者阶段短语) 新文 = 人物规范.同步作者阶段短语(新文, 角色数据.阶段);
    if (新文 === 旧文) return Promise.resolve({ 动作: '没变' });
    return 写回条目补丁(条, { body: 新文 }).then(function () {
      return { 动作: 小节 ? (提取人设小节(旧文) ? '小节更新' : '小节追加') : '小节删除' };
    }, function (e) {
      throw new Error('「' + 名 + '」的人物词条小节没写进去：' + ((e && e.message) || e));
    });
  }
  /* 摘要用的截断：压空白，超过 n 字加省略号（前端/AI 摘要统一口径） */
  function 截到(s, n) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n) + '…' : t;
  }
  /* 有内容的普通字段（给 AI 提示词 / 快照；空的不占地方） */
  function 普通向人设(人设) {
    var 人 = 规范人设(人设), 出 = [];
    人设字段们.forEach(function (f) {
      var v = String(人[f[0]] == null ? '' : 人[f[0]]).trim();
      if (v) 出.push([f[1], v]);
    });
    return 出;
  }

  /* ============================================================
     日常 / 标签体系（2026-10-20 · 「💗 人物与关系」三页签）
     ------------------------------------------------------------
     数据全部塞在 关系阶段表现 根键里：
       关系阶段表现.日常 = {版本,启用,标签库,标签权重,契合,冲突,主角标签,阈值,倍率,性别规则,注入上限,属性列表,开场白预设}
       关系阶段表现.角色.<名>.标签[] / .日常偏好{属性:权重} / .标签自动 / .偏好自动
     变量：日常_<属性>（属性值）、日常_<NPC>_印象 / _档 / _系数（程序算，进节点时写）
     条目：日常印象·每轮注入（≤1 行，只读）
     老卡没有 日常 键 → 启用=false，保存时只做清理、不报错。
     ============================================================ */
  var 日常档们 = ['无感', '顺眼', '心动', '倾心', '执念'];
  /* 六维默认：外貌 / 魅力 / 智商 / 情商 / 胆识 / 财力（见识保留为「可加属性」，不再默认） */
  var 日常默认属性 = [
    { 名: '外貌', 初值: 50, 小: 0, 大: 100 },
    { 名: '魅力', 初值: 50, 小: 0, 大: 100 },
    { 名: '智商', 初值: 90, 小: 0, 大: 200 },
    { 名: '情商', 初值: 50, 小: 0, 大: 100 },
    { 名: '胆识', 初值: 50, 小: 0, 大: 100 },
    { 名: '财力', 初值: 10000, 小: 0, 大: 1000000 }
  ];
  /* 老卡自定义属性的默认范围：认识的按默认表，不认识的给 0~999（不迁移老数据） */
  var 日常默认范围 = {};
  日常默认属性.forEach(function (a) { 日常默认范围[a.名] = { 小: a.小, 大: a.大 } });
  日常默认范围['见识'] = { 小: 0, 大: 999 };
  /* 新六维里标签默认权重补几组（老四维的权重仍按 日常默认权重表） */
  var 日常魅力组 = ['温柔', '高冷', '傲娇', '元气', '幼稚', '害羞', '神秘'];
  var 日常智商组 = ['成熟', '认真', '理性', '好奇', '谨慎', '细心', '悲观'];
  var 日常胆识组 = ['外向', '强势', '大胆', '直率', '随性'];
  function 标签默认权重(t, a) {
    var v = (日常默认权重表[t] && 日常默认权重表[t][a]) || 0;
    if (!v) {
      if (a === '魅力' && 日常魅力组.indexOf(t) >= 0) return 15;
      if (a === '智商' && 日常智商组.indexOf(t) >= 0) return 15;
      if (a === '胆识' && 日常胆识组.indexOf(t) >= 0) return 15;
    }
    return v;
  }
  var 日常默认预设 = [
    { 名: '普通开局', 初值: { 外貌: 50, 魅力: 50, 智商: 90, 情商: 50, 胆识: 50, 财力: 10000 } },
    { 名: '高富帅开局', 初值: { 外貌: 80, 魅力: 85, 智商: 120, 情商: 70, 胆识: 70, 财力: 800000 } },
    { 名: '白手起家', 初值: { 外貌: 40, 魅力: 45, 智商: 100, 情商: 60, 胆识: 80, 财力: 1000 } }
  ];
  var 日常默认阈值 = { 顺眼: 20, 心动: 150, 倾心: 250, 执念: 330 };
  var 日常默认倍率 = [1, 1.1, 1.25, 1.5, 1.8];
  var 日常默认权重表 = {
    '外向': { 情商: 20, 见识: 5 }, '内向': { 情商: 10, 见识: 10 }, '温柔': { 情商: 20, 外貌: 5 },
    '高冷': { 外貌: 15, 见识: 10 }, '傲娇': { 情商: 15, 外貌: 10 }, '元气': { 情商: 10, 外貌: 10 },
    '成熟': { 见识: 20, 情商: 10 }, '幼稚': { 情商: 5, 外貌: 10 }, '认真': { 见识: 20, 情商: 5 },
    '随性': { 情商: 10, 见识: 5 }, '毒舌': { 情商: 10, 见识: 10 }, '害羞': { 情商: 10, 外貌: 10 },
    '强势': { 情商: 15, 财力: 10 }, '体贴': { 情商: 20, 见识: 5 }, '理性': { 见识: 25, 情商: 5 },
    '感性': { 情商: 15, 见识: 5 }, '懒散': { 情商: 5, 见识: 5 }, '好奇': { 见识: 20, 情商: 5 },
    '谨慎': { 见识: 15, 情商: 10 }, '直率': { 情商: 15, 见识: 5 }, '神秘': { 见识: 20, 外貌: 5 },
    '细心': { 见识: 15, 情商: 10 }, '大胆': { 情商: 10, 财力: 10 }, '悲观': { 情商: 5, 见识: 15 }
  };
  var 日常默认标签库 = (typeof 标签规范 !== 'undefined') ? 标签规范.标签库默认().map(function (x) { return x.名 }) : [];
  var 日常默认契合 = [['外向', '元气', 0.1], ['温柔', '体贴', 0.1], ['理性', '认真', 0.1], ['好奇', '大胆', 0.1]];
  var 日常默认冲突 = [['外向', '内向', 0.1], ['温柔', '高冷', 0.1], ['认真', '懒散', 0.1], ['直率', '害羞', 0.1]];
  var 日常标签同义 = { '嘴硬': '傲娇', '心软': '温柔', '活泼': '元气', '冷淡': '高冷', '热情': '外向', '胆小': '害羞', '粗心': '随性', '偷懒': '懒散', '聪明': '理性', '敏感': '感性', '爱笑': '元气', '安静': '内向' };
  var 日常注入题 = 页名('日常印象', '每轮注入');
  function 数夹(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)) }
  function 默认日常() {
    /* `主角标签可选` / `主角标签数`（2026-10-24）：
       **作者只决定「开放哪些词」和「最多选几个」，选什么由玩家在开局定。**
       `主角标签` 退成「默认值」（玩家没选时的兜底）。 */
    var d = { 版本: 1, 启用: false, 标签库: 日常默认标签库.slice(), 标签权重: {}, 契合: [], 冲突: [], 主角标签: [], 主角标签可选: [], 主角标签数: 2, 阈值: {}, 倍率: 日常默认倍率.slice(), 性别规则: 'hetero', 主角性别: '', 注入上限: 200, 属性列表: [], 开场白预设: [], 当前预设: '', 条目: {} };
    日常默认属性.forEach(function (a) { d.属性列表.push({ 名: a.名, 初值: a.初值, 小: a.小, 大: a.大 }) });
    日常默认契合.forEach(function (p) { d.契合.push([p[0], p[1], p[2]]) });
    日常默认冲突.forEach(function (p) { d.冲突.push([p[0], p[1], p[2]]) });
    Object.keys(日常默认阈值).forEach(function (k) { d.阈值[k] = 日常默认阈值[k] });
    d.标签库.forEach(function (t) { d.标签权重[t] = {}; d.属性列表.forEach(function (a) { d.标签权重[t][a.名] = 标签默认权重(t, a.名) }) });
    d.开场白预设 = 深(日常默认预设);
    return d;
  }
  function 属性们(日常) {
    var 出 = [];
    ((日常 && 日常.属性列表) || []).forEach(function (a) {
      var 名 = String((a && (a.名 != null ? a.名 : a.标签)) || '').trim();
      if (名 && 出.indexOf(名) < 0) 出.push(名);
    });
    return 出;
  }
  function 属性初值(日常, 属性名) {
    var 出 = 0, 找 = false;
    ((日常 && 日常.属性列表) || []).forEach(function (a) {
      var n = String((a && (a.名 != null ? a.名 : a.标签)) || '').trim();
      if (n === 属性名) { 出 = Math.round(Number(a.初值) || 0); 找 = true }
    });
    if (!找) { 日常默认属性.forEach(function (a) { if (a.名 === 属性名) 出 = a.初值 }) }
    return 出;
  }
  /* 套用开场白预设：把预设里的初值写进属性列表（保存时再写进 日常_<属性> 变量） */
  function 应用预设(数据, 预设名) {
    var d = 规范日常(数据 && 数据.日常);
    var 名 = String(预设名 == null ? '' : 预设名).trim();
    var p = (d.开场白预设 || []).filter(function (x) { return x && x.名 === 名 })[0];
    if (!p) return { ok: false, 话: '没有这个开场白预设：' + (名 || '（空）') };
    var 改 = 0;
    d.属性列表.forEach(function (a) {
      if (p.初值 && p.初值[a.名] != null) { a.初值 = 数夹(p.初值[a.名], a.小, a.大); 改++ }
    });
    d.当前预设 = 名;
    if (数据) 数据.日常 = d;
    return { ok: true, 改: 改, 话: '已套用开场白预设「' + 名 + '」：改 ' + 改 + ' 个属性初值（保存时写进 日常_<属性> 变量）' };
  }
  /* 把当前属性初值另存为一个预设 */
  function 另存预设(数据, 预设名) {
    var d = 规范日常(数据 && 数据.日常);
    var 名 = String(预设名 == null ? '' : 预设名).trim().slice(0, 20);
    if (!名) return { ok: false, 话: '预设名不能为空' };
    var 初 = {};
    d.属性列表.forEach(function (a) { 初[a.名] = a.初值 });
    var 旧 = (d.开场白预设 || []).filter(function (x) { return x && x.名 === 名 })[0];
    if (旧) 旧.初值 = 初;
    else d.开场白预设.push({ 名: 名, 初值: 初 });
    d.当前预设 = 名;
    if (数据) 数据.日常 = d;
    return { ok: true, 话: (旧 ? '已更新' : '已另存为') + '开场白预设「' + 名 + '」（' + Object.keys(初).length + ' 个属性初值）' };
  }
  function 属性范围(日常, 属性名) {
    var 出 = { 小: 0, 大: 999 };
    ((日常 && 日常.属性列表) || []).forEach(function (a) {
      var n = String((a && (a.名 != null ? a.名 : a.标签)) || '').trim();
      if (n === 属性名) {
        出.小 = isFinite(Number(a.小)) ? Number(a.小) : 0;
        出.大 = isFinite(Number(a.大)) && Number(a.大) > 出.小 ? Number(a.大) : 999;
      }
    });
    return 出;
  }
  function 规范日常(原) {
    var 出 = 默认日常();
    var d = (原 && typeof 原 === 'object' && !Array.isArray(原)) ? 原 : null;
    出.启用 = !!(d && d.启用 === true);
    /* 属性列表：3~10 个，默认 6 个；作者可增删/改初值 */
    var 原属 = (d && Array.isArray(d.属性列表)) ? d.属性列表 : null;
    var 属 = [];
    if (原属 && 原属.length) {
      原属.forEach(function (a) {
        if (!a) return;
        var 名 = String((a.名 != null ? a.名 : (a.标签 != null ? a.标签 : '')) || '').trim().slice(0, 12);
        if (!名 || 属.some(function (x) { return x.名 === 名 })) return;
        /* 老卡没有 小/大 的按默认范围表补（认识的名字按六维范围，不认识的 0~999），初值不迁移 */
        var 范 = 日常默认范围[名] || { 小: 0, 大: 999 };
        var 小 = a.小 != null ? Number(a.小) : 范.小;
        var 大 = a.大 != null ? Number(a.大) : 范.大;
        if (!isFinite(小)) 小 = 范.小;
        if (!isFinite(大) || 大 <= 小) 大 = 范.大;
        属.push({ 名: 名, 初值: 数夹(a.初值, 小, 大), 小: 小, 大: 大 });
      });
    }
    if (!属.length) {
      日常默认属性.forEach(function (a) { 属.push({ 名: a.名, 初值: a.初值, 小: a.小, 大: a.大 }) });
    } else if (属.length < 3) {
      日常默认属性.forEach(function (a) { if (属.length < 3 && !属.some(function (x) { return x.名 === a.名 })) 属.push({ 名: a.名, 初值: a.初值, 小: a.小, 大: a.大 }) });
    }
    if (属.length > 10) 属 = 属.slice(0, 10);
    出.属性列表 = 属;
    var 属性名们 = 属性们(出);
    /* 标签库 */
    var 原库 = (d && Array.isArray(d.标签库)) ? d.标签库 : null;
    var 库 = [];
    (原库 || 日常默认标签库).forEach(function (t) {
      var v = String(t == null ? '' : t).trim().slice(0, 12);
      if (v && 库.indexOf(v) < 0 && 库.length < 200) 库.push(v);
    });
    出.标签库 = 库;
    /* 标签→属性权重（行 = 标签，列 = 属性） */
    出.标签权重 = {};
    库.forEach(function (t) {
      var 原权 = (d && d.标签权重 && typeof d.标签权重 === 'object' && d.标签权重[t] && typeof d.标签权重[t] === 'object') ? d.标签权重[t] : null;
      出.标签权重[t] = {};
      属性名们.forEach(function (a) { 出.标签权重[t][a] = 数夹(原权 ? 原权[a] : 标签默认权重(t, a), 0, 100) });
    });
    /* 阈值 / 倍率 / 性别规则 / 注入上限 */
    var 原阈 = (d && d.阈值 && typeof d.阈值 === 'object') ? d.阈值 : {};
    出.阈值 = {};
    出.阈值.顺眼 = 数夹(原阈.顺眼 == null ? 日常默认阈值.顺眼 : 原阈.顺眼, 1, 99999);
    出.阈值.心动 = 数夹(原阈.心动 == null ? 日常默认阈值.心动 : 原阈.心动, 1, 99999);
    出.阈值.倾心 = 数夹(原阈.倾心 == null ? 日常默认阈值.倾心 : 原阈.倾心, 1, 99999);
    出.阈值.执念 = 数夹(原阈.执念 == null ? 日常默认阈值.执念 : 原阈.执念, 1, 99999);
    var 原倍 = (d && Array.isArray(d.倍率)) ? d.倍率 : null;
    出.倍率 = 日常默认倍率.map(function (v, i) { return Number(原倍 && 原倍[i] != null ? 原倍[i] : v) || 0; }).map(function (v) { return Math.round(Math.max(0.1, Math.min(9, v)) * 100) / 100 });
    出.性别规则 = (d && ['hetero', 'both', 'same'].indexOf(String(d.性别规则)) >= 0) ? String(d.性别规则) : 'hetero';
    出.主角性别 = (d && ['男', '女', '其他'].indexOf(String(d.主角性别)) >= 0) ? String(d.主角性别) : '';
    出.注入上限 = 数夹(d && d.注入上限 != null ? d.注入上限 : 200, 50, 2000);
    /* 主角标签 / 主角可选池 / 契合 / 冲突 / 开场白预设
       ------------------------------------------------------------
       **可选池只收库里的词**：库删了一个词，池里那个也自动掉（不留悬空项，
       否则玩家选择页会出现一个点不动的幽灵标签）。
       空池 = 整库开放 —— 作者不勾也能用，不用先学一遍「先建池再选」。 */
    var 原主 = (d && Array.isArray(d.主角标签)) ? d.主角标签 : [];
    出.主角标签 = [];
    原主.forEach(function (t) { var v = String(t == null ? '' : t).trim(); if (v && 库.indexOf(v) >= 0 && 出.主角标签.indexOf(v) < 0) 出.主角标签.push(v) });
    var 原可 = (d && Array.isArray(d.主角标签可选)) ? d.主角标签可选 : [];
    出.主角标签可选 = [];
    原可.forEach(function (t) { var v = String(t == null ? '' : t).trim(); if (v && 库.indexOf(v) >= 0 && 出.主角标签可选.indexOf(v) < 0) 出.主角标签可选.push(v) });
    出.主角标签数 = Math.round(数夹(d && d.主角标签数 != null ? d.主角标签数 : 2, 1, 6));
    function 配对数(原对) {
      var 出2 = [];
      (Array.isArray(原对) ? 原对 : []).forEach(function (p) {
        if (!p) return;
        var a = p[0], b = p[1], k = p[2];
        if (a && typeof a === 'object') { a = a.标签 != null ? a.标签 : a.a; b = b != null ? b : a; k = p.系 != null ? p.系 : p.k; }
        if (typeof p === 'string') { var m = p.split(/[|、,，\s]+/); a = m[0]; b = m[1] }
        a = String(a == null ? '' : a).trim(); b = String(b == null ? '' : b).trim();
        if (!a || !b || a === b) return;
        k = 数夹(k == null ? 0.1 : k, 0, 2);
        if (!出2.some(function (x) { return (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a) })) 出2.push([a, b, k]);
      });
      return 出2;
    }
    出.契合 = 配对数(d && d.契合).length ? 配对数(d && d.契合) : 日常默认契合.map(function (p) { return [p[0], p[1], p[2]] });
    出.冲突 = 配对数(d && d.冲突).length ? 配对数(d && d.冲突) : 日常默认冲突.map(function (p) { return [p[0], p[1], p[2]] });
    /* 开场白预设：有就按存的，没有就用 3 套默认示例 */
    var 原预 = (d && Array.isArray(d.开场白预设)) ? d.开场白预设 : null;
    if (原预 && 原预.length) {
      出.开场白预设 = [];
      原预.slice(0, 20).forEach(function (x) {
        if (!x || typeof x !== 'object') return;
        var 名 = String(x.名 == null ? '' : x.名).trim().slice(0, 20);
        if (!名) return;
        var 初 = (x.初值 && typeof x.初值 === 'object') ? x.初值 : {};
        var 清初 = {};
        Object.keys(初).forEach(function (k2) { var v = Number(初[k2]); if (k2 && isFinite(v)) 清初[k2] = Math.round(v) });
        出.开场白预设.push({ 名: 名, 初值: 清初 });
      });
    }
    出.当前预设 = String((d && d.当前预设) || '').trim();
    if (出.当前预设 && !出.开场白预设.some(function (x) { return x.名 === 出.当前预设 })) 出.当前预设 = '';
    出.条目 = (d && d.条目 && typeof d.条目 === 'object') ? 深(d.条目) : {};
    return 出;
  }
  /* 从一段文字认标签：库里的标签直接命中 + 常见同义词映射 */
  function 解析标签(文本, 库) {
    库 = Array.isArray(库) ? 库 : 日常默认标签库;
    var t = String(文本 == null ? '' : 文本);
    var 出 = [];
    function 加(x) { x = String(x == null ? '' : x).trim(); if (x && 库.indexOf(x) >= 0 && 出.indexOf(x) < 0) 出.push(x) }
    /* 唯一归一器：标签规范.归一（文本→标签/建议）；同义映射只作兼容层保留在下面 */
    if (typeof 标签规范 !== 'undefined' && 标签规范.归一) {
      try {
        var 规 = 标签规范.归一(t, 库.map(function (n) { return { 名: n, 作用域: '日常', 绑定: '日常印象' } }));
        (规.标签 || []).forEach(function (x) { 加(x && x.名 != null ? x.名 : x) });
      } catch (e) {}
    }
    库.forEach(function (x) { if (t.indexOf(x) >= 0) 加(x) });
    Object.keys(日常标签同义).forEach(function (k) { if (t.indexOf(k) >= 0) 加(日常标签同义[k]) });
    t.split(/[^\u4e00-\u9fa5A-Za-z0-9_]+/).forEach(function (w) {
      w = w.trim(); if (w.length < 2 || w.length > 6) return;
      加(w);
    });
    return 出;
  }
  /* 标签 → 属性偏好：同类权重相加，夹在 0~100 */
  function 推导偏好(标签, 标签权重, 属性名们) {
    var 出 = {};
    (属性名们 || []).forEach(function (a) { 出[a] = 0 });
    (标签 || []).forEach(function (t) {
      var w = (标签权重 && 标签权重[t]) || {};
      Object.keys(w).forEach(function (a) { if (出[a] !== undefined) 出[a] = 数夹(Number(出[a]) + Number(w[a] || 0), 0, 100) });
    });
    return 出;
  }
  /* 阈值排好序（体检会报乱序；预览按升序判档，避免乱序时跳档） */
  function 阈值序列(阈值) {
    var 出 = [];
    ['顺眼', '心动', '倾心', '执念'].forEach(function (k) { if (阈值 && 阈值[k] != null) 出.push(Number(阈值[k])) });
    if (出.length !== 4) 出 = [日常默认阈值.顺眼, 日常默认阈值.心动, 日常默认阈值.倾心, 日常默认阈值.执念];
    return 出.slice().sort(function (a, b) { return a - b });
  }
  /* 性别规则：不兼容 → 该 NPC 不产生吸引档（档=欣赏、倍率 1.0）；主角/NPC 性别空 = 不参与 */
  function 性别兼容(规则, 主角性别, NPC性别) {
    var a = String(主角性别 == null ? '' : 主角性别).trim();
    var b = String(NPC性别 == null ? '' : NPC性别).trim();
    if (!a || !b) return true;
    if (String(规则 || 'hetero') === 'both') return true;
    if (a === '其他' || b === '其他') return true;
    if (String(规则) === 'same') return a === b;
    return a !== b;
  }
  /* 单个 NPC 的可选阈值覆盖：角色.日常阈值 = {顺眼?,心动?,倾心?,执念?}（缺的继承全局） */
  function 规范单人阈值(原) {
    if (!原 || typeof 原 !== 'object' || Array.isArray(原)) return null;
    var 出 = {};
    ['顺眼', '心动', '倾心', '执念'].forEach(function (k) {
      if (原[k] != null && isFinite(Number(原[k]))) 出[k] = Math.round(Number(原[k]));
    });
    return Object.keys(出).length ? 出 : null;
  }
  /* 该 NPC 的有效阈值：覆盖优先、缺项继承全局；来源 = 自定义/继承全局 */
  function 有效阈值(日常, 角色数据) {
    var d = 规范日常(日常);
    var 全局 = { 顺眼: d.阈值.顺眼, 心动: d.阈值.心动, 倾心: d.阈值.倾心, 执念: d.阈值.执念 };
    var 覆盖 = 规范单人阈值(角色数据 && 角色数据.日常阈值);
    var 出 = { 顺眼: 全局.顺眼, 心动: 全局.心动, 倾心: 全局.倾心, 执念: 全局.执念 };
    if (覆盖) Object.keys(覆盖).forEach(function (k) { 出[k] = 覆盖[k] });
    return { 阈值: 出, 全局: 全局, 覆盖: 覆盖, 来源: 覆盖 ? '自定义' : '继承全局' };
  }
  /* 印象分 / 明细 / 档位 / 倍率 / 匹配系数 / 最终系数 —— 纯函数，预览和测试共用。
     属性按各自 最小~最大 归一到 0~100 再乘偏好权重（财力 0~1000000 不会吃掉整个分）。
     忽略变量值 = true 时按配置初值算（建变量 / 重算时用；预览用运行时的值）。 */
  function 印象明细(角色, 数据, 忽略变量值) {
    数据 = 数据 || 读数据();
    var d = 规范日常(数据 && 数据.日常);
    var r = 数据 && 数据.角色 && 数据.角色[角色];
    if (!r) return null;
    r = 规范角色数据(角色, r, d);
    var 属性名们 = 属性们(d);
    var 偏好 = r.日常偏好 || {};
    var 明细 = [], 分 = 0;
    var 变值 = {};
    if (!忽略变量值) {
      var V = 读VARS();
      try { ((V && V.variables) || []).forEach(function (v) { if (v && v.title) 变值[String(v.title)] = v.defaultValue }) } catch (e) {}
    }
    属性名们.forEach(function (a) {
      var 范 = 属性范围(d, a);
      var 现值 = 变值['日常_' + a] != null && isFinite(Number(变值['日常_' + a])) ? Number(变值['日常_' + a]) : 属性初值(d, a);
      var 跨度 = 范.大 - 范.小;
      var 归一 = 跨度 > 0 ? 数夹((现值 - 范.小) / 跨度 * 100, 0, 100) : 0;
      var w = 数夹(偏好[a], 0, 100);
      var 贡献 = Math.round(归一 * w / 100);
      明细.push({ 属性: a, 值: 现值, 归一: 归一, 小: 范.小, 大: 范.大, 权重: w, 贡献: 贡献 });
      分 += 贡献;
    });
    var 阈源 = 有效阈值(d, r);
    var 阈 = 阈值序列(阈源.阈值);
    var 档序 = 0;
    for (var i = 0; i < 4; i++) { if (分 >= 阈[i]) 档序 = i + 1 }
    if (分 < 阈[0]) 档序 = 0;
    /* 主角性别：**变量优先，空则退回制卡者填的**（2026-10-22 夜）。
       玩家在「开场填写」页改的是 `主角_性别`；制卡者填的 `日常.主角性别`
       从此只是初值 —— 两边不一致时以变量为准，否则玩家改了没反应。 */
    var 主性别 = (变值['主角_性别'] != null) ? String(变值['主角_性别']).trim() : '';
    var 兼容 = 性别兼容(d.性别规则, 主性别 || d.主角性别, r.性别);
    var 档 = 兼容 ? 日常档们[档序] : '欣赏';
    var 倍率 = 兼容 ? (d.倍率[档序] != null ? d.倍率[档序] : 1) : 1;
    var 匹配 = 匹配系数(d.主角标签, r.标签, d);
    var 系数 = Math.round(倍率 * 匹配 * 100) / 100;
    return { 分: 分, 明细: 明细, 档序: 档序, 档: 档, 倍率: 倍率, 匹配: 匹配, 系数: 系数, 阈值们: 阈, 阈值来源: 阈源.来源, 阈值有效: 阈源.阈值, 兼容: 兼容, 性别: r.性别 || '' };
  }
  function 档位判定(分, 阈值) {
    var 阈 = 阈值序列(阈值);
    var 档序 = 0;
    for (var i = 0; i < 阈.length; i++) { if (Number(分) >= 阈[i]) 档序 = i + 1 }
    return { 档序: 档序, 档: 日常档们[档序] };
  }
  function 匹配系数(主角标签, 角色标签, 日常) {
    var d = 日常 || 默认日常();
    /* **两边都先归成数组**（2026-10-24）：主角标签现在来自变量，
       玩家选完存的是「温柔、元气」这种**字符串**。以前这里只认数组，
       传字符串进来 `集.indexOf` 会去数字符下标 —— 一律匹配不上、还不报错。 */
    var A = 归标签(主角标签), B = 归标签(角色标签);
    function 有(标签, 集) { return 集.indexOf(标签) >= 0 }
    var 契 = 0, 冲 = 0;
    ((d && d.契合) || []).forEach(function (p) { if ((有(p[0], A) && 有(p[1], B)) || (有(p[1], A) && 有(p[0], B))) 契 += (p[2] != null ? Number(p[2]) : 0.1) });
    ((d && d.冲突) || []).forEach(function (p) { if ((有(p[0], A) && 有(p[1], B)) || (有(p[1], A) && 有(p[0], B))) 冲 += (p[2] != null ? Number(p[2]) : 0.1) });
    return Math.round(Math.max(0.5, Math.min(2, 1 + 契 - 冲)) * 100) / 100;
  }
  /* 每轮注入：印象段 ≤1 行（只含 if(getvar() === 字面量) + 静态文本）；
     末尾再挂演法两句（笔法 + 防抄），**不计入 注入上限** —— 理由见函数末注释。 */
  function 日常注入EJS(数据) {
    数据 = 数据 || 读数据();
    var d = 规范日常(数据 && 数据.日常);
    if (!d.启用) return '';
    var 名们 = Object.keys((数据 && 数据.角色) || {});
    if (!名们.length) return '';
    var 头 = '【日常印象】';
    var 上限 = Math.max(50, Number(d.注入上限) || 200);
    var 段 = [], 用 = 头.length;
    名们.forEach(function (名) {
      日常档们.concat(['欣赏']).forEach(function (档) {
        var 文 = '<% if (getvar(\'日常_' + 名 + '_档\') === \'' + 档 + '\') { %>' + 名 + '：' + 档 + '；<% } %>';
        if (用 + 文.length > 上限) return;
        段.push(文); 用 += 文.length;
      });
    });
    if (!段.length) return '';
    var 出 = 头 + 段.join('');
    if (出.length > 上限) 出 = 头 + '（注入上限 ' + 上限 + ' 字，详见变量）';
    /* 末尾两句（笔法 + 防抄）：**不计入 `注入上限`**。
       那个上限管的是「印象段能有多大」，而这两句是固定成本 ——
       算进上限就会把印象行挤掉（200 字预算里 95 字给演法，等于砍掉一半角色）。
       作者口径是「别为字数牺牲质量」，所以宁可总长 +95，印象一条不少。 */
    /* **必须拼成一行**（2026-10-29 修）：`挂演法` 会往数组里再塞「笔法」「防抄」两句（Q4 加的），
       用 `C0`（换行）拼就变成 3 行 —— 而这条注入的契约是「≤1 行」（`tests/98c-人物与关系.js` 钉着）。
       多行会把印象段和下一条注入挤开，AI 也会当成两条独立指令。
       所以这里用空格拼：笔法/防抄照旧在，只是不另起行。 */
    return 挂演法([出], 'galgame').join(' ');
  }
  function 日常变量清单(数据) {
    数据 = 数据 || 读数据();
    var d = 规范日常(数据 && 数据.日常);
    if (!d.启用) return [];
    var 出 = [];
    属性们(d).forEach(function (a) {
      var 范 = 属性范围(d, a);
      出.push({ 名: '日常_' + a, 类型: 'number', 初值: 属性初值(d, a), 小: 范.小, 大: 范.大, 说明: '日常属性「' + a + '」：主角的日常积累值（' + 范.小 + '~' + 范.大 + '）。印象分按范围归一到 0~100 再乘偏好权重；平时加点/事件里改。' });
    });
    Object.keys((数据 && 数据.角色) || {}).forEach(function (名) {
      var m = 印象明细(名, 数据, true) || { 分: 0, 档: 日常档们[0], 系数: 1 };
      出.push({ 名: '日常_' + 名 + '_印象', 类型: 'number', 初值: m.分, 小: 0, 大: 99999, 说明: '日常印象分（程序算：Σ 属性归一值 × NPC 偏好权重/100）；一般不直接判，判档用 _档。' });
      出.push({ 名: '日常_' + 名 + '_档', 类型: 'string', 初值: m.档, 说明: '日常印象档位（五档：' + 日常档们.join(' / ') + '；性别规则不兼容时=欣赏）—— 事件/门槛判档用它：getvar(\'日常_' + 名 + '_档\') === \'心动\'。' });
      出.push({ 名: '日常_' + 名 + '_系数', 类型: 'number', 初值: m.系数, 小: 0.5, 大: 9, 说明: '日常印象倍率 × 标签匹配系数（好感增长乘区）；作者可读、程序重算。' });
    });
    return 出;
  }
  function 确保日常变量(数据) {
    var 表 = 日常变量清单(数据);
    var V = 读VARS();
    if (!V) return { 建: [], 冲突: [], 错: '变量表没载入（VARS 不在）' };
    V.variables = Array.isArray(V.variables) ? V.variables : [];
    var 有 = {};
    V.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = v });
    var 建 = [], 冲突 = [];
    表.forEach(function (要) {
      var 现 = 有[要.名];
      if (现) { if (要.类型 === 'number' && 现.type !== 'number') 冲突.push(要.名 + '（现有类型 ' + (现.type || '未指定') + '，应为数字）'); return }
      var 果 = 变量模块() ? 变量模块().ensure(V, { 名: 要.名, 类型: 要.类型, 初值: 要.初值, 小: 要.小, 大: 要.大, 说明: 要.说明 }) : null;
      if (!果) {
        var v = null;
        try { if (typeof newVarItem === 'function') v = newVarItem() } catch (e) {}
        if (!v) v = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), objectId: '', enabled: true, type: 要.类型, defaultValue: String(要.初值 == null ? '' : 要.初值), description: 要.说明, updateRule: '', readMode: 'on_demand', order: V.variables.length, writers: [], gates: [] };
        v.title = 要.名;
        if (要.类型 === 'number') { v.最小 = 要.小; v.最大 = 要.大; v.下限策略 = '固定' }
        V.variables.push(v); 有[要.名] = v;
      } else { 有[要.名] = 果.变量 }
      建.push(要.名);
    });
    if (建.length) {
      try {
        if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars();
        else if (typeof vSaveVars === 'function') vSaveVars();
      } catch (e) {}
    }
    return { 建: 建, 冲突: 冲突 };
  }

  /* ---------------- 条目：期望形状 / 查找 / 新建 / 更新 ---------------- */
  function 重算日常变量(数据, 旧数据) {
    var 果 = { 改: 0, 属性改: 0, 提示: '' };
    var d = 规范日常(数据 && 数据.日常);
    if (!d.启用) return 果;
    var V = 读VARS();
    if (!V || !Array.isArray(V.variables)) return 果;
    var 有 = {};
    V.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = v });
    var 动 = false;
    /* ① 属性变量：初值 / 范围按配置更新（切开场白预设 = 改初值） */
    属性们(d).forEach(function (a) {
      var 现 = 有['日常_' + a];
      if (!现) return;
      var 初 = 属性初值(d, a), 范 = 属性范围(d, a);
      var 要改 = String(现.defaultValue) !== String(初) || Number(现.最小) !== 范.小 || Number(现.最大) !== 范.大;
      if (!要改) return;
      现.defaultValue = String(初); 现.最小 = 范.小; 现.最大 = 范.大;
      果.属性改++; 动 = true;
    });
    /* ② NPC 三个变量：只有「配置 / 角色性别 / 标签 / 偏好」真的变了才覆盖 */
    var 旧d = 旧数据 ? 规范日常(旧数据.日常) : null;
    function 指纹(dd, 角色表) {
      return JSON.stringify([
        dd.性别规则, dd.主角性别, dd.阈值, dd.倍率, dd.属性列表,
        Object.keys(角色表 || {}).sort().map(function (n) {
          var rr = 规范角色数据(n, 角色表[n], dd);
          return [n, rr.性别, rr.标签, rr.日常偏好, rr.日常阈值 || null];
        })
      ]);
    }
    var 配置变了 = !旧d || 指纹(d, 数据.角色) !== 指纹(旧d, 旧数据.角色);
    if (配置变了) {
      Object.keys(数据.角色 || {}).forEach(function (名) {
        var m = 印象明细(名, 数据, true);
        if (!m) return;
        var 改过 = 0;
        [['日常_' + 名 + '_印象', String(m.分)], ['日常_' + 名 + '_档', String(m.档)], ['日常_' + 名 + '_系数', String(m.系数)]].forEach(function (x) {
          var 现2 = 有[x[0]];
          if (现2 && String(现2.defaultValue) !== x[1]) { 现2.defaultValue = x[1]; 改过++ }
        });
        if (改过) { 果.改++; 动 = true }
      });
    }
    if (动) { try { if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars(); else if (typeof vSaveVars === 'function') vSaveVars() } catch (e) {} }
    var 话 = [];
    if (果.改) 话.push('按新配置重算 ' + 果.改 + ' 位 NPC 的印象/档/系数');
    if (果.属性改) 话.push('更新 ' + 果.属性改 + ' 个属性变量的初值/范围');
    果.提示 = 话.join('；');
    return 果;
  }
  /* 保留集合之外的 日常_* 变量全部清掉（体系关闭 / 删属性 / 删角色） */
  function 清理日常变量(数据) {
    var 表 = 日常变量清单(数据);
    var 留 = {};
    表.forEach(function (要) { 留[要.名] = true });
    var V = 读VARS();
    if (!V || !Array.isArray(V.variables)) return 0;
    var 前 = V.variables.length;
    V.variables = V.variables.filter(function (v) {
      var t = String((v && v.title) || '');
      if (t.indexOf('日常_') !== 0) return true;
      return !!留[t];
    });
    var 删 = 前 - V.variables.length;
    if (删) { try { if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars(); else if (typeof vSaveVars === 'function') vSaveVars() } catch (e) {} }
    return 删;
  }
  /* 跨体系引用检查：谁还在引用 日常_* 变量（事件正文 / 门槛 EJS / 其它条目） */
  function 找日常引用(数据) {
    var 出 = [];
    function 是自产(题) {
      var t = String(题 || '');
      var 隔 = (条目模块() && 条目模块().格式 && 条目模块().格式.分隔符) ? 条目模块().格式.分隔符 : String.fromCharCode(183);
      return 是注入题(t) || new RegExp('^.+?' + 隔 + '关系阶段表现$').test(t) || t === 日常注入题;
    }
    try {
      var C = 读CARD();
      ((C && C.entries) || []).forEach(function (e) {
        if (!e || 是自产(e.title)) return;
        var 文 = String(e.body == null ? '' : e.body);
        if (/日常_[^\s'\"<>{},，、；;（）()]+/.test(文)) 出.push('条目「' + String(e.title || e.short) + '」');
      });
    } catch (e) {}
    try {
      var 图 = (typeof STORY !== 'undefined' && STORY && STORY.图) || {};
      ((图.节点) || []).forEach(function (n) {
        var 文 = JSON.stringify(((n && n.门槛) || {}));
        if (/日常_/.test(文)) 出.push('导图节点「' + String(n.标题 || n.id) + '」的门槛');
      });
    } catch (e2) {}
    return 出.filter(function (x, i, a) { return a.indexOf(x) === i }).slice(0, 6);
  }
  function 找条目题(题) {
    var C = 读CARD();
    if (!C || !Array.isArray(C.entries)) return null;
    return C.entries.filter(function (e) { return e && String(e.title) === String(题) })[0] || null;
  }
  /* 保存时同步日常：变量（缺就补、不覆盖已有值）+ 「日常印象·每轮注入」条目 + 清理残留 */
  async function 同步日常(数据, 旧数据) {
    数据 = 数据 || 读数据();
    var d = 规范日常(数据.日常);
    数据.日常 = d;
    var 果 = { 建: [], 删: [], 冲突: [], 条目: '没变', 提示: [] };
    if (!d.启用) {
      果.删变量 = 清理日常变量(数据);
      var 旧条 = 找条目题(日常注入题);
      if (旧条) { await 删条目(旧条); 果.条目 = '删掉' }
      数据.日常.条目 = {};
      return Promise.resolve(果);
    }
    var 变果 = 确保日常变量(数据);
    果.建 = 变果.建 || []; 果.冲突 = 变果.冲突 || [];
    果.删变量 = 清理日常变量(数据);
    var 重果 = 重算日常变量(数据, 旧数据);
    果.重算 = 重果.改; 果.属性改 = 重果.属性改; 果.重算提示 = 重果.提示;
    if (重果.提示) 果.提示.push('日常：' + 重果.提示);
    var 望 = {
      标题: 日常注入题, 正文: 日常注入EJS(数据), 板: 'concept', 子: 'code',
      flags: ['ondemand', 'public'], 内容: { mode: 'ejs', role: 'standard' }, 别名: []
    };
    var 条 = 找条目(数据.日常.条目) || 找条目题(日常注入题);
    if (!望.正文) {
      if (条) { await 删条目(条); 果.条目 = '删掉' }
      数据.日常.条目 = {};
      return Promise.resolve(果);
    }
    if (!条) {
      return 建条目(望).then(function (e) {
        if (!e) { 果.条目 = '建失败'; return 果 }
        数据.日常.条目 = { short: e.short, id: e.id }; 果.条目 = '新建';
        return 果;
      });
    }
    return 更新条目(条, 望).then(function (变了) {
      if (变了) 果.条目 = '更新';
      数据.日常.条目 = { short: 条.short, id: 条.id };
      return 果;
    }, function (e) {
      throw new Error('日常「' + (望.标题 || 条.title || 条.short || '条目') + '」没写进去：' + ((e && e.message) || e));
    });
  }


  /* ============================================================
     情境提示（2026-11-26 · 原任务 §7.17 / §8.1–8.10）
     ------------------------------------------------------------
     只给单个角色加一个**选填**列表，不另建工作台：
       CARDINFO['关系阶段表现'].角色.<角色名>.情境提示 = [{
         节点ID列表: ['n6', 'n7'],       // 导图节点 id；同组任选其一
         表现阶段: ['信任', '知心'],     // 判 _e深（心防压过之后的表现深度）；任选其一
         事实旗标: ['旗_旧谱合奏'],      // 必须为真；缺失 / 'false' 都不算
         提示: '只有这几个节点、这个深度、这件事已发生时才给 AI 的一句'
       }]
     行内至少有一个明确限定（节点 / 阶段 / 旗标），且必须有提示正文；
     没有限定的行不生成任何隐私提示。整个 EJS 段落在现有「真实在场」
     外层以内、好感/心防判档之后输出；不按人数猜公开/私下，不读心、
     不替玩家选路线、不发奖、不改变量。
     上限：20 行 / 每类条件 20 个 / 单个条件 80 字 / 提示 500 字。
     读回：关系阶段.读角色情境提示(角色)
     保存：关系阶段.保存角色情境提示(角色, 行们) → 现有 写入() → STORE.saveCard()
     未配置此字段的卡：规范 / 生成 / 保存都与旧版逐字一致。
     ============================================================ */
  var 情境提示上限 = 20;
  var 情境提示字数 = 500;
  var 情境条件个数 = 20;
  var 情境条件字数 = 80;
  function 情境名单(value) {
    var rows = Array.isArray(value) ? value : (value == null ? [] : [value]);
    return 唯一们(rows.map(function (x) {
      return String(x == null ? '' : x).trim().slice(0, 情境条件字数);
    })).slice(0, 情境条件个数);
  }
  function 规范情境提示(原) {
    if (!Array.isArray(原)) return [];
    var 出 = [];
    原.forEach(function (x) {
      if (!x || typeof x !== 'object' || Array.isArray(x)) return;
      var 节点 = 情境名单(x.节点ID列表);
      var 阶段 = 情境名单(x.表现阶段);
      var 旗标 = 情境名单(x.事实旗标);
      var 提示 = String(x.提示 == null ? '' : x.提示).trim().slice(0, 情境提示字数);
      if (!提示) return;
      if (!节点.length && !阶段.length && !旗标.length) return;
      出.push({ 节点ID列表: 节点, 表现阶段: 阶段, 事实旗标: 旗标, 提示: 提示 });
    });
    return 出.slice(0, 情境提示上限);
  }
  function 读角色情境提示(角色, 数据) {
    var 名 = String(角色 == null ? '' : 角色).trim();
    var d = 数据 || 当前卡数据();
    var r = 名 && d && d.角色 ? d.角色[名] : null;
    return 规范情境提示(r && r.情境提示);
  }
  function 保存角色情境提示(角色, 行们, 选项) {
    var 名 = String(角色 == null ? '' : 角色).trim();
    if (!名) return Promise.resolve({ ok: false, 错: '没有指定角色' });
    var 数据 = 当前卡数据();
    if (!数据.角色 || !数据.角色[名]) return Promise.resolve({ ok: false, 错: '没有这位角色的数据' });
    var 规范 = 规范情境提示(行们);
    if (Array.isArray(行们) && 行们.length && !规范.length) {
      return Promise.resolve({ ok: false, 错: '情境提示行至少要有一个明确限定（节点 / 阶段 / 旗标）和提示正文；未保存' });
    }
    if (规范.length) 数据.角色[名].情境提示 = 规范;
    else delete 数据.角色[名].情境提示;
    return 写入(数据, 选项).then(function (r) {
      if (!r || r.ok !== true) return r;
      return {
        ok: true, 角色: 名, 情境提示: 规范, 数据: r.数据, local: r.local === true,
        话: 规范.length
          ? ('已保存「' + 名 + '」的 ' + 规范.length + ' 条情境提示；每轮注入已按当前数据重生成。')
          : ('已清空「' + 名 + '」的情境提示；每轮注入已恢复原样。')
      };
    });
  }

  /* 按阶段表把一份角色数据补齐/排好；阶段表里已经没有的档保留在末尾（交给体检报，不悄悄删作者写的东西） */
  function 规范角色数据(名, r, 日常) {
    r = (r && typeof r === 'object') ? r : {};
    var 日常规 = 规范日常(日常);
    var 表 = 阶段表();
    var 现 = Array.isArray(r.阶段) ? r.阶段.slice() : [];
    var 出 = {
      性格: String(r.性格 == null ? '' : r.性格),
      优缺点: String(r.优缺点 == null ? '' : r.优缺点),
      爱好: String(r.爱好 == null ? '' : r.爱好),
      性别: (['男', '女', '其他'].indexOf(String(r.性别)) >= 0) ? String(r.性别) : '',
      人设: 规范人设(r.人设),
      标签: [],
      标签自动: r.标签自动 !== false,
      日常偏好: {},
      偏好自动: r.偏好自动 !== false,
      阶段: [],
      词条ID: 角色词条ID(r),
      条目: (r.条目 && typeof r.条目 === 'object') ? r.条目 : {},
      更新于: String(r.更新于 || '')
    };
    if (对象(r.亲密边界)) 出.亲密边界 = 深(r.亲密边界);
    if (净名(r.显示名)) 出.显示名 = 净名(r.显示名);
    /* 详细人设里的「性格」和顶部那行轻量性格互为兜底：一边空、另一边有，就补齐 */
    if (!String(出.人设.性格 || '').trim() && String(出.性格 || '').trim()) 出.人设.性格 = 出.性格;
    if (!String(出.性格 || '').trim() && String(出.人设.性格 || '').trim()) 出.性格 = 出.人设.性格;
    /* 标签：默认从「详细人设.性格」解析；作者手改/清空过（标签自动=false）就原样保留 */
    if (!出.标签自动 && Array.isArray(r.标签)) {
      r.标签.forEach(function (t) { var v = String(t == null ? '' : t).trim(); if (v && 出.标签.indexOf(v) < 0) 出.标签.push(v) });
    } else {
      出.标签 = 解析标签(出.人设.性格 || 出.性格, 日常规.标签库);
    }
    /* 单人阈值覆盖：只有真的写了才带这个字段（保存时也只写覆盖过的人） */
    var 单人阈 = 规范单人阈值(r.日常阈值);
    if (单人阈) 出.日常阈值 = 单人阈;
    /* NPC 日常偏好：默认由标签推导；作者在矩阵里改过（偏好自动=false）就按数字保留 */
    if (!出.偏好自动 && r.日常偏好 && typeof r.日常偏好 === 'object' && !Array.isArray(r.日常偏好)) {
      Object.keys(r.日常偏好).forEach(function (a) { var v = String(a == null ? '' : a).trim(); if (v) 出.日常偏好[v] = 数夹(r.日常偏好[a], 0, 100) });
    } else {
      出.日常偏好 = 推导偏好(出.标签, 日常规.标签权重, 属性们(日常规));
    }
    表.forEach(function (s) {
      var 中 = null;
      for (var i = 0; i < 现.length; i++) {
        if (现[i] && String(现[i].名 == null ? '' : 现[i].名).trim() === String(s.名)) { 中 = 现[i]; 现.splice(i, 1); break }
      }
      if (!中 && 现.length && !String(现[0].名 == null ? '' : 现[0].名).trim()) 中 = 现.shift();
      出.阶段.push(规范一档(中 ? Object.assign({ 名: s.名 }, 中) : 空档(s.名), 出.标签));
    });
    现.forEach(function (x) { if (x && String(x.名 == null ? '' : x.名).trim()) 出.阶段.push(规范一档(x, 出.标签)) });
    /* 选填：没配置就不写这个键，老卡数据逐字不变；显式空列表也原样保留 */
    if (Object.prototype.hasOwnProperty.call(r, '情境提示')) 出.情境提示 = 规范情境提示(r.情境提示);
    return 出;
  }
  function 新角色数据(名) {
    var 表 = 阶段表();
    return { 性格: '', 优缺点: '', 爱好: '', 性别: '', 人设: 规范人设({}), 标签: [], 标签自动: true, 日常偏好: {}, 偏好自动: true, 阶段: 表.map(function (s) { return 空档(s.名) }), 条目: {}, 更新于: '' };
  }
  /* ============================================================
     主角（2026-10-21）
     ------------------------------------------------------------
     用户原话：「角色好感设定的那个模块，要有主角的设定位置，
     能留给制卡者进行修改。」

     为什么放在这儿：好感度是**双向关系** —— 只写 NPC 是谁、不写你是谁，
     AI 演出来的「他怎么看玩家」就只能靠猜。这一格是给作者的落笔处。

    三条边界（都是故意的）：
       · **不建变量**：主角不是 NPC，没有 好感度_ / 心墙_ 那四件套
       · **不生成条目**：写在这里不会自动进上下文；要用就写成词条
         （避免「以为写在这儿 AI 就看得见」）
       · **原样存**：只做长度截断，不改写、不补全
     ============================================================ */
  var 主角上限 = { 名: 40, 身份: 60, 设定: 800 };
  function 规范主角(o) {
    var x = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    function 取(k) { return String(x[k] == null ? '' : x[k]).slice(0, 主角上限[k]) }
    return {
      名: 取('名'), 身份: 取('身份'), 设定: 取('设定'),
      ...((typeof x.年龄设定 === 'string' || typeof x.年龄设定 === 'number') ? { 年龄设定: x.年龄设定 } : {}),
      /* 生成过的条目记在这儿，下次更新/删除靠它 —— 和 `数据.角色[x].条目` 同一个用法 */
      条目: (x.条目 && typeof x.条目 === 'object' && x.条目.注入) ? { 注入: x.条目.注入 } : {}
    };
  }
  function 主角有内容(g) {
    g = 规范主角(g);
    return !!(g.名 || g.身份 || g.设定);
  }

  /* ============================================================
     **主角要落成哪 4 个变量**
     ------------------------------------------------------------
     名字 / 身份 / 性别 / 设定。前三个进注入（AI 每轮要知道「你是谁」），
     设定只在条目里带前 260 字（800 字全塞进去会把注入预算吃光）。

     性别单独一个变量：`日常.主角性别` 现在只影响「性别规则能不能产生吸引档」，
     是**制卡者**填的；玩家自己改性别时，改的是这个变量。
     两者不一致时以变量为准 —— 判据在 `当前主角()` 里。
     ============================================================ */
  /* ============================================================
     **主角标签：谁是「可选项」，谁是「默认值」**（2026-10-24 用户口径）
     ------------------------------------------------------------
     用户：「主角的标签不是给制作者选的，是给玩家选的，这里放这个的目的是
           为了让制作者给主角添加新标签，然后制作成卡后，能在开头的前端里面
           出现选择，让玩家选。」
     所以三个数分工固定：
       `标签库`      词表（作者加词）
       `主角标签可选` 开放给玩家的子集（空 = 整库开放）
       `主角标签`     默认值（玩家没勾时用，通常空）
       `主角标签数`   玩家最多几个
     ============================================================ */
  function 主角可选(日常) {
    var d = 日常 || 默认日常();
    var 库 = (d && Array.isArray(d.标签库)) ? d.标签库 : [];
    var 可 = (d && Array.isArray(d.主角标签可选)) ? d.主角标签可选.filter(function (t) { return 库.indexOf(t) >= 0 }) : [];
    return 可.length ? 可 : 库.slice();
  }

  /** 变量 `主角_标签` 的初值：作者给的默认（顿号串）。没设就是空串 */
  function 主角标签初值(数据) {
    var d = 规范日常((数据 || {}).日常);
    var 可 = 主角可选(d);
    var 默 = (d.主角标签 || []).filter(function (t) { return 可.indexOf(t) >= 0 });
    return 默.slice(0, d.主角标签数).join('、');
  }

  /** 把「顿号/逗号/空格串」或数组都收成数组 —— 玩家选完写回来是**字符串** */
  function 归标签(x) {
    if (Array.isArray(x)) return x.map(function (t) { return String(t == null ? '' : t).trim() }).filter(Boolean);
    return String(x == null ? '' : x).split(/[、,，;；\s]+/).map(function (t) { return t.trim() }).filter(Boolean);
  }

  function 主角变量清单(数据) {
    var g = 规范主角((数据 || {}).主角);
    var 性别 = String(((数据 || {}).日常 || {}).主角性别 || '');
    return [
      { 名: '主角_名', 类型: 'string', 初值: g.名, 说明: '玩家角色的名字。制卡者填的是**初值**；玩家在「开场填写」页改它，AI 读到的是改完的。' },
      { 名: '主角_身份', 类型: 'string', 初值: g.身份, 说明: '玩家角色的身份/立场（初值同样来自制卡者，玩家可改）。' },
      { 名: '主角_性别', 类型: 'string', 初值: 性别, 系统字段: '主角_性别', 系统选项: ['', '男', '女', '其他'], 说明: '玩家角色的性别（不填/男/女/其他）。前端算印象分时优先读它，空则退回 日常.主角性别。' },
      { 名: '主角_设定', 类型: 'string', 初值: g.设定, 说明: '玩家角色的自由设定（长文本）。注入时只取前 260 字。' },
      /* **主角的标签是玩家选的**（2026-10-24 用户口径）：
         作者在工作室只决定「开放哪些词、最多几个」，玩家在开场页勾。
         初值 = 作者给的默认（通常空）；存成 `温柔、元气` 这种顿号串。 */
      { 名: '主角_标签', 类型: 'string', 初值: 主角标签初值(数据), 说明: '玩家在开局选的性格标签（顿号分隔）。作者填的是**默认值**；NPC 的契合/冲突匹配和 AI 每轮注入都读它。' },
      /* ============================================================
         **玩家选的「初始功法 / 初始物品」**（2026-10-26 · 任务清单第 5 项）
         ------------------------------------------------------------
         这两格以前根本不存在：开场填写页能选，`主角自建.套用()` 不认，
         于是"填了等于没填"。

         为什么建在**这里**（而不是 `数据装配.变量表`）：
         它们是「玩家是谁」的一部分，真源是主角这一份变量清单；
         `数据装配.变量表` 是战斗那一摊的，塞进去会让每张卡都多两个
         永远不写的空变量（本项目最忌讳那种"建了没人写"的格子）。

         为什么初值必须 string 且空串：`变量接口` 的 `/^主角_/` 判 string；
         而 `主角自建.功法们 / 物品们` 按顿号/逗号/竖线/空白拆，
         空串 = 没选 = 一个字节都不动。
         ============================================================ */
      { 名: '主角_功法', 类型: 'string', 初值: '', 说明: '玩家开场选的功法，顿号分隔（「御风剑诀、混元剑经」）。开战时进 `档.功法们`，层 0' },
      { 名: '主角_物品', 类型: 'string', 初值: '', 说明: '玩家开场选的物品，顿号分隔。开战时进战利档（背包）；**名册里没有的不给**' }
    ];
  }

  function 读数据() {
    var 原 = null;
    try { var ci = 读CARDINFO(); 原 = ci ? ci[数据键] : null } catch (e) {}
    if (!原 || typeof 原 !== 'object') 原 = null;
    var 出 = {
      version: 1,
      生成快照: 原 ? 原.生成快照 !== false : true,
      注入范围: 规范注入范围(原 ? 原.注入范围 : null),
      角色: {},
      条目: (原 && 原.条目 && typeof 原.条目 === 'object' && !Array.isArray(原.条目)) ? 原.条目 : {}
    };
    /* 主角（2026-10-21，用户要的）：**给制卡者留的一格**。
       好感是「他和你」的关系 —— 没有「你是谁」，AI 只能猜。
       这里只存文字（不建变量、不生成条目），制卡者想怎么写就怎么写。 */
    if (原 && 对象(原.亲密边界)) 出.亲密边界 = 深(原.亲密边界);
    if (原 && 对象(原.表白)) 出.表白 = 深(原.表白);
    出.主角 = 规范主角(原 ? 原.主角 : null);
    出.日常 = 规范日常(原 ? 原.日常 : null);
    出.版本 = 原 ? (isFinite(Number(原.版本)) ? Math.max(1, Math.round(Number(原.版本))) : 1) : 1;
    出.注入上限 = 原 ? Math.max(200, Math.min(2000, Math.round(Number(原.注入上限) || 500))) : 500;
    /* ============================================================
       心墙压档（2026-10-21）—— **galgame 模式默认开**
       ------------------------------------------------------------
       用户原话：「好感度和心墙系统，就是专门为了 galgame 模式做的，
       这个模式就是要默认开启」。

       所以这不是「加了个可选功能」，是**galgame 卡本来就该有的那道闸**：
       `心墙_` 初值 100 = 刚认识 = 只能演到「交好」那一层；
       事件把心墙降下来，才一层层打开。**心墙 100 的卡被压是设计，不是误伤。**

       两个数分工（`互动轮_` 和生分已经砍掉，用户：token 消耗）：
         好感度_  他把你放在哪（敌 / 陌 / 友 / 密）—— **只有它能改阶段名**
         心墙_    他愿意让你看到多深 —— 压的是「表现」，不是阶段名

       留一个 `心墙压档: false` 的口子给不想要这道闸的卡；
       老卡没有这个字段 → 按 true 处理（默认开）。
       ============================================================ */
    出.心墙压档 = 原 ? (原.心墙压档 !== false) : true;
    出._原始有 = !!原;
    出._结构坏 = !!(原 && (typeof 原 !== 'object' || Array.isArray(原) || (原.角色 !== undefined && (typeof 原.角色 !== 'object' || Array.isArray(原.角色)))));
    if (原 && 原.角色 && typeof 原.角色 === 'object') {
      Object.keys(原.角色).forEach(function (名) { 出.角色[名] = 规范角色数据(名, 原.角色[名], 出.日常) });
    }
    return 出;
  }
  /** 卡级开关：心墙要不要压「表现深度」。**galgame 模式默认开**（只有显式写 false 才关） */
  function 心墙压档() {
    try {
      var ci = 读CARDINFO();
      var d = ci && ci[数据键];
      if (!d) return true;              // 卡还没配过这套 → 按默认（开）
      return d.心墙压档 !== false;
    } catch (e) { return true }
  }
  function 取存错(r, 缺) {
    return (r && (r.错 || r.error || r.message)) || (typeof r === 'string' ? r : 缺);
  }
  function 存回执(r, 缺, 本地) {
    if (!r) return { ok: false, 错: 缺 + '：无回执' };
    if (r.ok !== true) return { ok: false, 错: 取存错(r, 缺) };
    return { ok: true, local: !!(本地 || r.local === true) };
  }
  function 写卡数据(d, 选项) {
    选项 = 选项 || {};
    var ci = 读CARDINFO();
    if (!ci) return Promise.resolve({ ok: false, 错: '没有 CARDINFO（页面没启动完？）' });
    ci[数据键] = d;
    var 已本地 = 选项.本地 === undefined ? (typeof STORE !== 'undefined' && STORE.live === false) : 选项.本地 === true;
    if (typeof STORE === 'undefined' || !STORE.saveCard) {
      return Promise.resolve(已本地 ? { ok: true, local: true } : { ok: false, 错: 'STORE.saveCard 不可用' });
    }
    try {
      return Promise.resolve(STORE.saveCard()).then(function (r) {
        return 存回执(r, '卡片保存失败', 已本地);
      }, function (e) {
        return { ok: false, 错: 取存错(e, '卡片保存异常') };
      });
    } catch (e) {
      return Promise.resolve({ ok: false, 错: 取存错(e, '卡片保存异常') });
    }
  }

  /* ============================================================
     表现子档（6 → 12，可选）
     ------------------------------------------------------------
     用户（2026-10-19 进阶）：六档判定档不变，每档可以再拆两个「表现子档」
     （如 交好 21~35 / 36~50）。作者可只拆几个、也可只填一部分 ——
     空档允许，没必要真做 12 档。关掉某个父档的子档 = 这一档退回 1 档。

     区间一律由程序生成（父档中点剖开），作者只填表现文字；区间可能被
     手改坏（导入 / 旧数据 / 数值模型改过），所以体检会查越界/空洞/重叠/缺档。
     ============================================================ */
  function 修补子档(r) {
    var 表 = 阶段表();
    (r && r.阶段 || []).forEach(function (档, i) {
      if (!子档开(档)) return;
      var 父 = 表[i] || { 名: 档.名, 起: 档.起, 止: 档.止 };
      if (子档问题(父, 档)) 档.子档 = 拆父档(父, 档.子档);
    });
    return r;
  }
  /* 有效表现档（6~12）：父档没拆 = 1 档；拆了且区间合法 = 2 档；拆坏了的先按父档算（体检会报） */
  function 有效档们(角色数据) {
    var 表 = 阶段表();
    var r = 角色数据 || {};
    var 出 = [];
    表.forEach(function (父, i) {
      var 档 = (r.阶段 || [])[i] || 空档(父.名);
      if (子档开(档) && !子档问题(父, 档)) {
        档.子档.档们.forEach(function (子, j) {
          出.push({
            父: 父, 父名: String(父.名), 子: 子, 子序: j,
            名: String(子.名 || (父.名 + '·' + (j === 0 ? '前' : '后'))),
            起: Number(子.起), 止: Number(子.止),
            表现: { 行为: 子.行为, 称呼: 子.称呼, 台词: 子.台词, 边界: 子.边界 },
            摘要: 父档摘要(档)
          });
        });
      } else {
        出.push({ 父: 父, 父名: String(父.名), 子: null, 子序: -1, 名: String(父.名),
          起: Number(父.起), 止: Number(父.止),
          表现: { 行为: 档.行为, 称呼: 档.称呼, 台词: 档.台词, 边界: 档.边界 }, 摘要: '' });
      }
    });
    return 出.sort(function (a, b) { return a.起 - b.起 });
  }
  /* 父档摘要一句：拆子档后给 AI 看的那一句（父档的「行为」，没有就用称呼/台词/边界） */
  function 父档摘要(父档数据) {
    父档数据 = 父档数据 || {};
    var 们 = ['行为', '称呼', '台词', '边界'];
    for (var i = 0; i < 们.length; i++) {
      var t = String(父档数据[们[i]] == null ? '' : 父档数据[们[i]]).trim();
      if (t) return t;
    }
    return '';
  }
  function 表现档名们(角色数据) {
    return 有效档们(角色数据).map(function (x) { return x.名 });
  }
  /* 值落在哪一档：先在有效表现档里找（拆了子档就落到子档） */
  function 查档(角色, 值, 角色数据) {
    var 表 = 阶段表();
    if (!表.length) return null;
    var v = Number(值);
    if (!isFinite(v)) v = 0;
    var r = 角色数据;
    if (!r) {
      r = 读数据().角色[角色];
      if (!r) r = { 阶段: 表.map(function (s) { return 空档(s.名) }) };
    }
    var 档们 = 有效档们(r);
    for (var i = 0; i < 档们.length; i++) if (v <= 档们[i].止) return 档们[i];
    return 档们.length ? 档们[档们.length - 1] : null;
  }
  /* 只读档位文案：「值 40 → 交好（21~50）·交好·后段（36~50）」 */
  function 档位话(角色, 值) {
    var d = 查档(角色, 值);
    if (!d) return '';
    var 段 = '值 ' + Math.round(Number(值) || 0) + ' → ' + d.父名 + '（' + 区间文(d.父) + '）';
    if (d.子) 段 += '·' + d.名 + '（' + 区间文({ 起: d.起, 止: d.止 }) + '）';
    return 段;
  }
  /* 当前阶段（父档，HUD / 旧调用点用的口径） */
  /* ============================================================
     **吃好感声明**（2026-10-28 · 清单 B4-14 / C-5 B 方案）
     ------------------------------------------------------------
     落账的实现只有一份：`好感.吃声明()`（纯函数、进卡的运行时）。
     这里只补一样它不知道的东西 —— **阶段表**：
     好感 30 跨到下一档时，`关系_<名>` 得跟着变，而阶段表在 galgame 这套里。

     不在这里再写一遍加减的原因：战斗里也要加减（队友挡刀），
     两处各一份就会「战斗里 +2、页面里 +3」，而看的人是同一个人。
     ============================================================ */
  function 吃好感(声明们, 账) {
    var H = (typeof 根 !== 'undefined' && 根) ? 根.好感 : null;
    if (!H || typeof H.吃声明 !== 'function') {
      return { 账: 账 || {}, 改们: [], 跳过: [{ 名: '', 话: '好感模块没载入（index.html 缺 好感.js）' }] };
    }
    return H.吃声明(声明们, 账, {
      /* **魅力在 galgame 上恒 1**（Q68 · 2026-10-30）：这张卡的感情线由六档 + 心墙 +
         演法管，魅力只在普通卡里当「好感获得系数」。这一行是那件事的唯一开关 ——
         不写它，`好感.吃声明` 只能按前缀猜，而「两套都开着」的卡就猜错。
         （普通卡那句：魅力值不用递，`吃声明` 自己从账里的 `主角_魅力` 读。） */
      是否galgame: 是g卡(),
      阶段: function (名, 值) {
        var 表 = 阶段表();
        if (!表.length) return '';
        for (var i = 0; i < 表.length; i++) if (值 <= Number(表[i].止)) return 表[i].名;
        return 表[表.length - 1].名;
      }
    });
  }

  /** 当前阶段(角色, 变量)：好感度落在阶段表的哪一档（拿不到表就 null） */
  function 当前阶段(角色, 变量) {
    var 表 = 阶段表();
    if (!表.length) return null;
    var v = 变量 ? Number(变量['好感度_' + 角色]) : NaN;
    if (!isFinite(v)) v = 0;
    for (var i = 0; i < 表.length; i++) if (v <= Number(表[i].止)) return 表[i];
    return 表[表.length - 1];
  }
  /* 当前表现档 = 父档 + 子档（没拆子档时子档为 null） */
  function 当前表现档(角色, 变量) {
    var v = 变量 ? Number(变量['好感度_' + 角色]) : NaN;
    if (!isFinite(v)) v = 0;
    return 查档(角色, v);
  }

  /* ---------------- 生成：每轮注入 EJS ---------------- */
  /* 只允许 getvar(变量) 比较 字面量（项目 EJS 规矩）；用 if/else-if 链，
     当前落在哪一档就只吐那一档那一节 —— 拆了子档时 = 当前一个子档 + 父档摘要一句。
     禁止裸变量名 / 函数调用 / || / !。 */
  /* 模型摘要只取明确可公开的字段。背景、秘密与自定义原文仍留在作者数据。 */
  function 人设摘要行(角色数据, 上限) {
    上限 = Math.max(0, Number(上限 == null ? 500 : 上限));
    var r = 规范角色数据('', 角色数据 || {});
    var 人 = 规范人设(r.人设);
    var 行 = [], 用 = 0;
    function 试(标签, 值) {
      var v = 截到(值, 60);
      if (!v) return;
      var 一 = '· ' + 标签 + '：' + v;
      if (用 + 一.length > 上限) return;
      行.push(一); 用 += 一.length;
    }
    公开人设字段.forEach(function (k) { 试(k, 人[k]) });
    return 行;
  }
  /**
   * 注入里的「关系」那一行 —— 和「表现」是两件事，必须分开写。
   *
   * 用户 2026-10-21 的原话：
   *   「心防高，友不能叫仇视啊，只能叫防备或者生分等」「仇视与否是看好感度的」
   *   「生分就算了，token 消耗问题」
   *
   * 所以标题里的「表现：交好」是**能演到哪一层**，
   * 这一行的「关系」是**他心里把你放在哪**（只按好感，和 HUD 显示的一致）。
   * 被压住时多说一句「防备」—— 只有这一个词了，生分已经砍掉。
   *
   * **只写一次**（放在所有档位分支外面），不要每档抄一遍 —— 那是 6 份同样的文本。
   * 没装心防模块时不要调它（那时表现就是关系，标题已经写了）。
   */
  function 关系行() {
    return '关系：<%- _e档 %>' +
      '<% if (_e注 === "防备") { %>（他还存着防备 —— 只肯让你看到上面这一层，别写得毫无保留）' +
      '<% } %>';
  }

  /* ============================================================
     情境提示 EJS（2026-11-26）
     ------------------------------------------------------------
     **只生成条件 + 作者原话，不生成任何新规则。**
     每个条件组都是「作者明示」：
       · 节点ID列表：任一命中（真实场合由作者选节点，不按人数猜公开/私下）
       · 表现阶段：_e深 任一命中（心防限制后的实际表现深度；无 _e深 时整行不生成）
       · 事实旗标：全部为真（true / 1 / 'true' / '1'；缺、'false'、0 都不算）
      作者提示和旗标名都当数据：提示放进 `<%- "…" %>` 的 JS 字符串里，
      旗标 / 节点 / 阶段用 EJS字串 生成字面量 —— 不把可执行模板记号写进正文。

      在场（2026-11-26 · T36 独审整改）：
        全局「注入范围.启用」开着时，整条注入已有外层守卫，这里直接复用；
        关着时也必须按当前图的现场 / 作者明示远程单独包住，缺图或缺参与人不生成。
        独立守卫用自己的标记/中间量，不冒充原生导出替换整词条守卫的机器标记。
      ============================================================ */
  function 生成情境提示EJS(角色, 角色数据, 有防, 选项) {
    var o = 选项 || {};
    var r = 规范角色数据(角色, 角色数据 || {});
    有防 = 有防 === true;
    var 行们 = (r.情境提示 || []).filter(function (x) {
      if (!x || !String(x.提示 || '').trim()) return false;
      var 节点 = Array.isArray(x.节点ID列表) ? x.节点ID列表 : [];
      var 阶段 = Array.isArray(x.表现阶段) ? x.表现阶段 : [];
      var 旗标 = Array.isArray(x.事实旗标) ? x.事实旗标 : [];
      if (!节点.length && !阶段.length && !旗标.length) return false;
      if (阶段.length && 有防 !== true) return false;
      return true;
    });
    if (!行们.length) return '';
    var 外层已包 = o.外层在场守卫 === true;
    var 守卫 = 外层已包 ? null : 生成情境在场守卫(角色, o);
    if (!外层已包 && !守卫) return '';
    var 出 = ['<%# 情境提示：作者配置的节点 / _e深 / 事实旗标；条件不全时不输出 %>'];
    行们.forEach(function (x, i) {
      var 名 = '_eQ' + i;
      var 节点名 = 名 + 'N';
      var 阶名 = 名 + 'S';
      var 旗名 = 名 + 'F';
      var 段 = [];
      段.push('<% var ' + 名 + ' = true; %>');
      if (x.节点ID列表.length) {
        段.push('<% var ' + 节点名 + ' = false; %>');
        x.节点ID列表.forEach(function (id) {
          段.push('<% if (getvar(\'当前节点\') === ' + EJS字串(id) + ') { ' + 节点名 + ' = true; } %>');
        });
        段.push('<% if (' + 节点名 + ' === false) { ' + 名 + ' = false; } %>');
      }
      if (x.表现阶段.length) {
        段.push('<% var ' + 阶名 + ' = false; %>');
        x.表现阶段.forEach(function (档) {
          段.push('<% if (_e深 === ' + EJS字串(档) + ') { ' + 阶名 + ' = true; } %>');
        });
        段.push('<% if (' + 阶名 + ' === false) { ' + 名 + ' = false; } %>');
      }
      x.事实旗标.forEach(function (旗, j) {
        var 值 = 旗名 + '_' + j;
        段.push('<% var ' + 值 + ' = getvar(' + EJS字串(旗) + '); %>');
        段.push('<% var ' + 值 + 'T = false; %>');
        段.push('<% if (' + 值 + ' === true) { ' + 值 + 'T = true; } %>');
        段.push('<% if (' + 值 + ' === 1) { ' + 值 + 'T = true; } %>');
        段.push('<% if (String(' + 值 + ').toLowerCase().trim() === \'true\') { ' + 值 + 'T = true; } %>');
        段.push('<% if (String(' + 值 + ').toLowerCase().trim() === \'1\') { ' + 值 + 'T = true; } %>');
        段.push('<% if (' + 值 + 'T === false) { ' + 名 + ' = false; } %>');
      });
      段.push('<% if (' + 名 + ' === true) { %>');
      段.push('<%- ' + EJS字串('【' + 角色 + ' · 情境提示】') + ' %>');
      段.push('<%- ' + EJS字串(x.提示) + ' %>');
       段.push('<% } %>');
       出.push(段.join(C0));
    });
    var 文 = 出.join(C0);
    return 守卫 ? (守卫.头 + C0 + 文 + C0 + 守卫.尾) : 文;
  }

  var 亲密边界来源 = 'galgame-intimacy-boundary';
  var 亲密边界常驻文字 = '未放行的亲密内容一律拒绝。';
  var 亲密边界段首 = '<%# galgame-intimacy-boundary:start %>';
  var 亲密边界段尾 = '<%# galgame-intimacy-boundary:end %>';
  var 亲密默认阶段 = { 牵手: '交好', 拥抱: '信任', 亲吻: '知心' };
  var 亲密事项 = Object.keys(亲密默认阶段);

  function 已知未成年(年龄) {
    var 文 = 净名(年龄).normalize('NFKC');
    if (!文) return false;
    if (/未成年|未满\s*(?:18|十八)|(?:^|[^〇零一二两三四五六七八九十百])(?:十[一二三四五六七]?|[〇零一二两三四五六七八九])\s*(?:周?岁|$)/.test(文)) return true;
    if (/^\d{1,3}(?:\.\d+)?$/.test(文)) return Number(文) < 18;
    var 年龄段 = /(?:^|[^0-9.])(\d{1,3}(?:\.\d+)?)(?:\s*[~～–—至-]\s*\d{1,3}(?:\.\d+)?)?\s*(?:周?岁|years? old)/gi;
    return Array.from(文.matchAll(年龄段)).some(function (m) { return Number(m[1]) < 18; });
  }

  function 亲密边界启用(数据) {
    var 配置 = 数据 && 数据.亲密边界;
    return !!(配置 && 配置.启用 === true && 配置.主角成年 === true &&
      !已知未成年(数据.主角 && 数据.主角.年龄设定));
  }

  function 生成亲密边界常驻(数据) {
    if (!亲密边界启用(数据)) return null;
    return {
      稳定键: 亲密边界来源,
      标题: '亲密边界',
      正文: 亲密边界常驻文字,
      板: 'concept', 子: 'rule',
      flags: ['always', 'public'],
      内容: { mode: 'plain_text', role: 'standard' },
      别名: [],
      hint: 亲密边界来源,
      from: { src: 亲密边界来源, ver: '1' }
    };
  }

  function 是系统亲密边界条目(e) {
    if (!e) return false;
    if (e.from && e.from.src === 亲密边界来源) return true;
    if (e.agent_selection_hint !== 亲密边界来源 && e.hint !== 亲密边界来源) return false;
    return e.body === 亲密边界常驻文字 || e.content === 亲密边界常驻文字;
  }

  function 亲密边界布尔条件(配置, 相反) {
    if (配置 == null || 配置 === '') return '';
    var 变量 = 净名(typeof 配置 === 'string' ? 配置 : 配置.变量);
    if (!变量) return 'false';
    var 等于 = typeof 配置 === 'string' || 配置.值 !== false;
    return 'getvar(' + EJS字串(变量) + ') === ' + (相反 ? !等于 : 等于);
  }

  function 生成亲密边界EJS(角色, 数据, 表, 图) {
    if (!亲密边界启用(数据) || 数据.心墙压档 === false || !Array.isArray(表) ||
        typeof 心防 === 'undefined' || !心防 || typeof 心防.算档EJS !== 'function') return '';
    var 配置 = 数据.亲密边界;
    var 人物表 = 数据.角色 || {};
    var 名们 = Object.keys(人物表);
    var 档位 = 表.map(function (档) { return 档.名; });
    var 场合表 = new Map(关系节点们(图, 数据.注入范围).map(function (场合) { return [场合.id, 场合]; }));
    function 取角色键(候选) {
      var 名 = 净名(候选);
      if (!名) return '';
      if (Object.prototype.hasOwnProperty.call(人物表, 名)) return 名;
      var 命中 = 名们.filter(function (键) { return 净名(人物表[键] && 人物表[键].显示名) === 名; });
      return 命中.length === 1 ? 命中[0] : '';
    }
    function 是否现场(场合, 键) {
      var 行 = 人物表[键];
      if (!对象(行) || !角色名规则.test(键) || 已知未成年(行.人设 && 行.人设.年龄设定)) return false;
      var 别名 = 净名(行.显示名) || 键;
      return 场合.现场.indexOf(键) >= 0 || 场合.现场.indexOf(别名) >= 0;
    }
    function 最低档(键, 事项) {
      var 人物 = 人物表[键];
      var 行 = 人物 && 人物.亲密边界;
      if (!行 || 行.成年 !== true || (行.偏好 && 行.偏好[事项] === '回避') ||
          !Array.isArray(行.允许动作) || 行.允许动作.indexOf(事项) < 0) return -1;
      var 最低 = (行.最低阶段 && 行.最低阶段[事项]) ||
        (配置.最低阶段 && 配置.最低阶段[事项]) || 亲密默认阶段[事项];
      return 档位.indexOf(最低);
    }
    function 取情境角色(项) {
      return Array.isArray(项.参与人) && 项.参与人.length ? 项.参与人 : [项.角色];
    }
    function 档达到(前, 序) {
      var 可用 = '[' + 档位.slice(序).map(EJS字串).join(',') + ']';
      return 前 + '有墙 === 1 && ' + 可用 + '.indexOf(' + 前 + '深) >= 0';
    }
    function 档短句(事项, 序) {
      return 事项 + '：' + 档位[序] + '起；未达拒绝，达到后依当下意愿。';
    }
    var 输出 = [], 已出 = new Set(), 专项 = new Set();
    var 情境们 = Array.isArray(配置.情境) ? 配置.情境 : [];
    情境们.forEach(function (项) {
      if (对象(项) && 净名(项.所在) && 亲密事项.indexOf(项.动作) >= 0 && 取情境角色(项).some(function (名) {
        return 取角色键(名) === 角色;
      })) 专项.add(项.动作);
    });
    var 现场 = Array.from(场合表.values()).filter(function (项) { return 项.场景 && 是否现场(项, 角色); });
    var 自动 = 亲密事项.filter(function (事项) { return !专项.has(事项) && 最低档(角色, 事项) >= 0; });
    if (现场.length && 自动.length) {
      var 当前现场 = '[' + 现场.map(function (项) { return EJS字串(项.id); }).join(',') + ']';
      输出.push("<% if (" + 当前现场 + ".indexOf(getvar('当前节点')) >= 0) { var _e亲事项 = []; %>");
      自动.forEach(function (事项) {
        var 序 = 最低档(角色, 事项);
        输出.push('<% if (' + 档达到('_e', 序) + ') { _e亲事项.push(' + EJS字串(档短句(事项, 序)) + '); } %>');
      });
      var 名头 = 净名(人物表[角色].显示名) || 角色;
      输出.push('<% if (_e亲事项.length > 0) { %><%- ' + EJS字串('【' + 名头 + '】') + ' + _e亲事项.join(" ") %><% } } %>');
    }
    情境们.forEach(function (项) {
      if (!对象(项) || 亲密事项.indexOf(项.动作) < 0) return;
      var 场合 = 场合表.get(净名(项.所在));
      if (!场合 || !场合.场景) return;
      var 原人 = 取情境角色(项);
      var 人 = 唯一们(原人.map(取角色键));
      if (!人.length || 人.length !== 原人.length || 人[0] !== 角色) return;
      if (!人.every(function (键) { return 是否现场(场合, 键); })) return;
      var 门槛 = 人.map(function (键) { return 最低档(键, 项.动作); });
      if (门槛.some(function (挡) { return 挡 < 0; })) return;
      var 键 = JSON.stringify([场合.id, 项.动作, 人]);
      if (已出.has(键)) return;
      已出.add(键);

      输出.push("<% if (getvar('当前节点') === " + EJS字串(场合.id) + ') { %>');
      var 条件 = [
        亲密边界布尔条件(项.表达条件, false),
        亲密边界布尔条件(项.压力条件, true),
        亲密边界布尔条件(项.适宜条件, false)
      ].filter(Boolean);
      人.forEach(function (名, i) {
        var 前 = i === 0 ? '_e' : '_e亲' + 输出.length + '_' + i;
        if (i > 0) 输出.push(心防.算档EJS(名, 表, { 前缀: 前 }));
        条件.push(档达到(前, 门槛[i]));
      });
      var 名单 = 人.map(function (键) { return 净名(人物表[键].显示名) || 键; }).join('、');
      var 短句 = 人.length === 1
        ? 档短句(项.动作, 门槛[0])
        : 项.动作 + '：依各人当下意愿，任一人拒绝或撤回就停止。';
      输出.push('<% if (' + 条件.join(' && ') + ') { %>');
      输出.push('<%- ' + EJS字串('【' + 名单 + '】' + 短句) + ' %>');
      输出.push('<% } %><% } %>');
    });
    return 输出.length ? [亲密边界段首].concat(输出, 亲密边界段尾).join(C0) : '';
  }

  function 移除亲密边界段(正文) {
    var 文 = String(正文 == null ? '' : 正文);
    var 起 = 文.indexOf(亲密边界段首);
    if (起 < 0) return 文;
    var 止 = 文.indexOf(亲密边界段尾, 起 + 亲密边界段首.length);
    if (止 < 0) return 文;
    var 段前 = 文.slice(0, 起).replace(/\r?\n$/, '');
    var 段后 = 文.slice(止 + 亲密边界段尾.length);
    return 段前 + 段后;
  }

  function 刷新亲密边界段(原正文, 角色, 数据, 表, 图) {
    var 正文 = 移除亲密边界段(原正文);
    if (!亲密边界启用(数据)) return 正文;
    var 计算处 = 正文.indexOf('var _e注 =');
    if (计算处 < 0) return 正文;
    var 计算结束 = 正文.indexOf('%>', 计算处);
    if (计算结束 < 0) return 正文;
    var 段 = 生成亲密边界EJS(角色, 数据, 表, 图);
    if (!段) return 正文;
    var 插入 = 计算结束 + 2;
    return 正文.slice(0, 插入) + C0 + 段 + 正文.slice(插入);
  }

  var 性格变化段首 = '<%# galgame-stage-trait:start %>';
  var 性格变化段尾 = '<%# galgame-stage-trait:end %>';
  function 刷新性格变化段(原正文, 角色, 关系, 表, 图) {
    var 正文 = String(原正文 == null ? '' : 原正文);
    var 起 = 正文.indexOf(性格变化段首);
    if (起 >= 0) {
      var 止 = 正文.indexOf(性格变化段尾, 起 + 性格变化段首.length);
      if (止 < 0) return 正文;
      正文 = 正文.slice(0, 起).trimEnd() + 正文.slice(止 + 性格变化段尾.length);
    }
    if (!角色 || !关系?.角色?.[角色]) return 正文;
    var r = 规范角色数据(角色, 关系.角色[角色]);
    var 变化 = r.阶段.map(function (档) {
      var 标签 = r.标签.find(function (名) {
        var 句 = 档.性格变化?.[名];
        return 句 && !字段们().some(function (字段) { return String(档[字段[0]] || '').includes(句); });
      });
      return { 档: 档.名, 句: 标签 && 档.性格变化[标签] };
    }).filter(function (项) { return 项.句; });
    if (!变化.length || typeof 心防 === 'undefined' || !心防?.算档EJS) return 正文;
    var 显示名 = 净名(关系.角色[角色].显示名) || 角色;
    var 算 = 心防.算档EJS(角色, 表, { 前缀: '_e性格' });
    var 阶段变量 = 关系.心墙压档 !== false ? '_e性格深' : '_e性格档';
    var 事件 = Object.keys(关系.表白 || {}).find(function (id) { return 关系.表白[id]?.角色 === 角色; });
    var 行 = [性格变化段首, '<% var _e性格参与 = false, _e性格节点 = getvar("当前节点");',
      'try { var _e性格现场 = JSON.parse(getvar("_演出素材现场"));',
      'if (_e性格现场?.版本 === 1 && _e性格现场.节点 === _e性格节点 && Array.isArray(_e性格现场.在场)) {',
      '_e性格参与 = _e性格现场.在场.includes(' + EJS字串(显示名) + ');'];
    if (显示名 !== 角色) 行.push('if (_e性格现场.在场.includes(' + EJS字串(角色) + ')) _e性格参与 = true;');
    行.push('} } catch (_) {}');
    关系节点们(图, 关系.注入范围).forEach(function (节点) {
      if (!节点.可确认 || (!节点.远程.includes(角色) && !节点.远程.includes(显示名))) return;
      行.push('if (_e性格节点 === ' + EJS字串(节点.id) + ') _e性格参与 = true;');
    });
    行.push('if (_e性格参与 === true) { %>', 算);
    if (事件) {
      行.push('<% var _e性格已告白 = false; try { _e性格已告白 = Boolean(JSON.parse(getvar("_事件信号运行"))?.表白?.[' +
        EJS字串(事件) + ']); } catch (_) {} %>');
    }
    变化.forEach(function (项) {
      行.push('<% if (' + 阶段变量 + ' === ' + EJS字串(项.档) + (事件 && 项.档 === '知心' ? ' && _e性格已告白 === false' : '') + ') { %>');
      行.push('<%- ' + EJS字串('【' + 显示名 + '】' + 项.句) + ' %><% } %>');
    });
    行.push('<% } %>', 性格变化段尾);
    return 正文.trimEnd() + (正文.trim() ? C0 : '') + 行.join(C0);
  }

  function 生成注入EJS(角色, 角色数据, 表, 上限, 选项) {
    var o = 选项 || {};
    表 = (Array.isArray(表) && 表.length) ? 表 : 阶段表();
    if (!表.length) return '';
    var r = 规范角色数据(角色, 角色数据 || {});
    var 档们 = 有效档们(r);
    if (!档们.length) return '';
    var 行 = [];
    /* 三条 EJS 注释合成一条（2026-10-24：说明性文字压到最少；注释 AI 看不到，只给作者看） */
    行.push(注入标记 + ' · 别手改 · 按好感出档，拆子档时只注入当前一档 %>');
    var 现场选项 = Object.assign({ 显示名: r.显示名 }, o);
    var 在场守卫 = 生成在场守卫(角色, 现场选项);
    if (在场守卫) 行.push(在场守卫.头);
    /* ============================================================
       心墙（2026-10-21，第二次修正）
       ------------------------------------------------------------
       用户原话：
         「心防……用来限制好感的阶段突破」
         「从好朋友还是好朋友，因为没有经历突破事件，所以到好朋友这里就打顶了」
         「**心防高，友不能叫仇视啊，只能叫防备或者生分等**」
         「**仇视与否是看好感度的**」

       所以这里是**两个档并存**，不是一个档被压：
         · 阶段名（`_e档`）= 只按好感 —— 和 HUD 的 `阶段名(好感度)` 是同一个值，
           状态栏显示「知心」，注入里写的也是「知心」，不会互相打脸。
         · 表现深度（`_e深`）= 心墙允许到哪一层，**地板锁在「交好」**。
           心墙再厚，好感 90 的人也只会演成「有保留的交好」，不会变成仇视。

       AI 拿到的仍然是「被锁住的表现」—— 它看不到知心档该怎么演的细节，
       刹车还在，只是踩在**深度**上，不踩在**敌友**上。

       `心防` 模块没载入时退回老写法（只看好感）—— 卡还能跑，只是没有这道闸。
       ============================================================ */
    /* **开关默认关。** 没勾时 `有防` 是 false，注入逐字回到旧样子
       （连「关系」那行都不生成）—— 老卡一个字节都不变。
       `选项.心墙压档` 是给门禁/批量工具显式覆盖用的。 */
    var 开关 = (o.心墙压档 === undefined) ? 心墙压档() : (o.心墙压档 === true);
    var 有防 = 开关 && (typeof 心防 !== 'undefined' && 心防 && typeof 心防.算档EJS === 'function');
    var 演法们 = 档们.map(function (d) {
      return 字段们().map(function (f) {
        return { 键: f[0], 标签: f[1], 文本: String(d.表现[f[0]] || '').trim() };
      }).filter(function (f) { return f.文本; });
    });
    var 短演法 = 演法们.some(function (列) { return 列.length; }) && 演法们.every(function (列, i) {
      return !档们[i].子 && (列.length === 0 || (列.length === 1 && 列[0].键 === '行为'));
    });
    var 显示名 = r.显示名 || 角色;
    var 动态在场 = !短演法 && !在场守卫 && o.动态在场门控 !== false;
    if (短演法) {
      行.push('<% var _e当轮 = false, _e节点 = getvar("当前节点");',
        'try { var _e现场 = JSON.parse(getvar("_演出素材现场"));',
        'if (_e现场?.版本 === 1 && _e现场.节点 === _e节点 && Array.isArray(_e现场.在场)) {',
        '_e当轮 = _e现场.在场.includes(' + EJS字串(显示名) + ');');
      if (显示名 !== 角色) 行.push('if (_e现场.在场.includes(' + EJS字串(角色) + ')) _e当轮 = true;');
      行.push('} } catch (_) {}');
      在场节点计(角色, 现场选项).nodes.forEach(function (node) {
        if (node.远程.includes(角色) || node.远程.includes(显示名)) {
          行.push('if (_e节点 === ' + EJS字串(node.id) + ') _e当轮 = true;');
        }
      });
      行.push('if (_e当轮 === true) { %>');
    } else if (动态在场) {
      行.push('<%# 动态在场0字节门控：检测到 _演出素材现场 或 当前在场 时仅在场/被提及/远程节点注入，无在场变量时自动放行 %>',
        '<% var _e动场 = true, _e动节 = getvar("当前节点");',
        'try { var _e动现 = JSON.parse(getvar("_演出素材现场") || "null");',
        'if (_e动现 && _e动现.版本 === 1 && _e动现.节点 === _e动节 && Array.isArray(_e动现.在场)) {',
        '_e动场 = _e动现.在场.includes(' + EJS字串(显示名) + ');');
      if (显示名 !== 角色) 行.push('if (_e动现.在场.includes(' + EJS字串(角色) + ')) _e动场 = true;');
      行.push('} else { var _e动在 = String(getvar("当前在场") || "").trim(); if (_e动在) { _e动场 = _e动在.indexOf(' + EJS字串(显示名) + ') >= 0' + (显示名 !== 角色 ? ' || _e动在.indexOf(' + EJS字串(角色) + ') >= 0' : '') + '; } }',
        'if (!_e动场) { var _e动提 = String(getvar("本轮提及") || ""); if (_e动提.indexOf(' + EJS字串(显示名) + ') >= 0' + (显示名 !== 角色 ? ' || _e动提.indexOf(' + EJS字串(角色) + ') >= 0' : '') + ') _e动场 = true; }',
        '} catch (_) {}');
      在场节点计(角色, 现场选项).nodes.forEach(function (node) {
        if (node.远程.includes(角色) || node.远程.includes(显示名)) {
          行.push('if (_e动节 === ' + EJS字串(node.id) + ') _e动场 = true;');
        }
      });
      行.push('if (_e动场 === true) { %>');
    }
    if (有防) {
      行.push(心防.算档EJS(角色, 表));
      /* 「关系」只写一次，写在所有档位分支外面 —— 每档抄一遍就是 6 份同样的文本 */
      if (!短演法) 行.push(关系行());
    }
    档们.forEach(function (d, i) {
      var 条件头;
      if (有防) {
        var 句 = 心防.档条件EJS(角色, d.父名 || d.名, Number(d.止), { 子档: !!d.子 });
        /* 第二条起要接在 else if 上：把 `<% if (` 换成 `<% } else if (` */
        条件头 = (i === 0) ? 句 : 句.replace('<% if (', '<% } else if (');
      } else {
        条件头 = (i === 0)
          ? "<% if (getvar('好感度_" + 角色 + "') <= " + Number(d.止) + ") { %>"
          : "<% } else if (getvar('好感度_" + 角色 + "') <= " + Number(d.止) + ") { %>";
      }
      行.push(条件头);
      var 填写 = 演法们[i], 父摘要 = d.子 && String(d.摘要 || '').trim();
      if (!填写.length && !父摘要) return;
      var 标题 = '【' + (r.显示名 || 角色) + (有防 ? ' · 表现：' : ' · 当前阶段：') + d.父名 + (d.子 ? ' · ' + d.名 : '') + '】';
      if (短演法) {
        行.push(标题 + 填写[0].文本);
        return;
      }
      行.push(标题);
      填写.forEach(function (f) { 行.push(f.标签 + '：' + f.文本); });
      if (父摘要) 行.push('父档摘要（' + d.父名 + '）：' + 父摘要);
    });
    行.push('<% } %>');
    if (短演法) 行.push('<% } %>');
    /* 情境提示：好感 / 心防判档之后、真实在场外层以内；没配置就一行都不多。
       全局范围开着时整条已有外层，情境段不再套第二层；关着时由它自己按
       当前图现场 / 作者明示远程包住（缺图或缺参与人整段不生成）。 */
    var 情境段 = 生成情境提示EJS(角色, r, 有防, {
      注入范围: o.注入范围,
      图: o.图,
      显示名: r.显示名,
      外层在场守卫: !!在场守卫
    });
    if (情境段) 行.push(情境段);
    /* 只注入公开摘要，每项最多 60 字，先保外貌、性格和互动边界。 */
    var 摘要行 = 短演法 ? [] : 人设摘要行(r, 上限);
    if (摘要行.length) {
      行.push('<%# 公开人设摘要：自动投影，仅含作者填写的公开字段 %>');
      行.push('【' + 角色 + ' · 详细人设摘要】');
      摘要行.forEach(function (l) { 行.push(l) });
    }
    /* ============================================================
       **防照抄 + 笔法**（2026-10-28 17:10 作者「继续加」／2026-10-29 B-16）
       ------------------------------------------------------------
       这一条里全是「照着演」的指引（行为 / 称呼 / 台词倾向 / 亲密边界 /
       人设摘要），AI 最容易把「行为：客客气气」原样搬进正文。

       两句都在 `演法.js`（唯一真源），这里只调 —— 在别处再写一份，
       改一次就要改两处，而漏的那处不会有任何报错。
       笔法用 **galgame 版**（起/接/落）：这条里没有「出手接触」，套战斗那句是错的框。
       排在**最末**：它管的是上面这一整条。
       ============================================================ */
    if (!短演法) 挂演法(行, 'galgame');
    if (动态在场) 行.push('<% } %>');
    if (在场守卫) 行.push(在场守卫.尾);
    var 原图 = o.图 === undefined ? 当前图() : o.图;
    var 关系配置 = o.关系配置 || { 角色: { [角色]: r }, 注入范围: o.注入范围, 心墙压档: 有防 };
    var 正文 = 刷新性格变化段(行.join(C0), 角色, 关系配置, 表, 原图);
    return 有防 && o.关系配置 ? 刷新亲密边界段(正文, 角色, 关系配置, 表, 原图) : 正文;
  }

  /* 门槛里「阶段」下拉的选项：这位角色当前的 6~12 表现档（含父档区间与子档区间） */
  function 门槛档选项(角色) {
    var r = 读数据().角色[角色];
    if (!r) r = { 阶段: 阶段表().map(function (s) { return 空档(s.名) }) };
    return 有效档们(r).map(function (d) {
      return { 名: d.名, 区间: 区间文({ 起: d.起, 止: d.止 }), 父名: d.父名 };
    });
  }

  /* 给门槛 / 连线用：按「角色 + 阶段」给一条可判定的条件（只含 getvar 比较 字面量）。
     档名可以是父档名，也可以是子档名（拆了子档时按子档区间算）。 */
  function 门槛EJS(角色, 档名) {
    var r = 读数据().角色[角色] || { 阶段: 阶段表().map(function (s) { return 空档(s.名) }) };
    var 们 = 判定条件们(角色, 有效档们(r));
    var 中 = 们.filter(function (c) { return String(c.名) === String(档名) })[0];
    return 中 ? 中.ejs : '';
  }

  /* 每档判定条件；传阶段表（父档）或有效表现档（6~12）都行 —— 只认 名/起/止 */
  function 判定条件们(角色, 档们) {
    档们 = (Array.isArray(档们) && 档们.length) ? 档们.slice().sort(function (a, b) { return Number(a.起) - Number(b.起) }) : 阶段表();
    var 变 = "好感度_" + 角色, 关 = "关系_" + 角色;
    return 档们.map(function (s, i) {
      var 上 = i > 0 ? Number(档们[i - 1].止) : null;
      var 下 = Number(s.止);
      var ejs;
      if (typeof EJS接口 !== 'undefined') {
        if (i === 0) ejs = EJS接口.比较(变, '<=', 下);
        else if (i === 档们.length - 1) ejs = EJS接口.比较(变, '>', 上);
        else ejs = EJS接口.多条件([EJS接口.比较(变, '>', 上), EJS接口.比较(变, '<=', 下)], '且');
      } else {
        if (i === 0) ejs = "getvar('" + 变 + "') <= " + 下;
        else if (i === 档们.length - 1) ejs = "getvar('" + 变 + "') > " + 上;
        else ejs = "(getvar('" + 变 + "') > " + 上 + ") && (getvar('" + 变 + "') <= " + 下 + ")";
      }
      return { 名: String(s.名), 起: Number(s.起), 止: Number(s.止), 区间: 区间文(s), ejs: ejs, 关系ejs: (typeof EJS接口 !== 'undefined') ? EJS接口.档位填(角色, String(s.父名 || s.名)) : ("getvar('" + 关 + "') = '" + String(s.父名 || s.名) + "'") };
    });
  }

  /* ---------------- 生成：只读快照词条正文 ---------------- */
  function 生成快照正文(角色, 角色数据, 表) {
    表 = (Array.isArray(表) && 表.length) ? 表 : 阶段表();
    var r = 规范角色数据(角色, 角色数据 || {});
    var 有效 = 有效档们(r);
    var 行 = [];
    行.push('【自动生成 · 只读快照】这条是「💗 人物好感设定」的视图，数据变了会整条重写 —— 不要手改。');
    行.push('（真正每轮注入的是「' + 注入题(角色) + '」：EJS 按阶段表算当前阶段，不靠 AI 检索这一条。）');
    行.push('');
    行.push('# ' + 角色 + ' · 关系阶段表现');
    行.push('');
    行.push('好感度变量：好感度_' + 角色 + '（' + 范围文(表) + '；阶段由它算）');
    行.push('关系变量：关系_' + 角色 + '（枚举：' + 档名们(表).join(' / ') + '）');
    if (String(r.性格 || r.优缺点 || r.爱好).trim()) {
      行.push('');
      行.push('大致性格：' + (String(r.性格).trim() || '—'));
      行.push('优缺点：' + (String(r.优缺点).trim() || '—'));
      行.push('爱好：' + (String(r.爱好).trim() || '—'));
    }
    var 详 = 普通向人设(r.人设);
    if (详.length) {
      行.push('');
      行.push('## 详细人设');
      详.forEach(function (f) { 行.push('- ' + f[0] + '：' + f[1]) });
    }
    行.push('');
    行.push('## 判定条件（连线和门槛可直接用；只含 getvar 比较 字面量）');
    判定条件们(角色, 有效).forEach(function (c) {
      行.push('- ' + c.名 + '（' + c.区间 + '）：' + 反引 + c.ejs + 反引 + '　或　' + 反引 + c.关系ejs + 反引);
    });
    有效.forEach(function (d) {
      if (!d.子) {
        行.push('');
        行.push('## ' + d.父名 + '（' + 区间文(d.父) + '）');
        字段们().forEach(function (f) {
          var t = String(d.表现[f[0]] == null ? '' : d.表现[f[0]]).trim();
          行.push(f[1] + '：' + (t || '（还没写）'));
        });
        return;
      }
      if (d.子序 === 0) {
        行.push('');
        行.push('## ' + d.父名 + '（' + 区间文(d.父) + '）');
        var 父档 = (r.阶段 || [])[表.map(function (s) { return s.名 }).indexOf(d.父名)] || {};
        字段们().forEach(function (f) {
          var t = String(父档[f[0]] == null ? '' : 父档[f[0]]).trim();
          行.push(f[1] + '：' + (t || '（还没写）'));
        });
        行.push('（这一档拆了表现子档：下面两小节按子档区间；父档上面这几行只当摘要）');
      }
      行.push('');
      行.push('### ' + d.名 + '（' + 区间文({ 起: d.起, 止: d.止 }) + '）');
      字段们().forEach(function (f) {
        var t = String(d.表现[f[0]] == null ? '' : d.表现[f[0]]).trim();
        行.push(f[1] + '：' + (t || '（还没写）'));
      });
    });
    return 行.join(C0);
  }

  /* ---------------- 变量：清单 / 补齐 ---------------- */
  function 变量清单(角色, 表) {
    表 = (Array.isArray(表) && 表.length) ? 表 : 阶段表();
    var 名们 = 档名们(表);
    var 出 = [
      {
        名: '好感度_' + 角色, 类型: 'number', 初值: 0,
        小: 表.length ? Number(表[0].起) : -99, 大: 表.length ? Number(表[表.length - 1].止) : 100,
        说明: 'galgame 好感度：' + 角色 + ' 对玩家的连续值（' + 范围文(表) + '；阶段名由阶段表算）。每轮注入的「当前阶段表现」读的就是它。'
      },
      {
        名: '关系_' + 角色, 类型: 'string', 初值: 名们.length ? 名们[0] : '',
        说明: 'galgame 关系阶段（枚举 ' + 名们.length + ' 档）：' + 名们.join(' / ') + '。初值取阶段表第一档；事件里改它来标记阶段跃迁（和 好感度_' + 角色 + ' 同源）。'
      }
      ,{
        /* ============================================================
           里程碑：数值门槛要的那一格（2026-10-21）
           ------------------------------------------------------------
           `数值常量.门槛` 写着两条：
             好感 50 → 需要发生过一次「中」事件
             好感 80 → 需要发生过一次「大」事件
           但程序没法知道「哪个事件算中/大」—— 事件在导图上。
           所以让事件自己往这里写一格：中 = 1，大 = 2，里程碑 = 3。

           为什么不做成「读导图数据」：运行时只有变量，没有导图。
           为什么不做成「解析变量后果文本」：作者改个字就废了。

           **没有这条变量 = 门槛不生效**（老卡零影响，好感照旧一路涨）。
           ============================================================ */
        名: '里程碑_' + 角色, 类型: 'number', 初值: 0, 小: 0, 大: 3,
        说明: '「' + 角色 + '」已经发生过的最高档事件：0 没发生 / 1 中 / 2 大 / 3 里程碑。' +
          '门槛：好感 50 需要 ≥1，好感 80 需要 ≥2（数值常量.门槛）。在事件里写它（中写 1、大写 2）——' +
          '写「小」等于没发生。**删掉这条变量 = 门槛不生效**（好感能一路涨到 100）。'
      }
    ];
    /* ============================================================
       心墙（2026-10-21，最终形态）
       ------------------------------------------------------------
       每个角色多 **1 条**变量：`心墙_<角色>`。

       **不叫「阶段锁」**：阶段名（敌友）只由好感度决定，
       心墙压的是「他愿意让你看到多深」那一层。两件事，别混。

       `互动轮_` 和全局 `回合` 已经删了 —— 它们只服务「闲置生分」，
       而生分被砍（用户：「生分就算了，token 消耗问题」）。
       留一条永远不更新的变量，只会让人以为时间在跑。
       ============================================================ */
    if (typeof 心防 !== 'undefined' && 心防 && typeof 心防.变量表 === 'function') {
      出 = 出.concat(心防.变量表([角色]));
    }
    return 出;
  }
  function 确保变量(角色们, 数据, 延后存盘) {
    var 表 = 阶段表();
    if (!表.length) return { 建: [], 冲突: [], 错: '阶段表读不到（数值生成物 prototype/数值常量.json 没载入？）' };
    var V = 读VARS();
    if (!V) return { 建: [], 冲突: [], 错: '变量表没载入（VARS 不在）' };
    V.variables = Array.isArray(V.variables) ? V.variables : [];
    var 有 = {};
    V.variables.forEach(function (v) { if (v && v.title) 有[String(v.title)] = v });
    var 建 = [], 冲突 = [];
    /* `回合` 那条**删了**（2026-10-21，用户：生分不要了，token 消耗）。
       它只服务「闲置生分」，而生分已经砍掉 —— 一条永远不更新的全局变量
       只会占额度，还会让人以为「时间在跑」。 */

    /* 抽出来：角色变量和主角变量走**同一段**建变量逻辑。
       各写一份的话，「类型冲突怎么报」「没有 newVarItem 怎么兜底」迟早分叉。 */
    function 建一条(要) {
      var 现 = 有[要.名];
      if (现) {
        if (要.类型 === 'number' && 现.type !== 'number') 冲突.push(要.名 + '（现有类型 ' + (现.type || '未指定') + '，应为数字）');
        else if (要.类型 === 'string' && 现.type !== 'string') 冲突.push(要.名 + '（现有类型 ' + (现.type || '未指定') + '，应为文字枚举）');
        return;
      }
      var 果 = 变量模块() ? 变量模块().ensure(V, { 名: 要.名, 类型: 要.类型, 初值: 要.初值, 小: 要.小, 大: 要.大, 说明: 要.说明 }) : null;
      /* 只给「系统本次真正新建」的性别变量打所有权标记；已有作者定义原样保留。
         合法值含空字符串「不填」，而项目固定选项 schema 明确拒绝空字符串，
         所以系统字段不写 固定选项，只把同一组合法值记在 系统选项 上；
         作者一旦自己设置了固定选项，开场端仍原样优先。 */
      function 标系统字段(v, 新建) {
        if (!新建 || !v || 要.系统字段 !== '主角_性别') return;
        v.系统字段 = '主角_性别';
        v.系统选项 = ['', '男', '女', '其他'];
      }
      if (!果) {
        var v = null;
        try { if (typeof newVarItem === 'function') v = newVarItem() } catch (e) {}
        if (!v) v = { id: 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), objectId: '', enabled: true, type: 要.类型, defaultValue: String(要.初值 == null ? '' : 要.初值), description: 要.说明, updateRule: '', readMode: 'on_demand', order: V.variables.length, writers: [], gates: [] };
        v.title = 要.名;
        if (要.类型 === 'number') { v.最小 = 要.小; v.最大 = 要.大; v.下限策略 = '固定' }
        标系统字段(v, true);
        V.variables.push(v); 有[要.名] = v;
      } else {
        标系统字段(果.变量, 果.新建 === true);
        有[要.名] = 果.变量;
      }
      建.push(要.名);
    }

    (角色们 || []).forEach(function (角色) {
      变量清单(角色, 表).forEach(建一条);
    });
    /* 主角的 4 条（2026-10-22 夜）：清单自己会判断「主角有内容 && 没关掉」，
       空主角 / 关掉 = 空数组 = 一条都不建（老卡零影响）。 */
    主角变量清单(数据).forEach(建一条);
    if (建.length && !延后存盘) {
      try {
        if (typeof STORE !== 'undefined' && STORE.saveVars) STORE.saveVars();
        else if (typeof vSaveVars === 'function') vSaveVars();
      } catch (e) {}
    }
    return { 建: 建, 冲突: 冲突 };
  }

  /* ---------------- 条目：期望形状 / 查找 / 新建 / 更新 ---------------- */
  function 期望条目(角色, 角色数据, 表, 生成快照, 上限, 选项) {
    表 = (Array.isArray(表) && 表.length) ? 表 : 阶段表();
    var r = 规范角色数据(角色, 角色数据 || {});
    var o = 选项 || {};
    var range = 规范注入范围(o.注入范围);
    var 来源 = { src: 'galgame-relation-stage', ver: '1' };
    if (range.启用) {
      来源.ver = '2';
      来源.role = 角色;
      来源.scope = 'participants';
    }
    var 快照 = null;
    if (生成快照 !== false) {
      快照 = {
        标题: 页名(角色, '关系阶段表现'),
        正文: 生成快照正文(角色, r, 表),
        板: 'concept', 子: 'rule',
        flags: ['keyword', 'public'],
        内容: { mode: 'plain_text', role: 'standard' },
        别名: [角色].concat(表现档名们(r))
      };
    }
    return {
      注入: {
        标题: 注入题(角色),
        正文: 生成注入EJS(角色, r, 表, 上限, o),
        板: 'concept', 子: 'code',
        flags: ['ondemand', 'public'],
        内容: { mode: 'ejs', role: 'standard' },
        别名: [],
        hint: 'galgame-relation-stage-injection',
        from: 来源
      },
      快照: 快照
    };
  }
  function 找条目(记) {
    if (!记 || (!记.short && !记.id)) return null;
    var C = 读CARD();
    if (!C || !Array.isArray(C.entries)) return null;
    /* **有 ID 先按 ID**：导出再导入后，存档里的 short 可能还是旧编号，
       而重排后的另一条恰好占用了这个 short。按 short 先命中会写错条目，
       所以只在 ID 找不到时才退回 short。 */
    if (记.id) {
      var 按id = C.entries.filter(function (e) { return e && e.id === 记.id })[0];
      if (按id) return 按id;
    }
    return C.entries.filter(function (e) { return e && 记.short && e.short === 记.short })[0] || null;
  }
  /** 按标题找（接管用）：两套共用同一条，切换模式时**这一条可能不是自己建的**。
   *  只按 short 找会找不到 → 再建一条同名的 → AI 两套都读。 */
  function 按标题们(题) {
    var C = 读CARD();
    if (!C || !Array.isArray(C.entries)) return [];
    var t = String(题 == null ? '' : 题);
    return C.entries.filter(function (e) { return e && String(e.title == null ? '' : e.title) === t });
  }
  function 按标题找(题) {
    return 按标题们(题)[0] || null;
  }
  function 是系统阶段条目(e) {
    return !!(e && e.from && String(e.from.src || '') === 'galgame-relation-stage');
  }
  /* ============================================================
     **导出 → 重导后的阶段条目识别（2026-11-20）**
     ------------------------------------------------------------
     作者把带阶段的 Galgame 导出成原生卡、再导入回工作台后，原生卡
     不带 `from.src`，导入器会把它标成 `from.src = 'ElecKoi 卡'`；
     旧逻辑因此把这条“自己生成的阶段条目”当成手写同名条目拒绝接管，
     作者只能先手删再装卡。

     这里只在**同名阶段条目**上补识别：
       ① `hint` 还是 `galgame-relation-stage-injection` —— 确定是机器条目；
       ② 正文带插件生成头「由「💗 人物好感设定」自动生成」—— 很可能是
          重导后的机器条目，但正文也可能被作者手抄，所以不静默接管，
          由作者在提示里选择“原位更新 / 保留原文”。
     真正手写、没有上述标记的同名条目仍照旧拒绝接管。 */
  var 阶段注入提示 = 'galgame-relation-stage-injection';
  var 阶段正文标记 = '由「💗 人物好感设定」自动生成';
  function 是重导阶段条目(e) {
    if (!e) return false;
    if (String(e.hint || '') === 阶段注入提示) return true;
    var 文 = String(e.body || e.digest || '');
    return 文.indexOf(阶段正文标记) >= 0;
  }
  function 是确定重导阶段条目(e) {
    return !!(e && String(e.hint || '') === 阶段注入提示);
  }
  function 询问接管重导阶段(题) {
    try {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm('检测到同名条目「' + 题 + '」可能是之前由人物好感插件生成、导出再导入后丢了机器来源。\n\n确定：按当前阶段原位更新这一条。\n取消：保留原文并中止本次装卡，避免覆盖手写内容。');
      }
    } catch (e) {}
    return false;
  }
  function 询问覆盖阶段正文(题) {
    try {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm('同名阶段条目「' + 题 + '」的现有正文与本次将写入的不同（可能来自旧阶段或作者手改）。\n\n确定：按当前阶段更新，覆盖现有正文。\n取消：保留现有正文并中止本次装卡。');
      }
    } catch (e) {}
    return false;
  }
  function 会改来源或归属(条, 望) {
    if (!条 || !望) return false;
    var 旧来源 = String((条.from && 条.from.src) || '');
    var 新来源 = String((望.from && 望.from.src) || '');
    var 旧提示 = String(条.hint || '');
    var 新提示 = String(望.hint || '');
    return 旧来源 !== 新来源 || 旧提示 !== 新提示;
  }
  function 建条目(extra) {
    var 板 = extra.板 || 'concept', 子 = extra.子 || 'code';
    var 载荷 = {
      title: extra.标题, body: extra.正文, board: 板, sub: 子,
      aliases: extra.别名 || [], flags: extra.flags || ['keyword', 'public'],
      content: extra.内容 || { mode: 'plain_text', role: 'standard' },
      hint: extra.hint || undefined,
      from: extra.from || undefined
    };
    var 规条 = 条目模块() ? 条目模块().规范({ 标题: 载荷.title, 正文: 载荷.body, 板: 载荷.board, 子: 载荷.sub, 别名: 载荷.aliases, flags: 载荷.flags, 内容: 载荷.content }) : null;
    if (规条) { 板 = 规条.板; 子 = 规条.子; 载荷 = { title: 规条.标题, body: 规条.正文, board: 规条.板, sub: 规条.子, aliases: 规条.别名, flags: 规条.flags, content: 规条.内容, hint: extra.hint || undefined, from: extra.from || undefined } }
    载荷.visibility = extra.visibility === 'restricted' ? 'restricted' : 'public';
    var 标题 = String(载荷.title == null ? '' : 载荷.title).trim();
    function 原因(e) { return (e && e.message) ? e.message : String(e == null ? '未知原因' : e); }
    function 新建失败(r) { return Promise.reject(new Error('新建条目「' + (标题 || '未命名') + '」失败：' + 原因(r))); }
    if (!标题) return 新建失败('标题为空');
    var 在线 = typeof STORE !== 'undefined' && (!!STORE.live || (STORE.live === undefined && typeof STORE.create === 'function'));
    if (在线) {
      if (typeof STORE.create !== 'function') return 新建失败('STORE.create 不可用');
      var 稳定键 = (typeof extra.稳定键 === 'string' ? extra.稳定键.trim() : '')
        || ((板 === 'entity' && 子 === 'person_main') ? '' : String(extra.标题 == null ? '' : extra.标题).trim())
        || undefined;
      var p;
      try {
        p = STORE.create(板, 子, 载荷, true, 稳定键, true);
      } catch (e) {
        return 新建失败(e);
      }
      if (!p || typeof p.then !== 'function') return 新建失败('STORE.create 没有返回 Promise');
      return p.then(function (e) {
        if (!e || e.id == null || e.short == null ||
            String(e.id).trim() === '' || String(e.short).trim() === '') {
          throw new Error('新建条目「' + 标题 + '」失败：STORE.create 没有返回带 id/short 的条目');
        }
        /* /api/create 不带 from/hint，这里补一次 patch 把机器来源落盘。 */
        if (载荷.from || 载荷.hint) {
          var 补 = {};
          if (载荷.from) { e.from = 载荷.from; 补.from = 载荷.from; }
          if (载荷.hint) { e.hint = 载荷.hint; 补.hint = 载荷.hint; }
          if (typeof STORE.save === 'function') return STORE.save(e.short, 补).then(function () { return e });
        }
        return e;
      }, function (e) {
        throw new Error('新建条目「' + 标题 + '」失败：' + 原因(e));
      });
    }
    var C = 读CARD();
    if (!C) return 新建失败('当前卡片数据不可用');
    C.entries = Array.isArray(C.entries) ? C.entries : [];
    var e = Object.assign({
      short: 'C' + (C.entries.length + 1),
      id: 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      board: 板, sub: 子, importance: 5, visibility: 载荷.visibility, status: null,
      digest: '', ovr: {}, links: [], vars: [],
      scene_anchor: { locations: [], carriers: [] }
    }, 载荷);
    C.entries.push(e);
    return Promise.resolve(e);
  }
  function 更新条目(e, 期望) {
    if (!e) return Promise.resolve(false);
    var patch = { title: 期望.标题, body: 期望.正文, flags: 期望.flags, content: 期望.内容, aliases: 期望.别名 || [] };
    if (期望.from) patch.from = 期望.from;
    if (期望.hint) patch.hint = 期望.hint;
    /* 可见性也要能改 —— 推进器要求 `restricted`（玩家看不到、AI 看得到），
       只建的时候设一次不够：老卡那条可能是 public。 */
    if (期望.visibility) patch.visibility = 期望.visibility;
    var 变 = false;
    try {
      Object.keys(patch).forEach(function (k) {
        var 旧 = e[k], 新 = patch[k];
        if (k === 'content' || k === 'flags' || k === 'aliases' || k === 'from') { if (JSON.stringify(旧 || null) !== JSON.stringify(新 || null)) 变 = true }
        else if (String(旧 == null ? '' : 旧) !== String(新 == null ? '' : 新)) 变 = true;
      });
    } catch (err) { 变 = true }
    if (!变) return Promise.resolve(false);
    return 写回条目补丁(e, patch).then(function () { return true });
  }
  async function 删条目(e) {
    if (!e) return false;
    var 题 = String(e.title || e.short || '条目');
    var 店 = typeof STORE !== "undefined" ? STORE : null;
    var C = 读CARD();
    var 工程 = 店 ? 店.project : null;
    var 库 = 店 ? 店.vault : null;
    var 同界 = function () {
      return 读CARD() === C &&
        (!店 || (店.project === 工程 && 店.vault === 库)) &&
        是g卡();
    };
    if (!同界()) throw new Error('删除「' + 题 + '」前工程/模式已切换');
    var 在线 = !!(店 && 店.live === true);
    if (在线 && typeof 店.post !== 'function') throw new Error('删除「' + 题 + '」失败：在线模式缺少 post 接口');
    if (在线) {
      if (!e.short) throw new Error('删除「' + 题 + '」失败：缺少条目 short');
      if (typeof 工程 !== 'string' || typeof 库 !== 'string' || typeof e.id !== 'string' || e.id.trim() === '') {
        throw new Error('删除「' + 题 + '」失败：缺少原工程/仓或条目 id');
      }
      if (!C || !Array.isArray(C.entries) || C.entries.indexOf(e) < 0) throw new Error('删除「' + 题 + '」失败：当前卡不包含该条目');
      var r;
      try { r = await 店.post('/api/delete', { short: e.short, expectedProject: 工程, expectedVault: 库, expectedId: e.id }); }
      catch (err) { throw new Error('删除「' + 题 + '」失败：' + ((err && err.message) || err)); }
      if (!r || r.ok !== true) throw new Error('删除「' + 题 + '」失败：' + ((r && (r.message || r.error || r.错)) || '服务器未确认'));
      if (!同界()) throw new Error('删除「' + 题 + '」已确认，但工程/模式已切换，未改本地卡');
      var 位 = C && Array.isArray(C.entries) ? C.entries.indexOf(e) : -1;
      if (位 >= 0) {
        var 快 = JSON.parse(JSON.stringify(C.entries[位]));
        C.entries.splice(位, 1);
        if (typeof STORE.push === 'function') STORE.push({ kind: 'delete', entry: 快 });
      }
      return true;
    }
    if (C) { var 删了 = 条目模块() ? 条目模块().删(C, e.title) : 0; return 删了 > 0 }
    return false;
  }

  /* ============================================================
     推进器（2026-10-21）
     ------------------------------------------------------------
     用户：「推进器不能给玩家看到，只能悄悄塞给 ai」。

     ElecKoi 里正好有这个开关：`visibility: 'restricted'` ——
     `engine.js` 的 `scopeOf()` 对它返回 `['narrator']`，
     也就是**只有 AI 主体能引用**，玩家在设定库里看不到那条。

     干什么：好感卡在门槛前（≥ 上限×0.9 但过不去）时，
     悄悄告诉 AI「该往哪个事件上引了」。**只改注意力，不改数值。**

     事件从哪来：导图 `节点.关系影响[]` 是结构化的
     （{变量, 方向, 幅度}），所以能精确知道「哪个事件给谁加多少好感」。
     运行时读不到导图 —— 所以生成时就把候选清单写死进 EJS。

     没有候选事件时只说「需要一个中事件」，不编造。
     ============================================================ */

  /** 门槛「需」→ 需要几档：中 = 1、大 = 2、里程碑 = 3 */
  function 需级(s) {
    var x = String(s == null ? '' : s).trim();
    if (x === '里程碑') return 3;
    if (x === '大') return 2;
    if (x === '中') return 1;
    return 0;
  }

  /** 数值门槛（唯一真源：GAL套件.门槛表() → 数值常量.数值.门槛） */
  function 门槛表() {
    var k = 套件();
    if (!k || typeof k.门槛表 !== 'function') return [];
    try { return k.门槛表() || [] } catch (e) { return [] }
  }

  /** 节点档位：属性里有「里程碑」就是里程碑，否则看规模（小 / 中 / 大） */
  function 节点档位(n) {
    if (!n) return '';
    if (Array.isArray(n.属性) && n.属性.indexOf('里程碑') >= 0) return '里程碑';
    var s = String(n.规模 == null ? '' : n.规模).trim();
    return (s === '小' || s === '中' || s === '大') ? s : '';
  }

  /** 从导图读「中 / 大 / 里程碑」事件，带上是给谁加的好感 */
  function 从图取事件(图) {
    if (arguments.length === 0) {
      try { if (typeof STORY !== 'undefined' && STORY) 图 = STORY.图 } catch (e) { 图 = null }
    }
    if (!图 || !Array.isArray(图.节点)) return [];
    var 出 = [];
    图.节点.forEach(function (n) {
      var 档 = 节点档位(n);
      if (档 !== '中' && 档 !== '大' && 档 !== '里程碑') return;
      var 标题 = String((n && n.标题) || '').replace(/^\s*\d+[.、]\s*/, '').trim();
      if (!标题) return;
      var 角们 = [], 好 = 0, 墙 = 0;
      (Array.isArray(n.关系影响) ? n.关系影响 : []).forEach(function (r) {
        if (!r) return;
        var v = String(r.变量 || ''), 幅 = Math.abs(Number(r.幅度) || 0);
        var 减 = String(r.方向 || '').indexOf('-') >= 0;
        if (v.indexOf('好感度_') === 0) { 角们.push(v.slice(4)); 好 = 减 ? -幅 : 幅; }
        else if (v.indexOf('心墙_') === 0) 墙 = 减 ? -幅 : 幅;
      });
      if (!角们.length) return;
      出.push({ 标题: 标题, 档: 档, 角们: 角们, 好: 好, 墙: 墙 });
    });
    return 出;
  }

  /* ============================================================
     门槛零诊断（2026-10-21 · P1-4）
     ------------------------------------------------------------
     回答一个问题：**`里程碑_<角色>` 到底有没有人写？**

     为什么要专门查：门槛只看这个变量（好感 50 需 ≥1、80 需 ≥2）。
     变量建了没人写 = 好感永久卡 50，而且不报错 —— 作者会以为
     「好感系统坏了」，玩家也只会觉得「这人怎么刷不熟」。

     三处算「有人写」（都是真的会产生写入的地方）：
       ① 导图上「中 / 大 / 里程碑」事件且关系影响指向这个角色
          （和推进器共用 `从图取事件`，口径不会两套）
       ② 节点里任何一个字段写了 `里程碑_X`（关系影响没填、后果里写了）
       ③ 词条正文里写了 `里程碑_X`（让 AI 自己判档的卡，这是常态）
          —— **必须跳开本工具生成的「每轮推进」条目**：它的 EJS 里
          本来就有 `getvar('里程碑_X')`，不排掉的话永远「有人写」，
          这条诊断就永远不会报（自己把自己测绿了）。
     ============================================================ */
  function 里程碑诊断(角色) {
    var 标 = '里程碑_' + String(角色 == null ? '' : 角色).trim();
    var 角 = String(角色 == null ? '' : 角色).trim();
    if (!标 || 标 === '里程碑_') return '';

    var 档事件 = 0;
    try {
      档事件 = 从图取事件().filter(function (e) { return e.角们.indexOf(角) >= 0 }).length;
    } catch (e) { 档事件 = 0 }

    var 有人写 = false;
    /* ② 节点里手写 */
    try {
      var 图 = (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null;
      var 节们 = (图 && Array.isArray(图.节点)) ? 图.节点 : [];
      节们.forEach(function (n) {
        if (有人写 || !n) return;
        try { if (JSON.stringify(n).indexOf(标) >= 0) 有人写 = true } catch (e) {}
      });
    } catch (e) {}
    /* ③ 词条正文（跳过「每轮推进」那条自动生成的 EJS） */
    try {
      var C = 读CARD();
      var 条们 = (C && Array.isArray(C.entries)) ? C.entries : [];
      条们.forEach(function (e) {
        if (有人写 || !e) return;
        if (String(e.title == null ? '' : e.title).indexOf('每轮推进') >= 0) return;
        try { if (String(e.body == null ? '' : e.body).indexOf(标) >= 0) 有人写 = true } catch (e2) {}
      });
    } catch (e) {}

    if (有人写) return '';

    if (档事件 > 0) {
      return '「' + 角 + '」的 ' + 标 + ' 变量在，导图里也有 ' + 档事件 + ' 个中/大事件提到他，' +
        '但**没有任何地方写这个变量** —— 门槛（好感 50 需「中」、80 需「大」）会一直判不过，' +
        '好感涨到 50 就停住，而且不报错。' +
        '去那个事件的「变量后果」里写一句 ' + 标 + ' = 1（中）或 2（大）；' +
        '如果这条门槛本来就不想要，删掉 ' + 标 + ' 就行（没有这条变量 = 门槛不生效，好感能一路涨到 100）。';
    }
    return '「' + 角 + '」的 ' + 标 + ' 变量在，但导图里**一个中/大事件都没有**，也没有任何词条写它 —— ' +
      '门槛会一直判不过，好感涨到 50 就永久停住，而且不报错。' +
      '要么在导图里把一个事件标成「中」并在它的变量后果里写 ' + 标 + ' = 1，' +
      '要么删掉这条变量关掉门槛。';
  }

  /**
   * 生成推进器的 EJS（**一条，所有角色共用**）。
   *
   * 只在「够近但过不去」的窗口里说话：
   *   好感 ∈ [上限×0.9, 上限] 且 里程碑 < 需要的档
   * 这个窗口是《总纲》「推进器」的定义（触发比 0.9）。
   *
   * **不做冷却**（3 轮 / 拒绝 6 轮 / 同事件 ≤3 次）：
   * 冷却要额外变量，而变量额度已经砍过一轮。改成用自然语言约束 ——
   * 「这一轮没有合适的时机就别硬提」。
   */
  function 推进器EJS(角色们, 事件们, 表, 选项) {
    var o = 选项 || {};
    var 们 = Array.isArray(表) && 表.length ? 表 : 阶段表();
    var 门 = 门槛表();
    var 事 = Array.isArray(事件们) ? 事件们 : [];
    if (!们.length || !门.length) return '';
    /* **一个角色都没有就整条不生成**（门禁钉住这条）：末尾那两句演法是无条件文本，
       提前 return 才不会出现「只有演法、没有任何推进信息」的空壳条目。 */
    var 角们 = (Array.isArray(角色们) ? 角色们 : []).map(function (x) { return String(x || '').trim() }).filter(function (x) { return !!x });
    if (!角们.length) return '';
    var 比 = 0.9;
    var 行 = [], 号 = 0;
    /* 这一条的正文**几乎全是「只在该催时才出」**（门禁 `推进器审计` 断言：
       没到窗口时整段渲染为空）。所以末尾那两句演法也不能无条件站着 ——
       否则每轮都白付 95 字，而 AI 读到的是一段没有任何推进信息的孤句。 */
    行.push('<% var __催了 = false; -%>');
    角们.forEach(function (名) {
      var 好 = '_p' + 号 + '好', 里 = '_p' + 号 + '里', 里原 = '_p' + 号 + '里原', 有 = '_p' + 号 + '有';
      号++;
      /* **必须先判「里程碑_ 这条变量在不在」。**
         没有它 = 门槛没启用 = 推进器也不该说话；
         直接 `Number(getvar(...))` 会得到 0，看起来像「一个中事件都没发生」，
         于是老卡每轮都会收到一句「该推进了」—— 而它的好感根本没被门槛拦过。 */
      行.push('<% var ' + 好 + " = Number(getvar('好感度_" + 名 + "'));");
      行.push('   var ' + 里原 + " = getvar('里程碑_" + 名 + "');");
      行.push('   var ' + 里 + ' = Number(' + 里原 + ');');
      行.push('   var ' + 有 + ' = 1;');
      行.push('   if (' + 里原 + ' == null) ' + 有 + ' = 0;');
      行.push('   if (' + 里原 + " === '') " + 有 + ' = 0;');
      行.push('   if (isFinite(' + 好 + ') === false) ' + 好 + ' = 0;');
      行.push('   if (isFinite(' + 里 + ') === false) { ' + 里 + ' = 0; ' + 有 + ' = 0; } -%>');
      门.forEach(function (g) {
        var 限 = Number(g && g.上限);
        if (!isFinite(限)) return;
        var 需 = 需级(g && g.需);
        if (!需) return;
        var 起 = Math.floor(限 * 比);
        行.push('<% if (' + 有 + ' === 1 && ' + 好 + ' >= ' + 起 + ' && ' + 好 + ' <= ' + 限 + ' && ' + 里 + ' < ' + 需 + ') { %>');
        var 档名 = 需 === 3 ? '里程碑' : (需 === 2 ? '大' : '中');
        var 候 = 事.filter(function (e) {
          return e.角们.indexOf(名) >= 0 && 需级(e.档) >= 需;
        });
        var 提 = '【推进】' + 名 + ' 卡在好感 ' + 限 + ' 门口：需要一次「' + 档名 + '」事件才能继续涨。';
        if (候.length) {
          提 += '可用的：' + 候.slice(0, 3).map(function (e) {
            var 附 = '';
            if (e.好) 附 += ' · 好感 ' + (e.好 > 0 ? '+' : '') + e.好;
            if (e.墙) 附 += ' · 心墙 ' + e.墙;
            return e.标题 + '（' + e.档 + 附 + '）';
          }).join('、') + '。';
        }
        提 += '找一个自然的入口往这个方向引，这一轮没有合适的时机就别硬提。';
        行.push(提);
        行.push('<% __催了 = true; -%>');
        行.push('<% } -%>');
      });
    });
    /* 末尾两句（笔法 + 防抄）：**只在真的催了的时候出** —— 见上面 `__催了` 的理由。 */
    行.push('<% if (__催了) { %>');
    挂演法(行, 'galgame');
    行.push('<% } %>');
    return 行.join(String.fromCharCode(10));
  }

  /**
   * 同步推进器条目。
   *
   * **`visibility: 'restricted'` 是这条的全部意义** ——
   * 玩家在设定库里看不到它，只有 AI 主体（narrator）能引用。
   */
  async function 同步推进器(数据) {
    var 名们 = Object.keys(数据.角色 || {});
    var 正文 = 推进器EJS(名们, 从图取事件(), 阶段表());
    var 记 = 数据.条目 || {};
    var 旧 = 找条目(记.推进);
    if (!正文) {
      if (旧) { await 删条目(旧); return { 动作: '删' } }
      return Promise.resolve({ 动作: '' });
    }
    var 期望 = {
      标题: 页名('关系阶段', '每轮推进'),
      正文: 正文, 板: 'concept', 子: 'code',
      flags: ['ondemand'],
      内容: { mode: 'ejs', role: 'standard' },
      别名: [],
      visibility: 'restricted'
    };
    if (旧) {
      return 更新条目(旧, 期望).then(function (变了) {
        return { 动作: 变了 ? '更新' : '' };
      }, function (e) {
        throw new Error('角色「' + (期望.标题 || 旧.title || 旧.short || '条目') + '」没写进去：' + ((e && e.message) || e));
      });
    }
    return 建条目(期望).then(function (r) {
      if (r && (r.short || r.id)) {
        数据.条目 = 数据.条目 || {};
        数据.条目.推进 = { short: r.short || '', id: r.id || '' };
      }
      return { 动作: '新建' };
    });
  }

  /* ---------------- 同步：一个角色 → 条目（建 / 更新 / 删） ---------------- */
  function 同步角色(角色, 数据, 请求前校验) {
    var 表 = 阶段表();
    var 该 = 数据.角色[角色] = 规范角色数据(角色, 数据.角色[角色]);
    var 期望 = 期望条目(角色, 该, 表, 数据.生成快照 !== false, 数据.注入上限, { 注入范围: 数据.注入范围, 图: 当前图(), 心墙压档: 数据.心墙压档 !== false, 关系配置: 数据 });
    该.条目 = (该.条目 && typeof 该.条目 === 'object') ? 该.条目 : {};
    var 摘要 = { 注入: '没变', 快照: '没变' };
    async function 做(键) {
      var 望 = 期望[键];
      var 记 = 该.条目[键];
      if (!望) {
        var 旧条 = 找条目(记);
        if (旧条) { await 删条目(旧条); delete 该.条目[键]; 摘要[键] = '删掉' }
        return Promise.resolve();
      }
      try {
        if (typeof 请求前校验 === 'function') 请求前校验();
      } catch (e) {
        return Promise.reject(e);
      }
      var 已确认覆盖 = false;
      var 记录条 = 找条目(记);
      var 条 = 记录条;
      if (键 === '注入' && 条 && !是系统阶段条目(条) && !是重导阶段条目(条)) {
        /* 记录指向真正手写的同名条目：只认这个 ID，不接管别的同名项，
           避免“混合重复同名”时写错对象，也避免部分写入。 */
        return Promise.reject(new Error('「' + 望.标题 + '」记录的条目是手写同名内容，已保留；为避免写错 ID，请先改名或删除这条手写条目。'));
      }
      if (!条 && 键 === '注入') {
        var 同名 = 按标题们(望.标题);
        var 系统们 = 同名.filter(是系统阶段条目);
        if (系统们.length > 1) {
          return Promise.reject(new Error('「' + 望.标题 + '」有多条系统来源条目（' + 系统们.length + '），请先删除重复项再保存。'));
        }
        if (系统们.length === 1) 条 = 系统们[0];
        else if (同名.length) {
          /* 导出再导入后，机器条目会丢 `from.src`；先认 hint / 生成头，
             认不准就问作者，避免把真正手写的同名内容静默覆盖。 */
          var 疑似重导 = 同名.filter(是重导阶段条目);
          if (疑似重导.length > 1) {
            return Promise.reject(new Error('「' + 望.标题 + '」有多条疑似重导的阶段条目（' + 疑似重导.length + '），请先保留一条或删除重复项再保存。'));
          }
          if (疑似重导.length === 1 && 是确定重导阶段条目(疑似重导[0])) {
            条 = 疑似重导[0];
          } else if (疑似重导.length === 1) {
            if (询问接管重导阶段(望.标题)) { 条 = 疑似重导[0]; 已确认覆盖 = true }
            else return Promise.reject(new Error('「' + 望.标题 + '」同名条目可能是手写内容，已保留原文并中止本次装卡。若确认它是插件生成后重导的旧阶段，请重试并在提示中选择“确定”。'));
          } else {
            return Promise.reject(new Error('「' + 望.标题 + '」已被没有 galgame-relation-stage 来源标记的手写条目占用，未接管。请改名或删除这条手写条目。'));
          }
        }
      } else if (!条) {
        条 = 按标题找(望.标题);
      }
      if (!条) {
        return 建条目(望).then(function (e) {
          该.条目[键] = { short: e.short, id: e.id };
          摘要[键] = '新建';
        });
      }
      /* 机器来源分两种：
         · 确定机器：from.src 或 hint 明确；
         · 只是正文像：重导后只剩生成头，来源/归属已丢失。
         后者即使正文与生成模板一致，只要本次会改 from/hint（来源/归属），
         也必须在写入前让作者选择；取消则保留原文并中止，不产生部分写入。
         确定机器只在正文不同时提示。 */
      var 确定机器 = 是系统阶段条目(条) || 是确定重导阶段条目(条);
      var 只是正文像 = !确定机器 && 是重导阶段条目(条);
      var 正文不同 = String(条.body == null ? '' : 条.body) !== String(望.正文 == null ? '' : 望.正文);
      var 来源会变 = 会改来源或归属(条, 望);
      if (!已确认覆盖) {
        if (只是正文像 && (正文不同 || 来源会变)) {
          if (!询问接管重导阶段(望.标题)) {
            return Promise.reject(new Error('「' + 望.标题 + '」缺少明确来源，本次会改变来源/正文，已保留原文并中止本次装卡。'));
          }
        } else if (确定机器 && 正文不同) {
          if (!询问覆盖阶段正文(望.标题)) {
            return Promise.reject(new Error('「' + 望.标题 + '」现有正文与本次不同，已保留原文并中止本次装卡。'));
          }
        }
      }
      /* **接管**（2026-10-28）：同标题的那条可能是普通卡那套建的。
         认下来（记 short/id），以后同步就按 short 找 —— 而不是在旁边再建一条。
         这是「两套共用一条词条」在代码里的唯一落点：不接管，切一次模式就多一条。 */
      var 接管 = !记 || String(记.short || '') !== String(条.short || '');
      if (接管) 该.条目[键] = { short: 条.short, id: 条.id };
      return 更新条目(条, 望).then(function (变了) {
        if (变了) 摘要[键] = 接管 ? '接管并改写' : '更新';
        else if (接管) 摘要[键] = '接管';
      }, function (e) {
        throw new Error('角色「' + (望.标题 || 条.title || 条.short || 键) + '」没写进去：' + ((e && e.message) || e));
      });
    }
    return 做('注入').then(function () { return 做('快照') }).then(function () { return 摘要 });
  }

  /* ============================================================
     **主角（玩家）· 每轮注入**（2026-10-22 夜）
     ------------------------------------------------------------
     用户：「如果是修改主角的话，应该是让玩家能进行修改吧？
            制卡者怎么做出让玩家选择的界面呢？完全没有提示。」

     以前主角只有三个文本框，`写入()` 明写「只存文字，不建变量」——
     AI 根本不知道你是谁（除非作者另外写词条），玩家也改不了。

     现在这一条 EJS 读 4 个变量：`主角_名 / 主角_身份 / 主角_性别 / 主角_设定`。
     变量由制卡者填初值，玩家在「开场填写」页改 —— 改完这条注入立刻跟着变。

     **EJS 必须写得极端保守**：ElecKoi 里 EJS 一抛错，整条静默变空（不报错）。
     所以每个 getvar 都套 `typeof` 判断 + `|| ''` 兜底。
     ============================================================ */
  function 生成主角EJS(数据) {
    var 换行 = String.fromCharCode(10);
    var 行 = [];
    /* **注释是 EJS 注释（AI 看不到）**，只给作者看 —— 所以压到一行：
       「自动生成 · 别手改」。原来两行里那句「玩家在开场填写页改」对 AI 没用、对作者也啰嗦。 */
    行.push(注入标记 + ' · 别手改 %>');
    行.push('<%');
    行.push('  var __主 = function (k, 缺) {');
    行.push('    var v = (typeof getvar === "function") ? getvar(k) : "";');
    行.push('    v = (v === null || v === undefined) ? "" : String(v).trim();');
    行.push('    return v || 缺;');
    行.push('  };');
    行.push('  var __设定 = __主("主角_设定", "");');
    /* 标签是**玩家选的**，所以要单说一句「按它来演」——
       不说的话 AI 会把标签当成作者的旁白设定，演着演着就忘了。 */
    行.push('  var __标签 = __主("主角_标签", "");');
    行.push('  if (__设定.length > 260) __设定 = __设定.slice(0, 260) + "…";');
    行.push('%>');
    /* 这一段是**给 AI 的**，不是给玩家/作者看的：
       只留「谁是谁、以谁为准、别替他改」，删掉所有解释性长句。 */
    行.push('【主角（玩家）】');
    行.push('名字：<%= __主("主角_名", "（未定）") %>｜身份：<%= __主("主角_身份", "（未填）") %>｜性别：<%= __主("主角_性别", "（未填）") %>');
    行.push('<% if (__设定) { %>设定：<%= __设定 %><% } %>');
    行.push('<% if (__标签) { %>性格标签：<%= __标签 %>（玩家选的，按它演，别改）<% } %>');
    行.push('玩家本人；名字/身份以此为准，别再问「你叫什么」。玩家自称别的名字时，以他说的为准并沿用。');
    /* 末尾两句（笔法 + 防抄）：这一条里也是「照着演」的指引（身份 / 标签 / 别替他改），
       不挂的话 AI 会把「名字：阿棠」这种字段原样念进正文。 */
    挂演法(行, 'galgame');
    return 行.join(换行);
  }

  /** 主角条目该长什么样（不需要就返回 null） */
  function 期望主角条目(数据) {
    var 正文 = 生成主角EJS(数据);
    if (!正文) return null;
    return {
      标题: 页名('主角', '每轮注入'),
      正文: 正文,
      板: 'concept', 子: 'code',
      flags: ['ondemand', 'public'],
      内容: { mode: 'ejs', role: 'standard' },
      别名: ['主角', '玩家', '我']
    };
  }

  /** 同步这一条：和 `同步角色` 的 `做(键)` 同一个套路（建 / 更新 / 删） */
  async function 同步主角(数据) {
    var g = 规范主角(数据.主角);
    var 望 = 期望主角条目(数据);
    var 记 = (g.条目 && g.条目.注入) ? g.条目.注入 : null;
    var 条 = 找条目(记);
    if (!望) {
      if (条) { await 删条目(条); delete 数据.主角.条目; return '删掉' }
      return Promise.resolve('没变');
    }
    if (!条) {
      return 建条目(望).then(function (e) {
        if (!e) return '建失败';
        数据.主角 = 规范主角(数据.主角);
        数据.主角.条目 = { 注入: { short: e.short, id: e.id } };
        return '新建';
      });
    }
    return 更新条目(条, 望).then(function (变了) {
      return 变了 ? '更新' : '没变';
    }, function (e) {
      throw new Error('角色「' + (望.标题 || 条.title || 条.short || '条目') + '」没写进去：' + ((e && e.message) || e));
    });
  }

  /* 自动生成的条目 = 认标题形状（作者手写的不动：我们自己的前缀/后缀） */
  /* 这一条是不是「每轮注入」那一类（新旧标题都算）
     ------------------------------------------------------------
     **旧标题必须继续认**：老卡上的 `关系阶段·林玥·每轮注入` 还在，
     不认它就等于「这页不认识自己的东西」—— 改名时会留下一条谁也不管的残条，
     两条同时进 AI，正是「共用一条」要消灭的情况。 */
  function 是注入题(t) {
    var 隔 = (条目模块() && 条目模块().格式 && 条目模块().格式.分隔符) ? 条目模块().格式.分隔符 : String.fromCharCode(183);
    return new RegExp('^好感' + 隔 + '.+' + 隔 + '每轮注入$').test(t) ||
      new RegExp('^关系阶段' + 隔 + '.+' + 隔 + '每轮注入$').test(t);
  }
  function 是自动条目(e) {
    var t = String((e && e.title) || '');
    var 隔 = (条目模块() && 条目模块().格式 && 条目模块().格式.分隔符) ? 条目模块().格式.分隔符 : String.fromCharCode(183);
    return 是注入题(t) || new RegExp('^.+?' + 隔 + '关系阶段表现$').test(t);
  }
  async function 清理孤儿(数据) {
    var C = 读CARD();
    if (!C || !Array.isArray(C.entries)) return 0;
    var 留题 = {};
    Object.keys(数据.角色 || {}).forEach(function (名) {
      留题[注入题(名)] = true;
      if (数据.生成快照 !== false) 留题[页名(名, '关系阶段表现')] = true;

    });
    var 删 = 0;
    var 旧们 = C.entries.slice();
    for (var i = 0; i < 旧们.length; i++) {
      var e = 旧们[i];
      if (!是自动条目(e)) continue;
      if (留题[String(e.title)]) continue;
      if (await 删条目(e)) 删++;
    }
    return 删;
  }

  async function 同步亲密边界(数据, 校验) {
    var 词库 = 读CARD();
    if (!词库 || !Array.isArray(词库.entries)) return;
    var 期望 = 生成亲密边界常驻(数据);
    var 机器 = 词库.entries.filter(是系统亲密边界条目);
    var 保留 = 期望 ? 机器.shift() : null;
    for (var i = 0; i < 机器.length; i++) {
      校验();
      if (typeof STORE !== 'undefined' && STORE.live === false) {
        var 位 = 词库.entries.indexOf(机器[i]);
        if (位 >= 0) 词库.entries.splice(位, 1);
      } else {
        await 删条目(机器[i]);
      }
    }
    if (!期望) return;
    校验();
    if (保留) {
      await 更新条目(保留, 期望);
      if (保留.enabled === false) {
        校验();
        await 写回条目补丁(保留, { enabled: true });
      }
    } else {
      await 建条目(期望);
    }
  }

  /* ---------------- 写入（对话框「✓ 确定保存」走这里） ---------------- */
  async function 写入(数据, 选项) {
    try {
      选项 = 选项 || {};
      if (!是g卡()) return { ok: false, 错: '「人物好感设定」只对 galgame 卡生效（普通卡不生成变量 / EJS / 条目）' };
      数据 = 数据 || 读数据();
      if (!阶段表().length) return { ok: false, 错: '阶段表读不到 —— 先去「美化」页载入数值生成物（prototype/数值常量.json），再回来配阶段表现' };
      var 名们 = Object.keys(数据.角色 || {});
      if (!名们.length) return { ok: false, 错: '还没有任何 NPC 卡 —— 先「＋ 加一位角色」' };
      /* 第二个参数是主角 —— 它决定要不要多建 `主角_名/身份/性别/设定` 这 4 条。
         以前这里只传角色名单，主角永远是"文字"（2026-10-22 夜改）。 */
      var 原工程 = STORE.project, 原仓库 = STORE.vault, 原库 = 读CARDINFO();
      function 断言当前() {
        if (STORE.project !== 原工程 || STORE.vault !== 原仓库 || 读CARDINFO() !== 原库) throw new Error('保存期间切换了卡片库或工程');
        if (!是g卡()) throw new Error('保存期间卡片已从 Gal 切到普通，已停止后续写入');
      }
      var 变量果 = 确保变量(名们, 数据, true);
      var 旧卡信息 = null;
      try { var ci旧 = 读CARDINFO(); 旧卡信息 = (ci旧 && ci旧[数据键]) ? 深(ci旧[数据键]) : null } catch (e旧) {}
      var 数据2 = 深(数据);
      数据2.版本 = 1;
      数据2.生成快照 = 选项.生成快照 === undefined ? (数据2.生成快照 !== false) : (选项.生成快照 !== false);
      数据2.注入上限 = Math.max(200, Math.min(2000, Math.round(Number(数据2.注入上限) || 500)));
      数据2.注入范围 = 规范注入范围(数据2.注入范围);
      delete 数据2._原始有; delete 数据2._结构坏;
      数据2.日常 = 规范日常(数据2.日常);
      /* 主角（2026-10-22 夜改）：**有内容且没关掉时，会落成 4 个变量 + 1 条注入条目**
         （`主角_名/身份/性别/设定`）。空着就只存空串 —— 老卡主角段本来就空，零影响。 */
      数据2.主角 = 规范主角(数据2.主角);
      var 现在 = new Date().toISOString();
      名们.forEach(function (名) {
        数据2.角色[名] = 规范角色数据(名, 数据2.角色[名], 数据2.日常);
        /* 子档区间是「系统自动生成」的：保存时把越界/空洞/重叠/缺档的区间按父档中点重剖（文字保留） */
        修补子档(数据2.角色[名]);
        数据2.角色[名].更新于 = 现在;
      });
      var 摘要们 = {}, 人设提示 = [];
      for (var 名 of 名们) {
        断言当前();
        var s = await 同步角色(名, 数据2, 断言当前);
        摘要们[名] = s;
        断言当前();
        var x = await 同步人设小节(名, 数据2.角色[名]);
        if (x && x.动作) 摘要们[名].人设 = x.动作;
        if (x && x.提示) 人设提示.push(x.提示);
        断言当前();
        var t = await 同步词条标签行(名, 数据2.角色[名]);
        if (t && t.动作) 摘要们[名].标签行 = t.动作;
      }
      断言当前();
      var 主果 = await 同步主角(数据2);
      断言当前();
      await 同步亲密边界(数据2, 断言当前);
      断言当前();
      var 旧快 = 0;
      for (var 旧快序 = 0; 旧快序 < 名们.length; 旧快序++) {
        断言当前();
        旧快 += await 清理旧人设快照(名们[旧快序]);
      }
      if (旧快) 人设提示.push('已清掉 ' + 旧快 + ' 条旧的「<角色>·详细人设」独立快照词条（已合并进人物词条）');
      var 删了 = await 清理孤儿(数据2);
      断言当前();
      var 日果 = await 同步日常(数据2, 旧卡信息);
      断言当前();
      var 推果 = await 同步推进器(数据2);
      断言当前();
      var 变量保存 = await STORE.saveVars();
      if (!变量保存 || 变量保存.ok !== true) throw new Error(取存错(变量保存, '变量保存失败'));
      断言当前();
      var 卡果 = await 写卡数据(数据2);
      if (!卡果 || 卡果.ok !== true) throw new Error(取存错(卡果, '卡片保存失败'));
      断言当前();
      return {
        ok: true, 变量: 变量果, 摘要: 摘要们, 孤儿: 删了, 人设提示: 人设提示,
        日常: 日果, 推进: 推果, 主角: 主果, 数据: 数据2, local: 卡果.local === true
      };
    } catch (e) {
      return { ok: false, 错: (e && e.message) || String(e) };
    }
  }

  /* ---------------- 体检项（storymap-linked 跑体检 里挂） ---------------- */
  /* ============================================================
     归并「同类缺变量」（2026-10-27）
     ------------------------------------------------------------
     作者截图里一屏 40 条，其中 3N 条是同一件事：
     每个角色缺「好感度 / 关系 / 心墙」三个变量，一条一条报。

     为什么可以归并：一键修那边本来就写着
         var 角们 = 项.角色 ? [String(项.角色)] : 角色清单();
     也就是「角色留空 = 修全部」这条分支一直存在，只是**产生端从来没这么用**。
     归并之后那一条点一次就把所有角色都建好 —— 所以这不只是好看。

     **只归并「关系阶段建变量」这一类**：
     「关系阶段同步」（每轮注入 / 快照）不归并 —— 它的修法本来就不看角色
     （一次重写全部），而它的话里带的是「哪个角色的注入缺了」，
     合并会把这个信息弄丢，作者反而不知道该去看谁。

     只有一个角色时不归并：「缺变量 好感度_独苗」比「1 个角色都缺」好读 ——
     为了归并而牺牲可读性是本末倒置。
     ============================================================ */
  function 归并缺变量(列) {
    var 组 = {}, 出 = [];
    (列 || []).forEach(function (x) {
      var 名 = (x && x.修 === '关系阶段建变量') ? String(x.角色 || '') : '';
      var m = 名 ? /^缺变量 (好感度|关系|心墙)_/.exec(String(x.话 || '')) : null;
      if (!m) { 出.push(x); return }
      var k = m[1];
      if (!组[k]) 组[k] = { 首: x, 名们: [] };
      组[k].名们.push(名);
    });
    Object.keys(组).forEach(function (k) {
      var g = 组[k];
      if (g.名们.length <= 1) { 出.push(g.首); return }
      var 话 = String(g.首.话 || '');
      var 破 = 话.indexOf(' —— ');
      var 头 = g.名们.length + ' 个角色都缺「' + k + '」变量（' +
        g.名们.slice(0, 4).join('、') +
        (g.名们.length > 4 ? '…共 ' + g.名们.length + ' 位' : '') + '）';
      /* 角色留空 —— 一键修据这个走「修全部」那条分支 */
      出.push(Object.assign({}, g.首, { 角色: '', 话: 头 + (破 >= 0 ? 话.slice(破) : '') }));
    });
    return 出;
  }

  /** 体检：缺档 / 缺变量 / 注入条目缺失或过期 / 快照关键词漏阶段名 → [{级别,来源,能自动修,修,角色,话}]。
   *  同类「缺变量」在这一层归并成一条（见 归并缺变量）；其余条目保持逐个角色报。 */
  function 体检项() {
    var 出 = [];
    var 结构报过 = false;
    function 只要结构坏() {
      if (结构报过) return;
      结构报过 = true;
      try {
        var ci = 读CARDINFO();
        if (!ci || ci['关系阶段表现'] === undefined) return;
        var 存 = ci['关系阶段表现'];
        if (存 && (typeof 存 !== 'object' || Array.isArray(存) || (存.角色 !== undefined && (typeof 存.角色 !== 'object' || Array.isArray(存.角色))))) {
          出.push({ 级别: '红', 来源: '关系阶段', 能自动修: false, 修: '', 角色: '', 话: '关系阶段表现 的结构不对（关系阶段表现 / 角色 该是对象）—— 导入可能带了坏数据；先备份工程，再按提示修（工具不会静默改坏数据）。' });
        }
      } catch (eS) {}
    }
    try {
      if (!是g卡()) return 出;
      var 数据 = 读数据();
      /* A3：结构异常先报（不能因为角色为空就早退） */
      只要结构坏();
      var 名们 = Object.keys(数据.角色 || {});
      if (!名们.length) return 出;   /* 没用这个功能就不报，保持干净图的基线 */
      var 表 = 阶段表();
      if (!表.length) {
        出.push({ 级别: '红', 来源: '关系阶段', 能自动修: false, 修: '', 角色: '',
          话: '「💗 人物好感设定」已经有数据，但阶段表读不到（prototype/数值常量.json 没载入）—— 当前阶段无从判定，每轮注入的 EJS 也生成不了。先去「美化」页让生成物载入（或检查那个文件），再回来点保存。' });
        return 出;
      }
      /* 启用范围后，把作者真正还要填的舞台条件说清楚；不拿阈值或聊天词替代。 */
      var 范围诊 = 注入范围诊断(数据, 当前图());
      if (范围诊.启用) {
        var 范围缺 = [];
        if (范围诊.缺图) 范围缺.push('剧情图还没载入');
        if (范围诊.缺场景.length) 范围缺.push('节点未填场景：' + 范围诊.缺场景.slice(0, 4).join('、'));
        if (范围诊.缺参与人.length) 范围缺.push('节点未填人物且未配置远程双方：' + 范围诊.缺参与人.slice(0, 4).join('、'));
        if (范围诊.未知远程节点.length) 范围缺.push('远程对话指向不存在的节点：' + 范围诊.未知远程节点.slice(0, 4).join('、'));
        if (范围诊.角色无确认节点.length) 范围缺.push('角色没有任何已确认节点：' + 范围诊.角色无确认节点.slice(0, 4).join('、'));
        if (范围缺.length) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: false, 修: '', 角色: '',
          话: '关系阶段已启用按参与人注入，但舞台证据还不齐（' + 范围缺.join('；') + '）—— 请在导图节点填「场景 / 人物」；电话或远程对话按节点 id 在「注入范围.远程对话」明示双方。证据不齐的轮次不会注入私人阶段。' });
      }
      var 表中名 = 档名们(表);
      var V = 读VARS();
      var 变量有 = {};
      try { ((V && V.variables) || []).forEach(function (v) { if (v && v.title) 变量有[String(v.title)] = v }) } catch (e) {}
      /* ---------- 日常 / 标签体系体检 ---------- */
      var 日d = 规范日常(数据.日常);
      if (!日d.启用) {
        var 残留 = [];
        try { ((V && V.variables) || []).forEach(function (v) { if (v && String(v.title || '').indexOf('日常_') === 0) 残留.push(String(v.title)) }) } catch (e0) {}
        if (残留.length) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段清理日常', 角色: '',
          话: '日常体系没启用，但变量表里还留着 ' + 残留.length + ' 个日常变量（' + 残留.slice(0, 4).join('、') + (残留.length > 4 ? '…' : '') + '）—— 一键修会清掉这些变量和「' + 页名('日常印象', '每轮注入') + '」条目；要保留就先把日常体系打开。' });
        var 引 = 找日常引用(数据);
        if (引.length) 出.push({ 级别: '红', 来源: '关系阶段', 能自动修: false, 修: '', 角色: '',
          话: '日常体系没启用，但这些地方引用了 日常_* 变量：' + 引.join('；') + ' —— 跨体系引用会让事件/门槛读到不存在的变量；要么启用日常体系，要么把这些引用改掉（工具不自动改正文）。' });
      }
      var 阈序 = [日d.阈值.顺眼, 日d.阈值.心动, 日d.阈值.倾心, 日d.阈值.执念];
      var 乱 = false;
      for (var i阈 = 1; i阈 < 4; i阈++) if (Number(阈序[i阈]) <= Number(阈序[i阈 - 1])) 乱 = true;
      if (乱) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段排序阈值', 角色: '',
        话: '日常印象阈值不是从小到大（当前 ' + 阈序.join(' / ') + '）—— 档位会跳变不可预期；一键修按升序重排（顺眼/心动/倾心/执念）。' });
      名们.forEach(function (角色) {
        var r = 规范角色数据(角色, 数据.角色[角色], 日d);
        /* 标签不在库：即使还没有人物词条也要报黄（老代码路径兼容） */
        var 未登库 = (r.标签 || []).filter(function (t) { return 日d.标签库.indexOf(t) < 0 });
        if (未登库.length) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段登记标签', 角色: 角色,
          话: '「' + 角色 + '」的标签没登记到标签库：' + 未登库.join('、') + ' —— 这些标签不参与权重/匹配；一键修把它们加进标签库（权重先给 0）。' });
        /* 人物词条格式体检：唯一校验器 人物词条规范.校验人物词条（无标签蓝 / 缺标签行蓝 / 不在库黄 / 性格与标签不一致黄 / 演法不达标黄） */
        var 人条 = 找人名词条(角色);
        var 词检 = [];
        if (true) {
          if (人条) 词检 = 校验词条(String(人条.body == null ? '' : 人条.body), 日d.标签库, 是g卡() ? 'galgame' : '普通卡');
          if (!(r.标签 || []).length) 词检.push({ 级别: '蓝', 码: '无标签', 话: '没有标签 —— 日常印象只按属性算（偏好权重全 0），建议补标签', 修: '关系阶段按人设打标签' });
          词检.forEach(function (q) {
            出.push({ 级别: q.级别 === '红' ? '黄' : q.级别, 来源: '关系阶段', 能自动修: !!q.修, 修: q.修 || '', 角色: 角色, 话: '「' + 角色 + '」' + q.话 });
          });
        }
        /* 单人阈值：缺项 / 乱序 → 黄 + 一键整理 */
        var 单人阈 = 规范单人阈值(r.日常阈值);
        if (单人阈) {
          var 单人有效 = 有效阈值(日d, r).阈值;
          var 阈值键 = ['顺眼', '心动', '倾心', '执念'];
          var 缺键 = 阈值键.filter(function (k) { return 单人阈[k] == null || !isFinite(Number(单人阈[k])) });
          var 单人序 = 阈值键.map(function (k) { return Number(单人有效[k]) });
          var 单人乱 = false;
          for (var i单 = 1; i单 < 4; i单++) if (单人序[i单] <= 单人序[i单 - 1]) 单人乱 = true;
          if (缺键.length || 单人乱) {
            出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段整理单人阈值', 角色: 角色,
              话: '「' + 角色 + '」的单人阈值' + (缺键.length ? ('缺项：' + 缺键.join('、')) : '') + (缺键.length && 单人乱 ? '；' : '') + (单人乱 ? '不是从小到大（当前 ' + 单人序.join(' / ') + '）' : '') + ' —— 一键整理会按全局阈值补齐缺项并升序重排。' });
          }
        }
        if (日d.启用 && (r.标签 || []).length) {
          var 权们 = Object.keys(r.日常偏好 || {}).map(function (k) { return Number(r.日常偏好[k]) || 0 });
          var 全零 = !权们.length || 权们.every(function (x) { return x === 0 });
          if (全零) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段推导偏好', 角色: 角色,
            话: '「' + 角色 + '」有标签但日常偏好是空的（印象分会算成 0）—— 一键修按「标签 → 属性权重」重新推导偏好；推导完还能在 💞 日常印象页手改。' });
        }
        var 数据名 = (r.阶段 || []).map(function (x) { return String(x.名) });
        var 缺 = 表中名.filter(function (n) { return 数据名.indexOf(n) < 0 });
        if (缺.length) 出.push({ 级别: '红', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
          话: '「' + 角色 + '」的六档表现缺档：' + 缺.join('、') + ' —— 阶段表和结构化数据对不上（一键修按阶段表补齐空档，再补文字）。' });
        var 多 = 数据名.filter(function (n) { return 表中名.indexOf(n) < 0 });
        if (多.length) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
          话: '「' + 角色 + '」里有阶段表已经没有的档：' + 多.join('、') + '（阶段表改过？一键修会按现在的阶段表重排）。' });
        /* 表现子档（6~12）：越界 / 空洞 / 重叠 / 缺档 —— 黄 + 一键修（按父档中点重剖，文字保留） */
        (r.阶段 || []).forEach(function (档, i) {
          if (!子档开(档)) return;
          var 父 = 表[i] || { 名: 档.名, 起: 档.起, 止: 档.止 };
          var 问 = 子档问题(父, 档);
          if (!问) return;
          出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
            话: '「' + 角色 + '」的「' + String(父.名) + '」拆了表现子档，但区间有问题：' + 问.说 + ' —— 子档必须嵌在父档（' + 区间文(父) + '）里、两个子档无缝不重叠。一键修会按父档中点重新剖开（文字保留）。' });
        });
        ['好感度_', '关系_'].forEach(function (前) {
          var 名 = 前 + 角色, v = 变量有[名];
          var 该类型 = 前 === '好感度_' ? 'number' : 'string';
          if (!v) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段建变量', 角色: 角色,
            话: '缺变量 ' + 名 + ' —— 阶段表现要靠它算当前阶段 / 写条件（一键修按阶段表建：好感度 ' + 范围文(表) + '，关系枚举六档、初值「' + 表中名[0] + '」）。' });
          else if (v.type !== 该类型) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: false, 修: '', 角色: 角色,
            话: '变量 ' + 名 + ' 的类型是「' + (v.type || '未指定') + '」，按这套应当是「' + (该类型 === 'number' ? '数字' : '文字枚举') + '」—— 阶段判定 / 枚举写入会不一致，去变量页改。' });
        });
        /* ============================================================
           心墙（2026-10-21）
           ------------------------------------------------------------
           **这条必须单独报。** 缺了 `心墙_` 不会报任何错：
           注入里的 `_e墙` 会是 0（这套没启用），表现永远等于关系 ——
           作者会以为「心墙生效了」，其实一点都没压。

           这是项目里记过很多次的第 4 类 bug：判据只看「有没有报错」。
           所以这里让它**可见**，一键修会建它。
           ============================================================ */
        /* 只在**缺变量**时报。「初值 100」不报 —— 那是模型的定义（`数值常量.心墙.初值`），
           不是错误。每张卡都报一条的话，作者很快就会把体检当背景噪音。
           这件事写在变量说明里（`心防.变量表` 那条），建的时候就看得到。 */
        if (typeof 心防 !== 'undefined' && 心防 && typeof 心防.变量表 === 'function') {
          var 墙名 = '心墙_' + 角色;
          if (!变量有[墙名]) 出.push({
            级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段建变量', 角色: 角色,
            话: '缺变量 ' + 墙名 + ' —— 心墙是「他愿意让你看到多深」。没有它这套**不生效**（表现永远等于关系，等于没装刹车）。一键修会建它（初值 100 = 谁也不信，会先压在「交好」那一层，靠事件降）。'
          });
        }
        /* ============================================================
           门槛零诊断（2026-10-21 · P1-4）
           ------------------------------------------------------------
           **这条不是「建议」，是「配置错了」**：`里程碑_<角色>` 建了，
           但导图/词条里一个写它的地方都没有 → 门槛永远判不过 →
           好感涨到 50 就停住。程序不报错，玩家看不出，作者只会觉得
           「好感系统坏了」。

           判据只认三处**真的会写变量**的地方：
             ① 导图上「中/大/里程碑」事件（和推进器同一套 `从图取事件`）
             ② 节点里手写 `里程碑_X`（关系影响没填、但后果/正文写了）
             ③ 词条正文里让 AI 自己写（跳开本工具生成的「每轮推进」——
                它的 EJS 里就有 `getvar('里程碑_X')`，不排掉就永远测不出问题）

           **只在变量存在时报**：没有这条变量的干净卡一条都不出，
           否则就变成 M-12 那种「干净卡也报黄」的噪音。
           ============================================================ */
        var 门名 = '里程碑_' + 角色;
        if (变量有[门名]) {
          var 门话 = 里程碑诊断(角色);
          if (门话) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: false, 修: '', 角色: 角色, 话: 门话 });
        }
        var 记 = r.条目 || {};
        var 注入条 = 找条目(记.注入);
        if (!注入条) {
          出.push({ 级别: '红', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
            话: '「' + 角色 + '」少了「每轮注入」的 EJS 条目 —— 运行时不把当前阶段塞进提示词，AI 就不会知道现在是哪一档（一键修按现在的数据重新生成）。' });
        } else if (String(注入条.body || '') !== 生成注入EJS(角色, r, 表, 数据.注入上限, { 注入范围: 数据.注入范围, 图: 当前图(), 心墙压档: 数据.心墙压档 !== false, 关系配置: 数据 })) {
          出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
            话: '「' + 角色 + '」的每轮注入条目和结构化数据不一致（改完数据没保存 / 手改过那条 EJS）—— 一键修按数据重写。' });
        }
        /* 注入体积控制：只允许「按条件只吐当前一档」；没有 getvar/if 结构 = 要么被换成全量，要么被手改坏了 */
        if (注入条) {
          var 注入文 = String(注入条.body || '');
          if (注入文.indexOf('getvar(') < 0 || 注入文.indexOf('if (') < 0) {
            出.push({ 级别: '红', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
              话: '「' + 角色 + '」的每轮注入条目里没有「按好感度判断当前档」的结构 —— 这样每轮会把全部六档一起塞进提示词（禁止全量注入），或者根本不是 EJS。一键修按阶段表重写成「只注入当前一档」。' });
          } else {
            var 注入上限 = 800 + 320 * 有效档们(r).length;
            if (注入文.length > 注入上限) {
              出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
                话: '「' + 角色 + '」的每轮注入条目有 ' + 注入文.length + ' 字（超过 ' + 注入上限 + '）—— 每轮只会渲染当前一档，但 EJS 原文也会随卡走；把每档文字压缩到 1~2 句能省上下文。' });
            }
          }
        }
        if (数据.生成快照 !== false) {
          var 快条 = 找条目(记.快照);
          if (!快条) {
            出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
              话: '「' + 角色 + '」的只读快照词条不在（' + 页名(角色, '关系阶段表现') + '）—— 一键修按数据补一条。' });
          } else {
            var 正文 = String(快条.body || '');
            var 该文 = 生成快照正文(角色, r, 表);
            /* 整条比对：手改过的快照也算「不一致」—— 数据是真源，手改会被下一次保存覆盖 */
            if (正文.replace(/\s+$/, '') !== 该文.replace(/\s+$/, '')) {
              var 该名们 = 表现档名们(r);
              var 缺节 = 该名们.filter(function (n) { return 正文.indexOf('## ' + n) < 0 && 正文.indexOf('### ' + n) < 0 });
              出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
                话: (缺节.length
                  ? ('「' + 角色 + '」的快照词条缺阶段小节：' + 缺节.join('、') + ' —— ')
                  : ('「' + 角色 + '」的快照词条被手改过 / 和结构化数据不一致 —— ')) +
                  '快照是自动生成的只读视图，手改会被下一次保存覆盖；一键修按现在的数据重写。' });
            }
            var 关键词 = [String(快条.title || '')].concat(Array.isArray(快条.aliases) ? 快条.aliases : []);
            var 漏词 = 表现档名们(r).filter(function (n) { return 关键词.indexOf(n) < 0 });
            if (漏词.length) 出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
              话: '「' + 角色 + '」快照词条的关键词漏了阶段名：' + 漏词.join('、') + ' —— 提到这些档名时这条不会被拉进上下文（关键词 = 角色名 + 各阶段名）。' });
          }
        }
        /* ---------- 详细人设：人物词条里的受控小节 ---------- */
        if (普通向人设(r.人设).length) {
          var 人条 = 找人名词条(角色);
          var 该小节 = 生成人设小节(r);
          if (!人条) {
            出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
              话: '「' + 角色 + '」还没有人物词条 —— 保存详细人设时会自动新建一条《' + 角色 + '》（正文只有「详细人设」小节 + 一句说明），叙事你再补。' });
          } else {
            var 现小节 = 提取人设小节(人条.body);
            if (!现小节) {
              出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
                话: '「' + 角色 + '」的人物词条里没有「详细人设」小节（数据里已经填了人设）—— 一键修按人设数据补上小节，正文其余不动。' });
            } else if (现小节.replace(/\s+$/, '') !== 该小节.replace(/\s+$/, '')) {
              出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: true, 修: '关系阶段同步', 角色: 角色,
                话: '「' + 角色 + '」的「详细人设」小节和结构化数据不一致（数据变了没保存 / 手改过小节）—— 小节是自动生成的，手改会被覆盖；一键修按数据重建这一段，正文其余不动。' });
            }
          }
        }
        /* A1：人设 vs 人物词条正文里的标签 —— 两边都写了、说法对不上才报（不自动覆盖） */
        var 突 = 一致性冲突(角色);
        if (突.length) {
          出.push({ 级别: '黄', 来源: '关系阶段', 能自动修: false, 修: '', 角色: 角色,
            动作们: [
              { 文: '用词条', 修: '关系阶段用词条', 说: '按人物词条正文里的标签更新人设（正文不动）' },
              { 文: '用我写的', 修: '关系阶段用我写的', 说: '按人设更新人物词条里的标签（正文其它字不动）' },
              { 文: '手动合并', 修: '', 说: '先把两边说法统一，再保存人设' }
            ],
            话: '「' + 角色 + '」的人设和人物词条正文说法对不上：' + 突.map(function (x) { return x.字段 + '（人设「' + x.人设 + '」 / 词条「' + x.词条 + '」）' }).join('；') + ' —— 不自动覆盖，三选一：用词条 / 用我写的 / 手动合并。' });
        }
        var 全空 = 有效档们(r).filter(function (x) {
          return 字段们().every(function (f) { return !String(x.表现[f[0]] == null ? '' : x.表现[f[0]]).trim() });
        });
        if (全空.length) 出.push({ 级别: '蓝', 来源: '关系阶段', 能自动修: false, 修: '', 角色: 角色,
          话: '「' + 角色 + '」还有 ' + 全空.length + ' 档表现是空的（' + 全空.map(function (x) { return x.名 }).join('、') + '）—— **空档允许、不必填满**：运行时那几档只会注入「（还没写）」。想补就点「💗 人物好感设定」，或让 AI 生成。' });
      });
    } catch (e) {}
    return 归并缺变量(出);
  }

  /* ---------------- 一键修 ---------------- */
  function 修复项(项) {
    if (!项 || !项.修) return { ok: false, 话: '这一项没有自动修法' };
    try {
      if (项.修 === '关系阶段建变量') {
        var 角们 = 项.角色 ? [String(项.角色)] : 角色清单();
        var 果 = 确保变量(角们);
        return { ok: true, 话: 果.建.length ? ('建好了变量：' + 果.建.join('、')) : (果.错 || '变量已经有了') };
      }
      if (项.修 === '关系阶段整理单人阈值') {
        var 数5 = 当前卡数据();
        var 日5 = 规范日常(数5.日常);
        var 理 = 0;
        Object.keys(数5.角色 || {}).forEach(function (名) {
          var r5 = 规范角色数据(名, 数5.角色[名], 日5);
          var 覆5 = 规范单人阈值(r5.日常阈值);
          if (!覆5) return;
          var 有效5 = 有效阈值(日5, r5).阈值;
          var 序5 = ['顺眼', '心动', '倾心', '执念'].map(function (k) { return isFinite(Number(覆5[k])) ? Number(覆5[k]) : Number(有效5[k]) }).sort(function (a, b) { return a - b });
          var 新覆 = {};
          序5.forEach(function (v, i) { 新覆[['顺眼', '心动', '倾心', '执念'][i]] = v });
          r5.日常阈值 = 新覆;
          数5.角色[名] = r5;
          理++;
        });
        数5.日常 = 日5;
        return 写卡数据(数5).then(function () { return { ok: true, 话: 理 ? ('已整理 ' + 理 + ' 位 NPC 的单人阈值（缺项按全局补齐、升序重排）') : '没有需要整理的单人阈值' } });
      }
      if (项.修 === '关系阶段按人设打标签') {
        var 数0 = 当前卡数据();
        var 日0 = 规范日常(数0.日常);
        var 名0 = String(项.角色 || '');
        var r0 = 规范角色数据(名0, 数0.角色[名0], 日0);
        var 推 = 解析人设标签(r0.人设 && r0.人设.性格 ? r0.人设.性格 : r0.性格);
        var 标0 = (推 && Array.isArray(推.标签)) ? 推.标签 : [];
        if (!标0.length) return { ok: false, 话: '「' + 名0 + '」的人设/性格里没识别出标签，请手动选' };
        var 入0 = 收标签(数0, 名0, 标0);
        r0 = 规范角色数据(名0, 数0.角色[名0], 日0);
        var 条0 = 找人名词条(名0, 数0.角色[名0] || r0);
        if (条0) {
          var 新0 = 写回标签行(String(条0.body == null ? '' : 条0.body), r0.标签 || [], r0.待确认标签 || []);
          if (新0 !== String(条0.body == null ? '' : 条0.body)) {
            try { if (typeof mutateEntry === 'function') mutateEntry(条0.short, { body: 新0 }, { quiet: true }) } catch (e) {}
          }
        }
        数0.角色[名0] = r0;
        数0.日常 = 日0;
        return 写卡数据(数0).then(function () { return { ok: true, 话: '已按人设性格给「' + 名0 + '」打上标签：' + ((入0.标签 && 入0.标签.length) ? 入0.标签.join('、') : 标0.join('、')) + '（保存时写回人物词条）' } });
      }
      if (项.修 === '关系阶段补标签行') {
        var 数L = 当前卡数据();
        var 日L = 规范日常(数L.日常);
        var 名L = String(项.角色 || '');
        var rL = 规范角色数据(名L, 数L.角色[名L], 日L);
        var 条L = 找人名词条(名L, 数L.角色[名L] || rL);
        if (!条L) return { ok: false, 话: '「' + 名L + '」还没有人物词条，先在设定库建一条' };
        if (!(rL.标签 || []).length) {
          var 推L = 解析人设标签(rL.人设 && rL.人设.性格 ? rL.人设.性格 : rL.性格);
          if (推L && Array.isArray(推L.标签) && 推L.标签.length) { 收标签(数L, 名L, 推L.标签); rL = 规范角色数据(名L, 数L.角色[名L], 日L) }
        }
        var 新L = 写回标签行(String(条L.body == null ? '' : 条L.body), rL.标签 || [], rL.待确认标签 || []);
        if (新L === String(条L.body == null ? '' : 条L.body)) return { ok: true, 话: '标签行已经是规范写法，不用补' };
        数L.角色[名L] = rL; 数L.日常 = 日L;
        return 写卡数据(数L).then(function () {
          try { if (typeof mutateEntry === 'function') mutateEntry(条L.short, { body: 新L }, { quiet: true }) } catch (e) {}
          return { ok: true, 话: '已给「' + 名L + '」补上标签行（保存时同步写回人物词条）' };
        });
      }
      if (项.修 === '关系阶段按标签重写性格') {
        var 数R = 当前卡数据();
        var 名R = String(项.角色 || '');
        var 日R = 规范日常(数R.日常);
        var rR = 规范角色数据(名R, 数R.角色[名R], 日R);
        var 条R = 找人名词条(名R, 数R.角色[名R] || rR);
        if (!条R) return { ok: false, 话: '「' + 名R + '」还没有人物词条' };
        var 标R = (rR.标签 || []).join('、');
        if (!标R) return { ok: false, 话: '「' + 名R + '」还没有标签，先补标签再重写性格' };
        var 体R = String(条R.body == null ? '' : 条R.body);
        var 格起R = '<' + '性' + '格', 格止R = '</' + '性' + '格>';
        var reR = new RegExp('(' + 格起R + '[^>]*>)[\\s\\S]*?(' + 格止R + ')');
        if (reR.test(体R)) 体R = 体R.replace(reR, function (m, a, b) { return a + 标R + b });
        else {
          var reAttrR = new RegExp('(' + 格起R + '[^>]*核心=")[^"]*(")');
          if (reAttrR.test(体R)) 体R = 体R.replace(reAttrR, function (m, a, b) { return a + 标R + b });
          else 体R = 体R + String.fromCharCode(10) + '  ' + 格起R + '>' + 标R + 格止R;
        }
        rR.性格 = 标R;
        数R.角色[名R] = rR;
        return 写卡数据(数R).then(function () {
          try { if (typeof mutateEntry === 'function') mutateEntry(条R.short, { body: 体R }, { quiet: true }) } catch (e) {}
          return { ok: true, 话: '已按标签重写「' + 名R + '」的人物词条性格（以标签为准）' };
        });
      }
      if (项.修 === '关系阶段登记标签' || 项.修 === '关系阶段加标签') {
        var 数1 = 当前卡数据();
        var 日1 = 规范日常(数1.日常);
        var 加 = [];
        Object.keys(数1.角色 || {}).forEach(function (名) {
          (规范角色数据(名, 数1.角色[名], 日1).标签 || []).forEach(function (t) {
            if (日1.标签库.indexOf(t) < 0 && 加.indexOf(t) < 0) 加.push(t);
          });
        });
        if (!加.length) return { ok: true, 话: '标签都登记过了，不用加' };
        加.forEach(function (t) {
          日1.标签库.push(t);
          日1.标签权重[t] = {};
          属性们(日1).forEach(function (a) { 日1.标签权重[t][a] = (日常默认权重表[t] && 日常默认权重表[t][a]) || 0 });
        });
        数1.日常 = 日1;
        return 写卡数据(数1).then(function () { return { ok: true, 话: '已把 ' + 加.length + ' 个标签加进标签库：' + 加.join('、') + '（权重先给 0，去 🏷 标签页调）' } });
      }
      if (项.修 === '关系阶段推导偏好') {
        var 数2 = 当前卡数据();
        var 日2 = 规范日常(数2.日常);
        var 补 = 0;
        Object.keys(数2.角色 || {}).forEach(function (名) {
          var r = 规范角色数据(名, 数2.角色[名], 日2);
          if (!(r.标签 || []).length) return;
          r.日常偏好 = 推导偏好(r.标签, 日2.标签权重, 属性们(日2));
          r.偏好自动 = true;
          数2.角色[名] = r;
          补++;
        });
        数2.日常 = 日2;
        return 写卡数据(数2).then(function () { return { ok: true, 话: 补 ? ('已按标签重新推导 ' + 补 + ' 位角色的日常偏好') : '没有带标签的角色，不用推导' } });
      }
      if (项.修 === '关系阶段排序阈值') {
        var 数3 = 当前卡数据();
        var 日3 = 规范日常(数3.日常);
        var 序 = [日3.阈值.顺眼, 日3.阈值.心动, 日3.阈值.倾心, 日3.阈值.执念].map(function (x) { return Number(x) || 0 }).sort(function (a, b) { return a - b });
        日3.阈值 = { 顺眼: 序[0], 心动: 序[1], 倾心: 序[2], 执念: 序[3] };
        数3.日常 = 日3;
        return 写卡数据(数3).then(function () { return { ok: true, 话: '阈值已按升序重排：' + 序.join(' / ') } });
      }
      if (项.修 === '关系阶段清理日常') {
        var 数4 = 当前卡数据();
        var 日4 = 规范日常(数4.日常);
        日4.启用 = false;
        数4.日常 = 日4;
        return 同步日常(数4).then(function (r4) {
          return 写卡数据(数4).then(function () {
            return { ok: true, 话: '已清理日常变量 ' + ((r4 && r4.删变量) || 0) + ' 个' + (r4 && r4.条目 === '删掉' ? '，并删掉「' + 页名('日常印象', '每轮注入') + '」条目' : '') };
          });
        });
      }
      if (项.修 === '关系阶段用词条') return 用词条修人设(项.角色);
      if (项.修 === '关系阶段用我写的') return 用我写的修词条(项.角色);
      if (项.修 === '关系阶段同步') {
        var 数据 = 读数据();
        return 写入(数据, { 生成快照: 数据.生成快照 }).then(function (r) {
          return { ok: !!(r && r.ok), 话: (r && r.ok) ? ('按现在的数据重写了「每轮注入」/快照词条 / 人物词条里的详细人设小节（角色 ' + Object.keys(数据.角色).length + ' 位）') : ((r && r.错) || '同步失败') };
        });
      }
    } catch (e) { return { ok: false, 话: '修复失败：' + ((e && e.message) || e) } }
    return { ok: false, 话: '这一项没有自动修法' };
  }

  /* ---------------- AI：提示词 / 解析 / 调用 ---------------- */
  function AI提示词(角色, 角色数据, 标签库) {
    标签库 = Array.isArray(标签库) && 标签库.length ? 标签库 : 日常默认标签库;
    var 表 = 阶段表();
    var r = 规范角色数据(角色, 角色数据 || {});
    var 行 = [];
    行.push('你在给一张 galgame 卡里的角色写「人物好感设定」：按六档关系阶段，分别写这个角色在不同好感度下的表现。');
    行.push('');
    行.push('【角色】' + 角色);
    行.push('【大致性格】' + (String(r.性格).trim() || '（作者没填）'));
    行.push('【优缺点】' + (String(r.优缺点).trim() || '（作者没填）'));
    行.push('【爱好】' + (String(r.爱好).trim() || '（作者没填）'));
    var 普人 = 普通向人设(r.人设);
    if (普人.length) {
      行.push('【详细人设】');
      普人.forEach(function (f) { 行.push('- ' + f[0] + '：' + f[1]) });
    }
    行.push('');
    行.push('【阶段表（唯一真源，档名与区间一个字都不许改）】');
    表.forEach(function (s) { 行.push('- ' + s.名 + '：' + 区间文(s)) });
    行.push('');
    行.push('【写作要求】');
    行.push('每档只在「行为」字段写 1–2 个概括当下对玩家态度的自然语言短语，用顿号分隔；其余演法字段留空。六档保持同一个人的性格弧线，能够用于任何地点。');
    行.push('短语只供演出 AI 掌握态度。不要写具体台词、动作、道具、事件、数值、匹配、心防变动或告白授权。其他情节独立配置。');
    行.push('');
    行.push('【标签（必填）】再给这位角色 2~5 个人物标签，只能从卡内标签库里选：' + 标签库.join(' / '));
    行.push(typeof 提示词片段 !== 'undefined' ? (提示词片段.格式规定(是g卡() ? 'galgame' : '普通卡') + String.fromCharCode(10) + 提示词片段.标签规则(标签库)) : (规范模块() ? 规范模块().提示词片段(是g卡() ? 'galgame' : '普通卡') : ''));
    行.push('');
    行.push('【输出格式】只输出一个 JSON（不要解释、不要代码围栏）：');
    行.push('{"阶段":[{"名":"' + (表[0] ? 表[0].名 : '死敌') + '","行为":"态度短语"}],"标签":["…","…"]}');
    行.push('阶段数组按阶段表顺序给满 ' + 表.length + ' 档；名必须和阶段表一字不差。');
    return 行.join(C0);
  }
  /* AI 返回里的标签：支持 JSON "标签":["…"]、<标签>a,b</标签>、<!--建议标签:词--> */
  /* AI 返回里的标签：支持 JSON "标签":["…"] / 模块解析 <标签> 行 / <!--建议标签:词--> */
  function 解AI标签(文本) {
    var t = String(文本 == null ? '' : 文本);
    var 库 = 图谱库();
    var m = 规范模块();
    var p = m ? m.解析人物词条(t, 库) : { 标签: [], 建议标签: [] };
    var 出 = p.标签.slice(), 待 = p.建议标签.slice();
    function 收(w) {
      var 原 = String(w == null ? '' : w).trim();
      if (!原) return;
      var 待标 = /[?？]$/.test(原) || (库.length && 库.indexOf(原.replace(/[?？]+$/, '')) < 0);
      var clean = 原.replace(/[?？]+$/, '').trim();
      if (!clean) return;
      if (待标) { if (待.indexOf(clean) < 0) 待.push(clean) }
      else if (出.indexOf(clean) < 0) 出.push(clean);
    }
    var i = t.indexOf('{'), j = t.lastIndexOf('}');
    if (i >= 0 && j > i) {
      try {
        var o = JSON.parse(t.slice(i, j + 1));
        var a = (o && Array.isArray(o.标签)) ? o.标签 : (o && Array.isArray(o.tags) ? o.tags : null);
        if (a) a.forEach(收);
      } catch (e) {}
    }
    return { 标签: 出, 待确认: 待 };
  }
  function 取表现(x) {
    var p = (x && x.表现 && typeof x.表现 === 'object') ? x.表现 : (x || {});
    var 果 = {
      行为: String(p.行为 == null ? '' : p.行为),
      称呼: String(p.称呼 == null ? '' : p.称呼),
      台词: String((p.台词倾向 != null ? p.台词倾向 : (p.台词 != null ? p.台词 : (p.语气 != null ? p.语气 : '')))),
      边界: String((p.亲密边界 != null ? p.亲密边界 : (p.边界 != null ? p.边界 : '')))
    };
    if (!果.行为 && !果.称呼 && !果.台词 && !果.边界 && x && typeof x.表现 === 'string') 果.行为 = String(x.表现);
    return 果;
  }
  function 解AI结果(文本, 标签们) {
    var s = String(文本 == null ? '' : 文本).trim();
    s = s.replace(new RegExp('^' + 反引 + 反引 + 反引 + '[a-zA-Z]*\\s*'), '').replace(new RegExp(反引 + 反引 + 反引 + '\\s*$'), '');
    var i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i < 0 || j <= i) return null;
    var o = null;
    try { o = JSON.parse(s.slice(i, j + 1)) } catch (e) { return null }
    var 阶 = (o && Array.isArray(o.阶段)) ? o.阶段 : (Array.isArray(o) ? o : null);
    if (!阶 || !阶.length) return null;
    var 表 = 阶段表();
    if (!表.length) return null;
    var 果 = [];
    表.forEach(function (s2, 序) {
      var 中 = 阶.filter(function (x) { return x && String(x.名 == null ? '' : x.名).trim() === String(s2.名) })[0];
      if (!中) 中 = 阶[序] || null;
      var p = 中 ? 取表现(中) : { 行为: '', 称呼: '', 台词: '', 边界: '' };
      var 档 = { 名: String(s2.名), 行为: p.行为, 称呼: p.称呼, 台词: p.台词, 边界: p.边界 };
      var 变化 = 规范阶段性格变化(中 && 中.性格变化, 标签们);
      if (Object.keys(变化).length) 档.性格变化 = 变化;
      果.push(档);
    });
    return 果;
  }
  /* ---------- AI：补详细人设（只补普通字段；作者已写的保留） ---------- */
  function 人设AI提示词(角色, 角色数据, 标签库) {
    标签库 = Array.isArray(标签库) && 标签库.length ? 标签库 : 日常默认标签库;
    var r = 规范角色数据(角色, 角色数据 || {});
    var 人 = 规范人设(r.人设);
    var 行 = [];
    行.push('你在给一张 galgame 卡里的角色补「详细人设」。写成给作者看的短句资料，一句到三句即可。');
    行.push('');
    行.push('【角色】' + 角色);
    行.push('【大致性格】' + (String(r.性格).trim() || '（作者没填）'));
    行.push('【优缺点】' + (String(r.优缺点).trim() || '（作者没填）'));
    行.push('【爱好】' + (String(r.爱好).trim() || '（作者没填）'));
    var 已有 = 普通向人设(人);
    if (已有.length) {
      行.push('');
      行.push('【作者已经写的（保留它，别推翻）】');
      已有.forEach(function (f) { 行.push('- ' + f[0] + '：' + f[1]) });
    }
    行.push('');
    行.push('【要补的字段（都可以短；没把握就写保守的）】');
    人设字段们.forEach(function (f) { 行.push('- ' + f[1]) });
    行.push('');
    行.push('【写作要求】');
    行.push('1) 写成设定笔记：性格 / 外貌 / 说话风格 / 喜好 / 忌讳 / 背景经历 / 秘密 / 互动边界，各一两句。');
    行.push('2) 不要写数值、不要写事件名、不要写完整台词；具体、可演，避免空泛套话。');
    行.push('3) 年龄设定只作记录，用「虚构年龄 N」这类描述，不要写现实人物。');
    行.push('4) 超出设定资料的内容不写；保持克制，只写这张卡里用得上的。');
    行.push('');
    行.push('【标签（必填）】给这位角色 2~5 个人物标签，只能从卡内标签库里选：' + 标签库.join(' / '));
    行.push(typeof 提示词片段 !== 'undefined' ? (提示词片段.格式规定(是g卡() ? 'galgame' : '普通卡') + String.fromCharCode(10) + 提示词片段.标签规则(标签库)) : (规范模块() ? 规范模块().提示词片段(是g卡() ? 'galgame' : '普通卡') : ''));
    行.push('');
    行.push('【输出格式】只输出一个 JSON（不要解释、不要代码围栏）：');
    行.push('{"人设":{"年龄设定":"…","外貌":"…","性格":"…","说话风格":"…","喜好":"…","忌讳":"…","背景经历":"…","秘密":"…","互动边界":"…"},"标签":["…","…"]}');
    return 行.join(C0);
  }
  function 解人设AI结果(文本) {
    var s = String(文本 == null ? '' : 文本).trim();
    s = s.replace(new RegExp('^' + 反引 + 反引 + 反引 + '[a-zA-Z]*\\s*'), '').replace(new RegExp(反引 + 反引 + 反引 + '\\s*$'), '');
    var i = s.indexOf('{'), j = s.lastIndexOf('}');
    if (i < 0 || j <= i) return null;
    var o = null;
    try { o = JSON.parse(s.slice(i, j + 1)) } catch (e) { return null }
    var 源 = (o && o.人设 && typeof o.人设 === 'object') ? o.人设 : o;
    if (!源 || typeof 源 !== 'object') return null;
    var 标 = 解AI标签(String(文本 == null ? '' : 文本));
    var 出 = {};
    人设字段们.forEach(function (f) {
      var v = 源[f[0]];
      if (v == null) v = 源[f[1]];
      if (v != null && String(v).trim()) 出[f[0]] = String(v).trim();
    });
    if (Object.keys(出).length || 标.标签.length || 标.待确认.length) { 出.标签 = 标.标签; 出.待确认标签 = 标.待确认; return 出 }
    return null;
  }
  /* 把 AI 结果写进角色数据：只动普通字段，作者已写的保留、没返回的保持不变 */
  function 收人设(角色数据, 解) {
    var r = (角色数据 && typeof 角色数据 === 'object') ? 角色数据 : 新角色数据('');
    if (!r.人设 || typeof r.人设 !== 'object') r.人设 = 规范人设({});
    if (!解 || typeof 解 !== 'object') return r;
    var 源 = (解.人设 && typeof 解.人设 === 'object') ? 解.人设 : 解;
    人设字段们.forEach(function (f) {
      /* 作者已经写的保留 —— AI 只补空着的项 */
      if (String(r.人设[f[0]] == null ? '' : r.人设[f[0]]).trim()) return;
      var v = 源[f[0]];
      if (v == null || !String(v).trim()) return;
      r.人设[f[0]] = String(v).trim();
    });
    if (!String(r.性格 || '').trim() && String(r.人设.性格 || '').trim()) r.性格 = r.人设.性格;
    return r;
  }
  function AI生成人设(角色, 角色数据, 完成) {
    完成 = 完成 || function () {};
    var 提示 = 人设AI提示词(角色, 角色数据 || {}, (草稿 ? 规范日常(草稿.日常) : 读数据().日常).标签库);
    try {
      if (typeof fetch !== 'function') { 完成('这个环境没有 fetch，调不了 AI', null); return }
      fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 提示: 提示, 温度: 0.6, 任务: '详细人设' })
      }).then(function (r) {
        return r.json().then(function (d) { return { 码: r.status, 体: d } }).catch(function () { return { 码: r.status, 体: null } });
      }).then(function (w) {
        var d = w.体;
        if (!d || d.ok !== true) {
          var 因 = d ? (d.人话 || d.message || d.error || ('HTTP ' + w.码)) : ('HTTP ' + w.码);
          throw new Error(String(因));
        }
        var 人 = 解人设AI结果(d.文本);
        if (!人) throw new Error('模型没按 JSON 返回人设（可以再点一次，或手写几项）');
        完成(null, 人);
      }).catch(function (e) { 完成(String((e && e.message) || e), null) });
    } catch (e) { 完成(String((e && e.message) || e), null) }
  }

  function AI生成(角色, 角色数据, 完成) {
    完成 = 完成 || function () {};
    var 提示 = AI提示词(角色, 角色数据 || {}, (草稿 ? 规范日常(草稿.日常) : 读数据().日常).标签库);
    try {
      if (typeof fetch !== 'function') { 完成('这个环境没有 fetch，调不了 AI', null); return }
      fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 提示: 提示, 温度: 0.75, 任务: '人物好感设定' })
      }).then(function (r) {
        return r.json().then(function (d) { return { 码: r.status, 体: d } }).catch(function () { return { 码: r.status, 体: null } });
      }).then(function (w) {
        var d = w.体;
        if (!d || d.ok !== true) {
          var 因 = d ? (d.人话 || d.message || d.error || ('HTTP ' + w.码)) : ('HTTP ' + w.码);
          throw new Error(String(因));
        }
        var 阶 = 解AI结果(d.文本, 规范角色数据(角色, 角色数据).标签);
        if (!阶) throw new Error('模型没按 JSON 格式返回阶段（可以再点一次，或手写几档）');
        var 标 = 解AI标签(d.文本);
        完成(null, 阶, 标);
      }).catch(function (e) { 完成(String((e && e.message) || e), null) });
    } catch (e) { 完成(String((e && e.message) || e), null) }
  }

  /* ============================================================
     对话框（自绘 · portal 到 body · 同时只允许一个 —— 不许叠窗）
     ============================================================ */
  var 草稿 = null;
  /* 详细人设 <details> 的展开状态：按角色名记住 —— 点「＋自定义条目 / 从人物词条导入」后
     会重画整个对话框，不记住的话整块会「啪」地收起来，看着像点了没反应（用户实测）。 */
  var 人设开 = {};
  var 界面 = { 盒: null, 忙: '', 提示: '', 开过: 0, 新角色: null, 聚焦: '', 页签: '人物', 新标签: '', 单NPC: '' };
  /* 「↩ 撤销上一次保存」：每次保存前留一份结构化数据，撤销 = 把它放回对话框草稿，
     再由作者点保存写回（不做静默回滚 —— 免得作者以为保存没生效）。 */
  var 上次保存前 = null;

  function 关本框() {
    /* **嵌入模式不能 removeChild**（2026-10-24）：那块 div 是「日常模组」页的，
       删掉页面就少一块，而且再重画也不会长回来。只清引用、清忙标记。 */
    if (!界面.嵌入) {
      try { if (界面.盒 && 界面.盒.parentNode) 界面.盒.parentNode.removeChild(界面.盒) } catch (e) {}
    }
    界面.盒 = null;
    界面.忙 = '';
  }

  /* 内嵌取消/关闭专用：保留活动盒和嵌入引用，回滚到最近已保存草稿后只重画当前面板。 */
  function 内嵌取消还原() {
    if (!界面.嵌入) { 关本框(); return }
    草稿 = 读数据();
    界面.忙 = '';
    界面.提示 = '';
    画();
  }

  /* ============================================================
     **嵌入模式**（2026-10-24 合并）
     ------------------------------------------------------------
     用户：「两者全部合并到日常界面，要求和之前一样。然后确定所有功能都合并后，
           就删掉思维导图哪个页面的。」
     所以这一套 UI（人物 / 标签 / 日常印象）要能**就地长在别的页面里**，
     而不是只能弹窗。做法：把 `界面.盒` 指向页面给的那块 div，
     `画()` 照旧往里写 innerHTML，只是不加 `st-dlg` 那个浮层类。
     `回画` 是页面自己的重画函数 —— 保存成功、取消、关窗之后调它一次，
     让外面那层（标题上的红黄计数之类）也跟着更新。
     ============================================================ */
  function 嵌入(盒, 回画) {
    if (!盒) return false;
    界面.嵌入 = { 盒: 盒, 回画: (typeof 回画 === 'function') ? 回画 : null };
    界面.盒 = 盒;
    if (!草稿) 草稿 = 读数据();
    界面.提示 = '';
    界面.忙 = '';
    画();
    /* **阶段表自己读，别让作者去别的页「点一下」**（2026-10-24 用户：
       「美化顶部的什么东西要改？在哪？干什么的？有必要吗？」）。
       原来只有弹窗模式会读，嵌入模式不读 —— 于是刚打开这一页永远少一张表，
       得刷新 / 去美化页绕一圈才出现。现在这里补一次，读到就重画。 */
    if (!阶段表().length) {
      界面.提示 = '正在读取阶段表（多少分算哪一档）…';
      画();
      载入阶段表(function (ok) {
        if (!界面.盒) return;
        界面.提示 = ok ? '' : '阶段表还没读到 —— 点上面的「↻ 重新读取」再试一次。';
        if (ok && 草稿) {
          Object.keys(草稿.角色 || {}).forEach(function (名) { 草稿.角色[名] = 规范角色数据(名, 草稿.角色[名]) });
        }
        画();
      });
    }
    return true;
  }

  /** 页面卸载 / 整页重画之前调一次，避免 界面.盒 指着一块已经不存在的 DOM */
  function 收嵌入() { if (!界面.嵌入) return; 界面.嵌入 = null; 界面.盒 = null }
  function 当前盒() { return 界面.盒 }

  function 打开() {
    try {
      if (!是g卡()) { 说('「人物好感设定」只对 galgame 卡生效（普通卡不显示、不生成）'); return null }
      关本框();
      /* **弹窗模式要先把嵌入清掉**（2026-10-24）：不清的话 `画()` 还以为在嵌入，
         就不给 `st-dlg` 浮层类、也不 appendChild —— 打开后什么都看不见。 */
      界面.嵌入 = null;
      /* 不许叠窗：先把导图页那几个自绘框关掉（用的是 storymap-linked 的 关掉(id)） */
      ['st-dlg', 'st-time-dlg', 'rs-dlg'].forEach(function (id) {
        try { if (typeof 关掉 === 'function') 关掉(id) } catch (e) {}
        try { var d = document.getElementById(id); if (d && d.parentNode) d.parentNode.removeChild(d) } catch (e2) {}
      });
      if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return null;
      草稿 = 读数据();
      if (!Object.keys(草稿.角色).length) {
        var 先 = 角色清单();
        if (先.length) 草稿.角色[先[0]] = 新角色数据(先[0]);
      }
      界面.提示 = '';
      界面.忙 = '';
      界面.页签 = '人物';
      界面.新标签 = '';
      界面.单NPC = '';
      界面.盒 = document.createElement('div');
      界面.盒.id = 'rs-dlg';
      界面.盒.className = 'st-dlg';
      界面.盒.setAttribute('data-rs-dlg', '1');
      界面.开过++;
      if (!阶段表().length) {
        /* 阶段表还没载入：先画出来（带提示），读到后重画 */
        界面.提示 = '正在读数值生成物（prototype/数值常量.json）…';
        画();
        载入阶段表(function (ok) {
          if (!界面.盒) return;
          /* 阶段表读回来之后要**重新规范草稿**：打开时表还是空的，草稿里角色的「阶段」数组是空壳；
             不补的话下面 6 个档块是画出来了，但输入框只写到数组外（改了没反应）。 */
          if (ok && 草稿) {
            Object.keys(草稿.角色 || {}).forEach(function (名) { 草稿.角色[名] = 规范角色数据(名, 草稿.角色[名]) });
            if (!Object.keys(草稿.角色 || {}).length) {
              var 先 = 角色清单();
              if (先.length) 草稿.角色[先[0]] = 新角色数据(先[0]);
            }
          }
          界面.提示 = ok ? '' : '读不到数值生成物 — 先去「美化」页把生成物载入，或检查 prototype/数值常量.json；没有阶段表就没法判定当前阶段。';
          画();
        });
      } else {
        画();
      }
      return 界面.盒;
    } catch (e) { 说('打开失败：' + ((e && e.message) || e)); return null }
  }

  function 画() {
    if (!界面.盒) return;
    /* **重画前先记住页面滚到哪**（2026-10-24 用户：「点了为什么自动弹到上面」）：
       这一块是嵌在「日常模组」页里的，重画只换它自己那一段，但内容高度变了以后
       浏览器会把滚动位置夹到能显示的地方 —— 看起来就是「一跳就回到上面」。
       重画完再放回去；放不回去（内容变短）就夹到最底。 */
    var 旧滚 = 0;
    try { 旧滚 = (typeof window !== 'undefined' && (window.scrollY || window.pageYOffset)) || 0 } catch (e0) {}
    var 要聚焦 = String(界面.聚焦 || '');
    界面.聚焦 = '';
    try {
      var 嵌 = !!界面.嵌入;
      界面.盒.className = 嵌 ? 'rs-embed' : 'st-dlg';
      界面.盒.innerHTML = 画对话框(草稿 || 读数据());
      if (!嵌 && !界面.盒.parentNode) document.body.appendChild(界面.盒);
      if (界面.页签 === '日常') setTimeout(function () { try { 画日常预览() } catch (e) {} }, 80);
      if (要聚焦) {
        try {
          var 焦点 = document.querySelector('[data-rs-card="' + 要聚焦 + '"] .rs-meta input');
          if (焦点 && 焦点.focus) 焦点.focus();
        } catch (eF) {}
      }
      if (旧滚) { try { window.scrollTo(window.scrollX || 0, 旧滚) } catch (e3) {} }
    } catch (e) { try { 界面.提示 = '对话框没画出来：' + ((e && e.message) || e) } catch (e2) {} }
  }

  function 情境编辑字段(表) {
    var 图节点 = 当前图()?.节点;
    var 节点 = (Array.isArray(图节点) ? 图节点 : []).filter(function (n) { return n?.id }).map(function (n) {
      return [String(n.id), 净名(n.标题) || String(n.id)];
    });
    var 变量 = typeof VARS !== 'undefined' ? VARS : null;
    var 旗标 = (Array.isArray(变量?.variables) ? 变量.variables : []).filter(function (v) {
      return v?.enabled !== false && v?.type === 'boolean' && 净名(v.title);
    }).map(function (v) {
      var 路 = typeof authorVariablePath === 'function' ? authorVariablePath(净名(v.title), v.objectId, 变量.objects, '.')
        : (v.objectId ? '' : 净名(v.title));
      return [路, 路];
    });
    return [
      { k: '节点ID列表', 标题: '适用节点', 选项: 节点 },
      { k: '表现阶段', 标题: '有效表现阶段', 选项: 档名们(表).map(function (名) { return [名, 名] }),
        说明: '关闭「心墙压表现深度」时，含阶段条件的提示保留，开启后生效。' },
      { k: '事实旗标', 标题: '所需事实旗标', 选项: 旗标 }
    ];
  }
  function 情境输入名单(值) {
    return (Array.isArray(值) ? 值 : String(值 == null ? '' : 值).split(/[、,，]/))
      .map(function (x) { return 净名(x) }).filter(Boolean);
  }
  function 情境行摘要(条, 字段们) {
    return 字段们.map(function (字段) {
      var 名们 = 情境输入名单(条[字段.k]);
      var 摘要 = 名们.slice(0, 2).map(function (值) {
        return 字段.选项.find(function (项) { return 项[0] === 值 })?.[1] || 值;
      }).join('、');
      return 摘要 && (字段.标题 + ' ' + 摘要 + (名们.length > 2 ? ' 等 ' + 名们.length + ' 项' : ''));
    }).filter(Boolean).join(' · ') || '未填写条件';
  }
  function 画角色卡(名, r, 表) {
    /* 自定义条目要按「原样」画：规范人设会把空行过滤掉，刚点「＋自定义条目」的空白行就看不见了 */
    var 原始自定 = (r && r.人设 && Array.isArray(r.人设.自定义)) ? r.人设.自定义 : [];
    var 原始情境 = Array.isArray(r?.情境提示) ? r.情境提示 : [];
    r = 规范角色数据(名, r);
    var 行 = [];
    行.push('<div class="rs-card" data-rs-card="' + 逃(名) + '">');
    行.push('  <div class="rs-card-h"><b class="rs-name">' + 逃(名) + '</b>');
    /* NPC 下拉：来源 = 变量表里的 好感度_/关系_ + 本卡角色条目 + 已有结构数据 */
    var 全 = 角色清单();
    if (全.indexOf(名) < 0) 全 = 全.concat([名]);
    行.push('    <select class="rs-sel" data-rs-rename="1" data-rs-card="' + 逃(名) + '" title="换这位 NPC（来源：变量表的 好感度_/关系_、本卡人物词条）">' +
      全.map(function (x) { return '<option value="' + 逃(x) + '"' + (x === 名 ? ' selected' : '') + '>' + 逃(x) + '</option>' }).join('') + '</select>');
    行.push('    <button class="rbtn tiny ghost" data-rs-act="ai-one" data-rs-card="' + 逃(名) + '"' + (界面.忙 ? ' disabled' : '') + ' title="按阶段表 + 这位的性格/优缺点/爱好，让 AI 写六档表现（写好还能改）">' +
      (界面.忙 === 名 ? '⏳ 正在生成…' : '✨ AI 生成这一位') + '</button>');
    var 人物素材ID = 解析人名词条(名, r).条?.id;
    if (人物素材ID) 行.push('    <button type="button" class="rbtn tiny ghost" data-sk-character-pack="' + 逃(人物素材ID) + '">人物素材包</button>');
    行.push('    <button class="rbtn tiny ghost" data-rs-act="del-card" data-rs-card="' + 逃(名) + '" title="只从这份阶段表现里删掉这位（保存后才写回卡；不删角色词条和变量）">删掉这一位</button>');
    行.push('  </div>');
    行.push('  <div class="rs-bindnote">选中的角色 = 绑定：与本卡 好感度_<角色> / 关系_<角色> / 人物词条同名，后面所有注入都按它取。</div>');
    /* 给 AI 的补充资料：三个可选框，填得越多 AI 写得越像这个人 */
    行.push('  <div class="rs-meta">');
    [['性格', '大致性格'], ['优缺点', '优缺点'], ['爱好', '爱好']].forEach(function (f) {
      var v = String(r[f[0]] == null ? '' : r[f[0]]);
      行.push('    <label class="rs-f"><span>' + f[1] + '</span><input class="rs-in" data-rs-card="' + 逃(名) + '" data-rs-meta="' + f[0] + '" value="' + 逃(v) + '" placeholder="' + (f[0] === '性格' ? '例如：嘴硬心软、怕生但熟了很粘人' : (f[0] === '优缺点' ? '例如：细心、会照顾人；缺点是犹豫、爱脑补' : '例如：收集旧唱片、雨天散步、甜食')) + '"></label>');
    });
    行.push('  </div>');
    /* ---------- 场合与人物演出（情境提示；仅渲染，事件后续统一接管） ---------- */
    (function () {
      var 情境 = 原始情境;
      var 条件字段 = 情境编辑字段(表);
      行.push('  <details class="rs-persona rs-context-editor" data-rs-card="' + 逃(名) + '">' +
        '<summary><strong>✦ 场合与人物演出</strong><span>按场景补充人物反应（' + 情境.length + ' 条）</span></summary>');
      行.push('    <div class="rs-f" role="note"><span>为本角色填写条件式演出提示。至少选一类条件。选中的节点任一命中、阶段任一命中，旗标必须全部为真。填写的各类条件同时满足时，提示才供本轮演出 AI 参考。</span></div>');
      行.push('    <div class="rs-f"><button type="button" class="rbtn tiny ghost" data-rs-act="context-add" data-rs-card="' + 逃(名) + '" aria-label="为' + 逃(名) + '新增场合与人物演出">＋ 新增场合演出</button></div>');
      for (var i = 0; i < 情境.length; i++) {
        var 原条 = 情境[i];
        var 条 = 原条 && typeof 原条 === 'object' && !Array.isArray(原条) ? 原条 : { 提示: 原条 };
        行.push('    <details class="rs-persona rs-context-item" aria-label="第 ' + (i + 1) + ' 条场合与人物演出">');
        行.push('      <summary><strong>第 ' + (i + 1) + ' 条</strong> · <span data-rs-context-summary>' + 逃(情境行摘要(条, 条件字段)) + '</span></summary>');
        条件字段.forEach(function (字段) {
          var 绑定 = ' data-rs-card="' + 逃(名) + '" data-rs-context-i="' + i + '"';
          var 可选们 = 字段.选项.filter(function (项) {
            return 项[0] && 项[0].length <= 情境条件字数 && !/[、,，]/.test(项[0]);
          });
          行.push('      <label class="rs-f"><span>添加' + 字段.标题 + '</span><select class="rs-in" data-rs-context-pick="' + 字段.k + '"' + 绑定 +
            (可选们.length ? '' : ' disabled') + '><option value="">' + (可选们.length ? '从本卡选择' : '本卡暂无可选项') + '</option>' +
            可选们.map(function (项) { return '<option value="' + 逃(项[0]) + '">' + 逃(项[1] === 项[0] ? 项[0] : 项[1] + '（' + 项[0] + '）') + '</option>'; }).join('') + '</select></label>');
          行.push('      <label class="rs-f"><span>已选' + 字段.标题 + '（可手输和删除，多项用顿号分隔）</span>' +
            '<input type="text" class="rs-in" value="' + 逃(情境输入名单(条[字段.k]).join('、')) + '" data-rs-context-k="' + 字段.k + '"' + 绑定 + '>' +
            (字段.说明 ? '<small class="rs-subnote">' + 字段.说明 + '</small>' : '') + '</label>');
        });
        行.push('      <label class="rs-f"><span>人物演出正文（500字内）</span>' +
          '<textarea class="rs-in" rows="4" maxlength="500" aria-label="第 ' + (i + 1) + ' 条人物演出正文，最多500字" data-rs-card="' + 逃(名) + '" data-rs-context-k="提示" data-rs-context-i="' + i + '">' + 逃(String(条.提示 ?? '')) + '</textarea></label>');
        行.push('      <button type="button" class="rbtn tiny ghost" data-rs-act="context-del" data-rs-card="' + 逃(名) + '" data-rs-context-i="' + i + '" aria-label="删除第 ' + (i + 1) + ' 条场合演出">删除此条</button>');
        行.push('    </details>');
      }
      行.push('  </details>');
    })();
    /* ---------- 详细人设（选填；导出/导入透传） ---------- */
    var 人 = 规范人设(r.人设);
    行.push('  <details class="rs-persona" data-rs-persona="' + 逃(名) + '"' + (人设开[名] ? ' open' : '') + '>');
    行.push('    <summary>📋 详细人设（选填 —— 年龄设定 / 外貌 / 性格 / 说话风格 / 喜好 / 忌讳 / 背景经历 / 秘密 / 互动边界）' +
      (typeof 问 === 'function' ? 问('作用：公开字段同步到人物词条。背景、秘密与自定义字段保留给作者；受控演出在对应事件安排。' + C0 +
        '怎么用：只在这里填；保存自动更新那一段；不要手改小节（改了会被覆盖，体检会提示）。' + C0 +
        '在哪看：设定库 → 搜角色名 → 打开该角色人物词条 → 正文末尾「## 详细人设（自动生成）」。' + C0 +
        '完整人设在此编辑。可公开长文可以写进人物词条正文，私下情节留在有程序门槛的事件正文。') : '') + '</summary>');
        行.push('    <div class="rs-persona-note">保存只把公开内容写入人物词条的「详细人设（自动生成）」小节。私下内容可在这里继续编辑。</div>');
    行.push('    <div class="rs-persona-grid">');
    人设字段们.forEach(function (f) {
      var 占 = f[0] === '年龄设定' ? '例如：虚构年龄 20（仅记录）' :
        (f[0] === '外貌' ? '例如：黑长发、总穿深色外套、个子不高' :
          (f[0] === '说话风格' ? '例如：句子短、爱用反问、紧张时会结巴' :
            (f[0] === '互动边界' ? '可接受：…… ／ 拒绝：……' : '')));
      行.push('      <label class="rs-f"><span>' + 逃(f[1]) + '</span><textarea class="rs-in rs-in-ta" rows="2" data-rs-card="' + 逃(名) + '" data-rs-persona-k="' + 逃(f[0]) + '" placeholder="' + 占 + '">' + 逃(人[f[0]]) + '</textarea></label>');
    });
    行.push('    </div>');
    /* 九项之外的自定义条目（作者自由发挥；只进人物词条受控小节，工具不管内容） */
    var 自定 = 原始自定.map(function (c) {
      c = (c && typeof c === 'object') ? c : { 名: String(c == null ? '' : c) };
      return { 名: String(c.名 == null ? '' : c.名), 内容: String(c.内容 == null ? '' : c.内容) };
    });
    行.push('    <div class="rs-custom">');
    行.push('      <div class="rs-custom-h"><b>＋ 自定义条目</b><span>九项放不下的补充设定（纯文本 ≤500 字）；保存后进人物词条「## 自定义设定」小节</span></div>');
    自定.forEach(function (c, ci) {
      行.push('      <div class="rs-custom-row" data-rs-custom="' + ci + '">');
      行.push('        <input class="rs-in rs-custom-name" data-rs-card="' + 逃(名) + '" data-rs-custom-k="名" data-rs-custom-i="' + ci + '" value="' + 逃(c.名) + '" placeholder="名字（如：宠物 / 家世）">');
      行.push('        <textarea class="rs-in rs-in-ta" rows="2" maxlength="' + 自定义内容上限 + '" data-rs-card="' + 逃(名) + '" data-rs-custom-k="内容" data-rs-custom-i="' + ci + '" placeholder="内容（纯文本，≤' + 自定义内容上限 + ' 字）">' + 逃(c.内容) + '</textarea>');
      行.push('        <button class="rbtn tiny ghost" data-rs-act="custom-del" data-rs-card="' + 逃(名) + '" data-rs-custom-i="' + ci + '" title="删掉这条自定义条目（保存后小节里也会去掉）">删除</button>');
      行.push('      </div>');
    });
    行.push('      <button class="rbtn tiny ghost" data-rs-act="custom-add" data-rs-card="' + 逃(名) + '" title="在详细人设里加一条自定义设定（名字 + 内容，内容最多 500 字）">＋ 自定义条目</button>');
    行.push('    </div>');
    行.push('    <div class="rs-persona-acts"><button class="rbtn tiny ghost" data-rs-act="ai-persona" data-rs-card="' + 逃(名) + '"' +
      (界面.忙 ? ' disabled' : '') + ' title="按大致性格 / 优缺点 / 爱好，让 AI 补详细人设（写好还能改；作者已写的保留）">' +
      (界面.忙 === 名 ? '⏳ 正在补人设…' : '✨ AI 补详细人设') + '</button></div>');
    行.push('  </details>');
    if (!表.length) {
      行.push('  <div class="st-dlg-warn"><b>还差一张「阶段表」</b>（写着五档各从多少分起算：' +
        '顺眼 20 / 心动 150 / 倾心 250 / 执念 330）—— 没有它就没法判断这一位现在到哪一档。' +
        '它是数值模型生成的 <code>prototype/数值常量.json</code>，这一页只读、不改。' +
        '<br><button class="rbtn tiny" data-rs-act="stage-reload" title="再读一次 prototype/数值常量.json（数值模型生成的门槛表）">↻ 重新读取阶段表</button>' +
        '</div>');
    } else {
      行.push('  <div class="rs-subnote">没必要真做 12 档：六档里想拆几个就拆几个（6~12 任意），拆出来的子档空着也没关系 —— 运行时空的那一档只注入「（还没写）」。</div>');
      行.push('  <div class="rs-stage-grid">');
      表.forEach(function (s, i) {
        var 档 = r.阶段.filter(function (x) { return String(x.名) === String(s.名) })[0] || 空档(s.名);
        var 拆 = 子档开(档);
        行.push('    <div class="rs-stage' + (拆 ? ' rs-stage-split' : '') + '">');
        行.push('      <div class="rs-stage-h"><b>' + 逃(s.名) + '</b><i>' + 逃(区间文(s)) + '</i>' +
          '<label class="rs-split" title="把这一档按中点拆成两个表现子档（如 交好 21~35 / 36~50）；区间由程序生成，你只填表现"><input type="checkbox" data-rs-split="1" data-rs-card="' + 逃(名) + '" data-rs-stage="' + i + '"' + (拆 ? ' checked' : '') + '>拆成两个表现子档</label></div>');
        字段们().forEach(function (f) {
          var v = String(档[f[0]] == null ? '' : 档[f[0]]);
          var 占 = 拆 ? '（拆了子档后这一栏只当摘要）' : (f[0] === '行为' ? '每档 1–2 个态度短语' : '选填，旧作品可继续使用');
          行.push('      <label class="rs-f"><span>' + f[1] + '</span><textarea class="rs-in rs-in-ta" rows="2" data-rs-card="' + 逃(名) + '" data-rs-stage="' + i + '" data-rs-k="' + f[0] + '" placeholder="' + 占 + '">' + 逃(v) + '</textarea></label>');
        });
        var 原签们 = (Array.isArray(r.标签) ? r.标签 : []).map(function (x) {
          return String(x == null ? '' : x).trim();
        }).filter(function (x, xi, a) { return x && a.indexOf(x) === xi });
        if (原签们.length) {
          var 变化 = 档.性格变化 && typeof 档.性格变化 === 'object' && !Array.isArray(档.性格变化) ? 档.性格变化 : {};
          行.push('      <div class="rs-subnote">性格变化（选填）：按原性格标签写短句，不复述标签；单句 ≤48 字，留空删除。</div>');
          原签们.forEach(function (原签) {
            var 短句 = Object.prototype.hasOwnProperty.call(变化, 原签) ? String(变化[原签] == null ? '' : 变化[原签]) : '';
            行.push('      <label class="rs-f"><span>原性格「' + 逃(原签) + '」的变化</span><input class="rs-in" maxlength="48" data-rs-card="' + 逃(名) + '" data-rs-stage="' + i + '" data-rs-k="性格变化" data-rs-trait="' + 逃(原签) + '" value="' + 逃(短句) + '" placeholder="选填：这一阶段的变化（≤48 字）"></label>');
          });
        }
        if (拆 && 档.子档) {
          档.子档.档们.forEach(function (子, j) {
            行.push('      <div class="rs-substage"><div class="rs-stage-h"><b>' + 逃(子.名) + '</b><i>' + 逃(区间文(子)) + '</i><span class="rs-subtag">子档 ' + (j + 1) + '/2</span></div>');
            字段们().forEach(function (f) {
              var v = String(子[f[0]] == null ? '' : 子[f[0]]);
              行.push('        <label class="rs-f"><span>' + f[1] + '</span><textarea class="rs-in rs-in-ta" rows="2" data-rs-card="' + 逃(名) + '" data-rs-stage="' + i + '" data-rs-sub="' + j + '" data-rs-k="' + f[0] + '" placeholder="（子档可以空着）">' + 逃(v) + '</textarea></label>');
            });
            行.push('      </div>');
          });
        }
        行.push('    </div>');
      });
      行.push('  </div>');
    }
    行.push('</div>');
    return 行.join(C0);
  }


  /* ============================================================
     「💗 人物与关系」三页签渲染（2026-10-20）
     👤 人物 / 🏷 标签 / 💞 日常印象
     ============================================================ */
  var 日常属性色 = ['#e8a0b4', '#f0c98a', '#a9c9a0', '#9db8dd', '#c3a4dd', '#e0b48a'];
  function 日常色(i) { return 日常属性色[i % 日常属性色.length] }
  /* ============================================================
     画人物页：NPC 卡列表（六档 / 详细人设 / 新建 / 删除 / 一键生成）
     ------------------------------------------------------------
     2026-10-24 从 `画对话框` 里抽出来 —— 对话框和「日常模组」页**共用这一份**。
     抽出来不是为了好看：两份实现必然走散（改了一边另一边还是旧的），
     这个项目已经栽过好几次。
     ============================================================ */
  function 画人物页(数据, 表) {
    数据 = 数据 || { 角色: {} };
    表 = 表 || 阶段表();
    var 名们 = Object.keys(数据.角色 || {});
    var 行 = [];
    /* 阶段表六档：只展示，不让改 —— 门槛是数值模型的生成物，唯一真源 */
    if (表.length) {
      行.push('<div class="rs-tip">阶段表（' + 逃(范围文(表)) + '）' + 问号('难度 / 门槛来自 galgame前端项目/数值模型.mjs，经 生成数值常量.mjs 产出 prototype/数值常量.json —— 这里只显示、不让改，免得和数值模型两处口径打架。要改门槛请改数值模型后重新生成。') + '</div>');
      行.push('<div class="rs-stages">' + 表.map(function (s) {
        return '<span class="rs-stage-pill"><b>' + 逃(s.名) + '</b><i>' + 逃(区间文(s)) + '</i></span>';
      }).join('') + '</div>');
    } else {
      行.push('<div class="st-dlg-warn"><b>还差一张「阶段表」。</b>' +
        '它写着五档各从多少分起算（例：<b>顺眼 20 / 心动 150 / 倾心 250 / 执念 330</b>）—— ' +
        '没有它，程序不知道每个人现在到哪一档，下面这些档位也就没法填。<br>' +
        '<b>它在哪：</b>不是这一页配的，是数值模型生成的 <code>prototype/数值常量.json</code>；' +
        '这一页只读它、不改它（改门槛要改数值模型再重新生成）。<br>' +
        '<b>怎么修：</b>点下面「↻ 重新读取阶段表」；还是读不到，就是那个文件缺了或坏了 —' +
        ' 那不是你的操作问题，找制作者补文件。' +
        '<br><button class="rbtn tiny" data-rs-act="stage-reload" title="再读一次 prototype/数值常量.json（数值模型生成的门槛表）">↻ 重新读取阶段表</button>' +
        '</div>');
    }
    /* 心墙压档：galgame 默认开。关掉只是退回旧写法，不删任何数据。 */
    行.push('<label class="st-dlg-ck"><input type="checkbox" data-rs-wall="1"' + (数据.心墙压档 !== false ? ' checked' : '') + '> ' +
      '<b>心墙压「表现深度」</b>（专业名词：心墙压档 · galgame 默认开启）' +
      '<span class="rs-daily-hint"><b>心墙</b> = 这个人愿意让你看到多深（0~100，初值 100 = 谁也不信）。<br>' +
      '· <b>好感度</b> 决定「关系」：敌 / 陌 / 友 / 密 —— 他怎么看你。<br>' +
      '· <b>心墙</b> 决定「演到多深」：肯不肯表现出来。<br>' +
      '· 例：好感 90 但心墙 95 → 只演到「交好」，还会写「防备 / 生分」。<br>' +
      '· 怎么降：靠剧情事件（小 −2 / 大 −10 / 里程碑 −20），**不是靠送礼**。<br>' +
      '· 关掉会怎样：每轮提示退回老写法（表现只按好感算），<b>不删任何数据</b>。' +
      '</span></label>');
    var 名们 = Object.keys(数据.角色 || {});
    /* 顶部：＋ 新建角色（角色下拉 / 角色卡列表上方） */
    行.push('<div class="rs-newrow">');
    行.push('  <button class="rbtn tiny ghost" data-rs-act="import-persona" ' +
      'title="把本卡人物词条里已经写过的「性格 / 喜好 / 说话方式」读出来，自动填进详细人设的空格；已经填过的字段不动。">' +
      '⬇ 从人物词条导入人设</button>');
    if (!界面.新角色) {
      行.push('  <button class="rbtn" data-rs-act="new-role" ' +
        'title="新建一位角色：程序顺手建好好感度 / 关系两个变量、一条人物词条（格式自动写好）和六档空数据。你只填名字和介绍。">' +
        '＋ 新建角色</button>');
      行.push('  <span class="rs-bindnote-inline">名字只能中文 / 字母 / 数字 / 下划线；撞名会直接切过去，不重复建。' +
        '<b>格式由程序写好，不用你加。</b></span>');
    } else {
      var 新 = 界面.新角色;
      行.push('  <div class="rs-newrole">');
      行.push('    <div class="rs-newrole-h"><b>＋ 新建角色</b>' +
        '<span>这里是<b>完整的人物创建</b>：填名字 → 写一句介绍 → 想细说就展开九项。' +
        '确定后程序自动建 好感度_ / 关系_ 变量、一条人物词条和六档空数据。</span></div>');
      /* **格式自动写**（用户 2026-10-24）：
         「制作者在这里填空，完成后，格式要程序自动设置好。并说明这里的格式是自动设置过的，
           不需要手动添加格式。」 */
      行.push('    <div class="rs-newrole-fmt">✓ <b>格式是程序自动写好的</b>：词条标题、别名、九项小节、' +
        '六档数据的标记都由程序生成 —— <b>你只填空，不用手动加任何格式</b>（也不用管 Markdown）。</div>');
      行.push('    <label class="rs-f"><span>角色名（必填）</span><input class="rs-in" data-rs-new-k="名" value="' + 逃(新.名 || '') + '" placeholder="如：林玥（中文 / 字母 / 数字 / 下划线）" maxlength="40"></label>');
      行.push('    <label class="rs-f"><span>别名 / 关键词（可选，顿号或逗号分隔）</span><input class="rs-in" data-rs-new-k="别名" value="' + 逃(新.别名 || '') + '" placeholder="如：阿玥、茶棚姑娘（玩家说到这些词，AI 就会想起他）"></label>');
      行.push('    <label class="rs-f"><span>一句话介绍（可选 · 会在人物词条开头出现）</span>' +
        '<textarea class="rs-in rs-in-ta" rows="2" data-rs-new-k="介绍" placeholder="例：茶棚里煮茶的姑娘，嘴甜，记性好，谁都认识">' + 逃(新.介绍 || '') + '</textarea></label>');
      /* 九项：默认收起 —— 小白只填名字也能建；想细写再展开 */
      行.push('    <details class="rs-newrole-more" data-rs-new-more="1"' + (新.展开 ? ' open' : '') + '>' +
        '<summary>详细人设（选填 · 九项，写多少算多少）</summary>');
      ['年龄设定', '外貌', '性格', '说话风格', '喜好', '忌讳', '背景经历', '秘密', '互动边界'].forEach(function (k) {
        var v = (新.人设 && 新.人设[k]) ? 新.人设[k] : '';
        行.push('      <label class="rs-f"><span>' + 逃(k) + '</span>' +
          '<textarea class="rs-in rs-in-ta" rows="2" data-rs-new-k="人设.' + 逃(k) + '" placeholder="' +
          逃(k === '互动边界' ? '能接受什么 / 拒绝什么' : (k === '秘密' ? '不轻易说的事（AI 知道，但不会主动抖出来）' : '')) +
          '">' + 逃(v) + '</textarea></label>');
      });
      行.push('    </details>');
      if (新.错) 行.push('    <div class="rs-newrole-err">' + 逃(新.错) + '</div>');
      行.push('    <div class="rs-newrole-acts"><button class="rbtn" data-rs-act="new-role-ok" title="按上面填的名字/别名/介绍/九项建人物：变量、人物词条（格式自动写好）、六档空数据">✓ 确定新建</button><button class="rbtn tiny ghost" data-rs-act="new-role-cancel" title="关掉这个新建表单，什么都不建">取消</button></div>');
      行.push('  </div>');
    }
    行.push('</div>');
    /* ============================================================
       **主角不在这里改**（2026-10-24 合并）
       ------------------------------------------------------------
       以前这一页有自己的「🧍 主角」三个框 —— 和「日常模组 → 一、主角」
       是**同一份数据的第三份入口**（第三份 = 改完这边被那边覆盖）。
       现在只留一处：日常模组 → 一、主角（玩家）。这里只放一行指路。
       ============================================================ */
    行.push('<div class="rs-note">主角（玩家）在 <b>日常模组 → 一、主角</b> 里改 —— 名字 / 身份 / 性别 / 设定 / 六维属性 / 玩家可选标签都在那一块。</div>');
    行.push('<div class="rs-cards">');
    if (!名们.length) {
      行.push('<div class="rs-empty">还没有 NPC 卡 —— 点下面「＋ 加一位角色」，或先在变量页建 好感度_<角色> / 本卡人物词条（会自动出现在这里）。</div>');
    }
    名们.forEach(function (名) { 行.push(画角色卡(名, 数据.角色[名], 表)) });
    行.push('</div>');
    行.push('<div class="rs-add"><button class="rbtn tiny ghost" data-rs-act="add-card" title="从本卡已有的人物里再加一位到这份关系表（不是新建词条）">＋ 加一位角色</button>' +
      '<button class="rbtn tiny ghost" data-rs-act="ai-all" title="按每个人的性格/优缺点/爱好，让 AI 把六档表现一次全写出来（写好还能改）"' + (界面.忙 ? ' disabled' : '') + '>' + (界面.忙 === '全' ? '⏳ 正在全部生成…' : '✨ 一键全生成') + '</button></div>');
    return 行.join(C0);
  }

  function 画页签条(页) {
    /* ============================================================
       **「📇 三要素」这一页 2026-11-01 整块删了，别再当它还在**
       ------------------------------------------------------------
       2026-10-24 先撤了页签（用户：「三要素到底是干什么的？完全莫名其妙。
       是新建人物吗？如果是直接删掉。」），2026-11-01 作者拍板连数据层一起删。
       为什么删得掉：三段**每一段都和已有功能重复**，而且它一个字节的数据都没产生过 ——
       index.html 里从来没有 `#3s-预览` 这个容器，页签永远是空的，
       于是 `战斗进卡` 里那段 `if (!名) return` 一直全部跳过。
         · 玩家  → 日常模组 → 一、主角（名字 / 身份 / 设定）
         · 角色  → 人物页 → 详细人设（九项，本来就和这里同一套字段）
         · 世界  → 设定库「概念词条」/ 造世界
       同一份东西三处填，正是作者最容易被绕晕的地方。别再给它加第四个入口。
       ============================================================ */
    var 们 = [['人物', '👤', '人物', '六档关系表现 / 详细人设 / 新建与删除角色'],
      ['标签', '🏷', '标签', '标签库 / 每个人物的标签 / 契合冲突'],
      ['日常', '💞', '日常印象', '印象分怎么算：属性、阈值、偏好、实时预览'],
      ['亲密边界', '', '亲密边界', '成人内容的角色阶段']];
    /* ============================================================
       **三个页签做成「大分页签」**（2026-10-24 用户第三轮：
       「特别是这三个重要的功能，其按钮怎么能这么平淡？分界一点都不明显。」）
       ------------------------------------------------------------
       原来是一排药丸：选中只是换了边色和浅底，在暖色卡片上看不出区别，
       而且「这个页签是干什么的」全靠一个 title 提示（鼠标停上去才有）。
       现在每个页签是一块**带底纹的卡**：图标 + 名字 + 一句副文案，
       选中的那块实心填色 + 上方一道 4px 粗条，一眼能看出「我现在在哪」。
       ============================================================ */
    return '<div class="rs-tabs" role="tablist">' + 们.map(function (p) {
      var 选 = (p[0] === 页);
      return '<button class="rs-tab' + (选 ? ' on' : '') + '" role="tab" aria-selected="' + (选 ? 'true' : 'false') + '"' +
        ' data-rs-act="tab" data-rs-tab="' + p[0] + '"' +
        ' title="切到「' + p[0] + '」页：' + p[3] + '">' +
        '<i class="rs-tab-i">' + p[1] + '</i>' +
        '<b>' + p[2] + '</b>' +
        '<em>' + p[3] + '</em>' +
        '</button>';
    }).join('') + '</div>';
  }
  /* ---------- 🏷 标签页 ---------- */
  function 画标签页(数据) {
    数据 = 数据 || { 角色: {} };
    var d = 规范日常(数据.日常);
    var 名们 = Object.keys(数据.角色 || {});
    var 属性名们 = 属性们(d);
    var 行 = [];
    行.push('<div class="rs-page">');

    行.push('<div class="bx bx-tip"><div class="bx-h"><b>这一页管什么</b></div>' +
      '<ul class="bx-list">' +
      '<li><b>给每个人贴「性格标签」，再按标签算他吃哪一套。</b>' +
      '用处有三：① 推出他喜欢什么（影响印象分）② 和主角标签配出「契合 / 冲突」系数 ' +
      '③ 保存时按固定格式写进人物词条的 <code>&lt;标签&gt;</code> 行（半角逗号，程序写、不用你加）。</li>' +
      '<li><b>怎么改：</b>下面点标签库里的词 = 给「正在编辑」的人加上 / 去掉；标签库本身也能增删。</li>' +
      '<li><b>改完会怎样：</b>保存后重算 <code>日常_&lt;属性&gt;</code> 与偏好，并重写人物词条里的标签行。</li>' +
      '<li><b>不会发生什么：</b>不建新变量、不加 EJS —— 标签只影响上面那三件事。</li>' +
      '</ul></div>');

    行.push('<div class="rs-newrow">' +
      '<button class="rbtn" data-rs-act="tag-reset" title="标签库恢复默认 24 个、权重按默认表重算、契合/冲突恢复默认。每个人身上的标签保留（不在库里的词会被去掉）">' +
      '↺ 一键初始化标签库</button>' +
      '<span class="rs-gray">只重置标签库 / 权重 / 契合冲突；人物、变量、偏好不动。</span></div>');

    /* ① 标签库 */
    行.push('<div class="rs-sec"><div class="rs-sec-h"><b>① 标签库（' + d.标签库.length + ' 个）</b>' +
      '<span>这些是可选的性格词。删一个会从所有人物 / 主角标签 / 权重表里一起删。</span></div>');
    行.push('<div class="rs-taglist">' + d.标签库.map(function (t) {
      return '<span class="rs-tag">' + 逃(t) + '<button class="rs-tagx" data-rs-act="tag-del" data-rs-tag="' + 逃(t) + '" title="删掉标签「' + 逃(t) + '」">✕</button></span>';
    }).join('') + '</div>');
    行.push('<div class="rs-tagadd"><input class="rs-in" data-rs-new-tag="1" value="' + 逃(界面.新标签 || '') + '" placeholder="新标签（≤12 字）" maxlength="12"><button class="rbtn tiny" data-rs-act="tag-add" title="把输入框里的词加进标签库（≤12 字；加完记得给它填权重，或点一键初始化用默认权重）">＋ 加标签</button></div>');
    行.push('</div>');

    /* ② 每个人物的标签：**可点选**（用户 2026-10-24：「为什么不能直接点击上面的标签自动添加？」） */
    var 谁 = String(界面.标签人 || '');
    if (!谁 || !数据.角色[谁]) 谁 = 名们[0] || '';
    界面.标签人 = 谁;
    行.push('<div class="rs-sec"><div class="rs-sec-h"><b>② 每个人物的标签</b><span>点词就加上，再点一下去掉</span></div>');
    if (!名们.length) {
      行.push('<div class="rs-empty">还没有人物。去「👤 人物」页点「＋ 新建角色」。</div>');
    } else {
      var r = 规范角色数据(谁, 数据.角色[谁], d);
      var 已 = (r.标签 || []);
      行.push('<div class="rs-newrow"><span class="rs-lab">正在编辑</span><select class="rs-sel" data-rs-tagwho="1">' +
        名们.map(function (n) { return '<option value="' + 逃(n) + '"' + (n === 谁 ? ' selected' : '') + '>' + 逃(n) + '</option>' }).join('') +
        '</select><span class="rs-gray">已选 <b>' + 已.length + '</b> 个：' + (逃(已.join('、')) || '（还没有）') + '</span></div>');
      行.push('<div class="rs-taglist">' + d.标签库.map(function (t) {
        var 开 = 已.indexOf(t) >= 0;
        return '<button type="button" class="rs-tag rs-tagpick' + (开 ? ' on' : '') + '" data-rs-act="tag-toggle" data-rs-tag="' + 逃(t) + '" title="' + (开 ? '点一下去掉' : '点一下加上') + '">' + (开 ? '✓ ' : '') + 逃(t) + '</button>';
      }).join('') + '</div>');
      行.push('<details class="fold"><summary>手动写（高级 · 不在库里的词也能填）<span class="fold-sub">平时不用碰</span></summary><div class="fold-body">' +
        '<div class="rs-npcrow"><input class="rs-in rs-npctags" data-rs-npctags="' + 逃(谁) + '" value="' + 逃(已.join('、')) + '" placeholder="如：傲娇、温柔（空 = 没有标签）"><button class="rbtn tiny ghost" data-rs-act="npc-tags-clear" data-rs-card="' + 逃(谁) + '" title="清空这个人的标签（保存后也不会再从详细人设里解析）">清空</button></div>' +
        '<div class="rs-gray">手写的词可以不在标签库里；「清空」= 保存时不再从他的详细人设里解析标签。</div></div></details>');
    }
    行.push('</div>');

    /* 主角标签：这里只读 */
    var 可选 = 主角可选(d);
    行.push('<div class="rs-sec"><div class="rs-sec-h"><b>主角标签（玩家在开局选）</b>' +
      '<span>这里只读 —— 改在「日常模组 → 一、主角」</span></div>');
    行.push('<div class="rs-gray">开放给玩家的词 <b>' + 可选.length + '</b> 个，最多选 <b>' + d.主角标签数 + '</b> 个。' +
      (d.主角标签.length ? ('默认（玩家没选时用）：' + 逃(d.主角标签.join('、')) + '。') : '默认留空（玩家不选就没有标签）。') +
      '它只影响「契合 / 冲突匹配」和 AI 每轮看到的那一句。</div>');
    行.push('<div class="rs-taglist">' + 可选.map(function (t) {
      var 是默 = (d.主角标签 || []).indexOf(t) >= 0;
      return '<span class="rs-tag' + (是默 ? ' on' : '') + '" title="' + (是默 ? '默认值' : '开放给玩家可选') + '">' + 逃(t) + '</span>';
    }).join('') + '</div>');
    行.push('</div>');

    /* ③ 契合 / 冲突：默认收起 */
    行.push('<details class="fold"><summary>③ 契合 / 冲突配对（高级 · 默认 4+4 组就够）' +
      '<span class="fold-sub">' + d.契合.length + ' + ' + d.冲突.length + ' 组</span></summary><div class="fold-body">');
    行.push('<div class="rs-gray"><b>这一组系数是干什么的：</b>它算「这两人合不合拍」。' +
      '玩家选的标签 × 这个人的标签，命中「契合」那一列 → 最终系数 +0.1；命中「冲突」→ −0.1；' +
      '加完夹在 <b>0.5 ~ 2.0</b>。<br>' +
      '<b>改了影响什么：</b>它乘在「日常印象」的档位倍率上 —— 合拍的人，同样的好感更容易升温；' +
      '不合拍的人升温更慢。<br>' +
      '<b>怎么保存：</b>没有单独的保存键 —— 点右下角「<b>✓ 确定保存</b>」才写回卡；不点等于没改。<br>' +
      '<b>一般不用改：</b>默认 4 组契合 + 4 组冲突已经够用，删 / 加只在你想要「特定两个人特别来电 / 特别不对付」时才动。</div>');
    [['契合', '契合（加成）'], ['冲突', '冲突（扣减）']].forEach(function (kind) {
      var 组 = d[kind[0]] || [];
      行.push('<div class="rs-pairgrp"><div class="rs-pairh"><b>' + kind[1] + '</b><button class="rbtn tiny ghost" data-rs-act="pair-add" data-rs-kind="' + kind[0] + '" title="加一组标签配对（会自动挑一对还没配过的；全配完了会提示你先删一条）">＋ 加一组</button></div>');
      组.forEach(function (p, i) {
        行.push('<div class="rs-pairrow"><input class="rs-in" data-rs-pair="' + kind[0] + '|' + i + '|a" value="' + 逃(p[0]) + '" placeholder="标签A"><span class="rs-x">×</span><input class="rs-in" data-rs-pair="' + kind[0] + '|' + i + '|b" value="' + 逃(p[1]) + '" placeholder="标签B"><span class="rs-lab">系数</span><input class="rs-num" type="number" min="0" max="2" step="0.05" data-rs-pair="' + kind[0] + '|' + i + '|k" value="' + 逃(p[2] != null ? p[2] : 0.1) + '"><button class="rbtn tiny ghost" data-rs-act="pair-del" data-rs-kind="' + kind[0] + '" data-rs-pair-i="' + i + '" title="删掉这一组配对（保存后才生效）">删</button></div>');
      });
      行.push('</div>');
    });
    行.push('</div></details>');

    /* ④ 权重表：默认收起（24 × 6 的大表，平时不该让人对着它发呆） */
    行.push('<details class="fold"><summary>④ 标签 → 属性权重（高级 · 默认表已填好）' +
      '<span class="fold-sub">' + d.标签库.length + ' × ' + 属性名们.length + '</span></summary><div class="fold-body">');
    行.push('<div class="rs-gray">只影响「没手改偏好的人」：他的偏好 = 身上标签这一列的权重相加。' +
      '点「一键初始化标签库」会按默认表重算，不用手工填。</div>');
    行.push('<div class="rs-wtable-wrap"><table class="rs-wtable"><thead><tr><th>标签</th>' + 属性名们.map(function (a) { return '<th>' + 逃(a) + '</th>' }).join('') + '</tr></thead><tbody>');
    d.标签库.forEach(function (t) {
      行.push('<tr><td class="rs-wtag">' + 逃(t) + '</td>' + 属性名们.map(function (a) {
        var v = d.标签权重[t] && d.标签权重[t][a] != null ? d.标签权重[t][a] : 0;
        return '<td><input class="rs-num" type="number" min="0" max="100" step="5" data-rs-tagw="' + 逃(t) + '|' + 逃(a) + '" value="' + 逃(v) + '"></td>';
      }).join('') + '</tr>');
    });
    行.push('</tbody></table></div>');
    行.push('</div></details>');

    行.push('</div>');
    return 行.join(C0);
  }
  /* ---------- 💞 日常印象页 ---------- */
  function 画日常页(数据) {
    数据 = 数据 || { 角色: {} };
    var d = 规范日常(数据.日常);
    var 名们 = Object.keys(数据.角色 || {});
    var 属性名们 = 属性们(d);
    var 行 = [];
    行.push('<div class="rs-page">');

    /* ============================================================
       **这一页按用户四问重写**（2026-10-24 截图 2/5）
       ------------------------------------------------------------
       原来一上来就是「④ 阈值与倍率 / 单 NPC 阈值 / 开场白预设 / 偏好矩阵」，
       作者不知道这些是什么、要不要改、改了会怎样。
       现在：先说清（四问）→ 一键初始化 → 只读的摘要 → 真需要才展开高级。
       **删掉的两块**：单 NPC 阈值（和全局重复、极少用）、开场白预设
       （只是改属性初值，而属性初值在「日常模组 → 一、主角」也能改）。
       数据层不动，老卡里存的值照旧能读。
       ============================================================ */
    行.push('<label class="st-dlg-ck rs-daily-on"><input type="checkbox" data-rs-daily-on="1"' + (d.启用 ? ' checked' : '') + '> 启用日常体系' +
      '<span class="rs-daily-hint">不勾 = 这一整套完全不参与（不建变量、不注入）。老卡默认关。</span></label>');

    行.push('<div class="bx bx-tip"><div class="bx-h"><b>这一页管什么</b></div>' +
      '<ul class="bx-list">' +
      '<li><b>给每个 NPC 算一个「日常印象分」—— 他有多容易被你打动。</b>' +
      '分数决定他此刻对你的态度档（<b>无感 / 顺眼 / 心动 / 倾心 / 执念</b>），再乘一个系数给互动用。</li>' +
      '<li><b>正常不用改：</b>阈值、倍率、偏好都是算好的；要自定义才展开下面的「高级」。</li>' +
      '<li><b>什么时候生效：</b>勾上「启用日常体系」并保存后，每轮给 AI 的提示里会多一行【日常印象】。</li>' +
      '<li><b>改完会怎样：</b>保存会写 <code>日常_*</code> 变量；没勾启用就一条都不写。</li>' +
      '</ul></div>');

    行.push('<div class="rs-newrow">' +
      '<button class="rbtn" data-rs-act="daily-reset" title="把阈值 / 倍率 / 性别规则 / 契合冲突恢复到出厂默认。标签库、属性、每个人的数据都不动">' +
      '↺ 一键初始化（阈值 / 倍率 / 性别 / 配对）</button>' +
      '<span class="rs-gray">觉得数字乱了就点它；这是**正常情况**，不用手调。</span></div>');

    /* ① 属性：只读 + 指路（这份数据在「日常模组 → 一、主角」也能改，两处入口会打架） */
    行.push('<div class="rs-sec"><div class="rs-sec-h"><b>① 主角的日常属性（' + d.属性列表.length + ' 项）</b>' +
      '<span>在「日常模组 → 一、主角」改 —— 这里只显示，避免两个地方改同一份</span></div>');
    行.push('<div class="rs-gray">印象分 = 拿这 ' + d.属性列表.length + ' 项，按每个人的偏好加权算出来的。</div>');
    行.push('<div class="rs-taglist">' + d.属性列表.map(function (a, i) {
      return '<span class="rs-tag" title="范围 ' + 逃(a.小) + '~' + 逃(a.大) + '">' + 逃(a.名) + ' · 初值 ' + 逃(a.初值) + '</span>';
    }).join('') + '</div></div>');

    /* ② 阈值与倍率：默认收起 —— 这就是用户问「阈值到底是干什么的」的地方 */
    行.push('<details class="fold"><summary>② 阈值与倍率（默认就行 · 通常不用改）' +
      '<span class="fold-sub">' + 阈值序列(d.阈值).join(' / ') + ' · ×' + d.倍率.join(' / ×') + '</span></summary><div class="fold-body">');
    行.push('<div class="rs-gray"><b>阈值</b> = 多少分算哪一档：<br>' +
      '印象分 <b>&lt; ' + 逃(d.阈值.顺眼) + '</b> → 无感；≥ ' + 逃(d.阈值.顺眼) + ' → 顺眼；' +
      '≥ ' + 逃(d.阈值.心动) + ' → 心动；≥ ' + 逃(d.阈值.倾心) + ' → 倾心；≥ ' + 逃(d.阈值.执念) + ' → 执念。<br>' +
      '<b>倍率</b> = 这一档乘在互动上的系数（第五个是「执念」）。<br>' +
      '改大阈值 = 更难动心；改小 = 更容易。一般不用动。</div>');
    行.push('<div class="rs-cfgrow">');
    ['顺眼', '心动', '倾心', '执念'].forEach(function (k) {
      行.push('<label class="rs-f rs-cfg-i"><span>阈值·' + k + '</span><input class="rs-num" type="number" min="1" max="99999" data-rs-th="' + k + '" value="' + 逃(d.阈值[k]) + '"></label>');
    });
    行.push('</div><div class="rs-cfgrow">');
    d.倍率.forEach(function (v, i) {
      行.push('<label class="rs-f rs-cfg-i"><span>' + 日常档们[i] + ' ×</span><input class="rs-num" type="number" min="0.1" max="9" step="0.05" data-rs-rate="' + i + '" value="' + 逃(v) + '"></label>');
    });
    行.push('</div></div></details>');

    /* ③ 性别与注入 */
    行.push('<details class="fold"><summary>③ 性别规则 与 每轮注入（一般不用改）' +
      '<span class="fold-sub">' + (d.性别规则 === 'both' ? '通吃' : (d.性别规则 === 'same' ? '同性向' : '异性向')) + ' · 上限 ' + 逃(d.注入上限) + ' 字</span></summary><div class="fold-body">');
    行.push('<div class="rs-gray"><b>性别规则</b>：这一条只决定「会不会产生吸引档」。不兼容 → 档 = 欣赏、倍率 1.0，' +
      '不会算成负分。主角性别不填 = 不参与判断。</div>');
    行.push('<div class="rs-cfgrow">');
    行.push('<label class="rs-f rs-cfg-i"><span>性别规则</span><select class="rs-sel" data-rs-gender="1">' + [['hetero', '异性向（hetero）'], ['both', '通吃（both）'], ['same', '同性向（same）']].map(function (o) {
      return '<option value="' + o[0] + '"' + (d.性别规则 === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select></label>');
    行.push('<label class="rs-f rs-cfg-i"><span>主角性别</span><select class="rs-sel" data-rs-main-gender="1">' + [['', '不参与'], ['男', '男'], ['女', '女'], ['其他', '其他']].map(function (o) {
      return '<option value="' + o[0] + '"' + (d.主角性别 === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select></label>');
    行.push('<label class="rs-f rs-cfg-i"><span>每轮注入上限（字）</span><input class="rs-num" type="number" min="50" max="2000" step="50" data-rs-daily-budget="1" value="' + 逃(d.注入上限) + '"></label>');
    行.push('</div>');
    /* **为什么要上限 + 什么时候注入**（用户 2026-10-24 截图 5 点名）：
       这是「每轮那一行【日常印象】的字数预算」，不是人设正文的长度。 */
    行.push('<div class="rs-gray"><b>这个数字是什么：</b>勾了「启用日常体系」之后，' +
      '每一轮给 AI 的提示里会多出一行 <code>【日常印象】甲：心动；乙：顺眼；…</code>。' +
      '这个数字就是那一行的<b>字数上限</b>。<br>' +
      '<b>为什么要有：</b>它是<b>每轮都发</b>的，写太长会挤掉正文（提示词有预算）。' +
      '默认 500 字，够 6~8 个人；人特别多再加。<br>' +
      '<b>什么时候注入：</b>启用 + 保存之后，每轮都注入；没启用就完全不出现。<br>' +
      '<b>它管不到人设正文：</b>详细人设的长短不受这个数限制。</div>');
    行.push('</div></details>');

    /* ④ 偏好矩阵 */
    行.push('<details class="fold"><summary>④ 每个人喜欢什么（默认按标签自动算）' +
      '<span class="fold-sub">' + 名们.length + ' 人 × ' + 属性名们.length + ' 项</span></summary><div class="fold-body">');
    行.push('<div class="rs-gray">默认由「标签 → 权重」自动推出来；这里手改过的人，保存后就不再自动推（要恢复自动：把数字清零 / 或在标签页重新点一次他的标签）。</div>');
    if (!名们.length) 行.push('<div class="rs-empty">还没有 NPC。</div>');
    else {
      行.push('<div class="rs-matrix-wrap"><table class="rs-matrix"><thead><tr><th>属性</th>' + 名们.map(function (n) { return '<th>' + 逃(n) + '</th>' }).join('') + '</tr></thead><tbody>');
      属性名们.forEach(function (a) {
        行.push('<tr><th>' + 逃(a) + '</th>' + 名们.map(function (n) {
          var r = 规范角色数据(n, 数据.角色[n], d);
          var w = r.日常偏好 && r.日常偏好[a] != null ? r.日常偏好[a] : 0;
          return '<td><input class="rs-num" type="number" min="0" max="100" step="5" data-rs-pref="' + 逃(n) + '|' + 逃(a) + '" value="' + 逃(w) + '"></td>';
        }).join('') + '</tr>');
      });
      行.push('</tbody></table></div>');
    }
    行.push('</div></details>');

    /* 人物性别：只有「性别规则」要拿它比对，保留但收进高级 */
    行.push('<details class="fold"><summary>⑤ 人物性别（性别规则要拿它比对）' +
      '<span class="fold-sub">' + 名们.length + ' 人</span></summary><div class="fold-body">');
    if (!名们.length) 行.push('<div class="rs-empty">还没有 NPC。</div>');
    名们.forEach(function (n) {
      var r = 规范角色数据(n, 数据.角色[n], d);
      行.push('<div class="rs-npcrow"><span class="rs-npcname">' + 逃(n) + '</span><select class="rs-sel" data-rs-npc-gender="' + 逃(n) + '">' + [['', '（未填）'], ['女', '女'], ['男', '男'], ['其他', '其他']].map(function (o) {
        return '<option value="' + o[0] + '"' + (r.性别 === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div>');
    });
    行.push('</div></details>');

    /* 实时预览（保留：这是唯一能立刻看出「改了会怎样」的地方） */
    行.push('<div class="rs-sec"><div class="rs-sec-h"><b>实时预览（现在算出来是这样）</b>' +
      '<span>印象分 = Σ（属性归一 × 偏好）· 档位看阈值 · 系数 = 档倍率 × 标签匹配</span></div>');
    if (!名们.length) 行.push('<div class="rs-empty">还没有 NPC —— 去「人物」页新建一位。</div>');
    行.push('<div class="rs-prevs">');
    名们.forEach(function (n, i) {
      var m = 印象明细(n, 数据) || { 分: 0, 档: 日常档们[0], 倍率: 1, 匹配: 1, 系数: 1, 明细: [] };
      行.push('<div class="rs-prev"><div class="rs-prev-h"><b>' + 逃(n) + '</b><span class="rs-prev-num">印象分 <b>' + m.分 + '</b> · <b>' + 逃(m.档) + '</b>' + (m.兼容 === false ? '（性别不兼容）' : '') + ' · 倍率 ' + m.倍率 + ' × 匹配 ' + m.匹配 + ' = <b>' + m.系数 + '</b></span></div>');
      行.push('<canvas class="rs-cv" id="rs-daily-cv-' + i + '" data-rs-cv="' + i + '" width="760" height="46"></canvas></div>');
    });
    行.push('</div>');
    行.push('<div class="rs-legend">' + 属性名们.map(function (a, i) { return '<span class="rs-lg"><i style="background:' + 日常色(i) + '"></i>' + 逃(a) + '</span>' }).join('') + '<span class="rs-lg-tip">竖线 = 阈值（' + 阈值序列(d.阈值).join(' / ') + '）</span></div>');
    行.push('</div>');
    行.push('</div>');
    return 行.join(C0);
  }
  /* 画 canvas 堆叠条（悬停提示由 document 级 mousemove 处理） */
  function 画日常预览() {
    try {
      if (!界面.盒 || 界面.页签 !== '日常') return 0;
      var 数据 = 草稿 || 读数据();
      var d = 规范日常(数据.日常);
      var 名们 = Object.keys(数据.角色 || {});
      window.__rsDaily = window.__rsDaily || {};
      var 画数 = 0;
      名们.forEach(function (n, i) {
        var cv = document.getElementById('rs-daily-cv-' + i);
        if (!cv || !cv.getContext) return;
        var m = 印象明细(n, 数据);
        if (!m) return;
        var ctx = cv.getContext('2d');
        var W = cv.width || 760, H = cv.height || 46;
        ctx.clearRect(0, 0, W, H);
        var 阈 = 阈值序列(d.阈值);
        var 上限 = Math.max(阈[3] || 1, m.分 || 0, 1) * 1.08;
        var x = 0;
        m.明细.forEach(function (x2, j) {
          var w = Math.max(0, Math.round(W * (x2.贡献 / 上限)));
          if (w <= 0) return;
          ctx.fillStyle = 日常色(j);
          ctx.fillRect(x, 2, w, H - 12);
          x += w;
        });
        if (m.分 === 0) { ctx.fillStyle = '#cfc7bb'; ctx.fillRect(0, 2, 4, H - 12) }
        /* 阈值竖线 */
        阈.forEach(function (t) {
          var px = Math.round(W * (t / 上限));
          ctx.strokeStyle = 'rgba(120,100,80,0.55)';
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H - 10); ctx.stroke();
        });
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(120,100,80,0.35)';
        ctx.strokeRect(0.5, 1.5, W - 1, H - 12);
        window.__rsDaily[cv.id] = {
          名: n, 分: m.分, 档: m.档, 倍率: m.倍率, 匹配: m.匹配, 系数: m.系数, 阈值们: 阈,
          属性: m.明细.map(function (x2) { return { 名: x2.属性, 值: x2.值, 归一: x2.归一, 权重: x2.权重, 贡献: x2.贡献, 色: 日常色(m.明细.indexOf(x2)) } }),
          兼容: m.兼容, 阈值来源: m.阈值来源
        };
        画数++;
      });
      return 画数;
    } catch (e) { return 0 }
  }
  /* 预览摘要文字（改性别 / 偏好 / 契合系数后原地刷新，不重画整框） */
  function 刷新日常摘要() {
    try {
      if (!界面.盒 || 界面.页签 !== '日常') return;
      var 数据 = 草稿 || 读数据();
      var 名们 = Object.keys(数据.角色 || {});
      var 行们 = document.querySelectorAll('#rs-dlg .rs-prev');
      名们.forEach(function (n, i) {
        var 盒 = 行们[i]; if (!盒) return;
        var m = 印象明细(n, 数据); if (!m) return;
        var 文盒 = 盒.querySelector('.rs-prev-num'); if (!文盒) return;
        文盒.innerHTML = '印象分 <b>' + m.分 + '</b> · <b>' + 逃(m.档) + '</b>' + (m.兼容 === false ? '（性别不兼容）' : '') + ' · 阈值 <span class="rs-thsrc">' + 逃(m.阈值来源) + '</span> · 倍率 ' + m.倍率 + ' × 匹配 ' + m.匹配 + ' = <b>' + m.系数 + '</b>';
      });
    } catch (e) {}
  }
  /* 悬停提示：属性贡献 + 阈值 */
  function 日常悬停(ev) {
    try {
      var t = ev.target;
      var cv = (t && t.closest) ? t.closest('canvas[data-rs-cv]') : null;
      var 盒 = document.getElementById('rs-daily-tip');
      if (!cv) { if (盒 && 盒.parentNode) 盒.parentNode.removeChild(盒); return }
      var 数 = (window.__rsDaily || {})[cv.id];
      if (!数) return;
      if (!盒) {
        盒 = document.createElement('div');
        盒.id = 'rs-daily-tip';
        盒.className = 'rs-daily-tip';
        document.body.appendChild(盒);
      }
      var 段 = 数.属性.filter(function (x) { return x.权重 > 0 }).map(function (x) {
        return '<span style="color:' + x.色 + '">■</span>' + 逃(x.名) + '：值 ' + x.值 + '（归一 ' + Math.round(x.归一) + '）× 权重 ' + x.权重 + '% = <b>' + x.贡献 + '</b>';
      });
      if (!段.length) 段.push('（这位 NPC 还没有偏好权重）');
      盒.innerHTML = '<b>' + 逃(数.名) + '</b>：印象分 <b>' + 数.分 + '</b> · ' + 逃(数.档) + ' · 倍率 ' + 数.倍率 + ' × 匹配 ' + 数.匹配 + ' = <b>' + 数.系数 + '</b><br>' +
         (段.join('　')) + '<br>阈值（' + (数.阈值来源 || '继承全局') + '）：' + 数.阈值们.join(' / ') + '（低于第一个 = 无感）' + (数.兼容 === false ? '　· 性别不兼容 → 欣赏' : '');
      盒.style.display = 'block';
      盒.style.left = Math.min((window.innerWidth || 900) - 340, (ev.clientX || 0) + 14) + 'px';
      盒.style.top = Math.max(8, (ev.clientY || 0) - 12) + 'px';
    } catch (e) {}
  }


  function 亲密边界选中阶段(卡, 角色, 动作) {
    if (!Array.isArray(角色.允许动作) || 角色.允许动作.indexOf(动作) < 0 || 角色.偏好?.[动作] === '回避') return '回避';
    return 角色.最低阶段?.[动作] || 卡.最低阶段?.[动作] || 亲密默认阶段[动作];
  }

  function 画亲密边界情境(数据) {
    const 边界 = 数据.亲密边界 || {};
    const 情境 = Array.isArray(边界.情境) ? 边界.情境 : [];
    const 图 = 当前图() || {};
    const 节点表 = Array.isArray(图.节点) ? 图.节点 : [];
    const 角色 = 数据.角色 || {};
    const 作者角色 = Object.fromEntries(Object.entries(角色).map(([键, 项]) => [键, 项?.显示名 || 键]));
    const 转义=值=>逃(String(值??''));
    const 节点选项 = (值, 提示) => `<option value="">${转义(提示)}</option>` + 节点表.map(项 =>
      `<option value="${转义(项.id)}"${String(项.id) === String(值 ?? '') ? ' selected' : ''}>${转义(项.标题 || 项.id)}</option>`
    ).join('');
    const 角色选项 = 值 => `<option value="">未指定角色</option>` + Object.keys(角色).map(键 =>
      `<option value="${转义(键)}"${键 === String(值 ?? '') ? ' selected' : ''}>${转义(角色[键] && 角色[键].显示名 ? 角色[键].显示名 : 键)}</option>`
    ).join('');
    return `<details${亲密情境展开 ? ' open' : ''}>
      <summary>事件情境（可选）</summary>
      <p>仅在需要为受管事件附加边界情境时填写。</p>
      ${情境.map((场, i) => {
        const 后果 = Array.isArray(场.后果) ? 场.后果 : [];
        return `<fieldset>
          <legend>情境 ${i + 1}</legend>
          <button type="button" data-act="boundary-remove-scene" data-rs-index="${i}">删除此情境</button>
          <label>所在<select class="rs-in" data-rs-boundary-scene="所在" data-rs-index="${i}">${节点选项(场.所在, '选择当前导图节点')}</select></label>
          <label>受管事件节点（可选）<select class="rs-in" data-rs-boundary-scene="节点" data-rs-index="${i}">${节点选项(场.节点, '不指定')}</select></label>
          <label>动作<select class="rs-in" data-rs-boundary-scene="动作" data-rs-index="${i}">
    ${['','牵手','拥抱','亲吻'].map(值=>`<option value="${值}"${String(场.动作??'')===值?' selected':''}>${值||'（空）'}</option>`).join('')}
  </select></label>
          <fieldset><legend>参与人</legend>${(()=>{
    const 原值=场.参与人??场.角色;
    const 已选=new Set(Array.isArray(原值)?原值:原值?[原值]:[]);
    return Object.entries(作者角色).map(([键,角色])=>
      `<label><input type="checkbox" data-rs-boundary-scene="参与人" data-rs-index="${i}" data-rs-role="${转义(键)}"${已选.has(键)?' checked':''}>${转义(typeof 角色==='string'?角色:角色.名||角色.名字||角色.名称||键)}</label>`
    ).join('');
  })()}</fieldset>
          <label>表达条件（已声明布尔名，可空）<input class="rs-in" data-rs-boundary-scene="表达条件" data-rs-index="${i}" value="${转义(场.表达条件?.变量 ?? 场.表达条件)}"></label>
          <label>压力条件（已声明布尔名，可空）<input class="rs-in" data-rs-boundary-scene="压力条件" data-rs-index="${i}" value="${转义(场.压力条件?.变量 ?? 场.压力条件)}"></label>
          <label>适宜条件（已声明布尔名，可空）<input class="rs-in" data-rs-boundary-scene="适宜条件" data-rs-index="${i}" value="${转义(场.适宜条件?.变量 ?? 场.适宜条件)}"></label>
          ${后果.map((果, j) => `<fieldset>
            <legend>后果 ${j + 1}</legend>
            <button type="button" data-act="boundary-remove-outcome" data-rs-index="${i}" data-rs-outcome="${j}">删除此后果</button>
            <label>类型<select class="rs-in" data-rs-boundary-scene="类型" data-rs-index="${i}" data-rs-outcome="${j}">
              <option value="故意无视"${果.类型 !== '意外影响' ? ' selected' : ''}>故意无视</option>
              <option value="意外影响"${果.类型 === '意外影响' ? ' selected' : ''}>意外影响</option>
            </select></label>
            <label>节点<select class="rs-in" data-rs-boundary-scene="节点" data-rs-index="${i}" data-rs-outcome="${j}">${节点选项(果.节点, '选择节点')}</select></label>
            <label>角色<select class="rs-in" data-rs-boundary-scene="角色" data-rs-index="${i}" data-rs-outcome="${j}">${角色选项(果.角色)}</select></label>
            <label>拒绝事件（事实前提）<select class="rs-in" data-rs-boundary-scene="拒绝事件" data-rs-index="${i}" data-rs-outcome="${j}">${节点选项(果.拒绝事件, '选择拒绝事件节点')}</select></label>
            <label><input type="checkbox" data-rs-boundary-scene="立即停止" data-rs-index="${i}" data-rs-outcome="${j}"${果.立即停止 ? ' checked' : ''}>立即停止</label>
          </fieldset>`).join('')}
          <button type="button" data-act="boundary-add-outcome" data-rs-index="${i}">添加后果</button>
        </fieldset>`;
      }).join('')}
      <button type="button" data-act="boundary-add-scene">添加事件情境</button>
    </details>`;
  }

  function 画亲密边界页(数据){
    const 卡=数据.亲密边界??{}, 阶段=阶段表().map(x=>x.名), 事项=['牵手','拥抱','亲吻'];
    const 选项=值=>['回避',...阶段].map(x=>`<option value="${逃(x)}"${(值??'回避')===x?' selected':''}>${逃(x)}</option>`).join('');
    return `<fieldset>
      <legend>亲密边界</legend>
      <label><input class="rs-in" type="checkbox" data-rs-boundary="启用"${卡.启用?' checked':''}>启用</label>
      <label><input class="rs-in" type="checkbox" data-rs-boundary="主角成年"${卡.主角成年&&!已知未成年(数据.主角?.年龄设定)?' checked':''}${已知未成年(数据.主角?.年龄设定)?' disabled':''}>主角已成年</label>
      <p>未启用或角色未明确成年时保持全年龄；达到阶段后仍依当下意愿。</p>
      ${Object.entries(数据.角色??{}).map(([键,r])=>{
        const b=r.亲密边界??{}, 禁用=已知未成年(r.人设?.年龄设定)?' disabled':'';
        return `<fieldset>
          <legend>${逃(r.显示名??键)}</legend>
          <label><input class="rs-in" type="checkbox" data-rs-boundary="成年" data-rs-role="${逃(键)}"${b.成年&&!禁用?' checked':''}${禁用}>已成年</label>
          <div>允许动作／最低阶段</div>
          ${事项.map(事=>`<label>${事}
            <select class="rs-in" data-rs-boundary="事项" data-rs-role="${逃(键)}" data-rs-action="${逃(事)}"${禁用}>
              ${选项(亲密边界选中阶段(卡,b,事))}
            </select>
          </label>`).join('')}
        </fieldset>`;
      }).join('')}
      ${画亲密边界情境(数据)}
    </fieldset>`;
  }

  function 画对话框(数据) {
    数据 = 数据 || { 角色: {}, 生成快照: true };
    var 表 = 阶段表();
    var 行 = [];
    行.push('<div class="st-dlg-box rs-box" style="position:relative">');
    行.push('<button class="st-dlg-x" data-rs-act="close" title="关闭（没点保存的改动会丢）">✕</button>');
    行.push('<h4>💗 人物与关系 · 人物 / 标签 / 日常印象 / 亲密边界' + 问号('页签：👤 人物（六档关系表现 / 详细人设 / 新建 / 删除）、🏷 标签（标签库→属性权重、每个人物的标签）、💞 日常印象（属性 / 偏好 / 阈值 / 倍率 / 预览）。给每个 NPC 配「六档关系表现」（行为 / 称呼 / 台词倾向 / 亲密边界）。保存时会：① 补齐 好感度_<角色>（数字 ' + (表.length ? 范围文(表) : '-99 ~ 100') + '）与 关系_<角色>（枚举六档、初值第一档）变量；② 自动生成一条「每轮注入」EJS 条目 —— ElecKoi 每轮渲染它、按阶段表算当前阶段，把那一节塞进提示词，不靠 AI 去设定库检索；③ 默认再生成一条只读快照词条（关键词 = 角色名 + 各阶段名）。只对 galgame 卡生效。') + '</h4>');
    var 页 = 界面.页签 || '人物';
    行.push(画页签条(页));
    /* **新建角色入口要一直在**（2026-10-24 用户：「这整个页面是要新建角色的话，
       新建角色按钮在哪？不能新建角色的话，你要说清楚。」）。
       人物页自己有表单，所以只在别的页签显示这一条 —— 免得同一页两个同名按钮。 */
    if (页 !== '人物') {
      行.push('<div class="rs-newrow"><button class="rbtn" data-rs-act="new-role" ' +
        'title="新建一位角色；点完会切到「人物」页让你填资料（名字必填，其余可空）">＋ 新建角色</button>' +
        '<span class="rs-gray">新建角色在任何页签都能点 —— 会切到「人物」页填资料。</span></div>');
    }
    /* ============================================================
       **这段提示按用户的四问写**（2026-10-24）：
       「这里说人话，有什么用？在哪？怎么改？改了有什么效果？」
       旧版写的是「结构化数据 / vault/card.json / 注入 EJS / 快照词条」——
       制作者（不是程序员）根本不知道那是什么。现在四句话各答一件事，
       专业词只在括号里出现一次。
       ============================================================ */
    行.push('<div class="bx bx-tip"><div class="bx-h"><b>这一页在干什么</b></div>' +
      '<ul class="bx-list">' +
      '<li><b>给同一个人写「好感度不同时，分别怎么演」。</b>' +
      'AI 每轮靠这张表决定用什么态度说话 —— 没有它，好感度涨了 AI 也不知道。</li>' +
      '<li><b>在哪改：</b>就在下面每个人一张卡里，按档填「行为 / 称呼 / 台词 / 边界」。' +
      '「多少分算哪一档」是数值模型定的，这一页只显示、不让改。</li>' +
      '<li><b>改完会怎样：</b>点保存 —— 卡里那条人物词条的末尾（详细人设）和每轮给 AI 的那段提示一起换成你写的；' +
      '六档本身不变，变的只是每档怎么演。</li>' +
      '<li><b>想更细：</b>一档能拆成两个小档（例：交好 → 21~35 / 36~50），最多 6~12 档；空着也行，空着就按整档演。</li>' +
      '</ul></div>');
    if (页 === '人物') 行.push(画人物页(数据, 表));
    if (页 === '标签') 行.push(画标签页(数据));
    if (页 === '日常') 行.push(画日常页(数据));
    if (页 === '亲密边界') 行.push(画亲密边界页(数据));
    if (页 === '日常') {
      var 范围 = 规范注入范围(数据.注入范围);
      var 节点们 = 关系节点们(当前图(), 范围);
      var 草稿角色们 = Object.keys(数据.角色 || {});
      var 范围行 = ['<section class="st-rs-scope"><h4>谁参与这场对话</h4>'];
      范围行.push('<label class="st-rs-scope-toggle"><input type="checkbox" data-rs-opt="scope-toggle"' + (范围.启用 ? ' checked' : '') + '> 启用按当前节点限制注入</label>');
      范围行.push('<p class="muted">现场人物来自节点；远程对话由你在对应节点勾选。保存后生效。</p>');
      if (!节点们.length) 范围行.push('<p class="muted">当前导图没有可配置的节点。</p>');
      节点们.forEach(function (节点) {
        范围行.push('<details class="st-rs-scope-node"><summary>' + 逃(节点.标题 || 节点.id) + ' <code>' + 逃(节点.id) + '</code></summary>');
        范围行.push('<div class="st-rs-scope-physical">现场：' + (节点.现场.length ? 节点.现场.map(function (角色) { return 逃(角色); }).join('、') : '（未填写）') + '</div>');
        范围行.push('<div class="st-rs-scope-remotes"><span>远程：</span>');
        if (!草稿角色们.length) 范围行.push('<span class="muted">草稿中还没有角色</span>');
        草稿角色们.forEach(function (角色) {
          范围行.push('<label class="st-rs-scope-remote"><input type="checkbox" data-rs-opt="remote-role" data-rs-node="' + 逃(节点.id) + '" data-rs-role="' + 逃(角色) + '"' + (节点.远程.indexOf(角色) >= 0 ? ' checked' : '') + '> ' + 逃(角色) + '</label>');
        });
        范围行.push('</div></details>');
      });
      范围行.push('</section>');
      行.push(范围行.join(''));
    }
    行.push('<div class="st-dlg-acts">');
    行.push('  <label class="st-dlg-ck rs-opt"><input type="checkbox" data-rs-opt="生成快照"' + (数据.生成快照 !== false ? ' checked' : '') + '> 同时生成只读快照词条（推荐）</label>');
    行.push('  <label class="st-dlg-ck rs-opt" title="每轮注入的人设摘要总字数上限（默认 500）：先保外貌/性格/互动边界，再其余九项，最后自定义前几条">人设注入上限 <input class="rs-in rs-budget" type="number" min="200" max="2000" step="50" data-rs-budget="1" value="' + 逃(数据.注入上限 || 500) + '"> 字</label>');
    行.push('  <span class="rs-status">' + 逃(界面.提示 || '') + '</span>');
    行.push('  <button class="st-dlg-cancel" data-rs-act="undo-save" ' +
      'title="把这一页的草稿退回到上一次「确定保存」之前。注意：退的是草稿 —— 还要再点一次「✓ 确定保存」才会写回卡里；不点保存等于没退。"' +
      (上次保存前 ? '' : ' disabled') + '>↩ 撤销：改回上次保存前（还要再点保存）</button>');
    行.push('  <button class="st-dlg-cancel" data-rs-act="cancel" title="不保存，关掉这一页（这次改的会丢）">取消</button>');
    行.push('  <button class="st-dlg-ok st-go" data-rs-act="save" title="把这一页的改动真正写回卡：补变量、重写人物词条里的详细人设、更新每轮注入和只读快照"' + (界面.忙 ? ' disabled' : '') + '>✓ 确定保存（写入变量 / 每轮注入 / 设定库）</button>');
    行.push('</div>');
    行.push('</div>');
    return 行.join(C0);
  }

  var 亲密情境展开 = false;
  function 亲密边界情境操作(动作, 钮) {
    if (!/^(?:boundary-(?:add|remove)-(?:scene|outcome))$/.test(动作)) return false;
    if (!草稿) return true;
    if (!对象(草稿.亲密边界)) 草稿.亲密边界 = { 启用: false, 主角成年: false };
    var 设置 = 草稿.亲密边界;
    if (!Array.isArray(设置.情境)) 设置.情境 = [];
    var i = Number(钮.getAttribute('data-rs-index')), j = Number(钮.getAttribute('data-rs-outcome'));
    var 当前 = 设置.情境[i];
    if (动作 === 'boundary-add-scene') 设置.情境.push({ 所在: '', 参与人: [], 动作: '' });
    else if (Number.isInteger(i) && i >= 0 && 对象(当前)) {
      if (动作 === 'boundary-remove-scene') 设置.情境.splice(i, 1);
      else {
        if (!Array.isArray(当前.后果)) 当前.后果 = [];
        if (动作 === 'boundary-add-outcome') 当前.后果.push({ 类型: '故意无视', 节点: '' });
        else if (Number.isInteger(j) && j >= 0 && j < 当前.后果.length) 当前.后果.splice(j, 1);
      }
    }
    亲密情境展开 = true;
    画();
    return true;
  }

  function 读入亲密边界情境(el) {
    var 键 = el.getAttribute('data-rs-boundary-scene');
    if (!键) return false;
    var i = Number(el.getAttribute('data-rs-index'));
    var 项 = 草稿.亲密边界?.情境?.[i];
    if (!Number.isInteger(i) || i < 0 || !对象(项)) return true;
    var 值 = 净名(el.value), 后果号 = el.getAttribute('data-rs-outcome');
    if (后果号 != null) {
      var 后果 = 项.后果?.[Number(后果号)];
      if (!对象(后果)) return true;
      if (键 === '立即停止') 后果.立即停止 = el.checked === true;
      else if (键 === '类型' && ['故意无视', '意外影响'].includes(值)) 后果.类型 = 值;
      else if (['节点', '角色', '拒绝事件'].includes(键)) 后果[键] = 值;
      return true;
    }
    if (键 === '参与人') {
      var 人 = 净名(el.getAttribute('data-rs-role'));
      if (!Object.prototype.hasOwnProperty.call(草稿.角色 || {}, 人)) return true;
      var 旧 = Array.isArray(项.参与人) && 项.参与人.length ? 项.参与人 : [项.角色];
      项.参与人 = 旧.filter(function (名) { return 名 && 名 !== 人; });
      if (el.checked) 项.参与人.push(人);
      delete 项.角色;
    } else if (键 === '动作') {
      项.动作 = 亲密事项.indexOf(值) >= 0 ? 值 : '';
    } else if (键 === '所在' || 键 === '节点') {
      项[键] = 值;
    } else if (['表达条件', '压力条件', '适宜条件'].includes(键)) {
      var 旧条件 = 项[键];
      项[键] = 值 && 对象(旧条件) ? { ...旧条件, 变量: 值 } : 值;
    }
    return true;
  }

  function 读入亲密边界控件(el) {
    var 项 = el.getAttribute('data-rs-boundary');
    if (!项) return false;
    if (项 === '启用' || 项 === '主角成年') {
      if (项 === '主角成年' && 已知未成年(草稿.主角 && 草稿.主角.年龄设定)) return true;
      if (!对象(草稿.亲密边界)) 草稿.亲密边界 = { 启用: false, 主角成年: false };
      草稿.亲密边界[项] = el.checked === true;
      return true;
    }
    var 名 = el.getAttribute('data-rs-role');
    if (!草稿.角色 || !Object.prototype.hasOwnProperty.call(草稿.角色, 名)) return true;
    var 人 = 草稿.角色[名];
    if (已知未成年(人.人设 && 人.人设.年龄设定)) return true;
    if (!对象(人.亲密边界)) 人.亲密边界 = { 成年: false };
    var 配置 = 人.亲密边界;
    if (项 === '成年') 配置.成年 = el.checked === true;
    if (项 === '事项') {
      var 动作 = el.getAttribute('data-rs-action');
      if (亲密事项.indexOf(动作) < 0) return true;
      var 档 = 净名(el.value);
      if (!对象(配置.最低阶段)) 配置.最低阶段 = {};
      if (!对象(配置.偏好)) 配置.偏好 = {};
      var 允许 = (Array.isArray(配置.允许动作) ? 配置.允许动作 : []).filter(function (x) { return x !== 动作; });
      if (阶段表().some(function (x) { return x.名 === 档; })) {
        配置.最低阶段[动作] = 档;
        delete 配置.偏好[动作];
        允许.push(动作);
      } else {
        delete 配置.最低阶段[动作];
        配置.偏好[动作] = '回避';
      }
      配置.允许动作 = 允许;
    }
    return true;
  }

  /* ---------------- 输入 → 草稿 ---------------- */
  function 读入(el) {
    if (!el || !el.getAttribute || !草稿) return;
    try {
      if (读入亲密边界控件(el) || 读入亲密边界情境(el)) return;
      var 选 = el.getAttribute('data-rs-opt');
      if (选 === 'scope-toggle') {
        if (!草稿) return;
        var 总范围 = 规范注入范围(草稿.注入范围);
        总范围.启用 = el.checked === true;
        草稿.注入范围 = 总范围;
        return;
      }
      if (选 === 'remote-role') {
        if (!草稿) return;
        var 范围节点id = String(el.getAttribute('data-rs-node') || '');
        var 范围角色名 = String(el.getAttribute('data-rs-role') || '');
        if (!范围节点id || !范围角色名) return;
        var 节点范围 = 规范注入范围(草稿.注入范围);
        var 远程名单 = (节点范围.远程对话[范围节点id] || []).slice();
        var 已勾 = el.checked === true;
        var 名单位置 = 远程名单.indexOf(范围角色名);
        if (已勾 && 名单位置 < 0) 远程名单.push(范围角色名);
        if (!已勾 && 名单位置 >= 0) 远程名单.splice(名单位置, 1);
        节点范围.远程对话[范围节点id] = 远程名单;
        草稿.注入范围 = 节点范围;
        return;
      }
      if (选 === '生成快照') { 草稿.生成快照 = el.checked !== false; return }
      /* 这两类输入没有 data-rs-card（dialog 级 / 新建角色表单级）—— 必须放在角色守卫之前读 */
      var 预算键 = el.getAttribute('data-rs-budget');
      if (预算键) { 草稿.注入上限 = Math.max(200, Math.min(2000, Math.round(Number(el.value) || 500))); return; }
      /* ---------- 标签 / 日常页签的顶层输入（没有 data-rs-card，放在角色守卫前） ---------- */
      var 新标 = el.getAttribute('data-rs-new-tag');
      if (新标) { 界面.新标签 = String(el.value == null ? '' : el.value).slice(0, 12); return }
      var 日开 = el.getAttribute('data-rs-daily-on');
      if (日开) { 草稿.日常.启用 = el.checked === true; return }
      /* 心墙压档：勾 = 压（galgame 默认），取消 = 退回旧写法 */
      var 墙开 = el.getAttribute('data-rs-wall');
      if (墙开) { 草稿.心墙压档 = el.checked !== false; return }
      var 日限 = el.getAttribute('data-rs-daily-budget');
      if (日限) { 草稿.日常.注入上限 = 数夹(el.value, 50, 2000); return }
      function 改后预览() { try { setTimeout(function () { try { 画日常预览(); 刷新日常摘要() } catch (e) {} }, 60) } catch (e) {} }
      var 阈键 = el.getAttribute('data-rs-th');
      if (阈键) { 草稿.日常.阈值[阈键] = 数夹(el.value, 1, 99999); 改后预览(); return }
      var 倍键 = el.getAttribute('data-rs-rate');
      if (倍键) { 草稿.日常.倍率[Number(倍键)] = Math.round(数夹(el.value, 0.1, 9) * 100) / 100; 改后预览(); return }
      var 性 = el.getAttribute('data-rs-gender');
      if (性) { 草稿.日常.性别规则 = String(el.value || 'hetero'); return }
      var 主标 = el.getAttribute('data-rs-maintags');
      if (主标) {
        草稿.日常.主角标签 = String(el.value == null ? '' : el.value).split(/[、,，;；\s]+/).map(function (x) { return x.trim() }).filter(function (x, i, a) { return x && a.indexOf(x) === i });
        改后预览(); return;
      }
      var 权键 = el.getAttribute('data-rs-tagw');
      if (权键) {
        var 权分 = 权键.split('|'), 权标 = 权分[0], 权属 = 权分[1];
        if (!草稿.日常.标签权重[权标]) 草稿.日常.标签权重[权标] = {};
        草稿.日常.标签权重[权标][权属] = 数夹(el.value, 0, 100);
        return;
      }
      var 主性 = el.getAttribute('data-rs-main-gender');
      if (主性) { 草稿.日常.主角性别 = String(el.value == null ? '' : el.value); 改后预览(); return }
      var 人别 = el.getAttribute('data-rs-npc-gender');
      if (人别) {
        var 别角 = 草稿.角色[人别];
        if (别角) 别角.性别 = (['男', '女', '其他'].indexOf(String(el.value)) >= 0) ? String(el.value) : '';
        改后预览(); return;
      }
      var 配 = el.getAttribute('data-rs-pair');
      if (配) {
        var 配分 = 配.split('|'), 配类 = 配分[0], 配序 = Number(配分[1]), 配栏 = 配分[2];
        var 组 = 草稿.日常[配类];
        if (Array.isArray(组) && 组[配序]) {
          if (配栏 === 'k') 组[配序][2] = 数夹(el.value, 0, 2);
          else 组[配序][配栏 === 'a' ? 0 : 1] = String(el.value == null ? '' : el.value).trim();
          改后预览();
        }
        return;
      }
      var 预选 = el.getAttribute('data-rs-preset-select');
      if (预选) { 界面.预设选 = String(el.value == null ? '' : el.value); return }
      var 预名 = el.getAttribute('data-rs-preset-name');
      if (预名) { 界面.新预设名 = String(el.value == null ? '' : el.value).slice(0, 20); return }
      var 单选 = el.getAttribute('data-rs-single-npc');
      if (单选 !== null) { 界面.单NPC = String(el.value == null ? '' : el.value); 画(); return }
      var 标签谁 = el.getAttribute('data-rs-tagwho');
      if (标签谁 !== null) { 界面.标签人 = String(el.value == null ? '' : el.value); 画(); return }
      var 单开 = el.getAttribute('data-rs-npc-th-on');
      if (单开) {
        var 名单 = String(界面.单NPC || '');
        var 单角 = 草稿.角色[名单];
        if (单角) {
          if (el.checked === true) {
            var 全局阈 = 规范日常(草稿.日常).阈值;
            单角.日常阈值 = { 顺眼: 全局阈.顺眼, 心动: 全局阈.心动, 倾心: 全局阈.倾心, 执念: 全局阈.执念 };
          } else {
            delete 单角.日常阈值;
          }
        }
        画(); return;
      }
      var 单键 = el.getAttribute('data-rs-npc-th');
      if (单键) {
        var 名单2 = String(界面.单NPC || '');
        var 单角2 = 草稿.角色[名单2];
        if (单角2) {
          if (!单角2.日常阈值 || typeof 单角2.日常阈值 !== 'object') 单角2.日常阈值 = {};
          单角2.日常阈值[单键] = 数夹(el.value, 1, 99999);
          改后预览();
        }
        return;
      }
      var 属小 = el.getAttribute('data-rs-attr-min');
      if (属小) { var i小 = Number(属小); if (草稿.日常.属性列表[i小]) { 草稿.日常.属性列表[i小].小 = 数夹(el.value, 0, 999999); 改后预览() } return }
      var 属大 = el.getAttribute('data-rs-attr-max');
      if (属大) { var i大 = Number(属大); if (草稿.日常.属性列表[i大]) { 草稿.日常.属性列表[i大].大 = Math.max(1, 数夹(el.value, 1, 9999999)); 改后预览() } return }
      var 属名 = el.getAttribute('data-rs-attr-name');
      if (属名) {
        var i属 = Number(属名), 属列 = 草稿.日常.属性列表 || [];
        var 旧名 = 属列[i属] ? String(属列[i属].名 || '') : '';
        var 新名 = String(el.value == null ? '' : el.value).trim().slice(0, 12);
        if (属列[i属] && 新名 && 新名 !== 旧名) {
          属列[i属].名 = 新名;
          /* 级联：权重表的列 / 每个角色的偏好 key 一起改名 */
          Object.keys(草稿.日常.标签权重 || {}).forEach(function (t) {
            if (旧名 && 草稿.日常.标签权重[t][旧名] !== undefined) {
              草稿.日常.标签权重[t][新名] = 草稿.日常.标签权重[t][旧名];
              delete 草稿.日常.标签权重[t][旧名];
            }
          });
          Object.keys(草稿.角色 || {}).forEach(function (n) {
            var 偏 = 草稿.角色[n] && 草稿.角色[n].日常偏好;
            if (偏 && 旧名 && 偏[旧名] !== undefined) { 偏[新名] = 偏[旧名]; delete 偏[旧名] }
          });
          改后预览();
        }
        return;
      }
      var 属初 = el.getAttribute('data-rs-attr-init');
      if (属初) { var i初 = Number(属初); if (草稿.日常.属性列表[i初]) 草稿.日常.属性列表[i初].初值 = 数夹(el.value, 0, 999); 改后预览(); return }
      var 新键 = el.getAttribute('data-rs-new-k');
      if (新键) {
        if (!界面.新角色) 界面.新角色 = { 名: '', 别名: '', 介绍: '', 人设: {}, 错: '' };
        var 新值 = String(el.value == null ? '' : el.value);
        if (新键.indexOf('人设.') === 0) {
          界面.新角色.人设 = 界面.新角色.人设 || {};
          界面.新角色.人设[新键.slice(3)] = 新值;
          界面.新角色.展开 = true;      /* 填过九项 → 重画后仍然展开 */
        } else {
          界面.新角色[新键] = 新值;
        }
        return;
      }
      var 人标 = el.getAttribute('data-rs-npctags');
      if (人标) {
        var 列标 = String(el.value == null ? '' : el.value).split(/[、,，;；\s]+/).map(function (x) { return x.trim() }).filter(function (x, i, a) { return x && a.indexOf(x) === i });
        var 角色数据 = 草稿.角色[人标];
        if (!角色数据) return;
        if (!角色数据.人设) 角色数据.人设 = 规范人设({});
        角色数据.标签 = 列标;
        角色数据.标签自动 = false;
        if (角色数据.偏好自动 !== false) 角色数据.日常偏好 = 推导偏好(列标, 规范日常(草稿.日常).标签权重, 属性们(规范日常(草稿.日常)));
        改后预览();
        return;
      }
      var 偏键 = el.getAttribute('data-rs-pref');
      if (偏键) {
        var 偏分 = 偏键.split('|'), 偏名 = 偏分[0], 偏属 = 偏分[1];
        var 该角 = 草稿.角色[偏名] || 草稿.角色[卡];
        if (该角) {
          if (!该角.日常偏好 || typeof 该角.日常偏好 !== 'object') 该角.日常偏好 = {};
          该角.日常偏好[偏属] = 数夹(el.value, 0, 100);
          该角.偏好自动 = false;
          改后预览();
        }
        return;
      }
      /* 主角（玩家）的三个框：没有 data-rs-card，所以必须在「取卡」之前接住 */
      var 主键 = el.getAttribute('data-rs-proto');
      if (主键) {
        if (!草稿.主角 || typeof 草稿.主角 !== 'object' || Array.isArray(草稿.主角)) 草稿.主角 = 规范主角(null);
        草稿.主角[主键] = String(el.value == null ? '' : el.value).slice(0, 主角上限[主键] || 200);
        return;
      }
      var 卡 = el.getAttribute('data-rs-card');
      if (!卡 || !草稿.角色[卡]) return;
      if (el.getAttribute('data-rs-rename')) {
        var 新 = String(el.value || '').trim();
        if (!新 || 新 === 卡) return;
        if (草稿.角色[新]) { 界面.提示 = '已经有一位「' + 新 + '」了 —— 换个名字'; 画(); return }
        草稿.角色[新] = 草稿.角色[卡];
        delete 草稿.角色[卡];
        界面.提示 = '改名成「' + 新 + '」—— 保存后会按新名字重建注入条目与快照';
        画(); return;
      }
      /* 场合与人物演出：四个字段直接落到该角色对应的一条情境提示 */
      var 目录键 = el.getAttribute('data-rs-context-pick');
      var 情境键 = 目录键 || el.getAttribute('data-rs-context-k');
      if (情境键) {
        var 情境序 = Number(el.getAttribute('data-rs-context-i'));
        if (!Number.isInteger(情境序) || 情境序 < 0) return;
        if (!Array.isArray(草稿.角色[卡].情境提示)) 草稿.角色[卡].情境提示 = [];
        var 情境列 = 草稿.角色[卡].情境提示;
        if (!情境列[情境序]) return;
        var 原情境 = 情境列[情境序];
        if (!原情境 || typeof 原情境 !== 'object' || Array.isArray(原情境)) {
          原情境 = { 提示: 原情境 == null ? '' : String(原情境) };
          情境列[情境序] = 原情境;
        }
        var 情境值 = String(el.value == null ? '' : el.value);
        var 情境编辑行 = el.closest('.rs-context-item');
        if (情境键 === '提示') {
          原情境.提示 = 情境值.slice(0, 情境提示字数);
        } else if (情境键 === '节点ID列表' || 情境键 === '表现阶段' || 情境键 === '事实旗标') {
          if (目录键) {
            if (!情境值) return;
            el.value = '';
            var 名单 = 情境输入名单(原情境[情境键]);
            if (名单.includes(情境值)) return;
            if (名单.length >= 情境条件个数) {
              说('本类条件最多 ' + 情境条件个数 + ' 项，请先移除不再使用的项。');
              return;
            }
            名单.push(情境值);
            原情境[情境键] = 名单;
            var 手输 = 情境编辑行?.querySelector('[data-rs-context-k="' + 目录键 + '"]');
            if (手输) 手输.value = 名单.join('、');
          } else 原情境[情境键] = 情境输入名单(情境值);
          var 行摘要 = 情境编辑行?.querySelector('[data-rs-context-summary]');
          if (行摘要) 行摘要.textContent = 情境行摘要(原情境, 情境编辑字段());
        }
        return;
      }
      var 元 = el.getAttribute('data-rs-meta');
      if (元) { 草稿.角色[卡][元] = String(el.value == null ? '' : el.value); return }

      var 自键 = el.getAttribute('data-rs-custom-k');
      if (自键) {
        var i自 = Number(el.getAttribute('data-rs-custom-i'));
        if (!草稿.角色[卡].人设 || typeof 草稿.角色[卡].人设 !== 'object') 草稿.角色[卡].人设 = 规范人设({});
        var 列 = Array.isArray(草稿.角色[卡].人设.自定义) ? 草稿.角色[卡].人设.自定义 : (草稿.角色[卡].人设.自定义 = []);
        if (!列[i自]) 列[i自] = { 名: '', 内容: '' };
        列[i自][自键] = String(el.value == null ? '' : el.value).slice(0, 自键 === '内容' ? 自定义内容上限 : 40);
        return;
      }
      var 人设键 = el.getAttribute('data-rs-persona-k');
      if (人设键) {
        if (!草稿.角色[卡].人设 || typeof 草稿.角色[卡].人设 !== 'object') 草稿.角色[卡].人设 = 规范人设({});
        草稿.角色[卡].人设[人设键] = String(el.value == null ? '' : el.value);
        /* 人设里的「性格」和顶部那行轻量性格互为兜底（顶部空着就同步过去） */
        if (人设键 === '性格' && !String(草稿.角色[卡].性格 || '').trim()) 草稿.角色[卡].性格 = 草稿.角色[卡].人设[人设键];
        return;
      }
      var 段 = el.getAttribute('data-rs-stage');
      var 键 = el.getAttribute('data-rs-k');
      if (段 != null && el.getAttribute('data-rs-split')) {
        var i拆 = Number(段), 档拆 = (草稿.角色[卡].阶段 || [])[i拆];
        if (!档拆) {   /* 阶段表晚载入兜底：把草稿补齐再拿一次 */
          草稿.角色[卡] = 规范角色数据(卡, 草稿.角色[卡]);
          档拆 = (草稿.角色[卡].阶段 || [])[i拆];
        }
        if (档拆) {
          if (el.checked) {
            var 父拆 = 阶段表()[i拆] || { 名: 档拆.名, 起: 档拆.起, 止: 档拆.止 };
            档拆.子档 = 拆父档(父拆, 档拆.子档);
          } else if (档拆.子档) {
            档拆.子档.开 = false;
          }
          画();
        }
        return;
      }
      if (段 != null && 键) {
        var i = Number(段), 档 = (草稿.角色[卡].阶段 || [])[i];
        if (!档) {
          草稿.角色[卡] = 规范角色数据(卡, 草稿.角色[卡]);
          档 = (草稿.角色[卡].阶段 || [])[i];
        }
        if (!档) return;
        var 原签 = el.getAttribute('data-rs-trait');
        if (键 === '性格变化' && 原签 != null) {
          if (el.getAttribute('data-rs-sub') != null) return;
          var 有效签 = (Array.isArray(草稿.角色[卡].标签) ? 草稿.角色[卡].标签 : []).map(function (x) {
            return String(x == null ? '' : x).trim();
          });
          if (有效签.indexOf(原签) < 0) return;
          if (!档.性格变化 || typeof 档.性格变化 !== 'object' || Array.isArray(档.性格变化)) 档.性格变化 = {};
          var 短句 = String(el.value == null ? '' : el.value).trim().slice(0, 48);
          if (短句) 档.性格变化[原签] = 短句;
          else delete 档.性格变化[原签];
          return;
        }
        var 子 = el.getAttribute('data-rs-sub');
        if (子 != null) {
          var 子们 = (档.子档 && Array.isArray(档.子档.档们)) ? 档.子档.档们 : [];
          var 一 = 子们[Number(子)];
          if (一) 一[键] = String(el.value == null ? '' : el.value);
          return;
        }
        档[键] = String(el.value == null ? '' : el.value);
      }
    } catch (e) {}
  }

  /* ---------------- 动作 ---------------- */
  function 撤销上次保存() {
    if (!上次保存前) return { ok: false, 话: '还没有保存过，没有可撤销的' };
    return { ok: true, 数据: 深(上次保存前) };
  }

  function 保存() {
    if (界面.忙) { 界面.提示 = '正在忙（生成/保存中），稍等一下'; 画(); return }
    /* 场合与人物演出保存门禁：全空的新增行忽略；其余行须至少有一类条件，并填写演出提示。 */
    var 情境有值 = function (值) {
      if (Array.isArray(值)) {
        for (var j = 0; j < 值.length; j++) {
          if (String(值[j] == null ? '' : 值[j]).trim()) return true;
        }
        return false;
      }
      return !!String(值 == null ? '' : 值).trim();
    };
    var 情境角色们 = Object.keys(草稿.角色 || {});
    for (var 情境角 = 0; 情境角 < 情境角色们.length; 情境角++) {
      var 情境角色名 = 情境角色们[情境角];
      var 情境行们 = Array.isArray(草稿.角色[情境角色名].情境提示) ? 草稿.角色[情境角色名].情境提示 : [];
      for (var 情境行 = 0; 情境行 < 情境行们.length; 情境行++) {
        var 情境原条 = 情境行们[情境行];
        var 情境条 = 情境原条 && typeof 情境原条 === 'object' && !Array.isArray(情境原条) ? 情境原条 : { 提示: 情境原条 };
        var 有条件 = 情境有值(情境条.节点ID列表) || 情境有值(情境条.表现阶段) || 情境有值(情境条.事实旗标);
        var 有提示 = 情境有值(情境条.提示);
        if (!有条件 && !有提示) continue;
        var 情境缺项 = [];
        if (!有条件) 情境缺项.push('三类条件（节点ID列表／表现阶段／事实旗标）至少填一类');
        if (!有提示) 情境缺项.push('演出提示');
        if (情境缺项.length) {
          界面.提示 = '场合与人物演出：角色「' + 情境角色名 + '」第 ' + (情境行 + 1) + ' 行缺少' + 情境缺项.join('、') + '；草稿已保留，请补齐后再保存';
          画();
          return;
        }
      }
    }
    上次保存前 = 深(草稿 || 读数据());
    界面.忙 = '保存';
    界面.提示 = '正在写入变量与设定库…';
    画();
    写入(草稿, { 生成快照: 草稿.生成快照 !== false }).then(function (r) {
      界面.忙 = '';
      if (!r || !r.ok) { 界面.提示 = '保存失败：' + ((r && r.错) || '不知道原因'); 画(); return }
      if (界面.嵌入) {
        /* 就地保存：留在原地、重画这一块，再让页面外层刷新一次 */
        画();
        try { if (界面.嵌入 && 界面.嵌入.回画) 界面.嵌入.回画() } catch (eR) {}
      } else {
        关本框();
      }
      var 改名 = Object.keys(r.摘要 || {}).filter(function (k) { return r.摘要[k].注入 === '新建' }).length;
      说('已保存 ' + Object.keys(r.数据.角色).length + ' 位角色的阶段表现：变量 ' + (r.变量.建.length ? ('新建 ' + r.变量.建.join('、')) : '已齐') +
         '；每轮注入 EJS ' + (改名 ? ('新建 ' + 改名 + ' 条') : '已同步') +
         (r.日常 ? ('；日常变量 ' + ((r.日常.建 && r.日常.建.length) ? ('新建 ' + r.日常.建.length + ' 个') : '已齐') + ' / 注入条目 ' + (r.日常.条目 || '没变') + (r.日常.删变量 ? (' / 清掉旧日常变量 ' + r.日常.删变量 + ' 个') : '') + (r.日常.重算提示 ? (' / ' + r.日常.重算提示) : '')) : '') +
         (r.孤儿 ? ('；清掉旧条目 ' + r.孤儿 + ' 条') : ''));
      try { if (typeof 跑体检 === 'function') 跑体检() } catch (e) {}
      try { if (typeof renderStorymap === 'function') renderStorymap() } catch (e2) {}
    }).catch(function (e) { 界面.忙 = ''; 界面.提示 = '保存失败：' + ((e && e.message) || e); 画() });
  }

  function AI一位(角色) {
    if (界面.忙) return;
    界面.忙 = 角色;
    界面.提示 = 'AI 正在写「' + 角色 + '」的六档…（沙漏）';
    画();
    AI生成(角色, 草稿.角色[角色] || 新角色数据(角色), function (错, 阶们) {
      界面.忙 = '';
      if (错) { 界面.提示 = '生成失败：' + 错; 画(); return }
      var 该 = 草稿.角色[角色] || (草稿.角色[角色] = 新角色数据(角色));
      该.阶段 = (该.阶段 || []).map(function (x) {
        var 中 = 阶们.filter(function (y) { return String(y.名) === String(x.名) })[0];
        if (!中) return x;
        return Object.assign({}, x, {
          行为: String(中.行为 || '').trim() || x.行为,
          称呼: String(中.称呼 || '').trim() || x.称呼,
          台词: String(中.台词 || '').trim() || x.台词,
          边界: String(中.边界 || '').trim() || x.边界
        }, 中.性格变化 ? { 性格变化: Object.assign({}, 中.性格变化, x.性格变化) } : {});
      });
      阶们.forEach(function (y) {
        if (!该.阶段.some(function (x) { return String(x.名) === String(y.名) })) {
          该.阶段.push(规范一档(y, 该.标签));
        }
      });
      /* 拆了子档的父档：AI 只写父档，系统把空着的子档字段用父档对应项补上（作者随后可改） */
      该.阶段.forEach(function (x) {
        if (!x || !x.子档 || x.子档.开 !== true || !Array.isArray(x.子档.档们)) return;
        x.子档.档们.forEach(function (子) {
          字段们().forEach(function (f) {
            if (!String(子[f[0]] == null ? '' : 子[f[0]]).trim()) 子[f[0]] = String(x[f[0]] == null ? '' : x[f[0]]);
          });
        });
      });
      界面.提示 = '「' + 角色 + '」写好了（拆子档的空字段已用父档内容补上' + (标果 && 标果.标签.length ? ('；识别/建议标签 ' + 标果.标签.length + ' 个') : '；没识别到标签，可手动选') + '）—— 看一下改一改，再点「✓ 确定保存」';
      画();
    });
  }

  function AI全部() {
    if (界面.忙) return;
    var 名们 = Object.keys(草稿.角色 || {});
    if (!名们.length) { 界面.提示 = '还没有 NPC 卡'; 画(); return }
    界面.忙 = '全';
    var 下 = 0, 有标签数 = 0;
    function 一位() {
      if (下 >= 名们.length) { 界面.忙 = ''; 界面.提示 = '全部生成完了（为 ' + 有标签数 + ' 位角色识别/建议了标签）—— 检查一下，再点「✓ 确定保存」'; 画(); return }
      var 名 = 名们[下++];
      界面.提示 = 'AI 正在写「' + 名 + '」（' + 下 + '/' + 名们.length + '）…';
      画();
      AI生成(名, 草稿.角色[名] || 新角色数据(名), function (错, 阶们, 标) {
        var 该 = 草稿.角色[名] || (草稿.角色[名] = 新角色数据(名));
        if (!错 && 标 && ((标.标签 || []).length || (标.待确认 || []).length)) {
          var 标果 = 收标签(草稿, 名, (标.标签 || []).concat(标.待确认 || []));
          if (标果 && 标果.标签.length) 有标签数++;
        }
        if (!错 && 阶们) {
          该.阶段 = (该.阶段 || []).map(function (x) {
            var 中 = 阶们.filter(function (y) { return String(y.名) === String(x.名) })[0];
            return 中 ? Object.assign({}, x, {
              行为: 中.行为 || x.行为, 称呼: 中.称呼 || x.称呼, 台词: 中.台词 || x.台词, 边界: 中.边界 || x.边界
            }, 中.性格变化 ? { 性格变化: Object.assign({}, 中.性格变化, x.性格变化) } : {}) : x;
          });
          /* 拆了子档的父档：系统把空着的子档字段用父档内容补上 */
          该.阶段.forEach(function (x) {
            if (!x || !x.子档 || x.子档.开 !== true || !Array.isArray(x.子档.档们)) return;
            x.子档.档们.forEach(function (子) {
              字段们().forEach(function (f) {
                if (!String(子[f[0]] == null ? '' : 子[f[0]]).trim()) 子[f[0]] = String(x[f[0]] == null ? '' : x[f[0]]);
              });
            });
          });
        }
        setTimeout(一位, 0);
      });
    }
    一位();
  }

  function 动一下(动作, 钮) {
    if (亲密边界情境操作(动作, 钮)) return;
    if (!草稿) return;
    var 卡 = (钮 && 钮.getAttribute) ? String(钮.getAttribute('data-rs-card') || '') : '';
    if (动作 === 'cancel' || 动作 === 'close') { 内嵌取消还原(); return }
    if (动作 === 'undo-save') {
      var 退 = 撤销上次保存();
      if (!退.ok) { 界面.提示 = 退.话; 画(); return }
      草稿 = 退.数据;
      界面.提示 = '已回到上一次保存前的样子 —— 检查一下，点「✓ 确定保存」写回（不点就什么都不变）';
      画(); return;
    }
    if (动作 === 'tab') {
      界面.页签 = String(钮.getAttribute('data-rs-tab') || '人物');
      界面.提示 = '';
      画(); return;
    }
    if (动作 === 'daily-reset') {
      草稿.日常 = 规范日常(草稿.日常);
      草稿.日常.阈值 = 深(日常默认阈值);
      草稿.日常.倍率 = 深(日常默认倍率);
      草稿.日常.性别规则 = 'hetero';
      草稿.日常.主角性别 = '';
      草稿.日常.注入上限 = 500;
      草稿.日常.契合 = 深(日常默认契合);
      草稿.日常.冲突 = 深(日常默认冲突);
      界面.提示 = '已恢复出厂：阈值 20 / 150 / 250 / 330，倍率 1 / 1.1 / 1.25 / 1.5 / 1.8，' +
        '性别「异性向」，契合 4 组 + 冲突 4 组。标签库、属性、每个人物都没动。';
      画(); return;
    }
    if (动作 === 'tag-reset') {
      var 旧d = 规范日常(草稿.日常);
      var 新d = 默认日常();
      /* 只重置「标签体系」这几样；作者配过的属性 / 主角标签 / 阈值 / 启用状态原样留着 */
      新d.启用 = 旧d.启用;
      新d.属性列表 = 旧d.属性列表;
      新d.主角标签 = 旧d.主角标签;
      新d.主角标签可选 = 旧d.主角标签可选;
      新d.主角标签数 = 旧d.主角标签数;
      新d.阈值 = 旧d.阈值;
      新d.倍率 = 旧d.倍率;
      新d.性别规则 = 旧d.性别规则;
      新d.主角性别 = 旧d.主角性别;
      新d.注入上限 = 旧d.注入上限;
      草稿.日常 = 新d;
      /* 人物标签只去掉「不在新库里」的词；偏好按新权重重算 */
      Object.keys(草稿.角色 || {}).forEach(function (n) {
        var r = 草稿.角色[n];
        if (!r) return;
        if (Array.isArray(r.标签)) r.标签 = r.标签.filter(function (t) { return 新d.标签库.indexOf(t) >= 0 });
        if (r.偏好自动 !== false && Array.isArray(r.标签)) r.日常偏好 = 推导偏好(r.标签, 新d.标签权重, 属性们(新d));
      });
      界面.提示 = '标签库已恢复默认 ' + 新d.标签库.length + ' 个（权重按默认表重算，契合/冲突恢复默认）。' +
        '人物、变量都没动。';
      画(); return;
    }
    if (动作 === 'tag-toggle') {
      var 谁t = String(界面.标签人 || '') || Object.keys(草稿.角色 || {})[0] || '';
      var 标t = String(钮.getAttribute('data-rs-tag') || '');
      var rr = 草稿.角色 && 草稿.角色[谁t];
      if (!rr || !标t) return;
      草稿.日常 = 规范日常(草稿.日常);
      if (!Array.isArray(rr.标签)) rr.标签 = [];
      var 位 = rr.标签.indexOf(标t);
      if (位 >= 0) rr.标签.splice(位, 1); else rr.标签.push(标t);
      rr.标签自动 = false;
      if (rr.偏好自动 !== false) rr.日常偏好 = 推导偏好(rr.标签, 草稿.日常.标签权重, 属性们(草稿.日常));
      界面.提示 = '「' + 谁t + '」的标签：' + (rr.标签.join('、') || '（空）');
      画(); return;
    }
    if (动作 === 'tag-add') {
      var 新t = String(界面.新标签 || '').trim().slice(0, 12);
      if (!新t) { 界面.提示 = '先输入标签名'; 画(); return }
      var 日a = 规范日常(草稿.日常);
      if (日a.标签库.indexOf(新t) >= 0) { 界面.提示 = '标签「' + 新t + '」已经在库里了'; 画(); return }
      草稿.日常 = 日a;
      草稿.日常.标签库.push(新t);
      草稿.日常.标签权重[新t] = {};
      属性们(日a).forEach(function (a) { 草稿.日常.标签权重[新t][a] = 0 });
      界面.新标签 = '';
      界面.提示 = '已加标签「' + 新t + '」—— 去权重表给它填权重';
      画(); return;
    }
    if (动作 === 'tag-del') {
      var 删t = String(钮.getAttribute('data-rs-tag') || '');
      草稿.日常 = 规范日常(草稿.日常);
      if (!删t) return;
      草稿.日常.标签库 = 草稿.日常.标签库.filter(function (t) { return t !== 删t });
      delete 草稿.日常.标签权重[删t];
      草稿.日常.主角标签 = (草稿.日常.主角标签 || []).filter(function (t) { return t !== 删t });
      Object.keys(草稿.角色 || {}).forEach(function (n) {
        var r3 = 草稿.角色[n];
        if (Array.isArray(r3.标签)) r3.标签 = r3.标签.filter(function (t) { return t !== 删t });
        if (r3.偏好自动 !== false && Array.isArray(r3.标签)) r3.日常偏好 = 推导偏好(r3.标签, 草稿.日常.标签权重, 属性们(草稿.日常));
      });
      界面.提示 = '已删标签「' + 删t + '」（人物标签 / 主角标签 / 权重表一起清了）';
      画(); return;
    }
    if (动作 === 'npc-tags-clear') {
      if (!卡 || !草稿.角色[卡]) return;
      草稿.角色[卡].标签 = [];
      草稿.角色[卡].标签自动 = false;
      if (草稿.角色[卡].偏好自动 !== false) 草稿.角色[卡].日常偏好 = {};
      界面.提示 = '已清空「' + 卡 + '」的标签（保存后不会再从人设解析）';
      画(); return;
    }
    if (动作 === 'preset-apply') {
      草稿.日常 = 规范日常(草稿.日常);
      var 预名0 = 界面.预设选 || 草稿.日常.当前预设 || (草稿.日常.开场白预设[0] && 草稿.日常.开场白预设[0].名) || '';
      var 预果 = 应用预设(草稿, 预名0);
      界面.提示 = 预果.话;
      画(); return;
    }
    if (动作 === 'preset-save') {
      草稿.日常 = 规范日常(草稿.日常);
      var 预果2 = 另存预设(草稿, 界面.新预设名 || '');
      界面.提示 = 预果2.话;
      if (预果2.ok) 界面.新预设名 = '';
      画(); return;
    }
    if (动作 === 'pair-add') {
      var 配类0 = String(钮.getAttribute('data-rs-kind') || '契合');
      草稿.日常 = 规范日常(草稿.日常);
      var 库0 = 草稿.日常.标签库;
      var 已有0 = 草稿.日常[配类0] || [];
      /* **原来这里永远推 [库[0], 库[1]]** —— 而默认配对里已经有这一对，
         `规范日常` 会去重，于是「点了什么都没变」，还因为重画跳回顶部。
         现在找第一对「还没配过」的组合。 */
      var 候选 = null;
      for (var x0 = 0; x0 < 库0.length && !候选; x0++) {
        for (var y0 = x0 + 1; y0 < 库0.length; y0++) {
          var a0 = 库0[x0], b0 = 库0[y0];
          var 重0 = 已有0.some(function (p) { return (p[0] === a0 && p[1] === b0) || (p[0] === b0 && p[1] === a0) });
          if (!重0) { 候选 = [a0, b0, 0.1]; break }
        }
      }
      if (!候选) {
        界面.提示 = '所有标签组合都配过了（' + 库0.length + ' 个标签）—— 先删一条，或者去标签库加个新词';
        画(); return;
      }
      草稿.日常[配类0].push(候选);
      界面.提示 = '加了一组：' + 候选[0] + ' × ' + 候选[1] + '（改标签或系数都行）';
      画(); return;
    }
    if (动作 === 'pair-del') {
      var 配类1 = String(钮.getAttribute('data-rs-kind') || '契合');
      var 配序1 = Number(钮.getAttribute('data-rs-pair-i'));
      草稿.日常 = 规范日常(草稿.日常);
      if (Array.isArray(草稿.日常[配类1]) && 配序1 >= 0 && 配序1 < 草稿.日常[配类1].length) 草稿.日常[配类1].splice(配序1, 1);
      画(); return;
    }
    if (动作 === 'attr-add') {
      草稿.日常 = 规范日常(草稿.日常);
      if (草稿.日常.属性列表.length >= 10) { 界面.提示 = '最多 10 个日常属性'; 画(); return }
      var 新a = 属性们(草稿.日常).indexOf('见识') < 0 ? '见识' : ('属性' + (草稿.日常.属性列表.length + 1));
      while (属性们(草稿.日常).indexOf(新a) >= 0) 新a += '_';
      草稿.日常.属性列表.push({ 名: 新a, 初值: 0, 小: 0, 大: 999 });
      Object.keys(草稿.日常.标签权重 || {}).forEach(function (t) { 草稿.日常.标签权重[t][新a] = 0 });
      Object.keys(草稿.角色 || {}).forEach(function (n) { var r4 = 草稿.角色[n]; if (!r4.日常偏好 || typeof r4.日常偏好 !== 'object') r4.日常偏好 = {}; if (r4.日常偏好[新a] === undefined) r4.日常偏好[新a] = 0 });
      界面.提示 = '已加属性「' + 新a + '」—— 改个名字、填初值与偏好';
      画(); return;
    }
    if (动作 === 'attr-del') {
      草稿.日常 = 规范日常(草稿.日常);
      if (草稿.日常.属性列表.length <= 3) { 界面.提示 = '日常属性至少 3 个（现在 ' + 草稿.日常.属性列表.length + ' 个）'; 画(); return }
      var i删a = Number(钮.getAttribute('data-rs-attr'));
      var 删a = 草稿.日常.属性列表[i删a] ? String(草稿.日常.属性列表[i删a].名) : '';
      if (!删a) return;
      草稿.日常.属性列表.splice(i删a, 1);
      Object.keys(草稿.日常.标签权重 || {}).forEach(function (t) { delete 草稿.日常.标签权重[t][删a] });
      Object.keys(草稿.角色 || {}).forEach(function (n) { if (草稿.角色[n].日常偏好) delete 草稿.角色[n].日常偏好[删a] });
      界面.提示 = '已删属性「' + 删a + '」（权重列 / 偏好列一起清；保存时变量也清）';
      画(); return;
    }
    if (动作 === 'ai-persona') {
      if (!卡 || 界面.忙) return;
      界面.忙 = 卡;
      界面.提示 = 'AI 正在补「' + 卡 + '」的详细人设…';
      画();
      AI生成人设(卡, 草稿.角色[卡] || 新角色数据(卡), function (错, 人) {
        界面.忙 = '';
        if (错) { 界面.提示 = '生成失败：' + 错; 画(); return }
        var 该 = 草稿.角色[卡] || (草稿.角色[卡] = 新角色数据(卡));
        收人设(该, 人);
        var 标果 = null;
        if (人 && ((人.标签 || []).length || (人.待确认标签 || []).length)) 标果 = 收标签(草稿, 卡, (人.标签 || []).concat(人.待确认标签 || []));
        界面.提示 = '「' + 卡 + '」的详细人设补好了（作者已写的保留' + (标果 && (标果.标签 || []).length ? ('；识别/建议标签 ' + 标果.标签.length + ' 个') : '；没识别到标签，可手动选') + '）—— 看一下再保存';
        画();
      });
      return;
    }
    if (动作 === 'stage-reload') {
      /* 就在原地重读，不再让作者「去美化页点一下」（那句话本身就是我们写错的） */
      界面.提示 = '正在重新读取阶段表…';
      画();
      载入阶段表(function (ok) {
        if (!界面.盒) return;
        界面.提示 = ok
          ? ('阶段表读到了：' + 范围文())
          : '还是读不到 —— prototype/数值常量.json 缺了或坏了（找制作者补文件，不是你的操作问题）';
        if (ok && 草稿) {
          Object.keys(草稿.角色 || {}).forEach(function (名) { 草稿.角色[名] = 规范角色数据(名, 草稿.角色[名]) });
        }
        画();
      });
      return;
    }
    if (动作 === 'import-persona') {
      if (卡) 人设开[卡] = true;
      从人物词条导入人设().then(function (r) {
        if (卡) 人设开[卡] = true;
        /* 导入按钮在顶部、没有具体卡；按导入结果把相关角色的详细人设块展开，作者才看得到补了什么 */
        if (r && Array.isArray(r.角色们)) r.角色们.forEach(function (名) { if (名) 人设开[String(名)] = true });
        界面.提示 = (r && r.话) || '导入完成';
        画();
      }).catch(function (e) { 界面.提示 = '导入失败：' + ((e && e.message) || e); 画() });
      return;
    }
    if (动作 === 'new-role') {
      界面.页签 = '人物';          /* 从标签/日常点进来时，先切到能填资料的那一页 */
      界面.新角色 = { 名: '', 别名: '', 介绍: '', 人设: {}, 展开: false, 错: '' };
      界面.提示 = '';
      画(); return;
    }
    if (动作 === 'new-role-cancel') { 界面.新角色 = null; 画(); return }
    if (动作 === 'new-role-ok') {
      var 新 = 界面.新角色 || { 名: '', 别名: '' };
      新建角色(新.名, 新.别名, 新.人设, 新.介绍).then(function (r) {
        if (!r || !r.ok) {
          界面.新角色 = 界面.新角色 || { 名: '', 别名: '', 介绍: '', 人设: {}, 错: '' };
          界面.新角色.错 = (r && r.话) || '新建失败';
          画(); return;
        }
        界面.新角色 = null;
        界面.提示 = r.话;
        界面.聚焦 = String(r.角色 || '');
        画();
        setTimeout(function () {
          try {
            var 框 = document.querySelector('[data-rs-card="' + (r.角色 || '') + '"] .rs-meta .rs-in, [data-rs-card="' + (r.角色 || '') + '"] .rs-meta input');
            if (框 && 框.focus) 框.focus();
          } catch (e) {}
        }, 30);
      }).catch(function (e) { if (界面.新角色) 界面.新角色.错 = '新建失败：' + ((e && e.message) || e); 画() });
      return;
    }
    /* 场合与人物演出：增删后重画，并按角色名等值找回原编辑器保持展开 */
    function 场合重画(角色名, 聚焦序) {
      画();
      setTimeout(function () {
        try {
          var 编辑器们 = document.querySelectorAll('details.rs-context-editor');
          for (var j = 0; j < 编辑器们.length; j++) {
            var 编辑器 = 编辑器们[j];
            if (编辑器.getAttribute('data-rs-card') !== 角色名) continue;
            编辑器.open = true;
            if (聚焦序 != null) {
              var 场合输入们 = 编辑器.querySelectorAll('[data-rs-context-k]');
              for (var k = 0; k < 场合输入们.length; k++) {
                if (Number(场合输入们[k].getAttribute('data-rs-context-i')) !== 聚焦序) continue;
                var 行 = 场合输入们[k].closest('.rs-context-item');
                if (行) 行.open = true;
                if (场合输入们[k].focus) 场合输入们[k].focus();
                break;
              }
            }
            break;
          }
        } catch (e) {}
      }, 30);
    }
    if (动作 === 'context-add' || 动作 === 'context-del') {
      if (!卡 || !草稿.角色[卡]) return;
      var 情境提示上限 = 20;
      var 情境目标 = 草稿.角色[卡];
      if (!Array.isArray(情境目标.情境提示)) 情境目标.情境提示 = [];
      var 情境提示列 = 情境目标.情境提示;
      if (动作 === 'context-add') {
        if (情境提示列.length >= 情境提示上限) {
          界面.提示 = '场合与人物演出最多 ' + 情境提示上限 + ' 条';
          return;
        }
        情境提示列.push({ 节点ID列表: [], 表现阶段: [], 事实旗标: [], 提示: '' });
        界面.提示 = '已新增第 ' + 情境提示列.length + ' 条场合演出，可直接编辑';
        场合重画(卡, 情境提示列.length - 1);
        return;
      }
      var 情境删除序 = Number(钮.getAttribute('data-rs-context-i'));
      if (!Number.isInteger(情境删除序) || 情境删除序 < 0 || 情境删除序 >= 情境提示列.length) return;
      情境提示列.splice(情境删除序, 1);
      界面.提示 = '已删除第 ' + (情境删除序 + 1) + ' 条场合演出';
      场合重画(卡, null);
      return;
    }
    if (动作 === 'custom-add') {
      if (!卡 || !草稿.角色[卡]) return;
      人设开[卡] = true;
      if (!草稿.角色[卡].人设 || typeof 草稿.角色[卡].人设 !== 'object') 草稿.角色[卡].人设 = 规范人设({});
      var 列加 = Array.isArray(草稿.角色[卡].人设.自定义) ? 草稿.角色[卡].人设.自定义 : (草稿.角色[卡].人设.自定义 = []);
      列加.push({ 名: '', 内容: '' });
      画(); return;
    }
    if (动作 === 'custom-del') {
      if (!卡 || !草稿.角色[卡]) return;
      var i删 = Number(钮.getAttribute('data-rs-custom-i'));
      var 列删 = (草稿.角色[卡].人设 && Array.isArray(草稿.角色[卡].人设.自定义)) ? 草稿.角色[卡].人设.自定义 : null;
      if (列删 && i删 >= 0 && i删 < 列删.length) { 列删.splice(i删, 1); 画(); }
      return;
    }
    if (动作 === 'add-card') {
      var 有 = Object.keys(草稿.角色 || {});
      var 候 = 角色清单().filter(function (x) { return 有.indexOf(x) < 0 });
      var 名 = 候[0] || ('角色' + (有.length + 1));
      草稿.角色[名] = 新角色数据(名);
      界面.提示 = 候[0] ? '' : '提示：这个名字可以点上面的下拉换成变量表 / 人物词条里的角色';
      画(); return;
    }
    if (动作 === 'del-card') {
      if (!卡) return;
      /* D11：二选一，禁止半删 */
      var 做删 = function (方式) {
        return 删除角色(卡, 方式).then(function (r) {
          界面.提示 = (r && r.话) || '已删除';
          界面.聚焦 = '';
          画();
        }).catch(function (e) { 界面.提示 = '删除失败：' + ((e && e.message) || e); 画() });
      };
      var 说明 = '「' + 卡 + '」二选一（别删一半）：' + C0 + C0 +
        '· 仅删人设：删掉 关系阶段表现 里这位 + 人物词条里的自动小节；好感度_ / 关系_ 变量、人物词条正文都留着。' + C0 +
        '· 连变量与词条一起删：再把 好感度_ / 关系_ 变量和那个人物词条一起删（注入 / 快照条目自动清）。';
      if (typeof 开时间框 === 'function') {
        try {
          开时间框({
            题: '删掉「' + 卡 + '」？', 说明: 说明,
            按钮: [
              { 文: '取消' },
              { 文: '仅删人设', 做: function () { 做删('仅删人设') } },
              { 文: '连变量与词条一起删', 主: true, 做: function () { 做删('连变量与词条一起删') } }
            ]
          });
          return;
        } catch (e) {}
      }
      try {
        if (typeof confirm === 'function' && confirm(说明 + C0 + C0 + '确定 = 连变量与词条一起删；取消 = 不动')) 做删('连变量与词条一起删');
      } catch (e2) {}
      return;
    }
    if (动作 === 'ai-one') { AI一位(卡); return }
    if (动作 === 'ai-all') { AI全部(); return }
    if (动作 === 'save') { 保存(); return }
  }

  /* ---------------- 事件（document 级，只挂一次） ---------------- */
  function 在框里(t) {
    try {
      var 盒 = 界面.盒 || document.getElementById('rs-dlg');
      if (!盒 || !t) return false;
      if (盒 === t) return true;
      return !!(盒.contains && 盒.contains(t));
    } catch (e) { return false }
  }
  try {
    /* <details> 的 toggle 不冒泡 —— 捕获阶段记住每张角色卡的展开状态 */
    document.addEventListener('toggle', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      if (t.getAttribute('data-rs-persona')) 人设开[t.getAttribute('data-rs-persona')] = !!t.open;
      /* 新建角色里「九项」那一折：重画后不能自己合上（作者填到一半会以为内容丢了） */
      if (t.getAttribute('data-rs-new-more') && 界面.新角色) 界面.新角色.展开 = !!t.open;
    }, true);
  } catch (e) {}
  try {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      /* 入口按钮（只在 galgame 的「数值与难度」面板里出现） */
      var 开钮 = t.closest('[data-rs-open]');
      if (开钮) { if (ev.preventDefault) ev.preventDefault(); 打开(); return }
      /* 导图渲染后（选中节点 / 展开高级）补一轮只读档位提示 —— 只读、不改数据 */
  try {
    document.addEventListener('click', function () {
      setTimeout(function () { try { 刷新档位提示() } catch (e) {} }, 80);
    }, true);
  } catch (e) {}
  /* 门槛「按角色当前阶段填 EJS」：只填框、不保存 —— 还是作者点存 */
      var 填钮 = t.closest('[data-rs-gate-fill]');
      if (填钮) {
        if (ev.preventDefault) ev.preventDefault();
        try {
          var 父 = 填钮.parentNode;
          var 角选 = 父 ? 父.querySelector('[data-rs-gate-role]') : null;
          var 档选 = 父 ? 父.querySelector('[data-rs-gate-stage]') : null;
          var 角 = 角选 ? String(角选.value || '') : '';
          var 档 = 档选 ? String(档选.value || '') : '';
          var ejs = 门槛EJS(角, 档);
          if (!ejs) { 说('没找到这一档的条件（阶段表或角色没读到）'); return }
          var 框 = document.querySelector('input[data-gfi="门槛.ejs"]');
          if (!框) { 说('没找到门槛的 EJS 输入框 —— 展开「高级：EJS」再点'); return }
          框.value = ejs;
          框.dispatchEvent(new Event('input', { bubbles: true }));
          框.dispatchEvent(new Event('change', { bubbles: true }));
          说('已填：' + ejs + '（记得存一次）');
        } catch (e) { 说('填不进 EJS：' + ((e && e.message) || e)) }
        return;
      }
      if (!在框里(t) && !t.closest('#rs-dlg')) return;
      var 钮 = t.closest('[data-rs-act]');
      if (!钮) return;
      if (ev.preventDefault) ev.preventDefault();
      动一下(String(钮.getAttribute('data-rs-act') || ''), 钮);
    });
    /* 日常预览 canvas：悬停看属性贡献与阈值（提示盒由 日常悬停 维护） */
    document.addEventListener('mousemove', function (ev) { try { 日常悬停(ev) } catch (e) {} });
    document.addEventListener('input', function (ev) {
      if (在框里(ev.target)) { 读入(ev.target); return }
      /* 导图里的输入（门槛 EJS / 条件说明 / 变量幅度）—— 只刷新只读档位提示，不写数据 */
      try { if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-rs-gate-stage')) return } catch (e) {}
      刷新档位提示();
    });
    document.addEventListener('change', function (ev) {
      if (在框里(ev.target)) { 读入(ev.target); return }
      try {
        var t = ev.target;
        /* 门槛「一键填」：换角色时把阶段下拉换成这一位的 6~12 档 */
        if (t && t.getAttribute && t.getAttribute('data-rs-gate-role')) {
          var 父 = t.parentNode;
          var 档选 = 父 ? 父.querySelector('[data-rs-gate-stage]') : null;
          if (档选) {
            var 档们 = 门槛档选项(String(t.value || ''));
            var 值 = 档们.map(function (x) { return '<option value="' + 逃(x.名) + '">' + 逃(x.名) + (x.区间 ? '（' + 逃(x.区间) + '）' : '') + '</option>' }).join('');
            try { 档选.innerHTML = 值 } catch (e0) {}
          }
          return;
        }
      } catch (e1) {}
      刷新档位提示();
    });
    /* Esc = 关掉（和别的自绘框一个规矩） */
    document.addEventListener('keydown', function (ev) {
      if (!ev || (ev.key !== 'Escape' && ev.keyCode !== 27)) return;
      if (界面.盒) {
        if (界面.嵌入) {
          var 焦 = document.activeElement;
          if (!焦 || !界面.盒.contains || !界面.盒.contains(焦) || ev.defaultPrevented) return;
        }
        内嵌取消还原();
        if (ev.preventDefault) ev.preventDefault()
      }
    });
  } catch (e) {}

  /* ============================================================
     档位标注（只读）：导图里凡 好感度_<角色> 的数值输入 / EJS 条件，
     实时显示「值 → 档名（区间）·子档名」。**只提示，不新增档位设置。**
     ============================================================ */
  function 角色名从变量(变量名) {
    var m = /^好感度_(.+)$/.exec(String(变量名 == null ? '' : 变量名).trim());
    return m ? m[1] : '';
  }
  /* 纯函数：从一段文字 / EJS 里认出 好感度_<角色> + 数字，给出档位文案 */
  function 档位提示们(文本) {
    var 文 = String(文本 == null ? '' : 文本);
    var 出 = [], 有 = {};
    function 加(角色, 值) {
      if (!角色) return;
      var k = 角色 + '|' + 值;
      if (有[k]) return;
      有[k] = 1;
      var t = 档位话(角色, 值);
      if (t) 出.push(t);
    }
    var re = /getvar\(\s*['"](好感度_[^'"]+)['"]\s*\)\s*(?:>=|<=|>|<|==|=|≥|≤|≠)\s*(-?\d+)/g;
    var m;
    while ((m = re.exec(文)) !== null) 加(角色名从变量(m[1]), m[2]);
    var re2 = /(好感度_[^\s'"，,、)）;；]+)\s*(?:>=|<=|>|<|==|=|≥|≤|≠|\+|-)\s*(-?\d+)/g;
    while ((m = re2.exec(文)) !== null) 加(角色名从变量(m[1]), m[2]);
    return 出.slice(0, 8);
  }
  /* 在输入框旁边维护一个只读提示（没有就要一个，空文案就删掉） */
  function 提示盒(el, 文案) {
    if (!el || !el.parentNode) return null;
    var 找 = null;
    try {
      var 下一 = el.nextSibling;
      if (下一 && 下一.nodeType === 1 && 下一.getAttribute && 下一.getAttribute('data-rs-hint')) 找 = 下一;
    } catch (e) {}
    if (!文案) { if (找 && 找.parentNode) 找.parentNode.removeChild(找); return null }
    var 盒 = 找;
    if (!盒) {
      盒 = document.createElement('span');
      盒.className = 'rs-hint';
      盒.setAttribute('data-rs-hint', '1');
      盒.title = '只读提示：按「💗 人物好感设定」的档位算出来的，不在这里改档位';
      try { if (el.insertAdjacentElement) el.insertAdjacentElement('afterend', 盒); else el.parentNode.insertBefore(盒, el.nextSibling) }
      catch (e) { try { el.parentNode.appendChild(盒) } catch (e2) { return null } }
    }
    盒.textContent = 文案;
    return 盒;
  }
  /* 扫一遍导图里的输入框，把只读档位提示刷新出来（不写任何数据） */
  function 刷新档位提示() {
    var 数了 = 0;
    try {
      if (typeof document === 'undefined' || !document.querySelectorAll) return 0;
      /* 阶段表还没载入（导图页没去过美化页 / 没打开过阶段表现弹窗）：先读一次生成物，读完再刷 */
      if (!阶段表().length) {
        载入阶段表(function (ok) { if (ok) { try { 刷新档位提示() } catch (e) {} } });
        return 0;
      }
      ['input[data-gfi="门槛.ejs"]', 'textarea[data-gfi="门槛.ejs"]', '#st-dlg-手写ejs', 'input[data-gfi="门槛.说明"]', 'textarea[data-gfi="门槛.说明"]'].forEach(function (sel) {
        var els = [];
        try { els = document.querySelectorAll(sel) } catch (e) {}
        for (var i = 0; i < els.length; i++) {
          var 们 = 档位提示们(els[i].value);
          if (提示盒(els[i], 们.join('；'))) 数了++;
        }
      });
      var 幅们 = [];
      try { 幅们 = document.querySelectorAll('[data-gfi$=".幅度"]') } catch (e) {}
      for (var k = 0; k < 幅们.length; k++) {
        var 幅 = 幅们[k], 盒 = 幅.parentNode;
        for (var up = 0; up < 4 && 盒; up++) {
          if (盒.querySelector && 盒.querySelector('.st-fx-var')) break;
          盒 = 盒.parentNode;
        }
        var 选变 = (盒 && 盒.querySelector) ? 盒.querySelector('.st-fx-var') : null;
        var 选向 = (盒 && 盒.querySelector) ? 盒.querySelector('.st-fx-dir') : null;
        var 角色 = 角色名从变量(选变 ? String(选变.value || '') : '');
        var 数 = String(幅.value == null ? '' : 幅.value).trim();
        if (!角色 || !数) { 提示盒(幅, ''); continue }
        var 向 = 选向 ? String(选向.value || '') : '';
        var 文 = ((向 === '=' || 向 === '==') ? 档位话(角色, 数) : ('好感度_' + 角色 + ' ' + 向 + 数 + '（变化量，最终档看运行时值）'));
        if (提示盒(幅, 文)) 数了++;
      }
    } catch (e) {}
    return 数了;
  }

  /* ============================================================
     关系_ 口径统一（2026-10-19）：以阶段表六档（死敌/仇视/寻常/交好/信任/知心）为准。
     旧五档（陌生/普通/好感/亲密/决裂）只做兼容映射，新生成一律六档；
     **不覆盖已有卡值** —— 只在判据里把旧名当同义名。
     ============================================================ */
  var 旧关系映射 = { '陌生': '寻常', '普通': '交好', '好感': '信任', '亲密': '知心', '决裂': '死敌', '熟人': '交好', '陌路': '寻常', '路人': '寻常' };
  function 规范关系值(值) {
    var v = String(值 == null ? '' : 值).trim();
    if (!v) return '';
    var 表 = 档名们();
    if (表.indexOf(v) >= 0) return v;
    return 旧关系映射[v] || v;
  }
  function 是决裂(值) { return 规范关系值(值) === '死敌' }
  /* 兼容旧卡值的关系条件（EJS）：变量名 + 档类（决裂/非决裂/亲密/好感以上/普通以上）→ 条件文本。
     旧五档当同义名一起排除/放行；只含 getvar 比较 字面量。 */
  function 关系条件兼容(变量名, 档类) {
    var v = 'getvar("' + String(变量名 || '') + '")';
    var 六 = 档名们();
    if (!六.length) return '';
    var 档 = String(档类 == null ? '' : 档类).trim();
    var 别名 = function (新) {
      var 出 = [新];
      Object.keys(旧关系映射).forEach(function (旧) { if (旧关系映射[旧] === 新) 出.push(旧) });
      return 出;
    };
    var 除 = function (新们) {
      var 排 = [];
      新们.forEach(function (新) { 别名(新).forEach(function (x) { if (排.indexOf(x) < 0) 排.push(x) }) });
      return 排.map(function (x) { return v + ' !== "' + x + '"' }).join(' && ');
    };
    if (档 === '决裂') return 除(['仇视', '寻常', '交好', '信任', '知心']);
    if (档 === '非决裂') return v + ' !== "死敌" && ' + v + ' !== "决裂"';
    if (档 === '普通以上') return 除(['死敌', '仇视', '寻常']);
    if (档 === '好感以上') return 除(['死敌', '仇视', '寻常', '交好']);
    if (档 === '亲密') return 除(['死敌', '仇视', '寻常', '交好', '信任']);
    var 新 = 旧关系映射[档] || 档;
    return v + ' === "' + 新 + '"';
  }

  /* ---------------- 出口 ---------------- */
  var API = {
    数据键: 数据键,
    阶段表: 阶段表, 载入阶段表: 载入阶段表, 档名们: 档名们, 区间文: 区间文, 范围文: 范围文, 字段们: 字段们,
    是g卡: 是g卡,
    角色清单: 角色清单,
    读数据: 读数据, 新角色数据: 新角色数据, 规范角色数据: 规范角色数据, 写卡数据: 写卡数据,
    规范注入范围: 规范注入范围, 读注入范围: 读注入范围, 关系节点们: 关系节点们,
    生成在场守卫: 生成在场守卫, 生成情境在场守卫: 生成情境在场守卫, 注入范围诊断: 注入范围诊断, 保存注入范围: 保存注入范围,
    当前阶段: 当前阶段, 当前表现档: 当前表现档, 查档: 查档, 档位话: 档位话, 档位提示们: 档位提示们, 刷新档位提示: 刷新档位提示,
    吃好感: 吃好感,
    有效档们: 有效档们, 表现档名们: 表现档名们, 子档开: 子档开, 子档问题: 子档问题, 自动子档: 自动子档, 拆父档: 拆父档, 修补子档: 修补子档,
    规范关系值: 规范关系值, 是决裂: 是决裂, 关系条件兼容: 关系条件兼容, 旧关系映射: 旧关系映射,
    生成亲密边界常驻: 生成亲密边界常驻, 是系统亲密边界条目: 是系统亲密边界条目,
    生成亲密边界EJS: 生成亲密边界EJS, 移除亲密边界段: 移除亲密边界段, 刷新亲密边界段: 刷新亲密边界段,
    生成注入EJS: 生成注入EJS, 生成情境提示EJS: 生成情境提示EJS, 判定条件们: 判定条件们, 生成快照正文: 生成快照正文,
    规范阶段性格变化: 规范阶段性格变化, 刷新性格变化段: 刷新性格变化段,
    规范情境提示: 规范情境提示, 读角色情境提示: 读角色情境提示, 保存角色情境提示: 保存角色情境提示,
    /* 两套共用的那个标题（2026-10-28）：`好感·<角色>·每轮注入`。
       暴露出去是为了让门禁能断言「普通卡算出来的标题 === 这边算出来的标题」——
       只在这里各写一遍就等于没共用。 */
    注入题: 注入题, 是注入题: 是注入题,
    变量清单: 变量清单, 确保变量: 确保变量,
    门槛EJS: 门槛EJS,
    /* 推进器（2026-10-21）：一条 visibility:restricted 的 EJS，
       玩家看不到、AI 看得到。只在「好感够近但过不去门槛」时说话。 */
    推进器EJS: 推进器EJS, 同步推进器: 同步推进器,
    从图取事件: 从图取事件, 节点档位: 节点档位, 门槛表: 门槛表, 需级: 需级,
    期望条目: 期望条目, 写入: 写入,
    体检项: 体检项, 修复项: 修复项,
    AI提示词: AI提示词, 解AI结果: 解AI结果, AI生成: AI生成,
    人设字段们: 人设字段们, 规范人设: 规范人设, 普通向人设: 普通向人设,
    截到: 截到,
    人设小节起: 人设小节起, 人设小节止: 人设小节止, 人设小节标题: 人设小节标题,
    生成人设小节: 生成人设小节, 提取人设小节: 提取人设小节, 替换人设小节: 替换人设小节,
    /* 两个页签的渲染（门禁要用真 HTML 验；不导出就只能查源码字符串，等于没验） */
    画标签页: 画标签页, 画日常页: 画日常页,
    新建角色: 新建角色, 删除角色: 删除角色, 解析别名: 解析别名, 角色名规则: 角色名规则,
    解析人设标签: 解析人设标签, 一致性冲突: 一致性冲突, 用词条修人设: 用词条修人设, 用我写的修词条: 用我写的修词条,
    从人物词条导入人设: 从人物词条导入人设, 人设摘要行: 人设摘要行,
    自定义内容上限: 自定义内容上限, 自定义摘要条数: 自定义摘要条数,
    规范日常: 规范日常, 默认日常: 默认日常, 日常默认标签库: 日常默认标签库, 日常默认属性: 日常默认属性, 日常档们: 日常档们, 日常注入题: 日常注入题,
    /* 主角那三格（2026-10-21 夜）：日常模组页要读要写，所以把规范化函数一起放出来。
       原来只在文件内部用 —— 页面自己再写一份长度截断，就会出现「页面能存 800 字、卡里只留 600」。 */
    规范主角: 规范主角, 主角有内容: 主角有内容, 主角上限: 主角上限,
    /* 2026-10-22 夜：主角落成 4 个变量 + 1 条注入条目 —— 界面和门禁都要能问「该建哪些」 */
    主角变量清单: 主角变量清单, 生成主角EJS: 生成主角EJS, 期望主角条目: 期望主角条目, 同步主角: 同步主角,
    主角可选: 主角可选, 主角标签初值: 主角标签初值, 归标签: 归标签,
    解析标签: 解析标签, 推导偏好: 推导偏好, 印象明细: 印象明细, 档位判定: 档位判定, 匹配系数: 匹配系数,
    性别兼容: 性别兼容, 应用预设: 应用预设, 另存预设: 另存预设, 属性范围: 属性范围, 重算日常变量: 重算日常变量,
    有效阈值: 有效阈值, 规范单人阈值: 规范单人阈值,
    日常默认预设: 日常默认预设, 日常默认范围: 日常默认范围,
    日常注入EJS: 日常注入EJS, 日常变量清单: 日常变量清单, 确保日常变量: 确保日常变量, 清理日常变量: 清理日常变量, 同步日常: 同步日常,
    阈值序列: 阈值序列, 属性们: 属性们, 属性初值: 属性初值, 找日常引用: 找日常引用,
    画日常预览: 画日常预览, 日常悬停: 日常悬停, 日常色: 日常色,
    找人名词条: 找人名词条, 同步人设小节: 同步人设小节, 清理旧人设快照: 清理旧人设快照,
    人设AI提示词: 人设AI提示词, 解人设AI结果: 解人设AI结果, AI生成人设: AI生成人设, 收人设: 收人设,
    画对话框: 画对话框, 打开: 打开, 关本框: 关本框, 当前盒: 当前盒, 画: 画,
    画人物页: 画人物页, 画标签页: 画标签页, 画日常页: 画日常页,
    嵌入: 嵌入, 收嵌入: 收嵌入,
    人设开: function () { return 人设开; }, 读入: 读入,
    撤销上次保存: 撤销上次保存, 上次保存前: function () { return 上次保存前 },
    草稿: function () { return 草稿 },
    界面: 界面
  };
  try { if (typeof window !== 'undefined') window.关系阶段 = API } catch (e) {}
  /* 体检钩子（storymap-linked 的 跑体检 / 体检修 / 体检全修 用 typeof 认） */
  try { window.关系阶段体检项 = 体检项 } catch (e) {}
  try {
    window.关系阶段修一项 = function (项) {
      if (!是g卡()) return { ok: false, 话: '只对 galgame 卡生效' };
      return 修复项(项);
    };
  } catch (e) {}
})();
