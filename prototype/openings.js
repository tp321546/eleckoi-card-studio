/* ============================================================
   openings.js · 开场白 / 初始对话
   ElecKoi 里它是一个 kind:'opening' 的设定库条目：
     openingMessages: [{ id, title, content, variableVersionId?, initialVariableStateJson }]
     defaultOpeningMessageId
   玩家开新对话时，从这里面挑一条作为开场。
   ============================================================ */

var OPENINGS = { defaultId: '', items: [] };

/* ============================================================
   开场白输入框的统一大小（偏好住在「工作台外观」页）
   ------------------------------------------------------------
   用户：「开场白里面，输入框的大小要有统一拉大拉小的设置。」
   后续口径：这是本机工作台外观，不是卡设定 —— 控件移到「外观」页，
   开场页只按这里选中的档位渲染，不把偏好写进卡/模板。

   原来每条的「开场正文」写死 rows=6，「初始变量」写死 rows=4 ——
   开场白一多就得逐个拖右下角，而且拖完不记得、刷新就没了。

   档位只存在 localStorage（**你看着舒服**的事，不是卡的数据）。
   表、读写值与按钮渲染都留在这里，外观页复用同一份实现。
   ============================================================ */
var OP_ROWS = [
  { id: 's',  label: '小',  body: 4,  vars: 3 },
  { id: 'm',  label: '中',  body: 6,  vars: 4 },
  { id: 'l',  label: '大',  body: 9,  vars: 6 },
  { id: 'xl', label: '很大', body: 13, vars: 8 }
];
var OP_SIZE = { id: 'm' };

/* 字段帮助：真 button + data-exp，可 Tab 聚焦、Enter/Space 或点按展开，
   并复用 app.js 的 Esc 收起与重绘后焦点恢复；不用只靠悬停的 span.q。 */
function opHelp(键, 文) {
  var t = String(文 == null ? '' : 文);
  if (!t) return '';
  var k = 't:openhelp:' + String(键 || t);
  var on = false;
  try { on = !!(typeof STATE !== 'undefined' && STATE && (STATE.explainAll || (STATE.explainOne && STATE.explainOne[k]))); } catch (e) { on = false; }
  var h = '<button type="button" class="qmark" data-exp="' + esc(k) + '" title="' + esc(t) + '" aria-label="说明"' +
    (on ? ' aria-expanded="true"' : ' aria-expanded="false"') + '>?</button>';
  if (on) h += '<div class="expbox" data-exp-box="' + esc(k) + '" tabindex="-1">' + esc(t) + '</div>';
  return h;
}

function opRows() {
  return OP_ROWS.filter(function (x) { return x.id === OP_SIZE.id })[0] || OP_ROWS[1];
}
/* 外观页复用同一份档位表与按钮 —— 不另写第二份。 */
function opSizeControlsHTML() {
  return OP_ROWS.map(function (z) {
    return '<button class="opsz' + (OP_SIZE.id === z.id ? ' on' : '') + '" data-op-size="' + z.id + '">' +
      z.label + '</button>';
  }).join('');
}
try {
  var _os = localStorage.getItem('eleckoi.opRows');
  if (_os && OP_ROWS.some(function (x) { return x.id === _os })) OP_SIZE.id = _os;
} catch (e) {}

/* 每次载入开场白都占一个序号。响应回来时序号若已变，说明这次结果
   是旧工程的旧响应，只能丢弃 —— 不许覆盖作者正在编辑的内容，
   也不许触发「已载入」回调。 */
var OP_OPENING_LOAD_SEQ = (typeof OP_OPENING_LOAD_SEQ === 'number' && isFinite(OP_OPENING_LOAD_SEQ)) ? OP_OPENING_LOAD_SEQ : 0;

/* 探测开场白里是否已有本地草稿。只读 WeakMap，不调用会创建草稿的 getter，
   供 load 在发请求前和落盘前挡住覆盖作者正在编辑的内容。 */
function opHasOpeningLocalDrafts(openings) {
  if (!openings || !Array.isArray(openings.items)) return false;
  for (var i = 0; i < openings.items.length; i++) {
    var o = openings.items[i];
    if (!o || (typeof o !== 'object' && typeof o !== 'function')) continue;
    if (typeof OP_VAR_DRAFT !== 'undefined' && OP_VAR_DRAFT &&
        typeof OP_VAR_DRAFT.get === 'function' && OP_VAR_DRAFT.get(o)) {
      return true;
    }
    if (typeof OP_NEW_VAR_DRAFT !== 'undefined' && OP_NEW_VAR_DRAFT &&
        typeof OP_NEW_VAR_DRAFT.get === 'function') {
      var d = OP_NEW_VAR_DRAFT.get(o);
      if (d) {
        if (d.open || d.saving || d.needsReload) return true;
        if (opDraftValueNonEmpty(d.title) ||
            opDraftValueNonEmpty(d.objectId) ||
            opDraftValueNonEmpty(d.defaultValue) ||
            opDraftValueNonEmpty(d.choices)) return true;
        if (typeof d.type !== 'undefined' && d.type !== null && d.type !== 'string') return true;
      }
    }
  }
  return false;
}

function opDraftValueNonEmpty(v) {
  if (v === void 0 || v === null || v === '') return false;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

STORE.loadOpenings = function () {
  var loadSeq = ++OP_OPENING_LOAD_SEQ;
  if (!STORE.live) return Promise.resolve({ ok: false, unavailable: true });
  var proj0 = STORE.project;
  var vault0 = STORE.vault;
  var open0 = OPENINGS;
  var sig0;
  try {
    sig0 = JSON.stringify({
      defaultId: open0 ? open0.defaultId : void 0,
      items: open0 ? open0.items : void 0,
      enabled: open0 ? open0.enabled : void 0
    });
  } catch (e) {
    return Promise.resolve({ ok: false, error: '当前开场内容无法读取' });
  }
  var saveState0 = (typeof opOpeningSaveState === 'function') ? opOpeningSaveState() : null;
  var saveSeq0 = (saveState0 && typeof saveState0.seq === 'number' && isFinite(saveState0.seq)) ? saveState0.seq : null;
  if (saveState0 && (saveState0.status === 'saving' || saveState0.status === 'pending' || saveState0.status === 'error')) {
    /* 有输入正在存 / 排队待存 / 上次存失败还没处理 —— 现在加载就会把它盖掉。 */
    return Promise.resolve({ ok: false, keptDraft: true });
  }
  if (opHasOpeningLocalDrafts(OPENINGS)) {
    /* 本地已有草稿 —— 不走网络，绝不覆盖作者正在编辑的内容。 */
    return Promise.resolve({ ok: false, keptDraft: true });
  }
  return fetch('/api/openings', { cache: 'no-store' })
    .then(function (r) {
      if (!r.ok) throw new Error('开场白读取失败（HTTP ' + r.status + '）');
      return r.json();
    })
    .then(function (d) {
      if (!d || d.ok !== true) throw new Error('开场白读取失败（返回无效）');
      if (d.project !== proj0 || d.vault !== vault0) {
        throw new Error('开场白读取的工程/设定库与当前不一致');
      }
      if (d.openings !== null &&
          (typeof d.openings !== 'object' || Array.isArray(d.openings) || !Array.isArray(d.openings.items))) {
        throw new Error('开场白数据格式不正确');
      }
      var saveState1 = (typeof opOpeningSaveState === 'function') ? opOpeningSaveState() : null;
      var saveSeq1 = (saveState1 && typeof saveState1.seq === 'number' && isFinite(saveState1.seq)) ? saveState1.seq : null;
      var sig1;
      try {
        sig1 = JSON.stringify({
          defaultId: OPENINGS ? OPENINGS.defaultId : void 0,
          items: OPENINGS ? OPENINGS.items : void 0,
          enabled: OPENINGS ? OPENINGS.enabled : void 0
        });
      } catch (e) {
        throw new Error('当前开场内容无法读取');
      }
      /* 落盘前复核：这期间只要换了工程/库、作者改过内容、或又有保存动作，
         这份响应就已经过期。丢弃，不回调、不标记、不动已有输入。 */
      if (loadSeq !== OP_OPENING_LOAD_SEQ ||
          STORE.project !== proj0 ||
          STORE.vault !== vault0 ||
          OPENINGS !== open0 ||
          (saveState1 && (saveState1.status === 'saving' || saveState1.status === 'pending' || saveState1.status === 'error')) ||
          (saveSeq0 !== null && saveSeq1 !== saveSeq0) ||
          opHasOpeningLocalDrafts(OPENINGS) ||
          sig1 !== sig0) {
        return { ok: false, stale: true, keptDraft: true };
      }
      /* 合法：null 表示这张卡确实没有开场白 —— 建一份全新的空结构，
         不能沿用旧工程内存里的 OPENINGS。 */
      OPENINGS = (d.openings === null) ? { defaultId: '', items: [] } : d.openings;
      /* ============================================================
         **空了就补一条空白占位 —— 但绝不写回服务端。**
         ------------------------------------------------------------
         原来是这样：

           if (!OPENINGS.items.length) {
             OPENINGS.items = [newOpening('正午的苍梧城')]
             STORE.saveOpenings()          // ← 立刻存回去
           }

         **标题写死了另一张卡的名字**，而且马上存回服务端。于是：
         用户点「清空」→ 服务端把开场白清成空 → 前端一加载 →
         自动建一条「正午的苍梧城」→ 存盘 → **清空等于没清**。
         （用户报的「开场白里那张默认卡没清除」就是这个。）

         现在：内存里补一条**空白的**，让页面不是光秃秃的；
         存的时候由 saveOpenings 把完全空白的滤掉。
         ============================================================ */
      if (!OPENINGS.items.length) OPENINGS.items = [newOpening('')];
      if (!OPENINGS.defaultId && OPENINGS.items.length) OPENINGS.defaultId = OPENINGS.items[0].id;
      /* ============================================================
         **「载入完了」要有人知道**（2026-10-26 · B52-2）
         ------------------------------------------------------------
         战斗模组页的「试打阵容」要判「这张卡到底有没有开场白」。
         以前只能看 items 空不空 —— 可 items 空既可能是「真没有」，
         也可能是「这份数据还没拉回来」。分不开就会误报：
         作者先看到一句黄警告，数据回来后又消失，他以后就不信警告了。

         所以这里明确留一个标记（`已载入`），那边按三态判：
         未知 → 不提示；确认没有 → 才提示。
         标记打在**替换后的那份对象**上，跟着 OPENINGS 走，不会被写盘带走
         （`saveOpenings` 只发 defaultId/items/enabled 三个键）。
         ============================================================ */
      OPENINGS.已载入 = true;
      /* 作者可能正停在战斗模组页 —— 让它按真数据重画一次，
         否则他得手动切页才会看到「有开场白 / 确实没有」。 */
      try {
        var _P = (typeof 战斗模组页 !== 'undefined') ? 战斗模组页
          : ((typeof window !== 'undefined') ? window.战斗模组页 : null);
        if (_P && typeof _P.开场白载入后 === 'function') _P.开场白载入后();
      } catch (e) {}
      return { ok: true };
    })
    .catch(function (e) {
      var msg = (e && e.message) ? e.message : String(e);
      return { ok: false, error: msg };
    });
};

/* ============================================================
   开场白保存的状态与串行队列（只做底层 + 状态，不渲染 UI）
   ------------------------------------------------------------
   · 每次保存都抓「调用那一刻」的 OPENINGS 引用 / 工程 / 库，
     真正发请求前再核一次；对不上就放弃，绝不写进新工程。
   · 请求一条接一条走 TAIL，不合并、不跳过。
   · 状态只归「同一 OPENINGS、同一工程、同一 seq」的结果，
     晚到的旧结果不会覆盖新的保存中 / 已保存 / 失败。
   · 失败不回滚本地输入，作者可继续用原有 UI 重试。
   ============================================================ */
var OP_OPENING_SAVE_STATES = new WeakMap();
var OP_OPENING_SAVE_TAIL = Promise.resolve();

function opOpeningSaveState() {
  var 记 = OP_OPENING_SAVE_STATES.get(OPENINGS);
  if (!记 || 记.project !== STORE.project || 记.vault !== STORE.vault) {
    记 = { seq: 0, status: 'idle', message: '', project: STORE.project, vault: STORE.vault };
    OP_OPENING_SAVE_STATES.set(OPENINGS, 记);
  }
  return 记;
}

/* 普通输入触发的延迟保存。同一目标连续输入合并成一次；换目标时
   丢弃旧等待，避免把这份输入写到新工程里。返回 void，不是事务 Promise。 */
var OP_OPENING_SAVE_PENDING = null;

STORE.scheduleOpeningsSave = function () {
  var 本 = OPENINGS;
  var 工程 = STORE.project;
  var 库 = STORE.vault;
  var 旧 = OP_OPENING_SAVE_PENDING;
  var firstAt;
  if (旧 && 旧.openings === 本 && 旧.project === 工程 && 旧.vault === 库) {
    firstAt = 旧.firstAt;
    if (旧.timer) clearTimeout(旧.timer);
  } else {
    if (旧 && 旧.timer) clearTimeout(旧.timer);
    firstAt = Date.now();
  }

  /* 作废较早的保存状态回报，当前状态改为待保存。 */
  var 记 = opOpeningSaveState();
  记.seq++;
  记.status = 'pending';
  记.message = '待保存…';
  if (typeof opRefreshOpeningSaveStatus === 'function') opRefreshOpeningSaveStatus();

  var record = {
    openings: 本,
    project: 工程,
    vault: 库,
    firstAt: firstAt,
    timer: null
  };
  var 延迟 = Math.max(0, Math.min(400, 2000 - (Date.now() - firstAt)));
  record.timer = setTimeout(function () {
    if (OP_OPENING_SAVE_PENDING !== record) return;
    OP_OPENING_SAVE_PENDING = null;
    if (OPENINGS !== 本 || STORE.project !== 工程 || STORE.vault !== 库) return;
    STORE.saveOpenings().catch(function () {});
  }, 延迟);
  OP_OPENING_SAVE_PENDING = record;
};

/* 一条开场是否带着作者明确写下的配置。
   纯占位（标题/正文/变量/队伍全空）才过滤；只填了初始变量也必须保留，
   否则「先配变量、后写正文」的作者会看到配置被静默丢掉。
   服务端只做结构校验，不做这条业务过滤 —— 过滤只在这里。 */
function opOpeningHasExplicitConfig(o) {
  if (!o || typeof o !== 'object') return false;
  if (String(o.title || '').trim()) return true;
  if (String(o.content || '').trim()) return true;
  /* 只选启动事件也算明确配置，不能被空白占位过滤静默丢掉。 */
  if (String(o.开场事件 || '').trim()) return true;
  if (o.pokemon && typeof o.pokemon === 'object' && Object.keys(o.pokemon).length) return true;
  if (o.vars && typeof o.vars === 'object' && !Array.isArray(o.vars) && Object.keys(o.vars).length) return true;
  var p = o.party;
  if (p && typeof p === 'object' && !Array.isArray(p)) {
    if (String(p.player?.entryId || '').trim()) return true;
    if (Array.isArray(p.companions) && p.companions.length) return true;
    if (p.player && p.player.overrides && typeof p.player.overrides === 'object' &&
      !Array.isArray(p.player.overrides) && Object.keys(p.player.overrides).length) return true;
  }
  return false;
}

STORE.saveOpenings = function () {
  /* 立即保存要覆盖等待中的普通输入，清掉挂起的延迟保存。 */
  if (OP_OPENING_SAVE_PENDING) {
    if (OP_OPENING_SAVE_PENDING.timer) clearTimeout(OP_OPENING_SAVE_PENDING.timer);
    OP_OPENING_SAVE_PENDING = null;
  }
  var 本 = OPENINGS;               /* 本次保存锚定的开场白对象 */
  var 工程 = STORE.project;        /* 本次保存锚定的工程 */
  var 库 = STORE.vault;            /* 本次保存锚定的库 */
  var 记 = opOpeningSaveState();
  var seq = ++记.seq;

  /* ============================================================
     纯占位不写进卡里；作者填过的配置一律保留。
     ------------------------------------------------------------
     完全空白的那条是「这一页空着不好看」才加的占位。存下去的话，
     用户点「清空」之后会立刻又冒出一条空开场白 —— 看着就像清空没生效。

     判据不是「有没有正文」，而是「有没有作者明确写下的配置」：
     标题 / 正文 / 初始变量覆盖 / 队伍配置，任一有内容就保留。
     先填初始变量、还没写正文的作者，配置不能被静默丢掉；
     正文缺失只在页面上提示、到交付才拦。
     ============================================================ */
  var 发;
  try {
    var 真的 = (本.items || []).filter(opOpeningHasExplicitConfig);
    发 = { defaultId: 本.defaultId || '', items: 真的 };
    /* 停用标志跟着一起发。服务端是整份覆盖，不带它就会把已有
       `enabled: false` 洗掉 —— 作者关掉的开场白会自己又开回来。 */
    if (typeof 本.enabled === 'boolean') 发.enabled = 本.enabled;
    if (!真的.length) 发.defaultId = '';
    else if (!真的.some(function (o) { return o.id === 发.defaultId })) 发.defaultId = 真的[0].id;
    /* 快照：构造后作者再改 item 也不会混进这次请求，
       也避免把结构化克隆不了的值带给 STORE.post。 */
    发 = JSON.parse(JSON.stringify(发));
  } catch (e) {
    /* 构造失败不写任何东西，本地输入原样保留。以 rejected 返回，
       并自己挂一个 catch，防止 fire-and-forget 时冒出未处理拒绝。 */
    记.status = 'error';
    记.message = '保存失败：' + ((e && e.message) ? e.message : String(e));
    if (typeof opRefreshOpeningSaveStatus === 'function') opRefreshOpeningSaveStatus();
    var 坏 = Promise.reject(e);
    坏.catch(function () {});
    return 坏;
  }

  记.status = 'saving';
  记.message = '保存中…';
  if (typeof opRefreshOpeningSaveStatus === 'function') opRefreshOpeningSaveStatus();

  var 快照 = 发;
  var p = OP_OPENING_SAVE_TAIL.then(function () {
    /* 排队期间工程被关掉、切换或重新载入开场白，都不能把这份快照写出去。 */
    if (!STORE.live) throw new Error('工程未打开或已关闭，未保存开场白');
    if (STORE.project !== 工程 || STORE.vault !== 库) throw new Error('工程已切换，已放弃这次开场白保存');
    if (OPENINGS !== 本) throw new Error('开场白已重新载入，已放弃这次保存');
    return STORE.post('/api/openings', { openings: 快照, expectedProject: 工程, expectedVault: 库 });
  }).then(function (res) {
    /* 只有服务端明确 ok 且不是本地兜底，才算真存上。 */
    if (!res || res.ok !== true || res.local) {
      throw new Error((res && res.message) ? res.message : '服务端未确认保存开场白');
    }
    if (OPENINGS === 本 && STORE.project === 工程 && STORE.vault === 库 && 记.seq === seq) {
      记.status = 'saved';
      记.message = '已保存';
      if (typeof opRefreshOpeningSaveStatus === 'function') opRefreshOpeningSaveStatus();
    }
    return res;
  }).catch(function (err) {
    if (OPENINGS === 本 && STORE.project === 工程 && STORE.vault === 库 && 记.seq === seq) {
      记.status = 'error';
      记.message = (err && err.message) ? err.message : String(err);
      if (typeof opRefreshOpeningSaveStatus === 'function') opRefreshOpeningSaveStatus();
    }
    throw err;
  });

  /* 队列只认「这条结束」，失败也放行下一次；同时吞掉队尾的拒绝，
     避免调用方 fire-and-forget 时产生未处理拒绝。返回的仍是 p，
     失败照旧抛给 applyOpeningVarsDraft 原有的 catch。 */
  OP_OPENING_SAVE_TAIL = p.catch(function () {});
  return p;
};

/* ============================================================
   开场白保存状态的显示与重试（页面顶部一条，不重建整页）
   ------------------------------------------------------------
   状态本身只归 opOpeningSaveState()；这里只把状态投影成一行字。
   失败时本地输入仍在，所以只提示「未保存」，不把页面清掉。
   ============================================================ */
function opOpeningSaveStatusHTML() {
  var state = opOpeningSaveState();
  if (state.status === 'idle') return '';
  var html;
  if (state.status === 'saving') html = '保存中…';
  else if (state.status === 'pending') html = '待保存…';
  else if (state.status === 'saved') html = '已保存';
  else if (state.status === 'error') {
    html = '<span>未保存，输入仍保留在当前页面。' + esc(state.message) + '</span>' +
      '<button type="button" data-op-opening-save-retry>重试保存</button>';
  } else {
    html = '';
  }
  return '<span role="status" aria-live="polite">' + html + '</span>';
}

/* 交付前的开场白阻断提示。共享纯函数：只读草稿与保存状态，不触发保存、
   不改页面。交付页与直接导出入口共用同一条规则，返回空串表示可以交付。 */
function opOpeningDeliveryBlockReason(作者试玩) {
  if (typeof OPENINGS !== 'undefined' && opHasOpeningLocalDrafts(OPENINGS)) {
    return '开场变量还有草稿，请先应用或取消编辑再交付。';
  }
  var 态 = opOpeningSaveState().status;
  if (态 === 'pending' || 态 === 'saving') return '开场内容正在保存，请稍候再交付。';
  if (态 === 'error') return '开场保存失败，请重试成功后再交付。';
  /* 配置已经保留、但正文还空着：页面先给可见提示，交付在这里拦。
     不替作者写正文，也不把空正文当成完成。纯占位不算交付内容。 */
  var items = (typeof OPENINGS !== 'undefined' && OPENINGS && Array.isArray(OPENINGS.items)) ? OPENINGS.items : [];
  var 有配置 = items.filter(opOpeningHasExplicitConfig);
  if (作者试玩 === 'backup' && opPokemonModule()) return '';
  var 公开 = opPokemonModule() && !作者试玩 ? 有配置.filter(function (o) { return o.pokemon?.公开 !== false; }) : 有配置;
  if (有配置.length && !公开.length) return '全部开场只用于作者试玩，请先公开一条。';
  for (var i = 0; i < 公开.length; i++) {
    var o = 公开[i];
    if (!String(o.content || '').trim()) {
      var 名 = String(o.title || '').trim() || ('第 ' + (i + 1) + ' 条开场');
      return '开场「' + 名 + '」还没有正文。配置已保留，交付前请先补上正文。';
    }
    if (opPokemonModule() && o.pokemon) {
      var 矛盾 = opPokemonOpeningConflict(o);
      if (矛盾) return '开场「' + (o.title || o.id) + '」' + 矛盾;
    }
  }
  return '';
}

function opRefreshOpeningSaveStatus() {
  if (typeof document === 'undefined') return;
  var nodes = document.querySelectorAll('[data-op-opening-save-status]');
  for (var i = 0; i < nodes.length; i++) nodes[i].innerHTML = opOpeningSaveStatusHTML();
}

function opBindOpeningSaveRetry() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_OPENING_SAVE_RETRY_BOUND) return;
  window.OP_OPENING_SAVE_RETRY_BOUND = true;
  document.addEventListener('click', function (ev) {
    var target = ev.target;
    var btn = target && target.closest ? target.closest('[data-op-opening-save-retry]') : null;
    if (!btn) return;
    ev.preventDefault();
    if (opOpeningSaveState().status === 'saving') return;
    STORE.saveOpenings().catch(function () {});
  });
}
opBindOpeningSaveRetry();

/* 离开页面保护：还有待保存 / 保存中 / 保存失败的输入时让浏览器弹确认。
   不在这里发请求，也不声称保存成功；idle / saved 不拦。
   只拦关页或刷新，应用内切工程另接线。 */
function opBindOpeningUnsavedExit() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_OPENING_EXIT_BOUND) return;
  window.OP_OPENING_EXIT_BOUND = true;
  window.addEventListener('beforeunload', function (ev) {
    if (typeof opOpeningSaveState !== 'function') return;
    var status = opOpeningSaveState().status;
    if (status !== 'pending' && status !== 'saving' && status !== 'error') return;
    ev.preventDefault();
    ev.returnValue = '';
    return '';
  });
}
opBindOpeningUnsavedExit();

function newOpening(title) {
  return {
    id: 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    title: title == null ? '新开场' : String(title),
    content: '',
    vars: {}
  };
}

