import babel from '../vendor/babel-parser/index.cjs'

function 绑定名(节点, 收) {
  if (!节点) return
  switch (节点.type) {
    case 'Identifier': 收(节点); break
    case 'AssignmentPattern': 绑定名(节点.left, 收); break
    case 'RestElement': 绑定名(节点.argument, 收); break
    case 'ArrayPattern': for (const 项 of 节点.elements) 绑定名(项, 收); break
    case 'ObjectPattern':
      for (const 项 of 节点.properties) 绑定名(项.type === 'RestElement' ? 项.argument : 项.value, 收)
      break
  }
}

const 严格指令 = 节点 => (节点?.directives || []).some(项 => 项.value.value === 'use strict')
const 全局对象 = new Set(['window', 'globalThis', 'self'])

/* 仅在有来源标记的第一方脚本中阻断严格模式的裸写。
   同段内任何已知声明都保守放行，即使声明位于兄弟作用域；这里不做完整未定义变量 lint。
   另一 classic 段仅共享稳定的顶层声明及显式全局属性，module 的局部不外泄。 */
export function 检查第一方脚本(脚本们) {
  const 共享 = new Set(['window', 'globalThis', 'self'])
  const 扫描结果 = []
  for (const {正文, 模板, 类型, 行} of 脚本们) {
    const 是模块 = 类型 === 'module'
    let 程序
    try { 程序 = babel.parse(正文, { sourceType: 是模块 ? 'module' : 'script' }).program }
    catch (错) {
      const 位置 = 行 + (错.loc?.line || 1) - 1
      throw new Error(模板 + ' index.html:' + 位置 + ' 第一方脚本语法错误：' + 错.message)
    }
    const 声明 = new Set(), 写入 = []
    const 记绑定 = 节点 => 声明.add(节点.name)
    function 走(节点, 父, 严格) {
      if (!节点 || typeof 节点.type !== 'string') return
      const 函数 = Array.isArray(节点.params)
      const 当前严格 = 严格 || (函数 && 严格指令(节点.body)) || 节点.type === 'ClassBody'
      if (函数) for (const 参数 of 节点.params) 绑定名(参数, 记绑定)
      if (节点.type === 'CatchClause') 绑定名(节点.param, 记绑定)
      if (节点.type === 'ImportDeclaration') {
        for (const 项 of 节点.specifiers) 绑定名(项.local, 记绑定)
      }
      if (节点.type === 'VariableDeclarator' || 节点.type === 'FunctionDeclaration' ||
          节点.type === 'ClassDeclaration' || 节点.type === 'FunctionExpression' ||
          节点.type === 'ClassExpression') 绑定名(节点.id, 记绑定)
      if (!是模块 && 父 === 程序) {
        if (节点.type === 'VariableDeclaration') {
          for (const 项 of 节点.declarations) 绑定名(项.id, 标识 => 共享.add(标识.name))
        } else if (节点.type === 'FunctionDeclaration' || 节点.type === 'ClassDeclaration') {
          绑定名(节点.id, 标识 => 共享.add(标识.name))
        }
      }
      if (节点.type === 'MemberExpression' && 节点.object.type === 'Identifier' && 全局对象.has(节点.object.name)) {
        if (!节点.computed && 节点.property.type === 'Identifier') 共享.add(节点.property.name)
        if (节点.computed && 节点.property.type === 'StringLiteral') 共享.add(节点.property.value)
      }
      if (当前严格 && 节点.type === 'AssignmentExpression') 绑定名(节点.left, 标识 => 写入.push(标识))
      if (当前严格 && 节点.type === 'UpdateExpression') 绑定名(节点.argument, 标识 => 写入.push(标识))
      for (const 值 of Object.values(节点)) {
        if (Array.isArray(值)) for (const 子 of 值) 走(子, 节点, 当前严格)
        else 走(值, 节点, 当前严格)
      }
    }
    走(程序, null, 是模块 || 严格指令(程序))
    扫描结果.push({声明, 写入, 模板, 行})
  }
  for (const {声明, 写入, 模板, 行} of 扫描结果) {
    const 未声明 = 写入.find(标识 => !声明.has(标识.name) && !共享.has(标识.name))
    if (未声明) throw new Error(模板 + ' index.html:' + (行 + 未声明.loc.start.line - 1) +
      ' 严格脚本写入未声明变量「' + 未声明.name + '」')
  }
}
