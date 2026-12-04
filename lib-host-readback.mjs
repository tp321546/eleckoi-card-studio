import { createHash } from 'node:crypto'
import { validateCardResources } from './lib-character-bundle.mjs'

function digest(value) {
  return createHash('sha256').update(value).digest('hex')
}

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']'
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}'
  }
  return JSON.stringify(value ?? null)
}

function snapshot(value, label) {
  const data = typeof value === 'string' ? JSON.parse(value) : value
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(label + '读回格式不正确')
  return data
}

function list(value) { return Array.isArray(value) ? value : [] }

function fields(record, defaults) {
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, record?.[key] ?? fallback]))
}

function by(items, key) {
  return items.slice().sort((a, b) => String(a[key]).localeCompare(String(b[key])))
}

function settingLibrary(card) {
  const root = snapshot(card.setting_library, '设定库')
  if (root.format !== 'eleckoi.setting-library-snapshot' || !Array.isArray(root.versions) || !root.versions.length ||
      !root.versions.some(version => version.id === root.active_version_id)) {
    throw new Error('设定库缺少有效的当前版本')
  }
  return {
    active: root.active_version_id,
    versions: list(root.versions).map(version => ({
      ...fields(version, { id:'', name:'' }),
      groups: list(version.groups).map(group => fields(group, { id:'', name:'', parent_id:'', order:1, tree_view_order:1 })),
      promptPositions: list(version.prompt_positions).map(pos => fields(pos, { id:'', name:'', anchor:'insert_point_1', side:'before_setting_position', order:1 })),
      entries: list(version.entries).filter(entry => entry.kind !== 'opening' && entry.id !== 'fixed-opening-assistant')
        .map((entry, index) => fields(entry, {
          id:'', title:'', icon_id:'', kind:'normal', group_id:'', content:'', opening_messages:[],
          default_opening_message_id:'', agent_selection_hint:'', agent_read_strategy:'normal', dynamic_mode:'standard',
          content_mode:'plain_text', keywords:[], keyword_scan_depth:1, condition_keywords:[], keyword_condition:'none',
          keyword_use_regex:false, keyword_ignore_case:true, keyword_whole_word:false, keyword_recursion_depth:0,
          trigger_mode:'', enabled:true, position:'', prompt_position_id:'', insert_role:'user',
          order:index+1, view_order:0, group_view_order:0, tree_view_order:index+1,
        })),
    })),
  }
}

const 变量运行对象 = Object.freeze({
  id:'fixed-variable-initialization-object', name:'变量运行配置', parent_id:'', enabled:true,
  description:'', update_rule:'', dynamic_key:false, order:0, tree_view_order:0,
})

function variables(card) {
  const root = snapshot(card.variable_config, '变量')
  if (root.format !== 'eleckoi.variable-config') throw new Error('变量配置类型无效')
  const versions = list(root.versions)
  if (versions.length && !versions.some(version => version.id === root.active_version_id)) {
    throw new Error('变量配置缺少有效的当前版本')
  }
  return {
    active: root.active_version_id,
    versions: (versions.length ? versions : [{ ...root, id: root.id || root.active_version_id }]).map(version => {
      const 表 = list(version.variables)
      /* 宿主原生卡会把首个 order=0 归一成 1，和本来 order=1 的第二项撞成同号。
         这里比较的是「稳定重排后的名次」，不是原始数字：
           原始 0→1 但相对顺序不变 → 同名次，不算差异；
           真的把 A/B 换了先后 → 名次变化，仍然报差异。
         这样既不忽略作者顺序，也不会把宿主的 1 基归一当成内容丢失。 */
      const 序 = 表.map((variable, index) => ({
        index,
        原: (typeof variable.order === 'number' && isFinite(variable.order)) ? variable.order : index + 1,
      })).sort((left, right) => left.原 - right.原 || left.index - right.index)
      const 名次 = new Map(序.map((item, index) => [item.index, index + 1]))
      return {
        ...fields(version, { id:'', name:'', initial_state:{}, schema_code:'' }),
        // ElecKoi 会补齐固定空组。它的实际初始化状态和 schema 已在版本字段中核对。
        objects: list(version.objects).map((object, index) => fields(object, {
          id:'', name:'', parent_id:'', enabled:true, description:'', update_rule:'', dynamic_key:false,
          order:index+1, tree_view_order:index+1,
        })).filter(object => stable(object) !== stable(变量运行对象)),
        /* 最小 / 最大 / 下限策略 / 下限表达式的运行时真源是同一份 schema_code：
           引擎把它们编译成 .min/.max 与 .transform 的夹取。宿主原生卡可能只保留 schema_code，
           不保留逐变量字段；因此这里用 schema_code 核对约束投影，不把字段省略当成丢失。
           schema_code 真的变了（约束变了）仍会直接报差异。 */
        variables: 表.map((variable, index) => ({
          ...fields(variable, {
            id:'', title:'', object_id:'', enabled:true, type:'', default_value:'', description:'', update_rule:'',
            read_mode:'required', order:index+1, tree_view_order:index+1,
          }),
          order: 名次.get(index) || index + 1,
        })),
      }
    }),
  }
}

