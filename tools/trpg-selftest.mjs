/* ============================================================
   tools/trpg-selftest.mjs · 跑团板块全链路自检（内核/投影/前端VM/门禁/导出）
   ============================================================ */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

await import('../prototype/战斗模组判据.js');
await import('../prototype/卡schema.js');
await import('../prototype/跑团判据.js');
await import('../prototype/跑团内核.js');
await import('../prototype/跑团规则库.js');
await import('../prototype/跑团进卡.js');

const 跑团判据 = globalThis.跑团判据;
const 跑团内核 = globalThis.跑团内核;
const 跑团规则库 = globalThis.跑团规则库;
const 跑团进卡 = globalThis.跑团进卡;
const { 编总页 } = await import('../tools/出总页.mjs');

function makeRng(seq) {
  let i = 0;
  return () => {
    const v = seq[i % seq.length];
    i++;
    return v;
  };
}

function listZipEntries(zipBuf) {
  const buf = Buffer.isBuffer(zipBuf) ? zipBuf : Buffer.from(zipBuf);
  const names = [];
  for (let i = 0; i <= buf.length - 46; i++) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x01 && buf[i + 3] === 0x02) {
      const nameLen = buf.readUInt16LE(i + 28);
      const extraLen = buf.readUInt16LE(i + 30);
      const commentLen = buf.readUInt16LE(i + 32);
      const name = buf.subarray(i + 46, i + 46 + nameLen).toString('utf8');
      names.push(name);
      i += 45 + nameLen + extraLen + commentLen;
    }
  }
  return names;
}

function readZipEntryText(zipBuf, targetName) {
  const buf = Buffer.isBuffer(zipBuf) ? zipBuf : Buffer.from(zipBuf);
  for (let i = 0; i <= buf.length - 46; i++) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x01 && buf[i + 3] === 0x02) {
      const compMethod = buf.readUInt16LE(i + 10);
      const compSize = buf.readUInt32LE(i + 20);
      const nameLen = buf.readUInt16LE(i + 28);
      const extraLen = buf.readUInt16LE(i + 30);
      const commentLen = buf.readUInt16LE(i + 32);
      const localOff = buf.readUInt32LE(i + 42);
      const name = buf.subarray(i + 46, i + 46 + nameLen).toString('utf8');
      if (name === targetName) {
        const lNameLen = buf.readUInt16LE(localOff + 26);
        const lExtraLen = buf.readUInt16LE(localOff + 28);
        const dataStart = localOff + 30 + lNameLen + lExtraLen;
        const raw = buf.subarray(dataStart, dataStart + compSize);
        if (compMethod === 0) return raw.toString('utf8');
        if (compMethod === 8) return zlib.inflateRawSync(raw).toString('utf8');
        throw new Error(`Unsupported ZIP compression ${compMethod} for ${targetName}`);
      }
      i += 45 + nameLen + extraLen + commentLen;
    }
  }
  return null;
}

let passed = 0;
function check(name, fn) {
  const r = fn();
  if (r && typeof r.then === 'function') {
    throw new Error(`Use checkAsync for async test: ${name}`);
  }
  passed++;
  console.log(`  [PASS] ${name}`);
}
async function checkAsync(name, fn) {
  await fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== 1. DiceKernel (6 Modes) & Deck ===');
check('ndm_sum 1d20 advantage kh1 & 4dF', () => {
  const adv = 跑团内核.掷骰({ mode: 'ndm_sum', count: 1, sides: 20 }, { advantage: true, flat_mod: 3, rng: makeRng([0.1, 0.95]) });
  assert.equal(adv.rolls.length, 2);
  assert.equal(adv.kept[0], 20);
  assert.equal(adv.total, 23);
  const fudge = 跑团内核.掷骰({ mode: 'ndm_sum', count: 4, sides: 3, fudge: true }, { flat_mod: 2, rng: makeRng([0.0, 0.5, 0.9, 0.9]) });
  assert.deepEqual(fudge.rolls, [-1, 0, 1, 1]);
  assert.equal(fudge.total, 3);
});

check('d100_tier bonus/penalty & 00+0=100', () => {
  const r100 = 跑团内核.掷骰({ mode: 'd100_tier' }, { rng: makeRng([0.0, 0.0]) });
  assert.equal(r100.total, 100);
  const rBonus = 跑团内核.掷骰({ mode: 'd100_tier', bonus_dice: 1 }, { rng: makeRng([0.8, 0.1, 0.35]) });
  assert.deepEqual(rBonus.tensRolls, [80, 10]);
  assert.equal(rBonus.total, 13);
  const rPenalty = 跑团内核.掷骰({ mode: 'd100_tier', penalty_dice: 1 }, { rng: makeRng([0.2, 0.7, 0.55]) });
  assert.equal(rPenalty.total, 75);
});

check('pool_count Shadowrun glitch & VtM V5 messy/danger', () => {
  const sr = 跑团内核.掷骰(
    { mode: 'pool_count', pool_size: 4, sides: 6, hit_gte: 5, glitch_rule: 'half_ones' },
    { rng: makeRng([0.0, 0.0, 0.0, 0.4]) }
  );
  assert.equal(sr.hits, 0);
  assert.equal(sr.glitch, true);
  assert.equal(sr.critGlitch, true);

  const vtm = 跑团内核.掷骰(
    { mode: 'pool_count', pool_size: 4, sides: 10, hit_gte: 6, danger_dice: 2, danger_crit_face: 10, danger_fail_face: 1, target_hits: 1 },
    { rng: makeRng([0.7, 0.7, 0.95, 0.0]) }
  );
  assert.equal(vtm.hits, 3);
  assert.equal(vtm.messyCrit, true);
  assert.equal(vtm.dangerFail, true);
});

check('pool_highest BitD 0d->2d6kl1 & doubleSix', () => {
  const zero = 跑团内核.掷骰({ mode: 'pool_highest', pool_size: 0, sides: 6 }, { rng: makeRng([0.99, 0.1]) });
  assert.equal(zero.zeroPenalty, true);
  assert.equal(zero.total, 1);
  const dbl6 = 跑团内核.掷骰({ mode: 'pool_highest', pool_size: 3, sides: 6 }, { rng: makeRng([0.99, 0.3, 0.99]) });
  assert.equal(dbl6.doubleSix, true);
  assert.equal(dbl6.total, 6);
});

check('vs_challenge_dice Ironsworn & match_twist', () => {
  const iso = 跑团内核.掷骰({ mode: 'vs_challenge_dice', mod: 3 }, { rng: makeRng([0.9, 0.35, 0.35]) });
  assert.equal(iso.score, 9);
  assert.equal(iso.total, 2);
  assert.equal(iso.matchTwist, true);
});

check('usage_die degradation & depletion + Deck draw/reshuffle/inject', () => {
  const ud1 = 跑团内核.掷骰({ mode: 'usage_die', chain: ['d6', 'd4'], current: 'd6', degrade_lte: 2 }, { rng: makeRng([0.1]) });
  assert.equal(ud1.degraded, true);
  assert.equal(ud1.nextDie, 'd4');
  const ud2 = 跑团内核.掷骰({ mode: 'usage_die', chain: ['d6', 'd4'], current: 'd4', degrade_lte: 2 }, { rng: makeRng([0.0]) });
  assert.equal(ud2.depleted, true);

  const deckDef = { id: 'd1', cards: [{ id: 'c1' }, { id: 'c2' }] };
  const st = 跑团内核.初始化牌堆态(deckDef, makeRng([0.2, 0.8]));
  const d1 = 跑团内核.抽牌(st, deckDef, 2, makeRng([0.4]));
  assert.equal(d1.drawn.length, 2);
  const d2 = 跑团内核.抽牌(d1.nextDeckState, deckDef, 1, makeRng([0.4]));
  assert.equal(d2.reshuffled, true);
  const injected = 跑团内核.塞牌(d2.nextDeckState, 'c_boss', true);
  assert.equal(injected.draw[0], 'c_boss');
});

console.log('=== 2. Resolver (4 Comparators, CoC Single Reduction) & Intervention (4 Ops) ===');
check('gte_dc PF2e +/-10 & Nat20/Nat1 shift', () => {
  const pfRules = { comparator: 'gte_dc', crit_margin: 10, nat20_shift: 1, nat1_shift: 1 };
  const r20 = 跑团内核.判定({ mode: 'ndm_sum', sides: 20, kept: [20], total: 22 }, { target: 25 }, pfRules);
  assert.equal(r20.degree, 'partial');
  assert.equal(跑团内核.判定({ mode: 'ndm_sum', sides: 20, kept: [15], total: 30 }, { target: 20 }, pfRules).degree, 'crit_success');
  assert.equal(跑团内核.判定({ mode: 'ndm_sum', sides: 20, kept: [1], total: 2 }, { target: 5 }, pfRules).degree, 'crit_failure');
});

check('lte_target CoC 7e single reduction: hard/extreme & true baseSkill fumbleMin', () => {
  const cocRules = { comparator: 'lte_target', hard_ratio: 0.5, extreme_ratio: 0.2, crit_max: 1, fumble_threshold: 50, fumble_min_high: 100, fumble_min_low: 96 };
  // Skill 60 on HARD: fumbleMin must stay 100 (NOT 96!), extreme stays 12, hard=30, roll 45 fails hard
  assert.equal(跑团内核.判定({ total: 96 }, { target: 60, difficulty: 'hard' }, cocRules).degree, 'failure');
  assert.equal(跑团内核.判定({ total: 100 }, { target: 60, difficulty: 'hard' }, cocRules).degree, 'crit_failure');
  assert.equal(跑团内核.判定({ total: 10 }, { target: 60, difficulty: 'hard' }, cocRules).subTier, 'extreme');
  assert.equal(跑团内核.判定({ total: 30 }, { target: 60, difficulty: 'hard' }, cocRules).degree, 'success');
  assert.equal(跑团内核.判定({ total: 45 }, { target: 60, difficulty: 'hard' }, cocRules).degree, 'failure');
  // Skill 40 on regular: fumbleMin is 96
  assert.equal(跑团内核.判定({ total: 96 }, { target: 40, difficulty: 'regular' }, cocRules).degree, 'crit_failure');
});

check('opposed & band comparators', () => {
  assert.equal(跑团内核.判定({ total: 12 }, { oppTotal: 12 }, { comparator: 'opposed', tie_is_partial: true }).degree, 'partial');
  assert.equal(跑团内核.判定({ total: 18 }, { oppTotal: 10 }, { comparator: 'opposed', crit_margin: 5 }).degree, 'crit_success');
  const pbtaBands = [{ min: 12, degree: 'crit_success' }, { min: 10, max: 11, degree: 'success' }, { min: 7, max: 9, degree: 'partial' }, { max: 6, degree: 'failure' }];
  assert.equal(跑团内核.判定({ total: 8 }, {}, { comparator: 'band', bands: pbtaBands }).degree, 'partial');
  assert.equal(跑团内核.判定({ total: 12 }, {}, { comparator: 'band', bands: pbtaBands }).degree, 'crit_success');
});

check('all 4 InterventionWindow ops: Chinese labels, allow_boost_on_fumble, BitD crit_success no flashback', () => {
  const pack = 跑团规则库.取框架('coc7e');
  const st = { resources: { luck: { cur: 50, max: 99 }, leverage: { cur: 3, max: 5 }, stress: { cur: 2, max: 9 } } };
  const failRes = 跑团内核.判定({ mode: 'd100_tier', rolls: [64], total: 64 }, { target: 60, difficulty: 'regular' }, pack.规则, pack.规则.degree_labels);
  const avail = 跑团内核.可用干涉(st, pack, failRes);
  const boostOp = avail.find((x) => x.op === 'spend_to_boost');
  assert.ok(boostOp && boostOp.label.includes('幸运') && !boostOp.label.includes('luck'), 'Chinese resource label used');

  const boosted = 跑团内核.执行干涉(st, pack, failRes, 'spend_to_boost', {});
  assert.equal(boosted.ok, true);
  assert.equal(boosted.state.resources.luck.cur, 46);
  assert.equal(boosted.resolution.degree, 'success');

  // allow_boost_on_fumble: false rejects; true actually unlocks spend_to_boost
  const fumbleRes = 跑团内核.判定({ mode: 'd100_tier', rolls: [100], total: 100 }, { target: 60 }, pack.规则);
  assert.equal(跑团内核.可用干涉(st, pack, fumbleRes).some((x) => x.op === 'spend_to_boost'), false);
  const packAllowFumble = JSON.parse(JSON.stringify(pack));
  packAllowFumble.规则.intervention.allow_boost_on_fumble = true;
  assert.equal(跑团内核.可用干涉(st, packAllowFumble, fumbleRes).some((x) => x.op === 'spend_to_boost'), true);

  // BitD double-6 crit_success must NOT offer flashback_setup
  const bitdPack = 跑团规则库.取框架('bitd_horror');
  const bitdCrit = 跑团内核.判定({ mode: 'pool_highest', rolls: [6, 6], total: 6, doubleSix: true }, {}, bitdPack.规则);
  assert.equal(bitdCrit.degree, 'crit_success');
  assert.equal(跑团内核.可用干涉(st, bitdPack, bitdCrit).some((x) => x.op === 'flashback_setup'), false);

  const bitdFail = 跑团内核.判定({ mode: 'pool_highest', rolls: [2, 1], total: 2, doubleSix: false }, {}, bitdPack.规则);
  const bitdOps = 跑团内核.可用干涉(st, bitdPack, bitdFail);
  assert.ok(bitdOps.some((x) => x.op === 'flashback_setup' && x.label.includes('增加') && x.label.includes('压力')));
  const fb = 跑团内核.执行干涉(st, bitdPack, bitdFail, 'flashback_setup', { rng: makeRng([0.95, 0.95]) });
  assert.equal(fb.ok, true);
  assert.equal(fb.state.resources.stress.cur, 4);
});

console.log('=== 3. All 12 EffectAtoms, Clock Fired Guard, Flashlight Sync & 11 Ruleset Fixtures ===');
check('All 12 EffectAtoms + clocks_fired non-refire + BitD flashlight sync + encounter preserve', () => {
  const pack = 跑团规则库.取框架('bitd_horror');
  pack.威胁.push({ id: 'th_test', name: '检票黑影', hp_tiers: 3, resist_skill: 'resolve', intents: [{ telegraph: '抬起锈蚀检票钳', effects: [{ op: 'mod_resource', target: 'stress', delta: 1 }] }] });
  pack.标签.push({ id: 't_b', name: '状态B', exclusiveGroup: 'grp1', priority: 2, duration: 2, aura_text: '神色凝重' });
  pack.标签.push({ id: 't_a', name: '状态A', exclusiveGroup: 'grp1', priority: 1, duration: 2, aura_text: '轻度焦躁' });
  let st = {
    scene: 's_gate', phase: 'explore',
    resources: { stress: { cur: 1, max: 9 }, flashlight: { mode: 'usage_die', die: 'd8', cur: 1, max: 1 } },
    tags: [{ id: 't_a', rem: 2 }],
    items: { flashlight_item: { mode: 'usage_die', die: 'd8', charges: 1 } },
    clocks: { clk_gaze: 3 }, clocks_fired: {}, decks: {}, clues: {}, flags: {}
  };
  const out = 跑团内核.执行效果(st, pack, [
    { op: 'mod_resource', target: 'stress', delta: 1 },
    { op: 'tick_clock', target: 'clk_gaze', delta: 1 }, // hits 4/4 -> fires on_full (+2 stress -> 4)
    { op: 'add_tag', target: 't_b' },
    { op: 'draw_deck', target: 'deck_station', count: 1 },
    { op: 'grant_item', target: 'flashlight_item' },
    { op: 'consume_item', target: 'flashlight_item' }, // rng=0.05 -> degrades d8->d6 AND syncs resources.flashlight
    { op: 'unlock_clue', target: 'cl_notice', tier: 'surface' },
    { op: 'pollute_clue', target: 'cl_graffiti' },
    { op: 'move_scene', target: 's_hall' },
    { op: 'switch_phase', phase: 'encounter', threat_id: 'th_test' },
    { op: 'set_flag', target: 'seen_door', value: true },
    { op: 'enqueue_followup', id: 'f1', skill: 'resolve', reason: '余波之一' },
    { op: 'enqueue_followup', id: 'f2', skill: 'resolve', reason: '余波之二' },
    { op: 'enqueue_followup', id: 'f3', skill: 'resolve', reason: '余波之三' },
    { op: 'enqueue_followup', id: 'f4', skill: 'resolve', reason: '超出上限' },
    { op: 'emit_contract', text: '走廊尽头传来一阵扣门声' }
  ], { rng: makeRng([0.05]) });
  st = out.nextState;
  assert.equal(st.clocks.clk_gaze, 4);
  assert.equal(st.clocks_fired.clk_gaze, true);
  assert.equal(st.items.flashlight_item.die, 'd6');
  assert.equal(st.resources.flashlight.die, 'd6', 'BitD flashlight resource synced with item');
  assert.equal(st.clues.cl_notice.state, 'surface');
  assert.equal(st.clues.cl_graffiti.state, 'polluted');
  assert.equal(st.scene, 's_hall');
  assert.equal(st.phase, 'encounter');
  assert.equal(st.encounter.hp_cur, 3);
  assert.equal(out.followups.length, 3);

  // Clock on_full MUST NOT refire on subsequent tick when already full
  const stressBefore = st.resources.stress.cur;
  const stTickAgain = 跑团内核.执行效果(st, pack, [{ op: 'tick_clock', target: 'clk_gaze', delta: 1 }], {}).nextState;
  assert.equal(stTickAgain.resources.stress.cur, stressBefore, 'clock on_full does not refire');

  // Re-entering same encounter does NOT reset hp_cur or intent_idx
  st.encounter.hp_cur = 1;
  st.encounter.intent_idx = 1;
  const stReEnter = 跑团内核.执行效果(st, pack, [{ op: 'switch_phase', phase: 'encounter', threat_id: 'th_test' }], {}).nextState;
  assert.equal(stReEnter.encounter.hp_cur, 1);
  assert.equal(stReEnter.encounter.intent_idx, 1);

  // remove_tag works + depth=1 followup blocks nested enqueue_followup
  const stRm = 跑团内核.执行效果(st, pack, [{ op: 'remove_tag', target: 't_b' }, { op: 'enqueue_followup', id: 'nested', skill: 'resolve' }], { isFollowup: true });
  assert.equal(stRm.nextState.tags.some((t) => t.id === 't_b'), false);
  assert.equal(stRm.followups.length, 0);
});

check('11 TRPG ruleset fixtures resolve cleanly under Layer 0 Kernel', () => {
  const specs = [
    ['CoC 7e', { mode: 'd100_tier' }, { target: 65, difficulty: 'regular' }, { comparator: 'lte_target' }, [0.2, 0.4]],
    ['D&D 5e', { mode: 'ndm_sum', count: 1, sides: 20 }, { target: 15 }, { comparator: 'gte_dc' }, [0.9]],
    ['PF2e', { mode: 'ndm_sum', count: 1, sides: 20 }, { target: 15 }, { comparator: 'gte_dc', crit_margin: 10, nat20_shift: 1, nat1_shift: 1 }, [0.95]],
    ['Shadowrun 5e', { mode: 'pool_count', pool_size: 6, sides: 6, hit_gte: 5, explode_gte: 6, glitch_rule: 'half_ones' }, { target: 2 }, { comparator: 'gte_dc' }, [0.85, 0.5, 0.85, 0.4, 0.3, 0.2]],
    ['GURPS 3d6', { mode: 'ndm_sum', count: 3, sides: 6 }, { target: 12 }, { comparator: 'lte_target', hard_ratio: 0.7, extreme_ratio: 0.4, crit_max: 4, fumble_threshold: 16, fumble_min_high: 18, fumble_min_low: 17 }, [0.2, 0.2, 0.2]],
    ['BitD', { mode: 'pool_highest', pool_size: 2, sides: 6 }, {}, { comparator: 'band', bands: [{ require_double_six: true, degree: 'crit_success' }, { min: 6, degree: 'success' }, { min: 4, max: 5, degree: 'partial' }, { max: 3, degree: 'failure' }] }, [0.99, 0.99]],
    ['Ironsworn', { mode: 'vs_challenge_dice', mod: 2 }, {}, { comparator: 'band', bands: [{ min: 2, degree: 'success' }, { min: 1, max: 1, degree: 'partial' }, { max: 0, degree: 'failure' }] }, [0.8, 0.2, 0.2]],
    ['VtM V5', { mode: 'pool_count', pool_size: 5, sides: 10, hit_gte: 6, danger_dice: 2, target_hits: 2 }, { target: 2 }, { comparator: 'gte_dc' }, [0.7, 0.7, 0.7, 0.95, 0.3]],
    ['Insane', { mode: 'ndm_sum', count: 2, sides: 6 }, { target: 7 }, { comparator: 'gte_dc' }, [0.6, 0.6]],
    ['Fate Core', { mode: 'ndm_sum', count: 4, sides: 3, fudge: true }, { oppTotal: 1 }, { comparator: 'opposed' }, [0.9, 0.9, 0.5, 0.5]],
    ['无限流规则怪谈', { mode: 'usage_die', chain: ['d10', 'd8', 'd6', 'd4'], current: 'd8', degrade_lte: 2 }, { target: 3 }, { comparator: 'gte_dc' }, [0.6]]
  ];
  specs.forEach(([label, rSpec, tSpec, compSpec, seq]) => {
    const roll = 跑团内核.掷骰(rSpec, { rng: makeRng(seq) });
    const res = 跑团内核.判定(roll, tSpec, compSpec);
    assert.ok(跑团内核.DEGREES.includes(res.degree), `${label} returned valid degree`);
  });
});

console.log('=== 4. Minimal Diff, Peak <1500B, PC Projection, Clock Idempotency, Branch Rollback & Tag Decay ===');
check('All 4 frameworks peak mid-game _trpg_ckpt with minimal-diff stagedDelta stay < 1500B + PC projected', () => {
  ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery'].forEach((fw) => {
    const pack = 跑团规则库.取框架(fw, { 含示例: true });
    const res = 跑团内核.校验全部(pack, 跑团进卡.计划(pack).entries, { strictExport: true });
    assert.equal(res.redCount, 0, `${fw} passes all 6 strictExport gates: ${JSON.stringify(res.issues)}`);
    assert.ok(res.ckptBytes < 跑团内核.CKPT_MAX_BYTES, `${fw} peak ckptBytes (${res.ckptBytes}) < 1500`);

    const pr = pack.建角.presets[0];
    const st = { pc: { id: pr.id, name: pr.name, role: pr.role }, scene: pack.场景[0].id, resources: {}, tags: [] };
    const c = 跑团内核.生成契约(st, pack, { resolution: null, hints: [] }, '观察四周');
    assert.ok(c.契约_现状.includes(pr.name), `${fw} projects pc.name into 契约_现状`);
    跑团内核.TRPG_VARS.slice(0, 6).forEach((k) => {
      assert.equal(/[0-9０-９]/.test(c[k]), false, `${fw} ${k} has zero Arabic digits`);
    });
  });
});

