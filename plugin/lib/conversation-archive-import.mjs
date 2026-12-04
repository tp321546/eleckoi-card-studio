import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

import { G08_BINDING_KEY } from './g08-constants.mjs'
import {
  TrustedWorkPolicyError,
  assertTrustedWorkPolicy,
  isTrustedWorkPolicy,
} from './trusted-work.mjs'

/*
 * G08 后台会话导入重绑修订稿。
 *
 * 与 2026-11-27 候选相比，本稿重点落实审核 P0：
 * 1. 受信作品 + 必填源角色/源会话/源归档 SHA-256；
 * 2. 进程级按目标角色/来源归档互斥；
 * 3. sourceArchiveSha256 + targetCharacterId 幂等账本；
 * 4. 失败可续作 resumeRebind，不重复调用官方 importArchive；
 * 5. 导入异常/合并异常后的目标探测与状态分类。
 *
 * 仍然只做重绑所需的预检，完整归档表/Session 校验由官方 importArchive 负责。
 * 唯一写调用仍然是 eleckoiAuthorVariablesApi.merge 的单键补丁。
 */

export { G08_BINDING_KEY }

export const DEFAULT_MAX_ARCHIVE_BYTES = 96 * 1024 * 1024

const MAX_ARCHIVE_BYTES_LIMIT = 512 * 1024 * 1024
const OUTER_FORMAT = 'eleckoi.desktop-chat-history'
const SNAPSHOT_FORMAT = 'eleckoi.desktop-conversation'
const OUTER_VERSIONS = new Set([1, 2])
const SNAPSHOT_VERSIONS = new Set([1, 2, 3])
const LEDGER_SCHEMA = 'eleckoi.conversation-import.idempotency.v1'
const STATUS_PATH = '/native-import-conversation-status'
const IMPORT_PATH = '/native-import-conversation'
const RESUME_PATH = '/native-import-conversation-resume'
const ROUTE_PATHS = new Set([STATUS_PATH, IMPORT_PATH, RESUME_PATH])
const MAX_PROBE_TARGETS = 100

export class ConversationImportRebindError extends Error {
  constructor(code, message, status = 500, details = {}) {
    super(message)
    this.name = 'ConversationImportRebindError'
    this.code = code
    this.status = status
    this.details = details
  }
}

function fail(code, message, status = 500, details = {}) {
  return new ConversationImportRebindError(code, message, status, details)
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nowIso() {
  return new Date().toISOString()
}

function readId(value, label, code = 'INVALID_INPUT', status = 400) {
  if (typeof value !== 'string' || !value || value.length > 200
      || value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw fail(code, label + '无效', status)
  }
  return value
}

function checkSignal(signal) {
  if (signal != null && (typeof signal !== 'object' || typeof signal.aborted !== 'boolean')) {
    throw fail('INVALID_INPUT', 'signal 必须是 AbortSignal', 400)
  }
}

function throwIfAborted(signal, details = {}) {
  if (signal?.aborted) throw fail('ABORTED', '操作已取消；未继续写入', 408, details)
}

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function parseObjectJson(raw, label, code, status) {
  if (typeof raw !== 'string') throw fail(code, label + '不是 JSON 文本', status)
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    throw fail(code, label + '不是合法 JSON', status)
  }
  if (!isObject(value)) throw fail(code, label + '必须是 JSON 对象', status)
  return value
}

function assertMaxArchiveBytes(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_ARCHIVE_BYTES_LIMIT) {
    throw fail('INVALID_INPUT', '源归档大小上限无效', 400)
  }
  return value
}

function checkExpectedId(expected, actual, label, details) {
  if (expected === undefined || expected === null) return
  const wanted = readId(expected, label)
  if (wanted !== actual) {
    throw fail('SOURCE_IDENTITY_MISMATCH', label + '与源归档不一致', 409, details)
  }
}

/*
 * 源侧只做重绑所需预检：
 * - 归档格式/版本；
 * - 三张身份表与 current 行；
 * - 当前变量中的绑定键必须严格等于源会话；
 * - 调用方给出的期望源身份/哈希必须匹配（导入路径会强制必填）。
 *
 * 这里不复制宿主的完整表、Session 日志、变量版本或数据库兼容性校验。
 */
export function inspectSourceArchive(archiveText, options = {}) {
  if (!isObject(options)) throw fail('INVALID_INPUT', '源归档检查选项必须是对象', 400)
  const maxBytes = assertMaxArchiveBytes(options.maxArchiveBytes ?? DEFAULT_MAX_ARCHIVE_BYTES)
  if (typeof archiveText !== 'string' || !archiveText) {
    throw fail('INVALID_INPUT', 'archiveText 必须是非空 JSON 文本', 400)
  }
  if (Buffer.byteLength(archiveText, 'utf8') > maxBytes) {
    throw fail('ARCHIVE_TOO_LARGE', '源归档超过大小上限', 413)
  }

  const archive = parseObjectJson(archiveText, '源归档', 'INVALID_ARCHIVE', 400)
  if (archive.format !== OUTER_FORMAT || !OUTER_VERSIONS.has(archive.version)
      || !Array.isArray(archive.sessionLogs)) {
    throw fail('UNSUPPORTED_ARCHIVE', '不是受支持的 ElecKoi 桌面会话归档', 400)
  }
  const snapshot = archive.snapshot
  if (!isObject(snapshot) || snapshot.format !== SNAPSHOT_FORMAT
      || !SNAPSHOT_VERSIONS.has(snapshot.version) || !isObject(snapshot.tables)) {
    throw fail('UNSUPPORTED_ARCHIVE', '源归档缺少受支持的会话快照', 400)
  }

  const sourceCharacterId = readId(snapshot.characterId, '源角色编号', 'INVALID_ARCHIVE')
  const sourceConversationId = readId(snapshot.conversationId, '源会话编号', 'INVALID_ARCHIVE')
  const identityDetails = { sourceCharacterId, sourceConversationId }
  checkExpectedId(options.expectedSourceCharacterId, sourceCharacterId, '期望源角色编号', identityDetails)
  checkExpectedId(options.expectedSourceConversationId, sourceConversationId, '期望源会话编号', identityDetails)

  const sourceArchiveSha256 = sha256(archiveText)
  const expectedHash = options.expectedSourceArchiveSha256
  if (expectedHash !== undefined && expectedHash !== null) {
    if (typeof expectedHash !== 'string' || !/^[0-9a-f]{64}$/iu.test(expectedHash)) {
      throw fail('INVALID_INPUT', '期望源归档 SHA-256 无效', 400)
    }
    if (sourceArchiveSha256 !== expectedHash.toLowerCase()) {
      throw fail('SOURCE_ARCHIVE_HASH_MISMATCH', '源归档 SHA-256 与期望值不一致', 409, {
        ...identityDetails,
        expectedSourceArchiveSha256: expectedHash.toLowerCase(),
        sourceArchiveSha256,
      })
    }
  }

  const tables = snapshot.tables
  const sessions = tables.chat_sessions
  const agentConversations = tables.agent_conversations
  const variableStates = tables.chat_session_variable_states
  if (!Array.isArray(sessions) || !Array.isArray(agentConversations)
      || !Array.isArray(variableStates)) {
    throw fail('INVALID_ARCHIVE', '源归档缺少会话身份或变量状态表', 400, identityDetails)
  }
  if (sessions.length !== 1 || !isObject(sessions[0])
      || sessions[0].id !== sourceConversationId
      || sessions[0].characterId !== sourceCharacterId) {
    throw fail('SOURCE_IDENTITY_MISMATCH', '源归档 chat_sessions 身份不一致', 409, identityDetails)
  }
  if (agentConversations.length !== 1 || !isObject(agentConversations[0])
      || agentConversations[0].id !== sourceConversationId) {
    throw fail('SOURCE_IDENTITY_MISMATCH', '源归档 agent_conversations 身份不一致', 409, identityDetails)
  }
  if (variableStates.some(row => !isObject(row) || row.sessionId !== sourceConversationId)) {
    throw fail('SOURCE_IDENTITY_MISMATCH', '源归档变量状态包含其他会话的数据', 409, identityDetails)
  }
  const currentRows = variableStates.filter(row => row.kind === 'current')
  if (currentRows.length !== 1) {
    throw fail('SOURCE_STATE_AMBIGUOUS', '源归档必须恰好有一条 current 变量状态', 409, identityDetails)
  }

  const currentRaw = currentRows[0].stateJson
  const sourceState = parseObjectJson(currentRaw, '源归档 current 变量状态', 'INVALID_ARCHIVE', 400)
  if (!Object.hasOwn(sourceState, G08_BINDING_KEY)
      || typeof sourceState[G08_BINDING_KEY] !== 'string'
      || sourceState[G08_BINDING_KEY] !== sourceConversationId) {
    throw fail('SOURCE_BINDING_MISMATCH', '源开局配置没有精确绑定源会话', 409, identityDetails)
  }

  const identityRaw = currentRows[0].identityJson
  return {
    sourceCharacterId,
    sourceConversationId,
    sourceState,
    sourceArchiveSha256,
    sourceCurrentStateSha256: sha256(currentRaw),
    sourceCurrentIdentitySha256: typeof identityRaw === 'string' && identityRaw ? sha256(identityRaw) : null,
  }
}

