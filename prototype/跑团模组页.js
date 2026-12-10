/* ============================================================
   跑团模组页.js · 独立「🎲 跑团板块」作者工坊（与战斗模组严格互斥）
   ------------------------------------------------------------
   四层渐进架构（ELE-023 全表可视化完备）：
     · 互斥守卫条：已启用战斗模组时禁止双开，一键引导去关闭战斗模组
     · Layer 1：4 套基础框架卡片（套用规则+示例故事 / 仅规则骨架 / 清空示例）
     · Layer 2：全量零代码受控表（场景与出口/热点四档效果/三层线索/特技/道具/标签/
                人物/威胁/时钟/牌堆/结局/多开场路线/属性资源/预设 + AI 补丁导入）
     · Layer 3：折叠高级底层积木工坊（骰制/比较器/暴击/骰池规则/干涉开关与资源/孤儿重映射）
     · 实时 6 项 0-Token 门禁条 + 真随机效果模拟与 @@EVT/@@CHK 协议沙盒
   ============================================================ */
(function (根) {
  'use strict';

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d == null ? 0 : d); }
  function 整数(x, d) { return Math.round(数(x, d)); }
  function 是数组(x) { return Array.isArray(x); }
  function 是对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; } }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function 问(说明) {
    try { return (typeof 根.问 === 'function') ? 根.问(说明) : ''; } catch (e) { return ''; }
  }
  function 模(名) { return 根 && 根[名] ? 根[名] : null; }

  var 本地状态 = {
    脏: false,
    选场景: 0,
    AI补丁文本: '',
    AI补丁预览: null,
    AI补丁错: '',
    模拟预设索引: 0,
    模拟热点索引: 0,
    模拟结果: null,
    模拟协议文本: '',
    模拟协议结果: null,
    展开表: {}
  };

  function 战斗冲突() {
    var B = 模('战斗模组判据');
    var card = (根.CARDINFO && 是对象(根.CARDINFO)) ? 根.CARDINFO : null;
    return !!(B && typeof B.有战斗模组 === 'function' && card && B.有战斗模组(card));
  }

  function 读设置() {
    var card = (根.CARDINFO && 是对象(根.CARDINFO)) ? 根.CARDINFO : {};
    if (card.跑团模组 && 是对象(card.跑团模组)) {
      var pack = 深(card.跑团模组);
      var K = 模('跑团内核');
      if (K) (pack.场景 || []).forEach(K.兼容旧进场效果);
      return pack;
    }
    var lib = 模('跑团规则库');
    var base = lib ? lib.取框架('coc7e', { 含示例: true }) : { 启用: false, 版本: 1, 格式: 'eleckoi.trpg-pack', 框架: 'coc7e' };
    base.启用 = false;
    return base;
  }

  function 写设置(pack, o) {
    var opts = o || {};
    if (!根.CARDINFO || !是对象(根.CARDINFO)) 根.CARDINFO = {};
    根.CARDINFO.跑团模组 = 深(pack);
    本地状态.脏 = true;
    try {
      if (根.待应用 && typeof 根.待应用.记 === 'function') {
        根.待应用.记('trpg', '「跑团板块」已修改，点击「应用到卡里」写入变量、EJS与正则', 应用到卡);
      }
    } catch (e) {}
    if (!opts.不保存卡 && 根.STORE && 根.STORE.live && typeof 根.STORE.saveCard === 'function') {
      try { 根.STORE.saveCard(); } catch (e2) {}
    }
    if (!opts.不重画) 刷新当前页();
  }

  function 刷新当前页() {
    var box = typeof document !== 'undefined' ? document.getElementById('trpg') : null;
    if (box) 进入(box);
  }

  function 采集展开态(el) {
    if (!el || typeof el.querySelectorAll !== 'function') return;
    Array.prototype.forEach.call(el.querySelectorAll('details[data-fold-id]'), function (d) {
      var fid = d.getAttribute('data-fold-id');
      if (fid) 本地状态.展开表[fid] = !!d.open;
    });
  }

  function 展开属性(fid, defOpen) {
    var isOpen = Object.prototype.hasOwnProperty.call(本地状态.展开表, fid) ? !!本地状态.展开表[fid] : !!defOpen;
    return ' data-fold-id="' + esc(fid) + '"' + (isOpen ? ' open' : '');
  }

  function 下拉选项(列, 当前, 空话) {
    var cur = 文(当前);
    var out = [];
    if (空话 != null) out.push('<option value=""' + (cur ? '' : ' selected') + '>' + esc(空话) + '</option>');
    var seen = {};
    if (cur && !(列 || []).some(function (x) { return (typeof x === 'string' ? x : x.id) === cur; })) {
      out.push('<option value="' + esc(cur) + '" selected>' + esc(cur) + '（已缺失）</option>');
      seen[cur] = 1;
    }
    (列 || []).forEach(function (x) {
      var id = typeof x === 'string' ? x : 文(x && x.id);
      var name = typeof x === 'string' ? x : (文(x && (x.name || x.title || x.label)) || id);
      if (!id || seen[id]) return;
      seen[id] = 1;
      out.push('<option value="' + esc(id) + '"' + (id === cur ? ' selected' : '') + '>' + esc(name) + '</option>');
    });
    if (!out.length) out.push('<option value="">（当前为空）</option>');
    return out.join('');
  }

  /* ---------------- 统一效果列表编辑器 (17+ Effect Atoms) ---------------- */
  var 效果操作表 = [
    { id: 'mod_resource', name: '增减资源 (mod_resource)' },
    { id: 'unlock_clue', name: '解锁线索 (unlock_clue)' },
    { id: 'pollute_clue', name: '误导线索 (pollute_clue)' },
    { id: 'heal_polluted', name: '清误导 (heal_polluted)' },
    { id: 'tick_clock', name: '推进时钟 (tick_clock)' },
    { id: 'add_tag', name: '添加状态标签 (add_tag)' },
    { id: 'remove_tag', name: '移除标签 (remove_tag)' },
    { id: 'grant_item', name: '获得道具 (grant_item)' },
    { id: 'consume_item', name: '消耗道具 (consume_item)' },
    { id: 'move_scene', name: '切换场景 (move_scene)' },
    { id: 'switch_phase', name: '切探索/遭遇 (switch_phase)' },
    { id: 'set_zone', name: '调整遭遇距带 (set_zone)' },
    { id: 'delta_money', name: '增减货币 (delta_money)' },
    { id: 'damage_threat', name: '削减敌势 (damage_threat)' },
    { id: 'interrupt_intent', name: '打断敌意 (interrupt_intent)' },
    { id: 'grant_ability', name: '习得特技 (grant_ability)' },
    { id: 'set_flag', name: '设置旗标 (set_flag)' },
    { id: 'draw_deck', name: '抽取牌堆 (draw_deck)' },
    { id: 'trigger_ending', name: '触发结局 (trigger_ending)' },
    { id: 'enqueue_followup', name: '连带检定 (enqueue_followup)' },
    { id: 'emit_contract', name: '附演出提示 (emit_contract)' }
  ];

  function 效果操作目标表(pack, op) {
    if (op === 'mod_resource') return { kind: 'select', list: pack.资源 || [], empty: '选资源' };
    if (op === 'tick_clock') return { kind: 'select', list: pack.时钟 || [], empty: '选时钟' };
    if (op === 'unlock_clue' || op === 'pollute_clue') return { kind: 'select', list: pack.线索 || [], empty: '选线索' };
    if (op === 'heal_polluted') return { kind: 'select', list: [{ id: '*', name: '全部已误导线索 (*)' }].concat(pack.线索 || []), empty: '选目标' };
    if (op === 'add_tag' || op === 'remove_tag') return { kind: 'select', list: pack.标签 || [], empty: '选标签' };
    if (op === 'grant_item' || op === 'consume_item') return { kind: 'select', list: pack.道具 || [], empty: '选道具' };
    if (op === 'move_scene') return { kind: 'select', list: pack.场景 || [], empty: '选场景' };
    if (op === 'grant_ability') return { kind: 'select', list: pack.特技 || [], empty: '选特技' };
    if (op === 'draw_deck') return { kind: 'select', list: pack.牌堆 || [], empty: '选牌堆' };
    if (op === 'trigger_ending') return { kind: 'select', list: pack.结局 || [], empty: '选结局' };
    if (op === 'enqueue_followup') return { kind: 'select', list: pack.技能 || [], empty: '选连带技能' };
    if (op === 'set_flag') return { kind: 'flag' };
    if (op === 'switch_phase') return { kind: 'phase' };
    if (op === 'set_zone') return { kind: 'zone' };
    if (op === 'damage_threat' || op === 'delta_money') return { kind: 'delta_only' };
    if (op === 'interrupt_intent') return { kind: 'none' };
    return { kind: 'text' };
  }

  function 效果默认项(pack, op) {
    var opId = 文(op) || 'emit_contract';
    if (opId === 'mod_resource') return { op: 'mod_resource', target: (pack.资源 && pack.资源[0] && pack.资源[0].id) || '', delta: -1 };
    if (opId === 'tick_clock') return { op: 'tick_clock', target: (pack.时钟 && pack.时钟[0] && pack.时钟[0].id) || '', delta: 1 };
    if (opId === 'unlock_clue') return { op: 'unlock_clue', target: (pack.线索 && pack.线索[0] && pack.线索[0].id) || '', tier: 'surface' };
    if (opId === 'pollute_clue') return { op: 'pollute_clue', target: (pack.线索 && pack.线索[0] && pack.线索[0].id) || '' };
    if (opId === 'heal_polluted') return { op: 'heal_polluted', target: '*' };
    if (opId === 'add_tag') return { op: 'add_tag', target: (pack.标签 && pack.标签[0] && pack.标签[0].id) || '', duration: -1 };
    if (opId === 'remove_tag') return { op: 'remove_tag', target: (pack.标签 && pack.标签[0] && pack.标签[0].id) || '' };
    if (opId === 'grant_item' || opId === 'consume_item') return { op: opId, target: (pack.道具 && pack.道具[0] && pack.道具[0].id) || '' };
    if (opId === 'move_scene') return { op: 'move_scene', target: (pack.场景 && pack.场景[0] && pack.场景[0].id) || '' };
    if (opId === 'switch_phase') return { op: 'switch_phase', phase: 'encounter', threat_id: (pack.威胁 && pack.威胁[0] && pack.威胁[0].id) || '' };
    if (opId === 'set_zone') return { op: 'set_zone', step: 'closer' };
    if (opId === 'delta_money') return { op: 'delta_money', delta: -1 };
    if (opId === 'damage_threat') return { op: 'damage_threat', delta: 1 };
    if (opId === 'interrupt_intent') return { op: 'interrupt_intent' };
    if (opId === 'grant_ability') return { op: 'grant_ability', target: (pack.特技 && pack.特技[0] && pack.特技[0].id) || '' };
    if (opId === 'draw_deck') return { op: 'draw_deck', target: (pack.牌堆 && pack.牌堆[0] && pack.牌堆[0].id) || '', count: 1 };
    if (opId === 'trigger_ending') return { op: 'trigger_ending', target: (pack.结局 && pack.结局[0] && pack.结局[0].id) || '' };
    if (opId === 'set_flag') return { op: 'set_flag', target: 'flag_new' };
    if (opId === 'enqueue_followup') return { op: 'enqueue_followup', skill: (pack.技能 && pack.技能[0] && pack.技能[0].id) || '', difficulty: 'regular', reason: '突发余波冲击' };
    return { op: 'emit_contract', text: '补写一段演出提示' };
  }

  function 解析效果属主数组(pack, ownerPath, ensureCreate) {
    var segs = String(ownerPath || '').split(':');
    var root = segs[0];
    if (root === 'sc') {
      var sc = (pack.场景 || [])[Number(segs[1])];
      if (!sc) return null;
      if (ensureCreate && !是数组(sc.on_enter)) sc.on_enter = [];
      return sc.on_enter || [];
    }
    if (root === 'hz') {
      var sc2 = (pack.场景 || [])[本地状态.选场景];
      var hz = sc2 && sc2.hotzones && sc2.hotzones[Number(segs[1])];
      var deg = segs[2];
      if (!hz || !deg) return null;
      if (ensureCreate) {
        hz.outcomes = hz.outcomes || {};
        if (!是数组(hz.outcomes[deg])) hz.outcomes[deg] = [];
      }
      return (hz.outcomes && hz.outcomes[deg]) || [];
    }
    if (root === 'it') {
      var it = (pack.道具 || [])[Number(segs[1])];
      if (!it) return null;
      if (ensureCreate && !是数组(it.effects)) it.effects = [];
      return it.effects || [];
    }
    if (root === 'ab') {
      var ab = (pack.特技 || [])[Number(segs[1])];
      if (!ab) return null;
      if (ensureCreate && !是数组(ab.effects)) ab.effects = [];
      return ab.effects || [];
    }
    if (root === 'npc') {
      var npc = (pack.人物 || [])[Number(segs[1])];
      if (!npc) return null;
      if (ensureCreate && !是数组(npc.assist_effects)) npc.assist_effects = [];
      return npc.assist_effects || [];
    }
    if (root === 'th') {
      var th = (pack.威胁 || [])[Number(segs[1])];
      if (!th) return null;
      if (segs[2] === 'on_defeat') {
        if (ensureCreate && !是数组(th.on_defeat)) th.on_defeat = [];
        return th.on_defeat || [];
      }
      if (ensureCreate) {
        th.intents = (th.intents && th.intents.length) ? th.intents : [{ telegraph: '', effects: [] }];
        if (!是数组(th.intents[0].effects)) th.intents[0].effects = [];
      }
      return (th.intents && th.intents[0] && th.intents[0].effects) || [];
    }
    if (root === 'ck') {
      var ck = (pack.时钟 || [])[Number(segs[1])];
      if (!ck) return null;
      if (ensureCreate && !是数组(ck.on_full)) ck.on_full = [];
      return ck.on_full || [];
    }
    if (root === 'dk') {
      var dk = (pack.牌堆 || [])[Number(segs[1])];
      var card = dk && dk.cards && dk.cards[Number(segs[3])];
      if (!card) return null;
      if (ensureCreate && !是数组(card.effects)) card.effects = [];
      return card.effects || [];
    }
    if (root === 'res') {
      var rs = (pack.资源 || [])[Number(segs[1])];
      var rKey = segs[2];
      if (!rs || (rKey !== 'on_shock' && rKey !== 'on_limit')) return null;
      if (ensureCreate && !是数组(rs[rKey])) rs[rKey] = [];
      return rs[rKey] || [];
    }
    return null;
  }

  function 渲染效果列表(pack, list, ownerPath, labelText) {
    var arr = 是数组(list) ? list : [];
    var h = '<div class="trpg-ef-box"><div class="trpg-ef-head"><span>' + esc(labelText) + '（' + arr.length + ' 条）</span>' +
      '<button type="button" class="run-btn ghost" data-trpg-ef-add="' + esc(ownerPath) + '">＋ 添加效果</button></div>';
    arr.forEach(function (ef, ei) {
      if (!ef || !是对象(ef)) return;
      var op = 文(ef.op) || 'emit_contract';
      var tSpec = 效果操作目标表(pack, op);
      h += '<div class="trpg-ef-row">' +
        '<select class="trpg-sel" data-trpg-ef-op="' + esc(ownerPath) + '" data-ei="' + ei + '">' + 下拉选项(效果操作表, op) + '</select>';
      if (tSpec.kind === 'select') {
        var curTgt = op === 'enqueue_followup' ? (ef.skill || ef.target || '') : (ef.target || '');
        h += '<select class="trpg-sel" data-trpg-ef-target="' + esc(ownerPath) + '" data-ei="' + ei + '">' + 下拉选项(tSpec.list, curTgt, tSpec.empty) + '</select>';
      } else if (tSpec.kind === 'flag') {
        h += '<input type="text" class="trpg-inp" data-trpg-ef-target="' + esc(ownerPath) + '" data-ei="' + ei + '" value="' + esc(ef.target || ef.flag || '') + '" placeholder="旗标名如 door_open">';
      } else if (tSpec.kind === 'phase') {
        h += '<select class="trpg-sel" data-trpg-ef-target="' + esc(ownerPath) + '" data-ei="' + ei + '">' + 下拉选项([{ id: 'explore', name: '探索 (explore)' }, { id: 'encounter', name: '遭遇 (encounter)' }], ef.phase || ef.target || 'explore') + '</select>';
        if ((ef.phase || ef.target) === 'encounter') {
          h += '<select class="trpg-sel" data-trpg-ef-extra="' + esc(ownerPath) + '" data-ei="' + ei + '">' + 下拉选项(pack.威胁 || [], ef.threat_id || '', '选威胁') + '</select>';
        }
      } else if (tSpec.kind === 'zone') {
        var zVal = ef.step ? ('step:' + ef.step) : ('zone:' + (ef.zone || ef.target || 'near'));
        h += '<select class="trpg-sel" data-trpg-ef-target="' + esc(ownerPath) + '" data-ei="' + ei + '">' +
          下拉选项([
            { id: 'step:closer', name: '迫近一格 (closer)' },
            { id: 'step:farther', name: '拉开一格 (farther)' },
            { id: 'zone:engaged', name: '直入近身 (engaged)' },
            { id: 'zone:near', name: '退回中距 (near)' },
            { id: 'zone:far', name: '退守远程 (far)' }
          ], zVal) + '</select>';
      } else if (tSpec.kind === 'text') {
        h += '<input type="text" class="trpg-inp" data-trpg-ef-extra="' + esc(ownerPath) + '" data-ei="' + ei + '" value="' + esc(ef.text || ef.target || '') + '" placeholder="定性演出提示（禁数字）">';
      }
      if (op === 'mod_resource' || op === 'tick_clock' || op === 'damage_threat' || op === 'delta_money') {
        h += '<input type="number" class="trpg-num" data-trpg-ef-val="' + esc(ownerPath) + '" data-ei="' + ei + '" value="' + esc(ef.delta != null ? ef.delta : (op === 'mod_resource' || op === 'delta_money' ? -1 : 1)) + '" title="增减值">';
      } else if (op === 'add_tag') {
        h += '<input type="number" class="trpg-num" data-trpg-ef-val="' + esc(ownerPath) + '" data-ei="' + ei + '" value="' + esc(ef.duration != null ? ef.duration : -1) + '" title="持续轮数(-1永久)">';
      } else if (op === 'unlock_clue') {
        h += '<select class="trpg-sel" data-trpg-ef-extra="' + esc(ownerPath) + '" data-ei="' + ei + '">' + 下拉选项([{ id: 'surface', name: '表层(surface)' }, { id: 'truth', name: '真相(truth)' }], ef.tier || 'surface') + '</select>';
      } else if (op === 'enqueue_followup') {
        h += '<input type="text" class="trpg-inp" data-trpg-ef-extra="' + esc(ownerPath) + '" data-ei="' + ei + '" value="' + esc(ef.reason || '') + '" placeholder="连带缘由">';
      }
      h += '<button type="button" class="run-btn ghost" data-trpg-ef-del="' + esc(ownerPath) + '" data-ei="' + ei + '">删</button></div>';
    });
    h += '</div>';
    return h;
  }

  /* ---------------- 孤儿引用重映射弹窗 ---------------- */
  function 查孤儿(pack) {
    var K = 模('跑团内核');
    return K ? K.查孤儿引用(pack) : [];
  }

  function 映射孤儿(pack, mapping) {
    var K = 模('跑团内核');
    return K ? K.重映射引用(pack, mapping) : { pack: pack, changed: 0 };
  }

  function 候选列表(pack, kind) {
    var map = {
      attr: pack.属性,
      derived: pack.派生,
      resource: pack.资源,
      skill: pack.技能,
      item: pack.道具,
      tag: pack.标签,
      scene: pack.场景,
      clue: pack.线索,
      threat: pack.威胁,
      clock: pack.时钟,
      deck: pack.牌堆,
      ability: pack.特技,
      npc: pack.人物,
      shop: pack.商店,
      ending: pack.结局
    };
    return map[kind] || [];
  }

  function 弹孤儿重映射窗(newPack, orphans, onApply) {
    if (!orphans || !orphans.length || typeof document === 'undefined' || !document.body) {
      onApply(newPack);
      return;
    }
    var unique = [];
    var seen = {};
    orphans.forEach(function (o) {
      var k = o.kind + ':' + o.id;
      if (!seen[k]) { seen[k] = 1; unique.push(o); }
    });
    var mask = document.createElement('div');
    mask.className = 'dlg-mask';
    var rows = unique.map(function (o) {
      var cands = 候选列表(newPack, o.kind);
      return '<div class="trpg-row" style="margin:6px 0">' +
        '<span class="trpg-tag">' + esc(o.kind + ':' + o.id) + '</span>' +
        '<span>→ 改为</span>' +
        '<select class="trpg-sel" data-orphan-map="' + esc(o.kind + ':' + o.id) + '">' +
        下拉选项(cands, '', '— 保持悬空待手改 —') +
        '</select></div>';
    }).join('');
    mask.innerHTML = '<div class="dlg-box">' +
      '<div class="dlg-h">发现 ' + orphans.length + ' 处孤儿引用（自动重映射器）</div>' +
      '<div class="dlg-b"><p class="trpg-note">切换规则骨架或删除字段后，以下已有剧情/热点仍引用旧名字。选好新目标后一次自动批量替换：</p>' + rows + '</div>' +
      '<div class="dlg-f">' +
      '<button type="button" class="run-btn" data-om-ok="1">自动重映射并应用</button>' +
      '<button type="button" class="run-btn ghost" data-om-cancel="1">直接保留原引用</button>' +
      '</div></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      if (e.target.closest('[data-om-ok]')) {
        var mapping = {};
        Array.prototype.forEach.call(mask.querySelectorAll('[data-orphan-map]'), function (sel) {
          if (sel.value) mapping[sel.getAttribute('data-orphan-map')] = sel.value;
        });
        var res = 映射孤儿(newPack, mapping);
        mask.remove();
        onApply(res.pack);
      } else if (e.target.closest('[data-om-cancel]')) {
        mask.remove();
        onApply(newPack);
      }
    });
  }

  /* ---------------- 业务动作 ---------------- */
  function 套用框架(frameworkId, 含示例) {
    if (战斗冲突()) return { ok: false, 错: '当前卡已启用战斗模组，请先在战斗规则页关闭后再启用跑团板块' };
    var lib = 模('跑团规则库');
    if (!lib) return { ok: false, 错: '跑团规则库未加载' };
    var cur = 读设置();
    var next = lib.取框架(frameworkId, { 含示例: 含示例 !== false });
    if (含示例 === false && cur && (cur.场景 && cur.场景.length || cur.线索 && cur.线索.length)) {
      if (文(cur.名称)) next.名称 = cur.名称;
      next.场景 = 深(cur.场景 || []);
      next.线索 = 深(cur.线索 || []);
      next.威胁 = 深(cur.威胁 || []);
      next.时钟 = 深(cur.时钟 || []);
      next.牌堆 = 深(cur.牌堆 || []);
      next.人物 = 深(cur.人物 || []);
      next.结局 = 深(cur.结局 || []);
      if (是对象(cur.开场路线)) next.开场路线 = 深(cur.开场路线);
      if (是数组(cur.道具) && cur.道具.length) next.道具 = 深(cur.道具);
      next.开场白 = cur.开场白 || '';
    }
    next.启用 = true;
    var orphans = 查孤儿(next);
    if (orphans.length && typeof document !== 'undefined') {
      弹孤儿重映射窗(next, orphans, function (fixed) { 写设置(fixed); });
      return { ok: true, pendingRemap: true };
    }
    写设置(next);
    return { ok: true, pack: next };
  }

  function 清空示例() {
    var lib = 模('跑团规则库');
    if (!lib) return;
    var cur = 读设置();
    var cleaned = lib.清空示例故事(cur);
    cleaned.启用 = cur.启用 !== false;
    写设置(cleaned);
  }

  function 校验当前(pack入) {
    var K = 模('跑团内核');
    if (!K) return { ok: false, issues: [{ level: 'red', gate: 0, msg: '跑团内核未加载' }], redCount: 1, yellowCount: 0 };
    var p = pack入 || 读设置();
    var entries = (根.CARD && 根.CARD.entries) || [];
    return K.校验全部(p, entries);
  }

  function 应用AI补丁(jsonText) {
    var lib = 模('跑团规则库');
    var K = 模('跑团内核');
    if (!lib || !K) return { ok: false, 错: '缺少跑团内核或规则库' };
    var obj;
    try { obj = JSON.parse(String(jsonText || '')); }
    catch (e) { return { ok: false, 错: 'JSON 解析失败：' + e.message }; }
    var out = lib.应用增量补丁(读设置(), obj);
    out.pack.启用 = true;
    var check = K.校验全部(out.pack, (根.CARD && 根.CARD.entries) || []);
    return { ok: true, pack: out.pack, added: out.added, updated: out.updated || {}, check: check };
  }

  async function 应用到卡() {
    if (战斗冲突()) {
      if (typeof 根.说一句 === 'function') 根.说一句('请先关闭战斗模组再应用跑团板块');
      return false;
    }
    var J = 模('跑团进卡');
    var K = 模('跑团内核');
    if (!J || !K) return false;
    var pack = 读设置();
    pack.启用 = true;
    var norm = K.规范化别名(pack);
    pack = norm.pack;
    var preCheck = K.校验全部(pack, (根.CARD && 根.CARD.entries) || [], { strictExport: false });
    if (!preCheck.ok) {
      if (typeof 根.说一句 === 'function') 根.说一句('跑团板块还有 ' + preCheck.redCount + ' 项红错未修，请先处理门禁红灯再应用');
      刷新当前页();
      return false;
    }
    写设置(pack, { 不重画: true, 不保存卡: true });

    var activeSceneTitles = Object.create(null);
    (pack.场景 || []).forEach(function (sc) {
      if (sc && 文(sc.name)) activeSceneTitles['跑团公开场景·' + 文(sc.name)] = true;
    });
    var activeNpcTitles = Object.create(null);
    (pack.人物 || []).forEach(function (npc) {
      if (npc && 文(npc.name)) activeNpcTitles['跑团公开人物·' + 文(npc.name)] = true;
    });

    var deps = {
      含公开场景词条: true,
      upsertVar: function (v) {
        if (typeof 根.VARS === 'undefined' || !根.VARS) return;
        根.VARS.variables = 根.VARS.variables || [];
        var hit = 根.VARS.variables.filter(function (x) { return x && x.title === v.title; })[0];
        if (hit) {
          hit.type = 'string';
          hit.readMode = 'on_demand';
          hit.enabled = true;
          hit.updateRule = v.updateRule;
          hit.updateRuleManual = true;
        } else {
          根.VARS.variables.push({
            id: v.id, title: v.title, objectId: '', enabled: true, type: 'string',
            defaultValue: '', description: v.说明, updateRule: v.updateRule, updateRuleManual: true,
            readMode: 'on_demand', order: 根.VARS.variables.length + 1, conds: []
          });
        }
      },
      saveVars: function () {
        return (根.STORE && typeof 根.STORE.saveVars === 'function') ? 根.STORE.saveVars() : Promise.resolve();
      },
      upsertEntry: async function (en) {
        if (typeof 根.CARD === 'undefined' || !根.CARD || !根.STORE) return;
        var hit = (根.CARD.entries || []).filter(function (x) { return x && x.title === en.title; })[0];
        var payload = {
          title: en.title,
          board: en.board,
          sub: en.sub,
          flags: en.flags || ['public'],
          content: en.content || { mode: 'plain_text', role: 'standard' },
          hint: en.hint || '',
          hintUse: en.hintUse !== false,
          aliases: en.aliases || [],
          importance: en.importance != null ? en.importance : 3,
          body: en.body || ''
        };
        if (hit) {
          Object.assign(hit, payload);
          if (typeof 根.STORE.save === 'function') {
            await 根.STORE.save(hit.short, payload);
          }
        } else if (typeof 根.STORE.create === 'function') {
          await 根.STORE.create(en.board, en.sub, payload, false, null, true);
        }
      },
      upsertRegex: function (r) {
        if (typeof 根.REGEX_RULES === 'undefined') return;
        var hit = 根.REGEX_RULES.filter(function (x) { return x && (x.id === r.id || x.name === r.name); })[0];
        if (hit) Object.assign(hit, r);
        else 根.REGEX_RULES.push(深(r));
      },
      saveRegex: function () {
        return (根.STORE && typeof 根.STORE.saveRegex === 'function') ? 根.STORE.saveRegex(true) : Promise.resolve();
      },
      saveCard: function () {
        return (根.STORE && typeof 根.STORE.saveCard === 'function') ? 根.STORE.saveCard() : Promise.resolve();
      }
    };

    await J.落地(pack, deps);

    /* 清理已改名或删掉场景/人物遗留的旧公开词条 */
    if (根.CARD && 是数组(根.CARD.entries) && 根.STORE && typeof 根.STORE.remove === 'function') {
      var stale = 根.CARD.entries.filter(function (en) {
        if (!en || typeof en.title !== 'string') return false;
        if (en.title.indexOf('跑团公开场景·') === 0 && !activeSceneTitles[en.title]) return true;
        if (en.title.indexOf('跑团公开人物·') === 0 && !activeNpcTitles[en.title]) return true;
        return false;
      });
      for (var si = 0; si < stale.length; si++) {
        try { await 根.STORE.remove(stale[si].short); } catch (e) {}
      }
    }

    /* 若工程当前开场白全为空且跑团配置有开场白，自动填入默认开场（绝不覆盖作者手写开场） */
    if (文(pack.开场白) && 根.OPENINGS && 是数组(根.OPENINGS.items)) {
      var hasAnyOpen = 根.OPENINGS.items.some(function (x) { return x && 文(x.content); });
      if (!hasAnyOpen) {
        if (!根.OPENINGS.items.length) 根.OPENINGS.items.push({ id: 'opening-default', title: '默认开场', content: '' });
        根.OPENINGS.items[0].content = pack.开场白;
        if (根.STORE && typeof 根.STORE.saveOpenings === 'function') {
          try { await 根.STORE.saveOpenings(); } catch (e) {}
        }
      }
    }

    本地状态.脏 = false;
    try { if (根.待应用 && typeof 根.待应用.清 === 'function') 根.待应用.清('trpg'); } catch (e) {}
    if (typeof 根.说一句 === 'function') 根.说一句('跑团板块已写入变量、常驻演法、按需契约 EJS 与协议剥离正则');
    刷新当前页();
    return true;
  }

  function 门禁条HTML(check) {
    var html = '<div class="trpg-gates">' +
      '<span class="trpg-gate ' + (check.ok ? 'ok' : 'bad') + '">' + (check.ok ? '✓ 6 项 0-Token 门禁全绿' : ('✗ ' + check.redCount + ' 项红错待修')) + '</span>' +
      (check.yellowCount ? '<span class="trpg-pill">⚠ ' + check.yellowCount + ' 项黄灯提醒</span>' : '') +
      '<span class="trpg-pill">峰值存档 ' + check.ckptBytes + ' / 1500 B</span>' +
      (check.aliasChanges && check.aliasChanges.length ? '<span class="trpg-pill">别名自动归一 ' + check.aliasChanges.length + ' 处</span>' : '') +
      '</div>';
    if (check.issues && check.issues.length) {
      html += '<ul class="trpg-issue-list">' + check.issues.map(function (it) {
        return '<li class="' + esc(it.level) + '">[' + it.gate + '号门禁] ' + esc(it.msg) + '</li>';
      }).join('') + '</ul>';
    }
    return html;
  }

  function 局部刷门禁条(el, pack) {
    if (!el) return;
    var box = el.querySelector('#trpg-gates-bar');
    if (box) box.innerHTML = 门禁条HTML(校验当前(pack));
  }

  function 补丁统计摘要(preview) {
    if (!preview) return '';
    var mapLabels = {
      attrs: '属性', derived: '派生', resources: '资源', skills: '技能',
      items: '道具', abilities: '特技', tags: '标签', clues: '线索',
      threats: '威胁', clocks: '时钟', decks: '牌堆', scenes: '场景',
      npcs: '人物', shops: '商铺', endings: '结局', presets: '预设'
    };
    var addParts = [], updParts = [];
    Object.keys(mapLabels).forEach(function (k) {
      var av = (preview.added && preview.added[k]) || 0;
      var uv = (preview.updated && preview.updated[k]) || 0;
      if (av > 0) addParts.push(mapLabels[k] + '+' + av);
      if (uv > 0) updParts.push(mapLabels[k] + '↻' + uv);
    });
    return (addParts.length ? ('新增 ' + addParts.join(' / ')) : '无新增') + (updParts.length ? (' · 更新 ' + updParts.join(' / ')) : '');
  }

  /* ---------------- 界面渲染 ---------------- */
  function 渲染(el) {
    if (!el) return;
    采集展开态(el);
    var p = 读设置();
    var conflict = 战斗冲突();
    var lib = 模('跑团规则库');
    var check = 校验当前(p);
    var frameworks = lib ? lib.列表() : [];
    var degLabels = { crit_success: '大成功(crit_success)', success: '成功(success)', partial: '代价成功(partial)', failure: '失败(failure)', crit_failure: '大失败(crit_failure)' };

    var h = '<div class="trpg-wrap">';
    h += '<div class="trpg-head">' +
      '<div><h2 class="trpg-title">🎲 跑团板块（TRPG 零代码工坊）</h2>' +
      '<p class="trpg-sub">规则逻辑由引擎硬结算，AI 只负责依零数字契约演出；所有线索真相物理不进设定库。</p></div>' +
      '<div class="trpg-head-act">' +
      '<label class="trpg-switch"><input type="checkbox" id="trpg-enable"' + (p.启用 ? ' checked' : '') + (conflict ? ' disabled' : '') + '> 启用跑团板块</label>' +
      '<button type="button" class="run-btn" id="trpg-apply-card"' + (conflict ? ' disabled' : '') + '>✦ 应用到卡里' + (本地状态.脏 ? ' *' : '') + '</button>' +
      '</div></div>';

    if (conflict) {
      h += '<div class="trpg-banner bad">⚠ <b>互斥提示</b>：当前作品已启用「⚔ 战斗模组」。同一张卡不能同时启用战斗模组与跑团板块；若要做跑团卡，请先去「战斗规则」关闭战斗模组。<div style="margin-top:8px"><button type="button" class="run-btn ghost" data-trpg-goto-battle="1">前往关闭战斗模组</button></div></div>';
    }

    h += '<div id="trpg-gates-bar">' + 门禁条HTML(check) + '</div>';

    /* Layer 1：4 套基础框架卡片 */
    h += '<section class="trpg-sec"><div class="trpg-sec-h"><h3>一、挑选基础跑团框架（零代码起步）' + 问('选好即可直接出卡开玩；也可只取规则骨架自己写故事，绝不出错。') + '</h3>' +
      '<button type="button" class="run-btn ghost" id="trpg-clear-story"' + (conflict ? ' disabled' : '') + '>🧹 清空示例故事（只留规则骨架）</button></div>' +
      '<div class="trpg-fw-grid">';
    frameworks.forEach(function (fw) {
      var on = p.框架 === fw.id;
      h += '<article class="trpg-fw-card' + (on ? ' on' : '') + '">' +
        '<h4>' + esc(fw.name) + (on ? ' <span class="trpg-badge">当前</span>' : '') + '</h4>' +
        '<p>' + esc(fw.desc) + '</p>' +
        '<div class="trpg-row">' +
        '<button type="button" class="run-btn" data-trpg-fw="' + esc(fw.id) + '" data-demo="1"' + (conflict ? ' disabled' : '') + '>套用规则＋示例故事</button>' +
        '<button type="button" class="run-btn ghost" data-trpg-fw="' + esc(fw.id) + '" data-demo="0"' + (conflict ? ' disabled' : '') + '>仅套用规则骨架</button>' +
        '</div></article>';
    });
    h += '</div></section>';

    /* Layer 2：零代码全量表驱动工坊 */
    h += '<section class="trpg-sec"><div class="trpg-sec-h"><h3>二、零代码自由扩充内容（表驱动 · 全下拉防拼错）' + 问('所有场景出口、四档后果、特技、道具遗物、标签光环、人物、威胁、时钟、牌堆、结局与多开场均通过下拉选择与勾选配置，无需手写 JS。') + '</h3></div>';

    /* 2.0 作品名称、题材外观、自由度、多开场路线与开场白 */
    var themesList = (lib && typeof lib.主题列表 === 'function') ? lib.主题列表() : [];
    var hintModeVal = (p.自由度 && p.自由度.hintMode) || 'fold';
    var grantModeVal = (p.规则 && p.规则.dynamicGrantMode) || 'open';
    var allowStaticVal = !(p.规则 && p.规则.staticStoryEvents === false);
    var allowMoveVal = !(p.自由度 && p.自由度.allowFreeMove === false);
    h += '<div class="trpg-card">' +
      '<div class="trpg-field-grid">' +
      '<label><span>跑团作品标题</span><input type="text" class="trpg-inp" data-trpg-root="名称" value="' + esc(p.名称 || '') + '"></label>' +
      '<label><span>建角方式</span><select class="trpg-sel" data-trpg-jc="mode">' +
      下拉选项([{ id: 'preset', name: '预设角色秒开团' }, { id: 'point_buy', name: '玩家点购自建' }, { id: 'roll', name: '真随机掷属性' }], (p.建角 && p.建角.mode) || 'preset') +
      '</select></label>' +
      '<label><span>视觉题材皮肤</span><select class="trpg-sel" data-trpg-root="主题">' +
      下拉选项(themesList, p.主题 || '', '按框架自动匹配') +
      '</select></label>' +
      '<label><span>行动灵感（@@O）默认策略</span><select class="trpg-sel" data-trpg-free="hintMode">' +
      下拉选项([{ id: 'fold', name: '默认折叠（自由输入优先）' }, { id: 'hide', name: '彻底隐藏（纯自由跑团）' }, { id: 'show', name: '直接展开（新手引导）' }], hintModeVal) +
      '</select></label>' +
      '<label><span>AI 动态成长与剧情变量</span><select class="trpg-sel" data-trpg-rule="dynamicGrantMode">' +
      下拉选项([{ id: 'open', name: '开放（因果门禁 + 奇遇试炼）' }, { id: 'narrative', name: '仅临时外景与约定目标' }, { id: 'disabled', name: '关闭动态内容' }], grantModeVal) +
      '</select></label>' +
      '<label class="trpg-chk" style="align-self:end"><input type="checkbox" data-trpg-rule="staticStoryEvents"' + (allowStaticVal ? ' checked' : '') + '> 允许 AI 直接结算已登记的剧情事件' + 问('关闭后，线索、登记道具、旗标、时钟、登记遭遇及结局由程序结算。AI 移动只可使用条件已满足的地图出口。') + '</label>' +
      '<label class="trpg-chk" style="align-self:end"><input type="checkbox" data-trpg-free-bool="allowFreeMove"' + (allowMoveVal ? ' checked' : '') + '> 允许玩家自由移动出口</label>' +
      '</div>' +
      '<label class="trpg-block-label"><span>开场背景导语（玩家开局第一眼看到的引子）</span><textarea class="trpg-ta" rows="2" data-trpg-root="开场白">' + esc(p.开场白 || '') + '</textarea></label>';

    var openingItems = (根.OPENINGS && 是数组(根.OPENINGS.items)) ? 根.OPENINGS.items : [];
    if (openingItems.length >= 2) {
      h += '<div class="trpg-subhead" style="margin-top:8px"><span>多开场起始场景映射（开场路线）</span></div><div class="trpg-field-grid">';
      openingItems.forEach(function (opItem, oi) {
        var opId = opItem.id || ('opening-' + oi);
        h += '<label><span>' + esc(opItem.title || ('开场 ' + (oi + 1))) + '</span>' +
          '<select class="trpg-sel" data-trpg-openroute="' + esc(opId) + '">' +
          下拉选项(p.场景 || [], (p.开场路线 && p.开场路线[opId]) || '', '默认首个场景') +
          '</select></label>';
      });
      h += '</div>';
    }
    h += '</div>';

    /* 2.1 场景、出口与热点表 */
    var scenes = p.场景 || [];
    if (本地状态.选场景 >= scenes.length) 本地状态.选场景 = 0;
    var curSc = scenes[本地状态.选场景] || null;
    h += '<details class="trpg-fold"' + 展开属性('sec_scenes', true) + '><summary>🗺 场景、相邻出口与热点（共 ' + scenes.length + ' 幕）</summary><div class="trpg-fold-b">' +
      '<div class="trpg-row">' +
      '<select class="trpg-sel" id="trpg-sc-pick">' + scenes.map(function (s, idx) {
        return '<option value="' + idx + '"' + (idx === 本地状态.选场景 ? ' selected' : '') + '>' + esc(s.name || s.id) + '</option>';
      }).join('') + '</select>' +
      '<button type="button" class="run-btn ghost" id="trpg-add-scene">＋ 新增场景</button>' +
      (scenes.length > 1 ? '<button type="button" class="run-btn ghost" id="trpg-del-scene">删除当前场景</button>' : '') +
      '</div>';
    if (curSc) {
      h += '<div class="trpg-field-grid" style="margin-top:8px">' +
        '<label><span>场景名</span><input type="text" class="trpg-inp" data-trpg-sc="name" value="' + esc(curSc.name || '') + '"></label>' +
        '<label><span>在场 NPC 外在征兆（禁写真相）</span><input type="text" class="trpg-inp" data-trpg-sc="npc_tell" value="' + esc(curSc.npc_tell || '') + '"></label>' +
        '<label><span>关联多开场 ID（留空为默认起点）</span><input type="text" class="trpg-inp" data-trpg-sc="opening_id" value="' + esc(curSc.opening_id || '') + '" placeholder="可选：open_id"></label>' +
        '<label class="trpg-chk" style="flex-direction:row;align-items:center;margin-top:18px"><input type="checkbox" data-trpg-sc-bool="safe_rest"' + (curSc.safe_rest !== false ? ' checked' : '') + '> 允许就地安全休整（清误导线索）</label>' +
        '<label class="trpg-chk" style="flex-direction:row;align-items:center;margin-top:18px"><input type="checkbox" data-trpg-sc-bool="on_enter_once"' + (curSc.on_enter_once ? ' checked' : '') + '> 进场效果仅首次触发</label>' +
        '</div>' +
        '<label class="trpg-block-label"><span>场景环境氛围</span><input type="text" class="trpg-inp" data-trpg-sc="atmo" value="' + esc(curSc.atmo || '') + '"></label>' +
        '<div class="trpg-field-grid" style="margin-top:6px">' +
        '<label><span>场景底图代码（#B*，留空仅文字）</span><input type="text" class="trpg-inp" data-trpg-sc="bg" value="' + esc(curSc.bg || '') + '" placeholder="如 #B1（填媒体素材编码）"></label>' +
        '<label><span>纯器乐 BGM 代码（#A*，禁人声）</span><input type="text" class="trpg-inp" data-trpg-sc="bgm" value="' + esc(curSc.bgm || '') + '" placeholder="如 #A1（严禁含人声演唱）"></label>' +
        '<label><span>环境底噪代码（#A*，雨风浪声）</span><input type="text" class="trpg-inp" data-trpg-sc="ambient" value="' + esc(curSc.ambient || '') + '" placeholder="如 #A2（可选叠层环境音）"></label>' +
        '</div>' +
        '<p class="trpg-note" style="margin-top:4px">🎨 媒体编码须对应工程素材库里的 <code>#B*</code>/<code>#A*</code>；跑团 BGM 一律只配纯器乐，6号门禁会标黄提醒误用人声轨道。</p>';

      /* 相邻出口 exits 编辑器 */
      h += '<div class="trpg-subhead" style="margin-top:6px"><span>相邻出口（共 ' + (curSc.exits || []).length + ' 条）</span>' +
        '<button type="button" class="run-btn ghost" id="trpg-add-exit">＋ 添加出口</button></div>';
      (curSc.exits || []).forEach(function (ex, exi) {
        var exTgt = typeof ex === 'string' ? ex : (ex && ex.target) || '';
        var exWhen = typeof ex === 'object' && ex ? (ex.when || '') : '';
        var exHint = typeof ex === 'object' && ex ? (ex.locked_hint || '') : '';
        h += '<div class="trpg-hz-row">' +
          '<select class="trpg-sel" data-trpg-exit="' + exi + '" data-k="target">' + 下拉选项(scenes, exTgt, '选目标场景') + '</select>' +
          '<input type="text" class="trpg-inp" data-trpg-exit="' + exi + '" data-k="when" value="' + esc(exWhen) + '" placeholder="条件如 flag:key（可选）">' +
          '<input type="text" class="trpg-inp" data-trpg-exit="' + exi + '" data-k="locked_hint" value="' + esc(exHint) + '" placeholder="受阻锁定提示（可选）">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-exit="' + exi + '">删</button></div>';
      });

      h += '<details class="trpg-subfold"' + 展开属性('sc_enter_' + 本地状态.选场景, false) + '><summary>🚪 进入该场景时自动效果（' + ((curSc.on_enter || []).length) + ' 条）</summary><div class="trpg-subfold-b">' +
        渲染效果列表(p, curSc.on_enter, 'sc:' + 本地状态.选场景 + ':on_enter', '进场自动结算') +
        '</div></details>';

      h += '<div class="trpg-subhead" style="margin-top:6px"><span>本场景交互热点</span><button type="button" class="run-btn ghost" id="trpg-add-hz">＋ 新增热点</button></div>';
      (curSc.hotzones || []).forEach(function (hz, hi) {
        var firstClue = (hz.outcomes && hz.outcomes.success && hz.outcomes.success[0] && hz.outcomes.success[0].op === 'unlock_clue') ? hz.outcomes.success[0].target : (hz.core_clue || '');
        var kwStr = 是数组(hz.keywords) ? hz.keywords.join(',') : '';
        h += '<div class="trpg-col-card">' +
          '<div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-hz="' + hi + '" data-k="label" value="' + esc(hz.label || '') + '" placeholder="热点按钮文字">' +
          '<select class="trpg-sel" data-trpg-hz="' + hi + '" data-k="skill">' + 下拉选项(p.技能, hz.skill, '选绑定技能') + '</select>' +
          (p.规则 && p.规则.comparator === 'lte_target'
            ? '<select class="trpg-sel" data-trpg-hz="' + hi + '" data-k="difficulty">' + 下拉选项([{ id: 'regular', name: '常规难度' }, { id: 'hard', name: '困难(1/2)' }, { id: 'extreme', name: '极难(1/5)' }], hz.difficulty || 'regular') + '</select>'
            : '<input type="number" class="trpg-num" data-trpg-hz="' + hi + '" data-k="dc" value="' + esc(hz.dc != null ? hz.dc : 12) + '" title="判定难度 DC">') +
          '<select class="trpg-sel" data-trpg-hz="' + hi + '" data-k="clue">' + 下拉选项(p.线索, firstClue, '不绑线索') + '</select>' +
          '<select class="trpg-sel" data-trpg-hz="' + hi + '" data-k="threat_id">' + 下拉选项(p.威胁, hz.threat_id || '', '无遭遇威胁') + '</select>' +
          '<input type="text" class="trpg-inp" data-trpg-hz="' + hi + '" data-k="when" value="' + esc(hz.when || '') + '" placeholder="条件如 flag:key" title="可选显示条件">' +
          '<input type="text" class="trpg-inp" data-trpg-hz="' + hi + '" data-k="locked_hint" value="' + esc(hz.locked_hint || '') + '" placeholder="受阻提示">' +
          '<input type="text" class="trpg-inp" data-trpg-hz="' + hi + '" data-k="keywords" value="' + esc(kwStr) + '" placeholder="口语匹配词(逗号分隔)">' +
          '<label class="trpg-chk"><input type="checkbox" data-trpg-hz="' + hi + '" data-k="blind"' + (hz.blind ? ' checked' : '') + '> 暗骰</label>' +
          '<label class="trpg-chk"><input type="checkbox" data-trpg-hz="' + hi + '" data-k="once"' + (hz.once ? ' checked' : '') + '> 一次性</label>' +
          '<label class="trpg-chk"><input type="checkbox" data-trpg-hz="' + hi + '" data-k="no_roll"' + (hz.no_roll ? ' checked' : '') + '> 免骰直接成</label>' +
          '<label class="trpg-chk"><input type="checkbox" data-trpg-hz="' + hi + '" data-k="impossible"' + (hz.impossible ? ' checked' : '') + '> 禁硬闯</label>' +
          '<button type="button" class="run-btn ghost" data-trpg-del-hz="' + hi + '">删</button>' +
          '</div>' +
          '<details class="trpg-subfold"' + 展开属性('hz_ef_' + 本地状态.选场景 + '_' + hi, false) + '><summary>⚙ 备选应对技能与各档位后果效果</summary><div class="trpg-subfold-b">' +
          '<div class="trpg-chips-pick"><span class="trpg-note">允许改用备选技能：</span>' + (p.技能 || []).map(function (skItem) {
            var checked = 是数组(hz.alt_skills) && hz.alt_skills.indexOf(skItem.id) >= 0;
            return '<label class="trpg-chk"><input type="checkbox" data-trpg-hz-altsk="' + hi + '" data-sk="' + esc(skItem.id) + '"' + (checked ? ' checked' : '') + '> ' + esc(skItem.name || skItem.id) + '</label>';
          }).join('') + '</div>' +
          ['crit_success', 'success', 'partial', 'failure', 'crit_failure'].map(function (deg) {
            return 渲染效果列表(p, hz.outcomes && hz.outcomes[deg], 'hz:' + hi + ':' + deg, degLabels[deg]);
          }).join('') +
          '</div></details></div>';
      });
    }
    h += '</div></details>';

    /* 2.2 三层真相线索板（物理不进设定库） */
    h += '<details class="trpg-fold"' + 展开属性('sec_clues', true) + '><summary>🔍 VeilClue 线索板（共 ' + (p.线索 || []).length + ' 条 · <span class="trpg-badge">仅进前端防剧透</span>）</summary><div class="trpg-fold-b">' +
      '<div class="trpg-row"><button type="button" class="run-btn ghost" id="trpg-add-clue">＋ 新增线索</button></div>';
    (p.线索 || []).forEach(function (cl, ci) {
      h += '<div class="trpg-card" style="margin-top:8px">' +
        '<div class="trpg-row">' +
        '<input type="text" class="trpg-inp" data-trpg-clue="' + ci + '" data-k="title" value="' + esc(cl.title || '') + '" placeholder="线索标题">' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-clue="' + ci + '" data-k="core_clue"' + (cl.core_clue ? ' checked' : '') + '> Gumshoe核心线索（失败仍推）</label>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-clue="' + ci + '">删除</button>' +
        '</div>' +
        '<div class="trpg-field-grid" style="margin-top:6px">' +
        '<label><span>表层观察（失败/普通获得）</span><textarea class="trpg-ta" rows="2" data-trpg-clue="' + ci + '" data-k="surface">' + esc(cl.surface || '') + '</textarea></label>' +
        '<label><span>幕后真相（严禁写进设定库）</span><textarea class="trpg-ta" rows="2" data-trpg-clue="' + ci + '" data-k="truth">' + esc(cl.truth || '') + '</textarea></label>' +
        '<label><span>大失败假线索（误导层）</span><textarea class="trpg-ta" rows="2" data-trpg-clue="' + ci + '" data-k="polluted">' + esc(cl.polluted || '') + '</textarea></label>' +
        '</div></div>';
    });
    h += '</div></details>';

    /* 2.3 全量规则表、人物、威胁、牌堆、结局与预设角色（简单/详细全可用，清爽折叠） */
    h += '<details class="trpg-fold"' + 展开属性('sec_tables', false) + '><summary>🧰 技能、特技、道具、标签、人物、威胁、时钟、牌堆、结局与预设（共 ' + (p.技能 || []).length + ' 技能 · ' + (p.特技 || []).length + ' 特技 · ' + (p.人物 || []).length + ' 人物 · ' + (p.结局 || []).length + ' 结局）</summary><div class="trpg-fold-b">';

    h += '<div class="trpg-subhead"><span>技能列表</span><button type="button" class="run-btn ghost" id="trpg-add-skill">＋ 新增技能</button></div>';
    (p.技能 || []).forEach(function (sk, si) {
      h += '<div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-skill="' + si + '" data-k="name" value="' + esc(sk.name || '') + '" placeholder="技能名">' +
        '<select class="trpg-sel" data-trpg-skill="' + si + '" data-k="attr">' + 下拉选项(p.属性, sk.attr, '选主属性') + '</select>' +
        '<input type="number" class="trpg-num" data-trpg-skill="' + si + '" data-k="base" value="' + esc(sk.base != null ? sk.base : 0) + '" title="基础值/加值">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-skill="' + si + '">删</button></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>主动特技与法术（共 ' + (p.特技 || []).length + ' 项）</span><button type="button" class="run-btn ghost" id="trpg-add-ability">＋ 新增特技</button></div>';
    (p.特技 || []).forEach(function (ab, abi) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-ability="' + abi + '" data-k="name" value="' + esc(ab.name || '') + '" placeholder="特技名称">' +
        '<select class="trpg-sel" data-trpg-ability="' + abi + '" data-k="kind">' + 下拉选项([{ id: 'boost', name: '检定蓄势(boost)' }, { id: 'direct', name: '直接施放(direct)' }, { id: 'combat', name: '遭遇战技(combat)' }], ab.kind || 'boost') + '</select>' +
        '<select class="trpg-sel" data-trpg-ability="' + abi + '" data-k="skill">' + 下拉选项(p.技能, ab.skill || '', '不限技能') + '</select>' +
        '<select class="trpg-sel" data-trpg-ability="' + abi + '" data-k="cost_res">' + 下拉选项(p.资源, ab.cost_res || '', '无消耗') + '</select>' +
        '<input type="number" class="trpg-num" data-trpg-ability="' + abi + '" data-k="cost_val" value="' + esc(ab.cost_val != null ? ab.cost_val : 1) + '" min="0" max="20" title="消耗值">' +
        '<input type="number" class="trpg-num" data-trpg-ability="' + abi + '" data-k="flat_mod" value="' + esc(ab.flat_mod != null ? ab.flat_mod : (ab.flat != null ? ab.flat : 0)) + '" title="检定加值(flat_mod)">' +
        '<input type="number" class="trpg-num" data-trpg-ability="' + abi + '" data-k="bonus_dice" value="' + esc(ab.bonus_dice != null ? ab.bonus_dice : 0) + '" min="0" max="2" title="奖励骰">' +
        '<select class="trpg-sel" data-trpg-ability="' + abi + '" data-k="range" title="遭遇距带限制">' + 下拉选项([{ id: '', name: '任意距带' }, { id: 'engaged', name: '近身(engaged)' }, { id: 'near', name: '中距(near)' }, { id: 'far', name: '远程(far)' }], ab.range || '') + '</select>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-ability="' + abi + '" data-k="once_encounter"' + (ab.once_encounter ? ' checked' : '') + '> 每战限次</label>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-ability="' + abi + '" data-k="unlocked_by_default"' + (ab.unlocked_by_default ? ' checked' : '') + '> 初始解锁</label>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-ability="' + abi + '">删</button></div>' +
        '<div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-ability="' + abi + '" data-k="desc" value="' + esc(ab.desc || '') + '" placeholder="特技定性描述">' +
        '<input type="text" class="trpg-inp" data-trpg-ability="' + abi + '" data-k="when" value="' + esc(ab.when || '') + '" placeholder="可用条件如 flag:key（可选）">' +
        '</div>' +
        '<details class="trpg-subfold"' + 展开属性('ab_ef_' + abi, false) + '><summary>✨ 特技施放效果（' + ((ab.effects || []).length) + ' 条）</summary><div class="trpg-subfold-b">' +
        渲染效果列表(p, ab.effects, 'ab:' + abi + ':effects', '特技生效后果') +
        '</div></details></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>道具、遗物被动与消耗品</span><button type="button" class="run-btn ghost" id="trpg-add-item">＋ 新增道具</button></div>';
    (p.道具 || []).forEach(function (it, ii) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-item="' + ii + '" data-k="name" value="' + esc(it.name || '') + '" placeholder="道具名">' +
        '<select class="trpg-sel" data-trpg-item="' + ii + '" data-k="consume_mode">' + 下拉选项([{ id: 'charges', name: '次数消耗' }, { id: 'usage_die', name: 'Usage Die 耗竭骰' }, { id: 'infinite', name: '无限常备/遗物' }], it.consume_mode || 'charges') + '</select>' +
        (it.consume_mode === 'usage_die'
          ? '<input type="text" class="trpg-inp" data-trpg-item="' + ii + '" data-k="usage_chain" value="' + esc((it.usage_chain || ['d8', 'd6', 'd4']).join(',')) + '" placeholder="骰链如 d8,d6,d4">'
          : '<input type="number" class="trpg-num" data-trpg-item="' + ii + '" data-k="init_charges" value="' + esc(it.init_charges != null ? it.init_charges : 1) + '" min="1" title="初始次数">') +
        '<select class="trpg-sel" data-trpg-item="' + ii + '" data-k="passive_tag">' + 下拉选项(p.标签, it.passive_tag || '', '无常驻被动标签') + '</select>' +
        '<input type="number" class="trpg-num" data-trpg-item="' + ii + '" data-k="price" value="' + esc(it.price != null ? it.price : 0) + '" min="0" title="参考货价(商铺默认价)">' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-item="' + ii + '" data-k="sellable"' + (it.sellable !== false ? ' checked' : '') + '> 可售卖</label>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-item="' + ii + '" data-k="start_owned"' + (it.start_owned !== false ? ' checked' : '') + '> 开局持有</label>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-item="' + ii + '">删</button></div>' +
        '<input type="text" class="trpg-inp" data-trpg-item="' + ii + '" data-k="desc" value="' + esc(it.desc || '') + '" placeholder="道具用途描述">' +
        '<details class="trpg-subfold"' + 展开属性('it_ef_' + ii, false) + '><summary>🎒 主动使用道具效果（' + ((it.effects || []).length) + ' 条）</summary><div class="trpg-subfold-b">' +
        渲染效果列表(p, it.effects, 'it:' + ii + ':effects', '使用道具结算') +
        '</div></details></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>状态标签与光环（零数字）</span><button type="button" class="run-btn ghost" id="trpg-add-tag">＋ 新增标签</button></div>';
    var groupCands = [{ id: 'trait', name: '角色特质(trait)' }, { id: 'relic', name: '遗物庇护(relic)' }, { id: 'light', name: '照明环境(light)' }, { id: 'nerve', name: '精神受惊(nerve)' }, { id: 'armor', name: '护甲姿态(armor)' }, { id: 'station_trait', name: '怪谈专长(station_trait)' }, { id: 'station_light', name: '站台灯影(station_light)' }];
    (p.标签 || []).forEach(function (tg, ti) {
      var mod = tg.mod || {};
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-tag="' + ti + '" data-k="name" value="' + esc(tg.name || '') + '" placeholder="标签名">' +
        '<select class="trpg-sel" data-trpg-tag="' + ti + '" data-k="exclusiveGroup">' + 下拉选项(groupCands, tg.exclusiveGroup || '', '无互斥组（独立叠加）') + '</select>' +
        '<input type="number" class="trpg-num" data-trpg-tag="' + ti + '" data-k="duration" value="' + esc(tg.duration != null ? tg.duration : -1) + '" title="持续轮数(-1为永久)">' +
        '<input type="text" class="trpg-inp" data-trpg-tag="' + ti + '" data-k="when" value="' + esc(tg.when || '') + '" placeholder="触发条件(可选)">' +
        '<input type="text" class="trpg-inp" data-trpg-tag="' + ti + '" data-k="aura_text" value="' + esc(tg.aura_text || '') + '" placeholder="定性光环文案（禁数字）">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-tag="' + ti + '">删</button></div>' +
        '<details class="trpg-subfold"' + 展开属性('tg_mod_' + ti, false) + '><summary>🎛 标签数值修正与防呆机制</summary><div class="trpg-subfold-b"><div class="trpg-hz-row">' +
        '<label>固定加值<input type="number" class="trpg-num" data-trpg-tag-mod="' + ti + '" data-k="flat" value="' + esc(mod.flat || 0) + '"></label>' +
        '<label>奖励骰<input type="number" class="trpg-num" data-trpg-tag-mod="' + ti + '" data-k="bonus_dice" value="' + esc(mod.bonus_dice || 0) + '" min="0" max="2"></label>' +
        '<label>惩罚骰<input type="number" class="trpg-num" data-trpg-tag-mod="' + ti + '" data-k="penalty_dice" value="' + esc(mod.penalty_dice || 0) + '" min="0" max="2"></label>' +
        '<label>骰池加减<input type="number" class="trpg-num" data-trpg-tag-mod="' + ti + '" data-k="pool_mod" value="' + esc(mod.pool_mod || 0) + '" min="-2" max="3"></label>' +
        '<label>护持减伤<input type="number" class="trpg-num" data-trpg-tag-mod="' + ti + '" data-k="mitigate" value="' + esc(mod.mitigate || 0) + '" min="0" max="3"></label>' +
        '<label>升档(+1)<input type="number" class="trpg-num" data-trpg-tag-mod="' + ti + '" data-k="shift_degree" value="' + esc(mod.shift_degree || 0) + '" min="-1" max="1"></label>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-tag-mod="' + ti + '" data-k="protect_fumble"' + (mod.protect_fumble ? ' checked' : '') + '> 护免大失败</label>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-tag-mod="' + ti + '" data-k="advantage"' + (mod.advantage ? ' checked' : '') + '> 优势</label>' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-tag-mod="' + ti + '" data-k="disadvantage"' + (mod.disadvantage ? ' checked' : '') + '> 劣势</label>' +
        '</div></div></details></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>在场人物与同行队友（共 ' + (p.人物 || []).length + ' 位）</span><button type="button" class="run-btn ghost" id="trpg-add-npc">＋ 新增人物</button></div>';
    (p.人物 || []).forEach(function (npc, ni) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="name" value="' + esc(npc.name || '') + '" placeholder="姓名">' +
        '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="role" value="' + esc(npc.role || '') + '" placeholder="身份/定位">' +
        '<select class="trpg-sel" data-trpg-npc="' + ni + '" data-k="assist_skill">' + 下拉选项(p.技能, npc.assist_skill || '', '协同技能') + '</select>' +
        '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="public_appearance" value="' + esc(npc.public_appearance || '') + '" placeholder="公开外貌/印象">' +
        '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="voice_and_manner" value="' + esc(npc.voice_and_manner || '') + '" placeholder="说话语气与微动作">' +
        '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="known_gossip" value="' + esc(npc.known_gossip || '') + '" placeholder="公开传闻（禁真相）">' +
        '<input type="text" class="trpg-inp" data-trpg-npc="' + ni + '" data-k="assist_text" value="' + esc(npc.assist_text || '') + '" placeholder="入队协同台词">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-npc="' + ni + '">删</button></div>' +
        '<details class="trpg-subfold"' + 展开属性('npc_ef_' + ni, false) + '><summary>🤝 队友协同触发效果（' + ((npc.assist_effects || []).length) + ' 条）</summary><div class="trpg-subfold-b">' +
        渲染效果列表(p, npc.assist_effects, 'npc:' + ni + ':assist_effects', '遭遇协同效果') +
        '</div></details></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>遭遇威胁与预告意图（共 ' + (p.威胁 || []).length + ' 项）</span><button type="button" class="run-btn ghost" id="trpg-add-threat">＋ 新增威胁</button></div>';
    (p.威胁 || []).forEach(function (th, thi) {
      var firstIntent = (th.intents && th.intents[0]) || { telegraph: '', effects: [] };
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-threat="' + thi + '" data-k="name" value="' + esc(th.name || '') + '" placeholder="威胁名">' +
        '<input type="number" class="trpg-num" data-trpg-threat="' + thi + '" data-k="hp_tiers" value="' + esc(th.hp_tiers || 3) + '" min="1" max="10" title="抗击档数">' +
        '<select class="trpg-sel" data-trpg-threat="' + thi + '" data-k="resist_skill">' + 下拉选项(p.技能, th.resist_skill, '选应对技能') + '</select>' +
        '<select class="trpg-sel" data-trpg-threat="' + thi + '" data-k="weakness_tag">' + 下拉选项(p.标签, th.weakness_tag || '', '无忌惮弱点') + '</select>' +
        '<input type="text" class="trpg-inp" data-trpg-threat="' + thi + '" data-k="telegraph" value="' + esc(firstIntent.telegraph || '') + '" placeholder="首条预告征兆（禁数字）">' +
        '<select class="trpg-sel" data-trpg-threat="' + thi + '" data-k="init_range" title="开战初始距带">' + 下拉选项([{ id: '', name: '默认距带(不限)' }, { id: 'engaged', name: '近身开战(engaged)' }, { id: 'near', name: '中距对峙(near)' }, { id: 'far', name: '远程周旋(far)' }], th.init_range || '') + '</select>' +
        '<select class="trpg-sel" data-trpg-threat="' + thi + '" data-k="prefer_range" title="威胁反击走位偏好">' + 下拉选项([{ id: '', name: '走位偏好(无)' }, { id: 'engaged', name: '喜近身逼迫' }, { id: 'near', name: '喜中距牵制' }, { id: 'far', name: '喜远程游斗' }], th.prefer_range || '') + '</select>' +
        '<input type="text" class="trpg-inp" data-trpg-threat="' + thi + '" data-k="bgm" value="' + esc(th.bgm || '') + '" placeholder="遭遇纯器乐 BGM（#A*，可选）">' +
        '<label class="trpg-chk"><input type="checkbox" data-trpg-threat="' + thi + '" data-k="interruptible"' + (firstIntent.interruptible !== false ? ' checked' : '') + '> 可被打断</label>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-threat="' + thi + '">删</button></div>' +
        '<details class="trpg-subfold"' + 展开属性('th_ef_' + thi, false) + '><summary>⚔ 威胁意图伤害与击破奖励配置</summary><div class="trpg-subfold-b">' +
        '<div class="trpg-chips-pick"><span class="trpg-note">允许改用迎击技能：</span>' + (p.技能 || []).map(function (skItem) {
          var checked = 是数组(th.alt_skills) && th.alt_skills.indexOf(skItem.id) >= 0;
          return '<label class="trpg-chk"><input type="checkbox" data-trpg-th-altsk="' + thi + '" data-sk="' + esc(skItem.id) + '"' + (checked ? ' checked' : '') + '> ' + esc(skItem.name || skItem.id) + '</label>';
        }).join('') + '</div>' +
        渲染效果列表(p, firstIntent.effects, 'th:' + thi + ':intent0', '敌方反击造成后果') +
        渲染效果列表(p, th.on_defeat, 'th:' + thi + ':on_defeat', '彻底击退威胁后触发') +
        '</div></details></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>倒计时时钟（共 ' + (p.时钟 || []).length + ' 项）</span><button type="button" class="run-btn ghost" id="trpg-add-clock">＋ 新增时钟</button></div>';
    (p.时钟 || []).forEach(function (ck, ci2) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-clock="' + ci2 + '" data-k="name" value="' + esc(ck.name || '') + '" placeholder="时钟名">' +
        '<input type="number" class="trpg-num" data-trpg-clock="' + ci2 + '" data-k="segments" value="' + esc(ck.segments || 4) + '" min="2" max="12" title="总格数">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-clock="' + ci2 + '">删</button></div>' +
        '<details class="trpg-subfold"' + 展开属性('ck_ef_' + ci2, false) + '><summary>⏳ 时钟走满触发效果（' + ((ck.on_full || []).length) + ' 条）</summary><div class="trpg-subfold-b">' +
        渲染效果列表(p, ck.on_full, 'ck:' + ci2 + ':on_full', '走满尽头时触发') +
        '</div></details></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>异变事件牌堆（共 ' + (p.牌堆 || []).length + ' 副）</span><button type="button" class="run-btn ghost" id="trpg-add-deck">＋ 新增牌堆</button></div>';
    (p.牌堆 || []).forEach(function (dk, di) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-deck="' + di + '" data-k="name" value="' + esc(dk.name || '') + '" placeholder="牌堆名称">' +
        '<button type="button" class="run-btn ghost" data-trpg-add-card="' + di + '">＋ 加一张牌</button>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-deck="' + di + '">删牌堆</button></div>';
      (dk.cards || []).forEach(function (cd, cdi) {
        h += '<div class="trpg-ef-box"><div class="trpg-hz-row">' +
          '<input type="text" class="trpg-inp" data-trpg-card="' + di + ':' + cdi + '" data-k="title" value="' + esc(cd.title || '') + '" placeholder="牌面标题">' +
          '<input type="text" class="trpg-inp" data-trpg-card="' + di + ':' + cdi + '" data-k="text" value="' + esc(cd.text || '') + '" placeholder="事件简述（禁数字）">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-card="' + di + ':' + cdi + '">删牌</button></div>' +
          渲染效果列表(p, cd.effects, 'dk:' + di + ':c:' + cdi + ':effects', '抽到此牌效果') +
          '</div>';
      });
      h += '</div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>命运结局档案（共 ' + (p.结局 || []).length + ' 条）</span><button type="button" class="run-btn ghost" id="trpg-add-ending">＋ 新增结局</button></div>';
    (p.结局 || []).forEach(function (ed, edi) {
      var edTypeVal = ed.type === 'victory' ? 'triumph' : (ed.type || 'triumph');
      h += '<div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-ending="' + edi + '" data-k="title" value="' + esc(ed.title || '') + '" placeholder="结局标题">' +
        '<select class="trpg-sel" data-trpg-ending="' + edi + '" data-k="type">' + 下拉选项([{ id: 'triumph', name: '凯旋大捷(triumph)' }, { id: 'neutral', name: '余韵收束(neutral)' }, { id: 'ruin', name: '沉沦折戟(ruin)' }], edTypeVal) + '</select>' +
        '<input type="text" class="trpg-inp" data-trpg-ending="' + edi + '" data-k="when" value="' + esc(ed.when || '') + '" placeholder="触发条件(如 flag:case_solved)">' +
        '<input type="text" class="trpg-inp" data-trpg-ending="' + edi + '" data-k="summary" value="' + esc(ed.summary || '') + '" placeholder="结局结语">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-ending="' + edi + '">删</button></div>';
    });

    var curr = (p.规则 && p.规则.currency) || null;
    h += '<div class="trpg-subhead" style="margin-top:10px"><span>💰 货币与商铺交易货架（共 ' + (p.商店 || []).length + ' 家商铺）</span><button type="button" class="run-btn ghost" id="trpg-add-shop">＋ 新增商铺</button></div>' +
      '<div class="trpg-hz-row">' +
      '<input type="text" class="trpg-inp" data-trpg-curr="name" value="' + esc(curr ? curr.name : '') + '" placeholder="货币名称如 银元 / 金币（留空不启用）">' +
      '<input type="text" class="trpg-inp" data-trpg-curr="unit" value="' + esc(curr ? curr.unit : '') + '" placeholder="单位如 块 / 枚">' +
      '<input type="number" class="trpg-num" data-trpg-curr="init" value="' + esc(curr && curr.init != null ? curr.init : 0) + '" min="0" title="开局默认货币">' +
      '<span class="trpg-note">启币后顶栏显示精确余额，喂给 AI 的契约仅作定性表达（零数字）。</span>' +
      '</div>';
    (p.商店 || []).forEach(function (sh, shi) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-shop="' + shi + '" data-k="name" value="' + esc(sh.name || '') + '" placeholder="商铺名称">' +
        '<select class="trpg-sel" data-trpg-shop="' + shi + '" data-k="scene_id">' + 下拉选项(p.场景, sh.scene_id || '', '全场景流动商铺') + '</select>' +
        '<select class="trpg-sel" data-trpg-shop="' + shi + '" data-k="npc_id">' + 下拉选项(p.人物, sh.npc_id || '', '无绑定店主') + '</select>' +
        '<input type="number" class="trpg-num" step="0.1" min="0.1" max="1" data-trpg-shop="' + shi + '" data-k="sell_rate" value="' + esc(sh.sell_rate != null ? sh.sell_rate : 0.5) + '" title="回收折扣率(0.1~1)">' +
        '<button type="button" class="run-btn ghost" data-trpg-add-good="' + shi + '">＋ 上架货品</button>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-shop="' + shi + '">删商铺</button></div>';
      (sh.goods || []).forEach(function (gd, gi) {
        h += '<div class="trpg-hz-row">' +
          '<select class="trpg-sel" data-trpg-good="' + shi + ':' + gi + '" data-k="item_id">' + 下拉选项(p.道具, gd.item_id || '', '选上架道具') + '</select>' +
          '<input type="number" class="trpg-num" min="1" data-trpg-good="' + shi + ':' + gi + '" data-k="price" value="' + esc(gd.price != null ? gd.price : 1) + '" title="单价">' +
          '<input type="number" class="trpg-num" min="-1" data-trpg-good="' + shi + ':' + gi + '" data-k="stock" value="' + esc(gd.stock != null ? gd.stock : -1) + '" title="库存(-1为无限)">' +
          '<input type="text" class="trpg-inp" data-trpg-good="' + shi + ':' + gi + '" data-k="when" value="' + esc(gd.when || '') + '" placeholder="解锁条件如 flag:key（可选）">' +
          '<button type="button" class="run-btn ghost" data-trpg-del-good="' + shi + ':' + gi + '">下架</button></div>';
      });
      h += '</div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>属性与资源表</span><div class="trpg-row"><button type="button" class="run-btn ghost" id="trpg-add-attr">＋ 新增属性</button><button type="button" class="run-btn ghost" id="trpg-add-res">＋ 新增资源</button></div></div>';
    (p.属性 || []).forEach(function (at, ai) {
      h += '<div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-attr="' + ai + '" data-k="name" value="' + esc(at.name || '') + '" placeholder="属性名">' +
        '<input type="number" class="trpg-num" data-trpg-attr="' + ai + '" data-k="init" value="' + esc(at.init != null ? at.init : 10) + '" title="初值">' +
        '<input type="number" class="trpg-num" data-trpg-attr="' + ai + '" data-k="min" value="' + esc(at.min != null ? at.min : 0) + '" title="下限">' +
        '<input type="number" class="trpg-num" data-trpg-attr="' + ai + '" data-k="max" value="' + esc(at.max != null ? at.max : 100) + '" title="上限">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-attr="' + ai + '">删</button></div>';
    });
    (p.资源 || []).forEach(function (rs, ri) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-res="' + ri + '" data-k="name" value="' + esc(rs.name || '') + '" placeholder="资源名">' +
        '<input type="number" class="trpg-num" data-trpg-res="' + ri + '" data-k="init" value="' + esc(rs.init != null ? rs.init : 10) + '" title="初值">' +
        '<input type="number" class="trpg-num" data-trpg-res="' + ri + '" data-k="max" value="' + esc(rs.max != null ? rs.max : 10) + '" title="上限">' +
        '<input type="number" class="trpg-num" data-trpg-res="' + ri + '" data-k="shock_gte" value="' + esc(rs.shock_gte != null ? rs.shock_gte : '') + '" placeholder="剧变阈" title="单次损耗达此值触发休克/因果">' +
        '<select class="trpg-sel" data-trpg-res="' + ri + '" data-k="direction">' + 下拉选项([{ id: 'down_is_bad', name: '扣减不利(HP/SAN)' }, { id: 'up_is_bad', name: '累加不利(压力)' }], rs.direction || 'down_is_bad') + '</select>' +
        '<button type="button" class="run-btn ghost" data-trpg-del-res="' + ri + '">删</button></div>' +
        '<details class="trpg-subfold"' + 展开属性('res_ef_' + ri, false) + '><summary>⚡ 剧变休克 / 极限崩溃自动因果（剧变 ' + ((rs.on_shock || []).length) + ' · 极限 ' + ((rs.on_limit || []).length) + '）</summary><div class="trpg-subfold-b">' +
        渲染效果列表(p, rs.on_shock, 'res:' + ri + ':on_shock', '单次损耗时触发 (on_shock)') +
        渲染效果列表(p, rs.on_limit, 'res:' + ri + ':on_limit', '触及危殆上限/归零时触发 (on_limit)') +
        '</div></details></div>';
    });

    h += '<div class="trpg-subhead" style="margin-top:10px"><span>预设开团角色（共 ' + ((p.建角 && p.建角.presets) || []).length + ' 位）</span><button type="button" class="run-btn ghost" id="trpg-add-preset">＋ 新增预设</button></div>';
    ((p.建角 && p.建角.presets) || []).forEach(function (pr, pri) {
      h += '<div class="trpg-col-card"><div class="trpg-hz-row">' +
        '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="name" value="' + esc(pr.name || '') + '" placeholder="角色名">' +
        '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="role" value="' + esc(pr.role || '') + '" placeholder="身份/职业">' +
        '<input type="number" class="trpg-num" data-trpg-preset="' + pri + '" data-k="init_money" value="' + esc(pr.init_money != null ? pr.init_money : '') + '" min="0" placeholder="初币" title="预设初始货币(留空按货币默认值)">' +
        '<input type="text" class="trpg-inp" data-trpg-preset="' + pri + '" data-k="bio" value="' + esc(pr.bio || '') + '" placeholder="人物简述">' +
        '<button type="button" class="run-btn ghost" data-trpg-del-preset="' + pri + '">删</button></div>' +
        '<div class="trpg-chips-pick"><span class="trpg-note">初始特质：</span>' + ((p.标签 || []).filter(function (tg) { return tg && tg.duration === -1; }).map(function (tg) {
          var on = 是数组(pr.init_tags) && pr.init_tags.indexOf(tg.id) >= 0;
          return '<label class="trpg-chk"><input type="checkbox" data-trpg-pr-arr="' + pri + '" data-k="init_tags" data-v="' + esc(tg.id) + '"' + (on ? ' checked' : '') + '> ' + esc(tg.name || tg.id) + '</label>';
        }).join('') || '<span class="trpg-note">暂无永久标签</span>') + '</div>' +
        '<div class="trpg-chips-pick"><span class="trpg-note">初始特技：</span>' + ((p.特技 || []).map(function (ab) {
          var on = 是数组(pr.init_abilities) && pr.init_abilities.indexOf(ab.id) >= 0;
          return '<label class="trpg-chk"><input type="checkbox" data-trpg-pr-arr="' + pri + '" data-k="init_abilities" data-v="' + esc(ab.id) + '"' + (on ? ' checked' : '') + '> ' + esc(ab.name || ab.id) + '</label>';
        }).join('') || '<span class="trpg-note">暂无特技</span>') + '</div>' +
        '<div class="trpg-chips-pick"><span class="trpg-note">初始道具：</span>' + ((p.道具 || []).map(function (it) {
          var on = 是数组(pr.init_items) && pr.init_items.indexOf(it.id) >= 0;
          return '<label class="trpg-chk"><input type="checkbox" data-trpg-pr-arr="' + pri + '" data-k="init_items" data-v="' + esc(it.id) + '"' + (on ? ' checked' : '') + '> ' + esc(it.name || it.id) + '</label>';
        }).join('') || '<span class="trpg-note">暂无道具</span>') + '</div>' +
        '<details class="trpg-subfold"' + 展开属性('pr_num_' + pri, false) + '><summary>📊 调整预设属性与技能初值</summary><div class="trpg-subfold-b">' +
        '<div class="trpg-hz-row">' + (p.属性 || []).map(function (a) {
          var val = (pr.attrs && pr.attrs[a.id] != null) ? pr.attrs[a.id] : a.init;
          return '<label>' + esc(a.name) + '<input type="number" class="trpg-num" data-trpg-pr-num="' + pri + '" data-t="attrs" data-k="' + esc(a.id) + '" value="' + esc(val) + '"></label>';
        }).join('') + '</div>' +
        '<div class="trpg-hz-row">' + (p.技能 || []).map(function (s) {
          var val = (pr.skills && pr.skills[s.id] != null) ? pr.skills[s.id] : s.base;
          return '<label>' + esc(s.name) + '<input type="number" class="trpg-num" data-trpg-pr-num="' + pri + '" data-t="skills" data-k="' + esc(s.id) + '" value="' + esc(val) + '"></label>';
        }).join('') + '</div></div></details></div>';
    });
    h += '</div></details>';

    /* 2.4 AI 增量补丁导入器 */
    h += '<details class="trpg-fold"' + 展开属性('sec_ai_patch', false) + '><summary>✨ 导入 AI 生成的跑团增量补丁（JSON · 零代码批量加场景/线索/特技/人物）</summary><div class="trpg-fold-b">' +
      '<p class="trpg-note">让大模型按 <code>?doc=trpg-skill</code> / <code>?doc=trpg-guide</code> 生成 <code>{ addSkills, addAbilities, addItems, addTags, addClues, addThreats, addClocks, addDecks, addScenes, addNpcs, addShops, addEndings, addPresets, currency, patchRules, patchSceneMedia, openingRoutes }</code> 补丁贴入下方，本地 0-Token 校验通过后再确认并入。</p>' +
      '<textarea class="trpg-ta" rows="4" id="trpg-ai-patch-text" placeholder=\'{"addClues":[{"id":"cl_new","title":"...","core_clue":true,"surface":"...","truth":"...","polluted":"..."}]}\'>' + esc(本地状态.AI补丁文本) + '</textarea>' +
      '<div class="trpg-row" style="margin-top:6px"><button type="button" class="run-btn" id="trpg-ai-patch-check"' + (conflict ? ' disabled' : '') + '>校验增量补丁</button>' +
      (本地状态.AI补丁预览 ? '<button type="button" class="run-btn" id="trpg-ai-patch-apply"' + (conflict ? ' disabled' : '') + '>✅ 确认并入跑团配置</button>' : '') + '</div>' +
      (本地状态.AI补丁错 ? '<div class="trpg-banner bad">' + esc(本地状态.AI补丁错) + '</div>' : '') +
      (本地状态.AI补丁预览 ? '<div class="trpg-banner ok">校验完成：' + esc(补丁统计摘要(本地状态.AI补丁预览)) + '（门禁 ' + (本地状态.AI补丁预览.check.ok ? '全绿' : 本地状态.AI补丁预览.check.redCount + '红') + '）</div>' : '') +
      '</div></details></section>';

    /* Layer 3：折叠高级底层积木工坊 */
    var r = p.规则 || {};
    var iv = r.intervention || {};
    h += '<details class="trpg-l3"' + 展开属性('sec_l3', false) + '><summary>三、高级底层积木工坊（折叠 · 改底层骰子/比较器/干涉资源仍零代码）</summary><div class="trpg-fold-b">' +
      '<div class="trpg-field-grid">' +
      '<label><span>骰子内核模式</span><select class="trpg-sel" data-trpg-rule="dice_mode">' +
      下拉选项([
        { id: 'd100_tier', name: 'd100 百面奖惩骰 (CoC)' },
        { id: 'ndm_sum', name: 'NdM 求和/优势/Fudge (D&D/PbtA/Fate)' },
        { id: 'pool_count', name: '骰池数成功 (Shadowrun/VtM)' },
        { id: 'pool_highest', name: '骰池取最高点 (BitD)' },
        { id: 'vs_challenge_dice', name: '对抗双挑战骰 (Ironsworn)' }
      ], r.dice_mode || 'd100_tier') + '</select></label>' +
      '<label><span>结果比较器</span><select class="trpg-sel" data-trpg-rule="comparator">' +
      下拉选项([
        { id: 'lte_target', name: '低于目标值阶梯 (CoC 1/5·1/2·1)' },
        { id: 'gte_dc', name: '大于等于 DC (+±10暴击)' },
        { id: 'band', name: '区间档位表 (PbtA / BitD)' },
        { id: 'opposed', name: '双方对抗骰' }
      ], r.comparator || 'lte_target') + '</select></label>' +
      '<label><span>失常骰池规则 (Shadowrun)</span><select class="trpg-sel" data-trpg-rule="glitch_rule">' +
      下拉选项([{ id: 'none', name: '不启用失常(none)' }, { id: 'half_ones', name: '过半出1触发失常(half_ones)' }, { id: 'zero_hits_and_ones', name: '零命中且有1大失常' }], r.glitch_rule || 'none') + '</select></label>' +
      '<label><span>突发风险承伤核心资源</span><select class="trpg-sel" data-trpg-rule="vital_res">' +
      下拉选项(p.资源 || [], r.vital_res || '', '默认首个生命/理智资源') + '</select></label>' +
      '</div>' +
      '<div class="trpg-field-grid" style="margin-top:8px">' +
      '<label><span>掷骰颗数（如 2d6 / 4dF 填 2 / 4）</span><input type="number" class="trpg-num" min="1" max="20" data-trpg-rule="count" value="' + esc(r.count != null ? r.count : 1) + '"></label>' +
      '<label><span>骰面数（d20/d10/d6）</span><input type="number" class="trpg-num" min="2" max="100" data-trpg-rule="sides" value="' + esc(r.sides != null ? r.sides : (r.dice_mode === 'd100_tier' ? 100 : 20)) + '"></label>' +
      '<label><span>默认难度 DC</span><input type="number" class="trpg-num" min="1" max="50" data-trpg-rule="default_dc" value="' + esc(r.default_dc != null ? r.default_dc : 12) + '"></label>' +
      '<label><span>暴击/失手差值（PF2e ±10）</span><input type="number" class="trpg-num" min="0" max="50" data-trpg-rule="crit_margin" value="' + esc(r.crit_margin != null ? r.crit_margin : 0) + '"></label>' +
      '<label><span>骰池命中阈值（如 ≥5）</span><input type="number" class="trpg-num" min="1" max="20" data-trpg-rule="hit_gte" value="' + esc(r.hit_gte != null ? r.hit_gte : 5) + '"></label>' +
      '<label><span>骰池爆骰面数（0为关闭）</span><input type="number" class="trpg-num" min="0" max="20" data-trpg-rule="explode_gte" value="' + esc(r.explode_gte != null ? r.explode_gte : 0) + '"></label>' +
      '<label><span>骰池上限（0不限）</span><input type="number" class="trpg-num" min="0" max="20" data-trpg-rule="limit" value="' + esc(r.limit != null ? r.limit : 0) + '"></label>' +
      '<label><span>危机/饥渴骰颗数</span><input type="number" class="trpg-num" min="0" max="10" data-trpg-rule="danger_dice" value="' + esc(r.danger_dice != null ? r.danger_dice : 0) + '"></label>' +
      '<label><span>d20 出20升档格数</span><input type="number" class="trpg-num" min="0" max="2" data-trpg-rule="nat20_shift" value="' + esc(r.nat20_shift != null ? r.nat20_shift : 0) + '"></label>' +
      '<label><span>d20 出1降档格数</span><input type="number" class="trpg-num" min="0" max="2" data-trpg-rule="nat1_shift" value="' + esc(r.nat1_shift != null ? r.nat1_shift : 0) + '"></label>' +
      '<label class="trpg-chk" style="align-self:end"><input type="checkbox" data-trpg-rule="fudge"' + (r.fudge ? ' checked' : '') + '> 命运骰 (Fate 4dF)</label>' +
      '<label class="trpg-chk" style="align-self:end"><input type="checkbox" data-trpg-rule="enable_position_effect"' + (r.enable_position_effect ? ' checked' : '') + '> 立场/效果(BitD)</label>' +
      '<label class="trpg-chk" style="align-self:end"><input type="checkbox" data-trpg-rule="enable_encounter"' + (r.enable_encounter ? ' checked' : '') + '> 敌方预告遭遇</label>' +
      '</div>' +
      '<div class="trpg-subhead" style="margin-top:8px"><span>掷后干涉算子与消费资源</span></div>' +
      '<div class="trpg-field-grid">' +
      '<div class="trpg-ef-row"><label class="trpg-chk"><input type="checkbox" data-trpg-iv="spend_to_boost"' + (iv.spend_to_boost ? ' checked' : '') + '> 花资源补过</label><select class="trpg-sel" data-trpg-iv-val="boost_resource">' + 下拉选项(p.资源 || [], iv.boost_resource || 'luck', '选补过资源') + '</select><input type="number" class="trpg-num" min="1" max="10" data-trpg-iv-val="boost_ratio" value="' + esc(iv.boost_ratio != null ? iv.boost_ratio : 1) + '" title="每点差值倍率"></div>' +
      '<div class="trpg-ef-row"><label class="trpg-chk"><input type="checkbox" data-trpg-iv="spend_to_shift_tier"' + (iv.spend_to_shift_tier ? ' checked' : '') + '> 筹码升档</label><select class="trpg-sel" data-trpg-iv-val="shift_resource">' + 下拉选项(p.资源 || [], iv.shift_resource || 'leverage', '选升档资源') + '</select><input type="number" class="trpg-num" min="1" max="10" data-trpg-iv-val="shift_cost" value="' + esc(iv.shift_cost != null ? iv.shift_cost : 1) + '" title="升档消耗"></div>' +
      '<div class="trpg-ef-row"><label class="trpg-chk"><input type="checkbox" data-trpg-iv="flashback_setup"' + (iv.flashback_setup ? ' checked' : '') + '> 压力闪回</label><select class="trpg-sel" data-trpg-iv-val="flashback_resource">' + 下拉选项(p.资源 || [], iv.flashback_resource || 'stress', '选闪回资源') + '</select><input type="number" class="trpg-num" min="1" max="10" data-trpg-iv-val="flashback_cost" value="' + esc(iv.flashback_cost != null ? iv.flashback_cost : 2) + '" title="闪回代价"></div>' +
      '<div class="trpg-ef-row"><label class="trpg-chk"><input type="checkbox" data-trpg-iv="push_reroll"' + (iv.push_reroll ? ' checked' : '') + '> 孤注一掷重掷</label><label class="trpg-chk"><input type="checkbox" data-trpg-iv="allow_boost_on_fumble"' + (iv.allow_boost_on_fumble ? ' checked' : '') + '> 许大失败补过</label></div>' +
      '</div></div></details>';

    /* 四、内置真随机效果模拟与 @@EVT 协议沙盒 */
    h += '<section class="trpg-sec"><div class="trpg-sec-h"><h3>四、真随机效果模拟与 @@EVT 协议沙盒' + 问('用真实 CSPRNG 跑一次检定并执行热点对应档位效果，核对掷骰明细、可用干涉、以及喂给 AI 的 6 条零数字契约；也可直接测一条 @@EVT / @@CHK 协议。') + '</h3></div>' +
      '<div class="trpg-row">' +
      '<select class="trpg-sel" id="trpg-sim-preset">' + ((p.建角 && p.建角.presets) || []).map(function (pr, idx) {
        return '<option value="' + idx + '"' + (idx === 本地状态.模拟预设索引 ? ' selected' : '') + '>预设：' + esc(pr.name) + '</option>';
      }).join('') + '</select>' +
      '<select class="trpg-sel" id="trpg-sim-hz">' + (curSc && curSc.hotzones ? curSc.hotzones : []).map(function (hz, idx) {
        return '<option value="' + idx + '"' + (idx === 本地状态.模拟热点索引 ? ' selected' : '') + '>热点：' + esc(hz.label) + '</option>';
      }).join('') + '</select>' +
      '<button type="button" class="run-btn" id="trpg-sim-roll">🎲 真随机跑一轮并结算效果</button></div>';
    if (本地状态.模拟结果) {
      var sr = 本地状态.模拟结果;
      h += '<div class="trpg-card" style="margin-top:8px">' +
        '<div><b>前端真随机结果</b>：掷骰 <code>' + esc(JSON.stringify(sr.roll)) + '</code> → 档位 <b>' + esc(sr.res.degreeLabel) + '</b></div>' +
        (sr.ivOps && sr.ivOps.length ? ('<div class="trpg-note" style="margin-top:4px">可用干涉：' + esc(sr.ivOps.map(function (x) { return x.label; }).join('｜')) + '</div>') : '') +
        (sr.hints && sr.hints.length ? ('<div class="trpg-note" style="margin-top:4px">触发效果回执：' + esc(sr.hints.join('；')) + '</div>') : '') +
        '<div style="margin-top:6px"><b>喂给 AI 的 6 条零数字契约（无任何数字）</b>：</div>' +
        '<pre class="trpg-pre">' + esc(JSON.stringify(sr.contract, null, 2)) + '</pre></div>';
    }
    h += '<div class="trpg-row" style="margin-top:8px">' +
      '<input type="text" class="trpg-inp" style="flex:1 1 260px" id="trpg-sim-evt-text" value="' + esc(本地状态.模拟协议文本) + '" placeholder="输入 @@EVT 好感|陆婆婆|小升|帮忙@@ 或 @@CHK spot|hard|探查暗门|high@@ 测试">' +
      '<button type="button" class="run-btn ghost" id="trpg-sim-evt-run">⚡ 测试解析协议</button></div>';
    if (本地状态.模拟协议结果) {
      h += '<pre class="trpg-pre">' + esc(JSON.stringify(本地状态.模拟协议结果, null, 2)) + '</pre>';
    }
    h += '</section></div>';

    el.innerHTML = h;
  }

  function 安全写入并查孤儿(pack) {
    var orphans = 查孤儿(pack);
    if (orphans.length && typeof document !== 'undefined') {
      弹孤儿重映射窗(pack, orphans, function (fixed) { 写设置(fixed); });
      return;
    }
    写设置(pack);
  }

  function 绑定(el) {
    if (!el || el.__trpgBound) return;
    el.__trpgBound = true;

    el.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var b;

      if (t.closest('#trpg-apply-card')) { 应用到卡(); return; }
      if (t.closest('[data-trpg-goto-battle]')) {
        if (typeof 根.切页 === 'function') 根.切页('battle');
        return;
      }
      if ((b = t.closest('[data-trpg-fw]'))) {
        套用框架(b.getAttribute('data-trpg-fw'), b.getAttribute('data-demo') === '1');
        return;
      }
      if (t.closest('#trpg-clear-story')) { 清空示例(); return; }

      var p = 读设置();
      if ((b = t.closest('[data-trpg-ef-add]'))) {
        var opath = b.getAttribute('data-trpg-ef-add');
        var listA = 解析效果属主数组(p, opath, true);
        if (listA) {
          listA.push(效果默认项(p, 'emit_contract'));
          写设置(p);
        }
        return;
      }
      if ((b = t.closest('[data-trpg-ef-del]'))) {
        var opathD = b.getAttribute('data-trpg-ef-del');
        var eiD = Number(b.getAttribute('data-ei'));
        var listD = 解析效果属主数组(p, opathD, false);
        if (listD && eiD >= 0 && eiD < listD.length) {
          listD.splice(eiD, 1);
          安全写入并查孤儿(p);
        }
        return;
      }
      if (t.closest('#trpg-add-scene')) {
        p.场景 = p.场景 || [];
        var sid = 'sc_' + Date.now().toString(36);
        p.场景.push({ id: sid, name: '新场景', atmo: '补充场景氛围', npc_tell: '', exits: [], hotzones: [] });
        本地状态.选场景 = p.场景.length - 1;
        写设置(p);
        return;
      }
      if (t.closest('#trpg-del-scene')) {
        if ((p.场景 || []).length > 1) {
          p.场景.splice(本地状态.选场景, 1);
          本地状态.选场景 = 0;
          安全写入并查孤儿(p);
        }
        return;
      }
      if (t.closest('#trpg-add-exit')) {
        var scEx = (p.场景 || [])[本地状态.选场景];
        var otherSc = (p.场景 || []).filter(function (s, i) { return i !== 本地状态.选场景 && s && s.id; })[0];
        if (scEx) {
          scEx.exits = scEx.exits || [];
          scEx.exits.push((otherSc && otherSc.id) || scEx.id || '');
          写设置(p);
        }
        return;
      }
      if ((b = t.closest('[data-trpg-del-exit]'))) {
        var scEx2 = (p.场景 || [])[本地状态.选场景];
        if (scEx2 && scEx2.exits) { scEx2.exits.splice(Number(b.getAttribute('data-trpg-del-exit')), 1); 写设置(p); }
        return;
      }
      if (t.closest('#trpg-add-hz')) {
        var sc = (p.场景 || [])[本地状态.选场景];
        if (sc) {
          sc.hotzones = sc.hotzones || [];
          var sk0 = (p.技能 && p.技能[0] && p.技能[0].id) || '';
          sc.hotzones.push({ id: 'hz_' + Date.now().toString(36), label: '新交互热点', skill: sk0, difficulty: 'regular', dc: 12, outcomes: {} });
          写设置(p);
        }
        return;
      }
      if ((b = t.closest('[data-trpg-del-hz]'))) {
        var idx = Number(b.getAttribute('data-trpg-del-hz'));
        var sc2 = (p.场景 || [])[本地状态.选场景];
        if (sc2 && sc2.hotzones) { sc2.hotzones.splice(idx, 1); 写设置(p); }
        return;
      }
      if (t.closest('#trpg-add-clue')) {
        p.线索 = p.线索 || [];
        p.线索.push({ id: 'cl_' + Date.now().toString(36), title: '新线索', core_clue: false, surface: '表层观察', truth: '幕后真相', polluted: '误导假象' });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-clue]'))) {
        p.线索.splice(Number(b.getAttribute('data-trpg-del-clue')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-skill')) {
        p.技能 = p.技能 || [];
        var a0 = (p.属性 && p.属性[0] && p.属性[0].id) || '';
        p.技能.push({ id: 'sk_' + Date.now().toString(36), name: '新技能', attr: a0, base: 40, aliases: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-skill]'))) {
        p.技能.splice(Number(b.getAttribute('data-trpg-del-skill')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-item')) {
        p.道具 = p.道具 || [];
        p.道具.push({ id: 'it_' + Date.now().toString(36), name: '新道具', consume_mode: 'charges', init_charges: 2, desc: '', effects: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-item]'))) {
        p.道具.splice(Number(b.getAttribute('data-trpg-del-item')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-ability')) {
        p.特技 = p.特技 || [];
        var skFirstAb = (p.技能 && p.技能[0] && p.技能[0].id) || '';
        var resFirstAb = (p.资源 && p.资源[0] && p.资源[0].id) || '';
        var isD100Ab = p.规则 && p.规则.dice_mode === 'd100_tier';
        var isBandAb = p.规则 && p.规则.comparator === 'band';
        var defFlatAb = isD100Ab ? 10 : (isBandAb ? 1 : 2);
        p.特技.push({ id: 'ab_' + Date.now().toString(36), name: '新特技', kind: 'boost', skill: skFirstAb, cost_res: resFirstAb, cost_val: 1, flat_mod: defFlatAb, desc: '主动发力稳住当前局势。', effects: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-ability]'))) {
        p.特技.splice(Number(b.getAttribute('data-trpg-del-ability')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-npc')) {
        p.人物 = p.人物 || [];
        var skFirstNp = (p.技能 && p.技能[0] && p.技能[0].id) || '';
        p.人物.push({ id: 'npc_' + Date.now().toString(36), name: '新在场人物', role: '街坊/旅人', public_appearance: '描述外貌举止与脾气特征', voice_and_manner: '', known_gossip: '', assist_skill: skFirstNp, assist_text: '从旁出手替你稳住局面', assist_effects: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-npc]'))) {
        p.人物.splice(Number(b.getAttribute('data-trpg-del-npc')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-ending')) {
        p.结局 = p.结局 || [];
        p.结局.push({ id: 'end_' + Date.now().toString(36), title: '新命运终局', type: 'triumph', when: '', summary: '在此写下命运收束的结局纪要。' });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-ending]'))) {
        p.结局.splice(Number(b.getAttribute('data-trpg-del-ending')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-tag')) {
        p.标签 = p.标签 || [];
        p.标签.push({ id: 'tg_' + Date.now().toString(36), name: '新状态', exclusiveGroup: '', priority: 1, duration: 2, when: '', mod: {}, aura_text: '状态略有变化' });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-tag]'))) {
        p.标签.splice(Number(b.getAttribute('data-trpg-del-tag')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-clock')) {
        p.时钟 = p.时钟 || [];
        p.时钟.push({ id: 'clk_' + Date.now().toString(36), name: '新倒计时时钟', segments: 4, on_full: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-clock]'))) {
        p.时钟.splice(Number(b.getAttribute('data-trpg-del-clock')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-deck')) {
        p.牌堆 = p.牌堆 || [];
        p.牌堆.push({ id: 'dk_' + Date.now().toString(36), name: '新事件牌堆', cards: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-deck]'))) {
        p.牌堆.splice(Number(b.getAttribute('data-trpg-del-deck')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if ((b = t.closest('[data-trpg-add-card]'))) {
        var dkAdd = p.牌堆 && p.牌堆[Number(b.getAttribute('data-trpg-add-card'))];
        if (dkAdd) {
          dkAdd.cards = dkAdd.cards || [];
          dkAdd.cards.push({ id: 'c_' + Date.now().toString(36), title: '突发异兆', text: '补写牌面事件经过', effects: [] });
          写设置(p);
        }
        return;
      }
      if ((b = t.closest('[data-trpg-del-card]'))) {
        var segC = String(b.getAttribute('data-trpg-del-card')).split(':');
        var dkC = p.牌堆 && p.牌堆[Number(segC[0])];
        if (dkC && dkC.cards) { dkC.cards.splice(Number(segC[1]), 1); 写设置(p); }
        return;
      }
      if (t.closest('#trpg-add-attr')) {
        p.属性 = p.属性 || [];
        p.属性.push({ id: 'at_' + Date.now().toString(36), name: '新属性', init: 50, min: 10, max: 90, aliases: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-attr]'))) {
        p.属性.splice(Number(b.getAttribute('data-trpg-del-attr')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-res')) {
        p.资源 = p.资源 || [];
        p.资源.push({ id: 'res_' + Date.now().toString(36), name: '新资源', init: 10, min: 0, max: 10, direction: 'down_is_bad', aliases: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-res]'))) {
        p.资源.splice(Number(b.getAttribute('data-trpg-del-res')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-threat')) {
        p.威胁 = p.威胁 || [];
        var skFirst = (p.技能 && p.技能[0] && p.技能[0].id) || '';
        p.威胁.push({ id: 'th_' + Date.now().toString(36), name: '新威胁', hp_tiers: 3, resist_skill: skFirst, intents: [{ telegraph: '压低身形准备发难', interruptible: true, effects: [] }], on_defeat: [] });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-threat]'))) {
        p.威胁.splice(Number(b.getAttribute('data-trpg-del-threat')), 1);
        安全写入并查孤儿(p);
        return;
      }
      if (t.closest('#trpg-add-shop')) {
        p.商店 = p.商店 || [];
        var scFirstSh = (p.场景 && p.场景[0] && p.场景[0].id) || '';
        var itFirstSh = (p.道具 && p.道具[0] && p.道具[0].id) || '';
        p.商店.push({
          id: 'shop_' + Date.now().toString(36),
          name: '新商铺',
          scene_id: scFirstSh,
          npc_id: '',
          sell_rate: 0.5,
          goods: itFirstSh ? [{ item_id: itFirstSh, price: 2, stock: -1 }] : []
        });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-shop]'))) {
        if (p.商店) { p.商店.splice(Number(b.getAttribute('data-trpg-del-shop')), 1); 安全写入并查孤儿(p); }
        return;
      }
      if ((b = t.closest('[data-trpg-add-good]'))) {
        var shAdd = p.商店 && p.商店[Number(b.getAttribute('data-trpg-add-good'))];
        if (shAdd) {
          shAdd.goods = shAdd.goods || [];
          var itFirstGd = (p.道具 && p.道具[0] && p.道具[0].id) || '';
          shAdd.goods.push({ item_id: itFirstGd, price: 2, stock: -1 });
          写设置(p);
        }
        return;
      }
      if ((b = t.closest('[data-trpg-del-good]'))) {
        var segG = String(b.getAttribute('data-trpg-del-good')).split(':');
        var shG = p.商店 && p.商店[Number(segG[0])];
        if (shG && shG.goods) { shG.goods.splice(Number(segG[1]), 1); 写设置(p); }
        return;
      }
      if (t.closest('#trpg-add-preset')) {
        p.建角 = p.建角 || { mode: 'preset', presets: [] };
        p.建角.presets = p.建角.presets || [];
        var defAttrs = {}, defSkills = {};
        (p.属性 || []).forEach(function (a) { defAttrs[a.id] = 数(a.init, 10); });
        (p.技能 || []).forEach(function (s) { defSkills[s.id] = 数(s.base, 0); });
        p.建角.presets.push({ id: 'pc_' + Date.now().toString(36), name: '新调查员', role: '旅人', bio: '写一句角色背景与性格。', attrs: defAttrs, skills: defSkills });
        写设置(p);
        return;
      }
      if ((b = t.closest('[data-trpg-del-preset]'))) {
        if (p.建角 && p.建角.presets) { p.建角.presets.splice(Number(b.getAttribute('data-trpg-del-preset')), 1); 写设置(p); }
        return;
      }

      if (t.closest('#trpg-ai-patch-check')) {
        if (战斗冲突()) return;
        var box = el.querySelector('#trpg-ai-patch-text');
        本地状态.AI补丁文本 = box ? box.value : '';
        var r = 应用AI补丁(本地状态.AI补丁文本);
        if (!r.ok) { 本地状态.AI补丁错 = r.错; 本地状态.AI补丁预览 = null; }
        else { 本地状态.AI补丁错 = ''; 本地状态.AI补丁预览 = r; }
        渲染(el);
        return;
      }
      if (t.closest('#trpg-ai-patch-apply') && 本地状态.AI补丁预览) {
        if (战斗冲突()) return;
        写设置(本地状态.AI补丁预览.pack);
        本地状态.AI补丁预览 = null;
        本地状态.AI补丁文本 = '';
        return;
      }
      if (t.closest('#trpg-sim-roll')) {
        var K = 模('跑团内核');
        if (!K) return;
        var sc3 = (p.场景 || [])[本地状态.选场景] || (p.场景 || [])[0];
        var hz3 = (sc3 && sc3.hotzones && sc3.hotzones[本地状态.模拟热点索引]) || { label: '自由检定', skill: (p.技能 && p.技能[0] && p.技能[0].id) || '', dc: 12 };
        var pr3 = (p.建角 && p.建角.presets && p.建角.presets[本地状态.模拟预设索引]) || { name: '试玩角色', role: '', attrs: {}, skills: {} };
        var simState = { pc: { id: pr3.id || 'sim', name: pr3.name || '试玩角色', role: pr3.role || '' }, scene: sc3 ? sc3.id : '', attrs: 深(pr3.attrs || {}), skills: 深(pr3.skills || {}), resources: {}, tags: [], items: {}, clues: {}, flags: {}, clocks: {}, clocks_fired: {}, decks: {}, party: [], affinity: {}, credit: 0, money: (pr3.init_money != null ? pr3.init_money : (p.规则 && p.规则.currency && p.规则.currency.init) || 0), shop_sold: {} };
        (p.资源 || []).forEach(function (resDef) {
          simState.resources[resDef.id] = resDef.type === 'usage_die' ? { mode: 'usage_die', die: (resDef.usage_chain && resDef.usage_chain[0]) || 'd8', cur: 1, max: 1 } : { cur: resDef.init, max: resDef.max };
        });
        (pr3.init_tags || []).forEach(function (tid) { if (tid) simState.tags.push({ id: tid, rem: -1 }); });
        (pr3.init_items || []).forEach(function (iid) { if (iid) simState.items[iid] = { mode: 'charges', charges: 2 }; });
        var simEo = {};
        if (p.规则 && p.规则.comparator === 'opposed' && typeof K.掷对抗值 === 'function') {
          simEo.oppTotal = K.掷对抗值(p, hz3);
        }
        var built = K.构造检定(simState, p, hz3.skill, hz3, simEo);
        var roll = K.掷骰(built.spec, built.opts);
        var res = K.判定(roll, built.targetSpec, p.规则, p.规则 && p.规则.degree_labels);
        var ivOps = K.可用干涉(simState, p, res);
        var efList = (hz3.outcomes && (hz3.outcomes[res.degree] || (res.degree === 'crit_success' ? hz3.outcomes.success : (res.degree === 'crit_failure' ? hz3.outcomes.failure : [])))) || [];
        var efOut = K.执行效果(simState, p, efList, { skillId: built.skillId });
        var contract = K.生成契约(efOut.nextState, p, { resolution: res, hints: efOut.contractHints || [] }, hz3.label);
        本地状态.模拟结果 = { roll: roll, res: res, ivOps: ivOps, hints: efOut.contractHints || [], contract: contract };
        渲染(el);
        return;
      }
      if (t.closest('#trpg-sim-evt-run')) {
        var K2 = 模('跑团内核');
        if (!K2) return;
        var evtBox = el.querySelector('#trpg-sim-evt-text');
        本地状态.模拟协议文本 = evtBox ? evtBox.value : '';
        var parsedP = K2.解析AI协议(本地状态.模拟协议文本);
        var pr4 = (p.建角 && p.建角.presets && p.建角.presets[本地状态.模拟预设索引]) || { id: 'sim', name: '试玩角色', role: '', attrs: {}, skills: {} };
        var sc4 = (p.场景 || [])[本地状态.选场景] || (p.场景 || [])[0];
        var st4 = { pc: { id: pr4.id || 'sim', name: pr4.name || '试玩角色', role: pr4.role || '' }, scene: sc4 ? sc4.id : '', attrs: 深(pr4.attrs || {}), skills: 深(pr4.skills || {}), resources: {}, tags: [], items: {}, clues: {}, flags: {}, clocks: {}, clocks_fired: {}, decks: {}, party: [], affinity: {}, credit: 1 };
        (p.资源 || []).forEach(function (resDef) { st4.resources[resDef.id] = { cur: resDef.init, max: resDef.max }; });
        var evOut = K2.应用白名单事件详(st4, p, parsedP.evts, { hadCausal: true });
        本地状态.模拟协议结果 = { parsed: parsedP, receipts: evOut.receipts, stateSummary: { scene: evOut.nextState.scene, ext_scene: evOut.nextState.ext_scene, party: evOut.nextState.party, affinity: evOut.nextState.affinity, dyn_tags: evOut.nextState.dyn_tags, dyn_items: evOut.nextState.dyn_items, clocks: evOut.nextState.clocks, ending: evOut.nextState.ending, pending_trial: evOut.nextState.pending_trial } };
        渲染(el);
      }
    });

    el.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'trpg-sc-pick') { 本地状态.选场景 = Number(t.value) || 0; 本地状态.模拟热点索引 = 0; 渲染(el); return; }
      if (t.id === 'trpg-sim-preset') { 本地状态.模拟预设索引 = Number(t.value) || 0; return; }
      if (t.id === 'trpg-sim-hz') { 本地状态.模拟热点索引 = Number(t.value) || 0; return; }
      if (t.id === 'trpg-sim-evt-text') { 本地状态.模拟协议文本 = t.value; return; }

      var p = 读设置();
      if (t.id === 'trpg-enable') {
        if (t.checked && 战斗冲突()) { t.checked = false; return; }
        p.启用 = !!t.checked;
        写设置(p);
        return;
      }

      /* 统一效果列表修改 */
      if (t.hasAttribute('data-trpg-ef-op')) {
        var lstOp = 解析效果属主数组(p, t.getAttribute('data-trpg-ef-op'), false);
        var eiOp = Number(t.getAttribute('data-ei'));
        if (lstOp && lstOp[eiOp]) {
          lstOp[eiOp] = 效果默认项(p, t.value);
          写设置(p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-ef-target')) {
        var lstTg = 解析效果属主数组(p, t.getAttribute('data-trpg-ef-target'), false);
        var eiTg = Number(t.getAttribute('data-ei'));
        var efTg = lstTg && lstTg[eiTg];
        if (efTg) {
          if (efTg.op === 'switch_phase') efTg.phase = t.value;
          else if (efTg.op === 'enqueue_followup') efTg.skill = t.value;
          else if (efTg.op === 'set_zone') {
            if (t.value.indexOf('step:') === 0) { efTg.step = t.value.slice(5); delete efTg.zone; delete efTg.target; }
            else if (t.value.indexOf('zone:') === 0) { efTg.zone = t.value.slice(5); delete efTg.step; delete efTg.target; }
          } else efTg.target = t.value;
          if (efTg.op === 'switch_phase') 写设置(p);
          else { 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        }
        return;
      }
      if (t.hasAttribute('data-trpg-ef-val')) {
        var lstVl = 解析效果属主数组(p, t.getAttribute('data-trpg-ef-val'), false);
        var eiVl = Number(t.getAttribute('data-ei'));
        var efVl = lstVl && lstVl[eiVl];
        if (efVl) {
          if (efVl.op === 'add_tag') efVl.duration = 整数(t.value, -1);
          else efVl.delta = 整数(t.value, 0);
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-ef-extra')) {
        var lstEx = 解析效果属主数组(p, t.getAttribute('data-trpg-ef-extra'), false);
        var eiEx = Number(t.getAttribute('data-ei'));
        var efEx = lstEx && lstEx[eiEx];
        if (efEx) {
          if (efEx.op === 'switch_phase') efEx.threat_id = t.value;
          else if (efEx.op === 'unlock_clue') efEx.tier = t.value;
          else if (efEx.op === 'enqueue_followup') efEx.reason = t.value;
          else efEx.text = t.value;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }

      if (t.hasAttribute('data-trpg-root')) {
        p[t.getAttribute('data-trpg-root')] = t.value;
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-openroute')) {
        p.开场路线 = p.开场路线 || {};
        var opk = t.getAttribute('data-trpg-openroute');
        if (t.value) p.开场路线[opk] = t.value;
        else delete p.开场路线[opk];
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-jc')) {
        p.建角 = p.建角 || {};
        p.建角[t.getAttribute('data-trpg-jc')] = t.value;
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-free')) {
        p.自由度 = p.自由度 || {};
        p.自由度[t.getAttribute('data-trpg-free')] = t.value;
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-free-bool')) {
        p.自由度 = p.自由度 || {};
        p.自由度[t.getAttribute('data-trpg-free-bool')] = !!t.checked;
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-sc')) {
        var sc = (p.场景 || [])[本地状态.选场景];
        if (sc) { sc[t.getAttribute('data-trpg-sc')] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-sc-bool')) {
        var scB = (p.场景 || [])[本地状态.选场景];
        if (scB) { scB[t.getAttribute('data-trpg-sc-bool')] = !!t.checked; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-exit')) {
        var scE = (p.场景 || [])[本地状态.选场景];
        var exi = Number(t.getAttribute('data-trpg-exit'));
        var exk = t.getAttribute('data-k');
        if (scE && scE.exits && exi >= 0 && exi < scE.exits.length) {
          var curEx = scE.exits[exi];
          var objEx = typeof curEx === 'string' ? { target: curEx } : Object.assign({}, curEx || {});
          objEx[exk] = t.value;
          scE.exits[exi] = (文(objEx.when) || 文(objEx.locked_hint)) ? objEx : (objEx.target || '');
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-hz-altsk')) {
        var hiA = Number(t.getAttribute('data-trpg-hz-altsk'));
        var skIdA = t.getAttribute('data-sk');
        var scA = (p.场景 || [])[本地状态.选场景];
        var hzA = scA && scA.hotzones && scA.hotzones[hiA];
        if (hzA && skIdA) {
          hzA.alt_skills = 是数组(hzA.alt_skills) ? hzA.alt_skills.slice() : [];
          var ixA = hzA.alt_skills.indexOf(skIdA);
          if (t.checked && ixA < 0) hzA.alt_skills.push(skIdA);
          else if (!t.checked && ixA >= 0) hzA.alt_skills.splice(ixA, 1);
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-hz')) {
        var hi = Number(t.getAttribute('data-trpg-hz'));
        var k = t.getAttribute('data-k');
        var sc2 = (p.场景 || [])[本地状态.选场景];
        var hz = sc2 && sc2.hotzones && sc2.hotzones[hi];
        if (!hz) return;
        if (k === 'blind' || k === 'impossible' || k === 'once' || k === 'no_roll') hz[k] = !!t.checked;
        else if (k === 'dc') hz.dc = Number(t.value) || 10;
        else if (k === 'keywords') hz.keywords = String(t.value || '').split(/[,，]/).map(文).filter(Boolean);
        else if (k === 'clue') {
          hz.outcomes = hz.outcomes || {};
          var prevSuc = (hz.outcomes.success || []).filter(function (ef) { return !(ef && ef.op === 'unlock_clue'); });
          var prevPar = (hz.outcomes.partial || []).filter(function (ef) { return !(ef && ef.op === 'unlock_clue'); });
          var prevFail = (hz.outcomes.failure || []).filter(function (ef) { return !(ef && ef.op === 'unlock_clue'); });
          if (t.value) {
            hz.outcomes.success = [{ op: 'unlock_clue', target: t.value, tier: 'truth' }].concat(prevSuc);
            var clDef = (p.线索 || []).filter(function (c) { return c && c.id === t.value; })[0];
            if (clDef && clDef.core_clue) {
              hz.core_clue = t.value;
              hz.outcomes.partial = [{ op: 'unlock_clue', target: t.value, tier: 'surface' }].concat(prevPar);
              hz.outcomes.failure = [{ op: 'unlock_clue', target: t.value, tier: 'surface' }].concat(prevFail);
            } else {
              delete hz.core_clue;
              if (prevPar.length) hz.outcomes.partial = prevPar; else delete hz.outcomes.partial;
              if (prevFail.length) hz.outcomes.failure = prevFail; else delete hz.outcomes.failure;
            }
          } else {
            if (prevSuc.length) hz.outcomes.success = prevSuc; else delete hz.outcomes.success;
            if (prevPar.length) hz.outcomes.partial = prevPar; else delete hz.outcomes.partial;
            if (prevFail.length) hz.outcomes.failure = prevFail; else delete hz.outcomes.failure;
            delete hz.core_clue;
          }
        } else hz[k] = t.value;
        if (k === 'clue') 写设置(p);
        else { 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-clue')) {
        var ci = Number(t.getAttribute('data-trpg-clue'));
        var ck = t.getAttribute('data-k');
        var cl = p.线索 && p.线索[ci];
        if (cl) {
          cl[ck] = ck === 'core_clue' ? !!t.checked : t.value;
          if (ck === 'core_clue' && cl.core_clue) {
            (p.场景 || []).forEach(function (scItem) {
              (scItem && scItem.hotzones || []).forEach(function (hItem) {
                if (!hItem || !hItem.outcomes) return;
                var unlocks = (hItem.outcomes.success || []).some(function (ef) { return ef && ef.op === 'unlock_clue' && ef.target === cl.id; });
                if (unlocks) {
                  var hasFail = ['partial', 'failure', 'crit_failure'].some(function (dg) {
                    return (hItem.outcomes[dg] || []).some(function (ef) { return ef && ef.op === 'unlock_clue' && ef.target === cl.id; });
                  });
                  if (!hasFail) {
                    hItem.core_clue = cl.id;
                    hItem.outcomes.failure = [{ op: 'unlock_clue', target: cl.id, tier: 'surface' }].concat(hItem.outcomes.failure || []);
                  }
                }
              });
            });
          }
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-skill')) {
        var si = Number(t.getAttribute('data-trpg-skill'));
        var sk = t.getAttribute('data-k');
        if (p.技能 && p.技能[si]) {
          p.技能[si][sk] = sk === 'base' ? Number(t.value) || 0 : t.value;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-item')) {
        var ii = Number(t.getAttribute('data-trpg-item'));
        var ik = t.getAttribute('data-k');
        if (p.道具 && p.道具[ii]) {
          if (ik === 'start_owned') p.道具[ii].start_owned = !!t.checked;
          else if (ik === 'sellable') p.道具[ii].sellable = !!t.checked;
          else if (ik === 'price') {
            var pv = Number(t.value);
            if (pv > 0) p.道具[ii].price = Math.floor(pv);
            else delete p.道具[ii].price;
          } else if (ik === 'init_charges') p.道具[ii].init_charges = Math.max(1, 整数(t.value, 1));
          else if (ik === 'usage_chain') p.道具[ii].usage_chain = String(t.value || '').split(/[,，]/).map(文).filter(Boolean);
          else p.道具[ii][ik] = t.value;
          if (ik === 'consume_mode') 写设置(p);
          else { 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        }
        return;
      }
      if (t.hasAttribute('data-trpg-ability')) {
        var abi = Number(t.getAttribute('data-trpg-ability'));
        var abk = t.getAttribute('data-k');
        if (p.特技 && p.特技[abi]) {
          if (abk === 'once_encounter' || abk === 'unlocked_by_default') p.特技[abi][abk] = !!t.checked;
          else if (abk === 'cost_val' || abk === 'flat_mod' || abk === 'bonus_dice') p.特技[abi][abk] = Number(t.value) || 0;
          else p.特技[abi][abk] = t.value;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-npc')) {
        var ni = Number(t.getAttribute('data-trpg-npc'));
        var nk = t.getAttribute('data-k');
        if (p.人物 && p.人物[ni]) { p.人物[ni][nk] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-ending')) {
        var edi = Number(t.getAttribute('data-trpg-ending'));
        var edk = t.getAttribute('data-k');
        if (p.结局 && p.结局[edi]) { p.结局[edi][edk] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-tag-mod')) {
        var tim = Number(t.getAttribute('data-trpg-tag-mod'));
        var tkm = t.getAttribute('data-k');
        if (p.标签 && p.标签[tim]) {
          p.标签[tim].mod = p.标签[tim].mod || {};
          if (tkm === 'protect_fumble' || tkm === 'advantage' || tkm === 'disadvantage') {
            if (t.checked) p.标签[tim].mod[tkm] = true;
            else delete p.标签[tim].mod[tkm];
          } else {
            var mv = Number(t.value) || 0;
            if (mv !== 0) p.标签[tim].mod[tkm] = mv;
            else delete p.标签[tim].mod[tkm];
          }
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-tag')) {
        var ti = Number(t.getAttribute('data-trpg-tag'));
        var tk = t.getAttribute('data-k');
        if (p.标签 && p.标签[ti]) {
          p.标签[ti][tk] = tk === 'duration' ? 整数(t.value, -1) : t.value;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-clock')) {
        var ci2 = Number(t.getAttribute('data-trpg-clock'));
        var ckk = t.getAttribute('data-k');
        if (p.时钟 && p.时钟[ci2]) { p.时钟[ci2][ckk] = ckk === 'segments' ? Number(t.value) || 4 : t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-deck')) {
        var dki = Number(t.getAttribute('data-trpg-deck'));
        var dkk = t.getAttribute('data-k');
        if (p.牌堆 && p.牌堆[dki]) { p.牌堆[dki][dkk] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-card')) {
        var cSegs = String(t.getAttribute('data-trpg-card')).split(':');
        var cdk = t.getAttribute('data-k');
        var cardObj = p.牌堆 && p.牌堆[Number(cSegs[0])] && p.牌堆[Number(cSegs[0])].cards && p.牌堆[Number(cSegs[0])].cards[Number(cSegs[1])];
        if (cardObj) { cardObj[cdk] = t.value; 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-attr')) {
        var ai = Number(t.getAttribute('data-trpg-attr'));
        var ak = t.getAttribute('data-k');
        if (p.属性 && p.属性[ai]) { p.属性[ai][ak] = ak === 'name' ? t.value : (Number(t.value) || 0); 写设置(p, { 不重画: true }); 局部刷门禁条(el, p); }
        return;
      }
      if (t.hasAttribute('data-trpg-res')) {
        var ri = Number(t.getAttribute('data-trpg-res'));
        var rrk = t.getAttribute('data-k');
        if (p.资源 && p.资源[ri]) {
          if (rrk === 'shock_gte') {
            var sv = Number(t.value);
            if (sv > 0) p.资源[ri].shock_gte = sv;
            else delete p.资源[ri].shock_gte;
          } else {
            p.资源[ri][rrk] = (rrk === 'name' || rrk === 'direction') ? t.value : (Number(t.value) || 0);
          }
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-th-altsk')) {
        var thiA = Number(t.getAttribute('data-trpg-th-altsk'));
        var skThA = t.getAttribute('data-sk');
        var thObjA = p.威胁 && p.威胁[thiA];
        if (thObjA && skThA) {
          thObjA.alt_skills = 是数组(thObjA.alt_skills) ? thObjA.alt_skills.slice() : [];
          var ixTh = thObjA.alt_skills.indexOf(skThA);
          if (t.checked && ixTh < 0) thObjA.alt_skills.push(skThA);
          else if (!t.checked && ixTh >= 0) thObjA.alt_skills.splice(ixTh, 1);
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-threat')) {
        var thi = Number(t.getAttribute('data-trpg-threat'));
        var thk = t.getAttribute('data-k');
        var thItem = p.威胁 && p.威胁[thi];
        if (thItem) {
          if (thk === 'hp_tiers') thItem.hp_tiers = Math.max(1, Number(t.value) || 3);
          else if (thk === 'telegraph') {
            thItem.intents = thItem.intents && thItem.intents.length ? thItem.intents : [{ telegraph: '', interruptible: true, effects: [] }];
            thItem.intents[0].telegraph = t.value;
          } else if (thk === 'interruptible') {
            thItem.intents = thItem.intents && thItem.intents.length ? thItem.intents : [{ telegraph: '', interruptible: true, effects: [] }];
            thItem.intents[0].interruptible = !!t.checked;
          } else if (thk === 'init_range' || thk === 'prefer_range' || thk === 'bgm') {
            if (文(t.value)) thItem[thk] = 文(t.value);
            else delete thItem[thk];
          } else thItem[thk] = t.value;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-pr-arr')) {
        var priArr = Number(t.getAttribute('data-trpg-pr-arr'));
        var arrKey = t.getAttribute('data-k');
        var arrVal = t.getAttribute('data-v');
        if (p.建角 && p.建角.presets && p.建角.presets[priArr] && arrVal) {
          var curPr = p.建角.presets[priArr];
          curPr[arrKey] = 是数组(curPr[arrKey]) ? curPr[arrKey].slice() : [];
          var ixPr = curPr[arrKey].indexOf(arrVal);
          if (t.checked && ixPr < 0) curPr[arrKey].push(arrVal);
          else if (!t.checked && ixPr >= 0) curPr[arrKey].splice(ixPr, 1);
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-pr-num')) {
        var priNum = Number(t.getAttribute('data-trpg-pr-num'));
        var prT = t.getAttribute('data-t');
        var prNk = t.getAttribute('data-k');
        if (p.建角 && p.建角.presets && p.建角.presets[priNum]) {
          p.建角.presets[priNum][prT] = p.建角.presets[priNum][prT] || {};
          p.建角.presets[priNum][prT][prNk] = Number(t.value) || 0;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-preset')) {
        var pri = Number(t.getAttribute('data-trpg-preset'));
        var prk = t.getAttribute('data-k');
        if (p.建角 && p.建角.presets && p.建角.presets[pri]) {
          if (prk === 'init_tags_str') p.建角.presets[pri].init_tags = String(t.value || '').split(/[,，]/).map(文).filter(Boolean);
          else if (prk === 'init_abilities_str') p.建角.presets[pri].init_abilities = String(t.value || '').split(/[,，]/).map(文).filter(Boolean);
          else if (prk === 'init_money') {
            if (t.value === '') delete p.建角.presets[pri].init_money;
            else p.建角.presets[pri].init_money = Math.max(0, 整数(t.value, 0));
          } else p.建角.presets[pri][prk] = t.value;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-curr')) {
        p.规则 = p.规则 || {};
        var ck = t.getAttribute('data-trpg-curr');
        p.规则.currency = p.规则.currency || { name: '', unit: '', init: 0 };
        if (ck === 'init') p.规则.currency.init = Math.max(0, 整数(t.value, 0));
        else p.规则.currency[ck] = 文(t.value);
        if (!文(p.规则.currency.name) && !文(p.规则.currency.unit) && !(p.规则.currency.init > 0)) {
          delete p.规则.currency;
        }
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-shop')) {
        var shi = Number(t.getAttribute('data-trpg-shop'));
        var shk = t.getAttribute('data-k');
        if (p.商店 && p.商店[shi]) {
          if (shk === 'sell_rate') {
            var srVal = Number(t.value);
            p.商店[shi].sell_rate = (srVal > 0 && srVal <= 1) ? srVal : 0.5;
          } else {
            p.商店[shi][shk] = t.value;
          }
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-good')) {
        var gSegs = String(t.getAttribute('data-trpg-good')).split(':');
        var gdk = t.getAttribute('data-k');
        var gdItem = p.商店 && p.商店[Number(gSegs[0])] && p.商店[Number(gSegs[0])].goods && p.商店[Number(gSegs[0])].goods[Number(gSegs[1])];
        if (gdItem) {
          if (gdk === 'price') gdItem.price = Math.max(1, 整数(t.value, 1));
          else if (gdk === 'stock') gdItem.stock = 整数(t.value, -1);
          else gdItem[gdk] = t.value;
          写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        }
        return;
      }
      if (t.hasAttribute('data-trpg-rule')) {
        p.规则 = p.规则 || {};
        var rk = t.getAttribute('data-trpg-rule');
        p.规则[rk] = (t.type === 'checkbox') ? !!t.checked : (t.type === 'number' ? Number(t.value) || 0 : t.value);
        写设置(p);
        return;
      }
      if (t.hasAttribute('data-trpg-iv')) {
        p.规则 = p.规则 || {};
        p.规则.intervention = p.规则.intervention || {};
        p.规则.intervention[t.getAttribute('data-trpg-iv')] = !!t.checked;
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
        return;
      }
      if (t.hasAttribute('data-trpg-iv-val')) {
        p.规则 = p.规则 || {};
        p.规则.intervention = p.规则.intervention || {};
        var ivk = t.getAttribute('data-trpg-iv-val');
        p.规则.intervention[ivk] = t.type === 'number' ? Math.max(1, 整数(t.value, 1)) : t.value;
        写设置(p, { 不重画: true }); 局部刷门禁条(el, p);
      }
    });
  }

  function 进入(id) {
    var el = typeof id === 'string' ? (typeof document !== 'undefined' ? document.getElementById(id) : null) : id;
    if (!el) return;
    渲染(el);
    绑定(el);
  }

  var API = {
    进入: 进入,
    渲染: 渲染,
    绑定: 绑定,
    读设置: 读设置,
    写设置: 写设置,
    套用框架: 套用框架,
    清空示例: 清空示例,
    应用AI补丁: 应用AI补丁,
    校验当前: 校验当前,
    应用到卡: 应用到卡,
    查孤儿: 查孤儿,
    映射孤儿: 映射孤儿
  };

  try { if (根) 根.跑团模组页 = API; } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API; } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
