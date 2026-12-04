/* ============================================================
   vars-ai.js · 「让 AI 辅助识别」 + 重名汇总
   ------------------------------------------------------------
   用户：「哪些重复的特性，可以给作者提示。」
        「能否有办法再加一个 ai 按钮，让 ai 判断哪些特性该怎么改名，
          然后改好吗？ai 可以利用 ele 自带的 dsh。」

   两件事：
     · **重名**是硬伤 —— 变量名就是卡里的键，导出时同名的只留一个。
       原来每个变量卡里各自提示一句，但那要往外滚才看得见。
       这里在页顶汇总一遍，一眼看到全部。
     · **改名**交给 AI 判断（走 /api/ai/rename-vars）。
       名字是从卡里读出来的，所以会有带编号的、带说明的、对不上的。

   **改名是危险操作。** 变量名进 schema、进 initial_state、
   还被 EJS 控制器的 getvar("名字") 引用着 ——
   所以这里：
     ① 只对**作者勾了的**动手
     ② 改之前先把引用它的条目列出来（用变量引用索引）
     ③ 顺带把变量自己的 updateRule 里的老名字换掉
     ④ 条目正文要不要一起改，**单独一个勾**，默认不勾
     ⑤ 改完能撤销（走 STORE 那套？不 —— 变量表没有撤销栈，
        所以这里**改之前整份存一份**，给一个「改回去」）
   ============================================================ */

/* ============================================================
   **「AI 正在干活」这个提示，三处都用它。**
   ------------------------------------------------------------
   用户：「给个 ai 正在识别的提示，让作者不会以为卡了。」

   光写一句「正在读……」不够 —— 它和「卡死了」在屏幕上长得一样。
   所以这里**会走秒**：每一秒把「已等 N 秒」改一次，
   作者看得见数字在动，就知道还在干活。

   **定时器一定要清。** 不清的话它会在后台一直跑，
   而且换页之后那个元素没了，每秒白转一次。
   ============================================================ */
var AI忙 = { 计时器: null, 开始: 0 };

function AI忙清计时() {
  if (AI忙.计时器) { clearInterval(AI忙.计时器); AI忙.计时器 = null }
}

function AI忙面板(标题, 说明) {
  /* **不在这里开计时器** —— 面板是 render 出来的，
     每次重画都会调这个函数。计时器该在「开始问」那里开一次。 */
  /* **重画时不能把秒数打回 0。**
     面板是 render 出来的，而一键制卡每 2 秒轮询一次就重画一次 ——
     写死「已等 0 秒」的话，作者看到的就是「一直 0 秒」（2026-10-17 用户报的）。
     计时器开着的时候，按真实的开始时间算给当前值。 */
  var 已等 = AI忙.计时器 ? Math.round((Date.now() - AI忙.开始) / 1000) : 0;
  return '<div class="ai-busy">' +
    '<span class="ai-spin"></span>' +
    '<b>' + esc(标题) + '</b>' +
    '<em id="ai-busy-secs">已等 ' + 已等 + ' 秒</em>' +
    '<span class="ai-busy-hint">' + esc(说明) + '</span>' +
    '</div>';
}

/* 开始问的时候调它。**先清再开** —— 连点两次不会留下两个计时器。 */
function AI忙开() {
  AI忙清计时();
  AI忙.开始 = Date.now();
  AI忙.计时器 = setInterval(function () {
    var el = document.getElementById('ai-busy-secs');
    if (!el) { AI忙清计时(); return }   /* 元素没了就自己停 */
    el.textContent = '已等 ' + Math.round((Date.now() - AI忙.开始) / 1000) + ' 秒';
  }, 1000);
}

var VAIRENAME = {
  在问: false,      /* 正在问 AI */
  建议: null,       /* 拿回来的建议 */
  勾: {},           /* id → 勾没勾 */
  错: '',
  信息: '',         /* 「看了 N 个，建议改 M 个」这种 */
  改引用: false,    /* 顺带改条目正文里的 getvar("老名") */
  改之前: null      /* 整份 variables 的快照，用来「改回去」 */
};

/* ---------- 重名 ---------- */

