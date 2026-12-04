/* ============================================================
   lib-exe.mjs · 单文件版 exe 的「尾巴负载」格式（唯一真源）
   ------------------------------------------------------------
   格式（和 tools/exe-shared.cs 的 ReadPayload() 必须一致）：

     模板 exe 字节 + "PKPAYLOAD1" + int32LE 负载长度 + 负载（zip）

   **为什么不能只从后往前找最后一个标记**
   ------------------------------------------------------------
   2026-10-19 实测：负载 zip 里包着本仓库的源码（build-plugin 会把
   packcheck.mjs / pack.mjs 等一并拷进「工作室」），而 deflate 的
   stored 块里可能原样出现 "PKPAYLOAD1" 这几个字节。于是「从后往前找
   最后一个标记」会找到**负载里面的假标记**，读出来一个随机长度：

     说 656419879 字节，实际剩 10470528

   真正的标记必须满足：**at + 11 + 4 + len === 文件总长度**（紧贴文件尾）。
   所以找负载时枚举所有标记，只认「长度字段正好接到文件尾」那一个；
   这个判据对旧 exe 同样成立（旧格式也是模板 + 标记 + 长度 + 负载）。
   ============================================================ */

export const 负载标记 = Buffer.from('PKPAYLOAD1', 'ascii')
const 标记长 = 负载标记.length
const 头长 = 标记长 + 4

/** 找尾巴上的负载。返回 { at, 长度, 负载:Buffer } 或 null。 */
export function 找负载(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 头长) return null
  const 候选 = []
  let i = 0
  while ((i = buf.indexOf(负载标记, i)) >= 0) {
    候选.push(i)
    i += 1
  }
  for (const at of 候选) {
    if (at + 头长 > buf.length) continue
    const 长度 = buf.readInt32LE(at + 标记长)
    if (长度 > 0 && at + 头长 + 长度 === buf.length) {
      return { at, 长度, 负载: buf.subarray(at + 头长) }
    }
  }
  return null
}

/** 把负载贴到模板 exe 尾部。返回新 Buffer（不改入参）。 */
export function 贴负载(模板exe, 负载) {
  if (!Buffer.isBuffer(模板exe) || !Buffer.isBuffer(负载)) throw new Error('贴负载：两个参数都必须是 Buffer')
  if (!负载.length) throw new Error('贴负载：负载是空的')
  const 长 = Buffer.alloc(4)
  长.writeInt32LE(负载.length, 0)
  return Buffer.concat([模板exe, 负载标记, 长, 负载])
}

/**
 * 校验单文件版：必须能找回负载，且负载与期望字节完全一致。
 * 返回 { ok, 错误[], 长度, at }。
 */
export function 验证单文件(文件字节, 期望负载) {
  const 错误 = []
  const 找 = 找负载(文件字节)
  if (!找) return { ok: false, 错误: ['尾巴上找不到有效负载标记（预览版/未写完？）'], 长度: 0, at: -1 }
  if (期望负载) {
    if (找.长度 !== 期望负载.length) 错误.push('长度字段 ' + 找.长度 + ' ≠ 实际负载 ' + 期望负载.length)
    else if (Buffer.compare(找.负载, 期望负载) !== 0) 错误.push('负载字节和刚打出来的 zip 不一致')
    if (文件字节.length !== 找.at + 头长 + 找.长度) 错误.push('文件总长对不上')
  }
  return { ok: !错误.length, 错误, 长度: 找.长度, at: 找.at }
}