/* ------------------------------------------------------------------ */
/* 幂等账本：默认进程内，可注入持久适配器（接口 get/set/delete/entries）。 */
/* ------------------------------------------------------------------ */

export function createMemoryLedger() {
  const records = new Map()
  return {
    async get(key) {
      const value = records.get(key)
      return value === undefined ? null : structuredClone(value)
    },
    async set(key, value) {
      records.set(key, structuredClone(value))
    },
    async delete(key) {
      records.delete(key)
    },
    async entries() {
      return [...records.entries()].map(([key, value]) => ({ key, ...structuredClone(value) }))
    },
  }
}

const DEFAULT_LEDGER = createMemoryLedger()
const ACTIVE_LOCKS = new Map()
const REQUEST_INDEX = new Map()

function resolveLedger(value) {
  const ledger = value ?? DEFAULT_LEDGER
  if (!isObject(ledger) || typeof ledger.get !== 'function' || typeof ledger.set !== 'function') {
    throw fail('INVALID_INPUT', '幂等账本必须提供 get/set 方法', 400)
  }
  return ledger
}

function ledgerKey(policy, targetCharacterId, sourceArchiveSha256) {
  return [policy.workId, targetCharacterId, sourceArchiveSha256].join('\u0000')
}

async function readLedgerRecord(ledger, key) {
  let value
  try {
    value = await ledger.get(key)
  } catch (error) {
    throw fail('LEDGER_READ_FAILED', '幂等账本读取失败', 500, { cause: error })
  }
  if (value === undefined || value === null) return null
  if (!isObject(value) || value.key !== key || typeof value.state !== 'string' || !value.state) {
    throw fail('LEDGER_INVALID', '幂等账本记录格式无效', 500)
  }
  return value
}

async function putLedgerRecord(ledger, record, patch) {
  const next = { ...record, ...patch, updatedAt: nowIso() }
  try {
    await ledger.set(next.key, next)
  } catch (error) {
    throw fail('LEDGER_WRITE_FAILED', '幂等账本写入失败', 500, {
      conversationId: next.conversationId ?? null,
      cause: error,
    })
  }
  return next
}

function baseLedgerRecord(context, attempt, overrides = {}) {
  const stamp = nowIso()
  return {
    schema: LEDGER_SCHEMA,
    key: context.key,
    policyId: context.policy.policyId,
    workId: context.policy.workId,
    targetCharacterId: context.characterId,
    sourceCharacterId: context.source.sourceCharacterId,
    sourceConversationId: context.source.sourceConversationId,
    sourceArchiveSha256: context.source.sourceArchiveSha256,
    state: 'importing',
    conversationId: null,
    requestId: context.requestId,
    attempt,
    createdAt: stamp,
    updatedAt: stamp,
    lastCode: null,
    lastMessage: null,
    receipt: null,
    ...overrides,
  }
}

function bindRequestId(requestId, key) {
  if (!requestId) return
  const existing = REQUEST_INDEX.get(requestId)
  if (existing && existing !== key) {
    throw fail('REQUEST_ID_CONFLICT', '请求编号已被另一组来源/目标使用', 409)
  }
  if (!existing && REQUEST_INDEX.size >= 10000) {
    const oldest = REQUEST_INDEX.keys().next().value
    if (oldest !== undefined) REQUEST_INDEX.delete(oldest)
  }
  REQUEST_INDEX.set(requestId, key)
}

function lockKeysFor(policy, targetCharacterId, sourceArchiveSha256) {
  return [
    [policy.workId, 'target', targetCharacterId].join('\u0000'),
    [policy.workId, 'source', sourceArchiveSha256].join('\u0000'),
  ].sort()
}

async function withOperationLocks(keys, metadata, operation) {
  const acquired = []
  try {
    for (const key of keys) {
      if (ACTIVE_LOCKS.has(key)) {
        throw fail('IMPORT_BUSY', '同一受信作品的目标或来源已有导入重绑请求在执行', 409, {
          lockScope: key.includes('\u0000target\u0000') ? 'target' : 'source',
          requestId: metadata.requestId ?? null,
          retryAllowed: false,
        })
      }
      ACTIVE_LOCKS.set(key, { ...metadata, acquiredAt: nowIso() })
      acquired.push(key)
    }
    return await operation()
  } finally {
    for (const key of acquired) ACTIVE_LOCKS.delete(key)
  }
}

/* ------------------------------------------------------------------ */
/* 宿主调用                                                           */
/* ------------------------------------------------------------------ */

function conversationMap(value, phase) {
  const items = Array.isArray(value) ? value : (isObject(value) && Array.isArray(value.items) ? value.items : null)
  if (!items) throw fail('HOST_RESPONSE_INVALID', phase + '返回的会话目录格式无效', 502)
  const map = new Map()
  for (const item of items) {
    if (!isObject(item)) throw fail('HOST_RESPONSE_INVALID', phase + '返回了无效会话条目', 502)
    const id = readId(item.id, phase + '会话编号', 'HOST_RESPONSE_INVALID', 502)
    if (map.has(id)) throw fail('HOST_RESPONSE_INVALID', phase + '返回了重复会话编号', 502)
    map.set(id, item)
  }
  return map
}

async function listConversations(conversations, signal) {
  if (typeof conversations?.list !== 'function') {
    throw fail('HOST_UNAVAILABLE', '宿主未提供 eleckoiConversationsApi.list()', 503)
  }
  throwIfAborted(signal)
  let value
  try {
    value = await conversations.list(signal)
  } catch (error) {
    if (signal?.aborted) throw fail('ABORTED', '读取会话目录已取消', 408)
    throw fail('CONVERSATION_LIST_FAILED', '无法读取宿主会话目录', 502, { cause: error })
  }
  throwIfAborted(signal)
  return conversationMap(value, '宿主')
}

/*
 * 0.3.7 的 ConversationDetailsMetadata 只有 metadata.characterId 是有效归属字段；
 * ConversationRecord 本身没有 characterId。这里按审核 P1 收敛，不再探测无效字段。
 */
async function readTargetDetails(conversations, conversationId, characterId) {
  if (typeof conversations?.details !== 'function') {
    throw fail('HOST_UNAVAILABLE', '宿主未提供 eleckoiConversationsApi.details()', 503)
  }
  let details
  try {
    details = await conversations.details(conversationId, undefined, 1)
  } catch (error) {
    throw fail('TARGET_DETAILS_FAILED', '无法读取目标会话详情', 502, {
      conversationId,
      cause: error,
    })
  }
  if (!isObject(details) || !isObject(details.conversation)
      || details.conversation.id !== conversationId) {
    throw fail('TARGET_IDENTITY_MISMATCH', '目标会话身份不一致', 409, { conversationId })
  }
  const ownerRaw = details.metadata?.characterId
  if (ownerRaw === undefined || ownerRaw === null || ownerRaw === '') {
    throw fail('TARGET_OWNERSHIP_UNKNOWN', '无法确认目标角色归属', 409, { conversationId })
  }
  const owner = readId(ownerRaw, '目标角色编号', 'HOST_RESPONSE_INVALID', 502)
  if (owner !== characterId) {
    throw fail('TARGET_OWNERSHIP_MISMATCH', '目标会话不属于指定角色', 403, {
      conversationId,
      characterId,
    })
  }
  const runtimeSessionId = readId(
    details.runtimeSessionId,
    '目标 Runtime Session 编号',
    'HOST_RESPONSE_INVALID',
    502,
  )
  return { runtimeSessionId }
}

