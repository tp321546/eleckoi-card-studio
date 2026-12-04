// 变量导出的纯函数：固定选项约束，以及普通页脚作者公开变量的合法初值投影。
import parser from './vendor/babel-parser/index.cjs';
import { overlayFixedChoices } from './lib-variable-schema-overlay.mjs';

const 危险公开变量名 = new Set(['__proto__', 'prototype', 'constructor']);
const 自有 = (对象, 键) => !!对象 && Object.prototype.hasOwnProperty.call(对象, 键);

function 活动变量版本(卡) {
  let 配置 = 卡?.variable_config ?? 卡?.variableConfig;
  if (typeof 配置 === 'string') {
    try { 配置 = JSON.parse(配置); } catch { return null; }
  }
  if (!配置 || typeof 配置 !== 'object' || Array.isArray(配置)) return null;
  const 版本们 = Array.isArray(配置.versions) && 配置.versions.length ? 配置.versions : [配置];
  const 活动id = String(配置.active_version_id ?? 配置.activeVersionId ?? '');
  return 版本们.find(版 => 版 && String(版.id ?? 版.active_version_id ?? '') === 活动id) || 版本们[0] || null;
}

function 默认值转类型(定义, 原值) {
  const 类型 = String(定义?.type || '').toLowerCase();
  if (类型 === 'boolean') {
    if (typeof 原值 === 'boolean') return 原值;
    if (原值 === 'true') return true;
    if (原值 === 'false') return false;
    return undefined;
  }
  if (类型 === 'number') {
    const 数 = typeof 原值 === 'number' ? 原值
      : (typeof 原值 === 'string' && 原值.trim() ? Number(原值) : NaN);
    return Number.isFinite(数) ? 数 : undefined;
  }
  if (类型 === 'string') return typeof 原值 === 'string' ? 原值 : String(原值 ?? '');
  return 原值;
}

function 初值类型合法(定义, 值) {
  const 类型 = String(定义?.type || '').toLowerCase();
  if (类型 === 'boolean') return typeof 值 === 'boolean';
  if (类型 === 'number') return typeof 值 === 'number' && Number.isFinite(值);
  if (类型 === 'string') return typeof 值 === 'string';
  if (类型 === 'array') return Array.isArray(值);
  return true;
}

/* 只投影作者在制作区明确公开的名字。活动版本的 initial_state 是真源；
   仅当该版本没有这个键时，才用同一变量的 default_value 按类型还原。
   不补内部变量、不猜同名前缀、不把 false/0 当空值。 */
export function 公开变量初值(卡, 公开名单) {
  if (!Array.isArray(公开名单) || !公开名单.length) return {};
  const 版 = 活动变量版本(卡);
  if (!版) return {};
  const 初态 = 版.initial_state ?? 版.initialState;
  const 定义们 = Array.isArray(版.variables) ? 版.variables : [];
  const 出 = {};
  for (const 原名 of 公开名单) {
    if (typeof 原名 !== 'string') continue;
    const 名 = 原名.trim();
    if (!名 || 危险公开变量名.has(名) || 自有(出, 名)) continue;
    const 定义 = 定义们.find(v => v && v.enabled !== false && String(v.title ?? v.name ?? v.名 ?? '') === 名);
    if (!定义) continue;
    if (初态 && typeof 初态 === 'object' && !Array.isArray(初态) && 自有(初态, 名)) {
      if (初值类型合法(定义, 初态[名])) 出[名] = 初态[名];
      continue;
    }
    const 默认原值 = 定义.default_value ?? 定义.defaultValue;
    if (默认原值 === undefined) continue;
    const 默认值 = 默认值转类型(定义, 默认原值);
    if (默认值 !== undefined) 出[名] = 默认值;
  }
  return 出;
}

export function applyAuthorFixedChoices(source, config) {
  const vars = (config?.variables || []).filter(
    (v) =>
      v &&
      v.enabled !== false &&
      Object.prototype.hasOwnProperty.call(v, '固定选项') &&
      v.固定选项 !== undefined
  );
  if (!vars.length) return overlayFixedChoices(source, [], parser.parse);
  const objects = new Map(
    (config?.objects || []).filter((o) => o && o.enabled !== false).map((o) => [String(o.id), o])
  );
  function objectPath(id, stack = []) {
    id = String(id);
    const o = objects.get(id);
    if (!o) return [];
    if (stack.includes(id)) throw new Error('变量分组父子关系成环：' + stack.concat(id).join(' → '));
    const name = String(o.name || o.title || o.id || '');
    return (
      o.parentId && objects.has(String(o.parentId)) ? objectPath(o.parentId, stack.concat(id)) : []
    ).concat(name);
  }
  const constraints = vars.map((v) => {
    if (
      !['string', 'number'].includes(v.type) ||
      !Array.isArray(v.固定选项) ||
      v.固定选项.some((x) => typeof x !== v.type)
    )
      throw new Error('变量固定选项类型无效：' + v.title);
    return {
      path: (v.objectId && objects.has(String(v.objectId)) ? objectPath(v.objectId) : []).concat(
        String(v.title)
      ),
      options: v.固定选项.slice(),
    };
  });
  return overlayFixedChoices(source, constraints, parser.parse);
}
