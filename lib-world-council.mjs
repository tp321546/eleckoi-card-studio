/* ============================================================
   lib-world-council.mjs · 世界构筑引擎契约校验 + 事务型断点多AI评审编排
   ------------------------------------------------------------
   吸收架构评审 6 条硬约束：
     1. 权威 40 种效果原子表与严格落点/参数/依赖校验（不做模糊近义替换）；
     2. 事务型断点状态机（jobId + generation + step + inputHash + 原子写盘 + 单写者锁）；
     3. 重试当前步仅复用输入未变的已提交步骤；全部重来创建新代次；
     4. 进度严格按已提交步骤推进，不虚构百分比；
     5. 明确区分「四角色独立交叉评审」与「轻快档单轮结构校验」，绝不冒充；
     6. 纯 ESM、零外部依赖，支持 Node 22+ 独立单测。
   ============================================================ */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import vm from 'node:vm'
import { dirname, join } from 'node:path'
import { createHash, randomBytes, webcrypto } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const COUNCIL_DIR = dirname(fileURLToPath(import.meta.url))
let _trpgMods = null

export function 加载跑团模块() {
  if (_trpgMods) return _trpgMods
  const protoDir = join(COUNCIL_DIR, 'prototype')
  const sandbox = {
    console, Math, JSON, Number, String, Boolean, Array, Object,
    isFinite, isNaN, RegExp, Date, parseInt, parseFloat, Set, Map, Error, TypeError,
    crypto: webcrypto, TextEncoder, TextDecoder, Buffer, URL,
  }
  sandbox.globalThis = sandbox
  sandbox.window = sandbox
  const ctx = vm.createContext(sandbox)
  for (const fn of ['跑团内核.js', '跑团规则库.js', '跑团进卡.js']) {
    vm.runInContext(readFileSync(join(protoDir, fn), 'utf8'), ctx, { filename: fn })
  }
  _trpgMods = {
    跑团内核: sandbox.跑团内核,
    跑团规则库: sandbox.跑团规则库,
    跑团进卡: sandbox.跑团进卡,
  }
  return _trpgMods
}

/* ============================================================
   一、权威效果原子表（严格对齐 prototype/效果库.js 已接线 40 项）
   ============================================================ */
export const 效果原子表 = Object.freeze({
  /* 仅限招式 */
  伤害: { 落点: '招式', 时机: '出招命中', 必填: ['标签'], 参数: { 威力: [1, 999], 命中: [1, 100] }, 标签选项: ['物攻', '特攻', '物攻破法', '特攻破体', '真伤'] },
  连击: { 落点: '招式', 时机: '出招命中', 参数: { 次数: [1, 6] } },
  会心: { 落点: '招式', 时机: '出招命中', 参数: { 加: [0, 3], 倍: [0, 3] } },
  会心等级: { 落点: '招式', 时机: '出招命中', 隐藏: true, 参数: { 加: [1, 3] } },
  命中: { 落点: '招式', 时机: '出招命中', 参数: { 加减: [-0.5, 0.5] } },
  固定追加: { 落点: '招式', 时机: '出招命中', 参数: { 点: [1, 999] } },
  百分比伤害: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0.01, 0.3] } },
  吸血: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0, 1] } },
  自伤: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0, 1] } },
  回复: { 落点: '招式', 时机: '回合末', 参数: { 比: [0, 1] } },
  回灵: { 落点: '招式', 时机: '出招命中', 参数: { 比: [0, 1] } },
  护盾: { 落点: '招式', 时机: '出招前', 参数: { 比: [0.01, 1], 值: [1, 9999] } },
  防御: { 落点: '招式', 时机: '出招前', 参数: { 比例: [0, 0.95] } },
  能力变化: { 落点: '招式', 时机: '出招命中', 必填: ['变化'] },
  附加状态: { 落点: '招式', 时机: '出招命中', 必填: ['状态'], 依赖: '状态表', 参数: { 概率: [0, 1] } },
  临时状态: { 落点: '招式', 时机: '出招命中', 隐藏: true, 必填: ['状态'], 依赖: '状态表', 参数: { 概率: [0, 1] } },
  换人: { 落点: '招式', 时机: '出招命中' },
  一击必杀: { 落点: '招式', 时机: '出招命中' },
  自爆: { 落点: '招式', 时机: '出招前' },
  天气: { 落点: '招式', 时机: '出招前', 必填: ['天气'], 依赖: '天气表' },
  场地: { 落点: '招式', 时机: '出招前', 必填: ['场地'], 依赖: '场地表' },
  无视免疫: { 落点: '招式', 时机: '出招命中' },
  禁疗: { 落点: '招式', 时机: '出招命中', 参数: { 回合: [1, 10] } },
  清空回复: { 落点: '招式', 时机: '出招命中' },
  无视增幅: { 落点: '招式', 时机: '出招命中', 参数: { 回合: [1, 10] } },

  /* 仅限外物（装备 / 功法 / 天赋） */
  护盾系数: { 落点: '外物', 时机: '持有时', 参数: { 系数: [0, 100] } },
  每回合回复: { 落点: '外物', 时机: '持有时', 参数: { 比: [0.005, 0.5] } },
  属性乘: { 落点: '外物', 时机: '持有时', 必填: ['目标'], 参数: { 倍: [0.2, 3] } },
  属性加: { 落点: '外物', 时机: '持有时', 必填: ['目标'], 参数: { 点: [-999, 999] } },
  增伤: { 落点: '外物', 时机: '持有时', 参数: { 比例: [0, 2] } },
  减伤: { 落点: '外物', 时机: '持有时', 参数: { 比例: [0, 0.9] } },
  阵法: { 落点: '外物', 时机: '持有时', 参数: { 每多一个: [0, 1] } },
  加速: { 落点: '外物', 时机: '持有时', 参数: { 倍: [1, 5] } },
  瞬移: { 落点: '外物', 时机: '持有时', 参数: { 固定档: [0, 4] } },
  福缘: { 落点: '外物', 时机: '持有时', 必填: ['档'], 档选项: ['微福', '小福', '厚福', '洪福', '天眷'] },
  保命: { 落点: '外物', 时机: '持有时' },

  /* 招式与外物/使用两用 */
  反伤: { 落点: '两者', 时机: '被打中', 参数: { 比: [0, 1] } },
  恢复灵力: { 落点: '两者', 时机: '使用', 参数: { 点: [0, 9999], 比: [0, 1] } },

  /* 仅限使用（丹药 / 消耗品） */
  经验效率: { 落点: '使用', 时机: '使用', 参数: { 倍: [1, 2.1], 剩余: [1, 99] } },
  解毒: { 落点: '使用', 时机: '使用' },
})

export const 世界体量底线表 = Object.freeze({
  starter: {
    名: '轻快起步',
    职业: 3, 招式: 12, 特殊规则招式: 2, 功法: 4, 装备: 8, 道具: 6, 状态: 4, 人物: 4, 地点: 4, 事件: 4,
  },
  standard: {
    名: '标准冒险',
    职业: 5, 招式: 24, 特殊规则招式: 5, 功法: 8, 装备: 18, 道具: 12, 状态: 6, 人物: 8, 地点: 6, 事件: 8,
  },
  rich: {
    名: '丰富大世界',
    职业: 8, 招式: 48, 特殊规则招式: 10, 功法: 16, 装备: 36, 道具: 24, 状态: 8, 人物: 14, 地点: 10, 事件: 12,
  },
})

export const 特殊规则效果集合 = new Set([
  '禁疗', '清空回复', '无视增幅', '无视免疫', '天气', '场地', '换人',
  '护盾', '防御', '反伤', '自伤', '吸血', '连击', '固定追加', '百分比伤害',
  '一击必杀', '自爆', '阵法', '保命', '瞬移', '加速', '护盾系数',
])

/* ============================================================
   四大题材极致精简「去 AI 味」常驻演法（每套 ~110 字 ≈ 85 Token）
   严禁塞入数百字长篇写作教程，每卡按题材仅注入对应 1 套。
   ============================================================ */
export const 四大题材极简演法表 = Object.freeze({
  anime: {
    id: 'anime',
    名: '二次元 / Galgame',
    正文: '【演法】先想角色此刻心情再开口，用动作停顿演情绪，不代作者念道理。禁抖机灵金句、禁「以前…现在…/往后…」套话、禁电报式硬短句。保留口语停顿、轻笑与犹疑；不擅自释怀破防，不写无关路人凑热闹；严格守本卡称呼与在场名单。',
  },
  urban_cn: {
    id: 'urban_cn',
    名: '现代国内都市',
    正文: '【演法】像真实国内当代人聊天，带生活气息与口语血肉，别端着像翻译腔或播音腔。先代入当下处境与顾虑再说话，该含糊、客套、叹气、打岔就自然留白；禁鸡汤金句、禁煽情排比、禁「以前…现在…」模板，不硬拗段子，按现实分寸推进关系。',
  },
  cultivation: {
    id: 'cultivation',
    名: '修仙 / 仙侠',
    正文: '【演法】用自然浅白古韵写活人，忌现代网梗与翻译腔，也忌堆砌空洞辞藻与打油诗。先立角色修为、立场与利害算计再出言：高阶克制留余地，散修谨慎护身家；禁动辄「区区/蝼蚁/天道无情」脸谱喊话，禁三句讲道理就立地顿悟或倒贴。',
  },
  fantasy_magic: {
    id: 'fantasy_magic',
    名: '西幻 / 魔法',
    正文: '【演法】贴合剑与魔法世界观与阶层口吻，保留克制异域质感，忌尬译腔（「哦我的老天」）与现代职场/网游黑话。先按阵营、信仰与当下处境开口：施法与冒险重代价与细节，禁空喊「命运/羁绊/光明必胜」口号，禁嘴炮感化敌对者。',
  },
})

export function 是否需要战斗数值设计(cardType) {
  return ['generic', 'cultivation'].includes(String(cardType || '').trim().toLowerCase())
}

export function 判定题材演法({ cardType = '', baseArchetype = '', coreThemes = [], input = '', styleGenre = '' } = {}) {
  const 显式 = String(styleGenre || '').trim().toLowerCase()
  if (显式 && 四大题材极简演法表[显式]) return 四大题材极简演法表[显式]
  const 卡型 = String(cardType || '').trim().toLowerCase()
  const 合文 = [
    baseArchetype,
    ...(Array.isArray(coreThemes) ? coreThemes : []),
    String(input || '').slice(0, 1200),
  ].filter(Boolean).join(' ')
  if (卡型 === 'cultivation' || /(?:修仙|仙侠|修真|灵根|金丹|元婴|筑基|炼气|宗门|道友|渡劫|飞升|剑修|丹药|玄幻古风)/.test(合文)) {
    return 四大题材极简演法表.cultivation
  }
  if (/(?:魔法|魔导|法师|魔力|精灵|龙族|魔王|圣骑士|冒险者公会|地下城|异世界转生|西幻|剑与魔法|哥布林|巫师|魔杖|领主|教会|骑士团)/.test(合文)) {
    return 四大题材极简演法表.fantasy_magic
  }
  if (/(?:现代都市|国内都市|职场|加班|外卖|地铁|小区|合租|房东|老板|体制内|相亲|老家|夜市|大排档|县城|沪|京|粤|川渝|国内当代|现实向)/.test(合文) && 卡型 !== 'pokemon') {
    return 四大题材极简演法表.urban_cn
  }
  if (卡型 === 'galgame' || 卡型 === 'pokemon' || /(?:二次元|动漫|番剧|轻小说|学园|社团|广播部|侍奉部|学姐|学妹|青梅竹马|傲娇|galgame|宝可梦)/i.test(合文)) {
    return 四大题材极简演法表.anime
  }
  return 四大题材极简演法表.urban_cn
}

/* ============================================================
   二、严格效果原子校验器（绝不做模糊近义替换，不合法明确报错）
   ============================================================ */