function assertSummaryOwner(summary, conversationId, characterId) {
  const ownerRaw = summary?.metadata?.characterId
  if (ownerRaw === undefined || ownerRaw === null || ownerRaw === '') {
    throw fail('TARGET_OWNERSHIP_UNKNOWN', '会话目录无法确认目标角色归属', 409, { conversationId })
  }
  const owner = readId(ownerRaw, '目录目标角色编号', 'HOST_RESPONSE_INVALID', 502)
  if (owner !== characterId) {
    throw fail('TARGET_OWNERSHIP_MISMATCH', '会话目录中的目标归属与指定角色不一致', 403, {
      conversationId,
      characterId,
    })
  }
}

async function readTargetState(authorVariables, conversationId) {
  if (typeof authorVariables?.getState !== 'function') {
    throw fail('HOST_UNAVAILABLE', '宿主未提供 eleckoiAuthorVariablesApi.getState()', 503)
  }
  let raw
  try {
    raw = await authorVariables.getState(conversationId)
  } catch (error) {
    throw fail('TARGET_STATE_READ_FAILED', '无法读取目标当前变量', 502, {
      conversationId,
      cause: error,
    })
  }
  return parseObjectJson(raw, '目标当前变量', 'HOST_RESPONSE_INVALID', 502)
}

/* ------------------------------------------------------------------ */
/* 请求准备与受信校验                                                 */
/* ------------------------------------------------------------------ */

function requireExpectedSource(input) {
  const expectedSourceCharacterId = readId(
    input.expectedSourceCharacterId,
    '期望源角色编号',
    'TRUST_SOURCE_REQUIRED',
    400,
  )
  const expectedSourceConversationId = readId(
    input.expectedSourceConversationId,
    '期望源会话编号',
    'TRUST_SOURCE_REQUIRED',
    400,
  )
  const expectedSourceArchiveSha256 = readId(
    input.expectedSourceArchiveSha256,
    '期望源归档 SHA-256',
    'TRUST_SOURCE_REQUIRED',
    400,
  )
  return {
    expectedSourceCharacterId,
    expectedSourceConversationId,
    expectedSourceArchiveSha256,
  }
}

function prepareOperation(input, { requireConversation = false, requireImportArchive = true } = {}) {
  if (!isObject(input)) throw fail('INVALID_INPUT', '会话导入请求必须是对象', 400)
  checkSignal(input.signal)

  const conversations = input.conversations
  const authorVariables = input.authorVariables
  if (!isObject(conversations) || !isObject(authorVariables)) {
    throw fail('HOST_UNAVAILABLE', '宿主未提供会话导入或作者变量服务', 503)
  }
  if (typeof conversations.list !== 'function'
      || (requireImportArchive && typeof conversations.importArchive !== 'function')
      || typeof authorVariables.getState !== 'function'
      || typeof authorVariables.merge !== 'function') {
    throw fail('HOST_UNAVAILABLE', '宿主缺少会话导入或作者变量方法', 503)
  }

  const workId = readId(input.workId, '请求作品编号', 'TRUSTED_WORK_REQUIRED', 400)
  const characterId = readId(input.characterId, '目标角色编号')
  if (typeof input.archiveText !== 'string' || !input.archiveText) {
    throw fail('INVALID_INPUT', 'archiveText 必须是非空 JSON 文本', 400)
  }
  const maxArchiveBytes = assertMaxArchiveBytes(input.maxArchiveBytes ?? DEFAULT_MAX_ARCHIVE_BYTES)
  const expected = requireExpectedSource(input)

  const source = inspectSourceArchive(input.archiveText, { maxArchiveBytes, ...expected })

  let policy
  try {
    policy = input.trustedWork
    assertTrustedWorkPolicy(policy, { workId, source, targetCharacterId: characterId })
  } catch (error) {
    if (error instanceof TrustedWorkPolicyError) {
      throw fail(error.code, error.message, error.status)
    }
    throw error
  }

  const requestId = input.requestId === undefined || input.requestId === null
    ? null
    : readId(input.requestId, '请求编号')
  const ledger = resolveLedger(input.ledger)
  const key = ledgerKey(policy, characterId, source.sourceArchiveSha256)
  const conversationId = requireConversation
    ? readId(input.conversationId, '待续作目标会话编号')
    : null

  return {
    conversations,
    authorVariables,
    workId,
    characterId,
    archiveText: input.archiveText,
    signal: input.signal,
    policy,
    source,
    requestId,
    ledger,
    key,
    conversationId,
    allowUnrecordedTarget: input.allowUnrecordedTarget === true,
    maxArchiveBytes,
    sourceDetails: {
      sourceCharacterId: source.sourceCharacterId,
      sourceConversationId: source.sourceConversationId,
      sourceArchiveSha256: source.sourceArchiveSha256,
    },
    lockKeys: lockKeysFor(policy, characterId, source.sourceArchiveSha256),
  }
}

/* ------------------------------------------------------------------ */
/* 成功回执、账本状态与错误                                            */
/* ------------------------------------------------------------------ */

function buildReceipt(context, {
  conversationId,
  runtimeSessionId,
  freshImport,
  resumed,
  alreadyRebound,
  mergeCallUncertain,
  runtimeSessionChanged,
  warnings,
  detectedAfterFailedImport,
}) {
  return {
    ok: true,
    status: 'verified',
    policyId: context.policy.policyId,
    workId: context.policy.workId,
    characterId: context.characterId,
    sourceCharacterId: context.source.sourceCharacterId,
    sourceConversationId: context.source.sourceConversationId,
    conversationId,
    runtimeSessionId: runtimeSessionId ?? null,
    sourceArchiveSha256: context.source.sourceArchiveSha256,
    sourceCurrentStateSha256: context.source.sourceCurrentStateSha256,
    sourceCurrentIdentitySha256: context.source.sourceCurrentIdentitySha256,
    variableKey: G08_BINDING_KEY,
    rebound: true,
    targetWasAbsentBeforeImport: freshImport === true,
    targetOwnershipVerified: true,
    importedStateMatchedSource: alreadyRebound ? null : true,
    onlyVariableKeyChanged: true,
    resumed: resumed === true,
    alreadyRebound: alreadyRebound === true,
    mergeCallUncertain: mergeCallUncertain === true,
    runtimeSessionChanged: runtimeSessionChanged === true,
    detectedAfterFailedImport: detectedAfterFailedImport === true,
    idempotentReplay: false,
    duplicateSuppressed: false,
    retryAllowed: false,
    warnings: Array.isArray(warnings) ? [...new Set(warnings)] : [],
    requestId: context.requestId,
  }
}

function replayReceipt(record, requestId) {
  if (!isObject(record.receipt)) {
    throw fail('LEDGER_STATE_INVALID', '已成功账本记录缺少回执', 500)
  }
  return {
    ...record.receipt,
    ok: true,
    status: 'verified',
    idempotentReplay: true,
    duplicateSuppressed: true,
    originalRequestId: record.requestId ?? null,
    requestId: requestId ?? record.requestId ?? null,
  }
}

