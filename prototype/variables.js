/* ============================================================
   variables.js · 状态 / 变量（独立模块）
   ElecKoi 里它导出到 variableConfigJson —— 和 settingLibraryJson 平级，
   不是设定库条目的一部分。所以这里单独成页。

   结构照抄 ElecKoi：
     VariableItemConfig   { id,title,objectId,enabled,type,defaultValue,
                            description,updateRule,readMode,order,... }
     VariableObjectConfig { id,name,parentId,enabled,description,updateRule,
                            dynamicKey,order,... }
     type: '' | 'number' | 'string' | 'boolean' | 'array'
     readMode: 'required' | 'on_demand'    ← 变量自己也有必读/按需

   我额外记两种结构化边（用来生成 updateRule，作者不用手打）：
     writers[]  谁改它：{ short, op, value, when }   op: set|add|sub
     gates[]    它卡谁：{ short, cond }
   ============================================================ */

var VARS = { name: '', schemaCode: '', objects: [], variables: [], expanded: {} };

var VAR_TYPES = [
  { id: 'number',  label: '数字' },
  { id: 'string',  label: '文字' },
  { id: 'boolean', label: '是/否' },
  { id: 'array',   label: '列表' },
  { id: '',        label: '不指定' }
];
var VAR_READ = [
  { id: 'required',  label: '必读',  desc: '每轮都摆在 AI 面前' },
  { id: 'on_demand', label: '按需',  desc: 'AI 需要时才去看' }
];
function 变量读法下拉(v, i, 样式) {
  var h = '<select' + (样式 ? ' class="' + 样式 + '"' : '') + ' data-vv-read="' + i + '" aria-label="读法">';
  VAR_READ.forEach(function (m) {
    h += '<option value="' + m.id + '" title="' + m.desc + '"' +
      ((v.readMode || 'required') === m.id ? ' selected' : '') + '>' + m.label + '</option>';
  });
  return h + '</select>';
}
var VAR_OPS = [
  { id: 'set', label: '设为' },
  { id: 'add', label: '加上' },
  { id: 'sub', label: '减去' }
];

/* 一句话说明"这个变量在玩的时候会怎么起作用" ——
   光看名字和值，用户还是不知道它干嘛的。 */
function 变量用在哪(x) {
  var t = String(x.title || '')
  if (x.type === 'boolean') {
    if (/锁|门|开关|on|off/i.test(t)) return 'AI 判断能不能通过、要不要描述它开着的时候看这个'
    if (/找|发现|知道|解锁|完成/.test(t)) return '这是一件"做到没有"的事，AI 靠它决定后面怎么写'
    return '是个"是 / 否"的开关，AI 每轮都知道它现在是哪边'
  }
  if (x.type === 'number') {
    if (/潮|水位|水位|高度|温度/.test(t)) return '会涨会落，AI 写环境的时候拿它当依据'
    if (/油|血|精力|体力|钱|弹药|数量/.test(t)) return '会被消耗，AI 该让剧情反映它还剩多少'
    return '是个数字，AI 每轮都能看到它现在是多少'
  }
  if (x.type === 'string' || x.type === 'text') return '是一段文字，AI 每轮都能看到它现在写的是什么'
  return 'AI 每轮都能看到它现在的值'
}

var 变量读取序号 = { 作者: 0, 导图: 0 };
var 变量写入序号 = 0;
var AUTHOR_VARS_CONFIRMED = null;
function 记录作者变量身份() {
  AUTHOR_VARS_CONFIRMED = { project: STORE.project, vault: STORE.vault, vars: VARS };
}
STORE.currentAuthorVars = function () {
  var c = AUTHOR_VARS_CONFIRMED;
  return c && c.project === STORE.project && c.vault === STORE.vault && c.vars === VARS ? VARS : null;
};
/* 服务端在反向竞态里保留了训练家新种子时，变量页不能继续显示旧值。
   这里用响应里的实际种子校正内存和当前输入框，不重画整页。 */
function 校正训练家种子显示(种子) {
  if (typeof 种子 !== 'string') return;
  var 索引 = -1;
  for (var i = 0; i < (VARS.variables || []).length; i++) {
    var v = VARS.variables[i];
    if (v && v.title === '训练家_档' && !v.objectId) { v.defaultValue = 种子; 索引 = i; }
  }
  try { if (typeof STORY !== 'undefined' && STORY) STORY.变量表 = VARS; } catch (e) {}
  if (索引 < 0 || typeof document === 'undefined' || !document.querySelector) return;
  var el = document.querySelector('[data-vv-def="' + 索引 + '"]');
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.value !== 种子) el.value = 种子;
}
STORE.loadVars = async function (仅导图) {
  if (!STORE.live || AUTHOR_VAR_SAVING) return null;
  var 目标 = 仅导图 === true ? '导图' : '作者';
  var 序号 = ++变量读取序号[目标], 写入 = 变量写入序号;
  var 工程 = STORE.project, 库 = STORE.vault, 表 = VARS;
  var 图表 = 目标 === '导图' ? STORY.变量表 : null;
  try {
    var 签名 = JSON.stringify(表), 图签名 = JSON.stringify(图表);
    var r = await fetch('/api/variables', { cache: 'no-store' });
    if (!r.ok) return null;
    var d = await r.json();
    if (!d.ok || !d.vars || !Array.isArray(d.vars.variables)) return null;
    if (序号 !== 变量读取序号[目标] || 写入 !== 变量写入序号 || STORE.project !== 工程 || STORE.vault !== 库 ||
        VARS !== 表 || JSON.stringify(VARS) !== 签名) return null;
    if (目标 === '导图') {
      if (STORY.变量表 !== 图表 || JSON.stringify(STORY.变量表) !== 图签名) return null;
      STORY.变量表 = d.vars;
    } else {
      VARS = d.vars;
      if (typeof STORY !== 'undefined' && STORY && (!STORY.变量表 || STORY.变量表 === 表)) STORY.变量表 = VARS;
      if (typeof clearAuthorOptionsDrafts === 'function') clearAuthorOptionsDrafts();
      记录作者变量身份();
    }
    return d.vars;
  } catch (e) { return null }
};
STORE.saveVars = function () {
  变量写入序号++;
  /* 导图那边读的是 STORY.变量表（一次性载入）。变量页新加 / 改完之后如果不同步，
     导图体检会报「缺幂等旗标」、连线对话框的变量下拉也是空的 —— 得刷新页面才恢复。
     这里在存盘时把内存里这份直接递过去（VARS 就是真源），存不存得上都不影响本页。 */
  try { if (typeof STORY !== 'undefined' && STORY) STORY.变量表 = VARS; } catch (e) {}
  if (!STORE.live) return Promise.resolve({ ok: true });
  return STORE.post('/api/variables', {
    vars: VARS, expectedProject: STORE.project, expectedVault: STORE.vault
  }).then(function (r) {
    if (r && r.ok === true && r.保留训练家种子 === true && typeof r.训练家种子 === 'string') {
      校正训练家种子显示(r.训练家种子);
    }
    return r;
  });
};

/* ============================================================
   saveVarsCandidate —— 只负责把候选变量表可靠地落盘
   ------------------------------------------------------------
   规则：
     · 离线 / 没有 post 接口 → 直接 {ok:false}，不动内存里的 VARS
     · 存之前记下 VARS 本体、它的 JSON 签名、当前 STORE.project / vault
     · 只有服务端回 ok===true 且不是 local 兜底，并且上面记的东西一个没变，
       才把 VARS 换成候选并同步 STORY.变量表
     · 任何一步不对 → {ok:false,error}，VARS 保持原样
     · 同一时刻只允许一个保存在跑（AUTHOR_VAR_SAVING）
   候选的校验 / 构造不在这里做（另有任务）。
   ============================================================ */
