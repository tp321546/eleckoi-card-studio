/* ============================================================
   regex.js · 正则规则（卡级）＋ 实时预览
   严格照 ElecKoi 自己的结构：
     RegexRule { id,name,pattern,replacement,targets,enabled,
                 displayOnly,promptOnly,runOnEdit,order }
     RegexRuleTarget = UserInput | AiOutput | SlashCommand | SettingContent | Reasoning
     RegexRuleTestResult { output, validationMessage }
   ============================================================ */

var REGEX_RULES = [];
var REGEX_LIB = [];

/* ============================================================
   **「输出格式规定」—— 卡里只有这一条。**
   ------------------------------------------------------------
   用户点出来的：

     「加入多个正则，设定库的格式不能分开放放在不同设定库，
       要放在同一个设定库内并且融洽……
       不然两个设定库的格式冲突了怎么办。」

   原来一条正则一条设定（「输出格式 · 数值状态栏」这种），
   作者套三种样式 → 三条「每次回复都要带这一段」互相打架。

   现在标题固定成这一个，正文由所有规则**拼**出来。
   ============================================================ */
var 格式条目名 = '输出格式规定'

STORE.loadLib = function () {
  if (!STORE.live) { REGEX_LIB = REGEX_PRESET_SEED.slice(); return Promise.resolve(); }
  return fetch('/api/regexlib', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (d.ok && Array.isArray(d.rules) && d.rules.length) {
        REGEX_LIB = 对账预设库(d.rules);
      } else { REGEX_LIB = REGEX_PRESET_SEED.slice(); STORE.saveLib(); }
    })
    .catch(function () { REGEX_LIB = REGEX_PRESET_SEED.slice(); });
};

STORE.saveLib = function () {
  if (!STORE.live) return Promise.resolve({ ok: true });
  return STORE.post('/api/regexlib', { rules: REGEX_LIB });
};

/* ============================================================
   **盘上的旧库要和新的种子合并 —— 不然新预设永远出不来。**
   ------------------------------------------------------------
   库是存在 `vault/regex-library.json` 里的。原来只要那个文件在、
   里面有条目，就**整个用它**，种子一个都不补 ——
   于是这次加的 22 种状态栏，老用户一条都看不见，
   还以为我什么都没做。

   合并规则：
     · 盘上的**原样保留**（作者可能改过、也可能自己存过）
     · 种子里有、盘上没有的 **by id 补进来**
     · 盘上已有的那条**不动** —— 作者改过的不能被我冲掉

   按 id 认，不按名字：名字是可以改的。
   ============================================================ */
/* ============================================================
   **盘上的库和种子对账：缺的补，旧的更新，别人的不碰。**
   ------------------------------------------------------------
   库存在 `vault/regex-library.json`，**每个工程一份**。

   第一版只做了「补缺」—— 于是修好的预设**在作者那儿一直没生效**：
   他那个工程里早就存了一份旧库，旧库里还是
   「[ ] 打听到阿澈的下落 / [x] 买到止血草 / [ ] 去城西找老猎户」。
   （用户报的：「怎么还在」。）

   对账规则：
     · `id` 在种子里 → **那是我们的预设，跟着种子走**（缺了补、旧了更新）
     · `id` 不在种子里 → 作者自己存进库的（`存进库` 建出来的是 `u` 开头的 id），
       **一个字都不动**

   为什么敢更新种子预设：界面上没有任何一处能改库里的条目 ——
   「存进库」是**新建一条**，不是改原来那条。所以种子预设的内容就是我们写的。
   ============================================================ */
function 对账预设库(盘上) {
  if (!Array.isArray(盘上)) return REGEX_PRESET_SEED.slice();
  var 种表 = {};
  REGEX_PRESET_SEED.forEach(function (s) { if (s && s.id) 种表[s.id] = s });
  var 换过 = 0, 补过 = 0;
  /* 先剔掉**淘汰掉的**内置预设（作者自己存的不受影响 —— id 对不上）。
     「精简正则库」那次拆掉的 8 条，得从作者库里也清掉，不然他那儿还是 46 条。 */
  var 退休 = {};
  (typeof REGEX_RETIRED !== 'undefined' ? REGEX_RETIRED : []).forEach(function (id) { 退休[id] = true });
  var 剔过 = 0;
  盘上 = 盘上.filter(function (p) {
    if (p && p.id && 退休[p.id]) { 剔过++; return false }
    return true;
  });
  var 果 = 盘上.map(function (p) {
    if (!p || !p.id) return p;
    var s = 种表[p.id];
    if (!s) return p;   /* 作者自己的 —— 不动 */
    /* 比一下内容（只比会变的那些字段） */
    var 同 = p.name === s.name && p.desc === s.desc && p.group === s.group &&
      p.pattern === s.pattern && p.replacement === s.replacement &&
      JSON.stringify(p.格式 || null) === JSON.stringify(s.格式 || null);
    if (同) return p;
    换过++;
    /* **保留原 id**（作者的选中项 / 规则上的 fromLib 都按它认），
       其余整份换成种子那份。 */
    return Object.assign({}, s);
  });
  /* 种子里有、盘上没有的 —— 补 */
  var 有 = {};
  果.forEach(function (p) { if (p && p.id) 有[p.id] = true });
  REGEX_PRESET_SEED.forEach(function (s) {
    if (s && s.id && !有[s.id]) { 果.push(s); 补过++ }
  });
  if (换过 || 补过 || 剔过) {
    REGEX_LIB = 果;
    try { STORE.saveLib() } catch (e) {}
    if (typeof console !== 'undefined' && console.log && 换过) {
      /* 别吵 —— 只有真更新了才说一句，方便排查「改了怎么没生效」 */
      console.log('[正则库] 更新了 ' + 换过 + ' 条内置预设' + (补过 ? '，补了 ' + 补过 + ' 条' : '') + (剔过 ? '，清了 ' + 剔过 + ' 条' : ''));
    }
  }
  return 果;
}

/* 把库里的一条变成"我的规则" */
function useFromLib(i) {
  var p = REGEX_LIB[i];
  if (!p) return null;
  return {
    id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: p.name,
    pattern: p.pattern,
    replacement: p.replacement,
    targets: (p.targets || ['AiOutput']).slice(),
    enabled: true,
    displayOnly: p.displayOnly !== false,
    promptOnly: !!p.promptOnly,
    runOnEdit: !!p.runOnEdit,
    order: REGEX_RULES.length,
    fromLib: p.id
  };
}

/* 把"我的规则"存回库里 */
function saveToLib(i) {
  var r = REGEX_RULES[i];
  if (!r) return;
  var id = 'u' + Date.now().toString(36);
  REGEX_LIB = REGEX_LIB.concat([{
    id: id, name: r.name || '我的规则', desc: '我自己写的',
    group: '我存的', pattern: r.pattern, replacement: r.replacement,
    targets: (r.targets || []).slice(), displayOnly: r.displayOnly !== false,
    promptOnly: !!r.promptOnly, runOnEdit: !!r.runOnEdit, builtin: false
  }]);
  STORE.saveLib();
}

function libShareText(p) {
  return p.name + '\n查找：' + p.pattern + '\n替换：' + (p.replacement || '(留空)') +
    '\n作用：' + (p.targets || []).map(regexTargetLabel).join('、') + (p.desc ? '\n说明：' + p.desc : '');
}

function regexLibrary() {
  /* ============================================================
     每一行：名字 + 角落的「?」+ 三个按钮
     ------------------------------------------------------------
     用户的要求：「所有黄色的说明全都变成问号藏在相应角落」。

     这里原来有一列「说明」摊在表格里：25 条 × 平均 54px = 1346px。
     那一列看的时候有用（挑规则要读它），但一直摊着就把整栏拉得
     比左边的工作区还长。

     现在：说明收进那一行右上角的「?」。行高从 54px 掉到 28px，
     整栏 1346 → 约 700px。

     **悬停就能看**（不用点），而且行的任何地方都能悬停 ——
     鼠标扫过去一条条读比一个个点快得多。
     ============================================================ */
  var groups = [];
  REGEX_LIB.forEach(function (p) { if (groups.indexOf(p.group) < 0) groups.push(p.group); });
  var h = '<div class="rlib">';
  h += '<div class="rlib-h">正则库' +
    '<span>' + REGEX_LIB.length + ' 条 · 点「用」直接加进左边</span>' +
    qtip('regex-lib', '怎么挑',
      '把鼠标停在任意一行上就能看这条规则是干什么的 —— 不用点开。<br>' +
      '带 <b>⚠</b> 的要注意：那种规则会改变发给 AI 的内容，' +
      '或者要求播放端装了插件才有效果。') + '</div>';
  groups.forEach(function (g) {
    h += '<div class="rlib-g">' + esc(g) + '</div>';
    h += '<table class="rlib-t"><tbody>';
    REGEX_LIB.forEach(function (p, i) {
      if (p.group !== g) return;
      var 说明 = esc(p.desc || '（没写说明）') +
        (p.note ? '<br><br><b>注意</b>' + esc(p.note) : '');
      /* 行的 title 也给一份纯文字版 —— 鼠标扫到哪一行都能看 */
      var 纯 = 剥标签(说明);
      h += '<tr title="' + esc(纯) + '">';
      h += '<td class="rl-name">' + esc(p.name) +
        (p.note ? ' <i class="rl-warn">⚠</i>' : '') + '</td>';
      /* 「?」放在「用/复制」前面 —— 挨着名字，视线不用跳 */
      h += '<td class="rl-q">' + qtip('lib-' + i, esc(p.name), 说明) + '</td>';
      h += '<td class="rl-act">';
      h += '<button class="rlbtn use" data-lib-use="' + i + '">用</button>';
      h += '<button class="rlbtn" data-lib-copy="' + i + '">复制</button>';
        /* **每条都能删** —— 以前只有 builtin === false 的才有按钮，
         内置那几十条永远删不掉，想清理库就没法弄。
         内置的删了不心疼：种子还在，下面有「恢复内置」能捞回来。 */
      h += '<button class="rlbtn del" data-lib-del="' + i + '" title="' +
        (p.builtin === false ? '从库里删掉' : '从库里删掉（内置的可以用「恢复内置」捞回来）') + '">×</button>';
      h += '</td>';
      h += '</tr>';
    });
    h += '</tbody></table>';
  });
  /* 内置被删过就给个捞回来的入口 */
  var 内置数 = REGEX_PRESET_SEED.filter(function (s) { return s.builtin !== false }).length;
  var 现在内置 = REGEX_LIB.filter(function (p) { return p.builtin !== false }).length;
  if (现在内置 < 内置数) {
    h += '<div class="rlib-foot">删掉了 ' + (内置数 - 现在内置) + ' 条内置规则。' +
      '<button class="rlbtn" data-lib-restore="1">恢复内置</button></div>';
  }
  h += '</div>';
  return h;
}
/* ============================================================
   **试一下：不再是硬编码的一段示例。**
   ------------------------------------------------------------
   用户的要求（原话）：

     「试一下那个方框里面，需要作者自己选择放入哪些变量，
       哪些设定库的词条，并组合成一个回复，
       或者干脆就让 ai 真实的回复一次，看能返回什么，
       根据 ai 输出的变量进行调整。」

   所以从这里开始分两半：
     · **勾选**要 AI 回哪些变量、哪些词条 → 点「自动写一段」拼出来
     · 或者点「让 AI 真的回一次」，拿真回复
   拿到的文字落在下面那个框里，**还能手改** —— 改完正则立刻重算。

   这样调正则就是在对着**真东西**调，不是对着我想出来的一段示例。
   ============================================================ */
var REGEX_TEST = {
  input: '',
  target: 'AiOutput',
  变量: {},      /* 变量名 → 勾没勾 */
  词条: {},      /* short → 勾没勾 */
  在问: false,   /* 正在等 AI 回 */
  错: '',
  说明: ''       /* 上一句「从哪来的」提示 */
};

/* ============================================================
   **正则页也分「简单 / 详细」—— 但用的是顶部那一个全局开关。**
   ------------------------------------------------------------
   用户：「这里也要分成简单和详细模式。简单模式就是给小白或者制卡者
         自己拼接并实验的，详细就是有具体的可手动进行的编写方案，
         正则库，格式设定修改等工具。」

   **不要再造第二个开关。** 顶栏那条「界面密度：简单 / 详细」
   （STATE.ui）就是全站那一个，变量页和动态条目页都跟着它走。
   作者早就说过：
     「详细和简单模式，不就在最上面吗？这里正好用啊。」
     「两个开关各管一半、还都叫『简单/详细』，只会让人更糊涂。」

   两档的差别是**看见多少**，不是能做什么：
     · 简单（STATE.ui !== 'full'）—— 挑一条、填填空、看效果
     · 详细（STATE.ui === 'full'）—— 正则原文、格式规定、库，都能直接改

   数据是同一份（都读 REGEX_RULES），切模式不丢东西。
   ============================================================ */

/* 「输出格式规定」被手写整条的那一份。空串 = 走自动拼接。
   从 /api/regex 读回来，存回正则文件（见 server 的 读格式手写）。 */
var REGEX_格式手写 = '';

/* 这次从上一次读盘里补了几条规则的旗标（见 迁移预设旗标）。
   页面顶上会提一句「保存一次就落盘」—— 不自动存：
   存盘会顺带同步设定库那条格式规定，不该在作者没动的时候自己动。 */
var REGEX_迁移了几条 = 0;

/* 上一次画的时候是哪个模式 —— 用来发现「切模式了」，
   切之前把详细模式那两个大框里没保存的改动收进内存，不然会白改。 */
var REGEX_上次ui = '';

/* ============================================================
   **「这条要不要 AI 写东西」的那一节 —— 抽出来给两个模式共用。**
   ------------------------------------------------------------
   原来它长在规则卡片里（只有简单模式那一处）。详细模式要把它单独摆
   成一块（块②），所以抽成函数，**两处调的是同一份渲染**，不会分叉。
   ============================================================ */
var 格式节开 = null;
function 格式小节(r, i) {
  if (!这条带格式(r)) {
    if (!r.pattern) return '';
    return '<div class="rfmt">这类规则只做<b>清理</b>（删掉 AI 多吐的东西），' +
      '不需要 AI 额外写什么 —— 所以不用配格式规定。</div>';
  }
  var 有那条 = 有没有那条格式();
  var 共几条 = 带格式的规则().length;
  /* 用户 2026-10-18：这一节整块可折叠 —— galgame 默认收起，普通卡默认展开；作者手动切过就记住 */
  var 默认开 = !(typeof 是GAL卡 === 'function' && 是GAL卡());
  var 开 = (格式节开 === null || typeof 格式节开 === 'undefined') ? 默认开 : !!格式节开;
  var h = '<details class="rfmt-fold" data-r-fmt-fold="1"' + (开 ? ' open' : '') + '>' +
    '<summary class="rfmt-fold-sum">设定库 · ' + esc(格式条目名) + ' · 这一节『' + esc(格式小节标题(r)) + '』' +
    (有那条 ? '' : '（还没有那一条）') + '</summary>' +
    '<div class="rfmt rc-vio ' + (有那条 ? 'ok' : 'no') + '">';
  h += '<div class="rfmt-head">' +
    '<b>' + (有那条 ? '✓' : '!') + '</b> 设定库 · <b>' + esc(格式条目名) + '</b> 的这一节：' +
    '<code>' + esc(格式小节标题(r)) + '</code>' +
    '<span>' + (有那条
      ? '和另外 ' + Math.max(0, 共几条 - 1) + ' 条规则<b>共用同一条设定</b>（拼成一份，不会互相打架）'
      : '还没有那一条 —— 没有它 AI 不会写这段原文，正则永远不命中') + '</span>' +
    '</div>';
  h += '<textarea class="rmono rfmt-ta" data-r-fmt="' + i + '" rows="7" spellcheck="false"' +
    ' placeholder="告诉 AI 每轮要写什么、原文长什么样">' + esc(读格式正文(r)) + '</textarea>';
  /* 整条被手写了 —— 这一节改了也进不去，说清楚，别让作者白改 */
  if (REGEX_格式手写) {
    h += '<div class="rfmt-lock">✍「' + esc(格式条目名) + '」现在整条是你手写的 —— ' +
      '改这一节<b>不会进卡</b>。要它生效，先在详细模式的「输出格式规定」里点「改回自动拼接」。</div>';
  }
  h += '<div class="rfmt-foot">' +
    '<button class="rbtn tiny" data-r-fmt-save="' + i + '">' + (有那条 ? '改这一节' : '建起来') + '</button>' +
    '<button class="rbtn tiny ghost" data-r-fmt-read="' + i + '" title="把卡里存的那份读回来（没保存的改动丢掉）">读回来</button>' +
    '<button class="rbtn tiny ghost" data-r-fmt-goto="' + esc(格式条目名) + '">看那条设定</button>' +
    '<span class="rrep-hint">这一节是给 AI 看的，玩家看不到</span>' +
    '</div>';
  h += '</div></details>';
  return h;
}

/* 作用在 + 三个开关 —— 详细模式的块①里要用，抽出来别写两份 */
function 作用在和开关(i, r) {
  var h = '<div class="rfld"><span>作用在</span><div class="rchips">';
  REGEX_TARGETS.forEach(function (t) {
    var on = (r.targets || []).indexOf(t.id) >= 0;
    h += '<button class="rchip' + (on ? ' on' : '') + '" data-r-tg="' + i + ':' + t.id + '">' + t.label + '</button>';
  });
  h += '</div></div>';
  h += '<div class="rflags">';
  h += '<button class="rflag' + (r.displayOnly ? ' on' : '') + '" data-r-f="' + i + ':displayOnly">只在显示时改</button>';
  h += '<button class="rflag' + (r.promptOnly ? ' on' : '') + '" data-r-f="' + i + ':promptOnly">只在发给 AI 时改</button>';
  h += '<button class="rflag' + (r.runOnEdit ? ' on' : '') + '" data-r-f="' + i + ':runOnEdit">编辑消息时也跑</button>';
  h += '</div>';
  return h;
}

/* ============================================================
   **块②：输出格式规定 —— 一整条，一个框。**
   ------------------------------------------------------------
   用户：「详细模式，设定库的格式输出规定，怎么没有合并成一起？」
        「就是两个对话框，一个是设定库关于格式词条的，
          一个是正则的。都可以手动输入代码进行修改。」

   所以这里**不是**一节一节摆出来（那是简单模式每张卡片里的事），
   而是**整条** —— 卡里「输出格式规定」那个词条的正文，原样一个框。

   改完点「保存到设定库」= 整条接管（存进正则文件的 格式手写 字段）。
   接管之后正则怎么变都不会再动它；要还回去点「改回自动拼接」。
   ============================================================ */
function 输出格式块() {
  var 们 = 带格式的规则();
  var 手写 = !!REGEX_格式手写;
  var 有 = 有没有那条格式();
  var 头 = '<div class="rbox-h">输出格式规定' +
    '<span>设定库里那条 —— AI 每轮照着写什么。正则靠它才有东西可换</span>' +
    '<b class="rbox-tail"></b>';
  if (!们.length && !手写) {
    return '<div class="rbox rc-vio rfmtbox">' + 头 + '</div>' +
      '<div class="rfull-none">现在没有正则要 AI 写东西 —— 所以设定库里也不需要那一条。' +
      '（清理类的规则只删东西、不要求 AI 写什么，不用配。）</div></div>';
  }
  var h = '<div class="rbox rc-vio rfmtbox">';
  h += 头 + (有 ? '<button class="rbtn tiny ghost" data-r-fmtall-load="1"' +
    ' title="把卡里存的那份重读回来（没保存的改动丢掉）">从卡里重读</button>' : '') + '</div>';
  h += '<div class="rfmt-sum"><b>' + (有 ? '✓' : '!') + '</b> 设定库 · ' +
    '<code>' + esc(格式条目名) + '</code>　' +
    (手写
      ? '<em class="rfmt-man">✍ 你手写的</em> —— 正则再变也不会动它'
      : '<em class="rfmt-auto">自动拼接</em> —— ' + 们.length + ' 条正则各贡献一节，改规则它就跟着变') +
    '</div>';
  if (手写) {
    var 缺 = [];
    们.forEach(function (r) {
      var 题 = 格式小节标题(r);
      if (REGEX_格式手写.indexOf(题) < 0) 缺.push(题);
    });
    if (缺.length) h += '<div class="rbad">手写这一份里找不到这几节：' + esc(缺.join('、')) +
      ' —— 对应的正则会一轮都不命中（AI 不知道要写那段原文）。要么补进去，' +
      '要么点「改回自动拼接」。</div>';
  }
  h += '<label class="rfld"><span>整条正文' +
    '<em>（直接改这里 —— 这就是 AI 每轮会读到的东西）</em></span>' +
    '<textarea class="rmono rfmt-all" data-r-fmtall-ta="1" rows="16" spellcheck="false"' +
    ' placeholder="告诉 AI 每轮要写什么、原文长什么样">' +
    esc(手写 ? REGEX_格式手写 : 拼格式正文()) + '</textarea></label>';
  h += '<div class="rfmt-foot">' +
    '<button class="rbtn tiny" data-r-fmtall-save="1">' + (有 ? '保存到设定库' : '建起来') + '</button>' +
    (手写 ? '<button class="rbtn tiny ghost" data-r-fmtall-auto="1"' +
      ' title="丢掉手写这一份，改回按正则自动拼接">改回自动拼接</button>' : '') +
    (有 ? '<button class="rbtn tiny ghost" data-r-fmt-goto="' + esc(格式条目名) + '">看那条设定</button>' : '') +
    '<span class="rrep-hint">这一条是给 AI 看的，玩家看不到</span>' +
    '</div>';
  h += '</div>';
  return h;
}

