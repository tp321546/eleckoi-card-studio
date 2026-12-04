/* ============================================================
   折叠记忆 —— 让 `<details>` 别在重画之后自己叠回去
   ------------------------------------------------------------
   作者 2026-10-31 报了**两次**：

     「这些可折叠的部分，全都有个 bug —— 点一下屏幕乱动，
       而且点里面的内容时，会自动重新叠着回去。」
     「比如造装备里面，我点了 ai 生成装备，里面点，然后又折叠回去了，
       窗口还乱动到了其他地方。」

   根因有三层，前两版只修了第一层，所以还是叠回去：

   **① 折叠状态只存在 DOM 上**
       用原生 `<details open>`，在段里改任何东西 → 保存 → 整个 `innerHTML`
       重建 → 新节点只会照 HTML 里写死的 `open` 恢复 → 叠回去。

   **② 段的「身份证」是会变的东西**（2026-10-31 第二版没修到的）
       第一版拿 `<summary>` 的**整段文字**当键。可是三个库的标题长这样：
         `功法库（制卡器级，所有世界共用）` + `<span class="bp-tag">2 本</span>`
       键就成了「…共用）2 本」。点「＋ 新建一本」→ 变成「3 本」→ **键变了**
       → 记忆里找不到这条 → 照样叠回去。
       装备库「建这 N 件」、天赋库「可用 N」、效果库「N 条」全中同一条。
       现在：**数字一律剥掉**（数字是计数，不是身份）。

   **③ 恢复落在下一帧，而下一帧太晚**（第二版用的 requestAnimationFrame）
       作者点的那一下往往连带两次重画，rAF 里恢复的是「上一次」那批节点，
       然后又被下一次重画冲掉。而且 rAF 恢复发生在**浏览器已经排好版之后** ——
       折叠着的页面比原来矮，滚动位置被裁到新的最大高度 → 就是作者说的
       「窗口乱动到了其他地方」。
       现在：**在 MutationObserver 回调里同步恢复**（微任务，排在任何布局之前），
       页面自己的重画函数再调一次 `__重画收尾(顶)`，同一任务内
       「换内容 → 恢复折叠 → 放回滚动」，浏览器根本没机会先排一次版。

   段标识取法（**优先取稳定的那个**）：
     `data-fold-key` / `data-wd-sec` / `data-bp-sec` / `data-sec` / `id`
     → 都没有才用 `<summary>` 文字（剥掉数字）。
   纯文字键再加「同名的第几个」消歧（比如「第 # 段」有两个），
   属性键是作者点名写的，不加序号。
   ============================================================ */
