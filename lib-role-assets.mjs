import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { characterAssetFormat } from './lib-native-asset-formats.mjs'

export const 角色素材最大单件 = 96 * 1024 * 1024
const hash = bytes=>createHash('sha256').update(bytes).digest('hex')
const knownId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const canUse = (value,scope)=>value.scope==='both' || value.scope===scope
const metadata = ({data,blob,legacy,scope,仅显式发布,强制随卡发布,...rest})=>rest
const outline = ({data,blob,legacy,...rest})=>rest
const parentOf = item=>Object.hasOwn(item,'parentId') ? item.parentId : (item.folderId ?? null)

function json(path,fallback) {
  try { return JSON.parse(readFileSync(path,'utf8')) }
  catch (error) { if (error.code==='ENOENT') return fallback; throw error }
}

function 交付素材元数据(item) {
  const info = metadata(item)
  const 日期 = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u.exec(info.createdAt)
  const 本地时刻 = 日期 ? new Date(日期[1] + 'Z') : null
  if (!本地时刻 || !Number.isFinite(+本地时刻) || 本地时刻.toISOString().slice(0,19) !== 日期[1]) {
    throw new Error(`角色素材「${item.name || item.id}」的 createdAt 无效，须为含时区的 ISO 8601 日期时间`)
  }
  const 标准时间 = new Date(info.createdAt).toISOString()
  if (标准时间.length !== 24) throw new Error(`角色素材「${item.name || item.id}」的 createdAt 超出可导出年份`)
  return {...info,createdAt:标准时间}
}

export function 读取角色素材(vault,media,source) {
  const path = join(vault,'media','native-assets.json')
  const saved = json(path,{version:1,items:{},folders:{}})
  if (saved.version!==1) throw new Error('角色素材库版本无效')
  const items = new Map((source?.library_assets ?? []).map(item=>[item.id,{...item,scope:'both'}]))
  const folders = new Map((source?.library_folders ?? []).map(item=>[item.id,{...item,scope:'both'}]))
  const videos = json(join(vault,'media','native-videos.json'),[])
  for (const {file,...item} of videos) items.set(item.id,{...item,legacy:file,scope:'pokemon/pokemon'})
  for (const [id,item] of Object.entries(saved.items)) {
    if (item===null) items.delete(id)
    else if (item.blob && !item.legacy) items.set(id,item)
    else if (items.has(id)) items.set(id,{...items.get(id),...item})
  }
  for (const [id,folder] of Object.entries(saved.folders)) {
    if (folder===null) folders.delete(id)
    else folders.set(id,folder)
  }
  const revision = hash(JSON.stringify([[...items.values()].map(outline),[...folders.values()]]))
  return {path,media,saved,items,folders,revision}
}

export function 角色素材界面(state,scope) {
  return {scope,revision:state.revision,
    items:[...state.items.values()].map(outline),folders:[...state.folders.values()]}
}

export function 读角色素材字节(state,item) {
  let bytes
  if (item.blob || item.legacy) {
    const filename = item.blob || item.legacy
    if (!/^[a-f0-9]{64}(?:\.[a-z0-9]+)?$/u.test(filename)) throw new Error('素材存储路径无效')
    bytes = readFileSync(item.blob ? join(state.media,'native-assets',filename) : join(state.media,filename))
  } else bytes = Buffer.from(item.data ?? '', 'base64')
  if (bytes.length!==item.size || hash(bytes)!==item.hash) throw new Error('素材文件与登记不符：'+item.name)
  return bytes
}

export function 交付角色素材(state,scope,{引用} = {}) {
  const 适用 = [...state.items.values()].filter(item=>canUse(item,scope))
  const 发布 = typeof 引用 === 'string' ? 适用.filter(item=>
    item.仅显式发布 !== true || item.强制随卡发布 === true || 引用.includes('asset://' + item.id.toLowerCase())) : 适用
  return {
    items:发布
      .map(item=>({...交付素材元数据(item),data:读角色素材字节(state,item).toString('base64')})),
    folders:[...state.folders.values()].filter(folder=>canUse(folder,scope)).map(交付素材元数据),
    统计:{本卡适用:适用.length,已选:发布.length,未选备选:适用.length-发布.length},
  }
}

function 素材名(name) {
  if (typeof name!=='string' || !name.trim() || /[\0\r\n/\\]/.test(name) || name.trim().length>240) {
    throw new Error('请输入 1 至 240 字的素材或文件夹名称')
  }
  return name.trim()
}

function 检查目录(state,item,parent) {
  let current = parent
  if (current===null) return
  const destination = state.folders.get(current)
  if (!destination || (destination.scope!==item.scope && destination.scope!=='both')) {
    throw new Error('目标文件夹只能使用相同组合，或适用于所有组合')
  }
  const visited = new Set([item.id])
  while (current) {
    if (visited.has(current)) throw new Error('不能移动到自己的子文件夹')
    visited.add(current)
    current = state.folders.get(current)?.parentId
  }
}

