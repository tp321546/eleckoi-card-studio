/* ============================================================
   造世界 · AI 改造台（Q73 · 2026-10-31）
   ------------------------------------------------------------
   作者原话：「插件里直接对 AI 提需求，让它按意思改道具、装备、功法、人物、
   资质、格式、EJS、变量、设定库、正则。」

   这一层管四件**真事**，一样判断都不做：① 白名单 / 现值 调 `造世界改造台取`（只读）；
   ② 问服务端 `POST /api/ai/patch`（只回草稿，不写盘）；③ 校验 调 `改造台.校验补丁`
   （**判据只有那一份**，这里不重写一行）；④ 面板：状态 → HTML + 只重画那一块。

   ---- 这一版**一个字节都不写进卡** ----
   提需求 → AI 出补丁 → 本地校验 → 人话 diff → 作者确认。确认只把
   `态.已确认` 置真。全文件没有 STORE.create / STORE.update / vSaveVars /
   saveRegex / K.存 —— 想真改卡是下一批的事（要连带词条 / 变量 / EJS / 正则）。

   ---- 状态只有一份：`GT` 住在这里（模块级）----
   段层通过 `面板HTML()` **只读**，写只经 `处理()`。段层自己存一份就是两处状态。
   事件层认出 `data-gt` 就调 `处理(容器, 钮, 值, 上下文)`；这一层**不挂监听**
   （挂第二个就是点一下跑两次），也不从 `钮` 上读 `.value`（值由事件层递进来，
   门禁里没有真 DOM 也能喂）。
   ============================================================ */
