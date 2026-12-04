/* 照 HTML 规范的 script-data 状态机抠 <script> 段，逐段语法检查。
   浏览器就是这么解析的 —— 只有按它的规则走，才看得出「哪个脚本被切了」。 */
import fs from 'node:fs'

const 路 = process.argv[2]
const s = fs.readFileSync(路, 'utf8')

function 抽脚本(src) {
  const 果 = []
  let i = 0
  while (i < src.length) {
    const 开 = src.indexOf('<script', i)
    if (开 < 0) break
    /* 开标签的 '>' */
    let j = 开 + 7
    while (j < src.length && src[j] !== '>') j += 1
    if (j >= src.length) break
    const 属性 = src.slice(开 + 7, j)
    const 内容起 = j + 1
    /* 进 script data 状态 */
    let k = 内容起
    let 状态 = 'data'      /* data | escaped | double */
    let 止 = -1
    while (k < src.length) {
      if (状态 === 'data') {
        if (src.startsWith('</script', k) || src.startsWith('</SCRIPT', k) || src.startsWith('</Script', k)) {
          /* 后面必须是空白、/ 或 > */
          const 后 = src[k + 8]
          if (后 === '>' || 后 === undefined || /[\s\/]/.test(后)) { 止 = k; break }
        }
        if (src.startsWith('<!--', k)) { 状态 = 'escaped'; k += 4; continue }
        k += 1
      } else if (状态 === 'escaped') {
        if (src.startsWith('-->', k)) { 状态 = 'data'; k += 3; continue }
        if (src.startsWith('<script', k)) { 状态 = 'double'; k += 7; continue }
        if (src.startsWith('</script', k)) { 状态 = 'data'; k += 8; continue }
        k += 1
      } else {
        if (src.startsWith('</script', k)) { 状态 = 'escaped'; k += 8; continue }
        k += 1
      }
    }
    if (止 < 0) { 止 = src.length }
    /* 找闭标签的 '>' */
    let 闭尾 = 止
    while (闭尾 < src.length && src[闭尾] !== '>') 闭尾 += 1
    const 文 = src.slice(内容起, 止)
    const 是模块 = /type\s*=\s*["']?module/i.test(属性)
    果.push({ 起: 开, 内容起, 止, 属性: 属性.trim(), 文, 是模块, 上游状态: 状态 })
    i = Math.min(闭尾 + 1, src.length)
    if (闭尾 <= 止) break
  }
  return 果
}

const 脚们 = 抽脚本(s)
console.log('文件 ' + s.length + ' 字，抠出 ' + 脚们.length + ' 段 <script>')
console.log('')
脚们.forEach((x, i) => {
  const 行 = x.文.split('\n').length
  let 判 = ''
  if (!x.是模块 && x.文.trim()) {
    try { new Function(x.文); 判 = ' ✓ 语法过' }
    catch (e) { 判 = ' ★ ' + String(e.message).slice(0, 120) }
  } else if (x.是模块) 判 = ' (模块，跳过 classic 检查)'
  else 判 = ' (空)'
  console.log('[' + i + '] 位置 ' + x.起 + '\t' + x.文.length + ' 字 / ' + 行 + ' 行\t' + (x.属性 || '(无属性)') + '\t收尾状态 ' + x.上游状态 + 判)
  if (判.indexOf('★') >= 0) {
    const 段 = x.文.split('\n')
    console.log('     头 3 行：' + 段.slice(0, 3).map((l) => JSON.stringify(l.slice(0, 90))).join(' / '))
    console.log('     尾 3 行：' + 段.slice(-3).map((l) => JSON.stringify(l.slice(0, 90))).join(' / '))
  }
})

/* 关键：找「HTML 跑进了脚本里」的迹象 —— 脚本正文里出现成片的标签 */
console.log('')
console.log('═══ 疑似「标签被当脚本跑」的位置 ═══')
脚们.forEach((x, i) => {
  const m = /<[a-z]+\s+[^>]*class\s*=/i.exec(x.文)
  if (m) {
    const 位 = m.index
    console.log('  [' + i + '] 脚本里有标签（偏移 ' + 位 + '）：')
    console.log('      …' + JSON.stringify(x.文.slice(Math.max(0, 位 - 120), 位 + 120)) + '…')
  }
})