export function 校验单条效果(效果, 落点, 世界上下文 = {}) {
  const 错 = []
  if (!效果 || typeof 效果 !== 'object') {
    return ['效果条目必须是对象']
  }
  const 类型 = String(效果.类型 || '').trim()
  const 规 = 效果原子表[类型]
  if (!规) {
    return [`未知效果类型「${类型 || '(空)'}」：不在引擎已接线的 40 种效果原子白名单内，拒绝静默忽略`]
  }
  const 期望落点 = String(落点 || '招式')
  const 允许 = 规.落点 === 期望落点 ||
    (规.落点 === '两者' && (期望落点 === '招式' || 期望落点 === '外物' || 期望落点 === '使用'))
  if (!允许) {
    错.push(`效果「${类型}」的引擎落点是「${规.落点}」，不能绑在「${期望落点}」上`)
  }
  if (Array.isArray(规.必填)) {
    for (const k of 规.必填) {
      const v = 效果[k]
      if (v == null || (typeof v === 'string' && !v.trim()) || (typeof v === 'object' && !Object.keys(v).length)) {
        错.push(`效果「${类型}」缺少必填参数「${k}」`)
      }
    }
  }
  if (规.标签选项 && 效果.标签 && !规.标签选项.includes(效果.标签)) {
    错.push(`效果「${类型}」的标签「${效果.标签}」非法，仅允许：${规.标签选项.join('/')}`)
  }
  if (规.档选项 && 效果.档 && !规.档选项.includes(效果.档)) {
    错.push(`效果「${类型}」的档位「${效果.档}」非法，仅允许：${规.档选项.join('/')}`)
  }
  if (规.参数) {
    for (const [k, [min, max]] of Object.entries(规.参数)) {
      if (效果[k] === undefined || 效果[k] === null || 效果[k] === '') continue
      const n = Number(效果[k])
      if (!Number.isFinite(n) || n < min || n > max) {
        错.push(`效果「${类型}」的参数「${k}=${效果[k]}」超出引擎合法区间 [${min}, ${max}]`)
      }
    }
  }
  if (规.依赖 === '状态表' && 效果.状态) {
    const 状态集 = 世界上下文.状态集 instanceof Set ? 世界上下文.状态集 : new Set()
    if (状态集.size > 0 && !状态集.has(String(效果.状态).trim())) {
      错.push(`效果「${类型}」引用了未在世界状态表定义的状态「${效果.状态}」`)
    }
  }
  if (规.依赖 === '天气表' && 效果.天气) {
    const 天气集 = 世界上下文.天气集 instanceof Set ? 世界上下文.天气集 : new Set()
    if (!天气集.has(String(效果.天气).trim())) {
      错.push(`效果「天气」依赖世界定义中的天气表，当前世界未定义天气「${效果.天气}」`)
    }
  }
  if (规.依赖 === '场地表' && 效果.场地) {
    const 场地集 = 世界上下文.场地集 instanceof Set ? 世界上下文.场地集 : new Set()
    if (!场地集.has(String(效果.场地).trim())) {
      错.push(`效果「场地」依赖世界定义中的场地表，当前世界未定义场地「${效果.场地}」`)
    }
  }
  return 错
}

export function 校验世界与招式契约(草案, { 档位 = 'starter' } = {}) {
  const 严重错 = []
  const 提醒 = []
  const 世界 = 草案?.世界定义 || {}
  const 状态集 = new Set((Array.isArray(世界.状态们) ? 世界.状态们 : []).map(x => String(x?.名 || x?.id || '').trim()).filter(Boolean))
  const 天气集 = new Set((Array.isArray(世界.天气们) ? 世界.天气们 : []).map(x => String(x?.名 || x?.id || x || '').trim()).filter(Boolean))
  const 场地集 = new Set((Array.isArray(世界.场地们) ? 世界.场地们 : []).map(x => String(x?.名 || x?.id || x || '').trim()).filter(Boolean))
  const 上下文 = { 状态集, 天气集, 场地集 }

  const 招式们 = Array.isArray(草案?.招式们) ? 草案.招式们 : []
  let 特殊规则招式数 = 0
  for (const m of 招式们) {
    const 名 = String(m?.名 || m?.id || '未命名招式')
    const 效果们 = Array.isArray(m?.效果) ? m.效果 : []
    if (效果们.some(e => 特殊规则效果集合.has(String(e?.类型 || '')))) 特殊规则招式数++
    for (const e of 效果们) {
      for (const err of 校验单条效果(e, '招式', 上下文)) {
        严重错.push(`招式「${名}」：${err}`)
      }
    }
  }
  for (const g of (Array.isArray(草案?.装备们) ? 草案.装备们 : []).concat(Array.isArray(草案?.功法们) ? 草案.功法们 : [])) {
    const 名 = String(g?.名 || g?.id || '未命名外物')
    for (const e of (Array.isArray(g?.效果) ? g.效果 : [])) {
      for (const err of 校验单条效果(e, '外物', 上下文)) {
        严重错.push(`外物「${名}」：${err}`)
      }
    }
  }
  for (const it of (Array.isArray(草案?.道具们) ? 草案.道具们 : [])) {
    const 名 = String(it?.名 || it?.id || '未命名道具')
    for (const e of (Array.isArray(it?.效果) ? it.效果 : [])) {
      const 落点 = 效果原子表[String(e?.类型 || '')]?.落点 === '招式' ? '招式' : '使用'
      for (const err of 校验单条效果(e, 落点, 上下文)) {
        严重错.push(`道具「${名}」：${err}`)
      }
    }
  }

  const 底线 = 世界体量底线表[档位] || 世界体量底线表.starter
  const 统计 = {
    职业: (Array.isArray(世界.职业表) ? 世界.职业表.length : 0) || (Array.isArray(草案?.职业们) ? 草案.职业们.length : 0),
    招式: 招式们.length,
    特殊规则招式: 特殊规则招式数,
    功法: Array.isArray(草案?.功法们) ? 草案.功法们.length : 0,
    装备: Array.isArray(草案?.装备们) ? 草案.装备们.length : 0,
    道具: Array.isArray(草案?.道具们) ? 草案.道具们.length : 0,
    状态: 状态集.size,
    人物: Array.isArray(草案?.人物们) ? 草案.人物们.length : 0,
    地点: Array.isArray(草案?.地点们) ? 草案.地点们.length : 0,
    事件: Array.isArray(草案?.事件们) ? 草案.事件们.length : 0,
  }
  if (草案?.模式 === 'create_new_world') {
    for (const [k, minVal] of Object.entries(底线)) {
      if (k === '名') continue
      if (统计[k] < minVal) {
        提醒.push(`${底线.名}体量偏少：${k} 当前 ${统计[k]}，建议 ≥ ${minVal}`)
      }
    }
  }
  return { ok: 严重错.length === 0, 严重错, 提醒, 统计 }
}

/* ============================================================
   二点五、0-Token 引擎契约自动纠偏器（把 LLM 常见小笔误当场修合法，
   杜绝因单条装备/招式参数越界或落点写偏导致整条流水线打回重跑烧钱）
   ============================================================ */
const 效果类型别名表 = Object.freeze({
  物理伤害: '伤害', 法术伤害: '伤害', 攻击: '伤害', 造成伤害: '伤害', 真伤: '伤害', 真实伤害: '伤害',
  暴击: '会心', 暴击率: '会心', 暴击伤害: '会心', 多次攻击: '连击', 多段攻击: '连击',
  治疗: '回复', 回血: '回复', 恢复生命: '回复', 生命恢复: '回复', 恢复: '回复',
  回蓝: '回灵', 恢复法力: '回灵', 灵力恢复: '恢复灵力',
  吸取: '吸血', 生命偷取: '吸血', 加盾: '护盾', 护甲: '护盾', 格挡: '防御', 减免: '减伤',
  附加异常: '附加状态', 施加状态: '附加状态', 异常状态: '附加状态',
  攻击加成: '属性加', 防御加成: '属性加', 属性提升: '属性加', 属性加成: '属性加',
  伤害提升: '增伤', 伤害加成: '增伤', 伤害减免: '减伤', 持续回复: '每回合回复', 回合回血: '每回合回复',
  反弹: '反伤', 反震: '反伤', 驱散中毒: '解毒', 净化: '解毒', 经验加成: '经验效率',
})

const 伤害标签归一表 = Object.freeze({
  物攻: '物攻', 物理: '物攻', 物理攻击: '物攻', 物理伤害: '物攻', 斩击: '物攻', 打击: '物攻', 体术: '物攻', 近战: '物攻',
  特攻: '特攻', 法术: '特攻', 魔法: '特攻', 灵力: '特攻', 元素: '特攻', 远程: '特攻', 精神: '特攻', 法攻: '特攻', 特殊: '特攻',
  物攻破法: '物攻破法', 破法: '物攻破法', 物破: '物攻破法',
  特攻破体: '特攻破体', 破体: '特攻破体', 破甲: '特攻破体', 穿甲: '特攻破体', 法破: '特攻破体',
  真伤: '真伤', 真实伤害: '真伤', 固伤: '真伤', 真实: '真伤',
})

const 比例型参数集合 = new Set(['比', '比例', '概率', '每多一个'])

