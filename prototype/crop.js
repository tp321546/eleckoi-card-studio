/* ============================================================
   crop.js · 图片调整对话框
   ------------------------------------------------------------
   用户：「选择图片后，弹出一个对话框，给制卡者一个图片调整的范围。
          可旋转，可镜像，要有一键还原。」

   **为什么非得把变换烙进图片里，而不是记下来。**
   ------------------------------------------------------------
   卡里一个头像只存**一个文件路径** —— 没有地方放「旋转 90 度」
   这种参数（导出字段白名单里没有，ElecKoi 也不认）。
   所以这里用 canvas：你调好之后，**当场把结果画成一张新图**再上传。
   卡里拿到的就是已经摆正的那张，ElecKoi 和别的工具读它都不用额外处理。

   **预览就是最终结果。**
   预览用的 canvas 和输出用的是同一段绘制代码 ——
   所见即所得不是靠「两处代码保持一致」，是根本没有第二处。
   ============================================================ */

var CROP = null;   /* 当前打开的那个对话框的状态 */

/* ============================================================
   两档裁剪 —— **参数是从 ElecKoi 的调用点抄来的**
   ------------------------------------------------------------
   ElecKoi 的 AvatarCropModal 有两组默认值，它在
   eleckoi-page-settings.js 里这样调（逐字）：

     portrait（矩形头像）
       cropWidth 210  cropHeight 280  cropRadius "12px"
       outputShape "portrait"

     shared（圆形与方形）
       cropWidth 250  cropHeight 250  cropRadius "8px"
       showCircleGuide true  outputShape "square"

   也就是：**矩形是 3:4，圆形/方形是 1:1。**
   （210:280 约下来正好 3:4；250:250 是方的。）

   **为什么要分两档、为什么比例要跟它一样。**
   卡里那张图会被 ElecKoi 当三个头像用：
     avatar.portrait 封面立绘 —— 长方形
     avatar.circle   圆形头像
     avatar.square   方形头像
   比例不对的话，ElecKoi 拿到之后还得再裁一次，
   **它裁是居中裁的** —— 你自己摆的构图就白摆了。

   所以：比例和它一致 → 它不用再裁 → 你看到的和玩家看到的一样。
   ============================================================ */
var CROP_PRESETS = {
  /* 矩形：封面立绘。跟 ElecKoi 的 portrait 一档 */
  portrait: {
    label: '封面立绘（矩形）',
    step: 2, total: 2, ok: '保存',
    hint: '封面立绘是长方形（3:4）。圆形和方形头像会从这张图上再取中间那块。',
    W: 240, H: 320,          /* 3:4，和 ElecKoi 的 210×280 同比 */
    OUT: 640,                 /* 输出：长边 640 */
    radius: 8,
    circle: false,
    sub: '封面立绘（矩形）'
  },
  /* 圆形与方形：跟 ElecKoi 的 shared 一档 */
  shared: {
    label: '圆形与方形',
    step: 1, total: 2, ok: '下一步',
    hint: '圆形头像和方形头像都用这一张 —— 圆形会把四个角切掉，重要的东西留在圈里。',
    W: 300, H: 300,          /* 1:1，和 ElecKoi 的 250×250 同比 */
    OUT: 640,
    radius: 10,
    circle: true,
    sub: '圆形头像 · 方形头像'
  }
};

/* 按目标画布尺寸摆好一张图（预览和输出都调它） */
/* ============================================================
   按目标画布尺寸摆好一张图
   ------------------------------------------------------------
   **预览 300、输出 640，所以偏移量必须按比例缩放。**
   我第一版把 st.ox 直接当像素用 —— 预览里拖到边上的图，
   导出之后只挪了不到一半的位置（640/300 ≈ 2.13 倍）。
   预览和输出就是从这里开始分家的，靠这条 k 补回来。

   st.ox / st.oy 的单位统一是**预览画布（CROP.W）的像素**。
   ============================================================ */
function cropDraw(ctx, img, st, TW, TH) {
  /* 预览和输出尺寸不一样，所以要按比例缩放偏移量。
     现在两档的比例不同（3:4 和 1:1），所以**宽高各自算各自的 k**。 */
  var kx = TW / ((CROP && CROP.W) || TW);
  var ky = TH / ((CROP && CROP.H) || TH);
  var 转过 = (Math.round(st.rot / 90) % 2) !== 0;
  var iw = 转过 ? img.height : img.width;
  var ih = 转过 ? img.width  : img.height;
  /* 底：先放大到刚好铺满目标框（cover），再乘用户的缩放 */
  var 底 = Math.max(TW / iw, TH / ih);
  var s = 底 * st.zoom;
  ctx.save();
  ctx.translate(TW / 2 + st.ox * kx, TH / 2 + st.oy * ky);
  ctx.rotate(st.rot * Math.PI / 180);
  ctx.scale(st.flipH ? -1 : 1, st.flipV ? -1 : 1);
  ctx.drawImage(img, -img.width * s / 2, -img.height * s / 2, img.width * s, img.height * s);
  ctx.restore();
}

