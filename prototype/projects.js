/* ============================================================
   projects.js · 换工程（顶栏左上一个按钮）
   ------------------------------------------------------------
   用户：「这个怎么换端口，是否要做个网页版的一键切换？」

   **该做。** 原来的路是：导入一个新工程 → 弹个框告诉你敲

       node server.mjs --project 宝可梦-战斗10.0-3

   → 照着敲 →（中文名）打不开；就算打得开，也还要自己找端口、
   自己开浏览器。**换端口这件事本来就不该让人操心。**

   现在：点一下，服务端自己找空端口、起一个独立进程、开浏览器。
   现在这个**一动不动** —— 两个工程各占一个端口，同时开着。
   ============================================================ */

var PROJ = { 开着: false, 列表: null, 忙: '', 已删: null, 拉错: '', 打开方式: 'isolated', 视图: '首屏' };

function 开工程面板() {
  /* 和别的覆盖层互斥 —— 它们都是盖在页面上的（统一在 app.js 的 关其他面板 里做） */
  关其他面板('projpanel');
  var el = document.getElementById('projpanel');
  if (!el) return;
  PROJ.开着 = true;
  el.className = 'params';
  画工程面板();
}

function 关工程面板() {
  if (PROJ.创建忙) return;
  if (PROJ.创建视图) { PROJ.创建视图.销毁(); PROJ.创建视图 = null; }
  PROJ.开着 = false;
  var el = document.getElementById('projpanel');
  if (el) el.className = 'params hidden';
}

function 画工程面板() {
  if (PROJ.创建视图) return;
  var el = document.getElementById('projpanel');
  if (!el) return;
  if (PROJ.视图 === '管理') 画工程管理(el);
  else 画工程首屏(el);
}

/* 工程列表：去掉 `.` 开头的坟场/隐藏项，当前工程置顶、测试工程沉底、最近改过的在前。 */
function 工程可列(列表) {
  var 列 = ((列表 && 列表.工程) || []).filter(function (p) { return p && p.名字 && p.名字.charAt(0) !== '.'; });
  列.sort(function (a, b) {
    if (!!a.是现在这个 !== !!b.是现在这个) return a.是现在这个 ? -1 : 1;
    if (!!a.像测试 !== !!b.像测试) return a.像测试 ? 1 : -1;
    return (Number(b.动过) || 0) - (Number(a.动过) || 0);
  });
  return 列;
}

/* ============================================================
   **首屏：继续打开 + 新建。**
   ------------------------------------------------------------
   打开工程面板先看到这一页：当前作品一个大按钮「继续打开」，
   旁边「新建作品」；下面只放「打开别的作品」。
   破坏性 / 批量动作不摆在这一页，统一收进「工程管理」。
   ============================================================ */
function 画工程首屏(el) {
  var h = '<div class="phead"><h2>工程</h2>' +
    '<button class="run-btn ghost" id="pj-close" style="margin-left:auto">关闭</button></div>';

  if (!PROJ.列表) {
    h += '<div class="pcard"><div class="pnote">' +
      (PROJ.拉错 ? ('读不到工程列表 —— ' + esc(PROJ.拉错)) : '正在列……') + '</div>' +
      (PROJ.拉错 ? '<div class="pj-newbar"><button class="run-btn" id="pj-retry">点这里重试</button>' +
        '<span class="pnote">工程还在磁盘上，只是这份列表没读上来</span></div>' : '') + '</div>';
    el.innerHTML = h;
    if (!PROJ.拉错) 读工程列表();
    return;
  }

  if (PROJ.已删) {
    h += '<div class="pcard pj-gone"><div class="pcard-title">这个工程已经被删掉了</div>' +
      '<div class="pnote">「' + esc(PROJ.已删) + '」进了回收站，<b>能还原</b>。' +
      '<br><br><b>这个窗口没用了</b> —— 它服务的就是那个工程，' +
      '现在保存、导出、改条目全都会被服务端拒掉。' +
      '<br><br>打开「工程管理」，在回收站里点「还原」，再从列表里重新打开它。</div>' +
      '<div class="pj-newbar"><button class="run-btn" data-pjmanage="1">打开工程管理</button></div></div>';
  }
  if (PROJ.拉错) {
    h += '<div class="pcard"><div class="pcard-title">列表没刷新成功</div>' +
      '<div class="pnote">' + esc(PROJ.拉错) + '。下面这份是<b>上一次</b>读到的 —— ' +
      '工程还在磁盘上，别慌。</div>' +
      '<div class="pj-newbar"><button class="run-btn" id="pj-retry">点这里重试</button></div></div>';
  }

  var 列 = 工程可列(PROJ.列表);
  var 现在 = 列.filter(function (p) { return p.是现在这个; })[0];

  if (现在) {
    var 名 = 现在.卡名 || 现在.名字;
    h += '<div class="pcard"><div class="pcard-title">当前作品' +
      '<span class="pcard-sub">' + esc(现在.名字) + ' · ' + 现在.条数 + ' 条</span></div>' +
      '<div class="pj-newbar">' +
      '<button class="run-btn" id="pj-continue">继续打开「' + esc(名) + '」</button>' +
      '<button class="run-btn ghost" id="pj-new">新建作品</button></div></div>';
  } else {
    h += '<div class="pcard"><div class="pcard-title">新建作品</div>' +
      '<div class="pj-newbar"><button class="run-btn" id="pj-new">新建作品</button></div></div>';
  }

  h += '<div class="pcard"><div class="pcard-title">打开其他作品' +
    '<span class="pcard-sub">共 ' + 列.length + ' 个</span>' +
    '<button class="run-btn ghost" id="pj-manage" style="margin-left:auto">工程管理</button></div>';
  if (列.length) {
    h += '<div class="pj-list">';
    列.forEach(function (p) {
      var 是现在 = p.是现在这个;
      h += '<div class="pj-row' + (是现在 ? ' on' : '') + '" data-pj="' + esc(p.名字) + '">';
      h += '<span class="pj-name">' + esc(p.卡名 || p.名字) + '</span>';
      h += '<span class="pj-dir">' + esc(p.卡名 ? p.名字 : '') + '</span>';
      h += '<span class="pj-n">' + p.条数 + ' 条</span>';
      if (是现在) h += '<span class="pj-tag">你现在开着</span>';
      else if (p.在跑) h += '<span class="pj-tag run">跑在 ' + p.在跑 + '</span>';
      else h += '<span class="pj-tag dim">没开</span>';
      if (!是现在) h += '<button type="button" class="run-btn ghost pj-go">打开</button>';
      h += '</div>';
    });
    h += '</div>';
  } else {
    h += '<div class="pnote">还没有作品。点上面的「新建作品」开一张新的。</div>';
  }
  h += '</div>';

  h += '<div class="sort-foot"><button class="run-btn ghost" id="pj-bottom-close">关掉</button>' +
    '<span class="pnote" style="margin:0" id="pj-msg"></span></div>';
  el.innerHTML = h;
}

