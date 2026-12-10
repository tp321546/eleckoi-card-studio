/* ============================================================
   跑团内核.js · ElecKoi TRPG Layer 0 焊死内核（零 DOM · 纯逻辑）
   ------------------------------------------------------------
   供制卡工作台、导出 0-Token 门禁、前端独立运行时三方共用：
     1. 常量与中英别名容错编译器
     2. Entity（单层无解析器 DAG：linear / step_table / aggregate + when + tags）
     3. DiceKernel（CSPRNG 6 模式 + 有状态不放回 Deck + Usage Die）
     4. Resolver（4 比较器 -> 5 固定档位 + 多轴 complications[]）
     5. InterventionWindow（4 掷后干涉算子：spend_to_boost / push_reroll /
        spend_to_shift_tier / flashback_setup）
     6. EffectAtoms（12 原语 + 深度=1 扁平兄弟队列 followup_queue[0..2]）
     7. NarrativeBridge + StateSync（6 条零数字契约 + _trpg_ckpt XOR+Base64URL
        + stagedDelta 折叠 + @@CHK/@@EVT 单源正则 + 目标吸附与意图预告）
     8. 6 项 0-Token 静态门禁 + 孤儿引用检测与重映射
   ============================================================ */
(function (根) {
  'use strict';

  var TRPG_VARS = [
    '契约_动作',
    '契约_档',
    '契约_必写',
    '契约_禁写',
    '契约_场景',
    '契约_现状',
    '_trpg_ckpt'
  ];

  var DEGREES = ['crit_success', 'success', 'partial', 'failure', 'crit_failure'];
  var DEFAULT_DEGREE_LABELS = {
    crit_success: '极佳突破',
    success: '稳妥达成',
    partial: '勉强成事但留破绽',
    failure: '失手受挫',
    crit_failure: '惨烈大败'
  };

  var TRPG_STRIP_REGEX = /(?:^|\r?\n)[ \t]*@@(?:CHK|EVT)[^@\r\n]{1,220}@@[ \t]*(?=\r?\n|$)/g;
  var CKPT_PREFIX = 'ektrpg1.';
  var CKPT3_PREFIX = 'ektrpg3.';
  var CKPT_MAX_BYTES = 1500;

  var ATTR_ALIAS_GROUPS = [
    ['str', 'strength', '力量', '体魄', '强壮'],
    ['dex', 'dexterity', 'agi', 'agility', '敏捷', '身手', '灵巧'],
    ['con', 'constitution', '体质', '耐力', '体格'],
    ['int', 'intelligence', '智力', '学识', '理智思考'],
    ['wis', 'wisdom', '感知', '洞察', '直觉'],
    ['cha', 'charisma', 'app', '魅力', '外貌', '交涉'],
    ['pow', 'will', '意志', '心智', '决心'],
    ['siz', 'size', '体型'],
    ['edu', 'education', '教育'],
    ['calm', 'cool', '冷静', '沉着'],
    ['sharp', 'eye', '锐眼', '敏锐'],
    ['edge', 'hard', '锋芒', '果决'],
    ['empathy', 'heart', '共情', '体察']
  ];

  var RESOURCE_ALIAS_GROUPS = [
    ['hp', 'health', 'hitpoints', '生命', '体力', '气血'],
    ['san', 'sanity', '理智', '心智'],
    ['mp', 'mana', 'magic', '魔力', '灵力'],
    ['luck', 'fortune', '幸运', '运气'],
    ['stress', 'pressure', '压力'],
    ['spell_slot', 'slot', '法术位', '术位'],
    ['stamina', '精力', '气力'],
    ['composure', '心神', '镇定'],
    ['leverage', 'bond', 'fate', '筹码', '羁绊', '命运点'],
    ['flashlight', 'light', '手电', '手电电量']
  ];

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 数(x, 缺) { var n = Number(x); return isFinite(n) ? n : (缺 == null ? 0 : 缺); }
  function 整数(x, 缺) { return Math.round(数(x, 缺)); }
  function 是数组(x) { return Array.isArray(x); }
  function 是对象(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; } }
  function 限(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function 去数字定性(s) {
    var t = String(s == null ? '' : s);
    t = t.replace(/[0-9０-９]+(?:\.[0-9０-９]+)?\s*[%％]?/g, '若干');
    return t.replace(/(?:若干){2,}/g, '若干').trim();
  }

  function 含数字(s) {
    return /[0-9０-９]/.test(String(s == null ? '' : s));
  }

  function 好感档位名(val) {
    var v = 数(val, 30);
    if (v >= 85) return '生死相托';
    if (v >= 65) return '推心置腹';
    if (v >= 45) return '颇具好感';
    if (v >= 25) return '点头之交';
    if (v >= 10) return '心存芥蒂';
    return '几近决裂';
  }

  function 财富档位名(tier) {
    var names = ['身无分文', '手头拮据', '衣食无忧', '颇有余财', '挥金如土'];
    return names[限(整数(tier, 1), 0, 4)] || '手头拮据';
  }

  function 找人物(pack, raw) {
    var key = 文(raw).toLowerCase();
    if (!key) return null;
    var list = (pack && pack.人物) || [];
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      if (!n) continue;
      if (文(n.id).toLowerCase() === key || 文(n.name).toLowerCase() === key) return n;
      if (是数组(n.aliases) && n.aliases.some(function (a) { return 文(a).toLowerCase() === key; })) return n;
    }
    return null;
  }

  /* ---------------- 1. 别名容错编译器 ---------------- */
  function 建索引(表, 别名组) {
    var 精确 = Object.create(null);
    var 组映射 = Object.create(null);
    (表 || []).forEach(function (item) {
      if (!item || !文(item.id)) return;
      var id = 文(item.id);
      精确[id.toLowerCase()] = id;
      if (文(item.name)) 精确[文(item.name).toLowerCase()] = id;
      (item.aliases || []).forEach(function (al) {
        if (文(al)) 精确[文(al).toLowerCase()] = id;
      });
    });
    (别名组 || []).forEach(function (group) {
      var 命中 = '';
      for (var i = 0; i < group.length; i++) {
        var k = String(group[i]).toLowerCase();
        if (精确[k]) { 命中 = 精确[k]; break; }
      }
      if (命中) {
        group.forEach(function (al) {
          var k = String(al).toLowerCase();
          if (!精确[k]) 组映射[k] = 命中;
        });
      }
    });
    return { 精确: 精确, 组映射: 组映射 };
  }

  function 查索引(idx, raw) {
    var s = 文(raw);
    if (!s) return '';
    var k = s.toLowerCase();
    return idx.精确[k] || idx.组映射[k] || s;
  }

  function 兼容旧进场效果(scene) {
    if (!scene || !是数组(scene.on_enter_once)) return;
    if (!是数组(scene.on_enter) || !scene.on_enter.length) scene.on_enter = scene.on_enter_once;
    scene.on_enter_once = true;
  }

  function 规范化别名(pack) {
    var p = 深(pack || {});
    var 变更 = [];
    var attrIdx = 建索引(p.属性, ATTR_ALIAS_GROUPS);
    var resIdx = 建索引(p.资源, RESOURCE_ALIAS_GROUPS);
    var skillIdx = 建索引(p.技能, []);
    var clueIdx = 建索引(p.线索, []);
    var sceneIdx = 建索引(p.场景, []);
    var threatIdx = 建索引(p.威胁, []);
    var deckIdx = 建索引(p.牌堆, []);
    var tagIdx = 建索引(p.标签, []);
    var itemIdx = 建索引(p.道具, []);
    var clockIdx = 建索引(p.时钟, []);
    var abIdx = 建索引(p.特技, []);
    var endIdx = 建索引(p.结局, []);
    var npcIdx = 建索引(p.人物, []);

    function 归(oldVal, idx, label) {
      var v = 文(oldVal);
      if (!v) return '';
      var mapped = 查索引(idx, v);
      if (mapped !== v) 变更.push(label + ': ' + v + ' → ' + mapped);
      return mapped;
    }

    (p.技能 || []).forEach(function (sk) {
      if (sk && sk.attr) sk.attr = 归(sk.attr, attrIdx, '技能属性');
    });
    (p.派生 || []).forEach(function (dv) {
      if (!dv) return;
      if (dv.ref) dv.ref = 归(dv.ref, attrIdx, '派生属性');
      if (是数组(dv.terms)) dv.terms.forEach(function (t) { if (t && t.ref) t.ref = 归(t.ref, attrIdx, '派生项属性'); });
      if (是数组(dv.refs)) dv.refs = dv.refs.map(function (r) { return 归(r, attrIdx, '聚合属性'); });
    });

    function 归效果(list) {
      (list || []).forEach(function (ef) {
        if (!ef || !是对象(ef)) return;
        if (ef.target) {
          if (ef.op === 'mod_resource') ef.target = 归(ef.target, resIdx, '效果资源');
          else if (ef.op === 'tick_clock') ef.target = 归(ef.target, clockIdx, '效果时钟');
          else if (ef.op === 'unlock_clue' || ef.op === 'pollute_clue' || ef.op === 'heal_polluted') ef.target = 归(ef.target, clueIdx, '效果线索');
          else if (ef.op === 'move_scene') ef.target = 归(ef.target, sceneIdx, '效果场景');
          else if (ef.op === 'draw_deck') ef.target = 归(ef.target, deckIdx, '效果牌堆');
          else if (ef.op === 'add_tag' || ef.op === 'remove_tag') ef.target = 归(ef.target, tagIdx, '效果标签');
          else if (ef.op === 'grant_item' || ef.op === 'consume_item') ef.target = 归(ef.target, itemIdx, '效果道具');
          else if (ef.op === 'grant_ability') ef.target = 归(ef.target, abIdx, '效果特技');
          else if (ef.op === 'trigger_ending') ef.target = 归(ef.target, endIdx, '效果结局');
        }
        if (ef.op === 'switch_phase' && ef.threat_id) ef.threat_id = 归(ef.threat_id, threatIdx, '遭遇威胁');
        if (ef.op === 'enqueue_followup' && ef.skill) ef.skill = 归(ef.skill, skillIdx, '后续技能');
      });
    }

    (p.资源 || []).forEach(function (rs) {
      if (!rs) return;
      if (rs.on_limit) 归效果(rs.on_limit);
      if (rs.on_shock) 归效果(rs.on_shock);
    });
    (p.特技 || []).forEach(function (ab) {
      if (!ab) return;
      if (ab.skill) ab.skill = 归(ab.skill, skillIdx, '特技技能');
      if (ab.cost_res) ab.cost_res = 归(ab.cost_res, resIdx, '特技消耗资源');
      if (ab.effects) 归效果(ab.effects);
    });
    (p.人物 || []).forEach(function (npc) {
      if (!npc) return;
      if (npc.assist_skill) npc.assist_skill = 归(npc.assist_skill, skillIdx, '队友协同技能');
      if (npc.assist_effects) 归效果(npc.assist_effects);
    });
    (p.结局 || []).forEach(function (ed) {
      if (!ed) return;
      if (ed.type === 'victory') ed.type = 'triumph';
      if (ed.effects) 归效果(ed.effects);
    });
    (p.道具 || []).forEach(function (it) {
      if (!it) return;
      if (it.passive_tag) it.passive_tag = 归(it.passive_tag, tagIdx, '道具常驻标签');
      归效果(it.effects);
    });
    (p.威胁 || []).forEach(function (th) {
      if (!th) return;
      if (th.resist_skill) th.resist_skill = 归(th.resist_skill, skillIdx, '威胁对抗技能');
      if (th.weakness_tag) th.weakness_tag = 归(th.weakness_tag, tagIdx, '威胁弱点标签');
      if (是数组(th.alt_skills)) th.alt_skills = th.alt_skills.map(function (s) { return 归(s, skillIdx, '威胁备选技能'); });
      (th.intents || []).forEach(function (it) { 归效果(it && it.effects); });
      if (th.on_defeat) 归效果(th.on_defeat);
    });
    if (p.开场路线 && 是对象(p.开场路线)) {
      Object.keys(p.开场路线).forEach(function (ok) {
        if (p.开场路线[ok]) p.开场路线[ok] = 归(p.开场路线[ok], sceneIdx, '开场路线场景');
      });
    }
    (p.建角 && p.建角.presets || []).forEach(function (pr) {
      if (!pr) return;
      if (是数组(pr.init_items)) pr.init_items = pr.init_items.map(function (id) { return 归(id, itemIdx, '预设初始道具'); });
      if (是数组(pr.init_tags)) pr.init_tags = pr.init_tags.map(function (id) { return 归(id, tagIdx, '预设天赋标签'); });
      if (是数组(pr.init_abilities)) pr.init_abilities = pr.init_abilities.map(function (id) { return 归(id, abIdx, '预设初始特技'); });
    });
    (p.时钟 || []).forEach(function (ck) { 归效果(ck && ck.on_full); });
    (p.牌堆 || []).forEach(function (dk) {
      (dk && dk.cards || []).forEach(function (c) { 归效果(c && c.effects); });
    });
    (p.场景 || []).forEach(function (sc) {
      if (!sc) return;
      兼容旧进场效果(sc);
      if (sc.on_enter) 归效果(sc.on_enter);
      (sc.exits || []).forEach(function (ex, idx2) {
        if (typeof ex === 'string') sc.exits[idx2] = 归(ex, sceneIdx, '场景出口');
        else if (ex && ex.target) ex.target = 归(ex.target, sceneIdx, '场景出口');
      });
      (sc.hotzones || []).forEach(function (hz) {
        if (!hz) return;
        if (hz.skill) hz.skill = 归(hz.skill, skillIdx, '热点技能');
        if (hz.alt_skills) hz.alt_skills = hz.alt_skills.map(function (s) { return 归(s, skillIdx, '热点备选技能'); });
        if (hz.threat_id) hz.threat_id = 归(hz.threat_id, threatIdx, '热点威胁');
        if (hz.move_to) hz.move_to = 归(hz.move_to, sceneIdx, '热点跳转场景');
        if (hz.outcomes && 是对象(hz.outcomes)) {
          Object.keys(hz.outcomes).forEach(function (k) { 归效果(hz.outcomes[k]); });
        }
        if (hz.core_clue) hz.core_clue = 归(hz.core_clue, clueIdx, '热点核心线索');
      });
    });

    (p.商店 || []).forEach(function (sh) {
      if (!sh) return;
      if (sh.scene_id) sh.scene_id = 归(sh.scene_id, sceneIdx, '商铺场景');
      if (sh.npc_id) sh.npc_id = 归(sh.npc_id, npcIdx, '商铺店主');
      if (!是数组(sh.goods)) sh.goods = [];
      sh.goods.forEach(function (gd) {
        if (!gd) return;
        if (gd.item_id) gd.item_id = 归(gd.item_id, itemIdx, '商品道具');
        if (!gd.id && gd.item_id) gd.id = gd.item_id;
      });
    });

    if (p.规则 && p.规则.intervention && p.规则.intervention.boost_resource) {
      p.规则.intervention.boost_resource = 归(p.规则.intervention.boost_resource, resIdx, '干涉资源');
    }
    if (p.规则 && p.规则.intervention && p.规则.intervention.shift_resource) {
      p.规则.intervention.shift_resource = 归(p.规则.intervention.shift_resource, resIdx, '升档资源');
    }
    if (p.规则 && p.规则.intervention && p.规则.intervention.flashback_resource) {
      p.规则.intervention.flashback_resource = 归(p.规则.intervention.flashback_resource, resIdx, '闪回资源');
    }

    return { pack: p, 变更: 变更 };
  }

  /* ---------------- 2. Entity（单层 DAG + when + tags） ---------------- */
  function 校验派生拓扑(derivedSpecs, attrDefs) {
    var attrSet = Object.create(null);
    (attrDefs || []).forEach(function (a) { if (a && a.id) attrSet[a.id] = true; });
    var derivedIds = Object.create(null);
    (derivedSpecs || []).forEach(function (d) { if (d && d.id) derivedIds[d.id] = true; });
    var 错 = [];
    (derivedSpecs || []).forEach(function (d) {
      if (!d || !d.id) { 错.push('派生项缺少 id'); return; }
      var refs = [];
      if (d.op === 'linear') refs = (d.terms || []).map(function (t) { return t && t.ref; });
      else if (d.op === 'step_table') refs = [d.ref];
      else if (d.op === 'aggregate') refs = (d.refs || []).slice();
      else { 错.push('派生「' + d.id + '」算子不受支持：' + d.op); return; }
      refs.forEach(function (r) {
        if (!r) { 错.push('派生「' + d.id + '」引用了空属性'); return; }
        if (derivedIds[r]) { 错.push('派生「' + d.id + '」不允许链式引用派生「' + r + '」（必须单层 DAG）'); return; }
        if (!attrSet[r]) 错.push('派生「' + d.id + '」引用了不存在的基础属性：' + r);
      });
    });
    return 错;
  }

  function 计算派生(attrs, derivedSpecs) {
    var base = attrs || {};
    var out = Object.create(null);
    (derivedSpecs || []).forEach(function (d) {
      if (!d || !d.id) return;
      var val = 0;
      if (d.op === 'linear') {
        val = 数(d.base, 0);
        (d.terms || []).forEach(function (t) {
          if (!t || !t.ref) return;
          val += 数(base[t.ref], 0) * 数(t.mul, 1);
        });
      } else if (d.op === 'step_table') {
        var x = 数(base[d.ref], 0);
        var rows = (d.table || []).slice().sort(function (a, b) { return 数(b.gte, -999999) - 数(a.gte, -999999); });
        val = 数(d.fallback, 0);
        for (var i = 0; i < rows.length; i++) {
          if (x >= 数(rows[i].gte, 0)) { val = 数(rows[i].value, 0); break; }
        }
      } else if (d.op === 'aggregate') {
        var vals = (d.refs || []).map(function (r) { return 数(base[r], 0); });
        if (d.mode === 'max') val = vals.length ? Math.max.apply(null, vals) : 0;
        else if (d.mode === 'min') val = vals.length ? Math.min.apply(null, vals) : 0;
        else if (d.mode === 'avg') val = vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : 0;
        else val = vals.reduce(function (a, b) { return a + b; }, 0);
        val = val * 数(d.mul, 1) + 数(d.add, 0);
      }
      if (d.floor) val = Math.floor(val);
      else if (d.ceil) val = Math.ceil(val);
      if (d.min != null) val = Math.max(数(d.min, val), val);
      if (d.max != null) val = Math.min(数(d.max, val), val);
      out[d.id] = val;
    });
    return out;
  }

  function 匹配条件(whenStr, ctx) {
    var w = 文(whenStr);
    if (!w) return true;
    var state = (ctx && ctx.state) || {};
    var flags = state.flags || {};
    var tags = state.tags || [];
    var resources = state.resources || {};
    var orParts = w.split('||').map(function (x) { return x.trim(); }).filter(Boolean);
    for (var i = 0; i < orParts.length; i++) {
      var andParts = orParts[i].split('&&').map(function (x) { return x.trim(); }).filter(Boolean);
      var allOk = true;
      for (var j = 0; j < andParts.length; j++) {
        if (!匹配单条(andParts[j])) { allOk = false; break; }
      }
      if (allOk) return true;
    }
    return false;

    function 匹配单条(tok) {
      var m;
      if ((m = /^scene==(.+)$/.exec(tok))) return 文(state.scene) === 文(m[1]);
      if ((m = /^phase==(.+)$/.exec(tok))) return 文(state.phase || 'explore') === 文(m[1]);
      if ((m = /^skill==(.+)$/.exec(tok))) return 文(ctx && ctx.skillId) === 文(m[1]);
      if ((m = /^(?:range|zone)==(engaged|near|far)$/.exec(tok))) {
        var encZone = (state.encounter && state.encounter.range) ? 文(state.encounter.range) : '';
        return encZone === m[1];
      }
      if ((m = /^money\s*(<=|>=|==|<|>)\s*(-?\d+)$/.exec(tok))) {
        var curMoney = state.money != null ? 整数(state.money, 0) : 0;
        var mRhs = 整数(m[2], 0);
        if (m[1] === '<=') return curMoney <= mRhs;
        if (m[1] === '>=') return curMoney >= mRhs;
        if (m[1] === '==') return curMoney === mRhs;
        if (m[1] === '<') return curMoney < mRhs;
        if (m[1] === '>') return curMoney > mRhs;
      }
      if ((m = /^flag:(.+)$/.exec(tok))) return !!flags[文(m[1])];
      if ((m = /^!flag:(.+)$/.exec(tok))) return !flags[文(m[1])];
      if ((m = /^tag:(.+)$/.exec(tok))) {
        var tid = 文(m[1]);
        var hasDynTag = (state.dyn_tags || []).some(function (t) { return t && (t.id === tid || t.name === tid); });
        return hasDynTag || tags.some(function (t) { return (typeof t === 'string' ? t : t && t.id) === tid; });
      }
      if ((m = /^!tag:(.+)$/.exec(tok))) {
        var tid2 = 文(m[1]);
        var hasDynTag2 = (state.dyn_tags || []).some(function (t) { return t && (t.id === tid2 || t.name === tid2); });
        return !hasDynTag2 && !tags.some(function (t) { return (typeof t === 'string' ? t : t && t.id) === tid2; });
      }
      if ((m = /^clue\.([A-Za-z0-9_-]+)\s*(==|!=)\s*(truth|surface|polluted)$/.exec(tok))) {
        var cObj = (state.clues && state.clues[m[1]]) || null;
        var cState = cObj ? cObj.state : 'locked';
        return m[2] === '==' ? (cState === m[3]) : (cState !== m[3]);
      }
      if ((m = /^(!?)clue:([A-Za-z0-9_-]+)$/.exec(tok))) {
        var cObj2 = (state.clues && state.clues[m[2]]) || null;
        var isTruth = !!(cObj2 && cObj2.state === 'truth');
        return m[1] === '!' ? !isTruth : isTruth;
      }
      if ((m = /^(!?)item:(.+)$/.exec(tok))) {
        var iid = 文(m[2]);
        var itObj = state.items && state.items[iid];
        var hasIt = !!(itObj && (itObj.mode === 'infinite' || (itObj.mode === 'usage_die' ? itObj.die !== 'empty' : 整数(itObj.charges, 0) > 0)));
        return m[1] === '!' ? !hasIt : hasIt;
      }
      if ((m = /^(!?)ability:(.+)$/.exec(tok))) {
        var aid = 文(m[2]);
        var hasAb = (state.abilities || []).indexOf(aid) >= 0 || (state.dyn_abilities || []).some(function (a) { return a && (a.id === aid || a.name === aid); });
        return m[1] === '!' ? !hasAb : hasAb;
      }
      if ((m = /^(!?)party:(.+)$/.exec(tok))) {
        var pid = 文(m[2]);
        var inParty = (state.party || []).indexOf(pid) >= 0;
        return m[1] === '!' ? !inParty : inParty;
      }
      if ((m = /^aff\.([A-Za-z0-9_-]+)\s*(<=|>=|==|<|>)\s*(-?\d+(?:\.\d+)?)$/.exec(tok))) {
        var aCur = (state.affinity && state.affinity[m[1]] != null) ? 数(state.affinity[m[1]], 30) : 30;
        var aRhs = Number(m[3]);
        if (m[2] === '<=') return aCur <= aRhs;
        if (m[2] === '>=') return aCur >= aRhs;
        if (m[2] === '==') return aCur === aRhs;
        if (m[2] === '<') return aCur < aRhs;
        if (m[2] === '>') return aCur > aRhs;
      }
      if ((m = /^clock\.([A-Za-z0-9_-]+)\s*(<=|>=|==|<|>)\s*(-?\d+(?:\.\d+)?)$/.exec(tok))) {
        var ckCur = (state.clocks && state.clocks[m[1]] != null) ? 数(state.clocks[m[1]], 0) : 0;
        var ckRhs = Number(m[3]);
        if (m[2] === '<=') return ckCur <= ckRhs;
        if (m[2] === '>=') return ckCur >= ckRhs;
        if (m[2] === '==') return ckCur === ckRhs;
        if (m[2] === '<') return ckCur < ckRhs;
        if (m[2] === '>') return ckCur > ckRhs;
      }
      if ((m = /^threat_hp\s*(<=|>=|==|<|>)\s*(-?\d+(?:\.\d+)?)$/.exec(tok))) {
        var thCur = state.encounter ? 数(state.encounter.hp_cur, 0) : 0;
        var thRhs = Number(m[2]);
        if (m[1] === '<=') return thCur <= thRhs;
        if (m[1] === '>=') return thCur >= thRhs;
        if (m[1] === '==') return thCur === thRhs;
        if (m[1] === '<') return thCur < thRhs;
        if (m[1] === '>') return thCur > thRhs;
      }
      if ((m = /^resource\.([A-Za-z0-9_-]+)\s*(<=|>=|==|<|>)\s*(-?\d+(?:\.\d+)?)$/.exec(tok))) {
        var r = resources[m[1]];
        var cur = 是对象(r) ? 数(r.cur, 0) : 数(r, 0);
        var rhs = Number(m[3]);
        if (m[2] === '<=') return cur <= rhs;
        if (m[2] === '>=') return cur >= rhs;
        if (m[2] === '==') return cur === rhs;
        if (m[2] === '<') return cur < rhs;
        if (m[2] === '>') return cur > rhs;
      }
      return false;
    }
  }

  function 收集标签修正(state, pack, checkCtx) {
    var defs = Object.create(null);
    ((pack && pack.标签) || []).forEach(function (d) { if (d && d.id) defs[d.id] = d; });
    var active = (state && state.tags) || [];
    var chosenByGroup = Object.create(null);
    var ungrouped = [];
    var seenIds = Object.create(null);
    function 并入标签定义(def) {
      if (!def || !def.id || seenIds[def.id]) return;
      if (def.when && !匹配条件(def.when, { state: state, skillId: checkCtx && checkCtx.skillId })) return;
      seenIds[def.id] = true;
      if (def.exclusiveGroup) {
        var prev = chosenByGroup[def.exclusiveGroup];
        var prio = 数(def.priority, 0);
        if (!prev || prio >= 数(prev.priority, 0)) chosenByGroup[def.exclusiveGroup] = def;
      } else {
        ungrouped.push(def);
      }
    }
    active.forEach(function (entry) {
      var id = typeof entry === 'string' ? entry : (entry && entry.id);
      并入标签定义(defs[id]);
    });
    /* 遗物/装备道具被动 passive_tag 自动叠加 */
    var ownedItems = (state && state.items) || {};
    ((pack && pack.道具) || []).forEach(function (it) {
      if (!it || !it.id || !it.passive_tag) return;
      var cur = ownedItems[it.id];
      var hasIt = !!(cur && (cur.mode === 'infinite' || (cur.mode === 'usage_die' ? cur.die !== 'empty' : 整数(cur.charges, 0) > 0)));
      if (hasIt && defs[it.passive_tag]) 并入标签定义(defs[it.passive_tag]);
    });
    var finalTags = ungrouped.concat(Object.keys(chosenByGroup).map(function (g) { return chosenByGroup[g]; }));
    var flatMod = 0, bonusDice = 0, penaltyDice = 0, advantage = false, disadvantage = false, poolMod = 0;
    var mitigate = 0, protectFumble = false, shiftDegree = 0;
    var auras = [];
    finalTags.forEach(function (t) {
      var mod = t.mod || {};
      flatMod += 数(mod.flat, 0);
      bonusDice += 数(mod.bonus_dice, 0);
      penaltyDice += 数(mod.penalty_dice, 0);
      poolMod += 数(mod.pool_mod, 0);
      mitigate += 数(mod.mitigate, 0);
      shiftDegree += 整数(mod.shift_degree, 0);
      if (mod.protect_fumble) protectFumble = true;
      if (mod.advantage) advantage = true;
      if (mod.disadvantage) disadvantage = true;
      if (文(t.aura_text)) auras.push(去数字定性(t.aura_text));
    });
    /* 动态剧情习得的血脉/天赋标签 */
    ((state && state.dyn_tags) || []).forEach(function (dt) {
      if (!dt) return;
      flatMod += 数(dt.flat, 0);
      bonusDice += 数(dt.bd, 0);
      penaltyDice += 数(dt.pd, 0);
      mitigate += 数(dt.mit, 0);
      shiftDegree += 整数(dt.sd, 0);
      if (dt.pf) protectFumble = true;
      if (文(dt.aura || dt.name)) auras.push(去数字定性(dt.aura || dt.name));
    });
    /* 同行队友在场专长协助加成（仅当技能命中 assist_skill 且好感 >= 45 时） */
    var ctxSkill = checkCtx && checkCtx.skillId ? 文(checkCtx.skillId) : '';
    if (ctxSkill && state && 是数组(state.party) && state.party.length) {
      var isD100 = !!(pack && pack.规则 && pack.规则.dice_mode === 'd100_tier');
      state.party.forEach(function (pid) {
        var npc = 找人物(pack, pid);
        if (!npc || !npc.assist_skill || 文(npc.assist_skill) !== ctxSkill) return;
        var aff = (state.affinity && state.affinity[pid] != null) ? 数(state.affinity[pid], 30) : 30;
        if (aff >= 85) {
          flatMod += isD100 ? 10 : 2;
          protectFumble = true;
          auras.push(去数字定性((npc.name || pid) + '生死相托默契协助'));
        } else if (aff >= 45) {
          flatMod += isD100 ? 5 : 1;
          auras.push(去数字定性((npc.name || pid) + '在旁协助照应'));
        }
      });
    }
    return {
      tags: finalTags,
      flatMod: 限(flatMod, -20, 20),
      bonusDice: 限(bonusDice, 0, 2),
      penaltyDice: 限(penaltyDice, 0, 2),
      poolMod: 限(poolMod, -2, 3),
      advantage: advantage,
      disadvantage: disadvantage,
      mitigate: 限(mitigate, 0, 3),
      protect_fumble: protectFumble,
      shift_degree: 限(shiftDegree, -1, 1),
      auras: auras
    };
  }

  /* ---------------- 3. DiceKernel (CSPRNG + 6 Modes + Deck) ---------------- */
  function 取Crypto() {
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') return crypto;
    try {
      if (typeof require === 'function') {
        var nc = require('node:crypto');
        if (nc && nc.webcrypto && typeof nc.webcrypto.getRandomValues === 'function') return nc.webcrypto;
      }
    } catch (e) {}
    return null;
  }

  function 安全随机整数(min, max, rng) {
    var lo = Math.floor(数(min, 1));
    var hi = Math.floor(数(max, 6));
    if (hi <= lo) return lo;
    var span = hi - lo + 1;
    if (typeof rng === 'function') {
      var r = Math.min(0.999999999, Math.max(0, Number(rng())));
      return lo + Math.floor(r * span);
    }
    var c = 取Crypto();
    if (c) {
      var buf = new Uint32Array(1);
      var maxValid = Math.floor(0x100000000 / span) * span - 1;
      for (var tries = 0; tries < 64; tries++) {
        c.getRandomValues(buf);
        if (buf[0] <= maxValid) return lo + (buf[0] % span);
      }
    }
    return lo + Math.floor(Math.random() * span);
  }

  function 掷骰(spec, opts) {
    var s = spec || {};
    var o = opts || {};
    var rng = o.rng;
    var mode = 文(s.mode) || 'ndm_sum';

    if (mode === 'd100_tier') {
      var bonus = Math.max(0, 整数(s.bonus_dice, 0) + 整数(o.bonus_dice, 0));
      var penalty = Math.max(0, 整数(s.penalty_dice, 0) + 整数(o.penalty_dice, 0));
      var net = bonus - penalty;
      var tensCount = 1 + Math.abs(net);
      var tensRolls = [];
      for (var i = 0; i < tensCount; i++) tensRolls.push(安全随机整数(0, 9, rng) * 10);
      var units = 安全随机整数(0, 9, rng);
      var candidates = tensRolls.map(function (t) { return (t === 0 && units === 0) ? 100 : (t + units); });
      var chosen = net > 0 ? Math.min.apply(null, candidates) : (net < 0 ? Math.max.apply(null, candidates) : candidates[0]);
      return {
        mode: 'd100_tier',
        tensRolls: tensRolls,
        units: units,
        candidates: candidates,
        netDice: net,
        rolls: [chosen],
        total: chosen,
        rawTotal: chosen
      };
    }

    if (mode === 'pool_count') {
      var pool = Math.max(1, 整数(s.pool_size, 1) + 整数(o.pool_mod, 0));
      var sides = Math.max(2, 整数(s.sides, 6));
      var hitGte = 整数(s.hit_gte, 5);
      var explodeGte = 整数(s.explode_gte, 0);
      var limit = 整数(s.limit, 0);
      var dangerDice = 限(整数(s.danger_dice, 0) + 整数(o.danger_dice, 0), 0, pool);
      var normalDice = pool - dangerDice;
      var rolls = [];
      var dangerRolls = [];

      function 掷颗(isDanger) {
        var v = 安全随机整数(1, sides, rng);
        rolls.push(v);
        if (isDanger) dangerRolls.push(v);
        if (explodeGte > 0 && v >= explodeGte) {
          var guard = 0;
          while (v >= explodeGte && guard < 12) {
            guard++;
            v = 安全随机整数(1, sides, rng);
            rolls.push(v);
            if (isDanger) dangerRolls.push(v);
          }
        }
      }
      for (var i1 = 0; i1 < normalDice; i1++) 掷颗(false);
      for (var i2 = 0; i2 < dangerDice; i2++) 掷颗(true);

      var rawHits = rolls.filter(function (v) { return v >= hitGte; }).length;
      var hits = limit > 0 ? Math.min(rawHits, limit) : rawHits;
      var ones = rolls.filter(function (v) { return v === 1; }).length;
      var glitchRule = 文(s.glitch_rule) || 'none';
      var glitch = false, critGlitch = false;
      if (glitchRule === 'half_ones' && ones > rolls.length / 2) {
        glitch = true;
        if (hits === 0) critGlitch = true;
      } else if (glitchRule === 'zero_hits_and_ones' && hits === 0 && ones > 0) {
        critGlitch = true;
      }
      var dangerCritFace = 整数(s.danger_crit_face, 10);
      var dangerFailFace = 整数(s.danger_fail_face, 1);
      var messyCrit = dangerDice > 0 && dangerRolls.some(function (v) { return v >= dangerCritFace; }) && hits >= Math.max(1, 整数(s.target_hits, 1));
      var panicOrBestial = dangerDice > 0 && dangerRolls.some(function (v) { return v <= dangerFailFace; });
      return {
        mode: 'pool_count',
        rolls: rolls,
        dangerRolls: dangerRolls,
        rawHits: rawHits,
        total: hits,
        hits: hits,
        ones: ones,
        glitch: glitch,
        critGlitch: critGlitch,
        messyCrit: messyCrit,
        dangerFail: panicOrBestial
      };
    }

    if (mode === 'pool_highest') {
      var psize = 整数(s.pool_size, 1) + 整数(o.pool_mod, 0);
      var sides2 = Math.max(2, 整数(s.sides, 6));
      var zeroPenalty = psize <= 0;
      var cnt = zeroPenalty ? 2 : psize;
      var rlist = [];
      for (var k = 0; k < cnt; k++) rlist.push(安全随机整数(1, sides2, rng));
      var best = zeroPenalty ? Math.min.apply(null, rlist) : Math.max.apply(null, rlist);
      var sixes = zeroPenalty ? 0 : rlist.filter(function (v) { return v === sides2; }).length;
      return {
        mode: 'pool_highest',
        rolls: rlist,
        zeroPenalty: zeroPenalty,
        total: best,
        sixes: sixes,
        doubleSix: sixes >= 2
      };
    }

    if (mode === 'vs_challenge_dice') {
      var actionDie = 安全随机整数(1, 6, rng);
      var mod = 整数(s.mod, 0) + 整数(o.flat_mod, 0);
      var score = Math.min(10, actionDie + mod);
      var c1 = 安全随机整数(1, 10, rng);
      var c2 = 安全随机整数(1, 10, rng);
      var beats = (score > c1 ? 1 : 0) + (score > c2 ? 1 : 0);
      return {
        mode: 'vs_challenge_dice',
        actionDie: actionDie,
        mod: mod,
        score: score,
        challengeDice: [c1, c2],
        rolls: [actionDie, c1, c2],
        total: beats,
        matchTwist: c1 === c2
      };
    }

    if (mode === 'usage_die') {
      var chain = (是数组(s.chain) && s.chain.length) ? s.chain.slice() : ['d12', 'd10', 'd8', 'd6', 'd4'];
      var cur = 文(s.current) || chain[0];
      var idx = chain.indexOf(cur);
      if (idx < 0) idx = 0;
      var dieSides = Math.max(2, parseInt(String(chain[idx]).replace(/^d/i, ''), 10) || 6);
      var roll = 安全随机整数(1, dieSides, rng);
      var degradeLte = 整数(s.degrade_lte, 2);
      var degraded = roll <= degradeLte;
      var depleted = false;
      var nextDie = chain[idx];
      if (degraded) {
        if (idx + 1 >= chain.length) { depleted = true; nextDie = 'empty'; }
        else nextDie = chain[idx + 1];
      }
      return {
        mode: 'usage_die',
        current: chain[idx],
        nextDie: nextDie,
        rolls: [roll],
        total: roll,
        degraded: degraded,
        depleted: depleted
      };
    }

    /* 默认 ndm_sum（含 kh/kl、4dF、优势劣势） */
    var count = Math.max(1, 整数(s.count, 1));
    var sides3 = Math.max(2, 整数(s.sides, 20));
    var keep = 文(s.keep) || 'all';
    if (o.advantage && !o.disadvantage && count === 1 && sides3 === 20) { count = 2; keep = 'kh'; }
    else if (o.disadvantage && !o.advantage && count === 1 && sides3 === 20) { count = 2; keep = 'kl'; }
    var keepN = Math.max(1, 整数(s.keep_n, 1));
    var arr = [];
    for (var j = 0; j < count; j++) {
      arr.push(s.fudge ? (安全随机整数(1, 3, rng) - 2) : 安全随机整数(1, sides3, rng));
    }
    var kept = arr.slice();
    if (keep === 'kh') kept = arr.slice().sort(function (a, b) { return b - a; }).slice(0, keepN);
    else if (keep === 'kl') kept = arr.slice().sort(function (a, b) { return a - b; }).slice(0, keepN);
    var sum = kept.reduce(function (a, b) { return a + b; }, 0);
    return {
      mode: 'ndm_sum',
      rolls: arr,
      kept: kept,
      keep: keep,
      sides: sides3,
      fudge: !!s.fudge,
      rawTotal: sum,
      total: sum + 整数(o.flat_mod, 0)
    };
  }

  function 初始化牌堆态(deckDef, rng) {
    var ids = ((deckDef && deckDef.cards) || []).map(function (c) { return c.id; }).filter(Boolean);
    var pile = 洗牌数组(ids, rng);
    return { draw: pile, discard: [] };
  }

  function 洗牌数组(arr, rng) {
    var out = (arr || []).slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = 安全随机整数(0, i, rng);
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function 抽牌(deckState, deckDef, count, rng) {
    var st = deckState ? 深(deckState) : 初始化牌堆态(deckDef, rng);
    var n = Math.max(1, 整数(count, 1));
    var cardMap = Object.create(null);
    ((deckDef && deckDef.cards) || []).forEach(function (c) { if (c && c.id) cardMap[c.id] = c; });
    var drawn = [];
    var reshuffled = false;
    for (var i = 0; i < n; i++) {
      if (!st.draw.length) {
        if (!st.discard.length) break;
        st.draw = 洗牌数组(st.discard, rng);
        st.discard = [];
        reshuffled = true;
      }
      var cid = st.draw.shift();
      st.discard.push(cid);
      if (cardMap[cid]) drawn.push(cardMap[cid]);
    }
    return { nextDeckState: st, drawn: drawn, reshuffled: reshuffled };
  }

  function 塞牌(deckState, cardId, toTop, rng) {
    var st = deckState ? 深(deckState) : { draw: [], discard: [] };
    if (!文(cardId)) return st;
    if (toTop) st.draw.unshift(cardId);
    else {
      st.draw.push(cardId);
      st.draw = 洗牌数组(st.draw, rng);
    }
    return st;
  }

  /* ---------------- 4. Resolver (4 Comparators -> 5 Fixed Degrees) ---------------- */
  function 移档(deg, delta) {
    var i = DEGREES.indexOf(deg);
    if (i < 0) i = 3;
    return DEGREES[限(i - delta, 0, DEGREES.length - 1)];
  }

  function 判定(rollResult, targetSpec, compSpec, degreeLabels) {
    var r = rollResult || {};
    var t = targetSpec || {};
    var c = compSpec || {};
    var labels = Object.assign({}, DEFAULT_DEGREE_LABELS, degreeLabels || {});
    var comparator = 文(c.comparator) || 'gte_dc';
    var total = 数(r.total, 0);
    var targetVal = 数(t.target, 10);
    var difficulty = 文(t.difficulty) || 'regular';
    var degree = 'failure';
    var subTier = '';
    var complications = [];

    if (comparator === 'lte_target') {
      var critMax = 整数(c.crit_max, 1);
      var fumbleThreshold = 整数(c.fumble_threshold, 50);
      var fumbleHigh = 整数(c.fumble_min_high, 100);
      var fumbleLow = 整数(c.fumble_min_low, 96);
      var extremeVal = Math.max(1, Math.floor(targetVal * 数(c.extreme_ratio, 0.2)));
      var hardVal = Math.max(1, Math.floor(targetVal * 数(c.hard_ratio, 0.5)));
      var fumbleMin = targetVal >= fumbleThreshold ? fumbleHigh : fumbleLow;
      var requiredTarget = difficulty === 'extreme' ? extremeVal : (difficulty === 'hard' ? hardVal : targetVal);

      if (total <= critMax) { degree = 'crit_success'; subTier = 'extreme'; }
      else if (total >= fumbleMin) { degree = 'crit_failure'; subTier = 'fumble'; }
      else if (total <= extremeVal) { degree = 'crit_success'; subTier = 'extreme'; }
      else if (total <= hardVal && requiredTarget >= hardVal) { degree = 'success'; subTier = 'hard'; }
      else if (total <= targetVal && requiredTarget >= targetVal) { degree = 'success'; subTier = 'regular'; }
      else { degree = 'failure'; subTier = 'fail'; }
      t._effectiveTarget = requiredTarget;
    } else if (comparator === 'band') {
      var bands = 是数组(c.bands) ? c.bands : [];
      var matched = null;
      for (var i = 0; i < bands.length; i++) {
        var b = bands[i];
        if (!b) continue;
        if (b.require_double_six && !r.doubleSix) continue;
        if (b.min != null && total < 数(b.min, -999)) continue;
        if (b.max != null && total > 数(b.max, 999)) continue;
        matched = b;
        break;
      }
      degree = matched && DEGREES.indexOf(matched.degree) >= 0 ? matched.degree : 'failure';
    } else if (comparator === 'opposed') {
      var oppTotal = 数(t.oppTotal, 0);
      if (total > oppTotal + 整数(c.crit_margin, 999)) degree = 'crit_success';
      else if (total > oppTotal) degree = 'success';
      else if (total === oppTotal && c.tie_is_partial !== false) degree = 'partial';
      else if (total < oppTotal - 整数(c.crit_margin, 999)) degree = 'crit_failure';
      else degree = 'failure';
    } else {
      /* gte_dc (D&D 5e / PF2e / Shadowrun / GURPS 等) */
      var dc = targetVal;
      var margin = total - dc;
      var critMargin = 整数(c.crit_margin, 0);
      degree = margin >= 0 ? 'success' : 'failure';
      if (critMargin > 0) {
        if (margin >= critMargin) degree = 'crit_success';
        else if (margin <= -critMargin) degree = 'crit_failure';
      }
      var nat = r.kept && r.kept.length === 1 ? r.kept[0] : null;
      if (r.sides === 20 && nat != null) {
        if (nat === 20 && c.nat20_shift) degree = 移档(degree, 整数(c.nat20_shift, 1));
        if (nat === 1 && c.nat1_shift) degree = 移档(degree, -整数(c.nat1_shift, 1));
      }
    }

    if (r.glitch) complications.push('glitch');
    if (r.critGlitch) { complications.push('crit_glitch'); degree = 'crit_failure'; }
    if (r.messyCrit) complications.push('messy_crit');
    if (r.dangerFail) complications.push('danger_fail');
    if (r.matchTwist) complications.push('match_twist');
    if (r.depleted) complications.push('usage_depleted');
    if (r.zeroPenalty) complications.push('zero_dice_penalty');
    if (t.protect_fumble && degree === 'crit_failure') {
      degree = 'failure';
      complications.push('fumble_protected');
    }
    if (t.shift_degree) {
      degree = 移档(degree, 限(整数(t.shift_degree, 0), -1, 1));
    }

    var effTarget = comparator === 'opposed' ? 数(t.oppTotal, 0) : (t._effectiveTarget != null ? t._effectiveTarget : targetVal);
    return {
      degree: degree,
      degreeLabel: labels[degree] || DEFAULT_DEGREE_LABELS[degree],
      comparator: comparator,
      roll: r,
      total: total,
      target: targetVal,
      oppTotal: comparator === 'opposed' ? 数(t.oppTotal, 0) : undefined,
      effectiveTarget: effTarget,
      difficulty: difficulty,
      margin: comparator === 'lte_target' ? (effTarget - total) : (total - effTarget),
      subTier: subTier,
      complications: complications,
      blind: !!t.blind
    };
  }

  /* 统一检定规格构造器（玩家前端与工作台模拟器共享唯一真源） */
  function 规范难度(diff) {
    var d = 文(diff).toLowerCase();
    if (d === 'hard' || d === '困难') return 'hard';
    if (d === 'extreme' || d === '极难') return 'extreme';
    return 'regular';
  }

  function 掷对抗值(pack, hotzone, rng) {
    var rules = (pack && pack.规则) || {};
    var hz = hotzone || {};
    if (hz.opp_total != null) return 数(hz.opp_total, 10);
    var mode = 文(rules.dice_mode) || 'ndm_sum';
    var count = Math.max(1, 整数(rules.count, 1));
    var sides = Math.max(2, 整数(rules.sides, mode === 'd100_tier' ? 100 : 20));
    var oppMod = 整数(hz.opp_mod, 0);
    var r = 掷骰({ mode: mode === 'd100_tier' ? 'd100_tier' : 'ndm_sum', count: count, sides: sides, fudge: !!rules.fudge }, { flat_mod: oppMod, rng: rng });
    return 数(r.total, 10);
  }

  function 构造检定(state, pack, skillOrAttrId, hotzone, extraOpts) {
    var p = pack || {};
    var rules = p.规则 || {};
    var st = state || {};
    var eo = extraOpts || {};
    var attrs = st.attrs || {};
    var derived = 计算派生(attrs, p.派生);

    var rawKey = 文(skillOrAttrId);
    var skillIdx = 建索引(p.技能, []);
    var attrIdx = 建索引(p.属性, ATTR_ALIAS_GROUPS);
    var resolvedSkillId = 查索引(skillIdx, rawKey);
    var skDef = (p.技能 || []).filter(function (s) { return s && s.id === resolvedSkillId; })[0] || null;
    var dynSk = null;
    if (!skDef && rawKey) {
      var rkLower = rawKey.toLowerCase();
      dynSk = (st.dyn_skills || []).filter(function (ds) { return ds && (文(ds.id).toLowerCase() === rkLower || 文(ds.name).toLowerCase() === rkLower); })[0] || null;
    }
    var attrDef = null;
    if (!skDef && !dynSk && rawKey) {
      var resolvedAttrId = 查索引(attrIdx, rawKey);
      attrDef = (p.属性 || []).filter(function (a) { return a && a.id === resolvedAttrId; })[0] || null;
    }

    var skVal = skDef ? 数(st.skills && st.skills[skDef.id], 数(skDef.base, 0)) : (dynSk ? 数(st.skills && st.skills[dynSk.id], 数(dynSk.base, 35)) : 0);
    var attrId = skDef ? skDef.attr : (attrDef ? attrDef.id : '');
    var attrVal = attrId ? 数(attrs[attrId], attrDef ? 数(attrDef.init, 0) : 0) : 0;
    var attrMod = (skDef && skDef.attr_mod_derived && derived[skDef.attr_mod_derived] != null) ? 数(derived[skDef.attr_mod_derived], 0) : 0;
    var tagMod = 收集标签修正(st, p, { skillId: skDef ? skDef.id : (dynSk ? dynSk.id : (attrId || rawKey)) });
    var mode = 文(rules.dice_mode) || 'ndm_sum';
    var comp = 文(rules.comparator) || 'gte_dc';
    var diff = 规范难度(hotzone && hotzone.difficulty);
    var cappedTagFlat = mode === 'd100_tier' ? 限(tagMod.flatMod, -20, 20) : ((comp === 'band' || mode === 'pool_highest') ? 限(tagMod.flatMod, -2, 2) : 限(tagMod.flatMod, -5, 5));
    var zoneFlat = 0;
    if (st.phase === 'encounter' && st.encounter && st.encounter.range) {
      if (hotzone && hotzone._isEscape && st.encounter.range === 'far') {
        zoneFlat += mode === 'd100_tier' ? 15 : 2;
      } else if (eo.abilityRange === 'far' && st.encounter.range === 'engaged') {
        zoneFlat -= mode === 'd100_tier' ? 10 : 2;
      }
    }

    var spec = { mode: mode };
    var opts = {
      flat_mod: cappedTagFlat + zoneFlat + 整数(hotzone && hotzone.mod, 0) + 整数(eo.flat_mod, 0),
      bonus_dice: tagMod.bonusDice + 整数(eo.bonus_dice, 0),
      penalty_dice: tagMod.penaltyDice + 整数(eo.penalty_dice, 0),
      pool_mod: tagMod.poolMod + 整数(eo.pool_mod, 0),
      advantage: !!(tagMod.advantage || eo.advantage),
      disadvantage: !!(tagMod.disadvantage || eo.disadvantage),
      danger_dice: 整数(eo.danger_dice, 0)
    };
    var defaultDcByDiff = diff === 'extreme' ? 18 : (diff === 'hard' ? 15 : 整数(rules.default_dc, 12));
    var targetVal = defaultDcByDiff;

    if (mode === 'd100_tier') {
      var rawTarget = (skDef || dynSk) ? (skVal > 0 ? skVal : (attrId ? attrVal : 50)) : (attrDef ? attrVal : 50);
      targetVal = 限(rawTarget + opts.flat_mod, 5, 95);
      opts.flat_mod = 0;
    } else if (mode === 'pool_highest') {
      var diceFromSkill = (skDef || dynSk) ? Math.max(skVal, attrVal) : attrVal;
      spec.pool_size = Math.max(0, diceFromSkill);
      spec.sides = 整数(rules.sides, 6);
    } else if (mode === 'pool_count') {
      spec.pool_size = Math.max(1, ((skDef || dynSk) ? skVal : 0) + attrVal);
      spec.sides = 整数(rules.sides, 6);
      spec.hit_gte = 整数(rules.hit_gte, 5);
      spec.explode_gte = 整数(rules.explode_gte, 0);
      spec.limit = 整数(rules.limit, 0);
      spec.glitch_rule = 文(rules.glitch_rule) || 'none';
      spec.danger_dice = 整数(rules.danger_dice, 0);
      if (rules.danger_crit_face != null) spec.danger_crit_face = 整数(rules.danger_crit_face, 10);
      if (rules.danger_fail_face != null) spec.danger_fail_face = 整数(rules.danger_fail_face, 1);
      targetVal = hotzone && hotzone.dc != null ? 数(hotzone.dc, 1) : (diff === 'extreme' ? 3 : (diff === 'hard' ? 2 : 1));
      spec.target_hits = Math.max(1, 整数(targetVal, 1));
    } else if (mode === 'vs_challenge_dice') {
      var vsBase = (skDef || dynSk) ? (skVal + attrMod + (skDef && !skDef.attr_mod_derived && attrId && skVal === 0 ? attrVal : 0)) : (attrDef ? attrVal : 0);
      spec.mod = vsBase;
      targetVal = 1;
    } else if (mode === 'usage_die') {
      spec.chain = (是数组(rules.usage_chain) && rules.usage_chain.length) ? rules.usage_chain.slice() : ['d8', 'd6', 'd4'];
      spec.current = spec.chain[0];
      spec.degrade_lte = 整数(rules.degrade_lte, 2);
      targetVal = 3;
    } else {
      spec.count = 整数(rules.count, 1);
      spec.sides = 整数(rules.sides, 20);
      if (rules.fudge) spec.fudge = true;
      var baseMod = (skDef || dynSk)
        ? (skVal + attrMod + (skDef && !skDef.attr_mod_derived && attrId && skVal === 0 ? attrVal : 0))
        : (attrDef ? (derived[attrDef.id + '_mod'] != null ? 数(derived[attrDef.id + '_mod'], 0) : attrVal) : 0);
      opts.flat_mod += baseMod;
      targetVal = hotzone && hotzone.dc != null ? 数(hotzone.dc, defaultDcByDiff) : defaultDcByDiff;
    }

    var tSpec = {
      target: targetVal,
      difficulty: diff,
      blind: !!(hotzone && hotzone.blind),
      protect_fumble: !!(tagMod.protect_fumble || eo.protect_fumble),
      shift_degree: 限(整数(tagMod.shift_degree, 0) + 整数(eo.shift_degree, 0), -1, 1)
    };
    if (comp === 'opposed') {
      tSpec.oppTotal = eo.oppTotal != null ? 数(eo.oppTotal, targetVal) : (hotzone && hotzone.opp_total != null ? 数(hotzone.opp_total, targetVal) : targetVal);
    }

    return {
      spec: spec,
      opts: opts,
      targetSpec: tSpec,
      skillId: skDef ? skDef.id : (dynSk ? dynSk.id : (attrId || rawKey)),
      skillName: (skDef && skDef.name) || (dynSk && dynSk.name) || (attrDef && attrDef.name) || rawKey || '动作'
    };
  }

  /* ---------------- 5. InterventionWindow (4 Operators) ---------------- */
  function 资源名(pack, rid) {
    var def = ((pack && pack.资源) || []).filter(function (x) { return x && x.id === rid; })[0];
    return (def && def.name) || rid;
  }

  function 可用干涉(state, pack, res) {
    var cfg = (pack && pack.规则 && pack.规则.intervention) || {};
    if (!res || res.blind) return [];
    var out = [];
    var resources = (state && state.resources) || {};
    function 余额(id) {
      var r = resources[id];
      return 是对象(r) ? 数(r.cur, 0) : 数(r, 0);
    }

    if (cfg.spend_to_boost) {
      var rid = cfg.boost_resource || 'luck';
      var allowFumble = !!cfg.allow_boost_on_fumble;
      var cur = 余额(rid);
      var ratio = Math.max(1, 数(cfg.boost_ratio, 1));
      var effTarget = res.effectiveTarget != null ? res.effectiveTarget : res.target;
      var need = 0;
      if (res.comparator === 'lte_target' && res.roll && res.roll.total > effTarget) {
        need = (res.roll.total - effTarget) * ratio;
      } else if (res.comparator !== 'lte_target' && res.total < effTarget) {
        need = (effTarget - res.total) * ratio;
      }
      var degAllowed = (res.degree === 'failure' || res.degree === 'partial') || (res.degree === 'crit_failure' && allowFumble);
      if (degAllowed && need > 0 && cur >= need) {
        out.push({ op: 'spend_to_boost', resource: rid, cost: need, label: '消耗 ' + need + ' 点' + 资源名(pack, rid) + ' 补成成功' });
      }
    }

    if (cfg.push_reroll && !res.pushed && (res.degree === 'failure' || res.degree === 'partial')) {
      out.push({ op: 'push_reroll', label: '孤注一掷（重掷一次，再败加倍恶化）' });
    }

    if (cfg.spend_to_shift_tier && res.degree !== 'crit_success') {
      var srid = cfg.shift_resource || 'leverage';
      var scost = Math.max(1, 整数(cfg.shift_cost, 1));
      if (余额(srid) >= scost) {
        out.push({ op: 'spend_to_shift_tier', resource: srid, cost: scost, label: '消耗 ' + scost + ' 点' + 资源名(pack, srid) + ' 提升判定档位' });
      }
    }

    if (cfg.flashback_setup && !res.flashbacked && (res.degree === 'failure' || res.degree === 'partial')) {
      var frid = cfg.flashback_resource || 'stress';
      var fcost = Math.max(1, 整数(cfg.flashback_cost, 2));
      var resDef = (pack.资源 || []).filter(function (x) { return x && x.id === frid; })[0];
      var isUpward = resDef && resDef.direction === 'up_is_bad';
      var rObj = resources[frid];
      var ok = isUpward
        ? (rObj ? (数(rObj.cur, 0) + fcost <= 数(rObj.max, 9)) : true)
        : (余额(frid) >= fcost);
      if (ok) {
        var verb = isUpward ? ('增加 ' + fcost + ' 点') : ('消耗 ' + fcost + ' 点');
        out.push({ op: 'flashback_setup', resource: frid, cost: fcost, label: '闪回铺垫（' + verb + 资源名(pack, frid) + ' 重掷/加骰）' });
      }
    }
    return out;
  }

  function 执行干涉(state, pack, res, op, opts) {
    var o = opts || {};
    var next = 深(state);
    var cfg = (pack && pack.规则 && pack.规则.intervention) || {};
    var labels = (pack && pack.规则 && pack.规则.degree_labels) || {};
    var newRes = 深(res);
    var diff = o.difficulty || res.difficulty || 'regular';
    var recheck = { target: res.target, difficulty: diff, oppTotal: res.oppTotal ?? o.oppTotal, blind: res.blind };

    if (op === 'spend_to_boost') {
      var rid = cfg.boost_resource || 'luck';
      var allowFumble = !!cfg.allow_boost_on_fumble;
      if (res.degree === 'crit_failure' && !allowFumble) return { ok: false, 错: '大失败无法用幸运挽回', state: state, resolution: res };
      var ratio = Math.max(1, 数(cfg.boost_ratio, 1));
      var effTarget = res.effectiveTarget != null ? res.effectiveTarget : res.target;
      var need = o.cost != null ? 整数(o.cost, 0)
        : (res.comparator === 'lte_target' ? Math.max(1, (res.roll.total - effTarget) * ratio) : Math.max(1, (effTarget - res.total) * ratio));
      if (!next.resources[rid] || 数(next.resources[rid].cur, 0) < need) return { ok: false, 错: '资源不足', state: state, resolution: res };
      next.resources[rid].cur -= need;
      var newRoll = 深(res.roll);
      if (res.comparator === 'lte_target') newRoll.total = Math.max(1, newRoll.total - Math.floor(need / ratio));
      else newRoll.total = newRoll.total + Math.floor(need / ratio);
      newRes = 判定(newRoll, recheck, pack.规则, labels);
      newRes.intervened = 'spend_to_boost';
      newRes.complications = (res.complications || []).concat(['spent_' + rid]);
      return { ok: true, state: next, resolution: newRes };
    }

    if (op === 'push_reroll') {
      if (res.pushed) return { ok: false, 错: '已孤注一掷过', state: state, resolution: res };
      var rerolled = o.cachedRoll || 掷骰(o.rollSpec || { mode: res.roll.mode, count: 1, sides: res.roll.sides || 20 }, {
        rng: o.rng, flat_mod: o.flat_mod, bonus_dice: o.bonus_dice, penalty_dice: o.penalty_dice,
        pool_mod: o.pool_mod, advantage: o.advantage, disadvantage: o.disadvantage, danger_dice: o.danger_dice
      });
      newRes = 判定(rerolled, recheck, pack.规则, labels);
      newRes.pushed = true;
      newRes.intervened = 'push_reroll';
      if (newRes.degree === 'failure' || newRes.degree === 'crit_failure') {
        newRes.complications = (newRes.complications || []).concat(['pushed_fail_escalation']);
      }
      return { ok: true, state: next, resolution: newRes };
    }

    if (op === 'spend_to_shift_tier') {
      var srid = cfg.shift_resource || 'leverage';
      var scost = Math.max(1, 整数(cfg.shift_cost, 1));
      if (!next.resources[srid] || 数(next.resources[srid].cur, 0) < scost) return { ok: false, 错: '筹码不足', state: state, resolution: res };
      next.resources[srid].cur -= scost;
      var shifted = 移档(res.degree, 1);
      newRes.degree = shifted;
      newRes.degreeLabel = (Object.assign({}, DEFAULT_DEGREE_LABELS, labels))[shifted] || shifted;
      newRes.intervened = 'spend_to_shift_tier';
      newRes.complications = (res.complications || []).concat(['shifted_by_' + srid]);
      return { ok: true, state: next, resolution: newRes };
    }

    if (op === 'flashback_setup') {
      var frid = cfg.flashback_resource || 'stress';
      var fcost = Math.max(1, 整数(cfg.flashback_cost, 2));
      var rDef = (pack.资源 || []).filter(function (x) { return x && x.id === frid; })[0];
      var isUp = rDef && rDef.direction === 'up_is_bad';
      if (!next.resources[frid]) next.resources[frid] = { cur: 0, max: 9 };
      if (isUp) {
        if (next.resources[frid].cur + fcost > 数(next.resources[frid].max, 9)) return { ok: false, 错: '压力已接近崩溃上限', state: state, resolution: res };
        next.resources[frid].cur += fcost;
      } else {
        if (next.resources[frid].cur < fcost) return { ok: false, 错: '资源不足', state: state, resolution: res };
        next.resources[frid].cur -= fcost;
      }
      var rSpec = 深(o.rollSpec || { mode: res.roll.mode, pool_size: (res.roll.rolls ? res.roll.rolls.length : 1) + 1, sides: 6 });
      if (rSpec.mode === 'pool_highest' || rSpec.mode === 'pool_count') rSpec.pool_size = 数(rSpec.pool_size, 1) + 1;
      var fbRoll = o.cachedRoll || 掷骰(rSpec, {
        rng: o.rng, flat_mod: 数(o.flat_mod, 0) + (rSpec.mode === 'ndm_sum' ? 2 : 0),
        bonus_dice: o.bonus_dice, penalty_dice: o.penalty_dice, pool_mod: o.pool_mod,
        advantage: o.advantage, disadvantage: o.disadvantage, danger_dice: o.danger_dice
      });
      newRes = 判定(fbRoll, recheck, pack.规则, labels);
      newRes.flashbacked = true;
      newRes.intervened = 'flashback_setup';
      newRes.complications = (newRes.complications || []).concat(['flashback_' + frid]);
      return { ok: true, state: next, resolution: newRes };
    }

    return { ok: false, 错: '未知干涉算子：' + op, state: state, resolution: res };
  }

  /* ---------------- 6. EffectAtoms (12+ Atoms, Depth=1 Queue <=3) ---------------- */
  function 确保库存对象(state) {
    if (!是对象(state.resources)) state.resources = {};
    if (!是对象(state.clocks)) state.clocks = {};
    if (!是对象(state.clocks_fired)) state.clocks_fired = {};
    if (!是数组(state.tags)) state.tags = [];
    if (!是对象(state.decks)) state.decks = {};
    if (!是对象(state.items)) state.items = {};
    if (!是对象(state.clues)) state.clues = {};
    if (!是对象(state.flags)) state.flags = {};
    if (!是数组(state.followup_queue)) state.followup_queue = [];
    if (!是数组(state.abilities)) state.abilities = [];
    if (!是数组(state.dyn_tags)) state.dyn_tags = [];
    if (!是数组(state.dyn_abilities)) state.dyn_abilities = [];
    if (!是数组(state.dyn_skills)) state.dyn_skills = [];
    if (!是数组(state.dyn_items)) state.dyn_items = [];
    if (!是数组(state.dyn_quests)) state.dyn_quests = [];
    if (!是数组(state.party)) state.party = [];
    if (!是对象(state.affinity)) state.affinity = {};
    if (state.credit == null) state.credit = 0;
    if (state.wealth == null) state.wealth = 1;
  }

  function 执行效果(state, pack, effects, ctx) {
    var next = 深(state || {});
    确保库存对象(next);
    var c = ctx || {};
    var rng = c.rng;
    var hints = [];
    var isFollowup = !!c.isFollowup;
    var followups = [];
    var clockTriggered = [];

    function 跑单条(ef, subDepth) {
      subDepth = 整数(subDepth, 0);
      if (!ef || !是对象(ef)) return;
      var op = 文(ef.op);
      if (ef.when && !匹配条件(ef.when, { state: next, skillId: c.skillId })) return;

      if (op === 'mod_resource') {
        var rid = 文(ef.target);
        if (!rid) return;
        var def = ((pack && pack.资源) || []).filter(function (x) { return x && x.id === rid; })[0];
        if (!next.resources[rid]) next.resources[rid] = { cur: def ? 数(def.init, 0) : 0, max: def ? 数(def.max, 100) : 100 };
        var delta = 整数(ef.delta, 0);
        if (ef.dice) {
          var dr = 掷骰(ef.dice, { rng: rng });
          delta = (delta < 0 ? -1 : 1) * Math.abs(dr.total);
        }
        var maxV = 数(next.resources[rid].max, def ? 数(def.max, 100) : 100);
        var minV = def && def.min != null ? 数(def.min, 0) : 0;
        var oldV = 数(next.resources[rid].cur, 0);
        var rname = (def && def.name) || rid;
        var isUpBad = !!(def && def.direction === 'up_is_bad');

        if (delta < 0 && !c.isAbilityCost && ef.allow_mitigate !== false && !isUpBad) {
          var tagMit = 收集标签修正(next, pack, {}).mitigate;
          if (tagMit > 0) {
            delta = Math.min(0, delta + tagMit);
            if (delta === 0) hints.push('自身护持抵消了此次' + rname + '损伤');
          }
        }

        if (!isUpBad && delta < 0 && !c.isAbilityCost && oldV + delta <= minV && !next.flags['bodyguard_used'] && next.party.length) {
          var saviorId = '';
          for (var pi = 0; pi < next.party.length; pi++) {
            var cand = next.party[pi];
            if (数(next.affinity[cand], 30) >= 85) { saviorId = cand; break; }
          }
          if (saviorId) {
            next.flags['bodyguard_used'] = true;
            next.resources[rid].cur = Math.max(minV + 1, 1);
            var savDef = 找人物(pack, saviorId);
            hints.push(((savDef && savDef.name) || saviorId) + '挺身替你挡下致命危机');
            return;
          }
        }

        var newV = 限(oldV + delta, minV, maxV);
        next.resources[rid].cur = newV;
        if (delta < 0) hints.push(rname + '有所损耗');
        else if (delta > 0) hints.push(rname + '有所恢复或积累');

        var actualLoss = isUpBad ? Math.max(0, newV - oldV) : Math.max(0, oldV - newV);
        var shockNeed = Math.max(2, 整数(def && def.shock_gte, 2));
        if (!c.isAbilityCost && actualLoss >= shockNeed) {
          next.credit = 限(整数(next.credit, 0) + 1, 0, 2);
          if (subDepth < 2 && def && 是数组(def.on_shock)) {
            def.on_shock.forEach(function (subEf) {
              if (subEf && !(subEf.op === 'mod_resource' && subEf.target === rid)) 跑单条(subEf, subDepth + 1);
            });
          }
        }
        var atLimit = isUpBad ? (newV >= maxV) : (newV <= minV);
        var wasAtLimit = isUpBad ? (oldV >= maxV) : (oldV <= minV);
        if (atLimit && !wasAtLimit && !next.flags['limit_' + rid]) {
          next.flags['limit_' + rid] = true;
          hints.push(rname + (isUpBad ? '已积聚至极限' : '已跌至危殆底线'));
          if (subDepth < 2 && def && 是数组(def.on_limit)) {
            def.on_limit.forEach(function (subEf) {
              if (subEf && !(subEf.op === 'mod_resource' && subEf.target === rid)) 跑单条(subEf, subDepth + 1);
            });
          }
        } else if (!atLimit) {
          delete next.flags['limit_' + rid];
        }
        return;
      }

      if (op === 'tick_clock') {
        var cid = 文(ef.target);
        var ckDef = ((pack && pack.时钟) || []).filter(function (x) { return x && x.id === cid; })[0];
        if (!ckDef) return;
        var maxSeg = Math.max(1, 整数(ckDef.segments, 4));
        var curSeg = 整数(next.clocks[cid], 0);
        var step = 整数(ef.delta, 1);
        curSeg = 限(curSeg + step, 0, maxSeg);
        next.clocks[cid] = curSeg;
        if (curSeg < maxSeg) {
          delete next.clocks_fired[cid];
        }
        hints.push('「' + (ckDef.name || cid) + '」推进了些许');
        if (curSeg >= maxSeg && !next.clocks_fired[cid] && clockTriggered.indexOf(cid) < 0) {
          clockTriggered.push(cid);
          next.clocks_fired[cid] = true;
          hints.push('「' + (ckDef.name || cid) + '」已走至尽头并引动局势变化');
          if (subDepth < 2 && 是数组(ckDef.on_full)) {
            ckDef.on_full.forEach(function (subEf) {
              if (subEf && subEf.op !== 'tick_clock') 跑单条(subEf, subDepth + 1);
            });
          }
        }
        return;
      }

      if (op === 'add_tag') {
        var tid = 文(ef.target);
        if (!tid) return;
        var tDef = ((pack && pack.标签) || []).filter(function (x) { return x && x.id === tid; })[0];
        if (tDef && tDef.exclusiveGroup) {
          next.tags = next.tags.filter(function (item) {
            var iid = typeof item === 'string' ? item : item && item.id;
            var idef = ((pack && pack.标签) || []).filter(function (x) { return x && x.id === iid; })[0];
            return !(idef && idef.exclusiveGroup === tDef.exclusiveGroup);
          });
        }
        if (!next.tags.some(function (x) { return (typeof x === 'string' ? x : x && x.id) === tid; })) {
          next.tags.push({ id: tid, rem: ef.duration != null ? 整数(ef.duration, -1) : (tDef && tDef.duration != null ? 整数(tDef.duration, -1) : -1) });
        }
        if (tDef && tDef.aura_text) hints.push(去数字定性(tDef.aura_text));
        return;
      }

      if (op === 'remove_tag') {
        var tid2 = 文(ef.target);
        next.tags = next.tags.filter(function (x) { return (typeof x === 'string' ? x : x && x.id) !== tid2; });
        return;
      }

      if (op === 'draw_deck') {
        var did = 文(ef.target);
        var dDef = ((pack && pack.牌堆) || []).filter(function (x) { return x && x.id === did; })[0];
        if (!dDef) return;
        var resDraw = 抽牌(next.decks[did], dDef, 整数(ef.count, 1), rng);
        next.decks[did] = resDraw.nextDeckState;
        resDraw.drawn.forEach(function (card) {
          hints.push('触发事件「' + 去数字定性(card.title || card.id) + '」：' + 去数字定性(card.text || ''));
          if (subDepth < 2 && 是数组(card.effects)) {
            card.effects.forEach(function (ce) {
              if (ce && ce.op !== 'draw_deck') 跑单条(ce, subDepth + 1);
            });
          }
        });
        return;
      }

      if (op === 'grant_item') {
        var iid = 文(ef.target);
        var iDef = ((pack && pack.道具) || []).filter(function (x) { return x && x.id === iid; })[0];
        if (!next.items[iid]) {
          next.items[iid] = iDef && iDef.consume_mode === 'usage_die'
            ? { mode: 'usage_die', die: (iDef.usage_chain && iDef.usage_chain[0]) || 'd8', charges: 1 }
            : { mode: (iDef && iDef.consume_mode) || 'charges', charges: 0 };
        }
        if (next.items[iid].mode !== 'usage_die') next.items[iid].charges = Math.max(0, 整数(next.items[iid].charges, 0) + Math.max(1, 整数(ef.count, 1)));
        hints.push('获得了「' + ((iDef && iDef.name) || iid) + '」');
        return;
      }

      if (op === 'consume_item') {
        var iid2 = 文(ef.target);
        var iDef2 = ((pack && pack.道具) || []).filter(function (x) { return x && x.id === iid2; })[0];
        var curIt = next.items[iid2];
        if (!curIt) return;
        if (curIt.mode === 'usage_die' || (iDef2 && iDef2.consume_mode === 'usage_die')) {
          var chain = (iDef2 && iDef2.usage_chain) || ['d12', 'd10', 'd8', 'd6', 'd4'];
          var ud = 掷骰({ mode: 'usage_die', chain: chain, current: curIt.die || chain[0], degrade_lte: 整数(iDef2 && iDef2.degrade_lte, 2) }, { rng: rng });
          if (ud.depleted) {
            curIt.die = 'empty';
            curIt.charges = 0;
            hints.push('「' + ((iDef2 && iDef2.name) || iid2) + '」彻底耗尽了');
          } else {
            curIt.die = ud.nextDie;
            if (ud.degraded) hints.push('「' + ((iDef2 && iDef2.name) || iid2) + '」明显变弱了');
          }
          var linkedRid = iDef2 && 文(iDef2.resource_id);
          if (linkedRid && next.resources[linkedRid]) {
            next.resources[linkedRid].die = curIt.die;
            next.resources[linkedRid].cur = curIt.die === 'empty' ? 0 : 1;
          }
        } else if (curIt.mode !== 'infinite') {
          curIt.charges = Math.max(0, 整数(curIt.charges, 1) - Math.max(1, 整数(ef.count, 1)));
          if (curIt.charges === 0) hints.push('「' + ((iDef2 && iDef2.name) || iid2) + '」已经用完');
        }
        return;
      }

      if (op === 'unlock_clue') {
        var clId = 文(ef.target);
        var clDef = ((pack && pack.线索) || []).filter(function (x) { return x && x.id === clId; })[0];
        if (!clDef) return;
        var tier = 文(ef.tier) === 'truth' ? 'truth' : 'surface';
        var prevCl = next.clues[clId] || {};
        if (tier === 'truth') {
          if (prevCl.state !== 'truth') next.credit = 限(整数(next.credit, 0) + 1, 0, 2);
          next.clues[clId] = { state: 'truth', polluted: false };
          hints.push('揭开关键线索：' + 去数字定性(clDef.truth || clDef.surface));
        } else {
          if (prevCl.state !== 'truth') next.clues[clId] = { state: 'surface', polluted: false };
          hints.push('发现线索：' + 去数字定性(clDef.surface));
        }
        return;
      }

      if (op === 'pollute_clue') {
        var clId2 = 文(ef.target);
        var clDef2 = ((pack && pack.线索) || []).filter(function (x) { return x && x.id === clId2; })[0];
        if (!clDef2) return;
        if (!next.clues[clId2] || next.clues[clId2].state !== 'truth') {
          next.clues[clId2] = { state: 'polluted', polluted: true };
          hints.push('误判线索方向：' + 去数字定性(clDef2.polluted || clDef2.surface));
        }
        return;
      }

      if (op === 'heal_polluted') {
        var hcId = 文(ef.target);
        Object.keys(next.clues).forEach(function (cidKey) {
          if ((hcId === '*' || hcId === cidKey) && next.clues[cidKey] && next.clues[cidKey].state === 'polluted') {
            next.clues[cidKey] = { state: 'surface', polluted: false };
            hints.push('冷静复盘后拨开了早先的误导疑雾');
          }
        });
        return;
      }

      if (op === 'move_scene') {
        var sid = 文(ef.target);
        var sDef = ((pack && pack.场景) || []).filter(function (x) { return x && x.id === sid; })[0];
        if (sDef) {
          var prevSid = next.scene;
          next.scene = sid;
          delete next.ext_scene;
          if (prevSid && prevSid !== sid) delete next.flags['rested_' + prevSid];
          hints.push('场景转移至「' + (sDef.name || sid) + '」');
          if (!c.skipOnEnter && subDepth < 2 && 是数组(sDef.on_enter) && sDef.on_enter.length) {
            if (!sDef.on_enter_once || !next.flags['entered_' + sid]) {
              if (sDef.on_enter_once) next.flags['entered_' + sid] = true;
              sDef.on_enter.forEach(function (se) {
                if (se && se.op !== 'move_scene') 跑单条(se, subDepth + 1);
              });
            }
          }
        }
        return;
      }

      if (op === 'switch_phase') {
        var ph = 文(ef.phase || ef.target) || 'explore';
        next.phase = ph;
        if (ph === 'encounter' && ef.threat_id) {
          var tid3 = 文(ef.threat_id);
          var th = ((pack && pack.威胁) || []).filter(function (x) { return x && x.id === tid3; })[0];
          if (next.encounter && next.encounter.threat_id === tid3) {
            next.encounter.turn = 整数(next.encounter.turn, 1) + 1;
            delete next.encounter.interrupted;
          } else {
            var hpMax = Math.max(1, 整数(th && th.hp_tiers, 3));
            next.encounter = { threat_id: tid3, hp_cur: hpMax, hp_max: hpMax, turn: 1, intent_idx: 0 };
            if (th && (th.init_range === 'engaged' || th.init_range === 'near' || th.init_range === 'far')) {
              next.encounter.range = th.init_range;
            }
            if (th) hints.push('遭遇强敌「' + th.name + '」');
          }
        } else if (ph !== 'encounter') {
          next.encounter = null;
          Object.keys(next.flags).forEach(function (fk) { if (fk.indexOf('ab_used_') === 0) delete next.flags[fk]; });
        }
        return;
      }

      if (op === 'set_zone') {
        if (next.encounter) {
          var zones = ['engaged', 'near', 'far'];
          var zoneNames = { engaged: '近身贴斗', near: '中距对峙', far: '远程周旋' };
          var curIdxZ = zones.indexOf(文(next.encounter.range) || 'near');
          if (curIdxZ < 0) curIdxZ = 1;
          var nextIdxZ = curIdxZ;
          if (ef.step === 'closer') nextIdxZ = Math.max(0, curIdxZ - 1);
          else if (ef.step === 'farther') nextIdxZ = Math.min(2, curIdxZ + 1);
          else {
            var tz = 文(ef.zone || ef.target);
            if (zones.indexOf(tz) >= 0) nextIdxZ = zones.indexOf(tz);
          }
          next.encounter.range = zones[nextIdxZ];
          hints.push('双方身位切换为「' + (zoneNames[next.encounter.range] || '中距对峙') + '」');
        }
        return;
      }

      if (op === 'delta_money') {
        if (pack && pack.规则 && pack.规则.currency && pack.规则.currency.name) {
          var curMn = next.money != null ? 整数(next.money, 0) : 整数(pack.规则.currency.init, 0);
          var dm = 整数(ef.delta, 0);
          next.money = Math.max(0, curMn + dm);
          if (dm > 0) hints.push('随身盘缠略有进账');
          else if (dm < 0) hints.push('随身盘缠有所支用');
        }
        return;
      }

      if (op === 'damage_threat') {
        if (next.encounter) {
          var dmgT = Math.max(1, 整数(ef.delta, 1));
          next.encounter.hp_cur = Math.max(0, 整数(next.encounter.hp_cur, 1) - dmgT);
          var thD = ((pack && pack.威胁) || []).filter(function (x) { return x && x.id === next.encounter.threat_id; })[0];
          var thName = next.encounter.custom_name || (thD && thD.name) || '眼前威胁';
          if (next.encounter.hp_cur <= 0) {
            var defId = next.encounter.threat_id;
            next.flags['defeated_' + defId] = true;
            next.credit = 限(整数(next.credit, 0) + 1, 0, 2);
            next.phase = 'explore';
            next.encounter = null;
            Object.keys(next.flags).forEach(function (fk) { if (fk.indexOf('ab_used_') === 0) delete next.flags[fk]; });
            hints.push('已彻底压制并化解「' + thName + '」');
            if (subDepth < 2 && thD && 是数组(thD.on_defeat)) {
              thD.on_defeat.forEach(function (de) {
                if (de && de.op !== 'damage_threat' && de.op !== 'enqueue_followup') 跑单条(de, subDepth + 1);
              });
            }
          } else {
            hints.push('重创了「' + thName + '」的气势');
          }
        }
        return;
      }

      if (op === 'interrupt_intent') {
        if (next.encounter) {
          next.encounter.interrupted = true;
          hints.push('成功打断了对方正欲落下的蓄势动作');
        }
        return;
      }

      if (op === 'grant_ability') {
        var abId = 文(ef.target);
        if (abId && next.abilities.indexOf(abId) < 0) {
          next.abilities.push(abId);
          var abDef = ((pack && pack.特技) || []).filter(function (x) { return x && x.id === abId; })[0];
          hints.push('领悟了特技「' + ((abDef && abDef.name) || abId) + '」');
        }
        return;
      }

      if (op === 'trigger_ending') {
        var edId = 文(ef.target);
        if (edId) {
          next.ending = edId;
          var edDef = ((pack && pack.结局) || []).filter(function (x) { return x && x.id === edId; })[0];
          hints.push('抵达命运终局「' + ((edDef && edDef.title) || edId) + '」');
        }
        return;
      }

      if (op === 'set_flag') {
        var fk = 文(ef.target || ef.flag);
        if (fk) next.flags[fk] = ef.value !== false;
        return;
      }

      if (op === 'enqueue_followup') {
        /* 严格深度=1 扁平兄弟队列 [0..2]，子检定绝不再入队！ */
        if (isFollowup || subDepth > 0) return;
        if (followups.length < 3) {
          followups.push({
            id: 文(ef.id) || ('fu_' + (followups.length + 1)),
            skill: 文(ef.skill || ef.target) || '',
            difficulty: 文(ef.difficulty) || 'regular',
            dc: ef.dc != null ? 整数(ef.dc, 10) : null,
            blind: !!ef.blind,
            reason: 去数字定性(ef.reason || '突发连带反应'),
            outcomes: 是对象(ef.outcomes) ? 深(ef.outcomes) : null
          });
        }
        return;
      }

      if (op === 'emit_contract') {
        var txt = 去数字定性(ef.text || ef.target);
        if (txt) hints.push(txt);
      }
    }

    (effects || []).forEach(function (ef) { 跑单条(ef, 0); });
    next.followup_queue = followups.slice(0, 3);
    return {
      nextState: next,
      contractHints: hints,
      followups: next.followup_queue
    };
  }

  /* ---------------- 7. NarrativeBridge + StateSync + 3-Track Helpers ---------------- */
  function 字节编码(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(str));
    return Buffer.from(String(str), 'utf8');
  }
  function 字节解码(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    return Buffer.from(bytes).toString('utf8');
  }
  function Base64Url编(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    var b64 = (typeof btoa === 'function') ? btoa(bin) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function Base64Url解(str) {
    var b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof atob === 'function') {
      var bin = atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function lzPack(src) {
    var n = src.length, out = [1], i = 0;
    while (i < n) {
      var flagPos = out.length;
      out.push(0);
      var flag = 0;
      for (var b = 0; b < 8 && i < n; b++) {
        var bestLen = 0, bestDist = 0;
        var maxWin = Math.min(4095, i), maxLen = Math.min(18, n - i);
        for (var d = 1; d <= maxWin; d++) {
          if (src[i - d] !== src[i]) continue;
          var l = 1;
          while (l < maxLen && src[i - d + l] === src[i + l]) l++;
          if (l > bestLen) { bestLen = l; bestDist = d; if (bestLen === maxLen) break; }
        }
        if (bestLen >= 3) {
          flag |= (1 << b);
          var dv = bestDist - 1;
          out.push((dv >> 4) & 0xff, ((dv & 0x0f) << 4) | (bestLen - 3));
          i += bestLen;
        } else {
          out.push(src[i++]);
        }
      }
      out[flagPos] = flag;
    }
    if (out.length >= n + 1) {
      var rawOut = new Uint8Array(n + 1);
      rawOut[0] = 0;
      rawOut.set(src, 1);
      return rawOut;
    }
    return new Uint8Array(out);
  }

  function lzUnpack(src) {
    if (!src || !src.length) return new Uint8Array(0);
    if (src[0] === 0) return src.slice(1);
    if (src[0] !== 1) return src;
    var out = [], i = 1, n = src.length;
    while (i < n) {
      var flag = src[i++];
      for (var b = 0; b < 8 && i < n; b++) {
        if (flag & (1 << b)) {
          if (i + 1 >= n) break;
          var b1 = src[i++], b2 = src[i++];
          var dist = ((b1 << 4) | (b2 >> 4)) + 1;
          var len = (b2 & 0x0f) + 3;
          for (var k = 0; k < len; k++) out.push(out[out.length - dist]);
        } else {
          out.push(src[i++]);
        }
      }
    }
    return new Uint8Array(out);
  }

  function 建索引表(pack) {
    var p = pack || {};
    function mk(arr) {
      var list = [];
      var map = Object.create(null);
      (arr || []).forEach(function (x) {
        if (!x || !x.id) return;
        if (map[x.id] == null) {
          map[x.id] = list.length;
          list.push(x.id);
        }
      });
      return { list: list, map: map };
    }
    var gdList = [];
    var gdMap = Object.create(null);
    (p.商店 || []).forEach(function (sh) {
      if (!sh || !sh.id) return;
      (sh.goods || []).forEach(function (gd) {
        var gKey = gd && (gd.id || gd.item_id);
        if (!gKey) return;
        var gk = sh.id + ':' + gKey;
        if (gdMap[gk] == null) { gdMap[gk] = gdList.length; gdList.push(gk); }
      });
    });
    return {
      res: mk(p.资源), attr: mk(p.属性), sk: mk(p.技能), ck: mk(p.时钟),
      tg: mk(p.标签), it: mk(p.道具), cl: mk(p.线索), sc: mk(p.场景),
      th: mk(p.威胁), dk: mk(p.牌堆), ab: mk(p.特技), npc: mk(p.人物),
      ed: mk(p.结局), gd: { list: gdList, map: gdMap }
    };
  }
  function 编键(tbl, id) {
    var s = 文(id);
    return tbl && tbl.map[s] != null ? tbl.map[s] : s;
  }
  function 解键(tbl, key) {
    if (typeof key === 'number' && tbl && tbl.list[key] != null) return tbl.list[key];
    return String(key == null ? '' : key);
  }

  function 压缩状态v3(st, pack) {
    if (!是对象(st)) return null;
    var T = 建索引表(pack);
    var o = {};
    if (st.pc && 是对象(st.pc)) o.p = [st.pc.id || '', st.pc.name || '', st.pc.role || ''];
    if (st.scene) o.s = 编键(T.sc, st.scene);
    if (st.ext_scene && st.ext_scene.name) o.es = [文(st.ext_scene.name).slice(0, 14), 文(st.ext_scene.atmo || '').slice(0, 20)];
    if (st.phase && st.phase !== 'explore') o.ph = st.phase;
    if (st.attrs && Object.keys(st.attrs).length) {
      o.a = Object.keys(st.attrs).map(function (k) { return [编键(T.attr, k), st.attrs[k]]; });
    }
    if (st.skills && Object.keys(st.skills).length) {
      o.k = Object.keys(st.skills).map(function (k) { return [编键(T.sk, k), st.skills[k]]; });
    }
    if (st.resources && Object.keys(st.resources).length) {
      o.r = Object.keys(st.resources).map(function (k) {
        var v = st.resources[k];
        if (!v) return null;
        return v.mode === 'usage_die' ? [编键(T.res, k), 'u', v.die || 'd8'] : [编键(T.res, k), 数(v.cur, 0), 数(v.max, 10)];
      }).filter(Boolean);
    }
    if (st.clocks && Object.keys(st.clocks).length) {
      var cf = st.clocks_fired || {};
      o.c = Object.keys(st.clocks).map(function (k) { return [编键(T.ck, k), 整数(st.clocks[k], 0), cf[k] ? 1 : 0]; });
    }
    if (是数组(st.tags) && st.tags.length) {
      o.t = st.tags.map(function (tg) {
        return typeof tg === 'string' ? [编键(T.tg, tg), -1] : [编键(T.tg, tg.id), tg.rem != null ? tg.rem : -1];
      });
    }
    if (st.decks && Object.keys(st.decks).length) {
      o.d = Object.keys(st.decks).map(function (k) {
        var d = st.decks[k];
        return d ? [编键(T.dk, k), d.draw || [], d.discard || []] : null;
      }).filter(Boolean);
    }
    if (st.items && Object.keys(st.items).length) {
      o.i = Object.keys(st.items).map(function (k) {
        var v = st.items[k];
        if (!v) return null;
        if (v.mode === 'usage_die') return [编键(T.it, k), 'u', v.die || 'd8', 整数(v.charges, 1)];
        if (v.mode === 'infinite') return [编键(T.it, k), 'i'];
        return [编键(T.it, k), 0, 整数(v.charges, 0)];
      }).filter(Boolean);
    }
    if (st.clues && Object.keys(st.clues).length) {
      o.l = Object.keys(st.clues).map(function (k) {
        var v = st.clues[k];
        return v ? [编键(T.cl, k), v.state === 'truth' ? 't' : (v.state === 'polluted' ? 'p' : 's')] : null;
      }).filter(Boolean);
    }
    if (st.flags && Object.keys(st.flags).length) o.f = st.flags;
    if (st.encounter && 是对象(st.encounter)) {
      var encArr = [编键(T.th, st.encounter.threat_id || ''), 整数(st.encounter.hp_cur, 3), 整数(st.encounter.hp_max, 3), 整数(st.encounter.turn, 1), 整数(st.encounter.intent_idx, 0), st.encounter.interrupted ? 1 : 0, st.encounter.ally_used ? 1 : 0];
      var encRangeIdx = st.encounter.range ? ['engaged', 'near', 'far'].indexOf(st.encounter.range) : -1;
      if (st.encounter.custom_name || encRangeIdx >= 0) {
        encArr.push(st.encounter.custom_name ? 文(st.encounter.custom_name).slice(0, 12) : '');
      }
      if (encRangeIdx >= 0) encArr.push(encRangeIdx);
      o.e = encArr;
    }
    if (是数组(st.followup_queue) && st.followup_queue.length) o.fq = st.followup_queue;
    if (是数组(st.abilities) && st.abilities.length) o.ab = st.abilities.map(function (x) { return 编键(T.ab, x); });
    if (整数(st.credit, 0) > 0) o.cr = 整数(st.credit, 0);
    if (st.wealth != null && 整数(st.wealth, 1) !== 1) o.wl = 整数(st.wealth, 1);
    if (st.money != null) o.mn = 整数(st.money, 0);
    if (st.shop_sold && Object.keys(st.shop_sold).length) {
      var ssArr = Object.keys(st.shop_sold).filter(function (k) { return 整数(st.shop_sold[k], 0) > 0; }).map(function (k) {
        return [编键(T.gd, k), 整数(st.shop_sold[k], 0)];
      });
      if (ssArr.length) o.ss = ssArr;
    }
    if (文(st.title)) o.tt = 文(st.title).slice(0, 10);
    if (是数组(st.party) && st.party.length) o.pt = st.party.map(function (x) { return 编键(T.npc, x); });
    if (st.affinity && Object.keys(st.affinity).length) {
      o.af = Object.keys(st.affinity).map(function (k) { return [编键(T.npc, k), 整数(st.affinity[k], 30)]; });
    }
    if (是数组(st.dyn_tags) && st.dyn_tags.length) {
      o.dt = st.dyn_tags.slice(0, 3).map(function (x) { return [文(x.name).slice(0, 10), 整数(x.flat, 0), 整数(x.bd, 0), 整数(x.pd, 0), 整数(x.mit, 0), x.pf ? 1 : 0, 整数(x.sd, 0)]; });
    }
    if (是数组(st.dyn_abilities) && st.dyn_abilities.length) {
      o.da = st.dyn_abilities.slice(0, 4).map(function (x) { return [文(x.name).slice(0, 10), 编键(T.sk, x.skill), 编键(T.res, x.cost_res), 整数(x.cost_val, 0), 整数(x.flat, 0), 整数(x.bd, 0), x.kind || 'boost']; });
    }
    if (是数组(st.dyn_skills) && st.dyn_skills.length) {
      o.ds = st.dyn_skills.slice(0, 3).map(function (x) { return [文(x.id).slice(0, 12), 文(x.name).slice(0, 8), 整数(x.base, 35)]; });
    }
    if (是数组(st.dyn_items) && st.dyn_items.length) {
      o.di = st.dyn_items.slice(0, 4).map(function (x) { return [文(x.name).slice(0, 10), 整数(x.charges, 1)]; });
    }
    if (是数组(st.dyn_quests) && st.dyn_quests.length) {
      o.dq = st.dyn_quests.slice(0, 2).map(function (x) { return [文(x.name).slice(0, 12), x.done ? 1 : 0]; });
    }
    if (st.pending_trial && 是对象(st.pending_trial)) {
      var tr = st.pending_trial;
      o.tr = [tr.kind || '', 文(tr.label).slice(0, 14), 编键(T.sk, tr.skill), tr.diff || 'hard', tr.data || null];
    }
    if (文(st.ending)) o.ed = 编键(T.ed, st.ending);
    return o;
  }

  function 还原状态v3(o, pack) {
    if (!是对象(o)) return null;
    var T = 建索引表(pack);
    var st = {
      scene: o.s != null ? 解键(T.sc, o.s) : '',
      phase: o.ph || 'explore',
      attrs: {},
      skills: {},
      resources: {},
      clocks: {},
      clocks_fired: {},
      tags: [],
      decks: {},
      items: {},
      clues: {},
      flags: o.f || {},
      encounter: null,
      followup_queue: o.fq || [],
      abilities: [],
      dyn_tags: [],
      dyn_abilities: [],
      dyn_skills: [],
      dyn_items: [],
      dyn_quests: [],
      party: [],
      affinity: {},
      credit: 整数(o.cr, 0),
      wealth: o.wl != null ? 整数(o.wl, 1) : 1
    };
    if (是数组(o.p)) st.pc = { id: o.p[0] || '', name: o.p[1] || '', role: o.p[2] || '' };
    if (是数组(o.es)) st.ext_scene = { name: o.es[0] || '', atmo: o.es[1] || '' };
    if (文(o.tt)) st.title = o.tt;
    if (o.ed != null) st.ending = 解键(T.ed, o.ed);
    if (是数组(o.a)) o.a.forEach(function (pair) { if (是数组(pair)) st.attrs[解键(T.attr, pair[0])] = pair[1]; });
    else if (是对象(o.a)) st.attrs = o.a;
    if (是数组(o.k)) o.k.forEach(function (pair) { if (是数组(pair)) st.skills[解键(T.sk, pair[0])] = pair[1]; });
    else if (是对象(o.k)) st.skills = o.k;
    if (是数组(o.r)) {
      o.r.forEach(function (tup) {
        if (!是数组(tup)) return;
        var rk = 解键(T.res, tup[0]);
        if (tup[1] === 'u') st.resources[rk] = { mode: 'usage_die', die: tup[2] || 'd8', cur: tup[2] === 'empty' ? 0 : 1, max: 1 };
        else st.resources[rk] = { cur: 数(tup[1], 0), max: 数(tup[2], 10) };
      });
    }
    if (是数组(o.c)) {
      o.c.forEach(function (tup) {
        if (!是数组(tup)) return;
        var ck = 解键(T.ck, tup[0]);
        st.clocks[ck] = 整数(tup[1], 0);
        if (tup[2]) st.clocks_fired[ck] = true;
      });
    }
    if (是数组(o.t)) {
      st.tags = o.t.map(function (tg) {
        return 是数组(tg) ? { id: 解键(T.tg, tg[0]), rem: tg[1] } : { id: 解键(T.tg, tg), rem: -1 };
      });
    }
    if (是数组(o.d)) {
      o.d.forEach(function (tup) {
        if (是数组(tup)) st.decks[解键(T.dk, tup[0])] = { draw: tup[1] || [], discard: tup[2] || [] };
      });
    }
    if (是数组(o.i)) {
      o.i.forEach(function (tup) {
        if (!是数组(tup)) return;
        var ik = 解键(T.it, tup[0]);
        if (tup[1] === 'u') st.items[ik] = { mode: 'usage_die', die: tup[2] || 'd8', charges: 整数(tup[3], 1) };
        else if (tup[1] === 'i') st.items[ik] = { mode: 'infinite', charges: 1 };
        else st.items[ik] = { mode: 'charges', charges: 整数(tup[2], 0) };
      });
    }
    if (是数组(o.l)) {
      o.l.forEach(function (tup) {
        if (!是数组(tup)) return;
        var lk = 解键(T.cl, tup[0]), c = tup[1];
        st.clues[lk] = c === 't' ? { state: 'truth', polluted: false } : (c === 'p' ? { state: 'polluted', polluted: true } : { state: 'surface', polluted: false });
      });
    }
    if (是数组(o.e)) {
      st.encounter = {
        threat_id: o.e[0] != null ? 解键(T.th, o.e[0]) : '',
        hp_cur: 整数(o.e[1], 3), hp_max: 整数(o.e[2], 3),
        turn: 整数(o.e[3], 1), intent_idx: 整数(o.e[4], 0),
        interrupted: !!o.e[5], ally_used: !!o.e[6]
      };
      if (typeof o.e[7] === 'string' && o.e[7]) st.encounter.custom_name = o.e[7];
      if (o.e[8] != null) st.encounter.range = ['engaged', 'near', 'far'][整数(o.e[8], 1)] || 'near';
    }
    if (o.mn != null) st.money = 整数(o.mn, 0);
    if (是数组(o.ss)) {
      st.shop_sold = {};
      o.ss.forEach(function (pair) {
        if (是数组(pair)) st.shop_sold[解键(T.gd, pair[0])] = 整数(pair[1], 0);
      });
    }
    if (是数组(o.ab)) st.abilities = o.ab.map(function (x) { return 解键(T.ab, x); });
    if (是数组(o.pt)) st.party = o.pt.map(function (x) { return 解键(T.npc, x); });
    if (是数组(o.af)) o.af.forEach(function (pair) { if (是数组(pair)) st.affinity[解键(T.npc, pair[0])] = 整数(pair[1], 30); });
    if (是数组(o.dt)) {
      st.dyn_tags = o.dt.map(function (x) {
        var suffix = (x[1] < 0 && !x[2] && !x[6]) ? '(负累)' : ((x[1] < 0 && (x[2] > 0 || x[6] > 0)) ? '(双刃)' : '');
        return { id: x[0], name: x[0], flat: x[1] || 0, bd: x[2] || 0, pd: x[3] || 0, mit: x[4] || 0, pf: !!x[5], sd: x[6] || 0, aura: x[0] + suffix };
      });
    }
    if (是数组(o.da)) st.dyn_abilities = o.da.map(function (x) { return { id: x[0], name: x[0], skill: 解键(T.sk, x[1]), cost_res: 解键(T.res, x[2]), cost_val: x[3] || 0, flat: x[4] || 0, bd: x[5] || 0, kind: x[6] || 'boost', dyn: true }; });
    if (是数组(o.ds)) st.dyn_skills = o.ds.map(function (x) { return { id: x[0], name: x[1], base: x[2] || 35 }; });
    if (是数组(o.di)) st.dyn_items = o.di.map(function (x) { return { id: x[0], name: x[0], charges: x[1] || 1 }; });
    if (是数组(o.dq)) st.dyn_quests = o.dq.map(function (x) { return { name: x[0], done: !!x[1] }; });
    if (是数组(o.tr)) st.pending_trial = { kind: o.tr[0] || '', label: o.tr[1] || '', skill: 解键(T.sk, o.tr[2]), diff: o.tr[3] || 'hard', data: o.tr[4] || null };
    return st;
  }

  function 压缩状态(st) {
    if (!是对象(st)) return null;
    var o = {};
    if (st.pc && 是对象(st.pc)) o.p = [st.pc.id || '', st.pc.name || '', st.pc.role || ''];
    if (st.scene) o.s = st.scene;
    if (st.phase && st.phase !== 'explore') o.ph = st.phase;
    if (st.attrs && Object.keys(st.attrs).length) o.a = st.attrs;
    if (st.skills && Object.keys(st.skills).length) o.k = st.skills;
    if (st.resources && Object.keys(st.resources).length) {
      var r = {};
      Object.keys(st.resources).forEach(function (k) {
        var v = st.resources[k];
        if (!v) return;
        if (v.mode === 'usage_die') r[k] = ['u', v.die || 'd8'];
        else r[k] = [数(v.cur, 0), 数(v.max, 10)];
      });
      o.r = r;
    }
    if (st.clocks && Object.keys(st.clocks).length) o.c = st.clocks;
    if (st.clocks_fired && Object.keys(st.clocks_fired).length) o.cf = Object.keys(st.clocks_fired).filter(function (k) { return !!st.clocks_fired[k]; });
    if (是数组(st.tags) && st.tags.length) {
      o.t = st.tags.map(function (tg) { return typeof tg === 'string' ? tg : [tg.id, tg.rem != null ? tg.rem : -1]; });
    }
    if (st.decks && Object.keys(st.decks).length) {
      var dk = {};
      Object.keys(st.decks).forEach(function (k) {
        var d = st.decks[k];
        if (d) dk[k] = [d.draw || [], d.discard || []];
      });
      o.d = dk;
    }
    if (st.items && Object.keys(st.items).length) {
      var it = {};
      Object.keys(st.items).forEach(function (k) {
        var v = st.items[k];
        if (!v) return;
        if (v.mode === 'usage_die') it[k] = ['u', v.die || 'd8', 整数(v.charges, 1)];
        else if (v.mode === 'infinite') it[k] = ['i'];
        else it[k] = 整数(v.charges, 0);
      });
      o.i = it;
    }
    if (st.clues && Object.keys(st.clues).length) {
      var cl = {};
      Object.keys(st.clues).forEach(function (k) {
        var v = st.clues[k];
        if (!v) return;
        cl[k] = v.state === 'truth' ? 't' : (v.state === 'polluted' ? 'p' : 's');
      });
      o.l = cl;
    }
    if (st.flags && Object.keys(st.flags).length) o.f = st.flags;
    if (st.encounter && 是对象(st.encounter)) {
      o.e = [st.encounter.threat_id || '', 整数(st.encounter.hp_cur, 3), 整数(st.encounter.hp_max, 3), 整数(st.encounter.turn, 1), 整数(st.encounter.intent_idx, 0)];
    }
    if (是数组(st.followup_queue) && st.followup_queue.length) o.fq = st.followup_queue;
    return o;
  }

  function 还原状态(o) {
    if (!是对象(o)) return null;
    var st = {
      scene: o.s || '',
      phase: o.ph || 'explore',
      attrs: o.a || {},
      skills: o.k || {},
      resources: {},
      clocks: o.c || {},
      clocks_fired: {},
      tags: [],
      decks: {},
      items: {},
      clues: {},
      flags: o.f || {},
      encounter: null,
      followup_queue: o.fq || []
    };
    确保库存对象(st);
    if (是数组(o.p)) st.pc = { id: o.p[0] || '', name: o.p[1] || '', role: o.p[2] || '' };
    if (是对象(o.r)) {
      Object.keys(o.r).forEach(function (k) {
        var v = o.r[k];
        if (是数组(v) && v[0] === 'u') st.resources[k] = { mode: 'usage_die', die: v[1] || 'd8', cur: v[1] === 'empty' ? 0 : 1, max: 1 };
        else if (是数组(v)) st.resources[k] = { cur: 数(v[0], 0), max: 数(v[1], 10) };
      });
    }
    if (是数组(o.cf)) o.cf.forEach(function (k) { st.clocks_fired[k] = true; });
    if (是数组(o.t)) {
      st.tags = o.t.map(function (tg) { return typeof tg === 'string' ? { id: tg, rem: -1 } : { id: tg[0], rem: tg[1] }; });
    }
    if (是对象(o.d)) {
      Object.keys(o.d).forEach(function (k) {
        var v = o.d[k];
        if (是数组(v)) st.decks[k] = { draw: v[0] || [], discard: v[1] || [] };
      });
    }
    if (是对象(o.i)) {
      Object.keys(o.i).forEach(function (k) {
        var v = o.i[k];
        if (是数组(v) && v[0] === 'u') st.items[k] = { mode: 'usage_die', die: v[1] || 'd8', charges: 整数(v[2], 1) };
        else if (是数组(v) && v[0] === 'i') st.items[k] = { mode: 'infinite', charges: 1 };
        else st.items[k] = { mode: 'charges', charges: 整数(v, 0) };
      });
    }
    if (是对象(o.l)) {
      Object.keys(o.l).forEach(function (k) {
        var c = o.l[k];
        st.clues[k] = c === 't' ? { state: 'truth', polluted: false } : (c === 'p' ? { state: 'polluted', polluted: true } : { state: 'surface', polluted: false });
      });
    }
    if (是数组(o.e)) {
      st.encounter = { threat_id: o.e[0] || '', hp_cur: 整数(o.e[1], 3), hp_max: 整数(o.e[2], 3), turn: 整数(o.e[3], 1), intent_idx: 整数(o.e[4], 0) };
    }
    return st;
  }

  function 编码检查点(payload, salt, pack) {
    var clean = {
      v: 3,
      s: payload && payload.state ? 压缩状态v3(payload.state, pack) : null,
      b: (payload && payload.baseAid) || '',
      e: (payload && payload.evtAid) || ''
    };
    if (payload && payload.openId) clean.o = payload.openId;
    if (payload && payload.stagedDelta) {
      var sd = 深(payload.stagedDelta);
      if (sd && sd.actionText) sd.actionText = 文(sd.actionText).slice(0, 36);
      clean.d = sd;
    }
    var packed = lzPack(字节编码(JSON.stringify(clean)));
    var key = 字节编码(文(salt) || 'eleckoi-trpg-salt');
    var out = new Uint8Array(packed.length);
    for (var i = 0; i < packed.length; i++) out[i] = packed[i] ^ key[i % key.length];
    return CKPT3_PREFIX + Base64Url编(out);
  }

  function 解码检查点(str, salt, pack) {
    var s = 文(str);
    var isV3 = s && s.indexOf(CKPT3_PREFIX) === 0;
    var isV1 = s && s.indexOf(CKPT_PREFIX) === 0;
    if (!isV3 && !isV1) return null;
    try {
      var prefix = isV3 ? CKPT3_PREFIX : CKPT_PREFIX;
      var bytes = Base64Url解(s.slice(prefix.length));
      var key = 字节编码(文(salt) || 'eleckoi-trpg-salt');
      var out = new Uint8Array(bytes.length);
      for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ key[i % key.length];
      var jsonBytes = isV3 ? lzUnpack(out) : out;
      var obj = JSON.parse(字节解码(jsonBytes));
      if (!是对象(obj)) return null;
      if (obj.v === 3) {
        return {
          v: 3,
          state: obj.s ? 还原状态v3(obj.s, pack) : null,
          baseAid: obj.b || '',
          evtAid: obj.e || '',
          openId: obj.o || '',
          stagedDelta: obj.d || null
        };
      }
      if (obj.v === 2) {
        return {
          v: 2,
          state: obj.s ? 还原状态(obj.s) : null,
          baseAid: obj.b || '',
          evtAid: obj.e || '',
          openId: obj.o || '',
          stagedDelta: obj.d || null
        };
      }
      return obj;
    } catch (e) {
      return null;
    }
  }

  function 资源定性描述(state, pack) {
    var parts = [];
    var rMap = (state && state.resources) || {};
    ((pack && pack.资源) || []).forEach(function (def) {
      if (!def || !def.id) return;
      var curObj = rMap[def.id];
      if (!curObj) return;
      if (def.type === 'usage_die') {
        var die = curObj.die || 'd8';
        var tag = die === 'empty' ? '彻底耗尽' : (die === 'd4' ? '微弱将熄' : '尚可使用');
        parts.push(def.name + tag);
        return;
      }
      var cur = 数(curObj.cur, 0);
      var max = Math.max(1, 数(def.max, 1));
      var ratio = cur / max;
      if (def.direction === 'up_is_bad') {
        if (ratio >= 0.85) parts.push(def.name + '濒临崩溃');
        else if (ratio >= 0.55) parts.push(def.name + '显著紧绷');
        else if (ratio > 0.15) parts.push(def.name + '略有积聚');
        else parts.push(def.name + '平稳');
      } else {
        if (cur <= 0) parts.push(def.name + '见底');
        else if (ratio < 0.25) parts.push(def.name + '危殆');
        else if (ratio < 0.55) parts.push(def.name + '损耗过半');
        else if (ratio < 0.85) parts.push(def.name + '略有折损');
        else parts.push(def.name + '充沛');
      }
    });
    return 去数字定性(parts.join('、') || '状态尚可');
  }

  function 生成契约(state, pack, outcome, actionText) {
    var out = outcome || {};
    var st = state || {};
    var scDef = ((pack && pack.场景) || []).filter(function (s) { return s && s.id === st.scene; })[0] || {};
    var tagInfo = 收集标签修正(st, pack, {});

    var sceneLine = '';
    if (st.ext_scene && 文(st.ext_scene.name)) {
      sceneLine = '【' + 文(st.ext_scene.name) + '（临时离图探索）】' + 文(st.ext_scene.atmo || '');
      if (scDef.name) sceneLine += '｜可随时返回「' + scDef.name + '」';
    } else {
      sceneLine = (scDef.name ? ('【' + scDef.name + '】') : '') + (scDef.atmo || '');
      if (scDef.npc_tell) sceneLine += '｜在场人物表现：' + scDef.npc_tell;
      var exitNames = (scDef.exits || []).map(function (ex) {
        var eid = typeof ex === 'string' ? ex : (ex && ex.target);
        var locked = 是对象(ex) && ex.when && !匹配条件(ex.when, { state: st });
        var hit = ((pack && pack.场景) || []).filter(function (s) { return s && s.id === eid; })[0];
        if (!hit) return '';
        return locked ? (hit.name + '（暂受阻）') : hit.name;
      }).filter(Boolean);
      if (exitNames.length) sceneLine += '｜相邻可去处：' + exitNames.join('、');
    }

    var pcParts = [];
    if (st.pc && 文(st.pc.name)) {
      pcParts.push(文(st.pc.name) + (文(st.pc.role) ? ('·' + 文(st.pc.role)) : '') + (文(st.title) ? ('〔' + 文(st.title) + '〕') : ''));
    }
    var segs = [];
    if (pcParts.length) segs.push(pcParts[0]);
    segs.push(资源定性描述(st, pack));
    if (tagInfo.auras.length) segs.push('征:' + tagInfo.auras.slice(0, 3).join('/'));

    var ownedItemNames = [];
    ((pack && pack.道具) || []).forEach(function (it) {
      var cur = st.items && st.items[it.id];
      if (cur && (cur.mode === 'infinite' || (cur.mode === 'usage_die' ? cur.die !== 'empty' : 整数(cur.charges, 0) > 0))) {
        ownedItemNames.push(it.name || it.id);
      }
    });
    (st.dyn_items || []).forEach(function (di) { if (di && 整数(di.charges, 1) > 0) ownedItemNames.push(di.name); });
    if (ownedItemNames.length) segs.push('物:' + ownedItemNames.slice(0, 4).join('/'));

    var clueNames = [];
    ((pack && pack.线索) || []).forEach(function (cl) {
      var stCl = st.clues && st.clues[cl.id];
      if (!stCl) return;
      if (stCl.state === 'truth') clueNames.push((cl.title || cl.id) + '[明]');
      else if (stCl.state === 'polluted') clueNames.push((cl.title || cl.id) + '[误]');
    });
    if (clueNames.length) segs.push('证:' + clueNames.slice(0, 4).join('/'));

    var urgentClocks = [];
    ((pack && pack.时钟) || []).forEach(function (ck) {
      var curC = 整数(st.clocks && st.clocks[ck.id], 0);
      var maxC = Math.max(1, 整数(ck.segments, 4));
      if (curC >= maxC) urgentClocks.push((ck.name || ck.id) + '[满]');
      else if (curC * 2 >= maxC) urgentClocks.push((ck.name || ck.id) + '[紧]');
    });
    if (urgentClocks.length) segs.push('钟:' + urgentClocks.slice(0, 2).join('/'));

    var relParts = [];
    var seenRel = Object.create(null);
    (st.party || []).forEach(function (pid) {
      seenRel[pid] = true;
      var nd = 找人物(pack, pid);
      var af = st.affinity && st.affinity[pid] != null ? 数(st.affinity[pid], 45) : 45;
      relParts.push(((nd && nd.name) || pid) + '[' + 好感档位名(af) + ']');
    });
    Object.keys(st.affinity || {}).forEach(function (nid) {
      if (seenRel[nid]) return;
      var af2 = 数(st.affinity[nid], 30);
      if (Math.abs(af2 - 30) >= 10) {
        var nd2 = 找人物(pack, nid);
        relParts.push(((nd2 && nd2.name) || nid) + '[' + 好感档位名(af2) + ']');
      }
    });
    if (relParts.length) segs.push('友:' + relParts.slice(0, 3).join('/'));

    if (pack && pack.规则 && pack.规则.currency && pack.规则.currency.name && st.money != null) {
      var cInit = Math.max(1, 整数(pack.规则.currency.init, 10));
      var cCur = 整数(st.money, 0);
      var cRatio = cCur / cInit;
      var cWord = cCur <= 0 ? '囊空如洗' : (cRatio >= 1.2 ? '囊中充裕' : (cRatio >= 0.5 ? '盘缠尚可' : '手头拮据'));
      segs.push('财:' + cWord);
    } else if (st.wealth != null && 整数(st.wealth, 1) !== 1) {
      segs.push('财:' + 财富档位名(st.wealth));
    }
    if (st.phase === 'encounter' && st.encounter && st.encounter.range) {
      var zLbl = st.encounter.range === 'engaged' ? '近身' : (st.encounter.range === 'far' ? '远程' : '中距');
      segs.push('距:' + zLbl);
    }
    var qNames = (st.dyn_quests || []).filter(function (q) { return q && !q.done; }).map(function (q) { return q.name; });
    if (qNames.length) segs.push('任:' + qNames.slice(0, 2).join('/'));

    var statusLine = '';
    for (var si = 0; si < segs.length; si++) {
      var cand = statusLine ? (statusLine + '；' + segs[si]) : segs[si];
      if (cand.length <= 216) statusLine = cand;
    }
    if (!statusLine) statusLine = 资源定性描述(st, pack).slice(0, 216);

    var actLine = 文(actionText) || '推进当下局势';
    var degreeLine = '纯对话观察（无需掷骰）';
    if (out.resolution) {
      if (out.resolution.blind) {
        var bDeg = out.resolution.degreeLabel || DEFAULT_DEGREE_LABELS[out.resolution.degree] || '已落定';
        degreeLine = '暗骰已落定（幕后结果：' + bDeg + '；请仅通过画面与感官细节自然演出，绝不可向玩家点破暗骰成败或任何数字）';
      } else {
        degreeLine = out.resolution.degreeLabel || DEFAULT_DEGREE_LABELS[out.resolution.degree] || '';
        if (out.resolution.complications && out.resolution.complications.length) {
          var compMap = {
            glitch: '伴有意外纰漏',
            crit_glitch: '引发严重灾难失误',
            messy_crit: '成功却失控暴走',
            danger_fail: '险情反噬',
            match_twist: '触发戏剧性变故',
            usage_depleted: '随身消耗品彻空',
            pushed_fail_escalation: '孤注一掷再败加剧恶化',
            zero_dice_penalty: '勉力而为处境棘手',
            fumble_protected: '惊险化险未致惨败'
          };
          var cn = out.resolution.complications.map(function (k) { return compMap[k] || ''; }).filter(Boolean);
          if (cn.length) degreeLine += '（' + cn.join('、') + '）';
        }
      }
    }

    var mustParts = [];
    if (out.hints && out.hints.length) mustParts.push(out.hints.join('；'));
    if (st.encounter && st.encounter.threat_id) {
      var th = ((pack && pack.威胁) || []).filter(function (x) { return x && x.id === st.encounter.threat_id; })[0];
      if (th && 是数组(th.intents) && th.intents.length && !st.encounter.interrupted) {
        var idx = 整数(st.encounter.intent_idx, 0) % th.intents.length;
        var intent = th.intents[idx];
        if (intent && intent.telegraph) mustParts.push('对方下一动作征兆：' + intent.telegraph);
      }
    }
    if (out.narrativeStyle === 'detailed') {
      mustParts.push('演出细度：请细致描摹环境声色气味、人物微表情、停顿与心理波动，让在场人物像活人般回应');
    } else if (out.narrativeStyle === 'compact') {
      mustParts.push('演出细度：保持紧凑凝练节奏，重点落在关键画面、人物真实语气与行动落点');
    }
    var mustLine = mustParts.join('；') || '顺着玩家行动自然推进场面与人物反应';
    var forbidLine = '严禁在正文输出任何骰子点数、属性数字、成功率、DC或血量理智具体数字；严禁擅自剧透未解锁的幕后真相；严禁替玩家做决定或强迫玩家只在有限选项中挑选。';

    return {
      契约_动作: 去数字定性(actLine).slice(0, 56),
      契约_档: 去数字定性(degreeLine),
      契约_必写: 去数字定性(mustLine),
      契约_禁写: 去数字定性(forbidLine),
      契约_场景: 去数字定性(sceneLine),
      契约_现状: 去数字定性(statusLine).slice(0, 220)
    };
  }

  function 规范突发风险(raw) {
    var s = 文(raw).toLowerCase();
    if (!s) return '';
    if (s === 'high' || s === '高' || s === '凶险' || s === '致命' || s === '重') return 'high';
    if (s === 'mid' || s === 'medium' || s === '中' || s === '中等') return 'mid';
    if (s === 'low' || s === '轻' || s === '轻微' || s === '低') return 'low';
    return '';
  }

  function 构造突发风险效果(state, pack, riskLevel, degree) {
    var rk = 规范突发风险(riskLevel);
    var isCritFail = degree === 'crit_failure';
    var isFail = degree === 'failure' || isCritFail;
    if (!isFail) return [];
    if (!rk && !isCritFail) return [];
    if (rk === 'low' && !isCritFail) return [];
    var resList = (pack && pack.资源) || [];
    var vital = resList.filter(function (r) { return r && (r.id === 'hp' || r.id === 'san' || r.category === 'vital'); })[0] || resList[0];
    if (!vital || vital.type === 'usage_die') return [];
    var maxV = 数(vital.max, 10);
    var step = (rk === 'high' || isCritFail) ? (maxV >= 20 ? 3 : 2) : 1;
    var delta = vital.direction === 'up_is_bad' ? step : -step;
    return [{ op: 'mod_resource', target: vital.id, delta: delta }];
  }

  function 解析AI协议(text) {
    var src = String(text == null ? '' : text);
    var chk = null;
    var evts = [];
    var re = /(?:^|\r?\n)[ \t]*@@(CHK|EVT)[ \t]+([^@\r\n]{1,220})@@[ \t]*(?=\r?\n|$)/g;
    var m;
    while ((m = re.exec(src)) !== null) {
      var kind = m[1];
      var body = 文(m[2]);
      if (kind === 'CHK') {
        var segs = body.split(/[|｜]/).map(文);
        chk = {
          skill: segs[0] || '',
          difficulty: segs[1] || 'regular',
          reason: 去数字定性(segs[2] || ''),
          risk: 规范突发风险(segs[3] || '')
        };
        if (segs[4]) chk.target = segs[4];
      } else if (kind === 'EVT') {
        var parts = body.split(/[|｜]/).map(文);
        evts.push({ type: parts[0] || '', arg1: parts[1] || '', arg2: parts[2] || '', arg3: parts[3] || '' });
      }
    }
    var cleanText = src.replace(TRPG_STRIP_REGEX, '').trim();
    return { chk: chk, evts: evts, cleanText: cleanText };
  }

  function 同值(a, b) {
    if (a === b) return true;
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }

  function 计算状态差分(prevState, nextState) {
    var prev = 是对象(prevState) ? prevState : {};
    var next = 是对象(nextState) ? nextState : {};
    var diff = {};
    var mapKeys = { resources: 1, clocks: 1, clocks_fired: 1, decks: 1, items: 1, clues: 1, flags: 1, attrs: 1, skills: 1, affinity: 1, shop_sold: 1 };
    var allKeys = Object.create(null);
    Object.keys(prev).forEach(function (k) { allKeys[k] = 1; });
    Object.keys(next).forEach(function (k) { allKeys[k] = 1; });

    Object.keys(allKeys).forEach(function (k) {
      if (同值(prev[k], next[k])) return;
      if (mapKeys[k] && 是对象(prev[k]) && 是对象(next[k])) {
        var sub = {};
        var sks = Object.create(null);
        Object.keys(prev[k]).forEach(function (sk) { sks[sk] = 1; });
        Object.keys(next[k]).forEach(function (sk) { sks[sk] = 1; });
        var hasSub = false;
        Object.keys(sks).forEach(function (sk) {
          if (同值(prev[k][sk], next[k][sk])) return;
          hasSub = true;
          if (!Object.prototype.hasOwnProperty.call(next[k], sk)) sub[sk] = { __del: true };
          else sub[sk] = 深(next[k][sk]);
        });
        if (hasSub) diff[k] = { __mapDiff: true, entries: sub };
      } else if (!Object.prototype.hasOwnProperty.call(next, k)) {
        diff[k] = { __del: true };
      } else {
        diff[k] = 深(next[k]);
      }
    });
    return diff;
  }

  function 合并Patch(state, patch) {
    if (!patch || !是对象(patch)) return state;
    if (patch.nextState && 是对象(patch.nextState)) return 深(patch.nextState);
    var next = 深(state || {});
    Object.keys(patch).forEach(function (k) {
      var val = patch[k];
      if (是对象(val) && val.__del) {
        delete next[k];
      } else if (是对象(val) && val.__mapDiff && 是对象(val.entries)) {
        if (!是对象(next[k])) next[k] = {};
        Object.keys(val.entries).forEach(function (sk) {
          var sv = val.entries[sk];
          if (是对象(sv) && sv.__del) delete next[k][sk];
          else next[k][sk] = 深(sv);
        });
      } else {
        next[k] = 深(val);
      }
    });
    return next;
  }

  function 施放动态成长(next, pack, tp, arg1, arg2, arg3) {
    var mode = 文(pack && pack.规则 && pack.规则.dice_mode) || 'ndm_sum';
    var isD100 = mode === 'd100_tier';
    var isNeg = /(?:负面|代价|微降|小降|诅咒|损伤|衰弱)/.test(arg2);
    var isMixed = /(?:正负共存|双刃|残缺|嗜血|代价共存)/.test(arg2);
    var step = isD100 ? (/大|强/.test(arg2) ? 10 : 5) : (/大|强/.test(arg2) ? 2 : 1);
    var undo = null;
    var label = '';
    var desc = 去数字定性(arg3 || arg2 || '');

    if (tp === 'bloodline' || tp === '血脉' || tp === 'talent' || tp === '天赋') {
      var tgName = 文(arg1).slice(0, 10);
      if (!tgName) return null;
      var item = isNeg
        ? { id: tgName, name: tgName, flat: -step, bd: 0, pd: 0, mit: 0, pf: false, sd: 0, aura: tgName + '(负累)' }
        : (isMixed
          ? (isD100
            ? { id: tgName, name: tgName, flat: -8, bd: 1, pd: 0, mit: 0, pf: false, sd: 0, aura: tgName + '(双刃)' }
            : { id: tgName, name: tgName, flat: -2, bd: 0, pd: 0, mit: 0, pf: false, sd: 1, aura: tgName + '(双刃)' })
          : { id: tgName, name: tgName, flat: step, bd: isD100 ? 0 : 1, pd: 0, mit: 0, pf: false, sd: 0, aura: tgName });
      if (!next.dyn_tags.some(function (t) { return t && t.name === tgName; })) {
        if (next.dyn_tags.length >= 3) next.dyn_tags.shift();
        next.dyn_tags.push(item);
      }
      label = (tp === 'bloodline' || tp === '血脉' ? '血脉觉醒：' : '领悟天赋：') + tgName;
      undo = isNeg ? null : { type: 'remove_dyn_tag', key: tgName };
      return { kind: 'trait', label: label, desc: desc, canDecline: !isNeg, undo: undo };
    }

    if (tp === 'ability' || tp === '特技') {
      var staticAb = ((pack && pack.特技) || []).filter(function (a) { return a && (a.id === arg1 || a.name === arg1); })[0];
      if (staticAb) {
        if (next.abilities.indexOf(staticAb.id) < 0) next.abilities.push(staticAb.id);
        return { kind: 'ability', label: '习得特技：' + staticAb.name, desc: staticAb.desc || desc, canDecline: true, undo: { type: 'remove_ability', key: staticAb.id } };
      }
      var abName = 文(arg1).slice(0, 10);
      if (!abName) return null;
      var skIdx = 建索引(pack && pack.技能, []);
      var skId = arg2 ? 查索引(skIdx, arg2) : '';
      var resList = (pack && pack.资源) || [];
      var costRes = resList.filter(function (r) { return r && (r.id === 'mp' || r.id === 'stamina' || r.id === 'composure' || r.id === 'san'); })[0] || resList[0];
      var dynAb = {
        id: abName, name: abName, skill: skId,
        cost_res: costRes ? costRes.id : '', cost_val: costRes && costRes.max >= 20 ? 2 : 1,
        flat: isD100 ? 10 : 2, bd: 0, kind: 'boost', dyn: true
      };
      if (!next.dyn_abilities.some(function (a) { return a && a.name === abName; })) {
        if (next.dyn_abilities.length >= 4) next.dyn_abilities.shift();
        next.dyn_abilities.push(dynAb);
      }
      return { kind: 'ability', label: '自创/习得特技：' + abName, desc: desc, canDecline: true, undo: { type: 'remove_dyn_ability', key: abName } };
    }

    if (tp === 'skill' || tp === '技能') {
      var sIdx = 建索引(pack && pack.技能, []);
      var sId = 查索引(sIdx, arg1);
      var sDef = ((pack && pack.技能) || []).filter(function (s) { return s && s.id === sId; })[0];
      var deltaS = isNeg ? -step : step;
      if (sDef) {
        var prevS = next.skills[sDef.id] != null ? 数(next.skills[sDef.id], 数(sDef.base, 0)) : 数(sDef.base, 0);
        next.skills[sDef.id] = 限(prevS + deltaS, 0, isD100 ? 95 : 20);
        return { kind: 'skill', label: sDef.name + (deltaS > 0 ? '精进' : '退步'), desc: desc, canDecline: !isNeg, undo: isNeg ? null : { type: 'restore_skill', key: sDef.id, prev: prevS } };
      }
      var dynHit = (next.dyn_skills || []).filter(function (ds) { return ds && (ds.id === arg1 || ds.name === arg1); })[0];
      if (dynHit) {
        var prevDynS = next.skills[dynHit.id] != null ? 数(next.skills[dynHit.id], 数(dynHit.base, 35)) : 数(dynHit.base, 35);
        next.skills[dynHit.id] = 限(prevDynS + deltaS, 0, isD100 ? 95 : 20);
        return { kind: 'skill', label: dynHit.name + (deltaS > 0 ? '精进' : '退步'), desc: desc, canDecline: !isNeg, undo: isNeg ? null : { type: 'restore_skill', key: dynHit.id, prev: prevDynS } };
      }
      var newName = 文(arg1).slice(0, 8);
      if (!newName || isNeg) return null;
      var baseVal = isD100 ? 35 : 2;
      if (next.dyn_skills.length >= 3) next.dyn_skills.shift();
      next.dyn_skills.push({ id: newName, name: newName, base: baseVal });
      next.skills[newName] = baseVal;
      return { kind: 'skill', label: '掌握新技艺：' + newName, desc: desc, canDecline: true, undo: { type: 'remove_dyn_skill', key: newName } };
    }

    if (tp === 'attr' || tp === '属性') {
      var aIdx = 建索引(pack && pack.属性, ATTR_ALIAS_GROUPS);
      var aId = 查索引(aIdx, arg1);
      var aDef = ((pack && pack.属性) || []).filter(function (a) { return a && a.id === aId; })[0];
      if (!aDef) return null;
      var deltaA = isNeg ? -(isD100 ? 5 : 1) : (isD100 ? 5 : 1);
      var prevA = next.attrs[aDef.id] != null ? 数(next.attrs[aDef.id], 数(aDef.init, 0)) : 数(aDef.init, 0);
      next.attrs[aDef.id] = 限(prevA + deltaA, 1, isD100 ? 95 : 20);
      return { kind: 'attr', label: aDef.name + (deltaA > 0 ? '淬炼提升' : '受创损耗'), desc: desc, canDecline: !isNeg, undo: isNeg ? null : { type: 'restore_attr', key: aDef.id, prev: prevA } };
    }
    return null;
  }

  function 撤销事件回执(state, undo) {
    var next = 深(state || {});
    确保库存对象(next);
    if (!undo || !undo.type) return next;
    if (undo.type === 'remove_dyn_tag') next.dyn_tags = next.dyn_tags.filter(function (t) { return t && t.name !== undo.key; });
    else if (undo.type === 'remove_ability') next.abilities = next.abilities.filter(function (id) { return id !== undo.key; });
    else if (undo.type === 'remove_dyn_ability') next.dyn_abilities = next.dyn_abilities.filter(function (a) { return a && a.name !== undo.key; });
    else if (undo.type === 'remove_dyn_skill') next.dyn_skills = next.dyn_skills.filter(function (s) { return s && s.name !== undo.key; });
    else if (undo.type === 'remove_dyn_item') next.dyn_items = next.dyn_items.filter(function (i) { return i && i.name !== undo.key; });
    else if (undo.type === 'restore_skill') next.skills[undo.key] = undo.prev;
    else if (undo.type === 'restore_attr') next.attrs[undo.key] = undo.prev;
    else if (undo.type === 'leave_party') next.party = next.party.filter(function (id) { return id !== undo.key; });
    else if (undo.type === 'restore_title') { if (undo.prev) next.title = undo.prev; else delete next.title; }
    return next;
  }

  function 兑现试炼(state, pack, passed) {
    var next = 深(state || {});
    确保库存对象(next);
    var tr = next.pending_trial;
    delete next.pending_trial;
    if (!passed || !tr || !tr.data) return { nextState: next, receipt: null };
    var d = tr.data;
    var rec = 施放动态成长(next, pack, d.tp, d.a1, d.a2, d.a3);
    return { nextState: next, receipt: rec };
  }

  function 应用白名单事件详(state, pack, evts, opts) {
    var next = 深(state || {});
    确保库存对象(next);
    var o = opts || {};
    var receipts = [];
    var grantMode = pack && pack.规则 && pack.规则.dynamicGrantMode;
    var narrativeOnly = grantMode === 'narrative';
    var allowDyn = grantMode !== 'disabled' && !narrativeOnly;
    var allowStatic = !pack || !pack.规则 || pack.规则.staticStoryEvents !== false;
    var batchCreditBefore = 整数(next.credit, 0);
    var hadCausal = !!o.hadCausal;
    var moves = narrativeOnly ? 玩家移动分句(o.playerText) : [];
    var plans = narrativeOnly ? 玩家行动分句(o.playerText) : [];
    var agreed = plans.some(function (s) { return /(?:约在|约好|约定|答应|应下|同意|成交|打算|决定|相约|记下|约.{0,8}碰头|(?:天亮|明早|到时|回头)(?:再|去)?(?:见|碰头|会合))/.test(s); });
    var doneAction = plans.some(function (s) { return /(?:完成|办妥|会合|碰头|见到|见面|抵达|找到|交给|拿到|带回|查明|证实|了结)/.test(s); });
    var freeMove = moves.length > 0 && next.phase !== 'encounter' && !(pack && pack.自由度 && pack.自由度.allowFreeMove === false);
    var scenes = (pack && pack.场景) || [];
    var offMapMotion = freeMove && moves.some(function (move) {
      return move.target && !scenes.some(function (sc) { return sc && 移动目标命中(move.target, sc); });
    });

    (evts || []).forEach(function (ev) {
      if (!ev || !ev.type) return;
      var tp = 文(ev.type);
      if (narrativeOnly && !/^(?:move_scene|场景|ext_scene|外景|quest|目标)$/.test(tp)) return;
      if (tp === 'move_scene' || tp === '场景') {
        var sc = ((pack && pack.场景) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (sc) {
          var eligible = 有可通行出口(pack, next, sc.id);
          if (narrativeOnly ? (freeMove && eligible && moves.some(function (move) { return 移动目标命中(move.target, sc); })) : (allowStatic || eligible)) {
            next = 执行效果(next, pack, [{ op: 'move_scene', target: sc.id }], { isFollowup: true }).nextState;
          }
        } else if (allowDyn && ev.arg1) next.ext_scene = { name: 文(ev.arg1).slice(0, 14), atmo: 去数字定性(ev.arg2 || '').slice(0, 20) };
      } else if (tp === 'unlock_surface' || tp === '线索') {
        var cl = ((pack && pack.线索) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.title === ev.arg1); })[0];
        if (allowStatic && cl && (!next.clues[cl.id] || next.clues[cl.id].state !== 'truth')) {
          next.clues[cl.id] = { state: 'surface', polluted: false };
        }
      } else if ((tp === 'set_flag' || tp === '旗标') && ev.arg1) {
        if (allowStatic) next.flags[ev.arg1] = ev.arg2 !== 'false';
      } else if (tp === 'tick_clock' || tp === '时钟') {
        var ck = ((pack && pack.时钟) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (allowStatic && ck) next = 执行效果(next, pack, [{ op: 'tick_clock', target: ck.id, delta: 整数(ev.arg2, 1) }], { isFollowup: true }).nextState;
      } else if (tp === 'grant_item' || tp === 'consume_item' || tp === '道具') {
        var it = ((pack && pack.道具) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        var wantConsume = (tp === 'consume_item' || ev.arg2 === 'consume' || ev.arg2 === '消耗');
        if (it) {
          if (!allowStatic) return;
          var opName = wantConsume ? 'consume_item' : 'grant_item';
          next = 执行效果(next, pack, [{ op: opName, target: it.id }], { isFollowup: true }).nextState;
        } else if (wantConsume && ev.arg1) {
          var diKey = 文(ev.arg1);
          next.dyn_items = (next.dyn_items || []).map(function (di) {
            if (!di || (di.id !== diKey && di.name !== diKey)) return di;
            var remCh = Math.max(0, 整数(di.charges, 1) - 1);
            return remCh > 0 ? Object.assign({}, di, { charges: remCh }) : null;
          }).filter(Boolean);
        } else if (allowDyn && ev.arg1 && !wantConsume) {
          var diFb = 文(ev.arg1).slice(0, 10);
          if (!next.dyn_items.some(function (x) { return x && x.name === diFb; })) {
            if (next.dyn_items.length >= 4) next.dyn_items.shift();
            next.dyn_items.push({ id: diFb, name: diFb, charges: 1 });
            receipts.push({ kind: 'item', label: '行囊添置：' + diFb, desc: 去数字定性(ev.arg3 || ev.arg2 || ''), canDecline: true, undo: { type: 'remove_dyn_item', key: diFb } });
          }
        }
      } else if (tp === 'encounter' || tp === '遭遇') {
        var th = ((pack && pack.威胁) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (th) {
          if (allowStatic) next = 执行效果(next, pack, [{ op: 'switch_phase', phase: 'encounter', threat_id: th.id }], { isFollowup: true }).nextState;
        } else if (allowDyn && pack && 是数组(pack.威胁) && pack.威胁.length && ev.arg1) {
          var tplFb = pack.威胁[0];
          var hpFb = ev.arg2 === '强' ? 4 : (ev.arg2 === '弱' ? 2 : 3);
          next.phase = 'encounter';
          next.encounter = { threat_id: tplFb.id, custom_name: 文(ev.arg1).slice(0, 12), hp_cur: hpFb, hp_max: hpFb, turn: 1, intent_idx: 0 };
          if (tplFb.init_range === 'engaged' || tplFb.init_range === 'near' || tplFb.init_range === 'far') next.encounter.range = tplFb.init_range;
        }
      } else if (tp === 'escape' || tp === '脱战') {
        if (allowStatic || (next.encounter && next.encounter.custom_name)) {
          next = 执行效果(next, pack, [{ op: 'switch_phase', phase: 'explore' }], { isFollowup: true }).nextState;
        }
      } else if (tp === 'ext_scene' || tp === '外景') {
        if (ev.arg1 === '返回' || ev.arg1 === 'off' || ev.arg1 === 'clear') {
          if (!narrativeOnly || freeMove) delete next.ext_scene;
        } else if (ev.arg1 && (allowDyn || (narrativeOnly && offMapMotion && !scenes.some(function (sc) {
          return sc && (sc.id === ev.arg1 || 移动目标命中(ev.arg1, sc));
        })))) {
          next.ext_scene = { name: 去数字定性(ev.arg1).slice(0, 14), atmo: 去数字定性(ev.arg2 || '').slice(0, 20) };
        }
      } else if (tp === 'dyn_encounter' || tp === '突发遭遇') {
        var thS = ((pack && pack.威胁) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (thS) {
          if (allowStatic) next = 执行效果(next, pack, [{ op: 'switch_phase', phase: 'encounter', threat_id: thS.id }], { isFollowup: true }).nextState;
        } else if (allowDyn && pack && 是数组(pack.威胁) && pack.威胁.length && ev.arg1) {
          var tpl = pack.威胁[0];
          var hpM = ev.arg2 === '强' ? 4 : (ev.arg2 === '弱' ? 2 : 3);
          next.phase = 'encounter';
          next.encounter = { threat_id: tpl.id, custom_name: 文(ev.arg1).slice(0, 12), hp_cur: hpM, hp_max: hpM, turn: 1, intent_idx: 0 };
        }
      } else if (tp === 'quest' || tp === '目标') {
        if ((allowDyn || narrativeOnly) && ev.arg1) {
          var qName = (narrativeOnly ? 去数字定性(ev.arg1) : 文(ev.arg1)).slice(0, 12);
          var isDone = ev.arg2 === '完成' || ev.arg2 === 'done';
          var foundQ = next.dyn_quests.filter(function (q) { return q && q.name === qName; })[0];
          if (narrativeOnly && (!qName || (isDone ? !foundQ || !doneAction || agreed : !agreed))) return;
          if (foundQ) {
            if (isDone && !foundQ.done) {
              foundQ.done = true;
              if (!narrativeOnly) next.credit = 限(整数(next.credit, 0) + 1, 0, 2);
            }
          } else {
            if (next.dyn_quests.length >= 2) next.dyn_quests.shift();
            next.dyn_quests.push({ name: qName, done: isDone });
            if (!narrativeOnly && isDone && hadCausal) next.credit = 限(整数(next.credit, 0) + 1, 0, 2);
          }
        }
      } else if (tp === 'join_party' || tp === '入队') {
        var np = 找人物(pack, ev.arg1);
        var pid = np ? np.id : (allowDyn ? 文(ev.arg1).slice(0, 8) : '');
        var pName = (np && np.name) || pid;
        if (pid && !next.flags['broken_' + pid] && next.party.length < 3 && next.party.indexOf(pid) < 0) {
          next.party.push(pid);
          if (next.affinity[pid] == null) next.affinity[pid] = 45;
          receipts.push({ kind: 'party', label: '结伴同行：' + pName, desc: 去数字定性(ev.arg2 || ''), canDecline: true, undo: { type: 'leave_party', key: pid } });
        }
      } else if (tp === 'leave_party' || tp === '离队') {
        var npL = 找人物(pack, ev.arg1);
        var pidL = npL ? npL.id : 文(ev.arg1).slice(0, 8);
        next.party = next.party.filter(function (x) { return x !== pidL; });
      } else if (tp === 'affinity' || tp === '好感') {
        var npA = 找人物(pack, ev.arg1);
        var pidA = npA ? npA.id : (allowDyn ? 文(ev.arg1).slice(0, 8) : '');
        var pNameA = (npA && npA.name) || pidA;
        if (pidA) {
          var tierMap = { '微升': 4, '小升': 8, '中升': 16, '大升': 36, '微降': -5, '小降': -12, '中降': -20, '大降': -30 };
          var deltaA = tierMap[文(ev.arg2)] != null ? tierMap[文(ev.arg2)] : 0;
          if (deltaA === 36 && batchCreditBefore <= 0 && !hadCausal) deltaA = 16;
          var oldAf = next.affinity[pidA] != null ? 数(next.affinity[pidA], 30) : 30;
          var newAf = 限(oldAf + deltaA, 0, 100);
          if (next.affinity[pidA] != null || Object.keys(next.affinity).length < 8) {
            next.affinity[pidA] = newAf;
          }
          if (newAf < 15) {
            next.party = next.party.filter(function (x) { return x !== pidA; });
            next.flags['broken_' + pidA] = true;
            receipts.push({ kind: 'affinity', label: pNameA + ' 心寒决裂离去', desc: 去数字定性(ev.arg3 || ''), canDecline: false });
          } else if (deltaA < 0) {
            receipts.push({ kind: 'affinity', label: pNameA + ' 好感转冷（' + 好感档位名(newAf) + '）', desc: 去数字定性(ev.arg3 || ''), canDecline: false });
          } else if (deltaA >= 8) {
            receipts.push({ kind: 'affinity', label: pNameA + ' 羁绊加深：' + 好感档位名(newAf), desc: 去数字定性(ev.arg3 || ''), canDecline: false });
          }
        }
      } else if (tp === 'bloodline' || tp === '血脉' || tp === 'talent' || tp === '天赋' || tp === 'ability' || tp === '特技' || tp === 'skill' || tp === '技能' || tp === 'attr' || tp === '属性') {
        var isNegEvt = /(?:负面|代价|微降|小降|诅咒|损伤|衰弱)/.test(ev.arg2);
        var isStaticAb = (tp === 'ability' || tp === '特技') && ((pack && pack.特技) || []).some(function (a) { return a && (a.id === ev.arg1 || a.name === ev.arg1); });
        if (isNegEvt) {
          var negRec = 施放动态成长(next, pack, tp, ev.arg1, ev.arg2, ev.arg3);
          if (negRec) receipts.push(negRec);
        } else if (allowDyn || isStaticAb) {
          if (整数(next.credit, 0) > 0) {
            var posRec = 施放动态成长(next, pack, tp, ev.arg1, ev.arg2, ev.arg3);
            if (posRec) {
              next.credit = Math.max(0, 整数(next.credit, 0) - 1);
              receipts.push(posRec);
            }
          } else if (!next.pending_trial) {
            var skIdxT = 建索引(pack && pack.技能, []);
            var skGuess = (tp === 'skill' || tp === '技能') ? 查索引(skIdxT, ev.arg1) : ((tp === 'ability' || tp === '特技') ? 查索引(skIdxT, ev.arg2) : '');
            var fallbackSk = ((pack && pack.技能 && pack.技能[0]) && pack.技能[0].id) || '';
            next.pending_trial = {
              kind: tp,
              label: 文(ev.arg1).slice(0, 14),
              skill: ((pack && pack.技能) || []).some(function (s) { return s && s.id === skGuess; }) ? skGuess : fallbackSk,
              diff: 'hard',
              data: { tp: tp, a1: 文(ev.arg1).slice(0, 12), a2: 文(ev.arg2).slice(0, 12), a3: 文(ev.arg3).slice(0, 12) }
            };
          }
        }
      } else if (tp === 'dyn_item' || tp === '新物品') {
        if (allowDyn && ev.arg1) {
          var diName = 文(ev.arg1).slice(0, 10);
          if (!next.dyn_items.some(function (x) { return x && x.name === diName; })) {
            if (next.dyn_items.length >= 4) next.dyn_items.shift();
            next.dyn_items.push({ id: diName, name: diName, charges: 1 });
            receipts.push({ kind: 'item', label: '行囊添置：' + diName, desc: 去数字定性(ev.arg2 || ''), canDecline: true, undo: { type: 'remove_dyn_item', key: diName } });
          }
        }
      } else if (tp === 'wealth' || tp === '财富') {
        var curCfg = pack && pack.规则 && pack.规则.currency;
        if (curCfg && curCfg.name) {
          var curBal = next.money != null ? 整数(next.money, 0) : 整数(curCfg.init, 0);
          var arg1s = 文(ev.arg1), arg2s = 文(ev.arg2);
          var numM = /^([+-]?\d+)$/.exec(arg1s) || /^([+-]?\d+)$/.exec(arg2s);
          var amtRaw = numM ? numM[1] : (arg2s || arg1s);
          var deltaM = 0;
          if (numM) {
            deltaM = 整数(numM[1], 0);
            if (/(?:消耗|破财|减|扣)/.test(ev.arg1) && deltaM > 0) deltaM = -deltaM;
          } else if (/(?:消耗|破财|减|降|付)/.test(ev.arg1 + amtRaw)) {
            deltaM = /大/.test(ev.arg1 + amtRaw) ? -4 : -2;
          } else if (allowDyn && /(?:增|升|加|赏|赚|得)/.test(ev.arg1 + amtRaw)) {
            deltaM = /大/.test(ev.arg1 + amtRaw) ? 5 : (/小/.test(ev.arg1 + amtRaw) ? 2 : 1);
          }
          if (deltaM > 0) {
            if (!allowDyn) deltaM = 0;
            else if (整数(next.credit, 0) > 0) {
              var maxCreditGain = Math.max(5, Math.round(数(curCfg.init, 10) * 0.8));
              deltaM = Math.min(deltaM, maxCreditGain);
              next.credit = Math.max(0, 整数(next.credit, 0) - 1);
            } else {
              var smallCap = Math.max(2, Math.round(数(curCfg.init, 10) * 0.25));
              deltaM = Math.min(deltaM, smallCap);
            }
          }
          if (deltaM !== 0) next.money = Math.max(0, curBal + deltaM);
        } else {
          if (/(?:消耗|破财|减|降)/.test(ev.arg1)) next.wealth = 限(整数(next.wealth, 1) - 1, 0, 4);
          else if (allowDyn && /(?:增|升|加|赏)/.test(ev.arg1)) next.wealth = 限(整数(next.wealth, 1) + 1, 0, 4);
        }
      } else if (tp === 'title' || tp === '称号') {
        if (allowDyn && ev.arg1) {
          var prevTitle = next.title || '';
          next.title = 文(ev.arg1).slice(0, 10);
          receipts.push({ kind: 'title', label: '获誉称号：「' + next.title + '」', desc: 去数字定性(ev.arg2 || ''), canDecline: true, undo: { type: 'restore_title', prev: prevTitle } });
        }
      } else if (tp === 'ending' || tp === '结局') {
        var edHit = ((pack && pack.结局) || []).filter(function (e) { return e && (e.id === ev.arg1 || e.title === ev.arg1); })[0];
        /* when 结局由检查结局按作者列表顺序裁决。旧卡仍可显式触发无条件结局。 */
        if (allowStatic && edHit && !文(edHit.when) && !检查结局(next, pack).reached) next.ending = edHit.id;
      }
    });
    return { nextState: next, receipts: receipts };
  }

  function 应用白名单事件(state, pack, evts, opts) {
    return 应用白名单事件详(state, pack, evts, opts).nextState;
  }

  function 可用特技列表(state, pack) {
    var st = state || {};
    var p = pack || {};
    var resMap = st.resources || {};
    var ownedSet = Object.create(null);
    (st.abilities || []).forEach(function (id) { ownedSet[id] = true; });
    var out = [];
    (p.特技 || []).forEach(function (ab) {
      if (!ab || !ab.id) return;
      if (!ab.unlocked_by_default && !ownedSet[ab.id]) return;
      if (ab.when && !匹配条件(ab.when, { state: st })) return;
      var costVal = Math.max(0, 整数(ab.cost_val, 0));
      var costRes = 文(ab.cost_res);
      var curRes = costRes && resMap[costRes] ? 数(resMap[costRes].cur, 0) : 999;
      var usedCd = !!(st.flags && st.flags['ab_used_' + ab.id]);
      out.push({
        id: ab.id,
        name: ab.name || ab.id,
        desc: ab.desc || '',
        kind: ab.kind || 'boost',
        skill: ab.skill || '',
        cost_res: costRes,
        cost_val: costVal,
        flat_mod: 整数(ab.flat_mod != null ? ab.flat_mod : ab.flat, 0),
        bonus_dice: 整数(ab.bonus_dice, 0),
        effects: 是数组(ab.effects) ? ab.effects : [],
        range: 文(ab.range),
        once_encounter: !!ab.once_encounter,
        in_cooldown: usedCd,
        can_afford: (!costRes || curRes >= costVal) && !usedCd
      });
    });
    (st.dyn_abilities || []).forEach(function (da) {
      if (!da || !da.name) return;
      var costV = Math.max(0, 整数(da.cost_val, 0));
      var costR = 文(da.cost_res);
      var curR = costR && resMap[costR] ? 数(resMap[costR].cur, 0) : 999;
      out.push({
        id: da.id || da.name,
        name: da.name,
        desc: '剧情领悟特技',
        kind: da.kind || 'boost',
        skill: da.skill || '',
        cost_res: costR,
        cost_val: costV,
        flat_mod: 整数(da.flat, 0),
        bonus_dice: 整数(da.bd, 0),
        effects: [],
        dyn: true,
        can_afford: !costR || curR >= costV
      });
    });
    return out;
  }

  function 可执行休整(state, pack) {
    var st = state || {};
    var p = pack || {};
    if (st.phase === 'encounter') return { ok: false, reason: '正处于危机遭遇中，无法就地休整' };
    var sc = ((p.场景) || []).filter(function (s) { return s && s.id === st.scene; })[0] || {};
    if (sc.safe_rest === false) return { ok: false, reason: '「' + (sc.name || '此地') + '」危机四伏，不宜安心休整' };
    if (st.flags && st.flags['rested_' + sc.id]) return { ok: false, reason: '刚在此处歇息过，先探索推进再说' };
    return { ok: true, reason: '' };
  }

  function 执行休整(state, pack) {
    var chk = 可执行休整(state, pack);
    if (!chk.ok) return { ok: false, reason: chk.reason, nextState: state, hints: [] };
    var next = 深(state || {});
    确保库存对象(next);
    var p = pack || {};
    var efs = [{ op: 'heal_polluted', target: '*' }];
    (p.资源 || []).forEach(function (r) {
      if (!r || !r.id || r.type === 'usage_die') return;
      if (r.direction === 'up_is_bad') efs.push({ op: 'mod_resource', target: r.id, delta: -1 });
      else if (r.id === 'hp' || r.id === 'san' || r.id === 'mp' || r.id === 'stamina' || r.id === 'composure' || r.category === 'vital') {
        efs.push({ op: 'mod_resource', target: r.id, delta: r.max >= 20 ? 2 : 1 });
      }
    });
    var res = 执行效果(next, p, efs, { isFollowup: true });
    if (res.nextState.scene) res.nextState.flags['rested_' + res.nextState.scene] = true;
    res.contractHints.unshift('在安全角落稍作喘息调理，整顿思绪并抚平了先前的躁乱');
    return { ok: true, nextState: res.nextState, hints: res.contractHints };
  }

  function 执行交易(state, pack, shopId, goodId, mode) {
    var p = pack || {};
    var curCfg = p.规则 && p.规则.currency;
    if (!curCfg || !curCfg.name) return { ok: false, reason: '当前模组未开启货币交易系统', state: state };
    var next = 深(state || {});
    确保库存对象(next);
    if (next.money == null) next.money = 整数(curCfg.init, 0);
    if (!是对象(next.shop_sold)) next.shop_sold = {};
    var opMode = mode === 'sell' ? 'sell' : 'buy';
    var sid = 文(shopId);
    var gid = 文(goodId);
    var shop = ((p.商店) || []).filter(function (s) { return s && s.id === sid; })[0];
    if (!shop) return { ok: false, reason: '未找到指定商铺', state: state };
    if (shop.scene_id && 文(next.scene) !== 文(shop.scene_id)) {
      return { ok: false, reason: '当前并不在「' + (shop.name || sid) + '」所在地点', state: state };
    }
    if (opMode === 'buy') {
      var good = (shop.goods || []).filter(function (g) { return g && (g.id === gid || g.item_id === gid); })[0];
      if (!good) return { ok: false, reason: '货架上没有这件货物', state: state };
      if (good.when && !匹配条件(good.when, { state: next, pack: p })) {
        return { ok: false, reason: '暂不满足购买「' + (good.name || gid) + '」的前置条件', state: state };
      }
      var saleKey = sid + ':' + (good.id || good.item_id || gid);
      var soldCount = 整数(next.shop_sold[saleKey], 0);
      var stockLimit = 整数(good.stock, 0);
      if (stockLimit > 0 && soldCount >= stockLimit) {
        return { ok: false, reason: '「' + (good.name || gid) + '」已售罄', state: state };
      }
      var price = Math.max(0, 整数(good.price, 0));
      if (整数(next.money, 0) < price) {
        return { ok: false, reason: (curCfg.name || '盘缠') + '不足，暂无法购入', state: state };
      }
      next.money = Math.max(0, 整数(next.money, 0) - price);
      if (stockLimit > 0) next.shop_sold[saleKey] = soldCount + 1;
      var itemName = 文(good.name) || gid;
      if (good.item_id) {
        var itDef = ((p.道具) || []).filter(function (x) { return x && x.id === good.item_id; })[0];
        if (itDef && itDef.name) itemName = itDef.name;
        var efRes = 执行效果(next, p, [{ op: 'grant_item', target: good.item_id, count: 1 }], { isFollowup: true });
        next = efRes.nextState;
      } else {
        var hitDi = next.dyn_items.filter(function (d) { return d && d.name === itemName.slice(0, 10); })[0];
        if (hitDi) hitDi.charges = 整数(hitDi.charges, 1) + 1;
        else {
          if (next.dyn_items.length >= 4) next.dyn_items.shift();
          next.dyn_items.push({ id: itemName.slice(0, 10), name: itemName.slice(0, 10), charges: 1 });
        }
      }
      var shopTitle = 去数字定性(shop.name || '商铺');
      var cleanItem = 去数字定性(itemName);
      return {
        ok: true,
        state: next,
        receipt: '在「' + shopTitle + '」购得「' + cleanItem + '」',
        contractHint: '在「' + shopTitle + '」完成交易购入「' + cleanItem + '」，请自然演绎银货两讫与交割细节，严禁出现任何数字标价'
      };
    }
    var itemDef = ((p.道具) || []).filter(function (x) { return x && x.id === gid; })[0];
    if (!itemDef) return { ok: false, reason: '未找到可出手的物品', state: state };
    if (itemDef.consume_mode === 'infinite' || itemDef.sellable === false) {
      return { ok: false, reason: '「' + (itemDef.name || gid) + '」属贴身要物，无法折价售出', state: state };
    }
    var owned = next.items && next.items[gid];
    if (!owned || 整数(owned.charges, 0) <= 0) {
      return { ok: false, reason: '行囊中并无剩余「' + (itemDef.name || gid) + '」', state: state };
    }
    var basePrice = 整数(itemDef.price, 0);
    if (basePrice <= 0) {
      var refGood = (shop.goods || []).filter(function (g) { return g && g.item_id === gid && 整数(g.price, 0) > 0; })[0];
      basePrice = refGood ? 整数(refGood.price, 0) : 2;
    }
    var sellRate = (shop.sell_rate > 0 && shop.sell_rate <= 1) ? shop.sell_rate : 0.5;
    var sellGain = Math.max(1, Math.floor(basePrice * sellRate));
    owned.charges = Math.max(0, 整数(owned.charges, 1) - 1);
    if (owned.charges === 0) delete next.items[gid];
    next.money = 整数(next.money, 0) + sellGain;
    var sName = 去数字定性(shop.name || '商铺');
    var sItem = 去数字定性(itemDef.name || gid);
    return {
      ok: true,
      state: next,
      receipt: '在「' + sName + '」出让了一件「' + sItem + '」',
      contractHint: '在「' + sName + '」出让了「' + sItem + '」换得盘缠，请自然演绎交涉神态，严禁写出具体钱数'
    };
  }

  function 解析威胁反击效果(state, pack, th, intent) {
    var efs = (intent && 是数组(intent.effects)) ? intent.effects : [];
    var st = state || {};
    var p = pack || {};
    if (!st.encounter || st.encounter.range !== 'far' || !th || th.prefer_range !== 'engaged') {
      return { effects: efs, advancedToNear: false };
    }
    var resDefs = Object.create(null);
    ((p && p.资源) || []).forEach(function (r) { if (r && r.id) resDefs[r.id] = r; });
    var vitalId = 文(p.规则 && p.规则.vital_res) || 'hp';
    var hasPhysicalDmg = efs.some(function (ef) {
      if (!ef || ef.op !== 'mod_resource') return false;
      var rd = resDefs[ef.target];
      var isHpLike = ef.target === 'hp' || ef.target === vitalId || (rd && rd.category === 'vital');
      if (!isHpLike) return false;
      return (rd && rd.direction === 'up_is_bad') ? 数(ef.delta, 0) > 0 : 数(ef.delta, 0) < 0;
    });
    if (!hasPhysicalDmg) return { effects: efs, advancedToNear: false };
    var filtered = efs.filter(function (ef) {
      if (!ef || ef.op !== 'mod_resource') return true;
      var rd = resDefs[ef.target];
      return !(ef.target === 'hp' || ef.target === vitalId || (rd && rd.category === 'vital'));
    });
    filtered.unshift({ op: 'set_zone', step: 'closer' });
    filtered.push({ op: 'emit_contract', text: (th.name || '强敌') + '欲近身扑咬却鞭长莫及，只得恶狠狠踏浪疾步迫近中距' });
    return { effects: filtered, advancedToNear: true };
  }

  function 检查结局(state, pack) {
    var st = state || {};
    var p = pack || {};
    var list = p.结局 || [];
    if (!list.length) return { reached: false, ending: null };
    if (文(st.ending)) {
      var direct = list.filter(function (e) { return e && e.id === st.ending; })[0];
      if (direct) return { reached: true, ending: direct };
    }
    for (var i = 0; i < list.length; i++) {
      var ed = list[i];
      if (ed && 文(ed.when) && 匹配条件(ed.when, { state: st })) {
        return { reached: true, ending: ed };
      }
    }
    return { reached: false, ending: null };
  }

  function 折叠状态(args) {
    var a = args || {};
    var curAid = 文(a.curAid);
    var curOpenId = 文(a.curOpenId);
    var live = a.liveCkpt;
    var msgCkpt = a.msgCkpt;
    var msgText = a.msgText || '';
    var pack = a.pack;

    if (a.isOpeningOnly === true && live && curOpenId && live.openId && curOpenId !== live.openId) {
      return { ckpt: null, needsCreation: true, openingReset: true };
    }

    if (live && live.baseAid === curAid && live.evtAid === curAid && (!curOpenId || !live.openId || live.openId === curOpenId)) {
      return { ckpt: live, reusedLive: true };
    }
    var base = (msgCkpt && msgCkpt.state) ? 深(msgCkpt) : (live && live.state ? 深(live) : null);
    if (!base || !base.state) return { ckpt: null, needsCreation: true };
    var st = 深(base.state);
    var prevTagRem = Object.create(null);
    (是数组(base.state.tags) ? base.state.tags : []).forEach(function (tg) {
      if (tg && typeof tg === 'object' && tg.id && tg.rem != null) prevTagRem[tg.id] = 数(tg.rem, -1);
    });
    var hasPendingStop = !!(base.stagedDelta && base.stagedDelta.parentAid && base.stagedDelta.parentAid === curAid);
    var advancedTurn = !!(curAid && base.baseAid && curAid !== base.baseAid && !hasPendingStop);
    if (base.stagedDelta && base.stagedDelta.patch && !hasPendingStop) {
      st = 合并Patch(st, base.stagedDelta.patch);
    }
    if (advancedTurn && 是数组(st.tags) && st.tags.length) {
      st.tags = st.tags.map(function (tg) {
        if (typeof tg === 'string') return tg;
        if (!tg || !tg.id) return null;
        /* 仅对本轮之前已存在且未被本轮刷新延长的旧标签递减 1，新获标签保留完整回合数 */
        if (tg.rem != null && 数(tg.rem, -1) > 0 && prevTagRem[tg.id] != null && 数(tg.rem, 0) <= prevTagRem[tg.id]) {
          var nextRem = 整数(tg.rem, 0) - 1;
          return nextRem > 0 ? { id: tg.id, rem: nextRem } : null;
        }
        return tg;
      }).filter(Boolean);
    }
    var parsed = 解析AI协议(msgText);
    var evtReceipts = [];
    if (parsed.evts.length && base.evtAid !== curAid) {
      var evRes = 应用白名单事件详(st, pack, parsed.evts, {
        hadCausal: !!(base.stagedDelta && base.stagedDelta.hadCausal),
        playerText: a.playerText
      });
      st = evRes.nextState;
      evtReceipts = evRes.receipts || [];
    }
    return {
      ckpt: {
        v: 3,
        state: st,
        baseAid: curAid,
        evtAid: curAid,
        openId: curOpenId || base.openId || '',
        stagedDelta: hasPendingStop ? 深(base.stagedDelta) : null
      },
      reusedLive: false,
      receipts: evtReceipts
    };
  }

  /* Track B：场景目标别名吸附 & 自动识别移动/行动 & 0-Turn 技能错配预检 */
  function 热点可用(hz, state) {
    if (!hz) return false;
    if (state) {
      if (hz.when && !匹配条件(hz.when, { state: state })) return false;
      if (hz.once && state.flags && state.flags['done_' + hz.id]) return false;
      if (hz.threat_id && state.flags && state.flags['defeated_' + hz.threat_id]) return false;
    }
    return true;
  }

  function 有可通行出口(pack, state, target) {
    if (!state || state.phase === 'encounter' || state.scene === target) return false;
    if (!pack || (pack.自由度 && pack.自由度.allowFreeMove === false)) return false;
    var scene = (pack.场景 || []).filter(function (s) { return s && s.id === state.scene; })[0];
    return (scene && scene.exits || []).some(function (ex) {
      if (typeof ex === 'string') return ex === target;
      return !!(ex && ex.target === target && 匹配条件(ex.when, { state: state }));
    });
  }

  function 匹配目标吸附(text, scene, pack, state) {
    var t = 文(text).toLowerCase();
    if (!t || !scene || !是数组(scene.hotzones)) return null;
    for (var i = 0; i < scene.hotzones.length; i++) {
      var hz = scene.hotzones[i];
      if (!热点可用(hz, state)) continue;
      var kws = [hz.label, hz.id].concat(hz.keywords || []).map(文).filter(Boolean);
      for (var j = 0; j < kws.length; j++) {
        if (kws[j].length >= 2 && t.indexOf(kws[j].toLowerCase()) >= 0) return hz;
      }
    }
    return null;
  }

  function 玩家行动分句(text) {
    var phrases = 文(text).replace(/“[^”]*”|"[^"]*"/g, '').match(/[^。！？!?；;，,\n]+[？?]?/g) || [];
    return phrases.map(文).filter(function (phrase) {
      return phrase && !/[？?]/.test(phrase) &&
        !/^(?:你|您|他|她)(?:们|昨天|先前|今早|方才|刚才|能|会|去|来|说|问|打算|是不是|有没有)/.test(phrase) &&
        !/(?:吗|么|呢)$|(?:要不要|该不该|是不是|去不去|能不能|不想去|不打算去|暂时不|先不|没去|不去|别去|不要去|不回|没回|别走)/.test(phrase);
    });
  }

  function 玩家移动分句(text) {
    return 玩家行动分句(text).map(function (phrase) {
      var m = /^(?:我(?:们)?|咱们)?(?:(?:现在|就|先|再|立刻|马上|这就|转身|动身|顺路|径直|悄悄|跟上|沿路|往前|然后)\s*)*(前往|去往|走向|走去|走到|赶去|赶往|转去|溜去|摸去|走进|走入|进到|进入|回到|返回|退回|回去|直奔|离开|出去|回|去)\s*(.*)$/.exec(phrase);
      return m && { target: m[2] };
    }).filter(Boolean);
  }

  function 移动目标命中(text, scene) {
    var target = 文(text).replace(/^(?:一趟|一带的|一处|一间)\s*/, '');
    var name = 文(scene && scene.name);
    if (!name) return false;
    var aliases = [name].concat(name.split(/[与·\s]+/));
    return aliases.some(function (alias) { return alias.length >= 3 && target.indexOf(alias) === 0; }) ||
      target === name || target === 文(scene.id);
  }

  function 自动匹配行动(text, scene, pack, state) {
    var t = 文(text);
    if (!t || !scene) return null;
    var current = state || { scene: scene.id, phase: 'explore' };
    var moves = 玩家移动分句(t);
    for (var i = 0; i < moves.length; i++) {
      var destination = ((pack && pack.场景) || []).find(function (dest) {
        return dest && 移动目标命中(moves[i].target, dest) && 有可通行出口(pack, current, dest.id);
      });
      if (destination) return { kind: 'move', scene: destination };
    }
    if (state && state.ext_scene) return null;
    var turns = 玩家行动分句(t);
    for (var j = 0; j < turns.length; j++) {
      var phrase = turns[j].toLowerCase();
      var talking = /^(?:我(?:们)?(?:先|现在|想)?|先)?(?:闲聊|聊|说起|提起|提到|向.{0,8}问候|和.{0,8}打招呼)/.test(phrase);
      var action = !talking && /(?:细查|调查|查验|查阅|查证|翻看|翻开|摸索|检视|撬开|拆开|搜查|搜寻|修钟|修理|推开|打开|拿出|攀下|辨认|打听|盘问|套话|试探|观察|端详|检查|仔细看|追问|细看|聆听|拾起|捡起|敲响|撞钟|下井|报平安|收尾|对质|把话说完|^(?:我|先|上前|去|我先)?查)/.test(phrase);
      var best = null;
      var score = 0;
      (scene.hotzones || []).forEach(function (row) {
        if (!热点可用(row, state) || row.impossible) return;
        var label = 文(row.label).toLowerCase();
        if (label && phrase === label) { best = row; score = Infinity; return; }
        if (!action) return;
        (row.keywords || []).forEach(function (rawWord) {
          var word = 文(rawWord).toLowerCase();
          var at = phrase.indexOf(word);
          if (word.length < 2 || at < 0 || word.length <= score) return;
          if (/^(?:旁|边|后|前|底|上)?(?:面的|边的)?人/.test(phrase.slice(at + word.length)) && !/[人他她谁]/.test(label)) return;
          best = row;
          score = word.length;
        });
      });
      if (best) return { kind: 'hotzone', hotzone: best };
    }
    return null;
  }

  function 查可提议热点(target, scene, state) {
    var term = 文(target);
    if (!term || !scene || !state || scene.id !== state.scene || state.ext_scene || state.phase === 'encounter') return null;
    return (scene.hotzones || []).find(function (hz) {
      return hz && !hz.impossible && 热点可用(hz, state) && (文(hz.id) === term || 文(hz.label) === term);
    }) || null;
  }

  function 检定错配预检(skillId, hotzone, pack) {
    if (!skillId || !hotzone || !hotzone.skill) return { mismatch: false };
    var allowed = [hotzone.skill].concat(hotzone.alt_skills || []);
    if (allowed.indexOf(skillId) >= 0) return { mismatch: false };
    var skDef = ((pack && pack.技能) || []).filter(function (s) { return s && s.id === hotzone.skill; })[0];
    return {
      mismatch: true,
      recommendedId: hotzone.skill,
      recommendedName: (skDef && skDef.name) || hotzone.skill,
      message: '此目标更推荐用「' + ((skDef && skDef.name) || hotzone.skill) + '」，确定仍要用当前所选技能硬试吗？'
    };
  }

  /* ---------------- 8. 6 项 0-Token 静态门禁 + 孤儿引用 ---------------- */
  function 收集全引用(pack) {
    var p = pack || {};
    var refs = [];
    function 扫When(whenStr, where) {
      var w = 文(whenStr);
      if (!w) return;
      var toks = w.split(/\|\||&&/).map(function (x) { return x.trim(); }).filter(Boolean);
      toks.forEach(function (tok) {
        var m;
        if ((m = /^scene==(.+)$/.exec(tok))) refs.push({ where: where + '.when', kind: 'scene', id: 文(m[1]), set: function () {} });
        else if ((m = /^skill==(.+)$/.exec(tok))) refs.push({ where: where + '.when', kind: 'skill', id: 文(m[1]), set: function () {} });
        else if ((m = /^!?tag:(.+)$/.exec(tok))) refs.push({ where: where + '.when', kind: 'tag', id: 文(m[1]), set: function () {} });
        else if ((m = /^resource\.([A-Za-z0-9_-]+)\s*(?:<=|>=|==|<|>)/.exec(tok))) refs.push({ where: where + '.when', kind: 'resource', id: 文(m[1]), set: function () {} });
        else if ((m = /^clue\.([A-Za-z0-9_-]+)\s*(?:==|!=)/.exec(tok))) refs.push({ where: where + '.when', kind: 'clue', id: 文(m[1]), set: function () {} });
        else if ((m = /^!?clue:([A-Za-z0-9_-]+)$/.exec(tok))) refs.push({ where: where + '.when', kind: 'clue', id: 文(m[1]), set: function () {} });
        else if ((m = /^!?item:(.+)$/.exec(tok))) refs.push({ where: where + '.when', kind: 'item', id: 文(m[1]), set: function () {} });
        else if ((m = /^!?ability:(.+)$/.exec(tok))) refs.push({ where: where + '.when', kind: 'ability', id: 文(m[1]), set: function () {} });
        else if ((m = /^!?party:(.+)$/.exec(tok))) refs.push({ where: where + '.when', kind: 'npc', id: 文(m[1]), set: function () {} });
        else if ((m = /^aff\.([A-Za-z0-9_-]+)\s*(?:<=|>=|==|<|>)/.exec(tok))) refs.push({ where: where + '.when', kind: 'npc', id: 文(m[1]), set: function () {} });
        else if ((m = /^clock\.([A-Za-z0-9_-]+)\s*(?:<=|>=|==|<|>)/.exec(tok))) refs.push({ where: where + '.when', kind: 'clock', id: 文(m[1]), set: function () {} });
      });
    }

    (p.技能 || []).forEach(function (s, idx) {
      if (!s) return;
      if (s.attr) refs.push({ where: '技能[' + idx + '](' + (s.name || s.id) + ').attr', kind: 'attr', id: s.attr, set: function (v) { s.attr = v; } });
      if (s.attr_mod_derived) refs.push({ where: '技能[' + idx + '](' + (s.name || s.id) + ').attr_mod_derived', kind: 'derived', id: s.attr_mod_derived, set: function (v) { s.attr_mod_derived = v; } });
    });
    (p.派生 || []).forEach(function (d, idx) {
      if (!d) return;
      if (d.ref) refs.push({ where: '派生[' + idx + '](' + d.id + ').ref', kind: 'attr', id: d.ref, set: function (v) { d.ref = v; } });
      (d.terms || []).forEach(function (t, ti) {
        if (t && t.ref) refs.push({ where: '派生[' + idx + '].terms[' + ti + ']', kind: 'attr', id: t.ref, set: function (v) { t.ref = v; } });
      });
      (d.refs || []).forEach(function (r, ri) {
        if (r) refs.push({ where: '派生[' + idx + '].refs[' + ri + ']', kind: 'attr', id: r, set: function (v) { d.refs[ri] = v; } });
      });
    });
    (p.标签 || []).forEach(function (tg, idx) {
      if (tg && tg.when) 扫When(tg.when, '标签[' + idx + '](' + (tg.name || tg.id) + ')');
    });
    if (p.规则 && p.规则.intervention) {
      var iv = p.规则.intervention;
      if (iv.spend_to_boost && iv.boost_resource) refs.push({ where: '规则.intervention.boost_resource', kind: 'resource', id: iv.boost_resource, set: function (v) { iv.boost_resource = v; } });
      if (iv.spend_to_shift_tier && iv.shift_resource) refs.push({ where: '规则.intervention.shift_resource', kind: 'resource', id: iv.shift_resource, set: function (v) { iv.shift_resource = v; } });
      if (iv.flashback_setup && iv.flashback_resource) refs.push({ where: '规则.intervention.flashback_resource', kind: 'resource', id: iv.flashback_resource, set: function (v) { iv.flashback_resource = v; } });
    }

    function 扫效果(efList, prefix) {
      (efList || []).forEach(function (ef, ei) {
        if (!ef || !ef.op) return;
        var w = prefix + '.effects[' + ei + ']';
        if (ef.when) 扫When(ef.when, w);
        if (ef.op === 'mod_resource' && ef.target) refs.push({ where: w, kind: 'resource', id: ef.target, set: function (v) { ef.target = v; } });
        else if (ef.op === 'tick_clock' && ef.target) refs.push({ where: w, kind: 'clock', id: ef.target, set: function (v) { ef.target = v; } });
        else if ((ef.op === 'add_tag' || ef.op === 'remove_tag') && ef.target) refs.push({ where: w, kind: 'tag', id: ef.target, set: function (v) { ef.target = v; } });
        else if (ef.op === 'draw_deck' && ef.target) refs.push({ where: w, kind: 'deck', id: ef.target, set: function (v) { ef.target = v; } });
        else if ((ef.op === 'grant_item' || ef.op === 'consume_item') && ef.target) refs.push({ where: w, kind: 'item', id: ef.target, set: function (v) { ef.target = v; } });
        else if ((ef.op === 'unlock_clue' || ef.op === 'pollute_clue' || (ef.op === 'heal_polluted' && ef.target !== '*')) && ef.target) refs.push({ where: w, kind: 'clue', id: ef.target, set: function (v) { ef.target = v; } });
        else if (ef.op === 'move_scene' && ef.target) refs.push({ where: w, kind: 'scene', id: ef.target, set: function (v) { ef.target = v; } });
        else if (ef.op === 'switch_phase' && ef.threat_id) refs.push({ where: w, kind: 'threat', id: ef.threat_id, set: function (v) { ef.threat_id = v; } });
        else if (ef.op === 'enqueue_followup' && ef.skill) refs.push({ where: w, kind: 'skill', id: ef.skill, set: function (v) { ef.skill = v; } });
        else if (ef.op === 'grant_ability' && ef.target) refs.push({ where: w, kind: 'ability', id: ef.target, set: function (v) { ef.target = v; } });
        else if (ef.op === 'trigger_ending' && ef.target) refs.push({ where: w, kind: 'ending', id: ef.target, set: function (v) { ef.target = v; } });
      });
    }

    (p.资源 || []).forEach(function (rs, idx) {
      if (!rs) return;
      扫效果(rs.on_limit, '资源[' + idx + '].on_limit');
      扫效果(rs.on_shock, '资源[' + idx + '].on_shock');
    });
    (p.特技 || []).forEach(function (ab, idx) {
      if (!ab) return;
      var aw = '特技[' + idx + '](' + (ab.name || ab.id) + ')';
      if (ab.when) 扫When(ab.when, aw);
      if (ab.skill) refs.push({ where: aw + '.skill', kind: 'skill', id: ab.skill, set: function (v) { ab.skill = v; } });
      if (ab.cost_res) refs.push({ where: aw + '.cost_res', kind: 'resource', id: ab.cost_res, set: function (v) { ab.cost_res = v; } });
      扫效果(ab.effects, aw);
    });
    (p.人物 || []).forEach(function (npc, idx) {
      if (!npc) return;
      var nw = '人物[' + idx + '](' + (npc.name || npc.id) + ')';
      if (npc.assist_skill) refs.push({ where: nw + '.assist_skill', kind: 'skill', id: npc.assist_skill, set: function (v) { npc.assist_skill = v; } });
      扫效果(npc.assist_effects, nw);
    });
    (p.结局 || []).forEach(function (ed, idx) {
      if (!ed) return;
      var ew = '结局[' + idx + '](' + (ed.title || ed.id) + ')';
      if (ed.when) 扫When(ed.when, ew);
      扫效果(ed.effects, ew);
    });

    (p.场景 || []).forEach(function (sc, si) {
      if (!sc) return;
      (sc.exits || []).forEach(function (ex, ei) {
        if (typeof ex === 'string' && 文(ex)) {
          refs.push({ where: '场景[' + si + '].exits[' + ei + ']', kind: 'scene', id: 文(ex), set: function (v) { sc.exits[ei] = v; } });
        } else if (ex && ex.target) {
          refs.push({ where: '场景[' + si + '].exits[' + ei + ']', kind: 'scene', id: 文(ex.target), set: function (v) { ex.target = v; } });
          if (ex.when) 扫When(ex.when, '场景[' + si + '].exits[' + ei + ']');
        }
      });
      扫效果(sc.on_enter, '场景[' + si + '](' + (sc.name || sc.id) + ')');
      (sc.hotzones || []).forEach(function (hz, hi) {
        if (!hz) return;
        var hw = '场景[' + si + '].热点[' + hi + '](' + (hz.label || hz.id) + ')';
        if (hz.when) 扫When(hz.when, hw);
        if (hz.skill) refs.push({ where: hw + '.skill', kind: 'skill', id: hz.skill, set: function (v) { hz.skill = v; } });
        (hz.alt_skills || []).forEach(function (as, ai) {
          refs.push({ where: hw + '.alt_skills[' + ai + ']', kind: 'skill', id: as, set: function (v) { hz.alt_skills[ai] = v; } });
        });
        if (hz.threat_id) refs.push({ where: hw + '.threat_id', kind: 'threat', id: hz.threat_id, set: function (v) { hz.threat_id = v; } });
        if (hz.move_to) refs.push({ where: hw + '.move_to', kind: 'scene', id: hz.move_to, set: function (v) { hz.move_to = v; } });
        if (hz.core_clue) refs.push({ where: hw + '.core_clue', kind: 'clue', id: hz.core_clue, set: function (v) { hz.core_clue = v; } });
        if (hz.outcomes && 是对象(hz.outcomes)) {
          Object.keys(hz.outcomes).forEach(function (k) { 扫效果(hz.outcomes[k], hw + '.outcomes.' + k); });
        }
      });
    });
    (p.道具 || []).forEach(function (it, idx) {
      if (it && it.resource_id) refs.push({ where: '道具[' + idx + '].resource_id', kind: 'resource', id: it.resource_id, set: function (v) { it.resource_id = v; } });
      if (it && it.passive_tag) refs.push({ where: '道具[' + idx + '].passive_tag', kind: 'tag', id: it.passive_tag, set: function (v) { it.passive_tag = v; } });
      扫效果(it && it.effects, '道具[' + idx + ']');
    });
    (p.时钟 || []).forEach(function (ck, idx) { 扫效果(ck && ck.on_full, '时钟[' + idx + ']'); });
    (p.牌堆 || []).forEach(function (dk, idx) {
      (dk && dk.cards || []).forEach(function (c, ci) { 扫效果(c && c.effects, '牌堆[' + idx + '].牌[' + ci + ']'); });
    });
    (p.威胁 || []).forEach(function (th, idx) {
      if (!th) return;
      if (th.resist_skill) refs.push({ where: '威胁[' + idx + '].resist_skill', kind: 'skill', id: th.resist_skill, set: function (v) { th.resist_skill = v; } });
      if (th.weakness_tag) refs.push({ where: '威胁[' + idx + '].weakness_tag', kind: 'tag', id: th.weakness_tag, set: function (v) { th.weakness_tag = v; } });
      (th.alt_skills || []).forEach(function (as, ai) {
        if (as) refs.push({ where: '威胁[' + idx + '].alt_skills[' + ai + ']', kind: 'skill', id: as, set: function (v) { th.alt_skills[ai] = v; } });
      });
      (th.intents || []).forEach(function (it, ii) { 扫效果(it && it.effects, '威胁[' + idx + '].意图[' + ii + ']'); });
      扫效果(th.on_defeat, '威胁[' + idx + '].on_defeat');
    });
    (p.建角 && p.建角.presets || []).forEach(function (pr, idx) {
      if (!pr) return;
      (pr.init_items || []).forEach(function (iid, ii) {
        if (iid) refs.push({ where: '预设[' + idx + '].init_items[' + ii + ']', kind: 'item', id: iid, set: function (v) { pr.init_items[ii] = v; } });
      });
      (pr.init_tags || []).forEach(function (tid, ti) {
        if (tid) refs.push({ where: '预设[' + idx + '].init_tags[' + ti + ']', kind: 'tag', id: tid, set: function (v) { pr.init_tags[ti] = v; } });
      });
      (pr.init_abilities || []).forEach(function (aid, ai) {
        if (aid) refs.push({ where: '预设[' + idx + '].init_abilities[' + ai + ']', kind: 'ability', id: aid, set: function (v) { pr.init_abilities[ai] = v; } });
      });
    });
    if (p.开场路线 && 是对象(p.开场路线)) {
      Object.keys(p.开场路线).forEach(function (ok) {
        if (p.开场路线[ok]) refs.push({ where: '开场路线[' + ok + ']', kind: 'scene', id: p.开场路线[ok], set: function (v) { p.开场路线[ok] = v; } });
      });
    }
    (p.商店 || []).forEach(function (sh, si) {
      if (!sh) return;
      if (sh.scene_id) refs.push({ where: '商店[' + si + '](' + (sh.name || sh.id) + ').scene_id', kind: 'scene', id: sh.scene_id, set: function (v) { sh.scene_id = v; } });
      if (sh.npc_id) refs.push({ where: '商店[' + si + '](' + (sh.name || sh.id) + ').npc_id', kind: 'npc', id: sh.npc_id, set: function (v) { sh.npc_id = v; } });
      (sh.goods || []).forEach(function (gd, gi) {
        if (!gd) return;
        var gw = '商店[' + si + '].货架[' + gi + '](' + (gd.name || gd.id) + ')';
        if (gd.item_id) refs.push({ where: gw + '.item_id', kind: 'item', id: gd.item_id, set: function (v) { gd.item_id = v; } });
        if (gd.when) 扫When(gd.when, gw);
      });
    });
    return refs;
  }

  function 集合表(pack) {
    var p = pack || {};
    function ids(arr) {
      var s = Object.create(null);
      (arr || []).forEach(function (x) { if (x && x.id) s[x.id] = true; });
      return s;
    }
    return {
      attr: ids(p.属性),
      derived: ids(p.派生),
      resource: ids(p.资源),
      skill: ids(p.技能),
      item: ids(p.道具),
      tag: ids(p.标签),
      scene: ids(p.场景),
      clue: ids(p.线索),
      threat: ids(p.威胁),
      clock: ids(p.时钟),
      deck: ids(p.牌堆),
      ability: ids(p.特技),
      npc: ids(p.人物),
      ending: ids(p.结局)
    };
  }

  function 查孤儿引用(pack) {
    var sets = 集合表(pack);
    return 收集全引用(pack).filter(function (ref) {
      return !sets[ref.kind] || !sets[ref.kind][ref.id];
    }).map(function (ref) {
      return { where: ref.where, kind: ref.kind, id: ref.id };
    });
  }

  function 重映射引用(pack, mapping) {
    var p = 深(pack);
    var map = mapping || {};
    var changed = 0;
    收集全引用(p).forEach(function (ref) {
      var key = ref.kind + ':' + ref.id;
      var to = map[key] != null ? map[key] : (map[ref.id] != null ? map[ref.id] : null);
      if (to != null && to !== ref.id) {
        ref.set(to);
        changed++;
      }
    });
    return { pack: p, changed: changed };
  }

  function 估算热区胜率(pack, hz, preset) {
    var rules = (pack && pack.规则) || {};
    var comp = 文(rules.comparator) || 'gte_dc';
    var mode = 文(rules.dice_mode) || 'ndm_sum';
    var attrs = Object.assign({}, (preset && preset.attrs) || {});
    var derived = 计算派生(attrs, pack.派生);
    var skillDef = ((pack.技能) || []).filter(function (s) { return s && s.id === hz.skill; })[0] || {};
    var skillVal = 数(preset && preset.skills && preset.skills[hz.skill], 数(skillDef.base, 0));
    var attrVal = skillDef.attr ? 数(attrs[skillDef.attr], 0) : 0;
    var modFromAttr = skillDef.attr_mod_derived && derived[skillDef.attr_mod_derived] != null ? 数(derived[skillDef.attr_mod_derived], 0) : 0;

    if (comp === 'lte_target') {
      var target = skillVal > 0 ? skillVal : attrVal;
      var mult = hz.difficulty === 'extreme' ? 数(rules.extreme_ratio, 0.2)
        : (hz.difficulty === 'hard' ? 数(rules.hard_ratio, 0.5) : 1);
      var eff = Math.floor(target * mult);
      return eff >= 1 ? Math.min(1, eff / 100) : 0;
    }
    if (mode === 'vs_challenge_dice') {
      var vMod = skillVal + modFromAttr + (!skillDef.attr_mod_derived && skillVal === 0 ? attrVal : 0) + 数(hz.mod, 0);
      var wins = 0;
      for (var a = 1; a <= 6; a++) {
        var sc = Math.min(10, a + vMod);
        for (var c1 = 1; c1 <= 10; c1++) {
          for (var c2 = 1; c2 <= 10; c2++) {
            var beats = (sc > c1 ? 1 : 0) + (sc > c2 ? 1 : 0);
            var deg = 判定({ total: beats }, { target: 1 }, rules).degree;
            if (deg === 'crit_success' || deg === 'success' || deg === 'partial') wins++;
          }
        }
      }
      return wins / 600;
    }
    if (rules.fudge) {
      var fCount = Math.max(1, 限(整数(rules.count, 4), 1, 8));
      var fBonus = skillVal + modFromAttr + (!skillDef.attr_mod_derived && skillVal === 0 ? attrVal : 0) + 数(hz.mod, 0);
      var dist = { 0: 1 };
      for (var fi = 0; fi < fCount; fi++) {
        var nxt = {};
        Object.keys(dist).forEach(function (svKey) {
          var svNum = Number(svKey);
          var p0 = dist[svKey] / 3;
          [-1, 0, 1].forEach(function (face) {
            nxt[svNum + face] = (nxt[svNum + face] || 0) + p0;
          });
        });
        dist = nxt;
      }
      var fProb = 0;
      var fDc = 数(hz.dc, 1);
      Object.keys(dist).forEach(function (svKey2) {
        var totF = Number(svKey2) + fBonus;
        if (comp === 'band') {
          var df = 判定({ total: totF }, {}, rules).degree;
          if (df === 'crit_success' || df === 'success' || df === 'partial') fProb += dist[svKey2];
        } else {
          if (totF >= fDc) fProb += dist[svKey2];
        }
      });
      return Math.min(1, Math.max(0, fProb));
    }
    if (mode === 'pool_count') {
      var pool = Math.max(1, skillVal + attrVal + 数(hz.mod, 0));
      var sidesP = Math.max(2, 整数(rules.sides, 6));
      var hitGte = 整数(rules.hit_gte, 5);
      var pHit = Math.max(0, Math.min(1, (sidesP - hitGte + 1) / sidesP));
      var needHits = Math.max(1, 整数(hz.dc, 1));
      var lim = 整数(rules.limit, 0);
      if (lim > 0 && needHits > lim) return 0;
      if (needHits > pool && !整数(rules.explode_gte, 0)) return 0;
      var prob = 0;
      function comb(n, k) {
        if (k < 0 || k > n) return 0;
        var res = 1;
        for (var ii = 1; ii <= Math.min(k, n - k); ii++) res = res * (n - ii + 1) / ii;
        return res;
      }
      for (var k = needHits; k <= pool; k++) {
        prob += comb(pool, k) * Math.pow(pHit, k) * Math.pow(1 - pHit, pool - k);
      }
      return Math.min(1, Math.max(0, prob));
    }
    if (comp === 'band') {
      var bands = 是数组(rules.bands) ? rules.bands : [];
      if (!bands.length) return 0;
      var okBand = function (tot, dbl6) {
        var d = 判定({ total: tot, doubleSix: !!dbl6 }, {}, rules).degree;
        return d === 'crit_success' || d === 'success' || d === 'partial';
      };
      if (mode === 'pool_highest') {
        var dice = Math.max(skillVal, attrVal) + 数(hz.mod, 0);
        var sidesH = Math.max(2, 整数(rules.sides, 6));
        var passFaces = 0;
        for (var f = 1; f <= sidesH; f++) { if (okBand(f, false)) passFaces++; }
        if (passFaces === 0) return (dice >= 2 && okBand(sidesH, true)) ? Math.pow(1 / sidesH, 2) : 0;
        var failProbSingle = (sidesH - passFaces) / sidesH;
        return dice > 0 ? (1 - Math.pow(failProbSingle, dice)) : Math.pow(1 - failProbSingle, 2);
      }
      var countB = Math.max(1, 整数(rules.count, 2));
      var sidesB = Math.max(2, 整数(rules.sides, 6));
      var flatB = skillVal + modFromAttr + (!skillDef.attr_mod_derived && skillVal === 0 ? attrVal : 0) + 数(hz.mod, 0);
      if (countB === 2 && sidesB <= 12) {
        var okCnt = 0;
        for (var d1 = 1; d1 <= sidesB; d1++) {
          for (var d2 = 1; d2 <= sidesB; d2++) {
            if (okBand(d1 + d2 + flatB, false)) okCnt++;
          }
        }
        return okCnt / (sidesB * sidesB);
      }
      var minSum = countB + flatB, maxSum = countB * sidesB + flatB, hitRange = 0;
      for (var sv = minSum; sv <= maxSum; sv++) { if (okBand(sv, false)) hitRange++; }
      return hitRange / Math.max(1, maxSum - minSum + 1);
    }
    /* gte_dc / opposed */
    var sides = Math.max(2, 整数(rules.sides, 20));
    var countD = Math.max(1, 整数(rules.count, 1));
    var dc = comp === 'opposed'
      ? 数(hz.opp_total != null ? hz.opp_total : (hz.dc != null ? hz.dc : Math.round(countD * (sides + 1) / 2) + 整数(hz.opp_mod, 0)), 10)
      : 数(hz.dc, 10);
    var bonus = skillVal + modFromAttr + (skillVal === 0 && !skillDef.attr_mod_derived ? attrVal : 0) + 数(hz.mod, 0);
    var minRoll = dc - bonus;
    if (comp === 'opposed' && hz.opp_total == null && hz.dc == null) {
      var maxPossible = countD * sides + bonus;
      var minPossibleOpp = countD + 整数(hz.opp_mod, 0);
      return maxPossible >= minPossibleOpp ? 0.5 : 0;
    }
    if (rules.nat20_shift && sides === 20 && countD === 1 && minRoll > 20) return 0.05;
    var maxRoll = countD * sides;
    if (minRoll > maxRoll) return 0;
    if (minRoll <= countD) return 1;
    return Math.min(1, Math.max(0, (maxRoll - minRoll + 1) / (maxRoll - countD + 1)));
  }

  function 校验全部(pack, entries, opts) {
    var o = opts || {};
    var strictExport = !!o.strictExport;
    var issues = [];
    function 红(gate, msg) { issues.push({ level: 'red', gate: gate, msg: msg }); }
    function 黄(gate, msg) { issues.push({ level: 'yellow', gate: gate, msg: msg }); }

    if (!pack || !是对象(pack)) {
      红(1, '跑团模组对象缺失');
      return { ok: false, issues: issues, redCount: 1, yellowCount: 0, aliasChanges: [], ckptBytes: 0 };
    }

    var norm = 规范化别名(pack);
    var p = norm.pack;

    /* Gate 1：派生 DAG + 峰值 _trpg_ckpt 体积上限 (<1500 bytes，含 pc/道具/牌堆/最小 diff stagedDelta) */
    校验派生拓扑(p.派生, p.属性).forEach(function (err) { 红(1, err); });
    var firstPreset = (p.建角 && p.建角.presets && p.建角.presets[0]) || { id: 'pc_1', name: '调查员', role: '旅人', attrs: {}, skills: {} };
    var initResources = Object.create(null);
    (p.资源 || []).forEach(function (r) {
      if (!r || !r.id) return;
      initResources[r.id] = r.type === 'usage_die'
        ? { mode: 'usage_die', die: (r.usage_chain && r.usage_chain[0]) || 'd8', cur: 1, max: 1 }
        : { cur: 数(r.init, 0), max: 数(r.max, 10) };
    });
    var initItems = Object.create(null);
    (p.道具 || []).forEach(function (it) {
      if (!it || !it.id) return;
      initItems[it.id] = it.consume_mode === 'usage_die'
        ? { mode: 'usage_die', die: (it.usage_chain && it.usage_chain[0]) || 'd8', charges: 1 }
        : { mode: it.consume_mode || 'charges', charges: 整数(it.init_charges, 1) };
    });
    var initDecks = Object.create(null);
    (p.牌堆 || []).forEach(function (dk) {
      if (!dk || !dk.id) return;
      initDecks[dk.id] = { draw: (dk.cards || []).map(function (c) { return c.id; }), discard: [] };
    });
    var initClocks = Object.create(null);
    var initClocksFired = Object.create(null);
    (p.时钟 || []).forEach(function (ck) { if (ck && ck.id) { initClocks[ck.id] = 整数(ck.segments, 4); initClocksFired[ck.id] = true; } });
    var initClues = Object.create(null);
    (p.线索 || []).forEach(function (cl) { if (cl && cl.id) initClues[cl.id] = { state: 'truth', polluted: false }; });
    var initTags = (p.标签 || []).slice(0, 4).filter(function (tg) { return tg && tg.id; }).map(function (tg) { return { id: tg.id, rem: 整数(tg.duration, 2) }; });
    var firstThreat = (p.威胁 || [])[0];
    var firstResKey = Object.keys(initResources)[0];
    var initState = {
      pc: { id: firstPreset.id || 'pc_1', name: firstPreset.name || '调查员', role: firstPreset.role || '' },
      scene: (p.场景 && p.场景[0] && p.场景[0].id) || '',
      phase: firstThreat ? 'encounter' : 'explore',
      attrs: firstPreset.attrs || {},
      skills: firstPreset.skills || {},
      resources: initResources,
      clocks: initClocks,
      clocks_fired: initClocksFired,
      tags: initTags,
      decks: initDecks,
      items: initItems,
      clues: initClues,
      flags: { peak_flag_1: true, peak_flag_2: true },
      abilities: (p.特技 || []).slice(0, 2).map(function (a) { return a && a.id; }).filter(Boolean),
      party: (p.人物 || []).slice(0, 2).map(function (n) { return n && n.id; }).filter(Boolean),
      affinity: {},
      credit: 1,
      wealth: 2,
      title: '破雾者',
      dyn_tags: [{ name: '海渊直觉', flat: 5, bd: 0, pd: 0, mit: 0, pf: false, sd: 0 }],
      dyn_abilities: [{ name: '临机破壁', skill: '', cost_res: firstResKey || '', cost_val: 1, flat: 5, bd: 0, kind: 'boost' }],
      dyn_items: [{ name: '古铜钥匙', charges: 1 }],
      dyn_quests: [{ name: '查明旧钟塔', done: false }],
      encounter: firstThreat ? { threat_id: firstThreat.id, hp_cur: 整数(firstThreat.hp_tiers, 3), hp_max: 整数(firstThreat.hp_tiers, 3), turn: 2, intent_idx: 1, range: firstThreat.init_range || '' } : null
    };
    if (p.规则 && p.规则.currency && p.规则.currency.name) {
      initState.money = 整数(p.规则.currency.init, 10);
      var fShop = (p.商店 || [])[0];
      var fgId = fShop && fShop.goods && fShop.goods[0] && (fShop.goods[0].id || fShop.goods[0].item_id);
      if (fShop && fShop.id && fgId) {
        initState.shop_sold = {};
        initState.shop_sold[fShop.id + ':' + fgId] = 2;
      }
    }
    (p.人物 || []).slice(0, 3).forEach(function (n) { if (n && n.id) initState.affinity[n.id] = 65; });
    var nextPeak = 深(initState);
    if (firstResKey && nextPeak.resources[firstResKey] && nextPeak.resources[firstResKey].cur != null) {
      nextPeak.resources[firstResKey].cur = Math.max(0, nextPeak.resources[firstResKey].cur - 1);
    }
    var sampleDiff = 计算状态差分(initState, nextPeak);
    var ckptSample = 编码检查点({
      state: initState,
      baseAid: 'opening-0',
      evtAid: 'opening-0',
      openId: 'opening-default',
      stagedDelta: { txId: 'tx_sample', parentAid: 'opening-0', patch: sampleDiff, actionText: '探查当前场景热点' }
    }, p.id || p.框架 || 'trpg', p);
    var ckptBytes = 字节编码(ckptSample).length;
    if (ckptBytes >= CKPT_MAX_BYTES) {
      红(1, '峰值 _trpg_ckpt 编码体积过大（' + ckptBytes + ' 字节 >= 1500 字节），请精简属性/技能/道具/牌堆数量');
    }

    /* Gate 2：100% 外键闭合 */
    var orphans = 查孤儿引用(p);
    orphans.forEach(function (o) {
      红(2, '外键悬空：' + o.where + ' 引用了不存在的 ' + o.kind + '「' + o.id + '」');
    });

    /* Gate 3：默认预设通关节奏死路扫描 */
    var presets = (p.建角 && p.建角.presets) || [];
    if (presets.length) {
      (p.场景 || []).forEach(function (sc) {
        (sc && sc.hotzones || []).forEach(function (hz) {
          if (!hz || hz.impossible || !hz.skill || hz.no_roll) return;
          var bestProb = 0;
          presets.forEach(function (pr) {
            bestProb = Math.max(bestProb, 估算热区胜率(p, hz, pr));
          });
          if (bestProb <= 0) {
            红(3, '主线/热点死局：「' + (sc.name || sc.id) + ' / ' + (hz.label || hz.id) + '」对所有预设角色成功率为 0%，请下调难度/DC 或开启保底/干涉');
          }
        });
      });
    }

    /* Gate 4：Gumshoe core_clue 失败推进检查（必须在非成功档存在真实 unlock_clue 效果） */
    var coreClues = (p.线索 || []).filter(function (c) { return c && c.core_clue; });
    coreClues.forEach(function (cl) {
      var hasFailForward = false;
      (p.场景 || []).forEach(function (sc) {
        (sc && sc.hotzones || []).forEach(function (hz) {
          if (!hz || !hz.outcomes) return;
          var refsClue = hz.core_clue === cl.id ||
            ['crit_success', 'success', 'partial', 'failure', 'crit_failure'].some(function (deg) {
              return (hz.outcomes[deg] || []).some(function (ef) { return ef && ef.op === 'unlock_clue' && ef.target === cl.id; });
            });
          if (!refsClue) return;
          var failUnlock = ['partial', 'failure', 'crit_failure'].some(function (deg) {
            return (hz.outcomes[deg] || []).some(function (ef) { return ef && ef.op === 'unlock_clue' && ef.target === cl.id; });
          });
          if (failUnlock) hasFailForward = true;
        });
      });
      if (!hasFailForward) {
        红(4, '核心线索「' + (cl.title || cl.id) + '」缺少非成功档（partial/failure/crit_failure）的 unlock_clue 保底获取路径（违反 Gumshoe 防卡死红线）');
      }
    });

    /* Gate 4b：密室死锁（flag:X 无处设置）与孤岛场景巡检 */
    var settableFlags = Object.create(null);
    function 记可设旗标(efList) {
      (efList || []).forEach(function (ef) {
        if (!ef) return;
        if (ef.op === 'set_flag' && 文(ef.target || ef.flag) && ef.value !== false) settableFlags[文(ef.target || ef.flag)] = true;
      });
    }
    (p.场景 || []).forEach(function (sc) {
      记可设旗标(sc && sc.on_enter);
      (sc && sc.hotzones || []).forEach(function (hz) {
        if (hz && hz.outcomes) Object.keys(hz.outcomes).forEach(function (k) { 记可设旗标(hz.outcomes[k]); });
      });
    });
    (p.时钟 || []).forEach(function (ck) { 记可设旗标(ck && ck.on_full); });
    (p.牌堆 || []).forEach(function (dk) { (dk && dk.cards || []).forEach(function (c) { 记可设旗标(c && c.effects); }); });
    (p.威胁 || []).forEach(function (th) { (th && th.intents || []).forEach(function (it) { 记可设旗标(it && it.effects); }); 记可设旗标(th && th.on_defeat); });
    (p.道具 || []).forEach(function (it) { 记可设旗标(it && it.effects); });
    (p.特技 || []).forEach(function (ab) { 记可设旗标(ab && ab.effects); });
    (p.人物 || []).forEach(function (npc) { 记可设旗标(npc && npc.assist_effects); });
    function 查无源旗标(whenStr, whereLabel) {
      var w = 文(whenStr);
      if (!w) return;
      var m, re = /\bflag:([A-Za-z0-9_.-]+)/g;
      while ((m = re.exec(w)) !== null) {
        var fk = m[1];
        if (/^(?:done_|defeated_|entered_|rested_|bodyguard_used|broken_|limit_|ab_used_)/.test(fk)) continue;
        if (!settableFlags[fk]) 红(4, '密室死锁风险：' + whereLabel + ' 需要条件 flag:' + fk + '，但全模组没有任何效果会设置此旗标');
      }
    }
    (p.场景 || []).forEach(function (sc) {
      if (!sc) return;
      (sc.exits || []).forEach(function (ex) { if (ex && ex.when) 查无源旗标(ex.when, '场景「' + (sc.name || sc.id) + '」出口'); });
      (sc.hotzones || []).forEach(function (hz) { if (hz && hz.when) 查无源旗标(hz.when, '热点「' + (hz.label || hz.id) + '」'); });
    });
    (p.结局 || []).forEach(function (ed) {
      if (ed && ed.when) 查无源旗标(ed.when, '结局「' + (ed.title || ed.id) + '」');
    });
    (p.特技 || []).forEach(function (ab) {
      if (ab && ab.when) 查无源旗标(ab.when, '特技「' + (ab.name || ab.id) + '」');
    });
    (p.商店 || []).forEach(function (sh) {
      (sh && sh.goods || []).forEach(function (gd) {
        if (gd && gd.when) 查无源旗标(gd.when, '商铺货架「' + (gd.name || gd.id) + '」');
      });
    });

    /* Gate 5：物理防剧透（含短真相与多切片 + 扫描开场白/场景）+ 契约零数字检查（硬项红灯 / 叙事黄灯） */
    function 切片真相(tr) {
      var s = 文(tr);
      if (s.length < 2) return [];
      if (s.length <= 10) return [s];
      var out = [s.slice(0, 12)];
      var mid = Math.floor(s.length / 2);
      out.push(s.slice(Math.max(0, mid - 5), mid + 7));
      out.push(s.slice(Math.max(0, s.length - 12)));
      return out.filter(function (x, i, a) { return x.length >= 4 && a.indexOf(x) === i; });
    }
    var truthChecks = [];
    (p.线索 || []).forEach(function (c) {
      if (!c || !文(c.truth)) return;
      切片真相(c.truth).forEach(function (frag) { truthChecks.push({ title: c.title || c.id, frag: frag }); });
    });
    function 查剧透文本(label, text, 线索文案) {
      var body = 文(text);
      if (!body) return;
      for (var ti = 0; ti < truthChecks.length; ti++) {
        var hit = truthChecks[ti];
        if (线索文案 && hit.frag.length < 8 && body !== hit.frag) continue;
        if (body.indexOf(hit.frag) >= 0) {
          红(5, '剧透红线：「' + label + '」泄漏了线索「' + hit.title + '」真相片段「' + hit.frag + '」');
          break;
        }
      }
    }
    (entries || []).forEach(function (en) {
      var enBody = en ? (en.body != null ? en.body : (typeof en.content === 'string' ? en.content : '')) : '';
      查剧透文本('设定库·' + (en && (en.title || en.short) || '未命名'), enBody);
    });
    查剧透文本('跑团开场白', p.开场白);
    (p.线索 || []).forEach(function (clue) {
      if (!clue) return;
      var label = '线索「' + (clue.title || clue.id) + '」';
      查剧透文本(label + '表层', clue.surface, true);
      查剧透文本(label + '误判', clue.polluted, true);
    });
    (p.场景 || []).forEach(function (sc) {
      if (!sc) return;
      查剧透文本('场景氛围·' + (sc.name || sc.id), sc.atmo);
      查剧透文本('人物征兆·' + (sc.name || sc.id), sc.npc_tell);
      if (含数字(sc.atmo) || 含数字(sc.npc_tell)) 黄(5, '叙事数字提示：场景「' + (sc.name || sc.id) + '」氛围/征兆含阿拉伯数字，建议改写为中文定性描述');
    });
    (p.人物 || []).forEach(function (npc) {
      if (!npc) return;
      var nm = npc.name || npc.id || '未命名人物';
      查剧透文本('公开人物·' + nm, [npc.public_appearance, npc.voice_and_manner, npc.known_gossip].join(' '));
      if (含数字(npc.public_appearance) || 含数字(npc.voice_and_manner) || 含数字(npc.known_gossip)) {
        黄(5, '叙事数字提示：公开人物「' + nm + '」描述含阿拉伯数字，建议改写为中文定性描述');
      }
    });
    if (含数字(p.开场白)) 黄(5, '叙事数字提示：跑团开场白含阿拉伯数字，建议改写为中文定性描述');
    (p.标签 || []).forEach(function (tg) {
      if (tg && 含数字(tg.aura_text)) 红(5, '零数字红线：标签「' + (tg.name || tg.id) + '」的 aura_text 含阿拉伯数字');
    });
    (p.威胁 || []).forEach(function (th) {
      (th && th.intents || []).forEach(function (it) {
        if (it && 含数字(it.telegraph)) 红(5, '零数字红线：威胁「' + (th.name || th.id) + '」意图预告含阿拉伯数字');
      });
    });
    if (p.规则 && p.规则.degree_labels) {
      Object.keys(p.规则.degree_labels).forEach(function (k) {
        if (含数字(p.规则.degree_labels[k])) 红(5, '零数字红线：档位名「' + k + '」含阿拉伯数字');
      });
    }

    /* Gate 6：ElecKoi 宿主红线 + 双核心词条投影检查（工作台黄灯，strictExport 红灯） */
    var hasRuleEntry = false, hasContractEntry = false;
    (entries || []).forEach(function (en) {
      var body = String((en && (en.body != null ? en.body : (typeof en.content === 'string' ? en.content : ''))) || '');
      if (body.length >= 40000) 红(6, '词条「' + (en.title || en.short) + '」超过 40000 字宿主上限');
      var flags = (en && en.flags) || [];
      if (flags.indexOf('keyword') >= 0 && (!en.aliases || !en.aliases.some(文))) {
        红(6, '关键词触发词条「' + (en.title || en.short) + '」缺少有效关键词');
      }
      if (/https?:\/\//i.test(body) && en.title && en.title.indexOf('跑团') >= 0) {
        红(6, '跑团词条禁止出现外部 http(s):// CDN 链接');
      }
      if (en && en.title === '跑团·守密人演法' && flags.indexOf('always') >= 0) hasRuleEntry = true;
      if (en && en.title === '跑团·本轮演出契约' && flags.indexOf('ondemand') >= 0 && en.content && en.content.mode === 'ejs') hasContractEntry = true;
    });
    if (p.启用 && (!hasRuleEntry || !hasContractEntry)) {
      var missMsg = '卡内尚未落地有效的「跑团·守密人演法（常驻）」或「跑团·本轮演出契约（按需 EJS）」词条，请点击「应用到卡里」（导出时也会自动补齐）';
      if (strictExport) 红(6, missMsg);
      else 黄(6, missMsg);
    }
    var jsonStr = JSON.stringify(p);
    if (/https?:\/\/[^\s"']+\.(?:js|css|woff2?|ttf)/i.test(jsonStr)) {
      红(6, '跑团配置中禁止依赖外部 JS/CSS/字体 CDN 链接');
    }
    var vocalRe = /(?:OP|主题歌|人声|vocal|演唱|合唱|singing|op-kimi)/i;
    (p.场景 || []).forEach(function (sc) {
      if (sc && 文(sc.bgm) && vocalRe.test(sc.bgm)) {
        黄(6, '纯器乐提醒：场景「' + (sc.name || sc.id) + '」绑定的 BGM（' + sc.bgm + '）疑含人声，按规范跑团 BGM 一律应选纯器乐');
      }
    });
    (p.威胁 || []).forEach(function (th) {
      if (th && 文(th.bgm) && vocalRe.test(th.bgm)) {
        黄(6, '纯器乐提醒：威胁「' + (th.name || th.id) + '」绑定的遭遇 BGM（' + th.bgm + '）疑含人声，按规范一律应选纯器乐');
      }
    });

    var redCount = issues.filter(function (x) { return x.level === 'red'; }).length;
    var yellowCount = issues.filter(function (x) { return x.level === 'yellow'; }).length;
    return {
      ok: redCount === 0,
      issues: issues,
      redCount: redCount,
      yellowCount: yellowCount,
      aliasChanges: norm.变更,
      ckptBytes: ckptBytes
    };
  }

  var API = {
    TRPG_VARS: TRPG_VARS,
    DEGREES: DEGREES,
    DEFAULT_DEGREE_LABELS: DEFAULT_DEGREE_LABELS,
    TRPG_STRIP_REGEX: TRPG_STRIP_REGEX,
    CKPT_MAX_BYTES: CKPT_MAX_BYTES,
    去数字定性: 去数字定性,
    规范化别名: 规范化别名,
    兼容旧进场效果: 兼容旧进场效果,
    校验派生拓扑: 校验派生拓扑,
    计算派生: 计算派生,
    匹配条件: 匹配条件,
    收集标签修正: 收集标签修正,
    安全随机整数: 安全随机整数,
    掷骰: 掷骰,
    初始化牌堆态: 初始化牌堆态,
    抽牌: 抽牌,
    塞牌: 塞牌,
    判定: 判定,
    掷对抗值: 掷对抗值,
    构造检定: 构造检定,
    可用干涉: 可用干涉,
    执行干涉: 执行干涉,
    执行效果: 执行效果,
    编码检查点: 编码检查点,
    解码检查点: 解码检查点,
    资源定性描述: 资源定性描述,
    生成契约: 生成契约,
    解析AI协议: 解析AI协议,
    计算状态差分: 计算状态差分,
    合并Patch: 合并Patch,
    应用白名单事件: 应用白名单事件,
    折叠状态: 折叠状态,
    匹配目标吸附: 匹配目标吸附,
    查可提议热点: 查可提议热点,
    自动匹配行动: 自动匹配行动,
    热点可用: 热点可用,
    有可通行出口: 有可通行出口,
    检定错配预检: 检定错配预检,
    查孤儿引用: 查孤儿引用,
    重映射引用: 重映射引用,
    估算热区胜率: 估算热区胜率,
    校验全部: 校验全部,
    好感档位名: 好感档位名,
    财富档位名: 财富档位名,
    构造突发风险效果: 构造突发风险效果,
    应用白名单事件详: 应用白名单事件详,
    撤销事件回执: 撤销事件回执,
    兑现试炼: 兑现试炼,
    可用特技列表: 可用特技列表,
    可执行休整: 可执行休整,
    执行休整: 执行休整,
    执行交易: 执行交易,
    解析威胁反击效果: 解析威胁反击效果,
    检查结局: 检查结局
  };

  try { if (根) 根.跑团内核 = API; } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API; } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
