/* ============================================================
   aux-panel.js · 辅助任务
   ------------------------------------------------------------
   用户：「我的目标是在制卡界面能添加这种机制，在一些涉及到外接api的地方，
          可以换成子agent，并提醒作者让玩家打开子agent」

   **什么是「辅助任务」**

   卡里常有那种「跟主线扮演无关、但要生成一段东西」的小功能：
   微信聊天记录、公告、论坛帖、图鉴说明、抽卡文案……
   酒馆原版的做法是让卡的前端**自己去调外接 API**（玩家得填 base url + key）。

   在 ElecKoi 里这条路有三个问题：
     ① 玩家没有 key 可填
     ② 就算填了，是**第二份钱**
     ③ 那个 key 会被写进卡里，跟着卡发出去

   **这条面板解决什么**

   把「前端调外接 API」换成：

       前端读变量  ←  子 agent 生成  ←  主 agent 委派

   而且**不让主 agent 自己生成** —— 那会把辅助任务塞进主线的注意力里。
   这就是这一页最上面那句大字的意思。

   ------------------------------------------------------------------

   **★ 为什么必须提醒作者让玩家打开子智能体 ★**

   子智能体的开关在 **ElecKoi 的「预设」那一层，不在卡上**。
   卡格式（format/version/character/assets/setting_library/variable_config/
   regex_rules）里**没有任何字段能带这个设置**。

   所以卡改变不了它 —— **只能由作者告诉玩家手动开。**
   这一页会生成那段话，作者复制了发出去就行。

   （这一段是实测的：从 @eleckoi/dsh-product-data 的预设 schema、
     角色卡 schema 逐字段对过，两边没有交集。）
   ============================================================ */

var AUX = {
  扫过了: false,
  桥: { 读了: false, 在: false, 口: 19100, 信息: null, 为什么: '', 忙: false },
  命中: [],          /* 扫出来的外接 API 痕迹 */
  生成过: {},        /* 生成过哪些 —— 幂等用 */
  开: false
};

/* ============================================================
   ① 体检：卡里有没有外接 API
   ============================================================ */

/* 这些是「卡在自己调模型」的痕迹。按**行为**认，不按措辞认 ——
   措辞那套分不清主线和辅助（试过，判不准）。 */