check('折叠状态: real bitd_horror clock idempotency, branch rollback, tag.rem turn decay, opening reset', () => {
  const pack = 跑团规则库.取框架('bitd_horror', { 含示例: true });
  const baseSt = {
    pc: { id: 'p1', name: '林疏', role: '值班员' },
    scene: 's_gate', phase: 'explore',
    resources: { stress: { cur: 1, max: 9 } },
    clocks: { clk_gaze: 1 }, clocks_fired: {},
    tags: [{ id: 'in_dark', rem: 2 }], decks: {}, items: {}, clues: {}, flags: {}
  };
  const nextSt = JSON.parse(JSON.stringify(baseSt));
  nextSt.resources.stress.cur = 2;
  const diff = 跑团内核.计算状态差分(baseSt, nextSt);
  assert.equal(Object.prototype.hasOwnProperty.call(diff, 'nextState'), false, 'diff does not copy whole nextState');

  // Stop protection: parentAid === curAid keeps stagedDelta unmerged and does not decrement tag.rem
  const stopFold = 跑团内核.折叠状态({
    curAid: 'a1', curOpenId: 'opA',
    msgCkpt: { state: baseSt, baseAid: 'a1', evtAid: 'a1', openId: 'opA', stagedDelta: { parentAid: 'a1', patch: diff } },
    msgText: '@@EVT 时钟|clk_gaze|1@@', pack
  });
  assert.equal(stopFold.ckpt.state.resources.stress.cur, 1);
  assert.equal(stopFold.ckpt.state.clocks.clk_gaze, 1);
  assert.equal(stopFold.ckpt.state.tags[0].rem, 2);
  assert.ok(stopFold.ckpt.stagedDelta);

  // Advance to a2: merges diff + newly gained duration:1 tag MUST survive with rem:1, while pre-existing tag decrements 2->1!
  const nextStWithNewTag = JSON.parse(JSON.stringify(nextSt));
  nextStWithNewTag.tags = [{ id: 'in_dark', rem: 2 }, { id: 'new_flash', rem: 1 }];
  const diffWithTag = 跑团内核.计算状态差分(baseSt, nextStWithNewTag);
  const a2Fold = 跑团内核.折叠状态({
    curAid: 'a2', curOpenId: 'opA',
    msgCkpt: { state: baseSt, baseAid: 'a1', evtAid: 'a1', openId: 'opA', stagedDelta: { parentAid: 'a1', patch: diffWithTag } },
    msgText: '站台灯闪。\n@@EVT 时钟|clk_gaze|1@@', pack
  });
  assert.equal(a2Fold.ckpt.state.resources.stress.cur, 2);
  assert.equal(a2Fold.ckpt.state.clocks.clk_gaze, 2);
  const inDarkA2 = a2Fold.ckpt.state.tags.find((t) => t.id === 'in_dark');
  const newFlashA2 = a2Fold.ckpt.state.tags.find((t) => t.id === 'new_flash');
  assert.equal(inDarkA2 && inDarkA2.rem, 1, 'pre-existing tag decrements 2->1');
  assert.equal(newFlashA2 && newFlashA2.rem, 1, 'newly added duration:1 tag survives first turn');

  // Re-running on same a2: clock idempotent (stays 2), tags stay intact
  const a2Again = 跑团内核.折叠状态({
    curAid: 'a2', curOpenId: 'opA',
    liveCkpt: a2Fold.ckpt, msgCkpt: a2Fold.ckpt,
    msgText: '站台灯闪。\n@@EVT 时钟|clk_gaze|1@@', pack
  });
  assert.equal(a2Again.ckpt.state.clocks.clk_gaze, 2);
  assert.equal(a2Again.ckpt.state.tags.length, 2);

  // Advance to a3: both rem=1 tags now expire and are removed!
  const a3Fold = 跑团内核.折叠状态({
    curAid: 'a3', curOpenId: 'opA',
    msgCkpt: a2Fold.ckpt, msgText: '灯管恢复。', pack
  });
  assert.equal(a3Fold.ckpt.state.tags.length, 0, 'expired tags removed on next turn');

  // v:2 lossless compact roundtrip check (full late-game state)
  const v2Raw = {
    state: {
      pc: { id: 'p1', name: '林疏', role: '值班员' }, scene: 's_hall', phase: 'encounter',
      attrs: { study: 2 }, skills: { study: 2 },
      resources: { stress: { cur: 4, max: 9 }, flashlight: { mode: 'usage_die', die: 'd6', cur: 1, max: 1 } },
      clocks: { clk_gaze: 4 }, clocks_fired: { clk_gaze: true },
      tags: [{ id: 'in_dark', rem: 2 }], decks: { deck_station: { draw: ['c_bell'], discard: ['c_shoe'] } },
      items: { flashlight_item: { mode: 'usage_die', die: 'd6', charges: 1 } },
      clues: { cl_notice: { state: 'truth', polluted: false }, cl_graffiti: { state: 'polluted', polluted: true } },
      flags: { has_real_ticket: true },
      encounter: { threat_id: 'th_1', hp_cur: 2, hp_max: 3, turn: 2, intent_idx: 1 },
      followup_queue: []
    },
    baseAid: 'a2', evtAid: 'a2', openId: 'opA', stagedDelta: null
  };
  const v2Enc = 跑团内核.编码检查点(v2Raw, 'salt_v2', pack);
  assert.ok(Buffer.byteLength(v2Enc, 'utf8') < 跑团内核.CKPT_MAX_BYTES, 'v:3 full late-game ckpt < 1500B');
  assert.ok(v2Enc.startsWith('ektrpg3.'), 'Encoded checkpoint uses ektrpg3. prefix');
  const v2Dec = 跑团内核.解码检查点(v2Enc, 'salt_v2', pack);
  assert.equal(v2Dec.v, 3);
  assert.equal(v2Dec.state.clues.cl_notice.state, 'truth');
  assert.equal(v2Dec.state.clues.cl_graffiti.polluted, true);
  assert.equal(v2Dec.state.clocks_fired.clk_gaze, true);
  assert.equal(v2Dec.state.encounter.turn, 2);
  assert.equal(v2Dec.state.resources.flashlight.die, 'd6');

  // Backward compatibility: genuine ektrpg1. (v:2) payload decodes cleanly
  const legacyObj = {
    v: 2,
    s: { p: ['p1', '旧档角色', '旅人'], s: 's_gate', r: { stress: [2, 9] }, c: { clk_gaze: 1 }, l: { cl_notice: 's' } },
    b: 'a1', e: 'a1'
  };
  const legacyBytes = Buffer.from(JSON.stringify(legacyObj), 'utf8');
  const legacyKey = Buffer.from('legacy_salt', 'utf8');
  const legacyXor = Buffer.alloc(legacyBytes.length);
  for (let li = 0; li < legacyBytes.length; li++) legacyXor[li] = legacyBytes[li] ^ legacyKey[li % legacyKey.length];
  const legacyCkpt = 'ektrpg1.' + legacyXor.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const legDec = 跑团内核.解码检查点(legacyCkpt, 'legacy_salt', pack);
  assert.equal(legDec.v, 2);
  assert.equal(legDec.state.scene, 's_gate');
  assert.equal(legDec.state.resources.stress.cur, 2);

  // Branch rollback: user deletes a3 & a2 back to a1 -> restores baseSt from a1 msgCkpt!
  const rolledBack = 跑团内核.折叠状态({
    curAid: 'a1', curOpenId: 'opA',
    liveCkpt: a3Fold.ckpt,
    msgCkpt: { state: baseSt, baseAid: 'a1', evtAid: 'a1', openId: 'opA', stagedDelta: null },
    msgText: '开场。', pack
  });
  assert.equal(rolledBack.ckpt.state.clocks.clk_gaze, 1);
  assert.equal(rolledBack.ckpt.state.resources.stress.cur, 1);
  assert.equal(rolledBack.ckpt.state.tags[0].rem, 2);

  // Opening-switch reset
  const resetOut = 跑团内核.折叠状态({
    isOpeningOnly: true, curAid: 'open-2', curOpenId: 'opB',
    liveCkpt: { state: baseSt, baseAid: 'open-1', evtAid: 'open-1', openId: 'opA', stagedDelta: null }
  });
  assert.equal(resetOut.openingReset, true);
});

console.log('=== 5. ENGINE.projectEntryCore Real Projection Check (P0-1 Guard) ===');
check('ENGINE.projectEntryCore projects 跑团·守密人演法 as always & 跑团·本轮演出契约 as live agent_tool/normal/ejs', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'prototype', 'engine.js'), 'utf8');
  const sb = {};
  vm.createContext(sb);
  vm.runInContext(engineSrc, sb, { filename: 'engine.js' });
  assert.equal(typeof sb.projectEntryCore, 'function', 'ENGINE projectEntryCore loaded cleanly');

  const pack = 跑团规则库.取框架('coc7e', { 含示例: true });
  const plan = 跑团进卡.计划(pack, { 含公开场景词条: true });
  const ruleEntry = plan.entries.find((e) => e.title === '跑团·守密人演法');
  const contractEntry = plan.entries.find((e) => e.title === '跑团·本轮演出契约');
  const pRule = sb.projectEntryCore(ruleEntry);
  const pContract = sb.projectEntryCore(contractEntry);

  assert.equal(pRule.triggerMode, 'always');
  assert.equal(pRule.readStrategy, 'required');
  assert.equal(pRule.contentMode, 'plain_text');

  assert.equal(pContract.triggerMode, 'agent_tool');
  assert.equal(pContract.readStrategy, 'normal');
  assert.equal(pContract.contentMode, 'ejs');
  assert.ok(pContract.agentSelectionHint.length >= 10, 'EJS contract has non-empty agentSelectionHint');
  assert.equal(pContract.keywords.length, 0, 'EJS contract has empty keywords');
});

console.log('=== 6. VM Runtime Integration Test of frontend/总页/跑团页.js ===');
await checkAsync('跑团页.js VM test: user-msg Stop protection, no double @@EVT, retry fidelity, encounter victory & polarity isolation', async () => {
  const pack = 跑团规则库.取框架('bitd_horror', { 含示例: true });
  pack.威胁 = [{ id: 'th_guard', name: '站台检票影', hp_tiers: 2, resist_skill: 'resolve', intents: [{ telegraph: '举起生锈检票钳', effects: [{ op: 'mod_resource', target: 'stress', delta: 1 }] }] }];
  const runtimeSrc = fs.readFileSync(path.join(ROOT, 'prototype', 'data', '跑团运行时.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'frontend', '总页', '跑团页.js'), 'utf8');

  const elements = {};
  const makeEl = (id) => ({
    id, innerHTML: '', value: '', hidden: false, className: '', tagName: 'DIV',
    attrs: {}, listeners: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] || null; },
    appendChild(child) { if (child && child.id) elements[child.id] = child; return child; },
    insertBefore(child) { if (child && child.id) elements[child.id] = child; return child; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { delete elements[id]; },
    contains(node) { return node === this || (node && node._parent === this); }
  });
  elements.top = makeEl('top');
  elements.app = makeEl('app');
  elements.bar = makeEl('bar');
  elements.slot = makeEl('slot');

  const doc = {
    head: makeEl('head'),
    body: makeEl('body'),
    activeElement: null,
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => Object.assign(makeEl('tmp_' + tag), { tagName: tag.toUpperCase() })
  };

  let hostVars = {};
  let sentCalls = [];
  const hostApi = {
    context: { current: async () => ({ conversationId: 'conv_vm_1' }) },
    openings: { current: async () => ({ id: 'op_1' }), list: async () => ({ items: [{ id: 'op_1', title: '站台开场' }] }) },
    variables: {
      getState: async () => JSON.parse(JSON.stringify(hostVars)),
      merge: async (p) => { hostVars = Object.assign({}, hostVars, p); }
    }
  };
  const sendFn = async (txt) => { sentCalls.push({ txt, vars: JSON.parse(JSON.stringify(hostVars)) }); return false; }; // simulate Stop/network abort!

  const sandbox = {
    window: null, globalThis: null, document: doc, console, setTimeout, clearTimeout,
    Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Promise, Error, Uint8Array, Uint32Array,
    Buffer, TextEncoder, TextDecoder, crypto: globalThis.crypto,
    __TRPG_PACK: pack,
    __ElecKoiCardIdentity: { 作品id: 'vm-work' }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(runtimeSrc, sandbox);
  vm.runInNewContext(uiSrc, sandbox);

  const UI = sandbox.跑团前端;
  assert.ok(UI && sandbox.__TRPG_ACTIVE);

  // Initial sync on opening -> needs creation
  const openingMsg = { id: 'a0', 角: 'assistant', 文: '七号站台灯光发青。', 状态: 'complete', selectedOpeningId: 'op_1' };
  await UI.同步([openingMsg], hostApi, sendFn, () => { elements.slot.innerHTML = UI.槽HTML(); });
  assert.equal(UI.状态().creationOpen, true);

  // Focus guard test: when activeElement is inside modal input, 2s poll 同步() must NOT wipe modal innerHTML
  const fakeInput = { tagName: 'INPUT', _parent: elements['trpg-modal-root'] };
  doc.activeElement = fakeInput;
  elements['trpg-modal-root'].innerHTML = 'SENTINEL_UNTOUCHED';
  await UI.同步([openingMsg], hostApi, sendFn, () => {});
  assert.equal(elements['trpg-modal-root'].innerHTML, 'SENTINEL_UNTOUCHED', '2s sync preserves active input focus/IME');
  doc.activeElement = null;

  // Confirm creation -> initializes ckpt & writes 姓名 / 玩家角色说明
  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-cr-confirm]' ? {} : null } });
  assert.equal(UI.状态().creationOpen, false);
  assert.ok(hostVars._trpg_ckpt && Buffer.byteLength(hostVars._trpg_ckpt, 'utf8') < 1500);
  assert.equal(hostVars.玩家角色说明已确认, '1');

  // Advance to a1 with an @@EVT clock tick
  const a1Msg = { id: 'a1', 角: 'assistant', 文: '脚步逼近。\n@@EVT 时钟|clk_gaze|1@@', 状态: 'complete', 快照: { _trpg_ckpt: hostVars._trpg_ckpt } };
  await UI.同步([openingMsg, a1Msg], hostApi, sendFn, () => { elements.slot.innerHTML = UI.槽HTML(); });
  assert.equal(UI.状态().ckpt.state.clocks.clk_gaze, 1);

  // Trigger no_roll move hotzone: click stages pendingAction, confirm sends (sendFn returns false to simulate Stop -> stagedDelta preserved!)
  UI.点槽({ closest: (sel) => sel === '[data-trpg-hz]' ? { getAttribute: () => 'hz_go_hall' } : null });
  assert.equal(UI.有待发(), true, 'Hotzone click stages pendingAction');
  const longAction = '我贴着候车墙慢慢往前，留神走廊尽头有没有人在呼唤。若声音只是从通风井传来，我就举起提灯示意同行人站在原地等我。';
  UI.发(longAction);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(UI.状态().ckpt.stagedDelta, 'stagedDelta preserved after Stop');
  const firstContract = JSON.parse(JSON.stringify(sentCalls[0].vars));

  // Streaming / Stop state: user message u2 appears at tail (no a2 complete yet) -> sync MUST NOT swallow stagedDelta or double-replay a1's @@EVT!
  const u2Msg = { id: 'u2', 角: 'user', 文: '摸向熄灯候车廊', 状态: 'complete' };
  await UI.同步([openingMsg, a1Msg, u2Msg], hostApi, sendFn, () => { elements.slot.innerHTML = UI.槽HTML(); });
  assert.equal(UI.状态().ckpt.state.clocks.clk_gaze, 1, 'a1 @@EVT NOT double-replayed during user streaming/Stop');
  assert.ok(UI.状态().ckpt.stagedDelta, 'stagedDelta NOT swallowed when user msg is at tail');

  // Click Retry -> resends exact saved contract without mutating 契约_档 to fake success
  UI.点槽({ closest: (sel) => sel === '[data-trpg-retry]' ? {} : null });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sentCalls.length, 2);
  assert.ok(sentCalls[0].txt.includes(longAction));
  assert.equal(sentCalls[1].txt, sentCalls[0].txt, 'Retry sends the original full action');
  assert.equal(sentCalls[1].vars.契约_必写, firstContract.契约_必写, 'Retry preserves original 契约_必写 verbatim');
  assert.equal(UI.发('再做一项其他行动'), false, 'An unsent result cannot be overwritten by a new action');

  // Import an earlier checkpoint into a conversation which has a later, executable @@EVT.
  const imported = JSON.parse(JSON.stringify(UI.状态().ckpt));
  imported.state.clocks.clk_gaze = 0;
  imported.baseAid = imported.evtAid = imported.stagedDelta.parentAid = 'previous-conversation-a1';
  const originalTx = imported.stagedDelta.txId;
  const ckptSalt = (pack.id || pack.框架) + ':vm-work';
  const importedVars = { ...firstContract, _trpg_ckpt: sandbox.跑团内核.编码检查点(imported, ckptSalt, pack) };
  hostApi.messages = { list: async () => [openingMsg, a1Msg, u2Msg].map((m) => ({ id: m.id, role: m.角, content: m.文, status: m.状态 })) };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'frontend', '总页', '玩家存档.js'), 'utf8'), sandbox);
  const save = sandbox.玩家存档.创建({ api: hostApi, 宿主: {
    跑团读档: (id, variables, readMessages, writeSave) => UI.导入存档(hostApi, id, variables, readMessages, writeSave)
  } });
  const result = await save.应用({ 卡: { 作品id: 'vm-work' }, 变量: importedVars });
  assert.equal(result.好, true, result.原因);
  await UI.同步([openingMsg, a1Msg, u2Msg], hostApi, sendFn, () => {});
  const restored = UI.状态().ckpt;
  assert.equal(restored.state.clocks.clk_gaze, 0, 'A newer message snapshot and its EVT do not overwrite the imported state');
  assert.equal(restored.stagedDelta.parentAid, 'a1');
  assert.equal(restored.stagedDelta.txId, originalTx);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.stagedDelta.patch)), imported.stagedDelta.patch);

  UI.点槽({ closest: (sel) => sel === '[data-trpg-undo-staged]' ? {} : null });
  await new Promise((r) => setTimeout(r, 20));

  // Encounter UI renders encounter buttons when phase=encounter
  UI.状态().ckpt.state.phase = 'encounter';
  UI.状态().ckpt.state.encounter = { threat_id: 'th_guard', hp_cur: 2, hp_max: 2, turn: 1, intent_idx: 0 };
  const encSlotHtml = UI.槽HTML();
  assert.ok(encSlotHtml.includes('data-trpg-enc-act'), 'Encounter renders action button');
  assert.ok(encSlotHtml.includes('data-trpg-enc-escape'), 'Encounter renders escape button');
});

console.log('=== 7. Layer-1 Frameworks (x4) & 10 Deliberate Negative Break-Tests ===');
check('All 4 Layer-1 frameworks + 清空示例故事 pass strictExport 6 static gates', () => {
  ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery'].forEach((fw) => {
    const pack = 跑团规则库.取框架(fw, { 含示例: true });
    const plan = 跑团进卡.计划(pack, { 含公开场景词条: true });
    const res = 跑团内核.校验全部(pack, plan.entries, { strictExport: true });
    assert.equal(res.redCount, 0, `${fw} with demo should pass all 6 strictExport gates: ${JSON.stringify(res.issues)}`);

    const attrInitSum = (pack.属性 || []).reduce((s, a) => s + Number((a && a.init) || 0), 0);
    assert.ok(Number(pack.建角 && pack.建角.point_buy_budget) >= attrInitSum, `${fw} point_buy_budget (${pack.建角 && pack.建角.point_buy_budget}) >= sum(attrs.init) (${attrInitSum})`);

    const stripped = 跑团规则库.清空示例故事(pack);
    const plan2 = 跑团进卡.计划(stripped, { 含公开场景词条: true });
    const res2 = 跑团内核.校验全部(stripped, plan2.entries, { strictExport: true });
    assert.equal(res2.redCount, 0, `${fw} stripped story should pass all 6 strictExport gates`);
  });
});

