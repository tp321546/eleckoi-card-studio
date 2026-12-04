/* ============================================================
   theme.js  ·  三种主色调 + 自定义图片皮肤
   偏好存在 localStorage，不写进卡
   ============================================================ */

var THEMES = [
  { id: 'black', label: '墨夜', desc: '暖琥珀深色。晚上或暗房间看不刺眼，又不会冷冰冰', swatch: ['#14100c', '#1f1913', '#e0a050'] },
  { id: 'blue',  label: '青瓷', desc: '深青底 + 暖砂强调，安静沉着，适合长时间写卡', swatch: ['#0e1716', '#16211e', '#d8a45c'] },
  { id: 'white', label: '暖白', desc: '默认。奶油白 + 暖橙，白天用或打印前校对', swatch: ['#fdf7f2', '#fffdfb', '#e07a2f'] },
  { id: 'custom', label: '自定义', desc: '自己挑底色 / 卡片 / 强调，其余按对比度自动推导', swatch: [] }
];

/* ============================================================
   自定义配色
   ------------------------------------------------------------
   作者只挑**三个**颜色：底色、卡片、强调。剩下十几个变量推导出来 ——
   让作者去调 20 个变量是不现实的，而且他们不知道哪个和哪个必须配对。

   推导规则和之前手调那三套用的是**同一套对比度公式**：
     · 卡片亮/暗一档 → --bg-soft / --bg-soft2
     · 边框按目标对比度反推
     · 文字按卡片底色决定深浅
     · 说明框和步骤卡按目标对比度反推（保证"看得见界限"）
   ============================================================ */
var CUSTOM_DEFAULT = { bg: '#14100c', card: '#1f1913', accent: '#e0a050' };
/* 用户 2026-10-19：自定义默认从冷蓝黑 → 暖琥珀夜（配合两套深色主题的新配色） */

function hex2rgb(h) {
  h = String(h || '').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}
function rgb2hex(a) {
  return '#' + a.map(function (v) {
    v = Math.max(0, Math.min(255, Math.round(v)));
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}
function relLum(a) {
  var c = a.map(function (v) { var s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/* contrast 删了 —— 没人调用。 */
/* 往目标亮度缩放一个基色（二分） */
function atLum(base, target) {
  var lo = 0, hi = 4;
  for (var k = 0; k < 24; k++) {
    var mid = (lo + hi) / 2;
    if (relLum(base.map(function (v) { return v * mid })) < target) lo = mid; else hi = mid;
  }
  return base.map(function (v) { return v * (lo + hi) / 2 });
}
/* 往白/黑混 */
function mix(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k }) }

function derivePalette(bgHex, cardHex, accentHex) {
  var bg = hex2rgb(bgHex), card = hex2rgb(cardHex), accent = hex2rgb(accentHex);
  var cardL = relLum(card);
  var dark = cardL < 0.35;                       /* 深色还是浅色主题 */
  var up = dark ? 1 : -1;                        /* 往哪边拉开 */
  var toward = dark ? [255, 255, 255] : [0, 0, 0];
  /* 把卡片往对比方向挪一档，得到 soft / soft2 */
  function step(k) {
    var t2 = mix(card, toward, k * (dark ? 0.10 : 0.06));
    return rgb2hex(t2);
  }
  /* 边框：按目标对比度从卡片反推 */
  function borderAt(r) {
    var target = dark ? (cardL + 0.05) * r - 0.05 : (cardL + 0.05) / r - 0.05;
    return rgb2hex(atLum(mix(card, toward, dark ? 0.35 : 0.22), target));
  }
  /* 说明框 / 步骤卡：保证"看得见界限" */
  function surfaceAt(r, warm) {
    var base = warm ? (dark ? [1.0, 0.78, 0.42] : [0.78, 0.60, 0.24]) : mix(card, toward, dark ? 0.35 : 0.25);
    var target = dark ? (cardL + 0.05) * r - 0.05 : (cardL + 0.05) / r - 0.05;
    return rgb2hex(atLum(base, target));
  }
  var isLight = cardL >= 0.5;
  var tx = isLight ? '#1a2230' : '#e2e8f0';
  return {
    '--bg': bgHex,
    '--bg-panel': rgb2hex(mix(bg, toward, dark ? 0.04 : 0.03)),
    '--bg-card': cardHex,
    '--bg-top': step(0.5),
    '--bg-soft': step(1),
    '--bg-soft2': step(1.8),
    '--line': borderAt(1.35),
    '--line-soft': borderAt(1.15),
    '--line-2': borderAt(1.9),
    '--tx': tx,
    '--tx-head': isLight ? '#111827' : '#dbe4ef',
    '--tx-2': mix(hex2rgb(tx), card, 0.35).map(Math.round).join(',') && rgb2hex(mix(hex2rgb(tx), card, 0.35)),
    '--tx-3': rgb2hex(mix(hex2rgb(tx), card, 0.55)),
    '--tx-4': rgb2hex(mix(hex2rgb(tx), card, 0.68)),
    '--accent': accentHex,
    '--accent-soft': rgb2hex(mix(accent, [0, 0, 0], 0.22)),
    '--accent-on': isLight ? '#ffffff' : '#dbeafe',
    '--accent-tx': rgb2hex(mix(accent, toward, 0.45)),
    '--accent-tx2': rgb2hex(mix(accent, toward, 0.30)),
    '--accent-bg': rgb2hex(mix(card, accent, dark ? 0.16 : 0.10)),
    '--bg-note': surfaceAt(1.42, true),
    '--note-bar': rgb2hex(mix(accent, [255, 200, 110], 0.55)),
    '--note-line': borderAt(1.5),
    '--bg-step': surfaceAt(1.42, false),
    '--step-line': borderAt(2.9),
    '--step-bar': rgb2hex(mix(accent, toward, 0.25)),
    '--panel-rgb': bg.join(' '),
    '--skin-alpha': '0.86'
  };
}

/* 记住我设过哪些行内变量，切主题时要清掉 */
var CUSTOM_VARS = {};

/* ============================================================
   **皮肤：图片存磁盘，不再塞 localStorage。**
   ------------------------------------------------------------
   用户：「作者在外观处上传图片能保存起来，用于皮肤，
         制卡的默认皮肤为这 4 个」

   原来是 dataUrl 塞 localStorage。三个毛病：
     · 按**端口**隔离 —— 7317 和 7327 各存一份，换端口就没了
     · 清一下浏览器数据就没了，而且没有任何提示
     · 配额 5MB 左右，一张压缩过的图就可能塞满

   现在浏览器只记**用哪一套**（id），图片本体在 skins/ 里。
   ============================================================ */
var SKIN_DEFAULT = { id: '', blur: 10, show: 45, x: 0, y: 0 };

/* 服务端给的皮肤清单。载入之前是空数组 —— 界面要能应付「还没读到」。 */
var SKINS = [];
var SKINS_读过了 = false;

function 皮肤(id) {
  for (var i = 0; i < SKINS.length; i++) if (SKINS[i].id === id) return SKINS[i];
  return null;
}

/* 当前皮肤的图片地址。没有就返回 ''（那就不铺背景）。 */
function 皮肤图址(id) {
  var s = 皮肤(id || (APPEAR && APPEAR.skin ? APPEAR.skin.id : ''));
  if (!s || !s.有图) return '';
  return '/skins/' + encodeURIComponent(s.文件);
}

function 载入皮肤(再画) {
  return fetch('/api/skins', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      if (!d || !d.ok) return;
      SKINS = d.皮肤 || [];
      SKINS_读过了 = true;
      /* **服务端说了算。** 那边存着「当前用哪套」——
         本机浏览器那份只是缓存。服务端没记（新装的）就沿用本地的。 */
      if (typeof d.当前 === 'string') {
        if (d.当前 && !皮肤(d.当前)) {
          /* 记着的那套已经没了（文件被删了）—— 别留一个指向空气的 id */
          APPEAR.skin.id = '';
        } else {
          APPEAR.skin.id = d.当前;
        }
      }
      applyAppearance();
      if (再画 !== false && typeof 制作启动完成 !== 'undefined' && 制作启动完成) render();
    })
    .catch(function () { SKINS_读过了 = false; });
}

function 告诉服务端用哪套(id) {
  return fetch('/api/skins', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 动作: '选中', id: id || '' })
  }).then(function (r) { return r.json() }).catch(function () { return { ok: false } })
}

