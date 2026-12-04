/* ============================================================
   graph.js · 关系图
   ------------------------------------------------------------
   布局规则：
     半径 = 重要档   —— 越靠中心越重要；每档占一个环带
     角度 = 板块扇区 —— 同一板块聚在一块
     圈   = 等高线   —— 环带边界，颜色就是那一档的星色
     星星 = 黄色
     交互 = 拖动 / 滚轮缩放 / 空白处平移 / 选一个高亮它那一圈
   ============================================================ */

var GRAPH = {
  showCode: false, showVars: false, hover: '', sel: '', pos: {}, drag: null,
  view: { k: 1, x: 0, y: 0 },
  /* 板块开关；再看子板块。板块是一票否决：板块关了，子板块全关。 */
  mod: { entity: true, event: true, concept: true },
  sub: {},        /* 'entity/person_main': false —— 没写就是跟着板块走 */
  fold: {}        /* 左栏哪些板块展开着 */
};

var G_BOARD_ORDER = ['entity', 'event', 'concept'];
var G_STAR_YELLOW = '#f0c04a';
/* 线色 = 主次：互相牵涉（对等）vs 单方面牵涉（主从） */
var G_MUT_COLOR = '#f0c04a';
var G_ONE_COLOR = '#6f9ed6';
/* 有主体时按**主体**分色：谁指向它 / 它指向谁 */
var G_OUT_COLOR = '#f0c04a';   /* 它 → 别人 */
var G_IN_COLOR  = '#5fc9a8';   /* 别人 → 它 */

/* 重要档 → 环带（占 R 的比例）。to 就是画圈的位置。 */
var G_BANDS = [
  { key: 'core',   from: 0.19, to: 0.34, color: 'var(--band-core)' },   /* 内圈留白给圆心标记 */
  { key: 'major',  from: 0.34, to: 0.56, color: 'var(--band-major)' },
  { key: 'normal', from: 0.56, to: 0.75, color: 'var(--band-normal)' },
  { key: 'minor',  from: 0.75, to: 0.89, color: 'var(--band-minor)' },
  { key: 'once',   from: 0.89, to: 1.00, color: 'var(--band-once)' }
];

function starText(v) { var st = starOf(v); return (st && st.mark) || ''; }
function starLabel(v) { var st = starOf(v); return (st && st.label) || ''; }
function bandOf(v) {
  for (var i = 0; i < STARS.length; i++) if (v >= STARS[i].v) return G_BANDS[i] || G_BANDS[G_BANDS.length - 1];
  return G_BANDS[G_BANDS.length - 1];
}

function graphData() {
  var entries = CARD.entries.slice();
  var deg = {};
  entries.forEach(function (e) { deg[e.short] = 0; });
  entries.forEach(function (e) {
    (e.links || []).forEach(function (l) { if (deg[l.to] !== undefined) { deg[l.to]++; deg[e.short]++; } });
  });
  var scored = entries.map(function (e) {
    var d = Math.min(1, (deg[e.short] || 0) / 6);
    return { e: e, deg: deg[e.short] || 0, band: bandOf(e.importance),
             score: (e.importance / 10) * 0.68 + d * 0.32 };
  }).sort(function (a, b) { return b.score - a.score || String(a.e.short).localeCompare(String(b.e.short)); });
  scored.forEach(function (s, i) { s.rank = i; });
  var byBand = {};
  scored.forEach(function (s) { (byBand[s.band.key] || (byBand[s.band.key] = [])).push(s) });
  Object.keys(byBand).forEach(function (k) {
    byBand[k].forEach(function (s, i) { s.inBand = i; s.bandCount = byBand[k].length; });
  });
  return { list: scored, total: scored.length };
}

function graphLayout(data, W, H) {
  var cx = W / 2, cy = H / 2;
  var R = Math.min(W, H) / 2 - 62;
  var n = Math.max(1, data.total);

  var byBoard = {};
  G_BOARD_ORDER.forEach(function (b) { byBoard[b] = [] });
  data.list.forEach(function (s) { (byBoard[s.e.board] || (byBoard[s.e.board] = [])).push(s) });
  var boards = Object.keys(byBoard).filter(function (b) { return byBoard[b].length });

  var out = [];
  var acc = -Math.PI / 2;
  boards.forEach(function (b) {
    var list = byBoard[b];
    var sector = (list.length / n) * Math.PI * 2;
    var pad = Math.min(0.16, sector * 0.06);
    var a0 = acc + pad, a1 = acc + sector - pad;
    var mid = (a0 + a1) / 2, half = (a1 - a0) / 2;
    list.slice().sort(function (x, y) { return x.rank - y.rank }).forEach(function (s, i) {
      var seq = i === 0 ? 0 : (i % 2 ? Math.ceil(i / 2) : -Math.ceil(i / 2));
      var t = list.length <= 1 ? 0 : seq / Math.max(1, (list.length - 1) / 2);
      var ang = mid + t * half;
      var band = s.band;
      var k = s.bandCount <= 1 ? 0 : s.inBand / (s.bandCount - 1);
      var r = R * (band.from + (band.to - band.from) * k);
      var manual = GRAPH.pos[s.e.short];
      out.push({ s: s, x: manual ? manual.x : cx + Math.cos(ang) * r,
                 y: manual ? manual.y : cy + Math.sin(ang) * r,
                 ang: ang, r: r, fixed: !!manual,
                 rad: 9 + (s.e.importance / 10) * 13 });
    });
    acc += sector;
  });
  return { nodes: out, cx: cx, cy: cy, R: R, bands: G_BANDS };
}

