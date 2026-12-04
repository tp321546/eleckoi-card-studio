/* ============================================================
   timeline.js · 时间线
   ------------------------------------------------------------
   事件卡片天生有先后顺序，但卡里**原来没有任何时间字段** ——
   「三年前的沉船」和「今夜的暴风雨」在库里是平级的，
   作者脑子里那条线，卡里看不见。

   这一页做的事：
     · 把带时间标记的条目按顺序排出来
     · 让作者填「什么时候」（**自由文本** —— 作者写的是
       「三年前」「血月那晚」，硬套数字会和他们的思路打架）
     · 上下挪顺序（存 seq）

   **时间线是工作室自己的东西，不进卡** —— ElecKoi 那边没有这个概念。
   它帮的是"作者自己理清楚"，不是"让 AI 看见"。
   ============================================================ */

var TL = { editing: null };


/* ============================================================
   从正文里找时间词 —— 自动填「什么时候」
   ------------------------------------------------------------
   用户问过：「时间线是怎么出现的？要自己手动添加吗？
             还是能一键自动生成着？」

   答：**事件条目会自动出现**（板卡里 board === 'event' 的那些），
   但「什么时候」那一栏是空的 —— 得自己填。
   而已有的条目正文里常常已经写着时间了（「三年前的冬天」），
   再让作者手打一遍是白费事。

   所以这里扫一遍全部条目，把提到的时间词捞出来当建议。
   **只建议，不自动改** —— 时间词在句子里什么角色要人判断
   （「三年前的沉船」是时间，「过三年」不是）。
   ============================================================ */

/* 常见的中文时间说法。**按长到短排** —— 先匹配「三年前的冬天」
   再匹配「三年前」，不然会截半截。 */
var 时间词 = [
  /(\d{4}\s*年)/g,
  /([一二三四五六七八九十百]?几十?年前)/g,
  /([一二三四五六七八九十]?年前)/g,
  /([一二三四五六七八九十]?年后)/g,
  /(很多年前|多年前|当年|那时候|那阵子|从前|小时候)/g,
  /(今[夜晚天早晚]|昨晚|昨夜|明[天晚早]|昨夜|凌晨|清晨|黎明|破晓|日出|正午|中午)/g,
  /(傍[晚黑]|黄昏|日落|深[夜更]|半夜|子夜|午夜)/g,
  /(那一[夜晚天日]|上[个]?月|下[个]?月|去[年天]|今[年月]|前[天年]|后[天年])/g,
  /(第[一二三四五六七八九十\d]+天|第二天|次日|翌日|隔天)/g,
  /([春夏秋冬]天|[春夏秋冬]季|初[春夏秋冬]|盛[夏冬]|入[春夏秋冬]|年末|年初|月底|月初)/g,
  /(沉船那(一)?年|那(一)?年|这一年|上半年|下半年)/g
];

/* 一条条目里提到的时间词（去重，最多三个） */
function 找时间词(e) {
  var 全 = [String(e.title || ''), String(e.digest || ''), String(e.body || '')].join('\n');
  var 出 = [];
  时间词.forEach(function (re) {
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(全)) !== null) {
      var w = m[1] || m[0];
      if (w && 出.indexOf(w) < 0) 出.push(w);
      if (出.length >= 3) break;
    }
  });
  return 出;
}

/* 全卡扫一遍：谁还没填时间、但正文里提到了时间 */
function 时间建议() {
  var 出 = [];
  (CARD.entries || []).forEach(function (e) {
    if (String(e.when || '').trim()) return;     /* 填过了就不管 */
    var ws = 找时间词(e);
    if (!ws.length) return;
    /* 事件条目优先 —— 它们本来就会进时间线 */
    出.push({ e: e, 词: ws, 是事件: e.board === 'event' });
  });
  /* 事件排前面，然后按提到的时间词数量 */
  return 出.sort(function (a, b) {
    if (a.是事件 !== b.是事件) return a.是事件 ? -1 : 1;
    return b.词.length - a.词.length;
  });
}

