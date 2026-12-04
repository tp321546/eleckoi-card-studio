import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const sources = ['制作区.js', '媒体清单.js', '演出素材.js', '人物词条规范.js']
  .map(name => readFileSync(new URL('./prototype/' + name, import.meta.url), 'utf8'))
const 规范沙箱 = vm.createContext({})
规范沙箱.window = 规范沙箱
vm.runInContext(sources.at(-1), 规范沙箱)
const 人物规范 = 规范沙箱.人物词条规范

export function 读取普通人物标签库(card) {
  const 模板 = String(card?.制作区?.模板 || '')
  if (/^(gal-|pokemon-)/.test(模板) || card?.战斗模组?.模式 === 'pokemon') return null
  return [...new Set(人物规范.标签库(card?.关系阶段表现 || {})
    .filter(词 => 词.length <= 12 && !/[<>?？,，、\/／；;\s]/u.test(词)))]
}

export function 普通人物制作要求(词库) {
  return Array.isArray(词库) ? 人物规范.普通制作提示(词库) : ''
}

export function 普通模型人物正文(正文, 词库) {
  return Array.isArray(词库) ? 人物规范.普通生成正文(正文, 词库) : 正文
}

// 只生成新工程的呈现格式；不把普通/Galgame格式套到宝可梦专用前端。
export function 初始呈现格式(card, graph, config) {
  if (config.呈现 === 'pokemon') return []
  const info = JSON.parse(JSON.stringify(card))
  if (!info.制作区 || info.制作区.模板 !== config.模板) throw new Error('创建模板设置缺失')
  info.制作区.确定 = true
  const context = vm.createContext({CARDINFO: info, STORY: {图: graph}, CARD: {entries: []}})
  context.window = context
  for (const source of sources) vm.runInContext(source, context)
  const gal = config.呈现 === 'galgame'
  const performance = context.演出素材.格式节(gal, graph, null)
  if (!performance) throw new Error('未能生成初始呈现格式')
  /* 新工程写进「输出格式规定」的这一节是给模型/程序读的，不是正文模板；
     用面向模型的措辞，避免再把「每个角色初次登场照写/照抄」带进提示词。 */
  const person = context.人物词条规范.格式附文本(gal ? 'galgame' : '普通卡', [], { 面向模型: true })
  const entries = [{title: '输出格式规定', body: performance + (person ? '\n\n' + person : '')}]
  if (gal && info.输出窗口模式 === '追加') {
    entries.push({title: '输出格式规定（新窗口）',
      body: context.演出素材.第二窗口格式('追加', performance, '多窗口追加（旧块黑屏）')})
  }
  return entries.map((entry, index) => ({...entry, id: 'initial-format-' + (index + 1),
    short: 'CF' + (index + 1), board: 'concept', sub: 'code', flags: ['always', 'public'],
    importance: 5, aliases: [], digest: 'AI 每轮照着写的输出格式（自动维护）'}))
}
