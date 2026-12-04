import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { 找导入前端, 取前端清单, 前端配置指纹, 前端项目指纹 } from './lib-host-readback.mjs'

const 清单文件 = 'eleckoi.frontend.json'
// replaceFiles 合并清单。用宿主等价的空值清除已知可选项。
const 空字段 = {name:'', config:{}, globalStyles:[], bindings:[]}
const 哈希 = bytes => createHash('sha256').update(bytes).digest('hex')

function 换清单(project, manifest, id = project.id) {
  return {id, files:project.files.map(file=>file.path === 清单文件 ?
    {...file,content:Buffer.from(JSON.stringify(manifest)).toString('base64')} : file)}
}

function 读前端(card, operationId) {
  const project = 找导入前端(card,operationId)
  if (!project) return null
  const manifest = 取前端清单(project)
  if (!manifest || manifest.scope !== 'character' ||
      !project.files.some(file=>file.path === manifest.entryFile)) return null
  const workspace = card.frontends
  const files = project.files.filter(file=>file.path !== 清单文件)
  const clean = Object.fromEntries(Object.entries(manifest).filter(([key,value])=>!Object.hasOwn(空字段,key) ||
    !isDeepStrictEqual(value,空字段[key])))
  const renderer = workspace.messageRendererEnabled === true
  return {
    project, manifest, files, renderer,
    owned:{
      project:前端项目指纹(换清单(project,clean)),
      renderer, selected:workspace.selectedProjectId === project.id,
      others:workspace.projects.filter(item=>item.id!==project.id).map(前端项目指纹).sort(),
    },
  }
}

export function 记录来源前端(card, operationId) {
  return 读前端(card,operationId)?.owned
}

function 原有归属(card, front, baseline) {
  if (前端配置指纹(card) === baseline) return front.owned
  // 旧回执只存整个前端。能复原为单项目原始交付时，才可识别后来另存的前端。
  for (const renderer of [false,true]) {
    const candidate = {frontends:{projects:[front.project], selectedProjectId:front.project.id, messageRendererEnabled:renderer}}
    if (前端配置指纹(candidate) === baseline) return {...front.owned,renderer,selected:true,others:[]}
  }
  return null
}

export function 计划原角色前端({current, desired, operationId, baseline, source, capability}) {
  const actual = 前端配置指纹(current), wanted = 前端配置指纹(desired)
  const from = 读前端(current,operationId), to = 读前端(desired,operationId)
  if (baseline === wanted) return { decision:actual === wanted ? null : 'preserved', source:to?.owned }
  if (actual === wanted) return { decision:'confirmed', source:to?.owned }
  if (!from || !to) return {decision:'unavailable',source:to?.owned}
  const prior = source || 原有归属(current,from,baseline)
  const result = {source:to.owned}
  if (!prior) return {...result,decision:'unavailable'}
  if (to.owned.selected !== prior.selected || !isDeepStrictEqual(to.owned.others,prior.others)) {
    return {...result,decision:'unavailable'}
  }
  const changed = ['project','renderer'].filter(key=>prior[key]!==to.owned[key])
  if (changed.some(key=>from.owned[key]!==prior[key] && from.owned[key]!==to.owned[key])) {
    return {...result,decision:'conflicts'}
  }
  const replace = changed.includes('project') && from.owned.project!==to.owned.project
  const setRenderer = changed.includes('renderer') && from.renderer!==to.renderer
  if (!replace && !setRenderer) return {...result, decision:changed.length ? 'confirmed' : 'preserved'}
  if (!capability.frontendUpdateAvailable || (setRenderer && !capability.frontendRendererUpdateAvailable)) {
    return {...result,decision:'unavailable'}
  }

  const manifest = {...(replace ? to.manifest : from.manifest)}
  for (const key of Object.keys(from.manifest)) {
    if (Object.hasOwn(manifest,key)) continue
    if (!Object.hasOwn(空字段,key)) return {...result,decision:'unavailable'}
    manifest[key] = 空字段[key]
  }
  const identities = files => Object.fromEntries(files.map(file=>[file.path,哈希(Buffer.from(file.content,'base64'))]))
  const beforeFiles = identities(from.files), afterFiles = replace ? identities(to.files) : beforeFiles
  const renderer = setRenderer ? to.renderer : from.renderer
  const workspace = {...current.frontends, messageRendererEnabled:renderer}
  if (replace) workspace.projects = workspace.projects.map(project=>project.id===from.project.id ?
    换清单(to.project,manifest,project.id) : project)
  return {...result,decision:'changes',finalHash:前端配置指纹({frontends:workspace}),
    payload:{
      projectId:from.project.id, setRenderer,
      expected:{manifest:from.manifest,files:beforeFiles,renderer:from.renderer},
      desired:{manifest,files:afterFiles,renderer},
      files: replace ? to.files.filter(file=>beforeFiles[file.path]!==afterFiles[file.path]) : [],
      deletePaths:Object.keys(beforeFiles).filter(path=>!Object.hasOwn(afterFiles,path)),
    },
  }
}
