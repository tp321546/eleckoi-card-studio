/*
 * 受信作品策略：只由后台受信调用方在启动时构造，不从 HTTP 请求体接收。
 *
 * 宿主 CharacterRecord 没有作品字段（0.3.7 _api客户端.js:22539 只列
 * id/name/avatar/group/persona 等），所以模块无法仅凭 characterId 推导作品。
 * 这里采用显式白名单：作品编号 + 允许的源角色/源会话/源归档哈希 + 允许的
 * 目标角色。目标角色必须由受信调用方在核对卡作品身份后再登记。
 */

export const TRUSTED_WORK_SCHEMA = 'eleckoi.conversation-import.trusted-work.v1'

export class TrustedWorkPolicyError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'TrustedWorkPolicyError'
    this.code = code
    this.status = status
  }
}

function invalid(message) {
  throw new TrustedWorkPolicyError('TRUST_POLICY_INVALID', message, 500)
}

function readText(value, label, code = 'TRUST_POLICY_INVALID') {
  if (typeof value !== 'string' || !value || value.length > 200
      || value.trim() !== value || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new TrustedWorkPolicyError(code, label + '无效', code === 'TRUST_POLICY_INVALID' ? 500 : 400)
  }
  return value
}

function readSha256(value, label) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/u.test(value)) {
    invalid(label + '必须是 64 位小写十六进制 SHA-256')
  }
  return value
}

function textList(value, singular, label) {
  const raw = value === undefined ? singular : value
  if (raw === undefined || raw === null) invalid(label + '不能为空')
  const list = Array.isArray(raw) ? raw : [raw]
  if (!list.length) invalid(label + '不能为空')
  const seen = new Set()
  for (const item of list) {
    const text = readText(item, label)
    seen.add(text)
  }
  return Object.freeze([...seen].sort())
}

function shaList(value, singular, label) {
  const raw = value === undefined ? singular : value
  if (raw === undefined || raw === null) invalid(label + '不能为空')
  const list = Array.isArray(raw) ? raw : [raw]
  if (!list.length) invalid(label + '不能为空')
  const seen = new Set()
  for (const item of list) seen.add(readSha256(item, label))
  return Object.freeze([...seen].sort())
}

export function createTrustedWorkPolicy(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    invalid('受信作品策略必须是对象')
  }
  const workId = readText(input.workId, '受信作品编号')
  const policyId = input.policyId === undefined
    ? workId
    : readText(input.policyId, '受信策略编号')
  const sourceCharacterIds = textList(input.sourceCharacterIds, input.sourceCharacterId, '受信源角色编号')
  const sourceConversationIds = textList(input.sourceConversationIds, input.sourceConversationId, '受信源会话编号')
  const sourceArchiveSha256 = shaList(input.sourceArchiveSha256, input.sourceArchiveSha256, '受信源归档 SHA-256')
  const targetCharacterIds = textList(input.targetCharacterIds, input.targetCharacterId, '受信目标角色编号')
  if (targetCharacterIds.some(id => sourceCharacterIds.includes(id))) {
    invalid('受信目标角色不能同时是源角色')
  }
  return Object.freeze({
    schema: TRUSTED_WORK_SCHEMA,
    policyId,
    workId,
    sourceCharacterIds,
    sourceConversationIds,
    sourceArchiveSha256,
    targetCharacterIds,
  })
}

export function isTrustedWorkPolicy(value) {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
    if (value.schema !== TRUSTED_WORK_SCHEMA) return false
    readText(value.policyId, '受信策略编号')
    readText(value.workId, '受信作品编号')
    if (!Array.isArray(value.sourceCharacterIds) || !value.sourceCharacterIds.length) return false
    if (!Array.isArray(value.sourceConversationIds) || !value.sourceConversationIds.length) return false
    if (!Array.isArray(value.sourceArchiveSha256) || !value.sourceArchiveSha256.length) return false
    if (!Array.isArray(value.targetCharacterIds) || !value.targetCharacterIds.length) return false
    for (const id of value.sourceCharacterIds) readText(id, '受信源角色编号')
    for (const id of value.sourceConversationIds) readText(id, '受信源会话编号')
    for (const hash of value.sourceArchiveSha256) readSha256(hash, '受信源归档 SHA-256')
    for (const id of value.targetCharacterIds) readText(id, '受信目标角色编号')
    return true
  } catch {
    return false
  }
}

/*
 * 三类授信同时成立才允许进入导入或续作：
 * 1. 请求声明的作品编号与受信策略一致；
 * 2. 源归档解析出的角色/会话/归档哈希都在受信白名单；
 * 3. 目标角色在受信目标白名单（由调用方核对卡作品身份后登记）。
 */
export function assertTrustedWorkPolicy(policy, context) {
  if (!isTrustedWorkPolicy(policy)) {
    throw new TrustedWorkPolicyError('TRUST_POLICY_INVALID', '受信作品策略缺失或格式无效', 500)
  }
  if (context === null || typeof context !== 'object' || Array.isArray(context)) {
    throw new TrustedWorkPolicyError('INVALID_INPUT', '受信上下文必须是对象', 400)
  }
  const workId = readText(context.workId, '请求作品编号', 'TRUSTED_WORK_REQUIRED')
  if (workId !== policy.workId) {
    throw new TrustedWorkPolicyError('UNTRUSTED_WORK', '请求作品编号不在受信白名单', 403)
  }
  const source = context.source
  if (source === null || typeof source !== 'object' || Array.isArray(source)) {
    throw new TrustedWorkPolicyError('INVALID_INPUT', '源归档身份缺失', 400)
  }
  if (!policy.sourceCharacterIds.includes(source.sourceCharacterId)
      || !policy.sourceConversationIds.includes(source.sourceConversationId)
      || !policy.sourceArchiveSha256.includes(source.sourceArchiveSha256)) {
    throw new TrustedWorkPolicyError(
      'UNTRUSTED_SOURCE',
      '源角色、源会话或源归档哈希不在受信白名单',
      403,
    )
  }
  if (policy.targetCharacterIds.some(id => policy.sourceCharacterIds.includes(id))) {
    throw new TrustedWorkPolicyError('TRUST_POLICY_INVALID', '受信策略不能把源角色同时登记为目标角色', 500)
  }
  const targetCharacterId = readText(context.targetCharacterId, '目标角色编号', 'INVALID_INPUT')
  if (!policy.targetCharacterIds.includes(targetCharacterId)) {
    throw new TrustedWorkPolicyError('UNTRUSTED_TARGET', '目标角色不在受信作品/角色白名单', 403)
  }
}