function terminalImportRecord(record, requestId) {
  if (record.state === 'verified') return replayReceipt(record, requestId)
  if (record.state === 'importing') {
    throw fail('IMPORT_BUSY', '该来源/目标已有导入请求处于进行中', 409, {
      ledgerState: record.state,
      requestId: record.requestId ?? null,
      retryAllowed: false,
    })
  }
  if (record.state === 'imported_pending_rebind') {
    throw fail('RESUME_REQUIRED', '该来源/目标已导入但尚未完成重绑；请使用续作入口', 409, {
      conversationId: record.conversationId ?? null,
      ledgerState: record.state,
      resumeAvailable: true,
      retryAllowed: false,
    })
  }
  if (record.state === 'needs_manual_review') {
    throw fail('MANUAL_REVIEW_REQUIRED', '该来源/目标上次失败后需要人工核对', 409, {
      conversationId: record.conversationId ?? null,
      ledgerState: record.state,
      manualReviewRequired: true,
      retryAllowed: false,
    })
  }
  if (record.state === 'import_failed') {
    throw fail('PREVIOUS_IMPORT_FAILED', '该来源/目标上次导入失败；禁止直接重试', 409, {
      ledgerState: record.state,
      manualReviewRequired: true,
      retryAllowed: false,
    })
  }
  if (record.state === 'import_failed_uncertain') {
    throw fail('PREVIOUS_IMPORT_UNCERTAIN', '该来源/目标上次导入结果不确定；禁止直接重试', 409, {
      ledgerState: record.state,
      manualReviewRequired: true,
      retryAllowed: false,
    })
  }
  throw fail('LEDGER_STATE_INVALID', '幂等账本状态无效', 500, { ledgerState: record.state })
}

function terminalResumeRecord(record, context) {
  if (!record) {
    if (!context.allowUnrecordedTarget) {
      throw fail('RESUME_RECORD_NOT_FOUND', '没有该来源/目标的幂等记录；如确需人工接管，必须显式允许未登记目标', 409, {
        retryAllowed: false,
      })
    }
    return null
  }
  if (record.state === 'verified') {
    if (record.conversationId && record.conversationId !== context.conversationId) {
      throw fail('RESUME_TARGET_MISMATCH', '账本记录的已完成目标与请求目标不一致', 409, {
        conversationId: context.conversationId,
        ledgerConversationId: record.conversationId,
        retryAllowed: false,
      })
    }
    return replayReceipt(record, context.requestId)
  }
  if (record.state === 'importing') {
    throw fail('IMPORT_BUSY', '该来源/目标仍有导入请求在进行中', 409, {
      ledgerState: record.state,
      retryAllowed: false,
    })
  }
  if (record.state === 'needs_manual_review') {
    throw fail('MANUAL_REVIEW_REQUIRED', '该来源/目标上次失败后需要人工核对', 409, {
      conversationId: record.conversationId ?? null,
      ledgerState: record.state,
      manualReviewRequired: true,
      retryAllowed: false,
    })
  }
  if (record.state === 'import_failed' || record.state === 'import_failed_uncertain') {
    if (!context.allowUnrecordedTarget) {
      throw fail('RESUME_RECORD_NOT_RESUMABLE', '该账本状态不可续作；如确需人工接管，必须显式允许未登记目标', 409, {
        ledgerState: record.state,
        retryAllowed: false,
      })
    }
    return null
  }
  if (record.state !== 'imported_pending_rebind') {
    throw fail('LEDGER_STATE_INVALID', '幂等账本状态不可续作', 500, { ledgerState: record.state })
  }
  if (record.conversationId && record.conversationId !== context.conversationId) {
    throw fail('RESUME_TARGET_MISMATCH', '账本记录的待续作目标与请求目标不一致', 409, {
      conversationId: context.conversationId,
      ledgerConversationId: record.conversationId,
      retryAllowed: false,
    })
  }
  return null
}

async function markFailure(ledger, record, state, error, extra = {}) {
  const conversationId = extra.conversationId
    ?? error.details?.conversationId
    ?? record?.conversationId
    ?? null
  if (record) {
    try {
      await putLedgerRecord(ledger, record, {
        state,
        conversationId,
        lastCode: error.code,
        lastMessage: error.message,
      })
    } catch {
      error.details = { ...(error.details || {}), ledgerWriteFailed: true }
    }
  }
  error.details = {
    ...(error.details || {}),
    ...extra,
    ledgerState: state,
    conversationId,
    retryAllowed: false,
  }
  throw error
}

function stateForPostImportCode(code) {
  switch (code) {
    case 'TARGET_DETAILS_FAILED':
    case 'TARGET_STATE_READ_FAILED':
    case 'ABORTED':
    case 'CONVERSATION_LIST_FAILED':
    case 'HOST_UNAVAILABLE':
    case 'MERGE_FAILED_UNCHANGED':
    case 'MERGE_UNCERTAIN_READBACK_FAILED':
    case 'READBACK_READ_FAILED':
      return 'imported_pending_rebind'
    default:
      return 'needs_manual_review'
  }
}

function withImportedContext(error, context) {
  if (error instanceof ConversationImportRebindError) {
    error.details = { ...context, ...(error.details || {}) }
    return error
  }
  return fail('POST_IMPORT_FAILED_OR_UNCERTAIN', '导入后处理失败或结果不确定；未自动回滚或重试', 502, context)
}

/* ------------------------------------------------------------------ */
/* 导入前探测：同目标角色下是否已有该来源的待重绑/已完成目标           */
/* ------------------------------------------------------------------ */

async function probeTargetEntries({ entries, authorVariables, characterId, source, signal }) {
  const candidates = []
  const warnings = []
  let inspected = 0
  for (const [id, summary] of entries) {
    if (id === source.sourceConversationId) continue
    const ownerRaw = summary?.metadata?.characterId
    if (ownerRaw !== undefined && ownerRaw !== null && ownerRaw !== '' && ownerRaw !== characterId) continue
    if (inspected >= MAX_PROBE_TARGETS) {
      warnings.push('EXISTING_TARGET_PROBE_TRUNCATED')
      break
    }
    inspected += 1
    throwIfAborted(signal)
    let state
    try {
      state = await readTargetState(authorVariables, id)
    } catch {
      continue
    }
    if (!Object.hasOwn(state, G08_BINDING_KEY) || typeof state[G08_BINDING_KEY] !== 'string') continue
    if (state[G08_BINDING_KEY] === source.sourceConversationId
        && isDeepStrictEqual(state, source.sourceState)) {
      candidates.push({ kind: 'pending', conversationId: id })
      continue
    }
    if (state[G08_BINDING_KEY] === id
        && isDeepStrictEqual(state, { ...source.sourceState, [G08_BINDING_KEY]: id })) {
      candidates.push({ kind: 'verified', conversationId: id })
    }
  }
  if (!candidates.length) return { kind: 'none', warnings }
  if (candidates.length === 1) return { ...candidates[0], warnings }
  return { kind: 'ambiguous', candidates, warnings }
}

async function probeExistingTargets({ conversations, authorVariables, before, characterId, source, signal }) {
  return probeTargetEntries({ entries: before, authorVariables, characterId, source, signal })
}

async function probeNewTargetsAfterFailure({ conversations, authorVariables, before, characterId, source }) {
  let after
  try {
    after = await listConversations(conversations, undefined)
  } catch (error) {
    return { kind: 'error', detail: error }
  }
  const entries = new Map()
  for (const [id, summary] of after) {
    if (before.has(id) || id === source.sourceConversationId) continue
    entries.set(id, summary)
  }
  try {
    return await probeTargetEntries({
      entries,
      authorVariables,
      characterId,
      source,
      signal: undefined,
    })
  } catch (error) {
    return { kind: 'error', detail: error }
  }
}

/* ------------------------------------------------------------------ */
/* 单键重绑与回读                                                     */
/* ------------------------------------------------------------------ */

function topLevelDiffCount(left, right) {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  let count = 0
  for (const key of keys) {
    if (!isDeepStrictEqual(left[key], right[key])) count += 1
  }
  return count
}