/* ============================================================
   排版：字体 / 字号 / 字色
   ------------------------------------------------------------
   为什么要这三样：主题只管**底色和主色调**，管不了"读起来累不累"。
   有人眼睛好、想一屏看更多（字号小）；有人看久了发酸（字号大）；
   有人不喜欢默认那种无衬线。这些跟配色是两回事，所以单独一组。

   **字号只给三档，不给滑动条。** 滑动条看着精细，但多数人
   拖两下就回到默认 —— 还不如给三个能一眼看出差别的选择。
   选了之后**整个界面的间距也跟着缩放**（--scale），
   不然字大了、行距和按钮还挤在一起，更难看。
   ============================================================ */
var FONTS = [
  { id: 'system', label: '系统默认', css: 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif' },
  { id: 'hei', label: '黑体', css: '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", sans-serif' },
  { id: 'song', label: '宋体', css: '"Songti SC", "SimSun", "Noto Serif SC", Georgia, serif' },
  { id: 'mono', label: '等宽', css: 'Consolas, "Cascadia Mono", "SF Mono", "Courier New", monospace' }
];

/* ============================================================
   字号：**八档**
   ------------------------------------------------------------
   用户：「大小字号选择再多 5 组。」（原来 3 档 → 现在 8 档）

   base 是正文字号；scale 是间距缩放 —— **两个一起变**：
   只变字号的话，字大了按钮反而不够宽，挤得慌。

   档位不是等差的：小字区密一点（差 1px 就看得出来），
   大字区疏一点（差 1px 看不出来，白占地方）。
   所以 11.5 → 13 → 13.8 → 14.5 → 15.5 → 16.5 → 18 → 20。

   scale 是 base 的开方附近，让「面积感」大致等比：
   字大一倍，间距不该也大一倍（那样一屏就剩两行了）。
   ============================================================ */
var SIZES = [
  { id: 'xs',  label: '极小', base: 11.5, scale: 0.88, 行: 1.58 },
  { id: 's',   label: '小',   base: 13,   scale: 0.93, 行: 1.62 },
  { id: 'sm',  label: '小中', base: 13.8, scale: 0.96, 行: 1.65 },
  { id: 'm',   label: '中',   base: 14.5, scale: 1,    行: 1.68 },
  { id: 'ml',  label: '中大', base: 15.5, scale: 1.045, 行: 1.71 },
  { id: 'l',   label: '大',   base: 16.5, scale: 1.09, 行: 1.74 },
  { id: 'xl',  label: '很大', base: 18,   scale: 1.15, 行: 1.78 },
  { id: 'xxl', label: '特大', base: 20,   scale: 1.22, 行: 1.82 }
];

/* ============================================================
   字重（加粗）
   ------------------------------------------------------------
   用户：「字体要有加粗选项。」

   只管**正文那一层** —— 标题该粗的还是粗（它们自己写了 font-weight）。
   走 --fw 这个变量，只作用在 body 上，靠继承传下去。

   **只有三档，而且中文大概只能看出两档。**
   微软雅黑 / 苹方这些中文字体一般只有 Regular 和 Bold 两个字重，
   500、600 会被浏览器归到其中一边。所以「略粗」在等宽和西文字体上
   看得出来，中文上多半和「正常」一样 —— 这不是 bug，是字体本身的限制。
   ============================================================ */
var WEIGHTS = [
  { id: 'n', label: '正常', v: 400 },
  { id: 'm', label: '略粗', v: 500 },
  { id: 'b', label: '加粗', v: 600 }
];

var APPEAR = { theme: 'white', custom: Object.assign({}, CUSTOM_DEFAULT), skin: Object.assign({}, SKIN_DEFAULT),
  /* 2026-10-24 用户：「有些字也太小了」——默认从「中」抬到「中大」（14.5 → 15.5）。
     只改默认，外观页那八档一个没动：已经存过偏好的仍按自己的来。 */
  font: 'system', size: 'ml', weight: 'n', fg: '' };

function loadAppearance() {
  try {
    var t = localStorage.getItem('eleckoi.theme');
    if (t && THEMES.some(function (x) { return x.id === t; })) APPEAR.theme = t;
    var s = localStorage.getItem('eleckoi.skin');
    if (s) Object.assign(APPEAR.skin, JSON.parse(s));
    var c = localStorage.getItem('eleckoi.custom');
    if (c) Object.assign(APPEAR.custom, JSON.parse(c));
    var f = localStorage.getItem('eleckoi.font');
    if (f && FONTS.some(function (x) { return x.id === f; })) APPEAR.font = f;
    var z = localStorage.getItem('eleckoi.size');
    if (z && SIZES.some(function (x) { return x.id === z; })) APPEAR.size = z;
    var wt = localStorage.getItem('eleckoi.weight');
    if (wt && WEIGHTS.some(function (x) { return x.id === wt; })) APPEAR.weight = wt;
    var g = localStorage.getItem('eleckoi.fg');
    if (g) APPEAR.fg = g;
  } catch (e) {}
}

/* ============================================================
   **外观设置存磁盘的读写。**
   ------------------------------------------------------------
   用户：「默认外观可以自行设置，然后设置成白色。」

   「可以自行设置」这半句原来的坑是：**设置只在当前这个端口管用。**
   在 7317 调好的配色，改到 7327 打开就变回去了 —— 看着像没保存。

   所以磁盘那份是主：开页面时读它，改的时候写它。
   localStorage 留着当「打开瞬间就有效」的缓存。
   ============================================================ */
var 外观发着 = false;
var 外观待发 = null;

/* 攒一下再发 —— 拖滑条会连发几十次，没必要。 */
function 告诉服务端外观(a) {
  if (typeof STORE === 'undefined' || !STORE.live) return;
  外观待发 = { theme: a.theme, font: a.font, size: a.size, weight: a.weight,
    fg: a.fg || '', skin: a.skin || {}, custom: a.custom || {} };
  if (外观发着) return;
  外观发着 = true;
  setTimeout(function () {
    外观发着 = false;
    var 发 = 外观待发; 外观待发 = null;
    if (!发) return;
    try {
      fetch('/api/prefs', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 外观: 发 }) });
    } catch (e) {}
  }, 400);
}

