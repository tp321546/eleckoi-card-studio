/* ============================================================
   作品标识 · 同一张卡跨宿主的稳定身份
   ------------------------------------------------------------
   为什么不能继续用宿主角色 ID：同一张 PNG 重新导入后，宿主会分配新的
   characterId（实测 character-d4e8ae36… → character-240c15c8…），
   玩家存档若只存这个 ID，就会被判成另一张卡。

   为什么不用内容指纹当唯一身份：内容指纹要决定「哪些内容算内容」，
   排除 frontends / 素材正文后，两份同名工程只要只差这些被排除的部分，
   就会得到同一个标识。内容相同不等于同一件作品，内容不同也不等于
   换了一件作品（改一个字仍是同一张卡）。

   现在的规则（2026-11-23 整改）：
     · 每个工程有自己的持久 UUID，存 `vault/作品标识.json`；
     · 新建工程发一个新 UUID，重新打开沿用文件里的；
     · 导出时把该工程 UUID 固化进卡（根键 `作品标识`）和前端页面；
     · 导入带 `作品标识` 的卡到新工程时沿用卡里的 UUID；
       旧卡没有标识才给新工程发一个新的；
     · 另存为是整目录副本，按现有工程语义保留同一个 UUID；
     · 卡名、内容、时间都不参与身份；不再计算内容指纹；
     · 前端只读导出时固化的值，不在宿主里重算。
   ============================================================ */
import { randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const 格式 = 'eleckoi.work-identity/v1'
const 标识前缀 = 'eleckoi.work.v1:'
const 标识文件名 = '作品标识.json'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function 文(v) { return v == null ? '' : String(v) }
function 是对象(v) { return !!v && typeof v === 'object' && !Array.isArray(v) }

function 规整(value) {
  let id = ''
  if (typeof value === 'string') id = value.trim()
  else if (是对象(value)) id = 文(value.作品id != null ? value.作品id : value.workId).trim()
  if (!id) return null
  if (!id.startsWith(标识前缀)) {
    if (UUID.test(id)) id = 标识前缀 + id
    else return null
  }
  const uuid = id.slice(标识前缀.length)
  if (!UUID.test(uuid)) return null
  return { 格式: 格式, 作品id: 标识前缀 + uuid.toLowerCase() }
}

function 标识文件(工程目录) {
  return join(工程目录, 'vault', 标识文件名)
}

export function 新作品标识() {
  return { 格式: 格式, 作品id: 标识前缀 + randomUUID() }
}

export function 规范作品标识(value) {
  return 规整(value)
}

/* 只认导出卡里固化过的根键；没有就返回 null，不拿内容现算。 */
export function 作品标识自卡(卡) {
  if (!是对象(卡)) return null
  return 规整(卡.作品标识) || 规整(卡.work_identity) || 规整(卡.workIdentity)
}

export function 作品标识入卡(卡, 标识) {
  const 规 = 规整(标识) || 作品标识自卡(卡)
  if (!是对象(卡) || !规) return 卡
  return { ...卡, 作品标识: 规 }
}

export function 读取工程作品标识(工程目录) {
  if (!工程目录) return null
  try { return 规整(JSON.parse(readFileSync(标识文件(工程目录), 'utf8'))) }
  catch (e) { return null }
}

export function 写入工程作品标识(工程目录, 标识) {
  const 规 = 规整(标识)
  if (!工程目录 || !规) return null
  const 路 = 标识文件(工程目录)
  mkdirSync(dirname(路), { recursive: true })
  const 临时 = 路 + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(临时, JSON.stringify(规, null, 2) + '\n', 'utf8')
    renameSync(临时, 路)
  } finally {
    try { if (existsSync(临时)) rmSync(临时, { force: true }) } catch (e) {}
  }
  return 规
}

/* 工程初始化与重复导出共用：文件里有就原样用；没有才落候选或新 UUID。
   候选必须带作品id，且只在文件缺位时使用 —— 已有工程身份永不被覆盖。 */
export function 确保工程作品标识(工程目录, 候选) {
  const 已有 = 读取工程作品标识(工程目录)
  if (已有) return 已有
  const 规 = 规整(候选) || 新作品标识()
  const 路 = 标识文件(工程目录)
  mkdirSync(dirname(路), { recursive: true })
  const 文本 = JSON.stringify(规, null, 2) + '\n'
  const 临时 = 路 + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(临时, 文本, 'utf8')
    try {
      /* 硬链接发布：文件只能被创建一次，且读到的永远是完整内容。 */
      linkSync(临时, 路)
      return 规
    } catch (e) {
      if (e && (e.code === 'EACCES' || e.code === 'EPERM' || e.code === 'ENOSYS' || e.code === 'EXDEV' || e.code === 'EOPNOTSUPP')) {
        /* Android SELinux 沙盒禁止 link(2) 硬链接：回退到 O_CREAT|O_EXCL 独占创建，原子且跨平台可用。 */
        try {
          writeFileSync(路, 文本, { encoding: 'utf8', flag: 'wx' })
          return 规
        } catch (e2) {
          if (e2 && e2.code === 'EEXIST') {
            const 现在 = 读取工程作品标识(工程目录)
            if (现在) return 现在
            renameSync(临时, 路)
            return 规
          }
          throw e2
        }
      }
      if (e && e.code === 'EEXIST') {
        const 现在 = 读取工程作品标识(工程目录)
        if (现在) return 现在
        /* 文件在但内容读不出来：原子替换成这次的身份，避免导出被坏文件卡死。 */
        renameSync(临时, 路)
        return 规
      }
      throw e
    }
  } finally {
    try { if (existsSync(临时)) rmSync(临时, { force: true }) } catch (e) {}
  }
}

/* 兼容旧调用点：不再从卡内容生成指纹，只取卡里已经固化的标识。 */
export function 生成作品标识(卡) {
  return 作品标识自卡(卡)
}
