/* ============================================================
   store.js  ·  与本地服务的连接 / 撤销栈 / 保存状态
   服务在时：改动直接落到 vault 的 .md 文件
   服务不在时（直接双击 index.html）：纯内存，只读提示
   ============================================================ */

var STORE = {
  live: false,
  status: 'offline',
  project: '',
  vault: '',
  msg: '',
  undo: [],
  pending: {},
  timers: {}
};

function storeChanged() { if (typeof renderStatus === 'function') renderStatus(); }

STORE.boot = function () {
  if (location.protocol === 'file:') { STORE.status = 'offline'; return Promise.resolve(); }
  return fetch('/api/state', { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (d) {
      if (!d.ok) throw new Error(d.error || '未知错误');
      CARD.entries = d.entries;
      Object.keys(RUNTIME).forEach(function (k) { delete RUNTIME[k]; });
      Object.assign(RUNTIME, d.runtime || {});
      if (d.runtime && d.runtime.turn) CARD.turn = d.runtime.turn;
      if (d.params) {
        Object.keys(d.params).forEach(function (k) { if (k in CONFIG) CONFIG[k] = d.params[k]; });
        rebuildTiers();
      }
      CTX.turn = CARD.turn;
      STORE.live = true; STORE.status = 'saved';
      if ((STORE.project !== d.project || STORE.vault !== d.vault) && typeof 媒体库重置工程 === 'function') 媒体库重置工程();
      STORE.project = d.project; STORE.vault = d.vault;
      STORE.创建配置 = d.创建配置 || null;
      /* 版本号也存下来（唯一来源是 package.json，服务器从那儿读）。 */
      STORE.版本 = d.版本 || '';
      if (typeof 填版本 === 'function') 填版本(d);
      if (d.entries.length && !byShort(STATE.selected)) STATE.selected = d.entries[0].short;
    })
    .catch(function (e) {
      STORE.live = false; STORE.status = 'offline'; STORE.msg = String(e.message || e);
    });
};

// 套装可能一次写变量、正则和页面效果。撤销须等本页已经发出的写入落盘。
var 套装相关保存 = new Set();
STORE.post = function (path, body) {
  if (!STORE.live) return Promise.resolve({ ok: true, local: true });
  STORE.保存请求数 = (STORE.保存请求数 || 0) + 1;
  STORE.status = 'saving'; storeChanged();
  /* ============================================================
     **超时**（2026-10-27 · 作者：「保存 1 是不是有问题，怎么一直显示保存中」）
     ------------------------------------------------------------
     原来这里没有超时：服务端要是卡住（备份整份工程时最容易）、
     或者请求被中间层吞了，这个 Promise **永远不 settle** ——
     顶栏就一直「保存中…」，作者没法判断到底存进去了没有。
     这比报错更糟：报错他知道要重试，一直转他只能猜。

     15 秒是「备份一个中等工程 + 写几个文件」的量级。
     超时后走 catch → 状态变「保存出错」+ 说明，作者能重试。
     `AbortController` 不存在时（老环境）就不加超时，行为退回原样。
     ============================================================ */
  var 控 = (typeof AbortController === 'function') ? new AbortController() : null;
  var 秒表 = 控 ? setTimeout(function () { try { 控.abort() } catch (e) {} }, 15000) : null;
  var 收摊 = function () { if (秒表) { clearTimeout(秒表); 秒表 = null } };
  var 请求 = fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: 控 ? 控.signal : undefined
  })
    .then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) {
          var 请求错 = new Error((d && d.error) || 'HTTP ' + r.status);
          if (d && typeof d.code === 'string') 请求错.code = d.code;
          throw 请求错;
        }
        return d;
      });
    })
    .then(function (d) {
      收摊();
      if (!d.ok) {
        var 业务错 = new Error(d.error || '服务返回失败');
        if (typeof d.code === 'string') 业务错.code = d.code;
        throw 业务错;
      }
      STORE.status = 'saved'; STORE.msg = ''; storeChanged();
      return d;
    })
    .catch(function (e) {
      收摊();
      var 是超时 = (e && (e.name === 'AbortError' || /abort/i.test(String(e.message || ''))));
      STORE.status = 'error';
      STORE.msg = 是超时
        ? '等了 15 秒服务端还没回 —— 多半是它正忙（备份整份工程最慢）或已经挂了。先看服务端窗口有没有报错，再点一次。'
        : String(e.message || e);
      storeChanged();
      throw e;
    }).finally(function () { STORE.保存请求数--; 套装相关保存.delete(请求); });
  if (path === '/api/apps' || path === '/api/regex' || path === '/api/variables') 套装相关保存.add(请求);
  return 请求;
};

