import parser from '../vendor/babel-parser/index.cjs'
import { overlayFixedChoices, unwrapFixedChoices } from '../lib-variable-schema-overlay.mjs'

/* 当容器来自 0 变量卡或酒馆无 schema 原生卡（schema_code 为空串）且无启用嵌套对象时，
   按当前容器内全部启用根变量与初值完整合成基础 const Schema = z.object({...});，避免报错阻断导出。 */
function 兜底合成根Schema(容器, 位置, 场景名) {
  if (String(容器.schema_code || '').trim()) return 容器.schema_code
  const 启用对象 = (容器.objects || []).filter(o => o && o.enabled !== false)
  if (启用对象.length) {
    throw new Error(`无法${场景名}：${位置}存在变量分组但 schema_code 为空，请重新生成完整变量规则`)
  }
  const 变量 = 容器.variables || []
  const 初始 = 容器.initial_state || {}
  const 字段表 = new Map()
  for (const v of 变量) {
    if (!v || v.enabled === false || v.object_id || v.objectId) continue
    const k = String(v.title == null ? '' : v.title).trim()
    if (!k) continue
    const t = v.type === 'text' ? 'string' : (v.type || 'string')
    if (!['string', 'number', 'boolean', 'array'].includes(t)) {
      throw new Error(`无法${场景名}：${位置}根变量「${k}」类型（${t}）无法自动合成空 schema`)
    }
    let defVal = Object.prototype.hasOwnProperty.call(初始, k) ? 初始[k] : undefined
    if (defVal === undefined) {
      if (t === 'number') {
        const n = Number(v.default_value ?? v.defaultValue ?? 0)
        defVal = Number.isFinite(n) ? n : 0
      } else if (t === 'boolean') {
        defVal = v.default_value === true || v.default_value === 'true'
      } else if (t === 'array') {
        try {
          const parsed = JSON.parse(String(v.default_value ?? '[]'))
          defVal = Array.isArray(parsed) ? parsed : []
        } catch { defVal = [] }
      } else {
        defVal = String(v.default_value ?? v.defaultValue ?? '')
      }
      初始[k] = defVal
    }
    if (t === 'boolean') {
      字段表.set(k, JSON.stringify(k) + ':z.boolean().prefault(' + (defVal === true ? 'true' : 'false') + ')')
    } else if (t === 'array') {
      const arrJson = JSON.stringify(Array.isArray(defVal) ? defVal : [])
      字段表.set(k, JSON.stringify(k) + ':z.array(z.unknown()).prefault(JSON.parse(' + JSON.stringify(arrJson) + '))')
    } else if (t === 'number') {
      const 小 = typeof v.最小 === 'number' && Number.isFinite(v.最小) ? '.min(' + JSON.stringify(v.最小) + ')' : ''
      const 大 = typeof v.最大 === 'number' && Number.isFinite(v.最大) ? '.max(' + JSON.stringify(v.最大) + ')' : ''
      const numVal = Number.isFinite(Number(defVal)) ? Number(defVal) : 0
      字段表.set(k, JSON.stringify(k) + ':z.number()' + 小 + 大 + '.prefault(' + JSON.stringify(numVal) + ')')
    } else {
      字段表.set(k, JSON.stringify(k) + ':z.string().prefault(' + JSON.stringify(String(defVal ?? '')) + ')')
    }
  }
  for (const [k, val] of Object.entries(初始)) {
    if (字段表.has(k)) continue
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      throw new Error(`无法${场景名}：${位置}初值「${k}」为嵌套对象但 schema_code 为空，请重新生成完整变量规则`)
    }
    if (typeof val === 'boolean') {
      字段表.set(k, JSON.stringify(k) + ':z.boolean().prefault(' + (val ? 'true' : 'false') + ')')
    } else if (Array.isArray(val)) {
      字段表.set(k, JSON.stringify(k) + ':z.array(z.unknown()).prefault(JSON.parse(' + JSON.stringify(JSON.stringify(val)) + '))')
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      字段表.set(k, JSON.stringify(k) + ':z.number().prefault(' + JSON.stringify(val) + ')')
    } else {
      字段表.set(k, JSON.stringify(k) + ':z.string().prefault(' + JSON.stringify(String(val ?? '')) + ')')
    }
  }
  return 'const Schema = z.object({' + [...字段表.values()].join(',') + '});'
}
function 补Schema声明(source, 初始, 变量, 名称, 数值声明, 类型声明, 选项) {
  const 包装 = unwrapFixedChoices(source)
  if (!包装) return 身份Schema(source, 初始, 变量, 名称, 数值声明, 类型声明, 选项)
  return overlayFixedChoices(身份Schema(包装.source, 初始, 变量, 名称, 数值声明, 类型声明, 选项), 包装.constraints, parser.parse)
}

/* 取出 o 之后整段静态成员访问的键路径：o["组"]["变量"] / o.变量。
   只认字符串字面量和普通标识符，任何计算表达式都算「非标准」。 */
function 静态键路(node) {
  const 路 = [];
  let n = node;
  while (n && n.type === 'MemberExpression') {
    if (n.computed) {
      if (n.property?.type !== 'StringLiteral' || typeof n.property.value !== 'string') return null;
      路.unshift(n.property.value);
    } else {
      if (n.property?.type !== 'Identifier') return null;
      路.unshift(n.property.name);
    }
    n = n.object;
  }
  if (!n || n.type !== 'Identifier' || n.name !== 'o' || !路.length) return null;
  return 路;
}
function 键路相同(node, 路) {
  const p = 静态键路(node);
  return !!p && p.length === 路.length && p.every((k, i) => k === 路[i]);
}

/* 返回 { ok, 键 }：ok=false 时 键 尽量给出第一条未识别的变量访问，供报错定位。
   纯 AST 校验：同时兼容多行与单行压缩的 transform（含 server.mjs 精简Schema代码、
   function(s){} / s => {} 箭头函数、Object.assign({}, s) 与 { ...s }），
   同时严格拒绝任何非纯数值夹取语句、动态属性访问或修改身份字段。 */