var AUX_针 = [
  { 名: '调模型接口', 样: /chat\/completions/g, 严重: true },
  { 名: '要玩家填密钥', 样: /api[_-]?key|apiKey|Bearer\s/g, 严重: true },
  { 名: '自建提示词框', 样: /custom-?prompt|自定义提示|prompt-input/gi, 严重: true },
  { 名: '要玩家填地址', 样: /api[_-]?url|baseUrl|base_url|endpoint/gi, 严重: false },
  { 名: '列模型', 样: /\/models\b/g, 严重: false },
  { 名: '自带轮询', 样: /setInterval\s*\(/g, 严重: false }
];

function aux扫一段(文, 出处, 收) {
  var s = String(文 || '');
  if (!s) return;
  AUX_针.forEach(function (针) {
    var n = (s.match(针.样) || []).length;
    if (!n) return;
    var 有 = 收.filter(function (x) { return x.出处 === 出处 })[0];
    if (!有) { 有 = { 出处: 出处, 命中: [], 严重: false }; 收.push(有) }
    有.命中.push({ 名: 针.名, 次数: n });
    if (针.严重) 有.严重 = true;
  });
}

function aux体检() {
  var 收 = [];
  /* ① 正则规则 —— 应用页导出的、酒馆导进来的前端都在这儿 */
  try {
    (typeof REGEX_RULES !== 'undefined' ? REGEX_RULES : []).forEach(function (r, i) {
      if (!r || r.enabled === false) return;
      var 名 = String(r.name || ('第 ' + (i + 1) + ' 条'));
      aux扫一段(r.replacement, '正则 · ' + 名, 收);
    });
  } catch (e) {}
  /* ② 设定条目 —— EJS/HTML 条目里也可能调 */
  try {
    (typeof CARD !== 'undefined' && CARD.entries ? CARD.entries : []).forEach(function (e) {
      if (!e) return;
      aux扫一段(e.body, '设定 · ' + String(e.title || e.short || ''), 收);
    });
  } catch (e) {}
  /* ③ 应用页（没导出的也算 —— 作者正要导） */
  try {
    (typeof APPS !== 'undefined' && APPS.items ? APPS.items : []).forEach(function (it) {
      if (!it) return;
      aux扫一段(JSON.stringify(it), '应用页 · ' + String(it.标题 || '未命名'), 收);
    });
  } catch (e) {}
  AUX.命中 = 收.sort(function (a, b) { return (b.严重 ? 1 : 0) - (a.严重 ? 1 : 0) });
  AUX.扫过了 = true;
  return AUX.命中;
}

/* ============================================================
   ② 两段要生成的文本
   ============================================================ */

/** 给 AI 的那条设定：什么时候做、交给子智能体做、写进哪个变量。 */
function aux设定正文(任务) {
  var t = 任务 || {};
  var 名 = t.名 || '辅助任务';
  var 变量 = t.变量 || '（填一个变量路径，比如 /玉简）';
  var 时机 = t.时机 || '（填什么时候该做，比如 主角与好友之间有消息往来时）';
  var 干什么 = t.干什么 || '（填子智能体具体要生成什么）';
  var 形状 = t.形状 || '（填输出长什么样，比如 JSON 数组，每项 { 发送者, 内容 }）';
  var 条 = [];
  条.push('【辅助任务 · ' + 名 + '】');
  条.push('');
  条.push('这是一件**跟主线扮演无关**的附加工作。请按下面做，不要在正文里做。');
  条.push('');
  条.push('一、什么时候做');
  条.push('　' + 时机);
  条.push('');
  条.push('二、怎么做');
  条.push('　1. 调 subagent（子智能体），把「三」那段任务**原样**交给它。');
  条.push('　2. 等它回结果。');
  条.push('　3. 用 eleckoi_apply_variable_patch 把结果写进 ' + 变量 + '。');
  条.push('　　 path 用 "' + 变量 + '"，op 用 replace（已有）或 add（没有）。');
  条.push('');
  条.push('三、交给子智能体的任务原文');
  条.push('　　「' + 干什么 + '」');
  条.push('　　「输出：' + 形状 + '」');
  条.push('');
  条.push('四、几条硬规矩');
  条.push('　· **不要在正文里写这段内容。** 它是给面板看的，不是剧情。');
  条.push('　· **不要自己生成。** 委托给子智能体 —— 这样它不占主上下文。');
  条.push('　· 这是**附加**工作，不能因为做它而少写正文、或者把正文写短。');
  条.push('　· 子智能体不可用时（没开），**跳过，别报错、别提这件事**，继续演正文。');
  条.push('');
  条.push('（如果你看到这条时手上没有 subagent 工具，说明玩家没打开子智能体。');
  条.push('　那就跳过「二」的三步，按第四条第 4 点办。）');
  return 条.join('\n');
}

/** 给玩家的话 —— 作者复制了发出去。 */
function aux玩家须知(任务) {
  var 名 = (任务 || {}).名 || '辅助功能';
  var 条 = [];
  条.push('【这张卡需要打开「子智能体」】');
  条.push('');
  条.push('这张卡带一个附加功能：' + 名 + '。');
  条.push('它是靠 ElecKoi 的「子智能体」做的 —— 没打开的话，那个功能不会动。');
  条.push('');
  条.push('怎么开：');
  条.push('　1. 打开 ElecKoi，进「角色扮演」（玩卡那个界面）');
  条.push('　2. 找「工具」那一块');
  条.push('　3. 在工具组列表里找「多代理协作」（子智能体）');
  条.push('　4. 把它右边的开关打开');
  条.push('');
  条.push('（这个开关在 ElecKoi 的预设里，卡带不动它 —— 所以只能手动开一次。）');
  return 条.join('\n');
}

/* ============================================================
   ③ 本地桥（玩家触发那条路）
   ------------------------------------------------------------
   卡自己调外接模型的，分两种：

     · **AI 触发**（每轮顺便做点什么）→ 子智能体，见上面「② 生成」
     · **玩家触发**（点个按钮）→ 本地桥

   玩家触发那种，卡的 JS 只能发 HTTP —— 它够不着任何 agent。
   所以就让它发到本机的桥上，桥用 ElecKoi 自己那份配置转发出去。

   **桥要单独跑着。** 所以这一页给个开关，作者不用记命令行。
   ============================================================ */

function aux读桥(画) {
  if (AUX.桥.忙) return;
  AUX.桥.忙 = true;
  fetch('/api/bridge', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      AUX.桥.读了 = true;
      AUX.桥.口 = d.口 || 19100;
      AUX.桥.在 = !!d.在;
      AUX.桥.信息 = d.信息 || null;
      AUX.桥.为什么 = d.为什么 || '';
      AUX.桥.我起的 = !!d.我起的;
      AUX.桥.忙 = false;
      if (画 !== false) aux画();
    })
    .catch(function () { AUX.桥.忙 = false; AUX.桥.读了 = true })
}

