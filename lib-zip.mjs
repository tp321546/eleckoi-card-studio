/* 极简 zip 写入器：默认 store（零风险兼容角色卡 PNG 包），传入 { 压缩: true } 时对可压缩文件自动启用标准 DEFLATE（method 8），
   对已压缩图片/音频自动回退 store（method 0），兼顾极致体积与秒速解压。 */

import { readFileSync, statSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'

/* ---------- CRC32 ---------- */
const 表 = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
  表[i] = c >>> 0
}
export function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = 表[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/* ---------- 一条记录 ---------- */
export function 建包(条, 选项 = {}) {
  const 启用压缩 = !!(选项 && 选项.压缩)
  const 各段 = [], 中央 = []
  let 偏移 = 0
  for (const x of 条) {
    const 名 = Buffer.from(x.名.replace(/\\/g, '/'), 'utf8')
    const 据 = x.据
    const 和 = crc32(据)
    let 方式 = 0
    let 体 = 据
    if (启用压缩 && 据.length >= 64) {
      const 压 = deflateRawSync(据, { level: 6 })
      if (压.length + 16 < 据.length) {
        方式 = 8
        体 = 压
      }
    }
    const 头 = Buffer.alloc(30)
    头.writeUInt32LE(0x04034b50, 0)
    头.writeUInt16LE(20, 4)          // 版本
    头.writeUInt16LE(0x0800, 6)      // **UTF-8 标志** —— 没有它中文名会乱码
    头.writeUInt16LE(方式, 8)        // 0 = store, 8 = deflate
    头.writeUInt16LE(0, 10); 头.writeUInt16LE(0, 12)   // 时间/日期（固定，包才可复现）
    头.writeUInt32LE(和, 14)
    头.writeUInt32LE(体.length, 18)
    头.writeUInt32LE(据.length, 22)
    头.writeUInt16LE(名.length, 26)
    头.writeUInt16LE(0, 28)
    各段.push(头, 名, 体)

    const 中 = Buffer.alloc(46)
    中.writeUInt32LE(0x02014b50, 0)
    中.writeUInt16LE(20, 4); 中.writeUInt16LE(20, 6)
    中.writeUInt16LE(0x0800, 8)
    中.writeUInt16LE(方式, 10)
    中.writeUInt16LE(0, 12); 中.writeUInt16LE(0, 14)
    中.writeUInt32LE(和, 16)
    中.writeUInt32LE(体.length, 20)
    中.writeUInt32LE(据.length, 24)
    中.writeUInt16LE(名.length, 28)
    中.writeUInt16LE(0, 30); 中.writeUInt16LE(0, 32)
    中.writeUInt16LE(0, 34); 中.writeUInt16LE(0, 36)
    中.writeUInt32LE(0, 38)
    中.writeUInt32LE(偏移, 42)
    中央.push(中, 名)
    偏移 += 头.length + 名.length + 体.length
  }
  const 尾 = Buffer.alloc(22)
  const 中央总 = 中央.reduce((a, b) => a + b.length, 0)
  尾.writeUInt32LE(0x06054b50, 0)
  尾.writeUInt16LE(条.length, 8); 尾.writeUInt16LE(条.length, 10)
  尾.writeUInt32LE(中央总, 12); 尾.writeUInt32LE(偏移, 16)
  return Buffer.concat([...各段, ...中央, 尾])
}

/* 把一个目录整个装进包。跳过 skip 里那些名字。 */
import { readdirSync } from 'node:fs'
import path from 'node:path'
export function 装目录(根, 里面, skip = []) {
  const 出 = []
  const 走 = (d, 相) => {
    for (const f of readdirSync(d)) {
      if (skip.indexOf(f) >= 0) continue
      const p = path.join(d, f)
      if (statSync(p).isDirectory()) { 走(p, 相 + f + '/'); continue }
      出.push({ 名: 里面 + '/' + 相 + f, 据: readFileSync(p) })
    }
  }
  走(根, '')
  return 出
}