/* ============================================================
   **工程管理：列表、复制、批量移入回收站、回收站与永久删除。**
   ------------------------------------------------------------
   批量移入回收站只在这里出现；首屏不摆破坏性动作。
   移入回收站 = 可还原；永久删除 = 只在回收站里，且确认实际数量。
   ============================================================ */
function 画工程管理(el) {
  var h = '';
  h += '<div class="phead"><h2>工程 · 管理</h2>' +
    '<button class="run-btn ghost" id="pj-back" style="margin-left:auto">返回首屏</button>' +
    '<button class="run-btn ghost" id="pj-close" style="margin-left:8px">关闭</button></div>';

  if (!PROJ.列表) {
    h += '<div class="pcard"><div class="pnote">' +
      (PROJ.拉错 ? ('读不到工程列表 —— ' + esc(PROJ.拉错)) : '正在列……') + '</div>' +
      (PROJ.拉错 ? '<div class="pj-newbar"><button class="run-btn" id="pj-retry">点这里重试</button>' +
        '<span class="pnote">工程还在磁盘上，只是这份列表没读上来</span></div>' : '') + '</div>';
    el.innerHTML = h;
    if (!PROJ.拉错) 读工程列表();
    return;
  }

  /* ============================================================
     **刚把自己站的那块地拆了。**
     ------------------------------------------------------------
     删掉当前工程之后，服务端会把所有写请求拒掉（410）——
     所以这个页面什么都干不了了。**得明说**，不然作者看到的是
     「界面还在、点哪儿都没反应」，比报错难查得多。
     ============================================================ */
  if (PROJ.已删) {
    h += '<div class="pcard pj-gone"><div class="pcard-title">这个工程已经被删掉了</div>' +
      '<div class="pnote">「' + esc(PROJ.已删) + '」进了回收站。' +
      '<br><br><b>这个窗口没用了</b> —— 它服务的就是那个工程，' +
      '现在保存、导出、改条目全都会被服务端拒掉。关掉这个标签页就行。' +
      '<br><br>想拿回来：在下面的回收站里点「还原」，' +
      '然后从工程列表里重新开一次。</div></div>';
  }
  /* 列表没拉上来 —— 留着上一次那份 + 一条重试，绝不许摆出「0 个工程」 */
  if (PROJ.拉错) {
    h += '<div class="pcard"><div class="pcard-title">列表没刷新成功</div>' +
      '<div class="pnote">' + esc(PROJ.拉错) + '。下面这份是<b>上一次</b>读到的 —— ' +
      '工程还在磁盘上，别慌。</div>' +
      '<div class="pj-newbar"><button class="run-btn" id="pj-retry">点这里重试</button></div></div>';
  }
  /* **`.` 开头的不是工程。**
     服务端那边已经挡了一道（`列工程` 只收合法名，而在它那儿 `.xxx` 不合法），
     这里再挡一道：坟场（`.trash-工程`）将来要是被别的东西扫进来，
     别让它混在作者的工程列表里显示 —— 那看着像多出来一张他不认识的卡。 */
  var 列 = 工程可列(PROJ.列表);
  h += '<div class="pcard"><div class="pcard-title">' + 列.length + ' 个工程</div>';
  /* **新建工程。** 界面上原来没有这个入口。 */
  h += '<div class="pj-newbar">' +
    '<button class="run-btn" id="pj-new">新建作品</button>' +
    (!PROJ.已删 ? '<button class="run-btn ghost" id="pj-copy">复制当前作品</button>' : '') +
    /* 一键全清（2026-10-23 夜，用户：「这里怎么没有一个一键全清？」）
       27 个工程、大多还是重复的「星尘物语」—— 一个个点「删」要 27 次。
       它是破坏性动作，所以：**要求手打「全部」两个字**，不是点一下就行。
       而且在文案里明确说清「移到回收站、能还原」。 */
    (列.length
      ? '<button class="run-btn pj-clear" id="pj-clear-all" title="批量移入回收站，可还原；不是永久删除">批量移入回收站 ' + 列.length + ' 个</button>'
      : '') +
    (!PROJ.已删 && 列.length
      ? '<label class="pj-open-mode">打开方式 <select id="pj-open-mode">' +
        '<option value="isolated"' + (PROJ.打开方式 === 'isolated' ? ' selected' : '') + '>使用独立工作台</option>' +
        '<option value="switch"' + (PROJ.打开方式 === 'switch' ? ' selected' : '') + '>切换当前工作台</option>' +
        '</select></label>'
      : '') + '</div>';
  h += '<div class="pj-list">';
  列.forEach(function (p) {
    var 现在 = p.是现在这个;
    var 跑着 = p.在跑;
    h += '<div class="pj-row' + (现在 ? ' on' : '') + '" data-pj="' + esc(p.名字) + '">';
    h += '<span class="pj-name">' + esc(p.卡名 || p.名字) + '</span>';
    h += '<span class="pj-dir">' + esc(p.卡名 ? p.名字 : '') + '</span>';
    h += '<span class="pj-n">' + p.条数 + ' 条</span>';
    if (现在) h += '<span class="pj-tag">你现在开着</span>';
    else if (跑着) h += '<span class="pj-tag run">跑在 ' + 跑着 + '</span>';
    else h += '<span class="pj-tag dim">没开</span>';
    if (!现在) h += '<button type="button" class="run-btn ghost pj-go">打开</button>';
    /* **删除按钮。** 放在最右边、和「打开」分开 ——
       它是个破坏性动作，不能和「点一下开这个工程」挤在一起。 */
    h += '<button class="pj-del" data-pjdel="' + esc(p.名字) + '"' +
      ' title="移入回收站，可还原；不是永久删除">移入回收站</button>';
    h += '</div>';
  });
  h += '</div></div>';

  /* ============================================================
     **删掉的那些 —— 能还原。**
     ------------------------------------------------------------
     用户：「工程也全都删掉 …… 制作一个删除选项」

     删 = 移进 `projects/.trash-工程/`，不是抹掉。
     这一块列那里面还有什么、点一下能拿回来。
     没删过的话**整块不显示** —— 空着的一栏只会让人以为坏了。
     ============================================================ */
  var 坟 = (PROJ.列表 && PROJ.列表.删掉的) || [];
  if (坟.length) {
    h += '<div class="pcard pj-gravebox"><div class="pcard-title">回收站 · ' + 坟.length + ' 个' +
      qtip('pj-grave', '删掉的工程在这',
        '删一个工程 = 把它的整个目录移进 <code>projects/.trash-工程/</code>，' +
        '<b>没有真删</b>。<br><br>' +
        '点「还原」就搬回去。想彻底抹掉点「抹掉」—— 那一步才是真的动盘。') +
      '<span class="pcard-sub">移入回收站的可还原；抹掉才是永久删除</span>' +
      /* 一键抹掉（2026-10-23 夜，用户：「回收站也需要一个一键清理，太多了」）
         **这个是真的动盘**，不是移进回收站 —— 所以文案、颜色、确认都要更重。 */
      '<button class="run-btn pj-clear" id="pj-purge-all" style="margin-left:auto"' +
      ' title="把这些彻底删掉 —— 这一步是动盘，之后拿不回来">一键抹掉 ' + 坟.length + ' 个</button>' +
      '</div>';
    h += '<div class="pj-list">';
    坟.forEach(function (x) {
      h += '<div class="pj-row grave">';
      h += '<span class="pj-name">' + esc(x.名字) + '</span>';
      h += '<span class="pj-n">' + x.条数 + ' 条</span>';
      /* 体积不再在列表里算（服务端为了速度去掉了递归统计）——
         有就显示，没有就一个「—」，别显示成 0.0 MB（那是在骗人）。 */
      h += '<span class="pj-dir">' + (x.体积 ? ((x.体积 / 1024 / 1024).toFixed(1) + ' MB') : '—') + '</span>';
      h += '<button class="pj-mini" data-pjback="' + esc(x.项) + '">还原</button>';
      h += '<button class="pj-mini danger" data-pjpurge="' + esc(x.项) + '">抹掉</button>';
      h += '</div>';
    });
    h += '</div></div>';
  }

  h += '<div class="sort-foot"><button class="run-btn ghost" id="pj-bottom-close">关掉</button>' +
    '<span class="pnote" style="margin:0" id="pj-msg"></span></div>';

  el.innerHTML = h;
}