export function 自动修复世界与招式契约(草案 = {}) {
  const 修复日志 = []
  const 世界 = (草案.世界定义 && typeof 草案.世界定义 === 'object') ? 草案.世界定义 : {}
  if (!Array.isArray(世界.状态们)) 世界.状态们 = []
  const 状态集 = new Set(世界.状态们.map(x => String(x?.名 || x?.id || '').trim()).filter(Boolean))
  const 天气集 = new Set((Array.isArray(世界.天气们) ? 世界.天气们 : []).map(x => String(x?.名 || x?.id || x || '').trim()).filter(Boolean))
  const 场地集 = new Set((Array.isArray(世界.场地们) ? 世界.场地们 : []).map(x => String(x?.名 || x?.id || x || '').trim()).filter(Boolean))
  const 首属性 = String(世界.属性们?.[0]?.名 || '力量').trim() || '力量'

  function 夹紧参数(e, 规, 项名) {
    if (!规.参数) return
    for (const [k, [min, max]] of Object.entries(规.参数)) {
      if (e[k] === undefined || e[k] === null || e[k] === '') continue
      let n = Number(e[k])
      if (!Number.isFinite(n)) {
        delete e[k]
        修复日志.push(`${项名}：移除非数字参数 ${e.类型}.${k}`)
        continue
      }
      if (比例型参数集合.has(k) && max <= 2 && n > max && n <= 100) {
        n = Number((n / 100).toFixed(4))
        修复日志.push(`${项名}：${e.类型}.${k} 由百分数自动换算为 ${n}`)
      }
      if (n < min || n > max) {
        const clamped = Math.min(max, Math.max(min, n))
        修复日志.push(`${项名}：${e.类型}.${k}=${n} 自动夹紧至 ${clamped}`)
        n = clamped
      }
      e[k] = n
    }
  }

  function 修正单条效果(原效果, 期望落点, 项名) {
    if (!原效果 || typeof 原效果 !== 'object') return null
    const e = { ...原效果 }
    let 类型 = String(e.类型 || '').trim()
    if (!类型) return null

    /* 1) 别名归一 */
    if (!效果原子表[类型] && 效果类型别名表[类型]) {
      const 原 = 类型
      类型 = 效果类型别名表[类型]
      e.类型 = 类型
      if (原 === '真伤' || 原 === '真实伤害') e.标签 = '真伤'
      else if (原 === '法术伤害') e.标签 = e.标签 || '特攻'
      修复日志.push(`${项名}：效果类型「${原}」自动归一为「${类型}」`)
    }
    /* 若 AI 直接把已定义状态名（如「灼烧」「中毒」）当类型写了，转为附加状态 */
    if (!效果原子表[类型] && 期望落点 === '招式' && 状态集.has(类型)) {
      修复日志.push(`${项名}：效果「${类型}」自动转为「附加状态」`)
      e.状态 = 类型
      e.类型 = '附加状态'
      e.概率 = e.概率 ?? 0.5
      e.目标 = e.目标 || '敌方'
      类型 = '附加状态'
    }

    let 规 = 效果原子表[类型]
    if (!规) {
      修复日志.push(`${项名}：移除引擎未接线的无效效果「${类型}」`)
      return null
    }

    /* 2) 落点纠偏（外物/道具误用招式原子时的无损转换） */
    const 落点合法 = (r, 期望) => r.落点 === 期望 || (r.落点 === '两者' && (期望 === '招式' || 期望 === '外物' || 期望 === '使用'))
    if (!落点合法(规, 期望落点)) {
      if (期望落点 === '外物') {
        if (类型 === '回复') {
          e.类型 = '每回合回复'
          e.比 = e.比 ?? e.比例 ?? 0.05
          修复日志.push(`${项名}：外物「回复」自动转为「每回合回复」`)
        } else if (类型 === '护盾') {
          e.类型 = '护盾系数'
          e.系数 = e.系数 ?? 10
          修复日志.push(`${项名}：外物「护盾」自动转为「护盾系数」`)
        } else if (类型 === '防御') {
          e.类型 = '减伤'
          e.比例 = e.比例 ?? 0.15
          修复日志.push(`${项名}：外物「防御」自动转为「减伤」`)
        } else if (类型 === '能力变化') {
          const 变 = (e.变化 && typeof e.变化 === 'object') ? Object.entries(e.变化)[0] : null
          e.类型 = '属性加'
          e.目标 = 变 ? 变[0] : 首属性
          e.点 = 变 ? (Number(变[1]) * 10 || 10) : 10
          delete e.变化
          修复日志.push(`${项名}：外物「能力变化」自动转为「属性加」`)
        } else if (类型 === '回灵') {
          e.类型 = '恢复灵力'
          修复日志.push(`${项名}：外物「回灵」自动转为「恢复灵力」`)
        } else {
          修复日志.push(`${项名}：移除外物不兼容的「${类型}」效果`)
          return null
        }
        类型 = e.类型
        规 = 效果原子表[类型]
      } else if (期望落点 === '使用') {
        if (类型 === '回灵') {
          e.类型 = '恢复灵力'
          类型 = '恢复灵力'
          规 = 效果原子表[类型]
          修复日志.push(`${项名}：道具「回灵」自动转为「恢复灵力」`)
        } else if (规.落点 !== '招式') {
          修复日志.push(`${项名}：移除道具不兼容的「${类型}」效果`)
          return null
        }
      } else if (期望落点 === '招式') {
        if (类型 === '每回合回复') {
          e.类型 = '回复'
          修复日志.push(`${项名}：招式「每回合回复」自动转为「回复」`)
        } else if (类型 === '减伤') {
          e.类型 = '防御'
          修复日志.push(`${项名}：招式「减伤」自动转为「防御」`)
        } else if (类型 === '属性加' || 类型 === '属性乘') {
          const 键 = String(e.目标 || 首属性)
          e.类型 = '能力变化'
          e.目标 = '自身'
          e.变化 = { [键]: 1 }
          修复日志.push(`${项名}：招式「${类型}」自动转为「能力变化」`)
        } else {
          修复日志.push(`${项名}：移除招式不兼容的「${类型}」效果`)
          return null
        }
        类型 = e.类型
        规 = 效果原子表[类型]
      }
    }

    /* 3) 枚举与必填字段自动补全 */
    if (类型 === '伤害') {
      const 原标 = String(e.标签 || '').trim()
      e.标签 = 伤害标签归一表[原标] || '物攻'
      if (原标 !== e.标签) 修复日志.push(`${项名}：伤害标签「${原标 || '空'}」自动修正为「${e.标签}」`)
      if (e.威力 == null) e.威力 = 60
      if (e.命中 == null) e.命中 = 95
    }
    if (类型 === '能力变化' && (!e.变化 || typeof e.变化 !== 'object' || !Object.keys(e.变化).length)) {
      e.变化 = { [首属性]: 1 }
      e.目标 = e.目标 || '自身'
      修复日志.push(`${项名}：能力变化补全默认变化`)
    }
    if ((类型 === '属性加' || 类型 === '属性乘') && !String(e.目标 || '').trim()) {
      e.目标 = 首属性
      if (类型 === '属性加' && e.点 == null) e.点 = 10
      if (类型 === '属性乘' && e.倍 == null) e.倍 = 1.15
    }
    if (类型 === '福缘' && (!e.档 || !规.档选项.includes(e.档))) {
      e.档 = '小福'
    }
    if (类型 === '附加状态' || 类型 === '临时状态') {
      const 态 = String(e.状态 || '').trim()
      if (!态) {
        const 首个 = [...状态集][0]
        if (!首个) return null
        e.状态 = 首个
      } else if (!状态集.has(态)) {
        状态集.add(态)
        世界.状态们.push({
          id: 态,
          名: 态,
          类型: '负面',
          每回合: { 固定: null, 比例: 0.06, 递增: null },
          属性乘: {},
          禁行动: false,
          可叠: false,
          层上限: 3,
          可感知: `陷入${态}状态`,
        })
        修复日志.push(`${项名}：自动向世界状态表补登「${态}」`)
      }
      if (e.概率 == null) e.概率 = 0.5
    }
    if (类型 === '天气') {
      const 天 = String(e.天气 || '').trim()
      if (!天 || !天气集.has(天)) {
        修复日志.push(`${项名}：当前世界未定义天气「${天 || '空'}」，已安全移除该天气效果`)
        return null
      }
    }
    if (类型 === '场地') {
      const 场 = String(e.场地 || '').trim()
      if (!场 || !场地集.has(场)) {
        修复日志.push(`${项名}：当前世界未定义场地「${场 || '空'}」，已安全移除该场地效果`)
        return null
      }
    }

    /* 4) 参数数值夹紧与百分数换算 */
    夹紧参数(e, 规, 项名)
    return e
  }

  for (const m of (Array.isArray(草案.招式们) ? 草案.招式们 : [])) {
    if (!m || typeof m !== 'object') continue
    const 名 = `招式「${m.名 || m.id || '未命名'}」`
    const 原 = Array.isArray(m.效果) ? m.效果 : []
    const 修 = 原.map(e => 修正单条效果(e, '招式', 名)).filter(Boolean)
    if (!修.length && 原.length) {
      修.push({ 类型: '伤害', 威力: 55, 标签: '物攻', 命中: 95 })
      修复日志.push(`${名}：原效果均不合法，已补齐基础物攻伤害`)
    }
    m.效果 = 修
  }
  for (const g of (Array.isArray(草案.装备们) ? 草案.装备们 : []).concat(Array.isArray(草案.功法们) ? 草案.功法们 : [])) {
    if (!g || typeof g !== 'object') continue
    const 名 = `外物「${g.名 || g.id || '未命名'}」`
    const 原 = Array.isArray(g.效果) ? g.效果 : []
    g.效果 = 原.map(e => (e && e.能力) ? e : 修正单条效果(e, '外物', 名)).filter(Boolean)
  }
  for (const it of (Array.isArray(草案.道具们) ? 草案.道具们 : [])) {
    if (!it || typeof it !== 'object') continue
    const 名 = `道具「${it.名 || it.id || '未命名'}」`
    const 原 = Array.isArray(it.效果) ? it.效果 : []
    it.效果 = 原.map(e => {
      if (e && e.能力) return e
      const 落点 = 效果原子表[String(e?.类型 || '')]?.落点 === '招式' ? '招式' : '使用'
      return 修正单条效果(e, 落点, 名)
    }).filter(Boolean)
  }
  return { 修复日志 }
}

/* ============================================================
   三、事务型断点状态机（jobId + generation + step + inputHash）
   ============================================================ */
export const 手机制卡步骤表 = Object.freeze([
  { id: 'world_decision', 序号: 1, 标题: '判定世界构筑策略', 说明: '分析原文/想法，判定复用相似世界观扩展或全新造一个世界' },
  { id: 'world_architect', 序号: 2, 标题: '世界总架构师定骨架', 说明: '确立核心法则、成长体系、属性派生、元素克制、职业与地理势力' },
  { id: 'combat_designer', 序号: 3, 标题: '战斗与数值师造体系', 说明: '生成招式、功法、装备、道具、状态表与引擎可运行特殊规则招式' },
  { id: 'narrative_writer', 序号: 4, 标题: '叙事编剧写活人开场', 说明: '编写队友/对手/NPC、可玩地点事件导图与第一屏沉浸开场白' },
  { id: 'council_review', 序号: 5, 标题: '世界评审会交叉质检', 说明: '独立交叉审校设定与数值冲突、强制校验 40 种效果原子落点' },
  { id: 'commit_project', 序号: 6, 标题: '写入工程并完成体检', 说明: '落盘独立工作台工程、绑定手机友好前端并完成成品打包准备' },
])

export function 手机制卡步骤元数据(params = {}) {
  if (!params.跑团一键模式) return 手机制卡步骤表
  const deep = params.跑团一键模式 === 'deep'
  const captions = [
    ['采用作者所选跑团框架', '按选定规则与题材立项'],
    ['场景与人物', deep ? '读取原文，产出场景、人物和各工位所需的标识' : '复用程序底座，交给一轮模组写作'],
    ['机制配置', deep ? '根据场景标识独立设计资源、威胁与道具' : '沿用内置属性、技能和资源'],
    ['谜团与事件', deep ? '根据场景标识独立写线索、热点、结局与开场' : '一轮完成场景、谜团、人物和开场'],
    ['检验与修订', deep ? '程序检查，按需交给模型定点审阅' : '程序检查开场、门槛与线索闭环'],
    ['保存工程与双件', '编译玩家 PNG 和可编辑工程 ZIP'],
  ]
  return 手机制卡步骤表.map((step, i) => ({ ...step, 标题: captions[i][0], 说明: captions[i][1] }))
}

export function 算输入指纹(payload) {
  return createHash('sha256').update(JSON.stringify(payload || {})).digest('hex').slice(0, 16)
}

function 原子写JSON(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = filePath + '.tmp.' + process.pid + '.' + Date.now()
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
  renameSync(tmp, filePath)
}

export function 创建事务任务仓(storeFile) {
  let 正在写 = false

  function 读取() {
    try {
      if (!existsSync(storeFile)) return null
      const j = JSON.parse(readFileSync(storeFile, 'utf8'))
      return j && typeof j === 'object' ? j : null
    } catch {
      return null
    }
  }

  function 新建任务({ 输入, 世界模式 = 'auto', 卡型 = 'auto', 跑团框架 = '', 跑团一键模式 = '', 跑团主题 = '', 档位 = 'standard', 开启深度评审 = true, 内置场景包 = '', 模型信息 = null }) {
    const 旧 = 读取()
    const generation = (旧 && Number.isInteger(旧.generation) ? 旧.generation : 0) + 1
    const params = {
      输入,
      世界模式,
      卡型,
      ...(卡型 === 'trpg' ? { 跑团框架: 跑团框架 || 'coc7e' } : {}),
      ...(卡型 === 'trpg' && 跑团一键模式 ? { 跑团一键模式, 跑团主题 } : {}),
      档位,
      开启深度评审,
      内置场景包,
    }
    const inputHash = 算输入指纹(params)
    const job = {
      jobId: 'mw_' + randomBytes(6).toString('hex'),
      generation,
      inputHash,
      status: 'running',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      params,
      modelInfo: 模型信息,
      currentStep: 手机制卡步骤表[0].id,
      completedSteps: [],
      steps: Object.fromEntries(手机制卡步骤元数据(params).map(s => [s.id, {
        id: s.id, 序号: s.序号, 标题: s.标题, status: 'pending', attempts: 0, failCount: 0, error: null, output: null, updatedAt: null,
      }])),
      councilNotes: [],
      error: null,
      resultProject: null,
      importedCharacter: null,
    }
    原子写JSON(storeFile, job)
    return job
  }

  function 提交步骤(jobId, generation, stepId, { status, output = undefined, error = null, councilNote = '', 重置后续 = false, 仅重置步骤 = null }) {
    if (正在写) throw new Error('任务状态正被写入，请稍后重试')
    正在写 = true
    try {
      const cur = 读取()
      if (!cur || cur.jobId !== jobId || cur.generation !== generation) {
        return { accepted: false, reason: 'stale_generation' }
      }
      const st = cur.steps[stepId]
      if (!st) return { accepted: false, reason: 'unknown_step' }
      st.status = status
      st.error = error
      if (status === 'running') st.attempts = (Number(st.attempts) || 0) + 1
      if (status === 'error') st.failCount = (Number(st.failCount) || 0) + 1
      if (output !== undefined) st.output = output
      st.updatedAt = new Date().toISOString()
      if (councilNote) {
        cur.councilNotes = [...(cur.councilNotes || []), { stepId, 标题: st.标题, 摘要: councilNote, at: st.updatedAt }]
      }
      if (status === 'error' && (Array.isArray(仅重置步骤) ? 仅重置步骤.length > 0 : 重置后续)) {
        /* 精确失活策略：默认绝不误删已完成的叙事开场白（narrative_writer）！
           仅当调用方显式传 仅重置步骤 时只重置目标步与受影响步；旧 重置后续=true 也默认保护已完成的 narrative_writer（除非失败步本身是 narrative_writer）。 */
        const 待失活 = Array.isArray(仅重置步骤)
          ? 仅重置步骤.filter(id => cur.steps[id] && id !== stepId)
          : 手机制卡步骤表.slice(st.序号).map(s => s.id).filter(id => !(id === 'narrative_writer' && stepId !== 'narrative_writer' && cur.steps[id]?.status === 'done'))
        if (!cur.params?.跑团一键模式) st.output = null
        for (const id of 待失活) {
          Object.assign(cur.steps[id], { status: 'pending', error: null, output: null, updatedAt: null })
        }
        const 已清除 = new Set([stepId, ...待失活])
        cur.councilNotes = (cur.councilNotes || []).filter(note => !已清除.has(note.stepId))
        cur.resultProject = null
      }
      cur.completedSteps = 手机制卡步骤表.filter(s => cur.steps[s.id]?.status === 'done').map(s => s.id)
      if (status === 'error') {
        cur.status = 'error'
        cur.currentStep = stepId
        cur.error = { stepId, 序号: st.序号, 标题: st.标题, ...(typeof error === 'object' && error ? error : { message: String(error || '步骤执行失败') }) }
      } else if (status === 'done') {
        if (stepId === 'commit_project') cur.resultProject = st.output
        cur.error = null
        const nextStep = 手机制卡步骤表.find(s => cur.steps[s.id]?.status !== 'done')
        if (nextStep) {
          cur.currentStep = nextStep.id
          cur.status = 'running'
        } else {
          cur.currentStep = null
          cur.status = 'done'
        }
      } else if (status === 'running') {
        cur.status = 'running'
        cur.currentStep = stepId
        cur.error = null
      }
      cur.updatedAt = new Date().toISOString()
      原子写JSON(storeFile, cur)
      return { accepted: true, job: cur }
    } finally {
      正在写 = false
    }
  }

  function 标记交付结果(jobId, generation, patch) {
    const cur = 读取()
    if (!cur || cur.jobId !== jobId || cur.generation !== generation) return null
    Object.assign(cur, patch, { updatedAt: new Date().toISOString() })
    原子写JSON(storeFile, cur)
    return cur
  }

  function 可续跑步骤列表(job, inputHash) {
    if (!job || job.inputHash !== inputHash) return []
    const ok = []
    for (const s of 手机制卡步骤表) {
      if (job.steps[s.id]?.status === 'done' && job.steps[s.id]?.output != null) ok.push(s.id)
      else break
    }
    return ok
  }

  return { 读取, 新建任务, 提交步骤, 标记交付结果, 可续跑步骤列表 }
}