async function rebindTarget({ authorVariables, conversationId, sourceState, signal }) {
  const expectedAfter = { ...sourceState, [G08_BINDING_KEY]: conversationId }
  const warnings = []
  let mergeError = null
  let mergeResult = null

  try {
    const raw = await authorVariables.merge(
      conversationId,
      JSON.stringify({ [G08_BINDING_KEY]: conversationId }),
      signal,
    )
    try {
      mergeResult = parseObjectJson(raw, '单键重绑返回值', 'HOST_RESPONSE_INVALID', 502)
    } catch {
      warnings.push('MERGE_RESULT_UNREADABLE_BUT_READBACK_USED')
    }
  } catch (error) {
    mergeError = error
  }

  let targetAfter
  try {
    targetAfter = await readTargetState(authorVariables, conversationId)
  } catch (readError) {
    if (mergeError) {
      throw fail('MERGE_UNCERTAIN_READBACK_FAILED', '单键重绑结果不确定且无法回读；保留目标供续作或人工核对', 502, {
        conversationId,
        cause: { merge: mergeError, read: readError },
        resumeAvailable: true,
      })
    }
    throw fail('READBACK_READ_FAILED', '单键重绑后无法回读目标变量；保留目标供续作或人工核对', 502, {
      conversationId,
      cause: readError,
      resumeAvailable: true,
    })
  }

  if (isDeepStrictEqual(targetAfter, expectedAfter)) {
    if (mergeError) {
      warnings.push('MERGE_CALL_UNCERTAIN_BUT_READBACK_VERIFIED')
      if (signal?.aborted) warnings.push('ABORTED_DURING_MERGE_BUT_READBACK_VERIFIED')
    }
    if (mergeResult && !isDeepStrictEqual(mergeResult, expectedAfter)) {
      warnings.push('MERGE_RESULT_DIFFERS_BUT_READBACK_VERIFIED')
    }
    return {
      runtimeSessionId: null,
      expectedAfter,
      mergeCallUncertain: !!mergeError,
      warnings,
    }
  }

  const changedKeyCount = topLevelDiffCount(targetAfter, expectedAfter)
  if (mergeError) {
    if (isDeepStrictEqual(targetAfter, sourceState)) {
      throw fail('MERGE_FAILED_UNCHANGED', '单键重绑失败但目标变量未变；可人工/受控续作', 502, {
        conversationId,
        changedKeyCount: 0,
        resumeAvailable: true,
        cause: mergeError,
      })
    }
    throw fail('MERGE_PARTIAL_OR_SIDE_EFFECT', '单键重绑失败且目标变量已发生非预期变化；必须人工核对', 409, {
      conversationId,
      changedKeyCount,
      manualReviewRequired: true,
      cause: mergeError,
    })
  }

  throw fail('READBACK_MISMATCH', '单键重绑回读不是仅改一个键；必须人工核对', 409, {
    conversationId,
    changedKeyCount,
    bindingChanged: targetAfter[G08_BINDING_KEY] === conversationId,
    manualReviewRequired: true,
  })
}

async function verifyRuntimeAfterRebind({ conversations, characterId, conversationId, runtimeSessionId, warnings }) {
  let finalRuntimeSessionId = runtimeSessionId ?? null
  let runtimeSessionChanged = false
  try {
    const finalDetails = await readTargetDetails(conversations, conversationId, characterId)
    finalRuntimeSessionId = finalDetails.runtimeSessionId
    if (runtimeSessionId && finalRuntimeSessionId !== runtimeSessionId) {
      runtimeSessionChanged = true
      warnings.push('RUNTIME_SESSION_CHANGED_AFTER_VERIFIED_REBIND')
    }
  } catch {
    warnings.push('RUNTIME_SESSION_RECHECK_UNAVAILABLE')
  }
  return { runtimeSessionId: finalRuntimeSessionId, runtimeSessionChanged }
}

/* ------------------------------------------------------------------ */
/* 导入 + 重绑                                                        */
/* ------------------------------------------------------------------ */