/* 变量写成一行一条 key = value。JSON 值保留类型；不是 JSON 的内容仍按自由文字读取。 */
function parseVars(text) {
  /* 用无原型对象保存，__proto__ 才会成为自有键；JSON.stringify 仍能正常序列化。 */
  var out = Object.create(null);
  String(text || '').split('\n').forEach(function (line) {
    var m = /^\s*([^=\s]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) return;
    var raw = m[2];
    if (raw === '') {
      out[m[1]] = '';
      return;
    }
    try {
      out[m[1]] = JSON.parse(raw);
    } catch (e) {
      out[m[1]] = raw;
    }
  });
  return out;
}
/* 校验开场变量的 key = value 文本：逐非空行取第一个等号。
   无等号、空键、含空白键、重复键返回带行号的错误；全部通过才交给 parseVars。 */
function validateOpeningVars(text) {
  /* 无原型对象让 __proto__ 这类键也按普通自有键参与重复判断。 */
  var seen = Object.create(null);
  var lines = String(text || '').split('\n');
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (!line.trim()) continue;
    var eq = line.indexOf('=');
    if (eq < 0) return { ok: false, error: '第' + (i + 1) + '行：缺少等号', line: i + 1 };
    var key = line.slice(0, eq).trim();
    if (!key) return { ok: false, error: '第' + (i + 1) + '行：变量名为空', line: i + 1 };
    /* parseVars 的键不允含空白；这里先拒绝，避免校验通过后整行被静默丢弃。 */
    if (/\s/.test(key)) return { ok: false, error: '第' + (i + 1) + '行：变量名不能包含空白「' + key + '」', line: i + 1 };
    if (Object.prototype.hasOwnProperty.call(seen, key)) {
      return { ok: false, error: '第' + (i + 1) + '行：变量名重复「' + key + '」', line: i + 1 };
    }
    seen[key] = true;
  }
  return { ok: true, vars: parseVars(text) };
}
function varsToText(v) {
  return Object.keys(v || {}).map(function (k) {
    var value = v[k];
    if (typeof value === 'string') {
      var quote = value === '' || value !== value.trim() || /[\r\n]/.test(value);
      if (!quote) {
        try {
          /* 会被读成数字、布尔、数组等值的字符串，必须加引号才能保住字符串类型。 */
          JSON.parse(value);
          quote = true;
        } catch (e) {}
      }
      return k + ' = ' + (quote ? JSON.stringify(value) : value);
    }
    var encoded = JSON.stringify(value);
    return k + ' = ' + (encoded === undefined ? String(value) : encoded);
  }).join('\n');
}

/* ============================================================
   高级 key = value 的未保存草稿
   ------------------------------------------------------------
    输入框里打的字先只留在 WeakMap（按开场对象），不写 o.vars、
    不保存。点「应用」且 validateOpeningVars 通过后才整份替换 o.vars，
    并等 saveOpenings 的服务端确认：成功才删草稿，失败回滚变量、草稿留着重试。
    注意离线时 STORE.post 会 resolve({ ok: true, local: true }) 但根本不落盘 ——
    这种「假成功」在改动 vars 之前就要拦掉（见 openingSaveUnavailable）。
    点「恢复」把框还原成已保存的值。

   base 记下草稿开始时 o.vars 的签名。期间若有结构化控件 / 来源切换 /
   数组增删改动了 vars，签名就会不同 —— 这时旧草稿按原样应用会
   悄悄盖掉刚做的结构编辑。所以标成 stale：应用按钮禁用，提示先点
   「恢复」载入最新值再改。
   ============================================================ */
var OP_VAR_DRAFT = new WeakMap();
/* 应用是异步的（要等服务端确认），同一开场同时只允许一次 —— 双击 /
   重绘后又点一次，不能把两份候选交错保存。 */
var OP_VARS_APPLYING = (typeof WeakSet === 'function') ? new WeakSet() : null;

/* ============================================================
   **STORE.post 离线时 resolve({ ok: true, local: true })，但并不落盘。**
   ------------------------------------------------------------
   所以「保存成功」不能只看 Promise 有没有 resolve —— 必须先确认
   保存服务真的连着（STORE.live）。离线时应用高级变量要在改动
   vars 之前就明确失败：变量不动、草稿原样留着，连上服务再重试。
   ============================================================ */
function openingSaveUnavailable() {
  return typeof STORE === 'undefined' || !STORE || !STORE.live;
}

function opVarsApplying(o) {
  return !!(o && OP_VARS_APPLYING && OP_VARS_APPLYING.has(o));
}

function opVarsSignature(o) {
  var v = (o && o.vars && typeof o.vars === 'object' && !Array.isArray(o.vars)) ? o.vars : {};
  return Object.keys(v).sort().map(function (k) {
    var encoded;
    try { encoded = JSON.stringify(v[k]); } catch (e) { encoded = String(v[k]); }
    return k + '=' + (encoded === undefined ? String(v[k]) : encoded);
  }).join('\n');
}
function opVarsDraft(o) {
  return o ? (OP_VAR_DRAFT.get(o) || null) : null;
}
function opVarsDraftState(o) {
  var d = opVarsDraft(o);
  if (!d) return 'none';
  return d.base === opVarsSignature(o) ? 'dirty' : 'stale';
}
function opVarsEditorText(o) {
  var d = opVarsDraft(o);
  return d ? d.text : varsToText(o && o.vars);
}
function opVarsSetDraft(openingIndex, text) {
  var o = OPENINGS.items[openingIndex];
  if (!o) return false;
  text = String(text == null ? '' : text);
  /* 改回与已保存内容完全一样 = 没有草稿，别再让按钮亮着。 */
  if (text === varsToText(o.vars)) {
    OP_VAR_DRAFT.delete(o);
    return true;
  }
  var d = opVarsDraft(o);
  if (d) d.text = text;
  else OP_VAR_DRAFT.set(o, { text: text, base: opVarsSignature(o) });
  return true;
}
function opVarsStatusText(o) {
  if (opVarsApplying(o)) return '正在保存…';
  var state = opVarsDraftState(o);
  if (state === 'stale') return '变量结构已改变，这份草稿不能覆盖新值。请点「恢复」载入最新值后再修改。';
  if (state === 'dirty') return '未应用：改完点「应用」才会写进开场；点「恢复」丢弃草稿。';
  return '当前显示已保存的值；改动后点「应用」。';
}
function opVarsActionsHTML(o, openingIndex) {
  var applying = opVarsApplying(o);
  var state = opVarsDraftState(o);
  var stale = state === 'stale';
  var dirty = state !== 'none';
  return '<div class="opadv-actions">' +
    '<button type="button" class="rbtn tiny" data-op-vars-apply="' + openingIndex + '"' +
      (applying ? ' aria-busy="true"' : '') +
      (applying || !dirty || stale ? ' disabled' : '') + '>' + (applying ? '保存中…' : '应用') + '</button>' +
    '<button type="button" class="rbtn tiny ghost" data-op-vars-restore="' + openingIndex + '"' +
      (applying || dirty ? '' : ' disabled') + '>恢复</button>' +
    '<span class="opadv-msg' + (stale ? ' bad' : '') + '" data-op-vars-msg="' + openingIndex + '">' +
      esc(opVarsStatusText(o)) + '</span></div>';
}
function opVarsRefreshStatus(openingIndex) {
  var o = OPENINGS.items[openingIndex];
  var box = document.querySelector('[data-op-vars-status="' + openingIndex + '"]');
  if (!o || !box) return;
  var apply = box.querySelector('[data-op-vars-apply]');
  var restore = box.querySelector('[data-op-vars-restore]');
  var msg = box.querySelector('[data-op-vars-msg]');
  if (!apply || !restore || !msg) { box.innerHTML = opVarsActionsHTML(o, openingIndex); return; }
  /* ============================================================
     **原地改，不重建节点。**
     ------------------------------------------------------------
     点「应用」时文本框会先失焦 → change 处理器刷新状态。
     以前这里整块 innerHTML 重建，按钮节点在 click 之前就被换掉，
     浏览器把 click 派给已脱离文档的旧节点 / 共同祖先 —— 应用没反应。
     现在保留按钮节点，只更新它的禁用态和文字，点击一定落在同一个按钮上。
     ============================================================ */
  var applying = opVarsApplying(o);
  var state = opVarsDraftState(o);
  var stale = state === 'stale';
  var dirty = state !== 'none';
  apply.disabled = applying || !dirty || stale;
  if (applying) apply.setAttribute('aria-busy', 'true');
  else apply.removeAttribute('aria-busy');
  apply.textContent = applying ? '保存中…' : '应用';
  restore.disabled = applying || !dirty;
  msg.textContent = opVarsStatusText(o);
  if (stale) msg.classList.add('bad');
  else msg.classList.remove('bad');
}
function opVarsShowMessage(openingIndex, text, bad) {
  var msg = document.querySelector('[data-op-vars-msg="' + openingIndex + '"]');
  if (!msg) return;
  msg.textContent = String(text == null ? '' : text);
  if (bad) msg.classList.add('bad');
  else msg.classList.remove('bad');
}
function applyOpeningVarsDraft(openingIndex) {
  var o = OPENINGS.items[openingIndex];
  if (!o) return Promise.resolve({ ok: false, error: '这条开场不存在' });
  if (opVarsApplying(o)) return Promise.resolve({ ok: false, busy: true, error: '上一次应用还在保存，请稍等' });
  var d = opVarsDraft(o);
  if (!d) return Promise.resolve({ ok: false, error: '没有待应用的草稿' });
  if (d.base !== opVarsSignature(o)) {
    return Promise.resolve({ ok: false, stale: true, error: '变量结构已改变，旧草稿不能覆盖新值' });
  }
  /* ============================================================
     **离线没有保存服务时，先失败，别改 vars、别清草稿。**
     ------------------------------------------------------------
     STORE.post 在 !STORE.live 时直接 resolve({ ok: true, local: true })，
     请求根本没发出去。放任它走成功分支，就会把草稿当成「已应用」删掉，
     作者看到的是保存成功、实际磁盘上什么都没变。这里的失败要说得
     足够清楚，并且让草稿继续留在 WeakMap 里等连接后重试。
     ============================================================ */
  if (openingSaveUnavailable()) {
    return Promise.resolve({
      ok: false,
      keptDraft: true,
      unavailable: true,
      error: '保存服务未连接，草稿已保留，请连接后重试'
    });
  }
  var checked = validateOpeningVars(d.text);
  if (!checked.ok) return Promise.resolve({ ok: false, error: checked.error, line: checked.line });
  /* 校验全过才整份替换，绝不逐键写进半份。
     保存是异步的：**服务端确认成功才算应用成功、才删草稿**；
     失败把变量回滚，草稿留在 WeakMap 里让作者重试。 */
  var 原vars = o.vars;
  var 候选 = checked.vars;
  var 候选签名 = opVarsSignature(候选);
  var 应用文本 = d.text;
  /* 记下发起保存时的工程 —— 返回后要核对，别把旧工程的结果报成当前工程。 */
  var 原工程 = (typeof STORE !== 'undefined' && STORE) ? STORE.project : '';
  var 原库 = (typeof STORE !== 'undefined' && STORE) ? STORE.vault : '';
  o.vars = 候选;
  if (OP_VARS_APPLYING) OP_VARS_APPLYING.add(o);
  var 保存;
  try {
    保存 = STORE.saveOpenings();
  } catch (e) {
    保存 = Promise.reject(e);
  }
  return Promise.resolve(保存).then(function () {
    if (OP_VARS_APPLYING) OP_VARS_APPLYING.delete(o);
    /* ============================================================
       **保存返回后复查目标还在不在。**
       ------------------------------------------------------------
       保存期间可能切了工程、重载了开场列表，或这条开场被删 / 替换。
       服务端确认的是「发起请求时」的那份数据，不能拿它给当前页面
       报「已应用」：保持草稿，让作者在原工程或新开场里核对。
       （连接本身不必再查：STORE.post 只在发起时 live 才真的发请求，
        失败会走 reject；离线的那种假成功已在前面拦掉。）
       ============================================================ */
    if (typeof STORE === 'undefined' || !STORE ||
        STORE.project !== 原工程 || STORE.vault !== 原库) {
      return {
        ok: false, keptDraft: true, moved: true,
        error: '工程已切换；本次保存结果未写入当前工程，请在原工程核对，草稿已保留'
      };
    }
    if (OPENINGS.items[openingIndex] !== o) {
      return {
        ok: false, keptDraft: true, moved: true,
        error: '这条开场已不存在或已被替换；本次保存结果不对应当前开场，请重新核对，草稿已保留'
      };
    }
    var 当前草稿 = opVarsDraft(o);
    var 当前签名 = opVarsSignature(o);
    if (当前草稿 && 当前草稿.text === 应用文本) {
      /* 这份草稿已经落盘，不管期间变量有没有被别处改过，都算用掉了。 */
      OP_VAR_DRAFT.delete(o);
    } else if (当前草稿 && 当前签名 === 候选签名) {
      /* 保存期间作者又改了草稿，且变量没被别的控件动过 —— 这是可应用的新草稿；
         若变量已被改过就不重挂，让它保持陈旧，不能覆盖新值。 */
      当前草稿.base = 当前签名;
    }
    return { ok: true, saved: true };
  }, function (e) {
    if (OP_VARS_APPLYING) OP_VARS_APPLYING.delete(o);
    var 原因 = (e && e.message) || String(e == null ? '未知原因' : e);
    /* 回滚只在变量仍原样停留在本次候选时进行 ——
       保存期间别处写进的新值不能被覆盖。 */
    var 可回滚 = (o.vars === 候选 && opVarsSignature(o.vars) === 候选签名);
    if (可回滚) o.vars = 原vars;
    return {
      ok: false,
      keptDraft: true,
      rolledBack: 可回滚,
      error: 可回滚
        ? '保存失败，已撤回这次改动，草稿还在，可以重试：' + 原因
        : '保存失败，草稿还在；变量在此期间又被改过，请先点「恢复」载入最新值再改：' + 原因
    };
  });
}
function restoreOpeningVarsDraft(openingIndex) {
  var o = OPENINGS.items[openingIndex];
  if (!o) return false;
  OP_VAR_DRAFT.delete(o);
  syncOpeningVarsEditor(openingIndex);
  return true;
}

/* ============================================================
   结构化初始变量：只读变量页已经声明的普通变量。
   opening.vars 仍保存「组名/变量名」扁平覆盖键；导出端负责嵌套。
   没有 key = 沿用作品默认；0 / false / 空字符串 / 空数组都是已覆盖。

   每条开场另有一份「表单里要显示哪些变量」的选择，存在 WeakMap，
   不写进卡。选择的稳定标识优先用变量声明的 id，没有 id 才退回
   完整路径 key；变量索引只用于界面事件，不作为跨重绘的身份。
   已有覆盖键默认纳入选择 —— 覆盖必须始终看得见。
   ============================================================ */
var OP_VAR_FIELDS = new WeakMap();

function opHasVar(o, key) {
  return !!(o && o.vars && typeof o.vars === 'object' && !Array.isArray(o.vars) &&
    Object.prototype.hasOwnProperty.call(o.vars, key));
}
function opEnsureVars(o) {
  if (!o.vars || typeof o.vars !== 'object' || Array.isArray(o.vars)) o.vars = {};
  return o.vars;
}
function opVarPath(v) {
  if (!v || !String(v.title || '').trim()) return '';
  var objects = {};
  ((typeof VARS !== 'undefined' && VARS && VARS.objects) || []).forEach(function (o) {
    if (o && o.enabled !== false) objects[o.id] = o;
  });
  var parts = [String(v.title)];
  var objectId = v.objectId || '';
  var seen = {};
  while (objectId && objects[objectId]) {
    if (seen[objectId]) return '';
    seen[objectId] = true;
    var obj = objects[objectId];
    var name = String(obj.name || obj.title || obj.id || '');
    if (!name) return '';
    parts.unshift(name);
    objectId = obj.parentId || '';
  }
  return parts.join('/');
}
function opIsOrdinaryVar(v) {
  var title = String(v && v.title || '').trim();
  /* 只排除内部前缀与专用键；更新说明是作者运行时约定，不据此推断开场设置权限。 */
  if (/^(?:战斗_|宝可梦_)/.test(title)) return false;
  if (/^(?:队伍|盒子|训练家|训练家队伍)_档$/.test(title)) return false;
  return true;
}
var OP_POKEMON_FIELD_LABELS = {
  '训练家_名': '训练家名字',
  '训练家_金钱': '训练家金钱',
  '训练家_徽章': '训练家徽章',
  '训练家_可命令等级': '可命令等级',
  '队伍_档': '初始队伍',
  '战斗_背包': '初始背包'
};
var OP_POKEMON_FIELD_CONTROL = { '队伍_档': 'team', '战斗_背包': 'backpack' };
var OP_POKEMON_FIELD_ORDER = [
  '训练家_名', '训练家_金钱', '训练家_徽章', '训练家_可命令等级', '队伍_档', '战斗_背包'
];
function opPokemonModule() {
  var s = (typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.战斗模组) ? CARDINFO.战斗模组 : null;
  if (!s || typeof s !== 'object' || Array.isArray(s) || s.启用 === false) return null;
  var mode = s.模式 == null ? '' : String(s.模式).trim();
  return (mode === 'pokemon' || mode === '宝可梦') ? s : null;
}
var OP_PK_TRAINER_KEYS = ['名字', '性别', '训练家称号', '自述'];
var OP_PK_TRAINER_MODES = ['必填', '选填', '作者固定'];

function opPokemonOpeningRules(o) {
  var 规则 = o.pokemon || {};
  var 自选队 = opPokemonJSONArray(o.vars?.队伍_档);
  return Object.assign({公开:true, 队伍:Object.hasOwn(o.vars || {}, '队伍_档') ? (自选队?.length ? '指定' : '空队') : '继承',
    起始节点:'', 领取起点:'', 领取事件:'', 领取候选:[], 训练家:{}, 封面:'', 开场视频:''}, 规则);
}

function opPokemonOpeningConflict(o) {
  var 规 = opPokemonOpeningRules(o);
  var 队 = opPokemonJSONArray(o.vars?.队伍_档);
  if (规.队伍 === '指定' && (!队?.length || 队.length > 6)) return '请先选择 1 至 6 只初始伙伴。';
  if ((规.队伍 === '空队' || 规.队伍 === '自选') && (队 === null || 队.length || opPokemonJSONArray(o.vars?.盒子_档)?.length)) return 规.队伍 + '设置和既有初始队伍或盒子有冲突。';
  if (规.队伍 === '继承' && Object.hasOwn(o.vars || {}, '队伍_档')) return '继承队伍和既有指定伙伴有冲突。';
  if (规.领取事件 && !规.领取候选.length) return '请至少选择一只可领取的伙伴。';
  if (规.领取事件 && (规.队伍 === '指定' || 规.队伍 === '自选')) return '领取初始伙伴要求在空队伍和空盒子中开始。';
  if (规.领取起点 && !规.领取事件) return '请为领取起点指定领取完成节点。';
  if (规.领取事件 && 规.领取事件 === (规.领取起点 || 规.起始节点 || (typeof STORY !== 'undefined' && STORY.图?.起点))) return '领取前后必须是不同的剧情节点。';
  var 固定 = OP_PK_TRAINER_KEYS.find(function (k) {
    return 规.训练家[k]?.方式 === '作者固定' && !String(规.训练家[k].值 || '').trim();
  });
  if (固定) return '请填写训练家的固定' + 固定 + '。';
  return '';
}

function opPokemonOptions(values, current, empty) {
  var 选 = function (value, name) {
    return '<option value="' + esc(value) + '"' + (value === current ? ' selected' : '') + '>' + esc(name) + '</option>';
  };
  var h = empty ? 选('', empty) : '';
  if (current && !values.some(function (v) { return v[0] === current; })) h += 选(current, current + '（现有）');
  return h + values.map(function (v) { return 选(v[0], v[1]); }).join('');
}
function opPokemonTextOptions(values, current, empty) {
  return opPokemonOptions(values.map(function (v) { return [v, v]; }), current, empty);
}
function opPokemonRulesHTML(o, i) {
  if (!opPokemonModule()) return '';
  var r = opPokemonOpeningRules(o);
  var nodes = (typeof STORY !== 'undefined' && STORY.图?.节点 || []).map(function (n) { return [n.id, n.标题 || n.id]; });
  var h = '<details class="opadv" data-op-pk-rule="' + i + '" open><summary>宝可梦开局设置</summary>' +
    '<div class="role-assets-fields">' +
    '<label>谁能使用 <select class="apf-in" data-op-pk-field="公开">' +
    opPokemonOptions([['yes', '公开给玩家'], ['no', '仅作者试玩']], r.公开 ? 'yes' : 'no') + '</select></label>' +
    '<label>初始队伍 <select class="apf-in" data-op-pk-field="队伍">' +
    opPokemonOptions([['继承','继承作品队伍'], ['空队','空队，无后备'], ['自选','玩家开局自选（图鉴校验）'], ['指定','指定初始伙伴']], r.队伍) + '</select></label>' +
    '<label>起始节点 <select class="apf-in" data-op-pk-field="起始节点">' +
    opPokemonOptions(nodes, r.起始节点, '沿用剧情图起点') + '</select></label>' +
    '<label>领取起点 <select class="apf-in" data-op-pk-field="领取起点">' +
    opPokemonOptions(nodes, r.领取起点, '沿用本开场起点') + '</select></label>' +
    '<label>领取完成节点 <select class="apf-in" data-op-pk-field="领取事件">' +
    opPokemonOptions(nodes, r.领取事件, '不配置领队事件') + '</select></label></div>';
  if (r.队伍 === '指定') h += opPokemonTeamControlHTML(o, i, null, true, o.vars?.队伍_档 ?? '[]');
  if (r.领取事件) {
    var 物种 = (window.宝可梦数据?.图鉴 || []).map(function (g) { return [g.名 || g.原名, g.名 || g.原名]; })
      .filter(function (x) { return x[0] && !r.领取候选.includes(x[0]); });
    h += '<div class="role-assets-fields"><label>添加领取候选 <select class="apf-in" data-op-pk-add-species>' +
      opPokemonOptions(物种, '', '从图鉴选物种') + '</select></label>' +
      r.领取候选.map(function (名) {
        var 显示 = window.宝可梦数据?.查图鉴?.(名)?.名 || 名;
        return '<button type="button" class="rbtn ghost" data-op-pk-remove-species="' + esc(名) + '">移除 ' + esc(显示) + '</button>';
      }).join('') + '</div>';
  }
  h += '<div class="opvars-title"><b>训练家资料</b><span>设置玩家需要填写的内容与固定人设</span></div>';
  h += OP_PK_TRAINER_KEYS.map(function (k) {
    var f = r.训练家[k] || {};
    var 方式 = f.方式 || (k === '名字' ? '必填' : '选填');
    var 控件 = k === '性别'
      ? '<select class="apf-in" data-op-pk-trainer-value="' + k + '">' + opPokemonTextOptions(['男', '女', '其他'], f.值 || '', '不预填') + '</select>'
      : k === '自述'
        ? '<textarea class="apf-in" rows="3" maxlength="800" data-op-pk-trainer-value="' + k + '">' + esc(f.值 || '') + '</textarea>'
        : '<input class="apf-in" maxlength="80" data-op-pk-trainer-value="' + k + '" value="' + esc(f.值 || '') + '">';
    return '<div class="role-assets-fields"><label>' + (k === '自述' ? '身份与自述' : k) +
      ' <select class="apf-in" data-op-pk-trainer-mode="' + k + '">' + opPokemonTextOptions(OP_PK_TRAINER_MODES, 方式) +
      '</select></label><label>' + (方式 === '作者固定' ? '固定值' : '预填内容') + 控件 + '</label></div>';
  }).join('');
  var 矛盾 = opPokemonOpeningConflict(o);
  return h + '<p role="status" data-op-pk-conflict class="opvar-invalid"' + (矛盾 ? '' : ' hidden') + '>' + esc(矛盾) + '</p></details>';
}

