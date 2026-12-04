import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createContext, runInContext } from 'node:vm'
import { 规划素材模板 } from './lib-one-click-assets.mjs'
import { 检查宝可梦素材, 检查普通文本需求 } from './lib-one-click-playstyle-assets.mjs'
import { Gal演出需求键, Gal素材关联, Gal节点条件引用素材, 规划默认Gal演出 } from './lib-one-click-gal-staging.mjs'
import { 加载Gal关系API, 同步自动关系阶段注入, 同步自动亲密边界 } from './lib-one-click-relation-ejs.mjs'
import { 创建素材来源核验 } from './lib-one-click-provenance.mjs'
import { 创建授权素材检索, 读取授权素材配置 } from './lib-one-click-authorized-library.mjs'
import { 创建图像回收, 生成图像待办 } from './lib-one-click-image-handoff.mjs'
import { 创建内置背景自动绑定, 唯一匹配内置背景, 是已登记内置背景, Gal背景代号 } from './lib-one-click-builtin-backgrounds.mjs'
import { 创建内置演出素材绑定 } from './lib-one-click-builtin-performance.mjs'
import { 准备Gal默认配乐 } from './lib-gal-default-music.mjs'

const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 等同 = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const 槽位键 = x => Gal演出需求键(x.类别 === '立绘' ? { ...x, 表情:x.表情 || '平静' } : x)

async function 加载API(根, Gal = false) {
  const 上下文 = createContext({})
  上下文.window = 上下文
  const 文件们 = ['主题模板.js', '素材登记.js', '媒体清单.js', '制作区.js', '自动背景配置.js']
  const 关系API = Gal ? await 加载Gal关系API(根) : null
  if (Gal) 文件们.push('变量演出.js', '事件正文规范.js')
  for (const 文件 of 文件们) {
    const 路 = join(根, 'prototype', 文件)
    runInContext(await readFile(路, 'utf8'), 上下文, { filename: 路 })
  }
  return { 媒体API: 上下文.媒体清单, 素材登记API: 上下文.素材登记, 制作API: 上下文.制作区, 自动背景API: 上下文.自动背景配置,
    关系API, 变量演出API: 上下文.变量演出, 事件正文API: 上下文.事件正文规范 }
}

function 基础需求(配置, 图, 清单, 词条) {
  const 节点 = 列(图?.节点)
  const 人物词条 = 词条.filter(x => x.board === 'entity' && ['person_main', 'person_minor'].includes(x.sub))
  const 词条表 = new Map(人物词条.map(条 => [条.title, 条]))
  const 角色ID表 = new Map(人物词条.map(条 => [条.id, 条]))
  const 需求 = new Map()
  const 场景节点 = new Set()
  const 放 = x => 需求.set(槽位键(x), x)
  function 请求立绘(名, 表情) {
    const 条 = 词条表.get(名)
    if (条?.id) 放({ 类别: '立绘', 词条ID: 条.id, 角色: 名, 表情,
      图片要求: { 要求: '根据人物设定绘制透明背景立绘。人物：' + 名 + '，表情：' + 表情 + '。' +
        文(条.body).slice(0, 1500), 透明背景: true } })
  }
  if (配置.呈现 === 'galgame') for (const 条 of 词条表.values()) {
    if (条.sub === 'person_main') 请求立绘(条.title, '平静')
  }
  for (const n of 节点) {
    if (配置.呈现 === 'galgame') for (const 人物 of 列(n.人物)) {
      const 名 = typeof 人物 === 'string' ? 人物 : 人物?.角色
      请求立绘(名, 文(人物?.表情) || '平静')
    }
    const 场景 = 文(n.场景)
    if (配置.呈现 === 'galgame' && 场景 && !场景节点.has(场景)) {
      场景节点.add(场景)
      放({ 类别: '背景', 节点ID: n.id, 名称: 场景, 自动补充建议: true,
        图片要求: { 要求: '绘制这一场景的背景：' + 场景, 透明背景: false } })
    }
    const cg = typeof n.cg === 'string' ? n.cg : n.cg?.有 === true ? n.cg.名 : ''
    if (cg) 放({ 类别: 'CG', 节点ID: n.id, 媒体: cg })
    const bgm = n.音乐?.bgm || n.普通配乐?.bgm
    if (typeof bgm === 'string' && bgm && bgm !== 'stop') 放({ 类别: 'BGM', 节点ID: n.id, 媒体: bgm })
  }
  // 既有明确绑定也是本次实际交付需求，不能只重认自动推导出来的槽。
  for (const 条 of 列(清单?.条目)) {
    if (!['立绘', '背景', 'CG', 'BGM'].includes(条.类别)) continue
    if (条.类别 === '立绘' && 配置.呈现 !== 'galgame') continue
    if (条.人物素材绑定?.备选) continue
    for (const 关联 of 列(条.关联)) {
      const n = 节点.find(x => x.id === 关联)
      const 角色 = 条.人物素材绑定 ? 角色ID表.get(条.人物素材绑定.人物ID) : 词条表.get(条.角色)
      if (条.类别 === '立绘' ? !角色?.id : !n) continue
      // 旧工程只有普通节点关联时，已经写入条件规则的素材也不能补成节点默认演出。
      if (配置.呈现 === 'galgame' && Gal节点条件引用素材(n, 条)) continue
      const 角色素材ID = /^角色素材库 ([a-f0-9-]+)$/i.exec(文(条.说明))?.[1]
      const x = { 类别: 条.类别, 节点ID: n?.id, 词条ID: 角色?.id, 角色: 角色?.title || 条.角色, 表情: 条.表情, 媒体: 条.code, 角色素材ID }
      if (!需求.get(槽位键(x))?.媒体) 放(x)
    }
  }
  return [...需求.values()]
}

