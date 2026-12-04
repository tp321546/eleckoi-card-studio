import { 原生脚本库, 脚本库配置指纹 as 指纹 } from './lib-host-readback.mjs'

function 分项(library) {
  return {
    enabled:library.enabled,
    trees:library.trees.map(item=>[item.id,item]),
    variables:Object.entries(library.variables),
    files:library.files.map(file=>[file.path,file]),
  }
}

function 分项指纹(parts) {
  const entries = values=>values.map(([id,value])=>[id,指纹(value)])
  return {enabled:parts.enabled,trees:entries(parts.trees),variables:entries(parts.variables),files:entries(parts.files)}
}

export function 记录来源脚本(card) { return 分项指纹(分项(原生脚本库(card))) }

function 合并条目(before, next, host) {
  const baseline = new Map(before), desired = new Map(next), actual = new Map(host)
  const result = new Map()
  for (const id of new Set([...actual.keys(), ...desired.keys(), ...baseline.keys()])) {
    const prior = baseline.get(id), a = desired.get(id), b = actual.get(id)
    const wanted = desired.has(id) ? 指纹(a) : undefined
    const current = actual.has(id) ? 指纹(b) : undefined
    if (wanted === prior || current === wanted) {
      if (actual.has(id)) result.set(id,b)
    } else if (current === prior) {
      if (desired.has(id)) result.set(id,a)
    } else return null
  }
  return result
}

function 合并树顺序(before, next, host, merged) {
  const keys = entries=>entries.map(([id])=>id)
  const previous = keys(before), desired = keys(next), actual = keys(host)
  const shared = new Set(previous.filter(id=>desired.includes(id) && actual.includes(id) && merged.has(id)))
  const beforeOrder = 指纹(previous.filter(id=>shared.has(id)))
  const nextOrder = desired.filter(id=>shared.has(id))
  const wanted = 指纹(nextOrder), current = 指纹(actual.filter(id=>shared.has(id)))
  if (wanted !== beforeOrder && current !== beforeOrder && current !== wanted) return null
  let slot = 0
  const order = actual.filter(id=>merged.has(id)).map(id=>
    wanted !== beforeOrder && shared.has(id) ? nextOrder[slot++] : id)
  let insertAt = order.length
  for (let i=desired.length-1; i>=0; i--) {
    const id = desired[i]
    const index = order.indexOf(id)
    if (index >= 0) insertAt = index
    else if (merged.has(id)) order.splice(insertAt,0,id)
  }
  return order.map(id=>merged.get(id))
}

function 合并脚本库(before, desired, current) {
  const next = 分项(desired), host = 分项(current)
  const trees = 合并条目(before.trees,next.trees,host.trees)
  const variables = 合并条目(before.variables,next.variables,host.variables)
  const files = 合并条目(before.files,next.files,host.files)
  if (!trees || !variables || !files) return null
  const ordered = 合并树顺序(before.trees,next.trees,host.trees,trees)
  if (!ordered) return null
  const ids = ordered.flatMap(item=>item.type==='folder' ? [item.id,...item.scripts.map(script=>script.id)] : [item.id])
  if (new Set(ids).size !== ids.length || new Set([...files.keys()].map(path=>path.toLowerCase())).size !== files.size) return null
  return 原生脚本库({script_library:{
    enabled:next.enabled===before.enabled ? host.enabled : next.enabled,
    trees:ordered,variables:Object.fromEntries(variables),files:[...files.values()],
  }})
}

export function 计划原角色脚本({ current, desired, source, baseline, capability }) {
  const host = 原生脚本库(current), next = 原生脚本库(desired)
  const actual = 指纹(host), wanted = 指纹(next)
  const nextSource = 分项指纹(分项(next))
  const plan = {source:nextSource,finalHash:actual}
  if (!baseline) return {...plan,decision:'unavailable'}
  if (wanted === baseline) return {...plan,decision:actual===baseline ? null : 'preserved'}
  if (actual === wanted) return {...plan,decision:'confirmed'}
  const before = source || (actual===baseline ? 分项指纹(分项(host)) : null)
  if (!before) return {...plan,decision:'conflicts'}
  const merged = 合并脚本库(before,next,host)
  if (!merged) return {...plan,decision:'conflicts'}
  // Removing the whole source library removes its own entries. A host with
  // independent scripts keeps its previous runtime switch and version.
  if (!desired.script_library && (merged.trees.length || merged.files.length || Object.keys(merged.variables).length)) {
    merged.enabled = host.enabled
  }
  const finalHash = 指纹(merged)
  if (finalHash === actual) return {...plan,decision:'confirmed'}
  if (!capability.scriptUpdateAvailable) return {...plan,decision:'unavailable'}
  return {...plan,decision:'changes',finalHash,payload:{expected:actual,desired:merged}}
}