function 载入外观(再画) {
  if (typeof STORE === 'undefined' || !STORE.live) { if (再画) 再画(); return; }
  fetch('/api/prefs', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      var a = (d && d.外观) || {};
      if (a.theme && THEMES.some(function (x) { return x.id === a.theme })) APPEAR.theme = a.theme;
      if (a.font && FONTS.some(function (x) { return x.id === a.font })) APPEAR.font = a.font;
      if (a.size && SIZES.some(function (x) { return x.id === a.size })) APPEAR.size = a.size;
      if (a.weight && WEIGHTS.some(function (x) { return x.id === a.weight })) APPEAR.weight = a.weight;
      if (a.fg) APPEAR.fg = a.fg;
      if (a.skin) Object.assign(APPEAR.skin, a.skin);
      if (a.custom) Object.assign(APPEAR.custom, a.custom);
      saveAppearance();
      applyAppearance();
      if (再画) 再画();
    })
    .catch(function () {});
}

function saveAppearance() {
  try {
    localStorage.setItem('eleckoi.theme', APPEAR.theme);
    localStorage.setItem('eleckoi.skin', JSON.stringify(APPEAR.skin));
    localStorage.setItem('eleckoi.custom', JSON.stringify(APPEAR.custom));
    localStorage.setItem('eleckoi.font', APPEAR.font);
    localStorage.setItem('eleckoi.size', APPEAR.size);
    localStorage.setItem('eleckoi.weight', APPEAR.weight);
    localStorage.setItem('eleckoi.fg', APPEAR.fg || '');
    /* **也发一份给服务端。**
       localStorage 那份还在（打开就是好的，不用等网络），
       但它是按端口隔离的 —— 7317 调好的，换到 7327 就没了。
       服务端这份是主，下次开页面以它为准。 */
    告诉服务端外观(APPEAR);
    return '';
  } catch (e) {
    return '图片太大，浏览器存不下了。换个分辨率低一点的试试。';
  }
}

/* ============================================================
   把「字体 / 字号 / 字色」变成 CSS 变量
   ------------------------------------------------------------
   **字号是根，其他都是推出来的。** 用户只选大中小，
   但界面里有七八种字号（标题、正文、提示、编号……）——
   全都从 base 按固定比例推，这样三档之间才不会乱。

   字色同理：用户只选"正文什么颜色"，但灰阶有四档，
   全部由它和背景色混合算出来 —— 不然用户得自己调四种灰。
   ============================================================ */