var REGEX_TARGETS = [
  { id: 'AiOutput',       label: 'AI 说的话' },
  { id: 'UserInput',      label: '玩家输入' },
  { id: 'SettingContent', label: '设定正文' },
  { id: 'Reasoning',      label: '思考过程' },
  { id: 'SlashCommand',   label: '斜杠命令' }
];

function regexTargetLabel(id) {
  for (var i = 0; i < REGEX_TARGETS.length; i++) if (REGEX_TARGETS[i].id === id) return REGEX_TARGETS[i].label;
  return id;
}

STORE.loadRegex = function () {
  /* 离线（没有服务端）＝ 不存在「还没读回来」这件事 —— 三样一律视同已读回。
     不补这一句会怎样：本地打开一个空项目，统一闸门永远不齐 → **再也建不出格式条目**。
     这是 recon 提醒过的「离线视同已读回」，我加闸门时漏了。 */
  if (!STORE.live) { STORE.正则已读回来 = true; STORE.手写已读回来 = true; return Promise.resolve(); }
  /* **把这个 promise 留着。** saveRegex 要靠它「等读完再存」——
     不然「载入还没完就动了控件」那一下会白丢（见 saveRegex 的说明）。 */
  var 工程 = STORE.project, 仓 = STORE.vault;
  function 当前读取() {
    return STORE.正则载入 === 本次 && STORE.project === 工程 && STORE.vault === 仓 && STORE.live;
  }
  STORE.正则载入中 = true
  var 本次 = fetch('/api/regex', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!当前读取()) return { ok: false, stale: true };
      if (!d || !d.ok || !Array.isArray(d.rules)) throw Error((d && d.error) || '正则响应没有有效规则列表');
      if ((d.project !== undefined && d.project !== 工程) || (d.vault !== undefined && d.vault !== 仓)) return { ok: false, stale: true };
      STORE.正则读失败 = '';
      STORE.正则盘规则 = JSON.parse(JSON.stringify(d.rules));
      REGEX_RULES = d.rules;
      REGEX_格式手写 = String(d.格式手写 || '');
      /* **只有成功读到才置「已读回」**（recon 更正 · 2026-10-26）
         读失败 = 「不知道」，不能当「读过且是空的」——
         否则一次网络抖动就会被当成「作者没手写」，把手写 body 覆盖掉。
         宁可这次不同步（同步是幂等的，下次再来），也不能误覆盖（不可逆）。 */
      try { if (typeof STORE !== 'undefined') STORE.手写已读回来 = true } catch (e) {}
      REGEX_迁移了几条 = 迁移预设旗标();
      /* **老写法就地换掉。** 老版本存进去的是 `<%= getvar("X") %>`，
         那个在显示链路上不执行（玩家看到源码）。读回来就换，
         作者下次一保存就落盘了 —— 不用他一条条手改。 */
      if (typeof 迁移老写法 === 'function') {
        REGEX_RULES.forEach(function (r) {
          if (r && typeof r.replacement === 'string') r.replacement = 迁移老写法(r.replacement);
        });
      }
      /* **记下「磁盘那份已经读回来了」。** 见 saveRegex 那道护栏。 */
      STORE.正则已读回来 = true;
      /* **读回来了 = 内存和磁盘一致** → 之前那些「没落盘」的提醒作废。
         （迁移预设旗标 / 迁移老写法 那两条不算「作者改的」，丢了下一次读盘
           会自动重来，所以别拿它们去弹提示。） */
      if (typeof 待应用 !== 'undefined' && 待应用) 待应用.清('regex');
      return { ok: true };
    })
    .catch(function (e) {
      /* **失败要说出来。** 原来是个空 catch —— 于是「读不回来」和
         「本来就没有」长得一模一样，作者只会看到一片空白。 */
      if (!当前读取()) return { ok: false, stale: true };
      STORE.正则已读回来 = false; STORE.手写已读回来 = false;
      STORE.正则读失败 = String((e && e.message) || e || '读不到');
      return { ok: false, 因为: STORE.正则读失败 };
    }).finally(function () {
      if (STORE.正则载入 === 本次) STORE.正则载入中 = false;
    });
  STORE.正则载入 = 本次;
  return 本次;
};

/* ============================================================
   **正则页：有「还没落盘」的改动 → 登记一笔（离开这一页会被拦）**
   ------------------------------------------------------------
   算的（共同点：**只在点某颗按钮时才读 / 才生效**）：
     · 详细模式那两个大框（查找 / 替换）—— 只在点「保存全部」时才读；
     · 简单模式的「替换内容」框      —— 只在点那一行的「按这段改」时才生效。
   不算的（改的同时就存盘了，不该弹任何东西）：
     · 查找式 / 规则名 —— app.js 的 input 处理器里当场 STORE.saveRegex()；
     · 迁移预设旗标 / 迁移老写法 —— 内存里补的，丢了下次读盘自动重来。
   清掉的地方就在这个文件里：saveRegex 存住之后、loadRegex 读回来之后。
   机制本身（登记表 + 自绘三选一 + 切页拦截）在 prototype/待应用.js。
   ============================================================ */
function 正则待应用(话) {
  if (typeof 待应用 === 'undefined' || !待应用 || typeof 待应用.记 !== 'function') return false;
  待应用.记('regex', 话 || '「正则」页有改动还没保存到卡里（要点「保存全部」）', 应用正则改动);
  return true;
}

/* 「去应用」按下去时走这里：把框里的东西收回内存 → 落盘。
   返回 false = 没存上（护栏拦下 / 没服务）→ 登记留着，作者还能再试一次。 */
function 应用正则改动() {
  if (typeof REGEX_RULES === 'undefined' || !REGEX_RULES.length) return false;
  /* ① 简单模式那些「替换内容」框 —— 和「按这段改」同一套（打包 + 写回） */
  REGEX_RULES.forEach(function (r, i) {
    var 框 = document.querySelector('[data-r-rep="' + i + '"]');
    if (框 && r && typeof 打包 === 'function') {
      var 新 = 打包(框.value);
      if (新 !== r.replacement) { r.replacement = 新; delete r.fromLib }
    }
  });
  /* ② 详细模式那两个大框：收回内存（这一步不落盘） */
  if (typeof 收卡片改动 === 'function') 收卡片改动();
  /* ③ 落盘 —— 存的还是 STORE.saveRegex（护栏、同步格式那套一条都不会绕开） */
  if (typeof STORE === 'undefined' || typeof STORE.saveRegex !== 'function') return false;
  var 果 = STORE.saveRegex();
  if (果 && 果.then) return 果.then(function (d) { return !(d && d.ok === false) });
  return false;
}

/* ============================================================
   **存正则 —— 两道护栏，都是被真事故逼出来的。**
   ------------------------------------------------------------
   用户看到的报错：
     「这次提交会把「正则规则」从 3 项清成 0 项。
       确实要清空的话，请求里带 force: true。」

   那是**服务端**的护栏（以前真清空过一次，所以加了）。它挡住了，
   数据没丢 —— 但作者还是看到一个大红报错，而且**不知道该怎么办**。

   根因在客户端：`REGEX_RULES` 一进来就是 `[]`，真正的规则要等
   `/api/regex` 读回来才填上。要是**在读完之前**碰了任何一个会保存的
   控件（下拉条、按一下「按这段改」、打字…），发出去的就是那个空数组。

   所以这里加一道**客户端**的护栏：
     · 没读回来就不许存 —— 直接说清「还没读完，刷新一下」，
       而不是把一个空表发出去、再被服务端骂回来。
     · 服务端那道依旧保留（防的是别的 bug）。两道各管一层。

   另外：保存失败**不再往外抛**。以前是抛出去的，谁忘了 catch 就变成
   「异步错误（被 Promise 吞掉的那种）」那一整屏 —— 作者看不懂，
   而且会以为是卡坏了。现在改成右下角说一句 + 顶栏的保存状态变红。
   ============================================================ */
/* `等过了` 是内部的 —— 告诉它「这一回已经等过一次了，别再等」。
   ------------------------------------------------------------
   **这个参数是必须的，第一版漏了它，结果死循环。**
   我写测试的时候沙箱直接 OOM 崩了 —— 因为「读失败 + 已经 resolve 的 promise」
   这个组合下，等一次→还是没读到→再等一次…… 永远转下去。
   只等**真正还在飞**的那一次（正则载入中），而且只等一回。 */
/* ============================================================
   **正则一变，设定库那条格式规定就跟着变。**
   ------------------------------------------------------------
   用户：「而且正则变了，设定库里面添加的那个格式相关的词条也要随时跟着变」

   原来只有 4 条路会同步（挑占位 / 自动分 / 写进设定库 / 套样式）。
   剩下这些都**没同步**：

     · 改「替换成」       · 改这一节正文
     · 删规则             · 停用 / 启用
     · 挪顺序（节号会变）   · 改名
     · 底下的「保存全部」   · 「从卡里重读」

   一个一个补是能补，但**以后加一条新路径就会再漏一次**。
   （这次就是漏了六处才被看出来的。）

   所以挂到 **saveRegex** 上：所有改动路径最后都要保存，
   保存成功就顺带同步一次 —— 一条路都不用单独记。

   同步本身是幂等的（正文一样就不写盘），所以多调几次不要紧。
   也不用担心绕回来：`同步格式条目` 走的是 /api/update 和 /api/create，
   不会再回到 saveRegex。
   ============================================================ */
var 格式同步定时 = null;
var 格式同步在跑 = false;
function 安排同步格式() {
  if (typeof 同步格式条目 !== 'function') return;
  /* 打字那种连续改动静一下再同步 —— 不然每敲一个字就写一次设定库 */
  if (格式同步定时) clearTimeout(格式同步定时);
  格式同步定时 = setTimeout(function () {
    格式同步定时 = null;
    /* 防重入：同步里可能会再触发一次（比如建条目之后 renderRegex） */
    if (格式同步在跑) return;
    格式同步在跑 = true;
    try { 同步格式条目(function () { if (typeof renderRegex === 'function') renderRegex() }) }
    finally { setTimeout(function () { 格式同步在跑 = false }, 0) }
  }, 400);
}

STORE.saveRegex = function (强制, 等过了) {
  if (!STORE.live) return Promise.resolve({ ok: true });
  var 工程 = STORE.project, 仓 = STORE.vault;
  function 仍当前() { return STORE.live && STORE.project === 工程 && STORE.vault === 仓; }
  /* **还没读完 → 等它读完再存，不是拒掉。**
     ------------------------------------------------------------
     拒掉的话，作者在「载入那一瞬间」做的动作就**白做了** ——
     他会看到「没保存」，然后以为自己点错了。等他一下就好。 */
  if (!STORE.正则已读回来 && !等过了 && STORE.正则载入中 && STORE.正则载入 && STORE.正则载入.then) {
    var 等待 = STORE.正则载入;
    return 等待.then(function (回执) {
      if (!仍当前() || STORE.正则载入 !== 等待 || (回执 && 回执.ok === false)) return { ok: false, 因为: '正则读取未确认，请重新保存' };
      return STORE.saveRegex(强制, true);
    });
  }
  /* 等完了还是没有 → 那是真读失败，**这时候绝对不能存**
     （存出去就是那个空表，会把卡里的正则清掉）。说清为什么。 */
  if (!STORE.正则已读回来) {
    var 话 = STORE.正则读失败
      ? '正则读不回来（' + STORE.正则读失败 + '），这次没保存 —— 不然会把卡里的正则清掉。刷新页面再试。'
      : '正则还没从磁盘读回来，这次没保存（不然会把卡里的正则清掉）。刷新页面再试。';
    if (typeof 说一句 === 'function') 说一句(话);
    return Promise.resolve({ ok: false, 因为: 话 });
  }
  /* 强制：**只有「作者亲手删到空」那一条路**才传 true。
     别的地方一律不传 —— 那样服务端那道护栏就还是有用的。 */
  /* **写进卡里的是「占位换好了」的那一份。**
     不换的话，卡里留着 `{变量1}` 和 `getvar("{变量1}")` ——
     玩家看到光秃秃的 `{变量1}`，而 getvar 读不到这个变量。 */
  var 提交盘规则 = 出卡的规则(REGEX_RULES);
  var 体 = { rules: 提交盘规则, 格式手写: REGEX_格式手写, 工程: 工程, 仓: 仓 };
  /* 顺手提一句哪些槽还没挑（不拦，但说出来）。 */
  var 没挑 = [];
  REGEX_RULES.forEach(function (r) {
    if (r && r.enabled !== false) 没挑的槽(r).forEach(function (s) { 没挑.push((r.name || '未命名') + ' 的 ' + s) });
  });
  if (没挑.length && typeof 说一句 === 'function') {
    说一句('有 ' + 没挑.length + ' 个占位还没挑（' + 没挑.slice(0, 3).join('、') +
      '）—— 存进去了，但卡里会留着 {变量N} 这样的字样。在「占位」面板里点一下就好。');
  }
  var 提交前规则 = JSON.stringify(REGEX_RULES), 提交前手写 = REGEX_格式手写;
  if (强制) 体.force = true;
  return STORE.post('/api/regex', 体).then(function (d) {
    if (!仍当前()) return { ok: false, stale: true, 因为: '工程已切换' };
    if (!d || d.ok !== true || d.local) return { ok: false, 因为: '正则保存未经服务端确认' };
    if (Array.isArray(d.rules)) STORE.正则盘规则 = JSON.parse(JSON.stringify(d.rules));
    else if (d.rule && typeof d.rule === 'object') {
      var 盘规 = JSON.parse(JSON.stringify(d.rule));
      var 盘表 = Array.isArray(STORE.正则盘规则) ? STORE.正则盘规则.slice() : [];
      var 盘位 = -1;
      for (var 盘k = 0; 盘k < 盘表.length; 盘k++) {
        var 盘旧 = 盘表[盘k];
        if (盘旧 && (盘旧.id === 盘规.id || (盘规.fromApp !== undefined && 盘旧.fromApp === 盘规.fromApp))) { 盘位 = 盘k; break; }
      }
      if (盘位 >= 0) 盘表[盘位] = Object.assign({}, 盘表[盘位], 盘规);
      else 盘表.push(盘规);
      STORE.正则盘规则 = 盘表;
    } else {
      STORE.正则盘规则 = JSON.parse(JSON.stringify(提交盘规则));
    }
    /* 正则存住了 → 顺手把设定库那条格式规定也对齐 */
    /* **存住了 = 迁移那几条也落盘了。** 顶上那条「保存一次就落盘」
       就该收起来 —— 留着会让人以为还得再存一次。 */
    if (JSON.stringify(REGEX_RULES) !== 提交前规则 || REGEX_格式手写 !== 提交前手写) return d;
    REGEX_迁移了几条 = 0;
    安排同步格式();
    /* **存住了 = 这一页没有「只在框里 / 只在内存」的改动了** ——
       切页的时候不用再拦一下（待应用.js 那份登记清掉）。 */
    if (typeof 待应用 !== 'undefined' && 待应用) 待应用.清('regex');
    return d;
  }).catch(function (e) {
    var 因 = String((e && e.message) || e);
    /* ============================================================
       **服务端挡下来的时候，得告诉作者「多半是怎么回事」。**
       ------------------------------------------------------------
       最常见的一种：**这个页面开了很久**。
       页面打开时把当时那几条正则读进内存，之后在别处（另一个标签页、
       或者同一页上新建规则）改了，内存里这份就旧了 —— 再一保存，
       服务端看到的是「要把它清空」，于是挡下（对，就该挡）。

       但作者看到的是「从 3 项清成 0 项」这种话，不知道跟「开久了」有关。
       所以下面补一句能直接照做的。 */
    var 话 = '正则没存上：' + 因
    if (因.indexOf('清成 0') >= 0 || 因.indexOf('清空') >= 0) {
      话 += '。这通常是「这个页面开了很久、内存里那份过期了」—— 刷新一下页面（F5）再改，就不会了。'
    }
    if (typeof 说一句 === 'function') 说一句(话);
    return { ok: false, 因为: 话 };
  });
};

/* ---------------- 引擎：和 ElecKoi 的语义对齐 ---------------- */
function applyRegexRules(text, rules, target) {
  var out = String(text == null ? '' : text);
  var hits = [], problems = [];
  (rules || [])
    .filter(function (r) { return r && r.enabled !== false; })
    .slice()
    .sort(function (a, b) { return (a.order || 0) - (b.order || 0); })
    .forEach(function (r) {
      var tg = r.targets || [];
      if (target && tg.length && tg.indexOf(target) < 0) return;
      var re;
      /* 编译不出来要**报出来**，不能悄悄跳过 ——
         原来 `new RegExp('/…/s')` 不抛错（斜杠是合法字符），
         于是那 7 条正则一条都不命中，却一条「问题」都不报。 */
      /* **用 ElecKoi 那套编译**，不是我们宽松那套 ——
         「试一下」显示什么，进卡就是什么。见 `埃编译` 的注释。 */
      re = 埃编译(r.pattern || '');
      if (!re) { problems.push('「' + r.name + '」查找式不合法：括号、方括号或转义没配对'); return; }
      /* 不写 /…/g 就只替换第一处。要是这段文本里其实有好几处，
         作者多半是**忘了加 g** —— 说出来，别让预览悄悄替他决定。 */
      if (埃只管第一处(r.pattern) && re.test(out)) {
        re.lastIndex = 0;
        /* **用 match 数，不许用 split。**
           split 会把**捕获组**也塞进结果里 —— 带 (…) 的查找式会被数多一倍。
           （这个 bug 是测试抓出来的：只命中一处也吵。） */
        var 全 = String(out).match(new RegExp(re.source, 'g'));
        var 共几 = 全 ? 全.length : 0;
        if (共几 > 1) {
          problems.push('「' + r.name + '」这段文本里有 ' + 共几 + ' 处能命中，但查找式没写 /…/g ——' +
            ' ElecKoi 只会替换第一处。想让它们都变，把查找式写成 /' + String(re.source) + '/g');
        }
      }
      re.lastIndex = 0;
      var before = out;
      try { out = out.replace(re, 出替换(r)); }
      catch (e) { problems.push('「' + r.name + '」替换失败：' + e.message); return; }
      if (out !== before) hits.push(r.name || '(未命名)');
    });
  /* ============================================================
     **最后一步：解变量宏。**
     ------------------------------------------------------------
     照 ElecKoi 那一手 —— 它也是**整段**都过一遍：

       const transformed = transformWithRegexRules(...)
       const variableDisplayContent = this.compatibility.resolveVariableMacros(transformed, ...)

     所以 `{{get_message_variable::路径}}` 不光在替换串里管用，
     AI 正文里写了也管用。预览照做才不会两样。
     ============================================================ */
  if (typeof 解变量宏 === 'function') out = 解变量宏(out);
  /* ============================================================
     **兜底：还留着 EJS 就喊一声。**
     ------------------------------------------------------------
     显示链路上 ElecKoi **不执行** `<% %>`（那只用于 contentMode=ejs 的
     设定条目，是给 AI 读的）。留在这儿的东西会**原样出现在玩家眼前**。

     实测踩过：预设和「加变量」插的就是这个，玩家看到一串源码。
     所以只要渲染结果里还有 `<%`，就必须说出来。
     ============================================================ */
  if (typeof 有没解掉的EJS === 'function' && 有没解掉的EJS(out)) {
    problems.push('渲染结果里还有没解掉的 EJS（<% %>）—— ElecKoi 显示时**不会执行**它，玩家看到的就是那串源码。' +
      ' 换变量请用 {{get_message_variable::变量名}}（「加变量」按钮插的就是它）。');
  }
  return { output: out, hits: hits, problems: problems };
}

