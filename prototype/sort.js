/* ============================================================
   sort.js · 批量归类
   ------------------------------------------------------------
   用户：「大型卡（150 多条词条），导入后，切换不通标签页，会很卡，
          甚至卡死，想尽一切办法优化。而且，有什么办法能快速手动让
          制作者切换卡的模块，而不是进去一个一个点着改」

   （性能那半边在 engine.js：MMR 从 O(n³) 改成 O(n²)、
     analyzeLinks 把降大小写提出循环。这一页解决后半句。）

   **导进来的卡全落在同一个子板块里。** 宝可梦那张 153 条全是
   「概念 / 世界观规则」—— 要分成地区、人物、事件、道具……
   一条一条点进去改，改到第 20 条就烦了。

   这一页就是为那件事做的：
     · 一屏看见全部条目（标题 + 现在的归属 + 正文开头）
     · 勾选（支持 Shift 连选、全选、只选某一类）
     · 顶上一排「把选中的移到 → 板块 / 子板块」
     · 每行也能单独改（下拉直接换）

   **编号会顺带重排**（C7 → I8 这种）：导进来整整齐齐全是 C 开头，
   分到实体里去之后看着还是乱的。但**被别处引用的一律不动**
   （links / 场景锚点指着它），改了就成悬空指针 —— 那部分在服务端。
   ============================================================ */

var SORT = {
  选: {},           /* short -> true */
  过滤: '',
  板: '',           /* 只看某个板块，'' = 全部 */
  上次点: -1,       /* Shift 连选用 */
  改过: 0,          /* 这次会话改了多少条（用在提示里） */
  忙: false,
  建议: null,
  建议表: {},
  AI缓存: null,     /* /api/ai/status 的结果。点勾选框时不再重问 */
  选建议: {},       /* short -> true */
  在跑: '',         /* '' | '规则' | 'AI' —— 正在算什么 */
  上一条数: 0
};

function openSort() {
  /* 回收站 / 辅助任务 / 换工程 和它是同一类东西（覆盖式面板），别同时开着 */
  关其他面板('sortpanel');
  var el = document.getElementById('sortpanel');
  if (el) el.className = 'params';
  SORT.选 = {}; SORT.上次点 = -1;
  SORT.AI缓存 = null;          /* 每次开面板重问一遍 —— 可能刚在别处填了 key */
  renderSort();
}

function closeSort() {
  var el = document.getElementById('sortpanel');
  if (el) el.className = 'params hidden';
}

/* 现在这一页按过滤条件看得见哪些条目 */
function sortList() {
  var 词 = String(SORT.过滤 || '').trim().toLowerCase();
  return CARD.entries.filter(function (e) {
    if (SORT.板 && e.board !== SORT.板) return false;
    if (!词) return true;
    var 全 = (e.title + ' ' + (e.aliases || []).join(' ') + ' ' + String(e.body || '').slice(0, 200)).toLowerCase();
    return 全.indexOf(词) >= 0;
  });
}

function sortCounts() {
  var n = { entity: 0, event: 0, concept: 0 };
  CARD.entries.forEach(function (e) { if (n[e.board] !== undefined) n[e.board]++ });
  return n;
}