/* ============================================================
   四、多角色提示词构造器与 JSON 提取器
   ============================================================ */
export function 剥离思考块(text) {
  let s = String(text || '').replace(/^\uFEFF/, '').trim()
  if (!s) return { 净文: '', 有未闭合思考: false }
  // 剥离已闭合的推理标签（兼容 <think>、<thinking>、<thought> 及 ◁think▷ 变体）
  s = s
    .replace(/<(?:think|thinking|thought)\b[^>]*>[\s\S]*?<\/(?:think|thinking|thought)>/gi, '\n')
    .replace(/◁think▷[\s\S]*?◁\/think▷/gi, '\n')
    .trim()
  // 检测未闭合的思考起始标签（常见于 max_tokens 在思考阶段耗尽）
  const unclosed = /<(?:think|thinking|thought)\b[^>]*>|◁think▷/i.exec(s)
  if (unclosed) {
    const before = s.slice(0, unclosed.index).trim()
    return { 净文: before, 有未闭合思考: true }
  }
  return { 净文: s, 有未闭合思考: false }
}

function 修复轻度JSON语法(raw) {
  const src = String(raw || '').trim()
  if (!src) return ''
  // 第一遍：字符串字面量内转义裸换行/制表/控制字符；字符串外剥离 // 与 /* */ 注释
  let out = ''
  let inStr = false
  let esc = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    const next = src[i + 1]
    if (inStr) {
      if (esc) {
        out += ch
        esc = false
        continue
      }
      if (ch === '\\') {
        out += ch
        esc = true
        continue
      }
      if (ch === '"') {
        out += ch
        inStr = false
        continue
      }
      const code = ch.charCodeAt(0)
      if (ch === '\n') { out += '\\n'; continue }
      if (ch === '\r') { if (next !== '\n') out += '\\n'; continue }
      if (ch === '\t') { out += '\\t'; continue }
      if (code < 0x20) { out += '\\u' + code.toString(16).padStart(4, '0'); continue }
      out += ch
      continue
    }
    if (ch === '"') {
      inStr = true
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      i += 2
      while (i < src.length && src[i] !== '\n' && src[i] !== '\r') i++
      out += '\n'
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++
      i++
      out += ' '
      continue
    }
    out += ch
  }
  // 第二遍：仅在字符串外剔除 } 或 ] 前的尾随逗号
  let clean = ''
  inStr = false
  esc = false
  for (let i = 0; i < out.length; i++) {
    const ch = out[i]
    if (inStr) {
      clean += ch
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') {
      inStr = true
      clean += ch
      continue
    }
    if (ch === ',') {
      let j = i + 1
      while (j < out.length && /\s/.test(out[j])) j++
      if (out[j] === '}' || out[j] === ']') continue
    }
    clean += ch
  }
  return clean.trim()
}

