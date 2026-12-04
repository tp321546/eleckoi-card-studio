import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// ElecKoi 原创谱曲与程序合成；允许随工作室、随作者的新卡分发。
const 曲目 = [
  { 槽: '日常', id: 'gal-studio-default-bgm-daily', 名称: '广播室午后', 文件: 'gal-bgm-daily.wav',
    哈希: 'd6dc0df76b8e85b7ba96fecfe876d661c90dff2ee79192882a8b919e0dc4c193', 绑定: '标题和日常' },
  { 槽: '特殊', id: 'gal-studio-default-bgm-special', 名称: '细雨过窗', 文件: 'gal-bgm-special.wav',
    哈希: '86b076d02f7c251ba2258beeb4cbf65fb69226ffd77f573eef993ab38da9211b', 绑定: '黄昏、雨景和结局' },
]

export function 准备Gal默认配乐(媒体库, 原清单) {
  let 清单 = 原清单 || 媒体库.新清单()
  const 文件 = []
  for (const 项 of 曲目) {
    if (媒体库.查媒体(清单, 项.id)) continue
    const 路 = 'media/' + 项.文件
    const 数据 = readFileSync(new URL('./prototype/data/galgame-bgm/' + 项.文件, import.meta.url))
    const 哈希 = createHash('sha256').update(数据).digest('hex')
    if (哈希 !== 项.哈希) throw new Error('Gal 默认配乐的随包指纹不符：' + 项.名称)
    const 添加 = 媒体库.新增媒体(清单, {
      id: 项.id, 名称: 项.名称, 类别: 'BGM', 类型: 'file', 文件: 路, 适用: 'galgame',
      原始文件名: 项.名称 + '.wav', 体积: 数据.length, 哈希,
      关联: ['Gal 默认配乐 · ' + 项.绑定],
      说明: 'ElecKoi 原创默认曲。可在媒体库编辑或换文件；节点显式绑定优先。',
    }, { 现在: Date.now() })
    if (!添加.ok) throw new Error('默认配乐登记失败：' + (添加.错误 || []).join('；'))
    清单 = 添加.清单
    if (!添加.复用) 文件.push([路, 数据])
  }
  return { 清单, 文件 }
}

export function 编译Gal默认配乐(素材清单, 原始媒体, 作者图, 页面节点, 作者标题曲) {
  const 表 = 素材清单?.audio?.bgm || {}
  const 配乐 = {}
  for (const { 槽, id } of 曲目) {
    const 条 = 原始媒体?.条目?.find(x => x.id === id && x.类别 === 'BGM')
    if (条 && Object.hasOwn(表, 条.名称) && 表[条.名称]) 配乐[槽] = 条.名称
  }
  const 可播 = 键 => 键 && Object.hasOwn(表, 键) && 表[键]
  const 首曲 = 页面节点.find(n => n.id === 作者图?.起点)?.音乐?.bgm
  const 标题 = 可播(作者标题曲) ? 作者标题曲 : 可播(首曲) ? 首曲 : 配乐.日常
  if (标题) 配乐.标题 = 标题
  if (!配乐.标题 && !配乐.日常 && !配乐.特殊) return null
  const 特殊节点 = new Set((作者图?.节点 || []).filter(n =>
    n.类型 === '结局' || /雨景|下雨|雨夜|雨中|细雨|小雨|大雨|黄昏|夜幕/.test([n.场景, n.标题].filter(Boolean).join(' '))).map(n => n.id))
  配乐.特殊节点 = 页面节点.filter(n => !n.音乐?.bgm && 特殊节点.has(n.id)).map(n => n.id)
  return 配乐
}

