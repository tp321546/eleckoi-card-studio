import { createTrustedWorkPolicy } from './trusted-work.mjs'
import {
  G08_SOURCE_ARCHIVE_SHA256,
  G08_SOURCE_CHARACTER_ID,
  G08_SOURCE_CONVERSATION_ID,
  G08_WORK_ID,
} from './g08-constants.mjs'

/*
 * G08 只允许 00176 同作品路径：源角色/源会话/源归档哈希固定，
 * 目标角色必须由验收调用方在核对卡作品编号后显式登记。
 * 本函数不会从卡记录猜测作品，因为宿主 CharacterRecord 没有作品字段。
 */
export function createG08TrustProfile(input = {}) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('G08 受信配置必须是对象')
  }
  const targetCharacterIds = input.targetCharacterIds ?? input.targetCharacterId
  return createTrustedWorkPolicy({
    policyId: input.policyId ?? 'g08-pokemon-00176',
    workId: G08_WORK_ID,
    sourceCharacterIds: [G08_SOURCE_CHARACTER_ID],
    sourceConversationIds: [G08_SOURCE_CONVERSATION_ID],
    sourceArchiveSha256: [G08_SOURCE_ARCHIVE_SHA256],
    targetCharacterIds,
  })
}
