/**
 * 打包：编译器产物 → 页面工程（页面靠 assets/graph.json + assets/manifest.json 跑起来）
 * 再打成 ElecKoi 能直接导入的前端项目 ZIP。
 *   node tools/打包.mjs <工程目录> [页面目录]
 *
 * ZIP 的规矩是从 ElecKoi 自己的实现里抠出来的（dsh-product-data/domain/frontends）：
 *   · 清单文件名是 eleckoi.frontend.json（不是 manifest.json）
 *   · 清单里要有 manifestVersion:1 / sdkVersion / scope / entryFile；绑定写 bindings
 *   · 路径不许以 / 开头、不许带 : 、不许有 . 或 .. 段
 *   · 没有 entryFile 时，根目录有 index.html 也能过
 *
 * **它同时是个模块**：导出的 打包(工程, 页面) 供工作台的导出路由现编前端 ZIP
 * （见文件底那两段说明）。所以顶层不许有「一 import 就跑」的代码。
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { 编译 } from './编译.mjs'
/* 收文件 / 校验 与这个文件共用同一份实现（见文件头那段说明） */
import { 收文件, 跑一遍 } from './校验前端zip.mjs'
import { 确保工程作品标识, 作品标识自卡 } from '../../lib-work-identity.mjs'

/* ---------- 最小 ZIP 写入（deflate + UTF-8 名字 + CRC32） ---------- */
const CRC表 = (function () {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c }
  return t
})()
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC表[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0 }
function 打包zip(条目们) {
  const 局部 = [], 中央 = []
  let 偏移 = 0
  for (const [名, 数据] of 条目们) {
    const 名b = Buffer.from(名, 'utf8'), 压 = deflateRawSync(数据)
    const crc = crc32(数据)
    const 头 = Buffer.alloc(30)
    头.writeUInt32LE(0x04034b50, 0); 头.writeUInt16LE(20, 4); 头.writeUInt16LE(0x0800, 6); 头.writeUInt16LE(8, 8)
    头.writeUInt16LE(0, 10); 头.writeUInt16LE(0, 12); 头.writeUInt32LE(crc, 14)
    头.writeUInt32LE(压.length, 18); 头.writeUInt32LE(数据.length, 22); 头.writeUInt16LE(名b.length, 26); 头.writeUInt16LE(0, 28)
    局部.push(头, 名b, 压)
    const 中 = Buffer.alloc(46)
    中.writeUInt32LE(0x02014b50, 0); 中.writeUInt16LE(20, 4); 中.writeUInt16LE(20, 6); 中.writeUInt16LE(0x0800, 8); 中.writeUInt16LE(8, 10)
    中.writeUInt16LE(0, 12); 中.writeUInt16LE(0, 14); 中.writeUInt32LE(crc, 16)
    中.writeUInt32LE(压.length, 20); 中.writeUInt32LE(数据.length, 24); 中.writeUInt16LE(名b.length, 28)
    中.writeUInt32LE(0, 42 - 4)
    中.writeUInt32LE(偏移, 42)
    中央.push(中, 名b)
    偏移 += 头.length + 名b.length + 压.length
  }
  const 中央长 = 中央.reduce((a, b) => a + b.length, 0)
  const 尾 = Buffer.alloc(22)
  尾.writeUInt32LE(0x06054b50, 0); 尾.writeUInt16LE(0, 4); 尾.writeUInt16LE(0, 6)
  尾.writeUInt16LE(条目们.length, 8); 尾.writeUInt16LE(条目们.length, 10)
  尾.writeUInt32LE(中央长, 12); 尾.writeUInt32LE(偏移, 16); 尾.writeUInt16LE(0, 20)
  return Buffer.concat([...局部, ...中央, 尾])
}

