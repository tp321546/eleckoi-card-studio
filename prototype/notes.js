/* ============================================================
   notes.js · 制作记录页
   ------------------------------------------------------------
   用户：「卡片输出后，还要保留卡片被 ai 制作时，各个制作内容，
           能载入，让制卡者自己调整。」

   数据来自 vault/ai-notes.json（AI制卡说明书 8.7 节）。
   AI 做卡时写下「这条是哪来的、我改了什么、哪些是猜的」，
   作者在这一页能看到全部，并且能点着跳到那一条去改。

   **为什么要有这一页。**
   没有它的话，AI 交上来的卡是个黑箱：多了几条 EJS、变量是新的、
   有条目改了名字 —— 作者没法判断对不对，也没法调。
   ============================================================ */

var NOTES = { 有没有: false, 记录: null, 坏了: '', 读中: false, 已问过: false };
/* **已问过** 是必须的。
   原来只判「没有记录」，于是**每次 render 都重发一次请求** ——
   没记录的卡（也就是绝大多数卡）每敲一个字就问一次服务器。
   问过一次就够了；要重新读，调 载入制作记录() 或者刷新页面。 */

function 载入制作记录() {
  if (NOTES.读中) return;
  NOTES.读中 = true; NOTES.已问过 = true;
  /* STORE 没有 get（只有 post）—— 直接 fetch。 */
  fetch('/api/ai-notes', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
    NOTES.有没有 = !!d.有没有;
    NOTES.记录 = d.记录 || null;
    NOTES.坏了 = d.坏了 || '';
    NOTES.读中 = false;
    if (STATE.mode === 'notes') render();
  }).catch(function () { NOTES.读中 = false; });
}

/* 一个字段一格 */
function 格(名, 值) {
  if (!值) return '';
  return '<div class="nrow"><b>' + esc(名) + '</b><span>' + esc(String(值)) + '</span></div>';
}

/* 数组那种一列表 */
function 列表(题, 们, 每行) {
  if (!们 || !们.length) return '';
  var h = '<div class="nsec"><h3>' + esc(题) + '<em>' + 们.length + ' 条</em></h3>';
  们.forEach(function (x, i) {
    h += '<div class="nitem">' + 每行(x, i) + '</div>';
  });
  return h + '</div>';
}