function 扫描平衡JSON候选(s) {
  const topLevel = []
  const inner = []
  let inStr = false
  let esc = false
  const stack = []
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') {
      inStr = true
      continue
    }
    if (ch === '{') {
      stack.push(i)
    } else if (ch === '}' && stack.length > 0) {
      const start = stack.pop()
      const slice = s.slice(start, i + 1)
      if (slice.includes(':')) {
        if (stack.length === 0) topLevel.unshift(slice)
        else inner.push({ rootStart: stack[0], slice })
      }
    }
  }
  const unclosedRoots = new Set(stack.filter(idx => /^\{\s*"/.test(s.slice(idx))))
  const safeInner = inner
    .filter(item => !unclosedRoots.has(item.rootStart))
    .map(item => item.slice)
  return {
    candidates: [...topLevel, ...safeInner],
    truncatedRootIndex: unclosedRoots.size ? Math.min(...unclosedRoots) : -1,
  }
}

function 补齐括号(片段) {
  const 栈 = []
  let inStr = false
  let esc = false
  for (const ch of 片段) {
    if (esc) { esc = false; continue }
    if (ch === '\\') { esc = true; continue }
    if (ch === '"') { inStr = !inStr; continue }
    if (inStr) continue
    if (ch === '{' || ch === '[') 栈.push(ch)
    else if (ch === '}' || ch === ']') 栈.pop()
  }
  let 尾 = inStr ? '"' : ''
  while (栈.length) 尾 += 栈.pop() === '{' ? '}' : ']'
  return 片段 + 尾
}

function 抢救截断JSON对象(s) {
  const start = s.indexOf('{')
  if (start < 0) return null
  const body = 修复轻度JSON语法(s.slice(start))
  let 试 = 0
  for (let i = body.length - 1; i > 1 && 试 < 120; i--) {
    const c = body[i]
    if (c !== '}' && c !== ']' && c !== '"') continue
    试++
    try {
      const head = body.slice(0, i + 1).replace(/,\s*$/, '')
      const o = JSON.parse(补齐括号(head))
      if (o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0) return o
    } catch {}
  }
  return null
}

function 尝试解析对象(candidate) {
  const c = String(candidate || '').trim()
  if (!c) return null
  try {
    const o = JSON.parse(c)
    if (o && typeof o === 'object' && !Array.isArray(o)) return o
  } catch {}
  try {
    const fixed = 修复轻度JSON语法(c)
    if (fixed) {
      const o = JSON.parse(fixed)
      if (o && typeof o === 'object' && !Array.isArray(o)) return o
    }
  } catch {}
  return null
}

export function 提取JSON(text, opts = {}) {
  const raw = String(text || '').trim()
  if (!raw) {
    throw Object.assign(new Error('模型返回内容为空'), { code: 'BAD_JSON' })
  }
  const { 净文: s, 有未闭合思考 } = 剥离思考块(raw)
  if (!s) {
    if (有未闭合思考) {
      // 个别兼容端开了 <think> 却漏写 </think>，若尾部明确给了 ```json 围栏仍可安全提取
      const tailFence = /```json\s*(\{[\s\S]*?\})\s*```/i.exec(raw)
      if (tailFence) {
        const o = 尝试解析对象(tailFence[1])
        if (o && Object.keys(o).length > 0) return o
      }
      throw Object.assign(
        new Error('模型思考过程未结束即被截断，尚未输出 JSON 正文（建议调低思考档位或直接重试）'),
        { code: 'THINKING_TRUNCATED' }
      )
    }
    throw Object.assign(new Error('模型返回内容为空'), { code: 'BAD_JSON' })
  }

  // 1. 整段直接解析或轻度语法修复解析
  const direct = 尝试解析对象(s)
  if (direct) return direct

  // 2. 遍历所有代码块（防止第一段代码块是示例/思考，第二段才是 JSON）
  const fenceRe = /```(?:json|javascript|js)?\s*([\s\S]*?)```/gi
  let fm
  while ((fm = fenceRe.exec(s)) !== null) {
    const o = 尝试解析对象(fm[1])
    if (o) return o
  }
  const openFence = /```(?:json|javascript|js)?\s*(\{[\s\S]+)$/i.exec(s)
  if (openFence) {
    const o = 尝试解析对象(openFence[1])
    if (o) return o
  }

  // 3. 扫描所有平衡的 { ... } 候选，避免正文中的 {{user}} 等花括号污染首尾切片（同时不误取截断根对象的子项）
  const { candidates, truncatedRootIndex } = 扫描平衡JSON候选(s)
  let emptyObj = null
  for (const cand of candidates) {
    const o = 尝试解析对象(cand)
    if (o) {
      if (Object.keys(o).length > 0) return o
      emptyObj = emptyObj || o
    }
  }

  // 4. 首尾大括号兜底（仅当根对象未被截断时）
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (truncatedRootIndex < 0 && a >= 0 && b > a) {
    const o = 尝试解析对象(s.slice(a, b + 1))
    if (o) return o
  }
  if (emptyObj) return emptyObj

  // 5. 可选：被 max_tokens 截断在末尾时抢救主体对象
  const salvageStart = truncatedRootIndex >= 0 ? truncatedRootIndex : a
  if (opts?.允许截断抢救 && salvageStart >= 0) {
    const salvaged = 抢救截断JSON对象(s.slice(salvageStart))
    if (salvaged) return salvaged
  }
  if (truncatedRootIndex >= 0) {
    throw Object.assign(new Error('模型输出的 JSON 对象未闭合（可能触及输出长度上限被截断）'), { code: 'BAD_JSON' })
  }

  if (有未闭合思考) {
    throw Object.assign(
      new Error('模型思考过程未结束即被截断，尚未输出 JSON 正文（建议调低思考档位或直接重试）'),
      { code: 'THINKING_TRUNCATED' }
    )
  }
  throw Object.assign(new Error('模型输出未包含合法 JSON 对象'), { code: 'BAD_JSON' })
}

export function 构造效果原子速查文本() {
  const 招式 = [], 外物 = [], 两者 = [], 使用 = []
  for (const [k, v] of Object.entries(效果原子表)) {
    if (v.隐藏) continue
    const desc = v.标签选项 ? `${k}(必填标签:${v.标签选项.join('/')})`
      : v.依赖 ? `${k}(需世界定义${v.依赖})`
      : k
    if (v.落点 === '招式') 招式.push(desc)
    else if (v.落点 === '外物') 外物.push(desc)
    else if (v.落点 === '两者') 两者.push(desc)
    else 使用.push(desc)
  }
  return [
    '【引擎真实效果原子白名单（严禁编造表外类型，严禁错放落点）】',
    `· 招式落点：${招式.join('、')}`,
    `· 外物（装备/功法）落点：${外物.join('、')}`,
    `· 招式/外物两用：${两者.join('、')}`,
    `· 使用（丹药/消耗品）落点：${使用.join('、')}`,
  ].join('\n')
}

function 构造跑团一键提示词(stepId, ctx) {
  const { 输入, 跑团框架, 跑团一键模式, 档位, 前置 } = ctx
  const deep = 跑团一键模式 === 'deep'
  const { 跑团规则库: L } = 加载跑团模块()
  const base = L.取框架(跑团框架, { 含示例: false })
  const 架构 = 前置.world_architect || {}
  const 共用 = `框架 ${跑团框架}。复用骰制与内置规则。技能 ${base.技能.map(x => x.id).join('、')}；资源 ${base.资源.map(x => x.id).join('、')}。`
  const 底线 = '剧本允许玩家自由行动，不锁定选项。剧情事件只提议合规变量或演出，程序效果决定线索、胜负、遭遇、资源和道具。未揭真相不能出现在开场、表层线索、误判或公开人物。'
  const 设定格式 = '只输出一个严格 JSON 对象，使用稳定英文小写 ID，严禁附带代码和解释。'
  if (stepId === 'world_architect') {
    return {
      system: '你负责跑团模组的场景与人物块。' + 设定格式,
      prompt: [共用, 底线, `体量：${档位}。`, `作者原文：\n${输入}`,
        '输出 workName、公开 summary、供下游写作的 compactBrief（最多 1200 字，保留重要原文事实与私有谜底，勿直接当提示词给玩家）、地点们[{id,名,atmo,npc_tell,连通:[地点ID],safe_rest}]、人物们[{id,名,定位,外貌,声口与习气,传闻,常驻地点}]、mechanismIds[{id,kind,name,sceneId,purpose}]。mechanismIds 只登记原文必需的道具或威胁，供两个后续工位共享引用。'].join('\n'),
    }
  }
  const 场景索引 = (架构.地点们 || []).map(loc => ({ id: loc.id, 名: loc.名 || loc.name, exits: loc.连通 || loc.exits || [] }))
  const 人物索引 = (架构.人物们 || []).map(person => ({ id: person.id, 名: person.名, 定位: person.定位, 常驻地点: person.常驻地点 }))
  const 摘要 = deep ? [String(架构.compactBrief || 架构.summary || '').slice(0, 1400), JSON.stringify(场景索引), JSON.stringify(人物索引), JSON.stringify(架构.mechanismIds || [])] : [`作者原文：\n${输入}`]
  if (stepId === 'combat_designer') {
    return {
      system: '你负责跑团模组的程序机制块。' + 设定格式,
      prompt: [共用, 底线, ...摘要,
        '返回 {"trpgPatch": {"addItems":[],"addTags":[],"addThreats":[],"addClocks":[],"addShops":[],"addPresets":[]}}。只实现素材需要的机制，复用内置属性、资源与技能，不改抽骰算法。道具/威胁沿用已登记 ID，移动、开场、场景文本、核心线索和结局交由另一工位。效果只能用内置原语，如 mod_resource、set_flag、emit_contract；标记本块不需要的项目为空数组。'].join('\n'),
    }
  }
  return {
    system: (deep ? '你负责谜团、检定热点与剧情收束。' : '你负责用已有跑团框架写一张完整小模组。') + 设定格式,
    prompt: [共用, 底线, ...摘要,
      '至少写一个作者原文中的核心线索、可实际触发的热点、一个有条件且由玩家行动达成的结局。热点胜利档可解锁 truth，失败档仍解锁 surface；误判描述感官或错误方向，保留复核途径。使用 unlock_clue、set_flag、move_scene、emit_contract 等已登记效果。',
      deep ? '地点/人物及道具/威胁引用沿用清单 ID。addScenes 只补 id 和 hotzones。人物正面档案与数值机制已由别的工位生成。' : '制作一至三个可探索场景。需要角色时给他们独立立场、声口与可触发的交互。沿用现成角色属性、资源和技能，无须编数值体系。',
      '返回 JSON：workName、简介、玩家身份、开场白、开场白列表（[{标题,正文,sceneId}]），以及 trpgPatch：' + (deep ? '' : 'addNpcs[{id,name,role,public_appearance,voice_and_manner,known_gossip}], ') +
        'addClues[{id,title,core_clue,surface,truth,polluted}]、addScenes[{id,name,atmo,exits,hotzones:[{id,label,skill,difficulty,keywords,core_clue,outcomes:{success:[{op:"unlock_clue",target:"线索ID",tier:"truth"}],failure:[{op:"unlock_clue",target:"线索ID",tier:"surface"}]}}]}]、addEndings[{id,title,type,when,summary}]。'
    ].join('\n'),
  }
}

export function 构造步骤提示词(stepId, ctx) {
  if (ctx.跑团一键模式 && ['world_architect', 'combat_designer', 'narrative_writer'].includes(stepId)) return 构造跑团一键提示词(stepId, ctx)
  const { 输入, 世界模式, 卡型, 跑团框架 = '', 档位, 内置场景包 = '', 前置 = {} } = ctx
  const 底线 = 世界体量底线表[档位] || 世界体量底线表.standard
  const 原子表文 = 构造效果原子速查文本()
  const 场景包偏好 = 内置场景包 && 内置场景包 !== 'none'
    ? `用户选择了内置场景包「${内置场景包}」。原文地点照常保留，内置地图由工作台另行挂载。`
    : ''
  const 是强制TRPG = 卡型 === 'trpg'
  const 决策卡型 = 前置.world_decision?.cardType || 卡型
  const 是TRPG = 决策卡型 === 'trpg'

  if (stepId === 'world_decision') {
    return {
      system: '你是【世界总架构师·立项组】。根据用户的故事/设想，准确决策应当复用相似世界观扩展还是全新造一个世界，并判定最贴合的文风题材档。即使用户只输入短短几个字或一句话，也严禁反问、严禁寒暄、严禁列 Markdown 清单，必须直接自行合理补全判定并严格只输出一个以 { 开头、以 } 结尾的 JSON 对象。',
      prompt: [
        `用户偏好：世界模式=${世界模式}（auto 表示由你判断，expand_similar 表示强制相似世界观扩展，create_new_world 表示强制全新造世界），卡型偏好=${卡型}${是强制TRPG ? `（已锁定跑团TRPG，首选框架=${跑团框架 || 'coc7e'}）` : ''}，体量档位=${底线.名}。`,
        ...(场景包偏好 ? [场景包偏好] : []),
        `用户原文/想法：\n${输入.slice(0, 6000)}`,
        '',
        '请直接输出严格 JSON（不要反问或附加任何 JSON 以外的说明）：',
        '{',
        '  "mode": "expand_similar" 或 "create_new_world",',
        ...(是强制TRPG
          ? [
              '  "cardType": "trpg",',
              `  "trpgFramework": "${跑团框架 || 'coc7e'}", // 可选: coc7e | dnd5e | bitd_horror | pbta_mystery`,
            ]
          : ['  "cardType": "generic"|"cultivation"|"galgame"|"pokemon"|"trpg"|"plain",']),
        '  "styleGenre": "anime"|"urban_cn"|"cultivation"|"fantasy_magic",',
        '  "baseArchetype": "修仙"|"通用战斗"|"现代校园Galgame"|"现代国内都市"|"西幻魔法"|"宝可梦"|"克苏鲁跑团"|"奇幻跑团"|"纯剧情"|"原创全新世界",',
        '  "workName": "简短好记的作品/角色卡名（2~12字）",',
        '  "tagline": "一句话卖点",',
        '  "reason": "为什么选扩展或全新创世（40~100字）",',
        '  "coreThemes": ["核心关键词1", "核心关键词2", "核心关键词3"]',
        '}',
        '提示：styleGenre 四选一：anime=二次元/校园/轻小说/Galgame/宝可梦；urban_cn=现代国内都市/现实向/民国悬疑；cultivation=修仙/仙侠/古风；fantasy_magic=西幻/剑与魔法/异界冒险。',
      ].join('\n'),
    }
  }

  if (stepId === 'world_architect') {
    const 决策 = 前置.world_decision || {}
    const 实际卡型 = 决策.cardType || 卡型
    const 要战斗 = 是否需要战斗数值设计(实际卡型)
    if (实际卡型 === 'trpg') {
      const fw = 决策.trpgFramework || 跑团框架 || 'coc7e'
      return {
        system: '你是【跑团舞台与模组架构师】。当前作品属于独立「跑团板块 (TRPG)」，绝不生成 RPG 战斗属性/元素表，严禁在总纲与地点简介里剧透任何幕后真相或技能数字，只输出精确自洽的世界总纲、连通地点图谱与货币底座。严禁反问或输出说明散文，严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。',
        prompt: [
          `立项决策：${JSON.stringify(决策)}（选用底层框架：${fw}）`,
          `体量要求（${底线.名}）：探索场景地点 ≥ ${Math.max(3, 底线.地点)}。`,
          `用户原文/想法：\n${输入.slice(0, 4000)}`,
          '',
          '输出严格 JSON（严禁写 // 注释或附加额外解释）：',
          '{',
          '  "summary": "跑团舞台总纲（180~320字，确立时代、压迫感与玩家调查/冒险动机，绝不剧透真凶与线索真相）",',
          '  "世界定义": { "格式": "eleckoi.free-world", "版本": 1, "id": "trpg_world", "名": "跑团模组舞台名", "一句话": "一句话定位" },',
          '  "货币": { "name": "若故事涉及银元/金币/信用点可填写，否则留空对象", "unit": "枚", "init": 12 },',
          '  "地点们": [{"id":"sc_1","名":"场景名","atmo":"公开环境氛围（无真相无数字）","npc_tell":"在场NPC外在神态征兆","连通":["sc_2"],"safe_rest":true}],',
          '  "核心规则说明": "供守密人/DM与剧本遵循的 3~4 条基调、时代限制与零剧透铁律"',
          '}',
        ].join('\n'),
      }
    }
    if (!要战斗) {
      return {
        system: '你是【世界与舞台架构师】。当前作品属于非通用/修仙战斗卡（Galgame / 纯剧情 / 宝可梦），严禁编造 RPG 战斗属性、元素克制或职业表，只需给出精炼自洽的世界总纲、核心硬规则与连通地点。严禁反问或输出说明散文，严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。',
        prompt: [
          `立项决策：${JSON.stringify(决策)}`,
          ...(场景包偏好 ? [场景包偏好] : []),
          `体量要求（${底线.名}）：核心地点 ≥ ${底线.地点}。`,
          `用户原文/想法：\n${输入.slice(0, 4000)}`,
          '',
          '输出严格 JSON（严禁写 // 注释或附加额外解释）：',
          '{',
          '  "summary": "世界与舞台总纲（180~320字，精炼可直接做常驻设定，不含其他作品人名/校名）",',
          '  "世界定义": { "格式": "eleckoi.free-world", "版本": 1, "id": "world_slug", "名": "作品舞台名", "一句话": "一句话舞台定位" },',
          '  "地点们": [{"id":"loc_1","名":"...","简介":"...","连通":["loc_2"]}],',
          '  "核心规则说明": "供后续编剧遵循的 3~4 条舞台基调与时代硬规则"',
          '}',
        ].join('\n'),
      }
    }
    return {
      system: '你是【世界总架构师】。负责确立清晰、自洽、可运行的世界法则与 eleckoi.free-world 骨架。严禁反问或输出说明散文，严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。',
      prompt: [
        `立项决策：${JSON.stringify(决策)}`,
        ...(场景包偏好 ? [场景包偏好] : []),
        `体量要求（${底线.名}）：职业 ≥ ${底线.职业}、状态 ≥ ${底线.状态}、地点 ≥ ${底线.地点}。`,
        `用户原文/想法：\n${输入.slice(0, 4000)}`,
        '',
        '输出严格 JSON（严禁写 // 注释或附加额外解释）：',
        '{',
        '  "summary": "世界总纲（200~360字，精炼可直接做常驻设定）",',
        '  "世界定义": {',
        '    "格式": "eleckoi.free-world", "版本": 1, "id": "world_slug", "名": "世界名", "一句话": "...",',
        '    "成长": { "方式": "等级", "下限": 1, "上限": 60, "段们": [{"名":"...","层":15}], "每级点数": 3 },',
        '    "属性们": [{"名":"力量","组":"核心","初值":10,"最小":1,"最大":9999,"说明":"..."}],',
        '    "派生们": [{"键":"生命","名":"生命","从":[{"属性":"体质","系数":10}]}],',
        '    "元素们": ["..."],',
        '    "克制们": [{"攻":"...","受":"...","倍":2}],',
        '    "状态们": [{"id":"...","名":"...","类型":"负面","每回合":{"固定":null,"比例":0.06,"递增":null},"属性乘":{},"禁行动":false,"可叠":true,"层上限":5,"可感知":"..."}],',
        '    "天气们": [{"id":"...","名":"...","说明":"..."}],',
        '    "场地们": [{"id":"...","名":"...","说明":"..."}],',
        '    "职业表": [{"名":"...","定位":"...","主属性":["..."],"说明":"..."}],',
        '    "品阶": [{"名":"普通"},{"名":"精良"},{"名":"稀有"},{"名":"史诗"}],',
        '    "红线": {"层数上限":5,"单回合掉血":0.3,"连控免疫":2,"属性乘":{"小":0.2,"大":3}}',
        '  },',
        '  "地点们": [{"id":"loc_1","名":"...","简介":"...","连通":["loc_2"]}],',
        '  "核心规则说明": "供玩家与后续编剧遵循的 3~5 条世界硬规则"',
        '}',
      ].join('\n'),
    }
  }

  if (stepId === 'combat_designer') {
    const 架构 = 前置.world_architect || {}
    const 实际卡型 = 前置.world_decision?.cardType || 卡型
    const 修仙 = 实际卡型 === 'cultivation'
    return {
      system: '你是【战斗与数值设计师】。你设计的每一条招式、功法、装备、道具都必须使用引擎真实效果原子与正确落点，严禁编造白名单外效果！严禁反问或输出任何说明，严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。',
      prompt: [
        `世界骨架摘要：${JSON.stringify({ 名: 架构.世界定义?.名, 元素们: 架构.世界定义?.元素们, 属性们: (架构.世界定义?.属性们 || []).map(x => x.名), 状态们: (架构.世界定义?.状态们 || []).map(x => x.名), 天气们: (架构.世界定义?.天气们 || []).map(x => x.名), 场地们: (架构.世界定义?.场地们 || []).map(x => x.名), 职业表: 架构.世界定义?.职业表 })}`,
        `体量底线（${底线.名}）：招式 ≥ ${底线.招式}（其中特殊规则类招式 ≥ ${底线.特殊规则招式}）、功法 ≥ ${底线.功法}、装备 ≥ ${底线.装备}、道具 ≥ ${底线.道具}。`,
        `本卡类型：${实际卡型}。Galgame、纯剧情和宝可梦的招式们、功法们、装备们、道具们全部输出空数组，以上战斗体量底线只用于通用战斗和修仙。`,
        ...(修仙 ? [
          `用户原文和设想：\n${输入.slice(0, 3000)}`,
          '修仙招式的正式元素为金、木、水、火、土。招式顶层「谁」填写获授该招式的具名战斗人物，名称与「战斗人物们」中的「名」完全一致；职业只能写在「所属职业」。只有作者明确要求所有角色共享该招式时可填「全体」。',
          '修仙输出「战斗人物们」，以原文角色与作品设定为准，列出需要注册的具名人物。示例姓名请按作品替换。效果对象的「目标」按具体效果填写（如负面状态填「敌方」），它与决定谁会使用招式的顶层「谁」无关。',
        ] : []),
        原子表文,
        '关键硬规则：',
        '1. 每条伤害型招式的 效果 数组中，若含 { "类型": "伤害" }，必须带 "标签"（物攻/特攻/物攻破法/特攻破体/真伤之一）与 "威力"、"命中"；',
        '2. 特殊规则招式用 禁疗/清空回复/无视增幅/无视免疫/护盾/防御/反伤/自伤/吸血/连击/固定追加/百分比伤害/换人/天气/场地 组合；',
        '3. 瞬移/加速/阵法/保命/护盾系数/属性加/属性乘/增伤/减伤/每回合回复/福缘 只能绑在 功法们 或 装备们（外物落点）上，绝不能放在 招式们 里；',
        '4. 附加状态 只能引用上面 世界骨架摘要 里已定义的 状态名。',
        '5. 通用战斗的世界若未登记灵力，用 0 消耗。复合招式在效果支持「目标」参数时填明「自身」或「敌方」。',
        '6. 修仙功法给出正式品阶、满层和「满层被动」对象，含名与说明。修仙武器给出武器种类。',
        '7. 物品可使用引擎的正式能力字段，例如 {"能力":"消耗回血","参":{"口径":"固定","点":30}}。',
        '',
        '输出严格 JSON（严禁写 // 注释或附加额外解释）：',
        '{',
        ...(修仙 ? [
          '  "战斗人物们": [{"名":"林遥"}],',
          '  "招式们": [{"id":"mv_1","名":"回风剑","谁":"林遥","所属职业":"剑修","元素":"金","品阶":"普通","消耗":0,"说明":"...","效果":[{"类型":"伤害","威力":65,"标签":"物攻","命中":100},{"类型":"附加状态","状态":"流血","概率":0.3,"目标":"敌方"}]}],',
        ] : ['  "招式们": [{"id":"mv_1","名":"...","所属职业":"...","元素":"...","品阶":"普通","消耗":0,"说明":"...","效果":[{"类型":"伤害","威力":65,"标签":"物攻","命中":100}]}],']),
        '  "功法们": [{"id":"art_1","名":"...","品阶":"精良","说明":"...","效果":[{"类型":"属性加","目标":"力量","点":8}]}],',
        '  "装备们": [{"id":"eq_1","名":"...","部位":"武器"|"防具"|"饰品","品阶":"精良","说明":"...","效果":[{"类型":"增伤","比例":0.15}]}],',
        '  "道具们": [{"id":"it_1","名":"...","类型":"恢复"|"战术"|"成长","说明":"...","效果":[{"类型":"恢复灵力","点":50,"比":0}]}]',
        '}',
      ].join('\n'),
    }
  }

  if (stepId === 'narrative_writer') {
    const 决策 = 前置.world_decision || {}
    const 架构 = 前置.world_architect || {}
    const 战斗 = 前置.combat_designer || {}
    const 演法 = 判定题材演法({
      cardType: 决策.cardType || 卡型,
      baseArchetype: 决策.baseArchetype,
      coreThemes: 决策.coreThemes,
      input: 输入,
      styleGenre: 决策.styleGenre,
    })
    if (是TRPG) {
      const fw = 决策.trpgFramework || 跑团框架 || 'coc7e'
      const { 跑团规则库: L } = 加载跑团模块()
      const basePack = L.取框架(fw, { 含示例: false })
      return {
        system: '你是【跑团首席守密人 / DM 与叙事架构师】。所有 NPC 都不是复读设定的对话机器，必须有血肉口癖与顾虑；严禁把数字或幕后真相写进公开场景/人物正文/aura_text/telegraph。严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。',
        prompt: [
          `作品：${决策.workName || '未命名'}（框架：${fw}｜基调：${决策.tagline || ''}）`,
          `世界总纲：${架构.summary || ''}`,
          `地点草稿：${JSON.stringify(架构.地点们 || [])}`,
          `框架预设资源/技能 id 供引用：技能=${JSON.stringify((basePack.技能 || []).map(x => x.id))}，属性=${JSON.stringify((basePack.属性 || []).map(x => x.id))}，资源=${JSON.stringify((basePack.资源 || []).map(x => x.id))}`,
          `货币建议：${JSON.stringify(架构.货币 || null)}`,
          `用户原始素材：\n${输入.slice(0, 3200)}`,
          '',
          '跑团硬约束（程序校验必查）：',
          '1. 核心线索（core_clue: true）在对应热点的 outcomes.success 解锁 truth 层，且 outcomes.failure/partial 必须保底解锁 surface 层（Gumshoe 不卡死规则）；',
          '2. 允许的效果 op：mod_resource, unlock_clue, pollute_clue, heal_polluted, tick_clock, add_tag, remove_tag, grant_item, consume_item, move_scene, switch_phase, set_zone, delta_money, damage_threat, interrupt_intent, grant_ability, set_flag, draw_deck, trigger_ending, enqueue_followup, emit_contract；',
          '3. 所有 surface/truth/polluted/aura_text/telegraph 文案禁止出现阿拉伯数字；人物须写「性别」「年龄段」以配声。',
          '',
          '输出严格 JSON（字符串换行用 \\n 转义，勿加注释）：',
          '{',
          '  "简介": "80~160字简介",',
          '  "玩家身份": "开局身份与手头状况",',
          '  "开场白": "350~650字第一人称/第二人称沉浸开场（禁任何属性/骰子数字，不强锁三选一，结尾自然留白）",',
          '  "开场白列表": [{"标题":"主开场","正文":"同上沉浸开场"}],',
          '  "人物们": [{"id":"npc_1","名":"...","性别":"女"|"男","年龄段":"幼童"|"少年"|"青年"|"中年"|"老年","定位":"关键NPC"|"潜在队友","常驻地点":"...","外貌":"...","声口与习气":"...","传闻":"...","正文":"120~200字公开人物风貌（禁剧透）"}],',
          '  "trpgPatch": {',
          '    "currency": {"name":"可选货币名","unit":"枚","init":10},',
          '    "addClues": [{"id":"cl_1","title":"...","core_clue":true,"surface":"表层线索","truth":"幕后真相","polluted":"误导假线索"}],',
          '    "addTags": [{"id":"tg_1","name":"...","exclusiveGroup":"trait","duration":-1,"mod":{"flat":5},"aura_text":"纯定性光环文案"}],',
          '    "addItems": [{"id":"it_1","name":"...","consume_mode":"charges","init_charges":2,"price":4,"sellable":true,"start_owned":true,"desc":"用途说明","effects":[]}],',
          '    "addAbilities": [{"id":"ab_1","name":"...","kind":"boost","skill":"引用技能id","cost_res":"引用资源id","cost_val":1,"flat_mod":10,"unlocked_by_default":true,"desc":"定性说明"}],',
          '    "addClocks": [{"id":"clk_1","name":"危局倒计时","segments":4,"on_full":[{"op":"emit_contract","text":"局势陡然恶化"}]}],',
          '    "addThreats": [{"id":"th_1","name":"威胁名","hp_tiers":3,"resist_skill":"引用技能id","init_range":"near","prefer_range":"engaged","intents":[{"telegraph":"敌方低伏蓄势的征兆","interruptible":true,"effects":[{"op":"mod_resource","target":"引用生命资源id","delta":-1}]}],"on_defeat":[]}],',
          '    "addScenes": [{"id":"sc_1","name":"场景名","atmo":"氛围","npc_tell":"外在征兆","exits":["sc_2"],"safe_rest":true,"hotzones":[{"id":"hz_1","label":"热点交互名","skill":"引用技能id","difficulty":"regular","keywords":["关键词"],"core_clue":"cl_1","outcomes":{"success":[{"op":"unlock_clue","target":"cl_1","tier":"truth"}],"failure":[{"op":"unlock_clue","target":"cl_1","tier":"surface"}]}}]}],',
          '    "addNpcs": [{"id":"npc_1","name":"...","role":"...","public_appearance":"...","voice_and_manner":"...","known_gossip":"...","assist_skill":"引用技能id","assist_text":"出手相助","assist_effects":[]}],',
          '    "addShops": [{"id":"shop_1","name":"商铺名","scene_id":"sc_1","npc_id":"npc_1","sell_rate":0.5,"goods":[{"item_id":"it_1","price":4,"stock":-1}]}],',
          '    "addEndings": [{"id":"end_1","title":"结局标题","type":"triumph","when":"clue.cl_1==truth","summary":"结局总结"}],',
          '    "addPresets": [{"id":"pc_1","name":"调查员名","role":"职业","bio":"一句话人设","init_tags":["tg_1"],"init_abilities":["ab_1"],"init_items":["it_1"],"init_money":10}]',
          '  }',
          '}',
        ].join('\n'),
      }
    }
    const 是Gal = (决策.cardType || 卡型) === 'galgame'
    return {
      system: `你是【叙事与活人编剧】。所有人物都不是复读设定的对话机器：写台词和开场前必须先入戏，绝不照抄任何其他作品的人名、校名或跨时代道具。本卡严格遵守对应题材极简演法：${演法.正文} 严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。`,
      prompt: [
        `作品：${决策.workName || '未命名'}（${决策.tagline || ''}｜题材演法：${演法.名}）`,
        `世界总纲：${架构.summary || ''}`,
        `地点清单：${JSON.stringify(架构.地点们 || [])}`,
        ...((战斗.招式们 || []).length ? [`已有流派/代表招式参考：${JSON.stringify((战斗.招式们 || []).slice(0, 8).map(m => m.名))}`] : []),
        ...(决策.cardType === 'cultivation' ? [`已具名的战斗人物：${JSON.stringify(战斗.战斗人物们 || [])}。在「人物们」中逐一登记其确切姓名；若其中一人是已明确具名的玩家角色，可用「玩家名」登记。`] : []),
        `体量底线：核心人物/队友/对手 ≥ ${底线.人物}，可玩事件 ≥ ${底线.事件}。`,
        '人物配声元数据：每位人物必须如实填写「性别」（"女"或"男"）与「年龄段」（"幼童"|"少年"|"青年"|"中年"|"老年"），以便工作台自动对接 36 声型统一全年龄语音库（默认从 26 通用池按性别×年龄段分池匹配，严禁把老人/小孩误标成少年青年）。',
        ...(是Gal ? ['Galgame 语音与分屏红线：单句 <say> 控制在 20~45 字呼吸句（禁 >75 字长独白），严禁写空 <say>/<narrate> 或纯省略号 <say>……</say>（沉默请写入 <narrate>），严禁只放【场景】/【在场】无台词的空【屏】。'] : []),
        '开场白数量原则：按玩家需求与题材自然决定 1~3 条——单主角/明确单线精写 1 条即可；若玩家提到多种身份/路线/阵营、或属同人改编（如原著主角线+转校生线）/多线 Galgame / 开放世界 RPG，再设 2~3 条视角或切入点真正不同的开场白，绝不强凑同质化开场；建角页会在 >=2 条时自动展示开场选择器。',
        `用户原始素材：\n${输入.slice(0, 3500)}`,
        '',
        '输出严格 JSON（字符串内的换行请用 \\n 转义，严禁写 // 注释或附加额外解释）：',
        '{',
        '  "简介": "吸引玩家的一段简介（80~180字）",',
        '  "玩家身份": "开局玩家扮演谁、身处何地、手头有什么",',
        ...(决策.cardType === 'cultivation' ? ['  "玩家名": "按作品明确给出的玩家角色姓名，未具名时留空",'] : []),
        '  "开场白": "默认主开场（350~650字，建立地点/人物/当下变化，最后留给玩家自由决定，末行附 @@O 行动一｜行动二｜行动三@@）",',
        '  "开场白列表": [{"标题":"主开场标题","正文":"同上完整第一屏沉浸开场（350~650字）"}],',
        '  "人物们": [{"名":"...","性别":"女"|"男","年龄段":"幼童"|"少年"|"青年"|"中年"|"老年","定位":"队友"|"对手"|"关键NPC","常驻地点":"...","关键词":["名","常驻地点"],"性格与顾虑":"...","代表台词":"...","正文":"150~260字完整人物设定"}],',
        '  "事件们": [{"id":"ev_1","名":"...","地点":"...","起因":"...","经过":"...","结果":"写清具体演到哪一幕算完成，禁写抽象元术语","可选行动":["...","..."]}],',
        '  "变量们": [{"名":"当前地点","类型":"text","初值":"...","说明":"当前所在地点"},{"名":"金币","类型":"number","初值":100,"说明":"通用货币"}]',
        '}',
      ].join('\n'),
    }
  }

  if (stepId === 'council_review') {
    const 决策 = 前置.world_decision || {}
    const 架构 = 前置.world_architect || {}
    const 战斗 = 前置.combat_designer || {}
    const 叙事 = 前置.narrative_writer || {}
    if ((决策.cardType || 卡型) === 'trpg') {
      const fw = 决策.trpgFramework || 跑团框架 || 'coc7e'
      const pre = 自动纠偏与构建跑团包(fw, 决策, 架构, 叙事, {}, 战斗.trpgPatch)
      return {
        system: '你是【跑团规则与防剧透终审官】。核查程序硬门禁结果、Gumshoe 核心线索防卡死、零数字红线与人物活人度，若有红/黄门禁问题则在 fixedTrpgPatch 给出最小增量修正，若开场剧透或生硬则在 fixedOpening 给出润色版。严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。',
        prompt: [
          `跑团程序门禁预览：${JSON.stringify({ ok: pre.check.ok, redCount: pre.check.redCount, yellowCount: pre.check.yellowCount, ckptBytes: pre.check.ckptBytes, issues: (pre.check.issues || []).slice(0, 8) })}`,
          `场景数=${(pre.pack.场景 || []).length}，线索数=${(pre.pack.线索 || []).length}，人物数=${(pre.pack.人物 || []).length}`,
          `开场白前 360 字：${String(叙事.开场白 || '').slice(0, 360)}`,
          '',
          '输出严格 JSON：',
          '{',
          '  "verdict": "pass" | "patched",',
          '  "councilDiscussion": ["门禁与核心线索闭环核查...", "防剧透与人物口癖复核..."],',
          '  "fixedMoves": [],',
          '  "fixedTrpgPatch": null,',
          '  "fixedOpening": "",',
          '  "extraNotes": "给作者的建议"',
          '}',
        ].join('\n'),
      }
    }
    const 要战斗 = 是否需要战斗数值设计(决策.cardType || 卡型)
    const 草案 = {
      模式: 要战斗 ? 决策.mode : undefined,
      世界定义: 要战斗 ? 架构.世界定义 : {},
      招式们: 要战斗 ? 战斗.招式们 : [],
      功法们: 要战斗 ? 战斗.功法们 : [],
      装备们: 要战斗 ? 战斗.装备们 : [],
      道具们: 要战斗 ? 战斗.道具们 : [],
      人物们: 叙事.人物们,
      地点们: 架构.地点们,
      事件们: 叙事.事件们,
    }
    const 硬检 = 校验世界与招式契约(草案, { 档位 })
    return {
      system: 要战斗
        ? '你是【世界评审会质检官】。请对世界总架构师、战斗与数值设计师、叙事编剧的产出做独立交叉评审，指出设定与数值冲突并直接给出修正补丁。严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。'
        : '你是【叙事与体验评审质检官】。当前为非战斗卡，无需审查战斗数值；请专注交叉核查人物活人度/去AI味、性别年龄段配声准确性、跨卡串味、事件结果可执行性与开场白节奏（含 @@O 选项与无空标签/空屏）。严格只输出一个以 { 开头、以 } 结尾的合法 JSON 对象。',
      prompt: [
        `程序硬体检结果：${JSON.stringify(硬检)}`,
        `架构师摘要：${架构.summary || ''}`,
        `人物概览：${JSON.stringify((叙事.人物们 || []).map(c => ({ 名: c.名, 性别: c.性别, 年龄段: c.年龄段, 定位: c.定位, 常驻地点: c.常驻地点 })))}`,
        ...(要战斗 ? [
          ...(决策.cardType === 'cultivation' ? [
            `修仙招式：${JSON.stringify(战斗.招式们 || [])}`,
            `修仙玩家姓名：${叙事.玩家名 || '未具名'}。按上方叙事人物和玩家姓名核对每条招式的顶层「谁」。fixedMoves 只给需要修正的完整招式条目，保留原 id 和其他未修改字段，不擅自改为「全体」。`,
          ] : [`招式样本：${JSON.stringify((战斗.招式们 || []).slice(0, 12))}`]),
          原子表文,
        ] : []),
        `开场白前 360 字：${String(叙事.开场白 || '').slice(0, 360)}`,
        '',
        '请输出严格 JSON（严禁附加额外解释）：',
        '{',
        '  "verdict": "pass" | "patched",',
        '  "councilDiscussion": ["架构与人物一致性复核意见...", "台词活人度与体验质检意见..."],',
        '  "fixedMoves": [],',
        '  "fixedOpening": "",',
        '  "extraNotes": "给作者的一句话建议"',
        '}',
        要战斗
          ? '提示：若程序硬体检 严重错 非空，必须在 fixedMoves 中给出修复后的完整招式对象（按 id 替换）；若开场白缺少 @@O 选项或显得生硬有 AI 味，在 fixedOpening 给出润色版，否则留空字符串。'
          : '提示：本卡非战斗卡，fixedMoves 保持空数组 []；若开场白缺少 @@O 选项、含空 <say> 或显得生硬有 AI 味，在 fixedOpening 给出润色版，否则留空字符串。',
      ].join('\n'),
    }
  }

  throw new Error('未知步骤：' + stepId)
}