function renderSort() {
  var el = document.getElementById('sortpanel');
  if (!el) return;
  var 列 = sortList();
  var 数 = sortCounts();
  var 选了 = Object.keys(SORT.选).filter(function (k) { return SORT.选[k] });
  var h = '';

  h += '<div class="phead"><h2>批量归类</h2>' +
    '<span class="phead-sub">导进来的卡通常全挤在一个子板块里 —— 在这儿一次挪一批</span>' +
    '<button class="run-btn ghost" id="sort-close" style="margin-left:auto">关掉</button></div>';

  /* ---------- 现状 + 工具条 ---------- */
  h += '<div class="pcard"><div class="pcard-title">这张卡现在的分布' +
    '<span class="pcard-sub">点一个色块只看那一类</span></div>';
  h += '<div class="sort-stat">';
  [['', '全部', CARD.entries.length], ['entity', '实体', 数.entity], ['event', '事件', 数.event], ['concept', '概念', 数.concept]]
    .forEach(function (x) {
      h += '<button class="sort-chip' + (SORT.板 === x[0] ? ' on' : '') + '" data-sortboard="' + x[0] + '">' +
        x[1] + ' <b>' + x[2] + '</b></button>';
    });
  h += '</div></div>';

  /* ============================================================
     **一键整理 / 让 AI 看看。**
     ------------------------------------------------------------
     用户：「帮我进行分类……能否做这么一个一键整理的功能」
           「做一个 ai 接口……让 ai 分析并归纳总结，甚至一键填写」

     两个按钮干同一件事：看一遍全部条目，说「这条该挪到哪儿」。
       规则 —— 免费、离线、瞬间。看形状（标题、正文开头）。
       AI   —— 读得懂内容，但要走网络、要花钱、几十秒。

     结果都进下面那张表：每行一条建议 + 为什么，勾上再应用。
     **绝不自动写盘** —— 猜错一条的代价是作者要改回来，
     写错一批的代价是他以后不信这个按钮了。
     ============================================================ */
  h += '<div class="pcard">';
  h += '<div class="pcard-title">让程序看一眼' +
    '<span class="pcard-sub">它会说「这条该挪到哪儿」，你勾完再决定</span></div>';
  h += '<div class="sort-bar">';
  h += '<button class="run-btn" id="sort-tidy"' + (SORT.在跑 ? ' disabled' : '') + '>一键整理（规则）</button>';
  h += '<button class="run-btn" id="sort-ai"' + (SORT.在跑 ? ' disabled' : '') + '>让 AI 看看</button>';
  h += '<span class="sort-hint">' + (SORT.在跑
    ? (SORT.在跑 === 'AI' ? 'AI 在读这张卡……大卡要一分多钟，别关页面' : '正在整理……')
    : '规则看标题和正文开头 —— 免费、几毫秒；AI 读内容 —— 要走网络、几十秒') + '</span>';
  h += '</div>';
  h += '<div class="pnote" style="margin-top:8px">' +
    '建议不会自动写进去 —— 先看一遍，觉得不对的取消勾选。</div>';
  h += '</div>';

  /* ============================================================
     **AI 那半边：接上没、用哪个、要不要自己填。**
     ------------------------------------------------------------
     用户：「点一下自动接入已经在 dsh 接好的 api，或者自己手动接」

     装在 ElecKoi 的机器上：**已经接好了** —— 工作室直接读 DSH 的凭据，
     这儿只显示「已接上（来自 ElecKoi）· 后四位 xxxx」。

     别人拿到这个工具：自己填一份。**key 只发给本机这个服务**，
     存进 studio 自己的 ai.json，跟 DSH 那份互不影响。
     界面上下次也只显示后四位 —— 不会再吐出来。
     ============================================================ */
  h += '<div class="pcard" id="ai-box"><div class="pcard-title">AI 接口' +
    '<span class="pcard-sub">不接也能用「一键整理」—— 那个是本机算的</span></div>';
  h += '<div id="ai-line" class="sort-bar"><span class="sort-hint">正在看……</span></div>';
  h += '<div id="ai-form" class="sort-bar hidden" style="margin-top:10px">' +
    '<input class="sort-search" id="ai-key" type="password" placeholder="API Key（sk-…）" autocomplete="off">' +
    '<input class="sort-search" id="ai-url" placeholder="接口地址（默认 https://api.deepseek.com）">' +
    '<input class="sort-search" id="ai-model" list="ai-model-hints" placeholder="模型 ID（按供应商填写）" aria-label="AI 模型 ID" autocomplete="off">' +
    '<datalist id="ai-model-hints"><option value="deepseek-flash"><option value="deepseek-v4-pro"></datalist>' +
    '<button class="run-btn" id="ai-save">存下来</button>' +
    '<button class="run-btn ghost" id="ai-forget" title="忘掉手填的那份，回到读 ElecKoi 的">忘掉</button>' +
    '</div>';
  h += '<div class="pnote" style="margin-top:8px">key 只发给本机这个服务，' +
    '存在 ai.json 里，<b>不会出现在网页上</b> —— 下次也只显示后四位。</div>';
  h += '</div>';

  h += '<div class="pcard">';
  h += '<div class="sort-bar">';
  h += '<input class="sort-search" id="sort-search" placeholder="搜标题、别名、正文…" value="' + esc(SORT.过滤) + '">';
  h += '<span class="sort-hint">' + 列.length + ' 条' + (SORT.板 || SORT.过滤 ? '（筛过的）' : '') + '</span>';
  h += '<button class="run-btn ghost" id="sort-all">全选这 ' + 列.length + ' 条</button>';
  h += '<button class="run-btn ghost" id="sort-none">清空选择</button>';
  h += '</div>';

  /* ---------- 批量改 ---------- */
  /* ---------- 动作条：建议模式 / 手动模式 ---------- */
  if (SORT.建议) {
    /* 建议模式：只剩「应用」 */
    var 选了几 = SORT.建议.filter(function (x) { return SORT.选建议[x.short] }).length;
    h += '<div class="sort-act' + (选了几 ? '' : ' off') + '">';
    h += '<span class="sort-pick">勾了 <b>' + 选了几 + '</b> 条</span>';
    h += '<button class="run-btn" id="sort-apply">' + (选了几 ? '应用这 ' + 选了几 + ' 条' : '应用') + '</button>';
    h += '<button class="run-btn ghost" id="sort-ai-all">全勾上</button>';
    h += '<button class="run-btn ghost" id="sort-ai-none">一条都不要</button>';
    h += '<label class="sort-chk"><input type="checkbox" id="sort-renum" checked> 顺带重排编号</label>';
    h += '</div>';
    h += '<div class="pnote" style="margin-top:8px">' +
      '应用之前<b>不会动你的卡</b>。' +
      '被别处引用过的编号还是不会重排 —— 那部分和手动挪一样。</div>';
    h += '</div>';
  } else {
    h += '<div class="sort-act' + (选了.length ? '' : ' off') + '">';
    h += '<span class="sort-pick">已选 <b>' + 选了.length + '</b> 条</span>';
    h += '<span class="sort-arrow">移到</span>';
    h += '<select class="sort-sel" id="sort-board">' +
      ['entity', 'event', 'concept'].map(function (b) {
        return '<option value="' + b + '">' + esc(BOARDS[b].label) + '</option>';
      }).join('') + '</select>';
    h += '<select class="sort-sel" id="sort-sub">' + subOptions('entity') + '</select>';
    h += '<button class="run-btn" id="sort-go">挪过去</button>';
    h += '<label class="sort-chk"><input type="checkbox" id="sort-renum" checked> 顺带重排编号</label>';
    h += '</div>';
    h += '<div class="pnote" style="margin-top:8px">' +
      '<b>编号重排</b>：把 C7 这种改成跟新板块配套的（I8 / E3）。' +
      '<b>被别处引用过的编号不会动</b> —— 条目之间的关联和场景锚点指着它，' +
      '改了就成了悬空指针（不报错，只是关联图上少几条线）。</div>';
    h += '</div>';
  }
    '<b>编号重排</b>：把 C7 这种改成跟新板块配套的（I8 / E3）。' +
    '<b>被别处引用过的编号不会动</b> —— 条目之间的关联和场景锚点指着它，' +
    '改了就成了悬空指针（不报错，只是关联图上少几条线）。</div>';
  h += '</div>';

  /* ---------- 列表 ---------- */
  h += '<div class="pcard"><div class="pcard-title">' + (SORT.建议 ? '建议' : '条目') +
    '<span class="pcard-sub">Shift 点一下可以连选一段</span></div>';
  if (!列.length) {
    h += '<div class="pnote">没有符合条件的条目。</div>';
  } else {
    h += '<div class="sort-list">';
    列.forEach(function (e, i) {
      var 题 = String(e.title || '').replace(/\s+/g, ' ').slice(0, 40);
      var 开头 = String(e.body || '').replace(/\s+/g, ' ').slice(0, 60);
      var 勾了的 = SORT.建议 ? SORT.选建议[e.short] : SORT.选[e.short];
      h += '<div class="sort-row' + (勾了的 ? ' on' : '') + '" data-sortrow="' + esc(e.short) + '" data-i="' + i + '">';
      h += '<span class="sort-box" data-sortbox="' + esc(e.short) + '">' + (勾了的 ? '✓' : '') + '</span>';
      h += '<span class="sort-short">' + esc(e.short) + '</span>';
      h += '<span class="sort-main"><b>' + esc(题 || '(没写标题)') + '</b>' +
        (开头 ? '<em>' + esc(开头) + '</em>' : '') + '</span>';
      if (SORT.建议) {
        /* ---------- 建议模式：只说「挪到哪儿、为什么」 ---------- */
        var 一 = SORT.建议表[e.short] || {};
        var 现 = 一.现 || (e.board + '/' + e.sub);
        var 新 = 一.板 && 一.子 ? (一.板 + '/' + 一.子) : 现;
        var 会变 = 新 !== 现;
        var 说法 = function (k) {
          var p = String(k).split('/');
          return (BOARDS[p[0]] ? BOARDS[p[0]].label : p[0]) + ' · ' +
            (BOARDS[p[0]] && BOARDS[p[0]].subs[p[1]] ? BOARDS[p[0]].subs[p[1]].label : p[1]);
        };
        h += '<span class="sort-move">';
        if (会变) h += '<em>' + esc(说法(现)) + '</em> → <b>' + esc(说法(新)) + '</b>';
        else h += '<span class="sort-keep">不用动</span>';
        h += '</span>';
        if (一.为什么) h += '<span class="sort-why">' + esc(一.为什么) + '</span>';
      } else {
        h += '<select class="sort-sel mini" data-sortone="' + esc(e.short) + '" data-role="board">' +
          ['entity', 'event', 'concept'].map(function (b) {
            return '<option value="' + b + '"' + (e.board === b ? ' selected' : '') + '>' + esc(BOARDS[b].label) + '</option>';
          }).join('') + '</select>';
        h += '<select class="sort-sel mini" data-sortone="' + esc(e.short) + '" data-role="sub">' + subOptions(e.board, e.sub) + '</select>';
      }
      h += '</div>';
    });
    h += '</div>';
  }
  h += '</div>';

  h += '<div class="sort-foot">' +
    /* **这个 span 原来不存在。**
       msg() 一直往 '#sort-msg' 里写 —— 而页面上没有这个元素，
       于是「挪好了 46 条」「AI 看完了…」这些提示**一条都没显示过**，
       而且是静默的（getElementById 返回 null，msg() 里面有个 if 挡着）。 */
    '<span class="pnote sort-msg" id="sort-msg"></span>' +
    '<button class="run-btn ghost" id="sort-bottom-close">关掉</button>' +
    '<span class="pnote" style="margin:0">改完直接落盘。<b>撤销</b>（顶栏那个）也能退回来。</span></div>';

  el.innerHTML = h;
  画AI行();
  if (SORT.改过) msg('这次一共挪了 ' + SORT.改过 + ' 条。');
}

