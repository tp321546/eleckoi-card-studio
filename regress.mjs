const base = 'http://127.0.0.1:7317'
const before = (await (await fetch(base + '/api/raw?short=I7')).json()).markdown
await fetch(base + '/api/update', { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ short: 'I7', patch: { digest: '祖传之剑，剑身嵌星辰砂，与星辰契约同源。' } }) })
const after = (await (await fetch(base + '/api/raw?short=I7')).json()).markdown
const bodyOf = (t) => t.split('---')[2].trim()
console.log('改前正文 ' + bodyOf(before).length + ' 字，改后 ' + bodyOf(after).length + ' 字 -> ' + (bodyOf(after).length > 10 ? '正文保住了 OK' : '正文又丢了 FAIL'))
