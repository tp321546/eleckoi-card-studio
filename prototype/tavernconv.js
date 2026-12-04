/* ============================================================
   tavernconv.js · 酒馆正则一键转 ElecKoi
   ------------------------------------------------------------
   酒馆那张「正则」面板上有个导出按钮，导出来是一串脚本、不带卡。
   这一块就是给那种文件用的：转、看对照表、导进来。

   **转换逻辑不在这儿。** 它在服务端的 `酒馆正则转规则()` 里 ——
   和「导入酒馆卡」那条路**共用同一份**。
   在这儿再写一遍的话，两边迟早会长歪（一个修了另一个没修）。

   所以这里只干三件事：把 JSON 送过去、把对照表画出来、点「导入」再送一次。
   ============================================================ */

/* ============================================================
   **`粘贴` 必须自己存着。**
   ------------------------------------------------------------
   每次转换/导入之后都会 renderRegex() 整页重画 —— 那个 textarea
   是**新造出来的**，里面的字就没了。
   于是「转一下看看 → 点全部导入」会报「粘贴框空了」：
   明明刚粘过。（实测踩到的。）

   所以内容存在这儿，作 textarea 的默认值；打字时同步回来。
   ============================================================ */
var TCONV = { 转出来: [], 没进来: [], 共: 0, 忙: false, 说: '', 粘贴: '' };

/* ------------------------------------------------------------
   送过去
   ------------------------------------------------------------ */
function tconv转(json, commit) {
  TCONV.忙 = true;
  TCONV.说 = commit ? '正在导进来…' : '正在转…';
  renderRegex();
  return fetch('/api/tavern-regex', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ json: json, commit: !!commit })
  })
    .then(function (r) { return r.json() })
    .then(function (d) {
      TCONV.忙 = false;
      if (!d || !d.ok) {
        TCONV.转出来 = []; TCONV.没进来 = []; TCONV.共 = 0;
        TCONV.说 = String((d && d.error) || '转换失败了');
        renderRegex();
        return null;
      }
      if (commit) {
        /* 导完了 —— 把新的正则读回来，界面才是真的 */
        TCONV.说 = '导进来 ' + d.加进来 + ' 条' +
          (d.跳过重复 ? '，跳过 ' + d.跳过重复 + ' 条重复的' : '') +
          '（现在共 ' + d.现在共 + ' 条）';
        TCONV.转出来 = []; TCONV.没进来 = d.没进来 || []; TCONV.共 = 0;
        if (typeof STORE !== 'undefined' && STORE.loadRegex) {
          return STORE.loadRegex().then(function () { renderRegex() });
        }
        renderRegex();
        return d;
      }
      TCONV.转出来 = d.转出来 || [];
      TCONV.没进来 = d.没进来 || [];
      TCONV.共 = d.共 || 0;
      TCONV.说 = '';
      renderRegex();
      return d;
    })
    .catch(function (e) {
      TCONV.忙 = false;
      TCONV.说 = '出错：' + String((e && e.message) || e);
      renderRegex();
      return null;
    });
}

/* ------------------------------------------------------------
   画
   ------------------------------------------------------------ */
/* 酒馆 placement 的号 → 人话。转出来的 targets 反着推也一样。 */
function tconv管什么(t) {
  var m = {
    UserInput: '玩家输入', AiOutput: 'AI 说的话',
    SettingContent: '设定正文', Reasoning: '思考过程', SlashCommand: '斜杠命令'
  };
  return (t || []).map(function (x) { return m[x] || x }).join(' ＋ ') || '（没指定）';
}