function cropReset() {
  CROP.st.zoom = 1; CROP.st.ox = 0; CROP.st.oy = 0;
  CROP.st.rot = 0; CROP.st.flipH = false; CROP.st.flipV = false;
}

/* 画预览 + 同步控件显示 */
function cropPaint() {
  if (!CROP) return;
  var cv = document.getElementById('crop-cv');
  if (!cv) return;
  var ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  /* 棋盘底 —— 让透明区域看得出来 */
  var 格 = 10;
  for (var y = 0; y < cv.height; y += 格) {
    for (var x = 0; x < cv.width; x += 格) {
      ctx.fillStyle = (((x / 格) + (y / 格)) % 2) ? '#2a2f38' : '#232830';
      ctx.fillRect(x, y, 格, 格);
    }
  }
  try { cropDraw(ctx, CROP.img, CROP.st, cv.width, cv.height); } catch (e) {}
  /* 控件回显 */
  var z = document.getElementById('crop-zoom');
  if (z) z.value = String(CROP.st.zoom);
  var zv = document.getElementById('crop-zoom-v');
  if (zv) zv.textContent = Math.round(CROP.st.zoom * 100) + '%';
  var rv = document.getElementById('crop-rot-v');
  if (rv) rv.textContent = ((CROP.st.rot % 360) + 360) % 360 + '°';
  [['crop-fh', 'flipH'], ['crop-fv', 'flipV']].forEach(function (p) {
    var b = document.getElementById(p[0]);
    if (b) b.classList.toggle('on', !!CROP.st[p[1]]);
  });
}

/* 图片能移动的范围：不让用户把图拖出去露出空白 */
function cropClamp() {
  var st = CROP.st, img = CROP.img;
  var 转过 = (Math.round(st.rot / 90) % 2) !== 0;
  var iw = 转过 ? img.height : img.width;
  var ih = 转过 ? img.width  : img.height;
  var s = Math.max(CROP.W / iw, CROP.H / ih) * st.zoom;
  /* 图比框大多少，最多就能往那边拖多少（一半，因为以中心对齐） */
  var 余x = Math.max(0, (iw * s - CROP.W) / 2);
  var 余y = Math.max(0, (ih * s - CROP.H) / 2);
  st.ox = Math.max(-余x, Math.min(余x, st.ox));
  st.oy = Math.max(-余y, Math.min(余y, st.oy));
}

/* 输出：把摆好的那张画成真正的图 */
/* 输出：把摆好的那张画成真正的图。
   **长边固定 OUT，另一边按裁剪框的比例推** —— 3:4 的那档出来就是 480×640。
   用 PNG（和 ElecKoi 一样，它 toBlob 也写的 image/png）：
   圆形那档以后如果要真切成圆的，PNG 有透明通道，JPEG 没有。 */
function cropExport() {
  var k = CROP.OUT / Math.max(CROP.W, CROP.H);
  var W = Math.round(CROP.W * k), H = Math.round(CROP.H * k);
  var c = document.createElement('canvas');
  c.width = W; c.height = H;
  cropDraw(c.getContext('2d'), CROP.img, CROP.st, W, H);
  return c.toDataURL('image/png');
}

function cropClose(结果) {
  var d = document.getElementById('crop-mask');
  if (d && d.parentNode) d.parentNode.removeChild(d);
  var 回 = CROP && CROP.done;
  CROP = null;
  if (回) 回(结果 || null);
}

/* ============================================================
   打开对话框
   ------------------------------------------------------------
   file 可以是 File，也可以是 dataUrl 字符串。
   返回 Promise：确定 → 图片的 dataUrl；取消 → null。
   ============================================================ */
/* ============================================================
   打开裁剪对话框（一次一档）
   ------------------------------------------------------------
   档位按 ElecKoi 的两种模式分（见上面 CROP_PRESETS）。
   返回 Promise：保存 → dataUrl；取消 → null。
   ============================================================ */