export async function importConversationArchiveAndRebind(input) {
  const context = prepareOperation(input)
  return withOperationLocks(context.lockKeys, {
    requestId: context.requestId,
    targetCharacterId: context.characterId,
    sourceArchiveSha256: context.source.sourceArchiveSha256,
  }, async () => {
    let record = await readLedgerRecord(context.ledger, context.key)
    bindRequestId(context.requestId, context.key)
    if (record) {
      const replay = terminalImportRecord(record, context.requestId)
      if (replay) return replay
    }

    throwIfAborted(context.signal, context.sourceDetails)

    const before = await listConversations(context.conversations, context.signal)
    throwIfAborted(context.signal, context.sourceDetails)

    const probe = await probeExistingTargets({
      conversations: context.conversations,
      authorVariables: context.authorVariables,
      before,
      characterId: context.characterId,
      source: context.source,
      signal: context.signal,
    })

    if (probe.kind === 'ambiguous') {
      const attempt = (record?.attempt ?? 0) + 1
      record = await putLedgerRecord(
        context.ledger,
        record ?? baseLedgerRecord(context, attempt),
        {
          state: 'needs_manual_review',
          attempt,
          conversationId: probe.candidates[0]?.conversationId ?? null,
          requestId: context.requestId ?? record?.requestId ?? null,
          lastCode: 'DUPLICATE_TARGET_AMBIGUOUS',
          lastMessage: '同一来源在目标角色下存在多个已完成/待重绑候选',
        },
      )
      throw fail('DUPLICATE_TARGET_AMBIGUOUS', '同一来源在目标角色下存在多个已完成/待重绑候选；必须人工核对', 409, {
        ...context.sourceDetails,
        characterId: context.characterId,
        candidateConversationIds: probe.candidates.map(item => item.conversationId),
        ledgerState: record.state,
        manualReviewRequired: true,
        retryAllowed: false,
      })
    }

    if (probe.kind === 'pending') {
      const attempt = (record?.attempt ?? 0) + 1
      record = await putLedgerRecord(
        context.ledger,
        record ?? baseLedgerRecord(context, attempt),
        {
          state: 'imported_pending_rebind',
          attempt,
          conversationId: probe.conversationId,
          requestId: context.requestId ?? record?.requestId ?? null,
          lastCode: 'RESUME_REQUIRED',
          lastMessage: '目标角色下已存在该来源的待重绑目标',
        },
      )
      throw fail('RESUME_REQUIRED', '目标角色下已存在该来源的待重绑目标；禁止再次导入，请续作', 409, {
        ...context.sourceDetails,
        characterId: context.characterId,
        conversationId: probe.conversationId,
        detectedExistingTarget: true,
        resumeAvailable: true,
        ledgerState: record.state,
        retryAllowed: false,
      })
    }

    if (probe.kind === 'verified') {
      let runtimeSessionId = null
      const warnings = [...probe.warnings]
      try {
        runtimeSessionId = (await readTargetDetails(
          context.conversations,
          probe.conversationId,
          context.characterId,
        )).runtimeSessionId
      } catch {
        warnings.push('RUNTIME_SESSION_RECHECK_UNAVAILABLE')
      }
      const attempt = (record?.attempt ?? 0) + 1
      const receipt = buildReceipt(context, {
        conversationId: probe.conversationId,
        runtimeSessionId,
        freshImport: false,
        resumed: false,
        alreadyRebound: true,
        mergeCallUncertain: false,
        runtimeSessionChanged: false,
        warnings,
        detectedAfterFailedImport: false,
      })
      receipt.idempotentReplay = true
      receipt.duplicateSuppressed = true
      receipt.detectedExistingTarget = true
      record = await putLedgerRecord(
        context.ledger,
        record ?? baseLedgerRecord(context, attempt),
        {
          state: 'verified',
          attempt,
          conversationId: probe.conversationId,
          requestId: context.requestId ?? record?.requestId ?? null,
          lastCode: null,
          lastMessage: null,
          receipt,
        },
      )
      return receipt
    }

    const probeWarnings = [...(probe.warnings || [])]
    const attempt = (record?.attempt ?? 0) + 1
    record = await putLedgerRecord(
      context.ledger,
      record ?? baseLedgerRecord(context, attempt),
      {
        state: 'importing',
        attempt,
        conversationId: null,
        requestId: context.requestId ?? record?.requestId ?? null,
        lastCode: null,
        lastMessage: null,
        receipt: null,
      },
    )

    let importedId
    try {
      importedId = await context.conversations.importArchive(context.characterId, context.archiveText)
    } catch (error) {
      const detection = await probeNewTargetsAfterFailure({
        conversations: context.conversations,
        authorVariables: context.authorVariables,
        before,
        characterId: context.characterId,
        source: context.source,
      })
      if (detection.kind === 'pending') {
        record = await putLedgerRecord(context.ledger, record, {
          state: 'imported_pending_rebind',
          conversationId: detection.conversationId,
          lastCode: 'IMPORT_UNCERTAIN_TARGET_DETECTED',
          lastMessage: '原生导入报错，但目录中发现唯一匹配的待重绑目标',
        })
        throw fail('IMPORT_UNCERTAIN_TARGET_DETECTED', '原生导入报错，但目录中发现唯一匹配的新目标；未重绑，可续作', 409, {
          ...context.sourceDetails,
          characterId: context.characterId,
          conversationId: detection.conversationId,
          detectedAfterFailedImport: true,
          resumeAvailable: true,
          ledgerState: record.state,
          retryAllowed: false,
          cause: error,
        })
      }
      if (detection.kind === 'ambiguous') {
        record = await putLedgerRecord(context.ledger, record, {
          state: 'needs_manual_review',
          conversationId: detection.candidates[0]?.conversationId ?? null,
          lastCode: 'IMPORT_UNCERTAIN_AMBIGUOUS',
          lastMessage: '原生导入报错，且目录中出现多个匹配目标',
        })
        throw fail('IMPORT_UNCERTAIN_AMBIGUOUS', '原生导入报错，且目录中出现多个匹配目标；必须人工核对', 409, {
          ...context.sourceDetails,
          characterId: context.characterId,
          candidateConversationIds: detection.candidates.map(item => item.conversationId),
          ledgerState: record.state,
          manualReviewRequired: true,
          retryAllowed: false,
          cause: error,
        })
      }
      if (detection.kind === 'verified') {
        record = await putLedgerRecord(context.ledger, record, {
          state: 'needs_manual_review',
          conversationId: detection.conversationId,
          lastCode: 'IMPORT_ERROR_BUT_TARGET_ALREADY_VERIFIED',
          lastMessage: '原生导入报错，但目录中已有该来源的唯一已完成目标；需人工确认回执',
        })
        throw fail('IMPORT_ERROR_BUT_TARGET_ALREADY_VERIFIED', '原生导入报错，但目录中已有该来源的唯一已完成目标；未再次导入，请人工确认回执', 409, {
          ...context.sourceDetails,
          characterId: context.characterId,
          conversationId: detection.conversationId,
          detectedAfterFailedImport: true,
          manualReviewRequired: true,
          retryAllowed: false,
          cause: error,
        })
      }
      if (detection.kind === 'error') {
        record = await putLedgerRecord(context.ledger, record, {
          state: 'import_failed_uncertain',
          lastCode: 'IMPORT_FAILED_OR_UNCERTAIN',
          lastMessage: '原生导入失败且无法探测目标',
        })
        throw fail('IMPORT_FAILED_OR_UNCERTAIN', '原生会话导入失败或结果不确定，且无法探测目标；未执行重绑', 502, {
          ...context.sourceDetails,
          detection: 'unavailable',
          ledgerState: record.state,
          manualReviewRequired: true,
          retryAllowed: false,
          cause: error,
        })
      }
      record = await putLedgerRecord(context.ledger, record, {
        state: 'import_failed',
        lastCode: 'IMPORT_FAILED_NO_TARGET',
        lastMessage: '原生导入失败且目录中未发现新目标',
      })
      throw fail('IMPORT_FAILED_NO_TARGET', '原生会话导入失败，目录中未发现新目标；未执行重绑', 502, {
        ...context.sourceDetails,
        characterId: context.characterId,
        detectedAfterFailedImport: false,
        ledgerState: record.state,
        retryAllowed: false,
        cause: error,
      })
    }

    let conversationId
    try {
      conversationId = readId(
        importedId,
        'importArchive 返回的新会话编号',
        'IMPORT_RESULT_INVALID',
        502,
      )
    } catch (error) {
      await markFailure(context.ledger, record, 'needs_manual_review', error, {
        ...context.sourceDetails,
        characterId: context.characterId,
      })
    }

    record = await putLedgerRecord(context.ledger, record, {
      state: 'imported_pending_rebind',
      conversationId,
      lastCode: null,
      lastMessage: null,
    })
    const importedContext = {
      ...context.sourceDetails,
      characterId: context.characterId,
      conversationId,
    }

    try {
      if (conversationId === context.source.sourceConversationId || before.has(conversationId)) {
        await markFailure(
          context.ledger,
          record,
          'needs_manual_review',
          fail('TARGET_NOT_NEW', 'importArchive 返回的会话不是本次新建目标', 409, importedContext),
        )
      }
      if (context.signal?.aborted) {
        await markFailure(
          context.ledger,
          record,
          'imported_pending_rebind',
          fail('ABORTED', '会话已导入但操作已取消；未执行变量重绑', 408, {
            ...importedContext,
            resumeAvailable: true,
          }),
        )
      }

      let after
      try {
        after = await listConversations(context.conversations, context.signal)
      } catch (error) {
        await markFailure(context.ledger, record, 'imported_pending_rebind', error, importedContext)
      }
      if (!after.has(conversationId)) {
        await markFailure(
          context.ledger,
          record,
          'needs_manual_review',
          fail('TARGET_NOT_FOUND', '导入返回的新会话不在宿主目录中', 409, importedContext),
        )
      }
      try {
        assertSummaryOwner(after.get(conversationId), conversationId, context.characterId)
      } catch (error) {
        await markFailure(context.ledger, record, 'needs_manual_review', error, importedContext)
      }

      let targetDetails
      try {
        targetDetails = await readTargetDetails(context.conversations, conversationId, context.characterId)
      } catch (error) {
        await markFailure(context.ledger, record, 'imported_pending_rebind', error, importedContext)
      }

      let targetBefore
      try {
        targetBefore = await readTargetState(context.authorVariables, conversationId)
      } catch (error) {
        await markFailure(context.ledger, record, 'imported_pending_rebind', error, importedContext)
      }
      if (!isDeepStrictEqual(targetBefore, context.source.sourceState)) {
        await markFailure(
          context.ledger,
          record,
          'needs_manual_review',
          fail('TARGET_STATE_MISMATCH', '导入目标当前变量与源归档不一致；未执行重绑', 409, importedContext),
        )
      }
      if (context.signal?.aborted) {
        await markFailure(
          context.ledger,
          record,
          'imported_pending_rebind',
          fail('ABORTED', '变量重绑前操作已取消；目标保留，可续作', 408, {
            ...importedContext,
            resumeAvailable: true,
          }),
        )
      }

      let rebind
      try {
        rebind = await rebindTarget({
          authorVariables: context.authorVariables,
          conversationId,
          sourceState: context.source.sourceState,
          signal: context.signal,
        })
      } catch (error) {
        if (!(error instanceof ConversationImportRebindError)) {
          await markFailure(
            context.ledger,
            record,
            'needs_manual_review',
            fail('POST_IMPORT_FAILED_OR_UNCERTAIN', '重绑失败或结果不确定；未自动回滚或重试', 502, {
              ...importedContext,
              cause: error,
            }),
          )
        }
        await markFailure(
          context.ledger,
          record,
          stateForPostImportCode(error.code),
          error,
          importedContext,
        )
      }

      const warnings = [...probeWarnings, ...rebind.warnings]
      const runtime = await verifyRuntimeAfterRebind({
        conversations: context.conversations,
        characterId: context.characterId,
        conversationId,
        runtimeSessionId: targetDetails.runtimeSessionId,
        warnings,
      })
      const receipt = buildReceipt(context, {
        conversationId,
        runtimeSessionId: runtime.runtimeSessionId,
        freshImport: true,
        resumed: false,
        alreadyRebound: false,
        mergeCallUncertain: rebind.mergeCallUncertain,
        runtimeSessionChanged: runtime.runtimeSessionChanged,
        warnings,
        detectedAfterFailedImport: false,
      })
      record = await putLedgerRecord(context.ledger, record, {
        state: 'verified',
        conversationId,
        lastCode: null,
        lastMessage: null,
        receipt,
      })
      return receipt
    } catch (error) {
      throw withImportedContext(error, importedContext)
    }
  })
}

/* ------------------------------------------------------------------ */
/* 对已导入目标续作重绑（绝不调用 importArchive）                      */
/* ------------------------------------------------------------------ */