function opPokemonRulesChanged(o, box) {
  var note = box?.querySelector('[data-op-pk-conflict]');
  var text = opPokemonOpeningConflict(o);
  if (note) { note.textContent = text; note.hidden = !text; }
  STORE.saveOpenings();
}
function opBindPokemonRules(root) {
  root.onchange = function (event) {
    var t = event.target, box = t.closest('[data-op-pk-rule]');
    if (!box) return;
    var o = OPENINGS.items[Number(box.getAttribute('data-op-pk-rule'))];
    if (!o) return;
    var key = t.getAttribute('data-op-pk-field');
    var mode = t.getAttribute('data-op-pk-trainer-mode');
    var train = mode || t.getAttribute('data-op-pk-trainer-value');
    if (!key && !train && !t.hasAttribute('data-op-pk-add-species')) return;
    var r = o.pokemon = opPokemonOpeningRules(o);
    if (key) {
      r[key] = key === '公开' ? t.value === 'yes' : t.value;
      if (key === '公开' && !r.公开 && OPENINGS.defaultId === o.id) {
        OPENINGS.defaultId = OPENINGS.items.find(function (x) { return x.id !== o.id && x.pokemon?.公开 !== false; })?.id || o.id;
      }
      if (key === '队伍') {
        if (t.value === '指定') {
          var vars = opEnsureVars(o);
          if (!Object.hasOwn(vars, '队伍_档')) vars.队伍_档 = '[]';
        } else if (o.vars) {
          delete o.vars.队伍_档;
          if (t.value === '空队') delete o.vars.盒子_档;
        }
        syncOpeningVarsEditor(Number(box.getAttribute('data-op-pk-rule')));
      }
    } else if (train) {
      var f = r.训练家[train] ||= {方式:train === '名字' ? '必填' : '选填', 值:''};
      if (mode) f.方式 = t.value;
      else f.值 = t.value;
    } else {
      if (!t.value) return;
      r.领取候选 = [...new Set(r.领取候选.concat(t.value))];
    }
    opPokemonRulesChanged(o, box);
    if (!train || mode) renderOpenings();
  };
  root.onclick = function (event) {
    var t = event.target.closest('[data-op-pk-remove-species], [data-op-pk-clear-raw-team]');
    if (!t) return;
    var box = t.closest('[data-op-pk-rule]');
    var o = OPENINGS.items[Number(box.getAttribute('data-op-pk-rule'))];
    if (!o) return;
    if (t.hasAttribute('data-op-pk-clear-raw-team')) {
      opEnsureVars(o).队伍_档 = '[]';
      syncOpeningVarsEditor(Number(box.getAttribute('data-op-pk-rule')));
    } else if (o.pokemon) {
      o.pokemon.领取候选 = o.pokemon.领取候选.filter(function (v) { return v !== t.getAttribute('data-op-pk-remove-species'); });
    }
    opPokemonRulesChanged(o, box);
    renderOpenings();
  };
}

var OP_PK_FIRST_SCREEN = { 工程:'', 开场:'', 设备:'pc' };
function opPokemonFirstScreenHTML() {
  if (!opPokemonModule()) return '';
  return '<section class="apx" data-op-pk-first-screen><h2>玩家开局首屏</h2>' +
    '<p class="apf-h">选择素材并查看电脑、手机上的玩家首屏。预览表单只在本页演示。</p>' +
    '<div data-op-pk-first-screen-content></div></section>';
}
function opMountPokemonFirstScreen(root) {
  if (!root) return;
  var box = root.querySelector('[data-op-pk-first-screen-content]');
  var project = STORE.project, vault = STORE.vault, openings = OPENINGS;
  var selection = OP_PK_FIRST_SCREEN;
  if (selection.工程 !== vault) Object.assign(selection, {工程:vault, 开场:'', 设备:'pc'});
  var data;
  var error = '';
  var 演示 = { 已开始:false, 草稿:Object.create(null), 提示:'' };
  function 仍在() { return root.isConnected && project === STORE.project && vault === STORE.vault && openings === OPENINGS; }
  function 资料字段(rules) {
    var labels = ['训练家姓名', '性别', '称号', '自我介绍'];
    return OP_PK_TRAINER_KEYS.map(function (k, i) {
      var rule = rules.训练家[k] || {};
      var 方式 = rule.方式 || (k === '名字' ? '必填' : '选填');
      var label = labels[i];
      if (方式 === '作者固定') {
        return '<p>' + label + ' · ' + esc(rule.值 || '尚未填写固定值') + '</p>';
      }
      var value = 演示.草稿[k] ?? rule.值 ?? '';
      var attrs = ' class="apf-in" data-op-pk-screen-field="' + k + '"' + (方式 === '必填' ? ' required' : '');
      var control = k === '性别'
        ? '<select' + attrs + '>' + opPokemonTextOptions(['男', '女', '其他'], value, '未指定') + '</select>'
        : k === '自述'
          ? '<textarea rows="3" maxlength="800"' + attrs + '>' + esc(value) + '</textarea>'
          : '<input type="text" maxlength="80"' + attrs + ' value="' + esc(value) + '">';
      return '<label>' + label + (方式 === '必填' ? '（必填）' : '') + control + '</label>';
    }).join('');
  }
  function 绘制() {
    if (!仍在()) return;
    var list = openings.items.filter(opOpeningHasExplicitConfig);
    var o = list.find(function (x) { return x.id === selection.开场; }) ||
      list.find(function (x) { return x.id === openings.defaultId; }) || list[0];
    if (!o) {
      box.innerHTML = '<p>请先在「剧情与开场」添加一条开场。</p>';
      return;
    }
    selection.开场 = o.id;
    var rules = opPokemonOpeningRules(o);
    function 选素材(key, type, empty) {
      var assets = (data?.items || []).filter(function (x) {
        return x.type === type && ['both', data.scope].includes(x.scope) &&
          (type === 'video' ? ['video/mp4', 'video/webm'].includes(x.mimeType)
            : /^image\/(?:png|jpeg|webp|gif|avif|bmp|x-icon)$/.test(x.mimeType));
      });
      return '<label>' + key + ' <select class="apf-in" data-op-pk-screen-media="' + key + '"' + (data ? '' : ' disabled') + '>' +
        opPokemonOptions(assets.map(function (x) { return ['asset://' + x.id, x.name]; }), rules[key], empty) + '</select></label>';
    }
    function 资源(ref) {
      return nodeAssetRef(ref) ? '/api/role-assets?' + new URLSearchParams({project:project,vault:vault,preview:ref.slice(8)}) : '';
    }
    function nodeAssetRef(ref) { return /^asset:\/\/[\da-f-]{36}$/i.test(ref || ''); }
    var cover = 资源(rules.封面);
    var baseCover = String(CARDINFO.portrait || '');
    if (!cover && /^(?:\/(?!\/)|https:\/\/|data:image\/)/i.test(baseCover)) cover = baseCover;
    var video = 资源(rules.开场视频);
    box.innerHTML = '<div class="role-assets-fields">' +
      '<label>预览开场 <select class="apf-in" data-op-pk-screen-opening>' +
      opPokemonOptions(list.map(function (x) { return [x.id, (x.title || '未命名开场') + (x.pokemon?.公开 === false ? ' · 仅作者试玩' : '')]; }), o.id) +
      '</select></label><label>设备 <select class="apf-in" data-op-pk-screen-device>' +
      opPokemonOptions([['pc','电脑'], ['mobile','手机']], selection.设备) + '</select></label>' +
      选素材('封面','image','沿用作品封面') + 选素材('开场视频','video','不播放开场视频') +
      '</div>' + (error ? '<p class="opvar-invalid" role="status">' + esc(error) + '</p>' : '') +
      '<div class="pk-author-start-preview" data-preview-device="' + selection.设备 + '">' +
      (cover ? '<img class="pk-author-start-cover" alt="开场封面" src="' + esc(cover) + '">' : '') +
      (演示.已开始
        ? '<div class="pk-author-start-panel"><h3>' + esc(o.title || CARDINFO.name || '开场') + '</h3>' +
          '<div class="pk-author-start-story">' + esc(o.content || '暂无开场正文') + '</div>' +
          (video ? '<video controls preload="none" src="' + esc(video) + '"></video>' : '') +
          '<button type="button" class="rbtn ghost" data-op-pk-screen-action="back">返回首屏</button></div>'
        : '<form class="pk-author-start-panel" data-op-pk-screen-form><h3>训练家自设</h3><p>' +
          esc((o.title || '未命名开场') + (rules.公开 ? '' : ' · 仅作者试玩')) + '</p>' +
          资料字段(rules) +
          '<button type="submit" class="rsave">开始旅程</button>' +
          '<button type="button" class="pk-author-start-load" data-op-pk-screen-action="load">读取存档</button>' +
          (演示.提示 ? '<p role="status">' + esc(演示.提示) + '</p>' : '') + '</form>') +
      '</div>';
    box.oninput = function (event) {
      if (!仍在()) return;
      var key = event.target.getAttribute('data-op-pk-screen-field');
      if (key) {
        演示.草稿[key] = event.target.value;
        event.target.setCustomValidity('');
      }
    };
    box.onsubmit = function (event) {
      if (!event.target.hasAttribute('data-op-pk-screen-form')) return;
      event.preventDefault();
      if (!仍在()) return;
      var 空白 = Array.from(event.target.querySelectorAll('[data-op-pk-screen-field][required]'))
        .find(function (field) { return !field.value.trim(); });
      if (空白) {
        空白.setCustomValidity('请填写此项。');
        空白.reportValidity();
        return;
      }
      演示.已开始 = true;
      绘制();
      box.querySelector('[data-op-pk-screen-action="back"]')?.focus();
    };
    box.onclick = function (event) {
      var button = event.target.closest('[data-op-pk-screen-action]');
      if (!button || !仍在()) return;
      if (button.dataset.opPkScreenAction === 'back') {
        演示.已开始 = false;
        演示.提示 = '';
        绘制();
        box.querySelector('[data-op-pk-screen-form] button[type="submit"]')?.focus();
      } else {
        演示.提示 = '正式玩家可从这里选择存档文件。当前只演示入口。';
        绘制();
        box.querySelector('[data-op-pk-screen-action="load"]')?.focus();
      }
    };
    box.onchange = function (event) {
      if (!仍在()) return;
      var t = event.target;
      var 开场 = t.hasAttribute('data-op-pk-screen-opening');
      var 设备 = t.hasAttribute('data-op-pk-screen-device');
      var media = t.getAttribute('data-op-pk-screen-media');
      if (!开场 && !设备 && !media) return;
      if (开场) {
        selection.开场 = t.value;
        演示 = { 已开始:false, 草稿:Object.create(null), 提示:'' };
      }
      if (设备) selection.设备 = t.value;
      if (media) {
        o.pokemon = opPokemonOpeningRules(o);
        o.pokemon[media] = t.value;
        STORE.saveOpenings().catch(function (e) {
          if (仍在()) { error = '素材设置保存失败：' + e.message; 绘制(); }
        });
      }
      绘制();
    };
  }
  绘制();
  if (!STORE.live) return;
  fetch('/api/role-assets?' + new URLSearchParams({project:project,vault:vault}), {cache:'no-store'})
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d.ok) throw new Error(d.error || '无法读取角色素材库');
      if (仍在() && d.project === project && d.vault === vault) { data = d; 绘制(); }
    })
    .catch(function (e) { if (仍在()) { error = e.message; 绘制(); } });
}

function opPokemonFieldKey(key) {
  if (!opPokemonModule()) return '';
  return Object.prototype.hasOwnProperty.call(OP_POKEMON_FIELD_LABELS, key) ? key : '';
}
function opPokemonFieldControl(key) {
  return OP_POKEMON_FIELD_CONTROL[key] || '';
}
function opPokemonFieldLabel(key) {
  return OP_POKEMON_FIELD_LABELS[key] || String(key || '');
}
function opPokemonFieldTypeOk(key, type) {
  if (key === '训练家_名') return type === 'string';
  if (key === '训练家_金钱' || key === '训练家_徽章' || key === '训练家_可命令等级') return type === 'number';
  if (key === '队伍_档' || key === '战斗_背包') return type === 'string';
  return false;
}
function opPokemonFieldHint(key) {
  if (key === '训练家_名') return '本开场玩家的训练家名字';
  if (key === '训练家_金钱') return '本开场初始金钱';
  if (key === '训练家_徽章') return '本开场初始徽章数';
  if (key === '训练家_可命令等级') return '本开场可命令等级';
  if (key === '队伍_档') return '从作品队伍里选本开场初始伙伴；全不选就是空队伍';
  if (key === '战斗_背包') return '从作品背包里选本开场初始道具与数量；全不选就是空背包';
  return '';
}
function opPokemonJSONArray(value) {
  if (Array.isArray(value)) return value.slice();
  var text = value == null ? '' : String(value).trim();
  if (text === '') return [];
  try {
    var arr = JSON.parse(text);
    return Array.isArray(arr) ? arr : null;
  } catch (e) {
    return null;
  }
}
function opPokemonJSONText(value) {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(Array.isArray(value) ? value : []); } catch (e) { return '[]'; }
}
function opPokemonSamePartyEntry(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.个体ID && b.个体ID) return String(a.个体ID) === String(b.个体ID);
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
}
function opPokemonPartyLabel(entry) {
  var name = String((entry && (entry.名 || entry.原名)) || '').trim() || '未命名';
  var level = entry && entry.等级 != null && isFinite(Number(entry.等级)) ? 'Lv.' + String(Number(entry.等级)) : '';
  return name + (level ? ' · ' + level : '');
}
function opPokemonPartyRoster() {
  var s = opPokemonModule();
  if (!s || !Array.isArray(s.队伍)) return [];
  return s.队伍.filter(function (entry) {
    return entry && typeof entry === 'object' && !Array.isArray(entry) &&
      String(entry.名 || entry.原名 || '').trim() !== '';
  });
}
function opPokemonBagName(entry) {
  return String((entry && entry.名) || '').trim();
}
function opPokemonBagCount(entry) {
  var n = Number(entry && entry.数);
  return isFinite(n) && n >= 0 ? n : 0;
}
function opPokemonBagRoster() {
  var s = opPokemonModule();
  if (!s || !Array.isArray(s.背包)) return [];
  return s.背包.filter(function (entry) {
    return entry && typeof entry === 'object' && !Array.isArray(entry) && opPokemonBagName(entry) !== '';
  });
}
function opPokemonSameBagEntry(a, b) {
  return opPokemonBagName(a) !== '' && opPokemonBagName(a) === opPokemonBagName(b);
}
function opPokemonPartyCandidates(parsed, roster) {
  var out = [];
  roster.forEach(function (entry) {
    var current = null;
    parsed.some(function (item) {
      if (opPokemonSamePartyEntry(item, entry)) { current = item; return true; }
      return false;
    });
    out.push(current || entry);
  });
  parsed.forEach(function (item) {
    if (out.some(function (entry) { return opPokemonSamePartyEntry(entry, item); })) return;
    out.push(item);
  });
  return out;
}
function opPokemonBagCandidates(parsed, roster) {
  var out = [];
  roster.forEach(function (entry) {
    var current = null;
    parsed.some(function (item) {
      if (opPokemonSameBagEntry(item, entry)) { current = item; return true; }
      return false;
    });
    out.push(current || entry);
  });
  parsed.forEach(function (item) {
    if (out.some(function (entry) { return opPokemonSameBagEntry(entry, item); })) return;
    out.push(item);
  });
  return out;
}
function opVarDefs() {
  var supported = { '': true, number: true, string: true, boolean: true, array: true };
  var defs = [];
  var counts = {};
  ((typeof VARS !== 'undefined' && VARS && VARS.variables) || []).forEach(function (v, i) {
    if (!v || v.enabled === false) return;
    var key = opVarPath(v);
    var def = { index: i, v: v, key: key, valid: !!key && supported[v.type || ''] === true, duplicate: false, pokemonField: '' };
    var pkKey = opPokemonFieldKey(key);
    if (pkKey && def.valid && opPokemonFieldTypeOk(pkKey, v.type || '')) {
      def.pokemonField = opPokemonFieldControl(key) || 'value';
    }
    if (key) counts[key] = (counts[key] || 0) + 1;
    defs.push(def);
  });
  defs.forEach(function (d) { d.duplicate = !!d.key && counts[d.key] > 1; });
  return defs.filter(function (d) { return opIsOrdinaryVar(d.v) || !!d.pokemonField; });
}
function opVarRef(openingIndex, variableIndex) {
  var o = ((typeof OPENINGS !== 'undefined' && OPENINGS.items) || [])[openingIndex];
  if (!o) return null;
  var found = null;
  opVarDefs().some(function (d) {
    if (d.index !== variableIndex || !d.valid || d.duplicate) return false;
    found = { o: o, d: d };
    return true;
  });
  return found;
}
/* 稳定选择标识：变量声明自身的 id 优先；没有 id 时用完整路径 key。
   索引会随变量页的增删排序变化，不能拿来记住「选过谁」。 */
function opVarFieldId(d) {
  var raw = d && d.v && d.v.id != null ? String(d.v.id) : '';
  if (raw) return 'id:' + raw;
  return d && d.key ? 'key:' + d.key : '';
}
function opVarFieldMap(o) {
  var map = OP_VAR_FIELDS.get(o);
  if (map) return map;
  map = Object.create(null);
  var vars = (o && o.vars && typeof o.vars === 'object' && !Array.isArray(o.vars)) ? o.vars : {};
  Object.keys(vars).forEach(function (k) { map['key:' + k] = true; });
  opVarDefs().forEach(function (d) {
    var id = opVarFieldId(d);
    if (id && d.key && opHasVar(o, d.key)) map[id] = true;
  });
  OP_VAR_FIELDS.set(o, map);
  return map;
}
/* 覆盖永远算已选；之后即使高级输入把覆盖删掉，表单里的选择也保留。 */
function opVarFieldSelected(o, d) {
  var map = opVarFieldMap(o);
  var id = opVarFieldId(d);
  var selected = !!(id && map[id]);
  if (d.key && opHasVar(o, d.key)) selected = true;
  if (selected && id) map[id] = true;
  return selected;
}
function addOpeningVarField(openingIndex, variableIndex) {
  var ref = opVarRef(openingIndex, variableIndex);
  if (!ref) return false;
  var id = opVarFieldId(ref.d);
  if (!id) return false;
  /* 只加入界面选择；opening.vars 不动，点「本开场设置」时才写覆盖。 */
  opVarFieldMap(ref.o)[id] = true;
  return true;
}
function removeOpeningVarFieldDisplay(openingIndex, variableIndex) {
  var o = ((typeof OPENINGS !== 'undefined' && OPENINGS.items) || [])[openingIndex];
  if (!o) return false;
  var found = null;
  opVarDefs().some(function (d) {
    if (d.index !== variableIndex) return false;
    found = d;
    return true;
  });
  if (!found) return false;
  /* 已覆盖的字段必须留着，作者得先「恢复作品默认」才能移出表单。 */
  if (found.key && opHasVar(o, found.key)) return false;
  var id = opVarFieldId(found);
  if (!id) return false;
  var map = opVarFieldMap(o);
  if (!map[id]) return false;
  delete map[id];
  return true;
}
/* ============================================================
   恢复作品默认（结构化变量行）
   ------------------------------------------------------------
   以前要「使用作品默认」再「移除」两步。现在合成一个局部动作：
   删掉本开场对这项的覆盖，同时把这一行从表单收起。作品级 VARS
   定义与其他开场一律不动，之后选中它仍会显示作品默认值。

   撤销记录按开场对象存在 WeakMap，不写卡。撤销只允许在这一项仍
   未被重新覆盖时进行；期间改过别的值、或高级框里有未应用草稿，
   都不会被这里静默覆盖或吞掉。
   ============================================================ */