/* 只检查这一条，对应 RegexRuleTestResult.validationMessage */
function regexValidate(r) {
  if (!r.pattern) return '查找式是空的，什么都不会匹配';
  /* ============================================================
     **先说 ElecKoi 那一关，再说我们自己那一关。**
     ------------------------------------------------------------
     两关不是一回事：
       · ElecKoi 那关过不去 → **整张卡导不进去**（它的解码器直接抛）
       · 我们这关过不去   → 工作室里预览不出来，但卡可能还是能进

     所以先报更严重的。以前只查了我们这关，于是 `/foo/x`
     （它不认的正则标志）在页面上是绿的、导出也成功，
     拖进 ElecKoi 才报错 —— 作者根本不知道该改哪儿。

     规则逐字照它的 parseRegexPattern + supportedFlags（见 engine.js
     里 埃正则会拒 上面那段说明）。
     ============================================================ */
  if (typeof 埃正则会拒 === 'function') {
    var 埃 = 埃正则会拒(r);
    if (埃) return 埃;
  }
  if (typeof 埃正会静默失效 === 'function') {
    var 哑 = 埃正会静默失效(r);
    if (哑) return 哑;
  }
  /* **编译不出来就是不合法的。** 空串上面已经拦了，这里只管写法错。 */
  if (!编译正则(r.pattern, r.flags || 'g')) return '查找式不合法：括号、方括号或转义没配对';
  if ((r.replacement || '').indexOf('$') >= 0) return null;
  return null;
}

/* 打字时只重绘右下角那两块 —— 整页重绘会丢焦点 */
function rPreviewOnly() {
  var res = applyRegexRules(REGEX_TEST.input, REGEX_RULES, REGEX_TEST.target);
  var out = document.getElementById('r-out');
  if (out) out.textContent = res.output;
  var hits = document.getElementById('r-hits');
  if (hits) {
    hits.className = 'rhits' + (res.hits.length ? '' : ' dim');
    hits.textContent = res.hits.length ? ('命中了 ' + res.hits.length + ' 条：' + res.hits.join('、')) : '没有规则命中';
  }
  var pv = document.getElementById('r-preview');
    if (pv) {
      try {
        pv.__上次高 = 0
        pv.onload = function () { r预览撑(pv) }
        pv.srcdoc = r预览文档(res.output)
        setTimeout(function () { r预览撑(pv) }, 30)
      } catch (e) {}
    }
}

/* ---------------- 页面 ---------------- */
function newRule() {
  return {
    id: 'r' + Date.now().toString(36),
    name: '新规则',
    pattern: '',
    replacement: '',
    targets: ['AiOutput'],
    enabled: true,
    displayOnly: true,
    promptOnly: false,
    runOnEdit: false,
    order: REGEX_RULES.length
  };
}

/* ============================================================
   **样式下拉条 + 一键改替换。**
   ------------------------------------------------------------
   用户的要求（原话）：

     「正则产生的状态栏，能可视化并且给作者选择，至少 20 个吧，
       通过下拉条选择式样。用来替换的可以搞个预设，每次生成正则，
       都对应一个相应的预设替换词，但也可以让作者再每个正则的下面
       修改，给个方框，自己输入要替换的，一键修改这个正则。」

   所以每条规则底下有两样东西：
     ① **样式下拉条** —— 从库里挑一种（22 种状态栏 + 排版/素材/清理/卫生）
        选中就当场把这个正则的「查找 / 替换」换掉，**而且把配套的
        「输出格式规定」写进设定库**（没有那一条，AI 永远不写被匹配的原文，
        正则就是死的）。
     ② **替换内容的方框** —— 自己改，改完点「按这段改」才生效。

   为什么要有 ②：样式是模板，作者的卡名、字段名和模板不一样，
   一定要能改。而且改完得能看见结果 —— 右边「试一下」那块就是。
   ============================================================ */

/* 这条规则是从库里哪一条来的（下拉条要选中它） */
function 找出来源(r) {
  if (r.fromLib) {
    for (var i = 0; i < REGEX_LIB.length; i++) if (REGEX_LIB[i].id === r.fromLib) return i;
  }
  /* 没有 fromLib（老卡 / 手写的）—— 按 pattern + replacement 认一认 */
  for (var j = 0; j < REGEX_LIB.length; j++) {
    if (REGEX_LIB[j].pattern === r.pattern && REGEX_LIB[j].replacement === r.replacement) return j;
  }
  return -1;
}

/* ============================================================
   **改正则之前先记一笔 —— 好让「撤销」管得了正则。**
   ------------------------------------------------------------
   用户报的：「点了其他的，撤销怎么是灰色的。」

   查下来是这么回事：撤销栈里**只记设定条目**（改字段、新建、删除…），
   改正则从来不进去。所以只要作者在正则页干活，撤销就一直是灰的 ——
   哪怕刚点过「套样式」（那一下会换掉查找+替换+规则名三样东西）。

   套样式、按这段改、改这一节、删规则、挪顺序 —— 这些都是**一下改一大片**
   的动作，按错了没法回头最难受。所以先记快照。

   **打字不记。** 每敲一个字母记一次，撤销栈（60 条）立刻被冲干净，
   反而退不回真正想退的那一步。打字自己退格就行。
   ============================================================ */
function 正则改动前() {
  if (typeof STORE === 'undefined' || !STORE.push) return;
  STORE.push({ kind: 'regex', before: JSON.parse(JSON.stringify(REGEX_RULES)) });
}

/* ============================================================
   **把一条规则往上 / 往下挪一位。**
   ------------------------------------------------------------
   用户问的：「如果正则的位置显示有问题的话，怎么进行修改？」

   **顺序真的会影响结果** —— 正则是一条接一条跑的，前一条的输出
   就是后一条的输入。比如「删掉代码围栏」排在「状态栏渲染」前面，
   围栏先没了、状态栏就匹配不上；反过来就正常。

   原来界面上只有一个序号显示，**没法调**。现在每张卡片右边有 ↑↓。
   ============================================================ */
function 挪规则(i, 方) {
  var j = i + 方;
  if (i < 0 || j < 0 || i >= REGEX_RULES.length || j >= REGEX_RULES.length) return false;
  var 换 = REGEX_RULES[i];
  REGEX_RULES[i] = REGEX_RULES[j];
  REGEX_RULES[j] = 换;
  /* order 跟着重排一遍 —— 导出时按它写进卡里 */
  REGEX_RULES.forEach(function (r, k) { r.order = k });
  return true;
}

/* 下拉条：按 group 分组，把库里所有预设列出来 */
function 样式下拉(i, r) {
  var 现 = 找出来源(r);
  var h = '<label class="rfld rstyle-row"><span>样式</span>' +
    '<select class="rstyle" data-r-style="' + i + '">' +
    '<option value=""' + (现 < 0 ? ' selected' : '') + '>（自己写 / 不用样式）</option>';
  var 组序 = [], 组里 = {};
  REGEX_LIB.forEach(function (p, k) {
    var g = p.group || '其他';
    if (!组里[g]) { 组里[g] = []; 组序.push(g) }
    组里[g].push({ p: p, k: k });
  });
  组序.forEach(function (g) {
    h += '<optgroup label="' + esc(g) + '">';
    组里[g].forEach(function (x) {
      h += '<option value="' + x.k + '"' + (x.k === 现 ? ' selected' : '') + '>' + esc(x.p.name) + '</option>';
    });
    h += '</optgroup>';
  });
  h += '</select></label>';
  /* 选中之后会干什么，写清楚 —— 不然「怎么就改了」很突然 */
  h += '<div class="rstyle-note">选中一种，<b>查找和替换会被整套换掉</b>，' +
    '同时往设定库里补一条「输出格式规定」（AI 照着它写，正则才有东西可换）。</div>';
  return h;
}

/* 这条规则配套的格式条目在不在卡里 */
function 格式条目的标题() { return 格式条目名 }

function 有没有那条格式() { return !!找那一条格式() }

/* ============================================================
   **把「输出格式规定」写进设定库。**
   ------------------------------------------------------------
   这是用户点出来的最关键一环：

     「你没有设定库里面设定好每次 ai 输出的格式，你有正则也没用啊，没得替换。」

   **正则靠匹配 AI 吐出来的原文工作。** 卡里没有一条设定告诉 AI「每次都要写
   【状态】…【/状态】」，AI 就永远不写，正则永远不命中。

   所以套样式的时候，连带把这一条写进设定库：
     · 常驻（always）—— 每轮都在 AI 眼前，它才会照做
     · 正文里**用代码块圈出原文**，AI 照抄才不会变形
     · 同名已存在的就不重复建（改过一次之后再套样式，不会建出两条）
   ============================================================ */
/* ============================================================
   **格式规定那一半也要能看见、能改。**
   ------------------------------------------------------------
   用户的要求（原话）：

     「选好后，代码出现在显示界面，并且设定库自动出现格式设定，
       都能让作者看到代码，且能随时修改。」

   所以每条规则底下两块都能看能改：
     · 替换模板（上面那个方框）
     · **格式规定的正文**（下面这个方框）—— 就是进设定库那一条

   读的时候优先读**卡里那一条**（作者可能已经改过），没有才用预设里那份。
   ============================================================ */
/* 那一条在卡里（只有一条，按固定标题认） */
function 找那一条格式() {
  if (typeof CARD === 'undefined' || !CARD.entries) return null;
  var 有 = null;
  CARD.entries.forEach(function (e) { if (e.title === 格式条目名) 有 = e });
  return 有;
}

/* ============================================================
   **变量插座：卡里有哪些变量，列出来，点一下插进模板。**
   ------------------------------------------------------------
   用户的要求（原话）：

     「还要有变量输出的正则状态栏，能自行增加状态栏里面变量的正则。」

   模板本身能手改（上面那个方框），但 `getvar("名字")` 这种写法要作者
   自己敲、还得知道引号用哪半边 —— 容易错，错了还不报错，只是那格空白。
   所以把卡里已有的变量列出来，点一下插一行。

   插的是这个形状（和「状态栏 · 多变量面板」一致）：

     <div class="stbar-v-row"><b>名字</b><span><%= getvar("名字") %></span></div>

   插在**光标位置**，不是末尾 —— 作者可能想在中间加一行。
   ============================================================ */
function 变量插座(i) {
  var 单 = (typeof VARS !== 'undefined' && VARS.variables) ? VARS.variables : [];
  var h = '<div class="rvar">';
  h += '<div class="rvar-h">状态栏里加变量' +
    '<span>点一下插到光标那儿 —— 数值由变量自己填，AI 不用记</span></div>';
  if (!单.length) {
    h += '<div class="rvar-none">卡里还没有变量 —— 去<b>「变量」</b>那页建一个，再回来点它。</div>';
  } else {
    h += '<div class="rvar-chips">';
    单.forEach(function (v, k) {
      h += '<button class="rvar-chip" data-r-var="' + i + ':' + k + '" title="' +
        esc('点一下把「' + v.title + '」插进模板') + '">＋ ' + esc(v.title) + '</button>';
    });
    h += '</div>';
    h += '<div class="rvar-none">插进去之后<b>方框里能直接改</b> —— 名字、顺序、显示成什么样子，都行。</div>';
  }
  /* ============================================================
     **「重排」：这一块是按卡里的变量自动列行的。**
     ------------------------------------------------------------
     用户：「正则的多变量面板里面为什么也只允许两个变量出现？」
     那两条是**预设里手写的两行**。现在改成按卡里实际有几个变量展开，
     于是「加了新变量之后怎么办」就得有个入口 —— 就是这颗按钮。
     ============================================================ */
  if (typeof 用变量行吗 === 'function' && 用变量行吗(REGEX_RULES[i])) {
    h += '<div class="rvar-refresh">' +
      '<button class="rbtn tiny ghost" data-r-vars-re="' + i + '">按卡里的变量重排这几行</button>' +
      '<em>现在是 ' + 单.length + ' 行 —— 加减变量之后点一下</em></div>';
  }
  h += '</div>';
  return h;
}

/* 把一行变量模板插进第 i 条规则的替换框 */
function 插变量(i, k) {
  var 单 = (typeof VARS !== 'undefined' && VARS.variables) ? VARS.variables : [];
  var v = 单[k];
  if (!v) return;
  var 框 = document.querySelector('[data-r-rep="' + i + '"]');
  if (!框) return;
  /* **插入的是 ElecKoi 认的那条宏，不是 EJS。**
     ------------------------------------------------------------
     EJS（`<% %>`）在**显示链路**上根本不执行 ——
     玩家会看到那串源码，一个字都不换。见 `解变量宏` 上面那段说明。

     路径**带上对象名**（变量在对象里的话）——
     ElecKoi 是按 `对象名.变量名` 取值，只写变量名取不到。 */
  var 路 = (typeof 变量路径 === 'function') ? 变量路径(v) : v.title;
  var 行 = '<div class="stbar-v-row"><b>' + v.title + '</b><span>{{get_message_variable::' + 路 + '}}</span></div>';
  /* 用框里**当前**的内容做底 —— 作者可能已经手改过，不能拿内存里那份盖掉他 */
  var 现 = 框.value;
  var 头 = 框.selectionStart, 尾 = 框.selectionEnd;
  if (typeof 头 === 'number' && typeof 尾 === 'number' && 头 <= 尾) {
    框.value = 现.slice(0, 头) + 行 + 现.slice(尾);
    框.selectionStart = 框.selectionEnd = 头 + 行.length;
  } else {
    框.value = 现 + 行;
  }
  /* **套壳进内存、只刷预览。** 和手打那条路一样 —— 存盘交给「按这段改」。 */
  if (REGEX_RULES[i]) REGEX_RULES[i].replacement = 打包(框.value);
  if (typeof rPreviewOnly === 'function') rPreviewOnly();
  if (typeof 说一句 === 'function') 说一句('插了一行「' + v.title + '」—— 插完记得点「按这段改」');
  if (框.focus) 框.focus();
}

/* 这一节的正文：作者改过就用改过的，没改过用预设里那份 */
function 读格式正文(r) {
  if (r && r.格式正文) return String(r.格式正文);
  var k = 找出来源(r);
  if (k < 0) return '';
  var p = REGEX_LIB[k];
  return (p && p.格式 && p.格式.正文) || '';
}

/* ============================================================
   **改某一节的正文。**
   ------------------------------------------------------------
   存到**那条规则自己身上**（`r.格式正文`），再同步总的那一条。

   为什么要存在规则上而不是直接改那一条设定：
   总的那一条是**拼**出来的 —— 直接改它，下次任何一条规则变动
   都会把它冲掉，作者的修改就白费了。

   存在规则上 = 改的是「源头」，拼出来的结果永远是一致的。
   ============================================================ */
function 存格式(r, 正文, 回调) {
  if (!r) { if (回调) 回调(null, '这条规则没了'); return }
  正则改动前();
  r.格式正文 = String(正文 == null ? '' : 正文);
  if (typeof STORE !== 'undefined' && STORE.saveRegex) STORE.saveRegex();
  同步格式条目(回调);
}

/* 这一节在总表里叫什么名字 */
function 格式小节标题(r) {
  var k = 找出来源(r);
  if (k >= 0 && REGEX_LIB[k] && REGEX_LIB[k].格式) return REGEX_LIB[k].格式.标题;
  return (r && r.name) ? r.name : '（未命名）';
}

/* ============================================================
   **哪几条规则要 AI 写东西。**
   ------------------------------------------------------------
   判据：启用了，而且「改过正文」或者「来源预设带格式」。

   清理/卫生那几类（删掉 script、压缩空行……）**不带格式** ——
   它们只是把 AI 多吐的东西删掉，不需要 AI 额外写什么。
   所以它们不会进总表，也不会互相打架。
   ============================================================ */
/* 这一条规则要不要 AI 写东西（清理/卫生类的不需要） */
function 这条带格式(r) {
  if (!r) return false;
  if (r.格式正文) return true;
  var k = 找出来源(r);
  return k >= 0 && !!(REGEX_LIB[k] && REGEX_LIB[k].格式);
}

/* ============================================================
   **应用页来的那一节。**
   ------------------------------------------------------------
   应用页（apps.js）里**每一条也能带一节格式规定** ——
   和正则页那些规则**共用同一条设定条目**（下面 拼格式正文自动 合在一起）。

   用户的要求（原话）：

     「在应用页添加了状态面板或者场景切换等正则后，自动产生并有关格式的
       设定库词条，与正则那边相同，渲染，显示都要相同，都可以随时自行更改」

   **为什么要单独在这儿收：**
   应用页导出的规则也躺在 REGEX_RULES 里。两边都算的话，
   同一节会在总表里**出现两次**，AI 看到两条一样的硬要求。
   所以：应用页导出的规则一律带 `fromApp` 标记，
   带格式的规则() 跳过它们，改由这儿收 —— **一句话说一次。**
   ============================================================ */
function 带格式的应用() {
  try {
    if (typeof APPS === 'undefined' || !APPS || !APPS.items) return []
    return APPS.items.filter(function (a) {
      if (!a || a.开 === false) return false
      /* ============================================================
         **判据要用「这一条实际的格式」，不是「作者手写过的那份」。**
         ------------------------------------------------------------
         用户报的：

           「应用页点更新到卡里，也应该自动生成格式的词条啊？怎么什么都没有。」
           「同样是应用页，点了保存到设定库，也没有保存。」

         根因就在这一行。原来读的是 `a.格式正文` —— 那个字段
         **只有作者手写过才有值**。而绝大多数应用是「跟模板自动走」的，
         `a.格式正文` 是空串 → 这条被当成「没有格式」剔掉：

           · 设定库里那条「输出格式规定」**压根建不出来**
           · 应用自己那一节也不出现在总表里
           · 「保存到设定库」跟着没反应 —— 它走的就是这条同步路
             （拼出来是空的 → 判定「没有正则需要 AI 写东西」→ 直接返回）

         实测（改之前，一张真卡）：

           应用带格式(a)        → true      ← 应用页那边说「有」
           带格式的应用().length → 0        ← 这儿说「没有」，两边打架
           设定库里那条          → 没建出来

         **同一件事有两个判据，就是这个下场**（见 E-101）。
         现在两边都读 `读应用格式` —— 一份说法。
         ============================================================ */
      if (typeof 读应用格式 === 'function') {
        try { return !!String(读应用格式(a) || '').trim() } catch (e) {}
      }
      return !!String(a.格式正文 || '').trim()
    })
  } catch (e) { return [] }
}

/* 这一节在总表里叫什么名字（应用页那一条） */
function 应用小节标题(a) {
  var 有 = String((a && a.格式标题) || '').trim()
  if (有) return 有
  var 名 = String((a && a.标题) || '').trim()
  return 名 ? ('应用页 · ' + 名) : '应用页'
}

function 带格式的规则() {
  return REGEX_RULES.filter(function (r) {
    if (r.enabled === false) return false
    /* **应用页来的不算在这儿。** 它们的格式由应用那条自己带着 ——
       算两遍的话总表里同一节会出现两次（见上面 带格式的应用）。 */
    if (r.fromApp) return false
    if (r.格式正文) return true
    var k = 找出来源(r)
    return k >= 0 && !!(REGEX_LIB[k] && REGEX_LIB[k].格式)
  })
}

/* ============================================================
   **把所有这些拼成一条正文。**
   ------------------------------------------------------------
   一条条并列，各自说清「什么时候写、原文长什么样」。
   开头那句总纲是给 AI 看的 —— 它得知道这一条是硬要求。
   ============================================================ */
/* **手写那一份优先。** 作者在详细模式整条改过，就以他写的为准 ——
   自动拼出来的那份不再覆盖它。（拼格式正文自动 是纯自动那份，
   保存时拿它判断作者到底改没改。） */
