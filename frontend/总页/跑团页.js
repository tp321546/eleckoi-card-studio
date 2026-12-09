/* ============================================================
   跑团页.js · 跑团独立前端控制器（100% 脱离插件 · PC/手机双端）
   ------------------------------------------------------------
   负责：
     1. 按需解包 window.__跑团运行时 与 window.__TRPG_PACK
     2. CreationSpec 开局车卡页（预设/点购/随机 + 内置多开场选择器）
     3. navigator.locks 串行化 _trpg_ckpt（XOR+Base64URL）与最小 diff stagedDelta 折叠
     4. IndexedDB Anti-SL 防刷骰锁 + 掷骰明细（暗骰遮罩）+ txContracts 无损重试账本
     5. 三轨交互（Track A 热点 / Track B 自由输入+目标吸附+错配预检+防跳关封顶
        / Track C @@CHK 悬念卡与 @@EVT 白名单同步）
     6. 掷后提交前 InterventionWindow + 深度=1 兄弟队列 + 遭遇胜负闭环
   ============================================================ */
(function (根) {
  'use strict';

  var packRaw = 根.__TRPG_PACK || null;
  if (!packRaw) return;

  function 确保内核() {
    if (根.跑团内核 && 根.跑团规则库) return true;
    var rt = 根.__跑团运行时;
    if (typeof rt === 'string' && rt.trim()) {
      try {
        (new Function(rt))();
        return !!(根.跑团内核 && 根.跑团规则库);
      } catch (e) {
        return false;
      }
    }
    return false;
  }

  确保内核();
  var K = 根.跑团内核;
  if (!K) return;

  var compiled = K.规范化别名(packRaw);
  var PACK = compiled.pack;
  var SALT = (PACK.id || PACK.框架 || 'trpg') + ':' + ((根.__ElecKoiCardIdentity && (根.__ElecKoiCardIdentity.作品id || 根.__ElecKoiCardIdentity.workId)) || 'card');

  var api = null;
  var sendOriginFn = null;
  var refreshHostFn = null;

  var STATE = {
    convId: '',
    openId: '',
    openings: [],
    selectedOpenId: '',
    ckpt: null,
    rollLogs: [],
    locks: {},
    txContracts: {},
    pcBio: '',
    selectedSkillId: '',
    position: 'risky',
    effect: 'standard',
    pendingPrecheck: null,
    pendingAction: null,
    lastSceneId: '',
    dismissedChkKey: '',
    pendingIntervention: null,
    pendingFollowups: null,
    drawerOpen: false,
    drawerTab: 'sheet',
    creationOpen: false,
    creationTab: 'preset',
    creationPresetIdx: 0,
    creationAttrs: {},
    creationName: '',
    creationBio: '',
    latestMessages: [],
    latestChk: null,
    sending: false,
    statusTip: '',
    lastHudSig: '',
    lastSkillSig: '',
    lastModalSig: '',
    chkSkillOverride: '',
    modelCatalog: null,
    modelLoading: false,
    modelError: '',
    modelNotice: '',
    selectedModelKey: '',
    selectedEffort: '',
    skillsExpanded: false
  };

  var PREF_KEY = 'ek-trpg-prefs-v1';
  var DEFAULT_HINT_MODE = (PACK.自由度 && PACK.自由度.hintMode) || 'fold';
  function 读本地偏好() {
    var base = { mode: 'dark', themeOverride: '', hintMode: DEFAULT_HINT_MODE, narrativeStyle: 'detailed', manualSkillBar: false };
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        var raw = localStorage.getItem(PREF_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') Object.assign(base, parsed);
        }
      }
    } catch (e) {}
    if (['dark', 'paper', 'contrast'].indexOf(base.mode) < 0) base.mode = 'dark';
    if (['fold', 'hide', 'show'].indexOf(base.hintMode) < 0) base.hintMode = DEFAULT_HINT_MODE;
    if (['compact', 'standard', 'detailed'].indexOf(base.narrativeStyle) < 0) base.narrativeStyle = 'detailed';
    base.manualSkillBar = !!base.manualSkillBar;
    return base;
  }
  var PREFS = 读本地偏好();
  function 写本地偏好() {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem(PREF_KEY, JSON.stringify(PREFS));
      }
    } catch (e) {}
  }

  function 当前主题ID() {
    if (PREFS.themeOverride) return PREFS.themeOverride;
    if (文(PACK.主题)) return 文(PACK.主题);
    var fw = 文(PACK.框架) || 'coc7e';
    if (fw === 'dnd5e') return 'arcane_parchment';
    if (fw === 'bitd_horror') return 'noir_transit';
    if (fw === 'pbta_mystery') return 'mystery_salon';
    return 'lovecraft_dossier';
  }

  function 同步主题属性() {
    if (typeof document === 'undefined') return;
    var rootEl = document.documentElement;
    if (rootEl && typeof rootEl.setAttribute === 'function') {
      rootEl.setAttribute('data-trpg-theme', 当前主题ID());
      rootEl.setAttribute('data-trpg-mode', PREFS.mode || 'dark');
    }
    var app = document.getElementById('app');
    if (app && typeof app.setAttribute === 'function') {
      var st = STATE.ckpt && STATE.ckpt.state;
      var sanityState = 'calm';
      if (st && st.resources) {
        var rSan = st.resources.san || st.resources.composure;
        var rStress = st.resources.stress;
        if (rSan && rSan.max > 0) {
          var ratio = 数(rSan.cur, rSan.max) / Math.max(1, 数(rSan.max, 1));
          if (ratio <= 0.28) sanityState = 'frayed';
          else if (ratio <= 0.50) sanityState = 'uneasy';
        } else if (rStress && rStress.max > 0) {
          var sRatio = 数(rStress.cur, 0) / Math.max(1, 数(rStress.max, 1));
          if (sRatio >= 0.7) sanityState = 'frayed';
          else if (sRatio >= 0.4) sanityState = 'uneasy';
        }
      }
      app.setAttribute('data-trpg-sanity', sanityState);
    }
  }

  function 刷新输入框占位() {
    if (typeof document === 'undefined') return;
    var tx = document.getElementById('tx');
    if (!tx) return;
    if (STATE.pendingAction && STATE.pendingAction.label) {
      tx.placeholder = '可补充「' + STATE.pendingAction.label + '」时的对话或做法，点发送确认…';
    } else if (STATE.selectedSkillId) {
      var sk = (PACK.技能 || []).filter(function (s) { return s && s.id === STATE.selectedSkillId; })[0];
      tx.placeholder = '带着「' + ((sk && sk.name) || STATE.selectedSkillId) + '」自由描述你的做法…';
    } else {
      tx.placeholder = '自由输入行动或对话（自动判定，无需选技能）…';
    }
  }

  function 文(x) { return x == null ? '' : String(x).trim(); }
  function 数(x, d) { var n = Number(x); return isFinite(n) ? n : (d == null ? 0 : d); }
  function 整数(x, d) { return Math.round(数(x, d)); }
  function 限(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function 安(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function 深(x) { try { return JSON.parse(JSON.stringify(x)); } catch (e) { return x; } }
  function 是否忙() {
    return !!(STATE.sending || (typeof 根.__TRPG_HOST_BUSY === 'function' && 根.__TRPG_HOST_BUSY()));
  }

  /* ---------------- 1. 样式注入（四套题材皮肤 · 零 color-mix · 原生菜单换肤 · 窄屏减压） ---------------- */
  function 注入样式() {
    同步主题属性();
    if (typeof document === 'undefined' || !document.head || document.getElementById('trpg-style')) return;
    var st = document.createElement('style');
    st.id = 'trpg-style';
    st.textContent = [
      'html[data-trpg-theme]{--trpg-serif:"Songti SC","Noto Serif SC","STSong","Source Han Serif SC",Georgia,serif;--trpg-glow:rgba(201,162,94,0.08)}',
      'html[data-trpg-theme][data-trpg-mode]{--elc-accent:var(--accent);--elc-ink:var(--accent-ink);--elc-line:var(--line);--elc-panel:var(--card)}',
      'html[data-trpg-theme="lovecraft_dossier"]{--bg:#0e1317;--bg-deep:#090d10;--card:#161d23;--card-2:#1c252c;--fg:#ebe3d2;--mut:#9ba59f;--line:#2c383d;--accent:#c9a25e;--accent-soft:rgba(201,162,94,0.16);--accent-ink:#14110b;--warn:#d07d42;--danger:#c4514b;--ok:#629d82;--trpg-glow:rgba(201,162,94,0.07)}',
      'html[data-trpg-theme="arcane_parchment"]{--bg:#131118;--bg-deep:#0c0a10;--card:#1c1824;--card-2:#231f2e;--fg:#efe7d8;--mut:#a99fb5;--line:#342d42;--accent:#d8a94e;--accent-soft:rgba(216,169,78,0.16);--accent-ink:#171209;--warn:#dc8b40;--danger:#cf5858;--ok:#56ad84;--trpg-glow:rgba(216,169,78,0.08)}',
      'html[data-trpg-theme="noir_transit"]{--bg:#0f1115;--bg-deep:#090b0e;--card:#171b22;--card-2:#1f252e;--fg:#e5e8ee;--mut:#8e99a8;--line:#2a323e;--accent:#d98b38;--accent-soft:rgba(217,139,56,0.17);--accent-ink:#171008;--warn:#e0a03d;--danger:#d15555;--ok:#5c9eb8;--trpg-glow:rgba(217,139,56,0.08)}',
      'html[data-trpg-theme="mystery_salon"]{--bg:#101614;--bg-deep:#0a0f0d;--card:#18211e;--card-2:#202b28;--fg:#ede7db;--mut:#98a69f;--line:#2d3c37;--accent:#c58a6c;--accent-soft:rgba(197,138,108,0.17);--accent-ink:#19100c;--warn:#d49448;--danger:#c45555;--ok:#65a385;--trpg-glow:rgba(197,138,108,0.08)}',
      'html[data-trpg-theme][data-trpg-mode="paper"]{--bg:#f2ead9;--bg-deep:#e8dec8;--card:#faf5e9;--card-2:#efe5d1;--fg:#251e16;--mut:#6d6151;--line:#d0c2a7;--accent:#8c5e23;--accent-soft:rgba(140,94,35,0.12);--accent-ink:#fffaf0;--warn:#b05a19;--danger:#a8332e;--ok:#2e7054;--trpg-glow:rgba(140,94,35,0.06)}',
      'html[data-trpg-theme][data-trpg-mode="contrast"]{--bg:#07090b;--bg-deep:#030406;--card:#11151b;--card-2:#181e27;--fg:#f8f5ee;--mut:#bfc7d2;--line:#4a5666;--accent:#f0c46c;--accent-soft:rgba(240,196,108,0.22);--accent-ink:#090805;--warn:#f2a649;--danger:#ee6660;--ok:#6dd19e;--trpg-glow:rgba(240,196,108,0.08)}',
      'html[data-trpg-theme][data-trpg-mode] body{background:radial-gradient(ellipse at 18% 8%,var(--trpg-glow),transparent 54%),radial-gradient(ellipse at 85% 92%,rgba(0,0,0,0.24),transparent 62%),var(--bg,#0e1317);color:var(--fg,#ebe3d2)}',
      'html[data-trpg-theme][data-trpg-mode] body #app{height:100dvh;max-height:100dvh;overflow:hidden;background:transparent}',
      '@media (min-width:900px){html[data-trpg-theme][data-trpg-mode] body #app{max-width:960px}}',
      'html[data-trpg-theme][data-trpg-mode] body #top{background:var(--card,var(--bg));border-bottom:1px solid var(--line);box-shadow:0 2px 10px rgba(0,0,0,0.18);padding:5px 10px;gap:6px;flex-wrap:wrap}',
      'html[data-trpg-theme][data-trpg-mode] body #top b{font-family:var(--trpg-serif);letter-spacing:0.03em;color:var(--fg)}',
      'html[data-trpg-theme][data-trpg-mode] body #menu{border:1px solid var(--line);background:var(--card-2,var(--card));color:var(--fg);min-width:36px;min-height:36px}',
      'html[data-trpg-theme][data-trpg-mode] body #normal-reply-settings{min-height:36px;padding:0 10px;border:1px solid var(--line);background:var(--card-2,var(--card));color:var(--fg);font-size:13px}',
      'html[data-trpg-theme][data-trpg-mode] body #normal-reply-settings-box{background:var(--card);color:var(--fg);border-bottom:1px solid var(--line)}',
      'html[data-trpg-theme][data-trpg-mode] body #msgs{flex:1 1 0%;min-height:0;overflow-y:auto;contain:layout paint;padding:14px 12px;gap:12px}',
      'html[data-trpg-theme][data-trpg-mode] body .m{max-width:92%;line-height:1.76}',
      'html[data-trpg-theme][data-trpg-mode] body .m.ai{max-width:95%;padding:13px 16px;background:var(--card);color:var(--fg);border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:10px;font-family:var(--trpg-serif);letter-spacing:0.015em;box-shadow:0 4px 16px rgba(0,0,0,0.16)}',
      'html[data-trpg-theme][data-trpg-mode] body .m.me{background:var(--accent-soft);color:var(--fg);border:1px solid var(--accent);border-radius:10px;padding:9px 13px}',
      'html[data-trpg-theme][data-trpg-mode] body .normal-reply-state{border-top:1px solid var(--line);color:var(--mut)}',
      'html[data-trpg-theme][data-trpg-mode] body .normal-reply-value{background:var(--card-2,var(--card));color:var(--fg);border:1px solid var(--line)}',
      'html[data-trpg-theme][data-trpg-mode] body .normal-history-tools button{border:1px solid var(--line);background:var(--card-2,var(--card));color:var(--fg);border-radius:999px}',
      'html[data-trpg-theme][data-trpg-mode] body #slot[data-trpg="1"]{flex:0 0 auto;max-height:32dvh;overflow-y:auto;position:relative;z-index:2;background:var(--bg-deep,var(--bg));border-top:1px solid var(--line)}',
      'html[data-trpg-theme][data-trpg-mode] body #slot[data-trpg="1"][data-open="1"]{max-height:48dvh}',
      'html[data-trpg-theme][data-trpg-mode] body .panel{background:transparent;border-top-color:var(--line)}',
      'html[data-trpg-theme][data-trpg-mode] body .panel button,html[data-trpg-theme][data-trpg-mode] body .trpg-hints-fold .panel button,html[data-trpg-theme][data-trpg-mode] body .trpg-hints-open button{min-height:36px;padding:6px 11px;border-radius:10px;border:1px solid var(--line,#2c383d);background:var(--card-2,var(--card));color:var(--fg,#ebe3d2);font-size:13px;line-height:1.45;text-align:left;cursor:pointer;font-family:inherit;font-weight:500}',
      'html[data-trpg-theme][data-trpg-mode] body .panel button:hover,html[data-trpg-theme][data-trpg-mode] body .trpg-hints-fold .panel button:hover,html[data-trpg-theme][data-trpg-mode] body .trpg-hints-open button:hover{border-color:var(--accent);background:var(--accent-soft);color:var(--fg)}',
      'html[data-trpg-theme][data-trpg-mode] body .panel button:active,html[data-trpg-theme][data-trpg-mode] body .trpg-hints-fold .panel button:active,html[data-trpg-theme][data-trpg-mode] body .trpg-hints-open button:active{background:var(--accent);color:var(--accent-ink,#14110b);border-color:var(--accent)}',
      'html[data-trpg-theme][data-trpg-mode] body .panel button:disabled{opacity:.5;cursor:not-allowed}',
      'html[data-trpg-theme][data-trpg-mode] body #bar{background:var(--card,var(--bg));border-top:1px solid var(--line)}',
      'html[data-trpg-theme][data-trpg-mode] body #bar .pimg-choose{color:var(--mut);background:transparent}',
      'html[data-trpg-theme][data-trpg-mode] body #bar .pimg-list > li.pimg-item{background:var(--card-2,var(--card));border-color:var(--line);color:var(--fg)}',
      'html[data-trpg-theme][data-trpg-mode] body #bar .pimg-list .pimg-remove{background:var(--accent-soft);color:var(--fg)}',
      'html[data-trpg-theme][data-trpg-mode] body #tx{background:var(--bg-deep,var(--bg));color:var(--fg);border:1px solid var(--line);border-radius:10px}',
      'html[data-trpg-theme][data-trpg-mode] body #tx::placeholder{color:var(--mut);opacity:1}',
      'html[data-trpg-theme][data-trpg-mode] body #send,html[data-trpg-theme][data-trpg-mode] body #go{background:var(--accent);color:var(--accent-ink,#14110b);border:1px solid var(--accent);font-weight:700;border-radius:10px}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-menu-button,html[data-trpg-theme][data-trpg-mode] body .wsm-stop-button{background:var(--card-2,var(--card));color:var(--fg);border:1px solid var(--line);border-radius:10px}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-layer{background:rgba(4,8,12,0.68);color:var(--fg)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-panel{background:var(--card);color:var(--fg);border:1px solid var(--line);box-shadow:0 12px 32px rgba(0,0,0,0.42)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-head{border-bottom:1px solid var(--line)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-meta,html[data-trpg-theme][data-trpg-mode] body .wsm-session-sub,html[data-trpg-theme][data-trpg-mode] body .wsm-save-note,html[data-trpg-theme][data-trpg-mode] body .wsm-session-note{color:var(--mut)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-action{background:var(--card-2,var(--card));color:var(--fg);border:1px solid var(--line);border-radius:8px}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-primary{background:var(--accent);color:var(--accent-ink,#14110b);border-color:var(--accent)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-danger{background:rgba(196,81,75,0.16);border-color:var(--danger);color:var(--fg)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-select,html[data-trpg-theme][data-trpg-mode] body .wsm-textarea,html[data-trpg-theme][data-trpg-mode] body .wsm-save-out{background:var(--bg-deep);color:var(--fg);border:1px solid var(--line)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-session-card{background:var(--card-2,var(--card));border-color:var(--line);color:var(--fg)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-session-card.wsm-current{background:var(--accent-soft);border-color:var(--accent)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-session-badge{background:var(--accent);color:var(--accent-ink,#14110b)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-error,html[data-trpg-theme][data-trpg-mode] body .wsm-session-confirm{color:var(--warn)}',
      'html[data-trpg-theme][data-trpg-mode] body .wsm-live{color:var(--fg)}',
      '.trpg-hud{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-left:auto;font-size:12px}',
      '.trpg-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;border:1px solid var(--line,#2c383d);background:var(--card-2,#1c252c);color:var(--fg,#ebe3d2);font-size:12px;line-height:1.3}',
      '.trpg-pill.warn{border-color:var(--warn,#d07d42);color:var(--warn,#d07d42)}',
      '#app[data-trpg-sanity="frayed"] .trpg-pill.san-warn{border-color:var(--danger,#c4514b);color:var(--danger,#c4514b);box-shadow:0 0 8px rgba(196,81,75,0.28)}',
      '.trpg-btn-mini{min-height:32px;padding:4px 10px;border-radius:999px;border:1px solid var(--line,#2c383d);background:var(--card-2,#1c252c);color:var(--fg,#ebe3d2);font-size:12px;cursor:pointer}',
      '.trpg-btn-mini:hover{border-color:var(--accent)}',
      '.trpg-btn-mini.on{background:var(--accent,#c9a25e);color:var(--accent-ink,#14110b);border-color:var(--accent,#c9a25e);font-weight:600}',
      '.trpg-btn-mini:disabled{opacity:.48;cursor:not-allowed}',
      '.trpg-skill-wrap{flex:0 0 auto;display:flex;align-items:center;gap:4px;padding:4px 8px;border-top:1px solid var(--line,#2c383d);background:var(--bg,#0e1317);position:relative;z-index:2}',
      '.trpg-skill-wrap[hidden],.trpg-pos-bar[hidden],.trpg-skill-nav[hidden],.trpg-skill-more[hidden]{display:none}',
      '.trpg-skill-nav{flex:0 0 auto;width:28px;min-width:28px;height:32px;padding:0;border-radius:8px;border:1px solid var(--line,#2c383d);background:var(--card-2,#1c252c);color:var(--fg,#ebe3d2);font-size:16px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}',
      '.trpg-skill-nav:hover:not(:disabled){border-color:var(--accent);color:var(--accent)}',
      '.trpg-skill-nav:disabled{opacity:.32;cursor:default}',
      '.trpg-skill-more{flex:0 0 auto;min-height:32px;padding:4px 9px;border-radius:999px;border:1px solid var(--line,#2c383d);background:var(--card-2,#1c252c);color:var(--mut,#9ba59f);font-size:12px;cursor:pointer;white-space:nowrap}',
      '.trpg-skill-more:hover,.trpg-skill-more.on{border-color:var(--accent);color:var(--fg,#ebe3d2);background:var(--accent-soft)}',
      '.trpg-skill-bar{flex:1 1 0;min-width:0;min-height:42px;display:flex;align-items:center;gap:6px;overflow-x:auto;overflow-y:hidden;padding:3px 2px 5px;scrollbar-width:thin;scrollbar-color:var(--accent) var(--bg-deep);-webkit-overflow-scrolling:touch}',
      '.trpg-skill-bar.expanded{flex-wrap:wrap;overflow-x:visible;max-height:28dvh;overflow-y:auto;padding-bottom:3px}',
      '.trpg-skill-bar::-webkit-scrollbar{height:6px;width:6px}',
      '.trpg-skill-bar::-webkit-scrollbar-track{background:var(--bg-deep,#090d10);border-radius:999px}',
      '.trpg-skill-bar::-webkit-scrollbar-thumb{background:var(--line,#2c383d);border-radius:999px}',
      '.trpg-skill-bar::-webkit-scrollbar-thumb:hover{background:var(--accent,#c9a25e)}',
      '.trpg-chip{flex:0 0 auto;min-height:34px;padding:4px 12px;border-radius:999px;border:1px solid var(--line,#2c383d);background:var(--card,#161d23);color:var(--fg,#ebe3d2);font-size:13px;cursor:pointer;white-space:nowrap}',
      '.trpg-chip:hover{border-color:var(--accent)}',
      '.trpg-chip.on{background:var(--accent,#c9a25e);color:var(--accent-ink,#14110b);border-color:var(--accent,#c9a25e);font-weight:600}',
      '.trpg-pos-bar{flex:0 0 auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:5px 10px;border-top:1px solid var(--line,#2c383d);background:var(--bg,#0e1317);font-size:12px}',
      '.trpg-pos-bar select{min-height:32px;border-radius:8px;border:1px solid var(--line,#2c383d);background:var(--card,#161d23);color:var(--fg,#ebe3d2);padding:2px 8px;font:inherit}',
      '.trpg-panel{padding:9px 12px;border-top:1px solid var(--line,#2c383d);background:var(--bg-deep,var(--bg));display:flex;flex-direction:column;gap:7px}',
      '.trpg-row{display:flex;flex-wrap:wrap;gap:7px;align-items:center}',
      '.trpg-act-btn{min-height:38px;padding:6px 12px;border-radius:10px;border:1px solid var(--line,#2c383d);background:var(--card,#161d23);color:var(--fg,#ebe3d2);font-size:13px;cursor:pointer;text-align:left}',
      '.trpg-act-btn:hover{border-color:var(--accent)}',
      '.trpg-act-btn.primary{border-color:var(--accent,#c9a25e);background:var(--accent-soft,rgba(201,162,94,0.16));font-weight:600}',
      '.trpg-act-btn.on{background:var(--accent,#c9a25e);color:var(--accent-ink,#14110b);border-color:var(--accent,#c9a25e);font-weight:600}',
      '.trpg-act-btn.danger{border-color:var(--warn,#d07d42);background:rgba(208,125,66,0.14)}',
      '.trpg-act-btn:disabled{opacity:.48;cursor:not-allowed}',
      '.trpg-move-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding-top:2px}',
      '.trpg-move-lbl{font-size:11px;color:var(--mut,#9ba59f);letter-spacing:0.04em}',
      '.trpg-move-pill{min-height:30px;padding:3px 10px;border-radius:999px;border:1px dashed var(--line,#2c383d);background:transparent;color:var(--fg,#ebe3d2);font-size:12px;cursor:pointer}',
      '.trpg-move-pill:hover{border-style:solid;border-color:var(--accent)}',
      '.trpg-move-pill.on{border-style:solid;border-color:var(--accent,#c9a25e);background:var(--accent,#c9a25e);color:var(--accent-ink,#14110b);font-weight:600}',
      '.trpg-card.trpg-stage-bar{border-color:var(--accent,#c9a25e);background:var(--accent-soft,rgba(201,162,94,0.16))}',
      '.trpg-card{padding:10px 12px;border-radius:12px;border:1px solid var(--line,#2c383d);background:var(--card,#161d23);font-size:13px;line-height:1.58}',
      '.trpg-card.alert{border-color:var(--warn,#d07d42);background:rgba(208,125,66,0.1)}',
      '.trpg-card.ok{border-color:var(--ok,#629d82);background:rgba(98,157,130,0.1);animation:trpg-seal .28s ease-out}',
      '@keyframes trpg-seal{from{opacity:.5;transform:translateY(3px)}to{opacity:1;transform:none}}',
      '.trpg-items-fold,.trpg-hints-fold{border:1px solid var(--line,#2c383d);border-radius:10px;padding:5px 10px;background:var(--card,#161d23)}',
      '.trpg-hints-fold{border-style:dashed;margin:0 12px 8px;background:var(--card,#161d23)}',
      '.trpg-items-fold summary,.trpg-hints-fold summary{cursor:pointer;font-size:12px;color:var(--mut,#9ba59f);padding:2px 0;user-select:none}',
      '.trpg-hints-fold .panel,.trpg-hints-open{display:flex;flex-wrap:wrap;gap:6px;padding:6px 0 2px;background:transparent}',
      '.trpg-mask{position:fixed;inset:0;z-index:40;background:rgba(6,9,12,0.74);display:flex;align-items:center;justify-content:center;padding:12px}',
      '.trpg-dialog{width:min(700px,100%);max-height:88dvh;overflow-y:auto;border-radius:16px;border:1px solid var(--line,#2c383d);background:var(--card,#161d23);color:var(--fg,#ebe3d2);padding:16px;display:flex;flex-direction:column;gap:12px;box-shadow:0 18px 48px rgba(0,0,0,0.45)}',
      '.trpg-dialog h3{margin:0;font-size:17px;font-family:var(--trpg-serif);letter-spacing:0.03em}',
      '.trpg-tabs{display:flex;flex-wrap:wrap;gap:6px}',
      '.trpg-tabs button{min-height:34px;padding:4px 11px;border-radius:999px;border:1px solid var(--line,#2c383d);background:transparent;color:var(--fg,#ebe3d2);font-size:13px;cursor:pointer}',
      '.trpg-tabs button.on{background:var(--accent,#c9a25e);color:var(--accent-ink,#14110b);border-color:var(--accent,#c9a25e);font-weight:600}',
      '.trpg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:8px}',
      '.trpg-kv{padding:8px 10px;border-radius:10px;border:1px solid var(--line,#2c383d);background:rgba(128,128,128,0.06);font-size:13px}',
      '.trpg-kv b{display:block;font-size:12px;color:var(--mut,#9ba59f);margin-bottom:2px}',
      '.trpg-clue{padding:10px 12px;border-radius:10px;border:1px solid var(--line,#2c383d);margin-bottom:6px;font-size:13px;line-height:1.6}',
      '.trpg-clue.truth{border-color:var(--ok,#629d82);background:rgba(98,157,130,0.1)}',
      '.trpg-clue.polluted{border-color:var(--warn,#d07d42);background:rgba(208,125,66,0.1)}',
      '.trpg-dialog input[type=text],.trpg-dialog textarea,.trpg-dialog select,.trpg-card select{width:100%;padding:7px 10px;border-radius:9px;border:1px solid var(--line,#2c383d);background:var(--bg,#0e1317);color:var(--fg,#ebe3d2);font:inherit}',
      '.trpg-card select.inline-sel{width:auto;max-width:100%;padding:5px 8px;min-height:36px}',
      '.trpg-setting-lbl{display:block;font-size:12px;color:var(--mut);margin:6px 0 4px}',
      '.trpg-note{font-size:12px;color:var(--mut);line-height:1.5}',
      '@media (max-width:520px){html[data-trpg-theme][data-trpg-mode] body #top{padding:4px 8px;gap:4px}html[data-trpg-theme][data-trpg-mode] body #menu{min-width:32px;min-height:32px;font-size:16px}html[data-trpg-theme][data-trpg-mode] body #normal-reply-settings{min-height:30px;padding:0 8px;font-size:11px}.trpg-hud{gap:3px;font-size:11px}.trpg-pill{padding:2px 6px;font-size:11px}.trpg-btn-mini{min-height:27px;padding:2px 7px;font-size:11px}.trpg-skill-wrap{padding:3px 6px;gap:3px}.trpg-skill-nav{width:24px;min-width:24px;height:28px}.trpg-skill-more{min-height:28px;padding:2px 7px;font-size:11px}.trpg-chip{min-height:30px;padding:3px 10px;font-size:12px}.trpg-panel{padding:7px 9px;gap:5px}.trpg-hints-fold{margin:0 9px 7px}.trpg-act-btn{min-height:35px;padding:5px 9px;font-size:13px}html[data-trpg-theme][data-trpg-mode] body .m.ai{padding:11px 13px}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------------- 2. IndexedDB Anti-SL 锁 + 骰录 + 重试契约账本 ---------------- */
  var DB_NAME = 'eleckoi-trpg-v1';
  var STORE_NAME = 'conv_store';
  function 存储键() {
    var wid = (根.__ElecKoiCardIdentity && (根.__ElecKoiCardIdentity.作品id || 根.__ElecKoiCardIdentity.workId)) || PACK.id || PACK.框架 || 'trpg';
    return 'ek-trpg/' + wid + '/' + (STATE.convId || 'default');
  }
  function 开IDB() {
    return new Promise(function (res) {
      if (typeof indexedDB === 'undefined') { res(null); return; }
      try {
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        };
        req.onsuccess = function () { res(req.result); };
        req.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  async function 读IDB() {
    var key = 存储键();
    var db = await 开IDB();
    var empty = { locks: {}, logs: [], txContracts: {}, pcBio: '' };
    if (!db) {
      try { return Object.assign(empty, JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(key) : '') || 'null') || {}); }
      catch (e) { return empty; }
    }
    return new Promise(function (res) {
      try {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var rq = tx.objectStore(STORE_NAME).get(key);
        rq.onsuccess = function () { res(Object.assign(empty, rq.result || {})); };
        rq.onerror = function () { res(empty); };
      } catch (e) { res(empty); }
    });
  }
  async function 写IDB(data) {
    var key = 存储键();
    var payload = {
      locks: data.locks || STATE.locks || {},
      logs: data.logs || STATE.rollLogs || [],
      txContracts: data.txContracts || STATE.txContracts || {},
      pcBio: data.pcBio != null ? data.pcBio : (STATE.pcBio || '')
    };
    var db = await 开IDB();
    if (!db) {
      try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(payload)); } catch (e) {}
      return;
    }
    return new Promise(function (res) {
      try {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(payload, key);
        tx.oncomplete = function () { res(); };
        tx.onerror = function () { res(); };
      } catch (e) { res(); }
    });
  }
  async function 记骰录与锁(lockKey, resolution, logEntry) {
    if (lockKey) STATE.locks[lockKey] = { res: resolution, ts: Date.now() };
    if (logEntry) {
      STATE.rollLogs.push(logEntry);
      if (STATE.rollLogs.length > 60) STATE.rollLogs = STATE.rollLogs.slice(-60);
    }
    await 写IDB({ locks: STATE.locks, logs: STATE.rollLogs });
  }
  async function 记待发契约(txId, contract, actionText) {
    if (!txId) return;
    STATE.txContracts[txId] = { contract: 深(contract), actionText: actionText || '' };
    var ks = Object.keys(STATE.txContracts);
    if (ks.length > 10) {
      ks.slice(0, ks.length - 10).forEach(function (oldK) { delete STATE.txContracts[oldK]; });
    }
    await 写IDB({ txContracts: STATE.txContracts });
  }

  /* ---------------- 3. navigator.locks 串行化 ---------------- */
  var memQueue = Promise.resolve();
  function 持锁(fn) {
    var key = 'ek-trpg-sync-' + (STATE.convId || 'default');
    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request(key, fn);
    }
    memQueue = memQueue.then(fn, fn);
    return memQueue;
  }

  /* ---------------- 4. 建角与初始化状态（短 pc + 预算与属性联动） ---------------- */
  function 属性步长(a) {
    var span = Math.max(1, 数(a && a.max, 100) - 数(a && a.min, 0));
    if (span <= 10) return 1;
    if (span <= 25) return 2;
    return 5;
  }

  function 建角预算信息() {
    var attrsList = PACK.属性 || [];
    var initSum = attrsList.reduce(function (s, a) { return s + 数(a.init, 10); }, 0);
    var minSum = attrsList.reduce(function (s, a) { return s + 数(a.min, 0); }, 0);
    var rawBudget = PACK.建角 && PACK.建角.point_buy_budget != null ? 数(PACK.建角.point_buy_budget, initSum) : initSum;
    var budget = Math.max(minSum, rawBudget);
    var used = attrsList.reduce(function (s, a) {
      var v = STATE.creationAttrs[a.id] != null ? 数(STATE.creationAttrs[a.id], 数(a.init, 10)) : 数(a.init, 10);
      return s + v;
    }, 0);
    return { budget: budget, used: used, remaining: budget - used };
  }

  function 建角初始状态(preset, customName, customAttrs, isCustomMode) {
    var attrs = Object.assign({}, (preset && preset.attrs) || {}, customAttrs || {});
    var attrDefMap = Object.create(null);
    (PACK.属性 || []).forEach(function (a) {
      attrDefMap[a.id] = a;
      if (attrs[a.id] == null) attrs[a.id] = 数(a.init, 10);
    });
    var skills = Object.assign({}, (preset && preset.skills) || {});
    var mode = 文(PACK.规则 && PACK.规则.dice_mode) || 'ndm_sum';
    var comp = 文(PACK.规则 && PACK.规则.comparator) || 'gte_dc';
    (PACK.技能 || []).forEach(function (s) {
      if (skills[s.id] == null) skills[s.id] = 数(s.base, 0);
      if (isCustomMode && s.attr && attrDefMap[s.attr]) {
        var av = 数(attrs[s.attr], 数(attrDefMap[s.attr].init, 0));
        var aInit = 数(attrDefMap[s.attr].init, 0);
        if (mode === 'pool_highest') {
          skills[s.id] = Math.max(0, 整数(av, 0));
        } else if (comp === 'band' && mode === 'ndm_sum') {
          skills[s.id] = 整数(av, 0);
        } else if (mode === 'd100_tier') {
          skills[s.id] = 限(整数(数(s.base, 25) + Math.round((av - aInit) * 0.5), 25), 5, 95);
        }
      }
    });
    var derived = K.计算派生(attrs, PACK.派生);
    var resources = {};
    (PACK.资源 || []).forEach(function (r) {
      if (!r || !r.id) return;
      if (r.type === 'usage_die') {
        resources[r.id] = { mode: 'usage_die', die: (r.usage_chain && r.usage_chain[0]) || 'd8', cur: 1, max: 1 };
      } else {
        var initVal = 数(r.init, 10);
        if (r.id === 'hp' && derived.hp_max != null) initVal = derived.hp_max;
        if (r.id === 'san' && derived.san_init != null) initVal = derived.san_init;
        resources[r.id] = { cur: initVal, max: Math.max(initVal, 数(r.max, initVal)) };
      }
    });
    var items = {};
    (PACK.道具 || []).forEach(function (it) {
      if (!it || !it.id) return;
      if (it.consume_mode === 'usage_die') {
        items[it.id] = { mode: 'usage_die', die: (it.usage_chain && it.usage_chain[0]) || 'd8', charges: 1 };
      } else if (it.consume_mode === 'infinite') {
        items[it.id] = { mode: 'infinite', charges: 1 };
      } else {
        items[it.id] = { mode: 'charges', charges: 整数(it.init_charges, 1) };
      }
    });
    return {
      pc: {
        id: (preset && preset.id) || 'pc_custom',
        name: 文(customName) || (preset && preset.name) || '调查员',
        role: isCustomMode ? '自建角色' : ((preset && preset.role) || '')
      },
      scene: (PACK.场景 && PACK.场景[0] && PACK.场景[0].id) || '',
      phase: 'explore',
      attrs: attrs,
      skills: skills,
      resources: resources,
      clocks: {},
      clocks_fired: {},
      tags: [],
      decks: {},
      items: items,
      clues: {},
      flags: {},
      encounter: null,
      followup_queue: []
    };
  }

  async function 写入检查点与契约(ckptObj, contractVars) {
    var patch = Object.assign({}, contractVars || {});
    patch._trpg_ckpt = K.编码检查点(ckptObj, SALT);
    STATE.ckpt = ckptObj;
    if (api && api.variables && typeof api.variables.merge === 'function') {
      await api.variables.merge(patch);
    }
  }

  /* ---------------- 5. 核心动作执行器 ---------------- */
  function 取档效果(outcomes, degree) {
    if (!outcomes || typeof outcomes !== 'object') return [];
    if (degree === 'crit_success') return outcomes.crit_success || outcomes.success || [];
    if (degree === 'success') return outcomes.success || [];
    if (degree === 'partial') return outcomes.partial || [];
    if (degree === 'failure') return outcomes.failure || [];
    if (degree === 'crit_failure') return outcomes.crit_failure || outcomes.failure || [];
    return [];
  }

  function 构造掷骰规格(skillId, hotzone) {
    var st = STATE.ckpt.state;
    return K.构造检定(st, PACK, skillId, hotzone, {});
  }

  function 遭遇体力定性(enc) {
    if (!enc) return '';
    var cur = 整数(enc.hp_cur, 1);
    var max = Math.max(1, 整数(enc.hp_max, 3));
    if (cur <= 1 && max > 1) return '摇摇欲坠';
    if (cur < max) return '已显颓势';
    return '气息强盛';
  }

  function 执行并准备提交(actionText, hotzone, skillId, opts) {
    if (是否忙()) return;
    var o = opts || {};
    var st = STATE.ckpt.state;
    var aid = STATE.ckpt.baseAid || 'open';
    var lockKey = aid + '::' + (hotzone ? ('hz:' + hotzone.id) : ('sk:' + (skillId || 'chat')));

    if (hotzone && hotzone.impossible) {
      STATE.statusTip = '当前条件无法直接硬闯该目标';
      渲染UI();
      return;
    }

    if (hotzone && hotzone.no_roll) {
      var resNoRoll = { degree: 'success', degreeLabel: '直接行动', roll: null, complications: [], blind: false };
      应用判定并处理队列(st, resNoRoll, actionText, skillId || (hotzone && hotzone.skill) || '', hotzone, o.extraHints || []);
      return;
    }

    var built = 构造掷骰规格(skillId || (hotzone && hotzone.skill) || '', hotzone);
    var cached = STATE.locks[lockKey];
    var resolution;
    if (cached && cached.res && !o.forceNew) {
      resolution = 深(cached.res);
    } else {
      var roll = K.掷骰(built.spec, built.opts);
      resolution = K.判定(roll, built.targetSpec, PACK.规则, PACK.规则.degree_labels);
      记骰录与锁(lockKey, resolution, {
        ts: Date.now(),
        action: actionText,
        skill: built.skillName,
        degree: resolution.degreeLabel,
        blind: resolution.blind,
        rolls: resolution.blind ? [] : (roll.rolls || []),
        total: resolution.blind ? null : resolution.total,
        target: resolution.blind ? null : (resolution.effectiveTarget != null ? resolution.effectiveTarget : resolution.target)
      });
    }

    var interOps = K.可用干涉(st, PACK, resolution);
    if (interOps.length && !o.skipIntervention) {
      STATE.pendingIntervention = {
        lockKey: lockKey,
        actionText: actionText,
        hotzone: hotzone,
        skillId: built.skillId || skillId || (hotzone && hotzone.skill) || '',
        built: built,
        resolution: resolution,
        ops: interOps,
        state: st,
        extraHints: o.extraHints || []
      };
      渲染UI();
      return;
    }

    应用判定并处理队列(st, resolution, actionText, built.skillId || skillId || (hotzone && hotzone.skill) || '', hotzone, o.extraHints || []);
  }

  function 应用判定并处理队列(state, resolution, actionText, skillId, hotzone, extraHints) {
    var efList = 取档效果(hotzone && hotzone.outcomes, resolution.degree);
    var efRes = K.执行效果(state, PACK, efList, { skillId: skillId });
    var allHints = (extraHints || []).concat(efRes.contractHints || []);

    /* BitD 立场/效果真实生效：仅在有实际掷骰时影响风险时钟推进与定性叙事力度 */
    if (PACK.规则 && PACK.规则.enable_position_effect && resolution && resolution.roll) {
      var posLabel = STATE.position === 'controlled' ? '可控立场' : (STATE.position === 'desperate' ? '绝境搏命' : '冒险立场');
      var effLabel = STATE.effect === 'limited' ? '有限收效' : (STATE.effect === 'great' ? '极佳收效' : '标准收效');
      allHints.push('以' + posLabel + '追求' + effLabel);
      if (STATE.position === 'desperate' && (resolution.degree === 'failure' || resolution.degree === 'crit_failure')) {
        var firstClk = (PACK.时钟 || [])[0];
        if (firstClk) {
          var ckRes = K.执行效果(efRes.nextState, PACK, [{ op: 'tick_clock', target: firstClk.id, delta: 1 }], { isFollowup: true });
          efRes.nextState = ckRes.nextState;
          allHints = allHints.concat(ckRes.contractHints || []);
        }
      } else if (STATE.effect === 'great' && (resolution.degree === 'crit_success' || resolution.degree === 'success')) {
        allHints.push('本次成效格外扎实，赢得了可观的先手主动权');
      }
    }

    /* 遭遇战双向闭环：玩家命中削减敌方 hp_cur，归零自动击败脱战；未压制则吃预告意图 */
    if (efRes.nextState.encounter && efRes.nextState.encounter.threat_id) {
      var th = (PACK.威胁 || []).filter(function (x) { return x && x.id === efRes.nextState.encounter.threat_id; })[0];
      if (th) {
        var enc = efRes.nextState.encounter;
        if (enc.hp_max == null) enc.hp_max = Math.max(1, 整数(th.hp_tiers, 3));
        if (enc.hp_cur == null) enc.hp_cur = enc.hp_max;

        var isEncounterRoll = !!(hotzone && (hotzone.threat_id || hotzone._isEncounterAction));
        if (isEncounterRoll) {
          if (hotzone._isEscape) {
            if (resolution.degree === 'crit_success' || resolution.degree === 'success') {
              efRes.nextState.phase = 'explore';
              efRes.nextState.encounter = null;
              allHints.push('你抓准空档顺利甩脱了「' + th.name + '」的纠缠');
              enc = null;
            } else {
              allHints.push('脱身受阻，「' + th.name + '」仍死死咬住不放');
            }
          } else {
            if (resolution.degree === 'crit_success') {
              enc.hp_cur = Math.max(0, enc.hp_cur - 2);
              allHints.push('你抓准要害重创了「' + th.name + '」');
            } else if (resolution.degree === 'success' || resolution.degree === 'partial') {
              enc.hp_cur = Math.max(0, enc.hp_cur - 1);
              allHints.push('你成功压制了「' + th.name + '」的势头');
            }
            if (enc.hp_cur <= 0) {
              efRes.nextState.phase = 'explore';
              efRes.nextState.encounter = null;
              efRes.nextState.flags['defeated_' + th.id] = true;
              allHints.push('彻底击退并瓦解了强敌「' + th.name + '」，危机暂告解除');
              enc = null;
            }
          }
        }

        if (enc && Array.isArray(th.intents) && th.intents.length) {
          var idx = 整数(enc.intent_idx, 0) % th.intents.length;
          var intent = th.intents[idx];
          if (resolution.degree === 'failure' || resolution.degree === 'crit_failure' || resolution.degree === 'partial') {
            if (intent && Array.isArray(intent.effects)) {
              var enemyRes = K.执行效果(efRes.nextState, PACK, intent.effects, { isFollowup: true });
              efRes.nextState = enemyRes.nextState;
              allHints = allHints.concat(enemyRes.contractHints || []);
            }
          }
          if (efRes.nextState.encounter) {
            efRes.nextState.encounter.intent_idx = (idx + 1) % th.intents.length;
            efRes.nextState.encounter.turn = 整数(efRes.nextState.encounter.turn, 1) + 1;
          }
        }
      }
    }

    if (efRes.followups && efRes.followups.length) {
      STATE.pendingFollowups = {
        actionText: actionText,
        primaryResolution: resolution,
        state: efRes.nextState,
        hints: allHints,
        queue: efRes.followups.slice(0, 3)
      };
      STATE.pendingIntervention = null;
      渲染UI();
      return;
    }

    提交并发送AI(efRes.nextState, resolution, allHints, actionText);
  }

  function 完成效果并发送(state, efList, resolution, actionText, skillId) {
    var efRes = K.执行效果(state, PACK, efList, { skillId: skillId });
    提交并发送AI(efRes.nextState, resolution, efRes.contractHints || [], actionText);
  }

  function 默认后续失手效果() {
    var r0 = (PACK.资源 || []).filter(function (r) { return r && r.id && r.type !== 'usage_die'; })[0];
    if (!r0) return [];
    var delta = r0.direction === 'up_is_bad' ? 1 : -2;
    return [{ op: 'mod_resource', target: r0.id, delta: delta }];
  }

  function 走一步后续队列() {
    if (是否忙()) return;
    var pf = STATE.pendingFollowups;
    if (!pf || !pf.queue.length) return;
    var item = pf.queue.shift();
    var aid = (STATE.ckpt && STATE.ckpt.baseAid) || 'open';
    var lockKey = aid + '::fu:' + (item.id || item.skill);
    var built = K.构造检定(pf.state, PACK, item.skill, { difficulty: item.difficulty, dc: item.dc, blind: item.blind }, {});
    var cached = STATE.locks[lockKey];
    var res;
    if (cached && cached.res) {
      res = 深(cached.res);
    } else {
      var roll = K.掷骰(built.spec, built.opts);
      res = K.判定(roll, built.targetSpec, PACK.规则, PACK.规则.degree_labels);
      记骰录与锁(lockKey, res, {
        ts: Date.now(),
        action: '后续反应 · ' + item.reason,
        skill: built.skillName,
        degree: res.degreeLabel,
        blind: res.blind,
        rolls: res.blind ? [] : (roll.rolls || []),
        total: res.blind ? null : res.total,
        target: res.blind ? null : (res.effectiveTarget != null ? res.effectiveTarget : res.target)
      });
    }
    var customEfs = item.outcomes ? 取档效果(item.outcomes, res.degree) : null;
    var efs = (customEfs && customEfs.length) ? customEfs
      : ((res.degree === 'failure' || res.degree === 'crit_failure') ? 默认后续失手效果() : []);
    var efOut = K.执行效果(pf.state, PACK, efs, { isFollowup: true, skillId: built.skillId });
    pf.state = efOut.nextState;
    pf.hints.push(item.reason + '（' + res.degreeLabel + '）');
    pf.hints = pf.hints.concat(efOut.contractHints || []);
    if (!pf.queue.length) {
      var finalState = pf.state, finalRes = pf.primaryResolution, finalHints = pf.hints, finalAct = pf.actionText;
      STATE.pendingFollowups = null;
      提交并发送AI(finalState, finalRes, finalHints, finalAct);
    } else {
      渲染UI();
    }
  }

  async function 提交并发送AI(nextState, resolution, hints, actionText, prebuiltContract) {
    if (是否忙()) return false;
    STATE.pendingIntervention = null;
    STATE.pendingPrecheck = null;
    STATE.pendingFollowups = null;
    STATE.chkSkillOverride = '';
    STATE.statusTip = '';
    var contract = prebuiltContract ? 深(prebuiltContract) : K.生成契约(nextState, PACK, { resolution: resolution, hints: hints, narrativeStyle: PREFS.narrativeStyle }, actionText);
    var txId = 'tx_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000).toString(36);
    var diffPatch = K.计算状态差分(STATE.ckpt.state, nextState);
    var newCkpt = {
      v: 1,
      state: STATE.ckpt.state,
      baseAid: STATE.ckpt.baseAid || '',
      evtAid: STATE.ckpt.evtAid || '',
      openId: STATE.openId || STATE.ckpt.openId || '',
      stagedDelta: {
        txId: txId,
        parentAid: STATE.ckpt.baseAid || '',
        patch: diffPatch,
        actionText: actionText
      }
    };
    STATE.sending = true;
    渲染UI();
    try {
      await 记待发契约(txId, contract, actionText);
      await 持锁(async function () {
        await 写入检查点与契约(newCkpt, contract);
      });
      if (typeof sendOriginFn === 'function') {
        var ok = await sendOriginFn(actionText, true);
        if (!ok) {
          var genSt = null;
          try { if (api && api.chat && typeof api.chat.getGenerationState === 'function') genSt = await api.chat.getGenerationState(); } catch (e0) {}
          STATE.statusTip = (genSt && genSt.active)
            ? '守密人正在推演与执笔，请稍候…'
            : '消息尚未送达或已中断，已保留本轮结算结果，可点击重试发送。';
        }
        return !!ok;
      }
      return true;
    } catch (e) {
      STATE.statusTip = '提交失败：' + ((e && e.message) || e);
      return false;
    } finally {
      STATE.sending = false;
      STATE.selectedSkillId = '';
      渲染UI();
    }
  }

  async function 重发待发结果(sd) {
    if (是否忙() || !sd) return false;
    STATE.statusTip = '';
    var saved = STATE.txContracts && STATE.txContracts[sd.txId];
    var folded = K.合并Patch(STATE.ckpt.state, sd.patch);
    var contract = (saved && saved.contract) ? 深(saved.contract) : K.生成契约(folded, PACK, {
      resolution: { degree: 'partial', degreeLabel: '延续上轮已落定判定', complications: [], blind: false },
      hints: ['严格沿用上轮已落定结果继续演出']
    }, sd.actionText || '继续上一步行动');
    STATE.sending = true;
    渲染UI();
    try {
      await 持锁(async function () {
        await 写入检查点与契约(STATE.ckpt, contract);
      });
      if (typeof sendOriginFn === 'function') {
        var ok = await sendOriginFn(sd.actionText || '继续上一步行动', true);
        if (!ok) STATE.statusTip = '重试尚未送达，已继续保留本轮结算结果。';
        return !!ok;
      }
      return true;
    } catch (e) {
      STATE.statusTip = '重试失败：' + ((e && e.message) || e);
      return false;
    } finally {
      STATE.sending = false;
      渲染UI();
    }
  }

  async function 发送纯对话(text) {
    if (是否忙()) return false;
    STATE.statusTip = '';
    var st = STATE.ckpt && STATE.ckpt.state;
    var cleanVars = K.生成契约(st, PACK, {
      resolution: null,
      narrativeStyle: PREFS.narrativeStyle,
      hints: ['自动判断玩家行动是否需要检定：纯对话或日常轻问询直接自然演出；一旦涉及暗中搜查、套话、潜行、动手、试探机关或直面诡异等不确定风险，停在悬念处并在末行独占一行输出 @@CHK 技能|regular|简短事件@@']
    }, text);
    STATE.sending = true;
    渲染UI();
    try {
      await 持锁(async function () {
        if (api && api.variables && typeof api.variables.merge === 'function') {
          await api.variables.merge(cleanVars);
        }
      });
      if (typeof sendOriginFn === 'function') {
        var ok = await sendOriginFn(text, true);
        if (!ok) {
          var genSt2 = null;
          try { if (api && api.chat && typeof api.chat.getGenerationState === 'function') genSt2 = await api.chat.getGenerationState(); } catch (e0) {}
          STATE.statusTip = (genSt2 && genSt2.active)
            ? '守密人正在推演与执笔，请稍候…'
            : '发送未完成，请稍后重试。';
        }
        return !!ok;
      }
      return true;
    } catch (e) {
      STATE.statusTip = '发送失败：' + ((e && e.message) || e);
      return false;
    } finally {
      STATE.sending = false;
      渲染UI();
    }
  }

  /* ---------------- 6. UI 渲染（签名防闪断 · 保留 @@O · 窄屏减压） ---------------- */
  function 当前场景对象() {
    var st = STATE.ckpt && STATE.ckpt.state;
    if (!st) return null;
    return (PACK.场景 || []).filter(function (s) { return s && s.id === st.scene; })[0] || (PACK.场景 || [])[0] || null;
  }

  function 找选中模型项(catalog, modelKey) {
    if (!catalog || !Array.isArray(catalog.items) || !modelKey) return null;
    var sep = modelKey.indexOf('::');
    if (sep <= 0) return null;
    var cid = modelKey.slice(0, sep);
    var mid = modelKey.slice(sep + 2);
    for (var i = 0; i < catalog.items.length; i++) {
      var cfg = catalog.items[i];
      if (!cfg || cfg.configId !== cid || cfg.enabled === false) continue;
      var ms = Array.isArray(cfg.models) ? cfg.models : [];
      for (var j = 0; j < ms.length; j++) {
        if (ms[j] && ms[j].id === mid && ms[j].enabled !== false) {
          return { config: cfg, model: ms[j] };
        }
      }
    }
    return null;
  }

  async function 加载模型目录(force) {
    if (STATE.modelLoading && !force) return;
    if (!api || !api.chat || typeof api.chat.getModels !== 'function') {
      STATE.modelCatalog = null;
      STATE.modelError = '';
      return;
    }
    STATE.modelLoading = true;
    STATE.modelError = '';
    try {
      var res = await api.chat.getModels();
      STATE.modelCatalog = res || { items: [], current: null };
      var cur = res && res.current;
      if (cur && cur.configId && cur.model) {
        STATE.selectedModelKey = cur.configId + '::' + cur.model;
        STATE.selectedEffort = cur.reasoningEffort || '';
      } else if (!STATE.selectedModelKey && res && Array.isArray(res.items)) {
        for (var i = 0; i < res.items.length; i++) {
          var c = res.items[i];
          if (c && c.enabled !== false && Array.isArray(c.models)) {
            var m0 = c.models.filter(function (x) { return x && x.enabled !== false; })[0];
            if (m0) {
              STATE.selectedModelKey = c.configId + '::' + m0.id;
              STATE.selectedEffort = (Array.isArray(m0.reasoningEfforts) && m0.reasoningEfforts[0]) || '';
              break;
            }
          }
        }
      }
    } catch (e) {
      STATE.modelError = '读取模型目录失败：' + ((e && e.message) || e);
    } finally {
      STATE.modelLoading = false;
    }
  }

  async function 应用模型切换() {
    if (!api || !api.chat || typeof api.chat.selectModel !== 'function') {
      STATE.modelError = '当前宿主环境未提供模型切换接口';
      渲染弹窗(true);
      return;
    }
    var picked = 找选中模型项(STATE.modelCatalog, STATE.selectedModelKey);
    if (!picked) {
      STATE.modelError = '请先选择一个可用模型';
      渲染弹窗(true);
      return;
    }
    STATE.modelLoading = true;
    STATE.modelError = '';
    STATE.modelNotice = '';
    渲染弹窗(true);
    try {
      var payload = { configId: picked.config.configId, model: picked.model.id };
      var efforts = Array.isArray(picked.model.reasoningEfforts) ? picked.model.reasoningEfforts : [];
      if (efforts.length && STATE.selectedEffort && efforts.indexOf(STATE.selectedEffort) >= 0) {
        payload.reasoningEffort = STATE.selectedEffort;
      }
      await api.chat.selectModel(payload);
      var readback = typeof api.chat.getModels === 'function' ? await api.chat.getModels() : null;
      if (readback) {
        STATE.modelCatalog = readback;
        var cur = readback.current;
        if (!cur || cur.configId !== payload.configId || cur.model !== payload.model) {
          throw new Error('回读当前模型与所选不一致');
        }
        STATE.selectedModelKey = cur.configId + '::' + cur.model;
        STATE.selectedEffort = cur.reasoningEffort || '';
      }
      var dispName = (picked.model.name || picked.model.id) + (payload.reasoningEffort ? (' · 思考:' + payload.reasoningEffort) : '');
      STATE.modelNotice = '✓ 已切换至 ' + dispName;
    } catch (e) {
      STATE.modelError = '切换模型失败：' + ((e && e.message) || e);
    } finally {
      STATE.modelLoading = false;
      渲染弹窗(true);
    }
  }

  function 渲染顶栏HUD() {
    同步主题属性();
    刷新输入框占位();
    if (typeof document === 'undefined') return;
    var top = document.getElementById('top');
    if (!top) return;
    var hud = document.getElementById('trpg-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'trpg-hud';
      hud.className = 'trpg-hud';
      top.appendChild(hud);
    }
    var st = STATE.ckpt && STATE.ckpt.state;
    if (!st) {
      if (STATE.lastHudSig !== 'EMPTY') { hud.innerHTML = ''; STATE.lastHudSig = 'EMPTY'; }
      return;
    }
    var sc = 当前场景对象();
    var h = '';
    if (sc) h += '<span class="trpg-pill">📍 ' + 安(sc.name) + '</span>';
    (PACK.资源 || []).slice(0, 3).forEach(function (r) {
      var valObj = st.resources && st.resources[r.id];
      if (!valObj) return;
      var txt = r.type === 'usage_die' ? (valObj.die || 'd8') : (整数(valObj.cur, 0) + '/' + 整数(valObj.max, 10));
      var low = r.type !== 'usage_die' && (r.direction === 'up_is_bad' ? valObj.cur >= valObj.max * 0.7 : valObj.cur <= valObj.max * 0.3);
      var isSan = (r.id === 'san' || r.id === 'composure' || r.id === 'stress');
      h += '<span class="trpg-pill' + (low ? ' warn' : '') + (isSan ? ' san-warn' : '') + '">' + 安(r.name) + ' ' + 安(txt) + '</span>';
    });
    h += '<button type="button" class="trpg-btn-mini" data-trpg-drawer="clues">📋 档案</button>';
    h += '<button type="button" class="trpg-btn-mini" data-trpg-drawer="logs">🎲 骰录</button>';
    h += '<button type="button" class="trpg-btn-mini" data-trpg-drawer="settings">⚙ 模型/设定</button>';
    if (h !== STATE.lastHudSig) {
      hud.innerHTML = h;
      STATE.lastHudSig = h;
    }
    if (!hud.__bound) {
      hud.__bound = true;
      hud.addEventListener('click', function (e) {
        var b = e.target && e.target.closest && e.target.closest('[data-trpg-drawer]');
        if (!b) return;
        STATE.drawerTab = b.getAttribute('data-trpg-drawer') || 'sheet';
        STATE.drawerOpen = true;
        STATE.lastModalSig = '';
        if (STATE.drawerTab === 'settings' && !STATE.modelCatalog) {
          加载模型目录(false).then(function () {
            if (STATE.drawerOpen && STATE.drawerTab === 'settings') 渲染弹窗(true);
          });
        }
        渲染弹窗(true);
      });
    }
  }

  function 更新技能条导航状态() {
    if (typeof document === 'undefined') return;
    var wrap = document.getElementById('trpg-skill-wrap');
    var sbar = document.getElementById('trpg-skill-bar');
    if (!wrap || !sbar || typeof wrap.querySelector !== 'function') return;
    var prevBtn = wrap.querySelector('[data-trpg-snav="-1"]');
    var nextBtn = wrap.querySelector('[data-trpg-snav="1"]');
    var moreBtn = wrap.querySelector('[data-trpg-sexpand]');
    var expanded = !!STATE.skillsExpanded;
    if (sbar.classList) {
      if (expanded) sbar.classList.add('expanded');
      else sbar.classList.remove('expanded');
    }
    var overflow = !expanded && (sbar.scrollWidth > sbar.clientWidth + 4);
    if (prevBtn) {
      prevBtn.hidden = !overflow;
      prevBtn.disabled = !overflow || sbar.scrollLeft <= 2;
    }
    if (nextBtn) {
      nextBtn.hidden = !overflow;
      nextBtn.disabled = !overflow || (sbar.scrollLeft + sbar.clientWidth >= sbar.scrollWidth - 2);
    }
    if (moreBtn) {
      moreBtn.hidden = !(overflow || expanded);
      moreBtn.textContent = expanded ? '收起 ▴' : '全部 ▾';
      if (moreBtn.classList) {
        if (expanded) moreBtn.classList.add('on');
        else moreBtn.classList.remove('on');
      }
    }
  }

  function 渲染技能胶囊条() {
    if (typeof document === 'undefined') return;
    var app = document.getElementById('app');
    var bar = document.getElementById('bar');
    if (!app || !bar) return;
    var wrap = document.getElementById('trpg-skill-wrap');
    var sbar = document.getElementById('trpg-skill-bar');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'trpg-skill-wrap';
      wrap.className = 'trpg-skill-wrap';
      wrap.innerHTML =
        '<button type="button" class="trpg-skill-nav" data-trpg-snav="-1" aria-label="向左查看技能" hidden>‹</button>' +
        '<div id="trpg-skill-bar" class="trpg-skill-bar"></div>' +
        '<button type="button" class="trpg-skill-nav" data-trpg-snav="1" aria-label="向右查看技能" hidden>›</button>' +
        '<button type="button" class="trpg-skill-more" data-trpg-sexpand="1" hidden>全部 ▾</button>';
      app.insertBefore(wrap, bar);
      sbar = document.getElementById('trpg-skill-bar');
      wrap.addEventListener('click', function (e) {
        var nav = e.target && e.target.closest && e.target.closest('[data-trpg-snav]');
        if (nav && sbar) {
          var dir = Number(nav.getAttribute('data-trpg-snav')) || 1;
          var step = Math.max(140, Math.round((sbar.clientWidth || 260) * 0.65));
          if (typeof sbar.scrollBy === 'function') sbar.scrollBy({ left: dir * step, behavior: 'smooth' });
          else sbar.scrollLeft = (sbar.scrollLeft || 0) + dir * step;
          setTimeout(更新技能条导航状态, 180);
          return;
        }
        var exp = e.target && e.target.closest && e.target.closest('[data-trpg-sexpand]');
        if (exp) {
          STATE.skillsExpanded = !STATE.skillsExpanded;
          更新技能条导航状态();
          return;
        }
        var ch = e.target && e.target.closest && e.target.closest('[data-trpg-skill]');
        if (!ch) return;
        var sid = ch.getAttribute('data-trpg-skill') || '';
        STATE.selectedSkillId = (STATE.selectedSkillId === sid) ? '' : sid;
        刷新输入框占位();
        渲染技能胶囊条();
        if (typeof ch.scrollIntoView === 'function') {
          try { ch.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' }); } catch (err) {}
        }
      });
      if (sbar) {
        sbar.addEventListener('wheel', function (e) {
          if (STATE.skillsExpanded || sbar.scrollWidth <= sbar.clientWidth + 4) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            sbar.scrollLeft += e.deltaY;
            e.preventDefault();
            更新技能条导航状态();
          }
        }, { passive: false });
        sbar.addEventListener('scroll', 更新技能条导航状态);
      }
      if (typeof 根.addEventListener === 'function' && !wrap.__resizeBound) {
        wrap.__resizeBound = true;
        根.addEventListener('resize', 更新技能条导航状态);
      }
    }
    if (!PREFS.manualSkillBar) {
      STATE.selectedSkillId = '';
      wrap.hidden = true;
      var pbarOff = document.getElementById('trpg-pos-bar');
      if (pbarOff) pbarOff.hidden = !(PACK.规则 && PACK.规则.enable_position_effect && STATE.pendingAction && STATE.pendingAction.type === 'hotzone');
      return;
    }
    wrap.hidden = false;
    if (!sbar) return;
    var h = '<button type="button" class="trpg-chip' + (!STATE.selectedSkillId ? ' on' : '') + '" data-trpg-skill="">💬 纯对话</button>';
    (PACK.技能 || []).forEach(function (sk) {
      if (!sk || !sk.id) return;
      h += '<button type="button" class="trpg-chip' + (STATE.selectedSkillId === sk.id ? ' on' : '') + '" data-trpg-skill="' + 安(sk.id) + '">🎲 ' + 安(sk.name) + '</button>';
    });
    var sig = h + '|' + STATE.position + '|' + STATE.effect + '|' + STATE.selectedSkillId + '|' + (STATE.skillsExpanded ? '1' : '0');
    if (sig !== STATE.lastSkillSig) {
      sbar.innerHTML = h;
      STATE.lastSkillSig = sig;
      var pbar = document.getElementById('trpg-pos-bar');
      if (PACK.规则 && PACK.规则.enable_position_effect && (STATE.selectedSkillId || (STATE.pendingAction && STATE.pendingAction.type === 'hotzone'))) {
        if (!pbar) {
          pbar = document.createElement('div');
          pbar.id = 'trpg-pos-bar';
          pbar.className = 'trpg-pos-bar';
          app.insertBefore(pbar, bar);
          pbar.addEventListener('change', function (e) {
            if (e.target.id === 'trpg-pos-sel') STATE.position = e.target.value;
            if (e.target.id === 'trpg-eff-sel') STATE.effect = e.target.value;
          });
        }
        pbar.hidden = false;
        pbar.innerHTML = '<span>立场</span><select id="trpg-pos-sel"><option value="controlled"' + (STATE.position === 'controlled' ? ' selected' : '') + '>可控</option><option value="risky"' + (STATE.position === 'risky' ? ' selected' : '') + '>冒险</option><option value="desperate"' + (STATE.position === 'desperate' ? ' selected' : '') + '>绝境</option></select>' +
          '<span>效果</span><select id="trpg-eff-sel"><option value="limited"' + (STATE.effect === 'limited' ? ' selected' : '') + '>有限</option><option value="standard"' + (STATE.effect === 'standard' ? ' selected' : '') + '>标准</option><option value="great"' + (STATE.effect === 'great' ? ' selected' : '') + '>极佳</option></select>';
      } else if (pbar) {
        pbar.hidden = true;
      }
    }
    更新技能条导航状态();
  }

  function 槽HTML() {
    var busy = 是否忙();
    var disBusy = busy ? ' disabled' : '';
    if (!STATE.ckpt || !STATE.ckpt.state) {
      return '<div class="trpg-panel"><button type="button" class="trpg-act-btn primary" data-trpg-open-create="1">🎭 创建或选择跑团角色开始游戏</button></div>';
    }
    var st = STATE.ckpt.state;
    var h = '<div class="trpg-panel">';

    if (STATE.statusTip) {
      h += '<div class="trpg-card alert">' + 安(STATE.statusTip) + '</div>';
    }

    if (STATE.ckpt.stagedDelta) {
      var sd = STATE.ckpt.stagedDelta;
      h += '<div class="trpg-card alert"><b>上次行动尚未送达 AI（已保留判定，不会重复扣费）</b><div class="trpg-row" style="margin-top:6px">' +
        '<button type="button" class="trpg-act-btn primary" data-trpg-retry="1"' + disBusy + '>↻ 重试发送「' + 安(sd.actionText || '上一步') + '」</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-undo-staged="1"' + disBusy + '>↩ 撤销待发（保留锁）</button>' +
        '</div></div>';
    }

    if (STATE.pendingPrecheck) {
      var pc = STATE.pendingPrecheck;
      h += '<div class="trpg-card alert"><b>技能建议</b>：' + 安(pc.message) + '<div class="trpg-row" style="margin-top:6px">' +
        '<button type="button" class="trpg-act-btn primary" data-trpg-precheck="use-rec"' + disBusy + '>改用「' + 安(pc.recommendedName) + '」</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-precheck="keep"' + disBusy + '>坚持当前技能</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-precheck="cancel">取消</button>' +
        '</div></div>';
    }

    if (STATE.pendingFollowups && STATE.pendingFollowups.queue.length) {
      var curFu = STATE.pendingFollowups.queue[0];
      var fuSkDef = (PACK.技能 || []).filter(function (s) { return s && s.id === curFu.skill; })[0];
      h += '<div class="trpg-card alert"><b>⚠ 突发连带检定</b>：' + 安(curFu.reason) +
        '<div class="trpg-row" style="margin-top:6px"><button type="button" class="trpg-act-btn danger" data-trpg-followup="1"' + disBusy + '>🎲 立即进行连带检定（' + 安((fuSkDef && fuSkDef.name) || curFu.skill) + '）</button></div></div>';
      h += '</div>';
      return h;
    }

    if (STATE.pendingIntervention) {
      var iv = STATE.pendingIntervention;
      var degLine = iv.resolution.blind ? '暗骰已落定' : (iv.resolution.degreeLabel + '（点 ' + iv.resolution.total + '）');
      h += '<div class="trpg-card ok"><b>🎲 掷骰落定：' + 安(degLine) + '</b> — 确认直接演出或花费资源挽回：<div class="trpg-row" style="margin-top:6px">' +
        '<button type="button" class="trpg-act-btn primary" data-trpg-commit-iv="1"' + disBusy + '>▶ 直接演出</button>';
      iv.ops.forEach(function (op) {
        h += '<button type="button" class="trpg-act-btn danger" data-trpg-iv="' + 安(op.op) + '"' + disBusy + '>' + 安(op.label) + '</button>';
      });
      h += '</div></div></div>';
      return h;
    }

    if (STATE.pendingAction && STATE.pendingAction.label) {
      var pa = STATE.pendingAction;
      var paPrefix = pa.type === 'move' ? '📍 准备前往：' : (pa.type === 'item' ? '🎒 准备使用：' : '🎲 准备行动：');
      var paOkText = pa.type === 'move' ? '✅ 确认出发' : (pa.type === 'item' ? '✅ 确认使用' : (pa.blind ? '🕶 确认暗骰行动' : (pa.no_roll ? '✅ 确认行动' : '🎲 确认行动')));
      var paNote = pa.type === 'move'
        ? '点「确认出发」，或在下方输入框补充顺带对话/举动后点「发送」生效；点「取消」或再点一次地点即可撤回。'
        : '点确认直接行动，也可在下方输入框补充具体做法或台词后点「发送」；点「取消」即可撤回。';
      h += '<div class="trpg-card trpg-stage-bar"><b>' + paPrefix + '「' + 安(pa.label) + '」</b>' +
        '<div class="trpg-note" style="margin-top:4px">' + paNote + '</div>' +
        '<div class="trpg-row" style="margin-top:6px">' +
        '<button type="button" class="trpg-act-btn primary" data-trpg-stage-confirm="1"' + disBusy + '>' + paOkText + '</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-stage-cancel="1">✕ 取消</button>' +
        '</div></div>';
    }

    var chkKeyNow = STATE.latestChk ? (((STATE.ckpt && STATE.ckpt.baseAid) || '') + '::' + JSON.stringify(STATE.latestChk)) : '';
    if (STATE.latestChk && chkKeyNow !== STATE.dismissedChkKey) {
      var chkBuiltPreview = K.构造检定(st, PACK, STATE.chkSkillOverride || STATE.latestChk.skill, { difficulty: STATE.latestChk.difficulty }, {});
      var curChkSkillId = STATE.chkSkillOverride || chkBuiltPreview.skillId || STATE.latestChk.skill;
      var skillOpts = (PACK.技能 || []).map(function (sk) {
        if (!sk || !sk.id) return '';
        return '<option value="' + 安(sk.id) + '"' + (sk.id === curChkSkillId ? ' selected' : '') + '>' + 安(sk.name) + '</option>';
      }).join('');
      h += '<div class="trpg-card alert"><b>⚡ 突发检定</b>：' + 安(STATE.latestChk.reason || STATE.latestChk.skill) +
        '<div class="trpg-row" style="margin-top:6px">' +
        (skillOpts ? '<select id="trpg-chk-skill-sel" class="inline-sel" title="也可改用其他技能应对">' + skillOpts + '</select>' : '') +
        '<button type="button" class="trpg-act-btn danger" data-trpg-chk="1"' + disBusy + '>🎲 应对检定：' + 安(chkBuiltPreview.skillName || STATE.latestChk.skill) + '</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-chk-dismiss="1">✕ 暂不检定</button></div></div>';
    }

    if (st.phase === 'encounter' && st.encounter && st.encounter.threat_id) {
      var th = (PACK.威胁 || []).filter(function (x) { return x && x.id === st.encounter.threat_id; })[0];
      if (th) {
        var idx = 整数(st.encounter.intent_idx, 0) % Math.max(1, (th.intents || []).length);
        var nextIntent = (th.intents && th.intents[idx]) ? th.intents[idx].telegraph : '正紧盯着你的破绽准备扑击';
        var rsk = (PACK.技能 || []).filter(function (s) { return s && s.id === th.resist_skill; })[0];
        var rskName = (rsk && rsk.name) || th.resist_skill || '应对';
        h += '<div class="trpg-card alert"><b>⚔ 遭遇强敌：' + 安(th.name) + '（' + 安(遭遇体力定性(st.encounter)) + '）</b>' +
          '<br>⚠ 敌方意图预告：' + 安(nextIntent) +
          '<div class="trpg-row" style="margin-top:6px">' +
          '<button type="button" class="trpg-act-btn danger" data-trpg-enc-act="1"' + disBusy + '>⚔ 迎击周旋（' + 安(rskName) + '）</button>' +
          '<button type="button" class="trpg-act-btn" data-trpg-enc-escape="1"' + disBusy + '>🏃 伺机脱身</button>' +
          '</div></div>';
      }
    }

    var sc = 当前场景对象();
    if (sc && Array.isArray(sc.hotzones) && sc.hotzones.length) {
      h += '<div class="trpg-row">';
      sc.hotzones.forEach(function (hz) {
        if (!hz) return;
        var dis = (hz.impossible || busy) ? ' disabled' : '';
        var tag = hz.blind ? ' 🕶暗骰' : (hz.no_roll ? ' 🚶' : ' 🎲');
        var isStagedHz = !!(STATE.pendingAction && STATE.pendingAction.type === 'hotzone' && STATE.pendingAction.id === hz.id);
        h += '<button type="button" class="trpg-act-btn' + (hz.threat_id ? ' danger' : '') + (isStagedHz ? ' on' : '') + '" data-trpg-hz="' + 安(hz.id) + '"' + dis + '>' + 安(hz.label) + tag + '</button>';
      });
      h += '</div>';
    }

    var allowFreeMove = !(PACK.自由度 && PACK.自由度.allowFreeMove === false);
    if (allowFreeMove && st.phase !== 'encounter' && sc && Array.isArray(sc.exits) && sc.exits.length) {
      var exitDests = sc.exits.map(function (ex) {
        var eid = typeof ex === 'string' ? ex : (ex && ex.target);
        return (PACK.场景 || []).filter(function (s) { return s && s.id === eid; })[0] || null;
      }).filter(Boolean);
      if (STATE.lastSceneId && STATE.lastSceneId !== sc.id) {
        exitDests.sort(function (a, b) {
          return (a.id === STATE.lastSceneId ? -1 : 0) - (b.id === STATE.lastSceneId ? -1 : 0);
        });
      }
      var exitBtns = exitDests.map(function (dest) {
        var isReturn = STATE.lastSceneId && dest.id === STATE.lastSceneId && dest.id !== sc.id;
        var isStagedMv = !!(STATE.pendingAction && STATE.pendingAction.type === 'move' && STATE.pendingAction.id === dest.id);
        var lbl = (isReturn ? '↩ 返回 · ' : '🚶 ') + 安(dest.name);
        return '<button type="button" class="trpg-move-pill' + (isStagedMv ? ' on' : '') + '" data-trpg-move="' + 安(dest.id) + '"' + disBusy + '>' + lbl + '</button>';
      }).join('');
      if (exitBtns) h += '<div class="trpg-move-row"><span class="trpg-move-lbl">自由前往</span>' + exitBtns + '</div>';
    }

    var usableItems = (PACK.道具 || []).filter(function (it) {
      var cur = st.items && st.items[it.id];
      return cur && (cur.mode === 'infinite' || (cur.mode === 'usage_die' && cur.die !== 'empty') || cur.charges > 0);
    });
    if (usableItems.length) {
      h += '<details class="trpg-items-fold"><summary>🎒 随身道具（' + usableItems.length + ' 件）</summary><div class="trpg-row" style="margin-top:6px">';
      usableItems.forEach(function (it) {
        var cur = st.items[it.id];
        var cnt = cur.mode === 'usage_die' ? cur.die : (cur.mode === 'infinite' ? '常备' : ('×' + cur.charges));
        var isStagedIt = !!(STATE.pendingAction && STATE.pendingAction.type === 'item' && STATE.pendingAction.id === it.id);
        h += '<button type="button" class="trpg-btn-mini' + (isStagedIt ? ' on' : '') + '" data-trpg-item="' + 安(it.id) + '"' + disBusy + '>🎒 ' + 安(it.name) + ' (' + 安(cnt) + ')</button>';
      });
      h += '</div></details>';
    }

    h += '</div>';
    return h;
  }

  function 渲染弹窗(force) {
    if (typeof document === 'undefined' || !document.body) return;
    var exist = document.getElementById('trpg-modal-root');
    if (!STATE.creationOpen && !STATE.drawerOpen) {
      if (exist) exist.remove();
      STATE.lastModalSig = '';
      return;
    }
    if (!exist) {
      exist = document.createElement('div');
      exist.id = 'trpg-modal-root';
      exist.className = 'trpg-mask';
      document.body.appendChild(exist);
      exist.addEventListener('click', 处理弹窗点击);
      exist.addEventListener('input', 处理弹窗输入);
      exist.addEventListener('change', 处理弹窗输入);
    }

    /* 焦点在建角或设置控件中时，禁止后台 2 秒轮询重写 innerHTML 破坏输入法或下拉操作 */
    if (!force && (STATE.creationOpen || STATE.drawerOpen) && document.activeElement && exist.contains(document.activeElement)) {
      var tag = String(document.activeElement.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    }

    if (STATE.creationOpen) {
      var jc = PACK.建角 || {};
      var presets = jc.presets || [];
      var curP = presets[STATE.creationPresetIdx] || presets[0] || { name: '无名旅人', role: '', bio: '', attrs: {} };
      var budgetInfo = 建角预算信息();
      var h = '<div class="trpg-dialog"><h3>🎭 跑团建角 · ' + 安(PACK.名称) + '</h3>';

      if (STATE.openings && STATE.openings.length >= 2) {
        h += '<div class="trpg-card"><b>选择开场路线</b><div class="trpg-row" style="margin-top:6px">';
        STATE.openings.forEach(function (op, oi) {
          var on = op.id === (STATE.selectedOpenId || STATE.openId);
          h += '<button type="button" class="trpg-act-btn' + (on ? ' primary' : '') + '" data-cr-open="' + 安(op.id) + '">' + (on ? '● ' : '○ ') + 安(op.title || ('开场 ' + (oi + 1))) + '</button>';
        });
        h += '</div></div>';
      }

      h += '<div class="trpg-tabs">' +
        '<button type="button" class="' + (STATE.creationTab === 'preset' ? 'on' : '') + '" data-cr-tab="preset">预设角色（秒开团）</button>' +
        '<button type="button" class="' + (STATE.creationTab === 'point_buy' ? 'on' : '') + '" data-cr-tab="point_buy">自建配点</button>' +
        (jc.allow_custom_roll ? '<button type="button" class="' + (STATE.creationTab === 'roll' ? 'on' : '') + '" data-cr-tab="roll">🎲 随机车卡</button>' : '') +
        '</div>';

      if (STATE.creationTab === 'preset' && presets.length) {
        h += '<div class="trpg-row">';
        presets.forEach(function (pr, idx) {
          h += '<button type="button" class="trpg-act-btn' + (idx === STATE.creationPresetIdx ? ' primary' : '') + '" data-cr-preset="' + idx + '">' + 安(pr.name) + ' · ' + 安(pr.role) + '</button>';
        });
        h += '</div><div class="trpg-card"><b>' + 安(curP.name) + '（' + 安(curP.role) + '）</b><br>' + 安(curP.bio) + '</div>';
      } else {
        if (STATE.creationTab === 'point_buy') {
          h += '<div class="trpg-card' + (budgetInfo.remaining < 0 ? ' alert' : '') + '">配点预算：已用 <b>' + 安(budgetInfo.used) + '</b> / 总预算 <b>' + 安(budgetInfo.budget) + '</b>（剩余 <b>' + 安(budgetInfo.remaining) + '</b>）</div>';
        }
        h += '<div class="trpg-grid">';
        (PACK.属性 || []).forEach(function (a) {
          var v = STATE.creationAttrs[a.id] != null ? STATE.creationAttrs[a.id] : 数(a.init, 10);
          var step = 属性步长(a);
          var canPlus = v < 数(a.max, 100) && (STATE.creationTab !== 'point_buy' || budgetInfo.remaining >= step);
          var canMinus = v > 数(a.min, 0);
          h += '<div class="trpg-kv"><b>' + 安(a.name) + '</b>' +
            '<button type="button" class="trpg-btn-mini" data-cr-attr="' + 安(a.id) + '" data-cr-delta="' + (-step) + '"' + (canMinus ? '' : ' disabled') + '>−</button> ' +
            '<span style="padding:0 6px">' + 安(v) + '</span> ' +
            '<button type="button" class="trpg-btn-mini" data-cr-attr="' + 安(a.id) + '" data-cr-delta="' + step + '"' + (canPlus ? '' : ' disabled') + '>＋</button></div>';
        });
        h += '</div>';
        if (STATE.creationTab === 'roll') {
          h += '<button type="button" class="trpg-act-btn" data-cr-reroll="1">🎲 真随机重新摇一组属性</button>';
        }
      }

      var blockConfirm = STATE.creationTab === 'point_buy' && budgetInfo.remaining < 0;
      h += '<label>角色名字<input type="text" id="trpg-cr-name" value="' + 安(STATE.creationName || curP.name) + '"></label>' +
        '<label>人物简述<textarea id="trpg-cr-bio" rows="2">' + 安(STATE.creationBio || curP.bio) + '</textarea></label>' +
        '<div class="trpg-row"><button type="button" class="trpg-act-btn primary" data-cr-confirm="1"' + (blockConfirm ? ' disabled' : '') + '>✅ 确认入团</button></div></div>';
      if (force || h !== STATE.lastModalSig) {
        exist.innerHTML = h;
        STATE.lastModalSig = h;
      }
      return;
    }

    /* Drawer */
    var st = (STATE.ckpt && STATE.ckpt.state) || {};
    var tab = STATE.drawerTab || 'sheet';
    var hd = '<div class="trpg-dialog"><div class="trpg-row" style="justify-content:space-between"><h3>📋 ' + 安(st.pc ? st.pc.name : '角色面板') + '</h3>' +
      '<button type="button" class="trpg-btn-mini" data-trpg-close="1">关闭 ×</button></div>' +
      '<div class="trpg-tabs">' +
      [['sheet', '属性与技能'], ['res', '资源与状态'], ['clocks', '时钟与牌堆'], ['clues', '线索板'], ['logs', '掷骰记录'], ['settings', '⚙ 模型与设定']].map(function (t) {
        return '<button type="button" class="' + (tab === t[0] ? 'on' : '') + '" data-dr-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>';

    if (tab === 'sheet') {
      if (STATE.pcBio) hd += '<div class="trpg-card">' + 安(STATE.pcBio) + '</div>';
      hd += '<div class="trpg-grid">';
      (PACK.属性 || []).forEach(function (a) {
        hd += '<div class="trpg-kv"><b>' + 安(a.name) + '</b>' + 安(st.attrs ? st.attrs[a.id] : a.init) + '</div>';
      });
      hd += '</div><div class="trpg-grid">';
      (PACK.技能 || []).forEach(function (s) {
        hd += '<div class="trpg-kv"><b>' + 安(s.name) + '</b>' + 安(st.skills ? st.skills[s.id] : s.base) + '</div>';
      });
      hd += '</div>';
    } else if (tab === 'res') {
      hd += '<div class="trpg-grid">';
      (PACK.资源 || []).forEach(function (r) {
        var o = st.resources && st.resources[r.id];
        var txt = !o ? '—' : (r.type === 'usage_die' ? o.die : (o.cur + ' / ' + o.max));
        hd += '<div class="trpg-kv"><b>' + 安(r.name) + '</b>' + 安(txt) + '</div>';
      });
      hd += '</div><div class="trpg-card"><b>生效状态标签</b><br>';
      var tags = st.tags || [];
      if (!tags.length) hd += '暂无异常状态。';
      else hd += tags.map(function (t) {
        var id = typeof t === 'string' ? t : t.id;
        var remStr = (typeof t === 'object' && t.rem > 0) ? ('（剩' + t.rem + '轮）') : '';
        var def = (PACK.标签 || []).filter(function (x) { return x && x.id === id; })[0];
        return '• ' + 安((def && def.name) || id) + 安(remStr) + '：' + 安((def && def.aura_text) || '');
      }).join('<br>');
      hd += '</div>';
    } else if (tab === 'clocks') {
      if (!(PACK.时钟 || []).length && !(PACK.牌堆 || []).length) hd += '<div class="trpg-card">本框架当前未配置倒计时时钟或事件牌堆。</div>';
      (PACK.时钟 || []).forEach(function (ck) {
        var v = 整数(st.clocks && st.clocks[ck.id], 0);
        hd += '<div class="trpg-card"><b>⏳ ' + 安(ck.name) + '</b>：' + 安(v) + ' / ' + 安(ck.segments) + ' 格</div>';
      });
      (PACK.牌堆 || []).forEach(function (dk) {
        var ds = st.decks && st.decks[dk.id];
        var rem = ds && Array.isArray(ds.draw) ? ds.draw.length : (dk.cards || []).length;
        hd += '<div class="trpg-card"><b>🃏 ' + 安(dk.name) + '</b>：牌库剩余 ' + 安(rem) + ' 张</div>';
      });
    } else if (tab === 'clues') {
      var clues = PACK.线索 || [];
      var shown = 0;
      clues.forEach(function (cl) {
        var cs = st.clues && st.clues[cl.id];
        if (!cs) return;
        shown++;
        var cls = cs.state === 'truth' ? ' truth' : (cs.state === 'polluted' ? ' polluted' : '');
        var body = cs.state === 'truth' ? cl.truth : (cs.state === 'polluted' ? (cl.polluted || cl.surface) : cl.surface);
        var label = cs.state === 'truth' ? '✓ 已揭穿真相' : (cs.state === 'polluted' ? '⚠ 疑点误导' : '• 表层观察');
        hd += '<div class="trpg-clue' + cls + '"><b>' + 安(cl.title) + '（' + label + '）</b><br>' + 安(body) + '</div>';
      });
      if (!shown) hd += '<div class="trpg-card">尚未发现任何线索，请调查当前场景热点。</div>';
    } else if (tab === 'logs') {
      if (!STATE.rollLogs.length) hd += '<div class="trpg-card">还没有掷骰记录。</div>';
      STATE.rollLogs.slice().reverse().forEach(function (lg) {
        var detail = lg.blind ? '🎲 暗骰已落定 · 幕后结算（点数保密）'
          : ('[' + (lg.rolls || []).join(',') + '] 结果=' + lg.total + ' vs 目标=' + lg.target + ' → ' + lg.degree);
        hd += '<div class="trpg-card"><b>' + 安(lg.skill || '检定') + '</b> · ' + 安(lg.action) + '<br>' + 安(detail) + '</div>';
      });
    } else if (tab === 'settings') {
      var cat = STATE.modelCatalog;
      var curModel = cat && cat.current;
      var curLabel = '正在同步或由宿主管理';
      var modelGroupsHtml = '';
      var activeEfforts = [];
      if (cat && Array.isArray(cat.items)) {
        cat.items.forEach(function (cfg) {
          if (!cfg || cfg.enabled === false) return;
          var validModels = (cfg.models || []).filter(function (m) { return m && m.enabled !== false; });
          if (!validModels.length) return;
          modelGroupsHtml += '<optgroup label="' + 安(cfg.name || cfg.configId) + '">';
          validModels.forEach(function (m) {
            var key = cfg.configId + '::' + m.id;
            var isCur = curModel && curModel.configId === cfg.configId && curModel.model === m.id;
            if (isCur) {
              curLabel = (cfg.name || cfg.configId) + ' / ' + (m.name || m.id) + (curModel.reasoningEffort ? ('（思考:' + curModel.reasoningEffort + '）') : '');
            }
            var isSel = STATE.selectedModelKey === key || (!STATE.selectedModelKey && isCur);
            if (isSel && Array.isArray(m.reasoningEfforts)) activeEfforts = m.reasoningEfforts;
            modelGroupsHtml += '<option value="' + 安(key) + '"' + (isSel ? ' selected' : '') + '>' + 安(m.name || m.id) + '</option>';
          });
          modelGroupsHtml += '</optgroup>';
        });
      }
      hd += '<div class="trpg-card"><b>🤖 AI 守密人模型切换（直连 ElecKoi 原生配置）</b>' +
        '<div class="trpg-note" style="margin:4px 0 8px">当前生效：<b>' + 安(curLabel) + '</b></div>';
      if (modelGroupsHtml) {
        hd += '<label class="trpg-setting-lbl">选择可用模型</label><select id="trpg-model-sel">' + modelGroupsHtml + '</select>';
        if (activeEfforts.length) {
          var curEff = STATE.selectedEffort || activeEfforts[0];
          hd += '<label class="trpg-setting-lbl">思考强度（Reasoning Effort）</label><select id="trpg-effort-sel">' +
            activeEfforts.map(function (ef) { return '<option value="' + 安(ef) + '"' + (ef === curEff ? ' selected' : '') + '>' + 安(ef) + '</option>'; }).join('') +
            '</select>';
        }
        hd += '<div class="trpg-row" style="margin-top:8px">' +
          '<button type="button" class="trpg-act-btn primary" data-trpg-apply-model="1"' + (STATE.modelLoading ? ' disabled' : '') + '>✦ 应用所选模型</button>' +
          '<button type="button" class="trpg-act-btn" data-trpg-refresh-models="1"' + (STATE.modelLoading ? ' disabled' : '') + '>↻ 刷新列表</button>' +
          '<button type="button" class="trpg-act-btn" data-trpg-open-host-menu="1">📂 宿主会话/存档菜单</button>' +
          '</div>';
      } else {
        hd += '<div class="trpg-note">' + (STATE.modelLoading ? '正在向 ElecKoi 宿主读取模型列表…' : '当前预览环境或宿主未暴露模型列表，可通过下方宿主菜单调整模型与会话。') + '</div>' +
          '<div class="trpg-row" style="margin-top:8px">' +
          '<button type="button" class="trpg-act-btn" data-trpg-refresh-models="1">↻ 重试读取模型</button>' +
          '<button type="button" class="trpg-act-btn" data-trpg-open-host-menu="1">📂 打开宿主菜单</button></div>';
      }
      if (STATE.modelNotice) hd += '<div class="trpg-note" style="margin-top:6px;color:var(--ok)">' + 安(STATE.modelNotice) + '</div>';
      if (STATE.modelError) hd += '<div class="trpg-note" style="margin-top:6px;color:var(--warn)">' + 安(STATE.modelError) + '</div>';
      hd += '</div>';

      var themes = (根.跑团规则库 && typeof 根.跑团规则库.主题列表 === 'function') ? 根.跑团规则库.主题列表() : [
        { id: 'lovecraft_dossier', name: '旧港档案（克苏鲁 / 民国调查）' },
        { id: 'arcane_parchment', name: '秘法羊皮（奇幻地下城 / 冒险）' },
        { id: 'noir_transit', name: '暗夜雨轨（暗巷帮派 / 都市怪谈）' },
        { id: 'mystery_salon', name: '雾窗沙龙（古典推理 / 轻规则叙事）' }
      ];
      hd += '<div class="trpg-card"><b>🎨 视觉皮肤与阅读模式</b>' +
        '<span class="trpg-setting-lbl">明暗与纸感外观</span><div class="trpg-row">' +
        [['dark', '深夜案卷'], ['paper', '旧卷羊皮'], ['contrast', '高对比护眼']].map(function (m) {
          return '<button type="button" class="trpg-act-btn' + (PREFS.mode === m[0] ? ' primary' : '') + '" data-pref-mode="' + m[0] + '">' + m[1] + '</button>';
        }).join('') + '</div>' +
        '<label class="trpg-setting-lbl">题材视觉风格</label><select id="trpg-pref-theme">' +
        '<option value=""' + (!PREFS.themeOverride ? ' selected' : '') + '>随当前模组默认</option>' +
        themes.map(function (th) { return '<option value="' + 安(th.id) + '"' + (PREFS.themeOverride === th.id ? ' selected' : '') + '>' + 安(th.name) + '</option>'; }).join('') +
        '</select></div>';

      hd += '<div class="trpg-card"><b>🎯 检定与技能触发方式</b>' +
        '<div class="trpg-note" style="margin:4px 0 8px">默认自动识别你描述中的行动、移动与危险信号并结算骰点，无需每轮点选技能；仅在你想强制指定某技能时再显示底部技能栏。</div><div class="trpg-row">' +
        [['0', '🧭 自动判定（推荐·默认）'], ['1', '🎲 显示手动技能栏']].map(function (ms) {
          var on = (PREFS.manualSkillBar ? '1' : '0') === ms[0];
          return '<button type="button" class="trpg-act-btn' + (on ? ' primary' : '') + '" data-pref-manual-skill="' + ms[0] + '">' + ms[1] + '</button>';
        }).join('') + '</div></div>';

      hd += '<div class="trpg-card"><b>🧭 自由度与行动灵感（@@O）</b>' +
        '<div class="trpg-note" style="margin:4px 0 8px">自由输入永远优先；你可决定如何显示守密人附带的参考灵感。</div><div class="trpg-row">' +
        [['fold', '默认折叠（自由优先）'], ['hide', '彻底隐藏（纯自由）'], ['show', '直接展开']].map(function (hm) {
          return '<button type="button" class="trpg-act-btn' + (PREFS.hintMode === hm[0] ? ' primary' : '') + '" data-pref-hint="' + hm[0] + '">' + hm[1] + '</button>';
        }).join('') + '</div></div>';

      hd += '<div class="trpg-card"><b>✒ 守密人演出细度</b><div class="trpg-row" style="margin-top:6px">' +
        [['detailed', '沉浸细描'], ['standard', '标准节奏'], ['compact', '凝练快节奏']].map(function (ns) {
          return '<button type="button" class="trpg-act-btn' + (PREFS.narrativeStyle === ns[0] ? ' primary' : '') + '" data-pref-style="' + ns[0] + '">' + ns[1] + '</button>';
        }).join('') + '</div></div>';
    }
    hd += '</div>';
    if (force || hd !== STATE.lastModalSig) {
      exist.innerHTML = hd;
      STATE.lastModalSig = hd;
    }
  }

  function 处理弹窗输入(e) {
    var tgt = e && e.target;
    if (!tgt) return;
    if (STATE.creationOpen) {
      if (tgt.id === 'trpg-cr-name') STATE.creationName = tgt.value;
      if (tgt.id === 'trpg-cr-bio') STATE.creationBio = tgt.value;
      return;
    }
    if (STATE.drawerOpen) {
      if (tgt.id === 'trpg-model-sel') {
        STATE.selectedModelKey = tgt.value;
        var picked = 找选中模型项(STATE.modelCatalog, STATE.selectedModelKey);
        var effs = (picked && picked.model && Array.isArray(picked.model.reasoningEfforts)) ? picked.model.reasoningEfforts : [];
        if (effs.length && effs.indexOf(STATE.selectedEffort) < 0) STATE.selectedEffort = effs[0];
        if (!effs.length) STATE.selectedEffort = '';
        STATE.modelNotice = '';
        STATE.modelError = '';
        渲染弹窗(true);
      } else if (tgt.id === 'trpg-effort-sel') {
        STATE.selectedEffort = tgt.value;
      } else if (tgt.id === 'trpg-pref-theme') {
        PREFS.themeOverride = tgt.value || '';
        写本地偏好();
        同步主题属性();
      }
    }
  }

  async function 刷新开场列表() {
    if (!api || !api.openings || typeof api.openings.list !== 'function') return;
    try {
      var listRes = await api.openings.list();
      var items = Array.isArray(listRes && listRes.items) ? listRes.items.filter(function (x) { return x && x.id; }) : [];
      STATE.openings = items;
      if (!STATE.selectedOpenId && items.length) STATE.selectedOpenId = STATE.openId || items[0].id;
    } catch (e) {}
  }

  async function 处理弹窗点击(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-trpg-close]')) { STATE.drawerOpen = false; 渲染弹窗(true); return; }
    var dt = t.closest('[data-dr-tab]');
    if (dt) {
      STATE.drawerTab = dt.getAttribute('data-dr-tab');
      if (STATE.drawerTab === 'settings' && !STATE.modelCatalog) {
        加载模型目录(false).then(function () {
          if (STATE.drawerOpen && STATE.drawerTab === 'settings') 渲染弹窗(true);
        });
      }
      渲染弹窗(true);
      return;
    }
    if (t.closest('[data-trpg-apply-model]')) { await 应用模型切换(); return; }
    if (t.closest('[data-trpg-refresh-models]')) {
      STATE.modelNotice = '';
      STATE.modelError = '';
      await 加载模型目录(true);
      渲染弹窗(true);
      return;
    }
    if (t.closest('[data-trpg-open-host-menu]')) {
      STATE.drawerOpen = false;
      渲染弹窗(true);
      var wsmBtn = typeof document !== 'undefined' && document.querySelector && document.querySelector('.wsm-menu-button');
      if (wsmBtn && typeof wsmBtn.click === 'function') wsmBtn.click();
      return;
    }
    var pm = t.closest('[data-pref-mode]');
    if (pm) {
      PREFS.mode = pm.getAttribute('data-pref-mode') || 'dark';
      写本地偏好();
      同步主题属性();
      渲染弹窗(true);
      return;
    }
    var ph = t.closest('[data-pref-hint]');
    if (ph) {
      PREFS.hintMode = ph.getAttribute('data-pref-hint') || 'fold';
      写本地偏好();
      渲染UI();
      渲染弹窗(true);
      return;
    }
    var pms = t.closest('[data-pref-manual-skill]');
    if (pms) {
      PREFS.manualSkillBar = pms.getAttribute('data-pref-manual-skill') === '1';
      if (!PREFS.manualSkillBar) STATE.selectedSkillId = '';
      写本地偏好();
      刷新输入框占位();
      渲染UI();
      渲染弹窗(true);
      return;
    }
    var ps = t.closest('[data-pref-style]');
    if (ps) {
      PREFS.narrativeStyle = ps.getAttribute('data-pref-style') || 'detailed';
      写本地偏好();
      渲染弹窗(true);
      return;
    }

    var co = t.closest('[data-cr-open]');
    if (co) {
      STATE.selectedOpenId = co.getAttribute('data-cr-open') || '';
      渲染弹窗(true);
      return;
    }

    var ct = t.closest('[data-cr-tab]');
    if (ct) {
      STATE.creationTab = ct.getAttribute('data-cr-tab');
      if (STATE.creationTab === 'roll') {
        (PACK.属性 || []).forEach(function (a) {
          STATE.creationAttrs[a.id] = K.安全随机整数(数(a.min, 6), 数(a.max, 18));
        });
      } else if (STATE.creationTab === 'point_buy') {
        (PACK.属性 || []).forEach(function (a) {
          if (STATE.creationAttrs[a.id] == null) STATE.creationAttrs[a.id] = 数(a.init, 10);
        });
      }
      渲染弹窗(true);
      return;
    }
    var cp = t.closest('[data-cr-preset]');
    if (cp) {
      STATE.creationPresetIdx = Number(cp.getAttribute('data-cr-preset')) || 0;
      var pr = (PACK.建角 && PACK.建角.presets && PACK.建角.presets[STATE.creationPresetIdx]) || {};
      STATE.creationName = pr.name || '';
      STATE.creationBio = pr.bio || '';
      渲染弹窗(true);
      return;
    }
    var ca = t.closest('[data-cr-attr]');
    if (ca) {
      var aid = ca.getAttribute('data-cr-attr');
      var delta = Number(ca.getAttribute('data-cr-delta')) || 0;
      var aDef = (PACK.属性 || []).filter(function (x) { return x.id === aid; })[0] || {};
      var cur = STATE.creationAttrs[aid] != null ? STATE.creationAttrs[aid] : 数(aDef.init, 10);
      var nextVal = 限(cur + delta, 数(aDef.min, 0), 数(aDef.max, 100));
      if (STATE.creationTab === 'point_buy' && nextVal > cur) {
        var bInfo = 建角预算信息();
        if (bInfo.remaining < (nextVal - cur)) return;
      }
      STATE.creationAttrs[aid] = nextVal;
      渲染弹窗(true);
      return;
    }
    if (t.closest('[data-cr-reroll]')) {
      (PACK.属性 || []).forEach(function (a) {
        STATE.creationAttrs[a.id] = K.安全随机整数(数(a.min, 6), 数(a.max, 18));
      });
      渲染弹窗(true);
      return;
    }
    if (t.closest('[data-cr-confirm]')) {
      if (STATE.creationTab === 'point_buy' && 建角预算信息().remaining < 0) return;
      var prList = (PACK.建角 && PACK.建角.presets) || [];
      var preset = prList[STATE.creationPresetIdx] || prList[0] || null;
      var isCustom = STATE.creationTab !== 'preset';
      var attrsOverride = isCustom ? STATE.creationAttrs : null;
      var fullBio = 文(STATE.creationBio) || (preset && preset.bio) || '';
      var initSt = 建角初始状态(preset, STATE.creationName, attrsOverride, isCustom);

      if (STATE.selectedOpenId && STATE.selectedOpenId !== STATE.openId && api && api.openings && typeof api.openings.select === 'function') {
        try { await api.openings.select(STATE.selectedOpenId); STATE.openId = STATE.selectedOpenId; } catch (e) {}
      }

      var aid0 = (STATE.latestMessages[0] && STATE.latestMessages[0].id) || 'opening-0';
      var newCkpt = { v: 1, state: initSt, baseAid: aid0, evtAid: aid0, openId: STATE.openId || '', stagedDelta: null };
      STATE.creationOpen = false;
      STATE.pcBio = fullBio;
      await 写IDB({ pcBio: fullBio });
      await 持锁(async function () {
        var initVars = {
          契约_动作: '', 契约_档: '', 契约_必写: '', 契约_禁写: '', 契约_场景: '', 契约_现状: '',
          姓名: initSt.pc.name,
          玩家角色说明: fullBio,
          玩家角色说明已确认: '1'
        };
        await 写入检查点与契约(newCkpt, initVars);
      });
      STATE.lastModalSig = '';
      渲染UI();
    }
  }

  function 渲染UI() {
    注入样式();
    渲染顶栏HUD();
    渲染技能胶囊条();
    if (typeof document !== 'undefined') {
      var slotEl = document.getElementById('slot');
      if (slotEl && !slotEl.__trpgChangeBound && typeof slotEl.addEventListener === 'function') {
        slotEl.__trpgChangeBound = true;
        slotEl.addEventListener('change', function (e) {
          if (e && e.target && e.target.id === 'trpg-chk-skill-sel') {
            STATE.chkSkillOverride = e.target.value || '';
            渲染UI();
          }
        });
      }
    }
    if (typeof refreshHostFn === 'function') {
      refreshHostFn();
    } else if (typeof document !== 'undefined') {
      var slot = document.getElementById('slot');
      if (slot) {
        slot.setAttribute('data-trpg', '1');
        slot.setAttribute('data-open', (STATE.pendingAction || STATE.pendingIntervention || STATE.pendingFollowups || STATE.pendingPrecheck) ? '1' : '0');
        slot.innerHTML = 槽HTML();
      }
    }
    渲染弹窗(false);
  }

  function 提交待定动作(extraText) {
    if (是否忙() || !STATE.pendingAction || !STATE.ckpt || !STATE.ckpt.state) return false;
    var act = STATE.pendingAction;
    var st = STATE.ckpt.state;
    STATE.pendingAction = null;
    STATE.statusTip = '';
    刷新输入框占位();
    var txt = 文(extraText);
    if (act.type === 'move') {
      if (st.phase === 'encounter') {
        STATE.statusTip = '正遭强敌缠斗，请先周旋或伺机脱身';
        渲染UI();
        return false;
      }
      var destSc = (PACK.场景 || []).filter(function (s) { return s && s.id === act.id; })[0];
      if (!destSc) { 渲染UI(); return false; }
      STATE.lastSceneId = st.scene || '';
      var mvOut = K.执行效果(st, PACK, [{ op: 'move_scene', target: destSc.id }], {});
      提交并发送AI(mvOut.nextState, null, mvOut.contractHints, txt || ('动身前往「' + destSc.name + '」'));
      return true;
    }
    if (act.type === 'hotzone') {
      var sc = 当前场景对象();
      var hz = sc && (sc.hotzones || []).filter(function (x) { return x && x.id === act.id; })[0];
      if (!hz) { 渲染UI(); return false; }
      执行并准备提交(txt || hz.label, hz, hz.skill);
      return true;
    }
    if (act.type === 'item') {
      var it = (PACK.道具 || []).filter(function (x) { return x && x.id === act.id; })[0];
      if (!it) { 渲染UI(); return false; }
      var out = K.执行效果(st, PACK, [{ op: 'consume_item', target: it.id }].concat(it.effects || []), {});
      提交并发送AI(out.nextState, { degree: 'success', degreeLabel: '使用随身物品', complications: [] }, out.contractHints, txt || ('使用「' + it.name + '」'));
      return true;
    }
    渲染UI();
    return false;
  }

  function 处理槽点击(target) {
    if (!target || !target.closest) return false;
    var el;
    if (target.closest('[data-trpg-open-create]')) {
      STATE.creationOpen = true;
      刷新开场列表().then(function () { 渲染弹窗(true); });
      渲染弹窗(true);
      return true;
    }
    if (是否忙()) return true;

    if (target.closest('[data-trpg-stage-cancel]')) {
      STATE.pendingAction = null;
      STATE.statusTip = '';
      刷新输入框占位();
      渲染UI();
      return true;
    }
    if (target.closest('[data-trpg-stage-confirm]')) {
      var txEl = typeof document !== 'undefined' ? document.getElementById('tx') : null;
      var extra = txEl ? 文(txEl.value) : '';
      if (txEl && extra) txEl.value = '';
      提交待定动作(extra);
      return true;
    }
    if (target.closest('[data-trpg-chk-dismiss]') && STATE.latestChk) {
      STATE.dismissedChkKey = ((STATE.ckpt && STATE.ckpt.baseAid) || '') + '::' + JSON.stringify(STATE.latestChk);
      STATE.chkSkillOverride = '';
      渲染UI();
      return true;
    }

    if ((el = target.closest('[data-trpg-hz]'))) {
      var hzid = el.getAttribute('data-trpg-hz');
      var sc = 当前场景对象();
      var hz = sc && (sc.hotzones || []).filter(function (x) { return x && x.id === hzid; })[0];
      if (hz && !hz.impossible) {
        if (STATE.pendingAction && STATE.pendingAction.type === 'hotzone' && STATE.pendingAction.id === hz.id) {
          STATE.pendingAction = null;
        } else {
          STATE.pendingAction = { type: 'hotzone', id: hz.id, label: hz.label, blind: !!hz.blind, no_roll: !!hz.no_roll };
        }
        STATE.statusTip = '';
        刷新输入框占位();
        渲染UI();
      }
      return true;
    }
    if (target.closest('[data-trpg-enc-act]') && STATE.ckpt && STATE.ckpt.state && STATE.ckpt.state.encounter) {
      var encTh = (PACK.威胁 || []).filter(function (x) { return x && x.id === STATE.ckpt.state.encounter.threat_id; })[0];
      var encSkill = (encTh && encTh.resist_skill) || (PACK.技能 && PACK.技能[0] && PACK.技能[0].id) || '';
      var encHz = { id: 'enc_act_' + (encTh ? encTh.id : 'th'), label: '迎击强敌', skill: encSkill, difficulty: 'regular', dc: 12, threat_id: encTh && encTh.id, _isEncounterAction: true, outcomes: {} };
      执行并准备提交('迎击周旋「' + ((encTh && encTh.name) || '强敌') + '」', encHz, encSkill);
      return true;
    }
    if (target.closest('[data-trpg-enc-escape]') && STATE.ckpt && STATE.ckpt.state && STATE.ckpt.state.encounter) {
      var escTh = (PACK.威胁 || []).filter(function (x) { return x && x.id === STATE.ckpt.state.encounter.threat_id; })[0];
      var escSkill = (escTh && escTh.resist_skill) || (PACK.技能 && PACK.技能[0] && PACK.技能[0].id) || '';
      var escHz = { id: 'enc_esc_' + (escTh ? escTh.id : 'th'), label: '伺机脱身', skill: escSkill, difficulty: 'regular', dc: 12, threat_id: escTh && escTh.id, _isEncounterAction: true, _isEscape: true, outcomes: {} };
      执行并准备提交('寻找破绽伺机脱离「' + ((escTh && escTh.name) || '强敌') + '」', escHz, escSkill);
      return true;
    }
    if ((el = target.closest('[data-trpg-item]'))) {
      var iid = el.getAttribute('data-trpg-item');
      var it = (PACK.道具 || []).filter(function (x) { return x && x.id === iid; })[0];
      if (it && STATE.ckpt && STATE.ckpt.state) {
        if (STATE.pendingAction && STATE.pendingAction.type === 'item' && STATE.pendingAction.id === it.id) {
          STATE.pendingAction = null;
        } else {
          STATE.pendingAction = { type: 'item', id: it.id, label: it.name };
        }
        STATE.statusTip = '';
        刷新输入框占位();
        渲染UI();
      }
      return true;
    }
    if (target.closest('[data-trpg-commit-iv]')) {
      var iv = STATE.pendingIntervention;
      if (iv) 应用判定并处理队列(iv.state, iv.resolution, iv.actionText, iv.skillId, iv.hotzone, iv.extraHints);
      return true;
    }
    if ((el = target.closest('[data-trpg-iv]'))) {
      var op = el.getAttribute('data-trpg-iv');
      var iv2 = STATE.pendingIntervention;
      if (iv2) {
        var r = K.执行干涉(iv2.state, PACK, iv2.resolution, op, Object.assign({
          rollSpec: iv2.built.spec,
          difficulty: iv2.built.targetSpec && iv2.built.targetSpec.difficulty
        }, iv2.built.opts || {}));
        if (r.ok) {
          记骰录与锁(iv2.lockKey, r.resolution, {
            ts: Date.now(),
            action: iv2.actionText + '（干涉）',
            skill: iv2.built.skillName,
            degree: r.resolution.degreeLabel,
            blind: r.resolution.blind,
            rolls: r.resolution.blind ? [] : ((r.resolution.roll && r.resolution.roll.rolls) || []),
            total: r.resolution.blind ? null : r.resolution.total,
            target: r.resolution.blind ? null : (r.resolution.effectiveTarget != null ? r.resolution.effectiveTarget : r.resolution.target)
          });
          应用判定并处理队列(r.state, r.resolution, iv2.actionText, iv2.skillId, iv2.hotzone, iv2.extraHints);
        } else {
          STATE.statusTip = r.错;
          渲染UI();
        }
      }
      return true;
    }
    if ((el = target.closest('[data-trpg-move]'))) {
      var destId = el.getAttribute('data-trpg-move');
      var stMove = STATE.ckpt && STATE.ckpt.state;
      if (!stMove) return true;
      if (stMove.phase === 'encounter') {
        STATE.statusTip = '正遭强敌缠斗，请先周旋或伺机脱身';
        渲染UI();
        return true;
      }
      var destSc = (PACK.场景 || []).filter(function (s) { return s && s.id === destId; })[0];
      if (destSc) {
        if (STATE.pendingAction && STATE.pendingAction.type === 'move' && STATE.pendingAction.id === destSc.id) {
          STATE.pendingAction = null;
        } else {
          STATE.pendingAction = { type: 'move', id: destSc.id, label: destSc.name };
        }
        STATE.statusTip = '';
        刷新输入框占位();
        渲染UI();
      }
      return true;
    }
    if (target.closest('[data-trpg-followup]')) { 走一步后续队列(); return true; }
    if (target.closest('[data-trpg-chk]') && STATE.latestChk) {
      var chk = STATE.latestChk;
      var selEl = (typeof document !== 'undefined') ? document.getElementById('trpg-chk-skill-sel') : null;
      var chosenSkill = (selEl && selEl.value) || STATE.chkSkillOverride || chk.skill;
      var chkBuilt = K.构造检定(STATE.ckpt.state, PACK, chosenSkill, { difficulty: chk.difficulty }, {});
      执行并准备提交(
        chk.reason || ('应对「' + chkBuilt.skillName + '」'),
        { id: 'chk_' + chkBuilt.skillId, skill: chkBuilt.skillId, difficulty: chkBuilt.targetSpec.difficulty, dc: chkBuilt.targetSpec.target, label: chk.reason, outcomes: {} },
        chkBuilt.skillId
      );
      return true;
    }
    if (target.closest('[data-trpg-retry]') && STATE.ckpt && STATE.ckpt.stagedDelta) {
      重发待发结果(STATE.ckpt.stagedDelta);
      return true;
    }
    if (target.closest('[data-trpg-undo-staged]') && STATE.ckpt && STATE.ckpt.stagedDelta) {
      持锁(async function () {
        var copy = 深(STATE.ckpt);
        copy.stagedDelta = null;
        await 写入检查点与契约(copy, { 契约_动作: '', 契约_档: '', 契约_必写: '', 契约_禁写: '', 契约_场景: '', 契约_现状: '' });
        STATE.statusTip = '已撤销待发动作（骰锁仍保留，防重掷作弊）';
        渲染UI();
      });
      return true;
    }
    if ((el = target.closest('[data-trpg-precheck]'))) {
      var act = el.getAttribute('data-trpg-precheck');
      var pre = STATE.pendingPrecheck;
      STATE.pendingPrecheck = null;
      if (act === 'cancel' || !pre) { 渲染UI(); return true; }
      var useSkill = act === 'use-rec' ? pre.recommendedId : pre.skillId;
      执行并准备提交(pre.text, pre.hotzone, useSkill);
      return true;
    }
    return false;
  }

  /* ---------------- 7. 对接 总页 主循环 ---------------- */
  async function 同步(msgs, hostApi, sendFn, refreshFn) {
    if (hostApi) api = hostApi;
    if (sendFn) sendOriginFn = sendFn;
    if (refreshFn) refreshHostFn = refreshFn;
    STATE.latestMessages = Array.isArray(msgs) ? msgs : [];

    var curConv = '', curOpen = '';
    try {
      if (api && api.context && typeof api.context.current === 'function') {
        var ctx = await api.context.current();
        curConv = (ctx && ctx.conversationId) || '';
        curOpen = (ctx && (ctx.selectedOpeningId || ctx.openingMessageId)) || '';
      }
      if (api && api.openings && typeof api.openings.current === 'function') {
        var curOpObj = await api.openings.current();
        if (curOpObj && curOpObj.id) curOpen = curOpObj.id;
      }
    } catch (e) {}
    if (!curOpen && STATE.latestMessages[0] && STATE.latestMessages[0].selectedOpeningId) {
      curOpen = STATE.latestMessages[0].selectedOpeningId;
    }

    if (curConv && curConv !== STATE.convId) {
      STATE.convId = curConv;
      var saved = await 读IDB();
      STATE.locks = saved.locks || {};
      STATE.rollLogs = saved.logs || [];
      STATE.txContracts = saved.txContracts || {};
      STATE.pcBio = saved.pcBio || '';
      STATE.ckpt = null;
      STATE.pendingAction = null;
      STATE.lastSceneId = '';
      STATE.dismissedChkKey = '';
      STATE.lastHudSig = '';
      STATE.lastSkillSig = '';
      STATE.lastModalSig = '';
    }
    STATE.openId = curOpen;

    /* 严格只取最后一条已完成的 AI / 开场消息作为锚点，绝不命中 user 消息（保护 Stop 与防 @@EVT 重放） */
    var lastAi = null;
    for (var j = STATE.latestMessages.length - 1; j >= 0; j--) {
      var m = STATE.latestMessages[j];
      if (m && /assistant|ai|bot|model/i.test(m.角) && (!m.状态 || m.状态 === 'complete')) {
        lastAi = m;
        break;
      }
    }
    var anchorMsg = lastAi || (STATE.latestMessages[0] && !/user|player|me/i.test(STATE.latestMessages[0].角) ? STATE.latestMessages[0] : null);
    var curAid = (anchorMsg && anchorMsg.id) || 'opening-0';
    var nextChk = lastAi ? K.解析AI协议(lastAi.文).chk : null;
    if (JSON.stringify(nextChk) !== JSON.stringify(STATE.latestChk)) STATE.chkSkillOverride = '';
    STATE.latestChk = nextChk;

    var isOpeningOnly = STATE.latestMessages.length <= 1 && (!STATE.latestMessages[0] || !/user|player|me/i.test(STATE.latestMessages[0].角));

    await 持锁(async function () {
      var hostVars = {};
      try {
        if (api && api.variables && typeof api.variables.getState === 'function') {
          hostVars = (await api.variables.getState()) || {};
        }
      } catch (e) {}
      var msgCkptStr = anchorMsg && anchorMsg.快照 && anchorMsg.快照._trpg_ckpt;
      var hostCkptStr = hostVars._trpg_ckpt;
      var hostCkpt = K.解码检查点(hostCkptStr, SALT);
      var msgCkpt = K.解码检查点(msgCkptStr, SALT);
      var fold = K.折叠状态({
        curAid: curAid,
        curOpenId: curOpen,
        isOpeningOnly: isOpeningOnly,
        liveCkpt: hostCkpt || STATE.ckpt,
        msgCkpt: msgCkpt,
        msgText: lastAi ? lastAi.文 : '',
        pack: PACK
      });
      if (fold.openingReset) {
        STATE.locks = {};
        STATE.rollLogs = [];
        STATE.txContracts = {};
        await 写IDB({ locks: {}, logs: [], txContracts: {} });
      }
      if (fold.needsCreation) {
        STATE.ckpt = null;
        if (!STATE.creationOpen && isOpeningOnly) {
          STATE.creationOpen = true;
          刷新开场列表().then(function () { 渲染弹窗(true); });
        }
      } else {
        var changed = !fold.reusedLive;
        STATE.ckpt = fold.ckpt;
        if (!fold.ckpt.stagedDelta && STATE.statusTip && /请稍候|超时|尚未送达|发送未完成/.test(STATE.statusTip)) {
          STATE.statusTip = '';
        }
        if (changed && api && api.variables && typeof api.variables.merge === 'function') {
          await 写入检查点与契约(fold.ckpt, {});
        }
      }
    });
    渲染UI();
  }

  function 发(text) {
    if (是否忙()) return false;
    var t = 文(text);
    if (!t && !STATE.pendingAction) return false;
    if (!STATE.ckpt || !STATE.ckpt.state) {
      STATE.creationOpen = true;
      刷新开场列表().then(function () { 渲染弹窗(true); });
      渲染弹窗(true);
      return false;
    }
    if (STATE.pendingAction) {
      return 提交待定动作(t);
    }
    var sc = 当前场景对象();
    if (!STATE.selectedSkillId) {
      var autoHit = (typeof K.自动匹配行动 === 'function') ? K.自动匹配行动(t, sc, PACK) : null;
      if (autoHit && autoHit.kind === 'move' && STATE.ckpt.state.phase !== 'encounter') {
        STATE.lastSceneId = STATE.ckpt.state.scene || '';
        var mvOutAuto = K.执行效果(STATE.ckpt.state, PACK, [{ op: 'move_scene', target: autoHit.scene.id }], {});
        提交并发送AI(mvOutAuto.nextState, null, mvOutAuto.contractHints, t);
        return true;
      }
      if (autoHit && autoHit.kind === 'hotzone') {
        执行并准备提交(t, autoHit.hotzone, autoHit.hotzone.skill);
        return true;
      }
      发送纯对话(t);
      return true;
    }
    var hitHz = K.匹配目标吸附(t, sc, PACK);
    if (hitHz) {
      var chk = K.检定错配预检(STATE.selectedSkillId, hitHz, PACK);
      if (chk.mismatch) {
        STATE.pendingPrecheck = {
          text: t,
          hotzone: hitHz,
          skillId: STATE.selectedSkillId,
          recommendedId: chk.recommendedId,
          recommendedName: chk.recommendedName,
          message: chk.message
        };
        渲染UI();
        return true;
      }
      执行并准备提交(t, hitHz, STATE.selectedSkillId);
      return true;
    }
    /* 未登记目标：范围封顶，不能自己篡改关键真相或跳关 */
    var freeHz = { id: 'free_' + STATE.selectedSkillId, label: t, difficulty: 'regular', outcomes: {} };
    执行并准备提交(t, freeHz, STATE.selectedSkillId, {
      extraHints: ['本轮为未命中预设机关的自由试探，严禁直接跳过核心封锁或揭露未解锁幕后真相；若企图破关仅演发现表层破绽并在末行抛 @@CHK@@']
    });
    return true;
  }

  function 剥协议(text) {
    return String(text == null ? '' : text)
      .replace(/<\|(?:END|endoftext|im_end|eot_id)\|>/gi, '')
      .replace(K.TRPG_STRIP_REGEX, '')
      .trim();
  }

  function 开关抽屉() {
    if (!STATE.ckpt || !STATE.ckpt.state) {
      STATE.creationOpen = true;
      刷新开场列表().then(function () { 渲染弹窗(true); });
      渲染弹窗(true);
      return;
    }
    STATE.drawerOpen = !STATE.drawerOpen;
    STATE.lastModalSig = '';
    if (STATE.drawerOpen && STATE.drawerTab === 'settings' && !STATE.modelCatalog) {
      加载模型目录(false).then(function () {
        if (STATE.drawerOpen && STATE.drawerTab === 'settings') 渲染弹窗(true);
      });
    }
    渲染弹窗(true);
  }

  根.__TRPG_ACTIVE = true;
  根.跑团前端 = {
    同步: 同步,
    发: 发,
    槽HTML: 槽HTML,
    点槽: 处理槽点击,
    剥协议: 剥协议,
    开关抽屉: 开关抽屉,
    有待发: function () { return !!STATE.pendingAction; },
    灵感模式: function () { return PREFS.hintMode || 'fold'; },
    状态: function () { return STATE; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
