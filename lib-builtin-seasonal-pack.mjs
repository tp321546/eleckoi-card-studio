/* ============================================================
   lib-builtin-seasonal-pack.mjs · 高自由度内置四季晴雨雪场景包一键挂载
   ------------------------------------------------------------
   把制卡器 prototype/内置素材 里的通用校园/城镇/四季晴雨雪高清场景
   （排除单作品专属地点如晴窗角色住宅/广播室）一键安全挂载进当前工程：
     1. 自动避开作者已有同 ID / 同名 / 同别名地点（绝不覆盖作者专属房景）；
     2. 自动合并四季校道（普通校道/樱花校道）为单一高自由度四季地点；
     3. 严格过滤跨地点别名冲突（零幽灵 loc_placeXX）；
     4. 严格对齐官方 时段表 / 天气表 枚举，室内地点自动保持 天气: []；
     5. 按 SHA-256 去重落盘至 工程根目录/media/（单真源，不往 vault/media/ 重复放图）；
     6. 可选顺手把 雨落窗外 环境音自动接入 场景音频.规则（晴/雨自动叠播）。
   全流程零 linkSync，100% 兼容 Windows / macOS / Linux / Android SELinux。
   ============================================================ */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'

const 专属排除地点ID = new Set([
  'loc_广播室', 'loc_mqx17', 'loc_林晴家', 'loc_沈澄家', 'loc_叶绫音家',
])
const 专属排除分组 = new Set(['场景/晴窗角色住宅'])

const 合并四季地点映射 = {
  loc_g17_ordinary_path_spring: { id: 'loc_g17_ordinary_path', 场景: '普通校道', 季节: '春' },
  loc_g17_ordinary_path_summer: { id: 'loc_g17_ordinary_path', 场景: '普通校道', 季节: '夏' },
  loc_g17_ordinary_path_autumn: { id: 'loc_g17_ordinary_path', 场景: '普通校道', 季节: '秋' },
  loc_g17_ordinary_path_winter: { id: 'loc_g17_ordinary_path', 场景: '普通校道', 季节: '冬' },
  loc_g17_sakura_path_spring: { id: 'loc_g17_sakura_path', 场景: '樱花校道', 季节: '春' },
  loc_g17_sakura_path_summer: { id: 'loc_g17_sakura_path', 场景: '樱花校道', 季节: '夏' },
  loc_g17_sakura_path_autumn: { id: 'loc_g17_sakura_path', 场景: '樱花校道', 季节: '秋' },
  loc_g17_sakura_path_winter: { id: 'loc_g17_sakura_path', 场景: '樱花校道', 季节: '冬' },
}

const 校园地点ID = new Set([
  'loc_g17_classroom_empty', 'loc_g17_classroom_crowded', 'loc_tpl_campus_teaching_05',
  'loc_g17_campus_corridor', 'loc_tpl_campus_teaching_08', 'loc_tpl_campus_teaching_15',
  'loc_tpl_campus_teaching_17', 'loc_tpl_campus_clubs_08', 'loc_tpl_campus_clubs_06',
  'loc_g17_indoor_training', 'loc_tpl_campus_clubs_09', 'loc_g17_basketball_indoor',
  'loc_g17_football_outdoor', 'loc_g17_badminton_indoor', 'loc_g17_table_tennis_indoor',
  'loc_g17_ordinary_path', 'loc_g17_sakura_path', 'loc_mqx06', 'loc_mqx11',
  'loc_g17_campus_shop_crowded', 'loc_g17_school_infirmary',
])

const 城镇地点ID = new Set([
  'loc_tpl_town_street_03', 'loc_g17_mall_empty', 'loc_g17_mall_crowded',
  'loc_tpl_commerce_food_12', 'loc_tpl_commerce_food_14', 'loc_g17_fitting_room',
  'loc_g17_arcade', 'loc_tpl_entertainment_date_01', 'loc_tpl_park_nature_01',
  'loc_海风车站', 'loc_tpl_work_industry_07', 'loc_tpl_home_daily_05', 'loc_tpl_transport_12',
])