var AUTHOR_VAR_SAVING = false;
STORE.saveVarsCandidate = async function (candidate) {
  if (AUTHOR_VAR_SAVING) return { ok: false, error: '已有变量保存正在进行' };
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || !Array.isArray(candidate.variables)) {
    return { ok: false, error: '候选变量表格式不对' };
  }
  if (!STORE.live || typeof STORE.post !== 'function') return { ok: false, error: '离线或保存接口不可用' };
  AUTHOR_VAR_SAVING = true;
  变量写入序号++;
  try {
    var 原VARS = VARS;
    var 原签名;
    try { 原签名 = JSON.stringify(原VARS); } catch (e) { return { ok: false, error: '当前变量表无法序列化' }; }
    var 原工程 = STORE.project, 原库 = STORE.vault;
    var result = await STORE.post('/api/variables', {
      vars: candidate, expectedProject: 原工程, expectedVault: 原库
    });
    if (!result || result.ok !== true || result.local) {
      return { ok: false, error: (result && result.error) || '服务端未确认保存' };
    }
    var 现签名;
    try { 现签名 = JSON.stringify(VARS); } catch (e) { 现签名 = null; }
    if (VARS !== 原VARS || 现签名 !== 原签名 || STORE.project !== 原工程 || STORE.vault !== 原库) {
      return {
        ok: false, saved: true, conflict: true,
        error: '服务端已保存，但当前工程或变量已变化；请重新加载对应工程核对，勿直接重复创建'
      };
    }
    if (result.保留训练家种子 === true && typeof result.训练家种子 === 'string') {
      var 候选账 = (candidate.variables || []).filter(function (x) { return x && x.title === '训练家_档' && !x.objectId; })[0];
      if (候选账) 候选账.defaultValue = result.训练家种子;
    }
    VARS = candidate;
    try { if (typeof STORY !== 'undefined' && STORY) STORY.变量表 = VARS; } catch (e) {}
    记录作者变量身份();
    if (result.保留训练家种子 === true && typeof result.训练家种子 === 'string') 校正训练家种子显示(result.训练家种子);
    return { ok: true, ...(result.保留训练家种子 === true ? { 保留训练家种子: true, 训练家种子: result.训练家种子 } : {}) };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  } finally {
    AUTHOR_VAR_SAVING = false;
  }
};

function 变量ID分配器(变量们) {
  var 已用 = new Set();
  (变量们 || []).forEach(function (v) {
    if (v && v.id != null) 已用.add(String(v.id));
  });
  return function () {
    var id;
    do {
      id = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    } while (已用.has(id));
    已用.add(id);
    return id;
  };
}

function newVarItem() {
  return {
    id: 变量ID分配器(VARS.variables)(),
    title: '新变量', objectId: '', enabled: true, type: 'number',
    defaultValue: '0', description: '', updateRule: '', readMode: 'required',
    order: VARS.variables.length, writers: [], gates: []
  };
}

/* ============================================================
   saveAuthorVariableOptions —— 给已有变量设 / 清固定选项
   ------------------------------------------------------------
   · 先只读 VARS 校验：索引、目标变量、type
   · 再克隆整份 VARS，只改目标变量，其余字段原样保留
   · 交给 saveVarsCandidate 落盘 —— **成功之前不动 VARS**
   · enabled=false 只删候选里的「固定选项」，默认值不动
   ============================================================ */
async function saveAuthorVariableOptions(index, spec) {
  try {
    if (!Number.isInteger(index) || index < 0) return { ok: false, error: '变量索引必须是有效整数' };
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      return { ok: false, error: '选项规格格式不对' };
    }
    if (typeof spec.enabled !== 'boolean') return { ok: false, error: 'enabled 必须是布尔值' };

    var 现有 = Array.isArray(VARS.variables) ? VARS.variables : [];
    if (index >= 现有.length) return { ok: false, error: '变量索引超出范围' };
    var 变量 = 现有[index];
    if (!变量 || typeof 变量 !== 'object') return { ok: false, error: '目标变量不存在' };
    var 类型 = 变量.type;

    var 选项 = null;
    var 默认存 = null;
    if (spec.enabled) {
      if (类型 !== 'string' && 类型 !== 'number') {
        return { ok: false, error: '只有文字或数字变量能设固定选项' };
      }
      if (typeof spec.lines !== 'string') return { ok: false, error: '选项内容必须是文字' };
      if (typeof spec.defaultValue !== 'string') return { ok: false, error: '默认值必须是文字' };

      var 行们 = spec.lines.split(/\r?\n/);
      选项 = [];
      var 见过 = new Set();
      for (var i = 0; i < 行们.length; i++) {
        var 原行 = 行们[i];
        if (!原行.trim()) continue;
        var 值;
        if (类型 === 'number') {
          值 = Number(原行);
          if (!isFinite(值)) return { ok: false, error: '固定选项里的数字必须是有限数字' };
        } else {
          值 = 原行;
        }
        if (见过.has(值)) return { ok: false, error: '固定选项不能重复' };
        见过.add(值);
        选项.push(值);
      }
      if (!选项.length) return { ok: false, error: '固定选项必须是非空数组' };

      if (类型 === 'number') {
        var 默数 = Number(spec.defaultValue);
        if (!spec.defaultValue.trim() || !isFinite(默数)) {
          return { ok: false, error: '数字变量的默认值必须是有限数字' };
        }
        if (选项.indexOf(默数) < 0) return { ok: false, error: '默认值必须在固定选项里' };
        默认存 = String(默数);
      } else {
        if (选项.indexOf(spec.defaultValue) < 0) return { ok: false, error: '默认值必须在固定选项里' };
        默认存 = String(spec.defaultValue);
      }
    }

    var candidate;
    try { candidate = JSON.parse(JSON.stringify(VARS)); } catch (e) {
      return { ok: false, error: '当前变量表无法克隆' };
    }
    if (!candidate || !Array.isArray(candidate.variables) || !candidate.variables[index]) {
      return { ok: false, error: '当前变量表格式不对' };
    }
    var 目标 = candidate.variables[index];
    if (!spec.enabled) {
      delete 目标.固定选项;
    } else {
      目标.固定选项 = 选项;
      目标.defaultValue = 默认存;
    }

    var 结果 = await STORE.saveVarsCandidate(candidate);
    if (!结果 || 结果.ok !== true) {
      var 失败 = { ok: false, error: (结果 && 结果.error) || '保存失败' };
      if (结果 && typeof 结果 === 'object') {
        if (结果.saved !== undefined) 失败.saved = 结果.saved;
        if (结果.conflict !== undefined) 失败.conflict = 结果.conflict;
      }
      return 失败;
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  }
}

/* ============================================================
   列表默认值可序列化校验
   ------------------------------------------------------------
   JSON.stringify 会静默吞掉 undefined / 函数 / symbol / NaN / Infinity，
   非普通对象（Date、Map、类实例……）也会被换掉形状 —— 落盘后作者看到的
   默认值就和当初写的不是一回事（[1e999] → [null] 就是最典型的一种）。
   所以进 stringify 之前先递归看一遍：只放行 null / 文字 / 布尔 /
   有限数字 / 数组 / 普通对象，其余（含循环引用）一律拒绝。
   ============================================================ */
function 列表值可序列化(值, 父栈) {
  if (值 === null) return true;
  var t = typeof 值;
  if (t === 'string' || t === 'boolean') return true;
  if (t === 'number') return isFinite(值);
  if (t !== 'object') return false;

  var 栈 = 父栈 || [];
  if (栈.indexOf(值) >= 0) return false;

  if (Object.prototype.toString.call(值) === '[object Array]') {
    var 下一层 = 栈.concat([值]);
    for (var i = 0; i < 值.length; i++) {
      if (!列表值可序列化(值[i], 下一层)) return false;
    }
    return true;
  }

  if (Object.prototype.toString.call(值) !== '[object Object]') return false;
  var 原型 = Object.getPrototypeOf(值);
  if (原型 !== Object.prototype && 原型 !== null) return false;

  var 键 = Object.keys(值);
  var 下一层2 = 栈.concat([值]);
  for (var k = 0; k < 键.length; k++) {
    if (!列表值可序列化(值[键[k]], 下一层2)) return false;
  }
  return true;
}

/* ============================================================
   authorVariablePath —— 变量在对象树里的完整路径
   ------------------------------------------------------------
   从 objectId 找到组，沿 parentId 往上遍历，组名取
   name || title || id，用 '/' 连起来，最后接变量 title。
   缺组 / 组已关闭 / 链上有循环 / 组名为空 → 返回空字符串。
   objectId 为空表示顶层，路径就是变量自己。
   本函数只读传入的 objects，不碰其他模块，便于独立测试。
   ============================================================ */
function authorVariablePath(title, objectId, objects, 分隔符) {
  var 名 = typeof title === 'string' ? title : '';
  if (!名) return '';
  var 组表 = Array.isArray(objects) ? objects : [];
  var 段 = [];
  var 走过 = [];
  var 当前 = objectId == null ? '' : String(objectId);
  while (当前) {
    if (走过.indexOf(当前) >= 0) return '';
    var 组 = null;
    for (var i = 0; i < 组表.length; i++) {
      if (组表[i] && 组表[i].id === 当前) { 组 = 组表[i]; break; }
    }
    if (!组 || 组.enabled === false) return '';
    var 组名 = 组.name || 组.title || 组.id;
    if (typeof 组名 !== 'string') return '';
    组名 = 组名.trim();
    if (!组名) return '';
    走过.push(当前);
    段.unshift(组名);
    当前 = 组.parentId == null ? '' : String(组.parentId);
  }
  return 段.concat([名]).join(分隔符 == null ? '/' : 分隔符);
}