/* ============================================================
   **两种「重名」，得分开说。**
   ------------------------------------------------------------
   用户：「哪些重复的特性，可以给作者提示。」

   查的时候发现这俩完全不是一回事：

     **同组重名** —— 真硬伤。变量名就是树里那个键，
                   导出时同名的只留一个，另一个的值和说明全丢。

     **跨组同名** —— **没事**，而且很正常。
                   `队伍1/名字` 和 `队伍2/名字` 在树里是两个位置，
                   各存各的。实测：队伍1.等级=95、队伍2.等级=94，
                   schema 里「名字」出现 7 次，各归各的。

   以前界面上把跨组同名也标成「导出时只会留下一个」—— 那是错的，
   会让人白改一通（宝可梦那张卡认出来的 120 个里，22 组都被误报）。
   ============================================================ */

/* 同一个组下面同名的 —— 真硬伤 */
function 同组重名() {
  var 表 = {};
  (VARS.variables || []).forEach(function (v) {
    if (v.enabled === false) return;
    var t = String(v.title || '').trim();
    if (!t) return;
    var k = (v.objectId || '') + '\u0000' + t;
    if (!表[k]) 表[k] = [];
    表[k].push(v);
  });
  return Object.keys(表).filter(function (k) { return 表[k].length > 1 })
    .map(function (k) { return { 名: 表[k][0].title, 们: 表[k] } });
}

/* 不同组下同名的 —— 不是毛病，但值得说一声（作者可能想合并） */
function 跨组同名() {
  var 表 = {};
  (VARS.variables || []).forEach(function (v) {
    if (v.enabled === false) return;
    var t = String(v.title || '').trim();
    if (!t) return;
    if (!表[t]) 表[t] = [];
    if (表[t].indexOf(v.objectId || '') < 0) 表[t].push(v.objectId || '');
  });
  return Object.keys(表).filter(function (k) { return 表[k].length > 1 })
    .sort().map(function (k) { return { 名: k, 组数: 表[k].length }; });
}
function 重名汇总() {
  var 硬 = 同组重名();
  var 软 = 跨组同名();
  if (!硬.length && !软.length) return '';
  var h = '';

  /* ---- 硬伤：同一个组下面撞了 ---- */
  if (硬.length) {
    var 多出 = 0;
    硬.forEach(function (g) { 多出 += g.们.length - 1 });
    h += '<div class="vsec vdup"><div class="vsec-h">重名 —— 这个得先处理掉' +
      '<span>' + 硬.length + ' 个名字撞了，会多丢 ' + 多出 + ' 个变量</span></div>';
    h += '<div class="vdup-why">同一个组下面同名的，**导出时只会留下一个** —— ' +
      '名字就是树里那个键，另一个的初始值和说明都会丢。</div>';
    h += '<div class="vdup-list">';
    硬.forEach(function (g) {
      var o = (VARS.objects || []).filter(function (x) { return x.id === (g.们[0].objectId || '') })[0];
      h += '<div class="vdup-row"><b>' + esc(g.名) + '</b><em>' + g.们.length + ' 个</em><span>' +
        '<i>' + esc(o ? o.name : '（最外层）') + '</i></span></div>';
    });
    h += '</div>';
    h += '<div class="pnote" style="margin-top:8px">点下面「让 AI 辅助识别」—— 它会把重名的也一起改掉。</div>';
    h += '</div>';
  }

  /* ---- 软提醒：不同组下同名，**不是毛病** ---- */
  if (软.length) {
    h += '<div class="vsec vdupsoft"><div class="vsec-h">名字在不同组下重复了（这个没事）' +
      '<span>' + 软.length + ' 个名字出现在两个以上的组里</span></div>';
    h += '<div class="vdup-why ok">这些**不用改**。变量名进的是树，' +
      '`队伍1/名字` 和 `队伍2/名字` 是两个位置，各存各的（实测导出后 ' +
      '队伍1.等级=95、队伍2.等级=94 都对）。' +
      '<br>列出来只是让你知道 —— 想合并成一个组的话可以自己调。</div>';
    h += '<div class="vdup-list">';
    软.slice(0, 20).forEach(function (g) {
      h += '<div class="vdup-row soft"><b>' + esc(g.名) + '</b><em>' + g.组数 + ' 个组</em></div>';
    });
    if (软.length > 20) h += '<div class="vdup-row soft"><b>…还有 ' + (软.length - 20) + ' 个</b></div>';
    h += '</div>';
    h += '</div>';
  }
  return h;
}

/* ---------- 让 AI 辅助识别 ---------- */