check('10 deliberate negative break-tests catch every invariant violation', () => {
  // Break 1: short <6 char truth in setting entry -> Gate 5 red
  const p1 = 跑团规则库.取框架('coc7e');
  p1.线索[0].truth = '凶手是老顾';
  const plan1 = 跑团进卡.计划(p1, { 含公开场景词条: true });
  plan1.entries.push({ title: '泄密词条', body: '其实凶手是老顾。' });
  assert.ok(跑团内核.校验全部(p1, plan1.entries).issues.some((x) => x.level === 'red' && x.gate === 5), 'Break 1 catches short truth');

  // Break 2: truth leaked in pack.开场白 -> Gate 5 red
  const p2 = 跑团规则库.取框架('coc7e');
  p2.开场白 += ' ' + p2.线索[0].truth.slice(0, 14);
  assert.ok(跑团内核.校验全部(p2, []).issues.some((x) => x.level === 'red' && x.gate === 5), 'Break 2 catches opening truth leak');
  p2.线索[0].surface = '我明明看到：' + p2.线索[0].truth;
  p2.线索[0].polluted = '我误以为：' + p2.线索[0].truth;
  const clueLeaks = 跑团内核.校验全部(p2, []).issues.filter((x) => x.level === 'red' && x.gate === 5);
  assert.ok(clueLeaks.some((x) => x.msg.includes('表层')), 'Gate 5 catches the truth copied to the surface clue');
  assert.ok(clueLeaks.some((x) => x.msg.includes('误判')), 'Gate 5 catches the truth copied to the polluted clue');

  // Break 3: Arabic digit in aura_text -> Gate 5 red
  const p3 = 跑团规则库.取框架('coc7e');
  p3.标签.push({ id: 't_digit', name: '数字标签', aura_text: '损失了3点生命' });
  assert.ok(跑团内核.校验全部(p3, []).issues.some((x) => x.level === 'red' && x.gate === 5), 'Break 3 catches aura_text digit');

  // Break 4: dangling switch_phase.threat_id & sc.exits -> Gate 2 red
  const p4 = 跑团规则库.取框架('coc7e');
  p4.场景[0].exits.push('ghost_scene');
  p4.场景[0].hotzones[0].outcomes.failure.push({ op: 'switch_phase', phase: 'encounter', threat_id: 'ghost_threat' });
  const g2 = 跑团内核.校验全部(p4, []);
  assert.ok(g2.issues.some((x) => x.gate === 2 && x.msg.includes('ghost_scene')), 'Break 4a catches dangling exit');
  assert.ok(g2.issues.some((x) => x.gate === 2 && x.msg.includes('ghost_threat')), 'Break 4b catches dangling switch_phase threat');

  // Break 5: empty bands in band comparator -> Gate 3 red
  const p5 = 跑团规则库.取框架('pbta_mystery');
  p5.规则.bands = [];
  assert.ok(跑团内核.校验全部(p5, []).issues.some((x) => x.level === 'red' && x.gate === 3), 'Break 5 catches empty bands impossible check');

  // Break 6: core_clue with ONLY fail_forward_cost string (no non-success unlock_clue) -> Gate 4 red
  const p6 = 跑团规则库.取框架('coc7e');
  const core = p6.线索.find((c) => c.core_clue);
  p6.场景.forEach((sc) => (sc.hotzones || []).forEach((hz) => {
    hz.fail_forward_cost = '空头支票';
    if (hz.outcomes) {
      ['partial', 'failure', 'crit_failure'].forEach((d) => {
        if (hz.outcomes[d]) hz.outcomes[d] = hz.outcomes[d].filter((ef) => !(ef.op === 'unlock_clue' && ef.target === core.id));
      });
    }
  }));
  assert.ok(跑团内核.校验全部(p6, []).issues.some((x) => x.level === 'red' && x.gate === 4), 'Break 6 catches missing fail-forward unlock_clue');

  // Break 7: missing core entries -> yellow in workbench, red in strictExport
  const p7 = 跑团规则库.取框架('coc7e');
  assert.ok(跑团内核.校验全部(p7, [], { strictExport: false }).issues.some((x) => x.level === 'yellow' && x.gate === 6));
  assert.ok(跑团内核.校验全部(p7, [], { strictExport: true }).issues.some((x) => x.level === 'red' && x.gate === 6));

  // Break 8: Battle + TRPG enabled -> 校验互斥 red
  const bothCard = { 跑团模组: 跑团规则库.取框架('coc7e'), 战斗模组: { 启用: true, 队伍: [{ 名: '剑士' }], 招式表: { 表: [{ id: 'm1', 名: '平砍' }] } } };
  assert.equal(跑团判据.校验互斥(bothCard).ok, false);

  // Break 9: attr deletion -> 查孤儿引用 & 重映射引用 100% fix
  const p9 = 跑团规则库.取框架('coc7e');
  const firstAttr = p9.属性[0].id;
  p9.属性 = p9.属性.slice(1);
  assert.ok(跑团内核.查孤儿引用(p9).some((o) => o.kind === 'attr' && o.id === firstAttr));
  const remapped = 跑团内核.重映射引用(p9, { ['attr:' + firstAttr]: p9.属性[0].id });
  assert.equal(跑团内核.查孤儿引用(remapped.pack).filter((o) => o.kind === 'attr' && o.id === firstAttr).length, 0);

  // Break 10: server.mjs re-import, composition 呈现 mutex, STORE.remove, index.html fold guard, pack.mjs & lib-project-composition check
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.ok(serverSrc.includes('out.跑团模组 ='), 'elekToEntries preserves 跑团模组');
  assert.ok(serverSrc.includes('补.跑团模组 = got.跑团模组'), '/api/import preserves 跑团模组');
  assert.ok(serverSrc.includes('body.作品配置.呈现'), '/api/project-composition checks 作品配置.呈现');
  assert.ok(serverSrc.includes('JSON.stringify(edited.跑团模组) !== JSON.stringify(original.跑团模组)'), 'lightweight fallback checks 跑团模组');
  const studioSrc = fs.readFileSync(path.join(ROOT, 'prototype', '跑团模组页.js'), 'utf8');
  assert.ok(studioSrc.includes('根.STORE.remove'), '跑团模组页 uses STORE.remove');
  assert.equal(studioSrc.includes('根.STORE.del'), false, '跑团模组页 does not call nonexistent STORE.del');
  const idxHtmlSrc = fs.readFileSync(path.join(ROOT, 'frontend', '总页', 'index.html'), 'utf8');
  assert.ok(idxHtmlSrc.includes('trpg-items-fold') && idxHtmlSrc.includes('槽.__trpgHtml'), '刷槽 preserves items-fold state');
  const trpgUiSrc = fs.readFileSync(path.join(ROOT, 'frontend', '总页', '跑团页.js'), 'utf8');
  assert.equal(trpgUiSrc.includes('forceNew: true'), false, 'encounter actions respect same-turn Anti-SL lock');
  const packSrc = fs.readFileSync(path.join(ROOT, 'pack.mjs'), 'utf8');
  assert.ok(packSrc.includes("'跑团模组制作指南.md'"), 'pack.mjs bundles 跑团模组制作指南.md');
  const compSrc = fs.readFileSync(path.join(ROOT, 'lib-project-composition.mjs'), 'utf8');
  assert.ok(compSrc.includes('TRPG_PROTECTED_VARS'), 'lib-project-composition protects TRPG vars');
});

console.log('=== 8. End-to-End 编总页 ZIP Export (TRPG vs Non-TRPG Zero Pollution) ===');
check('CoC TRPG card 编总页 exports trpg-runtime.js + trpg-ui.js before main IIFE, 0 CDN, 0 truth leak', () => {
  const trpgPack = 跑团规则库.取框架('coc7e', { 含示例: true });
  const plan = 跑团进卡.计划(trpgPack, { 含公开场景词条: true });
  const cocCard = { name: '雾港测试卡', 跑团模组: trpgPack, entries: plan.entries, variables: plan.variables };
  const res = 编总页({ 卡: cocCard, 跑团模式: true, 条目们: plan.entries, 写: false });
  assert.ok(res && res.包);
  const names = listZipEntries(res.包);
  assert.ok(names.includes('index.html') && names.includes('trpg-runtime.js') && names.includes('trpg-ui.js'));

  const indexHtml = readZipEntryText(res.包, 'index.html');
  const scriptSrcs = [...indexHtml.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((x) => x[1]);
  const rtPos = scriptSrcs.indexOf('trpg-runtime.js');
  const uiPos = scriptSrcs.indexOf('trpg-ui.js');
  const mainMatch = indexHtml.match(/<script[^>]*data-eleckoi-template-scope="[^"]*"[^>]*src="([^"]+)"/);
  const mainPos = mainMatch ? scriptSrcs.indexOf(mainMatch[1]) : -1;
  assert.ok(rtPos > 0 && uiPos === rtPos + 1);
  if (mainPos >= 0) assert.ok(uiPos < mainPos);

  const combinedZipJs = scriptSrcs.map((s) => readZipEntryText(res.包, s) || '').join('\n');
  assert.ok(combinedZipJs.includes('window.__TRPG_PACK'));
  assert.equal(/https?:\/\/[^\s"'<>]+\.(?:js|css|woff2?|ttf)/i.test(indexHtml), false);

  const truthSample = trpgPack.线索[0].truth.slice(0, 12);
  plan.entries.forEach((en) => {
    assert.equal(String(en.body || '').includes(truthSample), false);
  });
});

check('Non-TRPG normal card 编总页 contains ZERO TRPG bytes/files', () => {
  const normalCard = {
    name: '普通日常卡',
    entries: [{ short: 'C_1', title: '日常背景', flags: ['always', 'public'], content: { mode: 'plain_text', role: 'standard' }, body: '普通的现代校园早晨。' }],
    variables: []
  };
  const res = 编总页({ 卡: normalCard, 普通消息流: true, 条目们: normalCard.entries, 写: false });
  const names = listZipEntries(res.包);
  assert.equal(names.includes('trpg-runtime.js'), false);
  assert.equal(names.includes('trpg-ui.js'), false);
  const indexHtml = readZipEntryText(res.包, 'index.html');
  const scriptSrcs = [...indexHtml.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((x) => x[1]);
  const combinedZipJs = scriptSrcs.map((s) => readZipEntryText(res.包, s) || '').join('\n');
  assert.equal(combinedZipJs.includes('window.__TRPG_PACK'), false);
  assert.equal(indexHtml.includes('trpg-runtime.js'), false);
});

console.log('=== 9. CSS Class Coverage & Zero Unguarded color-mix() Audit ===');
check('Every trpg-* class in 跑团模组页.js exists in styles.css & zero unguarded color-mix()', () => {
  const studioJs = fs.readFileSync(path.join(ROOT, 'prototype', '跑团模组页.js'), 'utf8');
  const trpgUiJs = fs.readFileSync(path.join(ROOT, 'frontend', '总页', '跑团页.js'), 'utf8');
  const stylesCss = fs.readFileSync(path.join(ROOT, 'prototype', 'styles.css'), 'utf8');

  assert.equal(/color-mix\s*\(/i.test(trpgUiJs), false);
  assert.ok(trpgUiJs.includes('.trpg-skill-wrap{flex:0 0 auto'), 'trpg-skill-wrap prevents flex shrink clipping on mobile');
  assert.ok(trpgUiJs.includes('.trpg-skill-bar::-webkit-scrollbar') && trpgUiJs.includes('.trpg-skill-nav') && trpgUiJs.includes('.trpg-skill-more'), 'skill bar provides visible scrollbar, arrows and expand toggle');
  assert.ok(trpgUiJs.includes('html[data-trpg-theme][data-trpg-mode] body .panel button'), 'high-specificity rule beats generic light .panel button override');
  assert.ok(trpgUiJs.includes('.trpg-pos-bar{flex:0 0 auto'), 'trpg-pos-bar prevents flex shrink clipping on mobile');
  const firstTrpgIdx = stylesCss.indexOf('.trpg-');
  assert.ok(firstTrpgIdx >= 0);
  const trpgCssBlock = stylesCss.slice(Math.max(0, firstTrpgIdx - 200));
  assert.equal(/color-mix\s*\(/i.test(trpgCssBlock), false);

  const used = new Set();
  const re = /class(?:Name)?\s*[:=]\s*["'`]([^"'`]*trpg-[^"'`]*)["'`]/g;
  let m;
  while ((m = re.exec(studioJs)) !== null) {
    m[1].split(/\s+/).forEach((cls) => {
      if (/^trpg-[a-z0-9-]+$/.test(cls)) used.add(cls);
    });
  }
  assert.ok(used.size > 10);
  const missing = [...used].filter((cls) => !trpgCssBlock.includes('.' + cls));
  assert.deepEqual(missing, [], `Missing CSS definitions in styles.css: ${missing.join(', ')}`);
});

console.log('=== 10. Themes, Freedom UX, Native Model Switcher & Flagship Card Validation (Tests 22-25) ===');
check('Test 22: 主题列表 (x4), 自由度默认值, 清空示例故事 & 应用增量补丁 addNpcs/theme', () => {
  const themes = 跑团规则库.主题列表();
  assert.equal(themes.length, 4);
  assert.deepEqual(themes.map((t) => t.id), ['lovecraft_dossier', 'arcane_parchment', 'noir_transit', 'mystery_salon']);

  const expected = {
    coc7e: 'lovecraft_dossier',
    dnd5e: 'arcane_parchment',
    bitd_horror: 'noir_transit',
    pbta_mystery: 'mystery_salon'
  };
  Object.keys(expected).forEach((fw) => {
    const pk = 跑团规则库.取框架(fw, { 含示例: true });
    assert.equal(pk.主题, expected[fw]);
    assert.deepEqual(pk.自由度, { hintMode: 'fold', allowFreeMove: true });
    pk.人物 = [{ id: 'npc_x', name: '路人甲', role: '测试', public_appearance: '衣衫整洁', voice_and_manner: '说话轻声', known_gossip: '常去码头' }];
    const cleared = 跑团规则库.清空示例故事(pk);
    assert.equal(cleared.主题, expected[fw]);
    assert.equal(cleared.自由度.hintMode, 'fold');
    assert.equal(cleared.人物.length, 0);
  });

  const patched = 跑团规则库.应用增量补丁(跑团规则库.取框架('coc7e', { 含示例: false }), {
    theme: 'mystery_salon',
    addNpcs: [{ id: 'npc_lin', name: '林掌柜', role: '茶楼老板', public_appearance: '青布长衫', voice_and_manner: '语速不紧不慢', known_gossip: '熟知旧闻' }]
  });
  assert.equal(patched.pack.主题, 'mystery_salon');
  assert.equal(patched.added.npcs, 1);
  assert.equal(patched.pack.人物.length, 1);
});

check('Test 23: 公开人物词条投影 (keyword+public) 与 Gate 5 人物剧透红灯拦截', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  pk.人物 = [
    { id: 'npc_test', name: '沈阿伯', role: '老引航员', aliases: ['老沈'], public_appearance: '穿深蓝旧雨衣。', voice_and_manner: '少言寡语。', known_gossip: '在黑礁撑了三十年船。' }
  ];
  const plan = 跑团进卡.计划(pk, { 含公开场景词条: true });
  const npcEntry = plan.entries.find((e) => e && e.title === '跑团公开人物·沈阿伯');
  assert.ok(npcEntry, 'Generates public NPC dossier entry');
  assert.equal(npcEntry.id, 'trpg-npc-npc_test');
  assert.equal(npcEntry.sub, 'person_minor');
  assert.deepEqual(npcEntry.flags, ['keyword', 'public']);
  assert.ok(npcEntry.aliases.includes('沈阿伯') && npcEntry.aliases.includes('老沈'));
  const ruleText = plan.entries.find((e) => e && e.title === '跑团·守密人演法').body;
  assert.ok(ruleText.includes('可选 @@O') && ruleText.includes('禁锁有限选项'));

  pk.人物[0].known_gossip += ' 其实' + pk.线索[0].truth.slice(0, 12);
  const g5 = 跑团内核.校验全部(pk, plan.entries);
  assert.ok(g5.issues.some((x) => x.level === 'red' && x.gate === 5), 'Gate 5 catches truth leak inside public NPC dossier');
});

check('Test 23b: K.自动匹配行动 & 跑团规则库.应用增量补丁 patchRules/addAttrs/addResources', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  const sc0 = pk.场景[0];
  assert.equal(跑团内核.自动匹配行动('今天天气真冷啊', sc0, pk), null, 'Casual remark stays pure talk');
  assert.equal(跑团内核.自动匹配行动('我暂时不去荒废分拣室', sc0, pk), null, 'Negated movement does not auto-move');
  const mv = 跑团内核.自动匹配行动('我转身走去荒废分拣室看看', sc0, pk);
  assert.ok(mv && mv.kind === 'move' && mv.scene.id === 's_sort', 'Natural movement auto-matches exit scene');
  const hzHit = 跑团内核.自动匹配行动('我凑近翻看柜台上的值班日志', sc0, pk);
  assert.ok(hzHit && hzHit.kind === 'hotzone' && hzHit.hotzone.id === 'hz_desk', 'Natural action auto-matches hotzone');

  const patched = 跑团规则库.应用增量补丁(跑团规则库.取框架('coc7e', { 含示例: false }), {
    addAttrs: [{ id: 'sanity_edge', name: '灵感锐度', init: 50, min: 10, max: 90, aliases: [] }],
    addResources: [{ id: 'resolve', name: '定力', init: 6, min: 0, max: 6, direction: 'down_is_bad', aliases: [] }],
    patchRules: { count: 4, sides: 6, fudge: true, crit_margin: 10, intervention: { spend_to_shift_tier: true } }
  });
  assert.equal(patched.added.attrs, 1);
  assert.equal(patched.added.resources, 1);
  assert.equal(patched.pack.规则.count, 4);
  assert.equal(patched.pack.规则.fudge, true);
  assert.equal(patched.pack.规则.crit_margin, 10);
  assert.equal(patched.pack.规则.intervention.spend_to_shift_tier, true);
});

await checkAsync('Test 24: 跑团页.js VM test for auto-check default, cancelable free move, scene return, @@CHK dismiss & settings', async () => {
  const pack = 跑团规则库.取框架('coc7e', { 含示例: true });
  pack.主题 = 'lovecraft_dossier';
  pack.自由度 = { hintMode: 'fold', allowFreeMove: true };
  pack.威胁 = [{ id: 'th_sea', name: '雾影', hp_tiers: 2, resist_skill: 'dodge', intents: [{ telegraph: '寒雾骤聚', effects: [] }] }];
  const runtimeSrc = fs.readFileSync(path.join(ROOT, 'prototype', 'data', '跑团运行时.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'frontend', '总页', '跑团页.js'), 'utf8');

  const elements = {};
  const makeEl = (id) => ({
    id, innerHTML: '', value: '', hidden: false, className: '', tagName: 'DIV', placeholder: '',
    attrs: {}, listeners: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] || null; },
    appendChild(child) { if (child && child.id) elements[child.id] = child; return child; },
    insertBefore(child) { if (child && child.id) elements[child.id] = child; return child; },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    remove() { delete elements[id]; },
    contains(node) { return node === this || (node && node._parent === this); }
  });
  elements.top = makeEl('top');
  elements.app = makeEl('app');
  elements.bar = makeEl('bar');
  elements.slot = makeEl('slot');
  elements.tx = makeEl('tx');

  const doc = {
    documentElement: makeEl('html'),
    head: makeEl('head'),
    body: makeEl('body'),
    activeElement: null,
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => Object.assign(makeEl('tmp_' + tag), { tagName: tag.toUpperCase() })
  };

  const lsMap = {};
  const localStorageMock = {
    getItem: (k) => (Object.hasOwn(lsMap, k) ? lsMap[k] : null),
    setItem: (k, v) => { lsMap[k] = String(v); }
  };

  let hostVars = {};
  let sentCalls = [];
  let modelState = {
    items: [
      { configId: 'opencode', name: 'opencode', enabled: true, models: [{ id: 'ds4.1', name: 'ds4.1', enabled: true, reasoningEfforts: ['low', 'medium', 'high'] }] }
    ],
    current: { configId: 'opencode', model: 'ds4.1', reasoningEffort: 'medium' }
  };
  let selectCalls = [];
  const hostApi = {
    context: { current: async () => ({ conversationId: 'conv_vm_24' }) },
    openings: { current: async () => ({ id: 'op_1' }), list: async () => ({ items: [{ id: 'op_1', title: '开场一' }] }) },
    variables: {
      getState: async () => JSON.parse(JSON.stringify(hostVars)),
      merge: async (p) => { hostVars = Object.assign({}, hostVars, p); }
    },
    chat: {
      getModels: async () => JSON.parse(JSON.stringify(modelState)),
      selectModel: async (opts) => {
        selectCalls.push(opts);
        modelState.current = { configId: opts.configId, model: opts.model, ...(opts.reasoningEffort ? { reasoningEffort: opts.reasoningEffort } : {}) };
      }
    }
  };
  const sendFn = async (txt) => { sentCalls.push({ txt, vars: JSON.parse(JSON.stringify(hostVars)) }); return true; };

  const sandbox = {
    window: null, globalThis: null, document: doc, localStorage: localStorageMock, console, setTimeout, clearTimeout,
    Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Promise, Error, Uint8Array, Uint32Array,
    Buffer, TextEncoder, TextDecoder, crypto: globalThis.crypto,
    __TRPG_PACK: pack,
    __ElecKoiCardIdentity: { 作品id: 'vm-work-24' }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(runtimeSrc, sandbox);
  vm.runInNewContext(uiSrc, sandbox);

  const UI = sandbox.跑团前端;
  assert.equal(UI.灵感模式(), 'fold');
  assert.equal(UI.剥协议('她没有回头。<|END|>'), '她没有回头。', 'Strips trailing LLM <|END|> stop token');
  assert.equal(UI.剥协议('正文\n@@EVT move_scene|s2@@<|im_end|>'), '正文', 'Strips both @@EVT and <|im_end|>');

  const openingMsg = { id: 'a0', 角: 'assistant', 文: '雾气漫上渡口。', 状态: 'complete', selectedOpeningId: 'op_1' };
  await UI.同步([openingMsg], hostApi, sendFn, () => { elements.slot.innerHTML = UI.槽HTML(); });
  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-cr-confirm]' ? {} : null } });

  assert.equal(doc.documentElement.getAttribute('data-trpg-theme'), 'lovecraft_dossier');
  assert.equal(doc.documentElement.getAttribute('data-trpg-mode'), 'dark');
  assert.equal(elements.app.getAttribute('data-trpg-sanity'), 'calm');
  assert.ok(elements.tx.placeholder.includes('自动判定'), 'Dynamic open placeholder highlights automatic check');
  assert.equal(elements['trpg-skill-wrap'].hidden, true, 'Bottom manual skill bar is hidden by default');
  assert.equal(UI.有待发(), false);

  // Open settings tab -> load models & toggle manual skill bar on/off & switch model + reasoningEffort + paper mode + hide hintMode + detailed style
  elements['trpg-hud'].listeners.click({ target: { closest: (sel) => sel === '[data-trpg-drawer]' ? { getAttribute: () => 'settings' } : null } });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(elements['trpg-modal-root'].innerHTML.includes('trpg-model-sel'), 'Model switcher renders native select');
  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-pref-manual-skill]' ? { getAttribute: () => '1' } : null } });
  assert.equal(elements['trpg-skill-wrap'].hidden, false, 'Manual skill bar shows when toggled on');
  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-pref-manual-skill]' ? { getAttribute: () => '0' } : null } });
  assert.equal(elements['trpg-skill-wrap'].hidden, true, 'Manual skill bar hides back in automatic mode');

  elements['trpg-modal-root'].listeners.change({ target: { id: 'trpg-model-sel', value: 'opencode::ds4.1' } });
  elements['trpg-modal-root'].listeners.change({ target: { id: 'trpg-effort-sel', value: 'high' } });
  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-trpg-apply-model]' ? {} : null } });
  assert.equal(selectCalls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(selectCalls[0])), { configId: 'opencode', model: 'ds4.1', reasoningEffort: 'high' });
  assert.ok(elements['trpg-modal-root'].innerHTML.includes('✓ 已切换至'), 'Model switch shows readback confirmation');

  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-pref-mode]' ? { getAttribute: () => 'paper' } : null } });
  assert.equal(doc.documentElement.getAttribute('data-trpg-mode'), 'paper');
  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-pref-hint]' ? { getAttribute: () => 'hide' } : null } });
  assert.equal(UI.灵感模式(), 'hide');
  assert.ok(JSON.parse(lsMap['ek-trpg-prefs-v1']).mode === 'paper' && JSON.parse(lsMap['ek-trpg-prefs-v1']).hintMode === 'hide');
  await elements['trpg-modal-root'].listeners.click({ target: { closest: (sel) => sel === '[data-trpg-close]' ? {} : null } });

  // Detailed narrative style injects qualitative guidance into 契约_必写
  UI.发('打量柜台后面的人');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(sentCalls[0].vars.契约_必写.includes('演出细度'), 'narrativeStyle detailed injected into 契约_必写');
  assert.equal(/[0-9]/.test(sentCalls[0].vars.契约_必写), false, '契约_必写 remains zero Arabic digits');

  // Auto-detect hotzone from natural text without clicking any skill chip!
  UI.发('我翻看柜台上的值班日志');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(UI.状态().rollLogs.length >= 1 || UI.状态().pendingIntervention, 'Natural hotzone phrase triggers auto CSPRNG roll without manual skill bar');
  if (UI.状态().pendingIntervention) {
    UI.点槽({ closest: (sel) => sel === '[data-trpg-commit-iv]' ? {} : null });
    await new Promise((r) => setTimeout(r, 20));
  }

  // Complete turn a1 (simulates server storing new ckpt) -> test dismissible @@CHK & staged cancelable free move + return pill
  const a1 = { id: 'a1', 角: 'assistant', 文: '门内微冷。\n@@CHK spot|regular|察看阴影@@', 状态: 'complete', 快照: { _trpg_ckpt: hostVars._trpg_ckpt } };
  await UI.同步([openingMsg, a1], hostApi, sendFn, () => { elements.slot.innerHTML = UI.槽HTML(); });
  assert.ok(elements.slot.innerHTML.includes('data-trpg-move="s_sort"'), 'Free exit movement pill rendered');
  assert.ok(elements.slot.innerHTML.includes('id="trpg-chk-skill-sel"'), '@@CHK allows player skill override selector');
  assert.ok(elements.slot.innerHTML.includes('data-trpg-chk-dismiss="1"'), '@@CHK provides dismiss button');

  // Override @@CHK skill from spot to talk, then dismiss @@CHK
  elements.slot.listeners.change({ target: { id: 'trpg-chk-skill-sel', value: 'talk' } });
  assert.equal(UI.状态().chkSkillOverride, 'talk');
  UI.点槽({ closest: (sel) => sel === '[data-trpg-chk-dismiss]' ? {} : null });
  assert.equal(elements.slot.innerHTML.includes('trpg-chk-skill-sel'), false, 'Dismissed @@CHK hides cleanly');

  // Clicking free move stages pendingAction WITHOUT sending, then cancel withdraws cleanly
  const firstExitId = pack.场景[0].exits[0];
  const sentBeforeStage = sentCalls.length;
  UI.点槽({ closest: (sel) => sel === '[data-trpg-move]' ? { getAttribute: () => firstExitId } : null });
  assert.equal(sentCalls.length, sentBeforeStage, 'Clicking free move does NOT send immediately');
  assert.equal(UI.有待发(), true, 'pendingAction is staged');
  assert.ok(elements.slot.innerHTML.includes('data-trpg-stage-cancel="1"'), 'Stage card shows cancel button');
  UI.点槽({ closest: (sel) => sel === '[data-trpg-stage-cancel]' ? {} : null });
  assert.equal(UI.有待发(), false, 'Cancel clears pendingAction cleanly');
  assert.equal(sentCalls.length, sentBeforeStage, 'Cancel did not send anything');

  // Recheck access at commit; the scene may have changed while a move awaited confirmation.
  UI.点槽({ closest: (sel) => sel === '[data-trpg-move]' ? { getAttribute: () => firstExitId } : null });
  const origScene = UI.状态().ckpt.state.scene;
  UI.状态().ckpt.state.scene = firstExitId;
  assert.equal(UI.发('再次确认'), false, 'A stale move cannot reenter its target scene');
  assert.equal(sentCalls.length, sentBeforeStage);
  UI.状态().ckpt.state.scene = origScene;

  // Stage again and confirm via [data-trpg-stage-confirm] -> transitions scene AND surfaces return pill
  UI.点槽({ closest: (sel) => sel === '[data-trpg-move]' ? { getAttribute: () => firstExitId } : null });
  assert.equal(UI.有待发(), true);
  UI.点槽({ closest: (sel) => sel === '[data-trpg-stage-confirm]' ? {} : null });
  await new Promise((r) => setTimeout(r, 20));
  const a2 = { id: 'a2', 角: 'assistant', 文: '你推门走入分拣室。', 状态: 'complete', 快照: { _trpg_ckpt: hostVars._trpg_ckpt } };
  await UI.同步([openingMsg, a1, a2], hostApi, sendFn, () => { elements.slot.innerHTML = UI.槽HTML(); });
  assert.equal(UI.状态().ckpt.state.scene, firstExitId, 'Confirmed free movement transitions scene cleanly');
  assert.ok(elements.slot.innerHTML.includes('↩ 返回 · '), 'Return pill to previous scene shown first in exits');

  UI.状态().ckpt.state.phase = 'encounter';
  UI.状态().ckpt.state.encounter = { threat_id: 'th_sea', hp_cur: 2, hp_max: 2, turn: 1, intent_idx: 0 };
  UI.点槽({ closest: (sel) => sel === '[data-trpg-move]' ? { getAttribute: () => pack.场景[0].id } : null });
  assert.ok(UI.状态().statusTip.includes('强敌'), 'Free movement blocked during active encounter');
});

