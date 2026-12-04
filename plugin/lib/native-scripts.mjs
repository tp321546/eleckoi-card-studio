import { isDeepStrictEqual } from 'node:util'
import { 原生脚本库, 脚本库配置指纹 } from '../工作室/lib-host-readback.mjs'

function 内容(value) { return 原生脚本库({script_library:value}) }

export async function 更新角色脚本库(api, characterId, expected, desired) {
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected) ||
      typeof desired?.enabled !== 'boolean' || !Array.isArray(desired.trees) ||
      !Array.isArray(desired.files) || !desired.variables || Array.isArray(desired.variables) ||
      typeof desired.variables !== 'object') return {status:'rejected',error:'脚本库更新参数无效'}
  const address = {kind:'scripts',scope:'character',ownerId:characterId}
  const 到手归属 = version=>version?.kind===address.kind && version.scope===address.scope && version.ownerId===address.ownerId
  const 配置归属 = library=>library?.scope===address.scope && library.ownerId===address.ownerId
  const active = snapshot=>snapshot?.versions?.find(version=>version.id===snapshot.activeVersionId)
  const changed = {status:'conflict',error:'宿主脚本或附件已经变化，请重新预览'}
  const applied = {status:'applied',characterId}
  const version = await api.readEditorLibraryVersions(address)
  const document = await api.readScriptLibrary(address.scope,characterId)
  if (!到手归属(version) || !配置归属(document) || !active(version)) return changed
  const current = 内容(JSON.parse(active(version).content))
  if (!isDeepStrictEqual(内容(document),{...current,files:[]})) return changed
  const next = 内容(desired)
  const nextHash = 脚本库配置指纹(next)
  const currentHash = 脚本库配置指纹(current)
  if (currentHash===nextHash) return applied
  if (currentHash!==expected) return changed
  const {files,...settings} = next
  const versions = version.versions.map(entry=>entry.id===version.activeVersionId
    ? {...entry,content:JSON.stringify(next)} : entry)
  const result = await api.saveEditorLibraries({kind:address.kind,
    documents:[JSON.stringify({...document,...settings})],versions:[{...version,versions}]})
  const saved = result?.versions?.[0]
  const savedActive = active(saved)
  if (到手归属(saved) && saved.activeVersionId===version.activeVersionId && savedActive &&
      savedActive.name===active(version).name &&
      isDeepStrictEqual(saved.versions.filter(entry=>entry.id!==saved.activeVersionId),
        version.versions.filter(entry=>entry.id!==version.activeVersionId)) &&
      脚本库配置指纹(内容(JSON.parse(savedActive.content)))===nextHash) return applied
  return {status:'uncertain',error:'脚本库保存回执与预览不同'}
}