function 变量引用盘点(变量们) {
  var 出 = { 条目: [], 开场: [] };
  var 已记 = {};
  var 开场 = (typeof OPENINGS !== 'undefined' && OPENINGS && Array.isArray(OPENINGS.items)) ? OPENINGS.items : [];
  (Array.isArray(变量们) ? 变量们 : []).forEach(function (v) {
    if (!v) return;
    var 路径 = authorVariablePath(v.title, v.objectId, VARS.objects);
    if (!路径) return;
    var 条目 = [];
    if (typeof 变量被哪些条目用 === 'function') {
      try { 条目 = 变量被哪些条目用(路径) || []; } catch (e) { 条目 = []; }
    }
    条目.forEach(function (e) {
      if (!e) return;
      var 键 = 'E\n' + 路径 + '\n' + String(e.short || '');
      if (已记[键]) return;
      已记[键] = true;
      出.条目.push({ 路径: 路径, short: e.short || '', title: e.title || e.short || '（没标题）' });
    });
    开场.forEach(function (o, i) {
      if (!o || !o.vars || typeof o.vars !== 'object' || Array.isArray(o.vars)) return;
      if (!Object.prototype.hasOwnProperty.call(o.vars, 路径)) return;
      var 键 = 'O\n' + 路径 + '\n' + String(o.id || i);
      if (已记[键]) return;
      已记[键] = true;
      出.开场.push({ 路径: 路径, title: o.title || ('开场 ' + (i + 1)) });
    });
  });
  return 出;
}

function 对象子树变量(对象) {
  var 出 = [];
  if (!对象 || !对象.id) return 出;
  var 组表 = VARS.objects || [], 组 = [String(对象.id)], 变 = true;
  while (变) {
    变 = false;
    组表.forEach(function (o) {
      if (!o || !o.id || o.parentId == null || o.parentId === '') return;
      if (组.indexOf(String(o.parentId)) < 0 || 组.indexOf(String(o.id)) >= 0) return;
      组.push(String(o.id));
      变 = true;
    });
  }
  (VARS.variables || []).forEach(function (v) {
    if (v && v.objectId != null && v.objectId !== '' && 组.indexOf(String(v.objectId)) >= 0) 出.push(v);
  });
  return 出;
}

/* ============================================================
   createAuthorVariable —— 校验 + 构造 + 交给 saveVarsCandidate
   ------------------------------------------------------------
   所有校验都在构造之前、只读 VARS 完成。
   构造时先 JSON 克隆 VARS，往候选里 push 新变量，
   再由 saveVarsCandidate 负责可靠落盘 —— **成功之前不动 VARS**。
   ============================================================ */
async function createAuthorVariables(specs) {
  try {
    if (!Array.isArray(specs) || !specs.length) {
      return { ok: false, error: '变量规格必须是非空数组' };
    }
    var candidate;
    try { candidate = JSON.parse(JSON.stringify(VARS)); } catch (e) {
      return { ok: false, error: '当前变量表无法克隆' };
    }
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.variables)) {
      return { ok: false, error: '当前变量表格式不对' };
    }
    var 分配ID = 变量ID分配器(candidate.variables);
    var items = [];
    for (var i = 0; i < specs.length; i++) {
      var 单条 = normalizeAuthorVariableForCandidate(specs[i], candidate, 分配ID);
      if (!单条 || 单条.ok !== true) {
        var 失败 = { ok: false, error: (单条 && 单条.error) || '变量规格格式不对' };
        if (单条 && typeof 单条 === 'object') {
          if (单条.saved !== undefined) 失败.saved = 单条.saved;
          if (单条.conflict !== undefined) 失败.conflict = 单条.conflict;
        }
        return 失败;
      }
      items.push({ id: 单条.id, index: 单条.index });
    }
    var 保存 = await STORE.saveVarsCandidate(candidate);
    if (!保存 || 保存.ok !== true) {
      var 保存失败 = { ok: false, error: (保存 && 保存.error) || '保存失败' };
      if (保存 && typeof 保存 === 'object') {
        if (保存.saved !== undefined) 保存失败.saved = 保存.saved;
        if (保存.conflict !== undefined) 保存失败.conflict = 保存.conflict;
      }
      return 保存失败;
    }
    return { ok: true, items: items };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  }
}

async function createAuthorVariable(spec) {
  var 结果 = await createAuthorVariables([spec]);
  if (!结果 || 结果.ok !== true) {
    var 失败 = { ok: false, error: (结果 && 结果.error) || '保存失败' };
    if (结果 && typeof 结果 === 'object') {
      if (结果.saved !== undefined) 失败.saved = 结果.saved;
      if (结果.conflict !== undefined) 失败.conflict = 结果.conflict;
    }
    return 失败;
  }
  var 项 = 结果.items && 结果.items[0];
  if (!项) return { ok: false, error: '保存后未返回变量' };
  return { ok: true, index: 项.index, id: 项.id };
}

function normalizeAuthorVariableForCandidate(spec, candidate, 分配ID) {
  try {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      return { ok: false, error: '变量规格格式不对' };
    }

    var title = spec.title;
    if (typeof title !== 'string') return { ok: false, error: '变量名必须是文字' };
    title = title.trim();
    if (!title) return { ok: false, error: '变量名不能为空' };
    if (/\s/.test(title)) return { ok: false, error: '变量名不能含空白' };
    if (title.indexOf('=') >= 0) return { ok: false, error: '变量名不能含 =' };
    if (title.indexOf('/') >= 0) return { ok: false, error: '变量名不能含 /' };
    if (title.indexOf('战斗_') === 0 || title.indexOf('宝可梦_') === 0) {
      return { ok: false, error: '变量名不能用战斗_ / 宝可梦_ 前缀' };
    }
    if (title === '队伍' || title === '盒子' || title === '训练家' || title.indexOf('训练家队伍_') === 0) {
      return { ok: false, error: '变量名不能用队伍 / 盒子 / 训练家 / 训练家队伍_ 档' };
    }

    var objectId = spec.objectId == null ? '' : spec.objectId;
    if (typeof objectId !== 'string') return { ok: false, error: 'objectId 必须是文字' };
    objectId = objectId.trim();
    if (objectId) {
      var 对象表 = Array.isArray(candidate.objects) ? candidate.objects : [];
      var 组 = null;
      for (var oi = 0; oi < 对象表.length; oi++) {
        if (对象表[oi] && 对象表[oi].id === objectId) { 组 = 对象表[oi]; break; }
      }
      if (!组 || 组.enabled === false) return { ok: false, error: 'objectId 指向的对象不存在或已关闭' };
    }
    var 现有 = Array.isArray(candidate.variables) ? candidate.variables : [];
    for (var vi = 0; vi < 现有.length; vi++) {
      var 旧 = 现有[vi] || {};
      if (旧.title === title && String(旧.objectId || '') === objectId) {
        return { ok: false, error: '同一组里已经有叫「' + title + '」的变量' };
      }
    }

    /* 完整路径去重：对象不同、但组名路径一样也算撞名 */
    var 新路径 = authorVariablePath(title, objectId, candidate.objects);
    if (!新路径) {
      return { ok: false, error: '变量的完整路径为空：对象链缺失、已关闭、存在循环或组名为空' };
    }
    for (var pj = 0; pj < 现有.length; pj++) {
      var 旧变量 = 现有[pj] || {};
      var 旧路径 = authorVariablePath(旧变量.title, 旧变量.objectId, candidate.objects);
      if (旧路径 && 旧路径 === 新路径) {
        return { ok: false, error: '变量完整路径「' + 新路径 + '」已经存在' };
      }
    }

    var type = (spec.type == null || spec.type === '') ? 'number' : spec.type;
    if (typeof type !== 'string' || ['number', 'string', 'boolean', 'array'].indexOf(type) < 0) {
      return { ok: false, error: '类型只能是 number / string / boolean / array' };
    }

    var 原始默认 = spec.defaultValue;
    var 默认存;
    if (type === 'number') {
      if (typeof 原始默认 === 'number' && isFinite(原始默认)) {
        默认存 = String(原始默认);
      } else if (typeof 原始默认 === 'string') {
        var 数串 = 原始默认.trim();
        if (!数串 || !isFinite(Number(数串))) return { ok: false, error: '数字变量的默认值必须是有限数字' };
        默认存 = 数串;
      } else {
        return { ok: false, error: '数字变量的默认值必须是有限数字' };
      }
    } else if (type === 'boolean') {
      if (原始默认 === true || 原始默认 === false) {
        默认存 = 原始默认 ? 'true' : 'false';
      } else if (typeof 原始默认 === 'string' && /^(true|false)$/i.test(原始默认.trim())) {
        默认存 = 原始默认.trim().toLowerCase();
      } else {
        return { ok: false, error: '布尔变量的默认值只能是 true / false' };
      }
    } else if (type === 'array') {
      if (Array.isArray(原始默认)) {
        if (!列表值可序列化(原始默认)) {
          return { ok: false, error: '列表变量的默认值只能放文字 / 有限数字 / 是-否 / 列表 / 普通对象，不能有 undefined、函数、symbol、非有限数字或循环引用' };
        }
        try { 默认存 = JSON.stringify(原始默认); } catch (e) { return { ok: false, error: '列表变量的默认值无法序列化' }; }
      } else if (typeof 原始默认 === 'string') {
        try {
          var 解 = JSON.parse(原始默认);
          if (!Array.isArray(解)) return { ok: false, error: '列表变量的默认值必须能解析成数组' };
          if (!列表值可序列化(解)) {
            return { ok: false, error: '列表变量的默认值只能放文字 / 有限数字 / 是-否 / 列表 / 普通对象，不能有 undefined、函数、symbol、非有限数字或循环引用' };
          }
          默认存 = JSON.stringify(解);
        } catch (e) {
          return { ok: false, error: '列表变量的默认值必须能解析成数组' };
        }
      } else {
        return { ok: false, error: '列表变量的默认值必须是数组或 JSON 数组' };
      }
    } else {
      if (typeof 原始默认 !== 'string') return { ok: false, error: '文字变量的默认值必须是文字' };
      默认存 = 原始默认;
    }

    var 选项 = null;
    if (spec.固定选项 !== undefined) {
      if (type !== 'string' && type !== 'number') {
        return { ok: false, error: '只有文字或数字变量能设固定选项' };
      }
      if (!Array.isArray(spec.固定选项) || !spec.固定选项.length) {
        return { ok: false, error: '固定选项必须是非空数组' };
      }
      选项 = spec.固定选项.slice();
      var 见过 = new Set();
      for (var si = 0; si < 选项.length; si++) {
        var 项 = 选项[si];
        if (typeof 项 !== type) {
          return { ok: false, error: '固定选项必须与变量类型一致' };
        }
        if (type === 'number') {
          if (!isFinite(项)) return { ok: false, error: '固定选项里的数字必须是有限数字' };
        } else {
          if (!项.trim()) return { ok: false, error: '固定选项里不能有空字符串' };
        }
        if (见过.has(项)) return { ok: false, error: '固定选项不能重复' };
        见过.add(项);
      }
      var 命中;
      if (type === 'number') {
        命中 = 选项.indexOf(Number(默认存)) >= 0;
      } else {
        命中 = 选项.indexOf(默认存) >= 0;
      }
      if (!命中) return { ok: false, error: '默认值必须在固定选项里' };
    }

    var 新变量 = newVarItem();
    新变量.id = 分配ID();
    var id = 新变量.id;
    新变量.order = candidate.variables.length;
    新变量.title = title;
    新变量.objectId = objectId;
    新变量.type = type;
    新变量.defaultValue = 默认存;
    新变量.description = spec.description == null ? '' : spec.description;
    if (选项) 新变量.固定选项 = 选项;
    candidate.variables.push(新变量);
    var index = candidate.variables.length - 1;

    return { ok: true, item: 新变量, index: index, id: id };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  }
}