/* ============================================================
   **打包主体 —— 导出的函数。**
   ------------------------------------------------------------
   为什么必须是函数、不能留在顶层：

   工作台的「导出三件套」要**按当前工程现编**这份 ZIP（见 server.mjs 里
   现编前端() 那段说明）。它用 惰性 import 把本文件拿进来 —— 而顶层要是
   留着一跑就干的代码，import 的那一下就会拿**服务端进程的 argv**
   去打一次包（argv 是 server.mjs 的），行为完全不是调用方想要的。

   所以：顶层只有函数与常量；命令行那一段挪进 主()，
   并用「argv[1] 是不是本文件」把关（和 编译.mjs 同一个写法）。

   参数：
     工程目录 —— 编译器的输入（规格/候选池/映射/graph.json，或有 vault/storymap.json）
     页面目录 —— 页面工程模板；编译产物、ZIP 都写在这里。
                 **传临时目录**（工作台那条路就是这么做的）：别覆盖模板本身。
   返回：{ zip路径, 页面, 全部, 果, 过 }
   ============================================================ */
/* 作者装载过的「设置菜单」应用页 → 玩家卡的 设置菜单 字段。
   只认标题/模板/页面都像设置菜单的那一条；没有就什么都不加（内置设置兜底）。
   页面真源：<工程>/vault/apps.json 的 参数.页面html / 页面css / 页面js。 */
function 读设置菜单页(工程目录) {
  try {
    const 文件 = join(工程目录, 'vault', 'apps.json')
    if (!existsSync(文件)) return null
    const 盘 = JSON.parse(readFileSync(文件, 'utf8'))
    const 项们 = Array.isArray(盘 && 盘.items) ? 盘.items : []
    for (const 项 of 项们) {
      const 参 = 项 && 项.参数
      if (!参 || typeof 参.页面html !== 'string' || !参.页面html) continue
      const 像设置 = 项.标题 === '设置菜单' || 项.模板 === 'gal-settings' || /gset-root/.test(参.页面html)
      if (!像设置) continue
      return {
        html: 参.页面html,
        css: typeof 参.页面css === 'string' ? 参.页面css : '',
        js: typeof 参.页面js === 'string' ? 参.页面js : ''
      }
    }
  } catch (e) {}
  return null
}

/* ============================================================
   存档来源 · 导出标识的稳定字段（T38）
   ------------------------------------------------------------
   `assets/作品标识.json` 仍以工程持久 UUID 为主体；这里只给「导出副本」
   追加存档来源要用的稳定声明信息，不改写 `vault/作品标识.json`：
     · `声明指纹`：只从已编译 果.页面图.变量 的声明部分算 SHA256；
       名、类型、范围、实际结构路径/对象标识参与，初值、说明、时间、
       随机值都不参与；变量按稳定顺序排列，键按规范顺序序列化。
     · `卡版本`：只有卡里存在明确作者版本字段时才带；页面图版本、
       工作室版本、开局 v1 都不算，缺省就不写这个键。
   旧版 `变量: ['名字', ...]` 与现有 `{名, 类型, 初值, 范围}` 都接受；
   完全读不出声明结构时宁可不写指纹，也不拿空值或现算值冒充。
   ============================================================ */
function 标识文本(v) {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

function 标识数(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim())
    return Number.isFinite(n) ? n : null
  }
  return null
}

function 标识路径(v) {
  if (Array.isArray(v)) {
    const 段 = []
    for (const x of v) {
      const s = 标识文本(x)
      if (s) 段.push(s)
    }
    return 段.length ? 段 : null
  }
  if (typeof v !== 'string') return null
  const 段 = v.trim().split(/[\/.]+/).filter(Boolean)
  return 段.length ? 段 : null
}

