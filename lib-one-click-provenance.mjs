import { createHash } from 'node:crypto'
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const 文 = value => typeof value === 'string' ? value.trim() : ''
const 上限 = 96 * 1024 * 1024
const 支持导入 = /^(?:image\/(?:png|jpeg|webp|gif)|audio\/(?:mpeg|ogg|wav|mp4|flac|aac))$/

// 授权记录从可信宿主或作者启动配置读取，禁止传入模型生成的授权文本。
export function 创建素材来源核验({
  工程, 仓, 媒体目录, 媒体API, 角色素材库, 读角色素材字节,
  授权记录 = [], 原工程素材, 核验已授权外链, 请求, 上传令牌
}) {
  if (!文(工程) || !文(仓)) throw new Error('素材来源核验需要真实工程及仓')
  function 授权({ 分类, ID, 摘要, 链接, 范围 }) {
    return 授权记录.find(row => row.已核实 === true && row.允许成卡 === true &&
      row.工程 === 工程 && row.仓 === 仓 && row.分类 === 分类 && row.ID === ID &&
      (row.范围 === 'both' || row.范围 === 范围) && row.摘要 === 摘要 &&
      (链接 == null || row.链接 === 链接) && 文(row.依据))
  }

  // 只认服务端读出的当前工程清单和已验证的登记摘要，不采信模型草稿。
  const 同工程 = 原工程素材?.工程 === 工程 && 原工程素材?.仓 === 仓
  const 原清单 = 同工程 ? 媒体API.规范清单(原工程素材.清单) : null
  const 原文件 = new Map((原清单?.条目 || []).map(条 => [条.id, 条]))
  const 作者提供 = new Map((同工程 ? (原工程素材.作者提供 || []) : []).map(条 => [条.ID, 条]))
  function 既有依据(条目, 摘要, 范围) {
    const 原 = 原文件.get(条目.id)
    if (!原 || 原.类型 !== 'file' || 原.文件 !== 条目.文件 ||
        !媒体API.媒体适合当前卡(原, 范围)) return ''
    const 提供 = 作者提供.get(原.id)
    if (提供?.摘要 === 摘要) return '作者随本工程提供的文件'
    if (['重导', '续作'].includes(原工程素材.用途) &&
        媒体API.已绑(原) && 原.哈希 === 摘要) return '原工程已绑定文件'
    return ''
  }

  async function 读本地(文件) {
    const 路 = 文(文件).replace(/\\/g, '/')
    const 匹配 = /^(?:vault\/)?media\/(.+)$/.exec(路)
    if (!匹配 || 媒体API.本地路径错('media/' + 匹配[1])) return
    const 根 = await realpath(媒体目录)
    const 目标 = await realpath(resolve(根, 匹配[1]))
    const 相对 = relative(根, 目标)
    if (!相对 || isAbsolute(相对) || 相对 === '..' || 相对.startsWith('..' + sep)) return
    const 资料 = await stat(目标)
    if (!资料.isFile() || !资料.size || 资料.size > 上限) return
    const 字节 = await readFile(目标)
    if (!字节.length || 字节.length > 上限) return
    return 字节
  }

  async function 核实来源({ 条目, 角色素材, 范围, 需求 }) {
    try {
      if (角色素材) {
        const 实际 = 角色素材库?.items?.get(角色素材.id)
        if (!实际 || 实际.hash !== 角色素材.hash || 实际.scope !== 角色素材.scope ||
            !['both', 范围].includes(实际.scope)) return null
        const 权 = 授权({ 分类: '角色素材', ID: 实际.id, 摘要: 实际.hash, 范围 })
        if (!权 || !支持导入.test(实际.mimeType) || !实际.size || 实际.size > 上限) return null
        const 字节 = await 读角色素材字节(角色素材库, 实际)
        if (字节.length !== 实际.size || sha256(字节) !== 实际.hash) return null
        return { 可用: true, 依据: 权.依据, 摘要: 实际.hash }
      }
      if (!条目 || !媒体API.媒体适合当前卡(条目, 范围)) return null
      if (条目.类型 === 'link') {
        if (!/^https:\/\//i.test(条目.文件) || !核验已授权外链) return null
        const 记录 = 授权({ 分类: '外链', ID: 条目.id, 摘要: 条目.哈希, 链接: 条目.文件, 范围 })
        if (!记录 || await 核验已授权外链(条目.文件, 记录) !== true) return null
        return { 可用: true, 依据: 记录.依据 }
      }
      const 字节 = await 读本地(条目.文件)
      if (!字节) return null
      const 摘要 = sha256(字节)
      if (文(条目.哈希) && 条目.哈希 !== 摘要) return null
      const 本工程依据 = 既有依据(条目, 摘要, 范围)
      if (本工程依据) return { 可用: true, 依据: 本工程依据, 摘要 }
      const 角色ID = 文(需求?.角色素材ID)
      const 记录 = 授权({ 分类: '工程媒体', ID: 条目.id, 摘要, 范围 }) ||
        (角色ID && 授权({ 分类: '角色素材', ID: 角色ID, 摘要, 范围 }))
      return 记录 ? { 可用: true, 依据: 记录.依据, 摘要 } : null
    } catch (error) {
      if (['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) return null
      throw error
    }
  }

  const 导入角色素材 = typeof 请求 === 'function' && 文(上传令牌) ? async ({ 角色素材, 范围 }) => {
    const 来源 = await 核实来源({ 角色素材, 范围 })
    if (!来源) return null
    const 实际 = 角色素材库.items.get(角色素材.id)
    const 字节 = await 读角色素材字节(角色素材库, 实际)
    if (字节.length !== 实际.size || sha256(字节) !== 来源.摘要) return null
    const 写入 = await 请求('/api/media', {
      scope: { project: 工程, vault: 仓, type: 'one-click-card' },
      token: 上传令牌, name: 实际.name,
      dataUrl: 'data:' + (实际.mimeType === 'audio/mp4' ? 'audio/m4a' : 实际.mimeType) + ';base64,' + 字节.toString('base64')
    })
    if (写入?.ok !== true || 写入.bytes !== 字节.length || !/^media\//.test(文(写入.path))) return null
    return { 文件: 写入.path, 哈希: 来源.摘要, 体积: 字节.length }
  } : undefined

  return { 核实来源, 导入角色素材 }
}