check('Test 25: CoC TRPG 完整链路自检 (6 门禁 / ENGINE / 0 剧透 / 0 CDN / 0 apiKey / writeCharacterBundle)', () => {
  const pack = 跑团规则库.取框架('coc7e', { 含示例: true });
  pack.主题 = 'lovecraft_dossier';
  pack.人物 = [
    { id: 'npc_keeper', name: '沈阿伯', role: '老守塔人', aliases: ['老沈'], public_appearance: '深蓝油布雨衣', voice_and_manner: '寡言慢语', known_gossip: '常年守在雾港南栈' }
  ];
  assert.ok(pack && pack.启用 === true && pack.框架 === 'coc7e' && pack.主题 === 'lovecraft_dossier');

  const plan = 跑团进卡.计划(pack, { 含公开场景词条: true });
  const expRule = plan.entries.find((e) => e && e.title === '跑团·守密人演法');
  const expContract = plan.entries.find((e) => e && e.title === '跑团·本轮演出契约');
  assert.ok(expRule && expRule.flags.includes('always'), 'Exported rule entry is always');
  assert.ok(expContract && expContract.flags.includes('ondemand') && expContract.content?.mode === 'ejs', 'Exported contract entry is ondemand + ejs');

  const gateRes = 跑团内核.校验全部(pack, plan.entries, { strictExport: true });
  assert.equal(gateRes.redCount, 0, `Strict export gates red issues: ${JSON.stringify(gateRes.issues)}`);
  assert.equal(gateRes.yellowCount, 0, `Expected 0 yellow issues: ${JSON.stringify(gateRes.issues)}`);
  assert.ok(gateRes.ckptBytes < 1500, `Peak ckpt ${gateRes.ckptBytes}B < 1500B`);

  // ENGINE projectEntryCore check across all planned studio entries
  const engBox = {};
  vm.createContext(engBox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'prototype', 'engine.js'), 'utf8'), engBox, { filename: 'engine.js' });
  plan.entries.forEach((en) => {
    const p = engBox.projectEntryCore(en);
    assert.ok(p && typeof p.title === 'string' && p.triggerMode, `Entry ${en.title} projects cleanly`);
  });

  // Frontend bundle zip inspection + 编总页
  const cocCard = { name: '雾港测试卡', 跑团模组: pack, entries: plan.entries, variables: plan.variables };
  const res = 编总页({ 卡: cocCard, 跑团模式: true, 条目们: plan.entries, 写: false });
  assert.ok(res && res.包);
  const names = listZipEntries(res.包);
  assert.ok(names.includes('index.html') && names.includes('trpg-runtime.js') && names.includes('trpg-ui.js'));
  const html = readZipEntryText(res.包, 'index.html');
  const scriptSrcs = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((x) => x[1]);
  const allJs = scriptSrcs.map((s) => readZipEntryText(res.包, s) || '').join('\n');
  const trpgUiZipSrc = readZipEntryText(res.包, 'trpg-ui.js') || '';
  const trpgRtZipSrc = readZipEntryText(res.包, 'trpg-runtime.js') || '';
  assert.equal(/color-mix\s*\(/i.test(trpgUiZipSrc + trpgRtZipSrc), false);
  assert.equal(/https?:\/\/[^\s"'<>]+\.(?:js|css|woff2?|ttf)/i.test(allJs + html), false);
  assert.equal(/apiKey|api_key/i.test(trpgUiZipSrc), false);
});

check('Test 26: TRPG 2.0 极端满载 ektrpg3.<1500B 与四框架全状态零红灯 (含示例/无示例/清空)', () => {
  for (const fw of ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery']) {
    for (const demo of [true, false]) {
      const p = 跑团规则库.取框架(fw, { 含示例: demo });
      const res = 跑团内核.校验全部(p, [], { strictExport: false });
      assert.equal(res.redCount, 0, `${fw}(demo=${demo}) 0 red issues: ${JSON.stringify(res.issues)}`);
      assert.ok(res.ckptBytes < 跑团内核.CKPT_MAX_BYTES, `${fw}(demo=${demo}) peak ${res.ckptBytes} < 1500`);
    }
    const cleared = 跑团规则库.清空示例故事(跑团规则库.取框架(fw, { 含示例: true }));
    const vc = 跑团内核.校验全部(cleared, [], { strictExport: false });
    assert.equal(vc.redCount, 0, `${fw} cleared 0 red issues`);
    const plan = 跑团进卡.计划(跑团规则库.取框架(fw, { 含示例: true }), {});
    const ruleEntry = plan.entries.find((e) => e && e.title === '跑团·守密人演法');
    assert.ok(ruleEntry && ruleEntry.body.length <= 650, `${fw} 守密人演法 <= 650 chars (got ${ruleEntry?.body?.length})`);
  }
  const coc = 跑团规则库.取框架('coc7e', { 含示例: true });
  const extremeSt = {
    pc: { id: 'lin_mo', name: '林默', role: '邮差' },
    scene: coc.场景[0].id,
    ext_scene: { name: '钟塔临时码头', atmo: '浓雾翻涌湿冷异常' },
    phase: 'encounter',
    attrs: coc.建角.presets[0].attrs,
    skills: coc.建角.presets[0].skills,
    resources: { hp: { cur: 8, max: 14 }, san: { cur: 44, max: 60 }, mp: { cur: 6, max: 20 }, luck: { cur: 35, max: 99 } },
    clocks: {}, clocks_fired: {},
    tags: [{ id: 'lamp_lit', rem: 2 }, { id: 'night_watch', rem: -1 }],
    decks: {},
    items: { kerosene_lamp: { mode: 'charges', charges: 2 }, brass_compass: { mode: 'infinite', charges: 1 } },
    clues: { cl_log: { state: 'truth', polluted: false }, cl_letter: { state: 'polluted', polluted: true } },
    flags: { granny_warned: true, heard_morse: true },
    abilities: ['focus_inspect', 'steady_ward', 'heavy_blow'],
    party: ['npc_granny', '盟友甲', '盟友乙'],
    affinity: { npc_granny: 88, 盟友甲: 65, 盟友乙: 25, NPC4: 45, NPC5: 10 },
    credit: 2, wealth: 3, title: '听潮引路人',
    dyn_tags: [{ id: '潮血', name: '潮血', flat: 5, bd: 1, pd: 0, mit: 1, pf: true, sd: 0 }, { id: '寒骨', name: '寒骨', flat: -5, bd: 0, pd: 0, mit: 0, pf: false, sd: 0 }],
    dyn_abilities: [{ id: '破雾一瞥', name: '破雾一瞥', skill: 'spot', cost_res: 'mp', cost_val: 2, flat: 10, bd: 0, kind: 'boost' }],
    dyn_skills: [{ id: '操舟术', name: '操舟术', base: 45 }],
    dyn_items: [{ id: '铜哨', name: '铜哨', charges: 1 }, { id: '旧海图', name: '旧海图', charges: 1 }],
    dyn_quests: [{ name: '查明失踪案', done: false }, { name: '护送老陆', done: true }],
    pending_trial: { kind: '血脉', label: '深海感潮', skill: 'san_check', diff: 'hard', data: { tp: '血脉', a1: '深海感潮', a2: '正向', a3: '直面深影' } },
    encounter: { threat_id: 'th_tide_shadow', hp_cur: 2, hp_max: 3, turn: 3, intent_idx: 1, interrupted: true, ally_used: true }
  };
  const longAct = '这是一段超过三十六字的极长玩家行动叙述用来确认检查点一定会被安全截断绝对不会撑破一千五百字节限制';
  const enc = 跑团内核.编码检查点({ state: extremeSt, baseAid: 'a9', evtAid: 'a9', stagedDelta: { txId: 't9', parentAid: 'a9', patch: {}, actionText: longAct } }, 'coc7e', coc);
  assert.ok(Buffer.byteLength(enc, 'utf8') < 1500, `Extreme full load ckpt ${Buffer.byteLength(enc, 'utf8')}B < 1500B`);
  const dec = 跑团内核.解码检查点(enc, 'coc7e', coc);
  assert.equal(dec.state.scene, coc.场景[0].id, 'v3 decode preserves index-0 scene');
  assert.equal(dec.state.encounter.threat_id, 'th_tide_shadow', 'v3 decode preserves index-0 threat_id');
  assert.equal(dec.state.title, '听潮引路人');
  assert.equal(dec.state.party[0], 'npc_granny');
  assert.equal(dec.state.affinity.npc_granny, 88);
  assert.ok(dec.stagedDelta.actionText.length <= 36, 'stagedDelta actionText truncated to <= 36 chars');
  const migrated = globalThis.卡schema.迁移(Object.assign({}, coc, { 开场路线: { op1: 's_dock' } }), '跑团模组').数据;
  assert.ok(Array.isArray(migrated.特技) && migrated.特技.length > 0, '卡schema preserves 特技');
  assert.ok(Array.isArray(migrated.结局) && migrated.结局.length > 0, '卡schema preserves 结局');
  assert.equal(migrated.开场路线 && migrated.开场路线.op1, 's_dock', '卡schema preserves 开场路线');
});

check('Test 27: d100_tier flatMod 修复、保护大失败、档位偏移与数值叠加上限', () => {
  const p = 跑团规则库.取框架('coc7e', { 含示例: true });
  const st = {
    attrs: { str: 50, dex: 50, int: 60, pow: 60 },
    skills: { spot: 50 },
    resources: { san: { cur: 60, max: 99 }, luck: { cur: 55, max: 99 } },
    tags: [{ id: 'night_watch', rem: -1 }], // flat: 8, protect_fumble: true
    items: { brass_compass: { mode: 'infinite', charges: 1 } }, // passive_tag -> iron_mind flat: 6, mitigate: 1
    dyn_tags: [{ id: '天眼', name: '天眼', flat: 30, bd: 5, pd: 0, mit: 5, pf: false, sd: 2 }] // tests caps!
  };
  const built = 跑团内核.构造检定(st, p, 'spot', null, {});
  assert.equal(built.targetSpec.target, 70, 'd100_tier applies capped flatMod (50 + cap(20) = 70)');
  assert.equal(built.opts.flat_mod, 0, 'd100_tier does not leak unused flat_mod');
  assert.equal(built.opts.bonus_dice, 2, 'bonus_dice capped at 2');
  assert.equal(built.targetSpec.protect_fumble, true);
  assert.equal(built.targetSpec.shift_degree, 1, 'shift_degree capped at +1');

  const fumbleProtected = 跑团内核.判定({ total: 100 }, { target: 70, protect_fumble: true, shift_degree: 0 }, p.规则, p.规则.degree_labels);
  assert.equal(fumbleProtected.degree, 'failure', 'protect_fumble downgrades crit_failure to failure');
  assert.ok(fumbleProtected.complications.includes('fumble_protected'));

  const shifted = 跑团内核.判定({ total: 80 }, { target: 70, shift_degree: 1 }, p.规则, p.规则.degree_labels);
  assert.equal(shifted.degree, 'partial', 'shift_degree +1 shifts failure -> partial');
});

check('Test 28: 主动特技、遗物被动、护佑减伤与战后冷却重置', () => {
  const p = 跑团规则库.取框架('coc7e', { 含示例: true });
  const st = {
    scene: 's_dock', phase: 'encounter',
    resources: { hp: { cur: 10, max: 14 }, san: { cur: 50, max: 99 }, mp: { cur: 10, max: 20 } },
    abilities: ['focus_inspect', 'steady_ward', 'heavy_blow'],
    items: { brass_compass: { mode: 'infinite', charges: 1 } }, // passive -> mitigate: 1
    tags: [], flags: {},
    encounter: { threat_id: 'th_tide_shadow', hp_cur: 1, hp_max: 3, turn: 1, intent_idx: 0 }
  };
  const abs = 跑团内核.可用特技列表(st, p);
  assert.equal(abs.length, 3, 'All 3 unlocked abilities visible');

  // isAbilityCost: true MUST NOT be mitigated by passive_tag mitigate=1!
  const costOut = 跑团内核.执行效果(st, p, [{ op: 'mod_resource', target: 'hp', delta: -1 }], { isAbilityCost: true });
  assert.equal(costOut.nextState.resources.hp.cur, 9, 'Ability HP cost bypasses mitigate');

  // Regular enemy hit -2 HP IS mitigated by 1 -> becomes -1 HP
  const dmgOut = 跑团内核.执行效果(st, p, [{ op: 'mod_resource', target: 'hp', delta: -2 }], {});
  assert.equal(dmgOut.nextState.resources.hp.cur, 9, 'Enemy damage -2 mitigated by passive relic to -1');

  // Use once_encounter flag & verify damage_threat clears ab_used_* when hp reaches 0
  st.flags.ab_used_heavy_blow = true;
  const killOut = 跑团内核.执行效果(st, p, [{ op: 'damage_threat', delta: 1 }], {});
  assert.equal(killOut.nextState.phase, 'explore');
  assert.equal(killOut.nextState.flags.ab_used_heavy_blow, undefined, 'ab_used_* cleared on victory');
  assert.equal(killOut.nextState.credit, 1, 'Defeating threat awards +1 causal credit');
});

check('Test 29: 资源阈值 on_shock / 边沿不重入 on_limit 与生死与共挡杀', () => {
  const p = 跑团规则库.取框架('coc7e', { 含示例: true });
  const st = {
    scene: 's_dock', phase: 'explore',
    resources: { hp: { cur: 10, max: 14 }, san: { cur: 50, max: 99 } },
    party: ['npc_granny'], affinity: { npc_granny: 88 },
    tags: [], flags: {}
  };
  // Shock >= 5 SAN loss triggers on_shock (adds chilled_nerves) & +1 credit
  const shOut = 跑团内核.执行效果(st, p, [{ op: 'mod_resource', target: 'san', delta: -5 }], {});
  assert.equal(shOut.nextState.credit, 1);
  assert.ok(shOut.nextState.tags.some((t) => t.id === 'chilled_nerves'), 'on_shock triggered on >=5 SAN drop');

  // Lethal HP hit saved once by 生死与共 (aff >= 85) -> keeps HP >= 1, skips on_limit!
  const savOut = 跑团内核.执行效果(st, p, [{ op: 'mod_resource', target: 'hp', delta: -15 }], {});
  assert.equal(savOut.nextState.resources.hp.cur, 1, 'aff>=85 bodyguard saves lethal hit at 1 HP');
  assert.equal(savOut.nextState.flags.bodyguard_used, true);
  assert.equal(savOut.nextState.ending, undefined, 'Bodyguard prevented on_limit ruin ending');

  // Next lethal hit triggers on_limit once (sets limit_hp and triggers end_coc_fall)
  const hit2 = 跑团内核.执行效果(savOut.nextState, p, [{ op: 'mod_resource', target: 'hp', delta: -5 }], {});
  assert.equal(hit2.nextState.resources.hp.cur, 0);
  assert.equal(hit2.nextState.flags.limit_hp, true);
  assert.equal(hit2.nextState.ending, 'end_coc_fall');
});

check('Test 30: on_enter/ext_scene 清理、条件热点与 Gate 4 密室死锁检查及休整清污染', () => {
  const p = 跑团规则库.取框架('coc7e', { 含示例: true });
  const st = {
    scene: 's_sort', ext_scene: { name: '临时岸边', atmo: '海风吹拂' }, phase: 'explore',
    resources: { hp: { cur: 8, max: 14 }, san: { cur: 40, max: 99 } },
    clues: { cl_log: { state: 'polluted', polluted: true } }, flags: {}
  };
  // Rest in safe_rest=true scene clears polluted clue -> surface & recovers resources (B8)
  const restOut = 跑团内核.执行休整(st, p);
  assert.equal(restOut.ok, true);
  assert.equal(restOut.nextState.clues.cl_log.state, 'surface', 'Safe rest heals polluted clue');
  assert.equal(跑团内核.执行休整(restOut.nextState, p).ok, false, 'Cannot spam rest in same scene');

  // move_scene clears ext_scene and runs s_cellar on_enter_once only once
  const mv1 = 跑团内核.执行效果(restOut.nextState, p, [{ op: 'move_scene', target: 's_cellar' }], {});
  assert.equal(mv1.nextState.ext_scene, undefined, 'move_scene clears ext_scene');
  assert.equal(mv1.nextState.flags.entered_s_cellar, true);
  assert.equal(mv1.nextState.resources.san.cur, 41, 's_cellar on_enter deducted 1 SAN (42->41)');
  assert.equal(跑团内核.可执行休整(mv1.nextState, p).ok, false, 's_cellar has safe_rest: false');
  const oldCellar = p.场景.find((s) => s.id === 's_cellar');
  oldCellar.on_enter_once = oldCellar.on_enter;
  delete oldCellar.on_enter;
  const normalized = 跑团内核.规范化别名(p).pack;
  const entered = 跑团内核.执行效果(restOut.nextState, normalized, [{ op: 'move_scene', target: 's_cellar' }], {}).nextState;
  assert.equal(entered.resources.san.cur, 41, 'An old on_enter_once array fires on first entry');
  const reentered = 跑团内核.执行效果(entered, normalized, [{ op: 'move_scene', target: 's_sort' }, { op: 'move_scene', target: 's_cellar' }], {}).nextState;
  assert.equal(reentered.resources.san.cur, 41, 'An old on_enter_once array does not fire again');

  // Gate 4 locked-room deadlock detection
  const badPack = JSON.parse(JSON.stringify(p));
  badPack.场景[0].exits = [{ target: 's_sort', when: 'flag:never_set_key', locked_hint: '锁死了' }];
  const gv = 跑团内核.校验全部(badPack, [], {});
  assert.ok(gv.issues.some((i) => i.level === 'red' && i.gate === 4 && i.msg.includes('never_set_key')), 'Gate 4 catches unset flag deadlock');
});

check('Test 31: 统一 @@EVT 剧情变量、credit/试炼防作弊、大升顺序守卫、<15 决裂与婉拒不复活', () => {
  const p = 跑团规则库.取框架('coc7e', { 含示例: true });
  const parsed = 跑团内核.解析AI协议('剧情紧张。\n@@CHK spot|hard|强顶风暴|high@@\n@@EVT 血脉|渊海潮息|正向|深渊凝视后的突变@@\n@@EVT 好感|npc_granny|大升|虚情假意吹捧@@');
  assert.equal(parsed.chk.risk, 'high');
  assert.equal(parsed.evts.length, 2);

  // Without credit, bloodline turns into pending_trial AND 大升 clamps to 中升(+16)!
  const st0 = { scene: 's_dock', resources: { hp: { cur: 10, max: 14 }, san: { cur: 50, max: 99 } }, affinity: { npc_granny: 30 }, credit: 0, flags: {} };
  const ev0 = 跑团内核.应用白名单事件详(st0, p, parsed.evts, { hadCausal: false });
  assert.equal(ev0.nextState.dyn_tags.length, 0, 'Cannot get free OP bloodline when credit=0');
  assert.ok(ev0.nextState.pending_trial && ev0.nextState.pending_trial.label === '渊海潮息', 'Converts to pending_trial');
  assert.equal(ev0.nextState.affinity.npc_granny, 46, '大升 clamped to 中升(+16) without causal basis (30->46)');

  // Order bug guard: credit=1 used by bloodline FIRST, 大升 SECOND in SAME batch still sees batchCreditBefore=1!
  const st1 = { scene: 's_dock', resources: { hp: { cur: 10, max: 14 }, san: { cur: 50, max: 99 } }, affinity: { npc_granny: 30 }, credit: 1, flags: {} };
  const ev1 = 跑团内核.应用白名单事件详(st1, p, parsed.evts, {});
  assert.equal(ev1.nextState.dyn_tags.length, 1, 'With credit=1, bloodline granted immediately');
  assert.equal(ev1.nextState.credit, 0, 'Consumed 1 credit');
  assert.equal(ev1.nextState.affinity.npc_granny, 66, '大升 (+36) preserved because batchCreditBefore was 1!');
  assert.equal(ev1.receipts[0].canDecline, true);

  // Decline receipt restores state cleanly
  const undone = 跑团内核.撤销事件回执(ev1.nextState, ev1.receipts[0].undo);
  assert.equal(undone.dyn_tags.length, 0, 'Decline removes dyn_tag cleanly');

  // Affinity < 15 causes defection
  const defRes = 跑团内核.应用白名单事件详({ party: ['npc_granny'], affinity: { npc_granny: 20 }, flags: {} }, p, [{ type: '好感', arg1: 'npc_granny', arg2: '小降', arg3: '误伤' }], {});
  assert.equal(defRes.nextState.affinity.npc_granny, 8);
  assert.equal(defRes.nextState.party.length, 0, '<15 removes from party');
  assert.equal(defRes.nextState.flags.broken_npc_granny, true);
  assert.equal(defRes.receipts[0].canDecline, false, 'Negative consequence cannot be declined');
});

check('Test 32: 契约_现状<=220字零数字、六档好感与 @@CHK 风险扣减及长局线索记忆(B1)', () => {
  const p = 跑团规则库.取框架('coc7e', { 含示例: true });
  assert.equal(跑团内核.好感档位名(88), '生死相托');
  assert.equal(跑团内核.好感档位名(68), '推心置腹');
  assert.equal(跑团内核.好感档位名(48), '颇具好感');
  assert.equal(跑团内核.好感档位名(30), '点头之交');
  assert.equal(跑团内核.好感档位名(15), '心存芥蒂');
  assert.equal(跑团内核.好感档位名(5), '几近决裂');

  const st = {
    pc: { id: 'lin_mo', name: '林默', role: '邮差' },
    scene: 's_dock',
    resources: { hp: { cur: 9, max: 14 }, san: { cur: 48, max: 99 } },
    items: { kerosene_lamp: { mode: 'charges', charges: 2 }, brass_compass: { mode: 'infinite', charges: 1 } },
    clues: { cl_log: { state: 'truth', polluted: false }, cl_letter: { state: 'polluted', polluted: true } },
    party: ['npc_granny'], affinity: { npc_granny: 72 }, wealth: 2, title: '听潮人',
    dyn_quests: [{ name: '查明失踪案', done: false }]
  };
  const ct = 跑团内核.生成契约(st, p, { resolution: null }, '整理线索');
  assert.ok(ct.契约_现状.length <= 220, `契约_现状 length ${ct.契约_现状.length} <= 220`);
  assert.equal(/[0-9０-９]/.test(Object.values(ct).join('')), false, 'All 6 contracts remain strictly zero-digit');
  assert.ok(ct.契约_现状.includes('泡皱的值班日志[明]'), 'Unlocked truth clue projected in status');
  assert.ok(ct.契约_现状.includes('陆婆婆[推心置腹]'), 'Qualitative affinity projected without numbers');

  const riskEfs = 跑团内核.构造突发风险效果(st, p, 'high', 'failure');
  assert.ok(riskEfs.length === 1 && riskEfs[0].delta < 0, 'High-risk @@CHK failure generates vital deduction');
});

await checkAsync('Test 33: Carbon 终审 3 P1 + 2 P2 回归 (干涉扣费与战技防呆/击杀on_defeat/dyn_skills/同行专长/中降/试炼锁)', async () => {
  const p = 跑团规则库.取框架('coc7e', { 含示例: true });
  p.人物 = [{ id: 'npc_granny', name: '陆婆婆', role: '摆渡人', assist_skill: 'talk', assist_effects: [] }];
  p.威胁 = [{
    id: 'th_test', name: '海哨', hp_tiers: 1, resist_skill: 'dodge',
    on_defeat: [{ op: 'set_flag', target: 'boss_defeated' }],
    intents: [{ telegraph: '挥棍逼近', interruptible: true, effects: [] }]
  }];

  // P1-1c: damage_threat kill with isFollowup: true MUST still execute th.on_defeat!
  const kSt = { scene: 's_dock', phase: 'encounter', encounter: { threat_id: 'th_test', hp_cur: 1, hp_max: 1, turn: 1, intent_idx: 0 }, flags: {} };
  const kOut = 跑团内核.执行效果(kSt, p, [{ op: 'damage_threat', delta: 1 }], { isFollowup: true });
  assert.equal(kOut.nextState.flags.boss_defeated, true, 'P1-1c: isFollowup damage_threat kill still fires th.on_defeat');

  // P1-3: party npc.assist_skill grants d100_tier bonus & protectFumble + tierMap['中降'] === -20
  const affMidDown = 跑团内核.应用白名单事件详({ party: ['npc_granny'], affinity: { npc_granny: 88 }, flags: {} }, p, [{ type: '好感', arg1: 'npc_granny', arg2: '中降', arg3: '误会' }], {});
  assert.equal(affMidDown.nextState.affinity.npc_granny, 68, 'P1-3: tierMap 中降 deducts 20 affinity (88->68)');

  const partyBuilt = 跑团内核.构造检定({ attrs: { app: 50 }, skills: { talk: 50 }, party: ['npc_granny'], affinity: { npc_granny: 88 } }, p, 'talk', null, {});
  assert.equal(partyBuilt.targetSpec.target, 60, 'P1-3: aff>=85 teammate assist_skill grants +10 target bonus');
  assert.equal(partyBuilt.targetSpec.protect_fumble, true, 'P1-3: aff>=85 teammate grants protect_fumble');

  // P2: @@EVT fallback to ext_scene / dyn_items / dyn_encounter when allowDyn is enabled
  const fbRes = 跑团内核.应用白名单事件详({ scene: 's_dock', dyn_items: [], flags: {} }, p, [
    { type: '场景', arg1: '潮汐隐洞', arg2: '阴冷盐味' },
    { type: '道具', arg1: '旧青铜铃', arg2: 'obtain', arg3: '岸边拾获' },
    { type: '遭遇', arg1: '溺水影魔', arg2: '弱' }
  ], {});
  assert.equal(fbRes.nextState.ext_scene.name, '潮汐隐洞', 'P2: @@EVT 场景 fallback populates ext_scene');
  assert.equal(fbRes.nextState.dyn_items[0].name, '旧青铜铃', 'P2: @@EVT 道具 fallback populates dyn_items');
  assert.equal(fbRes.nextState.encounter.custom_name, '溺水影魔', 'P2: @@EVT 遭遇 fallback populates encounter');

  // VM test for P1-1 (InterventionWindow usedBoostAb forwarding + combat failure guard) & P1-2 (dyn_skills in #trpg-chk-skill-sel) & P2 trial lock
  const runtimeSrc = fs.readFileSync(path.join(ROOT, 'prototype', 'data', '跑团运行时.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'frontend', '总页', '跑团页.js'), 'utf8');
  const els = {};
  const mk = (id) => ({ id, innerHTML: '', value: '', hidden: false, className: '', tagName: 'DIV', placeholder: '', attrs: {}, listeners: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] || null; }, appendChild(c) { if (c && c.id) els[c.id] = c; return c; }, insertBefore(c) { if (c && c.id) els[c.id] = c; return c; }, addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() { delete els[id]; }, contains() { return false; } });
  ['top', 'app', 'bar', 'slot', 'tx'].forEach((k) => { els[k] = mk(k); });
  const doc = { documentElement: mk('html'), head: mk('head'), body: mk('body'), activeElement: null, getElementById: (id) => els[id] || null, createElement: (t) => Object.assign(mk('tmp_' + t), { tagName: t.toUpperCase() }) };
  let hostVars = {};
  const sentCalls = [];
  const hostApi = {
    context: { current: async () => ({ conversationId: 'conv_vm_33' }) },
    openings: { current: async () => ({ id: 'op_1' }), list: async () => ({ items: [{ id: 'op_1', title: '开场一' }] }) },
    variables: { getState: async () => JSON.parse(JSON.stringify(hostVars)), merge: async (q) => { hostVars = Object.assign({}, hostVars, q); } },
    chat: { getModels: async () => ({ items: [], current: {} }), selectModel: async () => {} }
  };
  const sbox = { window: null, globalThis: null, document: doc, localStorage: { getItem: () => null, setItem: () => {} }, console, setTimeout, clearTimeout, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Promise, Error, Uint8Array, Uint32Array, Buffer, TextEncoder, TextDecoder, crypto: globalThis.crypto, __TRPG_PACK: p, __ElecKoiCardIdentity: { 作品id: 'vm-work-33' } };
  sbox.window = sbox; sbox.globalThis = sbox;
  vm.runInNewContext(runtimeSrc, sbox);
  vm.runInNewContext(uiSrc, sbox);
  const UI33 = sbox.跑团前端;
  const opMsg = { id: 'a0', 角: 'assistant', 文: '雾起。', 状态: 'complete', selectedOpeningId: 'op_1' };
  await UI33.同步([opMsg], hostApi, async (t) => { sentCalls.push(t); return true; }, () => { els.slot.innerHTML = UI33.槽HTML(); });
  await els['trpg-modal-root'].listeners.click({ target: { closest: (s) => s === '[data-cr-confirm]' ? {} : null } });

  // Inject armed boost ability + dyn_skill + pending_trial
  UI33.状态().ckpt.state.dyn_skills = [{ id: '操舟术', name: '操舟术', base: 55 }];
  UI33.状态().ckpt.state.abilities = ['focus_inspect'];
  UI33.状态().ckpt.state.pending_trial = { kind: '技艺', label: '浪里稳舵', skill: '操舟术', diff: 'hard', data: { tp: '技艺', a1: '操舟术' } };
  const ckEnc = 跑团内核.编码检查点(UI33.状态().ckpt, 'coc7e:vm-work-33', p);
  hostVars._trpg_ckpt = ckEnc;
  const a1 = { id: 'a1', 角: 'assistant', 文: '狂风掀浪。\n@@CHK 操舟术|regular|稳住小艇@@', 状态: 'complete', 快照: { _trpg_ckpt: ckEnc } };
  await UI33.同步([opMsg, a1], hostApi, async (t) => { sentCalls.push(t); return true; }, () => { els.slot.innerHTML = UI33.槽HTML(); });
  assert.ok(els.slot.innerHTML.includes('<option value="操舟术" selected>操舟术</option>'), 'P1-2: dyn_skill included & selected in #trpg-chk-skill-sel');

  // Arm boost focus_inspect (costs mp=2) and trigger InterventionWindow check
  const mpBefore = UI33.状态().ckpt.state.resources.mp.cur;
  UI33.点槽({ closest: (s) => s === '[data-trpg-ability]' ? { getAttribute: () => 'focus_inspect' } : null });
  assert.ok(UI33.状态().armedAbility && UI33.状态().armedAbility.id === 'focus_inspect');
  UI33.发('我翻看柜台上的值班日志');
  await new Promise((r) => setTimeout(r, 25));
  if (UI33.状态().pendingIntervention) {
    assert.ok(UI33.状态().pendingIntervention.usedBoostAb, 'P1-1: pendingIntervention saves usedBoostAb');
    UI33.点槽({ closest: (s) => s === '[data-trpg-commit-iv]' ? {} : null });
    await new Promise((r) => setTimeout(r, 25));
  }
  const stAfterCommit = 跑团内核.解码检查点(hostVars._trpg_ckpt, 'coc7e:vm-work-33', p);
  const foldedAfter = 跑团内核.合并Patch(stAfterCommit.state, stAfterCommit.stagedDelta.patch);
  assert.equal(foldedAfter.resources.mp.cur, mpBefore - 2, 'P1-1: commit-iv forwards usedBoostAb and deducts mp cost');
  assert.equal(UI33.状态().armedAbility, null, 'P1-1: commit-iv clears armedAbility after consumption');
});

check('Test 34: 全局抽样 · 四框架全态 (含示例/仅骨架/清空示例) 过 strictExport 且零悬空结局', () => {
  for (const fw of ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery']) {
    for (const demo of [true, false]) {
      const pk = 跑团规则库.取框架(fw, { 含示例: demo });
      const plan = 跑团进卡.计划(pk, { 含公开场景词条: true });
      const ruleEn = plan.entries.find((e) => e.title === '跑团·守密人演法');
      assert.ok(ruleEn && ruleEn.body.length <= 650, `${fw} rule entry <= 650 (${ruleEn && ruleEn.body.length})`);
      const res = 跑团内核.校验全部(pk, plan.entries, { strictExport: true });
      assert.equal(res.ok, true, `${fw} demo=${demo} strictExport fails: ${JSON.stringify(res.issues)}`);
    }
    const cleared = 跑团规则库.清空示例故事(跑团规则库.取框架(fw, { 含示例: true }));
    const planC = 跑团进卡.计划(cleared, { 含公开场景词条: true });
    const resC = 跑团内核.校验全部(cleared, planC.entries, { strictExport: true });
    assert.equal(resC.ok, true, `${fw} cleared strictExport fails: ${JSON.stringify(resC.issues)}`);
    const badEnds = (cleared.结局 || []).filter((e) => e.when && /flag:/.test(e.when));
    assert.equal(badEnds.length, 0, `${fw} 清空示例故事 leaves no flag endings`);
  }
});

check('Test 35: 全局抽样 · Layer 3 六大规则系 (PF2e/Shadowrun/VtM V5/Fate 4dF/Ironsworn/Opposed)', () => {
  // Shadowrun: 构造检定 forwards glitch_rule & limit & explode_gte
  const srPk = 跑团规则库.取框架('dnd5e', { 含示例: false });
  srPk.规则 = { dice_mode: 'pool_count', sides: 6, hit_gte: 5, explode_gte: 6, limit: 3, glitch_rule: 'half_ones', comparator: 'gte_dc' };
  srPk.属性 = [{ id: 'agi', name: '敏捷', init: 4, min: 1, max: 8 }];
  srPk.技能 = [{ id: 'firearms', name: '枪械', attr: 'agi', base: 4 }];
  const srBuilt = 跑团内核.构造检定({ attrs: { agi: 4 }, skills: { firearms: 4 }, resources: {} }, srPk, 'firearms', { dc: 2 }, {});
  assert.equal(srBuilt.spec.glitch_rule, 'half_ones');
  const srRoll = 跑团内核.掷骰(srBuilt.spec, { ...srBuilt.opts, rng: () => 0.0 });
  const srRes = 跑团内核.判定(srRoll, srBuilt.targetSpec, srPk.规则);
  assert.equal(srRoll.critGlitch, true);
  assert.equal(srRes.degree, 'crit_failure');

  // VtM V5: 构造检定 forwards danger_dice & triggers messyCrit
  const vtmPk = 跑团规则库.取框架('dnd5e', { 含示例: false });
  vtmPk.规则 = { dice_mode: 'pool_count', sides: 10, hit_gte: 6, danger_dice: 2, danger_crit_face: 10, danger_fail_face: 1, comparator: 'gte_dc' };
  vtmPk.属性 = [{ id: 'str', name: '力量', init: 3, min: 1, max: 5 }];
  vtmPk.技能 = [{ id: 'brawl', name: '格斗', attr: 'str', base: 2 }];
  const vtmBuilt = 跑团内核.构造检定({ attrs: { str: 3 }, skills: { brawl: 2 }, resources: {} }, vtmPk, 'brawl', { dc: 2 }, {});
  assert.equal(vtmBuilt.spec.danger_dice, 2);
  const vtmRoll = 跑团内核.掷骰(vtmBuilt.spec, { ...vtmBuilt.opts, rng: () => 0.99 });
  assert.equal(vtmRoll.messyCrit, true);

  // Fate 4dF: exact Gate 3 probability (DC 10 with +2 is mathematically impossible -> 0, DC 4 -> > 0)
  const fatePk = 跑团规则库.取框架('dnd5e', { 含示例: false });
  fatePk.规则 = { dice_mode: 'ndm_sum', count: 4, sides: 3, fudge: true, comparator: 'gte_dc', crit_margin: 3 };
  fatePk.属性 = [{ id: 'f', name: '迅捷', init: 2, min: 0, max: 4 }];
  fatePk.技能 = [{ id: 'fight', name: '格斗', attr: 'f', base: 2 }];
  fatePk.建角 = { mode: 'preset', presets: [{ id: 'p1', name: 'A', attrs: { f: 2 }, skills: { fight: 2 } }] };
  assert.equal(跑团内核.估算热区胜率(fatePk, { skill: 'fight', dc: 10 }, fatePk.建角.presets[0]), 0);
  assert.ok(跑团内核.估算热区胜率(fatePk, { skill: 'fight', dc: 4 }, fatePk.建角.presets[0]) > 0.1);

  // Ironsworn: no stat double-counting when skVal === attrVal
  const ironPk = 跑团规则库.取框架('pbta_mystery', { 含示例: false });
  ironPk.规则 = { dice_mode: 'vs_challenge_dice', comparator: 'band', bands: [{ degree: 'success', min: 2 }, { degree: 'partial', min: 1, max: 1 }, { degree: 'failure', max: 0 }] };
  ironPk.属性 = [{ id: 'edge', name: '迅捷', init: 2, min: 1, max: 4 }];
  ironPk.技能 = [{ id: 'face', name: '直面险境', attr: 'edge', base: 2 }];
  const ironBuilt = 跑团内核.构造检定({ attrs: { edge: 2 }, skills: { face: 2 }, resources: {} }, ironPk, 'face', {}, {});
  assert.equal(ironBuilt.spec.mod, 2);

  // Opposed comparator: real opponent roll via 掷对抗值
  const oppPk = 跑团规则库.取框架('dnd5e', { 含示例: false });
  oppPk.规则.comparator = 'opposed';
  const oppVal = 跑团内核.掷对抗值(oppPk, { opp_mod: 3 }, makeRng([0.5]));
  assert.equal(oppVal, 14);
  const oppBuilt = 跑团内核.构造检定({ attrs: { str: 10 }, skills: { attack: 0 }, resources: {} }, oppPk, 'attack', { opp_total: oppVal }, {});
  assert.equal(oppBuilt.targetSpec.oppTotal, 14);
});

check('Test 36: isFollowup:true 子效果不阻塞 on_shock/on_limit/on_full 且 depth=1 仍锁死', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  const st = {
    scene: 's_dock', phase: 'encounter',
    resources: { hp: { cur: 5, max: 14 }, san: { cur: 60, max: 99 } },
    flags: {}, party: [], affinity: {}, tags: [],
    encounter: { threat_id: 'th_tide_shadow', hp_cur: 3, hp_max: 3, turn: 1, intent_idx: 0 }
  };
  const enemyHit = 跑团内核.执行效果(st, pk, [{ op: 'mod_resource', target: 'hp', delta: -5 }], { isFollowup: true });
  assert.equal(enemyHit.nextState.ending, 'end_coc_fall', 'Lethal encounter enemy hit triggers on_limit ending');
  assert.ok(enemyHit.nextState.tags.some((t) => t.id === 'chilled_nerves'), 'Shock >= 4 triggers on_shock');

  // Depth=1 queue invariant preserved when isFollowup: true
  const fuGuard = 跑团内核.执行效果(st, pk, [{ op: 'enqueue_followup', skill: 'dodge', reason: 'banned' }], { isFollowup: true });
  assert.equal(fuGuard.followups.length, 0, 'isFollowup still forbids nested enqueue_followup');

  // @@EVT 时钟 reaching max fires on_full
  const bPk = 跑团规则库.取框架('bitd_horror', { 含示例: true });
  const bSt = { scene: 's_gate', resources: { stress: { cur: 0, max: 9 } }, clocks: { clk_midnight: 5 }, clocks_fired: {}, flags: {} };
  const evRes = 跑团内核.应用白名单事件详(bSt, bPk, 跑团内核.解析AI协议('@@EVT 时钟|午夜幽灵列车进站|1@@').evts, {});
  assert.equal(evRes.nextState.resources.stress.cur, 3, '@@EVT tick_clock reaching max executes on_full');
});

