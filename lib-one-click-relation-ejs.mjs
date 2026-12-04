import { isDeepStrictEqual } from 'node:util'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { isGalgameStageEntry, stageEntryStableRole } from './lib-galgame-stage-inject.mjs'

export function 加载Gal关系API(工作室根) {
  const 上下文 = createContext({})
  runInContext('globalThis.window = globalThis', 上下文)
  for (const 文件 of ['galgame套件.js', '心防.js', '标签规范.js', '人物词条规范.js', '关系阶段.js']) {
    const 路 = join(工作室根, 'prototype', 文件)
    runInContext(readFileSync(路, 'utf8'), 上下文, { filename: 路 })
  }
  const 生成物 = JSON.parse(readFileSync(join(工作室根, 'prototype', '数值常量.json'), 'utf8'))
  上下文.GAL套件.装生成物(生成物)
  return Object.assign(上下文.关系阶段, { 人物词条规范: 上下文.人物词条规范 })
}

const 列 = x => Array.isArray(x) ? x : []
const 机器来源 = 'galgame-relation-stage'
const 字段 = ['title', 'body', 'content', 'flags', 'hint', 'from']

export function 亲密边界发布视图(条目, 关系配置, 图, 关系API) {
  const 表 = 关系API.阶段表()
  const 卡 = { 关系阶段表现: 关系配置 }
  const 常驻 = 关系API.生成亲密边界常驻(关系配置)
  const 机器条目 = 条目.find(关系API.是系统亲密边界条目)
  const 已占ID = new Set(条目.filter(e => !关系API.是系统亲密边界条目(e)).map(e => e.id))
  const 条目们 = 条目.filter(e => !关系API.是系统亲密边界条目(e)).map(条 => {
    if (!isGalgameStageEntry(条)) return 条
    const 角色 = stageEntryStableRole(条, 卡)
    const body = 关系API.刷新亲密边界段(条.body, 角色, 关系配置, 表, 图)
    return body === 条.body ? 条 : { ...条, body }
  })
  if (常驻) {
    let id = 机器条目?.id || 常驻.稳定键
    for (let n = 2; 已占ID.has(id); n++) id = 常驻.稳定键 + '-' + n
    条目们.push({ id, title: 常驻.标题, body: 常驻.正文, board: 常驻.板, sub: 常驻.子,
      content: 常驻.内容, flags: 常驻.flags, hint: 常驻.hint, hintUse: true, from: 常驻.from, enabled: true })
  }
  return { 条目: 条目们, 是机器条目: 关系API.是系统亲密边界条目 }
}

export async function 同步自动亲密边界({ 当前, 图, 关系配置, 请求, 关系API }) {
  const { project, vault } = 当前
  const 校验 = 回执 => {
    if (回执.project !== project || 回执.vault !== vault) throw new Error('亲密边界同步时工程已切换')
  }
  const 状态 = await 请求('/api/state')
  校验(状态)
  const 条目 = 列(状态.entries)
  const 机器 = 条目.filter(关系API.是系统亲密边界条目)
  const 期望 = 关系API.生成亲密边界常驻(关系配置)
  const 保留 = 期望 ? 机器.shift() : null
  const 视图 = 亲密边界发布视图(条目, 关系配置, 图, 关系API)
  const 投影 = new Map(视图.条目.map(e => [e.id, e]))
  for (const 条 of 条目) {
    if (!isGalgameStageEntry(条)) continue
    const 新 = 投影.get(条.id)
    if (!新 || 新.body === 条.body) continue
    校验(await 请求('/api/update', { project, vault, short: 条.short, entryId: 条.id,
      patch: { body: 新.body }, basePatch: { body: 条.body } }))
  }
  for (const 条 of 机器) {
    await 请求('/api/delete', { short: 条.short, expectedProject: project, expectedVault: vault, expectedId: 条.id,
      expectedBody: 条.body, expectedEntry: 条 })
  }
  if (!期望) return
  let 条 = 保留
  if (!条) {
    const 结果 = await 请求('/api/create', { project, vault, stableKey: 期望.稳定键, board: 期望.板,
      sub: 期望.子, title: 期望.标题, body: 期望.正文, content: 期望.内容, flags: 期望.flags })
    校验(结果)
    条 = 结果.entry
    if (!条?.id || !条.short || 条.title !== 期望.标题 || 条.body !== 期望.正文 ||
        (条.from?.src && 条.from.src !== 期望.from.src))
      throw new Error('亲密边界稳定条目已被占用，保留作者原词条')
  }

  const 更新 = { title: 期望.标题, body: 期望.正文, content: structuredClone(期望.内容),
    flags: structuredClone(期望.flags), hint: 期望.hint, from: { ...条.from, ...期望.from }, enabled: true }
  const patch = Object.fromEntries(Object.entries(更新).filter(([k,v]) => !isDeepStrictEqual(条[k],v)))
  if (Object.keys(patch).length) {
    const basePatch = Object.fromEntries(Object.keys(patch).map(k => [k, 条[k] ?? null]))
    校验(await 请求('/api/update', { project, vault, short: 条.short, entryId: 条.id, patch, basePatch }))
  }
}