function 纯数值夹取(tr, source, names) {
  const 否 = 键 => ({ ok: false, 键: 键 || '' });
  try {
    const fn = tr?.type === 'CallExpression' && tr.callee?.type === 'MemberExpression' && tr.callee.property?.name === 'transform' && tr.arguments?.length === 1 ? tr.arguments[0] : null;
    if (!fn || (fn.type !== 'FunctionExpression' && fn.type !== 'ArrowFunctionExpression') || fn.id || fn.async || fn.generator || fn.params?.length !== 1 || fn.params[0].type !== 'Identifier' || fn.params[0].name !== 's' || fn.params[0].typeAnnotation || fn.params[0].optional || !Array.isArray(names) || fn.body?.type !== 'BlockStatement' || fn.body?.directives?.length || fn.body?.body?.length < 3) return 否();
    const body = fn.body.body, end = body[body.length - 1];
    if (body[0].type !== 'VariableDeclaration' || body[0].declarations?.length !== 1) return 否();
    const decl = body[0].declarations[0];
    if (decl?.id?.type !== 'Identifier' || decl.id.name !== 'o' || !decl.init) return 否();
    const init = decl.init;
    const isAssignClone = init.type === 'CallExpression' && init.callee?.type === 'MemberExpression' &&
      !init.callee.computed && init.callee.object?.type === 'Identifier' && init.callee.object.name === 'Object' &&
      init.callee.property?.type === 'Identifier' && init.callee.property.name === 'assign' &&
      init.arguments?.length === 2 &&
      init.arguments[0]?.type === 'ObjectExpression' && init.arguments[0].properties?.length === 0 &&
      init.arguments[1]?.type === 'Identifier' && init.arguments[1].name === 's';
    const isSpreadClone = init.type === 'ObjectExpression' && init.properties?.length === 1 &&
      init.properties[0]?.type === 'SpreadElement' &&
      init.properties[0].argument?.type === 'Identifier' && init.properties[0].argument.name === 's';
    if (!isAssignClone && !isSpreadClone) return 否();
    if (end.type !== 'ReturnStatement' || end.argument?.type !== 'Identifier' || end.argument.name !== 'o') return 否();
    const finite = x => x?.type === 'NumericLiteral' ? Number.isFinite(x.value) : x?.type === 'UnaryExpression' && x.prefix && x.operator === '-' && x.argument?.type === 'NumericLiteral' && Number.isFinite(x.argument.value);
    const isMathCall = (node, method) => node?.type === 'CallExpression' && node.callee?.type === 'MemberExpression' &&
      !node.callee.computed && node.callee.object?.type === 'Identifier' && node.callee.object.name === 'Math' &&
      node.callee.property?.type === 'Identifier' && node.callee.property.name === method && node.arguments?.length === 2;
    const isNumFallback = (node, 路) => node?.type === 'LogicalExpression' && node.operator === '||' &&
      node.left?.type === 'CallExpression' && node.left.callee?.type === 'Identifier' && node.left.callee.name === 'Number' &&
      node.left.arguments?.length === 1 && 键路相同(node.left.arguments[0], 路) && finite(node.right);
    const isFlagCond = node => {
      if (node?.type !== 'ConditionalExpression' || node.test?.type !== 'BinaryExpression' || node.test.operator !== '===') return false;
      const left = node.test.left;
      if (left?.type !== 'MemberExpression' || left.object?.type !== 'Identifier' || left.object.name !== 'o') return false;
      const prop = !left.computed && left.property?.type === 'Identifier'
        ? left.property.name
        : (left.computed && left.property?.type === 'StringLiteral' ? left.property.value : '');
      return prop.startsWith('flag_') && prop.length > 5 &&
        node.test.right?.type === 'BooleanLiteral' && node.test.right.value === true &&
        finite(node.consequent) && finite(node.alternate);
    };
    const isLowerBound = node => finite(node) || isFlagCond(node);
    for (let i = 1; i < body.length - 1; i++) {
      const st = body[i], e = st.type === 'ExpressionStatement' ? st.expression : null;
      const l = e?.type === 'AssignmentExpression' && e.operator === '=' ? e.left : null;
      const r = l ? e.right : null;
      const 路 = l?.type === 'MemberExpression' ? 静态键路(l) : null;
      if (!r || !路) return 否();
      const k = 路[路.length - 1];
      if (路.length === 1 && names.includes(k)) return 否();
      const 键文本 = source.slice(l.start, l.end);
      let okClamp = false;
      if (isMathCall(r, 'min') && finite(r.arguments[1])) {
        const inner = r.arguments[0];
        if (isNumFallback(inner, 路)) okClamp = true;
        else if (isMathCall(inner, 'max') && isNumFallback(inner.arguments[0], 路) && isLowerBound(inner.arguments[1])) okClamp = true;
      } else if (isMathCall(r, 'max') && isNumFallback(r.arguments[0], 路) && isLowerBound(r.arguments[1])) {
        okClamp = true;
      }
      if (!okClamp) return 否(键文本);
    }
    return { ok: true };
  } catch { return 否(); }
}

