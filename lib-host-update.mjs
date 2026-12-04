import { createHash } from 'node:crypto'

export function 计划角色配置更新(baseline, desired, actual, supported, overrides = {}) {
  const changes = [], preserved = [], confirmed = [], conflicts = [], unavailable = []
  const decisions = {changes,preserved,confirmed,conflicts,unavailable}
  for (const section of Object.keys(desired)) {
    if (Object.hasOwn(overrides,section)) {
      if (overrides[section]) decisions[overrides[section]].push(section)
      continue
    }
    const before = baseline?.[section], next = desired[section], current = actual?.[section]
    if (!before || !current) { unavailable.push(section); continue }
    if (next === before) {
      if (current !== before) preserved.push(section)
    } else if (next === current) confirmed.push(section)
    else if (current !== before) conflicts.push(section)
    else if (!supported.includes(section)) unavailable.push(section)
    else changes.push(section)
  }
  return { changes, preserved, confirmed, conflicts, unavailable,
    canApply: !conflicts.length && !unavailable.length && !!(changes.length || confirmed.length) }
}

export function 角色更新确认码({ project, operationId, characterId, sourceVersion, before, desired, current }) {
  return createHash('sha256').update(JSON.stringify([project, operationId, characterId, sourceVersion, before, desired, current])).digest('hex')
}
