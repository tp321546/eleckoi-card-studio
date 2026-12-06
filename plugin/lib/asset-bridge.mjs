import { createServer } from 'node:http'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { lstat, open, unlink } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { 可更新原生前端, 更新原生前端 } from './native-frontends.mjs'
import { 可更新原生配置, 更新原生配置 } from './native-config.mjs'
import { 可更新原生素材, 更新原生素材 } from './native-assets.mjs'
import { 头像槽引用, 更新原生头像 } from './native-portraits.mjs'

/* 支持大型多立绘/多音频 Galgame 卡（如晴窗广播部 ~300 MB）：单包上限放宽至 512 MB */
const maxArchiveBytes = 512 * 1024 * 1024
const maxBase64BodyBytes = Math.ceil(maxArchiveBytes / 3) * 4 + 8 * 1024 * 1024
const bridgeTempPrefix = 'eleckoi-bridge-'
const readbackTempLifetimeMs = 10 * 60 * 1000
const directoryWaitMs = 5000
const nativeMutations = new Set([
  '/native-update-frontend', '/native-update-config', '/native-update-assets',
  '/native-update-profile', '/native-import',
])

function importTempPath(p) {
  if (!p.trim()) return null
  const root = resolve(tmpdir())
  const full = resolve(p)
  const norm = s => (process.platform === 'win32' ? s.toLowerCase() : s)
  if (norm(dirname(full)) !== norm(root) ||
      !/^eleckoi-bridge-imp-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.zip$/i.test(basename(full))) return null
  return full
}

