// lib-variable-schema-overlay.mjs
//
// 变量 Schema 覆盖层：固定选项约束的校验与 refinement 片段生成。
//
// 现状：本模块包含两个固定选项约束辅助函数（校验约束数组、生成
// .superRefine(...) 源码字符串），以及一个已有的 AST 组合器
// overlayFixedChoices：它把 import、语句与导出/表达式重新组合成
// IIFE 局部作用域，并在末尾拼接 refinement。解析器由调用方通过
// parse 参数依赖注入，本模块不执行 source/eval，也不自带解析器依赖。
//
// 后续：尚未接入 server，也尚未在真实 Schema/宿主环境中接线验证。

import { Buffer } from 'node:buffer';

/**
 * 校验固定选项约束数组。
 *
 * 规则：
 * - constraints 必须是数组。
 * - 每项必须是对象；path 必须是非空数组，且每个元素为非空字符串。
 * - options 必须是非空数组，且要么全为字符串、要么全为数字。
 * - 字符串选项 trim 后不能为空；数字选项必须是有限值。
 * - options 内严格重复会被拒绝。
 * - 不同约束项之间 JSON.stringify(path) 重复会被拒绝。
 *
 * 不修改入参，返回 path/options 的克隆数组。
 *
 * @param {unknown} constraints
 * @returns {Array<{path: string[], options: Array<string|number>}>}
 */
export function validateFixedChoiceConstraints(constraints) {
  if (!Array.isArray(constraints)) {
    throw new Error('固定选项约束必须为数组');
  }

  const seenPaths = new Set();

  return constraints.map((rule, index) => {
    if (rule === null || typeof rule !== 'object' || Array.isArray(rule)) {
      throw new Error(`第 ${index} 条固定选项约束必须为对象`);
    }

    const { path, options } = rule;

    if (!Array.isArray(path) || path.length === 0) {
      throw new Error(`第 ${index} 条固定选项约束的 path 必须为非空数组`);
    }

    for (let i = 0; i < path.length; i += 1) {
      const segment = path[i];
      if (typeof segment !== 'string' || segment.length === 0) {
        throw new Error(`第 ${index} 条固定选项约束的 path 第 ${i} 段必须为非空字符串`);
      }
    }

    if (!Array.isArray(options) || options.length === 0) {
      throw new Error(`第 ${index} 条固定选项约束的 options 必须为非空数组`);
    }

    const allStrings = options.every((item) => typeof item === 'string');
    const allNumbers = options.every((item) => typeof item === 'number');
    if (!allStrings && !allNumbers) {
      throw new Error(`第 ${index} 条固定选项约束的 options 必须全为字符串或全为数字`);
    }

    const seenOptions = new Set();
    for (let i = 0; i < options.length; i += 1) {
      const option = options[i];
      if (allStrings) {
        if (option.trim().length === 0) {
          throw new Error(`第 ${index} 条固定选项约束的 options 第 ${i} 项不能为空字符串`);
        }
      } else if (!Number.isFinite(option)) {
        throw new Error(`第 ${index} 条固定选项约束的 options 第 ${i} 项必须为有限数字`);
      }

      if (seenOptions.has(option)) {
        throw new Error(`第 ${index} 条固定选项约束的 options 存在重复项`);
      }
      seenOptions.add(option);
    }

    const pathKey = JSON.stringify(path);
    if (seenPaths.has(pathKey)) {
      throw new Error(`第 ${index} 条固定选项约束的 path 与前面的约束重复`);
    }
    seenPaths.add(pathKey);

    return { path: path.slice(), options: options.slice() };
  });
}

/**
 * 生成固定选项约束对应的 .superRefine(...) 源码字符串。
 *
 * 生成逻辑：对每条约束按 path 逐段读取，只读取对象自身属性；
 * 任一步为 null/undefined/非 object，或缺少自身属性，即视为缺失并报告约束错误。
 * 最终取到的值若不在 options 中，则通过 ctx.addIssue 报错。
 *
 * 无约束时返回空字符串。只生成字符串，不执行。
 *
 * @param {unknown} constraints
 * @returns {string}
 */
