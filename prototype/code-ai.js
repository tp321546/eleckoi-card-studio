/* ============================================================
   code-ai.js · 「让 AI 看看该加哪些动态条目」
   ------------------------------------------------------------
   用户：「动态条目界面，是否也可以搞个一键 ai 辅助生成，
          能否让 ai 生成自动的剧情触发器，关联等，
          就根据文本或者卡本身内容。」

   走的路子和认变量、一键制卡一样：
     ① 只生成，不落盘 —— 列出来给你看
     ② 一条条能勾
     ③ 你点了「建这 N 条」才真的建

   **建出来的条目一定是对的档位。**
   concept/code + flags ondemand —— 这是 ElecKoi 的硬规矩：
     EJS 写成 keyword 的话，导出时关键词被清空，代码永远不跑；
     写成 always 的话那条路根本不渲染，会把模板原文塞给 AI。
   只有 ondemand 这一档真的会跑。
   服务端已经把不合规的建议筛掉了，这里再兜一道。
   ============================================================ */

var CODEAI = {
  在问: false,
  建议: null,
  勾: {},
  错: '',
  信息: '',
  不要做: '',
  读不到: [],
  忙: false,
  /* ============================================================
     **这是个一轮一轮做的活。**
     ------------------------------------------------------------
     用户：「让 ai 判断这个需要多按几次，每一次都能出一些有必要且新的 ejs」

     两件事得记住：
       轮数       —— 告诉 AI 这是第几轮（它会据此前情越挖越深）
       见过的标题 —— 前面列过、作者没要的，别再端上来
     ============================================================ */
  轮数: 0,
  见过: [],
  还能再挖: null
};

/* ============================================================
   **把服务端给回来的候选规整一遍。**
   ------------------------------------------------------------
   服务端已经筛过一轮（编译不过 / 读了不存在的变量 / getwi 读不到的设定 / 上限），
   但它不认「标题长什么样」—— 模型很爱回「1. 好感提示」「（2）心情变化」，
   编号会跟着标题一起进卡。那条一旦进卡，按标题找的地方（getwi、
   重名判定）就永远对不上，界面上也难看。

   另外两件事也在这里兜：
     · 标题或正文是空的 → 建出来是一条无名条目，白占位置（服务端会拦，
       但拦的是模型那条路；这里再兜一次，坏数据从别处进来也不至于建出空壳）
     · 同一批里重名的 → 只留第一条。勾选框是按标题记的，
       两条同名等于一个勾管两条，作者根本没法只选其中一条

   `用到的变量 / 用到的条目` 缺了会让面板当场抛
   `Cannot read properties of undefined (reading 'length')` ——
   一次渲染整页白掉。所以补成空数组（面板那边也就不用到处判空）。
   ============================================================ */
function AI候选规整(列表) {
  var 出 = [];
  var 见 = {};
  if (!Array.isArray(列表)) return 出;   /* 模型回了字符串 / 一个对象，就当没有候选 */
  列表.forEach(function (s) {
    if (!s || typeof s !== 'object') return;
    /* 编号的三种常见写法：`1. ` / `1、` / `（1）`（半角括号也认） */
    var 题 = String(s.标题 == null ? '' : s.标题).trim()
      .replace(/^[（(【\[]?\s*\d+\s*[）)】\].、,:：\-]\s*/, '').trim();
    var 文 = String(s.正文 == null ? '' : s.正文).trim();
    if (!题 || !文) return;
    if (见[题]) return;
    见[题] = 1;
    出.push({
      标题: 题,
      类型: String(s.类型 || '条件出现'),
      正文: 文,
      用到的变量: Array.isArray(s.用到的变量) ? s.用到的变量 : [],
      用到的条目: Array.isArray(s.用到的条目) ? s.用到的条目 : [],
      为什么: String(s.为什么 || ''),
      什么时候出现: String(s.什么时候出现 || '')
    });
  });
  return 出;
}