var OP_VAR_RESTORE = new WeakMap();
function opVarRestoreRecord(o) {
  return o ? (OP_VAR_RESTORE.get(o) || null) : null;
}
function restoreOpeningVarDefault(openingIndex, variableIndex) {
  var ref = opVarRef(openingIndex, variableIndex);
  if (!ref || !opHasVar(ref.o, ref.d.key)) return false;
  var key = ref.d.key;
  var id = opVarFieldId(ref.d);
  OP_VAR_RESTORE.set(ref.o, {
    key: key,
    fieldId: id,
    name: opVarDisplayName(ref.d),
    value: opCloneJSONValue(ref.o.vars[key])
  });
  delete ref.o.vars[key];
  if (id) {
    var map = opVarFieldMap(ref.o);
    delete map[id];
  }
  return true;
}
function undoRestoreOpeningVarDefault(openingIndex) {
  var o = ((typeof OPENINGS !== 'undefined' && OPENINGS.items) || [])[openingIndex];
  if (!o) return { ok: false, error: '这条开场不存在' };
  var record = opVarRestoreRecord(o);
  if (!record) return { ok: false, error: '没有可撤销的「恢复作品默认」' };
  if (opHasVar(o, record.key)) {
    OP_VAR_RESTORE.delete(o);
    return { ok: false, error: '这项已重新设置过，不能撤销上一次恢复' };
  }
  opEnsureVars(o)[record.key] = opCloneJSONValue(record.value);
  if (record.fieldId) opVarFieldMap(o)[record.fieldId] = true;
  OP_VAR_RESTORE.delete(o);
  return { ok: true, key: record.key };
}
function opCopyValue(value) {
  if (Array.isArray(value)) return value.slice();
  return value;
}
function opDefaultValue(v) {
  return 一个变量的值(v);
}
function opControlKind(d, custom, value) {
  var type = d.v.type || '';
  if (type) return type;
  if (custom) {
    if (Array.isArray(value)) return 'array';
    if (typeof value === 'number' || typeof value === 'boolean') return typeof value;
  }
  return 'string';
}
function opItemText(value) {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  if (typeof value === 'object') {
    try { return JSON.stringify(value); } catch (e) {}
  }
  return String(value);
}
function opArrayItems(value) {
  return Array.isArray(value) ? value.slice() : (value == null ? [] : [value]);
}
function opValueLabel(value) {
  if (Array.isArray(value)) {
    if (!value.length) return '空数组';
    return value.length + ' 项：' + value.map(opItemText).join('、');
  }
  if (typeof value === 'boolean') return value ? '是（true）' : '否（false）';
  if (typeof value === 'number') return String(value);
  if (value === '') return '空字符串';
  return opItemText(value);
}
function opArrayHTML(o, openingIndex, d, custom, value) {
  var items = opArrayItems(value);
  var h = '<div class="opvar-array">';
  if (!items.length) {
    h += '<div class="opvar-array-empty">' + (custom ? '空数组（已覆盖，不是未设置）' : '作品默认是空数组') + '</div>';
  }
  items.forEach(function (item, itemIndex) {
    h += '<div class="opvar-array-row">' +
      '<input type="text" data-op-var-item="' + openingIndex + ':' + d.index + ':' + itemIndex + '"' +
      ' value="' + esc(opItemText(item)) + '" aria-label="' + esc(d.v.title) + '第 ' + (itemIndex + 1) + ' 项"' + (custom ? '' : ' disabled') + '>';
    if (custom) h += '<button type="button" class="opdel" data-op-var-del="' + openingIndex + ':' + d.index + ':' + itemIndex + '" title="删除这一项">×</button>';
    h += '</div>';
  });
  if (custom) h += '<button type="button" class="rbtn ghost opvar-item-add" data-op-var-add="' + openingIndex + ':' + d.index + '">＋ 添加一项</button>';
  return h + '</div>';
}
function opPokemonTeamControlHTML(o, openingIndex, d, custom, value) {
  var attr = d ? 'data-op-var-value="' + openingIndex + ':' + d.index + '"' : '';
  var text = opPokemonJSONText(value);
  var parsed = opPokemonJSONArray(value);
  var disabled = custom ? '' : ' disabled';
  if (parsed === null) {
    return '<div class="opvar-invalid">当前值不是有效的队伍列表，已保留原文；请修正后再保存。</div>' +
      (d ? '<textarea class="opvar-input" rows="3" ' + attr + disabled + '>' + esc(text) + '</textarea>' :
        '<button type="button" class="rbtn ghost" data-op-pk-clear-raw-team>清空旧值，重新选择</button>');
  }
  var roster = opPokemonPartyRoster();
  var fallback = String(text == null ? '' : text).trim() === '';
  var candidates = opPokemonPartyCandidates(parsed, roster);
  var selected = fallback ? roster : parsed;
  var 团 = d ? openingIndex + ':' + d.index : 'rule:' + openingIndex;
  var h = '<fieldset class="opvar-choice" data-op-pk-team="' + 团 + '"' + disabled + '>' +
    '<legend>初始队伍</legend>' +
    '<input type="hidden" ' + attr + ' data-op-pk-team-value value="' + esc(JSON.stringify(selected)) + '"' + disabled + '>' +
    '<div class="opvar-hint">从作品队伍里选本开场出场的伙伴；顺序按作品队伍，全不选就是空队伍。</div>';
  if (!candidates.length) {
    h += '<div class="opvar-choice-empty">作品队伍还是空的，请先在「规则与玩法」的宝可梦队伍里添加。</div>';
  } else {
    candidates.forEach(function (entry) {
      var on = selected.some(function (item) { return opPokemonSamePartyEntry(item, entry); });
      h += '<label class="opvar-choice-item"><input type="checkbox" data-op-pk-team-pick data-op-pk-team-json="' +
        esc(JSON.stringify(entry)) + '"' + (on ? ' checked' : '') + disabled + '>' +
        esc(opPokemonPartyLabel(entry)) + '</label>';
    });
  }
  h += '<div class="opvar-hint">' +
    '<button type="button" class="rbtn tiny ghost" data-op-pk-team-all' + disabled + '>全选</button>' +
    '<button type="button" class="rbtn tiny ghost" data-op-pk-team-none' + disabled + '>清空</button>' +
    '<span data-op-pk-team-status role="status">' +
    esc(fallback ? '默认沿用作品队伍' : (selected.length ? ('本开场 ' + selected.length + ' 只') : '本开场空队伍')) + '</span></div></fieldset>';
  return h;
}
function opPokemonBagControlHTML(o, openingIndex, d, custom, value) {
  var attr = 'data-op-var-value="' + openingIndex + ':' + d.index + '"';
  var text = opPokemonJSONText(value);
  var parsed = opPokemonJSONArray(value);
  var disabled = custom ? '' : ' disabled';
  if (parsed === null) {
    return '<div class="opvar-invalid">当前值不是有效的背包列表，已保留原文；请修正后再保存。</div>' +
      '<textarea class="opvar-input" rows="3" ' + attr + disabled + '>' + esc(text) + '</textarea>';
  }
  var roster = opPokemonBagRoster();
  var fallback = String(text == null ? '' : text).trim() === '';
  var candidates = opPokemonBagCandidates(parsed, roster);
  var selected = fallback ? roster : parsed;
  var h = '<fieldset class="opvar-choice" data-op-pk-bag="' + openingIndex + ':' + d.index + '"' + disabled + '>' +
    '<legend>初始背包</legend>' +
    '<input type="hidden" ' + attr + ' data-op-pk-bag-value value="' + esc(JSON.stringify(selected)) + '"' + disabled + '>' +
    '<div class="opvar-hint">从作品背包里选本开场初始道具并改数量；全不选就是空背包。</div>' +
    '<div data-op-pk-bag-list>';
  if (!candidates.length) {
    h += '<div class="opvar-choice-empty">作品背包还是空的，请先在「规则与玩法」的宝可梦背包里添加。</div>';
  } else {
    candidates.forEach(function (entry) {
      var name = opPokemonBagName(entry);
      var on = selected.some(function (item) { return opPokemonSameBagEntry(item, entry); });
      var count = opPokemonBagCount(entry);
      h += '<div class="opvar-choice-item" data-op-pk-bag-row data-op-pk-bag-name="' + esc(name) + '">' +
        '<label><input type="checkbox" data-op-pk-bag-pick' + (on ? ' checked' : '') + disabled + '> ' + esc(name) + '</label>' +
        '<input class="opvar-input" type="number" min="1" step="1" data-op-pk-bag-num value="' +
        esc(String(count > 0 ? count : 1)) + '"' + ((!on || !custom) ? ' disabled' : '') + '></div>';
    });
  }
  h += '</div><div class="opvar-hint">' +
    '<input class="opvar-input" type="text" data-op-pk-bag-new placeholder="道具名"' + disabled + '>' +
    '<button type="button" class="rbtn tiny ghost" data-op-pk-bag-add' + disabled + '>添加道具</button>' +
    '<span data-op-pk-bag-status role="status">' +
    esc(fallback ? '默认沿用作品背包' : (selected.length ? ('本开场 ' + selected.length + ' 项') : '本开场空背包')) + '</span></div></fieldset>';
  return h;
}
function opPokemonTeamSync(fieldset) {
  if (!fieldset || fieldset.disabled) return false;
  var hidden = fieldset.querySelector('[data-op-pk-team-value]');
  if (!hidden || hidden.disabled) return false;
  var picks = fieldset.querySelectorAll('input[data-op-pk-team-pick]');
  var out = [];
  for (var i = 0; i < picks.length; i++) {
    if (!picks[i].checked) continue;
    var item = null;
    try { item = JSON.parse(picks[i].getAttribute('data-op-pk-team-json') || ''); } catch (e) { item = null; }
    if (item && typeof item === 'object' && !Array.isArray(item)) out.push(item);
  }
  hidden.value = JSON.stringify(out);
  var status = fieldset.querySelector('[data-op-pk-team-status]');
  if (status) status.textContent = out.length ? ('本开场 ' + out.length + ' 只') : '本开场空队伍';
  var team = fieldset.getAttribute('data-op-pk-team');
  if (team.startsWith('rule:')) {
    var i = Number(team.slice(5)), o = OPENINGS.items[i];
    if (!o) return false;
    o.pokemon ||= opPokemonOpeningRules(o);
    opEnsureVars(o).队伍_档 = hidden.value;
    syncOpeningVarsEditor(i);
    opPokemonRulesChanged(o, fieldset.closest('[data-op-pk-rule]'));
  } else {
    hidden.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return true;
}
function opPokemonTeamSetAll(fieldset, on) {
  if (!fieldset || fieldset.disabled) return false;
  var picks = fieldset.querySelectorAll('input[data-op-pk-team-pick]');
  for (var i = 0; i < picks.length; i++) picks[i].checked = !!on;
  return opPokemonTeamSync(fieldset);
}
function opPokemonBagSync(fieldset) {
  if (!fieldset || fieldset.disabled) return false;
  var hidden = fieldset.querySelector('[data-op-pk-bag-value]');
  if (!hidden || hidden.disabled) return false;
  var rows = fieldset.querySelectorAll('[data-op-pk-bag-row]');
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var pick = row.querySelector('[data-op-pk-bag-pick]');
    var num = row.querySelector('[data-op-pk-bag-num]');
    if (!pick || !num || !pick.checked) continue;
    var name = String(row.getAttribute('data-op-pk-bag-name') || '').trim();
    var count = Number(num.value);
    if (!name || !isFinite(count) || count < 1 || Math.floor(count) !== count) {
      num.setAttribute('aria-invalid', 'true');
      var bad = fieldset.querySelector('[data-op-pk-bag-status]');
      if (bad) bad.textContent = '数量须为大于 0 的整数';
      return false;
    }
    num.removeAttribute('aria-invalid');
    out.push({ 名: name, 数: count });
  }
  hidden.value = JSON.stringify(out);
  var status = fieldset.querySelector('[data-op-pk-bag-status]');
  if (status) status.textContent = out.length ? ('本开场 ' + out.length + ' 项') : '本开场空背包';
  hidden.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
function opPokemonBagAdd(fieldset, name) {
  if (!fieldset || fieldset.disabled || !name) return false;
  var rows = fieldset.querySelectorAll('[data-op-pk-bag-row]');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].getAttribute('data-op-pk-bag-name') || '') !== name) continue;
    var pick = rows[i].querySelector('[data-op-pk-bag-pick]');
    var num = rows[i].querySelector('[data-op-pk-bag-num]');
    if (pick) pick.checked = true;
    if (num) {
      num.disabled = false;
      if (!(Number(num.value) >= 1)) num.value = '1';
    }
    return opPokemonBagSync(fieldset);
  }
  var list = fieldset.querySelector('[data-op-pk-bag-list]');
  if (!list) return false;
  var row = document.createElement('div');
  row.className = 'opvar-choice-item';
  row.setAttribute('data-op-pk-bag-row', '');
  row.setAttribute('data-op-pk-bag-name', name);
  row.innerHTML = '<label><input type="checkbox" data-op-pk-bag-pick checked> ' + esc(name) + '</label>' +
    '<input class="opvar-input" type="number" min="1" step="1" data-op-pk-bag-num value="1">';
  list.appendChild(row);
  return opPokemonBagSync(fieldset);
}
function opBindPokemonOpeningControls() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_PK_OPENING_BOUND) return;
  window.OP_PK_OPENING_BOUND = true;
  document.addEventListener('change', function (e) {
    var t = e && e.target;
    if (!t || typeof t.matches !== 'function') return;
    if (t.matches('input[data-op-pk-team-pick]')) {
      var team = t.closest ? t.closest('fieldset[data-op-pk-team]') : null;
      if (team) opPokemonTeamSync(team);
      return;
    }
    if (t.matches('[data-op-pk-bag-pick]')) {
      var bag = t.closest ? t.closest('fieldset[data-op-pk-bag]') : null;
      if (!bag) return;
      var row = t.closest('[data-op-pk-bag-row]');
      var num = row ? row.querySelector('[data-op-pk-bag-num]') : null;
      if (num && !bag.disabled) num.disabled = !t.checked;
      opPokemonBagSync(bag);
      return;
    }
    if (t.matches('[data-op-pk-bag-num]')) {
      var bagNum = t.closest ? t.closest('fieldset[data-op-pk-bag]') : null;
      if (bagNum) opPokemonBagSync(bagNum);
    }
  });
  document.addEventListener('click', function (e) {
    var t = e && e.target;
    if (!t || typeof t.closest !== 'function') return;
    var all = t.closest('[data-op-pk-team-all], [data-op-pk-team-none]');
    if (all) {
      e.preventDefault();
      var team = all.closest('fieldset[data-op-pk-team]');
      if (team && !team.disabled) opPokemonTeamSetAll(team, all.hasAttribute('data-op-pk-team-all'));
      return;
    }
    var add = t.closest('[data-op-pk-bag-add]');
    if (add) {
      e.preventDefault();
      var bag = add.closest('fieldset[data-op-pk-bag]');
      if (!bag || bag.disabled) return;
      var input = bag.querySelector('[data-op-pk-bag-new]');
      var name = input ? String(input.value == null ? '' : input.value).trim() : '';
      var status = bag.querySelector('[data-op-pk-bag-status]');
      if (!name) {
        if (status) status.textContent = '先填写道具名';
        return;
      }
      if (opPokemonBagAdd(bag, name) && input) input.value = '';
    }
  });
}
opBindPokemonOpeningControls();
/* 真正生效的呈现：宝可梦玩法优先于 STORY.图.模式；
   空 / 停用的战斗配置不算宝可梦（同 制作工作台接线.当前模式）。 */
function opGalgamePresentation() {
  var 模组 = null;
  try {
    模组 = (typeof CARDINFO !== 'undefined' && CARDINFO && typeof CARDINFO === 'object')
      ? CARDINFO.战斗模组 : null;
  } catch (e) { 模组 = null; }
  var 玩法 = (模组 && 模组.启用 !== false && 模组.模式) ? String(模组.模式).trim() : 'none';
  if (玩法 === 'pokemon' || 玩法 === '宝可梦') return 'pokemon';
  var galgame = false;
  try {
    galgame = typeof STORY !== 'undefined' && !!(STORY && STORY.图 && STORY.图.模式 === 'galgame');
  } catch (e) { galgame = false; }
  return galgame ? 'galgame' : 'normal';
}
/* Galgame 日常系统新建的根级「主角_性别」只有「不填/男/女/其他」四个合法值。
   只认关系阶段写入的 系统字段 所有权标记；作者预先自建的同名变量没有这个标记，
   普通卡 / 宝可梦也不会进入这条分支。作者改过固定选项时原样让给作者选项。 */
function opGalgameDailyChoices(d) {
  if (!d || !d.v || !d.key || d.key !== d.v.title || d.key !== '主角_性别') return null;
  if (d.v.type !== 'string' || d.v.系统字段 !== '主角_性别') return null;
  /* 作者自己的固定选项永远优先；系统字段本身不写 固定选项（空字符串会被 schema 拒绝）。 */
  if (Object.prototype.hasOwnProperty.call(d.v, '固定选项') && d.v.固定选项 !== undefined) return null;
  var values = ['', '男', '女', '其他'];
  if (Array.isArray(d.v.系统选项) && d.v.系统选项.length) {
    var ok = d.v.系统选项.every(function (x) { return typeof x === 'string'; });
    if (ok) values = d.v.系统选项.slice();
  }
  return opGalgamePresentation() === 'galgame' ? values : null;
}
function opDailyChoiceLabel(choice) {
  return choice === '' ? '（不填）' : String(choice);
}
/* Galgame 主角性格标签：作者在「日常」里开放哪些词、最多几个，玩家在开场选。
   只接管根级 string「主角_标签」；作者自己写了固定选项时仍按作者控件走。
   普通卡 / 宝可梦 / 停用的战斗配置不进入这条分支。 */