function subOptions(board, 选中的) {
  var b = BOARDS[board];
  if (!b) return '';
  return Object.keys(b.subs).map(function (k) {
    return '<option value="' + k + '"' + (选中的 === k ? ' selected' : '') + '>' + esc(b.subs[k].label) + '</option>';
  }).join('');
}

/* ============================================================
   **AI 那一行的状态。**
   ------------------------------------------------------------
   每次开面板都去问一遍服务端 —— 作者可能刚在别处填了 key，
   也可能刚把 ElecKoi 装好。缓存一份只会显示过期的东西。

   **只显示后四位。** 服务端根本不下发完整的 key，
   所以就算想显示也显示不出来 —— 这是故意的。
   ============================================================ */
/* ============================================================
   **AI 那一行的状态。**
   ------------------------------------------------------------
   **带缓存。** 这个函数挂在 renderSort 的尾巴上，
   而 renderSort 是「点一下勾选框就重画一遍」——
   不带缓存的话，作者勾 20 条就是 20 个 HTTP 请求。
   实测确实是这样（每点一次发一个）。

   缓存什么时候失效：
     · 开面板的时候（可能刚在别处填了 key）
     · 存了 / 忘了 key 之后
     · 试完一次之后

   **只显示后四位。** 服务端根本不下发完整的 key。
   ============================================================ */