check('Test 37: 全 19 类 @@EVT 防作弊 / dyn_skill 连续升级 / dyn_item 消耗 / victory 归一', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  const st = {
    scene: 's_dock', phase: 'explore', credit: 0, wealth: 1,
    attrs: { str: 50, dex: 60, int: 65, pow: 60 },
    skills: { spot: 65, talk: 45 },
    resources: { hp: { cur: 11, max: 14 }, san: { cur: 60, max: 99 } },
    items: { smelling_salts: { mode: 'charges', charges: 2 } },
    dyn_items: [], dyn_skills: [], dyn_tags: [], dyn_quests: [], party: [], affinity: {}, clues: {}, flags: {}
  };
  // Anti-cheese: new completed quest + bloodline in same turn without causal basis MUST NOT give free bloodline
  const cheese = 跑团内核.应用白名单事件详(st, pk, 跑团内核.解析AI协议('@@EVT 目标|空手套白狼|完成@@\n@@EVT 血脉|神王血|正向|凭空@@').evts, { hadCausal: false });
  assert.equal(cheese.nextState.dyn_tags.length, 0);
  assert.ok(cheese.nextState.pending_trial && cheese.nextState.pending_trial.label === '神王血');

  // dyn_skill 2nd upgrade
  const sUp1 = 跑团内核.应用白名单事件详({ ...st, credit: 2 }, pk, 跑团内核.解析AI协议('@@EVT 技能|占星术|小升|初窥@@').evts, { hadCausal: true });
  assert.equal(sUp1.nextState.skills['占星术'], 35);
  const sUp2 = 跑团内核.应用白名单事件详(sUp1.nextState, pk, 跑团内核.解析AI协议('@@EVT 技能|占星术|小升|再悟@@').evts, { hadCausal: true });
  assert.equal(sUp2.nextState.skills['占星术'], 40, '2nd @@EVT 技能 upgrades existing dyn_skill');

  // dyn_item obtain & consume
  const diAdd = 跑团内核.应用白名单事件详(st, pk, 跑团内核.解析AI协议('@@EVT 道具|旧铜匙|obtain|地窖门用@@').evts, {});
  assert.equal(diAdd.nextState.dyn_items.length, 1);
  const diUse = 跑团内核.应用白名单事件详(diAdd.nextState, pk, 跑团内核.解析AI协议('@@EVT 道具|旧铜匙|consume@@').evts, {});
  assert.equal(diUse.nextState.dyn_items.length, 0, 'Consuming 1-charge dyn_item removes it cleanly');

  // Ending type 'victory' -> 'triumph'
  const normPk = 跑团内核.规范化别名({ ...pk, 结局: [{ id: 'e1', title: '胜局', type: 'victory', summary: 'x' }] }).pack;
  assert.equal(normPk.结局[0].type, 'triumph');
  normPk.规则.staticStoryEvents = false;
  normPk.结局.unshift({ id: 'true_end', title: '真正获胜', when: 'flag:done && flag:key' });
  const start = normPk.场景.find((s) => s.id === st.scene);
  const next = normPk.场景.find((s) => s.id !== st.scene);
  start.exits = [{ target: next.id, when: 'flag:key' }];
  const events = 跑团内核.解析AI协议(`@@EVT 场景|${next.id}@@\n@@EVT 旗标|key@@\n@@EVT 道具|smelling_salts|obtain@@\n@@EVT 结局|true_end@@`).evts;
  const blocked = 跑团内核.应用白名单事件(st, normPk, events);
  assert.equal(blocked.scene, st.scene);
  assert.equal(blocked.flags.key, undefined);
  assert.equal(blocked.items.smelling_salts.charges, 2);
  assert.equal(跑团内核.检查结局(blocked, normPk).reached, false);
  const allowed = 跑团内核.应用白名单事件({ ...st, flags: { key: true, done: true } }, normPk, events);
  assert.equal(allowed.scene, next.id, 'Author-authorized exits remain usable');
  assert.equal(跑团内核.检查结局(allowed, normPk).ending.id, 'true_end');
  const explicit = 跑团内核.执行效果(st, normPk, [{ op: 'trigger_ending', target: 'e1' }], {}).nextState;
  assert.equal(跑团内核.检查结局(explicit, normPk).ending.id, 'e1', 'Author effects retain unconditional endings');
});

