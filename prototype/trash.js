/* ============================================================
   trash.js · 回收站
   ------------------------------------------------------------
   用户问：「回收站在哪？」

   **它一直存在，但界面上没有入口。**
   删掉的条目会挪进 projects/<工程>/vault/.trash/ ——
   作者看不见它，也就等于没有：删错了只能去翻文件夹。

   这里是个覆盖式面板（不是标签页）——
   它是个偶尔才用的地方，不该占一排标签的位置。

   三件事：看 / 捞回来 / 彻底删掉。
   ============================================================ */

var TRASH = { 件: [], 读中: false, 读过了: false };
var TRASH_N = null;   /* 卡头上显示的那个数字 */

function 读回收站(画) {
  if (TRASH.读中) return;
  TRASH.读中 = true;
  fetch('/api/trash', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      TRASH.件 = (d && d.件) || [];
      TRASH.读过了 = true;
      TRASH_N = TRASH.件.length;
      TRASH.读中 = false;
      if (画 !== false) 画回收站();
      /* 卡头上那个数字也要跟上 */
      try { if (typeof renderTree === 'function') renderTree() } catch (e) {}
    })
    .catch(function () { TRASH.读中 = false; });
}

function 开回收站() {
  关其他面板('trashpanel')
  var el = document.getElementById('trashpanel')
  if (el) el.className = 'params'
  读回收站();
}

function 关回收站() {
  var el = document.getElementById('trashpanel')
  if (el) el.className = 'params hidden'
}

function 画回收站() {
  var el = document.getElementById('trashpanel')
  if (!el) return;
  var h = '';
  h += '<div class="phead"><h2>回收站</h2>' +
    '<span class="phead-sub">删掉的条目在这儿 —— 随时能捞回去</span>' +
    /* ============================================================
       **清空要放在最上面。**
       ------------------------------------------------------------
       用户：「回收站的一键清空要放在上面。」

       原来它在**列表底下**（.tr-foot）—— 回收站里堆了几十条，
       想清空得先滚到底。而「清空」恰恰是条数多的时候才要用的。
       越是要用它的时候，越找不到它。

       现在和「关掉」并排在最上面那行。**空的时候不显示** ——
       没东西可清的时候摆一个红按钮，只会让人以为点错了。
       ============================================================ */
    (TRASH.件.length
      ? '<button class="danger-btn" id="trash-empty" style="margin-left:auto"' +
        ' title="把回收站里这 ' + TRASH.件.length + ' 件全删掉 —— 删了就真找不回来了">' +
        '清空回收站（' + TRASH.件.length + '）</button>'
      : '<span style="margin-left:auto"></span>') +
    '<button class="run-btn ghost" id="trash-close">关掉</button></div>';

  h += '<div class="pcard">';
  h += '<div class="pcard-title">这里的条目' +
    '<span class="pcard-sub">删掉的时候只是挪了个地方，正文一个字没动 —— 捞回来和原来一模一样</span></div>';

  if (!TRASH.读过了) {
    h += '<div class="pnote">正在读…</div>';
  } else if (!TRASH.件.length) {
    h += '<div class="pnote">空的。删掉的条目会出现在这里。</div>';
  } else {
    h += '<div class="tr-list">';
    TRASH.件.forEach(function (x) {
      var 时 = '';
      if (x.删于) { try { 时 = new Date(x.删于).toLocaleString('zh-CN').slice(5, 17) } catch (e) {} }
      h += '<div class="tr-row">';
      h += '<div class="tr-main">';
      h += '<b>' + esc(x.标题 || '(没写标题)') + '</b>';
      h += '<span class="tr-meta">' + esc(x.short || '?') +
        (x.board ? '　·　' + esc(x.board) + '/' + esc(x.sub || '') : '') +
        (时 ? '　·　' + esc(时) + ' 删的' : '') +
        '　·　' + Math.round((x.字节 || 0) / 1024 * 10) / 10 + ' KB</span>';
      h += '</div>';
      h += '<div class="tr-act">' +
        '<button class="run-btn" data-tr-back="' + esc(x.文件) + '">捞回来</button>' +
        '<button class="mini" data-tr-del="' + esc(x.文件) + '" title="彻底删掉 —— 这个删了就真找不回来了">彻底删掉</button>' +
        '</div>';
      h += '</div>';
    });
    h += '</div>';
  }
  h += '</div>';
  el.innerHTML = h;
}

function 回收站动作(动作, 文件, 确认话) {
  if (确认话 && !window.confirm(确认话)) return;
  fetch('/api/trash', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 动作: 动作, 文件: 文件 || '' })
  }).then(function (r) { return r.json() }).then(function (d) {
    if (!d.ok) { window.alert('没成：' + (d.error || '不知道为啥')); return }
    if (动作 === '还原') {
      if (typeof 说一句 === 'function') 说一句('捞回来了：' + (d.还原了 || ''))
      /* **要重新拉一遍卡** —— 不然左栏里没有刚捞回来那条 */
      if (typeof STORE !== 'undefined' && STORE.boot) {
        STORE.boot().then(function () { if (typeof render === 'function') render() })
      }
    }
    TRASH.件 = d.件 || []
    TRASH_N = TRASH.件.length
    画回收站();
    try { if (typeof renderTree === 'function') renderTree() } catch (e) {}
  }).catch(function (e) { window.alert('没成：' + e.message) });
}

document.addEventListener('click', function (ev) {
  /* **点到页签（换页）就把面板关掉。**
     不关的话它会一直盖着新页面 —— 面板是覆盖式的，
     不是一页，作者会以为点不动了。
     （这个监听注册在 app.js 之前，所以它先跑，再切页。） */
  if (ev.target.closest && ev.target.closest('[data-mode]')) { 关回收站(); return }
  var t = ev.target;
  if (!t || !t.closest) return;
  if (t.closest('#ch-trash')) { 开回收站(); return }
  if (t.closest('#trash-close')) { 关回收站(); return }
  var 回 = t.closest('[data-tr-back]')
  if (回) { 回收站动作('还原', 回.getAttribute('data-tr-back')); return }
  var 删 = t.closest('[data-tr-del]')
  if (删) {
    回收站动作('删掉', 删.getAttribute('data-tr-del'),
      '彻底删掉这一条？\n\n这个删了就真找不回来了（它已经在回收站里了）。');
    return;
  }
  if (t.closest('#trash-empty')) {
    回收站动作('清空', '', '清空回收站？\n\n里面这些东西就真没了。');
    return;
  }
});