function 身份Schema(source, initial, vars, names, 数值声明 = new Map(), 类型声明 = new Map(), 选项 = null) {
  const 字段源码 = k => {
    const 类型 = 类型声明.get(k) || (数值声明.has(k) ? 'number' : 'string');
    if (类型 === 'boolean')
      return JSON.stringify(k) + ':z.boolean().prefault(' + (initial[k] === true ? 'true' : 'false') + ')';
    if (类型 === 'array') {
      let 文;
      try { 文 = JSON.stringify(initial[k]); } catch (e) { throw new Error('变量「' + k + '」的列表初值无法序列化'); }
      return JSON.stringify(k) + ':z.array(z.unknown()).prefault(JSON.parse(' + JSON.stringify(文) + '))';
    }
    const num = 数值声明.has(k), n = 数值声明.get(k) || {};
    if (num) {
      const 下限 = n.小 != null ? '.min(' + JSON.stringify(n.小) + ')' : '';
      const 上限 = n.大 != null ? '.max(' + JSON.stringify(n.大) + ')' : '';
      return JSON.stringify(k) + ':z.number()' + 下限 + 上限 + '.prefault(' + JSON.stringify(initial[k]) + ')';
    }
    return JSON.stringify(k) + ':z.string().prefault(' + JSON.stringify(initial[k]) + ')';
  };
  if (source === '') {
    const declared = (vars || []).filter(v => v.enabled !== false && !v.object_id && !v.objectId);
    if (declared.some(v => !names.includes(v.title)) ||
        Object.keys(initial || {}).some(k => !names.includes(k)))
      throw new Error('存在其他全局变量或非身份初值，请重新生成完整变量规则');
    const fields = names.map(字段源码).join(",");
    return 'const Schema = z.object({' + fields + '});';
  }
  const ast = parser.parse(source, { sourceType: 'module' });
  let d;
  for (const n of ast.program.body) {
    const v = n.type === 'ExportNamedDeclaration' ? n.declaration : n;
    if (v?.type === 'VariableDeclaration' && v.kind === 'const')
      for (const x of v.declarations) if (x.id.name === 'Schema') d = x;
  }
  if (!d?.init) throw new Error('未找到 const Schema');
  let init = d.init, tr = null;
  /* 生成器会照变量表在 z.object 后面继续挂 .transform(...) / .refine(...)。
     只剥一层 transform 不够：固定选项会在最外面再挂 refine。这里一直
     剥到 z.object/strictObject/looseObject 本身，原链保持不动。 */
  for (;;) {
    if (init.type !== 'CallExpression' || init.callee.type !== 'MemberExpression' ||
        init.callee.computed || init.callee.property?.type !== 'Identifier') break;
    if (init.callee.property.name === 'transform' && !tr) tr = init;
    if (init.callee.object.type === 'Identifier' && init.callee.object.name === 'z') break;
    init = init.callee.object;
  }
  const base = init.type === 'CallExpression' && init.callee.type === 'MemberExpression' &&
    !init.callee.computed && init.callee.object.type === 'Identifier' &&
    init.callee.object.name === 'z' && ['object', 'strictObject', 'looseObject'].includes(init.callee.property.name);
  if (!base || init.arguments[0]?.type !== 'ObjectExpression')
    throw new Error('Schema 必须是 z.object/strictObject/looseObject({...})');
  const obj = init.arguments[0], keys = new Set(names), seen = new Set(), wanted = [...keys];
  const mods = new Set('min max length email url emoji uuid guid cuid cuid2 ulid regex includes startsWith endsWith datetime date time duration ip cidr base64 base64url jwt nonempty trim toLowerCase toUpperCase prefault default refine superRefine brand describe readonly meta check'.split(' '));
  const text = v => {
    while (v?.type === 'CallExpression') {
      const c = v.callee;
      if (c.type !== 'MemberExpression' || c.computed || c.property.type !== 'Identifier') return false;
      if (c.object.type === 'Identifier' && c.object.name === 'z') {
        const m = c.property.name, a = v.arguments[0];
        return m === 'string' ? v.arguments.length === 0 :
          m === 'enum' ? v.arguments.length === 1 && a?.type === 'ArrayExpression' && a.elements.length > 0 &&
            a.elements.every(e => e?.type === 'StringLiteral') :
          m === 'literal' && v.arguments.length === 1 && a?.type === 'StringLiteral';
      }
      if (!mods.has(c.property.name)) return false;
      v = c.object;
    }
    return false;
  };
  const 数基 = new Set('number int int32 uint32 float32 float64'.split(' '));
  const 数mods = new Set('min max gt gte lt lte int positive nonnegative negative nonpositive multipleOf finite safe step prefault default refine superRefine brand describe readonly meta check'.split(' '));
  const 数字 = v => {
    while (v?.type === 'CallExpression') {
      const c = v.callee;
      if (c.type !== 'MemberExpression' || c.computed || c.property.type !== 'Identifier') return false;
      const m = c.property.name;
      if (c.object.type === 'Identifier' && c.object.name === 'z')
        return 数基.has(m) && v.arguments.length === 0;
      if (m === 'number' && v.arguments.length === 0 && c.object.type === 'MemberExpression' &&
          !c.object.computed && c.object.object.type === 'Identifier' && c.object.object.name === 'z' &&
          c.object.property.type === 'Identifier' && c.object.property.name === 'coerce')
        return true;
      if (!数mods.has(m)) return false;
      v = c.object;
    }
    return false;
  };
  for (const p of obj.properties) {
    if (p.type !== 'ObjectProperty' || p.computed || !['Identifier', 'StringLiteral'].includes(p.key.type))
      throw new Error('Schema 顶层只能包含静态普通属性，不能有 spread/计算属性');
    const k = p.key.type === 'Identifier' ? p.key.name : p.key.value;
    if (seen.has(k)) throw new Error('Schema 属性重复: ' + k);
    seen.add(k);
    if (keys.has(k) && !(选项 && 选项.跳过已有类型检查)) {
      if (数值声明.has(k)) {
        if (!数字(p.value)) throw new Error('身份字段 ' + k + ' 必须是数值 schema');
      } else if (!text(p.value)) throw new Error('身份字段 ' + k + ' 必须是字符串 schema');
    }
  }
  if (!obj.properties.length && ((vars || []).some(v =>
      v.enabled !== false && !v.object_id && !v.objectId && !keys.has(v.title)) ||
      Object.keys(initial).some(k => !keys.has(k))))
    throw new Error('Schema 为空但存在非身份全局变量或初值，请重新生成完整变量规则');
  const missing = wanted.filter(k => !seen.has(k));
  if (!missing.length) return source;
  if (tr) {
    const 夹取 = 纯数值夹取(tr, source, names.filter(k => !数值声明.has(k)));
    if (!夹取.ok) {
      const 缺 = missing.join('、');
      const 位置 = 夹取.键 ? `“${夹取.键}”` : '某条未定位的变量';
      throw new Error(`无法补玩家身份：缺少根级身份字段 ${缺}，且现有 transform 在 ${位置} 处不是标准纯数值夹取。请到「变量」页：在根级（不要放进变量组）新建字符串变量 ${缺}；或把该变量组里带上下限的数字变量移到根级、清空上下限后重试`);
    }
  }
  const add = missing.map(字段源码).join(",");
  return source.slice(0, obj.start + 1) + add + (obj.properties.length ? ',' : '') + source.slice(obj.start + 1);
}

export function 补Galgame玩家身份(配置, items, 编译声明) {
  const 目标版本 = new Set((items || []).map(item => item && item.variableVersionId));
  if (配置.active_version_id != null) 目标版本.add(配置.active_version_id);
  const 容器列表 = [配置, ...(配置.versions || []).filter(版本 => 版本 && 目标版本.has(版本.id))];
  const 身份定义 = [['姓名', 'player_name', ''], ['性格', 'player_personality', '']];
  if (编译声明 && 编译声明.id === 'v-当前节点' && 编译声明.名 === '当前节点' && 编译声明.值类型 === 'string' && typeof 编译声明.初值 === 'string' && 编译声明.初值 !== '')
    身份定义.push(['当前节点', 编译声明.id, 编译声明.初值])
  for (const 容器 of 容器列表) {
    const 位置 = 容器.id ? `版本 ${容器.id}` : '顶层配置';
    if (!Array.isArray(容器.variables) || !容器.initial_state || typeof 容器.initial_state !== 'object' || Array.isArray(容器.initial_state) || typeof 容器.schema_code !== 'string')
      throw new Error(`无法补玩家身份：${位置}缺少有效的 variables、initial_state 或 schema_code`);
    const 变量 = 容器.variables, 初始 = 容器.initial_state;
    const 已用id = new Set(变量.map(变量项 => 变量项 && 变量项.id));
    const 尾部序号 = 字段 => 变量.reduce((序号, 变量项) => 变量项 && typeof 变量项[字段] === 'number' && Number.isFinite(变量项[字段]) ? Math.max(序号, 变量项[字段] + 1) : 序号, 0);
    for (const [标题, 种子id, 默认初值] of 身份定义) {
      const 全局变量 = 变量.filter(变量项 => 变量项 && 变量项.title === 标题 && !变量项.object_id && !变量项.objectId);
      if (全局变量.length > 1) throw new Error(`无法补玩家身份：${位置}的“${标题}”存在重复 global 变量，请合并后重试`);
      const 有初值 = Object.prototype.hasOwnProperty.call(初始, 标题);
      if (有初值 && typeof 初始[标题] !== 'string') throw new Error(`无法补玩家身份：${位置}的“${标题}”初值不是字符串，请修正 initial_state`);
      const 已有 = 全局变量[0];
      if (已有) {
        if (已有.enabled === false) throw new Error(`无法补玩家身份：${位置}的“${标题}”global 变量已禁用，请启用或移除后重试`);
        if (已有.type !== 'string') throw new Error(`无法补玩家身份：${位置}的“${标题}”global 变量类型不是 string，请修正后重试`);
        if (!有初值) {
          if (typeof 已有.default_value !== 'string') throw new Error(`无法补玩家身份：${位置}的“${标题}”global 变量 default_value 不是字符串，请修正或补充 initial_state`);
          初始[标题] = 已有.default_value;
        }
        continue;
      }
      const 默认值 = 有初值 ? 初始[标题] : 默认初值;
      let id = 种子id;
      if (已用id.has(id)) id += '-new';
      for (let 序号 = 2; 已用id.has(id); 序号++) id = `${种子id}-new-${序号}`;
      变量.push({ id, title: 标题, object_id: '', enabled: true, type: 'string', default_value: 默认值, read_mode: 'on_demand', order: 尾部序号('order'), tree_view_order: 尾部序号('tree_view_order') });
      已用id.add(id);
      if (!有初值) 初始[标题] = 默认值;
    }
    if (!容器.schema_code.trim()) {
      容器.schema_code = 兜底合成根Schema(容器, 位置, '补玩家身份')
    }
    容器.schema_code = 补Schema声明(容器.schema_code, 初始, 变量, 身份定义.map(([名称]) => 名称));
  }
  return 配置;
}