function AI改名开始() {
  if (VAIRENAME.在问) return;
  if (!(VARS.variables || []).length) { window.alert('这张卡还没有变量 —— 先「认一遍看看」'); return }
  VAIRENAME.在问 = true;
  AI忙开();
  VAIRENAME.错 = '';
  VAIRENAME.信息 = '';
  render();
  /* **把变量表一起发过去。** 服务端就不必读盘 ——
     省掉「刚改完还没落盘」那个竞态，也保证 AI 看的就是眼前这份。 */
  fetch('/api/ai/rename-vars', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ vars: { objects: VARS.objects || [], variables: VARS.variables || [] } })
  })
    .then(function (r) { return r.json() })
    .then(function (d) {
      VAIRENAME.在问 = false;
      AI忙清计时();
      if (!d.ok) { VAIRENAME.错 = AI失败说明(d.错详情 || d, '不知道为啥'); render(); return }
      VAIRENAME.建议 = d.建议 || [];
      VAIRENAME.勾 = {};
      /* **默认全勾。** 它列出来的都是它认为该改的 ——
         但要一条条看过再点应用，所以还是给人一票否决的机会。 */
      VAIRENAME.建议.forEach(function (s) { VAIRENAME.勾[s.id] = true });
      var 句 = '看了 ' + (d.看了 || 0) + ' 个变量，建议改 ' + VAIRENAME.建议.length + ' 个';
      if (d.重名 && d.重名.length) 句 += '（其中 ' + d.重名.length + ' 组是重名）';
      if (d.花了秒) 句 += '　' + d.花了秒 + ' 秒' + (d.用量 ? '　' + d.用量 + ' token' : '');
      if (d.少了) 句 = d.少了;
      if (d.丢了 && d.丢了.length) 句 += '　（有 ' + d.丢了.length + ' 条它回的名字对不上变量，丢掉了）';
      VAIRENAME.信息 = 句;
      render();
    })
    .catch(function (e) { VAIRENAME.在问 = false; AI忙清计时(); VAIRENAME.错 = AI失败说明(e, '问不动'); render() });
}

function AI改名关掉() {
  VAIRENAME.建议 = null;
  VAIRENAME.勾 = {};
  VAIRENAME.错 = '';
  VAIRENAME.信息 = '';
  render();
}

/* 改名之前，先看看谁引用了它 —— 用前面那个引用索引 */
function AI改名被引用(名) {
  if (typeof 变量被哪些条目用 !== 'function') return [];
  try { return 变量被哪些条目用(名) || [] } catch (e) { return [] }
}