/* 现在开的是哪个工程 —— 从 /api/state 取一次就够（它不会中途变） */
function 取现在工程() {
  fetch('/api/state').then(function (r) { return r.json() }).then(function (d) {
    var p = String((d && d.project) || '')
    /* 路径最后那一段就是工程名（中文也没问题） */
    var m = /[\\/]([^\\/]+)$/.exec(p.replace(/[\\/]+$/, ''))
    PROJ.现在的 = m ? m[1] : p
    刷工程按钮()
  }).catch(function () {});
}
try { 取现在工程() } catch (e) {}

function 读工程列表(说) {
  /* ============================================================
     **拉不上就别把列表清空。**
     ------------------------------------------------------------
     原来这里但凡读不到，就把整块换成一句「读不到工程列表」——
     而作者刚删掉一个工程，看到那个会以为**全没了**。
     现在：失败就保留上一次那份列表 + 一条「点这里重试」。
     （状态码要打出来：410 = 服务端说这个窗口作废了，其它 = 网络/服务端的事。）
     ============================================================ */
  fetch('/api/projects').then(function (r) {
    /* 接口答非 2xx 时也要把状态码留住 —— 别一律当成「解析失败」 */
    return r.json().catch(function () { return null }).then(function (d) { return { 状态: r.status, 体: d } })
  }).then(function (x) {
    var d = x.体;
    if (!d || !d.ok) {
      列表没拉上(x.状态 === 410
        ? '服务端说这个窗口作废了（当前工程已经被删）'
        : ('服务端答 ' + x.状态 + (d && d.error ? ('：' + d.error) : '')), 说);
      return;
    }
    PROJ.列表 = d;
    PROJ.拉错 = '';
    画工程面板();
    /* 重画完了再把那句提示贴回去 */
    if (说) { var el = document.getElementById('pj-msg'); if (el) el.textContent = 说; }
  }).catch(function (e) {
    列表没拉上('服务端没应（' + ((e && e.message) || e) + '）', 说);
  });
}
function 列表没拉上(因, 说) {
  PROJ.拉错 = String(因 || '不知道什么原因');
  画工程面板();
  if (说) { var el = document.getElementById('pj-msg'); if (el) el.textContent = 说; }
}

function 工程消息(文字) {
  var 显示 = document.getElementById('pj-msg');
  if (显示) 显示.textContent = 文字;
}

