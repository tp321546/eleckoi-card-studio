import { existsSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'

const 回执文件名 = '.eleckoi-delivery.json'
const 副本前缀 = 回执文件名 + '.copy-'

function 回执路径(project, copyVersion) {
  if (copyVersion !== undefined && !/^[a-f0-9]{64}$/.test(copyVersion)) throw new Error('副本版本无效')
  return join(project, copyVersion === undefined ? 回执文件名 : 副本前缀 + copyVersion)
}

export function 是本机交付记录(name) {
  const value = String(name).toLowerCase()
  return value === 回执文件名 || value.startsWith(回执文件名 + '.')
}

export function 读取角色交付回执(project, copyVersion) {
  const 路径 = 回执路径(project, copyVersion)
  try {
    const 回执 = JSON.parse(readFileSync(路径, 'utf8'))
    if (回执?.version !== 1 || !['pending', 'uncertain', 'verified', 'committed'].includes(回执.status) ||
        typeof 回执.archiveHash !== 'string' || !/^[a-f0-9]{64}$/.test(回执.archiveHash) ||
        (['verified', 'committed'].includes(回执.status) && !回执.characterId) ||
        (copyVersion !== undefined && 回执.sourceVersion !== copyVersion)) {
      return { status: 'uncertain', error: '现有导入记录无法识别，请先核对宿主角色' }
    }
    return 回执
  } catch (error) {
    if (error.code === 'ENOENT') return null
    return { status: 'uncertain', error: '现有导入记录无法读取，请先核对宿主角色' }
  }
}

export function 查副本回执(project, sourceVersion) {
  // 旧版本中断的导入仍须先核对。工程变动本身不能把待处理操作变成可重复提交。
  for (const name of readdirSync(project).sort()) {
    if (!name.startsWith(副本前缀)) continue
    const version = name.slice(副本前缀.length)
    if (!/^[a-f0-9]{64}$/.test(version)) continue
    const receipt = 读取角色交付回执(project, version)
    if (receipt && receipt.status !== 'verified') return { version, receipt }
  }
  return { version: sourceVersion, receipt: 读取角色交付回执(project, sourceVersion) }
}

function 替换回执(路径, 回执) {
  const 临时 = 路径 + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(临时, JSON.stringify(回执, null, 2) + '\n', { encoding: 'utf8', flag: 'wx', flush: true })
    renameSync(临时, 路径)
  } finally {
    try { unlinkSync(临时) } catch {}
  }
}

export function 找回交付角色(project, operationId, character, copyVersion) {
  const previous = 读取角色交付回执(project, copyVersion)
  if (previous?.operationId !== operationId || !['pending','uncertain','committed'].includes(previous.status) ||
      (previous.characterId && previous.characterId !== character.id)) return previous
  const receipt = { ...previous, status:'verified', characterId:character.id, name:character.name,
    finishedAt:new Date().toISOString() }
  delete receipt.error
  替换回执(回执路径(project, copyVersion), receipt)
  return receipt
}

function 保存角色更新前备份(project, bytes) {
  const name = 回执文件名 + '.update-' + randomUUID() + '.zip'
  writeFileSync(join(project, name), bytes, { flag:'wx', flush:true })
  return name
}

function 核对更新回执(project, previous) {
  const current = 读取角色交付回执(project)
  if (current?.operationId !== previous.operationId || current?.characterId !== previous.characterId ||
      current?.sourceVersion !== previous.sourceVersion) throw new Error('交付回执已变化，请重新核对')
  return current
}

export function 记角色更新开始(project, previous, { sourceVersion, changes, bytes }) {
  const current = 核对更新回执(project, previous)
  if (current.pendingUpdate?.sourceVersion === sourceVersion) return current.pendingUpdate
  const pendingUpdate = { sourceVersion, changes, startedAt:new Date().toISOString(),
    backup:保存角色更新前备份(project, bytes) }
  替换回执(回执路径(project), { ...current, pendingUpdate })
  return pendingUpdate
}