function openCrop(file, opts) {
  opts = opts || {};
  var 档 = CROP_PRESETS[opts.mode] || CROP_PRESETS.portrait;
  if (opts.W) 档 = Object.assign({}, 档, { W: opts.W, H: opts.H });
  var 标题 = opts.title || 档.label;
  return new Promise(function (回) {
    function 起(dataUrl) {
      var img = new Image();
      img.onload = function () {
        CROP = { img: img, W: 档.W, H: 档.H, OUT: 档.OUT || 640, done: 回,
          st: { zoom: 1, ox: 0, oy: 0, rot: 0, flipH: false, flipV: false } };
        var mask = document.createElement('div');
        mask.id = 'crop-mask';
        mask.className = 'crop-mask';
        /* 画布尺寸跟着档位走 —— 矩形那档是 3:4，不然预览区会变形 */
        var 画 = '<canvas id="crop-cv" width="' + 档.W + '" height="' + 档.H + '"></canvas>';
        var 格 = '<div class="crop-grid" style="' +
          '--cw:' + 档.W + 'px;--ch:' + 档.H + 'px"></div>';
        /* 圆形参考线只在「圆形与方形」那档出现 —— 矩形那档画个圈没有意义 */
        var 圈 = 档.circle
          ? '<div class="crop-circle" style="--cw:' + 档.W + 'px;--ch:' + 档.H + 'px"' +
            ' title="圆形头像会按这个圈裁 —— 重要的东西留在圈里"></div>'
          : '';
        /* 舞台的宽高比要和裁剪框一致，不然三分线对不上 */
        mask.innerHTML =
          '<div class="crop-box" role="dialog" aria-label="' + esc(标题) + '" style="--cw:' + 档.W + 'px;--ch:' + 档.H + 'px">' +
            /* ============================================================
               标题栏：步骤指示 + 这一档叫什么
               ------------------------------------------------------------
               **步骤指示是必须的。** 两档连着走、界面长得一模一样 ——
               用户点完第一档的按钮、第二档弹出来，看着跟没反应一样，
               于是又点一下。他报的「点击确定需要点两下」就是这个。
               （ElecKoi 那边是两次独立操作，用户自己点两次「调整裁剪」，
                 所以它没这个问题 —— 我们连着走就必须说清走到哪了。）
               ============================================================ */
            '<div class="crop-head">' +
              (档.total > 1
                ? '<span class="crop-step"><i class="on"></i><i class="' +
                  (档.step >= 2 ? 'on' : '') + '"></i><em>' + 档.step + ' / ' + 档.total + '</em></span>'
                : '') +
              '<b>' + esc(标题) + '</b>' +
              (opts.crumb ? '<span class="crop-crumb">' + esc(opts.crumb) + '</span>' : '') +
            '</div>' +
            '<div class="crop-stage">' + 画 + 格 + 圈 + '</div>' +
            '<p class="crop-hint">' + esc(档.hint || '拖动图片调整位置，滚轮可缩放') + '</p>' +
            '<div class="crop-tools">' +
              /* 缩放条：**和 ElecKoi 一样的范围和步进**（1–3，0.01）。 */
              '<label class="crop-z"><span>缩放 <em id="crop-zoom-v">100%</em></span>' +
                '<input type="range" id="crop-zoom" min="1" max="3" step="0.01" value="1"></label>' +
              '<div class="crop-btns">' +
                '<button class="crop-b" id="crop-rot-l" title="向左旋转 90°" aria-label="向左旋转 90°">↺ <span>向左</span></button>' +
                '<button class="crop-b" id="crop-rot-r" title="向右旋转 90°" aria-label="向右旋转 90°">↻ <span>向右</span></button>' +
                '<span class="crop-rot-v" id="crop-rot-v">0°</span>' +
                '<button class="crop-b" id="crop-fh" title="左右镜像">⇋ <span>左右翻</span></button>' +
                '<button class="crop-b" id="crop-fv" title="上下镜像">⇵ <span>上下翻</span></button>' +
                '<button class="crop-b wide" id="crop-reset" title="全部还原">一键还原</button>' +
              '</div></div>' +
            '<div class="crop-foot"><span class="crop-note">' +
              '这一档是 <b>' + esc(档.sub || '') + '</b>。' +
              '保存的图会<b>直接画进文件</b>再存 —— 卡里只有一个图片路径，' +
              '放不下「转了多少度」这种参数。</span>' +
              '<button class="crop-cancel" id="crop-x2">取消</button>' +
              '<button class="crop-ok" id="crop-ok">' + esc(档.ok || '保存') + '</button></div>' +
          '</div>';
        document.body.appendChild(mask);
        cropPaint();
        /* --- 拖 --- */
        var cv = document.getElementById('crop-cv');
        var 拖 = null;
        cv.addEventListener('mousedown', function (ev) {
          拖 = { x: ev.clientX, y: ev.clientY, ox: CROP.st.ox, oy: CROP.st.oy };
          ev.preventDefault();
        });
        document.addEventListener('mousemove', 移);
        document.addEventListener('mouseup', 松);
        function 移(ev) {
          if (!拖 || !CROP) return;
          /* canvas 是逻辑像素，但可能被 CSS 缩放 —— 两个方向各算一次 */
          var r = cv.getBoundingClientRect();
          var 比x = cv.width / (r.width || cv.width);
          var 比y = cv.height / (r.height || cv.height);
          CROP.st.ox = 拖.ox + (ev.clientX - 拖.x) * 比x;
          CROP.st.oy = 拖.oy + (ev.clientY - 拖.y) * 比y;
          cropClamp(); cropPaint();
        }
        function 松() { 拖 = null; }
        /* --- 滚轮缩放 --- */
        cv.addEventListener('wheel', function (ev) {
          if (!CROP) return;
          ev.preventDefault();
          var d = ev.deltaY > 0 ? -0.06 : 0.06;
          CROP.st.zoom = Math.max(1, Math.min(3, CROP.st.zoom + d));
          cropClamp(); cropPaint();
        }, { passive: false });
        /* --- 按钮 --- */
        mask.addEventListener('click', function (ev) {
          var t = ev.target, id = t.id || (t.parentNode && t.parentNode.id) || '';
          if (!CROP) return;
          if (id === 'crop-x2') { 收工具(); cropClose(null); return; }
          if (id === 'crop-ok') { var 图 = cropExport(); 收工具(); cropClose(图); return; }
          if (id === 'crop-rot-l') { CROP.st.rot -= 90; cropClamp(); cropPaint(); return; }
          if (id === 'crop-rot-r') { CROP.st.rot += 90; cropClamp(); cropPaint(); return; }
          if (id === 'crop-fh')   { CROP.st.flipH = !CROP.st.flipH; cropPaint(); return; }
          if (id === 'crop-fv')   { CROP.st.flipV = !CROP.st.flipV; cropPaint(); return; }
          if (id === 'crop-reset'){ cropReset(); cropPaint(); return; }
        });
        var zz = document.getElementById('crop-zoom');
        if (zz) zz.addEventListener('input', function () {
          if (!CROP) return;
          CROP.st.zoom = Math.max(1, Math.min(3, Number(zz.value)));
          cropClamp(); cropPaint();
        });
        document.addEventListener('keydown', 键);
        function 键(ev) {
          if (!CROP) return;
          if (ev.key === 'Escape') { 收工具(); cropClose(null); }
          if (ev.key === 'Enter') { var 图 = cropExport(); 收工具(); cropClose(图); }
        }
        function 收工具() {
          document.removeEventListener('mousemove', 移);
          document.removeEventListener('mouseup', 松);
          document.removeEventListener('keydown', 键);
        }
      };
      img.onerror = function () { 回(null); };
      img.src = dataUrl;
    }
    if (typeof file === 'string') { 起(file); return; }
    var fr = new FileReader();
    fr.onload = function () { 起(String(fr.result)); };
    fr.onerror = function () { 回(null); };
    fr.readAsDataURL(file);
  });
}