function applyType() {
  var b = document.body;
  var f = FONTS.filter(function (x) { return x.id === APPEAR.font; })[0] || FONTS[0];
  var z = SIZES.filter(function (x) { return x.id === APPEAR.size; })[0] || SIZES[1];
  var base = z.base;

  b.style.setProperty('--font', f.css);
  b.style.setProperty('--fs', base + 'px');
  /* 字重：只管正文那一层，标题自己写了 font-weight，不受影响 */
  var w = WEIGHTS.filter(function (x) { return x.id === APPEAR.weight; })[0] || WEIGHTS[0];
  b.style.setProperty('--fw', String(w.v));
  b.style.setProperty('--lh', String(z.行));
  /* 间距缩放：字大了，行距、边距、按钮高度都要跟着长，
     不然字挤在没变宽的框里，比原来更难看。 */
  b.style.setProperty('--scale', String(z.scale));
  /* 四级字号。**比例是固定的** —— 换档时它们同步缩放，层级关系不变。 */
  /* **六档，不是四档。** 界面上实际用了十九种字号，光靠四档分不清
     「提示」和「迷你标签」的差别 —— 全塞进一个档会挤成一片。
     这六档把原来的十九种归了类，比例固定，换档时层级关系不变。 */
  b.style.setProperty('--fs-h1', (base * 1.35).toFixed(1) + 'px');
  b.style.setProperty('--fs-h2', (base * 1.10).toFixed(1) + 'px');
  b.style.setProperty('--fs-mid', (base * 0.93).toFixed(1) + 'px');
  b.style.setProperty('--fs-sm', (base * 0.87).toFixed(1) + 'px');
  /* **最小那两档抬起来**（2026-10-24 用户：「有些字也太小了」）。
     0.72 档在 14.5 的底上只有 10.4px —— 那是脚注的字，可界面上
     大量「说明 / 标签 / 提示」都排在这一档，读起来很吃力。
     层级关系仍然成立（h1 > h2 > 正文 > sm > xs），只是尾巴没那么细。 */
  b.style.setProperty('--fs-xs', (base * 0.78).toFixed(1) + 'px');

  /* 字色：只给一个主色，灰阶由它和背景混出来。
     不设的话就把行内变量撤掉，退回主题自带的那套。 */
  var 灰 = ['--tx', '--tx-2', '--tx-3', '--tx-4', '--tx-head'];
  if (APPEAR.fg) {
    /* 背景色要从**当前生效的**主题里读 —— 不能写死，
       因为用户可能换了主题（或自定义了背景）。 */
    /* 背景色只用来**推灰阶**。取不到就退回深色底 ——
       宁可灰阶差一点，也不能因为取不到颜色就整个报错。 */
    var bg = '#0d1117';
    try {
      var cs = (typeof getComputedStyle === 'function') ? getComputedStyle(b) : null;
      if (cs && cs.getPropertyValue) bg = cs.getPropertyValue('--bg').trim() || bg;
    } catch (e) {}
    var rgb = hex2rgb(bg);
    var fg = hex2rgb(APPEAR.fg);
    var 混 = function (k) { return rgb2hex(mix(fg, rgb, k).map(Math.round)) };
    b.style.setProperty('--tx', APPEAR.fg);
    b.style.setProperty('--tx-head', 混(0.06));
    b.style.setProperty('--tx-2', 混(0.30));
    b.style.setProperty('--tx-3', 混(0.50));
    b.style.setProperty('--tx-4', 混(0.68));
  } else {
    灰.forEach(function (k) { b.style.removeProperty(k); });
  }
}

function applyAppearance() {
  document.body.setAttribute('data-theme', APPEAR.theme);
  /* 自定义配色：把推导出来的变量写成**行内变量**。
     行内变量的优先级高于任何选择器，所以不用去和 CSS 里的
     body[data-theme="..."] 打架 —— 切回预设主题时清掉就行。 */
  var keys = Object.keys(CUSTOM_VARS);
  if (APPEAR.theme === 'custom') {
    var pal = derivePalette(APPEAR.custom.bg, APPEAR.custom.card, APPEAR.custom.accent);
    Object.keys(pal).forEach(function (k) {
      CUSTOM_VARS[k] = true;
      document.body.style.setProperty(k, pal[k]);
    });
  } else {
    keys.forEach(function (k) { document.body.style.removeProperty(k); });
    CUSTOM_VARS = {};
  }
  /* ---------------- 排版 ---------------- */
  applyType();

  var s = APPEAR.skin;
  var el = document.getElementById('skin');
  if (!el) return;
  /* 图片地址从皮肤表来 —— 不是内嵌的 dataUrl 了 */
  var 址 = 皮肤图址();
  if (址) {
    document.body.setAttribute('data-skin', 'on');
    el.style.backgroundImage = 'url(' + 址 + ')';
    el.style.filter = 'blur(' + s.blur + 'px)';
    el.style.opacity = String(0.30 + (s.show / 100) * 0.70);
    el.style.transform = 'translate(' + s.x + 'px,' + s.y + 'px) scale(1.12)';
    document.body.style.setProperty('--skin-alpha', String(Math.max(0.12, 1 - (s.show / 100) * 0.82)));
  } else {
    document.body.removeAttribute('data-skin');
    el.style.backgroundImage = '';
    document.body.style.removeProperty('--skin-alpha');
  }
}

function resetAppearance() {
  APPEAR.theme = 'white';
  APPEAR.skin = Object.assign({}, SKIN_DEFAULT);
  /* 也告诉服务端 —— 不然刷新一下又回到刚才那套 */
  告诉服务端用哪套('');
  var f = document.getElementById('skin-file');
  if (f) f.value = '';
  saveAppearance();
  applyAppearance();
}

/* ---------- 图片缩放：避免塞爆 localStorage ---------- */
function downscaleImage(img, 保留透明) {
  var MAX = 2560;
  var w = img.naturalWidth || img.width;
  var hh = img.naturalHeight || img.height;
  var k = Math.min(1, MAX / Math.max(w, hh));
  var c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(hh * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  /* **立绘必须留住透明背景。** 原来一律转 JPEG（0.85），PNG 的透明区
     会被画成黑色 —— 前端舞台上立绘成了一个黑方块（2026-10-19 真机抓到）。
     调用方明确要求保留透明时才用 PNG；皮肤 / 主图等仍走 JPEG（小得多）。 */
  return 保留透明 === true ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85);
}

function skinMsg(text, bad) {
  var el = document.getElementById('skin-msg');
  if (!el) return;
  el.textContent = text;
  el.style.color = bad ? '#f0a0a8' : '#86efac';
}