function aux开关桥(动作) {
  if (AUX.桥.忙) return;
  AUX.桥.忙 = true;
  aux画();
  fetch('/api/bridge', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ 动作: 动作 })
  }).then(function (r) { return r.json() }).then(function (d) {
    AUX.桥.忙 = false;
    if (!d.ok && d.error) window.alert(d.error);
    else if (typeof 说一句 === 'function') 说一句(动作 === '起' ? '桥起来了' : '桥停了');
    aux读桥();
  }).catch(function (e) { AUX.桥.忙 = false; window.alert('没成：' + (e.message || e)); aux画() })
}
/* ============================================================
   ③ 面板
   ============================================================ */

function aux开() {
  关其他面板('auxpanel');
  AUX.开 = true;
  var el = document.getElementById('auxpanel');
  if (el) el.className = 'params';
  if (!AUX.扫过了) aux体检();
  aux画();
  aux读桥();
}
function aux关() {
  AUX.开 = false;
  var el = document.getElementById('auxpanel');
  if (el) el.className = 'params hidden';
}

function aux画() {
  var el = document.getElementById('auxpanel');
  if (!el) return;
  var h = '';
  var 严 = AUX.命中.filter(function (x) { return x.严重 });

  h += '<div class="phead"><h2>辅助任务</h2>' +
    '<span class="phead-sub">卡里那些「跟主线无关、但要生成一段东西」的小功能</span>' +
    '<button class="run-btn ghost" id="aux-rescan" style="margin-left:auto">重新体检</button>' +
    '<button class="run-btn ghost" id="aux-close">关掉</button></div>';

  /* ---------- 最上面：那句原则 + 提醒 ---------- */
  h += '<div class="pcard" style="border-left:4px solid var(--warn-tx,#e0a03d)">';
  h += '<div class="pcard-title">这个功能要解决什么' +
    '<span class="pcard-sub">一句话：别让附加任务住在主 agent 的脑子里</span></div>';
  h += '<div class="pnote">' +
    '卡里常有「生成一段微信记录 / 公告 / 图鉴说明」这种小功能。' +
    '酒馆原版的做法是<b>卡的前端自己调外接 API</b> —— 在 ElecKoi 里这条路有三个问题：' +
    '玩家没有 key 可填、就算填了是<b>第二份钱</b>、那个 key 会跟着卡发出去。<br><br>' +
    '这一页把它换成：<b>前端读变量 ← 子智能体生成 ← 主 agent 委派</b>。<br><br>' +
    '为什么不直接让主 agent 生成？因为那等于每轮都在它耳边念这件事 ——' +
    '它会分心，而且生成的内容会挤进主上下文。' +
    '<b>委派出去，主 agent 只管「叫一声」。</b>' +
    '</div></div>';

  /* ---------- 体检结果 ---------- */
  h += '<div class="pcard">';
  h += '<div class="pcard-title">① 体检' +
    '<span class="pcard-sub">扫的是「行为」：调模型接口、要密钥、自建提示词框 —— 不猜内容</span></div>';
  if (!AUX.命中.length) {
    h += '<div class="pnote">没扫到外接 API 的痕迹。这张卡不需要这一页 —— 关掉就行。</div>';
  } else {
    h += '<div class="pnote">扫到 <b>' + AUX.命中.length + '</b> 处，其中 <b>' +
      (严.length || 0) + '</b> 处是要处理的（标了 ★）。</div>';
    h += '<div class="tr-list">';
    AUX.命中.forEach(function (x) {
      h += '<div class="tr-row"><div class="tr-main">';
      h += '<b>' + (x.严重 ? '★ ' : '') + esc(x.出处) + '</b>';
      h += '<span class="tr-meta">' + x.命中.map(function (y) { return esc(y.名) + '×' + y.次数 }).join('　') + '</span>';
      h += '</div></div>';
    });
    h += '</div>';
    if (!严.length) {
      h += '<div class="pnote">只有「要地址 / 列模型 / 轮询」这类痕迹，' +
        '不一定是调模型 —— 自己看一眼再决定。</div>';
    }
  }
  h += '</div>';

  if (!严.length) { el.innerHTML = h; return }

  /* ---------- 生成 ---------- */
  h += '<div class="pcard rc-accent">';
  h += '<div class="pcard-title">② 生成' +
    '<span class="pcard-sub">填四项，生成两段东西：一条设定（给 AI）、一段话（给玩家）</span></div>';

  h += '<div class="rfld"><span>这个功能叫什么</span>' +
    '<input class="aux-in" id="aux-name" placeholder="比如：生成微信聊天记录" value="' +
    esc((AUX.任务 && AUX.任务.名) || '') + '"></div>';
  h += '<div class="rfld"><span>写进哪个变量</span>' +
    '<input class="aux-in" id="aux-var" placeholder="比如：/玉简　（路径要以 / 开头）" value="' +
    esc((AUX.任务 && AUX.任务.变量) || '') + '"></div>';
  h += '<div class="rfld"><span>什么时候该做</span>' +
    '<input class="aux-in" id="aux-when" placeholder="比如：主角与好友之间有消息往来时" value="' +
    esc((AUX.任务 && AUX.任务.时机) || '') + '"></div>';
  h += '<div class="rfld"><span>子智能体要生成什么</span>' +
    '<input class="aux-in" id="aux-what" placeholder="比如：生成一段微信式聊天记录，双方是主角和某位好友" value="' +
    esc((AUX.任务 && AUX.任务.干什么) || '') + '"></div>';
  h += '<div class="rfld"><span>输出长什么样</span>' +
    '<input class="aux-in" id="aux-shape" placeholder="比如：JSON 数组，每项 { 发送者, 内容 }" value="' +
    esc((AUX.任务 && AUX.任务.形状) || '') + '"></div>';

  h += '<div class="apcard-act" style="margin-top:10px">' +
    '<button class="rsave" id="aux-mk-entry">加进设定库（给 AI）</button>' +
    '<button class="run-btn" id="aux-mk-note">复制玩家须知</button>' +
    '<button class="run-btn ghost" id="aux-preview">看一眼生成的设定</button>' +
    '</div>';
  h += '</div>';

  /* ---------- 本地桥 ---------- */
  h += '<div class="pcard">';
  h += '<div class="pcard-title">③ 本地桥' +
    '<span class="pcard-sub">玩家点按钮那种（卡自己发 HTTP）走这条 —— 主 agent 不知道它在</span></div>';
  if (!AUX.桥.读了) {
    h += '<div class="pnote">正在看桥的状态…</div>';
  } else if (AUX.桥.在) {
    var bi = AUX.桥.信息 || {};
    h += '<div class="pnote">桥<b>正在跑</b>（' + esc(String(AUX.桥.口)) + ' 端口）。' +
      (bi.上游 ? '　上游：<b>' + esc(String(bi.上游)) + '</b>，' + String(bi.模型数 || 0) + ' 个模型，默认 ' + esc(String(bi.默认模型 || '')) + '。' : '') +
      '<br>卡的请求会被自动接到这儿 —— 用 ElecKoi 自己那份配置，不另花钱。</div>';
    /* **桥不是我起的就别摆个「停掉」按钮。**
       作者点下去只会收到一句「这个桥不是我起的」—— 那是废话。
       直接说清楚它是在别处起的，要停去哪儿停。 */
    if (AUX.桥.我起的) {
      h += '<div class="apcard-act"><button class="run-btn ghost" id="aux-bridge-stop"' +
        (AUX.桥.忙 ? ' disabled' : '') + '>停掉桥</button>' +
        '<button class="run-btn ghost" id="aux-bridge-refresh">重新看</button></div>';
    } else {
      h += '<div class="pnote" style="opacity:.8">这个桥是<b>在别处起来的</b>（命令行，或者上一次的工作台）。' +
        '要停它就在那个窗口里按 Ctrl+C —— 我<b>不动不是自己起的进程</b>，免得误杀别人的东西。' +
        '<br><button class="run-btn ghost" id="aux-bridge-refresh" style="margin-top:6px">重新看</button></div>';
    }
  } else {
    h += '<div class="pnote">桥<b>没在跑</b>。' +
      (AUX.桥.为什么 ? esc(AUX.桥.为什么) + '<br>' : '') +
      '卡里那些「点一下生成一段东西」的功能，现在<b>点了不会有反应</b>。' +
      '<br>（如果卡原来要玩家填自己的 key，那它还能用 —— 桥不在时请求会原样放行。）</div>';
    h += '<div class="apcard-act"><button class="rsave" id="aux-bridge-start"' +
      (AUX.桥.忙 ? ' disabled' : '') + '>' + (AUX.桥.忙 ? '正在起…' : '起桥') + '</button>' +
      '<button class="run-btn ghost" id="aux-bridge-refresh">重新看</button></div>';
  }
  h += '<div class="pnote" style="opacity:.82">' +
    '桥是<b>独立进程</b>，不注册工具、不写对话、不碰变量 —— 主 agent 从头到尾不知道它存在。' +
    '<br>它只监听 <code>127.0.0.1</code>，而且只收本机来源的请求。' +
    '<br><b>它得一直跑着</b>才有效（关掉工作台它也跟着停）。要长期用就让开机自启带着它。' +
    '</div></div>';

  /* ---------- 提醒 ---------- */
  h += '<div class="pcard" style="border-left:4px solid var(--danger,#d9534f)">';
  h += '<div class="pcard-title">③ 别忘了告诉玩家' +
    '<span class="pcard-sub">这一步不做，那个功能就是死的</span></div>';
  h += '<div class="pnote">' +
    '子智能体的开关在 <b>ElecKoi 的「预设」那一层，不在卡上</b>。' +
    '卡格式里<b>没有任何字段</b>能带这个设置 —— 所以卡改变不了它，' +
    '只能由你告诉玩家手动开一次。<br><br>' +
    '点上面那个「复制玩家须知」，把那段话发到卡的分发说明里。' +
    '</div>';
  h += '<div class="pnote" style="opacity:.8">' +
    '顺带一提：还有一个更省事的选项 —— 如果这个功能<b>不是非用模型不可</b>' +
    '（比如只是把变量拼成一段 HTML），那就<b>直接用正则/变量做</b>。' +
    '那样子智能体开不开都能跑，也不花一分钱。' +
    '</div></div>';

  el.innerHTML = h;
}