check('Test 38: Gate 2/4b 死角补全 (弱点/备选技能/预设/开场路线/结局与特技旗标) 与 PbtA +-2 封顶', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  pk.威胁[0].weakness_tag = 'missing_wk_tag';
  pk.威胁[0].alt_skills = ['missing_alt_sk'];
  pk.建角.presets[0].init_items = ['missing_it'];
  pk.开场路线 = { op_a: 'missing_sc' };
  pk.结局.push({ id: 'end_x', title: '死结局', type: 'neutral', when: 'flag:missing_end_flag', summary: '测试' });
  pk.特技[0].when = 'flag:missing_ab_flag';
  const chk = 跑团内核.校验全部(pk, 跑团进卡.计划(pk, { 含公开场景词条: true }).entries, { strictExport: true });
  const msgAll = chk.issues.map((x) => x.msg).join('\n');
  for (const needle of ['missing_wk_tag', 'missing_alt_sk', 'missing_it', 'missing_sc', 'missing_end_flag', 'missing_ab_flag']) {
    assert.ok(msgAll.includes(needle), `Expected Gate 2/4b to catch ${needle}`);
  }

  // PbtA comparator='band' tag cap +-2
  const pbPk = 跑团规则库.取框架('pbta_mystery', { 含示例: true });
  pbPk.标签.push({ id: 'big_mod', name: '过大加成', mod: { flat: 5 }, aura_text: '大加成' });
  const pbBuilt = 跑团内核.构造检定({ attrs: { sharp: 1 }, skills: { sharp: 1 }, tags: [{ id: 'big_mod', rem: -1 }], resources: {} }, pbPk, 'sharp', {}, {});
  assert.equal(pbBuilt.opts.flat_mod, 3, 'PbtA caps tag flatMod to +2 (+1 skill = +3)');
});

await checkAsync('Test 39: 跑团页.js VM 回归 (no_roll 不耗特技 / 多队友选人协同 / 战后状态清理 / neutral 结局)', async () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  pk.人物.push({ id: 'npc_b', name: '老周', role: '渔夫', assist_skill: 'spot', assist_text: '老周打灯指路', assist_effects: [{ op: 'mod_resource', target: 'mp', delta: 1 }] });
  pk.标签.push({ id: 'story_mark', name: '剧情印记', duration: -1 });
  pk.结局.push({ id: 'end_neu', title: '雾去人散', type: 'neutral', when: 'flag:neu_flag', summary: '平淡落幕。' });
  pk.场景[0].hotzones.push({ id: 'hz_walk_free', label: '免费走看', skill: 'spot', no_roll: true, outcomes: { success: [{ op: 'emit_contract', text: '顺路走过' }] } });

  const runtimeSrc = fs.readFileSync(path.join(ROOT, 'prototype', 'data', '跑团运行时.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'frontend', '总页', '跑团页.js'), 'utf8');
  const els = {};
  const mk = (id) => ({ id, innerHTML: '', value: '', hidden: false, className: '', tagName: 'DIV', placeholder: '', attrs: {}, listeners: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] || null; }, appendChild(c) { if (c && c.id) els[c.id] = c; return c; }, insertBefore(c) { if (c && c.id) els[c.id] = c; return c; }, addEventListener(ev, fn) { this.listeners[ev] = fn; }, remove() { delete els[id]; }, contains() { return false; } });
  ['top', 'app', 'bar', 'slot', 'tx'].forEach((k) => { els[k] = mk(k); });
  const doc = { documentElement: mk('html'), head: mk('head'), body: mk('body'), activeElement: null, getElementById: (id) => els[id] || null, createElement: (t) => Object.assign(mk('tmp_' + t), { tagName: t.toUpperCase() }) };
  let hostVars = {};
  const hostApi = {
    context: { current: async () => ({ conversationId: 'conv_vm_39' }) },
    openings: { current: async () => ({ id: 'op_1' }), list: async () => ({ items: [{ id: 'op_1', title: '开场一' }] }) },
    variables: { getState: async () => JSON.parse(JSON.stringify(hostVars)), merge: async (q) => { hostVars = Object.assign({}, hostVars, q); } },
    chat: { getModels: async () => ({ items: [], current: {} }), selectModel: async () => {} }
  };
  const sbox = { window: null, globalThis: null, document: doc, localStorage: { getItem: () => null, setItem: () => {} }, console, setTimeout, clearTimeout, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Promise, Error, Uint8Array, Uint32Array, Buffer, TextEncoder, TextDecoder, crypto: globalThis.crypto, __TRPG_PACK: pk, __ElecKoiCardIdentity: { 作品id: 'vm-work-39' } };
  sbox.window = sbox; sbox.globalThis = sbox;
  vm.runInNewContext(runtimeSrc, sbox);
  vm.runInNewContext(uiSrc, sbox);
  const UI = sbox.跑团前端;
  const opMsg = { id: 'a0', 角: 'assistant', 文: '雾起。', 状态: 'complete', selectedOpeningId: 'op_1' };
  await UI.同步([opMsg], hostApi, async () => true, () => { els.slot.innerHTML = UI.槽HTML(); });
  await els['trpg-modal-root'].listeners.click({ target: { closest: (s) => s === '[data-cr-tab]' ? { getAttribute: () => 'point_buy' } : null } });
  assert.ok(els['trpg-modal-root'].innerHTML.includes('data-cr-trait="night_watch"'));
  assert.ok(!els['trpg-modal-root'].innerHTML.includes('data-cr-trait="story_mark"'));
  await els['trpg-modal-root'].listeners.click({ target: { closest: (s) => s === '[data-cr-tab]' ? { getAttribute: () => 'preset' } : null } });
  await els['trpg-modal-root'].listeners.click({ target: { closest: (s) => s === '[data-cr-confirm]' ? {} : null } });

  // 1) Arm focus_inspect & fire no_roll hotzone -> armedAbility MUST stay armed & mp NOT spent!
  const mpStart = UI.状态().ckpt.state.resources.mp.cur;
  UI.点槽({ closest: (s) => s === '[data-trpg-ability]' ? { getAttribute: () => 'focus_inspect' } : null });
  UI.点槽({ closest: (s) => s === '[data-trpg-hz]' ? { getAttribute: () => 'hz_walk_free' } : null });
  UI.点槽({ closest: (s) => s === '[data-trpg-stage-confirm]' ? {} : null });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(UI.状态().armedAbility && UI.状态().armedAbility.id === 'focus_inspect', 'no_roll must NOT consume armedAbility');
  const ck1 = 跑团内核.解码检查点(hostVars._trpg_ckpt, 'coc7e:vm-work-39', pk);
  assert.equal(ck1.state.resources.mp.cur, mpStart, 'no_roll must NOT deduct mp');

  // 2) While an action is staged, keep the party readable and withhold encounter actions.
  ck1.state.party = ['npc_granny', 'npc_b'];
  UI.状态().ckpt.state.party = ck1.state.party;
  UI.状态().ckpt.state.phase = 'encounter';
  UI.状态().ckpt.state.encounter = { threat_id: 'th_tide_shadow', hp_cur: 3, hp_max: 3, turn: 1, intent_idx: 0 };
  const stagedHtml = UI.槽HTML();
  assert.ok(stagedHtml.includes('老周') && stagedHtml.includes('data-trpg-retry'));
  assert.ok(!stagedHtml.includes('trpg-enc-ally-sel'));
  assert.equal(UI.点槽({ closest: (s) => s === '[data-trpg-enc-act]' ? {} : null }), false);

  // The assistant settles the staged action, returning control to the encounter UI.
  ck1.state.phase = UI.状态().ckpt.state.phase;
  ck1.state.encounter = UI.状态().ckpt.state.encounter;
  const a1 = { id: 'a1', 角: 'assistant', 文: '顺路走过后遇到海雾中的影子。', 状态: 'complete', 快照: {
    _trpg_ckpt: 跑团内核.编码检查点(ck1, 'coc7e:vm-work-39', pk)
  } };
  await UI.同步([opMsg, a1], hostApi, async () => true, () => { els.slot.innerHTML = UI.槽HTML(); });
  assert.equal(UI.状态().ckpt.stagedDelta, null);
  const encHtml = UI.槽HTML();
  assert.ok(encHtml.includes('id="trpg-enc-ally-sel"'), '2-member party renders teammate selector');
  assert.ok(encHtml.includes('value="npc_b"'), '2nd party member selectable for assist');
  els.slot.listeners.change({ target: { id: 'trpg-enc-ally-sel', value: 'npc_b' } });
  assert.equal(UI.状态().encAllyId, 'npc_b');

  // 3) Neutral ending modal renders neutral header
  UI.状态().armedAbility = null;
  UI.状态().ckpt.state.phase = 'explore';
  UI.状态().ckpt.state.encounter = null;
  UI.状态().ckpt.state.flags.neu_flag = true;
  const aEnd = { id: 'a_end', 角: 'assistant', 文: '尘埃落定。', 状态: 'complete', 快照: { _trpg_ckpt: 跑团内核.编码检查点(UI.状态().ckpt, 'coc7e:vm-work-39', pk) } };
  await UI.同步([opMsg, a1, aEnd], hostApi, async () => true, () => { els.slot.innerHTML = UI.槽HTML(); });
  assert.ok(els['trpg-modal-root'].innerHTML.includes('🌙 命运终局 · 余韵收束'), 'Neutral ending renders dedicated title');
});