const 四季自然地点ID = new Set([
  'loc_tpl_park_nature_13', 'loc_tpl_park_nature_12', 'loc_tpl_park_nature_17',
  'loc_tpl_park_nature_06', 'loc_g17_nature_sky', 'loc_tpl_park_nature_10',
  'loc_tpl_park_nature_14', 'loc_tpl_park_nature_09', 'loc_海风车站',
])

const 现代校园都市精简排除ID = new Set([
  'loc_tpl_work_industry_07', // 工厂外院
  'loc_g17_mall_empty',       // 空商场
  'loc_tpl_park_nature_17',   // 森林营地
  'loc_tpl_park_nature_06',   // 茂密森林
  'loc_tpl_park_nature_10',   // 青草山丘
  'loc_tpl_park_nature_14',   // 海边悬崖
  'loc_tpl_park_nature_09',   // 山顶观景台
])

const 内置通用禁别名 = new Set([
  '室外', '室内', '默认', '晴', '晴天', '雨', '雨天', '雪', '雪天',
  '白天', '黄昏', '夜晚', '日出', '日落', '清晨', '正午', '深夜', '黎明',
  '春', '夏', '秋', '冬', '春季', '夏季', '秋季', '冬季', '教室', '校道', '商场',
])

export const 内置场景包预设定义 = Object.freeze([
  { id: 'campus_urban_compact', 名称: '现代校园·都市日常精简包（推荐）', 说明: '校园+都市约会+海风车站/公园/海边沙滩（自动剔除荒野/工厂图与违背常识的春夏秋雪天，防包体虚胖）' },
  { id: 'campus_town_seasons', 名称: '完整高自由度校园·城镇·四季场景包', 说明: '含全部通用校园、城镇约会与四季自然风景（已剔除春夏秋雪天；无季节变量工程自动精简为代表季）' },
  { id: 'campus', 名称: '校园日常与社团运动全套', 说明: '教室/走廊/连廊/图书馆/食堂/天台/泳池/球场/球馆/校医室/四季校道' },
  { id: 'town', 名称: '城镇商业与约会全套', 说明: '街道/商场/奶茶店/餐馆/游戏厅/试衣区/游乐园/公园/海风车站/卧室/车内' },
  { id: 'nature_seasons', 名称: '四季晴雨雪自然风景全套', 说明: '海边沙滩/林间小溪/森林营地/茂密森林/开阔天空/青草山丘/海边悬崖/山顶观景台/海风车站' },
])

function 文(x) { return String(x == null ? '' : x).trim() }
function 列(x) { return Array.isArray(x) ? x : [] }
function 归一键(x) {
  let s = 文(x)
  try { s = s.normalize('NFKC') } catch {}
  return s.replace(/\s+/g, '').toLowerCase()
}

function 读内置目录(内置素材目录) {
  const 路 = join(内置素材目录, '目录.json')
  if (!existsSync(路)) return { 全部: [], 存在实图数: 0, 雨声条目: null }
  const raw = JSON.parse(readFileSync(路, 'utf8'))
  const 全部 = 列(raw?.素材)
  let 存在实图数 = 0
  let 雨声条目 = null
  for (const 条 of 全部) {
    if (!条 || typeof 条.文件 !== 'string') continue
    const 文件路 = join(内置素材目录, 条.文件)
    if (!existsSync(文件路) || !statSync(文件路).size) continue
    if (条.类别 === '背景') 存在实图数++
    if (条.id === 'g17-amb-rain-window' && 条.类别 === '环境音') 雨声条目 = 条
  }
  return { 全部, 存在实图数, 雨声条目 }
}

