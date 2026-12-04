import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const 清单文件 = 'eleckoi.frontend.json'
const hash = base64 => createHash('sha256').update(Buffer.from(base64,'base64')).digest('hex')

export function 可更新原生前端(api) {
  return ['workspace','readFile','replaceFiles'].every(method=>typeof api?.[method] === 'function')
}

async function 当前前端(api, owner, id) {
  const workspace = await api.workspace(owner)
  if (workspace?.scope !== 'character' || workspace.characterId !== owner.characterId) return null
  const project = workspace.projects.find(item=>item.id===id && item.scope==='character' && item.characterId===owner.characterId)
  if (!project) return null
  const files = Object.fromEntries(await Promise.all(project.files.filter(path=>path!==清单文件).map(async path=>{
    const file = await api.readFile(owner,id,{path,encoding:'base64'})
    if (file?.path!==path || typeof file.content!=='string') throw new Error('宿主前端文件无法核对')
    return [path,hash(file.content)]
  })))
  const idList = workspace.projects.map(item=>item.id).sort()
  return {manifest:project.manifest,files,renderer:workspace.messageRendererEnabled===true,
    revision:workspace.revision,active:workspace.selectedProjectId,idList}
}

function 前端内容(value) { return {manifest:value.manifest,files:value.files} }

export async function 更新原生前端(api, input = {}) {
  const {characterId,projectId,expected,desired,files,deletePaths,setRenderer} = input
  if (![characterId,projectId].every(id=>typeof id==='string' && /^[\w-]{1,200}$/u.test(id)) ||
      ![expected,desired].every(shape=>shape?.manifest?.scope==='character' &&
        shape.files && Object.hasOwn(shape.files,shape.manifest.entryFile) && typeof shape.renderer==='boolean') ||
      !Array.isArray(files) || !Array.isArray(deletePaths) || typeof setRenderer!=='boolean' ||
      setRenderer !== (expected.renderer!==desired.renderer)) {
    return {status:'rejected',error:'前端更新的归属或文件计划无效'}
  }
  if (!可更新原生前端(api) || setRenderer && typeof api.setMessageRenderer!=='function') {
    return {status:'unavailable',error:'当前宿主未提供前端更新接口'}
  }
  const owner = {scope:'character',characterId}
  const before = await 当前前端(api,owner,projectId)
  const conflict = {status:'conflict',error:'绑定前端已变化，请重新预览'}
  if (!before) return conflict
  const replace = !isDeepStrictEqual(前端内容(before),前端内容(desired))
  const render = before.renderer!==desired.renderer
  if (replace && !isDeepStrictEqual(前端内容(before),前端内容(expected)) ||
      render && before.renderer!==expected.renderer) return conflict
  if (replace) {
    const changed = Object.keys(desired.files).filter(path=>expected.files[path]!==desired.files[path]).sort()
    const removed = Object.keys(expected.files).filter(path=>!Object.hasOwn(desired.files,path)).sort()
    if (!files.every(file=>file?.encoding==='base64' && typeof file.content==='string' && hash(file.content)===desired.files[file.path]) ||
        !isDeepStrictEqual(files.map(file=>file.path).sort(),changed) ||
        !isDeepStrictEqual([...deletePaths].sort(),removed)) return {status:'rejected',error:'前端文件与预览摘要不一致'}
  }
  let workspace = await api.workspace(owner)
  if (workspace.revision!==before.revision) return conflict
  if (replace) workspace = await api.replaceFiles(owner,projectId,{files,deletePaths,manifest:desired.manifest,entryFile:desired.manifest.entryFile})
  if (render) {
    const fresh = await api.workspace(owner)
    if (fresh.revision!==workspace.revision) return conflict
    await api.setMessageRenderer(owner,desired.renderer)
  }
  const after = await 当前前端(api,owner,projectId)
  if (!after || !isDeepStrictEqual(前端内容(after),前端内容(desired)) || after.renderer!==desired.renderer ||
      after.active!==before.active || !isDeepStrictEqual(after.idList,before.idList)) {
    return {status:'uncertain',error:'原角色前端读回与更新预览不同'}
  }
  return {status:'applied',characterId}
}
