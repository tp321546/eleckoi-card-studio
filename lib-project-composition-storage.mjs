import {
  existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync, linkSync,
} from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'

const stateFiles = {
  card:'card.json', graph:'storymap.json', vars:'variables.json', regex:'regex.json',
  creation:'creation.json', archive:'composition-profiles.json',
}
const journalName = '.composition-transaction.json'
const journalFiles = new Set([...Object.values(stateFiles),journalName])
const entryPath = /^entries\/[^/:\\]+\/[^/:\\]+\/[^/:\\]+\.md$/

function safe(root,name) {
  if (typeof name!=='string' || (!journalFiles.has(name) && !entryPath.test(name)) ||
      name.split('/').some(part=>part==='.' || part==='..')) throw new Error('无效的作品配置数据路径')
  const target = resolve(root,name)
  if (!target.startsWith(resolve(root)+sep)) throw new Error('作品配置路径超出工程')
  for (let cursor = target; cursor !== resolve(root); cursor = dirname(cursor)) {
    if (existsSync(cursor) && lstatSync(cursor).isSymbolicLink()) throw new Error('作品配置数据不能通过符号链接写入')
  }
  return target
}

function read(root,name) {
  const file = safe(root,name)
  return existsSync(file) ? readFileSync(file,'utf8') : null
}

function atomic(path,value) {
  mkdirSync(dirname(path),{recursive:true})
  const temp = path+'.'+randomUUID()+'.tmp'
  try {
    writeFileSync(temp,value,{encoding:'utf8',flag:'wx'})
    renameSync(temp,path)
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}

function publishJournal(path,summary) {
  const payload = JSON.stringify(summary)
  const temp=path+'.'+randomUUID()+'.tmp'
  try {
    writeFileSync(temp,payload,{encoding:'utf8',flag:'wx'})
    // 建立事务文件时拒绝覆盖另一个进程已发布的事务；Android SELinux 禁止 link(2) 时回退到 wx 独占创建。
    try {
      linkSync(temp,path)
    } catch (e) {
      if (e && (e.code === 'EACCES' || e.code === 'EPERM' || e.code === 'ENOSYS' || e.code === 'EXDEV' || e.code === 'EOPNOTSUPP')) {
        writeFileSync(path,payload,{encoding:'utf8',flag:'wx'})
      } else {
        throw e
      }
    }
  } finally {
    if (existsSync(temp)) unlinkSync(temp)
  }
}

function assign(root,name,value) {
  const path = safe(root,name)
  if (value === null) {
    if (existsSync(path)) unlinkSync(path)
  } else {
    atomic(path,value)
  }
}

function rollback(root,journal) {
  for (const [name,value] of journal.before) assign(root,name,value)
  unlinkSync(safe(root,journalName))
}

export function 恢复未完成组合事务(root) {
  if (!root) return true
  const text = read(root,journalName)
  if (!text) return true
  const journal = JSON.parse(text)
  if (!Number.isSafeInteger(journal.pid) || !Array.isArray(journal.before)) {
    throw new Error('作品组合事务记录无效，无法继续读写该工程')
  }
  if (journal.pid !== process.pid) {
    try { process.kill(journal.pid,0); return false }
    catch (e) { if (e.code!=='ESRCH') return false }
  }
  rollback(root,journal)
  return true
}

export function 读取作品组合快照(root,entries) {
  const raw = Object.fromEntries(Object.entries(stateFiles).map(([key,path])=>[key,read(root,path)]))
  const state = Object.fromEntries(Object.entries(raw).map(([key,text])=>[key,text===null?null:JSON.parse(text)]))
  if (!state.card) state.card={format:'eleckoi-card-studio/card',version:1}
  if (!state.graph) state.graph={format:'eleckoi-card-studio/storymap',version:1,节点:[],连线:[]}
  return {...state,entries:entries.map(({entry,path})=>({
    entry,path,text:read(root,path)
  }))}
}

export function 保存作品组合计划(root,current,plan) {
  const changes = new Map(Object.entries(stateFiles)
    .map(([key,name])=>[name,JSON.stringify(plan[key],null,2)+'\n']))
  const next = new Map(plan.entries.map(row=>[row.path,row.text]))
  const old = new Map(current.entries.map(row=>[row.path,row.text]))
  for (const [name,text] of next) {
    if (typeof text!=='string') throw new Error('无法读取计划内的词条')
    if (old.get(name)!==text) changes.set(name,text)
  }
  for (const name of old.keys()) if (!next.has(name)) changes.set(name,null)
  for (const [name,value] of [...changes]) if (read(root,name)===value) changes.delete(name)
  if (!changes.size) return
  const before = [...changes.keys()].map(name=>[name,read(root,name)])
  const record = {pid:process.pid,before}
  publishJournal(safe(root,journalName),record)
  try {
    for (const [name,value] of changes) assign(root,name,value)
    unlinkSync(safe(root,journalName))
  } catch (e) {
    rollback(root,record)
    throw e
  }
}