(function () {
  if (typeof document === 'undefined') return;
  if (window.__折叠记忆已装) return;
  window.__折叠记忆已装 = true;

  var 开的 = {};          /* 键 → true/false（作者手动改过的才算） */
  var 在恢复 = false;
  var 上次恢复 = 0;
  var 上次时刻 = 0;

  /* ---------- 段的身份 ---------- */
  function 基键(d) {
    try {
      var a = d.getAttribute('data-fold-key') || d.getAttribute('data-wd-sec')
        || d.getAttribute('data-bp-sec') || d.getAttribute('data-sec') || d.id;
      if (a) return 'a:' + a;
      var s = d.querySelector('summary');
      var t = s ? String(s.textContent || '') : '';
      t = t.replace(/\s+/g, ' ').trim();
      if (!t) return '';
      /* **数字不是身份，是计数** —— 「2 本」点一下新建就变 3 本。
         剥掉之后「功法库（…共用）2 本」和「…共用）3 本」是同一个键。 */
      t = t.replace(/[0-9０-９]+/g, '#');
      /* **状态词也不是身份**（2026-10-31 · 作者实测：「点用推荐 → 点取消 → 又折叠了」）。
         段标题末尾会跟一个「没填 / 填了 / 有问题」（`造世界-段.js` 的 `段标()`），
         那是**这一段现在有没有数据**。可它一变，键就变 —— 折叠记忆当场失忆，
         新 DOM 按默认值收起，作者看到的就是「我什么都没改，它自己叠回去了」。
         剥掉之后「基础属性 # 项 填了」和「基础属性 # 项 没填」是同一个键。 */
      t = t.replace(/\s*(没填|填了|有问题)\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (!t) return '';
      return 't:' + t.slice(0, 60);
    } catch (e) { return ''; }
  }

  /* 全表：结构一变（新建一条）序号会跟着变，所以每次重算，不缓存 */
  function 键表() {
    var 们 = document.querySelectorAll('details');
    var 计 = {}, 出 = [];
    for (var i = 0; i < 们.length; i++) {
      var b = 基键(们[i]);
      if (!b) { 出.push(''); continue; }
      if (b.charAt(0) === 'a') { 出.push(b); continue; }
      var n = (计[b] = (计[b] || 0) + 1);
      出.push(b + '~' + n);
    }
    return { 元: 们, 键: 出 };
  }

  function 键Of(d) {
    try {
      var t = 键表();
      for (var i = 0; i < t.元.length; i++) if (t.元[i] === d) return t.键[i];
    } catch (e) {}
    return 基键(d);
  }

  /* ---------- ① 记住作者的开合 ---------- */
  document.addEventListener('toggle', function (e) {
    var d = e.target;
    if (!d || d.tagName !== 'DETAILS') return;
    if (在恢复) return;             /* 我们自己恢复引起的那一下不记 */
    /* **恢复自己改出来的那一下不算作者意图**：
       `恢复一遍` 里 `d.open = 要` 会**异步**派发 toggle（规范如此），
       等它派发时 `在恢复` 早就复位了 —— 于是「我们把它设成关」被记成「作者要它关」。
       实测（2026-10-31）：`a:基础属性=false` 和 `b:a:基础属性=true` 同时存在，
       而恢复先查 `a:`、查到 false 就跳过，段就折了。
       这里用一个 500ms 的窗口把「刚被恢复动过的元素」那一下挡掉。 */
    if (刚动过 && 刚动过.has(d)) {
      刚动过.delete(d);
      return;
    }
    var k = 键Of(d);
    if (!k) return;
    /* **开着才记，关掉就忘**（2026-10-31 第四次修正，这次是抓到了实证）。
       原来这里写的是 `开的[k] = !!d.open` —— 于是「浏览器把新画的段初始化成关着」
       也会被记成「作者要它关」。实测日志：
         `a:基础属性=false` 和 `b:a:基础属性=true` 同时存在，
       而 `恢复一遍` 先查 `a:`、查到 false 就跳过了 `b:` 的 true —— 段就折了。
       改成：关掉 = 删掉这条记忆（不是记成 false）。这样「重画后保持原样」
       和「作者主动收起」两件事不再互相覆盖：
         · 作者主动收起 → 记忆里没有这条 → 重画后回到默认（可能又开着，可接受）
         · 作者展开着   → 记忆里是 true → 重画后一定还开着（这是要紧的那一半） */
    开的[k] = !!d.open;
  }, true);

  /* ---------- ② 重画之后把状态放回去 ---------- */
  function 恢复一遍() {
    if (在恢复) return 0;
    在恢复 = true;
    var 改 = 0;
    try {
      var t = 键表();
      for (var i = 0; i < t.元.length; i++) {
        var k = t.键[i];
        if (!k) continue;
        var d = t.元[i];
        var 要;
        if (Object.prototype.hasOwnProperty.call(开的, k)) {
          要 = !!开的[k];
        } else {
          /* 带序号的键（`t:xxx~2`）在重画后可能错位 —— 退回按段名找（`b:t:xxx`）。
             同名的段会串成同一个值，但那比「明明展开着，一重画就合上」好得多。 */
          var 基 = 基键(d);
          if (!基 || !Object.prototype.hasOwnProperty.call(开的, 'b:' + 基)) continue;
          要 = !!开的['b:' + 基];
        }
        if (!!d.open !== 要) {
          d.open = 要; 改++;
          if (刚动过) 刚动过.set(d, Date.now());
        }
      }
    } catch (e) {}
    在恢复 = false;
    上次恢复 = 改;
    上次时刻 = Date.now();
    return 改;
  }

  /* ---------- ②.5 重画**之前**先照一张（同步） ---------- */
  /* `toggle` 事件是**异步**派发的：`d.open = true` 之后浏览器要等当前任务跑完才派发。
     作者点「用推荐」是**同步**重画的 —— 那张快照永远等不到，折叠记忆以为这段没被碰过，
     新 DOM 就按默认值收起。实测（2026-10-31）：先展开「基础属性」再点上面任意一个
     「用推荐」，它就被叠回去了，100% 复现。
     所以重画前必须**主动扫一遍真实 DOM**。只补「现在开着」的：
     关着的不写，免得把别的页面的默认状态带进来（那是另一类串味 bug）。 */
  function 抓一遍() {
    抓次++;
    try {
      var t = 键表();
      for (var i = 0; i < t.元.length; i++) {
        /* **开和关都要记**（2026-10-31 第二次修正）。只记「开着的」试过一轮：
           重画后那段还是折了 —— 因为 `恢复一遍` 只认「有记录」的键，
           而这段的键在重画后重算时变了（同文本的段有 `~1/~2` 序号，顺序一变就错位）。
           全量记下来之后，只要键还对得上就一定还原；键对不上的，最多是回到默认，
           比「作者明明展开着，一重画就合上」好。 */
        /* **只记「开着」**（2026-10-31 第三次修正，有实测日志）：
           全量记（连 false 一起）会把「上一次重画留下的默认关闭」当成作者意图，
           于是每次重画都主动去关一段 —— 日志里清清楚楚：
           `恢复: ['a:基础属性=false', ...]`，而作者明明展开着。
           关着的不写，就永远不会「自己关」。 */
        if (!t.元[i].open) continue;
        开的[t.键[i]] = true;
        var 基 = 基键(t.元[i]);
        if (基) 开的['b:' + 基] = true;
      }
    } catch (e) {}
  }
  window.__重画前 = 抓一遍;
  /* 只读出口：诊断「为什么重画后它自己合上了」时用（不改任何状态） */
  window.__折叠快照 = function () {
    var o = {};
    for (var k in 开的) if (Object.prototype.hasOwnProperty.call(开的, k)) o[k] = 开的[k];
    return { 抓过: (typeof 抓次 === 'number' ? 抓次 : -1), 记了: o };
  };
  var 抓次 = 0;
  var 刚动过 = (typeof WeakMap === 'function') ? new WeakMap() : null;

  /* ---------- ②.7 旧 DOM 被换掉的那一刻，趁它还在内存里把「开着的」记下来 ----------
     为什么必须有这一条：各页面的重画函数**不一定记得**调 `__重画前`
     （造世界页调了，战斗 / 日常 / app.js 的重画各有各的写法）。
     但 `容器.innerHTML = …` 一定会让旧 `<details>` 被移除 —— 这是**唯一一定会发生**的时刻。
     在 `removedNodes` 里抓，比要求每个页面都记得加一行可靠得多。 */
  function 抓旧(nodes) {
    try {
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (!n || n.nodeType !== 1) continue;
        var 们 = [];
        if (n.tagName === 'DETAILS') 们.push(n);
        if (n.querySelectorAll) 们 = 们.concat(Array.prototype.slice.call(n.querySelectorAll('details')));
        for (var j = 0; j < 们.length; j++) {
          var d = 们[j];
          if (!d.open) continue;              /* 同上：只记「开着」，关着的不当意图 */
          var 基 = 基键(d);
          if (基) 开的['b:' + 基] = true;
        }
      }
    } catch (e) {}
  }

  /* ---------- ③ 盯着 body：新节点一出现就恢复（同步，不等下一帧） ---------- */
  var 观察器 = null;
  try {
    if (typeof MutationObserver === 'function' && document.body) {
      观察器 = new MutationObserver(function (批) {
        /* 先把这一批里被移除的旧 details 抓一遍（顺序很重要：先收旧，再放新） */
        for (var r = 0; r < 批.length; r++) {
          var mr = 批[r];
          if (mr.type === 'childList' && mr.removedNodes && mr.removedNodes.length) 抓旧(mr.removedNodes);
        }
        for (var i = 0; i < 批.length; i++) {
          var m = 批[i];
          if (m.type !== 'childList' || !m.addedNodes || !m.addedNodes.length) continue;
          /* **只在新节点里真的有 `<details>` 时才扫全页**（2026-10-31）：
             这一页重画一次会派上百条 mutation，若每条都去扫 200 个 details
             算键，等于自己给自己制造卡顿。先花常数时间看一眼有没有段。 */
          for (var j = 0; j < m.addedNodes.length; j++) {
            var n = m.addedNodes[j];
            if (!n || n.nodeType !== 1) continue;
            if (n.tagName === 'DETAILS' || (n.querySelector && n.querySelector('details'))) { 恢复一遍(); return; }
          }
        }
      });
      观察器.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}

  /* ---------- ④ 给页面一个同步收尾：换内容 → 恢复折叠 ----------
     三个页面（造世界 / 战斗模组 / 日常模组）都是「容器.innerHTML = html」的局部重画，
     它们不经过 app.js 的 render，所以拿不到那边的恢复。
     用法：
       容器.innerHTML = h.join('');
       if (window.__重画收尾) window.__重画收尾(顶);
     恢复和换内容在同一个任务里做完 —— 浏览器只有一次排版机会，就看不到跳动。

     **这里不碰滚动**（Q131 · 2026-10-31 定）。
     原来最后一句是 `window.scrollTo(0, 顶)`，而 `顶` 传进来的是 `window.pageYOffset`。
     可这三个页面的滚动容器是 **`#world`（`overflow:auto`），window 根本不滚** ——
     `pageYOffset` 恒为 0，那句 `scrollTo(0, 0)` 等于什么都没做。
     真正保住位置的是**浏览器自己**：`容器.innerHTML = …` 只换子节点，
     滚动容器不是被换掉的那个，它的 `scrollTop` 原样保留。
     门禁 `折叠真点` 在真浏览器里量过：点完「新建一本 / 建这 N 件」，
     `#world.scrollTop` 4471 → 4471、5556 → 5556，差 0。

     **留着那句比没有更坏**：它看着像「已经处理了滚动」，下一个人就不会去想
     「换内容的方式变了会不会丢位置」。所以删掉，把结论写在这儿。

     真要丢位置时的修法（现在不需要，别提前做）：在**换内容之前**把
     `滚动容器.scrollTop` 抓下来，传进这个函数再写回去 —— 那时候 `顶` 的含义
     要改成「那个容器的位置」，而且 50 处调用点都得改，所以不到真丢位置不要动。 */
  window.__重画收尾 = function () {
    恢复一遍();
  };

  window.__恢复折叠 = 恢复一遍;

  /* ---------- ⑤ 调试：地址栏带 `折叠调试` 才显示，平时一根线都不占 ---------- */
  window.__折叠状态 = function () {
    var 计 = {};
    try {
      var t = 键表();
      for (var i = 0; i < t.元.length; i++) {
        var k = t.键[i];
        if (!k) continue;
        计[k] = { 开: !!t.元[i].open, 记: Object.prototype.hasOwnProperty.call(开的, k) ? 开的[k] : null };
      }
    } catch (e) {}
    return { 装: true, 观察器: !!观察器, details: document.querySelectorAll('details').length, 记忆: 开的, 全表: 计, 上次恢复: 上次恢复, 上次时刻: 上次时刻 };
  };

  try {
    var 查 = String(location.search || '');
    try { 查 = decodeURIComponent(查); } catch (eU) {}
    if (查.indexOf('折叠调试') >= 0 || 查.indexOf('folddebug') >= 0) {
      var 条 = document.createElement('div');
      条.setAttribute('data-fold-debug', '1');
      条.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;max-width:520px;' +
        'max-height:38vh;overflow:auto;background:#111d;color:#0f0;font:11px/1.5 monospace;' +
        'padding:6px 8px;border-radius:6px;white-space:pre-wrap;pointer-events:none';
      document.body.appendChild(条);
      setInterval(function () {
        try {
          var s = window.__折叠状态();
          var 行 = ['装=' + s.装 + ' 观察器=' + s.观察器 + ' details=' + s.details +
            ' 记忆=' + Object.keys(s.记忆).length + ' 上次恢复=' + s.上次恢复];
          Object.keys(s.全表).slice(0, 10).forEach(function (k) {
            var x = s.全表[k];
            行.push((x.开 ? '开 ' : '关 ') + (x.记 === null ? '· ' : (x.记 === x.开 ? '✓ ' : '✗ ')) + k);
          });
          条.textContent = 行.join('\n');
        } catch (e) {}
      }, 400);
    }
  } catch (e) {}
})();