async function findCharacter(characters, characterId) {
  let timer
  try {
    const listing = Promise.resolve().then(() => characters.list?.())
    const deadline = new Promise(resolve => { timer = setTimeout(resolve, directoryWaitMs) })
    const collection = await Promise.race([listing, deadline])
    return collection?.items?.find(item => item.id === characterId)
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

function supportsNativeImport(characters, product) {
  const productData = product || characters?.productData
  const hasPrepare = typeof productData?.prepareCharacterImports === 'function'
    || typeof characters?.prepareImport === 'function'
  return hasPrepare && ['commitImport', 'discardImport', 'list'].every(
    name => typeof characters?.[name] === 'function',
  )
}

const profileKeys = {
  name:'name', author_name:'authorName', frontend_beauty_enabled:'frontendBeautyEnabled',
  profile_age:'profileAge', profile_sex:'profileSex', profile_height:'profileHeight',
  profile_birthday:'profileBirthday', profile_like:'profileLike', image_prompt:'image_prompt',
}

async function updateNativeProfile(characters, input) {
  const { characterId, expected, desired } = input ?? {}
  if (typeof characters?.update !== 'function' || typeof characters?.list !== 'function') {
    return { status:'unavailable', error:'当前宿主未提供角色资料更新接口' }
  }
  if (typeof characterId !== 'string' || !/^[\w-]{1,200}$/u.test(characterId)) {
    return { status:'rejected', error:'角色编号无效' }
  }
  const keys = Object.keys(profileKeys)
  if (!keys.every(key => {
    const type = key === 'frontend_beauty_enabled' ? 'boolean' : 'string'
    return typeof expected?.[key] === type && typeof desired?.[key] === type
  })) return { status:'rejected', error:'角色资料格式无效' }
  const collection = await characters.list()
  const current = collection?.items?.find(item => item.id === characterId)
  if (!current) return { status:'conflict', error:'找不到工程绑定的原角色' }
  const state = key => {
    if (key === 'image_prompt') return String(current.persona?.image_prompt ?? '')
    if (key === 'frontend_beauty_enabled') return current.frontendBeautyEnabled === true || current.frontendBeautyEnabled === 1
    return String(current[profileKeys[key]] ?? '')
  }
  if (keys.every(key => state(key) === desired[key])) return { status:'applied', characterId }
  if (!keys.every(key => state(key) === expected[key])) return { status:'conflict', error:'宿主角色资料已变化，请重新预览' }
  const next = { ...current, persona:{ ...current.persona } }
  for (const key of keys) {
    if (state(key) === desired[key]) continue
    if (key === 'image_prompt') next.persona.image_prompt = desired[key]
    else next[profileKeys[key]] = desired[key]
    if (key === 'name') next.persona.assistant_name = desired.name
  }
  const updated = await characters.update(next)
  if (!updated?.items?.some(item => item.id === characterId)) {
    return { status:'uncertain', characterId, error:'宿主更新未返回原角色，请先核对' }
  }
  return { status:'applied', characterId }
}

async function importNativeArchive(characters, input, product, connected) {
  const rejected = error => ({ status: 'rejected', error })
  if (!supportsNativeImport(characters, product)) return rejected('当前宿主未提供完整的角色卡导入接口')
  const { displayName, base64, zipPath } = input ?? {}
  if (typeof displayName !== 'string' || displayName.length > 240 || !/^[^\\/\u0000-\u001f]+\.zip$/iu.test(displayName)) {
    return rejected('角色卡 ZIP 文件名无效')
  }
  let bytes
  let b64 = base64
  if (typeof zipPath === 'string' && zipPath) {
    const path = importTempPath(zipPath)
    if (!path) return rejected('本地角色卡临时包路径无效或不存在')
    try {
      const before = await lstat(path)
      if (!before.isFile() || before.size < 4 || before.size > maxArchiveBytes) {
        return rejected('本地角色卡临时包无效或超过 512 MB 上限')
      }
      const file = await open(path, 'r')
      try {
        const current = await file.stat()
        if (!current.isFile() || current.dev !== before.dev || current.ino !== before.ino || current.size !== before.size) {
          return rejected('本地角色卡临时包已变化，请重新生成')
        }
        bytes = await file.readFile()
      } finally {
        await file.close()
      }
    } catch {
      return rejected('本地角色卡临时包无法读取')
    }
    if (bytes.length < 4 || bytes.length > maxArchiveBytes || bytes.readUInt32LE() !== 0x04034b50) {
      return rejected(`角色卡 ZIP 无效或超过上限（${(bytes.length / 1024 / 1024).toFixed(1)} MB / 上限 ${Math.round(maxArchiveBytes / 1024 / 1024)} MB）`)
    }
  } else {
    if (typeof base64 !== 'string' || base64.length > Math.ceil(maxArchiveBytes / 3) * 4) {
      return rejected(`角色卡 ZIP 大小超过上限（上限 ${Math.round(maxArchiveBytes / 1024 / 1024)} MB）`)
    }
    bytes = Buffer.from(base64, 'base64')
    if (bytes.length < 4 || bytes.length > maxArchiveBytes || bytes.readUInt32LE() !== 0x04034b50 ||
        bytes.toString('base64') !== base64) {
      return rejected('角色卡不是有效的 ZIP 上传数据')
    }
  }

  if (!connected()) return rejected('工作台连接已结束，未提交角色导入')
  let token
  let preview
  const productData = product || characters?.productData
  try {
    if (typeof productData?.prepareCharacterImports === 'function') {
      preview = await productData.prepareCharacterImports([{ displayName, bytes }], 'eleckoi')
    } else {
      if (typeof b64 !== 'string') b64 = bytes.toString('base64')
      const raw = await characters.prepareImport([{ displayName, mimeType: 'application/zip', base64: b64 }], 'eleckoi')
      if (raw && typeof raw[Symbol.asyncIterator] === 'function') {
        for await (const ev of raw) {
          if (ev && typeof ev === 'object') {
            if (ev.kind === 'preview' && ev.preview) preview = ev.preview
            else if (ev.token) preview = ev
          }
        }
      } else {
        preview = raw
      }
    }
    token = preview?.token
  } catch (error) {
    return rejected(error.message || '宿主无法预览角色包')
  }
  const item = preview?.items?.length === 1 ? preview.items[0] : null
  if (typeof token !== 'string' || !token || item?.importable !== true) {
    if (typeof token === 'string' && token) {
      try { await characters.discardImport(token) } catch {}
    }
    const reason = item?.errorMessage
      || (Array.isArray(item?.errors) && item.errors.length ? item.errors.map(e => e?.message || String(e)).join('；') : '')
      || preview?.errorMessage
      || ('宿主未确认此角色包可导入（' + JSON.stringify({ items: preview?.items?.length, importable: item?.importable, status: item?.status, warnings: item?.warnings?.slice?.(0, 2) }) + '）')
    return rejected(reason)
  }

  if (!connected()) {
    try { await characters.discardImport(token) } catch {}
    return rejected('工作台连接已结束，未提交角色导入')
  }
  let result
  try {
    result = await characters.commitImport(token)
  } catch (error) {
    return { status: 'uncertain', error: error.message || '未收到角色导入回执' }
  }
  const ids = result?.importedCharacterIds
  const failedMessages = result?.failedMessages
  const failures = Array.isArray(failedMessages) ? failedMessages.map(item => item?.message || String(item)).filter(Boolean) : []
  if (!Array.isArray(ids) || ids.length !== 1 || typeof ids[0] !== 'string' || !ids[0]) {
    if ((!Array.isArray(ids) || ids.length === 0) && failures.length) {
      return rejected(failures.join('；'))
    }
    return { status: 'uncertain', error: failures.join('；') || '宿主未返回唯一的已导入角色编号' }
  }
  const characterId = ids[0]
  const warnings = Array.isArray(item.warnings) ? item.warnings : []
  const character = await findCharacter(characters, characterId)
  if (character && Array.isArray(failedMessages) && !failedMessages.length) {
    return { status: 'verified', characterId, name: character.name, warnings }
  }
  return { status: 'committed', characterId, name: character?.name, warnings,
    error: failures.join('；') || '已收到角色编号，尚未完整核实宿主导入结果' }
}

import { createAssistantRoutes } from './assistant-routes.js'
import { createConversationArchiveImportRoutes } from './conversation-archive-import.mjs'

export function createAssetBridge({ assistantNative = null } = {}) {
  const token = randomBytes(32).toString('hex')
  let services, configuration, product, frontends
  let conversations = null
  let authorVariables = null
  let conversationImportPolicy = null
  const conversationArchiveRoutes = createConversationArchiveImportRoutes({
    getConversations: () => conversations,
    getAuthorVariables: () => authorVariables,
    getTrustedWork: () => conversationImportPolicy,
  })
  let llm = null
  const assistantRoutes = createAssistantRoutes({
    getLlm: () => llm,
    getNative: () => assistantNative,
    sessionId: 'eleckoi-studio:workbench:assistant',
  })
  const uploads = new Map()
  const readbackTemps = new Map()
  function discardReadback(zipPath) {
    clearTimeout(readbackTemps.get(zipPath))
    readbackTemps.delete(zipPath)
    return unlink(zipPath).catch(() => {})
  }
  let nativeBusy = false
  let videoRequests = 0
  const server = createServer(async (request, response) => {
    const send = (code, value) => {
      if (response.destroyed) return
      response.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      response.end(JSON.stringify(value))
    }
    if (request.method !== 'POST' || request.headers.authorization !== 'Bearer ' + token) {
      return send(403, { ok: false, error: '工作台资产连接无效' })
    }
    if (conversationArchiveRoutes.matches(request.url)) {
      return conversationArchiveRoutes.handle(request, response, send)
    }
    if (request.url === '/assistant-models') {
      return assistantRoutes.models(send)
    }
    if (request.url === '/assistant-generate') {
      return assistantRoutes.generate(request, response, send)
    }
    const active = services
    if (!active) return send(503, { ok: false, error: '当前宿主未提供角色资产库' })
    let holdsNativeLock = false
    let holdsVideoPermit = false
    try {
      const chunks = []
      let size = 0
      for await (const chunk of request) {
        size += chunk.length
        if (size > maxBase64BodyBytes) return send(413, { ok: false, error: '上传包超过工作台上限（512 MB）' })
        chunks.push(chunk)
      }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (response.destroyed) return
      if (request.url === '/native-import-status') {
        return send(200, { ok: true, available: supportsNativeImport(active.characters, product),
          readbackAvailable: typeof active.characters?.export === 'function',
          profileUpdateAvailable: typeof active.characters?.update === 'function',
          openingUpdateAvailable: 可更新原生配置(configuration, 'openings'),
          regexUpdateAvailable: 可更新原生配置(configuration, 'regex'),
          settingUpdateAvailable: 可更新原生配置(configuration, 'settings'),
          variableUpdateAvailable: 可更新原生配置(configuration, 'variables'),
          scriptUpdateAvailable: 可更新原生配置(configuration, 'scripts'),
          portraitUpdateAvailable: typeof active.characters?.list === 'function' && typeof active.characters?.update === 'function',
          assetUpdateAvailable: 可更新原生素材(active.assets,product),
          frontendUpdateAvailable: 可更新原生前端(frontends),
          frontendRendererUpdateAvailable: typeof frontends?.setMessageRenderer === 'function',
          selectAvailable: typeof active.characters?.select === 'function', targetName: hostname() })
      }
      const isMutation = nativeMutations.has(request.url)
      const isExclusive = isMutation || request.url === '/native-readback' || request.url === '/native-select'
      if (isExclusive || request.url === '/video') {
        if (nativeBusy || (isExclusive && videoRequests)) {
          return send(isMutation ? 200 : 409, { ok: isMutation, status: 'busy', error: '宿主正在读取或写入角色，请稍后重试' })
        }
        if (isExclusive) {
          nativeBusy = true
          holdsNativeLock = true
        } else {
          videoRequests += 1
          holdsVideoPermit = true
        }
      }
      if (request.url === '/native-select') {
        const { characterId } = input ?? {}
        if (typeof characterId !== 'string' || !/^[\w-]{1,200}$/u.test(characterId)) {
          return send(400, { ok:false, error:'角色编号无效' })
        }
        if (typeof active.characters?.select !== 'function') {
          return send(501, { ok:false, error:'当前宿主未提供选中角色接口' })
        }
        const result = await active.characters.select(characterId)
        if (result?.active_character_id !== characterId || !result.items?.some(item => item.id === characterId)) {
          return send(409, { ok:false, error:'ElecKoi 未确认选中此角色' })
        }
        return send(200, { ok:true, characterId })
      }
      if (request.url === '/native-update-frontend') {
        return send(200, { ok: true, ...await 更新原生前端(frontends, input) })
      }
      if (request.url === '/native-update-config') {
        return send(200, { ok: true, ...await 更新原生配置(configuration, input, product) })
      }
      if (request.url === '/native-update-assets') {
        const { characterId, portraits, catalog } = input ?? {}
        if (catalog) {
          const result = 更新原生素材(active.assets, product, characterId, catalog)
          if (result.status !== 'applied') return send(200, { ok: true, ...result })
        }
        const result = portraits ? await 更新原生头像(active.characters, { ...portraits, characterId }) :
          catalog ? { status: 'applied', characterId } : { status: 'rejected', error: '没有要更新的素材' }
        return send(200, { ok: true, ...result })
      }
      if (request.url === '/native-update-profile') {
        return send(200, { ok: true, ...await updateNativeProfile(active.characters, input) })
      }
      if (request.url === '/native-readback') {
        const { characterId, asFile, includePortraitRefs = true } = input ?? {}
        if (typeof characterId !== 'string' || !/^[\w-]{1,200}$/u.test(characterId)) {
          return send(400, { ok: false, error: '角色编号无效' })
        }
        if (typeof active.characters?.export !== 'function') {
          return send(501, { ok: false, error: '当前宿主未提供原生角色配置读回' })
        }
        const bundle = await active.characters.export(characterId, 'zip')
        if (response.destroyed) return
        const mime = String(bundle?.mimeType || '')
        const okMime = mime === 'application/zip' || mime === 'application/x-zip-compressed' || mime === 'application/octet-stream' || !mime
        const rawBytes = Buffer.isBuffer(bundle?.bytes)
          ? bundle.bytes
          : (bundle?.bytes instanceof Uint8Array ? Buffer.from(bundle.bytes.buffer, bundle.bytes.byteOffset, bundle.bytes.byteLength) : null)
        const b64 = typeof bundle?.base64 === 'string' ? bundle.base64 : ''
        const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
        const approxBytes = rawBytes ? rawBytes.length : Math.floor(b64.length * 3 / 4) - padding
        if (!okMime || (!rawBytes && !b64) || approxBytes > maxArchiveBytes) {
          const mb = (approxBytes / 1024 / 1024).toFixed(1)
          const capMb = Math.round(maxArchiveBytes / 1024 / 1024)
          return send(422, { ok: false, error: `宿主返回的角色配置包不符合要求（类型：${mime || '空'}，大小：${mb} MB，上限：${capMb} MB）` })
        }
        const entry = await findCharacter(active.characters, characterId)
        if (response.destroyed) return
        const metadata = { characterId, name: entry?.name,
          portraitRefs: entry && includePortraitRefs !== false ? 头像槽引用(entry) : undefined }
        if (!rawBytes) {
          await new Promise(resolve => setImmediate(resolve))
          if (response.destroyed) return
        }
        const bytes = rawBytes || Buffer.from(b64, 'base64')
        if (bytes.length < 4 || bytes.length > maxArchiveBytes || bytes.readUInt32LE() !== 0x04034b50) {
          return send(422, { ok: false, error: '宿主返回的不是有效 ZIP 角色包' })
        }
        if (asFile === true) {
          const zipPath = join(tmpdir(), `${bridgeTempPrefix}rb-${randomUUID()}.zip`)
          const discard = () => discardReadback(zipPath)
          const file = await open(zipPath, 'wx', 0o600)
          let offered = false
          try {
            try { await file.writeFile(bytes) } finally { await file.close() }
            if (response.destroyed) return
            response.once('close', () => { if (!response.writableFinished) void discard() })
            // 回传路径后若工作台退出，仍需收走未被消费的归档。
            readbackTemps.set(zipPath, setTimeout(discard, readbackTempLifetimeMs).unref())
            send(200, { ok: true, zipPath, size: bytes.length, ...metadata })
            offered = true
          } finally {
            if (!offered) await discard()
          }
          return
        }
        return send(200, { ok: true, base64: bytes.toString('base64'), ...metadata })
      }
      if (request.url === '/native-import') {
        const result = await importNativeArchive(active.characters, input, product, () => !response.destroyed)
        return send(200, { ok: true, ...result })
      }
      if (request.url !== '/characters' && request.url !== '/video') return send(404, { ok: false, error: '未知资产接口' })
      const characters = (await active.characters.list()).items
      if (request.url === '/characters') {
        return send(200, { ok: true, items: characters.map(({ id, name }) => ({ id, name })) })
      }
      const character = characters.find(item => item.id === input.characterId)
      if (!character || character.name !== input.expectedName) throw new Error('角色已变化，请重新选择')
      const bytes = Buffer.from(input.data, 'base64')
      if (!bytes.length || bytes.length > 96 * 1024 * 1024 || bytes.toString('base64') !== input.data ||
          typeof input.name !== 'string' || !/\.(mp4|webm)$/i.test(input.name)) throw new Error('视频大小或格式无效')
      const hash = createHash('sha256').update(bytes).digest('hex')
      const { assets } = active
      const key = JSON.stringify([character.id, input.name, hash])
      let pending = uploads.get(key)
      if (!pending) {
        pending = (async () => {
          const same = item => item.type === 'video' && item.hash === hash && item.name === input.name
          const previous = (await assets.list(character.id)).items.find(same)
          if (previous) return previous
          const ticket = await assets.beginUpload(character.id, { name: input.name, size: bytes.length })
          try {
            let offset = ticket.offset
            while (offset < bytes.length) {
              const chunk = bytes.subarray(offset, offset + 1024 * 1024)
              const next = await assets.appendUpload(character.id, ticket.id, offset, chunk.toString('base64'))
              if (next.offset !== offset + chunk.length) throw new Error('宿主上传回执偏移不一致')
              offset = next.offset
            }
            const catalog = await assets.finishUpload(character.id, ticket.id)
            const asset = catalog.items.find(same)
            if (!asset) throw new Error('宿主未返回已上传的视频')
            return asset
          } catch (error) {
            await Promise.resolve().then(() => assets.cancelUpload(character.id, ticket.id)).catch(() => {})
            throw error
          }
        })().finally(() => uploads.delete(key))
        uploads.set(key, pending)
      }
      const asset = await pending
      return send(200, { ok: true, asset, reference: 'asset://' + asset.id })
    } catch (error) {
      send(400, { ok: false, error: error.message })
    } finally {
      if (holdsNativeLock) nativeBusy = false
      if (holdsVideoPermit) videoRequests -= 1
    }
  })
  server.requestTimeout = 480000
  server.headersTimeout = 60000
  return {
    setLlm(value) { llm = value ?? null },
    use(value) { services = value },
    useConversations(value) { conversations = value ?? null },
    useAuthorVariables(value) { authorVariables = value ?? null },
    useConversationImportPolicy(value) { conversationImportPolicy = value ?? null },
    useConfiguration(value, repository) { configuration = value; product = repository },
    useFrontends(value) { frontends = value },
    start() {
      return new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => {
          server.removeListener('error', reject)
          resolve({ ELECKOI_STUDIO_ASSET_BRIDGE: 'http://127.0.0.1:' + server.address().port,
            ELECKOI_STUDIO_ASSET_TOKEN: token })
        })
      })
    },
    stop() {
      server.close()
      server.closeAllConnections()
      for (const zipPath of readbackTemps.keys()) void discardReadback(zipPath)
    },
  }
}
