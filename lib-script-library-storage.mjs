import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { 检查导入脚本库, 脚本库条目 } from './lib-script-library.mjs'

export function 读取工程脚本库(path) {
  let text
  try { text = readFileSync(path,'utf8') }
  catch (error) { if (error.code==='ENOENT') return {revision:'',library:null}; throw error }
  const revision = createHash('sha256').update(text).digest('hex')
  try { return {revision,text,library:检查导入脚本库(JSON.parse(text.replace(/^\uFEFF/,'')))} }
  catch (error) { return {revision,text,library:null,warning:error.message} }
}

export function 工程脚本库状态({revision,library,warning}) {
  return {revision,present:!!revision,warning,enabled:library?.enabled ?? false,
    items:脚本库条目(library),files:library?.files.map(file=>({path:file.path,size:Buffer.byteLength(file.data,'base64')})) ?? []}
}

export function 工程脚本项(library,id) {
  return library?.trees.flatMap(tree=>tree.type==='folder' ? [tree,...tree.scripts] : [tree]).find(item=>item.id===id)
}

export function 修改工程脚本库(path, state, input) {
  if (input.action==='remove') {
    if (state.revision) unlinkSync(path)
    return
  }
  let next
  if (input.action==='import') {
    const incoming = input.library
    next = 检查导入脚本库(incoming?.format==='eleckoi.character-card' ? incoming.script_library : incoming)
  } else if (input.action==='settings') {
    if (!state.library || typeof input.enabled!=='boolean') throw new Error('请重新打开角色脚本库')
    next = state.library
    next.enabled = input.enabled
    if (input.item != null) {
      const {id,name,enabled,content} = input.item
      const entry = typeof id==='string' ? 工程脚本项(next,id) : null
      if (!entry || typeof name!=='string' || typeof enabled!=='boolean' ||
          (content !== undefined && (entry.type!=='script' || typeof content!=='string'))) {
        throw new Error('脚本条目已变化，请重新选择')
      }
      Object.assign(entry,{name,enabled})
      if (content!==undefined) entry.content = content
    }
  } else throw new Error('未知的脚本库操作')
  const temporary = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temporary,JSON.stringify(next,null,2)+'\n',{flag:'wx',flush:true})
    renameSync(temporary,path)
  } finally {
    try { unlinkSync(temporary) } catch (error) { if (error.code!=='ENOENT') throw error }
  }
}