function graphEdges(nodes) {
  var pos = {};
  nodes.forEach(function (x) { pos[x.s.e.short] = x });
  var edges = [];
  nodes.forEach(function (x) {
    (x.s.e.links || []).forEach(function (l) {
      var t = pos[l.to];
      if (!t || t === x) return;
      /* 对面也写了我 → 互相牵涉（对等）；只有我写了对面 → 单方面牵涉（主从） */
      var back = (t.s.e.links || []).some(function (b) { return b.to === x.s.e.short });
      edges.push({ a: x, b: t, kind: 'link', w: l.weight == null ? 1 : l.weight, mutual: back, type: l.type });
    });
  });
  if (GRAPH.showCode) {
    analyzeCode(CARD.entries).controllers.forEach(function (c) {
      if (!pos[c.short]) return;
      (c.reads || []).forEach(function (rd) {
        if (pos[rd.short]) edges.push({ a: pos[c.short], b: pos[rd.short], kind: 'code', w: 1 });
      });
    });
  }
  return edges.filter(function (e) { return e.a && e.b });
}

function edgePath(a, b, cx, cy) {
  var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  var qx = mx + (cx - mx) * 0.18, qy = my + (cy - my) * 0.18;
  /* 末端缩到目标节点边上 —— 不缩的话箭头会埋进圆里看不见 */
  var dx = b.x - qx, dy = b.y - qy;
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  var cut = (b.rad || 14) + 5;
  var ex = b.x - dx / len * cut, ey = b.y - dy / len * cut;
  return 'M' + a.x.toFixed(1) + ' ' + a.y.toFixed(1) +
    ' Q' + qx.toFixed(1) + ' ' + qy.toFixed(1) + ' ' + ex.toFixed(1) + ' ' + ey.toFixed(1);
}

/* 圈上的标注放在节点之间的最大空隙里 —— 固定角度总会压到谁 */
function freeAngle(lay) {
  var v = lay.nodes.map(function (n) { return Math.atan2(n.y - lay.cy, n.x - lay.cx); })
    .sort(function (a, b) { return a - b; });
  if (v.length < 2) return -Math.PI * 0.75;
  var best = 0, at = v[0];
  for (var i = 1; i < v.length; i++) if (v[i] - v[i - 1] > best) { best = v[i] - v[i - 1]; at = v[i - 1]; }
  var wrap = v[0] + Math.PI * 2 - v[v.length - 1];
  if (wrap > best) { best = wrap; at = v[v.length - 1]; }
  return at + best / 2;
}

/* 把坐标夹在画布内 —— 拖出去就找不回来了，所以留一圈边距。
   抽成独立函数是为了能直接测，而不是去源码里找字符串。 */
function graphClamp(v, max, pad) {
  var p = pad == null ? 26 : pad;
  return Math.max(p, Math.min(max - p, v));
}

/* 箭头画在**线中间**，不是末端 —— 末端会埋进节点里，中间一眼看得见方向。
   二次贝塞尔的中点有闭式解：
     B(0.5) = 0.25·P0 + 0.5·P1 + 0.25·P2
     切线方向 = P2 − P0
   所以不用采样求导，直接算。 */
function edgeArrow(a, b, cx, cy, col, cls) {
  var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  var qx = mx + (cx - mx) * 0.18, qy = my + (cy - my) * 0.18;
  var px = 0.25 * a.x + 0.5 * qx + 0.25 * b.x;
  var py = 0.25 * a.y + 0.5 * qy + 0.25 * b.y;
  var ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  return '<polygon class="' + cls + '" points="-3,-2.4 3.2,0 -3,2.4" style="fill:' + col +
    '" transform="translate(' + px.toFixed(1) + ',' + py.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')"/>';
}

function graphImageOf(e) {
  var ms = (e.media || []).filter(function (m) {
    return m && m.url && (typeof mediaKind !== 'function' || mediaKind(m.url) === 'image');
  });
  return ms.length ? ms[0].url : '';
}