/* ============================================================
   两档一起走
   ------------------------------------------------------------
   「统一管理」的做法：选一次图，按 ElecKoi 的两档各裁一次。
     ① 矩形 · 封面立绘（3:4）
     ② 圆形与方形（1:1）
   两次的图会存成两个文件，分别挂到 ElecKoi 的三个头像槽上
   （portrait / circle+square 共用第二张）。

   这样和 ElecKoi 的头像管理界面**一一对应**：
   它那边也是「矩形头像」和「圆形与方形」两块，各有一次裁剪。
   你在工作室裁好，进游戏就不用再裁。

   返回 { portrait, shared } —— 值是 dataUrl 或 null。
   两档都取消的话返回 null。
   ============================================================ */
async function openCropFlow(file) {
  var 二 = await openCrop(file, { mode: 'shared', crumb: '裁好之后接着裁封面立绘' });
  if (!二) return null;
  var 一 = await openCrop(二, { mode: 'portrait', crumb: '这是最后一步，保存后就存进卡里了' });
  if (!一) return null;
  return { portrait: 一, shared: 二 };
}

/* ============================================================
   只裁一档
   ------------------------------------------------------------
   给「重新裁一次」这种单独入口用 —— 用户只想改封面立绘，
   不该被迫把圆形那张也再走一遍。
   ============================================================ */
async function openCropOne(file, mode) {
  var 图 = await openCrop(file, { mode: mode });
  if (!图) return null;
  var k = mode === 'shared' ? 'avatar' : 'cover';
  var d = await STORE.uploadDataUrl(图, k);
  if (mode === 'shared') CARDINFO.avatarCircle = d.path;
  else CARDINFO.portrait = d.path;
  STORE.saveCard();
  render();
  return d.path;
}
