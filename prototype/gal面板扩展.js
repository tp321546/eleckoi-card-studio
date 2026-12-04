/* ============================================================
   gal面板扩展.js · galgame 套装的「设置菜单 / CG 图鉴库」两块扩展面板
   ------------------------------------------------------------
   galgame套件.js 早就留好了扩展口（扩展内建面板() / 是扩展面板() /
   套用() / 接口清单()），这一份就是那两块。
   · 设置菜单：主界面之上（层级 20），遮罩 + 音量 / 文字速度 / 返回标题
   · CG 图鉴库：主界面之上（层级 10），已解锁 / 未解锁剪影，和导图节点 cg 标记双向对接
   两块都是「自定义面板」（gal-custom），参数只存在模板里；装载后写进卡的应用页 +
   一条格式词条，随套装 / 交付包一起走。
   ============================================================ */
(function () {
  'use strict';
  var C = String.fromCharCode(10);
  function 逃(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return c === '&' ? '&amp;' : (c === '<' ? '&lt;' : (c === '>' ? '&gt;' : '&quot;'));
    });
  }
  function 说(话) { try { if (typeof 说一句 === 'function') 说一句(话) } catch (e) {} }
  function 参(p) { var x = (p && p.参数) || {}; return (x && typeof x === 'object') ? x : {} }
  function 层(p) { var x = 参(p); return Number(x.层级); }
  /* 层名 → 配置层（只读展示用；唯一真源是 常量.js） */
  function 层文(名) { return (typeof 常量 !== 'undefined') ? 常量.面板层级(名) : ({ '主界面': 0, 'CG图鉴': 10, '大图': 11, '设置': 20 })[名] }
  function 主色(p) { var x = 参(p); return String(x.主色 || '#e07a2f') }
  function 背景(p) { var x = 参(p); return String(x.背景 || 'linear-gradient(180deg,#1b1626,#0d0b12)') }
  function 圆角(p) { var x = 参(p); return Math.max(0, Number(x.圆角 == null ? 12 : x.圆角)) }
  function 描边(p) { var x = 参(p); return Math.max(0, Number(x.描边 == null ? 1 : x.描边)) }
  function 字号(p) { var x = 参(p); return Math.max(10, Number(x.字号 == null ? 14 : x.字号)) }
  function 遮罩(p) { var x = 参(p); return Math.min(1, Math.max(0, Number(x.遮罩 == null ? 0.6 : x.遮罩))) }
  function 动画(p) { var x = 参(p); return Math.max(0, Number(x.动画 == null ? 220 : x.动画)) }
  function 显示(p, 键) { var x = 参(p); var d = (x.显示项 && typeof x.显示项 === 'object') ? x.显示项 : {}; return d[键] !== false }
  function 清单(p) { var x = 参(p); return Array.isArray(x.清单) ? x.清单 : [] }
  /* data-* 中放 JSON 也必须再做 HTML 属性转义：条目名里的引号、尖括号不能截断属性。 */
  function JSON属性(value, fallback) {
    try { return 逃(JSON.stringify(value == null ? fallback : value)); }
    catch (e) { return 逃(JSON.stringify(fallback)); }
  }

  /* ---------- 设置菜单：页面 ---------- */
  function 设置页(p) {
    var 色 = 逃(主色(p)), 号 = 字号(p), 题号 = Math.max(12, 号 + 2), 圆 = 圆角(p), 边 = 描边(p), 遮 = 遮罩(p), 动 = 动画(p);
    /* 内层自绘全屏遮罩的明确标记：外层宿主在自己的暗色遮罩锚点（绘制 data-遮罩 暗色处）检查内层根 [data-gset-own-mask]，有标记就跳过外层暗色，避免双层叠加。 */
    var html = '<div class="ap gset-root" id="ap-root" data-层级="' + 层(p) + '" data-遮罩="' + 遮 + '" data-gset-own-mask="1" style="background:transparent">' +
      '<div class="gset-stage">' +
      '<div class="gset-mask" style="background:rgba(0,0,0,' + 遮 + ')"></div>' +
      '<div class="gset-box" style="border:' + 边 + 'px solid ' + 色 + ';border-radius:' + 圆 + 'px;animation-duration:' + 动 + 'ms">' +
      '<div class="gset-h"><b>' + (显示(p, '标题') ? '设 置' : '') + '</b><button class="gset-x" title="关闭（焦点回到主界面）">✕</button></div>';
    if (显示(p, '音量')) html += '<div class="gset-row"><span>总音量</span><input type="range" data-gset-key="volume" min="0" max="100" value="80"><i>80</i><em class="gset-unit">%</em></div>';
    if (显示(p, '背景音乐')) html += '<div class="gset-row gset-check"><span>背景音乐</span><input type="checkbox" data-gset-key="bgm" aria-label="背景音乐" checked></div>';
    if (显示(p, '文本速度')) html += '<div class="gset-row"><span>文字速度</span><input type="range" data-gset-key="speed" min="8" max="120" step="4" value="32"><i>32</i><em class="gset-unit">字/秒</em></div>';
    html += '<div data-gset-reply-slot>' +
      '<div class="gset-row"><span>底板透明度</span><input type="range" value="0" disabled><i>0%</i></div>' +
      '<div class="gset-row"><span>每次回复字数</span><label>最少 <input aria-label="最少字数" type="number" placeholder="未设" disabled style="width:5em"></label></div>' +
      '<div class="gset-row"><span></span><label>最多 <input aria-label="最多字数" type="number" placeholder="未设" disabled style="width:5em"></label><button type="button" disabled>保存字数</button></div>' +
      '<div class="gset-row"><span>AI 代言</span><select aria-label="AI 代言" disabled><option>高强度吐槽</option><option>正常说话</option><option>少量说话</option><option selected>禁止代言</option></select></div></div>';
    html += '<div class="gset-row gset-minor"><button type="button" class="gset-session-model" aria-haspopup="dialog" title="打开会话、历史与全局模型设置">会话与模型</button></div>';
    if (显示(p, '返回标题')) html += '<div class="gset-row gset-minor"><button class="gset-back">返回标题</button></div>';
    html += '<div class="gset-note" style="color:' + 色 + '">Esc / 点遮罩 / 点 ✕ 关闭</div></div></div></div>';
    /* 作者入口的「字号」是设置菜单整体正文字号：行内容 / 数值 / 返回按钮都跟它走；
       标题保留比正文大 2px 的层级。之前只把字号写进页脚提示，行文字固定 13px，
       作者改字号看不到菜单主体变化（2026-11-21 计算字号复核）。 */
    var css = '.gset-root{position:relative;width:100%;height:100%;min-height:0;overflow:hidden;background:transparent;font-family:inherit;color:#29332e;--gset-fs:' + 号 + 'px;--gset-title:' + 题号 + 'px}' + C +
      '.gset-stage{position:absolute;inset:0;display:flex;overflow:auto;padding:18px 14px;box-sizing:border-box}' + C +
      '.gset-mask{position:absolute;inset:0}' + C +
      '.gset-box{position:relative;z-index:1;flex:0 0 auto;width:min(100%,360px);box-sizing:border-box;margin:auto;background:linear-gradient(135deg,#fffdf6,#f7eedb);padding:20px;box-shadow:0 14px 40px rgba(53,47,36,.16);animation:gset-in .2s ease}' + C +
      '@keyframes gset-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}' + C +
      '.gset-h{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #ddd2bd}' + C +
      '.gset-h b{letter-spacing:.24em;font-size:var(--gset-title);color:#29332e}' + C +
      '.gset-x{width:28px;height:28px;border:0;border-radius:50%;background:transparent;color:#6f746a;cursor:pointer;font-size:var(--gset-title)}' + C +
      '.gset-row{display:flex;align-items:center;gap:8px;margin:12px 0;font-size:var(--gset-fs)}' + C +
      '.gset-row span{flex:0 0 5em;color:#4d574f}' + C +
      '.gset-row input[type=range]{flex:1;min-width:48px;accent-color:#85977b}' + C +
      '.gset-row input[type=checkbox]{width:17px;height:17px;margin:0 0 0 auto;accent-color:#85977b;cursor:pointer}' + C +
      '.gset-row i{font-style:normal;color:#29332e;min-width:2em;text-align:right;font-variant-numeric:tabular-nums}' + C +
      '.gset-unit{flex:0 0 3em;font-style:normal;color:#6d7369;white-space:nowrap}' + C +
      '.gset-minor{margin-top:16px;padding-top:10px;border-top:1px dashed #ded5c2}' + C +
      '.gset-back{margin-left:auto;padding:7px 16px;border:1px solid #85977b;border-radius:8px;background:#f1f5ec;color:#3f5543;cursor:pointer;font:inherit;font-size:var(--gset-fs);line-height:1.4;opacity:1}' + C +
      '.gset-note{margin:14px 0 0;text-align:center;font-size:calc(var(--gset-fs) - 2px);line-height:1.5;opacity:.68}';
    var js = '/* 设置菜单：只读演示（真进卡时由页面统一处理关闭与焦点返回） */' + C +
      'var b=document.getElementById("ap-root");' + C +
      'if(b){b.addEventListener("click",function(e){var t=e.target;if(t&&t.classList&&(t.classList.contains("gset-mask")||t.classList.contains("gset-x"))){var x=b.querySelector(".gset-box");if(x)x.style.display="none";}});}';
    return { html: html, css: css, js: js };
  }

  /* ---------- CG 图鉴库：页面 ---------- */
  function CG页(p) {
    var 色 = 逃(主色(p)), 号 = 字号(p), 圆 = 圆角(p), 边 = 描边(p), 遮 = 遮罩(p), 动 = 动画(p);
    var 列 = Math.max(1, Math.min(6, Number(参(p).列数 || 4)));
    var 们 = 清单(p);
    /* 玩家态不信任模板里的 解锁:true：那是作者初稿，不是玩家进度。 */
    var 条目们 = 们.map(function (原) {
      var x = (原 && typeof 原 === 'object') ? 原 : { 名: String(原 == null ? '' : 原) };
      var 名 = String(x.名 == null ? '' : x.名);
      var 解锁变量 = String(x.解锁变量 || 词条命名.CG解锁变量(名));
      return { 名: 名, 代号: String(x.代号 == null ? '' : x.代号), 解锁变量: 解锁变量 };
    });
    var 卡们 = '';
    if (!们.length) 卡们 = '<div class="gcg-empty">还没有 CG —— 去「思维导图」给事件勾「有 CG」，或在这个模板里从导图导入</div>';
    else 条目们.forEach(function (x, index) {
      var 原 = (们[index] && typeof 们[index] === 'object') ? 们[index] : {};
      var 锁 = !p?.预览 || 原.解锁 !== true;
      var 有 = 显示(p, '缩略图') && x.代号 && !锁 ? ('url(' + x.代号 + ')') : '';
      卡们 += '<div class="gcg-c" style="border-radius:' + 圆 + 'px;border-width:' + 边 + 'px;border-color:' + 色 + '">' +
        '<div class="gcg-pic' + (锁 && 显示(p, '未解锁剪影') ? ' off' : '') + '"' + (有 ? (' style="background-image:' + 逃(有) + '"') : '') + '></div>' +
        (显示(p, '名称') ? ('<div class="gcg-n" style="font-size:' + 号 + 'px">' + (锁 ? '???' : 逃(x.名)) + '</div>') : '') +
        '</div>';
    });
    var 解变 = 们.filter(function (x) { return x && typeof x === 'object' }).map(function (x) { return String(x.解锁变量 || 词条命名.CG解锁变量(x.名 || '')) }).join(',');
    var html = '<div class="ap gcg-root" id="ap-root" data-层级="' + 层(p) + '" data-遮罩="' + 遮 + '" data-解锁变量="' + 逃(解变) + '" data-CG数="' + 们.length + '" data-CG图鉴条目="' + JSON属性(条目们, []) + '" data-目标CG身份="' + JSON属性({}, {}) + '" style="background:' + 逃(背景(p)) + '">' +
      '<div class="gcg-mask" style="background:rgba(0,0,0,' + 遮 + ')"></div>' +
      '<div class="gcg-box" style="animation-duration:' + 动 + 'ms">' +
      '<div class="gcg-h"><b>CG 图鉴</b>' + (显示(p, '进度') ? ('<span>' + 们.filter(function (x) { return !(x && x.解锁 === false) }).length + ' / ' + 们.length + '</span>') : '') +
      '<button class="gcg-x" title="关闭">✕</button></div>' +
      '<div class="gcg-grid" style="grid-template-columns:repeat(' + 列 + ',1fr)">' + 卡们 + '</div>' +
      '<div class="gcg-note" style="color:' + 色 + '">点缩略图看大图（未解锁纯黑无图且无法预览）· Esc / 点遮罩关闭</div>' +
      '</div></div>';
    var css = '.gcg-root{position:relative;width:100%;height:100%;min-height:170px;overflow:hidden;font-family:inherit;color:#efe9ff}' + C +
      '.gcg-mask{position:absolute;inset:0}' + C +
      '.gcg-box{position:absolute;inset:10% 8%;background:rgba(18,14,26,.94);border-radius:14px;padding:10px 12px;animation:gcg-in .2s ease;overflow:auto}' + C +
      '@keyframes gcg-in{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:scale(1)}}' + C +
      '.gcg-h{display:flex;align-items:center;gap:8px;margin-bottom:8px}' + C +
      '.gcg-h b{font-size:14px;letter-spacing:.2em}' + C +
      '.gcg-h span{margin-left:auto;font-size:11px;opacity:.75}' + C +
      '.gcg-x{border:0;background:transparent;color:#bfb6d8;cursor:pointer}' + C +
      '.gcg-grid{display:grid;gap:8px}' + C +
      '.gcg-c{overflow:hidden;background:rgba(255,255,255,.05);border-style:solid}' + C +
      '.gcg-pic{aspect-ratio:4/3;background:rgba(255,255,255,.08) center/cover no-repeat}' + C +
      '.gcg-pic.off{filter:none;background:#000 !important;background-image:none !important;position:relative}' + C +
      '.gcg-pic.off::after{content:none}' + C +
      '.gcg-n{padding:3px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' + C +
      '.gcg-empty{grid-column:1/-1;padding:16px;border-radius:10px;background:rgba(255,255,255,.05);font-size:12px;line-height:1.7;color:#b7aecf}' + C +
      '.gcg-note{position:absolute;left:0;right:0;bottom:6px;text-align:center;font-size:11px;opacity:.7}';
    /* 导出器会把这段 js 原样放进独立卡：运行函数必须随代码一起交付，不能依赖本模块。
       先以离线状态挂载，作者预览无需 SDK 也能点图；ElecKoiReady 到位后再挂载宿主并订阅变量。 */
    var js = '/* CG 图鉴：解锁状态由 解锁_CG_<名> 变量决定（旧名 旗_cg_<名> 兼容读取） */' + C +
      '(function(){' + C +
      'var b=document.getElementById("ap-root");if(!b)return;' + C +
      'var mountGalCgGallery=' + mountGalCgGallery.toString() + ';' + C +
      'function readGalCgVars(state){var engine=window.引擎;if(engine&&typeof engine.可读变量==="function")return engine.可读变量(state);return state;}' + C +
      'var closed=false,destroyed=false;' + C +
      'var win=(b.ownerDocument&&b.ownerDocument.defaultView)||window;' + C +
      'function rootInDom(){if(typeof b.isConnected==="boolean")return b.isConnected;var d=b.ownerDocument||document;return !!(d.documentElement&&d.documentElement.contains(b));}' + C +
      'function mount(api){return mountGalCgGallery(b,api,readGalCgVars);}' + C +
      'function cleanupMount(){try{if(typeof b.__galCgGalleryCleanup__==="function")b.__galCgGalleryCleanup__();}catch(_){}}' + C +
      'function onPanelClick(e){var t=e.target;if(t&&t.classList&&(t.classList.contains("gcg-mask")||t.classList.contains("gcg-x")))closePanel();}' + C +
      'function onPanelKeydown(e){if(e.key==="Escape"||e.key==="Esc"){e.preventDefault();closePanel();}}' + C +
      'function destroyPanel(){if(destroyed)return;destroyed=true;closed=true;cleanupMount();b.removeEventListener("click",onPanelClick);b.removeEventListener("keydown",onPanelKeydown);if(win&&typeof win.removeEventListener==="function")win.removeEventListener("pagehide",destroyPanel);}' + C +
      'function closePanel(){if(!closed){closed=true;b.style.display="none";}destroyPanel();}' + C +
      'mount(null);' + C +
      'try{var ready=window.ElecKoiReady;if(ready&&typeof ready.then==="function"){ready.then(function(api){if(closed||destroyed)return;if(!rootInDom()){destroyPanel();return;}mount(api);},function(){});}else if(ready&&!closed&&!destroyed&&rootInDom()){mount(ready);}}catch(_){}' + C +
      'b.addEventListener("click",onPanelClick);' + C +
      'b.addEventListener("keydown",onPanelKeydown);' + C +
      'if(win&&typeof win.addEventListener==="function")win.addEventListener("pagehide",destroyPanel);' + C +
      '})();';
    return { html: html, css: css, js: js };
  }

  /* ---------- 面板描述 ---------- */
