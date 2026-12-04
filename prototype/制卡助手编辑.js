window.制卡助手编辑 = (() => {
  'use strict';

  // 取字段(根?) -> {项目,快照,字段:[{键,类型,标签,值,锚,可写,原因?}]}
  // 应用({根?,确认:true,快照,变更:[{键,原值,新值}]}) -> Promise<结果>
  const 助手选择 = '[data-bk-dock],[data-assistant],[data-ai-panel],[data-helper],.assistant,.assistant-panel,.ai-panel,.helper-panel';
  const 配置选择 = '[data-model-config],[data-api-config],[data-secret],[data-file-path],[data-settings],.model-config,.api-config,.secret-field,.settings-panel';
  const 敏感 = /(api[ _-]?key|access[ _-]?token|authorization|bearer|secret|password|passwd|private[ _-]?key|私钥|密钥|令牌|密码|模型|model|temperature|top[ _-]?p|endpoint|base[ _-]?url|接口地址|代理|proxy|文件路径|路径|file[ _-]?path|工作区|workspace|配置|settings?)/i;

  const 文 = e => e ? (e.innerText ?? e.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
  const 截 = (s, n = 80) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

  function 哈(s) {
    let h = 2166136261;
    for (let i = 0; i < String(s).length; i++) {
      h ^= String(s).charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function 同(a, b) {
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      const x = [...a].sort(), y = [...b].sort();
      return x.every((v, i) => v === y[i]);
    }
    return a === b;
  }

  function 种类(e) {
    if (e instanceof HTMLInputElement) {
      if (e.type === 'checkbox') return 'checkbox';
      if (e.type === 'text' || e.type === 'number') return e.type;
      return '';
    }
    if (e instanceof HTMLTextAreaElement) return 'textarea';
    if (e instanceof HTMLSelectElement) return 'select';
    return '';
  }

  function 读值(e) {
    if (e instanceof HTMLInputElement && e.type === 'checkbox') return !!e.checked;
    if (e instanceof HTMLSelectElement) {
      return e.multiple ? [...e.selectedOptions].map(o => o.value) : e.value;
    }
    return e.value;
  }

  function 可见(e) {
    if (!e || !e.isConnected) return false;
    if (e.closest('[hidden],[aria-hidden="true"],[inert]')) return false;
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' || Number(s.opacity) === 0) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function 助手内(e, 根) {
    for (let n = e; n && n !== 根?.parentElement; n = n.parentElement) {
      if (n.matches?.(助手选择)) return true;
      const 名 = (n.id || '') + ' ' + (typeof n.className === 'string' ? n.className : '');
      if (/(^|[-_ ])(assistant|ai[-_]?panel|helper|chat[-_]?dock|bk[-_]?dock)([-_ ]|$)/i.test(名)) return true;
      if (n === document.body) break;
    }
    return false;
  }

  function 字段名(e) {
    const a = e.getAttribute('aria-label');
    if (a) return 截(a, 60);

    const 引 = (e.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    if (引.length) {
      const t = 截(引.map(id => document.getElementById(id)).filter(Boolean).map(文).join(' '), 60);
      if (t) return t;
    }
    if (e.labels && e.labels.length) {
      const t = 截(文(e.labels[0]), 60);
      if (t) return t;
    }
    const 包 = e.closest('label');
    if (包) {
      const t = 截(文(包), 60);
      if (t) return t;
    }

    const 列 = e.closest('td,th');
    if (列 && 列.parentElement) {
      const i = [...列.parentElement.children].indexOf(列);
      const 表 = 列.closest('table');
      const 头 = 表?.querySelector(`thead th:nth-child(${i + 1}), tr:first-child th:nth-child(${i + 1})`);
      if (头) {
        const t = 截(文(头), 60);
        if (t) return t;
      }
    }

    const 旁 = e.parentElement?.querySelector(':scope > label,:scope > .label,:scope > .field-label,:scope > [data-label]');
    if (旁) {
      const t = 截(旁.getAttribute?.('data-label') || 文(旁), 60);
      if (t) return t;
    }

    const p = e.previousElementSibling;
    if (p && !p.matches('input,textarea,select,button')) {
      const t = 截(文(p), 60);
      if (t) return t;
    }
    if (列?.previousElementSibling) {
      const t = 截(文(列.previousElementSibling), 60);
      if (t) return t;
    }

    return 截(e.getAttribute('placeholder') || e.name || e.id || 种类(e), 60) || '未命名字段';
  }

  function 坏(e, 根) {
    if (e.disabled || e.readOnly || e.getAttribute('aria-disabled') === 'true' || e.getAttribute('aria-readonly') === 'true') return true;
    if (助手内(e, 根) || e.closest(配置选择)) return true;
    const 名 = [e.name, e.id, e.getAttribute('aria-label'), e.placeholder, e.getAttribute('autocomplete'), 字段名(e)]
      .filter(Boolean).join(' ');
    return 敏感.test(名);
  }

function 取根(参) {
  const 模式原值 = window.STATE && window.STATE.mode;
  if (typeof 模式原值 !== 'string' || !模式原值.trim()) {
    throw new Error('取根: STATE.mode 不可用');
  }

  const 原模式 = 模式原值.trim().replace(/^#/, '');
  const 模式 = 原模式.toLowerCase();

  const 禁止词 = new Set([
    'view', 'viewer', 'preview', 'read', 'readonly',
    'assistant', 'helper', 'chat',
    'host', 'hostsettings', 'settings', 'setting',
    'config', 'configuration', 'account', 'accounts', 'profile'
  ]);
  const 中文禁词 = ['查看', '预览', '助手', '宿主', '设置', '配置', '账户'];
  const 分词 = 原模式
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  if (
    禁止词.has(模式) ||
    分词.some(词 => 禁止词.has(词)) ||
    中文禁词.some(词 => 原模式.includes(词))
  ) {
    throw new Error(`取根: 当前模式不是可用的作者工作面: ${原模式}`);
  }

  const 面板ID = 模式 === 'author' ? 'editor' : 原模式;
  const 根 = document.getElementById(面板ID);

  const 可见 = (元素) => {
    if (!元素 || 元素.nodeType !== 1 || !元素.isConnected) return false;

    for (let 节点 = 元素; 节点 && 节点.nodeType === 1; 节点 = 节点.parentElement) {
      if (节点.hidden || 节点.hasAttribute('inert')) return false;

      const 隐藏 = 节点.getAttribute('aria-hidden');
      if (隐藏 && 隐藏.toLowerCase() === 'true') return false;

      const 样式 = window.getComputedStyle(节点);
      if (
        样式.display === 'none' ||
        样式.visibility === 'hidden' ||
        样式.visibility === 'collapse' ||
        样式.contentVisibility === 'hidden'
      ) {
        return false;
      }
      if (样式.opacity && Number(样式.opacity) === 0) return false;
    }

    if (typeof 元素.checkVisibility === 'function') {
      try {
        if (!元素.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
          return false;
        }
      } catch (_) {
        // 老浏览器不支持参数时继续用几何尺寸检测
      }
    }

    const 矩形 = 元素.getBoundingClientRect();
    return 矩形.width > 0 && 矩形.height > 0;
  };

  if (!根 || !可见(根)) {
    throw new Error(`取根: 当前工作面 #${面板ID} 不可用`);
  }

  if (参 == null) return 根;

  let 候选 = null;

  if (参.nodeType === 1) {
    候选 = 参;
  } else {
    let 指定 = 参;
    if (typeof 参 === 'object') 指定 = 参.根;

    if (指定 == null) return 根;

    if (指定.nodeType === 1) {
      候选 = 指定;
    } else if (typeof 指定 === 'string') {
      const 选择器 = 指定.trim();
      if (!选择器) throw new Error('取根: 指定根选择器为空');

      try {
        候选 = document.querySelector(选择器);
      } catch {
        throw new Error(`取根: 无效根选择器 ${选择器}`);
      }

      if (!候选) throw new Error(`取根: 指定根不存在: ${选择器}`);
    } else {
      throw new Error('取根: 参.根 必须是元素或选择器');
    }
  }

  if (候选 !== 根 && !根.contains(候选)) {
    throw new Error(`取根: 指定根不在当前工作面 #${面板ID} 内`);
  }

  return 根;
}

function 取项目(根) {
  // 根 仅为兼容旧调用签名保留；项目身份不再从 DOM 扫描。
  if (!window.STORE || !window.STATE) {
    throw new Error('取项目: STORE/STATE 不可用');
  }

  const 项目 = window.STORE.project;
  const 库 = window.STORE.vault;
  const 模式 = window.STATE.mode;
  const 原选择 = window.STATE.selected;

  if (typeof 项目 !== 'string') {
    throw new Error('取项目: STORE.project 不可用');
  }
  if (typeof 库 !== 'string') {
    throw new Error('取项目: STORE.vault 不可用');
  }
  if (typeof 模式 !== 'string' || !模式.trim()) {
    throw new Error('取项目: STATE.mode 不可用');
  }
  if (原选择 != null && typeof 原选择 !== 'string') {
    throw new Error('取项目: STATE.selected 不可用');
  }

  const 选择 = 原选择 == null ? '' : 原选择;

  return JSON.stringify({
    v: 2,
    project: 项目,
    vault: 库,
    mode: 模式,
    selected: 选择
  });
}

  function 取区(e, 根) {
    const 段 = [];
    let n = e.parentElement;
    while (n && n !== 根 && n !== document.body) {
      if (n.matches?.('[role="tabpanel"],[data-section],[data-panel],section,fieldset')) {
        let t = n.getAttribute?.('aria-label') || '';
        if (!t) {
          const 引 = (n.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
          t = 引.map(id => document.getElementById(id)).filter(Boolean).map(文).join(' ');
        }
        if (!t) {
          const h = n.querySelector(':scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > h6');
          if (h && 可见(h)) t = 文(h);
        }
        if (!t) {
          const l = n.querySelector(':scope > legend');
          if (l && 可见(l)) t = 文(l);
        }
        if (!t) t = n.getAttribute?.('data-title') || '';
        t = 截(t, 60);
        if (t && !段.includes(t)) 段.unshift(t);
      }
      n = n.parentElement;
    }
    return 段.join(' / ');
  }

  function 行似(n) {
    if (!n || n === document.body) return false;
    const tag = n.tagName;
    if (tag === 'TR' || n.getAttribute('role') === 'row' || tag === 'DETAILS') return true;
    const ds = n.dataset ? Object.keys(n.dataset) : [];
    if (ds.some(k => /^(entry|item|variable|record|row)(Id|Key|Name|Index)?$/i.test(k))) return true;
    const cls = typeof n.className === 'string' ? n.className : '';
    if (/(^|[-_ ])(entry|variable|record|card[-_]item|row[-_]item)([-_ ]|$)/i.test(cls)) return true;
    if (tag === 'LI' && (n.querySelectorAll('input,textarea,select').length > 1 || /entry|variable|record|item|row/i.test(cls))) return true;
    return false;
  }

  function 行签(n) {
    const 段 = [];
    for (const a of n.attributes || []) {
      if (/^(id|data-(id|entry|item|variable|record|row|key|uuid|name|index)([-_a-z]*))$/i.test(a.name) && a.value) {
        段.push(a.name + '=' + 截(a.value, 40));
      }
    }
    const 头 = n.querySelector(':scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > h6,:scope > [data-row-title],:scope > .entry-title,:scope > .variable-name,:scope > .item-title');
    if (头) {
      const v = /^(INPUT|TEXTAREA|SELECT)$/.test(头.tagName) ? 读值(头) : 文(头);
      const t = 截(Array.isArray(v) ? v.join(',') : v, 60);
      if (t) 段.push(t);
    }
    if (n.tagName === 'TR') {
      for (const c of [...n.children].slice(0, 2)) {
        const 控 = c.querySelector('input[type=text],input[type=number],textarea,select');
        const v = 控 ? 读值(控) : 文(c);
        const t = 截(Array.isArray(v) ? v.join(',') : v, 60);
        if (t) 段.push(t);
      }
    } else {
      for (const c of n.querySelectorAll('input[type=text],input[type=number],textarea')) {
        if (/名称|名字|变量名|键|key|name|标题|title/i.test(字段名(c))) {
          const v = 读值(c);
          const t = 截(Array.isArray(v) ? v.join(',') : v, 60);
          if (t) { 段.push(t); break; }
        }
      }
    }
    return 段.join('|');
  }

  function 取行(e, 根) {
    let n = e.parentElement;
    while (n && n !== 根 && n !== document.body) {
      if (行似(n)) return 行签(n);
      n = n.parentElement;
    }
    return '';
  }

  function 扫描(根) {
    const 项目 = 取项目(根);
    const 字段 = [];

    for (const e of 根.querySelectorAll('input,textarea,select')) {
      const 类型 = 种类(e);
      if (!类型 || !可见(e) || 坏(e, 根)) continue;
      const 区 = 取区(e, 根);
      const 行 = 取行(e, 根);
      const 名 = 字段名(e);
      const 基 = JSON.stringify([项目, 区, 行, 名, 类型, e.name || '', e.id || '']);
      const 键 = 'f' + 哈(基);
      字段.push({
        键,
        类型,
        多选: 类型 === 'select' ? !!e.multiple : false,
        标签: 名,
        值: 读值(e),
        锚: 截([项目, 区, 行, 名].filter(Boolean).join(' / '), 180),
        可写: true,
        元素: e
      });
    }

    const 数 = new Map();
    for (const f of 字段) 数.set(f.键, (数.get(f.键) || 0) + 1);
    for (const f of 字段) {
      if (数.get(f.键) > 1) {
        f.可写 = false;
        f.原因 = '同锚点字段重复，拒绝写入防串卡';
      }
    }

    const 签名 = JSON.stringify([项目, 字段.map(f => JSON.stringify([f.键, f.值])).sort()]);
    return { 项目, 快照: 's' + 哈(签名), 字段 };
  }

  const 公开 = ({ 元素, ...f }) => f;

  function 取字段(参) {
    try {
      const s = 扫描(取根(参));
      return {
        项目: s.项目,
        快照: s.快照,
        字段: s.字段.map(公开),
        说明: '仅当前可见可编辑字段；值为编辑界面值，磁盘未验证'
      };
    } catch (e) {
      return { 项目: '', 快照: '', 字段: [], 错误: String(e && e.message || e) };
    }
  }

  function 原同(f, v) {
    if (f.类型 === 'checkbox') return typeof v === 'boolean' && v === f.值;
    if (Array.isArray(f.值)) return Array.isArray(v) && 同(v, f.值);
    if (f.类型 === 'number' && typeof v === 'number') return String(v) === f.值;
    return v === f.值;
  }

  function 验值(f, v) {
    if (f.类型 === 'checkbox') {
      if (typeof v !== 'boolean') throw new Error('checkbox 新值必须是布尔');
      return v;
    }
    if (f.类型 === 'select' && f.多选) {
      if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new Error('多选新值必须是字符串数组');
      const 可 = new Set([...f.元素.options].filter(o => !o.disabled).map(o => o.value));
      if (v.some(x => !可.has(x))) throw new Error('选项不存在');
      return [...new Set(v)];
    }
    if (f.类型 === 'select') {
      if (typeof v !== 'string') throw new Error('select 新值必须是字符串');
      if (![...f.元素.options].some(o => !o.disabled && o.value === v)) throw new Error('选项不存在');
      return v;
    }
    if (typeof v !== 'string' && typeof v !== 'number') throw new Error('文本新值必须是字符串或数字');
    let s = String(v);
    if (f.类型 === 'number') {
      s = s.trim();
      if (s === '') return '';
      const n = Number(s);
      if (!Number.isFinite(n)) throw new Error('数字无效');
      const 小 = f.元素.min !== '' ? Number(f.元素.min) : NaN;
      const 大 = f.元素.max !== '' ? Number(f.元素.max) : NaN;
      if (Number.isFinite(小) && n < 小) throw new Error('低于最小值');
      if (Number.isFinite(大) && n > 大) throw new Error('超过最大值');
      return s;
    }
    if ((f.类型 === 'text' || f.类型 === 'textarea') && f.元素.maxLength >= 0 && s.length > f.元素.maxLength) {
      throw new Error('超过 maxLength');
    }
    return s;
  }

  function 设(e, p, v) {
    const 原 = e instanceof HTMLInputElement ? HTMLInputElement.prototype
      : e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : HTMLSelectElement.prototype;
    const d = Object.getOwnPropertyDescriptor(原, p);
    if (!d?.set) throw new Error('原生 setter 不可用');
    d.set.call(e, v);
  }

  function 写(e, v) {
    if (e instanceof HTMLInputElement && e.type === 'checkbox') {
      设(e, 'checked', v);
      return;
    }
    if (e instanceof HTMLSelectElement && e.multiple) {
      const 选 = new Set(v);
      for (const o of e.options) o.selected = 选.has(o.value);
      return;
    }
    设(e, 'value', String(v));
  }

  function 发(e) {
    for (const n of ['input', 'change']) {
      e.dispatchEvent(new Event(n, { bubbles: true, composed: true }));
    }
  }

  async function 应用(参 = {}) {
    const 基 = { 成功: false, 已写: [], 界面已提交: false, 磁盘: '未验证（仅编辑控件当前值）' };
    try {
      if (参.确认 !== true) return { ...基, 错误: '需作者确认后传 确认:true；普通问答不写入' };
      if (typeof 参.快照 !== 'string' || !参.快照) return { ...基, 错误: '缺少表单快照' };

      const 变更 = 参.变更 ?? 参.建议;
      if (!Array.isArray(变更) || !变更.length) return { ...基, 错误: '没有变更' };

      const 根 = 取根(参.根);
      const 前 = 扫描(根);
      if (前.快照 !== 参.快照) {
        return { ...基, 项目: 前.项目, 快照: 前.快照, 错误: '表单已变化，请重新取字段' };
      }

      const 组 = new Map();
      for (const f of 前.字段) {
        if (!组.has(f.键)) 组.set(f.键, []);
        组.get(f.键).push(f);
      }

      const 已见 = new Set();
      const 预 = [];
      for (const c of 变更) {
        if (!c || typeof c !== 'object') throw new Error('变更项无效');
        if (typeof c.键 !== 'string' || !c.键) throw new Error('变更缺少键');
        if (已见.has(c.键)) throw new Error('重复变更同一字段');
        已见.add(c.键);

        const fs = 组.get(c.键) || [];
        if (fs.length !== 1) throw new Error('字段锚点不存在或不唯一');
        const f = fs[0];
        if (!f.可写) throw new Error(f.原因 || '字段不可安全写入');
        if (!原同(f, c.原值)) throw new Error('字段原值已变：' + f.标签);
        const 新 = 验值(f, c.新值);
        const 无改 = 同(f.值, 新);
        if (!无改 && f.元素.id === 'f-hint') {
          const 新文本 = String(新);
          // 只认本轮本地调用传入的作者原话，不读取或回退到任何 AI 输出。
          const 作者原话 = typeof 参.作者原话 === 'string' ? 参.作者原话 : '';
          if (新文本 !== '' && !作者原话.includes(新文本)) {
            throw new Error('f-hint 新值非空时必须原样出现在本轮作者原话中');
          }
        }
        预.push({ f, 新, 无改 });
      }

      const 执行 = [];
      let 写错 = '';
      for (const p of 预) {
        if (p.无改) { 执行.push(p); continue; }
        try {
          if (!p.f.元素.isConnected || !可见(p.f.元素)) throw new Error('目标字段已重绘或不可见');
          写(p.f.元素, p.新);
          执行.push(p);
          发(p.f.元素);
        } catch (e) {
          写错 = '写入失败：' + String(e && e.message || e);
          break;
        }
      }

      await new Promise(r => setTimeout(r, 0));
      const 后 = 扫描(根);
      const 确认 = 执行.map(p => {
        let 实际 = null;
        let 方式 = '无法确认';
        const 同键 = 后.字段.filter(f => f.键 === p.f.键);
        if (同键.length === 1) {
          实际 = 同键[0].值;
          方式 = '重新定位';
        } else if (p.f.元素?.isConnected) {
          实际 = 读值(p.f.元素);
          方式 = '原元素';
        }
        return {
          键: p.f.键,
          标签: p.f.标签,
          期望值: p.新,
          实际值: 实际,
          一致: 同(实际, p.新),
          确认方式: 方式,
          无改: !!p.无改
        };
      });

      let 错误 = 写错;
      if (!错误 && 确认.some(x => !x.一致)) 错误 = '写入后实际值未全部一致';

      return {
        成功: !写错 && 确认.every(x => x.一致),
        已写: 确认,
        ...(错误 ? { 错误 } : {}),
        项目: 后.项目,
        快照: 后.快照,
        界面已提交: 确认.some(x => !x.无改 && x.一致),
        磁盘: '未验证（仅编辑控件当前值）'
      };
    } catch (e) {
      return { ...基, 错误: String(e && e.message || e) };
    }
  }

  return { 取字段, 应用 };
})();
(function() {
  'use strict';
  var 标记 = '<<<制卡助手编辑-v1>>>';
  var 换行 = String.fromCharCode(10);
  var 引 = String.fromCharCode(34);
  var 反斜 = String.fromCharCode(92);
  var 上下文表 = typeof WeakMap === 'function' ? new WeakMap() : null;
  var 有 = Object.prototype.hasOwnProperty;

  function 文(x) {
    return x === null || x === void 0 ? '' : String(x);
  }

  function 值文(v) {
    if (typeof v === 'string') return v;
    if (v === null || v === void 0) return '';
    try {
      return JSON.stringify(v);
    } catch (e) {
      return 文(v);
    }
  }

  function 转义(s) {
    return 文(s).replace(/[&<>"']/g, function(c) {
      if (c === '&') return '&amp;';
      if (c === '<') return '&lt;';
      if (c === '>') return '&gt;';
      if (c === '"') return '&quot;';
      return '&#39;';
    });
  }

  function 有改动意图(q) {
    var s = 文(q).trim();
    if (!s) return false;

    var 动作 = /(改成|改为|改到|改一下|修改|调整|换成|换为|换掉|替换|设置|设为|更新|写成|写为|填入|填写|写入|删除|删掉|删去|清空|去掉|移除|增加|追加|加上|补上|命名|叫做|定为)/;
    if (!动作.test(s)) return false;

    // 问原因、方法或结果，不等于发出编辑指令。
    if (/^(?:(?:请问(?:一下|下)?|请告诉我)\s*[，,]?\s*)?(?:为什么|为何|怎么|如何|有没有|解释|说明|分析|评价|介绍|讲讲|告诉我|是否(?!\s*(?:可(?:以)?|能)))/.test(s)) return false;
    if (/^(?:(?:请|麻烦|劳驾)(?:你|您)?)?\s*(?:解释|说明|分析|评价|介绍|讲讲)/.test(s)) return false;
    if (/(?:如何|怎么|怎样)(?:才能|才|把|将|修改|调整|改成|改为|换|设置|设为|更新|写成|写为|填入|填写|写入|删除|删掉|删去|清空|去掉|移除|增加|追加|加上|补上|命名|叫做|定为)/.test(s)) return false;
    if (/(?:会怎样|会怎么样|会如何|会发生什么|会有什么(?:影响|效果|后果)?|有什么(?:影响|效果|后果)|有何(?:影响|效果|后果)|是什么(?:效果|结果|后果)|什么后果|怎么办)/.test(s)) return false;

    // 否定词作用于动作时才排除；宾语中的“不”等不参与判断。
    var 子句 = s.split(/[，,。；;！!？?\n]+/);
    var 有肯定动作 = false;

    for (var i = 0; i < 子句.length; i++) {
      var c = 子句[i].replace(/^\s+|\s+$/g, "");
      if (!c || !动作.test(c)) continue;

      var m = 动作.exec(c);
      var 前 = c.slice(0, m.index);
      var 把位 = 前.search(/[把将]/);
      var 命令区 = 把位 >= 0 ? 前.slice(0, 把位) : 前;

      var 否定区 = 命令区
        .replace(/(?:不要|别)(?:忘记|忘了|忘)/g, "")
        .replace(/能不能/g, "")
        .replace(/可不可以/g, "")
        .replace(/是否可(?:以)?/g, "")
        .replace(/是否能/g, "");

      var 开头 = 否定区.replace(/^(?:(?:请|麻烦|劳驾|帮我|帮忙|你|您|我|我们|咱们|先|暂时|还是|千万|务必|记得|就)\s*)+/, "");

      var 是否定 =
        /(?:不要|不用|不必|无需|请勿|禁止|不准|不允许|不需要|不能|不可以|不想|不希望|不愿意|不打算|不准备|不做|不作|反对|拒绝|没有)/.test(否定区) ||
        /^(?:勿|别)(?=\s*(?:把|将|再|去|给|帮|对|在|随便|乱|改|换|设|删|清|移|增|加|补|命|叫|定|修|调|填|写|更|替|动|碰|问|说|解释|告诉))/.test(开头) ||
        /(?:名字|标题|简介|昵称|名称|姓名|内容|字段|描述|备注|别名|别称|类别|性别)\s*别/.test(否定区) ||
        /(?:^|[^要])不(?:再|要|用|必|需|准|允许|能|可以|想|希望|愿意)?\s*$/.test(否定区);

      if (!是否定) 有肯定动作 = true;
    }

    if (!有肯定动作) return false;

    // “能不能把……”这类问句是礼貌请求；单纯询问则不应授权编辑。
    var 明确请求 =
      /^(?:(?:请|麻烦|劳驾)(?:你|您)?|帮我|帮忙|(?:你|您)?(?:能|能不能|可以|可不可以|能否|是否(?:可(?:以)?|能)))/.test(s) ||
      /(?:好吗|好么|行吗|行么|可以吗|可以么|可不可以|好不好|行不行|成吗|成么|怎么样|怎样|如何|吧)\s*[？?]?\s*$/.test(s);

    var 是问句 =
      /[？?]\s*$/.test(s) ||
      /(?:吗|呢|么)\s*[？?]?\s*$/.test(s) ||
      /(?:为什么|为何|凭什么|是什么|什么)\s*[？?]?\s*$/.test(s);

    return !是问句 || 明确请求;
  }

  function 匹配字段(q, 字段表) {
    var s = 文(q);
    if (!s || !Array.isArray(字段表)) return [];
    var 强 = [],
      弱 = [],
      i, f, 标, 键, 值;
    for (i = 0; i < 字段表.length; i++) {
      f = 字段表[i];
      if (!f || f.可写 !== true || f.键 === null || f.键 === void 0) continue;
      标 = 文(f.标签);
      键 = 文(f.键);
      值 = 值文(f.值);
      if (标 && s.indexOf(标) >= 0) 强.push({
        字段: f,
        匹配: 标
      });
      else if (键 && s.indexOf(键) >= 0) 强.push({
        字段: f,
        匹配: 键
      });
      else if (值 && 值.length <= 100 && s.indexOf(值) >= 0) 弱.push(f);
    }
    var 选 = [];
    if (强.length) {
      强.sort(function(a, b) {
        return b.匹配.length - a.匹配.length;
      });
      var 剩 = s;
      for (i = 0; i < 强.length; i++) {
        var 位 = 剩.indexOf(强[i].匹配);
        if (位 >= 0) {
          选.push(强[i].字段);
          剩 = 剩.slice(0, 位) + ' ' + 剩.slice(位 + 强[i].匹配.length);
        }
      }
    } else {
      选 = 弱;
    }
    var 结果 = [],
      见 = Object.create(null);
    for (i = 0; i < 选.length; i++) {
      var k = 文(选[i].键);
      if (!见[k]) {
        见[k] = 1;
        结果.push(选[i]);
      }
    }
    return 结果;
  }

  function 提问(q, 体) {
    var 入 = 体 && typeof 体 === 'object' ? 体 : {
      任务: '问答',
      提示: q
    };
    try {
      if (!有改动意图(q)) return 入;
      var 模块 = window.制卡助手编辑;
      if (!模块 || typeof 模块.取字段 !== 'function') return 入;
      var 取 = 模块.取字段();
      if (!取 || !取.快照 || !Array.isArray(取.字段)) return 入;
      var 字段 = 匹配字段(q, 取.字段);
      if (!字段.length) return 入;
      var 提示 = 文(入.提示);
      if (提示.indexOf('【制卡助手编辑规则】') < 0) {
        入.提示 = 提示 + 换行 + 换行 + '【制卡助手编辑规则】' + 换行 + '作者本轮明确要求修改字段。如确认修改，请先照常自然回答（不限长度与格式），再在回答末尾另起一行输出：' + 换行 + 标记 + 换行 + JSON.stringify([{
          键: '作者原话中的字段名或标签',
          新值: '修改后的值'
        }]) + 换行 + '只列作者明确要求修改的字段；不要输出、复述或猜测字段快照，键由程序在本地核验。不要声称已经保存；是否实际修改由程序按本地快照逐项核验后执行。';
      }
      if (上下文表) {
        上下文表.set(入, {
          快照: 取.快照,
          字段: 取.字段,
          请求字段: 字段.map(function(f) {
            return 文(f.键);
          }),
          作者原话: 文(q)
        });
      }
      return 入;
    } catch (e) {
      return 入;
    }
  }

  function 去围栏(s) {
    var t = 文(s).trim();
    if (t.slice(0, 3) === '```') {
      var p = t.indexOf(换行);
      t = p >= 0 ? t.slice(p + 1).trim() : t.slice(3).trim();
    }
    if (t.slice(-3) === '```') t = t.slice(0, -3).trim();
    return t;
  }

  function 取JSON块(s) {
    var t = 去围栏(s);
    var 起 = t.indexOf('[');
    if (起 < 0) return null;
    var 深 = 0,
      串 = false,
      转 = false;
    for (var i = 起; i < t.length; i++) {
      var c = t.charAt(i);
      if (串) {
        if (转) 转 = false;
        else if (c === 反斜) 转 = true;
        else if (c === 引) 串 = false;
        continue;
      }
      if (c === 引) {
        串 = true;
        continue;
      }
      if (c === '[') 深++;
      else if (c === ']') {
        深--;
        if (深 === 0) return t.slice(起, i + 1);
      }
    }
    return null;
  }

  function 点名字段(字段, q) {
    var s = 文(q);
    var 标 = 文(字段.标签),
      键 = 文(字段.键),
      值 = 值文(字段.值);
    return (!!标 && s.indexOf(标) >= 0) || (!!键 && s.indexOf(键) >= 0) || (!!值 && 值.length <= 100 && s.indexOf(值) >= 0);
  }

  function 验证变更(清单, 上下文, q) {
    var 错误 = [],
      变更 = [],
      见 = Object.create(null);
    if (!Array.isArray(清单)) return {
      变更: 变更,
      错误: ['编辑块必须是数组']
    };
    if (!清单.length) return {
      变更: 变更,
      错误: ['编辑块为空']
    };
    for (var i = 0; i < 清单.length; i++) {
      var 项 = 清单[i];
      if (!项 || typeof 项 !== 'object' || Array.isArray(项)) {
        错误.push('第' + (i + 1) + '项不是对象');
        continue;
      }
      if (!有.call(项, '键')) {
        错误.push('第' + (i + 1) + '项缺少键');
        continue;
      }
      if (!有.call(项, '新值')) {
        错误.push('第' + (i + 1) + '项缺少新值');
        continue;
      }
      var k = 文(项.键);
      if (!k) {
        错误.push('第' + (i + 1) + '项键为空');
        continue;
      }
      var 字段 = null;
      for (var j = 0; j < 上下文.字段.length; j++) {
        if (文(上下文.字段[j].键) === k || 文(上下文.字段[j].标签) === k) {
          字段 = 上下文.字段[j];
          break;
        }
      }
      if (!字段) {
        错误.push('快照中无此字段：' + k);
        continue;
      }
      k = 文(字段.键);
      if (见[k]) {
        错误.push('字段重复：' + k);
        continue;
      }
      见[k] = 1;
      if (字段.可写 !== true) {
        错误.push('字段不可写：' + k);
        continue;
      }
      if (上下文.请求字段.indexOf(k) < 0) {
        错误.push('作者未明确要求该字段：' + k);
        continue;
      }
      if (!点名字段(字段, q)) {
        错误.push('作者原话未点名该字段：' + k);
        continue;
      }
      变更.push({
        键: 字段.键,
        原值: 字段.值,
        新值: 项.新值
      });
    }
    return {
      变更: 变更,
      错误: 错误
    };
  }

  function 显示(v) {
    if (v === void 0) return '未返回';
    if (v === null) return '无';
    if (v === true) return '是';
    if (v === false) return '否';
    if (Array.isArray(v)) {
      var 项 = [];
      for (var i = 0; i < v.length; i++) 项.push(显示(v[i]));
      return v.length + ' 项' + (项.length ? '（' + 项.join('、') + '）' : '');
    }
    if (typeof v === 'object') {
      try {
        return JSON.stringify(v);
      } catch (e) {
        return 文(v);
      }
    }
    var s = 文(v);
    return s === '' ? '空' : s;
  }

  function 附记HTML(文字) {
    return `<div style='color:var(--tx-3,#999);font-size:11px;margin-top:6px'>制卡助手：${转义(文字)}</div>`;
  }

  function 结果说明(结果, 总数) {
    if (!结果 || typeof 结果 !== 'object') return '实际修改结果未确认';
    var 已改 = 0;
    if (typeof 结果.已写 === 'number' && isFinite(结果.已写)) 已改 = Math.max(0, Math.floor(结果.已写));
    else if (Array.isArray(结果.已写)) 已改 = 结果.已写.length;
    else if (结果.已写 === true && 结果.成功 !== false) 已改 = 总数;
    else if (结果.成功 === true && !有.call(结果, '已写')) 已改 = 总数;
    if (已改 > 总数) 已改 = 总数;
    var 失败 = 0;
    if (Array.isArray(结果.错误)) 失败 = 结果.错误.length;
    else if (结果.错误) 失败 = Math.max(0, 总数 - 已改);
    if (结果.成功 === false && 失败 === 0 && 已改 < 总数) 失败 = 总数 - 已改;
    if (已改 === 0) return 失败 ? '未实际修改；' + 失败 + ' 个失败' : '未实际修改';
    return '实际修改 ' + 已改 + ' 个字段' + (失败 ? '；' + 失败 + ' 个失败' : '');
  }
  async function 完成(q, 体, r) {
    var 出 = r && typeof r === 'object' ? r : {
      文本: 文(r)
    };
    var 上下文 = 上下文表 && 体 ? 上下文表.get(体) : null;
    if (上下文表 && 体) 上下文表.delete(体);
    if (!上下文) return 出;
    var 原文 = 文(出.文本);
    var 位 = 原文.lastIndexOf(标记);
    if (位 < 0) return 出;
    var 自然 = 原文.slice(0, 位);
    出.文本 = 自然;
    var json = 取JSON块(原文.slice(位 + 标记.length));
    if (!json) {
      出.附记 = 附记HTML('未实际修改：编辑块无法解析');
      return 出;
    }
    var 清单;
    try {
      清单 = JSON.parse(json);
    } catch (e) {
      出.附记 = 附记HTML('未实际修改：编辑块无法解析');
      return 出;
    }
    var 检查 = 验证变更(清单, 上下文, 上下文.作者原话 || q);
    if (检查.错误.length) {
      出.附记 = 附记HTML('未实际修改：' + 检查.错误.length + ' 项未通过核验');
      return 出;
    }
    if (!检查.变更.length) {
      出.附记 = 附记HTML('未实际修改：没有可应用变更');
      return 出;
    }
    var 模块 = window.制卡助手编辑;
    if (!模块 || typeof 模块.应用 !== 'function') {
      出.附记 = 附记HTML('未实际修改：编辑功能不可用');
      return 出;
    }
    var 结果;
    try {
      结果 = await 模块.应用({
        确认: true,
        快照: 上下文.快照,
        变更: 检查.变更,
        作者原话: 上下文.作者原话 || 文(q)
      });
    } catch (e) {
      出.附记 = 附记HTML('未实际修改：应用未成功');
      return 出;
    }
    出.附记 = 附记HTML(结果说明(结果, 检查.变更.length));
    return 出;
  }
  window.制卡助手精简 = {
    提问: 提问,
    完成: 完成,
    附记: 附记HTML
  };
})();