function 是违背常识雪天(条) {
  const 季 = 文(条?.季节)
  if (!['春', '夏', '秋'].includes(季)) return false
  const 天气们 = [
    ...(Array.isArray(条?.天气) ? 条.天气 : (文(条?.天气) ? [文(条.天气)] : [])),
    ...(Array.isArray(条?.条件?.天气) ? 条.条件.天气 : []),
  ]
  return 天气们.some(w => /雪|霜/.test(文(w)))
}

function 归组内置通用场景(内置素材目录, 全部) {
  const map = new Map()
  for (const 条 of 全部) {
    if (条?.类别 !== '背景' || !文(条.id) || !文(条.文件)) continue
    if (专属排除地点ID.has(条.地点ID) || 专属排除分组.has(条.分组)) continue
    const 文件路 = join(内置素材目录, 条.文件)
    if (!existsSync(文件路) || !statSync(文件路).size) continue
    const 合并 = 合并四季地点映射[条.地点ID]
    const 地点ID = 合并 ? 合并.id : (文(条.地点ID) || ('loc_' + 文(条.场景 || 条.名称)))
    const 场景名 = 合并 ? 合并.场景 : (文(条.场景) || 文(条.名称).split(/[·_-]/)[0])
    const 规范条 = 合并 ? { ...条, 地点ID, 场景: 场景名, 季节: 文(条.季节) || 合并.季节 } : 条
    // 硬门禁：严禁保留春季/夏季/秋季+雪天的违背常识组合
    if (是违背常识雪天(规范条)) continue
    let g = map.get(地点ID)
    if (!g) {
      g = { 地点ID, 场景: 场景名, 室内: false, 条目: [], 别名: [], 季节集: new Set() }
      map.set(地点ID, g)
    }
    g.条目.push(规范条)
    if (规范条.室内 === true) g.室内 = true
    if (规范条.季节) g.季节集.add(规范条.季节)
    for (const a of 列(规范条.别名)) {
      const s = 文(a)
      if (s && !g.别名.includes(s)) g.别名.push(s)
    }
  }
  return [...map.values()]
}

function 筛选预设组(全部组, presetId) {
  if (presetId === 'campus_urban_compact') {
    return 全部组.filter(g =>
      !现代校园都市精简排除ID.has(g.地点ID) &&
      (校园地点ID.has(g.地点ID) || 城镇地点ID.has(g.地点ID) || g.地点ID === 'loc_tpl_park_nature_13' || g.地点ID === 'loc_海风车站'))
  }
  if (presetId === 'campus') return 全部组.filter(g => 校园地点ID.has(g.地点ID))
  if (presetId === 'town') return 全部组.filter(g => 城镇地点ID.has(g.地点ID))
  if (presetId === 'nature_seasons') return 全部组.filter(g => 四季自然地点ID.has(g.地点ID))
  return 全部组
}

export function 内置四季场景包目录(内置素材目录) {
  const { 全部, 存在实图数, 雨声条目 } = 读内置目录(内置素材目录)
  const 全部组 = 归组内置通用场景(内置素材目录, 全部)
  const 预设列表 = 内置场景包预设定义.map(p => {
    const 组们 = 筛选预设组(全部组, p.id)
    const 图片数 = 组们.reduce((s, g) => s + g.条目.length, 0)
    return {
      ...p,
      地点数: 组们.length,
      图片数,
      可用: 图片数 > 0,
    }
  })
  return {
    ok: true,
    本地可用: 存在实图数 > 0,
    总可用实图: 存在实图数,
    有雨天环境音: !!雨声条目,
    预设: 预设列表,
    提示: 存在实图数 > 0
      ? '本地已含完整高清内置场景图库；挂载后地点 ≥ 5 时编译链自动启用按需地点（0 常驻 Token 膨胀）。'
      : '当前为轻量插件包（未内置 358 MB 离线四季图库）；如需一键挂载全套内置四季实图，请在 PC 完整版工作台操作，或直接上传自定义场景图。',
  }
}

