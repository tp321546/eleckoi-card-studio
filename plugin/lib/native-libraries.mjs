// 角色 ZIP 快照与宿主读写接口使用两种字段名。仅转换有契约的库字段。
const 字段 = {
  group: {id:'', name:'', parentId:'', order:1, treeViewOrder:1},
  position: {id:'', name:'', anchor:'insert_point_1', side:'before_setting_position', order:1},
  entry: {
    id:'', title:'', iconId:'', kind:'normal', groupId:'', content:'', defaultOpeningMessageId:'',
    agentSelectionHint:'', agentReadStrategy:'normal', dynamicMode:'standard', contentMode:'plain_text',
    keywords:[], keywordScanDepth:1, conditionKeywords:[], keywordCondition:'none',
    keywordUseRegex:false, keywordIgnoreCase:true, keywordWholeWord:false, keywordRecursionDepth:0,
    triggerMode:null, enabled:true, position:null, promptPositionId:'', insertRole:'user',
    order:1, viewOrder:0, groupViewOrder:0, treeViewOrder:1,
  },
  opening: {id:'',title:'',content:'',variableVersionId:''},
  object: {id:'', name:'', parentId:'', enabled:true, description:'', updateRule:'', dynamicKey:false, order:1, treeViewOrder:1},
  variable: {id:'', title:'', objectId:'', enabled:true, type:'', defaultValue:'', description:'', updateRule:'',
    readMode:'required', order:1, treeViewOrder:1},
}

const 固定初始组 = 'fixed-variable-initialization-object'
const snake = name => name.replace(/[A-Z]/g, char=>'_'+char.toLowerCase())
const items = value => {
  if (!Array.isArray(value)) throw new Error('角色库快照的列表格式无效')
  return value
}

function 取字段(value, defaults, portable) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('角色库条目格式无效')
  return Object.fromEntries(Object.entries(defaults).map(([key,fallback]) =>
    [key,value[portable ? snake(key) : key] ?? fallback]))
}

function 有效条目(item) { return item.kind !== 'opening' && item.id !== 'fixed-opening-assistant' }

function 列表(value, defaults, portable) {
  return items(value ?? []).map((row,index)=>{
    const fields = 取字段(row, {...defaults,
      ...(Object.hasOwn(defaults,'order') ? {order:index+1} : {}),
      ...(Object.hasOwn(defaults,'treeViewOrder') ? {treeViewOrder:index+1} : {})}, portable)
    if (!fields.id) throw new Error('角色库条目缺少编号')
    return {...fields,...取字段(row,{createdAt:'',updatedAt:''},portable)}
  })
}

function 转版本(版本, kind, old) {
  const {id,name,createdAt,updatedAt} = 取字段(版本,{id:'',name:'',createdAt:'',updatedAt:''},true)
  const identity = {id,name,createdAt:old?.createdAt || createdAt,updatedAt}
  if (kind === 'settings') {
    const groups = 列表(版本.groups,字段.group,true)
    const entries = items(版本.entries ?? []).filter(有效条目).map((item,index)=>{
      const entry = 列表([{...item,order:item.order ?? index+1,tree_view_order:item.tree_view_order ?? index+1}],字段.entry,true)[0]
      const { triggerMode, position } = entry
      return {...entry,triggerMode:triggerMode || null,position:position || null,
        openingMessages:items(item.opening_messages ?? []).map(msg=>取字段(msg,字段.opening,true))}
    })
    const expanded = old?.expandedGroupIds ?? 版本.expanded_group_ids ?? []
    return {...identity,entries,groups,promptPositions:列表(版本.prompt_positions,字段.position,true),
      listAllExpanded:old?.listAllExpanded ?? 版本.list_all_expanded ?? true,
      expandedGroupIds:items(expanded).filter(id=>groups.some(g=>g.id===id))}
  }
  const state = 版本.initial_state ?? {}
  if (!state || typeof state!=='object' || Array.isArray(state)) throw new Error('变量初始状态应为 JSON 对象')
  const objects = 列表(版本.objects,字段.object,true)
  const expanded = old?.expandedObjectIds ?? 版本.expanded_object_ids ?? []
  return {...identity,initialStateJson:JSON.stringify(state),schemaCode:版本.schema_code ?? '',
    objects,variables:列表(版本.variables,字段.variable,true),expandedObjectIds:items(expanded).filter(id=>objects.some(o=>o.id===id))}
}

export function 草稿库(kind, snapshot, characterId, current) {
  const format = kind === 'settings' ? 'eleckoi.setting-library-snapshot' : 'eleckoi.variable-config'
  if (snapshot?.format !== format) throw new Error('角色库快照类型无效')
  const activeVersionId = snapshot.active_version_id
  const rows = items(snapshot.versions ?? [])
  const versions = (rows.length || kind==='settings' ? rows : [{...snapshot,id:activeVersionId}])
    .map(version=>转版本(version,kind,current?.versions.find(item=>item.id===version.id)))
  const active = versions.find(version=>version.id===activeVersionId)
  if (!active || !active.id || versions.some(v=>!v.id) || new Set(versions.map(v=>v.id)).size!==versions.length) {
    throw new Error('角色库中的版本编号无效')
  }
  const {id,createdAt,updatedAt,...content} = active
  return {characterId,...content,activeVersionId,versions}
}

function 固定空组(object) {
  return object.id===固定初始组 && object.name==='变量运行配置' && object.parentId==='' &&
    object.enabled===true && object.description==='' && object.updateRule==='' && object.dynamicKey===false &&
    object.order===0 && object.treeViewOrder===0
}

export function 库内容(kind, dto) {
  const versions = items(dto?.versions).map(version=>{
    if (kind === 'settings') return {
      id:version.id,name:version.name,
      entries:items(version.entries).filter(有效条目).map(row=>({...取字段(row,字段.entry,false),
        openingMessages:items(row.openingMessages ?? []).map(item=>取字段(item,字段.opening,false))})),
      groups:items(version.groups).map(row=>取字段(row,字段.group,false)),
      promptPositions:items(version.promptPositions).map(row=>取字段(row,字段.position,false)),
    }
    return {id:version.id,name:version.name,initialState:JSON.parse(version.initialStateJson),schemaCode:version.schemaCode,
      objects:items(version.objects).filter(row=>!固定空组(row)).map(row=>取字段(row,字段.object,false)),
      variables:items(version.variables).map(row=>取字段(row,字段.variable,false))}
  })
  return {characterId:dto.characterId,activeVersionId:dto.activeVersionId,versions}
}