export function fixedChoiceRefinement(constraints) {
  const rules = validateFixedChoiceConstraints(constraints);
  if (rules.length === 0) {
    return '';
  }

  const literal = JSON.stringify(rules);

  return (
    '.superRefine(function(value,ctx){' +
    'var __rules=' + literal + ';' +
    'for(var __ri=0;__ri<__rules.length;__ri+=1){' +
    'var __rule=__rules[__ri];' +
    'var __actual=value;' +
    'var __missing=false;' +
    'for(var __pi=0;__pi<__rule.path.length;__pi+=1){' +
    'var __key=__rule.path[__pi];' +
    'if(__actual===null||__actual===undefined||typeof __actual!=="object"||!Object.prototype.hasOwnProperty.call(__actual,__key)){' +
    '__missing=true;break;' +
    '}' +
    '__actual=__actual[__key];' +
    '}' +
    'if(__missing||__rule.options.indexOf(__actual)<0){' +
    "ctx.addIssue({code:'custom',path:__rule.path,message:'取值必须在固定选项中'});" +
    '}' +
    '}' +
    '})'
  );
}

/**
 * 校验单个 import 声明是否属于已核实 ElecKoi 宿主允许的来源。
 *
 * 允许：
 * - zod 的 ImportSpecifier，且 imported 为 Identifier、name 为 z（local 可别名）；
 * - lodash 的 ImportDefaultSpecifier。
 * 其他来源或其他导入形式一律拒绝。
 *
 * 宿主允许合法 zod/lodash 空 specifier 副作用 import（如 import 'zod'），
 * 因此 specifiers 只验证为数组，不因长度为 0 拒绝；来源白名单仍强制。
 *
 * AST 来自 Babel，ImportDeclaration.source 的类型为 StringLiteral（不是
 * ESTree 的 Literal）。
 *
 * @param {any} node
 */
function assertAllowedImportDeclaration(node) {
  const source = node.source;
  if (
    source === null ||
    typeof source !== 'object' ||
    source.type !== 'StringLiteral' ||
    typeof source.value !== 'string'
  ) {
    throw new Error('overlayFixedChoices: import 缺少有效的模块名');
  }

  const specifiers = node.specifiers;
  if (!Array.isArray(specifiers)) {
    throw new Error(`overlayFixedChoices: import specifiers 必须为数组（${source.value}）`);
  }

  if (source.value === 'zod') {
    const ok = specifiers.every(
      (specifier) =>
        specifier !== null &&
        typeof specifier === 'object' &&
        specifier.type === 'ImportSpecifier' &&
        specifier.imported !== null &&
        typeof specifier.imported === 'object' &&
        specifier.imported.type === 'Identifier' &&
        specifier.imported.name === 'z' &&
        specifier.local !== null &&
        typeof specifier.local === 'object' &&
        specifier.local.type === 'Identifier'
    );
    if (!ok) {
      throw new Error('overlayFixedChoices: zod 只允许 import { z as 别名 } 形式的 ImportSpecifier');
    }
    return;
  }

  if (source.value === 'lodash') {
    const ok = specifiers.every(
      (specifier) =>
        specifier !== null &&
        typeof specifier === 'object' &&
        specifier.type === 'ImportDefaultSpecifier' &&
        specifier.local !== null &&
        typeof specifier.local === 'object' &&
        specifier.local.type === 'Identifier'
    );
    if (!ok) {
      throw new Error('overlayFixedChoices: lodash 只允许默认导入 ImportDefaultSpecifier');
    }
    return;
  }

  throw new Error(`overlayFixedChoices: 不允许的 import 来源 ${source.value}`);
}

/**
 * 校验一个 AST 节点的 start/end 落在源码范围内的合法整数区间。
 *
 * @param {any} node
 * @param {number} sourceLength
 * @param {string} label
 */
function assertNodeRange(node, sourceLength, label) {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    throw new Error(`overlayFixedChoices: ${label} 不是有效的 AST 节点`);
  }
  const { start, end } = node;
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    throw new Error(`overlayFixedChoices: ${label} 的 start/end 必须为整数`);
  }
  if (start < 0 || end < start || end > sourceLength) {
    throw new Error(`overlayFixedChoices: ${label} 的 start/end 超出源码范围`);
  }
}

