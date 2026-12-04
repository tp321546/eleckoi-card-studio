#!/usr/bin/env node
/* ============================================================
   pack-dsh-plugin.mjs · 打跨平台标准 DSH 插件包（.tgz）
   ------------------------------------------------------------
   适用于：
     · ElecKoi 手机版（安卓 DSH 手机版）插件管理器 / 终端一键安装
     · ElecKoi 桌面版（Windows / macOS / Linux）插件管理器一键安装
     · 任何 DSH 运行时通过 `pnpm add <URL或本地.tgz>` 直接安装

   关键兼容点：
     1. 顶层目录严格为 `package/`（npm / pnpm / DSH 插件管理器标准格式）；
     2. `package/package.json` 的 `version` 按《版本规范》第四节映射为严格 SemVer
        （如 `2.01.00291` -> `2.1.291`），满足 `@deepseek-ai/dsh-plugin-manager`
        的 `semver.valid(v) === v` 硬校验，同时保留 `displayVersion`；
     3. 内含完整 `lib/`、`locale/`、`cordis.patch.yml`、`install.mjs`、文档与
        可独立运行的精简 `工作室/`（剔除 358 MB 离线图库大文件，保留目录清单，
        压缩后仅 ~14 MB，手机端几秒即可下载装完）。
   ============================================================ */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGIN = path.join(ROOT, 'plugin')
const DIST = path.join(ROOT, 'dist')

function toStrictSemver(displayVer) {
  const m = /^(\d+)\.0*(\d+)\.0*(\d+)(?:-(.+))?$/.exec(String(displayVer || '').trim())
  if (!m) throw new Error('无法将版本号映射为严格 SemVer：' + displayVer)
  return `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}${m[4] ? '-' + m[4] : ''}`
}

function makeTarHeader(name, size, mode = 0o644) {
  const buf = Buffer.alloc(512, 0)
  const nameBytes = Buffer.from(name, 'utf8')
  if (nameBytes.length > 100) {
    // Use POSIX ustar prefix split or PAX extended header
    return null
  }
  nameBytes.copy(buf, 0)
  buf.write(mode.toString(8).padStart(7, '0') + '\0', 100, 8, 'ascii')
  buf.write('0000000\0', 108, 8, 'ascii')
  buf.write('0000000\0', 116, 8, 'ascii')
  buf.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii')
  const mtime = Math.floor(Date.now() / 1000)
  buf.write(mtime.toString(8).padStart(11, '0') + '\0', 136, 12, 'ascii')
  buf.fill(0x20, 148, 156) // checksum spaces
  buf[156] = 0x30 // '0' regular file
  buf.write('ustar\0', 257, 6, 'ascii')
  buf.write('00', 263, 2, 'ascii')
  let sum = 0
  for (let i = 0; i < 512; i++) sum += buf[i]
  buf.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii')
  return buf
}