function 原子写入(path,bytes) {
  mkdirSync(dirname(path),{recursive:true})
  const temporary = path+'.'+randomUUID()+'.tmp'
  try {
    writeFileSync(temporary,bytes,{flag:'wx',flush:true})
    renameSync(temporary,path)
  } finally {
    try { unlinkSync(temporary) } catch (error) { if (error.code!=='ENOENT') throw error }
  }
}

function 保存(state) { 原子写入(state.path,JSON.stringify(state.saved,null,2)+'\n') }

export function 写入角色素材(state,input,scope,{existing,checkReference,字节} = {}) {
  const {action} = input
  const allowedScope = input.scope==='both' ? 'both' : scope
  if (action==='upload') {
    const name = 素材名(input.name)
    const format = characterAssetFormat(input.filename || name)
    if (!format || (字节 === undefined && (typeof input.data!=='string' || input.data.length>Math.ceil(角色素材最大单件/3)*4))) {
      throw new Error('请选择 96 MiB 以内的受支持的图片、音频、视频或模型文件')
    }
    const bytes = 字节 ?? Buffer.from(input.data,'base64')
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length>角色素材最大单件 ||
        (字节 === undefined && bytes.toString('base64')!==input.data)) throw new Error('素材文件内容无效')
    const digest = hash(bytes)
    const item = {id:existing?.id || randomUUID(),name,...format,size:bytes.length,hash:digest,
      createdAt:existing?.createdAt || new Date().toISOString(),folderId:input.parent ?? null,scope:allowedScope,blob:digest,
      ...(existing ? {} : {仅显式发布:true}), ...(input.强制随卡发布 === true ? {强制随卡发布:true} : {})}
    if (!knownId.test(item.id) || existing && (existing.hash!==digest || existing.size!==bytes.length ||
        existing.type!==item.type || existing.mimeType!==item.mimeType)) throw new Error('宿主返回的素材与上传文件不一致')
    检查目录(state,item,item.folderId)
    const duplicate = [...state.items.values()].find(row=>existing ? row.id===item.id :
      row.scope===item.scope && row.name===name && row.hash===digest && row.mimeType===item.mimeType && parentOf(row)===item.folderId)
    if (duplicate && (duplicate.hash!==digest || duplicate.mimeType!==item.mimeType)) throw new Error('宿主同编号素材已经变化')
    if (!duplicate || duplicate.blob) {
      const target = join(state.media,'native-assets',digest)
      if (!existsSync(target) || hash(readFileSync(target))!==digest) 原子写入(target,bytes)
    }
    if (duplicate) return duplicate.id
    state.saved.items[item.id] = item
    保存(state)
    return item.id
  }
  if (action==='folder') {
    const folder = {id:randomUUID(),name:素材名(input.name),parentId:input.parent ?? null,
      createdAt:new Date().toISOString(),scope:allowedScope}
    检查目录(state,folder,folder.parentId)
    state.saved.folders[folder.id] = folder
    保存(state)
    return folder.id
  }
  const id = input.id
  if (typeof id!=='string' || !knownId.test(id)) throw new Error('请先选择素材或文件夹')
  const folder = state.folders.has(id)
  const item = folder ? state.folders.get(id) : state.items.get(id)
  if (!item) throw new Error('素材或文件夹已变化，请重新读取')
  const changed = folder ? state.saved.folders : state.saved.items
  if (action==='remove') {
    if (folder && [...state.folders.values(),...state.items.values()].some(child=>parentOf(child)===id)) {
      throw new Error('文件夹里还有素材或子目录，请先移出')
    }
    if (!folder) checkReference?.(id)
    changed[id] = null
  } else if (action==='edit') {
    const parent = input.parent ?? null
    const targetScope = input.scope ?? item.scope
    if (![item.scope,scope,'both'].includes(targetScope)) throw new Error('请选择有效的适用组合')
    if (folder && targetScope!=='both' && [...state.folders.values(),...state.items.values()]
      .some(child=>parentOf(child)===id && child.scope!==targetScope)) {
      throw new Error('请先调整文件夹内素材的适用组合')
    }
    检查目录(state,{...item,scope:targetScope},parent)
    const {data,...values} = item
    changed[id] = {...values,scope:targetScope,name:素材名(input.name),[folder ? 'parentId' : 'folderId']:parent,
      ...(!folder && typeof input.强制随卡发布 === 'boolean' ? {强制随卡发布:input.强制随卡发布} : {})}
  } else throw new Error('未知的素材操作')
  保存(state)
  return id
}