/* ---------- 撤销栈 ---------- */
STORE.push = function (op) { STORE.undo.push(op); if (STORE.undo.length > 60) STORE.undo.shift(); };
STORE.canUndo = function () { return STORE.undo.length > 0; };

STORE.undoLast = function () {
  var op = STORE.undo.pop();
  最后输入撤销项 = null;
  if (!op) return false;
  if (op.kind === 'update') {
    var e = byShort(op.short);
    if (e) Object.keys(op.before).forEach(function (k) { e[k] = op.before[k]; });
    STORE.save(op.short, op.before);
    return true;
  }
  if (op.kind === 'create') {
    for (var i = 0; i < CARD.entries.length; i++) {
      if (CARD.entries[i].short === op.short) { CARD.entries.splice(i, 1); break; }
    }
    if (STATE.selected === op.short) STATE.selected = CARD.entries.length ? CARD.entries[0].short : '';
    STORE.post('/api/delete', { short: op.short });
    return true;
  }
  if (op.kind === 'delete') {
    CARD.entries.push(op.entry);
    STATE.selected = op.entry.short;
    STORE.post('/api/restore', { entry: op.entry });
    return true;
  }
  /* ============================================================
     **批量：一次改几十上百条，撤销要能一下全退回去。**
     ------------------------------------------------------------
     设定库页那个「全部关掉」就是这种。

     **不能靠推 N 条普通 update**：
       · 撤销栈只留 60 条（`if (length > 60) shift()`）——
         200 条的话前面的直接被丢掉，退不回去；
       · 而且得按 200 次撤销才退得干净。

     所以记成**一条**：把每条的 before 一起收着，一次全还原。
     ============================================================ */
  /* ============================================================
     **正则：整份换回去。**
     ------------------------------------------------------------
     用户报的：「点了其他的，撤销怎么是灰色的。」
     原因是撤销栈**只记设定条目**，改正则从来不进去。

     「套样式」那一下会同时换掉查找、替换、规则名 —— 按错了没法回头，
     所以那些动作用 `正则改动前()` 记一份快照，这里负责退回来。

     传 force 是因为撤销可能就是**退回到空**（比如退掉最后一条新建的规则），
     那不叫误清空。
     ============================================================ */
  if (op.kind === 'regex') {
    REGEX_RULES = op.before || [];
    if (typeof STORE.saveRegex === 'function') STORE.saveRegex(true);
    return true;
  }
  if (op.kind === 'batch') {
    (op.items || []).forEach(function (it) {
      const e = byShort(it.short);
      if (e) Object.keys(it.before).forEach(function (k) { e[k] = it.before[k] });
      STORE.save(it.short, it.before);
    });
    return true;
  }
  return false;
  return false;
};

/* ---------- 保存 ---------- */
var 最后输入撤销项 = null;
STORE.save = function (short, patch) {
  // 新提交的同名字段覆盖队列里的旧值，其他字段仍按原计划保存。
  var 待存 = STORE.pending[short];
  if (待存) {
    Object.keys(patch).forEach(function (键) { delete 待存[键]; });
    if (!Object.keys(待存).length) {
      clearTimeout(STORE.timers[short]);
      delete STORE.timers[short];
      delete STORE.pending[short];
    }
  }
  return STORE.post('/api/update', { short: short, patch: patch });
};

STORE.touch = function (short, patch) {
  var 条 = byShort(short), 项 = 最后输入撤销项;
  if (!STORE.pending[short] || !项 || 项.short !== short || STORE.undo[STORE.undo.length - 1] !== 项) {
    项 = { kind: 'update', short: short, before: {} };
    STORE.push(项);
    最后输入撤销项 = 项;
  }
  Object.keys(patch).forEach(function (键) {
    if (Object.prototype.hasOwnProperty.call(项.before, 键)) return;
    项.before[键] = 条 && 条[键] !== undefined ? JSON.parse(JSON.stringify(条[键])) : null;
  });
  STORE.pending[short] = Object.assign(STORE.pending[short] || {}, patch);
  if (STORE.timers[short]) clearTimeout(STORE.timers[short]);
  STORE.timers[short] = setTimeout(function () { STORE.flushOne(short); }, 700);
};

STORE.flushOne = function (short) {
  var p = STORE.pending[short];
  delete STORE.pending[short];
  if (STORE.timers[short]) { clearTimeout(STORE.timers[short]); delete STORE.timers[short]; }
  if (p) STORE.save(short, p);
};