function AI改名应用() {
  var 要 = (VAIRENAME.建议 || []).filter(function (s) { return VAIRENAME.勾[s.id] });
  if (!要.length) { window.alert('一条都没勾'); return }

  /* **先存一份快照。** 变量表没有撤销栈 —— 改错了得能回去。 */
  /* **快照要能扛住刷新。**
     改名是**立刻写盘**的（vSaveVars）—— 页面一刷新，
     存在内存里的快照就没了，而磁盘上的已经改了，回不去。
     所以塞 localStorage（按工程分，换工程不会串）。 */
  VAIRENAME.改之前 = JSON.stringify({ v: VARS.variables, o: VARS.objects, s: VARS.schemaCode || '' });
  try {
    localStorage.setItem(改名快照键(), VAIRENAME.改之前);
  } catch (e) {}   /* 隐私模式之类的塞不进去就算了，内存那份还在 */

  var 改成 = 0, 撞了 = [], 引用条 = 0;
  var 老名表 = {};
  要.forEach(function (s) {
    var v = (VARS.variables || []).filter(function (x) { return x.id === s.id })[0];
    if (!v) return;
    var 新 = String(s.新名 || '').trim();
    if (!新 || 新 === v.title) return;
    /* ============================================================
       **改完不许和**同一个组里**别的变量撞。**
       ------------------------------------------------------------
       原来这里按全卡比 —— 于是 `盒子4/宝可梦1_属性2` 想改成
       `属性2` 会被 `队伍1/属性2` 挡住，白挡。
       （实测：27 条建议只改了 3 条，剩下 24 条全被这个误判拦了。）

       名字在不同组下可以一样 —— 那是树里两个位置。
       只有**同一个对象下**撞了才算真撞。
       ============================================================ */
    var 撞 = (VARS.variables || []).filter(function (x) {
      return x !== v && x.enabled !== false
        && (x.objectId || '') === (v.objectId || '')
        && String(x.title || '').trim() === 新;
    })[0];
    if (撞) { 撞了.push((s.组 ? s.组 + '/' : '') + s.现在 + ' → ' + 新); return }
    /* **老名字要记下来。** 后面 updateRule 和 writers 里的老名字靠它换。
       （这里原来漏了这句 —— 于是 `老` 成了隐式全局的 undefined，
         老名字一换一个准地记成 "undefined"。） */
    var 老 = String(v.title || '');
    v.title = 新;
    /* 它自己的更新规则里写着老名字的话，一起换掉 */
    if (v.updateRule && v.updateRule.indexOf(老) >= 0) {
      v.updateRule = v.updateRule.split(老).join(新);
    }
    /* 有 writers / gates / conds 的也把说明里的老名字换掉 */
    ['writers', 'gates', 'conds'].forEach(function (k) {
      (v[k] || []).forEach(function (w) {
        ['when', 'why'].forEach(function (f) {
          if (w[f] && String(w[f]).indexOf(老) >= 0) w[f] = String(w[f]).split(老).join(新);
        });
      });
    });
    老名表[老] = 新;
    改成 += 1;
  });

  /* **条目正文里的引用** —— 单独一个勾，默认不勾。
     那是改作者的正文，动之前得他点头。 */
  if (VAIRENAME.改引用 && Object.keys(老名表).length) {
    var 改过 = 0;
    Object.keys(老名表).forEach(function (老) {
      AI改名被引用(老).forEach(function (e) {
        var 新文 = String(e.body || '');
        var 变过 = false;
        /* 只换「带引号的老名字」—— 那是 getvar("名字") 的写法 */
        ['"' + 老 + '"', "'" + 老 + "'"].forEach(function (q) {
          var nq = q.charAt(0) + 老名表[老] + q.charAt(0);
          if (新文.indexOf(q) >= 0) { 新文 = 新文.split(q).join(nq); 变过 = true }
        });
        if (!变过) return;
        e.body = 新文;
        if (typeof STORE !== 'undefined' && STORE.touch) STORE.touch(e.short, { body: 新文 });
        改过 += 1;
      });
    });
    引用条 = 改过;
    if (typeof 清引用索引 === 'function') 清引用索引();
  }

  if (typeof vSaveVars === 'function') vSaveVars();
  VAIRENAME.建议 = null;
  VAIRENAME.勾 = {};
  render();
  var 话 = '改了 ' + 改成 + ' 个变量的名字';
  if (引用条) 话 += '，顺带改了 ' + 引用条 + ' 条条目的正文';
  if (撞了.length) 话 += '（' + 撞了.length + ' 条没改 —— 改完会和别的变量撞名：' + 撞了.slice(0, 3).join('、') + '）';
  if (typeof 说一句 === 'function') 说一句(话);
}

/* 快照存在哪 —— 按工程分，换张卡不会拿错。 */
function 改名快照键() {
  var p = (typeof STORE !== 'undefined' && STORE.project) ? STORE.project : (typeof PROJ !== 'undefined' && PROJ.现在 ? PROJ.现在 : '未知');
  return 'vai-undo::' + p;
}

/* 页面刚起来时把上次那份捞回来 —— 有的话「改回去」按钮就直接出现。 */
function AI改名捡回快照() {
  try {
    var s = localStorage.getItem(改名快照键());
    if (s) VAIRENAME.改之前 = s;
  } catch (e) {}
}

function AI改名改回去() {
  if (!VAIRENAME.改之前) return;
  try {
    var 快 = JSON.parse(VAIRENAME.改之前);
    VARS.variables = 快.v;
    VARS.objects = 快.o;
    VARS.schemaCode = 快.s;
    if (typeof vSaveVars === 'function') vSaveVars();
    if (typeof 清引用索引 === 'function') 清引用索引();
    VAIRENAME.改之前 = null;
    try { localStorage.removeItem(改名快照键()) } catch (e) {}
    render();
    if (typeof 说一句 === 'function') 说一句('改回去了 —— 变量表回到改名之前的样子');
  } catch (e) { window.alert('回不去：' + e.message) }
}