function renderNotes() {
  if (STATE.mode !== 'notes') return;
  var el = document.getElementById('notes');
  if (!el) return;
  var h = '';
  h += '<div class="phead"><h2>制作记录</h2>' +
    '<span class="phead-sub">这张卡是怎么做出来的 —— 每一条的来源、改动、和「我猜的」</span>' +
    qtip('notes-about', '这一页是干什么的',
      'AI 帮你做卡的时候，会在这里留下一份账：<br>' +
      '每条设定是从哪来的、它改了什么、哪些地方是**猜**的。<br><br>' +
      '**最该先看的是「我不确定的」那一栏** —— ' +
      '那里写的都是 AI 拍脑袋定的（阈值、名字、匹配词），' +
      '打一轮试试，不对就改。<br><br>' +
      '文件存在 <code>vault/ai-notes.json</code>。' +
      '你可以直接改那个文件，也可以在下面这些地方点着跳过去改。') + '</div>';

  if (!NOTES.有没有 && !NOTES.读中) {
    h += '<div class="nempty">' +
      '<b>这张卡没有制作记录。</b>' +
      '<span>很正常 —— 手工做的卡不需要它。' +
      '只有让 AI 拆卡/做卡的时候，才会有这份账。</span>' +
      '<span>想要的话，把这张卡交给 AI，让它按 ' +
      '<code>AI制卡说明书.md</code> 第 8.7 节写一份 ' +
      '<code>vault/ai-notes.json</code>。</span>' +
      '</div>';
    el.innerHTML = h;
    return;
  }
  if (NOTES.读中) { el.innerHTML = h + '<div class="nempty"><b>正在读…</b></div>'; return; }
  if (NOTES.坏了) {
    h += '<div class="nbad"><b>vault/ai-notes.json 读不出来</b>' +
      '<span>' + esc(NOTES.坏了) + '</span>' +
      '<span>打开那个文件看看 —— 多半是 JSON 少了个逗号或者引号。</span></div>';
    el.innerHTML = h;
    return;
  }

  var r = NOTES.记录 || {};
  var 条 = CARD.entries || [];
  var 找得到 = {};
  条.forEach(function (e) { 找得到[e.short] = e });

  /* ---------- 卡头 ---------- */
  h += '<div class="nhead">';
  if (r.卡 && r.卡.名字) h += '<div class="ncard-name">' + esc(r.卡.名字) + '</div>';
  if (r.卡 && r.卡.一句话) h += '<div class="ncard-note">' + esc(r.卡.一句话) + '</div>';
  h += '<div class="nmeta">';
  if (r.源卡) {
    var 源 = r.源卡.文件 || '（没说）';
    if (r.源卡.格式 && r.源卡.格式 !== 'none') 源 += '（' + r.源卡.格式 + '）';
    h += '<span>源卡：' + esc(源) + '</span>';
    if (r.源卡.世界书条目数 != null) h += '<span>世界书 ' + esc(r.源卡.世界书条目数) + ' 条</span>';
    if (r.源卡.正则数 != null) h += '<span>正则 ' + esc(r.源卡.正则数) + ' 条</span>';
  }
  if (r.生成于) {
    try { h += '<span>做于 ' + new Date(r.生成于).toLocaleString('zh-CN').slice(5, 17) + '</span>' } catch (e) {}
  }
  h += '</div></div>';

  /* ---------- 我不确定的（放最前 —— 这是最该看的） ---------- */
  var 不确定 = r.我不确定的 || r.不确定的 || [];
  if (不确定.length) {
    h += '<div class="nsec nwarn"><h3>⚠ 我不确定的<em>' + 不确定.length + ' 条</em>' +
      '<span>这些是 AI 拍脑袋定的。打一轮试试，不对就改。</span></h3>';
    不确定.forEach(function (x) {
      h += '<div class="nitem">';
      h += '<div class="nrow"><b>在哪</b><span>' + esc(x.在哪 || x['在哪'] || '') + '</span></div>';
      if (x['什么']) h += '<div class="nrow"><b>什么</b><span>' + esc(x['什么']) + '</span></div>';
      if (x['建议']) h += '<div class="nrow"><b>建议</b><span>' + esc(x['建议']) + '</span></div>';
      h += '</div>';
    });
    h += '</div>';
  }

  /* ---------- 条目 ---------- */
  h += 列表('条目 · 每条是从哪来的', r.条目, function (x) {
    var 在 = x.short && 找得到[x.short];
    var s = '<div class="nitem-h">';
    if (x.short) s += '<span class="nshort">' + esc(x.short) + '</span>';
    s += '<b>' + esc(x.标题 || '') + '</b>';
    if (x.原文标题 && x.原文标题 !== '无') s += '<em>原名：' + esc(x.原文标题) + '</em>';
    if (x.把握) s += '<span class="nconf' + (x.把握 === '低' ? ' low' : (x.把握 === '高' ? ' high' : '')) + '">把握 ' + esc(x.把握) + '</span>';
    if (在) s += '<button class="rbtn ghost ngo" data-ngo="' + esc(x.short) + '">去看这一条</button>';
    s += '</div>';
    s += 格('来源', x.来源);
    s += 格('我做了什么', x.我做了什么);
    s += 格('为什么这么分', x.为什么这么分);
    if (x['我猜的']) s += '<div class="nrow nguess"><b>我猜的</b><span>' + esc(x['我猜的']) + '</span></div>';
    if (!在 && x.short) s += '<div class="nrow nmiss"><b>⚠</b><span>卡里已经没有 ' + esc(x.short) + ' 这条了</span></div>';
    return s;
  });

  /* ---------- 变量 ---------- */
  h += 列表('变量 · 改了这里', r.变量, function (x) {
    var s = '<div class="nitem-h"><b>' + esc(x.名 || '') + '</b>';
    if (x.类型 || x.默认 != null) s += '<em>' + esc(x.类型 || '') + (x.默认 != null ? '　默认 ' + esc(x.默认) : '') + '</em>';
    s += '<button class="rbtn ghost ngo" data-ngo-vars="1">去变量页</button></div>';
    s += 格('来源', x.来源);
    s += 格('为什么', x.为什么);
    if (x['我猜的']) s += '<div class="nrow nguess"><b>我猜的</b><span>' + esc(x['我猜的']) + '</span></div>';
    return s;
  });

  /* ---------- EJS ---------- */
  h += 列表('EJS · 新增的模板', r.EJS, function (x) {
    var 在 = x.short && 找得到[x.short];
    var s = '<div class="nitem-h">';
    if (x.short) s += '<span class="nshort">' + esc(x.short) + '</span>';
    var e = 在 ? 在 : null;
    s += '<b>' + esc(e ? e.title : (x.标题 || '')) + '</b>';
    if (x.来源) s += '<em>' + esc(x.来源) + '</em>';
    if (在) s += '<button class="rbtn ghost ngo" data-ngo="' + esc(x.short) + '">去看这一条</button>';
    s += '</div>';
    s += 格('为什么', x.为什么);
    if (x['我猜的']) s += '<div class="nrow nguess"><b>我猜的</b><span>' + esc(x['我猜的']) + '</span></div>';
    return s;
  });

  /* ---------- 正则 ---------- */
  h += 列表('正则 · 动没动', r.正则, function (x) {
    var s = '<div class="nitem-h"><b>' + esc(x.名字 || '') + '</b>';
    if (x.来源) s += '<em>' + esc(x.来源) + '</em>';
    s += '<button class="rbtn ghost ngo" data-ngo-regex="1">去正则页</button></div>';
    s += 格('我做了什么', x.我做了什么);
    return s;
  });

  /* ---------- 没搬过来的 ---------- */
  /* **两种键名都认。** 说明书里写的是「没搬过来的」，
     但我第一版自己的记录里写成了「没做进来的」—— 于是这一栏根本没显示。
     与其要求全世界统一，不如两个都读。 */
  h += 列表('没搬过来的 · 丢了什么', r.没搬过来的 || r.没做进来的, function (x) {
    return '<div class="nitem-h"><b>' + esc(x.原文 || '') + '</b></div>' + 格('为什么', x.为什么);
  });

  /* ---------- 底下：文件在哪 ---------- */
  h += '<div class="nfoot">这份记录存在 <code>vault/ai-notes.json</code>。' +
    '你可以直接改那个文件（改完刷新这一页），也可以在下面这些地方点着跳过去改。</div>';

  el.innerHTML = h;
}