/* ---------- 动作 ---------- */
function aux取值() {
  var g = function (id) { var e = document.getElementById(id); return e ? String(e.value || '').trim() : '' };
  AUX.任务 = {
    名: g('aux-name') || '辅助功能',
    变量: g('aux-var'),
    时机: g('aux-when'),
    干什么: g('aux-what'),
    形状: g('aux-shape')
  };
  return AUX.任务;
}

function aux加进设定库() {
  var t = aux取值();
  if (!t.变量 || !t.干什么) {
    window.alert('「写进哪个变量」和「子智能体要生成什么」这两项得填 ——\n' +
      '不填的话生成出来的设定是空壳，AI 看了也不知道干什么。');
    return;
  }
  var 标题 = '【辅助任务】' + t.名;
  STORE.post('/api/eleckoi-take', {
    title: 标题,
    content: aux设定正文(t),
    /* **用 keyword 不用 always。** always = 每轮注入 ——
       那正是「辅助任务住在主 agent 脑子里」的样子，这一页就是要避免它。
       keyword = 放进库，AI 按需搜到。 */
    trigger: 'keyword',
    digest: '附加功能：' + t.名 + '（用子智能体做，结果写进 ' + t.变量 + '）'
  }).then(function (d) {
    AUX.生成过.设定 = 标题;
    if (typeof 说一句 === 'function') 说一句('加进设定库了：' + 标题);
    return STORE.loadCard();
  }).then(function () {
    if (typeof render === 'function') render();
    aux画();
  }).catch(function (e) {
    window.alert('没加成：' + (e.message || e) + '\n\n（如果提示「已经有」—— 那是防止重复加，改个名字或者手动去设定库改那条。）');
  });
}