function opGalgameTagChoices(d) {
  if (!d || !d.v || !d.key) return null;
  if (d.key !== d.v.title || d.key !== '主角_标签') return null;
  if (d.v.type !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(d.v, '固定选项') && d.v.固定选项 !== undefined) return null;
  if (opGalgamePresentation() !== 'galgame') return null;
  var R = (typeof 关系阶段 !== 'undefined' && 关系阶段) ? 关系阶段 : null;
  if (!R || typeof R.读数据 !== 'function' || typeof R.主角可选 !== 'function') return null;
  var data;
  try { data = R.读数据(); } catch (e) { return null; }
  var daily = data && data.日常;
  if (!daily || typeof daily !== 'object') return null;
  var options;
  try { options = R.主角可选(daily); } catch (e) { return null; }
  if (!Array.isArray(options) || !options.length) return null;
  var max = Number(daily.主角标签数);
  if (!isFinite(max)) max = 2;
  max = Math.max(1, Math.min(6, Math.round(max)));
  return { options: options.slice(), max: max };
}
function opGalgameTagValues(value) {
  var R = (typeof 关系阶段 !== 'undefined' && 关系阶段) ? 关系阶段 : null;
  if (R && typeof R.归标签 === 'function') {
    try { return R.归标签(value); } catch (e) {}
  }
  if (Array.isArray(value)) {
    return value.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(Boolean);
  }
  return String(value == null ? '' : value).split(/[、,，;；\s]+/).map(function (x) {
    return x.trim();
  }).filter(Boolean);
}
function opGalgameTagAllowed(cfg, value) {
  if (!cfg) return null;
  var values = opGalgameTagValues(value);
  if (values.length > cfg.max) return false;
  return values.every(function (name) { return cfg.options.indexOf(name) >= 0; });
}
/* Galgame 标签多选：存回 `温柔、元气` 这样的字符串，和玩家前端一致。 */
function opGalgameTagControlHTML(openingIndex, d, custom, value) {
  var cfg = opGalgameTagChoices(d);
  if (!cfg) return null;
  var current = opGalgameTagValues(value);
  var options = cfg.options.slice();
  current.forEach(function (name) { if (options.indexOf(name) < 0) options.push(name); });
  var disabled = custom ? '' : ' disabled';
  var h = '<fieldset class="opvar-choice" data-op-tag-field="' + openingIndex + ':' + d.index + '"' + disabled + '>' +
    '<legend>性格标签</legend>' +
    '<input type="hidden" data-op-var-value="' + openingIndex + ':' + d.index + '" value="' + esc(current.join('、')) + '"' + disabled + '>' +
    '<div class="opvar-hint">最多 ' + cfg.max + ' 个；可选项来自「日常」里开放给玩家的标签。</div>';
  options.forEach(function (name) {
    var on = current.indexOf(name) >= 0;
    var unknown = cfg.options.indexOf(name) < 0;
    h += '<label class="opvar-choice-item"><input type="checkbox" data-op-tag-option value="' + esc(name) + '"' +
      (on ? ' checked' : '') + (custom ? '' : ' disabled') + '>' + esc(name) +
      (unknown ? '<span class="opvar-hint">（不在当前开放项）</span>' : '') + '</label>';
  });
  return h + '<span class="opvar-hint" data-op-tag-status role="status"></span></fieldset>';
}
function opBindGalgameTagChoices() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_GALGAME_TAGS_BOUND) return;
  window.OP_GALGAME_TAGS_BOUND = true;
  document.addEventListener('change', function (e) {
    var box = e && e.target;
    if (!box || !box.matches || !box.matches('input[type="checkbox"][data-op-tag-option]')) return;
    var fieldset = box.closest ? box.closest('[data-op-tag-field]') : null;
    if (!fieldset || fieldset.disabled) return;
    var pos = String(fieldset.getAttribute('data-op-tag-field') || '').split(':');
    var openingIndex = parseInt(pos[0], 10);
    var variableIndex = parseInt(pos[1], 10);
    var ref = opVarRef(openingIndex, variableIndex);
    if (!ref) return;
    var cfg = opGalgameTagChoices(ref.d);
    if (!cfg) return;
    var status = fieldset.querySelector('[data-op-tag-status]');
    var boxes = [].slice.call(fieldset.querySelectorAll('input[type="checkbox"][data-op-tag-option]'));
    var checked = boxes.filter(function (b) { return b.checked; }).map(function (b) { return String(b.value); });
    if (checked.length > cfg.max) {
      box.checked = false;
      if (status) status.textContent = '最多 ' + cfg.max + ' 个';
      return;
    }
    var text = checked.join('、');
    if (!setOpeningVarValue(openingIndex, variableIndex, text)) {
      box.checked = !box.checked;
      if (status) status.textContent = '保存失败，请重试';
      return;
    }
    var hidden = fieldset.querySelector('input[data-op-var-value]');
    if (hidden) hidden.value = text;
    if (status) status.textContent = checked.length ? '已选 ' + checked.length + ' / ' + cfg.max : '未选';
    if (typeof STORE !== 'undefined' && STORE && typeof STORE.scheduleOpeningsSave === 'function') STORE.scheduleOpeningsSave();
    syncOpeningVarsEditor(openingIndex);
  });
}
opBindGalgameTagChoices();
/* 固定选项 / 日常四值 / Galgame 标签共用一个判据：null = 不受限，true / false = 是否合法。 */
function opVarAllowedChoiceValue(d, value) {
  if (!d || !d.v) return null;
  var tags = opGalgameTagChoices(d);
  if (tags) return opGalgameTagAllowed(tags, value);
  var daily = opGalgameDailyChoices(d);
  if (daily) return daily.indexOf(String(value == null ? '' : value)) >= 0;
  var choices = d.v.固定选项;
  if (choices === undefined) return null;
  var ct = d.v.type;
  var valid = Array.isArray(choices) && choices.length > 0 && (ct === 'number' || ct === 'string') &&
    choices.every(function (c) {
      return typeof c === ct && (ct === 'number' ? isFinite(c) : c.trim() !== '');
    });
  if (!valid) return false;
  var current = ct === 'number' && (typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
    ? Number(value) : value;
  return choices.indexOf(current) >= 0;
}
function opVarControlHTML(o, openingIndex, d, custom, value, kind) {
  if (d && d.pokemonField === 'team') return opPokemonTeamControlHTML(o, openingIndex, d, custom, value);
  if (d && d.pokemonField === 'backpack') return opPokemonBagControlHTML(o, openingIndex, d, custom, value);
  var attr = 'data-op-var-value="' + openingIndex + ':' + d.index + '"';
  var disabled = custom ? '' : ' disabled';
  var tags = opGalgameTagControlHTML(openingIndex, d, custom, value);
  if (tags !== null) return tags;
  var choices = d.v.固定选项;
  var dailyChoices = opGalgameDailyChoices(d);
  if (dailyChoices) {
    var dailyCurrent = opItemText(value);
    var daily = '<select class="opvar-input" ' + attr + disabled + ' aria-label="' + esc(d.v.title) + '">';
    if (dailyChoices.indexOf(dailyCurrent) < 0) daily += '<option value="" selected disabled>请选择有效选项</option>';
    dailyChoices.forEach(function (c) {
      daily += '<option value="' + esc(String(c)) + '"' + (c === dailyCurrent ? ' selected' : '') + '>' +
        esc(opDailyChoiceLabel(c)) + '</option>';
    });
    return daily + '</select>';
  }
  if (choices !== undefined) {
    var ct = d.v.type;
    var valid = Array.isArray(choices) && choices.length > 0 && (ct === 'number' || ct === 'string') && choices.every(function(c) {
      return typeof c === ct && (ct === 'number' ? isFinite(c) : c.trim() !== '');
    });
    if (!valid) return '<span class="opvar-invalid">固定选项无效，请修改变量定义。</span>';
    var current = ct === 'number' && (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) ? Number(value) : value;
    var ch = '<select class="opvar-input" ' + attr + disabled + ' aria-label="' + esc(d.v.title) + '">';
    if (choices.indexOf(current) < 0) ch += '<option value="" selected disabled>请选择有效选项</option>';
    choices.forEach(function(c) { ch += '<option value="' + esc(String(c)) + '"' + (c === current ? ' selected' : '') + '>' + esc(String(c)) + '</option>'; });
    return ch + '</select>';
  }
  if (kind === 'string' && d.key === d.v.title) {
    var attributeHTML = opModuleAttributeHTML(d.key, value, attr, !custom);
    if (attributeHTML !== null) return attributeHTML;
    var moduleHTML = opModuleChoiceHTML(d.key, value, attr, !custom);
    if (moduleHTML !== null) return moduleHTML;
  }
  if (kind === 'number') {
    var numberText = '';
    var badNumber = false;
    if (typeof value === 'number' && isFinite(value)) numberText = String(value);
    else if (typeof value === 'string' && value.trim() && isFinite(Number(value))) numberText = value;
    else badNumber = value !== '' && value != null;
    return '<input class="opvar-input" type="number" step="any" inputmode="decimal" ' + attr +
      ' value="' + esc(numberText) + '" aria-label="' + esc(d.v.title) + '本开场数值"' + disabled + '>' +
      (badNumber && custom ? '<span class="opvar-invalid">当前高级值不是数字；输入新值后会转成数字。</span>' : '');
  }
  if (kind === 'boolean') {
    var yes = /^(true|1|是|yes)$/i.test(String(value));
    return '<select class="opvar-input" ' + attr + ' aria-label="' + esc(d.v.title) + '本开场开关"' + disabled + '>' +
      '<option value="false"' + (yes ? '' : ' selected') + '>否（false）</option>' +
      '<option value="true"' + (yes ? ' selected' : '') + '>是（true）</option></select>';
  }
  if (kind === 'array') return '<span class="opvar-array-caption">逐项填写，不用写 JSON</span>';
  return '<input class="opvar-input" type="text" ' + attr + ' value="' + esc(opItemText(value)) + '"' +
    ' aria-label="' + esc(d.v.title) + '本开场文字"' + disabled + '>';
}
function opVarFieldRemoveHTML(o, openingIndex, d) {
  var id = opVarFieldId(d);
  if (!id) return '';
  /* 已覆盖的行由「恢复作品默认」一并收起，不再单列「移除」两步。 */
  if (d.key && opHasVar(o, d.key)) return '';
  return '<button type="button" class="opdel opvar-remove" data-op-field-remove="' +
    openingIndex + ':' + d.index + '"' +
    ' title="从表单移出，不删除变量">移除</button>';
}
/* ============================================================
   变量在下拉 / 行里的显示名
   ------------------------------------------------------------
   用户：「下拉显示『修为_总 · 修为_总』，对小白重复难读。」
   变量声明的 title 就是显示名；key 是存储路径。根级变量两者相同，
   再拼一次就成了重复。所以：
     · 名称相同只显示一次；
     · 有说明就复用说明（截短，完整说明放在悬停提示里）；
     · 只有同名变量需要靠路径区分时，才把机器路径带出来。
   存储键不变；高级 key = value 入口照旧显示完整路径。
   ============================================================ */
function opVarDisplayName(d) {
  if (d && d.pokemonField && d.key) return opPokemonFieldLabel(d.key) + '（' + d.key + '）';
  var name = String((d && d.v && d.v.title) || '').trim();
  return name || '（未命名变量）';
}
function opVarDisplayDesc(d) {
  var desc = (d && d.v && typeof d.v.description === 'string') ? d.v.description : '';
  return desc.replace(/\s+/g, ' ').trim();
}
function opVarSameName(d, defs) {
  var name = opVarDisplayName(d), same = 0;
  (defs || []).forEach(function (x) {
    if (opVarDisplayName(x) === name) same += 1;
  });
  return same > 1;
}
function opVarDisplayLabel(d, defs) {
  var text = opVarDisplayName(d);
  var desc = opVarDisplayDesc(d);
  if (desc) text += ' — ' + (desc.length > 28 ? desc.slice(0, 28) + '…' : desc);
  /* 同名才需要路径；不同名时机器键只留在高级编辑里。 */
  if (d && d.key && opVarSameName(d, defs)) text += ' · ' + d.key;
  return text;
}
function opVarDisplayTitle(d) {
  var desc = opVarDisplayDesc(d);
  if (desc) return desc;
  return (d && d.key && d.key !== opVarDisplayName(d)) ? d.key : '';
}
function opVarRowPathHTML(d, defs) {
  var key = String((d && d.key) || '');
  if (!key || key === opVarDisplayName(d)) return '';
  if (opVarSameName(d, defs)) return '<span class="opvar-path">' + esc(key) + '</span>';
  return '';
}
function opVarRowHTML(o, openingIndex, d, defs) {
  if (!d.valid || d.duplicate) {
    var reason = d.duplicate ? '声明路径重复，请先在变量页处理重名。' :
      (!d.key ? '变量名或对象层级不完整，暂时不能确定保存路径。' : '这个类型暂无结构化控件，请用下方高级入口。');
    return '<div class="opvar-row unavailable"><div class="opvar-meta"><b>' + esc(opVarDisplayName(d)) + '</b>' +
      '<span>' + esc(reason) + '</span></div>' + opVarFieldRemoveHTML(o, openingIndex, d) + '</div>';
  }
  var custom = opHasVar(o, d.key);
  var defaultValue = opDefaultValue(d.v);
  var value = custom ? o.vars[d.key] : defaultValue;
  var kind = opControlKind(d, custom, value);
  var h = '<div class="opvar-row' + (custom ? ' custom' : '') + '"><div class="opvar-line">';
  h += '<div class="opvar-meta"><b>' + esc(opVarDisplayName(d)) + '</b>' +
    opVarRowPathHTML(d, defs) +
    (d.pokemonField ? '<span class="opvar-desc">' + esc(opPokemonFieldHint(d.key)) + '</span>' :
      (d.v.description ? '<span class="opvar-desc">' + esc(d.v.description) + '</span>' : '')) + '</div>';
  h += '<div class="opvar-mode" role="group" aria-label="' + esc(d.v.title) + '初值来源">';
  if (custom) {
    /* 覆盖态只留一个明确的局部动作：取消覆盖 + 收起这一行 + 可撤销。 */
    h += '<button type="button" data-op-var-restore="' + openingIndex + ':' + d.index + '"' +
      ' title="取消本开场覆盖，改用作品默认并收起这一行；可撤销">恢复作品默认</button>';
  } else {
    h += '<button type="button" data-op-var-mode="' + openingIndex + ':' + d.index + ':default" aria-pressed="true">使用作品默认</button>';
  }
  h += '<button type="button" data-op-var-mode="' + openingIndex + ':' + d.index + ':custom" aria-pressed="' + custom + '">本开场设置</button></div>';
  h += '<div class="opvar-control">' + opVarControlHTML(o, openingIndex, d, custom, value, kind) + '</div>' +
    opVarFieldRemoveHTML(o, openingIndex, d) + '</div>';
  if (kind === 'array') h += opArrayHTML(o, openingIndex, d, custom, value);
  h += '<div class="opvar-state">' + (custom ? '只改这条开场：已覆盖' : '沿用作品默认，这条开场不单独设置') +
    '　作品默认：<b>' + esc(opPokemonDefaultLabel(d, defaultValue)) + '</b></div></div>';
  return h;
}
function opPokemonDefaultLabel(d, value) {
  if (d && d.pokemonField === 'team') {
    var party = opPokemonJSONArray(value);
    if (party === null) return '原值';
    if (String(value == null ? '' : value).trim() === '') return '作品队伍兜底';
    return party.length ? (party.length + ' 只') : '空队伍';
  }
  if (d && d.pokemonField === 'backpack') {
    var bag = opPokemonJSONArray(value);
    if (bag === null) return '原值';
    if (String(value == null ? '' : value).trim() === '') return '作品背包兜底';
    return bag.length ? (bag.length + ' 项') : '空背包';
  }
  return opValueLabel(value);
}
/* ============================================================
   添加初始值（整合入口）
   ------------------------------------------------------------
   作者从一个显眼的「添加初始值」出发，下拉里同时给出：
     · 本卡现有变量：只列还没显示的，避免同名重复；
     · 当前包可用的初始字段：只列本卡还缺的，按修仙 / 通用 / Galgame 分组；
     · 新建自定义变量…：展开原来的新建表单。
   选现有变量只加入本开场显示，仍默认沿用作品默认（只读）；
   需要本开场覆盖时再点「本开场设置」。选当前包字段但本卡缺这个变量时，
   就地在本开场里预填「新建变量」草稿，核对后仍由原「保存并添加」落盘：
   不跳页、不自动保存、不覆盖已有同名变量。
   ============================================================ */
function opModulePresetGroupLabel() {
  var s = (typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.战斗模组) ? CARDINFO.战斗模组 : null;
  var mode = (s && s.模式 != null) ? String(s.模式).trim() : '';
  if (mode === 'cultivation' || mode === '修仙') return '当前包可用的初始字段（修仙）';
  if (mode === 'generic' || mode === '通用') return '当前包可用的初始字段（通用）';
  return '当前包可用的初始字段';
}
function opVarFieldPickerHTML(o, openingIndex, defs) {
  var candidates = defs.filter(function (d) {
    if (!d.valid || d.duplicate) return false;
    if (!opVarFieldId(d)) return false;
    return !opVarFieldSelected(o, d);
  });
  var defined = {};
  defs.forEach(function (d) { if (d.key) defined[d.key] = true; });
  var modulePresets = [], galgamePresets = [], seen = {};
  opModuleOpeningPresets().forEach(function (p) {
    if (!p || !p.key || seen[p.key]) return;
    if (p.galgame) { seen[p.key] = true; galgamePresets.push(p); return; }
    /* 本卡已有同名定义时交给「本卡现有变量」那一组，避免同名重复。 */
    if (defined[p.key]) return;
    seen[p.key] = true;
    modulePresets.push(p);
  });
  var h = '<div class="opvar-picker opvar-initial-add">' +
    '<span class="opvar-picker-label">添加初始值</span>' +
    '<select class="opvar-picker-select" data-op-initial-select="' + openingIndex + '"' +
    ' aria-label="选择要加入本条开场的本卡现有变量或当前包初始字段">' +
    '<option value="">选择变量或初始字段…</option>';
  var pokemonCandidates = candidates.filter(function (d) { return !!d.pokemonField; });
  pokemonCandidates.sort(function (a, b) {
    var ai = OP_POKEMON_FIELD_ORDER.indexOf(a.key);
    var bi = OP_POKEMON_FIELD_ORDER.indexOf(b.key);
    if (ai < 0) ai = OP_POKEMON_FIELD_ORDER.length;
    if (bi < 0) bi = OP_POKEMON_FIELD_ORDER.length;
    return ai - bi;
  });
  var ordinaryCandidates = candidates.filter(function (d) { return !d.pokemonField; });
  if (pokemonCandidates.length) {
    h += '<optgroup label="宝可梦初始字段">';
    pokemonCandidates.forEach(function (d) {
      h += '<option value="def:' + d.index + '" title="' + esc(opPokemonFieldHint(d.key)) + '">' +
        esc(opPokemonFieldLabel(d.key) + ' · ' + d.key) + '</option>';
    });
    h += '</optgroup>';
  }
  if (ordinaryCandidates.length) {
    h += '<optgroup label="本卡现有变量">';
    ordinaryCandidates.forEach(function (d) {
      var tip = opVarDisplayTitle(d);
      h += '<option value="def:' + d.index + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' +
        esc(opVarDisplayLabel(d, defs)) + '</option>';
    });
    h += '</optgroup>';
  }
  if (opPokemonModule() && !defs.some(function (d) { return !!d.pokemonField; })) {
    h += '<optgroup label="宝可梦初始字段"><option value="" disabled>本卡还没有声明宝可梦初始字段</option></optgroup>';
  }
  if (modulePresets.length) {
    h += '<optgroup label="' + esc(opModulePresetGroupLabel()) + '">';
    modulePresets.forEach(function (p) {
      h += '<option value="preset:' + esc(p.key) + '">' + esc(p.label || p.key) +
        (p.label && p.key && p.label !== p.key ? ' · ' + esc(p.key) : '') + '</option>';
    });
    h += '</optgroup>';
  }
  if (galgamePresets.length) {
    h += '<optgroup label="Galgame 主角字段">';
    galgamePresets.forEach(function (p) {
      h += '<option value="preset:' + esc(p.key) + '">' + esc(p.label || p.key) + '</option>';
    });
    h += '</optgroup>';
  }
  h += '<optgroup label="新建"><option value="new">＋ 新建自定义变量…</option></optgroup>' +
    '</select>' +
    '<button type="button" class="rbtn" data-op-initial-add="' + openingIndex + '">添加初始值</button>' +
    '<span class="opnew-status" data-op-initial-status="' + openingIndex + '" role="status"></span>' +
    '</div>';
  return h;
}
function opInitialStatus(openingIndex, text, bad) {
  var box = document.querySelector('[data-op-initial-status="' + openingIndex + '"]');
  if (!box) return;
  box.textContent = String(text == null ? '' : text);
  if (bad) box.classList.add('bad');
  else box.classList.remove('bad');
}
function opFocusNewVariableTitle(openingIndex) {
  var form = document.querySelector('[data-op-new-form="' + openingIndex + '"]');
  if (!form) return;
  var details = form.closest ? form.closest('details') : null;
  if (details) details.open = true;
  var input = form.querySelector('[data-op-new-key="title"]');
  if (!input || typeof input.focus !== 'function') return;
  try { input.focus(); } catch (e) {}
}
/* 复用原来的「模组初始字段」预填：已有同路径定义就直接加入显示，
   缺定义才把草稿预填到本开场的新建表单里，保存仍由原按钮完成。 */
function opPrefillModulePreset(openingIndex, preset) {
  if (!preset || !preset.key) return false;
  if (preset.galgame) {
    var galgameDraft = opNewVariableDraft(openingIndex);
    if (galgameDraft) galgameDraft.open = true;
    var galgameOk = opApplyGalgameProtagonistPreset(openingIndex, preset);
    if (galgameOk) opInitialStatus(openingIndex, 'Galgame 主角字段已补齐并加入本开场。', false);
    return !!galgameOk;
  }
  var existing = null;
  opVarDefs().forEach(function (d) { if (!existing && d.key === preset.key) existing = d; });
  if (existing) {
    if (addOpeningVarField(openingIndex, existing.index)) {
      refreshOpeningVarForm(openingIndex);
      syncOpeningVarsEditor(openingIndex);
      opInitialStatus(openingIndex, '本卡已有「' + preset.key + '」，已加入本开场，不另建同名变量。', false);
      return true;
    }
    opInitialStatus(openingIndex, '已有字段暂不可用，请核对变量定义。', true);
    return false;
  }
  var draft = opNewVariableDraft(openingIndex);
  if (!draft) return false;
  if (draft.needsReload) {
    opInitialStatus(openingIndex, '服务端已保存过变量，请重新加载对应工程后再核对。', true);
    return false;
  }
  draft.title = preset.key;
  draft.objectId = '';
  draft.type = preset.type || 'string';
  draft.defaultValue = String(preset.defaultValue == null ? '' : preset.defaultValue);
  draft.choices = Array.isArray(preset.options) ? preset.options.join('\n') : '';
  draft.open = true;
  refreshOpeningVarForm(openingIndex);
  syncOpeningVarsEditor(openingIndex);
  opInitialStatus(openingIndex,
    '本卡缺少「' + (preset.label || preset.key) + '」，已在下方按当前包预填；核对后点「保存并添加」。', false);
  opFocusNewVariableTitle(openingIndex);
  return true;
}
/* 未选变量时把提示留在下拉旁边并聚焦下拉；选择变化时同步状态，
   避免「已加入 / 沿用作品默认」的旧提示停在另一项上。 */
function opInitialPreview(openingIndex, raw) {
  raw = String(raw == null ? '' : raw).trim();
  if (!raw) { opInitialStatus(openingIndex, '', false); return; }
  if (raw === 'new') {
    opInitialStatus(openingIndex, '将展开「新建自定义变量」；变量属于整张作品，保存后只把初始值加入本开场。', false);
    return;
  }
  if (raw.indexOf('preset:') === 0) {
    var key = raw.slice(7);
    var exists = opVarDefs().some(function (d) {
      return d && d.key === key && d.valid && !d.duplicate;
    });
    opInitialStatus(openingIndex, exists
      ? '本卡已有这个变量，将加入本开场并沿用作品默认。'
      : '本卡还没有这个变量，将在本条开场预填新建；核对后点「保存并添加」。', false);
    return;
  }
  if (raw.indexOf('def:') === 0) {
    opInitialStatus(openingIndex, '将加入本开场；加入后默认沿用作品默认，可在该行点「本开场设置」改值。', false);
  }
}
function opBindInitialAdd() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_INITIAL_ADD_BOUND) return;
  window.OP_INITIAL_ADD_BOUND = true;
  document.addEventListener('click', function (e) {
    var t = e && e.target;
    if (!t || typeof t.closest !== 'function') return;
    var btn = t.closest('[data-op-initial-add]');
    if (!btn || btn.disabled) return;
    e.preventDefault();
    var openingIndex = parseInt(btn.getAttribute('data-op-initial-add'), 10);
    if (!isFinite(openingIndex)) return;
    var wrap = btn.closest('.opvar-initial-add');
    var select = wrap ? wrap.querySelector('select[data-op-initial-select]') : null;
    var raw = select ? String(select.value == null ? '' : select.value).trim() : '';
    if (!raw) {
      opInitialStatus(openingIndex, '先在下拉里选本卡现有变量或当前包初始字段，再点「添加初始值」。', true);
      if (select) {
        select.setAttribute('aria-invalid', 'true');
        if (typeof select.focus === 'function') { try { select.focus(); } catch (e) {} }
      }
      return;
    }
    if (raw.indexOf('def:') === 0) {
      var vi = parseInt(raw.slice(4), 10);
      if (!isFinite(vi)) return;
      if (addOpeningVarField(openingIndex, vi)) {
        refreshOpeningVarForm(openingIndex);
        syncOpeningVarsEditor(openingIndex);
        opInitialStatus(openingIndex, '已加入本开场；要改值就点这项的「本开场设置」。', false);
      } else {
        opInitialStatus(openingIndex, '这项暂时不能加入，请核对变量定义。', true);
      }
      return;
    }
    if (raw.indexOf('preset:') === 0) {
      var key = raw.slice(7);
      var preset = null;
      opModuleOpeningPresets().forEach(function (p) {
        if (!preset && p && p.key === key) preset = p;
      });
      if (!preset) {
        opInitialStatus(openingIndex, '这个初始字段已不可用，请刷新后重试。', true);
        return;
      }
      opPrefillModulePreset(openingIndex, preset);
      return;
    }
    if (raw === 'new') {
      var draft = opNewVariableDraft(openingIndex);
      if (draft) draft.open = true;
      refreshOpeningVarForm(openingIndex);
      syncOpeningVarsEditor(openingIndex);
      opInitialStatus(openingIndex,
        '在下方「新建自定义变量」里填写。它属于整张作品，不会只属于这条开场；保存后只把初始值加入这条开场。', false);
      opFocusNewVariableTitle(openingIndex);
    }
  });
  document.addEventListener('change', function (e) {
    var t = e && e.target;
    if (!t || typeof t.closest !== 'function') return;
    var select = t.closest('select[data-op-initial-select]');
    if (!select) return;
    var openingIndex = parseInt(select.getAttribute('data-op-initial-select'), 10);
    if (!isFinite(openingIndex)) return;
    select.removeAttribute('aria-invalid');
    opInitialPreview(openingIndex, select.value);
  });
}
opBindInitialAdd();
function opNewVariableGroupOptionsHTML(selectedId) {
  var objects = (typeof VARS !== 'undefined' && VARS && Array.isArray(VARS.objects)) ? VARS.objects : [];
  var selected = selectedId == null ? '' : String(selectedId);
  var h = '<option value=""' + (selected === '' ? ' selected' : '') + '>根（不分组）</option>';
  objects.forEach(function (obj) {
    if (!obj || obj.enabled === false || !obj.id) return;
    var name = String(obj.name || obj.title || obj.id || '').trim();
    if (!name) return;
    var id = String(obj.id);
    h += '<option value="' + esc(id) + '"' + (id === selected ? ' selected' : '') + '>' + esc(name) + '</option>';
  });
  return h;
}
/* 默认值控件：按类型出不同控件；有固定选项的数字 / 文字变量改用下拉。 */
function opNewVariableDefaultHTML(type, value, choices, fieldKey) {
  var keyAttr = ' data-op-new-key="defaultValue"';
  var hasValue = value !== undefined && value !== null;
  var list = [];
  if (typeof choices === 'string') {
    list = choices.split(/\r?\n/).filter(function (line) { return String(line).trim() !== ''; });
  } else if (Array.isArray(choices)) {
    list = choices.map(function (line) { return String(line); }).filter(function (line) { return line.trim() !== ''; });
  }
  if (list.length && (type === 'number' || type === 'string')) {
    var cur = hasValue ? String(value) : '';
    var matched = list.some(function (line) { return line === cur; });
    var h = '<select class="opvar-input"' + keyAttr + '>';
    h += '<option value=""' + (matched ? '' : ' selected') + '>请选择</option>';
    list.forEach(function (line) {
      h += '<option value="' + esc(line) + '"' + (matched && line === cur ? ' selected' : '') + '>' + esc(line) + '</option>';
    });
    h += '</select>';
    return h;
  }
  if (type === 'string' && fieldKey) {
    var attributeHTML = opModuleAttributeHTML(fieldKey, value, keyAttr, false);
    if (attributeHTML !== null) return attributeHTML;
    var moduleHTML = opModuleChoiceHTML(fieldKey, value, keyAttr, false);
    if (moduleHTML !== null) return moduleHTML;
  }
  if (type === 'boolean') {
    var b = value === true || value === 'true';
    return '<select class="opvar-input"' + keyAttr + '>' +
      '<option value="true"' + (b ? ' selected' : '') + '>是</option>' +
      '<option value="false"' + (b ? '' : ' selected') + '>否</option>' +
      '</select>';
  }
  if (type === 'array') {
    var text = '';
    if (Array.isArray(value)) text = value.map(function (v) { return String(v); }).join('\n');
    else if (hasValue) text = String(value);
    return '<textarea class="opvar-input" rows="3"' + keyAttr + ' placeholder="每行一项">' + esc(text) + '</textarea>' +
      '<span class="opnew-hint">每行一项文字</span>';
  }
  if (type === 'number') {
    return '<input type="number" class="opvar-input"' + keyAttr +
      (hasValue ? ' value="' + esc(String(value)) + '"' : '') + ' placeholder="请输入数字">';
  }
  return '<input type="text" class="opvar-input"' + keyAttr +
    (hasValue ? ' value="' + esc(String(value)) + '"' : '') + ' placeholder="可留空">';
}
/* 开场属性点：只读能力目录，不写值、不保存。 */
function opModuleAttributeConfig(key){
  if(key!=='主角_属性点')return null;
  if(typeof 战斗模组页==='undefined'||!战斗模组页||typeof 战斗模组页.开场配置目录!=='function')return null;
  try{
    var 目录=战斗模组页.开场配置目录();
    if(!目录||!目录.能力||['cultivation','generic'].indexOf(目录.能力.模式)<0)return null;
    if(!(typeof 目录.能力.可用==='function'&&目录.能力.可用('修为')))return null;
    var re=/^[\u4e00-\u9fa5A-Za-z]{1,6}$/, arr=目录.属性, options=[];
    if(Array.isArray(arr))arr.forEach(function(x){
      if(typeof x==='string'){
        x=x.trim();
        if(x&&x!=='constructor'&&x!=='prototype'&&x!=='__proto__'&&re.test(x)&&options.indexOf(x)<0)options.push(x);
      }
    });
    return{options:options,label:'初始属性加点'};
  }catch(e){
    return{options:[],error:'属性目录暂不可用'};
  }
}
function opModuleAttributeValues(value){
  var raw=value;
  if(typeof raw==='string'){var s=raw.trim();if(!s)return Object.create(null);try{raw=JSON.parse(s);}catch(e){return null;}}
  if(raw==null||typeof raw!=='object'||Array.isArray(raw))return null;
  var re=/^[\u4e00-\u9fa5A-Za-z]{1,6}$/, out=Object.create(null), keys=Object.keys(raw);
  for(var i=0;i<keys.length;i++){
    var k=keys[i], v=raw[k];
    if(k==='constructor'||k==='prototype'||k==='__proto__'||!re.test(k))return null;
    if(typeof v!=='number'||!isFinite(v))return null;
    out[k]=v;
  }
  return out;
}
/* 开场属性点渲染：只出 HTML，不绑定事件、不写 VARS。 */
function opModuleAttributeHTML(key,value,attr,disabled){
  var cfg=opModuleAttributeConfig(key);
  if(!cfg)return null;
  var values=opModuleAttributeValues(value);
  var raw=typeof value==='string'?value:JSON.stringify(value==null?{}:value);
  if(raw==null)raw='';
  var kw=esc(String(key));
  var a=attr?' '+String(attr):'';
  var dis=disabled?' disabled':'';
  if(cfg.error||values===null){
    return '<span class="opvar-invalid">'+esc(cfg.error||'当前值无法解析，已保留原值')+'</span>'+
      '<input type="hidden"'+a+' data-op-module-attribute-value="'+kw+'" data-op-module-attribute-invalid="1" value="'+esc(raw)+'"'+dis+'>';
  }
  var keys=Object.keys(values);
  var h='<fieldset class="opvar-attribute" data-op-module-attribute="'+kw+'"'+dis+'>'+
    '<legend>'+esc(cfg.label||'初始属性加点')+'</legend>'+
    '<div class="opvar-hint">在基础属性上额外增加，不是最终属性值</div>'+
    '<input type="hidden"'+a+' data-op-module-attribute-value="'+kw+'" value="'+esc(JSON.stringify(values))+'">';
  if(!keys.length){
    h+='<div class="opvar-attribute-empty">请先在规则与玩法配置属性</div>';
  }else{
    keys.forEach(function(name){
      var unknown=cfg.options.indexOf(name)<0;
      h+='<div class="opvar-attribute-row" data-op-attribute-row="'+esc(String(name))+'">'+
        '<span class="opvar-attribute-name">'+esc(String(name))+
        (unknown?'<span class="opvar-hint">（不在当前目录）</span>':'')+'</span>'+
        '<input type="number" step="any" data-op-attribute-number="'+esc(String(name))+'" value="'+esc(String(values[name]))+'" aria-label="'+esc(String(name))+'">'+
        '<button type="button" data-op-attribute-remove="'+esc(String(name))+'">移除</button>'+
        '</div>';
    });
  }
  var rest=cfg.options.filter(function(name){return keys.indexOf(name)<0;});
  h+='<div class="opvar-attribute-add">'+
    '<select data-op-attribute-pick><option value="">请选择属性</option>';
  rest.forEach(function(name){h+='<option value="'+esc(String(name))+'">'+esc(String(name))+'</option>';});
  h+='</select>'+
    '<button type="button" data-op-attribute-add'+(!rest.length?' disabled':'')+'>添加</button>'+
    '</div>'+
    '<span class="opvar-hint" data-op-attribute-status="'+kw+'" role="status"></span></fieldset>';
  return h;
}
/* 提交开场属性加点：只替换 DOM，不保存、不写 VARS。 */
function opCommitModuleAttributes(fieldset,key,values){
  if(!fieldset)return false;
  var hidden=fieldset.querySelector('[data-op-module-attribute-value]');
  if(!hidden||fieldset.disabled)return false;
  var attr=null;
  if(hidden.hasAttribute('data-op-var-value'))attr='data-op-var-value="'+esc(hidden.getAttribute('data-op-var-value'))+'"';
  else if(hidden.hasAttribute('data-op-new-key'))attr='data-op-new-key="'+esc(hidden.getAttribute('data-op-new-key'))+'"';
  if(!attr)return false;
  var json=JSON.stringify(values);
  var html=opModuleAttributeHTML(key,json,attr,false);
  if(!html)return false;
  var holder=document.createElement('div');
  holder.innerHTML=html;
  var fresh=holder.firstElementChild;
  if(!fresh||fresh.tagName!=='FIELDSET'||!fieldset.parentNode)return false;
  fieldset.parentNode.replaceChild(fresh,fieldset);
  var nextHidden=fresh.querySelector('[data-op-module-attribute-value]');
  if(nextHidden){
    nextHidden.dispatchEvent(new Event('input',{bubbles:true}));
    nextHidden.dispatchEvent(new Event('change',{bubbles:true}));
  }
  return true;
}
/* 绑定开场模块属性加点交互：统一委托 click / change，只改 DOM，不保存。 */
function opBindModuleAttributes(){
  if(typeof window==='undefined'||typeof document==='undefined'||!window||!document)return;
  if(window.OP_MODULE_ATTRIBUTES_BOUND)return;
  window.OP_MODULE_ATTRIBUTES_BOUND=true;
  function warn(fieldset,msg){var box=fieldset&&fieldset.querySelector('[data-op-attribute-status]');if(box)box.textContent=msg;}
  function readState(fieldset){
    var hidden=fieldset.querySelector('[data-op-module-attribute-value]');
    var key=fieldset.getAttribute('data-op-module-attribute');
    var cfg=key?opModuleAttributeConfig(key):null;
    if(!hidden||!cfg||cfg.error)return null;
    var values=opModuleAttributeValues(hidden.value);
    if(!values||typeof values!=='object')return null;
    return {hidden:hidden,key:key,cfg:cfg,values:values};
  }
  function scanInvalid(fieldset){
    var invalid=[];
    var inputs=fieldset.querySelectorAll('[data-op-attribute-number]');
    for(var i=0;i<inputs.length;i++){
      var input=inputs[i];
      var ok=input.value!==''&&isFinite(Number(input.value));
      if(input.validity&&input.validity.badInput)ok=false;
      if(ok)input.removeAttribute('aria-invalid');
      else{input.setAttribute('aria-invalid','true');invalid.push(input);}
    }
    return invalid;
  }
  function commit(fieldset,state){
    if(opCommitModuleAttributes(fieldset,state.key,state.values))return true;
    warn(fieldset,'更新失败');
    return false;
  }
  document.addEventListener('click',function(e){
    var btn=e.target&&e.target.closest?e.target.closest('[data-op-attribute-add],[data-op-attribute-remove]'):null;
    if(!btn)return;
    e.preventDefault();
    var fieldset=btn.closest('fieldset[data-op-module-attribute]');
    if(!fieldset||fieldset.disabled)return;
    var state=readState(fieldset);
    if(!state){warn(fieldset,'属性数据缺失');return;}
    var invalid=scanInvalid(fieldset);
    var isRemove=btn.hasAttribute('data-op-attribute-remove');
    if(invalid.length){
      if(isRemove&&invalid.length===1&&btn.getAttribute('data-op-attribute-remove')===invalid[0].getAttribute('data-op-attribute-number')){
        // 只允许移除当前唯一的非法项，便于作者清掉错误输入。
      }else{
        fieldset.setAttribute('data-op-attribute-input-invalid','1');
        warn(fieldset,'请输入有效数字');
        return;
      }
    }
    fieldset.removeAttribute('data-op-attribute-input-invalid');
    if(isRemove){
      var removeKey=btn.getAttribute('data-op-attribute-remove');
      if(!Object.prototype.hasOwnProperty.call(state.values,removeKey))return;
      delete state.values[removeKey];
      commit(fieldset,state);
      return;
    }
    var select=fieldset.querySelector('select');
    var addKey=select?select.value:null;
    if(!addKey||!state.cfg.options||state.cfg.options.indexOf(addKey)<0)return;
    if(Object.prototype.hasOwnProperty.call(state.values,addKey))return;
    state.values[addKey]=0;
    commit(fieldset,state);
  });
  document.addEventListener('change',function(e){
    var input=e.target;
    if(!input||!input.matches||!input.matches('[data-op-attribute-number]'))return;
    var fieldset=input.closest('fieldset[data-op-module-attribute]');
    if(!fieldset||fieldset.disabled)return;
    var state=readState(fieldset);
    if(!state){warn(fieldset,'属性数据缺失');return;}
    var invalid=scanInvalid(fieldset);
    if(invalid.length){
      fieldset.setAttribute('data-op-attribute-input-invalid','1');
      warn(fieldset,'请输入有效数字');
      return;
    }
    fieldset.removeAttribute('data-op-attribute-input-invalid');
    var numKey=input.getAttribute('data-op-attribute-number');
    if(!numKey||!state.cfg.options||state.cfg.options.indexOf(numKey)<0){
      warn(fieldset,'该属性不在可选项中，请移除后重新选择');
      return;
    }
    state.values[numKey]=Number(input.value);
    state.hidden.value=JSON.stringify(state.values);
    var statusEls=fieldset.querySelectorAll('[data-op-attribute-status]');
    for(var si=0;si<statusEls.length;si++){statusEls[si].textContent='';}
    state.hidden.dispatchEvent(new Event('input',{bubbles:true}));
    state.hidden.dispatchEvent(new Event('change',{bubbles:true}));
  });
}
opBindModuleAttributes();
/* 开场选择项：只读配置与目录，不写值、不保存。 */
function opModuleChoiceConfig(key){
  var cfg;
  if(key==='主角_天赋')cfg={catalog:'天赋',label:'初始天赋',max:3};
  else if(key==='主角_功法')cfg={catalog:'功法',label:'初始功法',max:0};
  else if(key==='主角_物品')cfg={catalog:'物品',label:'初始物品',max:0};
  else return null;
  if(typeof 战斗模组页==='undefined'||!战斗模组页||typeof 战斗模组页.开场配置目录!=='function')return null;
  try{
    var 目录=战斗模组页.开场配置目录();
    if(!目录||!目录.能力||['cultivation','generic'].indexOf(目录.能力.模式)<0)return null;
    if(key==='主角_功法'&&!(目录.能力&&typeof 目录.能力.可用==='function'&&目录.能力.可用('功法')))return null;
    var arr=目录[cfg.catalog], options=[];
    if(Array.isArray(arr))arr.forEach(function(x){if(typeof x==='string'){x=x.trim();if(x&&options.indexOf(x)<0)options.push(x);}});
    return{key:key,catalog:cfg.catalog,label:cfg.label,max:cfg.max,options:options};
  }catch(e){
    return{key:key,catalog:cfg.catalog,label:cfg.label,max:cfg.max,options:[],error:'目录暂不可用，请核对规则与玩法设置'};
  }
}
function opModuleChoiceValues(value,key){var raw=value;if(typeof raw==='string'){var s=raw.trim();if(!s)return [];if(s.charAt(0)==='['){try{raw=JSON.parse(s);}catch(e){return null;}}else{raw=s.split(key==='主角_天赋'?/[、,，\/|]/:/[、,，|｜\s]+/);}}if(!Array.isArray(raw)||raw.some(function(x){return typeof x!=='string';}))return null;var out=[];raw.forEach(function(x){var n=x.trim();if(n&&out.indexOf(n)<0)out.push(n);});return out;}
/* 开场选择项渲染：只出 HTML，不绑定事件、不写 VARS。目录不可用或原值无法解析时保留原值，不丢选项。 */
function opModuleChoiceHTML(key,value,attr,disabled){
  var cfg=opModuleChoiceConfig(key);
  if(!cfg)return null;
  var selected=opModuleChoiceValues(value,key);
  var raw=typeof value==='string'?value:JSON.stringify(value==null?[]:value);
  if(raw==null)raw='';
  var kw=esc(String(key));
  var a=attr?' '+String(attr):'';
  var dis=disabled?' disabled':'';
  if(cfg.error||selected===null){
    return '<span class="opvar-invalid">'+esc(cfg.error||'当前值无法解析，已保留原值')+'</span>'+
      '<input type="hidden"'+a+' data-op-module-choice-value="'+kw+'" data-op-module-choice-invalid="1" value="'+esc(raw)+'"'+dis+'>';
  }
  var options=cfg.options.slice();
  selected.forEach(function(name){if(options.indexOf(name)<0)options.push(name);});
  var h='<fieldset class="opvar-choice" data-op-module-choice="'+kw+'"'+dis+'>'+
    '<legend>'+esc(cfg.label)+'</legend>'+
    '<input type="hidden"'+a+' data-op-module-choice-value="'+kw+'" value="'+esc(JSON.stringify(selected))+'"'+dis+'>';
  if(!options.length){
    h+='<div class="opvar-choice-empty">请先在规则与玩法中配置可选项目</div>';
  }else{
    options.forEach(function(name){
      var unknown=cfg.options.indexOf(name)<0;
      var on=selected.indexOf(name)>=0;
      h+='<label class="opvar-choice-item"><input type="checkbox" data-op-module-option value="'+esc(String(name))+'"'+
        (on?' checked':'')+(unknown?' data-op-module-unknown="1"':'')+'>'+
        esc(String(name))+(unknown?'<span class="opvar-hint">（不在当前目录）</span>':'')+'</label>';
    });
  }
  if(cfg.max>0)h+='<div class="opvar-hint">最多 '+esc(String(cfg.max))+' 项</div>';
  h+='<span class="opvar-hint" data-op-module-choice-status="'+kw+'" role="status"></span></fieldset>';
  return h;
}
/* 开场选择项事件：只回写本处 hidden 并派发 input / change，不写 VARS / OPENINGS、不保存。 */
function opBindModuleChoices(){
  if(typeof window==='undefined'||typeof document==='undefined')return;
  if(window.OP_MODULE_CHOICES_BOUND)return;
  window.OP_MODULE_CHOICES_BOUND=true;
  document.addEventListener('change',function(e){
    var target=e&&e.target;
    if(!target||typeof target.getAttribute!=='function')return;
    if(!target.matches||!target.matches('input[type="checkbox"][data-op-module-option]'))return;
    var fieldset=target.closest?target.closest('fieldset[data-op-module-choice]'):null;
    if(!fieldset)return;
    var hidden=fieldset.querySelector('[data-op-module-choice-value]');
    if(!hidden||hidden.disabled)return;
    var key=fieldset.getAttribute('data-op-module-choice');
    var cfg=opModuleChoiceConfig(key);
    var before=opModuleChoiceValues(hidden.value,key)||[];
    var boxes=[].slice.call(fieldset.querySelectorAll('input[type="checkbox"][data-op-module-option]'));
    var status=fieldset.querySelector('[data-op-module-choice-status]');
    function restore(text){
      boxes.forEach(function(box){box.checked=before.indexOf(box.value)>=0;});
      if(status)status.textContent=text||'';
    }
    if(!cfg||cfg.error||!Array.isArray(cfg.options)){
      restore((cfg&&cfg.error)||'选项目录暂不可用，请核对规则与玩法设置');
      return;
    }
    var checked=[];
    boxes.forEach(function(box){if(box.checked&&checked.indexOf(box.value)<0)checked.push(box.value);});
    var chosen=before.filter(function(name){return checked.indexOf(name)>=0;});
    checked.forEach(function(name){if(chosen.indexOf(name)<0)chosen.push(name);});
    if(target.checked&&cfg.options.indexOf(target.value)<0){
      restore('该项目已不在当前目录');
      return;
    }
    if(cfg.max>0&&chosen.length>cfg.max&&chosen.length>=before.length){
      restore('最多 '+cfg.max+' 项');
      return;
    }
    hidden.value=JSON.stringify(chosen);
    if(status){
      var unknown=chosen.some(function(name){return cfg.options.indexOf(name)<0;});
      status.textContent=unknown?'请移除不在当前目录的项目':'';
    }
    hidden.dispatchEvent(new Event('input',{bubbles:true}));
    hidden.dispatchEvent(new Event('change',{bubbles:true}));
  });
}
opBindModuleChoices();
/* Galgame 主角字段：新建的 Galgame 卡还没点过「日常 → 装进卡」时，
   VARS 里没有 主角_*，开场页没有可显示的字段。
   这里复用 关系阶段 的主角变量清单 / 确保变量，不另写一份定义；
   固定候选（性别四值 / 标签开放池）仍由系统定义出控件，自由文本保持自由输入。 */