check('Test 40: 跑团模组页.js 工坊全功能抽检 (保留字段/ELE-023控件/AI补丁updated/效果沙盒/@@EVT测试)', () => {
  const els = {};
  const mk = (id) => ({ id, innerHTML: '', value: '', checked: false, type: '', hidden: false, open: true, className: '', tagName: 'DIV', attrs: {}, listeners: {}, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }, hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }, querySelector(sel) { const m = /^#(.+)$/.exec(sel); return m ? (els[m[1]] || null) : null; }, querySelectorAll() { return []; }, addEventListener(ev, fn) { this.listeners[ev] = fn; } });
  const wsBox = mk('trpg');
  const sbox = {
    window: null, globalThis: null, console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Uint8Array, Uint32Array, Buffer, TextEncoder, TextDecoder, crypto: globalThis.crypto,
    document: { getElementById: (id) => (id === 'trpg' ? wsBox : (els[id] || null)) },
    CARDINFO: { 跑团模组: 跑团规则库.取框架('coc7e', { 含示例: true }) },
    OPENINGS: { items: [{ id: 'op1', title: '开场一' }, { id: 'op2', title: '开场二' }] },
    CARD: { entries: [] },
    STATE: { ui: 'simple' }
  };
  sbox.CARDINFO.跑团模组.开场路线 = { op1: 's_dock', op2: 's_sort' };
  sbox.window = sbox; sbox.globalThis = sbox;
  for (const rel of ['prototype/跑团判据.js', 'prototype/跑团内核.js', 'prototype/跑团规则库.js', 'prototype/跑团进卡.js', 'prototype/跑团模组页.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sbox);
  }
  const PG = sbox.跑团模组页;

  // 1) Switch to dnd5e (demo=false) preserves story + 人物 + 结局 + 开场路线 + 道具
  PG.套用框架('dnd5e', false);
  const switched = sbox.CARDINFO.跑团模组;
  assert.equal(switched.框架, 'dnd5e');
  assert.equal(switched.人物.length, 1, '套用框架(demo=false) preserves 人物');
  assert.equal(switched.结局.length, 2, '套用框架(demo=false) preserves 结局');
  assert.equal(switched.开场路线.op2, 's_sort', '套用框架(demo=false) preserves 开场路线');

  // 2) Render workshop in simple mode -> all TRPG 2.0 controls present
  PG.进入(wsBox);
  assert.ok(wsBox.innerHTML.includes('data-trpg-openroute="op1"'), 'Renders multi-opening route dropdown');
  assert.ok(wsBox.innerHTML.includes('data-trpg-ef-add="sc:0:on_enter"'), 'Renders on_enter effect editor');
  assert.ok(wsBox.innerHTML.includes('data-trpg-add-deck=') || wsBox.innerHTML.includes('id="trpg-add-deck"'), 'Renders deck editor in both modes');
  assert.ok(wsBox.innerHTML.includes('id="trpg-sim-evt-run"'), 'Renders @@EVT protocol sandbox');

  // 3) AI patch returns both added & updated counts
  const pr = PG.应用AI补丁(JSON.stringify({
    theme: 'noir_transit',
    openingRoutes: { op1: 's_sort' },
    addClues: [
      { id: 'cl_log', title: '更新后的日志', core_clue: true, surface: 's', truth: 't', polluted: 'p' },
      { id: 'cl_extra', title: '新线索', core_clue: false, surface: 's2', truth: 't2', polluted: 'p2' }
    ]
  }));
  assert.equal(pr.ok, true);
  assert.equal(pr.added.clues, 1);
  assert.equal(pr.updated.clues, 1);
  assert.equal(pr.pack.开场路线.op1, 's_sort');

  // 4) Simulator runs outcomes + @@EVT protocol test via DOM click handler
  wsBox.listeners.click({ target: { closest: (s) => (s === '#trpg-sim-roll' ? {} : null) } });
  assert.ok(wsBox.innerHTML.includes('喂给 AI 的 6 条零数字契约'), 'Simulator outputs contract');
  els['trpg-sim-evt-text'] = { value: '@@EVT 称号|海雾听钟人|测试@@' };
  wsBox.listeners.click({ target: { closest: (s) => (s === '#trpg-sim-evt-run' ? {} : null) } });
  assert.ok(wsBox.innerHTML.includes('海雾听钟人'), '@@EVT sandbox parses & displays receipt');
});

check('Test 41: 四框架极端满载 (全动态列表+pending_trial+ext_scene) ektrpg3.<1500B & 零数字契约', () => {
  for (const fw of ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery']) {
    const fpk = 跑团规则库.取框架(fw, { 含示例: true });
    const extSt = {
      pc: { id: 'pc_x', name: '满载调查员', role: '旅人' },
      scene: fpk.场景[0].id, phase: fpk.威胁.length ? 'encounter' : 'explore',
      ext_scene: { name: '黑礁暗窟极深处', atmo: '湿冷海雾漫过脚踝' },
      attrs: fpk.建角.presets[0].attrs, skills: fpk.建角.presets[0].skills,
      resources: Object.fromEntries(fpk.资源.map((r) => [r.id, r.type === 'usage_die' ? { mode: 'usage_die', die: 'd6', cur: 1, max: 1 } : { cur: Math.max(1, r.init - 2), max: r.max }])),
      clocks: Object.fromEntries(fpk.时钟.map((c) => [c.id, c.segments])),
      clocks_fired: Object.fromEntries(fpk.时钟.map((c) => [c.id, true])),
      tags: fpk.标签.slice(0, 4).map((t) => ({ id: t.id, rem: 2 })),
      decks: Object.fromEntries(fpk.牌堆.map((d) => [d.id, { draw: d.cards.slice(0, 2).map((x) => x.id), discard: d.cards.slice(2).map((x) => x.id) }])),
      items: Object.fromEntries(fpk.道具.map((i) => [i.id, i.consume_mode === 'infinite' ? { mode: 'infinite', charges: 1 } : { mode: 'charges', charges: 2 }])),
      clues: Object.fromEntries(fpk.线索.map((c) => [c.id, { state: 'truth', polluted: false }])),
      flags: { f1: true, f2: true, bodyguard_used: true },
      encounter: fpk.威胁.length ? { threat_id: fpk.威胁[0].id, hp_cur: 2, hp_max: 4, turn: 3, intent_idx: 1, interrupted: true, ally_used: true, custom_name: '异变头领' } : null,
      abilities: fpk.特技.map((a) => a.id),
      dyn_tags: [{ name: '海渊潮血', flat: 5, bd: 1, pd: 0, mit: 1, pf: true, sd: 0 }, { name: '夜视', flat: 5, bd: 0, pd: 0, mit: 0, pf: false, sd: 0 }, { name: '旧伤', flat: -5, bd: 0, pd: 1, mit: 0, pf: false, sd: 0 }],
      dyn_abilities: [{ name: '潮汐破壁', skill: fpk.技能[0].id, cost_res: fpk.资源[0].id, cost_val: 2, flat: 10, bd: 1, kind: 'boost' }, { name: '凝神', skill: '', cost_res: fpk.资源[0].id, cost_val: 1, flat: 5, bd: 0, kind: 'boost' }],
      dyn_skills: [{ id: '占星术', name: '占星术', base: 40 }, { id: '潮汐语', name: '潮汐语', base: 35 }],
      dyn_items: [{ name: '古铜钥匙', charges: 1 }, { name: '潮汐护符', charges: 1 }, { name: '手绘海图', charges: 1 }],
      dyn_quests: [{ name: '追查旧引航员', done: false }, { name: '寻回铭文', done: true }],
      party: ['npc_1', 'npc_2', 'npc_3'],
      affinity: { npc_1: 88, npc_2: 66, npc_3: 48, npc_4: 32, npc_5: 18 },
      credit: 2, wealth: 4, title: '雾港守夜人',
      pending_trial: { kind: '血脉', label: '深海古老共鸣', skill: fpk.技能[0].id, diff: 'hard', data: { tp: '血脉', a1: '深海共鸣', a2: '正向', a3: '奇遇' } }
    };
    const enc = 跑团内核.编码检查点({ state: extSt, baseAid: 'm99', evtAid: 'm99', openId: 'op_1', stagedDelta: { txId: 'tx1', parentAid: 'm98', patch: { credit: 1 }, actionText: '探查铜锁' } }, 'salt', fpk);
    const bytes = Buffer.byteLength(enc, 'utf8');
    assert.ok(bytes < 1500, `${fw} extreme ckpt ${bytes}B >= 1500B`);
    const dec = 跑团内核.解码检查点(enc, 'salt', fpk);
    assert.equal(dec.state.party.length, 3);
    assert.equal(dec.state.pending_trial.label, '深海古老共鸣');
    const ct = 跑团内核.生成契约(extSt, fpk, { resolution: { degree: 'success', degreeLabel: '稳妥达成', complications: ['fumble_protected'] }, hints: ['测试123'] }, '试探第3门');
    assert.ok(ct.契约_现状.length <= 220);
    assert.equal(/[0-9０-９]/.test(Object.values(ct).join('')), false);
  }
});

check('Test 42: 跑团进卡公开词条防泄密与 编总页 更新包零污染自检', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  const plan = 跑团进卡.计划(pk, { 含公开场景词条: true });
  const entries = plan.entries;
  assert.ok(entries.some((e) => e.title.startsWith('跑团公开场景·')));
  assert.ok(entries.some((e) => e.title.startsWith('跑团公开人物·')));
  const gateRes = 跑团内核.校验全部(pk, entries, { strictExport: true });
  assert.equal(gateRes.ok, true, 'Full plan with public scene & NPC entries passes strictExport');

  const trpgRes = 编总页({ 卡: { character: { name: '测试团卡', desc: '' }, 跑团模组: pk }, 写: false, 条目们: entries });
  const files = listZipEntries(trpgRes.包);
  assert.ok(files.includes('trpg-runtime.js') && files.includes('trpg-ui.js'));
  const rtText = readZipEntryText(trpgRes.包, 'trpg-runtime.js');
  assert.ok(rtText.includes('掷对抗值'), 'Bundled trpg-runtime.js carries latest kernel fixes');

  const normalRes = 编总页({ 卡: { character: { name: '纯普通卡', desc: '无跑团' } }, 普通消息流: true, 写: false, 条目们: [] });
  const normalFiles = listZipEntries(normalRes.包);
  assert.equal(normalFiles.includes('trpg-runtime.js'), false);
  assert.equal(normalFiles.includes('trpg-ui.js'), false);
});

check('Test 43: 对抗骰 push_reroll 透传 oppTotal（P3 修复）与 解析威胁反击效果', () => {
  const pk = 跑团规则库.取框架('dnd5e', { 含示例: false });
  pk.规则.comparator = 'opposed';
  pk.规则.intervention = { push_reroll: true, spend_to_boost: false, spend_to_shift_tier: false, flashback_setup: false };
  const sk0 = pk.技能[0];
  const st = {
    pc: { id: 'pc', name: '探险者', role: '战士' },
    scene: 'sc1', phase: 'encounter',
    attrs: { [pk.属性[0].id]: 14 },
    skills: { [sk0.id]: 4 },
    resources: { hp: { cur: 10, max: 10 } },
    tags: [], items: {}, clues: {}, flags: {}, clocks: {}, clocks_fired: {}, decks: {},
    encounter: { threat_id: 'th_op', hp_cur: 3, hp_max: 3, turn: 1, range: 'engaged' }
  };
  const oppTotal = 16;
  const b1 = 跑团内核.构造检定(st, pk, sk0.id, { skill: sk0.id, difficulty: 'regular' }, { oppTotal });
  assert.equal(b1.targetSpec.oppTotal, oppTotal);
  const res1 = 跑团内核.判定({ total: 10, dice: [6], critical: null }, b1.targetSpec, pk.规则, pk.规则.degree_labels);
  assert.equal(res1.degree, 'failure');
  const ivs = 跑团内核.可用干涉(st, pk, res1);
  assert.ok(ivs.some((x) => x.op === 'push_reroll'), 'push_reroll op should be offered');
  const rerollRes = 跑团内核.执行干涉(st, pk, res1, 'push_reroll', {
    oppTotal,
    rng: makeRng([0.95]),
    rollSpec: b1.spec,
    flat_mod: b1.opts.flat_mod
  });
  assert.equal(rerollRes.ok, true);
  assert.equal(rerollRes.resolution.oppTotal, oppTotal);
  assert.equal(rerollRes.resolution.degree, 'success');
  pk.规则.intervention.boost_resource = 'hp';
  pk.规则.intervention.flashback_resource = 'hp';
  const boost = 跑团内核.执行干涉(st, pk, res1, 'spend_to_boost', { cost: 6, oppTotal: 0 });
  assert.equal(boost.resolution.oppTotal, oppTotal);
  assert.equal(boost.resolution.degree, 'partial');
  assert.equal(boost.state.resources.hp.cur, 4);
  const flashback = 跑团内核.执行干涉(st, pk, res1, 'flashback_setup', {
    rollSpec: b1.spec, cachedRoll: { total: 10 }
  });
  assert.equal(flashback.resolution.oppTotal, oppTotal);
  assert.equal(flashback.resolution.degree, 'failure');
  assert.equal(flashback.state.resources.hp.cur, 8, 'Reusing a flashback roll still applies its cost');
  const zeroOpp = 跑团内核.判定({ total: -2, dice: [1] }, { oppTotal: 0 }, pk.规则);
  const zeroBoost = 跑团内核.执行干涉(st, pk, zeroOpp, 'spend_to_boost', { cost: 2, oppTotal: 11 });
  assert.equal(zeroBoost.resolution.oppTotal, 0);
  assert.equal(zeroBoost.resolution.degree, 'partial');
  const thMelee = { id: 'th_m', name: '猎犬', prefer_range: 'engaged', intents: [{ telegraph: '扑咬', effects: [{ op: 'mod_resource', target: 'hp', delta: -2 }] }] };
  const react = 跑团内核.解析威胁反击效果(st, pk, thMelee, thMelee.intents[0]);
  assert.ok(Array.isArray(react.effects) && react.effects.length >= 1);
});

check('Test 44: 遭遇距离带 engaged/near/far（set_zone / o.e[7]补位与o.e[8] 0安全 / 逃跑与远程修正）', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  const th = pk.威胁[0];
  th.init_range = 'far';
  th.prefer_range = 'engaged';
  const abFar = { id: 'ab_snipe', name: '远距点射', kind: 'combat', skill: pk.技能[0].id, range: 'far', flat_mod: 10 };
  pk.特技.push(abFar);
  const st = {
    pc: { id: 'pc', name: '猎手', role: '哨兵' },
    scene: pk.场景[0].id, phase: 'explore',
    attrs: pk.建角.presets[0].attrs, skills: pk.建角.presets[0].skills,
    resources: { hp: { cur: 10, max: 10 }, san: { cur: 60, max: 60 }, luck: { cur: 50, max: 50 }, mp: { cur: 10, max: 10 } },
    tags: [], items: {}, clues: {}, flags: {}, clocks: {}, clocks_fired: {}, decks: {},
    abilities: [abFar.id]
  };
  const sw = 跑团内核.执行效果(st, pk, [{ op: 'switch_phase', phase: 'encounter', threat_id: th.id }], {});
  assert.equal(sw.nextState.encounter.range, 'far');
  const zNear = 跑团内核.执行效果(sw.nextState, pk, [{ op: 'set_zone', step: 'closer' }], {});
  assert.equal(zNear.nextState.encounter.range, 'near');
  const zEngaged = 跑团内核.执行效果(zNear.nextState, pk, [{ op: 'set_zone', step: 'closer' }], {});
  assert.equal(zEngaged.nextState.encounter.range, 'engaged');
  // 0-falsy check: range='engaged' -> o.e[8]=0 must roundtrip as 'engaged', and custom_name absent -> o.e[7] padded
  const ckpt = 跑团内核.编码检查点({ state: zEngaged.nextState, baseAid: 'a1', evtAid: 'a1', openId: 'o1' }, 'salt', pk);
  assert.ok(Buffer.byteLength(ckpt, 'utf8') < 1500);
  const dec = 跑团内核.解码检查点(ckpt, 'salt', pk);
  assert.equal(dec.state.encounter.range, 'engaged');
  assert.ok(!dec.state.encounter.custom_name, 'P0-B: range index 0 must not shift into custom_name');
  // Escaping at far gets +15 bonus; far ability at engaged gets -10 penalty (d100_tier folds flatMod into targetSpec.target)
  const baseCheck = 跑团内核.构造检定(sw.nextState, pk, pk.技能[0].id, {}, {});
  const farCheck = 跑团内核.构造检定(sw.nextState, pk, pk.技能[0].id, { label: '趁机脱身脱离缠斗', _isEscape: true }, {});
  assert.equal(farCheck.targetSpec.target, Math.min(95, baseCheck.targetSpec.target + 15));
  const engagedFarAb = 跑团内核.构造检定(zEngaged.nextState, pk, pk.技能[0].id, {}, { abilityRange: 'far' });
  assert.equal(engagedFarAb.targetSpec.target, Math.max(5, baseCheck.targetSpec.target - 10));
});

check('Test 45: 货币与商铺系统（执行交易 / 防刷禁售 / @@EVT财力 / 零数字契约 / <1500B）', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  pk.规则.currency = { name: '银元', init: 10, unit: '块' };
  const buyIt = { id: 'it_med', name: '应急绷带', consume_mode: 'charges', init_charges: 1, price: 4, sellable: true, start_owned: false, effects: [] };
  const relicIt = { id: 'it_inf_key', name: '传家铜匙', consume_mode: 'infinite', sellable: false, price: 20, start_owned: true, effects: [] };
  pk.道具.push(buyIt, relicIt);
  pk.商店 = [{
    id: 'shop_1', name: '码头货铺', scene_id: pk.场景[0].id, sell_rate: 0.5,
    goods: [{ item_id: buyIt.id, price: 4, stock: 1 }]
  }];
  const st = {
    pc: { id: 'pc', name: '来客', role: '行商' },
    scene: pk.场景[0].id, phase: 'explore',
    attrs: pk.建角.presets[0].attrs, skills: pk.建角.presets[0].skills,
    resources: { hp: { cur: 10, max: 10 }, san: { cur: 60, max: 60 }, luck: { cur: 50, max: 50 }, mp: { cur: 10, max: 10 } },
    tags: [], items: { [relicIt.id]: { mode: 'infinite', charges: 1 } }, clues: {}, flags: {}, clocks: {}, clocks_fired: {}, decks: {},
    money: 10, shop_sold: {}
  };
  assert.equal(跑团内核.匹配条件('money>=10', { state: st, pack: pk }), true);
  assert.equal(跑团内核.匹配条件('money>=12', { state: st, pack: pk }), false);
  const buyRes = 跑团内核.执行交易(st, pk, 'shop_1', buyIt.id, 'buy');
  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.state.money, 6);
  assert.equal(buyRes.state.shop_sold['shop_1:' + buyIt.id], 1);
  // Out of stock blocks second buy
  const buyAgain = 跑团内核.执行交易(buyRes.state, pk, 'shop_1', buyIt.id, 'buy');
  assert.equal(buyAgain.ok, false);
  // Non-sellable infinite item cannot be sold
  const sellRelic = 跑团内核.执行交易(buyRes.state, pk, 'shop_1', relicIt.id, 'sell');
  assert.equal(sellRelic.ok, false);
  // Valid sell refunds Math.floor(price * sell_rate) = 2
  const sellMed = 跑团内核.执行交易(buyRes.state, pk, 'shop_1', buyIt.id, 'sell');
  assert.equal(sellMed.ok, true);
  assert.equal(sellMed.state.money, 8);
  // @@EVT 财富 + delta_money + zero-digit contract (with credit vs anti-cheat cap)
  const evtsMoney = 跑团内核.解析AI协议('@@EVT 财富|+5|酬劳@@').evts;
  const stCapped = 跑团内核.应用白名单事件(sellMed.state, pk, evtsMoney, { hadCausal: true });
  assert.equal(stCapped.money, 11, 'Without credit, +5 is capped at smallCap=3 -> 8+3=11');
  const stCred = Object.assign({}, sellMed.state, { credit: 1 });
  const evtMoney = 跑团内核.应用白名单事件(stCred, pk, evtsMoney, { hadCausal: true });
  assert.equal(evtMoney.money, 13);
  const dm = 跑团内核.执行效果(evtMoney, pk, [{ op: 'delta_money', delta: -3 }], {});
  assert.equal(dm.nextState.money, 10);
  const ct = 跑团内核.生成契约(dm.nextState, pk, { resolution: { degree: 'success', degreeLabel: '顺利' }, hints: [] }, '采买');
  assert.equal(/[0-9０-９]/.test(Object.values(ct).join('')), false, 'Contract with currency must stay zero-digit');
  // Checkpoint roundtrip & diff
  const ck = 跑团内核.编码检查点({ state: buyRes.state, baseAid: 'a1', evtAid: 'a1', openId: 'o1' }, 'salt', pk);
  assert.ok(Buffer.byteLength(ck, 'utf8') < 1500);
  const dec = 跑团内核.解码检查点(ck, 'salt', pk);
  assert.equal(dec.state.money, 6);
  assert.equal(dec.state.shop_sold['shop_1:' + buyIt.id], 1);
  const diff = 跑团内核.计算状态差分(st, buyRes.state);
  assert.equal(diff.money, 6);
  assert.ok(diff.shop_sold && diff.shop_sold.__mapDiff && diff.shop_sold.entries['shop_1:' + buyIt.id] === 1);
  const gate = 跑团内核.校验全部(pk, 跑团进卡.计划(pk, { 含公开场景词条: true }).entries, { strictExport: true });
  assert.equal(gate.ok, true);
  // P1-1 & P1-2 regressions: item_id-only goods normalize + frontend match + clue:id shorthand & Gate 2 orphan check
  const pkNorm = 跑团内核.规范化别名(pk).pack;
  assert.equal(pkNorm.商店[0].goods[0].id, buyIt.id, '规范化别名 backfills gd.id from gd.item_id');
  const pgSrc = fs.readFileSync(path.join(ROOT, 'frontend', '总页', '跑团页.js'), 'utf8');
  assert.ok(pgSrc.includes('g.item_id === bgId'), '跑团页.js matches shop good by item_id as well as id');
  const stClue = Object.assign({}, st, { clues: { cl_x: { state: 'truth' } } });
  assert.equal(跑团内核.匹配条件('clue:cl_x', { state: stClue, pack: pk }), true);
  assert.equal(跑团内核.匹配条件('!clue:cl_x', { state: stClue, pack: pk }), false);
  const pkBadEnd = JSON.parse(JSON.stringify(pk));
  pkBadEnd.结局 = (pkBadEnd.结局 || []).concat([{ id: 'end_bad_ref', title: '坏引用', type: 'ruin', when: 'clue:missing_id', summary: 'x' }]);
  const badEndGate = 跑团内核.校验全部(pkBadEnd, [], { strictExport: false });
  assert.equal(badEndGate.ok, false, 'Gate 2 catches dangling clue:missing_id');
});

check('Test 46: 跑团场景图片与纯器乐BGM（Gate 6 人声提醒 / 编总页独占注入 trpg-media.js）', () => {
  const pk = 跑团规则库.取框架('coc7e', { 含示例: true });
  pk.场景[0].bg = '#B1';
  pk.场景[0].bgm = 'qing-bgm-op-kimi-vocal';
  pk.场景[0].ambient = '#A2';
  const gCheck = 跑团内核.校验全部(pk, 跑团进卡.计划(pk, { 含公开场景词条: false }).entries, { strictExport: true });
  assert.ok(gCheck.issues.some((x) => x.gate === 6 && x.level === 'yellow'), 'Gate 6 should flag vocal BGM warning on TRPG');
  pk.场景[0].bgm = '#A1';

  const trpgMedia = 编总页({
    卡: { character: { name: '声景测试卡', desc: '' }, 跑团模组: pk },
    写: false,
    条目们: 跑团进卡.计划(pk, { 含公开场景词条: true }).entries,
    媒体: {
      表: { '#B1': { 类型: 'image', src: 'assets/media/bg.webp' }, '#A1': { 类型: 'audio', src: 'assets/media/bgm.mp3' } },
      文件: [{ 名: 'assets/media/bg.webp', 据: Buffer.from('x') }, { 名: 'assets/media/bgm.mp3', 据: Buffer.from('y') }]
    }
  });
  const mFiles = listZipEntries(trpgMedia.包);
  assert.ok(mFiles.includes('trpg-media.js'), 'TRPG with media embeds trpg-media.js');
  assert.equal(mFiles.includes('normal-scene-audio.js'), false, 'P0-A: TRPG must exclude normal-scene-audio.js');
  assert.ok(readZipEntryText(trpgMedia.包, 'trpg-media.js').includes('window.__TRPG_MEDIA'));
});

await checkAsync('Test 47: 手机端 ?mobile=1 跑团四层构建 + 盘存 YAML 键对齐检查', async () => {
  const { 自动纠偏与构建跑团包 } = await import('../lib-world-council.mjs');
  for (const fw of ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery']) {
    const res = 自动纠偏与构建跑团包(fw, { workName: '移动团_' + fw }, { 地点们: [{ id: 's_a', 名: '雨夜站台3号', atmo: '第4节车厢灯光闪烁' }] }, { 开场白: '雨夜站台灯影摇晃。', 人物们: [], trpgPatch: {} }, {});
    assert.equal(res.check.ok, true, `Mobile TRPG ${fw} check failed`);
    assert.ok(res.check.ckptBytes < 1500);
    assert.ok(res.plan.entries.some((e) => e.content && e.content.mode === 'ejs'));
  }
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.ok(serverSrc.includes('meta.selection_hint = item.hint'), 'saveMobileEntry must write selection_hint');
  assert.ok(serverSrc.includes('meta.selection_hint_use = item.hintUse'), 'saveMobileEntry must write selection_hint_use');
  assert.ok(serverSrc.includes('meta.content_type = { mode:'), 'saveMobileEntry must write content_type');
  const mobSrc = fs.readFileSync(path.join(ROOT, 'lib-mobile-studio.mjs'), 'utf8');
  assert.ok(mobSrc.includes("cardType: 'normal'") && mobSrc.includes('hard-trpg-'), 'lib-mobile-studio must keep normal host type and TRPG diagnosis');
  const mobUiSrc = fs.readFileSync(path.join(ROOT, 'prototype', '手机极简工作台.js'), 'utf8');
  assert.ok(mobUiSrc.includes('rp.isTrpg'), '手机极简工作台 renders TRPG stats branch when rp.isTrpg is true');
  const wcSrc = fs.readFileSync(path.join(ROOT, 'lib-world-council.mjs'), 'utf8');
  assert.equal(wcSrc.includes('"when":"clue:cl_1"'), false, 'Mobile prompt template must use valid clue.cl_1==truth syntax');
  const clampRes = 自动纠偏与构建跑团包('dnd5e', { workName: 'D20钳回测试' }, { 地点们: [{ id: 's_d', 名: '地窖入口', atmo: '石阶幽暗' }] }, { 开场白: '石阶幽暗。', 人物们: [], trpgPatch: { addScenes: [{ id: 's_d', name: '地窖入口', atmo: '石阶幽暗', hotzones: [{ id: 'hz_d', label: '推开石门', skill: 'athletics', dc: 60 }] }] } }, {});
  assert.equal(clampRes.check.ok, true, 'D20 dc=60 impossible hotzone is clamped back to pass strictExport');
  const clampedHz = clampRes.pack.场景[0].hotzones.find((h) => h.id === 'hz_d');
  assert.ok(clampedHz && clampedHz.dc <= 20, 'Clamped dc stays within valid D20 range');
  assert.ok(clampRes.repairLog.some((m) => m.includes('已自动钳回常规难度')), 'repairLog records clamped zero-prob hotzone');
});