/* ============================================================
   **传一张皮肤图上去。**
   ------------------------------------------------------------
   图片走服务端存到 skins/ 里 —— 不再塞 localStorage。

   传之前**先缩一下**：原图可能 4000px，铺满屏幕当背景根本用不上，
   白白占几 MB。缩到 2560 宽已经够任何屏幕了。

   给了 id 就是「填进内置那个槽」（写 1.png … 4.png），
   没给就是新加一套。
   ============================================================ */
function pickSkinFile(file, 填哪套) {
  if (!file) return;
  skinMsg('正在处理图片…', false);
  var fr = new FileReader();
  fr.onload = function () {
    var img = new Image();
    img.onload = function () {
      var 数据;
      try { 数据 = downscaleImage(img) }
      catch (e) { skinMsg('处理失败：' + e.message, true); return }
      skinMsg('正在上传…', false);
      fetch('/api/skins', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 动作: '上传', dataUrl: 数据,
          名: 填哪套 ? '' : (file.name || '').replace(/\.[^.]+$/, '').slice(0, 24),
          id: 填哪套 || '' })
      }).then(function (r) { return r.json() }).then(function (d) {
        if (!d.ok) { skinMsg('存不上：' + d.error, true); return }
        SKINS = d.皮肤 || [];
        SKINS_读过了 = true;
        APPEAR.skin.id = d.当前 || '';
        /* 第一次用这套就把模糊度归位 —— 上一套调过的值套到新图上多半不合适 */
        APPEAR.skin.blur = 10;
        APPEAR.skin.show = 45;
        APPEAR.skin.x = 0;
        APPEAR.skin.y = 0;
        saveAppearance();
        applyAppearance();
        render();
        skinMsg('已经存到磁盘上了。换浏览器、清缓存都还在。', false);
      }).catch(function (e) { skinMsg('上传失败：' + e.message, true) });
    };
    img.onerror = function () { skinMsg('这张图读不出来', true); };
    img.src = fr.result;
  };
  fr.onerror = function () { skinMsg('文件读取失败', true); };
  fr.readAsDataURL(file);
}

/* ---------- 示例皮肤：不用准备图片也能看到效果 ---------- */
function demoSkin() {
  var c = document.createElement('canvas');
  c.width = 1600; c.height = 900;
  var g = c.getContext('2d');
  var grd = g.createLinearGradient(0, 0, 1600, 900);
  grd.addColorStop(0, '#1b1040');
  grd.addColorStop(0.45, '#3f5fa8');
  grd.addColorStop(0.78, '#c96f9b');
  grd.addColorStop(1, '#f0a35e');
  g.fillStyle = grd; g.fillRect(0, 0, 1600, 900);
  for (var i = 0; i < 320; i++) {
    g.fillStyle = 'rgba(255,255,255,' + (0.12 + Math.random() * 0.7).toFixed(2) + ')';
    g.beginPath();
    g.arc(Math.random() * 1600, Math.random() * 900, Math.random() * 2.4, 0, 6.2832);
    g.fill();
  }
  return c.toDataURL('image/jpeg', 0.86);
}

/* ---------- 外观页 ---------- */
function appearSlider(key, label, value, min, max, unit, hint) {
  return '<div class="prow"><div class="prow-top"><span class="prow-name">' + label + '</span>' +
    '<span class="prow-val" style="color:var(--accent-tx)">' + value + unit + '</span></div>' +
    '<input type="range" data-skin-key="' + key + '" min="' + min + '" max="' + max + '" step="1" value="' + value + '">' +
    '<div class="prow-range">可取 ' + min + ' – ' + max + ' ' + unit + (hint ? '　·　' + hint : '') + '</div></div>';
}

