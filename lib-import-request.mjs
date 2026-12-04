import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, openSync, writeFileSync, fsyncSync, closeSync, readFileSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

// Only request metadata and the public response are persisted; card payloads stay in memory.
export function validateImportRequestId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(id)) {
    throw new Error('创作请求ID不合法：须为 1–96 位 ASCII 字母、数字、下划线或短横线，并以字母或数字开头')
  }
  return id
}
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}'
  return JSON.stringify(value)
}
export function importPayloadHash(body) {
  const { 创作请求ID, ...payload } = body
  return createHash('sha256').update(canonical(payload)).digest('hex')
}
export function createImportRequestStore(vault) {
  const directory = join(vault, '.import-requests')
  const path = id => join(directory, validateImportRequestId(id) + '.json')
  function read(id) {
    try {
      const record = JSON.parse(readFileSync(path(id), 'utf8'))
      if (record.id !== id || !['pending', 'complete', 'failed'].includes(record.state) || !/^[a-f0-9]{64}$/.test(record.hash)) throw new Error('invalid record')
      if (record.state === 'complete' && !(record.result?.ok === true && record.result?.committed === true && record.result?.创作请求ID === id)) throw new Error('invalid result')
      return record
    } catch (error) {
      if (error.code === 'ENOENT') return null
      // An interrupted/invalid record is evidence of an attempt, never permission to repeat it.
      return { id, state: 'failed', uncertain: true, reason: '请求记录不可读取；请人工核对工程，不能自动重建' }
    }
  }
  function durableWrite(file, record, flags) {
    const fd = openSync(file, flags)
    try { writeFileSync(fd, JSON.stringify(record, null, 2), 'utf8'); fsyncSync(fd) }
    finally { closeSync(fd) }
  }
  function replace(record) {
    const file = path(record.id), temporary = file + '.' + randomUUID() + '.tmp'
    try { durableWrite(temporary, record, 'wx'); renameSync(temporary, file) }
    finally { try { unlinkSync(temporary) } catch {} }
  }
  function outcome(record) {
    if (record.state === 'complete') return record.result
    return { ok: false, 结果不确定: record.uncertain !== false, 因: record.reason || '导入已登记但尚未确认完成，请查询状态并核对工程；不会自动重建', 创作请求ID: record.id, ...(record.project ? { 工程: record.project } : {}) }
  }
  return {
    inspect(id, hash) {
      validateImportRequestId(id)
      const record = read(id)
      if (!record) return null
      if (record.hash && record.hash !== hash) return { ok: false, 结果不确定: false, 因: '同一创作请求ID不能用于不同内容；请保留原卡快照查询原请求', 创作请求ID: id }
      return outcome(record)
    },
    begin(id, hash, project) {
      validateImportRequestId(id)
      mkdirSync(directory, { recursive: true })
      const record = { version: 1, id, hash, project, state: 'pending', uncertain: true, createdAt: new Date().toISOString() }
      // Exclusive creation also prevents a second server sharing this vault from repeating the attempt.
      try { durableWrite(path(id), record, 'wx') }
      catch (error) { if (error.code === 'EEXIST') return { replay: this.inspect(id, hash) }; throw error }
      return { record }
    },
    complete(record, result) { replace({ ...record, state: 'complete', result, completedAt: new Date().toISOString() }); return result },
    fail(record, error) {
      const failed = { ...record, state: 'failed', uncertain: true, reason: '导入未确认完成，请核对已登记工程；不会自动重建。' + String(error?.message || error), failedAt: new Date().toISOString() }
      try { replace(failed) } catch {} // A durable pending record still blocks every replay.
      return outcome(failed)
    },
    query(id) {
      validateImportRequestId(id)
      const record = read(id)
      if (!record) return { ok: true, state: 'missing' }
      return { ok: true, state: record.state, result: outcome(record) }
    }
  }
}