function 提取条目时段(条, 自动背景API) {
  const 原始 = [...(Array.isArray(条.时段) ? 条.时段 : (文(条.时段) ? [文(条.时段)] : [])),
    ...(Array.isArray(条.条件?.时段) ? 条.条件.时段 : [])]
  if (原始.includes('不限')) return []
  const 表 = new Set(自动背景API.时段表 || [])
  const 出 = []
  for (const x of 原始) {
    const n = 自动背景API.规范时段(x)
    if (n && 表.has(n) && !出.includes(n)) 出.push(n)
  }
  return 出
}

function 提取条目天气(条, 自动背景API) {
  const 原始 = [...(Array.isArray(条.天气) ? 条.天气 : (文(条.天气) ? [文(条.天气)] : [])),
    ...(Array.isArray(条.条件?.天气) ? 条.条件.天气 : [])]
  if (原始.includes('不限')) return []
  const 表 = new Set(自动背景API.天气表 || [])
  const 出 = []
  for (const x of 原始) {
    const n = 自动背景API.规范天气(x)
    if (n && n !== '基础' && 表.has(n) && !出.includes(n)) 出.push(n)
  }
  return 出
}

function 规则签名(时段, 天气, 季节) {
  return 时段.slice().sort().join('|') + '#' + 天气.slice().sort().join('|') + '#' + 文(季节)
}