export function 补修仙成长声明(配置, items, rows) {
  if (rows == null || (Array.isArray(rows) && rows.length === 0)) return 配置;
  if (!Array.isArray(rows)) throw new Error('无法补修仙成长声明：rows 必须是数组');
  const 名集 = new Set();
  for (const 行 of rows) {
    if (!行 || typeof 行.名 !== 'string' || !行.名 || (行.类型 !== 'string' && 行.类型 !== 'number'))
      throw new Error('无法补修仙成长声明：rows 中存在缺少名或类型的项，请修正后重试');
    if (名集.has(行.名)) throw new Error(`无法补修仙成长声明：重复声明“${行.名}”，无法确定成长归属`);
    名集.add(行.名);
  }
  const 名列表 = [...名集];
  const 数值声明Map = new Map(rows.filter(行 => 行.类型 === 'number').map(行 => [行.名, { 小: 行.小, 大: 行.大 }]));
  const 原生 = (值, 类型, 名) => {
    if (类型 === 'string' && typeof 值 === 'string') return 值;
    if (类型 === 'number') {
      const 数 = typeof 值 === 'number' ? 值 : (typeof 值 === 'string' && 值.trim() !== '' ? Number(值) : NaN);
      if (Number.isFinite(数)) return 数;
    }
    throw new Error(`无法补修仙成长声明：“${名}”的初值或 default_value 不是${类型 === 'number' ? '有效数字' : '字符串'}，请修正后重试`);
  };
  const 目标版本 = new Set((items || []).map(item => item && item.variableVersionId));
  if (配置.active_version_id != null) 目标版本.add(配置.active_version_id);
  const 容器列表 = [配置, ...(配置.versions || []).filter(版本 => 版本 && 目标版本.has(版本.id))];
  for (const 容器 of 容器列表) {
    const 位置 = 容器.id ? `版本 ${容器.id}` : '顶层配置';
    if (!Array.isArray(容器.variables) || !容器.initial_state || typeof 容器.initial_state !== 'object' || Array.isArray(容器.initial_state) || typeof 容器.schema_code !== 'string')
      throw new Error(`无法补修仙成长声明：${位置}缺少有效的 variables、initial_state 或 schema_code`);
    const 变量 = 容器.variables, 初始 = 容器.initial_state, 已用id = new Set(变量.map(变量项 => 变量项 && 变量项.id));
    const 尾序 = 字段 => 变量.reduce((序号, 变量项) => 变量项 && typeof 变量项[字段] === 'number' && Number.isFinite(变量项[字段]) ? Math.max(序号, 变量项[字段] + 1) : 序号, 0);
    for (const 行 of rows) {
      const 名 = 行.名, 类型 = 行.类型;
      const 全局 = 变量.filter(变量项 => 变量项 && 变量项.title === 名 && !变量项.object_id && !变量项.objectId);
      if (全局.length > 1) throw new Error(`无法补修仙成长声明：${位置}的“${名}”存在多个 global 变量，请修正后重试`);
      const 已有 = 全局[0];
      const 有初值 = Object.prototype.hasOwnProperty.call(初始, 名);
      if (已有 && 已有.enabled === false) throw new Error(`无法补修仙成长声明：${位置}的“${名}”global 变量已禁用，请启用或移除后重试`);
      if (已有 && 已有.type !== 类型) throw new Error(`无法补修仙成长声明：${位置}的“${名}”global 变量类型不是 ${类型}，请修正后重试`);
      if (有初值 && (typeof 初始[名] !== 类型 || (类型 === 'number' && !Number.isFinite(初始[名]))))
        throw new Error(`无法补修仙成长声明：${位置}的“${名}”初值不是${类型 === 'number' ? '数字' : '字符串'}，请修正 initial_state`);
      const 官方初值 = 已有 ? undefined : 原生(行.初值, 类型, 名);
      if (!有初值) 初始[名] = 已有 ? 原生(已有.default_value, 类型, 名) : 官方初值;
      if (!已有) {
        let id = 名;
        if (已用id.has(id)) id = `${名}-new`;
        for (let 序号 = 2; 已用id.has(id); 序号++) id = `${名}-new-${序号}`;
        const 新行 = { id, title: 名, object_id: '', enabled: true, type: 类型, default_value: String(有初值 ? 初始[名] : 行.初值), read_mode: 'on_demand', order: 尾序('order'), tree_view_order: 尾序('tree_view_order'), ...(typeof 行.说明 === 'string' && 行.说明 ? { description: 行.说明 } : {}) };
        变量.push(新行);
        已用id.add(id);
      }
    }
    if (!容器.schema_code.trim()) {
      容器.schema_code = 兜底合成根Schema(容器, 位置, '补修仙成长声明')
    }
    容器.schema_code = 补Schema声明(容器.schema_code, 初始, 变量, 名列表, 数值声明Map);
  }
  return 配置;
}