(function () {
  'use strict';
  var 根 = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : this);

  function 模(名) { return 根[名] || null }
  function 文(x) { return x == null ? '' : String(x).trim() }
  function 是数组(x) { return Object.prototype.toString.call(x) === '[object Array]' }
  function 是对象(x) { return !!x && typeof x === 'object' && !是数组(x) }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }
  /* 一、状态 + 模块在不在 */
  var GT = null;
  var 缺模块话 = '「改造台」模块没载上（index.html 缺 改造台-模板.js / 改造台.js）—— 改造不了';
  var 缺取值话 = '「改造台取值」模块没载上（index.html 缺 造世界-改造台-取.js）—— 不知道这一条现在是什么样，不敢问';

  function 取状态() {
    if (GT) return GT;
    var A = 模('改造台');
    if (!A || typeof A.新状态 !== 'function') return null;
    GT = A.新状态();
    return GT;
  }
  function 设状态(新) { GT = 新 || null }
  function 改造台在吗() {
    var A = 模('改造台');
    if (!A || typeof A.提示词 !== 'function' || typeof A.校验补丁 !== 'function') return null;
    if (typeof A.人话diff !== 'function' || typeof A.类们 !== 'function' || !A.类们().length) return null;
    return A;
  }
  function 取值在吗() {
    var Q = 模('造世界改造台取');
    return (Q && typeof Q.白名单 === 'function' && typeof Q.取现条目 === 'function') ? Q : null;
  }
  /* 二、上下文：页面给的那几个出口，缺了也不许抛 */
  function 取重画(上下文, 容器) {
    if (上下文 && typeof 上下文.重画 === 'function') return 上下文.重画;
    return function () {
      var P = 模('造世界页');
      if (P && typeof P.渲染 === 'function' && 容器) P.渲染(容器);
    };
  }
  function 说(上下文, 话, 类) {
    if (上下文 && typeof 上下文.提示 === 'function') return 上下文.提示(话, 类);
  }
  function 取义(上下文) {
    if (上下文 && typeof 上下文.读 === 'function') return 上下文.读();
    var P = 模('造世界页');
    return (P && typeof P.读 === 'function') ? P.读() : null;
  }
  /* 三、只重画面板那一块：整页重画会把输入框和滚动位置一起重建（打了一半的
     需求没了，作者以为点错了），所以有 `[data-gt-host]` 就只换它的 innerHTML。 */
  function 刷面板(上下文, 容器) {
    var 主 = null;
    var D = 根.document;
    if (D && typeof D.querySelector === 'function') {
      try { 主 = D.querySelector('[data-gt-host="1"]'); } catch (e) { 主 = null }
    }
    if (主 && 取状态()) {
      var h = '';
      try { h = 面板HTML() || '' } catch (e) { h = '' }
      if (h) { 主.innerHTML = h; return }
    }
    取重画(上下文, 容器)();
  }
  /* 四、处理：事件层递进来的那一下 */
  function 处理(容器, 钮, 值, 上下文) {
    var 态 = 取状态();
    if (!态) { 说(上下文, 缺模块话, 'bad'); return }
    if (!钮 || typeof 钮.getAttribute !== 'function') return;
    var 动 = 钮.getAttribute('data-gt');
    var v = (值 == null) ? String(钮.value == null ? '' : 钮.value) : String(值);

    /* 选类 / 条目 / 需求：只改状态。**不重画**（重画会丢焦点和光标） */
    if (动 === '选类') {
      态.类 = 文(v);
      态.草稿 = null; 态.校验 = null; 态.已确认 = false; 态.错 = ''; 态.信息 = '';
      刷面板(上下文, 容器);
      return;
    }
    if (动 === '条目') { 态.条目 = v.slice(0, 60); return }
    if (动 === '需求') { 态.需求 = v.slice(0, 400); return }
    if (动 === '问' || 动 === '重问') return 问(上下文, 容器);
    if (动 === '确认') return 确认(上下文, 容器);
    if (动 === '关') {
      var A = 改造台在吗();
      设状态(A ? A.新状态() : null);
      取重画(上下文, 容器)();
    }
  }
  /* 五、问：空需求不发请求 → 现值 → 提示词 → 服务端 → 校验 */
  function 问(上下文, 容器) {
    var 态 = 取状态(), A = 改造台在吗();
    if (!A) { 说(上下文, 缺模块话, 'bad'); return }
    /* **防连点**：`在问` 一真就不再发第二次 —— AI 一次几十秒，连点三下就是
       三份账单、三份回来的补丁抢同一块面板。 */
    if (态.在问) return;
    /* 空着手点按钮**只出一句人话**，一个请求都不发（空需求 AI 只能瞎猜，
       回来的补丁还会被全退 —— 白等一分钟）。 */
    if (!文(态.需求)) {
      态.错 = ''; 态.信息 = '先在「要改什么」里写一句人话（比如：这件剑太强了，降一阶）';
      刷面板(上下文, 容器);
      return;
    }
    if (!文(态.条目)) {
      态.错 = ''; 态.信息 = '还要写「改哪一条」的名字 —— 改造台只改已经有的条目，不新建';
      刷面板(上下文, 容器);
      return;
    }
    var Q = 取值在吗();
    if (!Q) { 态.错 = 缺取值话; 刷面板(上下文, 容器); return }
    var f = 根.fetch;
    if (typeof f !== 'function') {
      态.错 = '这个环境没有 fetch —— 起服务（start.cmd）之后再来';
      刷面板(上下文, 容器);
      return;
    }

    var 义 = 取义(上下文);
    var W = {}, 现 = null, 题 = '';
    try {
      W = Q.白名单(义);
      现 = Q.取现条目(态.类, 态.条目, 义);
    } catch (e) {
      态.错 = '读这一条现在是什么样的时候出错了：' + ((e && e.message) || e);
      刷面板(上下文, 容器);
      return;
    }
    if (!现) {
      态.错 = '没找到「' + 文(态.条目) + '」这一条：名字要写全（这一类只改已经有的条目，不新建）';
      刷面板(上下文, 容器);
      return;
    }
    try { 题 = A.提示词(态.类, W, 态.需求, 现) || '' } catch (e) { 题 = '' }
    if (!题) {
      态.错 = '提示词没拼出来（九类的字段表没载上：index.html 缺 改造台-模板.js？）';
      刷面板(上下文, 容器);
      return;
    }

    态.在问 = true;
    态.错 = ''; 态.信息 = ''; 态.草稿 = null; 态.校验 = null; 态.已确认 = false;
    刷面板(上下文, 容器);

    f('/api/ai/patch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 类: 态.类, 条目: 态.条目, 需求: 态.需求, 提示词: 题 })
    }).then(function (r) {
      return r.json().then(function (d) { return { 码: r.status, 体: d } })
        .catch(function () { return { 码: r.status, 体: null } });
    }).then(function (w) {
      态.在问 = false;
      var d = (w && w.体) || null;
      if (!d) { 态.错 = '服务端回了 ' + w.码 + '，但内容读不出来'; 刷面板(上下文, 容器); return }
      if (w.码 !== 200 || d.ok === false) {
        态.错 = 文(d.message || d.error) || ('服务端报 ' + w.码);
        刷面板(上下文, 容器);
        return;
      }
      if (d.少了) { 态.错 = 文(d.少了); 刷面板(上下文, 容器); return }
      var 规 = null;
      try { 规 = A.校验补丁(态.类, d.草稿, W, 现) } catch (e) { 规 = null }
      if (!规) { 态.错 = '补丁校验出错（改造台模块不完整）'; 刷面板(上下文, 容器); return }
      态.草稿 = d.草稿;
      态.校验 = 规;
      态.信息 = 规.好
        ? ('这一份可以确认了（' + 规.收下.length + ' 处改动）')
        : ('补丁里有 ' + 规.拒收们.length + ' 处不认 —— 理由在下面，改一句需求可以再问');
      刷面板(上下文, 容器);
    }).catch(function (e) {
      态.在问 = false;
      态.错 = '连不上服务端：' + ((e && e.message) || e);
      刷面板(上下文, 容器);
    });
  }
  /* 六、确认：**只记状态 + 给出可复制的补丁**，一个字节都不写卡。
     确认时**再校验一遍**（判据还是 `改造台.校验补丁` 那一份，不另写一条）：
     「AI 回来的那份」和「作者现在看的这份」中间隔着几秒，期间卡可能被别处
     改过 —— 拿旧现值签下去，就是把补丁贴到一个已经变了的地方。 */
  function 确认(上下文, 容器) {
    var 态 = 取状态(), A = 改造台在吗(), Q = 取值在吗();
    if (!A || !态.草稿) return;
    if (!Q) { 态.错 = 缺取值话; 刷面板(上下文, 容器); return }
    var 规 = null;
    try {
      规 = A.校验补丁(态.类, 态.草稿, Q.白名单(取义(上下文)), Q.取现条目(态.类, 态.条目, 取义(上下文)));
    } catch (e) { 规 = null }
    if (!规) { 态.错 = '补丁校验出错（改造台模块不完整）'; 刷面板(上下文, 容器); return }
    态.校验 = 规;
    if (!规.好) {
      态.错 = '这一份不能确认：' + ((规.拒收们[0] && 规.拒收们[0].因) || '一条改动都没有');
      刷面板(上下文, 容器);
      return;
    }
    态.已确认 = true;
    态.错 = '';
    态.信息 = '已确认（这一版**不写卡**：把下面那段补丁复制走，自己贴到该贴的地方）';
    刷面板(上下文, 容器);
  }
  /* 七、面板 HTML：纯状态 → 字符串；类名全部复用现成的 */
  function 类选项(现在) {
    var A = 模('改造台');
    var 列 = (A && typeof A.类们 === 'function') ? A.类们() : [];
    return 列.map(function (t) {
      return '<option value="' + esc(t.键) + '"' + (t.键 === 现在 ? ' selected' : '') + '>' + esc(t.名) + '</option>';
    }).join('');
  }
  /* 能贴走的那一段：只含**校验通过**的那几条（被退的留在 diff 里看原因） */
  function 补丁文(态) {
    var 收 = (态.校验 && 是数组(态.校验.收下)) ? 态.校验.收下 : [];
    var 包 = { 说明: (是对象(态.草稿) ? 文(态.草稿.说明) : ''), 补丁: 收 };
    try { return JSON.stringify(包, null, 2) } catch (e) { return '' }
  }

  function 面板HTML() {
    var 态 = 取状态(), A = 改造台在吗();
    if (!态 || !A) return '';
    var h = ['<div class="vsec">'];
    h.push('<div class="vsec-h">AI 改造台<span>提一句要求 → AI 只给补丁 → 你确认；这一版不写卡</span></div>');
    if (态.错) h.push('<div class="vdet-err">' + esc(态.错) + '</div>');
    if (态.信息) h.push('<div class="pnote">' + esc(态.信息) + '</div>');

    if (态.在问) {
      h.push('<div class="pnote" data-gt="busy">正在按这一条的真数据写补丁（一般十几秒；这一步不写卡）</div>');
      h.push('<button class="bp-btn" data-gt="关">关掉</button>');
      h.push('</div>');
      return h.join('');
    }

    if (是对象(态.草稿) && 态.校验) {
      var 收 = 是数组(态.校验.收下) ? 态.校验.收下 : [];
      var 拒 = 是数组(态.校验.拒收们) ? 态.校验.拒收们 : [];
      h.push('<div class="bp-hint">' + esc(态.类) + (文(态.条目) ? (' · ' + esc(态.条目)) : '') + '</div>');
      h.push('<div class="bp-preview" data-gt="diff">' + esc(A.人话diff(态.类, 态.草稿)) + '</div>');
      if (拒.length) {
        h.push('<div class="vdet-list" data-gt="拒">');
        拒.forEach(function (x) {
          h.push('<div class="vdet-err">' + esc((文(x && x.path) || '整份') + '：' + 文(x && x.因)) + '</div>');
        });
        h.push('</div>');
      }
      if (收.length) {
        h.push('<div class="bp-hint">要贴走的补丁（这一版不会自己写进卡）</div>');
        h.push('<div class="bp-preview" data-gt="补丁">' + esc(补丁文(态)) + '</div>');
      }
      h.push('<button class="bp-btn bp-btn-p" data-gt="确认"' + (态.已确认 || !收.length ? ' disabled' : '') + '>' +
        (态.已确认 ? '已确认' : '确认这份改法') + '</button>');
      h.push('<button class="bp-btn" data-gt="重问">改一句再问</button>');
      h.push('<button class="bp-btn" data-gt="关">关掉</button>');
      h.push('</div>');
      return h.join('');
    }

    h.push('<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">' +
      '<select class="bp-sel" style="flex:0 0 150px" data-gt="选类" title="要改哪一类东西">' + 类选项(态.类) + '</select>' +
      '<input class="bp-txt" style="flex:1 1 180px" data-gt="条目" value="' + esc(态.条目) + '"' +
      ' placeholder="改哪一条？写它在卡里的名字" title="只改已经有的条目，名字要写全">' +
      '</div>');
    h.push('<textarea class="bp-txt" data-gt="需求" rows="3"' +
      ' placeholder="要改什么？比如：这件剑太强了，降一阶，效果别动">' + esc(态.需求) + '</textarea>');
    h.push('<button class="bp-btn bp-btn-p" data-gt="问">让 AI 给出改法</button>');
    h.push('<button class="bp-btn" data-gt="关">关掉</button>');
    h.push('</div>');
    return h.join('');
  }

  /* 状态：段层只读（经 面板HTML），写只经 处理；处理 是事件层唯一的入口 */
  var API = {
    版本: 1, 取状态: 取状态, 设状态: 设状态,
    处理: 处理, 面板HTML: 面板HTML, 刷面板: 刷面板
  };
  try { if (根) 根.造世界改造台 = API } catch (e) {}
  if (typeof module !== 'undefined' && module && module.exports) module.exports = API;
})();