function renderAppearance() {
  if (STATE.mode !== 'appearance') return;
  var el = document.getElementById('appearance');
  var h = '';

  h += '<div class="phead">外观 · 主题与皮肤</div>';

  h += '<div class="pcard"><div class="pcard-title">主色调<span class="pcard-sub">点一下立刻换</span></div>';
  h += '<div class="theme-row">';
  THEMES.forEach(function (t) {
    h += '<button class="theme-card' + (APPEAR.theme === t.id ? ' on' : '') + '" data-theme-pick="' + t.id + '">';
    h += '<span class="theme-swatch">' + t.swatch.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span>';
    h += '<b>' + t.label + '</b><span class="theme-desc">' + t.desc + '</span>';
    h += '</button>';
  });
  h += '</div></div>';

  /* ============================================================
     字体 / 字号 / 字色
     ------------------------------------------------------------
     和「主色调」分开两块：**配色管好不好看，排版管读起来累不累。**
     混在一起的话，用户想调字号得先在一堆颜色里找。
     ============================================================ */
  h += '<div class="pcard"><div class="pcard-title">字体' +
    '<span class="pcard-sub">选一个你看得惯的</span></div>';
  h += '<div class="seg">';
  FONTS.forEach(function (f) {
    h += '<button class="seg-btn' + (APPEAR.font === f.id ? ' on' : '') + '" data-font="' + f.id + '"' +
      ' style="font-family:' + f.css + '">' + f.label + '</button>';
  });
  h += '</div>';
  /* 预览：用**当前选中的字号**渲染一小段真内容，
     这样"换字体"和"换字号"的效果能一起看到。 */
  {
    var 预览体 = FONTS.filter(function (x) { return x.id === APPEAR.font; })[0] || FONTS[0];
    var 预览号 = SIZES.filter(function (x) { return x.id === APPEAR.size; })[0] || SIZES[1];
    h += '<div class="type-prev" style="font-family:' + 预览体.css + ';font-size:' + 预览号.base + 'px;line-height:' + 预览号.行 + '">' +
      '<b>守灯人阿澈</b><span>那个总在日落前二十分钟到塔上的人。</span></div>';
  }
  h += '</div>';

  h += '<div class="pcard"><div class="pcard-title">字号和字色' +
    '<span class="pcard-sub">整个界面一起变 —— 间距也会跟着缩放</span></div>';
  h += '<div class="sizerow">';
  SIZES.forEach(function (s) {
    h += '<button class="size-btn' + (APPEAR.size === s.id ? ' on' : '') + '" data-size="' + s.id + '">' +
      '<b style="font-size:' + (10 + s.base * 0.55).toFixed(1) + 'px">A</b>' +
      '<span>' + s.label + '</span>' +
      '<em>' + s.base + 'px</em>' +
      '</button>';
  });
  h += '</div>';
  /* 字重（加粗）。**放在字号旁边** —— 它俩都是「读起来累不累」。 */
  h += '<div class="weightrow"><span class="weightlab">字重' +
    qtip('w-about', '为什么中文只有两档看得出区别',
      '这一项只改<b>正文那一层</b>的字重 —— 标题本来就粗，不受影响。<br><br>' +
    '微软雅黑、苹方这些中文字体一般<b>只带 Regular 和 Bold 两套字形</b>，' +
    '所以「略粗」（500）在中文里多半和「正常」长得一样，' +
    '浏览器会把它归到最接近的那一套。' +
    '换成等宽或者西文字体时能看出差别。<br><br>' +
    '这不是没生效 —— 是字体本身只有那么几套字。') + '</span>';
  WEIGHTS.forEach(function (w) {
    h += '<button class="weight-btn' + (APPEAR.weight === w.id ? ' on' : '') + '" data-weight="' + w.id + '"' +
      ' style="font-weight:' + w.v + '">' + w.label + '</button>';
  });
  h += '</div>';
  /* ============================================================
     输入框大小（原在开场白页，现归到本机工作台外观）
     ------------------------------------------------------------
     这是**你看着舒服**的事，不是卡设定：只存本机、不进卡、不写模板。
     档位表与按钮复用 openings.js 的同一份实现；开场页直接按选中值渲染。
     点击由 app.js 的 data-op-size 委托统一处理（存 eleckoi.opRows）。
     ============================================================ */
  if (typeof opSizeControlsHTML === 'function') {
    h += '<div class="opsize" style="margin:12px 0 0"><span>输入框大小</span>' +
      opSizeControlsHTML() +
      '<em>管开场白页那两个框 —— 只在本机记着，不进卡</em></div>';
  }
  {
    /* **要有守卫** —— 和上面 378 行那个同一个道理：
       测试环境（Node）里没有 getComputedStyle，没守卫就整个外观页渲染失败。 */
    var 现色 = APPEAR.fg || ((typeof getComputedStyle === 'function')
      ? (getComputedStyle(document.body).getPropertyValue('--tx').trim() || '#e6edf3')
      : '#e6edf3');
    h += '<label class="cst-row"><span class="cst-lab">正文颜色<em>' +
      (APPEAR.fg ? '现在用的是你选的颜色' : '没设过 —— 跟随主题') + '</em></span>' +
      '<input type="color" class="cst-in" id="fg-in" value="' + 现色 + '">' +
      (APPEAR.fg ? '<button class="mini" id="fg-reset" title="恢复成主题自带的字色">恢复</button>' : '') +
      '</label>';
    h += '<div class="pcard-sub" style="margin-top:6px">' +
      '灰阶（提示文字、次要信息）会拿你选的颜色和背景自动混出来，不用一个个调。</div>';
  }
  h += '</div>';

  /* 自定义配色：只挑三个，其余按对比度推导。
     选「自定义」之后才展开 —— 没选的时候不占地方。 */
  if (APPEAR.theme === 'custom') {
    var cc = APPEAR.custom;
    var derived = derivePalette(cc.bg, cc.card, cc.accent);
    h += '<div class="pcard"><div class="pcard-title">自定义配色' +
      '<span class="pcard-sub">只挑三个，其余按对比度自动算 —— 保证说明框和步骤卡看得见界限</span></div>';
    [['bg', '底色', '最底下一层'], ['card', '卡片', '条目、面板的底色'], ['accent', '强调色', '按钮、链接、选中的东西']]
      .forEach(function (x) {
        h += '<label class="cst-row"><span class="cst-lab">' + x[1] + '<em>' + x[2] + '</em></span>' +
          '<input type="color" class="cst-in" data-cst="' + x[0] + '" value="' + cc[x[0]] + '">' +
          '<code class="cst-hex">' + cc[x[0]] + '</code></label>';
      });
    h += '<div class="cst-preview">';
    [['--bg-card', '卡片'], ['--bg-note', '说明框'], ['--bg-step', '步骤卡'], ['--accent', '强调']]
      .forEach(function (p) {
        h += '<span class="cst-chip" style="background:' + derived[p[0]] + '">' + p[1] + '</span>';
      });
    h += '</div>';
    h += '<div class="pcard-sub" style="margin-top:8px">' +
      '这三个色块是用你挑的颜色算出来的 —— 说明框会偏暖、步骤卡会亮一档，和卡片拉开对比度。</div>';
    h += '<div class="cst-act"><button class="run-btn ghost" id="cst-reset">恢复默认</button></div>';
    h += '</div>';
  }

  /* ============================================================
     **皮肤：一排卡片，点一下就换。**
     ------------------------------------------------------------
     用户：「作者在外观处上传图片能保存起来，用于皮肤，
           制卡的默认皮肤为这 4 个」

     内置那 4 套图**得作者自己点一下放进去** ——
     我没法从粘在对话里的图里取出字节。所以没图的那套显示成虚线格子，
     点它就是「把这张放进去」。

     有图的：点一下就用它。边上一个小按钮「配主题」，
     是把这套图的主色写进自定义配色 —— 图和底色不打架。
     ============================================================ */
  /* 当前那套的详细信息 */
  var 当前 = 皮肤(APPEAR.skin.id);

  h += '<div class="pcard"><div class="pcard-title">皮肤' +
    '<span class="pcard-sub">点一下就换。图片存在磁盘上，换浏览器、清缓存都还在。</span></div>';

  if (!SKINS_读过了) h += '<div class="pnote">正在读皮肤列表…</div>';

  h += '<div class="skin-grid">';
  /* 「不用图片」也要占一格 —— 不然换回去得靠猜 */
  h += '<div class="sk' + (!APPEAR.skin.id ? ' on' : '') + '" data-sk="">' +
    '<div class="sk-img sk-none"><span>不用<br>图片</span></div>' +
    '<div class="sk-nm">纯色</div></div>';

  SKINS.forEach(function (s) {
    var 在用 = s.id === APPEAR.skin.id;
    h += '<div class="sk' + (在用 ? ' on' : '') + '" data-sk="' + esc(s.id) + '"' +
      ' title="' + esc(s.说明 || s.名) + '">';
    if (s.有图) {
      h += '<div class="sk-img" style="background-image:url(/skins/' + encodeURIComponent(s.文件) + ')"></div>';
    } else {
      /* 没图 —— 点它就是「把图放进去」 */
      h += '<div class="sk-img sk-空"><span>还没放图</span>' +
        '<b>' + esc(s.文件) + '</b></div>';
    }
    h += '<div class="sk-nm">' + esc(s.名) + (s.内置 ? '' : ' <em>我传的</em>') + '</div>';
    if (s.配色) {
      h += '<div class="sk-pal">' + ['bg', 'card', 'accent'].map(function (k) {
        return '<i style="background:' + esc(s.配色[k]) + '"></i>';
      }).join('') + '</div>';
    }
    h += '</div>';
  });
  h += '</div>';

  h += '<div class="skin-row">';
  h += '<button class="run-btn ghost" id="skin-pick">传一张新的…</button>';
  if (当前 && !当前.内置) h += '<button class="danger-btn" id="skin-del" data-del="' + esc(当前.id) + '">删掉这套</button>';
  h += '<input type="file" id="skin-file" accept="image/*" style="display:none">';
  /* 填内置槽用的那个 input —— 和「传新的」分开，免得搞混填哪 */
  h += '<input type="file" id="skin-file2" accept="image/*" style="display:none">';
  h += '<span class="pnote" id="skin-msg" style="margin:0"></span>';
  h += '</div>';

  if (当前) {
    h += '<div class="skin-preview">';
    h += '<div class="skin-thumb" style="background-image:url(' + (当前.有图 ? ('/skins/' + encodeURIComponent(当前.文件)) : '') + ')">' +
      '<span class="skin-thumb-note">' + esc(当前.名) + (当前.有图 ? '' : '（还没放图）') + '</span></div>';
    if (当前.配色) {
      h += '<button class="run-btn ghost" id="skin-theme" style="margin:0 0 10px">' +
        '把主题换成配这套图的颜色</button>';
    }
    h += '</div>';
    h += appearSlider('blur', '模糊度', APPEAR.skin.blur, 0, 40, 'px', '越大越柔，字更清楚');
    h += appearSlider('show', '显眼度', APPEAR.skin.show, 0, 100, '%', '越大图越明显，内容会越透');
    h += appearSlider('x', '左右移动', APPEAR.skin.x, -400, 400, 'px', '往右是正数');
    h += appearSlider('y', '上下移动', APPEAR.skin.y, -400, 400, 'px', '往下是正数');
  } else {
    h += '<div class="pnote">现在是纯色底。点上面任意一张图就换上它。</div>';
  }

  if (SKINS.length && SKINS.some(function (s) { return s.内置 && !s.有图 })) {
    h += '<div class="pnote" style="margin-top:10px">上面带虚线的几格是**内置的 4 套**，' +
      '图还没放。点一格、选一张图就行 —— 会存成它标出来的那个文件名，以后一直用这套。</div>';
  }

  h += '<button class="reset-btn" id="appearance-reset" style="margin-top:16px">恢复默认外观</button>';
  h += '</div>';
  /* **必须写回去。**
     这一段原来是「自定义皮肤」那块收尾 —— 换皮肤 UI 的时候
     把 el.innerHTML = h 一起换掉了，于是整个外观页画不出来（h 算完就扔了）。
     页面不报错，只是空的。 */
  el.innerHTML = h;
}