function 标识声明(v) {
  if (typeof v === 'string') {
    const 名 = 标识文本(v)
    return 名 ? { 名: 名 } : null
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const 名 = 标识文本(v.名) || 标识文本(v.name) || 标识文本(v.title) || 标识文本(v.标题) || 标识文本(v.变量名)
  if (!名) return null
  const 声明 = { 名: 名 }
  const 类型 = 标识文本(v.类型) || 标识文本(v.type) || 标识文本(v.值类型) || 标识文本(v.valueType)
  if (类型) 声明.类型 = 类型
  const 范围 = Array.isArray(v.范围) ? v.范围 : (Array.isArray(v.range) ? v.range : null)
  let 小 = 范围 ? 标识数(范围[0]) : null
  let 大 = 范围 ? 标识数(范围[1]) : null
  if (小 === null && 大 === null) {
    小 = 标识数(v.最小 != null ? v.最小 : (v.min != null ? v.min : v.下限))
    大 = 标识数(v.最大 != null ? v.最大 : (v.max != null ? v.max : v.上限))
  }
  if (小 !== null || 大 !== null) 声明.范围 = [小, 大]
  let 路径 = null
  const 路径键 = ['路径', '结构路径', '对象路径', '对象链', '父级路径', 'path', 'objectPath', 'object_path', '对象', '分组', '组', 'group']
  for (const k of 路径键) {
    if (v[k] == null) continue
    路径 = 标识路径(v[k])
    if (路径) break
  }
  if (路径) 声明.路径 = 路径
  return 声明
}

function 标识规范串(v) {
  if (Array.isArray(v)) return '[' + v.map(标识规范串).join(',') + ']'
  if (v && typeof v === 'object') {
    const 键们 = Object.keys(v).sort()
    return '{' + 键们.map(function (k) { return JSON.stringify(k) + ':' + 标识规范串(v[k]) }).join(',') + '}'
  }
  if (typeof v === 'number' && !Number.isFinite(v)) return 'null'
  return JSON.stringify(v === undefined ? null : v)
}

function 变量声明指纹(果) {
  try {
    const 图 = 果 && 果.页面图
    if (!图 || !Array.isArray(图.变量)) return ''
    const 声明们 = []
    for (const v of 图.变量) {
      const 声明 = 标识声明(v)
      /* 任意一条读不出声明都不能证明完整结构；空数组同样省略。 */
      if (!声明) return ''
      声明们.push(声明)
    }
    if (!声明们.length) return ''
    声明们.sort(function (a, b) {
      const na = 标识文本(a.名), nb = 标识文本(b.名)
      if (na !== nb) return na < nb ? -1 : 1
      const sa = 标识规范串(a), sb = 标识规范串(b)
      return sa < sb ? -1 : (sa > sb ? 1 : 0)
    })
    const 载荷 = { 格式: 'eleckoi.variable-declarations/v1', 变量: 声明们 }
    return createHash('sha256').update(标识规范串(载荷), 'utf8').digest('hex')
  } catch (e) {
    return ''
  }
}

function 标识版本(v) {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

function 作者卡版本(果) {
  try {
    const 卡 = 果 && 果.卡
    /* 只认明确写成「卡版本 / 作者版本 / 作品版本」的字段；
       不拿 卡.version（格式版本）、页面图.版本、开局 v1 冒充作者版本。 */
    const 源们 = [卡, 卡 && 卡.character, 果 && 果.页面图]
    const 键们 = ['卡版本', '作者卡版本', '作者版本', '作品版本', 'cardVersion', 'authorVersion']
    for (const 源 of 源们) {
      if (!源 || typeof 源 !== 'object' || Array.isArray(源)) continue
      for (const 键 of 键们) {
        const 版本 = 标识版本(源[键])
        if (版本) return 版本
      }
    }
    return ''
  } catch (e) {
    return ''
  }
}

import { 校验内联模板 } from '../../tools/前端包资源拆分.mjs'

export function 打包(工程目录, 页面目录, 既有编译结果) {
  const 工程 = 工程目录 || join(import.meta.dirname, '例子', '茶棚初见')
  const 页面 = resolve(页面目录 || join(import.meta.dirname, '..', '页面'))
  /* 页面目录传下去：登记表里的素材会被拷进 <页面>/assets/（P2 素材中心，2026-10-17） */
  const 果 = 既有编译结果 || 编译(工程, { 页面目录: 页面 })
  if (Array.isArray(果?.报告?.媒体短号错误) && 果.报告.媒体短号错误.length) {
    throw new Error('前端打包已阻断（媒体清单短号检查不通过，存在重复或非法代号）：' + 果.报告.媒体短号错误.join('；'))
  }
  /* 玩家卡也要带作者设置菜单：只进 assets/卡.json，前端 settings 入口有则用、无则内置。 */
  const 设置页 = 读设置菜单页(工程)
  if (设置页 && 果 && 果.卡) 果.卡.设置菜单 = 设置页
  mkdirSync(join(页面, 'assets'), { recursive: true })
  /* 工程身份是持久 UUID：已有就沿用，首次打包才补发；不按卡内容现算。 */
  const 作品标识 = existsSync(join(工程, 'vault'))
    ? 确保工程作品标识(工程, 作品标识自卡(果 && 果.卡))
    : 作品标识自卡(果 && 果.卡)
  /* 导出副本可以多带存档来源用的稳定字段；源工程 `vault/作品标识.json` 不动。 */
  const 导出标识 = Object.assign({}, 作品标识 || {})
  if (作品标识 && 果.模式 === 'galgame') {
    导出标识.正文协议 = { 格式: 'eleckoi.studio-gal-roleplay/v1', 作品id: 作品标识.作品id }
  }
  const 声明指纹 = 变量声明指纹(果)
  if (声明指纹) 导出标识.声明指纹 = 声明指纹
  const 卡版本 = 作者卡版本(果)
  if (卡版本) 导出标识.卡版本 = 卡版本
  writeFileSync(join(页面, 'assets', 'graph.json'), JSON.stringify(果.页面图, null, 2), 'utf8')
  writeFileSync(join(页面, 'assets', 'manifest.json'), JSON.stringify(果.素材清单, null, 2), 'utf8')
  writeFileSync(join(页面, 'assets', '卡.json'), JSON.stringify(果.卡, null, 2), 'utf8')
  writeFileSync(join(页面, 'assets', '作品标识.json'), JSON.stringify(导出标识, null, 2), 'utf8')

  /* 零插件离线试听与 Fish 本地克隆自足包：按本卡 voiceCards 实际用到的声型精简内嵌轻量化 MP3 母带
     （典型 5 角色仅 ~480 KB；若页面目录已自带完整 voice_pack.json 则原样保留，绝不覆盖）。 */
  try {
    const 声包路 = join(页面, 'assets', 'voice_pack.json')
    const 禁嵌 = 果?.素材清单?.voiceDefaults?.embedSeeds === false
    const 绑表 = 果?.素材清单?.voiceCards || {}
    const 用到 = [...new Set(Object.values(绑表).map(v => String(v?.archetype || '').trim()).filter(id => /^(?:JA_)?[FM]\d{2}_/.test(id)))]
    if (!禁嵌 && 用到.length && !existsSync(声包路)) {
      const 内置根 = join(import.meta.dirname, '..', '..', 'prototype', '内置语音包')
      const 索引表 = new Map()
      for (const [清单, 前缀, 包名] of [
        [join(内置根, 'voice_pack.json'), 内置根, 'universal-zh'],
        [join(内置根, 'ja', 'voice_pack_ja.json'), join(内置根, 'ja'), 'ja-free'],
      ]) {
        if (!existsSync(清单)) continue
        const j = JSON.parse(readFileSync(清单, 'utf8'))
        for (const v of (Array.isArray(j?.voices) ? j.voices : [])) {
          if (v && v.id) 索引表.set(v.id, { v, 前缀, 包名 })
        }
      }
      const 精简声 = []
      for (const id of 用到) {
        const 命 = 索引表.get(id)
        if (!命) continue
        const mp3Rel = String(命.v.mp3 || ('mp3/' + id + '.mp3')).replace(/\\/g, '/')
        const mp3Abs = join(命.前缀, mp3Rel)
        if (!existsSync(mp3Abs)) continue
        const 项 = {
          id,
          name: 命.v.name || id,
          gender: 命.v.gender || '女',
          ageBand: 命.v.ageBand || '',
          pack: 命.包名,
          language: 命.v.language || (命.包名 === 'ja-free' ? 'Japanese' : 'Chinese'),
          ref_text: 命.v.ref_text || '',
          credit: 命.v.credit || '',
          license: 命.v.license || '',
          mp3_b64: readFileSync(mp3Abs).toString('base64'),
        }
        if (命.v.mp3_ja) {
          const jaAbs = join(命.前缀, String(命.v.mp3_ja).replace(/\\/g, '/'))
          if (existsSync(jaAbs)) 项.mp3_ja_b64 = readFileSync(jaAbs).toString('base64')
        }
        精简声.push(项)
      }
      if (精简声.length) {
        writeFileSync(声包路, JSON.stringify({
          format: 'eleckoi.card-voice-pack.lean',
          version: 1,
          note: '仅内嵌本卡实际绑定的声型母带，供零插件离线试听与 Fish 直连克隆使用',
          voices: 精简声,
        }), 'utf8')
      }
    }
  } catch {}

  /* 直接内联唯一真源；临时页面与 ZIP 校验读取同一份自足入口。 */
  const 入口路径 = join(页面, 'index.html')
  const 协议源 = readFileSync(join(import.meta.dirname, '..', '..', 'prototype', '输出协议.js'), 'utf8')
  const 依赖标记 = /<script data-output-protocol(?: src="[^"]*")?>[\s\S]*?<\/script>/
  const 入口 = readFileSync(入口路径, 'utf8')
  if (!依赖标记.test(入口)) throw new Error('galgame 页面缺少输出协议同源依赖标记')
  const 自足入口 = 入口.replace(依赖标记, () => '<script data-output-protocol>' + 协议源.replace(/<\/script/gi, '<\\/script') + '</script>')
  const 边界标记 = /<script data-gal-closeness>[\s\S]*?<\/script>/
  const 有边界事件 = Object.keys(果.页面图.亲密边界?.事件 || {}).length > 0
  if (有边界事件 && !边界标记.test(自足入口)) throw new Error('Galgame 页面缺少亲密边界运行时标记')
  const 边界源码 = 有边界事件 ? readFileSync(join(import.meta.dirname, '亲近边界.js'), 'utf8') : ''
  const 完整入口 = 自足入口.replace(边界标记, () => 有边界事件
    ? '<script data-gal-closeness>' + 边界源码.replace(/<\/script/gi, '<\\/script') + '</script>'
    : '<script data-gal-closeness></script>')
  校验内联模板(完整入口)
  writeFileSync(入口路径, 完整入口.replace(/\r\n?/g, '\n'), 'utf8')

  /* ---------- 收页面工程里的文件 ----------
     规则不在这儿：在 tools/校验前端zip.mjs 里，从那儿 import 进来。
     「哪些文件该进包」只能有一处定义 —— 打包和校验各写一份，早晚会各说各话。
     跳过的是：截图 / node_modules / .git / 测试*.mjs / 测试宿主.html / zip 自身。 */
  const 文件们 = 收文件(页面)
  const 清单 = {
    manifestVersion: 1,
    sdkVersion: '0.1.0',
    scope: 'character',
    name: 果.卡.character.name + ' · galgame 前端',
    entryFile: 'index.html',
    bindings: [{ target: 'root', entryFile: 'index.html', view: 'chat' }],
    config: { 起点: 果.页面图.起点, 节点数: 果.页面图.节点.length, 变量数: 果.页面图.变量.length },
  }
  const 全部 = [['eleckoi.frontend.json', Buffer.from(JSON.stringify(清单, null, 2), 'utf8')], ...文件们]
  const zip = 打包zip(全部)
  const zip路径 = join(页面, 'galgame-前端.zip')
  writeFileSync(zip路径, zip)
  console.log('页面工程已就绪：' + 页面)
  console.log('  assets/graph.json     节点 ' + 果.页面图.节点.length + ' · 连线 ' + 果.页面图.连线.length + ' · 变量 ' + 果.页面图.变量.length)
  console.log('  assets/manifest.json  立绘 ' + Object.keys(果.素材清单.chars || {}).length + ' · 场景 ' + Object.keys(果.素材清单.scene || {}).length)
  console.log('  assets/卡.json        ' + (JSON.stringify(果.卡).length / 1024).toFixed(1) + ' KB（可以导入 ElecKoi）')
  console.log('  galgame-前端.zip      ' + 全部.length + ' 个文件 / ' + (zip.length / 1024).toFixed(1) + ' KB（角色前端，导入即可用）')

  /* ============================================================
     **打完立刻比一遍。**
     ------------------------------------------------------------
     这个包是给别人导入的：差一个字节都可能出怪事（旧版 index.html、
     少了 记录.js 就没有回看落盘）。而「我记得打过了」不是证据 ——
     比过才算证据。比不过就**把结果回给调用方**（CLI 那边据此给退出码 1，
     工作台那边据它在清单里写明「这次没验过」）。
     ============================================================ */
  const 过 = 跑一遍(zip路径, 页面)
  return { zip路径: zip路径, 页面: 页面, 全部: 全部, 果: 果, 过: 过 }
}

/* ---------- 命令行 ---------- */
function 主() {
  const 工程 = process.argv[2] || join(import.meta.dirname, '例子', '茶棚初见')
  const 页面 = resolve(process.argv[3] || join(import.meta.dirname, '..', '页面'))
  const 果 = 打包(工程, 页面)
  if (!果.过) { console.log('✗ 这次打包不算成功：上面的包与 页面/ 源文件对不上'); process.exitCode = 1 }

  /* ============================================================
     **交付副本：再往会被打包的位置写一份。**
     ------------------------------------------------------------
     为什么不能只让导出路由读 页面/：
       工作台在**生产环境**是从 plugin/工作室/ 跑的（那一份由 build-plugin.mjs
       从根目录同步过去），而 galgame前端项目/ **整个目录不在同步清单里**。
       路由一旦只读 galgame前端项目/页面/…，开发机上一切正常、
       别人装了插件就找不到文件 —— 这正是错题本 E-058 记的那类事故。

     （2026-10-17 起这条只是兜底：工作台已经能按当前工程现编，
       见 server.mjs 的 现编前端()。这一份留给「编译链不在」的老环境。）

     文件名**必须 ASCII**：静态/导出路径不做 URL 解码，中文名会 404（E-018）。

     只从「正本那个 页面 目录」生成副本：拿临时目录跑打包做实验时，
     别把实验产物写进交付位（不然下次真导出就发错东西）。
     ============================================================ */
  const 正本页面 = resolve(join(import.meta.dirname, '..', '页面'))
  if (页面 !== 正本页面) {
    console.log('（这次打的是 ' + 页面 + ' —— 不是正本目录，交付副本没动）')
  } else {
    const 交付 = resolve(join(import.meta.dirname, '..', '..', 'prototype', '交付'))
    mkdirSync(交付, { recursive: true })
    const 指 = function (b) { return createHash('sha256').update(b).digest('hex') }
    const 抄 = function (源名, 目标名, 必给) {
      const 源 = join(页面, 源名)
      if (!existsSync(源)) { console.log('  ⚠ 交付副本跳过：没有 ' + 源名 + (必给 ? '（导出三件套会少一样）' : '')); return }
      const 字 = readFileSync(源)
      writeFileSync(join(交付, 目标名), 字)
      console.log('  交付副本 ' + 目标名 + '  ' + (字.length / 1024).toFixed(1) + ' KB  sha256 ' + 指(字).slice(0, 16) +
        '（与 ' + 源名 + ' 一致：' + (指(readFileSync(join(页面, 源名))) === 指(字) ? '是' : '不是') + '）')
    }
    console.log('交付副本 → ' + 交付)
    抄('galgame-前端.zip', 'galgame-frontend.zip', true)
    抄('导入说明.md', 'import-guide.md', true)
  }
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/打包.mjs')) 主()