function makePaxAndHeader(name, size, mode = 0o644) {
  const nameBytes = Buffer.from(name, 'utf8')
  if (nameBytes.length <= 100) {
    return makeTarHeader(name, size, mode)
  }
  // Build PAX extended header (type 'x') for long/UTF-8 paths
  const body = `path=${name}\n`
  let recLen = Buffer.byteLength(body, 'utf8') + 3
  while (true) {
    const rec = `${recLen} ${body}`
    const actual = Buffer.byteLength(rec, 'utf8')
    if (actual === recLen) break
    recLen = actual
  }
  const paxData = Buffer.from(`${recLen} ${body}`, 'utf8')
  const paxHdr = Buffer.alloc(512, 0)
  const paxName = Buffer.from('PaxHeader/entry', 'utf8')
  paxName.copy(paxHdr, 0)
  paxHdr.write('0000644\0', 100, 8, 'ascii')
  paxHdr.write('0000000\0', 108, 8, 'ascii')
  paxHdr.write('0000000\0', 116, 8, 'ascii')
  paxHdr.write(paxData.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii')
  paxHdr.write('00000000000\0', 136, 12, 'ascii')
  paxHdr.fill(0x20, 148, 156)
  paxHdr[156] = 0x78 // 'x' PAX extended header
  paxHdr.write('ustar\0', 257, 6, 'ascii')
  paxHdr.write('00', 263, 2, 'ascii')
  let sum = 0
  for (let i = 0; i < 512; i++) sum += paxHdr[i]
  paxHdr.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii')
  const paxPad = Buffer.alloc((512 - (paxData.length % 512)) % 512, 0)

  // File header with truncated fallback ASCII name
  const shortName = 'longname/' + createHash('sha1').update(nameBytes).digest('hex').slice(0, 16)
  const fileHdr = makeTarHeader(shortName, size, mode)
  return Buffer.concat([paxHdr, paxData, paxPad, fileHdr])
}

const BULK_MEDIA_RE = /\.(png|webp|jpg|jpeg|gif|mp3|ogg|wav|mp4|webm)$/i
const SKIP_DIR_NAMES = new Set(['.git', 'node_modules', 'dist', 'backups', 'projects', '__ele'])
const SKIP_FILE_NAMES = new Set(['prefs.json', 'ai.json', 'seed.json'])

const pkg = JSON.parse(readFileSync(path.join(PLUGIN, 'package.json'), 'utf8'))
const displayVer = pkg.version
const semver = toStrictSemver(displayVer)
const outPkg = Object.assign({}, pkg, {
  version: semver,
  displayVersion: displayVer
})

const entries = []
function collect(absDir, relBase) {
  for (const e of readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (SKIP_DIR_NAMES.has(e.name) && e.isDirectory()) continue
    if (SKIP_FILE_NAMES.has(e.name) || e.name.endsWith('.log') || e.name.endsWith('.jsonl')) continue
    const abs = path.join(absDir, e.name)
    const rel = relBase ? `${relBase}/${e.name}` : e.name
    if (e.isDirectory()) {
      collect(abs, rel)
      continue
    }
    if (!e.isFile()) continue
    // Exclude 358 MB builtin bulk media blobs from lightweight DSH mobile/plugin tarball
    if (rel.startsWith('工作室/prototype/内置素材/') && BULK_MEDIA_RE.test(e.name)) continue
    if (rel === 'package.json') {
      entries.push({ name: 'package/package.json', data: Buffer.from(JSON.stringify(outPkg, null, 2) + '\n', 'utf8') })
    } else {
      entries.push({ name: 'package/' + rel, data: readFileSync(abs) })
    }
  }
}

// Collect only declared plugin files + package.json
const allowTop = new Set(['package.json', ...(pkg.files || [])])
for (const top of [...allowTop].sort()) {
  const abs = path.join(PLUGIN, top)
  if (!existsSync(abs)) continue
  const st = statSync(abs)
  if (st.isDirectory()) {
    collect(abs, top)
  } else if (st.isFile()) {
    if (top === 'package.json') {
      entries.push({ name: 'package/package.json', data: Buffer.from(JSON.stringify(outPkg, null, 2) + '\n', 'utf8') })
    } else {
      entries.push({ name: 'package/' + top, data: readFileSync(abs) })
    }
  }
}
// Ensure 工作室/package.json also exists with matching version
if (!entries.some(e => e.name === 'package/工作室/package.json')) {
  const studioPkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  entries.push({ name: 'package/工作室/package.json', data: Buffer.from(JSON.stringify(studioPkg, null, 2) + '\n', 'utf8') })
}
// Ensure empty projects/.keep exists inside 工作室
entries.push({ name: 'package/工作室/projects/.keep', data: Buffer.alloc(0) })

const chunks = []
for (const entry of entries) {
  const hdr = makePaxAndHeader(entry.name, entry.data.length)
  chunks.push(hdr, entry.data)
  const pad = (512 - (entry.data.length % 512)) % 512
  if (pad) chunks.push(Buffer.alloc(pad, 0))
}
chunks.push(Buffer.alloc(1024, 0)) // tar EOF blocks

const tarBuf = Buffer.concat(chunks)
const tgzBuf = gzipSync(tarBuf, { level: 9 })

mkdirSync(DIST, { recursive: true })
const outName = `eleckoi-card-runtime-${semver}.tgz`
const outPath = path.join(DIST, outName)
writeFileSync(outPath, tgzBuf)
const sha = createHash('sha256').update(tgzBuf).digest('hex')
console.log(`✓ 已打跨平台 DSH 插件包：${outPath}`)
console.log(`  文件数：${entries.length} · 原始 ${(tarBuf.length / 1024 / 1024).toFixed(1)} MB · 压缩后 ${(tgzBuf.length / 1024 / 1024).toFixed(2)} MB`)
console.log(`  SemVer：${semver}（显示版 ${displayVer}）· sha256=${sha}`)