function 让AI看动态条目() {
  if (CODEAI.在问 || CODEAI.忙) return;
  CODEAI.在问 = true;
  AI忙开();
  CODEAI.错 = '';
  CODEAI.信息 = '';
  render();
  /* **把卡本身发过去。** 不读盘 —— 避开「刚改完还没落盘」那个时序坑 */
  fetch('/api/ai/make-ejs', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      卡: {
        条目: CARD.entries.map(function (e) {
          return { short: e.short, title: e.title, board: e.board, sub: e.sub,
            digest: e.digest || '', content: e.content || null };
        }),
        变量: (VARS.variables || []).map(function (v) {
          return { title: v.title, objectId: v.objectId, type: v.type,
            defaultValue: v.defaultValue, description: v.description, enabled: v.enabled };
        }),
        对象: VARS.objects || []
      },
      /* 第几轮 + 前面列过哪些 —— 这两样是「每次都出新的」的全部依据。 */
      第几轮: CODEAI.轮数 + 1,
      上轮列过: CODEAI.见过.slice(-40)
    })
  })
    .then(function (r) { return r.json() })
    .then(function (d) {
      CODEAI.在问 = false;
      AI忙清计时();
      if (!d.ok) { CODEAI.错 = AI失败说明(d.错详情 || d, '不知道为啥'); render(); return }
      /* **候选先进规整那道闸**：去编号 / 去空壳 / 去同批重名。 */
      CODEAI.建议 = AI候选规整(d.建议);
      CODEAI.不要做 = d.不要做 || '';
      CODEAI.读不到 = d.读不到的设定 || d.要改成引用设定的 || [];
      CODEAI.勾 = {};
      CODEAI.建议.forEach(function (s) { CODEAI.勾[s.标题] = true });
      CODEAI.轮数 = (d.还能再挖 && d.还能再挖.第几轮) || (CODEAI.轮数 + 1);
      CODEAI.还能再挖 = d.还能再挖 || null;
      /* 这一轮列过的都记下来 —— 作者不要的那些，下一轮别再出现。 */
      CODEAI.建议.forEach(function (s) {
        if (CODEAI.见过.indexOf(s.标题) < 0) CODEAI.见过.push(s.标题);
      });
      var 句 = '看了 ' + (d.看了 || 0) + ' 条设定';
      if (CODEAI.建议.length) 句 += '　建议加 ' + CODEAI.建议.length + ' 条';
      if (d.上限) 句 += '（这张卡上限 ' + d.上限 + ' 条，已有 ' + (d.已有 || 0) + ' 条）';
      if (d.花了秒) 句 += '　' + d.花了秒 + ' 秒' + (d.用量 ? '　' + d.用量 + ' token' : '');
      if (d.少了) 句 = d.少了;
      CODEAI.信息 = 句;
      render();
    })
    .catch(function (e) { CODEAI.在问 = false; AI忙清计时(); CODEAI.错 = AI失败说明(e, '问不动'); render() });
}

function 关掉AI动态() {
  CODEAI.建议 = null;
  CODEAI.勾 = {};
  CODEAI.错 = '';
  CODEAI.信息 = '';
  CODEAI.不要做 = '';
  CODEAI.读不到 = [];
  /* 轮数也归零 —— 关掉再打开是新的一趟，别接着上一趟的账。 */
  CODEAI.轮数 = 0;
  CODEAI.见过 = [];
  CODEAI.还能再挖 = null;
  render();
}

/* 建。**一条条建，按顺序** —— 建完最后统一 render 一次就行。 */
function 建AI动态条目() {
  if (CODEAI.忙 || !CODEAI.建议) return;
  /* ============================================================
     **卡里已经有的标题，不再建第二条。**
     ------------------------------------------------------------
     模型是被反复叫回来的，很难保证绝不重复；作者也可能自己手建过一条同名设定。
     真建了第二条的后果是**静的**：卡里两条同名，`getwi("标题")`、
     「引用设定」都是按标题找的 —— 永远只找到前面那条，后建的那条等于不存在。
     作者却看着「建了 1 条」以为成了。
     ============================================================ */
  var 已有 = {};
  (CARD.entries || []).forEach(function (e) {
    已有[String((e && e.title) || '').trim()] = 1;
  });
  var 重了 = 0;
  var 要 = CODEAI.建议.filter(function (s) {
    if (!CODEAI.勾[s.标题]) return false;
    if (已有[s.标题]) { 重了++; return false }
    return true;
  });
  if (!要.length) {
    window.alert(重了 ? ('勾的 ' + 重了 + ' 条卡里都已经有了，没再建') : '一条都没勾');
    return;
  }
  CODEAI.忙 = true;
  render();
  var 总数 = 要.length;
  var 链 = Promise.resolve(0);
  要.forEach(function (s) {
    链 = 链.then(function (n) {
      return STORE.create('concept', 'code', {
        title: s.标题,
        body: s.正文,
        digest: s.为什么 || '',
        /* **档位不许错。** 这是 ElecKoi 的硬规矩：
           写成 keyword 的话导出时关键词被清空、代码永远不跑；
           写成 always 的话那条路根本不渲染。只有 ondemand 会跑。 */
        flags: ['ondemand', 'public'],
        content: { mode: 'ejs', role: 'standard' },
        cond: { mode: 'none', keywords: [] }
      }).then(function () { return n + 1 })
        .catch(function (e) {
          if (typeof GLOBAL_ERRORS !== 'undefined') {
            GLOBAL_ERRORS.push({ label: '建动态条目', msg: String((e && e.message) || e) });
          }
          return n;
        });
    });
  });
  链.then(function (建了) {
    CODEAI.忙 = false;
    CODEAI.建议 = null;
    CODEAI.勾 = {};
    CODEAI.不要做 = '';
    CODEAI.读不到 = [];
    /* 建完别把话说死 —— 这是个多轮的活，得留个「再按一次」的钩子。 */
    var 还能 = CODEAI.还能再挖;
    CODEAI.信息 = '建了 ' + 建了 + ' 条动态条目' + (建了 < 总数 ? '（有 ' + (总数 - 建了) + ' 条没建成，看上面的报错）' : '') +
      (重了 ? '（另有 ' + 重了 + ' 条卡里已经有了，跳过没建）' : '') +
      '　—— 都是 concept/code + 按需，下面能一条条改';
    if (还能 && 还能.值得) CODEAI.信息 += '　·　AI 说还能再挖一轮';
    render();
    if (typeof 说一句 === 'function') 说一句(CODEAI.信息);
  });
}