function AI改名面板() {
  var h = '';
  h += '<div class="vsec vai"><div class="vsec-h">让 AI 辅助识别变量' +
    '<span>名字该不该改、怎么改 —— 走 ElecKoi 自己那套 DSH，不用另配 key</span></div>';

  if (VAIRENAME.在问) {
    h += AI忙面板('AI 正在识别……', '在读你这张卡的变量表。上百个变量要几十秒 —— 别关页面。');
    h += '</div>'; return h;
  }
  if (VAIRENAME.错) {
    h += '<div class="vdet-err">' + esc(VAIRENAME.错) + '</div>' +
      '<button class="run-btn ghost" data-vai-close="1">关掉</button></div>';
    return h;
  }

  if (!VAIRENAME.建议) {
    h += '<div class="vdet-head">' +
      '<button class="run-btn" data-vai-go="1">让 AI 辅助识别</button>' +
      (VAIRENAME.改之前 ? '<button class="run-btn ghost" data-vai-undo="1" title="把变量表退回改名之前的样子">改回去</button>' : '') +
      '<span class="pnote" style="margin:0">只看不改 —— 它列出来的名字你还能一条条勾。</span>' +
      '</div>';
    h += '<div class="pnote" style="margin-top:8px">它会盯这几种：' +
      '<b>重名</b>（导出只会留一个，值会丢）、名字里带<b>编号</b>、' +
      '名字里混着<b>作者的说明</b>、前后有空格或全角括号、' +
      '以及名字和它的值<b>对不上</b>的。' +
      '<br>没问题就说没问题，不会硬改。</div>';
    h += '</div>';
    return h;
  }

  /* ---- 有建议了 ---- */
  var 勾了几 = (VAIRENAME.建议 || []).filter(function (s) { return VAIRENAME.勾[s.id] }).length;
  h += '<div class="vdet-head">' +
    '<span class="vdet-n">' + esc(VAIRENAME.信息 || '') + '</span>' +
    '<span style="margin-left:auto"></span>' +
    '<button class="run-btn" data-vai-apply="1"' + (勾了几 ? '' : ' disabled') + '>' +
    (勾了几 ? '改这 ' + 勾了几 + ' 个' : '一条都没勾') + '</button>' +
    '<button class="run-btn ghost" data-vai-none="1">一条都不要</button>' +
    '<button class="run-btn ghost" data-vai-close="1">关掉</button>' +
    '</div>';

  if (!VAIRENAME.建议.length) {
    h += '<div class="pnote">它看完说名字都没问题 —— 不用改。</div></div>';
    return h;
  }

  /* 被引用的条目先说清楚 —— 改名会牵动它们 */
  var 牵动 = {};
  VAIRENAME.建议.forEach(function (s) {
    if (!VAIRENAME.勾[s.id]) return;
    var 们 = AI改名被引用(s.现在);
    if (们.length) 牵动[s.现在] = 们;
  });
  var 牵动数 = Object.keys(牵动).reduce(function (n, k) { return n + 牵动[k].length }, 0);
  if (牵动数) {
    h += '<div class="vdet-warn">有 ' + Object.keys(牵动).length + ' 个变量被条目的正文引用着（一共 ' + 牵动数 + ' 处）。' +
      '<br>那些正文里写着 <code>getvar("老名字")</code> —— 名字一改，它们就读不到了。' +
      '<br><label style="display:block;margin-top:6px"><input type="checkbox" data-vai-ref="1"' +
      (VAIRENAME.改引用 ? ' checked' : '') + '> 顺带把那些条目正文里的老名字也换成新的</label>' +
      '<span style="opacity:.8">不勾也行 —— 改完你自己去那几条里改。</span>' +
      '<div style="margin-top:6px;opacity:.8">' +
      Object.keys(牵动).slice(0, 6).map(function (k) {
        return esc(k) + ' → ' + 牵动[k].slice(0, 3).map(function (e) { return esc(e.short + ' ' + e.title) }).join('、');
      }).join('<br>') + (Object.keys(牵动).length > 6 ? '<br>…' : '') + '</div></div>';
  }

  h += '<div class="vdet-list">';
  VAIRENAME.建议.forEach(function (s) {
    var 勾 = !!VAIRENAME.勾[s.id];
    h += '<label class="vai-row">';
    h += '<input type="checkbox" data-vai-pick="' + esc(s.id) + '"' + (勾 ? ' checked' : '') + '>';
    h += '<span class="vai-old">' + esc(s.现在) + '</span>';
    h += '<span class="vai-arrow">→</span>';
    h += '<b class="vai-new">' + esc(s.新名) + '</b>';
    if (s.组) h += '<span class="vdet-src">' + esc(s.组) + '</span>';
    h += '<span class="vai-why">' + esc(s.为什么 || '') + '</span>';
    h += '</label>';
  });
  h += '</div>';
  h += '<div class="pnote" style="margin-top:8px">' +
    '改的是<b>变量名</b>（它会进 schema 和初始值，是卡里的键）。' +
    '<br>改完顶部会多一个<b>「改回去」</b>，一键退回。</div>';
  h += '</div>';
  return h;
}