function 检查Gal默认舞台({ 图, 卡, 开场, 条目, 清单, 范围, API }) {
  const { 媒体API, 素材登记API, 自动背景API, 变量演出API } = API
  const 来源 = {
    图, 卡,
    开场: [...(开场?.enabled === false ? [] : 列(开场?.items)),
      { title:'剧情导图开场白', content:文(图?.开场白?.文本 || 图?.开场白) }],
    条目们: 条目.filter(x => x.enabled !== false).map(x => ({ 标题:x.title, 正文:x.body })),
    人物素材名册: 条目.filter(x => x.enabled !== false && x.board === 'entity' && ['person_main','person_minor'].includes(x.sub)),
  }
  const 引用 = 媒体API.收集引用(来源, 清单, { 范围 })
  const 发布 = 媒体API.玩家发布计划(清单, 来源, { 范围, 引用 })
  const 缺项 = new Map()
  const 显式媒体 = new Set()
  function 查(位置, 输入, 控件, 必选 = false, 类别) {
    const 名 = 文(typeof 输入 === 'string' ? 输入 : 输入?.代号 || 输入?.code || 输入?.id || 输入?.用途 ||
      输入?.名称 || 输入?.文件 || 输入?.引用 || 输入?.链接)
    if ((!名 && !必选) || /^(?:stop|保持|停止)$/i.test(名) || /^#X0[BASV]$/i.test(名)) return
    const 条 = 名 && 媒体API.查媒体(清单, 名)
    if (条) 显式媒体.add(条.code)
    const 代号 = 条?.code || 媒体API.规范代号(名)
    const 原因 = !名 ? '已启用该演出，请在' + 控件 + '选择素材或取消该项'
      : !条 ? '引用尚未在媒体库登记或核实，请在' + 控件 + '补齐并重新绑定，或移除该引用'
      : !媒体API.媒体适合当前卡(条, 范围) || (类别 && 条.类别 !== 类别)
        ? '登记素材的类型或适用范围不符，请在' + 控件 + '重新选择，或移除该引用'
        : '已登记素材尚无舞台交付凭据，请在' + 控件 + '核对文件和绑定，或移除该引用'
    缺项.set(位置 + '\0' + 名, { 位置, ...(代号 ? { 代号 } : {}),
      原因:位置 + (代号 ? '（' + 代号 + '）' : '') + '：' + 原因 })
  }
  for (const 码 of 引用.引用) 查(引用.按来源[码], 码, '「媒体库」和对应正文')
  const 固定正文 = [
    ...来源.开场.map(x => ({ 位置:'开场「' + (x.title || x.id || '开场白') + '」', 正文:x.content })),
    ...条目.filter(x => x.enabled !== false && x.board === 'event')
      .map(x => ({ 位置:'词条「' + x.title + '」', 正文:x.body })),
  ]
  for (const { 位置, 正文 } of 固定正文) {
    for (const 行 of 文(正文).split(/\r?\n/)) {
      const 块 = /^\s*【界面】\s*(\{.*\})\s*$/.exec(行)
      if (!块) continue
      let 界面
      try { 界面 = JSON.parse(块[1]) } catch { continue }
      查(位置 + '中的 CG', 界面.cg, '「媒体库」和对应正文', false, 'CG')
      查(位置 + '中的 BGM', 界面.bgm, '「媒体库」和对应正文', false, 'BGM')
    }
  }
  for (const n of 列(图?.节点)) {
    const 节点 = '节点「' + (n.标题 || n.id) + '」'
    const 控件 = '「剧情导图」的该节点'
    查(节点 + '的背景', n.背景?.素材 || n.背景, 控件, false, '背景')
    if (typeof n.cg === 'string' || n.cg?.有 === true) 查(节点 + '的 CG', n.cg?.名 || n.cg, 控件, n.cg?.有 === true, 'CG')
    for (const [轨, 值] of Object.entries(n.音乐 || {})) 查(节点 + '的音乐 ' + 轨, 值, 控件)
    const 视频 = n.视频演出 || n.视频
    if (视频 && 视频.启用 !== false) {
      查(节点 + '的事件视频', 视频.码 || 视频.code || 视频.引用 || 视频.桌面原片 || 视频.名 || 视频,
        '「剧情导图」的「事件视频」', true, '视频')
    }
    for (const 演 of 列(n.演出)) {
      const 类别 = 变量演出API.动作(演?.类型)?.类别
      const 素材 = 演?.素材 || 演?.代号 || 演?.code || 演?.引用 || 演?.文件 || (类别 ? 演?.值 || 演?.名称 : null)
      查(节点 + '的演出 ' + (演?.类型 || ''), 素材, 控件, !!类别, 类别)
    }
    for (const 条件 of 列(n.变量触发)) {
      const 动作 = 条件?.动作
      const 类别 = 变量演出API.动作(动作?.类型)?.类别
      if (类别) 查(节点 + '的变量触发 ' + 类别, 动作.代号 || 动作.名称 || 动作.链接, 控件, true, 类别)
    }
    for (const 目标 of 列(n.目标)) for (const 素材 of 列(目标?.奖励?.CG)) 查(节点 + '的目标奖励 CG', 素材, 控件, true, 'CG')
  }
  const 背景 = 自动背景API.规范配置(卡?.自动背景)
  if (背景.启用) {
    const 控件 = '「自动背景」'
    查('自动背景的中性图', 背景.默认.中性素材, 控件, false, '背景')
    for (const 地点 of 背景.地点.filter(x => !x.禁用 && x.自动 !== false)) {
      查('地点「' + 地点.名称 + '」的底图', 地点.默认素材, 控件, false, '背景')
      for (const 规则 of 地点.规则) 查('地点「' + 地点.名称 + '」的背景规则', 规则.素材, 控件, false, '背景')
    }
    for (const 规则 of 背景.规则) 查('自动背景规则「' + 规则.id + '」', 规则.素材, 控件, false, '背景')
    for (const 绑定 of 背景.绑定) 查('自动背景的节点「' + 绑定.节点 + '」', 绑定.素材, 控件, false, '背景')
  }
  if (卡?.制作区?.确定 === true) 查('开场配乐', 卡.制作区.参数?.开场配乐, '「制作区」的「开场配乐」', false, 'BGM')
  if (卡?.场景音频?.启用 === true) for (const [序, 规则] of 列(卡.场景音频.规则).entries()) {
    const 位置 = '场景音频第 ' + (序 + 1) + ' 条规则'
    if (规则.目标 === 'CG') 查(位置 + '的目标 CG', 规则.值, '「场景音频」', true, 'CG')
    if (规则.主曲?.动作 === '切换') 查(位置 + '的主曲', 规则.主曲.素材, '「场景音频」', true, 'BGM')
    for (const 层 of 列(规则.音层)) 查(位置 + '的音层', 层.素材, '「场景音频」', true)
  }
  for (const 行 of 素材登记API.规范登记(卡?.素材登记).条目) 查('旧素材登记「' + 行.用途 + '」', 行.文件, '「媒体库」', true)
  for (const [类, 项们] of Object.entries({ chars:图?.素材?.chars, scene:图?.素材?.scene, cg:图?.素材?.cg,
    video:图?.素材?.video, ...图?.素材?.audio })) {
    for (const 名 of Object.keys(项们 || {})) 查('旧导图素材「' + 类 + ' / ' + 名 + '」', 名, '「剧情导图」和「媒体库」')
  }
  let 有模板配乐 = false
  if (发布.条目.length) {
    const 模板曲 = new Map(准备Gal默认配乐(媒体API).清单.条目.map(x => [x.id, x]))
    for (const 条 of 发布.条目) {
      if (显式媒体.has(条.code)) continue
      const 默认 = 模板曲.get(条.id)
      if (默认 && 条.哈希 === 默认.哈希 && 条.文件 === 默认.文件 && !条.强制随卡发布 && 等同(条.关联, 默认.关联)) {
        有模板配乐 = true
      } else {
        查('媒体库的发布项「' + 条.名称 + '」', 条.code, '「媒体库」')
      }
    }
  }
  return { 缺项:[...缺项.values()], 有模板配乐 }
}

function 上传令牌(id, 工程) {
  const h = createHash('sha256').update(JSON.stringify([id, 工程])).digest('hex')
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-8' + h.slice(17, 20) + '-' + h.slice(20, 32)
}

async function 保存Gal关系({ 当前, 请求, 变量读, 卡读, 关系阶段表现, 新变量, 图, 关系API }) {
  const { project, vault } = 当前
  const 确认 = 结果 => {
    if (结果.project !== project || 结果.vault !== vault) throw Error('Gal 关系保存时工程已变化')
  }
  if (新变量.length) {
    确认(变量读)
    const vars = { ...(变量读.vars || {objects: []}), variables:[...列(变量读.vars?.variables), ...新变量] }
    await 请求('/api/variables', { expectedProject:project, expectedVault:vault, expectedRevision:变量读.revision, vars })
    const 回读 = await 请求('/api/variables')
    确认(回读)
    for (const v of 新变量) if (!列(回读.vars?.variables).some(x => x.id === v.id && x.title === v.title && x.type === v.type)) {
      throw Error('Gal 关系变量未由正式入口写回：' + v.title)
    }
  }
  if (!关系阶段表现) return
  const 原配置 = 卡读.card?.关系阶段表现
  const 角色们 = Object.keys(关系阶段表现.角色).filter(角色 => !Object.hasOwn(原配置?.角色 || {}, 角色))
  const 注入 = await 同步自动关系阶段注入({ 当前, 图, 旧关系配置:原配置, 关系配置:关系阶段表现, 角色们, 请求, 关系API })
  if (注入.length !== 角色们.length) throw Error('部分 Gal 关系阶段没有生成正式 EJS')
  for (const { 角色, 注入:引用 } of 注入) {
    关系阶段表现.角色[角色].条目 = { ...关系阶段表现.角色[角色].条目, 注入:引用 }
  }
  const 最新 = await 请求('/api/card')
  确认(最新)
  if (!等同(最新.card?.关系阶段表现, 原配置)) throw Error('作者关系阶段已变化，保留现有配置')
  await 请求('/api/card', { expectedProject:project, expectedVault:vault, expectedRevision:最新.revision,
    card:{ ...最新.card, 关系阶段表现 } })
  const 阶段回读 = await 请求('/api/card')
  确认(阶段回读)
  if (!等同(阶段回读.card?.关系阶段表现, 关系阶段表现)) throw Error('Gal 关系阶段未通过正式卡片回读')
}

export async function 核对普通素材现稿({ 工作室根, 当前, 请求, 任务 }) {
  const { project, vault } = 当前
  const 配置 = 任务.配置
  const 范围 = 配置.呈现 + '/' + 配置.玩法
  const [状态, { card: 卡 }, 图读, 媒体读, { openings: 开场 }, API] = await Promise.all([
    请求('/api/state'), 请求('/api/card'), 请求('/api/storymap'), 请求('/api/media-manifest'),
    请求('/api/openings'), 加载API(工作室根)
  ])
  if (状态.project !== project || 状态.vault !== vault || 图读.坏了 || !媒体读.指纹 || 媒体读.校验?.ok !== true) {
    throw Error('当前作者工程、导图或正式素材清单无法核对')
  }
  const 清单 = 媒体读.清单, 图 = 图读.图
  const { 媒体API } = API
  const 需求 = 基础需求(配置, 图, 清单, 状态.entries)
  const 普通 = 检查普通文本需求({ 配置, 图, 卡, 清单, 需求, 原始状态:状态, 开场, 媒体API })
  const 缺项 = [], 已绑定 = []
  if (卡?.制作区?.确定 !== true || 卡.制作区.模板 !== 配置.模板) 缺项.push({ 原因:'制作模板未确认落盘' })
  if (!普通.纯文本可交付) {
    const 发布 = 媒体API.玩家发布计划(清单, { 图, 卡, 开场:开场?.enabled === false ? [] : 列(开场?.items),
      条目们:状态.entries.filter(x => x.enabled !== false).map(x => ({ 标题:x.title, 正文:x.body })) }, { 范围 })
    const 明确 = [...new Set([...普通.源引用, ...需求.map(x => x.媒体).filter(Boolean),
      ...发布.代号, ...列(图?.节点).flatMap(x => [typeof x.背景 === 'string' ? x.背景 : x.背景?.素材, x.视频演出?.码, x.视频演出?.code]),
      ...列(卡?.自动背景?.启用 !== false ? 卡?.自动背景?.绑定 : []).map(x => x.素材)].filter(Boolean))]
    const 已核实 = 任务.已核实素材授权 || {}
    const 授权配置 = await 读取授权素材配置(工作室根)
    const 核验 = 创建素材来源核验({ 工程:project, 仓:vault, 媒体目录:join(project, 'media'), 媒体API,
      授权记录: [...列(已核实.记录), ...列(授权配置.授权).filter(x => !x?.来源库ID)],
      原工程素材: { 工程:project, 仓:vault, 清单, 用途:'续作', 作者提供:列(已核实.本工程作者提供) } })
    const 已查 = new Set()
    for (const 代号 of 明确) {
      const 条 = 媒体API.查媒体(清单, 代号)
      if (条?.id && 已查.has(条.id)) continue
      if (条?.id) 已查.add(条.id)
      const 来源 = 条 && await 核验.核实来源({ 条目:条, 范围 })
      if (来源?.可用) 已绑定.push({ 类别:条.类别, 代号:条.code, 文件:条.文件, 来源 })
      else 缺项.push({ 代号, 原因:'当前稿的明确素材引用缺正式登记、可用文件或已核实来源' })
    }
    if (!明确.length) 缺项.push({ 原因:'当前稿有明确演出设置，未确认可用媒体' })
  }
  return { 完成:!缺项.length, 缺项, 已绑定, ...(普通.纯文本可交付 ? { 素材模式:'纯文本，无实际媒体需求' } : {}) }
}

export async function 工作室素材({ 工作室根, 当前, 请求, 任务, 生成素材需求, 生成默认演出建议, 内置素材 = [] }) {
  const { project, vault } = 当前
  if (!project || !vault || !任务?.id) throw new Error('缺少当前工作室工程身份或一键制卡任务 ID')
  const 配置 = 任务.配置
  if (配置.呈现 === 'pokemon' && 配置.玩法 === 'pokemon') return 检查宝可梦素材({ 当前, 请求, 工作室根 })
  if (!['normal', 'galgame'].includes(配置.呈现)) {
    return { 完成: false, 缺项: [{ 原因: '当前玩法沿用独立素材交付路径' }], 已绑定: [], 生图交接: [] }
  }
  const 范围 = 配置.呈现 + '/' + 配置.玩法
  const Gal = 配置.呈现 === 'galgame'
  const 确认归属 = (结果, 名) => {
    if (结果.project !== project || 结果.vault !== vault) throw new Error(名 + '的工程已切换')
  }
  const 角色路线 = '/api/role-assets?' + new URLSearchParams({ project, vault })
  const [状态, 卡读, 图读, 媒体读, 角色读, API, 开读] = await Promise.all([
    请求('/api/state'), 请求('/api/card'), 请求('/api/storymap'), 请求('/api/media-manifest'),
    请求(角色路线), 加载API(工作室根, Gal), Gal ? null : 请求('/api/openings')
  ])
  for (const [r, 名] of [[状态, '设定库'], [卡读, '卡片'], [角色读, '角色库'], ...(开读 ? [[开读,'开场']] : [])]) 确认归属(r, 名)
  if (图读.坏了 || !媒体读.指纹 || 媒体读.校验?.ok === false) throw new Error('剧情图或素材清单无法安全整理')
  const 媒体状态 = { 指纹:媒体读.指纹, 清单:API.媒体API.规范清单(媒体读.清单) }
  function 记媒体状态(结果) {
    if (!结果?.ok || !结果.指纹 || !结果.清单 || 结果.校验?.ok === false) throw Error('素材清单保存或回读失败')
    媒体状态.指纹 = 结果.指纹
    媒体状态.清单 = API.媒体API.规范清单(结果.清单)
  }
  async function 保存清单(清单) {
    if (等同(清单, 媒体状态.清单)) return
    const 保存 = await 请求('/api/media-manifest', { 工程:project, 仓:vault, 基指纹:媒体状态.指纹, 清单 })
    记媒体状态(保存)
  }
  async function 请求内置(路, 参数) {
    const 结果 = await 请求(路, 参数)
    if (路 === '/api/media-manifest' && 参数 === undefined) 记媒体状态(结果)
    return 结果
  }
  const 卡 = 卡读.card || {}
  const 图 = 图读.图 || null
  const 媒体目录 = join(project, 'media')
  const 角色API = await import(pathToFileURL(join(工作室根, 'lib-role-assets.mjs')).href)
  const 来源卡 = await readFile(join(vault, '来源卡.json'), 'utf8').then(JSON.parse, e => {
    if (e.code !== 'ENOENT') throw e
  })
  const 角色素材库 = 角色API.读取角色素材(vault, 媒体目录, 来源卡?.format === 'eleckoi.character-card' ? 来源卡 : null)
  if (角色素材库.revision !== 角色读.revision) throw new Error('角色素材库已修改，请刷新后继续整理')

  const 已核实 = 任务.已核实素材授权 || {}
  const 授权配置 = await 读取授权素材配置(工作室根)
  const 版权 = { ...已核实, 记录: [...列(已核实.记录), ...列(授权配置.授权).filter(x => !x?.来源库ID)] }
  const 令牌 = 上传令牌(任务.id, project)
  const 授权检索 = 创建授权素材检索({ 配置: 授权配置, 当前, 任务, 范围,
    媒体API: API.媒体API, 角色API, 请求, 上传令牌: 令牌 })
  const 核验 = 创建素材来源核验({
    工程: project, 仓: vault, 媒体目录, 媒体API: API.媒体API, 角色素材库,
    读角色素材字节: 角色API.读角色素材字节, 请求, 上传令牌: 令牌,
    授权记录: 列(版权.记录), 原工程素材: {
      工程: project, 仓: vault, 清单: 媒体读.清单, 用途: 任务.素材用途 || '续作',
      作者提供: 列(版权.本工程作者提供)
    }
  })
  const 默认需求 = 基础需求(配置, 图, 媒体读.清单, 列(状态.entries))
    .filter(x => {
      const 当前媒体 = x.媒体 && API.媒体API.查媒体(媒体读.清单, x.媒体)
      return !当前媒体 || API.媒体API.媒体适合当前卡(当前媒体, 范围)
    })
  const 建议 = typeof 生成素材需求 === 'function' ? await 生成素材需求({
    配置, 图, 卡, 条目: 状态.entries, 基础需求: 默认需求, 媒体清单: 媒体读.清单
  }) : 生成素材需求
  const 标识 = Gal && JSON.parse(await readFile(join(vault, '作品标识.json'), 'utf8'))
  const 新建Gal = Gal && basename(project) === '一键制卡-' + 任务.id &&
    标识?.作品id === 'eleckoi.work.v1:' + 任务.id && 图?.模式 === 'galgame'
  const 选用内置 = Gal && 任务.使用内置素材 === true
  const 内置参数 = { 目录:内置素材, 工程:project, 仓:vault, 范围, 请求:请求内置,
    媒体API:API.媒体API, 内置素材根:join(工作室根, 'prototype', '内置素材') }
  const 绑定内置背景 = 列(内置素材).length && (选用内置 || (新建Gal && 任务.使用内置素材 === undefined))
    ? 创建内置背景自动绑定(内置参数)
    : null
  const 内置背景 = 绑定内置背景 && (async 输入 => {
    // 正式内置导入会写清单。先按原指纹保存前序素材的关联，避免回读覆盖本轮草稿。
    await 保存清单(输入.清单)
    const 结果 = await 绑定内置背景(输入)
    if (结果.错误) await 请求内置('/api/media-manifest')
    return { ...结果, 清单:媒体状态.清单 }
  })
  const 内置演出素材 = 选用内置 && 列(内置素材).length
    ? 创建内置演出素材绑定({ ...内置参数, 作品:标识?.作品id, 词条:状态.entries, 保存清单 })
    : null
  const 变量初 = 新建Gal ? await 请求('/api/variables') : null
  let 演出建议 = {}, 建议失败 = null
  if (新建Gal && 生成默认演出建议) {
    try { 演出建议 = await 生成默认演出建议({ 图, 条目: 状态.entries, 变量: 变量初.vars }) || {} }
    catch (error) { 建议失败 = error.message }
  }
  const 初演出 = 新建Gal ? 规划默认Gal演出({ 新建Gal, 仅地点取内置底图:选用内置, 图, 卡,
    词条:状态.entries, 变量:变量初.vars, 建议:演出建议 }, API) : null
  const 自动背景节点 = new Set(列(初演出?.素材需求).filter(x => x.背景变体ID).map(x => x.节点ID))
  const 地点底图需求 = new Map(列(初演出?.素材需求).filter(x => x.仅地点底图).map(x => [x.节点ID, x]))
  const 实际默认 = 默认需求.filter(x => {
    if (x.类别 !== '背景' || !自动背景节点.has(x.节点ID)) return true
    if (!x.媒体) return false
    const 需求 = 地点底图需求.get(x.节点ID)
    if (!需求) return true
    // 已导入的目录底图仍按原文走自动地点，避免续作把清单关联写成节点固定图。
    const 媒体 = API.媒体API.查媒体(媒体读.清单, x.媒体)
    const 节点 = 列(图?.节点).find(n => n.id === x.节点ID)
    const { 条目 } = 唯一匹配内置背景({ 需求, 节点, 目录:内置素材 })
    return !是已登记内置背景(媒体, 条目)
  })
  const 自动建议 = 列(建议).filter(x => x && typeof x === 'object')
    .filter(x => x.类别 !== '背景' || x.媒体 || x.角色素材ID || !地点底图需求.has(x.节点ID))
    .map(({ 条件素材槽, 仅登记条件素材, 背景变体ID, 仅地点底图, ...x }) => ({
      ...x, 自动补充建议: Gal && !x.媒体 && !x.角色素材ID,
    }))
  const 需求 = [...new Map([...自动建议, ...实际默认.filter(x => !x.媒体), ...列(初演出?.素材需求),
    ...实际默认.filter(x => x.媒体)].map(x => [槽位键(x), { ...x }])).values()]
  const 本轮暂缓候选 = new Set(Gal && typeof 任务.使用内置素材 === 'boolean' && 任务.保留现有素材
    ? 需求.filter(x => !x.媒体 && !x.角色素材ID && ['立绘', '背景', 'CG', 'BGM'].includes(x.类别)).map(槽位键)
    : [])
  for (const 项 of 需求) if (项.类别 === '立绘') {
    const 词条 = 列(状态.entries).find(x => x.id === 项.词条ID && x.board === 'entity' && ['person_main','person_minor'].includes(x.sub))
    if (词条) 项.角色 = 词条.title
  }
  const 角色 = 列(角色读.items)
  for (const 项 of 需求) {
    delete 项.本地附件立绘
    if (项.媒体 || 项.角色素材ID) continue
    const 名称 = 项.类别 === '立绘' ? 项.角色 + '（' + (项.表情 || '平静') + '）' : 项.名称
    const 候选 = 角色.flatMap(x => {
      if (x.name !== 名称 || ![范围,'both'].includes(x.scope)) return []
      const 权 = 列(版权.记录).find(row => row.分类 === '角色素材' && row.ID === x.id && row.摘要 === x.hash &&
        row.允许成卡 === true && row.已核实 === true && row.工程 === project && row.仓 === vault &&
        [范围,'both'].includes(row.范围))
      if (!权) return []
      const 标注 = 权.标注 || {}
      return [{ id:x.id, 顺序键:x.id, 摘要:x.hash,
        身份: 标注.角色词条ID === 项.词条ID ? 项.词条ID : '',
        表情: 文(标注.表情) || 项.表情 || '平静', 套组: 文(标注.套组), 画风: 文(标注.画风) }]
    })
    if (项.类别 === '立绘' && 候选.length) 项.本地附件立绘 = 候选
    else if (候选.length === 1) 项.角色素材ID = 候选[0].id
  }

  const 生成 = 任务.图像附件 || {}
  const 回收图像 = 生成.输出目录 ? 创建图像回收({
    工程: project, 仓: vault, 输出目录: 生成.输出目录, 待办: 列(生成.待办),
    回执: 列(生成.回执), 请求, 上传令牌: 令牌
  }) : undefined
  const 普通 = 检查普通文本需求({ 配置, 图, 卡, 清单:媒体读.清单, 需求,
    原始状态:状态, 开场:开读?.openings, 媒体API:API.媒体API })
  const 计划 = await 规划素材模板({
    纯文本可交付: 普通.纯文本可交付,
    配置, 图, 卡, 媒体清单: 媒体读.清单, 需求, 可复用资源: 角色, 作者模板: 任务.作者模板
  }, { ...API, ...核验, ...授权检索, 回收图像, 内置背景, 内置演出素材 })

  await 保存清单(计划.媒体清单)
  if (!等同(计划.图, 图)) {
    await 请求('/api/storymap', { project, vault, 期望图保存标识: 图读.图保存标识, 图: 计划.图 })
  }
  if (Object.keys(计划.卡补丁).length) {
    await 请求('/api/card', { expectedProject: project, expectedVault: vault, expectedRevision: 卡读.revision,
      card: { ...卡, ...计划.卡补丁 } })
  }

  const [媒体回读, 卡回读, 图回读] = await Promise.all([
    请求('/api/media-manifest'), 请求('/api/card'), 请求('/api/storymap')
  ])
  确认归属(卡回读, '卡片')
  const 缺项 = [...计划.缺项]
  const 已绑定 = 计划.已绑定.filter(x => 列(媒体回读.清单?.条目)
    .some(row => row.code === x.代号 && row.文件 === x.文件 && row.关联?.includes(x.关联)))
  if (已绑定.length !== 计划.已绑定.length) 缺项.push({ 原因: '素材回读未保留全部绑定' })
  if (!Gal && !普通.纯文本可交付) {
    const 无法用 = new Set(普通.未登记)
    for (const 码 of 普通.源引用) {
      if (已绑定.some(x => x.代号 === 码)) continue
      if (无法用.has(码)) { 缺项.push({ 代号:码, 原因:'正文或开场引用未登记或不适用于当前卡型' }); continue }
      const 条 = API.媒体API.查媒体(媒体回读.清单, 码)
      const 原来源 = 条 && await 核验.核实来源({ 条目:条, 范围 })
      const 来源 = 授权检索.保留来源({ 条目:条, 来源:原来源 })
      if (来源?.可用) 已绑定.push({ 类别:条.类别, 代号:条.code, 文件:条.文件, 放置:'已有正文或开场引用', 来源 })
      else 缺项.push({ 代号:码, 原因:'现有正文或开场引用缺可核实素材文件及来源' })
    }
    if (!需求.length && 普通.结构媒体 && !已绑定.length) 缺项.push({ 原因:'存在显式演出或素材绑定，尚未确认具体可用媒体' })
  }
  if (卡回读.card?.制作区?.确定 !== true || 卡回读.card.制作区.模板 !== 配置.模板) 缺项.push({ 原因: '制作模板未确认落盘' })
  if (配置.模板 === 'gal-say-multi' && !列(状态.entries).some(x => x.title === '输出格式规定（新窗口）')) {
    缺项.push({ 原因: '多窗口模板待正式制作入口同步新窗口格式词条' })
  }
  for (const x of 已绑定) {
    const n = 列(图回读.图?.节点).find(row => row.id === x.节点ID)
    const t = 列(媒体回读.清单?.条目).find(row => row.code === x.代号)
    const 值 = x.放置 === 'Galgame 节点 CG' ? n?.cg?.名 || n?.cg
      : x.放置 === 'Galgame 节点音乐' ? n?.音乐?.bgm
      : x.放置 === '普通剧情配乐' ? n?.普通配乐?.bgm : null
    if ((x.放置 === 'Galgame 节点自动背景' && !列(卡回读.card?.自动背景?.绑定)
      .some(r => r.节点 === x.节点ID && Gal背景代号(r.素材) === x.代号)) ||
      (['Galgame 节点 CG', 'Galgame 节点音乐', '普通剧情配乐'].includes(x.放置) &&
      ![x.代号, t?.id, t?.名称].includes(值))) 缺项.push({ 原因: '节点演出回读未保留绑定', 节点ID: x.节点ID })
  }
  let Gal演出 = null
  let Gal最终卡 = 卡回读.card, Gal最终图 = 图回读.图
  if (新建Gal) {
    try {
      if (建议失败) 缺项.push({ 原因: 'Gal 演出建议未取得：' + 建议失败 })
      const 新变量读 = await 请求('/api/variables')
      const 实演出 = 规划默认Gal演出({ 新建Gal, 仅地点取内置底图:选用内置, 图:图回读.图, 卡:卡回读.card, 词条:状态.entries,
        变量:新变量读.vars, 建议:演出建议, 素材回读:已绑定 }, API)
      const { 关系阶段表现, ...独立卡补丁 } = 实演出.卡补丁
      if (关系阶段表现 || 实演出.新变量.length || 实演出.已配置.some(x => ['好感','心防'].includes(x.类别))) {
        await 保存Gal关系({ 当前, 请求, 变量读:新变量读, 卡读:卡回读, 关系阶段表现, 新变量:实演出.新变量,
          图:实演出.图, 关系API:API.关系API })
      }
      const 最新卡 = await 请求('/api/card')
      确认归属(最新卡, '卡片')
      if (Object.keys(独立卡补丁).length) {
        if (!等同(最新卡.card?.自动背景, 卡回读.card?.自动背景)) throw Error('作者背景设置已变化，保留现有配置')
        await 请求('/api/card', { expectedProject:project, expectedVault:vault, expectedRevision:最新卡.revision,
          card:{ ...最新卡.card, ...独立卡补丁 } })
      }
      if (!等同(实演出.图, 图回读.图)) {
        await 请求('/api/storymap', { project, vault, 期望图保存标识:图回读.图保存标识, 图:实演出.图 })
      }
      const [最终卡, 最终图, 最终媒体] = await Promise.all([请求('/api/card'), 请求('/api/storymap'),
        实演出.已配置.some(x => x.条件素材槽) ? 请求('/api/media-manifest') : null])
      确认归属(最终卡, '卡片')
      Gal最终卡 = 最终卡.card
      Gal最终图 = 最终图.图
      for (const 项 of 实演出.已配置) {
        const n = 最终图.图?.节点?.find(x => x.id === 项.位置)
        const 计划节点 = 实演出.图?.节点?.find(x => x.id === 项.位置)
        if (项.条件素材槽) {
          const 资源 = 已绑定.find(x => x.需求?.条件素材槽 === 项.条件素材槽 && x.代号 === 项.代号)
          const 关联 = Gal素材关联(项)
          const 媒体 = 资源 && 列(最终媒体?.清单?.条目).find(x => x.code === 资源.代号 &&
            x.文件 === 资源.文件 && x.类别 === 项.类别 && x.关联?.includes(关联))
          const 对应条件 = 项.方式 === '目标取证'
            ? 列(n?.目标).some(x => x.id === 'auto-cg-' + 项.条件素材槽 && 列(x.奖励?.CG).includes(项.代号))
            : 列(n?.变量触发).some(x => x.动作?.类型 === 项.类别 && x.动作.代号 === 项.代号 &&
              x.动作.名称 === 资源?.名称)
          if (!媒体 || !对应条件) {
            缺项.push({ 原因:'Gal 条件演出二次回读未确认', 位置:项.位置, 类别:项.类别, 条件素材槽:项.条件素材槽 })
            continue
          }
        }
        if (!n || !计划节点 || !['关系影响','变量触发','目标'].every(x => 等同(n[x], 计划节点[x])) ||
            (['地点底图','时段天气背景'].includes(项.类别) && !等同(最终卡.card?.自动背景, 独立卡补丁.自动背景))) {
          缺项.push({ 原因:'Gal 演出回读未确认', 位置:项.位置, 类别:项.类别 })
        }
      }
      Gal演出 = { 已配置:实演出.已配置.filter(x => !缺项.some(y => y.位置 === x.位置 && y.类别 === x.类别 &&
          (!y.条件素材槽 || x.条件素材槽 === y.条件素材槽))),
        未覆盖:实演出.未覆盖 }
    } catch (error) {
      缺项.push({ 原因:'Gal 演出写入或回读未完成：' + error.message })
    }
  }
  if (Gal && (卡.关系阶段表现?.亲密边界 || 列(状态.entries).some(API.关系API.是系统亲密边界条目))) {
    const [当前卡, 当前图] = await Promise.all([请求('/api/card'), 请求('/api/storymap')])
    确认归属(当前卡, '亲密边界卡片')
    if (当前图.坏了) throw new Error('剧情图无法读取，亲密边界暂未同步')
    await 同步自动亲密边界({ 当前, 图: 当前图.图, 关系配置: 当前卡.card?.关系阶段表现, 请求, 关系API: API.关系API })
  }
  const 可暂缓 = 行 => 行.需求 && (行.需求.自动补充建议 === true || 本轮暂缓候选.has(槽位键(行.需求))) &&
    !行.需求.媒体 && !行.需求.角色素材ID &&
    (行.需新图 === true || ['待补音频', '素材待生成或待绑定回读'].includes(行.原因))
  const 作者暂缓 = new Map()
  const 保留必做 = 行 => {
    if (!任务.保留现有素材 || !可暂缓(行)) return true
    作者暂缓.set(槽位键(行.需求), { 类别: 行.需求.类别, 名称: 行.需求.名称, 角色: 行.需求.角色,
      表情: 行.需求.表情, 节点ID: 行.需求.节点ID })
    return false
  }
  const 必做缺项 = 缺项.filter(保留必做)
  if (Gal演出) Gal演出.未覆盖 = Gal演出.未覆盖.filter(保留必做)
  let 默认舞台 = false, 有模板配乐 = false, 可暂缓默认舞台 = false
  if (Gal && !已绑定.length && !必做缺项.length && !Gal演出?.未覆盖.length) {
    const 开 = await 请求('/api/openings')
    确认归属(开, '开场')
    const 舞台 = 检查Gal默认舞台({ 图:Gal最终图, 卡:Gal最终卡, 开场:开.openings, 条目:列(状态.entries),
      清单:媒体回读.清单, 范围, API })
    if (舞台.缺项.length) {
      必做缺项.push(...舞台.缺项)
    } else if (任务.保留现有素材 === true) {
      默认舞台 = true
      有模板配乐 = 舞台.有模板配乐
    } else {
      可暂缓默认舞台 = true
      必做缺项.push({ 原因:'尚无舞台素材绑定。请绑定素材，或在本任务选择「使用现有素材，暂缓自动补作」以默认舞台继续。' })
    }
  }
  const 生图交接 = 生成图像待办({ 工程: project, 仓: vault, 范围 }, 必做缺项)
  return { 完成: !必做缺项.length && !Gal演出?.未覆盖.length && (普通.纯文本可交付 || 默认舞台 || !!已绑定.length),
    ...(普通.纯文本可交付 ? { 素材模式:'纯文本，无实际媒体需求' } : {}),
    ...(默认舞台 ? { 素材模式:'默认舞台，无作者舞台媒体' + (有模板配乐 ? '，保留模板默认配乐' : '') } : {}),
    ...(可暂缓默认舞台 ? { 可暂缓默认舞台: true } : {}),
    缺项: 必做缺项, 已绑定, 生图交接, Gal演出, 指纹: 媒体回读.指纹,
    ...(作者暂缓.size || 默认舞台 ? { 作者暂缓: [...作者暂缓.values()] } : {}) }
}