/* ---------- 事件 ---------- */
document.addEventListener('click', function (ev) {
  var t = 命中按钮(ev.target);
  /* 主题卡里也有 <span>/<b>/<i>，同样必须用 closest */
  var pickEl = t.closest ? t.closest('[data-theme-pick]') : null;
  if (pickEl) {
    APPEAR.theme = pickEl.getAttribute('data-theme-pick');
    saveAppearance(); applyAppearance(); render();
    return;
  }
  /* ---------- 皮肤 ---------- */
  /* 点一张卡片：用它 */
  /* ============================================================
     **点一张卡片：用它。**
     ------------------------------------------------------------
     这里原来写的是 `t.getAttribute('data-sk')` —— 而 `t` 是
     `命中按钮()` 的产物，那个函数**只往上找到 <button>**。
     皮肤卡是 `<div class="sk">`，不是按钮 ——
     于是点卡片里的**图**或**名字**时，t 还停在那张 `<img>` 上，
     `data-sk` 读出来是 null，整个分支进不去。

     现象就是用户说的：「怎么点不了皮肤？」
     **点卡片的空白边儿上有反应，点中间那张图反倒没反应。**

     换成 closest('[data-sk]') —— 从哪儿点都能找到那张卡片。
     ============================================================ */
  var 皮肤格 = t.closest ? t.closest('[data-sk]') : null;
  if (皮肤格) {
    var 挑 = 皮肤格.getAttribute('data-sk') || '';
    APPEAR.skin.id = 挑;
    APPEAR.skin.blur = 10;
    APPEAR.skin.show = 45;
    APPEAR.skin.x = 0;
    APPEAR.skin.y = 0;
    saveAppearance();
    applyAppearance();
    render();
    /* 没图的那几格 —— 点了是让它选图填进去，不是「用它」。
       **这一次点击不能是沉默的**：没图却什么都不弹的话，
       作者只会觉得「点了没反应」。 */
    var 那套 = 皮肤(挑);
    if (那套 && !那套.有图) {
      var f2 = document.getElementById('skin-file2');
      if (f2) { f2.setAttribute('data-填', 挑); f2.click(); }
      else skinMsg('这个格子还没放图 —— 但页面上的选文件框不在了，刷新一下再试', true);
    }
    /* 同时告诉服务端 —— 换端口/换浏览器也跟着走 */
    告诉服务端用哪套(挑);
    return;
  }
  if (t.id === 'skin-pick') {
    var f = document.getElementById('skin-file');
    if (f) { f.removeAttribute('data-填'); f.click(); }
    return;
  }
  if (t.id === 'skin-del') {
    var 删 = t.getAttribute('data-del');
    if (!删) return;
    if (!window.confirm('删掉这套皮肤？\n\n它存在磁盘上的那张图也会一起删掉。')) return;
    fetch('/api/skins', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 动作: '删掉', id: 删 }) })
      .then(function (r) { return r.json() })
      .then(function (d) {
        if (!d.ok) { skinMsg(d.error, true); return }
        SKINS = d.皮肤 || [];
        APPEAR.skin.id = d.当前 || '';
        saveAppearance(); applyAppearance(); render();
      });
    return;
  }
  /* 把主题换成配这套图的颜色 */
  if (t.id === 'skin-theme') {
    var 现 = 皮肤(APPEAR.skin.id);
    if (现 && 现.配色) {
      APPEAR.custom = Object.assign({}, CUSTOM_DEFAULT, 现.配色);
      APPEAR.theme = 'custom';
      saveAppearance(); applyAppearance(); render();
      skinMsg('主题也换了 —— 想让图和底色分开，去上面「自定义配色」调。', false);
    }
    return;
  }
  /* 字体 / 字号 —— 点一下就换，整页重绘。
     重绘是对的：换了字号，很多地方的高度都变了，不重绘会错位。 */
  var fontEl = t.closest ? t.closest('[data-font]') : null;
  if (fontEl) {
    APPEAR.font = fontEl.getAttribute('data-font');
    saveAppearance(); applyAppearance(); render();
    return;
  }
  var sizeEl = t.closest ? t.closest('[data-size]') : null;
  if (sizeEl) {
    APPEAR.size = sizeEl.getAttribute('data-size');
    saveAppearance(); applyAppearance(); render();
    return;
  }
  /* ============================================================
     字重（加粗）
     ------------------------------------------------------------
     **这里错过一次。** 我把它插进了上面那个 `if (sizeEl) {` 里面 ——
     点字重按钮时 sizeEl 是 null，那个 if 进不去，所以整个 handler
     永远不执行：点了没反应，--fw 还是 400。
     以后往事件委托里插东西，**要插在 `if (...) { }` 的花括号外面**。
     ============================================================ */
  var wEl = t.closest ? t.closest('[data-weight]') : null;
  if (wEl) {
    APPEAR.weight = wEl.getAttribute('data-weight');
    saveAppearance(); applyAppearance(); render();
    return;
  }
  /* 字色恢复成主题自带 —— **清掉而不是设成某个颜色**，
     因为不同主题的字色不一样，"恢复"要跟着主题走。 */
  if (t.id === 'fg-reset') {
    APPEAR.fg = '';
    saveAppearance(); applyAppearance(); render();
    return;
  }
  if (t.id === 'appearance-reset') { resetAppearance(); render(); return; }
});