function openings(card) {
  const data = snapshot(card.character_openings, '开场白')
  if (!Array.isArray(data.openingMessages) || typeof data.enabled !== 'boolean') throw new Error('开场白配置格式无效')
  return {
    ...fields(data, { enabled:false, defaultOpeningMessageId:'' }),
    openingMessages: list(data.openingMessages).map(message =>
      fields(message, { id:'', title:'', content:'', variableVersionId:'' })),
  }
}

function 解前端清单(bytes, frontend) {
  try {
    const { project, ...manifest } = snapshot(bytes.toString('utf8'), '前端清单')
    if (project === undefined ||
        (project?.id === frontend.id && project.scope === manifest.scope &&
         project.entryFile === manifest.entryFile && stable(project.manifest) === stable(manifest) &&
         Array.isArray(project.files) && stable([...project.files].sort()) === stable(frontend.files.map(file => file.path).sort()))) {
      // 宿主给清单套上自己的项目记录。实际文件和内外层绑定仍单独核对。
      return manifest
    }
  } catch {}
  return null
}

export function 取前端清单(frontend) {
  const file = list(frontend.files).find(item=>item.path==='eleckoi.frontend.json')
  return file ? 解前端清单(Buffer.from(file.content,'base64'),frontend) : null
}

function 前端文件指纹(file, frontend) {
  const bytes = Buffer.from(file.content,'base64')
  const manifest = file.path === 'eleckoi.frontend.json' ? 解前端清单(bytes,frontend) : null
  return digest(manifest ? stable(manifest) : bytes)
}

export function 前端项目指纹(project) {
  return digest(stable(by(list(project.files).map(file=>({
    path:file.path,bytes:前端文件指纹(file,project),
  })), 'path')))
}

export function 前端配置指纹(card) { return digest(stable(frontends(card))) }

function frontends(card) {
  const workspace = card.frontends || {}
  const projects = list(workspace.projects).map(project => ({
    id: project.id,
    content: 前端项目指纹(project),
  }))
  return {
    selected: projects.find(project => project.id === workspace.selectedProjectId)?.content ?? null,
    projects: projects.map(project => project.content).sort(),
    messageRendererEnabled: workspace.messageRendererEnabled === true,
  }
}

function assets(card) {
  return {
    portraits: by(list(card.assets).map(asset => ({
      key:asset.key, media_type:asset.media_type, bytes:digest(Buffer.from(asset.data, 'base64')),
    })), 'key'),
    media: by(list(card.library_assets).map(asset => ({
      ...fields(asset, { id:'', folderId:'', name:'', type:'', mimeType:'' }),
      bytes:digest(Buffer.from(asset.data, 'base64')),
    })), 'id'),
    folders: by(list(card.library_folders).map(folder => fields(folder, { id:'', parentId:'', name:'' })), 'id'),
  }
}

export function 素材配置指纹(card) { return digest(stable(assets(card))) }

export function 角色资产目录指纹(items, folders) {
  return digest(stable({
    items:by(list(items).map(item=>fields(item,{id:'',folderId:null,name:'',type:'',mimeType:'',hash:'',size:0})), 'id'),
    folders:by(list(folders).map(folder=>fields(folder,{id:'',parentId:null,name:''})), 'id'),
  }))
}