/* ============================================================
   T38：导图/编译图变量声明
   ------------------------------------------------------------
   正常出卡的 variable_config 只来自 vault/variables.json 的作者变量；
   页面图和编译链另外声明的事件状态、重复计数等程序变量没有进卡，
   首屏新档第一次保存就缺声明。
   这里不再重抄编译链的 归一化/事件键/读重复，而是直接消费**同一次实际
   编译产物**的 图.变量（页面图 assets/graph.json 里那一份）：
     · 键 / 类型 / 初值 / 上下限都取编译后的值；
     · 作者已有同名项（含停用、分组）一律跳过，不覆盖、不启用；
     · initial_state / 作者变量已有显式值时优先沿用；
     · schema 只补字段，仍由本文件 补Schema声明（Babel 定位）完成。
   幂等：同一份图重复调用不会重复加变量。
   ============================================================ */

/* 只归一名单，不在这里校验类型/初值 —— 作者已有同名项时应当完全跳过，
   不能因为图里那条声明形状特殊就阻断整次导出。 */
function 图变量声明清单(图变量) {
  const 出 = [], 见 = new Set()
  for (const 原 of (Array.isArray(图变量) ? 图变量 : [])) {
    if (!原 || typeof 原 !== 'object') continue
    const 名 = String(原.名 != null ? 原.名 : (原.name != null ? 原.name : '')).trim()
    if (!名 || 见.has(名)) continue
    见.add(名)
    出.push({ 名, 原 })
  }
  return 出
}

function 图变量声明(名, 原) {
  const 类型 = String(原.类型 != null ? 原.类型 : (原.值类型 != null ? 原.值类型 : (原.type != null ? 原.type : 'string'))).trim() || 'string'
  if (类型 !== 'string' && 类型 !== 'number' && 类型 !== 'boolean' && 类型 !== 'array')
    throw new Error('导图变量「' + 名 + '」的类型不认识：' + 类型)
  let 初值 = Object.prototype.hasOwnProperty.call(原, '初值') ? 原.初值 : 原.defaultValue
  if (类型 === 'number') {
    const n = Number(初值)
    if (!Number.isFinite(n)) throw new Error('导图变量「' + 名 + '」的初值不是有效数字')
    初值 = n
  } else if (类型 === 'boolean') {
    if (typeof 初值 !== 'boolean') throw new Error('导图变量「' + 名 + '」的初值不是布尔值')
  } else if (类型 === 'array') {
    if (!Array.isArray(初值)) throw new Error('导图变量「' + 名 + '」的初值不是数组')
  } else {
    初值 = String(初值 == null ? '' : 初值)
  }
  const 范围 = Array.isArray(原.范围) ? 原.范围 : []
  const 数 = v => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null))
  const 小 = 数(Object.prototype.hasOwnProperty.call(原, '最小') ? 原.最小 : 范围[0])
  const 大 = 数(Object.prototype.hasOwnProperty.call(原, '最大') ? 原.最大 : 范围[1])
  return { 名, 类型, 初值, 小, 大, 说明: String(原.说明 || 原.description || '') }
}

function 按类型取值(值, 类型, 名) {
  if (类型 === 'string') {
    if (typeof 值 !== 'string') throw new Error(`导图变量「${名}」的初值不是字符串，无法沿用作者变量`)
    return 值
  }
  if (类型 === 'number') {
    const n = typeof 值 === 'number' ? 值 : (typeof 值 === 'string' && 值.trim() !== '' ? Number(值) : NaN)
    if (!Number.isFinite(n)) throw new Error(`导图变量「${名}」的初值不是有效数字，无法沿用作者变量`)
    return n
  }
  if (类型 === 'boolean') {
    if (typeof 值 === 'boolean') return 值
    if (值 === 'true') return true
    if (值 === 'false') return false
    throw new Error(`导图变量「${名}」的初值不是布尔值，无法沿用作者变量`)
  }
  if (类型 === 'array') {
    if (!Array.isArray(值)) throw new Error(`导图变量「${名}」的初值不是数组，无法沿用作者变量`)
    return 值
  }
  throw new Error(`导图变量「${名}」的类型不认识：${类型}`)
}

export function 补Galgame图变量声明(配置, items, 图变量) {
  const 原始们 = 图变量声明清单(图变量)
  if (!原始们.length) return 配置
  if (!配置 || typeof 配置 !== 'object')
    throw new Error('无法补导图变量声明：变量配置无效')
  const 目标版本 = new Set((items || []).flatMap(item => item ? [item.variableVersionId, item.authorBaseVersionId] : []).filter(id => id != null))
  if (配置.active_version_id != null) 目标版本.add(配置.active_version_id)
  const 容器列表 = [配置, ...(配置.versions || []).filter(版本 => 版本 && 目标版本.has(版本.id))]
  /* variableConfigSnapshot 会让活动版本与顶层共用 variables / initial_state 数组，
     schema_code 却是字符串（各存各的）。所以每个容器都要按「本容器确实有的
     声明」补一次 schema，不能只在新增行时补 —— 否则活动版本会漏字段。 */
  const 已补 = new Map()
  for (const 容器 of 容器列表) {
    const 位置 = 容器.id ? `版本 ${容器.id}` : '顶层配置'
    if (!Array.isArray(容器.variables) || !容器.initial_state || typeof 容器.initial_state !== 'object' ||
        Array.isArray(容器.initial_state) || typeof 容器.schema_code !== 'string')
      throw new Error(`无法补导图变量声明：${位置}缺少有效的 variables、initial_state 或 schema_code`)
    const 变量 = 容器.variables, 初始 = 容器.initial_state
    const 已有名 = new Set(变量.map(项 => 项 && String(项.title == null ? '' : 项.title).trim()).filter(Boolean))
    const 已用id = new Set(变量.map(项 => 项 && 项.id).filter(Boolean))
    const 尾序 = 字段 => 变量.reduce((n, 项) => 项 && typeof 项[字段] === 'number' && Number.isFinite(项[字段]) ? Math.max(n, 项[字段] + 1) : n, 0)
    const 新增 = []
    for (const { 名, 原 } of 原始们) {
      if (已有名.has(名)) {
        /* 作者/来源卡已有同名项：停用或分组也原样保留。只在该行是启用的根变量、
           且 initial_state 缺键时，沿用作者自己的默认值；不新建行、不改类型。 */
        const 行 = 变量.filter(项 => 项 && String(项.title == null ? '' : 项.title).trim() === 名 && !项.object_id && !项.objectId)[0]
        if (行 && 行.enabled !== false && !Object.prototype.hasOwnProperty.call(初始, 名))
          初始[名] = 按类型取值(行.default_value, 行.type || 'string', 名)
        continue
      }
      const 声 = 图变量声明(名, 原)
      const 有初值 = Object.prototype.hasOwnProperty.call(初始, 名)
      let 初 = 声.初值
      if (有初值) {
        /* 来源卡/作者版本在 initial_state 里写了显式值 —— 保留它，只按编译声明的类型校验。 */
        初 = 按类型取值(初始[名], 声.类型, 名)
        初始[名] = 初
      } else {
        初始[名] = 初
      }
      const 种子id = (原.id != null && String(原.id).trim()) || ('v-' + 名)
      let id = 种子id
      if (已用id.has(id)) id += '-new'
      for (let 序号 = 2; 已用id.has(id); 序号++) id = 种子id + '-new-' + 序号
      const 行 = {
        id, title: 名, object_id: '', enabled: true, type: 声.类型,
        default_value: 声.类型 === 'array' ? JSON.stringify(初) : String(初),
        description: 声.说明 || '编译器声明的导图变量（页面/程序维护）',
        update_rule: '', read_mode: 'on_demand', order: 尾序('order'), tree_view_order: 尾序('tree_view_order'), conds: []
      }
      if (声.类型 === 'number' && 声.小 != null) 行.最小 = 声.小
      if (声.类型 === 'number' && 声.大 != null) 行.最大 = 声.大
      变量.push(行)
      已有名.add(名)
      已用id.add(id)
      新增.push(声)
    }
    for (const 声 of 新增) if (!已补.has(声.名)) 已补.set(声.名, 声)
    if (已补.size) {
      const 本容器声明 = [...已补.values()].filter(声 =>
        Object.prototype.hasOwnProperty.call(初始, 声.名) ||
        变量.some(行 => 行 && String(行.title == null ? '' : 行.title).trim() === 声.名 && !行.object_id && !行.objectId))
      if (本容器声明.length) {
        if (!容器.schema_code.trim()) {
          容器.schema_code = 兜底合成根Schema(容器, 位置, '补导图变量声明')
        }
        const 数值声明 = new Map(本容器声明.filter(声 => 声.类型 === 'number').map(声 => [声.名, { 小: 声.小, 大: 声.大 }]))
        const 类型声明 = new Map(本容器声明.map(声 => [声.名, 声.类型]))
        容器.schema_code = 补Schema声明(容器.schema_code, 初始, 变量, 本容器声明.map(声 => 声.名), 数值声明, 类型声明,
          { 跳过已有类型检查: true })
      }
    }
  }
  return 配置
}