/* 谁和 focus 有关 —— 选一个节点，它和邻居一起亮，其余压暗 */
/* 哪些节点看得见；哪些虽然被关掉了、但成了"桥"必须留成虚线幽灵。
   "桥" = 它连着 ≥2 个还看得见的节点 —— 也就是「人 → 物 → 人」中间那个物。
   只连着一个可见节点的，真的可以不要。 */
function boardOn(b) { return GRAPH.mod[b] !== false; }
function subKey(b, sub) { return b + '/' + sub; }
function subOn(b, sub) {
  if (!boardOn(b)) return false;              /* 板块一票否决 */
  return GRAPH.sub[subKey(b, sub)] !== false;
}

function graphVisibility() {
  var vis = {}, adj = {};
  CARD.entries.forEach(function (e) {
    vis[e.short] = subOn(e.board, e.sub);
    adj[e.short] = [];
  });
  CARD.entries.forEach(function (e) {
    (e.links || []).forEach(function (l) {
      if (!adj[l.to] || !adj[e.short]) return;
      adj[e.short].push(l.to);
      adj[l.to].push(e.short);
    });
  });
  var ghost = {};
  CARD.entries.forEach(function (e) {
    if (vis[e.short]) return;
    var n = adj[e.short].filter(function (x) { return vis[x] }).length;
    if (n >= 2) ghost[e.short] = n;      /* 串起两个看得见的 → 留个虚影 */
  });
  return { vis: vis, ghost: ghost, adj: adj, shown: function (sh) { return vis[sh] || ghost[sh] } };
}

function graphNeighbors(focus) {
  var nbr = {};
  if (!focus) return nbr;
  nbr[focus] = true;
  CARD.entries.forEach(function (e) {
    if (e.short === focus) (e.links || []).forEach(function (l) { nbr[l.to] = true; });
    else if ((e.links || []).some(function (l) { return l.to === focus; })) nbr[e.short] = true;
  });
  if (GRAPH.showCode) {
    analyzeCode(CARD.entries).controllers.forEach(function (c) {
      if (c.short === focus) (c.reads || []).forEach(function (rd) { nbr[rd.short] = true });
      else if ((c.reads || []).some(function (rd) { return rd.short === focus })) nbr[c.short] = true;
    });
  }
  return nbr;
}

/* 右栏内容：选中谁 / 去哪 / 和谁有关。
   关联节点做成按钮 —— 点一下就把选中切过去，不用回图里找。 */
function sidePanel(focus) {
  var e = byShort(focus);
  if (!e) {
    return '<div class="gs-empty">' +
      '<b>点一个节点</b>' +
      '<p>它和跟它有关的节点会一起亮起来，其余压暗。</p>' +
      '<p>这一栏会显示它的说明，以及<b>它指向谁、谁指向它</b> —— 点下面的名字就能直接切过去。</p>' +
      '<p class="gs-tip">鼠标：拖节点排版　滚轮缩放　空白处拖动平移</p>' +
      '</div>';
  }
  var outs = (e.links || []).map(function (l) { return { e: byShort(l.to), l: l } }).filter(function (x) { return x.e });
  var ins = inEdges(e.short).map(function (l) { return { e: byShort(l.from), l: l } }).filter(function (x) { return x.e });

  function row(x, extra, dotCol) {
    var b = x.e;
    var col = dotCol || (BOARDS[b.board] ? 'var(--bd-' + b.board + ')' : '#8899aa');
    return '<button class="gs-node" data-gsel="' + esc(b.short) + '">' +
      '<i style="background:' + col + '"></i>' +
      '<span>' + esc(b.title) + '</span>' +
      '<em>' + esc(starText(b.importance)) + '</em>' +
      (extra ? '<u>' + esc(extra) + '</u>' : '') +
      '</button>';
  }

  var h = '';
  h += '<div class="gs-head"><b>' + esc(e.title) + '</b>' +
    '<span>' + esc(e.short) + ' · ' + (BOARDS[e.board] ? BOARDS[e.board].label : e.board) + ' / ' +
    (BOARDS[e.board] && BOARDS[e.board].subs[e.sub] ? BOARDS[e.board].subs[e.sub].label : e.sub) + '</span>' +
    '<span class="gs-star">' + esc(starText(e.importance)) + ' ' + esc(starLabel(e.importance)) + '</span></div>';
  h += '<p class="gs-desc">' + esc(e.digest || '（还没写一句话介绍）') + '</p>';
  h += '<button class="gs-go" data-goto="' + esc(e.short) + '">去制卡页改它 ›</button>';

  h += '<div class="gs-sec"><div class="gs-sec-h">它指向<b>' + outs.length + '</b></div>';
  h += outs.length ? outs.map(function (x) { return row(x, '', G_OUT_COLOR) }).join('') : '<div class="gs-none">没有</div>';
  h += '</div>';

  h += '<div class="gs-sec"><div class="gs-sec-h">指向它<b>' + ins.length + '</b></div>';
  h += ins.length ? ins.map(function (x) { return row(x, '', G_IN_COLOR) }).join('') : '<div class="gs-none">没有</div>';
  h += '</div>';

  var code = (typeof analyzeCode === 'function') ? analyzeCode(CARD.entries).byShort[e.short] : null;
  if (code && code.readBy && code.readBy.length) {
    h += '<div class="gs-sec"><div class="gs-sec-h">模板读它<b>' + code.readBy.length + '</b></div>';
    h += code.readBy.map(function (c) { return row({ e: byShort(c.short) || c, l: {} }, ''); }).join('');
    h += '</div>';
  }
  h += '<button class="gs-unsel" id="gr-unsel">取消选中</button>';
  return h;
}

