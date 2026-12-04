/* ============================================================
   作用域扫描.mjs · 找出「同一个函数里 `var` 了同一个名字」
   ------------------------------------------------------------
   **为什么单独写一个。**

   踩过一次很难查的：文件里两处 `var 快照` —— 一处是开场从盒子里读的，
   另一处是后面某个小功能自己用的。因为 `var` 只认函数不认块，
   后一句执行时**把前面读到的值清空了**。不报错、不崩、不警告，
   只是「值莫名其妙是空的」。（LESSONS E-086）

   **判据必须窄。** 不同函数里同名 `var` 是家常便饭（盒、文、果、h…），
   拿它去报就是一堆假警报 —— 而假警报会让人学会忽略整个检查。
   （第一版就是按「文件里出现过两次」报的，一张卡报出三十个名字，全是假的。）

   做法：带字符串 / 注释感知地扫一遍，真的算一遍「每个声明属于哪个函数」。
     · 引号里的 { } 不算，注释里的不算
     · 见到 function 或 => 就记住「下一个 { 是函数体」
     · { 入栈、} 出栈；每个 var 声明看栈里最内层的函数体是谁
     · 同一个函数体里同一个名字 var 两次 → 报

   **不追求 100% 精确**：只要求「报出来的都是真的」。宁可漏，不可误报。
   ============================================================ */

const 单引号 = String.fromCharCode(39)
const 双引号 = String.fromCharCode(34)
const 反引号 = String.fromCharCode(96)
const 反斜 = String.fromCharCode(92)
const 星 = String.fromCharCode(42)
const 斜 = String.fromCharCode(47)
const 换行 = String.fromCharCode(10)
const 标识 = /[A-Za-z0-9_$\u4e00-\u9fa5]/

export function 查重复声明(源) {
  const 文 = String(源 || '')
  let 态 = '码'
  const 栈 = []
  let 待函数 = false
  let 函数号 = 0
  let 等名字 = false
  let 缓冲 = ''
  const 见过 = new Map()       /* 名字 → [函数号…] */
  const 报 = []

  const 收词 = (词) => {
    if (!词) return
    if (词 === 'function') 待函数 = true
    else if (等名字) { 等名字 = false; 记名(词) }
    else if (词 === 'var' || 词 === 'let' || 词 === 'const') 等名字 = true
    /* let / const 是块级的，同一个块里重复是语法错（node --check 会拦），
       不同块里重名是合法的 —— 所以这里只对 var 判重。 */
    if (词 !== 'var' && (词 === 'let' || 词 === 'const')) 等名字 = false
  }
  const 记名 = (名) => {
    if (!名 || 名 === 'var') return
    let 域 = 0
    for (let i = 栈.length - 1; i >= 0; i -= 1) if (栈[i].是函数) { 域 = 栈[i].号; break }
    const 旧 = 见过.get(名)
    if (!旧) { 见过.set(名, [域]); return }
    if (旧.indexOf(域) >= 0) 报.push({ 名, 函数号: 域, 第几次: 旧.length + 1 })
    else 旧.push(域)
  }

  for (let i = 0; i < 文.length; i += 1) {
    const c = 文[i]
    const 下 = 文[i + 1]
    if (态 === '码') {
      if (c === 斜 && 下 === 斜) { 收词(缓冲); 缓冲 = ''; 态 = '行注'; i += 1; continue }
      if (c === 斜 && 下 === 星) { 收词(缓冲); 缓冲 = ''; 态 = '块注'; i += 1; continue }
      if (c === 单引号 || c === 双引号 || c === 反引号) {
        收词(缓冲); 缓冲 = ''
        态 = (c === 单引号) ? '单' : ((c === 双引号) ? '双' : '模')
        continue
      }
      if (标识.test(c)) { 缓冲 += c; continue }
      if (缓冲) { 收词(缓冲); 缓冲 = '' }
      if (c === '{') {
        if (待函数) { 函数号 += 1; 栈.push({ 是函数: true, 号: 函数号 }); 待函数 = false }
        else 栈.push({ 是函数: false, 号: 0 })
        continue
      }
      if (c === '}') { 栈.pop(); continue }
      if (c === '=' && 下 === '>') { 待函数 = true; i += 1; continue }
      continue
    }
    if (态 === '行注') { if (c === 换行) 态 = '码'; continue }
    if (态 === '块注') { if (c === 星 && 下 === 斜) { 态 = '码'; i += 1 } continue }
    if (c === 反斜) { i += 1; continue }
    if ((态 === '单' && c === 单引号) || (态 === '双' && c === 双引号) || (态 === '模' && c === 反引号)) 态 = '码'
  }
  return 报
}