/* 字色：**拖的时候只上色、不重绘** ——
   重绘会把 input[type=color] 换掉，正在拖的取色器就断了。
   （和自定义配色那个是同一条：值存下来、颜色立刻变，面板不动。） */
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.id === 'fg-in') {
    APPEAR.fg = ev.target.value;
    applyType();
  }
});

document.addEventListener('change', function (ev) {
  var t = 命中按钮(ev.target);
  if (t.id === 'fg-in') {
    APPEAR.fg = t.value;
    saveAppearance(); applyType(); render();
    return;
  }
  if (t.id === 'skin-file') { pickSkinFile(t.files && t.files[0], t.getAttribute('data-填')); return; }
  /* 填内置那个槽用的 —— data-填 上写着填哪一套 */
  if (t.id === 'skin-file2') {
    var 填 = t.getAttribute('data-填');
    pickSkinFile(t.files && t.files[0], 填);
    t.removeAttribute('data-填');
    return;
  }
  if (t.getAttribute && t.getAttribute('data-skin-key')) {
    APPEAR.skin[t.getAttribute('data-skin-key')] = parseFloat(t.value);
    saveAppearance(); applyAppearance(); render();
  }
});

document.addEventListener('input', function (ev) {
  var t = 命中按钮(ev.target);
  var k = t.getAttribute && t.getAttribute('data-skin-key');
  if (!k) return;
  APPEAR.skin[k] = parseFloat(t.value);
  applyAppearance();
  var v = t.parentNode.querySelector('.prow-val');
  if (v) v.textContent = t.value + (k === 'blur' ? 'px' : (k === 'x' || k === 'y' ? 'px' : '%'));
});

loadAppearance();

try {
  location.hash.replace(/^#/, '').split('/').forEach(function (p) {
    if (THEMES.some(function (t) { return t.id === p; })) APPEAR.theme = p;
    /* demoskin 那个 hash 参数没了 —— 示例图是画在 canvas 上的，
       塞不进「存磁盘」这套。现在内置有 4 套真图（放了就有）。 */
  });
} catch (e) {}

applyAppearance();

/* **皮肤表要从服务端读。**
   读回来才知道「当前用哪套」—— 那是存在磁盘上的，
   不读的话换端口/换浏览器就回到默认。 */
载入皮肤();

/* **外观设置也要从服务端读一次。**
   localStorage 那份可能在别的端口、别的浏览器里 —— 那份更权威。
   读回来要重画，不然界面还是旧配色。 */
载入外观(function () { try { render() } catch (e) {} });