function opGalgameProtagonistConfig() {
  if (opGalgamePresentation() !== 'galgame') return null;
  var R = (typeof 关系阶段 !== 'undefined' && 关系阶段) ? 关系阶段 : null;
  if (!R || typeof R.确保变量 !== 'function' || typeof R.读数据 !== 'function' ||
    typeof R.主角变量清单 !== 'function') return null;
  var data, list;
  try { data = R.读数据(); list = R.主角变量清单(data); } catch (e) { return null; }
  if (!Array.isArray(list) || !list.length) return null;
  var keys = [];
  list.forEach(function (x) {
    var key = String((x && x.名) || '').trim();
    if (key && keys.indexOf(key) < 0) keys.push(key);
  });
  if (!keys.length) return null;
  var have = {};
  opVarDefs().forEach(function (d) { if (d.key) have[d.key] = true; });
  if (!keys.some(function (k) { return !have[k]; })) return null;
  return { key: '__galgame_protagonist__', label: 'Galgame 主角字段（补齐并显示）', galgame: true, keys: keys, data: data };
}
/* 只在作者点选这个入口时补齐；补齐结果仍走变量声明，开场只加入显示。 */
function opApplyGalgameProtagonistPreset(openingIndex, preset) {
  var R = (typeof 关系阶段 !== 'undefined' && 关系阶段) ? 关系阶段 : null;
  if (!R || typeof R.确保变量 !== 'function' || !preset || !preset.keys) return false;
  /* 失败/冲突时，发起操作的作者不一定已展开新建区；
     同步写到选择器旁的本开场状态行，与选中普通字段的反馈位置一致。 */
  function 提示(text, bad) {
    if (typeof document === 'undefined' || !document) return;
    var msg = String(text == null ? '' : text);
    if (bad && typeof opInitialStatus === 'function') opInitialStatus(openingIndex, msg, true);
    var box = document.querySelector('[data-op-new-status="' + openingIndex + '"]');
    if (box) box.textContent = msg;
  }
  function 补齐() {
    var 果;
    try { 果 = R.确保变量([], preset.data, false); } catch (e) { 果 = { 错: (e && e.message) || String(e) }; }
    if (!果 || 果.错) { 提示((果 && 果.错) || '主角字段补齐失败', true); return false; }
    if (Array.isArray(果.冲突) && 果.冲突.length) {
      提示('同名变量类型不一致，请先在变量页处理：' + 果.冲突.join('；'), true);
      return false;
    }
    if (typeof document !== 'undefined' && document) refreshAllOpeningVarForms();
    var 加 = 0, 缺 = [];
    preset.keys.forEach(function (key) {
      var found = null;
      opVarDefs().some(function (d) { if (d.key === key) { found = d; return true; } return false; });
      if (!found || !addOpeningVarField(openingIndex, found.index)) { 缺.push(key); return; }
      加 += 1;
    });
    if (typeof document !== 'undefined' && document) refreshAllOpeningVarForms();
    var 建 = (Array.isArray(果.建) && 果.建.length) ? ('新建 ' + 果.建.length + ' 个变量；') : '';
    提示(建 + '已显示 ' + 加 + ' 个主角字段' + (缺.length ? '；未加入：' + 缺.join('、') : ''), 加 === 0 || 缺.length > 0);
    return 加 > 0 || !缺.length;
  }
  if (typeof R.载入阶段表 === 'function') {
    try { R.载入阶段表(补齐); return true; } catch (e) { return 补齐(); }
  }
  return 补齐();
}
/* 开场预设：仅读取作者模组字段，无保存或模式切换副作用。 */
function opModuleOpeningPresets(){
  var out=[];
  var s=(typeof CARDINFO!=='undefined'&&CARDINFO&&CARDINFO.战斗模组)?CARDINFO.战斗模组:null;
  if(s&&['cultivation','修仙','generic','通用'].indexOf(s.模式)>=0&&
    typeof 主角自建!=='undefined'&&typeof 主角自建.开场字段==='function'&&
    typeof 战斗包!=='undefined'&&typeof 战斗包.判能力==='function'&&
    typeof 战斗进卡!=='undefined'&&typeof 战斗进卡.选包==='function'){
    var basic;
    try{basic=主角自建.开场字段(战斗包.判能力({模式:s.模式,包:战斗进卡.选包(CARDINFO)}));}catch(e){basic=[];}
    if(Array.isArray(basic))out=out.concat(basic);
    ['主角_天赋','主角_功法','主角_物品'].forEach(function(key){
      var cfg=opModuleChoiceConfig(key);
      if(!cfg||cfg.error)return;
      out.push({key:key,label:cfg.label,type:'string',defaultValue:'[]',control:'multiple'});
    });
    var 属性点配置=opModuleAttributeConfig('主角_属性点');
    if(属性点配置&&!属性点配置.error){
      out.push({key:'主角_属性点',label:属性点配置.label,type:'string',defaultValue:'{}',control:'attributes'});
    }
  }
  var galgame=opGalgameProtagonistConfig();
  if(galgame)out.push(galgame);
  return out;
}
/* 新建变量表单：只负责出 HTML；保存事件见 opBindNewVariableSave。 */
function opNewVariableHTML(openingIndex) {
  var idx = esc(String(openingIndex));
  var draft = opNewVariableDraft(openingIndex) || {
    title: '', objectId: '', type: 'string', defaultValue: '', choices: '', open: false
  };
  var type = String(draft.type == null ? '' : draft.type);
  return '<details class="opnew"' + (draft.open ? ' open' : '') + '>' +
    '<summary class="opnew-summary">新建自定义变量（作品级）</summary>' +
    '<div class="opnew-hint" style="padding:0 12px 6px">变量属于整张作品；这里只把初始值加进这条开场。' +
      opHelp('new-var-' + openingIndex, '【用途】在整张作品里新建变量，再把这个变量在本开场的初始值加进来。' +
        '【玩家看到什么】选了这条开场的玩家，会从你填的初始值开始；其他开场不受影响。' +
        '【填写方式与依赖】变量属于作品级、全卡共享，分组只决定它在变量树里的位置；标题和默认值可自由填写（固定选项只用于数字 / 文字变量，每行一个）。保存后可回到变量页继续维护这条变量。') + '</div>' +
    '<div class="opnew-form" data-op-new-form="' + idx + '">' +
      '<label class="opnew-field"><span>标题</span>' +
        '<input type="text" class="opvar-input" data-op-new-key="title" placeholder="变量标题" value="' + esc(draft.title) + '"></label>' +
      '<label class="opnew-field"><span>分组</span>' +
        '<select class="opvar-input" data-op-new-key="objectId">' + opNewVariableGroupOptionsHTML(draft.objectId) + '</select></label>' +
      '<label class="opnew-field"><span>类型</span>' +
        '<select class="opvar-input" data-op-new-key="type">' +
          '<option value="number"' + (type === 'number' ? ' selected' : '') + '>数字</option>' +
          '<option value="string"' + (type === 'string' ? ' selected' : '') + '>文字</option>' +
          '<option value="boolean"' + (type === 'boolean' ? ' selected' : '') + '>是或否</option>' +
          '<option value="array"' + (type === 'array' ? ' selected' : '') + '>列表</option>' +
        '</select></label>' +
      '<label class="opnew-field"><span>默认值</span>' +
        '<span data-op-new-default>' + opNewVariableDefaultHTML(draft.type, draft.defaultValue, draft.choices, draft.objectId ? '' : draft.title) + '</span></label>' +
      '<label class="opnew-field"' + (type === 'boolean' || type === 'array' ? ' hidden' : '') + '><span>固定选项</span>' +
        '<textarea class="opvar-input" rows="3" data-op-new-key="choices" placeholder="每行一个">' + esc(draft.choices) + '</textarea>' +
        '<span class="opnew-hint">每行一个，仅数字 / 文字变量使用</span></label>' +
      '<div class="opnew-actions">' +
        (draft.needsReload
          ? '<button type="button" class="rbtn" data-op-new-save="' + idx + '" disabled>请重新加载后核对</button>'
          : '<button type="button" class="rbtn" data-op-new-save="' + idx + '">保存并添加</button>') +
        '<span class="opnew-status" data-op-new-status="' + idx + '">' +
          (draft.needsReload ? '服务端已保存，请重新加载对应工程核对' : '') + '</span>' +
      '</div>' +
    '</div></details>';
}
/* ============================================================
   新建变量表单的未保存草稿
   ------------------------------------------------------------
   表单折叠 / 重绘（切类型会重画默认值控件）不该丢掉作者已经填的
   标题、分组、类型、默认值、固定选项。草稿按开场对象存进 WeakMap，
   不写进卡。索引只用于当前界面事件，映射时仍以原开场对象为键 ——
   重载 / 替换开场后旧草稿自然作废。
   ============================================================ */
var OP_NEW_VAR_DRAFT = new WeakMap();
function opNewVariableDraft(index) {
  var o = ((typeof OPENINGS !== 'undefined' && OPENINGS.items) || [])[index];
  if (!o) return null;
  var d = OP_NEW_VAR_DRAFT.get(o);
  if (d) return d;
  d = {
    title: '',
    objectId: '',
    type: 'string',
    defaultValue: '',
    choices: '',
    open: false
  };
  OP_NEW_VAR_DRAFT.set(o, d);
  return d;
}
/* 草稿签名只覆盖会被保存的内容字段；展开 / 折叠不是内容，
   不该让一份已经落盘的草稿因为顺手收起表单而继续留着。 */
function opNewVariableDraftSignature(d) {
  if (!d) return '';
  return JSON.stringify([
    String(d.title == null ? '' : d.title),
    String(d.objectId == null ? '' : d.objectId),
    String(d.type == null ? '' : d.type),
    String(d.defaultValue == null ? '' : d.defaultValue),
    String(d.choices == null ? '' : d.choices)
  ]);
}
/* 新建变量表单草稿：input / change 用捕获阶段，保证在「类型 change
   重画默认值控件」之前先把其他字段的当前值抄进草稿；toggle 记录展开态。 */
function opBindNewVariableDraft() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_NEW_VAR_DRAFT_BOUND) return;
  window.OP_NEW_VAR_DRAFT_BOUND = true;
  function 记草稿(form) {
    if (!form) return;
    var openingIndex = Number(form.getAttribute('data-op-new-form'));
    if (!isFinite(openingIndex)) return;
    var d = opNewVariableDraft(openingIndex);
    if (!d) return;
    ['title', 'objectId', 'type', 'defaultValue', 'choices'].forEach(function (key) {
      var el = form.querySelector('[data-op-new-key="' + key + '"]');
      if (el) d[key] = String(el.value == null ? '' : el.value);
    });
  }
  function 捕获字段(e) {
    var target = e && e.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    var form = target.closest ? target.closest('[data-op-new-form]') : null;
    if (!form) return;
    记草稿(form);
  }
  document.addEventListener('input', 捕获字段, true);
  document.addEventListener('change', 捕获字段, true);
  document.addEventListener('toggle', function (e) {
    var target = e && e.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    var form = target.closest ? target.closest('[data-op-new-form]') : null;
    if (!form) return;
    /* toggle 只在 <details> 上冒（这里 target 就是它）；确认不是内层别的 details。 */
    var details = form.closest ? form.closest('details') : null;
    if (!details || details !== target) return;
    var openingIndex = Number(form.getAttribute('data-op-new-form'));
    if (!isFinite(openingIndex)) return;
    var d = opNewVariableDraft(openingIndex);
    if (d) d.open = !!details.open;
  }, true);
}
opBindNewVariableDraft();
/* 新建变量表单：类型 / 固定选项变化时只重绘默认值控件。
   走 document 级 change 委托，避免表单重绘后逐个绑定；window 守卫防重复。 */
