import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const 列 = x => Array.isArray(x) ? x : []
const 文 = x => typeof x === 'string' ? x.trim() : ''
const 摘要 = x => createHash('sha256').update(x).digest('hex')
const 角色引用 = /^asset:[/][/]([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i
const 封面MIME = /^image[/](?:png|jpeg|webp|gif|avif|bmp|x-icon)$/

function 核工程(当前, 响应) {
  if (响应?.project !== 当前.project || 响应?.vault !== 当前.vault) throw Error('素材核对期间工作室工程已切换')
}

export function 检查普通文本需求({ 配置, 图, 卡, 清单, 需求, 原始状态, 开场, 媒体API }) {
  if (配置.呈现 !== 'normal') return { 纯文本可交付:false, 未登记:[], 源引用:[] }
  const 范围 = 配置.呈现 + '/' + 配置.玩法
  const 引用 = 媒体API.收集引用({
    图, 开场:开场?.enabled === false ? [] : 列(开场?.items),
    条目们:列(原始状态?.entries).filter(x => x.enabled !== false).map(x => ({ 标题:x.title, 正文:x.body }))
  }, 清单, { 范围 })
  const 结构媒体 = !!(
    列(卡?.自动背景?.绑定).length && 卡.自动背景.启用 !== false ||
    列(图?.节点).some(x => 文(x.背景) || x.背景?.素材 || x.视频演出?.码 || x.视频演出?.code) ||
    列(清单?.条目).some(x => 列(x.关联).length && 媒体API.媒体适合当前卡(x,范围))
  )
  return { 纯文本可交付: !列(需求).length && !引用.引用.length && !结构媒体,
    未登记:[...引用.未登记, ...引用.不适用], 源引用:引用.引用, 结构媒体 }
}

export async function 检查宝可梦素材({ 当前, 请求, 工作室根 }) {
  const { project, vault } = 当前
  const scope = 'pokemon/pokemon'
  const [卡读, 开读, 附件] = await Promise.all([
    请求('/api/card'), 请求('/api/openings'),
    请求('/api/role-assets?' + new URLSearchParams({project,vault}))
  ])
  for (const r of [卡读,开读,附件]) 核工程(当前,r)
  const 模组 = 卡读.card?.战斗模组
  const 缺项 = [], 已绑定 = []
  const 返回 = () => ({ 完成:缺项.length === 0, 缺项, 已绑定, 生图交接:[],
    素材模式: 已绑定.length ? '原作素材与已选的角色库附件' : '原作内置素材' })
  const 缺 = (位置, 类别, 原因) => 缺项.push({ 位置, 类别, 原因 })
  if (!['pokemon','宝可梦'].includes(模组?.模式) || 模组.启用 === false || 附件.scope !== scope) {
    缺('作品', '专用素材', '当前工程没有启用与模板一致的宝可梦素材范围')
    return 返回()
  }

  const 预定 = []
  if (开读.openings?.enabled !== false) for (const x of 列(开读.openings?.items)) {
    if (x.pokemon?.公开 === false) continue
    for (const [字段, 类别] of [['封面','开场封面'],['开场视频','开场视频']]) {
      const 地址 = 文(x.pokemon?.[字段])
      if (地址) 预定.push({ 位置:x.id, 类别, 地址 })
    }
  }
  const OP = 模组.首胜OP
  if (OP?.启用 === true || OP?.开启 === true) {
    const 地址 = 文(OP.嵌入地址 || OP.embedUrl || OP.url)
    if (地址) 预定.push({ 位置:'首战胜利', 类别:'首胜 OP', 地址 })
    else 缺('首战胜利', '首胜 OP', '已开启首胜演出，但没有已选视频')
  }
  if (!预定.length) return 返回()

  const { 读取角色素材, 读角色素材字节 } = await import(pathToFileURL(join(工作室根,'lib-role-assets.mjs')).href)
  const 来源卡 = await readFile(join(vault,'来源卡.json'),'utf8').then(JSON.parse,e => {
    if (e.code !== 'ENOENT') throw e
  })
  const 现库 = 读取角色素材(vault,join(project,'media'),来源卡?.format === 'eleckoi.character-card' ? 来源卡 : null)
  if (现库.revision !== 附件.revision) throw Error('宝可梦角色素材已变化，请重新读取')
  const 前端 = 来源卡?.frontends
  const 选中 = 列(前端?.projects).find(p => p.id === 前端.selectedProjectId)
  for (const 项 of 预定) {
    const id = 角色引用.exec(项.地址)?.[1].toLowerCase()
    const 图 = 项.类别 === '开场封面'
    if (!id) {
      缺(项.位置,项.类别,项.类别 === '首胜 OP'
        ? '已有外链设置，当前未核验可访问授权与视频来源'
        : '没有有效的角色素材库引用')
      continue
    }
    const 行 = 现库.items.get(id)
    const 正式 = 行 && ['both',scope].includes(行.scope) &&
      (图 ? 行.type === 'image' && 封面MIME.test(行.mimeType) : 行.type === 'video' && ['video/mp4','video/webm'].includes(行.mimeType))
    let bytes, 依据, 文件
    if (正式) {
      try { bytes = 读角色素材字节(现库,行); 依据 = '当前角色库所选附件，已核对登记摘要'; 文件 = 'asset://' + id }
      catch { /* 允许已绑定的原生前端便携视频继续按原生入口查找。 */ }
    }
    if (!图 && !bytes) {
      const 目录 = 项.类别 === '首胜 OP' ? ['assets/op/'] : ['assets/opening/',
        ...(文(OP?.嵌入地址).toLowerCase() === 项.地址.toLowerCase() ? ['assets/op/'] : [])]
      const 路们 = 目录.flatMap(p => [p + id + '.mp4', p + id + '.webm'])
      const 候选 = 列(选中?.files).find(x => 路们.includes(x.path) && typeof x.content === 'string')
      if (候选) {
        const 值 = Buffer.from(候选.content,'base64')
        if (值.length && 值.toString('base64') === 候选.content) {
          bytes = 值; 文件 = 候选.path; 依据 = '当前所选原生前端项目携带的视频文件'
        }
      }
    }
    if (bytes?.length) 已绑定.push({ 类别:项.类别, 位置:项.位置, 文件, 放置:项.类别,
      来源:{ 可用:true, 素材ID:id, 摘要:摘要(bytes), 依据 } })
    else 缺(项.位置,项.类别,'角色库或当前前端未提供可核实且适用的已选文件')
  }
  return 返回()
}