STORE.flushAll = function () { Object.keys(STORE.pending).forEach(STORE.flushOne); };

/* ============================================================
   **关页面 / 切后台：把还没发出去的那一批一次性发掉**
   ------------------------------------------------------------
   作者问的：「如果我半路退出，前端的数据都有保存吗？」
   原来**不敢答"都有"**：保存是 700ms 防抖，走的是 `fetch` ——
   而 `fetch` 在页面卸载时**会被浏览器取消**。也就是说：
   改完最后一下、0.7 秒内关掉窗口，那一下**就没了**，而且不报错。

   `navigator.sendBeacon` 就是为这个场景做的：请求交给浏览器，
   页面关了它照样发完。所以这里用 beacon 送最后一批，
   送不出去（队列满 / 老环境）才退回 fetch（可能丢，但比不发强）。

   挂两个事件，不是一个：
     · `pagehide` —— 关标签 / 关应用，比 `beforeunload` 可靠（后者在 SPA 里常不触发）
     · `visibilitychange` 到 `hidden` —— 切到后台、切标签、手机切应用。
       这一条比 `pagehide` 更早，也更常发生：作者做完一段就去聊别的了，
       那时候就该落盘，而不是等关窗口。
   ============================================================ */
STORE.beaconAll = function () {
  var 键 = Object.keys(STORE.pending);
  if (!键.length) return 0;
  var 能beacon = (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
    && typeof Blob === 'function');
  var 发走 = 0;
  键.forEach(function (short) {
    var p = STORE.pending[short];
    delete STORE.pending[short];
    if (STORE.timers[short]) { clearTimeout(STORE.timers[short]); delete STORE.timers[short] }
    if (!p) return;
    if (能beacon) {
      try {
        if (navigator.sendBeacon('/api/update', new Blob([JSON.stringify({ short: short, patch: p })], { type: 'application/json' }))) {
          发走++; return;
        }
      } catch (e) { /* 退回下面那条 */ }
    }
    try { STORE.post('/api/update', { short: short, patch: p }) } catch (e) {}
  });
  /* **卡本体也要补一发，但必须是“当前工程/仓 + 已知原文修订”的 CAS。**
     ------------------------------------------------------------
     旧页面或旧修订不能无条件写另一个工程，也不能回盖本批：
       · 只发本页仍 live、且 STORE.卡修订 明确属于当前 project/vault 的整卡；
       · 修订已随 GET /api/card 成功读回（card.json 不存在时是空串，也算已知）；
       · 未读回 / 读失败 / 工程已切换 → 跳过整卡 beacon，但上面的 pending 更新照发。
     `saveCard()` 走即时 fetch，页面卸载时同样会被取消；这张卡只有在
     “读回的修订 + 当前 CARDINFO”对得上时才补发，避免旧页面把新卡盖掉。 */
  try {
    var 可发卡 = 能beacon && STORE.live && typeof CARDINFO !== 'undefined' && CARDINFO &&
      typeof STORE.project === 'string' && STORE.project &&
      typeof STORE.vault === 'string' && STORE.vault &&
      STORE.卡修订已知 === true &&
      typeof STORE.卡修订 === 'string' &&
      STORE.卡修订工程 === STORE.project &&
      STORE.卡修订仓 === STORE.vault;
    if (可发卡) {
      navigator.sendBeacon('/api/card', new Blob([JSON.stringify({
        card: CARDINFO,
        expectedProject: STORE.project,
        expectedVault: STORE.vault,
        expectedRevision: STORE.卡修订
      })], { type: 'application/json' }));
    }
  } catch (e) {}
  return 发走;
};

try {
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', function () {
      prefsFlush(prefsKey());
      try { STORE.beaconAll() } catch (e) {}
    });
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        try { if (document.visibilityState === 'hidden') STORE.beaconAll() } catch (e) {}
      });
    }
  }
} catch (e) {}

/* ---------- 增删 ---------- */
/* 第三个参数是**要写进去的内容**。
   以前只收 (board, sub)，调用方传的对象被静默丢掉 ——
   结果建出来的是空的「新条目」。
   和 /api/create 那个 bug 是同一个，我修了服务端忘了修这儿。 */
/* ============================================================
   **第四个参数：不记撤销。**
   ------------------------------------------------------------
   「输出格式规定」那一条是**派生**出来的 —— 它的正文由正则规则拼成。
   作者改的是正则，那一条只是跟着变。

   一开始没管这个，于是「套样式」按一次会在撤销栈里留**两格**：
   一格是正则、一格是那条派生条目。点一次撤销先删条目、
   正则纹丝不动 —— 作者看到的是「撤销没退回去，反而少了一条设定」。

   所以派生出来的不占撤销格：退就退源头（正则）。
   ============================================================ */