function 画AI行(重问) {
  var 线 = document.getElementById('ai-line');
  if (!线) return;
  var 画 = function (d) {
    if (!d || !d.ok) return;
    var h = '';
    if (d.接上了) {
      h += '<span class="sort-hint">✓ 已接上　' +
        (d.来源 === 'DSH' ? '来自 ElecKoi，不用填' : '手填的') +
        '　后四位 ' + esc(d.只是尾巴) + '　整理模型 ' + esc(d.模型) + '</span>';
      h += '<button class="run-btn ghost" id="ai-test">试整理接口</button>';
      h += '<button class="run-btn ghost" id="ai-open">改一下</button>';
    } else {
      h += '<span class="sort-hint">还没接上' + (d.因为 ? '（' + esc(d.因为) + '）' : '') + '</span>';
      h += '<button class="run-btn" id="ai-open">自己填一个</button>';
    }
    if (d.一键选定) h += '<span class="sort-hint">一键制卡已选定 ' + esc(d.一键选定.提供方) + ' / ' + esc(d.一键选定.模型) + '</span>';
    if (d.一键设置错误) h += '<span class="sort-hint">' + esc(d.一键设置错误) + '</span>';
    线.innerHTML = h;
  };
  if (SORT.AI缓存 && !重问) { 画(SORT.AI缓存); return }
  fetch('/api/ai/status').then(function (r) { return r.json() }).then(function (d) {
    SORT.AI缓存 = d;
    画(d);
  }).catch(function () {
    线.innerHTML = '<span class="sort-hint">问不到服务端</span>';
  });
}