// 只读核对当前工作台是否仍是「原工程, 原库」。
// 仅发 GET /api/state（不缓存），不读 STORE.boot、不改任何全局状态、不重试项目 POST。
// 无 AbortController 时靠 Promise.race 的 5 秒超时保证有界等待。
function 核对当前工作台(原工程, 原库) {
  var 控制器 = (typeof AbortController === 'function') ? new AbortController() : null;
  var 定时 = null;
  var 超时 = new Promise(function(_成, 败) {
    定时 = setTimeout(function() {
      if (控制器) 控制器.abort();
      败(new Error('timeout'));
    }, 5000);
  });
  var 请求 = fetch('/api/state', {
    cache: 'no-store',
    signal: 控制器 ? 控制器.signal : undefined
  }).then(function(r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(数据) {
    if (!数据 || 数据.ok !== true ||
        typeof 数据.project !== 'string' ||
        typeof 数据.vault !== 'string') {
      throw new Error('state 返回不完整');
    }
    return { ok: true, same: 数据.project === 原工程 && 数据.vault === 原库 };
  });
  return Promise.race([请求, 超时]).catch(function() {
    return { ok: false, error: '暂时无法核对当前工程' };
  }).finally(function() {
    if (定时) clearTimeout(定时);
  });
}

// 当前工作台操作前的小提示：核对没成时让作者重试或刷新页面。
// 不加载样式、不发网络、不解除 body.inert、不接线、不改其它函数。
function 显示工程核对恢复(重试) {
  var 框 = document.createElement('dialog');
  var 关闭 = function() {
    if (框.open) 框.close();
    框.remove();
  };
  框.textContent = '连接中断，当前工程尚未确认。重新核对后再继续编辑。';
  var 重试钮 = document.createElement('button');
  重试钮.type = 'button';
  重试钮.textContent = '重新核对';
  重试钮.onclick = function() {
    重试钮.disabled = true;
    Promise.resolve().then(重试).catch(function() {}).finally(function() {
      重试钮.disabled = false;
    });
  };
  var 刷新钮 = document.createElement('button');
  刷新钮.type = 'button';
  刷新钮.textContent = '刷新页面';
  刷新钮.onclick = function() { location.reload(); };
  框.append(重试钮, 刷新钮);
  框.addEventListener('cancel', function(e) { e.preventDefault(); });
  document.body.append(框);
  try {
    if (typeof 框.showModal !== 'function') throw new Error('no showModal');
    框.showModal();
  } catch (e) {
    框.remove();
    工程消息('请使用应用刷新后核对工程。');
  }
  return 关闭;
}

// 开场保存/草稿守卫：切换、复制、同窗口打开独立工程共用。
// 保存失败、保存中或草稿未应用时拒绝离开原工程。
function 工程开场待确认() {
  if (typeof opOpeningSaveState !== 'function') return false;
  var 态 = opOpeningSaveState();
  return !!(态 && (态.status === 'pending' || 态.status === 'saving' || 态.status === 'error'));
}

function 保存工程开场草稿() {
  var 原工程 = STORE.project;
  var 原库 = STORE.vault;
  var 原开场 = (typeof OPENINGS !== 'undefined') ? OPENINGS : null;
  return Promise.resolve().then(function () {
    if (typeof opHasOpeningLocalDrafts === 'function' && 原开场 && opHasOpeningLocalDrafts(原开场)) {
      throw new Error('开场中有尚未应用的变量草稿，请先完成或取消编辑');
    }
    if (工程开场待确认()) {
      if (typeof STORE.saveOpenings !== 'function') {
        throw new Error('开场仍有未保存改动，请完成保存后重试');
      }
      return STORE.saveOpenings();
    }
  }).then(function () {
    var 现开场 = (typeof OPENINGS !== 'undefined') ? OPENINGS : null;
    if (STORE.project !== 原工程 || STORE.vault !== 原库 || 现开场 !== 原开场) {
      throw new Error('开场仍有未保存改动，请完成保存后重试');
    }
    if (typeof opHasOpeningLocalDrafts === 'function' && 现开场 && opHasOpeningLocalDrafts(现开场)) {
      throw new Error('开场仍有未保存改动，请完成保存后重试');
    }
    if (工程开场待确认()) throw new Error('开场仍有未保存改动，请完成保存后重试');
  });
}

function 当前工作台操作(路径, 参数, 名字, 动作) {
  PROJ.忙 = 名字;
  工程消息('正在' + 动作 + '「' + 名字 + '」……');
  var 原工程 = STORE.project;
  var 原库 = STORE.vault;
  // 请求锁：只在「待确认检查已过、即将发 fetch」的阶段成立；释放幂等。
  var 锁体 = null;
  var 已加锁 = false;
  var 锁已释放 = false;
  var 原inert = false;
  var 原忙值 = null;
  // 局部请求超时：只作用于本次操作。边界：AbortController 不可用时不创建控制器、不设定时器，
  // 此时该请求没有本地超时，会一直等网络（不自动重发，也不回滚服务端状态）。
  var 请求控制器 = null;
  var 超时句柄 = null;
  function 释放锁() {
    if (锁已释放 || !已加锁) return;
    锁已释放 = true;
    锁体.inert = 原inert;
    if (原忙值 === null) 锁体.removeAttribute('aria-busy');
    else 锁体.setAttribute('aria-busy', 原忙值);
  }
  // 请求结果未确认时的恢复入口：只做 GET 核对，不回发项目 POST、不改 STORE.project/vault。
  // same 才释放锁；different 重载；unknown 保持锁并给出恢复窗口。
  var 关闭恢复窗口 = null;
  var 原始操作错误 = '';
  function 核对后恢复() {
    return 核对当前工作台(原工程, 原库).then(function (r) {
      if (r.ok) {
        if (关闭恢复窗口) {
          关闭恢复窗口();
          关闭恢复窗口 = null;
        }
        if (r.same) {
          释放锁();
          PROJ.忙 = '';
          工程消息('当前仍是原工程。' + 原始操作错误 + '；请查看工程列表确认结果。');
        } else {
          工程消息('当前工程已变化，正在重新载入…');
          location.reload();
        }
        return;
      }
      工程消息('当前工程尚未确认，请重新核对或刷新页面。');
      if (!关闭恢复窗口) 关闭恢复窗口 = 显示工程核对恢复(核对后恢复);
    }).catch(function () {
      工程消息('核对当前工程失败，结果仍未确认，请刷新页面或查看工程列表。');
      if (!关闭恢复窗口) 关闭恢复窗口 = 显示工程核对恢复(核对后恢复);
    });
  }
  return 保存工程开场草稿().then(function () {
    if (typeof 页面效果可切换作品 === 'function' && !页面效果可切换作品()) {
      PROJ.忙 = '';
      工程消息('已取消切换作品，页面效果草稿保留。');
      return;
    }
    // 已确定要发项目切换/复制请求：此阶段起锁住编辑，直到 reload 或失败后释放。
    if (动作 === '复制' || 动作 === '打开') {
      锁体 = document.body;
      if (锁体) {
        原inert = 锁体.inert;
        原忙值 = 锁体.getAttribute('aria-busy');
        锁体.inert = true;
        锁体.setAttribute('aria-busy', 'true');
        已加锁 = true;
      }
    }
    if (typeof AbortController !== 'undefined') {
      请求控制器 = new AbortController();
      超时句柄 = setTimeout(function () {
        请求控制器.abort();
      }, 30000);
    }
    return fetch(路径, {
      method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(参数),
      signal: 请求控制器 ? 请求控制器.signal : undefined
    }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok || !d.ok) throw new Error(d.error || '服务端未完成请求');
        location.reload();
      });
    });
  }).catch(function (e) {
    var 为超时 = e && e.name === 'AbortError';
    // 已加锁 = 项目请求已发出，结果未知：不清忙、不释放锁，先只读核对。
    if (已加锁) {
      原始操作错误 = e && e.name === 'AbortError' ? '请求超时，操作结果未确认' : String((e && e.message) || e || '操作未完成');
      工程消息('正在核对当前工程…');
      return 核对后恢复();
    }
    释放锁();
    PROJ.忙 = '';
    工程消息(动作 + '失败：' + (为超时 ? '请求超时，结果尚未确认，请刷新核对工程后再继续' : e.message));
  }).finally(function () {
    if (超时句柄 !== null) {
      clearTimeout(超时句柄);
      超时句柄 = null;
    }
  });
}