function 拼格式正文() {
  if (REGEX_格式手写) return REGEX_格式手写;
  return 拼格式正文自动();
}
function 拼格式正文自动() {
  var 们 = 带格式的规则()
  var 应用们 = 带格式的应用()
  if (!们.length && !应用们.length) return ''
  var 块 = []
  块.push('按触发条件使用下列格式；本轮未发生的变化省略。', '')
  var 序 = 0
  们.forEach(function (r) {
    序 += 1
    块.push('---')
    块.push('')
    块.push('### ' + 序 + '. ' + 格式小节标题(r))
    块.push('')
    /* **套上占位表** —— 进设定库的必须是填好的，不能带 `{变量1}` 这种字样，
       不然 AI 会照着抄。模板本身留在规则上，面板才能一直列出有哪些槽。 */
    块.push(应用占位(读格式正文(r), r.占位))
    块.push('')
  })
  /* ============================================================
     **应用页那几节排在后面。**
     ------------------------------------------------------------
     理由和它们导出的正则排在最后一样：应用是**接在**正文之后显示的，
     先讲「正文里要写什么」，再讲「末尾那个面板配合什么」。
     （用户要求「与正则那边相同，渲染，显示都要相同」——
       所以编号是接着数的，标题样式也一模一样，不另起一套。）
     ============================================================ */
  应用们.forEach(function (a) {
    序 += 1
    块.push('---')
    块.push('')
    块.push('### ' + 序 + '. ' + 应用小节标题(a))
    块.push('')
    /* **这儿也读同一份** —— 不然「收进来了」但正文是空的，一样没内容。 */
    var 这节 = (typeof 读应用格式 === 'function') ? 读应用格式(a) : String(a.格式正文 || '')
    块.push(应用占位(String(这节 || ''), a.占位))
    块.push('')
  })
  return 块.join(String.fromCharCode(10)).trim()
}

/* 把总表那条建出来 / 更新成最新的。**卡里只会有这一条。** */
/* 「say 对话协议 + 立绘映射」那一节由 演出素材.js 生成（导图里有演出才有）。
   挂在这里而不是拼格式正文里：拼格式正文是「正则 / 应用页拼出来的那一份」的
   纯口径（别处拿它做比较），演出这一节是导图派生的，加在最后、跟着一起写盘。 */
function 演出附文本() {
  try {
    if (typeof 演出素材 === 'undefined' || !演出素材 || typeof 演出素材.格式节 !== 'function') return '';
    var 是G = (演出素材 && typeof 演出素材.是否GAL === 'function') ? !!演出素材.是否GAL() : ((typeof 是GAL卡 === 'function') ? 是GAL卡() : false);
    return String(演出素材.格式节(是G, (typeof STORY !== 'undefined' && STORY) ? STORY.图 : null) || '');
  } catch (e) { return '' }
}
/* 人物词条与标签那一节（2026-10-21 夜）。
   **普通卡也写**：人物词条格式两种卡共用（只有 <演法> 分卡型）。
   标签库从卡里现读 —— 抄进公共文档的话，每张卡的词表都会对不上。 */
function 人物附文本() {
  try {
    if (typeof 人物词条规范 === 'undefined' || !人物词条规范 || typeof 人物词条规范.格式附文本 !== 'function') return '';
    var 是G = false;
    try { 是G = (typeof 是GAL卡 === 'function') ? !!是GAL卡() : false } catch (e) { 是G = false }
    var 库 = [];
    try { 库 = 人物词条规范.标签库(null) || [] } catch (e) { 库 = [] }
    return String(人物词条规范.格式附文本(是G ? 'galgame' : '普通卡', 库) || '');
  } catch (e) { return '' }
}
/* ============================================================
   **拼格式正文全自动**（R6 · 2026-10-26）
   ------------------------------------------------------------
   落盘的那条笔记不是「只有正则拼出来的那段」：
     body = 拼格式正文() + 演出节 + 人物节
   而 `拼格式正文自动()` **只含第一段**。

   所以「拿 body 和 拼格式正文自动() 比，不等就当作者手改过」
   → **恒不等**（人物节只要人物词条规范在就非空）→ 任何卡点一次「从卡里重读」
   就被判成手写 → 之后改正则，格式词条再也不跟着变。
   **这比它修的那个 bug 更糟**：那个只丢一次手改，这个会把自动同步永久锁死。

   这个函数给「比对」一个**干净卡能判等**的基准（顺带解决「点两次长一份」：
   判等成立就不会采纳，采纳时再剥尾）。**不改 `拼格式正文()` 本身的口径**
   （手写优先那一条原样保留）。
   ============================================================ */
function 拼格式正文全自动() {
  var 正文 = 拼格式正文自动();
  var 演 = 演出附文本();
  if (演) 正文 = 正文 ? (正文 + String.fromCharCode(10) + String.fromCharCode(10) + 演) : 演;
  var 人 = 人物附文本();
  if (人 && 正文) 正文 = 正文 + String.fromCharCode(10) + String.fromCharCode(10) + 人;
  return 正文;
}
try { if (typeof window !== 'undefined') window.拼格式正文全自动 = 拼格式正文全自动 } catch (e) {}

/* ============================================================
   **判定：卡里那条 body 是不是作者手改过的**（R6-a2 · 2026-10-26）
   ------------------------------------------------------------
   为什么抽成函数：这段判断原来写在 app.js 的事件处理器里，**没法测**。
   抽出来之后 `_devcheck/格式手写.mjs` 能直接喂四种卡（干净 / 真手改 /
   只多一句 / 空），看它返回什么 —— 这正是 a2 那个"恒不等"唯一能被钉住的地方。

   口径必须和 `同步格式条目` 完全一致：
     基准 = `拼格式正文全自动()`（自动 + 演出节 + 人物节）
     body === 基准  → 返回 ''（不是手写，同步照常）
     body ≠ 基准    → 剥掉尾部的演出/人物两节，剩下的当手写
     基准拿不到     → 返回 ''（保守：不知道就不动，宁可这次不救也不锁死同步）
   ============================================================ */
function 判定格式手写(body) {
  var 全 = '';
  try { 全 = String(拼格式正文全自动() || '').trim() } catch (e) { 全 = '' }
  var 里 = String(body == null ? '' : body).trim();
  if (!里) return '';
  if (!全) return '';
  if (里 === 全) return '';
  var 只 = 里;
  var 尾们 = [];
  try { if (typeof 演出附文本 === 'function') 尾们.push(演出附文本()) } catch (e) {}
  try { if (typeof 人物附文本 === 'function') 尾们.push(人物附文本()) } catch (e) {}
  /* ============================================================
     **剥尾要「剥到不动为止」，不能只扫一遍**（2026-10-26 审计抓到）
     ------------------------------------------------------------
     落盘的尾部顺序是 自动 → 演出 → 人物，而这里推的顺序是 [演出, 人物]。
     只扫一遍的话：先拿「演出」比，末尾是「人物」→ 不匹配跳过；
     再剥掉「人物」，forEach 不回头，「演出」就留在里面被当成手写。
     → **有演出的卡，每点一次「从卡里重读」就多粘一节「演出」，无上限。**

     这个 bug 是我把 13:17 那段（顺序对的）抽成函数时换了两条 push 造成的。
     现在改成循环剥到没有变化为止：不管顺序、不管将来加第三节，都剥得干净。
     ============================================================ */
  var 动了 = true, 轮 = 0;
  while (动了 && 轮++ < 8) {
    动了 = false;
    尾们.forEach(function (段) {
      var t = String(段 || '').trim();
      if (!t || 只.length < t.length) return;
      if (只.slice(-t.length) === t) {
        只 = 只.slice(0, 只.length - t.length).replace(/\s+$/, '');
        动了 = true;
      }
    });
  }
  return 只.trim();
}
try { if (typeof window !== 'undefined') window.判定格式手写 = 判定格式手写 } catch (e) {}

/* ============================================================
   **排队期间「还是不是同一个工作区」**
   ------------------------------------------------------------
   队列是按顺序排的，可等它排到时，作者可能已经切了工程、整张卡也换了：
     · STORE 对象换了（后端重连 / 面板重载）
     · STORE.project / STORE.vault 换了（切了工程）
     · CARD 这个对象换了（重读成另一张卡）
     · CARDINFO 换了（卡信息跟着换卡一起换）
   这几样都按**对象身份**比 —— 不比里面的字段，因为字段本来就会被
   同步自己改（`STORE.create` 会往 `CARD.entries` 里加一条，但那还是
   同一个 `CARD`，不算换了上下文）。
   **它只保证本函数不会把结果写进新上下文**，挡不住后端自己的并发写入 ——
   那是另一层的事，别在这声称能挡住。
   ============================================================ */
function 取格式同步上下文() {
  return {
    store: typeof STORE !== 'undefined' ? STORE : null,
    project: (typeof STORE !== 'undefined' && STORE) ? STORE.project : '',
    vault: (typeof STORE !== 'undefined' && STORE) ? STORE.vault : '',
    card: typeof CARD !== 'undefined' ? CARD : null,
    cardinfo: typeof CARDINFO !== 'undefined' ? CARDINFO : null
  };
}
function 格式同步上下文仍当前(原) {
  if (!原) return false;
  var 现 = 取格式同步上下文();
  return 现.store === 原.store && 现.project === 原.project &&
    现.vault === 原.vault && 现.card === 原.card && 现.cardinfo === 原.cardinfo;
}

var 格式同步队尾 = Promise.resolve();
function 同步格式条目(回调) {
  var 发起时 = 取格式同步上下文();
  var 本次 = 格式同步队尾.then(function () { return new Promise(function (完成) {
    var 已回 = false;
    var 收回 = function (条目, 说明, 成功) {
      if (已回) return;
      已回 = true;
      完成({ ok: 成功 === true, 条目: 条目 || null, 说明: 说明 || '' });
      if (回调) 回调(条目, 说明, 成功 === true);
    };
    try {
      if (!格式同步上下文仍当前(发起时)) throw new Error('工程或卡已变化，请在当前工程重新同步格式');
      同步格式条目执行(收回);
    }
    catch (error) { 收回(null, String((error && error.message) || error)); }
  }); });
  格式同步队尾 = 本次.catch(function () {});
  return 本次;
}

function 同步格式条目执行(回调) {
  if (STORE.live && (STORE.应用读失败 || STORE.应用载入)) {
    if (回调) 回调(null,'页面效果尚未读回，输出格式未改动。');
    return;
  }
  if (typeof 页面效果有待确认 === 'function' && 页面效果有待确认()) {
    if (回调) 回调(null,'页面效果还有未保存的改动，输出格式未改动。');
    return;
  }
  /* 发起时把上下文抄一份：后面两个异步响应回来时，要凭这一份判断
     当前还是不是同一张卡、同一个工程（详见 `取格式同步上下文` 的说明）。 */
  var 发起时 = 取格式同步上下文();
  var 正文 = 拼格式正文();
  var 演 = 演出附文本();
  if (演) 正文 = 正文 ? (正文 + String.fromCharCode(10) + String.fromCharCode(10) + 演) : 演;
  /* 人物词条与标签那一节（2026-10-21 夜，用户：「设定库的格式词条里面，
     也要添加标签的书写格式，全部统一」）。
     和演出那节同一个位置、同一个道理：它由卡型 + 本卡标签库派生，
     不是正则拼出来的，所以不进 `拼格式正文`（那个函数的口径还要用来跟手写比对）。 */
  var 人 = 人物附文本();
  /* **只在「已经有东西要 AI 写」时才附**。
     一张卡一条正则都没有时，那条「输出格式规定」本来就不该存在
     （tests/00-all.js「一条规则都没有时不该拼出东西」盯的就是这个）——
     这里跟着它走，不要因为多了一节人物格式就把空壳又建回来。 */
  if (人 && 正文) 正文 = 正文 + String.fromCharCode(10) + String.fromCharCode(10) + 人;
  var 有 = 找那一条格式();
  /* ============================================================
     **一条都不需要的时候，把那条也撤掉 —— 不能留一份过时的。**
     ------------------------------------------------------------
     原来这里是「不建，但留着」。留着的后果很实在：
     作者把规则删了，设定库里那条还在叫 AI「每轮都要写【状态】」——
     可已经没有正则去渲染它了，**玩家看到的是光秃秃的【状态】原文**。

     （用户：「正则变了，设定库里面添加的那个格式相关的词条也要随时跟着变」）

     **硬护栏：先确认正则读回来了。**
     规则还没载入时 `REGEX_RULES` 是空的，`拼格式正文()` 自然也是空的 ——
     不看这个就会在页面刚打开那一瞬间把人家的格式条目删掉。
     宁可这次不动，也不能误删。
     ============================================================ */
  /* ============================================================
     **读回齐了没有 —— 不齐就只建不覆盖**（recon 方案 · 2026-10-26）
     ------------------------------------------------------------
     现有那两道 `if (!正文 && !正则已读回来)` 写在 `if (!正文)` **里面**，
     而 `正文` 只要演出节有内容就非空（普通卡模板一确定，演出节必非空）——
     于是护栏整段被跳过，**在最常见的路径上永远不触发**。

     两条现实路径：
       E  ：手写还没读回     → 正文(=自动) 覆盖手写 body
       F-c：正则还没读回 + 演出节非空 → 正文(=只剩演出) 覆盖任何 body
     F-c 最刁：页面刚开、`/api/regex` 还没回来就发生，
     **不需要作者做任何操作**，body 就被换成「只剩演出节」，作者写的全丢。

     所以闸门放到 `if (!正文)` **之前**：三样都读齐了才准覆盖；
     不齐时**有条目就不动**（没条目照常往下走，首次建条不受影响）。

     读失败也保持「不齐」—— 同步幂等可以下次再来，覆盖不可逆。
     ============================================================ */
  var 读回齐 = (typeof STORE !== 'undefined') &&
    !!STORE.手写已读回来 && !!STORE.正则已读回来 && !!STORE.应用已读回来;
  if (!读回齐 && 找那一条格式()) {
    if (回调) 回调(null, '还有东西没从磁盘读回来 —— 这次先不动那条（免得把作者写的顶掉）');
    return;
  }

  if (!正文) {
    /* ============================================================
       **没读回来 → 一个字都别动。**
       ------------------------------------------------------------
       规则还没载入时 `REGEX_RULES` 是空的，`拼格式正文()` 自然也是空的 ——
       不看这个就会在页面刚打开那一瞬间把人家的格式条目删掉。

       **两样都得读回来**：正则要（REGEX_RULES），应用页也要（APPS）——
       少一样，拼出来的正文就是缺的，一同步就把缺的那几节从设定库里抹掉。
       宁可这次不动，也不能误删。
       ============================================================ */
    if (typeof STORE === 'undefined' || !STORE.正则已读回来) {
      if (回调) 回调(null, '正则还没从磁盘读回来，先不动设定库那条')
      return
    }
    if (!STORE.应用已读回来) {
      if (回调) 回调(null, '应用页还没从磁盘读回来，先不动设定库那条')
      return
    }
    if (!有) { if (回调) 回调(null, '没有正则需要 AI 写东西', true); return }
    /* 真有规则、只是都不需要 AI 写东西了 → 撤掉那条 */
    if (!STORE.live || typeof STORE.post !== 'function') {
      if (回调) 回调(null, '现在没有正则需要 AI 写东西 —— 那条「' + 格式条目名 + '」留在那儿了，要删就删');
      return;
    }
    var 撤前 = JSON.parse(JSON.stringify(有));
    Promise.resolve(STORE.post('/api/delete', { short: 有.short })).then(function (结果) {
      if (!结果 || !结果.ok || 结果.local) throw new Error('格式条目没有从工程撤下');
      if (!格式同步上下文仍当前(发起时)) throw new Error('工程或卡已变化，请重新读取格式');
      if (typeof CARD !== 'undefined' && CARD.entries) CARD.entries = CARD.entries.filter(function (e) { return e.short !== 有.short });
      if (typeof STORE.push === 'function') STORE.push({ kind: 'delete', entry: 撤前 });
      if (typeof STATE !== 'undefined' && STATE.selected === 有.short) STATE.selected = CARD.entries.length ? CARD.entries[0].short : '';
      if (typeof render === 'function') render();
      if (回调) 回调(null, '正则改成不需要 AI 写格式了 —— 设定库里那条「' + 格式条目名 + '」也撤掉了', true);
    }).catch(function (err) { if (回调) 回调(null, String((err && err.message) || err)); });
    return;
  }
  var 收 = function (e, 话) {
    /* **过时回调别动新的工作区** —— 队里排到的可能已经是另一张卡了。
       这一条只守 `STATE`（本函数自己的写入）；后端那边发生了什么，
       这里不假装知道，也不声称能拦住。 */
    if (!格式同步上下文仍当前(发起时)) {
      if (回调) 回调(null, '工程或卡已变化，这次同步结果没有应用到当前界面');
      return;
    }
    if (回调) 回调(e, 话, !!e);
  };
  if (有) {
    /* 2026-10-27 核对：这里**不需要再加保险**。
       作者报过「设定库直改正文会被同步覆盖」，那条已经由 `REGEX_格式手写`
       （手写 = 整条接管，自动段不再刷新）+ `判定采纳` 一起解决了 ——
       门禁 `_devcheck/格式手写.mjs` 28 项全过，其中就有
       「c 直改 · 设定库直改 → 判定采纳 → 同步后手改还在（不被自动版顶掉）」。
       我曾在这里加过一份 `localStorage` 的上次自动副本，核对后撤掉了：
       两层状态容易打架，而现有一层的判据更准（它知道"是不是手写态"）。 */
    if (String(有.body || '') === 正文) { 收(有, '已经是最新的'); return }
    if (typeof STORE === 'undefined' || !STORE.save) { 收(null, '存不了（离线）'); return }
    Promise.resolve(STORE.save(有.short, { body: 正文 })).then(function (结果) {
      if (!结果 || !结果.ok || 结果.local) throw new Error('格式条目没有保存到工程');
      if (!格式同步上下文仍当前(发起时)) throw new Error('工程或卡已变化，请重新读取格式');
      有.body = 正文;
      收(有, '');
    }).catch(function (err) { 收(null, String((err && err.message) || err)); });
    return;
  }
  if (typeof STORE === 'undefined' || !STORE.create) { 收(null, '存不了（离线）'); return }
  STORE.create('concept', 'code', {
    title: 格式条目名,
    digest: 'AI 每轮照着写的输出格式（自动维护、别手改；正则靠它才有东西可换）',
    body: 正文,
    flags: ['always', 'public'],
    importance: 5,
    aliases: []
  }, /* 不记撤销 */ true, null, true).then(function (e) { 收(e, '') }).catch(function (err) { 收(null, String((err && err.message) || err)) });
}

/* ============================================================
   **同步「输出格式规定」那一条 —— 卡里只有一条，所有正则共用。**
   ------------------------------------------------------------
   用户点出来的（这是关键）：

     「加入多个正则，设定库的格式不能分开放放在不同设定库，
       要放在同一个设定库内并且融洽……
       不然两个设定库的格式冲突了怎么办，
       就是让其在同一个词条内。」

   他说得完全对，而且原来的做法**必然会冲突**：
   每条预设自带一个标题（「输出格式 · 数值状态栏」这种），
   于是作者套三种状态栏 → 建出**三条**「每次回复都要带这一段」。
   AI 看到三条互相矛盾的硬要求，写哪个都可能、也可能都写。

   现在只有一条，正文由所有「要 AI 写东西」的规则**拼**出来：

     ## 1. 状态栏 · 进度条
     ## 2. 场景条
     ## 3. 选项列表

   一条条并列，互不打架 —— 这就是「融洽」。
   想改某一节就去正则页改那条规则下面的框，这条会自动跟着变。
   ============================================================ */
function 建格式条目(r, 回调) { 同步格式条目(回调) }
try { if (typeof window !== 'undefined') window.演出附文本 = 演出附文本; } catch (e) {}

function 套样式(i, libIndex) {
  var r = REGEX_RULES[i];
  if (!r) return;
  正则改动前();
  if (libIndex === '' || libIndex === null || libIndex === undefined) {
    /* 选了「自己写」—— 只把来源标记清掉，内容一个字都不动 */
    delete r.fromLib;
    STORE.saveRegex && STORE.saveRegex();
    renderRegex();
    return;
  }
  var p = REGEX_LIB[parseInt(libIndex, 10)];
  if (!p) return;
  r.pattern = p.pattern;
  r.replacement = p.replacement;
  r.name = p.name;
  r.fromLib = p.id;
  /* **换样式 = 换一整节正文。** 上一节改过的东西跟着走 ——
     不清掉的话，节标题换成新的、正文还是旧的，对不上。 */
  delete r.格式正文;
  /* 先按卡里现成的东西自动分一份，作者再在面板上改。
     不分的话，进卡里就是 `{变量1}` 这种字样 —— AI 真会照着抄。 */
  /* **先把「一个变量一行」按卡里展开。**
     放在 `自动分占位` 前面 —— 展开之后路径就写死了，不留槽。 */
  按卡展开变量行(r);
  自动分占位(r);
  if (p.targets) r.targets = p.targets.slice();
  if (typeof p.displayOnly === 'boolean') r.displayOnly = p.displayOnly;
  if (typeof STORE.saveRegex === 'function') STORE.saveRegex();
  else if (typeof rPush === 'function') { /* 老路子：整表存 */ }
  /* 配套的格式规定 —— **这是「有正则也没用」那一半的解药** */
  建格式条目(r, function (e, 话) {
    renderRegex();
    if (typeof 说一句 === 'function') {
      if (e) 说一句('套上「' + p.name + '」—— 设定库那条「' + e.title + '」也更新了（所有正则共用这一条，不会互相打架）');
      else if (话) 说一句('套上「' + p.name + '」了，但设定库那条没更新：' + 话);
      else 说一句('套上「' + p.name + '」' + (话 ? '（' + 话 + '）' : ''));
    }
  });
}