/* ============================================================
   **「还能再挖吗」那块 —— 抽出来是因为两个地方都要用。**
   ------------------------------------------------------------
   ① 有建议时（作者正在挑）　② 建完之后（面板回到起始态）
   用户：「让 ai 判断这个需要多按几次」—— 判断结果不能只在某一个
   状态下看得见，作者建完一批、回到面板，正该看到「还能不能再来一轮」。
   ============================================================ */
function AI挖得动吗(能不能再挖) {
  var 挖 = CODEAI.还能再挖;
  if (!挖 || !能不能再挖) return '';
  if (挖.值得) {
    return '<div class="pnote" style="margin-top:8px">' +
      '<b class="ok-line">还能再挖。</b>' +
      (挖.说一句 ? esc(挖.说一句) : '') +
      (挖.还能几条 ? '（它估摸还有 ' + 挖.还能几条 + ' 条左右）' : '') +
      '　<button class="run-btn ghost" data-cai-go="1"' +
      (CODEAI.忙 ? ' disabled' : '') + '>再挖一轮</button></div>';
  }
  return '<div class="pnote" style="margin-top:8px">' +
    '<b>挖到头了。</b>' +
    (挖.说一句 ? esc(挖.说一句) + '　' : '') +
    '再点也是这些 —— 剩下的都该是静态设定，包成模板只是白占地方。' +
    '<br>（真想再要，也可以点上面那个按钮逼它再想一遍。）</div>';
}