/**
 * 把固定选项约束叠加到模块源码上，重新组合为一个 IIFE 导出的 Schema。
 * （私有实现；对外的旧约束剥离与元数据包装见 overlayFixedChoices。）
 *
 * 组合规则：
 * - 无约束（refinement 为空字符串）时原样返回 source；
 * - 解析器由调用方注入，调用 parse(source, { sourceType: 'module' })，
 *   不使用 eval/Function 执行任何源码；
 * - 只保留 allowlist 内的 zod/lodash import 原文；
 * - export default 的表达式作为 result；export named 只取 declaration 原文；
 *   program.body 中唯一的 ExpressionStatement 的表达式作为 result；
 *   其余语句原文按源码顺序放入 statements；
 * - 默认 result 为 'Schema'，最终拼成：
 *   imports + IIFE（statements + return result）+ refinement + ';'
 * 原代码全部位于 IIFE 局部作用域，末尾 refine 不受作者声明干扰。
 *
 * @param {unknown} source
 * @param {unknown} constraints
 * @param {unknown} parse
 * @returns {string}
 */
function composeFixedChoices(source, constraints, parse) {
  const refinement = fixedChoiceRefinement(constraints);
  if (refinement === '') {
    return source;
  }

  if (typeof source !== 'string') {
    throw new TypeError('overlayFixedChoices: source 必须为字符串');
  }
  if (typeof parse !== 'function') {
    throw new TypeError('overlayFixedChoices: parse 必须为函数');
  }

  const ast = parse(source, { sourceType: 'module' });
  if (
    ast === null ||
    typeof ast !== 'object' ||
    ast.program === null ||
    typeof ast.program !== 'object' ||
    !Array.isArray(ast.program.body)
  ) {
    throw new Error('overlayFixedChoices: parse 返回值的 program.body 必须为数组');
  }

  const body = ast.program.body;
  const sliceNode = (node, label) => {
    assertNodeRange(node, source.length, label);
    return source.slice(node.start, node.end);
  };

  body.forEach((node, index) => {
    assertNodeRange(node, source.length, `program.body[${index}]`);
  });

  const uniqueExpression =
    body.length === 1 && body[0].type === 'ExpressionStatement' ? body[0] : null;

  const imports = [];
  const statements = [];
  let result = 'Schema';

  for (const node of body) {
    switch (node.type) {
      case 'ImportDeclaration': {
        assertAllowedImportDeclaration(node);
        imports.push(sliceNode(node, 'ImportDeclaration'));
        break;
      }
      case 'ExportDefaultDeclaration': {
        const declaration = node.declaration;
        if (declaration === null || typeof declaration !== 'object') {
          throw new Error('overlayFixedChoices: export default 缺少声明');
        }
        if (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') {
          throw new Error(
            'overlayFixedChoices: export default 不允许 FunctionDeclaration/ClassDeclaration'
          );
        }
        result = '(' + sliceNode(declaration, 'export default 声明') + ')';
        break;
      }
      case 'ExportNamedDeclaration': {
        const declaration = node.declaration;
        if (declaration === null || declaration === undefined || typeof declaration !== 'object') {
          throw new Error('overlayFixedChoices: export named 缺少 declaration');
        }
        statements.push(sliceNode(declaration, 'export named declaration'));
        break;
      }
      case 'ExpressionStatement': {
        if (node !== uniqueExpression) {
          statements.push(sliceNode(node, 'ExpressionStatement'));
        }
        break;
      }
      default: {
        statements.push(sliceNode(node, `${node.type || '未知'} 语句`));
      }
    }
  }

  if (uniqueExpression !== null) {
    result = sliceNode(uniqueExpression.expression, '唯一 ExpressionStatement 的表达式');
  }

  return (
    imports.join('\n') +
    '\nexport default (() => {\n' +
    statements.join('\n') +
    '\nreturn (' +
    result +
    ');\n})()' +
    refinement +
    ';\n'
  );
}

/** 插件规则包装标记；标记不用于信任任意代码，只允许精确生成文本剥离。 */
const FIXED_CHOICES_MARKER = '/*ELECKOI_FIXED_CHOICES_V1:';