/* 「按这段改」—— 把方框里的内容写回这条规则 */
function 改替换(i) {
  var r = REGEX_RULES[i];
  if (!r) return;
  正则改动前();
  var 框 = document.querySelector('[data-r-rep="' + i + '"]');
  if (!框) return;
  /* **把自己写的这段套上样式壳。**
     作者写的是 `<div class="stbar">…</div>`（干净模板），
     而进卡里必须自带 CSS —— 不然 ElecKoi 那边是个光板 div。
     已经有壳的话 打包() 不会再套一层（幂等）。 */
  r.replacement = 打包(框.value);
  /* 自己改过之后就不再算「库里那一条」了 —— 下拉条要退回「自己写」 */
  delete r.fromLib;
  /* **提示要跟着保存结果走。**
     不这样的话，保存被护栏拦下（「还没读回来，没保存」）之后，
     下面那句「改好了」会把它盖掉 —— 作者以为存上了，其实没有。 */
  renderRegex();
  var 果 = (typeof STORE.saveRegex === 'function') ? STORE.saveRegex() : null;
  if (果 && 果.then) {
    果.then(function (x) {
      if (x && x.ok === false) return   /* 护栏已经说过话了，别再盖 */
      if (typeof 说一句 === 'function') 说一句('这条规则改好了 —— 右边「试一下」能看见效果');
    });
  } else if (typeof 说一句 === 'function') {
    说一句('这条规则改好了 —— 右边「试一下」能看见效果');
  }
}

/* ============================================================
   **把那一大坨 `<style>` 换成一行提示。**
   ------------------------------------------------------------
   替换串自带 3.6KB 的 CSS（为了 ElecKoi 那边也有样式）。
   但「改完的文本」这一格是给作者**读**的 —— 让 3.6KB 的 CSS
   把真正的模板挤到屏幕外面去，就成了噪音。

   「渲染出来长什么样」那一格**不剥** —— 那边就是要看真的效果。
   ============================================================ */
function 去样式壳(s) {
  return String(s == null ? '' : s).replace(/<style>[\s\S]*?<\/style>/g,
    '/* ← 这里有一份状态栏样式（约 3.6KB），替你折叠了 —— 渲染预览里能看 */');
}

/* ============================================================
   **卡里现在有哪些变量 / 哪些词条。**
   ------------------------------------------------------------
   两个都做一次「兜底」：卡还没读出来、字段形状不对的时候
   宁可少列几个，也不要让整页炸掉。
   ============================================================ */
function 卡里变量() {
  try {
    var 单 = (typeof VARS !== 'undefined' && VARS && VARS.variables) ? VARS.variables : [];
    return 单.filter(function (v) { return v && v.title && v.enabled !== false });
  } catch (e) { return [] }
}

/* 列出来的词条上限。**卡大起来可能几百条** —— 全画成按钮会卡，
   而且作者也挑不过来。按「重要程度」排，前面 40 条够了；
   剩下多少条会写明，作者知道被藏了多少。 */
var 词条上限 = 40;
function 卡里词条() {
  try {
    var 单 = (typeof CARD !== 'undefined' && CARD && CARD.entries) ? CARD.entries.slice() : [];
    /* 要 AI 写东西的那种排前面（那才是排练时最该看的） */
    var 带格式的题 = {};
    REGEX_RULES.forEach(function (r) { if (这条带格式(r)) 带格式的题[r.name] = true });
    单.sort(function (a, b) {
      var a大 = (带格式的题[a.title] ? 1 : 0), b大 = (带格式的题[b.title] ? 1 : 0);
      if (a大 !== b大) return b大 - a大;
      return (Number(b.importance) || 0) - (Number(a.importance) || 0);
    });
    return 单;
  } catch (e) { return [] }
}

/* ============================================================
   **占位：让示例里的东西真的是「你这张卡的」。**
   ------------------------------------------------------------
   用户点出来的：

     「某些示例的正则里面，怎么会出现具体的某些事物，
       比如：【状态】卯时 · 药庐 · 疲惫【/状态】，
       这个药庐什么的明显不是这张卡里面的……
       结构应该是纯粹正则 + 各个词条或者变量被正则包裹。」

   他说得对。原来每条预设的示例都写死了别的卡里的东西
   （苍梧城 / 阿澈 / 药庐 / 卯时 / 客栈 / 火折子…），
   作者照抄进自己卡里就串味了。

   现在示例里只有两种东西：

     · **纯粹的正则骨架** —— `【状态】`、`：`、`【/状态】` 这些
     · **占位** —— 两种：
         `{变量1}` `{词条1}`  作者从自己卡里挑（面板上点一下）
         `〈…〉`              AI 每轮自己写，作者不用管

   占位表存在规则自己身上（`r.占位`），**模板本身不改** ——
   这样面板永远能列出「还有哪些槽」，作者想换随时换。
   ============================================================ */

/* 这条规则现在有哪些占位（去重、按出现顺序） */
function 列占位(文) {
  var 果 = [], 有 = {};
  var re = /\{(?:变量|词条)\d+\}/g, m;
  while ((m = re.exec(String(文 == null ? '' : 文)))) {
    if (!有[m[0]]) { 有[m[0]] = true; 果.push(m[0]) }
  }
  return 果;
}

/* 把占位表套上去。没填的**原样留着** —— 后面要拿它报「还有几个没填」 */
function 应用占位(文, 表) {
  return String(文 == null ? '' : 文).replace(/\{(?:变量|词条)\d+\}/g, function (全) {
    return (表 && 表[全]) || 全;
  });
}

/* 这条规则身上所有还没填的占位（正文 + 替换，两处都算） */
function 没填的占位(r) {
  var 表 = (r && r.占位) || {};
  var 全 = 列占位(读格式正文(r)).concat(列占位(r && r.replacement));
  var 果 = [], 有 = {};
  全.forEach(function (s) { if (!有[s] && !表[s]) { 有[s] = true; 果.push(s) } });
  return 果;
}

/* 按卡里现成的东西自动分一份 —— 套样式的时候先填上，作者再改 */
/* ============================================================
   **一个变量一行 —— 有几行由卡里说了算，不是预设说了算。**
   ------------------------------------------------------------
   用户：「正则的多变量面板里面为什么也只允许两个变量出现？」

   原来的原因很土：替换串里**手写了两行**（`{变量1}` `{变量2}`）。
   正则的替换串是个**静态模板**，它不能循环 ——
   所以「显示几个」在预设里就被钉死了，作者想加第三个得自己复制粘贴。

   现在换成：预设里只写一个标记 `{{变量行}}`，
   **打开 / 套样式的时候按卡里实际有几个变量展开。**
   卡里有几个就几行，路径也顺手填好（带对象名）。

   展开之后就是普通 HTML 了，作者想删哪行删哪行、想改顺序改顺序；
   之后变量增减了，按「重排」再跑一遍。
   ============================================================ */
var 变量行标记 = '{{变量行}}';

/* 一行长什么样。路径要带对象名 —— ElecKoi 是按 `对象名.变量名` 取的。 */
function 变量行们() {
  return 卡里变量().map(function (v) {
    var 路 = (typeof 变量路径 === 'function') ? 变量路径(v) : v.title;
    return '<div class="stbar-v-row"><b>' + v.title + '</b>' +
      '<span>{{get_message_variable::' + 路 + '}}</span></div>';
  }).join('');
}

/* 把 `{{变量行}}`（或者已经展开过的那些行）换成卡里现在的变量。
   返回 true 表示真改了。 */
function 按卡展开变量行(r) {
  if (!r || typeof r.replacement !== 'string') return false;
  var 行 = 变量行们();
  if (!行) return false;
  var 肉 = 脱样式(r.replacement);
  if (肉.indexOf(变量行标记) >= 0) {
    r.replacement = 打包(肉.split(变量行标记).join(行));
    return true;
  }
  /* 已经展开过 —— 把**连续的**那串行整块换掉（「重排」走这条路）。 */
  var 串 = /(?:<div class="stbar-v-row">[\s\S]*?<\/div>\s*)+/;
  if (串.test(肉)) {
    r.replacement = 打包(肉.replace(串, 行));
    return true;
  }
  return false;
}

/* 这条规则用不用「按卡展开」—— 决定界面上给不给「重排」按钮。 */
function 用变量行吗(r) {
  if (!r || typeof r.replacement !== 'string') return false;
  var 肉 = 脱样式(r.replacement);
  return 肉.indexOf(变量行标记) >= 0 || /<div class="stbar-v-row">/.test(肉);
}

function 自动分占位(r) {
  var 变们 = 卡里变量(), 条们 = 卡里词条();
  var 表 = {};
  var vi = 0, ei = 0;
  列占位(读格式正文(r)).concat(列占位(r.replacement)).forEach(function (s) {
    if (s.indexOf('{变量') === 0) { if (变们[vi]) 表[s] = 变们[vi++].title }
    else if (条们[ei]) 表[s] = 条们[ei++].title;
  });
  r.占位 = 表;
}

/* ============================================================
   **占位面板：这一节里有哪些槽，各自换成什么。**
   ============================================================ */
function 占位面板(i, r) {
  var 槽 = 列占位(读格式正文(r)).concat(列占位(r.replacement));
  /* 去重 */
  var 有 = {}, 单 = [];
  槽.forEach(function (s) { if (!有[s]) { 有[s] = true; 单.push(s) } });
  if (!单.length) return '';
  var 表 = r.占位 || {};
  var h = '<div class="rslot rc-ok">';
  h += '<div class="rslot-h">这段里的占位' +
    '<span>点一下换成你卡里的东西 —— {变量N} 挑变量、{词条N} 挑词条。' +
    '〈尖括号〉那些是 AI 每轮自己写的，不用管。</span></div>';
  单.forEach(function (s) {
    var 是变 = s.indexOf('{变量') === 0;
    var 名们 = 是变 ? 卡里变量() : 卡里词条();
    var 填的 = 表[s] || '';
    h += '<div class="rslot-row' + (填的 ? ' done' : '') + '">';
    h += '<code>' + esc(s) + '</code>';
    if (填的) h += '<b>' + esc(填的) + '</b>';
    if (!名们.length) {
      h += '<i class="rslot-none">卡里还没有' + (是变 ? '变量' : '词条') +
        ' —— 去「' + (是变 ? '变量' : '设定库') + '」那页建一个，回来点它</i>';
    } else {
      h += '<span class="rslot-chips">';
      名们.slice(0, 12).forEach(function (x, k) {
        h += '<button class="rslot-chip' + (填的 === x.title ? ' on' : '') + '"' +
          ' data-r-slot="' + i + '|' + esc(s) + '|' + k + '">' + esc(x.title) + '</button>';
      });
      if (名们.length > 12) h += '<i class="rslot-none">…还有 ' + (名们.length - 12) + ' 个</i>';
      h += '</span>';
    }
    h += '</div>';
  });
  h += '<div class="rslot-btns">' +
    '<button class="rbtn tiny" data-r-slot-auto="' + i + '">用卡里的自动填</button>' +
    '<button class="rbtn tiny ghost" data-r-slot-clear="' + i + '">全清掉</button>' +
    '</div>';
  h += '</div>';
  return h;
}


/* ============================================================
   **从这一条的格式正文里抠出「原文写法」那段。**
   ------------------------------------------------------------
   格式正文长这样（`格式()` 生成的）：

     ……说明……
     **每次回复都要带这一段，一字不差。**
     原始写法（照抄，包括方括号）：
     ```
     【状态】…
     ```

   排练时正是要拿这段来充数 —— 它就是「AI 会照抄的东西」。
   ============================================================ */
/* ============================================================
   **兜底填：还剩占位的话，拿卡里现成的顶上。**
   ------------------------------------------------------------
   只给「自动写一段」用，**不给进卡那份用**。
   进卡那份要保持占位原样 —— 那样面板才能列出「还有哪些没填」，
   才能报出来（报出来作者才知道要去挑）。

   自动写一段是「给我看个样子」，带着 `{变量1}` 就没法看效果了。
   ============================================================ */
function 兜底填(文) {
  var 变们 = 卡里变量(), 条们 = 卡里词条();
  var vi = 0, ei = 0;
  return String(文 == null ? '' : 文).replace(/\{(变量|词条)\d+\}/g, function (全, 类) {
    if (类 === '变量') { var v = 变们[vi++]; return v ? v.title : '（变量名）' }
    var e = 条们[ei++]; return e ? e.title : '（词条名）';
  });
}

/* ============================================================
   **出替换：把「替换成」里的占位换成真名字，再交给 ElecKoi。**
   ------------------------------------------------------------
   用户报的：预览里显示的替换串还是 `{变量1}` 和
   `<%= getvar("{变量1}") %>` 的字面量 —— **玩家看到的就是这个**。

   根因：`应用占位` 只用在「格式正文」上（`原文示例` 里那一句），
   **从来没用在 `r.replacement` 上**。于是 `自动分占位` 把槽记进了
   `r.占位`，却没有任何一处拿它去换替换串 —— 白记了。

   `getvar("…")` 收的是**变量名**（ElecKoi 文档：`getvar("组.变量")`），
   所以这里换成变量标题正好。

   用途是两个「用得上」的地方：
     · 预览（`applyRegexRules`）—— 预览必须和进卡的一模一样
     · 存盘（`STORE.saveRegex`）—— 进卡的那一份才是真生效的
   内存里 `r.replacement` **保持原样**（还带 `{变量N}`），
   这样占位面板还能改、还能重挑。
   ============================================================ */
function 出替换(r) {
  if (!r) return '';
  var s = 应用占位(String(r.replacement == null ? '' : r.replacement), r.占位);
  /* 老写法（EJS getvar）换成原生宏 —— 不然显示链路上不执行。 */
  if (typeof 迁移老写法 === 'function') s = 迁移老写法(s);
  /* 名字补成完整路径（ElecKoi 按 `对象名.变量名` 取）。 */
  if (typeof 补全变量路径 === 'function') s = 补全变量路径(s);
  return s;
}

/* 要写进卡里的那一份：替换串里的占位已经换成真名字了。
   返回**副本** —— 不能就地改，改了内存里就没槽了。 */
function 出卡的规则(规则) {
  return (规则 || []).map(function (r) {
    if (!r) return r;
    var 份 = {};
    Object.keys(r).forEach(function (k) { 份[k] = r[k] });
    份.replacement = 出替换(r);
    return 份;
  });
}

/* 还有哪些槽没挑 —— 存之前提醒一句。跳过这条会写出 `{变量2}` 这种字样，
   AI 真会照着抄（用户报过一次同样的事）。 */
function 没挑的槽(r) {
  var 表 = r.占位 || {};
  var 缺 = [];
  (列占位(String(r.replacement == null ? '' : r.replacement)) || []).forEach(function (s) {
    if (!表[s] && 缺.indexOf(s) < 0) 缺.push(s);
  });
  return 缺;
}

/* ============================================================
   **取「模板」那一个围栏块，不是随便第一个。**
   ------------------------------------------------------------
   「选项列表」那条的说明里**自己带了一个例子**（三个选项长什么样），
   而 `格式()` 末尾还会再给一个「模板」块。

   原来这里取的是**第一个**围栏 —— 于是「自动写一段」拼出来的是我那段
   举例文字（`直接上前问个明白｜强硬·推进`），不是 `〈做什么〉｜〈倾向标签〉` 那个模板。
   排练出来的是**例子**，不是**形状**。

   现在优先找「模板：」后面那个块；找不到才退回第一个。
   ============================================================ */
function 原文示例(r) {
  var 全 = 兜底填(应用占位(读格式正文(r), r && r.占位));
  var 块 = /```[a-z]*\s*\n([\s\S]*?)```/g;
  var 首 = null, 模板后 = null, m;
  var 模 = 全.lastIndexOf('模板：');
  while ((m = 块.exec(全))) {
    if (首 === null) 首 = m;
    if (模 >= 0 && m.index > 模) 模板后 = m;
  }
  var 取 = 模板后 || 首;
  return 取 ? 取[1].trim() : '';
}

/* 把示例里的占位值换成卡里变量的真值（初值） */
/* ============================================================
   **把 `〈…〉` 填掉 —— 「试一下」里要像一次真回复。**
   ------------------------------------------------------------
   `〈值〉` 这些是**留给 AI 写的**（格式规定里写着「写的时候连尖括号一起去掉」）。
   所以它们在真回复里不会出现 —— 可排练时用的是模板，于是渲染出来
   还挂着尖括号，看着像没渲染好。

   这里按内容猜一个像样的值填上：数字类的给数字（进度条那条要有数字才画得出条），
   别的就把尖括号去掉、留着里面的字（`[ ] 〈任务一〉` → `[ ] 任务一`）。

   **不填任何卡里的具体名词** —— 「卯时」「药庐」那种是别的卡的东西，
   作者一看就知道不是自己那张，反而出戏（用户提过一次）。
   ============================================================ */
function 填尖括号(文) {
  return String(文 == null ? '' : 文).replace(/〈([^〉]*)〉/g, function (全, 内) {
    var s = String(内).trim();
    if (!s) return '…';
    /* 数字类：给一个像样的数，进度条那种才画得出条 */
    if (/值|数值|数字|当前|上限|数量|个数|等级|进度|人口|多少/.test(s)) {
      if (/上限|总量|最大/.test(s)) return '100';
      if (/人口|数量|个数/.test(s)) return '2400';
      return '72';
    }
    /* 别的：去掉尖括号，里面那句话留着 */
    return s;
  });
}

function 填真值(文) {
  var 变 = 卡里变量();
  var 行 = String(文 == null ? '' : 文).split(String.fromCharCode(10));
  变.forEach(function (v) {
    行 = 行.map(function (l) {
      if (l.indexOf(v.title + '：') === 0 || l.indexOf(v.title + ':') === 0) {
        return v.title + '：' + (v.defaultValue == null || v.defaultValue === '' ? '？' : String(v.defaultValue));
      }
      return l;
    });
  });
  return 行.join(String.fromCharCode(10));
}

/* ============================================================
   **自动写一段「AI 大概会这么回」。**
   ------------------------------------------------------------
   顺序（这个顺序是按用户说的来的：先有输出内容，再谈正则）：
     ① 启用的正则要 AI 写什么 → 直接用它自己的「原文写法」
     ② 勾了但上面没盖到的变量 → 补一个【状态】块
     ③ 勾中的词条 → 列出来，让 AI 提到它们
     ④ 收尾一句对白（让整段看起来像真回复）

   ① 放最前面是有讲究的：**那些原文就是正则要匹配的东西**，
   排在前面，作者一眼能看到「我勾的东西有没有被正则接住」。
   ============================================================ */
