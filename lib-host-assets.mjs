import { validateCardResources } from './lib-character-bundle.mjs'
import { 角色资料指纹 as 指纹, 素材配置指纹, 角色资产目录指纹 } from './lib-host-readback.mjs'

const 槽位 = ['avatar.circle','avatar.square','avatar.portrait','author.avatar']
const 素材字段 = {hash:'',type:'',mimeType:'',size:0,name:'',folderId:null}
const 文件夹字段 = {name:'',parentId:null}
const 槽指纹 = item=>item ? 指纹([item.media_type,item.data]) : undefined
const 指纹项 = (item,fields)=>Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,指纹(item[key] ?? value)]))

export function 记录来源素材(card) {
  return {
    portraits:(card.assets ?? []).map(item=>[item.key,槽指纹(item)]),
    items:(card.library_assets ?? []).map(item=>[item.id,指纹项(item,素材字段)]),
    folders:(card.library_folders ?? []).map(item=>[item.id,指纹项(item,文件夹字段)]),
  }
}

function 新头像(before, host, desired, refs) {
  const current = new Map(host.map(item=>[item.key,item])), next = new Map(desired.map(item=>[item.key,item]))
  const known = new Map(before)
  const expected = {}, changes = {}
  let decision
  for (const key of new Set([...known.keys(),...next.keys()])) {
    const seen = 槽指纹(current.get(key)), want = 槽指纹(next.get(key)), prior = known.get(key)
    if (want===prior || want===seen) continue
    if (seen!==prior || (!seen && refs?.[key])) { decision='conflicts'; break }
    if (!槽位.includes(key) || typeof refs?.[key] !== 'string') { decision='unavailable'; break }
    expected[key] = refs[key]
    changes[key] = next.get(key) ?? null
    if (want) current.set(key,next.get(key))
    else current.delete(key)
  }
  return {decision,items:[...current.values()],payload:Object.keys(changes).length ? {expected,changes} : null}
}

function 合并目录项({ before, host, desired, fields }) {
  const current = new Map(host.map(item=>[item.id,item])), next = new Map(desired.map(item=>[item.id,item]))
  const prior = new Map(before)
  const result = {items:new Map(current),add:[],rename:[],move:[],retained:[]}
  for (const [id,entry] of next) {
    const from = current.get(id), original = prior.get(id), wanted = 指纹项(entry,fields)
    if (!from) {
      if (original && 指纹(wanted)!==指纹(original)) return {decision:'conflicts'}
      if (!original) { result.add.push(entry); result.items.set(id,entry) }
      continue
    }
    const actual = 指纹项(from,fields)
    if (!original && 指纹(wanted)!==指纹(actual)) return {decision:'conflicts'}
    if (!original) continue
    const target = {...from}
    for (const [key,value] of Object.entries(wanted)) {
      if (value===original[key] || value===actual[key]) continue
      if (actual[key]!==original[key]) return {decision:'conflicts'}
      if (key==='name') result.rename.push([id,entry.name])
      else if (key==='folderId' || key==='parentId') result.move.push([id,entry[key] ?? null])
      else return {decision:'unavailable',notice:'素材「'+entry.name+'」沿用了原编号。请在素材库重新导入替换文件，并在作品里选择新素材。'}
      target[key] = entry[key] ?? fields[key]
    }
    result.items.set(id,target)
  }
  for (const [id,item] of current) {
    if (prior.has(id) && !next.has(id)) result.retained.push(item.name)
  }
  return result
}

function 目录移动顺序(moves, folders) {
  const parents = new Map(folders.map(folder=>[folder.id,folder.parentId]))
  const depth = id=> {
    let count = 0
    for (let parent = parents.get(id); parent; parent=parents.get(parent)) count++
    return count
  }
  return moves.sort((a,b)=>depth(a[0])-depth(b[0]))
}

export function 计划原角色素材({current, desired, baseline, source, portraitRefs, capability}) {
  const actual = 素材配置指纹(current), wanted = 素材配置指纹(desired)
  const final = {source:记录来源素材(desired),finalHash:actual,notices:[]}
  if (!baseline) return {...final,decision:'unavailable'}
  if (wanted===baseline) return {...final,decision:actual===baseline ? null : 'preserved'}
  if (wanted===actual) return {...final,decision:'confirmed'}
  const before = source || (baseline===actual ? 记录来源素材(current) : null)
  if (!before) return {...final,decision:'conflicts'}
  const portraits = 新头像(before.portraits,current.assets ?? [],desired.assets ?? [],portraitRefs)
  if (portraits.decision) return {...final,decision:portraits.decision}
  const previousItems = current.library_assets ?? [], previousFolders = current.library_folders ?? []
  const library = 合并目录项({before:before.items,host:previousItems,desired:desired.library_assets ?? [],fields:素材字段})
  const folders = 合并目录项({before:before.folders,host:previousFolders,desired:desired.library_folders ?? [],fields:文件夹字段})
  const problem = [library,folders].find(part=>part.decision)
  if (problem) return {...final,decision:problem.decision,notices:problem.notice ? [problem.notice] : []}
  const merged = {assets:portraits.items,library_assets:[...library.items.values()],library_folders:[...folders.items.values()]}
  try { validateCardResources(merged) } catch { return {...final,decision:'conflicts'} }
  const kept = [...folders.retained,...library.retained]
  if (kept.length) final.notices.push('原角色保留已从工程移除的素材或目录，供既有内容继续引用（'+kept.slice(0,5).join('、')+
    (kept.length>5 ? '等 '+kept.length+' 项' : '')+'）')
  const nextHash = 素材配置指纹(merged)
  if (nextHash===actual) return {...final,decision:'confirmed'}
  const beforeCatalog = 角色资产目录指纹(previousItems,previousFolders)
  const afterCatalog = 角色资产目录指纹(merged.library_assets,merged.library_folders)
  if (portraits.payload && !capability.portraitUpdateAvailable ||
      beforeCatalog!==afterCatalog && !capability.assetUpdateAvailable) return {...final,decision:'unavailable'}
  const catalog = beforeCatalog===afterCatalog ? null : {
    expected:beforeCatalog,desired:afterCatalog,assets:library.add,folders:folders.add,
    renameAssets:library.rename,renameFolders:folders.rename,moveAssets:library.move,
    moveFolders:目录移动顺序(folders.move,merged.library_folders),
  }
  return {...final,decision:'changes',finalHash:nextHash,payload:{portraits:portraits.payload,catalog}}
}
