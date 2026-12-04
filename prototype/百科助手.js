/* ============================================================
   百科助手.js · 每页右下角的「AI 制卡助手」（Q125 → Q159 · 2026-10-31）
   ============================================================================
   作者原话（Q125）：

     「这个 ai 改造台（应该改名为 ai 制卡百科问答）不应该单独做在右边空白区域，
       并且始终都在屏幕右边不移动吗？就像个制卡助手一样，能自动回答制卡者的所有问题。」

   作者原话（Q159，说明 Q125 那版他根本没看见）：

     「而且，我要你做得 ai 制卡助手呢？每个页面的右边应该都有这么个可以始终
       悬浮在界面上的机器人图标，点一下就出一个对话框，可以直接在里面问
       和让 ai 帮忙修改。」

   Q159 改了两件事：
     ① **看得见**：Q125 做的是屏幕右边一条竖着的窄标签（「百科问答 ‹」），
        作者压根没注意到它存在。现在换成右下角 48px 的圆按钮，上面写「问 AI」，
        点开是 360×480 的对话框。
     ② **说清能不能改**：他要「问**和**让 ai 帮忙修改」。改卡的通道这一版只有
        一个 —— 造世界页的「AI 批量改造」（`造世界-改造台.js` + `改造台.js`，
        只能改造世界那份定义里的东西）。所以面板底部写一句实话，并且在
        `#world` 那一页给个按钮直接滚过去、把那一段展开。
        **不许**摆一个「让 AI 改」的输入框却不接逻辑 —— 那就是「显示成能改、
        其实改不了」，比不写更坏。

   这一层只做**界面 + 检索**，知识在 `制卡百科.js`：
     · 任何一页都在（`app.js` 每次 render 调一次 `挂()`，已经挂过就不再建）
     · 答不出来就明说「这个我还没有说明」，并给三条最接近的让作者点
     · **收起只有三条路**：点 ×、点面板外面、按 Esc。
       绝对没有 mouseleave / mouseout —— 作者为「鼠标一移开就没了」投诉过两次。
       **切页也不收**（Q178）：作者原话「除了制卡者点右上角的 ×，不要自动关闭，
       哪怕切换到其他模块也不要关闭」。切页时面板原样留在原地，不重画不重建。

   为什么不做成「调模型自由回答」：
     模型会编。作者问「反伤是什么」，编一个和代码不一样的答案，比不答更坏
     （Q128 就是名字和实现不一致闹出来的）。所以答案只从知识库里出。

   样式为什么全用**行内**：`csscheck` 会拿「代码里出现的类名」和 `styles.css` 对账，
   这里新增一个类名就得同步改样式表；一个浮层没必要为它动全局样式。

   位置为什么不是 `bottom:16px`：右下角已经有两位常驻的 ——
     `.err-fab`（错误条收起后的标签，right:18 / bottom:18）
     `.to-top-btn`（滚动时出现的 ↑↓，right:20 / bottom:26，两个 36px 圆钮叠着 ≈ 占到底上 106px）
   直接压在 16px 上会盖住它们，所以往上让：`right:18px; bottom:112px`。
   ============================================================ */