/* ============================================================
   手写变量 —— 把一段文本解析成变量
   ------------------------------------------------------------
   用户：「变量页面，详细里面，添加一个折叠的空白栏，能直接让作者
          在里面亲自写变量。并能确定加入设定库。」

   格式（面板上那份说明就是对着这里写的）：
       名字 = 初始值
       名字 = 初始值   # 给 AI 看的说明
       名字【类型】 = 初始值

   类型不写就自己认：是/否 → 布尔，纯数字 → 数字，带逗号 → 列表，
   其余算文字。认错了可以用【】强行指定。

   **返回的是「每行的解析结果」，不是「直接加进去」。**
   界面拿它做两件事：画预览（让作者先看一眼），点确认时才真的加。
   有问题的行也照样返回（带 .问题 字段），这样预览里能明确指出来。
   ============================================================ */
var 手写类型别名 = {
  number:  ['数字', '数', 'num', 'number', 'n'],
  string:  ['文字', '字符串', '文本', 'str', 'string', 's'],
  boolean: ['是否', '是/否', '是-否', '布尔', 'bool', 'boolean', 'b'],
  array:   ['列表', '数组', 'list', 'array', 'arr', 'a']
};

/* 猜类型 —— 只认最明显的几种，认不出就当文字 */
function 手写认类型(值) {
  var t = String(值 == null ? '' : 值).trim();
  if (!t) return 'string';
  if (/^(是|否|true|false|yes|no)$/i.test(t)) return 'boolean';
  if (/^-?\d+(\.\d+)?$/.test(t)) return 'number';
  if (/[,、]/.test(t)) return 'array';
  return 'string';
}

/* 人写的那点东西 → 卡里存的形状 */
function 手写转初值(类型, 值) {
  var t = String(值 == null ? '' : 值).trim();
  /* 布尔在卡里存 'true' / 'false'（导出时会变成真的 true/false）。
     「是」也认 —— 中文写起来顺手。 */
  if (类型 === 'boolean') return /^(是|true|yes)$/i.test(t) ? 'true' : 'false';
  return t;
}

function 解析手写变量(文本) {
  var 行 = String(文本 == null ? '' : 文本).replace(/^\uFEFF/, '').split(/\r?\n/);
  var 出 = [];
  行.forEach(function (raw, i) {
    var s = raw.trim();
    if (!s) return;
    /* 整行注释：井号开头，或者两个斜杠开头 */
    if (s.charAt(0) === '#' || s.slice(0, 2) === '//') return;
    var 条目 = { 行号: i + 1, 原文: s };
    var eq = s.indexOf('=');
    if (eq < 0) {
      条目.问题 = '没写「=」—— 该是「名字 = 初始值」';
      出.push(条目); return;
    }
    var 左 = s.slice(0, eq).trim();
    var 右 = s.slice(eq + 1).trim();
    /* 说明：井号后面那些。**取第一个井号** —— 所以值本身带井号的话，
       要么用【】之类绕开，要么先加上再去字段里改。 */
    var 说明 = '';
    var h = 右.indexOf('#');
    if (h >= 0) { 说明 = 右.slice(h + 1).trim(); 右 = 右.slice(0, h).trim() }
    /* 类型：【数字】这种写在名字后面 */
    var 类型 = '';
    var m = /^(.*?)[【\[]([^】\]]+)[】\]]$/.exec(左);
    if (m) {
      左 = m[1].trim();
      var 想 = m[2].trim().toLowerCase();
      Object.keys(手写类型别名).forEach(function (k) {
        if (手写类型别名[k].indexOf(想) >= 0) 类型 = k;
      });
      if (!类型) {
        条目.问题 = '认不出类型「' + m[2].trim() + '」—— 能写 数字 / 文字 / 是-否 / 列表';
        出.push(条目); return;
      }
    }
    if (!左) { 条目.问题 = '没写名字'; 出.push(条目); return }
    条目.名字 = 左;
    条目.值 = 右;
    条目.说明 = 说明;
    条目.类型 = 类型 || 手写认类型(右);
    条目.初值 = 手写转初值(条目.类型, 右);
    出.push(条目);
  });
  return 出;
}

function newVarObject() {
  return {
    id: 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: '新对象', parentId: '', enabled: true, description: '',
    updateRule: '', dynamicKey: false, order: VARS.objects.length
  };
}
function opLabel(op) {
  for (var i = 0; i < VAR_OPS.length; i++) if (VAR_OPS[i].id === op) return VAR_OPS[i].label;
  return op;
}


/* genUpdateRule / effectiveRule 搬到 engine.js 了 —— 导出和插件用的是同一份 */
function genUpdateRuleUI(v) { return genUpdateRule(v, function (s) { var e = byShort(s); return e ? e.title : s; }); }
function effectiveRuleUI(v, resolver) { return effectiveRule(v, function (s) { var e = byShort(s); return e ? e.title : s; }, resolver || 变量路解析器(VARS)); }

/* 导出成 ElecKoi 的 variableConfigJson */
/* 包装：导出用的是引擎里同一份 */
function projectVariables() { return projectVariablesCore(VARS, CARD.name); }
var VADV_OPEN = {};

