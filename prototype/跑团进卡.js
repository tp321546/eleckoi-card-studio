/* ============================================================
   跑团进卡.js · 把跑团配置安全落地进卡（7 字符串变量 + 契约 EJS +
   极简守密人演法 + 协议隐藏正则 + 零剧透公开词条）
   ============================================================ */
(function (根) {
  'use strict';

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 是数组(x) { return Array.isArray(x); }
  function 是对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  var 变量描述表 = {
    '契约_动作': { 说明: '跑团程序注入给 AI 的本轮玩家动作定性描述（零数字）' },
    '契约_档': { 说明: '跑团程序注入给 AI 的骰点成败档位或暗骰定性描述（零数字）' },
    '契约_必写': { 说明: '跑团程序注入给 AI 的必须演出后果与已揭示线索（零数字）' },
    '契约_禁写': { 说明: '跑团程序注入给 AI 的禁写红线（禁数字/禁剧透未解锁真相）' },
    '契约_场景': { 说明: '跑团程序注入给 AI 的当前场景氛围与人物外部征兆（零数字）' },
    '契约_现状': { 说明: '跑团程序注入给 AI 的角色当前状态与标签光环定性描述（零数字）' },
    '_trpg_ckpt': { 说明: '跑团前端混淆同步检查点（程序专用，严禁 AI 读写或改写）' }
  };

  function 变量定义() {
    var names = (根 && 根.跑团内核 && 根.跑团内核.TRPG_VARS) || Object.keys(变量描述表);
    return names.map(function (name, idx) {
      return {
        id: 'trpg-var-' + (idx + 1),
        名: name,
        title: name,
        类型: 'string',
        type: 'string',
        初值: '',
        defaultValue: '',
        readMode: 'on_demand',
        说明: (变量描述表[name] && 变量描述表[name].说明) || '跑团程序运行变量',
        更新规则: '由程序维护。AI 不得调用 eleckoi_apply_variable_patch 或以其他方式直接写入此变量。',
        updateRule: '由程序维护。AI 不得调用 eleckoi_apply_variable_patch 或以其他方式直接写入此变量。'
      };
    });
  }

  function EJS契约词条() {
    var body = [
      '<% var _a = getvar(\'契约_动作\') || \'\', _d = getvar(\'契约_档\') || \'\', _m = getvar(\'契约_必写\') || \'\', _f = getvar(\'契约_禁写\') || \'\', _s = getvar(\'契约_场景\') || \'\', _st = getvar(\'契约_现状\') || \'\'; if (_a || _d || _m || _s || _st) { %>',
      '【本轮跑团演出契约】',
      '<% if (_s) { %>场景：<%= _s %>',
      '<% } %><% if (_st) { %>现状：<%= _st %>',
      '<% } %><% if (_a) { %>玩家动作：<%= _a %>',
      '<% } %><% if (_d) { %>程序判定：<%= _d %>',
      '<% } %><% if (_m) { %>必须演出：<%= _m %>',
      '<% } %><% if (_f) { %>严禁越界：<%= _f %>',
      '<% } %><% } %>'
    ].join('\n');
    return {
      id: 'trpg-contract',
      short: 'C_TRPG_CONTRACT',
      title: '跑团·本轮演出契约',
      board: 'concept',
      sub: 'code',
      flags: ['ondemand', 'public'],
      content: { mode: 'ejs', role: 'standard' },
      hint: '每轮生成跑团剧情回复前必读本条，获取当前场景、角色现状、骰点判定与禁写契约。',
      hintUse: true,
      aliases: [],
      importance: 1,
      body: body
    };
  }

  function 守密人演法词条(pack) {
    var title = 文(pack && pack.名称) || '跑团冒险';
    var body = [
      '【守密人演法 · ' + title + '】\n',
      '一、程序结算、守密人纯演：全部骰点、属性、资源与线索门槛归前端程序硬结算，你只负责沉浸式演出场景、人物与后果，绝不在正文写出任何骰子点数、属性或生命理智数字。\n',
      '二、绝对尊重玩家自由：玩家可随时自由对话、盘问细节、绕道探索、提出奇思妙想或与任意在场人物即兴互动。严禁强行把玩家锁进二选一或三选一轨道，严禁替玩家代做决定。\n',
      '三、活人演出与感官细节：落笔前先代入当下处境与人物心理，写出在场人物各自的顾虑、脾气、说话停顿、小动作与环境声色气息；拒绝干巴播报设定或油滑金句。严格遵守每轮【本轮跑团演出契约】，只演已揭示线索，绝不剧透未解真相。\n',
      '四、协议标签约定（自动判定无需玩家点技能）：若纯对话中玩家主动搜查、套话、潜行、动手、涉险或直面诡异，自动判断合适技能并在悬念处停笔，于末尾独占一行输出 @@CHK 技能|难度|事件@@；若玩家在自由对话中走往相邻地点或引起状态小变化，可附 @@EVT 场景|地点名@@ 或 @@EVT 旗标|名|true@@。若局面有多种方向需要启发，可在末行可选附 @@O 灵感一｜灵感二｜灵感三@@ 作为参考，绝非强制，对话自然推进时也可不写。'
    ].join('');
    return {
      id: 'trpg-rule',
      short: 'C_TRPG_RULE',
      title: '跑团·守密人演法',
      board: 'concept',
      sub: 'rule',
      flags: ['always', 'public'],
      content: { mode: 'plain_text', role: 'standard' },
      hint: '',
      hintUse: false,
      aliases: [],
      importance: 2,
      body: body
    };
  }

  function 协议剥离正则() {
    return {
      id: 'trpg-strip-protocol',
      name: '跑团协议隐藏',
      pattern: '(?:^|\\r?\\n)[ \\t]*@@(?:CHK|EVT)[^@\\r\\n]{1,220}@@[ \\t]*(?=\\r?\\n|$)',
      replacement: '',
      targets: ['AiOutput'],
      enabled: true,
      displayOnly: true,
      promptOnly: false,
      runOnEdit: true,
      order: 92
    };
  }

  function 场景与人物公开词条计划(pack) {
    var list = [];
    ((pack && pack.场景) || []).forEach(function (sc, idx) {
      if (!sc || !文(sc.id) || !文(sc.name)) return;
      var lines = ['【公开场景氛围】' + 文(sc.atmo || sc.name)];
      if (文(sc.npc_tell)) lines.push('【人物外部征兆】' + 文(sc.npc_tell));
      lines.push('（注意：此处仅含玩家肉眼可见的表层氛围，切勿剧透任何隐藏线索真相或判定门槛。）');
      list.push({
        id: 'trpg-scene-' + 文(sc.id),
        short: 'E_TRPG_SC_' + (idx + 1),
        title: '跑团公开场景·' + 文(sc.name),
        board: 'entity',
        sub: 'place',
        flags: ['keyword', 'public'],
        content: { mode: 'plain_text', role: 'standard' },
        hint: '',
        hintUse: false,
        aliases: [文(sc.name)],
        importance: 3,
        body: lines.join('\n')
      });
    });
    ((pack && pack.人物) || []).forEach(function (npc, idx) {
      if (!npc || !文(npc.id) || !文(npc.name)) return;
      var lines = ['【人物公开档案 · ' + 文(npc.name) + (文(npc.role) ? ('（' + 文(npc.role) + '）') : '') + '】'];
      if (文(npc.public_appearance)) lines.push('外貌与印象：' + 文(npc.public_appearance));
      if (文(npc.voice_and_manner)) lines.push('言谈与习惯：' + 文(npc.voice_and_manner));
      if (文(npc.known_gossip)) lines.push('镇上公开传闻：' + 文(npc.known_gossip));
      lines.push('（注意：此档仅含外人初见可知的公开面貌与人物声口，严禁提前剧透任何未解锁的幕后真相。）');
      var al = [文(npc.name)].concat(文(npc.role) ? [文(npc.role)] : []).concat(是数组(npc.aliases) ? npc.aliases.map(文) : [])
        .filter(function (x, i, a) { return x && a.indexOf(x) === i; });
      list.push({
        id: 'trpg-npc-' + 文(npc.id),
        short: 'E_TRPG_NPC_' + (idx + 1),
        title: '跑团公开人物·' + 文(npc.name),
        board: 'entity',
        sub: 'character',
        flags: ['keyword', 'public'],
        content: { mode: 'plain_text', role: 'standard' },
        hint: '',
        hintUse: false,
        aliases: al,
        importance: 3,
        body: lines.join('\n')
      });
    });
    return list;
  }

  function 计划(pack, opts) {
    var o = opts || {};
    var entries = [守密人演法词条(pack), EJS契约词条()];
    if (o.含公开场景词条) entries = entries.concat(场景与人物公开词条计划(pack));
    return {
      variables: 变量定义(),
      entries: entries,
      regexes: [协议剥离正则()]
    };
  }

  async function 落地(pack, 依赖) {
    var deps = 依赖 || {};
    var plan = 计划(pack, { 含公开场景词条: !!deps.含公开场景词条 });

    if (typeof deps.upsertVar === 'function') {
      plan.variables.forEach(function (v) { deps.upsertVar(v); });
    }
    if (typeof deps.saveVars === 'function') await deps.saveVars();

    if (typeof deps.upsertEntry === 'function') {
      for (var i = 0; i < plan.entries.length; i++) {
        await deps.upsertEntry(plan.entries[i]);
      }
    }

    if (typeof deps.upsertRegex === 'function') {
      plan.regexes.forEach(function (r) { deps.upsertRegex(r); });
    }
    if (typeof deps.saveRegex === 'function') await deps.saveRegex();

    if (typeof deps.saveCard === 'function') await deps.saveCard();
    return { ok: true, plan: plan };
  }

  var API = {
    变量定义: 变量定义,
    EJS契约词条: EJS契约词条,
    守密人演法词条: 守密人演法词条,
    协议剥离正则: 协议剥离正则,
    场景与人物公开词条计划: 场景与人物公开词条计划,
    计划: 计划,
    落地: 落地
  };

  try { if (根) 根.跑团进卡 = API; } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API; } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