// Reuses the author-side generator and the studio's normal entry APIs.
export async function 同步自动关系阶段注入({
  当前, 图, 旧关系配置, 关系配置, 角色们, 请求, 关系API
}) {
  const { project, vault } = 当前
  const 表 = 关系API.阶段表()
  if (!project || !vault || !表.length) throw new Error('关系阶段缺少工作室归属或阶段表')
  const 期望 = (角色, 配置) => 配置?.角色?.[角色] ? 关系API.期望条目(
    角色, 配置.角色[角色], 表, false, 配置.注入上限, { 注入范围: 配置.注入范围, 图, 心墙压档: 配置.心墙压档 !== false, 关系配置: 配置 }
  ).注入 : null
  const 归属 = 结果 => {
    if (结果.project !== project || 结果.vault !== vault) throw new Error('关系阶段同步期间工程已切换')
  }
  const 状态 = await 请求('/api/state')
  归属(状态)
  const 记录 = []
  for (const 角色 of new Set(角色们)) {
    const 望 = 期望(角色, 关系配置)
    if (!望) continue
    const 新 = structuredClone({ title: 望.标题, body: 望.正文, content: 望.内容, flags: 望.flags, hint: 望.hint, from: 望.from })
    const 同名 = 列(状态.entries).filter(e => e.title === 望.标题)
    const 旧ID = 旧关系配置?.角色?.[角色]?.条目?.注入?.id || 关系配置.角色[角色].条目?.注入?.id
    const 系统 = 同名.filter(e => e.from?.src === 机器来源 && (!e.from.role || e.from.role === 角色))
    let 条 = 旧ID ? 列(状态.entries).find(e => e.id === 旧ID) : 系统[0]
    if (系统.length > 1 || (条 && (条.title !== 望.标题 || 条.from?.src !== 机器来源 ||
        (条.from.role && 条.from.role !== 角色))) || (!条 && 同名.some(e => e.body !== 新.body))) {
      throw new Error('保留同名作者词条，请核对关系阶段注入：' + 望.标题)
    }
    if (!条) {
      const 创建 = await 请求('/api/create', { project, vault, stableKey: 'one-click-relation:' + 角色, board: 望.板,
        sub: 望.子, title: 新.title, body: 新.body, content: 新.content, flags: 新.flags })
      归属(创建)
      const 创建回读 = await 请求('/api/state')
      归属(创建回读)
      条 = 列(创建回读.entries).find(x => x.id === 创建.entry?.id)
      if (!条 || 条.title !== 新.title || 条.body !== 新.body || (条.from && 条.from.src !== 机器来源)) {
        throw new Error('稳定关系阶段词条已有修改，已保留原版本')
      }
    } else if (条.body !== 新.body && 条.body !== 期望(角色, 旧关系配置)?.正文) {
      throw new Error('关系阶段注入正文有手工修改，已保留：' + 望.标题)
    }
    新.from = { at: 条.from?.at || '', file: 条.from?.file || '', ...新.from }
    const patch = Object.fromEntries(字段.filter(k => !isDeepStrictEqual(条[k] ?? null, 新[k] ?? null)).map(k => [k, 新[k]]))
    if (Object.keys(patch).length) {
      const basePatch = Object.fromEntries(Object.keys(patch).map(k => [k, 条[k] ?? null]))
      // 此时条目来自正式 state，basePatch 使用回读原值。
      const 保存 = await 请求('/api/update', { project, vault, short: 条.short, entryId: 条.id, patch, basePatch })
      归属(保存)
      if (保存.id !== 条.id || 保存.short !== 条.short) throw new Error('关系阶段词条保存回执不匹配')
    }
    记录.push({ 角色, 注入: { short: 条.short, id: 条.id } })
  }
  const 回读 = await 请求('/api/state')
  归属(回读)
  for (const 项 of 记录) {
    const 条 = 列(回读.entries).find(e => e.id === 项.注入.id)
    if (条?.from?.src !== 机器来源 || 条.content?.mode !== 'ejs' ||
        条.body !== 期望(项.角色, 关系配置)?.正文) throw new Error('关系阶段 EJS 未通过正式回读')
  }
  return 记录
}

