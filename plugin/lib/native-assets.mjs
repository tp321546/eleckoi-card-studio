import { 角色资产目录指纹 } from '../工作室/lib-host-readback.mjs'

const digest = /^[0-9a-f]{64}$/
const id = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const methods = ['list','rename','renameFolder','move','invalidate']

export function 可更新原生素材(assets, product) {
  return methods.every(name=>typeof assets?.[name]==='function') && typeof product?.characterAssets==='function' &&
    typeof product.characterAssets()?.withMergedAssets==='function'
}

function 操作对(value, predicate) {
  return Array.isArray(value) && value.every(pair=>Array.isArray(pair) && pair.length===2 &&
    typeof pair[0]==='string' && id.test(pair[0]) && predicate(pair[1]))
}

export function 更新原生素材(assets, product, characterId, input) {
  if (typeof characterId!=='string' || !/^[\w-]{1,200}$/u.test(characterId)) {
    return {status:'rejected',error:'角色编号无效'}
  }
  if (!可更新原生素材(assets,product)) {
    return {status:'unavailable',error:'当前宿主未提供完整的角色素材更新接口'}
  }
  const {expected,desired,assets:files,folders,renameAssets,renameFolders,moveAssets,moveFolders} = input ?? {}
  const name = value=>typeof value==='string' && value.trim()===value && !!value && !/[\0\r\n/\\]/.test(value)
  const parent = value=>value===null || typeof value==='string' && id.test(value)
  if (typeof expected!=='string' || !digest.test(expected) || typeof desired!=='string' || !digest.test(desired) ||
      !Array.isArray(files) || !Array.isArray(folders) ||
      !操作对(renameAssets,name) || !操作对(renameFolders,name) ||
      !操作对(moveAssets,parent) || !操作对(moveFolders,parent)) {
    return {status:'rejected',error:'角色素材更新格式无效'}
  }
  const collection = assets.list(characterId)
  const fingerprint = catalog=>catalog?.characterId===characterId ? 角色资产目录指纹(catalog.items,catalog.folders) : null
  const current = fingerprint(collection)
  const applied = {status:'applied',characterId}
  if (current===desired) return applied
  if (current!==expected) return {status:'conflict',error:'宿主素材库已变化，请重新预览'}
  // 宿主 0.3.1 的列表、追加和单项移动全为同步方法。这里不让出执行，
  // 并在原生追加失败时交给宿主回滚。其余操作分项比对，支持预览后续做。
  if (files.length || folders.length) {
    product.characterAssets().withMergedAssets(characterId,files,()=>{},folders)
  }
  for (const [item,name] of renameFolders) assets.renameFolder(characterId,item,name)
  for (const [item,destination] of moveFolders) assets.move(characterId,[],[item],destination)
  for (const [item,name] of renameAssets) assets.rename(characterId,item,name)
  for (const [item,destination] of moveAssets) assets.move(characterId,[item],[],destination)
  assets.invalidate(characterId)
  return fingerprint(assets.list(characterId))===desired ? applied :
    {status:'uncertain',error:'素材目录已响应，请重新预览核对'}
}