/* ============================================================
   T35：战斗演出槽（战斗_试炼）的正常导出声明
   ------------------------------------------------------------
   00158 的 generic 卡内嵌 EJS 和战斗页写回都使用 战斗_试炼，但
   正常出卡只读作者变量，于是 variable_config、开场变量版本与
   玩家页白名单一起缺这条 string 槽。
   这里不另抄一套声明写入，直接复用 00160 已有的 补Galgame图变量声明：
     · 只补缺项；作者已有同名项（含停用/分组/手写 schema）原样保留，
       不因这条槽阻断整张卡导出；
     · 按 active_version_id 与开场绑定（variableVersionId /
       authorBaseVersionId）遍历版本；
     · initial_state / schema_code 走同一个 补Schema声明。
   通用说明保持中性，不把试炼/修为等修仙词塞进通用卡。
   ============================================================ */
export function 补战斗演出声明(配置, items) {
  return 补Galgame图变量声明(配置, items, [{
    名: '战斗_试炼', 类型: 'string', 初值: '', id: 'v-战斗_试炼',
    说明: '本回合额外演出（程序写入的额外片段，如道具演出、形态变化、关卡演出；平时空串）'
  }])
}

/* 0.3.10 的模型变量工具禁止修改任何以 * 开头的路径段。原生玩家卡把关系
   真值集中为根级所有者；作者工程和导图继续使用同一组逻辑变量名。 */
const Gal关系根 = '*Gal关系结算'
const Gal关系对象 = 'studio-gal-relation-state'

function Gal变量分组(row, 对象表) {
  const 组路 = []
  const 已见 = new Set()
  for (let id = row.object_id || row.objectId; id;) {
    const o = 对象表.get(id)
    if (!o || !o.name || 已见.has(id) || ['__proto__', 'prototype', 'constructor'].includes(o.name)) return null
    已见.add(id)
    组路.unshift(o.name)
    id = o.parent_id || o.parentId
  }
  return 组路
}

/* 与玩家卡使用同一个分组路径。分组中的同名字段还须属于该角色且未另设写入规则。 */
export function Gal作者关系声明(变量包, 名, 角色) {
  const 行们 = Array.isArray(变量包?.variables) ? 变量包.variables : []
  const 命中 = 行们.filter(row => typeof row?.title === 'string' && row.title.trim() === 名)
  if (!角色 || !['好感度_' + 角色, '心墙_' + 角色].includes(名) || 命中.length !== 1 ||
      命中[0].title !== 名 || 命中[0].enabled === false || 命中[0].type !== 'number') return null
  const 行 = 命中[0]
  const 原初值 = 行.defaultValue ?? 行.default_value
  const 数 = typeof 原初值 === 'number' || (typeof 原初值 === 'string' && 原初值.trim()) ? Number(原初值) : NaN
  const 初值 = Number.isFinite(数) ? 数 : null
  if (行.objectId || 行.object_id) {
    const 对象 = (Array.isArray(变量包.objects) ? 变量包.objects : [])
      .filter(o => o?.id && o.enabled !== false && !o.dynamicKey && !o.dynamic_key)
    const 对象表 = new Map(对象.map(o => [o.id, o]))
    const 组路 = Gal变量分组(行, 对象表)
    if (对象表.size !== 对象.length || 组路?.at(-1) !== 角色 || 初值 === null ||
        (行.objectId && 行.object_id && 行.objectId !== 行.object_id) ||
        [...组路, 名].some(段 => 段 === Gal关系根 || /[.\[\]<>\r\n]/.test(段)) ||
        行.updateRuleManual === true || 行.writers?.length || 行.gates?.length || 行.conds?.length) return null
  }
  return { 行, 初值 }
}

function Gal静态变量路径(名, 变量版本们) {
  const 路们 = new Set()
  for (const { 容器, 对象表 } of 变量版本们) {
    const 候选 = (容器.variables || []).filter(row => row.title === 名 && row.enabled !== false)
    if (候选.length > 1) return null
    if (!候选.length) continue
    const 组路 = Gal变量分组(候选[0], 对象表)
    if (!组路?.length || 组路[0] === 'stat_data' ||
        [...组路, 名].some(段 => /[.\[\]<>\r\n]/.test(段))) return null
    路们.add([...组路, 名].join('.'))
  }
  return 路们.size === 1 ? [...路们][0] : null
}