function 复制当前作品() {
  if (PROJ.忙 || PROJ.已删) return;
  var 从 = 现在工程名();
  if (!从) { 工程消息('找不到当前工程'); return; }
  PROJ.忙 = 从;
  return 弹输入({
    标题: '复制当前作品', 说明: '复制整个工程，含设定与素材。请给副本一个新名称。',
    值: 从 + '-副本', 确定: '复制'
  }).then(function (v) {
    var 到 = String(v || '').trim();
    if (!到) { PROJ.忙 = ''; return; }
    return 当前工作台操作('/api/project/copy', {从: 从, 到: 到}, 到, '复制');
  }).catch(function (e) {
    PROJ.忙 = '';
    工程消息('复制失败：' + e.message);
  });
}

function 选择工程行(名) {
  if (PROJ.忙) return;
  if (名 === 现在工程名() && !PROJ.已删) { 关工程面板(); return; }
  if (PROJ.已删 || PROJ.打开方式 === 'isolated') { 开这个工程(名); return; }
  当前工作台操作('/api/project/switch', {名: 名}, 名, '打开');
}

function 开这个工程(名) {
  if (PROJ.忙) return;
  var 原工程 = STORE.project;
  var 原库 = STORE.vault;
  PROJ.忙 = 名;
  function 仍原作用域() {
    return STORE.project === 原工程 && STORE.vault === 原库;
  }
  function 清本次忙() {
    if (PROJ.忙 !== 名) return false;
    PROJ.忙 = '';
    return true;
  }
  var 提示 = document.getElementById('pj-msg');
  if (提示) 提示.textContent = '正在起「' + 名 + '」……';
  return 保存工程开场草稿().then(function () {
    return fetch('/api/open-project', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 名字: 名 })
    });
  }).then(function (r) { return r.json() }).then(function (d) {
    if (!d.ok) {
      if (!仍原作用域() || PROJ.忙 !== 名) { 清本次忙(); return; }
      清本次忙();
      var 提 = document.getElementById('pj-msg');
      if (提) 提.textContent = '没起成：' + d.error;
      return;
    }
    /* ============================================================
       **在这个标签页里换过去 —— 不另开浏览器。**
       ------------------------------------------------------------
       用户：「不要跳到微软浏览器，就留在火狐的。」

       原来是靠服务端 `openBrowser` 开一个新浏览器窗口，然后这里
       印一句「浏览器开过去了」。后果：人在火狐里干活，一点切换
       就被甩到 Edge —— 而**当前这个标签页还留在原地**，两头不着。

       现在服务端不开浏览器了（谁在跑、想用哪个，它猜不着），
       这里直接导航 —— 同一个窗口、同一个浏览器，就是换了个工程。
       ============================================================ */
    if (d.跳过去) {
      if (!仍原作用域() || PROJ.忙 !== 名) { 清本次忙(); return; }
      return 保存工程开场草稿().then(function () {
        if (!仍原作用域() || PROJ.忙 !== 名) { 清本次忙(); return; }
        if (typeof 页面效果可切换作品 === 'function' && !页面效果可切换作品()) {
          清本次忙();
          工程消息('已取消打开，页面效果草稿保留。');
          return;
        }
        location.href = d.跳过去;
      });
    }
    /* ============================================================
       **点的就是现在这个 —— 说清楚，别装模作样。**
       ------------------------------------------------------------
       用户报的：「这个浏览器点击工程，还没反应」。

       原来这里走的是最后那条「拿不到地址」的分支，于是点了以后
       只贴一句「「甲」起在 7317 了 —— 打开 http://…」——
       页面一动不动，而且那句话本身就说不通（人就在这个工程里）。
       ============================================================ */
    if (!仍原作用域() || PROJ.忙 !== 名) { 清本次忙(); return; }
    清本次忙();
    if (d.就是现在这个) {
      读工程列表('你就在「' + 名 + '」这个工程里 —— 不用切。想换的话点别的那个。');
      return;
    }
    /* 拿不到地址（老服务端）—— 至少把话说清楚，别假装切了 */
    var 说 = '「' + 名 + '」起在 ' + d.端口 + ' 了 —— 打开 http://127.0.0.1:' + d.端口 + '/';
    /* **顺序要紧。** 先把这句话存下来，重画之后再贴上 ——
       重画会把整个面板的 innerHTML 换掉，先前设的那句**连元素一起没了**。 */
    读工程列表(说);
  }).catch(function (e) {
    if (PROJ.忙 !== 名) return;
    PROJ.忙 = '';
    if (!仍原作用域()) return;
    var 提 = document.getElementById('pj-msg');
    if (提) 提.textContent = '出错：' + e.message;
  });
}
/* ============================================================
   **新建一个空工程。**
   ------------------------------------------------------------
   用户：「关键是怎么新建工程，导入新卡似乎没有自动新建」

   界面上原来**没有这个入口** —— 想开一张新卡只能去命令行敲
   `node server.mjs --project 名字 --new`。
   而这是做卡的第一步，不该要求会敲命令。

   建完**顺手切过去** —— 建而不开，作者还得自己找一遍。
   ============================================================ */