check('Test 48: Galgame 错峰语音行位-1回归 + 日语配音防方言串台校验', () => {
  const a = fs.readFileSync(path.join(ROOT, 'galgame前端项目', '页面', 'index.html'), 'utf8');
  const b = fs.readFileSync(path.join(ROOT, 'galgame', '页面', 'index.html'), 'utf8');
  assert.equal(a, b, 'galgame前端项目/页面/index.html and galgame/页面/index.html must be byte-identical');
  assert.ok(a.includes('触发台词语音(行, 行队, 行位 - 1)'), '播下一行 must pass 行位 - 1 to 触发台词语音');
  assert.equal(a.includes('触发台词语音(行, 行队, 行位);'), false, 'Old off-by-one call must not exist');
  assert.ok(a.includes('直连台词需要翻译') && a.includes('[吗们这没给么过还谢请您]') && a.includes('x-tts-translate-fallback') && a.includes('直连日译回退'), 'Frontend direct translator checks mixed-kana particles, fallback header and non-qwen fallback');
  assert.ok(a.includes('预热流式首句语音(终演)') && a.includes('for (var qi = 0; qi < 队列.length') && a.includes('mode === "cloud_http" ? 16 : Infinity') && a.includes('buf: buf') && a.includes('buf: u8.buffer'), 'Frontend preloads full turn unlimited locally on AI finish across all queued screens and preserves buf on fallback');
  const py = fs.readFileSync(path.join(ROOT, 'prototype', '内置语音包', '本地服务', 'galgame_api_server.py'), 'utf8');
  assert.ok(py.includes('1.8.3') && py.includes('_ZH_ONLY_RE') && py.includes('_PURE_KANJI_JA_KANA') && py.includes('translate_fallback') && py.includes('expose_headers=["*"]') && py.includes('Access-Control-Expose-Headers'), 'galgame_api_server.py v1.8.3 carries anti-dialect Japanese translation fixes and CORS Expose-Headers');
});

check('Test 49: 全 14 平台 TTS 直连修复回归（豆包v3/百炼SSE+WAV/Azure/WebSpeech/OpenAI净化/x-tts-priority隔离/轻译熔断）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'galgame前端项目', '页面', 'index.html'), 'utf8');
  const gw = fs.readFileSync(path.join(ROOT, 'lib-tts-gateway.mjs'), 'utf8');

  // 1. UI 3-group optgroup & 14 providers
  assert.equal((html.match(/<optgroup\b/g) || []).length >= 3, true, 'Provider dropdown uses >= 3 optgroups');
  assert.ok(html.includes('value="azure"') && html.includes('value="webspeech"'), 'Includes Azure and Web Speech options');

  // 2. Volcengine Seed-TTS 3.0 + legacy v3 CORS-clean direct connect
  assert.ok(html.includes('https://voice.cn-beijing.volces.com/api/v3/text-to-speech'), 'Volcengine defaults to Seed-TTS 3.0 endpoint');
  assert.ok(html.includes('https://openspeech.bytedance.com/api/v3/tts/unidirectional'), 'Volcengine keeps 1.0/2.0 v3 unidirectional compatibility');
  assert.ok(html.includes('"X-Api-App-Key"') && html.includes('"X-Api-Access-Key"') && html.includes('"X-Api-Resource-Id"'), 'Volcengine 1.0/2.0 uses CORS-whitelisted auth headers');
  assert.equal(html.includes('"X-Api-App-Id"'), false, 'Must NOT send CORS-blocked X-Api-App-Id header');
  assert.ok(html.includes('volcengine_v3') && html.includes('volcengine_v2') && html.includes('zh_female_vv_uranus_bigtts'), 'Includes Seed-TTS 3.0 and 2.0 uranus voice maps');

  // 3. Bailian SSE + WAV wrapper + HTTPS upgrade + language_type
  assert.ok(html.includes('"X-DashScope-SSE"') && html.includes('language_type: blLangType') && html.includes('封装PCM为WAV'), 'Bailian enables SSE, passes language_type, wraps PCM in WAV');
  assert.ok(html.includes('rawAudUrl.replace(/^http:\\/\\//i, "https://")'), 'Bailian upgrades http:// OSS URL to https://');

  // 4. MiniMax domain + emotion + 1002/1039 rate-limit retry
  assert.ok(html.includes('https://api.minimaxi.com/v1/t2a_v2') && html.includes('情绪映射MiniMax') && html.includes('mmCode === 1002 || mmCode === 1039'), 'MiniMax updates domain, maps emotion and retries on 1002/1039');

  // 5. x-tts-priority isolated strictly to qwen_local (fixes local third-party CORS preflight)
  assert.equal(html.includes('if (是本地语音引擎()) 头["x-tts-priority"]'), false, 'Old blanket x-tts-priority injection must be removed');
  assert.ok(html.includes('if (prov === "qwen_local") 头["x-tts-priority"] = 优先级;'), 'x-tts-priority only sent for qwen_local');

  // 6. OpenAI & SiliconFlow sanitized payloads + Azure + WebSpeech + Fish MsgPack + Translate circuit breaker
  assert.ok(html.includes('oaBody.instructions = 情绪描述简表[mood]'), 'OpenAI uses legal instructions field for gpt-4o-mini-tts');
  assert.ok(html.includes('model: "FunAudioLLM/CosyVoice2-0.5B", voice: spk, speed: spd, response_format: "mp3"'), 'SiliconFlow uses clean payload without language/mood');
  assert.ok(html.includes('Ocp-Apim-Subscription-Key') && html.includes('application/ssml+xml'), 'Azure sends standard SSML');
  assert.ok(html.includes('device_native') && html.includes('playbackRate = 原生调速') && html.includes('播放设备原生语音'), 'Web Speech runtime & device_native mode implemented');
  assert.ok(html.includes('application/msgpack') && html.includes('编码MsgPack(fishBody)'), 'Fish uses MsgPack for inline reference cloning');
  assert.ok(html.includes('ttsGoogle译熔断至') && html.includes('api.mymemory.translated.net'), 'Translator has Google 3-min circuit breaker and MyMemory fallback');

  // 7. lib-tts-gateway.mjs parity
  assert.ok(gw.includes("id: 'azure'") && gw.includes("id: 'webspeech'") && gw.includes('volcengine_v2') && gw.includes('api.minimaxi.com/v1/t2a_v2') && gw.includes('api/v3/tts/unidirectional'), 'lib-tts-gateway.mjs synced with new providers and v3 protocols');
  assert.equal(gw.includes("头['x-tts-priority']"), false, 'lib-tts-gateway must not send x-tts-priority to third-party local servers');
  assert.equal((gw.match(/['"]x-tts-priority['"]/g) || []).length, 2, 'Only qwen_local single & batch send x-tts-priority');

  // 8. Dynamic execution of binary/XML helpers extracted from index.html
  const mStart = html.indexOf('  function base64转字节(b64)');
  const mEnd = html.indexOf('  var tts直连译缓存 = new Map();');
  assert.ok(mStart > 0 && mEnd > mStart, 'Binary/XML helpers block found in index.html');
  const helperCode = html.slice(mStart, mEnd);
  const ctx = { Uint8Array, Uint16Array, DataView, ArrayBuffer, TextEncoder, atob: (s) => Buffer.from(s, 'base64').toString('binary'), encodeURIComponent, unescape };
  vm.runInNewContext(helperCode, ctx);

  const pcm = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const wav = ctx.封装PCM为WAV(pcm, 24000, 1, 16);
  assert.equal(wav.length, 50, 'WAV header is 44 bytes + 6 bytes PCM');
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(dv.getUint32(4, true), 42, 'RIFF chunk size = 36 + 6');
  assert.equal(dv.getUint32(24, true), 24000, 'Sample rate = 24000');
  assert.equal(dv.getUint32(40, true), 6, 'Data chunk size = 6');
  assert.equal(ctx.封装PCM为WAV(wav, 24000, 1, 16), wav, 'Already-RIFF buffer returned untouched');

  const mp = ctx.编码MsgPack({ text: 'hello', format: 'mp3', references: [{ audio: new Uint8Array([0xaa, 0xbb]), text: 'hi' }] });
  assert.ok(mp instanceof Uint8Array && mp.length > 20, 'MsgPack encodes nested object with Uint8Array binary');
  assert.equal(mp[0] & 0xf0, 0x80, 'Top-level MsgPack value is a fixmap');
  assert.ok(Buffer.from(mp).includes(Buffer.from([0xc4, 0x02, 0xaa, 0xbb])), 'MsgPack embeds binary bin8 marker + payload');

  assert.equal(ctx.转义XML(`a&b<c>"d"'e'`), 'a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;');
});

check('Test 50: 火山豆包 Seed-TTS 3.0 跨域直连与 JSONL 解码回归', () => {
  const html = fs.readFileSync(path.join(ROOT, 'galgame前端项目', '页面', 'index.html'), 'utf8');
  const gw = fs.readFileSync(path.join(ROOT, 'lib-tts-gateway.mjs'), 'utf8');

  assert.ok(html.includes('volcengine: "https://voice.cn-beijing.volces.com/api/v3/text-to-speech"'), 'Frontend default URL is Seed-TTS 3.0');
  assert.ok(html.includes('model_id: "doubao-seed-tts-3.0"') && html.includes('v30Request.searchParams.set("api_key", vk)'), 'Official frontend route supports CORS-safe Seed-TTS authentication');
  for (const vid of [
    'multi_female_vv_v3_uranus_bigtts',
    'multi_female_popo_v3_uranus_bigtts',
    'multi_female_tuanzi_v3_uranus_bigtts',
    'multi_male_fanjuanqingnian_v3_uranus_bigtts',
    'multi_male_tiancaitongsheng_v3_uranus_bigtts',
  ]) {
    assert.ok(html.includes(vid), `Frontend volcengine_v3 includes ${vid}`);
    assert.ok(gw.includes(vid), `Gateway volcengine_v3 includes ${vid}`);
  }
  assert.ok(
    gw.includes("defaultUrl: 'https://voice.cn-beijing.volces.com/api/v3/text-to-speech'") &&
    gw.includes("model_id: 'doubao-seed-tts-3.0'") &&
    gw.includes("'X-Api-Key': cleanKey"),
    'lib-tts-gateway.mjs uses Seed-TTS 3.0 defaultUrl, doubao-seed-tts-3.0 and X-Api-Key header on Node'
  );

  const mStart = html.indexOf('  function base64转字节(b64)');
  const mEnd = html.indexOf('  var tts直连译缓存 = new Map();');
  const helperCode = html.slice(mStart, mEnd);
  const ctx = { Uint8Array, Uint16Array, DataView, ArrayBuffer, TextEncoder, atob: (s) => Buffer.from(s, 'base64').toString('binary'), encodeURIComponent, unescape };
  vm.runInNewContext(helperCode, ctx);

  const seg1 = Buffer.from('ABC').toString('base64');
  const seg2 = Buffer.from('DEFG').toString('base64');
  const okJsonl = [
    JSON.stringify({ event: 'ready', session_id: 's1' }),
    JSON.stringify({ event: 'audio', audio: seg1 }),
    JSON.stringify({ event: 'audio', audio: seg2 }),
    JSON.stringify({ event: 'final', is_final: true, reason: 'TTS_STREAM_FINAL_REASON_CLOSED' }),
  ].join('\n');
  const parsedOk = ctx.解析豆包30JSONL(okJsonl);
  assert.equal(parsedOk.errMsg, '');
  assert.equal(parsedOk.chunks.length, 2);
  const joined = ctx.拼接字节数组(parsedOk.chunks);
  assert.equal(Buffer.from(joined).toString('utf8'), 'ABCDEFG');

  const errJsonl = JSON.stringify({
    event: 'error',
    error: { type: 'authentication_error', code: 'unauthorized', message: 'Invalid X-Api-Key' },
  });
  const parsedErr = ctx.解析豆包30JSONL(errJsonl);
  assert.equal(parsedErr.chunks.length, 0);
  assert.equal(parsedErr.errCode, 'unauthorized');
  assert.equal(parsedErr.errMsg, 'Invalid X-Api-Key');
});

await checkAsync('Test 51: 豆包3.0测试连接即时生效、音频onended防挂起看门狗、流式final即停与防并发踩踏回归', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'galgame前端项目', '页面', 'index.html'), 'utf8');
  const gw = fs.readFileSync(path.join(ROOT, 'lib-tts-gateway.mjs'), 'utf8');

  assert.ok(html.includes('await 播放合成语音(首角.name, 测试样句, "微笑", false, null, 标通);'), 'Test button enables voice on playback start using the selected language');
  assert.doesNotMatch(html, /await 播放合成语音\(首角\.name, 测试样句[^\n]+\n\s*标通\(\)/, 'Returning without playback must not enable voice');
  assert.ok(html.includes('["volcengine", "minimax", "elevenlabs"].indexOf(语音配置.provider) < 0'), 'Triggers prefetch only after live response on strict-rate cloud providers');
  assert.ok(html.includes('concurrent_limit_exceeded') && html.includes('voice_access_denied'), 'Frontend handles Seed-TTS 3.0 concurrency limits and voice access fallback');
  assert.ok(html.includes('tts静音解锁WAV') && html.includes('tts最近错误'), 'Includes silent WAV gesture unlock and in-game diagnostic error');
  assert.ok(gw.includes('concurrent_limit_exceeded') && gw.includes('voice_access_denied'), 'Gateway synced with Seed-TTS 3.0 concurrency retry and voice fallback');

  const mStart = html.indexOf('  function base64转字节(b64)');
  const mEnd = html.indexOf('  var tts直连译缓存 = new Map();');
  assert.ok(mStart > 0 && mEnd > mStart, 'Binary & Seed-TTS 3.0 playback helpers block found');
  const helperCode = html.slice(mStart, mEnd);
  const ctx = {
    Uint8Array, Uint16Array, DataView, ArrayBuffer, TextEncoder, TextDecoder,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    encodeURIComponent, unescape, setInterval, clearInterval,
    tts原生音频元已解锁: false,
  };
  vm.runInNewContext(helperCode, ctx);

  // 1. 读取豆包30响应 stops immediately upon event === 'final' without waiting for hanging tail
  let cancelled = false, reads = 0;
  const enc = new TextEncoder();
  const s1 = enc.encode(JSON.stringify({ event: 'ready', session_id: 's1' }) + '\n');
  const s2 = enc.encode(JSON.stringify({ event: 'audio', audio: Buffer.from('HI').toString('base64') }) + '\n');
  const s3 = enc.encode(JSON.stringify({ event: 'audio', audio: Buffer.from('JK!').toString('base64') }) + '\n' + JSON.stringify({ event: 'final', is_final: true }) + '\n');
  const mockResp = {
    body: {
      getReader() {
        return {
          async read() {
            reads++;
            if (reads === 1) return { done: false, value: s1 };
            if (reads === 2) return { done: false, value: s2 };
            if (reads === 3) return { done: false, value: s3 };
            throw new Error('Should have stopped reading right after final!');
          },
          async cancel() { cancelled = true; },
          releaseLock() {},
        };
      },
    },
  };
  const streamOut = await ctx.读取豆包30响应(mockResp);
  assert.equal(cancelled, true, 'Reader cancels immediately on final event');
  assert.equal(Buffer.from(ctx.拼接字节数组(streamOut.chunks)).toString('utf8'), 'HIJK!');

  // 2a. 等待音频播完: normal ended + 播始回调
  let startedCount = 0;
  const audioOk = {
    paused: false, ended: false, duration: 2.0, currentTime: 0, playbackRate: 1, src: '',
    onended: null, onerror: null, load() {}, pause() { this.paused = true; },
    play() {
      this.paused = false;
      setTimeout(() => { if (this.onended) this.onended(); }, 15);
      return Promise.resolve();
    },
  };
  await ctx.等待音频播完(audioOk, 'blob:ok', null, () => { startedCount++; });
  assert.equal(startedCount, 1, '播始回调 invoked on play start');
  assert.equal(ctx.tts原生音频元已解锁, true, 'Successful play marks native audio element unlocked');

  // 2b. 等待音频播完: external AbortSignal resolves cleanly without hanging
  const ac = new AbortController();
  const audioHang = {
    paused: false, ended: false, duration: 10.0, currentTime: 0.2, playbackRate: 1, src: '',
    onended: null, onerror: null, load() {}, pause() { this.paused = true; },
    play() { return Promise.resolve(); },
  };
  const hangP = ctx.等待音频播完(audioHang, 'blob:hang', ac.signal);
  setTimeout(() => ac.abort(), 20);
  await hangP;

  // 2c. 等待音频播完: Android WebView paused=true & currentTime>0 without onended resolves via watchdog (<700ms)
  const audioWebViewBug = {
    paused: false, ended: false, duration: 1.0, currentTime: 0, playbackRate: 1, src: '',
    onended: null, onerror: null, load() {}, pause() { this.paused = true; },
    play() {
      this.paused = false;
      setTimeout(() => { this.paused = true; this.currentTime = 1.0; }, 30);
      return Promise.resolve();
    },
  };
  const tStart = Date.now();
  await ctx.等待音频播完(audioWebViewBug, 'blob:wv', null);
  assert.ok(Date.now() - tStart < 900, 'Watchdog resolves WebView missing onended promptly');
});

await checkAsync('Test 52: 豆包3.0多语种、终止状态、自定义音色与连接凭据隔离', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'galgame前端项目', '页面', 'index.html'), 'utf8');
  function section(from, to) {
    const start = html.indexOf(from);
    const end = html.indexOf(to, start + from.length);
    assert.ok(start >= 0 && end > start, `Find voice source section: ${from}`);
    return html.slice(start, end);
  }
  assert.ok(html.includes('volcengine_v3_ja') && html.includes('volcengine_v3_en'));
  assert.ok(html.includes('情绪描述日表') && html.includes('情绪描述英表'));
  assert.ok(html.includes('function 创建链式超时信号'));
  assert.ok(html.includes('var 探译文 = await 直连轻译台词(探译原, 语音配置.lang)'));

  const providerKey = 'fixture-only-key';
  const customVoice = 'fixture_custom_v3_uranus_bigtts';
  const reader = new TextEncoder();
  const ctx = {
    URL, Blob, AbortController, Map, Set, Uint8Array, Uint16Array, DataView, ArrayBuffer, TextEncoder, TextDecoder,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), encodeURIComponent, unescape, setTimeout, clearTimeout,
    语音配置: { provider: 'volcengine', baseUrl: '', apiKey: providerKey, extraParam: customVoice, lang: 'ja', batchSize: 'auto', bindings: {} },
    默认TTS配置: { provider: 'qwen_local', lang: 'auto', batchSize: 'auto', bindings: {} },
    平台默认地址表: { volcengine: 'https://voice.cn-beijing.volces.com/api/v3/text-to-speech' },
    情绪描述简表: { 平静: '平静自然' }, 情绪描述日表: { 平静: '落ち着いた自然な声で' }, 情绪描述英表: { 平静: 'calm and natural tone' },
    tts缓存: new Map(), tts在途: new Map(), tts屏代次: 1, tts最近错误: '', tts云端限流降级: {},
    设置: { 音量语音: 1 }, 收集本卡角色表: () => [{ name: '试音角色', gender: '女', voiceId: 'F02' }],
    清洗前端朗读文: (s) => String(s || '').trim(), 解析字符映射: null, 是非致命异步取消: () => false,
    同步并行档位UI: () => {}, 存入语音缓存: (k, buf, mime) => ({ buf, mime, url: 'blob:ok' }),
    确保人物声线绑定: () => ({ voiceId: 'F02', gender: '女', speed: 1.0, eq: 0 }),
    计算语音缓存键: (name, text, mood) => `${name}|${text}|${mood}`,
    直连轻译台词: async (text) => text,
    fetch: async () => assert.fail('External language with a failed translation must not send a TTS request')
  };
  vm.runInNewContext([
    section('  function 脱敏TTS文本(s)', '  /* 与 lib-tts-gateway.mjs'),
    section('  var 直连预设音色表 = {', '  function 创建链式超时信号('),
    section('  function 创建链式超时信号(', '  var tts直连译缓存 = new Map();'),
    section('  function 直连台词需要翻译(', '  async function 直连轻译台词('),
    section('  function 解析直连音色(', '  function 解析台词行发声目标(')
  ].join('\n'), ctx);

  const masked = ctx.美化TTS错误(new Error(`?api_key=${providerKey}&token=fixture-token X-Api-Key: fixture-header Authorization: Bearer fixture-bearer`));
  for (const value of [providerKey, 'fixture-token', 'fixture-header', 'fixture-bearer']) assert.ok(!masked.includes(value));
  const badFinal = JSON.stringify({ event: 'final', reason: 'TTS_STREAM_FINAL_REASON_TIMEOUT' }) + '\n';
  assert.equal(ctx.解析豆包30JSONL(badFinal).errCode, 'TTS_STREAM_FINAL_REASON_TIMEOUT');
  const streaming = await ctx.读取豆包30响应({ body: { getReader() {
    let reads = 0;
    return { read: async () => reads++ ? { done: true } : { done: false, value: reader.encode(badFinal) }, cancel: async () => {}, releaseLock() {} };
  } } });
  assert.equal(streaming.errCode, 'TTS_STREAM_FINAL_REASON_TIMEOUT');
  assert.equal(streaming.chunks.length, 0);

  const opts = { priority: 'live', 严格报错: true };
  for (const [lang, name] of [['ja', '日语'], ['en', '英语']]) {
    ctx.语音配置.lang = lang;
    await assert.rejects(ctx.请求语音字节('试音角色', '今天天气不错。', '平静', opts), new RegExp('在线翻译失败.*' + name + '|' + name + '.*在线翻译失败'));
  }

  const calls = [];
  ctx.fetch = async (url, init) => {
    calls.push({ url: new URL(url), init });
    return { ok: false, status: 403, body: null, text: async () => JSON.stringify({ event: 'error', error: { code: 'voice_access_denied', message: 'no permission' } }) };
  };
  ctx.语音配置.lang = 'zh';
  await assert.rejects(ctx.请求语音字节('试音角色', '你好。', '平静', opts), /自定义音色/);
  assert.equal(calls.length, 1, 'A denied custom voice does not fall back to a preset');
  assert.ok(calls[0].url.pathname.includes(customVoice));
  assert.equal(calls[0].url.searchParams.get('api_key'), providerKey);
  assert.equal(calls[0].init.headers['X-Api-Key'], undefined);

  ctx.语音配置.baseUrl = 'https://voice-proxy.invalid/api/v3/{voice_id}/streaming?api_key=obsolete';
  await assert.rejects(ctx.请求语音字节('试音角色', '你好，代理。', '平静', opts), /自定义音色/);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url.searchParams.has('api_key'), false);
  assert.equal(calls[1].init.headers['X-Api-Key'], providerKey);
  assert.equal(calls[1].init.redirect, 'error');
});

console.log(`\nALL ${passed} TRPG SELFTEST CHECKS PASSED.`);