/* 给 regex.js 用的名字（那边中文命名，保持一致）。 */
function 酒馆转换面板() { return tconv面板(); }
function tconv面板() {
  var h = '<details class="tconv"' + (TCONV.转出来.length || TCONV.没进来.length || TCONV.说 ? ' open' : '') + '>';
  h += '<summary>从酒馆导入正则 <em>一键转成 ElecKoi 格式</em></summary>';
  h += '<div class="tconv-body">';

  h += '<p class="tconv-note">' +
    '酒馆那张「正则」面板上有个<b>导出</b>按钮，导出来是一串脚本（一个 JSON）。' +
    '选进来，转一下，看看对照表，对就导。<br>' +
    '整个酒馆卡也能直接丢进来 —— 只要它带正则。' +
    '<b>现有规则一条都不会被动</b>，新的追加在后面。' +
    '</p>';

  h += '<div class="tconv-in">';
  h += '<button class="run-btn" data-tconv-pick="1"' + (TCONV.忙 ? ' disabled' : '') + '>选一个文件…</button>';
  h += '<span class="tconv-or">或者</span>';
  h += '<textarea class="tconv-ta" data-tconv-paste="1" rows="3" spellcheck="false" placeholder="把 JSON 粘在这儿">' + esc(TCONV.粘贴) + '</textarea>';
  h += '<button class="run-btn" data-tconv-go="1"' + (TCONV.忙 ? ' disabled' : '') + '>转一下看看</button>';
  h += '</div>';

  if (TCONV.说) h += '<div class="tconv-say">' + esc(TCONV.说) + '</div>';

  if (TCONV.转出来.length) {
    h += '<div class="tconv-res">';
    h += '<div class="tconv-res-h"><b>转出来 ' + TCONV.转出来.length + ' 条</b>' +
      (TCONV.共 ? '<span class="tconv-res-sub">（原文件里共 ' + TCONV.共 + ' 条）</span>' : '') +
      '<button class="run-btn" data-tconv-commit="1"' + (TCONV.忙 ? ' disabled' : '') + '>全部导入</button></div>';
    h += '<table class="tconv-tb"><thead><tr>' +
      '<th>名字</th><th>管哪些文本</th><th>开关</th><th>一起带过来的</th>' +
      '</tr></thead><tbody>';
    TCONV.转出来.forEach(function (x) {
      var 别的 = [];
      if ((x.trimStrings || []).length) 别的.push('先剪掉 ' + x.trimStrings.length + ' 个词');
      if (x.minDepth !== null && x.minDepth !== undefined) 别的.push('只看最近 ' + x.minDepth + ' 条起');
      if (x.maxDepth !== null && x.maxDepth !== undefined) 别的.push('最多 ' + x.maxDepth + ' 条');
      if (x.substituteRegex === 1) 别的.push('替换 $$');
      if (x.substituteRegex === 2) 别的.push('替换 {{match}}');
      if (x.enabled === false) 别的.push('原来是关着的');
      h += '<tr>' +
        '<td>' + esc(x.name) + '</td>' +
        '<td>' + esc(tconv管什么(x.targets)) + '</td>' +
        '<td>' + (x.displayOnly ? '只在显示时改' : '显示和提示词都改') + '</td>' +
        '<td class="tconv-mut">' + (别的.length ? esc(别的.join('；')) : '—') + '</td>' +
        '</tr>';
    });
    h += '</tbody></table>';
    h += '</div>';
  }

  if (TCONV.没进来.length) {
    h += '<div class="tconv-skip"><b>这 ' + TCONV.没进来.length + ' 条没进来：</b>';
    h += '<ul>';
    TCONV.没进来.forEach(function (x) {
      h += '<li>' + esc(x.名) + '　<span class="tconv-mut">' + esc(x.为什么) + '</span></li>';
    });
    h += '</ul><span class="tconv-mut">（多半是「查找」那一栏是空的 —— 空正则导进来只会多一条啥也不干的规则。）</span></div>';
  }

  h += '</div></details>';
  return h;
}

/* ------------------------------------------------------------
   事件
   ------------------------------------------------------------
   走 document 一级委托 —— 整页每改一下就重画，绑在内层会全丢。
   （正则页就是这么干的，照它的规矩来。）
   ------------------------------------------------------------ */
if (typeof document !== 'undefined' && !window.__tconvBound) {
  window.__tconvBound = true;

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;

    /* 选文件 */
    var pick = t.closest('[data-tconv-pick]');
    if (pick) {
      var f = document.getElementById('tconv-file');
      if (f) f.click();
      return;
    }

    /* 转一下（不落盘） */
    var go = t.closest('[data-tconv-go]');
    if (go) {
      var 框 = document.querySelector('[data-tconv-paste]');
      /* 框在就用框里的（作者可能刚改过），不在就用存着的。 */
      var 文 = String((框 ? 框.value : TCONV.粘贴) || '').trim();
      if (!文) {
        TCONV.说 = '还没给东西呢 —— 先选个文件，或者把 JSON 粘到那个框里。';
        TCONV.转出来 = []; TCONV.没进来 = [];
        renderRegex();
        return;
      }
      var 解 = null;
      try { 解 = JSON.parse(文) }
      catch (e) {
        TCONV.说 = '这段 JSON 读不了：' + String((e && e.message) || e).slice(0, 120);
        TCONV.转出来 = []; TCONV.没进来 = [];
        renderRegex();
        return;
      }
      tconv转(解, false);
      return;
    }

    /* 真导进来 */
    var cm = t.closest('[data-tconv-commit]');
    if (cm) {
      if (!TCONV.转出来.length) return;
      if (!confirm('把这 ' + TCONV.转出来.length + ' 条加进这张卡？\n\n' +
        '现有规则一条都不会被动，新的追加在后面。\n' +
        '同名同查找的会自动跳过（同一个文件导两次不会变成两份）。')) return;
      var 框2 = document.querySelector('[data-tconv-paste]');
      var 文2 = String((框2 ? 框2.value : TCONV.粘贴) || '').trim();
      if (!文2) { TCONV.说 = '粘贴框空了 —— 重新贴一次再导。'; renderRegex(); return; }
      var 解2 = null;
      try { 解2 = JSON.parse(文2) }
      catch (e) { TCONV.说 = '这段 JSON 读不了'; renderRegex(); return; }
      tconv转(解2, true);
      return;
    }
  });

  /* 选完文件读进粘贴框 —— 让作者看得见自己给了什么 */
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t || t.id !== 'tconv-file') return;
    var f = t.files && t.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      TCONV.粘贴 = String(rd.result || '').slice(0, 4000000);
      var 框 = document.querySelector('[data-tconv-paste]');
      if (框) 框.value = TCONV.粘贴;
      TCONV.说 = '读进来了：' + f.name + '（' + Math.round(f.size / 1024) + ' KB）—— 点「转一下看看」';
      TCONV.转出来 = []; TCONV.没进来 = [];
      renderRegex();
    };
    rd.onerror = function () { TCONV.说 = '这个文件读不了'; renderRegex(); };
    rd.readAsText(f, 'utf-8');
    /* 清掉，好让同一个文件能再选一次 */
    try { t.value = '' } catch (e) {}
  });

  /* 打字时把内容存回来 —— 整页重画之后才不会丢。 */
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t && t.getAttribute && t.getAttribute('data-tconv-paste') !== null) TCONV.粘贴 = String(t.value || '');
  });

}