export function 挂载内置四季场景包({
  工程目录,
  内置素材目录,
  媒体API,
  自动背景API,
  预设 = 'campus_town_seasons',
  附雨天环境音 = true,
  强制全四季 = false,
  仅预览 = false,
}) {
  if (!工程目录 || !existsSync(join(工程目录, 'vault'))) {
    throw new Error('当前工程目录无效（缺少 vault）')
  }
  if (!媒体API || !自动背景API) {
    throw new Error('缺少 媒体清单 或 自动背景配置 模块')
  }
  const { 全部, 存在实图数, 雨声条目 } = 读内置目录(内置素材目录)
  if (!存在实图数) {
    return {
      ok: false,
      本地可用: false,
      error: '当前插件为轻量版（未内置离线四季图库），请在 PC 完整版工作台一键挂载或自行上传场景图。',
    }
  }
  const 全部组 = 归组内置通用场景(内置素材目录, 全部)
  const 目标组 = 筛选预设组(全部组, 预设)
  if (!目标组.length) {
    return { ok: false, 本地可用: true, error: '所选内置场景包没有可用地点：' + 预设 }
  }

  const cardPath = join(工程目录, 'vault', 'card.json')
  const varsPath = join(工程目录, 'vault', 'variables.json')
  const manifestPath = join(工程目录, 'vault', 'media', 'manifest.json')
  const mediaDir = join(工程目录, 'media')

  const 卡 = existsSync(cardPath) ? JSON.parse(readFileSync(cardPath, 'utf8')) : {}
  let 工程有季节变量 = false
  if (existsSync(varsPath)) {
    try {
      const vjson = JSON.parse(readFileSync(varsPath, 'utf8'))
      const vlist = Array.isArray(vjson) ? vjson : (Array.isArray(vjson?.variables) ? vjson.variables : [])
      工程有季节变量 = vlist.some(v => v && v.enabled !== false && String(v.title ?? v.name ?? v.名 ?? '').trim() === '季节')
    } catch {}
  }
  const 启用无季节精简 = !工程有季节变量 && 强制全四季 !== true
  let 清单 = existsSync(manifestPath)
    ? 媒体API.规范清单(JSON.parse(readFileSync(manifestPath, 'utf8')))
    : 媒体API.新清单()
  const 背景配置 = 自动背景API.规范配置(卡.自动背景 || { 启用: true })
  背景配置.启用 = true

  // 收集当前全部已有地点 ID、主名、别名（绝不覆盖作者现有地点，且跨地点零别名碰撞）
  const 已有地点ID = new Set()
  const 已有词键 = new Set()
  const 已有规则ID = new Set()
  for (const p of 背景配置.地点) {
    if (!p) continue
    if (p.id) 已有地点ID.add(p.id)
    if (p.名称) 已有词键.add(归一键(p.名称))
    for (const a of 列(p.别名)) {
      const k = 归一键(a)
      if (k) 已有词键.add(k)
    }
    for (const r of 列(p.规则)) if (r?.id) 已有规则ID.add(r.id)
  }
  for (const r of 列(背景配置.规则)) if (r?.id) 已有规则ID.add(r.id)
  for (const b of 列(背景配置.绑定)) if (b?.id) 已有规则ID.add(b.id)

  // 建立已有媒体 SHA-256 索引（零重复落盘、零重号）
  const 按哈希查媒体 = new Map()
  for (const 条 of 清单.条目) {
    if (条?.哈希) 按哈希查媒体.set(条.类别 + ':' + String(条.哈希).toLowerCase(), 条)
  }

  const 待写文件 = new Map() // 相对路径 -> Buffer
  const 现在 = Date.now()
  let 新增媒体数 = 0
  let 复用媒体数 = 0

  function 登记内置文件(内置条, 类别) {
    let 实际文件 = 内置条.文件
    let 源路 = join(内置素材目录, 实际文件)
    // 防大体积裸 WAV 虚胖：若有同目录 128kbps MP3 派生版，优先挂载轻量 MP3
    if (/\.wav$/i.test(实际文件)) {
      const mp3名 = 实际文件.replace(/\.wav$/i, '.mp3')
      const mp3路 = join(内置素材目录, mp3名)
      if (existsSync(mp3路) && statSync(mp3路).size > 0) {
        实际文件 = mp3名
        源路 = mp3路
      }
    }
    const 字节 = readFileSync(源路)
    const 哈希 = createHash('sha256').update(字节).digest('hex')
    const 缓存键 = 类别 + ':' + 哈希
    const 已有 = 按哈希查媒体.get(缓存键)
    if (已有) {
      复用媒体数++
      return 已有.code
    }
    const 扩 = extname(实际文件).slice(1).toLowerCase() || (类别 === '环境音' ? 'mp3' : 'webp')
    const 文件名 = 'author-' + 哈希 + '.' + 扩
    const 相对文件 = 'media/' + 文件名
    const 标识 = 'builtin:' + 内置条.id
    let 名称 = 媒体API.名称清洗 ? 媒体API.名称清洗(内置条.名称 || 内置条.id) : 文(内置条.名称 || 内置条.id)
    if (清单.条目.some(x => x.名称 === 名称)) {
      名称 = 媒体API.自动名称 ? 媒体API.自动名称(清单, 名称 + '·内置') : (名称 + '_' + 哈希.slice(0, 4))
    }
    const 项 = {
      类别,
      名称,
      类型: 'file',
      文件: 相对文件,
      体积: 字节.length,
      扩展: 扩,
      哈希,
      原始文件名: 实际文件,
      作者素材来源: [标识],
      ...(类别 === '背景' ? { 仅显式引用: true } : {}),
    }
    const 增 = 媒体API.新增媒体(清单, 项, { 现在 })
    if (!增.ok || !增.条目?.code) {
      throw new Error('内置素材登记失败（' + 名称 + '）：' + 列(增.错误).join('；'))
    }
    清单 = 增.清单
    按哈希查媒体.set(缓存键, 增.条目)
    待写文件.set(文件名, 字节)
    新增媒体数++
    return 增.条目.code
  }

  const 新增地点 = []
  const 跳过地点 = []
  let 新增规则数 = 0
  let 有室外雨景 = false

  for (const g of 目标组) {
    const 场景键 = 归一键(g.场景)
    if (已有地点ID.has(g.地点ID) || (场景键 && 已有词键.has(场景键))) {
      跳过地点.push({ 地点ID: g.地点ID, 名称: g.场景, 原因: '工程已有同名或同 ID 地点，保留作者原设定' })
      continue
    }
    // 严格筛选本组无冲突别名（绝不与已有地点或已挂载地点撞名）
    const 候选别名 = []
    for (const a of g.别名) {
      const s = 文(a), k = 归一键(s)
      if (!s || !k || k === 场景键 || 内置通用禁别名.has(s) || /^#/.test(s) || /^[A-Za-z0-9_-]+$/.test(s)) continue
      if (已有词键.has(k)) continue
      已有词键.add(k)
      候选别名.push(s)
    }
    已有地点ID.add(g.地点ID)
    if (场景键) 已有词键.add(场景键)

    const 地点 = {
      id: g.地点ID,
      名称: g.场景,
      别名: 候选别名,
      室内: g.室内 === true,
      禁用: false,
      自动: true,
      锁定: null,
      默认时段: '',
      默认素材: null,
      回退: null,
      取景: '默认',
      规则: [],
    }

    const 已见规则签 = new Set()
    const 多季室外精简 = 启用无季节精简 && !地点.室内 && g.季节集.size > 1
    const 代表季 = /樱花/.test(g.场景) && g.季节集.has('春')
      ? '春'
      : (['春', '夏', '秋', '冬'].find(s => g.季节集.has(s)) || '')
    const 有效条目 = 多季室外精简
      ? g.条目.filter(条 => {
          const 季 = /^[春夏秋冬]$/.test(文(条.季节)) ? 文(条.季节) : ''
          if (!季) return true
          const 天气 = 提取条目天气(条, 自动背景API)
          const 是雪 = 天气.some(w => /雪|霜/.test(w))
          if (是雪) return 季 === '冬'
          return 季 === 代表季
        })
      : g.条目
    let 默认条 = 有效条目.find(x => x.默认 === true || x.槽 === 'default') || 有效条目[0]
    let 默认代号 = ''
    let 实际落盘图数 = 0

    for (const 条 of 有效条目) {
      const 时段 = 提取条目时段(条, 自动背景API)
      let 天气 = 提取条目天气(条, 自动背景API)
      const 原季节 = /^[春夏秋冬]$/.test(文(条.季节)) ? 文(条.季节) : ''
      if (['春', '夏', '秋'].includes(原季节) && 天气.some(w => /雪|霜/.test(w))) continue
      const 季节 = 多季室外精简 ? '' : 原季节
      // 严守室内规则：室内地点规则不得携带天气（避免校验报错）
      if (地点.室内 && 天气.length) {
        天气 = []
      }
      if (!地点.室内 && 天气.some(w => /雨/.test(w))) 有室外雨景 = true
      const 是默认 = (条 === 默认条) && !时段.length && !天气.length && !季节
      if (是默认) {
        默认代号 = 仅预览 ? '#B0' : 登记内置文件(条, '背景')
        实际落盘图数++
        continue
      }
      const 签 = 规则签名(时段, 天气, 季节)
      if (已见规则签.has(签)) continue
      已见规则签.add(签)
      const code = 仅预览 ? '#B0' : 登记内置文件(条, '背景')
      实际落盘图数++
      if (条 === 默认条 && !默认代号) 默认代号 = code

      const 基id = 'rule_' + 地点.id + '_' + String(条.槽 || (地点.规则.length + 1)).replace(/[^A-Za-z0-9_\u3400-\u9fff-]/g, '_')
      let rid = 基id
      let seq = 2
      while (已有规则ID.has(rid)) rid = 基id + '_' + seq++
      已有规则ID.add(rid)

      const 规则 = {
        id: rid,
        ...(季节 ? { 季节 } : {}),
        时段,
        天气,
        ...(条.允许日落补黄昏 === true && 时段.length === 1 && 时段[0] === '日落' && 季节 ? { 允许日落补黄昏: true } : {}),
        条件: null,
        素材: { 代号: code },
        优先级: Number.isFinite(条.绑定?.规则优先级) ? 条.绑定.规则优先级 : (时段.length ? 10 : 0),
        锁定: null,
        回退: null,
        取景: '默认',
        返回地点: '',
      }
      地点.规则.push(规则)
      新增规则数++
    }
    if (!默认代号 && 有效条目[0]) {
      默认代号 = 仅预览 ? '#B0' : 登记内置文件(有效条目[0], '背景')
      实际落盘图数++
    }
    if (默认代号) 地点.默认素材 = { 代号: 默认代号 }
    背景配置.地点.push(地点)
    新增地点.push({ id: 地点.id, 名称: 地点.名称, 室内: 地点.室内, 图片数: 实际落盘图数, 规则数: 地点.规则.length, 别名数: 地点.别名.length, 无季节精简: 多季室外精简 })
  }

  // 可选补齐雨天环境音规则（去重）
  let 雨天环境音代号 = ''
  let 已补雨天环境音 = false
  if (附雨天环境音 && 有室外雨景 && 雨声条目) {
    雨天环境音代号 = 仅预览 ? '#A0' : 登记内置文件(雨声条目, '环境音')
    if (!仅预览) {
      const 音频 = (卡.场景音频 && typeof 卡.场景音频 === 'object') ? 卡.场景音频 : { 启用: true, 规则: [] }
      if (!Array.isArray(音频.规则)) 音频.规则 = []
      const 已有雨规则 = 音频.规则.some(r => r && r.目标 === '天气' && /雨/.test(String(r.值 || '')))
      if (!已有雨规则) {
        if (音频.启用 !== false) 音频.启用 = true
        音频.规则.push({
          目标: '天气',
          值: '小雨/中雨/大雨/暴雨/雷雨',
          主曲: { 动作: '保持' },
          音层: [{ 轨道: 'ambient', 素材: 雨天环境音代号, 音量: 34, 循环: true }],
        })
        卡.场景音频 = 音频
        已补雨天环境音 = true
      }
    }
  }

  // 终检：规范配置 + 跨地点别名冲突检查
  const 规范后背景 = 自动背景API.规范配置(背景配置)
  const 校验 = 自动背景API.校验配置(规范后背景)
  if (!校验.ok) {
    throw new Error('挂载内置场景包校验失败：' + 校验.错误.join('；'))
  }

  if (!仅预览 && 新增地点.length > 0) {
    mkdirSync(mediaDir, { recursive: true })
    mkdirSync(join(工程目录, 'vault', 'media'), { recursive: true })
    for (const [文件名, 字节] of 待写文件) {
      const 目标路 = join(mediaDir, 文件名)
      if (!existsSync(目标路)) writeFileSync(目标路, 字节)
    }
    writeFileSync(manifestPath, JSON.stringify(媒体API.规范Manifest(清单), null, 2) + '\n', 'utf8')
    卡.自动背景 = 规范后背景
    writeFileSync(cardPath, JSON.stringify(卡, null, 2) + '\n', 'utf8')
  }

  return {
    ok: true,
    本地可用: true,
    仅预览: !!仅预览,
    预设,
    新增地点数: 新增地点.length,
    跳过地点数: 跳过地点.length,
    新增规则数,
    新增媒体数,
    复用媒体数,
    总地点数: 规范后背景.地点.length,
    按需地点将自动启用: 规范后背景.地点.length >= 5,
    已补雨天环境音,
    雨天环境音代号,
    别名冲突数: 列(校验.别名冲突).length,
    别名冲突: 校验.别名冲突 || [],
    新增地点,
    跳过地点,
    说明: 新增地点.length
      ? `已一键挂载 ${新增地点.length} 处高自由度内置场景（新增 ${新增规则数} 条时段/天气/季节规则、${新增媒体数} 份新实图，避开 ${跳过地点.length} 处已有地点${已补雨天环境音 ? '，并自动挂好雨天环境音' : ''}）；总地点 ${规范后背景.地点.length} 处，导出自动按需地点（0 常驻 Token 膨胀）。`
      : `目标预设里的 ${跳过地点.length} 处地点均已在工程中存在，未覆盖任何作者原设定。`,
  }
}