function Gal情境旗读法(规则, 变量版本们) {
  const 文 = 规则.replacement
  if (!规则.id?.startsWith('galgame-stage-') || typeof 文 !== 'string' ||
      !文.includes('<%# 情境提示：作者配置的节点 / _e深 / 事实旗标；条件不全时不输出 %>')) return 文
  return 文.replace(/(<% var _eQ\d+F_\d+ = )getvar\(("(?:[^"\\]|\\.)*")\); %>/g, (整行, 前缀, 字面) => {
    let 名
    try { 名 = JSON.parse(字面.replace(/\$\$/g, '$')) } catch { return 整行 }
    const 路径 = Gal静态变量路径(名, 变量版本们)
    if (!路径) return 整行
    const 路 = JSON.stringify(路径).replace(/\$/g, '$$$$')
    // 声明路径上的 false/0 仍是有效值，只有缺失才沿旧平铺档读取同名键。
    return 前缀 + 'getvar(' + 路 + ') ?? getvar(' + 字面 + '); %>'
  })
}

function Gal关系Schema(source, 路表, 初态) {
  const ast = parser.parse(source, { sourceType: 'module' })
  const 声明 = ast.program.body
    .map(node => node.type === 'ExportNamedDeclaration' ? node.declaration : node)
    .flatMap(node => node?.type === 'VariableDeclaration' ? node.declarations : [])
    .find(node => node.id?.name === 'Schema')
  if (!声明?.init) throw new Error('无法保护 Gal 关系变量：当前变量规则缺少 const Schema')
  const 原规则 = source.slice(声明.init.start, 声明.init.end)
  /* 把同一受管值投影给作者既有的 Schema（含旧路径引用和校验），产出时再删旧路径。
     模型对旧路径插入的伪值不会进入实际持久状态，也不会成为 EJS 的读取来源。 */
  const 预处理 = [
    'var 路表 = ' + JSON.stringify(路表),
    'var 根键 = ' + JSON.stringify(Gal关系根),
    'var 初态 = ' + JSON.stringify(初态),
    'function 是对象(x) { return !!x && typeof x === "object" && !Array.isArray(x) }',
    'function 读(o, 路) { return 路.reduce((v, k) => 是对象(v) && Object.hasOwn(v, k) ? v[k] : undefined, o) }',
    'function 写(o, 路, 值, 删除) {',
    '  var n = o;',
    '  for (var k of 路.slice(0, -1)) {',
    '    if (删除 && !是对象(n[k])) return;',
    '    n[k] = 是对象(n[k]) ? { ...n[k] } : {};',
    '    n = n[k];',
    '  }',
    '  if (删除) delete n[路.at(-1)]; else n[路.at(-1)] = 值;',
    '}'
  ].join('\n')
  const 受管字段 = Object.entries(初态).map(([名, 值]) =>
    JSON.stringify(名) + ':z.' + (typeof 值 === 'number' ? 'number()' : 'string()') + '.prefault(' + JSON.stringify(值) + ')')
  const 新规则 = `(() => {
  /* studio-gal-relation-state */
${预处理}
  return z.preprocess(input => {
    if (!是对象(input)) return input;
    var 旧 = { ...input }, 受管 = {};
    delete 旧[根键];
    for (var [名, 路们] of Object.entries(路表)) {
      var 值 = 读(input, [根键, 名]);
      if (值 === undefined && !Object.hasOwn(input, 根键)) {
        for (var 路 of 路们) {
          值 = 读(input, 路);
          if (值 !== undefined) break;
        }
      }
      if (值 === undefined) 值 = 初态[名];
      受管[名] = 值;
      for (var 路 of 路们) 写(旧, 路, 值, false);
    }
    return {旧, 受管};
  }, z.object({旧: (${原规则}), 受管: z.object({${受管字段.join(',')}})})).transform(({旧, 受管}) => {
    var 出 = { ...旧 };
    for (var 路们 of Object.values(路表)) for (var 路 of 路们) 写(出, 路, undefined, true);
    出[根键] = 受管;
    return 出;
  });
})()`
  return source.slice(0, 声明.init.start) + 新规则 + source.slice(声明.init.end)
}

function 图有程序关系结算(图) {
  if (!图 || typeof 图 !== 'object') return false
  if (图.表白 && Object.keys(图.表白.项 || {}).length > 0) return true
  if (图.亲密边界?.声明节点?.length > 0) return true
  const 列表 = [
    ...(Array.isArray(图.节点) ? 图.节点 : []).flatMap(n => [
      ...(Array.isArray(n?.关系影响) ? n.关系影响 : []),
      ...(Array.isArray(n?.结算?.关系影响) ? n.结算.关系影响 : []),
    ]),
    ...(Array.isArray(图.连线) ? 图.连线 : []).flatMap(l => [
      ...(Array.isArray(l?.关系影响) ? l.关系影响 : []),
      ...(Array.isArray(l?.结果?.关系影响) ? l.结果.关系影响 : []),
      ...(Array.isArray(l?.结算?.关系影响) ? l.结算.关系影响 : []),
    ]),
  ]
  return 列表.some(e => e && /^(?:好感度|心墙)_/.test(String(e.变量 || '')))
}

