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
    dynLore: {},
    pcBio: '',
    selectedSkillId: '',
    position: 'risky',
    effect: 'standard',
    pendingPrecheck: null,
    pendingAction: null,
    armedAbility: null,
    pendingReceipts: [],
    declinedReceipts: {},
    encSkillOverride: '',
    encAllyAssist: false,
    encAllyId: '',
    endingDismissed: false,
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
    creationSkills: [],
    creationTrait: '',
    creationName: '',
    creationBio: '',
    latestMessages: [],
    latestChk: null,
    sending: false,
    importingSave: false,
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
    var base = { mode: 'dark', themeOverride: '', hintMode: DEFAULT_HINT_MODE, narrativeStyle: 'detailed', manualSkillBar: false, bgmEnabled: true, bgmVol: 0.45, stageBg: true };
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
    base.bgmEnabled = base.bgmEnabled !== false;
    base.stageBg = base.stageBg !== false;
    base.bgmVol = Math.max(0, Math.min(1, Number(base.bgmVol != null ? base.bgmVol : 0.45)));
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
    同步舞台背景与声效();
  }

  var MEDIA_CTRL = { bgm: null, amb: null, bgmSrc: '', ambSrc: '', bgUrl: '', unlockBound: false, visBound: false };
  function 安全媒体地址(raw) {
    var s = 文(raw);
    if (!s) return '';
    if (/^assets\/[a-z0-9_./-]+$/i.test(s)) return s;
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }
  function 查媒体条目(ref, allowCats) {
    var key = 文(ref);
    if (!key) return null;
    var tbl = 根.__TRPG_MEDIA || {};
    var normCode = key.replace(/\s+/g, '').toUpperCase();
    var hit = tbl[key] || tbl[normCode];
    if (!hit) {
      var ks = Object.keys(tbl);
      for (var i = 0; i < ks.length; i++) {
        var row = tbl[ks[i]];
        if (row && (row.名称 === key || ks[i] === normCode)) { hit = row; break; }
      }
    }
    if (!hit || !hit.src) return null;
    if (allowCats && allowCats.length && allowCats.indexOf(hit.类别) < 0 && allowCats.indexOf(hit.类型) < 0) return null;
    return { src: 安全媒体地址(hit.src), name: hit.名称 || key };
  }
  function 卡内绑定音频() {
    if ((PACK.场景 || []).some(function (sc) { return sc && (文(sc.bgm) || 文(sc.ambient)); })) return true;
    if ((PACK.威胁 || []).some(function (th) { return th && 文(th.bgm); })) return true;
    var tbl = 根.__TRPG_MEDIA || {};
    return Object.keys(tbl).some(function (k) {
      var r = tbl[k];
      return r && (r.类别 === 'BGM' || r.类别 === '环境音');
    });
  }
  function 尝试播轨(audioEl, vol) {
    if (!audioEl || !audioEl.getAttribute('src')) return;
    audioEl.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (typeof document !== 'undefined' && document.hidden) return;
    if (audioEl.paused) {
      var p = audioEl.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    }
  }
  function 同步舞台背景与声效() {
    if (typeof document === 'undefined' || !document.body) return;
    var st = STATE.ckpt && STATE.ckpt.state;
    var sc = 当前场景对象();
    var th = (st && st.phase === 'encounter' && st.encounter && st.encounter.threat_id)
      ? (PACK.威胁 || []).filter(function (x) { return x && x.id === st.encounter.threat_id; })[0]
      : null;

    var bgHit = (PREFS.stageBg !== false && sc && sc.bg) ? 查媒体条目(sc.bg, ['背景', 'image']) : null;
    var nextBgUrl = (bgHit && bgHit.src) || '';
    var bgEl = document.getElementById('trpg-stage-bg');
    if (nextBgUrl) {
      if (!bgEl) {
        bgEl = document.createElement('div');
        bgEl.id = 'trpg-stage-bg';
        bgEl.innerHTML = '<div id="trpg-stage-scrim"></div>';
        document.body.insertBefore(bgEl, document.body.firstChild);
      }
      if (MEDIA_CTRL.bgUrl !== nextBgUrl) {
        MEDIA_CTRL.bgUrl = nextBgUrl;
        bgEl.style.backgroundImage = 'url("' + nextBgUrl.replace(/"/g, '\\"') + '")';
      }
      bgEl.className = 'on';
    } else if (bgEl) {
      MEDIA_CTRL.bgUrl = '';
      bgEl.className = '';
    }

    if (typeof Audio !== 'function') return;
    var bgmRef = (th && 文(th.bgm)) || (sc && 文(sc.bgm)) || '';
    var ambRef = (sc && 文(sc.ambient)) || '';
    var bgmHit = PREFS.bgmEnabled ? 查媒体条目(bgmRef, ['BGM', 'audio']) : null;
    var ambHit = PREFS.bgmEnabled ? 查媒体条目(ambRef, ['环境音', 'BGM', 'audio']) : null;
    var nextBgmSrc = (bgmHit && bgmHit.src) || '';
    var nextAmbSrc = (ambHit && ambHit.src) || '';

    function 更新音轨(slotKey, curKey, targetSrc, volRatio) {
      var audioEl = MEDIA_CTRL[slotKey];
      if (!targetSrc) {
        if (audioEl) {
          try { audioEl.pause(); audioEl.removeAttribute('src'); audioEl.load(); } catch (e) {}
        }
        MEDIA_CTRL[curKey] = '';
        return;
      }
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.loop = true;
        audioEl.preload = 'none';
        MEDIA_CTRL[slotKey] = audioEl;
      }
      if (MEDIA_CTRL[curKey] !== targetSrc) {
        MEDIA_CTRL[curKey] = targetSrc;
        audioEl.src = targetSrc;
      }
      尝试播轨(audioEl, (PREFS.bgmVol != null ? PREFS.bgmVol : 0.45) * volRatio);
    }

    更新音轨('bgm', 'bgmSrc', nextBgmSrc, 1);
    更新音轨('amb', 'ambSrc', nextAmbSrc, 0.45);

    if ((nextBgmSrc || nextAmbSrc) && !MEDIA_CTRL.unlockBound) {
      MEDIA_CTRL.unlockBound = true;
      var onUnlock = function () {
        document.removeEventListener('pointerdown', onUnlock, true);
        document.removeEventListener('keydown', onUnlock, true);
        if (PREFS.bgmEnabled) {
          尝试播轨(MEDIA_CTRL.bgm, PREFS.bgmVol != null ? PREFS.bgmVol : 0.45);
          尝试播轨(MEDIA_CTRL.amb, (PREFS.bgmVol != null ? PREFS.bgmVol : 0.45) * 0.45);
        }
      };
      document.addEventListener('pointerdown', onUnlock, true);
      document.addEventListener('keydown', onUnlock, true);
    }
    if (!MEDIA_CTRL.visBound) {
      MEDIA_CTRL.visBound = true;
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          if (MEDIA_CTRL.bgm) try { MEDIA_CTRL.bgm.pause(); } catch (e) {}
          if (MEDIA_CTRL.amb) try { MEDIA_CTRL.amb.pause(); } catch (e2) {}
        } else if (PREFS.bgmEnabled) {
          尝试播轨(MEDIA_CTRL.bgm, PREFS.bgmVol != null ? PREFS.bgmVol : 0.45);
          尝试播轨(MEDIA_CTRL.amb, (PREFS.bgmVol != null ? PREFS.bgmVol : 0.45) * 0.45);
        }
      });
      if (typeof 根.addEventListener === 'function') {
        根.addEventListener('pagehide', function () {
          if (MEDIA_CTRL.bgm) try { MEDIA_CTRL.bgm.pause(); } catch (e) {}
          if (MEDIA_CTRL.amb) try { MEDIA_CTRL.amb.pause(); } catch (e2) {}
        });
      }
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
    return !!(STATE.sending || STATE.importingSave || (typeof 根.__TRPG_HOST_BUSY === 'function' && 根.__TRPG_HOST_BUSY()));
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
      'html[data-trpg-theme][data-trpg-mode] body #app{position:relative;z-index:1;height:100dvh;max-height:100dvh;overflow:hidden;background:transparent}',
      '#trpg-stage-bg{position:fixed;inset:0;z-index:0;pointer-events:none;background-size:cover;background-position:center;background-repeat:no-repeat;opacity:0;transition:opacity .45s ease}',
      '#trpg-stage-bg.on{opacity:1}',
      '#trpg-stage-scrim{position:absolute;inset:0;background:rgba(10,14,18,0.72)}',
      'html[data-trpg-theme][data-trpg-mode="paper"] #trpg-stage-scrim{background:rgba(242,234,217,0.78)}',
      'html[data-trpg-theme][data-trpg-mode="contrast"] #trpg-stage-scrim{background:rgba(0,0,0,0.86)}',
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
    var empty = { locks: {}, logs: [], txContracts: {}, dynLore: {}, pcBio: '' };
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
      dynLore: data.dynLore || STATE.dynLore || {},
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
  var saveRevision = 0;
  function 持锁(fn, convId) {
    var key = 'ek-trpg-sync-' + (convId || STATE.convId || 'default');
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

  function 自建可选特质() {
    var itemTags = new Set((PACK.道具 || []).map(function (it) { return it && it.passive_tag; }));
    return (PACK.标签 || []).filter(function (tag) {
      return tag && !itemTags.has(tag.id) && ['trait', 'armor', 'station_trait'].indexOf(tag.exclusiveGroup) >= 0;
    });
  }

  function 建角初始状态(preset, customName, customAttrs, isCustomMode, customExtras) {
    var ex = customExtras || {};
    var attrs = {};
    var attrDefMap = Object.create(null);
    (PACK.属性 || []).forEach(function (a) {
      attrDefMap[a.id] = a;
      if (isCustomMode) {
        attrs[a.id] = (customAttrs && customAttrs[a.id] != null) ? 数(customAttrs[a.id], 数(a.init, 10)) : 数(a.init, 10);
      } else {
        attrs[a.id] = (preset && preset.attrs && preset.attrs[a.id] != null) ? 数(preset.attrs[a.id], 数(a.init, 10)) : 数(a.init, 10);
      }
    });
    var skills = isCustomMode ? {} : Object.assign({}, (preset && preset.skills) || {});
    var mode = 文(PACK.规则 && PACK.规则.dice_mode) || 'ndm_sum';
    var comp = 文(PACK.规则 && PACK.规则.comparator) || 'gte_dc';
    var specList = Array.isArray(ex.skills) ? ex.skills : [];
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
      if (isCustomMode && specList.indexOf(s.id) >= 0) {
        if (mode === 'd100_tier') skills[s.id] = 限(整数(skills[s.id], 35) + 15, 5, 90);
        else if (mode === 'pool_highest' || mode === 'pool_count') skills[s.id] = 整数(skills[s.id], 1) + 1;
        else skills[s.id] = 整数(skills[s.id], 0) + 2;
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
    var presetHasInit = !isCustomMode && preset && Array.isArray(preset.init_items);
    (PACK.道具 || []).forEach(function (it) {
      if (!it || !it.id) return;
      var owned = presetHasInit ? (preset.init_items.indexOf(it.id) >= 0) : (it.start_owned !== false);
      if (!owned) return;
      if (it.consume_mode === 'usage_die') {
        items[it.id] = { mode: 'usage_die', die: (it.usage_chain && it.usage_chain[0]) || 'd8', charges: 1 };
      } else if (it.consume_mode === 'infinite') {
        items[it.id] = { mode: 'infinite', charges: 1 };
      } else {
        items[it.id] = { mode: 'charges', charges: 整数(it.init_charges, 1) };
      }
    });
    var initTags = [];
    if (!isCustomMode && preset && Array.isArray(preset.init_tags)) {
      preset.init_tags.forEach(function (tid) { if (tid) initTags.push({ id: tid, rem: -1 }); });
    } else if (isCustomMode && 自建可选特质().some(function (tag) { return tag.id === ex.trait; })) {
      initTags.push({ id: 文(ex.trait), rem: -1 });
    }
    var initAbilities = [];
    if (!isCustomMode && preset && Array.isArray(preset.init_abilities)) {
      initAbilities = preset.init_abilities.filter(Boolean);
    } else if (isCustomMode) {
      initAbilities = (PACK.特技 || []).filter(function (ab) { return ab && ab.unlocked_by_default; }).map(function (ab) { return ab.id; });
      if (!initAbilities.length && PACK.特技 && PACK.特技[0] && PACK.特技[0].id) initAbilities.push(PACK.特技[0].id);
    }
    var openId = 文(ex.openId || STATE.selectedOpenId || STATE.openId);
    var startScene = (PACK.开场路线 && openId && PACK.开场路线[openId]) || '';
    if (!startScene && openId) {
      var opSc = (PACK.场景 || []).filter(function (s) { return s && s.opening_id === openId; })[0];
      if (opSc) startScene = opSc.id;
    }
    if (!startScene) startScene = (PACK.场景 && PACK.场景[0] && PACK.场景[0].id) || '';
    var stOut = {
      pc: {
        id: isCustomMode ? 'pc_custom' : ((preset && preset.id) || 'pc_custom'),
        name: 文(customName) || (preset && preset.name) || '调查员',
        role: isCustomMode ? '自建角色' : ((preset && preset.role) || '')
      },
      scene: startScene,
      phase: 'explore',
      attrs: attrs,
      skills: skills,
      resources: resources,
      clocks: {},
      clocks_fired: {},
      tags: initTags,
      decks: {},
      items: items,
      clues: {},
      flags: {},
      encounter: null,
      followup_queue: [],
      abilities: initAbilities,
      dyn_tags: [],
      dyn_abilities: [],
      dyn_skills: [],
      dyn_items: [],
      dyn_quests: [],
      party: [],
      affinity: {},
      credit: 0,
      wealth: 1
    };
    if (PACK.规则 && PACK.规则.currency && PACK.规则.currency.name) {
      stOut.money = (!isCustomMode && preset && preset.init_money != null) ? 整数(preset.init_money, 0) : 整数(PACK.规则.currency.init, 0);
      stOut.shop_sold = {};
    }
    return stOut;
  }

  async function 写入检查点与契约(ckptObj, contractVars) {
    var patch = Object.assign({}, contractVars || {});
    patch._trpg_ckpt = K.编码检查点(ckptObj, SALT, PACK);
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

  function 构造掷骰规格(skillId, hotzone, extraOpts) {
    var st = STATE.ckpt.state;
    return K.构造检定(st, PACK, skillId, hotzone, extraOpts || {});
  }

  function 遭遇体力定性(enc) {
    if (!enc) return '';
    var cur = 整数(enc.hp_cur, 1);
    var max = Math.max(1, 整数(enc.hp_max, 3));
    if (cur <= 1 && max > 1) return '摇摇欲坠';
    if (cur < max) return '已显颓势';
    return '气息强盛';
  }

  function 全部技能(st) {
    var base = PACK.技能 || [];
    var dyn = (st && Array.isArray(st.dyn_skills)) ? st.dyn_skills : [];
    return base.concat(dyn);
  }

  function 准备守密人检定(st, proposal, preferred) {
    var zone = K.查可提议热点(proposal.target, 当前场景对象(), st);
    var allowed = zone ? [zone.skill].concat(zone.alt_skills || []) : null;
    var skills = 全部技能(st).filter(function (skill) {
      return skill && skill.id && (!allowed || allowed.indexOf(skill.id) >= 0);
    });
    var requested = preferred || proposal.skill;
    var chosen = skills.find(function (skill) { return skill.id === requested || skill.name === requested; });
    var skillId = (chosen && chosen.id) || (zone && zone.skill) || requested;
    var built = K.构造检定(st, PACK, skillId, zone || { difficulty: proposal.difficulty }, {});
    return { zone: zone, skills: skills, built: built };
  }

  function 执行并准备提交(actionText, hotzone, skillId, opts) {
    if (是否忙()) return;
    var o = opts || {};
    var st = STATE.ckpt.state;
    var aid = STATE.ckpt.baseAid || 'open';
    var targetSkillId = skillId || (hotzone && hotzone.skill) || '';
    var usedAb = o.usedBoostAb || STATE.armedAbility || null;
    if (usedAb && usedAb.kind === 'boost' && usedAb.skill && targetSkillId && usedAb.skill !== targetSkillId) {
      usedAb = null;
    }
    var abExtra = {};
    if (usedAb) {
      abExtra.flat_mod = 整数(usedAb.flat_mod != null ? usedAb.flat_mod : usedAb.flat, 0);
      abExtra.bonus_dice = 整数(usedAb.bonus_dice, 0);
      if (usedAb.range) abExtra.abilityRange = usedAb.range;
    }
    var lockKey = aid + '::' + (hotzone ? ('hz:' + hotzone.id) : ('sk:' + (skillId || 'chat')));

    if (hotzone && hotzone.impossible) {
      STATE.statusTip = '当前条件无法直接硬闯该目标';
      渲染UI();
      return;
    }

    if (hotzone && hotzone.no_roll) {
      var resNoRoll = { degree: 'success', degreeLabel: '直接行动', roll: null, complications: [], blind: false };
      应用判定并处理队列(st, resNoRoll, actionText, skillId || (hotzone && hotzone.skill) || '', hotzone, o.extraHints || [], null);
      return;
    }

    var oppTotalVal = null;
    if (PACK.规则 && PACK.规则.comparator === 'opposed' && typeof K.掷对抗值 === 'function') {
      oppTotalVal = K.掷对抗值(PACK, hotzone);
      abExtra.oppTotal = oppTotalVal;
    }
    var built = 构造掷骰规格(skillId || (hotzone && hotzone.skill) || '', hotzone, abExtra);
    var cached = STATE.locks[lockKey];
    var resolution;
    if (cached && cached.res && !o.forceNew) {
      resolution = 深(cached.res);
    } else {
      var roll = K.掷骰(built.spec, built.opts);
      resolution = K.判定(roll, built.targetSpec, PACK.规则, PACK.规则.degree_labels);
      var logTarget = built.targetSpec.oppTotal != null
        ? built.targetSpec.oppTotal
        : (resolution.effectiveTarget != null ? resolution.effectiveTarget : resolution.target);
      记骰录与锁(lockKey, resolution, {
        ts: Date.now(),
        action: actionText,
        skill: built.skillName,
        degree: resolution.degreeLabel,
        blind: resolution.blind,
        rolls: resolution.blind ? [] : (roll.rolls || []),
        total: resolution.blind ? null : resolution.total,
        target: resolution.blind ? null : logTarget
      });
    }

    var ivCheckSt = st;
    if (usedAb && usedAb.cost_res && 整数(usedAb.cost_val, 0) > 0) {
      ivCheckSt = K.执行效果(st, PACK, [{ op: 'mod_resource', target: usedAb.cost_res, delta: -Math.abs(整数(usedAb.cost_val, 1)) }], { isFollowup: true, isAbilityCost: true }).nextState;
    }
    var interOps = K.可用干涉(ivCheckSt, PACK, resolution);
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
        extraHints: o.extraHints || [],
        usedBoostAb: usedAb
      };
      渲染UI();
      return;
    }

    应用判定并处理队列(st, resolution, actionText, built.skillId || skillId || (hotzone && hotzone.skill) || '', hotzone, o.extraHints || [], usedAb);
  }

  function 应用判定并处理队列(state, resolution, actionText, skillId, hotzone, extraHints, usedBoostAb) {
    var workState = 深(state || {});
    var preHints = [].concat(extraHints || []);
    var sc = 当前场景对象();
    var registered = hotzone && sc && (sc.hotzones || []).find(function (row) { return row && row.id === hotzone.id; });
    var actionLabel = registered ? registered.label : '执行本轮检定或行动';
    if (usedBoostAb) {
      STATE.armedAbility = null;
      if (usedBoostAb.cost_res && 整数(usedBoostAb.cost_val, 0) > 0) {
        var cRes = K.执行效果(workState, PACK, [{ op: 'mod_resource', target: usedBoostAb.cost_res, delta: -Math.abs(整数(usedBoostAb.cost_val, 1)) }], { isFollowup: true, isAbilityCost: true });
        workState = cRes.nextState;
      }
      if (usedBoostAb.once_encounter) {
        if (!workState.flags) workState.flags = {};
        workState.flags['ab_used_' + usedBoostAb.id] = true;
      }
      if (Array.isArray(usedBoostAb.effects) && usedBoostAb.effects.length &&
          (usedBoostAb.kind !== 'combat' || (resolution && resolution.degree !== 'failure' && resolution.degree !== 'crit_failure'))) {
        var abEf = K.执行效果(workState, PACK, usedBoostAb.effects, { isFollowup: true, skillId: skillId });
        workState = abEf.nextState;
        preHints = preHints.concat(abEf.contractHints || []);
      }
      preHints.unshift('催动特技「' + usedBoostAb.name + '」');
    }

    var efList = 取档效果(hotzone && hotzone.outcomes, resolution.degree);
    var efRes = K.执行效果(workState, PACK, efList, { skillId: skillId });
    var allHints = preHints.concat(efRes.contractHints || []);
    if (hotzone && hotzone.once && hotzone.id) {
      if (!efRes.nextState.flags) efRes.nextState.flags = {};
      efRes.nextState.flags['done_' + hotzone.id] = true;
    }

    var hadCausal = !!(resolution && (resolution.degree === 'crit_success' || resolution.degree === 'success'));
    if (hadCausal) {
      efRes.nextState.credit = 限(整数(efRes.nextState.credit, 0) + 1, 0, 2);
    }

    if (hotzone && hotzone._risk) {
      var rkEfs = K.构造突发风险效果(efRes.nextState, PACK, hotzone._risk, resolution.degree);
      if (rkEfs.length) {
        var rkRes = K.执行效果(efRes.nextState, PACK, rkEfs, { isFollowup: true });
        efRes.nextState = rkRes.nextState;
        allHints = allHints.concat(rkRes.contractHints || []);
        hadCausal = true;
      }
    }

    /* BitD 立场/效果真实生效 */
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

    /* 遭遇战双向闭环：队友协同、弱点增伤、动作打断、命中削减 hp_cur */
    if (efRes.nextState.encounter && efRes.nextState.encounter.threat_id) {
      var th = (PACK.威胁 || []).filter(function (x) { return x && x.id === efRes.nextState.encounter.threat_id; })[0];
      if (th) {
        var enc = efRes.nextState.encounter;
        var thTitle = enc.custom_name || th.name;
        if (enc.hp_max == null) enc.hp_max = Math.max(1, 整数(th.hp_tiers, 3));
        if (enc.hp_cur == null) enc.hp_cur = enc.hp_max;

        var isEncounterRoll = !!(hotzone && (hotzone.threat_id || hotzone._isEncounterAction));
        if (isEncounterRoll && STATE.encAllyAssist && !enc.ally_used && Array.isArray(efRes.nextState.party) && efRes.nextState.party.length) {
          STATE.encAllyAssist = false;
          var allyId = (STATE.encAllyId && efRes.nextState.party.indexOf(STATE.encAllyId) >= 0) ? STATE.encAllyId : efRes.nextState.party[0];
          STATE.encAllyId = '';
          var allyDef = (PACK.人物 || []).filter(function (n) { return n && (n.id === allyId || n.name === allyId); })[0];
          enc.ally_used = true;
          hadCausal = true;
          if (allyDef && Array.isArray(allyDef.assist_effects) && allyDef.assist_effects.length && resolution && resolution.degree !== 'crit_failure') {
            var alRes = K.执行效果(efRes.nextState, PACK, allyDef.assist_effects, { isFollowup: true });
            efRes.nextState = alRes.nextState;
            allHints = allHints.concat(alRes.contractHints || []);
          }
          allHints.push((allyDef && allyDef.assist_text) || (((allyDef && allyDef.name) || allyId) + '从旁出手协力牵制「' + thTitle + '」'));
          enc = efRes.nextState.encounter;
        }
        if (isEncounterRoll && enc) {
          if (hotzone._isZoneStep) {
            if (resolution.degree === 'crit_success' || resolution.degree === 'success' || resolution.degree === 'partial') {
              var zRes = K.执行效果(efRes.nextState, PACK, [{ op: 'set_zone', step: hotzone._isZoneStep }], { isFollowup: true });
              efRes.nextState = zRes.nextState;
              allHints = allHints.concat(zRes.contractHints || []);
            } else {
              allHints.push('身位调动未能甩开压制，「' + thTitle + '」紧盯你的步伐');
            }
            enc = efRes.nextState.encounter;
          } else if (hotzone._isEscape) {
            if (resolution.degree === 'crit_success' || resolution.degree === 'success') {
              efRes.nextState.phase = 'explore';
              efRes.nextState.encounter = null;
              Object.keys(efRes.nextState.flags || {}).forEach(function (fk) { if (fk.indexOf('ab_used_') === 0) delete efRes.nextState.flags[fk]; });
              allHints.push('你抓准空档顺利甩脱了「' + thTitle + '」的纠缠');
              enc = null;
            } else {
              allHints.push('脱身受阻，「' + thTitle + '」仍死死咬住不放');
            }
          } else {
            var weakHit = false;
            if (th.weakness_tag) {
              var activeTags = K.收集标签修正(efRes.nextState, PACK, {}).tags || [];
              weakHit = activeTags.some(function (tg) { return tg && tg.id === th.weakness_tag; });
            }
            if (resolution.degree === 'crit_success') {
              enc.hp_cur = Math.max(0, enc.hp_cur - (weakHit ? 3 : 2));
              allHints.push('你抓准要害重创了「' + thTitle + '」' + (weakHit ? '（正中其忌惮弱点）' : ''));
            } else if (resolution.degree === 'success' || resolution.degree === 'partial') {
              enc.hp_cur = Math.max(0, enc.hp_cur - (weakHit ? 2 : 1));
              allHints.push('你成功压制了「' + thTitle + '」的势头' + (weakHit ? '（乘弱点扩伤）' : ''));
            }
            if (enc.hp_cur <= 0) {
              efRes.nextState.phase = 'explore';
              efRes.nextState.encounter = null;
              efRes.nextState.flags['defeated_' + th.id] = true;
              efRes.nextState.credit = 限(整数(efRes.nextState.credit, 0) + 1, 0, 2);
              Object.keys(efRes.nextState.flags || {}).forEach(function (fk) { if (fk.indexOf('ab_used_') === 0) delete efRes.nextState.flags[fk]; });
              hadCausal = true;
              allHints.push('彻底击退并瓦解了强敌「' + thTitle + '」，危机暂告解除');
              if (Array.isArray(th.on_defeat) && th.on_defeat.length) {
                var defRes = K.执行效果(efRes.nextState, PACK, th.on_defeat, { isFollowup: true });
                efRes.nextState = defRes.nextState;
                allHints = allHints.concat(defRes.contractHints || []);
              }
              enc = null;
            }
          }
        }

        if (enc && Array.isArray(th.intents) && th.intents.length) {
          var idx = 整数(enc.intent_idx, 0) % th.intents.length;
          var intent = th.intents[idx];
          if (enc.interrupted) {
            delete enc.interrupted;
            allHints.push('「' + thTitle + '」先手攻势已被打断，未能落成反击');
          } else if (resolution.degree === 'failure' || resolution.degree === 'crit_failure' || resolution.degree === 'partial') {
            if (intent && Array.isArray(intent.effects)) {
              var retInfo = (typeof K.解析威胁反击效果 === 'function')
                ? K.解析威胁反击效果(efRes.nextState, PACK, th, intent)
                : { effects: intent.effects, advancedToNear: false };
              var enemyRes = K.执行效果(efRes.nextState, PACK, retInfo.effects, { isFollowup: true });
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

    if (!efRes.nextState.encounter) {
      STATE.encAllyAssist = false;
      STATE.encAllyId = '';
    }

    if (efRes.followups && efRes.followups.length) {
      STATE.pendingFollowups = {
        actionText: actionText,
        actionLabel: actionLabel,
        primaryResolution: resolution,
        state: efRes.nextState,
        hints: allHints,
        queue: efRes.followups.slice(0, 3),
        hadCausal: hadCausal
      };
      STATE.pendingIntervention = null;
      渲染UI();
      return;
    }

    提交并发送AI(efRes.nextState, resolution, allHints, actionText, null, { hadCausal: hadCausal, actionLabel: actionLabel });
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
      var finalState = pf.state, finalRes = pf.primaryResolution, finalHints = pf.hints, finalAct = pf.actionText, finalCausal = !!pf.hadCausal;
      STATE.pendingFollowups = null;
      提交并发送AI(finalState, finalRes, finalHints, finalAct, null, { hadCausal: finalCausal, actionLabel: pf.actionLabel });
    } else {
      渲染UI();
    }
  }

  async function 提交并发送AI(nextState, resolution, hints, actionText, prebuiltContract, opts) {
    if (是否忙()) return false;
    var o = opts || {};
    STATE.pendingIntervention = null;
    STATE.pendingPrecheck = null;
    STATE.pendingFollowups = null;
    STATE.chkSkillOverride = '';
    STATE.statusTip = '';
    var contract = prebuiltContract ? 深(prebuiltContract) : K.生成契约(nextState, PACK,
      { resolution: resolution, hints: hints, narrativeStyle: PREFS.narrativeStyle },
      o.actionLabel || '依玩家选择推进当下行动');
    var txId = 'tx_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000).toString(36);
    var diffPatch = K.计算状态差分(STATE.ckpt.state, nextState);
    var sdObj = {
      txId: txId,
      parentAid: STATE.ckpt.baseAid || '',
      patch: diffPatch,
      actionText: 文(actionText).slice(0, 36)
    };
    if (o.hadCausal) sdObj.hadCausal = true;
    var newCkpt = {
      v: 3,
      state: STATE.ckpt.state,
      baseAid: STATE.ckpt.baseAid || '',
      evtAid: STATE.ckpt.evtAid || '',
      openId: STATE.openId || STATE.ckpt.openId || '',
      stagedDelta: sdObj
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
    var actionText = (saved && saved.actionText) || sd.actionText || '继续上一步行动';
    var folded = K.合并Patch(STATE.ckpt.state, sd.patch);
    var contract = (saved && saved.contract) ? 深(saved.contract) : K.生成契约(folded, PACK, {
      resolution: { degree: 'partial', degreeLabel: '延续上轮已落定判定', complications: [], blind: false },
      hints: ['严格沿用上轮已落定结果继续演出']
    }, '延续上轮已结算行动');
    STATE.sending = true;
    渲染UI();
    try {
      await 持锁(async function () {
        await 写入检查点与契约(STATE.ckpt, contract);
      });
      if (typeof sendOriginFn === 'function') {
        var ok = await sendOriginFn(actionText, true);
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
    var scene = 当前场景对象();
    var available = ((scene && scene.hotzones) || []).filter(function (zone) {
      return zone && K.查可提议热点(zone.id, scene, st);
    }).slice(0, 6).map(function (zone) {
      var allowed = [zone.skill].concat(zone.alt_skills || []);
      var names = (PACK.技能 || []).filter(function (skill) { return skill && allowed.indexOf(skill.id) >= 0; })
        .map(function (skill) { return skill.name || skill.id; });
      return zone.label + (names.length ? '〔' + names.join('、') + '〕' : '');
    });
    var hints = ['先按玩家消息辨明意图。问候、转述、谈论其他地方照常演出。确在行动且存在风险或需要查证时才提议检定，由玩家确认。'];
    if (available.length) hints.push('现地可提议行动：' + available.join('；') + '。合理办法可对接，检定标签末项填完整行动名；其他行动走通用检定或直接演出。');
    var cleanVars = K.生成契约(st, PACK, {
      resolution: null,
      narrativeStyle: PREFS.narrativeStyle,
      hints: hints
    }, '自由发言，依本轮实际消息');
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
    if (PACK.规则 && PACK.规则.currency && PACK.规则.currency.name && st.money != null) {
      h += '<span class="trpg-pill">💰 ' + 安(PACK.规则.currency.name) + ' ' + 整数(st.money, 0) + 安(PACK.规则.currency.unit || '') + '</span>';
    }
    if (卡内绑定音频()) {
      h += '<button type="button" class="trpg-btn-mini' + (PREFS.bgmEnabled ? ' on' : '') + '" data-trpg-toggle-bgm="1" title="切换场景纯器乐BGM与环境音">' + (PREFS.bgmEnabled ? '🔊 声景' : '🔇 静音') + '</button>';
    }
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
        var tb = e.target && e.target.closest && e.target.closest('[data-trpg-toggle-bgm]');
        if (tb) {
          PREFS.bgmEnabled = !PREFS.bgmEnabled;
          写本地偏好();
          同步舞台背景与声效();
          渲染顶栏HUD();
          return;
        }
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
    全部技能(STATE.ckpt && STATE.ckpt.state).forEach(function (sk) {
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
      if (st.party && st.party.length) {
        var partyNames = st.party.map(function (id) {
          var npc = (PACK.人物 || []).find(function (person) { return person && person.id === id; });
          return (npc && npc.name) || id;
        });
        h += '<div class="trpg-note">同行：' + 安(partyNames.join('、')) + '</div>';
      }
      return h + '</div>';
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
      var fuSkDef = 全部技能(st).filter(function (s) { return s && s.id === curFu.skill; })[0];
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

    var endInfo = K.检查结局(st, PACK);
    if (endInfo && endInfo.reached && STATE.endingDismissed) {
      h += '<div class="trpg-card ok"><b>🏁 已触发结局：「' + 安((endInfo.ending && endInfo.ending.title) || '终局') + '」</b> ' +
        '<button type="button" class="trpg-btn-mini" data-trpg-reopen-ending="1">📖 查看结局卷宗</button></div>';
    }

    if (STATE.pendingReceipts && STATE.pendingReceipts.length) {
      STATE.pendingReceipts.forEach(function (rec, ri) {
        if (!rec) return;
        h += '<div class="trpg-card ' + (rec.canDecline ? 'ok' : 'alert') + '"><b>✨ ' + 安(rec.label) + '</b>' +
          (rec.desc ? ('<br><span class="trpg-note">' + 安(rec.desc) + '</span>') : '') +
          '<div class="trpg-row" style="margin-top:6px">' +
          (rec.canDecline
            ? '<button type="button" class="trpg-btn-mini on" data-trpg-rec-accept="' + ri + '"' + disBusy + '>✓ 收下</button><button type="button" class="trpg-btn-mini" data-trpg-rec-decline="' + ri + '"' + disBusy + '>✕ 婉拒</button>'
            : '<button type="button" class="trpg-btn-mini" data-trpg-rec-accept="' + ri + '"' + disBusy + '>知道了</button>') +
          '</div></div>';
      });
    }

    if (st.pending_trial && st.pending_trial.label) {
      var trObj = st.pending_trial;
      var trSkDef = 全部技能(st).filter(function (s) { return s && s.id === trObj.skill; })[0];
      h += '<div class="trpg-card alert"><b>⚡ 奇遇领悟考验：' + 安(trObj.label) + '</b><br>' +
        '<span class="trpg-note">此番造化需经真实骰运验证（「' + 安((trSkDef && trSkDef.name) || trObj.skill || '意志') + '」困难检定）方能化为己用。</span>' +
        '<div class="trpg-row" style="margin-top:6px">' +
        '<button type="button" class="trpg-act-btn primary" data-trpg-trial-roll="1"' + disBusy + '>🎲 投骰领悟</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-trial-dismiss="1"' + disBusy + '>✕ 散去</button>' +
        '</div></div>';
    }

    if (STATE.armedAbility) {
      h += '<div class="trpg-card trpg-stage-bar"><b>✨ 已蓄势特技：「' + 安(STATE.armedAbility.name) + '」</b> · 将在下一次检定时生效 ' +
        '<button type="button" class="trpg-btn-mini" data-trpg-cancel-arm="1">✕ 取消蓄势</button></div>';
    }

    if (STATE.pendingAction && STATE.pendingAction.label) {
      var pa = STATE.pendingAction;
      var paPrefix = pa.type === 'move' ? '📍 准备前往：' : (pa.type === 'item' ? '🎒 准备使用：' : (pa.type === 'buy' ? '🪙 准备交易：' : (pa.type === 'ability_direct' ? '✨ 准备施放：' : '🎲 准备行动：')));
      var paOkText = pa.type === 'move' ? '✅ 确认出发' : (pa.type === 'item' ? '✅ 确认使用' : (pa.type === 'buy' ? '✅ 确认交易' : (pa.type === 'ability_direct' ? '✨ 确认施放' : (pa.blind ? '🕶 确认暗骰行动' : (pa.no_roll ? '✅ 确认行动' : '🎲 确认行动')))));
      var paNote = pa.type === 'move'
        ? '点「确认出发」，或在下方输入框补充顺带对话/举动后点「发送」生效；点「取消」或再点一次地点即可撤回。'
        : '点确认直接生效，也可在下方输入框补充具体做法或台词后点「发送」；点「取消」即可撤回。';
      h += '<div class="trpg-card trpg-stage-bar"><b>' + paPrefix + '「' + 安(pa.label) + '」</b>' +
        (pa.desc ? ('<div class="trpg-note" style="margin-top:2px">' + 安(pa.desc) + '</div>') : '') +
        '<div class="trpg-note" style="margin-top:4px">' + paNote + '</div>' +
        '<div class="trpg-row" style="margin-top:6px">' +
        '<button type="button" class="trpg-act-btn primary" data-trpg-stage-confirm="1"' + disBusy + '>' + paOkText + '</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-stage-cancel="1">✕ 取消</button>' +
        '</div></div>';
    }

    var chkKeyNow = STATE.latestChk ? (((STATE.ckpt && STATE.ckpt.baseAid) || '') + '::' + JSON.stringify(STATE.latestChk)) : '';
    if (STATE.latestChk && chkKeyNow !== STATE.dismissedChkKey) {
      var proposed = 准备守密人检定(st, STATE.latestChk, STATE.chkSkillOverride);
      var chkBuiltPreview = proposed.built;
      var curChkSkillId = chkBuiltPreview.skillId || STATE.latestChk.skill;
      var skillOpts = proposed.skills.map(function (sk) {
        if (!sk || !sk.id) return '';
        return '<option value="' + 安(sk.id) + '"' + (sk.id === curChkSkillId ? ' selected' : '') + '>' + 安(sk.name) + '</option>';
      }).join('');
      var riskTag = STATE.latestChk.risk === 'high' ? '（凶险）' : (STATE.latestChk.risk === 'mid' ? '（有风险）' : '');
      h += '<div class="trpg-card alert"><b>⚡ ' + (proposed.zone ? '现场行动' : '突发检定' + riskTag) + '</b>：' +
        安(proposed.zone ? proposed.zone.label : (STATE.latestChk.reason || STATE.latestChk.skill)) +
        '<div class="trpg-row" style="margin-top:6px">' +
        (skillOpts ? '<select id="trpg-chk-skill-sel" class="inline-sel" title="也可改用其他技能应对">' + skillOpts + '</select>' : '') +
        '<button type="button" class="trpg-act-btn danger" data-trpg-chk="1"' + disBusy + '>' +
        (proposed.zone && proposed.zone.no_roll ? '确认行动' : '🎲 应对检定：' + 安(chkBuiltPreview.skillName || STATE.latestChk.skill)) + '</button>' +
        '<button type="button" class="trpg-act-btn" data-trpg-chk-dismiss="1">✕ 暂不检定</button></div></div>';
    }

    var availAbs = (typeof K.可用特技列表 === 'function') ? K.可用特技列表(st, PACK) : [];

    if (st.phase === 'encounter' && st.encounter && st.encounter.threat_id) {
      var th = (PACK.威胁 || []).filter(function (x) { return x && x.id === st.encounter.threat_id; })[0];
      if (th) {
        var idx = 整数(st.encounter.intent_idx, 0) % Math.max(1, (th.intents || []).length);
        var nextIntent = st.encounter.interrupted
          ? '先手蓄势已被打断（本轮不会反击）'
          : ((th.intents && th.intents[idx]) ? th.intents[idx].telegraph : '正紧盯着你的破绽准备扑击');
        var encChoices = [];
        if (th.resist_skill) encChoices.push(th.resist_skill);
        (th.alt_skills || []).forEach(function (as) { if (as && encChoices.indexOf(as) < 0) encChoices.push(as); });
        全部技能(st).forEach(function (s) { if (s && s.id && encChoices.indexOf(s.id) < 0) encChoices.push(s.id); });
        var curEncSkill = STATE.encSkillOverride || th.resist_skill || encChoices[0] || '';
        var encOpts = encChoices.map(function (sid) {
          var sd2 = 全部技能(st).filter(function (s) { return s && s.id === sid; })[0];
          return '<option value="' + 安(sid) + '"' + (sid === curEncSkill ? ' selected' : '') + '>' + 安((sd2 && sd2.name) || sid) + '</option>';
        }).join('');
        var rsk = 全部技能(st).filter(function (s) { return s && s.id === curEncSkill; })[0];
        var rskName = (rsk && rsk.name) || curEncSkill || '应对';
        var thDisplay = st.encounter.custom_name || th.name;
        var hasWeak = th.weakness_tag && (K.收集标签修正(st, PACK, {}).tags || []).some(function (tg) { return tg && tg.id === th.weakness_tag; });
        var canAlly = Array.isArray(st.party) && st.party.length > 0 && !st.encounter.ally_used;
        var activeAllyId = canAlly ? ((STATE.encAllyId && st.party.indexOf(STATE.encAllyId) >= 0) ? STATE.encAllyId : st.party[0]) : '';
        var allyDef0 = activeAllyId ? (PACK.人物 || []).filter(function (n) { return n && (n.id === activeAllyId || n.name === activeAllyId); })[0] : null;
        var allyOpts = (canAlly && st.party.length > 1) ? st.party.map(function (pid) {
          var nd = (PACK.人物 || []).filter(function (n) { return n && (n.id === pid || n.name === pid); })[0];
          return '<option value="' + 安(pid) + '"' + (pid === activeAllyId ? ' selected' : '') + '>' + 安((nd && nd.name) || pid) + '</option>';
        }).join('') : '';
        var combatAbs = availAbs.filter(function (ab) { return ab && ab.kind === 'combat'; });
        var curZone = 文(st.encounter.range);
        var zoneLabel = curZone === 'engaged' ? '近身贴斗' : (curZone === 'far' ? '远程周旋' : (curZone === 'near' ? '中距对峙' : ''));
        h += '<div class="trpg-card alert"><b>⚔ 遭遇强敌：' + 安(thDisplay) + '（' + 安(遭遇体力定性(st.encounter)) + '）</b>' +
          (zoneLabel ? (' <span class="trpg-pill">📏 距离：' + 安(zoneLabel) + '</span>') : '') +
          (hasWeak ? ' <span class="trpg-pill">🔥 弱点压制中</span>' : '') +
          '<br>⚠ 敌方意图预告：' + 安(nextIntent) +
          '<div class="trpg-row" style="margin-top:6px">' +
          (encOpts ? '<select id="trpg-enc-skill-sel" class="inline-sel" title="切换应对方式">' + encOpts + '</select>' : '') +
          '<button type="button" class="trpg-act-btn danger" data-trpg-enc-act="1"' + disBusy + '>⚔ 迎击周旋（' + 安(rskName) + '）</button>' +
          (curZone ? ('<button type="button" class="trpg-btn-mini" data-trpg-zone="closer"' + ((busy || curZone === 'engaged') ? ' disabled' : '') + '>⬆ 迫近</button>' +
            '<button type="button" class="trpg-btn-mini" data-trpg-zone="farther"' + ((busy || curZone === 'far') ? ' disabled' : '') + '>⬇ 拉开</button>') : '') +
          (allyOpts ? '<select id="trpg-enc-ally-sel" class="inline-sel" title="选择协同队友">' + allyOpts + '</select>' : '') +
          (canAlly ? '<button type="button" class="trpg-btn-mini' + (STATE.encAllyAssist ? ' on' : '') + '" data-trpg-enc-ally="1"' + disBusy + '>🤝 ' + 安((allyDef0 && allyDef0.name) || activeAllyId) + '协同' + (STATE.encAllyAssist ? '✓' : '') + '</button>' : '') +
          '<button type="button" class="trpg-act-btn" data-trpg-enc-escape="1"' + disBusy + '>🏃 伺机脱身</button>' +
          '</div>';
        if (combatAbs.length) {
          h += '<div class="trpg-row" style="margin-top:6px">';
          combatAbs.forEach(function (ab) {
            var blockedRange = curZone === 'far' && ab.range === 'engaged';
            h += '<button type="button" class="trpg-btn-mini" data-trpg-ability="' + 安(ab.id) + '"' + ((!ab.can_afford || busy || blockedRange) ? ' disabled' : '') + ' title="' + 安(ab.desc) + '">⚔ ' + 安(ab.name) + (ab.in_cooldown ? '(已用)' : (blockedRange ? '(需先迫近)' : '')) + '</button>';
          });
          h += '</div>';
        }
        h += '</div>';
      }
    }

    if (st.ext_scene && st.ext_scene.name) {
      h += '<div class="trpg-card trpg-stage-bar"><b>🧭 临时离图探索：「' + 安(st.ext_scene.name) + '」</b> ' +
        '<button type="button" class="trpg-btn-mini" data-trpg-exit-ext="1"' + disBusy + '>↩ 返回主场景</button></div>';
    }

    var sc = 当前场景对象();
    if (!st.ext_scene && sc && Array.isArray(sc.hotzones) && sc.hotzones.length) {
      var hzButtons = [];
      sc.hotzones.forEach(function (hz) {
        if (!hz) return;
        var doneOnce = hz.once && st.flags && st.flags['done_' + hz.id];
        var doneThreat = hz.threat_id && st.flags && st.flags['defeated_' + hz.threat_id];
        if (doneOnce || doneThreat) return;
        var okHz = (typeof K.热点可用 === 'function') ? K.热点可用(hz, st) : true;
        if (!okHz) {
          if (hz.locked_hint) {
            hzButtons.push('<button type="button" class="trpg-act-btn" disabled title="' + 安(hz.locked_hint) + '">🔒 ' + 安(hz.label) + '</button>');
          }
          return;
        }
        var dis = (hz.impossible || busy) ? ' disabled' : '';
        var tag = hz.blind ? ' 🕶暗骰' : (hz.no_roll ? ' 🚶' : ' 🎲');
        var isStagedHz = !!(STATE.pendingAction && STATE.pendingAction.type === 'hotzone' && STATE.pendingAction.id === hz.id);
        hzButtons.push('<button type="button" class="trpg-act-btn' + (hz.threat_id ? ' danger' : '') + (isStagedHz ? ' on' : '') + '" data-trpg-hz="' + 安(hz.id) + '"' + dis + '>' + 安(hz.label) + tag + '</button>');
      });
      if (hzButtons.length) h += '<div class="trpg-row">' + hzButtons.join('') + '</div>';
    }

    var allowFreeMove = !(PACK.自由度 && PACK.自由度.allowFreeMove === false);
    var restCheck = (typeof K.可执行休整 === 'function') ? K.可执行休整(st, PACK) : { ok: false };
    if (st.phase !== 'encounter' && sc) {
      var exitItems = [];
      if (allowFreeMove && Array.isArray(sc.exits) && sc.exits.length) {
        sc.exits.forEach(function (ex) {
          var eid = typeof ex === 'string' ? ex : (ex && ex.target);
          var dest = (PACK.场景 || []).filter(function (s) { return s && s.id === eid; })[0] || null;
          if (!dest) return;
          var locked = typeof ex === 'object' && ex && ex.when && !K.匹配条件(ex.when, { state: st });
          if (locked && !ex.locked_hint) return;
          exitItems.push({ dest: dest, locked: !!locked, hint: (ex && ex.locked_hint) || '' });
        });
        if (STATE.lastSceneId && STATE.lastSceneId !== sc.id) {
          exitItems.sort(function (a, b) {
            return (a.dest.id === STATE.lastSceneId ? -1 : 0) - (b.dest.id === STATE.lastSceneId ? -1 : 0);
          });
        }
      }
      var exitBtns = exitItems.map(function (item) {
        if (item.locked) {
          return '<button type="button" class="trpg-move-pill" disabled title="' + 安(item.hint) + '">🔒 ' + 安(item.dest.name) + '</button>';
        }
        var isReturn = STATE.lastSceneId && item.dest.id === STATE.lastSceneId && item.dest.id !== sc.id;
        var isStagedMv = !!(STATE.pendingAction && STATE.pendingAction.type === 'move' && STATE.pendingAction.id === item.dest.id);
        var lbl = (isReturn ? '↩ 返回 · ' : '🚶 ') + 安(item.dest.name);
        return '<button type="button" class="trpg-move-pill' + (isStagedMv ? ' on' : '') + '" data-trpg-move="' + 安(item.dest.id) + '"' + disBusy + '>' + lbl + '</button>';
      }).join('');
      var restBtn = restCheck.ok ? '<button type="button" class="trpg-move-pill" data-trpg-rest="1"' + disBusy + '>🍵 稍作休整</button>' : '';
      if (exitBtns || restBtn) {
        h += '<div class="trpg-move-row"><span class="trpg-move-lbl">自由前往</span>' + exitBtns + restBtn + '</div>';
      }
    }

    var usableItems = (PACK.道具 || []).filter(function (it) {
      var cur = st.items && st.items[it.id];
      return cur && (cur.mode === 'infinite' || (cur.mode === 'usage_die' && cur.die !== 'empty') || cur.charges > 0);
    });
    var dynItems = (st.dyn_items || []).filter(function (di) { return di && 整数(di.charges, 1) > 0; });
    var totalItems = usableItems.length + dynItems.length;
    if (totalItems || availAbs.length) {
      h += '<div class="trpg-row" style="align-items:flex-start">';
      if (totalItems) {
        h += '<details class="trpg-items-fold" style="flex:1 1 200px"><summary>🎒 随身道具（' + totalItems + ' 件）</summary><div class="trpg-row" style="margin-top:6px">';
        usableItems.forEach(function (it) {
          var cur = st.items[it.id];
          var cnt = cur.mode === 'usage_die' ? cur.die : (cur.mode === 'infinite' ? '常备' : ('×' + cur.charges));
          var isStagedIt = !!(STATE.pendingAction && STATE.pendingAction.type === 'item' && STATE.pendingAction.id === it.id);
          h += '<button type="button" class="trpg-btn-mini' + (isStagedIt ? ' on' : '') + '" data-trpg-item="' + 安(it.id) + '"' + disBusy + '>🎒 ' + 安(it.name) + ' (' + 安(cnt) + ')</button>';
        });
        dynItems.forEach(function (di) {
          h += '<span class="trpg-pill" title="' + 安(STATE.dynLore['行囊添置：' + di.name] || '剧情获得物事') + '">📦 ' + 安(di.name) + '</span>';
        });
        h += '</div></details>';
      }
      if (availAbs.length) {
        h += '<details class="trpg-items-fold" style="flex:1 1 200px"><summary>✨ 特技与法术（' + availAbs.length + ' 项）</summary><div class="trpg-row" style="margin-top:6px">';
        availAbs.forEach(function (ab) {
          var costDef = ab.cost_res ? (PACK.资源 || []).filter(function (r) { return r && r.id === ab.cost_res; })[0] : null;
          var costTxt = ab.cost_res && ab.cost_val > 0 ? (((costDef && costDef.name) || ab.cost_res) + '-' + ab.cost_val) : '';
          var isArmed = !!(STATE.armedAbility && STATE.armedAbility.id === ab.id);
          var isStagedAb = !!(STATE.pendingAction && STATE.pendingAction.type === 'ability_direct' && STATE.pendingAction.id === ab.id);
          var disAb = (!ab.can_afford || busy || (ab.kind === 'combat' && st.phase !== 'encounter')) ? ' disabled' : '';
          h += '<button type="button" class="trpg-btn-mini' + ((isArmed || isStagedAb) ? ' on' : '') + '" data-trpg-ability="' + 安(ab.id) + '"' + disAb + ' title="' + 安(ab.desc) + '">✨ ' + 安(ab.name) + (costTxt ? ('(' + 安(costTxt) + ')') : '') + (ab.in_cooldown ? '[冷]' : '') + '</button>';
        });
        h += '</div></details>';
      }
      h += '</div>';
    }

    var sceneShops = (st.phase !== 'encounter' && sc && PACK.规则 && PACK.规则.currency && PACK.规则.currency.name)
      ? (PACK.商店 || []).filter(function (sh) { return sh && (!sh.scene_id || sh.scene_id === sc.id); })
      : [];
    if (sceneShops.length) {
      var curUnit = PACK.规则.currency.unit || PACK.规则.currency.name;
      var curBal = st.money != null ? 整数(st.money, 0) : 整数(PACK.规则.currency.init, 0);
      sceneShops.forEach(function (sh) {
        h += '<details class="trpg-items-fold"><summary>🏪 ' + 安(sh.name || '商铺') + '（余 ' + curBal + 安(curUnit) + '）</summary>';
        if (sh.desc) h += '<div class="trpg-note" style="margin-top:4px">' + 安(sh.desc) + '</div>';
        h += '<div class="trpg-row" style="margin-top:6px">';
        (sh.goods || []).forEach(function (gd) {
          var gdId = gd && (gd.id || gd.item_id);
          if (!gdId) return;
          if (gd.when && !K.匹配条件(gd.when, { state: st, pack: PACK })) return;
          var itRef = gd.item_id ? ((PACK.道具 || []).filter(function (x) { return x && x.id === gd.item_id; })[0] || null) : null;
          var gLabel = gd.name || (itRef && itRef.name) || gdId;
          var gDesc = gd.desc || (itRef && itRef.desc) || '';
          var soldCnt = 整数(st.shop_sold && st.shop_sold[sh.id + ':' + gdId], 0);
          var stockMax = 整数(gd.stock, 0);
          var soldOut = stockMax > 0 && soldCnt >= stockMax;
          var price = Math.max(0, 整数(gd.price, 0));
          var cantBuy = soldOut || curBal < price || busy;
          var isStagedBuy = !!(STATE.pendingAction && STATE.pendingAction.type === 'buy' && STATE.pendingAction.shopId === sh.id && STATE.pendingAction.goodId === gdId);
          var stockStr = stockMax > 0 ? (' 剩' + Math.max(0, stockMax - soldCnt)) : '';
          h += '<button type="button" class="trpg-btn-mini' + (isStagedBuy ? ' on' : '') + '" data-trpg-buy-shop="' + 安(sh.id) + '" data-trpg-buy-good="' + 安(gdId) + '"' + (cantBuy ? ' disabled' : '') + ' title="' + 安(gDesc) + '">' +
            '🪙 ' + 安(gLabel) + ' · ' + price + 安(curUnit) + stockStr + (soldOut ? '[售罄]' : '') + '</button>';
        });
        var sRate = (sh.sell_rate > 0 && sh.sell_rate <= 1) ? sh.sell_rate : 0.5;
        usableItems.forEach(function (it) {
          if (it.consume_mode === 'infinite' || it.sellable === false || 整数(it.price, 0) <= 0) return;
          var sellGain = Math.max(1, Math.floor(整数(it.price, 0) * sRate));
          var isStagedSell = !!(STATE.pendingAction && STATE.pendingAction.type === 'buy' && STATE.pendingAction.mode === 'sell' && STATE.pendingAction.shopId === sh.id && STATE.pendingAction.goodId === it.id);
          h += '<button type="button" class="trpg-btn-mini' + (isStagedSell ? ' on' : '') + '" data-trpg-sell-shop="' + 安(sh.id) + '" data-trpg-sell-item="' + 安(it.id) + '"' + disBusy + '>💰 售出 ' + 安(it.name) + ' (+' + sellGain + ')</button>';
        });
        h += '</div></details>';
      });
    }

    h += '</div>';
    return h;
  }

  function 渲染弹窗(force) {
    if (typeof document === 'undefined' || !document.body) return;
    var exist = document.getElementById('trpg-modal-root');
    var stCheck = (STATE.ckpt && STATE.ckpt.state) || null;
    var endingRes = (!STATE.creationOpen && !STATE.drawerOpen && stCheck && !STATE.endingDismissed && typeof K.检查结局 === 'function')
      ? K.检查结局(stCheck, PACK)
      : { reached: false, ending: null };
    if (!STATE.creationOpen && !STATE.drawerOpen && !(endingRes && endingRes.reached)) {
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

    if (endingRes && endingRes.reached && endingRes.ending && !STATE.creationOpen && !STATE.drawerOpen) {
      var ed = endingRes.ending;
      var edType = ed.type === 'victory' ? 'triumph' : (ed.type || 'triumph');
      var edHead = edType === 'ruin' ? '🕯 命运终局 · 迷雾沉沦' : (edType === 'neutral' ? '🌙 命运终局 · 余韵收束' : '🏁 命运终局 · 篇章落幕');
      var edCardCls = edType === 'ruin' ? 'alert' : (edType === 'neutral' ? '' : 'ok');
      var eh = '<div class="trpg-dialog">' +
        '<h3>' + edHead + '</h3>' +
        '<div class="trpg-card ' + edCardCls + '"><b>「' + 安(ed.title || ed.id) + '」</b>' +
        (ed.summary ? ('<div style="margin-top:8px;line-height:1.7">' + 安(ed.summary) + '</div>') : '') +
        '</div>' +
        '<div class="trpg-row" style="justify-content:flex-end">' +
        '<button type="button" class="trpg-act-btn" data-trpg-end-stay="1">📖 继续自由漫游</button>' +
        '<button type="button" class="trpg-act-btn primary" data-trpg-end-restart="1">🔄 重新开团建角</button>' +
        '</div></div>';
      if (force || eh !== STATE.lastModalSig) {
        exist.innerHTML = eh;
        STATE.lastModalSig = eh;
      }
      return;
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
        var pTagNames = (curP.init_tags || []).map(function (tid) {
          var td = (PACK.标签 || []).filter(function (x) { return x && x.id === tid; })[0];
          return (td && td.name) || tid;
        });
        var pAbNames = (curP.init_abilities || []).map(function (aid) {
          var ad = (PACK.特技 || []).filter(function (x) { return x && x.id === aid; })[0];
          return (ad && ad.name) || aid;
        });
        h += '</div><div class="trpg-card"><b>' + 安(curP.name) + '（' + 安(curP.role) + '）</b><br>' + 安(curP.bio) +
          (pTagNames.length ? ('<div class="trpg-note" style="margin-top:6px">🧬 初始特质：' + 安(pTagNames.join('、')) + '</div>') : '') +
          (pAbNames.length ? ('<div class="trpg-note" style="margin-top:2px">✨ 初始特技：' + 安(pAbNames.join('、')) + '</div>') : '') +
          '</div>';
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
        if ((PACK.技能 || []).length) {
          h += '<div class="trpg-card"><b>选择专长技能（最多 2 项）</b><div class="trpg-row" style="margin-top:6px">';
          (PACK.技能 || []).forEach(function (sk) {
            var onSk = STATE.creationSkills.indexOf(sk.id) >= 0;
            h += '<button type="button" class="trpg-btn-mini' + (onSk ? ' on' : '') + '" data-cr-skill="' + 安(sk.id) + '">' + (onSk ? '✓ ' : '') + 安(sk.name) + '</button>';
          });
          h += '</div></div>';
        }
        var traitCands = 自建可选特质();
        if (traitCands.length) {
          h += '<div class="trpg-card"><b>初始特质（可选 1 项）</b><div class="trpg-row" style="margin-top:6px">';
          traitCands.forEach(function (tg) {
            var onTg = STATE.creationTrait === tg.id;
            h += '<button type="button" class="trpg-btn-mini' + (onTg ? ' on' : '') + '" data-cr-trait="' + 安(tg.id) + '" title="' + 安(tg.aura_text || '') + '">' + (onTg ? '● ' : '○ ') + 安(tg.name) + '</button>';
          });
          h += '</div></div>';
        }
        if (STATE.creationTab === 'roll') {
          h += '<button type="button" class="trpg-act-btn" data-cr-reroll="1">🎲 真随机重新摇一组属性</button>';
        }
      }

      var blockConfirm = STATE.creationTab === 'point_buy' && budgetInfo.remaining < 0;
      h += '<label>角色名字<input type="text" id="trpg-cr-name" value="' + 安(STATE.creationName || (STATE.creationTab === 'preset' ? curP.name : '新旅人')) + '"></label>' +
        '<label>人物简述<textarea id="trpg-cr-bio" rows="2">' + 安(STATE.creationBio || (STATE.creationTab === 'preset' ? curP.bio : '')) + '</textarea></label>' +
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
    var hd = '<div class="trpg-dialog"><div class="trpg-row" style="justify-content:space-between"><h3>📋 ' + 安(st.pc ? st.pc.name : '角色面板') +
      (st.title ? (' <span class="trpg-pill">🏅 ' + 安(st.title) + '</span>') : '') + '</h3>' +
      '<button type="button" class="trpg-btn-mini" data-trpg-close="1">关闭 ×</button></div>' +
      '<div class="trpg-tabs">' +
      [['sheet', '属性与技能'], ['res', '资源与状态'], ['party', '🤝 队友与关系'], ['clocks', '时钟与牌堆'], ['clues', '线索板'], ['logs', '掷骰记录'], ['settings', '⚙ 模型与设定']].map(function (t) {
        return '<button type="button" class="' + (tab === t[0] ? 'on' : '') + '" data-dr-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>';

    if (tab === 'sheet') {
      if (STATE.pcBio) hd += '<div class="trpg-card">' + 安(STATE.pcBio) + '</div>';
      var sheetWealth = (PACK.规则 && PACK.规则.currency && PACK.规则.currency.name && st.money != null)
        ? (安(PACK.规则.currency.name) + ' ' + 整数(st.money, 0) + 安(PACK.规则.currency.unit || ''))
        : 安(typeof K.财富档位名 === 'function' ? K.财富档位名(st.wealth) : '手头拮据');
      hd += '<div class="trpg-card"><b>资财状况</b>：' + sheetWealth + '</div>';
      hd += '<div class="trpg-grid">';
      (PACK.属性 || []).forEach(function (a) {
        hd += '<div class="trpg-kv"><b>' + 安(a.name) + '</b>' + 安(st.attrs ? st.attrs[a.id] : a.init) + '</div>';
      });
      hd += '</div><div class="trpg-grid">';
      (PACK.技能 || []).forEach(function (s) {
        hd += '<div class="trpg-kv"><b>' + 安(s.name) + '</b>' + 安(st.skills ? st.skills[s.id] : s.base) + '</div>';
      });
      (st.dyn_skills || []).forEach(function (ds) {
        hd += '<div class="trpg-kv"><b>✨ ' + 安(ds.name) + '</b>' + 安(st.skills && st.skills[ds.id] != null ? st.skills[ds.id] : ds.base) + '</div>';
      });
      hd += '</div>';
      var absList = (typeof K.可用特技列表 === 'function') ? K.可用特技列表(st, PACK) : [];
      if (absList.length) {
        hd += '<div class="trpg-card"><b>已掌握特技</b><br>' + absList.map(function (ab) {
          return '• ✨ ' + 安(ab.name) + (ab.desc ? ('：' + 安(ab.desc)) : '');
        }).join('<br>') + '</div>';
      }
    } else if (tab === 'res') {
      hd += '<div class="trpg-grid">';
      (PACK.资源 || []).forEach(function (r) {
        var o = st.resources && st.resources[r.id];
        var txt = !o ? '—' : (r.type === 'usage_die' ? o.die : (o.cur + ' / ' + o.max));
        hd += '<div class="trpg-kv"><b>' + 安(r.name) + '</b>' + 安(txt) + '</div>';
      });
      hd += '</div><div class="trpg-card"><b>生效状态、血脉与遗物特性</b><br>';
      var tags = st.tags || [];
      var tagLines = [];
      tags.forEach(function (t) {
        var id = typeof t === 'string' ? t : t.id;
        var remStr = (typeof t === 'object' && t.rem > 0) ? ('（剩' + t.rem + '轮）') : '';
        var def = (PACK.标签 || []).filter(function (x) { return x && x.id === id; })[0];
        tagLines.push('• ' + 安((def && def.name) || id) + 安(remStr) + '：' + 安((def && def.aura_text) || ''));
      });
      (st.dyn_tags || []).forEach(function (dt) {
        var dLore = STATE.dynLore['血脉觉醒：' + dt.name] || STATE.dynLore['领悟天赋：' + dt.name] || dt.aura || '';
        tagLines.push('• 🧬 ' + 安(dt.name) + (dLore ? ('：' + 安(dLore)) : ''));
      });
      ((PACK.道具 || [])).forEach(function (it) {
        var cur = st.items && st.items[it.id];
        if (it.passive_tag && cur && (cur.mode === 'infinite' || cur.charges > 0)) {
          var pDef = (PACK.标签 || []).filter(function (x) { return x && x.id === it.passive_tag; })[0];
          if (pDef) tagLines.push('• 📿 [' + 安(it.name) + '] ' + 安(pDef.name) + '：' + 安(pDef.aura_text || ''));
        }
      });
      hd += tagLines.length ? tagLines.join('<br>') : '暂无异常状态。';
      hd += '</div>';
    } else if (tab === 'party') {
      var partyIds = st.party || [];
      if (partyIds.length) {
        hd += '<div class="trpg-card"><b>🤝 当前同行队友（上限 3 人）</b>';
        partyIds.forEach(function (pid) {
          var npc = (PACK.人物 || []).filter(function (n) { return n && (n.id === pid || n.name === pid); })[0];
          var afVal = (st.affinity && st.affinity[pid] != null) ? st.affinity[pid] : 45;
          var afTier = typeof K.好感档位名 === 'function' ? K.好感档位名(afVal) : '同行';
          var nDesc = (npc && (npc.public_appearance || npc.known_gossip)) || STATE.dynLore['结伴同行：' + pid] || '';
          hd += '<div class="trpg-row" style="justify-content:space-between;margin-top:8px;padding-top:6px;border-top:1px dashed var(--line)">' +
            '<div><b>' + 安((npc && npc.name) || pid) + '</b>' + (npc && npc.role ? (' · ' + 安(npc.role)) : '') +
            ' <span class="trpg-pill">' + 安(afTier) + '</span>' +
            (nDesc ? ('<div class="trpg-note">' + 安(nDesc) + '</div>') : '') + '</div>' +
            '<button type="button" class="trpg-btn-mini" data-trpg-leave-party="' + 安(pid) + '">暂别</button></div>';
        });
        hd += '</div>';
      } else {
        hd += '<div class="trpg-card"><b>🤝 同行队友</b><div class="trpg-note" style="margin-top:4px">当前独自前行。在剧情中与值得信赖之人深度互动或救险结缘后，对方可加入同行。</div></div>';
      }
      var otherRels = Object.keys(st.affinity || {}).filter(function (nid) { return partyIds.indexOf(nid) < 0; });
      if (otherRels.length) {
        hd += '<div class="trpg-card"><b>📜 在场人物印象与关系</b><br>' + otherRels.map(function (nid) {
          var npc2 = (PACK.人物 || []).filter(function (n) { return n && (n.id === nid || n.name === nid); })[0];
          var tier2 = typeof K.好感档位名 === 'function' ? K.好感档位名(st.affinity[nid]) : '';
          return '• ' + 安((npc2 && npc2.name) || nid) + '：<b>' + 安(tier2) + '</b>';
        }).join('<br>') + '</div>';
      }
      var dqList = st.dyn_quests || [];
      if (dqList.length) {
        hd += '<div class="trpg-card"><b>📌 临时委托与目标</b><br>' + dqList.map(function (q) {
          return (q.done ? '✓ [已成] ' : '• ') + 安(q.name);
        }).join('<br>') + '</div>';
      }
      var dynAll = [];
      (st.dyn_tags || []).forEach(function (x) { dynAll.push('🧬 ' + x.name + (x.aura ? ('（' + x.aura + '）') : '')); });
      (st.dyn_abilities || []).forEach(function (x) { dynAll.push('✨ ' + x.name); });
      (st.dyn_items || []).forEach(function (x) { dynAll.push('📦 ' + x.name); });
      if (dynAll.length) {
        hd += '<div class="trpg-card"><b>🌟 剧情奇遇所得</b><br>' + dynAll.map(安).join('<br>') + '</div>';
      }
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
        '</select>' +
        '<div class="trpg-row" style="margin-top:8px">' +
        '<button type="button" class="trpg-btn-mini' + (PREFS.stageBg !== false ? ' on' : '') + '" data-pref-stage-bg="1">' + (PREFS.stageBg !== false ? '🖼 场景底图：开' : '🖼 场景底图：关') + '</button>' +
        '<button type="button" class="trpg-btn-mini' + (PREFS.bgmEnabled ? ' on' : '') + '" data-pref-bgm="1">' + (PREFS.bgmEnabled ? '🔊 纯器乐BGM：开' : '🔇 纯器乐BGM：关') + '</button>' +
        '</div>' +
        '<label class="trpg-setting-lbl">BGM 音量（' + Math.round((PREFS.bgmVol != null ? PREFS.bgmVol : 0.45) * 100) + '%）<input type="range" id="trpg-pref-bgm-vol" min="0" max="100" step="5" value="' + Math.round((PREFS.bgmVol != null ? PREFS.bgmVol : 0.45) * 100) + '"></label>' +
        '</div>';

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
      } else if (tgt.id === 'trpg-pref-bgm-vol') {
        PREFS.bgmVol = Math.max(0, Math.min(1, Number(tgt.value || 45) / 100));
        写本地偏好();
        同步舞台背景与声效();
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
    if (t.closest('[data-trpg-end-stay]')) {
      STATE.endingDismissed = true;
      渲染弹窗(true);
      渲染UI();
      return;
    }
    if (t.closest('[data-trpg-end-restart]')) {
      STATE.endingDismissed = false;
      STATE.creationOpen = true;
      STATE.creationSkills = [];
      STATE.creationTrait = '';
      STATE.lastModalSig = '';
      刷新开场列表().then(function () { 渲染弹窗(true); });
      渲染弹窗(true);
      return;
    }
    var lp = t.closest('[data-trpg-leave-party]');
    if (lp && STATE.ckpt && STATE.ckpt.state) {
      var lpid = lp.getAttribute('data-trpg-leave-party');
      await 持锁(async function () {
        var copy = 深(STATE.ckpt);
        copy.state.party = (copy.state.party || []).filter(function (x) { return x !== lpid; });
        await 写入检查点与契约(copy, {});
      });
      渲染弹窗(true);
      return;
    }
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
    if (t.closest('[data-pref-stage-bg]')) {
      PREFS.stageBg = PREFS.stageBg === false;
      写本地偏好();
      同步舞台背景与声效();
      渲染弹窗(true);
      return;
    }
    if (t.closest('[data-pref-bgm]')) {
      PREFS.bgmEnabled = !PREFS.bgmEnabled;
      写本地偏好();
      同步舞台背景与声效();
      渲染顶栏HUD();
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
    var csk = t.closest('[data-cr-skill]');
    if (csk) {
      var sid = csk.getAttribute('data-cr-skill');
      var idxSk = STATE.creationSkills.indexOf(sid);
      if (idxSk >= 0) STATE.creationSkills.splice(idxSk, 1);
      else if (STATE.creationSkills.length < 2) STATE.creationSkills.push(sid);
      else { STATE.creationSkills.shift(); STATE.creationSkills.push(sid); }
      渲染弹窗(true);
      return;
    }
    var ctg = t.closest('[data-cr-trait]');
    if (ctg) {
      var tid = ctg.getAttribute('data-cr-trait');
      if (!自建可选特质().some(function (tag) { return tag.id === tid; })) return;
      STATE.creationTrait = STATE.creationTrait === tid ? '' : tid;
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
      var fullBio = 文(STATE.creationBio) || (isCustom ? '' : (preset && preset.bio) || '');
      var initSt = 建角初始状态(preset, STATE.creationName || (isCustom ? '新旅人' : ''), attrsOverride, isCustom, {
        skills: STATE.creationSkills,
        trait: STATE.creationTrait,
        openId: STATE.selectedOpenId || STATE.openId
      });

      if (STATE.selectedOpenId && STATE.selectedOpenId !== STATE.openId && api && api.openings && typeof api.openings.select === 'function') {
        try { await api.openings.select(STATE.selectedOpenId); STATE.openId = STATE.selectedOpenId; } catch (e) {}
      }

      var aid0 = (STATE.latestMessages[0] && STATE.latestMessages[0].id) || 'opening-0';
      var newCkpt = { v: 3, state: initSt, baseAid: aid0, evtAid: aid0, openId: STATE.openId || '', stagedDelta: null };
      STATE.creationOpen = false;
      STATE.endingDismissed = false;
      STATE.armedAbility = null;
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
          } else if (e && e.target && e.target.id === 'trpg-enc-skill-sel') {
            STATE.encSkillOverride = e.target.value || '';
            渲染UI();
          } else if (e && e.target && e.target.id === 'trpg-enc-ally-sel') {
            STATE.encAllyId = e.target.value || '';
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
      if (!destSc || !K.有可通行出口(PACK, st, destSc.id)) {
        STATE.statusTip = '当前出口尚未打通或无法通行';
        渲染UI();
        return false;
      }
      STATE.lastSceneId = st.scene || '';
      var mvOut = K.执行效果(st, PACK, [{ op: 'move_scene', target: destSc.id }], {});
      var movement = '动身前往「' + destSc.name + '」';
      提交并发送AI(mvOut.nextState, null, mvOut.contractHints, txt || movement, null, { actionLabel: movement });
      return true;
    }
    if (act.type === 'hotzone') {
      var sc = 当前场景对象();
      var hz = sc && (sc.hotzones || []).filter(function (x) { return x && x.id === act.id; })[0];
      if (!hz || st.ext_scene || !K.热点可用(hz, st)) { 渲染UI(); return false; }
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
    if (act.type === 'ability_direct') {
      var abs = (typeof K.可用特技列表 === 'function') ? K.可用特技列表(st, PACK) : [];
      var ab = abs.filter(function (a) { return a && a.id === act.id; })[0];
      if (!ab || !ab.can_afford) { 渲染UI(); return false; }
      var wSt = 深(st);
      if (ab.cost_res && 整数(ab.cost_val, 0) > 0) {
        wSt = K.执行效果(wSt, PACK, [{ op: 'mod_resource', target: ab.cost_res, delta: -Math.abs(整数(ab.cost_val, 1)) }], { isFollowup: true, isAbilityCost: true }).nextState;
      }
      if (ab.once_encounter) {
        if (!wSt.flags) wSt.flags = {};
        wSt.flags['ab_used_' + ab.id] = true;
      }
      var abOut = K.执行效果(wSt, PACK, ab.effects || [], { skillId: ab.skill || '' });
      abOut.contractHints.unshift('施放特技「' + ab.name + '」');
      提交并发送AI(abOut.nextState, { degree: 'success', degreeLabel: '施展特技', complications: [] }, abOut.contractHints, txt || ('施展「' + ab.name + '」'));
      return true;
    }
    if (act.type === 'buy' && typeof K.执行交易 === 'function') {
      var trOut = K.执行交易(st, PACK, act.shopId, act.goodId, act.mode || 'buy');
      if (!trOut.ok) {
        STATE.statusTip = trOut.reason || '交易未能成行';
        渲染UI();
        return false;
      }
      var actVerb = txt || trOut.receipt;
      提交并发送AI(trOut.state, { degree: 'success', degreeLabel: '银货两讫', complications: [] }, [trOut.contractHint], actVerb);
      return true;
    }
    渲染UI();
    return false;
  }

  function 处理槽点击(target) {
    if (!target || !target.closest) return false;
    if (STATE.importingSave) return true;
    if (STATE.ckpt && STATE.ckpt.stagedDelta && !target.closest('[data-trpg-retry]') && !target.closest('[data-trpg-undo-staged]')) return false;
    var el;
    if (target.closest('[data-trpg-open-create]')) {
      STATE.creationOpen = true;
      刷新开场列表().then(function () { 渲染弹窗(true); });
      渲染弹窗(true);
      return true;
    }
    if (target.closest('[data-trpg-reopen-ending]')) {
      STATE.endingDismissed = false;
      渲染弹窗(true);
      return true;
    }
    if (是否忙()) return true;

    if (target.closest('[data-trpg-cancel-arm]')) {
      STATE.armedAbility = null;
      渲染UI();
      return true;
    }

    if ((el = target.closest('[data-trpg-rec-accept]'))) {
      var riA = Number(el.getAttribute('data-trpg-rec-accept'));
      var recA = STATE.pendingReceipts[riA];
      if (recA && STATE.ckpt) {
        if (!STATE.declinedReceipts[STATE.ckpt.baseAid || '']) STATE.declinedReceipts[STATE.ckpt.baseAid || ''] = {};
        STATE.declinedReceipts[STATE.ckpt.baseAid || ''][recA.label] = true;
      }
      STATE.pendingReceipts.splice(riA, 1);
      渲染UI();
      return true;
    }
    if ((el = target.closest('[data-trpg-rec-decline]'))) {
      var riD = Number(el.getAttribute('data-trpg-rec-decline'));
      var recD = STATE.pendingReceipts[riD];
      STATE.pendingReceipts.splice(riD, 1);
      if (recD && recD.undo && STATE.ckpt && STATE.ckpt.state && typeof K.撤销事件回执 === 'function') {
        var curAidD = STATE.ckpt.baseAid || '';
        if (!STATE.declinedReceipts[curAidD]) STATE.declinedReceipts[curAidD] = {};
        STATE.declinedReceipts[curAidD][recD.label] = true;
        持锁(async function () {
          var copy = 深(STATE.ckpt);
          copy.state = K.撤销事件回执(copy.state, recD.undo);
          copy.evtAid = copy.baseAid;
          await 写入检查点与契约(copy, {});
          STATE.statusTip = '已婉拒「' + recD.label + '」，状态已还原';
          渲染UI();
        });
      } else {
        渲染UI();
      }
      return true;
    }

    if (target.closest('[data-trpg-trial-dismiss]') && STATE.ckpt && STATE.ckpt.state) {
      持锁(async function () {
        var copy = 深(STATE.ckpt);
        delete copy.state.pending_trial;
        await 写入检查点与契约(copy, {});
        STATE.statusTip = '已放弃此次领悟考验';
        渲染UI();
      });
      return true;
    }
    if (target.closest('[data-trpg-trial-roll]') && STATE.ckpt && STATE.ckpt.state && STATE.ckpt.state.pending_trial) {
      var trSt = STATE.ckpt.state;
      var tr = trSt.pending_trial;
      var trLockKey = ((STATE.ckpt && STATE.ckpt.baseAid) || 'open') + '::trial:' + (tr.label || tr.skill);
      var trCached = STATE.locks[trLockKey];
      var trBuilt = K.构造检定(trSt, PACK, tr.skill, { difficulty: tr.diff || 'hard' }, {});
      var trRes;
      if (trCached && trCached.res) {
        trRes = 深(trCached.res);
      } else {
        var trRoll = K.掷骰(trBuilt.spec, trBuilt.opts);
        trRes = K.判定(trRoll, trBuilt.targetSpec, PACK.规则, PACK.规则.degree_labels);
        记骰录与锁(trLockKey, trRes, {
          ts: Date.now(),
          action: '奇遇考验 · ' + tr.label,
          skill: trBuilt.skillName,
          degree: trRes.degreeLabel,
          blind: false,
          rolls: trRoll.rolls || [],
          total: trRes.total,
          target: trRes.effectiveTarget != null ? trRes.effectiveTarget : trRes.target
        });
      }
      var passed = trRes.degree === 'crit_success' || trRes.degree === 'success' || trRes.degree === 'partial';
      var trOut = K.兑现试炼(trSt, PACK, passed);
      持锁(async function () {
        var copy = 深(STATE.ckpt);
        copy.state = trOut.nextState;
        await 写入检查点与契约(copy, {});
        if (passed && trOut.receipt) {
          STATE.dynLore[trOut.receipt.label] = trOut.receipt.desc || '';
          写IDB({ dynLore: STATE.dynLore });
          STATE.statusTip = '🎲 试炼成事（' + trRes.degreeLabel + '）：已正式获得「' + trOut.receipt.label + '」';
        } else {
          STATE.statusTip = '🎲 试炼未成（' + trRes.degreeLabel + '），机缘暂且消散';
        }
        渲染UI();
      });
      return true;
    }

    if (target.closest('[data-trpg-exit-ext]') && STATE.ckpt && STATE.ckpt.state && STATE.ckpt.state.ext_scene) {
      var stEx = 深(STATE.ckpt.state);
      delete stEx.ext_scene;
      提交并发送AI(stEx, null, ['已结束临时离图探索，返回原先主场景'], '返回原先主场景');
      return true;
    }

    if (target.closest('[data-trpg-rest]') && STATE.ckpt && STATE.ckpt.state && typeof K.执行休整 === 'function') {
      var rOut = K.执行休整(STATE.ckpt.state, PACK);
      if (!rOut.ok) {
        STATE.statusTip = rOut.reason;
        渲染UI();
        return true;
      }
      提交并发送AI(rOut.nextState, { degree: 'success', degreeLabel: '休整喘息', complications: [] }, rOut.hints, '就地稍作休整并整理线索头绪');
      return true;
    }

    if (target.closest('[data-trpg-enc-ally]')) {
      STATE.encAllyAssist = !STATE.encAllyAssist;
      渲染UI();
      return true;
    }

    if ((el = target.closest('[data-trpg-ability]')) && STATE.ckpt && STATE.ckpt.state) {
      var abid = el.getAttribute('data-trpg-ability');
      var absList = (typeof K.可用特技列表 === 'function') ? K.可用特技列表(STATE.ckpt.state, PACK) : [];
      var abItem = absList.filter(function (a) { return a && a.id === abid; })[0];
      if (!abItem || !abItem.can_afford) return true;
      if (abItem.kind === 'boost') {
        STATE.armedAbility = (STATE.armedAbility && STATE.armedAbility.id === abItem.id) ? null : abItem;
        STATE.statusTip = STATE.armedAbility ? ('已蓄势「' + abItem.name + '」，下一次检定将自动加持') : '';
        渲染UI();
        return true;
      }
      if (abItem.kind === 'combat' && STATE.ckpt.state.phase === 'encounter' && STATE.ckpt.state.encounter) {
        var cSt = STATE.ckpt.state;
        var encTh2 = (PACK.威胁 || []).filter(function (x) { return x && x.id === cSt.encounter.threat_id; })[0];
        var abSk = abItem.skill || STATE.encSkillOverride || (encTh2 && encTh2.resist_skill) || '';
        var cbHz = {
          id: 'enc_ab_' + abItem.id,
          label: abItem.name,
          skill: abSk,
          difficulty: 'regular',
          dc: 11,
          threat_id: encTh2 && encTh2.id,
          _isEncounterAction: true,
          outcomes: {}
        };
        if (abItem.effects && abItem.effects.length && !abSk) {
          var directW = 深(cSt);
          if (abItem.cost_res && abItem.cost_val > 0) {
            directW = K.执行效果(directW, PACK, [{ op: 'mod_resource', target: abItem.cost_res, delta: -Math.abs(abItem.cost_val) }], { isFollowup: true, isAbilityCost: true }).nextState;
          }
          if (abItem.once_encounter) { directW.flags = directW.flags || {}; directW.flags['ab_used_' + abItem.id] = true; }
          var dOut = K.执行效果(directW, PACK, abItem.effects, { skillId: abSk });
          提交并发送AI(dOut.nextState, { degree: 'success', degreeLabel: '特技命中', complications: [] }, ['施展战技「' + abItem.name + '」'].concat(dOut.contractHints), '施展「' + abItem.name + '」迎击强敌');
          return true;
        }
        执行并准备提交('施展「' + abItem.name + '」迎击「' + ((encTh2 && encTh2.name) || '强敌') + '」', cbHz, abSk, { usedBoostAb: abItem });
        return true;
      }
      if (STATE.pendingAction && STATE.pendingAction.type === 'ability_direct' && STATE.pendingAction.id === abItem.id) {
        STATE.pendingAction = null;
      } else {
        STATE.pendingAction = { type: 'ability_direct', id: abItem.id, label: abItem.name, desc: abItem.desc };
      }
      STATE.statusTip = '';
      刷新输入框占位();
      渲染UI();
      return true;
    }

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
      var selEncEl = (typeof document !== 'undefined') ? document.getElementById('trpg-enc-skill-sel') : null;
      var encSkill = (selEncEl && selEncEl.value) || STATE.encSkillOverride || (encTh && encTh.resist_skill) || (PACK.技能 && PACK.技能[0] && PACK.技能[0].id) || '';
      var encHz = { id: 'enc_act_' + (encTh ? encTh.id : 'th'), label: '迎击强敌', skill: encSkill, difficulty: 'regular', dc: 12, threat_id: encTh && encTh.id, _isEncounterAction: true, outcomes: {} };
      执行并准备提交('迎击周旋「' + (STATE.ckpt.state.encounter.custom_name || (encTh && encTh.name) || '强敌') + '」', encHz, encSkill);
      return true;
    }
    if (target.closest('[data-trpg-enc-escape]') && STATE.ckpt && STATE.ckpt.state && STATE.ckpt.state.encounter) {
      var escTh = (PACK.威胁 || []).filter(function (x) { return x && x.id === STATE.ckpt.state.encounter.threat_id; })[0];
      var selEscEl = (typeof document !== 'undefined') ? document.getElementById('trpg-enc-skill-sel') : null;
      var escSkill = (selEscEl && selEscEl.value) || STATE.encSkillOverride || (escTh && escTh.resist_skill) || (PACK.技能 && PACK.技能[0] && PACK.技能[0].id) || '';
      var escHz = { id: 'enc_esc_' + (escTh ? escTh.id : 'th'), label: '伺机脱身', skill: escSkill, difficulty: 'regular', dc: 12, threat_id: escTh && escTh.id, _isEncounterAction: true, _isEscape: true, outcomes: {} };
      执行并准备提交('寻找破绽伺机脱离「' + (STATE.ckpt.state.encounter.custom_name || (escTh && escTh.name) || '强敌') + '」', escHz, escSkill);
      return true;
    }
    if ((el = target.closest('[data-trpg-zone]')) && STATE.ckpt && STATE.ckpt.state && STATE.ckpt.state.encounter) {
      var zStep = el.getAttribute('data-trpg-zone');
      var zTh = (PACK.威胁 || []).filter(function (x) { return x && x.id === STATE.ckpt.state.encounter.threat_id; })[0];
      var zSkill = STATE.encSkillOverride || (zTh && zTh.resist_skill) || (PACK.技能 && PACK.技能[0] && PACK.技能[0].id) || '';
      var zHz = { id: 'enc_zone_' + zStep, label: zStep === 'closer' ? '迫近身位' : '拉开距离', skill: zSkill, difficulty: 'regular', dc: 10, threat_id: zTh && zTh.id, _isEncounterAction: true, _isZoneStep: zStep, outcomes: {} };
      执行并准备提交(zStep === 'closer' ? '趁隙压步迫近对方身位' : '敏锐撤步拉开双方距离', zHz, zSkill);
      return true;
    }
    if ((el = target.closest('[data-trpg-buy-shop]')) && STATE.ckpt && STATE.ckpt.state) {
      var bsId = el.getAttribute('data-trpg-buy-shop');
      var bgId = el.getAttribute('data-trpg-buy-good');
      var bShop = (PACK.商店 || []).filter(function (s) { return s && s.id === bsId; })[0];
      var bGood = bShop && (bShop.goods || []).filter(function (g) { return g && (g.id === bgId || g.item_id === bgId); })[0];
      if (bGood) {
        var bIt = (PACK.道具 || []).filter(function (x) { return x && x.id === (bGood.item_id || bgId); })[0];
        if (STATE.pendingAction && STATE.pendingAction.type === 'buy' && STATE.pendingAction.mode === 'buy' && STATE.pendingAction.shopId === bsId && STATE.pendingAction.goodId === bgId) {
          STATE.pendingAction = null;
        } else {
          STATE.pendingAction = { type: 'buy', mode: 'buy', shopId: bsId, goodId: bgId, label: '购入「' + (bGood.name || (bIt && bIt.name) || bgId) + '」' };
        }
        STATE.statusTip = '';
        刷新输入框占位();
        渲染UI();
      }
      return true;
    }
    if ((el = target.closest('[data-trpg-sell-shop]')) && STATE.ckpt && STATE.ckpt.state) {
      var ssId = el.getAttribute('data-trpg-sell-shop');
      var siId = el.getAttribute('data-trpg-sell-item');
      var sItem = (PACK.道具 || []).filter(function (x) { return x && x.id === siId; })[0];
      if (sItem) {
        if (STATE.pendingAction && STATE.pendingAction.type === 'buy' && STATE.pendingAction.mode === 'sell' && STATE.pendingAction.shopId === ssId && STATE.pendingAction.goodId === siId) {
          STATE.pendingAction = null;
        } else {
          STATE.pendingAction = { type: 'buy', mode: 'sell', shopId: ssId, goodId: siId, label: '出让「' + (sItem.name || siId) + '」' };
        }
        STATE.statusTip = '';
        刷新输入框占位();
        渲染UI();
      }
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
      if (iv) 应用判定并处理队列(iv.state, iv.resolution, iv.actionText, iv.skillId, iv.hotzone, iv.extraHints, iv.usedBoostAb);
      return true;
    }
    if ((el = target.closest('[data-trpg-iv]'))) {
      var op = el.getAttribute('data-trpg-iv');
      var iv2 = STATE.pendingIntervention;
      if (iv2) {
        // 干涉骰单独锁定。撤销待发时原骰仍在，重用干涉骰仍须缴费。
        var interventionKey = iv2.lockKey + '::iv:' + op;
        var savedIntervention = STATE.locks[interventionKey];
        var r = K.执行干涉(iv2.state, PACK, iv2.resolution, op, Object.assign({
          rollSpec: iv2.built.spec,
          difficulty: iv2.built.targetSpec && iv2.built.targetSpec.difficulty,
          oppTotal: iv2.built.targetSpec && iv2.built.targetSpec.oppTotal,
          cachedRoll: savedIntervention && savedIntervention.res && savedIntervention.res.roll
        }, iv2.built.opts || {}));
        if (r.ok) {
          if (!savedIntervention) 记骰录与锁(interventionKey, r.resolution, {
            ts: Date.now(),
            action: iv2.actionText + '（干涉）',
            skill: iv2.built.skillName,
            degree: r.resolution.degreeLabel,
            blind: r.resolution.blind,
            rolls: r.resolution.blind ? [] : ((r.resolution.roll && r.resolution.roll.rolls) || []),
            total: r.resolution.blind ? null : r.resolution.total,
            target: r.resolution.blind ? null : (r.resolution.effectiveTarget != null ? r.resolution.effectiveTarget : r.resolution.target)
          });
          应用判定并处理队列(r.state, r.resolution, iv2.actionText, iv2.skillId, iv2.hotzone, iv2.extraHints, iv2.usedBoostAb);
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
      var decision = 准备守密人检定(STATE.ckpt.state, chk, chosenSkill);
      var chkBuilt = decision.built;
      if (decision.zone) {
        执行并准备提交('继续行动：' + decision.zone.label, decision.zone, chkBuilt.skillId);
        return true;
      }
      执行并准备提交(
        chk.reason || ('应对「' + chkBuilt.skillName + '」'),
        { id: 'chk_' + chkBuilt.skillId, skill: chkBuilt.skillId, difficulty: chkBuilt.targetSpec.difficulty, dc: chkBuilt.targetSpec.target, label: chk.reason, _risk: chk.risk || '', outcomes: {} },
        chkBuilt.skillId,
        chk.target ? { extraHints: ['此为通用应对，当前未确认任何可执行的登记目标，只演行动本身和可见后果。'] } : {}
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
  function 已完成消息锚点(msgs) {
    var lastAi = null;
    var playerText = '';
    for (var i = msgs.length - 1; i >= 0; i--) {
      var m = msgs[i];
      if (m && /assistant|ai|bot|model/i.test(m.角 || m.角色) && (!m.状态 || m.状态 === 'complete')) {
        lastAi = m;
        break;
      }
    }
    if (lastAi) {
      for (var j = i - 1; j >= 0; j--) {
        var before = msgs[j];
        var role = before && (before.角 || before.角色);
        if (/assistant|ai|bot|model/i.test(role)) break;
        if (/^(?:user|player|me)$/i.test(role)) { playerText = before.文; break; }
      }
    }
    var first = msgs[0];
    var anchor = lastAi || (first && !/user|player|me/i.test(first.角 || first.角色) ? first : null);
    return { lastAi: lastAi, playerText: playerText, anchor: anchor, aid: (anchor && anchor.id) || 'opening-0' };
  }

  function 清理待定操作() {
    STATE.pendingPrecheck = null;
    STATE.pendingIntervention = null;
    STATE.pendingFollowups = null;
    STATE.pendingAction = null;
    STATE.armedAbility = null;
    STATE.pendingReceipts = [];
    STATE.declinedReceipts = {};
    STATE.endingDismissed = false;
    STATE.encSkillOverride = '';
    STATE.encAllyAssist = false;
    STATE.encAllyId = '';
    STATE.lastSceneId = '';
    STATE.dismissedChkKey = '';
    STATE.chkSkillOverride = '';
    STATE.statusTip = '';
    STATE.selectedSkillId = '';
  }

  async function 导入存档(hostApi, convId, variables, readMessages, writeSave) {
    if (是否忙()) return { 好: false, 原因: '当前动作或读档正在进行，请稍后重试' };
    var ckpt = K.解码检查点(variables._trpg_ckpt, SALT, PACK);
    if (!ckpt || !ckpt.state) return { 好: false, 原因: '存档缺少可读取的跑团检查点' };
    STATE.importingSave = true;
    saveRevision++;
    try {
      return await 持锁(async function () {
        var ctx = await hostApi.context.current();
        if (!convId || !ctx || ctx.conversationId !== convId) return { 好: false, 原因: '当前会话已切换' };
        if (hostApi.chat && typeof hostApi.chat.getGenerationState === 'function') {
          var gen = await hostApi.chat.getGenerationState();
          if (gen && gen.active) return { 好: false, 原因: '请等待守密人完成本轮回复再读档' };
        }
        var messages = (await readMessages()).filter(function (m) {
          return !/assistant|ai|bot|model/i.test(m.角色) || m.状态 === 'complete';
        });
        var anchor = 已完成消息锚点(messages);
        var openId = ctx.selectedOpeningId || ctx.openingMessageId || '';
        if (hostApi.openings && typeof hostApi.openings.current === 'function') {
          var opening = await hostApi.openings.current();
          if (opening && opening.id) openId = opening.id;
        }
        ckpt.baseAid = anchor.aid;
        ckpt.evtAid = anchor.aid;
        ckpt.openId = openId;
        if (ckpt.stagedDelta) ckpt.stagedDelta.parentAid = anchor.aid;
        variables._trpg_ckpt = K.编码检查点(ckpt, SALT, PACK);
        var result = await writeSave();
        if (!result.好 || STATE.convId !== convId) return result;

        清理待定操作();
        STATE.ckpt = ckpt;
        STATE.openId = openId;
        STATE.creationOpen = false;
        STATE.pcBio = 文(variables.玩家角色说明);
        STATE.latestChk = anchor.lastAi ? K.解析AI协议(anchor.lastAi.文).chk : null;
        if (STATE.latestChk) STATE.dismissedChkKey = anchor.aid + '::' + JSON.stringify(STATE.latestChk);
        if (ckpt.stagedDelta && ckpt.stagedDelta.txId) {
          var txId = ckpt.stagedDelta.txId;
          var saved = STATE.txContracts[txId];
          var contract = {};
          K.TRPG_VARS.forEach(function (key) { if (key !== '_trpg_ckpt') contract[key] = 文(variables[key]); });
          await 记待发契约(txId, contract, saved && saved.actionText);
        }
        return result;
      }, convId);
    } catch (e) {
      return { 好: false, 原因: '跑团读档失败：' + ((e && e.message) || e) };
    } finally {
      STATE.importingSave = false;
      渲染UI();
    }
  }

  async function 同步(msgs, hostApi, sendFn, refreshFn) {
    if (STATE.importingSave) return;
    var revision = saveRevision;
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
    if (revision !== saveRevision) return;
    if (!curOpen && STATE.latestMessages[0] && STATE.latestMessages[0].selectedOpeningId) {
      curOpen = STATE.latestMessages[0].selectedOpeningId;
    }

    if (curConv && curConv !== STATE.convId) {
      STATE.convId = curConv;
      var saved = await 读IDB();
      if (revision !== saveRevision) return;
      STATE.locks = saved.locks || {};
      STATE.rollLogs = saved.logs || [];
      STATE.txContracts = saved.txContracts || {};
      STATE.dynLore = saved.dynLore || {};
      STATE.pcBio = saved.pcBio || '';
      STATE.ckpt = null;
      清理待定操作();
      STATE.lastHudSig = '';
      STATE.lastSkillSig = '';
      STATE.lastModalSig = '';
    }
    STATE.openId = curOpen;

    var anchorInfo = 已完成消息锚点(STATE.latestMessages);
    var lastAi = anchorInfo.lastAi;
    var anchorMsg = anchorInfo.anchor;
    var curAid = anchorInfo.aid;
    var nextChk = lastAi ? K.解析AI协议(lastAi.文).chk : null;
    if (JSON.stringify(nextChk) !== JSON.stringify(STATE.latestChk)) STATE.chkSkillOverride = '';
    STATE.latestChk = nextChk;

    var isOpeningOnly = STATE.latestMessages.length <= 1 && (!STATE.latestMessages[0] || !/user|player|me/i.test(STATE.latestMessages[0].角));

    await 持锁(async function () {
      if (revision !== saveRevision) return;
      var hostVars = {};
      try {
        if (api && api.variables && typeof api.variables.getState === 'function') {
          hostVars = (await api.variables.getState()) || {};
        }
      } catch (e) {}
      var msgCkptStr = anchorMsg && anchorMsg.快照 && anchorMsg.快照._trpg_ckpt;
      var hostCkptStr = hostVars._trpg_ckpt;
      var hostCkpt = K.解码检查点(hostCkptStr, SALT, PACK);
      var msgCkpt = K.解码检查点(msgCkptStr, SALT, PACK);
      var fold = K.折叠状态({
        curAid: curAid,
        curOpenId: curOpen,
        isOpeningOnly: isOpeningOnly,
        liveCkpt: hostCkpt || STATE.ckpt,
        msgCkpt: msgCkpt,
        msgText: lastAi ? lastAi.文 : '',
        playerText: anchorInfo.playerText,
        pack: PACK
      });
      if (fold.openingReset) {
        STATE.locks = {};
        STATE.rollLogs = [];
        STATE.txContracts = {};
        STATE.dynLore = {};
        STATE.pendingReceipts = [];
        STATE.declinedReceipts = {};
        STATE.endingDismissed = false;
        await 写IDB({ locks: {}, logs: [], txContracts: {}, dynLore: {} });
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
        if (Array.isArray(fold.receipts) && fold.receipts.length) {
          var decMap = STATE.declinedReceipts[curAid] || {};
          var loreChanged = false;
          fold.receipts.forEach(function (rec) {
            if (!rec || decMap[rec.label]) return;
            if (rec.desc) { STATE.dynLore[rec.label] = rec.desc; loreChanged = true; }
            if (!STATE.pendingReceipts.some(function (x) { return x && x.label === rec.label; })) {
              STATE.pendingReceipts.push(rec);
            }
          });
          if (loreChanged) await 写IDB({ dynLore: STATE.dynLore });
        }
        if (!fold.ckpt.stagedDelta && STATE.statusTip && /请稍候|超时|尚未送达|发送未完成/.test(STATE.statusTip)) {
          STATE.statusTip = '';
        }
        if (changed && api && api.variables && typeof api.variables.merge === 'function') {
          await 写入检查点与契约(fold.ckpt, {});
        }
      }
    }, curConv);
    渲染UI();
  }

  function 发(text) {
    if (是否忙()) return false;
    if (STATE.ckpt && STATE.ckpt.stagedDelta) {
      STATE.statusTip = '请先重试发送或撤销上次待发行动';
      渲染UI();
      return false;
    }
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
    var st = STATE.ckpt.state;
    var sc = 当前场景对象();
    if (!STATE.selectedSkillId) {
      var autoHit = (typeof K.自动匹配行动 === 'function') ? K.自动匹配行动(t, sc, PACK, st) : null;
      if (autoHit && autoHit.kind === 'move' && st.phase !== 'encounter') {
        STATE.lastSceneId = st.scene || '';
        var mvOutAuto = K.执行效果(st, PACK, [{ op: 'move_scene', target: autoHit.scene.id }], {});
        提交并发送AI(mvOutAuto.nextState, null, mvOutAuto.contractHints, t, null, { actionLabel: '前往「' + autoHit.scene.name + '」' });
        return true;
      }
      if (autoHit && autoHit.kind === 'hotzone') {
        执行并准备提交(t, autoHit.hotzone, autoHit.hotzone.skill);
        return true;
      }
      发送纯对话(t);
      return true;
    }
    var hitHz = st.ext_scene ? null : K.匹配目标吸附(t, sc, PACK, st);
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
    导入存档: 导入存档,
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