function opBindNewVariableChange() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_NEW_VAR_CHANGE_BOUND) return;
  window.OP_NEW_VAR_CHANGE_BOUND = true;
  document.addEventListener('change', function (e) {
    var target = e && e.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    if (!target.hasAttribute('data-op-new-key')) return;
    var key = target.getAttribute('data-op-new-key');
    if (key !== 'type' && key !== 'choices' && key !== 'title' && key !== 'objectId') return;
    var form = target.closest ? target.closest('[data-op-new-form]') : null;
    if (!form) return;
    var typeEl = form.querySelector('[data-op-new-key="type"]');
    var choicesEl = form.querySelector('[data-op-new-key="choices"]');
    var titleEl = form.querySelector('[data-op-new-key="title"]');
    var objectIdEl = form.querySelector('[data-op-new-key="objectId"]');
    var defaultEl = form.querySelector('[data-op-new-default]');
    if (!typeEl || !choicesEl || !defaultEl) return;
    var current = defaultEl.querySelector('[data-op-new-key="defaultValue"]');
    var oldValue = current ? current.value : '';
    var 新HTML = opNewVariableDefaultHTML(typeEl.value, oldValue, choicesEl.value,
      objectIdEl && objectIdEl.value ? '' : (titleEl ? titleEl.value : ''));
    /* 标题/分组只影响默认值控件是否需要换成模组下拉；自由标题仍生成同一个文本框。
       无条件重绘会在作者从标题点进默认值时替换掉刚被点中的节点，点击和输入一起丢失。
       只有控件真的变化时才重绘。 */
    if (defaultEl.innerHTML !== 新HTML) defaultEl.innerHTML = 新HTML;
    var label = choicesEl.closest ? choicesEl.closest('label') : null;
    if (label) label.hidden = typeEl.value === 'boolean' || typeEl.value === 'array';
  });
}
opBindNewVariableChange();
/* 兼容旧标记：若页面仍留有「模组初始字段」下拉，统一走同一个预填函数。 */
function opBindModuleOpeningPresets() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_MODULE_PRESET_BOUND) return;
  window.OP_MODULE_PRESET_BOUND = true;
  document.addEventListener('change', function (e) {
    var target = e && e.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    if (!target.hasAttribute('data-op-module-preset')) return;
    var idx = Number(target.getAttribute('data-op-module-preset'));
    if (!isFinite(idx) || !OPENINGS.items[idx]) return;
    var preset = null;
    opModuleOpeningPresets().forEach(function (p) {
      if (!preset && p && p.key === target.value) preset = p;
    });
    if (!preset) return;
    opPrefillModulePreset(idx, preset);
    try { target.value = ''; } catch (e) {}
  });
}
opBindModuleOpeningPresets();
/* 判断节点是否仍挂在文档上；兼容没有 isConnected 的旧 DOM。 */
function opNodeConnected(el) {
  if (!el) return false;
  if (typeof el.isConnected === 'boolean') return el.isConnected;
  var doc = el.ownerDocument || (typeof document !== 'undefined' ? document : null);
  return !!(doc && doc.documentElement && doc.documentElement.contains &&
    doc.documentElement.contains(el));
}
/* 新建变量表单：保存并添加。
   走 document 级 click 委托，window 守卫防重复绑定。
   只有 createAuthorVariable 确认落盘、且原开场与工程都没变时，
   才把新变量加进本条开场的表单并刷新；成功之前不动表单。 */
function opBindNewVariableSave() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_NEW_VAR_SAVE_BOUND) return;
  window.OP_NEW_VAR_SAVE_BOUND = true;
  document.addEventListener('click', async function (e) {
    var target = e && e.target;
    if (!target || typeof target.getAttribute !== 'function') return;
    var btn = target.closest ? target.closest('[data-op-new-save]') : null;
    if (!btn || btn.disabled) return;
    var form = btn.closest ? btn.closest('[data-op-new-form]') : null;
    if (!form) return;
    var openingIndex = Number(btn.getAttribute('data-op-new-save'));
    if (!isFinite(openingIndex)) return;
    var opening = OPENINGS.items[openingIndex];
    if (!opening) return;
    if (opNewVariableDraft(openingIndex).needsReload) return;

    /* 记下发起保存时的工程与库，await 返回后核对，别把旧工程的结果报成当前工程。 */
    var 原工程 = (typeof STORE !== 'undefined' && STORE) ? STORE.project : '';
    var 原库 = (typeof STORE !== 'undefined' && STORE) ? STORE.vault : '';

    var titleEl = form.querySelector('[data-op-new-key="title"]');
    var objectIdEl = form.querySelector('[data-op-new-key="objectId"]');
    var typeEl = form.querySelector('[data-op-new-key="type"]');
    var defaultEl = form.querySelector('[data-op-new-key="defaultValue"]');
    var choicesEl = form.querySelector('[data-op-new-key="choices"]');
    var statusEl = form.querySelector('[data-op-new-status]');
    var type = typeEl ? typeEl.value : 'string';

    function 提示(text) {
      if (OPENINGS.items[openingIndex] !== opening || !STORE || STORE.project !== 原工程 || STORE.vault !== 原库) return;
      var box = statusEl;
      if (!opNodeConnected(box)) {
        box = document.querySelector('[data-op-new-status="' + openingIndex + '"]');
      }
      if (box) box.textContent = String(text == null ? '' : text);
    }

    if (statusEl) statusEl.textContent = '';

    var defaultValue;
    if (type === 'array') {
      var arrayText = defaultEl ? String(defaultEl.value == null ? '' : defaultEl.value) : '';
      /* 整个框为空 = 空数组；否则一行一项文字。 */
      defaultValue = arrayText === '' ? [] : arrayText.split(/\r?\n/);
    } else if (type === 'boolean') {
      defaultValue = !!(defaultEl && defaultEl.value === 'true');
    } else {
      defaultValue = defaultEl ? String(defaultEl.value == null ? '' : defaultEl.value) : '';
    }

    /* 模组开场字段（选择项）：以标题为键取配置与目录，校验通过后再存 JSON。 */
    if (defaultEl && defaultEl.hasAttribute('data-op-module-choice-value')) {
      if (defaultEl.hasAttribute('data-op-module-choice-invalid')) {
        提示('当前模组字段不可用或初始值格式有误');
        return;
      }
      var 模组键 = titleEl ? String(titleEl.value == null ? '' : titleEl.value) : '';
      var 模组配置 = opModuleChoiceConfig(模组键);
      var 模组项 = opModuleChoiceValues(defaultValue, 模组键);
      if (!模组配置 || 模组配置.error || 模组项 === null) {
        提示('当前模组字段不可用或初始值格式有误');
        return;
      }
      if (模组配置.max && 模组项.length > 模组配置.max) {
        提示('最多 ' + 模组配置.max + ' 项');
        return;
      }
      var 模组选项 = Array.isArray(模组配置.options) ? 模组配置.options : [];
      if (模组项.some(function (name) { return 模组选项.indexOf(name) < 0; })) {
        提示('请先移除不在当前目录的项目');
        return;
      }
      defaultValue = JSON.stringify(模组项);
    }

    /* 开场属性点：字段集内名称 / 数值有误，或键不在当前目录时拒绝保存。 */
    if (defaultEl && defaultEl.hasAttribute('data-op-module-attribute-value')) {
      var 属性框 = defaultEl.closest ? defaultEl.closest('fieldset') : null;
      var 属性无效 = !属性框 || 属性框.hasAttribute('data-op-attribute-input-invalid') ||
        defaultEl.hasAttribute('data-op-module-attribute-invalid');
      if (属性框 && !属性无效) {
        var 数值输入 = 属性框.querySelectorAll('input[type="number"]');
        for (var ai = 0; ai < 数值输入.length; ai++) {
          var 数值原文 = String(数值输入[ai].value == null ? '' : 数值输入[ai].value).trim();
          if (数值原文 === '' || !isFinite(Number(数值原文)) || (数值输入[ai].validity && 数值输入[ai].validity.badInput)) {
            属性无效 = true;
            break;
          }
        }
      }
      var 属性键 = titleEl ? String(titleEl.value == null ? '' : titleEl.value) : '';
      var 属性配置 = opModuleAttributeConfig(属性键);
      var 属性值 = opModuleAttributeValues(defaultValue);
      if (属性无效 || !属性配置 || 属性配置.error || 属性值 === null) {
        提示('请检查初始属性名称和数值');
        return;
      }
      var 属性目录 = Array.isArray(属性配置.options) ? 属性配置.options : [];
      if (Object.keys(属性值).some(function (name) { return 属性目录.indexOf(name) < 0; })) {
        提示('请先移除不在当前目录的属性');
        return;
      }
      defaultValue = JSON.stringify(属性值);
    }

    var spec = {
      title: titleEl ? String(titleEl.value == null ? '' : titleEl.value) : '',
      objectId: objectIdEl ? String(objectIdEl.value == null ? '' : objectIdEl.value) : '',
      type: type,
      defaultValue: defaultValue
    };

    /* 固定选项只对数字 / 文字两种类型有意义；按行过滤纯空行。 */
    var choicesText = choicesEl ? String(choicesEl.value == null ? '' : choicesEl.value) : '';
    var 选项行 = choicesText.split(/\r?\n/).filter(function (line) {
      return String(line).trim() !== '';
    });
    if (type === 'number') {
      var 数字选项 = [];
      for (var ci = 0; ci < 选项行.length; ci++) {
        var 数 = Number(选项行[ci]);
        if (!isFinite(数)) {
          提示('固定选项第 ' + (ci + 1) + ' 项不是有效数字：' + 选项行[ci]);
          return;
        }
        数字选项.push(数);
      }
      if (数字选项.length) spec['固定选项'] = 数字选项;
    } else if (type === 'string') {
      if (选项行.length) spec['固定选项'] = 选项行;
    }

    /* 保存中禁用整张表单，防止重复提交；finally 只碰仍挂在文档上的旧按钮。 */
    var 原控件 = [];
    var controls = form.querySelectorAll('input, select, textarea, button');
    for (var k = 0; k < controls.length; k++) {
      原控件.push({ el: controls[k], disabled: !!controls[k].disabled });
    }
    btn.disabled = true;
    btn.textContent = '保存中…';
    for (var m = 0; m < controls.length; m++) controls[m].disabled = true;

    /* 保存是异步的；先记下发起时的草稿签名。成功后只有草稿仍是这一份
       才清，保存期间新填入的内容不能被顺手清掉；失败一概不清。 */
    var 原草稿签名 = opNewVariableDraftSignature(OP_NEW_VAR_DRAFT.get(opening));

    var 结果;
    try {
      结果 = await createAuthorVariable(spec);
    } catch (err) {
      结果 = { ok: false, error: (err && err.message) || String(err == null ? '未知错误' : err) };
    } finally {
      /* 表单可能已被别处重绘：只恢复仍挂在文档上的控件。 */
      for (var r = 0; r < 原控件.length; r++) {
        if (opNodeConnected(原控件[r].el)) 原控件[r].el.disabled = 原控件[r].disabled;
      }
      /* 旧按钮一旦脱离文档就不再碰它，避免误改新表单里的按钮。 */
      if (opNodeConnected(btn)) {
        btn.disabled = false;
        btn.textContent = '保存并添加';
      }
    }

    if (!结果 || 结果.ok !== true) {
      提示((结果 && 结果.error) || '保存失败');
      if (结果 && (结果.saved || 结果.conflict) && OPENINGS.items[openingIndex] === opening && STORE.project === 原工程 && STORE.vault === 原库) {
        opNewVariableDraft(openingIndex).needsReload = true;
        if (opNodeConnected(btn)) {
          btn.disabled = true;
          btn.textContent = '请重新加载后核对';
        }
      }
      return;
    }

    var 当前工程 = (typeof STORE !== 'undefined' && STORE) ? STORE.project : '';
    var 当前库 = (typeof STORE !== 'undefined' && STORE) ? STORE.vault : '';
    if (OPENINGS.items[openingIndex] !== opening || 当前工程 !== 原工程 || 当前库 !== 原库) {
      提示('变量已创建，但工程或开场已变化，未自动加入当前表单，请刷新后核对');
      return;
    }

    var 已添加 = addOpeningVarField(openingIndex, 结果.index);
    if (opNewVariableDraftSignature(OP_NEW_VAR_DRAFT.get(opening)) === 原草稿签名) {
      OP_NEW_VAR_DRAFT.delete(opening);
    }
    refreshAllOpeningVarForms();
    var 新状态 = document.querySelector('[data-op-new-status="' + openingIndex + '"]');
    if (新状态) {
      /* 重绘后表单会折叠，重新展开才看得见这条提示。 */
      var 新表单 = 新状态.closest ? 新状态.closest('details') : null;
      if (新表单) 新表单.open = true;
      新状态.textContent = 已添加 ? '已创建并添加' : '变量已创建，但未能加入当前表单，请刷新后核对';
    }
  });
}
opBindNewVariableSave();
function renderOpeningVarForm(o, openingIndex) {
  var defs = opVarDefs();
  if (opPokemonModule() && o.pokemon) defs = defs.filter(function (d) { return d.key !== '队伍_档'; });
  var shown = defs.filter(function (d) { return opVarFieldSelected(o, d); });
  var h = opVarFieldPickerHTML(o, openingIndex, defs) + opNewVariableHTML(openingIndex);
  var undoRecord = opVarRestoreRecord(o);
  if (undoRecord) {
    h += '<div class="opvar-state" data-op-var-undo-bar="' + openingIndex + '">' +
      '已恢复「' + esc(undoRecord.name || undoRecord.key) + '」为作品默认，这一行已收起。' +
      '<button type="button" class="rbtn tiny ghost" data-op-var-undo="' + openingIndex + '">撤销</button></div>';
  }
  if (!shown.length) {
    h += '<div class="opvar-empty">还没有选择变量。从上方「添加初始值」里选本卡现有变量或当前包初始字段；' +
      '已经设置过的变量会自动显示在这里。</div>';
  } else {
    h += '<div class="opvar-list">' + shown.map(function (d) {
      return opVarRowHTML(o, openingIndex, d, defs);
    }).join('') + '</div>';
  }
  return h;
}
function refreshOpeningVarForm(openingIndex) {
  var box = document.querySelector('[data-op-var-list="' + openingIndex + '"]');
  var o = OPENINGS.items[openingIndex];
  if (box && o) box.innerHTML = renderOpeningVarForm(o, openingIndex);
}
/* 新变量建好后，别的开场那几份「显示变量」下拉还是旧的 ——
   第 2 条开场会看不到刚在战斗包字段里建出来的变量，只能整页刷新。
   变量声明是整卡共享的，所以在新建成功后把所有开场的表单一起重画。
   各开场自己的覆盖值仍在 o.vars 里；未应用的草稿也在 WeakMap 里，
   不会因为重画丢掉。 */
function refreshAllOpeningVarForms() {
  var items = (typeof OPENINGS !== 'undefined' && OPENINGS && Array.isArray(OPENINGS.items)) ? OPENINGS.items : [];
  for (var i = 0; i < items.length; i++) {
    refreshOpeningVarForm(i);
    syncOpeningVarsEditor(i);
  }
}
function syncOpeningVarsEditor(openingIndex) {
  var o = OPENINGS.items[openingIndex];
  var ta = document.querySelector('textarea[data-op-vars="' + openingIndex + '"]');
  if (o && ta) ta.value = opVarsEditorText(o);
  opVarsRefreshStatus(openingIndex);
}
/* 「恢复作品默认」/「撤销」只走开场自己的委托，不改 app.js 的原有分支。
   恢复后立即按现有开场保存模式落盘；失败由顶部保存状态统一提示。 */
function opBindOpeningVarRestore() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.OP_VAR_RESTORE_BOUND) return;
  window.OP_VAR_RESTORE_BOUND = true;
  function 保存() {
    if (typeof STORE === 'undefined' || !STORE || typeof STORE.saveOpenings !== 'function') return;
    try { STORE.saveOpenings().catch(function () {}); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var t = e && e.target;
    if (!t || typeof t.closest !== 'function') return;
    var restore = t.closest('[data-op-var-restore]');
    if (restore) {
      e.preventDefault();
      var pos = String(restore.getAttribute('data-op-var-restore') || '').split(':');
      var openingIndex = parseInt(pos[0], 10);
      var variableIndex = parseInt(pos[1], 10);
      if (!isFinite(openingIndex) || !isFinite(variableIndex)) return;
      if (!restoreOpeningVarDefault(openingIndex, variableIndex)) {
        if (typeof 说一句 === 'function') 说一句('这项没有可恢复的本开场覆盖。');
        return;
      }
      refreshOpeningVarForm(openingIndex);
      syncOpeningVarsEditor(openingIndex);
      保存();
      return;
    }
    var undo = t.closest('[data-op-var-undo]');
    if (undo) {
      e.preventDefault();
      var undoIndex = parseInt(undo.getAttribute('data-op-var-undo'), 10);
      if (!isFinite(undoIndex)) return;
      var result = undoRestoreOpeningVarDefault(undoIndex);
      if (result && result.ok) {
        refreshOpeningVarForm(undoIndex);
        syncOpeningVarsEditor(undoIndex);
        保存();
      } else if (typeof 说一句 === 'function') {
        说一句((result && result.error) || '撤销失败');
      }
      return;
    }
  });
}
opBindOpeningVarRestore();
function setOpeningVarMode(openingIndex, variableIndex, mode) {
  var ref = opVarRef(openingIndex, variableIndex);
  if (!ref) return false;
  var key = ref.d.key;
  if (mode === 'custom') {
    /* 已存在的覆盖（包括旧卡里的非法值）原样保护，不因为再点一次而改写。 */
    if (opHasVar(ref.o, key)) return true;
    var defaultValue = opCopyValue(opDefaultValue(ref.d.v));
    if (opVarAllowedChoiceValue(ref.d, defaultValue) === false) {
      if (typeof 说一句 === 'function') {
        说一句('默认值「' + opValueLabel(defaultValue) + '」不在合法选项中，请先选一个合法值再设置为「本开场设置」');
      }
      return false;
    }
    opEnsureVars(ref.o)[key] = defaultValue;
    var pendingRestore = opVarRestoreRecord(ref.o);
    if (pendingRestore && pendingRestore.key === key) OP_VAR_RESTORE.delete(ref.o);
  } else if (ref.o.vars && typeof ref.o.vars === 'object') {
    delete ref.o.vars[key];
  }
  return true;
}
function setOpeningVarValue(openingIndex, variableIndex, raw) {
  var ref = opVarRef(openingIndex, variableIndex);
  if (!ref || !opHasVar(ref.o, ref.d.key)) return false;
  var value;
  var kind = opControlKind(ref.d, true, ref.o.vars[ref.d.key]);
  if (kind === 'number') {
    if (raw === '' || !isFinite(Number(raw))) return false;
    value = Number(raw);
  } else if (kind === 'boolean') {
    value = raw === true || raw === 'true';
  } else if (kind === 'array') {
    if (!Array.isArray(raw)) return false;
    value = raw;
  } else {
    value = String(raw == null ? '' : raw);
  }
  if (opVarAllowedChoiceValue(ref.d, value) === false) return false;
  ref.o.vars[ref.d.key] = value;
  return true;
}
/* 深拷贝 JSON 值：直接传入数组/对象时不能把调用方的引用存进开场变量。 */
function opCloneJSONValue(value) {
  if (Array.isArray(value)) return value.map(opCloneJSONValue);
  if (value && typeof value === 'object') {
    var out = {};
    Object.keys(value).forEach(function (k) { out[k] = opCloneJSONValue(value[k]); });
    return out;
  }
  return value;
}
/* 按数组项当前的 JSON 类型解析输入。非法返回 { ok:false }，不改原数组；
   数字空文本不当 0，数组/对象必须 JSON.parse 后与原类型一致。 */
function opParseArrayItemValue(current, raw) {
  if (current === null) {
    if (raw === null) return { ok: true, value: null };
    if (typeof raw === 'string' && raw.trim() === 'null') return { ok: true, value: null };
    return { ok: false };
  }
  if (typeof current === 'string') {
    if (typeof raw !== 'string') return { ok: false };
    return { ok: true, value: raw };
  }
  if (typeof current === 'number') {
    var n = NaN;
    if (typeof raw === 'number') n = raw;
    else if (typeof raw === 'string' && raw.trim() !== '') n = Number(raw.trim());
    else return { ok: false };
    if (!isFinite(n)) return { ok: false };
    return { ok: true, value: n };
  }
  if (typeof current === 'boolean') {
    if (typeof raw === 'boolean') return { ok: true, value: raw };
    if (typeof raw === 'string') {
      var t = raw.trim().toLowerCase();
      if (t === 'true') return { ok: true, value: true };
      if (t === 'false') return { ok: true, value: false };
    }
    return { ok: false };
  }
  if (Array.isArray(current)) {
    var arr = null;
    if (Array.isArray(raw)) arr = raw;
    else if (typeof raw === 'string') {
      try { arr = JSON.parse(raw); } catch (e) { return { ok: false }; }
    }
    if (!Array.isArray(arr)) return { ok: false };
    return { ok: true, value: opCloneJSONValue(arr) };
  }
  if (current && typeof current === 'object') {
    var obj = null;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) obj = raw;
    else if (typeof raw === 'string') {
      try { obj = JSON.parse(raw); } catch (e) { return { ok: false }; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false };
    return { ok: true, value: opCloneJSONValue(obj) };
  }
  return { ok: false };
}
function setOpeningVarArrayItem(openingIndex, variableIndex, itemIndex, raw) {
  var ref = opVarRef(openingIndex, variableIndex);
  if (!ref || !opHasVar(ref.o, ref.d.key)) return false;
  var items = opArrayItems(ref.o.vars[ref.d.key]);
  if (itemIndex < 0 || itemIndex >= items.length) return false;
  var parsed = opParseArrayItemValue(items[itemIndex], raw);
  if (!parsed.ok) return false;
  items[itemIndex] = parsed.value;
  ref.o.vars[ref.d.key] = items;
  return true;
}
function addOpeningVarArrayItem(openingIndex, variableIndex) {
  var ref = opVarRef(openingIndex, variableIndex);
  if (!ref || !opHasVar(ref.o, ref.d.key)) return false;
  var items = opArrayItems(ref.o.vars[ref.d.key]);
  items.push('');
  ref.o.vars[ref.d.key] = items;
  return true;
}
function removeOpeningVarArrayItem(openingIndex, variableIndex, itemIndex) {
  var ref = opVarRef(openingIndex, variableIndex);
  if (!ref || !opHasVar(ref.o, ref.d.key)) return false;
  var items = opArrayItems(ref.o.vars[ref.d.key]);
  if (itemIndex < 0 || itemIndex >= items.length) return false;
  items.splice(itemIndex, 1);
  ref.o.vars[ref.d.key] = items;
  return true;
}