function 单变量编辑HTML(v, i, 就地, resolver) {
  var h = '';
  var bad = [];
  if (!v.title.trim()) bad.push('没名字');
  if (VARS.objects.some(function (o) { return o.id === v.objectId; }) === false && v.objectId) bad.push('挂的对象没了');
  var isHl = !就地 && STATE.hlVar && v.title === STATE.hlVar;
  h += '<div class="vcard' + (v.enabled === false ? ' off' : '') + (isHl ? ' hl' : '') + '"' + (就地 ? '' : ' id="vcard-' + i + '"') + '>';
  h += '<div class="vhead">';
  h += '<input class="vtitle" data-vv-title="' + i + '" value="' + esc(v.title) + '" placeholder="变量名">';
  h += '<select class="md-when" data-vv-obj="' + i + '"><option value="">（顶层）</option>';
  VARS.objects.forEach(function (o) {
    h += '<option value="' + o.id + '"' + (v.objectId === o.id ? ' selected' : '') + '>' + esc(o.name) + '</option>';
  });
  h += '</select>';
  h += '<select class="md-when" data-vv-type="' + i + '">';
  VAR_TYPES.forEach(function (t) { h += '<option value="' + t.id + '"' + ((v.type || '') === t.id ? ' selected' : '') + '>' + t.label + '</option>'; });
  h += '</select>';
  h += 初值控件(v, i, 'vdef');
  h += '<button class="rtoggle' + (v.enabled !== false ? ' on' : '') + '" data-vv-on="' + i + '">' + (v.enabled !== false ? '开着' : '关着') + '</button>';
  h += '<button class="opdel" data-vv-del="' + i + '" title="删掉">×</button>';
  h += '</div>';

  h += authorChoicesEditorHTML(v, i);
  h += '<div class="vrow2">';
  h += '<label class="vlabel">读法 ' + 变量读法下拉(v, i, 'md-when') + '</label>';
  h += '<input class="vdesc" data-vv-desc="' + i + '" value="' + esc(v.description || '') + '" placeholder="这个变量是干什么的（可留空）">';

  /* ============================================================
     **上下限（2026-10-16 加）**
     ------------------------------------------------------------
     以前这里没有上下限 —— 工作室导出的卡里 AI 写 12 就是 12，没有任何
     夹取；而 galgame 那条编译链自己另写了一份。现在两边共用
     engine.js 里那份（变量schema后缀 / 变量夹取句）。
       · 最小值 / 最大值 → z.number().min().max() + 一次夹取
       · 下限策略：不锁死 / 固定 / 里程碑解锁（后者要写一段表达式）
     老卡没有这几个字段 → 按「不锁死」处理，照样能开、能导出。
     ============================================================ */
  if ((v.type || '') === 'number') {
    var 策 = v.下限策略 || (v.最小 == null ? '不锁死' : '固定');
    h += '<div class="vrow2"><span class="vlabel">上下限' +
      (typeof 问 === 'function' ? 问('最大值：AI 每轮写这个变量时，超过就被夹回来（导出的卡里会生成 z.number().max(…) 和一次夹取）。' +
        '最小值同理，但「下限策略」决定它怎么生效：不锁死＝不夹下限；固定＝永远不低于这个数；' +
        '里程碑解锁＝还没满足你写的条件之前，先按条件里的值卡住（例如 (o.flag_牵手 === true ? 0 : 60)：没牵手前最低 60）。' +
        '留空就是不管。') : '') + '</span>';
    h += '<input class="vdef" data-vv-min="' + i + '" value="' + (v.最小 == null ? '' : esc(String(v.最小))) + '" placeholder="最小（可空）">';
    h += '<input class="vdef" data-vv-max="' + i + '" value="' + (v.最大 == null ? '' : esc(String(v.最大))) + '" placeholder="最大（可空）">';
    h += '<select class="md-when" data-vv-lowmode="' + i + '">';
    ['不锁死', '固定', '里程碑解锁'].forEach(function (m) {
      h += '<option value="' + m + '"' + (策 === m ? ' selected' : '') + '>' + m + '</option>';
    });
    h += '</select>';
    if (策 === '里程碑解锁') h += '<input class="vcond" data-vv-lowexpr="' + i + '" value="' + esc(v.下限表达式 || '') + '" placeholder="解锁前卡在多少，例如 (o.flag_牵手 === true ? 0 : 60)">';
    h += '</div>';
  }
  h += '</div>';

  /* ============================================================
     「谁改它 / 它卡谁 / 更新规则」折进 <details>
     ------------------------------------------------------------
     这三块加起来一张卡 350-420px。但**大部分变量根本不需要它们** ——
     只有「会被剧情改变的」才有「谁改它」。
     不折的话，四个变量就是 1550px，全靠翻。

     摘要行上直接把结论写出来（有几个谁改它 / 几个它卡谁），
     不用展开就知道这条变量有没有联动。
     ============================================================ */
  /* ============================================================
     **这一块折起来之后有两个毛病，都改了。**
     ------------------------------------------------------------
     用户：「谁改它，它卡谁，前面的折叠按钮太小，不容易被人注意，
           而且打开折叠后，点加一条或者说不管点什么，都会直接折叠回去了，
           删除也是。」

     ① 小：原来是 `summary::before { content: '▸' }`，字号 var(--fs-xs)
        —— 10.4px 的一个三角，在 28px 高的行里基本看不见。
        现在换成和左栏树一样的 .fold-caret（12px 的实心三角 + 圆圈底），
        整行也做成能看出「这是一条可以点开的东西」。

     ② 点一下就收回去：这一页是**整页重绘**（render()），
        重绘出来的新 <details> 没有 open 属性 —— 于是刚点开的又合上了，
        「加一条」「删一条」「选条目」全都会触发。
        现在把哪几条是打开的记在 VADV_OPEN 里，重绘时照它写回 open。
     ============================================================ */
  var 改数 = 真的writers(v).length, 卡数 = (v.gates || []).length;
  var 开 = VADV_OPEN[i] === true;
  h += '<details class="vadv"' + (开 ? ' open' : '') +
    ' data-vadv="' + i + '"><summary>' +
    '<i class="fold-caret" aria-hidden="true"></i>' +
    '<b>谁改它 / 它卡谁</b>' +
    '<span class="vadv-n">' +
    (改数 ? 改数 + ' 个条目会改它' : '没有条目会改它') + '　·　' +
    (卡数 ? 卡数 + ' 个条目被它卡住' : '不卡任何条目') +
    '</span></summary>';
  h += '<div class="vedge"><b>谁改它</b><span>哪个条目会动这个值 —— 会自动写成更新规则</span>';
  (v.writers || []).forEach(function (w, k) {
    h += '<div class="vline">';
    h += '<select class="md-when" data-vw-short="' + i + ':' + k + '">';
    h += '<option value="">选条目…</option>';
    CARD.entries.forEach(function (e) {
      h += '<option value="' + e.short + '"' + (w.short === e.short ? ' selected' : '') + '>' + esc(e.title) + '</option>';
    });
    h += '</select>';
    h += '<select class="md-when" data-vw-op="' + i + ':' + k + '">';
    VAR_OPS.forEach(function (o) { h += '<option value="' + o.id + '"' + (w.op === o.id ? ' selected' : '') + '>' + o.label + '</option>'; });
    h += '</select>';
    h += '<input class="vval" data-vw-val="' + i + ':' + k + '" value="' + esc(w.value) + '" placeholder="多少">';
    h += '<input class="vwhen" data-vw-when="' + i + ':' + k + '" value="' + esc(w.when || '') + '" placeholder="什么时候（可留空）">';
    h += '<button class="opdel" data-vw-del="' + i + ':' + k + '">×</button>';
    h += '</div>';
  });
  h += '<button class="rbtn ghost" data-vw-add="' + i + '">＋ 加一条</button></div>';

  /* 它卡谁 */
  h += '<div class="vedge"><b>它卡谁</b><span>哪个条目的出现依赖这个值</span>';
  (v.gates || []).forEach(function (g, k) {
    h += '<div class="vline">';
    h += '<select class="md-when" data-vg-short="' + i + ':' + k + '">';
    h += '<option value="">选条目…</option>';
    CARD.entries.forEach(function (e) {
      h += '<option value="' + e.short + '"' + (g.short === e.short ? ' selected' : '') + '>' + esc(e.title) + '</option>';
    });
    h += '</select>';
    h += '<input class="vcond" data-vg-cond="' + i + ':' + k + '" value="' + esc(g.cond || '') + '" placeholder="条件，例如 ' + esc(v.title) + ' < 30">';
    h += '<button class="opdel" data-vg-del="' + i + ':' + k + '">×</button>';
    h += '</div>';
  });
  h += '<button class="rbtn ghost" data-vg-add="' + i + '">＋ 加一条</button></div>';

  /* 生成出来的更新规则 */
  h += '<label class="rfld vrule"><span>更新规则<em>自动生成 · 手改过就用你写的</em></span>' +
    '<textarea data-vv-rule="' + i + '" rows="2" placeholder="（还没有「谁改它」，所以是空的）">' + esc(effectiveRuleUI(v, resolver)) + '</textarea></label>';
  if (v.updateRuleManual) h += '<button class="rbtn ghost" data-vv-ruleauto="' + i + '">改回自动生成</button>';

  h += '</details>';
  if (bad.length) h += '<div class="rbad">' + esc(bad.join('、')) + '</div>';
  h += '</div>';
  return h;
}

