import { createHash, randomUUID } from 'node:crypto'

const object = value=>value!==null && typeof value==='object' && !Array.isArray(value)
const optional = (value,keys,type)=>keys.every(key=>value[key]===undefined || typeof value[key]===type)

function 读取条目(item, parent, helper, ids, entries) {
  if (!object(item) || (item.type!=='script' && (item.type!=='folder' || parent))) {
    throw new Error('文件夹只能包含脚本，条目类型须为 script 或 folder')
  }
  const id = item.id===undefined && helper ? randomUUID() : item.id
  if (typeof id!=='string' || !id || ids.has(id)) throw new Error('脚本或文件夹编号缺失或重复')
  ids.add(id)
  if (!optional(item,['name'],'string') || !optional(item,['enabled'],'boolean')) {
    throw new Error('脚本名称或启用状态格式无效')
  }
  if (item.type==='folder') {
    if (!Array.isArray(item.scripts) || !optional(item,['icon','color'],'string')) throw new Error('文件夹格式无效')
    return {...item,id,scripts:item.scripts.map(child=>读取条目(child,id,helper,ids,entries))}
  }
  const {content,button,export_with:transfer,data} = item
  if (typeof content!=='string' || !optional(item,['info'],'string') || (data!==undefined && !object(data)) ||
      (transfer!==undefined && (!object(transfer) || !optional(transfer,['data','button'],'boolean'))) ||
      (button!==undefined && (!object(button) || !optional(button,['enabled'],'boolean') ||
        (button.buttons!==undefined && (!Array.isArray(button.buttons) ||
          !button.buttons.every(item=>object(item) && typeof item.name==='string' && optional(item,['visible'],'boolean'))))))) {
    throw new Error('脚本源码、设置或按钮格式无效')
  }
  entries.add('scripts/'+createHash('sha256').update(id).digest('hex')+'.js')
  return {...item,id}
}

function 检查附件(attachments, entries) {
  if (!Array.isArray(attachments)) throw new Error('脚本附件须为列表')
  const paths = new Set(entries)
  const directories = new Set(entries.size ? ['scripts'] : [])
  return attachments.map(file=>{
    const {path,data} = file ?? {}
    if (typeof path!=='string' || typeof data!=='string' || /[\\:<>"|?*\x00-\x1f]/u.test(path)) {
      throw new Error('脚本附件路径或内容无效')
    }
    const parts = path.toLowerCase().split('/')
    if (parts.some(part=>!part || /[ .]$/.test(part) ||
        /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/u.test(part))) throw new Error('脚本附件路径无效：'+path)
    const key = parts.join('/')
    const parents = parts.slice(0,-1).map((_,index)=>parts.slice(0,index+1).join('/'))
    if (paths.has(key) || directories.has(key) || parents.some(parent=>paths.has(parent))) {
      throw new Error('脚本附件路径重复，或与脚本入口冲突：'+path)
    }
    if (Buffer.from(data,'base64').toString('base64')!==data) throw new Error('脚本附件内容损坏：'+path)
    paths.add(key)
    for (const parent of parents) directories.add(parent)
    return {path,data}
  })
}

export function 检查导入脚本库(input) {
  if (!object(input)) throw new Error('文件中缺少有效的 ElecKoi 脚本库')
  const helper = !Object.hasOwn(input,'trees') && (Object.hasOwn(input,'scripts') || Object.hasOwn(input,'variables'))
  const trees = helper && input.scripts===undefined ? [] : (helper ? input.scripts : input.trees)
  const variables = input.variables===undefined ? {} : input.variables
  const enabled = helper && input.enabled===undefined ? true : input.enabled
  if (!Array.isArray(trees) || !object(variables) || typeof enabled!=='boolean') {
    throw new Error('脚本库需包含脚本列表、运行状态和有效的共享设置')
  }
  const ids = new Set(), entries = new Set()
  const list = trees.map(item=>读取条目(item,null,helper,ids,entries))
  return {trees:list,variables,enabled,files:检查附件(input.files===undefined ? [] : input.files,entries)}
}

export function 脚本库条目(library) {
  const row = (item,parentId)=>({id:item.id,name:item.name ?? '',type:item.type,enabled:item.enabled===true,parentId})
  return (library?.trees ?? []).flatMap(item=>item.type==='folder'
    ? [row(item,null),...item.scripts.map(script=>row(script,item.id))] : [row(item,null)])
}