function regex(card) {
  return {
    enabled:card.regex_enabled !== false,
    // 宿主导入后会重编号。保留应用顺序，忽略排序号之间的空档。
    rules:list(card.regex_rules).map((rule, index) => ({rule, order:rule.order ?? index}))
      .sort((a, b) => a.order - b.order).map(({rule}) => fields(rule, {
      id:'', name:'', pattern:'', replacement:'', targets:[], enabled:true, display_only:false,
      prompt_only:false, run_on_edit:false, trim_strings:[], min_depth:null, max_depth:null,
      substitute_regex:0,
    })),
  }
}

function 规范脚本(item) {
  return {...fields(item,{name:'',enabled:false,info:'',data:{}}),...item,
    button:{enabled:true,...item.button,buttons:list(item.button?.buttons).map(button=>({visible:true,...button}))},
    export_with:{data:true,button:true,...item.export_with}}
}

export function 原生脚本库(card) {
  const data = fields(card.script_library, { trees:[], variables:{}, files:[], enabled:false })
  return {...data,trees:data.trees.map(tree=>tree.type==='folder'
    ? {name:'',enabled:false,icon:'',color:'',...tree,scripts:tree.scripts.map(规范脚本)}
    : 规范脚本(tree)),files:by(data.files,'path')}
}

export function 脚本库配置指纹(library) { return digest(stable(library)) }

export function 原生角色资料(card) {
  return fields(card.character, {
    name:'', author_name:'', group:'', frontend_beauty_enabled:false, profile_age:'', profile_sex:'',
    profile_height:'', profile_birthday:'', profile_like:'', image_prompt:'', opening:'', show_opening:false,
  })
}

export function 角色资料指纹(profile) { return digest(stable(profile)) }

export function 独立角色资料指纹(profile) {
  const { opening, show_opening, ...info } = profile
  return 角色资料指纹(info)
}

const sections = Object.freeze({
  '角色资料': 原生角色资料,
  '设定库': settingLibrary,
  '开场白': openings,
  '变量配置': variables,
  '正则': regex,
  '脚本库': 原生脚本库,
  '前端': frontends,
  '素材': assets,
})

const 导入编号 = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

function markerPath(operationId) { return 'assets/eleckoi-studio-delivery/' + operationId + '.json' }
function markerText(operationId) { return JSON.stringify({ format:'eleckoi.studio-delivery', version:1, operationId }) }

export function 加入导入标记(card, operationId) {
  if (typeof operationId!=='string' || !导入编号.test(operationId)) throw new Error('交付批次编号无效')
  const workspace = card.frontends
  const project = workspace?.projects?.find(item => item.id === workspace.selectedProjectId) || workspace?.projects?.[0]
  if (!project) throw new Error('原生角色包缺少前端，无法附上导入记录')
  const path = markerPath(operationId)
  if (project.files.some(file => file.path === path)) throw new Error('导入记录路径与已有前端文件冲突')
  project.files.push({ path, encoding:'base64', content:Buffer.from(markerText(operationId)).toString('base64') })
}

function 导入标记前端(card,operationId) {
  if (typeof operationId!=='string' || !导入编号.test(operationId)) return []
  const path = markerPath(operationId)
  const content = Buffer.from(markerText(operationId)).toString('base64')
  return list(card.frontends?.projects).filter(project=>list(project.files).some(file=>
    file.path===path && file.encoding==='base64' && file.content===content))
}

export function 找导入前端(card, operationId) {
  const matches = 导入标记前端(card,operationId)
  return matches.length===1 ? matches[0] : null
}

export function 有导入标记(card, operationId) {
  return 导入标记前端(card,operationId).length>0
}

export function 角色配置指纹(card) {
  if (card?.format !== 'eleckoi.character-card' || typeof card.character?.name !== 'string' ||
      !Array.isArray(card.assets) || !Array.isArray(card.regex_rules)) throw new Error('宿主角色配置缺少必需字段')
  validateCardResources(card)
  return Object.fromEntries(Object.entries(sections).map(([label, read]) => [label, digest(stable(read(card)))]))
}

export function 比对角色配置(expected, card) {
  const labels = Object.keys(sections)
  if (!expected || !labels.every(label => /^[0-9a-f]{64}$/.test(expected[label] || ''))) {
    return { status:'unavailable', error:'此回执缺少交付时的配置记录' }
  }
  const actual = 角色配置指纹(card)
  const differences = labels.filter(label => expected[label] !== actual[label])
  return differences.length ? { status:'mismatch', differences } : { status:'confirmed', checked:labels }
}