function 自动写一段() {
  var 变 = 卡里变量().filter(function (v) { return REGEX_TEST.变量[v.title] });
  var 条 = 卡里词条().filter(function (e) { return REGEX_TEST.词条[e.short] });
  var 行 = [];
  /* **别写具体的剧情。** 原来这里是「她抬起头，血月的光落在剑身上。」——
     那是别的卡里的东西，作者一看就知道不是自己那张，反而出戏。
     留一句中性的说明，谁都对得上。 */
  行.push('（剧情正文。正则一般不管这一段。）');
  行.push('');
  /* ① 正则要 AI 写的东西 */
  带格式的规则().forEach(function (r) {
    var 原 = 原文示例(r);
    if (!原) return;
    /* ============================================================
       **按行拆开推 —— 整段当一行推会掉进一个坑。**
       ------------------------------------------------------------
       第一版是 `行.push(填真值(原))`：整段原文**一个元素**（里面有换行）。
       于是下面找槽那一步，`起` 和 `止` 会落在**同一个元素**上
       （那一个元素里既有 `【状态】` 也有 `【/状态】`），
       `止 > 起` 不成立 → 走「自己起一个」→ 结果两个状态栏。

       拆开之后每个元素都是一行，找槽就对了。
       （这个只有真跑一遍才看得见 —— 静态读代码时「看着都对」。）
       ============================================================ */
    填尖括号(填真值(原)).split(String.fromCharCode(10)).forEach(function (l) { 行.push(l) });
    行.push('');
  });
  /* ============================================================
     **② 勾了、但①里那些原文没盖到的变量 → 插进对应的槽里。**
     ------------------------------------------------------------
     用户：「根据这些词条的种类分别插空显示。」

     第一版是另起一个 `【状态】…【/状态】` 块 —— 那是错的：
     一个回复里出现**两个**状态栏，排练出来的东西不像真回复，
     拿它调正则也就没意义了。

     现在按种类找槽：
       · 已经有一个 `【状态】…【/状态】` 块 → 插到 `【/状态】` 前面
       · 没有 → 才自己起一个
     「插空」就是这么个意思：**有位置就填进去，没有才新开。**
     ============================================================ */
  var 已有 = 行.join(String.fromCharCode(10));
  var 没盖 = 变.filter(function (v) { return 已有.indexOf(v.title) < 0 });
  if (没盖.length) {
    var 补 = 没盖.map(function (v) {
      return v.title + '：' + (v.defaultValue == null || v.defaultValue === '' ? '？' : String(v.defaultValue));
    });
    var 起 = -1, 止 = -1;
    for (var ii = 0; ii < 行.length; ii++) {
      if (起 < 0 && 行[ii].indexOf('【状态】') >= 0) 起 = ii;
      if (起 >= 0 && 行[ii].indexOf('【/状态】') >= 0) { 止 = ii; break }
    }
    if (起 >= 0 && 止 > 起) {
      /* 有槽 —— 插到收尾那行前面 */
      行.splice.apply(行, [止, 0].concat(补));
    } else {
      /* 没槽 —— 自己起一个 */
      行.push('【状态】');
      补.forEach(function (x) { 行.push(x) });
      行.push('【/状态】');
      行.push('');
    }
  }
  /* ③ 勾中的词条 */
  if (条.length) {
    行.push('她想起了这些：');
    条.forEach(function (e) {
      行.push('　· ' + e.title + (e.digest ? ' —— ' + String(e.digest).slice(0, 30) : ''));
    });
    行.push('');
  }
  行.push('（对白。用「」包起来。）');
  return 行.join(String.fromCharCode(10));
}

/* ============================================================
   **「让 AI 回一些什么」那个面板。**
   ============================================================ */
function 排练面板() {
  var 变 = 卡里变量();
  var 全条 = 卡里词条();
  var 条 = 全条.slice(0, 词条上限);
  var h = '<div class="rre rc-ok rbox">';
  h += '<div class="rbox-h">选词条和变量' +
    '<span>勾几个，再点「自动写一段」—— 拼出来的就是排练用的「AI 回复」</span>' +
    '<b class="rbox-tail"></b></div>';
  h += '<div class="rre-body">';

  /* ---- 变量 ---- */
  h += '<div class="rre-sec"><b>变量</b>';
  if (!变.length) {
    h += '<i class="rre-none">卡里还没有变量 —— 去「变量」那页建几个，回来这里就能勾了。</i>';
  } else {
    h += '<div class="rchips">';
    变.forEach(function (v) {
      var 勾 = !!REGEX_TEST.变量[v.title];
      h += '<button class="rre-chip' + (勾 ? ' on' : '') + '" data-r-pick-var="' + esc(v.title) + '"' +
        ' title="' + esc(String(v.description || '') .slice(0, 120)) + '">' +
        (勾 ? '✓ ' : '＋ ') + esc(v.title) +
        '<em>' + esc(v.defaultValue == null || v.defaultValue === '' ? '' : String(v.defaultValue)) + '</em></button>';
    });
    h += '</div>';
  }
  h += '</div>';

  /* ---- 词条 ---- */
  h += '<div class="rre-sec"><b>词条</b>';
  if (!全条.length) {
    h += '<i class="rre-none">卡里还没有设定。</i>';
  } else {
    h += '<div class="rchips">';
    条.forEach(function (e) {
      var 勾 = !!REGEX_TEST.词条[e.short];
      h += '<button class="rre-chip' + (勾 ? ' on' : '') + '" data-r-pick-ent="' + esc(e.short) + '"' +
        ' title="' + esc(e.short + '　' + (e.board || '') + '/' + (e.sub || '') + String.fromCharCode(10) + String(e.digest || '').slice(0, 120)) + '">' +
        (勾 ? '✓ ' : '＋ ') + esc(e.title) + '</button>';
    });
    h += '</div>';
    if (全条.length > 词条上限) {
      h += '<i class="rre-none">（还有 ' + (全条.length - 词条上限) + ' 条没列出来 —— 先按重要程度排的，前面这 ' + 词条上限 + ' 条够用）</i>';
    }
  }
  h += '</div>';

  /* ---- 按钮 ---- */
  h += '<div class="rre-btns">';
  h += '<button class="rbtn tiny" data-r-assemble="1">自动写一段</button>';
  h += '<button class="rbtn tiny ghost" data-r-rehearse="1"' + (REGEX_TEST.在问 ? ' disabled' : '') + '>' +
    (REGEX_TEST.在问 ? 'AI 正在回……' : '让 AI 真的回一次') + '</button>';
  h += '<button class="rbtn tiny ghost" data-r-clean="1">清空</button>';
  h += '</div>';
  if (REGEX_TEST.说明) h += '<div class="rre-say">' + esc(REGEX_TEST.说明) + '</div>';
  if (REGEX_TEST.错) h += '<div class="rbad">' + esc(REGEX_TEST.错) + '</div>';
  h += '</div>';   /* .rre-body */
  h += '</div>';   /* .rre */
  return h;
}

/* ============================================================
   **最下面：完整正则。**
   ------------------------------------------------------------
   用户：「最下面要能完整的显示正则。」

   上面「替换成」那个框是**给你改的**（所以剥掉了样式壳），
   这里显示的是**真正进卡里的原文**，一个字不差 ——
   出问题的时候（比如渲染不对）要对着这里看，不是对着上面看。
   ============================================================ */
/* ============================================================
   **总的正则 —— 全部摆在一处，能改、能存、能读回来。**
   ------------------------------------------------------------
   用户：「最下面要能完整的显示正则。」
         「总的正则和设定库的框要能随时让作者自己改，
           而且改完还要有保存，能随时读取。」

   这一块是**整幅宽**的（不在那三栏里）—— 它是「总」的那一份，
   要比别的都显眼：粗边 + 有色标题带 + 自己的一个色。

   和上面每张卡片**是同一份数据**（都读 REGEX_RULES），
   在哪儿改都一样；这里只是让你一眼看全，不用一条条翻。
   ============================================================ */
function 完整正则面板() {
  var h = '<div class="rbox rc-strong rfull">';
  h += '<div class="rbox-h">总的正则' +
    '<span>进卡里就是这些 —— 和上面每张卡片是同一份数据，在哪儿改都一样</span>' +
    '<b class="rbox-tail"></b>' +
    '<button class="rbtn tiny ghost" data-r-full-load="1" title="把卡里存的那份重读回来（没保存的改动丢掉）">从卡里重读</button>' +
    '<button class="rbtn tiny" data-r-full-save="1">保存全部</button>' +
    '</div>';
  if (!REGEX_RULES.length) {
    h += '<div class="rfull-none">还没有规则 —— 从右边「正则库」点「用」加一条。</div>';
  } else {
    h += '<div class="rfull-list">';
    REGEX_RULES.forEach(function (r, i) {
      var v = regexValidate(r);
      h += '<div class="rfull-one' + (r.enabled === false ? ' off' : '') + '">';
      h += '<div class="rfull-t">' +
        '<b class="rfull-n">' + (i + 1) + '</b>' +
        /* **名字能改、档位能改、报错能看** —— 详细模式要的是
           「手动把整条写对」，不是「只能看」。 */
        '<input class="rname" data-r-name="' + i + '" value="' + esc(r.name || '') + '" placeholder="规则名">' +
        '<button class="rtoggle' + (r.enabled !== false ? ' on' : '') + '" data-r-on="' + i + '">' + (r.enabled !== false ? '启用' : '停用') + '</button>' +
        (r.enabled === false ? '<em class="rfull-off">停用了</em>' : '') +
        '</div>';
      h += 作用在和开关(i, r);
      /* **两个大框 —— 用户说的「两个对话框」就是它们。**
         查找框里是正则原文（含 /…/g），替换框里是模板。 */
      h += '<label class="rfull-k"><b>查找</b>' +
        '<textarea class="rfull-ta" data-r-full-pat="' + i + '" rows="2" spellcheck="false"' +
        ' placeholder="正则的查找部分">' + esc(r.pattern || '') + '</textarea></label>';
      h += '<label class="rfull-k"><b>替换</b>' +
        '<textarea class="rfull-ta" data-r-full-rep="' + i + '" rows="3" spellcheck="false"' +
        ' placeholder="替换成什么（$1 $2 引用括号里匹配到的）">' + esc(脱样式(r.replacement || '')) + '</textarea></label>';
      if (v) h += '<div class="rbad">' + esc(v) + '</div>';
    });
    h += '</div>';
    h += '<div class="rfull-tip">替换框里是**模板**（进卡时会自动套上那 3.6KB 的样式壳，这儿不显示 —— 不然没法读）。' +
      '改完按「保存全部」。</div>';
  }
  h += '</div>';
  return h;
}

/* ============================================================
   **「试一下」整块 —— 两个模式共用。**
   ------------------------------------------------------------
   抽出来是因为详细模式也要它：模式变的是「上面怎么编辑」，
   下面「拿一段真文本试」是**两模式都得有的** ——
   用户：「两个模式，都要有明确的渲染结果，能让人看得到那个正则有什么用。」

   里面有**真渲染预览**：状态栏那套 CSS 和卡里跑的是同一份
   （regexlib.js 里那 7.1KB），所以看到的**就是玩家看到的样子**。
   ============================================================ */
/* ============================================================
   **「渲染出来长什么样」要在 iframe 里画，不能写进主文档。**
   ------------------------------------------------------------
   用户报的：

     「点一下网页的正则，自动写一段，怎么制卡页面三大模块的词条的字的颜色都变了。」

   **根因**：这一格原来是 ——

     h += '<div class="rpreview" id="r-preview">' + res.output + '</div>'

   而 `res.output` 是**正则替换出来的整段文本**。应用页那种面板里自带
   `<style>html,body{…} body{color:#e3e3ec}</style>`。
   **浏览器遇到 innerHTML 里的 `<style>` 会把它提升到文档里** ——
   于是那 1555 字的样式作用到了整个工作室。

   实测（改之前）：`#tree` 的文字从 `rgb(61, 43, 30)` 变成 `rgb(227, 227, 236)`，
   整页 **394 个元素**的颜色都跟着翻过去了。
   点「自动写一段」只是**重画了一次预览**，所以看起来像那个按钮干的。

   修法：画进 iframe（`srcdoc`）。样式关在那一帧里出不来。
   这也更接近真实 —— **ElecKoi 渲染富消息本来就是 iframe。**
   ============================================================ */
function r预览文档(out) {
  /* 底色调成工作室此刻的正文色/字号 —— 原来那句
     「用当前外观，玩家看到的就是这个」得留住。
     面板自己带的样式排在后面，会盖掉这一份。 */
  var 前景 = '#3d2b1e', 字号 = '14px'
  try {
    var cs = getComputedStyle(document.body)
    if (cs.color) 前景 = cs.color
    if (cs.fontSize) 字号 = cs.fontSize
  } catch (e) {}
  return '<style>' +
    'html,body{margin:0;padding:0;background:transparent}' +
    'body{font:' + 字号 + '/1.7 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:' + 前景 + '}' +
    /* 图和表原来靠 `.rpreview img` 那几条限制宽度；现在它们在帧里，得自带。 */
    'img{max-width:100%;border-radius:8px}' +
    'table{max-width:100%}' +
    '</style>' + String(out == null ? '' : out)
}
/* ============================================================
   **预览帧要自己撑高 —— 不然卡片界面在预览里永远是一条线。**
   ------------------------------------------------------------
   两个原因，缺一不可：

     ① **iframe 不会自己长高。** `.rpreview` 上有 `min-height:90px`，
        那它就真的是 90px —— 不管里面有多少东西。
     ② **兼容层在预览里报不出高度。** 它报高度前要先拿到「通道号」
        （ElecKoi 每条消息现生成的那个 UUID），三种拿法在预览里全落空：
          · `window.__ElecKoiDocumentChannel` —— 预览里没有引导脚本
          · `frameElement.name` —— 预览帧没设 name
          · srcdoc 里的 `const channel=` —— **预览的 srcdoc 是我们自己造的，没有这一行**
        于是它 `记量('没通道')` 直接返回，**一次都不报**。

   所以预览这边由**我们自己**去量、自己去设高度。
   同源，能直接读 `f.contentDocument`。

   量法抄兼容层那套（两份代码一个思路，改一处要想着另一处）：
     · 所有元素 `getBoundingClientRect().bottom + scrollY` 取最大（**含 fixed**，
       因为很多卡的整块界面就装在 fixed 容器里）
     · 再和 body / documentElement 的 scrollHeight 取最大
     · 兜底高度 380 —— 卡片界面普遍不矮，比 90 像样得多
   ============================================================ */
function r预览量高(f) {
  try {
    var d = f.contentDocument
    if (!d || !d.body) return 0
    var 大 = 0
    var 记 = function (el) {
      try {
        var r = el.getBoundingClientRect()
        if (r.width <= 0 && r.height <= 0) return
        var 底 = r.bottom + (d.defaultView ? d.defaultView.scrollY : 0)
        if (底 > 大) 大 = 底
      } catch (e) {}
    }
    记(d.body); 记(d.documentElement)
    var 全 = d.body.querySelectorAll('*')
    for (var i = 0; i < 全.length && i < 4000; i++) 记(全[i])
    var s = Math.max(d.body.scrollHeight || 0, d.documentElement ? (d.documentElement.scrollHeight || 0) : 0)
    if (s > 大) 大 = s
    return Math.ceil(大)
  } catch (e) { return 0 }
}
function r预览撑(f) {
  if (!f) return
  var 定 = function () {
    var h = r预览量高(f)
    if (h < 380) h = 380
    if (h > 4000) h = 4000
    /* **差 2px 以内不动**（2026-10-31 · 实测 `ResizeObserver loop` 告警 6~8 条）。
       下面那个 RO 观察的是 `contentDocument.documentElement`，而这里改的是
       **iframe 自己的 height** —— iframe 一变高，里面 html 的高度跟着变 →
       RO 触发 → 再量 → 再改…… 这是个真实的循环。
       原来只靠「`setTimeout` 推迟一个任务」把因果推到下一轮：当轮看不到，下一轮照旧。
       要断的是「1px 抖动也去改高度」—— 2px 以内的差当作没变。 */
    if (f.__上次高 == null || Math.abs(f.__上次高 - h) > 2) {
      f.__上次高 = h
      f.style.height = h + 'px'
    }
  }
  /* 内容会在几秒里陆续长出来（字体、图片、卡自己的定时器），所以多量几次。 */
  ;[0, 120, 400, 1000, 2000, 3500].forEach(function (t) { setTimeout(定, t) })
  /* ============================================================
     **这里原来挂了一个 ResizeObserver，2026-10-31 拆掉。**
     ------------------------------------------------------------
     作者从全功能走查里看到的是「打开正则页刷出 6 条
     `ResizeObserver loop completed with undelivered notifications`」，
     实测更严重：**点之前就 73 条、点一下 164 条** —— 每帧一条。

     先试过两种修法，都不行：
       ① 回调推迟一个任务（`setTimeout(…, 0)`）—— 只是把因果推到下一帧，下一帧照旧；
       ② 改 observe 的目标（`documentElement` → `body`）—— 还是循环。
     根子是**正反馈**：`定()` 改的是 **iframe 自己的 height**，
     iframe 一变高 → 里面的内容重排 → `scrollHeight` 更大 → 再改 → …
     这不是「观察器用错了」，是「拿观察器去驱动被观察对象」本身不成立。

     而且它本来就是多余的：下面 `MutationObserver` 盯内容变化 + 上面 6 次定时量
     （0/120/400/1000/2000/3500ms）已经覆盖了「内容陆续长出来」这个真实场景。
     拆掉之后面板照样自适应，只是不再每帧重排。
     ============================================================ */
  try {
    if (f.__变观) { f.__变观.disconnect(); f.__变观 = null }
    if (typeof MutationObserver === 'function' && f.contentDocument && f.contentDocument.body) {
      f.__变观 = new MutationObserver(function () { setTimeout(定, 60) })
      f.__变观.observe(f.contentDocument.body, { childList: true, subtree: true, attributes: true })
    }
  } catch (e) {}
}
function rPreview画() {
  var f = document.getElementById('r-preview')
  if (!f) return
  var res = applyRegexRules(REGEX_TEST.input, REGEX_RULES, REGEX_TEST.target)
  /* **不 sandbox。** 和 ElecKoi 一样：面板里的脚本该跑就跑，
     不然「点一下按钮」这种效果预览里看不到。样式照样出不来 ——
     它拿到的是一整份文档，不共享这一页的样式表。 */
  try {
    /* **换内容要先把上一轮的状态清掉** —— 观察器还挂在上一个 document 上。 */
    if (f.__观) { try { f.__观.disconnect() } catch (e2) {} f.__观 = null }
    if (f.__变观) { try { f.__变观.disconnect() } catch (e2) {} f.__变观 = null }
    f.__上次高 = 0
    f.onload = function () { r预览撑(f) }
    f.srcdoc = r预览文档(res.output)
    /* onload 不一定每次都来（内容一样时浏览器可能不触发），所以这里也叫一次。 */
    setTimeout(function () { r预览撑(f) }, 30)
  } catch (e) {}
}
function 试一下块() {
  var h = '<div class="rtest">';
  h += '<div class="rtest-h">试一下' +
    '<span>先勾要 AI 回什么（或让它真回一次），再调上面的正则 —— 边改边看</span></div>';
  h += 排练面板();
  h += '<div class="rbox rc-warn rstage">';
  h += '<div class="rbox-h">总的：试这一段' +
    '<span>「自动写一段」拼出来的就落在这儿 —— 也可以直接打字；下面立刻看到结果</span>' +
    '<b class="rbox-tail"></b></div>';
  h += '<label class="rfld"><span>拿这段文本试' +
    '<em>（上面「自动写一段」拼出来的，也可以直接在这儿打字改）</em></span>' +
    '<textarea class="rinput" id="r-input" rows="7" spellcheck="false"' +
    ' placeholder="点上面的「自动写一段」或「让 AI 真的回一次」；也可以直接在这儿打字。">' +
    esc(REGEX_TEST.input) + '</textarea></label>';
  h += '<div class="rfld"><span>当成哪一类</span><div class="rchips">';
  REGEX_TARGETS.forEach(function (t) {
    h += '<button class="rchip' + (REGEX_TEST.target === t.id ? ' on' : '') + '" data-r-test="' + t.id + '">' + t.label + '</button>';
  });
  h += '</div></div>';

  var res = applyRegexRules(REGEX_TEST.input, REGEX_RULES, REGEX_TEST.target);

  h += '<div class="rout-h">改完的文本</div>';
  h += '<pre class="rout" id="r-out">' + esc(去样式壳(res.output)) + '</pre>';
  h += '<div class="rhits' + (res.hits.length ? '' : ' dim') + '" id="r-hits">' +
    (res.hits.length ? ('命中了 ' + res.hits.length + ' 条：' + esc(res.hits.join('、'))) : '没有规则命中') + '</div>';
  if (res.problems.length) res.problems.forEach(function (p) { h += '<div class="rbad">' + esc(p) + '</div>'; });

  h += '<div class="rout-h">渲染出来长什么样<span>用当前外观 —— 玩家看到的就是这个</span></div>';
  /* **画进 iframe，不要写进这一页。** 见 rPreview画 上面的解释。 */
  h += '<iframe class="rpreview" id="r-preview" src="about:blank"></iframe>';
  h += '<div class="kw-tip">预览画在一个沙箱里（和 ElecKoi 一样）—— ' +
    '里面的样式关在那一格里，不会影响工作室。脚本不执行。</div>';
  h += '</div>';   /* .rstage */
  h += '</div>';   /* .rtest */
  return h;
}