export function 保护Gal关系变量(card, 图) {
  if (!card || !图 || typeof card.variable_config !== 'string') return card
  const 有事件 = Object.keys(图.事件信号定义 || {}).length > 0
  const 有程序好感 = 有事件 && 图有程序关系结算(图)
  const 名们 = new Set(有事件 ? ['_事件信号运行', '_事件开场ID'] : [])
  if (图.开场标签?.可选?.length) 名们.add('主角_标签')
  for (const 项 of Object.values(图.亲密边界?.事件 || {})) {
    if (项.对象) 名们.add('厌恶_' + 项.对象)
  }
  /* 仅当导图确实配置了程序关系结算（关系影响/表白/亲密边界）时，才把好感与心墙收归 *Gal关系结算 禁模型改写；
     若作者/AI 导图 0 条关系影响（靠变量补丁推进日常好感），绝不锁死成“前端不结算、AI 也改不动”的死锁。 */
  for (const r of 有程序好感 && Array.isArray(图.关系) ? 图.关系 : []) {
    const m = /^好感度_(.+)$/.exec(String(r?.变量 || ''))
    if (!m) continue
    名们.add(m[0])
    for (const 前 of ['心墙_', '关系_', '里程碑_']) 名们.add(前 + m[1])
  }
  const 配置 = JSON.parse(card.variable_config)
  const EJS名表 = new Map()
  const 变量版本们 = [配置, ...(配置.versions || [])].map(容器 => ({
    容器, 对象表: new Map((容器.objects || []).map(row => [row.id, row])),
  }))
  for (const { 容器, 对象表 } of 变量版本们) {
    if (!名们.size) break
    const 原对象 = 容器.objects || []
    const 初始 = JSON.parse(JSON.stringify(容器.initial_state || {}))
    const 路表 = Object.create(null), 受管初始 = Object.create(null)
    const 变量 = 容器.variables || []
    const 已受管 = 原对象.find(o => o.id === Gal关系对象 && o.name === Gal关系根 && !o.parent_id && !o.parentId)
    if (已受管 && 容器.schema_code?.includes('/* studio-gal-relation-state */')) {
      const 候选 = 变量.filter(row => row.enabled !== false && 名们.has(row.title))
      if (!Object.hasOwn(初始, Gal关系根) || 候选.some(row => (row.object_id || row.objectId) !== Gal关系对象))
        throw new Error('已受管的 Gal 关系字段发生改变，请从作者工程重新生成变量')
      for (const row of 候选) EJS名表.set(row.title, row.title)
      continue
    }
    for (const row of 变量) {
      const 名 = row.title
      if (!名们.has(名) || row.enabled === false || !['number', 'string'].includes(row.type)) continue
      if (Object.hasOwn(路表, 名)) throw new Error('Gal 关系变量路径重复：' + 名)
      const 组路 = Gal变量分组(row, 对象表)
      if (!组路 || 组路.includes(Gal关系根)) throw new Error('Gal 关系变量分组无法识别：' + 名)
      const 原路 = [...组路, 名], 根路 = [名]
      const 叶 = 组路.reduce((o, k) => o?.[k], 初始)
      const 初 = 叶?.[名] ?? 初始[名] ?? 按类型取值(row.default_value, row.type, 名)
      受管初始[名] = 按类型取值(初, row.type, 名)
      路表[名] = 组路.length ? [原路, 根路] : [原路]
      EJS名表.set(名, 名)
      if (组路.length) EJS名表.set(原路.join('.'), 名)
      if (叶 && typeof 叶 === 'object') delete 叶[名]
      delete 初始[名]
    }
    if (!Object.keys(受管初始).length) continue
    if (Object.hasOwn(初始, Gal关系根) || 原对象.some(o => o.id === Gal关系对象 || o.name === Gal关系根))
      throw new Error('Gal 关系变量保留分组已被作者变量占用：' + Gal关系根)
    初始[Gal关系根] = 受管初始
    容器.initial_state = 初始
    容器.schema_code = Gal关系Schema(容器.schema_code, 路表, 受管初始)
    容器.objects = [...原对象, { id: Gal关系对象, name: Gal关系根, parent_id: '', enabled: true,
      description: '程序维护的角色关系、玩家性格标签与事件凭证', update_rule: '', dynamic_key: false,
      order: 原对象.length, tree_view_order: 原对象.length }]
    容器.variables = 变量.map(row => Object.hasOwn(路表, row.title) ? { ...row, object_id: Gal关系对象, objectId: Gal关系对象,
      read_mode: 'on_demand', update_rule: row.title === '主角_标签'
        ? '由玩家建角时选择，程序保存。剧情不能修改玩家选择的标签。'
        : '由程序根据已接受的事件回执维护。演出只用当前文字阶段和获准事实，请勿读取或复述结算原值、阈值和增减量。' } : row)
  }
  const 规则们 = (card.regex_rules || []).map(r => {
    if (!r.targets?.includes('SettingContent')) return r
    const 文 = Gal情境旗读法(r, 变量版本们)
    return 文 === r.replacement ? r : { ...r, replacement: 文 }
  })
  function EJS读受管(文, 正则替换) {
    if (typeof 文 !== 'string' || !文.includes('<%') || 文.startsWith('<% var __ekGalNames = ') || !/\bgetvar\s*\(/.test(文)) return 文
    const 调用 = /(?<![\w$.])getvar\s*\($/
    const 片段 = /"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|`(?:[^`\\]|\\[\s\S])*`|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|(?<![\w$.])getvar\s*\(/g
    const 实用 = new Map(), 普通路径 = new Map()
    let 有动态名 = false
    const 改 = 文.replace(/<%(?!#|%)[\s\S]*?%>/g, 段 => 段.replace(片段, (词, 位置) => {
      if (!调用.test(词)) return 词
      const 字面 = /^\s*(["'])([^"'\\\r\n]*)\1\s*(?=[,)])/.exec(段.slice(位置 + 词.length))
      if (字面) {
        const 名 = 字面[2]
        if (EJS名表.has(名)) 实用.set(名, EJS名表.get(名))
        else {
          const 路 = Gal静态变量路径(名, 变量版本们)
          if (!路 || 路.startsWith(Gal关系根 + '.')) return 词
          普通路径.set(名, 路)
        }
      } else {
        if (!EJS名表.size) return 词
        有动态名 = true
      }
      return '__ekGalGet('
    }))
    if (改 === 文) return 文
    const 读表 = JSON.stringify(Object.fromEntries(有动态名 ? EJS名表 : 实用))
    const 路表 = JSON.stringify(Object.fromEntries(普通路径))
    const 声明 = '<% var __ekGalNames = ' + 读表 + '; var __ekGalPaths = ' + 路表 + '; var __ekGalGet = function(key,opts) { ' +
      'if (Object.hasOwn(__ekGalNames,key)) return getvar(' + JSON.stringify(Gal关系根) + ')?.[__ekGalNames[key]]; ' +
      'if (Object.hasOwn(__ekGalPaths,key)) return getvar(__ekGalPaths[key], opts && { ...opts, defaults: undefined }) ?? getvar(key,opts); ' +
      'return getvar(key,opts); }; %>\n'
    return (正则替换 ? 声明.split('$').join('$$') : 声明) + 改
  }
  const 库 = typeof card.setting_library === 'string' && card.setting_library ? JSON.parse(card.setting_library) : null
  let 改过设定 = false
  for (const 版本 of 库?.versions || []) for (const 条 of 版本.entries || []) {
    if (条.content_mode !== 'ejs') continue
    const 正文 = EJS读受管(条.content)
    if (正文 !== 条.content) { 条.content = 正文; 改过设定 = true }
  }
  const 最终规则 = 规则们.map(r => {
    if (EJS名表.size && r.name === '应用页 · 状态栏（HUD）' && typeof r.replacement === 'string' && !r.replacement.includes(Gal关系根))
      return { ...r, replacement: r.replacement.replace(
        /await 修好感\(行\);\s*await 封顶\(行\);\s*await 补地板\(行\);/,
        'if (!Object.hasOwn(st, ' + JSON.stringify(Gal关系根) + ')) { $& }') }
    if (!r.targets?.includes('SettingContent')) return r
    const 替换 = EJS读受管(r.replacement, true)
    return 替换 === r.replacement ? r : { ...r, replacement: 替换 }
  })
  if (!EJS名表.size && !改过设定 && !最终规则.some((r, i) => r !== card.regex_rules[i])) return card
  return { ...card,
    ...(EJS名表.size ? { variable_config: JSON.stringify(配置) } : {}),
    ...(改过设定 ? { setting_library: JSON.stringify(库) } : {}),
    regex_rules: 最终规则 }
}