function AI动态面板() {
  var h = '';
  h += '<div class="vsec vai"><div class="vsec-h">让 AI 看看该加哪些' +
    '<span>它读你这张卡的变量和设定 —— 走 ElecKoi 自己那套 DSH，不用另配 key</span></div>';

  if (CODEAI.在问) {
    h += AI忙面板('AI 正在看这张卡……', '在读设定和变量。上百条要几十秒 —— 别关页面。');
    h += '</div>';
    return h;
  }
  if (CODEAI.错) {
    h += '<div class="vdet-err">' + esc(CODEAI.错) + '</div>' +
      '<button class="run-btn ghost" data-cai-close="1">关掉</button></div>';
    return h;
  }

  if (!CODEAI.建议) {
    h += '<div class="vdet-head">' +
      '<button class="run-btn" data-cai-go="1"' + (CODEAI.忙 ? ' disabled' : '') + '>让 AI 看看该加哪些</button>' +
      '<span class="pnote" style="margin:0">只看不改 —— 它列出来的你能一条条勾。</span>' +
      '</div>';
    if (CODEAI.信息) h += '<div class="pnote" style="margin-top:8px"><b class="ok-line">' + esc(CODEAI.信息) + '</b></div>';
    h += '<div class="pnote" style="margin-top:8px">它会盯这两种：' +
      '<b>跟变量走的</b>（某个值变了该说句不一样的话）、' +
      '<b>跟情节走的</b>（玩家说到某个词才该发生什么）。' +
      '<br>做不出来的它会直说，不会硬凑 —— 可以先点一次看看。</div>';
    /* ============================================================
       **这是多轮的活，得先跟作者说清。**
       ------------------------------------------------------------
       用户：「让 ai 判断这个需要多按几次，每一次都能出一些有必要且新的 ejs」

       一次给 2~4 条是刻意的：宁可每轮少给、条条能用，
       也不要一口气堆 20 条让人一条条读。
       所以要把「可以再按」这件事写到脸上，不然作者以为只有一次。
       ============================================================ */
    h += '<div class="pnote" style="margin-top:8px">' +
      '<b>这是个一轮一轮的活</b> —— 每次它只给 2~4 条（宁少勿多，条条要能用）。' +
      '把你中意的建出来，再点一次，它就往别处挖；' +
      '<b>每轮只出新的</b>，已经做好的、上次你没要的，它不会再端上来。' +
      '挖不动了它会直说「够了」。</div>';
    /* **建完一批之后，这里要告诉作者还能不能再按。** */
    h += AI挖得动吗(true);
    h += '</div>';
    return h;
  }

  var 勾了几 = (CODEAI.建议 || []).filter(function (s) { return CODEAI.勾[s.标题] }).length;
  h += '<div class="vdet-head">' +
    '<span class="vdet-n">' + (CODEAI.轮数 > 1 ? '<b>第 ' + CODEAI.轮数 + ' 轮</b>　' : '') +
    esc(CODEAI.信息 || '') + '</span>' +
    '<span style="margin-left:auto"></span>' +
    '<button class="run-btn" data-cai-build="1"' + (勾了几 && !CODEAI.忙 ? '' : ' disabled') + '>' +
    (CODEAI.忙 ? '正在建……' : (勾了几 ? '建这 ' + 勾了几 + ' 条' : '一条都没勾')) + '</button>' +
    '<button class="run-btn ghost" data-cai-none="1">一条都不要</button>' +
    '<button class="run-btn ghost" data-cai-close="1">关掉</button>' +
    '</div>';

  /* ============================================================
     **AI 说还能不能挖 —— 摆在最显眼的地方。**
     ------------------------------------------------------------
     用户要的是「让 ai 判断这个需要多按几次」。
     那就别让作者自己猜：它说还能挖就给按钮，说够了就明说够了。
     ============================================================ */
  h += AI挖得动吗(true);

  if (!CODEAI.建议.length) {
    var 已挖几 = CODEAI.轮数 || 1;
    h += '<div class="pnote">它看完说现在没什么该加动态条目的地方 —— 那是对的，' +
      '静态设定本来就不该包成模板。' +
      (已挖几 > 1 ? '<br>这是第 ' + 已挖几 + ' 轮了 —— 前面几轮该挖的都挖出来了。' : '') +
      '</div>';
    if (CODEAI.不要做) h += '<div class="pnote" style="margin-top:6px">它的原话：' + esc(CODEAI.不要做) + '</div>';
    h += '</div>';
    return h;
  }

  h += '<div class="vdet-list">';
  CODEAI.建议.forEach(function (s) {
    var 勾 = !!CODEAI.勾[s.标题];
    h += '<label class="vai-row cai-row">';
    h += '<input type="checkbox" data-cai-pick="' + esc(s.标题) + '"' + (勾 ? ' checked' : '') + '>';
    h += '<b class="vai-new">' + esc(s.标题) + '</b>';
    h += '<b class="vdet-tag ok">' + esc(s.类型) + '</b>';
    /* **关联直接摆出来。** 用户点名要的就是「读了谁」。 */
    if (s.用到的变量.length) {
      h += '<span class="vdet-src">读变量：' + s.用到的变量.map(function (x) { return esc(x) }).join('、') + '</span>';
    }
    if (s.用到的条目.length) {
      h += '<span class="vdet-src">读设定：' + s.用到的条目.map(function (x) { return esc(x) }).join('、') + '</span>';
    }
    if (!s.用到的变量.length && !s.用到的条目.length) {
      h += '<span class="vdet-src">只看对话，不读卡里的东西</span>';
    }
    if (s.为什么) h += '<span class="vai-why">' + esc(s.为什么) + '</span>';
    h += '</label>';
    /* 正文单独一行 —— 那是要看的重点，得给宽 */
    h += '<pre class="cai-code">' + esc(s.正文) + '</pre>';
  });
  h += '</div>';

  if (CODEAI.不要做 || CODEAI.读不到.length) {
    h += '<div class="pnote" style="margin-top:8px">';
    if (CODEAI.不要做) h += '<b>它没做的那几条：</b>' + esc(CODEAI.不要做) + '<br>';
    if (CODEAI.读不到.length) {
      h += '<b>它说这几条设定 getwi 读不到</b>（停用 / 正文类型不受支持 / 标题重复）：' +
        CODEAI.读不到.map(function (x) { return esc(x) }).join('、') +
        '　——　去「制卡」页启用它、或把正文类型改成「纯文本 / EJS」；' +
        '0.3.5 起普通设定不用再改成「引用设定」。';
    }
    h += '</div>';
  }

  h += '<div class="pnote" style="margin-top:8px">' +
    '建出来的一律是 <b>concept/code + 按需</b> —— 这是 ElecKoi 的硬规矩，' +
    '写成别的档位代码根本不会跑。' +
    '<br>建完在下面能一条条改正文；不满意可以撤（顶上的「撤销」）。</div>';
  h += '</div>';
  return h;
}