function 新建工程() {
  if (PROJ.创建视图 || PROJ.创建忙) return;
  var el = document.getElementById('projpanel');
  if (!el) return;
  开工程面板();
  el.textContent = '';
  var 标题 = document.createElement('h2');
  标题.textContent = '创建作品';
  var 容器 = document.createElement('div');
  容器.style.maxWidth = '760px';
  容器.style.margin = '0 auto';
  容器.appendChild(标题);
  var 表单 = document.createElement('div');
  容器.appendChild(表单);
  el.appendChild(容器);
  function 返回工程列表() {
    if (PROJ.创建忙) return;
    if (PROJ.创建视图) PROJ.创建视图.销毁();
    PROJ.创建视图 = null;
    画工程面板();
  }
  PROJ.创建视图 = 创建作品界面.挂载(表单, {
    取消: 返回工程列表,
    提交: function (payload) {
      if (PROJ.创建忙) return Promise.reject(new Error('作品正在创建，请稍候'));
      PROJ.创建忙 = true;
      return fetch('/api/new-project', {
        method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(payload)
      }).then(function (r) {
        return r.json().then(function (d) {
          if (!r.ok || !d.ok) throw new Error(d.error || '创建请求未成功');
          return d;
        });
      }).then(function (d) {
        PROJ.创建忙 = false;
        返回工程列表();
        读工程列表();
        开这个工程(d.名字 || payload.名字);
      }).catch(function (e) {
        PROJ.创建忙 = false;
        throw e;
      });
    }
  });
}


/* ============================================================
   **删一个工程。**
   ------------------------------------------------------------
   两步：先问服务端「会没掉什么」（不给确认），把那话说给作者听，
   他点头了再真删。和「清空」那条路一个规矩 ——
   **一按下去就没了的那种按钮，没人敢按。**

   当前正开着的那个也允许删：删完它自己就作废了（服务端那边所有
   写请求会被 410 拒掉，见 server.mjs 的 `当前工程没了()`），
   页面上把内容换成一封信。
   ============================================================ */
/* ============================================================
   **一键全清**（2026-10-23 夜，用户：「这里怎么没有一个一键全清？」）
   ------------------------------------------------------------
   判据和单删一样：删 = 移进 `projects/.trash-工程/`，**不真删**，能还原。
   所以这里不做「两次点击确认」，改成**要求手打「全部」**：
     · 点一下太容易误触（27 个工程，点错就全没了）
     · 打两个字，人会先看一眼上面写了什么

   串行删，不并发：并发删 27 个目录会把服务端 IO 打满，
   而且中途失败说不清是哪几个。（试过一次并发，报错信息根本对不上号。）
   ============================================================ */
function 清全部工程() {
  if (PROJ.忙) return;
  var 列 = (PROJ.列表.工程 || []).filter(function (p) { return p && p.名字 && p.名字.charAt(0) !== '.'; });
  var 说 = function (s) { var el = document.getElementById('pj-msg'); if (el) el.textContent = s; };
  if (!列.length) { 说('本来就是空的。'); return; }

  var 现在 = 列.filter(function (p) { return p.是现在这个; })[0];
  var 总条 = 列.reduce(function (n, p) { return n + (p.条数 || 0); }, 0);
  /* **别用 window.prompt** —— 见 app.js 头那段实测：ElecKoi 里
     `prompt() is not supported`，直接抛错、事件断在这儿，界面上什么都不发生。
     用户报的「点清理没有任何反应」就是这一句（我第一版写的就是 prompt）。
     改用 confirm —— Electron 实现了它，而且够用：数量、后果都写在问句里。 */
  var 问 = '把全部 ' + 列.length + ' 个工程移进回收站？' + NL + NL +
    '· 不是真删 —— 移进 projects/.trash-工程/，之后能一个一个还原' + NL +
    '· 里面一共 ' + 总条 + ' 条设定' + NL +
    (现在 ? ('· 「' + 现在.名字 + '」是你现在开着的那个，清完这个窗口就作废，关掉就行' + NL) : '') +
    NL + '要彻底删掉（不进回收站）的话，清完之后在回收站里点「一键抹掉」。';
  if (typeof window.confirm !== 'function') { 说('当前环境没有确认框 —— 没动。'); return }
  if (!window.confirm(问)) { 说('没动。'); return }

  PROJ.忙 = '全部';
  var i = 0, 失败 = [];
  var 下一个 = function () {
    if (i >= 列.length) {
      PROJ.忙 = '';
      /* GLM 反馈：读工程列表 的第二个参数要的是**提示文字**，不是 `说` 函数本身；
         传函数会把函数源码写进 #pj-msg，提示就丢了。先算出文字再传。 */
      var 完话 = 失败.length
        ? ('清完了，但有 ' + 失败.length + ' 个没清掉：' + 失败.join('；'))
        : ('全清了：' + 列.length + ' 个都进了回收站，能还原。');
      说(完话);
      try {
        var 钮2 = document.getElementById('pj-clear-all');
        if (钮2) { 钮2.disabled = false; 钮2.textContent = '批量移入回收站' }
      } catch (e3) {}
      读工程列表(完话);
      return;
    }
    var p = 列[i++];
    说('正在清 ' + i + ' / ' + 列.length + '：' + p.名字);
    /* **进度也要写在按钮上。** 页脚那行 `#pj-msg` 在列表最下面，
       27 个工程要滚很久才看得到 —— 只写那儿等于没反馈。 */
    try {
      var 钮 = document.getElementById('pj-clear-all');
      if (钮) { 钮.textContent = '正在清 ' + i + ' / ' + 列.length; 钮.disabled = true }
    } catch (e2) {}
    fetch('/api/delete-project', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 名字: p.名字, 确认: true })
    }).then(function (r) { return r.json() }).then(function (d) {
      /* 服务端第一次调（不带确认）会回条数不给删；这里既然带了 确认:true 就该直接删。
         真删失败就把原因记下来，继续下一个 —— 不能因为一个卡住全停。 */
      if (!d || !d.ok) 失败.push(p.名字 + '（' + ((d && d.error) || '服务端没返回原因') + '）');
      下一个();
    }).catch(function (e) {
      失败.push(p.名字 + '（' + (e && e.message) + '）');
      下一个();
    });
  };
  下一个();
}

