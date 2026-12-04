import fs from 'node:fs'
import path from 'node:path'

let 临时序号 = 0

export function 读JSON(vault, 名) {
  const 文件 = path.join(vault, 名)
  let 文
  try {
    文 = fs.readFileSync(文件)
  } catch (e) {
    if (e && e.code === 'ENOENT') return { 文件, 数据: null }
    throw new Error(名 + ' 读取失败，撤销已取消')
  }
  try {
    return { 文件, 数据: JSON.parse(文.toString('utf8').replace(/^\uFEFF/, '')) }
  } catch (e) {
    throw new Error(名 + ' 不是有效 JSON，撤销已取消')
  }
}

export function 序列(v) { return JSON.stringify(v, null, 2) + '\n' }

function 临时文件(文件) {
  临时序号 += 1
  return path.join(path.dirname(文件), '.' + path.basename(文件) + '.undo-' + process.pid + '-' + 临时序号 + '.tmp')
}

function 记快照(文件, 快照) {
  if (快照.has(文件)) return
  try {
    const st = fs.statSync(文件)
    快照.set(文件, { 存在: true, 内容: fs.readFileSync(文件), 模式: st.mode & 0o777 })
  } catch (e) {
    if (e && e.code === 'ENOENT') 快照.set(文件, { 存在: false })
    else throw new Error('读取原文件失败：' + path.basename(文件))
  }
}

function 恢复快照(快照) {
  const 失败 = []
  for (const [文件, 原] of 快照) {
    let 临时 = null
    try {
      if (!原.存在) {
        try { fs.unlinkSync(文件) } catch (e) { if (!e || e.code !== 'ENOENT') throw e }
      } else {
        临时 = 临时文件(文件)
        fs.writeFileSync(临时, 原.内容, { mode: 原.模式 })
        fs.renameSync(临时, 文件)
        临时 = null
      }
    } catch (e) {
      失败.push(path.basename(文件))
    } finally {
      if (临时) try { fs.unlinkSync(临时) } catch (e) {}
    }
  }
  if (失败.length) throw new Error('撤销未能恢复原文件：' + 失败.join('、'))
}

function 提交(变更, 快照) {
  const 临时 = []
  try {
    for (const [文件, 内容] of 变更) {
      记快照(文件, 快照)
      const 原 = 快照.get(文件)
      const p = 临时文件(文件)
      临时.push([p, 文件])
      fs.writeFileSync(p, 内容, 原.存在 ? { mode: 原.模式 } : undefined)
    }
    for (const [p, 文件] of 临时) fs.renameSync(p, 文件)
  } catch (e) {
    throw new Error('写入磁盘失败，撤销已回滚：' + (e && e.message ? e.message : e))
  } finally {
    for (const [p] of 临时) try { fs.unlinkSync(p) } catch (e) {}
  }
}

export function 提交文件事务(变更, 额外快照 = [], 提交后 = null) {
  if (!变更.length) return false
  const 快照 = new Map()
  try {
    for (const 文件 of 额外快照) 记快照(文件, 快照)
    提交(变更, 快照)
    if (提交后 && !提交后()) throw new Error('运行卡写入失败')
    return true
  } catch (e) {
    恢复快照(快照)
    throw e
  }
}