async function 保存剧情物品绑定(标题,类,用法,启用,按钮,状态) {
  var 原按钮禁用 = 按钮 ? 按钮.disabled : false;
  if (按钮 && 按钮.__剧情物品保存中) return { ok: false, error: '已有物品绑定保存正在进行' };
  if (按钮) {
    按钮.__剧情物品保存中 = true;
    按钮.disabled = true;
  }
  function 反馈(文字) {
    if (状态) 状态.textContent = String(文字 == null ? '' : 文字);
  }
  try {
    反馈('正在保存物品绑定…');
    var W = window.物品绑定 || {};
    var 列出 = [];
    if (typeof W.候选 === 'function') 列出 = W.候选(window.CARD, { 只要全部: false }) || [];
    var 真实候选 = Array.isArray(列出) ? 列出.filter(function (x) {
      return x && String(x.标题 == null ? '' : x.标题).trim();
    }) : [];
    var 用法们 = Array.isArray(W.用法们) ? W.用法们.map(function (x) {
      return String(x == null ? '' : x);
    }).filter(function (x) { return x.trim(); }) : [];
    标题 = String(标题 == null ? '' : 标题).trim();
    用法 = String(用法 == null ? '' : 用法);
    var 物品 = null;
    for (var i = 0; i < 真实候选.length; i++) {
      if (String(真实候选[i].标题).trim() === 标题) { 物品 = 真实候选[i]; break; }
    }
    if (!物品) { 反馈('保存失败：物品不在当前真实候选中，请刷新后重选。'); return { ok: false, error: '物品不在真实候选中' }; }
    if (用法们.indexOf(用法) < 0) { 反馈('保存失败：用法不在物品绑定目录提供的用法中。'); return { ok: false, error: '用法无效' }; }
    var 原CARDINFO = window.CARDINFO;
    var 仓 = window.STORE;
    if (!原CARDINFO || typeof 原CARDINFO !== 'object' || !仓 || typeof 仓.saveCard !== 'function') {
      反馈('保存失败：当前卡片或保存接口不可用。');
      return { ok: false, error: '当前卡片或保存接口不可用' };
    }
    var 原工程 = 仓.project, 原仓 = 仓.vault;
    var 候选;
    try { 候选 = JSON.parse(JSON.stringify(原CARDINFO)); } catch (e) {
      反馈('保存失败：当前卡片无法深拷贝，未改动内存。');
      return { ok: false, error: '当前卡片无法深拷贝' };
    }
    var 包 = 候选.物品绑定;
    if (!包 || typeof 包 !== 'object' || Array.isArray(包)) {
      包 = { 版本: 1, 包: 'generic', 表: [] };
      候选.物品绑定 = 包;
    }
    if (!Array.isArray(包.表)) 包.表 = [];
    var 行 = null;
    for (var j = 0; j < 包.表.length; j++) {
      if (包.表[j] && String(包.表[j].词条 == null ? '' : 包.表[j].词条) === 标题) { 行 = 包.表[j]; break; }
    }
    var 保存类 = String((物品.类 != null && String(物品.类).trim() ? 物品.类 : 类) || '').trim();
    var 是否启用 = 启用 !== false;
    if (行) {
      行.词条 = 标题;
      行.类 = 保存类;
      行.用法 = 用法;
      行.启用 = 是否启用;
    } else if (是否启用) {
      包.表.push({ 词条: 标题, 类: 保存类, 用法: 用法, 启用: true, 效果: [] });
    } else {
      反馈('未允许获赠，且没有原有绑定需要更新；未保存。');
      return { ok: false, error: '未启用且没有现有绑定' };
    }

    var 结果 = await 仓.saveCard(候选, { 原文修订: true });
    if (结果 && 结果.local) {
      反馈('仅收到 local 页面响应：未同步当前内存或已绑定目录，请刷新后核对实际保存结果。');
      return { ok: false, local: true, pageOnly: true, error: '仅页面 local 响应' };
    }
    if (!结果 || 结果.ok !== true) {
      反馈('保存失败：' + ((结果 && 结果.error) || '服务端未明确确认保存') + '；当前内存未改动。');
      return { ok: false, error: (结果 && 结果.error) || '服务端未明确确认保存' };
    }
    var 现仓 = window.STORE || {};
    if (window.CARDINFO !== 原CARDINFO || 现仓.project !== 原工程 || 现仓.vault !== 原仓) {
      反馈('服务端已明确保存，但当前 CARDINFO、工程或仓已变化；为避免串档，未同步当前内存。请刷新对应工程核对，勿直接重复保存。');
      return { ok: false, saved: true, conflict: true, error: '保存后当前卡片、工程或仓已变化' };
    }
    原CARDINFO.物品绑定 = 候选.物品绑定;
    反馈('物品绑定已保存；后续打开或刷新配置即可在已绑定目录中看到。');
    return { ok: true };
  } catch (e) {
    var 错误 = (e && e.message) || String(e);
    反馈('保存失败：' + 错误 + '；当前内存未改动。');
    return { ok: false, error: 错误 };
  } finally {
    if (按钮) {
      按钮.__剧情物品保存中 = false;
      按钮.disabled = 原按钮禁用;
    }
  }
}

function 绘制剧情物品绑定(区) {
  if (!区 || !区.appendChild) return;
  var W = window.物品绑定 || {};
  var 候选 = [];
  try {
    if (typeof W.候选 === 'function') 候选 = W.候选(window.CARD, { 只要全部: false }) || [];
  } catch (e) { 候选 = []; }
  候选 = 候选.filter(function (x) { return x && String(x.标题 == null ? '' : x.标题).trim(); });
  var 用法们 = Array.isArray(W.用法们) ? W.用法们.filter(function (x) { return String(x == null ? '' : x).trim(); }) : [];
  var 表 = (typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.物品绑定 && Array.isArray(CARDINFO.物品绑定.表)) ? CARDINFO.物品绑定.表 : [];

  function 加(父, 签, 字, 类) {
    var n = document.createElement(签);
    if (类) n.className = 类;
    if (字 != null) n.textContent = 字;
    父.appendChild(n);
    return n;
  }
  function 找行(标题) {
    for (var i = 0; i < 表.length; i++) {
      if (表[i] && String(表[i].词条 == null ? '' : 表[i].词条) === 标题) return 表[i];
    }
    return null;
  }

  var 盒 = 加(区, 'details', null, 'rcard');
  盒.setAttribute('data-ce-gift-items', '');
  盒.style.marginTop = '10px';
  var 摘要 = 加(盒, 'summary', '可获赠物品');
  摘要.style.cursor = 'pointer';
  摘要.style.fontWeight = '600';
  var 主体 = 加(盒, 'div');
  主体.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0 2px';

  var 标题签 = 加(主体, 'label', '物品 ');
  var 标题选 = 加(标题签, 'select');
  标题选.setAttribute('aria-label', '可获赠物品标题');
  候选.forEach(function (x) {
    var 标题 = String(x.标题 == null ? '' : x.标题).trim();
    var 类 = String(x.类 == null ? '' : x.类).trim();
    加(标题选, 'option', 标题 + (类 ? '（' + 类 + '）' : '')).value = 标题;
  });
  if (!候选.length) {
    加(标题选, 'option', '暂无可选物品').value = '';
    标题选.disabled = true;
  }

  var 用法签 = 加(主体, 'label', '用法 ');
  var 用法选 = 加(用法签, 'select');
  用法选.setAttribute('aria-label', '获赠物品用法');
  用法们.forEach(function (x) { 加(用法选, 'option', String(x)).value = String(x); });
  if (!用法们.length) {
    加(用法选, 'option', '暂无可用用法').value = '';
    用法选.disabled = true;
  }

  var 允许签 = 加(主体, 'label');
  允许签.style.cssText = 'display:inline-flex;align-items:center;gap:4px';
  var 允许 = 加(允许签, 'input');
  允许.type = 'checkbox';
  加(允许签, 'span', '允许获赠');
  var 按钮 = 加(主体, 'button', '保存物品', 'rbtn');
  按钮.type = 'button';
  按钮.disabled = !候选.length || !用法们.length;
  var 状态 = 加(主体, 'span', '', 'muted');
  状态.setAttribute('role', 'status');
  状态.setAttribute('aria-live', 'polite');

  if (!候选.length) 加(盒, 'p', '设定库里还没有可选择的物品。先写好物品词条，再回来设置获赠。', 'muted');
  if (!用法们.length) 加(盒, 'p', '物品绑定目录还没有提供用法，暂时不能保存获赠设置。', 'muted');

  var 当前类 = '';
  function 读当前() {
    var 标题 = 标题选.value;
    var 候 = null;
    for (var i = 0; i < 候选.length; i++) {
      if (String(候选[i].标题).trim() === 标题) { 候 = 候选[i]; break; }
    }
    var 行 = 找行(标题);
    当前类 = String((候 && 候.类) || (行 && 行.类) || '').trim();
    var 旧用法 = String((行 && 行.用法) || '');
    用法选.value = 用法们.indexOf(旧用法) >= 0 ? 旧用法 : (用法们.length ? String(用法们[0]) : '');
    允许.checked = !!行 && 行.启用 !== false;
    状态.textContent = '';
  }
  标题选.addEventListener('change', 读当前);
  用法选.addEventListener('change', function () { 状态.textContent = ''; });
  允许.addEventListener('change', function () { 状态.textContent = ''; });
  按钮.addEventListener('click', function () {
    保存剧情物品绑定(标题选.value, 当前类, 用法选.value, 允许.checked, 按钮, 状态);
  });
  读当前();
}

