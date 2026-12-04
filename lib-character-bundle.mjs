import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { 建包 } from './lib-zip.mjs'

const format = 'eleckoi.character-bundle'
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const fields = ['assets', 'library_assets', 'library_folders', 'frontends']

function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(label + '必须是对象')
  return value
}

function list(value, label) {
  if (!Array.isArray(value)) throw new Error(label + '必须是数组')
  return value
}

function safePath(path) {
  if (typeof path !== 'string' || /[\\:\u0000-\u001f]/.test(path) ||
      path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('角色卡资源包路径无效')
  }
  return path
}

function attachmentBytes(data, path) {
  if (typeof data !== 'string') throw new Error('角色卡附件正文无效：' + path)
  const bytes = Buffer.from(data, 'base64')
  if (bytes.toString('base64') !== data) throw new Error('角色卡附件 Base64 无效：' + path)
  return bytes
}

function eachAttachment(card, visit) {
  for (const [i, asset] of list(card.assets ?? [], 'assets').entries()) visit(object(asset, '头像'), 'data', 'portraits/' + i)
  for (const [i, asset] of list(card.library_assets ?? [], 'library_assets').entries()) {
    visit(object(asset, '库资产'), 'data', 'assets/' + i)
  }
  if (card.frontends === undefined) return
  const frontends = object(card.frontends, 'frontends')
  for (const [i, project] of list(frontends.projects, 'frontends.projects').entries()) {
    for (const raw of list(object(project, '前端项目').files, '前端项目文件')) {
      const file = object(raw, '前端文件')
      visit(file, 'content', 'frontends/' + i + '/' + safePath(file.path))
    }
  }
}

function addPath(names, path) {
  const key = path.toLowerCase()
  if (names.has(key)) throw new Error('角色卡资源包路径重复：' + path)
  names.add(key)
}

export function sameCardResources(left, right) {
  return fields.every(field => isDeepStrictEqual(left[field], right[field]))
}

export function validateCardResources(card) {
  const names = new Set()
  const keys = new Set()
  eachAttachment(card, (item, field, path) => {
    addPath(names, path)
    const bytes = attachmentBytes(item[field], path)
    if (path.startsWith('portraits/')) {
      if (typeof item.key !== 'string' || !item.key || keys.has(item.key) || typeof item.media_type !== 'string') {
        throw new Error('角色卡头像槽位或类型无效：' + path)
      }
      keys.add(item.key)
    }
    if (path.startsWith('assets/') && (item.size !== bytes.length || item.hash !== sha256(bytes))) {
      throw new Error('角色卡库资产大小或摘要不符：' + path)
    }
    if (field === 'content' && item.encoding !== 'base64') throw new Error('角色卡前端文件编码无效：' + path)
  })
  const folders = new Map()
  for (const raw of list(card.library_folders ?? [], 'library_folders')) {
    const folder = object(raw, '资产目录')
    if (typeof folder.id !== 'string' || !folder.id || folders.has(folder.id)) throw new Error('角色卡资产目录编号缺失或重复')
    folders.set(folder.id, folder.parentId)
  }
  const checked = new Set()
  for (const id of folders.keys()) {
    const branch = new Set()
    let parent = id
    while (parent !== null && !checked.has(parent)) {
      if (branch.has(parent) || !folders.has(parent)) throw new Error('角色卡资产目录包含无效父级或循环')
      branch.add(parent)
      parent = folders.get(parent)
    }
    for (const seen of branch) checked.add(seen)
  }
  const assetIds = new Set()
  for (const asset of card.library_assets ?? []) {
    if (typeof asset.id !== 'string' || !asset.id || assetIds.has(asset.id) || folders.has(asset.id) ||
        (asset.folderId != null && !folders.has(asset.folderId))) throw new Error('角色卡库资产编号或所属目录无效')
    assetIds.add(asset.id)
  }
  if (card.frontends !== undefined) {
    const { projects, selectedProjectId, messageRendererEnabled } = card.frontends
    const ids = new Set(projects.map(project => project.id))
    if (ids.size !== projects.length || [...ids].some(id => typeof id !== 'string' || !id) ||
        (selectedProjectId !== null && !ids.has(selectedProjectId)) || typeof messageRendererEnabled !== 'boolean') {
      throw new Error('角色卡前端项目编号或选择无效')
    }
  }
}

export function writeCharacterBundle(card) {
  const root = structuredClone(card)
  const files = []
  const names = new Set()
  eachAttachment(root, (item, field, path) => {
    addPath(names, path)
    const data = attachmentBytes(item[field], path)
    files.push({ 名: path, 据: data })
    item[field] = { file: path }
  })
  files.push({ 名: 'character.json', 据: Buffer.from(JSON.stringify(root)) })
  const manifest = { format, version: 1, files: files.map(({ 名, 据 }) => ({ path: 名, size: 据.length, sha256: sha256(据) })) }
  files.push({ 名: 'manifest.json', 据: Buffer.from(JSON.stringify(manifest)) })
  return 建包(files)
}

export function readCharacterBundle(entries) {
  const files = new Map()
  const names = new Set()
  for (const { 路, 字节 } of entries) {
    const path = safePath(路)
    if (!/^(?:manifest\.json|character\.json|portraits\/\d+|assets\/\d+|frontends\/\d+\/.+)$/.test(path)) {
      throw new Error('角色卡资源包路径无效：' + path)
    }
    addPath(names, path)
    files.set(path, 字节)
  }
  const readJson = path => {
    const data = files.get(path)
    if (!data) throw new Error('角色卡资源包缺少 ' + path)
    try { return object(JSON.parse(data.toString('utf8')), path) }
    catch { throw new Error('角色卡资源包的 ' + path + ' 无效') }
  }
  const manifest = readJson('manifest.json')
  if (manifest.format !== format || manifest.version !== 1) throw new Error('不支持这个角色卡资源包版本')
  const declared = new Set()
  for (const raw of list(manifest.files, '资源包清单文件')) {
    const entry = object(raw, '资源包清单文件')
    const path = safePath(entry.path)
    const data = files.get(path)
    if (path === 'manifest.json' || declared.has(path) || !data ||
        data.length !== entry.size || sha256(data) !== entry.sha256) {
      throw new Error('角色卡资源包文件缺失、重复或摘要不符：' + path)
    }
    declared.add(path)
  }
  if (!declared.has('character.json') || declared.size + 1 !== files.size) {
    throw new Error('角色卡资源包存在未登记或缺失的文件')
  }
  const card = readJson('character.json')
  const unused = new Set(declared)
  unused.delete('character.json')
  eachAttachment(card, (item, field, path) => {
    const reference = object(item[field], '角色卡附件引用').file
    if (reference !== path || !unused.delete(reference)) throw new Error('角色卡资源引用无效：' + path)
    item[field] = files.get(reference).toString('base64')
  })
  if (unused.size) throw new Error('角色卡资源包存在未引用的文件')
  return card
}