/** 标记与正文之间的分隔串。 */
const FIXED_CHOICES_SEPARATOR = '*/\n';

/** 标记内容与正文不一致时抛出的统一错误。 */
const FIXED_CHOICES_MISMATCH = '插件规则标记与正文不一致，请核对手写规则';

/**
 * 在模块源码上叠加固定选项约束，同时可剥离上一次由本函数生成的旧包装。
 *
 * 输入若以上次导出的标记开头，则按标记精确还原：
 * - 只解析标记内的 JSON 元数据（base64 + JSON.parse），不执行元数据里的任何代码；
 * - 元数据中的 source 必须为字符串且不以标记开头，constraints 用
 *   validateFixedChoiceConstraints 校验；
 * - 用同一份 source/constraints 重新生成 expected 文本，与输入逐字比对
 *   （忽略首尾空白）；不一致即抛错，绝不悄悄删除未知内容；
 * - 校验通过后以元数据里的原作者源码为工作源码，因此修改/关闭选项时不再嵌套。
 *
 * 之后若约束为空，直接返回恢复出的源码；否则生成新的标记包装：
 *   marker + base64(JSON{source, constraints}) + separator + composeFixedChoices(...)
 *
 * @param {unknown} source
 * @param {unknown} constraints
 * @param {unknown} parse
 * @returns {string}
 */
/**
 * 读取本模块上一次生成的固定选项包装。
 *
 * 只做精确前缀与标记解析，不执行任何源码；标记不匹配时返回 null。
 * 供后续还要改 Schema 的生成链（玩家身份、修仙成长声明）先取回原作者
 * Schema 与约束，改完再用 overlayFixedChoices 重新包装。
 *
 * @param {unknown} source
 * @returns {{ source: string, constraints: Array<{path: string[], options: Array<string|number>}> } | null}
 */
export function unwrapFixedChoices(source) {
  if (typeof source !== 'string' || !source.startsWith(FIXED_CHOICES_MARKER)) return null;
  const separatorIndex = source.indexOf(FIXED_CHOICES_SEPARATOR);
  if (separatorIndex < 0) return null;
  const payload = source.slice(FIXED_CHOICES_MARKER.length, separatorIndex);
  let meta;
  try {
    meta = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (
    meta === null ||
    typeof meta !== 'object' ||
    Array.isArray(meta) ||
    typeof meta.source !== 'string' ||
    meta.source.startsWith(FIXED_CHOICES_MARKER)
  ) {
    return null;
  }
  return { source: meta.source, constraints: meta.constraints };
}

export function overlayFixedChoices(source, constraints, parse) {
  if (typeof source === 'string' && source.startsWith(FIXED_CHOICES_MARKER)) {
    const separatorIndex = source.indexOf(FIXED_CHOICES_SEPARATOR);
    if (separatorIndex < 0) {
      throw new Error(FIXED_CHOICES_MISMATCH);
    }

    const payload = source.slice(FIXED_CHOICES_MARKER.length, separatorIndex);

    let meta;
    try {
      meta = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    } catch {
      throw new Error(FIXED_CHOICES_MISMATCH);
    }

    if (
      meta === null ||
      typeof meta !== 'object' ||
      Array.isArray(meta) ||
      typeof meta.source !== 'string' ||
      meta.source.startsWith(FIXED_CHOICES_MARKER)
    ) {
      throw new Error(FIXED_CHOICES_MISMATCH);
    }

    const metaConstraints = validateFixedChoiceConstraints(meta.constraints);
    const expected =
      FIXED_CHOICES_MARKER +
      payload +
      FIXED_CHOICES_SEPARATOR +
      composeFixedChoices(meta.source, metaConstraints, parse);

    if (expected.trim() !== source.trim()) {
      throw new Error(FIXED_CHOICES_MISMATCH);
    }

    source = meta.source;
  }

  const rules = validateFixedChoiceConstraints(constraints);
  if (rules.length === 0) {
    return source;
  }

  const body = composeFixedChoices(source, rules, parse);
  const payload = Buffer.from(
    JSON.stringify({ source, constraints: rules }),
    'utf8'
  ).toString('base64');

  return FIXED_CHOICES_MARKER + payload + FIXED_CHOICES_SEPARATOR + body;
}