function msg(文) {
  var el = document.getElementById('sort-msg');
  if (!el) return;
  el.textContent = 文;
  el.className = 'pnote sort-msg on';
}

/* ---------- 提交 ---------- */
function 归类(条目, 重排) {
  if (!条目.length) return;
  if (SORT.忙) return;
  SORT.忙 = true;
  fetch('/api/reclass', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 条目: 条目, 重排编号: 重排 !== false })
  }).then(function (r) { return r.json() }).then(function (d) {
    SORT.忙 = false;
    if (!d.ok) { window.alert(AI失败说明(d, '没改成')); return }
    SORT.改过 += d.改了;
    /* **改完要把卡重新读一遍** —— 编号可能重排了，本地那份对不上 */
    var 再来 = (STORE.reload || STORE.boot);
    再来.call(STORE).then(function () {
      render();
      renderSort();
      var 文 = '挪好了 ' + d.改了 + ' 条';
      if ((d.重排了 || []).length) 文 += '，重排了 ' + d.重排了.length + ' 个编号';
      if ((d.没重排 || []).length) 文 += '（' + d.没重排.length + ' 个编号被别处引用，留着了）';
      msg(文 + '。');
    }).catch(function () { renderSort() });
  }).catch(function (e) {
    SORT.忙 = false;
    window.alert('出错：' + e.message);
  });
}