function opPartyPlain(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function opPartyMalformed(p){
  if(p===undefined)return false;
  if(!opPartyPlain(p))return true;
  var player=p.player;
  if(!opPartyPlain(player)||typeof player.entryId!=='string'||!player.entryId.trim())return true;
  if(!Array.isArray(p.companions))return true;
  for(var i=0;i<p.companions.length;i++){
    var 档=p.companions[i];
    if(!opPartyPlain(档)||typeof 档.entryId!=='string'||!档.entryId.trim())return true;
  }
  return false;
}
function opPartyRoster(){
  try{
    if(typeof CARDINFO==='undefined'||!CARDINFO||!CARDINFO.战斗模组)return null;
    if(typeof 战斗模组判据==='undefined'||!战斗模组判据||typeof 战斗模组判据.有战斗模组!=='function'||!战斗模组判据.有战斗模组(CARDINFO))return null;
    var s=CARDINFO.战斗模组;
    if(!opPartyPlain(s)||s.启用===false||!Array.isArray(s.队伍))return null;
    var 判能力=typeof 战斗包!=='undefined'&&战斗包&&战斗包.判能力;
    if(typeof 判能力!=='function'||typeof 战斗模组判据.世界战斗模式!=='function')return null;
    var 原模式=typeof s.模式==='string'?s.模式.trim():'';
    if(s.模式!=null&&typeof s.模式!=='string')return null;
    var 卡判=原模式?判能力({模式:s.模式}):{模式:'pokemon'};
    if(!卡判||typeof 卡判.模式!=='string'||!卡判.模式)return null;
    var 卡模式=卡判.模式;
    var 世界原模式=战斗模组判据.世界战斗模式(s),世界模式=null;
    if(世界原模式!==undefined){
      if(typeof 世界原模式!=='string'||!世界原模式.trim())return null;
      var 世判=判能力({模式:世界原模式});
      if(!世判||typeof 世判.模式!=='string'||!世判.模式)return null;
      世界模式=世判.模式;
    }
    if(世界模式&&原模式&&(世界模式==='pokemon')!==(卡模式==='pokemon'))return null;
    var 实际模式=世界模式||卡模式;
    if(实际模式!=='generic'&&实际模式!=='通用'&&实际模式!=='cultivation'&&实际模式!=='修仙')return null;
    var 数=Object.create(null),i,档;
    for(i=0;i<s.队伍.length;i++){档=s.队伍[i];if(opPartyPlain(档)&&typeof 档.词条ID==='string'&&档.词条ID.trim())数[档.词条ID]=(数[档.词条ID]||0)+1;}
    var 出=[];for(i=0;i<s.队伍.length;i++){档=s.队伍[i];if(!opPartyPlain(档)||typeof 档.词条ID!=='string'||!档.词条ID.trim()||数[档.词条ID]!==1||typeof 档.名!=='string'||!档.名.trim())continue;出.push(档);}
    return 出;
  }catch(e){return null;}
}
function opParty选(list,id){
  if(typeof id!=='string'||!id.trim())return {error:'entryId 必须是非空字符串'};
  for(var i=0;i<list.length;i++)if(list[i].词条ID===id)return {档:list[i]};
  return {error:'人物档不存在：'+id};
}
function opParty撞(list,选,引,跳){
  var 我=选.档.个体ID||选.档.词条ID;
  for(var i=0;i<引.length;i++){
    if(i===跳)continue;
    var r=引[i];
    if(!opPartyPlain(r)||typeof r.entryId!=='string'||!r.entryId.trim())continue;
    if(r.entryId===选.档.词条ID)return 'party 重复引用：'+选.档.词条ID;
    var f=opParty选(list,r.entryId);
    if(f.error)continue;
    var 他=f.档.个体ID||f.档.词条ID;
    if(他===我)return 'party 人物身份重复：'+我;
  }
  return '';
}
function opParty完(变了){
  if(!变了)return {ok:true};
  if(typeof STORE==='undefined'||!STORE||typeof STORE.scheduleOpeningsSave!=='function')return {ok:false,error:'保存接口不可用'};
  try{STORE.scheduleOpeningsSave();}
  catch(e){
    var 信=e&&e.message?e.message:String(e);
    try{
      if(typeof opOpeningSaveState==='function'){
        var 记=opOpeningSaveState();
        记.status='error';
        记.message='保存调度失败：'+信;
        if(typeof opRefreshOpeningSaveStatus==='function')opRefreshOpeningSaveStatus();
      }
    }catch(_){}
    return {ok:false,error:'保存调度失败：'+信};
  }
  return {ok:true};
}
function opPartyCommit(o,action,index,value){
  if(typeof OPENINGS==='undefined'||!OPENINGS||!Array.isArray(OPENINGS.items)||OPENINGS.items.indexOf(o)<0)return {ok:false,error:'开场不在当前 OPENINGS.items'};
  if(action==='inherit'){
    if(Object.prototype.hasOwnProperty.call(o,'party')){delete o.party;return opParty完(true);}
    return opParty完(false);
  }
  var p=o.party,错;
  if(action==='remove'){
    if(!opPartyPlain(p)||!Array.isArray(p.companions)||typeof index!=='number'||index%1!==0||index<0||index>=p.companions.length)return {ok:false,error:'同行下标无效'};
    p.companions.splice(index,1);return opParty完(true);
  }
  if(action==='field'){
    if(!opPartyPlain(value)||typeof value.key!=='string'||!value.key.trim())return {ok:false,error:'覆写键无效'};
    if(value.key==='词条ID'||value.key==='个体ID')return {ok:false,error:'身份字段不可改'};
    if(!opPartyPlain(p))return {ok:false,error:'party 必须是对象'};
    var r=index===-1?p.player:(Array.isArray(p.companions)&&typeof index==='number'&&index%1===0&&index>=0&&index<p.companions.length?p.companions[index]:null);
    if(!opPartyPlain(r))return {ok:false,error:'覆写目标无效'};
    var ov=r.overrides;
    if(ov===undefined){if(value.clear===true)return opParty完(false);ov=r.overrides={};}
    else if(!opPartyPlain(ov))return {ok:false,error:'overrides 必须是对象'};
    var 有=Object.prototype.hasOwnProperty.call(ov,value.key),变了=false;
    if(value.clear===true){if(有){delete ov[value.key];变了=true;}}
    else if(!有||ov[value.key]!==value.value){ov[value.key]=value.value;变了=true;}
    return opParty完(变了);
  }
  if(action!=='player'&&action!=='add'&&action!=='companion')return {ok:false,error:'未知动作'};
  var list=opPartyRoster();
  if(list===null)return {ok:false,error:'当前战斗配置不支持开场队伍'};
  var 选=opParty选(list,value);
  if(选.error)return {ok:false,error:选.error};
  if(action==='player'){
    if(p===undefined){o.party={player:{entryId:value},companions:[]};return opParty完(true);}
    if(!opPartyPlain(p.player)||!Array.isArray(p.companions))return {ok:false,error:'party、player、companions 结构无效'};
    if(p.player.entryId===value)return opParty完(false);
    错=opParty撞(list,选,[p.player].concat(p.companions),0);
    if(错)return {ok:false,error:错};
    p.player.entryId=value;return opParty完(true);
  }
  if(!opPartyPlain(p))return {ok:false,error:'party 必须是对象'};
  if(action==='add'){
    if(!Array.isArray(p.companions))return {ok:false,error:'party.companions 必须是数组'};
    错=opParty撞(list,选,[p.player].concat(p.companions),-1);
    if(错)return {ok:false,error:错};
    p.companions.push({entryId:value});return opParty完(true);
  }
  if(!Array.isArray(p.companions)||typeof index!=='number'||index%1!==0||index<0||index>=p.companions.length)return {ok:false,error:'同行下标无效'};
  if(!opPartyPlain(p.companions[index]))return {ok:false,error:'party、player、companions 结构无效'};
  if(p.companions[index].entryId===value)return opParty完(false);
  错=opParty撞(list,选,[p.player].concat(p.companions),index+1);
  if(错)return {ok:false,error:错};
  p.companions[index].entryId=value;return opParty完(true);
}

function opPartyRosterEntry(roster, id) {
  for (var n = 0; n < roster.length; n++) if (roster[n].词条ID === id) return roster[n];
  return null;
}
function opPartyEntryName(roster, entry) {
  var same = 0;
  for (var n = 0; n < roster.length; n++) if (roster[n].名 === entry.名) same++;
  return entry.名 + (same > 1 ? '（' + entry.词条ID + '）' : '');
}
function opPartyOptions(roster, current, empty) {
  var found = !current, h = empty ? '<option value="">' + esc(empty) + '</option>' : '';
  roster.forEach(function (e) {
    var selected = e.词条ID === current;
    if (selected) found = true;
    h += '<option value="' + esc(e.词条ID) + '"' + (selected ? ' selected' : '') + '>' + esc(opPartyEntryName(roster, e)) + '</option>';
  });
  if (current && !found) h += '<option value="' + esc(current) + '" selected>找不到：' + esc(current) + '（请手工替换）</option>';
  return h;
}
function opPartyFieldHTML(key, value, member) {
  var attrs = ' data-op-party-field="' + esc(key) + '" data-op-party-member="' + member + '"', input;
  if (typeof value === 'boolean') {
    input = '<select' + attrs + ' data-op-party-kind="bool"><option value="true"' + (value ? ' selected' : '') + '>是</option><option value="false"' + (!value ? ' selected' : '') + '>否</option></select>';
  } else if (typeof value === 'number') {
    input = '<input type="number" step="any"' + attrs + ' data-op-party-kind="number" value="' + esc(String(value)) + '">';
  } else {
    input = '<input type="text"' + attrs + ' data-op-party-kind="text" value="' + esc(String(value)) + '">';
  }
  return '<label class="rfld"><span>' + esc(key) + '</span>' + input + '<button type="button" class="opbtn" data-op-party-clear="' + esc(key) + '" data-op-party-member="' + member + '">恢复默认</button></label>';
}
function opPartyMemberHTML(ref, member, roster) {
  var base = opPartyRosterEntry(roster, ref.entryId) || {}, overrides = ref.overrides || {}, keys = [];
  Object.keys(base).forEach(function (k) {
    if (['string', 'number', 'boolean'].indexOf(typeof base[k]) >= 0) keys.push(k);
  });
  Object.keys(overrides).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
  var h = '<details class="opadv" data-op-party-member="' + member + '" data-op-party-entry="' + esc(ref.entryId == null ? '' : String(ref.entryId)) + '"><summary>本开场参数</summary>';
  keys.forEach(function (k) {
    if (k === '词条ID' || k === '个体ID') return;
    var own = Object.prototype.hasOwnProperty.call(overrides, k), value = own ? overrides[k] : base[k];
    if (['string', 'number', 'boolean'].indexOf(typeof value) >= 0) h += opPartyFieldHTML(k, value, member);
  });
  return h + '</details>';
}
function opPartyForm(o, roster) {
  if (opPartyMalformed(o.party)) return '<div class="opvars-block"><div class="opvars-title"><b>队伍</b><span>旧开场队伍数据异常</span></div><div class="ophint">无法逐项显示旧队伍；原有数据会保留，确认后才改为沿用作品队伍。</div><button type="button" class="opbtn" data-op-party-inherit>沿用作品队伍</button><div class="ophint" data-op-party-status role="status"></div></div>';
  var party = o.party, player = party && party.player, current = player ? player.entryId : '';
  var h = '<div class="opvars-block"><div class="opvars-title"><b>队伍</b><span>选玩家后即可独行；同伴按需添加</span></div>';
  h += '<label class="rfld"><span>玩家</span><select data-op-party-player>' + opPartyOptions(roster, current, '沿用作品队伍') + '</select></label>';
  if (player) h += opPartyMemberHTML(player, -1, roster);
  (party ? party.companions : []).forEach(function (ref, n) {
    h += '<label class="rfld"><span>同行 ' + (n + 1) + '</span><select data-op-party-pick data-op-party-index="' + n + '">' + opPartyOptions(roster, ref.entryId, '选择替换人物') + '</select><button type="button" class="opbtn" data-op-party-remove="' + n + '">删除</button></label>';
    h += opPartyMemberHTML(ref, n, roster);
  });
  if (party) h += '<label class="rfld"><span>添加同伴</span><select data-op-party-pick>' + opPartyOptions(roster, '', '选择同伴') + '</select><button type="button" class="opbtn" data-op-party-add>添加</button></label>';
  return h + '<div class="ophint" data-op-party-status role="status"></div></div>';
}
function opPartyHTML(o, i) {
  var roster = opPartyRoster();
  return roster === null ? '' : '<div data-op-party="' + i + '">' + opPartyForm(o, roster) + '</div>';
}
function opPartyBind(root) {
  Array.prototype.forEach.call(root.querySelectorAll('[data-op-party]'), function (box) {
    var i = Number(box.getAttribute('data-op-party')), o = OPENINGS.items[i];
    var project = STORE.project, vault = STORE.vault;
    function live() { return STORE.project === project && STORE.vault === vault && OPENINGS.items[i] === o; }
    function status(text) { var node = box.querySelector('[data-op-party-status]'); if (node) node.textContent = text || ''; }
    function commit(action, index, value) {
      if (!live()) return;
      var expanded = [], open = box.querySelectorAll('details.opadv[open]');
      for (var j = 0; j < open.length; j++) {
        expanded.push({
          entry: open[j].getAttribute('data-op-party-entry') || '',
          member: open[j].getAttribute('data-op-party-member')
        });
      }
      var result;
      try { result = opPartyCommit(o, action, index, value); } catch (e) { result = { ok: false, error: e.message }; }
      var error = result && result.ok ? '' : (result && result.error ? result.error : '保存失败');
      if (!error && action === 'field' && !(value && value.clear)) { status(''); return; }
      var roster = opPartyRoster();
      box.innerHTML = roster === null ? '' : opPartyForm(o, roster);
      for (var j = 0; j < expanded.length; j++) {
        var nodes = box.querySelectorAll('details.opadv');
        for (var k = 0; k < nodes.length; k++) {
          var match = expanded[j].entry
            ? nodes[k].getAttribute('data-op-party-entry') === expanded[j].entry
            : nodes[k].getAttribute('data-op-party-member') === expanded[j].member;
          if (match) { nodes[k].open = true; break; }
        }
      }
      status(error);
    }
    box.addEventListener('change', function (event) {
      var t = event.target;
      if (t.hasAttribute('data-op-party-player')) { commit(t.value ? 'player' : 'inherit', -1, t.value || undefined); return; }
      if (t.hasAttribute('data-op-party-pick') && t.hasAttribute('data-op-party-index')) { if (t.value) commit('companion', Number(t.getAttribute('data-op-party-index')), t.value); return; }
      var key = t.getAttribute('data-op-party-field');
      if (!key) return;
      var value = t.value, kind = t.getAttribute('data-op-party-kind');
      if (kind === 'bool') value = value === 'true';
      if (kind === 'number') {
        if (!value.trim() || !isFinite(Number(value))) { status('数字不能为空，且须是有效数值'); return; }
        value = Number(value);
      }
      commit('field', Number(t.getAttribute('data-op-party-member')), { key: key, value: value });
    });
    box.addEventListener('click', function (event) {
      var t = event.target;
      if (t.hasAttribute('data-op-party-inherit')) { commit('inherit', -1); return; }
      if (t.hasAttribute('data-op-party-remove')) { commit('remove', Number(t.getAttribute('data-op-party-remove'))); return; }
      if (t.hasAttribute('data-op-party-clear')) { commit('field', Number(t.getAttribute('data-op-party-member')), { key: t.getAttribute('data-op-party-clear'), clear: true }); return; }
      if (!t.hasAttribute('data-op-party-add')) return;
      var picks = box.querySelectorAll('[data-op-party-pick]'), pick = null;
      for (var n = 0; n < picks.length; n++) if (!picks[n].hasAttribute('data-op-party-index')) pick = picks[n];
      if (pick && pick.value) commit('add', -1, pick.value); else status('请先选择同伴');
    });
  });
}

/* 开场启动事件使用服务端当前工程图，不能假定作者已经打开过导图页。
   缓存只在响应的工程 / 设定库与发起时一致后启用；原节点 ID 始终由
   opPokemonOptions 作为“现有”选项保留，读取失败也不重写下拉或触发保存。 */
var OP_OPENING_EVENT_GRAPH = { key: '', project: '', vault: '', nodes: [], loaded: false, seq: 0 };
function opOpeningEventGraphKey(project, vault) {
  try { return JSON.stringify([project, vault]); } catch (e) { return null; }
}
function opOpeningEventNodes() {
  try {
    if (typeof STORE === 'undefined' || !STORE) return [];
    var g = OP_OPENING_EVENT_GRAPH;
    if (!g.loaded || g.project !== STORE.project || g.vault !== STORE.vault) return [];
    return g.nodes.map(function (n) { return { id: n.id, name: n.name }; });
  } catch (e) { return []; }
}
function opRefreshOpeningEventOptions(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  var nodes = opOpeningEventNodes();
  Array.prototype.forEach.call(root.querySelectorAll('[data-op-opening-event]'), function (select) {
    var i = Number(select.getAttribute('data-op-opening-event'));
    var o = OPENINGS.items[i];
    if (!o) return;
    var current = String(o.开场事件 == null ? '' : o.开场事件);
    select.innerHTML = opPokemonOptions(nodes.map(function (n) { return [n.id, n.name]; }), current, '不启动事件');
  });
}
function opLoadOpeningEventGraph(root, project, vault, key) {
  var g = OP_OPENING_EVENT_GRAPH;
  var seq = ++g.seq;
  if (g.key !== key) {
    g.key = key;
    g.project = project;
    g.vault = vault;
    g.nodes = [];
    g.loaded = false;
  }
  if (g.loaded) {
    opRefreshOpeningEventOptions(root);
    return Promise.resolve({ ok: true });
  }
  var request;
  try {
    request = fetch('/api/storymap?' + new URLSearchParams({ project: project, vault: vault }), { cache: 'no-store' });
  } catch (e) {
    return Promise.resolve({ ok: false, error: (e && e.message) || String(e) });
  }
  return Promise.resolve(request).then(function (r) {
    if (!r.ok) throw new Error('剧情导图读取失败（HTTP ' + r.status + '）');
    return r.json();
  }).then(function (d) {
    if (!d || d.ok !== true || d.坏了) throw new Error('剧情导图读取失败（返回无效）');
    var graph = d.有没有 === true ? d.图 : d.卡内剧情?.图;
    if (graph && (typeof graph !== 'object' || Array.isArray(graph) || !Array.isArray(graph.节点))) {
      throw new Error('剧情导图数据格式不正确');
    }
    if (!graph) graph = { 节点: [] };
    if (seq !== g.seq || g.key !== key || STORE.project !== project || STORE.vault !== vault ||
        root.OP_OPENING_EVENT_GRAPH_KEY !== key) {
      return { ok: false, stale: true };
    }
    g.nodes = graph.节点.filter(function (n) {
      return n && typeof n === 'object' && String(n.id == null ? '' : n.id).trim() && (
        graph.事件信号编号表 != null
          ? Number.isSafeInteger(graph.事件信号编号表[n.id]) && graph.事件信号编号表[n.id] > 0
          : n.结构节点 !== true && !/^(?:概念|人物|实体|规则|结构|汇合|分流|连接|占位)(?:节点|点)?$/.test(String(n.类型 || "").trim())
      );
    }).map(function (n) {
      return { id: String(n.id), name: String(n.标题 || n.id) };
    });
    g.loaded = true;
    /* 只更新新增的下拉，不整页重绘，避免打断正文 / 变量输入。 */
    opRefreshOpeningEventOptions(root);
    return { ok: true };
  }).catch(function (e) {
    /* 保留当前 DOM 与已保存的原选项；下次进入此工程的开场页可再读取。 */
    return { ok: false, error: (e && e.message) || String(e) };
  });
}
function opOpeningEventHTML(o, i) {
  var current = String(o.开场事件 == null ? '' : o.开场事件);
  var nodes = opOpeningEventNodes();
  return '<div class="opvars-block"><div class="opvars-title"><b>开场启动事件</b>' +
    '<span>可选；玩家开始这条开场后启动对应导图事件，不把控制信号写进开场正文</span></div>' +
    '<label class="rfld"><span>启动事件</span><select data-op-opening-event="' + i + '">' +
    opPokemonOptions(nodes.map(function (n) { return [n.id, n.name]; }), current, '不启动事件') +
    '</select></label></div>';
}
function opBindOpeningEvent(root) {
  /* 同一根节点、同一工程只载入一次；切工程必须另发请求并重新核对归属。 */
  if (typeof STORE !== 'undefined' && STORE && STORE.live) {
    var project = STORE.project, vault = STORE.vault;
    var key = opOpeningEventGraphKey(project, vault);
    if (key !== null && root.OP_OPENING_EVENT_GRAPH_KEY !== key) {
      root.OP_OPENING_EVENT_GRAPH_KEY = key;
      opLoadOpeningEventGraph(root, project, vault, key);
    }
  }
  /* renderOpenings 会复用同一个根节点；委托只绑一次，避免重复自动保存。 */
  if (root.OP_OPENING_EVENT_BOUND) return;
  root.OP_OPENING_EVENT_BOUND = true;
  root.addEventListener('change', function (event) {
    var t = event.target;
    if (!t || !t.hasAttribute || !t.hasAttribute('data-op-opening-event')) return;
    var i = Number(t.getAttribute('data-op-opening-event'));
    var o = OPENINGS.items[i];
    if (!o) return;
    var id = String(t.value || '');
    /* 只允许保存当前图里的稳定节点 ID；现有但暂时找不到的选项仍可清空，
       不能在图未载入时借下拉写回一个未核实的旧值。 */
    if (id && !opOpeningEventNodes().some(function (n) { return n.id === id; }) && id !== String(o.开场事件 || '')) return;
    o.开场事件 = id;
    STORE.scheduleOpeningsSave();
  });
}

function renderOpenings() {
  if (STATE.mode !== 'openings') return;
  var el = document.getElementById('openings');
  if (!el) return;
  var h = '';

  h += '<div class="phead"><h2>开场白 · 初始对话</h2>' +
    '<span class="phead-sub">玩家点开这张卡，第一眼看到的就是它</span>' +
    qtip('open-about', '为什么要写好几条',
      '【用途】同一个世界可以有几个不同的开局，每条开场还能带自己的初始变量。' +
      '【玩家看到什么】玩家开新对话时自己挑一条，故事就从那条开始；例如「雨夜开场：灯油 20」，选它就从灯油 20 开始，不用为另一个开局改任何设定。' +
      '【填写方式与依赖】初始变量点上方「添加初始值」，从本卡已有变量或当前包初始字段里选：固定选项用下拉，文字 / 数值可自由填写。也可以展开「高级：按行填写」，一行一条 <code>组名/变量名 = 值</code>；' +
      '只写要改的那几条，没写的沿用作品默认，整个框留空表示这条开场不改任何初始值。本卡还缺的包字段会就地预填新建；导出时会核对完整路径，若提示缺少变量定义，回变量页确认组名和变量名。', 'openings') +
    '</div>';

  h += '<div class="rnote">' +
    '按玩家需求与题材自然决定开场条数（单线 1 条即可；多身份/多视角/多切入点可设 2~3 条，绝不强凑）。只要存在 ≥2 条开场，Galgame 与普通/战斗卡建角页会自动展示「选择开场路线」并切入该开场对应的初始变量；只填需要改的值，其余沿用默认值。' +
    '</div>';

  /* 输入框大小已移到「工作台外观」页；本页直接用选中的档位渲染。 */
  h += '<div data-op-opening-save-status>' + opOpeningSaveStatusHTML() + '</div>';

  h += '<div class="opgrid">';
  OPENINGS.items.forEach(function (o, i) {
    var isDef = OPENINGS.defaultId === o.id;
    var 作者 = opPokemonModule() && o.pokemon?.公开 === false;
    h += '<div class="opcard' + (isDef ? ' def' : '') + '">';
    h += '<div class="ophead">';
    h += '<span class="opnum">' + (i + 1) + '</span>';
    if (isDef) h += '<span class="opdef">' + (作者 ? '试玩默认' : '默认') + '</span>';
    h += '<input class="optitle" data-op-title="' + i + '" value="' + esc(o.title) + '" placeholder="这条开场叫什么">';
    if (!isDef && !作者) h += '<button class="opbtn" data-op-def="' + i + '">设为默认</button>';
    h += '<button class="opdel" data-op-del="' + i + '" title="删掉">×</button>';
    h += '</div>';
    h += '<label class="rfld"><span>开场正文</span><textarea class="opbody" data-op-body="' + i + '" rows="' + opRows().body + '" placeholder="玩家打开对话时，屏幕上先出现的这段字">' + esc(o.content) + '</textarea></label>';
    if (!String(o.content || '').trim() && opOpeningHasExplicitConfig(o)) {
      h += '<div class="opvar-invalid" data-op-content-hint="' + i + '" role="status">' +
        '这条开场还没有正文。变量/队伍配置已保留；交付前必须补上正文。</div>';
    }
    h += opOpeningEventHTML(o, i);
    h += opPokemonRulesHTML(o, i);
    h += opPartyHTML(o, i);
    h += '<div class="opvars-block"><div class="opvars-title"><b>初始变量</b><span>只改这条开场；没设置的沿用作品默认，其他开场不受影响</span></div>';
    h += '<div class="opvar-structured" data-op-var-list="' + i + '">' + renderOpeningVarForm(o, i) + '</div>';
    h += '<details class="opadv"><summary>高级：按行填写</summary><p>每行填一个初始值，例如「灯光/灯油 = 80」。未分组的变量直接填名字。</p>' +
      '<textarea class="opvars" data-op-vars="' + i + '" rows="' + opRows().vars + '" aria-label="高级初始变量 key = value" placeholder="血量 = 100&#10;关系 = 陌生">' + esc(opVarsEditorText(o)) + '</textarea>' +
      '<div data-op-vars-status="' + i + '">' + opVarsActionsHTML(o, i) + '</div></details></div>';
    h += '</div>';
  });
  h += '</div>';

  h += '<div class="raddrow"><button class="rbtn" id="op-add">＋ 添加一条开场</button>' +
    '<span class="ophint">可以有很多条 —— 玩家开新对话时自己挑，或者按默认那条来</span></div>';

  el.innerHTML = h;
  opBindOpeningEvent(el);
  opPartyBind(el);
  opBindPokemonRules(el);
}
