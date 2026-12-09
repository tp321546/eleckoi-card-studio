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
  const v2Enc = 跑团内核.编码检查点(v2Raw, 'salt_v2');
  assert.ok(Buffer.byteLength(v2Enc, 'utf8') < 跑团内核.CKPT_MAX_BYTES, 'v:2 full late-game ckpt < 1500B');
  const v2Dec = 跑团内核.解码检查点(v2Enc, 'salt_v2');
  assert.equal(v2Dec.v, 2);
  assert.equal(v2Dec.state.clues.cl_notice.state, 'truth');
  assert.equal(v2Dec.state.clues.cl_graffiti.polluted, true);
  assert.equal(v2Dec.state.clocks_fired.clk_gaze, true);
  assert.equal(v2Dec.state.encounter.turn, 2);
  assert.equal(v2Dec.state.resources.flashlight.die, 'd6');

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
  UI.点槽({ closest: (sel) => sel === '[data-trpg-stage-confirm]' ? {} : null });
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
  assert.equal(sentCalls[1].vars.契约_必写, firstContract.契约_必写, 'Retry preserves original 契约_必写 verbatim');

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
  assert.deepEqual(npcEntry.flags, ['keyword', 'public']);
  assert.ok(npcEntry.aliases.includes('沈阿伯') && npcEntry.aliases.includes('老沈'));
  assert.ok(plan.entries.find((e) => e && e.title === '跑团·守密人演法').body.includes('绝非强制'));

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

console.log(`\nALL ${passed} TRPG SELFTEST CHECKS PASSED.`);