(function () {
  'use strict';

  var 根 = (typeof window !== 'undefined') ? window
    : (typeof global !== 'undefined' ? global : this);

  var 开了 = false;
  var 问过 = '';
  /* 刚拖完缩放手柄（Q178）。拖拽的起止点不同时，浏览器把 `click` 派给两者的
     共同祖先 —— 那个祖先可能落在面板外，会被「点外面就关」误判成关面板。
     拖动过程中把它立起来，那一次 click 直接跳过。 */
  var 拖过 = false;

  function 文(x) { return x == null ? '' : String(x).trim() }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function 库() { return 根.制卡百科 || null }
  /* **粗体** 是知识库里唯一的写法（作者写答的时候用）。
     面板是纯文本渲染，直接把星号显示出来很难看 —— 转成 <b>，其余照样转义。 */
  function 彩(t) {
    return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }

  /* 当前在哪一页：`STATE.mode` 是 app.js 的全局（'world' / 'battle' / …）。
     读不到就退回 hash。两个都读不到（门禁的假 DOM）就当空串 ——
     空串永远不等于 'world'，所以「去 AI 批量改造」那个按钮在沙箱里不会露出来。
     （Q178 起切页不再关面板，这个页名只用来决定那一个按钮显不显。） */
  function 页名() {
    try {
      if (根.STATE && 根.STATE.mode) return String(根.STATE.mode);
      if (typeof location !== 'undefined' && location && location.hash) {
        return String(location.hash).replace(/^#/, '').split('/')[0];
      }
    } catch (e) {}
    return '';
  }
  function 是造世界() { return 页名() === 'world' }

  /* 壳：固定在右下角，子元素竖着排 —— 面板在上，按钮在下。 */
  /* **位置：右边偏下**（2026-10-31 作者：「做到怕右边偏下的地方，然后做得大一些，更显眼一些」）。
     右下角那两位常驻不能盖：`.err-fab`（right:18 / bottom:18）和 `.to-top-btn`
     （right:20 / bottom:26，两个 36px 圆钮叠着占到约 106px）。
     所以**横向让开**到 right:88、纵向压到最下面 —— 既"偏下"，又不压任何东西。 */
  var 壳样式 = 'position:fixed;right:88px;bottom:24px;z-index:70;' +
    'display:flex;flex-direction:column;align-items:flex-end;gap:10px;' +
    'font:13px/1.6 system-ui,"Microsoft YaHei",sans-serif;color:var(--tx,#222)';

  /* 对话气泡图标（SVG，不用 emoji 当图标 —— 项目规矩） */
  /* **大大的问号**（2026-10-31 作者：「做一个大大的显眼问号，能让作者看到」）——
     仍然是 SVG 矢量，不是 emoji（项目规矩）。 */
  var 气泡 = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff"' +
    ' stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' +
    ' style="display:block">' +
    '<path d="M8.6 8.8a3.5 3.5 0 1 1 5.2 3.1c-1 .6-1.8 1.4-1.8 2.7v.3"/>' +
    '<path d="M12 18.4v.01"/></svg>';

  /* ============================================================
     **历史记录 + 常问问题**（2026-10-31 · 作者：「让作者看得到历史记录」
     「写几个作者会经常遇到的问题，作者可以直接点击」）
     ------------------------------------------------------------
     以前每次问都覆盖上一条，作者问第二句就看不到第一句的答案了。
     现在按「问 + 答」成对累积；切页不清（`挂()` 只收面板不重置 `记录`），
     只有**关掉面板**才清。
     ============================================================ */
  var 记录 = [];
  /* 从 `制卡百科.js` 那 33 条里挑作者最常问的 6 条（都确认过命中，不会答"没说明"）。 */
  var 常问 = [
    '一般制卡的完整标准流程是什么？',
    '第一次做卡，从哪一步开始？',
    '状态（中毒 / 流血那种）怎么配？',
    '天赋怎么加？和功法有什么区别？',
    '境界和等级到底什么区别？',
    '装备上的效果怎么挂数值？挂了真的算吗？',
    '世界做好了怎么存？怎么给别的卡用？'
  ];

  /* ============================================================
     **发图 / 发文件（Q180 · 2026-10-31）**
     ------------------------------------------------------------
     作者原话：「ai 助手界面目前没办法发图发文件等功能」。

     · 入口是输入框左边那颗 24×24 的回形针（`data-bk-attach`），点开隐藏的
       `<input type="file">`；图片和文本文件都收。
     · **截图直接 Ctrl+V**（作者最常用的方式）：面板上听 `paste`，
       `clipboardData.files` 里有图就加进来。
     · 超限在**界面这一层**就挡住，不让作者等服务器：
       图 > 1MB 直接不加（并说明一句）；文本 > 20000 字照加但截断（并说明一句）。
     · 发完清空（和输入框一样），但历史里那一条的问句后面缀上
       ［+1 张图］/ ［+2 个文件］ —— 不然回看不知道当时发了什么。
     · 样式全行内（`csscheck` 拿类名对账），不用 emoji（项目规矩）。
     ============================================================ */
  var 附件们 = [];      /* [{ 类型:'图', 名, 媒体, 数据 } | { 类型:'文本', 名, 文本 }] */
  var 附提示 = '';      /* 上一次收文件出的事（太大 / 只取前 2 万字 / 格式不认） */

  var 别针 = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
    ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' +
    ' style="display:block">' +
    '<path d="M21.4 11.05 12.2 20.25a5.5 5.5 0 0 1-7.78-7.78l9.2-9.2a3.5 3.5 0 0 1 4.95 4.95' +
    'l-9.2 9.2a1.5 1.5 0 0 1-2.12-2.12l8.49-8.49"/></svg>';

  function 多大(n) {
    n = Number(n) || 0;
    return n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
  }

  /* 附件小标签：纯文字「附件：xxx ×」，× 点了就删（不用 emoji 当图标） */
  function 附件条() {
    var 条 = 附件们.map(function (a, i) {
      return '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 7px;' +
        'border:1px solid var(--line,#ddd);border-radius:999px;background:rgba(0,0,0,.03);' +
        'font-size:11px;line-height:1.6">附件：' + esc(a.名 || (a.类型 === '图' ? '图片' : '文件')) +
        '<span data-bk-del="' + i + '" title="去掉这个附件" style="cursor:pointer;' +
        'color:var(--tx-3,#888);padding:0 3px">×</span></span>';
    }).join('');
    var 提 = 附提示
      ? '<div style="color:#b45309;font-size:11px;line-height:1.5;margin-top:4px">' + esc(附提示) + '</div>'
      : '';
    if (!条 && !提) return '';
    return (条 ? '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">' + 条 + '</div>' : '') + 提;
  }
  function 刷附件(d) {
    if (!d) return;
    try {
      var 盒 = d.querySelector('[data-bk-files]');
      if (盒) 盒.innerHTML = 附件条();
    } catch (e) {}
  }

  function 读成(f, 方式) {
    return new Promise(function (ok, bad) {
      var R = 根.FileReader || (typeof FileReader !== 'undefined' ? FileReader : null);
      if (!R) { bad(new Error('这个浏览器读不了文件')); return }
      var r = new R();
      r.onload = function () { ok(r.result) };
      r.onerror = function () { bad(new Error('文件读取失败')) };
      try { r[方式](f) } catch (e) { bad(e) }
    });
  }

  function 媒体(f, 名) {
    var t = String((f && f.type) || '').toLowerCase();
    if (t === 'image/jpg') return 'image/jpeg';
    if (/^image\/(png|jpeg|webp|gif)$/.test(t)) return t;
    if (/\.png$/i.test(名)) return 'image/png';
    if (/\.(jpe?g)$/i.test(名)) return 'image/jpeg';
    if (/\.webp$/i.test(名)) return 'image/webp';
    if (/\.gif$/i.test(名)) return 'image/gif';
    return 'image/png';
  }

  /* 收一批文件：图读成 base64（去掉 data: 前缀），文本读成字符串。 */
  function 收文件(d, 文件们) {
    var 列 = [];
    for (var i = 0; i < 文件们.length; i++) 列.push(文件们[i]);
    if (!列.length) return;
    附提示 = '';
    var 图数 = 附件们.filter(function (a) { return a.类型 === '图' }).length;
    var 活 = 列.map(function (f) {
      var 名 = String((f && f.name) || '未命名');
      var 型 = String((f && f.type) || '');
      var 是图 = /^image\//.test(型) || /\.(png|jpe?g|webp|gif)$/i.test(名);
      if (是图) {
        if (型 && !/^image\/(png|jpeg|webp|gif)$/i.test(型)) {
          附提示 = '这张图的格式发不了（只收 PNG / JPG / WebP / GIF）：' + 名;
          return null;
        }
        if (图数 >= 4) { 附提示 = '最多一次带 4 张图 —— 「' + 名 + '」没加进来'; return null }
        if (Number(f && f.size) > 1048576) {
          附提示 = '这张图 ' + 多大(f.size) + '，太大（上限 1MB），先压一下';
          return null;
        }
        图数++;
        return 读成(f, 'readAsDataURL').then(function (url) {
          var 数据 = String(url || '').replace(/^data:[^;,]*;base64,/, '');
          return 数据 ? { 类型: '图', 名: 名, 媒体: 媒体(f, 名), 数据: 数据 } : null;
        }).catch(function () { 附提示 = '这张图读不出来：' + 名; return null });
      }
      var 像文本 = /^text\//.test(型) ||
        /\.(txt|md|markdown|json|js|mjs|css|html|htm|csv|log|yml|yaml)$/i.test(名);
      if (!像文本) {
        附提示 = '这个类型发不了（只收图片和 .txt/.md/.json/.js/.css/.html）：' + 名;
        return null;
      }
      return 读成(f, 'readAsText').then(function (t) {
        var 字 = String(t == null ? '' : t);
        if (字.length > 20000) {
          附提示 = '这个文件很大（' + 字.length + ' 字），只取前 20000 字';
          字 = 字.slice(0, 20000);
        }
        return { 类型: '文本', 名: 名, 文本: 字 };
      }).catch(function () { 附提示 = '这个文件读不出来：' + 名; return null });
    });
    Promise.all(活).then(function (们) {
      们.forEach(function (x) { if (x) 附件们.push(x) });
      刷附件(d);
    });
  }

  function 删附件(d, i) {
    var 位 = Number(i);
    if (!(位 >= 0 && 位 < 附件们.length)) return;
    附件们.splice(位, 1);
    附提示 = '';
    刷附件(d);
  }

  /* 历史里缀在问句后面：［+1 张图］/ ［+2 个文件］/ ［+1 张图 + 1 个文件］ */
  function 附件注解(带) {
    var 图 = 0, 文 = 0;
    (带 || []).forEach(function (a) { if (a.类型 === '图') 图++; else 文++ });
    var 段 = [];
    if (图) 段.push(图 + ' 张图');
    if (文) 段.push(文 + ' 个文件');
    return 段.length ? '［+' + 段.join(' + ') + '］' : '';
  }

  /* ============================================================
     **「我刚在做的这一项，还缺什么？」**（Q170 一期 · 2026-10-31）
     ------------------------------------------------------------
     作者原话：「做到什么功能时，让 ai 自动查询这个功能相关的所有其他功能，
     看作者的要求在其他地方是否都准备好了，然后给出建议 … 还要有检测功能，
     哪怕一次没做好，也可以再做。」

     一期只有**检测**：下拉选一项 → 查 `制卡依赖表.查一项()` → 把没过的那几条
     一条一行摆出来（每条都带「去哪改」）。**没有「帮我改」按钮** —— 那是二期，
     摆一个点了不改的按钮比不摆更坏。

     为什么不在这儿调模型：这一块问的是「卡里现在是什么」，答案只能是本地判据。
     模型来答就会编出一堆「你已经配好了」，而作者照着它去出卡 —— 那是最贵的一种错。
     ============================================================ */
  var 依赖选 = '';       /* 上一次选的那一项（重画 / 再点一次都从它接着来） */
  var 依赖出 = '';       /* 上一次的结果 HTML（不用重算就不会丢） */

  function 依赖提示() {
    return '<span style="color:var(--tx-3,#888)">选一项，点「查一下」—— 只看不写，查几次都行。</span>';
  }

  function 依赖块() {
    var T = 根.制卡依赖表;
    var 键们 = (T && typeof T.键们 === 'function') ? T.键们() : [];
    var 条数 = (T && typeof T.条数 === 'function') ? T.条数() : 0;
    var 选们 = 键们.map(function (k) {
      return '<option value="' + esc(k) + '"' + (k === 依赖选 ? ' selected' : '') + '>' + esc(k) + '</option>';
    }).join('');
    return '<div style="flex:0 0 auto;border-top:1px solid var(--line,#eee);padding:8px 12px 10px">' +
      '<b style="font-size:12px">我刚在做的这一项，还缺什么？</b>' +
      '<span style="color:var(--tx-3,#888);font-size:11px">（查 ' +
        (T ? 条数 : '0') + ' 条依赖，只看不写）</span>' +
      '<div style="display:flex;gap:6px;margin-top:6px">' +
        '<select data-bk-dep-sel="1" title="按制卡顺序排：造世界 → 战斗模组 → 卡级" ' +
          'style="flex:1 1 auto;min-width:0;padding:5px 6px;border:1px solid var(--line,#ccc);' +
          'border-radius:6px;background:var(--bg,#fff);color:inherit;font:inherit">' +
          (选们 || '<option value="">（依赖表没载上）</option>') +
        '</select>' +
        '<button data-bk-dep-run="1" style="flex:0 0 auto;padding:5px 12px;border:0;border-radius:6px;' +
          'background:var(--accent,#e07a3f);color:#fff;cursor:pointer;font:inherit">查一下</button>' +
      '</div>' +
      /* 结果区自己滚（最多 150px）—— 四条红一起出来时不能把上面的问答区挤没 */
      '<div data-bk-dep-out="1" style="margin-top:6px;font-size:12px;line-height:1.7;' +
        'max-height:150px;overflow:auto">' +
        (依赖出 || 依赖提示()) +
      '</div>' +
    '</div>';
  }

  /**
   * 查一次。四种结果四种说法（全过 / 有缺 / 没登记 / 表没载上），
   * **一种都不许静默** —— 点了没反应，作者会以为按钮坏了。
   */
  function 查依赖(d) {
    var 盒 = d || document.getElementById('bk-dock');
    if (!盒) return null;
    var 出 = 盒.querySelector('[data-bk-dep-out]');
    var 选 = 盒.querySelector('[data-bk-dep-sel]');
    var 键 = 选 ? String(选.value || '') : 依赖选;
    依赖选 = 键;
    var T = 根.制卡依赖表;
    if (!T || typeof T.查一项 !== 'function') {
      依赖出 = '<span style="color:#b45309">依赖表（制卡依赖表.js）没载上 —— 查不了。' +
        '先刷新一次；还不行就是 index.html 的脚本清单缺了这一行。</span>';
      if (出) 出.innerHTML = 依赖出;
      return null;
    }
    var r = T.查一项(键);
    if (!r || !r.有) {
      依赖出 = '<span style="color:#b45309">「' + esc(键 || '（没选）') +
        '」这个我还没有登记 —— 换一项试试（下拉里就是登记过的那些）。</span>';
    } else if (r.全过) {
      依赖出 = '<div style="color:#15803d">✅ 这一项的前置都齐了（查了 ' + r.总 + ' 条）</div>' +
        '<div style="color:var(--tx-3,#888);font-size:11px">这一项在：' + esc(r.在哪) + '</div>';
    } else {
      var 最 = r.红们[0];
      依赖出 = r.红们.map(function (h) {
        return '<div style="color:#b91c1c">✗ ' + esc(h.查) + '：' + esc(h.缺) + '</div>' +
          '<div style="color:var(--tx-3,#888);font-size:11px;margin:0 0 3px 12px">去哪改：' +
            esc(h.在哪) + '</div>';
      }).join('') +
      /* **一条都不过时也要说清先修哪条** —— 一屏红字，作者不知道从哪下手 */
      '<div style="margin-top:4px;padding:6px 8px;border-left:3px solid #b91c1c;' +
        'background:rgba(185,28,28,.06)"><b>最先该修这一条：</b>' +
        esc(最.查) + ' —— ' + esc(最.缺) + '</div>' +
      '<div style="color:var(--tx-3,#888);font-size:11px;margin-top:4px">查了 ' + r.总 +
        ' 条，过了 ' + r.通过 + ' 条。改完再点一次「查一下」—— 可以反复查。</div>';
    }
    if (出) 出.innerHTML = 依赖出;
    return r;
  }

  /* ============================================================
     缩放手柄（Q178 · 2026-10-31）
     ------------------------------------------------------------
     作者原话：「这个缩放对话框大小的怎么在右下角，而且那么不明显，
     这里的缩放应该放在左上角吧？」

     原来的 `resize:both` 只能在**右下角**画一条几乎看不见的小斜纹 —— 浏览器画的，
     改不了位置也改不了样子。所以关掉它（`resize:none`），自己在**左上角**放一颗
     24×24 的方块：底色用面板边框色，中间一根强调色的双向斜箭头，常态 0.75、hover 1。

     做功照 `galgame套件.js` 里那两颗把手（`.gal-lay-resize` / `.gal-stage-resize`）：
     `<span data-bk-resize="1">` + 在父容器上按下 + `closest()` 认祖先，
     移动/松开挂 window（拖出面板、拖出窗口边也还跟手）。
     ============================================================ */
  var 手柄图 = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke-width="2.6"' +
    ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' +
    ' style="display:block;stroke:var(--accent,#e07a3f)">' +
    '<path d="M10 4H4v6"/><path d="M14 20h6v-6"/><path d="M4 4l7 7"/><path d="M20 20l-7-7"/></svg>';

  var 手柄 = '<span data-bk-resize="1" title="拖这个角改大小：往左上拖变大，往右下拖变小" ' +
    'style="position:absolute;left:0;top:0;width:24px;height:24px;z-index:2;' +
    'display:flex;align-items:center;justify-content:center;cursor:nwse-resize;' +
    'background:var(--line,#ddd);border-right:1px solid var(--line,#ddd);' +
    'border-bottom:1px solid var(--line,#ddd);border-top-left-radius:11px;opacity:.75">' +
    手柄图 + '</span>';

  function 画(d) {
    if (!d) d = document.getElementById('bk-dock');
    if (!d) return null;
    var 库子 = 库();
    var 面板显 = 开了 ? 'display:flex;' : 'display:none;';
    d.innerHTML =
      /* ---------------- 对话框：360 × 480，贴在按钮上方 ---------------- */
      '<div id="maker-ai-assistant-panel" data-bk-panel="1" role="region" aria-label="AI 制卡助手" style="' + 面板显 + 'flex-direction:column;position:relative;' +
        /* **能拉大拉小**：左上角那颗 24×24 的方块（`resize:both` 已关掉 —— 它只在
           右下角画个看不见的小斜纹，位置还不由我们定）。默认 520×640，
           最小 340×380，最大不超过视口。 */
        'width:520px;height:640px;min-width:340px;min-height:380px;' +
        'max-width:calc(100vw - 32px);max-height:calc(100vh - 120px);' +
        'resize:none;overflow:hidden;background:var(--bg,#fff);border:1px solid var(--line,#ddd);' +
        'border-radius:12px;box-shadow:0 12px 34px rgba(0,0,0,.18)">' +
        手柄 +
        '<div style="flex:0 0 auto;padding:10px 12px 10px 30px;border-bottom:1px solid var(--line,#eee);' +
          'display:flex;align-items:center;gap:8px">' +
          '<b style="font-size:13px">AI 制卡助手</b>' +
          '<span style="color:var(--tx-3,#888);font-size:11px;margin-left:auto">拖左上角这个角能改大小</span>' +
          '<button type="button" data-bk-close="1" aria-label="收起 AI 制卡助手" title="收起（也可以点面板外面 / 按 Esc）" ' +
            'style="cursor:pointer;color:var(--tx-2,#555);font-size:16px;line-height:1;padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--bg-card)">×</button>' +
        '</div>' +
        '<div style="flex:0 0 auto;padding:10px 12px 6px">' +
          '<div style="color:var(--tx-3,#888);font-size:12px;margin-bottom:6px">' +
            '常见问题' + (库子 ? '（' + 库子.词条们.length + ' 条说明）' : '（知识库没载上）') +
            '</div>' +
          '<div data-bk-model="1" role="status" aria-live="polite" ' +
            'title="正在读取助手模型信息" style="color:var(--tx-3,#888);font-size:11px;' +
            'line-height:1.5;margin:-2px 0 6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            '模型信息读取中…</div>' +
          /* 常问：点一下就问（不用打字） */
          '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
            常问.map(function (q2) {
              return '<button data-bk-sug="' + esc(q2) + '" title="点一下直接问" ' +
                'style="padding:3px 9px;border:1px solid var(--line,#ddd);border-radius:999px;' +
                'background:transparent;color:var(--tx-2,#555);cursor:pointer;font:12px/1.6 inherit">' +
                esc(q2) + '</button>';
            }).join('') +
          '</div>' +
          /* 附件小标签排在输入框**上方**（Q180） */
          '<div data-bk-files="1">' + 附件条() + '</div>' +
          '<div style="display:flex;gap:6px;align-items:center">' +
            '<button data-bk-attach="1" title="加图片 / 文本文件；也可以直接 Ctrl+V 粘贴截图" ' +
              'style="flex:0 0 auto;width:24px;height:24px;padding:0;display:flex;align-items:center;' +
              'justify-content:center;border:1px solid var(--line,#ccc);border-radius:6px;' +
              'background:transparent;color:var(--tx-2,#555);cursor:pointer">' + 别针 + '</button>' +
            '<input data-bk-file="1" type="file" multiple ' +
              'accept="image/*,.txt,.md,.json,.js,.css,.html" style="display:none"/>' +
            '<input data-bk-q="1" placeholder="比如：效果怎么挂数值？" value="' + esc(问过) + '"' +
              ' style="flex:1 1 auto;min-width:0;padding:6px 8px;border:1px solid var(--line,#ccc);' +
              'border-radius:6px;background:var(--bg,#fff);color:inherit;font:inherit"/>' +
            '<button data-bk-ask="1" style="flex:0 0 auto;padding:6px 12px;border:0;border-radius:6px;' +
              'background:var(--accent,#e07a3f);color:#fff;cursor:pointer;font:inherit">问</button>' +
          '</div>' +
        '</div>' +
        '<div data-bk-a="1" style="flex:1 1 auto;overflow:auto;padding:8px 12px 12px;min-height:0">' +
          '<div style="color:var(--tx-3,#888);font-size:12px">' +
            '答不上来我会直说「这个我还没有说明」，<b>不会瞎编</b>。' +
          '</div>' +
        '</div>' +
        /* ---------------- 第二层：我刚在做的这一项还缺什么（Q170 一期 · 只读） ---------------- */
        依赖块() +
        /* ---------------- 第三层：能不能让 AI 改卡（实话） ---------------- */
        '<div style="flex:0 0 auto;border-top:1px solid var(--line,#eee);' +
          'padding:8px 12px 10px;background:rgba(0,0,0,.025)">' +
          '<b style="font-size:12px">想让 AI 改卡？</b>' +
          '<div style="font-size:12px;line-height:1.6;color:var(--tx-3,#777);margin-top:2px">' +
            '可自由问答；你明确要求时，也可以修改当前表单。' +
          '</div>' +
          '<button data-bk-gt="1" style="margin-top:6px;padding:4px 10px;' +
            'border:1px solid var(--accent,#e07a3f);border-radius:999px;background:transparent;' +
            'color:var(--accent,#e07a3f);cursor:pointer;font:12px/1.5 inherit;' +
            (是造世界() ? '' : 'display:none;') + '">去 AI 批量改造</button>' +
        '</div>' +
      '</div>' +
      /* ---------------- 悬浮按钮：48px 圆，写「问 AI」 ---------------- */
      '<button type="button" data-bk-tab="1" aria-controls="maker-ai-assistant-panel" aria-expanded="' + 开了 + '" title="AI 制卡助手" ' +
        'style="flex:0 0 auto;width:60px;height:60px;padding:0;border:0;border-radius:50%;' +
        'background:var(--accent,#e07a3f);color:#fff;cursor:pointer;font:inherit;' +
        'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
        'box-shadow:0 4px 16px rgba(0,0,0,.22)">' +
        气泡 +
        '<span style="font-size:10.5px;line-height:1.1;letter-spacing:.5px">问 AI</span>' +
      '</button>';
    return d;
  }

  /* 只翻显示状态，不重建 innerHTML —— 重建会把输入到一半的话和已经画出来的答案冲掉。 */
  function 刷开合(d) {
    if (!d) return;
    try {
      var p = d.querySelector('[data-bk-panel="1"]');
      if (p && p.style) p.style.display = 开了 ? 'flex' : 'none';
      var 触发 = d.querySelector('[data-bk-tab="1"]');
      if (触发) 触发.setAttribute('aria-expanded', 开了 ? 'true' : 'false');
    } catch (e) {}
  }

  /* 每次展开只读取模型配置，不探活，也不拿它覆盖回答里自报的实际模型。 */
function 读模型(d) {
  var 节点 = d && d.querySelector('[data-bk-model="1"]');
  if (!节点) return;
  var 序号 = (d._bk模型序号 || 0) + 1, 键 = 'bk:qa:assistantSelection';
  d._bk模型序号 = 序号;
  节点.textContent = '';
  节点.title = '选择此助手使用的模型';
  var 文档 = d.ownerDocument;
  var 标签 = 文档.createElement('label'), 选 = 文档.createElement('select');
  标签.appendChild(文档.createTextNode('助手模型 '));
  选.setAttribute('data-bk-assistant-model', '1');
  选.disabled = true;
  选.style.maxWidth = '100%';
  标签.appendChild(选);
  节点.appendChild(标签);
  function 加项(文字, 值) {
    var 项 = 文档.createElement('option');
    项.value = 值;
    项.textContent = 文字;
    选.appendChild(项);
  }
  function 清旧值() {
    选.value = '';
    try { localStorage.removeItem(键); } catch (_) {}
  }
  加项('跟随 ElecKoi', '');
  function 失败() {
    if (d._bk模型序号 !== 序号) return;
    清旧值();
    选.disabled = true;
    节点.title = '模型选择不可用，仍可继续提问';
  }
  if (typeof fetch !== 'function') return 失败();
  fetch('/api/ai/assistant-model', { method: 'GET', cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (v) {
      if (d._bk模型序号 !== 序号) return;
      if (!v || !v.ok) throw new Error('模型信息不可用');
      var 默认 = [v.provider, v.model].filter(Boolean).join('/');
      选.options[0].textContent = 默认 ? '跟随 ElecKoi · ' + 默认 : '跟随 ElecKoi';
      选.title = 默认 ? 'ElecKoi 默认：' + 默认 : 'ElecKoi 默认模型';
      (Array.isArray(v.models) ? v.models : []).forEach(function (m) {
        var p = String(m && m.provider || ''), 型 = String(m && m.model || '');
        if (!p || !型) return;
        var 名 = String(m.label || '').trim(), 组合 = p + '/' + 型;
        加项((名 ? 名 + ' · ' : '') + 组合, JSON.stringify([p, 型]));
      });
      var 已存 = '', 找到 = false;
      try { 已存 = localStorage.getItem(键) || ''; } catch (_) {}
      for (var i = 0; i < 选.options.length; i++) {
        if (选.options[i].value === 已存) {
          选.selectedIndex = i;
          找到 = true;
          break;
        }
      }
      if (已存 && !找到) 清旧值();
      选.addEventListener('change', function () {
        try { localStorage.setItem(键, 选.value); } catch (_) {}
      });
      选.disabled = false;
    }).catch(失败);
}
function 当前助手选项(d) {
  var 选 = d && d.querySelector('[data-bk-assistant-model]');
  if (!选 || !选.value) return undefined;
  try {
    var 值 = JSON.parse(选.value);
    return { provider: 值[0], model: 值[1] };
  } catch (_) { return undefined; }
}

  function 刷页态(d) {
    if (!d) return;
    try {
      var b = d.querySelector('[data-bk-gt="1"]');
      if (b && b.style) b.style.display = 是造世界() ? '' : 'none';
    } catch (e) {}
  }

  function 夹(v, 低, 高) { return v < 低 ? 低 : (v > 高 ? 高 : v) }

  /* ============================================================
     **左上角的拖拽缩放**（Q178 · 2026-10-31）
     ------------------------------------------------------------
     面板贴在右下角（壳是 flex 列 + `align-items:flex-end`，右/下边是钉住的），
     所以宽高一变，面板是从**左上**长出去的 —— 左上角真的跟手：
       往左上拖 → 宽高变大；往右下拖 → 变小。
     夹在 340×380 ~ (100vw-32) × (100vh-120) 之间（和 CSS 的 min/max 同一组数）。

     写法照 `galgame套件.js` 那两颗把手（`.gal-lay-resize` / `.gal-stage-resize`）：
     在壳上听一次 `mousedown`，用 `closest('[data-bk-resize]')` 认是不是按在手柄上
     （手柄里还有 <svg>，点在箭头上时 target 是 path，不是手柄本身）；
     移动/松开挂 **window**（拖出面板、拖到窗口边上也继续跟手），**松手必须摘掉**。
     ============================================================ */
  function 绑拖(d) {
    var 把手 = d.querySelector('[data-bk-resize]');
    if (!把手) return;
    /* 行内样式写不出 :hover，就自己听两下（常态 0.75，指上去 1） */
    把手.addEventListener('mouseenter', function () { 把手.style.opacity = '1' });
    把手.addEventListener('mouseleave', function () { 把手.style.opacity = '.75' });
    d.addEventListener('mousedown', function (e) {
      var t = e.target;
      if (!t || !t.closest || !t.closest('[data-bk-resize]')) return;
      var 面 = d.querySelector('[data-bk-panel]');
      if (!面) return;
      /* 不拦就会顺手选中面板里的字、拖出一片选区 */
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      拖过 = true;
      var 起X = e.clientX || 0, 起Y = e.clientY || 0;
      var 宽0 = 面.offsetWidth, 高0 = 面.offsetHeight;
      function 动(ev) {
        var 视宽 = (根.innerWidth || 1200) - 32;
        var 视高 = (根.innerHeight || 800) - 120;
        面.style.width = 夹(宽0 + (起X - (ev.clientX || 0)), 340, Math.max(340, 视宽)) + 'px';
        面.style.height = 夹(高0 + (起Y - (ev.clientY || 0)), 380, Math.max(380, 视高)) + 'px';
      }
      function 停() {
        根.removeEventListener('mousemove', 动);
        根.removeEventListener('mouseup', 停);
        /* 松手后浏览器还会补一个 click；这时起止点不同、target 可能已经是面板外面，
           先跳过那一次（见 `拖过` 的注释），过一拍再清掉，免得一直生效。 */
        try { setTimeout(function () { 拖过 = false }, 0) } catch (eT) {}
      }
      根.addEventListener('mousemove', 动);
      根.addEventListener('mouseup', 停);
    });
  }

  function 关(d, 还焦点) {
    d = d || document.getElementById('bk-dock');
    开了 = false;
    刷开合(d);
    if (还焦点) d?.querySelector('[data-bk-tab="1"]')?.focus({ preventScroll: true });
  }

  function 挂() {
    if (typeof document === 'undefined' || !document.body) return;
    var d = document.getElementById('bk-dock');
    if (d) {
      /* ============================================================
         **切页不关、也不重画**（Q178 · 2026-10-31）
         ------------------------------------------------------------
         作者原话：「这个 ai 助手问答界面不要做自动关闭，除了制卡者点右上角的 ×，
         不要自动关闭，哪怕切换到其他模块也不要关闭。」

         以前这里有一句「切页了就把面板收起来」—— 删掉了。现在切页 / 切模块 /
         别的页面重画，面板都**原样留在原地**：不重建 innerHTML，输入到一半的话
         和已经画出来的答案都还在。这里是每页 render 都会走到的地方，所以只留一件事：
         跟着页变的是「去 AI 批量改造」那个按钮显不显。
         ============================================================ */
      刷页态(d);
      return;
    }
    d = document.createElement('div');
    d.id = 'bk-dock';
    d.setAttribute('data-bk-dock', '1');
    d.style.cssText = 壳样式;
    (document.querySelector('.maker-top-actions') || document.body).appendChild(d);
    画(d);
    绑(d);
  }

  /* 认按钮要看**整条祖先链**：按钮里还有 <svg> 和 <span>，
     点在图标或文字上时 `e.target` 是子元素，它身上没有 data-bk-*。
     （Q159 真机踩到：点圆按钮的文字没反应，因为 target 是那个 span。） */
  function 找上(t, 名) {
    var 步 = 0;
    while (t && 步++ < 8) {
      if (t.getAttribute && t.getAttribute(名)) return t;
      t = t.parentNode;
    }
    return null;
  }

  function 绑(d) {
    绑拖(d);
    d.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      if (找上(t, 'data-bk-close')) { 关(d, true); return }
      if (找上(t, 'data-bk-tab')) {
        /* **点按钮 = 开关**（2026-10-31 作者：「点开之后怎么有时候收不回来」）。
           原来按钮只负责"开"，收回只认 × / 点外面 / Esc —— 用的人会以为同一个按钮能关，
           点一次没反应、再点还是没反应，看起来就是"卡住了"。
           现在开着就关、关着就开。**仍然没有任何 mouseleave 自动收**
           （那条是另一回事：作者投诉的是"鼠标一移开自己就没了"）。 */
        if (开了) { 关(d); return }
        开了 = true;
        刷开合(d);
        读模型(d);
        var inp0 = d.querySelector('[data-bk-q]');
        if (inp0 && inp0.focus) { try { inp0.focus({ preventScroll: true }) } catch (e3) {} }
        return;
      }
      if (找上(t, 'data-bk-ask')) { 问(d); return }
      if (找上(t, 'data-bk-attach')) {
        var 选 = d.querySelector('[data-bk-file]');
        if (选 && 选.click) { try { 选.click() } catch (eA) { 附提示 = '这个浏览器不让选文件'; 刷附件(d) } }
        return;
      }
      var 删钮 = 找上(t, 'data-bk-del');
      if (删钮) { 删附件(d, 删钮.getAttribute('data-bk-del')); return }
      if (找上(t, 'data-bk-dep-run')) { 查依赖(d); return }
      if (找上(t, 'data-bk-gt')) { 去改造台(d); return }
      var 提钮 = 找上(t, 'data-bk-sug');
      var 提 = 提钮 ? 提钮.getAttribute('data-bk-sug') : '';
      if (提) {
        var inp2 = d.querySelector('[data-bk-q]');
        if (inp2) inp2.value = 提;
        问(d);
      }
    });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.getAttribute && e.target.getAttribute('data-bk-q')) {
        问(d);
      }
    });
    /* **截图直接 Ctrl+V**（Q180）：只认剪贴板里的图，没有图就不拦（文本照常粘贴）。 */
    d.addEventListener('paste', function (e) {
      var cd = e && e.clipboardData;
      var fs2 = cd && cd.files;
      var 图 = [];
      if (fs2 && fs2.length) {
        for (var i = 0; i < fs2.length; i++) {
          if (/^image\//.test(String(fs2[i].type || ''))) 图.push(fs2[i]);
        }
      }
      if (!图.length) return;
      if (e.preventDefault) e.preventDefault();
      收文件(d, 图);
    });
    /* 换一项就先把上一项的结果擦掉 —— 留着会让人以为「这项已经查过了」 */
    d.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      /* 选完文件：收进 附件们，然后把 input 清空（不清空的话同一个文件选第二次不触发） */
      if (t.getAttribute('data-bk-file') != null) {
        if (t.files && t.files.length) 收文件(d, t.files);
        try { t.value = '' } catch (eF) {}
        return;
      }
      if (t.getAttribute('data-bk-dep-sel') == null) return;
      依赖选 = String(t.value || '');
      依赖出 = '';
      try {
        var 出 = d.querySelector('[data-bk-dep-out]');
        if (出) 出.innerHTML = 依赖提示();
      } catch (eC) {}
    });
    /* 点外面 + Esc：全局只挂一次（`挂()` 里 dock 只建一次，所以这里也只跑一次）。 */
    document.addEventListener('click', function (e) {
      if (!开了) return;
      var t = e.target;
      try { if (t && d.contains && d.contains(t)) return } catch (eC) {}
      if (t === d) return;
      /* 刚拖完手柄松的手（Q178）：拖拽起止点不同时，click 会派给两者的共同祖先，
         那个祖先可能在面板外 —— 那一下不是「点外面」，不能关。 */
      if (拖过) { 拖过 = false; return }
      关(d);
    }, true);
    document.addEventListener('keydown', function (e) {
      if (开了 && e.key === 'Escape') 关(d, d.contains(document.activeElement));
    }, true);
  }

  /* ============================================================
     「去 AI 批量改造」：滚到那一段并展开它
     ------------------------------------------------------------
     那一段是 `造世界-段.js` 的 `改造台段()`，一个 `<details class="bp-sec">`，
     标题写死「AI 批量改造（提需求 → AI 出补丁 → 你确认；不写卡）」。
     不拿 id 找（段层没给它 id），按 summary 文字找 —— 标题里只有这一处带这四个字。
     找不到就说一句人话（`说一句` 是 app.js 的全局 toast），不许静默什么都不发生。
     ============================================================ */
  function 去改造台(d) {
    var 本节 = null;
    try {
      var 们 = document.querySelectorAll('details');
      for (var i = 0; i < 们.length; i++) {
        var s = 们[i].querySelector ? 们[i].querySelector('summary') : null;
        var tx = s ? String(s.textContent || '') : '';
        if (tx.indexOf('AI 批量改造') >= 0) { 本节 = 们[i]; break }
      }
    } catch (e) {}
    if (!本节) {
      说('这一页没有「AI 批量改造」—— 先在左边切到「造世界」那一页');
      return false;
    }
    try { 本节.open = true } catch (e2) {}
    var 滚 = function () {
      try { if (本节.scrollIntoView) 本节.scrollIntoView({ behavior: 'smooth', block: 'start' }) } catch (e4) {}
    };
    滚();
    /* 展开会改高度：下一帧再滚一次，落点是「展开后」的那个位置 */
    try { setTimeout(滚, 80) } catch (e5) {}
    /* 面板收起来，别挡着刚滚过去的那一段（收起是作者点了按钮换来的，不是自动的） */
    关(d);
    return true;
  }

  function 说(话) {
    try { if (typeof 说一句 === 'function') { 说一句(话); return } } catch (e) {}
    try {
      var out = document.querySelector && document.querySelector('[data-bk-a]');
      if (out) out.innerHTML = '<div style="color:#b45309">' + esc(话) + '</div>';
    } catch (e2) {}
  }

  function 答HTML(结果, 问题) {
    var 库子 = 库();
    if (!库子) return '<div style="color:#b45309">知识库（制卡百科.js）没载上 —— 答不了。</div>';
    if (!文(问题)) return '<div style="color:var(--tx-3,#888)">先写一句想问的，再点「问」。</div>';
    var 条 = 结果.命中;
    if (!条) {
      var 近 = (结果.相近 || []).map(function (x) {
        return '<button data-bk-sug="' + esc(x.问) + '" style="display:block;width:100%;text-align:left;' +
          'margin:4px 0;padding:6px 8px;border:1px solid var(--line,#ddd);border-radius:6px;' +
          'background:transparent;color:inherit;cursor:pointer;font:inherit">' + esc(x.问) + '</button>';
      }).join('');
      return '<div style="padding:8px 10px;border-radius:8px;background:rgba(180,83,9,.08);' +
        'border:1px solid rgba(180,83,9,.25)">' +
        '<b>这个我还没有说明。</b><br>' +
        '<span style="color:var(--tx-3,#777);font-size:12px">换个说法再问，或者点下面最接近的一条。</span>' +
        '</div>' + (近 || '<div style="color:var(--tx-3,#888);font-size:12px;margin-top:6px">' +
          '也没有接近的条目 —— 这条我确实没写。</div>');
    }
    var 近2 = (结果.相近 || []).slice(0, 2).map(function (x) {
      return '<button data-bk-sug="' + esc(x.问) + '" style="margin:4px 6px 0 0;padding:4px 8px;' +
        'border:1px solid var(--line,#ddd);border-radius:999px;background:transparent;color:inherit;' +
        'cursor:pointer;font:12px/1.4 inherit">' + esc(x.问) + '</button>';
    }).join('');
    return '<div>' +
      '<div style="font-weight:700;margin-bottom:4px">' + esc(条.问) + '</div>' +
      '<div style="margin-bottom:8px">' + 彩(条.答) + '</div>' +
      '<div style="padding:8px 10px;border-left:3px solid var(--accent,#e07a3f);' +
        'background:rgba(224,122,63,.06);margin-bottom:6px">' +
        '<b>举个例子：</b>' + 彩(条.例子) + '</div>' +
      '<div style="color:var(--tx-3,#777);font-size:12px">去哪改：' + esc(条.去哪) + '</div>' +
      (近2 ? '<div style="margin-top:8px">' + 近2 + '</div>' : '') +
      '</div>';
  }

  /* ============================================================
     **真正问 AI**（2026-10-31 · 作者：「要确切的 ai 回答，而不是程序问答」）
     ------------------------------------------------------------
     以前是「查表 → 原文照搬」，作者觉得生硬、答不到点子上。
     现在改成：**先查资料库拿到依据 → 再把问题 + 依据一起交给模型**。

     **为什么不能纯自由发挥**：这个项目里吃过太多次「模型自己编一个新按钮名，
     作者照着找永远找不到」。所以系统消息是硬约束：**只许依据资料回答，
     资料里没有就明说「这个我还没有说明」，不许推测。**

     模型不可用（没配 key / 超时）→ 自动退回程序答案，并说明「下面是说明书原文」。
     两条路都不会给作者一个编出来的答案。
     ============================================================ */
  function 页名2() { try { return String(location.hash || '').replace(/^#/, '') || 'home' } catch (e) { return 'home' } }

  function 资料段(结果) {
    var 块 = [];
    if (结果 && 结果.命中) {
      var h = 结果.命中;
      块.push('【条目】' + h.问 + String.fromCharCode(10) +
        '答：' + String(h.答 || '') +
        (h.例子 ? String.fromCharCode(10) + '例子：' + h.例子 : '') +
        (h.去哪 ? String.fromCharCode(10) + '去哪改：' + h.去哪 : ''));
    }
    if (结果 && 结果.相近 && 结果.相近.length) {
      块.push('【可能相关】' + 结果.相近.slice(0, 3).map(function (x) {
        return String((x && (x.问 || x.键)) || '');
      }).filter(Boolean).join(' / '));
    }
    return 块;
  }

  /* ============================================================
     **先自己查，再回答**（2026-10-31 · 作者第二次说「限制得很死」）
     ------------------------------------------------------------
     上一版只把「百科检索到的那一条」塞给模型，问「第一次做卡从哪开始」就答不出来。
     作者要的是：**给它权限，让它自己去查这个插件里的一切**（只读）。

     现在先打 `/api/kb?q=`，它会在三层里查并返回片段：
       · `制卡知识目录.md`（人写的目录，最准）
       · `prototype/*.js` 源码里的命中行（带文件名 + 行号）
       · 插件自带的 md 文档
     查到的都拼进系统消息；查不到才走"按常理推断但要标明"。
     ============================================================ */
  function 查知识库(q) {
    if (typeof fetch !== 'function') return Promise.resolve([]);
    return fetch('/api/kb?q=' + encodeURIComponent(q), { cache: 'no-store' })
      .then(function (r) { return r.json() })
      .then(function (d) { return (d && d.命中) || [] })
      .catch(function () { return [] });
  }

  function 问AI(q, 结果, 带) {
    var 资料 = 资料段(结果);
    return 查知识库(q).then(function (知) {
      知.slice(0, 6).forEach(function (x) {
        if (!x) return;
        if (x.类型 === '目录') 资料.push('【目录 · ' + String(x.标题 || '').replace(/^##\s*/, '') + '】' + x.片段);
        else if (x.类型 === '源码') 资料.push('【源码 · ' + x.文件 + ':' + x.行 + '】' + x.片段);
        else if (x.类型 === '文档') 资料.push('【文档 · ' + x.文件 + '】' + x.片段);
      });
      return 真问(q, 资料, 知.length, 带);
    });
  }

  function 真问(q, 资料, 知条数, 带) {
    /* ============================================================
       **别再把它捆死**（2026-10-31 · 作者：「不要对这个 ai 的回答限制太多，
       我们要做的是给足资料，让 ai 沿着这些资料回答，而不是限制它」）
       ------------------------------------------------------------
       上一版写的是「只许依据资料回答；资料里没有就回『这个我还没有说明』」——
       于是作者问「打造世界的流程是什么」，资料库里没这条，它就干巴巴地拒绝。
       作者原话：「这里就很蠢，怎么什么都问不出来」。

       现在的口径：
         · **资料是首选依据**（这个插件里的名词、按钮名以资料为准）
         · 资料没写到的，**可以按这个软件的一般逻辑去答**，但必须**明说这是推断**
         · 唯一还硬着的一条：**不许编具体的按钮名/字段名/文件名** ——
           编了作者会照着找，找一天也找不到（这个项目里真实发生过）
       ============================================================ */
    var 系统 = [
      '你是 ElecKoi「卡制作器」的助手。',
      '资料只作为可用参考；回答可自由选择篇幅、语言和格式。',
      '通常直接回答即可。若作者确有改卡意图，可使用当前工程已有的编辑能力；不要声称尚未接线的编辑已经执行。',
      '按需条目的「什么时候该读它」由作者填写；只有作者给出要写入的原话时才代填。',
      '',
      '【当前页】' + 页名2(),
      '【资料】' + (资料.length ? String.fromCharCode(10) + 资料.join(String.fromCharCode(10, 10)) : '（这次没有检索到相关条目）')
    ].join(String.fromCharCode(10));
    var 体 = window.制卡助手精简.提问(q, { 任务: '问答', 系统: 系统, 提示: q, 温度: 0.2 });
    /* **有附件才带这个键** —— 没有附件的请求跟以前一字不差（content 仍是字符串） */
    if (带 && 带.length) 体.附件 = 带;
const 助手选项 = 当前助手选项(document.getElementById("bk-dock"));
if (助手选项) {
  体.assistantSelection = { provider: 助手选项.provider, model: 助手选项.model };
}
    return fetch('/api/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(体)
    }).then(function (r) { return r.json() }).then(function (d) {
      if (!d || !d.ok || !String(d.文本 || '').trim()) {
        throw new Error((d && (d.人话 || d.error)) || 'AI 没回内容');
      }
      return window.制卡助手精简.完成(q, 体, { 文本: String(d.文本).trim(), 模型: String(d.模型 || '') });
    });
  }

  function 转义换行(t) {
    return esc(t).replace(/\n/g, '<br>');
  }

  /* ============================================================
     **问一次 → 追加一条，不覆盖上一条**（2026-10-31 · 作者要看历史）
     ============================================================ */
  function 问(d, 文本) {
    var 盒 = d || document.getElementById('bk-dock');
    if (!盒) return null;
    var inp = 盒.querySelector('[data-bk-q]');
    var q = (文本 != null) ? String(文本) : (inp ? inp.value : '');
    if (inp && 文本 != null) inp.value = q;
    问过 = q;
    if (!q.trim()) {
      刷答案(盒);
      return { 命中: null, 相近: [] };
    }
    var 库子 = 库();
    var 结果 = 库子 ? 库子.检索(q) : { 命中: null, 相近: [] };
    var 程序答 = 答HTML(结果, q);
    /* 这一问带了什么，发出去之前先记下来（发完就清空了） */
    var 带 = 附件们.slice();
    /* 先立刻显示**说明书的原文**（不让作者对着空白等），AI 回来再替换成它组织的回答。
       这样即使 AI 慢/不通，这一条也已经有内容了。 */
    var 项 = { 问: q + 附件注解(带), 答: 程序答 +
      '<div style="color:var(--tx-3,#999);font-size:11px;margin-top:6px">正在让 AI 回答…</div>' };
    记录.push(项);
    刷答案(盒);
    /* 附件跟输入框一样：发出去了就清空（历史里已经记了带了什么） */
    if (带.length) { 附件们 = []; 附提示 = ''; 刷附件(盒) }
    if (typeof fetch !== 'function') {
      项.答 = 程序答;
      刷答案(盒);
      return 结果;
    }
    问AI(q, 结果, 带).then(function (r) {
      项.答 = 转义换行(r.文本) +
        '<div style="color:var(--tx-3,#999);font-size:11px;margin-top:6px">' +
        '来源：AI 回答' + (r.模型 ? '（' + esc(r.模型) + '）' : '') +
        '</div>';
      项.答 += (r.附记 || '');
    }).catch(function (e) {
      项.答 = 程序答 +
        '<div style="color:var(--tx-3,#999);font-size:11px;margin-top:6px">' +
        'AI 没接上（' + esc(String((e && e.message) || e).slice(0, 40)) + '），下面是说明书里的原文</div>';
    }).then(function () {
      刷答案(盒);
    });
    return 结果;
  }

  /** 把 记录 整个画出来（一问一答，中间一条细线），画完滚到底 */
  function 刷答案(盒) {
    var 区 = 盒.querySelector('[data-bk-a]');
    if (!区) return;
    if (!记录.length) {
      区.innerHTML = '<div style="color:var(--tx-3,#888);font-size:12px">' +
        '答不上来我会直说「这个我还没有说明」，<b>不会瞎编</b>。</div>';
      return;
    }
    区.innerHTML = 记录.map(function (对, i) {
      return '<div style="margin:0">' +
        '<div style="font-weight:600;margin:0 0 4px;font-size:13px">' + esc(对.问) + '</div>' +
        '<div style="font-size:13px;line-height:1.7">' + 对.答 + '</div>' +
        '</div>' +
        (i < 记录.length - 1
          ? '<hr style="border:0;border-top:1px solid var(--line,#eee);margin:12px 0">' : '');
    }).join('');
    try { 区.scrollTop = 区.scrollHeight } catch (e) {}
  }

  var API = { 挂: 挂, 问: 问, 库: 库, 查依赖: 查依赖, 依赖: function () { return 根.制卡依赖表 || null } };
  try { if (根) 根.百科助手 = API } catch (e) {}
  if (typeof module !== 'undefined' && module && module.exports) module.exports = API;
})();