export function 撤销套装写入(vault, receipt, writeRuntimeCard) {
  const 冲突 = (m) => { throw new Error('撤销套装写入冲突：' + m); };
  const 是对象 = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const 取ID = (v) => typeof v === 'string' ? v : 是对象(v) && typeof v.id === 'string' ? v.id : null;
  const 取集合 = (v) => new Set(typeof v === 'string' ? [v] : Array.isArray(v) ? v.map(取ID).filter(Boolean) : 是对象(v) ? Object.keys(v) : []);
  const LF = String.fromCharCode(10);
  const 变量ID = 取集合(receipt.变量), 应用ID = 取集合(receipt.应用), 正则ID = 取集合(receipt.正则);
  if (receipt.词条 !== undefined && !Array.isArray(receipt.词条)) 冲突('词条必须是数组');
  const 词条 = receipt.词条 || [];
  const 读 = (名) => {
    const r = 读JSON(vault, 名);
    if (r && r.数据 != null) {
      r.原 = 序列(r.数据);
      if (!r.文件) r.文件 = 名;
    }
    return r || {};
  };
  const 文件 = { variables: 读('variables.json'), regex: 读('regex.json'), apps: 读('apps.json') };
  const 变量 = 文件.variables.数据, 正则 = 文件.regex.数据, 应用 = 文件.apps.数据;
  if (变量ID.size && 变量 && !(是对象(变量) && (是对象(变量.variables) || Array.isArray(变量.variables)))) 冲突('variables 结构无效');
  if (正则 && (正则ID.size || 应用ID.size) && !Array.isArray(正则) && !(是对象(正则) && Array.isArray(正则.rules))) 冲突('regex 结构无效');
  const 要应用 = 应用ID.size || 词条.length || 变量ID.size || 正则ID.size;
  if (应用 && 要应用 && !(是对象(应用) && Array.isArray(应用.items))) 冲突('apps 结构无效');
  const 变量根 = 变量 && 变量.variables;
  const 规则 = 正则 ? (Array.isArray(正则) ? 正则 : 正则.rules) : null;
  if (规则 && (正则ID.size || 应用ID.size)) for (const r of 规则) if (!是对象(r) || typeof r.id !== 'string') 冲突('regex 规则结构无效');
  const 条目 = 应用 && Array.isArray(应用.items) ? 应用.items : null;
  if (条目 && 要应用) for (const x of 条目) if (!是对象(x)) 冲突('apps.items 结构无效');
  const 应用表 = new Map();
  if (条目 && 要应用) for (const x of 条目) if (x.id != null) {
    if (typeof x.id !== 'string') 冲突('应用 id 无效');
    if (应用表.has(x.id)) 冲突('应用 id 重复：' + x.id);
    应用表.set(x.id, x);
  }
  const 导入后 = receipt.导入后;
  if (导入后 != null && !是对象(导入后)) 冲突('导入后快照结构无效');
  const 快照组 = (组) => {
    if (!导入后 || !Object.prototype.hasOwnProperty.call(导入后, 组)) return null;
    const m = 导入后[组];
    if (m == null) return null;
    if (!是对象(m)) 冲突('导入后.' + 组 + ' 结构无效');
    return m;
  };
  const 快照值 = (组, id) => {
    const m = 快照组(组);
    if (!m || !Object.prototype.hasOwnProperty.call(m, id)) return null;
    return { 值: m[id] };
  };
  const 比对快照 = (组, id, 行) => {
    const s = 快照值(组, id);
    if (!s) 冲突(`有盘目标缺少快照，无法删除：组 ${组}，id ${id}`);
    if (typeof s.值 !== 'string') 冲突('导入后快照值不是字符串：' + 组 + '/' + id);
    if (JSON.stringify(行) !== s.值) 冲突('目标导入后快照不匹配：' + 组 + '/' + id);
  };
  const 变量行 = (id) => {
    if (!变量根) return null;
    if (Array.isArray(变量根)) {
      for (const x of 变量根) if (取ID(x) === id) return { 行: x };
    } else if (是对象(变量根) && Object.prototype.hasOwnProperty.call(变量根, id)) {
      return { 行: 变量根[id] };
    }
    return null;
  };
  const 规则行 = (id) => {
    if (!规则) return null;
    for (const r of 规则) if (r.id === id) return { 行: r };
    return null;
  };
  const 实变量 = new Set();
  if (变量根) {
    if (Array.isArray(变量根)) for (const x of 变量根) { const id = 取ID(x); if (id && 变量ID.has(id)) 实变量.add(id); }
    else if (是对象(变量根)) for (const id of 变量ID) if (Object.prototype.hasOwnProperty.call(变量根, id)) 实变量.add(id);
  }
  const 删规则 = new Set();
  if (规则 && (正则ID.size || 应用ID.size)) for (const r of 规则) {
    let 删 = 正则ID.has(r.id) || 应用ID.has(r.fromApp);
    if (!删) for (const id of 应用ID) if (r.id === 'ap-' + id) { 删 = true; break; }
    if (删) 删规则.add(r.id);
  }
  const 实应用 = new Set();
  for (const id of 应用ID) if (应用表.has(id)) 实应用.add(id);
  for (const id of 变量ID) { const x = 变量行(id); if (x) 比对快照('变量', id, x.行); }
  for (const id of 删规则) { const x = 规则行(id); if (x) 比对快照('正则', id, x.行); }
  for (const id of 实应用) 比对快照('应用', id, 应用表.get(id));
  const 定位块 = (正文, 键, 应用id) => {
    const s = `<!-- gal:${键}:start -->`, e = `<!-- gal:${键}:end -->`;
    const 次数 = (子) => {
      let n = 0, p = 0;
      while ((p = 正文.indexOf(子, p)) >= 0) { n++; p += 子.length; }
      return n;
    };
    const sn = 次数(s), en = 次数(e);
    if (sn === 0 && en === 0) return null;
    if (sn !== 1 || en !== 1) 冲突(`词条标记不成对或不唯一：${应用id}/${键}`);
    const i = 正文.indexOf(s), j = 正文.indexOf(e);
    if (i < 0 || j < 0 || i > j) 冲突(`词条标记不成对或不唯一：${应用id}/${键}`);
    const 起行首 = 正文.lastIndexOf(LF, i - 1) + 1;
    const 起行尾 = 正文.indexOf(LF, i + s.length);
    const 起行末 = 起行尾 < 0 ? 正文.length : 起行尾;
    if (正文.slice(起行首, i).trim() || 正文.slice(i + s.length, 起行末).trim()) 冲突(`词条标记不在独立行：${应用id}/${键}`);
    const 止行首 = 正文.lastIndexOf(LF, j - 1) + 1;
    const 止行尾 = 正文.indexOf(LF, j + e.length);
    const 止行末 = 止行尾 < 0 ? 正文.length : 止行尾;
    if (正文.slice(止行首, j).trim() || 正文.slice(j + e.length, 止行末).trim()) 冲突(`词条标记不在独立行：${应用id}/${键}`);
    if (止行首 < 起行末) 冲突(`词条标记顺序无效：${应用id}/${键}`);
    const 内容起 = 起行尾 < 0 ? 正文.length : 起行尾 + 1;
    const 内容 = 正文.slice(内容起, 止行首);
    return { 左界: 起行首, 右界: 止行尾 < 0 ? 正文.length : 止行尾 + 1, 内容 };
  };
  const 去尾空行 = (s) => {
    const a = s.split(LF);
    while (a.length && !a[a.length - 1].trim()) a.pop();
    return a.join(LF);
  };
  const 去头空行 = (s) => {
    const a = s.split(LF);
    while (a.length && !a[0].trim()) a.shift();
    return a.join(LF);
  };
  const 删块 = (正文, 块) => {
    const 左文 = 去尾空行(正文.slice(0, 块.左界));
    const 右文 = 去头空行(正文.slice(块.右界));
    const 左有 = 左文.trim().length > 0, 右有 = 右文.trim().length > 0;
    if (左有 && 右有) return 左文 + LF + LF + 右文;
    if (左有) return 左文;
    if (右有) return 右文;
    return '';
  };
  const 快照应用缓存 = new Map();
  const 快照应用行 = (id) => {
    if (快照应用缓存.has(id)) return 快照应用缓存.get(id);
    const s = 快照值('应用', id);
    if (!s) 冲突(`匹配块缺少快照，无法应用：组 ${组}，id ${id}`);
    if (typeof s.值 !== 'string') 冲突('导入后应用快照值不是字符串：' + id);
    let 行;
    try { 行 = JSON.parse(s.值); } catch (e) { 冲突('导入后应用快照不是 JSON：' + id); }
    if (!是对象(行)) 冲突('导入后应用快照结构无效：' + id);
    快照应用缓存.set(id, 行);
    return 行;
  };
  const 新正文 = new Map();
  if (条目) for (const x of 词条) {
    if (!是对象(x) || typeof x.id !== 'string' || typeof x.键 !== 'string') 冲突('词条结构无效');
    if (应用ID.has(x.id)) continue;
    const app = 应用表.get(x.id);
    if (!app) continue;
    if (typeof app.格式正文 !== 'string') 冲突('格式正文不是字符串：' + x.id);
    const 正文 = 新正文.has(x.id) ? 新正文.get(x.id) : app.格式正文;
    const 块 = 定位块(正文, x.键, x.id);
    if (!块) continue;
    const 快照应用 = 快照应用行(x.id);
    if (快照应用) {
      if (typeof 快照应用.格式正文 !== 'string') 冲突('导入后快照应用缺少格式正文：' + x.id);
      const 快照块 = 定位块(快照应用.格式正文, x.键, x.id);
      if (!快照块) 冲突('导入后快照缺少词条块：' + x.id + '/' + x.键);
      if (快照块.内容 !== 块.内容) 冲突('词条内容与导入后快照不匹配：' + x.id + '/' + x.键);
    }
    const 新 = 删块(正文, 块);
    if (新 !== 正文) 新正文.set(x.id, 新);
  }
  const 删规则类型 = new Set();
  if (规则) for (const r of 规则) if (删规则.has(r.id)) for (const k of ['类型', 'type', '规则类型']) if (typeof r[k] === 'string' && r[k]) 删规则类型.add(r[k]);
  const 应用键 = new Set(['应用', 'apps', 'app', '应用ID', '应用Id', '应用ids', '应用IDs', 'appId', 'appID', 'appIds', 'appIDs', '引用应用', '依赖应用', 'applicationId', 'applicationIds']);
  const 变量键 = new Set(['变量', 'variables', 'variable', 'vars', 'var', '引用变量', '变量ID', '变量Id', '变量ids', '变量IDs', 'variableId', 'variableID', 'variableIds', 'variableIDs']);
  const 规则键 = new Set(['正则', '规则', 'regex', 'regexes', 'rule', 'rules', '引用正则', '引用规则', '正则ID', '正则Id', '规则ID', '规则Id', '正则ids', '规则ids', '正则IDs', '规则IDs', 'regexId', 'regexID', 'regexIds', 'ruleId', 'ruleID', 'ruleIds', '规则类型', 'ruleType', 'ruleTypes']);
  const 依赖键 = new Set(['依赖', '依赖项', '引用', '引用项', 'requires', 'dependencies', 'deps', 'dependsOn', 'refs', 'references']);
  const 类型键 = new Set(['类型', 'type', 'kind', '种类']);
  const 命中 = (v, set, seen = new Set()) => {
    if (typeof v === 'string') return set.has(v);
    if (!v || typeof v !== 'object') return false;
    if (seen.has(v)) return false;
    seen.add(v);
    if (Array.isArray(v)) return v.some((x) => 命中(x, set, seen));
    if (!是对象(v)) return false;
    const id = 取ID(v);
    if (id && set.has(id)) return true;
    for (const [k, x] of Object.entries(v)) {
      if (set.has(k)) return true;
      if (命中(x, set, seen)) return true;
    }
    return false;
  };
  const 取依赖类型 = (o) => {
    const t = typeof o.类型 === 'string' ? o.类型 : typeof o.type === 'string' ? o.type : typeof o.kind === 'string' ? o.kind : typeof o.种类 === 'string' ? o.种类 : '';
    if (/应用|app/i.test(t)) return '应用';
    if (/变量|variable|var/i.test(t)) return '变量';
    if (/正则|规则|regex|rule/i.test(t)) return '规则';
    return '';
  };
  const 命中规则 = (v) => 命中(v, 删规则) || (删规则类型.size > 0 && 命中(v, 删规则类型));
  const 扫引用 = (o, seen, 根) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (Array.isArray(o)) { for (const x of o) 扫引用(x, seen, false); return; }
    if (!是对象(o)) return;
    if (!根) {
      const t = 取依赖类型(o);
      if (t) for (const [k, v] of Object.entries(o)) {
        if (类型键.has(k)) continue;
        const 有 = t === '变量' ? 命中(v, 实变量) : t === '应用' ? 命中(v, 实应用) : 命中规则(v);
        if (有) 冲突('保留应用依赖' + t + '：' + k);
      }
    }
    for (const [k, v] of Object.entries(o)) {
      if (类型键.has(k)) continue;
      if (依赖键.has(k)) {
        const 有应用 = 命中(v, 实应用), 有变量 = 命中(v, 实变量), 有规则 = 命中规则(v);
        if (有应用) 冲突('保留应用引用应用：' + k);
        if (有变量) 冲突('保留应用引用变量：' + k);
        if (有规则) 冲突('保留应用引用规则：' + k);
        扫引用(v, seen, false);
        continue;
      }
      if (变量键.has(k)) { if (命中(v, 实变量)) 冲突('保留应用引用变量：' + k); continue; }
      if (规则键.has(k)) { if (命中规则(v)) 冲突('保留应用引用规则：' + k); continue; }
      if (应用键.has(k)) { if (命中(v, 实应用)) 冲突('保留应用引用应用：' + k); continue; }
      扫引用(v, seen, false);
    }
  };
  if (条目 && (实变量.size || 删规则.size || 删规则类型.size || 实应用.size)) {
    for (const x of 条目) if (!实应用.has(x.id)) 扫引用(x, new Set(), true);
  }
  for (const [id, 文] of 新正文) { const app = 应用表.get(id); if (app) app.格式正文 = 文; }
  if (变量根 && 实变量.size) {
    if (Array.isArray(变量根)) {
      for (let i = 变量根.length - 1; i >= 0; i--) if (实变量.has(取ID(变量根[i]))) 变量根.splice(i, 1);
    } else if (是对象(变量根)) for (const id of 实变量) if (Object.prototype.hasOwnProperty.call(变量根, id)) delete 变量根[id];
  }
  if (规则 && 删规则.size) {
    const keep = 规则.filter((r) => !删规则.has(r.id));
    if (Array.isArray(正则)) 正则.splice(0, 正则.length, ...keep);
    else 正则.rules = keep;
  }
  if (条目 && 实应用.size) 应用.items = 条目.filter((x) => !实应用.has(x.id));
  const 变更 = [];
  for (const f of Object.values(文件)) if (f.数据 != null) {
    const 新 = 序列(f.数据);
    if (新 !== f.原) 变更.push([f.文件, 新]);
  }
  if (!变更.length) return false
  return 提交文件事务(
    变更,
    [path.join(vault, 'runtime-card.json')],
    () => writeRuntimeCard()
  )
}
