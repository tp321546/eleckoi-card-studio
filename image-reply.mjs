import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { request } from 'node:http'
import { setTimeout as 等待 } from 'node:timers/promises'

const [动作, 地址, id, 槽, 领件指纹, 文件, 确认] = process.argv.slice(2)
if (!['list','return'].includes(动作) || !地址 || !id) throw new Error('需要 list 地址 任务ID 或 return 地址 任务ID 素材位 任务指纹 GPT输出PNG [transparent]')
const url = new URL(地址)
if (url.protocol !== 'http:' || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) || url.username || url.password) throw new Error('只支持本机工作室地址')
const 路 = new URL('/api/ai/one-click-card',url)
路.searchParams.set('id',id)
路.searchParams.set('图像待办','1')
const headers = { 'x-eleckoi-local-image-reply': '1' }
function 请求(body) {
  const 数据 = body ? JSON.stringify(body) : undefined
  return new Promise((resolve, reject) => {
    const req = request(路, { method:body ? 'POST' : 'GET', headers: { ...headers,
      ...(数据 ? { 'content-type':'application/json', 'content-length':Buffer.byteLength(数据) } : {}) } }, res => {
      const 块 = []
      res.on('error', reject)
      res.on('data', chunk => 块.push(chunk))
      res.on('end', () => {
        try {
          const j = JSON.parse(Buffer.concat(块).toString('utf8'))
          if (res.statusCode !== 200 || j.ok !== true) throw Object.assign(new Error(j.error || '工作室拒绝请求'), {status:res.statusCode})
          resolve(j)
        } catch (error) { reject(error) }
      })
    })
    req.setTimeout(30000, () => req.destroy(new Error('本机工作室未响应')))
    req.on('error', reject)
    req.end(数据)
  })
}
const 当前 = await 请求()
if (动作 === 'list') console.log(JSON.stringify(当前.待办,null,2))
else {
  const 项 = 当前.待办.find(x => x.素材位 === 槽 && x.任务指纹 === 领件指纹)
  if (!项 || !文件) throw new Error('缺当前槽位或 GPT 输出 PNG')
  const b = await readFile(文件)
  const { 工程, 仓, 范围, 素材位, 任务指纹 } = 项
  const 内容 = { id, 图像返还: { 工程, 仓, 范围, 素材位, 任务指纹, png:b.toString('base64'),
    摘要:createHash('sha256').update(b).digest('hex'), 透明背景已核对: 确认 === 'transparent' } }
  const 限时 = Date.now() + 10 * 60_000
  for (;;) {
    try {
      console.log(JSON.stringify(await 请求(内容),null,2))
      break
    } catch (error) {
      if (error.status !== 409 || !error.message.startsWith('任务正在保存') || Date.now() >= 限时) throw error
      do { await 等待(3000) } while (Date.now() < 限时 && (await 请求()).执行中)
    }
  }
}

