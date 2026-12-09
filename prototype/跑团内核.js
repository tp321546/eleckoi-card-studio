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
          else if (ef.op === 'unlock_clue' || ef.op === 'pollute_clue') ef.target = 归(ef.target, clueIdx, '效果线索');
          else if (ef.op === 'move_scene') ef.target = 归(ef.target, sceneIdx, '效果场景');
          else if (ef.op === 'draw_deck') ef.target = 归(ef.target, deckIdx, '效果牌堆');
          else if (ef.op === 'add_tag' || ef.op === 'remove_tag') ef.target = 归(ef.target, tagIdx, '效果标签');
          else if (ef.op === 'grant_item' || ef.op === 'consume_item') ef.target = 归(ef.target, itemIdx, '效果道具');
        }
        if (ef.op === 'switch_phase' && ef.threat_id) ef.threat_id = 归(ef.threat_id, threatIdx, '遭遇威胁');
        if (ef.op === 'enqueue_followup' && ef.skill) ef.skill = 归(ef.skill, skillIdx, '后续技能');
      });
    }

    (p.道具 || []).forEach(function (it) { 归效果(it && it.effects); });
    (p.威胁 || []).forEach(function (th) {
      if (!th) return;
      if (th.resist_skill) th.resist_skill = 归(th.resist_skill, skillIdx, '威胁对抗技能');
      (th.intents || []).forEach(function (it) { 归效果(it && it.effects); });
    });
    (p.时钟 || []).forEach(function (ck) { 归效果(ck && ck.on_full); });
    (p.牌堆 || []).forEach(function (dk) {
      (dk && dk.cards || []).forEach(function (c) { 归效果(c && c.effects); });
    });
    (p.场景 || []).forEach(function (sc) {
      if (!sc) return;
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
      if ((m = /^flag:(.+)$/.exec(tok))) return !!flags[文(m[1])];
      if ((m = /^!flag:(.+)$/.exec(tok))) return !flags[文(m[1])];
      if ((m = /^tag:(.+)$/.exec(tok))) {
        var tid = 文(m[1]);
        return tags.some(function (t) { return (typeof t === 'string' ? t : t && t.id) === tid; });
      }
      if ((m = /^!tag:(.+)$/.exec(tok))) {
        var tid2 = 文(m[1]);
        return !tags.some(function (t) { return (typeof t === 'string' ? t : t && t.id) === tid2; });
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
    active.forEach(function (entry) {
      var id = typeof entry === 'string' ? entry : (entry && entry.id);
      var def = defs[id];
      if (!def) return;
      if (def.when && !匹配条件(def.when, { state: state, skillId: checkCtx && checkCtx.skillId })) return;
      if (def.exclusiveGroup) {
        var prev = chosenByGroup[def.exclusiveGroup];
        var prio = 数(def.priority, 0);
        if (!prev || prio >= 数(prev.priority, 0)) chosenByGroup[def.exclusiveGroup] = def;
      } else {
        ungrouped.push(def);
      }
    });
    var finalTags = ungrouped.concat(Object.keys(chosenByGroup).map(function (g) { return chosenByGroup[g]; }));
    var flatMod = 0, bonusDice = 0, penaltyDice = 0, advantage = false, disadvantage = false, poolMod = 0;
    var auras = [];
    finalTags.forEach(function (t) {
      var mod = t.mod || {};
      flatMod += 数(mod.flat, 0);
      bonusDice += 数(mod.bonus_dice, 0);
      penaltyDice += 数(mod.penalty_dice, 0);
      poolMod += 数(mod.pool_mod, 0);
      if (mod.advantage) advantage = true;
      if (mod.disadvantage) disadvantage = true;
      if (文(t.aura_text)) auras.push(去数字定性(t.aura_text));
    });
    return {
      tags: finalTags,
      flatMod: flatMod,
      bonusDice: bonusDice,
      penaltyDice: penaltyDice,
      poolMod: poolMod,
      advantage: advantage,
      disadvantage: disadvantage,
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

    var effTarget = t._effectiveTarget != null ? t._effectiveTarget : targetVal;
    return {
      degree: degree,
      degreeLabel: labels[degree] || DEFAULT_DEGREE_LABELS[degree],
      comparator: comparator,
      roll: r,
      total: total,
      target: targetVal,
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
    var attrDef = null;
    if (!skDef && rawKey) {
      var resolvedAttrId = 查索引(attrIdx, rawKey);
      attrDef = (p.属性 || []).filter(function (a) { return a && a.id === resolvedAttrId; })[0] || null;
    }

    var skVal = skDef ? 数(st.skills && st.skills[skDef.id], 数(skDef.base, 0)) : 0;
    var attrId = skDef ? skDef.attr : (attrDef ? attrDef.id : '');
    var attrVal = attrId ? 数(attrs[attrId], attrDef ? 数(attrDef.init, 0) : 0) : 0;
    var attrMod = (skDef && skDef.attr_mod_derived && derived[skDef.attr_mod_derived] != null) ? 数(derived[skDef.attr_mod_derived], 0) : 0;
    var tagMod = 收集标签修正(st, p, { skillId: skDef ? skDef.id : (attrId || rawKey) });
    var mode = 文(rules.dice_mode) || 'ndm_sum';
    var diff = 规范难度(hotzone && hotzone.difficulty);

    var spec = { mode: mode };
    var opts = {
      flat_mod: tagMod.flatMod + 整数(hotzone && hotzone.mod, 0) + 整数(eo.flat_mod, 0),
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
      targetVal = skDef ? (skVal > 0 ? skVal : (attrId ? attrVal : 50)) : (attrDef ? attrVal : 50);
    } else if (mode === 'pool_highest') {
      var diceFromSkill = skDef ? Math.max(skVal, attrVal) : attrVal;
      spec.pool_size = Math.max(0, diceFromSkill);
      spec.sides = 整数(rules.sides, 6);
    } else if (mode === 'pool_count') {
      spec.pool_size = Math.max(1, (skDef ? skVal : 0) + attrVal);
      spec.sides = 整数(rules.sides, 6);
      spec.hit_gte = 整数(rules.hit_gte, 5);
      spec.explode_gte = 整数(rules.explode_gte, 0);
      spec.limit = 整数(rules.limit, 0);
      targetVal = hotzone && hotzone.dc != null ? 数(hotzone.dc, 1) : (diff === 'extreme' ? 3 : (diff === 'hard' ? 2 : 1));
    } else if (mode === 'vs_challenge_dice') {
      spec.mod = (skDef ? skVal : 0) + attrVal;
      targetVal = 1;
    } else {
      spec.count = 整数(rules.count, 1);
      spec.sides = 整数(rules.sides, 20);
      if (rules.fudge) spec.fudge = true;
      var baseMod = skDef
        ? (skVal + attrMod + (!skDef.attr_mod_derived && attrId && skVal === 0 ? attrVal : 0))
        : (attrDef ? (derived[attrDef.id + '_mod'] != null ? 数(derived[attrDef.id + '_mod'], 0) : attrVal) : 0);
      opts.flat_mod += baseMod;
      targetVal = hotzone && hotzone.dc != null ? 数(hotzone.dc, defaultDcByDiff) : defaultDcByDiff;
    }

    return {
      spec: spec,
      opts: opts,
      targetSpec: { target: targetVal, difficulty: diff, blind: !!(hotzone && hotzone.blind) },
      skillId: skDef ? skDef.id : (attrId || rawKey),
      skillName: (skDef && skDef.name) || (attrDef && attrDef.name) || rawKey || '动作'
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
      newRes = 判定(newRoll, { target: res.target, difficulty: diff, blind: res.blind }, pack.规则, labels);
      newRes.intervened = 'spend_to_boost';
      newRes.complications = (res.complications || []).concat(['spent_' + rid]);
      return { ok: true, state: next, resolution: newRes };
    }

    if (op === 'push_reroll') {
      if (res.pushed) return { ok: false, 错: '已孤注一掷过', state: state, resolution: res };
      var rerolled = 掷骰(o.rollSpec || { mode: res.roll.mode, count: 1, sides: res.roll.sides || 20 }, {
        rng: o.rng, flat_mod: o.flat_mod, bonus_dice: o.bonus_dice, penalty_dice: o.penalty_dice,
        pool_mod: o.pool_mod, advantage: o.advantage, disadvantage: o.disadvantage, danger_dice: o.danger_dice
      });
      newRes = 判定(rerolled, { target: res.target, difficulty: diff, oppTotal: o.oppTotal, blind: res.blind }, pack.规则, labels);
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
      var fbRoll = 掷骰(rSpec, {
        rng: o.rng, flat_mod: 数(o.flat_mod, 0) + (rSpec.mode === 'ndm_sum' ? 2 : 0),
        bonus_dice: o.bonus_dice, penalty_dice: o.penalty_dice, pool_mod: o.pool_mod,
        advantage: o.advantage, disadvantage: o.disadvantage, danger_dice: o.danger_dice
      });
      newRes = 判定(fbRoll, { target: res.target, difficulty: diff, blind: res.blind }, pack.规则, labels);
      newRes.flashbacked = true;
      newRes.intervened = 'flashback_setup';
      newRes.complications = (newRes.complications || []).concat(['flashback_' + frid]);
      return { ok: true, state: next, resolution: newRes };
    }

    return { ok: false, 错: '未知干涉算子：' + op, state: state, resolution: res };
  }

  /* ---------------- 6. EffectAtoms (12 Atoms, Depth=1 Queue <=3) ---------------- */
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

    function 跑单条(ef) {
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
        next.resources[rid].cur = 限(oldV + delta, minV, maxV);
        var rname = (def && def.name) || rid;
        if (delta < 0) hints.push(rname + '有所损耗');
        else if (delta > 0) hints.push(rname + '有所恢复或积累');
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
          if (!isFollowup && 是数组(ckDef.on_full)) {
            ckDef.on_full.forEach(function (subEf) {
              if (subEf && subEf.op !== 'tick_clock') 跑单条(subEf);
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
          if (!isFollowup && 是数组(card.effects)) {
            card.effects.forEach(function (ce) {
              if (ce && ce.op !== 'draw_deck') 跑单条(ce);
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

      if (op === 'move_scene') {
        var sid = 文(ef.target);
        var sDef = ((pack && pack.场景) || []).filter(function (x) { return x && x.id === sid; })[0];
        if (sDef) {
          next.scene = sid;
          hints.push('场景转移至「' + (sDef.name || sid) + '」');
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
          } else {
            var hpMax = Math.max(1, 整数(th && th.hp_tiers, 3));
            next.encounter = { threat_id: tid3, hp_cur: hpMax, hp_max: hpMax, turn: 1, intent_idx: 0 };
            if (th) hints.push('遭遇强敌「' + th.name + '」');
          }
        } else if (ph !== 'encounter') {
          next.encounter = null;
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
        if (isFollowup) return;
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

    (effects || []).forEach(跑单条);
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

  function 编码检查点(payload, salt) {
    var clean = {
      v: 2,
      s: payload && payload.state ? 压缩状态(payload.state) : null,
      b: (payload && payload.baseAid) || '',
      e: (payload && payload.evtAid) || ''
    };
    if (payload && payload.openId) clean.o = payload.openId;
    if (payload && payload.stagedDelta) clean.d = payload.stagedDelta;
    var raw = 字节编码(JSON.stringify(clean));
    var key = 字节编码(文(salt) || 'eleckoi-trpg-salt');
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw[i] ^ key[i % key.length];
    return CKPT_PREFIX + Base64Url编(out);
  }

  function 解码检查点(str, salt) {
    var s = 文(str);
    if (!s || s.indexOf(CKPT_PREFIX) !== 0) return null;
    try {
      var bytes = Base64Url解(s.slice(CKPT_PREFIX.length));
      var key = 字节编码(文(salt) || 'eleckoi-trpg-salt');
      var out = new Uint8Array(bytes.length);
      for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ key[i % key.length];
      var obj = JSON.parse(字节解码(out));
      if (!是对象(obj)) return null;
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
    var scDef = ((pack && pack.场景) || []).filter(function (s) { return s && s.id === (state && state.scene); })[0] || {};
    var tagInfo = 收集标签修正(state, pack, {});
    var auras = tagInfo.auras.length ? ('；体表征兆：' + tagInfo.auras.join('、')) : '';

    var sceneLine = (scDef.name ? ('【' + scDef.name + '】') : '') + (scDef.atmo || '');
    if (scDef.npc_tell) sceneLine += '｜在场人物表现：' + scDef.npc_tell;
    var exitNames = (scDef.exits || []).map(function (ex) {
      var eid = typeof ex === 'string' ? ex : (ex && ex.target);
      var hit = ((pack && pack.场景) || []).filter(function (s) { return s && s.id === eid; })[0];
      return hit ? hit.name : '';
    }).filter(Boolean);
    if (exitNames.length) sceneLine += '｜相邻可去处：' + exitNames.join('、');
    var pcPrefix = '';
    if (state && state.pc && 文(state.pc.name)) {
      pcPrefix = '角色：' + 文(state.pc.name) + (文(state.pc.role) ? ('（' + 文(state.pc.role) + '）') : '') + '；';
    }
    var statusLine = pcPrefix + 资源定性描述(state, pack) + auras;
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
            zero_dice_penalty: '勉力而为处境棘手'
          };
          var cn = out.resolution.complications.map(function (k) { return compMap[k] || ''; }).filter(Boolean);
          if (cn.length) degreeLine += '（' + cn.join('、') + '）';
        }
      }
    }

    var mustParts = [];
    if (out.hints && out.hints.length) mustParts.push(out.hints.join('；'));
    if (state && state.encounter && state.encounter.threat_id) {
      var th = ((pack && pack.威胁) || []).filter(function (x) { return x && x.id === state.encounter.threat_id; })[0];
      if (th && 是数组(th.intents) && th.intents.length) {
        var idx = 整数(state.encounter.intent_idx, 0) % th.intents.length;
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
      契约_动作: 去数字定性(actLine),
      契约_档: 去数字定性(degreeLine),
      契约_必写: 去数字定性(mustLine),
      契约_禁写: 去数字定性(forbidLine),
      契约_场景: 去数字定性(sceneLine),
      契约_现状: 去数字定性(statusLine)
    };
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
        chk = { skill: segs[0] || '', difficulty: segs[1] || 'regular', reason: 去数字定性(segs[2] || '') };
      } else if (kind === 'EVT') {
        var parts = body.split(/[|｜]/).map(文);
        evts.push({ type: parts[0] || '', arg1: parts[1] || '', arg2: parts[2] || '' });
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
    var mapKeys = { resources: 1, clocks: 1, clocks_fired: 1, decks: 1, items: 1, clues: 1, flags: 1, attrs: 1, skills: 1 };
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

  function 应用白名单事件(state, pack, evts) {
    var next = 深(state || {});
    确保库存对象(next);
    (evts || []).forEach(function (ev) {
      if (!ev || !ev.type) return;
      var tp = 文(ev.type);
      if (tp === 'move_scene' || tp === '场景') {
        var sc = ((pack && pack.场景) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (sc) next.scene = sc.id;
      } else if (tp === 'unlock_surface' || tp === '线索') {
        var cl = ((pack && pack.线索) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.title === ev.arg1); })[0];
        if (cl && (!next.clues[cl.id] || next.clues[cl.id].state !== 'truth')) {
          next.clues[cl.id] = { state: 'surface', polluted: false };
        }
      } else if ((tp === 'set_flag' || tp === '旗标') && ev.arg1) {
        next.flags[ev.arg1] = ev.arg2 !== 'false';
      } else if (tp === 'tick_clock' || tp === '时钟') {
        var ck = ((pack && pack.时钟) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (ck) next = 执行效果(next, pack, [{ op: 'tick_clock', target: ck.id, delta: 整数(ev.arg2, 1) }], { isFollowup: true }).nextState;
      } else if (tp === 'grant_item' || tp === 'consume_item' || tp === '道具') {
        var it = ((pack && pack.道具) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (it) {
          var opName = (tp === 'consume_item' || ev.arg2 === 'consume' || ev.arg2 === '消耗') ? 'consume_item' : 'grant_item';
          next = 执行效果(next, pack, [{ op: opName, target: it.id }], { isFollowup: true }).nextState;
        }
      } else if (tp === 'encounter' || tp === '遭遇') {
        var th = ((pack && pack.威胁) || []).filter(function (x) { return x && (x.id === ev.arg1 || x.name === ev.arg1); })[0];
        if (th) next = 执行效果(next, pack, [{ op: 'switch_phase', phase: 'encounter', threat_id: th.id }], { isFollowup: true }).nextState;
      } else if (tp === 'escape' || tp === '脱战') {
        next = 执行效果(next, pack, [{ op: 'switch_phase', phase: 'explore' }], { isFollowup: true }).nextState;
      }
    });
    return next;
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
    if (parsed.evts.length && base.evtAid !== curAid) {
      st = 应用白名单事件(st, pack, parsed.evts);
    }
    return {
      ckpt: {
        v: 1,
        state: st,
        baseAid: curAid,
        evtAid: curAid,
        openId: curOpenId || base.openId || '',
        stagedDelta: hasPendingStop ? 深(base.stagedDelta) : null
      },
      reusedLive: false
    };
  }

  /* Track B：场景目标别名吸附 & 自动识别移动/行动 & 0-Turn 技能错配预检 */
  function 匹配目标吸附(text, scene, pack) {
    var t = 文(text).toLowerCase();
    if (!t || !scene || !是数组(scene.hotzones)) return null;
    for (var i = 0; i < scene.hotzones.length; i++) {
      var hz = scene.hotzones[i];
      if (!hz) continue;
      var kws = [hz.label, hz.id].concat(hz.keywords || []).map(文).filter(Boolean);
      for (var j = 0; j < kws.length; j++) {
        if (kws[j].length >= 2 && t.indexOf(kws[j].toLowerCase()) >= 0) return hz;
      }
    }
    return null;
  }

  function 自动匹配行动(text, scene, pack) {
    var t = 文(text);
    if (!t || !scene) return null;
    /* 1. 自然口语前往/返回相邻场景（仅当移动动词紧邻出口场景名且非否定/疑问时触发） */
    var moveNeg = /(?:不去|别去|不要去|不想去|没去|要不要去|该不该去|去不去|不打算去|先不去|别走|不回|没回)/.test(t);
    var moveVerbRe = /(?:前往|去往|走向|走去|走到|赶去|赶往|转去|溜去|摸去|走进|走入|进到|进入|回到|返回|退回|顺路去|先去|直奔|回|去)/g;
    if (!moveNeg && 是数组(scene.exits) && pack && 是数组(pack.场景)) {
      var m;
      while ((m = moveVerbRe.exec(t)) !== null) {
        var after = t.slice(m.index + m[0].length, m.index + m[0].length + 24);
        for (var i = 0; i < scene.exits.length; i++) {
          var ex = scene.exits[i];
          var eid = typeof ex === 'string' ? ex : (ex && ex.target);
          var destSc = pack.场景.filter(function (s) { return s && s.id === eid; })[0];
          if (!destSc || !文(destSc.name)) continue;
          var scName = 文(destSc.name);
          var hit = after.indexOf(scName) >= 0;
          if (!hit) {
            var segs = scName.split(/[与·的\s]+/).map(文).filter(function (x) { return x.length >= 3; });
            hit = segs.some(function (seg) { return after.indexOf(seg) >= 0; });
          }
          if (hit) return { kind: 'move', scene: destSc };
        }
      }
    }
    /* 2. 自然口语触发可判定热点（自动选用该热点的推荐技能，免除手选技能栏） */
    var hz = 匹配目标吸附(t, scene, pack);
    if (hz && !hz.impossible) {
      var labelHit = 文(hz.label) && t.indexOf(文(hz.label)) >= 0;
      var nonLocationKws = (hz.keywords || []).map(文).filter(function (k) {
        if (k.length < 2) return false;
        var idx = t.indexOf(k);
        if (idx < 0) return false;
        var afterKw = t.slice(idx + k.length, idx + k.length + 6);
        if (/^(?:旁|边|后|前|底|上)?(?:面的|边的)?人/.test(afterKw) && !/[人他她谁]/.test(文(hz.label))) return false;
        return true;
      });
      if (labelHit || nonLocationKws.length > 0) {
        var isSocial = /^(?:talk|persuade|intimidate|charm|deceive|negotiate|话术|交涉|说服|威吓|社交)$/i.test(文(hz.skill));
        var actionVerb = /(?:查|看|翻|摸|闻|听|撬|拆|找|搜|验|修|推|开|拿|抢|打|躲|潜|攀|读|辨|套|问|试探|打听|盘问|观察|端详|检查|仔细|凑近|贴近|蹲下|伸手|动手|掀|拉|拔|敲|试|询问|追问|细看|聆听|辨认|拾起|捡起|打开|检视|搜查|查阅)/.test(t);
        if (labelHit || isSocial || actionVerb) {
          return { kind: 'hotzone', hotzone: hz };
        }
      }
    }
    return null;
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
        else if ((ef.op === 'unlock_clue' || ef.op === 'pollute_clue') && ef.target) refs.push({ where: w, kind: 'clue', id: ef.target, set: function (v) { ef.target = v; } });
        else if (ef.op === 'move_scene' && ef.target) refs.push({ where: w, kind: 'scene', id: ef.target, set: function (v) { ef.target = v; } });
        else if (ef.op === 'switch_phase' && ef.threat_id) refs.push({ where: w, kind: 'threat', id: ef.threat_id, set: function (v) { ef.threat_id = v; } });
        else if (ef.op === 'enqueue_followup' && ef.skill) refs.push({ where: w, kind: 'skill', id: ef.skill, set: function (v) { ef.skill = v; } });
      });
    }

    (p.场景 || []).forEach(function (sc, si) {
      if (!sc) return;
      (sc.exits || []).forEach(function (ex, ei) {
        if (typeof ex === 'string' && 文(ex)) {
          refs.push({ where: '场景[' + si + '].exits[' + ei + ']', kind: 'scene', id: 文(ex), set: function (v) { sc.exits[ei] = v; } });
        } else if (ex && ex.target) {
          refs.push({ where: '场景[' + si + '].exits[' + ei + ']', kind: 'scene', id: 文(ex.target), set: function (v) { ex.target = v; } });
        }
      });
      扫效果(sc.on_enter, '场景[' + si + '](' + (sc.name || sc.id) + ')');
      (sc.hotzones || []).forEach(function (hz, hi) {
        if (!hz) return;
        var hw = '场景[' + si + '].热点[' + hi + '](' + (hz.label || hz.id) + ')';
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
      扫效果(it && it.effects, '道具[' + idx + ']');
    });
    (p.时钟 || []).forEach(function (ck, idx) { 扫效果(ck && ck.on_full, '时钟[' + idx + ']'); });
    (p.牌堆 || []).forEach(function (dk, idx) {
      (dk && dk.cards || []).forEach(function (c, ci) { 扫效果(c && c.effects, '牌堆[' + idx + '].牌[' + ci + ']'); });
    });
    (p.威胁 || []).forEach(function (th, idx) {
      if (!th) return;
      if (th.resist_skill) refs.push({ where: '威胁[' + idx + '].resist_skill', kind: 'skill', id: th.resist_skill, set: function (v) { th.resist_skill = v; } });
      (th.intents || []).forEach(function (it, ii) { 扫效果(it && it.effects, '威胁[' + idx + '].意图[' + ii + ']'); });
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
      deck: ids(p.牌堆)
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
      var vMod = skillVal + attrVal + 数(hz.mod, 0);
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
    var dc = 数(hz.dc, 10);
    var bonus = skillVal + modFromAttr + (skillVal === 0 && !skillDef.attr_mod_derived ? attrVal : 0) + 数(hz.mod, 0);
    var minRoll = dc - bonus;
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
      encounter: firstThreat ? { threat_id: firstThreat.id, hp_cur: 整数(firstThreat.hp_tiers, 3), hp_max: 整数(firstThreat.hp_tiers, 3), turn: 2, intent_idx: 1 } : null
    };
    var nextPeak = 深(initState);
    var firstResKey = Object.keys(initResources)[0];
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
    }, p.id || p.框架 || 'trpg');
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
    function 查剧透文本(label, text) {
      var body = 文(text);
      if (!body) return;
      for (var ti = 0; ti < truthChecks.length; ti++) {
        if (body.indexOf(truthChecks[ti].frag) >= 0) {
          红(5, '剧透红线：「' + label + '」泄漏了线索「' + truthChecks[ti].title + '」真相片段「' + truthChecks[ti].frag + '」');
          break;
        }
      }
    }
    (entries || []).forEach(function (en) {
      var enBody = en ? (en.body != null ? en.body : (typeof en.content === 'string' ? en.content : '')) : '';
      查剧透文本('设定库·' + (en && (en.title || en.short) || '未命名'), enBody);
    });
    查剧透文本('跑团开场白', p.开场白);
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
    自动匹配行动: 自动匹配行动,
    检定错配预检: 检定错配预检,
    查孤儿引用: 查孤儿引用,
    重映射引用: 重映射引用,
    估算热区胜率: 估算热区胜率,
    校验全部: 校验全部
  };

  try { if (根) 根.跑团内核 = API; } catch (e) {}
  try { if (typeof module !== 'undefined' && module && module.exports) module.exports = API; } catch (e) {}
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