/* ============================================================
   **切模式之前，把框里没保存的改动收回内存。**
   ------------------------------------------------------------
   简单模式那几个框是**边打字边进内存**（input 事件里就写了），
   所以它不用收。

   但详细模式的「查找 / 替换」两个大框**只在点「保存全部」时才读** ——
   那是故意的（半截的模板存进去会留下坏规则）。
   于是切模式就成了一个丢改动的时机：在详细模式里改了一半，
   切到简单模式看看效果，回来发现白改了。

   这个函数只把 DOM 里的值收进内存（REGEX_RULES），**不落盘** ——
   和「保存全部」的区别就是最后那一下 POST。
   ============================================================ */
function 收卡片改动() {
  if (typeof REGEX_RULES === 'undefined' || !REGEX_RULES.length) return;
  REGEX_RULES.forEach(function (r, i) {
    var pEl = document.querySelector('[data-r-full-pat="' + i + '"]');
    var rEl = document.querySelector('[data-r-full-rep="' + i + '"]');
    if (pEl && pEl.value !== r.pattern) r.pattern = pEl.value;
    if (rEl) {
      /* 框里是干净模板，进内存要套回样式壳（和「保存全部」一个规矩）*/
      var 新换 = (typeof 打包 === 'function') ? 打包(rEl.value) : rEl.value;
      if (新换 !== r.replacement) r.replacement = 新换;
    }
  });
}

/* ============================================================
   **从预设来的规则，旗标要跟上。**
   ------------------------------------------------------------
   ElecKoi 源码（`RegexRuleProcessor.parseRegexPattern`）确认：
   **裸模式（不以 / 开头）旗标是空的**，而 `applyRule` 里
   `if (!parsed.flags.includes('g'))` 只做一次 exec —— **只替换第一处**。

   37 条种子以前全是裸模式，所以作者卡里那些从预设加进来的规则
   也全是「只换第一处」。种子改好了，但**卡里那份是复制过去的**，
   不会自己变 —— 这里补上。

   **只在「一个字都没改过」时才动**：判据是规则的 pattern 等于
   新预设去掉 /…/旗标 之后的正文。作者自己改过的（哪怕加了个括号）
   一律不碰 —— 那是他的东西。

   **不自动存盘。** 存盘会顺带同步设定库那条「输出格式规定」，
   而那是一条作者没让我动的设定。改成在页面上提一句，让他自己按保存。
   （和 `迁移老写法` 一个路子：内存里修好，下一次保存自然落盘。）
   ============================================================ */
function 迁移预设旗标() {
  if (typeof REGEX_PRESET_SEED === 'undefined' || !REGEX_PRESET_SEED.length) return 0;
  if (typeof 埃解正则 !== 'function') return 0;
  var 种表 = {};
  REGEX_PRESET_SEED.forEach(function (s) { if (s && s.id) 种表[s.id] = s });
  var 改 = 0;
  (REGEX_RULES || []).forEach(function (r) {
    if (!r || !r.fromLib) return;
    var s = 种表[r.fromLib];
    if (!s || !s.pattern) return;
    var 新式 = String(s.pattern);
    if (新式.charAt(0) !== '/') return;          /* 种子自己都没旗标 */
    if (String(r.pattern) === 新式) return;      /* 已经是新的了 */
    var 体 = 埃解正则(新式).body;
    if (!体 || String(r.pattern) !== 体) return; /* 作者改过 —— 一个字都不动 */
    r.pattern = 新式;
    改++;
  });
  return 改;
}

/* ============================================================
   **三类规则，跑的顺序有讲究。**
   ------------------------------------------------------------
   全站 37 条预设其实只有三种活：

     ① 挖块 —— 把 `<思考>…</思考>` 这种**整块连正文一起删掉**
        （还有 `<script>` / `<iframe>` / `<style>`）
     ② 去标签 —— 「全部去标签」，把**所有** `<…>` 都删掉
     ③ 出方块 —— 把 `【状态】…【/状态】` 换成 `<div class="stbar">…`

   正确的顺序是 **挖块 → 去标签 → 出方块**：

     · 去标签排在**出方块后面** → 它把刚生成的方块连标签一起删掉，
       而且 `<style>` 里的 CSS 会**原样漏在正文里给玩家看**
       （它在标签之间，不属于任何标签，删不掉）。
     · 去标签排在**挖块前面** → 思考标记先被拆成裸文字，
       正文就漏出来了 —— 「只删显示」变成「给玩家看」。

   两条都是静默的：不报错，只是效果不对。所以这里算出来并且说出来，
   再加一个「自动排好顺序」的按钮。
   ============================================================ */
/* 这条的替换串里有 class= —— 它会**产出** HTML */
function 是出方块(r) {
  return !!r && /class\s*=/.test(String(r.replacement || ''));
}
/* 整块连正文一起删掉的那种：替换是空、查找式里有 `<xx` */
function 是挖块(r) {
  if (!r || 是出方块(r)) return false;
  if (String(r.replacement || '') !== '') return false;
  return /<[a-zA-Z\u4e00-\u9fff]/.test(String(r.pattern || ''));
}
/* 「全部去标签」：查找式是「任意标签」那一形 */
function 是去标签(r) {
  if (!r || 是出方块(r)) return false;
  return String(r.pattern || '').indexOf('<[^>]') >= 0;
}

/* 现在的顺序有没有毛病。返回一串「说给作者听的话」，空数组 = 没问题。 */
function 正则冲突() {
  var 果 = [];
  if (typeof REGEX_RULES === 'undefined' || !REGEX_RULES.length) return 果;
  var 去 = -1;
  REGEX_RULES.forEach(function (r, i) {
    if (r && r.enabled !== false && 是去标签(r)) 去 = i;
  });
  if (去 < 0) return 果;
  var 去名 = REGEX_RULES[去].name || '全部去标签';
  var 在它后面 = [];
  REGEX_RULES.forEach(function (r, i) {
    if (!r || r.enabled === false || i === 去) return;
    if (是出方块(r) && i < 去) 在它后面.push(esc(r.name || '未命名'));
  });
  if (在它后面.length) {
    果.push('「' + esc(去名) + '」排在 ' + 在它后面.join('、') + ' 后面 —— ' +
      '那几条产出的方块会被它连标签一起删掉，而且样式表里的 CSS 会原样漏在正文里（玩家看得见）。');
  }
  var 被吃 = [];
  REGEX_RULES.forEach(function (r, i) {
    if (!r || r.enabled === false || i === 去) return;
    if (是挖块(r) && i > 去) 被吃.push(esc(r.name || '未命名'));
  });
  if (被吃.length) {
    果.push('「' + esc(去名) + '」排在 ' + 被吃.join('、') + ' 前面 —— ' +
      '那几条要整块删掉的东西（比如思考标记）会先被它拆成裸文字，正文就漏给玩家看了。');
  }
  return 果;
}

/* 排成「挖块 → 去标签 → 出方块」，组内保持原相对顺序。返回有没有动过。 */
function 排好正则顺序() {
  var 位 = function (r) {
    if (是挖块(r)) return 0;
    if (是去标签(r)) return 1;
    if (是出方块(r)) return 3;
    return 2;
  };
  var 带 = REGEX_RULES.map(function (r, i) { return { r: r, i: i, p: 位(r) } });
  带.sort(function (a, b) { return a.p !== b.p ? a.p - b.p : a.i - b.i });
  if (!带.some(function (x, k) { return x.i !== k })) return false;
  正则改动前();
  REGEX_RULES = 带.map(function (x) { return x.r });
  return true;
}

/* 顶上那两条提示 —— 迁移了几条 / 顺序有毛病 */
function 正则提示条() {
  var h = '';
  if (REGEX_迁移了几条) {
    h += '<div class="rnotice">有 <b>' + REGEX_迁移了几条 + '</b> 条规则是从预设来的，' +
      '这次补上了 <code>g</code> 旗标（以前卡里存的是裸写法，' +
      'ElecKoi 只会替换<b>第一处</b> —— 这条已经修好）。' +
      '<b>保存一次就落盘。</b></div>';
  }
  var 冲 = 正则冲突();
  if (冲.length) {
    h += '<div class="rbad">';
    冲.forEach(function (句) { h += '<div>' + 句 + '</div>' });
    h += '<div style="margin-top:8px"><button class="rbtn tiny" data-r-tidy="1">自动排好顺序</button>' +
      '<span class="rrep-hint">挖块的 → 全部去标签 → 出方块的</span></div></div>';
  }
  return h;
}

/* ============================================================
   **正则体检 —— 程序自己验，不让作者靠眼睛。**
   ------------------------------------------------------------
   作者的话：

     「正则必须要有验证。正则全都是程序自动，现在不搞，很容易出错。」

   两件事：

     ① 校验（每次画页面就自动跑）—— 空式 / 写法 / 标志 / 编译 /
        括号引用越界 / 作用对象 / 缺格式条。这些错有个共同点：
        **页面不报、卡也能出，但那条规则永远不会生效**。
        所以不点按钮，一进来就验。

     ② 自测（要点按钮）—— 真拿一段「AI 照格式该吐出来的原文」
        跑一遍替换，看会不会被贪心通配吃光。
        这个会真跑正则，所以不自动跑。

   **为什么不逐条标在规则旁边**：同一条式会在几十条里重复出现
   （状态栏、去标签各是一个式），逐条标会把页面刷成红海 ——
   作者对重复噪音零容忍。所以红的黄的全收在这一块，一次说完。
   ============================================================ */

/* 上一次自测的结果；没跑过是 null。
   **规则一变就得作废** —— 不然会拿着旧结果说新规则的问题。 */
var REGEX体检_自测 = null;
var REGEX体检_签名 = '';

/* 规则的「指纹」：式 + 替换长度 + 是否启用。够灵敏，又不贵。 */
function 体检签名() {
  return (REGEX_RULES || []).map(function (r) {
    return (r && r.pattern || '') + '#' + String(r && r.replacement || '').length + '#' + (r && r.enabled !== false ? 1 : 0);
  }).join('~');
}

/* 拿「格式规定」反推一段 AI 该吐的原文。
   格式正文里本来就写着 【状态】…【/状态】 这种骨架，
   把 {变量1}、〈值〉 这些填空换成字，就是一份合格样例。 */
function 体检样例() {
  var 样 = [], 见过 = {};
  (REGEX_RULES || []).forEach(function (r) {
    if (!r || !r.格式 || typeof r.格式 !== 'object') return;
    var 正 = String(r.格式.正文 || '');
    if (!正.trim()) return;
    var 填 = 正.replace(/\{[^{}]*\}/g, '桃木剑').replace(/〈[^〉]*〉/g, '还行');
    if (见过[填]) return;
    见过[填] = 1;
    样.push({ 名: r.name || '样例', 文本: 填 });
  });
  /* 再补一段没有任何标记的普通回复 ——
     「去标签」那类规则专吃它，跑给它看才知道会不会把正文一起删了。 */
  样.push({
    名: '普通一段（没有标记）',
    文本: '你把桃木剑搁在桌上，抬眼看了看窗外的雨。\n「今天不出门了？」她问。\n你没答，只是把炉子拨旺了些。'
  });
  return 样;
}

/* 跑一遍自测，存结果，重画。挂着按钮用。 */
function 跑正则自测() {
  if (typeof 正则校验 === 'undefined' || !正则校验 || typeof 正则校验.自测 !== 'function') return;
  try {
    REGEX体检_自测 = 正则校验.自测(REGEX_RULES, 体检样例());
    REGEX体检_签名 = 体检签名();
  } catch (e) {
    REGEX体检_自测 = { 条们: [{ 名: '（整批）', 问题: '自测自己崩了：' + String(e && e.message || e) }], 有吃光: false };
  }
  renderRegex();
  if (typeof 说一句 === 'function') {
    说一句(REGEX体检_自测.有吃光 ? '自测跑出问题了 —— 有规则把整段吃光，看上面那块' : '自测跑完了，没吃光的');
  }
}

/* 体检那一块。没规则时不出声。 */
function 正则体检块() {
  if (!REGEX_RULES.length) return '';
  if (typeof 正则校验 === 'undefined' || !正则校验 || typeof 正则校验.校验 !== 'function') {
    return '<div class="rbad">没载入校验模块（<code>正则校验.js</code>）—— 这一版的正则检查跑不了，下面那些式正确与否看不出来。</div>';
  }
  /* 规则改过 → 旧的自测结果作废 */
  if (REGEX体检_自测 && REGEX体检_签名 !== 体检签名()) REGEX体检_自测 = null;

  var 果;
  try { var 正文 = 拼格式正文(), 选项 = { 要求格式条: typeof 正文 === 'string' && 正文.trim() !== '' };
if (typeof CARD !== 'undefined' && CARD && CARD.entries) {
  var 条 = 找那一条格式();
  选项.格式条状态 = 条 ? (条.enabled === false ? '已停用' : '已启用') : '缺失';
}
果 = 正则校验.校验(REGEX_RULES, 选项); }
  catch (e) { return '<div class="rbad">校验自己崩了：' + esc(String(e && e.message || e)) + '</div>'; }

  var 红 = 果.红 || [], 黄 = 果.黄 || [];
  var 按钮 = '<button class="rbtn tiny ghost" data-rx-selftest="1" title="拿格式规定反推一段 AI 该吐的原文，真跑一遍替换，看会不会被吃光">跑一遍自测</button>';
  var 绿 = 'background:var(--ok-bg);border-color:var(--ok-line)';
  var h = '';

  if (!红.length && !黄.length) {
    h += '<div class="rnotice" style="' + 绿 + '"><b>✓ 体检过了</b> —— ' + REGEX_RULES.length +
      ' 条规则，写法、括号引用、作用对象都对得上。' +
      '<div style="margin-top:6px">' + 按钮 + '<span class="rrep-hint">不放心的话，拿样例真跑一遍</span></div></div>';
  } else {
    if (红.length) {
      h += '<div class="rbad"><b>有 ' + 红.length + ' 处会让规则白写、或者干脆不跑：</b>';
      红.forEach(function (x) { h += '<div>· ' + esc(x.话) + '</div>'; });
      h += '</div>';
    }
    if (黄.length) {
      h += '<div class="rnotice"><b>还有 ' + 黄.length + ' 处不至于出错、但多半不是你要的：</b>';
      黄.forEach(function (x) { h += '<div>· ' + esc(x.话) + '</div>'; });
    }
    h += '<div class="rnotice" style="margin-top:0"><b>再跑一遍自测</b> —— 格式、编译都过了，不代表替换不会把整段吃光。' +
      '<div style="margin-top:6px">' + 按钮 + '</div></div>';
  }

  /* 自测结果 */
  if (REGEX体检_自测) {
    var 出事 = (REGEX体检_自测.条们 || []).filter(function (x) { return x.问题; });
    if (!出事.length) {
      h += '<div class="rnotice" style="' + 绿 + '">✓ 自测也过了 —— ' + (REGEX体检_自测.条们 || []).length +
        ' 条规则真跑了一遍替换，没有把整段吃光的。</div>';
    } else {
      h += '<div class="rbad"><b>自测跑出 ' + 出事.length + ' 条会出事：</b>';
      出事.forEach(function (x) { h += '<div>· <b>' + esc(x.名) + '</b> —— ' + esc(x.问题) + '</div>'; });
      h += '</div>';
    }
  }
  return h;
}

/* ============================================================
   **本卡演出素材 · 格式页轻量入口**（G17，2026-11-28）
   ------------------------------------------------------------
   作者在「正则规则 / 格式页」里也要能一眼看到这张卡已经选了哪些
   演出素材，不用先去美化页翻媒体库。这里只**读**已绑定且适用当前
   卡型的条目：背景 / 立绘 / CG / 声音（BGM、环境音、音效、语音）。
   四个入口全部跳到现有编辑器，不在这里新建第二个编辑器：
     背景 → window.打开场景与天气()
     立绘 → window.预选插入素材({类:'立绘'})，再切美化页 #ins-anchor
     CG   → 切美化页，展开媒体库 [data-ml-cat="CG"]
     声音 → 打开场景与天气，再点它的 [data-scene-audio-entry] 按钮

   **切页顺序**：切页() 是「先 之后() 再 render()」，所以不能在
   之后() 里立刻找 DOM；统一用 setTimeout 轮询到目标控件真的出现，
   再滚动/展开。找不到时退回媒体库整块，不跳虚构页面。
   ============================================================ */