function 删数字定性(str, fallback = '略有异动') {
  const s = String(str || '').replace(/[0-9０-９]+/g, '').trim()
  return s || fallback
}

export function 自动纠偏与构建跑团包(框架Id, 决策 = {}, 架构 = {}, 叙事 = {}, 评审 = {}, 机制补丁 = null) {
  const { 跑团内核: K, 跑团规则库: L, 跑团进卡: I } = 加载跑团模块()
  const allowedFw = ['coc7e', 'dnd5e', 'bitd_horror', 'pbta_mystery']
  const fw = allowedFw.includes(框架Id) ? 框架Id : 'coc7e'
  let pack = L.取框架(fw, { 含示例: false })
  const repairLog = []

  // Layer A: Scaffold base pack & merge patch layers (architect scenes -> narrative trpgPatch -> council fixedTrpgPatch)
  if (决策.workName) pack.名称 = String(决策.workName).trim()
  const primaryOp = String(评审.fixedOpening || (叙事.开场白列表 && 叙事.开场白列表[0] && (叙事.开场白列表[0].正文 || 叙事.开场白列表[0].content)) || 叙事.开场白 || '').trim()
  if (primaryOp) pack.开场白 = primaryOp

  const archPatch = {}
  if (架构.货币 && 架构.货币.name) archPatch.currency = 架构.货币
  if (Array.isArray(架构.地点们) && 架构.地点们.length) {
    archPatch.addScenes = 架构.地点们.map((loc, idx) => ({
      id: String(loc.id || ('sc_' + (idx + 1))).trim(),
      name: String(loc.名 || loc.name || ('场景' + (idx + 1))).trim(),
      atmo: String(loc.atmo || loc.简介 || '').trim(),
      npc_tell: String(loc.npc_tell || '').trim(),
      exits: Array.isArray(loc.连通) ? loc.连通.map(String) : (Array.isArray(loc.exits) ? loc.exits : []),
      safe_rest: loc.safe_rest !== false,
      hotzones: [],
    }))
  }
  if (Array.isArray(架构.人物们)) {
    archPatch.addNpcs = 架构.人物们.filter(npc => npc?.id && npc.名).map(npc => ({
      id: npc.id, name: npc.名, role: npc.定位 || '', public_appearance: npc.外貌 || '',
      voice_and_manner: npc.声口与习气 || '', known_gossip: npc.传闻 || '',
    }))
  }
  if (Object.keys(archPatch).length) {
    pack = L.应用增量补丁(pack, archPatch).pack
  }

  const 合入跑团块 = (patch) => {
    if (!patch || typeof patch !== 'object') return
    const scenes = new Map((pack.场景 || []).map(sc => [sc.id, sc]))
    const scoped = Array.isArray(patch.addScenes) ? { ...patch, addScenes: patch.addScenes.filter(sc => sc?.id).map(sc => ({ ...scenes.get(sc.id), ...sc })) } : patch
    pack = L.应用增量补丁(pack, scoped).pack
  }
  合入跑团块(机制补丁)
  合入跑团块(叙事.trpgPatch)
  if (评审.fixedTrpgPatch && typeof 评审.fixedTrpgPatch === 'object') {
    合入跑团块(评审.fixedTrpgPatch)
    repairLog.push('已应用终审会 fixedTrpgPatch 修正')
  }
  if (决策.trpgOneClickMode) {
    if (决策.trpgTheme) pack.主题 = 决策.trpgTheme
    pack.规则.staticStoryEvents = false
    pack.规则.dynamicGrantMode = 'narrative'
  }

  // Layer A Fallbacks if AI missed essentials
  if (!Array.isArray(pack.线索) || !pack.线索.length) {
    pack.线索 = [{
      id: 'cl_core_1',
      title: '异常源头线索',
      core_clue: true,
      surface: '现场残留着不寻常的湿痕与刻痕',
      truth: '异常征兆背后隐藏着人为与超常交织的契约仪式',
      polluted: '似乎只是渔民留下的普通记号',
    }]
    repairLog.push('自动补全缺失的核心线索 cl_core_1')
  } else if (!pack.线索.some(c => c && c.core_clue)) {
    pack.线索[0].core_clue = true
    repairLog.push('将首条线索设为 Gumshoe 核心线索')
  }

  if (!Array.isArray(pack.场景) || !pack.场景.length) {
    pack.场景 = [{
      id: 'sc_1',
      name: String(决策.workName || '起始地') + ' · 入口',
      atmo: '夜雾低垂，风声在屋檐下打旋。',
      npc_tell: '远处的灯影微微摇晃',
      exits: [],
      safe_rest: true,
      hotzones: [],
    }]
    repairLog.push('自动补全缺失的起始场景 sc_1')
  }

  // Layer B: Auto-repair Gumshoe fallback, digits in qualitative fields, presets & orphan refs
  const skill0 = (pack.技能 && pack.技能[0] && pack.技能[0].id) || ''
  const coreClues = (pack.线索 || []).filter(c => c && c.core_clue)
  const scIds = (pack.场景 || []).map(s => s.id).filter(Boolean)
  pack.场景.forEach((sc, idx) => {
    sc.atmo = 删数字定性(sc.atmo, '夜色沉静')
    sc.npc_tell = sc.npc_tell ? 删数字定性(sc.npc_tell, '来人神色微敛') : ''
    if ((!Array.isArray(sc.exits) || !sc.exits.length) && scIds.length > 1) {
      sc.exits = [scIds[(idx + 1) % scIds.length]]
    } else if (Array.isArray(sc.exits)) {
      sc.exits = sc.exits.filter(ex => {
        const tgt = typeof ex === 'string' ? ex : (ex && ex.target)
        return tgt && scIds.includes(tgt) && tgt !== sc.id
      })
    }
    if (!Array.isArray(sc.hotzones)) sc.hotzones = []
  })

  if (!pack.场景.some(s => s.hotzones && s.hotzones.length) && skill0 && coreClues.length) {
    const c0 = coreClues[0]
    pack.场景[0].hotzones.push({
      id: 'hz_core_1',
      label: '细查现场异状',
      skill: skill0,
      difficulty: 'regular',
      keywords: ['异状', '痕', '检查'],
      core_clue: c0.id,
      outcomes: {
        success: [{ op: 'unlock_clue', target: c0.id, tier: 'truth' }],
        failure: [{ op: 'unlock_clue', target: c0.id, tier: 'surface' }],
      },
    })
    repairLog.push('为首幕场景自动生成核心线索热点')
  }

  coreClues.forEach((cc) => {
    let linkedHz = null
    for (const sc of pack.场景) {
      for (const hz of (sc.hotzones || [])) {
        const hasTruth = (hz.outcomes?.success || []).some(e => e && e.op === 'unlock_clue' && e.target === cc.id)
        if (hasTruth || hz.core_clue === cc.id) { linkedHz = hz; break }
      }
      if (linkedHz) break
    }
    if (!linkedHz && pack.场景[0] && skill0) {
      linkedHz = {
        id: 'hz_gum_' + cc.id,
        label: '查访「' + cc.title + '」',
        skill: skill0,
        difficulty: 'regular',
        keywords: [cc.title],
        core_clue: cc.id,
        outcomes: {
          success: [{ op: 'unlock_clue', target: cc.id, tier: 'truth' }],
          failure: [{ op: 'unlock_clue', target: cc.id, tier: 'surface' }],
        },
      }
      pack.场景[0].hotzones.push(linkedHz)
      repairLog.push(`为核心线索「${cc.title}」补全热区`)
    } else if (linkedHz) {
      linkedHz.outcomes = linkedHz.outcomes || {}
      linkedHz.outcomes.success = linkedHz.outcomes.success || [{ op: 'unlock_clue', target: cc.id, tier: 'truth' }]
      const hasFallback = ['partial', 'failure', 'crit_failure'].some(deg =>
        (linkedHz.outcomes[deg] || []).some(e => e && e.op === 'unlock_clue' && e.target === cc.id)
      )
      if (!hasFallback) {
        linkedHz.outcomes.failure = [{ op: 'unlock_clue', target: cc.id, tier: 'surface' }, ...(linkedHz.outcomes.failure || [])]
        repairLog.push(`为核心线索「${cc.title}」补全失败保底表层解锁`)
      }
    }
  })

  ;(pack.线索 || []).forEach((cl) => {
    cl.surface = 删数字定性(cl.surface, '留有细微痕迹')
    cl.truth = 删数字定性(cl.truth, '背后藏着隐秘干系')
    cl.polluted = 删数字定性(cl.polluted, '一时看走了眼')
  })
  ;(pack.标签 || []).forEach((tg) => { tg.aura_text = 删数字定性(tg.aura_text, '状态悄然生变') })
  ;(pack.特技 || []).forEach((ab) => { ab.desc = 删数字定性(ab.desc, '凝神发力稳住阵脚') })
  ;(pack.威胁 || []).forEach((th) => {
    th.intents = Array.isArray(th.intents) && th.intents.length ? th.intents : [{ telegraph: '逼近压低身形', interruptible: true, effects: [] }]
    th.intents.forEach(it => { it.telegraph = 删数字定性(it.telegraph, '势头渐紧') })
  })
  if (Array.isArray(pack.人物) && pack.人物.length && pack.技能?.length) {
    pack.人物.forEach(n => { if (!n.assist_skill) n.assist_skill = skill0 })
  }

  pack.建角 = pack.建角 || { mode: 'preset', presets: [] }
  if (!Array.isArray(pack.建角.presets) || !pack.建角.presets.length) {
    const attrs = {}
    const skills = {}
    ;(pack.属性 || []).forEach(a => { attrs[a.id] = a.init ?? 50 })
    ;(pack.技能 || []).forEach(s => { skills[s.id] = s.base ?? 20 })
    pack.建角.presets = [{
      id: 'pc_1',
      name: '调查员',
      role: '旅人',
      bio: String(叙事.玩家身份 || '踏入未知迷局的外乡来客。').slice(0, 60),
      attrs,
      skills,
      init_tags: (pack.标签 || []).filter(t => t.duration === -1).slice(0, 1).map(t => t.id),
      init_abilities: (pack.特技 || []).filter(a => a.unlocked_by_default).slice(0, 1).map(a => a.id),
      init_items: (pack.道具 || []).filter(i => i.start_owned !== false).slice(0, 2).map(i => i.id),
    }]
    repairLog.push('自动补全预设开团角色 pc_1')
  }

  // Strip any dangling orphan refs safely so Gate 3 never red-blocks on minor LLM typos
  const idMaps = {
    skill: new Set((pack.技能 || []).map(x => x.id)),
    attr: new Set((pack.属性 || []).map(x => x.id)),
    resource: new Set((pack.资源 || []).map(x => x.id)),
    item: new Set((pack.道具 || []).map(x => x.id)),
    tag: new Set((pack.标签 || []).map(x => x.id)),
    scene: new Set((pack.场景 || []).map(x => x.id)),
    clue: new Set((pack.线索 || []).map(x => x.id)),
    threat: new Set((pack.威胁 || []).map(x => x.id)),
    clock: new Set((pack.时钟 || []).map(x => x.id)),
    deck: new Set((pack.牌堆 || []).map(x => x.id)),
    ability: new Set((pack.特技 || []).map(x => x.id)),
    npc: new Set((pack.人物 || []).map(x => x.id)),
    ending: new Set((pack.结局 || []).map(x => x.id)),
  }
  const cleanEff = (arr) => (Array.isArray(arr) ? arr.filter(ef => {
    if (!ef || !ef.op) return false
    if (ef.op === 'mod_resource') return idMaps.resource.has(ef.target)
    if (ef.op === 'tick_clock') return idMaps.clock.has(ef.target)
    if (ef.op === 'unlock_clue' || ef.op === 'pollute_clue') return idMaps.clue.has(ef.target)
    if (ef.op === 'add_tag' || ef.op === 'remove_tag') return idMaps.tag.has(ef.target)
    if (ef.op === 'grant_item' || ef.op === 'consume_item') return idMaps.item.has(ef.target)
    if (ef.op === 'move_scene') return idMaps.scene.has(ef.target)
    if (ef.op === 'grant_ability') return idMaps.ability.has(ef.target)
    if (ef.op === 'draw_deck') return idMaps.deck.has(ef.target)
    if (ef.op === 'trigger_ending') return idMaps.ending.has(ef.target)
    if (ef.op === 'enqueue_followup') return idMaps.skill.has(ef.skill || ef.target)
    if (ef.op === 'switch_phase' && (ef.phase || ef.target) === 'encounter' && ef.threat_id) return idMaps.threat.has(ef.threat_id)
    return true
  }) : [])
  ;(pack.场景 || []).forEach(sc => {
    K.兼容旧进场效果(sc)
    sc.on_enter = cleanEff(sc.on_enter)
    ;(sc.hotzones || []).forEach(hz => {
      if (hz.skill && !idMaps.skill.has(hz.skill)) hz.skill = skill0
      if (hz.core_clue && !idMaps.clue.has(hz.core_clue)) delete hz.core_clue
      if (hz.outcomes) Object.keys(hz.outcomes).forEach(dg => { hz.outcomes[dg] = cleanEff(hz.outcomes[dg]) })
      if (!hz.impossible && Array.isArray(pack.建角?.presets) && pack.建角.presets.length) {
        const bestP = pack.建角.presets.reduce((mx, pr) => Math.max(mx, K.估算热区胜率(pack, hz, pr)), 0)
        const maxFace = (Number(pack.规则?.count) || 1) * (Number(pack.规则?.sides) || 20)
        const overMaxDc = pack.规则?.comparator === 'gte_dc' && hz.dc != null && Number(hz.dc) > maxFace + 10
        if (bestP <= 0 || overMaxDc) {
          if (pack.规则?.comparator === 'gte_dc') {
            hz.dc = Number(pack.规则?.default_dc) || 12
          } else {
            hz.difficulty = 'regular'
          }
          repairLog.push(`热区「${hz.label || hz.id}」原难度/胜率越界，已自动钳回常规难度`)
        }
      }
    })
  })
  ;(pack.道具 || []).forEach(it => {
    it.effects = cleanEff(it.effects)
    if (it.passive_tag && !idMaps.tag.has(it.passive_tag)) delete it.passive_tag
  })
  ;(pack.特技 || []).forEach(ab => {
    ab.effects = cleanEff(ab.effects)
    if (ab.skill && !idMaps.skill.has(ab.skill)) delete ab.skill
    if (ab.cost_res && !idMaps.resource.has(ab.cost_res)) delete ab.cost_res
  })
  ;(pack.威胁 || []).forEach(th => {
    if (th.resist_skill && !idMaps.skill.has(th.resist_skill)) th.resist_skill = skill0
    if (th.weakness_tag && !idMaps.tag.has(th.weakness_tag)) delete th.weakness_tag
    th.on_defeat = cleanEff(th.on_defeat)
    ;(th.intents || []).forEach(it => { it.effects = cleanEff(it.effects) })
  })
  ;(pack.商店 || []).forEach(sh => {
    if (sh.scene_id && !idMaps.scene.has(sh.scene_id)) sh.scene_id = ''
    if (sh.npc_id && !idMaps.npc.has(sh.npc_id)) sh.npc_id = ''
    sh.goods = (sh.goods || []).filter(g => g && idMaps.item.has(g.item_id))
  })
  ;(pack.建角.presets || []).forEach(pr => {
    if (Array.isArray(pr.init_tags)) pr.init_tags = pr.init_tags.filter(id => idMaps.tag.has(id))
    if (Array.isArray(pr.init_abilities)) pr.init_abilities = pr.init_abilities.filter(id => idMaps.ability.has(id))
    if (Array.isArray(pr.init_items)) pr.init_items = pr.init_items.filter(id => idMaps.item.has(id))
  })

  // Layer C: Static 6-gate check
  const plan = I.计划(pack, { 含公开场景词条: true })
  const check = K.校验全部(pack, plan.entries, { strictExport: true })
  return { pack, plan, check, repairLog }
}
