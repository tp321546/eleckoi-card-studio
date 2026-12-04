import { isDeepStrictEqual } from 'node:util'
import { 草稿库, 库内容 } from './native-libraries.mjs'
import { 更新角色脚本库 } from './native-scripts.mjs'

const 方法 = {
  openings:['readCharacterOpenings','saveCharacterOpenings'],
  regex:['readRegexEditor','saveRegexEditor'],
  settings:['readSettingLibrary','saveSettingLibrary'],
  variables:['readVariableConfig','saveVariableConfig'],
  scripts:['readScriptLibrary','readEditorLibraryVersions','saveEditorLibraries'],
}
export function 可更新原生配置(api, kind) {
  return Object.hasOwn(方法,kind) && 方法[kind].every(name=>typeof api?.[name] === 'function')
}

function 开场配置(value, characterId) {
  const { enabled, defaultOpeningMessageId, openingMessages } = value
  if (typeof enabled !== 'boolean' || !Array.isArray(openingMessages) || !openingMessages.length ||
      openingMessages.some(item => !item?.id || ![item.id,item.title,item.content].every(field => typeof field === 'string') ||
        (item.variableVersionId != null && typeof item.variableVersionId !== 'string')) ||
      new Set(openingMessages.map(item => item.id)).size !== openingMessages.length ||
      !openingMessages.some(item => item.id === defaultOpeningMessageId)) throw new Error('开场白配置无效')
  return { characterId, enabled, defaultOpeningMessageId,
    openingMessages:openingMessages.map(({id,title,content,variableVersionId}) =>
      ({id,title,content,...(variableVersionId ? {variableVersionId} : {})})) }
}

function 角色正则(value) {
  if (typeof value?.enabled !== 'boolean' || !Array.isArray(value.rules)) throw new Error('正则配置无效')
  const rules = value.rules.map((rule,index) => ({
    id:rule.id, name:rule.name, pattern:rule.pattern, replacement:rule.replacement,
    targets:rule.targets, enabled:rule.enabled !== false, order:rule.order ?? index,
    displayOnly:rule.display_only ?? rule.displayOnly ?? false,
    promptOnly:rule.prompt_only ?? rule.promptOnly ?? false,
    runOnEdit:rule.run_on_edit ?? rule.runOnEdit ?? false,
    trimStrings:rule.trim_strings ?? rule.trimStrings ?? [],
    minDepth:rule.min_depth ?? rule.minDepth ?? null,
    maxDepth:rule.max_depth ?? rule.maxDepth ?? null,
    substituteRegex:rule.substitute_regex ?? rule.substituteRegex ?? 0,
  })).sort((a,b) => a.order-b.order).map((rule,index) => ({...rule,order:index}))
  return { enabled:value.enabled, rules }
}

async function 更新角色库(api, product, {kind, characterId, expected, desired, checkOnly, openingsAfter}, applied, changed) {
  const [read,save] = 方法[kind]
  const current = await api[read](characterId)
  if (current?.characterId !== characterId) return changed
  const next = 草稿库(kind,desired,characterId,current)
  const nextConfig = 库内容(kind,next)
  const currentConfig = 库内容(kind,current)
  if (isDeepStrictEqual(currentConfig,nextConfig)) return applied
  if (!isDeepStrictEqual(currentConfig,库内容(kind,草稿库(kind,expected,characterId)))) return changed
  if (kind === 'variables') {
    const retained = new Set(next.versions.map(version=>version.id))
    const removed = current.versions.filter(version=>!retained.has(version.id))
    if (removed.length) {
      const opened = checkOnly && openingsAfter ? 开场配置(openingsAfter,characterId) :
        await api.readCharacterOpenings?.(characterId)
      if (!Array.isArray(opened?.openingMessages) || typeof product?.readConversationCatalog !== 'function' ||
          typeof product.readConversationVariableConfiguration !== 'function') {
        return {status:'unavailable',error:'无法核对待删除变量版本的开场白和会话引用'}
      }
      const inUse = new Set(opened.openingMessages.map(item=>item.variableVersionId))
      for (const chat of product.readConversationCatalog().filter(chat=>chat.metadata?.characterId===characterId)) {
        inUse.add(product.readConversationVariableConfiguration(chat.id).versionId)
      }
      const bound = removed.find(version=>inUse.has(version.id))
      if (bound) return {status:'conflict',error:'变量版本「'+(bound.name || bound.id)+'」仍被开场白或现有会话使用'}
    }
  }
  if (checkOnly) return {status:'ready',characterId}
  const saved = await api[save](characterId,next)
  return saved?.characterId === characterId && isDeepStrictEqual(库内容(kind,saved),nextConfig)
    ? applied : {status:'uncertain',error:'角色库保存结果与预览不同'}
}