/* 排法：有 seq 的按 seq，没 seq 的往后排（按板块：历史在前、当下在后） */
function timelineItems() {
  var es = (CARD.entries || []).filter(function (e) {
    return e.board === 'event' || String(e.when || '').trim();
  });
  var subRank = { history: 0, side: 1, main: 2 };
  return es.slice().sort(function (a, b) {
    var sa = a.seq == null ? null : a.seq, sb = b.seq == null ? null : b.seq;
    if (sa != null && sb != null) return sa - sb;
    if (sa != null) return -1;
    if (sb != null) return 1;
    var ra = subRank[a.sub] == null ? 9 : subRank[a.sub];
    var rb = subRank[b.sub] == null ? 9 : subRank[b.sub];
    if (ra !== rb) return ra - rb;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

/* 上下挪：和前一个（或后一个）交换 seq。
   交换之后**给全部重编一遍 seq**，不然新旧混着会乱。 */
function timelineMove(short, dir) {
  var list = timelineItems();
  var i = -1;
  for (var k = 0; k < list.length; k++) if (list[k].short === short) { i = k; break }
  if (i < 0) return [];
  var j = i + dir;
  if (j < 0 || j >= list.length) return [];
  var t = list[i]; list[i] = list[j]; list[j] = t;
  var out = list.map(function (e, n) { return { short: e.short, seq: n + 1 } });
  /* **本地也要跟着改。** 只返回新顺序的话，连点两次上移会用同一份旧顺序 ——
     界面看起来"点了没反应"。（服务端那边由 timelineApply 发出去。） */
  out.forEach(function (x) {
    var e = CARD.entries.filter(function (y) { return y.short === x.short })[0];
    if (e) e.seq = x.seq;
  });
  return out;
}

function timelineApply(seqs) {
  var moves = seqs.map(function (x) {
    return STORE.post('/api/update', { short: x.short, patch: { seq: x.seq } });
  });
  return Promise.all(moves).then(function () {
    /* 本地也改掉 —— 不然要等下一次拉卡才看到顺序变了 */
    seqs.forEach(function (x) {
      var e = CARD.entries.filter(function (y) { return y.short === x.short })[0];
      if (e) e.seq = x.seq;
    });
    render();
  });
}

/* ============================================================
   填 / 改「什么时候」
   ------------------------------------------------------------
   **这里有个真 bug。** 原来直接用 STORE.post 存 —— 绕过了撤销栈。
   表现是作者点了建议里的时间词，时间线立刻多出几条（因为填上
   「什么时候」的条目会自动进时间线），可撤销按钮还是灰的：
   「按撤销无效」。

   现在走 STORE.touch：**先往栈里压一份改之前的值**，再存。
   touch 是按条目合并的（连点几下只压一条），正好适合这种连续输入。
   ============================================================ */
function timelineSetWhen(short, val) {
  var e = CARD.entries.filter(function (y) { return y.short === short })[0];
  if (!e) return Promise.resolve();
  /* ============================================================
     **顺序不能反：先 touch，再改 e。**
     ------------------------------------------------------------
     STORE.touch 是**当场**读 e 的当前值当 before 存进撤销栈的。
     我第一版先写了 e.when = val 再 touch —— 于是 before 记的是
     **改完之后的值**，撤销等于原地踏步（点撤销没反应）。

     这个是实测抓到的：撤销栈从 0 变 1（看着对），
     但撤销之后 when 还是「三年前」。
     ============================================================ */
  STORE.touch(short, { when: val });
  e.when = val;
  /* 反向同步：新填的「什么时候」正好是某个导图段名 → 把该节点的时间段也指过去
     （用户：一处修改，两处一起变；时间线页与导图不能各说各话） */
  try {
    if (typeof 导图有时间轴 === 'function' && 导图有时间轴() && val) {
      var 段 = 导图段们().filter(function (t) { return t.名 === val })[0];
      var n = (typeof 条目导图节点 === 'function') ? 条目导图节点(e) : null;
      if (段 && n && (!n.时间 || n.时间.段 !== 段.id)) {
        n.时间 = n.时间 || {};
        n.时间.段 = 段.id;
        if (typeof 存导图 === 'function') 存导图();
      }
    }
  } catch (err) {}
  TL.editing = null;
  /* touch 是按条目合并的（连点几下只压一条），这里点一下是离散动作，
     所以立刻结算 —— 不然要等防抖那 700 毫秒。 */
  if (typeof STORE.flushOne === 'function') STORE.flushOne(short);
  render();
  return Promise.resolve();
}

/* ============================================================
   时间范围：起 / 止（YYYY-MM-DD）
   ------------------------------------------------------------
   用户要的：「事件词条里面的时间必须做成一个范围显示，起始 / 结束；
   强制不能让起始时间超过结束时间，可以相等。」
   存 ISO 日期（0001-03-11）：卡里的历法可能是虚构的，但只要是
   数字-数字-数字就能比大小、能排序。
   ============================================================ */
function 时间范围文本(e) {
  var a = String(e.when_from || '').trim(), b = String(e.when_to || '').trim();
  if (!a && !b) return '';
  if (a && b) return a === b ? a : (a + ' ~ ' + b);
  return a ? (a + ' 起') : ('止于 ' + b);
}
function 时间范围错(e) {
  var a = String(e.when_from || '').trim(), b = String(e.when_to || '').trim();
  if (!a && !b) return '';
  if (a && !/^\d{4}-\d{2}-\d{2}$/.test(a)) return '起始要写成 0001-03-11 这样';
  if (b && !/^\d{4}-\d{2}-\d{2}$/.test(b)) return '结束要写成 0001-03-11 这样';
  if (a && b && a > b) return '起始（' + a + '）晚于结束（' + b + '）—— 起始不能超过结束（可以相等）';
  return '';
}

/* 改范围：写反了就**同步另一端**，并在行上说明白（不是静默改掉） */
function timelineSetRange(short, 键, 值) {
  var e = CARD.entries.filter(function (y) { return y.short === short })[0];
  if (!e) return;
  var a = 键 === 'when_from' ? String(值 || '').trim() : String(e.when_from || '').trim();
  var b = 键 === 'when_to' ? String(值 || '').trim() : String(e.when_to || '').trim();
  var 格式 = /^\d{4}-\d{2}-\d{2}$/;
  if ((a && !格式.test(a)) || (b && !格式.test(b))) { TL.提示 = '日期要写成 0001-03-11 这样（四位年-两位月-两位日）'; render(); return }
  var 说明 = '';
  if (a && b && a > b) {
    if (键 === 'when_from') { b = a; 说明 = '起始晚于结束 —— 已把结束同步成 ' + b }
    else { a = b; 说明 = '结束早于起始 —— 已把起始同步成 ' + a }
  }
  STORE.touch(short, { when_from: a, when_to: b });
  e.when_from = a; e.when_to = b;
  TL.提示 = 说明;
  if (typeof STORE.flushOne === 'function') STORE.flushOne(short);
  render();
}

function timelineWhenText(e) {
  var w = String(e.when || '').trim();
  if (w) return w;
  if (e.board === 'event') return e.sub === 'history' ? '（过去 · 没填时间）' : (e.sub === 'main' ? '（当下 · 没填时间）' : '（没填时间）');
  return '（没填时间）';
}

/* ============================================================
   **导图时间轴 ↔ 时间线页：同一份数据的两个视图**（2026-10-17 晚）
   ------------------------------------------------------------
   用户问：「思维导图的时间线，和后面时间线这个板块有巨大出入，是否要统一？」
   结论：**统一到导图的时间段上**（它已经编译进卡里的【时间：…】）。
     · 导图有节点/时间段时，这一页顶部先画「导图时间轴」：段名 + 每段几条；
     · 条目的「什么时候」= 它所属节点的时间段名；不一致的标黄，并提供「按导图统一」；
     · 导图里改段名 / 删段，会级联写回条目的 when 与正文【时间：…】（见 storymap-linked）。
     · 没有导图的普通卡：照旧用自由文本 when（那边没有时间段这个概念）。
   为什么以导图为权威：编译链只认导图节点的时间段（写进正文首行【时间：…】），
   时间线页的 when 是工作室自己的字段（不进卡）—— 两边各说各话就会「巨大出入」。
   ============================================================ */
function 导图有时间轴() {
  return typeof STORY !== 'undefined' && STORY.图 && Array.isArray(STORY.图.时间轴) && STORY.图.时间轴.length &&
    (STORY.图.模式 === 'galgame' || (STORY.图.节点 || []).length > 0);
}
function 导图段们() {
  if (!导图有时间轴()) return [];
  return (STORY.图.时间轴 || []).map(function (t, i) { return { 序: i + 1, id: t.id, 名: String(t.名 || ('第 ' + (i + 1) + ' 段')), 起: String(t.起 || ''), 止: String(t.止 || ''), 绝对: !!t.绝对 } });
}
/* 条目 → 它在导图里的节点（按「关联词条」标题认；没有就 null） */
function 条目导图节点(e) {
  if (!导图有时间轴() || !e) return null;
  var 题 = String(e.title || '');
  var 节点们 = STORY.图.节点 || [];
  for (var i = 0; i < 节点们.length; i++) {
    var n = 节点们[i];
    if (!n) continue;
    var 关 = Array.isArray(n.关联词条) ? n.关联词条 : [];
    if (关.some(function (x) { return String(typeof x === 'string' ? x : (x && x.标题) || '') === 题 })) return n;
  }
  return null;
}
function 段名由id(id) {
  var 表 = 导图段们();
  for (var i = 0; i < 表.length; i++) if (表[i].id === id) return 表[i].名;
  return '';
}
/* 条目在导图里属于哪一段（段名；'' = 没排/没节点） */
function 条目段名(e) {
  var n = 条目导图节点(e);
  if (!n || !n.时间 || !n.时间.段) return '';
  return 段名由id(n.时间.段);
}
/* ============================================================
   **按导图统一「什么时候」—— 纯计算，UI 只负责写回。**
   返回 { 改:[{short, title, 从, 到}], 一致:[…], 没段:[…], 统计 }
   ============================================================ */
function 按导图统一计算(条目们) {
  var 出 = { 改: [], 一致: [], 没段: [], 统计: { 总数: 0, 要改: 0, 同步归零: 0 } };
  (条目们 || []).forEach(function (e) {
    if (!e) return;
    if (e.board !== 'event' && !String(e.when || '').trim()) return;   /* 与时间线页收进来同一口径 */
    出.统计.总数++;
    var 段 = 条目段名(e);
    var 现 = String(e.when || '').trim();
    if (!段) { 出.没段.push({ short: e.short, title: String(e.title || '') }); return }
    if (现 === 段) { 出.一致.push({ short: e.short, title: String(e.title || ''), 段: 段 }); return }
    出.改.push({ short: e.short, title: String(e.title || ''), 从: 现, 到: 段 });
    出.统计.要改++;
  });
  return 出;
}
/* UI：把计算出来的差异一键写回（走 STORE.touch，能撤销） */
function 按导图统一写回() {
  var 果 = 按导图统一计算(CARD.entries || []);
  if (!果.改.length) { TL.提示 = 果.统计.总数 ? '时间线已经和导图一致了（' + 果.一致.length + ' 条对得上）' : '没有需要统一的条目'; render(); return }
  果.改.forEach(function (x) {
    var e = (CARD.entries || []).filter(function (y) { return y.short === x.short })[0];
    if (!e) return;
    try { if (typeof STORE.touch === 'function') STORE.touch(x.short, { when: x.到 }) } catch (err) {}
    e.when = x.到;
    try { if (typeof STORE.flushOne === 'function') STORE.flushOne(x.short) } catch (err) {}
  });
  TL.提示 = '已按导图统一 ' + 果.改.length + ' 条的「什么时候」（可撤销）';
  render();
}
/* 顶部那一块：导图时间段 + 不一致提示 + 一键统一 */
function 画导图时间区块() {
  if (!导图有时间轴()) return '';
  var 表 = 导图段们();
  var 节点们 = STORY.图.节点 || [];
  var 果 = 按导图统一计算(CARD.entries || []);
  var h = '<div class="tl-sug" style="border-color:var(--accent,#e07a2f)" data-tl-diagramtime="1">';
  h += '<div class="tl-sug-h"><b>导图时间轴（同一份数据 · ' + 表.length + ' 段）</b>' +
    '<em>编译进卡的是<b>导图的时间段</b>；这一页只是它的看板。段名/顺序去导图改，改完这里跟着变。</em></div>';
  h += '<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">';
  表.forEach(function (t) {
    var 条数 = 节点们.filter(function (n) { return n && n.时间 && n.时间.段 === t.id }).length;
    h += '<span class="rchip" title="' + esc('第 ' + t.序 + ' 段' + (t.起 || t.止 ? '（' + (t.起 || '?') + ' ~ ' + (t.止 || '?') + '）' : '') + (t.绝对 ? ' · 绝对锚定' : '')) + '">' +
      esc(t.名) + ' <b>' + 条数 + '</b></span>';
  });
  h += '</div>';
  var 提示 = [];
  if (果.统计.要改) 提示.push('有 <b>' + 果.统计.要改 + '</b> 条的「什么时候」和导图段名不一样');
  if (果.没段.length) 提示.push('<b>' + 果.没段.length + '</b> 条还没排进导图时间段');
  if (!提示.length) 提示.push('时间线已经和导图一致 ✓');
  h += '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:4px">' +
    '<span class="dim">' + 提示.join('；') + '</span>' +
    (果.统计.要改 ? '<button class="rbtn tiny" data-tl-sync-diagram="1" title="把和段名不一致的条目「什么时候」改成导图段名（走撤销栈，可撤回）">按导图统一（' + 果.统计.要改 + ' 条）</button>' : '') +
    '<button class="rbtn tiny ghost" data-tl-go-diagram="1" title="去思维导图页改段名 / 调顺序 / 把事件拖进时间段">去导图改时间段</button>' +
    (果.改.length ? '<span class="dim">不一致示例：' + esc(果.改.slice(0, 3).map(function (x) { return x.title + '（' + (x.从 || '空') + ' → ' + x.到 + '）' }).join('；')) + '</span>' : '') +
  '</div></div>';
  return h;
}

function 刷新返回的时间线(root) {
  var active = document.activeElement;
  var short = active && root.contains(active) ? active.getAttribute('data-tl-open') : null;
  function 同条入口() {
    return Array.from(root.querySelectorAll('[data-tl-open]')).filter(function (el) {
      return el.getAttribute('data-tl-open') === short;
    });
  }
  var occurrence = short ? 同条入口().indexOf(active) : -1;
  var drafts = new Map();
  var keys = ['data-tl-in', 'data-tl-from', 'data-tl-to'];
  function 每个输入(fn) {
    keys.forEach(function (attr) {
      root.querySelectorAll('[' + attr + ']').forEach(function (el) {
        fn(el, attr + ':' + el.getAttribute(attr));
      });
    });
  }
  每个输入(function (el, key) { if (el.value !== el.defaultValue) drafts.set(key, el.value); });
  var top = root.scrollTop, left = root.scrollLeft;
  renderTimeline();
  每个输入(function (el, key) { if (drafts.has(key)) el.value = drafts.get(key); });
  var target = occurrence >= 0 && 同条入口()[occurrence];
  if (target) target.focus({preventScroll:true});
  root.scrollTop = top;
  root.scrollLeft = left;
}

function renderTimeline() {
  if (STATE.mode !== 'timeline') return;
  var el = document.getElementById('timeline');
  if (!el) return;
  var items = timelineItems();
  var h = '<div class="phead">时间线<span class="phead-sub">时间线视图从词条读取时间，看板与同步读取导图的时间轴数据。</span></div>' + (TL.提示 ? '<div class="tl-note">' + esc(TL.提示) + '</div>' : '');
  /* 导图有时间轴时，先画「同一份数据」那块 —— 用户要求两处统一 */
  h += 画导图时间区块();

  if (!items.length) {
    el.innerHTML = h + '<div class="box-plain anno">' +
      '<b>时间线不用手动建。</b>两样东西会自动出现在这里：' +
      '<br>① <b>事件类条目</b>（归属是「事件」的那些）—— 建好就进' +
      '<br>② <b>任何填了「什么时候」的条目</b> —— 不管什么板块' +
      '<br>你现在两样都没有。去「制卡」建一条事件，或者给现有条目填上时间。' +
      '</div>';
    return;
  }

  /* 自动收入规则与操作说明 */
  h += '<div class="tl-how">' +
    '<b>条目自动收入，无需手动建时间线。</b>' +
    '<span><i class="tl-how-dot a"></i><b>事件类条目</b> —— 归属选了「事件」的，建好就在这儿</span>' +
    '<span><i class="tl-how-dot b"></i><b>填了「什么时候」的条目</b> —— 不管什么板块，填了就进</span>' +
    '<span class="dim">时间标记是自由文本；上下箭头只调整本页顺序（写入词条的 <code>seq</code>，仅供作者排序，玩家端不读取）。</span>' +
    '<span class="tl-use"><i>「打开」</i>跳到制卡页编辑词条；<i>点时间标记</i>修改「什么时候」，改动会保存到词条，可撤销。</span>' +
    '</div>';
  /* ---- 正文里提到时间、但「什么时候」还空着的 ---- */
  var 建议 = 时间建议();
  if (建议.length) {
    h += '<div class="tl-sug">';
    h += '<div class="tl-sug-h"><b>正文里提到过时间，但「什么时候」还空着 · ' + 建议.length + ' 条</b>' +
      '<em>点词会写入并保存到条目的「什么时候」，可撤销；不点就不改数据</em></div>';
    建议.forEach(function (x) {
      h += '<div class="tl-sug-row">';
      h += '<button class="tl-jump" data-tl-open="' + esc(x.e.short) + '" title="去制卡页看它">' +
        (x.是事件 ? '<i class="tl-sug-tag">事件</i>' : '') + esc(x.e.title) + '</button>';
      h += '<span class="tl-sug-words">' + x.词.map(function (w) {
        return '<button class="tl-fill" data-tl-fill="' + esc(x.e.short) + '" data-tl-val="' + esc(w) + '" ' +
          'title="把「' + esc(w) + '」填进那一栏">' + esc(w) + '</button>';
      }).join('') + '</span>';
      h += '</div>';
    });
    h += '</div>';
  }

  h += '<div class="tl-list">';
  var 上次有 = false;
  items.forEach(function (e, i) {
    var hasWhen = !!String(e.when || '').trim();
    /* 有时间的和没时间的之间画一道分界 —— 那是"作者还没理"的部分 */
    if (!hasWhen && 上次有) h += '<div class="tl-gap">以下还没填时间</div>';
    上次有 = 上次有 || hasWhen;
    var open = e.status === 'open';
    h += '<div class="tl-row' + (hasWhen ? '' : ' tl-nodate') + (open ? ' tl-open' : '') + '" data-tl="' + esc(e.short) + '">';
    h += '<div class="tl-ord"><button class="tl-mv" data-tl-mv="' + esc(e.short) + '" data-tl-dir="-1" title="上移">▲</button>' +
      '<button class="tl-mv" data-tl-mv="' + esc(e.short) + '" data-tl-dir="1" title="下移">▼</button></div>';
    h += '<div class="tl-when">';
    if (TL.editing === e.short) {
      h += '<input class="tl-in" data-tl-in="' + esc(e.short) + '" value="' + esc(String(e.when || '')) + '" placeholder="三年前 / 今夜 / 血月那晚">';
        h += '<span class="tl-range">' +
          '<input class="tl-date" type="date" data-tl-from="' + esc(e.short) + '" value="' + esc(String(e.when_from || '')) + '" title="起始：这段剧情最早什么时候能发生">' +
          '<i>~</i>' +
          '<input class="tl-date" type="date" data-tl-to="' + esc(e.short) + '" value="' + esc(String(e.when_to || '')) + '" title="结束：最晚什么时候；和起始相同 = 就在那一天">' +
          '</span>';
    } else {
      h += '<button class="tl-whenbtn" data-tl-edit="' + esc(e.short) + '">' + esc(timelineWhenText(e)) + '</button>';
        var 范 = 时间范围文本(e);
        var 范错 = 时间范围错(e);
        if (范 || 范错) h += '<span class="tl-range-s' + (范错 ? ' tl-bad' : '') + '">' + esc(范 || '') + (范错 ? (' ⚠ ' + esc(范错)) : '') + '</span>';
    }
    h += '</div>';
    h += '<div class="tl-main"><b>' + esc(e.title) + '</b>' +
      '<span class="tl-dots"><i class="' + (open ? 'on' : '') + '"></i>' + (open ? '还没结束' : '已经结束') + '</span>' +
      '<span class="tl-dig">' + esc(String(e.digest || '').slice(0, 60)) + '</span></div>';
    h += '<div class="tl-go"><button class="run-btn ghost" data-tl-open="' + esc(e.short) + '">打开</button></div>';
    h += '</div>';
  });
  h += '</div>';
  el.innerHTML = h;
}

/* ============================================================
   起 / 止 的改动走这里（自己挂，不碰 app.js 那个大委托）
   ------------------------------------------------------------
   用 change 不用 input：日期框在挑日历的过程中会一直发 input，
   那时改一半（还只有年）就存进去会存成半截。
   ============================================================ */
try {
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var a = t.getAttribute('data-tl-from'), b = t.getAttribute('data-tl-to');
    if (a) timelineSetRange(a, 'when_from', String(t.value || ''));
    else if (b) timelineSetRange(b, 'when_to', String(t.value || ''));
  });
} catch (e) { }