function aux复制玩家须知() {
  var t = aux取值();
  var 文 = aux玩家须知(t);
  var 好 = function () {
    AUX.须知复制过 = true;
    if (typeof 说一句 === 'function') 说一句('玩家须知复制好了 —— 粘到卡的分发说明里');
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(文).then(好, function () { aux弹须知(文) });
      return;
    }
  } catch (e) {}
  aux弹须知(文);
}
function aux弹须知(文) {
  /* 复制不了就把内容显示出来让作者自己抄 —— 别静默失败。
     **原来是 window.prompt —— ElecKoi 里它直接抛错**（prompt() is not supported），
     等于这一段从来没显示过。换成自绘的文本对话框。 */
  弹文本({ 标题: '这段是给玩家的', 值: 文, 说明: '点「全选」再 Ctrl+C 复制走。', 确定: '知道了' });
}

function aux看生成的设定() {
  var t = aux取值();
  /* 同上：prompt 在 ElecKoi 里是抛错的，原来点了没反应 */
  弹文本({ 标题: '生成出来的设定（给 AI 看的原文）', 值: aux设定正文(t), 说明: '点「全选」再 Ctrl+C 复制走。', 确定: '知道了' });
}

/* ============================================================
   ③ 导出前提醒 —— 这是发卡前最后一道
   ------------------------------------------------------------
   为什么挂在这儿：体检、生成、复制须知，作者可以都不做 ——
   但只要他**要发卡**，就得经过这一下。

   而「忘了告诉玩家」的代价是：卡发出去，玩家装上，
   那个功能**一直是死的**，而且不知道为什么。
   所以在这一刻说一句，最有用。

   **不拦着导出。** 作者有自己的理由（发给朋友、留个备份、
   那个功能本来就没做完）—— 提醒到位就行，决定权在他。
   ============================================================ */