STORE.create = function (board, sub, extra, 不记撤销, 稳定键, 留在父页) {
  var 原工程 = STORE.project, 原库 = STORE.vault, 原卡 = CARD;
  稳定键 = typeof 稳定键 === 'string' && 稳定键.trim() ? 稳定键.trim() : null;
  var 复用 = false;
  extra = extra || {};
  var localShort = function () {
    var prefix = { entity: 'I', event: 'E', concept: 'C' }[board] || 'X';
    var max = 0;
    CARD.entries.forEach(function (e) {
      if (e.board === board) max = Math.max(max, parseInt(String(e.short).replace(/[^0-9]/g, ''), 10) || 0);
    });
    return prefix + (max + 1);
  };
  var seedEntry = Object.assign({
    short: localShort(), id: 'local-' + Date.now(), board: board, sub: sub,
    title: '新条目', importance: 4, visibility: 'public', status: null,
    aliases: [], digest: '', body: '', flags: ['keyword', 'public'], ovr: {},
    scene_anchor: { locations: [], carriers: [] }, links: [], vars: []
  }, extra);
  var go = STORE.live
    /* 把 extra 一起送过去 —— 不然服务端只能用默认值（"未命名"、空正文） */
    ? STORE.post('/api/create', Object.assign(
        { board: board, sub: sub, title: '新条目', importance: 4 },
        extra,
        { project: 原工程, vault: 原库 },
        稳定键 ? { stableKey: 稳定键 } : {}
      ))
        .then(function (d) {
          if (!d || d.ok !== true || !d.entry ||
              d.project !== 原工程 || d.vault !== 原库 ||
              (稳定键 && d.runtimeCard !== true)) {
            throw new Error('素材新建回执与当前工程/仓不符；结果未写入当前列表，请在原工程核对');
          }
          复用 = d.reused === true;
          var e = d.entry; e.ovr = e.ovr || {}; e.flags = e.flags || []; return e;
        })
    : Promise.resolve(seedEntry);
  return go.then(function (e) {
    if (STORE.project !== 原工程 || STORE.vault !== 原库 || CARD !== 原卡) {
      throw new Error('工程已切换；本次创建结果未写入当前工程，请在原工程核对');
    }
    var 已有 = false;
    for (var i = 0; i < CARD.entries.length; i++) {
      if (CARD.entries[i].id === e.id || CARD.entries[i].short === e.short) { 已有 = true; break; }
    }
    if (!已有) CARD.entries.push(e);
    if (!不记撤销 && !复用 && !已有) STORE.push({ kind: 'create', short: e.short });
    if (!留在父页) {
      STATE.selected = e.short;
      render();
    }
    return e;
  });
};

STORE.remove = function (short) {
  var idx = -1;
  for (var i = 0; i < CARD.entries.length; i++) if (CARD.entries[i].short === short) { idx = i; break; }
  if (idx < 0) return;
  var snapshot = JSON.parse(JSON.stringify(CARD.entries[idx]));
  CARD.entries.splice(idx, 1);
  STORE.push({ kind: 'delete', entry: snapshot });
  STORE.post('/api/delete', { short: short });
  STATE.selected = CARD.entries.length ? CARD.entries[0].short : '';
  render();
};

STORE.saveParams = function () {
  if (!STORE.live) return Promise.resolve({ ok: true, local: true });
  var p = {};
  Object.keys(CONFIG).forEach(function (k) { p[k] = CONFIG[k]; });
  return STORE.post('/api/params', { params: p });
};

STORE.raw = function (short) {
  if (!STORE.live) return Promise.resolve('未连接本地服务');
  return fetch('/api/raw?short=' + encodeURIComponent(short))
    .then(function (r) { return r.json(); })
    .then(function (d) { return d.ok ? d.markdown : ('读不到：' + d.error); });
};

/* ============================================================
   偏好持久化
   ------------------------------------------------------------
   以前只有外观（主题/皮肤）存了 localStorage，其余全丢：
   选中的条目、当前页、简单/详细、只看模板、讲解开关、
   关系图的拖动位置 / 缩放 / 板块折叠 —— 关一次页面全回到默认。

   **存的是"怎么看"，不是"卡是什么"** —— 所以走 localStorage，
   不写进卡。换台机器打开同一条目，看到的还是默认布局，这是对的。
   ============================================================ */