function renderGraph() {
  if (STATE.mode !== 'graph') return;
  var el = document.getElementById('graph');
  if (!el) return;

  /* 支持 #graph/I7 直接定位到某条 —— 也方便截图和分享 */
  var hh = String((typeof location !== 'undefined' && location.hash) || '');
  var hm = /^#graph\/([A-Za-z0-9_\-]+)/.exec(hh);
  if (hm && CARD.entries.some(function (e) { return e.short === hm[1] })) GRAPH.sel = hm[1];
  /* #graph/I7!hide=entity,event —— 也方便截图和分享一个"只看某几个板块"的视角 */
  /* !hide=entity,concept/item_key —— 板块直接写名字，子板块写 board/sub */
  var hd = /!hide=([a-z_,/]+)/.exec(hh);
  if (hd) {
    var off = hd[1].split(',');
    G_BOARD_ORDER.forEach(function (b) { GRAPH.mod[b] = off.indexOf(b) < 0; });
    off.forEach(function (k) { if (k.indexOf('/') > 0) GRAPH.sub[k] = false; });
  }

  var data = graphData();
  var W = 780, H = 780;
  var lay = graphLayout(data, W, H);
  var vv = graphVisibility();
  var edges = graphEdges(lay.nodes).filter(function (e) {
    return vv.shown(e.a.s.e.short) && vv.shown(e.b.s.e.short);
  });
  var focus = GRAPH.sel || GRAPH.hover;
  if (focus && !vv.shown(focus)) focus = '';        /* 主体被关掉了就不再是主体 */
  var nbr = graphNeighbors(focus);
  var pinned = Object.keys(GRAPH.pos).length;
  var hiddenCount = CARD.entries.filter(function (e) { return !vv.vis[e.short] && !vv.ghost[e.short] }).length;

  var h = '';
  h += '<div class="phead"><h2>关系图</h2>' +
    '<span class="phead-sub">越靠中心越重要 · 颜色是板块 · 可拖可缩放</span></div>';

  h += '<div class="grnote">' +
    '<b>怎么读这张图</b>' +
    '<span><b>颜色</b>是板块，同一板块聚在一个扇区。<b>连线</b>是你在「关系」里连的那些，越粗越强。</span>' +
    '<span><b>离圆心越近 = 重要程度越高</b>（工作室按重要程度排的）。' +
    '注意这个"近"<b>不写进卡</b> —— 卡里没有重要程度，运行时看不见。</span>' +
    '<span><b>鼠标</b>：拖节点排版　滚轮缩放　空白处拖动平移　点节点看它那一圈</span>' +
    '</div>';

  /* 这张图到底有什么用 —— 说清楚，不然容易被当成"给 AI 看的东西" */
  h += '<div class="grwhy">' +
    '<b>这张图是给你自己看的</b>' +
    '<span>它<b>不会</b>影响 AI 什么时候想起哪条 —— 连线、位置、颜色都写不进卡。</span>' +
    '<span>它的用处是<b>一眼看清整张卡的结构</b>：' +
    '哪些条目连着别人（枢纽）、哪些<b>孤零零挂在边上</b>（你还没想清楚它和别的东西什么关系）、' +
    '哪个板块特别空或者特别挤。</span>' +
    '<span>真正决定 AI 的只有三样，都在制卡页上：' +
    '<b>触发方式</b>、<b>插入位置</b>、<b>关键词和「什么时候该读它」</b>。</span>' +
    '</div>';

  h += '<div class="grbar">';
  h += '<button class="tfbtn' + (GRAPH.showCode ? ' on' : '') + '" id="gr-code">叠加模板读取</button>';
  h += '<button class="tfbtn' + (GRAPH.showVars ? ' on' : '') + '" id="gr-vars">叠加状态读写</button>';
  h += '<span class="grstat">' + data.total + ' 个节点 · ' + edges.length + ' 条线' +
    (focus ? ' · 选中 ' + esc((byShort(focus) || {}).title || focus) : '') + '</span>';
  h += '</div>';

  /* 挪过节点就让圈说谎了 —— 明说出来，还原按钮放最显眼处 */
  if (pinned) {
    h += '<div class="grwarn"><b>你手动挪过 ' + pinned + ' 个节点</b>' +
      '<span>圈标的是它<b>本来</b>该在的档位。挪出去之后，光看位置就看不出来了。</span>' +
      '<button class="grrestore" id="gr-reset2">一键还原排布</button></div>';
  }

  var fn = focus ? ((byShort(focus) || {}).title || focus) : '';
  h += '<div class="glegend">' + (focus
    ? '<span><i style="border-color:' + G_OUT_COLOR + '"></i><b>' + esc(fn) + '</b> 指向别人</span>' +
      '<span><i style="border-color:' + G_IN_COLOR + '"></i>别人指向 <b>' + esc(fn) + '</b></span>' +
      '<span class="gldim">换个主体，颜色就跟着换 —— 点图上的节点，或右栏里的名字</span>'
    : '<span><i style="border-color:' + G_MUT_COLOR + '"></i>互相牵涉（对等）</span>' +
      '<span><i style="border-color:' + G_ONE_COLOR + '"></i>单方面牵涉</span>' +
      '<span class="gldim">点一个节点：它指向谁、谁指向它，会分成两种颜色</span>') +
    '</div>';

  h += '<div class="grbody">';

  /* ---- 左栏：板块开关 ---- */
  h += '<aside class="grmods"><div class="gm-h">只看这些</div>';
  G_BOARD_ORDER.forEach(function (b) {
    var mine = CARD.entries.filter(function (e) { return e.board === b });
    if (!mine.length) return;
    var on = boardOn(b);
    var offSubs = mine.filter(function (e) { return !subOn(b, e.sub) }).length;
    /* 有子板块被关掉就自动展开 —— 不然"少了东西"看不出少在哪 */
    var fold = !!GRAPH.fold[b] || (on && offSubs > 0);
    var g = mine.filter(function (e) { return !vv.vis[e.short] && vv.ghost[e.short] }).length;

    h += '<div class="gm-item">';
    h += '<button class="gm-caret' + (fold ? ' open' : '') + '" data-gfold="' + esc(b) + '" ' +
      'title="' + (fold ? '收起子板块' : '展开子板块') + '">' + (fold ? '−' : '+') + '</button>';
    h += '<button class="gm-row' + (on ? '' : ' off') + '" data-gmod="' + esc(b) + '">' +
      '<i style="background:var(--bd-' + b + ')"></i>' +
      '<span>' + esc(BOARDS[b].label) + '</span>' +
      '<b>' + mine.length + '</b>' +
      (on ? (offSubs ? '<em>' + (mine.length - offSubs) + '/' + mine.length + '</em>' : '')
          : (g ? '<em class="gm-ghost">留 ' + g + '</em>' : '<em>关</em>')) +
      '</button>';
    h += '</div>';

    if (fold) {
      var subs = {};
      mine.forEach(function (e) { (subs[e.sub] || (subs[e.sub] = [])).push(e) });
      Object.keys(subs).forEach(function (sub) {
        var list = subs[sub];
        var label = (BOARDS[b].subs && BOARDS[b].subs[sub] && BOARDS[b].subs[sub].label) || sub;
        var so = subOn(b, sub);
        var sg = list.filter(function (e) { return !vv.vis[e.short] && vv.ghost[e.short] }).length;
        h += '<button class="gm-sub' + (so ? '' : ' off') + '" data-gsub="' + esc(subKey(b, sub)) + '" title="' + esc(label) + '">' +
          '<i style="background:var(--bd-' + b + ');opacity:' + (so ? 0.85 : 0.3) + '"></i>' +
          '<span>' + esc(label) + '</span><b>' + list.length + '</b>' +
          (so ? '' : (sg ? '<em class="gm-ghost">留 ' + sg + '</em>' : '<em>关</em>')) +
          '</button>';
      });
    }
  });
  h += '<div class="gm-note">关掉的东西里，如果有一条<b>串起两个还看得见的节点</b>（人 → 物 → 人），' +
    '它会留成虚线，不会真的消失。点 ▸ 展开子板块，可以只关「物品」留着「人物」。</div>';
  h += '<button class="gm-all" id="gr-allmod">全部打开</button>';
  h += '</aside>';

  h += '<div class="grwrap" id="grwrap">';
  h += '<div class="grtools">' +
    '<button class="gzbtn" id="gr-zin" title="放大">＋</button>' +
    '<button class="gzbtn" id="gr-zout" title="缩小">－</button>' +
    '<button class="gzbtn wide" id="gr-zfit" title="回到 100%">回正</button>' +
    (pinned ? '<button class="gzbtn wide acc" id="gr-reset3" title="回到自动排布">还原排布</button>' : '') +
    '</div>';

  h += '<svg class="grsvg" id="grsvg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">';
  h += '<g id="groot" transform="translate(' + GRAPH.view.x.toFixed(1) + ' ' + GRAPH.view.y.toFixed(1) +
    ') scale(' + GRAPH.view.k.toFixed(3) + ')">';
  /* 箭头：两种关系两种颜色 */


  /* 同心色带 */
  lay.bands.slice().reverse().forEach(function (bd) {
    if (!data.list.some(function (s) { return s.band.key === bd.key })) return;
    h += '<circle cx="' + lay.cx + '" cy="' + lay.cy + '" r="' + (lay.R * bd.to).toFixed(1) +
      '" fill="' + bd.color + '" fill-opacity="0.075"/>';
  });
  /* 分界线 + 标注 */
  var la = freeAngle(lay);
  lay.bands.forEach(function (bd, i) {
    var count = data.list.filter(function (s) { return s.band.key === bd.key }).length;
    if (!count) return;
    var rr = lay.R * bd.to;
    h += '<circle class="gring" cx="' + lay.cx + '" cy="' + lay.cy + '" r="' + rr.toFixed(1) + '" stroke="' + bd.color + '" />';
    var st = STARS[i] || STARS[STARS.length - 1];
    h += '<text class="grringlab halo" x="' + (lay.cx + Math.cos(la) * rr).toFixed(1) +
      '" y="' + (lay.cy + Math.sin(la) * rr + 3.5).toFixed(1) + '" fill="' + bd.color + '">' +
      esc(starText(st.v) + ' ' + st.label + ' · ' + count + ' 条') + '</text>';
  });
  /* 圆心就是最重要的地方 —— 以前把提示放最外圈上方还画个 ↑，方向正好反了 */
  h += '<circle class="grhub" cx="' + lay.cx + '" cy="' + lay.cy + '" r="30"/>';
  h += '<text class="grhubtx" x="' + lay.cx + '" y="' + (lay.cy + 4) + '">最重要</text>';

  /* 连线 */
  edges.forEach(function (e) {
    var ea = e.a.s.e.short, eb = e.b.s.e.short;
    var on = focus && (ea === focus || eb === focus);
    var dim = focus && !on;
    /* 有主体就按主体分色；没主体才用「互相 / 单向」这种绝对属性 */
    var dir = '', col;
    if (focus) {
      if (ea === focus) { dir = 'out'; col = G_OUT_COLOR;  }
      else if (eb === focus) { dir = 'in'; col = G_IN_COLOR;  }
      else { dir = 'off'; col = G_ONE_COLOR;  }
    } else {
      dir = e.mutual ? 'mut' : 'one';
      col = e.mutual ? G_MUT_COLOR : G_ONE_COLOR;
    }
    var viaGhost = !vv.vis[ea] || !vv.vis[eb];
    var cls = 'ge ge-' + e.kind + ' dir-' + dir + (on ? ' on' : '') + (dim ? ' dim' : '') + (viaGhost ? ' via-ghost' : '');
    h += '<path class="' + cls + '" data-ea="' + esc(ea) + '" data-eb="' + esc(eb) +
      '" data-dir="' + dir + '"' +
      ' d="' + edgePath(e.a, e.b, lay.cx, lay.cy) + '"' +
      /* 必须是 style 不是 stroke= —— SVG 的表现属性优先级低于任何 CSS 规则，
         CSS 里的 .ge-link{stroke:…} 会把它盖掉，结果"线不变色、只有箭头变"。 */
      (e.kind === 'link' ? ' style="stroke:' + col + '"' : '') +
      ' stroke-width="' + (e.kind === 'link' ? (1 + e.w * 2.2).toFixed(1) : 1.2) + '"/>';
    if (e.kind === 'link') {
      h += edgeArrow(e.a, e.b, lay.cx, lay.cy, col,
        'ge-arrow' + (on ? ' on' : '') + (dim ? ' dim' : '') + (viaGhost ? ' via-ghost' : ''));
    }
  });

  /* 节点 */
  lay.nodes.forEach(function (x) {
    var e = x.s.e;
    if (!vv.shown(e.short)) return;                    /* 关掉了又不是桥 → 不画 */
    var isGhost = !vv.vis[e.short];
    var col = (BOARDS[e.board] && BOARDS[e.board].color) || '#8899aa';
    var rad = 9 + (e.importance / 10) * 13;
    var on = focus === e.short;
    var isNbr = !!nbr[e.short] && !on;
    var dim = focus && !on && !isNbr;
    var img = graphImageOf(e);
    var starMk = starText(e.importance);
    h += '<g class="gnode' + (on ? ' on' : '') + (isNbr ? ' nbr' : '') + (dim ? ' dim' : '') +
      (isGhost ? ' ghost' : '') + (x.fixed ? ' pinned' : '') + '" data-gnode="' + esc(e.short) +
      '" data-nx="' + x.x.toFixed(1) + '" data-ny="' + x.y.toFixed(1) + '">';
    h += '<circle class="ghit" cx="' + x.x.toFixed(1) + '" cy="' + x.y.toFixed(1) + '" r="' + (rad + 8).toFixed(1) + '" fill="transparent"/>';
    if (img) {
      var cid = 'gclip' + String(e.short).replace(/[^A-Za-z0-9]/g, '_');
      h += '<clipPath id="' + cid + '"><circle cx="' + x.x.toFixed(1) + '" cy="' + x.y.toFixed(1) + '" r="' + rad.toFixed(1) + '"/></clipPath>';
      h += '<image href="' + esc(img) + '" x="' + (x.x - rad).toFixed(1) + '" y="' + (x.y - rad).toFixed(1) +
        '" width="' + (rad * 2).toFixed(1) + '" height="' + (rad * 2).toFixed(1) +
        '" preserveAspectRatio="xMidYMid slice" clip-path="url(#' + cid + ')"/>';
      h += '<circle cx="' + x.x.toFixed(1) + '" cy="' + x.y.toFixed(1) + '" r="' + rad.toFixed(1) +
        '" fill="none" stroke="' + col + '" stroke-width="2.5"/>';
    } else if (isGhost) {
      /* 留个虚影 —— 位置还在，但一眼看得出它被关掉了 */
      h += '<circle cx="' + x.x.toFixed(1) + '" cy="' + x.y.toFixed(1) + '" r="' + rad.toFixed(1) +
        '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.7"/>';
    } else {
      h += '<circle cx="' + x.x.toFixed(1) + '" cy="' + x.y.toFixed(1) + '" r="' + rad.toFixed(1) +
        '" fill="' + col + '" fill-opacity="0.85" stroke="' + col + '"/>';
    }
    if (on) h += '<circle class="ghalo" cx="' + x.x.toFixed(1) + '" cy="' + x.y.toFixed(1) + '" r="' + (rad + 4).toFixed(1) + '" stroke="' + G_STAR_YELLOW + '"/>';
    if (x.fixed) h += '<circle class="gpin" cx="' + x.x.toFixed(1) + '" cy="' + (x.y - rad - 5).toFixed(1) + '" r="2.8"/>';
    var ly = x.y + rad + 13;
    h += '<text class="glabel halo" x="' + x.x.toFixed(1) + '" y="' + ly.toFixed(1) + '">' + esc(e.title) + '</text>';
    h += '<text class="gstar halo" x="' + x.x.toFixed(1) + '" y="' + (ly + 11).toFixed(1) + '" fill="' + G_STAR_YELLOW + '">' + esc(starMk) + '</text>';
    h += '<text class="gsub halo" x="' + (x.x + (starMk ? 16 : 0)).toFixed(1) + '" y="' + (ly + 11).toFixed(1) + '">' + esc(e.short) + '</text>';
    h += '</g>';
  });

  h += '</g></svg></div>';

  /* ---- 右栏：选中谁、去哪、和谁有关（点一下就切过去） ---- */
  h += '<aside class="grside">' + sidePanel(focus) + '</aside>';
  h += '</div>';   /* .grbody */

  h += '<div class="grtip">共 ' + data.total + ' 条设定：' +
    G_BOARD_ORDER.filter(function (b) { return CARD.entries.some(function (e) { return e.board === b }) })
      .map(function (b) { return '<span style="color:var(--bd-' + b + ')">● ' + BOARDS[b].label + ' ' +
        CARD.entries.filter(function (e) { return e.board === b }).length + '</span>' }).join('　') + '</div>';

  el.innerHTML = h;
  initGraphView(lay, W, H);
}