export async function 更新原生配置(api, input = {}, product) {
  const { characterId, kind, expected, desired } = input
  if (typeof characterId !== 'string' || !/^[\w-]{1,200}$/u.test(characterId) ||
      !Object.hasOwn(方法,kind) || (input.checkOnly !== undefined && (input.checkOnly !== true || kind !== 'variables'))) {
    return {status:'rejected',error:'角色配置操作或归属无效'}
  }
  if (!可更新原生配置(api, kind)) return {status:'unavailable',error:'当前宿主未提供此配置更新接口'}
  const changed = {status:'conflict',error:'宿主配置已变化，请重新预览'}
  const applied = {status:'applied',characterId}
  if (kind === 'openings') {
    const before = 开场配置(expected,characterId), next = 开场配置(desired,characterId)
    const check = value => value?.characterId === characterId ? 开场配置(value,characterId) : null
    const current = check(await api.readCharacterOpenings(characterId))
    if (isDeepStrictEqual(current,next)) return applied
    if (!isDeepStrictEqual(current,before)) return changed
    const saved = check(await api.saveCharacterOpenings(characterId,next))
    return isDeepStrictEqual(saved,next) ? applied : {status:'uncertain',error:'开场白保存结果与预览不同'}
  }
  if (kind === 'settings' || kind === 'variables') {
    return 更新角色库(api,product,input,applied,changed)
  }
  if (kind === 'scripts') return 更新角色脚本库(api,characterId,expected,desired)
  const before = 角色正则(expected), next = 角色正则(desired)
  const editor = await api.readRegexEditor({scope:'character',ownerId:characterId})
  if (editor?.target?.scope !== 'character' || editor.target.ownerId !== characterId) return changed
  const current = 角色正则({enabled:editor.characterEnabled,rules:editor.characterRules})
  if (isDeepStrictEqual(current,next)) return applied
  if (!isDeepStrictEqual(current,before)) return changed
  const ids = new Set(next.rules.map(rule=>rule.id))
  const oldRules = new Map(current.rules.map(rule=>[rule.id,rule]))
  const enabledChanged = new Set(next.rules.filter(rule=>oldRules.get(rule.id)?.enabled !== rule.enabled).map(rule=>rule.id))
  const versions = editor.versions.map(version=>{
    const active = version.id === editor.activeVersionId
    const members = version.characterEnabledIds.filter(id=>ids.has(id) && (!active || !enabledChanged.has(id)))
    if (active) members.push(...next.rules.filter(rule=>enabledChanged.has(rule.id) && rule.enabled).map(rule=>rule.id))
    return {...version,characterEnabledIds:members}
  })
  const saved = await api.saveRegexEditor({...editor, versions, characterEnabled:next.enabled, characterRules:next.rules})
  if (saved?.target?.scope !== 'character' || saved.target.ownerId !== characterId) return changed
  return isDeepStrictEqual(角色正则({enabled:saved.characterEnabled,rules:saved.characterRules}),next)
    ? applied : {status:'uncertain',error:'正则保存结果与预览不同'}
}