function 删工程(名) {
  if (PROJ.忙) return;
  PROJ.忙 = 名;
  var 说 = function (s) { var el = document.getElementById('pj-msg'); if (el) el.textContent = s; };
  说('先看会没掉什么……');
  fetch('/api/delete-project', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 名字: 名 })
  }).then(function (r) { return r.json() }).then(function (d) {
    PROJ.忙 = '';
    if (!d.ok) { 说('不行：' + d.error); return; }
    var 问 = '删掉「' + d.名字 + '」？' + NL + NL +
      '里面是 ' + d.条数 + ' 条设定，' + (d.体积 / 1024 / 1024).toFixed(1) + ' MB。' + NL + NL +
      '不是真删 —— 会移进回收站，之后能在同一个面板里还原。' +
      (d.是现在这个 ? NL + NL + '「这是你现在开着的这张。」删完之后这个窗口就作废了，关掉它就行。' : '');
    if (typeof window.confirm !== 'function') { 说('当前环境没有确认框 —— 没动它。'); return; }
    if (!window.confirm(问)) { 说('没动它。'); return; }
    PROJ.忙 = 名;
    说('正在移走……');
    return fetch('/api/delete-project', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 名字: d.名字, 确认: true })
    }).then(function (r) { return r.json() }).then(function (e) {
      PROJ.忙 = '';
      if (!e.ok) { 说('没删成：' + e.error); return; }
      if (e.是现在这个) {
        /* ============================================================
           **删掉自己站的那块地之后，列表还得在。**
           ------------------------------------------------------------
           原来是 `PROJ.列表 = { 工程: [] … }` 再画一次 —— 页面就只剩回收站那一条，
           看着像「我的工程全没了」。用户原话：「删完就只能看见这个被删的工程，
           必须完全删掉才能看到其他的。」
           现在：保留旧列表（减掉刚删的那个）+ 那张「这个窗口作废」的卡，
           然后**再从服务端拉一次**把真实列表补上 —— /api/projects 在服务端的
           「没工程也放行」名单里（server.mjs 有自检断言），本来就拉得到，
           实测也确实回 200（见 task-12 复现记录）。
           ============================================================ */
        PROJ.已删 = e.名字 || d.名字;
        var 旧列 = (PROJ.列表 && PROJ.列表.工程) ? PROJ.列表.工程.filter(function (x) { return x && x.名字 !== PROJ.已删 }) : [];
        PROJ.列表 = { 工程: 旧列, 删掉的: e.删掉的 || [], 现在: '' };
        画工程面板();
        读工程列表('「' + PROJ.已删 + '」移进回收站了 —— 这个窗口作废，别的工程在下面照样能开。');
        return;
      }
      读工程列表('「' + e.名字 + '」移进回收站了 —— 想拿回来点下面的「还原」。');
    });
  }).catch(function (err) { PROJ.忙 = ''; 说('出错：' + (err.message || err)); });
}

function 还原工程(项) {
  if (PROJ.忙) return;
  PROJ.忙 = 项;
  var 说 = function (s) { var el = document.getElementById('pj-msg'); if (el) el.textContent = s; };
  说('正在搬回来……');
  fetch('/api/restore-project', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 项: 项 }) })
    .then(function (r) { return r.json() }).then(function (d) {
      PROJ.忙 = '';
      if (!d.ok) { 说('还原不了：' + d.error); return; }
      /* 还原的正好是这个窗口的工程 → 服务端的守卫会重新放行，窗口又活过来了 */
      if (PROJ.已删 && d.名字 === PROJ.已删) { PROJ.已删 = null; PROJ.拉错 = ''; }
      读工程列表('「' + d.名字 + '」搬回来了 —— 在列表里点它就能开。');
    }).catch(function (err) { PROJ.忙 = ''; 说('出错：' + (err.message || err)); });
}

/* ============================================================
   **回收站一键抹掉**（2026-10-23 夜）
   ------------------------------------------------------------
   用户：「回收站也需要一个一键清理，太多了」

   和「批量移入回收站」的区别要说清：
     · 批量移入回收站 = 移进回收站（还能还原）
     · 一键抹掉 = 从 `projects/.trash-工程/` 里真删（拿不回来）

   所以确认框写「这一步是动盘」，而且**必须**用 confirm 挡一下。
   串行执行，理由同上面：并发删目录会把 IO 打满，失败还对不上号。
   ============================================================ */