function 导出前提醒辅助任务(然后) {
  var 严 = [];
  try {
    AUX.扫过了 = false;              /* 导出前重扫一次 —— 作者可能刚改过 */
    aux体检();
    严 = AUX.命中.filter(function (x) { return x.严重 });
  } catch (e) { 然后(); return }

  if (!严.length || AUX.须知复制过) { 然后(); return }

  var 话 = [
    '这张卡里有 ' + 严.length + ' 处外接 API —— 可以换成子智能体。',
    '',
    '　' + 严.slice(0, 4).map(function (x) { return x.出处 }).join('\n　') +
      (严.length > 4 ? '\n　…还有 ' + (严.length - 4) + ' 处' : ''),
    '',
    '**换了之后，玩家得先打开一次「多代理协作」，不然那个功能不会动。**',
    '（那个开关在 ElecKoi 的预设里，卡带不动它 —— 只能靠你在分发说明里说。）',
    '',
    '点「确定」：先去「辅助任务」那页看看、把「玩家须知」复制走（导出先停一下）',
    '点「取消」：直接导出'
  ].join('\n');

  if (window.confirm(话)) { aux开(); return }
  然后();
}

/* ---------- 事件 ---------- */
document.addEventListener('click', function (ev) {
  var t = ev.target;
  if (!t || !t.closest) return;
  /* 点到页签就关掉 —— 覆盖式面板不该一直盖着 */
  if (t.closest('[data-mode]')) { aux关(); return }
  if (t.closest('#ch-aux') || t.closest('#aux-open')) { aux开(); return }
  if (t.closest('#aux-close')) { aux关(); return }
  if (t.closest('#aux-rescan')) { AUX.扫过了 = false; aux体检(); aux画(); return }
  if (t.closest('#aux-mk-entry')) { aux加进设定库(); return }
  if (t.closest('#aux-mk-note')) { aux复制玩家须知(); return }
  if (t.closest('#aux-preview')) { aux看生成的设定(); return }
  if (t.closest('#aux-bridge-start')) { aux开关桥('起'); return }
  if (t.closest('#aux-bridge-stop')) { aux开关桥('停'); return }
  if (t.closest('#aux-bridge-refresh')) { aux读桥(); return }
});