function mountGalCgGallery(root, api, readVars) {
  if (!root || typeof root.querySelectorAll !== 'function') return function () {};

  var mountKey = '__galCgGalleryCleanup__';
  if (typeof root[mountKey] === 'function') {
    try { root[mountKey](); } catch (_) {}
  }

  var doc = root.ownerDocument || document;
  var win = doc.defaultView || window;
  var disposed = false;
  var revision = 0;
  var activeIndex = -1;
  var lastFocus = null;
  var subscriptions = [];
  var own = Object.prototype.hasOwnProperty;

  function parseJSON(value, fallback) {
    if (!value) return fallback;
    try {
      var parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  var entries = parseJSON(root.getAttribute('data-CG图鉴条目'), []);
  if (!Array.isArray(entries)) entries = [];
  var identities = parseJSON(root.getAttribute('data-目标CG身份'), {});
  if (!identities || Array.isArray(identities)) identities = {};

  var identityList = [];
  Object.keys(identities).forEach(function (key) {
    var value = identities[key];
    if (!value || typeof value !== 'object') return;
    identityList.push({
      key: String(key),
      name: value.名 == null ? '' : String(value.名),
      code: value.码 == null ? '' : String(value.码)
    });
  });

  function restoreAttribute(element, name, value) {
    if (value == null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  }

  var cards = Array.prototype.slice.call(root.querySelectorAll('.gcg-c'));
  var records = cards.map(function (card, index) {
    var pic = card.querySelector('.gcg-pic');
    var name = card.querySelector('.gcg-n');
    var entry = entries[index];
    if (!entry || typeof entry !== 'object') entry = {};
    var locked = !!(pic && pic.classList && pic.classList.contains('off'));
    return {
      card: card,
      pic: pic,
      nameNode: name,
      entry: entry,
      unlocked: !locked,
      originalUnlocked: !locked,
      originalName: name ? name.textContent : '',
      originalCursor: pic ? pic.style.cursor : '',
      originalRole: pic ? pic.getAttribute('role') : null,
      originalTabindex: pic ? pic.getAttribute('tabindex') : null,
      originalAriaDisabled: pic ? pic.getAttribute('aria-disabled') : null,
      originalAriaLabel: pic ? pic.getAttribute('aria-label') : null,
      managed: false
    };
  }).filter(function (record) { return !!record.pic; });

  var viewer = doc.createElement('div');
  viewer.className = 'gal-cg-gallery-viewer';
  viewer.setAttribute('aria-hidden', 'true');
  viewer.hidden = true;
  viewer.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:none;align-items:center;justify-content:center;font-family:inherit;';

  var mask = doc.createElement('div');
  mask.className = 'gal-cg-gallery-viewer-mask';
  mask.style.cssText = 'position:absolute;inset:0;background:rgba(0,0,0,.82);';

  var dialog = doc.createElement('div');
  dialog.className = 'gal-cg-gallery-viewer-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'CG 大图');
  dialog.style.cssText = 'position:relative;z-index:1;width:min(92vw,1200px);max-height:92vh;display:flex;align-items:center;justify-content:center;';

  var image = doc.createElement('div');
  image.className = 'gal-cg-gallery-viewer-image';
  image.setAttribute('role', 'img');
  image.style.cssText = 'width:100%;aspect-ratio:4/3;max-height:88vh;background-position:center;background-size:contain;background-repeat:no-repeat;';

  var closeButton = doc.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'gal-cg-gallery-viewer-close';
  closeButton.textContent = '×';
  closeButton.title = '关闭大图';
  closeButton.setAttribute('aria-label', '关闭大图');
  closeButton.style.cssText = 'position:absolute;z-index:2;top:0;right:0;min-width:40px;min-height:40px;padding:4px 10px;border:1px solid rgba(255,255,255,.55);border-radius:8px;background:rgba(18,14,26,.92);color:#fff;font:inherit;font-size:28px;line-height:1;cursor:pointer;';

  dialog.appendChild(image);
  dialog.appendChild(closeButton);
  viewer.appendChild(mask);
  viewer.appendChild(dialog);
  (doc.body || root).appendChild(viewer);

  function displayName(record) {
    var entryName = record.entry.名 == null ? '' : String(record.entry.名);
    return entryName || record.originalName;
  }

  function setClickable(record, unlocked) {
    var pic = record.pic;
    pic.style.cursor = unlocked ? 'zoom-in' : 'default';
    pic.setAttribute('role', 'button');
    pic.setAttribute('tabindex', unlocked ? '0' : '-1');
    pic.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
    pic.setAttribute('aria-label', unlocked ? ('查看 ' + displayName(record)) : '未解锁 CG');
  }

  function setVisual(record, unlocked) {
    record.unlocked = !!unlocked;
    record.managed = true;
    record.pic.classList.toggle('off', !record.unlocked);
    if (record.nameNode) record.nameNode.textContent = record.unlocked ? displayName(record) : '???';
    setClickable(record, record.unlocked);
  }

  function closeViewer(restoreFocus) {
    if (activeIndex < 0 && viewer.hidden) return;
    activeIndex = -1;
    viewer.hidden = true;
    viewer.style.display = 'none';
    viewer.setAttribute('aria-hidden', 'true');
    image.style.backgroundImage = 'none';
    if (restoreFocus !== false && lastFocus && typeof lastFocus.focus === 'function' && lastFocus.isConnected) {
      try { lastFocus.focus(); } catch (_) {}
    }
    lastFocus = null;
  }

  function openViewer(index) {
    var record = records[index];
    if (!record || !record.unlocked || disposed) return;
    var background = record.pic.style.backgroundImage;
    if ((!background || background === 'none') && typeof win.getComputedStyle === 'function') {
      background = win.getComputedStyle(record.pic).backgroundImage;
    }
    if (!background || background === 'none') return;
    lastFocus = doc.activeElement;
    activeIndex = index;
    image.style.backgroundImage = background;
    image.setAttribute('aria-label', displayName(record) || 'CG 大图');
    viewer.hidden = false;
    viewer.style.display = 'flex';
    viewer.setAttribute('aria-hidden', 'false');
    try { closeButton.focus(); } catch (_) {}
  }

  function onViewerClick(event) {
    if (event.target === mask || event.target === viewer) closeViewer(true);
  }

  function onDocumentKeydown(event) {
    if (!viewer.hidden && (event.key === 'Escape' || event.key === 'Esc')) {
      event.preventDefault();
      event.stopPropagation();
      closeViewer(true);
    }
  }

  viewer.addEventListener('click', onViewerClick);
  closeButton.addEventListener('click', function () { closeViewer(true); });
  doc.addEventListener('keydown', onDocumentKeydown, true);

  records.forEach(function (record, index) {
    setClickable(record, record.unlocked);
    record.onClick = function () { openViewer(index); };
    record.onKeydown = function (event) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        openViewer(index);
      }
    };
    record.pic.addEventListener('click', record.onClick);
    record.pic.addEventListener('keydown', record.onKeydown);
  });

  function matchingIdentities(record) {
    var entryName = record.entry.名 == null ? '' : String(record.entry.名);
    var entryCode = record.entry.代号 == null ? '' : String(record.entry.代号);
    return identityList.filter(function (identity) {
      return (entryCode && (entryCode === identity.code || entryCode === identity.key)) ||
        (entryName && entryName === identity.name);
    });
  }

  function targetCodes(flat, state) {
    var receipt = flat && flat._Gal目标回执;
    if (receipt == null && state && state !== flat) receipt = state._Gal目标回执;
    if (typeof receipt === 'string') receipt = parseJSON(receipt, {});
    if (!receipt || typeof receipt !== 'object') receipt = {};
    var targets = receipt.目标;
    if (!targets || typeof targets !== 'object') targets = {};
    var result = Object.create(null);
    Object.keys(targets).forEach(function (id) {
      var target = targets[id];
      var reward = target && target.奖励;
      if (!reward || typeof reward !== 'object') return;
      ['CG代号', 'CG'].forEach(function (field) {
        var list = reward[field];
        if (!Array.isArray(list)) return;
        list.forEach(function (code) {
          if (code != null && (typeof code === 'string' || typeof code === 'number')) {
            result[String(code)] = true;
          }
        });
      });
    });
    return result;
  }

  function applyFlat(flat, state) {
    if (disposed) return;
    if (!flat || typeof flat !== 'object') flat = {};
    var unlockedTargets = targetCodes(flat, state);

    records.forEach(function (record, index) {
      var matches = matchingIdentities(record);
      var unlocked;
      if (matches.length) {
        var codes = [];
        if (record.entry.代号 != null) codes.push(String(record.entry.代号));
        matches.forEach(function (identity) {
          if (identity.code) codes.push(identity.code);
          if (identity.key) codes.push(identity.key);
        });
        unlocked = codes.some(function (code) { return !!unlockedTargets[code]; });
      } else if (record.entry.解锁变量 != null && String(record.entry.解锁变量)) {
        var variable = String(record.entry.解锁变量);
        unlocked = own.call(flat, variable) && !!flat[variable];
      } else {
        return;
      }
      setVisual(record, unlocked);
      if (activeIndex === index && !unlocked) closeViewer(true);
    });
  }

  function flatten(state, ticket) {
    var flat = state;
    try {
      if (typeof readVars === 'function') {
        var returned = readVars(state);
        if (returned && typeof returned === 'object') flat = returned;
      }
    } catch (_) {
      return;
    }
    if (flat && typeof flat.then === 'function') {
      flat.then(function (resolved) {
        if (!disposed && ticket === revision) applyFlat(resolved, state);
      }, function () {});
    } else if (!disposed && ticket === revision) {
      applyFlat(flat, state);
    }
  }

  var hasHost = !!(api && api.variables && typeof api.variables.getState === 'function');
  function refresh() {
    if (disposed || !hasHost) return;
    var ticket = ++revision;
    var state;
    try { state = api.variables.getState(); } catch (_) { return; }
    if (state && typeof state.then === 'function') {
      state.then(function (resolved) {
        if (!disposed && ticket === revision) flatten(resolved, ticket);
      }, function () {});
    } else {
      flatten(state, ticket);
    }
  }

  if (hasHost && api.events && typeof api.events.on === 'function') {
    ['messages.changed', 'agent.run.finished', 'variables.changed'].forEach(function (eventName) {
      try {
        var unsubscribe = api.events.on(eventName, refresh);
        if (typeof unsubscribe === 'function') subscriptions.push(unsubscribe);
      } catch (_) {}
    });
  }
  refresh();

  function cleanup() {
    if (disposed) return;
    disposed = true;
    ++revision;
    subscriptions.forEach(function (unsubscribe) {
      try { unsubscribe(); } catch (_) {}
    });
    subscriptions = [];
    closeViewer(false);
    viewer.removeEventListener('click', onViewerClick);
    doc.removeEventListener('keydown', onDocumentKeydown, true);
    records.forEach(function (record) {
      record.pic.removeEventListener('click', record.onClick);
      record.pic.removeEventListener('keydown', record.onKeydown);
      record.pic.classList.toggle('off', !record.originalUnlocked);
      record.pic.style.cursor = record.originalCursor;
      restoreAttribute(record.pic, 'role', record.originalRole);
      restoreAttribute(record.pic, 'tabindex', record.originalTabindex);
      restoreAttribute(record.pic, 'aria-disabled', record.originalAriaDisabled);
      restoreAttribute(record.pic, 'aria-label', record.originalAriaLabel);
      if (record.nameNode) record.nameNode.textContent = record.originalName;
    });
    if (viewer.parentNode) viewer.parentNode.removeChild(viewer);
    if (root[mountKey] === cleanup) {
      try { delete root[mountKey]; } catch (_) { root[mountKey] = null; }
    }
  }

  root[mountKey] = cleanup;
  return cleanup;
}

  function 默认设置参() {
    return { 显示项: { 标题: true, 音量: true, 背景音乐: true, 文本速度: true, 返回标题: true, 进度: false },
      字号: 14, 位置: '右上', 层级: (typeof 常量 !== 'undefined') ? 常量.面板层级('设置') : 20, 遮罩: 0.6, 背景: 'linear-gradient(180deg,#1b1626,#0d0b12)',
      主色: '#ff4d94', 圆角: 14, 描边: 1, 图标: '⚙', 动画: 220, 素材: { 图标: '', 封面: '' }, BGM: '' };
  }
  function 默认CG参() {
    return { 显示项: { 名称: true, 缩略图: true, 未解锁剪影: true, 进度: true },
      字号: 13, 位置: '居中', 层级: (typeof 常量 !== 'undefined') ? 常量.面板层级('CG图鉴') : 10, 遮罩: 0.5, 背景: 'linear-gradient(180deg,#241b33,#0d0b12)',
      主色: '#7a5cd0', 圆角: 12, 描边: 1, 图标: '📚', 动画: 200, 列数: 4,
      素材: { 封面: '', 锁定剪影: '' }, BGM: '', 清单: [] };
  }
  function 参数(id) {
    try {
      if (typeof window !== 'undefined' && window.模板制作 && typeof window.模板制作.读模板 === 'function') {
        var t = window.模板制作.读模板(id);
        if (t && t.参数 && Object.keys(t.参数).length) return t.参数;
      }
    } catch (e) {}
    return id === 'gal-cgdex' ? 默认CG参() : 默认设置参();
  }
  function 格式正文(id) {
    if (id === 'gal-cgdex') {
      return '【CG 图鉴库】玩家在卡里可以打开「CG 图鉴」看已解锁的 CG。' + C +
        '· 解锁判定：每条 CG 对应变量 解锁_CG_<CG名>（布尔），由事件「置位」；旧名 旗_cg_<CG名> 兼容读取；未解锁纯黑无图、标题隐藏且无法预览。' + C +
        '· 图鉴顺序 = 模板参数 清单[] 的顺序；改名时导图节点的 cg.名 与清单要同步。' + C +
        '· 正文里不要写「解锁了哪张 CG」的旁白，玩家自己点开看。';
    }
    return '【设置菜单】玩家可在主界面打开「设置」：音量、文字速度、底板透明度、回复字数和 AI 代言。会话与模型为独立项。' + C +
      '· 关闭只看 返回标题 / Esc / 点遮罩；关闭后焦点回到主界面（不要抢焦点）。' + C +
      '· 层级：主界面 0 < CG 图鉴 10 < 设置菜单 20（模板参数可调）；每次只开一层，开的层用遮罩盖住下面那层。' + C +
      '· 正文里不要描述设置菜单的开关过程，只写故事。';
  }
  function 内建面板() {
    var 设 = 设置页({ 参数: 参数('gal-settings') }), cg = CG页({ 参数: 参数('gal-cgdex') });
    return [
      { id: 'gal-settings', 类型: 'custom', 名: '设置菜单', 副: '主界面之上 · 遮罩 · 音量 / 字速 / 返回标题',
        内建: true, 模板: 'gal-custom', 自定义: false, 扩展: true,
        页面: 设, 参数: 参数('gal-settings'),
        依赖: { 变量: [], 正则: [], 设定库: [{ 标题: '输出格式规定（设置菜单）', 正文: 格式正文('gal-settings') }] },
        说明: '层级 20（可调）。遮罩 + 焦点返回：点遮罩 / Esc / ✕ 关闭，关掉后焦点回主界面。样式只存模板参数，装载时写进卡的应用页 + 格式词条。' },
      { id: 'gal-cgdex', 类型: 'custom', 名: 'CG 图鉴库', 副: '主界面之上 · 已解锁 / 未解锁剪影 · 与导图 cg 标记双向',
        内建: true, 模板: 'gal-custom', 自定义: false, 扩展: true,
        页面: cg, 参数: 参数('gal-cgdex'),
        依赖: { 变量: [], 正则: [], 设定库: [{ 标题: '输出格式规定（CG 图鉴库）', 正文: 格式正文('gal-cgdex') }] },
        说明: '层级 10（可调）。清单来自导图节点的 cg 标记（可导入 / 跳转 / 改名同步）；解锁变量 解锁_CG_<CG名> 由事件置位（旧名 旗_cg_<CG名> 兼容）；未解锁显示剪影。' }
    ];
  }
  function 是扩展面板(p) { return !!p && (p.id === 'gal-settings' || p.id === 'gal-cgdex') }
  /* GAL套件.面板组() 会问扩展要页面：返回 {html,css,js}（和别的面板同一形状） */
  function 面板组(面板) {
    var id = String((面板 && 面板.id) || '');
    if (id === 'gal-cgdex') return CG页({ 参数: 参数(id) });
    if (id === 'gal-settings') return 设置页({ 参数: 参数(id) });
    return { html: '', css: '', js: '' };
  }
  function 找(id) { var 们 = 内建面板(); for (var i = 0; i < 们.length; i++) if (们[i].id === id) return 们[i]; return null }

  /* ---------- 接口清单（给「美化 → 套装」的接口条与模板制作页共用） ---------- */
  function 接口清单(面板) {
    return { id: String((面板 && 面板.id) || ''), 名: (String((面板 && 面板.id) || '') === 'gal-cgdex' ? 'CG 图鉴库' : '设置菜单'),
      说: '装载这块模板时会接上的接口（缺哪补哪，已有的一个字不改）', 组: 接口组(面板) };
  }
  function 接口组(面板) {
    var id = String((面板 && 面板.id) || '');
    var 名 = id === 'gal-cgdex' ? 'CG 图鉴库' : '设置菜单';
    var 变量 = id === 'gal-cgdex'
      ? [{ 文: '解锁_CG_<CG名>', 说: '每张 CG 一个布尔解锁变量（由事件置位；缺的装载时补）；旧名 旗_cg_<CG名> 兼容读取' }]
      : [{ 文: '（无新变量）', 说: '设置菜单只用前端自己的设置，不写卡变量' }];
    var 媒体 = id === 'gal-cgdex'
      ? [{ 文: 'CG 代号 #P<n>', 说: '缩略图 / 封面；未解锁用剪影，可用 锁定剪影 素材覆盖' },
         { 文: '按钮 / 图标', 说: '关闭按钮、图鉴图标' }]
      : [{ 文: '图标 / 封面', 说: '设置菜单的图标、背景封面（都可留空）' }];
    return [
           { 键: '层级', 名: '层级 / 遮罩 / 焦点', 说: '主界面 ' + 层文('主界面') + ' < CG 图鉴 ' + 层文('CG图鉴') + ' < 设置菜单 ' + 层文('设置') + '（模板参数可调）；每次只开一层，遮罩盖住下面；关闭后焦点回主界面', 项: [
        { 文: '主界面 ' + 层文('主界面'), 说: '常驻层，不可关' },
        { 文: 'CG 图鉴 ' + 层文('CG图鉴'), 说: '点主界面「CG 图鉴」出现；遮罩 0~1 可调' },
        { 文: '设置菜单 ' + 层文('设置'), 说: '点主界面「设置」出现；层级最高；关闭后焦点回主界面' }
      ] },
      { 键: '变量', 名: '变量名', 说: '装载时缺哪补哪，已有的变量一个不动', 项: 变量 },
      { 键: '正则', 名: '正则', 说: '面板围栏正则由装载时生成；媒体代号按引用现算 mdc-* / mstop-*', 项: [] },
      { 键: '媒体', 名: '媒体代号', 说: '都走媒体库已绑定的素材（登记后才有代号）', 项: 媒体 },
      { 键: '词条', 名: '格式词条 / 说明', 说: '装载时生成 / 更新对应的格式词条（缺的才建，已有的一字不改）', 项: [
        { 文: '输出格式规定（' + 名 + '）', 说: '这一段会拼进「输出格式规定」的分节' }
      ] }
    ];
  }

  /* ---------- 装载（由 GAL套件.套用 调） ---------- */
  function 套用(面板) {
    try {
      if (typeof APPS === 'undefined' || !APPS || !Array.isArray(APPS.items)) { 说('应用页还没读回来，等一下再点'); return false }
      var 名 = String(面板.名 || '');
      var 页 = 面板.页面 || {};
      var 位 = -1;
      for (var i = 0; i < APPS.items.length; i++) {
        var it = APPS.items[i];
        if (it && it.模板 === 'gal-custom' && String(it.标题) === 名) { 位 = i; break }
      }
      if (位 < 0) {
        var 新 = (typeof app新增 === 'function') ? app新增('gal-custom') : { 模板: 'gal-custom', 开: true };
        新.标题 = 名;
        新.模板 = 'gal-custom';
        新.参数 = { 标题: 名, 页面html: String(页.html || ''), 页面css: String(页.css || ''), 页面js: String(页.js || '') };
        APPS.items.push(新);
        位 = APPS.items.length - 1;
      } else {
        var 目 = APPS.items[位];
        目.标题 = 名;
        目.参数 = { 标题: 名, 页面html: String(页.html || ''), 页面css: String(页.css || ''), 页面js: String(页.js || '') };
      }
      try { if (typeof APPS_选 !== 'undefined') APPS_选 = 位 } catch (e) {}
      try { if (typeof STORE !== 'undefined' && STORE.saveApps) STORE.saveApps() } catch (e) {}
      try { if (typeof app导出 === 'function') app导出(位, true) } catch (e) {}
      /* 格式词条：缺的才建，不覆盖作者改过的 */
      try {
        var 依赖 = 面板.依赖 || {};
        var 词们 = Array.isArray(依赖.设定库) ? 依赖.设定库 : [];
        词们.forEach(function (词) {
          if (!词 || !词.标题 || !词.正文) return;
          var 有 = ((typeof CARD !== 'undefined' && CARD.entries) || []).filter(function (e) { return e && e.title === 词.标题 })[0];
          if (有) return;
          if (typeof STORE !== 'undefined' && STORE.create) STORE.create('concept', 'code', { title: 词.标题, body: 词.正文, flags: ['keyword', 'public'] }, true);
        });
      } catch (e) {}
      var 层 = Number((面板.参数 || {}).层级);
      if (!isFinite(层)) 层 = (名.indexOf('CG') >= 0 ? 10 : 20);
      说('已装载「' + 名 + '」—— 层级 ' + 层 + '；到「美化 → 前端 → 套装预览」能看到它，也可单独卸载');
      try { if (typeof render === 'function') render() } catch (e) {}
      return true;
    } catch (e) { 说('装载面板出错：' + ((e && e.message) || e)); return false }
  }

  var API = {
    内建面板: 内建面板, 是扩展面板: 是扩展面板, 套用: 套用, 接口清单: 接口清单, 面板组: 面板组,
    设置页: 设置页, CG页: CG页, 参数: 参数, 格式正文: 格式正文,
    默认设置参: 默认设置参, 默认CG参: 默认CG参
  };
  try { if (typeof window !== 'undefined') window.GAL面板扩展 = API } catch (e) {}
})();