function 抹掉全部() {
  if (PROJ.忙) return;
  var 坟 = (PROJ.列表 && PROJ.列表.删掉的) || [];
  var 说 = function (s) { var el = document.getElementById('pj-msg'); if (el) el.textContent = s; };
  if (!坟.length) { 说('回收站是空的。'); return }
  if (typeof window.confirm !== 'function') { 说('当前环境没有确认框 —— 没抹掉。'); return }
  if (!window.confirm('从磁盘永久删除回收站里这 ' + 坟.length + ' 个工程？' + NL + NL +
    '这一步是动盘，之后拿不回来。' + NL + NL +
    '只想移进回收站、以后还想找回的话，用「批量移入回收站」—— 那个能还原。')) return;

  PROJ.忙 = '抹掉全部';
  var i = 0, 失败 = [];
  var 下一个 = function () {
    if (i >= 坟.length) {
      PROJ.忙 = '';
      var 完话 = 失败.length
        ? ('抹掉了 ' + (坟.length - 失败.length) + ' 个，' + 失败.length + ' 个没成：' + 失败.join('；'))
        : ('回收站清空了：' + 坟.length + ' 个都抹掉了。');
      说(完话);
      try { var 钮 = document.getElementById('pj-purge-all'); if (钮) { 钮.disabled = false; 钮.textContent = '一键抹掉' } } catch (e) {}
      读工程列表(完话);
      return;
    }
    var x = 坟[i++];
    说('正在抹 ' + i + ' / ' + 坟.length + '：' + x.名字);
    try { var 钮 = document.getElementById('pj-purge-all'); if (钮) { 钮.textContent = '正在抹 ' + i + ' / ' + 坟.length; 钮.disabled = true } } catch (e) {}
    fetch('/api/delete-project', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ 项: x.项 })
    }).then(function (r) { return r.json() }).then(function (d) {
      if (!d || !d.ok) 失败.push(x.名字 + '（' + ((d && d.error) || '没返回原因') + '）');
      下一个();
    }).catch(function (e) { 失败.push(x.名字 + '（' + (e && e.message) + '）'); 下一个(); });
  };
  下一个();
}

function 抹掉工程(项) {
  if (PROJ.忙) return;
  var 名 = '';
  ((PROJ.列表 && PROJ.列表.删掉的) || []).forEach(function (x) { if (x && x.项 === 项) 名 = x.名字; });
  if (typeof window.confirm !== 'function') { 工程消息('当前环境没有确认框 —— 没抹掉。'); return; }
  if (!window.confirm('抹掉「' + (名 || 项) + '」？' + NL + NL +
    '这是从磁盘永久删除 1 个工程，之后拿不回来。')) return;
  PROJ.忙 = 项;
  var 说 = function (s) { var el = document.getElementById('pj-msg'); if (el) el.textContent = s; };
  fetch('/api/delete-project', { method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 项: 项 }) })
    .then(function (r) { return r.json() }).then(function (d) {
      PROJ.忙 = '';
      if (!d.ok) { 说('抹不掉：' + d.error); return; }
      读工程列表('抹掉了。');
    }).catch(function (err) { PROJ.忙 = ''; 说('出错：' + (err.message || err)); });
}

/* ---------- 事件 ---------- */
document.addEventListener('click', function (ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  if (t.closest('#pj-open')) { PROJ.视图 = '首屏'; 开工程面板(); return; }
  if (t.closest('#pj-close') || t.closest('#pj-bottom-close')) { 关工程面板(); return; }
  if (t.closest('#pj-continue')) { 关工程面板(); return; }
  if (t.closest('#pj-manage') || t.closest('[data-pjmanage]')) { PROJ.视图 = '管理'; 画工程面板(); return; }
  if (t.closest('#pj-back')) { PROJ.视图 = '首屏'; 画工程面板(); return; }
  /* 点到别的页签就收起来 —— 和回收站、批量归类一个规矩 */
  if (t.closest('[data-mode]') && !t.closest('#projpanel')) { 关工程面板(); }
  /* **这几个必须排在 `[data-pj]` 前面。**
     删除按钮长在那一行**里面** —— 先判 data-pj 的话，
     点「删」会变成「开这个工程」（而且事件只走一次，删不掉）。 */
  if (t.closest('#pj-clear-all')) { 清全部工程(); return; }
  if (t.closest('#pj-purge-all')) { 抹掉全部(); return; }
  var 删 = t.closest('[data-pjdel]');
  if (删) { 删工程(删.getAttribute('data-pjdel')); return; }
  var 还 = t.closest('[data-pjback]');
  if (还) { 还原工程(还.getAttribute('data-pjback')); return; }
  var 抹 = t.closest('[data-pjpurge]');
  if (抹) { 抹掉工程(抹.getAttribute('data-pjpurge')); return; }
  if (t.closest('#pj-retry')) { PROJ.拉错 = ''; 读工程列表('重新拉一次……'); return }
  if (t.closest('#pj-new')) { 新建工程(); return; }
  if (t.closest('#pj-copy')) { 复制当前作品(); return; }
  var 一 = t.closest('[data-pj]');
  if (一) { 选择工程行(一.getAttribute('data-pj')); return; }
});
document.addEventListener('change', function (ev) {
  if (ev.target?.id === 'pj-open-mode') PROJ.打开方式 = ev.target.value === 'switch' ? 'switch' : 'isolated';
});
document.addEventListener('keydown', function (ev) {
  if (ev.key === 'Escape' && PROJ.开着 && !document.querySelector('.dlg-mask')) 关工程面板();
});

/* 顶栏那个按钮上要显示**现在开的是哪张卡**。
   用卡名不用工程名：工程名是随手打的（`宝可梦-战斗10.0-3`），
   卡名才是作者认得的那个。拿不到卡名就退回工程名。 */
function 刷工程按钮() {
  var el = document.getElementById('pj-now');
  if (!el) return;
  var 名 = (typeof CARDINFO !== 'undefined' && CARDINFO && CARDINFO.name) ? String(CARDINFO.name).trim() : '';
  /* 工程显示名只显示名字；万一拿到的是一整条目录，也只取末段。 */
  var 工程 = String(PROJ.现在的 || '').trim().replace(/[\\/]+$/, '');
  if (工程) { var m = /[\\/]([^\\/]+)$/.exec(工程); if (m) 工程 = m[1]; }
  if (!工程) {
    try {
      var p = String((typeof STORE !== 'undefined' && STORE && STORE.project) || '').replace(/[\\/]+$/, '');
      var m2 = /[\\/]([^\\/]+)$/.exec(p);
      工程 = m2 ? m2[1] : p;
    } catch (e) {}
  }
  el.textContent = 名 || 工程.trim() || '（没名字）';
}
try {
  /* 卡名一变就跟着变（改名、导入、切卡都会走同步卡名） */
  if (typeof 同步卡名 === 'function') {
    var _原同步 = 同步卡名;
    同步卡名 = function () { var r = _原同步.apply(this, arguments); 刷工程按钮(); return r };
  }
} catch (e) {}