function renderVars() {
  if (STATE.mode !== 'vars') return;
  var el = document.getElementById('vars');
  if (!el) return;
  var pv = projectVariables();
  var resolver = 变量路解析器(VARS);
  var h = '';
  var 教程展开 = el.querySelector('#studio-variable-guide')?.open;
  var 教程 = '<details class="studio-inline-disclosure" id="studio-variable-guide"' + (教程展开 ? ' open' : '') +
    '><summary>变量使用说明</summary><div class="studio-inline-disclosure__body">';

  /* ============================================================
     「这一页是干什么的」收进页头右上角的「?」
     ------------------------------------------------------------
     原来是页面顶上那块 350px 的暖黄说明 —— 用户说太大太黄。
     内容其实是好的（讲清设定库和变量的区别），所以原话保留，
     只是收进角落。

     **整个 qtip 要写在 .phead 里面** —— 它是绝对定位的，
     放外面会以别的容器为基准，角落就不对了。
     ============================================================ */
  h += '<div class="phead"><h2>变量</h2>' +
    '<span class="phead-sub">会变的数字 —— AI 每轮都知道它现在是多少</span>' +
    qtip('vars-about', '这一页管的是「故事跑到一半，什么变了」',
      '<b>设定库</b>写的是世界里的固定事实（白鲸礁灯塔在哪儿、阿澈是谁）。' +
      '这些不会变，写一次就够了。<br><br>' +
      '<b>变量</b>写的是会变的数字 —— 潮位涨了没有、灯油还剩多少、门锁没锁。' +
      '这些东西每轮都在动，不能用设定库那种「写死」的办法。<br><br>' +
      '填了变量之后，<b>AI 每轮都知道它们现在是多少</b>，' +
      '所以它不会把数字写前后矛盾，也不会问你「门锁着吗」这类你已经定义过的事。' +
      '变量自己还有<b>必读 / 按需</b>：必读的每轮摆在 AI 面前，' +
      '按需的等它要的时候才去看 —— 变量多了就用这个省额度。', 'vars') +
    '</div>';

  /* Q122：整页一件事 —— 四行说清（这一步在定什么 / 不填会怎样 / 去哪改 / 举个例子） */
  /* `段说明块` 在 app.js 里（整页共用的那个）。有的门禁/单页只载这一份，
     没有它就不画这一块，**不能因此抛错**（抛了这一页整页白）。 */
  if (typeof 段说明块 === 'function') 教程 += 段说明块(
    '故事跑到一半会变的那些数字：叫什么、一开始是多少、谁在改它',
    '一个都不填也能出卡 —— 只是 AI 全靠自己记，前后容易对不上（第 8 轮说剩 3 块灵石，第 12 轮又变 10 块）',
    '在变量清单中逐行编辑，改完点击右上角保存',
    '做一张修仙卡：加一个「灵石」，初始 10 —— AI 每轮都读得到它现在多少，买卖时自己加减，不会前后矛盾');



  /* ============================================================
     两种模式 —— **用顶部那一个开关，不再自己做第二个**
     ------------------------------------------------------------
     用户：「详细和简单模式，不就在最上面吗？这里正好用啊，
            干嘛重新做一个放在左上角。」

     对。顶部那条「界面密度：简单 / 详细」就是全局的模式开关
     （STATE.ui），它管着标签显示几个。**变量页跟着它走就行** ——
     两个开关各管一半、还都叫「简单/详细」，只会让人更糊涂。

       简单（STATE.ui !== 'full'）→ 模板按钮 + 从词条挑 + 条件方框
                                     （规则自动生成，填进 update_rule）
       详细（STATE.ui === 'full'） → 原来那套手填 +
                                     类型 / 默认值 / 规则 / 导出预览

     **两种模式改的是同一份数据** —— 没有「转换」这一步。
     简单模式写下的东西，切到详细模式就是那些字段本身。
     （所以不存在「切模式会不会丢东西」这个问题。）
     ============================================================ */
  教程 += '<div class="vmodenote">' + (STATE.ui === 'full'
    ? '这是<b>详细</b>模式 —— 每个字段自己填。简单模式做出来的东西在这里也能改。'
    : '这是<b>简单</b>模式 —— 点模板加变量，条件用方框写，规则自动生成。' +
      '要直接改原始字段，把顶部的「界面密度」切成<b>详细</b>。') + '</div>';

  /* ---- 简单模式：可视化那一套 ---- */
  if (STATE.ui !== 'full') h += renderVarsSimple(undefined, resolver);

  /* 拿当前工程里真实的变量举例子 —— 比抽象说明有用得多 */
  if (VARS.variables.length) {
    var 例 = VARS.variables.slice(0, 3);
    教程 += '<div class="vexample"><div class="vexample-t">当前变量示例</div>';
    例.forEach(function (x) {
      var 值 = (x.defaultValue === '' || x.defaultValue == null) ? '（空）' : x.defaultValue;
      var 类 = (x.type === 'boolean') ? (值 === 'true' ? '是' : '否') : 值;
      教程 += '<div class="vexample-row">' +
        '<b>' + esc(x.title || '（没名字）') + '</b>' +
        '<span class="vexample-val">现在：' + esc(类) + '</span>' +
        '<span class="vexample-what">' + esc(变量用在哪(x)) + '</span>' +
        '</div>';
    });
    教程 += '</div>';
  }
  教程 += '</div></details>';

  /* 对象（可以嵌套）—— 只详细模式显示 */
  if (STATE.ui === 'full') {
  h += '<div class="vsec studio-vars-editor"><div class="vsec-h"><h3>变量清单</h3>' +
    '<button class="rbtn ghost" id="vo-add">＋ 加一个对象</button>' +
    '<button class="rsave" id="vv-add">＋ 加一个变量</button></div>';
  if (!VARS.variables.length) h += '<div class="md-empty">还没有变量。</div>';
  VARS.variables.forEach(function (v, i) { h += 单变量编辑HTML(v, i, undefined, resolver); });
  h += '</div>';
  h += 教程;

  h += '<div class="vsec"><div class="vsec-h">对象<span>可以嵌套，比如「凌霜」下的「持有物」</span></div>';
  if (!VARS.objects.length) h += '<div class="md-empty">还没有对象。只有简单变量的话可以不加。</div>';
  VARS.objects.forEach(function (o, i) {
    h += '<div class="vobjrow">';
    h += '<input class="vname" data-vo-name="' + i + '" value="' + esc(o.name) + '" placeholder="对象名">';
    h += '<select class="md-when" data-vo-parent="' + i + '"><option value="">（顶层）</option>';
    VARS.objects.forEach(function (p) {
      if (p.id === o.id) return;
      h += '<option value="' + p.id + '"' + (o.parentId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    });
    h += '</select>';
    h += '<input class="vdesc" data-vo-desc="' + i + '" value="' + esc(o.description || '') + '" placeholder="说明（可留空）">';
    h += '<button class="opdel" data-vo-del="' + i + '" title="删掉">×</button>';
    h += '</div>';
  });
  h += '</div>';

  /* ============================================================
     手写变量 —— **放在变量清单后面、导出预览前面**
     ------------------------------------------------------------
     位置是有讲究的：
       · 在变量清单**后面** —— 已经有变量的卡，清单才是主角；
     手写那块是「还想再批量加几个」才用的。
       · 在导出预览**前面** —— 加完顺手就能看导出成什么样。
     ============================================================ */
  h += renderVarsHand();

  /* 导出预览 —— **也在详细模式里。**
     它就是两段原始 JSON（initialStateJson + variableConfigJson）。
     摆在简单模式里是一大坨看不懂的东西，而简单模式的意义就是
     「不用看这些」。想看导出成什么样，把顶部切成详细。 */

  h += '<div class="vsec"><div class="vsec-h">导出成什么样<span>variableConfigJson</span></div>';
  h += '<div class="rout-h">初始状态 initialStateJson</div>';
  h += '<pre class="rout">' + esc(pv.initialStateJson) + '</pre>';
  h += '<div class="rout-h">变量清单 variables（' + pv.variables.length + ' 条）</div>';
  h += '<pre class="rout">' + esc(JSON.stringify(pv.variables.map(function (v) {
    return { title: v.title, type: v.type, defaultValue: v.defaultValue, readMode: v.readMode, updateRule: v.updateRule };
  }), null, 2)) + '</pre>';
  h += '</div>';
  } else {
    h += 教程;
  }

  el.innerHTML = h;
  if (window.战斗模组页 && typeof window.战斗模组页.挂接普通剧情事件 === 'function') {
    window.战斗模组页.挂接普通剧情事件(el);
    var 剧情区 = el.querySelector('[data-ce-root]');
    if (剧情区) 绘制剧情物品绑定(剧情区);
  }
  /* 从条目跳过来时，把那个变量滚到眼前 */
  if (STATE.hlVar) {
    var tgt = null;
    VARS.variables.forEach(function (v, i) { if (v.title === STATE.hlVar) tgt = document.getElementById('vcard-' + i); });
    if (tgt && tgt.scrollIntoView) { try { tgt.scrollIntoView({ block: 'center' }); } catch (e) {} }
    STATE.hlVar = '';
  }
}

/* ============================================================
   手写变量那块面板
   ------------------------------------------------------------
   用户：「变量页面，详细里面，添加一个折叠的空白栏，能直接让作者
          在里面亲自写变量。并能确定加入设定库。」

   **默认折着。** 详细模式本来就已经很长了，这块是「想批量写」
   才展开用的，不该一进来就占一屏。

   **预览是必须的。** 手写的东西会有大小写、全角半角、认错类型这些
   情况 —— 让人先看一眼「会加进去什么」，比闷头加完再回头改省事。

   **输入时只重画预览，不重画整页。** 整页重画会让 textarea 失焦，
   打字打到一半就断了（下拉框那次就是这么栽的）。
   ============================================================ */
var 手写键 = 'eleckoi.handvars';

function 读手写文本() {
  if (typeof VARS.handText === 'string') return VARS.handText;
  var s = '';
  try { s = (typeof localStorage !== 'undefined' && localStorage.getItem(手写键)) || '' } catch (e) {}
  VARS.handText = s;
  return s;
}

function 存手写文本(t) {
  VARS.handText = String(t == null ? '' : t);
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(手写键, VARS.handText) } catch (e) {}
}