/* ---------- 事件 ---------- */
document.addEventListener('click', function (ev) {
  var t = ev.target;
  if (!t || !t.closest) return;

  /* 左栏那个入口 */
  if (t.closest('#open-sort')) { openSort(); return }
  /* **点到页签（换页）就关掉。** 它是覆盖式面板，不关会一直盖着新页面。 */
  if (t.closest('[data-mode]') && !t.closest('#sortpanel')) { closeSort(); }

  if (t.closest('#sort-close') || t.closest('#sort-bottom-close')) { closeSort(); return }

  /* 只看某一类 */
  var 板 = t.closest('[data-sortboard]');
  if (板) { SORT.板 = 板.getAttribute('data-sortboard'); SORT.上次点 = -1; renderSort(); return }

  /* ============================================================
     **一键整理 / 让 AI 看看。**
     ------------------------------------------------------------
     两个按钮最后都走同一条路：拿到一串建议 → 进「建议模式」。
     区别只是谁算的：规则在本地算，AI 走网络。
     ============================================================ */
  /* ---------- AI 那半边 ---------- */
  if (t.closest('#ai-open')) {
    var 表 = document.getElementById('ai-form');
    if (表) 表.className = 'sort-bar';
    var u = document.getElementById('ai-url');
    if (u && !u.value) u.value = 'https://api.deepseek.com';
    return;
  }

  if (t.closest('#ai-save')) {
    var kk = document.getElementById('ai-key');
    var uu = document.getElementById('ai-url');
    var mm = document.getElementById('ai-model');
    if (!kk || !kk.value.trim()) { window.alert('key 还没填'); return }
    fetch('/api/ai/config', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: kk.value.trim(), baseURL: uu ? uu.value.trim() : '', model: mm ? mm.value : '' }) })
      .then(function (r) { return r.json() }).then(function (d) {
        if (!d.ok) { window.alert(AI失败说明(d, '没存上', { 带指路: false })); return }
        kk.value = '';   /* **立刻清掉框里的 key** —— 别留在页面上 */
        var 表2 = document.getElementById('ai-form'); if (表2) 表2.className = 'sort-bar hidden';
        画AI行(true);   /* 强制重问 —— 刚改过 */
      }).catch(function (e) { window.alert('出错：' + e.message) });
    return;
  }

  if (t.closest('#ai-forget')) {
    if (!window.confirm('忘掉手填的 key？\n（如果 ElecKoi 里有配好的，会自动用那个）')) return;
    fetch('/api/ai/forget', { method: 'POST' }).then(function (r) { return r.json() }).then(function () {
      var 表3 = document.getElementById('ai-form'); if (表3) 表3.className = 'sort-bar hidden';
      画AI行(true);   /* 强制重问 —— 刚改过 */
    });
    return;
  }

  if (t.closest('#ai-test')) {
    var 钮 = t.closest('#ai-test');
    钮.disabled = true; 钮.textContent = '在试……';
    fetch('/api/ai/test', { method: 'POST' }).then(function (r) { return r.json() }).then(function (d) {
      msg(d.ok ? ('通了 —— ' + d.毫秒 + 'ms，它回的：' + d.回的 + '（实际用的模型 ' + d.模型 + '）')
               : AI失败说明(d, '没通'));
      钮.disabled = false; 钮.textContent = '试一下';
       if (!d.ok) 画AI行(true);   /* 没通 —— 状态可能不对，重问一遍 */
    }).catch(function (e) { 钮.disabled = false; 钮.textContent = '试一下'; window.alert(AI失败说明(e, '试不通')) });
    return;
  }

  if (t.closest('#sort-tidy') || t.closest('#sort-ai')) {
    var 是AI = !!t.closest('#sort-ai');
    SORT.在跑 = 是AI ? 'AI' : '规则';
    renderSort();
    var 地址 = 是AI ? '/api/ai/classify' : '/api/tidy';
    var 体 = 是AI ? { 批: 20, 范围: '全部' } : {};
    fetch(地址, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(体) })
      .then(function (r) { return r.json() })
      .then(function (d) {
        SORT.在跑 = '';
        if (!d.ok) { SORT.建议 = null; renderSort(); window.alert(AI失败说明(d, '没算成')); return }
        SORT.上一条数 = d.看了 || 0;
        SORT.建议 = d.建议 || [];
        /* 建个表 —— 画 153 行时每行都要找自己那条建议，
           线性找就是 153×153，看着不慢但没必要。 */
        SORT.建议表 = {};
        SORT.建议.forEach(function (x) { SORT.建议表[x.short] = x });
        /* **默认只勾「要动的」** —— 说要挪的那些。
           「不用动」的那些留着显示（让作者看到程序看过了），
           但默认不勾 —— 勾了也没意义，挪到自己还是自己。 */
        SORT.选建议 = {};
        SORT.建议.forEach(function (x) {
          if (x.板 + '/' + x.子 !== x.现) SORT.选建议[x.short] = true;
        });
        SORT.选 = {}; SORT.上次点 = -1;
        renderSort();
        var 文 = (是AI ? 'AI 看完了' : '整理完了') + '：' + SORT.建议.length + ' 条里有 ' +
          SORT.建议.filter(function (x) { return x.板 + '/' + x.子 !== x.现 }).length + ' 条建议挪一下';
        if (d.用量) 文 += '（' + d.花了秒 + ' 秒，' + d.用量 + ' token）';
        if (d.拿不准) 文 += '，' + d.拿不准 + ' 条它没把握 —— 留着没动';
        if (d.失败的批) 文 += '，**有 ' + d.失败的批 + ' 批没算成**：' + (d.失败原因 ? AI失败说明(d.失败原因, d.最后错, { 带指路: false }) : (d.最后错 || ''));
        if (d.少回) 文 += '，模型少回了 ' + d.少回 + ' 条';
        msg(文 + '。');
      })
      .catch(function (e) { SORT.在跑 = ''; renderSort(); window.alert(AI失败说明(e, '没算成')) });
    return;
  }

  if (t.closest('#sort-ai-all')) {
    (SORT.建议 || []).forEach(function (x) { SORT.选建议[x.short] = true });
    renderSort(); return;
  }
  if (t.closest('#sort-ai-none')) {
    SORT.选建议 = {}; renderSort(); return;
  }

  /* 应用选中的建议 —— 走的就是「挪过去」那条路，只是一次多条 */
  if (t.closest('#sort-apply')) {
    var 勾 = (SORT.建议 || []).filter(function (x) { return SORT.选建议[x.short] && x.板 + '/' + x.子 !== x.现 });
    if (!勾.length) { window.alert('一条都没勾 —— 或者勾上的都是「不用动」'); return }
    var 框 = document.getElementById('sort-renum');
    SORT.建议 = null;   /* **先退出建议模式** —— 不然应用完列表还是旧的建议 */
    归类(勾.map(function (x) { return { short: x.short, board: x.板, sub: x.子 } }), 框 ? 框.checked : true);
    return;
  }

  if (t.closest('#sort-all')) {
    if (SORT.建议) { sortList().forEach(function (e) { SORT.选建议[e.short] = true }) }
    else { sortList().forEach(function (e) { SORT.选[e.short] = true }) }
    renderSort(); return;
  }
  if (t.closest('#sort-none')) {
    if (SORT.建议) SORT.选建议 = {}; else SORT.选 = {};
    SORT.上次点 = -1; renderSort(); return;
  }
  if (t.closest('#sort-go')) {
    var 选 = Object.keys(SORT.选).filter(function (k) { return SORT.选[k] });
    if (!选.length) { window.alert('先勾几条 —— 或者按「全选」'); return }
    var b = document.getElementById('sort-board');
    var s = document.getElementById('sort-sub');
    var r = document.getElementById('sort-renum');
    归类(选.map(function (k) { return { short: k, board: b.value, sub: s.value } }), r ? r.checked : true);
    return;
  }

  /* 勾选（点方框或者点空白都行；Shift 连选） */
  var 行 = t.closest('[data-sortrow]');
  if (行 && !t.closest('select')) {
    var 短 = 行.getAttribute('data-sortrow');
    var i = Number(行.getAttribute('data-i'));
    var 列 = sortList();
    /* 建议模式写「选建议」，手动模式写「选」—— 两份选择互不干扰 */
    var 盒 = SORT.建议 ? SORT.选建议 : SORT.选;
    if (ev.shiftKey && SORT.上次点 >= 0) {
      var a = Math.min(SORT.上次点, i), z = Math.max(SORT.上次点, i);
      var 设 = !盒[短];
      for (var k = a; k <= z; k++) if (列[k]) 盒[列[k].short] = 设;
    } else {
      盒[短] = !盒[短];
      SORT.上次点 = i;
    }
    /* ============================================================
       **只改点中的那一行，别整张重画。**
       ------------------------------------------------------------
       原来这里也是 renderSort() —— 重建 153 行。
       量出来每次点击 11 ms：不卡，但连着点十几个就能感觉出来，
       而且滚动位置、鼠标下的元素全被换掉。

       勾选只影响两样东西：那一行的样子、上头「已选 N 条」那个数。
       改这两处就行。
       ============================================================ */
    var 列全 = document.querySelectorAll('#sortpanel .sort-row');
    var 从 = (ev.shiftKey && SORT.上次点 >= 0) ? Math.min(SORT.上次点, i) : i;
    var 到 = (ev.shiftKey && SORT.上次点 >= 0) ? Math.max(SORT.上次点, i) : i;
    for (var n2 = 从; n2 <= 到; n2++) {
      var 一个 = 列全[n2];
      if (!一个) continue;
      var 号 = 一个.getAttribute('data-sortrow');
      var 中 = !!盒[号];
      var 框 = 一个.querySelector('.sort-box');
      if (中) { 一个.classList.add('on'); if (框) 框.textContent = '✓' }
      else { 一个.classList.remove('on'); if (框) 框.textContent = '' }
    }
    /* 上头的计数 */
    var 选几个 = Object.keys(盒).filter(function (k) { return 盒[k] }).length;
    var 数位 = document.querySelector('#sortpanel .sort-pick b');
    if (数位) 数位.textContent = 选几个;
    var 条 = document.querySelector('#sortpanel .sort-act');
    if (条) 条.className = 'sort-act' + (选几个 ? '' : ' off');
    var 应 = document.getElementById('sort-apply');
    if (应) 应.textContent = 选几个 ? '应用这 ' + 选几个 + ' 条' : '应用';
    return;
  }
});

/* 下拉：板块一换，子板块的选项也要跟着换 */
document.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!t) return;

  if (t.id === 'sort-board') {
    var z = document.getElementById('sort-sub');
    if (z) z.innerHTML = subOptions(t.value);
    return;
  }

  var 单 = t.getAttribute && t.getAttribute('data-sortone');
  if (单) {
    var 角 = t.getAttribute('data-role');
    /* **板块和子板块要一起提交** —— 只传板块的话，服务端会拿到
       一个不属于那个板块的子板块，整批被挡下来。 */
    var 该条 = CARD.entries.filter(function (e) { return e.short === 单 })[0];
    if (!该条) return;
    var 板 = 角 === 'board' ? t.value : 该条.board;
    var 子;
    if (角 === 'board') {
      子 = Object.keys(BOARDS[板].subs)[0];       /* 换板块时先落到它的第一个子板块 */
    } else {
      子 = t.value;
    }
    归类([{ short: 单, board: 板, sub: 子 }], false);   /* 单条改不动编号 —— 那样会打乱别处的选择 */
    return;
  }

  /* 搜索框：输入就重画（153 条本地过滤，够快） */
  if (t.id === 'sort-search') { SORT.过滤 = t.value; SORT.上次点 = -1; renderSort(); return }
});
