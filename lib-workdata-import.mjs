import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// 文件名和内容已通过工作数据包清单校验。素材和设定整组替换，
// 其余文件逐个覆盖，保留未列入包中的作者文件。
export function 覆盖工程包(工程, 文件, 备份工程, 生成运行卡) {
  const 整组 = ['media', 'vault/entries']
  const 运行卡 = 'vault/runtime-card.json'
  const 固定目录 = ['vault','vault/params','vault/.trash','runtime',...整组]
  const 保留路径 = [...固定目录, 运行卡]
  const 目录 = new Set(固定目录)
  const 单件 = []
  const 内容 = []
  const 状态 = p => lstatSync(p, {throwIfNoEntry:false})
  if (!状态(工程)?.isDirectory()) throw new Error('当前工程目录不可用')
  for (const f of 文件) {
    const 路 = f.路, 小写 = 路.toLowerCase()
    if (小写 === 运行卡 || 小写.startsWith('runtime/') || 小写.startsWith('vault/.trash/')) continue
    for (const 保留 of 保留路径) {
      if ((小写 === 保留 || 小写.startsWith(保留 + '/')) && !(路 === 保留 || 路.startsWith(保留 + '/'))) {
        throw new Error('工程目录大小写不一致：' + 路)
      }
    }
    if (固定目录.includes(路) || 路.startsWith(运行卡+'/')) throw new Error('文件与工程目录冲突：' + 路)
    内容.push(f)
    if (整组.some(d=>路.startsWith(d+'/'))) continue
    单件.push(f)
    for (let d=dirname(路); d!=='.'; d=dirname(d)) 目录.add(d.split('\\').join('/'))
  }
  const 所需目录 = [...目录].sort((a,b)=>a.split('/').length-b.split('/').length)
  for (const 路 of 所需目录) {
    const s=状态(join(工程,路))
    if (s && !s.isDirectory()) throw new Error('当前工程中此位置不是目录：' + 路)
  }
  for (const 路 of [运行卡,...单件.map(f=>f.路)]) {
    const s=状态(join(工程,路))
    if (s && !s.isFile()) throw new Error('当前工程中此位置不是普通文件：' + 路)
  }

  const 暂存=mkdtempSync(join(dirname(工程),'.bundle-'))
  const 新=join(暂存,'new'), 旧=join(暂存,'old')
  const 已装=[], 已移=[], 已建=[]
  let 备份='', 留作恢复=false
  function 移开(路) {
    const 从=join(工程,路), 到=join(旧,路)
    if (!状态(从)) return
    mkdirSync(dirname(到),{recursive:true})
    renameSync(从,到)
    已移.push(路)
  }
  try {
    for (const 路 of 整组) mkdirSync(join(新,路),{recursive:true})
    for (const {路,字节} of 内容) {
      const 到=join(新,路)
      mkdirSync(dirname(到),{recursive:true})
      writeFileSync(到,字节,{flag:'wx'})
    }
    备份=备份工程()
    const 安装=[...整组]
    for (const {路,字节} of 单件) {
      const 首段=路.split('/')[0]
      if (/^\.backup-/i.test(首段) && existsSync(join(工程,首段))) {
        const 目标=join(工程,路)
        if (状态(目标)?.isFile() && readFileSync(目标).equals(字节)) continue
        throw new Error('包内历史备份与本工程同名，请导入为新工程以保留两份：' + 首段)
      }
      安装.push(路)
    }
    for (const 路 of 所需目录) {
      if (整组.includes(路)) continue
      const 到=join(工程,路)
      if (!状态(到)) { mkdirSync(到); 已建.push(到) }
    }
    for (const 路 of 安装) {
      移开(路)
      const 到=join(工程,路)
      renameSync(join(新,路),到)
      已装.push(到)
    }
    移开(运行卡)
    已装.push(join(工程,运行卡))
    if (!生成运行卡()) throw new Error('生成运行卡失败')
    return 备份
  } catch (错误) {
    try {
      for (const 到 of 已装.reverse()) rmSync(到,{recursive:true,force:true,maxRetries:3})
      for (const 路 of 已移.reverse()) renameSync(join(旧,路),join(工程,路))
      for (const 到 of 已建.reverse()) rmdirSync(到)
      if (备份) rmSync(join(工程,备份),{recursive:true,force:true,maxRetries:3})
    } catch (恢复错) {
      留作恢复=true
      throw new Error(错误.message + '；恢复中断：' + 恢复错.message + '。旧文件在 ' + 旧 + '，备份在 ' + join(工程,备份))
    }
    throw 错误
  } finally {
    if (!留作恢复) {
      try { rmSync(暂存,{recursive:true,force:true,maxRetries:3}) }
      catch (e) { console.warn('工程包暂存目录待清理：',暂存,e.message) }
    }
  }
}