var 手写类型标签 = { number: '数字', string: '文字', boolean: '是/否', array: '列表' };

/* 预览：把解析结果显示成一行行「会加什么」 */
function 手写预览HTML(文本, 读法) {
  var 排 = 解析手写变量(文本);
  if (!排.length) {
    return '<div class="vhand-none">上面还空着 —— 按那个格式写几行，这里会先给你看会加进去什么。</div>';
  }
  var 新 = 0, 重 = 0, 错 = 0;
  var h = '<div class="vhand-list">';
  排.forEach(function (x) {
    if (x.问题) {
      错++;
      h += '<div class="vhand-line bad"><b>第 ' + x.行号 + ' 行</b>' +
        '<span class="vhand-why">' + esc(x.问题) + '</span>' +
        '<code>' + esc(x.原文) + '</code></div>';
      return;
    }
    var 已有 = VARS.variables.some(function (vv) { return vv.title === x.名字 });
    if (已有) 重++; else 新++;
    h += '<div class="vhand-line' + (已有 ? ' dup' : '') + '">' +
      '<b>' + esc(x.名字) + '</b>' +
      '<span class="vhand-t">' + esc(手写类型标签[x.类型] || x.类型) + '</span>' +
      '<code>' + esc(x.初值 === '' ? '（空）' : x.初值) + '</code>' +
      (x.说明 ? '<span class="vhand-d">' + esc(x.说明) + '</span>' : '') +
      '<span class="vhand-st">' + (已有 ? '已经有同名的 —— 会跳过' : '会加进去') + '</span>' +
      '</div>';
  });
  h += '</div>';
  h += '<div class="vhand-sum">会加进去 <b>' + 新 + '</b> 个' +
    (重 ? '　·　跳过 <b>' + 重 + '</b> 个重名的' : '') +
    (错 ? '　·　<b class="bad">' + 错 + '</b> 行看不懂' : '') +
    '　·　读法：' + (读法 === 'required' ? '必读（每轮都在 AI 眼前）' : '按需（AI 要时才翻）') +
    '</div>';
  return h;
}

function renderVarsHand() {
  var 文 = 读手写文本();
  /* 读法记在 localStorage 里 —— 上一批用「必读」，这一批多半也想用「必读」 */
  if (VARS.handRead !== 'required' && VARS.handRead !== 'on_demand') {
    var 存过 = '';
    try { 存过 = (typeof localStorage !== 'undefined' && localStorage.getItem('eleckoi.handread')) || '' } catch (e) {}
    VARS.handRead = (存过 === 'required') ? 'required' : 'on_demand';
  }
  var 读 = VARS.handRead;
  var h = '<details class="vhand"' + (VARS.handOpen ? ' open' : '') + ' id="vhand">';
  h += '<summary>自己写 · 一次加一批' +
    '<span class="vhand-n">想连着写好几个的时候用这个</span></summary>';
  h += '<div class="vhand-body">';
  h += '<div class="vhand-fmt">一行一个。名字 = 初始值。' +
    '<div class="vhand-eg">' +
    '<code>潮位 = 2.5</code>' +
    '<code>门的锁 = 否</code>' +
    '<code>灯油 = 40　# 每点亮一晚减 5</code>' +
    '<code>一段文字【文字】 = 第一行</code>' +
    '</div>' +
    '<span>类型不用写，它会自己认（<b>是/否</b> → 是-否，<b>纯数字</b> → 数字，' +
    '<b>带逗号</b> → 列表，其余算文字）。认错了就在名字后面加 <b>【】</b> 指定。' +
    '<br>井号 <code>#</code> 后面那截是<b>给 AI 看的说明</b>，可以省。' +
    '<br>井号开头的整行、空行都不算数。</span></div>';
  h += '<textarea class="vhand-ta" id="vhand-ta" rows="8" spellcheck="false" ' +
    'placeholder="潮位 = 2.5' + '\n' + '门的锁 = 否' + '\n' + '灯油 = 40　# 每点亮一晚减 5">' + esc(文) + '</textarea>';
  if (VARS.handMsg) h += '<div class="vhand-msg">' + esc(VARS.handMsg) + '</div>';
  h += '<div class="vhand-row">';
  h += '<label class="vhand-sel"><span>加进去的读法</span>' +
    '<select id="vhand-read">' +
    VAR_READ.map(function (m) {
      return '<option value="' + m.id + '"' + (读 === m.id ? ' selected' : '') + '>' +
        m.label + ' —— ' + m.desc + '</option>';
    }).join('') +
    '</select></label>';
  h += '<button class="rbtn" id="vhand-add">确认加入设定库</button>';
  h += '<button class="rbtn ghost" id="vhand-clear">清空</button>';
  h += '</div>';
  h += '<div class="vhand-prev" id="vhand-prev">' + 手写预览HTML(文, 读) + '</div>';
  h += '</div></details>';
  return h;
}

/* 只重画预览 —— **别动 textarea**，不然打字打一半会失焦 */
function 刷新手写预览() {
  var ta = document.getElementById('vhand-ta');
  var 框 = document.getElementById('vhand-prev');
  if (!ta || !框) return;
  存手写文本(ta.value);
  框.innerHTML = 手写预览HTML(ta.value, VARS.handRead);
}