var PREF_KEY = 'eleckoi.prefs.project.v2:';
function prefsKey() {
  var project = typeof STORE.project === 'string' ? STORE.project.trim() : '';
  return project ? PREF_KEY + encodeURIComponent(project.replace(/\\/g, '/')) : null;
}

/* 要存的字段：STATE 里挑几个，GRAPH 里挑几个 */
/* 「展开说明」不持久化（用户 2026-10-18：默认要关掉）—— 每次打开页面都从收起开始 */
var PREF_STATE = ['selected', 'mode', '制作步骤', 'ui', 'onlyCode', '预算告诫'];
var PREF_GRAPH = ['pos', 'view', 'mod', 'sub', 'fold', 'showCode', 'showVars'];
var prefsLoadedKey = null;

function prefsSnapshot() {
  var o = { s: {}, g: {} };
  try {
    PREF_STATE.forEach(function (k) { if (typeof STATE !== 'undefined') o.s[k] = STATE[k] });
    if (typeof 设定就地编辑 !== 'undefined' && 设定就地编辑.活动()) {
      o.s.selected = 设定就地编辑.原选择();
    }
    PREF_GRAPH.forEach(function (k) { if (typeof GRAPH !== 'undefined') o.g[k] = GRAPH[k] });
    if (typeof STORY !== 'undefined' && STORY.视图) {
      var box = document.getElementById('st-canvas');
      var visible = box && box.__当前视图 === STORY.视图 && box.clientWidth && box.clientHeight;
      o.storyView = { k: STORY.视图.k, x: visible ? box.scrollLeft : STORY.视图.x, y: visible ? box.scrollTop : STORY.视图.y };
    }
  } catch (e) {}
  return o;
}

var prefsTimer = null;
var prefsTimerKey = null;
function prefsFlush(key) {
  if (!key || key !== prefsLoadedKey || key !== prefsKey()) return;
  try { localStorage.setItem(key, JSON.stringify(prefsSnapshot())) } catch (e) {}
}
function prefsSave() {
  /* 合并写入 —— 拖动关系图时每帧都存会卡 */
  var key = prefsKey();
  if (!key) return;
  if (prefsTimer && prefsTimerKey === key) return;
  if (prefsTimer) clearTimeout(prefsTimer);
  prefsTimerKey = key;
  prefsTimer = setTimeout(function () {
    prefsTimer = null;
    prefsTimerKey = null;
    prefsFlush(key);
  }, 400);
}

function prefsLoad() {
  var key = prefsKey();
  if (!key) return;
  prefsLoadedKey = key;
  if (typeof STORY !== 'undefined') STORY.视图 = { k: 1, x: 0, y: 0 };
  var raw = null;
  try { raw = localStorage.getItem(key) } catch (e) {}
  if (!raw) return;
  var o = null;
  try { o = JSON.parse(raw) } catch (e) { return }
  try {
    var view = o.storyView;
    if (typeof STORY !== 'undefined' && view && Number.isFinite(view.k) && Number.isFinite(view.x) && Number.isFinite(view.y)) {
      STORY.视图 = { k: Math.max(0.4, Math.min(2, view.k)), x: Math.max(0, view.x), y: Math.max(0, view.y) };
    }
    if (o.s) PREF_STATE.forEach(function (k) {
      if (o.s[k] === undefined || o.s[k] === null) return;
      if (k === 'mode' && (typeof 制作流程 === 'undefined' || !制作流程.归属(o.s[k]))) return;
      if (k === '制作步骤' && (typeof 制作流程 === 'undefined' || !制作流程.步骤().some(function (项) { return 项.id === o.s[k]; }))) return;
      /* 选中的条目可能已经被删了 —— 交给调用方兜底 */
      STATE[k] = k === 'mode' && typeof 制作工作台接线 !== 'undefined' ? 制作工作台接线.恢复编辑器(o.s[k]) : o.s[k];
    });
    if (o.g) PREF_GRAPH.forEach(function (k) {
      if (o.g[k] === undefined || o.g[k] === null) return;
      GRAPH[k] = o.g[k];
    });
  } catch (e) {}
}

/* 选中的条目如果已经不在卡里，退回到第一条 —— 不然界面会空着 */
function prefsFixSelection() {
  try {
    if (typeof CARD === 'undefined' || !CARD.entries || !CARD.entries.length) return;
    var ok = CARD.entries.some(function (e) { return e.short === STATE.selected });
    if (!ok) STATE.selected = CARD.entries[0].short;
  } catch (e) {}
}