export async function resumeRebind(input) {
  const context = prepareOperation(input, {
    requireConversation: true,
    requireImportArchive: false,
  })
  if (context.conversationId === context.source.sourceConversationId) {
    throw fail('RESUME_TARGET_IS_SOURCE', '续作目标不能是源会话', 409, {
      ...context.sourceDetails,
      conversationId: context.conversationId,
      retryAllowed: false,
    })
  }

  return withOperationLocks(context.lockKeys, {
    requestId: context.requestId,
    targetCharacterId: context.characterId,
    sourceArchiveSha256: context.source.sourceArchiveSha256,
  }, async () => {
    const existing = await readLedgerRecord(context.ledger, context.key)
    bindRequestId(context.requestId, context.key)
    const replay = terminalResumeRecord(existing, context)
    if (replay) return replay

    throwIfAborted(context.signal, {
      ...context.sourceDetails,
      conversationId: context.conversationId,
    })

    const attempt = (existing?.attempt ?? 0) + 1
    let record = await putLedgerRecord(
      context.ledger,
      existing ?? baseLedgerRecord(context, attempt, {
        state: 'imported_pending_rebind',
        conversationId: context.conversationId,
      }),
      {
        state: 'imported_pending_rebind',
        attempt,
        conversationId: context.conversationId,
        requestId: context.requestId ?? existing?.requestId ?? null,
        lastCode: null,
        lastMessage: null,
      },
    )
    const resumeContext = {
      ...context.sourceDetails,
      characterId: context.characterId,
      conversationId: context.conversationId,
      resumed: true,
    }

    let after
    try {
      after = await listConversations(context.conversations, context.signal)
    } catch (error) {
      await markFailure(context.ledger, record, 'imported_pending_rebind', error, resumeContext)
    }
    if (!after.has(context.conversationId)) {
      await markFailure(
        context.ledger,
        record,
        'needs_manual_review',
        fail('TARGET_NOT_FOUND', '待续作目标不在宿主目录中', 409, resumeContext),
      )
    }
    try {
      assertSummaryOwner(after.get(context.conversationId), context.conversationId, context.characterId)
    } catch (error) {
      await markFailure(context.ledger, record, 'needs_manual_review', error, resumeContext)
    }

    let targetDetails
    try {
      targetDetails = await readTargetDetails(
        context.conversations,
        context.conversationId,
        context.characterId,
      )
    } catch (error) {
      await markFailure(context.ledger, record, 'imported_pending_rebind', error, resumeContext)
    }

    let targetState
    try {
      targetState = await readTargetState(context.authorVariables, context.conversationId)
    } catch (error) {
      await markFailure(context.ledger, record, 'imported_pending_rebind', error, resumeContext)
    }

    const expectedAfter = { ...context.source.sourceState, [G08_BINDING_KEY]: context.conversationId }
    if (isDeepStrictEqual(targetState, expectedAfter)) {
      const warnings = ['RESUME_TARGET_ALREADY_REBOUND']
      const runtime = await verifyRuntimeAfterRebind({
        conversations: context.conversations,
        characterId: context.characterId,
        conversationId: context.conversationId,
        runtimeSessionId: targetDetails.runtimeSessionId,
        warnings,
      })
      const receipt = buildReceipt(context, {
        conversationId: context.conversationId,
        runtimeSessionId: runtime.runtimeSessionId,
        freshImport: false,
        resumed: true,
        alreadyRebound: true,
        mergeCallUncertain: false,
        runtimeSessionChanged: runtime.runtimeSessionChanged,
        warnings,
        detectedAfterFailedImport: false,
      })
      record = await putLedgerRecord(context.ledger, record, {
        state: 'verified',
        conversationId: context.conversationId,
        lastCode: null,
        lastMessage: null,
        receipt,
      })
      return receipt
    }

    if (!isDeepStrictEqual(targetState, context.source.sourceState)) {
      await markFailure(
        context.ledger,
        record,
        'needs_manual_review',
        fail('TARGET_STATE_UNEXPECTED', '待续作目标变量既不是源状态，也不是已完成单键状态；必须人工核对', 409, {
          ...resumeContext,
          manualReviewRequired: true,
        }),
      )
    }

    if (context.signal?.aborted) {
      await markFailure(
        context.ledger,
        record,
        'imported_pending_rebind',
        fail('ABORTED', '变量重绑前操作已取消；目标保留，可续作', 408, {
          ...resumeContext,
          resumeAvailable: true,
        }),
      )
    }

    let rebind
    try {
      rebind = await rebindTarget({
        authorVariables: context.authorVariables,
        conversationId: context.conversationId,
        sourceState: context.source.sourceState,
        signal: context.signal,
      })
    } catch (error) {
      if (!(error instanceof ConversationImportRebindError)) {
        await markFailure(
          context.ledger,
          record,
          'needs_manual_review',
          fail('POST_IMPORT_FAILED_OR_UNCERTAIN', '续作重绑失败或结果不确定；未自动回滚或重试', 502, {
            ...resumeContext,
            cause: error,
          }),
        )
      }
      await markFailure(
        context.ledger,
        record,
        stateForPostImportCode(error.code),
        error,
        resumeContext,
      )
    }

    const warnings = [...rebind.warnings]
    const runtime = await verifyRuntimeAfterRebind({
      conversations: context.conversations,
      characterId: context.characterId,
      conversationId: context.conversationId,
      runtimeSessionId: targetDetails.runtimeSessionId,
      warnings,
    })
    const receipt = buildReceipt(context, {
      conversationId: context.conversationId,
      runtimeSessionId: runtime.runtimeSessionId,
      freshImport: false,
      resumed: true,
      alreadyRebound: false,
      mergeCallUncertain: rebind.mergeCallUncertain,
      runtimeSessionChanged: runtime.runtimeSessionChanged,
      warnings,
      detectedAfterFailedImport: false,
    })
    record = await putLedgerRecord(context.ledger, record, {
      state: 'verified',
      conversationId: context.conversationId,
      lastCode: null,
      lastMessage: null,
      receipt,
    })
    return receipt
  })
}

/* ------------------------------------------------------------------ */
/* 工厂                                                               */
/* ------------------------------------------------------------------ */

function pickDirectInput(input, extraKeys = []) {
  const keys = [
    'workId',
    'characterId',
    'archiveText',
    'expectedSourceCharacterId',
    'expectedSourceConversationId',
    'expectedSourceArchiveSha256',
    'requestId',
    'signal',
    ...extraKeys,
  ]
  const result = {}
  for (const key of keys) {
    if (input && Object.hasOwn(input, key)) result[key] = input[key]
  }
  return result
}