var 演出入口_声音类 = ['BGM', '环境音', '音效', '语音'];
function 演出入口_范围() {
  try {
    if (typeof 当前素材范围 === 'function') return 当前素材范围();
  } catch (e) {}
  try { if (typeof 是GAL卡 === 'function') return 是GAL卡() ? 'galgame' : 'normal'; } catch (e) {}
  return '';
}
function 演出入口_条目们() {
  var 清 = null;
  try { 清 = (typeof 媒体库 !== 'undefined' && 媒体库) ? 媒体库.清单 : null; } catch (e) {}
  var 条们 = (清 && Array.isArray(清.条目)) ? 清.条目 : [];
  var 范围 = 演出入口_范围();
  return 条们.filter(function (条) {
    if (!条) return false;
    /* 已选 = manifest 里关联非空；未绑定不得算已选。 */
    if (!(Array.isArray(条.关联) && 条.关联.length)) return false;
    try {
      if (typeof 媒体清单 !== 'undefined' && 媒体清单 && typeof 媒体清单.媒体适合当前卡 === 'function') {
        return 媒体清单.媒体适合当前卡(条, 范围);
      }
    } catch (e) {}
    return true;
  });
}
function 演出入口_分组() {
  var 出 = { 背景: [], 立绘: [], CG: [], 声音: [] };
  演出入口_条目们().forEach(function (条) {
    var 类 = String(条.类别 || '').trim();
    if (类 === '背景') 出.背景.push(条);
    else if (类 === '立绘') 出.立绘.push(条);
    else if (类 === 'CG') 出.CG.push(条);
    else if (演出入口_声音类.indexOf(类) >= 0) 出.声音.push(条);
  });
  return 出;
}
function 演出入口_名字(条) {
  var 类 = String(条.类别 || '').trim();
  var 码 = String(条.code || '').trim();
  var 名 = String(条.名称 || '').trim();
  if (类 === '立绘') {
    var 角 = String(条.角色 || '').trim();
    var 情 = String(条.表情 || '').trim();
    if (角) 名 = 角 + (情 ? '（' + 情 + '）' : '');
  } else if (演出入口_声音类.indexOf(类) >= 0) {
    名 = (名 || 码) + '（' + 类 + '）';
  }
  if (!名) 名 = 码 || '未命名';
  return 码 && 名.indexOf(码) < 0 ? 名 + ' · ' + 码 : 名;
}
function 演出入口_行HTML(类, 项们, 提示) {
  var 名们 = 项们.map(演出入口_名字);
  var 文 = 名们.length ? 名们.join('、') : '未设置';
  return '<button type="button" data-regex-asset-go="' + esc(类) + '" title="' + esc(提示) + '"' +
    ' style="display:flex;flex-direction:column;gap:3px;align-items:stretch;min-height:62px;padding:8px 10px;' +
    'border:1px solid var(--line,#e5dccd);border-radius:10px;background:#fff;color:inherit;cursor:pointer;font:inherit;text-align:left">' +
    '<span style="display:flex;align-items:baseline;gap:6px">' +
    '<b>' + esc(类) + '</b>' +
    '<span class="apf-h" style="font-size:12px">' + 项们.length + '</span>' +
    '<span style="margin-left:auto;font-size:12px;color:#8a6d3b">去设置 ›</span></span>' +
    '<span style="font-size:12px;line-height:1.5;color:#6d6257;overflow-wrap:anywhere">' + esc(文) + '</span></button>';
}
function 格式页演出入口HTML() {
  var 组 = 演出入口_分组();
  var 总 = 组.背景.length + 组.立绘.length + 组.CG.length + 组.声音.length;
  var 没读 = false;
  try { 没读 = !(typeof 媒体库 !== 'undefined' && 媒体库 && 媒体库.清单); } catch (e) { 没读 = true; }
  var h = '<section data-regex-show-entry="1" style="margin:10px 0 14px;padding:12px 14px;' +
    'border:1px solid var(--line,#e5dccd);border-radius:14px;background:linear-gradient(135deg,#fffaf2,#faf5ee);' +
    'box-shadow:0 2px 10px rgba(90,70,40,.05)">' +
    '<div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap">' +
    '<b style="font-size:15px">本卡演出素材</b>' +
    '<span class="apf-h" style="font-size:12px">只列已选且适用当前卡型的素材；点一项去现有编辑器。</span>' +
    '<span class="apf-h" style="font-size:12px;margin-left:auto">共 ' + 总 + ' 项</span></div>';
  if (没读) h += '<div class="apf-h" style="font-size:12px;margin-top:4px">素材库还没读出来 —— 点任一项去现有编辑器，回来后这里会自动更新。</div>';
  h += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-top:10px">' +
    演出入口_行HTML('背景', 组.背景, '打开「场景与天气」设置背景') +
    演出入口_行HTML('立绘', 组.立绘, '去美化页的插入素材，给角色选立绘') +
    演出入口_行HTML('CG', 组.CG, '去美化页媒体库的 CG 分类') +
    演出入口_行HTML('声音', 组.声音, '打开场景音频规则，设置 BGM / 环境音 / 音效 / 语音') +
    '</div></section>';
  return h;
}
function 演出入口_等到(查, 做完, 时限) {
  var 始 = Date.now(), 限 = 时限 || 4000;
  function 试() {
    var 得 = null;
    try { 得 = 查(); } catch (e) {}
    if (得) { try { 做完(得); } catch (e) {} return; }
    if (Date.now() - 始 >= 限) { try { 做完(null); } catch (e) {} return; }
    setTimeout(试, 60);
  }
  setTimeout(试, 0);
}
function 演出入口_切到(目标控件, 做完) {
  if (typeof 切页 !== 'function') { 演出入口_提示('切页功能没加载，请刷新工作台后重试。'); return; }
  var 结果 = null;
  try {
    结果 = 切页('apps', function () { 演出入口_等到(目标控件, 做完, 4000); });
  } catch (e) { 演出入口_提示('切不到美化页：' + String(e.message || e)); return; }
  if (结果 === false && (typeof STATE === 'undefined' || STATE.mode !== 'apps')) {
    演出入口_提示('当前无法切到美化页，请从顶部「美化」进入。');
  }
}
function 演出入口_提示(话) {
  try { if (typeof 说一句 === 'function') { 说一句(话); return; } } catch (e) {}
  try { if (typeof 媒体库提示 === 'function') { 媒体库提示(话); return; } } catch (e) {}
  try { alert(话); } catch (e) {}
}
function 演出入口_去背景() {
  if (typeof window.打开场景与天气 !== 'function') { 演出入口_提示('场景与天气面板还没加载，请刷新工作台后重试。'); return; }
  try { var 结果 = window.打开场景与天气(); if (结果 && typeof 结果.then === 'function') 结果.then(null, function (e) { 演出入口_提示('打不开场景与天气：' + String((e && e.message) || e)); }); } catch (e) { 演出入口_提示('打不开场景与天气：' + String(e.message || e)); }
}
function 演出入口_去立绘() {
  var 绑 = '';
  try {
    var 组 = 演出入口_分组();
    if (组.立绘.length) 绑 = String(组.立绘[0].角色 || '');
  } catch (e) {}
  try {
    if (typeof window.预选插入素材 === 'function') {
      window.预选插入素材({ 类: '立绘', 绑定: 绑, 表情: '', 清空文件: true });
    }
  } catch (e) {}
  演出入口_切到(function () {
    return document.getElementById('ins-anchor') || document.querySelector('[data-scene-assets]') || document.querySelector('[data-media-lib]');
  }, function (锚) {
    if (锚 && 锚.scrollIntoView) 锚.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
}
function 演出入口_去CG() {
  try { if (typeof 媒体库 !== 'undefined' && 媒体库) 媒体库.搜索 = ''; } catch (e) {}
  演出入口_切到(function () {
    return document.querySelector('[data-ml-cat="CG"]') || document.querySelector('[data-media-lib]');
  }, function (得) {
    if (!得) return;
    if (得.matches && 得.matches('[data-ml-cat="CG"]')) 得.open = true;
    if (得.scrollIntoView) 得.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
}
function 演出入口_去声音() {
  if (typeof window.打开场景与天气 !== 'function') { 演出入口_提示('场景与天气面板还没加载，请刷新工作台后重试。'); return; }
  var 点音频 = function () {
    var 钮 = document.querySelector('[data-scene-audio-entry] button');
    if (!钮) return null;
    钮.click();
    return 钮;
  };
  try {
    var 结果 = window.打开场景与天气();
    if (结果 && typeof 结果.then === 'function') {
      结果.then(function () { 演出入口_等到(点音频, function () {}, 4000); },
        function (e) { 演出入口_提示('打不开场景与天气：' + String((e && e.message) || e)); });
    } else {
      演出入口_等到(点音频, function () {}, 4000);
    }
  } catch (e) { 演出入口_提示('打不开场景与天气：' + String(e.message || e)); }
}
function 格式页演出入口挂接(el) {
  if (!el || el.__演出素材入口绑定) return;
  el.__演出素材入口绑定 = true;
  el.addEventListener('click', function (ev) {
    var 钮 = ev.target && ev.target.closest ? ev.target.closest('[data-regex-asset-go]') : null;
    if (!钮 || (el.contains && !el.contains(钮))) return;
    var 类 = 钮.getAttribute('data-regex-asset-go');
    if (类 === '背景') 演出入口_去背景();
    else if (类 === '立绘') 演出入口_去立绘();
    else if (类 === 'CG') 演出入口_去CG();
    else if (类 === '声音') 演出入口_去声音();
  });
  /* 素材库还没读 → 和美化页同一条读取链；读完后 render() 会重画这一块。 */
  try {
    if (typeof 媒体库 !== 'undefined' && 媒体库 && !媒体库.清单 && !媒体库.读中 && !媒体库.读错 &&
      !媒体库.已试 && typeof 媒体库读 === 'function' && typeof STORE !== 'undefined' && STORE.live) 媒体库读();
  } catch (e) {}
}
function renderRegex() {
  if (STATE.mode !== 'regex') return;
  /* **切模式之前先收改动。**
     详细模式那两个大框只在点按钮时才读，切模式会整页重画 ——
     不收的话，在详细里改了一半、切去简单看看效果，回来就白改了。
     （只在真的换了档时收；第一次画时 DOM 还没有，不收。） */
  if (REGEX_上次ui && REGEX_上次ui !== STATE.ui) 收卡片改动();
  REGEX_上次ui = STATE.ui;
  /* ============================================================
     页面顶上那块 173px 的蓝色说明 → 收进页头右上角的「?」
     ------------------------------------------------------------
     用户的要求：「所有黄色的说明全都变成问号藏在相应角落」。
     这一块是蓝底（不是黄），但它同样是「只读说明摊在页面顶上」，
     一样该收起来 —— 否则每页顶上都挂着一块要读的散文。
     ============================================================ */
  var h = '<div class="phead"><h2>正则规则</h2><span class="phead-sub">改写 AI 说的话、玩家输入、设定正文 —— 卡级，对应 ElecKoi 的 characterRules</span>' +
  /* **整个 qtip 要写在 .phead 里面** —— 它是绝对定位的，
     放在外面会以别的容器为基准，角落就不对了。 */
    qtip('regex-about', '正则在这儿干什么',
    '最常用的用法是<b>把 AI 吐出来的标记变成好看的方块</b>。' +
    '比如让 AI 写 <code>【状态】…【/状态】</code>，正则把它换成一段 HTML，' +
    '显示出来就是一个状态栏。<br><br>' +
    '「只在显示时改」勾上 —— 发给 AI 的历史还是干净原文，' +
    '不会把 HTML 喂回去污染上下文。', 'regex') +
    '</div>';

  /* Q122：整页一件事 —— 四行说清（`段说明块` 在 app.js；单页夹具里没有就跳过，不能抛错） */
  if (typeof 段说明块 === 'function') h += 段说明块(
    'AI 说出来的话、玩家输入的字，哪些要被替换掉、替换成什么',
    '一条都不填也能出卡 —— 只是 AI 吐出来的【状态】标记会原样显示给玩家，不会变成好看的面板',
    '就在这一页：下面那条规则表，一行一条；改完点保存',
    '做一张卡的状态栏：写一条把 AI 吐的【状态】…【/状态】换成一张卡片 —— 玩家看到的是 3 行（名字 / 血条 / 灵力），不是一行标记');

  /* ============================================================
     **一行模式说明 —— 和变量页的 .vmodenote、动态条目页的 .cmodenote 同一个规矩。**
     不自己造开关，只告诉作者「现在是哪档、想换去哪儿换」。
     ============================================================ */
  h += '<div class="rmodenote">' + (STATE.ui === 'full'
    ? '这是<b>详细</b>模式 —— 正则原文、输出格式规定都能直接改。' +
      '简单模式里挑好的东西在这里是同一份，改完切回去也一样。'
    : '这是<b>简单</b>模式 —— 从库里挑一条、填填空、看效果。' +
      '要直接改正则原文和整条的格式规定，把顶部的「界面密度」切成<b>详细</b>。') +
    '</div>';

  h += 正则提示条();
  /* 正则体检 —— 程序自动验，不用作者自己看式写得对不对 */
  h += 正则体检块();

  /* ============================================================
     **酒馆正则一键转 —— 挂在提示条后面。**
     ------------------------------------------------------------
     两种模式都显示（收起来的），因为「把别的卡搬过来」这件事
     新手也会做 —— 而且他们最需要那个对照表。
     函数在 tavernconv.js 里；转换本身在服务端，和导入酒馆卡共用一份。
     ============================================================ */
  if (typeof 酒馆转换面板 === 'function') h += 酒馆转换面板();

  /* 页头那句说明里「对应 ElecKoi 的 characterRules」是给懂的人看的 ——
     简单模式不用管它。 */

  if (STATE.ui !== 'full') {
  h += '<div class="rgrid three">';

  /* 左：规则列表 */
  h += '<div class="rcol">';
  if (!REGEX_RULES.length) {
    h += '<div class="rempty">还没有规则。<br>点下面的按钮开始。</div>';
  }
  REGEX_RULES.forEach(function (r, i) {
    var v = regexValidate(r);
    h += '<div class="rcard rc-accent' + (r.enabled === false ? ' off' : '') + '">';
    h += '<div class="rcard-head">';
    h += '<span class="rord">' + (i + 1) + '</span>';
    h += '<input class="rname" data-r-name="' + i + '" value="' + esc(r.name || '') + '" placeholder="规则名">';
    h += '<button class="rtoggle' + (r.enabled !== false ? ' on' : '') + '" data-r-on="' + i + '">' + (r.enabled !== false ? '开着' : '关着') + '</button>';
    /* 挪位置 —— 正则按顺序跑，顺序会影响结果 */
    h += '<button class="rmv" data-r-mv="' + i + ':-1" title="往上挪一位（正则一条接一条跑，顺序会影响结果）"' +
      (i === 0 ? ' disabled' : '') + '>↑</button>';
    h += '<button class="rmv" data-r-mv="' + i + ':1" title="往下挪一位"' +
      (i === REGEX_RULES.length - 1 ? ' disabled' : '') + '>↓</button>';
    h += '<button class="rsave" data-r-save="' + i + '" title="存进右边的正则库">存进库</button>';
    h += '<button class="rdel" data-r-del="' + i + '" title="删掉">×</button>';
    h += '</div>';

    if (STATE.ui === 'full') {
      /* **正则是手写的吗？只有「详细」模式才摆出来。**
         简单模式挑样式用下拉、填内容用占位面板 ——
         不需要看见 【状态】([\s\S]*?)【\/状态】 这种东西。
         要看要改，切到「详细」，数据是同一份。 */
      h += '<label class="rfld"><span>查找</span><input class="rmono" data-r-pat="' + i + '" value="' + esc(r.pattern || '') + '" placeholder="正则表达式"></label>';
    }
    /* ---- 样式下拉条 ---- */
    h += 样式下拉(i, r);
    /* ---- 替换内容的方框（能自己改，一键生效） ---- */
    if (STATE.ui === 'full') {
    h += '<div class="rfld rrep-row"><span>替换成</span>' +
      '<textarea class="rmono rrep" data-r-rep="' + i + '" rows="3" spellcheck="false"' +
      ' placeholder="可以用 $1 $2 引用括号里匹配到的内容">' + esc(脱样式(r.replacement || '')) + '</textarea>' +
      '<button class="rbtn tiny" data-r-apply="' + i + '">按这段改</button>' +
      /* 为什么框里看不到那一大坨 <style>：**样式壳只在你点「按这段改」
         的时候套回去。** 框里永远是看得懂的模板 ——
         不然 3.6KB 的 CSS 会把真正的模板挤没影。 */
      '<span class="rrep-hint">改完点按钮才生效</span>' +
      '</div>';
    }
    /* 这条规则读了变量 —— 把卡里的变量列出来，点一下插一行 */
    if (/getvar|getLocalVar|变量面板|stat_data/.test(String(r.replacement || '') + String(r.pattern || ''))) {
      h += 变量插座(i);
    }

    /* ============================================================
       **格式规定的正文 —— 能看、能改。**
       ------------------------------------------------------------
       用户点出来的最关键一环：

         「你没有设定库里面设定好每次 ai 输出的格式，你有正则也没用啊，」
         「没得替换。」

       正则靠匹配 AI 吐出来的原文工作。卡里没一条设定告诉 AI 要写那段
       原文，AI 就永远不写，正则永远不命中。

       所以这一块把「要进设定库的那条」直接摊在这儿：作者能看见 AI 到底
       要照着写什么，也能当场改。改完点按钮就落盘。
       ============================================================ */
    /* ============================================================
       **这一节会进「输出格式规定」—— 而且是和别人共用一条。**
       ------------------------------------------------------------
       用户点出来的：
         「加入多个正则，设定库的格式不能分开放放在不同设定库，
           要放在同一个设定库内并且融洽。」

       所以这里显示的是**这一节**，不是一整条设定 ——
       整条是所有带格式的规则拼出来的，只有一条。
       ============================================================ */
    /* ============================================================
       **应用页来的那一条：格式在那边改。**
       ------------------------------------------------------------
       应用页导出的规则也躺在这张列表里，但它那一节格式规定
       **归应用页管**（那儿有对话框、还能跟着模板自动重算）。
       所以这里不摆编辑框 —— 摆了的话会出现两个入口改同一段话，
       而且这边改完下次应用那边一同步就没了。

       用户的要求是「要求与正则那边一一对应」——
       对应的是**同一条设定、同一套显示**，不是「两边都能改同一段」。
       ============================================================ */
    if (r.fromApp) {
      var 对哪个 = null;
      try { 对哪个 = (APPS.items || []).filter(function (a) { return a && a.id === r.fromApp })[0] || null } catch (e2) {}
      h += '<div class="rfmt apfmt">';
      h += '<div class="rfmt-head"><b>i</b> 这一条是<b>应用页</b>来的：' +
        '<span>可直接打开来源效果的格式编辑器；修改后会更新这条效果带入卡中的格式要求。</span></div>';
      h += '<div class="rfmt-foot" style="border-top:0;padding-top:0">' +
        (对哪个 ? '<button class="rbtn tiny" data-regex-to-app="' + esc(String(r.fromApp)) + '">编辑来源格式</button>' : '') +
        '<button class="rbtn tiny ghost" data-r-fmt-goto="' + esc(格式条目名) + '">看整条设定</button>' +
        '<span class="rrep-hint">' + (对哪个 ? ('来源对象：「' + esc(对哪个.标题 || '（没写名字）') + '」') : '来源对象已缺失，无法编辑。') + '</span>' +
        '</div></div>';
    } else if (这条带格式(r)) {
      var 有那条 = 有没有那条格式();
      var 共几条 = 带格式的规则().length;
      h += '<div class="rfmt rc-vio ' + (有那条 ? 'ok' : 'no') + '">';
      h += '<div class="rfmt-head">' +
        '<b>' + (有那条 ? '✓' : '!') + '</b> 设定库 · <b>' + esc(格式条目名) + '</b> 的这一节：' +
        '<code>' + esc(格式小节标题(r)) + '</code>' +
        '<span>' + (有那条
          ? '和另外 ' + Math.max(0, 共几条 - 1) + ' 条规则<b>共用同一条设定</b>（拼成一份，不会互相打架）'
          : '还没有那一条 —— 没有它 AI 不会写这段原文，正则永远不命中') + '</span>' +
        '</div>';
      h += '<textarea class="rmono rfmt-ta" data-r-fmt="' + i + '" rows="7" spellcheck="false"' +
        ' placeholder="告诉 AI 每轮要写什么、原文长什么样">' + esc(读格式正文(r)) + '</textarea>';
      h += '<div class="rfmt-foot">' +
        '<button class="rbtn tiny" data-r-fmt-save="' + i + '">' + (有那条 ? '改这一节' : '建起来') + '</button>' +
        '<button class="rbtn tiny ghost" data-r-fmt-read="' + i + '" title="把卡里存的那份读回来（没保存的改动丢掉）">读回来</button>' +
        '<button class="rbtn tiny ghost" data-r-fmt-goto="' + esc(格式条目名) + '">看那条设定</button>' +
        '<span class="rrep-hint">这一节是给 AI 看的，玩家看不到</span>' +
        '</div>';
      h += '</div>';
    } else if (r.pattern) {
      h += '<div class="rfmt">这类规则只做<b>清理</b>（删掉 AI 多吐的东西），不需要 AI 额外写什么 —— 所以不用配格式规定。</div>';
    }

    /* ============================================================
       **占位面板 + 没填的报出来。**
       ------------------------------------------------------------
       用户点出来的：示例里写着「药庐」「卯时」这种**别的卡的东西**。
       现在示例里只有正则骨架 + 占位，占位在这儿挑：
         {变量N} → 你卡里的变量　　{词条N} → 你卡里的词条

       **没填的必须报出来。** 不报的话作者以为好了，
       而那串 `{变量1}` 会原样进卡 —— AI 真会照着抄。
       ============================================================ */
    h += 占位面板(i, r);
    var 漏 = 没填的占位(r);
    if (漏.length) {
      h += '<div class="rbad">还有 ' + 漏.length + ' 个占位没填：' + esc(漏.join('、')) +
        ' —— 这些会原样进卡，AI 会照着抄「{变量1}」这种字样。' +
        '在上面点一下你卡里的东西，或者点「用卡里的自动填」。</div>';
    }

    h += 作用在和开关(i, r);

    if (v) h += '<div class="rbad">' + esc(v) + '</div>';
    h += '</div>';
  });
  h += '<div class="raddrow">';
  h += '<button class="rbtn" id="r-new">＋ 新建规则</button>';
  h += '</div>';
  h += '</div>';

  /* 右：试一下 */
  h += '<div class="rcol">' + 试一下块() + '</div>';
  h += '<div class="rcol">' + regexLibrary() + '</div>';

  h += '</div>';   /* .rgrid */
  }   /* 简单模式 */

  /* ============================================================
     **详细模式 —— 三块各管各的，不混在一起。**
     ------------------------------------------------------------
     用户：「详细模式里面就不要拼接了，就是两个对话框，
           一个是设定库关于格式词条的，一个是正则的。
           都可以手动输入代码进行修改。
           然后还要在旁边加入正则库。」

       块①（全宽）  整条正则 —— 查找/替换/作用在/开关，一条条能改
       块②（全宽）  输出格式规定 —— 设定库里那条
       两栏：        正则库 ｜ 试一下
     ============================================================ */
  if (STATE.ui === 'full') {
    h += 完整正则面板();
    h += 输出格式块();
    h += '<div class="rgrid two">';
    h += '<div class="rcol">' + regexLibrary() + '</div>';
    h += '<div class="rcol">' + 试一下块() + '</div>';
    h += '</div>';   /* .rgrid */
  }

  /* ============================================================
     **总的正则：整幅宽，压在最底下。**
     ------------------------------------------------------------
     「特别是总的，要有明显突出」—— 所以它**不在那三栏里**：
     占满整个宽度，粗边 + 有色标题带，一眼就知道这是「总的那份」。
     ============================================================ */

  if (typeof 格式页演出入口HTML === 'function') h += 格式页演出入口HTML();
  var el = document.getElementById('regex');
  if (el) el.innerHTML = h;
  if (typeof 格式页演出入口挂接 === 'function') 格式页演出入口挂接(el);
  /* 预览那一格是 iframe —— innerHTML 换掉之后它是个空壳，得再画一次。 */
  rPreview画();
}

try {
  /* 折叠状态记忆（toggle 不冒泡，用捕获阶段） */
  document.addEventListener('toggle', function (ev) {
    var d = ev.target;
    if (d && d.matches && d.matches('details[data-r-fmt-fold]')) 格式节开 = !!d.open;
  }, true);
} catch (e) {}