/* ============================================================
   鼠标：拖节点 / 滚轮缩放 / 空白处平移
   拖动时不重绘整页（会打断拖动也卡），只改 transform 和受影响的线
   ============================================================ */
function initGraphView(lay, W, H) {
  var svg = document.getElementById('grsvg');
  var root = document.getElementById('groot');
  if (!svg || !root) return;
  var cur = {};
  lay.nodes.forEach(function (n) { cur[n.s.e.short] = { x: n.x, y: n.y }; });
  var paths = Array.prototype.slice.call(svg.querySelectorAll('path.ge'));

  function applyView() {
    root.setAttribute('transform', 'translate(' + GRAPH.view.x.toFixed(1) + ' ' + GRAPH.view.y.toFixed(1) +
      ') scale(' + GRAPH.view.k.toFixed(3) + ')');
  }
  function toViewBox(clientX, clientY) {
    var box = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    return { x: (clientX - box.left) * (vb.width / box.width), y: (clientY - box.top) * (vb.height / box.height) };
  }
  function repaint(short) {
    paths.forEach(function (p) {
      var a = p.getAttribute('data-ea'), b = p.getAttribute('data-eb');
      if (a !== short && b !== short) return;
      if (cur[a] && cur[b]) p.setAttribute('d', edgePath(cur[a], cur[b], lay.cx, lay.cy));
    });
  }

  /* 滚轮缩放：以指针为锚点，指针下面的东西不动 */
  svg.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    var p = toViewBox(ev.clientX, ev.clientY);
    var k0 = GRAPH.view.k;
    var k1 = Math.max(0.35, Math.min(4, k0 * (ev.deltaY < 0 ? 1.12 : 1 / 1.12)));
    if (k1 === k0) return;
    var wx = (p.x - GRAPH.view.x) / k0, wy = (p.y - GRAPH.view.y) / k0;
    GRAPH.view.k = k1;
    GRAPH.view.x = p.x - wx * k1;
    GRAPH.view.y = p.y - wy * k1;
    applyView();
  }, { passive: false });

  svg.addEventListener('mousedown', function (ev) {
    var g = ev.target.closest ? ev.target.closest('[data-gnode]') : null;
    var sx = ev.clientX, sy = ev.clientY;
    var moved = false;
    ev.preventDefault();

    if (g) {
      /* 拖节点 */
      var short = g.getAttribute('data-gnode');
      var x0 = Number(g.getAttribute('data-nx')), y0 = Number(g.getAttribute('data-ny'));
      svg.classList.add('dragging');
      var PAD = 26;   /* 不许拖出画布 —— 拖丢了找不回来 */
      GRAPH.drag = { short: short, x: x0, y: y0 };
      var onMoveN = function (e2) {
        /* 万一还是被重绘顶掉了，直接收工，别继续拖一个不存在的元素 */
        if (!g.isConnected) { onUpN(); return; }
        var box = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
        /* 视口缩放了，位移也要跟着缩，不然拖不准 */
        var dx = (e2.clientX - sx) * (vb.width / box.width) / GRAPH.view.k;
        var dy = (e2.clientY - sy) * (vb.height / box.height) / GRAPH.view.k;
        if (Math.abs(e2.clientX - sx) + Math.abs(e2.clientY - sy) > 3) moved = true;
        var nx = graphClamp(x0 + dx, W, PAD);
        var ny = graphClamp(y0 + dy, H, PAD);
        g.setAttribute('transform', 'translate(' + (nx - x0).toFixed(1) + ',' + (ny - y0).toFixed(1) + ')');
        cur[short] = { x: nx, y: ny };
        repaint(short);
        GRAPH.drag = { short: short, x: nx, y: ny };
      };
      var done = false;
      var onUpN = function () {
        if (done) return;
        done = true;
        window.removeEventListener('mousemove', onMoveN);
        window.removeEventListener('mouseup', onUpN);
        svg.classList.remove('dragging');
        var d0 = GRAPH.drag;
        GRAPH.drag = null;                 /* 无论拖没拖，都得清掉，不然悬停高亮永远失效 */
        if (!d0) return;
        if (moved) {
          GRAPH.pos[d0.short] = { x: d0.x, y: d0.y };
          GRAPH.sel = d0.short;
        } else {
          /* 没动 = 点了一下 → 选中（再点一次取消） */
          GRAPH.sel = GRAPH.sel === d0.short ? '' : d0.short;
        }
        GRAPH.hover = '';
        render();
      };
      window.addEventListener('mousemove', onMoveN);
      window.addEventListener('mouseup', onUpN);
      return;
    }

    /* 空白处：平移 */
    var vx = GRAPH.view.x, vy = GRAPH.view.y;
    svg.classList.add('panning');
    var onMoveP = function (e2) {
      var box = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
      GRAPH.view.x = vx + (e2.clientX - sx) * (vb.width / box.width);
      GRAPH.view.y = vy + (e2.clientY - sy) * (vb.height / box.height);
      applyView();
    };
    var onUpP = function () {
      window.removeEventListener('mousemove', onMoveP);
      window.removeEventListener('mouseup', onUpP);
      svg.classList.remove('panning');
    };
    window.addEventListener('mousemove', onMoveP);
    window.addEventListener('mouseup', onUpP);
  });

  /* 悬停高亮：走 DOM 属性，不重绘 */
  /* 拖动中绝对不许重绘 —— 一重绘，手里那个 <g> 就被换掉了，
     拖的是个已经不在文档里的元素，节点就会乱跳。 */
  function busy() { return !!GRAPH.drag; }
  svg.addEventListener('mouseover', function (ev) {
    if (busy()) return;
    var g = ev.target.closest ? ev.target.closest('[data-gnode]') : null;
    if (!g) return;
    var sh = g.getAttribute('data-gnode');
    if (GRAPH.hover === sh) return;
    GRAPH.hover = sh;
    render();
  });
  svg.addEventListener('mouseleave', function () {
    if (busy() || !GRAPH.hover) return;
    GRAPH.hover = '';
    render();
  });
}