export function 记角色更新结果(project, previous, { sourceVersion, sourceConfiguration, sourceProfile, sourceFrontend, sourceScripts, sourceAssets, configuration, name }) {
  const current = 核对更新回执(project, previous)
  const next = { ...current, name, sourceVersion, sourceConfiguration, sourceProfile, sourceFrontend, sourceScripts, sourceAssets, configuration, updatedAt:new Date().toISOString(),
    lastUpdateBackup:current.pendingUpdate?.backup || current.lastUpdateBackup }
  delete next.pendingUpdate
  替换回执(回执路径(project), next)
  return next
}

export async function 首次交付角色({ project, archive, displayName, sourceVersion, configuration, sourceProfile, sourceFrontend, sourceScripts, sourceAssets, operationId, baseline, send, copyVersion, forceNew }) {
  const archiveHash = createHash('sha256').update(archive).digest('hex')
  const 主路径 = 回执路径(project)
  const 路径 = forceNew ? join(project, '.eleckoi-delivery.json.rebind') : 回执路径(project, copyVersion)
  const 已有 = forceNew ? null : 读取角色交付回执(project, copyVersion)
  if (已有) return { ...已有, existing: true, sameArchive: 已有.archiveHash === archiveHash }

  // 重绑使用独立暂存回执：在新角色核对成功前，绝不覆盖主绑定。
  if (forceNew && existsSync(路径)) {
    let 暂存 = null
    try { 暂存 = JSON.parse(readFileSync(路径, 'utf8')) } catch {}
    if (!暂存 || typeof 暂存.operationId !== 'string') {
      return { status: 'uncertain', error: '上次重新绑定记录无法识别，请先查看导入结果。' }
    }
    if (暂存.status === 'verified' && 暂存.characterId) {
      替换回执(主路径, 暂存)
      try { unlinkSync(路径) } catch {}
      return 暂存
    }
    return 暂存
  }

  // 请求宿主前标记开始。若进程中断，后续调用先核查记录，避免重复创建角色。
  const 开始 = { version: 1, operationId: operationId || randomUUID(), status: 'pending', archiveHash, sourceVersion, configuration, sourceProfile, sourceFrontend, sourceScripts, sourceAssets, baseline,
    startedAt: new Date().toISOString() }
  try {
    writeFileSync(路径, JSON.stringify(开始) + '\n', { encoding: 'utf8', flag: 'wx', flush: true })
  } catch (error) {
    if (error.code === 'EEXIST') {
      try { return JSON.parse(readFileSync(路径, 'utf8')) } catch { return { status: 'uncertain', error: '现有导入记录无法读取，请先核对宿主角色。' } }
    }
    throw error
  }

  let 结果
  try {
    结果 = await send({ displayName, base64: archive.toString('base64') })
  } catch (error) {
    结果 = { status: 'uncertain', error: String(error?.message || '未收到宿主回执') }
  }
  const 已取得编号 = ['verified', 'committed'].includes(结果?.status) &&
    typeof 结果.characterId === 'string' && 结果.characterId.length > 0
  const 回执 = {
    ...开始,
    status: 已取得编号 ? 结果.status : 'uncertain',
    finishedAt: new Date().toISOString(),
    ...(已取得编号 ? { characterId: 结果.characterId, name: 结果.name } : {}),
    ...(Array.isArray(结果?.warnings) ? { warnings: 结果.warnings } : {}),
    ...(结果?.error ? { error: 结果.error } : {}),
  }
  try {
    const 当前 = forceNew ? JSON.parse(readFileSync(路径, 'utf8')) : 读取角色交付回执(project, copyVersion)
    if (当前?.operationId !== 开始.operationId) throw new Error('工作室导入记录已变化')
    // 宿主明确表示没有提交，才释放名额供重试。
    if (['rejected', 'busy'].includes(结果?.status) && !结果.characterId) {
      unlinkSync(路径)
      return { status: 结果.status, error: 结果.error }
    }
    替换回执(路径, 回执)
    if (forceNew && 回执.status === 'verified' && 回执.characterId) {
      替换回执(主路径, 回执)
      try { unlinkSync(路径) } catch {}
    }
    return 回执
  } catch {
    return { ...回执, status: 已取得编号 ? 'committed' : 'uncertain', error: '宿主已响应，导入记录写入失败。请先核对角色目录。' }
  }
}