export function createConversationArchiveImport(options = {}) {
  if (!isObject(options)) throw fail('INVALID_INPUT', '会话导入器选项必须是对象', 400)
  const getConversations = options.getConversations
  const getAuthorVariables = options.getAuthorVariables
  if (typeof getConversations !== 'function' || typeof getAuthorVariables !== 'function') {
    throw fail('INVALID_INPUT', '会话导入器必须提供服务 getter', 400)
  }
  const maxArchiveBytes = assertMaxArchiveBytes(options.maxArchiveBytes ?? DEFAULT_MAX_ARCHIVE_BYTES)
  const ledger = resolveLedger(options.ledger)
  const getTrustedWork = typeof options.getTrustedWork === 'function'
    ? options.getTrustedWork
    : () => options.trustedWork ?? null

  function currentTrustedWork() {
    const value = getTrustedWork()
    return isTrustedWorkPolicy(value) ? value : null
  }

  function capability() {
    const conversations = getConversations()
    const authorVariables = getAuthorVariables()
    const trustedWork = currentTrustedWork()
    const servicesAvailable = typeof conversations?.list === 'function'
      && typeof conversations?.details === 'function'
      && typeof conversations?.importArchive === 'function'
      && typeof authorVariables?.getState === 'function'
      && typeof authorVariables?.merge === 'function'
    const resumeServicesAvailable = typeof conversations?.list === 'function'
      && typeof conversations?.details === 'function'
      && typeof authorVariables?.getState === 'function'
      && typeof authorVariables?.merge === 'function'
    const policyValid = !!trustedWork
    const available = servicesAvailable && policyValid
    const resumeAvailable = resumeServicesAvailable && policyValid
    let reason = ''
    if (!policyValid) reason = '未配置有效的受信作品策略'
    else if (!servicesAvailable) reason = '宿主会话导入或作者变量服务尚未就绪'
    return {
      supported: available,
      resumeSupported: resumeAvailable,
      surface: 'plugin-service',
      nativeUiIntercept: false,
      pageIframe: false,
      variableKey: G08_BINDING_KEY,
      writesCurrentVariableKeyOnly: true,
      maxArchiveBytes,
      trustedWorkId: policyValid ? trustedWork.workId : null,
      policyId: policyValid ? trustedWork.policyId : null,
      sourceCharacterId: policyValid ? trustedWork.sourceCharacterIds[0] ?? null : null,
      sourceConversationId: policyValid ? trustedWork.sourceConversationIds[0] ?? null : null,
      sourceArchiveSha256: policyValid ? trustedWork.sourceArchiveSha256[0] ?? null : null,
      trustedTargetCount: policyValid ? trustedWork.targetCharacterIds.length : 0,
      concurrency: 'process-level-keyed-lock',
      idempotency: 'source-hash+target-character-ledger',
      reason,
    }
  }

  async function importArchive(input = {}) {
    const trustedWork = currentTrustedWork()
    if (!trustedWork) {
      throw fail('TRUST_POLICY_INVALID', '未配置有效的受信作品策略', 503)
    }
    const conversations = getConversations()
    const authorVariables = getAuthorVariables()
    const current = capability()
    if (!current.supported) throw fail('HOST_UNAVAILABLE', current.reason, 503)
    return importConversationArchiveAndRebind({
      ...pickDirectInput(input),
      conversations,
      authorVariables,
      trustedWork,
      maxArchiveBytes,
      ledger,
    })
  }

  async function resume(input = {}) {
    const trustedWork = currentTrustedWork()
    if (!trustedWork) {
      throw fail('TRUST_POLICY_INVALID', '未配置有效的受信作品策略', 503)
    }
    const conversations = getConversations()
    const authorVariables = getAuthorVariables()
    const current = capability()
    if (!current.resumeSupported) {
      throw fail('HOST_UNAVAILABLE', current.reason || '宿主会话或作者变量服务尚未就绪', 503)
    }
    return resumeRebind({
      ...pickDirectInput(input, ['conversationId', 'allowUnrecordedTarget']),
      conversations,
      authorVariables,
      trustedWork,
      maxArchiveBytes,
      ledger,
    })
  }

  async function ledgerSnapshot() {
    if (typeof ledger.entries !== 'function') return null
    const entries = await ledger.entries()
    return entries.map(({ key, ...rest }) => rest)
  }

  return { capability, importArchive, resumeRebind: resume, ledgerSnapshot }
}

/* ------------------------------------------------------------------ */
/* HTTP 路由（供 asset-bridge 在受信 localhost + Bearer 边界内调用）   */
/* ------------------------------------------------------------------ */

function pathnameOf(url) {
  if (typeof url !== 'string') return ''
  const index = url.indexOf('?')
  return index === -1 ? url : url.slice(0, index)
}

async function readJsonBody(request, bodyLimit) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > bodyLimit) throw fail('REQUEST_TOO_LARGE', '会话导入请求超过大小上限', 413)
    chunks.push(chunk)
  }
  return parseObjectJson(
    Buffer.concat(chunks).toString('utf8'),
    '会话导入请求',
    'INVALID_INPUT',
    400,
  )
}

function computeBodyLimit(maxArchiveBytes) {
  const doubled = maxArchiveBytes * 2 + 1024 * 1024
  return Math.min(Math.max(doubled, maxArchiveBytes + 1024 * 1024), MAX_ARCHIVE_BYTES_LIMIT)
}

const RETRY_AFTER_FIX_CODES = new Set([
  'INVALID_INPUT',
  'TRUST_POLICY_INVALID',
  'TRUSTED_WORK_REQUIRED',
  'UNTRUSTED_WORK',
  'UNTRUSTED_SOURCE',
  'UNTRUSTED_TARGET',
  'TRUST_SOURCE_REQUIRED',
  'SOURCE_IDENTITY_MISMATCH',
  'SOURCE_STATE_AMBIGUOUS',
  'SOURCE_BINDING_MISMATCH',
  'SOURCE_ARCHIVE_HASH_MISMATCH',
  'INVALID_ARCHIVE',
  'UNSUPPORTED_ARCHIVE',
  'ARCHIVE_TOO_LARGE',
  'HOST_UNAVAILABLE',
])

function publicErrorPayload(error) {
  const known = error instanceof ConversationImportRebindError
  const details = known ? (error.details || {}) : {}
  const code = known ? error.code : 'INTERNAL_ERROR'
  const hasLedgerState = typeof details.ledgerState === 'string'
  const payload = {
    ok: false,
    code,
    error: known ? error.message : '会话导入重绑失败或结果不确定',
    retryAllowed: !hasLedgerState && RETRY_AFTER_FIX_CODES.has(code),
  }
  for (const key of [
    'conversationId',
    'workId',
    'policyId',
    'sourceConversationId',
    'sourceArchiveSha256',
    'ledgerState',
    'resumeAvailable',
    'manualReviewRequired',
    'changedKeyCount',
    'bindingChanged',
    'detectedAfterFailedImport',
    'detectedExistingTarget',
    'candidateConversationIds',
    'requestId',
    'lockScope',
  ]) {
    if (details[key] !== undefined) payload[key] = details[key]
  }
  if (details.ledgerWriteFailed === true) payload.ledgerWriteFailed = true
  return payload
}

function pickRouteInput(input, operation) {
  const keys = [
    'workId',
    'characterId',
    'archiveText',
    'expectedSourceCharacterId',
    'expectedSourceConversationId',
    'expectedSourceArchiveSha256',
    'requestId',
  ]
  if (operation === 'resume') keys.push('conversationId')
  const result = {}
  for (const key of keys) {
    if (input && Object.hasOwn(input, key)) result[key] = input[key]
  }
  return result
}

export function createConversationArchiveImportRoutes(options = {}) {
  if (!isObject(options)) throw fail('INVALID_INPUT', '会话导入路由选项必须是对象', 400)
  const importer = createConversationArchiveImport(options)
  const maxArchiveBytes = assertMaxArchiveBytes(options.maxArchiveBytes ?? DEFAULT_MAX_ARCHIVE_BYTES)
  const bodyLimit = computeBodyLimit(maxArchiveBytes)

  function matches(url) {
    return ROUTE_PATHS.has(pathnameOf(url))
  }

  function statusPayload() {
    return { ok: true, ...importer.capability() }
  }

  function sendError(error, send) {
    const known = error instanceof ConversationImportRebindError
    return send(known ? error.status : 500, publicErrorPayload(error))
  }

  async function handleParsed(url, input, send) {
    const path = pathnameOf(url)
    if (path === STATUS_PATH) return send(200, statusPayload())
    if (path === IMPORT_PATH) {
      try {
        return send(200, { ...await importer.importArchive(pickRouteInput(input, 'import')) })
      } catch (error) {
        return sendError(error, send)
      }
    }
    if (path === RESUME_PATH) {
      try {
        return send(200, { ...await importer.resumeRebind(pickRouteInput(input, 'resume')) })
      } catch (error) {
        return sendError(error, send)
      }
    }
    return send(404, { ok: false, code: 'NOT_FOUND', error: '未知会话导入路由' })
  }

  async function handle(request, response, send) {
    const path = pathnameOf(request.url)
    if (path === STATUS_PATH) return send(200, statusPayload())
    if (!ROUTE_PATHS.has(path)) {
      return send(404, { ok: false, code: 'NOT_FOUND', error: '未知会话导入路由' })
    }
    if (request.method !== 'POST') {
      return send(405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '仅接受 POST' })
    }
    let input
    try {
      input = await readJsonBody(request, bodyLimit)
    } catch (error) {
      return sendError(error, send)
    }
    return handleParsed(path, input, send)
  }

  async function handleInput(input, send, operation = 'import') {
    if (operation === 'resume') return handleParsed(RESUME_PATH, input, send)
    return handleParsed(IMPORT_PATH, input, send)
  }

  return {
    matches,
    handle,
    handleParsed,
    handleInput,
    capability: importer.capability,
    paths: [...ROUTE_PATHS],
  }
}
